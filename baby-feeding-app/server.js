'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 8000;
const HOST = '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(process.env.TMPDIR || '/tmp', 'babyfeed');
const DATA_FILE = path.join(DATA_DIR, 'families.json');
const MAX_BODY = 1024 * 1024;
const MAX_RECORDS = 8000;
const KEY_RE = /^BF-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

let families = {};

/* ---------------- store ---------------- */

function loadStore() {
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    if (parsed && typeof parsed === 'object') families = parsed;
  } catch (e) {
    families = {};
  }
}

function persist() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = DATA_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(families));
    fs.renameSync(tmp, DATA_FILE);
  } catch (e) {
    console.error('[store] persist failed:', e.message);
  }
}

/* ---------------- validation ---------------- */

const str = (v, len) => String(v == null ? '' : v).slice(0, len);
const numOr = (v, d) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};
const clampNum = (v, a, b, d) => Math.min(b, Math.max(a, numOr(v, d)));
const roundNum = (v, a, b, d) => clampNum(Math.round(numOr(v, d)), a, b, d);
const stamp = (v) => Math.max(0, numOr(v, 0));

function normalizeDoc(raw) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const out = { schema: 2, profile: null, records: {}, checks: {}, shift: null };

  if (d.profile && typeof d.profile === 'object') {
    out.profile = {
      babyName: str(d.profile.babyName, 12),
      caregiver: str(d.profile.caregiver, 10),
      birthDate: str(d.profile.birthDate, 10),
      weight: clampNum(d.profile.weight, 1, 12, 4.2),
      goal: roundNum(d.profile.goal, 60, 2000, 600),
      interval: roundNum(d.profile.interval, 60, 360, 180),
      gender: d.profile.gender === 'girl' ? 'girl' : 'boy',
      currentWeight: clampNum(d.profile.currentWeight, 0, 40, 0),
      currentLength: clampNum(d.profile.currentLength, 0, 150, 0),
      updatedAt: stamp(d.profile.updatedAt),
    };
  }

  const records = d.records && typeof d.records === 'object' ? d.records : {};
  Object.keys(records).forEach((k) => {
    const r = records[k];
    if (!r || typeof r !== 'object') return;
    const id = str(r.id || k, 40);
    if (!id) return;
    out.records[id] = {
      id,
      ts: str(r.ts, 40),
      ml: clampNum(r.ml, 0, 2000, 0),
      by: str(r.by, 10),
      type: r.type === 'breast' ? 'breast' : 'bottle',
      side: ['left', 'right', 'both'].indexOf(r.side) >= 0 ? r.side : '',
      dur: clampNum(r.dur, 0, 120, 0),
      updatedAt: stamp(r.updatedAt),
      deleted: !!r.deleted,
    };
  });

  const all = Object.values(out.records);
  if (all.length > MAX_RECORDS) {
    all.sort((a, b) => (Date.parse(b.ts) || 0) - (Date.parse(a.ts) || 0));
    out.records = {};
    all.slice(0, MAX_RECORDS).forEach((r) => {
      out.records[r.id] = r;
    });
  }

  const checks = d.checks && typeof d.checks === 'object' ? d.checks : {};
  Object.keys(checks).forEach((day) => {
    const entry = checks[day];
    if (!entry || typeof entry !== 'object') return;
    const cleanDay = str(day, 10);
    if (!cleanDay) return;
    out.checks[cleanDay] = {};
    Object.keys(entry).forEach((item) => {
      const v = entry[item];
      const cleanItem = str(item, 20);
      if (!cleanItem) return;
      out.checks[cleanDay][cleanItem] =
        v && typeof v === 'object' ? { v: !!v.v, t: stamp(v.t) } : { v: !!v, t: 0 };
    });
  });

  if (d.shift && typeof d.shift === 'object') {
    out.shift = {
      date: str(d.shift.date, 10),
      min: clampNum(d.shift.min, -600, 600, 0),
      updatedAt: stamp(d.shift.updatedAt),
    };
  }

  return out;
}

/* ---------------- merge ---------------- */

function newer(a, b) {
  if (!a) return b;
  if (!b) return a;
  return numOr(b.updatedAt, 0) > numOr(a.updatedAt, 0) ? b : a;
}

