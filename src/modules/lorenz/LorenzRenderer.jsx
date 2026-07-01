import React, { useState, useEffect, useRef, useCallback } from 'react';
import ParameterPanel from '../../core/ParameterPanel.jsx';
import AnimationTimeline from '../../core/AnimationTimeline.jsx';
import { spectral, inferno, viridis } from '../../core/ColorMaps.js';
import { boxBlur, bloom } from '../../core/PostProcess.js';
import { makeWorkerCompute } from '../../core/filmWorker.js';
import config from './config.js';

const infoBoxStyle = {
  background: '#0e0e11',
  border: '1px solid #1e1e22',
  borderRadius: '3px',
  padding: '8px',
  fontSize: '8px',
  color: '#556677',
  lineHeight: '1.6',
};

export function drawAttractor(ctx, W, H, data) {
  const margin = { left: 30, right: 30, top: 25, bottom: 30 };
  const pw = W - margin.left - margin.right;
  const ph = H - margin.top - margin.bottom;

  ctx.fillStyle = '#0b0b0e';
  ctx.fillRect(0, 0, W, H);

  const { projected, depths, velocities, bounds, validSteps, colorMode } = data;
  if (validSteps < 2) return;

  const { xMin, xMax, yMin, yMax } = bounds;
  const xRange = xMax - xMin || 1;
  const yRange = yMax - yMin || 1;
  const xPad = xRange * 0.05;
  const yPad = yRange * 0.05;
  const x0 = xMin - xPad, x1 = xMax + xPad;
  const y0 = yMin - yPad, y1 = yMax + yPad;
  const xr = x1 - x0, yr = y1 - y0;

  const toX = (x) => margin.left + ((x - x0) / xr) * pw;
  const toY = (y) => margin.top + ph - ((y - y0) / yr) * ph;

  // Draw as connected line segments with color variation
  const paletteFn = colorMode === 'velocity' ? inferno
    : colorMode === 'z-depth' ? viridis : spectral;

  // Skip first 500 points (transient)
  const skip = Math.min(500, Math.floor(validSteps * 0.05));

  for (let i = skip + 1; i < validSteps; i++) {
    const px0 = projected[(i - 1) * 2];
    const py0 = projected[(i - 1) * 2 + 1];
    const px1 = projected[i * 2];
    const py1 = projected[i * 2 + 1];

    let t;
    if (colorMode === 'velocity') {
      t = velocities[i];
    } else if (colorMode === 'z-depth') {
      t = depths[i];
    } else {
      t = (i - skip) / (validSteps - skip);
    }

    const [r, g, b] = paletteFn(t);
    ctx.strokeStyle = `rgba(${r},${g},${b},0.7)`;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(toX(px0), toY(py0));
    ctx.lineTo(toX(px1), toY(py1));
    ctx.stroke();
  }

  // Stats
  ctx.fillStyle = '#556677';
  ctx.font = '9px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(
    `${validSteps} steps \u00B7 ${colorMode || 'velocity'} \u00B7 Lorenz attractor`,
    margin.left, H - 6
  );
}

// Film render contract. Trajectory is deterministic given IC + params (fixed
// IC in LorenzCompute), so frames are reproducible. Scout halves the step
// count for speed; Final integrates the full trajectory.
export function createFilmContract() {
  const compute = makeWorkerCompute(
    () => new Worker(new URL('./LorenzCompute.js', import.meta.url), { type: 'module' }),
    (params, ctx) => ({
      sigma: params.sigma, rho: params.rho, beta: params.beta,
      dt: params.dt,
      steps: ctx && ctx.tier === 'scout' ? Math.round(params.steps * 0.5) : params.steps,
      rotX: params.rotX, rotZ: params.rotZ,
      colorMode: params.colorMode,
    })
  );
  return {
    id: 'lorenz',
    needsResolution: false,
    getQualityProfile() {
      return { scout: { iterScale: 0.5 }, final: { iterScale: 1.0 } };
    },
    async computeAsync(params, ctx) { return compute.run(params, ctx); },
    draw(c, W, H, data) { drawAttractor(c, W, H, data); },
    dispose() { compute.dispose(); },
  };
}

export default function LorenzModule({ PhysicsNarrative }) {
  const [params, setParams] = useState(() => {
    const p = {};
    for (const param of config.parameters) {
      p[param.key] = param.default !== undefined ? param.default
        : (param.options ? param.options[0] : 0);
    }
    return p;
  });
  const [computing, setComputing] = useState(false);
  const [data, setData] = useState(null);

  const canvasRef = useRef(null);
  const workerRef = useRef(null);
  const filmContractRef = useRef(null);
  if (!filmContractRef.current) filmContractRef.current = createFilmContract();
  useEffect(() => () => filmContractRef.current?.dispose(), []);

  useEffect(() => {
    workerRef.current = new Worker(
      new URL('./LorenzCompute.js', import.meta.url),
      { type: 'module' }
    );
    workerRef.current.onmessage = (e) => {
      if (e.data.type === 'result') {
        setData(e.data.data);
        setComputing(false);
      }
    };
    return () => { workerRef.current?.terminate(); };
  }, []);

  const compute = useCallback(() => {
    setComputing(true);
    workerRef.current?.postMessage({ type: 'compute', params });
  }, [params]);

  useEffect(() => { compute(); }, []);

  useEffect(() => {
    if (!data) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    drawAttractor(ctx, W, H, data);

    // Post-processing
    if (params.blur > 0) boxBlur(ctx, W, H, params.blur);
    if (params.bloom > 0) bloom(ctx, W, H, 128, Math.round(params.bloom * 2), params.bloom / 5);
  }, [data]);

  // Re-render when rotation changes (without recomputing)
  useEffect(() => {
    if (!data) return;
    // Rotation requires recompute since projection is done in worker
    // This is intentional — compute is needed to re-project
  }, [params.rotX, params.rotZ]);

  const handleParamChange = (key, value) => {
    setParams(prev => ({ ...prev, [key]: value }));
  };

  return (
    <div style={{ display: 'flex', gap: '12px', height: '100%' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <canvas
          ref={canvasRef}
          width={700}
          height={480}
          style={{ width: '100%', borderRadius: '4px', border: '1px solid #1e1e22' }}
        />
        <AnimationTimeline
          parameters={config.parameters}
          values={params}
          onValuesChange={handleParamChange}
          onCompute={compute}
          canvasRef={canvasRef}
          moduleId={config.id}
          filmContract={filmContractRef.current}
          motionPresets={config.motionPresets}
        />
      </div>
      <ParameterPanel
        parameters={config.parameters}
        values={params}
        onChange={handleParamChange}
        presets={config.presets}
        onCompute={compute}
        computing={computing}
      >
        <div style={infoBoxStyle}>
          <div style={{ color: '#6677aa', marginBottom: '4px', fontSize: '9px' }}>LORENZ SYSTEM</div>
          <div>dx/dt = {'\u03C3'}(y - x)</div>
          <div>dy/dt = x({'\u03C1'} - z) - y</div>
          <div>dz/dt = xy - {'\u03B2'}z</div>
          <div style={{ marginTop: '4px', color: '#445566' }}>
            RK4 integration \u00B7 dt={params.dt}
          </div>
          <div style={{ color: '#445566' }}>
            Hausdorff dim \u2248 2.06
          </div>
          <div style={{ marginTop: '6px', color: '#445566', borderTop: '1px solid #1e1e22', paddingTop: '4px' }}>
            Dissipative chaos: volume contracts at rate -(σ+1+β). Two unstable fixed points create the butterfly wings.
          </div>
        </div>
      </ParameterPanel>
    </div>
  );
}
