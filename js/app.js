import { zoneBounds, zoneOf, zoneMethod, maxHr, maxHrSource, baseMaxHr, pctOfMax, keytelKcalPerMin, bmi, num } from './physiology.js?v=1.4.0';
import { HrDevice, bluetoothSupport } from './ble.js?v=1.4.0';
import { SimDevice, DEMO_PROFILES } from './simulator.js?v=1.4.0';
import { AlertPlayer } from './alerts.js?v=1.4.0';
import { Store, newProfile, newRuntime, emptyStats, MAX_ATHLETES, LIVE_WINDOW } from './athletes.js?v=1.4.0';
import { Session, fmtTime } from './session.js?v=1.4.0';
import { drawSpark, drawBig, zoneColors } from './chart.js?v=1.4.0';
import { APP_VERSION, APP_DATE } from './version.js?v=1.4.0';

const $ = (s, r = document) => r.querySelector(s);
const params = new URLSearchParams(location.search);
const SIM = params.get('sim'); // null | '1' | 'manual'
const store = new Store(SIM ? 'zoneboard.sim.v1' : 'zoneboard.v1');
const session = new Session();
const player = new AlertPlayer();
const rts = new Map(); // profile id → runtime
const alertLog = [];
const maxLog = [];
const MAX_LABEL = { learned: 'วัดจริง', manual: 'กรอกเอง', formula: 'สูตร' };
const STALE_MS = 5000;

const board = $('#board');
const tpl = $('#cardTpl');

// ---------- helpers ----------
function rt(id) {
  if (!rts.has(id)) rts.set(id, newRuntime());
  return rts.get(id);
}
function pcts() { return store.settings.zonePcts; }
function boundsOf(p) { return zoneBounds(p, pcts()); }
function isFresh(r, now = Date.now()) { return r.hr && r.device && now - r.lastAt < STALE_MS; }

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3500);
}

function fitName(el) {
  el.style.fontSize = '';
  let s = parseFloat(getComputedStyle(el).fontSize);
  while (el.scrollWidth > el.clientWidth + 1 && s > 10) {
    s *= 0.92;
    el.style.fontSize = `${s}px`;
  }
}

// ---------- board ----------
function renderBoard() {
  board.innerHTML = '';
  const list = store.active;
  board.dataset.count = String(list.length);
  $('#empty').hidden = list.length > 0;
  board.hidden = list.length === 0;
  for (const p of list) {
    const r = rt(p.id);
    const card = tpl.content.firstElementChild.cloneNode(true);
    card.dataset.id = p.id;
    r.el = {
      card,
      name: $('.name', card),
      dot: $('.dot', card),
      badge: $('.zbadge', card),
      bpm: $('.bpm', card),
      pct: $('.pctv', card),
      cue: $('.cue', card),
      avg: $('.avg', card),
      max: $('.max', card),
      kcal: $('.kcal', card),
      spark: $('.spark', card),
      zbar: [...card.querySelectorAll('.zbar i')],
      status: $('.status', card),
      hint: $('.hint', card),
      mute: $('.act-mute', card),
    };
    board.appendChild(card);
    updateCard(p, true);
  }
  requestAnimationFrame(() => store.active.forEach((p) => rt(p.id).el && fitName(rt(p.id).el.name)));
}

const STATUS_TEXT = {
  connecting: 'กำลังเชื่อมต่อ…',
  reconnecting: 'สัญญาณหลุด — กำลังต่อใหม่…',
  waiting: 'เชื่อมต่อแล้ว รอค่าชีพจร…',
  stale: 'ไม่มีสัญญาณ — ตรวจสายคาด',
};

function cardState(r, now) {
  if (!r.device || r.status === 'disconnected') return 'idle';
  if (r.status === 'connecting') return 'connecting';
  if (r.status === 'reconnecting') return 'warn';
  if (isFresh(r, now)) return 'live';
  return r.lastAt ? 'warn' : 'connecting';
}

