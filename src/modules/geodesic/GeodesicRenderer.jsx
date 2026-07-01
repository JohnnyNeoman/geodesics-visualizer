import React, { useRef, useEffect } from 'react';
import { spectralCSS } from '../../core/ColorMaps.js';

// Standalone, resolution-aware Poincaré-section raster (extracted so the film
// RenderEngine can render it at arbitrary resolution + supersample).
export function drawPoincare(ctx, W, H, poincareData, nOrbits) {
    if (!poincareData) return;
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

    // Collect all crossings for range
    let allRho = [], allPr = [];
    for (const orb of poincareData.orbits) {
      for (const c of orb.crossings) {
        allRho.push(c.rho);
        allPr.push(c.prho);
      }
    }
    if (allRho.length === 0) return;

    const rhoMin = Math.min(...allRho);
    const rhoMax = Math.max(...allRho);
    const prMin = Math.min(...allPr);
    const prMax = Math.max(...allPr);
    const rhoRange = rhoMax - rhoMin || 1;
    const prRange = prMax - prMin || 1;

    const toX = r => margin.left + ((r - rhoMin) / rhoRange) * pw;
    const toY = p => margin.top + ph - ((p - prMin) / prRange) * ph;

    // Ring position line
    const ringX = toX(poincareData.bVal);
    if (ringX > margin.left && ringX < margin.left + pw) {
      ctx.strokeStyle = '#cc333355';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(ringX, margin.top); ctx.lineTo(ringX, margin.top + ph); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#cc3333aa';
      ctx.font = '9px monospace';
      ctx.fillText('ring', ringX + 3, margin.top + 12);
    }

    // Plot crossings
    const { fliMin, fliMax } = poincareData;
    const fliRange = fliMax - fliMin || 1;

    for (const orb of poincareData.orbits) {
      const t = Math.max(0, Math.min(1, (orb.fli - fliMin) / fliRange));
      const color = spectralCSS(t);

      for (const c of orb.crossings) {
        const x = toX(c.rho);
        const y = toY(c.prho);
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.75;
        ctx.fillRect(x - 0.8, y - 0.8, 1.6, 1.6);
      }
    }
    ctx.globalAlpha = 1;

    // Axes labels
    ctx.fillStyle = '#7788aa';
    ctx.font = "10px 'JetBrains Mono', monospace";
    ctx.textAlign = 'center';

    for (let i = 0; i <= 4; i++) {
      const val = rhoMin + (i / 4) * rhoRange;
      ctx.fillText(val.toFixed(1), margin.left + (i / 4) * pw, margin.top + ph + 18);
    }
    ctx.fillText('\u03C1 / M', margin.left + pw / 2, margin.top + ph + 36);

    ctx.save();
    ctx.translate(14, margin.top + ph / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('p\u1D68', 0, 0);
    ctx.restore();

    // FLI color bar
    const barX = W - 18;
    const barH = ph * 0.6;
    const barY = margin.top + (ph - barH) / 2;
    for (let i = 0; i < barH; i++) {
      ctx.fillStyle = spectralCSS(1 - i / barH);
      ctx.fillRect(barX, barY + i, 10, 1);
    }
    ctx.fillStyle = '#7788aa';
    ctx.font = '7px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('chaos', barX - 4, barY - 4);
    ctx.fillText('regular', barX - 10, barY + barH + 10);

    // Stats
    ctx.fillStyle = '#556677';
    ctx.font = '9px monospace';
    ctx.textAlign = 'left';
    const totalCrossings = poincareData.orbits.reduce((s, o) => s + o.crossings.length, 0);
    ctx.fillText(`${totalCrossings} crossings \u00B7 ${nOrbits} orbits`, margin.left, H - 4);
}

export default function GeodesicRenderer({ poincareData, nOrbits, externalCanvasRef }) {
  const internalRef = useRef(null);
  const canvasRef = externalCanvasRef || internalRef;

  useEffect(() => {
    if (!poincareData) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    drawPoincare(ctx, canvas.width, canvas.height, poincareData, nOrbits);
  }, [poincareData, nOrbits]);

  return (
    <canvas
      ref={canvasRef}
      width={700}
      height={480}
      style={{ width: '100%', borderRadius: '4px', border: '1px solid #1a1a2e' }}
    />
  );
}
