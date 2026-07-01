# FILM-GRADE RENDER HANDOFF — Mathematical Geodesic Visualizer

**Target:** Claude Code, executing inside `C:\Users\John\Downloads\MCP_Folder\Geodesics_files\`
**Scope:** Convert the existing PNG-sequence export into a film-grade, two-pass render instrument with a non-destructive, dial-able look system aligned to the Gothic Mechanica aesthetic — without compromising scientific accuracy.
**Status of the codebase this extends:** The Vite + React app is fully scaffolded. `src/modules/` holds 10 modules (geodesic, henon, kickedrotor, mira, lorenz, rossler, mandelbrot, hofstadter, hyperbolic, thinfilm). `src/core/` holds the shared infra (CanvasRenderer, ColorMaps, CoordinateSystem, WorkerPool, ParameterPanel, FrameExporter, TransferMatrix, CIEColorMatch, TridiagonalEigen, FFT, AnimationTimeline, ODE3DUtils, PostProcess, theme). The original architecture handoff is `HANDOFF.md` — **do not overwrite it; this document supersedes only the export/render path.**

> **Before writing any code:** read the *current* contents of `src/core/FrameExporter.js`, `src/core/AnimationTimeline.jsx`, `src/core/WorkerPool.js`, `src/core/PostProcess.js`, `src/core/ColorMaps.js`, `src/core/CanvasRenderer.js`, `src/moduleRegistry.js`, and at least two module `index.js` files (one worker-backed: `hofstadter` or `mandelbrot`; one trajectory-based: `lorenz` or `geodesic`). Several signatures below assume those files; reconcile against reality before editing.

---

## 0. The one-paragraph summary

We are building a **render instrument**, not a screenshot button. Every module computes a *physically/mathematically accurate* result that is deterministic given a seed. That result is mapped to a base image through a perceptual scientific colormap. A **non-destructive look grade** is then applied in linear light to push the frame toward the Gothic Mechanica final look. Frames are rendered at an **exact film resolution** on an offscreen surface, **supersampled**, captured only after compute has **genuinely finished**, and **streamed to a folder on disk** as numbered PNGs plus a JSON manifest. Two quality tiers — **Scout** (fast, for choreographing a sequence) and **Final** (locked, fine-grained) — share one pipeline. The look is always bypassable so the raw science is one toggle away, and every render is reproducible from its manifest.

---

## 1. Design principles (non-negotiable)

1. **Truth and look are separate stages.** Computation produces physical truth. The look grade is a display-stage transform applied *after* the data→image mapping. The grade never feeds back into the math. A scientist can disable it and see ground truth.
2. **Non-destructive, recoverable.** The manifest records the physical parameters *and* the grade separately. You can always re-derive the raw data, re-render at higher resolution, or reproduce the exact look later.
3. **Resolution independence.** Output resolution is a property of the render, not of the visible canvas or the display's `devicePixelRatio`. "4K" means 3840×2160 regardless of window size.
4. **Determinism.** A sequence is a function of `(module, params(t), seed)`. Same inputs → byte-identical frames (modulo grain when grain is explicitly animated). No wall-clock, no `Math.random()` in the render path.
5. **Capture is synchronized to completion**, never to a timer. A frame is captured only after its compute promise resolves and the surface has painted.
6. **Scientific accuracy is a guardrail, not an afterthought.** Perceptually-uniform colormaps in scientific mode; preserved symmetries and gap structure; accurate axes/colorbars available independent of grade.
7. **Post-production headroom is a first-class output.** We can bake the look (closest to final) *or* emit a flat/log frame plus a CDL/LUT sidecar so the look is reproduced non-destructively downstream.
8. **Controls speak cinematography, not shader.** Exposure, Contrast, Film Stock, Grain, Halation, Vignette — not `uPow`, `uMul`.

---

## 2. The two-pass workflow

The instrument runs the same pipeline at two **quality tiers**. The tier scales cost; it does not change the physics model or the look.

| Tier | Purpose | Resolution | Sampling / iterations | Supersample | Compute | Write |
|---|---|---|---|---|---|---|
| **Scout** | Choreograph & decide on a sequence. Fast, interactive, throwaway. | `Preview` (960×540) or `1080p` | reduced (`sampleScale ≈ 0.3–0.5`, `iterScale ≈ 0.5`) | 1× | may downsample grids / cap `q_max` / fewer orbits | optional folder, or in-memory for short loops |
| **Final** | The locked, fine-grained render. | chosen film format (up to 4K DCI) | full (`sampleScale = 1`, `iterScale = 1`) | 2× (configurable 1–3×) | full precision, all orbits, full `q_max`, Python backend where wired | always streamed to disk + manifest |

**The lock step.** When the user is happy with a Scout sequence:
- "**Lock Sequence**" freezes the current keyframe graph + params + seed into a *sequence spec* (see §7 manifest schema).
- The Final render reads the spec verbatim and re-renders at the Final tier. Nothing is re-choreographed; only fidelity changes.
- Locking is reversible (the spec is editable), but a locked spec is the unit handed to the render queue.

Each module declares its tier scaling (see §4 module contract, `getQualityProfile`). A module that ignores tiers still works — it just renders the same cost both passes.

---

## 3. Architecture changes (file-by-file)

### New files (`src/core/`)

- **`RenderEngine.js`** — the heart. Resolution-independent, awaited, offscreen frame production. Replaces the ad-hoc render path inside `AnimationTimeline.handleExport`.
- **`Interpolation.js`** — keyframe/curve engine: multi-keyframe tracks, easing, linear/log space, Catmull-Rom. Replaces the inline linear `interpolateFrame`.
- **`SeededRandom.js`** — small, fast, seedable PRNG (`splitmix32`/`mulberry32`). Single source of randomness for the render path.
- **`ColorManagement.js`** — sRGB↔linear, working space, 8/16-bit encode, filmic tone map. Used by the grade.
- **`LookGrade.js`** — the look stack (exposure, white balance, bloom/halation, tone map, grain, vignette, letterbox). Builds on / refactors `PostProcess.js`.
- **`lookPresets.js`** — the named looks (`scientific`, `gm_frozen`, `gm_furnace`, `gm_archive`) as data.
- **`SequenceWriter.js`** — File System Access API streaming: pick a folder, write `frame_%05d.png` + `manifest.json` as frames arrive; cancel/resume.
- **`Manifest.js`** — build/validate/parse the sequence manifest; re-render-from-manifest helper.
- **`RenderQueue.js`** *(Phase D)* — unattended Final render driver: progress, ETA, cancel, resume.

### Modified files

- **`FrameExporter.js`** — keep `FILM_FORMATS` (extend it, see §3.1), but its job shrinks to format definitions + a thin `captureSurface()` helper. The orchestration moves to `RenderEngine` + `SequenceWriter`. Remove the `setTimeout(50)` and the in-memory JSZip default. (JSZip may remain as an *optional* "download as zip" path for short Scout loops, but Final never uses it.)
- **`AnimationTimeline.jsx`** — wire `exportFormat` → real resolution (via RenderEngine); replace inline interpolation with `Interpolation.js`; replace `await sleep(200)` with awaited compute; add multi-keyframe UI; mount the Look panel and tier selector; surface progress/ETA/cancel.
- **`WorkerPool.js`** — confirm `dispatch()` resolves on the worker's `done` message (it appears to). Add `dispatchWithAbort(message, signal)` so a cancelled render terminates in-flight work. Ensure `_taskId` correlation is airtight.
- **`PostProcess.js`** — fold existing effects into the `LookGrade` stack ordering; preserve any current effects as grade nodes.
- **`moduleRegistry.js`** — each entry gains `keyframeable` parameter metadata and a `qualityProfile`. (Or keep the registry thin and require each module's `index.js` to expose `getParameters()` / `getQualityProfile()` per §4.)
- **Each module `index.js`** — conform to the **module render contract** (§4): awaitable `compute`, resolution-aware `render(ctx, …)`, seedable state, parameter metadata. Modules that don't yet conform should be migrated one at a time; `RenderEngine` must degrade gracefully for non-conforming modules (fall back to capturing the visible canvas with a console warning).

---

### 3.1 Extend `FILM_FORMATS`

Add vertical and academy formats and make every entry carry its aspect for letterboxing:

```js
export const FILM_FORMATS = {
  'Preview':     { width: 960,  height: 540,  aspect: '16:9'  },
  '1080p':       { width: 1920, height: 1080, aspect: '16:9'  },
  '4K UHD':      { width: 3840, height: 2160, aspect: '16:9'  },
  '4K DCI':      { width: 4096, height: 2160, aspect: '~17:9' },
  'Anamorphic':  { width: 4096, height: 1716, aspect: '2.39:1'},
  'Academy':     { width: 2048, height: 1536, aspect: '4:3'   },
  'Square':      { width: 2048, height: 2048, aspect: '1:1'   },
  'Vertical 9:16':{width: 1080, height: 1920, aspect: '9:16'  },
  'IMAX 1.43':   { width: 4096, height: 2864, aspect: '1.43:1'},
};
```

Letterboxing/pillarboxing is handled by the grade's framing node (§5), not by changing module aspect math.

---

## 4. The module render contract

`RenderEngine` drives every module through one interface. Define it once and migrate modules to it. Illustrative shape (reconcile with actual files):

```js
// src/modules/<id>/index.js  — default export
export default {
  id: 'hofstadter',
  name: 'Hofstadter Butterfly',
  category: 'fractal-topology',

  // Parameter metadata (drives the panel AND the keyframe system)
  getParameters() {
    return [
      // key, label, min, max, step, default,
      // keyframeable: can be animated; space: how to interpolate; scientific: part of physical truth
      { key: 'qMax', label: 'q (denominator)', min: 5, max: 400, step: 1, default: 100,
        keyframeable: true, space: 'linear', scientific: true, integer: true },
      { key: 'lambda', label: 'λ (coupling)', min: 0, max: 3, step: 0.01, default: 1,
        keyframeable: true, space: 'linear', scientific: true },
      // ...
    ];
  },

  // Cost scaling per tier. RenderEngine passes the active tier.
  getQualityProfile() {
    return {
      scout: { iterScale: 0.5, sampleScale: 0.4, maxQ: 120 },
      final: { iterScale: 1.0, sampleScale: 1.0, maxQ: 400 },
    };
  },

  // Deterministic state from a seed (no Math.random anywhere downstream).
  createState(seed) { return { rng: makeRng(seed) }; },

  // AWAITABLE compute. Must respect AbortSignal. Returns raw physical result only.
  // `quality` is the resolved tier profile. Heavy work goes to the worker pool.
  async compute(params, quality, state, signal) {
    // returns e.g. { points: Float32Array, extent: {...}, meta: {...} }
  },

  // Resolution-aware render to a provided 2D context (the OFFSCREEN target).
  // opts: { width, height, supersample, colormap, scientificOverlay }
  // Render RAW image (perceptual colormap). The look grade is applied AFTER, by RenderEngine.
  render(ctx, result, opts) { /* draw at opts.width*supersample × opts.height*supersample */ },

  // Optional, for scientific mode:
  getColorbar(params) { return { label, min, max, colormap }; },
  getAxes(params) { return { x: {label,min,max}, y: {label,min,max} }; },
};
```

**Key rule:** `render()` produces the *raw, scientifically-colored* image. It must not bake exposure, grain, vignette, or tone mapping — those belong to `LookGrade`. This separation is what guarantees "grade bypass = ground truth."

---

## 5. The render pipeline (data flow)

Per output frame, `RenderEngine.renderFrame(frameIndex, spec, tier)` does:

```
1. RESOLVE PARAMS
   params(t) = Interpolation.sample(spec.tracks, frameIndex, spec.totalFrames)
   seed      = spec.seed                       // identical every frame (determinism)

