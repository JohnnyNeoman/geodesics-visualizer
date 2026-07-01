import React from 'react';

const styles = {
  panel: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    padding: '12px',
    background: '#101012',
    borderLeft: '1px solid #1e1e22',
    overflowY: 'auto',
    minWidth: '180px',
    maxWidth: '220px',
  },
  label: {
    color: '#7788aa',
    fontSize: '10px',
    display: 'flex',
    justifyContent: 'space-between',
    marginBottom: '2px',
  },
  value: {
    color: '#aabbcc',
    fontWeight: 500,
  },
  slider: {
    width: '100%',
    accentColor: '#4466aa',
    cursor: 'pointer',
    height: '4px',
  },
  select: {
    width: '100%',
    background: '#141416',
    color: '#aabbcc',
    border: '1px solid #1e1e22',
    borderRadius: '3px',
    padding: '4px',
    fontSize: '10px',
    fontFamily: 'inherit',
    cursor: 'pointer',
  },
  button: {
    padding: '8px 12px',
    fontSize: '11px',
    fontWeight: 700,
    border: '1px solid #1e1e22',
    borderRadius: '4px',
    fontFamily: 'inherit',
    letterSpacing: '0.5px',
    transition: 'all 0.15s',
  },
  presetGroup: {
    borderTop: '1px solid #1e1e22',
    paddingTop: '8px',
    marginTop: '4px',
  },
  sectionTitle: {
    color: '#556677',
    fontSize: '9px',
    textTransform: 'uppercase',
    letterSpacing: '1px',
    marginBottom: '4px',
  },
};

function formatValue(val, param) {
  if (param.type === 'int') return Math.round(val).toString();
  if (param.type === 'float') {
    const decimals = param.step && param.step < 0.01 ? 4 : param.step && param.step < 0.1 ? 3 : 2;
    return Number(val).toFixed(decimals);
  }
  return String(val);
}

export default function ParameterPanel({
  parameters = [],
  values = {},
  onChange,
  presets = {},
  onCompute,
  computing = false,
  children,
}) {
  const handlePreset = (presetName) => {
    const preset = presets[presetName];
    if (preset) {
      const excludeKeys = new Set(
        parameters.filter(p => p.excludeFromPresets).map(p => p.key)
      );
      Object.entries(preset).forEach(([key, val]) => {
        if (!excludeKeys.has(key)) onChange(key, val);
      });
    }
  };

  return (
    <div style={styles.panel}>
      {parameters.map((param) => {
        const val = values[param.key] ?? param.default;
        if (param.type === 'enum') {
          return (
            <div key={param.key}>
              <div style={styles.label}>
                <span>{param.label}</span>
              </div>
              <select
                style={styles.select}
                value={val}
                onChange={(e) => onChange(param.key, e.target.value)}
              >
                {param.options.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>
          );
        }
        return (
          <div key={param.key}>
            <div style={styles.label}>
              <span>{param.label}{param.unit ? ` (${param.unit})` : ''}</span>
              <span style={styles.value}>{formatValue(val, param)}</span>
            </div>
            <input
              type="range"
              style={styles.slider}
              min={param.min}
              max={param.max}
              step={param.step ?? (param.type === 'int' ? 1 : (param.max - param.min) / 200)}
              value={val}
              onChange={(e) => {
                const v = param.type === 'int' ? parseInt(e.target.value) : parseFloat(e.target.value);
                onChange(param.key, v);
              }}
            />
          </div>
        );
      })}

      {Object.keys(presets).length > 0 && (
        <div style={styles.presetGroup}>
          <div style={styles.sectionTitle}>Presets</div>
          <select
            style={styles.select}
            value=""
            onChange={(e) => { if (e.target.value) handlePreset(e.target.value); }}
          >
            <option value="">Load preset...</option>
            {Object.keys(presets).map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        </div>
      )}

      {onCompute && (
        <button
          style={{
            ...styles.button,
            background: computing ? '#1e1e22' : '#4466aa',
            color: computing ? '#556677' : '#e0e8f0',
          }}
          onClick={onCompute}
          disabled={computing}
        >
          {computing ? 'COMPUTING...' : 'COMPUTE'}
        </button>
      )}

      {children}
    </div>
  );
}
