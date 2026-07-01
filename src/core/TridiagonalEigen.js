// TridiagonalEigen.js — Symmetric tridiagonal eigenvalue solver
// QR algorithm with Wilkinson shifts for Harper equation eigenvalues

export function tridiagonalEigenvalues(diag, offdiag, maxIter = 200) {
  const n = diag.length;
  if (n === 0) return [];
  if (n === 1) return [diag[0]];

  // Copy inputs
  const d = new Float64Array(diag);
  const e = new Float64Array(n); // off-diagonal (e[0] unused)
  for (let i = 0; i < offdiag.length; i++) {
    e[i + 1] = offdiag[i];
  }

  // Implicit QR with Wilkinson shift
  const eigenvalues = [];
  let lo = 0, hi = n - 1;

  for (let iter = 0; iter < maxIter * n && hi > lo; iter++) {
    // Check for convergence at hi
    while (hi > lo && Math.abs(e[hi]) <= 1e-14 * (Math.abs(d[hi - 1]) + Math.abs(d[hi]))) {
      eigenvalues.push(d[hi]);
      hi--;
    }
    if (hi <= lo) break;

    // Check for convergence at lo
    while (lo < hi && Math.abs(e[lo + 1]) <= 1e-14 * (Math.abs(d[lo]) + Math.abs(d[lo + 1]))) {
      eigenvalues.push(d[lo]);
      lo++;
    }
    if (hi <= lo) break;

    // Find deflation splits
    let m = hi;
    while (m > lo && Math.abs(e[m]) > 1e-14 * (Math.abs(d[m - 1]) + Math.abs(d[m]))) {
      m--;
    }

    // Wilkinson shift: eigenvalue of trailing 2x2 closer to d[hi]
    const a1 = d[hi - 1], b1 = e[hi], a2 = d[hi];
    const delta = (a1 - a2) * 0.5;
    const sign = delta >= 0 ? 1 : -1;
    const shift = a2 - (b1 * b1) / (delta + sign * Math.sqrt(delta * delta + b1 * b1));

    // Implicit QR step with shift
    let x = d[m] - shift;
    let z = e[m + 1];

    for (let k = m; k < hi; k++) {
      // Givens rotation to zero out z
      let cs, sn;
      if (Math.abs(z) <= 1e-30) {
        cs = 1; sn = 0;
      } else if (Math.abs(z) > Math.abs(x)) {
        const t = -x / z;
        sn = 1 / Math.sqrt(1 + t * t);
        cs = sn * t;
      } else {
        const t = -z / x;
        cs = 1 / Math.sqrt(1 + t * t);
        sn = cs * t;
      }

      // Apply rotation to tridiagonal
      if (k > m) {
        e[k] = cs * x - sn * z;
      }

      const dk = d[k], dk1 = d[k + 1], ek1 = e[k + 1];
      const w = (dk - dk1) * sn + 2 * ek1 * cs;

      d[k] = dk - sn * w;
      d[k + 1] = dk1 + sn * w;
      e[k + 1] = ek1 * (cs * cs - sn * sn) + (dk - dk1) * cs * sn;

      if (k + 2 <= hi) {
        x = e[k + 1];
        z = -sn * e[k + 2];
        e[k + 2] *= cs;
      }
    }
  }

  // Remaining eigenvalues
  for (let i = lo; i <= hi; i++) {
    eigenvalues.push(d[i]);
  }

  eigenvalues.sort((a, b) => a - b);
  return eigenvalues;
}

// Build Harper tridiagonal for a given rational alpha = p/q
export function harperTridiagonal(q, lambda, theta) {
  const diag = new Float64Array(q);
  const offdiag = new Float64Array(q - 1);

  for (let n = 0; n < q; n++) {
    diag[n] = 2 * lambda * Math.cos(2 * Math.PI * n / q + theta);
  }
  for (let n = 0; n < q - 1; n++) {
    offdiag[n] = 1;
  }

  return { diag, offdiag };
}