function updateCard(p, full = false) {
  const r = rt(p.id);
  const el = r.el;
  if (!el) return;
  const now = Date.now();
  const b = boundsOf(p);
  const fresh = isFresh(r, now);
  const zone = fresh ? zoneOf(r.hr, b) : 0;
  const state = cardState(r, now);
  const c = el.card;

  if (el.name.textContent !== p.name) { el.name.textContent = p.name; fitName(el.name); }
  c.dataset.zone = String(zone);
  c.dataset.state = state;
  c.classList.toggle('muted', !!p.muted);
  c.classList.toggle('cue-low', r.cue === 'low');
  c.classList.toggle('cue-high', r.cue === 'high');
  el.cue.textContent = r.cue === 'low' ? '▲ เร่งขึ้น' : r.cue === 'high' ? '▼ ผ่อนลง' : '';
  el.badge.textContent = zone ? `Z${zone}` : 'Z-';
  el.bpm.textContent = fresh ? r.hr : '--';
  el.pct.textContent = fresh ? pctOfMax(r.hr, p) : '--';
  if (fresh) c.style.setProperty('--beat', `${(60 / r.hr).toFixed(2)}s`);
  el.mute.textContent = p.muted ? '🔕' : '🔔';

  const s = r.stats;
  el.avg.textContent = s.count ? Math.round(s.sum / s.count) : '--';
  el.max.textContent = s.max || '--';
  el.kcal.textContent = Math.round(s.kcal);

  let status = '';
  if (state === 'idle') status = '';
  else if (state === 'connecting') status = STATUS_TEXT[r.status === 'connected' ? 'waiting' : 'connecting'];
  else if (r.status === 'reconnecting') status = STATUS_TEXT.reconnecting;
  else if (state === 'warn') status = STATUS_TEXT.stale;
  else status = `${r.device?.rrActive ? '⚡ RR' : SIM ? 'จำลอง' : 'BPM สายคาด'} · ${zoneMethod(p) === 'karvonen' ? 'Karvonen' : '%MaxHR'} · Max ${maxHr(p)} (${MAX_LABEL[maxHrSource(p)]})`;
  el.status.textContent = status;
  el.hint.textContent = p.deviceName ? `ครั้งก่อน: ${p.deviceName}` : '';

  if (full) {
    const ink = zone >= 2 ? 'rgba(0,0,0,.8)' : zone === 1 ? 'rgba(255,255,255,.9)' : '#FF0080';
    drawSpark(el.spark, r.live, b, ink);
    const tot = s.zoneSec.reduce((a, x) => a + x, 0);
    el.zbar.forEach((i, k) => (i.style.width = tot ? `${(s.zoneSec[k] / tot) * 100}%` : '0'));
  }
}

new ResizeObserver(() => {
  store.active.forEach((p) => {
    const r = rt(p.id);
    if (r.el) { fitName(r.el.name); updateCard(p, true); }
  });
}).observe(board);

// ---------- devices ----------
function attachDevice(p, dev) {
  const r = rt(p.id);
  r.device = dev;
  dev.fastMode = store.settings.fastMode;
  r.status = dev.status;
  r.hr = null;
  r.lastAt = 0;
  dev.addEventListener('hr', (e) => {
    r.hr = e.detail;
    r.lastAt = Date.now();
    updateCard(p);
  });
  dev.addEventListener('status', (e) => {
    r.status = e.detail;
    updateCard(p);
  });
  if (!SIM) { p.deviceName = dev.name; store.upsert(p); }
  updateCard(p, true);
}

async function connect(p) {
  player.unlock();
  if (SIM) { attachDevice(p, new SimDevice(p, { manual: SIM === 'manual' })); return; }
  const sup = bluetoothSupport();
  if (!sup.ok) { showSupportBanner(sup); return; }
  const r = rt(p.id);
  r.status = 'connecting';
  r.device = { name: '', status: 'connecting' };
  updateCard(p);
  try {
    const dev = await HrDevice.request();
    for (const [id, other] of rts) {
      if (id !== p.id && other.device?.id === dev.id) {
        dev.disconnect();
        throw new Error(`สายคาดนี้ผูกกับ ${store.get(id)?.name || 'คนอื่น'} อยู่แล้ว`);
      }
    }
    attachDevice(p, dev);
    toast(`${p.name} เชื่อมต่อ ${dev.name} แล้ว`);
  } catch (e) {
    r.device = null;
    r.status = 'idle';
    updateCard(p, true);
    if (e?.name !== 'NotFoundError') toast(`เชื่อมต่อไม่สำเร็จ: ${e?.message || e}`);
  }
}

function disconnect(p) {
  const r = rt(p.id);
  r.device?.disconnect?.();
  r.device = null;
  r.status = 'idle';
  r.hr = null;
  r.cue = null;
  r.engine.reset();
}

