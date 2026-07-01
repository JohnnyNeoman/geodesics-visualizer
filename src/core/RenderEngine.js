// RenderEngine.js — resolution-independent, awaited, offscreen frame
// production (handoff §3, §5). This replaces the ad-hoc render path that used
// to live in AnimationTimeline.handleExport (visible-canvas capture + magic
// setTimeout sleeps).
//
// Data flow per frame (handoff §5):
//   1 resolve params (Interpolation) 2 compute (awaited) 3 raster (offscreen,
//   supersampled) 4 look grade (linear light) 5 downsample (SSAA resolve)
//   6 capture 7 emit.
//
// A module participates via a "film contract" (the realistic analogue of the
// handoff's §4 contract, reconciled to THIS codebase where modules are React
// components that own a worker + a `draw(ctx,W,H,data,params)` function):
//
//   {
//     id,
//     needsResolution: boolean,        // true => compute is rasterized at the
//                                      //         target pixel grid (Mandelbrot)
//     computeAsync(params, ctx) -> Promise<data>,   // ctx:{width,height,tier,profile,signal}
//     draw(canvasCtx, W, H, data, params),          // RAW scientific image
//     getMarkerMask?(data, W, H, params) -> Float32Array,  // optional, redLock
//     getQualityProfile?() -> { scout, final },
//   }
//
// If a module supplies NO contract, RenderEngine degrades gracefully: it
// captures the visible canvas (with a console warning) so the app never
// regresses for not-yet-migrated modules.

import { sample as sampleTracks } from './Interpolation.js';
import { imageDataToLinear, linearToImageData, linearToUint16, downsampleLinear } from './ColorManagement.js';
import { apply as applyLook, applySceneReferred } from './LookGrade.js';
import { captureSurface } from './FrameExporter.js';
import { encodePng16, pngBlob } from './Png16.js';

export const TIERS = {
  scout: { name: 'scout', supersample: 1, profileKey: 'scout' },
  final: { name: 'final', supersample: 2, profileKey: 'final' },
};

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// Box/bilinear SSAA resolve from a w*ss x h*ss surface down to w x h.
function downsample(srcCanvas, w, h) {
  const dst = makeCanvas(w, h);
  const ctx = dst.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(srcCanvas, 0, 0, srcCanvas.width, srcCanvas.height, 0, 0, w, h);
  return dst;
}

export default class RenderEngine {
  /**
   * @param {Object} contract  module film contract (or null for fallback)
   * @param {Object} opts       { visibleCanvas?: HTMLCanvasElement, recompute?: Function }
   *   visibleCanvas/recompute are used only by the graceful fallback path.
   */
  constructor(contract, opts = {}) {
    this.contract = contract || null;
    this.visibleCanvas = opts.visibleCanvas || null;
    this.recompute = opts.recompute || null; // async (params) => void; redraws visible canvas
  }

  resolveParams(spec, frameIndex) {
    const animated = sampleTracks(spec.tracks, frameIndex, spec.totalFrames);
    return { ...spec.params, ...animated };
  }

