// save_server.mjs — tiny localhost-only sink that writes PNG/text bodies POSTed
// by the in-browser render-all gallery into ../renders/. No dependencies, no
// external egress; this just lets the browser pipeline stream finished frames
// to disk without the File System Access folder picker.
//
//   node tools/save_server.mjs [port]
//   POST http://localhost:<port>/save/<filename>   body = file bytes
//
import http from 'node:http';
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, '..', 'renders');
const PORT = parseInt(process.argv[2] || '7799', 10);

await mkdir(OUT, { recursive: true });

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (req.method === 'GET') {
    res.writeHead(200, { ...cors, 'Content-Type': 'text/plain' });
    return res.end(`save_server ok -> ${OUT}\n`);
  }
  if (req.method === 'POST' && req.url.startsWith('/save/')) {
    // Allow one or more subfolder levels; sanitize each segment and enforce
    // containment within OUT (no path traversal).
    const rel = decodeURIComponent(req.url.slice('/save/'.length));
    const parts = rel.split('/')
      .map((s) => s.replace(/[^A-Za-z0-9._-]/g, '_'))
      .filter((s) => s && s !== '.' && s !== '..');
    const target = path.resolve(OUT, ...parts);
    if (!target.startsWith(OUT)) { res.writeHead(403, cors); return res.end('bad path'); }
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      try {
        await mkdir(path.dirname(target), { recursive: true });
        const buf = Buffer.concat(chunks);
        await writeFile(target, buf);
        console.log('wrote', parts.join('/'), buf.length, 'bytes');
        res.writeHead(200, { ...cors, 'Content-Type': 'text/plain' });
        res.end('ok');
      } catch (e) {
        res.writeHead(500, cors); res.end(String(e));
      }
    });
    return;
  }
  res.writeHead(404, cors); res.end('not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`save_server listening on http://127.0.0.1:${PORT}  ->  ${OUT}`);
});
