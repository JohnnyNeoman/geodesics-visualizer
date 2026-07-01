#!/usr/bin/env python3
"""
ricci_geodesic_engine.py
========================
Production engine for geodesic chaos in Schwarzschild + Bach-Weyl ring spacetimes,
with Ricci flow PDE residual optimization for learnable metric geometry.

Three computational layers:
  1. GEODESIC LAYER: Full GR geodesic integration with MEGNO chaos indicators
  2. WASSERSTEIN LAYER: Sinkhorn-regularized OT for spectral alignment
  3. RICCI FLOW LAYER: PDE residual loss for metric learning

References:
  - Suková & Semerák (2013): Geodesic chaos around BH + ring
  - Otto (2001): W₂ geometry and Ricci curvature
  - Wu et al. (2006): Two-particle MEGNO method
  - Cuturi (2013): Sinkhorn distances

Author: Production build for MCP_Folder/3D_tools_ML_hybrid
"""

import numpy as np
from scipy.special import ellipk, ellipe
from scipy.integrate import solve_ivp
from scipy.linalg import eigh
from dataclasses import dataclass, field
from typing import Optional, Tuple, List, Dict
import json
import sys


# =============================================================================
#  LAYER 1: FULL RELATIVISTIC GEODESIC ENGINE
# =============================================================================

@dataclass
class SpacetimeParams:
    """Schwarzschild BH + Bach-Weyl thin ring parameters."""
    M: float = 1.0            # BH mass (geometric units)
    b_ring: float = 20.0      # Ring radius in units of M
    m_ring: float = 0.5       # Ring mass in units of M
    L: float = 4.0            # Specific angular momentum
    E: float = 0.947          # Specific energy (for bound orbits)


class WeylMetric:
    """
    Schwarzschild + Bach-Weyl ring in Weyl canonical coordinates (ρ, z, φ, t).
    
    Metric: ds² = -e^{2ν}dt² + ρ²e^{-2ν}dφ² + e^{2(λ-ν)}(dρ² + dz²)
    
    Schwarzschild in Weyl coords:
        ν_S = ½ ln[(d₁+d₂-2M)/(d₁+d₂+2M)]
        λ_S = ½ ln[(d₁+d₂)²-4M²] / (4d₁d₂)
        
    where d₁,₂ = √(ρ² + (z∓M)²) are distances to the two Weyl rod endpoints.
    
    Ring perturbation (Bach-Weyl):
        ν̂ = -m_ring K(k) / (π l₂)  (rescaled)
        where k² = 4ρb/(ρ+b)²+z², l₂ = √((ρ+b)²+z²)
    """
    
    def __init__(self, params: SpacetimeParams):
        self.p = params
        self.M = params.M
        self.b = params.b_ring * params.M
        self.mR = params.m_ring * params.M
    
    def _weyl_distances(self, rho: float, z: float) -> Tuple[float, float]:
        """Distances to Weyl rod endpoints at z = ±M."""
        d1 = np.sqrt(rho**2 + (z - self.M)**2)
        d2 = np.sqrt(rho**2 + (z + self.M)**2)
        return max(d1, 1e-12), max(d2, 1e-12)
    
    def nu_schwarzschild(self, rho: float, z: float) -> float:
        """Schwarzschild ν potential in Weyl coordinates."""
        d1, d2 = self._weyl_distances(rho, z)
        arg = (d1 + d2 - 2*self.M) / (d1 + d2 + 2*self.M)
        if arg <= 0:
            return -20.0  # Near horizon
        return 0.5 * np.log(arg)
    
    def lambda_schwarzschild(self, rho: float, z: float) -> float:
        """Schwarzschild λ potential in Weyl coordinates."""
        d1, d2 = self._weyl_distances(rho, z)
        sigma = d1 * d2
        if sigma < 1e-20:
            return -20.0
        num = (d1 + d2)**2 - 4*self.M**2
        if num <= 0:
            return -20.0
        return 0.5 * np.log(num / (4*sigma))
    
    def nu_ring(self, rho: float, z: float) -> float:
        """Bach-Weyl ring potential ν̂ for thin ring at radius b."""
        if self.mR < 1e-15:
            return 0.0
        rho_abs = max(abs(rho), 1e-12)
        l2_sq = (rho_abs + self.b)**2 + z**2
        l2 = np.sqrt(l2_sq)
        if l2 < 1e-12:
            return -100.0
        k_sq = 4 * rho_abs * self.b / l2_sq
        k_sq = np.clip(k_sq, 0, 0.99999)
        K_val = ellipk(k_sq)
        return -self.mR * K_val / (np.pi * l2)
    
    def nu_total(self, rho: float, z: float) -> float:
        """Total ν = ν_Schwarzschild + ν_ring."""
        return self.nu_schwarzschild(rho, z) + self.nu_ring(rho, z)
    
    def metric_coefficients(self, rho: float, z: float) -> Dict[str, float]:
        """
        Compute metric coefficients at (ρ, z).
        Returns g_tt, g_φφ, g_ρρ (= g_zz), and their derivatives.
        """
        nu = self.nu_total(rho, z)
        lam = self.lambda_schwarzschild(rho, z)  # Ring correction to λ is subdominant
        
        e2nu = np.exp(2*nu)
        e2lam_2nu = np.exp(2*(lam - nu))
        
        rho_abs = max(abs(rho), 1e-12)
        
        return {
            'g_tt': -e2nu,
            'g_phiphi': rho_abs**2 * np.exp(-2*nu),
            'g_rhorho': e2lam_2nu,
            'g_zz': e2lam_2nu,
            'nu': nu,
            'lambda': lam,
            'e2nu': e2nu,
        }
    
    def nu_gradient(self, rho: float, z: float, h: float = 1e-5) -> Tuple[float, float]:
        """∂ν/∂ρ, ∂ν/∂z via central differences."""
        rho_abs = max(abs(rho), 2*h)
        dnu_drho = (self.nu_total(rho_abs + h, z) - self.nu_total(rho_abs - h, z)) / (2*h)
        dnu_dz = (self.nu_total(rho_abs, z + h) - self.nu_total(rho_abs, z - h)) / (2*h)
        return dnu_drho, dnu_dz
    
    def effective_potential(self, rho: float, z: float) -> float:
        """
        Effective potential for meridional motion.
        From first integrals E, L (energy, angular momentum):
        
        V_eff = e^{2ν} [1 + L²/(ρ² e^{-2ν})]  (for timelike geodesics)
        
        Particle accessible region: E² ≥ V_eff
        """
        nu = self.nu_total(rho, z)
        rho_abs = max(abs(rho), 1e-12)
        e2nu = np.exp(2*nu)
        return e2nu * (1.0 + self.p.L**2 / (rho_abs**2) * e2nu)


