import React, { useState, useEffect, useRef, useCallback } from 'react';
import ParameterPanel from '../../core/ParameterPanel.jsx';
import AnimationTimeline from '../../core/AnimationTimeline.jsx';
import { spectral, inferno, viridis } from '../../core/ColorMaps.js';
import { boxBlur, bloom } from '../../core/PostProcess.js';
import { makeWorkerCompute } from '../../core/filmWorker.js';
import config from './config.js';

// Dispatch raw render by computed mode (classical / quantum / diffusion).
export function drawKickedRotor(ctx, W, H, data) {
  if (data.mode === 'classical') drawClassical(ctx, W, H, data);
  else if (data.mode === 'quantum') drawQuantum(ctx, W, H, data);
  else drawDiffusion(ctx, W, H, data);
}

// Film render contract — phase-space / Husimi / diffusion views are all
// resolution-independent (point or scaled-image renders).
export function createFilmContract() {
  const compute = makeWorkerCompute(
    () => new Worker(new URL('./KickedRotorCompute.js', import.meta.url), { type: 'module' })
  );
  return {
    id: 'kickedrotor',
    needsResolution: false,
    async computeAsync(params, ctx) { return compute.run(params, ctx); },
    draw(c, W, H, data) { drawKickedRotor(c, W, H, data); },
    dispose() { compute.dispose(); },
  };
}

const infoBoxStyle = {
  background: '#0e0e11',
  border: '1px solid #1e1e22',
  borderRadius: '3px',
  padding: '8px',
  fontSize: '8px',
  color: '#556677',
  lineHeight: '1.6',
};

