// HofstadterCompute.js — Web Worker: Hofstadter butterfly via Harper tridiagonal eigenvalues

import { tridiagonalEigenvalues, harperTridiagonal } from '../../core/TridiagonalEigen.js';
import { harperMatrix, lyapunovExponent } from '../../core/TransferMatrix.js';

function gcd(a, b) {
  while (b > 0) { const t = b; b = a % b; a = t; }
  return a;
}

function computeButterfly(params) {
  const { qMax, lambda, theta, colorMode } = params;
  // Resolution of the density accumulation grid. The classic Hofstadter Gplot
  // is a POINT CLOUD: each eigenvalue ε(p/q) is its own point, so the recursive
  // self-similar nested butterflies stay razor-sharp. A coarse grid (the old
  // fixed 400) collapses neighbouring rationals p/q into the same column and,
  // upscaled to 4K, blurs the fractal threads into haze. Sizing the grid to the
  // render target (gplot mode -> ~2048) recovers the fractal detail.
  const densityRes = Math.max(200, Math.min(2400, Math.round(params.densityRes || 400)));

  // Enumerate coprime rationals p/q with q <= qMax
  const points = []; // { alpha, E, density, lyap }

  for (let q = 1; q <= qMax; q++) {
    // Build Harper tridiagonal for this q
    const { diag, offdiag } = harperTridiagonal(q, lambda, theta);
    const eigenvalues = tridiagonalEigenvalues(diag, offdiag);

    for (let p = 0; p < q; p++) {
      if (gcd(p, q) !== 1 && p !== 0) continue;
      const alpha = p / q;

      for (const E of eigenvalues) {
        let lyap = 0;
        if (colorMode === 'lyapunov') {
          // Compute Lyapunov exponent at this (alpha, E) using transfer matrices
          const nSteps = Math.min(q * 3, 200);
          const matrices = [];
          for (let n = 0; n < nSteps; n++) {
            matrices.push(harperMatrix(E, lambda, n, alpha, theta));
          }
          lyap = lyapunovExponent(matrices);
        }

        points.push({ alpha, E, q, lyap });
      }
    }
  }

  // Compute bounds
  let eMin = Infinity, eMax = -Infinity;
  for (const p of points) {
    if (p.E < eMin) eMin = p.E;
    if (p.E > eMax) eMax = p.E;
  }

  // Density computation: bin into a (resolution-aware) grid
  const densityW = densityRes, densityH = densityRes;
  const densityGrid = new Float32Array(densityW * densityH);
  const eRange = eMax - eMin || 1;

  for (const p of points) {
    const gx = Math.floor(p.alpha * (densityW - 1));
    const gy = Math.floor(((p.E - eMin) / eRange) * (densityH - 1));
    if (gx >= 0 && gx < densityW && gy >= 0 && gy < densityH) {
      densityGrid[gy * densityW + gx]++;
    }
  }

  if (params.pointMode) {
    // Gplot / point-cloud normalization. The classic butterfly is a POINT CLOUD
    // and the fractal is the OCCUPANCY pattern, so log-over-max (smooth heat map)
    // crushes the single-hit fractal threads to a uniform haze — a handful of hot
    // cells on the E=0 line dominate `max`. Instead we normalise against a high
    // PERCENTILE of the non-zero counts (robust to those outliers) and apply a
    // visibility FLOOR so a lone eigenvalue still renders as a crisp point, while
    // dense fractal nests warm up toward the top of the colormap. Result: crisp
    // recursive threads with real tonal variation (plasma magenta -> yellow).
    let maxC = 0;
    for (let i = 0; i < densityGrid.length; i++) if (densityGrid[i] > maxC) maxC = densityGrid[i];
    const hist = new Int32Array(maxC + 1);
    let nz = 0;
    for (let i = 0; i < densityGrid.length; i++) { const c = densityGrid[i]; if (c > 0) { hist[c]++; nz++; } }
    // 92nd percentile of non-zero counts as the saturation reference.
    let acc = 0, ref = 1;
    const target = nz * 0.92;
    for (let c = 1; c <= maxC; c++) { acc += hist[c]; if (acc >= target) { ref = c; break; } }
    ref = Math.max(1, ref);
    const floor = params.pointFloor != null ? params.pointFloor : 0.22;
    const gamma = 0.6;
    for (let i = 0; i < densityGrid.length; i++) {
      const c = densityGrid[i];
      densityGrid[i] = c > 0 ? Math.min(1, floor + (1 - floor) * Math.pow(Math.min(c / ref, 1), gamma)) : 0;
    }
  } else {
    // Log scale density (smooth heat-map look)
    let maxDensity = 0;
    for (let i = 0; i < densityGrid.length; i++) {
      if (densityGrid[i] > maxDensity) maxDensity = densityGrid[i];
    }
    for (let i = 0; i < densityGrid.length; i++) {
      densityGrid[i] = densityGrid[i] > 0
        ? Math.log(1 + densityGrid[i]) / Math.log(1 + maxDensity)
        : 0;
    }
  }

  return {
    points, eMin, eMax,
    densityGrid, densityW, densityH,
    nPoints: points.length,
  };
}