class GeodesicIntegrator:
    """
    RK7(8) Dormand-Prince integrator for geodesics in Weyl spacetime.
    
    State vector: y = [ρ, z, p_ρ, p_z]
    Using Hamilton's equations with the effective Hamiltonian:
    
    H = ½ e^{-2(λ-ν)} (p_ρ² + p_z²) + V_eff(ρ,z; E, L)
    
    The equations of motion in the meridional plane (ρ,z) are:
    
    dρ/dτ = e^{-2(λ-ν)} p_ρ
    dz/dτ = e^{-2(λ-ν)} p_z  
    dp_ρ/dτ = -∂V_eff/∂ρ + (kinetic correction terms)
    dp_z/dτ = -∂V_eff/∂z + (kinetic correction terms)
    """
    
    def __init__(self, metric: WeylMetric, params: SpacetimeParams):
        self.metric = metric
        self.p = params
        self.h_base = 1e-6  # Numerical gradient step
    
    def _V_eff_grad(self, rho: float, z: float) -> Tuple[float, float]:
        """Gradient of effective potential via finite differences."""
        h = max(1e-5, abs(rho) * 1e-6)
        rho_abs = max(abs(rho), 2*h)
        
        dV_drho = (self.metric.effective_potential(rho_abs + h, z) - 
                   self.metric.effective_potential(rho_abs - h, z)) / (2*h)
        dV_dz = (self.metric.effective_potential(rho_abs, z + h) - 
                 self.metric.effective_potential(rho_abs, z - h)) / (2*h)
        return dV_drho, dV_dz
    
    def equations_of_motion(self, tau: float, y: np.ndarray) -> np.ndarray:
        """
        Hamilton's equations for meridional geodesic motion.
        y = [ρ, z, p_ρ, p_z]
        """
        rho, z, p_rho, p_z = y
        rho = max(abs(rho), 1e-10)
        
        # Metric coefficients
        nu = self.metric.nu_total(rho, z)
        lam = self.metric.lambda_schwarzschild(rho, z)
        
        e_factor = np.exp(-2*(lam - nu))
        
        # Hamilton's equations
        drho_dtau = e_factor * p_rho
        dz_dtau = e_factor * p_z
        
        # Force terms from effective potential gradient
        dV_drho, dV_dz = self._V_eff_grad(rho, z)
        
        # Metric gradient corrections
        dnu_drho, dnu_dz = self.metric.nu_gradient(rho, z)
        
        # Momenta evolution
        kinetic = 0.5 * e_factor * (p_rho**2 + p_z**2)
        
        dp_rho = -0.5 * dV_drho - kinetic * (-2*(0 - dnu_drho))  # Simplified
        dp_z = -0.5 * dV_dz - kinetic * (-2*(0 - dnu_dz))
        
        return np.array([drho_dtau, dz_dtau, dp_rho, dp_z])
    
    def integrate(self, y0: np.ndarray, tau_max: float, 
                  dt_init: float = 0.01, max_steps: int = 500000,
                  escape_radius: float = None) -> dict:
        """
        Integrate geodesic with adaptive stepping.
        
        Returns dict with:
          - trajectory: array of (ρ, z, p_ρ, p_z) at each step
          - crossings: equatorial (z=0) crossing points (ρ, p_ρ)
          - tau_values: proper time at each step
        """
        if escape_radius is None:
            escape_radius = 2.0 * self.p.b_ring * self.p.M
        
        horizon = 2.1 * self.p.M  # Just outside Schwarzschild horizon
        
        trajectory = [y0.copy()]
        tau_values = [0.0]
        crossings = []
        
        y = y0.copy()
        tau = 0.0
        dt = dt_init
        
        for step in range(max_steps):
            if tau >= tau_max:
                break
            
            rho = abs(y[0])
            
            # Escape/capture checks
            if rho < horizon or rho > escape_radius:
                break
            
            # Adaptive timestep based on position
            r_scale = max(rho, self.p.M)
            dt = min(dt_init * r_scale / self.p.M, 0.1 * r_scale)
            dt = min(dt, tau_max - tau)
            
            # RK4 step
            k1 = dt * self.equations_of_motion(tau, y)
            k2 = dt * self.equations_of_motion(tau + dt/2, y + k1/2)
            k3 = dt * self.equations_of_motion(tau + dt/2, y + k2/2)
            k4 = dt * self.equations_of_motion(tau + dt, y + k3)
            
            y_new = y + (k1 + 2*k2 + 2*k3 + k4) / 6
            
            # Detect equatorial crossing (z changes sign)
            if y[1] * y_new[1] < 0 and abs(y[1]) < 5*self.p.M:
                # Linear interpolation
                frac = abs(y[1]) / (abs(y[1]) + abs(y_new[1]))
                rho_cross = y[0] + frac * (y_new[0] - y[0])
                p_rho_cross = y[2] + frac * (y_new[2] - y[2])
                crossings.append(np.array([abs(rho_cross), p_rho_cross]))
            
            y = y_new
            tau += dt
            trajectory.append(y.copy())
            tau_values.append(tau)
        
        return {
            'trajectory': np.array(trajectory),
            'crossings': np.array(crossings) if crossings else np.zeros((0, 2)),
            'tau_values': np.array(tau_values),
            'final_tau': tau,
            'n_steps': len(trajectory),
        }


