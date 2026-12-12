'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 8000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY = 1024 * 1024;

// 家庭数据只放在进程内存里：客户端本地始终保留完整记录，
// 服务重启后由在线设备在下次同步时自动补传。
const families = new Map();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const KEY_RE = /^BF-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (e) {
        reject(new Error('invalid json'));
      }
    });
    req.on('error', reject);
  });
}

function randomKey() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let s = '';
  for (let i = 0; i < 8; i++) s += chars[bytes[i] % chars.length];
  return `BF-${s.slice(0, 4)}-${s.slice(4)}`;
}

function newer(a, b) {
  if (!a) return b;
  if (!b) return a;
  return (Number(b.updatedAt) || 0) > (Number(a.updatedAt) || 0) ? b : a;
}

function mergeDocs(a, b) {
  const out = { schema: 2, profile: null, records: {}, checks: {}, shift: null };
  const ra = (a && a.records) || {};
  const rb = (b && b.records) || {};
  new Set([...Object.keys(ra), ...Object.keys(rb)]).forEach((id) => {
    const x = ra[id];
    const y = rb[id];
    if (!x) out.records[id] = y;
    else if (!y) out.records[id] = x;
    else if ((Number(y.updatedAt) || 0) > (Number(x.updatedAt) || 0)) out.records[id] = y;
    else if ((Number(y.updatedAt) || 0) === (Number(x.updatedAt) || 0) && y.deleted && !x.deleted) out.records[id] = y;
    else out.records[id] = x;
  });

  out.profile = newer(a && a.profile, b && b.profile);
  out.shift = newer(a && a.shift, b && b.shift);

  const ca = (a && a.checks) || {};
  const cb = (b && b.checks) || {};
  new Set([...Object.keys(ca), ...Object.keys(cb)]).forEach((day) => {
    const ea = ca[day] || {};
    const eb = cb[day] || {};
    out.checks[day] = {};
    new Set([...Object.keys(ea), ...Object.keys(eb)]).forEach((item) => {
      const x = ea[item];
      const y = eb[item];
      if (!x) out.checks[day][item] = y;
      else if (!y) out.checks[day][item] = x;
      else out.checks[day][item] = (Number(y.t) || 0) > (Number(x.t) || 0) ? y : x;
    });
  });

  return out;
}

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.join(PUBLIC_DIR, path.normalize(rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'Content-Length': data.length,
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  if (pathname === '/api/family' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const key = randomKey();
      const doc = body && body.doc ? body.doc : {};
      families.set(key, { doc, updatedAt: Date.now() });
      sendJson(res, 200, { key, doc });
    } catch (e) {
      sendJson(res, 400, { error: 'bad request' });
    }
    return;
  }

  const m = /^\/api\/family\/([^/]+)(\/sync)?$/.exec(pathname);
  if (m) {
    const key = decodeURIComponent(m[1]).trim().toUpperCase();
    if (!KEY_RE.test(key)) {
      sendJson(res, 400, { error: 'invalid key' });
      return;
    }
    const entry = families.get(key);

    if (m[2] && req.method === 'POST') {
      try {
        const body = await readBody(req);
        const incoming = body && body.doc ? body.doc : {};
        const merged = entry && entry.doc ? mergeDocs(entry.doc, incoming) : incoming;
        families.set(key, { doc: merged, updatedAt: Date.now() });
        sendJson(res, 200, { doc: merged });
      } catch (e) {
        sendJson(res, 400, { error: 'bad request' });
      }
      return;
    }

    if (!m[2] && req.method === 'GET') {
      if (!entry) {
        sendJson(res, 404, { error: 'not found' });
        return;
      }
      sendJson(res, 200, { key, doc: entry.doc });
      return;
    }

    sendJson(res, 405, { error: 'method not allowed' });
    return;
  }

  if (pathname.startsWith('/api/')) {
    sendJson(res, 404, { error: 'not found' });
    return;
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    serveStatic(req, res, pathname);
    return;
  }

  res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Method not allowed');
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`baby-feeding app listening on 0.0.0.0:${PORT}`);
});
