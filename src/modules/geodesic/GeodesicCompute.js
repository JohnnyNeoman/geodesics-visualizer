// GeodesicCompute.js — Web Worker: RK4 geodesic integrator + shadow orbit FLI
// Extracted from ricci_geodesic_viz.jsx lines 7–222

function ellipticK(k) {
  if (k >= 1) return Infinity;
  if (k < 0) k = -k;
  let a = 1, b = Math.sqrt(1 - k * k);
  for (let i = 0; i < 25; i++) {
    const aNew = (a + b) / 2;
    b = Math.sqrt(a * b);
    a = aNew;
    if (Math.abs(a - b) < 1e-15) break;
  }
  return Math.PI / (2 * a);
}

function ringPotential(rCyl, z, b, mRing) {
  const rAbs = Math.max(Math.abs(rCyl), 1e-12);
  const l2sq = (rAbs + b) * (rAbs + b) + z * z;
  const l2 = Math.sqrt(l2sq);
  if (l2 < 1e-12) return -1e6;
  const kSq = Math.min(4 * rAbs * b / l2sq, 0.99999);
  return (-2 * mRing * ellipticK(kSq)) / (Math.PI * l2);
}

function totalAccel(rho, z, M, L, b, mRing) {
  const rhoAbs = Math.max(Math.abs(rho), 1e-10);
  const r2 = rhoAbs * rhoAbs + z * z;
  const r = Math.sqrt(r2);
  const r3 = r * r2;

  let aR = -M * rhoAbs / r3;
  let aZ = -M * z / r3;

  aR += L * L / (rhoAbs * rhoAbs * rhoAbs);
  aR -= 3 * M * L * L * rhoAbs / (r2 * r3);
  aZ -= 3 * M * L * L * z / (r2 * r3);

  if (mRing > 1e-15) {
    const h = 1e-4 * Math.max(1, rhoAbs, Math.abs(z));
    const dVdr = (ringPotential(rhoAbs + h, z, b, mRing) - ringPotential(rhoAbs - h, z, b, mRing)) / (2 * h);
    const dVdz = (ringPotential(rhoAbs, z + h, b, mRing) - ringPotential(rhoAbs, z - h, b, mRing)) / (2 * h);
    aR -= dVdr;
    aZ -= dVdz;
  }

  return { aR, aZ };
}

