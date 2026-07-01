// Interpolation.js — keyframe/curve engine for the render path.
//
// Generalizes the old single-segment linear `interpolateFrame` into
// per-parameter *tracks* with N keyframes, easing, linear/log space, and
// Catmull-Rom smoothing (handoff §7.1).
//
// A track:
//   {
//     keys:   [ {frame, value}, ... ]  // sorted by frame (we sort defensively)
//     space:  'linear' | 'log'         // log/geometric for zoom-like params
//     easing: 'linear'|'easeIn'|'easeOut'|'easeInOut'|'hold'  // per-segment
//     interp: 'linear' | 'catmullRom' | 'step'
//     integer: bool                    // round after interpolation
//   }
//
// `sample(tracks, frame, totalFrames)` returns a flat { key: value } object
// for the requested frame. Params not present in `tracks` are simply absent
// (the caller merges them over the static param set).

// --- easing ------------------------------------------------------------------
const EASE = {
  linear: (t) => t,
  easeIn: (t) => t * t,
  easeOut: (t) => t * (2 - t),
  easeInOut: (t) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t), // smoothstep-ish
  hold: () => 0, // value stays at the segment's start key until the next key
};
export function applyEasing(name, t) {
  const fn = EASE[name] || EASE.linear;
  return fn(t < 0 ? 0 : t > 1 ? 1 : t);
}

// --- space transforms (interpolate in linear or log domain) ------------------
function toSpace(v, space) {
  if (space === 'log') {
    // guard against <=0; geometric interpolation needs positive values
    return Math.log(Math.max(v, 1e-9));
  }
  return v;
}
function fromSpace(v, space) {
  return space === 'log' ? Math.exp(v) : v;
}

// --- Catmull-Rom (centripetal-ish, uniform) ----------------------------------
// p1,p2 are the segment endpoints; p0,p3 are neighbours for tangents.
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Evaluate a single track at an absolute frame.
 * @returns {number}
 */
export function sampleTrack(track, frame) {
  const keysRaw = track.keys || [];
  if (keysRaw.length === 0) return undefined;
  const keys = keysRaw.slice().sort((a, b) => a.frame - b.frame);
  const space = track.space || 'linear';

  // clamp outside the keyframe range (hold ends)
  if (frame <= keys[0].frame) return finalize(keys[0].value, track);
  if (frame >= keys[keys.length - 1].frame)
    return finalize(keys[keys.length - 1].value, track);

  // find the bracketing segment [k0, k1]
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1].frame <= frame) i++;
  const k0 = keys[i];
  const k1 = keys[i + 1];
  const span = k1.frame - k0.frame || 1;
  let u = (frame - k0.frame) / span; // 0..1 within segment

  const easing = k0.easing || track.easing || 'linear';
  if (easing === 'hold') return finalize(k0.value, track);
  u = applyEasing(easing, u);

  const interp = track.interp || 'linear';
  let val;
  if (interp === 'step') {
    val = k0.value;
  } else if (interp === 'catmullRom' && keys.length >= 3) {
    const pm = keys[i - 1] || k0; // neighbour before
    const pp = keys[i + 2] || k1; // neighbour after
    val = fromSpace(
      catmullRom(
        toSpace(pm.value, space),
        toSpace(k0.value, space),
        toSpace(k1.value, space),
        toSpace(pp.value, space),
        u
      ),
      space
    );
  } else {
    // linear (in the chosen space)
    const a = toSpace(k0.value, space);
    const b = toSpace(k1.value, space);
    val = fromSpace(a + (b - a) * u, space);
  }
  return finalize(val, track);
}

function finalize(v, track) {
  if (track.integer) return Math.round(v);
  return v;
}

/**
 * Sample every track for a frame.
 * @param {Object<string, Track>} tracks
 * @param {number} frame
 * @returns {Object<string, number>}
 */
export function sample(tracks, frame /*, totalFrames */) {
  const out = {};
  if (!tracks) return out;
  for (const key of Object.keys(tracks)) {
    const v = sampleTrack(tracks[key], frame);
    if (v !== undefined) out[key] = v;
  }
  return out;
}

/**
 * Build a default 2-key track from the old {startVal,endVal} shape, so the
 * existing UI keeps working while the engine becomes N-key capable.
 */
export function trackFromStartEnd(startVal, endVal, totalFrames, opts = {}) {
  return {
    keys: [
      { frame: 0, value: startVal },
      { frame: Math.max(1, totalFrames - 1), value: endVal },
    ],
    space: opts.space || 'linear',
    easing: opts.easing || 'easeInOut',
    interp: opts.interp || 'linear',
    integer: !!opts.integer,
  };
}
