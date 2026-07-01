// FrameExporter.js — Film format definitions + a thin capture helper.
//
// Orchestration of the film-grade render now lives in RenderEngine +
// SequenceWriter. This file keeps the format table (each entry carries its
// aspect, for the grade's letterbox node) and an optional "download as zip"
// path for short Scout loops. Final renders never use JSZip.

export const FILM_FORMATS = {
  'Preview':       { width: 960,  height: 540,  aspect: '16:9'   },
  '1080p':         { width: 1920, height: 1080, aspect: '16:9'   },
  '4K UHD':        { width: 3840, height: 2160, aspect: '16:9'   },
  '4K DCI':        { width: 4096, height: 2160, aspect: '~17:9'  },
  'Anamorphic':    { width: 4096, height: 1716, aspect: '2.39:1' },
  'Academy':       { width: 2048, height: 1536, aspect: '4:3'    },
  'Square':        { width: 2048, height: 2048, aspect: '1:1'    },
  'Vertical 9:16': { width: 1080, height: 1920, aspect: '9:16'   },
  'IMAX 1.43':     { width: 4096, height: 2864, aspect: '1.43:1' },
};

/**
 * Thin capture helper: turn a canvas/OffscreenCanvas into a PNG Blob.
 * Awaits properly (no magic setTimeout). RenderEngine owns the pipeline.
 * @param {HTMLCanvasElement|OffscreenCanvas} surface
 * @returns {Promise<Blob>}
 */
export async function captureSurface(surface) {
  if (typeof surface.convertToBlob === 'function') {
    // OffscreenCanvas
    return surface.convertToBlob({ type: 'image/png' });
  }
  return new Promise((resolve) => surface.toBlob(resolve, 'image/png'));
}

/**
 * Export a PNG sequence as a ZIP file.
 *
 * @param {HTMLCanvasElement} sourceCanvas - The visible canvas to capture from
 * @param {number} totalFrames - Total frames to render
 * @param {Function} renderFrame - async (frameIndex) => void — updates params & renders to sourceCanvas
 * @param {Function} onProgress - (frameIndex, totalFrames) => void
 * @param {string} moduleId - Module name for filename prefix
 * @returns {Promise<void>} - Triggers download when complete
 */
export async function exportPNGSequence(sourceCanvas, totalFrames, renderFrame, onProgress, moduleId = 'frame') {
  // Dynamically import JSZip
  let JSZip;
  try {
    const mod = await import('jszip');
    JSZip = mod.default || mod;
  } catch (err) {
    console.error('JSZip not installed. Run: npm install jszip');
    alert('JSZip is not installed. Install it with: npm install jszip');
    return;
  }

  const zip = new JSZip();
  const folder = zip.folder(`${moduleId}_sequence`);

  for (let i = 0; i < totalFrames; i++) {
    // Render the frame (caller updates params and triggers compute)
    await renderFrame(i);

    // Small delay to allow canvas repaint
    await new Promise(r => setTimeout(r, 50));

    // Capture canvas as PNG blob
    const blob = await new Promise(resolve => sourceCanvas.toBlob(resolve, 'image/png'));
    const paddedIndex = String(i).padStart(5, '0');
    folder.file(`${moduleId}_${paddedIndex}.png`, blob);

    if (onProgress) onProgress(i + 1, totalFrames);
  }

  // Generate and download ZIP
  const content = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(content);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${moduleId}_sequence_${totalFrames}f.zip`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
