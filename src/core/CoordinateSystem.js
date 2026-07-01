// CoordinateSystem.js — Margins, data↔pixel transforms, axis drawing, zoom/pan

const THEME = {
  gridColor: '#161618',
  gridMinor: '#141416',
  axisColor: '#334466',
  tickColor: '#556688',
  labelColor: '#7788aa',
  font: '10px "JetBrains Mono", monospace',
  fontSmall: '9px "JetBrains Mono", monospace',
};

export default class CoordinateSystem {
  constructor(options = {}) {
    this.margin = {
      left: options.marginLeft ?? 55,
      right: options.marginRight ?? 25,
      top: options.marginTop ?? 25,
      bottom: options.marginBottom ?? 45,
    };
    this.xMin = options.xMin ?? 0;
    this.xMax = options.xMax ?? 1;
    this.yMin = options.yMin ?? 0;
    this.yMax = options.yMax ?? 1;
    this.xLabel = options.xLabel ?? '';
    this.yLabel = options.yLabel ?? '';
    this.canvasWidth = options.width ?? 700;
    this.canvasHeight = options.height ?? 480;
    this.gridLines = options.gridLines ?? 8;
    this.logScaleX = options.logScaleX ?? false;
    this.logScaleY = options.logScaleY ?? false;
  }

  get plotWidth() {
    return this.canvasWidth - this.margin.left - this.margin.right;
  }

  get plotHeight() {
    return this.canvasHeight - this.margin.top - this.margin.bottom;
  }

  get xRange() { return this.xMax - this.xMin; }
  get yRange() { return this.yMax - this.yMin; }

  setDataRange(xMin, xMax, yMin, yMax) {
    this.xMin = xMin; this.xMax = xMax;
    this.yMin = yMin; this.yMax = yMax;
  }

  dataToPixelX(x) {
    return this.margin.left + ((x - this.xMin) / this.xRange) * this.plotWidth;
  }

  dataToPixelY(y) {
    return this.margin.top + this.plotHeight - ((y - this.yMin) / this.yRange) * this.plotHeight;
  }

  dataToPixel(x, y) {
    return [this.dataToPixelX(x), this.dataToPixelY(y)];
  }

  pixelToDataX(px) {
    return this.xMin + ((px - this.margin.left) / this.plotWidth) * this.xRange;
  }

  pixelToDataY(py) {
    return this.yMin + ((this.margin.top + this.plotHeight - py) / this.plotHeight) * this.yRange;
  }

  pixelToData(px, py) {
    return [this.pixelToDataX(px), this.pixelToDataY(py)];
  }

  isInPlotArea(px, py) {
    return px >= this.margin.left && px <= this.margin.left + this.plotWidth
      && py >= this.margin.top && py <= this.margin.top + this.plotHeight;
  }

  drawGrid(ctx) {
    ctx.strokeStyle = THEME.gridColor;
    ctx.lineWidth = 0.5;
    const n = this.gridLines;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      // Vertical
      const x = this.margin.left + t * this.plotWidth;
      ctx.beginPath();
      ctx.moveTo(x, this.margin.top);
      ctx.lineTo(x, this.margin.top + this.plotHeight);
      ctx.stroke();
      // Horizontal
      const y = this.margin.top + t * this.plotHeight;
      ctx.beginPath();
      ctx.moveTo(this.margin.left, y);
      ctx.lineTo(this.margin.left + this.plotWidth, y);
      ctx.stroke();
    }
  }

  drawAxes(ctx) {
    ctx.strokeStyle = THEME.axisColor;
    ctx.lineWidth = 1;
    // Plot border
    ctx.strokeRect(this.margin.left, this.margin.top, this.plotWidth, this.plotHeight);

    ctx.fillStyle = THEME.tickColor;
    ctx.font = THEME.fontSmall;
    ctx.textAlign = 'center';

    const n = this.gridLines;
    // X ticks
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const val = this.xMin + t * this.xRange;
      const px = this.margin.left + t * this.plotWidth;
      ctx.fillText(this._formatTick(val), px, this.canvasHeight - this.margin.bottom + 15);
    }

    // Y ticks
    ctx.textAlign = 'right';
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const val = this.yMin + t * this.yRange;
      const py = this.margin.top + this.plotHeight - t * this.plotHeight;
      ctx.fillText(this._formatTick(val), this.margin.left - 8, py + 3);
    }

    // Labels
    ctx.fillStyle = THEME.labelColor;
    ctx.font = THEME.font;
    ctx.textAlign = 'center';
    if (this.xLabel) {
      ctx.fillText(this.xLabel, this.margin.left + this.plotWidth / 2, this.canvasHeight - 5);
    }
    if (this.yLabel) {
      ctx.save();
      ctx.translate(12, this.margin.top + this.plotHeight / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(this.yLabel, 0, 0);
      ctx.restore();
    }
  }

  _formatTick(val) {
    if (Math.abs(val) < 1e-10) return '0';
    if (Math.abs(val) >= 1000 || (Math.abs(val) < 0.01 && val !== 0)) {
      return val.toExponential(1);
    }
    if (Number.isInteger(val)) return val.toString();
    return val.toFixed(2);
  }

  drawColorBar(ctx, palette, x, y, width, height, labelLow, labelHigh) {
    const steps = height;
    for (let i = 0; i < steps; i++) {
      const t = 1 - i / steps;
      const [r, g, b] = palette(t);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y + i, width, 1);
    }
    ctx.strokeStyle = THEME.axisColor;
    ctx.strokeRect(x, y, width, height);

    ctx.fillStyle = THEME.labelColor;
    ctx.font = THEME.fontSmall;
    ctx.textAlign = 'left';
    if (labelHigh) ctx.fillText(labelHigh, x + width + 4, y + 10);
    if (labelLow) ctx.fillText(labelLow, x + width + 4, y + height - 2);
  }
}
