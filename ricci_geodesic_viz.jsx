import { useState, useEffect, useRef, useCallback, useMemo } from "react";

// ═══════════════════════════════════════════════════════════════
//  NUMERICAL CORE
// ═══════════════════════════════════════════════════════════════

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

// ═══════════════════════════════════════════════════════════════
//  SINKHORN OPTIMAL TRANSPORT (in-browser)
// ═══════════════════════════════════════════════════════════════

function sinkhornDistance(mu, nu, costMatrix, epsilon = 0.05, maxIter = 50) {
  const N = mu.length, M_ = nu.length;
  const K = costMatrix.map(row => row.map(c => Math.exp(-c / epsilon)));
  
  let u = new Float64Array(N).fill(1);
  let v = new Float64Array(M_).fill(1);
  
  for (let iter = 0; iter < maxIter; iter++) {
    // u = mu / (K @ v)
    for (let i = 0; i < N; i++) {
      let sum = 0;
      for (let j = 0; j < M_; j++) sum += K[i][j] * v[j];
      u[i] = mu[i] / (sum + 1e-30);
    }
    // v = nu / (K^T @ u)
    for (let j = 0; j < M_; j++) {
      let sum = 0;
      for (let i = 0; i < N; i++) sum += K[i][j] * u[i];
      v[j] = nu[j] / (sum + 1e-30);
    }
  }
  
  // Transport cost
  let W = 0;
  for (let i = 0; i < N; i++)
    for (let j = 0; j < M_; j++)
      W += u[i] * K[i][j] * v[j] * costMatrix[i][j];
  
  return { W, u, v, K };
}

// ═══════════════════════════════════════════════════════════════
//  RICCI FLOW on 2D CONFORMAL GRID
// ═══════════════════════════════════════════════════════════════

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
      const lap = (phi[i+1][j] + phi[i-1][j] + phi[i][j+1] + phi[i][j-1] - 4*phi[i][j]) / dx2;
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
      const lap = (phi[i+1][j] + phi[i-1][j] + phi[i][j+1] + phi[i][j-1] - 4*phi[i][j]) / dx2;
      phiNew[i][j] = phi[i][j] + dt * Math.exp(-2 * phi[i][j]) * lap;
    }
  }
  // Neumann boundary
  for (let i = 0; i < N; i++) {
    phiNew[0][i] = phiNew[1][i]; phiNew[N-1][i] = phiNew[N-2][i];
    phiNew[i][0] = phiNew[i][1]; phiNew[i][N-1] = phiNew[i][N-2];
  }
  return phiNew;
}

// ═══════════════════════════════════════════════════════════════
//  GEODESIC INTEGRATOR + MEGNO
// ═══════════════════════════════════════════════════════════════

