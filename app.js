/* HLL Weather Obs — offline aviation weather log. No dependencies. */
'use strict';
const APP_VERSION = '1.2.0';
const STORE_KEY = 'hll-wx-obs-v1';
const SET_KEY = 'hll-wx-settings-v1';
const DRAFT_KEY = 'hll-wx-draft-v1';

/* ---------- storage ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { toast('Could not save — storage full or blocked'); return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const DEFAULTS = {
  camp: 'Thwaites Glacier Camp', period: 'January 2027', lat: 'S75 40', lon: 'W106 00',
  elev: '', elevUnit: 'ft', declMode: 'auto', decl: '51', initials: '', interval: '1', anchor: '0000'
};
let settings = Object.assign({}, DEFAULTS, store.get(SET_KEY, {}));
if (!Array.isArray(settings.landmarks)) settings.landmarks = [];
delete settings.position;
let obs = store.get(STORE_KEY, []);
const saveObs = () => store.set(STORE_KEY, obs);
const saveSettings = () => store.set(SET_KEY, settings);
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const pad = (n, w = 2) => String(n).padStart(w, '0');
const num = v => { if (v === '' || v == null) return null; const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const utcDate = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const utcHHMM = d => pad(d.getUTCHours()) + pad(d.getUTCMinutes());
/* times are stored as HHMM digits and shown as HH:MM (24 h) */
const fmtT = t => /^\d{4}$/.test(t || '') ? t.slice(0, 2) + ':' + t.slice(2) : (t || '');
const digits = v => String(v || '').replace(/\D/g, '').slice(0, 4);
const obMs = o => { const [y, m, d] = o.date.split('-').map(Number); return Date.UTC(y, m - 1, d, +o.time.slice(0, 2), +o.time.slice(2)); };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const sortObs = () => obs.sort((a, b) => obMs(a) - obMs(b));
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 2600); }

/* ---------- domain ---------- */
const AMOUNTS = [
  ['1', '1/8 few'], ['2', '2/8 few'], ['3', '3/8 sct'], ['4', '4/8 sct'],
  ['5', '5/8 bkn'], ['6', '6/8 bkn'], ['7', '7/8 bkn'], ['8', '8/8 ovc'], ['vv', 'VV']
];
const TYPES = [
  ['St', 'St', 'low'], ['Sc', 'Sc', 'low'], ['Cu', 'Cu', 'low'],
  ['Ac', 'Ac', 'mid'], ['Ac len', 'Ac len', 'mid'], ['As', 'As', 'mid'], ['Ns', 'Ns', 'mid'],
  ['Ci', 'Ci', 'high'], ['Cc', 'Cc', 'high'], ['Cs', 'Cs', 'high']
];
const LEVEL_RANGE = { low: [0, 6000], mid: [6000, 16000], high: [16000, 26000] };
const typeLevel = t => (TYPES.find(x => x[0] === t) || [])[2];

/* coordinates: accepts -75.6667, S75 40, 75°40'S, S 75 40 30, 75 40.5 S */
function parseCoord(txt, isLat) {
  if (txt == null) return null;
  let t = String(txt).trim().toUpperCase(); if (!t) return null;
  const hem = (t.match(/[NSEW]/) || [])[0];
  if (hem && (isLat ? /[EW]/ : /[NS]/).test(hem)) return null;
  const neg = /^\s*-/.test(t) || hem === 'S' || hem === 'W';
  const parts = t.replace(/[NSEW°'"′″:,-]/g, ' ').trim().split(/\s+/).filter(Boolean).map(Number);
  if (!parts.length || parts.length > 3 || parts.some(n => !Number.isFinite(n) || n < 0)) return null;
  const [d, m = 0, sec = 0] = parts;
  if (m >= 60 || sec >= 60 || (parts.length > 1 && !Number.isInteger(d))) return null;
  const v = d + m / 60 + sec / 3600;
  if (v > (isLat ? 90 : 180)) return null;
  return neg ? -v : v;
}
function fmtCoord(v, isLat) {
  if (v == null) return '';
  const h = isLat ? (v < 0 ? 'S' : 'N') : (v < 0 ? 'W' : 'E');
  const a = Math.abs(v), d = Math.floor(a), m = (a - d) * 60;
  return `${h}${d}°${m.toFixed(2).padStart(5, '0')}′ (${v.toFixed(4)})`;
}
const latNum = () => parseCoord(settings.lat, true), lonNum = () => parseCoord(settings.lon, false);
function decimalYear(ms) { const d = new Date(ms); const y = d.getUTCFullYear(); const a = Date.UTC(y, 0, 1), b = Date.UTC(y + 1, 0, 1); return y + (ms - a) / (b - a); }
/* WMM2025 field at camp for a given time; null if no position / model */
function wmmAt(ms) {
  const la = latNum(), lo = lonNum();
  if (la == null || lo == null || !window.WMM) return null;
  const altKm = Math.max(0, (elevMetres() || 0) / 1000);
  const yr = decimalYear(ms);
  const f = window.WMM.magneticField(la, lo, altKm, yr);
  return { decl: f.declination, h: f.h, yr, outOfRange: yr < window.WMM.MODEL_EPOCH || yr >= window.WMM.MODEL_VALID_UNTIL };
}
/* declination (deg E positive) in use for an observation time */
function declFor(ms) {
  if (settings.declMode === 'auto') { const w = wmmAt(ms ?? Date.now()); return w ? Math.round(w.decl * 10) / 10 : null; }
  return num(settings.decl);
}
function trueDir(mag, decl) {
  if (mag == null || decl == null) return null;
  let t = Math.round(mag + decl) % 360; if (t <= 0) t += 360; return t;
}
const signed = d => (d >= 0 ? '+' : '−') + Math.abs(d).toFixed(1);
function elevMetres() {
  const e = num(settings.elev); if (e == null) return null;
  return settings.elevUnit === 'm' ? e : e * 0.3048;
}
/* QNH from station pressure (QFE) via ISA: QNH = QFE*(1 + p0^n*L*h/(T0*QFE^n))^(1/n) */
function calcQNH(qfe) {
  const h = elevMetres(); if (qfe == null || h == null) return null;
  const n = 0.190263, p0 = 1013.25, L = 0.0065, T0 = 288.15;
  return qfe * Math.pow(1 + (Math.pow(p0, n) * L * h) / (T0 * Math.pow(qfe, n)), 1 / n);
}
function fmtLayer(l) {
  if (l.amt === 'skc') return 'SKC';
  if (l.amt === 'vv') return `VV ${l.base ?? ''}`.trim();
  return [`${l.amt}/8`, l.type, l.base].filter(x => x !== '' && x != null).join(' ');
}
function fmtCloud(o) { return (o.clouds || []).map(fmtLayer).join(', '); }
function ceiling(o) {
  const c = (o.clouds || []).filter(l => (l.amt === 'vv' || Number(l.amt) >= 5) && l.base != null && l.base !== '');
  return c.length ? Math.min(...c.map(l => Number(l.base))) : null;
}
function fmtVis(o) {
  if (o.visMode === 'gt10') return '>10';
  if (o.visVal == null) return '';
  return o.visMode === 'm' ? `${o.visVal} m` : String(o.visVal);
}
function visMetres(o) {
  if (o.visMode === 'gt10') return '>10000';
  if (o.visVal == null) return '';
  return String(Math.round(o.visMode === 'm' ? o.visVal : o.visVal * 1000));
}
function fmtDir(o) { return o.windMode === 'calm' ? 'CALM' : o.windMode === 'var' ? 'VAR' : (o.windDir == null ? '' : pad(o.windDir, 3)); }
/* present weather: [{int:'light'|''|'heavy', code}] — older records stored plain code strings */
const WX = [
  ['Precipitation', [['sn', 'snow'], ['ra', 'rain'], ['dz', 'drizzle'], ['rasn', 'rain and snow'], ['fzra', 'freezing rain'], ['fzdz', 'freezing drizzle'], ['sg', 'snow grains'], ['pl', 'ice pellets'], ['gs', 'snow pellets / small hail']]],
  ['Showers', [['shsn', 'snow showers'], ['shra', 'rain showers']]],
  ['Obscuration & other', [['drsn', 'drifting snow (below eye level)'], ['blsn', 'blowing snow (reduces vis)'], ['ic', 'ice crystals'], ['mist', 'mist (vis 1–5 km)'], ['fog', 'fog (vis < 1 km)'], ['fzfg', 'freezing fog']]]
];
const WX_INTENSITY = new Set(['sn', 'ra', 'dz', 'rasn', 'fzra', 'fzdz', 'sg', 'pl', 'gs', 'shsn', 'shra']);
const wxItems = o => (o.wx || []).map(w => typeof w === 'string' ? { int: '', code: w } : w).filter(w => w && w.code);
const fmtWxItem = w => (w.int && WX_INTENSITY.has(w.code) ? w.int + ' ' : '') + w.code;
function fmtWx(o) { return [...wxItems(o).map(fmtWxItem), o.wxText].filter(Boolean).join(', '); }
const hasWx = (o, code) => wxItems(o).some(w => w.code === code);

/* tendency: compare with the ob closest to 1 h earlier (30–90 min window) */
function findHourAgo(date, time, excludeId) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{4}$/.test(time)) return null;
  const t = obMs({ date, time }); let best = null, bestD = Infinity;
  for (const o of obs) {
    if (o.id === excludeId || o.stnP == null) continue;
    const dt = t - obMs(o);
    if (dt >= 30 * 60e3 && dt <= 90 * 60e3) { const d = Math.abs(dt - 60 * 60e3); if (d < bestD) { bestD = d; best = o; } }
  }
  return best;
}
function tendFrom(prev, now) { const d = now - prev; return d >= 0.5 ? 'rising' : d <= -0.5 ? 'falling' : 'steady'; }

