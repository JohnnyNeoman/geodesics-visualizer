export default {
  id: 'mandelbrot',
  name: 'Mandelbrot / Julia',
  category: 'fractal-topology',
  description: 'Escape-time fractals with deep zoom and orbit trap coloring',
  parameters: [
    { key: 'maxIter', label: 'Max iterations', type: 'int', min: 50, max: 2000, default: 300 },
    { key: 'cx', label: 'Julia c\u2091', type: 'float', min: -2, max: 2, default: -0.7, step: 0.001, keyframeable: true },
    { key: 'cy', label: 'Julia c\u1D67', type: 'float', min: -2, max: 2, default: 0.27015, step: 0.001, keyframeable: true },
    { key: 'mode', label: 'Mode', type: 'enum', options: ['mandelbrot', 'julia'], default: 'mandelbrot', excludeFromPresets: true },
    { key: 'colorMode', label: 'Color', type: 'enum', options: ['smooth', 'bands', 'orbit-trap'], default: 'smooth' },
    { key: 'blur', label: 'Blur', type: 'float', min: 0, max: 5, default: 0, step: 0.1 },
    { key: 'bloom', label: 'Bloom', type: 'float', min: 0, max: 5, default: 0, step: 0.1 },
  ],
  presets: {
    'Classic Mandelbrot': { maxIter: 300, cx: -0.7, cy: 0.27015, colorMode: 'smooth' },
    'Seahorse valley': { maxIter: 800, cx: -0.75, cy: 0.1, colorMode: 'smooth' },
    'Julia spiral': { maxIter: 500, cx: -0.7269, cy: 0.1889, colorMode: 'smooth' },
    'Julia dendrite': { maxIter: 500, cx: 0.0, cy: 1.0, colorMode: 'bands' },
    'Julia rabbit': { maxIter: 500, cx: -0.123, cy: 0.745, colorMode: 'smooth' },
  },
  motionPresets: {
    'Julia c-orbit (cardioid loop)': {
      totalFrames: 240, fps: 24, look: 'gm_frozen',
      params: { mode: 'julia', colorMode: 'smooth', maxIter: 400 },
      tracks: {
        cx: { keys: [{ frame: 0, value: 0.7 }, { frame: 60, value: 0 }, { frame: 120, value: -0.7 }, { frame: 180, value: 0 }, { frame: 240, value: 0.7 }], space: 'linear', easing: 'linear', interp: 'catmullRom' },
        cy: { keys: [{ frame: 0, value: 0 }, { frame: 60, value: 0.7 }, { frame: 120, value: 0 }, { frame: 180, value: -0.7 }, { frame: 240, value: 0 }], space: 'linear', easing: 'linear', interp: 'catmullRom' },
      },
    },
    'Julia dendrite drift': {
      totalFrames: 180, fps: 24, look: 'gm_frozen',
      params: { mode: 'julia', colorMode: 'bands', maxIter: 500 },
      tracks: { cy: { keys: [{ frame: 0, value: 0.85 }, { frame: 180, value: 1.05 }], space: 'linear', easing: 'easeInOut', interp: 'linear' } },
    },
  },
  physicsLink: "The Mandelbrot set boundary has Hausdorff dimension 2. Julia set connectivity mirrors Anderson localization: connected = localized, dust = delocalized.",
  equations: ["z\u2099\u208A\u2081 = z\u2099\u00B2 + c"],
};
