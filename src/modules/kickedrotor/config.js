export default {
  id: 'kickedrotor',
  name: 'Standard Map',
  category: 'hamiltonian-chaos',
  description: 'Chirikov standard map and quantum kicked rotor with dynamical localization',
  parameters: [
    { key: 'K', label: 'K (kick strength)', type: 'float', min: 0, max: 10, default: 0.97, step: 0.01, keyframeable: true },
    { key: 'nOrbits', label: 'Orbits', type: 'int', min: 10, max: 500, default: 100 },
    { key: 'iterations', label: 'Iterations', type: 'int', min: 50, max: 10000, default: 500 },
    { key: 'hbar', label: '\u0127 (quantum)', type: 'float', min: 0.01, max: 1, default: 0.2, step: 0.01, keyframeable: true },
    { key: 'mode', label: 'Mode', type: 'enum', options: ['classical', 'quantum', 'diffusion'], default: 'classical', excludeFromPresets: true },
    { key: 'blur', label: 'Blur', type: 'float', min: 0, max: 5, default: 0, step: 0.1 },
    { key: 'bloom', label: 'Bloom', type: 'float', min: 0, max: 5, default: 0, step: 0.1 },
  ],
  presets: {
    'KAM regime (K=0.5)': { K: 0.5, nOrbits: 200, iterations: 500, hbar: 0.2 },
    'Critical (K=0.97)': { K: 0.97, nOrbits: 200, iterations: 500, hbar: 0.2 },
    'Chaotic (K=5)': { K: 5, nOrbits: 100, iterations: 1000, hbar: 0.2 },
    'Quantum localization': { K: 5, nOrbits: 1, iterations: 2000, hbar: 0.1 },
    'Diffusion comparison': { K: 5, nOrbits: 1, iterations: 2000, hbar: 0.2 },
  },
  motionPresets: {
    'K: KAM \u2192 chaos': {
      totalFrames: 220, fps: 24, look: 'gm_frozen',
      params: { mode: 'classical', nOrbits: 200 },
      tracks: { K: { keys: [{ frame: 0, value: 0.4 }, { frame: 110, value: 0.97 }, { frame: 220, value: 5 }], space: 'linear', easing: 'easeInOut', interp: 'catmullRom' } },
    },
    '\u0127 localization (quantum)': {
      totalFrames: 160, fps: 24, look: 'gm_frozen',
      params: { mode: 'quantum', K: 5 },
      tracks: { hbar: { keys: [{ frame: 0, value: 0.3 }, { frame: 160, value: 0.05 }], space: 'linear', easing: 'easeInOut', interp: 'linear' } },
    },
  },
  physicsLink: "The standard map is the canonical KAM\u2192chaos transition model. K\u2099 \u2248 0.9716 is Greene's critical point. The quantum kicked rotor exhibits dynamical localization (Anderson localization in momentum space).",
  equations: ["p\u2099\u208A\u2081 = p\u2099 + K sin(\u03B8\u2099)", "\u03B8\u2099\u208A\u2081 = \u03B8\u2099 + p\u2099\u208A\u2081"],
};