/* ---------- navigation ---------- */
function show(view) {
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
  $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.view === view));
  if (view === 'log') renderLog();
  if (view === 'export') renderExport();
  if (view === 'settings') renderSettings();
  if (view === 'guide') renderGuide();
  window.scrollTo(0, 0);
}
$$('.tabs button').forEach(b => b.addEventListener('click', () => show(b.dataset.view)));

/* ---------- header / clock ---------- */
function renderHeader() { $('#hdrCamp').textContent = [settings.camp, settings.period].filter(Boolean).join(' · '); }
function tick() { $('#utcClock').textContent = fmtT(utcHHMM(new Date())) + 'Z'; updateSchedule(); updateObWindow(); }

/* ---------- segmented controls & chips ---------- */
function segVal(name) { const b = $(`.seg[data-name="${name}"] button.on`); return b ? b.dataset.v : ''; }
function setSeg(name, v) { $$(`.seg[data-name="${name}"] button`).forEach(b => b.classList.toggle('on', b.dataset.v === v)); }
$$('.seg').forEach(seg => seg.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const name = seg.dataset.name;
  const toggleable = ['tend', 'contr', 'horiz'].includes(name);
  const was = b.classList.contains('on');
  seg.querySelectorAll('button').forEach(x => x.classList.remove('on'));
  if (!(toggleable && was)) b.classList.add('on');
  if (name === 'tend') tendManual = true;
  if (name === 'declMode') { settings.declMode = segVal('declMode') || 'auto'; setSeg('declMode', settings.declMode); saveSettings(); renderLocation(); onFormChange(true); return; }
  onFormChange();
}));
function wxRowHTML(w = {}) {
  const opts = WX.map(([g, list]) => `<optgroup label="${g}">` + list.map(([c, t]) => `<option value="${c}"${w.code === c ? ' selected' : ''}>${c} — ${t}</option>`).join('') + '</optgroup>').join('');
  const ints = [['', 'moderate'], ['light', 'light'], ['heavy', 'heavy']].map(([v, t]) => `<option value="${v}"${(w.int || '') === v ? ' selected' : ''}>${t}</option>`).join('');
  return `<div class="wx-row"><label class="f">Intensity<select data-k="int">${ints}</select></label>
    <label class="f">Weather<select data-k="code"><option value="">—</option>${opts}</select></label>
    <button type="button" class="icon-btn" data-del aria-label="Remove">×</button></div>`;
}
function addWxRow(w) {
  const rows = $('#wxRows');
  if (rows.dataset.nil) { delete rows.dataset.nil; rows.innerHTML = ''; }
  if (rows.children.length >= 3) { toast('Max 3 — use Other / detail for more'); return; }
  rows.insertAdjacentHTML('beforeend', wxRowHTML(w)); syncWxRows();
}
function setNilWx() { const r = $('#wxRows'); r.innerHTML = '<div class="hint" style="font-size:16px;color:var(--snow);padding:2px 0 10px">nil — no weather at ob time</div>'; r.dataset.nil = '1'; }
function readWx() {
  if ($('#wxRows').dataset.nil) return [{ int: '', code: 'nil' }];
  return $$('#wxRows .wx-row').map(r => ({ int: r.querySelector('[data-k=int]').value, code: r.querySelector('[data-k=code]').value })).filter(w => w.code);
}
function syncWxRows() { $$('#wxRows .wx-row').forEach(r => { const sel = r.querySelector('[data-k=int]'); const c = r.querySelector('[data-k=code]').value; sel.disabled = !!c && !WX_INTENSITY.has(c); if (sel.disabled) sel.value = ''; }); }
$('#addWx').addEventListener('click', () => { addWxRow(); onFormChange(); });
$('#nilWx').addEventListener('click', () => { setNilWx(); onFormChange(); });
$('#wxRows').addEventListener('click', e => { if (e.target.closest('[data-del]')) { e.target.closest('.wx-row').remove(); onFormChange(); } });
$('#wxRows').addEventListener('change', () => { syncWxRows(); onFormChange(); });
$('#rmkChips').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const ta = $('textarea[name=remarks]'); const t = b.dataset.t;
  ta.value = (ta.value.trim() ? ta.value.trim() + ' ' : '') + t;
  ta.focus(); const i = ta.value.indexOf('___'); if (i >= 0) ta.setSelectionRange(i, i + 3);
  onFormChange();
});

