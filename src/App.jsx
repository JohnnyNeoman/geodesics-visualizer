import React, { useState, useEffect, Suspense, useCallback } from 'react';
import Sidebar from './ui/Sidebar.jsx';
import PhysicsNarrative from './ui/PhysicsNarrative.jsx';
import { modules } from './moduleRegistry.js';

const styles = {
  root: {
    display: 'flex',
    height: '100vh',
    width: '100vw',
    overflow: 'hidden',
    background: '#0b0b0e',
  },
  main: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    padding: '12px',
  },
  loading: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
    color: '#556677',
    fontSize: '12px',
  },
};

export default function App() {
  const [activeModuleId, setActiveModuleId] = useState(modules[0]?.id || 'geodesic');
  const [ModuleComponent, setModuleComponent] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadModule = useCallback(async (moduleId) => {
    setLoading(true);
    const entry = modules.find((m) => m.id === moduleId);
    if (!entry) return;
    try {
      const mod = await entry.load();
      setModuleComponent(() => mod.Renderer);
    } catch (err) {
      console.error(`Failed to load module ${moduleId}:`, err);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadModule(activeModuleId);
  }, [activeModuleId, loadModule]);

  const handleSelectModule = (id) => {
    if (id !== activeModuleId) {
      setActiveModuleId(id);
    }
  };

  return (
    <div style={styles.root}>
      <Sidebar
        modules={modules}
        activeModuleId={activeModuleId}
        onSelectModule={handleSelectModule}
      />
      <div style={styles.main}>
        {loading ? (
          <div style={styles.loading}>Loading module...</div>
        ) : ModuleComponent ? (
          <ModuleComponent PhysicsNarrative={PhysicsNarrative} />
        ) : (
          <div style={styles.loading}>No module loaded</div>
        )}
      </div>
    </div>
  );
}