function showSupportBanner(sup) {
  const b = $('#banner');
  b.hidden = false;
  b.textContent =
    sup.reason === 'insecure'
      ? 'ต้องเปิดผ่าน https:// หรือ http://localhost เท่านั้น (เปิดไฟล์ตรงๆ ใช้ Bluetooth ไม่ได้)'
      : 'เบราว์เซอร์นี้ไม่รองรับ Web Bluetooth — ใช้ Google Chrome หรือ Microsoft Edge บนคอมพิวเตอร์';
}

// ---------- tick (ทุก 1 วินาที) ----------
function tick() {
  const now = Date.now();
  const running = session.state === 'running';
  const st = store.settings;
  for (const p of store.active) {
    const r = rt(p.id);
    const fresh = isFresh(r, now);

    // เรียนรู้ MaxHR: HR สูงกว่าค่าปัจจุบันต่อเนื่อง 5 วินาที → อัปเดต
    // นับเฉพาะค่าใหม่จากสายคาด (ไม่นับค่าเดิมซ้ำตอนสัญญาณขาด)
    if (running && fresh && st.autoMax) {
      if (r.learnAt !== r.lastAt) {
        r.learnAt = r.lastAt;
        const before = maxHr(p);
        const next = r.learner.push(r.hr, before);
        if (next) {
          p.maxHrLearned = next;
          store.upsert(p);
          maxLog.push({ id: p.id, name: p.name, from: before, to: next, t: now });
          toast(`🔺 ${p.name} MaxHR ใหม่ ${next} (เดิม ${before}) — ปรับโซนให้แล้ว`);
        }
      }
    } else r.learner.reset();

    const b = boundsOf(p);
    const zone = fresh ? zoneOf(r.hr, b) : 0;

    r.live.push(fresh ? r.hr : null);
    if (r.live.length > LIVE_WINDOW) r.live.shift();

    if (running && fresh) {
      const s = r.stats;
      s.sum += r.hr;
      s.count += 1;
      s.max = Math.max(s.max, r.hr);
      s.kcal += keytelKcalPerMin(r.hr, p) / 60;
      s.zoneSec[zone - 1] += 1;
      r.hist.push([Math.round(session.elapsed(now) / 1000), r.hr]);
    }

    if (running && p.alert.mode !== 'off') {
      const ev = r.engine.update(zone, now, {
        ...p.alert,
        debounceSec: st.debounceSec,
        repeatSec: st.repeatSec,
      });
      r.cue = p.alert.mode === 'hold' ? r.engine.cue : null;
      if (ev) {
        alertLog.push({ id: p.id, name: p.name, ...ev, t: now });
        if (!st.muted && !p.muted) player.play(ev, p.name, st.voice);
      }
    } else {
      r.cue = null;
      if (!running) r.engine.reset();
    }
    updateCard(p, true);
  }
  renderTimer(now);
  if (detailId) drawDetail();
}

function renderTimer(now = Date.now()) {
  const t = $('#timer');
  t.textContent = fmtTime(session.elapsed(now));
  t.classList.toggle('running', session.state === 'running');
  t.classList.toggle('paused', session.state === 'paused');
  $('#btnStart').textContent = session.state === 'running' ? '⏸ พัก' : session.state === 'paused' ? '▶ ต่อ' : '▶ เริ่ม';
  $('#btnEnd').disabled = session.state === 'idle';
}

// ---------- session ----------
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !wakeLock) wakeLock = await navigator.wakeLock.request('screen');
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { /* ignore */ }
}

function toggleSession() {
  player.unlock();
  const now = Date.now();
  if (session.state === 'running') {
    session.pause(now);
    keepAwake(false);
  } else {
    if (session.start(now)) {
      for (const p of store.active) {
        const r = rt(p.id);
        r.stats = emptyStats();
        r.hist = [];
        r.engine.reset();
      }
    }
    keepAwake(true);
  }
  renderTimer(now);
}

function endSession() {
  const ms = session.end(Date.now());
  keepAwake(false);
  renderTimer();
  showSummary(ms);
}

