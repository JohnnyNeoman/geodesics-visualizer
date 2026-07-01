export default {
  id: 'mira',
  name: 'Mira Map',
  category: 'hamiltonian-chaos',
  description: 'Gumowski-Mira two-dimensional discrete attractor',
  parameters: [
    { key: 'a', label: 'a', type: 'float', min: -1, max: 1, default: 0.7, step: 0.001, keyframeable: true },
    { key: 'b', label: 'b', type: 'float', min: 0, max: 1, default: 1.0, step: 0.001, keyframeable: true },
    { key: 'iterations', label: 'Iterations', type: 'int', min: 1000, max: 500000, default: 50000 },
    { key: 'colorMode', label: 'Color', type: 'enum', options: ['orbit-age', 'density'], default: 'orbit-age' },
    { key: 'blur', label: 'Blur', type: 'float', min: 0, max: 5, default: 0, step: 0.1 },
    { key: 'bloom', label: 'Bloom', type: 'float', min: 0, max: 5, default: 0, step: 0.1 },
  ],
  presets: {
    'Classic Mira': { a: 0.7, b: 1.0, iterations: 50000 },
    'Curly attractor': { a: -0.48, b: 0.93, iterations: 100000 },
    'Dense fill': { a: 0.3, b: 1.0, iterations: 100000 },
    'Feathered': { a: -0.38, b: 0.99, iterations: 80000 },
  },
  motionPresets: {
    'a morph (structure bloom)': {
      totalFrames: 240, fps: 24, look: 'gm_frozen',
      params: { colorMode: 'orbit-age', b: 1.0 },
      tracks: { a: { keys: [{ frame: 0, value: -0.5 }, { frame: 120, value: 0.2 }, { frame: 240, value: 0.7 }], space: 'linear', easing: 'easeInOut', interp: 'catmullRom' } },
    },
    'b dissipation': {
      totalFrames: 180, fps: 24, look: 'gm_frozen',
      params: { colorMode: 'orbit-age', a: -0.48 },
      tracks: { b: { keys: [{ frame: 0, value: 0.9 }, { frame: 180, value: 1.0 }], space: 'linear', easing: 'easeInOut', interp: 'linear' } },
    },
  },
  physicsLink: "The Gumowski-Mira map produces exquisitely structured attractors from the nonlinearity F(x) = ax + 2(1-a)x\u00B2/(1+x\u00B2). The b parameter controls dissipation \u2014 at b=1 the map is area-preserving.",
  equations: ["x' = by + F(x)", "y' = -x + F(x')", "F(x) = ax + 2(1-a)x\u00B2/(1+x\u00B2)"],
};