function mergeDocs(a, b) {
  const out = { schema: 2, profile: null, records: {}, checks: {}, shift: null };
  const ra = (a && a.records) || {};
  const rb = (b && b.records) || {};
  const ids = new Set([...Object.keys(ra), ...Object.keys(rb)]);
  ids.forEach((id) => {
    const x = ra[id];
    const y = rb[id];
    if (!x) out.records[id] = y;
    else if (!y) out.records[id] = x;
    else if (numOr(y.updatedAt, 0) > numOr(x.updatedAt, 0)) out.records[id] = y;
    else if (numOr(y.updatedAt, 0) === numOr(x.updatedAt, 0) && y.deleted && !x.deleted) out.records[id] = y;
    else out.records[id] = x;
  });

  out.profile = newer(a && a.profile, b && b.profile);
  out.shift = newer(a && a.shift, b && b.shift);

  const ca = (a && a.checks) || {};
  const cb = (b && b.checks) || {};
  const days = new Set([...Object.keys(ca), ...Object.keys(cb)]);
  days.forEach((day) => {
    const ea = ca[day] || {};
    const eb = cb[day] || {};
    const items = new Set([...Object.keys(ea), ...Object.keys(eb)]);
    out.checks[day] = {};
    items.forEach((item) => {
      const x = ea[item];
      const y = eb[item];
      if (!x) out.checks[day][item] = y;
      else if (!y) out.checks[day][item] = x;
      else out.checks[day][item] = numOr(y.t, 0) > numOr(x.t, 0) ? y : x;
    });
  });

  return out;
}

/* ---------------- helpers ---------------- */

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        const err = new Error('payload too large');
        err.status = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch (e) {
        const err = new Error('invalid json');
        err.status = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function genKey() {
  const block = () =>
    Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
  let key;
  do {
    key = `BF-${block()}-${block()}`;
  } while (families[key]);
  return key;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    json(res, 405, { error: 'method_not_allowed' });
    return;
  }
  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch (e) {
    json(res, 400, { error: 'bad_path' });
    return;
  }
  if (!rel || rel === '/') rel = '/index.html';
  const safe = path.normalize(rel).replace(/^(\.\.(\/|\\|$))+/, '');
  const full = path.join(PUBLIC_DIR, safe);
  if (full !== PUBLIC_DIR && !full.startsWith(PUBLIC_DIR + path.sep)) {
    json(res, 404, { error: 'not_found' });
    return;
  }
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) {
      json(res, 404, { error: 'not_found' });
      return;
    }
    const ext = path.extname(full).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(full).pipe(res);
  });
}

/* ---------------- api ---------------- */

async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = url.pathname;

  res.on('finish', () => {
    console.log(`${req.method} ${p} ${res.statusCode}`);
  });

  if (p === '/api/health') {
    json(res, 200, { ok: true, families: Object.keys(families).length });
    return;
  }

  if (p === '/api/family' && req.method === 'POST') {
    const body = await readJson(req);
    const doc = normalizeDoc(body.doc || body);
    const key = genKey();
    families[key] = { doc, revision: 1, createdAt: Date.now(), updatedAt: Date.now() };
    persist();
    json(res, 200, { key, revision: 1, doc });
    return;
  }

  const m = /^\/api\/family\/([^/]+)(\/sync)?$/.exec(p);
  if (m) {
    const key = decodeURIComponent(m[1]).toUpperCase();
    if (!KEY_RE.test(key)) {
      json(res, 400, { error: 'invalid_key' });
      return;
    }
    const isSync = !!m[2];

    if (isSync && req.method === 'POST') {
      const body = await readJson(req);
      const incoming = normalizeDoc(body.doc || body);
      let fam = families[key];
      if (!fam) {
        fam = families[key] = { doc: incoming, revision: 1, createdAt: Date.now() };
      } else {
        fam.doc = mergeDocs(fam.doc, incoming);
        fam.revision = numOr(fam.revision, 1) + 1;
      }
      fam.updatedAt = Date.now();
      persist();
      json(res, 200, { revision: fam.revision, doc: fam.doc });
      return;
    }

    if (!isSync && (req.method === 'GET' || req.method === 'HEAD')) {
      const fam = families[key];
      if (!fam) {
        json(res, 404, { error: 'not_found' });
        return;
      }
      json(res, 200, { revision: fam.revision, doc: fam.doc, updatedAt: fam.updatedAt || 0 });
      return;
    }

    json(res, 405, { error: 'method_not_allowed' });
    return;
  }

  if (p.startsWith('/api/')) {
    json(res, 404, { error: 'not_found' });
    return;
  }

  serveStatic(req, res, p);
}

if (require.main === module) {
  loadStore();

  const server = http.createServer((req, res) => {
    handle(req, res).catch((e) => {
      const code = e.status || 500;
      if (code >= 500) console.error('[http]', e);
      json(res, code, {
        error: code === 413 ? 'payload_too_large' : code === 400 ? 'bad_request' : 'server_error',
      });
    });
  });

  server.listen(PORT, HOST, () => {
    console.log(`[babyfeed] listening on ${HOST}:${PORT}, data dir ${DATA_DIR}`);
  });
}

module.exports = { normalizeDoc, mergeDocs };
