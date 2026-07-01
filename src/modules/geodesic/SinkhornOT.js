// SinkhornOT.js — Sinkhorn optimal transport distance
// Extracted from ricci_geodesic_viz.jsx lines 57–86

export function sinkhornDistance(mu, nu, costMatrix, epsilon = 0.05, maxIter = 50) {
  const N = mu.length, M_ = nu.length;
  const K = costMatrix.map(row => row.map(c => Math.exp(-c / epsilon)));

  let u = new Float64Array(N).fill(1);
  let v = new Float64Array(M_).fill(1);

  for (let iter = 0; iter < maxIter; iter++) {
    for (let i = 0; i < N; i++) {
      let sum = 0;
      for (let j = 0; j < M_; j++) sum += K[i][j] * v[j];
      u[i] = mu[i] / (sum + 1e-30);
    }
    for (let j = 0; j < M_; j++) {
      let sum = 0;
      for (let i = 0; i < N; i++) sum += K[i][j] * u[i];
      v[j] = nu[j] / (sum + 1e-30);
    }
  }

  let W = 0;
  for (let i = 0; i < N; i++)
    for (let j = 0; j < M_; j++)
      W += u[i] * K[i][j] * v[j] * costMatrix[i][j];

  return W;
}