2. COMPUTE  (awaited)
   result = await module.compute(params, tier.profile, module.createState(seed), signal)
   // throws/aborts cleanly on cancel

3. RASTER   (offscreen, supersampled)
   const ss   = tier.supersample;              // 1 (scout) .. 3 (final)
   const oc   = new OffscreenCanvas(W*ss, H*ss);
   module.render(oc.getContext('2d'), result, { width: W, height: H, supersample: ss, colormap, scientificOverlay });

4. LOOK GRADE  (linear light)  — skipped entirely if spec.look.bypass === true
   img = ColorManagement.toLinear(oc)          // colormap LUT treated as sRGB → linear
   img = LookGrade.apply(img, spec.look)        // see grade stack below, all in linear
   img = ColorManagement.encode(img, spec.look) // filmic tonemap → sRGB/Rec.709, 8 or 16-bit

5. DOWNSAMPLE  (SSAA resolve)
   frame = downsampleTo(img, W, H)              // box/Lanczos from W*ss → W

6. CAPTURE
   blob = await frame.convertToBlob({ type: 'image/png' })   // 16-bit path: see §6.3

7. EMIT
   await sequenceWriter.write(frameIndex, blob)  // streams to disk; manifest written once at start/end
```

**The grade stack** (`LookGrade.apply`, order matters, all in **linear light** until tone map):

1. **Exposure** — EV multiply (`2^EV`).
2. **White balance / tint** — temperature (warm↔cool) and magenta↔green, as a 3×3 or per-channel gain.
3. **Halation / bloom** — threshold the brights, blur, add back; gives the monumental glow of bright spectral lines / attractor filaments against the void. Linear-light gather is mandatory or it looks like a cheap screen blend.
4. **Filmic tone map** — S-curve with toe lift and shoulder rolloff (ACES-lite / Hejl / a Kodachrome-leaning curve). This is the transition from scene-linear to display.
5. **Contrast / black point (lift) / highlight rolloff** — fine display-referred shaping.
6. **Saturation / palette mapping** — global saturation, plus optional restricted-palette mapping (see GM presets). **Red guardrail lives here** (see §5.1).
7. **Film grain** — monochromatic luminance grain, Kodachrome-fine. Seeded; **static** (frozen) by default for scientific determinism, **animated** (per-frame seed) only when the user opts into it. Grain amount + size dials.
8. **Vignette** — radial darkening, feathered; supports the sublime framing.
9. **Framing / letterbox** — bars to the chosen aspect, optional subtle gate-weave (Archive preset only).

> **Order discipline:** halation and tone map are pre-display (linear). Grain, vignette, and framing are display-referred. Document this in `LookGrade.js` so the order isn't accidentally shuffled later.

### 5.1 Scientific-accuracy guardrails (must implement)

- **Grade Bypass toggle** (`look.bypass`): steps 4–5 of the grade collapse to a straight sRGB encode of the raw colormap. This is "Scientific" mode. One control, always visible.
- **Perceptually-uniform colormaps** in scientific mode: viridis / inferno / cividis / magma from `ColorMaps.js`. The GM grade is a stylization layer *on top*, never a replacement for an accurate base mapping.
- **Red semiotic guardrail** (GM canon: red marks human biological markers only). Provide a `look.redLock` option that, when on, desaturates/retints any pixel whose hue falls in the protected red band *unless* it originates from a flagged scientific marker channel. Default ON for `gm_*` presets, OFF for `scientific`. This prevents the grade from spraying decorative crimson across a spectrum and keeps red *meaningful*.
- **Symmetry/structure preservation:** the grade is a per-pixel + convolution transform; it must not warp geometry. Acceptance test (§10) verifies the Hofstadter butterfly stays symmetric about α=½ and E=0 after grading.
- **Accurate overlays independent of grade:** axes, ticks, colorbar, and value readouts (`scientificOverlay`) render with correct numeric values regardless of look. They may be drawn either below the grade (so they get the film treatment) or above it (crisp annotation) — make that a toggle (`look.overlayAboveGrade`).

---

## 6. The look system — Gothic Mechanica grade

The look is **data**, not code branches. `lookPresets.js` exports named configs; the panel edits a working copy; the manifest stores the resolved config. This is what makes the looks dial-able and reproducible.

### 6.1 Intuitive controls (panel, cinematographer language)

| Control | Range / type | Maps to grade node |
|---|---|---|
| **Film Stock** (preset) | `scientific` / `gm_frozen` / `gm_furnace` / `gm_archive` | loads a full config |
| **Exposure** | −3…+3 EV | exposure |
| **Contrast** | 0…2 (1 = neutral) | tone shaping |
| **Color Temp** | −100…+100 (cool↔warm) | white balance |
| **Tint** | −100…+100 (green↔magenta) | white balance |
| **Saturation** | 0…2 | saturation |
| **Halation** | 0…1 amount, + threshold | halation |
| **Bloom** | 0…1 | (shares halation node) |
| **Grain** | 0…1 amount, size 0.5…3px, Animate ☐ | film grain |
| **Black Lift** | 0…0.1 | lift |
| **Highlight Rolloff** | 0…1 | shoulder |
| **Vignette** | 0…1 amount, feather | vignette |
| **Letterbox** | aspect select | framing |
| **Red Lock** | ☐ (default on for gm_*) | red guardrail |
| **Grade Bypass (Scientific)** | ☐ | disables grade |
| **Output** | `Baked Look` / `Flat + CDL` | see §6.3 |

A live **before/after** split in the preview (grade on/off) is high value and cheap — add it.

### 6.2 Preset definitions (the GM canon, encoded)

Honor the established Gothic Mechanica language: Burkean Sublime; frozen industrial; biomechanical architecture; **Kodachrome 35mm grain**; Ron Cobb / Nostromo restraint; carbon-alloy ceramic + **brass heraldic accents**; **red only on biological markers**; cold, monumental.

- **`scientific`** — no grade. Perceptual colormap, sRGB, crisp overlays. Ground truth / analysis / figures.
- **`gm_frozen`** *(house default)* — cold steel-blue cast; slightly crushed, rich blacks (Kodachrome contrast); fine static luminance grain; gentle halation on brights; restrained desaturation with a faint cyan-in-shadows / amber-in-highlights split; moderate vignette; brass reserved for the brightest highlights. Reads frozen, monumental, industrial.
- **`gm_furnace`** — warm sibling for forge/energy/ignition beats: amber/brass midtones, hotter highlight halation, deeper contrast, same grain discipline. Use sparingly; it's the exception, not the look.
- **`gm_archive`** — "recovered footage": heavier grain (optionally animated), subtle gate weave, lower saturation, faint flicker, slightly soft. **Breaks strict determinism** when grain/weave are animated — flag it in the UI and in the manifest (`look.nonDeterministic: true`) so a "scientific" render never silently uses it.

Encode each as a complete `look` config object (every node specified) so presets are fully self-describing.

### 6.3 Output modes (post-production headroom)

The user has said the result will be graded further in post but should land close to final. Provide both:

- **`Baked Look`** — apply the full grade, encode **8-bit sRGB PNG**. Closest to final; what you review and what survives if post is light.
- **`Flat + CDL`** — apply only scene-referred corrections (exposure/WB) and a **log-ish or flat encode at 16-bit**, then emit the *creative* look (tone curve + saturation + split-tone) as a **sidecar**: an ASC-CDL (`.cdl`/slope-offset-power+sat) and/or a baked `.cube` 3D LUT next to the frames. Post applies the sidecar non-destructively and retains full grading latitude.

16-bit PNG note: `OffscreenCanvas.convertToBlob` is 8-bit. For true 16-bit, render the float buffer and encode PNG-16 via a tiny dependency-free encoder (write `PNG` chunks with bit depth 16) or `UPNG`. Gate 16-bit behind `Flat + CDL` only; Baked Look stays 8-bit.

---

## 7. Interpolation, motion & reproducibility

### 7.1 Keyframe model (`Interpolation.js`)

Generalize the current single-segment linear interp into per-parameter **tracks** with N keyframes:

```js
// A sequence spec's animation is a set of tracks:
tracks = {
  qMax:   { keys: [ {frame:0, value:30}, {frame:120, value:200}, {frame:240, value:80} ],
            space: 'linear', easing: 'easeInOut', interp: 'catmullRom' },
  zoom:   { keys: [ {frame:0, value:1}, {frame:240, value:5000} ],
            space: 'log', easing: 'easeInOut', interp: 'linear' },
  // ...
}
```

- **`space`**: `'linear'` or `'log'`. Log/geometric interpolation for zoom-like params (Mandelbrot zoom, large `q` ranges) so motion doesn't lurch. Per-track, taken from the parameter's `space` metadata as default.
- **`easing`**: `linear` | `easeIn` | `easeOut` | `easeInOut` (smoothstep) | `hold`. Per keyframe segment.
- **`interp`**: `linear` | `catmullRom` (smooth through ≥3 keys) | `step`.
- Integer params (`integer: true`, e.g. `q`) round after interpolation.

`sample(tracks, frame, totalFrames)` returns the param object for that frame. This replaces `interpolateFrame` and removes the "two keyframes only, always linear" limitation.

### 7.2 Determinism (`SeededRandom.js`)

- One seed per sequence, stored in the manifest, used to construct every module's `createState(seed)` identically on every frame.
- No `Math.random()`, no `Date.now()`, no `performance.now()` in compute or render. Audit modules for this; it's the usual source of inter-frame shimmer in attractor/geodesic IC scatter.
- Grain uses a derived seed (`seed ^ 0x9E3779B9`); static unless `grain.animate`, in which case it derives from `(seed, frameIndex)`.

### 7.3 Optional: temporal AA / motion blur *(Phase D, expensive)*

For true film-grade motion on fast sweeps, render `K` sub-frames per output frame at fractional `t` and average in linear light. Off by default; a `motionBlur: { samples: K, shutter: 0.5 }` field. Multiplies cost by `K` — Final/locked only.

### 7.4 Manifest schema (`Manifest.js`)

Written once per sequence, beside the frames. Makes any render reproducible and re-renderable at higher resolution.

```json
{
  "schema": "geoviz.sequence/1",
  "created": "<ISO-8601>",
  "module": "hofstadter",
  "tier": "final",
  "seed": 1337,
  "format": { "name": "4K DCI", "width": 4096, "height": 2160 },
  "supersample": 2,
  "fps": 24,
  "totalFrames": 240,
  "params": { "lambda": 1.0, "alphaRange": [0,1] },
  "tracks": { "qMax": { "keys": [ {"frame":0,"value":30}, {"frame":240,"value":200} ], "space":"linear","easing":"easeInOut","interp":"linear" } },
  "look": { "preset": "gm_frozen", "exposure": 0.2, "halation": 0.35, "grain": {"amount":0.18,"size":1.2,"animate":false}, "redLock": true, "bypass": false, "output": "baked", "nonDeterministic": false },
  "colormap": "inferno",
  "output": { "mode": "baked", "bitDepth": 8, "naming": "frame_%05d.png", "cdlSidecar": null }
}
```

`Manifest.reRender(manifestPath, overrides)` re-runs a sequence with optional overrides (e.g. bump tier to Final, format to IMAX) — this *is* the lock→fine-render path.

---

## 8. Streaming to disk (`SequenceWriter.js`)

Local Chromium supports the File System Access API. Replace the in-memory JSZip for Final renders:

```js
const dir  = await window.showDirectoryPicker();           // user picks an output folder
const sub  = await dir.getDirectoryHandle(jobName, { create: true });
// per frame:
const fh   = await sub.getFileHandle(`frame_${pad5(i)}.png`, { create: true });
const w    = await fh.createWritable();
await w.write(blob);
await w.close();
// once: write manifest.json (+ optional .cdl/.cube) into sub
```

Benefits this unlocks: no multi-GB in-memory buffer (no tab crash on long 4K runs); a failure at frame 200 keeps 0–199; **cancel** stops cleanly; **resume** skips already-written frames; the on-disk layout is exactly `ffmpeg -framerate 24 -i frame_%05d.png …`. Keep JSZip only as an optional "download short Scout loop as zip" convenience.

**Cancel/abort:** thread an `AbortController.signal` from the UI → `RenderQueue` → `module.compute` → `WorkerPool.dispatchWithAbort`. Cancelling terminates in-flight worker tasks and closes the current writable.

---

## 9. UX (in `AnimationTimeline.jsx` + a new Render panel)

- **Tier selector:** `Scout` / `Final` toggle. Scout is the default while choreographing.
- **Keyframe editor:** per-parameter tracks, add/move/delete keys on a frame ruler, per-segment easing dropdown, per-track space (linear/log) and interp (linear/catmull/step). This grows the existing keyframe rows into a small track view.
- **Transport:** play/stop/reset/step already exist — keep them, drive them through `Interpolation.sample`.
- **Look panel:** the §6.1 controls, with a live before/after split.
- **Lock Sequence:** freezes the spec; shows a compact summary (module, frames, fps, format, look, seed).
- **Render (Final):** folder picker → progress bar with **frame X/N**, **elapsed**, **ETA**, throughput (fps rendered), **Cancel**. On completion, show the output path and the ffmpeg command for convenience.
- **Output mode:** `Baked Look` / `Flat + CDL`.

Keep the dark, instrument-like styling already in `AnimationTimeline.jsx` (`#101012`, JetBrains Mono, muted blue). The Look panel should feel like a color page, not a settings dialog.

