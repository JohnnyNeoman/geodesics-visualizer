// renderSeq.js — render a FINAL sequence from a module's motion preset using
// the real RenderEngine, streaming each frame to the save_server. This is the
// same pipeline the in-app "Render -> Folder" button drives; we substitute the
// File System Access folder picker (which needs a user gesture) with the local
// save_server so the run can be launched programmatically.
//
// Here: Hofstadter "Chern reveal (q bloom)" — q_max swept 10 -> 64, the TKNN
// Chern-coloured butterfly blooming into focus — at 4K UHD, Final tier.
//
// Query params: ?ss=2  ?fmt=4K%20UHD  ?frames=160   (for probing/overrides)

import RenderEngine from './core/RenderEngine.js';
import { getPreset } from './core/lookPresets.js';
import { build as buildManifest } from './core/Manifest.js';
import * as hof from './modules/hofstadter/HofstadterRenderer.jsx';
import cfg from './modules/hofstadter/config.js';

const SAVE = 'http://127.0.0.1:7801/save/';
const FORMATS = {
  '4K UHD': { name: '4K UHD', width: 3840, height: 2160, aspect: '16:9' },
  '1080p': { name: '1080p', width: 1920, height: 1080, aspect: '16:9' },
};

const q = new URLSearchParams(location.search);
const ss = parseInt(q.get('ss') || '2', 10);
const fmtName = q.get('fmt') || '4K UHD';
const framesOverride = q.get('frames') ? parseInt(q.get('frames'), 10) : null;

// Which motion preset to render (?preset=...), default = Chern reveal.
const presetName = q.get('preset') || 'Chern reveal (q bloom)';
const mp = cfg.motionPresets[presetName];
if (!mp) throw new Error('unknown preset: ' + presetName);
// Optional look override (?look=scientific for a "raw" ungraded sweep).
const lookOverride = q.get('look') || null;
const slug = (q.get('job') || presetName)
  .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const JOB = `hofstadter_${slug}${lookOverride ? '_' + lookOverride : ''}_${fmtName.toLowerCase().replace(/\s+/g, '')}`;

function defaultParams() {
  const p = {};
  for (const par of cfg.parameters) {
    p[par.key] = par.default !== undefined ? par.default : (par.options ? par.options[0] : 0);
  }
  return { ...p, ...(mp.params || {}) };
}

const spec = {
  module: 'hofstadter',
  seed: 1337,
  format: FORMATS[fmtName] || FORMATS['4K UHD'],
  supersample: ss,
  fps: mp.fps || 24,
  totalFrames: framesOverride || mp.totalFrames,
  params: defaultParams(),
  tracks: mp.tracks,
  look: getPreset(lookOverride || mp.look), // scientific => bypass (raw ground truth)
  colormap: (mp.params && mp.params.colorMode) || 'density',
};

const pad5 = (n) => String(n).padStart(5, '0');
async function post(name, blob) { await fetch(SAVE + name, { method: 'POST', body: blob }); }

const statusEl = document.getElementById('status');
const previewEl = document.getElementById('preview');
window.__SEQ = { running: true, frame: 0, total: spec.totalFrames, errors: [], cancel: false };

(async function run() {
  const contract = hof.createFilmContract();
  const engine = new RenderEngine(contract, {});
  try {
    await post(`${JOB}/manifest.json`,
      new Blob([JSON.stringify(buildManifest(spec, { tier: 'final' }), null, 2)], { type: 'application/json' }));

    const t0 = performance.now();
    for (let i = 0; i < spec.totalFrames; i++) {
      if (window.__SEQ.cancel) { statusEl.textContent = 'CANCELLED at frame ' + i; window.__SEQ.running = false; return; }
      const { blob } = await engine.renderFrame(i, spec, 'final');
      await post(`${JOB}/frame_${pad5(i)}.png`, blob);

      const el = (performance.now() - t0) / 1000;
      const done = i + 1;
      const fps = done / el;
      const eta = (spec.totalFrames - done) / Math.max(fps, 1e-6);
      window.__SEQ = { running: true, frame: done, total: spec.totalFrames, errors: [], eta, fps, elapsed: el, cancel: window.__SEQ.cancel };
      statusEl.textContent =
        `frame ${done}/${spec.totalFrames} \u00B7 ${spec.format.width}\u00D7${spec.format.height} ss${ss} \u00B7 ` +
        `${el.toFixed(1)}s elapsed \u00B7 ETA ${eta.toFixed(0)}s \u00B7 ${fps.toFixed(2)} fps`;
      if (previewEl.src) URL.revokeObjectURL(previewEl.src);
      previewEl.src = URL.createObjectURL(blob);
    }
    window.__SEQ.running = false;
    statusEl.textContent =
      `DONE \u00B7 ${spec.totalFrames} frames \u2192 renders/${JOB}/  \u00B7  ` +
      `ffmpeg -framerate ${spec.fps} -i frame_%05d.png -c:v libx264 -pix_fmt yuv420p -crf 16 ${JOB}.mp4`;
  } catch (e) {
    window.__SEQ.running = false;
    window.__SEQ.errors.push(String(e && e.message || e));
    statusEl.textContent = 'ERROR: ' + (e && e.message || e);
    console.error(e);
  } finally {
    try { contract.dispose(); } catch (_) {}
  }
})();
