import React, { useState, useEffect, useRef, useCallback } from 'react';
import ParameterPanel from '../../core/ParameterPanel.jsx';
import AnimationTimeline from '../../core/AnimationTimeline.jsx';
import { spectral, twilight } from '../../core/ColorMaps.js';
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

export function drawDisk(ctx, W, H, data, params) {
  ctx.fillStyle = '#0b0b0e';
  ctx.fillRect(0, 0, W, H);

  const cx = W / 2, cy = H / 2;
  const radius = Math.min(W, H) / 2 - 30;

  const toX = (x) => cx + x * radius;
  const toY = (y) => cy - y * radius;

  // Disk background
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
  ctx.fillStyle = '#0d0d10';
  ctx.fill();

  // Disk boundary
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
  ctx.strokeStyle = '#334466';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const { tessellation, geodesics } = data;
  const showTess = params.showTessellation === 'both' || params.showTessellation === 'tessellation';
  const showGeo = params.showTessellation === 'both' || params.showTessellation === 'geodesics';

  // Draw tessellation polygons
  if (showTess && tessellation.polygons) {
    for (let i = 0; i < tessellation.polygons.length; i++) {
      const poly = tessellation.polygons[i];
      // Fill alternating colors
      const depth = Math.min(1, i / (tessellation.polygons.length + 1));
      const alpha = 0.15 - depth * 0.08;

      ctx.beginPath();
      ctx.moveTo(toX(poly[0][0]), toY(poly[0][1]));
      for (let j = 1; j < poly.length; j++) {
        ctx.lineTo(toX(poly[j][0]), toY(poly[j][1]));
      }
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0
        ? `rgba(34, 51, 85, ${alpha})`
        : `rgba(17, 34, 68, ${alpha})`;
      ctx.fill();
    }

    // Draw tessellation edges
    ctx.strokeStyle = '#2a3a5a';
    ctx.lineWidth = 0.5;
    for (const edge of tessellation.edges) {
      const [p1, p2] = edge;
      // Draw as geodesic arcs, not straight lines
      // For simplicity here, draw straight lines (edges are short enough to approximate)
      ctx.beginPath();
      ctx.moveTo(toX(p1[0]), toY(p1[1]));
      ctx.lineTo(toX(p2[0]), toY(p2[1]));
      ctx.stroke();
    }
  }

  // Draw geodesics
  if (showGeo && geodesics) {
    for (let g = 0; g < geodesics.length; g++) {
      const geo = geodesics[g];
      const t = g / (geodesics.length || 1);
      const [r, gv, b] = spectral(t);

      ctx.beginPath();
      ctx.moveTo(toX(geo.points[0][0]), toY(geo.points[0][1]));
      for (let i = 1; i < geo.points.length; i++) {
        ctx.lineTo(toX(geo.points[i][0]), toY(geo.points[i][1]));
      }
      ctx.strokeStyle = `rgba(${r},${gv},${b},0.8)`;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Endpoint markers
      const first = geo.points[0];
      const last = geo.points[geo.points.length - 1];
      ctx.fillStyle = `rgba(${r},${gv},${b},0.5)`;
      ctx.beginPath();
      ctx.arc(toX(first[0]), toY(first[1]), 2, 0, 2 * Math.PI);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(toX(last[0]), toY(last[1]), 2, 0, 2 * Math.PI);
      ctx.fill();
    }
  }

  // Center dot
  ctx.fillStyle = '#4466aa';
  ctx.beginPath();
  ctx.arc(cx, cy, 2, 0, 2 * Math.PI);
  ctx.fill();

  // Error message
  if (tessellation.error) {
    ctx.fillStyle = '#cc4444';
    ctx.font = "12px 'JetBrains Mono', monospace";
    ctx.textAlign = 'center';
    ctx.fillText(tessellation.error, cx, cy + radius + 20);
  }

  // Stats
  ctx.fillStyle = '#556677';
  ctx.font = '9px monospace';
  ctx.textAlign = 'left';
  const nPoly = tessellation.polygons ? tessellation.polygons.length : 0;
  const nGeo = geodesics ? geodesics.length : 0;
  ctx.fillText(
    `{${params.p},${params.q}} \u00B7 ${nPoly} tiles \u00B7 ${nGeo} geodesics \u00B7 depth ${params.depth}`,
    8, H - 6
  );
}

// Film render contract — line-heavy disk, so SSAA at the Final tier is the
// single biggest quality win (handoff §11). Geodesic scatter is seeded
// (HyperbolicCompute) so bundles do not shimmer between frames; the spec seed
// is forwarded here.
export function createFilmContract() {
  const compute = makeWorkerCompute(
    () => new Worker(new URL('./HyperbolicCompute.js', import.meta.url), { type: 'module' }),
    (params, ctx) => ({ ...params, seed: (ctx && ctx.seed) || 0x5eed })
  );
  return {
    id: 'hyperbolic',
    needsResolution: false,
    async computeAsync(params, ctx) { return compute.run(params, ctx); },
    draw(c, W, H, data, params) { drawDisk(c, W, H, data, params); },
    dispose() { compute.dispose(); },
  };
}

export default function HyperbolicModule({ PhysicsNarrative }) {
  const [params, setParams] = useState({
    p: config.parameters[0].default,
    q: config.parameters[1].default,
    depth: config.parameters[2].default,
    nGeodesics: config.parameters[3].default,
    showTessellation: config.parameters[4].default,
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
      new URL('./HyperbolicCompute.js', import.meta.url),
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
    drawDisk(ctx, W, H, data, params);

    // Post-processing
    if (params.blur > 0) boxBlur(ctx, W, H, params.blur);
    if (params.bloom > 0) bloom(ctx, W, H, 128, Math.round(params.bloom * 2), params.bloom / 5);
  }, [data, params.showTessellation]);

  const handleParamChange = (key, value) => {
    setParams(prev => ({ ...prev, [key]: value }));
  };

  return (
    <div style={{ display: 'flex', gap: '12px', height: '100%' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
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
          <div style={{ color: '#6677aa', marginBottom: '4px', fontSize: '9px' }}>
            POINCAR\u00C9 DISK MODEL
          </div>
          <div>ds\u00B2 = 4(dx\u00B2+dy\u00B2)/(1-r\u00B2)\u00B2</div>
          <div style={{ marginTop: '4px', color: '#445566' }}>
            K = -1 everywhere
          </div>
          <div style={{ color: '#445566' }}>
            {'{'}p,q{'}'} exists iff (p-2)(q-2) {'>'} 4
          </div>
          <div style={{ marginTop: '6px', color: '#445566', borderTop: '1px solid #1e1e22', paddingTop: '4px' }}>
            Geodesics are circular arcs orthogonal to the boundary circle. Tiles shrink toward the boundary — distance diverges.
          </div>
        </div>
      </ParameterPanel>
    </div>
  );
}
