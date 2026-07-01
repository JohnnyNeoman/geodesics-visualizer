// KickedRotorCompute.js — Web Worker: Standard map + quantum kicked rotor

import { fft, ifft } from '../../core/FFT.js';

function mod2pi(x) {
  return ((x % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
}

function computeClassical(params) {
  const { K, nOrbits, iterations } = params;
  const orbits = [];

  for (let i = 0; i < nOrbits; i++) {
    const points = [];
    let theta = (2 * Math.PI * i) / nOrbits;
    let p = Math.PI * (0.1 + 1.8 * (i / nOrbits));

    for (let n = 0; n < iterations; n++) {
      p = mod2pi(p + K * Math.sin(theta));
      theta = mod2pi(theta + p);
      points.push({ theta, p });
    }
    orbits.push({ points, hue: i / nOrbits });
  }

  return { orbits };
}

function computeQuantum(params) {
  const { K, iterations, hbar } = params;
  const N = 512; // basis size (must be power of 2)

  // Initial state: Gaussian wavepacket at theta=pi, p=0
  const psiRe = new Float64Array(N);
  const psiIm = new Float64Array(N);
  const sigma = 0.15;
  let norm = 0;
  for (let j = 0; j < N; j++) {
    const theta = (2 * Math.PI * j) / N;
    const x = theta - Math.PI;
    psiRe[j] = Math.exp(-x * x / (2 * sigma * sigma));
    psiIm[j] = 0;
    norm += psiRe[j] * psiRe[j];
  }
  norm = Math.sqrt(norm);
  for (let j = 0; j < N; j++) psiRe[j] /= norm;

  // Pre-compute kick phase: exp(-iK cos(theta) / hbar)
  const kickRe = new Float64Array(N);
  const kickIm = new Float64Array(N);
  for (let j = 0; j < N; j++) {
    const theta = (2 * Math.PI * j) / N;
    const phase = -K * Math.cos(theta) / hbar;
    kickRe[j] = Math.cos(phase);
    kickIm[j] = Math.sin(phase);
  }

  // Pre-compute free-evolution phase in momentum space: exp(-i p^2 / (2 hbar))
  const freeRe = new Float64Array(N);
  const freeIm = new Float64Array(N);
  for (let m = 0; m < N; m++) {
    const p = (m < N / 2 ? m : m - N) * hbar;
    const phase = -p * p / (2 * hbar);
    freeRe[m] = Math.cos(phase);
    freeIm[m] = Math.sin(phase);
  }

  // Husimi distribution snapshots & energy history
  const energyHistory = [];
  let husimi = null;

  for (let t = 0; t < iterations; t++) {
    // Kick: multiply by exp(-iK cos(theta) / hbar) in position space
    for (let j = 0; j < N; j++) {
      const re = psiRe[j] * kickRe[j] - psiIm[j] * kickIm[j];
      const im = psiRe[j] * kickIm[j] + psiIm[j] * kickRe[j];
      psiRe[j] = re;
      psiIm[j] = im;
    }

    // FFT to momentum space
    fft(psiRe, psiIm, false);

    // Free evolution: multiply by exp(-i p^2 / (2 hbar))
    for (let m = 0; m < N; m++) {
      const re = psiRe[m] * freeRe[m] - psiIm[m] * freeIm[m];
      const im = psiRe[m] * freeIm[m] + psiIm[m] * freeRe[m];
      psiRe[m] = re;
      psiIm[m] = im;
    }

    // Compute <p^2>
    let p2 = 0;
    for (let m = 0; m < N; m++) {
      const p = (m < N / 2 ? m : m - N) * hbar;
      const prob = (psiRe[m] * psiRe[m] + psiIm[m] * psiIm[m]) / N;
      p2 += prob * p * p;
    }
    energyHistory.push(p2);

    // IFFT back to position space
    ifft(psiRe, psiIm);
  }

  // Compute final Husimi distribution (Gaussian smoothed |<z|psi>|^2)
  const husimiSize = 64;
  husimi = new Float64Array(husimiSize * husimiSize);
  const sigmaH = 2;

  // Work in momentum space for Husimi
  const momRe = new Float64Array(psiRe);
  const momIm = new Float64Array(psiIm);
  fft(momRe, momIm, false);

  for (let pi = 0; pi < husimiSize; pi++) {
    for (let ti = 0; ti < husimiSize; ti++) {
      const theta0 = (2 * Math.PI * ti) / husimiSize;
      const p0 = ((pi / husimiSize) * 2 - 1) * Math.PI * N * hbar / 2;

      // <z|psi> = sum_n psi(theta_n) * exp(-|theta_n - theta0|^2/(4sigma^2)) * exp(-i*p0*theta_n/hbar)
      let ovRe = 0, ovIm = 0;
      for (let j = 0; j < N; j++) {
        const theta = (2 * Math.PI * j) / N;
        let dth = theta - theta0;
        if (dth > Math.PI) dth -= 2 * Math.PI;
        if (dth < -Math.PI) dth += 2 * Math.PI;
        const gauss = Math.exp(-dth * dth / (4 * sigmaH * sigmaH / (N * N)));
        const phase = -p0 * theta / hbar;
        ovRe += (psiRe[j] * Math.cos(phase) - psiIm[j] * Math.sin(phase)) * gauss;
        ovIm += (psiRe[j] * Math.sin(phase) + psiIm[j] * Math.cos(phase)) * gauss;
      }
      husimi[pi * husimiSize + ti] = ovRe * ovRe + ovIm * ovIm;
    }
  }

  // Normalize husimi
  let maxH = 0;
  for (let i = 0; i < husimi.length; i++) {
    if (husimi[i] > maxH) maxH = husimi[i];
  }
  if (maxH > 0) {
    for (let i = 0; i < husimi.length; i++) husimi[i] /= maxH;
  }

  return { energyHistory, husimi, husimiSize, N };
}

function computeDiffusion(params) {
  const { K, iterations, hbar } = params;
  // Compare classical <p^2> vs quantum
  const nTrials = 50;

  // Classical ensemble
  const classicalEnergy = new Float64Array(iterations);
  for (let trial = 0; trial < nTrials; trial++) {
    let theta = 2 * Math.PI * (trial / nTrials);
    let p = 0;
    for (let n = 0; n < iterations; n++) {
      p += K * Math.sin(theta);
      theta = mod2pi(theta + p);
      classicalEnergy[n] += p * p / nTrials;
    }
  }

  // Quantum
  const quantumResult = computeQuantum(params);

  return {
    classicalEnergy: Array.from(classicalEnergy),
    quantumEnergy: quantumResult.energyHistory,
    iterations,
  };
}

self.onmessage = function (e) {
  const { type, params, _taskId } = e.data;
  if (type === 'compute') {
    let result;
    if (params.mode === 'classical') {
      result = { mode: 'classical', ...computeClassical(params) };
    } else if (params.mode === 'quantum') {
      result = { mode: 'quantum', ...computeQuantum(params) };
    } else {
      result = { mode: 'diffusion', ...computeDiffusion(params) };
    }
    self.postMessage({ type: 'result', data: result, _taskId });
  }
};
