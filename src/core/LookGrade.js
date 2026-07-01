// LookGrade.js — the Gothic Mechanica look stack (handoff §5, §6).
//
// Operates on a LINEAR-LIGHT Float32 RGBA buffer (from ColorManagement.
// imageDataToLinear). Returns a DISPLAY-REFERRED Float32 buffer in [0,1];
// the caller applies the sRGB OETF (ColorManagement.linearToImageData /
// linearToUint16) as the final encode.
//
// The stack is split into three layers so the `Flat + CDL` output mode
// (handoff §6.3) can bake only the scene-referred corrections into the frame
// and emit the *creative color* as a sidecar (Cdl.js):
//
//   SCENE-REFERRED (applySceneReferred): exposure, white balance.
//   CREATIVE COLOR (makeColorTransform): tone map, lift/rolloff, saturation,
//                                        split-tone, RED LOCK. Per-pixel only,
//                                        so it is exactly representable as a
//                                        3D LUT / approximable as ASC-CDL.
//   SPATIAL        (inside apply):       halation, grain, vignette, framing.
//                                        Spatial effects are NOT in the sidecar
//                                        (they are comp nodes); baked-only.
//
// ORDER DISCIPLINE (do not shuffle — documented on purpose):
//   linear light:  1 exposure  2 white balance  3 halation  4 tone map
//   display ref.:  5 lift/rolloff  6 saturation/split/RED LOCK
//                  7 grain  8 vignette  9 framing
//
// `apply` = scene-referred -> halation -> creative-color -> grain -> vignette
//           -> framing, i.e. the full baked look. The grade never feeds back
//           into the math (handoff §1); bypass is handled by the caller.

import { getToneCurve, luminance } from './ColorManagement.js';
import { grainSeed, mulberry32 } from './SeededRandom.js';

// --- separable 3-pass box blur on a linear RGB Float buffer ------------------
function boxBlurLinear(src, w, h, radius) {
  if (radius < 1) return src;
  radius = Math.round(Math.min(64, radius));
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  out.set(src);
  for (let pass = 0; pass < 3; pass++) {
    blurH(out, tmp, w, h, radius);
    blurV(tmp, out, w, h, radius);
  }
  return out;
}
function blurH(src, dst, w, h, r) {
  const inv = 1 / (r + r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      for (let j = -r; j <= r; j++) {
        const x = j < 0 ? 0 : j > w - 1 ? w - 1 : j;
        acc += src[row + x * 4 + c];
      }
      for (let x = 0; x < w; x++) {
        dst[row + x * 4 + c] = acc * inv;
        const addX = Math.min(x + r + 1, w - 1);
        const subX = Math.max(x - r, 0);
        acc += src[row + addX * 4 + c] - src[row + subX * 4 + c];
      }
    }
  }
  for (let i = 3; i < src.length; i += 4) dst[i] = src[i];
}
function blurV(src, dst, w, h, r) {
  const inv = 1 / (r + r + 1);
  for (let x = 0; x < w; x++) {
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      for (let j = -r; j <= r; j++) {
        const y = j < 0 ? 0 : j > h - 1 ? h - 1 : j;
        acc += src[(y * w + x) * 4 + c];
      }
      for (let y = 0; y < h; y++) {
        dst[(y * w + x) * 4 + c] = acc * inv;
        const addY = Math.min(y + r + 1, h - 1);
        const subY = Math.max(y - r, 0);
        acc += src[(addY * w + x) * 4 + c] - src[(subY * w + x) * 4 + c];
      }
    }
  }
  for (let i = 3; i < src.length; i += 4) dst[i] = src[i];
}

// --- grain field (monochromatic, seeded, size-aware) -------------------------
function grainAt(rngGrid, gw, gh, w, h, x, y) {
  const fx = (x / w) * (gw - 1);
  const fy = (y / h) * (gh - 1);
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const x1 = Math.min(x0 + 1, gw - 1), y1 = Math.min(y0 + 1, gh - 1);
  const tx = fx - x0, ty = fy - y0;
  const a = rngGrid[y0 * gw + x0], b = rngGrid[y0 * gw + x1];
  const c = rngGrid[y1 * gw + x0], d = rngGrid[y1 * gw + x1];
  return a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty;
}

function rgbHue(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const dl = max - min;
  if (dl < 1e-6) return -1;
  let hh;
  if (max === r) hh = ((g - b) / dl) % 6;
  else if (max === g) hh = (b - r) / dl + 2;
  else hh = (r - g) / dl + 4;
  hh *= 60;
  if (hh < 0) hh += 360;
  return hh;
}

