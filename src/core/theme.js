// theme.js — Centralized color palette for Geodesic Visualizer

export const THEME = {
  bg: {
    body: '#0b0b0e',
    panel: '#101012',
    input: '#141416',
    activeItem: '#1a1a1e',
    canvas: '#0b0b0e',
    infoBox: '#0e0e11',
    disk: '#0d0d10',
  },
  border: {
    default: '#1e1e22',
    subtle: '#161618',
  },
  grid: '#161618',
  scrollbar: {
    track: '#101012',
    thumb: '#2a2a2e',
    thumbHover: '#3a3a3e',
  },
  text: {
    primary: '#aabbcc',
    secondary: '#7788aa',
    muted: '#556677',
    header: '#aabbdd',
    dim: '#445566',
    accent: '#6677aa',
  },
  accent: {
    primary: '#4466aa',
  },
};

export const infoBoxStyle = {
  background: THEME.bg.infoBox,
  border: `1px solid ${THEME.border.default}`,
  borderRadius: '3px',
  padding: '8px',
  fontSize: '8px',
  color: THEME.text.muted,
  lineHeight: '1.6',
};