/* ---------- cloud rows ---------- */
function cloudRowHTML(l = {}) {
  const amt = AMOUNTS.map(([v, t]) => `<option value="${v}"${String(l.amt) === v ? ' selected' : ''}>${t}</option>`).join('');
  const typ = TYPES.map(([v, t]) => `<option value="${v}"${l.type === v ? ' selected' : ''}>${t}</option>`).join('');
  return `<div class="cloud-row">
    <label class="f">Amount<select data-k="amt"><option value="">—</option>${amt}</select></label>
    <label class="f">Type<select data-k="type"><option value="">—</option>${typ}</select></label>
    <label class="f">Base ft<input type="text" data-k="base" inputmode="numeric" maxlength="5" value="${esc(l.base ?? '')}"></label>
    <button type="button" class="icon-btn" data-del aria-label="Remove layer">×</button>
    <div class="lvl hint"></div></div>`;
}
function addCloudRow(l) {
  const rows = $('#cloudRows');
  if (rows.children.length >= 3) { toast('Max 3 layers — keep the most significant'); return; }
  rows.insertAdjacentHTML('beforeend', cloudRowHTML(l));
}
$('#addCloud').addEventListener('click', () => { if ($('#cloudRows').dataset.skc) { delete $('#cloudRows').dataset.skc; $('#cloudRows').innerHTML = ''; } addCloudRow(); onFormChange(); });
$('#skcBtn').addEventListener('click', () => { $('#cloudRows').innerHTML = '<div class="hint" style="font-size:16px;color:var(--snow);padding:4px 0 10px">SKC — sky clear (0/8)</div>'; $('#cloudRows').dataset.skc = '1'; onFormChange(); });
$('#cloudRows').addEventListener('click', e => { if (e.target.closest('[data-del]')) { e.target.closest('.cloud-row').remove(); onFormChange(); } });
$('#cloudRows').addEventListener('change', () => onFormChange());
function readClouds() {
  if ($('#cloudRows').dataset.skc) return [{ amt: 'skc' }];
  return $$('#cloudRows .cloud-row').map(r => {
    const g = k => r.querySelector(`[data-k="${k}"]`).value.trim();
    return { amt: g('amt'), type: g('type'), base: g('base') === '' ? null : num(g('base')) };
  }).filter(l => l.amt || l.type || l.base != null);
}
function renderCloudHints() {
  $$('#cloudRows .cloud-row').forEach(r => {
    const type = r.querySelector('[data-k=type]').value, base = num(r.querySelector('[data-k=base]').value);
    const lv = typeLevel(type), out = r.querySelector('.lvl');
    if (!lv) { out.textContent = ''; out.classList.remove('warn'); return; }
    const [lo, hi] = LEVEL_RANGE[lv];
    const off = base != null && (base < lo || base > hi);
    out.textContent = `${lv.toUpperCase()} cloud: ${lo.toLocaleString()}–${hi.toLocaleString()} ft${off ? ' — base is outside this range, check type/height' : ''}`;
    out.classList.toggle('warn', off);
  });
  const c = ceiling({ clouds: readClouds() });
  $('#ceilHint').textContent = c != null ? `Ceiling ${c.toLocaleString()} ft (lowest BKN/OVC/VV)` : '';
}

/* ---------- temp sign ---------- */
let tempNeg = true;
function setTempSign(neg) { tempNeg = neg; const b = $('#tempSign'); b.textContent = neg ? '−' : '+'; b.classList.toggle('plus', !neg); }
$('#tempSign').addEventListener('click', () => { setTempSign(!tempNeg); onFormChange(); });

/* ---------- form state ---------- */
const F = $('#obForm');
let editingId = null, tendManual = false;
const fv = n => F.elements[n].value.trim();

function readForm() {
  const windMode = segVal('windMode') || 'dir';
  const tAbs = num(fv('temp'));
  const o = {
    date: fv('date'), time: digits(fv('time')),
    windMode, windDir: windMode === 'dir' ? num(fv('windDir')) : null,
    windSpd: windMode === 'calm' ? 0 : num(fv('windSpd')),
    windGust: windMode === 'calm' ? null : num(fv('windGust')),
    visMode: segVal('visMode') || 'gt10', visVal: segVal('visMode') === 'gt10' ? null : num(fv('visVal')),
    wx: readWx(), wxText: fv('wxText'),
    clouds: readClouds(),
    temp: tAbs == null ? null : (tempNeg ? -Math.abs(tAbs) : Math.abs(tAbs)),
    stnP: num(fv('stnP')), tend: segVal('tend'), contr: segVal('contr'), horiz: segVal('horiz'),
    remarks: F.elements.remarks.value.trim(), initials: fv('initials').toUpperCase()
  };
  if (o.temp === 0) o.temp = 0; // no -0
  return o;
}
function fillForm(o) {
  F.reset(); $('#cloudRows').innerHTML = ''; delete $('#cloudRows').dataset.skc;
  F.elements.date.value = o.date || ''; F.elements.time.value = fmtT(o.time);
  setSeg('windMode', o.windMode || 'dir');
  F.elements.windDir.value = o.windDir != null ? pad(o.windDir, 3) : '';
  F.elements.windSpd.value = o.windMode === 'calm' ? '' : (o.windSpd ?? '');
  F.elements.windGust.value = o.windGust ?? '';
  setSeg('visMode', o.visMode || 'gt10'); F.elements.visVal.value = o.visVal ?? '';
  $('#wxRows').innerHTML = ''; delete $('#wxRows').dataset.nil;
  const wi = wxItems(o);
  if (wi.length === 1 && wi[0].code === 'nil') setNilWx(); else wi.forEach(w => addWxRow(w));
  F.elements.wxText.value = o.wxText || '';
  if ((o.clouds || []).length === 1 && o.clouds[0].amt === 'skc') $('#skcBtn').click();
  else (o.clouds || []).forEach(l => addCloudRow(l));
  setTempSign(o.temp == null ? true : o.temp < 0);
  F.elements.temp.value = o.temp == null ? '' : Math.abs(o.temp);
  F.elements.stnP.value = o.stnP ?? '';
  setSeg('tend', o.tend || ''); setSeg('contr', o.contr || ''); setSeg('horiz', o.horiz || '');
  F.elements.remarks.value = o.remarks || ''; F.elements.initials.value = o.initials || '';
}
function newOb(keepDraft = true) {
  editingId = null; tendManual = false;
  const draft = keepDraft ? store.get(DRAFT_KEY, null) : null;
  if (draft) { fillForm(draft.o); tendManual = !!draft.tendManual; toast('Unsaved draft restored'); }
  else {
    const now = new Date();
    fillForm({ date: utcDate(now), time: utcHHMM(now), initials: settings.initials, windMode: 'dir', visMode: 'gt10' });
  }
  $('#obTitle').textContent = 'New observation';
  $('#cancelEdit').hidden = !draft; $('#cancelEdit').textContent = 'Clear'; $('#deleteOb').hidden = true;
  $('#saveOb').textContent = 'Save observation';
  onFormChange(true);
}
function editOb(id) {
  const o = obs.find(x => x.id === id); if (!o) return;
  editingId = id; tendManual = true; fillForm(o);
  $('#obTitle').textContent = `Edit ${o.date} ${fmtT(o.time)}Z`;
  $('#cancelEdit').hidden = false; $('#cancelEdit').textContent = 'Cancel'; $('#deleteOb').hidden = false;
  $('#saveOb').textContent = 'Save changes';
  show('ob'); onFormChange(true);
}
$('#nowBtn').addEventListener('click', () => { const n = new Date(); F.elements.date.value = utcDate(n); F.elements.time.value = fmtT(utcHHMM(n)); onFormChange(); });
$('#cancelEdit').addEventListener('click', () => { store.del(DRAFT_KEY); newOb(false); if (editingId === null) show('ob'); });
$('#deleteOb').addEventListener('click', () => {
  if (!editingId) return;
  if (!confirm('Delete this observation?')) return;
  obs = obs.filter(o => o.id !== editingId); saveObs(); toast('Deleted'); newOb(false); show('log');
});
/* type 1500 → 15:00 (numeric keypads have no colon) */
function autoColon(el) {
  const d = digits(el.value);
  const v = d.length > 2 ? d.slice(0, 2) + ':' + d.slice(2) : d;
  if (el.value !== v) el.value = v;
}
F.addEventListener('input', e => { if (e.target.name === 'time') autoColon(e.target); onFormChange(); });

