import React, { useState, useEffect, useRef, useCallback } from 'react';
import ParameterPanel from '../../core/ParameterPanel.jsx';
import AnimationTimeline from '../../core/AnimationTimeline.jsx';
import { spectral, viridis, plasma, chern as chernColor } from '../../core/ColorMaps.js';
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

// Blit an RGB Uint8 grid (gw x gh) into a rect, flipping Y so that increasing
// grid-row maps to UP on screen (energy / flux increase upward).
function blitRGBGrid(ctx, grid, gw, gh, x, y, w, h) {
  const img = ctx.createImageData(gw, gh);
  for (let gy = 0; gy < gh; gy++) {
    const sy = gh - 1 - gy; // flip
    for (let gx = 0; gx < gw; gx++) {
      const s = (sy * gw + gx) * 3;
      const d = (gy * gw + gx) * 4;
      img.data[d] = grid[s]; img.data[d + 1] = grid[s + 1]; img.data[d + 2] = grid[s + 2]; img.data[d + 3] = 255;
    }
  }
  const oc = document.createElement('canvas');
  oc.width = gw; oc.height = gh;
  oc.getContext('2d').putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(oc, x, y, w, h);
}

function chernLegend(ctx, x, y) {
  ctx.font = "9px 'JetBrains Mono', monospace";
  ctx.textAlign = 'left';
  const items = [['#3a64dc', 'C < 0'], ['#ecebe4', 'C = 0'], ['#d9572a', 'C > 0']];
  for (let i = 0; i < items.length; i++) {
    ctx.fillStyle = items[i][0];
    ctx.fillRect(x, y + i * 13, 9, 9);
    ctx.fillStyle = '#8899aa';
    ctx.fillText(items[i][1], x + 14, y + i * 13 + 8);
  }
}

// The colored Hofstadter butterfly: energy spectrum with gaps tinted by Chern.
function drawChern(ctx, W, H, data) {
  const margin = { left: 55, right: 90, top: 25, bottom: 45 };
  const pw = W - margin.left - margin.right;
  const ph = H - margin.top - margin.bottom;
  ctx.fillStyle = '#0b0b0e';
  ctx.fillRect(0, 0, W, H);
  blitRGBGrid(ctx, data.chernGrid, data.gw, data.gh, margin.left, margin.top, pw, ph);

  ctx.strokeStyle = '#2a2a33'; ctx.lineWidth = 1;
  ctx.strokeRect(margin.left, margin.top, pw, ph);

  ctx.fillStyle = '#7788aa'; ctx.font = "10px 'JetBrains Mono', monospace"; ctx.textAlign = 'center';
  for (let i = 0; i <= 4; i++) ctx.fillText((i / 4).toFixed(2), margin.left + (i / 4) * pw, margin.top + ph + 18);
  ctx.fillText('\u03B1 = p/q  (magnetic flux)', margin.left + pw / 2, margin.top + ph + 36);
  ctx.save(); ctx.translate(14, margin.top + ph / 2); ctx.rotate(-Math.PI / 2);
  ctx.fillText('\u03B5  (energy, \u22124\u20264)', 0, 0); ctx.restore();
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) ctx.fillText((-4 + i * 2).toFixed(0), margin.left - 4, margin.top + ph - (i / 4) * ph + 4);

  chernLegend(ctx, margin.left + pw + 14, margin.top + 6);
  ctx.fillStyle = '#556677'; ctx.font = '9px monospace'; ctx.textAlign = 'left';
  ctx.fillText(`Chern-coloured butterfly \u00B7 q\u2264${data.maxQ} \u00B7 ${data.nGaps} gaps \u00B7 \u03BB=${data.lambda}`, margin.left, H - 4);
}