function showSummary(ms) {
  $('#smTime').textContent = fmtTime(ms);
  const rows = store.active.map((p) => {
    const s = rt(p.id).stats;
    const zm = s.zoneSec.map((x) => `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`);
    return `<tr><td>${esc(p.name)}</td><td>${s.count ? Math.round(s.sum / s.count) : '--'}</td><td>${s.max || '--'}</td><td>${Math.round(s.kcal)}</td>${zm.map((z) => `<td>${z}</td>`).join('')}</tr>`;
  });
  const colors = zoneColors();
  const zh = [1, 2, 3, 4, 5].map((z) => `<th><span class="chip" style="background:${colors[z]}"></span>Z${z}</th>`).join('');
  $('#smTable').innerHTML = `<tr><th>ชื่อ</th><th>avg</th><th>max</th><th>kcal</th>${zh}</tr>${rows.join('')}`;
  $('#dlgSummary').showModal();
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------- profile dialog ----------
const dlgP = $('#dlgProfile');
const form = $('#pfForm');
const F = form.elements;
let editingId = null;
let resetLearned = false;
let rhrTimer = null;

function fillForm(p) {
  F.pname.value = p.name || '';
  F.sex.value = p.sex || 'M';
  for (const k of ['age', 'weight', 'height', 'rhr', 'maxHr']) F[k].value = p[k] ?? '';
  F.mode.value = p.alert.mode;
  form.querySelectorAll('input[name="tz"]').forEach((c) => (c.checked = p.alert.touchZones.includes(+c.value)));
  F.holdMin.value = String(p.alert.holdMin);
  F.holdMax.value = String(p.alert.holdMax);
  syncFormUi();
}

function readForm(base) {
  const p = { ...base, alert: { ...base.alert } };
  p.name = F.pname.value.trim();
  p.sex = F.sex.value;
  for (const k of ['age', 'weight', 'height', 'rhr', 'maxHr']) p[k] = num(F[k].value);
  if (resetLearned) p.maxHrLearned = null;
  p.alert.mode = F.mode.value;
  p.alert.touchZones = [...form.querySelectorAll('input[name="tz"]:checked')].map((c) => +c.value);
  let lo = +F.holdMin.value, hi = +F.holdMax.value;
  if (lo > hi) [lo, hi] = [hi, lo];
  p.alert.holdMin = lo;
  p.alert.holdMax = hi;
  return p;
}

function syncFormUi() {
  $('#touchOpts').hidden = F.mode.value !== 'touch';
  $('#holdOpts').hidden = F.mode.value !== 'hold';
  const base = (editingId && store.get(editingId)) || newProfile();
  const p = readForm(base);
  const b = zoneBounds(p, pcts());
  const colors = zoneColors();
  const method = zoneMethod(p);
  const bm = bmi(p);
  const rows = [1, 2, 3, 4, 5]
    .map((z) => {
      const lo = b[z - 1];
      const hi = z === 5 ? b[5] : b[z] - 1;
      return `<tr><td><span class="chip" style="background:${colors[z]}"></span>Z${z}</td><td>${pcts()[z - 1]}–${z === 5 ? 100 : pcts()[z]}%</td><td><b>${lo}–${hi}</b> bpm</td></tr>`;
    })
    .join('');
  $('#pfPreview').innerHTML = `
    <div class="meta">
      <span class="tag">${method === 'karvonen' ? 'Karvonen (ใช้ RHR)' : '%MaxHR'}</span>
      <span>MaxHR <b>${maxHr(p)}</b> (${maxHrSource(p) === 'learned' ? 'วัดจริงระหว่างเล่น' : num(p.maxHr) ? 'กรอกเอง' : p.sex === 'F' ? 'สูตร Gulati' : 'สูตร Tanaka'})</span>
      ${maxHrSource(p) === 'learned' ? `<span>ค่าพื้นฐาน <b>${baseMaxHr(p)}</b> <button type="button" id="pfResetMax" class="btn small">รีเซ็ตค่าที่วัดได้</button></span>` : ''}
      ${num(p.rhr) ? `<span>RHR <b>${p.rhr}</b></span>` : ''}
      ${bm ? `<span>BMI <b>${bm}</b></span>` : ''}
      ${num(p.weight) ? '' : '<span>ใส่น้ำหนักเพื่อคำนวณ kcal</span>'}
    </div>
    <table class="ztable">${rows}</table>`;
  const r = editingId ? rts.get(editingId) : null;
  $('#btnRhr').disabled = !(r && isFresh(r));
  $('#btnRhr').title = r && isFresh(r) ? 'นั่งนิ่งๆ 60 วินาที' : 'ต้องเชื่อมต่อสายคาดก่อน';
}

function openProfile(id = null) {
  editingId = id;
  const p = id ? store.get(id) : newProfile();
  $('#pfTitle').textContent = id ? `แก้ไข: ${p.name}` : 'เพิ่มคน';
  $('#pfDelete').hidden = !id;
  resetLearned = false;
  const pick = $('#pfPick');
  const inactive = store.inactive;
  $('#pfPickWrap').hidden = !!id || !inactive.length;
  pick.innerHTML = `<option value="">— คนใหม่ —</option>${inactive.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}`;
  $('#rhrHint').textContent = 'กรอกแล้วจะใช้สูตร Karvonen';
  fillForm(p);
  dlgP.showModal();
}

$('#pfPick').addEventListener('change', (e) => {
  const p = store.get(e.target.value);
  editingId = p ? p.id : null;
  resetLearned = false;
  fillForm(p || newProfile());
});
form.addEventListener('input', syncFormUi);
$('#pfPreview').addEventListener('click', (e) => {
  if (!e.target.closest('#pfResetMax')) return;
  resetLearned = true;
  syncFormUi();
});
$('#pfCancel').addEventListener('click', () => dlgP.close());
dlgP.addEventListener('close', () => { clearInterval(rhrTimer); rhrTimer = null; });

form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!form.reportValidity()) return;
  const isNew = !editingId || !store.get(editingId)?.active;
  if (isNew && store.active.length >= MAX_ATHLETES) { toast(`แสดงได้สูงสุด ${MAX_ATHLETES} คน`); return; }
  const base = (editingId && store.get(editingId)) || newProfile();
  const p = readForm(base);
  p.active = true;
  store.upsert(p);
  dlgP.close();
  renderBoard();
});