---

## 10. Implementation phases & acceptance tests

Execute in order. Each phase is independently testable and leaves the app working.

### Phase A — Truth & Resolution (the production backbone)
Build `RenderEngine.js` (offscreen, target-res, supersample hook, awaited compute), thread `WorkerPool` done-promise + abort through the module contract, build `SequenceWriter.js`, delete the magic sleeps, migrate `hofstadter` + `mandelbrot` + one trajectory module to the contract.
**Accept when:**
- [ ] Exporting "4K DCI" writes 4096×2160 PNGs regardless of window size.
- [ ] No tearing/duplicate frames on a worker-heavy module at high settings (capture waits for compute).
- [ ] A 1000-frame 1080p Scout run completes without growing memory unbounded (frames stream to disk).
- [ ] Cancel mid-render stops within ~1 frame and leaves completed frames intact.

### Phase B — Motion & Determinism
Build `Interpolation.js` (multi-key, easing, log, Catmull-Rom) and `SeededRandom.js`; route all randomness through the seed; round integer params.
**Accept when:**
- [ ] Rendering the same spec twice yields byte-identical frames (grain static).
- [ ] A Mandelbrot zoom track in `log` space reads smooth, not lurching.
- [ ] A parameter with 3+ keyframes interpolates smoothly through the middle key.

