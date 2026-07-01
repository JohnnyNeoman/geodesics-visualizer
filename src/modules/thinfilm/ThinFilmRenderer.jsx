import React, { useState, useEffect, useRef, useCallback } from 'react';
import ParameterPanel from '../../core/ParameterPanel.jsx';
import AnimationTimeline from '../../core/AnimationTimeline.jsx';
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

function drawSphere(ctx, W, H, data) {
  ctx.fillStyle = '#0b0b0e';
  ctx.fillRect(0, 0, W, H);

  const { pixels, size } = data;
  const imgData = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    imgData.data[i * 4] = pixels[i * 3];
    imgData.data[i * 4 + 1] = pixels[i * 3 + 1];
    imgData.data[i * 4 + 2] = pixels[i * 3 + 2];
    imgData.data[i * 4 + 3] = 255;
  }

  const offscreen = document.createElement('canvas');
  offscreen.width = size;
  offscreen.height = size;
  offscreen.getContext('2d').putImageData(imgData, 0, 0);

  const drawSize = Math.min(W, H) - 40;
  const ox = (W - drawSize) / 2;
  const oy = (H - drawSize) / 2;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(offscreen, ox, oy, drawSize, drawSize);

  ctx.fillStyle = '#556677';
  ctx.font = '9px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('iridescent sphere \u00B7 angle-dependent reflectance \u2192 CIE color', 8, H - 6);
}

function drawSpectrum(ctx, W, H, data) {
  const margin = { left: 65, right: 25, top: 25, bottom: 45 };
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

  const { wavelengths, angleSpectra, nWavelengths } = data;

  const toX = (wl) => margin.left + ((wl - 380) / 400) * pw;
  const toY = (R) => margin.top + ph - R * ph;

  // Draw spectral background strip
  for (let px = 0; px < pw; px++) {
    const wl = 380 + (px / pw) * 400;
    const t = (wl - 380) / 400;
    let r, g, b;
    if (t < 0.25) { r = 128 * (1-t*4); g = 0; b = 255; }
    else if (t < 0.5) { r = 0; g = 255 * ((t-0.25)*4); b = 255 * (1-(t-0.25)*4); }
    else if (t < 0.75) { r = 255 * ((t-0.5)*4); g = 255; b = 0; }
    else { r = 255; g = 255 * (1-(t-0.75)*4); b = 0; }
    ctx.fillStyle = `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},0.08)`;
    ctx.fillRect(margin.left + px, margin.top, 1, ph);
  }

  // Draw curves for each angle
  const colors = ['#aabbdd', '#88aadd', '#6699cc', '#4488bb', '#3377aa', '#2266aa'];

  for (let a = 0; a < angleSpectra.length; a++) {
    const { theta, spectrum } = angleSpectra[a];
    ctx.strokeStyle = colors[a];
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i < nWavelengths; i++) {
      const x = toX(wavelengths[i]);
      const y = toY(Math.min(1, spectrum[i]));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Label
    ctx.fillStyle = colors[a];
    ctx.font = '7px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`${(theta * 180 / Math.PI).toFixed(0)}\u00B0`, margin.left + pw + 2, toY(spectrum[nWavelengths - 1]));
  }

  // Axes
  ctx.fillStyle = '#7788aa';
  ctx.font = "10px 'JetBrains Mono', monospace";
  ctx.textAlign = 'center';

  const wlLabels = [400, 500, 600, 700];
  for (const wl of wlLabels) {
    ctx.fillText(wl.toString(), toX(wl), margin.top + ph + 18);
  }
  ctx.fillText('\u03BB (nm)', margin.left + pw / 2, margin.top + ph + 36);

  ctx.save();
  ctx.translate(14, margin.top + ph / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('R(\u03BB)', 0, 0);
  ctx.restore();

  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    ctx.fillText((i * 0.25).toFixed(2), margin.left - 4, margin.top + ph - (i / 4) * ph + 4);
  }

  ctx.fillStyle = '#556677';
  ctx.font = '9px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('spectral reflectance R(\u03BB) at varying incidence angles', margin.left, H - 4);
}