$('#pfDelete').addEventListener('click', () => {
  const p = store.get(editingId);
  if (!p || !confirm(`ลบโปรไฟล์ "${p.name}" ถาวร?`)) return;
  disconnect(p);
  rts.delete(p.id);
  store.remove(p.id);
  dlgP.close();
  renderBoard();
});

// วัด RHR: นั่งนิ่ง 60 วินาที ใช้ค่าเฉลี่ย 30 วินาทีหลัง
$('#btnRhr').addEventListener('click', () => {
  const r = rts.get(editingId);
  if (!r) return;
  clearInterval(rhrTimer);
  const vals = [];
  let left = 60;
  const hint = $('#rhrHint');
  hint.textContent = `นั่งนิ่งๆ หายใจปกติ… ${left} วินาที`;
  rhrTimer = setInterval(() => {
    left -= 1;
    if (left < 30 && isFresh(r)) vals.push(r.hr);
    hint.textContent = `นั่งนิ่งๆ หายใจปกติ… ${left} วินาที`;
    if (left <= 0) {
      clearInterval(rhrTimer);
      rhrTimer = null;
      if (vals.length >= 10) {
        F.rhr.value = Math.round(vals.reduce((a, x) => a + x, 0) / vals.length);
        hint.textContent = 'วัดเสร็จแล้ว ✔ กดบันทึกเพื่อใช้ค่านี้';
        syncFormUi();
      } else hint.textContent = 'สัญญาณไม่พอ ลองใหม่อีกครั้ง';
    }
  }, 1000);
});

// ---------- settings ----------
const dlgS = $('#dlgSettings');
const sf = $('#stForm');
$('#btnSettings').addEventListener('click', () => {
  const s = store.settings;
  sf.voice.checked = s.voice;
  sf.autoMax.checked = s.autoMax;
  sf.fastMode.checked = s.fastMode;
  sf.debounceSec.value = s.debounceSec;
  sf.repeatSec.value = s.repeatSec;
  s.zonePcts.forEach((v, i) => (sf[`z${i + 1}`].value = v));
  dlgS.showModal();
});
$('#stCancel').addEventListener('click', () => dlgS.close());
sf.addEventListener('submit', (e) => {
  e.preventDefault();
  const z = [1, 2, 3, 4, 5].map((i) => +sf[`z${i}`].value);
  if (z.some((v, i) => i && v <= z[i - 1])) { toast('ขอบโซนต้องเรียงจากน้อยไปมาก'); return; }
  Object.assign(store.settings, {
    voice: sf.voice.checked,
    autoMax: sf.autoMax.checked,
    fastMode: sf.fastMode.checked,
    debounceSec: Math.max(1, +sf.debounceSec.value || 3),
    repeatSec: Math.max(3, +sf.repeatSec.value || 10),
    zonePcts: z,
  });
  store.save();
  for (const r of rts.values()) if (r.device) r.device.fastMode = store.settings.fastMode;
  dlgS.close();
  tick();
});

