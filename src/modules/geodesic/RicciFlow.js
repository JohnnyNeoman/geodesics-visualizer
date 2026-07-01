// RicciFlow.js — Web Worker: Ricci flow PDE on 2D conformal grid
// Extracted from ricci_geodesic_viz.jsx lines 88–130, 320–366

import { sinkhornDistance } from './SinkhornOT.js';

function createGrid(size) {
  const phi = [];
  for (let i = 0; i < size; i++) {
    phi[i] = new Float64Array(size);
  }
  return phi;
}

function gaussianCurvature(phi, dx) {
  const N = phi.length;
  const K = createGrid(N);
  const dx2 = dx * dx;
  for (let i = 1; i < N - 1; i++) {
    for (let j = 1; j < N - 1; j++) {
      const lap = (phi[i + 1][j] + phi[i - 1][j] + phi[i][j + 1] + phi[i][j - 1] - 4 * phi[i][j]) / dx2;
      K[i][j] = -Math.exp(-2 * phi[i][j]) * lap;
    }
  }
  return K;
}

function ricciFlowStep(phi, dx, dt) {
  const N = phi.length;
  const dx2 = dx * dx;
  const phiNew = createGrid(N);

  for (let i = 1; i < N - 1; i++) {
    for (let j = 1; j < N - 1; j++) {
      const lap = (phi[i + 1][j] + phi[i - 1][j] + phi[i][j + 1] + phi[i][j - 1] - 4 * phi[i][j]) / dx2;
      phiNew[i][j] = phi[i][j] + dt * Math.exp(-2 * phi[i][j]) * lap;
    }
  }
  // Neumann boundary
  for (let i = 0; i < N; i++) {
    phiNew[0][i] = phiNew[1][i]; phiNew[N - 1][i] = phiNew[N - 2][i];
    phiNew[i][0] = phiNew[i][1]; phiNew[i][N - 1] = phiNew[i][N - 2];
  }
  return phiNew;
}

function initializeFromPoincare(poincareData, gridSize, bRing) {
  const { orbits, fliMin, fliMax } = poincareData;
  const rMin = 4;
  const rMax = 1.3 * bRing;
  const prMin = -0.5;
  const prMax = 0.5;
  const dx = 4 / gridSize; // domain [-2, 2]

  const phi = createGrid(gridSize);
  const counts = createGrid(gridSize);
  const fliGrid = createGrid(gridSize);

  const fliRange = Math.max(fliMax - fliMin, 1e-10);

  for (const orbit of orbits) {
    const normalFli = (orbit.fli - fliMin) / fliRange;
    for (const c of orbit.crossings) {
      const gi = Math.floor(((c.rho - rMin) / (rMax - rMin)) * gridSize);
      const gj = Math.floor(((c.prho - prMin) / (prMax - prMin)) * gridSize);
      if (gi >= 0 && gi < gridSize && gj >= 0 && gj < gridSize) {
        fliGrid[gi][gj] += normalFli;
        counts[gi][gj] += 1;
      }
    }
  }

  for (let i = 0; i < gridSize; i++) {
    for (let j = 0; j < gridSize; j++) {
      const avgFli = counts[i][j] > 0 ? fliGrid[i][j] / counts[i][j] : 0.5;
      phi[i][j] = 0.5 * (2 * avgFli - 1); // map [0,1] -> [-0.5, 0.5]
    }
  }

  return { phi, dx };
}

function computeSinkhornW(K, gridSize) {
  // Compute Sinkhorn distance of curvature distribution to flat (uniform zero)
  const nSamples = 20;
  const samples = [];
  const targets = [];
  for (let i = 0; i < nSamples; i++) {
    const gi = Math.floor(Math.random() * (gridSize - 2)) + 1;
    const gj = Math.floor(Math.random() * (gridSize - 2)) + 1;
    samples.push(K[gi][gj]);
    targets.push(0);
  }

  const mu = new Float64Array(nSamples).fill(1 / nSamples);
  const nu = new Float64Array(nSamples).fill(1 / nSamples);
  const cost = [];
  for (let i = 0; i < nSamples; i++) {
    cost[i] = [];
    for (let j = 0; j < nSamples; j++) {
      cost[i][j] = (samples[i] - targets[j]) ** 2;
    }
  }

  return sinkhornDistance(mu, nu, cost, 0.05, 30);
}

// State
let state = { phi: null, dx: 0, gridSize: 0, step: 0 };

self.onmessage = function (e) {
  const { type, params, _taskId } = e.data;

  if (type === 'initRicci') {
    const { poincareData, gridSize, bRing } = params;
    const { phi, dx } = initializeFromPoincare(poincareData, gridSize, bRing);
    state = { phi, dx, gridSize, step: 0 };
    const K = gaussianCurvature(phi, dx);
    self.postMessage({
      type: 'ricciInit',
      data: { phi: phi.map(r => Array.from(r)), curvature: K.map(r => Array.from(r)), dx, step: 0 },
      _taskId,
    });
  }

  if (type === 'stepRicci') {
    const { nSubsteps = 5, dt = 0.0005 } = params;

    for (let s = 0; s < nSubsteps; s++) {
      state.phi = ricciFlowStep(state.phi, state.dx, dt);
      state.step++;
    }

    const K = gaussianCurvature(state.phi, state.dx);

    // Compute diagnostics
    let residual = 0, kMean = 0, kSqMean = 0, count = 0;
    const N = state.gridSize;
    const dx2 = state.dx * state.dx;
    for (let i = 1; i < N - 1; i++) {
      for (let j = 1; j < N - 1; j++) {
        const lap = (state.phi[i + 1][j] + state.phi[i - 1][j] +
          state.phi[i][j + 1] + state.phi[i][j - 1] - 4 * state.phi[i][j]) / dx2;
        const rhs = Math.exp(-2 * state.phi[i][j]) * lap;
        residual += rhs * rhs;
        kMean += K[i][j];
        kSqMean += K[i][j] * K[i][j];
        count++;
      }
    }
    residual = Math.sqrt(residual / (count + 1));
    kMean /= (count + 1);
    kSqMean /= (count + 1);
    const kStd = Math.sqrt(Math.max(0, kSqMean - kMean * kMean));

    const sinkhornW = computeSinkhornW(K, N);

    self.postMessage({
      type: 'ricciStep',
      data: {
        phi: state.phi.map(r => Array.from(r)),
        curvature: K.map(r => Array.from(r)),
        step: state.step,
        residual,
        kStd,
        sinkhornW,
      },
      _taskId,
    });
  }
};
