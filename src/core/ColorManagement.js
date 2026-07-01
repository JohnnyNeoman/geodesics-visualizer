// ColorManagement.js — sRGB <-> linear, working space, filmic tone mapping,
// and 8/16-bit encode. Used by LookGrade so the grade math happens in
// scene-linear light (handoff §5: "all in linear light until tone map").
//
// Buffers passed around the grade are Float32Array RGBA in *linear* light,
// channels nominally in [0, +inf) (tone map compresses highlights at the end).
// Alpha is carried through untouched in [0,1].

// --- sRGB transfer function (IEC 61966-2-1) ---------------------------------
export function srgbToLinearChannel(c) {
  // c in [0,1]
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
export function linearToSrgbChannel(c) {
  c = c < 0 ? 0 : c;
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

// Precomputed 8-bit -> linear LUT (the colormap output is treated as sRGB).
const SRGB8_TO_LINEAR = new Float32Array(256);
for (let i = 0; i < 256; i++) SRGB8_TO_LINEAR[i] = srgbToLinearChannel(i / 255);

/**
 * Convert an ImageData (sRGB, 8-bit) to a linear-light Float32 RGBA buffer.
 * @param {ImageData} imageData
 * @returns {{ data: Float32Array, width: number, height: number }}
 */
export function imageDataToLinear(imageData) {
  const { data, width, height } = imageData;
  const out = new Float32Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    out[i] = SRGB8_TO_LINEAR[data[i]];
    out[i + 1] = SRGB8_TO_LINEAR[data[i + 1]];
    out[i + 2] = SRGB8_TO_LINEAR[data[i + 2]];
    out[i + 3] = data[i + 3] / 255;
  }
  return { data: out, width, height };
}

/**
 * Encode a linear-light Float32 buffer back to 8-bit sRGB ImageData.
 * Tone mapping (if any) must already be applied; this is the final
 * scene-linear -> display encode.
 */
export function linearToImageData(buf, width, height, ImageDataCtor) {
  const Ctor = ImageDataCtor || (typeof ImageData !== 'undefined' ? ImageData : null);
  const out = Ctor
    ? new Ctor(width, height)
    : { data: new Uint8ClampedArray(width * height * 4), width, height };
  const d = out.data;
  const src = buf.data || buf;
  for (let i = 0; i < src.length; i += 4) {
    d[i] = clamp8(linearToSrgbChannel(src[i]) * 255);
    d[i + 1] = clamp8(linearToSrgbChannel(src[i + 1]) * 255);
    d[i + 2] = clamp8(linearToSrgbChannel(src[i + 2]) * 255);
    d[i + 3] = clamp8((src[i + 3] ?? 1) * 255);
  }
  return out;
}

/**
 * Encode a linear-light buffer to 16-bit RGBA (Uint16Array), display-encoded
 * via sRGB transfer. Used for the `Flat + CDL` 16-bit PNG path (handoff §6.3).
 */
export function linearToUint16(buf, width, height) {
  const src = buf.data || buf;
  const out = new Uint16Array(width * height * 4);
  for (let i = 0; i < src.length; i += 4) {
    out[i] = clamp16(linearToSrgbChannel(src[i]) * 65535);
    out[i + 1] = clamp16(linearToSrgbChannel(src[i + 1]) * 65535);
    out[i + 2] = clamp16(linearToSrgbChannel(src[i + 2]) * 65535);
    out[i + 3] = clamp16((src[i + 3] ?? 1) * 65535);
  }
  return out;
}

// --- Filmic tone mapping ----------------------------------------------------
// ACES-lite (Narkowicz fit). Scene-linear -> display-linear in [0,1].
// Cheap, dependency-free, with a pleasing toe + shoulder rolloff.
export function acesFilmic(x) {
  const a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  const y = (x * (a * x + b)) / (x * (c * x + d) + e);
  return y < 0 ? 0 : y > 1 ? 1 : y;
}

// Hejl–Burgess-Dawson (already includes an sRGB-ish gamma; used optionally).
export function hejl(x) {
  x = Math.max(0, x - 0.004);
  return (x * (6.2 * x + 0.5)) / (x * (6.2 * x + 1.7) + 0.06);
}

// A Kodachrome-leaning S-curve: filmic with a gentle warm toe lift and a
// stronger shoulder. `contrast` shapes the slope; `shoulder` controls rolloff.
export function kodachromeCurve(x, contrast = 1, shoulder = 0.5) {
  // pivot-based contrast in log-ish space around mid-grey 0.18
  const pivot = 0.18;
  if (contrast !== 1) {
    x = pivot * Math.pow(Math.max(x, 1e-6) / pivot, contrast);
  }
  const toned = acesFilmic(x * (1 + shoulder * 0.5));
  return toned;
}

const TONE_CURVES = { aces: acesFilmic, hejl, kodachrome: kodachromeCurve };
export function getToneCurve(name) { return TONE_CURVES[name] || acesFilmic; }

/**
 * Box-average SSAA resolve for a linear-light Float32 RGBA buffer, from a
 * (W*ss)x(H*ss) grid down to WxH. Used by the 16-bit `Flat + CDL` path where
 * we cannot rely on canvas drawImage downsampling (which is 8-bit).
 */
export function downsampleLinear(buf, W, H) {
  const sw = buf.width, sh = buf.height;
  const ssx = Math.max(1, Math.round(sw / W));
  const ssy = Math.max(1, Math.round(sh / H));
  const src = buf.data;
  const out = new Float32Array(W * H * 4);
  const invN = 1 / (ssx * ssy);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let dy = 0; dy < ssy; dy++) {
        const sy = Math.min(y * ssy + dy, sh - 1);
        for (let dx = 0; dx < ssx; dx++) {
          const sx = Math.min(x * ssx + dx, sw - 1);
          const i = (sy * sw + sx) * 4;
          r += src[i]; g += src[i + 1]; b += src[i + 2]; a += src[i + 3];
        }
      }
      const o = (y * W + x) * 4;
      out[o] = r * invN; out[o + 1] = g * invN; out[o + 2] = b * invN; out[o + 3] = a * invN;
    }
  }
  return { data: out, width: W, height: H };
}

// --- helpers ----------------------------------------------------------------
export function clamp8(v) { return v < 0 ? 0 : v > 255 ? 255 : Math.round(v); }
export function clamp16(v) { return v < 0 ? 0 : v > 65535 ? 65535 : Math.round(v); }
export function luminance(r, g, b) { return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
