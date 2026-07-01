# GEODESIC VISUALIZER — Claude Code Handoff

## Hamiltonian Chaos × Fractal Topology × Quantum Localization

---

## 1. Project Overview

### What Exists

Two files in `C:\Users\John\Downloads\MCP_Folder\Geodesics_files\`:

| File | Size | Description |
|---|---|---|
| `ricci_geodesic_viz.jsx` | 45 KB | React component. Three tabs: Poincaré section (FLI-colored), Ricci flow (live animated PDE), Equivalence diagram. Canvas-rendered. |
| `ricci_geodesic_engine.py` | 42 KB | Python engine. Four classes: `WeylMetric` (Schwarzschild + Bach-Weyl ring), `GeodesicIntegrator` + `MEGNOComputer` (RK4 + two-particle MEGNO), `SinkhornOT` (entropic OT), `RicciFlowOptimizer` (conformal gauge PDE). Unified via `UnifiedChaosGeometry`. |

The existing viz is a proof-of-concept for one specific system: geodesic chaos around a Schwarzschild black hole perturbed by a Bach-Weyl ring. It works and the physics is validated (MEGNO ≈ 473 near the ring, ≈ 1.4 for regular orbits).

### What We're Building

A **modular mathematical visualization platform** that renders the intersection of Hamiltonian chaos, fractal topology, and quantum localization. Each mathematical system is a self-contained module that plugs into a shared rendering/export pipeline. The unifying theme is the **order-to-chaos transition** — every module visualizes a different face of the same phenomenon.

### The Physical Thread

These aren't random mathematical curiosities placed side by side. They are connected:

```
Hénon Map (area-preserving chaos)
    ↓ continuous limit
Standard Map / Kicked Rotor (Chirikov)
    ↓ quantum version
Dynamical Localization (quantum suppression of diffusion)
    ↔ mathematically equivalent to
Anderson Localization in 1D disordered lattice
    ↓ 2D lattice + magnetic field
Harper Equation: ψ_{n+1} + ψ_{n-1} + 2λ cos(2πnα) ψ_n = E ψ_n
    ↓ spectrum as function of α
Hofstadter's Butterfly (fractal energy spectrum)
    ↓ topological invariants of spectral gaps
Chern Numbers → Quantized Hall Conductance (QHE)
    ↓ Berry curvature = effective Ricci curvature of Brillouin zone
Geodesic flow on curved manifold (our existing engine)
```

The Mandelbrot/Julia sets enter as the **canonical fractal reference** — self-similarity in the complex plane, the same self-similarity that generates the butterfly's fractal structure and the Hénon attractor's fine layering.

---

## 2. Architecture

### Design Principles

1. **Each mathematical system is a module.** One directory, one compute file, one renderer, one config schema. Adding a new system means adding a new directory — zero changes to the shell.

2. **Compute and render are separated.** Heavy math runs in Web Workers (JS) or Python backends. The React layer only receives point data / pixel buffers and draws them.

3. **Shared rendering primitives.** All modules draw to a common `<canvas>` abstraction with consistent coordinate transforms, color maps, and overlays.

4. **Frame export is first-class.** Every view can export frames at arbitrary resolution and aspect ratio. Film formats (16:9, 2.39:1 anamorphic, 4:3 academy, 1:1 square, 9:16 vertical) are presets. Frame sequences export as numbered PNGs for ffmpeg composition.

5. **Parameter space is navigable.** Every module exposes its parameters as typed sliders/inputs. Parameter sweeps (animate one parameter over N frames) are built into the export pipeline.

### Directory Structure

```
Geodesics_files/
├── HANDOFF.md                          ← this file
├── package.json                        ← React + dependencies
├── src/
│   ├── App.jsx                         ← shell: sidebar nav, module loader, export controls
│   ├── core/
│   │   ├── CanvasRenderer.js           ← shared canvas abstraction (2D context wrapper)
│   │   ├── ColorMaps.js                ← spectral, diverging, cyclic, curvature palettes
│   │   ├── CoordinateSystem.js         ← margin/padding/axis drawing, zoom/pan state
│   │   ├── FrameExporter.js            ← resolution presets, PNG sequence export, parameter sweep
│   │   ├── TransferMatrix.js           ← 2×2 complex matrix product chain (shared: Hofstadter + thin film)
│   │   ├── CIEColorMatch.js            ← CIE 1931 observer data + XYZ→sRGB conversion
│   │   ├── WorkerPool.js               ← Web Worker lifecycle management
│   │   └── ParameterPanel.js           ← generic slider/input/preset component
│   ├── modules/
│   │   ├── geodesic/                   ← EXISTING: Schwarzschild + ring Poincaré sections
│   │   │   ├── GeodesicCompute.js      ← Web Worker: RK4 integrator, MEGNO, FLI
│   │   │   ├── GeodesicRenderer.jsx    ← Canvas: Poincaré section, orbit traces
│   │   │   ├── RicciFlow.js            ← Web Worker: conformal Ricci flow PDE
│   │   │   ├── RicciRenderer.jsx       ← Canvas: curvature heatmap + convergence traces
│   │   │   ├── SinkhornOT.js           ← Web Worker: Sinkhorn distance computation
│   │   │   └── config.js               ← parameter schema, defaults, presets
│   │   ├── henon/                       ← NEW: Hénon map + Standard map
│   │   │   ├── HenonCompute.js         ← Web Worker: iterate map, compute Lyapunov
│   │   │   ├── HenonRenderer.jsx       ← Canvas: attractor + parameter-space coloring
│   │   │   └── config.js
│   │   ├── hofstadter/                  ← NEW: Hofstadter butterfly
│   │   │   ├── HarperCompute.js        ← Web Worker: Harper equation eigenvalues
│   │   │   ├── ButterflyRenderer.jsx   ← Canvas: energy spectrum fractal
│   │   │   └── config.js
│   │   ├── mandelbrot/                  ← NEW: Mandelbrot + Julia sets
│   │   │   ├── FractalCompute.js       ← Web Worker: escape-time iteration
│   │   │   ├── FractalRenderer.jsx     ← Canvas: pixel buffer blit with zoom
│   │   │   └── config.js
│   │   ├── kickedrotor/                 ← NEW: Chirikov standard map / quantum kicked rotor
│   │   │   ├── KickedRotorCompute.js   ← Web Worker: classical + quantum propagation
│   │   │   ├── KickedRotorRenderer.jsx ← Canvas: phase space + Husimi distribution
│   │   │   └── config.js
│   │   ├── hyperbolic/                  ← NEW: Poincaré disk geodesics (Anosov flow)
│   │   │   ├── HyperbolicCompute.js    ← Web Worker: geodesic flow on constant neg. curvature
│   │   │   ├── HyperbolicRenderer.jsx  ← Canvas: Poincaré disk model with geodesic traces
│   │   │   └── config.js
│   │   └── thinfilm/                    ← NEW: Quasiperiodic thin-film iridescence via Harper transfer matrix
│   │       ├── ThinFilmCompute.js      ← Web Worker: transfer matrix → R(λ,θ) → CIE XYZ → sRGB
│   │       ├── ThinFilmRenderer.jsx    ← Canvas: iridescent sphere projection + spectral overlay
│   │       ├── SpectrumRenderer.jsx    ← Canvas: R(λ) curve + butterfly gap overlay + color swatch
│   │       └── config.js
│   └── ui/
│       ├── Sidebar.jsx                 ← module selector, global settings
│       ├── ExportPanel.jsx             ← format presets, resolution, frame range, render queue
│       ├── OverlayHUD.jsx              ← FPS, computation time, parameter readout
│       └── PhysicsNarrative.jsx        ← expandable panel: the connections between modules
├── workers/
│   ├── geodesic.worker.js              ← importScripts → GeodesicCompute
│   ├── henon.worker.js
│   ├── hofstadter.worker.js
│   ├── fractal.worker.js
│   ├── kickedrotor.worker.js
│   ├── hyperbolic.worker.js
│   └── thinfilm.worker.js              ← importScripts → TransferMatrix + ThinFilmCompute
├── python/
│   ├── ricci_geodesic_engine.py        ← EXISTING: full GR engine (keep as reference / offline compute)
│   ├── harper_solver.py                ← large-matrix Harper eigenvalue solver (scipy.linalg.eigvalsh_tridiagonal)
│   └── export_server.py                ← optional: Flask/FastAPI for heavy offline renders
└── presets/
    ├── film_formats.json               ← resolution + aspect ratio definitions
    └── parameter_sweeps.json           ← named animation sequences