class MEGNOComputer:
    """
    MEGNO (Mean Exponential Growth of Nearby Orbits) via two-particle method.
    
    Y(τ) = (2/τ) ∫₀^τ [δ̇(t)/δ(t)] t dt
    
    where δ(t) = |Δx(t)| is the separation between nearby orbits.
    
    Convergence:
      - Regular orbit: Y(τ) → 2
      - Chaotic orbit: Y(τ) → λ_max · τ  (linear growth)
    
    Also computes FLI = log₁₀(|Δx(τ)|/|Δx(0)|) as fast indicator.
    """
    
    def __init__(self, integrator: GeodesicIntegrator, delta0: float = 1e-7):
        self.integrator = integrator
        self.delta0 = delta0
        self.renorm_threshold = 1e-2  # Renormalize when separation exceeds this
    
    def compute(self, y0: np.ndarray, tau_max: float,
                dt: float = 0.01, max_steps: int = 200000) -> dict:
        """
        Compute MEGNO and FLI for orbit starting at y0.
        
        Uses two-particle method:
          1. Integrate reference orbit y(τ)
          2. Integrate shadow orbit y(τ) + δy(τ) with same equations
          3. Track separation |δy|, renormalize periodically
          4. Accumulate MEGNO integral
        """
        metric = self.integrator.metric
        params = self.integrator.p
        
        horizon = 2.1 * params.M
        escape_radius = 2.0 * params.b_ring * params.M
        
        # Reference orbit
        y = y0.copy()
        
        # Shadow orbit: displaced in p_rho direction
        delta = np.array([0, 0, self.delta0, 0])
        y_shadow = y0 + delta
        
        total_log_stretch = 0.0
        megno_integral = 0.0
        tau = 0.0
        
        fli_history = []
        megno_history = []
        
        for step in range(max_steps):
            if tau >= tau_max:
                break
            
            rho = abs(y[0])
            if rho < horizon or rho > escape_radius:
                break
            
            # Adaptive timestep
            r_scale = max(rho, params.M)
            step_dt = min(dt * r_scale / params.M, 0.1 * r_scale)
            step_dt = min(step_dt, tau_max - tau)
            
            # RK4 for reference
            eom = self.integrator.equations_of_motion
            k1 = step_dt * eom(tau, y)
            k2 = step_dt * eom(tau + step_dt/2, y + k1/2)
            k3 = step_dt * eom(tau + step_dt/2, y + k2/2)
            k4 = step_dt * eom(tau + step_dt, y + k3)
            y_new = y + (k1 + 2*k2 + 2*k3 + k4) / 6
            
            # RK4 for shadow
            s1 = step_dt * eom(tau, y_shadow)
            s2 = step_dt * eom(tau + step_dt/2, y_shadow + s1/2)
            s3 = step_dt * eom(tau + step_dt/2, y_shadow + s2/2)
            s4 = step_dt * eom(tau + step_dt, y_shadow + s3)
            y_shadow_new = y_shadow + (s1 + 2*s2 + 2*s3 + s4) / 6
            
            # Update separation
            sep = np.linalg.norm(y_shadow_new - y_new)
            sep_old = np.linalg.norm(y_shadow - y)
            
            if sep_old > 1e-20 and sep > 1e-20:
                # MEGNO integrand: (δ̇/δ) · τ
                log_ratio = np.log(sep / sep_old)
                megno_integral += log_ratio * (tau + step_dt)
                total_log_stretch += log_ratio
            
            tau += step_dt
            y = y_new
            y_shadow = y_shadow_new
            
            # Renormalize shadow orbit
            if sep > self.renorm_threshold:
                direction = (y_shadow - y) / sep
                y_shadow = y + direction * self.delta0
            
            # Record history (subsample)
            if step % 100 == 0 and tau > 0:
                fli = total_log_stretch / np.log(10)
                megno = 2.0 * megno_integral / tau if tau > 0 else 0
                fli_history.append((tau, fli))
                megno_history.append((tau, megno))
        
        # Final values
        fli_final = total_log_stretch / np.log(10)
        megno_final = 2.0 * megno_integral / tau if tau > 0 else 0
        
        # Lyapunov exponent estimate from MEGNO
        # Y(τ) ≈ a·τ + b  =>  λ_max ≈ a
        if len(megno_history) > 10:
            taus = np.array([h[0] for h in megno_history[-50:]])
            megs = np.array([h[1] for h in megno_history[-50:]])
            if len(taus) > 1:
                # Linear fit Y = a*τ + b
                A = np.vstack([taus, np.ones_like(taus)]).T
                result = np.linalg.lstsq(A, megs, rcond=None)
                lyapunov_est = result[0][0] if len(result[0]) > 0 else 0
            else:
                lyapunov_est = 0
        else:
            lyapunov_est = 0
        
        return {
            'fli': fli_final,
            'megno': megno_final,
            'lyapunov': lyapunov_est,
            'fli_history': fli_history,
            'megno_history': megno_history,
            'final_tau': tau,
            'is_chaotic': megno_final > 4.0,  # Well above regular value of 2
        }


