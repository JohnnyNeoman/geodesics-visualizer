// renderAll.js — drives the REAL film pipeline (each module's film contract +
// RenderEngine + LookGrade) entirely in the browser to produce a frame per
// module in two looks (scientific / gm_frozen), streams each PNG to the local
// save_server (-> ../renders/), and shows a thumbnail grid for review.
//
// Open via the dev server at /render_all.html. This doubles as a "render all"
// smoke test that every migrated module's contract computes + rasters cleanly.

import RenderEngine from './core/RenderEngine.js';
import { getPreset } from './core/lookPresets.js';

import * as geodesic from './modules/geodesic/GeodesicModule.jsx';
import geodesicCfg from './modules/geodesic/config.js';
import * as henon from './modules/henon/HenonRenderer.jsx';
import henonCfg from './modules/henon/config.js';
import * as kicked from './modules/kickedrotor/KickedRotorRenderer.jsx';
import kickedCfg from './modules/kickedrotor/config.js';
import * as mira from './modules/mira/MiraRenderer.jsx';
import miraCfg from './modules/mira/config.js';
import * as lorenz from './modules/lorenz/LorenzRenderer.jsx';
import lorenzCfg from './modules/lorenz/config.js';
import * as rossler from './modules/rossler/RosslerRenderer.jsx';
import rosslerCfg from './modules/rossler/config.js';
import * as mandelbrot from './modules/mandelbrot/MandelbrotRenderer.jsx';
import mandelbrotCfg from './modules/mandelbrot/config.js';
import * as hofstadter from './modules/hofstadter/HofstadterRenderer.jsx';
import hofstadterCfg from './modules/hofstadter/config.js';
import * as hyperbolic from './modules/hyperbolic/HyperbolicRenderer.jsx';
import hyperbolicCfg from './modules/hyperbolic/config.js';
import * as thinfilm from './modules/thinfilm/ThinFilmRenderer.jsx';
import thinfilmCfg from './modules/thinfilm/config.js';

const SAVE = 'http://127.0.0.1:7799/save/';
const FORMAT = { name: 'Preview', width: 960, height: 540, aspect: '16:9' };
const MANDELBROT_VIEW = { xMin: -2.5, xMax: 1.0, yMin: -1.2, yMax: 1.2 };

const MODS = [
  { id: 'geodesic',    cfg: geodesicCfg,   make: () => geodesic.createFilmContract() },
  { id: 'henon',       cfg: henonCfg,      make: () => henon.createFilmContract() },
  { id: 'kickedrotor', cfg: kickedCfg,     make: () => kicked.createFilmContract() },
  { id: 'mira',        cfg: miraCfg,       make: () => mira.createFilmContract() },
  { id: 'lorenz',      cfg: lorenzCfg,     make: () => lorenz.createFilmContract() },
  { id: 'rossler',     cfg: rosslerCfg,    make: () => rossler.createFilmContract() },
  { id: 'mandelbrot',  cfg: mandelbrotCfg, make: () => mandelbrot.createFilmContract(() => MANDELBROT_VIEW) },
  { id: 'hofstadter',  cfg: hofstadterCfg, make: () => hofstadter.createFilmContract() },
  // TKNN / Wannier topology — red is MEANINGFUL (positive Chern), so render in
  // the scientific look (no Red Lock desaturation).
  { id: 'hofstadter_chern',   cfg: hofstadterCfg, make: () => hofstadter.createFilmContract(),
    override: { colorMode: 'chern', qMax: 60, lambda: 1, theta: 0 }, looks: [['sci', 'scientific']] },
  { id: 'hofstadter_wannier', cfg: hofstadterCfg, make: () => hofstadter.createFilmContract(),
    override: { colorMode: 'wannier', qMax: 140, lambda: 1, theta: 0 }, looks: [['sci', 'scientific']] },
  { id: 'hyperbolic',  cfg: hyperbolicCfg, make: () => hyperbolic.createFilmContract() },
  { id: 'thinfilm',    cfg: thinfilmCfg,   make: () => thinfilm.createFilmContract() },
];

const LOOKS = [['raw', 'scientific'], ['gm', 'gm_frozen']];

function defaultParams(cfg, override) {
  const p = {};
  for (const par of cfg.parameters) {
    p[par.key] = par.default !== undefined ? par.default : (par.options ? par.options[0] : 0);
  }
  return { ...p, ...(override || {}) };
}

async function post(name, blob) {
  try { await fetch(SAVE + name, { method: 'POST', body: blob }); }
  catch (e) { console.warn('save failed for', name, e.message); }
}

const grid = document.getElementById('grid');
const statusEl = document.getElementById('status');
window.__GALLERY = { done: [], errors: [], running: true };

function card(mod) {
  const el = document.createElement('div');
  el.className = 'card';
  el.innerHTML = `<h2>${mod.id}</h2><div class="pair"></div>`;
  grid.appendChild(el);
  return el.querySelector('.pair');
}

function thumb(pair, tag, blob) {
  const fig = document.createElement('figure');
  const img = document.createElement('img');
  img.src = URL.createObjectURL(blob);
  fig.appendChild(img);
  const cap = document.createElement('figcaption');
  cap.textContent = tag === 'raw' ? 'scientific (raw)' : 'gm_frozen (graded)';
  fig.appendChild(cap);
  pair.appendChild(fig);
}

(async function run() {
  let n = 0;
  for (const mod of MODS) {
    const pair = card(mod);
    let contract;
    try {
      contract = mod.make();
      const engine = new RenderEngine(contract, {});
      const params = defaultParams(mod.cfg, mod.override);
      const looks = mod.looks || LOOKS;
      for (const [tag, lookName] of looks) {
        const spec = {
          module: mod.id, seed: 1337, format: FORMAT, supersample: 2,
          fps: 24, totalFrames: 1, params, tracks: {},
          look: getPreset(lookName), colormap: params.colorMode || null,
        };
        const { blob } = await engine.renderFrame(0, spec, 'final');
        await post(`${mod.id}_${tag}.png`, blob);
        thumb(pair, tag, blob);
        window.__GALLERY.done.push(`${mod.id}_${tag}`);
      }
      n++;
      statusEl.textContent = `rendered ${n}/${MODS.length} modules · ${window.__GALLERY.done.length} frames → ../renders/`;
    } catch (e) {
      console.error('render failed for', mod.id, e);
      window.__GALLERY.errors.push(`${mod.id}: ${e.message}`);
      const err = document.createElement('div');
      err.className = 'err';
      err.textContent = `ERROR: ${e.message}`;
      pair.appendChild(err);
    } finally {
      try { contract && contract.dispose(); } catch (_) {}
    }
  }
  window.__GALLERY.running = false;
  statusEl.textContent = `DONE · ${window.__GALLERY.done.length} frames saved to ../renders/` +
    (window.__GALLERY.errors.length ? ` · ${window.__GALLERY.errors.length} errors` : ' · no errors');
  await post('_manifest.json', new Blob([JSON.stringify(window.__GALLERY, null, 2)], { type: 'application/json' }));
})();