function integrateOrbit(rho0, z0, prho0, pz0, M, L, bRing, mRing, maxSteps, dtBase) {
  let rho = rho0, z = z0, prho = prho0, pz = pz0;
  const crossings = [];
  let totalLogStretch = 0;

  const delta0 = 1e-7;
  let rhoS = rho, zS = z, prhoS = prho + delta0, pzS = pz;

  for (let step = 0; step < maxSteps; step++) {
    const rAbs = Math.max(Math.abs(rho), 1e-10);
    const dt = Math.max(0.2, bRing * 0.003) * dtBase;

    // RK4 reference orbit
    const { aR: a1R, aZ: a1Z } = totalAccel(rho, z, M, L, bRing, mRing);
    const rho2 = rho + prho * dt / 2, z2 = z + pz * dt / 2;
    const prho2 = prho + a1R * dt / 2, pz2 = pz + a1Z * dt / 2;

    const { aR: a2R, aZ: a2Z } = totalAccel(rho2, z2, M, L, bRing, mRing);
    const rho3 = rho + prho2 * dt / 2, z3 = z + pz2 * dt / 2;
    const prho3 = prho + a2R * dt / 2, pz3 = pz + a2Z * dt / 2;

    const { aR: a3R, aZ: a3Z } = totalAccel(rho3, z3, M, L, bRing, mRing);
    const rho4 = rho + prho3 * dt, z4 = z + pz3 * dt;
    const prho4 = prho + a3R * dt, pz4 = pz + a3Z * dt;

    const { aR: a4R, aZ: a4Z } = totalAccel(rho4, z4, M, L, bRing, mRing);

    const rhoNew = rho + dt * (prho + 2 * prho2 + 2 * prho3 + prho4) / 6;
    const zNew = z + dt * (pz + 2 * pz2 + 2 * pz3 + pz4) / 6;
    const prhoNew = prho + dt * (a1R + 2 * a2R + 2 * a3R + a4R) / 6;
    const pzNew = pz + dt * (a1Z + 2 * a2Z + 2 * a3Z + a4Z) / 6;

    // Shadow orbit RK4
    const { aR: s1R, aZ: s1Z } = totalAccel(rhoS, zS, M, L, bRing, mRing);
    const rhoS2 = rhoS + prhoS * dt / 2, zS2 = zS + pzS * dt / 2;
    const prhoS2 = prhoS + s1R * dt / 2, pzS2 = pzS + s1Z * dt / 2;
    const { aR: s2R, aZ: s2Z } = totalAccel(rhoS2, zS2, M, L, bRing, mRing);
    const rhoS3 = rhoS + prhoS2 * dt / 2, zS3 = zS + pzS2 * dt / 2;
    const prhoS3 = prhoS + s2R * dt / 2, pzS3 = pzS + s2Z * dt / 2;
    const { aR: s3R, aZ: s3Z } = totalAccel(rhoS3, zS3, M, L, bRing, mRing);
    const rhoS4 = rhoS + prhoS3 * dt, zS4 = zS + pzS3 * dt;
    const prhoS4 = prhoS + s3R * dt, pzS4 = pzS + s3Z * dt;
    const { aR: s4R, aZ: s4Z } = totalAccel(rhoS4, zS4, M, L, bRing, mRing);

    const rhoSNew = rhoS + dt * (prhoS + 2 * prhoS2 + 2 * prhoS3 + prhoS4) / 6;
    const zSNew = zS + dt * (pzS + 2 * pzS2 + 2 * pzS3 + pzS4) / 6;
    const prhoSNew = prhoS + dt * (s1R + 2 * s2R + 2 * s3R + s4R) / 6;
    const pzSNew = pzS + dt * (s1Z + 2 * s2Z + 2 * s3Z + s4Z) / 6;

    // Separation
    const sep = Math.sqrt(
      (rhoSNew - rhoNew) ** 2 + (zSNew - zNew) ** 2 +
      (prhoSNew - prhoNew) ** 2 + (pzSNew - pzNew) ** 2
    );
    const sepOld = Math.sqrt(
      (rhoS - rho) ** 2 + (zS - z) ** 2 +
      (prhoS - prho) ** 2 + (pzS - pz) ** 2
    );

    if (sepOld > 1e-20 && sep > 1e-20) {
      totalLogStretch += Math.log(sep / sepOld);
    }

    // Equatorial crossing detection
    if (z * zNew < 0 && Math.abs(z) < 5 * M) {
      const frac = Math.abs(z) / (Math.abs(z) + Math.abs(zNew));
      crossings.push({
        rho: Math.abs(rho + frac * (rhoNew - rho)),
        prho: prho + frac * (prhoNew - prho),
      });
    }

    rho = rhoNew; z = zNew; prho = prhoNew; pz = pzNew;
    rhoS = rhoSNew; zS = zSNew; prhoS = prhoSNew; pzS = pzSNew;

    // Renormalize shadow
    if (sep > 0.01) {
      const scale = delta0 / sep;
      rhoS = rho + (rhoS - rho) * scale;
      zS = z + (zS - z) * scale;
      prhoS = prho + (prhoS - prho) * scale;
      pzS = pz + (pzS - pz) * scale;
    }

    // Escape checks
    if (rAbs < 2.5 * M || rAbs > 2 * bRing) break;
  }

  const fli = totalLogStretch / Math.log(10);
  return { crossings, fli };
}

function computePoincare(params) {
  const { bRing, mRing, angMom, nOrbits, maxSteps = 12000 } = params;
  const M = 1;
  const b = bRing * M;
  const rMin = 4 * M;
  const rMax = 1.3 * b;
  const orbits = [];
  let fliMin = Infinity, fliMax = -Infinity;

  for (let i = 0; i < nOrbits; i++) {
    const rho0 = rMin + (rMax - rMin) * (i + 0.5) / nOrbits;
    const result = integrateOrbit(rho0, 0.01, 0, 0.01, M, angMom, b, mRing * M, maxSteps, 0.5);

    if (result.crossings.length > 0) {
      orbits.push({
        crossings: result.crossings,
        fli: result.fli,
        rho0,
      });
      fliMin = Math.min(fliMin, result.fli);
      fliMax = Math.max(fliMax, result.fli);
    }
  }

  return { orbits, fliMin, fliMax, bVal: b, rMin, rMax };
}

// Worker message handler
self.onmessage = function (e) {
  const { type, params, _taskId } = e.data;
  if (type === 'computePoincare') {
    const result = computePoincare(params);
    self.postMessage({ type: 'poincareResult', data: result, _taskId });
  }
};
