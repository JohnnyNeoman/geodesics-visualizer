/**
 * PostProcess.js — Box blur and bloom post-processing for canvas 2D
 *
 * boxBlur: 3-pass separable box blur approximating Gaussian
 * bloom: extract bright pixels, blur, additive composite
 */

/**
 * Single-pass horizontal box blur on ImageData
 */
function blurH(src, dst, w, h, r) {
  const iarr = 1.0 / (r + r + 1);
  for (let y = 0; y < h; y++) {
    let ri = y * w;
    let li = ri;
    let ti = ri;
    const fv0 = src[ri * 4], fv1 = src[ri * 4 + 1], fv2 = src[ri * 4 + 2];
    const lv0 = src[(ri + w - 1) * 4], lv1 = src[(ri + w - 1) * 4 + 1], lv2 = src[(ri + w - 1) * 4 + 2];
    let val0 = (r + 1) * fv0;
    let val1 = (r + 1) * fv1;
    let val2 = (r + 1) * fv2;

    for (let j = 0; j < r; j++) {
      const idx = (ti + Math.min(j, w - 1)) * 4;
      val0 += src[idx]; val1 += src[idx + 1]; val2 += src[idx + 2];
    }
    for (let j = 0; j <= r; j++) {
      const idx = (ti + Math.min(ri - y * w + r, w - 1) + y * w) * 4;
      ri++;
      val0 += src[Math.min((y * w + Math.min(ri - y * w, w) - 1), (y + 1) * w - 1) * 4] - fv0;
      val1 += src[Math.min((y * w + Math.min(ri - y * w, w) - 1), (y + 1) * w - 1) * 4 + 1] - fv1;
      val2 += src[Math.min((y * w + Math.min(ri - y * w, w) - 1), (y + 1) * w - 1) * 4 + 2] - fv2;
    }
    // Reset and use simpler approach
    ri = y * w; li = ri; ti = ri;
    val0 = 0; val1 = 0; val2 = 0;
    for (let j = -r; j <= r; j++) {
      const idx = (y * w + Math.max(0, Math.min(j, w - 1))) * 4;
      val0 += src[idx]; val1 += src[idx + 1]; val2 += src[idx + 2];
    }
    for (let x = 0; x < w; x++) {
      const dstIdx = (y * w + x) * 4;
      dst[dstIdx] = val0 * iarr;
      dst[dstIdx + 1] = val1 * iarr;
      dst[dstIdx + 2] = val2 * iarr;
      dst[dstIdx + 3] = src[dstIdx + 3];
      // Slide window
      const addIdx = (y * w + Math.min(x + r + 1, w - 1)) * 4;
      const subIdx = (y * w + Math.max(x - r, 0)) * 4;
      val0 += src[addIdx] - src[subIdx];
      val1 += src[addIdx + 1] - src[subIdx + 1];
      val2 += src[addIdx + 2] - src[subIdx + 2];
    }
  }
}

/**
 * Single-pass vertical box blur on ImageData
 */
function blurV(src, dst, w, h, r) {
  const iarr = 1.0 / (r + r + 1);
  for (let x = 0; x < w; x++) {
    let val0 = 0, val1 = 0, val2 = 0;
    for (let j = -r; j <= r; j++) {
      const idx = (Math.max(0, Math.min(j, h - 1)) * w + x) * 4;
      val0 += src[idx]; val1 += src[idx + 1]; val2 += src[idx + 2];
    }
    for (let y = 0; y < h; y++) {
      const dstIdx = (y * w + x) * 4;
      dst[dstIdx] = val0 * iarr;
      dst[dstIdx + 1] = val1 * iarr;
      dst[dstIdx + 2] = val2 * iarr;
      dst[dstIdx + 3] = src[dstIdx + 3];
      const addIdx = (Math.min(y + r + 1, h - 1) * w + x) * 4;
      const subIdx = (Math.max(y - r, 0) * w + x) * 4;
      val0 += src[addIdx] - src[subIdx];
      val1 += src[addIdx + 1] - src[subIdx + 1];
      val2 += src[addIdx + 2] - src[subIdx + 2];
    }
  }
}

/**
 * 3-pass box blur (approximates Gaussian)
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} w - canvas width
 * @param {number} h - canvas height
 * @param {number} radius - blur radius in pixels (1-20)
 */
export function boxBlur(ctx, w, h, radius) {
  if (radius < 1) return;
  radius = Math.round(Math.min(20, radius));

  const imageData = ctx.getImageData(0, 0, w, h);
  const src = new Float32Array(imageData.data);
  const tmp = new Float32Array(src.length);

  // 3 passes for Gaussian approximation
  for (let pass = 0; pass < 3; pass++) {
    const input = pass === 0 ? src : tmp;
    blurH(input, tmp, w, h, radius);
    blurV(tmp, src, w, h, radius);
    // Copy back for next pass
    tmp.set(src);
  }

  // Write result
  for (let i = 0; i < imageData.data.length; i++) {
    imageData.data[i] = Math.round(Math.max(0, Math.min(255, src[i])));
  }
  ctx.putImageData(imageData, 0, 0);
}

/**
 * Bloom effect: extract brights → blur → additive composite
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} w - canvas width
 * @param {number} h - canvas height
 * @param {number} threshold - brightness threshold 0-255 (default 128)
 * @param {number} radius - bloom blur radius (1-20)
 * @param {number} intensity - bloom mix intensity 0-1 (default 0.5)
 */
export function bloom(ctx, w, h, threshold = 128, radius = 5, intensity = 0.5) {
  if (radius < 1 || intensity <= 0) return;
  radius = Math.round(Math.min(20, radius));

  const imageData = ctx.getImageData(0, 0, w, h);
  const originalData = new Uint8ClampedArray(imageData.data);

  // Extract bright pixels
  const brightData = new Float32Array(imageData.data.length);
  for (let i = 0; i < imageData.data.length; i += 4) {
    const lum = 0.299 * imageData.data[i] + 0.587 * imageData.data[i + 1] + 0.114 * imageData.data[i + 2];
    if (lum > threshold) {
      brightData[i] = imageData.data[i];
      brightData[i + 1] = imageData.data[i + 1];
      brightData[i + 2] = imageData.data[i + 2];
      brightData[i + 3] = 255;
    } else {
      brightData[i] = 0;
      brightData[i + 1] = 0;
      brightData[i + 2] = 0;
      brightData[i + 3] = 255;
    }
  }

  // Blur bright pixels (3-pass box blur)
  const tmp = new Float32Array(brightData.length);
  for (let pass = 0; pass < 3; pass++) {
    const input = pass === 0 ? brightData : tmp;
    blurH(input, tmp, w, h, radius);
    blurV(tmp, brightData, w, h, radius);
    tmp.set(brightData);
  }

  // Additive composite
  for (let i = 0; i < imageData.data.length; i += 4) {
    imageData.data[i] = Math.min(255, Math.round(originalData[i] + brightData[i] * intensity));
    imageData.data[i + 1] = Math.min(255, Math.round(originalData[i + 1] + brightData[i + 1] * intensity));
    imageData.data[i + 2] = Math.min(255, Math.round(originalData[i + 2] + brightData[i + 2] * intensity));
    imageData.data[i + 3] = 255;
  }

  ctx.putImageData(imageData, 0, 0);
}