// ===========================================================================
// TOPOLOGY: Chern numbers (TKNN integers) via the Wannier Diophantine equation
// ===========================================================================
// For a gap above r filled bands at flux alpha = p/q, the Hall conductance
// (Chern number) is the unique integer t_r solving the Diophantine equation
//   r = q*s_r + p*t_r ,   |t_r| <= q/2        (Wannier / TKNN)
// i.e.  t_r ≡ r * p^{-1}  (mod q), taken in (-q/2, q/2].
// Blue (cold) = negative Chern, red (warm) = positive, white = zero.

function modInverse(a, m) {
  a = ((a % m) + m) % m;
  for (let x = 1; x < m; x++) if ((a * x) % m === 1) return x;
  return 1;
}

function chernOfGap(r, p, q) {
  if (q === 1) return 0;
  const pInv = modInverse(p, q);
  let t = (r * pInv) % q;
  if (t > q / 2) t -= q;
  return t;
}

// Canonical TKNN diverging colormap.
function chernColor(c) {
  if (c === 0) return [236, 234, 228];               // white-ish
  const t = Math.min(1, Math.abs(c) / 6);
  if (c < 0) return [Math.round(150 - 120 * t), Math.round(190 - 120 * t), Math.round(242 - 60 * t)]; // cold
  return [Math.round(236 - 26 * t), Math.round(150 - 120 * t), Math.round(96 - 66 * t)];               // warm
}

// Band edges for alpha = p/q by sampling the Bloch phase theta (= nu).
function bandsForPQ(q, p, lambda, kSamples) {
  const lo = new Float64Array(q).fill(Infinity);
  const hi = new Float64Array(q).fill(-Infinity);
  for (let k = 0; k < kSamples; k++) {
    const theta = (Math.PI * k) / kSamples; // half-period suffices by symmetry
    const diag = new Float64Array(q);
    const off = new Float64Array(q - 1);
    for (let n = 0; n < q; n++) diag[n] = 2 * lambda * Math.cos((2 * Math.PI * n * p) / q + theta);
    for (let n = 0; n < q - 1; n++) off[n] = 1;
    const ev = tridiagonalEigenvalues(diag, off); // sorted ascending
    for (let r = 0; r < q; r++) {
      if (ev[r] < lo[r]) lo[r] = ev[r];
      if (ev[r] > hi[r]) hi[r] = ev[r];
    }
  }
  return { lo, hi };
}

