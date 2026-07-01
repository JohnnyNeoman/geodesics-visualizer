// Png16.js — dependency-free 16-bit RGBA PNG encoder (handoff §6.3, §12).
//
// OffscreenCanvas.convertToBlob is 8-bit only, so the `Flat + CDL` 16-bit path
// needs its own encoder. We emit a fully valid PNG (bit depth 16, colour type
// 6 = RGBA) using STORED (uncompressed) DEFLATE blocks — that keeps it
// dependency-free (no zlib/pako) while still producing a standards-compliant
// file any tool can read. Files are larger than compressed PNGs; acceptable
// for a 16-bit flat intermediate handed to a grading tool.

const SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

// --- CRC32 (PNG chunk checksum) ---------------------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes, start = 0, end = bytes.length, seed = 0xffffffff) {
  let c = seed;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return c >>> 0;
}

// --- Adler-32 (zlib checksum) -----------------------------------------------
function adler32(bytes) {
  let a = 1, b = 0;
  const MOD = 65521;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % MOD;
    b = (b + a) % MOD;
  }
  return ((b << 16) | a) >>> 0;
}

// --- zlib stream wrapping raw bytes in STORED deflate blocks -----------------
function zlibStored(raw) {
  const chunks = [];
  // zlib header: CMF=0x78, FLG=0x01 (no dict, fastest)
  chunks.push(new Uint8Array([0x78, 0x01]));
  let offset = 0;
  const MAX = 65535;
  while (offset < raw.length) {
    const len = Math.min(MAX, raw.length - offset);
    const final = offset + len >= raw.length ? 1 : 0;
    const header = new Uint8Array(5);
    header[0] = final;            // BFINAL bit (BTYPE=00 stored)
    header[1] = len & 0xff;
    header[2] = (len >>> 8) & 0xff;
    const nlen = (~len) & 0xffff;
    header[3] = nlen & 0xff;
    header[4] = (nlen >>> 8) & 0xff;
    chunks.push(header);
    chunks.push(raw.subarray(offset, offset + len));
    offset += len;
  }
  const ad = adler32(raw);
  chunks.push(new Uint8Array([(ad >>> 24) & 0xff, (ad >>> 16) & 0xff, (ad >>> 8) & 0xff, ad & 0xff]));
  return concat(chunks);
}

function concat(arrays) {
  let total = 0;
  for (const a of arrays) total += a.length;
  const out = new Uint8Array(total);
  let o = 0;
  for (const a of arrays) { out.set(a, o); o += a.length; }
  return out;
}

function u32be(n) {
  return new Uint8Array([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]);
}

function chunk(type, data) {
  const typeBytes = new Uint8Array([type.charCodeAt(0), type.charCodeAt(1), type.charCodeAt(2), type.charCodeAt(3)]);
  const body = concat([typeBytes, data]);
  const crc = crc32(body);
  return concat([u32be(data.length), body, u32be(crc)]);
}

/**
 * Encode a 16-bit RGBA image to PNG bytes.
 * @param {{data:Uint16Array,width:number,height:number}} img  (big-endian assembled here)
 * @returns {Uint8Array} PNG file bytes
 */
export function encodePng16(img) {
  const { data, width, height } = img;

  // IHDR
  const ihdr = new Uint8Array(13);
  ihdr.set(u32be(width), 0);
  ihdr.set(u32be(height), 4);
  ihdr[8] = 16;  // bit depth
  ihdr[9] = 6;   // colour type RGBA
  ihdr[10] = 0;  // compression
  ihdr[11] = 0;  // filter
  ihdr[12] = 0;  // interlace

  // Raw filtered scanlines: each row = filter byte (0) + width*4 samples * 2 bytes BE
  const rowBytes = width * 4 * 2;
  const raw = new Uint8Array(height * (1 + rowBytes));
  let p = 0;
  for (let y = 0; y < height; y++) {
    raw[p++] = 0; // filter type none
    const base = y * width * 4;
    for (let i = 0; i < width * 4; i++) {
      const v = data[base + i] & 0xffff;
      raw[p++] = (v >>> 8) & 0xff; // big-endian high byte first
      raw[p++] = v & 0xff;
    }
  }

  const idat = zlibStored(raw);

  return concat([
    SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', new Uint8Array(0)),
  ]);
}

/** Wrap encoded bytes in a Blob when in the browser. */
export function pngBlob(u8) {
  if (typeof Blob !== 'undefined') return new Blob([u8], { type: 'image/png' });
  return u8;
}

export default { encodePng16, pngBlob };
