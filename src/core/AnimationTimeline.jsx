import React, { useState, useRef, useCallback, useEffect } from 'react';
import { FILM_FORMATS, exportPNGSequence } from './FrameExporter.js';
import { sample as sampleTracks } from './Interpolation.js';
import RenderEngine, { TIERS } from './RenderEngine.js';
import SequenceWriter, { isSupported as fsSupported } from './SequenceWriter.js';
import { build as buildManifest } from './Manifest.js';
import { getPreset, PRESET_NAMES } from './lookPresets.js';
import { imageDataToLinear, linearToImageData } from './ColorManagement.js';
import { apply as applyLook } from './LookGrade.js';
import { buildCube, buildCdl } from './Cdl.js';

const styles = {
  container: { background: '#101012', borderTop: '1px solid #1e1e22', padding: '0', fontSize: '10px', fontFamily: "'JetBrains Mono', monospace", color: '#7788aa' },
  header: { display: 'flex', alignItems: 'center', padding: '6px 10px', cursor: 'pointer', userSelect: 'none', gap: '6px' },
  headerLabel: { fontSize: '9px', textTransform: 'uppercase', letterSpacing: '1px', color: '#556677' },
  body: { padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: '6px' },
  row: { display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' },
  btn: { padding: '3px 8px', fontSize: '9px', fontFamily: 'inherit', border: '1px solid #1e1e22', borderRadius: '3px', cursor: 'pointer', background: '#141416', color: '#7788aa' },
  btnActive: { background: '#4466aa', color: '#e0e8f0', border: '1px solid #4466aa' },
  input: { width: '50px', padding: '2px 4px', fontSize: '9px', fontFamily: 'inherit', background: '#141416', color: '#aabbcc', border: '1px solid #1e1e22', borderRadius: '3px', textAlign: 'center' },
  select: { padding: '2px 4px', fontSize: '9px', fontFamily: 'inherit', background: '#141416', color: '#aabbcc', border: '1px solid #1e1e22', borderRadius: '3px', cursor: 'pointer' },
  keyframeRow: { display: 'flex', alignItems: 'center', gap: '4px', padding: '3px 0', borderBottom: '1px solid #1e1e22', flexWrap: 'wrap' },
  progressBar: { width: '100%', height: '4px', background: '#1e1e22', borderRadius: '2px', overflow: 'hidden' },
  progressFill: (pct, color = '#4466aa') => ({ width: `${pct}%`, height: '100%', background: color, transition: 'width 0.1s' }),
  label: { color: '#556677', fontSize: '9px', minWidth: '40px' },
  section: { borderTop: '1px solid #1e1e22', paddingTop: '6px', marginTop: '2px' },
  sliderLabel: { color: '#7788aa', fontSize: '9px', display: 'flex', justifyContent: 'space-between', width: '100%' },
  slider: { width: '100%', accentColor: '#4466aa', cursor: 'pointer', height: '3px' },
};

// A compact slider for look controls.
function LookSlider({ label, value, min, max, step, onChange, fmt }) {
  return (
    <div style={{ width: '100%' }}>
      <div style={styles.sliderLabel}>
        <span>{label}</span>
        <span style={{ color: '#aabbcc' }}>{fmt ? fmt(value) : Number(value).toFixed(2)}</span>
      </div>
      <input type="range" style={styles.slider} min={min} max={max} step={step}
        value={value} onChange={(e) => onChange(parseFloat(e.target.value))} />
    </div>
  );
}

export default function AnimationTimeline({
  parameters = [],
  values = {},
  onValuesChange,
  onCompute,
  canvasRef,
  moduleId = 'module',
  filmContract = null,
  motionPresets = {},
}) {
  const [expanded, setExpanded] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentFrame, setCurrentFrame] = useState(0);
  const [totalFrames, setTotalFrames] = useState(240);
  const [fps, setFps] = useState(24);
  const [seed, setSeed] = useState(1337);
  const [tier, setTier] = useState('scout');
  const [exportFormat, setExportFormat] = useState('1080p');

  // Keyframe tracks: { paramKey: { keys:[{frame,value}], space, easing, interp, integer } }
  const [tracks, setTracks] = useState({});
  const [addingKeyframe, setAddingKeyframe] = useState('');

  // Look state
  const [look, setLook] = useState(() => getPreset('gm_frozen'));
  const [lookOpen, setLookOpen] = useState(false);
  const [previewGrade, setPreviewGrade] = useState(false);

  // Render state
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(null); // {frame,total,elapsed,eta,fps}
  const [renderMsg, setRenderMsg] = useState('');
  const abortRef = useRef(null);

  // legacy ZIP export state
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);

  const intervalRef = useRef(null);
  const frameRef = useRef(0);

  const keyframeableParams = parameters.filter((p) => p.keyframeable);

  const setLookField = (path, value) => {
    setLook((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      const parts = path.split('.');
      let o = next;
      for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
      o[parts[parts.length - 1]] = value;
      return next;
    });
  };

  // --- interpolation ---------------------------------------------------------
  const applyFrame = useCallback((frame) => {
    const vals = sampleTracks(tracks, frame, totalFrames);
    for (const [key, val] of Object.entries(vals)) onValuesChange(key, val);
  }, [tracks, totalFrames, onValuesChange]);

  const togglePlay = useCallback(() => {
    if (playing) { clearInterval(intervalRef.current); setPlaying(false); return; }
    if (Object.keys(tracks).length === 0) return;
    setPlaying(true);
    frameRef.current = currentFrame;
    intervalRef.current = setInterval(() => {
      frameRef.current = (frameRef.current + 1) % totalFrames;
      setCurrentFrame(frameRef.current);
      applyFrame(frameRef.current);
      onCompute();
    }, 1000 / fps);
  }, [playing, currentFrame, totalFrames, fps, tracks, applyFrame, onCompute]);

  const stop = useCallback(() => {
    clearInterval(intervalRef.current); setPlaying(false);
    setCurrentFrame(0); frameRef.current = 0; applyFrame(0); onCompute();
  }, [applyFrame, onCompute]);

  const stepFrame = useCallback((delta) => {
    const next = Math.max(0, Math.min(totalFrames - 1, currentFrame + delta));
    setCurrentFrame(next); frameRef.current = next; applyFrame(next); onCompute();
  }, [currentFrame, totalFrames, applyFrame, onCompute]);

  useEffect(() => () => clearInterval(intervalRef.current), []);

  // --- keyframe track editing ------------------------------------------------
  const addTrack = (paramKey) => {
    const param = parameters.find((p) => p.key === paramKey);
    if (!param) return;
    const current = values[paramKey] ?? param.default;
    setTracks((prev) => ({
      ...prev,
      [paramKey]: {
        keys: [
          { frame: 0, value: current },
          { frame: Math.max(1, totalFrames - 1), value: param.max ?? current * 2 },
        ],
        space: param.space || 'linear',
        easing: 'easeInOut',
        interp: 'linear',
        integer: param.type === 'int',
      },
    }));
    setAddingKeyframe('');
  };
  const removeTrack = (key) => setTracks((prev) => { const n = { ...prev }; delete n[key]; return n; });
  const setTrackField = (key, field, val) =>
    setTracks((prev) => ({ ...prev, [key]: { ...prev[key], [field]: val } }));
  const updateKey = (key, idx, field, val) =>
    setTracks((prev) => {
      const t = { ...prev[key] };
      t.keys = t.keys.map((k, i) => (i === idx ? { ...k, [field]: parseFloat(val) || 0 } : k));
      return { ...prev, [key]: t };
    });
  // Load a curated "maximum interest" motion sweep: sets frames/fps/look,
  // base params, and the keyframe tracks in one click.
  const applyMotion = (name) => {
    const mp = motionPresets[name];
    if (!mp) return;
    if (mp.totalFrames) setTotalFrames(mp.totalFrames);
    if (mp.fps) setFps(mp.fps);
    if (mp.look) setLook(getPreset(mp.look));
    if (mp.params) for (const [k, v] of Object.entries(mp.params)) onValuesChange(k, v);
    if (mp.tracks) setTracks(JSON.parse(JSON.stringify(mp.tracks)));
    setCurrentFrame(0); frameRef.current = 0;
    if (onCompute) onCompute();
  };

  const addMidKey = (key) =>
    setTracks((prev) => {
      const t = { ...prev[key] };
      const sorted = t.keys.slice().sort((a, b) => a.frame - b.frame);
      const mid = sampleTracks({ [key]: t }, currentFrame)[key];
      t.keys = [...sorted, { frame: currentFrame, value: mid ?? sorted[0].value }]
        .sort((a, b) => a.frame - b.frame);
      return { ...prev, [key]: t };
    });

  // --- look preview (before/after on the visible canvas) ---------------------
  const renderGradePreview = useCallback(() => {
    const canvas = canvasRef?.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    if (look.bypass) return;
    const raw = ctx.getImageData(0, 0, W, H);
    const lin = imageDataToLinear(raw);
    const graded = applyLook(lin, look, { seed: seed >>> 0, frameIndex: currentFrame });
    ctx.putImageData(linearToImageData(graded, W, H), 0, 0);
  }, [canvasRef, look, seed, currentFrame]);

  const toggleGradePreview = () => {
    const on = !previewGrade;
    setPreviewGrade(on);
    if (on) renderGradePreview();
    else onCompute(); // restore ground truth
  };

  // --- build the sequence spec ----------------------------------------------
  const buildSpec = useCallback(() => {
    const fmt = FILM_FORMATS[exportFormat];
    return {
      module: moduleId,
      seed: seed >>> 0,
      format: { name: exportFormat, width: fmt.width, height: fmt.height, aspect: fmt.aspect },
      supersample: TIERS[tier].supersample,
      fps,
      totalFrames,
      params: { ...values },
      tracks,
      look,
      colormap: values.colorMode || null,
    };
  }, [exportFormat, moduleId, seed, tier, fps, totalFrames, values, tracks, look]);

  // --- Final/Scout render to a folder ---------------------------------------
  const handleRenderToFolder = async () => {
    if (!fsSupported()) {
      setRenderMsg('File System Access API unavailable — use the ZIP export or a Chromium browser.');
      return;
    }
    setRendering(true);
    setRenderMsg('');
    setProgress({ frame: 0, total: totalFrames });
    const spec = buildSpec();
    const writer = new SequenceWriter();
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const job = `${moduleId}_${tier}_${exportFormat.replace(/\s+/g, '')}_${Date.now()}`;
      await writer.open(job);

      // Flat + CDL: emit the creative grade as non-destructive sidecars
      // (accurate .cube LUT + lightweight ASC-CDL) alongside the 16-bit frames.
      const isFlat = look.output === 'flat-cdl' && !look.bypass;
      const sidecars = isFlat
        ? { 'grade.cube': buildCube(look, 33), 'grade.cdl': buildCdl(look, `${moduleId}_${look.preset}`) }
        : {};
      await writer.writeManifest(
        buildManifest(spec, { tier, cdlSidecar: isFlat ? 'grade.cdl' : null }), sidecars
      );

      const engine = new RenderEngine(filmContract, {
        visibleCanvas: canvasRef?.current,
        recompute: async (p) => {
          for (const [k, v] of Object.entries(p)) onValuesChange(k, v);
          onCompute();
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        },
      });

      await engine.renderSequence(spec, {
        tier, writer, signal: ac.signal,
        onProgress: (pr) => setProgress(pr),
      });

      await writer.writeManifest(buildManifest(spec, { tier, cdlSidecar: isFlat ? 'grade.cdl' : null }));
      setRenderMsg(`Done → ${job}/  ·  ${writer.ffmpegCommand(fps)}${isFlat ? '  ·  + grade.cube / grade.cdl' : ''}`);
    } catch (err) {
      if (err?.name === 'AbortError') setRenderMsg('Render cancelled. Completed frames kept on disk.');
      else setRenderMsg(`Error: ${err.message || err}`);
    } finally {
      setRendering(false);
      abortRef.current = null;
    }
  };

  const cancelRender = () => { abortRef.current?.abort(); };

  // --- legacy ZIP export (short Scout loops) ---------------------------------
  const handleExportZip = async () => {
    if (!canvasRef?.current || Object.keys(tracks).length === 0) return;
    setExporting(true); setExportProgress(0);
    const renderFrame = async (frameIndex) => {
      applyFrame(frameIndex); setCurrentFrame(frameIndex); onCompute();
      await new Promise((r) => setTimeout(r, 200));
    };
    await exportPNGSequence(canvasRef.current, totalFrames, renderFrame,
      (done, total) => setExportProgress(Math.round((done / total) * 100)), moduleId);
    setExporting(false); setExportProgress(0);
  };

  const progressPct = totalFrames > 0 ? (currentFrame / (totalFrames - 1)) * 100 : 0;
  const renderPct = progress && progress.total ? (progress.frame / progress.total) * 100 : 0;
  const hasContract = !!(filmContract && typeof filmContract.draw === 'function');

  return (
    <div style={styles.container}>
      <div style={styles.header} onClick={() => setExpanded(!expanded)}>
        <span style={{ color: '#4466aa' }}>{expanded ? '\u25BE' : '\u25B8'}</span>
        <span style={styles.headerLabel}>Render Instrument</span>
        {Object.keys(tracks).length > 0 && (
          <span style={{ color: '#4466aa', fontSize: '8px' }}>
            {Object.keys(tracks).length} track{Object.keys(tracks).length > 1 ? 's' : ''}
          </span>
        )}
        <span style={{ color: hasContract ? '#44aa66' : '#aa6644', fontSize: '8px' }}>
          {hasContract ? `film-ready · ${tier}` : 'canvas-fallback'}
        </span>
        {playing && <span style={{ color: '#44aa66', fontSize: '8px' }}>\u25B6 Playing</span>}
      </div>

      {expanded && (
        <div style={styles.body}>
          {/* Tier selector */}
          <div style={styles.row}>
            <span style={styles.label}>Tier:</span>
            <button style={{ ...styles.btn, ...(tier === 'scout' ? styles.btnActive : {}) }} onClick={() => setTier('scout')}>SCOUT</button>
            <button style={{ ...styles.btn, ...(tier === 'final' ? styles.btnActive : {}) }} onClick={() => setTier('final')}>FINAL</button>
            <span style={{ color: '#445566', fontSize: '8px' }}>SS×{TIERS[tier].supersample}</span>
          </div>

          {/* Transport */}
          <div style={styles.row}>
            <button style={{ ...styles.btn, ...(playing ? styles.btnActive : {}) }} onClick={togglePlay}>{playing ? '\u25A0 STOP' : '\u25B6 PLAY'}</button>
            <button style={styles.btn} onClick={stop}>\u23EE RESET</button>
            <button style={styles.btn} onClick={() => stepFrame(-1)}>\u25C0</button>
            <button style={styles.btn} onClick={() => stepFrame(1)}>\u25B6</button>
            <span style={{ color: '#aabbcc', fontSize: '9px' }}>{currentFrame} / {totalFrames - 1}</span>
          </div>
          <div style={styles.progressBar}><div style={styles.progressFill(progressPct)} /></div>

          {/* Settings */}
          <div style={styles.row}>
            <span style={styles.label}>Frames:</span>
            <input type="number" style={styles.input} value={totalFrames}
              onChange={(e) => setTotalFrames(Math.max(2, parseInt(e.target.value) || 2))} />
            <span style={styles.label}>FPS:</span>
            <input type="number" style={{ ...styles.input, width: '36px' }} value={fps}
              onChange={(e) => setFps(Math.max(1, Math.min(60, parseInt(e.target.value) || 24)))} />
            <span style={styles.label}>Seed:</span>
            <input type="number" style={styles.input} value={seed}
              onChange={(e) => setSeed(parseInt(e.target.value) || 0)} />
          </div>

          {/* Keyframe tracks */}
          <div style={styles.section}>
            <div style={{ ...styles.row, marginBottom: '4px', justifyContent: 'space-between' }}>
              <span style={styles.label}>KEYFRAME TRACKS</span>
              {Object.keys(motionPresets).length > 0 && (
                <select
                  style={{ ...styles.select, maxWidth: '200px' }}
                  value=""
                  title="Load a curated maximum-interest sweep"
                  onChange={(e) => { if (e.target.value) applyMotion(e.target.value); e.target.value = ''; }}
                >
                  <option value="">\u2728 Motion preset\u2026</option>
                  {Object.keys(motionPresets).map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              )}
            </div>
            {Object.entries(tracks).map(([key, t]) => {
              const param = parameters.find((p) => p.key === key);
              const sorted = t.keys.slice().sort((a, b) => a.frame - b.frame);
              const first = sorted[0], last = sorted[sorted.length - 1];
              return (
                <div key={key} style={styles.keyframeRow}>
                  <span style={{ color: '#aabbcc', minWidth: '34px', fontSize: '9px' }}>{param?.label || key}</span>
                  <input type="number" style={{ ...styles.input, width: '54px' }} value={first.value}
                    step={param?.step || 0.01} onChange={(e) => updateKey(key, t.keys.indexOf(first), 'value', e.target.value)} />
                  <span style={{ color: '#556677' }}>\u2192</span>
                  <input type="number" style={{ ...styles.input, width: '54px' }} value={last.value}
                    step={param?.step || 0.01} onChange={(e) => updateKey(key, t.keys.indexOf(last), 'value', e.target.value)} />
                  <select style={styles.select} value={t.easing} onChange={(e) => setTrackField(key, 'easing', e.target.value)}>
                    {['linear', 'easeIn', 'easeOut', 'easeInOut', 'hold'].map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                  <select style={styles.select} value={t.space} onChange={(e) => setTrackField(key, 'space', e.target.value)}>
                    <option value="linear">lin</option><option value="log">log</option>
                  </select>
                  <select style={styles.select} value={t.interp} onChange={(e) => setTrackField(key, 'interp', e.target.value)}>
                    <option value="linear">linear</option><option value="catmullRom">catmull</option><option value="step">step</option>
                  </select>
                  <button style={{ ...styles.btn, padding: '2px 5px' }} title="add key at playhead" onClick={() => addMidKey(key)}>+key</button>
                  <span style={{ color: '#445566', fontSize: '8px' }}>{sorted.length}k</span>
                  <button style={{ ...styles.btn, padding: '2px 5px', color: '#cc4444' }} onClick={() => removeTrack(key)}>\u00D7</button>
                </div>
              );
            })}
            {keyframeableParams.length > Object.keys(tracks).length && (
              <div style={{ ...styles.row, marginTop: '4px' }}>
                <select style={styles.select} value={addingKeyframe}
                  onChange={(e) => { if (e.target.value) addTrack(e.target.value); }}>
                  <option value="">+ Add track...</option>
                  {keyframeableParams.filter((p) => !tracks[p.key]).map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
                </select>
              </div>
            )}
          </div>

          {/* Look panel */}
          <div style={styles.section}>
            <div style={{ ...styles.row, cursor: 'pointer' }} onClick={() => setLookOpen(!lookOpen)}>
              <span style={{ color: '#4466aa' }}>{lookOpen ? '\u25BE' : '\u25B8'}</span>
              <span style={styles.label}>LOOK</span>
              <span style={{ color: '#8899bb', fontSize: '9px' }}>{look.preset}{look.bypass ? ' · bypass' : ''}</span>
            </div>
            {lookOpen && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '4px' }}>
                <div style={styles.row}>
                  <span style={styles.label}>Stock:</span>
                  <select style={styles.select} value={look.preset}
                    onChange={(e) => setLook(getPreset(e.target.value))}>
                    {PRESET_NAMES.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
                <LookSlider label="Exposure (EV)" value={look.exposure} min={-3} max={3} step={0.05} onChange={(v) => setLookField('exposure', v)} />
                <LookSlider label="Contrast" value={look.tone.contrast} min={0.5} max={2} step={0.02} onChange={(v) => setLookField('tone.contrast', v)} />
                <LookSlider label="Color Temp" value={look.whiteBalance.temp} min={-100} max={100} step={1} fmt={(v) => v.toFixed(0)} onChange={(v) => setLookField('whiteBalance.temp', v)} />
                <LookSlider label="Tint" value={look.whiteBalance.tint} min={-100} max={100} step={1} fmt={(v) => v.toFixed(0)} onChange={(v) => setLookField('whiteBalance.tint', v)} />
                <LookSlider label="Saturation" value={look.saturation} min={0} max={2} step={0.02} onChange={(v) => setLookField('saturation', v)} />
                <LookSlider label="Halation" value={look.halation.amount} min={0} max={1} step={0.02} onChange={(v) => setLookField('halation.amount', v)} />
                <LookSlider label="Grain" value={look.grain.amount} min={0} max={1} step={0.02} onChange={(v) => setLookField('grain.amount', v)} />
                <LookSlider label="Black Lift" value={look.lift} min={0} max={0.1} step={0.002} fmt={(v) => v.toFixed(3)} onChange={(v) => setLookField('lift', v)} />
                <LookSlider label="Vignette" value={look.vignette.amount} min={0} max={1} step={0.02} onChange={(v) => setLookField('vignette.amount', v)} />
                <div style={styles.row}>
                  <button style={{ ...styles.btn, ...(look.grain.animate ? styles.btnActive : {}) }} onClick={() => setLookField('grain.animate', !look.grain.animate)}>Grain Animate</button>
                  <button style={{ ...styles.btn, ...(look.redLock ? styles.btnActive : {}) }} onClick={() => setLookField('redLock', !look.redLock)}>Red Lock</button>
                  <button style={{ ...styles.btn, ...(look.bypass ? styles.btnActive : {}) }} onClick={() => setLookField('bypass', !look.bypass)}>Bypass (Sci)</button>
                </div>
                <div style={styles.row}>
                  <span style={styles.label}>Output:</span>
                  <select style={styles.select} value={look.output} onChange={(e) => setLookField('output', e.target.value)}>
                    <option value="baked">Baked Look (8-bit)</option>
                    <option value="flat-cdl">Flat + CDL (16-bit)</option>
                  </select>
                  <button style={{ ...styles.btn, ...(previewGrade ? styles.btnActive : {}) }} onClick={toggleGradePreview}>{previewGrade ? 'Preview: GRADED' : 'Preview: RAW'}</button>
                </div>
              </div>
            )}
          </div>

          {/* Render section */}
          <div style={styles.section}>
            <div style={styles.row}>
              <select style={styles.select} value={exportFormat} onChange={(e) => setExportFormat(e.target.value)}>
                {Object.keys(FILM_FORMATS).map((f) => (
                  <option key={f} value={f}>{f} ({FILM_FORMATS[f].width}\u00D7{FILM_FORMATS[f].height})</option>
                ))}
              </select>
              {!rendering ? (
                <button
                  style={{ ...styles.btn, background: '#336644', color: '#ccddcc', border: '1px solid #336644' }}
                  onClick={handleRenderToFolder}
                  title={Object.keys(tracks).length === 0 ? 'Renders a single still (no keyframe tracks set)' : 'Renders the keyframed sequence'}
                >RENDER \u2192 FOLDER</button>
              ) : (
                <button style={{ ...styles.btn, background: '#663333', color: '#ddcccc', border: '1px solid #663333' }} onClick={cancelRender}>CANCEL</button>
              )}
              <button style={styles.btn} onClick={handleExportZip} disabled={exporting || Object.keys(tracks).length === 0} title="short Scout loops">{exporting ? `ZIP ${exportProgress}%` : 'ZIP'}</button>
            </div>

            {progress && rendering && (
              <>
                <div style={{ ...styles.progressBar, marginTop: '6px' }}>
                  <div style={styles.progressFill(renderPct, '#336644')} />
                </div>
                <div style={{ ...styles.row, marginTop: '4px', color: '#7788aa', fontSize: '8px' }}>
                  <span>frame {progress.frame}/{progress.total}</span>
                  {progress.elapsed != null && <span>· {progress.elapsed.toFixed(1)}s</span>}
                  {progress.eta != null && <span>· ETA {progress.eta.toFixed(1)}s</span>}
                  {progress.fps != null && <span>· {progress.fps.toFixed(2)} fps</span>}
                </div>
              </>
            )}
            {exporting && (
              <div style={{ ...styles.progressBar, marginTop: '4px' }}><div style={styles.progressFill(exportProgress, '#336644')} /></div>
            )}
            {renderMsg && (
              <div style={{ marginTop: '6px', color: '#8899bb', fontSize: '8px', wordBreak: 'break-all' }}>{renderMsg}</div>
            )}
            {!hasContract && (
              <div style={{ marginTop: '4px', color: '#aa8855', fontSize: '8px' }}>
                This module has no film contract yet — renders capture the visible canvas at its display size (no grade, no supersample).
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
