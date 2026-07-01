// lookPresets.js — the named looks as DATA (handoff §6.2).
//
// The look is data, not code branches. The panel edits a working copy; the
// manifest stores the resolved config. Every node is fully specified so a
// preset is self-describing and reproducible.
//
// Gothic Mechanica canon encoded here: Burkean Sublime; frozen industrial;
// Kodachrome 35mm grain; Ron Cobb / Nostromo restraint; carbon-alloy ceramic
// + brass heraldic accents; RED ONLY ON BIOLOGICAL MARKERS; cold, monumental.

// A complete `look` config. Field-by-field so order/intent is explicit.
export function defaultLook() {
  return {
    preset: 'scientific',
    bypass: false,            // §5.1 grade bypass = ground truth
    nonDeterministic: false,  // set true when grain/weave are animated

    exposure: 0.0,            // EV
    whiteBalance: { temp: 0, tint: 0 }, // -100..100 each

    halation: { amount: 0.0, threshold: 0.75, radius: 6 }, // linear-light gather
    bloom: 0.0,              // shares the halation node (additive weight)

    tone: { curve: 'aces', contrast: 1.0, shoulder: 0.5 }, // filmic
    lift: 0.0,              // black point raise 0..0.1
    highlightRolloff: 0.0,  // 0..1 extra shoulder

    saturation: 1.0,        // 0..2
    splitTone: { shadow: [0, 0, 0], highlight: [0, 0, 0], strength: 0 },

    redLock: false,         // §5.1 red semiotic guardrail (on for gm_*)

    grain: { amount: 0.0, size: 1.0, animate: false },
    vignette: { amount: 0.0, feather: 0.5 },
    framing: { aspect: null, gateWeave: 0 }, // letterbox to aspect; weave px

    overlayAboveGrade: true, // crisp annotations by default
    output: 'baked',         // 'baked' | 'flat-cdl'
  };
}

function merge(base, over) {
  const out = { ...base, ...over };
  for (const k of Object.keys(over)) {
    if (over[k] && typeof over[k] === 'object' && !Array.isArray(over[k])) {
      out[k] = { ...base[k], ...over[k] };
    }
  }
  return out;
}

export const LOOK_PRESETS = {
  // Ground truth — no grade. Perceptual colormap, sRGB, crisp overlays.
  scientific: merge(defaultLook(), {
    preset: 'scientific',
    bypass: true,
    redLock: false,
    overlayAboveGrade: true,
  }),

  // House default: cold, monumental, frozen industrial.
  gm_frozen: merge(defaultLook(), {
    preset: 'gm_frozen',
    bypass: false,
    exposure: 0.1,
    whiteBalance: { temp: -22, tint: -6 },   // cool, faint cyan
    halation: { amount: 0.32, threshold: 0.78, radius: 7 },
    bloom: 0.12,
    tone: { curve: 'kodachrome', contrast: 1.18, shoulder: 0.55 },
    lift: 0.012,                             // rich but not crushed-to-mud
    highlightRolloff: 0.35,
    saturation: 0.82,
    // cyan-in-shadows / amber-in-highlights split
    splitTone: { shadow: [40, 70, 95], highlight: [120, 96, 50], strength: 0.18 },
    redLock: true,
    grain: { amount: 0.16, size: 1.1, animate: false }, // Kodachrome-fine, static
    vignette: { amount: 0.34, feather: 0.55 },
    framing: { aspect: null, gateWeave: 0 },
    overlayAboveGrade: true,
    output: 'baked',
  }),

  // Warm sibling for forge/energy/ignition beats. Use sparingly.
  gm_furnace: merge(defaultLook(), {
    preset: 'gm_furnace',
    bypass: false,
    exposure: 0.15,
    whiteBalance: { temp: 30, tint: 6 },     // amber/brass
    halation: { amount: 0.5, threshold: 0.7, radius: 9 }, // hotter highlights
    bloom: 0.22,
    tone: { curve: 'kodachrome', contrast: 1.28, shoulder: 0.5 },
    lift: 0.008,
    highlightRolloff: 0.25,
    saturation: 0.9,
    splitTone: { shadow: [60, 50, 40], highlight: [150, 100, 40], strength: 0.22 },
    redLock: true,                           // red still means biology
    grain: { amount: 0.16, size: 1.1, animate: false },
    vignette: { amount: 0.3, feather: 0.5 },
    overlayAboveGrade: true,
    output: 'baked',
  }),

  // "Recovered footage": heavier grain (optionally animated), gate weave,
  // lower saturation, soft. Breaks strict determinism when animated.
  gm_archive: merge(defaultLook(), {
    preset: 'gm_archive',
    bypass: false,
    nonDeterministic: true,                  // animated grain + weave
    exposure: 0.0,
    whiteBalance: { temp: -8, tint: 8 },
    halation: { amount: 0.28, threshold: 0.72, radius: 8 },
    bloom: 0.14,
    tone: { curve: 'kodachrome', contrast: 1.12, shoulder: 0.6 },
    lift: 0.02,
    highlightRolloff: 0.4,
    saturation: 0.7,
    splitTone: { shadow: [50, 60, 70], highlight: [110, 95, 60], strength: 0.15 },
    redLock: true,
    grain: { amount: 0.36, size: 1.4, animate: true },
    vignette: { amount: 0.4, feather: 0.6 },
    framing: { aspect: null, gateWeave: 1.2 }, // subtle weave
    overlayAboveGrade: true,
    output: 'baked',
  }),
};

export function getPreset(name) {
  const p = LOOK_PRESETS[name];
  return p ? JSON.parse(JSON.stringify(p)) : defaultLook();
}

export const PRESET_NAMES = Object.keys(LOOK_PRESETS);
