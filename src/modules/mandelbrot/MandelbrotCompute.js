// MandelbrotCompute.js — Web Worker: escape-time iteration with smooth coloring

function computeFractal(params) {
  const { width, height, maxIter, mode, cx, cy, colorMode,
          viewXMin, viewXMax, viewYMin, viewYMax } = params;

  const data = new Float32Array(width * height * 3); // [escape, smoothVal, trap]
  const LOG2 = Math.log(2);

  for (let py = 0; py < height; py++) {
    const y0 = viewYMin + (py / height) * (viewYMax - viewYMin);
    for (let px = 0; px < width; px++) {
      const x0 = viewXMin + (px / width) * (viewXMax - viewXMin);

      let zx, zy, cRe, cIm;
      if (mode === 'julia') {
        zx = x0; zy = y0;
        cRe = cx; cIm = cy;
      } else {
        zx = 0; zy = 0;
        cRe = x0; cIm = y0;
      }

      let iter = 0;
      let zx2 = zx * zx, zy2 = zy * zy;
      // Orbit trap: min distance to origin
      let trapMin = zx2 + zy2;

      while (zx2 + zy2 <= 256 && iter < maxIter) {
        zy = 2 * zx * zy + cIm;
        zx = zx2 - zy2 + cRe;
        zx2 = zx * zx;
        zy2 = zy * zy;
        iter++;
        const d = zx2 + zy2;
        if (d < trapMin) trapMin = d;
      }

      const idx = (py * width + px) * 3;

      if (iter === maxIter) {
        // Interior
        data[idx] = -1;
        data[idx + 1] = 0;
        data[idx + 2] = Math.sqrt(trapMin);
      } else {
        // Smooth coloring: nu = iter - log2(log2(|z|))
        const logZn = Math.log(zx2 + zy2) * 0.5;
        const nu = Math.log(logZn / LOG2) / LOG2;
        const smooth = iter + 1 - nu;
        data[idx] = iter;
        data[idx + 1] = smooth;
        data[idx + 2] = Math.sqrt(trapMin);
      }
    }
  }

  return { data, width, height };
}

self.onmessage = function (e) {
  const { type, params, _taskId } = e.data;
  if (type === 'compute') {
    const result = computeFractal(params);
    self.postMessage({ type: 'result', data: result, _taskId }, [result.data.buffer]);
  }
};