  /**
   * Render a single frame to a final W x H canvas and return { canvas, blob, bitDepth, uint16? }.
   */
  async renderFrame(frameIndex, spec, tierName = 'final', signal = null) {
    const tier = TIERS[tierName] || TIERS.final;
    const W = spec.format.width, H = spec.format.height;
    const ss = spec.supersample ?? tier.supersample;
    const params = this.resolveParams(spec, frameIndex);
    const look = spec.look || { bypass: true };

    // ---- FALLBACK: no contract -> capture the visible canvas ----------------
    if (!this.contract || typeof this.contract.draw !== 'function') {
      if (frameIndex === 0) {
        console.warn(
          `[RenderEngine] Module "${spec.module}" has no film contract; ` +
          `falling back to visible-canvas capture (resolution = canvas size, no grade).`
        );
      }
      if (this.recompute) await this.recompute(params);
      const blob = await captureSurface(this.visibleCanvas);
      return { canvas: this.visibleCanvas, blob, bitDepth: 8 };
    }

    if (signal?.aborted) throw new DOMException('aborted', 'AbortError');

    // 2. COMPUTE (awaited)
    const profile = this.contract.getQualityProfile
      ? this.contract.getQualityProfile()[tier.profileKey]
      : null;
    const computeW = this.contract.needsResolution ? W * ss : W;
    const computeH = this.contract.needsResolution ? H * ss : H;
    const data = await this.contract.computeAsync(params, {
      width: computeW, height: computeH, tier: tier.name, profile, signal,
      seed: spec.seed >>> 0, frameIndex,
    });
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError');

    // 3. RASTER (offscreen, supersampled)
    const rw = W * ss, rh = H * ss;
    const oc = makeCanvas(rw, rh);
    const octx = oc.getContext('2d');
    this.contract.draw(octx, rw, rh, data, params);

    if (look.bypass) {
      // GRADE BYPASS (§5.1): straight sRGB of the raw colormap -> ground truth.
      const finalCanvas = ss > 1 ? downsample(oc, W, H) : oc;
      const blob = await captureSurface(finalCanvas);
      return { canvas: finalCanvas, blob, bitDepth: 8 };
    }

    // 4. LOOK GRADE (linear light)
    const raw = octx.getImageData(0, 0, rw, rh);
    const lin = imageDataToLinear(raw);
    const isFlat = (look.output === 'flat-cdl') || (spec.output?.mode === 'flat-cdl');

    if (isFlat) {
      // FLAT + CDL (§6.3): bake ONLY scene-referred corrections into a 16-bit
      // frame; the creative color travels as a CDL/.cube sidecar (Cdl.js).
      applySceneReferred(lin, look);
      const small = ss > 1 ? downsampleLinear(lin, W, H) : lin;
      const u16 = linearToUint16(small, W, H);
      const blob = pngBlob(encodePng16({ data: u16, width: W, height: H }));
      return { canvas: null, blob, bitDepth: 16, uint16: { data: u16, width: W, height: H } };
    }

    // BAKED LOOK: full grade -> 8-bit sRGB.
    const markerMask = this.contract.getMarkerMask
      ? this.contract.getMarkerMask(data, rw, rh, params)
      : null;
    const graded = applyLook(lin, look, { seed: spec.seed >>> 0, frameIndex, markerMask });
    const disp = linearToImageData(graded, rw, rh);
    const full = makeCanvas(rw, rh);
    full.getContext('2d').putImageData(disp, 0, 0);
    const finalCanvas = ss > 1 ? downsample(full, W, H) : full;
    const blob = await captureSurface(finalCanvas);
    return { canvas: finalCanvas, blob, bitDepth: 8 };
  }

  /**
   * Drive a whole sequence. Streams each frame to `writer` (SequenceWriter) if
   * provided. Reports progress/ETA and honors an AbortSignal (handoff §8, §10).
   *
   * @param {Object} spec   sequence spec (see Manifest schema)
   * @param {Object} o      { tier, writer, signal, onProgress }
   */
  async renderSequence(spec, o = {}) {
    const tier = o.tier || 'final';
    const writer = o.writer || null;
    const signal = o.signal || null;
    const onProgress = o.onProgress || (() => {});
    const total = spec.totalFrames;
    const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());

    for (let i = 0; i < total; i++) {
      if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
      // resume: skip frames already on disk
      if (writer && writer.hasFrame(i)) {
        onProgress({ frame: i + 1, total, skipped: true });
        continue;
      }
      const { blob } = await this.renderFrame(i, spec, tier, signal);
      if (writer) await writer.write(i, blob);

      const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      const elapsed = (now - t0) / 1000;
      const done = i + 1;
      const fpsRendered = done / Math.max(elapsed, 1e-6);
      const eta = (total - done) / Math.max(fpsRendered, 1e-6);
      onProgress({ frame: done, total, elapsed, eta, fps: fpsRendered, blob });
    }
    return { total, writer };
  }
}