/* live hints + validation + draft autosave */
function validate(o) {
  const errs = [], warns = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.date)) errs.push('Date is required.');
  if (!/^([01]\d|2[0-3])[0-5]\d$/.test(o.time)) errs.push('Time must be 24 h UTC, 00:00–23:59.');
  if (!o.initials) errs.push('Initials are required.');
  if (o.windMode === 'dir' && o.windDir != null && (o.windDir < 1 || o.windDir > 360)) errs.push('Wind direction must be 001–360.');
  if (o.windMode === 'dir' && o.windDir == null) warns.push('No wind direction.');
  if (o.windMode !== 'calm' && o.windSpd == null) warns.push('No wind speed.');
  if (o.windGust != null && o.windSpd != null && o.windGust <= o.windSpd) warns.push('Gust is not higher than mean speed.');
  if (o.visMode !== 'gt10' && o.visVal == null) warns.push('No visibility value.');
  if (o.visMode === 'm' && o.visVal >= 1000) warns.push('Visibility ≥ 1000 m — use km.');
  if (o.visMode === 'km' && o.visVal != null && o.visVal < 1) warns.push('Visibility under 1 km — use metres.');
  const bases = o.clouds.filter(l => l.amt !== 'skc').map(l => l.base);
  if (bases.some((b, i) => i && b != null && bases[i - 1] != null && b < bases[i - 1])) warns.push('Cloud layers should be lowest first.');
  if (o.clouds.some(l => l.amt && l.amt !== 'skc' && l.amt !== 'vv' && !l.type)) warns.push('Cloud layer missing type.');
  if (o.clouds.some(l => l.amt && l.amt !== 'skc' && l.base == null)) warns.push('Cloud layer missing base height.');
  if (o.temp != null && !Number.isInteger(o.temp)) warns.push('Temperature should be whole degrees.');
  if (o.temp != null && (o.temp < -70 || o.temp > 25)) warns.push('Temperature looks unusual — check the sign.');
  if (o.stnP != null && (o.stnP < 500 || o.stnP > 1060)) warns.push('Station pressure looks out of range (mb).');
  if (hasWx(o, 'fog') && o.visMode !== 'm') warns.push('Fog means visibility under 1 km.');
  if (hasWx(o, 'mist') && o.visMode === 'm') warns.push('Mist is 1–5 km; under 1 km is fog.');
  if (hasWx(o, 'blsn') && o.visMode === 'gt10') warns.push('Blowing snow reduces visibility — check vis.');
  const codes = wxItems(o).map(w => w.code); if (new Set(codes).size !== codes.length) warns.push('Same weather type entered twice.');
  if (/___/.test(o.remarks)) warns.push('Remarks still contain a ___ blank.');
  const dup = obs.find(x => x.id !== editingId && x.date === o.date && x.time === o.time);
  if (dup) warns.push(`An ob already exists for ${o.date} ${fmtT(o.time)}Z.`);
  return { errs, warns };
}
let lastValidation = null;
function onFormChange(silent) {
  const o = readForm();
  // wind mode visibility
  $('#dirWrap').style.display = o.windMode === 'dir' ? '' : 'none';
  $('#spdWrap').style.display = o.windMode === 'calm' ? 'none' : '';
  $('#gstWrap').style.display = o.windMode === 'calm' ? 'none' : '';
  const obT = /^\d{4}-\d{2}-\d{2}$/.test(o.date) && /^\d{4}$/.test(o.time) ? obMs(o) : Date.now();
  const dec = declFor(obT), td = trueDir(o.windDir, dec);
  $('#trueDir').textContent = o.windDir != null && td != null ? `${pad(td, 3)}°T (decl ${signed(dec)})` : dec == null ? 'from, magnetic · set declination for °T' : 'from, magnetic';
  // vis
  $('#visWrap').hidden = o.visMode === 'gt10';
  $('#visUnit').textContent = o.visMode === 'm' ? 'm' : 'km';
  $('#visHint').textContent = o.visMode === 'm' ? 'under 1 km: give metres' : 'be conservative';
  const lt = landmarkText(); $('#visRefs').textContent = lt ? 'Reference points: ' + lt : 'Tip: add visibility reference points in Settings.';
  // temp
  $('#tempHint').textContent = o.temp != null ? `${o.temp} °C = ${Math.round(o.temp * 9 / 5 + 32)} °F` : 'whole degrees';
  // qnh
  const q = calcQNH(o.stnP);
  $('#qnhHint').textContent = o.stnP == null ? 'raw station pressure' : q != null ? `QNH ${q.toFixed(1)} hPa` : 'set skiway elevation for QNH';
  // tendency
  const prev = findHourAgo(o.date, o.time, editingId);
  if (prev && o.stnP != null) {
    const auto = tendFrom(prev.stnP, o.stnP);
    if (!tendManual) setSeg('tend', auto);
    $('#tendHint').textContent = `${fmtT(prev.time)}Z was ${prev.stnP} → ${auto}`;
  } else $('#tendHint').textContent = prev ? `${fmtT(prev.time)}Z was ${prev.stnP}` : 'no ob ~1 h earlier — set by hand';
  renderCloudHints();
  // validation display (only after first save attempt or when editing)
  if (lastValidation) showMsgs(validate(readForm()));
  // draft
  if (!silent && editingId === null) { store.set(DRAFT_KEY, { o: readForm(), tendManual }); $('#cancelEdit').hidden = false; $('#cancelEdit').textContent = 'Clear'; }
}
function showMsgs(v) {
  lastValidation = v;
  const m = $('#obMsgs');
  if (!v.errs.length && !v.warns.length) { m.innerHTML = ''; return; }
  m.className = 'msgs' + (v.errs.length ? ' err' : '');
  m.innerHTML = `<ul>${[...v.errs, ...v.warns].map(x => `<li>${esc(x)}</li>`).join('')}</ul>${!v.errs.length ? 'Tap save again to keep it anyway.' : ''}`;
}
let warnAck = '';
F.addEventListener('submit', e => {
  e.preventDefault();
  const o = readForm(); const v = validate(o); showMsgs(v);
  if (v.errs.length) { $('#obMsgs').scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
  const sig = v.warns.join('|');
  if (v.warns.length && warnAck !== sig) { warnAck = sig; $('#obMsgs').scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
  warnAck = '';
  const q = calcQNH(o.stnP);
  const rec = Object.assign(o, {
    qnh: q == null ? null : Math.round(q * 10) / 10,
    decl: declFor(obMs(o)), declSource: settings.declMode === 'auto' ? 'WMM2025' : 'manual',
    camp: settings.camp, elevM: elevMetres(), lat: latNum(), lon: lonNum()
  });
  Object.assign(rec, {
    windDirTrue: o.windMode === 'dir' ? trueDir(o.windDir, rec.decl) : null
  });
  if (editingId) {
    const i = obs.findIndex(x => x.id === editingId);
    obs[i] = Object.assign({}, obs[i], rec, { updatedAt: new Date().toISOString() });
    toast('Changes saved');
  } else {
    rec.id = uid(); rec.createdAt = new Date().toISOString(); obs.push(rec);
    toast(`Ob ${fmtT(rec.time)}Z saved`);
  }
  if (o.initials && !settings.initials) { settings.initials = o.initials; saveSettings(); }
  sortObs(); saveObs(); store.del(DRAFT_KEY); lastValidation = null; $('#obMsgs').innerHTML = '';
  const wasEdit = !!editingId; newOb(false); stopObWindow(); updateSchedule(true);
  if (wasEdit) show('log');
});

/* ---------- 10-minute observation window ---------- */
let obWinEnd = null;
$('#obWindowBtn').addEventListener('click', () => {
  if (obWinEnd) { stopObWindow(); return; }
  obWinEnd = Date.now() + 10 * 60e3; $('#obWindowBtn').textContent = 'Stop timer'; updateObWindow();
});
function stopObWindow() { obWinEnd = null; $('#obWindow').hidden = true; $('#obWindowBtn').textContent = 'Start 10-min ob'; }
function updateObWindow() {
  if (!obWinEnd) return;
  const left = obWinEnd - Date.now(), el = $('#obWindow'); el.hidden = false;
  if (left <= 0) {
    el.innerHTML = `<span>Ob window done — enter mean wind &amp; peak gust</span><span class="big">0:00</span>`;
    if (!el.dataset.buzzed) { el.dataset.buzzed = '1'; navigator.vibrate && navigator.vibrate([300, 150, 300]); }
    return;
  }
  delete el.dataset.buzzed;
  const s = Math.ceil(left / 1000);
  el.innerHTML = `<span>Watching wind: average + highest gust</span><span class="big">${Math.floor(s / 60)}:${pad(s % 60)}</span>`;
}

/* ---------- ob schedule / reminders ---------- */
const GRACE = 15 * 60e3; // an ob up to 15 min early counts for a slot
function scheduleSlots(now) {
  const h = Number(settings.interval); if (!h) return null;
  const a = /^\d{4}$/.test(settings.anchor) ? settings.anchor : '0000';
  const step = h * 3600e3;
  const d = new Date(now);
  let base = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h === 1 ? 0 : +a.slice(0, 2), +a.slice(2));
  // current slot = latest slot <= now + GRACE
  let cur = base + Math.floor((now + GRACE - base) / step) * step;
  return { cur, next: cur + step, step };
}
function slotDone(slot, step) { return obs.some(o => { const t = obMs(o); return t >= slot - GRACE && t < slot + step - GRACE; }); }
const fmtDur = ms => { const m = Math.round(Math.abs(ms) / 60e3); return m >= 60 ? `${Math.floor(m / 60)} h ${pad(m % 60)} m` : `${m} min`; };
const slotLabel = ms => { const d = new Date(ms); return fmtT(utcHHMM(d)) + 'Z'; };
function updateSchedule() {
  const el = $('#schedStatus'); const now = Date.now(); const s = scheduleSlots(now);
  if (!s) { el.hidden = true; return; }
  el.hidden = false;
  const done = slotDone(s.cur, s.step);
  if (!done) {
    const late = now - s.cur;
    el.classList.add('due');
    el.innerHTML = late > 0 ? `<span>Ob due <b>${slotLabel(s.cur)}</b></span><span>${fmtDur(late)} overdue</span>` : `<span>Ob due <b>${slotLabel(s.cur)}</b></span><span>in ${fmtDur(late)}</span>`;
    notifyDue(s.cur);
  } else {
    el.classList.remove('due');
    el.innerHTML = `<span>Next ob <b>${slotLabel(s.next)}</b></span><span>in ${fmtDur(s.next - now)}</span>`;
  }
}
function notifyDue(slot) {
  const key = 'hll-wx-notified'; let last; try { last = Number(localStorage.getItem(key)); } catch (e) {}
  if (last === slot) return;
  try { localStorage.setItem(key, String(slot)); } catch (e) {}
  navigator.vibrate && navigator.vibrate([200, 100, 200]);
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const body = `${settings.camp || 'Camp'}: ${slotLabel(slot)} observation is due.`;
  if (navigator.serviceWorker && navigator.serviceWorker.ready) {
    navigator.serviceWorker.ready.then(r => r.showNotification('Weather ob due', { body, icon: 'icons/icon-192.png', badge: 'icons/favicon-64.png', tag: 'ob-due', renotify: true })).catch(() => {});
  } else { try { new Notification('Weather ob due', { body }); } catch (e) {} }
}
$('#notifBtn').addEventListener('click', async () => {
  if (!('Notification' in window)) { toast('Notifications not supported here'); return; }
  const p = await Notification.requestPermission(); renderNotifBtn();
  toast(p === 'granted' ? 'Notifications on' : 'Notifications blocked');
});
function renderNotifBtn() {
  const b = $('#notifBtn');
  if (!('Notification' in window)) { b.disabled = true; b.textContent = 'Notifications unavailable'; return; }
  b.disabled = Notification.permission === 'granted';
  b.textContent = Notification.permission === 'granted' ? 'Notifications on' : Notification.permission === 'denied' ? 'Notifications blocked (site settings)' : 'Enable notifications';
}


/* ---------- cheat sheet (TGC-2027-F09A) ---------- */
const COLS = {
  datetime: [
    ['Date', 'UTC date of the observation. Write it on every sheet.', 'The UTC date can differ from the local date around midnight.'],
    ['Time UTC', '24 h UTC time the observation was made, e.g. 15:00.', 'UTC, not local time. Monitor the weather between two observations; changing conditions are important.']],
  wind: [
    ['Wind Direc (M)', 'Degrees MAGNETIC the wind blows FROM, three digits, e.g. 170.', () => `Compass pointed to the magnetic pole = magnetic. For True, add the magnetic declination: True = Magnetic + declination. ${declSentence()}`],
    ['Wind Speed Knots', 'Average wind speed over the last 10 minutes, in knots.', '1 kt = 1 nautical mile per hour = 1.852 km/h. Calm = no wind over the last 10 minutes. VAR05kt = direction variable, 5 kt.'],
    ['Wind Gusts', 'Highest gust (peak) during the 10-minute observation.', 'Only gusts during the observation period. Stronger gusts earlier in the hour go in Remarks, e.g. “5 gusts of 40+ kt last hour”.']],
  vis: [
    ['Visib. KM', 'Poorest visibility from your observation point.', () => `Kilometres, or metres if under 1 km. Be conservative. Use reference points at known distances${landmarkText() ? ': ' + landmarkText() : ' (set them in Settings)'}.`]],
  wx: [
    ['Present Weather', 'The weather happening at the time of the observation.', 'Snow (sn). Drifting snow (drsn): below eye level, does not reduce visibility. Blowing snow (blsn): reduces visibility. Mist: visibility 1–5 km. Fog: visibility under 1 km. Ice crystals (ic): can occur with clear skies.']],
  cloud: [
    ['Cloud', 'Up to 3 layers, LOWEST first: amount (octas), type, base height in feet.', 'Amount 1/8 to 8/8. Base height is above the skiway (1 ft = 30.48 cm): use the reference map, otherwise estimate. More than 3 types: take the most significant. Fog or no distinct base: VV (vertical visibility).']],
  tp: [
    ['Temp deg C', 'Air temperature in whole degrees Celsius.', '°F to °C: (F − 32) / 1.8. °C to °F: C × 9/5 + 32.'],
    ['Station Pressure mb', 'Air pressure in mb (same as hPa).', '1 hPa is about 30 ft of height. The app logs raw station pressure and calculates QNH (pressure brought back to mean sea level, standard atmosphere) from the skiway elevation.'],
    ['Tend.', 'Pressure change over the last hour: rising, steady or falling.', 'Compare with last hour’s value, e.g. 995 then 996 = rising.']],
  surface: [
    ['Contr', 'Contrast: how well surface features can be told apart.', 'nil / poor / moderate / good. A direct result of cloudiness (thickness and amount).'],
    ['Horiz', 'How distinguishable the horizon is.', 'nil / poor / moderate / good.']],
  remarks: [
    ['Remarks', 'Anything important for a safe landing. Remarkable changes over the last hour.', 'Visibility detail (e.g. “vis 200 m in blsn”). Cloud notes: orographic stratus, lenticulars and the direction they are in, altostratus with halo. Sun disk visible or not.'],
    ['Initials', 'Your initials.', 'Observer who made the observation.']]
};
function declSentence() {
  const d = declFor(Date.now());
  const where = settings.camp || 'this camp';
  return d == null ? 'Set the camp position or a declination in Settings.' :
    `${where}: ${signed(d)}° (${settings.declMode === 'auto' ? 'WMM2025 from the camp position' : 'entered manually'}), so 170°M = ${pad(trueDir(170, d), 3)}°T. Training example: about +40° at Union Glacier, so 180°M = 220°T.`;
}
const val = v => typeof v === 'function' ? v() : v;
const colTable = rows => `<table class="gtab"><tbody>${rows.map(([c, w, n]) => `<tr><th>${esc(c)}</th><td><b>${esc(val(w))}</b><br>${esc(val(n))}</td></tr>`).join('')}</tbody></table>`;

/* inline "?" help on each ob-form card */
$$('fieldset[data-help]').forEach(fs => {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'help'; b.textContent = '?'; b.setAttribute('aria-label', 'Help');
  fs.querySelector('legend').appendChild(b);
  b.addEventListener('click', () => {
    let box = fs.querySelector('.helpbox');
    if (box) { box.remove(); b.classList.remove('on'); return; }
    box = document.createElement('div'); box.className = 'helpbox';
    const k = fs.dataset.help;
    box.innerHTML = colTable(COLS[k]) + (k === 'cloud' ? cloudTables() : '') + (k === 'wx' ? wxTable() : '');
    fs.querySelector('legend').after(box); b.classList.add('on');
  });
});
function cloudTables() {
  return `<table class="gtab three"><thead><tr><th colspan="3">Cloud amount (octas)</th></tr></thead><tbody>
    <tr><th>skc</th><td>0/8</td><td>Sky clear</td></tr><tr><th>few</th><td>1–2/8</td><td>Few</td></tr><tr><th>sct</th><td>3–4/8</td><td>Scattered</td></tr>
    <tr><th>bkn</th><td>5–7/8</td><td>Broken</td></tr><tr><th>ovc</th><td>8/8</td><td>Overcast</td></tr><tr><th>vv</th><td>–</td><td>Vertical visibility: no distinct cloud base (fog or lifting fog)</td></tr></tbody></table>
    <table class="gtab three"><thead><tr><th colspan="3">Cloud levels (height of the base)</th></tr></thead><tbody>
    <tr><th>LOW</th><td>surface – 6,000 ft</td><td>Stratus (St), Stratocumulus (Sc), Cumulus (Cu)</td></tr>
    <tr><th>MID</th><td>6,000 – 16,000 ft</td><td>Altocumulus (Ac), Altostratus (As), Nimbostratus (Ns)</td></tr>
    <tr><th>HIGH</th><td>16,000 – 26,000 ft</td><td>Cirrus (Ci), Cirrocumulus (Cc), Cirrostratus (Cs)</td></tr></tbody></table>
    <p class="hint">Altocumulus lenticularis (Ac len) is a lens-shaped mid-level cloud, often over mountains. Note lenticulars, orographic stratus (cap cloud) and altostratus with halo in Remarks.</p>`;
}
function wxTable() {
  return `<table class="gtab"><tbody>${WX.map(([g, list]) => `<tr><th colspan="2" class="grp">${g}</th></tr>` + list.map(([c, t]) => `<tr><th>${c}</th><td>${t}${WX_INTENSITY.has(c) ? ' · light / moderate / heavy' : ''}</td></tr>`).join('')).join('')}
    <tr><th>nil</th><td>no weather at ob time</td></tr></tbody></table>`;
}
function renderGuide() {
  const lm = (settings.landmarks || []).filter(l => l.name || l.dist);
  const sec = (title, body, open) => `<details class="card gsec"${open ? ' open' : ''}><summary>${title}</summary>${body}</details>`;
  $('#guideBody').innerHTML =
    sec('Observer tips', `<ul class="glist"><li>Choose a good observation point, with a clear view all round.</li><li>Be objective. No pressure from clients.</li><li>If not sure, ask advice.</li><li>Monitor the weather in between two observations; changing conditions are important.</li><li>Call base when conditions deteriorate significantly during a flight.</li><li>Observation = 10 minutes of watching: average wind and the highest gust are taken over that period. Use <b>Start 10-min ob</b> on the form.</li></ul>`, true) +
    sec('Column by column', Object.values(COLS).map(colTable).join('')) +
    sec('Present weather codes', wxTable()) +
    sec('Clouds', cloudTables() + `<img class="gimg" src="img/cloud-types.jpg" alt="Cloud type photos: cirrus, cirrostratus, cirrocumulus, altocumulus, altocumulus lenticularis, altostratus, stratus, stratocumulus, cumulus" loading="lazy"><p class="hint">Top row: cirrus, cirrostratus, cirrocumulus. Middle: altocumulus, altocumulus lenticularis, altostratus. Bottom: stratus, stratocumulus, cumulus.</p>`) +
    sec('Worked example (training, 1500 UTC)', `<table class="gtab"><tbody>
      <tr><th>Wind</th><td>170 (M), 25 kt, gust 35 kt</td></tr><tr><th>Visib.</th><td>more than 10 km</td></tr>
      <tr><th>Present weather</th><td>drifting snow (drsn)</td></tr><tr><th>Cloud</th><td>2/8 St 3000, 4/8 St 5000, 7/8 As 12000</td></tr>
      <tr><th>Temp</th><td>−10 °C</td></tr><tr><th>Pressure / Tend.</th><td>996 (was 995), rising</td></tr>
      <tr><th>Contr / Horiz</th><td>poor / good</td></tr><tr><th>Remarks</th><td>Sun disk visible. 5 gusts of 40+ kt last hour. Vis 200 m in blsn, none at ob time.</td></tr></tbody></table>
      <p class="hint">The training example also lists 1/8 Cu at 4000 ft; only 3 layers fit, so the most significant are kept.</p>`) +
    sec('Visibility reference points', lm.length ? `<table class="gtab"><tbody>${lm.map(l => `<tr><th>${esc(l.name)}</th><td>${esc(l.dist)}</td></tr>`).join('')}</tbody></table>` : `<p class="hint">None set. Add up to three landmarks with known distances in Settings.</p>`) +
    sec('Conversions', `<table class="gtab"><tbody>
      <tr><th>Wind</th><td>1 kt = 1.852 km/h = 0.514 m/s</td></tr><tr><th>Temp</th><td>°C = (°F − 32) / 1.8 · °F = °C × 9/5 + 32</td></tr>
      <tr><th>Height</th><td>1 ft = 30.48 cm · 1 m = 3.281 ft</td></tr><tr><th>Pressure</th><td>1 mb = 1 hPa ≈ 30 ft of height</td></tr>
      <tr><th>True wind</th><td>${esc(declSentence())}</td></tr></tbody></table>`) +
    sec('Skiway specs (from training)', `<ul class="glist"><li><b>Twin Otter:</b> 1,200 ft long, 40 ft wide. Surface average, no significant bumps.</li><li><b>Basler DC3:</b> 2,000 ft long, 75 ft wide. Surface smooth, bumps no more than 6 in high over no less than 6 ft.</li></ul>`);
}

/* ---------- log ---------- */
const FORM_COLS = ['Date', 'Time UTC', 'Wind Direc (M)', 'Wind Speed Knots', 'Wind Gusts', 'Visib. KM', 'Present Weather', 'Cloud', 'Temp deg C', 'Station Pressure mb', 'Tend.', 'Contr', 'Horiz', 'Remarks', 'Initials'];
function formRow(o) {
  return [o.date, fmtT(o.time), fmtDir(o), o.windSpd ?? '', o.windGust ?? '', fmtVis(o), fmtWx(o), fmtCloud(o), o.temp ?? '', o.stnP ?? '', o.tend || '', o.contr || '', o.horiz || '', o.remarks || '', o.initials || ''];
}
function months() { return [...new Set(obs.map(o => o.date.slice(0, 7)))].sort().reverse(); }
const monthName = ym => { const [y, m] = ym.split('-'); return new Date(Date.UTC(+y, +m - 1, 1)).toLocaleString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }); };
function renderLog() {
  const sel = $('#logMonth'); const ms = months(); const cur = sel.value;
  sel.innerHTML = `<option value="">All</option>` + ms.map(m => `<option value="${m}">${monthName(m)}</option>`).join('');
  sel.value = ms.includes(cur) ? cur : (ms[0] || '');
  const list = obs.filter(o => !sel.value || o.date.startsWith(sel.value)).slice().reverse();
  $('#logEmpty').hidden = list.length > 0; $('#logTable').hidden = !list.length;
  const head = `<thead><tr><th rowspan="2" class="first">Time</th><th colspan="3" class="grp">Wind</th><th rowspan="2">Visib.<br>km</th><th rowspan="2">Present<br>weather</th><th rowspan="2">Cloud</th><th rowspan="2">Temp<br>°C</th><th rowspan="2">Stn P<br>mb</th><th rowspan="2">QNH</th><th rowspan="2">Tend.</th><th rowspan="2">Contr</th><th rowspan="2">Horiz</th><th rowspan="2">Remarks</th><th rowspan="2">Init.</th></tr>
    <tr><th>Dir M</th><th>Kt</th><th>Gust</th></tr></thead>`;
  let body = '', day = '';
  for (const o of list) {
    if (o.date !== day) { day = o.date; body += `<tr class="day"><td class="first" colspan="15">${esc(day)}</td></tr>`; }
    const r = formRow(o);
    body += `<tr class="ob" data-id="${esc(o.id)}"><td class="first">${esc(r[1])}Z</td><td>${esc(r[2])}</td><td>${esc(r[3])}</td><td>${esc(r[4])}</td><td>${esc(r[5])}</td><td>${esc(r[6])}</td><td>${esc(r[7])}</td><td>${esc(r[8])}</td><td>${esc(r[9])}</td><td>${esc(o.qnh ?? '')}</td><td>${esc(r[10])}</td><td>${esc(r[11])}</td><td>${esc(r[12])}</td><td class="rmk">${esc(r[13])}</td><td>${esc(r[14])}</td></tr>`;
  }
  $('#logTable').innerHTML = head + `<tbody>${body}</tbody>`;
}
$('#logMonth').addEventListener('change', renderLog);
$('#logTable').addEventListener('click', e => { const tr = e.target.closest('tr.ob'); if (tr) editOb(tr.dataset.id); });

