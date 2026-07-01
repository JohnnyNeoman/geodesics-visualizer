import React, { useState, useEffect, useRef, useCallback } from 'react';
import ParameterPanel from '../../core/ParameterPanel.jsx';
import AnimationTimeline from '../../core/AnimationTimeline.jsx';
import { spectral, inferno, viridis, spectralCSS } from '../../core/ColorMaps.js';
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

export function drawAttractor(ctx, W, H, data, colorMode) {
  if (colorMode == null) colorMode = data.colorMode;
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

  const { points, xMin, xMax, yMin, yMax } = data;
  if (points.length === 0) return;

  const xRange = xMax - xMin || 1;
  const yRange = yMax - yMin || 1;
  // Add 5% padding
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
    // Log scale
    for (let i = 0; i < densityGrid.length; i++) {
      densityGrid[i] = densityGrid[i] > 0 ? Math.log(densityGrid[i] + 1) / Math.log(maxDensity + 1) : 0;
    }
    maxDensity = 1;
  }

  // Find lyap range for color scaling
  let lyapMin = Infinity, lyapMax = -Infinity;
  for (const p of points) {
    if (p.lyap < lyapMin) lyapMin = p.lyap;
    if (p.lyap > lyapMax) lyapMax = p.lyap;
  }
  const lyapRange = lyapMax - lyapMin || 1;

  // Plot points
  for (const p of points) {
    const px = toX(p.x);
    const py = toY(p.y);

    let color;
    if (colorMode === 'lyapunov') {
      const t = Math.max(0, Math.min(1, (p.lyap - lyapMin) / lyapRange));
      color = spectral(t);
    } else if (colorMode === 'orbit-age') {
      color = inferno(p.age);
    } else if (colorMode === 'density') {
      const gw = 200, gh = 150;
      const gx = Math.floor(((p.x - x0) / xr) * (gw - 1));
      const gy = Math.floor(((p.y - y0) / yr) * (gh - 1));
      const d = (gx >= 0 && gx < gw && gy >= 0 && gy < gh) ? densityGrid[gy * gw + gx] : 0;
      color = viridis(d);
    } else {
      color = spectral(p.age);
    }

    ctx.fillStyle = `rgb(${color[0]},${color[1]},${color[2]})`;
    ctx.globalAlpha = 0.7;
    ctx.fillRect(px - 0.6, py - 0.6, 1.2, 1.2);
  }
  ctx.globalAlpha = 1;

  // Axes labels
  ctx.fillStyle = '#7788aa';
  ctx.font = "10px 'JetBrains Mono', monospace";
  ctx.textAlign = 'center';

  for (let i = 0; i <= 4; i++) {
    const val = x0 + (i / 4) * xr;
    ctx.fillText(val.toFixed(2), margin.left + (i / 4) * pw, margin.top + ph + 18);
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
  const paletteFn = colorMode === 'lyapunov' ? spectral
    : colorMode === 'density' ? viridis : inferno;
  for (let i = 0; i < barH; i++) {
    const [r, g, b] = paletteFn(1 - i / barH);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(barX, barY + i, 10, 1);
  }
  ctx.fillStyle = '#7788aa';
  ctx.font = '7px monospace';
  ctx.textAlign = 'left';
  if (colorMode === 'lyapunov') {
    ctx.fillText(`\u03BB=${lyapMax.toFixed(3)}`, barX - 8, barY - 4);
    ctx.fillText(`\u03BB=${lyapMin.toFixed(3)}`, barX - 8, barY + barH + 10);
  } else if (colorMode === 'density') {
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
  const lyapFinal = points.length > 0 ? points[points.length - 1].lyap : 0;
  ctx.fillText(
    `${points.length} pts \u00B7 \u03BB\u2081=${lyapFinal.toFixed(4)} \u00B7 ${colorMode}`,
    margin.left, H - 4
  );
}

export function drawParameterSpace(ctx, W, H, data, curA, curB) {
  const margin = { left: 55, right: 25, top: 25, bottom: 45 };
  const pw = W - margin.left - margin.right;
  const ph = H - margin.top - margin.bottom;

  ctx.fillStyle = '#0b0b0e';
  ctx.fillRect(0, 0, W, H);

  const { grid, width, height, aMin, aMax, bMin, bMax } = data;

  // Blit parameter space as image
  const imgData = ctx.createImageData(width, height);
  for (let i = 0; i < grid.length; i++) {
    const v = grid[i];
    let r, g, b;
    if (v >= 0) {
      // Escaped — use inferno for escape time
      [r, g, b] = inferno(v);
    } else if (v > -0.2) {
      // Converged to fixed point/cycle — dark blue
      r = 10; g = 20; b = 60;
    } else {
      // Chaotic — magenta-purple scale
      const s = Math.min(1, Math.abs(v + 0.5));
      r = Math.round(80 + 100 * s);
      g = Math.round(20 + 30 * s);
      b = Math.round(120 + 80 * s);
    }
    imgData.data[i * 4] = r;
    imgData.data[i * 4 + 1] = g;
    imgData.data[i * 4 + 2] = b;
    imgData.data[i * 4 + 3] = 255;
  }

  // Draw to offscreen then scale
  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;
  offscreen.getContext('2d').putImageData(imgData, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(offscreen, margin.left, margin.top, pw, ph);

  // Axes
  ctx.fillStyle = '#7788aa';
  ctx.font = "10px 'JetBrains Mono', monospace";
  ctx.textAlign = 'center';

  for (let i = 0; i <= 4; i++) {
    const aVal = aMin + (i / 4) * (aMax - aMin);
    ctx.fillText(aVal.toFixed(1), margin.left + (i / 4) * pw, margin.top + ph + 18);
  }
  ctx.fillText('a', margin.left + pw / 2, margin.top + ph + 36);

  ctx.save();
  ctx.translate(14, margin.top + ph / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.fillText('b', 0, 0);
  ctx.restore();

  for (let i = 0; i <= 4; i++) {
    const bVal = bMin + (i / 4) * (bMax - bMin);
    ctx.fillText(bVal.toFixed(1), margin.left - 10, margin.top + ph - (i / 4) * ph + 4);
  }

  // Legend
  ctx.fillStyle = '#556677';
  ctx.font = '9px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('param space \u00B7 blue=periodic \u00B7 magenta=chaotic \u00B7 warm=diverge', margin.left, H - 4);

  // Crosshair at current (a, b) position
  if (curA !== undefined && curB !== undefined) {
    const crossX = margin.left + ((curA - aMin) / (aMax - aMin)) * pw;
    const crossY = margin.top + ph - ((curB - bMin) / (bMax - bMin)) * ph;

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.7;
    ctx.setLineDash([3, 3]);

    ctx.beginPath();
    ctx.moveTo(crossX, margin.top);
    ctx.lineTo(crossX, margin.top + ph);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(margin.left, crossY);
    ctx.lineTo(margin.left + pw, crossY);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(crossX, crossY, 3, 0, 2 * Math.PI);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = '9px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`(${curA.toFixed(3)}, ${curB.toFixed(3)})`, crossX + 6, crossY - 6);
  }
}

// Film render contract — Hénon has TWO compute modes (attractor vs parameter
// space) selected by colorMode, with non-standard worker message types. The
// raw render dispatches on the returned data shape (grid => param space).
export function createFilmContract() {
  const compute = makeWorkerCompute(
    () => new Worker(new URL('./HenonCompute.js', import.meta.url), { type: 'module' }),
    null,
    {
      buildMessage: (params) =>
        params.colorMode === 'parameter-space'
          ? { type: 'computeParameterSpace', params }
          : { type: 'computeAttractor', params },
    }
  );
  return {
    id: 'henon',
    needsResolution: false,
    async computeAsync(params, ctx) { return compute.run(params, ctx); },
    draw(c, W, H, data, params) {
      if (data && data.grid) drawParameterSpace(c, W, H, data, params.a, params.b);
      else drawAttractor(c, W, H, data, params.colorMode);
    },
    dispose() { compute.dispose(); },
  };
}

export default function HenonModule({ PhysicsNarrative }) {
  const [params, setParams] = useState({
    a: config.parameters[0].default,
    b: config.parameters[1].default,
    iterations: config.parameters[2].default,
    colorMode: config.parameters[3].default,
  });
  const [computing, setComputing] = useState(false);
  const [attractorData, setAttractorData] = useState(null);
  const [paramSpaceData, setParamSpaceData] = useState(null);

  const canvasRef = useRef(null);
  const workerRef = useRef(null);
  const filmContractRef = useRef(null);
  if (!filmContractRef.current) filmContractRef.current = createFilmContract();
  useEffect(() => () => filmContractRef.current?.dispose(), []);

  useEffect(() => {
    workerRef.current = new Worker(
      new URL('./HenonCompute.js', import.meta.url),
      { type: 'module' }
    );

    workerRef.current.onmessage = (e) => {
      if (e.data.type === 'attractorResult') {
        setAttractorData(e.data.data);
        setComputing(false);
      }
      if (e.data.type === 'parameterSpaceResult') {
        setParamSpaceData(e.data.data);
        setComputing(false);
      }
    };

    return () => { workerRef.current?.terminate(); };
  }, []);

  const compute = useCallback(() => {
    setComputing(true);
    if (params.colorMode === 'parameter-space') {
      workerRef.current?.postMessage({
        type: 'computeParameterSpace',
        params,
      });
    } else {
      workerRef.current?.postMessage({
        type: 'computeAttractor',
        params,
      });
    }
  }, [params]);

  // Auto-compute on mount
  useEffect(() => { compute(); }, []);

  // Render to canvas when data changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;

    if (params.colorMode === 'parameter-space' && paramSpaceData) {
      drawParameterSpace(ctx, W, H, paramSpaceData, params.a, params.b);
    } else if (attractorData) {
      drawAttractor(ctx, W, H, attractorData, params.colorMode);
    }

    // Post-processing
    if (params.blur > 0) boxBlur(ctx, W, H, params.blur);
    if (params.bloom > 0) bloom(ctx, W, H, 128, Math.round(params.bloom * 2), params.bloom / 5);
  }, [attractorData, paramSpaceData, params.colorMode, params.a, params.b]);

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
          <div style={{ color: '#6677aa', marginBottom: '4px', fontSize: '9px' }}>
            H\u00C9NON MAP
          </div>
          <div>x' = 1 - ax\u00B2 + y</div>
          <div>y' = bx</div>
          <div style={{ marginTop: '4px', color: '#445566' }}>
            det(J) = -b (area {Math.abs(params.b) === 1 ? 'preserving' : 'contracting'})
          </div>
          <div style={{ color: '#445566' }}>
            \u03BB\u2081 via tangent-map QR
          </div>
          <div style={{ marginTop: '6px', color: '#445566', borderTop: '1px solid #1e1e22', paddingTop: '4px' }}>
            {params.colorMode === 'parameter-space'
              ? 'Blue = stable cycles, magenta = chaos, warm = divergent.'
              : `Coloring: ${params.colorMode}. Classic attractor at a=1.4, b=0.3.`}
          </div>
        </div>
      </ParameterPanel>
    </div>
  );
}