function drawAngleMap(ctx, W, H, data) {
  const margin = { left: 55, right: 25, top: 25, bottom: 45 };
  const pw = W - margin.left - margin.right;
  const ph = H - margin.top - margin.bottom;

  ctx.fillStyle = '#0b0b0e';
  ctx.fillRect(0, 0, W, H);

  const { pixels, wSize, aSize } = data;
  const imgData = ctx.createImageData(wSize, aSize);
  for (let i = 0; i < wSize * aSize; i++) {
    // Flip y so 0 degrees is at bottom
    const ay = Math.floor(i / wSize);
    const ax = i % wSize;
    const flipped = (aSize - 1 - ay) * wSize + ax;
    imgData.data[flipped * 4] = pixels[i * 3];
    imgData.data[flipped * 4 + 1] = pixels[i * 3 + 1];
    imgData.data[flipped * 4 + 2] = pixels[i * 3 + 2];
    imgData.data[flipped * 4 + 3] = 255;
  }

  const offscreen = document.createElement('canvas');
  offscreen.width = wSize;
  offscreen.height = aSize;
  offscreen.getContext('2d').putImageData(imgData, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(offscreen, margin.left, margin.top, pw, ph);

  ctx.fillStyle = '#7788aa';
  ctx.font = "10px 'JetBrains Mono', monospace";
  ctx.textAlign = 'center';

  const wlLabels = [400, 500, 600, 700];
  for (const wl of wlLabels) {
    const x = margin.left + ((wl - 380) / 400) * pw;
    ctx.fillText(wl.toString(), x, margin.top + ph + 18);
  }
  ctx.fillText('\u03BB (nm)', margin.left + pw / 2, margin.top + ph + 36);

  ctx.save();
  ctx.translate(14, margin.top + ph / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('\u03B8 (deg)', 0, 0);
  ctx.restore();

  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const angle = (i / 4) * 81;
    ctx.fillText(angle.toFixed(0) + '\u00B0', margin.left - 4, margin.top + ph - (i / 4) * ph + 4);
  }

  ctx.fillStyle = '#556677';
  ctx.font = '9px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('angle-wavelength reflectance map \u00B7 butterfly structure', margin.left, H - 4);
}

// Dispatch raw render by computed view type.
export function drawThinFilm(ctx, W, H, data) {
  if (data.type === 'sphere') drawSphere(ctx, W, H, data);
  else if (data.type === 'spectrum') drawSpectrum(ctx, W, H, data);
  else drawAngleMap(ctx, W, H, data);
}

// Film render contract — the iridescent CIE color science is computed in the
// worker (deterministic). The film tone map rides on top; in scientific/bypass
// the raw CIE->sRGB mapping is preserved untouched (handoff §11).
export function createFilmContract() {
  const compute = makeWorkerCompute(
    () => new Worker(new URL('./ThinFilmCompute.js', import.meta.url), { type: 'module' })
  );
  return {
    id: 'thinfilm',
    needsResolution: false,
    async computeAsync(params, ctx) { return compute.run(params, ctx); },
    draw(c, W, H, data) { drawThinFilm(c, W, H, data); },
    dispose() { compute.dispose(); },
  };
}

export default function ThinFilmModule({ PhysicsNarrative }) {
  const [params, setParams] = useState({
    nLayers: config.parameters[0].default,
    d0: config.parameters[1].default,
    lambdaMod: config.parameters[2].default,
    alpha: config.parameters[3].default,
    nHigh: config.parameters[4].default,
    nLow: config.parameters[5].default,
    viewMode: config.parameters[6].default,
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
      new URL('./ThinFilmCompute.js', import.meta.url),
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

    if (data.type === 'sphere') drawSphere(ctx, W, H, data);
    else if (data.type === 'spectrum') drawSpectrum(ctx, W, H, data);
    else drawAngleMap(ctx, W, H, data);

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
          width={560}
          height={560}
          style={{ maxWidth: '100%', maxHeight: '100%', borderRadius: '4px', border: '1px solid #1e1e22' }}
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
          <div style={{ color: '#6677aa', marginBottom: '4px', fontSize: '9px' }}>THIN FILM OPTICS</div>
          <div>d\u2099 = d\u2080(1 + \u03BB cos(2\u03C0n\u03B1))</div>
          <div style={{ marginTop: '4px', color: '#445566' }}>
            Fresnel M\u2C7C \u2192 R(\u03BB,\u03B8)
          </div>
          <div style={{ color: '#445566' }}>
            \u03B1 = {params.alpha.toFixed(3)} ({params.alpha === 0.618 ? '\u2248 golden ratio' : 'custom'})
          </div>
          <div style={{ marginTop: '6px', color: '#445566', borderTop: '1px solid #1e1e22', paddingTop: '4px' }}>
            Same 2\u00D72 transfer matrix as Harper equation. Quasiperiodic stacks produce fractal reflectance \u2192 iridescent color.
          </div>
        </div>
      </ParameterPanel>
    </div>
  );
}
