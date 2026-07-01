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

function colorPixel(escape, smooth, trap, maxIter, colorMode) {
  if (escape < 0) {
    // Interior — dark with orbit-trap tint
    if (colorMode === 'orbit-trap') {
      const t = Math.min(1, trap * 0.5);
      return [Math.round(10 + 40 * t), Math.round(10 + 20 * t), Math.round(30 + 50 * t)];
    }
    return [11, 11, 14];
  }

  if (colorMode === 'smooth') {
    const t = (smooth % 60) / 60;
    return spectral(t);
  } else if (colorMode === 'bands') {
    const band = Math.floor(smooth) % 16;
    return inferno(band / 16);
  } else {
    // orbit-trap
    const t = Math.min(1, trap * 0.3);
    return viridis(t);
  }
}

// Raw fractal raster (no overlays, no post-fx) — the scientific base image.
// fractalData carries its own pixel grid (compute is resolution-baked), so at
// Final tier the worker computes the full supersampled grid for real detail.
export function drawMandelbrot(ctx, W, H, fractalData, params) {
  const { data, width, height } = fractalData;
  const imgData = ctx.createImageData(width, height);
  for (let i = 0; i < width * height; i++) {
    const [r, g, b] = colorPixel(
      data[i * 3], data[i * 3 + 1], data[i * 3 + 2], params.maxIter, params.colorMode
    );
    imgData.data[i * 4] = r;
    imgData.data[i * 4 + 1] = g;
    imgData.data[i * 4 + 2] = b;
    imgData.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
}

// Film render contract. needsResolution:true => RenderEngine asks the worker
// to compute at the target pixel grid (supersampled), giving real edge-filament
// detail on deep zooms rather than upscaling a small buffer. The current zoom
// `view` is read through a getter since it lives in component state.
export function createFilmContract(getView) {
  const compute = makeWorkerCompute(
    () => new Worker(new URL('./MandelbrotCompute.js', import.meta.url), { type: 'module' }),
    (params, ctx) => {
      const view = getView();
      return {
        width: ctx.width, height: ctx.height,
        maxIter: Math.round(params.maxIter),
        mode: params.mode, cx: params.cx, cy: params.cy,
        colorMode: params.colorMode,
        viewXMin: view.xMin, viewXMax: view.xMax,
        viewYMin: view.yMin, viewYMax: view.yMax,
      };
    }
  );
  return {
    id: 'mandelbrot',
    needsResolution: true,
    getQualityProfile() {
      return { scout: { sampleScale: 0.5 }, final: { sampleScale: 1.0 } };
    },
    async computeAsync(params, ctx) { return compute.run(params, ctx); },
    draw(c, W, H, data, params) { drawMandelbrot(c, W, H, data, params); },
    dispose() { compute.dispose(); },
  };
}

export default function MandelbrotModule({ PhysicsNarrative }) {
  const [params, setParams] = useState({
    maxIter: config.parameters[0].default,
    cx: config.parameters[1].default,
    cy: config.parameters[2].default,
    mode: config.parameters[3].default,
    colorMode: config.parameters[4].default,
  });
  const [computing, setComputing] = useState(false);
  const [fractalData, setFractalData] = useState(null);
  const [view, setView] = useState({ xMin: -2.5, xMax: 1.0, yMin: -1.2, yMax: 1.2 });
  const [zoomHistory, setZoomHistory] = useState([]);

  const canvasRef = useRef(null);
  const workerRef = useRef(null);
  const dragRef = useRef(null);
  const viewRef = useRef(view);
  viewRef.current = view; // keep latest view for the film contract getter
  const filmContractRef = useRef(null);
  if (!filmContractRef.current) {
    filmContractRef.current = createFilmContract(() => viewRef.current);
  }
  useEffect(() => () => filmContractRef.current?.dispose(), []);

  const canvasW = 700, canvasH = 480;

  useEffect(() => {
    workerRef.current = new Worker(
      new URL('./MandelbrotCompute.js', import.meta.url),
      { type: 'module' }
    );

    workerRef.current.onmessage = (e) => {
      if (e.data.type === 'result') {
        setFractalData(e.data.data);
        setComputing(false);
      }
    };

    return () => { workerRef.current?.terminate(); };
  }, []);

  const compute = useCallback(() => {
    setComputing(true);
    workerRef.current?.postMessage({
      type: 'compute',
      params: {
        width: canvasW,
        height: canvasH,
        maxIter: params.maxIter,
        mode: params.mode,
        cx: params.cx,
        cy: params.cy,
        colorMode: params.colorMode,
        viewXMin: view.xMin,
        viewXMax: view.xMax,
        viewYMin: view.yMin,
        viewYMax: view.yMax,
      },
    });
  }, [params, view]);

  // Auto-compute on mount and when view changes
  useEffect(() => { compute(); }, []);

  // Render fractal to canvas
  useEffect(() => {
    if (!fractalData) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const { data, width, height } = fractalData;

    const imgData = ctx.createImageData(width, height);
    for (let i = 0; i < width * height; i++) {
      const escape = data[i * 3];
      const smooth = data[i * 3 + 1];
      const trap = data[i * 3 + 2];
      const [r, g, b] = colorPixel(escape, smooth, trap, params.maxIter, params.colorMode);
      imgData.data[i * 4] = r;
      imgData.data[i * 4 + 1] = g;
      imgData.data[i * 4 + 2] = b;
      imgData.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);

    // Overlay zoom rectangle if dragging
    if (dragRef.current?.dragging) {
      const { startX, startY, endX, endY } = dragRef.current;
      ctx.strokeStyle = '#4466aaaa';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(
        Math.min(startX, endX), Math.min(startY, endY),
        Math.abs(endX - startX), Math.abs(endY - startY)
      );
      ctx.setLineDash([]);
    }

    // Stats overlay
    ctx.fillStyle = '#556677';
    ctx.font = '9px monospace';
    ctx.textAlign = 'left';
    const zoom = 3.5 / (view.xMax - view.xMin);
    ctx.fillText(
      `${params.mode} \u00B7 ${params.maxIter} iter \u00B7 zoom: ${zoom.toFixed(1)}x \u00B7 drag to zoom`,
      8, height - 6
    );

    // Post-processing
    if (params.blur > 0) boxBlur(ctx, width, height, params.blur);
    if (params.bloom > 0) bloom(ctx, width, height, 128, Math.round(params.bloom * 2), params.bloom / 5);
  }, [fractalData, params.colorMode, params.maxIter, params.mode, view]);

  // Mouse handlers for zoom box
  const handleMouseDown = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (canvasW / rect.width);
    const y = (e.clientY - rect.top) * (canvasH / rect.height);
    dragRef.current = { dragging: true, startX: x, startY: y, endX: x, endY: y };
  };

  const handleMouseMove = (e) => {
    if (!dragRef.current?.dragging) return;
    const rect = canvasRef.current.getBoundingClientRect();
    dragRef.current.endX = (e.clientX - rect.left) * (canvasW / rect.width);
    dragRef.current.endY = (e.clientY - rect.top) * (canvasH / rect.height);
    // Redraw with zoom rect overlay
    if (fractalData) {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      const { data, width, height } = fractalData;
      const imgData = ctx.createImageData(width, height);
      for (let i = 0; i < width * height; i++) {
        const [r, g, b] = colorPixel(data[i * 3], data[i * 3 + 1], data[i * 3 + 2], params.maxIter, params.colorMode);
        imgData.data[i * 4] = r;
        imgData.data[i * 4 + 1] = g;
        imgData.data[i * 4 + 2] = b;
        imgData.data[i * 4 + 3] = 255;
      }
      ctx.putImageData(imgData, 0, 0);

      const { startX, startY, endX, endY } = dragRef.current;
      ctx.strokeStyle = '#4466aaaa';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(
        Math.min(startX, endX), Math.min(startY, endY),
        Math.abs(endX - startX), Math.abs(endY - startY)
      );
      ctx.setLineDash([]);
    }
  };

  const handleMouseUp = () => {
    if (!dragRef.current?.dragging) return;
    const { startX, startY, endX, endY } = dragRef.current;
    dragRef.current.dragging = false;

    const dx = Math.abs(endX - startX);
    const dy = Math.abs(endY - startY);
    if (dx < 5 || dy < 5) return; // Too small, ignore

    // Convert pixel coords to data coords
    const xRange = view.xMax - view.xMin;
    const yRange = view.yMax - view.yMin;
    const newXMin = view.xMin + (Math.min(startX, endX) / canvasW) * xRange;
    const newXMax = view.xMin + (Math.max(startX, endX) / canvasW) * xRange;
    const newYMin = view.yMin + (Math.min(startY, endY) / canvasH) * yRange;
    const newYMax = view.yMin + (Math.max(startY, endY) / canvasH) * yRange;

    setZoomHistory(prev => [...prev, { ...view }]);
    setView({ xMin: newXMin, xMax: newXMax, yMin: newYMin, yMax: newYMax });
  };

  // Recompute when view changes (but not on initial mount — that's handled separately)
  const viewKeyRef = useRef(null);
  useEffect(() => {
    const key = `${view.xMin},${view.xMax},${view.yMin},${view.yMax}`;
    if (viewKeyRef.current !== null && viewKeyRef.current !== key) {
      compute();
    }
    viewKeyRef.current = key;
  }, [view, compute]);

  const resetView = () => {
    const defaultView = params.mode === 'julia'
      ? { xMin: -2, xMax: 2, yMin: -1.5, yMax: 1.5 }
      : { xMin: -2.5, xMax: 1.0, yMin: -1.2, yMax: 1.2 };
    setZoomHistory([]);
    setView(defaultView);
  };

  const zoomOut = () => {
    if (zoomHistory.length > 0) {
      const prev = zoomHistory[zoomHistory.length - 1];
      setZoomHistory(h => h.slice(0, -1));
      setView(prev);
    } else {
      resetView();
    }
  };

  const handleParamChange = (key, value) => {
    setParams(prev => {
      const next = { ...prev, [key]: value };
      if (key === 'mode') {
        // Reset view when switching modes
        if (value === 'julia') {
          setView({ xMin: -2, xMax: 2, yMin: -1.5, yMax: 1.5 });
        } else {
          setView({ xMin: -2.5, xMax: 1.0, yMin: -1.2, yMax: 1.2 });
        }
        setZoomHistory([]);
      }
      return next;
    });
  };

  return (
    <div style={{ display: 'flex', gap: '12px', height: '100%' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <canvas
          ref={canvasRef}
          width={canvasW}
          height={canvasH}
          style={{ width: '100%', borderRadius: '4px', border: '1px solid #1e1e22', cursor: 'crosshair' }}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={() => { if (dragRef.current) dragRef.current.dragging = false; }}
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
        <div style={{ display: 'flex', gap: '4px' }}>
          <button
            onClick={zoomOut}
            style={{
              flex: 1, padding: '4px', fontSize: '9px', fontFamily: 'inherit',
              background: '#1e1e22', color: '#7788aa', border: '1px solid #2a2a3e',
              borderRadius: '3px', cursor: 'pointer',
            }}
          >
            ZOOM OUT
          </button>
          <button
            onClick={resetView}
            style={{
              flex: 1, padding: '4px', fontSize: '9px', fontFamily: 'inherit',
              background: '#1e1e22', color: '#7788aa', border: '1px solid #2a2a3e',
              borderRadius: '3px', cursor: 'pointer',
            }}
          >
            RESET VIEW
          </button>
        </div>
        <div style={infoBoxStyle}>
          <div style={{ color: '#6677aa', marginBottom: '4px', fontSize: '9px' }}>
            ESCAPE-TIME FRACTAL
          </div>
          <div>z\u2099\u208A\u2081 = z\u2099\u00B2 + c</div>
          <div style={{ marginTop: '4px', color: '#445566' }}>
            {params.mode === 'julia'
              ? `c = ${params.cx.toFixed(4)} + ${params.cy.toFixed(4)}i`
              : 'c = pixel coordinate'}
          </div>
          <div style={{ color: '#445566' }}>
            Smooth: n - log\u2082(log\u2082|z|)
          </div>
          <div style={{ marginTop: '6px', color: '#445566', borderTop: '1px solid #1e1e22', paddingTop: '4px' }}>
            Drag a rectangle to zoom in. Julia sets at boundary of Mandelbrot are connected fractals.
          </div>
        </div>
      </ParameterPanel>
    </div>
  );
}
