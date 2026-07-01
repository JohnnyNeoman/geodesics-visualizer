export default {
  id: 'lorenz',
  name: 'Lorenz Attractor',
  category: 'continuous-chaos',
  description: 'Strange attractor of the Lorenz system with 3D rotation',
  parameters: [
    { key: 'sigma', label: '\u03C3', type: 'float', min: 0, max: 30, default: 10, step: 0.1, keyframeable: true },
    { key: 'rho', label: '\u03C1', type: 'float', min: 0, max: 50, default: 28, step: 0.1, keyframeable: true },
    { key: 'beta', label: '\u03B2', type: 'float', min: 0, max: 10, default: 2.667, step: 0.001, keyframeable: true },
    { key: 'dt', label: 'dt', type: 'float', min: 0.0001, max: 0.05, default: 0.005, step: 0.0001 },
    { key: 'steps', label: 'Steps', type: 'int', min: 1000, max: 200000, default: 50000 },
    { key: 'rotX', label: 'Rot X', type: 'float', min: -180, max: 180, default: -15, step: 1, keyframeable: true },
    { key: 'rotZ', label: 'Rot Z', type: 'float', min: -180, max: 180, default: 0, step: 1, keyframeable: true },
    { key: 'colorMode', label: 'Color', type: 'enum', options: ['velocity', 'time', 'z-depth'], default: 'velocity' },
    { key: 'blur', label: 'Blur', type: 'float', min: 0, max: 5, default: 0, step: 0.1 },
    { key: 'bloom', label: 'Bloom', type: 'float', min: 0, max: 5, default: 0, step: 0.1 },
  ],
  presets: {
    'Classic': { sigma: 10, rho: 28, beta: 2.667, dt: 0.005, steps: 50000 },
    'High rho': { sigma: 10, rho: 45, beta: 2.667, dt: 0.003, steps: 80000 },
    'Near-critical': { sigma: 10, rho: 24.1, beta: 2.667, dt: 0.005, steps: 60000 },
    'Tight spiral': { sigma: 16, rho: 45.92, beta: 4, dt: 0.003, steps: 80000 },
  },
  motionPresets: {
    '\u03C1 through chaos (period-doubling)': {
      totalFrames: 220, fps: 24, look: 'gm_frozen',
      params: { colorMode: 'velocity' },
      tracks: { rho: { keys: [{ frame: 0, value: 14 }, { frame: 220, value: 45 }], space: 'linear', easing: 'easeInOut', interp: 'linear' } },
    },
    'Turntable (3D orbit)': {
      totalFrames: 240, fps: 24, look: 'gm_frozen',
      tracks: { rotZ: { keys: [{ frame: 0, value: -180 }, { frame: 240, value: 180 }], space: 'linear', easing: 'linear', interp: 'linear' } },
    },
    '\u03C3 collapse': {
      totalFrames: 180, fps: 24, look: 'gm_frozen',
      tracks: { sigma: { keys: [{ frame: 0, value: 16 }, { frame: 180, value: 4 }], space: 'linear', easing: 'easeInOut', interp: 'linear' } },
    },
  },
  physicsLink: "The Lorenz system is the canonical dissipative chaotic attractor. At \u03C1=28, two lobes create the 'butterfly'. The system has Hausdorff dimension \u22482.06 and positive maximal Lyapunov exponent.",
  equations: ["d\u03C3/dt = \u03C3(y-x)", "dy/dt = x(\u03C1-z)-y", "dz/dt = xy-\u03B2z"],
};