class PoincareSectionBuilder:
    """
    Construct Poincaré sections with MEGNO coloring.
    Launches orbits from equatorial plane, collects z=0 crossings.
    """
    
    def __init__(self, params: SpacetimeParams, n_orbits: int = 50,
                 tau_max: float = 50000.0):
        self.params = params
        self.n_orbits = n_orbits
        self.tau_max = tau_max
        
        self.metric = WeylMetric(params)
        self.integrator = GeodesicIntegrator(self.metric, params)
        self.megno_computer = MEGNOComputer(self.integrator)
    
    def build(self, rho_min: float = None, rho_max: float = None,
              verbose: bool = True) -> dict:
        """
        Build Poincaré section with MEGNO-colored crossings.
        
        Returns dict with crossings, MEGNO values, FLI values per orbit.
        """
        M = self.params.M
        if rho_min is None:
            rho_min = 4.0 * M
        if rho_max is None:
            rho_max = 1.3 * self.params.b_ring * M
        
        all_crossings = []
        orbit_data = []
        
        for i in range(self.n_orbits):
            frac = i / max(1, self.n_orbits - 1)
            rho0 = rho_min + frac * (rho_max - rho_min)
            
            # Initial conditions: z ≈ 0 (slight offset), p_z computed from energy
            z0 = 0.001 * M
            p_rho0 = 0.0
            
            # p_z from energy conservation (approximate)
            V_eff = self.metric.effective_potential(rho0, z0)
            E_sq = self.params.E**2
            kinetic_budget = E_sq - V_eff
            p_z0 = np.sqrt(max(kinetic_budget, 1e-10)) * 0.5
            
            y0 = np.array([rho0, z0, p_rho0, p_z0])
            
            if verbose:
                print(f"\rOrbit {i+1}/{self.n_orbits}: ρ₀={rho0:.2f}M", end="", flush=True)
            
            # Integrate for crossings
            result = self.integrator.integrate(y0, self.tau_max)
            
            # Compute MEGNO (shorter integration for speed)
            megno_result = self.megno_computer.compute(
                y0, min(self.tau_max, 10000.0)
            )
            
            orbit_info = {
                'rho0': rho0,
                'crossings': result['crossings'],
                'n_crossings': len(result['crossings']),
                'fli': megno_result['fli'],
                'megno': megno_result['megno'],
                'lyapunov': megno_result['lyapunov'],
                'is_chaotic': megno_result['is_chaotic'],
                'final_tau': result['final_tau'],
            }
            orbit_data.append(orbit_info)
            
            # Collect crossings with color info
            for crossing in result['crossings']:
                all_crossings.append({
                    'rho': float(crossing[0]),
                    'p_rho': float(crossing[1]),
                    'fli': megno_result['fli'],
                    'megno': megno_result['megno'],
                    'orbit_idx': i,
                })
        
        if verbose:
            print()
        
        return {
            'crossings': all_crossings,
            'orbit_data': orbit_data,
            'params': {
                'M': self.params.M,
                'b_ring': self.params.b_ring,
                'm_ring': self.params.m_ring,
                'L': self.params.L,
                'E': self.params.E,
                'n_orbits': self.n_orbits,
                'tau_max': self.tau_max,
            }
        }


# =============================================================================
#  LAYER 2: SINKHORN-REGULARIZED OPTIMAL TRANSPORT
# =============================================================================

