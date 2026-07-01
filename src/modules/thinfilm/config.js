export default {
  id: 'thinfilm',
  name: 'Thin Film Iridescence',
  category: 'wave-optics',
  description: 'Quasiperiodic coating spectral color via transfer matrices',
  parameters: [
    { key: 'nLayers', label: 'Layers', type: 'int', min: 10, max: 200, default: 60 },
    { key: 'd0', label: 'd\u2080 (nm)', type: 'float', min: 50, max: 300, default: 120, step: 1, keyframeable: true },
    { key: 'lambdaMod', label: '\u03BB (modulation)', type: 'float', min: 0, max: 1, default: 0.3, step: 0.01, keyframeable: true },
    { key: 'alpha', label: '\u03B1 (quasi-period)', type: 'float', min: 0, max: 1, default: 0.618, step: 0.001, keyframeable: true },
    { key: 'nHigh', label: 'n\u2081 (high)', type: 'float', min: 1.2, max: 3.0, default: 2.4, step: 0.01, keyframeable: true },
    { key: 'nLow', label: 'n\u2082 (low)', type: 'float', min: 1.0, max: 2.0, default: 1.46, step: 0.01, keyframeable: true },
    { key: 'viewMode', label: 'View', type: 'enum', options: ['sphere', 'spectrum', 'angle-map'], default: 'sphere' },
    { key: 'blur', label: 'Blur', type: 'float', min: 0, max: 5, default: 0, step: 0.1 },
    { key: 'bloom', label: 'Bloom', type: 'float', min: 0, max: 5, default: 0, step: 0.1 },
  ],
  presets: {
    'Golden ratio (fractal)': { nLayers: 60, d0: 120, lambdaMod: 0.3, alpha: 0.618, nHigh: 2.4, nLow: 1.46, viewMode: 'sphere' },
    'Periodic (clean bands)': { nLayers: 40, d0: 140, lambdaMod: 0, alpha: 0.5, nHigh: 2.4, nLow: 1.46, viewMode: 'sphere' },
    'Soap bubble': { nLayers: 2, d0: 200, lambdaMod: 0, alpha: 0.5, nHigh: 1.33, nLow: 1.0, viewMode: 'sphere' },
    'Beetle shell': { nLayers: 100, d0: 100, lambdaMod: 0.5, alpha: 0.618, nHigh: 1.7, nLow: 1.3, viewMode: 'angle-map' },
    'Spectral detail': { nLayers: 80, d0: 120, lambdaMod: 0.3, alpha: 0.618, nHigh: 2.4, nLow: 1.46, viewMode: 'spectrum' },
  },
  motionPresets: {
    'Thickness shimmer (d\u2080)': {
      totalFrames: 200, fps: 24, look: 'gm_frozen',
      params: { viewMode: 'sphere' },
      tracks: { d0: { keys: [{ frame: 0, value: 80 }, { frame: 200, value: 220 }], space: 'linear', easing: 'easeInOut', interp: 'linear' } },
    },
    'Quasiperiod \u03B1 sweep (\u2192 golden)': {
      totalFrames: 200, fps: 24, look: 'scientific',
      params: { viewMode: 'angle-map' },
      tracks: { alpha: { keys: [{ frame: 0, value: 0.4 }, { frame: 200, value: 0.7 }], space: 'linear', easing: 'easeInOut', interp: 'linear' } },
    },
  },
  physicsLink: "Quasiperiodic thin-film stacks produce fractal reflectance spectra. The Fresnel transfer matrix is the same 2\u00D72 product as the Harper equation \u2014 the butterfly IS an iridescence spectrum.",
  equations: ["R(\u03BB) = |r|² from M\u209C\u2092\u209C = \u220F M\u2C7C"],
};
