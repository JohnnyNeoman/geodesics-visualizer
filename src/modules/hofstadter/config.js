export default {
  id: 'hofstadter',
  name: "Hofstadter Butterfly",
  category: 'fractal-topology',
  description: 'Harper equation fractal energy spectrum with Chern number coloring',
  parameters: [
    { key: 'qMax', label: 'q_max (resolution)', type: 'int', min: 20, max: 300, default: 80 },
    { key: 'lambda', label: '\u03BB (coupling)', type: 'float', min: 0.1, max: 3, default: 1, step: 0.01, keyframeable: true },
    { key: 'theta', label: '\u03B8 (phase)', type: 'float', min: 0, max: 6.283, default: 0, step: 0.01, keyframeable: true },
    { key: 'colorMode', label: 'Color', type: 'enum', options: ['density', 'gplot', 'chern', 'wannier', 'lyapunov'], default: 'density' },
    { key: 'blur', label: 'Blur', type: 'float', min: 0, max: 5, default: 0, step: 0.1 },
    { key: 'bloom', label: 'Bloom', type: 'float', min: 0, max: 5, default: 0, step: 0.1 },
  ],
  presets: {
    'Classic butterfly': { qMax: 80, lambda: 1, theta: 0, colorMode: 'density' },
    'High resolution': { qMax: 200, lambda: 1, theta: 0, colorMode: 'density' },
    'Gplot fractal (hi-res)': { qMax: 200, lambda: 1, theta: 0, colorMode: 'gplot' },
    'Chern butterfly (TKNN)': { qMax: 60, lambda: 1, theta: 0, colorMode: 'chern' },
    'Wannier phase diagram': { qMax: 140, lambda: 1, theta: 0, colorMode: 'wannier' },
    'Lyapunov colored': { qMax: 100, lambda: 1, theta: 0, colorMode: 'lyapunov' },
    'Strong coupling': { qMax: 80, lambda: 2, theta: 0, colorMode: 'density' },
    'Phase shifted': { qMax: 80, lambda: 1, theta: 1.571, colorMode: 'density' },
  },
  // Curated "maximum interest" animated sweeps the user can key off of.
  // Chern/Wannier sweeps use the 'scientific' look so the TKNN red/blue colours
  // (where RED IS MEANINGFUL = positive Chern) are never desaturated by Red Lock.
  motionPresets: {
    'Coupling \u03BB sweep (localization)': {
      totalFrames: 200, fps: 24, look: 'gm_frozen',
      params: { colorMode: 'density', qMax: 140 },
      tracks: { lambda: { keys: [{ frame: 0, value: 0.25 }, { frame: 100, value: 1 }, { frame: 200, value: 2.6 }], space: 'linear', easing: 'easeInOut', interp: 'catmullRom' } },
    },
    // The fractal Gplot sweep: high-res point-cloud density (q\u2264200) so the
    // recursive self-similar butterflies stay razor-sharp at 4K, plasma-coloured,
    // swept through the localization transition. Render raw (scientific look).
    'Gplot \u03BB fractal sweep': {
      totalFrames: 160, fps: 24, look: 'scientific',
      params: { colorMode: 'gplot', qMax: 160, densityRes: 2048 },
      tracks: { lambda: { keys: [{ frame: 0, value: 0.4 }, { frame: 80, value: 1 }, { frame: 160, value: 2.2 }], space: 'linear', easing: 'easeInOut', interp: 'catmullRom' } },
    },
    'Phase \u03BD drift (breathing spectrum)': {
      totalFrames: 180, fps: 24, look: 'gm_frozen',
      params: { colorMode: 'density', qMax: 140 },
      tracks: { theta: { keys: [{ frame: 0, value: 0 }, { frame: 180, value: 6.283 }], space: 'linear', easing: 'linear', interp: 'linear' } },
    },
    // Seamless loop: the spectrum is periodic in the phase \u03BD=\u03B8, so \u03B8: 0\u21922\u03C0 wraps
    // perfectly (frame 180 == frame 0, so we render 0..179 and it loops). Gplot
    // fractal mode -> the fine threads "breathe" as the phase drifts. Linear,
    // constant-velocity for a clean loop. Render raw (scientific).
    'Phase \u03BD breathing loop (Gplot)': {
      totalFrames: 180, fps: 30, look: 'scientific',
      params: { colorMode: 'gplot', qMax: 140, densityRes: 1600 },
      tracks: { theta: { keys: [{ frame: 0, value: 0 }, { frame: 180, value: 6.283185 }], space: 'linear', easing: 'linear', interp: 'linear' } },
    },
    'Chern reveal (q bloom)': {
      totalFrames: 160, fps: 24, look: 'scientific',
      params: { colorMode: 'chern', lambda: 1, theta: 0 },
      tracks: { qMax: { keys: [{ frame: 0, value: 10 }, { frame: 160, value: 64 }], space: 'linear', easing: 'easeInOut', interp: 'linear' } },
    },
    'Wannier fractal bloom': {
      totalFrames: 160, fps: 24, look: 'scientific',
      params: { colorMode: 'wannier', lambda: 1, theta: 0 },
      tracks: { qMax: { keys: [{ frame: 0, value: 12 }, { frame: 160, value: 160 }], space: 'linear', easing: 'easeInOut', interp: 'linear' } },
    },
  },
  physicsLink: "The Hofstadter butterfly is the energy spectrum of Bloch electrons in a magnetic field. Its fractal structure connects to the quantum Hall effect via Chern numbers and to thin-film iridescence via transfer matrices.",
  equations: ["\u03C8\u2099\u208A\u2081 + \u03C8\u2099\u208B\u2081 + 2\u03BB cos(2\u03C0n\u03B1 + \u03B8)\u03C8\u2099 = E\u03C8\u2099"],
};
