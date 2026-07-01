// Manifest.js — build / validate / parse the sequence manifest, and the
// re-render-from-manifest helper (handoff §7.4). The manifest makes any render
// reproducible and re-renderable at higher resolution: it records the physical
// params AND the grade separately (handoff §1, non-destructive).

export const SCHEMA = 'geoviz.sequence/1';

/**
 * Build a manifest object from a sequence spec + render settings.
 */
export function build(spec, extra = {}) {
  return {
    schema: SCHEMA,
    created: new Date().toISOString(),
    module: spec.module,
    tier: extra.tier || spec.tier || 'final',
    seed: spec.seed >>> 0,
    format: {
      name: spec.format.name || 'custom',
      width: spec.format.width,
      height: spec.format.height,
      aspect: spec.format.aspect || null,
    },
    supersample: spec.supersample ?? 2,
    fps: spec.fps ?? 24,
    totalFrames: spec.totalFrames,
    params: spec.params || {},
    tracks: spec.tracks || {},
    look: spec.look || { bypass: true },
    colormap: spec.colormap || null,
    output: {
      mode: spec.look?.output || spec.output?.mode || 'baked',
      bitDepth: (spec.look?.output === 'flat-cdl') ? 16 : 8,
      naming: 'frame_%05d.png',
      cdlSidecar: extra.cdlSidecar || null,
    },
  };
}

/**
 * Validate a manifest. Returns { ok, errors[] }.
 */
export function validate(m) {
  const errors = [];
  if (!m || typeof m !== 'object') return { ok: false, errors: ['not an object'] };
  if (m.schema !== SCHEMA) errors.push(`schema mismatch: ${m.schema}`);
  if (!m.module) errors.push('missing module');
  if (!m.format || !m.format.width || !m.format.height) errors.push('missing/invalid format');
  if (!Number.isFinite(m.totalFrames) || m.totalFrames < 1) errors.push('invalid totalFrames');
  if (!Number.isFinite(m.seed)) errors.push('invalid seed');
  if (!m.look) errors.push('missing look');
  // determinism flag sanity: a "scientific" output must not be non-deterministic
  if (m.look && m.look.bypass && m.look.nonDeterministic) {
    errors.push('scientific/bypass render must not be nonDeterministic');
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Parse a manifest back into a sequence spec usable by RenderEngine.
 */
export function toSpec(m) {
  return {
    module: m.module,
    tier: m.tier,
    seed: m.seed >>> 0,
    format: { name: m.format.name, width: m.format.width, height: m.format.height, aspect: m.format.aspect },
    supersample: m.supersample,
    fps: m.fps,
    totalFrames: m.totalFrames,
    params: m.params,
    tracks: m.tracks,
    look: m.look,
    colormap: m.colormap,
    output: { mode: m.output?.mode || 'baked' },
  };
}

/**
 * Re-render a locked sequence with optional overrides (handoff §7.4, §10-D):
 *   reRender(manifest, engine, { tier:'final', format: FILM_FORMATS['IMAX 1.43'], supersample:3 }, runOpts)
 * The choreography is verbatim; only fidelity changes.
 *
 * @param {Object} manifest
 * @param {RenderEngine} engine  an engine bound to the same module's contract
 * @param {Object} overrides     { tier?, format?, supersample?, look? }
 * @param {Object} runOpts       passed to engine.renderSequence (writer/signal/onProgress)
 */
export async function reRender(manifest, engine, overrides = {}, runOpts = {}) {
  const v = validate(manifest);
  if (!v.ok) throw new Error('invalid manifest: ' + v.errors.join('; '));
  const spec = toSpec(manifest);
  if (overrides.format) {
    spec.format = { ...spec.format, ...overrides.format };
  }
  if (overrides.supersample) spec.supersample = overrides.supersample;
  if (overrides.look) spec.look = { ...spec.look, ...overrides.look };
  const tier = overrides.tier || spec.tier || 'final';
  return engine.renderSequence(spec, { ...runOpts, tier });
}

export default { SCHEMA, build, validate, toSpec, reRender };
