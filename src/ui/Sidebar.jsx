import React from 'react';

const categories = [
  { id: 'hamiltonian-chaos', label: 'Hamiltonian Chaos' },
  { id: 'continuous-chaos', label: 'Continuous Chaos' },
  { id: 'fractal-topology', label: 'Fractal Topology' },
  { id: 'geometric-flow', label: 'Geometric Flow' },
  { id: 'wave-optics', label: 'Wave Optics' },
];

const styles = {
  sidebar: {
    width: '200px',
    minWidth: '200px',
    background: '#101012',
    borderRight: '1px solid #1e1e22',
    display: 'flex',
    flexDirection: 'column',
    overflowY: 'auto',
  },
  header: {
    padding: '12px 14px',
    borderBottom: '1px solid #1e1e22',
  },
  title: {
    fontSize: '11px',
    fontWeight: 700,
    color: '#aabbdd',
    letterSpacing: '1px',
  },
  subtitle: {
    fontSize: '8px',
    color: '#445566',
    marginTop: '3px',
  },
  category: {
    padding: '8px 14px 4px',
    fontSize: '9px',
    color: '#556677',
    textTransform: 'uppercase',
    letterSpacing: '1px',
  },
  item: (active) => ({
    padding: '6px 14px 6px 22px',
    cursor: 'pointer',
    background: active ? '#1a1a1e' : 'transparent',
    color: active ? '#aabbdd' : '#7788aa',
    fontSize: '11px',
    borderLeft: active ? '2px solid #4466aa' : '2px solid transparent',
    transition: 'all 0.15s',
  }),
  description: {
    fontSize: '8px',
    color: '#445566',
    padding: '2px 14px 6px 22px',
    lineHeight: '1.4',
  },
};

export default function Sidebar({ modules, activeModuleId, onSelectModule }) {
  const grouped = {};
  for (const mod of modules) {
    const cat = mod.category || 'other';
    if (!grouped[cat]) grouped[cat] = [];
    grouped[cat].push(mod);
  }

  return (
    <div style={styles.sidebar}>
      <div style={styles.header}>
        <div style={styles.title}>GEODESIC VISUALIZER</div>
        <div style={styles.subtitle}>
          Hamiltonian chaos × fractal topology × quantum localization
        </div>
      </div>

      {categories.map((cat) => {
        const mods = grouped[cat.id];
        if (!mods || mods.length === 0) return null;
        return (
          <div key={cat.id}>
            <div style={styles.category}>{cat.label}</div>
            {mods.map((mod) => (
              <div
                key={mod.id}
                style={styles.item(mod.id === activeModuleId)}
                onClick={() => onSelectModule(mod.id)}
              >
                {mod.name}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