### Phase C — The Look (centerpiece)
Build `ColorManagement.js`, `LookGrade.js`, `lookPresets.js`; refactor `PostProcess.js` into grade nodes; add the Look panel; implement `Baked Look` and `Flat + CDL` outputs; implement Grade Bypass + Red Lock.
**Accept when:**
- [ ] Grade Bypass produces a straight perceptual-colormap render (ground truth) — verified against a `scientific` reference.
- [ ] `gm_frozen` reads as the GM house look (cold, Kodachrome grain, halation, vignette) and is fully described by its preset object.
- [ ] The Hofstadter butterfly remains symmetric about α=½ and E=0 after grading (structure-preservation check).
- [ ] `Flat + CDL` emits a 16-bit frame + a sidecar that, applied in a grading tool, reproduces the baked look within tolerance.
- [ ] Red Lock prevents decorative red on a spectrum while leaving a flagged marker red intact.

### Phase D — Workflow & Polish
Build `RenderQueue.js` (progress/ETA/cancel/resume), `Manifest.js` (write + `reRender`), the Lock UI, optional `MediaRecorder` WebM/MP4 preview encode (master stays PNG), optional temporal AA/motion blur.
**Accept when:**
- [ ] `Manifest.reRender(spec, { tier:'final', format:'IMAX 1.43' })` reproduces the locked sequence at higher res.
- [ ] Resume on an interrupted job skips written frames and finishes the remainder.
- [ ] A one-click WebM review render plays back the sequence without an ffmpeg round-trip.