```

### Module Interface Contract

Every module exports three things:

```js
// modules/henon/index.js
export const config = {
  id: 'henon',
  name: 'Hénon Map',
  category: 'hamiltonian-chaos',       // for sidebar grouping
  description: 'Area-preserving quadratic map exhibiting strange attractors',
  parameters: [
    { key: 'a', label: 'a', type: 'float', min: 0, max: 2, default: 1.4, step: 0.001 },
    { key: 'b', label: 'b', type: 'float', min: 0, max: 1, default: 0.3, step: 0.001 },
    { key: 'iterations', label: 'Iterations', type: 'int', min: 1000, max: 500000, default: 50000 },
    { key: 'colorMode', label: 'Color', type: 'enum', options: ['lyapunov', 'density', 'orbit-age'] },
  ],
  presets: {
    'Classic attractor': { a: 1.4, b: 0.3 },
    'Conservative (area-preserving)': { a: 1.0, b: 1.0 },
    'Period-doubling onset': { a: 1.06, b: 0.3 },
  },
  physicsLink: 'Discrete Poincaré map of the Kicked Rotor. The strange attractor\'s fractal dimension is the same self-similarity class as Hofstadter\'s butterfly.',
};

export { default as Renderer } from './HenonRenderer.jsx';
export { default as Compute } from './HenonCompute.js';
```

The shell (`App.jsx`) dynamically loads whichever module is selected, passes parameters to the compute worker, and renders the result.

---

## 3. Mathematical Modules — Specifications

### 3.1 Geodesic Chaos (EXISTING — refactor)

**What exists:** Monolithic 45KB JSX with inline RK4, Sinkhorn, Ricci flow, and canvas rendering all in one component.

**Refactor plan:**
- Extract `integrateOrbit()`, `sinkhornDistance()`, `ricciFlowStep()`, `gaussianCurvature()` into separate Web Worker files
- Extract canvas rendering into `GeodesicRenderer.jsx` and `RicciRenderer.jsx`
- Extract color functions (`spectralColor`, `curvatureColor`) into `core/ColorMaps.js`
- Keep the three-tab structure (Poincaré, Ricci Flow, Equivalence) as sub-views within the geodesic module
- The Equivalence diagram becomes a shared component in `ui/PhysicsNarrative.jsx`

**Parameters:** Ring radius `b` (10–200M), Ring mass `m_ring` (0–2M), Angular momentum `L` (2–10M), Orbit count (10–80), Max steps (5000–50000)

**Compute:** RK4 geodesic integration with two-particle shadow orbit for FLI/MEGNO. O(maxSteps × nOrbits) per computation. Parallelizable across orbits.

### 3.2 Hénon Map (NEW)

**The mathematics:**

The Hénon map is a 2D discrete dynamical system:
```
x_{n+1} = 1 - a·x_n² + y_n
y_{n+1} = b·x_n
```

For `b = 1` it is area-preserving (Hamiltonian, a Poincaré section of a continuous flow). For `b < 1` it is dissipative and produces the classic strange attractor.

**Visualization modes:**

1. **Strange attractor** (dissipative, `b < 1`): Iterate from random initial conditions, plot (x, y) colored by orbit age or local Lyapunov exponent. The fractal microstructure should be visible on zoom.

2. **Parameter space** (like Mandelbrot for Hénon): For each (a, b) in a grid, iterate and classify: converges to fixed point, converges to cycle, chaotic, diverges. Color by classification → produces a fractal boundary in (a, b) space.

3. **Area-preserving phase portrait** (`b = 1`): Sweep initial conditions, plot orbits. KAM tori (regular) vs chaotic sea. This is visually identical to a Poincaré section — directly connects to the geodesic module.

4. **Lyapunov exponent field:** For each (a, b), compute the maximal Lyapunov exponent λ₁. Plot as heatmap. The chaos boundary is where λ₁ transitions from negative to positive.

**Parameters:** `a` (0–2), `b` (0–1), iterations (1K–500K), color mode (lyapunov / density / orbit-age / parameter-space), zoom center + scale.

**Compute:** Pure iteration — extremely fast. 500K iterations in <50ms in a Web Worker. Lyapunov exponent via QR decomposition of the tangent map Jacobian accumulated over N steps.

**Library needs:** None — the map is two lines of arithmetic. Lyapunov exponent computation is ~20 lines.

### 3.3 Hofstadter's Butterfly (NEW)

**The mathematics:**

The Harper equation (discrete Schrödinger on a lattice with magnetic field):
```
ψ_{n+1} + ψ_{n-1} + 2λ cos(2πnα + θ) ψ_n = E ψ_n
```

For a rational flux `α = p/q`, this is a `q × q` tridiagonal matrix eigenvalue problem. The butterfly is the plot of all eigenvalues E vs α for a dense set of rational α = p/q.

**Visualization modes:**

1. **Classic butterfly:** For each rational α = p/q (q up to ~200), diagonalize the q×q Harper matrix, plot all eigenvalues. Points colored by Chern number of the gap (topological invariant) or by density of states.

2. **Zoomed butterfly:** Self-similar fractal structure. Allow zoom into sub-regions to reveal recursive butterfly copies — the hallmark of the Cantor set spectrum.

3. **Wannier diagram overlay:** Color the gaps by their Chern number (integer topological invariant). This connects directly to the quantized Hall conductance σ_xy = (e²/h) × Chern.

4. **Animated α sweep:** Fix E-range, animate α from 0 to 1. Eigenvalues flow and split — visualizes band splitting in real time.

**Parameters:** `q_max` (max denominator, controls resolution: 50–500), `λ` (coupling strength, default 1), `θ` (phase, 0–2π), color mode (density / chern / gap-label).

**Compute:** For each rational p/q, build and diagonalize a q×q tridiagonal matrix. For q_max = 200, there are ~12,000 rationals to process, each requiring O(q²) eigenvalue computation (tridiagonal = fast). Total: ~10⁸ operations. **Use a Web Worker.** For q_max > 300, defer to Python backend (`scipy.linalg.eigvalsh_tridiagonal` is blazing fast for tridiagonal).

**Implementation:**
```js
function harperEigenvalues(p, q, lambda = 1, theta = 0) {
  // Build q×q tridiagonal: diagonal = 2λ cos(2π·n·p/q + θ), off-diagonal = 1
  const diagonal = new Float64Array(q);
  const offDiag = new Float64Array(q - 1).fill(1);
  for (let n = 0; n < q; n++) {
    diagonal[n] = 2 * lambda * Math.cos(2 * Math.PI * n * p / q + theta);
  }
  // Periodic boundary: add corner elements (Bloch phase)
  // For simplicity start with open boundary; add periodic later
  return tridiagonalEigenvalues(diagonal, offDiag);
}
```

**Library needs:** Tridiagonal eigenvalue solver. Options:
- **Pure JS:** Implement the QR algorithm for tridiagonal matrices (~150 lines). Fast for q < 300.
- **LAPACK via wasm:** Use `lapack-wasm` or `numeric.js` for larger matrices.
- **Python fallback:** `scipy.linalg.eigvalsh_tridiagonal` for q > 500.

### 3.4 Mandelbrot + Julia Sets (NEW)

**The mathematics:**

Mandelbrot: For each c ∈ ℂ, iterate z_{n+1} = z_n² + c from z_0 = 0. Color by escape time.
Julia: Fix c, iterate from each z_0 ∈ ℂ. Color by escape time or orbit behavior.

**Visualization modes:**

1. **Mandelbrot set** with smooth coloring (normalized iteration count + histogram equalization). Deep zoom via perturbation theory or arbitrary precision. For our purposes, double precision (10¹⁵ zoom) is sufficient for artistic frames.

2. **Julia set** for a given c. Animate c along a path in the Mandelbrot set — the Julia set morphs continuously, transitioning from connected (c inside M) to dust (c outside M).

3. **Mandelbrot-Julia correspondence:** Side-by-side view. Click a point in the Mandelbrot to see its Julia set. The crosshair traces through the parameter space.

4. **Distance estimation:** Color by distance to the set boundary (exterior distance estimate). Produces smooth, film-quality renders.

5. **Orbit trap coloring:** Use geometric traps (circles, crosses, lines) in the orbit plane for artistic coloring. This is where the "artful" quality comes from.

**Parameters:** Center (re, im), zoom level, max iterations (100–10000), color palette, Julia c-value, coloring mode (escape-time / smooth / distance-estimate / orbit-trap / curvature).

**Compute:** Embarrassingly parallel per-pixel. Perfect for Web Workers with pixel buffer transfer. For a 1920×1080 frame at 1000 iterations, ~2×10⁹ operations. With 4 workers: ~500ms.

**Library needs:** None for basic implementation. For deep zoom (>10¹⁴):
- **Perturbation theory:** Series approximation for high-zoom renders. ~200 lines of careful floating-point code.
- **Arbitrary precision:** `decimal.js` or `bignumber.js` for extreme zoom. Usually not needed for film frames.

### 3.5 Chirikov Standard Map / Quantum Kicked Rotor (NEW)

**The mathematics:**

Standard map (classical):
```
p_{n+1} = p_n + K sin(θ_n)    (mod 2π)
θ_{n+1} = θ_n + p_{n+1}       (mod 2π)
```

This is the canonical model for the KAM → chaos transition. For K < K_c ≈ 0.9716, KAM tori survive. For K > K_c, global chaos.

Quantum kicked rotor:
```
|ψ(t+1)⟩ = exp(-i p²/2ℏ) · exp(-iK cos(θ)/ℏ) |ψ(t)⟩
```

The quantum version exhibits **dynamical localization**: energy growth saturates after a localization time t* ~ D/ℏ² (D = classical diffusion rate). This is mathematically equivalent to Anderson localization.

**Visualization modes:**

1. **Classical phase space:** Sweep initial conditions on (θ, p) torus. Plot iterated points colored by initial condition. At low K: nested KAM tori. At high K: chaotic sea with island remnants. This is visually stunning and directly comparable to the Poincaré section in the geodesic module.

2. **Quantum Husimi distribution:** Compute the Husimi function (Gaussian-smoothed Wigner function) of the quantum kicked rotor state. Overlay on the classical phase space. Shows quantum scarring of unstable periodic orbits.

3. **K sweep animation:** Animate K from 0 to 5. Watch KAM tori dissolve into chaos. The critical K_c ≈ 0.9716 is visible as the last torus breaks.

4. **Energy diffusion:** Plot ⟨p²⟩ vs time for classical (linear growth) and quantum (saturation). The gap between the two curves is dynamical localization — the quantum suppression of chaos.

**Parameters:** K (0–10), ℏ_eff (0.01–1, for quantum), iterations (100–100000), N_basis (64–1024 for quantum FFT), color mode.

**Compute:**
- Classical: Pure iteration, trivially fast.
- Quantum: FFT-based split-operator propagation. Each step: FFT → multiply phase → IFFT → multiply phase. O(N log N) per step. For N=512, 1000 steps: ~10ms in a Web Worker using hand-rolled FFT.

**Library needs:** FFT for quantum propagation. Options:
- `fft.js` (lightweight, pure JS)
- Hand-rolled radix-2 FFT (~80 lines) — preferable for Web Worker portability

### 3.6 Poincaré Disk Geodesics (NEW)

**The mathematics:**

Geodesic flow on the Poincaré disk model of hyperbolic space (constant negative curvature K = -1). Geodesics are circular arcs orthogonal to the unit circle boundary.

This is the **prototypical chaotic system** (Anosov flow on a surface of genus ≥ 2). It connects directly to:
- Berry curvature in the Brillouin zone (the "warped phase space" that produces the butterfly)
- The hyperbolic geometry that the MAO-ORC framework predicts emerges in latent spaces
- Ricci flow on negatively curved surfaces (our existing engine)

**Visualization modes:**

1. **Geodesic spray:** Fire geodesics from a point in multiple directions. On flat space they diverge linearly; on the Poincaré disk they diverge exponentially (negative curvature → chaos).

2. **Tessellation:** Overlay a hyperbolic tessellation ({p,q} tiling). Geodesics respect the tessellation symmetry. The visual connection to Escher's Circle Limit prints.

3. **Geodesic deviation:** Two nearby geodesics with MEGNO/FLI computation. Directly comparable to the Schwarzschild geodesic module — same diagnostic, different geometry.

4. **Horocycles and equidistant curves:** The "parallel lines" of hyperbolic geometry. Beautiful visual structures.

**Parameters:** Curvature K (-0.1 to -10), number of geodesics (1–100), integration time, tessellation {p,q}, initial point.

**Compute:** Geodesics on the Poincaré disk have closed-form solutions (Möbius transformations). Rendering is fast — just arc computation. Tessellation requires group theory (reflection groups) but is precomputable.

**Library needs:** None — Möbius transformations and circle-arc rendering are elementary.

### 3.7 Quasiperiodic Thin-Film Iridescence (NEW)

**The physics — why the Harper equation IS an optical thin-film problem:**

The Harper transfer matrix and the Fresnel thin-film transfer matrix are the same mathematical object. Both propagate a 2-component state vector through a chain of 2×2 matrices, one per layer/site:

**Harper (quantum lattice):**
```
T_n = | E - 2λ cos(2πnα + θ)   -1 |
      |          1               0 |
