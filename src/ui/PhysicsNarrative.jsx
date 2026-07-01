import React from 'react';

const boxStyle = {
  background: '#0a0a18',
  border: '1px solid #1a1a2e',
  borderRadius: '4px',
  padding: '16px',
  marginBottom: '12px',
};

const equationStyle = {
  fontFamily: 'serif',
  fontSize: '13px',
  color: '#ddccbb',
  padding: '4px 0',
  textAlign: 'center',
};

const descStyle = {
  fontSize: '10px',
  color: '#778899',
};

const domainLabel = (color) => ({
  color,
  fontSize: '10px',
  fontWeight: 600,
  marginBottom: '6px',
});

export default function PhysicsNarrative() {
  return (
    <div style={{ maxWidth: '780px', color: '#8899bb', fontSize: '11px', lineHeight: '1.8' }}>
      {/* Master Equivalence */}
      <div style={boxStyle}>
        <div style={{ color: '#aabbdd', fontSize: '13px', fontWeight: 600, marginBottom: '10px' }}>
          THE MASTER EQUIVALENCE
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 30px 1fr', gap: '8px', alignItems: 'start' }}>
          <div>
            <div style={domainLabel('#ff8844')}>GEODESIC DYNAMICS</div>
            <div style={descStyle}>Jacobi equation governs deviation:</div>
            <div style={equationStyle}>D²J/ds² + R(J, γ̇, γ̇, J) = 0</div>
            <div style={descStyle}>
              MEGNO = ∫ sectional curvature dτ
              <br />Chaotic orbit ↔ negative K_sec
              <br />Regular KAM torus ↔ K_sec ≥ 0
            </div>
          </div>
          <div style={{ textAlign: 'center', color: '#4466aa', fontSize: '18px', paddingTop: '30px' }}>⟺</div>
          <div>
            <div style={domainLabel('#44aaff')}>WASSERSTEIN GEOMETRY</div>
            <div style={descStyle}>Otto's theorem (2001):</div>
            <div style={{ ...equationStyle, fontSize: '12px' }}>K_sec(P₂(M), W₂) = Ric(M)</div>
            <div style={descStyle}>
              Curvature of Wasserstein space
              <br />= Ricci curvature of base manifold
              <br />Lott-Sturm-Villani: K-convexity of entropy
            </div>
          </div>
        </div>

        <div style={{ textAlign: 'center', color: '#4466aa', fontSize: '16px', margin: '8px 0' }}>⟺</div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 30px 1fr', gap: '8px', alignItems: 'start' }}>
          <div>
            <div style={domainLabel('#44ff88')}>NETWORK OPTIMIZATION</div>
            <div style={descStyle}>Fisher metric IS the Hessian of KL:</div>
            <div style={{ ...equationStyle, fontSize: '12px' }}>F_ij = Hess(KL) = E[∂ᵢlog p · ∂ⱼlog p]</div>
            <div style={descStyle}>
              Natural gradient Δθ = −F⁻¹∇L
              <br />= Ricci flow of info geometry
              <br />Weight update morphs latent metric
            </div>
          </div>
          <div style={{ textAlign: 'center', color: '#4466aa', fontSize: '18px', paddingTop: '30px' }}>⟺</div>
          <div>
            <div style={domainLabel('#ff44aa')}>BULK RECONSTRUCTION</div>
            <div style={descStyle}>Ryu-Takayanagi formula:</div>
            <div style={{ ...equationStyle, fontSize: '12px' }}>S(A) = Area(γ_A) / 4G_N</div>
            <div style={descStyle}>
              Learning F⁻¹ from data
              <br />= reconstructing bulk from boundary
              <br />Entropy → geometry inversion
            </div>
          </div>
        </div>
      </div>

      {/* Optimization Strategy */}
      <div style={boxStyle}>
        <div style={{ color: '#aabbdd', fontSize: '12px', fontWeight: 600, marginBottom: '10px' }}>
          PRACTICAL OPTIMIZATION: Avoiding O(N³)
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
          <div>
            <div style={{ color: '#ff4444', fontSize: '10px', fontWeight: 600, marginBottom: '4px' }}>
              ✕ NA\u00CFVE SPECTRAL LOSS
            </div>
            <div style={{
              fontFamily: 'serif', fontSize: '11px', color: '#cc8888',
              padding: '6px', background: '#1a0a0a', borderRadius: '3px', textAlign: 'center',
            }}>
              L = Σᵢ wᵢ(λᵢ − λᵢᵗᵃʳᵍᵉᵗ)²
            </div>
            <div style={{ fontSize: '9px', color: '#887777', marginTop: '4px' }}>
              Requires eigendecomposition of Laplacian at every step. O(N³) per batch. Crashes pipeline for N &gt; 1000.
            </div>
          </div>
          <div>
            <div style={{ color: '#44ff88', fontSize: '10px', fontWeight: 600, marginBottom: '4px' }}>
              ✓ SINKHORN + PDE RESIDUAL
            </div>
            <div style={{
              fontFamily: 'serif', fontSize: '11px', color: '#88ccaa',
              padding: '6px', background: '#0a1a0a', borderRadius: '3px', textAlign: 'center',
            }}>
              L = ‖∂g_θ/∂t + 2Ric(g_θ)‖² + β·W_ε
            </div>
            <div style={{ fontSize: '9px', color: '#778877', marginTop: '4px' }}>
              PDE residual: O(N) per sample point. Sinkhorn: O(N²/ε²) with entropic regularization. Incremental updates, no global eigensolve.
            </div>
          </div>
        </div>

        <div style={{ marginTop: '12px', borderTop: '1px solid #1a1a2e', paddingTop: '10px' }}>
          <div style={{ color: '#7788aa', fontSize: '10px', fontWeight: 600, marginBottom: '6px' }}>
            THE KEY INSIGHT
          </div>
          <div style={{ fontSize: '10px', color: '#778899', lineHeight: '1.7' }}>
            When you optimize a generative model, you transport mass (data) to match a target distribution.
            The kinetic energy of this optimal transport minimizes relative entropy. Treating network weights
            as time-<i>t</i> parameters in Ricci flow, updating weights structurally morphs the latent
            geometry — smoothing entropy gradients, flowing data away from curvature singularities into
            smooth, queryable distributions.
          </div>
          <div style={{ fontSize: '10px', color: '#778899', lineHeight: '1.7', marginTop: '6px' }}>
            The Sinkhorn approximation replaces exact eigendecomposition with entropically regularized OT.
            The PDE residual loss enforces Ricci flow consistency without computing the global Laplacian:
            discretize g_θ on a mesh, compute Ric via finite differences, minimize the flow equation violation
            incrementally per batch.
          </div>
        </div>
      </div>

      {/* Connection to MEGNO */}
      <div style={boxStyle}>
        <div style={{ color: '#aabbdd', fontSize: '12px', fontWeight: 600, marginBottom: '8px' }}>
          CHAOS → CURVATURE → FLOW → UNIFORMIZATION
        </div>
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          gap: '8px', padding: '10px 0', fontSize: '10px',
        }}>
          <div style={{ background: '#221a10', padding: '6px 10px', borderRadius: '3px', color: '#ff8844', textAlign: 'center' }}>
            MEGNO &gt; 2<br /><span style={{ fontSize: '8px', color: '#887766' }}>chaotic orbit</span>
          </div>
          <span style={{ color: '#4466aa' }}>→</span>
          <div style={{ background: '#1a1020', padding: '6px 10px', borderRadius: '3px', color: '#cc44aa', textAlign: 'center' }}>
            K_sec &lt; 0<br /><span style={{ fontSize: '8px', color: '#776688' }}>neg. curvature</span>
          </div>
          <span style={{ color: '#4466aa' }}>→</span>
          <div style={{ background: '#101a20', padding: '6px 10px', borderRadius: '3px', color: '#44aaff', textAlign: 'center' }}>
            Ricci flow<br /><span style={{ fontSize: '8px', color: '#667788' }}>∂g/∂t = −2Ric</span>
          </div>
          <span style={{ color: '#4466aa' }}>→</span>
          <div style={{ background: '#101a10', padding: '6px 10px', borderRadius: '3px', color: '#44ff88', textAlign: 'center' }}>
            K → const<br /><span style={{ fontSize: '8px', color: '#668877' }}>uniformized</span>
          </div>
        </div>
        <div style={{ fontSize: '9px', color: '#556677', textAlign: 'center', marginTop: '4px' }}>
          The Poincar\u00E9 section (Tab 1) maps phase space curvature. Ricci flow (Tab 2) smooths it. Both minimize the same functional.
        </div>
      </div>
    </div>
  );
}