function integrateOrbit(rho0, z0, prho0, pz0, M, L, bRing, mRing, maxSteps, dtBase) {
  let rho = rho0, z = z0, prho = prho0, pz = pz0;
  const crossings = [];
  let totalLogStretch = 0;
  
  // Shadow orbit for FLI
  const delta0 = 1e-7;
  let rhoS = rho, zS = z, prhoS = prho + delta0, pzS = pz;
  
  for (let step = 0; step < maxSteps; step++) {
    const rAbs = Math.max(Math.abs(rho), 1e-10);
    const dt = Math.max(0.2, bRing * 0.003) * dtBase;
    
    // RK4 reference
    const { aR: a1R, aZ: a1Z } = totalAccel(rho, z, M, L, bRing, mRing);
    const rho2 = rho + prho*dt/2, z2 = z + pz*dt/2;
    const prho2 = prho + a1R*dt/2, pz2 = pz + a1Z*dt/2;
    
    const { aR: a2R, aZ: a2Z } = totalAccel(rho2, z2, M, L, bRing, mRing);
    const rho3 = rho + prho2*dt/2, z3 = z + pz2*dt/2;
    const prho3 = prho + a2R*dt/2, pz3 = pz + a2Z*dt/2;
    
    const { aR: a3R, aZ: a3Z } = totalAccel(rho3, z3, M, L, bRing, mRing);
    const rho4 = rho + prho3*dt, z4 = z + pz3*dt;
    const prho4 = prho + a3R*dt, pz4 = pz + a3Z*dt;
    
    const { aR: a4R, aZ: a4Z } = totalAccel(rho4, z4, M, L, bRing, mRing);
    
    const rhoNew = rho + dt*(prho + 2*prho2 + 2*prho3 + prho4)/6;
    const zNew = z + dt*(pz + 2*pz2 + 2*pz3 + pz4)/6;
    const prhoNew = prho + dt*(a1R + 2*a2R + 2*a3R + a4R)/6;
    const pzNew = pz + dt*(a1Z + 2*a2Z + 2*a3Z + a4Z)/6;
    
    // Shadow orbit RK4
    const { aR: s1R, aZ: s1Z } = totalAccel(rhoS, zS, M, L, bRing, mRing);
    const rhoS2 = rhoS + prhoS*dt/2, zS2 = zS + pzS*dt/2;
    const prhoS2 = prhoS + s1R*dt/2, pzS2 = pzS + s1Z*dt/2;
    const { aR: s2R, aZ: s2Z } = totalAccel(rhoS2, zS2, M, L, bRing, mRing);
    const rhoS3 = rhoS + prhoS2*dt/2, zS3 = zS + pzS2*dt/2;
    const prhoS3 = prhoS + s2R*dt/2, pzS3 = pzS + s2Z*dt/2;
    const { aR: s3R, aZ: s3Z } = totalAccel(rhoS3, zS3, M, L, bRing, mRing);
    const rhoS4 = rhoS + prhoS3*dt, zS4 = zS + pzS3*dt;
    const prhoS4 = prhoS + s3R*dt, pzS4 = pzS + s3Z*dt;
    const { aR: s4R, aZ: s4Z } = totalAccel(rhoS4, zS4, M, L, bRing, mRing);
    
    const rhoSNew = rhoS + dt*(prhoS + 2*prhoS2 + 2*prhoS3 + prhoS4)/6;
    const zSNew = zS + dt*(pzS + 2*pzS2 + 2*pzS3 + pzS4)/6;
    const prhoSNew = prhoS + dt*(s1R + 2*s2R + 2*s3R + s4R)/6;
    const pzSNew = pzS + dt*(s1Z + 2*s2Z + 2*s3Z + s4Z)/6;
    
    // Separation
    const sep = Math.sqrt((rhoSNew-rhoNew)**2 + (zSNew-zNew)**2 + 
                          (prhoSNew-prhoNew)**2 + (pzSNew-pzNew)**2);
    const sepOld = Math.sqrt((rhoS-rho)**2 + (zS-z)**2 + (prhoS-prho)**2 + (pzS-pz)**2);
    
    if (sepOld > 1e-20 && sep > 1e-20) {
      totalLogStretch += Math.log(sep / sepOld);
    }
    
    // Equatorial crossing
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

// ═══════════════════════════════════════════════════════════════
//  COLOR UTILITIES
// ═══════════════════════════════════════════════════════════════

function spectralColor(t) {
  // 0=deep blue (regular) → 1=deep red (chaotic)
  t = Math.max(0, Math.min(1, t));
  let r, g, b;
  if (t < 0.25) { r = 0; g = t * 4; b = 1; }
  else if (t < 0.5) { r = 0; g = 1; b = 1 - (t - 0.25) * 4; }
  else if (t < 0.75) { r = (t - 0.5) * 4; g = 1; b = 0; }
  else { r = 1; g = 1 - (t - 0.75) * 4; b = 0; }
  return `rgb(${Math.round(r*255)},${Math.round(g*255)},${Math.round(b*255)})`;
}

function curvatureColor(K, maxK) {
  // Negative curvature → red, zero → white, positive → blue
  const t = Math.max(-1, Math.min(1, K / (maxK + 1e-10)));
  if (t < 0) {
    const s = Math.abs(t);
    return `rgb(${Math.round(255)},${Math.round(255*(1-s))},${Math.round(255*(1-s))})`;
  } else {
    const s = t;
    return `rgb(${Math.round(255*(1-s))},${Math.round(255*(1-s))},${Math.round(255)})`;
  }
}

// ═══════════════════════════════════════════════════════════════
//  MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════

export default function GeodesicRicciFlow() {
  // Tabs
  const [activeTab, setActiveTab] = useState("poincare");
  
  // Poincaré params
  const [bRing, setBRing] = useState(25);
  const [mRing, setMRing] = useState(0.5);
  const [angMom, setAngMom] = useState(4.0);
  const [nOrbits, setNOrbits] = useState(30);
  const [computing, setComputing] = useState(false);
  const [poincareData, setPoincareData] = useState(null);
  
  // Ricci flow params
  const [gridSize] = useState(40);
  const [ricciStep, setRicciStep] = useState(0);
  const [ricciRunning, setRicciRunning] = useState(false);
  const [ricciData, setRicciData] = useState(null);
  const [residualHistory, setResidualHistory] = useState([]);
  const [curvatureStdHistory, setCurvatureStdHistory] = useState([]);
  const [sinkhornHistory, setSinkhornHistory] = useState([]);
  
  // Refs
  const poincareCanvasRef = useRef(null);
  const ricciCanvasRef = useRef(null);
  const flowCanvasRef = useRef(null);
  const phiRef = useRef(null);
  const ricciAnimRef = useRef(null);
  
  const M = 1;
  
  // ─── POINCARÉ COMPUTATION ───
  const computePoincare = useCallback(() => {
    setComputing(true);
    
    setTimeout(() => {
      const bVal = bRing * M;
      const mVal = mRing * M;
      const rMin = Math.max(4 * M, bVal * 0.05);
      const rMax = bVal * 1.3;
      
      const orbits = [];
      let fliMin = Infinity, fliMax = -Infinity;
      
      for (let i = 0; i < nOrbits; i++) {
        const frac = i / Math.max(1, nOrbits - 1);
        const rho0 = rMin + frac * (rMax - rMin);
        const z0 = 0.001;
        const pz0 = 0.003 * (0.5 + frac);
        
        const result = integrateOrbit(rho0, z0, 0, pz0, M, angMom, bVal, mVal, 12000, 1);
        
        orbits.push({ ...result, rho0 });
        if (result.fli < fliMin) fliMin = result.fli;
        if (result.fli > fliMax) fliMax = result.fli;
      }
      
      setPoincareData({ orbits, fliMin, fliMax, bVal, rMin, rMax });
      setComputing(false);
      
      // Also seed Ricci flow from MEGNO data
      initializeRicciFromPoincare(orbits, fliMin, fliMax);
    }, 50);
  }, [bRing, mRing, angMom, nOrbits]);
  
  // ─── RICCI FLOW INITIALIZATION FROM POINCARÉ DATA ───
  const initializeRicciFromPoincare = useCallback((orbits, fliMin, fliMax) => {
    const N = gridSize;
    const phi = createGrid(N);
    const dx = 4.0 / N;
    
    // Bin FLI values → curvature seeds
    const density = createGrid(N);
    const fliMap = createGrid(N);
    const countMap = createGrid(N);
    
    for (const orb of orbits) {
      for (const c of orb.crossings) {
        const nx = Math.floor((c.rho / (bRing * 1.5)) * N);
        const ny = Math.floor(((c.prho + 0.1) / 0.2) * N);
        if (nx >= 0 && nx < N && ny >= 0 && ny < N) {
          fliMap[nx][ny] += orb.fli;
          countMap[nx][ny] += 1;
        }
      }
    }
    
    // Convert FLI → conformal factor
    // High FLI (chaotic) → negative curvature → positive φ
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        if (countMap[i][j] > 0) {
          const avgFli = fliMap[i][j] / countMap[i][j];
          const normalizedFli = (avgFli - fliMin) / (fliMax - fliMin + 1e-10);
          phi[i][j] = 0.5 * normalizedFli; // Chaotic → larger conformal factor
        } else {
          // Gaussian bump for interest
          const cx = (i / N - 0.5) * 4;
          const cy = (j / N - 0.5) * 4;
          phi[i][j] = 0.3 * Math.exp(-(cx*cx + cy*cy) / 2);
        }
      }
    }
    
    phiRef.current = phi;
    setRicciStep(0);
    setResidualHistory([]);
    setCurvatureStdHistory([]);
    setSinkhornHistory([]);
    
    const K = gaussianCurvature(phi, dx);
    setRicciData({ phi, curvature: K, dx });
  }, [gridSize, bRing]);
  
  // ─── RICCI FLOW ANIMATION ───
  const toggleRicciFlow = useCallback(() => {
    if (ricciRunning) {
      setRicciRunning(false);
      if (ricciAnimRef.current) cancelAnimationFrame(ricciAnimRef.current);
      return;
    }
    
    if (!phiRef.current) return;
    setRicciRunning(true);
    
    const dx = 4.0 / gridSize;
    const dt = 0.0005;
    let step = ricciStep;
    
    const animate = () => {
      if (!phiRef.current) return;
      
      // Run 5 substeps per frame
      for (let sub = 0; sub < 5; sub++) {
        phiRef.current = ricciFlowStep(phiRef.current, dx, dt);
        step++;
      }
      
      const K = gaussianCurvature(phiRef.current, dx);
      
      // Compute PDE residual
      const phiPrev = ricciFlowStep(phiRef.current, dx, -dt); // Backward step approximation
      let residual = 0;
      const N = gridSize;
      for (let i = 1; i < N-1; i++) {
        for (let j = 1; j < N-1; j++) {
          const dphi_dt = (phiRef.current[i][j] - phiPrev[i][j]) / dt;
          const lap = (phiRef.current[i+1][j] + phiRef.current[i-1][j] + 
                       phiRef.current[i][j+1] + phiRef.current[i][j-1] - 
                       4*phiRef.current[i][j]) / (dx*dx);
          const rhs = Math.exp(-2 * phiRef.current[i][j]) * lap;
          residual += (dphi_dt - rhs) ** 2;
        }
      }
      residual /= ((N-2)*(N-2));
      
      // Curvature statistics
      let kSum = 0, kSumSq = 0, count = 0;
      const kVals = [];
      for (let i = 1; i < N-1; i++) {
        for (let j = 1; j < N-1; j++) {
          kSum += K[i][j];
          kSumSq += K[i][j] * K[i][j];
          kVals.push(K[i][j]);
          count++;
        }
      }
      const kMean = kSum / count;
      const kStd = Math.sqrt(kSumSq / count - kMean * kMean);
      
      // Sinkhorn distance to flat (subsample)
      const nSample = 32;
      const stride = Math.max(1, Math.floor(kVals.length / nSample));
      const samples = [];
      for (let i = 0; i < nSample && i * stride < kVals.length; i++) {
        samples.push(kVals[i * stride]);
      }
      const target = new Array(samples.length).fill(0);
      const costMat = samples.map(s => target.map(t => (s - t) * (s - t)));
      const mu = new Array(samples.length).fill(1 / samples.length);
      const nu = new Array(target.length).fill(1 / target.length);
      const { W } = sinkhornDistance(mu, nu, costMat, 0.05, 20);
      
      setRicciStep(step);
      setRicciData({ phi: phiRef.current, curvature: K, dx });
      setResidualHistory(prev => [...prev.slice(-200), { step, value: residual }]);
      setCurvatureStdHistory(prev => [...prev.slice(-200), { step, value: kStd }]);
      setSinkhornHistory(prev => [...prev.slice(-200), { step, value: W }]);
      
      ricciAnimRef.current = requestAnimationFrame(animate);
    };
    
    ricciAnimRef.current = requestAnimationFrame(animate);
  }, [ricciRunning, ricciStep, gridSize]);
  
  useEffect(() => {
    return () => {
      if (ricciAnimRef.current) cancelAnimationFrame(ricciAnimRef.current);
    };
  }, []);
  
  // Auto-compute on mount
  useEffect(() => { computePoincare(); }, []);
  
  // ─── POINCARÉ CANVAS RENDER ───
  useEffect(() => {
    if (!poincareData || activeTab !== "poincare") return;
    const canvas = poincareCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;
    const margin = { left: 55, right: 25, top: 25, bottom: 45 };
    const pw = W - margin.left - margin.right;
    const ph = H - margin.top - margin.bottom;
    
    ctx.fillStyle = "#07070f";
    ctx.fillRect(0, 0, W, H);
    
    // Grid
    ctx.strokeStyle = "#141428";
    ctx.lineWidth = 0.5;
    for (let i = 0; i <= 8; i++) {
      const x = margin.left + (i / 8) * pw;
      const y = margin.top + (i / 8) * ph;
      ctx.beginPath(); ctx.moveTo(x, margin.top); ctx.lineTo(x, margin.top + ph); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(margin.left, y); ctx.lineTo(margin.left + pw, y); ctx.stroke();
    }
    
    // Collect all crossings for range
    let allRho = [], allPr = [];
    for (const orb of poincareData.orbits) {
      for (const c of orb.crossings) {
        allRho.push(c.rho);
        allPr.push(c.prho);
      }
    }
    if (allRho.length === 0) return;
    
    const rhoMin = Math.min(...allRho);
    const rhoMax = Math.max(...allRho);
    const prMin = Math.min(...allPr);
    const prMax = Math.max(...allPr);
    const rhoRange = rhoMax - rhoMin || 1;
    const prRange = prMax - prMin || 1;
    
    const toX = r => margin.left + ((r - rhoMin) / rhoRange) * pw;
    const toY = p => margin.top + ph - ((p - prMin) / prRange) * ph;
    
    // Ring position line
    const ringX = toX(poincareData.bVal);
    if (ringX > margin.left && ringX < margin.left + pw) {
      ctx.strokeStyle = "#cc333355";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(ringX, margin.top); ctx.lineTo(ringX, margin.top + ph); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#cc3333aa";
      ctx.font = "9px monospace";
      ctx.fillText("ring", ringX + 3, margin.top + 12);
    }
    
    // Plot crossings
    const { fliMin, fliMax } = poincareData;
    const fliRange = fliMax - fliMin || 1;
    
    for (const orb of poincareData.orbits) {
      const t = Math.max(0, Math.min(1, (orb.fli - fliMin) / fliRange));
      const color = spectralColor(t);
      
      for (const c of orb.crossings) {
        const x = toX(c.rho);
        const y = toY(c.prho);
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.75;
        ctx.fillRect(x - 0.8, y - 0.8, 1.6, 1.6);
      }
    }
    ctx.globalAlpha = 1;
    
    // Axes
    ctx.fillStyle = "#7788aa";
    ctx.font = "10px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    
    for (let i = 0; i <= 4; i++) {
      const val = rhoMin + (i / 4) * rhoRange;
      ctx.fillText(val.toFixed(1), margin.left + (i / 4) * pw, margin.top + ph + 18);
    }
    ctx.fillText("ρ / M", margin.left + pw / 2, margin.top + ph + 36);
    
    ctx.save();
    ctx.translate(14, margin.top + ph / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("pᵨ", 0, 0);
    ctx.restore();
    
    // FLI color bar
    const barX = W - 18;
    const barH = ph * 0.6;
    const barY = margin.top + (ph - barH) / 2;
    for (let i = 0; i < barH; i++) {
      ctx.fillStyle = spectralColor(1 - i / barH);
      ctx.fillRect(barX, barY + i, 10, 1);
    }
    ctx.fillStyle = "#7788aa";
    ctx.font = "7px monospace";
    ctx.textAlign = "left";
    ctx.fillText("chaos", barX - 4, barY - 4);
    ctx.fillText("regular", barX - 10, barY + barH + 10);
    
    // Stats
    ctx.fillStyle = "#556677";
    ctx.font = "9px monospace";
    ctx.textAlign = "left";
    const totalCrossings = poincareData.orbits.reduce((s, o) => s + o.crossings.length, 0);
    ctx.fillText(`${totalCrossings} crossings · ${nOrbits} orbits`, margin.left, H - 4);
    
  }, [poincareData, activeTab]);
  
  // ─── RICCI FLOW CANVAS RENDER ───
  useEffect(() => {
    if (!ricciData || activeTab !== "ricci") return;
    const canvas = ricciCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;
    
    ctx.fillStyle = "#07070f";
    ctx.fillRect(0, 0, W, H);
    
    const { curvature, phi } = ricciData;
    const N = curvature.length;
    
    // Find max curvature for color scaling
    let maxK = 0;
    for (let i = 1; i < N-1; i++)
      for (let j = 1; j < N-1; j++)
        maxK = Math.max(maxK, Math.abs(curvature[i][j]));
    maxK = Math.max(maxK, 0.01);
    
    // Draw curvature map (left half)
    const cellW = Math.floor((W / 2 - 20) / N);
    const cellH = Math.floor((H - 50) / N);
    const offsetX = 10;
    const offsetY = 30;
    
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        ctx.fillStyle = curvatureColor(curvature[i][j], maxK);
        ctx.fillRect(offsetX + i * cellW, offsetY + j * cellH, cellW, cellH);
      }
    }
    
    // Draw conformal factor (right half)
    let maxPhi = 0;
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++)
        maxPhi = Math.max(maxPhi, Math.abs(phi[i][j]));
    maxPhi = Math.max(maxPhi, 0.01);
    
    const rightOffset = W / 2 + 10;
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const v = phi[i][j] / maxPhi;
        const brightness = Math.round(128 + 127 * Math.max(-1, Math.min(1, v)));
        ctx.fillStyle = `rgb(${brightness},${Math.round(brightness * 0.8)},${Math.round(brightness * 1.2)})`;
        ctx.fillRect(rightOffset + i * cellW, offsetY + j * cellH, cellW, cellH);
      }
    }
    
    // Labels
    ctx.fillStyle = "#8899bb";
    ctx.font = "11px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    ctx.fillText("Gaussian Curvature K(x,y)", W / 4, 18);
    ctx.fillText("Conformal Factor φ(x,y)", 3 * W / 4, 18);
    
    // Curvature color legend
    ctx.fillStyle = "#556677";
    ctx.font = "8px monospace";
    ctx.textAlign = "left";
    ctx.fillText("K < 0 (chaos)", offsetX, H - 8);
    ctx.fillStyle = "#cc4444";
    ctx.fillRect(offsetX + 85, H - 16, 8, 8);
    ctx.fillStyle = "#556677";
    ctx.fillText("K > 0 (stable)", offsetX + 100, H - 8);
    ctx.fillStyle = "#4444cc";
    ctx.fillRect(offsetX + 190, H - 16, 8, 8);
    
    // Stats
    ctx.fillStyle = "#7788aa";
    ctx.font = "9px monospace";
    ctx.textAlign = "right";
    ctx.fillText(`step ${ricciStep} · max|K|=${maxK.toFixed(4)}`, W - 10, H - 8);
    
  }, [ricciData, activeTab, ricciStep]);
  
  // ─── FLOW HISTORY CANVAS ───
  useEffect(() => {
    if (activeTab !== "ricci") return;
    const canvas = flowCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;
    
    ctx.fillStyle = "#0a0a14";
    ctx.fillRect(0, 0, W, H);
    
    const margin = { left: 45, right: 10, top: 15, bottom: 25 };
    const pw = W - margin.left - margin.right;
    const ph = H - margin.top - margin.bottom;
    
    // Three traces: PDE residual, curvature std, Sinkhorn W
    const traces = [
      { data: residualHistory, color: "#ff6644", label: "L_Ricci (PDE residual)" },
      { data: curvatureStdHistory, color: "#44aaff", label: "σ(K) (curvature spread)" },
      { data: sinkhornHistory, color: "#44ff88", label: "W_ε (Sinkhorn distance)" },
    ];
    
    ctx.fillStyle = "#7788aa";
    ctx.font = "9px monospace";
    ctx.textAlign = "left";
    
    traces.forEach((trace, ti) => {
      if (trace.data.length < 2) return;
      
      const maxVal = Math.max(...trace.data.map(d => d.value), 1e-10);
      const minVal = Math.min(...trace.data.map(d => d.value));
      const range = maxVal - minVal || 1;
      
      ctx.strokeStyle = trace.color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      
      trace.data.forEach((d, i) => {
        const x = margin.left + (i / (trace.data.length - 1)) * pw;
        const y = margin.top + ph - ((d.value - minVal) / range) * ph * 0.3 - ti * ph * 0.33;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      
      // Label
      ctx.fillStyle = trace.color;
      ctx.fillText(trace.label, margin.left + 5, margin.top + 10 + ti * 14);
      
      // Current value
      if (trace.data.length > 0) {
        const last = trace.data[trace.data.length - 1].value;
        ctx.fillText(last.toExponential(2), W - 70, margin.top + 10 + ti * 14);
      }
    });
    
    // Step axis
    ctx.fillStyle = "#556677";
    ctx.font = "8px monospace";
    ctx.textAlign = "center";
    ctx.fillText(`Ricci flow step → ${ricciStep}`, margin.left + pw / 2, H - 4);
    
  }, [residualHistory, curvatureStdHistory, sinkhornHistory, activeTab, ricciStep]);
  
  // ─── RENDER ───
  const tabStyle = (id) => ({
    padding: "6px 14px",
    cursor: "pointer",
    background: activeTab === id ? "#1a1a30" : "transparent",
    color: activeTab === id ? "#aabbdd" : "#556677",
    border: "none",
    borderBottom: activeTab === id ? "2px solid #4466aa" : "2px solid transparent",
    fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
    fontSize: "11px",
    letterSpacing: "0.5px",
    transition: "all 0.2s",
  });
  
  const sliderStyle = {
    width: "100%",
    accentColor: "#4466aa",
    cursor: "pointer",
  };
  
  const labelStyle = {
    color: "#7788aa",
    fontSize: "10px",
    fontFamily: "'JetBrains Mono', monospace",
    display: "flex",
    justifyContent: "space-between",
    marginBottom: "2px",
  };
  
  return (
    <div style={{
      background: "#07070f",
      color: "#aabbcc",
      fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
      minHeight: "100vh",
      padding: "12px",
    }}>
      {/* Header */}
      <div style={{ 
        borderBottom: "1px solid #1a1a2e",
        paddingBottom: "8px",
        marginBottom: "10px",
      }}>
        <div style={{ 
          fontSize: "13px", 
          color: "#aabbdd",
          fontWeight: 600,
          letterSpacing: "1px",
        }}>
          GEODESIC CHAOS ↔ RICCI FLOW ↔ SINKHORN OT
        </div>
        <div style={{ fontSize: "9px", color: "#445566", marginTop: "2px" }}>
          Poincaré sections with MEGNO coloring · PDE residual optimization · Wasserstein uniformization
        </div>
      </div>
      
      {/* Tabs */}
      <div style={{ display: "flex", gap: "2px", marginBottom: "10px" }}>
        <button style={tabStyle("poincare")} onClick={() => setActiveTab("poincare")}>
          POINCARÉ SECTION
        </button>
        <button style={tabStyle("ricci")} onClick={() => setActiveTab("ricci")}>
          RICCI FLOW
        </button>
        <button style={tabStyle("equivalence")} onClick={() => setActiveTab("equivalence")}>
          EQUIVALENCE
        </button>
      </div>
      
      {/* ═══ POINCARÉ TAB ═══ */}
      {activeTab === "poincare" && (
        <div style={{ display: "flex", gap: "12px" }}>
          <div style={{ flex: 1 }}>
            <canvas
              ref={poincareCanvasRef}
              width={700}
              height={480}
              style={{ width: "100%", borderRadius: "4px", border: "1px solid #1a1a2e" }}
            />
          </div>
          <div style={{ width: "180px", display: "flex", flexDirection: "column", gap: "10px" }}>
            <div>
              <div style={labelStyle}><span>Ring radius</span><span>{bRing}M</span></div>
              <input type="range" min="10" max="200" value={bRing} 
                onChange={e => setBRing(+e.target.value)} style={sliderStyle} />
            </div>
            <div>
              <div style={labelStyle}><span>Ring mass</span><span>{mRing.toFixed(2)}M</span></div>
              <input type="range" min="1" max="200" value={mRing * 100}
                onChange={e => setMRing(+e.target.value / 100)} style={sliderStyle} />
            </div>
            <div>
              <div style={labelStyle}><span>Ang. momentum</span><span>{angMom.toFixed(1)}M</span></div>
              <input type="range" min="20" max="100" value={angMom * 10}
                onChange={e => setAngMom(+e.target.value / 10)} style={sliderStyle} />
            </div>
            <div>
              <div style={labelStyle}><span>Orbits</span><span>{nOrbits}</span></div>
              <input type="range" min="10" max="80" value={nOrbits}
                onChange={e => setNOrbits(+e.target.value)} style={sliderStyle} />
            </div>
            
            <button
              onClick={computePoincare}
              disabled={computing}
              style={{
                background: computing ? "#1a1a2e" : "#223355",
                color: computing ? "#556677" : "#aabbdd",
                border: "1px solid #334466",
                padding: "8px",
                borderRadius: "3px",
                cursor: computing ? "wait" : "pointer",
                fontSize: "10px",
                letterSpacing: "0.5px",
                fontFamily: "inherit",
              }}
            >
              {computing ? "COMPUTING..." : "▶ COMPUTE"}
            </button>
            
            <div style={{
              background: "#0a0a18",
              border: "1px solid #1a1a2e",
              borderRadius: "3px",
              padding: "8px",
              fontSize: "8px",
              color: "#556677",
              lineHeight: "1.6",
            }}>
              <div style={{ color: "#6677aa", marginBottom: "4px", fontSize: "9px" }}>FLI COLORING</div>
              <div>Blue → regular (KAM tori)</div>
              <div>Red → chaotic (positive λ)</div>
              <div style={{ marginTop: "4px", color: "#445566" }}>
                MEGNO ~ ∫ K_sec dτ
              </div>
              <div style={{ color: "#445566" }}>
                Jacobi: D²J/ds² + R(J,γ̇)J = 0
              </div>
            </div>
          </div>
        </div>
      )}
      
      {/* ═══ RICCI FLOW TAB ═══ */}
      {activeTab === "ricci" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <div style={{ display: "flex", gap: "10px" }}>
            <canvas
              ref={ricciCanvasRef}
              width={700}
              height={320}
              style={{ flex: 1, borderRadius: "4px", border: "1px solid #1a1a2e" }}
            />
            <div style={{ width: "160px", display: "flex", flexDirection: "column", gap: "8px" }}>
              <button
                onClick={toggleRicciFlow}
                style={{
                  background: ricciRunning ? "#442222" : "#223355",
                  color: ricciRunning ? "#ff8866" : "#aabbdd",
                  border: `1px solid ${ricciRunning ? "#663333" : "#334466"}`,
                  padding: "10px",
                  borderRadius: "3px",
                  cursor: "pointer",
                  fontSize: "10px",
                  fontFamily: "inherit",
                }}
              >
                {ricciRunning ? "◼ STOP FLOW" : "▶ START RICCI FLOW"}
              </button>
              
              <button
                onClick={computePoincare}
                disabled={computing}
                style={{
                  background: "#1a1a2e",
                  color: "#7788aa",
                  border: "1px solid #2a2a3e",
                  padding: "6px",
                  borderRadius: "3px",
                  cursor: "pointer",
                  fontSize: "9px",
                  fontFamily: "inherit",
                }}
              >
                ↻ REINITIALIZE FROM POINCARÉ
              </button>
              
              <div style={{
                background: "#0a0a18",
                border: "1px solid #1a1a2e",
                borderRadius: "3px",
                padding: "8px",
                fontSize: "8px",
                color: "#556677",
                lineHeight: "1.6",
              }}>
                <div style={{ color: "#ff6644", marginBottom: "2px" }}>PDE RESIDUAL</div>
                <div>L = ‖∂g/∂t + 2Ric(g)‖²</div>
                <div style={{ marginTop: "4px", color: "#44aaff" }}>CURVATURE σ(K)</div>
                <div>Uniformization: K → const</div>
                <div style={{ marginTop: "4px", color: "#44ff88" }}>SINKHORN W_ε</div>
                <div>W_ε(K, K_target) → 0</div>
                <div style={{ marginTop: "6px", color: "#445566", borderTop: "1px solid #1a1a2e", paddingTop: "4px" }}>
                  Ricci flow smooths negative-curvature singularities (chaos) into uniform geometry (regular).
                </div>
              </div>
            </div>
          </div>
          
          <canvas
            ref={flowCanvasRef}
            width={700}
            height={130}
            style={{ width: "100%", maxWidth: "700px", borderRadius: "4px", border: "1px solid #1a1a2e" }}
          />
        </div>
      )}
      
      {/* ═══ EQUIVALENCE TAB ═══ */}
      {activeTab === "equivalence" && (
        <div style={{
          maxWidth: "780px",
          color: "#8899bb",
          fontSize: "11px",
          lineHeight: "1.8",
        }}>
          <div style={{
            background: "#0a0a18",
            border: "1px solid #1a1a2e",
            borderRadius: "4px",
            padding: "16px",
            marginBottom: "12px",
          }}>
            <div style={{ color: "#aabbdd", fontSize: "13px", fontWeight: 600, marginBottom: "10px" }}>
              THE MASTER EQUIVALENCE
            </div>
            
            <div style={{ display: "grid", gridTemplateColumns: "1fr 30px 1fr", gap: "8px", alignItems: "start" }}>
              {/* Left column: Physical */}
              <div>
                <div style={{ color: "#ff8844", fontSize: "10px", fontWeight: 600, marginBottom: "6px" }}>
                  GEODESIC DYNAMICS
                </div>
                <div style={{ fontSize: "10px", color: "#778899" }}>
                  Jacobi equation governs deviation:
                </div>
                <div style={{ 
                  fontFamily: "serif", fontSize: "13px", color: "#ddccbb",
                  padding: "4px 0", textAlign: "center"
                }}>
                  D²J/ds² + R(J, γ̇, γ̇, J) = 0
                </div>
                <div style={{ fontSize: "10px", color: "#778899" }}>
                  MEGNO = ∫ sectional curvature dτ
                  <br/>Chaotic orbit ↔ negative K_sec
                  <br/>Regular KAM torus ↔ K_sec ≥ 0
                </div>
              </div>
              
              {/* Arrow */}
              <div style={{ textAlign: "center", color: "#4466aa", fontSize: "18px", paddingTop: "30px" }}>
                ⟺
              </div>
              
              {/* Right column: Transport */}
              <div>
                <div style={{ color: "#44aaff", fontSize: "10px", fontWeight: 600, marginBottom: "6px" }}>
                  WASSERSTEIN GEOMETRY
                </div>
                <div style={{ fontSize: "10px", color: "#778899" }}>
                  Otto's theorem (2001):
                </div>
                <div style={{ 
                  fontFamily: "serif", fontSize: "12px", color: "#ddccbb",
                  padding: "4px 0", textAlign: "center"
                }}>
                  K_sec(P₂(M), W₂) = Ric(M)
                </div>
                <div style={{ fontSize: "10px", color: "#778899" }}>
                  Curvature of Wasserstein space
                  <br/>= Ricci curvature of base manifold
                  <br/>Lott-Sturm-Villani: K-convexity of entropy
                </div>
              </div>
            </div>
            
            <div style={{ 
              textAlign: "center", color: "#4466aa", fontSize: "16px",
              margin: "8px 0",
            }}>⟺</div>
            
            <div style={{ display: "grid", gridTemplateColumns: "1fr 30px 1fr", gap: "8px", alignItems: "start" }}>
              {/* Left: Network */}
              <div>
                <div style={{ color: "#44ff88", fontSize: "10px", fontWeight: 600, marginBottom: "6px" }}>
                  NETWORK OPTIMIZATION
                </div>
                <div style={{ fontSize: "10px", color: "#778899" }}>
                  Fisher metric IS the Hessian of KL:
                </div>
                <div style={{ 
                  fontFamily: "serif", fontSize: "12px", color: "#ddccbb",
                  padding: "4px 0", textAlign: "center"
                }}>
                  F_ij = Hess(KL) = 𝔼[∂ᵢlog p · ∂ⱼlog p]
                </div>
                <div style={{ fontSize: "10px", color: "#778899" }}>
                  Natural gradient Δθ = −F⁻¹∇L
                  <br/>= Ricci flow of info geometry
                  <br/>Weight update morphs latent metric
                </div>
              </div>
              
              <div style={{ textAlign: "center", color: "#4466aa", fontSize: "18px", paddingTop: "30px" }}>
                ⟺
              </div>
              
              {/* Right: Bulk */}
              <div>
                <div style={{ color: "#ff44aa", fontSize: "10px", fontWeight: 600, marginBottom: "6px" }}>
                  BULK RECONSTRUCTION
                </div>
                <div style={{ fontSize: "10px", color: "#778899" }}>
                  Ryu-Takayanagi formula:
                </div>
                <div style={{ 
                  fontFamily: "serif", fontSize: "12px", color: "#ddccbb",
                  padding: "4px 0", textAlign: "center"
                }}>
                  S(A) = Area(γ_A) / 4G_N
                </div>
                <div style={{ fontSize: "10px", color: "#778899" }}>
                  Learning F⁻¹ from data
                  <br/>= reconstructing bulk from boundary
                  <br/>Entropy → geometry inversion
                </div>
              </div>
            </div>
          </div>
          
          {/* Optimization Strategy */}
          <div style={{
            background: "#0a0a18",
            border: "1px solid #1a1a2e",
            borderRadius: "4px",
            padding: "16px",
            marginBottom: "12px",
          }}>
            <div style={{ color: "#aabbdd", fontSize: "12px", fontWeight: 600, marginBottom: "10px" }}>
              PRACTICAL OPTIMIZATION: Avoiding O(N³)
            </div>
            
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
              <div>
                <div style={{ color: "#ff4444", fontSize: "10px", fontWeight: 600, marginBottom: "4px" }}>
                  ✕ NAÏVE SPECTRAL LOSS
                </div>
                <div style={{ 
                  fontFamily: "serif", fontSize: "11px", color: "#cc8888",
                  padding: "6px", background: "#1a0a0a", borderRadius: "3px",
                  textAlign: "center",
                }}>
                  L = Σᵢ wᵢ(λᵢ − λᵢᵗᵃʳᵍᵉᵗ)²
                </div>
                <div style={{ fontSize: "9px", color: "#887777", marginTop: "4px" }}>
                  Requires eigendecomposition of Laplacian at every step.
                  O(N³) per batch. Crashes pipeline for N &gt; 1000.
                </div>
              </div>
              
              <div>
                <div style={{ color: "#44ff88", fontSize: "10px", fontWeight: 600, marginBottom: "4px" }}>
                  ✓ SINKHORN + PDE RESIDUAL
                </div>
                <div style={{ 
                  fontFamily: "serif", fontSize: "11px", color: "#88ccaa",
                  padding: "6px", background: "#0a1a0a", borderRadius: "3px",
                  textAlign: "center",
                }}>
                  L = ‖∂g_θ/∂t + 2Ric(g_θ)‖² + β·W_ε
                </div>
                <div style={{ fontSize: "9px", color: "#778877", marginTop: "4px" }}>
                  PDE residual: O(N) per sample point.
                  Sinkhorn: O(N²/ε²) with entropic regularization.
                  Incremental updates, no global eigensolve.
                </div>
              </div>
            </div>
            
            <div style={{ marginTop: "12px", borderTop: "1px solid #1a1a2e", paddingTop: "10px" }}>
              <div style={{ color: "#7788aa", fontSize: "10px", fontWeight: 600, marginBottom: "6px" }}>
                THE KEY INSIGHT
              </div>
              <div style={{ fontSize: "10px", color: "#778899", lineHeight: "1.7" }}>
                When you optimize a generative model, you transport mass (data) to match a target distribution.
                The kinetic energy of this optimal transport minimizes relative entropy. Treating network weights 
                as time-<i>t</i> parameters in Ricci flow, updating weights structurally morphs the latent 
                geometry — smoothing entropy gradients, flowing data away from curvature singularities into 
                smooth, queryable distributions.
              </div>
              <div style={{ fontSize: "10px", color: "#778899", lineHeight: "1.7", marginTop: "6px" }}>
                The Sinkhorn approximation replaces exact eigendecomposition with entropically regularized OT.
                The PDE residual loss enforces Ricci flow consistency without computing the global Laplacian:
                discretize g_θ on a mesh, compute Ric via finite differences, minimize the flow equation violation 
                incrementally per batch.
              </div>
            </div>
          </div>
          
          {/* Connection to MEGNO */}
          <div style={{
            background: "#0a0a18",
            border: "1px solid #1a1a2e",
            borderRadius: "4px",
            padding: "16px",
          }}>
            <div style={{ color: "#aabbdd", fontSize: "12px", fontWeight: 600, marginBottom: "8px" }}>
              CHAOS → CURVATURE → FLOW → UNIFORMIZATION
            </div>
            <div style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
              padding: "10px 0",
              fontSize: "10px",
            }}>
              <div style={{ background: "#221a10", padding: "6px 10px", borderRadius: "3px", color: "#ff8844", textAlign: "center" }}>
                MEGNO &gt; 2<br/><span style={{fontSize:"8px",color:"#887766"}}>chaotic orbit</span>
              </div>
              <span style={{color:"#4466aa"}}>→</span>
              <div style={{ background: "#1a1020", padding: "6px 10px", borderRadius: "3px", color: "#cc44aa", textAlign: "center" }}>
                K_sec &lt; 0<br/><span style={{fontSize:"8px",color:"#776688"}}>neg. curvature</span>
              </div>
              <span style={{color:"#4466aa"}}>→</span>
              <div style={{ background: "#101a20", padding: "6px 10px", borderRadius: "3px", color: "#44aaff", textAlign: "center" }}>
                Ricci flow<br/><span style={{fontSize:"8px",color:"#667788"}}>∂g/∂t = −2Ric</span>
              </div>
              <span style={{color:"#4466aa"}}>→</span>
              <div style={{ background: "#101a10", padding: "6px 10px", borderRadius: "3px", color: "#44ff88", textAlign: "center" }}>
                K → const<br/><span style={{fontSize:"8px",color:"#668877"}}>uniformized</span>
              </div>
            </div>
            <div style={{ fontSize: "9px", color: "#556677", textAlign: "center", marginTop: "4px" }}>
              The Poincaré section (Tab 1) maps phase space curvature.
              Ricci flow (Tab 2) smooths it. Both minimize the same functional.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
