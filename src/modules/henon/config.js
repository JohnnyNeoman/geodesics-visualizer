export default {
  id: 'henon',
  name: 'H\u00E9non Map',
  category: 'hamiltonian-chaos',
  description: 'Area-preserving quadratic map exhibiting strange attractors and KAM breakdown',
  parameters: [
    { key: 'a', label: 'a', type: 'float', min: 0, max: 2, default: 1.4, step: 0.001, keyframeable: true },
    { key: 'b', label: 'b', type: 'float', min: 0, max: 1, default: 0.3, step: 0.001, keyframeable: true },
    { key: 'iterations', label: 'Iterations', type: 'int', min: 1000, max: 500000, default: 50000 },
    { key: 'colorMode', label: 'Color', type: 'enum', options: ['lyapunov', 'density', 'orbit-age', 'parameter-space'], default: 'lyapunov' },
    { key: 'blur', label: 'Blur', type: 'float', min: 0, max: 5, default: 0, step: 0.1 },
    { key: 'bloom', label: 'Bloom', type: 'float', min: 0, max: 5, default: 0, step: 0.1 },
  ],
  presets: {
    'Classic attractor': { a: 1.4, b: 0.3, iterations: 50000, colorMode: 'orbit-age' },
    'Conservative (area-preserving)': { a: 1.0, b: 1.0, iterations: 100000, colorMode: 'lyapunov' },
    'Period-doubling onset': { a: 1.06, b: 0.3, iterations: 50000, colorMode: 'orbit-age' },
    'Near-critical': { a: 1.2, b: 0.3, iterations: 80000, colorMode: 'density' },
  },
  motionPresets: {
    'a bifurcation (1.0 \u2192 1.42)': {
      totalFrames: 220, fps: 24, look: 'gm_frozen',
      params: { colorMode: 'density', b: 0.3 },
      tracks: { a: { keys: [{ frame: 0, value: 1.0 }, { frame: 220, value: 1.42 }], space: 'linear', easing: 'easeInOut', interp: 'linear' } },
    },
    'b contraction': {
      totalFrames: 180, fps: 24, look: 'gm_frozen',
      params: { colorMode: 'density', a: 1.4 },
      tracks: { b: { keys: [{ frame: 0, value: 0.1 }, { frame: 180, value: 0.3 }], space: 'linear', easing: 'easeInOut', interp: 'linear' } },
    },
  },
  physicsLink: "Discrete Poincar\u00E9 map of a Hamiltonian flow. The strange attractor's fractal dimension connects to Hofstadter's butterfly self-similarity.",
  equations: ["x' = 1 - ax\u00B2 + y", "y' = bx"],
};
