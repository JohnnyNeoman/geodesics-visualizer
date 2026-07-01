export default {
  id: 'hyperbolic',
  name: 'Poincar\u00E9 Disk',
  category: 'geometric-flow',
  description: 'Geodesics on constant negative curvature with {p,q} tessellations',
  parameters: [
    { key: 'p', label: 'p (polygon sides)', type: 'int', min: 3, max: 12, default: 5 },
    { key: 'q', label: 'q (vertex valence)', type: 'int', min: 3, max: 12, default: 4 },
    { key: 'depth', label: 'Tessellation depth', type: 'int', min: 1, max: 6, default: 3 },
    { key: 'nGeodesics', label: 'Geodesic count', type: 'int', min: 1, max: 50, default: 12 },
    { key: 'showTessellation', label: 'Show', type: 'enum', options: ['both', 'geodesics', 'tessellation'], default: 'both' },
    { key: 'blur', label: 'Blur', type: 'float', min: 0, max: 5, default: 0, step: 0.1 },
    { key: 'bloom', label: 'Bloom', type: 'float', min: 0, max: 5, default: 0, step: 0.1 },
  ],
  presets: {
    'Pentagonal {5,4}': { p: 5, q: 4, depth: 3, nGeodesics: 12, showTessellation: 'both' },
    'Order-7 triangular {3,7}': { p: 3, q: 7, depth: 4, nGeodesics: 8, showTessellation: 'both' },
    'Right-angle pentagons {5,4}': { p: 5, q: 4, depth: 4, nGeodesics: 0, showTessellation: 'tessellation' },
    'Geodesic spray': { p: 7, q: 3, depth: 2, nGeodesics: 30, showTessellation: 'geodesics' },
  },
  motionPresets: {
    'Geodesic spray bloom': {
      totalFrames: 200, fps: 24, look: 'gm_frozen',
      params: { showTessellation: 'both', p: 5, q: 4, depth: 3 },
      tracks: { nGeodesics: { keys: [{ frame: 0, value: 3 }, { frame: 200, value: 40 }], space: 'linear', easing: 'easeInOut', interp: 'linear', integer: true } },
    },
    'Tessellation depth grow': {
      totalFrames: 120, fps: 12, look: 'gm_frozen',
      params: { showTessellation: 'tessellation', p: 5, q: 4, nGeodesics: 0 },
      tracks: { depth: { keys: [{ frame: 0, value: 1 }, { frame: 120, value: 5 }], space: 'linear', easing: 'linear', interp: 'linear', integer: true } },
    },
  },
  physicsLink: "The Poincar\u00E9 disk models hyperbolic geometry (K = -1). Geodesics are circular arcs orthogonal to the boundary. The {p,q} tessellations exist iff (p-2)(q-2) > 4.",
  equations: ["ds\u00B2 = 4(dx\u00B2 + dy\u00B2) / (1 - x\u00B2 - y\u00B2)\u00B2"],
};
