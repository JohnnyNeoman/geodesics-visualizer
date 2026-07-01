// MiraCompute.js — Web Worker: Gumowski-Mira map iteration

function F(x, a) {
  return a * x + 2 * (1 - a) * x * x / (1 + x * x);
}

function compute(params) {
  const { a, b, iterations, colorMode } = params;
  const transient = 500;
  const totalIter = transient + iterations;

  const allPoints = [];

  // Initial condition
  let x = 12.0;
  let y = 0.0;

  for (let n = 0; n < totalIter; n++) {
    const fx = F(x, a);
    const xNew = b * y + fx;
    const fxNew = F(xNew, a);
    const yNew = -x + fxNew;

    x = xNew;
    y = yNew;

    // Check escape
    if (Math.abs(x) > 1e6 || Math.abs(y) > 1e6) break;

    if (n >= transient) {
      allPoints.push({
        x, y,
        age: (n - transient) / iterations,
      });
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

  return { points: allPoints, xMin, xMax, yMin, yMax, colorMode };
}

self.onmessage = function (e) {
  const { type, params, _taskId } = e.data;
  if (type === 'compute') {
    const result = compute(params);
    self.postMessage({ type: 'result', data: result, _taskId });
  }
};
