// HenonCompute.js — Web Worker: Henon map iteration + Lyapunov exponent

function computeAttractor(params) {
  const { a, b, iterations, colorMode } = params;
  const transient = 1000;
  const totalIter = transient + iterations;

  // Multiple initial conditions for better coverage
  const nIC = colorMode === 'density' ? 5 : 1;
  const allPoints = [];
  const maxPoints = iterations;

  for (let ic = 0; ic < nIC; ic++) {
    let x = 0.1 * (ic + 1) * 0.3;
    let y = 0.1 * (ic + 1) * 0.2;

    // For Lyapunov: track tangent map
    let j11 = 1, j12 = 0, j21 = 0, j22 = 1;
    let lyapSum = 0;
    let lyapCount = 0;

    for (let n = 0; n < totalIter; n++) {
      const xNew = 1 - a * x * x + y;
      const yNew = b * x;

      // Tangent map Jacobian: [[-2ax, 1], [b, 0]]
      const dxx = -2 * a * x;
      const nj11 = dxx * j11 + j21;
      const nj12 = dxx * j12 + j22;
      const nj21 = b * j11;
      const nj22 = b * j12;

      // QR step for Lyapunov
      const norm1 = Math.sqrt(nj11 * nj11 + nj21 * nj21);
      if (norm1 > 1e-30) {
        lyapSum += Math.log(norm1);
        lyapCount++;
        // Renormalize (Gram-Schmidt first column)
        j11 = nj11 / norm1;
        j21 = nj21 / norm1;
        // Orthogonalize second column
        const dot = nj12 * j11 + nj22 * j21;
        j12 = nj12 - dot * j11;
        j22 = nj22 - dot * j21;
        const norm2 = Math.sqrt(j12 * j12 + j22 * j22);
        if (norm2 > 1e-30) { j12 /= norm2; j22 /= norm2; }
      }

      x = xNew;
      y = yNew;

      // Check escape
      if (Math.abs(x) > 100 || Math.abs(y) > 100) break;

      // Record after transient
      if (n >= transient && allPoints.length < maxPoints) {
        const lyap = lyapCount > 0 ? lyapSum / lyapCount : 0;
        allPoints.push({
          x, y,
          age: (n - transient) / (totalIter - transient),
          lyap,
        });
      }
    }
  }

  // Compute bounds
  let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
  for (const p of allPoints) {
    if (p.x < xMin) xMin = p.x;
    if (p.x > xMax) xMax = p.x;
    if (p.y < yMin) yMin = p.y;
    if (p.y > yMax) yMax = p.y;
  }

  return { points: allPoints, xMin, xMax, yMin, yMax };
}

function computeParameterSpace(params) {
  const { iterations, a: currentA, b: currentB } = params;
  const width = 400, height = 300;
  const aMin = 0, aMax = 2, bMin = 0, bMax = 1;
  const maxIter = Math.min(iterations, 500);
  const grid = new Float32Array(width * height);

  for (let py = 0; py < height; py++) {
    const bVal = bMin + (py / height) * (bMax - bMin);
    for (let px = 0; px < width; px++) {
      const aVal = aMin + (px / width) * (aMax - aMin);

      let x = 0, y = 0;
      let escaped = false;
      let finalIter = maxIter;

      for (let n = 0; n < maxIter; n++) {
        const xNew = 1 - aVal * x * x + y;
        const yNew = bVal * x;
        x = xNew;
        y = yNew;
        if (x * x + y * y > 10000) {
          escaped = true;
          finalIter = n;
          break;
        }
      }

      // Classify: escaped = diverges, otherwise check periodicity
      if (escaped) {
        grid[py * width + px] = finalIter / maxIter; // escape time
      } else {
        // Check for convergence to fixed point or cycle
        const x1 = x, y1 = y;
        for (let n = 0; n < 50; n++) {
          const xNew = 1 - aVal * x * x + y;
          y = bVal * x;
          x = xNew;
        }
        const dist = Math.sqrt((x - x1) ** 2 + (y - y1) ** 2);
        grid[py * width + px] = dist < 1e-6 ? -0.1 : -0.5 - Math.min(1, dist); // periodic vs chaotic
      }
    }
  }

  return { grid, width, height, aMin, aMax, bMin, bMax, currentA, currentB };
}

self.onmessage = function (e) {
  const { type, params, _taskId } = e.data;
  if (type === 'computeAttractor') {
    const result = computeAttractor(params);
    self.postMessage({ type: 'attractorResult', data: result, _taskId });
  }
  if (type === 'computeParameterSpace') {
    const result = computeParameterSpace(params);
    self.postMessage({ type: 'parameterSpaceResult', data: result, _taskId });
  }
};