---

## 11. Module-specific notes

- **Hofstadter** — `q` is an integer denominator; interpolate in `linear` space and round. Large `q_max` (≥300) should route to the Python backend if wired; otherwise cap Scout at `q≈120`. Symmetry is the canonical accuracy check.
- **Mandelbrot / Julia** — zoom is the textbook `log`-space track. Supersample helps edge filaments enormously. Orbit-trap coloring stays in the raw render; the film look rides on top.
- **Poincaré disk / geodesic** — line-heavy; SSAA at 2–3× is the single biggest quality win. Fix initial-condition scatter to the seed so geodesic bundles don't shimmer between frames.
- **Lorenz / Rössler / Mira** — trajectories are deterministic given IC + params; seed the IC and any sampling. 3D rotation is a natural keyframe track (`easeInOut`, possibly `catmullRom` for orbiting). `ODE3DUtils` integration step should be fixed per tier, not adaptive-by-wallclock.
- **Thin film** — spectral reflectance via `TransferMatrix` + `CIEColorMatch` is already physically grounded; the look grade must not distort the iridescent color science when in `scientific`/bypass. The CIE→sRGB step is part of the *raw* render; the film tone map comes after.

---

## 12. Constraints & non-goals

- **Keep dependencies minimal.** Everything here is hand-rollable except an optional tiny PNG-16 encoder (`UPNG`) used only in `Flat + CDL`. No heavy color/graphics libs.
- **Do not rebuild working modules.** Migrate them to the contract incrementally; `RenderEngine` must fall back (capture visible canvas + warn) for any not-yet-migrated module so the app never regresses.
- **The grade never edits the math.** If a "look" idea requires changing the computed result, it's not a look — it's a module feature, and it goes through `compute`, recorded in `params`, not `look`.
- **No browser storage for state** (consistent with project norms); sequence specs live in memory and in the on-disk manifest.
- **Determinism beats convenience.** Any feature that breaks reproducibility (animated grain, gate weave, motion blur with a wallclock seed) must be explicit, flagged in the manifest, and excluded from `scientific` output.

---

## 13. Definition of done

A user can: pick a module → choreograph a multi-keyframe sweep at **Scout** tier with eased, log-aware motion and a live-graded preview → dial a **Gothic Mechanica** look with intuitive controls (or bypass to ground truth) → **Lock** the sequence → run a **Final** render at a real film resolution, supersampled, deterministic, streamed to a chosen folder as `frame_%05d.png` + `manifest.json` (+ optional CDL/LUT) → re-render the same locked sequence at a higher resolution from its manifest → hand the frames to ffmpeg/post with confidence that the science is accurate, recoverable, and the look is close to final.

*Film-grade render handoff v1.0 — supersedes the export/render path of `HANDOFF.md`.*
*Project: Mathematical Geodesic Visualizer — `C:\Users\John\Downloads\MCP_Folder\Geodesics_files`*