// The Wannier phase diagram: filling (electron density) vs flux, Chern-coloured.
function drawWannier(ctx, W, H, data) {
  const margin = { left: 55, right: 90, top: 25, bottom: 45 };
  const pw = W - margin.left - margin.right;
  const ph = H - margin.top - margin.bottom;
  ctx.fillStyle = '#0b0b0e';
  ctx.fillRect(0, 0, W, H);
  blitRGBGrid(ctx, data.wannierGrid, data.gw, data.gh, margin.left, margin.top, pw, ph);

  ctx.strokeStyle = '#2a2a33'; ctx.lineWidth = 1;
  ctx.strokeRect(margin.left, margin.top, pw, ph);

  ctx.fillStyle = '#7788aa'; ctx.font = "10px 'JetBrains Mono', monospace"; ctx.textAlign = 'center';
  for (let i = 0; i <= 4; i++) ctx.fillText((i / 4).toFixed(2), margin.left + (i / 4) * pw, margin.top + ph + 18);
  ctx.fillText('n / n\u2080  (electron density)', margin.left + pw / 2, margin.top + ph + 36);
  ctx.save(); ctx.translate(14, margin.top + ph / 2); ctx.rotate(-Math.PI / 2);
  ctx.fillText('\u03B1  (magnetic flux)', 0, 0); ctx.restore();
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) ctx.fillText((i / 4).toFixed(2), margin.left - 4, margin.top + ph - (i / 4) * ph + 4);

  chernLegend(ctx, margin.left + pw + 14, margin.top + 6);
  ctx.fillStyle = '#556677'; ctx.font = '9px monospace'; ctx.textAlign = 'left';
  ctx.fillText(`Wannier phase diagram \u00B7 n/n\u2080 = S + T\u03B1 \u00B7 q\u2264${data.maxQ} \u00B7 ${data.nLines} gaps`, margin.left, H - 4);
}