```

**Optical thin film (Fresnel):**
```
M_j = |       cos(δ_j)        -i sin(δ_j) / η_j |
      | -i η_j sin(δ_j)          cos(δ_j)        |
```

where `δ_j = 2π n_j d_j cos(θ_j) / λ_light` is the phase accumulated through layer `j`, `η_j = n_j cos(θ_j)` is the admittance (s-polarization), and `n_j`, `d_j` are the refractive index and thickness of layer `j`.

Both systems are solved identically: `M_total = ∏_j M_j`, then extract observables from `M_total`. For Harper, the observable is the Lyapunov exponent (localized vs extended). For thin films, the observable is the reflection coefficient `r` and reflectance `R = |r|²`.

**The key insight:** If you modulate the thin-film stack quasiperiodically — layer thicknesses follow `d_n = d_0 (1 + λ cos(2π n α))` — the spectral reflectance `R(λ_light)` inherits the **fractal structure of Hofstadter's butterfly**. Wavelengths landing in spectral gaps get totally reflected (iridescent color). Wavelengths in bands get transmitted. The boundary is a Cantor set.

Consequences:
- **The butterfly IS an iridescence spectrum.** Each horizontal slice at a given α is literally the reflectance profile of a quasiperiodic coating.
- **Viewing angle sweeps α.** As viewing angle θ changes, effective phase thickness `δ_j ∝ cos θ` shifts the effective modulation parameter. Tilting the surface walks you through the butterfly. The iridescence follows a fractal path.
- **Anderson localization = color saturation.** At rational α = p/q, clean band gaps produce sharp saturated colors (standard quarter-wave behavior). At irrational α (golden ratio extreme), the spectrum is a Cantor set — infinitely many thin gaps. Colors become complex and shimmering. Localization length controls how many layers are needed before fractal structure resolves.
- **Schrödinger generalization works directly.** Replace the cosine modulation with arbitrary potential profile V(x) and you compute transmission through any potential landscape. Any refractive index profile n(x) maps to a potential; the transfer matrix gives exact R(λ), T(λ).

**The rendering pipeline:**

**Step 1 — Build the layer stack:**

```js
function buildQuasiperiodicStack(N_layers, d0_nm, lambda_mod, alpha, n_high, n_low) {
  // N_layers: 50–500 thin film layers
  // d0_nm: base thickness in nanometers (e.g. 120 nm)
  // lambda_mod: modulation depth 0–1 (0 = periodic, 1 = strong quasiperiodic)
  // alpha: quasiperiodic parameter (= magnetic flux in Harper)
  // n_high, n_low: refractive indices (e.g. TiO2 = 2.4, SiO2 = 1.46)
  const layers = [];
  for (let n = 0; n < N_layers; n++) {
    const thickness = d0_nm * (1 + lambda_mod * Math.cos(2 * Math.PI * n * alpha));
    const refractiveIndex = (n % 2 === 0) ? n_high : n_low;
    layers.push({ d: Math.max(thickness, 1), n: refractiveIndex });
  }
  return layers;
}
```

**Step 2 — Spectral reflectance via transfer matrix chain:**

For each wavelength λ in visible range (380–780 nm), at each viewing angle θ, multiply the 2×2 complex transfer matrices and extract `R = |r|²`. Uses `core/TransferMatrix.js` (shared with Hofstadter module).

```js
function spectralReflectance(layers, wavelength_nm, theta_rad) {
  const matrices = layers.map(layer => {
    const cosTheta_j = snellAngle(1.0, layer.n, theta_rad); // Snell's law per layer
    const delta = 2 * Math.PI * layer.n * layer.d * cosTheta_j / wavelength_nm;
    const eta = layer.n * cosTheta_j; // s-polarization admittance
    return fresnelTransferMatrix(delta, eta); // from core/TransferMatrix.js
  });
  const Mtotal = transferMatrixProduct(matrices); // from core/TransferMatrix.js
  return reflectanceFromMatrix(Mtotal, 1.0, layers[layers.length - 1].n);
}
```

**Step 3 — Spectrum → visible color:**

Integrate `R(λ)` against CIE 1931 color matching functions (̄x, ̄y, ̄z) to get XYZ tristimulus values, convert XYZ → linear sRGB → gamma-corrected sRGB. Uses `core/CIEColorMatch.js`.

```js
function spectrumToRGB(R_spectrum) {
  // R_spectrum: Float64Array, R[i] = reflectance at wavelength 380 + i*5 nm (81 samples)
  let X = 0, Y = 0, Z = 0;
  for (let i = 0; i < 81; i++) {
    const wl = 380 + i * 5;
    X += R_spectrum[i] * CIE_X[i] * 5; // 5 nm spacing
    Y += R_spectrum[i] * CIE_Y[i] * 5;
    Z += R_spectrum[i] * CIE_Z[i] * 5;
  }
  return xyzToSRGB(X, Y, Z); // includes D65 normalization + gamma
}
```

**Step 4 — Canvas sphere projection (iridescent surface):**

Render a sphere via 2D canvas raycasting. For each pixel, compute ray-sphere intersection, get surface normal, derive viewing angle θ = `acos(dot(normal, viewDir))`, look up precomputed color from the `θ → RGB` table. The angle varies smoothly across the sphere, so the iridescent color shifts across the surface.

```js
function renderIridescentSphere(ctx, W, H, colorTable, sphereRadius) {
  // colorTable: precomputed Float32Array[180][3] — RGB for each integer degree 0°–89°
  const cx = W / 2, cy = H / 2;
  const imageData = ctx.createImageData(W, H);
  const data = imageData.data;
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const dx = (px - cx) / sphereRadius;
      const dy = (py - cy) / sphereRadius;
      const r2 = dx * dx + dy * dy;
      if (r2 > 1) continue; // outside sphere
      const nz = Math.sqrt(1 - r2);             // surface normal z-component
      const theta_deg = Math.round(Math.acos(nz) * 180 / Math.PI);
      const idx = Math.min(theta_deg, 89);
      const offset = (py * W + px) * 4;
      data[offset]     = colorTable[idx * 3];     // R
      data[offset + 1] = colorTable[idx * 3 + 1]; // G
      data[offset + 2] = colorTable[idx * 3 + 2]; // B
      data[offset + 3] = 255;
    }
  }
  ctx.putImageData(imageData, 0, 0);
}
```

Optional enhancements (post-v1): Fresnel rim brightening, environment map reflection blended with thin-film color, p-polarization channel (average s and p for unpolarized light), simple Phong specular highlight.

**Visualization modes:**

1. **Butterfly-as-iridescence:** 2D color map where x-axis = α (quasiperiodic parameter), y-axis = viewing angle θ, pixel color = the actual visible sRGB color produced by that (α, θ) thin-film stack. This is the butterfly plotted in physical color space instead of abstract energy-flux space. At periodic α = 1/2, 1/3, 1/4, you see clean banded iridescence. At α = golden ratio, you see the fractal shimmer.

2. **Iridescent sphere:** A canvas-projected sphere coated with the quasiperiodic stack. Color varies smoothly from center (normal incidence, θ=0) to rim (θ←90°). Slider controls: α, λ_mod (modulation depth), N_layers, d0_nm (base thickness), n_high/n_low (material pair). As α slider moves, the sphere's color palette morphs through the butterfly’s spectral structure in real time.

3. **Spectral overlay (dual panel):** Left panel: Hofstadter butterfly (from the hofstadter module). Right panel: reflectance curve R(λ) for the current (α, θ) pair, with a visible-color swatch bar below it. A crosshair on the butterfly links to the current α and highlights which gaps produce the reflected color. As you drag the crosshair across the butterfly, the R(λ) curve and color swatch update live.

4. **Localization-saturation map:** Color the butterfly points by Lyapunov exponent γ of the transfer matrix product. High γ (strongly localized → strong reflection) = saturated structural color. Low γ (extended → weak reflection) = washed out. Shows which regions of (α, E) parameter space produce vivid iridescence vs diffuse appearance.

5. **Material presets / custom stacks:** Presets for real material pairs (TiO₂/SiO₂ = classic optical coating, MgF₂/ZnS = IR filters, biological chitin/air = morpho butterfly wing). Also a freeform mode where the user draws an arbitrary n(x) profile and sees the resulting iridescence — this is the Schrödinger generalization (arbitrary 1D potential).

6. **Film frame export:** Render the iridescent sphere at any film format resolution. The fractal color shifts across the curved surface make striking stills — especially at anamorphic 2.39:1 with the sphere offset to one side and the spectral curve overlaid.

**Parameters:**

| Parameter | Range | Default | Description |
|---|---|---|---|
| `alpha` | 0–1 | 0.6180 (golden ratio) | Quasiperiodic modulation frequency |
| `lambda_mod` | 0–1 | 0.3 | Modulation depth (0 = periodic, 1 = strong) |
| `N_layers` | 10–500 | 100 | Number of thin-film layers |
| `d0_nm` | 20–500 | 120 | Base layer thickness (nm) |
| `n_high` | 1.3–3.5 | 2.4 | High-index material (TiO₂) |
| `n_low` | 1.0–2.5 | 1.46 | Low-index material (SiO₂) |
| `theta_view` | 0–89° | 0 | Override viewing angle (for spectral plot) |
| `viewMode` | enum | 'sphere' | sphere / butterfly-color / spectral / localization |
| `materialPreset` | enum | 'TiO2/SiO2' | Preset material pair |

**Compute budget:**

For 100 layers, 81 wavelength samples (5 nm spacing, 380–780 nm), 90 angle samples (1° resolution):
- 100 × 81 × 90 = 729,000 complex 2×2 matrix multiplications
- Each multiplication: ~40 FLOPs (complex multiply-add)
- Total: ~29M FLOPs → **< 50ms** in a Web Worker
- Color conversion (81-point CIE integration × 90 angles): negligible
- Sphere raycasting (800×800 pixels): ~640K pixels × 5 ops = ~3M FLOPs → **< 10ms**
- **Total interactive latency: < 60ms** (comfortably real-time at 16fps for slider dragging)

For 500 layers at 4K export resolution: ~150M FLOPs → < 500ms. No performance concern.

**Library needs:** None. All computation is 2×2 complex matrix arithmetic (in `core/TransferMatrix.js`), CIE tabulated data (in `core/CIEColorMatch.js`), and pixel-buffer sphere raycasting. Zero dependencies.

**Connection to other modules:**

| Module | Shared with thin film via... |
|---|---|
| **Hofstadter** | Same `core/TransferMatrix.js` engine. Hofstadter extracts eigenvalues (spectral gaps). Thin film extracts reflectance (which wavelengths hit those gaps). |
| **Geodesic / Ricci Flow** | Localization length = inverse Lyapunov exponent of transfer matrix product = curvature diagnostic. Same chaos → curvature → uniformization pipeline. |
| **Standard Map / Kicked Rotor** | Dynamical localization in the kicked rotor IS Anderson localization in the Harper chain IS total reflection in the thin-film stack. Three names for one phenomenon. |
| **Mandelbrot** | Self-similarity of the butterfly spectrum = self-similarity of the Mandelbrot boundary. Both are renormalization group fixed points. |

---

## 4. Shared Core Systems

### 4.1 Color Maps (`core/ColorMaps.js`)

Unified color system used by all modules:

```js
export const palettes = {
  // Scientific
  spectral:    (t) => { /* 0=blue → green → yellow → red=1, for chaos indicators */ },
  diverging:   (t) => { /* blue ← 0 → red, centered at 0.5, for curvature */ },
  viridis:     (t) => { /* perceptually uniform, for density */ },
  inferno:     (t) => { /* dark → fire, for escape time */ },
  
  // Artistic / film
  cyanotype:   (t) => { /* deep blue monochrome, for print-quality frames */ },
  noir:        (t) => { /* black → warm white, high contrast */ },
  plasma:      (t) => { /* purple → yellow, for Hofstadter */ },
  twilight:    (t) => { /* cyclic: for periodic quantities like phase */ },
  
  // Physics-specific
  chern:       (n) => { /* discrete: integer Chern numbers → distinct hues */ },
  curvature:   (K, maxK) => { /* neg=warm, zero=neutral, pos=cool */ },
};
```

### 4.2 Transfer Matrix Engine (`core/TransferMatrix.js`)

The shared numerical core for both the Hofstadter butterfly and the thin-film iridescence modules. Handles 2×2 complex matrix arithmetic, chain products, Lyapunov exponents, and observable extraction.

This is the single most important shared primitive in the project — two seemingly unrelated modules (quantum lattice spectrum and optical rendering) collapse onto the same 2×2 matrix product.

```js
// ========================================================================
//  COMPLEX 2×2 MATRIX PRIMITIVES
// ========================================================================