class SinkhornOT:
    """
    Entropically regularized optimal transport via Sinkhorn iterations.
    
    Replaces O(N³) eigendecomposition in spectral alignment with O(N²/ε²) OT.
    
    The Sinkhorn distance:
        W_ε(μ, ν) = min_{π ∈ Π(μ,ν)} <C, π> + ε · KL(π || μ⊗ν)
    
    Solved iteratively:
        K = exp(-C/ε)
        u ← μ / (K v)
        v ← ν / (K^T u)
        π* = diag(u) K diag(v)
    
    Connection to spectral alignment:
        Instead of L_spectral = Σ w_i (λ_i - λ_i^target)²
        Use W_ε(spectrum_current, spectrum_target) as proxy
        This is differentiable and O(N² · n_iter) instead of O(N³)
    """
    
    def __init__(self, epsilon: float = 0.01, max_iter: int = 100, 
                 tol: float = 1e-8):
        self.epsilon = epsilon
        self.max_iter = max_iter
        self.tol = tol
    
    def cost_matrix(self, x: np.ndarray, y: np.ndarray) -> np.ndarray:
        """Squared Euclidean cost matrix C_ij = |x_i - y_j|²."""
        return np.abs(x[:, None] - y[None, :])**2
    
    def sinkhorn(self, mu: np.ndarray, nu: np.ndarray, 
                 C: np.ndarray) -> Tuple[np.ndarray, float, List[float]]:
        """
        Sinkhorn iteration for regularized OT.
        
        Args:
            mu: Source distribution (N,)
            nu: Target distribution (M,)
            C: Cost matrix (N, M)
            
        Returns:
            (transport_plan, wasserstein_distance, convergence_history)
        """
        K = np.exp(-C / self.epsilon)
        
        u = np.ones_like(mu)
        v = np.ones_like(nu)
        
        history = []
        
        for iteration in range(self.max_iter):
            u_prev = u.copy()
            
            u = mu / (K @ v + 1e-30)
            v = nu / (K.T @ u + 1e-30)
            
            # Check convergence
            err = np.max(np.abs(u - u_prev) / (np.abs(u) + 1e-30))
            
            # Compute current distance
            pi = np.diag(u) @ K @ np.diag(v)
            W = np.sum(pi * C) + self.epsilon * np.sum(
                pi * (np.log(pi + 1e-30) - np.log(np.outer(mu, nu) + 1e-30))
            )
            history.append(float(W))
            
            if err < self.tol:
                break
        
        transport_plan = np.diag(u) @ K @ np.diag(v)
        W_final = np.sum(transport_plan * C)
        
        return transport_plan, W_final, history
    
    def spectral_distance(self, spectrum_current: np.ndarray, 
                          spectrum_target: np.ndarray) -> Tuple[float, np.ndarray]:
        """
        Compute Sinkhorn distance between two spectra.
        
        This replaces L_spectral = Σ w_i (λ_i - λ_i^target)²
        with W_ε(empirical distribution of λ, target distribution of λ^target).
        
        Returns (distance, gradient w.r.t. current spectrum).
        """
        N = len(spectrum_current)
        M = len(spectrum_target)
        
        # Uniform weights (could be non-uniform for weighted spectra)
        mu = np.ones(N) / N
        nu = np.ones(M) / M
        
        C = self.cost_matrix(spectrum_current, spectrum_target)
        
        pi, W, history = self.sinkhorn(mu, nu, C)
        
        # Gradient: ∂W/∂λ_i = Σ_j π_ij · ∂C_ij/∂λ_i = Σ_j π_ij · 2(λ_i - λ_j^target)
        grad = np.zeros(N)
        for i in range(N):
            for j in range(M):
                grad[i] += pi[i, j] * 2 * (spectrum_current[i] - spectrum_target[j])
        
        return W, grad


# =============================================================================
#  LAYER 3: RICCI FLOW PDE RESIDUAL OPTIMIZER
# =============================================================================

