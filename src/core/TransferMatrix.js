// TransferMatrix.js — 2x2 complex matrix primitives
// Shared by Hofstadter butterfly (Harper equation) and Thin Film (Fresnel)

// Complex number: { re, im }
// Matrix: { a, b, c, d } where each is complex → [[a, b], [c, d]]

export function complexMul(u, v) {
  return { re: u.re * v.re - u.im * v.im, im: u.re * v.im + u.im * v.re };
}

export function complexAdd(u, v) {
  return { re: u.re + v.re, im: u.im + v.im };
}

export function complexSub(u, v) {
  return { re: u.re - v.re, im: u.im - v.im };
}

export function complexAbs2(u) {
  return u.re * u.re + u.im * u.im;
}

export function complexAbs(u) {
  return Math.sqrt(u.re * u.re + u.im * u.im);
}

export function identity2x2() {
  return {
    a: { re: 1, im: 0 }, b: { re: 0, im: 0 },
    c: { re: 0, im: 0 }, d: { re: 1, im: 0 },
  };
}

export function multiply2x2(M, N) {
  return {
    a: complexAdd(complexMul(M.a, N.a), complexMul(M.b, N.c)),
    b: complexAdd(complexMul(M.a, N.b), complexMul(M.b, N.d)),
    c: complexAdd(complexMul(M.c, N.a), complexMul(M.d, N.c)),
    d: complexAdd(complexMul(M.c, N.b), complexMul(M.d, N.d)),
  };
}

export function transferMatrixProduct(matrices) {
  let M = identity2x2();
  for (let i = 0; i < matrices.length; i++) {
    M = multiply2x2(M, matrices[i]);
  }
  return M;
}

// Harper transfer matrix for Hofstadter module
export function harperMatrix(E, lambda, n, alpha, theta) {
  const diag = E - 2 * lambda * Math.cos(2 * Math.PI * n * alpha + theta);
  return {
    a: { re: diag, im: 0 }, b: { re: -1, im: 0 },
    c: { re: 1, im: 0 },    d: { re: 0, im: 0 },
  };
}

// Fresnel transfer matrix for thin-film module
export function fresnelTransferMatrix(delta, eta) {
  const cosd = Math.cos(delta);
  const sind = Math.sin(delta);
  return {
    a: { re: cosd, im: 0 },
    b: { re: 0, im: -sind / eta },
    c: { re: 0, im: -eta * sind },
    d: { re: cosd, im: 0 },
  };
}

export function snellAngle(n_inc, n_layer, theta_inc) {
  const sinTheta = (n_inc / n_layer) * Math.sin(theta_inc);
  if (sinTheta >= 1) return 0;
  return Math.sqrt(1 - sinTheta * sinTheta);
}

export function reflectanceFromMatrix(Mtotal, eta_0, eta_s) {
  const { a: M11, b: M12, c: M21, d: M22 } = Mtotal;
  const es = { re: eta_s, im: 0 };
  const e0 = { re: eta_0, im: 0 };
  const e0s = { re: eta_0 * eta_s, im: 0 };

  const num = complexAdd(
    complexAdd(complexMul(M11, es), complexMul(M12, e0s)),
    complexSub({ re: 0, im: 0 }, complexAdd(M21, complexMul(M22, e0)))
  );
  const den = complexAdd(
    complexAdd(complexMul(M11, es), complexMul(M12, e0s)),
    complexAdd(M21, complexMul(M22, e0))
  );
  return complexAbs2(num) / (complexAbs2(den) + 1e-30);
}

export function lyapunovExponent(matrices) {
  let M = identity2x2();
  let logNorm = 0;
  const renormInterval = 20;
  for (let i = 0; i < matrices.length; i++) {
    M = multiply2x2(M, matrices[i]);
    if ((i + 1) % renormInterval === 0 || i === matrices.length - 1) {
      const norm = Math.sqrt(complexAbs2(M.a) + complexAbs2(M.b)
                           + complexAbs2(M.c) + complexAbs2(M.d));
      logNorm += Math.log(norm + 1e-30);
      const inv = 1 / (norm + 1e-30);
      M.a.re *= inv; M.a.im *= inv;
      M.b.re *= inv; M.b.im *= inv;
      M.c.re *= inv; M.c.im *= inv;
      M.d.re *= inv; M.d.im *= inv;
    }
  }
  return logNorm / matrices.length;
}