// Complex number: { re: float, im: float }
// Matrix: { a, b, c, d } where each is complex → [[a, b], [c, d]]

export function complexMul(u, v) {
  return { re: u.re * v.re - u.im * v.im, im: u.re * v.im + u.im * v.re };
}

export function complexAdd(u, v) {
  return { re: u.re + v.re, im: u.im + v.im };
}

export function complexAbs2(u) {
  return u.re * u.re + u.im * u.im;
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

// ========================================================================
//  CHAIN PRODUCT — the core operation shared by Harper + Fresnel
// ========================================================================

export function transferMatrixProduct(matrices) {
  let M = identity2x2();
  for (let i = 0; i < matrices.length; i++) {
    M = multiply2x2(M, matrices[i]);
  }
  return M;
}

// ========================================================================
//  HARPER TRANSFER MATRIX (for Hofstadter module)
// ========================================================================

export function harperMatrix(E, lambda, n, alpha, theta) {
  // T_n for the Harper equation at energy E
  const diag = E - 2 * lambda * Math.cos(2 * Math.PI * n * alpha + theta);
  return {
    a: { re: diag, im: 0 },  b: { re: -1, im: 0 },
    c: { re: 1, im: 0 },     d: { re: 0, im: 0 },
  };
}

// ========================================================================
//  FRESNEL TRANSFER MATRIX (for thin-film module)
// ========================================================================

export function fresnelTransferMatrix(delta, eta) {
  // M_j for a single thin-film layer
  // delta = phase thickness, eta = admittance (n_j cos theta_j)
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
  // Returns cos(theta) inside the layer via Snell’s law
  const sinTheta = (n_inc / n_layer) * Math.sin(theta_inc);
  if (sinTheta >= 1) return 0; // total internal reflection
  return Math.sqrt(1 - sinTheta * sinTheta);
}

// ========================================================================
//  OBSERVABLE EXTRACTION
// ========================================================================

export function reflectanceFromMatrix(Mtotal, eta_0, eta_s) {
  // Extract R = |r|² from the total transfer matrix
  // eta_0 = incident medium admittance, eta_s = substrate admittance
  // r = (M11*eta_s + M12*eta_0*eta_s - M21 - M22*eta_0) /
  //     (M11*eta_s + M12*eta_0*eta_s + M21 + M22*eta_0)
  const { a: M11, b: M12, c: M21, d: M22 } = Mtotal;
  const es = { re: eta_s, im: 0 };
  const e0 = { re: eta_0, im: 0 };
  const e0s = { re: eta_0 * eta_s, im: 0 };

  const num = complexAdd(
    complexAdd(complexMul(M11, es), complexMul(M12, e0s)),
    complexAdd({ re: -M21.re, im: -M21.im }, { re: -complexMul(M22, e0).re, im: -complexMul(M22, e0).im })
  );
  const den = complexAdd(
    complexAdd(complexMul(M11, es), complexMul(M12, e0s)),
    complexAdd(M21, complexMul(M22, e0))
  );
  // |r|² = |num|² / |den|²
  return complexAbs2(num) / (complexAbs2(den) + 1e-30);
}

export function lyapunovExponent(matrices) {
  // γ = lim (1/N) ln ||prod T_n||
  // Compute incrementally with periodic renormalization for numerical stability
  let M = identity2x2();
  let logNorm = 0;
  const renormInterval = 20; // renormalize every 20 steps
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
```

**Usage by Hofstadter module:**
```js
import { harperMatrix, transferMatrixProduct, lyapunovExponent } from '../core/TransferMatrix.js';

// Check if energy E is in a gap (localized) or band (extended)
const matrices = Array.from({ length: q }, (_, n) => harperMatrix(E, lambda, n, p/q, theta));
const gamma = lyapunovExponent(matrices);
// gamma > 0 → gap (point NOT in spectrum), gamma ≈ 0 → band (point in spectrum)
```

**Usage by thin-film module:**
```js
import { fresnelTransferMatrix, snellAngle, transferMatrixProduct, reflectanceFromMatrix }
  from '../core/TransferMatrix.js';

const matrices = layers.map(layer => {
  const cosTheta_j = snellAngle(1.0, layer.n, theta_inc);
  const delta = 2 * Math.PI * layer.n * layer.d * cosTheta_j / wavelength_nm;
  return fresnelTransferMatrix(delta, layer.n * cosTheta_j);
});
const Mtotal = transferMatrixProduct(matrices);
const R = reflectanceFromMatrix(Mtotal, 1.0, substrate_n);
```

### 4.3 CIE Color Matching (`core/CIEColorMatch.js`)

Tabulated CIE 1931 2° standard observer color matching functions at 5 nm intervals (380–780 nm, 81 samples). Plus XYZ → sRGB conversion (D65 illuminant, IEC 61966-2-1 standard).

```js
// CIE 1931 2° observer, 5nm spacing, 380–780 nm
// Source: CIE 15:2004 / Colour & Vision Research Laboratory, UCL
export const CIE_X = new Float64Array([
  0.001368, 0.002236, 0.004243, 0.00765, 0.01431, 0.02319, 0.04351, 0.07763,
  0.13438, 0.21477, 0.2839, 0.3285, 0.34828, 0.34806, 0.3362, 0.3187,
  0.2908, 0.2511, 0.19536, 0.1421, 0.09564, 0.05795, 0.03201, 0.0147,
  0.0049, 0.0024, 0.0093, 0.0291, 0.0633, 0.1096, 0.1655, 0.2257,
  0.2904, 0.3597, 0.4334, 0.5121, 0.5945, 0.6784, 0.7621, 0.8425,
  0.9163, 0.9786, 1.0263, 1.0567, 1.0622, 1.0456, 1.0026, 0.9384,
  0.8544, 0.7514, 0.6424, 0.5419, 0.4479, 0.3608, 0.2835, 0.2187,
  0.1649, 0.1212, 0.0874, 0.0636, 0.04677, 0.0329, 0.0227, 0.01584,
  0.01136, 0.00811, 0.00579, 0.004109, 0.002899, 0.002049, 0.001440,
  0.001000, 0.000690, 0.000476, 0.000332, 0.000235, 0.000166, 0.000117,
  0.0000830, 0.0000590, 0.0000420
]);
// CIE_Y, CIE_Z: same 81-element arrays (tabulated from standard)
// ... (full data embedded in source file)

export function xyzToSRGB(X, Y, Z) {
  // D65 normalization
  const scale = 1 / (Y + 1e-10); // normalize to Y=1 peak
  X *= scale; Y *= scale; Z *= scale;
  // XYZ → linear sRGB (IEC 61966-2-1 matrix)
  let r =  3.2406 * X - 1.5372 * Y - 0.4986 * Z;
  let g = -0.9689 * X + 1.8758 * Y + 0.0415 * Z;
  let b =  0.0557 * X - 0.2040 * Y + 1.0570 * Z;
  // Clamp negatives
  r = Math.max(0, r); g = Math.max(0, g); b = Math.max(0, b);
  // sRGB gamma
  const gamma = c => c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1/2.4) - 0.055;
  return [
    Math.round(Math.min(255, gamma(r) * 255)),
    Math.round(Math.min(255, gamma(g) * 255)),
    Math.round(Math.min(255, gamma(b) * 255)),
  ];
}
```

Used exclusively by the thin-film module (and potentially by any future module that maps spectra to visible color).

### 4.4 Frame Export System (`core/FrameExporter.js`)

**Film format presets:**

```json
{
  "formats": {
    "4K_cinema":     { "width": 4096, "height": 2160, "aspect": "1.896:1", "label": "4K DCI" },
    "4K_uhd":        { "width": 3840, "height": 2160, "aspect": "16:9", "label": "4K UHD" },
    "2K_cinema":     { "width": 2048, "height": 1080, "aspect": "1.896:1", "label": "2K DCI" },
    "1080p":         { "width": 1920, "height": 1080, "aspect": "16:9", "label": "1080p" },
    "anamorphic":    { "width": 4096, "height": 1716, "aspect": "2.39:1", "label": "Anamorphic 2.39:1" },
    "academy":       { "width": 3656, "height": 2664, "aspect": "1.375:1", "label": "Academy 4:3" },
    "imax":          { "width": 5616, "height": 4096, "aspect": "1.43:1", "label": "IMAX 1.43:1" },
    "square":        { "width": 4096, "height": 4096, "aspect": "1:1", "label": "Square" },
    "vertical_9x16": { "width": 2160, "height": 3840, "aspect": "9:16", "label": "Vertical" },
    "ultrawide":     { "width": 5120, "height": 1440, "aspect": "32:9", "label": "Ultrawide 32:9" },
    "a1_print":      { "width": 7016, "height": 9933, "aspect": "A1", "dpi": 300, "label": "A1 Print 300dpi" },
    "a2_print":      { "width": 4961, "height": 7016, "aspect": "A2", "dpi": 300, "label": "A2 Print 300dpi" }
  }
}
```

**Export modes:**

1. **Single frame:** Render current view at selected format/resolution. Save as PNG.
2. **Parameter sweep:** Animate one parameter over N frames (e.g., Hénon `a` from 0 to 2 over 600 frames at 24fps = 25 seconds). Export as numbered PNG sequence: `henon_a_sweep_000001.png` through `henon_a_sweep_000600.png`.
3. **Zoom sequence:** Exponential zoom into a region over N frames. For Mandelbrot deep zoom films.
4. **Batch render:** Queue multiple exports with different parameters/formats. Render in background via Web Workers.

**Implementation:**

```js
class FrameExporter {
  constructor(module, format) {
    this.offscreenCanvas = new OffscreenCanvas(format.width, format.height);
    this.ctx = this.offscreenCanvas.getContext('2d');
  }
  
  async renderFrame(params) {
    // Call module's compute with current params
    // Call module's render to offscreen canvas at export resolution
    // Return blob
  }
  
  async exportSweep(paramKey, startVal, endVal, numFrames, filenamePattern) {
    for (let i = 0; i < numFrames; i++) {
      const t = i / (numFrames - 1);
      const val = startVal + t * (endVal - startVal);
      const params = { ...this.currentParams, [paramKey]: val };
      const blob = await this.renderFrame(params);
      // Trigger download or accumulate for zip
    }
  }
}
```

For frame sequences, use `JSZip` to bundle into a downloadable zip, or stream individual downloads via `saveAs` (FileSaver.js).

### 4.5 Coordinate System (`core/CoordinateSystem.js`)

All modules share a coordinate system with:
- Configurable margins (for axis labels, color bars)
- Zoom + pan via mouse wheel + drag (stored as center + scale)
- Axis tick generation (linear and log scale)
- Grid lines (major/minor)
- Consistent label styling (monospace, muted color)

### 4.6 Web Worker Pool (`core/WorkerPool.js`)

```js
class WorkerPool {
  constructor(workerUrl, poolSize = navigator.hardwareConcurrency || 4) {
    this.workers = Array.from({ length: poolSize }, () => new Worker(workerUrl));
    this.queue = [];
    this.available = [...this.workers];
  }
  
  async dispatch(task) {
    // Returns promise that resolves when worker completes
    // Auto-queues if all workers busy
  }
  
  async dispatchParallel(tasks) {
    // Distribute tasks across workers, return when all complete
    // Used for: Mandelbrot pixel rows, Hofstadter rational batches, orbit bundles
  }
}
```

---

## 5. UI Design

### Layout

```
┌──────────────────────────────────────────────────────────┐
│ GEODESIC VISUALIZER   [≡ Export]  [⚙ Settings]           │
├────────┬─────────────────────────────────────────────────┤
│        │                                                 │
│ MODULES│              CANVAS AREA                        │
│        │         (fills remaining space)                 │
│ ▸ Chaos│                                                 │
│  Geodsc│                                                 │
│  Hénon │                                                 │
│  StdMap│                                                 │
│        │                                                 │
│ ▸ Fract│                                                 │
│  Mandel│                                                 │
│  Julia │                                                 │
│  Hofst.│                                                 │
│        │                                                 │
│ ▸ Geom │                                                 │
│  Hyper.│                                                 │
│  Ricci │                                                 │
│        ├─────────────────────────────────────────────────┤
│ PARAMS │  PARAMETER PANEL                                │
│        │  [slider] [slider] [enum] [presets▾]            │
│        │                                                 │
│ ▸ About│  [▶ Compute]  [📷 Export Frame]  [🎬 Sweep...]  │
└────────┴─────────────────────────────────────────────────┘
```

### Visual Style

- **Background:** `#07070f` (near-black with blue undertone)
- **Text:** `#aabbcc` (cool grey), `#7788aa` (muted), `#aabbdd` (headers)
- **Accents:** `#4466aa` (primary blue), `#ff8844` (chaos/warm), `#44ff88` (stable/cool)
- **Font:** `'JetBrains Mono', 'Fira Code', monospace`
- **Canvas border:** `1px solid #1a1a2e`
- **Interactive elements:** Subtle hover states, no sharp borders

This matches the existing `ricci_geodesic_viz.jsx` aesthetic. It should feel like a scientific instrument, not a consumer app.

### Sidebar Categories

Group modules by physics domain:

| Category | Modules | Connecting theme |
|---|---|---|
| **Hamiltonian Chaos** | Geodesic, Hénon, Standard Map, Kicked Rotor | Order → chaos transition, KAM breakdown, Lyapunov exponents |
| **Fractal Topology** | Mandelbrot, Julia, Hofstadter Butterfly | Self-similarity, fractal dimension, Cantor sets |
| **Geometric Flow** | Ricci Flow, Poincaré Disk, (future: mean curvature flow) | Curvature evolution, uniformization, geodesic deviation |
| **Wave Optics** | Thin-Film Iridescence | Transfer matrix chain, structural color, Anderson localization → reflectance |

### Physics Narrative Panel

An expandable "About" section at the bottom of the sidebar (or a dedicated tab) that explains the connections:

- Why the Hénon attractor and the Hofstadter butterfly share fractal structure
- How the Standard Map's KAM breakdown connects to Anderson localization
- Why Berry curvature in the Brillouin zone is geodesic curvature in phase space
- The Ricci flow as the "smoother" that uniformizes the chaos
- How the Harper transfer matrix IS the Fresnel thin-film matrix — spectral gaps become iridescent colors
- Why tilting a quasiperiodic coating walks you through the butterfly along a fractal path
- Anderson localization as total reflection: the same Lyapunov exponent controls chaos, localization, and structural color

This should be written for a reader who knows some physics but isn't a specialist. Use the connections outlined in Section 1 of this document.

---

## 6. Implementation Notes

### Open Source Libraries to Use

| Library | Purpose | Module(s) |
|---|---|---|
| `gl-matrix` or none | Matrix ops for Jacobian, Lyapunov | Hénon, Kicked Rotor |
| `fft.js` or hand-rolled | FFT for quantum propagation | Kicked Rotor |
| `jszip` | Bundle frame sequences for download | Frame Exporter |
| `file-saver` | Trigger browser downloads | Frame Exporter |
| `recharts` (already available in Claude artifacts) | Convergence trace plots | Ricci Flow |

For the math itself: **do not use heavy libraries.** The Hénon map is two lines. The Standard Map is two lines. Mandelbrot is a while loop. The Harper equation is a tridiagonal eigenvalue problem. The Poincaré disk geodesic is a Möbius transformation. Write these directly — they're short, well-understood, and the Web Worker needs to be self-contained.

The only module where a library might help is Hofstadter's butterfly for large q_max (>300). For that, implement the tridiagonal QR algorithm in JS (~150 lines) or use the Python backend.

### Tridiagonal Eigenvalue Solver (for Hofstadter)

This is the one piece of nontrivial numerical linear algebra needed in JS. Implement the symmetric tridiagonal QR algorithm with implicit Wilkinson shifts:

```js
function tridiagonalEigenvalues(diagonal, offDiagonal) {
  // Input: diagonal[n], offDiagonal[n-1] (both Float64Array)
  // Output: eigenvalues[n] (sorted)
  // Method: Implicit QR with Wilkinson shift
  // Reference: Golub & Van Loan, "Matrix Computations", §8.3
  //
  // For n < 300, this runs in < 1ms.
  // For n = 500, ~5ms. Acceptable for real-time butterfly rendering.
}
```

Alternatively, use bisection + inverse iteration (simpler to implement, slightly slower but rock-solid for tridiagonal):

```js
function tridiagonalEigenvaluesBisection(diagonal, offDiagonal, lo, hi, tol) {
  // Sturm sequence counting: count eigenvalues in [lo, hi]
  // Bisect to isolate each eigenvalue to tolerance tol
  // O(n) per eigenvalue, O(n²) total — fine for n < 1000
}
```

### Performance Targets

| Module | Interactive (slider drag) | Full compute | Export frame (4K) |
|---|---|---|---|
| Geodesic Poincaré | 10 orbits, 2000 steps → <100ms | 50 orbits, 12000 steps → <2s | Same compute, higher-res canvas blit |
| Hénon attractor | 10K iterations → <10ms | 500K iterations → <50ms | Trivial |
| Hofstadter butterfly | q_max=50 → <100ms | q_max=200 → <2s | q_max=500 → Python backend |
| Mandelbrot | 800×600, 200 iter → <100ms | 1920×1080, 1000 iter → <1s | 4096×2160, 5000 iter → ~10s (4 workers) |
| Standard Map | 100 orbits, 1000 iter → <50ms | 500 orbits, 10000 iter → <500ms | Trivial |
| Poincaré Disk | 50 geodesics → <10ms | 200 geodesics + tessellation → <100ms | Trivial |
| Thin Film | 50 layers, 81λ, 90θ → <30ms | 100 layers, 81λ, 90θ → <50ms | 500 layers, 81λ, 180θ → <500ms |

### Canvas vs WebGL

Start with 2D canvas (`CanvasRenderingContext2D`). This is what the existing viz uses and it's sufficient for all modules at interactive resolution. WebGL would only matter for:
- Mandelbrot at extreme resolution (>4K) with real-time zoom
- Hofstadter butterfly with q_max > 500 (GPU eigenvalue solver)

Neither is needed for v1. If performance becomes an issue later, the pixel-buffer approach (compute in Worker, blit ImageData to canvas) is identical whether the final blit target is 2D canvas or WebGL texture.

---

## 7. The Physics Connections (For the Narrative Panel)

### The Order-to-Chaos Universality

Every module in this visualizer is a different window into the same phenomenon: the transition from integrable (ordered, predictable) dynamics to chaotic (ergodic, fractal) dynamics. The universality of this transition — governed by KAM theory, characterized by Lyapunov exponents, structured by fractal geometry — is the deepest theme.

### Connection Map

```
                    HAMILTONIAN CHAOS
                         │
              ┌──────────┼──────────┐
              │          │          │
         Geodesic    Standard    Hénon
         Chaos       Map         Map
              │          │          │
              │    KAM breakdown    │
              │          │          │
              │    ┌─────┴─────┐   │
              │    │           │   │
              │  Classical   Quantum│
              │  diffusion   localization
              │    │           │
              │    │     Anderson localization
              │    │           │
              │    │     Harper equation
              │    │           │
              │    │     HOFSTADTER BUTTERFLY
              │    │           │
              │    │     Chern numbers
              │    │           │
              │    │     Berry curvature
              │    │           │
              └────┴─────┬─────┘
                         │
                   RICCI CURVATURE
                   of phase space
                         │
                    Ricci flow
                    (uniformization)
                         │
              ┌──────────┼──────────┐
              │          │          │
         Poincaré    Perelman's  MAO-ORC
         Disk        proof       (our framework)
         Geodesics               Area Law

                    FRACTAL TOPOLOGY
                         │
              ┌──────────┼──────────┐
              │          │          │
         Mandelbrot  Julia      Cantor
         (parameter) (dynamical) (spectral)
              │          │          │
              └──────────┴──────────┘
                         │
                   Self-similarity
                   Fractal dimension
                   Renormalization

                    WAVE OPTICS
                         │
              Harper transfer matrix
              = Fresnel transfer matrix
                         │
              ┌──────────┼────────────┐
              │          │            │
         Spectral   Quasiperiodic  Anderson
         gaps       thin film      localization
         (butterfly) iridescence   = total
              │          │         reflection
              │    fractal color    │
              │    shifts with      │
              │    viewing angle    │
              └──────────┴────────────┘
                         │
              Structural color in nature
              (morpho wings, opals, beetles)
```

### Key Equations to Display

Each module should have an expandable "Mathematics" panel showing the defining equations:

| Module | Key equation |
|---|---|
| Geodesic | D²J/ds² + R(J, γ̇, γ̇, J) = 0 (Jacobi) |
| Hénon | x' = 1 - ax² + y, y' = bx |
| Standard Map | p' = p + K sin θ, θ' = θ + p' |
| Hofstadter | ψ_{n+1} + ψ_{n-1} + 2λ cos(2πnα) ψ_n = E ψ_n |
| Mandelbrot | z_{n+1} = z_n² + c |
| Poincaré Disk | ds² = 4(dx² + dy²)/(1 - x² - y²)² |
| Ricci Flow | ∂g/∂t = -2 Ric(g) |
| Thin Film | M_total = ∏_j M_j(δ_j, η_j), R = \|r\|² from M_total |
| (= Harper) | T_n = [[E - 2λ cos(2πnα), -1], [1, 0]] |

---

## 8. Implementation Order

### Phase 1: Scaffold + Refactor (estimated: 1–2 sessions)

1. Set up project structure (`package.json`, directory tree, build config)
2. Implement `core/` modules: `CanvasRenderer`, `ColorMaps`, `CoordinateSystem`, `WorkerPool`, `ParameterPanel`, `FrameExporter`
3. Refactor existing `ricci_geodesic_viz.jsx` into the `modules/geodesic/` structure
4. Implement `App.jsx` shell with sidebar and module loading
5. Verify the geodesic module works in the new architecture

### Phase 2: Fast Modules (estimated: 1 session)

These modules are computationally trivial — pure iteration:

6. Implement `modules/henon/` (strange attractor + parameter space)
7. Implement `modules/mandelbrot/` (Mandelbrot + Julia with zoom)
8. Implement `modules/hyperbolic/` (Poincaré disk geodesics)

### Phase 3: Physics Modules (estimated: 1–2 sessions)

These require slightly more numerical work:

9. Implement `core/TransferMatrix.js` (shared 2×2 complex matrix engine)
10. Implement `modules/kickedrotor/` (classical Standard Map + quantum FFT propagation)
11. Implement `modules/hofstadter/` (Harper equation solver + butterfly renderer, using TransferMatrix.js)
12. Implement `core/CIEColorMatch.js` (CIE 1931 observer data + XYZ→sRGB)
13. Implement `modules/thinfilm/` (quasiperiodic stack builder, spectral reflectance via TransferMatrix.js, canvas sphere raycaster, spectral overlay panel)
14. Implement `ui/PhysicsNarrative.jsx` (connection diagrams + equations)

### Phase 4: Export + Polish (estimated: 1 session)

15. Implement `ExportPanel.jsx` with film format presets
16. Implement parameter sweep export (frame sequences)
17. Implement batch render queue
18. Polish: loading states, error handling, responsive layout, keyboard shortcuts

### Phase 5: Integration (optional, future)

19. Python backend for heavy offline renders (`export_server.py`)
20. WebGL path for extreme-resolution Mandelbrot
21. Thin-film enhancements: p-polarization, Fresnel rim brightening, environment map blending
22. Freeform n(x) profile editor for arbitrary potential / refractive index landscapes
23. Additional modules: Lorenz attractor, double pendulum, billiard systems

---

## 9. Testing Checklist

For each module, verify:

- [ ] Interactive parameter changes produce immediate visual updates
- [ ] Presets load correctly and produce known visual outputs
- [ ] Zoom/pan works smoothly (where applicable)
- [ ] Color map changes apply correctly
- [ ] Frame export produces correct resolution and aspect ratio
- [ ] Parameter sweep exports correct number of frames with correct parameter values
- [ ] Web Worker doesn't block UI during computation
- [ ] Known test cases produce correct results:
  - Hénon: a=1.4, b=0.3 → classic two-lobed attractor
  - Mandelbrot: cardioid and period-2 bulb clearly visible
  - Hofstadter: butterfly symmetric about α=0.5 and E=0
  - Standard Map: K=0 → horizontal lines, K=5 → global chaos
  - Poincaré Disk: geodesics are circular arcs orthogonal to boundary

---

## 10. File Reference

### Existing code to preserve/refactor

- `ricci_geodesic_viz.jsx` — the entire rendering pipeline; refactor, don't rewrite from scratch
- `ricci_geodesic_engine.py` — keep as offline computation backend; do not port to JS (it's 42KB of careful numerics)

### Key numerical recipes to implement in JS

1. **RK4 integrator** — already exists in the JSX, extract to reusable function
2. **MEGNO/FLI via shadow orbit** — already exists, extract
3. **Sinkhorn OT** — already exists, extract
4. **Ricci flow PDE stepper** — already exists, extract
5. **Tridiagonal eigenvalue solver** — NEW, ~150 lines (QR or bisection)
6. **Radix-2 FFT** — NEW, ~80 lines (for quantum kicked rotor)
7. **Möbius transformation** — NEW, ~30 lines (for Poincaré disk)
8. **Mandelbrot iteration with smooth coloring** — NEW, ~50 lines

### External dependencies (minimal)

```json
{
  "dependencies": {
    "react": "^18",
    "react-dom": "^18",
    "jszip": "^3.10",
    "file-saver": "^2.0"
  }
}
```

Everything else is hand-rolled math. This is intentional: the project should have zero heavy dependencies, zero build complexity beyond React, and every computation should be inspectable and modifiable.

---

*Handoff v1.0 — February 2026*
*Project: Mathematical Geodesic Visualizer*
*Source: C:\Users\John\Downloads\MCP_Folder\Geodesics_files*


<!-- NODE_LEDGER -->
node_id: "handoff"
created: "2026-03-07"
last_activated: "2026-03-07"
activation_count: 0
keyword_trace: {}
centroid_keywords: ["chaos", "fractal", "geodesic", "quantum", "localization"]
<!-- /NODE_LEDGER -->
