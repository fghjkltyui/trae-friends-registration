(() => {
  'use strict';

  const LS_KEY = 'babyfeed.v1';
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

  /* ---------------- data ---------------- */

  function seed() {
    const now = new Date();
    const birth = addDays(dayStart(now), -18);
    const rec = (msAgo, ml, by) => ({ id: uid(), ts: new Date(now.getTime() - msAgo * 60000).toISOString(), ml, by });
    const records = [
      rec(4, 90, '妈妈'),
      rec(2 * 60 + 34, 70, '妈妈'),
      rec(4 * 60 + 25, 60, '妈妈'),
      rec(7 * 60 + 35, 90, '妈妈'),
    ];
    const at = (daysAgo, h, m, ml, by) => {
      const d = addDays(now, -daysAgo);
      d.setHours(h, m, 0, 0);
      records.push({ id: uid(), ts: d.toISOString(), ml, by });
    };
    at(1, 21, 50, 120, '爸爸');
    at(2, 8, 10, 100, '妈妈');
    at(2, 12, 40, 90, '爸爸');
    at(2, 18, 20, 110, '妈妈');
    at(3, 9, 0, 100, '妈妈');
    at(3, 15, 30, 100, '爸爸');
    at(4, 20, 15, 130, '妈妈');

    return {
      profile: {
        babyName: '小宝',
        caregiver: '爸爸',
        birthDate: ymd(birth),
        weight: 4.2,
        goal: 600,
        interval: 180,
      },
      records,
      checks: {},
      shift: { date: ymd(now), min: 0 },
      settings: { elder: false, notify: false, familyKey: '', sync: 'syncing' },
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.profile && Array.isArray(parsed.records)) {
          parsed.settings = Object.assign({ elder: false, notify: false, familyKey: '', sync: 'synced' }, parsed.settings);
          parsed.checks = parsed.checks || {};
          return parsed;
        }
      }
    } catch (e) {
      /* ignore broken storage */
    }
    const fresh = seed();
    localStorage.setItem(LS_KEY, JSON.stringify(fresh));
    return fresh;
  }

  function save() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(state));
    } catch (e) {
      /* storage may be full or blocked */
    }
  }

  const parseDate = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  };

  function sortedRecords() {
    return [...state.records].sort((a, b) => new Date(b.ts) - new Date(a.ts));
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

  function ageDays() {
    const b = parseDate(state.profile.birthDate);
    if (!b) return 1;
    const diff = dayStart(new Date()) - dayStart(b);
    return Math.max(1, Math.round(diff / 86400000));
  }

  function nextFeedTime() {
    const last = latestRecord();
    if (!last) return null;
    const shift = state.shift && state.shift.date === ymd(new Date()) ? state.shift.min : 0;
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

  /* ---------------- render ---------------- */

  function renderHeader() {
    const p = state.profile;
    $('#babyTitle').textContent = `${p.babyName || '小宝'}喂养`;
    $('#babySub').textContent = `${ageDays()} 天 · 我们家`;
    renderSync();
  }

  function renderSync() {
    const synced = state.settings.sync === 'synced';
    const label = synced ? '已同步' : '同步中';
    $('#syncPill').classList.toggle('synced', synced);
    $('#syncPillText').textContent = label;
    $('#syncStatePill').classList.toggle('synced', synced);
    $('#syncStateText').textContent = label;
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
    $('#ringFill').style.strokeDashoffset = String(ringOffset(total, p.goal));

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
      .map(
        (it) => `<button class="check-item ${checks[it.id] ? 'on' : ''}" data-check="${it.id}" type="button">
          <span class="check-box">
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M5 12.5l4.2 4.2L19 7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </span>
          <span>${it.label}</span>
        </button>`
      )
      .join('');
    const done = items.filter((it) => checks[it.id]).length;
    $('#checkCount').textContent = `${done} / 3`;

    $('#todaySummary').textContent = `${recs.length} 顿 · ${total} ml`;
    $('#todayList').innerHTML = recs.length ? recs.map(rowHTML).join('') : `<li class="empty">今天还没有记录，点下面的 + 记一顿</li>`;
  }

  function rowHTML(r) {
    const d = new Date(r.ts);
    return `<li class="rec">
      <span class="rec-time">${hm(d)}</span>
      <span class="rec-ml">${Number(r.ml)}<em>ml</em></span>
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
    $('#familyKey').value = state.settings.familyKey || '';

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
    $('#sheetAmount').textContent = sheetMl;
    $$('#amountChips button').forEach((b) => b.classList.toggle('active', Number(b.dataset.ml) === sheetMl));
    const t = sheetTime();
    $('#sheetTime').textContent = hm(t);
    const d = new Date();
    if (ymd(t) !== ymd(d)) {
      $('#sheetTime').textContent = `${pad(t.getMonth() + 1)}/${pad(t.getDate())} ${hm(t)}`;
    }
    $('#saveFeed').textContent = `记下了 · ${sheetMl} ml`;
  }

  function setTimeChip(offset) {
    sheetOffset = offset;
    $$('#timeChips button').forEach((b) => b.classList.toggle('active', b.dataset.offset === String(offset)));
  }

  function openSheet() {
    const last = latestRecord();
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
    state.records.push({ id: uid(), ts: t.toISOString(), ml: sheetMl, by: state.profile.caregiver || '爸爸' });
    const today = ymd(new Date());
    if (state.shift && state.shift.date === today) state.shift.min = 0;
    save();
    closeSheet();
    renderAll();
    toast(`已记下 · ${sheetMl} ml`);
  }

  function deleteRecord(id) {
    const idx = state.records.findIndex((r) => r.id === id);
    if (idx < 0) return;
    const [rec] = state.records.splice(idx, 1);
    save();
    renderAll();
    toast('删掉了这条记录', '撤销', () => {
      state.records.splice(idx, 0, rec);
      save();
      renderAll();
    });
  }

  function postpone(min) {
    const today = ymd(new Date());
    if (!state.shift || state.shift.date !== today) state.shift = { date: today, min: 0 };
    state.shift.min += min;
    save();
    renderToday();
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
    save();
    renderAll();
    toast('档案已保存，目标已更新');
  }

  function newFamily() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const block = () =>
      Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    state.settings.familyKey = `BF-${block()}-${block()}`;
    state.settings.sync = 'syncing';
    save();
    renderSync();
    $('#familyKey').value = state.settings.familyKey;
    setTimeout(() => {
      state.settings.sync = 'synced';
      save();
      renderSync();
      toast('家庭密钥已生成，抄好收起来');
    }, 1400);
  }

  async function copyKey() {
    const key = state.settings.familyKey;
    if (!key) {
      toast('先新建家庭，再复制密钥');
      return;
    }
    try {
      await navigator.clipboard.writeText(key);
      toast('密钥已复制');
    } catch (e) {
      const input = $('#familyKey');
      input.select();
      try {
        document.execCommand('copy');
        toast('密钥已复制');
      } catch (err) {
        toast('复制失败，长按密钥手动复制');
      }
    }
  }

  function syncNow() {
    state.settings.sync = 'syncing';
    renderSync();
    save();
    setTimeout(() => {
      state.settings.sync = 'synced';
      save();
      renderSync();
      toast('已同步到最新');
    }, 1200);
  }

  async function toggleNotify() {
    if (!state.settings.notify) {
      if (!('Notification' in window)) {
        toast('这台设备不支持通知，先添加到主屏幕');
        return;
      }
      let perm = Notification.permission;
      if (perm === 'default') {
        try {
          perm = await Notification.requestPermission();
        } catch (e) {
          perm = 'denied';
        }
      }
      if (perm !== 'granted') {
        toast('没拿到通知权限，可在浏览器设置里打开');
        return;
      }
      state.settings.notify = true;
      toast('到点通知已打开');
    } else {
      state.settings.notify = false;
      toast('已关闭到点通知');
    }
    save();
    renderSettings();
  }

  async function testNotify() {
    if (!('Notification' in window) || Notification.permission !== 'granted') {
      toast('先打开到点通知，再发测试');
      return;
    }
    try {
      new Notification('小宝喂养', { body: '该喂下一顿啦，记一下这一顿吃了多少' });
      toast('测试通知已发出');
    } catch (e) {
      toast('这台设备发不了通知，先添加到主屏幕');
    }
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
      state.checks[key][btn.dataset.check] = !state.checks[key][btn.dataset.check];
      save();
      renderToday();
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
    $('#btnCopyKey').addEventListener('click', copyKey);
    $('#btnSyncNow').addEventListener('click', syncNow);
    $('#notifyToggle').addEventListener('click', toggleNotify);
    $('#btnTestNotify').addEventListener('click', testNotify);
    $('#elderToggle').addEventListener('click', toggleElder);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeSheet();
    });
  }

  /* ---------------- boot ---------------- */

  function boot() {
    state = load();
    document.body.classList.toggle('elder', !!state.settings.elder);
    bind();
    renderAll();

    if (state.settings.sync !== 'synced') {
      setTimeout(() => {
        state.settings.sync = 'synced';
        save();
        renderSync();
      }, 1800);
    }

    setInterval(() => {
      if ($('#page-today').hidden) return;
      renderToday();
    }, 30000);
  }

  boot();
})();
