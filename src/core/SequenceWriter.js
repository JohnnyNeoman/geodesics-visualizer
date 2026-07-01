// SequenceWriter.js — stream a PNG sequence + manifest to a folder on disk
// via the File System Access API (handoff §8).
//
// Replaces the in-memory JSZip buffer for Final renders: no multi-GB buffer
// (no tab crash on long 4K runs), a failure at frame N keeps 0..N-1, cancel
// stops cleanly, and resume skips already-written frames. On-disk layout is
// exactly `ffmpeg -framerate 24 -i frame_%05d.png ...`.

function pad5(n) { return String(n).padStart(5, '0'); }

export function isSupported() {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

export default class SequenceWriter {
  constructor() {
    this.dir = null;       // chosen parent directory handle
    this.sub = null;       // job subdirectory handle
    this.jobName = null;
    this.written = new Set(); // frame indices already on disk (for resume)
  }

  /** Prompt the user to pick an output folder; create a job subfolder. */
  async open(jobName) {
    if (!isSupported()) {
      throw new Error('File System Access API unavailable (use a Chromium browser).');
    }
    this.jobName = jobName;
    this.dir = await window.showDirectoryPicker({ mode: 'readwrite' });
    this.sub = await this.dir.getDirectoryHandle(jobName, { create: true });
    await this._scanExisting();
    return this.sub;
  }

  /** Reuse an already-granted directory handle (no second picker). */
  async openWithHandle(dirHandle, jobName) {
    this.jobName = jobName;
    this.dir = dirHandle;
    this.sub = await dirHandle.getDirectoryHandle(jobName, { create: true });
    await this._scanExisting();
    return this.sub;
  }

  async _scanExisting() {
    this.written.clear();
    try {
      for await (const [name] of this.sub.entries()) {
        const m = /^frame_(\d+)\.png$/.exec(name);
        if (m) this.written.add(parseInt(m[1], 10));
      }
    } catch (_) { /* directory just created or not iterable */ }
  }

  hasFrame(i) { return this.written.has(i); }

  /** Write one frame PNG. Skips if already present (resume). */
  async write(frameIndex, blob, { overwrite = false } = {}) {
    if (!overwrite && this.written.has(frameIndex)) return false;
    const fh = await this.sub.getFileHandle(`frame_${pad5(frameIndex)}.png`, { create: true });
    const w = await fh.createWritable();
    await w.write(blob);
    await w.close();
    this.written.add(frameIndex);
    return true;
  }

  /** Write the manifest (and optional CDL/LUT sidecars) into the job folder. */
  async writeManifest(manifestObj, sidecars = {}) {
    const fh = await this.sub.getFileHandle('manifest.json', { create: true });
    const w = await fh.createWritable();
    await w.write(JSON.stringify(manifestObj, null, 2));
    await w.close();
    for (const [name, content] of Object.entries(sidecars)) {
      if (content == null) continue;
      const sh = await this.sub.getFileHandle(name, { create: true });
      const sw = await sh.createWritable();
      await sw.write(content);
      await sw.close();
    }
  }

  ffmpegCommand(fps = 24) {
    return `ffmpeg -framerate ${fps} -i frame_%05d.png -c:v libx264 -pix_fmt yuv420p -crf 16 ${this.jobName || 'out'}.mp4`;
  }
}