// ---------------------------------------------------------------------------
// LAYER 1 — scene-referred corrections (exposure + white balance), in-place.
// This is what `Flat + CDL` bakes into the 16-bit frame.
// ---------------------------------------------------------------------------
export function applySceneReferred(buf, look) {
  const d = buf.data;
  const ev = Math.pow(2, look.exposure || 0);
  const tempN = (look.whiteBalance?.temp || 0) / 100;
  const tintN = (look.whiteBalance?.tint || 0) / 100;
  const gR = ev * (1 + 0.22 * tempN);
  const gG = ev * (1 - 0.11 * tintN);
  const gB = ev * (1 - 0.22 * tempN);
  for (let i = 0; i < d.length; i += 4) {
    d[i] *= gR; d[i + 1] *= gG; d[i + 2] *= gB;
  }
  return buf;
}

// ---------------------------------------------------------------------------
// LAYER 2 — creative color transform (PER-PIXEL only). Returned as a closure
// so constants are captured once; used by `apply` AND by the LUT/CDL builder
// (Cdl.js) so the sidecar exactly matches the baked color.
//   input:  scene-linear rgb (post exposure/WB, post halation)
//   output: display-referred rgb in [0,1]
// ---------------------------------------------------------------------------
export function makeColorTransform(look) {
  const curve = getToneCurve(look.tone?.curve || 'aces');
  const contrast = look.tone?.contrast ?? 1;
  const shoulder = look.tone?.shoulder ?? 0.5;
  const lift = look.lift || 0;
  const roll = look.highlightRolloff || 0;
  const sat = look.saturation ?? 1;
  const split = look.splitTone || { strength: 0 };
  const splitStr = split.strength || 0;
  const sh = split.shadow || [0, 0, 0];
  const hi = split.highlight || [0, 0, 0];
  const redLock = !!look.redLock;

  return function colorTransform(r, g, b, markerKeep) {
    // 4. tone map
    r = curve(r, contrast, shoulder);
    g = curve(g, contrast, shoulder);
    b = curve(b, contrast, shoulder);
    // 5. lift / highlight rolloff
    if (lift > 0 || roll > 0) {
      r = lift + r * (1 - lift); if (roll > 0) r -= roll * r * r * 0.5;
      g = lift + g * (1 - lift); if (roll > 0) g -= roll * g * g * 0.5;
      b = lift + b * (1 - lift); if (roll > 0) b -= roll * b * b * 0.5;
    }
    // 6. saturation / split-tone / RED LOCK
    const l = luminance(r, g, b);
    if (sat !== 1) {
      r = l + (r - l) * sat;
      g = l + (g - l) * sat;
      b = l + (b - l) * sat;
    }
    if (splitStr > 0) {
      const wHi = l, wLo = 1 - l;
      r += ((sh[0] / 255) * wLo + (hi[0] / 255) * wHi - l) * splitStr;
      g += ((sh[1] / 255) * wLo + (hi[1] / 255) * wHi - l) * splitStr;
      b += ((sh[2] / 255) * wLo + (hi[2] / 255) * wHi - l) * splitStr;
    }
    if (redLock && (markerKeep || 0) < 0.5) {
      const hue = rgbHue(r, g, b);
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      if (hue >= 0 && (hue <= 22 || hue >= 338) && (max - min) > 0.08) {
        const ll = luminance(r, g, b);
        r = ll * 0.96; g = ll * 1.0; b = ll * 1.04;
      }
    }
    return [r, g, b];
  };
}

/**
 * Apply the full baked look.
 * @param {{data:Float32Array,width:number,height:number}} buf  linear-light RGBA
 * @param {Object} look  resolved look config (lookPresets shape)
 * @param {Object} opts  { seed, frameIndex, markerMask?:Float32Array }
 * @returns {{data:Float32Array,width:number,height:number}} display-referred [0,1]
 */
