export default {
  id: 'rossler',
  name: 'R\u00F6ssler Attractor',
  category: 'continuous-chaos',
  description: 'Band-merging attractor with period-doubling route to chaos',
  parameters: [
    { key: 'a', label: 'a', type: 'float', min: 0, max: 1, default: 0.2, step: 0.001, keyframeable: true },
    { key: 'b', label: 'b', type: 'float', min: 0, max: 1, default: 0.2, step: 0.001, keyframeable: true },
    { key: 'c', label: 'c', type: 'float', min: 0, max: 30, default: 5.7, step: 0.01, keyframeable: true },
    { key: 'dt', label: 'dt', type: 'float', min: 0.001, max: 0.1, default: 0.01, step: 0.001 },
    { key: 'steps', label: 'Steps', type: 'int', min: 5000, max: 300000, default: 80000 },
    { key: 'rotX', label: 'Rot X', type: 'float', min: -180, max: 180, default: -20, step: 1, keyframeable: true },
    { key: 'rotZ', label: 'Rot Z', type: 'float', min: -180, max: 180, default: 0, step: 1, keyframeable: true },
    { key: 'colorMode', label: 'Color', type: 'enum', options: ['velocity', 'time', 'z-depth'], default: 'velocity' },
    { key: 'blur', label: 'Blur', type: 'float', min: 0, max: 5, default: 0, step: 0.1 },
    { key: 'bloom', label: 'Bloom', type: 'float', min: 0, max: 5, default: 0, step: 0.1 },
  ],
  presets: {
    'Classic': { a: 0.2, b: 0.2, c: 5.7, dt: 0.01, steps: 80000 },
    'Funnel': { a: 0.2, b: 0.2, c: 9.0, dt: 0.005, steps: 100000 },
    'Band-merge': { a: 0.36, b: 0.4, c: 4.5, dt: 0.01, steps: 80000 },
    'Screw-type': { a: 0.343, b: 2, c: 4, dt: 0.01, steps: 80000 },
  },
  motionPresets: {
    'c period-doubling cascade': {
      totalFrames: 220, fps: 24, look: 'gm_frozen',
      params: { colorMode: 'velocity' },
      tracks: { c: { keys: [{ frame: 0, value: 2.5 }, { frame: 220, value: 9 }], space: 'linear', easing: 'easeInOut', interp: 'linear' } },
    },
    'Turntable (3D orbit)': {
      totalFrames: 240, fps: 24, look: 'gm_frozen',
      tracks: { rotZ: { keys: [{ frame: 0, value: -180 }, { frame: 240, value: 180 }], space: 'linear', easing: 'linear', interp: 'linear' } },
    },
  },
  physicsLink: "The R\u00F6ssler system generates chaos from a single nonlinearity (xz term). As c increases, the attractor undergoes period-doubling bifurcations to chaos, then band-merging creates the 'funnel' regime.",
  equations: ["dx/dt = -y - z", "dy/dt = x + ay", "dz/dt = b + z(x - c)"],
};
