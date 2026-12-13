'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createState } = require('./state');
const { createRoutes } = require('./routes');

const MAX_BODY_BYTES = 1024 * 1024;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

/** Compile '/api/test/:algorithm' into a matcher. */
function compile(pattern) {
  const names = [];
  const re = new RegExp('^' + pattern.replace(/:([A-Za-z]+)/g, (_, n) => { names.push(n); return '([^/]+)'; }) + '/?$');
  return (pathname) => {
    const m = re.exec(pathname);
    if (!m) return null;
    return Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(m[i + 1])]));
  };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) { reject(Object.assign(new Error('Request body too large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (size === 0) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(Object.assign(new Error('Request body is not valid JSON'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function createApp({ dataFile = null, staticDir = null, benchmarkFile = null, corsOrigin = '*' } = {}) {
  const state = createState({ dataFile });
  const routes = createRoutes(state, { benchmarkFile }).map(([method, pattern, handler]) => ({ method, match: compile(pattern), handler }));

  const cors = {
    'Access-Control-Allow-Origin': corsOrigin,
    'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Idempotency-Key',
    'Access-Control-Expose-Headers': 'Retry-After, Idempotent-Replayed',
  };

  function sendJson(res, status, body, headers = {}) {
    const payload = JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(payload), 'Cache-Control': 'no-store', ...cors, ...headers });
    res.end(payload);
  }

  function serveStatic(req, res, pathname) {
    if (!staticDir || (req.method !== 'GET' && req.method !== 'HEAD')) return false;
    const root = path.resolve(staticDir);
    let file = path.resolve(root, '.' + decodeURIComponent(pathname));
    if (file !== root && !file.startsWith(root + path.sep)) return false; // path traversal guard
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'index.html'); // SPA fallback
    if (!fs.existsSync(file)) return false;
    const type = MIME[path.extname(file)] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': file.endsWith('index.html') ? 'no-cache' : 'public, max-age=3600' });
    fs.createReadStream(file).pipe(res);
    return true;
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const pathname = url.pathname;

      if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }

      if (!pathname.startsWith('/api/')) {
        if (serveStatic(req, res, pathname)) return;
        return sendJson(res, 404, { error: 'NOT_FOUND', message: 'Route not found' });
      }

      let pathMatched = false;
      for (const r of routes) {
        const params = r.match(pathname);
        if (!params) continue;
        pathMatched = true;
        if (r.method !== req.method) continue;
        const body = req.method === 'GET' ? {} : await readJsonBody(req);
        const query = Object.fromEntries(url.searchParams);
        const result = await r.handler({ params, query, body, headers: req.headers });
        return sendJson(res, result.status, result.body, result.headers);
      }
      if (pathMatched) return sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED', message: `${req.method} is not allowed for ${pathname}` });
      return sendJson(res, 404, { error: 'NOT_FOUND', message: `No such endpoint: ${pathname}` });
    } catch (err) {
      if (err.status) return sendJson(res, err.status, { error: 'BAD_REQUEST', message: err.message });
      console.error(err);
      return sendJson(res, 500, { error: 'INTERNAL_ERROR', message: 'Internal server error' });
    }
  });

  server.on('close', () => state.flush());
  return { server, state };
}

if (require.main === module) {
  const PORT = Number(process.env.PORT) || 5000;
  const dataFileEnv = process.env.DATA_FILE;
  const dataFile = dataFileEnv === 'none' ? null : dataFileEnv || path.join(__dirname, '..', 'data', 'state.json');
  const distDir = process.env.STATIC_DIR || path.join(__dirname, '..', '..', 'frontend', 'dist');
  const staticDir = fs.existsSync(path.join(distDir, 'index.html')) ? distDir : null;
  const benchmarkFile = process.env.BENCHMARK_FILE || path.join(__dirname, '..', 'benchmarks', 'results', 'benchmark-results.json');

  const { server, state } = createApp({ dataFile, staticDir, benchmarkFile, corsOrigin: process.env.CORS_ORIGIN || '*' });
  server.listen(PORT, () => {
    console.log(`FlashShield backend listening on http://localhost:${PORT}`);
    console.log(`  state file : ${dataFile || '(in-memory only)'}`);
    console.log(`  frontend   : ${staticDir ? `serving ${staticDir}` : 'not served (run the Vite dev server on :5173)'}`);
  });
  const shutdown = () => { state.flush(); process.exit(0); };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { createApp };
