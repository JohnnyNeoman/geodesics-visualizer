// ColorMaps.js — Unified color system for all modules
// Each palette: (t: 0–1) => [r, g, b] (0–255 integers)

export function spectral(t) {
  t = Math.max(0, Math.min(1, t));
  let r, g, b;
  if (t < 0.25)      { r = 0;              g = t * 4;            b = 1; }
  else if (t < 0.5)  { r = 0;              g = 1;                b = 1 - (t - 0.25) * 4; }
  else if (t < 0.75) { r = (t - 0.5) * 4;  g = 1;                b = 0; }
  else               { r = 1;              g = 1 - (t - 0.75) * 4; b = 0; }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

export function spectralCSS(t) {
  const [r, g, b] = spectral(t);
  return `rgb(${r},${g},${b})`;
}

export function curvature(K, maxK) {
  const t = Math.max(-1, Math.min(1, K / (maxK + 1e-10)));
  if (t < 0) {
    const s = Math.abs(t);
    return [255, Math.round(255 * (1 - s)), Math.round(255 * (1 - s))];
  } else {
    return [Math.round(255 * (1 - t)), Math.round(255 * (1 - t)), 255];
  }
}

export function curvatureCSS(K, maxK) {
  const [r, g, b] = curvature(K, maxK);
  return `rgb(${r},${g},${b})`;
}

export function viridis(t) {
  t = Math.max(0, Math.min(1, t));
  // Approximation of matplotlib viridis
  const r = Math.round(255 * Math.max(0, Math.min(1, -0.0417 + t * (0.847 + t * (-1.702 + t * 1.894)))));
  const g = Math.round(255 * Math.max(0, Math.min(1, 0.0267 + t * (1.013 + t * (-0.580 + t * 0.087)))));
  const b = Math.round(255 * Math.max(0, Math.min(1, 0.329 + t * (1.442 + t * (-4.003 + t * 3.217)))));
  return [r, g, b];
}

export function inferno(t) {
  t = Math.max(0, Math.min(1, t));
  const r = Math.round(255 * Math.max(0, Math.min(1, t * (3.177 + t * (-4.888 + t * 2.711)))));
  const g = Math.round(255 * Math.max(0, Math.min(1, t * t * (1.872 + t * (-1.683 + t * 0.811)))));
  const b = Math.round(255 * Math.max(0, Math.min(1, 0.014 + t * (2.780 + t * (-6.577 + t * 4.783)))));
  return [r, g, b];
}

export function plasma(t) {
  t = Math.max(0, Math.min(1, t));
  const r = Math.round(255 * Math.max(0, Math.min(1, 0.050 + t * (2.735 + t * (-3.890 + t * 2.105)))));
  const g = Math.round(255 * Math.max(0, Math.min(1, t * t * (0.969 + t * (0.587 - t * 0.556)))));
  const b = Math.round(255 * Math.max(0, Math.min(1, 0.530 + t * (0.867 + t * (-4.268 + t * 3.870)))));
  return [r, g, b];
}

export function twilight(t) {
  // Cyclic colormap for periodic quantities (phase, angle)
  t = Math.max(0, Math.min(1, t));
  const angle = t * 2 * Math.PI;
  const r = Math.round(128 + 127 * Math.sin(angle));
  const g = Math.round(128 + 127 * Math.sin(angle + 2.094));
  const b = Math.round(128 + 127 * Math.sin(angle + 4.189));
  return [r, g, b];
}

export function noir(t) {
  t = Math.max(0, Math.min(1, t));
  const v = Math.round(255 * t);
  const warm = Math.round(255 * t * 0.95);
  return [v, warm, Math.round(warm * 0.9)];
}

export function cyanotype(t) {
  t = Math.max(0, Math.min(1, t));
  return [Math.round(20 + 40 * t), Math.round(40 + 80 * t), Math.round(80 + 175 * t)];
}

// Discrete colormap for integer Chern numbers
const CHERN_COLORS = [
  [68, 102, 170],   // 0: blue
  [255, 136, 68],   // 1: orange
  [68, 255, 136],   // 2: green
  [255, 68, 68],    // 3: red
  [170, 68, 255],   // 4: purple
  [255, 255, 68],   // 5: yellow
  [68, 255, 255],   // 6: cyan
  [255, 68, 170],   // 7: magenta
];

export function chern(n) {
  const idx = ((n % CHERN_COLORS.length) + CHERN_COLORS.length) % CHERN_COLORS.length;
  return CHERN_COLORS[idx];
}

// Diverging colormap centered at 0.5
export function diverging(t) {
  t = Math.max(0, Math.min(1, t));
  if (t < 0.5) {
    const s = 1 - t * 2;
    return [Math.round(59 + 196 * (1 - s)), Math.round(76 + 179 * (1 - s)), Math.round(192)];
  } else {
    const s = (t - 0.5) * 2;
    return [Math.round(192), Math.round(76 + 179 * (1 - s)), Math.round(59 + 196 * (1 - s))];
  }
}

export const palettes = {
  spectral, viridis, inferno, plasma, twilight, noir, cyanotype, diverging,
};

export function getPalette(name) {
  return palettes[name] || spectral;
}
