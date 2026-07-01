import React, { useState, useEffect, useRef, useCallback } from 'react';
import ParameterPanel from '../../core/ParameterPanel.jsx';
import AnimationTimeline from '../../core/AnimationTimeline.jsx';
import GeodesicRenderer, { drawPoincare } from './GeodesicRenderer.jsx';
import { RicciHeatmap, FlowHistory } from './RicciRenderer.jsx';
import { makeWorkerCompute } from '../../core/filmWorker.js';
import config from './config.js';

// Film render contract for the POINCARÉ SECTION view (where the timeline
// lives). The Schwarzschild + Bach-Weyl orbit integration is deterministic
// given the params, so frames are reproducible; the line/point section render
// is resolution-independent and benefits strongly from Final-tier SSAA.
export function createFilmContract() {
  const compute = makeWorkerCompute(
    () => new Worker(new URL('./GeodesicCompute.js', import.meta.url), { type: 'module' }),
    null,
    { buildMessage: (params) => ({ type: 'computePoincare', params }) }
  );
  return {
    id: 'geodesic',
    needsResolution: false,
    async computeAsync(params, ctx) { return compute.run(params, ctx); },
    draw(c, W, H, data, params) { drawPoincare(c, W, H, data, params.nOrbits); },
    dispose() { compute.dispose(); },
  };
}

const tabStyle = (active) => ({
  padding: '6px 14px',
  cursor: 'pointer',
  background: active ? '#1a1a1e' : 'transparent',
  color: active ? '#aabbdd' : '#556677',
  border: 'none',
  borderBottom: active ? '2px solid #4466aa' : '2px solid transparent',
  fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
  fontSize: '11px',
  letterSpacing: '0.5px',
  transition: 'all 0.2s',
});

const infoBoxStyle = {
  background: '#0e0e11',
  border: '1px solid #1e1e22',
  borderRadius: '3px',
  padding: '8px',
  fontSize: '8px',
  color: '#556677',
  lineHeight: '1.6',
};

