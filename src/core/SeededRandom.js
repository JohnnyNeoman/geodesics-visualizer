// SeededRandom.js — small, fast, seedable PRNG for the render path.
//
// Single source of randomness for film-grade rendering. No Math.random(),
// Date.now(), or performance.now() may be used in compute/render code that
// must be deterministic; route everything through here instead.
//
// Determinism contract (handoff §4, §7.2):
//   A sequence is a function of (module, params(t), seed). Identical inputs
//   must yield byte-identical frames. The grain layer derives a sub-seed so
//   that, by default, grain is *static* across frames (same pattern every
//   frame) and only becomes per-frame when explicitly animated.

// ---------------------------------------------------------------------------
// Hash / seed mixing — splitmix32. Turns any 32-bit integer into a
// well-distributed seed. Used to derive independent streams from one master.
// ---------------------------------------------------------------------------
export function splitmix32(a) {
  return function () {
    a |= 0;
    a = (a + 0x9e3779b9) | 0;
    let t = a ^ (a >>> 16);
    t = Math.imul(t, 0x21f0aaad);
    t = t ^ (t >>> 15);
    t = Math.imul(t, 0x735a2d97);
    return ((t = t ^ (t >>> 15)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// mulberry32 — fast 32-bit PRNG. Returns floats in [0, 1).
// ---------------------------------------------------------------------------
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Derive a stable 32-bit integer sub-seed from a master seed + a string label.
// Used to give each consumer (grain, ICs, sampling) an independent stream.
export function deriveSeed(masterSeed, label = '') {
  let h = (masterSeed >>> 0) ^ 0x9e3779b9;
  for (let i = 0; i < label.length; i++) {
    h = Math.imul(h ^ label.charCodeAt(i), 0x01000193);
  }
  return (h >>> 0);
}

// ---------------------------------------------------------------------------
// Rng — thin object wrapper with the helpers compute code usually wants.
// ---------------------------------------------------------------------------
export class Rng {
  constructor(seed = 0) {
    this.seed = seed >>> 0;
    this._next = mulberry32(this.seed);
  }
  // float in [0,1)
  next() { return this._next(); }
  // float in [min,max)
  range(min, max) { return min + (max - min) * this._next(); }
  // integer in [min,max] inclusive
  int(min, max) { return Math.floor(min + (max - min + 1) * this._next()); }
  // standard-normal via Box–Muller (deterministic)
  normal() {
    const u1 = Math.max(1e-12, this._next());
    const u2 = this._next();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }
  reset() { this._next = mulberry32(this.seed); }
}

export function makeRng(seed = 0) {
  return new Rng(seed >>> 0);
}

// Grain seed derivation (handoff §7.2): static unless animated.
//   static  : grainSeed(seed)            -> same every frame
//   animated: grainSeed(seed, frameIndex)-> varies per frame
export function grainSeed(seed, frameIndex = null) {
  const base = (seed >>> 0) ^ 0x9e3779b9;
  if (frameIndex == null) return base >>> 0;
  return deriveSeed(base, 'grain#' + frameIndex);
}