export function apply(buf, look, opts = {}) {
  const w = buf.width, h = buf.height;
  const d = buf.data;
  const seed = (opts.seed ?? 0) >>> 0;
  const markerMask = opts.markerMask || null;

  // 1+2. SCENE-REFERRED (exposure + white balance)
  applySceneReferred(buf, look);

  // 3. HALATION / BLOOM (linear-light gather)
  const halAmt = (look.halation?.amount || 0) + (look.bloom || 0) * 0.6;
  if (halAmt > 0.001) {
    const thr = look.halation?.threshold ?? 0.75;
    const bright = new Float32Array(d.length);
    for (let i = 0; i < d.length; i += 4) {
      const l = luminance(d[i], d[i + 1], d[i + 2]);
      const k = l > thr ? (l - thr) / (1 - thr + 1e-6) : 0;
      bright[i] = d[i] * k; bright[i + 1] = d[i + 1] * k; bright[i + 2] = d[i + 2] * k;
    }
    const radius = Math.max(2, Math.round((look.halation?.radius || 6) * (w / 1000)));
    const blurred = boxBlurLinear(bright, w, h, radius);
    for (let i = 0; i < d.length; i += 4) {
      d[i] += blurred[i] * halAmt;
      d[i + 1] += blurred[i + 1] * halAmt;
      d[i + 2] += blurred[i + 2] * halAmt;
    }
  }

  // 4-6. CREATIVE COLOR (per-pixel)
  const ct = makeColorTransform(look);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const keep = markerMask ? markerMask[p] : 0;
    const out = ct(d[i], d[i + 1], d[i + 2], keep);
    d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2];
  }

  // 7. FILM GRAIN (monochromatic luminance grain, seeded)
  const grain = look.grain || { amount: 0 };
  if (grain.amount > 0.001) {
    const animate = !!grain.animate;
    const gseed = grainSeed(seed, animate ? (opts.frameIndex ?? 0) : null);
    const rnd = mulberry32(gseed);
    const size = Math.max(0.5, grain.size || 1);
    const gw = Math.max(2, Math.round(w / size));
    const gh = Math.max(2, Math.round(h / size));
    const grid = new Float32Array(gw * gh);
    for (let i = 0; i < grid.length; i++) grid[i] = rnd() - 0.5;
    const amt = grain.amount * 0.5;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const gnoise = grainAt(grid, gw, gh, w, h, x, y) * amt;
        const i = (y * w + x) * 4;
        const l = luminance(d[i], d[i + 1], d[i + 2]);
        const wgt = 4 * l * (1 - l);
        const add = gnoise * (0.4 + 0.6 * wgt);
        d[i] += add; d[i + 1] += add; d[i + 2] += add;
      }
    }
  }

  // 8. VIGNETTE (radial darkening, feathered)
  const vig = look.vignette || { amount: 0 };
  if (vig.amount > 0.001) {
    const cx = (w - 1) / 2, cy = (h - 1) / 2; // exact discrete symmetry
    const maxR = Math.sqrt(cx * cx + cy * cy);
    const feather = vig.feather ?? 0.5;
    const inner = 1 - feather;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (x - cx) / maxR, dy = (y - cy) / maxR;
        const rr = Math.sqrt(dx * dx + dy * dy);
        let v = 1;
        if (rr > inner) {
          const t = (rr - inner) / (1 - inner + 1e-6);
          v = 1 - vig.amount * t * t;
        }
        const i = (y * w + x) * 4;
        d[i] *= v; d[i + 1] *= v; d[i + 2] *= v;
      }
    }
  }

  // 9. FRAMING / LETTERBOX
  const framing = look.framing || {};
  if (framing.aspect) applyLetterbox(d, w, h, framing.aspect);

  // clamp to [0,1] display
  for (let i = 0; i < d.length; i++) {
    if ((i & 3) === 3) continue;
    if (d[i] < 0) d[i] = 0; else if (d[i] > 1) d[i] = 1;
  }
  return { data: d, width: w, height: h };
}

function parseAspect(a) {
  if (typeof a === 'number') return a;
  const s = String(a).replace('~', '');
  if (s.includes(':')) { const [x, y] = s.split(':').map(Number); return x / y; }
  return parseFloat(s);
}

function applyLetterbox(d, w, h, aspect) {
  const target = parseAspect(aspect);
  const current = w / h;
  if (Math.abs(target - current) < 1e-3) return;
  if (current > target) {
    const visibleW = Math.round(h * target);
    const bar = Math.floor((w - visibleW) / 2);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (x < bar || x >= w - bar) { const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = 0; }
    }
  } else {
    const visibleH = Math.round(w / target);
    const bar = Math.floor((h - visibleH) / 2);
    for (let y = 0; y < h; y++) if (y < bar || y >= h - bar) {
      for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = 0; }
    }
  }
}

export default { apply, applySceneReferred, makeColorTransform };
