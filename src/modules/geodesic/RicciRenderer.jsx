import React, { useRef, useEffect } from 'react';
import { curvatureCSS } from '../../core/ColorMaps.js';

export function RicciHeatmap({ ricciData, ricciStep }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!ricciData) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;

    ctx.fillStyle = '#07070f';
    ctx.fillRect(0, 0, W, H);

    const { curvature, phi } = ricciData;
    const N = curvature.length;

    // Find max curvature for color scaling
    let maxK = 0;
    for (let i = 1; i < N - 1; i++)
      for (let j = 1; j < N - 1; j++)
        maxK = Math.max(maxK, Math.abs(curvature[i][j]));
    maxK = Math.max(maxK, 0.01);

    // Draw curvature map (left half)
    const cellW = Math.floor((W / 2 - 20) / N);
    const cellH = Math.floor((H - 50) / N);
    const offsetX = 10;
    const offsetY = 30;

    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        ctx.fillStyle = curvatureCSS(curvature[i][j], maxK);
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
    ctx.fillStyle = '#8899bb';
    ctx.font = "11px 'JetBrains Mono', monospace";
    ctx.textAlign = 'center';
    ctx.fillText('Gaussian Curvature K(x,y)', W / 4, 18);
    ctx.fillText('Conformal Factor \u03C6(x,y)', 3 * W / 4, 18);

    // Legend
    ctx.fillStyle = '#556677';
    ctx.font = '8px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('K < 0 (chaos)', offsetX, H - 8);
    ctx.fillStyle = '#cc4444';
    ctx.fillRect(offsetX + 85, H - 16, 8, 8);
    ctx.fillStyle = '#556677';
    ctx.fillText('K > 0 (stable)', offsetX + 100, H - 8);
    ctx.fillStyle = '#4444cc';
    ctx.fillRect(offsetX + 190, H - 16, 8, 8);

    // Stats
    ctx.fillStyle = '#7788aa';
    ctx.font = '9px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`step ${ricciStep} \u00B7 max|K|=${maxK.toFixed(4)}`, W - 10, H - 8);

  }, [ricciData, ricciStep]);

  return (
    <canvas
      ref={canvasRef}
      width={700}
      height={320}
      style={{ flex: 1, borderRadius: '4px', border: '1px solid #1a1a2e' }}
    />
  );
}

export function FlowHistory({ residualHistory, curvatureStdHistory, sinkhornHistory, ricciStep }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;

    ctx.fillStyle = '#0a0a14';
    ctx.fillRect(0, 0, W, H);

    const margin = { left: 45, right: 10, top: 15, bottom: 25 };
    const pw = W - margin.left - margin.right;
    const ph = H - margin.top - margin.bottom;

    const traces = [
      { data: residualHistory, color: '#ff6644', label: 'L_Ricci (PDE residual)' },
      { data: curvatureStdHistory, color: '#44aaff', label: '\u03C3(K) (curvature spread)' },
      { data: sinkhornHistory, color: '#44ff88', label: 'W_\u03B5 (Sinkhorn distance)' },
    ];

    ctx.fillStyle = '#7788aa';
    ctx.font = '9px monospace';
    ctx.textAlign = 'left';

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
    ctx.fillStyle = '#556677';
    ctx.font = '8px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`Ricci flow step \u2192 ${ricciStep}`, margin.left + pw / 2, H - 4);

  }, [residualHistory, curvatureStdHistory, sinkhornHistory, ricciStep]);

  return (
    <canvas
      ref={canvasRef}
      width={700}
      height={130}
      style={{ width: '100%', maxWidth: '700px', borderRadius: '4px', border: '1px solid #1a1a2e' }}
    />
  );
}