/* ---------- export ---------- */
function csvCell(v) { const s = String(v ?? ''); return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
function csvGuard(v) { const s = String(v ?? ''); return /^[=+\-@\t\r]/.test(s) ? "'" + s : s; } // stop spreadsheet formula injection in free text
function buildCSV(list) {
  const head = FORM_COLS;
  const rows = list.map(o => { const r = formRow(o); r[6] = csvGuard(r[6]); r[13] = csvGuard(r[13]); return r; });
  return '﻿' + [head, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
function exportList() {
  const f = $('#expFrom').value, t = $('#expTo').value;
  return obs.filter(o => (!f || o.date >= f) && (!t || o.date <= t));
}
function exportName() {
  const slug = (settings.camp || 'camp').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const f = $('#expFrom').value, t = $('#expTo').value;
  const range = f && t ? (f.slice(0, 7) === t.slice(0, 7) && f.endsWith('-01') && t >= f.slice(0, 7) + '-28' ? f.slice(0, 7) : `${f}_to_${t}`) : f ? `from_${f}` : t ? `to_${t}` : 'all';
  return `${slug}_Weather_Obs_${range}.csv`;
}
function renderExport() {
  const ms = months();
  $('#expQuick').innerHTML = `<button type="button" data-all>All</button>` + ms.slice(0, 6).map(m => `<button type="button" data-m="${m}">${monthName(m)}</button>`).join('');
  if (!$('#expFrom').dataset.touched && ms[0]) setMonthRange(ms[0]);
  $('#shareCsv').hidden = !(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.csv', { type: 'text/csv' })] }));
  updateExportCount();
}
function setMonthRange(ym) {
  const [y, m] = ym.split('-').map(Number); const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  $('#expFrom').value = `${ym}-01`; $('#expTo').value = `${ym}-${pad(last)}`; updateExportCount();
}
function updateExportCount() {
  const n = exportList().length; $('#expCount').textContent = `${n} observation${n === 1 ? '' : 's'} · ${exportName()}`;
  $('#dlCsv').disabled = $('#shareCsv').disabled = n === 0;
  $('#colList').textContent = FORM_COLS.map((c, i) => `${i + 1}. ${c}`).join('  ·  ');
}
$('#expQuick').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; $('#expFrom').dataset.touched = '1';
  if (b.dataset.all !== undefined) { $('#expFrom').value = ''; $('#expTo').value = ''; updateExportCount(); } else setMonthRange(b.dataset.m);
});
['expFrom', 'expTo'].forEach(id => $('#' + id).addEventListener('change', () => { $('#expFrom').dataset.touched = '1'; updateExportCount(); }));
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
$('#dlCsv').addEventListener('click', () => { download(exportName(), buildCSV(exportList()), 'text/csv;charset=utf-8'); toast('CSV saved to Downloads'); });
$('#shareCsv').addEventListener('click', async () => {
  const file = new File([buildCSV(exportList())], exportName(), { type: 'text/csv' });
  try { await navigator.share({ files: [file], title: exportName() }); } catch (e) { if (e.name !== 'AbortError') toast('Share failed — use Download'); }
});

/* ---------- settings ---------- */
const SF = $('#setForm');
function renderSettings() {
  for (const k of Object.keys(DEFAULTS)) if (SF.elements[k]) SF.elements[k].value = settings[k] ?? '';
  SF.elements.anchor.value = fmtT(settings.anchor);
  renderLandmarks(); renderLocation(); renderAnchor(); renderNotifBtn();
  const bytes = (() => { try { return (localStorage.getItem(STORE_KEY) || '').length; } catch (e) { return 0; } })();
  $('#dataInfo').textContent = `${obs.length} observations stored on this device (${(bytes / 1024).toFixed(1)} KB). Data stays on this phone — back up or export regularly.`;
}
function renderAnchor() {
  const h = Number(SF.elements.interval.value);
  $('#anchorWrap').hidden = h === 0;
  $('#anchorLabel').textContent = h === 24 ? 'Daily ob time' : h === 1 ? 'Ob time (minutes used)' : 'First ob of the day';
  const a = /^\d{4}$/.test(digits(SF.elements.anchor.value)) ? digits(SF.elements.anchor.value) : '0000';
  if (h > 1 && h < 24) {
    const slots = []; for (let t = (+a.slice(0, 2)) % h; t < 24; t += h) slots.push(pad(t) + ':' + a.slice(2) + 'Z');
    $('#anchorHint').textContent = 'Obs at ' + slots.join(', ');
  } else if (h === 24) {
    const d = new Date(); d.setUTCHours(+a.slice(0, 2), +a.slice(2), 0, 0);
    $('#anchorHint').textContent = `= ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} phone local time`;
  } else if (h === 1) $('#anchorHint').textContent = `Every hour at hh:${a.slice(2)}`;
  else $('#anchorHint').textContent = '';
}
SF.addEventListener('input', e => {
  if (e.target.closest('#lmRows')) {
    settings.landmarks = $$('#lmRows .lm-row').map(r => ({ name: r.querySelector('[data-k=name]').value.trim(), dist: r.querySelector('[data-k=dist]').value.trim() }));
  } else {
    for (const k of Object.keys(DEFAULTS)) if (SF.elements[k]) settings[k] = SF.elements[k].value.trim();
    settings.initials = settings.initials.toUpperCase();
    settings.anchor = digits(settings.anchor);
    if (e.target.name === 'anchor') autoColon(e.target);
  }
  saveSettings(); renderHeader(); renderAnchor(); renderLocation(); updateSchedule(); onFormChange(true);
});
SF.addEventListener('change', e => { if (e.target.name === 'elevUnit') SF.dispatchEvent(new Event('input')); });

/* location, declination, GPS */
function renderLocation() {
  setSeg('declMode', settings.declMode);
  const la = latNum(), lo = lonNum();
  $('#latOut').textContent = settings.lat ? (la == null ? 'Not understood — try S75 40 or -75.6667' : fmtCoord(la, true)) : '';
  $('#lonOut').textContent = settings.lon ? (lo == null ? 'Not understood — try W106 00 or -106.0' : fmtCoord(lo, false)) : '';
  $('#latOut').classList.toggle('warn', !!settings.lat && la == null);
  $('#lonOut').classList.toggle('warn', !!settings.lon && lo == null);
  const auto = settings.declMode === 'auto';
  $('#declManualWrap').hidden = auto;
  const out = $('#declAuto');
  if (!auto) { const d = num(settings.decl); out.textContent = d == null ? 'Enter a declination to show true wind.' : `Using ${signed(d)}° — e.g. 170°M = ${pad(trueDir(170, d), 3)}°T`; out.classList.remove('warn'); return; }
  const w = wmmAt(Date.now());
  if (!w) { out.textContent = window.WMM ? 'Enter latitude and longitude (or use GPS) to calculate declination.' : 'Magnetic model failed to load.'; out.classList.add('warn'); return; }
  const notes = [];
  if (w.outOfRange) notes.push('date outside the model’s 2025–2029 validity — use manual');
  if (w.h < 2000) notes.push('inside the magnetic-pole blackout zone — compass unreliable');
  else if (w.h < 6000) notes.push('in the magnetic-pole caution zone — compass may be unreliable');
  out.innerHTML = `<b>${signed(w.decl)}°</b> today (WMM2025) — 170°M = ${pad(trueDir(170, w.decl), 3)}°T. Recalculated for each ob’s date.` + (notes.length ? `<br><span class="warn">${esc(notes.join('; '))}</span>` : '');
  out.classList.remove('warn');
}
$('#gpsBtn').addEventListener('click', () => {
  if (!('geolocation' in navigator)) { toast('GPS not available'); return; }
  if (!window.isSecureContext) { toast('GPS needs https (GitHub Pages is fine)'); return; }
  const btn = $('#gpsBtn'); btn.disabled = true; btn.textContent = 'Getting fix…';
  $('#gpsOut').textContent = 'Waiting for GPS. Outdoors with a clear sky works best.';
  navigator.geolocation.getCurrentPosition(pos => {
    btn.disabled = false; btn.textContent = 'Use phone GPS';
    const c = pos.coords;
    settings.lat = c.latitude.toFixed(5); settings.lon = c.longitude.toFixed(5); saveSettings();
    SF.elements.lat.value = settings.lat; SF.elements.lon.value = settings.lon;
    let html = `Fix ±${Math.round(c.accuracy)} m at ${fmtT(utcHHMM(new Date(pos.timestamp)))}Z.`;
    if (c.altitude != null) {
      const m = c.altitude, ft = m / 0.3048, show = settings.elevUnit === 'm' ? `${Math.round(m)} m` : `${Math.round(ft)} ft`;
      html += ` GPS altitude ${show}${c.altitudeAccuracy ? ` ±${Math.round(settings.elevUnit === 'm' ? c.altitudeAccuracy : c.altitudeAccuracy / 0.3048)}` : ''} — height above the WGS84 ellipsoid, which can differ from sea-level elevation by tens of metres. <button type="button" class="btn ghost small" id="useGpsAlt">Use as elevation</button>`;
      $('#gpsOut').innerHTML = html;
      $('#useGpsAlt').addEventListener('click', () => { SF.elements.elev.value = settings.elevUnit === 'm' ? Math.round(m) : Math.round(ft); SF.dispatchEvent(new Event('input')); toast('Elevation set from GPS'); });
    } else $('#gpsOut').textContent = html + ' This phone gave no altitude; enter elevation by hand.';
    renderLocation(); onFormChange(true); toast('Position set');
  }, err => {
    btn.disabled = false; btn.textContent = 'Use phone GPS';
    $('#gpsOut').textContent = err.code === 1 ? 'Location permission denied: allow it in Chrome site settings.' : err.code === 3 ? 'No GPS fix in time. Try again outdoors.' : 'Could not get a position.';
  }, { enableHighAccuracy: true, timeout: 45000, maximumAge: 0 });
});

/* visibility reference points */
function renderLandmarks() {
  const lm = settings.landmarks || [];
  $('#lmRows').innerHTML = [0, 1, 2].map(i => `<div class="row lm-row"><label class="f grow">Landmark<input type="text" data-k="name" value="${esc(lm[i]?.name || '')}"></label><label class="f w-dist">Distance<input type="text" data-k="dist" placeholder="e.g. 3 km" value="${esc(lm[i]?.dist || '')}"></label></div>`).join('');
}
const landmarkText = () => (settings.landmarks || []).filter(l => l.name || l.dist).map(l => `${l.name || '?'} ${l.dist || ''}`.trim()).join(' · ');
SF.addEventListener('submit', e => e.preventDefault());
$('#backupBtn').addEventListener('click', () => {
  download(`HLL_Weather_Obs_backup_${utcDate(new Date())}.json`, JSON.stringify({ app: 'hll-wx-obs', version: APP_VERSION, exported: new Date().toISOString(), settings, obs }, null, 1), 'application/json');
});
$('#restoreFile').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return; e.target.value = '';
  try {
    const data = JSON.parse(await f.text());
    if (data.app !== 'hll-wx-obs' || !Array.isArray(data.obs)) throw new Error('bad');
    const ids = new Set(obs.map(o => o.id)); let added = 0;
    for (const o of data.obs) if (o && o.id && o.date && o.time && !ids.has(o.id)) { obs.push(o); added++; }
    sortObs(); saveObs(); renderSettings(); toast(`Restored ${added} new observation${added === 1 ? '' : 's'}`);
  } catch (err) { toast('Not a valid backup file'); }
});
$('#clearBtn').addEventListener('click', () => {
  if (!obs.length) return;
  if (!confirm(`Delete all ${obs.length} observations from this device? Export or back up first.`)) return;
  obs = []; saveObs(); renderSettings(); toast('All observations deleted');
});

/* ---------- boot ---------- */
$('#ver').textContent = 'v' + APP_VERSION;
renderHeader(); newOb(true); tick(); setInterval(tick, 15000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
setInterval(() => { if (obWinEnd) updateObWindow(); }, 1000);
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
