// CanvasRenderer.js — Shared canvas abstraction

const BG_COLOR = '#0b0b0e';
const STAT_COLOR = '#7788aa';
const STAT_FONT = '10px "JetBrains Mono", monospace';

export default class CanvasRenderer {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = options.width ?? canvas.width;
    this.height = options.height ?? canvas.height;
    this.dpr = options.dpr ?? (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  }

  setupHiDPI(width, height) {
    this.width = width;
    this.height = height;
    this.canvas.width = width * this.dpr;
    this.canvas.height = height * this.dpr;
    this.canvas.style.width = width + 'px';
    this.canvas.style.height = height + 'px';
    this.ctx.scale(this.dpr, this.dpr);
  }

  clear(color = BG_COLOR) {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(0, 0, this.width, this.height);
  }

  drawStats(lines, x, y) {
    this.ctx.fillStyle = STAT_COLOR;
    this.ctx.font = STAT_FONT;
    this.ctx.textAlign = 'left';
    for (let i = 0; i < lines.length; i++) {
      this.ctx.fillText(lines[i], x, y + i * 14);
    }
  }

  drawTitle(text, x, y, color = '#aabbdd') {
    this.ctx.fillStyle = color;
    this.ctx.font = '11px "JetBrains Mono", monospace';
    this.ctx.textAlign = 'center';
    this.ctx.fillText(text, x, y);
  }

  blitImageData(imageData, x = 0, y = 0) {
    this.ctx.putImageData(imageData, x, y);
  }
}