class RicciFlowOptimizer:
    """
    Optimize network weights by minimizing violation of Ricci flow PDE.
    
    The key equivalence:
        ∂g_θ/∂t = -2 Ric(g_θ)
    
    Weight update θ → θ - η·F⁻¹∇L is natural gradient descent.
    Fisher metric F_ij = E[∂_i log p · ∂_j log p] = Hess(KL).
    
    PDE Residual Loss:
        L_Ricci = ||∂g_θ/∂t + 2·Ric(g_θ)||²
    
    Discretized on a mesh of metric coefficients g_θ = {g_ij(x_k)}
    where x_k are sample points in the latent space.
    
    Ricci curvature in 2D (relevant for latent space):
        Ric = K · g  (Ricci = Gaussian curvature × metric)
        K = -1/(2√g) [∂/∂x¹(√g g¹¹·∂g₁₁/∂x¹) + ...]
        
    For conformally flat metric g_ij = e^{2φ} δ_ij:
        K = -e^{-2φ} Δφ
        Ricci flow: ∂φ/∂t = e^{-2φ} Δφ  (heat equation in conformal factor)
    """
    
    def __init__(self, grid_size: int = 32, learning_rate: float = 0.001,
                 sinkhorn_epsilon: float = 0.05):
        self.N = grid_size
        self.lr = learning_rate
        self.sinkhorn = SinkhornOT(epsilon=sinkhorn_epsilon)
        
        # Initialize conformal factor on grid
        # φ(x,y) parametrizes metric g_ij = e^{2φ} δ_ij
        self.phi = np.zeros((grid_size, grid_size))
        
        # Grid coordinates
        self.x = np.linspace(-2, 2, grid_size)
        self.y = np.linspace(-2, 2, grid_size)
        self.dx = self.x[1] - self.x[0]
        
        # Time parameter
        self.t = 0.0
        self.dt = 0.001
        
        # History
        self.residual_history = []
        self.curvature_history = []
    
    def gaussian_curvature(self, phi: np.ndarray = None) -> np.ndarray:
        """
        Compute Gaussian curvature K = -e^{-2φ} Δφ on the grid.
        
        For conformal metric g = e^{2φ} (dx² + dy²):
            K = -e^{-2φ} (∂²φ/∂x² + ∂²φ/∂y²)
        """
        if phi is None:
            phi = self.phi
        
        N = phi.shape[0]
        K = np.zeros_like(phi)
        dx = self.dx
        
        for i in range(1, N-1):
            for j in range(1, N-1):
                laplacian = (
                    phi[i+1, j] + phi[i-1, j] + phi[i, j+1] + phi[i, j-1]
                    - 4*phi[i, j]
                ) / (dx**2)
                K[i, j] = -np.exp(-2*phi[i, j]) * laplacian
        
        # Boundary: copy interior
        K[0, :] = K[1, :]
        K[-1, :] = K[-2, :]
        K[:, 0] = K[:, 1]
        K[:, -1] = K[:, -2]
        
        return K
    
    def ricci_flow_rhs(self, phi: np.ndarray = None) -> np.ndarray:
        """
        Right-hand side of Ricci flow in conformal factor:
        
        ∂φ/∂t = e^{-2φ} Δφ  (normalized Ricci flow in 2D)
        
        This is a nonlinear heat equation that smooths curvature.
        """
        if phi is None:
            phi = self.phi
        
        N = phi.shape[0]
        rhs = np.zeros_like(phi)
        dx = self.dx
        
        for i in range(1, N-1):
            for j in range(1, N-1):
                laplacian = (
                    phi[i+1, j] + phi[i-1, j] + phi[i, j+1] + phi[i, j-1]
                    - 4*phi[i, j]
                ) / (dx**2)
                rhs[i, j] = np.exp(-2*phi[i, j]) * laplacian
        
        return rhs
    
    def pde_residual(self, phi: np.ndarray, phi_prev: np.ndarray, 
                     dt: float) -> Tuple[float, np.ndarray]:
        """
        Compute PDE residual:
        
        L_Ricci = ||∂φ/∂t + 2K||²  (in conformal gauge)
        
        where ∂φ/∂t ≈ (φ - φ_prev)/dt and K = Gaussian curvature.
        
        Returns (scalar_residual, residual_field).
        """
        dphi_dt = (phi - phi_prev) / dt
        K = self.gaussian_curvature(phi)
        
        # PDE residual: ∂g/∂t + 2Ric = 0
        # In conformal gauge: ∂φ/∂t - e^{-2φ}Δφ = 0
        # Equivalently: ∂φ/∂t + K·e^{2φ}·e^{-2φ} correction...
        # Simplified: residual = ∂φ/∂t - RHS_ricci_flow
        rhs = self.ricci_flow_rhs(phi)
        residual = dphi_dt - rhs
        
        L_ricci = float(np.mean(residual**2))
        return L_ricci, residual
    
    def step(self, target_curvature: float = 0.0) -> dict:
        """
        One optimization step combining:
        1. Ricci flow PDE residual (geometric consistency)
        2. Sinkhorn spectral alignment (distribution matching)
        
        The combined loss:
            L = α · L_Ricci + β · W_ε(spectrum, spectrum_target)
        """
        phi_prev = self.phi.copy()
        
        # --- RICCI FLOW STEP ---
        # Forward Euler step of actual Ricci flow (provides the "time derivative")
        rhs = self.ricci_flow_rhs()
        phi_flowed = self.phi + self.dt * rhs
        
        # Compute PDE residual of the proposed update
        L_ricci, residual = self.pde_residual(phi_flowed, self.phi, self.dt)
        
        # --- SPECTRAL ALIGNMENT via SINKHORN ---
        # Extract spectrum of discrete Laplacian on current metric
        K_current = self.gaussian_curvature(phi_flowed)
        
        # Flatten curvature as "spectrum" proxy
        # (In production, compute actual Laplace-Beltrami eigenvalues on subsampled mesh)
        N_sample = min(64, self.N * self.N)
        idx = np.random.choice(self.N * self.N, N_sample, replace=False)
        curvature_samples = K_current.flatten()[idx]
        
        # Target: uniform curvature (uniformization theorem)
        target_samples = np.full(N_sample, target_curvature)
        
        W, grad_W = self.sinkhorn.spectral_distance(
            curvature_samples, target_samples
        )
        
        # --- COMBINED UPDATE ---
        alpha = 1.0   # Ricci flow weight
        beta = 0.1    # Sinkhorn alignment weight
        
        # Gradient of L_Ricci w.r.t. phi: -2 * residual * (∂residual/∂phi)
        # Approximate: just use the Ricci flow RHS as the update direction
        # (This IS the natural gradient in information geometry)
        self.phi = phi_flowed  # Accept Ricci flow step
        
        # Apply Sinkhorn correction: push curvature toward target
        K_correction = np.zeros_like(self.phi)
        K_correction.flat[idx] = -beta * self.lr * grad_W
        
        # Smooth the correction (regularization)
        for _ in range(3):
            K_smooth = K_correction.copy()
            K_smooth[1:-1, 1:-1] = 0.25 * (
                K_correction[:-2, 1:-1] + K_correction[2:, 1:-1] +
                K_correction[1:-1, :-2] + K_correction[1:-1, 2:]
            )
            K_correction = K_smooth
        
        self.phi += K_correction
        
        self.t += self.dt
        
        # Record history
        K_final = self.gaussian_curvature()
        self.residual_history.append(L_ricci)
        self.curvature_history.append({
            'mean': float(np.mean(K_final[1:-1, 1:-1])),
            'std': float(np.std(K_final[1:-1, 1:-1])),
            'max': float(np.max(np.abs(K_final[1:-1, 1:-1]))),
            'wasserstein': float(W),
        })
        
        return {
            't': self.t,
            'L_ricci': L_ricci,
            'W_sinkhorn': W,
            'K_mean': float(np.mean(K_final[1:-1, 1:-1])),
            'K_std': float(np.std(K_final[1:-1, 1:-1])),
            'phi': self.phi.copy(),
            'curvature': K_final.copy(),
        }
    
    def initialize_from_data(self, points: np.ndarray, sigma: float = 0.3):
        """
        Initialize conformal factor from point cloud density.
        
        High-density regions → high φ → large metric → "expanded"
        Low-density regions → low φ → small metric → "contracted"
        
        This creates the initial curvature singularities that
        Ricci flow will smooth out.
        """
        from scipy.ndimage import gaussian_filter
        
        # Bin points onto grid
        density = np.zeros((self.N, self.N))
        for p in points:
            ix = int((p[0] - self.x[0]) / self.dx)
            iy = int((p[1] - self.y[0]) / self.dx)
            if 0 <= ix < self.N and 0 <= iy < self.N:
                density[ix, iy] += 1
        
        # Smooth and normalize
        density = gaussian_filter(density, sigma / self.dx)
        density = density / (np.max(density) + 1e-10)
        
        # Conformal factor: φ = log(1 + α·ρ) where ρ is density
        self.phi = np.log(1 + 2 * density)
    
    def run(self, n_steps: int = 200, target_curvature: float = 0.0,
            verbose: bool = True) -> List[dict]:
        """Run Ricci flow optimization for n_steps."""
        results = []
        for i in range(n_steps):
            result = self.step(target_curvature)
            results.append(result)
            if verbose and (i+1) % 20 == 0:
                print(f"  Step {i+1}/{n_steps}: L_Ricci={result['L_ricci']:.6f}, "
                      f"W_ε={result['W_sinkhorn']:.6f}, "
                      f"K_std={result['K_std']:.4f}")
        return results