export default function GeodesicModule({ PhysicsNarrative }) {
  const [activeTab, setActiveTab] = useState('poincare');
  const [params, setParams] = useState({
    bRing: config.parameters[0].default,
    mRing: config.parameters[1].default,
    angMom: config.parameters[2].default,
    nOrbits: config.parameters[3].default,
  });
  const [computing, setComputing] = useState(false);
  const [poincareData, setPoincareData] = useState(null);
  const [ricciData, setRicciData] = useState(null);
  const [ricciStep, setRicciStep] = useState(0);
  const [ricciRunning, setRicciRunning] = useState(false);
  const [residualHistory, setResidualHistory] = useState([]);
  const [curvatureStdHistory, setCurvatureStdHistory] = useState([]);
  const [sinkhornHistory, setSinkhornHistory] = useState([]);

  const canvasRef = useRef(null);
  const geodesicWorkerRef = useRef(null);
  const ricciWorkerRef = useRef(null);
  const ricciAnimRef = useRef(null);
  const filmContractRef = useRef(null);
  if (!filmContractRef.current) filmContractRef.current = createFilmContract();
  useEffect(() => () => filmContractRef.current?.dispose(), []);

  // Initialize workers
  useEffect(() => {
    geodesicWorkerRef.current = new Worker(
      new URL('./GeodesicCompute.js', import.meta.url),
      { type: 'module' }
    );
    ricciWorkerRef.current = new Worker(
      new URL('./RicciFlow.js', import.meta.url),
      { type: 'module' }
    );

    geodesicWorkerRef.current.onmessage = (e) => {
      if (e.data.type === 'poincareResult') {
        setPoincareData(e.data.data);
        setComputing(false);
        // Initialize Ricci from Poincare data
        ricciWorkerRef.current.postMessage({
          type: 'initRicci',
          params: {
            poincareData: e.data.data,
            gridSize: 40,
            bRing: params.bRing,
          },
        });
      }
    };

    ricciWorkerRef.current.onmessage = (e) => {
      if (e.data.type === 'ricciInit') {
        setRicciData(e.data.data);
        setRicciStep(0);
        setResidualHistory([]);
        setCurvatureStdHistory([]);
        setSinkhornHistory([]);
      }
      if (e.data.type === 'ricciStep') {
        const d = e.data.data;
        setRicciData(d);
        setRicciStep(d.step);
        setResidualHistory(prev => [...prev.slice(-199), { step: d.step, value: d.residual }]);
        setCurvatureStdHistory(prev => [...prev.slice(-199), { step: d.step, value: d.kStd }]);
        setSinkhornHistory(prev => [...prev.slice(-199), { step: d.step, value: d.sinkhornW }]);
      }
    };

    return () => {
      geodesicWorkerRef.current?.terminate();
      ricciWorkerRef.current?.terminate();
      if (ricciAnimRef.current) cancelAnimationFrame(ricciAnimRef.current);
    };
  }, []);

  const computePoincare = useCallback(() => {
    setComputing(true);
    geodesicWorkerRef.current?.postMessage({
      type: 'computePoincare',
      params: {
        bRing: params.bRing,
        mRing: params.mRing,
        angMom: params.angMom,
        nOrbits: params.nOrbits,
      },
    });
  }, [params]);

  // Auto-compute on mount
  useEffect(() => { computePoincare(); }, []);

  // Ricci flow animation loop
  const toggleRicciFlow = useCallback(() => {
    if (ricciRunning) {
      setRicciRunning(false);
      if (ricciAnimRef.current) cancelAnimationFrame(ricciAnimRef.current);
    } else {
      setRicciRunning(true);
      const step = () => {
        ricciWorkerRef.current?.postMessage({
          type: 'stepRicci',
          params: { nSubsteps: 5, dt: 0.0005 },
        });
        ricciAnimRef.current = requestAnimationFrame(step);
      };
      ricciAnimRef.current = requestAnimationFrame(step);
    }
  }, [ricciRunning]);

  // Stop animation when leaving ricci tab
  useEffect(() => {
    if (activeTab !== 'ricci' && ricciRunning) {
      setRicciRunning(false);
      if (ricciAnimRef.current) cancelAnimationFrame(ricciAnimRef.current);
    }
  }, [activeTab]);

  const handleParamChange = (key, value) => {
    setParams(prev => ({ ...prev, [key]: value }));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Tabs */}
      <div style={{ display: 'flex', gap: '2px', marginBottom: '10px', flexShrink: 0 }}>
        <button style={tabStyle(activeTab === 'poincare')} onClick={() => setActiveTab('poincare')}>
          POINCAR\u00C9 SECTION
        </button>
        <button style={tabStyle(activeTab === 'ricci')} onClick={() => setActiveTab('ricci')}>
          RICCI FLOW
        </button>
        <button style={tabStyle(activeTab === 'equivalence')} onClick={() => setActiveTab('equivalence')}>
          EQUIVALENCE
        </button>
      </div>

      {/* POINCARE TAB */}
      {activeTab === 'poincare' && (
        <div style={{ display: 'flex', gap: '12px', flex: 1, minHeight: 0 }}>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <GeodesicRenderer poincareData={poincareData} nOrbits={params.nOrbits} externalCanvasRef={canvasRef} />
            <AnimationTimeline
              parameters={config.parameters}
              values={params}
              onValuesChange={handleParamChange}
              onCompute={computePoincare}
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
            onCompute={computePoincare}
            computing={computing}
          >
            <div style={infoBoxStyle}>
              <div style={{ color: '#6677aa', marginBottom: '4px', fontSize: '9px' }}>FLI COLORING</div>
              <div>Blue → regular (KAM tori)</div>
              <div>Red → chaotic (positive λ)</div>
              <div style={{ marginTop: '4px', color: '#445566' }}>MEGNO ~ ∫ K_sec dτ</div>
              <div style={{ color: '#445566' }}>Jacobi: D²J/ds² + R(J,γ̇)J = 0</div>
            </div>
          </ParameterPanel>
        </div>
      )}

      {/* RICCI FLOW TAB */}
      {activeTab === 'ricci' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1, minHeight: 0 }}>
          <div style={{ display: 'flex', gap: '10px' }}>
            <RicciHeatmap ricciData={ricciData} ricciStep={ricciStep} />
            <div style={{ width: '160px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <button
                onClick={toggleRicciFlow}
                style={{
                  background: ricciRunning ? '#442222' : '#223355',
                  color: ricciRunning ? '#ff8866' : '#aabbdd',
                  border: `1px solid ${ricciRunning ? '#663333' : '#334466'}`,
                  padding: '10px',
                  borderRadius: '3px',
                  cursor: 'pointer',
                  fontSize: '10px',
                  fontFamily: 'inherit',
                }}
              >
                {ricciRunning ? '\u25FC STOP FLOW' : '\u25B6 START RICCI FLOW'}
              </button>
              <button
                onClick={computePoincare}
                disabled={computing}
                style={{
                  background: '#1e1e22',
                  color: '#7788aa',
                  border: '1px solid #2a2a3e',
                  padding: '6px',
                  borderRadius: '3px',
                  cursor: 'pointer',
                  fontSize: '9px',
                  fontFamily: 'inherit',
                }}
              >
                \u21BB REINITIALIZE FROM POINCAR\u00C9
              </button>
              <div style={infoBoxStyle}>
                <div style={{ color: '#ff6644', marginBottom: '2px' }}>PDE RESIDUAL</div>
                <div>L = ‖∂g/∂t + 2Ric(g)‖²</div>
                <div style={{ marginTop: '4px', color: '#44aaff' }}>CURVATURE σ(K)</div>
                <div>Uniformization: K → const</div>
                <div style={{ marginTop: '4px', color: '#44ff88' }}>SINKHORN W_ε</div>
                <div>W_ε(K, K_target) → 0</div>
                <div style={{ marginTop: '6px', color: '#445566', borderTop: '1px solid #1e1e22', paddingTop: '4px' }}>
                  Ricci flow smooths negative-curvature singularities (chaos) into uniform geometry.
                </div>
              </div>
            </div>
          </div>
          <FlowHistory
            residualHistory={residualHistory}
            curvatureStdHistory={curvatureStdHistory}
            sinkhornHistory={sinkhornHistory}
            ricciStep={ricciStep}
          />
        </div>
      )}

      {/* EQUIVALENCE TAB */}
      {activeTab === 'equivalence' && PhysicsNarrative && (
        <div style={{ flex: 1, overflowY: 'auto', minHeight: 0 }}>
          <PhysicsNarrative />
        </div>
      )}
    </div>
  );
}
