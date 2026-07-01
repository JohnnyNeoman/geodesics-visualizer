// ThinFilmCompute.js — Web Worker: Quasiperiodic thin-film iridescence

import {
  fresnelTransferMatrix, snellAngle, transferMatrixProduct, reflectanceFromMatrix
} from '../../core/TransferMatrix.js';
import {
  CIE_X, CIE_Y, CIE_Z, N_SAMPLES, WAVELENGTH_MIN, WAVELENGTH_STEP, xyzToSRGB
} from '../../core/CIEColorMatch.js';

function buildStack(params) {
  const { nLayers, d0, lambdaMod, alpha, nHigh, nLow } = params;
  const layers = [];
  for (let n = 0; n < nLayers; n++) {
    const thickness = d0 * (1 + lambdaMod * Math.cos(2 * Math.PI * n * alpha));
    const refractiveIndex = (n % 2 === 0) ? nHigh : nLow;
    layers.push({ d: Math.max(thickness, 1), n: refractiveIndex });
  }
  return layers;
}

function spectralReflectance(layers, wavelength_nm, theta_rad) {
  const matrices = layers.map(layer => {
    const cosTheta_j = snellAngle(1.0, layer.n, theta_rad);
    const delta = 2 * Math.PI * layer.n * layer.d * cosTheta_j / wavelength_nm;
    const eta = layer.n * cosTheta_j;
    return fresnelTransferMatrix(delta, eta);
  });
  const Mtotal = transferMatrixProduct(matrices);
  return reflectanceFromMatrix(Mtotal, 1.0, 1.52); // glass substrate
}

function reflectanceToColor(layers, theta_rad) {
  let X = 0, Y = 0, Z = 0;
  for (let i = 0; i < N_SAMPLES; i++) {
    const wl = WAVELENGTH_MIN + i * WAVELENGTH_STEP;
    const R = spectralReflectance(layers, wl, theta_rad);
    X += R * CIE_X[i];
    Y += R * CIE_Y[i];
    Z += R * CIE_Z[i];
  }
  X *= WAVELENGTH_STEP;
  Y *= WAVELENGTH_STEP;
  Z *= WAVELENGTH_STEP;
  return xyzToSRGB(X, Y, Z);
}

function computeSphere(params) {
  const layers = buildStack(params);
  const size = 256;
  const pixels = new Uint8Array(size * size * 3);

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = (2 * px / size - 1);
      const y = (2 * py / size - 1);
      const r2 = x * x + y * y;

      if (r2 > 1) {
        // Outside sphere
        const idx = (py * size + px) * 3;
        pixels[idx] = 7; pixels[idx + 1] = 7; pixels[idx + 2] = 15;
        continue;
      }

      const z = Math.sqrt(1 - r2);
      // Viewing angle = angle between surface normal and view direction
      const theta = Math.acos(z);

      const [cr, cg, cb] = reflectanceToColor(layers, theta);

      // Apply simple diffuse + specular shading
      const diffuse = Math.max(0, 0.3 + 0.7 * z);
      const specular = Math.pow(Math.max(0, z), 32) * 0.4;

      const idx = (py * size + px) * 3;
      pixels[idx] = Math.min(255, Math.round(cr * diffuse + 255 * specular));
      pixels[idx + 1] = Math.min(255, Math.round(cg * diffuse + 255 * specular));
      pixels[idx + 2] = Math.min(255, Math.round(cb * diffuse + 255 * specular));
    }
  }

  return { type: 'sphere', pixels, size };
}

function computeSpectrum(params) {
  const layers = buildStack(params);
  // Compute R(lambda) at normal incidence
  const nWavelengths = 200;
  const spectrum = new Float64Array(nWavelengths);
  const wavelengths = new Float64Array(nWavelengths);

  for (let i = 0; i < nWavelengths; i++) {
    const wl = 380 + (i / (nWavelengths - 1)) * 400; // 380-780nm
    wavelengths[i] = wl;
    spectrum[i] = spectralReflectance(layers, wl, 0);
  }

  // Also compute at a few angles
  const angles = [0, 0.2, 0.4, 0.6, 0.8, 1.0]; // radians
  const angleSpectra = angles.map(theta => {
    const s = new Float64Array(nWavelengths);
    for (let i = 0; i < nWavelengths; i++) {
      s[i] = spectralReflectance(layers, wavelengths[i], theta);
    }
    return { theta, spectrum: s };
  });

  return { type: 'spectrum', wavelengths, spectrum, angleSpectra, nWavelengths };
}

function computeAngleMap(params) {
  const layers = buildStack(params);
  const wSize = 200, aSize = 100;
  const pixels = new Uint8Array(wSize * aSize * 3);

  for (let ai = 0; ai < aSize; ai++) {
    const theta = (ai / aSize) * (Math.PI / 2) * 0.9; // 0 to ~81 degrees
    for (let wi = 0; wi < wSize; wi++) {
      const wl = 380 + (wi / (wSize - 1)) * 400;
      const R = spectralReflectance(layers, wl, theta);

      // Color by R intensity using spectral color of wavelength
      const t = (wl - 380) / 400;
      // Simple spectral approximation
      let r, g, b;
      if (t < 0.25) { r = 128 * (1-t*4); g = 0; b = 255; }
      else if (t < 0.5) { r = 0; g = 255 * ((t-0.25)*4); b = 255 * (1-(t-0.25)*4); }
      else if (t < 0.75) { r = 255 * ((t-0.5)*4); g = 255; b = 0; }
      else { r = 255; g = 255 * (1-(t-0.75)*4); b = 0; }

      const idx = (ai * wSize + wi) * 3;
      pixels[idx] = Math.round(r * R);
      pixels[idx + 1] = Math.round(g * R);
      pixels[idx + 2] = Math.round(b * R);
    }
  }

  return { type: 'angle-map', pixels, wSize, aSize };
}

self.onmessage = function (e) {
  const { type, params, _taskId } = e.data;
  if (type === 'compute') {
    let result;
    if (params.viewMode === 'sphere') result = computeSphere(params);
    else if (params.viewMode === 'spectrum') result = computeSpectrum(params);
    else result = computeAngleMap(params);
    self.postMessage({ type: 'result', data: result, _taskId });
  }
};