// ---------- detail ----------
let detailId = null;
const dlgD = $('#dlgDetail');
function drawDetail() {
  const p = store.get(detailId);
  if (!p) return;
  const r = rt(p.id);
  const b = boundsOf(p);
  const hist = r.hist.length ? r.hist : r.live.map((v, i) => [i, v]).filter((x) => x[1] != null);
  drawBig($('#dtChart'), hist, b);
  const s = r.stats;
  const tot = s.zoneSec.reduce((a, x) => a + x, 0);
  const colors = zoneColors();
  $('#dtInfo').innerHTML = `
    <div class="meta">
      <span class="tag">${zoneMethod(p) === 'karvonen' ? 'Karvonen' : '%MaxHR'}</span>
      <span>MaxHR <b>${maxHr(p)}</b></span>
      <span>avg <b>${s.count ? Math.round(s.sum / s.count) : '--'}</b></span>
      <span>max <b>${s.max || '--'}</b></span>
      <span>kcal <b>${Math.round(s.kcal)}</b></span>
    </div>
    <table class="ztable">${[1, 2, 3, 4, 5]
      .map((z) => `<tr><td><span class="chip" style="background:${colors[z]}"></span>Z${z}</td><td>${b[z - 1]}–${z === 5 ? b[5] : b[z] - 1} bpm</td><td>${fmtTime(s.zoneSec[z - 1] * 1000)}</td><td>${tot ? Math.round((s.zoneSec[z - 1] / tot) * 100) : 0}%</td></tr>`)
      .join('')}</table>`;
}
function openDetail(id) {
  detailId = id;
  $('#dtName').textContent = store.get(id).name;
  dlgD.showModal();
  requestAnimationFrame(drawDetail);
}
$('#dtClose').addEventListener('click', () => dlgD.close());
dlgD.addEventListener('close', () => (detailId = null));
$('#smClose').addEventListener('click', () => $('#dlgSummary').close());

// ---------- events ----------
board.addEventListener('click', (e) => {
  const card = e.target.closest('.card');
  if (!card) return;
  const p = store.get(card.dataset.id);
  if (!p) return;
  if (e.target.closest('.act-connect')) return connect(p);
  if (e.target.closest('.act-edit')) return openProfile(p.id);
  if (e.target.closest('.act-mute')) { p.muted = !p.muted; store.upsert(p); return updateCard(p); }
  if (e.target.closest('.act-remove')) {
    disconnect(p);
    p.active = false;
    store.upsert(p);
    return renderBoard();
  }
  if (card.dataset.state !== 'idle') openDetail(p.id);
});

$('#btnStart').addEventListener('click', toggleSession);
$('#btnEnd').addEventListener('click', endSession);
$('#btnAdd').addEventListener('click', () => {
  if (store.active.length >= MAX_ATHLETES) return toast(`แสดงได้สูงสุด ${MAX_ATHLETES} คน`);
  openProfile();
});
$('#btnAddFirst').addEventListener('click', () => openProfile());
$('#btnMute').addEventListener('click', () => {
  store.settings.muted = !store.settings.muted;
  store.save();
  renderMute();
});
function renderMute() { $('#btnMute').textContent = store.settings.muted ? '🔇' : '🔊'; }
$('#btnFull').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
});
document.addEventListener('pointerdown', () => player.unlock(), { once: true });
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !document.querySelector('dialog[open]') && !/INPUT|SELECT|BUTTON/.test(e.target.tagName)) {
    e.preventDefault();
    toggleSession();
  }
});

// ---------- init ----------
$('#ver').textContent = `v${APP_VERSION}`;
$('#stVer').textContent = `เวอร์ชัน ${APP_VERSION} (${APP_DATE})`;
if (SIM && !store.profiles.length) {
  for (const d of DEMO_PROFILES) store.upsert({ ...newProfile(), ...d });
  store.profiles[0].alert = { mode: 'hold', touchZones: [4, 5], holdMin: 2, holdMax: 3 };
  store.profiles[3].alert = { mode: 'touch', touchZones: [5], holdMin: 2, holdMax: 3 };
  store.save();
}
if (!SIM) {
  const sup = bluetoothSupport();
  if (!sup.ok) showSupportBanner(sup);
}
renderMute();
renderBoard();
if (SIM) store.active.forEach((p) => connect(p));
renderTimer();
setInterval(tick, 1000);

// สำหรับทดสอบอัตโนมัติ
window.__zb = {
  version: APP_VERSION,
  store,
  session,
  alertLog,
  maxLog,
  rt: (i) => rt(store.active[i].id),
  setHr: (i, hr) => rt(store.active[i].id).device?.emit?.(hr),
  tick,
};