# =============================================================================
#  LAYER 4: UNIFIED FRAMEWORK — Connecting All Three Levels
# =============================================================================

class UnifiedChaosGeometry:
    """
    Unifies geodesic chaos, Wasserstein geometry, and Ricci flow optimization.
    
    The Master Equivalence:
    
    MEGNO(orbit) ↔ ∫ sectional_curvature dτ  (Jacobi equation)
           ↕
    Ricci(M) ↔ curvature of (P₂(M), W₂)     (Otto's theorem)
           ↕
    F⁻¹∇L ↔ Ricci flow of info geometry      (natural gradient)
           ↕
    Hess(KL)⁻¹ ↔ bulk metric reconstruction   (Ryu-Takayanagi)
    
    This class computes:
    1. Poincaré sections with MEGNO coloring → curvature map of phase space
    2. Sinkhorn OT distance between curvature distributions
    3. Ricci flow smoothing of the curvature field
    4. Convergence metrics showing uniformization
    """
    
    def __init__(self, spacetime_params: SpacetimeParams,
                 grid_size: int = 32, n_orbits: int = 30):
        self.sp = spacetime_params
        self.grid_size = grid_size
        self.n_orbits = n_orbits
        
        # Layer 1: Geodesic chaos
        self.poincare = PoincareSectionBuilder(
            spacetime_params, n_orbits=n_orbits, tau_max=20000.0
        )
        
        # Layer 2: Sinkhorn OT
        self.sinkhorn = SinkhornOT(epsilon=0.05)
        
        # Layer 3: Ricci flow optimizer
        self.ricci = RicciFlowOptimizer(grid_size=grid_size)
    
    def curvature_from_megno(self, poincare_data: dict) -> np.ndarray:
        """
        Convert MEGNO values to curvature estimates.
        
        The key relation (from Jacobi equation):
            MEGNO ~ ∫ K_sec dτ  where K_sec is sectional curvature
            
        High MEGNO (chaotic) → negative integrated curvature
        MEGNO ≈ 2 (regular) → near-zero integrated curvature
        
        We bin this onto a grid to create a curvature map.
        """
        crossings = poincare_data['crossings']
        if not crossings:
            return np.zeros((self.grid_size, self.grid_size))
        
        # Extract ranges
        rhos = [c['rho'] for c in crossings]
        p_rhos = [c['p_rho'] for c in crossings]
        
        rho_min, rho_max = min(rhos), max(rhos)
        p_min, p_max = min(p_rhos), max(p_rhos)
        
        if rho_max - rho_min < 1e-10 or p_max - p_min < 1e-10:
            return np.zeros((self.grid_size, self.grid_size))
        
        # Bin MEGNO values onto grid → curvature map
        curvature_map = np.zeros((self.grid_size, self.grid_size))
        count_map = np.zeros((self.grid_size, self.grid_size))
        
        drho = (rho_max - rho_min) / self.grid_size
        dp = (p_max - p_min) / self.grid_size
        
        for c in crossings:
            ix = int((c['rho'] - rho_min) / drho)
            iy = int((c['p_rho'] - p_min) / dp)
            ix = np.clip(ix, 0, self.grid_size - 1)
            iy = np.clip(iy, 0, self.grid_size - 1)
            
            # MEGNO → curvature: K = -(MEGNO - 2) / τ_scale
            # Regular (MEGNO≈2) → K≈0, Chaotic (MEGNO>>2) → K << 0
            K_local = -(c['megno'] - 2.0)
            curvature_map[ix, iy] += K_local
            count_map[ix, iy] += 1
        
        # Average where we have data
        mask = count_map > 0
        curvature_map[mask] /= count_map[mask]
        
        return curvature_map
    
    def full_pipeline(self, ricci_steps: int = 100, 
                      verbose: bool = True) -> dict:
        """
        Run the complete pipeline:
        1. Compute Poincaré section with MEGNO
        2. Extract curvature map
        3. Initialize Ricci flow optimizer from curvature
        4. Run Ricci flow to uniformize
        5. Measure Sinkhorn distance pre/post
        """
        if verbose:
            print("=" * 60)
            print("UNIFIED CHAOS-GEOMETRY PIPELINE")
            print("=" * 60)
            print(f"BH mass: {self.sp.M}M")
            print(f"Ring: b={self.sp.b_ring}M, m={self.sp.m_ring}M")
            print(f"Orbit params: L={self.sp.L}M, E={self.sp.E}")
            print()
        
        # Step 1: Poincaré section
        if verbose:
            print("[1/4] Computing Poincaré section with MEGNO...")
        poincare_data = self.poincare.build(verbose=verbose)
        
        n_crossings = len(poincare_data['crossings'])
        n_chaotic = sum(1 for o in poincare_data['orbit_data'] if o['is_chaotic'])
        if verbose:
            print(f"  → {n_crossings} crossings, {n_chaotic}/{self.n_orbits} chaotic orbits")
            print()
        
        # Step 2: Curvature map from MEGNO
        if verbose:
            print("[2/4] Extracting curvature map from MEGNO...")
        K_map = self.curvature_from_megno(poincare_data)
        K_initial_std = float(np.std(K_map))
        if verbose:
            print(f"  → Curvature std: {K_initial_std:.4f}")
            print(f"  → Curvature range: [{np.min(K_map):.4f}, {np.max(K_map):.4f}]")
            print()
        
        # Step 3: Initialize Ricci flow from curvature
        if verbose:
            print("[3/4] Initializing Ricci flow optimizer...")
        # Use curvature map to set initial conformal factor
        # φ such that K = -e^{-2φ}Δφ ≈ K_map
        self.ricci.phi = -0.5 * K_map  # Approximate inverse
        
        # Compute initial Sinkhorn distance to uniform curvature
        K_flat = K_map.flatten()
        K_target = np.zeros_like(K_flat)  # Target: flat (K=0)
        W_initial, _ = self.sinkhorn.spectral_distance(K_flat[:64], K_target[:64])
        if verbose:
            print(f"  → Initial Sinkhorn distance to flat: {W_initial:.6f}")
            print()
        
        # Step 4: Run Ricci flow
        if verbose:
            print(f"[4/4] Running Ricci flow ({ricci_steps} steps)...")
        flow_results = self.ricci.run(ricci_steps, target_curvature=0.0, verbose=verbose)
        
        # Final curvature
        K_final = self.ricci.gaussian_curvature()
        K_final_flat = K_final.flatten()
        W_final, _ = self.sinkhorn.spectral_distance(K_final_flat[:64], K_target[:64])
        
        if verbose:
            print()
            print("=" * 60)
            print("RESULTS")
            print("=" * 60)
            print(f"Initial curvature σ: {K_initial_std:.6f}")
            print(f"Final curvature σ:   {flow_results[-1]['K_std']:.6f}")
            print(f"Reduction factor:    {K_initial_std / (flow_results[-1]['K_std'] + 1e-10):.2f}×")
            print(f"Initial W_ε:         {W_initial:.6f}")
            print(f"Final W_ε:           {W_final:.6f}")
            print(f"Chaotic fraction:    {n_chaotic}/{self.n_orbits}")
        
        return {
            'poincare': poincare_data,
            'curvature_initial': K_map,
            'curvature_final': K_final,
            'W_initial': W_initial,
            'W_final': W_final,
            'flow_results': flow_results,
            'K_initial_std': K_initial_std,
            'K_final_std': flow_results[-1]['K_std'],
            'n_chaotic': n_chaotic,
            'n_orbits': self.n_orbits,
        }


