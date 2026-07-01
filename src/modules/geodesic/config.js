export default {
  id: 'geodesic',
  name: 'Geodesic Chaos',
  category: 'hamiltonian-chaos',
  description: 'Schwarzschild + Bach-Weyl ring geodesics with MEGNO chaos detection and Ricci flow uniformization',
  parameters: [
    { key: 'bRing', label: 'Ring radius', type: 'int', min: 10, max: 200, default: 25, unit: 'M' },
    { key: 'mRing', label: 'Ring mass', type: 'float', min: 0.01, max: 2, default: 0.5, step: 0.01, unit: 'M', keyframeable: true },
    { key: 'angMom', label: 'Ang. momentum', type: 'float', min: 2, max: 10, default: 4.0, step: 0.1, unit: 'M', keyframeable: true },
    { key: 'nOrbits', label: 'Orbits', type: 'int', min: 10, max: 80, default: 30 },
    { key: 'blur', label: 'Blur', type: 'float', min: 0, max: 5, default: 0, step: 0.1 },
    { key: 'bloom', label: 'Bloom', type: 'float', min: 0, max: 5, default: 0, step: 0.1 },
  ],
  presets: {
    'Default': { bRing: 25, mRing: 0.5, angMom: 4.0, nOrbits: 30 },
    'Strong perturbation': { bRing: 15, mRing: 1.5, angMom: 4.0, nOrbits: 50 },
    'Wide ring': { bRing: 100, mRing: 0.3, angMom: 6.0, nOrbits: 40 },
    'Dense near-field': { bRing: 20, mRing: 0.8, angMom: 3.5, nOrbits: 60 },
  },
  motionPresets: {
    'Ring mass perturbation': {
      totalFrames: 200, fps: 24, look: 'gm_frozen',
      tracks: { mRing: { keys: [{ frame: 0, value: 0.1 }, { frame: 200, value: 1.6 }], space: 'linear', easing: 'easeInOut', interp: 'linear' } },
    },
    'Angular momentum sweep': {
      totalFrames: 180, fps: 24, look: 'gm_frozen',
      tracks: { angMom: { keys: [{ frame: 0, value: 3.2 }, { frame: 180, value: 7 }], space: 'linear', easing: 'easeInOut', interp: 'linear' } },
    },
  },
  physicsLink: 'Geodesic deviation on curved spacetime. MEGNO = time-averaged sectional curvature along the orbit. Chaotic orbits (MEGNO > 2) have negative sectional curvature — the same curvature that Ricci flow smooths.',
  equations: [
    'D\u00B2J/ds\u00B2 + R(J, \u03B3\u0307, \u03B3\u0307, J) = 0',
    '\u2202g/\u2202t = -2 Ric(g)',
  ],
};
