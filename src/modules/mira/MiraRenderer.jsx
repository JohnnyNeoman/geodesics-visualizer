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
  const margin = { left: 55, right: 25, top: 25, bottom: 45 };
  const pw = W - margin.left - margin.right;
  const ph = H - margin.top - margin.bottom;

  ctx.fillStyle = '#0b0b0e';
  ctx.fillRect(0, 0, W, H);

  // Grid
  ctx.strokeStyle = '#161618';
  ctx.lineWidth = 0.5;
  for (let i = 0; i <= 8; i++) {
    const x = margin.left + (i / 8) * pw;
    const y = margin.top + (i / 8) * ph;
    ctx.beginPath(); ctx.moveTo(x, margin.top); ctx.lineTo(x, margin.top + ph); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(margin.left, y); ctx.lineTo(margin.left + pw, y); ctx.stroke();
  }

  const { points, xMin, xMax, yMin, yMax, colorMode } = data;
  if (points.length === 0) return;

  const xRange = xMax - xMin || 1;
  const yRange = yMax - yMin || 1;
  const xPad = xRange * 0.05;
  const yPad = yRange * 0.05;
  const x0 = xMin - xPad, x1 = xMax + xPad;
  const y0 = yMin - yPad, y1 = yMax + yPad;
  const xr = x1 - x0, yr = y1 - y0;

  const toX = x => margin.left + ((x - x0) / xr) * pw;
  const toY = y => margin.top + ph - ((y - y0) / yr) * ph;

  // Density grid for density coloring
  let densityGrid = null;
  let maxDensity = 1;
  if (colorMode === 'density') {
    const gw = 200, gh = 150;
    densityGrid = new Float32Array(gw * gh);
    for (const p of points) {
      const gx = Math.floor(((p.x - x0) / xr) * (gw - 1));
      const gy = Math.floor(((p.y - y0) / yr) * (gh - 1));
      if (gx >= 0 && gx < gw && gy >= 0 && gy < gh) {
        densityGrid[gy * gw + gx]++;
      }
    }
    for (let i = 0; i < densityGrid.length; i++) {
      if (densityGrid[i] > maxDensity) maxDensity = densityGrid[i];
    }
    for (let i = 0; i < densityGrid.length; i++) {
      densityGrid[i] = densityGrid[i] > 0 ? Math.log(densityGrid[i] + 1) / Math.log(maxDensity + 1) : 0;
    }
  }

  for (const p of points) {
    const px = toX(p.x);
    const py = toY(p.y);

    let color;
    if (colorMode === 'density') {
      const gw = 200, gh = 150;
      const gx = Math.floor(((p.x - x0) / xr) * (gw - 1));
      const gy = Math.floor(((p.y - y0) / yr) * (gh - 1));
      const d = (gx >= 0 && gx < gw && gy >= 0 && gy < gh) ? densityGrid[gy * gw + gx] : 0;
      color = viridis(d);
    } else {
      color = inferno(p.age);
    }

    ctx.fillStyle = `rgb(${color[0]},${color[1]},${color[2]})`;
    ctx.globalAlpha = 0.6;
    ctx.fillRect(px - 0.5, py - 0.5, 1, 1);
  }
  ctx.globalAlpha = 1;

  // Axes labels
  ctx.fillStyle = '#7788aa';
  ctx.font = "10px 'JetBrains Mono', monospace";
  ctx.textAlign = 'center';

  for (let i = 0; i <= 4; i++) {
    const val = x0 + (i / 4) * xr;
    ctx.fillText(val.toFixed(1), margin.left + (i / 4) * pw, margin.top + ph + 18);
  }
  ctx.fillText('x', margin.left + pw / 2, margin.top + ph + 36);

  ctx.save();
  ctx.translate(14, margin.top + ph / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('y', 0, 0);
  ctx.restore();

  // Color bar
  const barX = W - 18;
  const barH = ph * 0.6;
  const barY = margin.top + (ph - barH) / 2;
  const paletteFn = colorMode === 'density' ? viridis : inferno;
  for (let i = 0; i < barH; i++) {
    const [r, g, b] = paletteFn(1 - i / barH);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(barX, barY + i, 10, 1);
  }
  ctx.fillStyle = '#7788aa';
  ctx.font = '7px monospace';
  ctx.textAlign = 'left';
  if (colorMode === 'density') {
    ctx.fillText('high', barX - 2, barY - 4);
    ctx.fillText('low', barX - 2, barY + barH + 10);
  } else {
    ctx.fillText('late', barX - 2, barY - 4);
    ctx.fillText('early', barX - 6, barY + barH + 10);
  }

  // Stats
  ctx.fillStyle = '#556677';
  ctx.font = '9px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(
    `${points.length} pts \u00B7 ${colorMode} \u00B7 Mira map`,
    margin.left, H - 4
  );
}

// Film render contract — deterministic discrete map, resolution-independent
// point render (bigger canvas => denser, crisper attractor).
export function createFilmContract() {
  const compute = makeWorkerCompute(
    () => new Worker(new URL('./MiraCompute.js', import.meta.url), { type: 'module' })
  );
  return {
    id: 'mira',
    needsResolution: false,
    async computeAsync(params, ctx) { return compute.run(params, ctx); },
    draw(c, W, H, data) { drawAttractor(c, W, H, data); },
    dispose() { compute.dispose(); },
  };
}

export default function MiraModule({ PhysicsNarrative }) {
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
      new URL('./MiraCompute.js', import.meta.url),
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
          <div style={{ color: '#6677aa', marginBottom: '4px', fontSize: '9px' }}>GUMOWSKI-MIRA MAP</div>
          <div>x' = by + F(x)</div>
          <div>y' = -x + F(x')</div>
          <div>F(x) = ax + 2(1-a)x{'\u00B2'}/(1+x{'\u00B2'})</div>
          <div style={{ marginTop: '4px', color: '#445566' }}>
            b={params.b.toFixed(3)} ({Math.abs(params.b - 1) < 0.001 ? 'area-preserving' : 'dissipative'})
          </div>
          <div style={{ marginTop: '6px', color: '#445566', borderTop: '1px solid #1e1e22', paddingTop: '4px' }}>
            The Mira map produces elaborate fractal structures from a rational nonlinearity. At b=1 it is symplectic.
          </div>
        </div>
      </ParameterPanel>
    </div>
  );
}