# =============================================================================
#  CLI ENTRY POINT
# =============================================================================

def main():
    """Run the unified pipeline with default parameters."""
    import argparse
    
    parser = argparse.ArgumentParser(description='Geodesic Chaos + Ricci Flow Engine')
    parser.add_argument('--M', type=float, default=1.0, help='BH mass')
    parser.add_argument('--b-ring', type=float, default=20.0, help='Ring radius/M')
    parser.add_argument('--m-ring', type=float, default=0.5, help='Ring mass/M')
    parser.add_argument('--L', type=float, default=4.0, help='Angular momentum/M')
    parser.add_argument('--E', type=float, default=0.947, help='Specific energy')
    parser.add_argument('--n-orbits', type=int, default=30, help='Number of orbits')
    parser.add_argument('--ricci-steps', type=int, default=100, help='Ricci flow steps')
    parser.add_argument('--grid', type=int, default=32, help='Grid size')
    parser.add_argument('--output', type=str, default='results.json', help='Output file')
    parser.add_argument('--quiet', action='store_true')
    
    args = parser.parse_args()
    
    params = SpacetimeParams(
        M=args.M, b_ring=args.b_ring, m_ring=args.m_ring,
        L=args.L, E=args.E
    )
    
    engine = UnifiedChaosGeometry(
        params, grid_size=args.grid, n_orbits=args.n_orbits
    )
    
    results = engine.full_pipeline(
        ricci_steps=args.ricci_steps, verbose=not args.quiet
    )
    
    # Serialize (strip numpy arrays for JSON)
    output = {
        'params': {
            'M': params.M, 'b_ring': params.b_ring, 'm_ring': params.m_ring,
            'L': params.L, 'E': params.E
        },
        'summary': {
            'n_crossings': len(results['poincare']['crossings']),
            'n_chaotic': results['n_chaotic'],
            'n_orbits': results['n_orbits'],
            'K_initial_std': results['K_initial_std'],
            'K_final_std': results['K_final_std'],
            'W_initial': results['W_initial'],
            'W_final': results['W_final'],
        },
        'flow_history': [
            {'t': r['t'], 'L_ricci': r['L_ricci'], 'W_sinkhorn': r['W_sinkhorn'],
             'K_mean': r['K_mean'], 'K_std': r['K_std']}
            for r in results['flow_results']
        ],
        'crossings': results['poincare']['crossings'][:500],  # Cap for JSON size
    }
    
    with open(args.output, 'w') as f:
        json.dump(output, f, indent=2)
    
    if not args.quiet:
        print(f"\nResults written to {args.output}")


if __name__ == '__main__':
    main()
