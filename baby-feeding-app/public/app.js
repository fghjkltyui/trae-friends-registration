(() => {
  'use strict';

  const LS_KEY = 'babyfeed.v1';
  const API = '/api';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addDays = (d, n) => {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
  };
  const uid = () => Math.random().toString(36).slice(2, 9);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let state;
  let selectedDate = ymd(new Date());
  let toastTimer = null;

  /* ---------------- local state ---------------- */

  function defaultState() {
    const now = Date.now();
    return {
      schema: 2,
      profile: {
        babyName: '小宝',
        caregiver: '爸爸',
        birthDate: ymd(addDays(dayStart(new Date()), -18)),
        weight: 4.2,
        goal: 600,
        interval: 180,
        gender: 'boy',
        currentWeight: 0,
        currentLength: 0,
        updatedAt: now,
      },
      records: [],
      checks: {},
      shift: { date: ymd(new Date()), min: 0, updatedAt: now },
      settings: { elder: false, notify: false, familyKey: '', sync: 'off' },
      local: { pumpOn: false, pumpEvery: 180, lastPumpAt: 0, pumpSnoozeUntil: 0, feedNotifyFor: '' },
      lastTouch: now,
    };
  }

  function migrate(s) {
    if (!s || typeof s !== 'object') return defaultState();
    const d = defaultState();
    if (!s.profile || typeof s.profile !== 'object') s.profile = d.profile;
    s.profile = Object.assign({}, d.profile, s.profile);
    s.profile.updatedAt = Number(s.profile.updatedAt) || Date.now();

    s.records = Array.isArray(s.records)
      ? s.records
          .filter((r) => r && r.id)
          .map((r) => ({
            id: String(r.id),
            ts: String(r.ts || new Date().toISOString()),
            ml: Math.max(0, Math.min(2000, Number(r.ml) || 0)),
            by: String(r.by || '').slice(0, 10),
            type: r.type === 'breast' ? 'breast' : 'bottle',
            side: ['left', 'right', 'both'].indexOf(r.side) >= 0 ? r.side : '',
            dur: Math.max(0, Math.min(120, Number(r.dur) || 0)),
            updatedAt: Number(r.updatedAt) || Date.parse(r.ts) || Date.now(),
            deleted: !!r.deleted,
          }))
      : [];

    const checks = {};
    const src = s.checks && typeof s.checks === 'object' ? s.checks : {};
    Object.keys(src).forEach((day) => {
      const entry = src[day];
      if (!entry || typeof entry !== 'object') return;
      checks[day] = {};
      Object.keys(entry).forEach((item) => {
        const v = entry[item];
        checks[day][item] =
          v && typeof v === 'object'
            ? { v: !!v.v, t: Number(v.t) || 0 }
            : { v: !!v, t: 0 };
      });
    });
    s.checks = checks;

    if (!s.shift || typeof s.shift !== 'object') s.shift = d.shift;
    s.shift = {
      date: String(s.shift.date || ymd(new Date())),
      min: Number(s.shift.min) || 0,
      updatedAt: Number(s.shift.updatedAt) || Date.now(),
    };
    s.settings = Object.assign({}, d.settings, s.settings);
    s.profile.gender = s.profile.gender === 'girl' ? 'girl' : 'boy';
    s.profile.currentWeight = clamp(Number(s.profile.currentWeight) || 0, 0, 40);
    s.profile.currentLength = clamp(Number(s.profile.currentLength) || 0, 0, 150);
    s.local = Object.assign({}, d.local, s.local);
    s.local.pumpOn = !!s.local.pumpOn;
    s.local.pumpEvery = [120, 180, 240].indexOf(Number(s.local.pumpEvery)) >= 0 ? Number(s.local.pumpEvery) : 180;
    s.local.lastPumpAt = Number(s.local.lastPumpAt) || 0;
    s.local.pumpSnoozeUntil = Number(s.local.pumpSnoozeUntil) || 0;
    s.local.feedNotifyFor = String(s.local.feedNotifyFor || '');
    s.lastTouch = Number(s.lastTouch) || Date.now();
    s.schema = 2;
    return s;
  }

  function load() {
    let parsed = null;
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) parsed = JSON.parse(raw);
    } catch (e) {
      parsed = null;
    }
    if (parsed) {
      try {
        return migrate(parsed);
      } catch (e) {
        /* fall through to a fresh state */
      }
    }
    const fresh = defaultState();
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(fresh));
    } catch (e) {
      /* storage may be blocked; keep working in memory */
    }
    return fresh;
  }

  function save() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(state));
    } catch (e) {
      /* storage may be full or blocked */
    }
  }

  function touch() {
    state.lastTouch = Math.max(Date.now(), (Number(state.lastTouch) || 0) + 1);
    return state.lastTouch;
  }

  const parseDate = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  };

  function normalizeKey(raw) {
    const compact = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (compact.startsWith('BF') && compact.length === 10) {
      return `BF-${compact.slice(2, 6)}-${compact.slice(6, 10)}`;
    }
    if (compact.length === 8) return `BF-${compact.slice(0, 4)}-${compact.slice(4)}`;
    return String(raw || '').trim().toUpperCase();
  }

  const validKey = (k) => /^BF-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(k);

  /* ---------------- queries ---------------- */

  function sortedRecords() {
    return state.records
      .filter((r) => !r.deleted)
      .sort((a, b) => new Date(b.ts) - new Date(a.ts));
  }

  function recordsOn(key) {
    return sortedRecords().filter((r) => ymd(new Date(r.ts)) === key);
  }

  function totalOn(key) {
    return recordsOn(key).reduce((s, r) => s + Number(r.ml), 0);
  }

  function latestRecord() {
    return sortedRecords()[0] || null;
  }

  /* ---------------- growth reference (WHO 0-24m) ---------------- */

  const GROWTH = {
    boy: {
      weight: [
        [0, 2.5, 3.3, 4.4], [1, 3.4, 4.5, 5.8], [2, 4.3, 5.6, 7.1], [3, 5.0, 6.4, 8.0],
        [4, 5.6, 7.0, 8.7], [5, 6.0, 7.5, 9.3], [6, 6.4, 7.9, 9.8], [7, 6.7, 8.3, 10.3],
        [8, 6.9, 8.6, 10.7], [9, 7.1, 8.9, 11.0], [10, 7.4, 9.2, 11.4], [11, 7.6, 9.4, 11.7],
        [12, 7.7, 9.6, 12.0], [15, 8.3, 10.3, 12.8], [18, 8.6, 10.9, 13.0],
        [21, 9.0, 11.5, 13.9], [24, 9.4, 12.2, 14.1],
      ],
      length: [
        [0, 46.3, 49.9, 53.4], [1, 51.1, 54.7, 58.4], [2, 54.7, 58.4, 62.2], [3, 57.6, 61.4, 65.3],
        [4, 60.0, 63.9, 67.8], [5, 61.9, 65.9, 69.9], [6, 63.6, 67.6, 71.6], [7, 65.0, 69.2, 73.4],
        [8, 66.4, 70.6, 74.9], [9, 67.7, 72.0, 76.2], [10, 69.0, 73.3, 77.6], [11, 70.2, 74.5, 78.9],
        [12, 71.3, 75.7, 80.2], [15, 74.3, 79.1, 84.0], [18, 76.9, 82.3, 87.7],
        [21, 79.4, 85.1, 90.9], [24, 81.7, 87.8, 93.9],
      ],
    },
    girl: {
      weight: [
        [0, 2.4, 3.2, 4.2], [1, 3.2, 4.2, 5.5], [2, 3.9, 5.1, 6.6], [3, 4.5, 5.8, 7.5],
        [4, 5.0, 6.4, 8.2], [5, 5.4, 6.9, 8.8], [6, 5.7, 7.3, 9.3], [7, 6.0, 7.6, 9.8],
        [8, 6.3, 7.9, 10.2], [9, 6.5, 8.2, 10.5], [10, 6.7, 8.5, 10.9], [11, 6.9, 8.7, 11.2],
        [12, 7.0, 8.9, 11.5], [15, 7.6, 9.6, 12.4], [18, 8.1, 10.2, 13.2],
        [21, 8.6, 10.9, 14.0], [24, 9.0, 11.5, 14.8],
      ],
      length: [
        [0, 45.6, 49.1, 52.7], [1, 50.0, 53.7, 57.4], [2, 53.2, 57.1, 60.9], [3, 55.8, 59.8, 63.8],
        [4, 58.0, 62.1, 66.2], [5, 59.9, 64.0, 68.2], [6, 61.5, 65.7, 70.0], [7, 62.9, 67.3, 71.6],
        [8, 64.3, 68.7, 73.2], [9, 65.6, 70.1, 74.7], [10, 66.8, 71.5, 76.1], [11, 68.0, 72.8, 77.5],
        [12, 69.2, 74.0, 78.9], [15, 72.4, 77.5, 82.5], [18, 74.9, 80.7, 85.9],
        [21, 77.5, 83.7, 89.3], [24, 80.0, 86.4, 92.0],
      ],
    },
  };

  function growthAt(table, months) {
    for (let i = 1; i < table.length; i++) {
      if (months <= table[i][0]) {
        const a = table[i - 1];
        const b = table[i];
        const t = (months - a[0]) / (b[0] - a[0]);
        return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
      }
    }
    const last = table[table.length - 1];
    return [last[1], last[2], last[3]];
  }

  function growthCard(name, unit, cur, ref) {
    const p3 = ref[0];
    const med = ref[1];
    const p97 = ref[2];
    const span = Math.max(0.1, p97 - p3);
    const lo = p3 - span * 0.4;
    const hi = p97 + span * 0.4;
    const pct = (v) => clamp(((v - lo) / (hi - lo)) * 100, 2, 98);
    let badge = '';
    if (cur > 0) {
      if (cur < p3) badge = '<span class="badge low">偏低</span>';
      else if (cur > p97) badge = '<span class="badge high">偏高</span>';
      else badge = '<span class="badge ok">在范围内</span>';
    }
    const value = cur > 0 ? `${cur.toFixed(1)}<small>${unit}</small>` : '<small>未填</small>';
    return `<div class="growth-row">
      <div class="growth-line">
        <span class="growth-name">${name}</span>
        <span class="growth-side"><span class="growth-value">${value}</span>${badge}</span>
      </div>
      <div class="range">
        <span class="zone" style="left:${pct(p3).toFixed(1)}%;width:${(pct(p97) - pct(p3)).toFixed(1)}%"></span>
        ${cur > 0 ? `<span class="pin" style="left:${pct(cur).toFixed(1)}%"></span>` : ''}
      </div>
      <div class="growth-note">${Math.round(Math.min(ageDays() / 30.4375, 24))} 个月参考 ${p3.toFixed(1)}–${p97.toFixed(1)} ${unit}（中位 ${med.toFixed(1)}）</div>
    </div>`;
  }

  function renderGrowth() {
    const p = state.profile;
    const months = clamp(ageDays() / 30.4375, 0, 24);
    const g = GROWTH[p.gender === 'girl' ? 'girl' : 'boy'];
    $('#growthRef').innerHTML =
      growthCard('体重', 'kg', Number(p.currentWeight) || 0, growthAt(g.weight, months)) +
      growthCard('身高', 'cm', Number(p.currentLength) || 0, growthAt(g.length, months));
  }

  function renderPump() {
    const l = state.local;
    $('#pumpToggle').classList.toggle('on', !!l.pumpOn);
    $('#pumpToggle').setAttribute('aria-checked', String(!!l.pumpOn));
    $$('#pumpEvery button').forEach((b) => b.classList.toggle('active', Number(b.dataset.min) === Number(l.pumpEvery)));
    let text = '开启后按间隔提醒';
    if (l.pumpOn) {
      const base = Number(l.lastPumpAt) || Date.now();
      const next = new Date(base + Number(l.pumpEvery) * 60000);
      text = `下次提醒 ${hm(next)} · 每 ${Math.round(Number(l.pumpEvery) / 60)} 小时`;
    }
    $('#pumpNext').textContent = text;
  }

  function ageDays() {
    const b = parseDate(state.profile.birthDate);
    if (!b) return 1;
    const diff = dayStart(new Date()) - dayStart(b);
    return Math.max(1, Math.round(diff / 86400000));
  }

  function nextFeedTime() {
    const last = latestRecord();
    if (!last) return null;
    const shift = state.shift && state.shift.date === ymd(new Date()) ? Number(state.shift.min) || 0 : 0;
    return new Date(new Date(last.ts).getTime() + (Number(state.profile.interval) + shift) * 60000);
  }

  function dur(ms) {
    const m = Math.max(0, Math.round(ms / 60000));
    if (m < 60) return `${m} 分钟`;
    const h = Math.floor(m / 60);
    const mm = m % 60;
    return mm ? `${h} 时 ${mm} 分` : `${h} 时`;
  }

  function greet(hour) {
    if (hour < 5) return '夜深了';
    if (hour < 11) return '早上好';
    if (hour < 13) return '中午好';
    if (hour < 18) return '下午好';
    return '晚上好';
  }

  /* ---------------- cloud sync ---------------- */

  function wireDoc() {
    const p = state.profile;
    const records = {};
    state.records.forEach((r) => {
      records[r.id] = {
        id: r.id,
        ts: r.ts,
        ml: Number(r.ml) || 0,
        by: r.by || '',
        type: r.type === 'breast' ? 'breast' : 'bottle',
        side: r.side || '',
        dur: Number(r.dur) || 0,
        updatedAt: Number(r.updatedAt) || 0,
        deleted: !!r.deleted,
      };
    });
    return {
      schema: 2,
      profile: {
        babyName: p.babyName,
        caregiver: p.caregiver,
        birthDate: p.birthDate,
        weight: p.weight,
        goal: p.goal,
        interval: p.interval,
        gender: p.gender,
        currentWeight: p.currentWeight,
        currentLength: p.currentLength,
        updatedAt: p.updatedAt,
      },
      records,
      checks: state.checks,
      shift: state.shift,
    };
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

    const newer = (x, y) => {
      if (!x) return y;
      if (!y) return x;
      return (Number(y.updatedAt) || 0) > (Number(x.updatedAt) || 0) ? y : x;
    };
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

  function mergeLocal(incoming) {
    applyWire(mergeDocs(wireDoc(), incoming || {}));
  }

  function applyWire(doc) {
    if (!doc || typeof doc !== 'object') return;
    if (doc.profile) {
      const p = doc.profile;
      state.profile = {
        babyName: String(p.babyName || '小宝').slice(0, 12),
        caregiver: String(p.caregiver || '爸爸').slice(0, 10),
        birthDate: String(p.birthDate || state.profile.birthDate),
        weight: clamp(Number(p.weight) || 4.2, 1, 12),
        goal: clamp(Math.round(Number(p.goal) || 600), 60, 2000),
        interval: clamp(Math.round(Number(p.interval) || 180), 60, 360),
        gender: p.gender === 'girl' ? 'girl' : 'boy',
        currentWeight: clamp(Number(p.currentWeight) || 0, 0, 40),
        currentLength: clamp(Number(p.currentLength) || 0, 0, 150),
        updatedAt: Number(p.updatedAt) || 0,
      };
    }
    if (doc.records && typeof doc.records === 'object') {
      const list = [];
      Object.keys(doc.records).forEach((k) => {
        const r = doc.records[k] || {};
        list.push({
          id: String(r.id || k),
          ts: String(r.ts || new Date().toISOString()),
          ml: Math.max(0, Math.min(2000, Number(r.ml) || 0)),
          by: String(r.by || '').slice(0, 10),
          type: r.type === 'breast' ? 'breast' : 'bottle',
          side: ['left', 'right', 'both'].indexOf(r.side) >= 0 ? r.side : '',
          dur: Math.max(0, Math.min(120, Number(r.dur) || 0)),
          updatedAt: Number(r.updatedAt) || 0,
          deleted: !!r.deleted,
        });
      });
      state.records = list;
    }
    if (doc.checks && typeof doc.checks === 'object') state.checks = doc.checks;
    if (doc.shift && typeof doc.shift === 'object') {
      state.shift = {
        date: String(doc.shift.date || ''),
        min: Number(doc.shift.min) || 0,
        updatedAt: Number(doc.shift.updatedAt) || 0,
      };
    }
  }

  async function api(path, opts = {}) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const res = await fetch(path, {
        method: opts.method || 'GET',
        headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
        body: opts.body ? JSON.stringify(opts.body) : undefined,
        signal: ctrl.signal,
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data.error || `HTTP ${res.status}`);
        err.status = res.status;
        throw err;
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  const STATUS_TEXT = { off: '未同步', syncing: '同步中', synced: '已同步', error: '同步失败' };

  function setStatus(s, persist = true) {
    state.settings.sync = s;
    if (persist) save();
    renderSync();
  }

  async function createFamily(silent) {
    setStatus('syncing', false);
    try {
      const data = await api(`${API}/family`, { method: 'POST', body: { doc: wireDoc() } });
      state.settings.familyKey = data.key;
      if (data.doc) mergeLocal(data.doc);
      setStatus('synced');
      save();
      renderAfterSync();
      if (!silent) toast('已创建家庭，把密钥抄给另一台设备');
      return true;
    } catch (e) {
      setStatus('off');
      if (!silent) toast('创建失败，检查网络后重试');
      return false;
    }
  }

  let syncing = false;
  let syncQueued = false;
  let syncTimer = null;

  function scheduleSync() {
    if (!state.settings.familyKey) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => runSync(false), 800);
  }

  async function runSync(manual) {
    if (!state.settings.familyKey) {
      if (manual) toast('先新建家庭，或粘贴密钥加入');
      return;
    }
    if (syncing) {
      syncQueued = true;
      return;
    }
    syncing = true;
    if (manual || state.settings.sync !== 'synced') setStatus('syncing', false);
    try {
      const key = encodeURIComponent(state.settings.familyKey);
      const data = await api(`${API}/family/${key}/sync`, { method: 'POST', body: { doc: wireDoc() } });
      mergeLocal(data.doc);
      save();
      setStatus('synced');
      renderAfterSync();
      if (manual) toast('已同步到最新');
    } catch (e) {
      setStatus(e.status === 404 ? 'off' : 'error');
      if (manual) toast(e.status === 404 ? '密钥不存在，检查一下' : '同步失败，检查网络后重试');
    } finally {
      syncing = false;
      if (syncQueued) {
        syncQueued = false;
        scheduleSync();
      }
    }
  }

  async function joinFamily(rawKey, silent) {
    const key = normalizeKey(rawKey);
    if (!validKey(key)) {
      if (!silent) toast('密钥格式不对，应以 BF- 开头');
      return false;
    }
    if (!silent) setStatus('syncing', false);
    try {
      await api(`${API}/family/${encodeURIComponent(key)}`);
    } catch (e) {
      if (!silent) {
        setStatus('off');
        toast(e.status === 404 ? '密钥不存在，检查一下' : '连不上云端，检查网络');
      }
      return false;
    }
    try {
      const data = await api(`${API}/family/${encodeURIComponent(key)}/sync`, {
        method: 'POST',
        body: { doc: wireDoc() },
      });
      state.settings.familyKey = key;
      mergeLocal(data.doc);
      setStatus('synced');
      save();
      renderAfterSync();
      if (!silent) toast('已加入家庭，记录已同步');
      return true;
    } catch (e) {
      if (!silent) {
        setStatus('off');
        toast('加入失败，检查网络后重试');
      }
      return false;
    }
  }

  async function syncBoot() {
    if (!navigator.onLine) {
      setStatus(state.settings.familyKey ? 'off' : 'off', false);
      return;
    }
    const q = new URLSearchParams(location.search).get('family');
    if (q && normalizeKey(q) !== state.settings.familyKey) {
      await joinFamily(q, true);
      return;
    }
    if (!state.settings.familyKey) {
      await createFamily(true);
      return;
    }
    setStatus('syncing', false);
    await runSync(false);
  }

  /* ---------------- render ---------------- */

  function renderHeader() {
    const p = state.profile;
    $('#babyTitle').textContent = `${p.babyName || '小宝'}喂养`;
    $('#babySub').textContent = `${ageDays()} 天 · 我们家`;
    renderSync();
  }

  function renderSync() {
    const s = state.settings.sync || 'off';
    const text = STATUS_TEXT[s] || '未同步';
    [
      [$('#syncPill'), $('#syncPillText')],
      [$('#syncStatePill'), $('#syncStateText')],
    ].forEach(([pill, label]) => {
      pill.classList.toggle('synced', s === 'synced');
      pill.classList.toggle('err', s === 'error');
      pill.classList.toggle('off', s === 'off');
      label.textContent = text;
    });
  }

  function ringOffset(total, goal) {
    const C = 2 * Math.PI * 55;
    const ratio = clamp(total / Math.max(1, goal), 0, 1);
    return C * (1 - ratio);
  }

  function renderToday() {
    const p = state.profile;
    const now = new Date();
    const key = ymd(now);
    const recs = recordsOn(key);
    const total = recs.reduce((s, r) => s + Number(r.ml), 0);

    $('#greetingLine').innerHTML = `${greet(now.getHours())}，<em>${esc(p.caregiver || '爸爸')}</em>`;
    $('#tagAge').textContent = `${ageDays()} 天`;
    $('#tagFeeds').textContent = `今天 ${recs.length} 顿`;
    $('#tagMl').textContent = `${total} ml`;

    $('#ringTotal').textContent = total;
    $('#ringGoal').textContent = `/ ${p.goal} ml`;
    const fill = $('#ringFill');
    fill.style.strokeDashoffset = String(ringOffset(total, p.goal));
    fill.style.opacity = total > 0 ? '1' : '0';

    const last = latestRecord();
    $('#sinceLast').textContent = last ? dur(now - new Date(last.ts)) : '—';

    const nf = nextFeedTime();
    $('#nextTime').textContent = nf ? hm(nf) : '—';
    $('#untilNext').textContent = nf ? (nf - now >= 0 ? dur(nf - now) : `已过 ${dur(now - nf)}`) : '—';
    $('#nextBig').textContent = nf ? hm(nf) : '—';
    $('#nextInterval').textContent = `按 ${p.interval} 分钟间隔`;

    $('#statCount').textContent = recs.length;
    $('#statAvg').textContent = recs.length ? Math.round(total / recs.length) : 0;
    $('#statRange').textContent = `${Math.round(p.goal * 0.8)}–${p.goal}`;

    const remain = Math.max(0, p.goal - total);
    const banner = $('#banner');
    const text = $('#bannerText');
    if (total >= p.goal) {
      banner.classList.add('good');
      text.textContent = '今天已经达标，保持这个节奏，继续观察宝宝的反应';
    } else {
      banner.classList.remove('good');
      if (total === 0) {
        text.textContent = '今天还没有记录，先记下第一顿吧';
      } else if (remain > p.goal * 0.55) {
        text.textContent = `今天明显偏少（还差 ${remain} ml），注意观察；若持续偏少，建议咨询儿科医生`;
      } else {
        text.textContent = `今天还差 ${remain} ml 达标，注意观察；若持续偏少，建议咨询儿科医生`;
      }
    }

    const checks = state.checks[key] || {};
    const items = [
      { id: 'diaper', label: '尿布是否够 6 次' },
      { id: 'weight', label: '体重有没有掉' },
      { id: 'poop', label: '便便颜色是否正常' },
    ];
    $('#checklist').innerHTML = items
      .map((it) => {
        const on = !!(checks[it.id] && checks[it.id].v);
        return `<button class="check-item ${on ? 'on' : ''}" data-check="${it.id}" type="button">
          <span class="check-box">
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M5 12.5l4.2 4.2L19 7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </span>
          <span>${it.label}</span>
        </button>`;
      })
      .join('');
    const done = items.filter((it) => checks[it.id] && checks[it.id].v).length;
    $('#checkCount').textContent = `${done} / 3`;

    $('#todaySummary').textContent = `${recs.length} 顿 · ${total} ml`;
    $('#todayList').innerHTML = recs.length
      ? recs.map(rowHTML).join('')
      : `<li class="empty">今天还没有记录，点下面的 + 记一顿</li>`;
  }

  function rowHTML(r) {
    const d = new Date(r.ts);
    const sideText = { left: '左', right: '右', both: '双侧' }[r.side] || '';
    const tag = r.type === 'breast' ? `<span class="rec-tag">亲喂${sideText ? '·' + sideText : ''}</span>` : '';
    const dur = r.type === 'breast' && r.dur > 0 ? `<em>${r.dur} 分</em>` : '';
    return `<li class="rec">
      <span class="rec-time">${hm(d)}</span>
      <span class="rec-ml">${tag}${Number(r.ml)}<em>ml</em>${dur}</span>
      <span class="rec-by">${esc(r.by || '')}</span>
      <button class="rec-del" data-del="${r.id}" type="button" aria-label="删除这条记录">×</button>
    </li>`;
  }

  function renderHistory() {
    const today = dayStart(new Date());
    const sel = parseDate(selectedDate) || today;
    const anchor = sel < addDays(today, -6) ? sel : today;

    const days = [];
    for (let i = 6; i >= 0; i--) days.push(addDays(anchor, -i));

    const wd = '日一二三四五六';
    $('#weekStrip').innerHTML = days
      .map((d) => {
        const key = ymd(d);
        const total = totalOn(key);
        const active = key === selectedDate;
        const mark = active ? (total ? total : '') : total > 0 ? '<i></i>' : '';
        return `<button class="day ${active ? 'active' : ''}" data-date="${key}" type="button">
          <span class="wd">${wd[d.getDay()]}</span>
          <span class="dn">${d.getDate()}</span>
          <span class="mark">${mark}</span>
        </button>`;
      })
      .join('');

    const recs = recordsOn(selectedDate);
    const total = recs.reduce((s, r) => s + Number(r.ml), 0);
    const d = parseDate(selectedDate) || today;
    $('#dayTitle').textContent = `${d.getMonth() + 1} 月 ${d.getDate()} 日 · 合计 ${total} ML`;
    $('#historyList').innerHTML = recs.length
      ? recs.map(rowHTML).join('')
      : `<li class="empty">这一天还没有记录</li>`;

    const picker = $('#datePicker');
    picker.value = selectedDate;
    picker.max = ymd(today);
  }

  function renderSettings() {
    const p = state.profile;
    $('#profileName').value = p.babyName;
    $('#profileBirth').value = p.birthDate;
    $('#profileBirth').max = ymd(new Date());
    $('#profileWeight').value = p.weight;
    $('#profileGoal').value = p.goal;
    $('#profileInterval').value = p.interval;
    $('#profileCaregiver').value = p.caregiver;
    $('#currentWeight').value = p.currentWeight ? p.currentWeight : '';
    $('#currentLength').value = p.currentLength ? p.currentLength : '';
    $$('#genderSeg button').forEach((b) => b.classList.toggle('active', b.dataset.gender === (p.gender === 'girl' ? 'girl' : 'boy')));
    $('#familyKey').value = state.settings.familyKey || '';

    renderGrowth();
    renderPump();
    renderSync();
    $('#notifyToggle').classList.toggle('on', !!state.settings.notify);
    $('#notifyToggle').setAttribute('aria-checked', String(!!state.settings.notify));
    $('#elderToggle').classList.toggle('on', !!state.settings.elder);
    $('#elderToggle').setAttribute('aria-checked', String(!!state.settings.elder));
  }

  function renderAll() {
    renderHeader();
    renderToday();
    renderHistory();
    renderSettings();
  }

  function renderAfterSync() {
    renderHeader();
    renderToday();
    renderHistory();
    const ae = document.activeElement;
    const editing = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA');
    if (!editing) renderSettings();
  }

  /* ---------------- toast ---------------- */

  function toast(message, actionLabel, actionFn) {
    const el = $('#toast');
    const btn = $('#toastAction');
    $('#toastText').textContent = message;
    if (actionLabel && actionFn) {
      btn.hidden = false;
      btn.textContent = actionLabel;
      btn.onclick = () => {
        actionFn();
        hideToast();
      };
    } else {
      btn.hidden = true;
      btn.onclick = null;
    }
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, actionLabel ? 5000 : 2400);
  }

  function hideToast() {
    $('#toast').classList.remove('show');
    clearTimeout(toastTimer);
  }

  /* ---------------- navigation ---------------- */

  function switchTab(tab) {
    $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
    $$('.page').forEach((p) => {
      p.hidden = p.id !== `page-${tab}`;
    });
    const page = $(`#page-${tab}`);
    page.style.animation = 'none';
    void page.offsetWidth;
    page.style.animation = '';
    if (tab === 'history') renderHistory();
    if (tab === 'settings') renderSettings();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------------- sheet ---------------- */

  let sheetMl = 90;
  let sheetOffset = 0;
  let sheetCustom = null;
  let sheetType = 'bottle';
  let breastMl = 30;
  let breastSide = 'both';
  let breastDur = 10;

  function sheetTime() {
    if (sheetCustom) {
      const d = new Date();
      const parts = sheetCustom.split(':').map(Number);
      d.setHours(parts[0] || 0, parts[1] || 0, 0, 0);
      return d;
    }
    return new Date(Date.now() + sheetOffset * 60000);
  }

  function updateSheet() {
    $('#bottlePanel').hidden = sheetType !== 'bottle';
    $('#breastPanel').hidden = sheetType !== 'breast';
    $$('#feedType button').forEach((b) => b.classList.toggle('active', b.dataset.type === sheetType));

    $('#sheetAmount').textContent = sheetMl;
    $$('#amountChips button').forEach((b) => b.classList.toggle('active', Number(b.dataset.ml) === sheetMl));

    $('#breastAmount').textContent = breastMl;
    $$('#breastAmountChips button').forEach((b) => b.classList.toggle('active', Number(b.dataset.bml) === breastMl));
    $$('#sideChips button').forEach((b) => b.classList.toggle('active', b.dataset.side === breastSide));
    $$('#durChips button').forEach((b) => b.classList.toggle('active', Number(b.dataset.dur) === breastDur));

    const t = sheetTime();
    $('#sheetTime').textContent = hm(t);
    const d = new Date();
    if (ymd(t) !== ymd(d)) {
      $('#sheetTime').textContent = `${pad(t.getMonth() + 1)}/${pad(t.getDate())} ${hm(t)}`;
    }
    $('#saveFeed').textContent =
      sheetType === 'breast' ? `记下了 · 亲喂约 ${breastMl} ml` : `记下了 · ${sheetMl} ml`;
  }

  function setTimeChip(offset) {
    sheetOffset = offset;
    $$('#timeChips button').forEach((b) => b.classList.toggle('active', b.dataset.offset === String(offset)));
  }

  function openSheet() {
    const last = sortedRecords().find((r) => r.type !== 'breast');
    sheetMl = last ? Number(last.ml) : 90;
    sheetOffset = 0;
    sheetCustom = null;
    setTimeChip(0);
    $('#customTimeRow').classList.remove('show');
    updateSheet();
    $('#sheet').classList.add('open');
    $('#sheetBackdrop').classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeSheet() {
    $('#sheet').classList.remove('open');
    $('#sheetBackdrop').classList.remove('open');
    document.body.style.overflow = '';
  }

  /* ---------------- actions ---------------- */

  function addFeed() {
    const t = sheetTime();
    const isBreast = sheetType === 'breast';
    const ml = isBreast ? breastMl : sheetMl;
    state.records.push({
      id: uid(),
      ts: t.toISOString(),
      ml,
      by: state.profile.caregiver || '爸爸',
      type: isBreast ? 'breast' : 'bottle',
      side: isBreast ? breastSide : '',
      dur: isBreast ? breastDur : 0,
      updatedAt: touch(),
      deleted: false,
    });
    const today = ymd(new Date());
    if (state.shift && state.shift.date === today) {
      state.shift = { date: today, min: 0, updatedAt: touch() };
    }
    save();
    closeSheet();
    renderAll();
    scheduleSync();
    toast(isBreast ? `已记下 · 亲喂约 ${ml} ml` : `已记下 · ${ml} ml`);
  }

  function deleteRecord(id) {
    const rec = state.records.find((r) => r.id === id && !r.deleted);
    if (!rec) return;
    rec.deleted = true;
    rec.updatedAt = touch();
    save();
    renderAll();
    scheduleSync();
    toast('删掉了这条记录', '撤销', () => {
      const same = state.records.find((r) => r.id === id);
      if (same) {
        same.deleted = false;
        same.updatedAt = touch();
        save();
        renderAll();
        scheduleSync();
      }
    });
  }

  function postpone(min) {
    const today = ymd(new Date());
    const base = state.shift && state.shift.date === today ? Number(state.shift.min) || 0 : 0;
    state.shift = { date: today, min: base + min, updatedAt: touch() };
    save();
    renderToday();
    scheduleSync();
    const nf = nextFeedTime();
    toast(nf ? `下一顿推迟到 ${hm(nf)}` : '还没有记录，先记一顿吧');
  }

  function saveProfile() {
    const birth = $('#profileBirth').value;
    const birthDate = parseDate(birth);
    if (!birthDate || birthDate > dayStart(new Date())) {
      toast('出生日期填得不对，检查一下');
      return;
    }
    const p = state.profile;
    p.babyName = $('#profileName').value.trim() || '小宝';
    p.birthDate = birth;
    p.weight = clamp(parseFloat($('#profileWeight').value) || 4.2, 1, 12);
    p.goal = clamp(Math.round(Number($('#profileGoal').value) || 600), 60, 2000);
    p.interval = clamp(Math.round(Number($('#profileInterval').value) || 180), 60, 360);
    p.caregiver = $('#profileCaregiver').value.trim() || '爸爸';
    p.updatedAt = touch();
    save();
    renderAll();
    scheduleSync();
    toast('档案已保存，目标已更新');
  }

  let growthTimer = null;

  function queueGrowthSave() {
    clearTimeout(growthTimer);
    growthTimer = setTimeout(() => {
      const p = state.profile;
      p.currentWeight = clamp(parseFloat($('#currentWeight').value) || 0, 0, 40);
      p.currentLength = clamp(parseFloat($('#currentLength').value) || 0, 0, 150);
      p.updatedAt = touch();
      save();
      renderGrowth();
      scheduleSync();
    }, 400);
  }

  function setGender(gender) {
    const p = state.profile;
    p.gender = gender === 'girl' ? 'girl' : 'boy';
    p.updatedAt = touch();
    save();
    $$('#genderSeg button').forEach((b) => b.classList.toggle('active', b.dataset.gender === p.gender));
    renderGrowth();
    scheduleSync();
  }

  async function newFamily() {
    if (state.settings.familyKey) {
      const ok = window.confirm('新建家庭会生成新的密钥，其他设备需要重新加入。确定继续吗？');
      if (!ok) return;
    }
    await createFamily(false);
    if (state.settings.familyKey) $('#familyKey').value = state.settings.familyKey;
  }

  async function copyKey() {
    const raw = state.settings.familyKey || $('#familyKey').value;
    const key = normalizeKey(raw);
    if (!key) {
      toast('先新建家庭，再复制密钥');
      return;
    }
    try {
      await navigator.clipboard.writeText(key);
      toast('密钥已复制');
    } catch (e) {
      const input = $('#familyKey');
      input.value = key;
      input.select();
      try {
        document.execCommand('copy');
        toast('密钥已复制');
      } catch (err) {
        toast('复制失败，长按密钥手动复制');
      }
    }
  }

  async function joinFromInput() {
    const val = $('#familyKey').value;
    if (!val.trim()) {
      toast('把另一台设备的密钥粘贴进来');
      return;
    }
    const ok = await joinFamily(val, false);
    if (ok) $('#familyKey').value = state.settings.familyKey;
  }

  /* ---------------- alarm (像闹钟一样响铃) ---------------- */

  const alarm = {
    active: false,
    kind: '',
    ctx: null,
    beepTimer: null,
    vibTimer: null,
    wakeLock: null,
  };

  function unlockAudio() {
    try {
      if (!alarm.ctx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) alarm.ctx = new Ctx();
      }
      if (alarm.ctx && alarm.ctx.state === 'suspended') alarm.ctx.resume();
    } catch (e) {
      /* audio may be unavailable */
    }
  }

  function beep() {
    const ctx = alarm.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime;
    [0, 0.3].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = i === 0 ? 880 : 1174;
      gain.gain.setValueAtTime(0.0001, t0 + offset);
      gain.gain.exponentialRampToValueAtTime(0.45, t0 + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + offset + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0 + offset);
      osc.stop(t0 + offset + 0.28);
    });
  }

  function startRinging() {
    unlockAudio();
    beep();
    clearInterval(alarm.beepTimer);
    alarm.beepTimer = setInterval(beep, 1400);
    if (typeof navigator.vibrate === 'function') {
      const pattern = [500, 250, 500, 250, 700, 900];
      navigator.vibrate(pattern);
      clearInterval(alarm.vibTimer);
      alarm.vibTimer = setInterval(() => navigator.vibrate(pattern), 4200);
    }
  }

  function stopRinging() {
    clearInterval(alarm.beepTimer);
    clearInterval(alarm.vibTimer);
    alarm.beepTimer = null;
    alarm.vibTimer = null;
    if (typeof navigator.vibrate === 'function') navigator.vibrate(0);
    if (alarm.wakeLock) {
      try {
        alarm.wakeLock.release();
      } catch (e) {
        /* already released */
      }
      alarm.wakeLock = null;
    }
  }

  async function keepAwake() {
    try {
      if ('wakeLock' in navigator) alarm.wakeLock = await navigator.wakeLock.request('screen');
    } catch (e) {
      /* unsupported or denied */
    }
  }

  async function ringNotification(title, body) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const opts = {
      body,
      tag: 'babyfeed-alarm',
      renotify: true,
      requireInteraction: true,
      vibrate: [500, 250, 500, 250, 700],
      icon: 'icon-192.png',
      badge: 'icon-192.png',
    };
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.ready) {
        const reg = await navigator.serviceWorker.ready;
        await reg.showNotification(title, opts);
        return;
      }
    } catch (e) {
      /* try the page notification below */
    }
    try {
      new Notification(title, opts);
    } catch (e) {
      /* notifications may be blocked */
    }
  }

  function showAlarm(kind, title, sub, doneLabel) {
    alarm.active = true;
    alarm.kind = kind;
    $('#alarmKicker').textContent = `${state.profile.babyName || '小宝'}喂养 · 到点提醒`;
    $('#alarmTitle').textContent = title;
    $('#alarmTime').textContent = hm(new Date());
    $('#alarmSub').textContent = sub;
    $('#alarmDone').textContent = doneLabel;
    $('#alarm').hidden = false;
    document.body.classList.add('alarm-on');
    startRinging();
    keepAwake();
    ringNotification(title, sub);
  }

  function hideAlarm() {
    alarm.active = false;
    alarm.kind = '';
    $('#alarm').hidden = true;
    document.body.classList.remove('alarm-on');
    stopRinging();
  }

  async function requestNotifyPermission() {
    if (!('Notification' in window)) return 'unsupported';
    let perm = Notification.permission;
    if (perm === 'default') {
      try {
        perm = await Notification.requestPermission();
      } catch (e) {
        perm = 'denied';
      }
    }
    return perm;
  }

  async function toggleNotify() {
    unlockAudio();
    if (state.settings.notify) {
      state.settings.notify = false;
      save();
      renderSettings();
      toast('已关闭到点闹钟');
      return;
    }
    const perm = await requestNotifyPermission();
    state.settings.notify = true;
    state.local.feedNotifyFor = '';
    save();
    renderSettings();
    if (perm === 'granted') toast('到点闹钟已打开：到点响铃 + 通知');
    else if (perm === 'unsupported') toast('已打开页面闹钟；浏览器通知不可用，建议用 Chrome 打开并添加到主屏幕');
    else toast('已打开页面闹钟；没拿到通知权限，锁屏时可能收不到');
  }

  async function togglePump() {
    unlockAudio();
    if (!state.local.pumpOn) {
      const perm = await requestNotifyPermission();
      state.local.pumpOn = true;
      state.local.lastPumpAt = Date.now();
      state.local.pumpSnoozeUntil = 0;
      save();
      renderPump();
      if (perm === 'granted') toast('挤奶闹钟已打开：到点响铃 + 通知');
      else if (perm === 'unsupported') toast('已打开页面闹钟；浏览器通知不可用，建议用 Chrome 打开并添加到主屏幕');
      else toast('已打开页面闹钟；没拿到通知权限，锁屏时可能收不到');
      return;
    }
    state.local.pumpOn = false;
    save();
    renderPump();
    toast('已关闭挤奶提醒');
  }

  function pumpReset() {
    if (!state.local.pumpOn) {
      toast('先打开挤奶提醒');
      return;
    }
    state.local.lastPumpAt = Date.now();
    state.local.pumpSnoozeUntil = 0;
    save();
    renderPump();
    const next = new Date(state.local.lastPumpAt + Number(state.local.pumpEvery) * 60000);
    toast(`已重新计时，下次提醒 ${hm(next)}`);
  }

  function checkReminders() {
    if (alarm.active) return;
    const now = Date.now();
    const l = state.local;
    if (l.pumpOn) {
      const snooze = Number(l.pumpSnoozeUntil) || 0;
      const base = Number(l.lastPumpAt) || now;
      const due = snooze > 0 ? snooze : base + Number(l.pumpEvery) * 60000;
      if (now >= due) {
        l.pumpSnoozeUntil = 0;
        save();
        renderPump();
        showAlarm('pump', '该挤奶啦', `距上次挤奶已经 ${dur(now - base)}，记一下这次挤了多少`, '已挤过，重新计时');
        return;
      }
    }
    if (state.settings.notify) {
      const nf = nextFeedTime();
      const last = latestRecord();
      if (nf && last && now >= nf.getTime() && l.feedNotifyFor !== last.id) {
        l.feedNotifyFor = last.id;
        save();
        showAlarm('feed', '该喂下一顿啦', `距上一顿已经 ${dur(now - new Date(last.ts))}，记一下这一顿吃了多少`, '去记这一顿');
      }
    }
  }

  function alarmDone() {
    const kind = alarm.kind;
    hideAlarm();
    if (kind === 'pump') {
      state.local.lastPumpAt = Date.now();
      state.local.pumpSnoozeUntil = 0;
      save();
      renderPump();
      toast('已重新计时，下一轮继续提醒');
    } else if (kind === 'feed') {
      openSheet();
    }
  }

  function alarmSnooze() {
    const kind = alarm.kind;
    hideAlarm();
    if (kind === 'pump') {
      state.local.pumpSnoozeUntil = Date.now() + 10 * 60000;
      save();
      renderPump();
      toast(`好，10 分钟后再响（约 ${hm(new Date(state.local.pumpSnoozeUntil))}）`);
    } else if (kind === 'feed') {
      state.local.feedNotifyFor = '';
      save();
      postpone(10);
    }
  }

  async function testAlarm() {
    unlockAudio();
    const perm = await requestNotifyPermission();
    showAlarm(
      'test',
      '闹钟测试',
      perm === 'granted'
        ? '这就是到点时的效果，点下面按钮才会停'
        : '这就是到点时的效果；通知权限没开，锁屏时可能收不到',
      '知道了，关掉'
    );
  }

  function toggleElder() {
    state.settings.elder = !state.settings.elder;
    document.body.classList.toggle('elder', state.settings.elder);
    save();
    renderSettings();
    toast(state.settings.elder ? '祖辈模式已打开' : '已切回普通字号');
  }

  /* ---------------- events ---------------- */

  function bind() {
    $$('.tab').forEach((t) => t.addEventListener('click', () => switchTab(t.dataset.tab)));
    $('#syncPill').addEventListener('click', () => switchTab('settings'));

    $('#fab').addEventListener('click', openSheet);
    $('#sheetBackdrop').addEventListener('click', closeSheet);
    $('#sheetClose').addEventListener('click', closeSheet);
    $('#saveFeed').addEventListener('click', addFeed);

    $$('.postpone').forEach((b) => b.addEventListener('click', () => postpone(Number(b.dataset.min))));

    $('#checklist').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-check]');
      if (!btn) return;
      const key = ymd(new Date());
      state.checks[key] = state.checks[key] || {};
      const item = state.checks[key][btn.dataset.check];
      state.checks[key][btn.dataset.check] = { v: !(item && item.v), t: touch() };
      save();
      renderToday();
      scheduleSync();
    });

    document.addEventListener('click', (e) => {
      const del = e.target.closest('[data-del]');
      if (del) {
        deleteRecord(del.dataset.del);
        return;
      }
      const day = e.target.closest('.day[data-date]');
      if (day) {
        selectedDate = day.dataset.date;
        renderHistory();
      }
    });

    $('#datePicker').addEventListener('change', (e) => {
      if (parseDate(e.target.value)) {
        selectedDate = e.target.value;
        renderHistory();
      }
    });

    $('#amountChips').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-ml]');
      if (!b) return;
      sheetMl = Number(b.dataset.ml);
      updateSheet();
    });

    $$('.stepper button').forEach((b) =>
      b.addEventListener('click', () => {
        sheetMl = clamp(sheetMl + Number(b.dataset.step), 10, 300);
        updateSheet();
      })
    );

    $('#feedType').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-type]');
      if (!b) return;
      sheetType = b.dataset.type === 'breast' ? 'breast' : 'bottle';
      updateSheet();
    });

    $('#breastAmountChips').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-bml]');
      if (!b) return;
      breastMl = Number(b.dataset.bml);
      updateSheet();
    });

    $('#sideChips').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-side]');
      if (!b) return;
      breastSide = b.dataset.side;
      updateSheet();
    });

    $('#durChips').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-dur]');
      if (!b) return;
      breastDur = Number(b.dataset.dur);
      updateSheet();
    });

    $('#timeChips').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-offset]');
      if (!b) return;
      const val = b.dataset.offset;
      if (val === 'custom') {
        sheetCustom = hm(new Date());
        $('#customTime').value = sheetCustom;
        $('#customTimeRow').classList.add('show');
        $$('#timeChips button').forEach((x) => x.classList.toggle('active', x === b));
        updateSheet();
      } else {
        sheetCustom = null;
        $('#customTimeRow').classList.remove('show');
        setTimeChip(Number(val));
        updateSheet();
      }
    });

    $('#customTime').addEventListener('input', (e) => {
      if (e.target.value) {
        sheetCustom = e.target.value;
        updateSheet();
      }
    });

    $('#saveProfile').addEventListener('click', saveProfile);
    $('#btnNewFamily').addEventListener('click', newFamily);
    $('#btnJoinFamily').addEventListener('click', joinFromInput);
    $('#btnCopyKey').addEventListener('click', copyKey);
    $('#btnSyncNow').addEventListener('click', () => runSync(true));
    $('#notifyToggle').addEventListener('click', toggleNotify);
    $('#pumpToggle').addEventListener('click', togglePump);
    $('#btnPumpNow').addEventListener('click', pumpReset);
    $('#pumpEvery').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-min]');
      if (!b) return;
      state.local.pumpEvery = Number(b.dataset.min);
      save();
      renderPump();
    });
    $('#genderSeg').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-gender]');
      if (b) setGender(b.dataset.gender);
    });
    $('#currentWeight').addEventListener('input', queueGrowthSave);
    $('#currentLength').addEventListener('input', queueGrowthSave);
    $('#btnTestNotify').addEventListener('click', testAlarm);
    $('#elderToggle').addEventListener('click', toggleElder);
    $('#alarmDone').addEventListener('click', alarmDone);
    $('#alarmSnooze').addEventListener('click', alarmSnooze);
    document.addEventListener('pointerdown', unlockAudio);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeSheet();
    });

    window.addEventListener('online', () => {
      if (state.settings.familyKey) runSync(false);
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && state.settings.familyKey) runSync(false);
      if (document.visibilityState === 'visible') {
        if (alarm.active) unlockAudio();
        checkReminders();
      }
    });
  }

  /* ---------------- install (添加到主屏幕) ---------------- */

  let installPrompt = null;

  function setupInstall() {
    const btn = $('#btnInstall');
    if (!btn) return;
    const standalone =
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true;
    if (standalone) btn.hidden = true;
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      installPrompt = e;
      btn.hidden = standalone;
    });
    btn.addEventListener('click', async () => {
      if (installPrompt) {
        installPrompt.prompt();
        try {
          await installPrompt.userChoice;
        } catch (e) {
          /* user dismissed */
        }
        installPrompt = null;
        btn.hidden = true;
        return;
      }
      toast('点浏览器菜单，选“添加到主屏幕”');
    });
  }

  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'https:' && location.hostname !== 'localhost') return;
    navigator.serviceWorker.register('sw.js').catch(() => {
      /* install still works without the worker */
    });
  }

  /* ---------------- boot ---------------- */

  function boot() {
    try {
      state = load();
    } catch (e) {
      state = defaultState();
    }
    document.body.classList.toggle('elder', !!state.settings.elder);
    bind();
    renderAll();
    syncBoot();
    setupInstall();
    registerSW();

    setInterval(() => {
      if ($('#page-today').hidden) return;
      renderToday();
    }, 30000);

    setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (!state.settings.familyKey) return;
      runSync(false);
    }, 25000);

    setInterval(checkReminders, 1000);
    setTimeout(checkReminders, 900);
  }

  boot();
})();