export function drawButterfly(ctx, W, H, data, params) {
  const colorMode = (params && params.colorMode) || data.mode || 'density';
  if (data.mode === 'chern' || colorMode === 'chern') return drawChern(ctx, W, H, data);
  if (data.mode === 'wannier' || colorMode === 'wannier') return drawWannier(ctx, W, H, data);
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

  if (colorMode === 'density' || colorMode === 'gplot' || data.gplot) {
    // Render density grid as image (gplot = high-resolution fractal Gplot)
    const { densityGrid, densityW, densityH } = data;
    const imgData = ctx.createImageData(densityW, densityH);
    for (let i = 0; i < densityW * densityH; i++) {
      const v = densityGrid[i];
      const [r, g, b] = plasma(v);
      // Flip y for correct orientation
      const gy = Math.floor(i / densityW);
      const gx = i % densityW;
      const flipped = (densityH - 1 - gy) * densityW + gx;
      imgData.data[flipped * 4] = r;
      imgData.data[flipped * 4 + 1] = g;
      imgData.data[flipped * 4 + 2] = b;
      imgData.data[flipped * 4 + 3] = 255;
    }
    const offscreen = document.createElement('canvas');
    offscreen.width = densityW;
    offscreen.height = densityH;
    offscreen.getContext('2d').putImageData(imgData, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(offscreen, margin.left, margin.top, pw, ph);
  } else {
    // Point-based rendering
    const { points, eMin, eMax } = data;
    const eRange = eMax - eMin || 1;

    // Find lyap range for color scaling
    let lyapMin = Infinity, lyapMax = -Infinity;
    if (colorMode === 'lyapunov') {
      for (const p of points) {
        if (p.lyap < lyapMin) lyapMin = p.lyap;
        if (p.lyap > lyapMax) lyapMax = p.lyap;
      }
    }
    const lyapRange = lyapMax - lyapMin || 1;

    for (const p of points) {
      const px = margin.left + p.alpha * pw;
      const py = margin.top + ph - ((p.E - eMin) / eRange) * ph;

      let color;
      if (colorMode === 'lyapunov') {
        const t = Math.max(0, Math.min(1, (p.lyap - lyapMin) / lyapRange));
        color = spectral(t);
      } else {
        // Chern mode: color by approximate gap index
        const bandIdx = Math.floor(((p.E - eMin) / eRange) * 8);
        color = chernColor(bandIdx);
      }

      ctx.fillStyle = `rgba(${color[0]},${color[1]},${color[2]},0.6)`;
      ctx.fillRect(px - 0.3, py - 0.3, 0.6, 0.6);
    }
  }

  // Axes
  ctx.fillStyle = '#7788aa';
  ctx.font = "10px 'JetBrains Mono', monospace";
  ctx.textAlign = 'center';

  for (let i = 0; i <= 4; i++) {
    ctx.fillText((i / 4).toFixed(2), margin.left + (i / 4) * pw, margin.top + ph + 18);
  }
  ctx.fillText('\u03B1 (flux)', margin.left + pw / 2, margin.top + ph + 36);

  ctx.save();
  ctx.translate(14, margin.top + ph / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('E (energy)', 0, 0);
  ctx.restore();

  for (let i = 0; i <= 4; i++) {
    const E = data.eMin + (i / 4) * (data.eMax - data.eMin);
    ctx.textAlign = 'right';
    ctx.fillText(E.toFixed(1), margin.left - 4, margin.top + ph - (i / 4) * ph + 4);
  }

  // Stats
  ctx.fillStyle = '#556677';
  ctx.font = '9px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(
    `${data.nPoints} eigenvalues \u00B7 q\u2264${(params && params.qMax) || config.parameters[0].default} \u00B7 ${colorMode}`,
    margin.left, H - 4
  );
}

// Film render contract (handoff §4, reconciled): awaitable worker compute +
// resolution-aware raw raster. Resolution-independent data (points/density),
// so a bigger canvas simply renders crisper.
export function createFilmContract() {
  const compute = makeWorkerCompute(
    () => new Worker(new URL('./HofstadterCompute.js', import.meta.url), { type: 'module' }),
    (params) => ({
      qMax: Math.round(params.qMax),
      lambda: params.lambda,
      theta: params.theta,
      colorMode: params.colorMode,
      densityRes: params.densityRes,
    })
  );
  return {
    id: 'hofstadter',
    needsResolution: false,
    getQualityProfile() {
      return { scout: { maxQ: 120 }, final: { maxQ: 300 } };
    },
    async computeAsync(params, ctx) { return compute.run(params, ctx); },
    draw(c, W, H, data, params) { drawButterfly(c, W, H, data, params); },
    dispose() { compute.dispose(); },
  };
}

export default function HofstadterModule({ PhysicsNarrative }) {
  const [params, setParams] = useState({
    qMax: config.parameters[0].default,
    lambda: config.parameters[1].default,
    theta: config.parameters[2].default,
    colorMode: config.parameters[3].default,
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
      new URL('./HofstadterCompute.js', import.meta.url),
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
    drawButterfly(ctx, W, H, data, params);

    // Post-processing
    if (params.blur > 0) boxBlur(ctx, W, H, params.blur);
    if (params.bloom > 0) bloom(ctx, W, H, 128, Math.round(params.bloom * 2), params.bloom / 5);
  }, [data, params.colorMode]);

  const handleParamChange = (key, value) => {
    setParams(prev => ({ ...prev, [key]: value }));
  };

  return (
    <div style={{ display: 'flex', gap: '12px', height: '100%' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <canvas
          ref={canvasRef}
          width={700}
          height={560}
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
          <div style={{ color: '#6677aa', marginBottom: '4px', fontSize: '9px' }}>HARPER EQUATION</div>
          <div>\u03C8\u2099\u208A\u2081 + \u03C8\u2099\u208B\u2081 + 2\u03BB cos(2\u03C0n\u03B1+\u03B8)\u03C8\u2099 = E\u03C8\u2099</div>
          <div style={{ marginTop: '4px', color: '#445566' }}>
            Rational \u03B1 = p/q \u2192 q\u00D7q tridiagonal
          </div>
          <div style={{ color: '#445566' }}>
            Gaps carry Chern numbers
          </div>
          <div style={{ marginTop: '6px', color: '#445566', borderTop: '1px solid #1e1e22', paddingTop: '4px' }}>
            Self-similar fractal: zoom reveals recursive copies. Same transfer matrix as thin-film optics.
          </div>
        </div>
      </ParameterPanel>
    </div>
  );
}