// The colored Hofstadter butterfly: epsilon (E) vs flux alpha, gaps tinted by
// their Chern number (Osadchy-Avron coloring). Bands are drawn dark grey.
function computeChern(params) {
  const lambda = params.lambda;
  const maxQ = Math.min(params.qMax, 64);
  const kSamples = 14;
  const gw = 760, gh = 760;
  const grid = new Uint8Array(gw * gh * 3);
  const E0 = -4, E1 = 4, Erange = E1 - E0;
  const halfW = Math.max(1, Math.round(gw / (maxQ * 2)));
  const BAND = [66, 68, 80];

  const paintCol = (alpha, eLo, eHi, col) => {
    const gx = Math.round(alpha * (gw - 1));
    let y0 = Math.round(((eLo - E0) / Erange) * (gh - 1));
    let y1 = Math.round(((eHi - E0) / Erange) * (gh - 1));
    if (y0 > y1) { const t = y0; y0 = y1; y1 = t; }
    if (y0 < 0) y0 = 0; if (y1 > gh - 1) y1 = gh - 1;
    for (let dx = -halfW; dx <= halfW; dx++) {
      const x = gx + dx; if (x < 0 || x >= gw) continue;
      for (let gy = y0; gy <= y1; gy++) {
        const idx = (gy * gw + x) * 3;
        grid[idx] = col[0]; grid[idx + 1] = col[1]; grid[idx + 2] = col[2];
      }
    }
  };

  let nGaps = 0;
  for (let q = 2; q <= maxQ; q++) {
    for (let p = 1; p < q; p++) {
      if (gcd(p, q) !== 1) continue;
      const alpha = p / q;
      const { lo, hi } = bandsForPQ(q, p, lambda, kSamples);
      for (let r = 0; r < q; r++) paintCol(alpha, lo[r], hi[r], BAND);     // bands
      for (let r = 1; r < q; r++) {                                        // gaps
        const gLo = hi[r - 1], gHi = lo[r];
        if (gHi - gLo > 0.02) { paintCol(alpha, gLo, gHi, chernColor(chernOfGap(r, p, q))); nGaps++; }
      }
    }
  }
  return { mode: 'chern', chernGrid: grid, gw, gh, eMin: E0, eMax: E1, nGaps, maxQ, lambda };
}

// The Wannier phase diagram (the figure the user quoted): horizontal axis is
// electron density (filling n/n0 = r/q), vertical axis is magnetic flux
// (alpha = p/q), each gap plotted as a point coloured by its Chern number.
// Pure number theory (no eigensolve) -> the gaps align into straight lines
// n/n0 = S + T*alpha, the colour being T.
function computeWannier(params) {
  const maxQ = Math.min(params.qMax, 199);
  const gw = 760, gh = 760;
  const grid = new Uint8Array(gw * gh * 3);
  const paintDot = (x, y, col) => {
    const gx = Math.round(x * (gw - 1)), gy = Math.round(y * (gh - 1));
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const px = gx + dx, py = gy + dy;
      if (px < 0 || px >= gw || py < 0 || py >= gh) continue;
      const idx = (py * gw + px) * 3; grid[idx] = col[0]; grid[idx + 1] = col[1]; grid[idx + 2] = col[2];
    }
  };
  let nLines = 0;
  for (let q = 2; q <= maxQ; q++) {
    for (let p = 1; p < q; p++) {
      if (gcd(p, q) !== 1) continue;
      const flux = p / q;
      for (let r = 1; r < q; r++) { paintDot(r / q, flux, chernColor(chernOfGap(r, p, q))); nLines++; }
    }
  }
  return { mode: 'wannier', wannierGrid: grid, gw, gh, nLines, maxQ };
}

self.onmessage = function (e) {
  const { type, params, _taskId } = e.data;
  if (type !== 'compute') return;
  let result;
  if (params.colorMode === 'chern') result = computeChern(params);
  else if (params.colorMode === 'wannier') result = computeWannier(params);
  else if (params.colorMode === 'gplot') {
    // High-resolution point-cloud density -> the original fractal Gplot look.
    result = computeButterfly({ ...params, colorMode: 'density', densityRes: params.densityRes || 2048, pointMode: true });
    result.gplot = true;
  } else result = computeButterfly(params);
  const transfer = [];
  if (result.chernGrid) transfer.push(result.chernGrid.buffer);
  if (result.wannierGrid) transfer.push(result.wannierGrid.buffer);
  self.postMessage({ type: 'result', data: result, _taskId }, transfer);
};