function drawClassical(ctx, W, H, data) {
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

  const PI2 = 2 * Math.PI;
  const toX = theta => margin.left + (theta / PI2) * pw;
  const toY = p => margin.top + ph - (p / PI2) * ph;

  for (const orb of data.orbits) {
    const [r, g, b] = spectral(orb.hue);
    ctx.fillStyle = `rgba(${r},${g},${b},0.5)`;

    for (const pt of orb.points) {
      ctx.fillRect(toX(pt.theta) - 0.5, toY(pt.p) - 0.5, 1, 1);
    }
  }

  // Axes
  ctx.fillStyle = '#7788aa';
  ctx.font = "10px 'JetBrains Mono', monospace";
  ctx.textAlign = 'center';
  ctx.fillText('0', margin.left, margin.top + ph + 18);
  ctx.fillText('\u03C0', margin.left + pw / 2, margin.top + ph + 18);
  ctx.fillText('2\u03C0', margin.left + pw, margin.top + ph + 18);
  ctx.fillText('\u03B8', margin.left + pw / 2, margin.top + ph + 36);

  ctx.save();
  ctx.translate(14, margin.top + ph / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('p', 0, 0);
  ctx.restore();
  ctx.fillText('0', margin.left - 10, margin.top + ph + 4);
  ctx.fillText('2\u03C0', margin.left - 14, margin.top + 8);

  ctx.fillStyle = '#556677';
  ctx.font = '9px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`${data.orbits.length} orbits \u00B7 standard map`, margin.left, H - 4);
}

function drawQuantum(ctx, W, H, data) {
  const margin = { left: 55, right: 25, top: 25, bottom: 45 };
  const pw = W - margin.left - margin.right;
  const ph = H - margin.top - margin.bottom;

  ctx.fillStyle = '#0b0b0e';
  ctx.fillRect(0, 0, W, H);

  if (!data.husimi) return;

  const { husimi, husimiSize } = data;
  const imgData = ctx.createImageData(husimiSize, husimiSize);

  for (let i = 0; i < husimiSize * husimiSize; i++) {
    const v = Math.min(1, Math.sqrt(husimi[i])); // sqrt for visibility
    const [r, g, b] = inferno(v);
    imgData.data[i * 4] = r;
    imgData.data[i * 4 + 1] = g;
    imgData.data[i * 4 + 2] = b;
    imgData.data[i * 4 + 3] = 255;
  }

  const offscreen = document.createElement('canvas');
  offscreen.width = husimiSize;
  offscreen.height = husimiSize;
  offscreen.getContext('2d').putImageData(imgData, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(offscreen, margin.left, margin.top, pw, ph);

  ctx.fillStyle = '#7788aa';
  ctx.font = "10px 'JetBrains Mono', monospace";
  ctx.textAlign = 'center';
  ctx.fillText('\u03B8', margin.left + pw / 2, margin.top + ph + 18);
  ctx.save();
  ctx.translate(14, margin.top + ph / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('p', 0, 0);
  ctx.restore();

  // Color bar
  const barX = W - 18;
  const barH = ph * 0.6;
  const barY = margin.top + (ph - barH) / 2;
  for (let i = 0; i < barH; i++) {
    const [r, g, b] = inferno(1 - i / barH);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(barX, barY + i, 10, 1);
  }
  ctx.fillStyle = '#7788aa';
  ctx.font = '7px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('high', barX - 2, barY - 4);
  ctx.fillText('low', barX - 2, barY + barH + 10);

  ctx.fillStyle = '#556677';
  ctx.font = '9px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`Husimi Q \u00B7 N=${data.N} \u00B7 t=${data.energyHistory.length}`, margin.left, H - 4);
}

function drawDiffusion(ctx, W, H, data) {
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

  const { classicalEnergy, quantumEnergy, iterations } = data;
  const maxE = Math.max(...classicalEnergy, ...quantumEnergy, 1);

  const toX = t => margin.left + (t / iterations) * pw;
  const toY = e => margin.top + ph - (e / maxE) * ph;

  // Classical (red)
  ctx.strokeStyle = '#cc4444';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(toX(0), toY(classicalEnergy[0]));
  for (let i = 1; i < classicalEnergy.length; i++) {
    ctx.lineTo(toX(i), toY(classicalEnergy[i]));
  }
  ctx.stroke();

  // Quantum (blue)
  ctx.strokeStyle = '#4488cc';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(toX(0), toY(quantumEnergy[0]));
  for (let i = 1; i < quantumEnergy.length; i++) {
    ctx.lineTo(toX(i), toY(quantumEnergy[i]));
  }
  ctx.stroke();

  // Labels
  ctx.fillStyle = '#7788aa';
  ctx.font = "10px 'JetBrains Mono', monospace";
  ctx.textAlign = 'center';
  ctx.fillText('t (kicks)', margin.left + pw / 2, margin.top + ph + 18);
  ctx.save();
  ctx.translate(14, margin.top + ph / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('\u27E8p\u00B2\u27E9', 0, 0);
  ctx.restore();

  // Legend
  ctx.fillStyle = '#cc4444';
  ctx.fillRect(margin.left + pw - 100, margin.top + 10, 12, 3);
  ctx.fillStyle = '#7788aa';
  ctx.font = '9px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('classical', margin.left + pw - 84, margin.top + 14);

  ctx.fillStyle = '#4488cc';
  ctx.fillRect(margin.left + pw - 100, margin.top + 22, 12, 3);
  ctx.fillStyle = '#7788aa';
  ctx.fillText('quantum', margin.left + pw - 84, margin.top + 26);

  ctx.fillStyle = '#556677';
  ctx.font = '9px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('energy diffusion \u00B7 dynamical localization', margin.left, H - 4);
}

export default function KickedRotorModule({ PhysicsNarrative }) {
  const [params, setParams] = useState({
    K: config.parameters[0].default,
    nOrbits: config.parameters[1].default,
    iterations: config.parameters[2].default,
    hbar: config.parameters[3].default,
    mode: config.parameters[4].default,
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
      new URL('./KickedRotorCompute.js', import.meta.url),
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

    if (data.mode === 'classical') drawClassical(ctx, W, H, data);
    else if (data.mode === 'quantum') drawQuantum(ctx, W, H, data);
    else drawDiffusion(ctx, W, H, data);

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
          <div style={{ color: '#6677aa', marginBottom: '4px', fontSize: '9px' }}>STANDARD MAP</div>
          <div>p' = p + K sin(\u03B8)</div>
          <div>\u03B8' = \u03B8 + p'</div>
          <div style={{ marginTop: '4px', color: '#445566' }}>
            K\u2099 \u2248 0.9716 (Greene)
          </div>
          <div style={{ color: '#445566' }}>
            {params.mode === 'quantum'
              ? `\u0127=${params.hbar} \u00B7 N=512 basis`
              : params.mode === 'diffusion'
              ? '\u27E8p\u00B2\u27E9: linear (classical) vs saturating (quantum)'
              : `${params.nOrbits} orbits \u00B7 KAM\u2192chaos`}
          </div>
        </div>
      </ParameterPanel>
    </div>
  );
}
