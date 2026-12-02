/* ראש שקט – Travel PWA. All data stays on the device (localStorage + IndexedDB). */
(() => {
'use strict';

const KEY = 'trip-pocket-v1';
let verTaps = 0;
const APP_VERSION = 24;
// Anonymous usage counts (no names, no trip details) → private dashboard at https://roshaket.goatcounter.com
const GC = 'roshaket';
// Feedback goes to a small Cloudflare Worker that holds the Telegram bot token (never in this public code) and forwards it to the owner
const FEEDBACK_URL = window.__RS_FB_URL || 'https://roshaket-feedback.roshaket.workers.dev/';
const FEEDBACK_ON = !!FEEDBACK_URL;
const STANDALONE = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
function track(path, ev = true, once = false) {
  try {
    if (!GC || localStorage.getItem('rs-notrack')) return;
    if (!window.__RS_TRACK_TEST && (location.protocol === 'file:' || /^(localhost|127\.)/.test(location.hostname))) return;
    if (once) { const k = 'rs-t-' + path; if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); }
    const q = new URLSearchParams({ p: path, t: ev ? path : 'Roshaket', e: ev ? 'true' : 'false', s: [screen.width, screen.height, devicePixelRatio || 1].join(','), rnd: Math.random().toString(36).slice(2) });
    if (!ev && document.referrer) q.set('r', document.referrer);
    const url = 'https://' + GC + '.goatcounter.com/count?' + q;
    if (!(navigator.sendBeacon && navigator.sendBeacon(url))) new Image().src = url;
  } catch (e) {}
}
const D = window.DESTS;
const CUR = window.CURRENCIES;
const SPEECH = { budapest: 'hu-HU', prague: 'cs-CZ', athens: 'el-GR', rome: 'it-IT', paris: 'fr-FR', london: 'en-GB', barcelona: 'es-ES', amsterdam: 'nl-NL', bangkok: 'th-TH', newyork: 'en-US', tbilisi: 'ka-GE' };
const DAYS_HE = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const GENERIC_ATTR = [
  ['סיור רגלי חינמי (Free Walking Tour) במרכז העיר', 'culture', 'm', 'מחפשים "free walking tour" ושם העיר'],
  ['המוזיאון המרכזי של העיר', 'culture', 'a', ''],
  ['העיר העתיקה / המרכז ההיסטורי', 'culture', 'm', ''],
  ['שוק מקומי – טעימות', 'food', 'm', ''],
  ['ארוחת ערב במסעדה מקומית מומלצת', 'food', 'e', ''],
  ['תצפית שקיעה – הנקודה הכי גבוהה בעיר', 'nature', 'e', ''],
  ['פארק מרכזי – הליכה או אופניים', 'nature', 'a', ''],
  ['בר עם הופעה חיה', 'nightlife', 'e', ''],
  ['רחוב הקניות הראשי', 'shopping', 'a', ''],
  ['ספא / עיסוי', 'relax', 'a', ''],
  ['גן חיות / אקווריום', 'family', 'm', ''],
  ['פארק שעשועים / מוזיאון ילדים', 'family', 'a', ''],
];

// ---------- state ----------
let S = load();
function blank() {
  return { v: 1, trip: null, itinerary: [], packing: [], flight: {}, expenses: [], people: [], notes: '', rates: null, weather: null, phrasesMine: [], conv: { cur: null, amt: '100', dir: 'toILS' }, ui: { tab: 'home', guide: 'know', docs: 'docs', gal: 'all', theme: 'auto', mapApp: '' } };
}
// ---------- theme (night mode) ----------
const darkMQ = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const pref = (S.ui && S.ui.theme) || 'auto';
  const dark = pref === 'dark' || (pref === 'auto' && darkMQ.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#12151b' : '#f4f1ec'));
  applyA11y();
}
// accessibility: text size, high contrast, less motion
function applyA11y() {
  const u = S.ui || {}, r = document.documentElement;
  r.dataset.contrast = u.contrast ? 'high' : '';
  r.dataset.motion = u.motion ? 'reduce' : '';
  // bigger text = a narrower layout viewport shown at a larger scale (no sideways overflow, unlike CSS zoom)
  const fs = u.fs || 1, vp = document.querySelector('meta[name="viewport"]');
  if (vp) vp.setAttribute('content', fs === 1 ? 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover'
    : `width=${Math.round((screen.width || 390) / fs)}, initial-scale=${fs}, maximum-scale=${fs}, minimum-scale=${fs}, user-scalable=no, viewport-fit=cover`);
}
darkMQ.addEventListener && darkMQ.addEventListener('change', applyTheme);
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v) return Object.assign(blank(), s); } catch (e) {}
  return blank();
}
let saveT;
function save() { clearTimeout(saveT); saveT = setTimeout(saveNow, 150); }
function saveNow() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('אין מספיק מקום באחסון'); } }
window.addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// ---------- helpers ----------
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const pd = (s) => { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today0 = () => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()); };
const dayDiff = (a, b) => Math.round((b - a) / 86400000);
const fmtD = (s) => { const d = pd(s); return d ? `${d.getDate()}.${d.getMonth() + 1}` : ''; };
const fmtDay = (s) => { const d = pd(s); return d ? `${DAYS_HE[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}` : ''; };
const fmtN = (n, max = 2) => (isFinite(n) ? n.toLocaleString('he-IL', { maximumFractionDigits: max }) : '—');

function dest() {
  const t = S.trip; if (!t) return null;
  if (t.dest !== 'custom' && D[t.dest]) return D[t.dest];
  const c = t.custom || {};
  return { city: c.city || 'היעד שלי', country: c.country || '', flag: '🌍', currency: c.currency || 'EUR', lang: 'השפה המקומית', plug: 'לבדוק לפני הטיסה', emergency: '112 (באירופה) – לבדוק', tipping: 'לבדוק מה נהוג', temps: null, attractions: GENERIC_ATTR, tips: [], apps: [], phrases: D.london.phrases, custom: true };
}
function tripDays() {
  const t = S.trip; let a = pd(t.from), b = pd(t.to);
  if (!a) a = today0();
  if (!b || b < a) b = new Date(a.getTime() + 3 * 86400000);
  const out = []; for (let d = new Date(a); d <= b; d.setDate(d.getDate() + 1)) out.push(iso(d));
  return out.slice(0, 60);
}

// ---------- "are you sure?" dialog + undo ----------
function ask({ title, text = '', ok = 'מחיקה', icon = '🗑️', danger = true }) {
  return new Promise((res) => {
    const bg = document.createElement('div'); bg.className = 'ask-bg';
    bg.innerHTML = `<div class="ask" role="alertdialog"><div class="ask-ic">${icon}</div><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}<div class="ask-b"><button class="btn secondary" data-ask="0">ביטול</button><button class="btn ${danger ? 'danger-solid' : ''}" data-ask="1">${esc(ok)}</button></div></div>`;
    const done = (v) => { bg.classList.remove('on'); setTimeout(() => bg.remove(), 200); res(v); };
    bg.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('[data-ask]'); if (b) done(b.dataset.ask === '1'); else if (e.target === bg) done(false); });
    document.body.appendChild(bg); requestAnimationFrame(() => bg.classList.add('on'));
  });
}
let undoT;
function undoToast(msg, restore) {
  let el = $('#undo');
  if (!el) { el = document.createElement('div'); el.id = 'undo'; el.className = 'undo'; document.body.appendChild(el); }
  el.innerHTML = `<span>${esc(msg)}</span><button>↩️ ביטול</button>`;
  el.querySelector('button').onclick = async (e) => { e.stopPropagation(); clearTimeout(undoT); el.classList.remove('on'); await restore(); save(); render(); toast('שוחזר ✓'); };
  el.classList.add('on'); clearTimeout(undoT); undoT = setTimeout(() => el.classList.remove('on'), 6000);
}

// ---------- multiple trips ----------
const TRIP_KEYS = ['trip', 'itinerary', 'packing', 'flight', 'expenses', 'people', 'notes', 'calc', 'myTips', 'phrasesMine', 'weather', 'places', 'review', 'highlights'];
const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
function tripSnap() { const o = {}; TRIP_KEYS.forEach((k) => (o[k] = clone(S[k]) ?? null)); return o; }
function clearTripKeys() { const b = blank(); TRIP_KEYS.forEach((k) => { if (k in b) S[k] = b[k]; else delete S[k]; }); }
function useTrip(id) { const t = S.trips[id]; delete S.trips[id]; clearTripKeys(); Object.assign(S, t); S.curTrip = id; S.conv.cur = null; S.ui.dykOrder = null; S.ui.tab = 'home'; }
const docTrip = (d) => d.trip || S.legacyTrip;
function tripInfo(t) { const dd = D[t.dest]; return { flag: dd ? dd.flag : '🌍', city: dd ? dd.city : (t.custom && t.custom.city) || 'יעד' }; }
function tripStatus(t) {
  const a = pd(t.from), b = pd(t.to), n = today0(); if (!a) return '';
  if (n < a) { const x = dayDiff(n, a); return x === 1 ? 'מחר! 🧳' : `בעוד ${x} ימים`; }
  return n <= b ? 'עכשיו ✈️' : 'היה 💭';
}
async function switchTrip(id) {
  closeSheet(); if (id === S.curTrip || !S.trips[id]) return;
  S.trips[S.curTrip] = tripSnap(); useTrip(id);
  saveNow(); await loadDocs(); render(); refreshWeather(); refreshRates(); toast(`עברת לטיול ל${dest().city} ✓`);
}
async function deleteTrip(id) {
  const isCur = id === S.curTrip, t = isCur ? S.trip : S.trips[id] && S.trips[id].trip; if (!t) return;
  if (!await ask({ title: `למחוק את הטיול ל${tripInfo(t).city}?`, text: 'כל המידע, המסמכים והתמונות של הטיול הזה יימחקו לתמיד.', ok: 'מחיקת הטיול' })) return;
  for (const st of ['docs', 'photos']) for (const d of await dbAll(st)) if (docTrip(d) === id) await dbDel(d.id, st);
  if (!isCur) { delete S.trips[id]; saveNow(); openTrips(); toast('הטיול נמחק'); return; }
  const others = Object.entries(S.trips).sort((a, b) => String(b[1].trip.from).localeCompare(String(a[1].trip.from)));
  if (others.length) useTrip(others[0][0]); else { const name = S.trip.name; clearTripKeys(); S.curTrip = null; S.ui.lastName = name; }
  saveNow(); await loadDocs(); closeSheet(); render(); toast('הטיול נמחק');
}
function openTrips() {
  const list = [[S.curTrip, S.trip, true], ...Object.entries(S.trips).map(([id, x]) => [id, x.trip, false])].filter((x) => x[1]);
  list.sort((a, b) => b[2] - a[2] || String(b[1].from).localeCompare(String(a[1].from)));
  sheet(`<h2>🧳 הטיולים שלי</h2><p class="muted" style="margin:0 0 12px">לוחצים על טיול כדי לעבור אליו. כל טיול נשמר בנפרד – עם הלו"ז, ההוצאות, המסמכים והתמונות שלו.</p>
    ${list.map(([id, t, cur]) => { const L = tripInfo(t), st = tripStatus(t); return `<div class="trip-row ${cur ? 'cur' : ''}"><button class="trip-main" data-act="trip-go" data-id="${id}"><span class="trip-flag">${L.flag}</span><span class="grow"><b>${esc(L.city)}</b><small>${fmtD(t.from)}–${fmtD(t.to)}${t.from ? '.' + String(pd(t.from).getFullYear()).slice(2) : ''}${st ? ' · ' + st : ''}</small></span>${cur ? '<span class="trip-cur">✓ פתוח</span>' : '<span class="trip-go">←</span>'}</button><button class="trip-del" data-act="trip-del" data-id="${id}" aria-label="מחיקת הטיול">🗑️</button></div>`; }).join('')}
    <button class="btn" style="margin-top:10px" data-act="trip-new">➕ טיול חדש</button>`);
}

let toastT;
function toast(msg) { const el = $('#toast'); el.textContent = msg; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 1800); }

// ---------- generators ----------
function genItinerary() {
  const t = S.trip, d = dest(), days = tripDays();
  const ints = new Set(t.interests || []);
  const pool = (d.attractions || []).map((a, i) => {
    let score = ints.has(a[1]) ? 3 : 0;
    if (a[1] === 'family') score += t.company === 'family' ? 2 : -4;
    if (a[1] === 'culture' && !ints.size) score += 1;
    return { a, i, score, used: false };
  });
  let dayTags = [];
  const pick = (slot) => {
    const cand = pool.filter((p) => !p.used && p.score >= 0);
    // same kind of activity twice in one day is less fun
    const sc = (c) => c.score - (dayTags.includes(c.a[1]) ? 3 : 0);
    cand.sort((x, y) => sc(y) - sc(x) || x.i - y.i);
    const fits = (c) => c.a[2] === slot || c.a[2] === 'x';
    const p = cand.find((c) => fits(c) && sc(c) > 0) || cand.find(fits) || cand.find((c) => sc(c) > 0) || cand[0];
    if (!p) return null;
    p.used = true; dayTags.push(p.a[1]); return p.a;
  };
  const it = (time, title, note = '') => ({ id: uid(), time, title, note, done: false });
  const fromA = (time, a, fallback) => (a ? it(time, a[0], a[3]) : it(time, fallback));
  return days.map((date, i) => {
    let items; dayTags = [];
    if (i === 0) {
      items = [it('', '✈️ נחיתה, איסוף מזוודות ונסיעה למלון'), it('15:00', '🏨 צ\'ק-אין ומנוחה קצרה'), fromA('19:00', pick('e'), 'ארוחת ערב ליד המלון')];
    } else if (i === days.length - 1) {
      items = [it('09:00', '☕ ארוחת בוקר ואריזה'), it('11:00', '🧳 צ\'ק-אאוט – אפשר להשאיר מזוודות במלון'), it('12:00', '🛍️ סיבוב אחרון ומזכרות'), it('', '🛫 נסיעה לשדה – להגיע 3 שעות לפני הטיסה')];
    } else {
      items = [fromA('09:30', pick('m'), 'בוקר חופשי'), it('13:00', '🍽️ ארוחת צהריים'), fromA('14:30', pick('a'), 'זמן חופשי – לטייל ולגלות'), fromA('19:30', pick('e'), 'ארוחת ערב ובילוי')];
    }
    return { date, items };
  });
}

function genPacking() {
  const t = S.trip, d = dest(), days = tripDays().length;
  const m = (pd(t.from) || today0()).getMonth();
  const temp = d.temps ? d.temps[m] : 18;
  const ints = new Set(t.interests || []);
  const list = [];
  const add = (cat, text) => { if (!list.some((x) => x.text === text)) list.push({ id: uid(), cat, text, on: false }); };
  // documents
  add('מסמכים וכסף', 'דרכון (בתוקף לפחות 6 חודשים)');
  add('מסמכים וכסף', 'כרטיסי טיסה / כרטיס עלייה למטוס');
  add('מסמכים וכסף', 'ביטוח נסיעות');
  add('מסמכים וכסף', 'כרטיס אשראי + כרטיס גיבוי');
  add('מסמכים וכסף', `מעט מזומן ב${curName(d.currency)}`);
  if (t.dest === 'newyork') add('מסמכים וכסף', 'אישור ESTA');
  add('מסמכים וכסף', 'רישיון נהיגה (אם שוכרים רכב)');
  // clothes
  const n = Math.min(days, 8);
  add('בגדים', `חולצות × ${n}`);
  add('בגדים', `תחתונים × ${Math.min(days + 1, 9)}`);
  add('בגדים', `גרביים × ${Math.min(days + 1, 9)}`);
  add('בגדים', `מכנסיים × ${Math.max(1, Math.ceil(days / 3))}`);
  add('בגדים', 'פיג\'מה');
  add('בגדים', 'נעלי הליכה נוחות');
  if (temp < 12) {
    add('בגדים', 'מעיל חם'); add('בגדים', 'כובע צמר, כפפות וצעיף'); add('בגדים', 'סוודר / פליז × 2'); add('בגדים', 'שכבה תרמית'); add('שונות', 'שפתון לחות וקרם ידיים');
  } else if (temp < 22) {
    add('בגדים', 'ז\'קט קל / מעיל רוח'); add('בגדים', 'סווטשירט'); add('שונות', 'מטרייה קטנה');
  } else {
    add('בגדים', 'בגדים קלילים ונושמים'); add('שונות', 'כובע ומשקפי שמש'); add('היגיינה ובריאות', 'קרם הגנה'); add('שונות', 'בקבוק מים רב-פעמי');
  }
  if (d.beach && temp >= 22) { add('בגדים', 'בגד ים'); add('בגדים', 'כפכפים'); add('שונות', 'מגבת חוף'); }
  if (ints.has('relax')) { add('בגדים', 'בגד ים (לספא / מרחצאות)'); add('בגדים', 'כפכפים'); }
  if (ints.has('nature')) { add('בגדים', 'נעלי ספורט / הליכה'); add('שונות', 'תיק גב קטן ליום טיול'); }
  if (ints.has('nightlife')) { add('בגדים', 'בגדים לבילוי בערב'); add('בגדים', 'נעליים לערב'); }
  if (ints.has('culture') && ['rome', 'bangkok', 'athens'].includes(t.dest)) add('בגדים', 'בגד שמכסה כתפיים וברכיים (לכנסיות ומקדשים)');
  // hygiene
  ['מברשת ומשחת שיניים', 'דאודורנט', 'שמפו ומוצרי טיפוח (עד 100 מ"ל בתיק היד)', 'תרופות קבועות', 'משככי כאבים ופלסטרים', 'מגבונים לחים'].forEach((x) => add('היגיינה ובריאות', x));
  // electronics
  add('אלקטרוניקה', 'מטען לטלפון + כבל');
  add('אלקטרוניקה', 'מטען נייד (רק בתיק היד!)');
  add('אלקטרוניקה', 'אוזניות');
  const plug = d.plug || '';
  if (/^G|^A/.test(plug)) add('אלקטרוניקה', `מתאם לשקע – ${plug.split('–')[0].trim()}`);
  else add('אלקטרוניקה', 'מפצל / מתאם לתקע ישראלי תלת-פיני');
  // carry-on
  ['כרית צוואר לטיסה', 'סט בגדים להחלפה בתיק היד', 'בקבוק ריק (ממלאים אחרי הבידוק)', 'עט', 'חטיף לטיסה'].forEach((x) => add('תיק יד', x));
  if (t.company === 'family') ['חטיפים לילדים', 'משחקים / טאבלט לטיסה', 'תרופות לילדים', 'עגלה / מנשא'].forEach((x) => add('ילדים', x));
  return list;
}

// ---------- rates & weather ----------
function ilsPer(code) {
  if (code === 'ILS') return 1;
  const r = S.rates && S.rates.r && S.rates.r[code];
  if (r) return 1 / r;
  return CUR[code] ? CUR[code][2] : NaN;
}
async function refreshRates(force) {
  if (!navigator.onLine) return;
  if (!force && S.rates && Date.now() - S.rates.at < 6 * 3600e3) return;
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/ILS', { cache: 'no-store' });
    const j = await res.json();
    if (j && j.rates) { S.rates = { at: Date.now(), upd: (j.time_last_update_unix || 0) * 1000, r: j.rates }; save(); if (S.ui.tab === 'money') render(); if (force) toast('השערים עודכנו ✓'); }
  } catch (e) { if (force) toast('אין חיבור – משתמשים בשער האחרון'); }
}
const WMO = (c) => (c === 0 ? '☀️' : c <= 2 ? '🌤️' : c === 3 ? '☁️' : c <= 48 ? '🌫️' : c <= 57 ? '🌦️' : c <= 67 ? '🌧️' : c <= 77 ? '❄️' : c <= 82 ? '🌧️' : c <= 86 ? '🌨️' : '⛈️');
async function refreshWeather() {
  const d = dest(); if (!d || !d.lat || !navigator.onLine) return;
  const key = d.lat + ',' + d.lon;
  if (S.weather && S.weather.key === key && Date.now() - S.weather.at < 3 * 3600e3) return;
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${d.lat}&longitude=${d.lon}&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=7`;
    const j = await (await fetch(u)).json();
    if (j.daily) {
      S.weather = { key, at: Date.now(), days: j.daily.time.map((t, i) => ({ t, c: j.daily.weather_code[i], hi: Math.round(j.daily.temperature_2m_max[i]), lo: Math.round(j.daily.temperature_2m_min[i]) })) };
      save(); if (S.ui.tab === 'home') render();
    }
  } catch (e) {}
}

// ---------- IndexedDB: documents + gallery photos ----------
let dbP;
function db() {
  if (!dbP) dbP = new Promise((res, rej) => {
    const r = indexedDB.open('trip-pocket-docs', 2);
    r.onupgradeneeded = () => { const d = r.result; ['docs', 'photos'].forEach((n) => { if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: 'id' }); }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return dbP;
}
async function dbAll(st = 'docs') { const d = await db(); return new Promise((res, rej) => { const q = d.transaction(st).objectStore(st).getAll(); q.onsuccess = () => res(q.result.sort((a, b) => a.added - b.added)); q.onerror = () => rej(q.error); }); }
async function dbPut(o, st = 'docs') { const d = await db(); return new Promise((res, rej) => { const tx = d.transaction(st, 'readwrite'); tx.objectStore(st).put(o); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
async function dbDel(id, st = 'docs') { const d = await db(); return new Promise((res, rej) => { const tx = d.transaction(st, 'readwrite'); tx.objectStore(st).delete(id); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
let DOCS = [], PHOTOS = [];
async function loadDocs() { try { DOCS = (await dbAll('docs')).filter((d) => docTrip(d) === S.curTrip); PHOTOS = (await dbAll('photos')).filter((d) => docTrip(d) === S.curTrip); } catch (e) { DOCS = []; PHOTOS = []; } }

function loadImg(file) { return new Promise((res, rej) => { const u = URL.createObjectURL(file); const im = new Image(); im.onload = () => { res(im); }; im.onerror = rej; im.src = u; }); }
function toCanvas(im, max) { const s = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)); const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return c; }
const canvasBlob = (c, q) => new Promise((r) => c.toBlob(r, 'image/jpeg', q));
async function addFiles(files) {
  for (const f of files) {
    try {
      const doc = { id: uid(), trip: S.curTrip, name: (f.name || 'מסמך').replace(/\.[^.]+$/, ''), added: Date.now() };
      if (f.type === 'application/pdf') { doc.type = 'pdf'; doc.blob = f; doc.thumb = ''; }
      else { const im = await loadImg(f); doc.type = 'img'; doc.blob = await canvasBlob(toCanvas(im, 2200), 0.88); doc.thumb = toCanvas(im, 360).toDataURL('image/jpeg', 0.7); }
      if (/^(image|IMG|photo)/i.test(doc.name) || !doc.name) doc.name = 'מסמך ' + (DOCS.length + 1);
      await dbPut(doc); DOCS.push(doc);
    } catch (e) { toast('לא הצלחתי לשמור קובץ'); }
  }
  render(); toast('נשמר ✓');
}
async function addPhotos(files, extra) {
  toast('שומר תמונות...');
  let n = 0;
  for (const f of files) {
    try {
      const im = await loadImg(f);
      const ph = { id: uid(), trip: S.curTrip, added: Date.now(), taken: f.lastModified || Date.now(), star: !extra && S.ui.gal === 'star', caption: '', ...(extra || {}),
        blob: await canvasBlob(toCanvas(im, 1800), 0.85), thumb: toCanvas(im, 320).toDataURL('image/jpeg', 0.7) };
      await dbPut(ph, 'photos'); PHOTOS.push(ph); n++;
    } catch (e) {}
  }
  render(); if (extra && extra.place && $('#sheet') && $('#pl-review')) placeSheet(extra.place); if (extra && extra.hl && $('#sheet')) openHlEdit(extra.hl[0]); toast(n ? `${n} תמונות נשמרו ✓` : 'לא הצלחתי לשמור');
}

// ---------- maps / navigation ----------
const MAP_APPS = { apple: ['Apple Maps', ''], google: ['Google Maps', ''], waze: ['Waze', ''] };
function mapUrl(app, q) {
  const e = encodeURIComponent(q);
  if (app === 'google') return `https://www.google.com/maps/search/?api=1&query=${e}`;
  if (app === 'waze') return `https://waze.com/ul?q=${e}&navigate=yes`;
  return `https://maps.apple.com/?q=${e}`;
}
function navigateTo(q) {
  if (S.ui.mapApp) { window.open(mapUrl(S.ui.mapApp, q), '_blank'); return; }
  sheet(`<h2>🧭 לנווט עם...</h2><p class="muted">${esc(q)}</p>${Object.entries(MAP_APPS).map(([k, v]) => `<button class="btn secondary" style="margin-bottom:8px" data-act="map-pick" data-k="${k}" data-q="${esc(q)}">${v[0]}</button>`).join('')}<p class="muted" style="font-size:13px">הבחירה תישמר. אפשר לשנות בהגדרות ⚙️</p>`);
}
const placeQuery = (title) => `${title.replace(/^[^\p{L}\d"]+/u, '').split(' – ')[0]} ${dest().city}`.trim();

// ---------- flights ----------
const flightUrl = (num) => `https://www.flightradar24.com/data/flights/${encodeURIComponent(num.replace(/\s+/g, '').toLowerCase())}`;
// all flight legs in order: outbound (+ connections), return (+ connections)
function legs() {
  const f = S.flight, out = [];
  const push = (num, time, dir, via, i) => { if (num || time) out.push({ num: (num || '').trim(), time: time || '', dir, via: (via || '').trim(), i }); };
  push(f.outNum, f.outTime, 'out', '', -1); (f.outConn || []).forEach((c, i) => push(c.num, c.time, 'out', c.via, i));
  push(f.retNum, f.retTime, 'ret', '', -1); (f.retConn || []).forEach((c, i) => push(c.num, c.time, 'ret', c.via, i));
  return out;
}
const legLabel = (l) => (l.dir === 'out' ? 'הלוך' : 'חזור') + (l.i >= 0 ? ` · טיסת המשך${l.via ? ' מ' + l.via : ''}` : '');
function nextLeg() { const now = Date.now(); return legs().find((x) => !x.time || new Date(x.time).getTime() > now - 3 * 3600e3); }
const icsTime = (v) => v.replace(/[-:]/g, '').slice(0, 13) + '00';
const icsEvent = (start, mins, title, desc, alarms) => ['BEGIN:VEVENT', `UID:${uid()}@roshaket`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`, `DTSTART:${icsTime(start)}`,
  `DURATION:PT${mins}M`, `SUMMARY:${title}`, `DESCRIPTION:${desc}`, ...alarms.flatMap(([tr, txt]) => ['BEGIN:VALARM', `TRIGGER:${tr}`, 'ACTION:DISPLAY', `DESCRIPTION:${txt}`, 'END:VALARM']), 'END:VEVENT'].join('\r\n');
const icsWrap = (ev) => ev.length ? ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Roshaket//HE', 'CALSCALE:GREGORIAN', ...ev, 'END:VCALENDAR'].join('\r\n') : '';
function icsFor() {
  const city = dest().city;
  return icsWrap(legs().filter((l) => l.time).map((l) => {
    const title = `✈️ ${l.i >= 0 ? `טיסת המשך${l.via ? ' מ' + l.via : ''}` : l.dir === 'out' ? `טיסה ל${city}` : 'טיסה הביתה'}${l.num ? ' ' + l.num : ''}`;
    const desc = l.num ? 'מעקב חי: ' + flightUrl(l.num) : 'ראש שקט';
    const alarms = l.i >= 0 ? [['-PT90M', 'עוד שעה וחצי ממריאה טיסת ההמשך – לבדוק שער ולוח טיסות']]
      : [['-PT24H', 'מחר טסים! לעשות צ\'ק-אין אונליין'], ['-PT4H', 'עוד 4 שעות להמראה – זמן לצאת לשדה']];
    return icsEvent(l.time, 180, title, desc, alarms);
  }));
}
async function addToCalendar() {
  const ics = icsFor();
  if (!ics) { toast('קודם צריך למלא את מועד ההמראה'); return; }
  shareIcs(ics, 'flight.ics');
}
async function shareIcs(ics, name) {
  const file = new File([ics], name, { type: 'text/calendar' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics); a.download = name; a.click();
}

// ---------- expenses split ----------
function people() {
  if (!S.people || !S.people.length) S.people = [{ id: 'me', name: (S.trip && S.trip.name) || 'אני' }];
  return S.people;
}
const personName = (id) => (people().find((p) => p.id === id) || people()[0]).name;
function balances() {
  const ps = people(), paid = {}, mine = {};
  ps.forEach((p) => { paid[p.id] = 0; mine[p.id] = 0; });
  let shared = 0;
  for (const e of S.expenses) {
    const who = paid[e.who] !== undefined ? e.who : ps[0].id, v = e.amt * ilsPer(e.cur);
    if (!isFinite(v)) continue;
    paid[who] += v;
    if (e.personal) mine[who] += v; else shared += v;
  }
  const share = shared / ps.length;
  const bal = ps.map((p) => ({ ...p, paid: paid[p.id], net: paid[p.id] - mine[p.id] - share }));
  // who pays whom (greedy)
  const deb = bal.filter((b) => b.net < -0.5).map((b) => ({ ...b, n: -b.net })), cre = bal.filter((b) => b.net > 0.5).map((b) => ({ ...b, n: b.net }));
  const moves = [];
  for (const d of deb) for (const c of cre) { const x = Math.min(d.n, c.n); if (x > 0.5) { moves.push([d.name, c.name, x]); d.n -= x; c.n -= x; } }
  return { bal, shared, share, moves };
}

// ---------- onboarding ----------
let OB = null; // { step, data, editing }
function startOnboarding(editing, newTrip) {
  const t = newTrip ? {} : S.trip || {};
  OB = { step: editing || newTrip ? 1 : 0, editing, newTrip, data: { name: (S.trip && S.trip.name) || S.ui.lastName || '', dest: t.dest || '', custom: Object.assign({ city: '', country: '', currency: 'EUR' }, t.custom), from: t.from || '', to: t.to || '', people: t.people || 2, company: t.company || 'couple', interests: (t.interests || []).slice() } };
  render();
}
function obValid() {
  const d = OB.data;
  switch (OB.step) {
    case 1: return d.dest && (d.dest !== 'custom' || d.custom.city.trim());
    case 2: return d.from && d.to && d.to >= d.from;
    case 4: return d.interests.length > 0;
    default: return true;
  }
}
const obDateHint = (d) => d.from && d.to && d.to < d.from ? '<p class="muted" style="color:#c62828">יום החזרה צריך להיות אחרי ההמראה</p>'
  : d.from && d.to ? `<p class="muted" style="margin-top:12px">${dayDiff(pd(d.from), pd(d.to)) + 1} ימים 🎉</p>` : '';
function renderOnboarding() {
  const d = OB.data, st = OB.step, total = 5;
  const steps = Array.from({ length: total }, (_, i) => `<i class="${i <= st ? 'on' : ''}"></i>`).join('');
  let body = '';
  if (st === 0) {
    body = `<div class="ob-logo"><img class="lm" src="img/logo-mark.png" alt=""><img class="lw" src="img/logo-word.png" alt="Roshaket – טסים בראש שקט"></div><p class="lead" style="text-align:center">כל הטיול באפליקציה אחת: לו"ז, רשימת ציוד, כרטיסים, ממיר מטבע, מילון וטיפים.<br>הכל נשמר רק אצלך בטלפון ועובד גם בלי אינטרנט.</p>
      <label>איך קוראים לך? (לא חובה)</label><input data-ob="name" value="${esc(d.name)}" placeholder="השם שלך">
      <label class="recv-link">📥 קיבלתי טיול מחבר/ה – לפתוח את הקובץ<input type="file" accept="application/json,.json" hidden data-recv></label>`;
  } else if (st === 1) {
    body = `<h1>${OB.newTrip ? 'טיול חדש! לאן? 🌍' : 'לאן טסים? 🌍'}</h1><p class="lead">בוחרים יעד ואני מכין לך הכל</p><div class="dest-grid">` +
      window.DEST_ORDER.map((k) => `<button class="dest ${d.dest === k ? 'on' : ''}" data-act="ob-dest" data-k="${k}"><span class="f">${D[k].flag}</span>${D[k].city}</button>`).join('') +
      `<button class="dest ${d.dest === 'custom' ? 'on' : ''}" data-act="ob-dest" data-k="custom"><span class="f">✏️</span>יעד אחר</button></div>` +
      (d.dest === 'custom' ? `<div class="card" style="margin-top:14px"><label>עיר</label><input data-ob="custom.city" value="${esc(d.custom.city)}" placeholder="למשל: ליסבון">
        <label>מדינה</label><input data-ob="custom.country" value="${esc(d.custom.country)}" placeholder="למשל: פורטוגל">
        <label>מטבע מקומי</label>${curButton('ob', d.custom.currency || 'EUR')}</div>` : '');
  } else if (st === 2) {
    body = `<h1>מתי טסים? 📅</h1><p class="lead">לפי התאריכים אבנה לך לו"ז יומי</p>
      <label>יום ההמראה</label><input type="date" data-ob="from" value="${esc(d.from)}">
      <label>יום החזרה</label><input type="date" data-ob="to" value="${esc(d.to)}" min="${esc(d.from)}">
      <div id="ob-date-hint">${obDateHint(d)}</div>`;
  } else if (st === 3) {
    body = `<h1>כמה אתם? 👥</h1><p class="lead">זה עוזר לי להתאים את ההמלצות</p>
      <div class="stepper"><button data-act="ob-people" data-d="1">+</button><b>${d.people}</b><button data-act="ob-people" data-d="-1">−</button></div>
      <div class="chips" style="justify-content:center">${window.COMPANY.map(([k, e, l]) => `<button class="chip ${d.company === k ? 'on' : ''}" data-act="ob-company" data-k="${k}">${e} ${l}</button>`).join('')}</div>`;
  } else if (st === 4) {
    body = `<h1>מה מחפשים בטיול? ✨</h1><p class="lead">אפשר לבחור כמה שרוצים</p>
      <div class="chips">${window.INTERESTS.map(([k, e, l]) => `<button class="chip ${d.interests.includes(k) ? 'on' : ''}" data-act="ob-int" data-k="${k}">${e} ${l}</button>`).join('')}</div>`;
  }
  const last = st === total - 1;
  return `<div class="ob">${st > 0 ? `<div class="ob-brand">${BRAND}</div>` : ''}<div class="steps">${steps}</div><div class="body">${body}</div>
    <div class="nav">${st > (OB.editing || OB.newTrip ? 1 : 0) ? '<button class="btn secondary" style="flex:.5" data-act="ob-back">חזרה</button>' : OB.editing || OB.newTrip ? '<button class="btn ghost" style="flex:.5" data-act="ob-cancel">ביטול</button>' : ''}
    <button class="btn" data-act="ob-next" ${obValid() ? '' : 'disabled style="opacity:.45"'}>${st === 0 ? 'יאללה, מתחילים' : last ? (OB.editing ? 'שמירה' : 'בנה לי את הטיול 🚀') : 'המשך'}</button></div></div>`;
}
async function finishOnboarding() {
  const d = OB.data, editing = OB.editing;
  if (OB.newTrip && S.trip) { S.trips[S.curTrip] = tripSnap(); clearTripKeys(); S.curTrip = uid(); DOCS = []; PHOTOS = []; S.conv.cur = null; S.ui.dykOrder = null; }
  if (!S.curTrip) S.curTrip = uid();
  const prev = S.trip;
  S.trip = { name: d.name.trim(), dest: d.dest, custom: d.dest === 'custom' ? d.custom : null, from: d.from, to: d.to, people: d.people, company: d.company, interests: d.interests };
  const changedCore = !prev || prev.dest !== d.dest || prev.from !== d.from || prev.to !== d.to || (prev.interests || []).join() !== d.interests.join() || prev.company !== d.company;
  if (!editing) { S.itinerary = genItinerary(); S.packing = genPacking(); S.conv.cur = null; track(OB.newTrip ? 'trip-added' : 'details-filled', true, !OB.newTrip); track('dest-' + d.dest); }
  else if (changedCore) {
    if (await ask({ title: 'לבנות מחדש את הלו"ז ורשימת הציוד?', text: 'לפי הפרטים החדשים. מה שהוספת ידנית יימחק. "ביטול" ישאיר את הקיים.', ok: 'בנה מחדש', icon: '🔄', danger: false })) { S.itinerary = genItinerary(); S.packing = genPacking(); }
    else { const old = Object.fromEntries(S.itinerary.map((x) => [x.date, x])); S.itinerary = tripDays().map((date) => old[date] || { date, items: [] }); }
    if (prev.dest !== d.dest) { S.conv.cur = null; S.weather = null; }
  }
  OB = null; S.ui.tab = 'home'; saveNow(); render(); refreshWeather(); refreshRates(); if (!editing) setTimeout(() => showDYK(true), 2500);
}

// ---------- views ----------
// every currency in the world, by country (names in Hebrew from the phone itself)
const _cn = (() => { try { return new Intl.DisplayNames(['he'], { type: 'currency' }); } catch (e) { return null; } })();
const _rn = (() => { try { return new Intl.DisplayNames(['he'], { type: 'region' }); } catch (e) { return null; } })();
const _rnEn = (() => { try { return new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { return null; } })();
function curName(c) { if (CUR[c]) return CUR[c][0]; try { const n = _cn && _cn.of(c); if (n && n !== c) return n; } catch (e) {} return c; }
function curSym(c) {
  if (CUR[c]) return CUR[c][1];
  try { const p = new Intl.NumberFormat('en', { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find((x) => x.type === 'currency'); if (p) return p.value; } catch (e) {}
  return c;
}
const flagOf = (cc) => String.fromCodePoint(...[...cc].map((ch) => 127397 + ch.charCodeAt(0)));
let CUR_ROWS = null;
function curRows() {
  if (!CUR_ROWS) CUR_ROWS = window.COUNTRY_CUR.map(([cc, code]) => {
    let he = cc, en = '';
    try { he = (_rn && _rn.of(cc)) || cc; en = (_rnEn && _rnEn.of(cc)) || ''; } catch (e) {}
    return { cc, code, country: he, en, flag: flagOf(cc) };
  }).sort((a, b) => a.country.localeCompare(b.country, 'he'));
  return CUR_ROWS;
}
function curFlag(c) {
  if (c === 'EUR') return '🇪🇺';
  const rows = curRows(), r = rows.find((x) => x.code === c && x.cc === c.slice(0, 2)) || rows.find((x) => x.code === c);
  return r ? r.flag : '💱';
}
const curButton = (t, sel, style = '') => `<button type="button" class="cur-btn" style="${style}" data-act="cur-pick" data-t="${t}" data-v="${sel}"><span>${curFlag(sel)}</span><b>${esc(curName(sel))}</b><small>${sel}</small><i>▾</i></button>`;
function openCurPicker(t, sel) {
  const withILS = t === 'calc' || t === 'exp';
  const rows = curRows().filter((r) => withILS || r.code !== 'ILS');
  const dc = S.trip && t !== 'ob' ? dest().currency : null;
  const pop = [...new Set([dc, 'EUR', 'USD', 'GBP', withILS ? 'ILS' : null].filter(Boolean))];
  const groups = {};
  rows.forEach((r) => { const L = r.country[0]; (groups[L] = groups[L] || []).push(r); });
  const letters = Object.keys(groups).sort((a, b) => a.localeCompare(b, 'he'));
  const item = (code, title, sub, flag, srch) => `<button class="cur-row ${code === sel ? 'on' : ''}" data-act="cur-set" data-t="${t}" data-v="${code}" data-s="${esc(srch.toLowerCase())}"><span class="cf">${flag}</span><span class="cn"><b>${esc(title)}</b><small>${esc(sub)}</small></span><span class="cc">${code}</span></button>`;
  sheet(`<h2>💱 בחירת מטבע</h2>
    <input id="cur-q" type="search" placeholder="🔎 מדינה, מטבע או קוד – למשל: ארגנטינה" autocomplete="off" enterkeyhint="search">
    <div class="cur-letters" id="cur-letters">${letters.map((L) => `<button data-act="cur-jump" data-k="${L}">${L}</button>`).join('')}</div>
    <div id="cur-list">
      <div class="section-title" data-pop>נפוצים</div>
      ${pop.map((c) => item(c, curName(c), c === 'EUR' ? 'רוב אירופה' : curSym(c), curFlag(c), '')).join('').replace(/data-s=""/g, 'data-pop')}
      ${letters.map((L) => `<div class="section-title" id="cur-L-${L}" data-h="${L}">${L}</div>` + groups[L].map((r) => item(r.code, r.country, `${curName(r.code)} · ${curSym(r.code)}`, r.flag, `${r.country} ${r.en} ${curName(r.code)} ${r.code}`)).join('')).join('')}
      <p class="muted" id="cur-none" style="display:none;text-align:center">לא נמצא מטבע כזה 🤔</p>
    </div>`);
}
function filterCur(q) {
  q = q.trim().toLowerCase();
  const list = $('#cur-list'); if (!list) return;
  list.querySelectorAll('[data-pop]').forEach((x) => { x.style.display = q ? 'none' : ''; });
  let any = false;
  list.querySelectorAll('.cur-row[data-s]').forEach((x) => { const ok = !q || x.dataset.s.includes(q); x.style.display = ok ? '' : 'none'; if (ok) any = true; });
  list.querySelectorAll('[data-h]').forEach((h) => { let n = h.nextElementSibling, vis = false; while (n && n.classList.contains('cur-row')) { if (n.style.display !== 'none') vis = true; n = n.nextElementSibling; } h.style.display = vis ? '' : 'none'; });
  $('#cur-letters').style.display = q ? 'none' : '';
  $('#cur-none').style.display = any ? 'none' : '';
}
function setCur(t, code) {
  closeSheet();
  if (t === 'ob') { OB.data.custom.currency = code; }
  else if (t === 'calc') { calcState().cur = code; save(); }
  else if (t === 'conv') { S.conv.cur = code; save(); }
  else if (t === 'exp') { const h = $('#exp-cur'); if (h) h.value = code; }
  const b = document.querySelector(`[data-act="cur-pick"][data-t="${t}"]`);
  if (b) b.outerHTML = curButton(t, code, b.getAttribute('style') || '');
  if (t === 'calc' || t === 'conv') render();
  if (isNaN(ilsPer(code))) { if (navigator.onLine) refreshRates(true); else toast('צריך אינטרנט פעם אחת כדי להביא את השער של המטבע הזה'); }
}
function currencyOptions(sel, withILS = true) {
  const codes = new Set(Object.keys(CUR));
  if (S.rates && S.rates.r) Object.keys(S.rates.r).forEach((c) => codes.add(c));
  if (!withILS) codes.delete('ILS');
  const known = [...codes].filter((c) => CUR[c]).sort((a, b) => CUR[a][0].localeCompare(CUR[b][0], 'he'));
  const other = [...codes].filter((c) => !CUR[c]).sort();
  return known.map((c) => `<option value="${c}" ${c === sel ? 'selected' : ''}>${CUR[c][0]} (${c})</option>`).join('') + (other.length ? `<optgroup label="מטבעות נוספים">${other.map((c) => `<option value="${c}" ${c === sel ? 'selected' : ''}>${c}</option>`).join('')}</optgroup>` : '');
}
const isStandalone = () => window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

function flightCard() {
  const now = Date.now(), l = nextLeg();
  if (!l) return '';
  const next = [l.num, l.time, legLabel(l)];
  const chain = legs().filter((x) => x.dir === l.dir);
  const t = next[1] ? new Date(next[1]) : null;
  const hrs = t ? (t - now) / 3600e3 : null;
  const when = t ? t.toLocaleString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'לא הוזן מועד';
  const left = hrs === null ? '' : hrs > 48 ? `בעוד ${Math.round(hrs / 24)} ימים` : hrs > 0 ? `בעוד ${Math.floor(hrs)} שעות ו-${Math.round((hrs % 1) * 60)} דק'` : 'ממריאה עכשיו';
  const route = chain.length > 1 ? `<div class="legs-chain">${chain.map((x) => `<span class="${x === l ? 'on' : ''}">${x.i >= 0 && x.via ? `<small>${esc(x.via)}</small>` : ''}${esc(x.num || '✈️')}</span>`).join('<i>←</i>')}</div>` : '';
  return `<div class="card"><h3>✈️ הטיסה הבאה · ${next[2]}</h3><div class="row" style="align-items:flex-start"><div><b style="font-size:22px;direction:ltr;display:inline-block">${esc(next[0] || '')}</b><div class="muted">${when}</div>${left ? `<div style="color:var(--accent);font-weight:700">${left}</div>` : ''}</div></div>${route}
    <div class="grid2" style="margin-top:10px">${next[0] ? `<a class="btn secondary small" style="width:100%;text-decoration:none" href="${flightUrl(next[0])}" target="_blank">📡 מעקב חי</a>` : '<span></span>'}<button class="btn secondary small" style="width:100%" data-act="calendar">🔔 תזכורת</button></div>
    ${l.i < 0 && (hrs === null || hrs < 72) ? `<button class="btn small" style="margin-top:8px" data-act="airport" data-k="${l.dir === 'out' ? 'tlv' : 'abroad'}">🚗 איך מגיעים לשדה?</button>` : ''}</div>`;
}

function viewHome() {
  const t = S.trip, d = dest(), days = tripDays();
  const start = pd(days[0]), end = pd(days[days.length - 1]), now = today0();
  let big, small;
  const until = dayDiff(now, start);
  if (until > 1) { big = until; small = 'ימים לטיסה ✈️'; }
  else if (until === 1) { big = 'מחר'; small = 'טסים! 🧳'; }
  else if (until === 0) { big = 'היום'; small = 'טסים! ✈️'; }
  else if (now <= end) { big = `יום ${dayDiff(start, now) + 1}`; small = `מתוך ${days.length}`; }
  else { big = '👋'; small = 'ברוכים השבים! איך היה?'; }
  const todayIdx = days.indexOf(iso(now));
  const showDay = todayIdx >= 0 ? todayIdx : until > 0 ? 0 : -1;
  const packDone = S.packing.filter((x) => x.on).length;
  const hint = !isStandalone() && !S.ui.hideInstall && /iPhone|iPad|iPod/.test(navigator.userAgent)
    ? `<div class="install-hint"><span style="font-size:22px">📲</span><div><b>להוספה למסך הבית:</b> לוחצים על כפתור השיתוף <b>⬆️</b> למטה ואז על <b>"הוסף למסך הבית"</b>. ככה הכל נשמר ונפתח כמו אפליקציה.</div><button class="x" data-act="hide-install">✕</button></div>` : '';
  const w = S.weather && S.weather.days ? `<div class="card"><h3>🌤️ מזג האוויר ב${esc(d.city)} עכשיו</h3><div class="weather">${S.weather.days.map((x) => `<div class="wday"><div>${DAYS_HE[pd(x.t).getDay()].slice(0, 3)}</div><div class="wi">${WMO(x.c)}</div><b>${x.hi}°</b> <span class="muted">${x.lo}°</span></div>`).join('')}</div></div>`
    : d.temps ? `<div class="card"><h3>🌡️ מזג אוויר צפוי</h3><p class="muted" style="margin:0">ממוצע בחודש הטיסה: בסביבות ${d.temps[start.getMonth()]}° ביום</p></div>` : '';
  const dayCard = showDay >= 0 && S.itinerary[showDay] ? `<div class="card"><h3>${todayIdx >= 0 ? '📍 היום בתוכנית' : '🗓️ היום הראשון'}</h3>${S.itinerary[showDay].items.slice(0, 4).map((i) => `<div class="item ${i.done ? 'done' : ''}" style="padding:8px 0"><div class="time">${esc(i.time) || '•'}</div><div class="what"><b>${esc(i.title)}</b></div></div>`).join('') || '<p class="muted">אין עדיין פעילויות</p>'}<button class="btn secondary small" style="margin-top:8px" data-act="tab" data-tab="plan">ללו"ז המלא ←</button></div>` : '';
  return `<div class="view">${hint}
    <div class="hero"><div class="flag">${d.flag}</div><h2>${esc(d.city)}</h2>
      <div class="sub">${esc(d.country)}${d.country ? ' · ' : ''}${fmtD(days[0])}–${fmtD(days[days.length - 1])} · ${t.people} ${t.people === 1 ? 'נוסע' : 'נוסעים'}</div>
      <div class="count"><b>${big}</b><span>${small}</span></div></div>
    ${hlRow()}
    <div class="quick">
      <button data-act="docs-seg" data-k="docs"><span>🎫</span>כרטיסים</button>
      <button data-act="docs-seg" data-k="gallery"><span>📸</span>גלריה</button>
      <button data-act="taxi"><span>🚕</span>לנהג</button>
      <button data-act="nav-hotel"><span>🧭</span>למלון</button>
      <button data-act="tab" data-tab="money"><span>💸</span>הוצאות</button>
      <button data-act="guide" data-g="dict"><span>🗣️</span>מילון</button>
      <button data-act="money-seg" data-k="rest"><span>🍽️</span>מסעדה</button>
      <button data-act="sos"><span>🆘</span>חירום</button>
    </div>
    ${flightCard()}
    ${dayCard}
    ${(() => { const ps = places(), nv = ps.filter((p) => p.visited).length; return `<div class="card"><h3>📍 מקומות ששווה לבקר</h3><p class="muted" style="margin:0 0 10px">${nv ? `ביקרתם ב-${nv} מתוך ${ps.length} מקומות` : `${ps.length} מקומות מומלצים ב${esc(d.city)}`} · מדרגים, מצלמים וכותבים איך היה</p><div class="grid2"><button class="btn secondary small" style="width:100%" data-act="places-go">📍 למקומות</button><button class="btn small" style="width:100%" data-act="summary">📖 סיכום הטיול</button></div></div>`; })()}
    <div class="card" data-act="tab" data-tab="pack"><h3>🎒 רשימת ציוד</h3><div class="progress"><i style="width:${S.packing.length ? (packDone / S.packing.length) * 100 : 0}%"></i></div><p class="muted" style="margin:4px 0 0">ארזת ${packDone} מתוך ${S.packing.length} פריטים</p></div>
    ${w}
    <div class="card"><h3>📝 פתקים</h3><textarea data-bind="notes" placeholder="כל מה שרוצים לזכור: המלצות, קודים, מספרי טלפון... הכל נשמר אוטומטית">${esc(S.notes)}</textarea></div>
    ${FEEDBACK_ON ? '<button class="fb-link" data-act="feedback">💬 יש לך רעיון? מצאת באג? ספרו לי</button>' : ''}
  </div>`;
}

function viewPlan() {
  const used = new Set(S.itinerary.flatMap((d) => d.items.map((i) => i.title)));
  const ints = new Set(S.trip.interests);
  const ideas = (dest().attractions || []).filter((a) => !used.has(a[0])).sort((a, b) => (ints.has(b[1]) ? 1 : 0) - (ints.has(a[1]) ? 1 : 0));
  if (S.ui.plan === 'places') return `<div class="view">${planSeg()}${viewPlaces()}</div>`;
  return `<div class="view">${planSeg()}
    <div class="row" style="margin-bottom:6px"><p class="muted" style="margin:0">אפשר לערוך, למחוק, להזיז ולהוסיף הכל ✍️</p><button class="btn secondary small" style="flex:none" data-act="regen-plan">🔄 בנה מחדש</button></div>
    ${ideas.length ? `<details class="card"><summary style="font-weight:700;cursor:pointer">💡 עוד ${ideas.length} רעיונות שלא נכנסו ללו"ז</summary><div style="margin-top:10px">${ideas.map((a) => `<div class="item"><div class="what"><b>${esc(a[0])}</b><small>${tagLabel(a[1])}${a[3] ? ' · ' + esc(a[3]) : ''}</small></div><button class="btn secondary small" style="flex:none" data-act="idea" data-t="${esc(a[0])}" data-n="${esc(a[3])}">+ הוסף</button></div>`).join('')}</div></details>` : ''}
    ${S.itinerary.map((day, di) => `<div class="day"><div class="day-head"><h3>יום ${di + 1}</h3><span class="muted">${fmtDay(day.date)}</span></div>
      <div class="card">${day.items.map((it, ii) => `<div class="item ${it.done ? 'done' : ''}">
        <button class="check ${it.done ? 'on' : ''}" style="padding:0;border:0" data-act="it-done" data-d="${di}" data-i="${ii}"><span class="box">${it.done ? '✓' : ''}</span></button>
        <div class="time">${esc(it.time) || '•'}</div>
        <div class="what" data-act="it-edit" data-d="${di}" data-i="${ii}"><b>${esc(it.title)}</b>${it.note ? `<small>${esc(it.note)}</small>` : ''}</div>
        <div class="acts"><button data-act="nav-item" data-d="${di}" data-i="${ii}" aria-label="ניווט">📍</button><button data-act="it-up" data-d="${di}" data-i="${ii}" aria-label="למעלה">▲</button><button data-act="it-down" data-d="${di}" data-i="${ii}" aria-label="למטה">▼</button></div>
      </div>`).join('') || '<p class="muted" style="margin:0 0 6px">יום ריק – תוסיפו משהו 👇</p>'}
      <div class="add-line"><input class="time-in" type="time" id="t-${di}"><input id="a-${di}" placeholder="להוסיף פעילות..." enterkeyhint="done" data-enter="add-item" data-d="${di}"><button class="btn small" style="flex:none" data-act="add-item" data-d="${di}">+</button></div></div></div>`).join('')}
  </div>`;
}
const tagLabel = (k) => { const x = window.INTERESTS.find((i) => i[0] === k); return x ? x[1] + ' ' + x[2] : ''; };

function packCats() { return [...new Set(S.packing.map((x) => x.cat))]; }
function packCurCat() { const cats = packCats(), c = S.ui.packCat; return c && (cats.includes(c) || c === S.ui.packNewCat) ? c : (cats.includes('שלי') ? 'שלי' : cats[0] || 'שלי'); }
function viewPack() {
  const cats = packCats();
  const done = S.packing.filter((x) => x.on).length;
  const cur = packCurCat(), opts = cats.includes(cur) ? cats : [cur, ...cats];
  return `<div class="view">
    <div class="card"><div class="row"><div><b style="font-size:20px">${done}/${S.packing.length}</b> <span class="muted">ארוזים</span></div><button class="btn ghost small" style="flex:none" data-act="pack-reset">אפס סימונים</button></div><div class="progress"><i style="width:${S.packing.length ? (done / S.packing.length) * 100 : 0}%"></i></div></div>
    <div class="card"><div class="add-line" style="margin:0"><input id="pack-new" placeholder="להוסיף פריט משלך..." enterkeyhint="done" data-enter="pack-add"><button class="btn small" style="flex:none" data-act="pack-add">+</button></div>
      <div class="pack-cat-line"><span class="muted">לקטגוריה:</span><select id="pack-cat" data-act-change="pack-cat" aria-label="לאיזו קטגוריה להוסיף">${opts.map((c) => `<option value="${esc(c)}"${c === cur ? ' selected' : ''}>${esc(c)}</option>`).join('')}<option value="__new">➕ קטגוריה חדשה...</option></select></div></div>
    ${cats.map((c, ci) => `<div class="section-title pack-cat-h"><span>${esc(c)}</span><button class="cat-edit" data-act="pack-cat-edit" data-c="${ci}" aria-label="לשנות את שם הקטגוריה">✏️</button></div><div class="card">${S.packing.filter((x) => x.cat === c).map((x) => `<div class="check ${x.on ? 'on' : ''}"><button class="box" data-act="pack-tog" data-id="${x.id}">${x.on ? '✓' : ''}</button><span class="lbl" data-act="pack-tog" data-id="${x.id}">${esc(x.text)}</span><button class="del" data-act="pack-del" data-id="${x.id}">✕</button></div>`).join('')}</div>`).join('')}
  </div>`;
}

const docsSeg = () => `<div class="seg"><button class="${S.ui.docs !== 'gallery' ? 'on' : ''}" data-act="docs-seg" data-k="docs">🎫 מסמכים וטיסה</button><button class="${S.ui.docs === 'gallery' ? 'on' : ''}" data-act="docs-seg" data-k="gallery">📸 גלריה</button></div>`;
// ---------- highlights: Instagram-style circles of trip moments on the home screen ----------
const HL_EMOJI = ['🍕', '🏛️', '🤩', '🌅', '🛍️', '🍷', '☕', '🎉', '🏖️', '🚶', '❤️', '📸'];
function highlights() { if (!Array.isArray(S.highlights)) S.highlights = [{ id: uid(), name: 'אוכל', emoji: '🍕' }, { id: uid(), name: 'מקומות', emoji: '🏛️' }, { id: uid(), name: 'רגעים', emoji: '🤩' }]; return S.highlights; }
const hlById = (id) => highlights().find((h) => h.id === id);
const hlPhotos = (id) => PHOTOS.filter((p) => (p.hl || []).includes(id)).sort((a, b) => a.taken - b.taken);
function hlCover(h) { const ps = hlPhotos(h.id); return ps.find((p) => p.id === h.cover) || ps[0] || null; }
function hlRow() {
  const hs = highlights(), any = hs.some((h) => hlPhotos(h.id).length);
  return `<div class="hl-row">${hs.map((h) => { const c = hlCover(h); return `<button class="hl ${c ? '' : 'empty'}" data-act="hl-open" data-id="${h.id}"><span class="ring">${c ? `<img src="${c.thumb}" alt="">` : `<em>${h.emoji}</em>`}</span><b>${esc(h.name)}</b></button>`; }).join('')}<button class="hl add" data-act="hl-new" aria-label="היילייט חדש"><span class="ring"><em>+</em></span><b>חדש</b></button></div>${any ? '' : '<p class="hl-hint">✨ לוחצים על עיגול ומוסיפים את הרגעים הכי טובים מהטיול</p>'}`;
}
function openHlEdit(id, focusName) {
  const h = hlById(id); if (!h) return;
  const nm = $('#hl-name'); if (nm && nm.dataset.id === id && nm.value.trim()) h.name = nm.value.trim().slice(0, 24);
  const ps = hlPhotos(id), c = hlCover(h);
  sheet(`<h2>${h.emoji} ${esc(h.name)}</h2>
    <label>שם</label><input id="hl-name" data-id="${id}" value="${esc(h.name)}" maxlength="24" enterkeyhint="done" data-enter="hl-save" data-d="${id}">
    <div class="hl-emojis">${HL_EMOJI.map((e) => `<button class="${e === h.emoji ? 'on' : ''}" data-act="hl-emoji" data-id="${id}" data-e="${e}">${e}</button>`).join('')}</div>
    <div class="grid2"><label class="btn small hl-src">📷 מהטלפון<input type="file" accept="image/*" multiple hidden data-hl-photos="${id}"></label><button class="btn secondary small hl-src" data-act="hl-pick" data-id="${id}"${PHOTOS.length ? '' : ' disabled'}>🖼️ מהגלריה</button></div>
    ${ps.length ? `<div class="hl-grid">${ps.map((p) => `<div class="hl-th ${c && c.id === p.id ? 'cover' : ''}"><img src="${p.thumb}" alt="" data-act="hl-cover" data-id="${id}" data-p="${p.id}"><button class="x" data-act="hl-rm" data-id="${id}" data-p="${p.id}" aria-label="להוציא מההיילייט">✕</button></div>`).join('')}</div><p class="muted" style="font-size:13px;margin:0">${ps.length} תמונות · לוחצים על תמונה כדי שהיא תופיע בעיגול</p>`
      : '<p class="muted" style="text-align:center;margin:16px 0 4px">עוד אין כאן תמונות. אפשר להוסיף מהטלפון או מהגלריה של הטיול.</p>'}
    <button class="btn" style="margin-top:16px" data-act="hl-save" data-id="${id}">${ps.length ? '▶️ שמירה וצפייה' : 'שמירה'}</button>
    <button class="btn danger-text" style="margin-top:6px;background:none" data-act="hl-del" data-id="${id}">🗑️ מחיקת ההיילייט</button>`);
  if (focusName) setTimeout(() => { const i = $('#hl-name'); if (i) { i.focus(); i.select(); } }, 80);
}
function openHlPick(id) {
  const h = hlById(id); if (!h) return;
  const all = PHOTOS.slice().sort((a, b) => b.taken - a.taken);
  sheet(`<h2>🖼️ לבחור תמונות ל"${esc(h.name)}"</h2><div class="hl-grid">${all.map((p) => `<button class="hl-th pick ${(p.hl || []).includes(id) ? 'on' : ''}" data-act="hl-pick-tog" data-p="${p.id}"><img src="${p.thumb}" alt=""></button>`).join('')}</div>
    <button class="btn" style="margin-top:14px" data-act="hl-pick-save" data-id="${id}">שמירה</button>`);
}
async function hlSetPhoto(ph, id, on) { const a = new Set(ph.hl || []); on ? a.add(id) : a.delete(id); ph.hl = [...a]; await dbPut(ph, 'photos'); }
function openStory(id, start = 0) {
  const h = hlById(id), ps = hlPhotos(id); if (!h || !ps.length) return;
  closeStory();
  const c = hlCover(h), el = document.createElement('div'); el.className = 'story'; el.id = 'story';
  el.innerHTML = `<img class="st-bg" alt=""><div class="st-img"><img alt=""></div>
    <div class="st-bars">${ps.map(() => '<i><b></b></i>').join('')}</div>
    <div class="st-top"><span class="st-av">${c ? `<img src="${c.thumb}" alt="">` : h.emoji}</span><b>${esc(h.name)}</b><span class="st-date"></span><button class="st-edit" data-act="story-edit" data-id="${id}" aria-label="עריכה">✏️</button><button data-act="story-close" aria-label="סגירה">✕</button></div>
    <div class="st-cap"></div><button class="st-prev" aria-label="הקודמת"></button><button class="st-next" aria-label="הבאה"></button>`;
  document.body.appendChild(el);
  const DUR = 5000, bars = [...el.querySelectorAll('.st-bars b')];
  let idx = Math.min(start, ps.length - 1), url = '', t0 = 0, done = 0, held = false, downAt = 0, raf = 0;
  const show = () => {
    if (url) URL.revokeObjectURL(url);
    const p = ps[idx]; url = URL.createObjectURL(p.blob);
    el.querySelector('.st-img img').src = url; el.querySelector('.st-bg').src = p.thumb;
    el.querySelector('.st-cap').innerHTML = p.caption ? `<span>${esc(p.caption)}</span>` : '';
    el.querySelector('.st-date').textContent = new Date(p.taken).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });
    bars.forEach((b, i) => (b.style.width = i < idx ? '100%' : '0'));
    done = 0; t0 = performance.now();
  };
  const go = (d) => { const n = idx + d; if (n < 0) { idx = 0; show(); return; } if (n >= ps.length) { closeStory(); return; } idx = n; show(); };
  const tick = (now) => {
    if (el._dead) return;
    if (!held) done += now - t0; t0 = now;
    bars[idx].style.width = Math.min(100, (done / DUR) * 100) + '%';
    if (done >= DUR) go(1);
    raf = requestAnimationFrame(tick);
  };
  const down = () => { held = true; downAt = Date.now(); }, up = () => { held = false; };
  el.querySelector('.st-prev').addEventListener('click', () => { if (Date.now() - downAt < 350) go(-1); });
  el.querySelector('.st-next').addEventListener('click', () => { if (Date.now() - downAt < 350) go(1); });
  let y0 = null;
  el.addEventListener('pointerdown', (e) => { if (e.target.closest('.st-prev,.st-next')) down(); y0 = e.clientY; });
  el.addEventListener('pointerup', (e) => { up(); if (y0 != null && e.clientY - y0 > 90) closeStory(); y0 = null; });
  el.addEventListener('pointercancel', () => { up(); y0 = null; });
  el._close = () => { el._dead = true; cancelAnimationFrame(raf); if (url) URL.revokeObjectURL(url); el.classList.add('out'); setTimeout(() => el.remove(), 180); el.id = ''; };
  show(); raf = requestAnimationFrame(tick);
}
function closeStory() { const s = $('#story'); if (s) s._close(); }
function viewGallery() {
  const g = S.ui.gal || 'all';
  const list = PHOTOS.filter((p) => g === 'all' || (g === 'star' ? p.star : !p.star)).sort((a, b) => b.taken - a.taken);
  const groups = {};
  list.forEach((p) => { const k = iso(new Date(p.taken)); (groups[k] = groups[k] || []).push(p); });
  const days = tripDays();
  return `<div class="seg"><button class="${g === 'all' ? 'on' : ''}" data-act="gal" data-k="all">הכל (${PHOTOS.length})</button><button class="${g === 'star' ? 'on' : ''}" data-act="gal" data-k="star">⭐ חשובות</button><button class="${g === 'moments' ? 'on' : ''}" data-act="gal" data-k="moments">📸 רגעים</button></div>
    <label class="btn" style="margin:0 0 12px">➕ הוספת תמונות${g === 'star' ? ' חשובות' : ''}<input type="file" accept="image/*" multiple hidden data-photos></label>
    ${list.length ? Object.entries(groups).map(([k, ps]) => { const di = days.indexOf(k); return `<div class="section-title">${di >= 0 ? `יום ${di + 1} · ` : ''}${fmtDay(k)}</div><div class="gal-grid">${ps.map((p) => `<button class="gal" data-act="photo-open" data-id="${p.id}"><img src="${p.thumb}" alt="" loading="lazy">${p.star ? '<i>⭐</i>' : ''}</button>`).join('')}</div>`; }).join('')
      : `<div class="card" style="text-align:center"><div style="font-size:44px">📸</div><b>${g === 'star' ? 'עוד אין תמונות חשובות' : 'הגלריה ריקה'}</b><p class="muted">${g === 'star' ? 'צילום של קבלה, החניה, מספר החדר, תפריט...' : 'הרגעים הכי טובים מהטיול, מסודרים לפי ימים'}</p></div>`}
    <p class="muted" style="font-size:12px;text-align:center">התמונות שמורות רק באפליקציה. כדי לשמור תמונה גם בגלריה של הטלפון: פותחים אותה ← "שמירה / שיתוף"</p>`;
}

function connUI(dir) {
  const f = S.flight, arr = f[dir + 'Conn'] || [];
  return arr.map((c, i) => `<div class="conn"><div class="row" style="justify-content:space-between;align-items:center"><b>🔁 טיסת המשך ${arr.length > 1 ? i + 1 : ''}</b><button class="btn ghost small danger-text" style="flex:none;width:auto;padding:4px 10px" data-act="conn-del" data-k="${dir}" data-i="${i}">הסרה</button></div>
    <label>עצירה ב (עיר / שדה)</label><input data-bind="flight.${dir}Conn.${i}.via" value="${esc(c.via || '')}" placeholder="למשל: וינה">
    <label>מספר טיסת ההמשך</label><input data-bind="flight.${dir}Conn.${i}.num" value="${esc(c.num || '')}" placeholder="OS213" autocapitalize="characters">
    <label>מועד ההמראה מ${esc(c.via || 'העצירה')}</label><input type="datetime-local" data-bind="flight.${dir}Conn.${i}.time" value="${esc(c.time || '')}"></div>`).join('')
    + `<button class="btn ghost small conn-add" data-act="conn-add" data-k="${dir}">➕ יש קונקשן? הוספת טיסת המשך</button>`;
}
function viewDocs() {
  if (S.ui.docs === 'gallery') return `<div class="view">${docsSeg()}${viewGallery()}</div>`;
  const f = S.flight;
  const fld = (k, l, ph, type = 'text') => `<label>${l}</label><input type="${type}" data-bind="flight.${k}" value="${esc(f[k] || '')}" placeholder="${ph}">`;
  return `<div class="view">${docsSeg()}
    <div class="section-title">כרטיסים ומסמכים</div>
    <div class="card"><p class="muted" style="margin:0 0 10px">כרטיס עלייה למטוס, דרכון, הזמנת מלון, ביטוח... הקבצים נשמרים בטלפון ונפתחים גם בלי אינטרנט.</p>
      <div class="docs-grid">
        <label class="upload" style="margin:0"><b>📷</b>צילום / סריקה<input type="file" accept="image/*,application/pdf" multiple hidden data-file></label>
        ${DOCS.map((x) => `<button class="doc" data-act="doc-open" data-id="${x.id}">${x.type === 'img' ? `<img src="${x.thumb}" alt="">` : '📄'}<span>${esc(x.name)}</span></button>`).join('')}
      </div>
      <p class="muted" style="margin:12px 0 0;font-size:13px">💡 <b>לסריקה חדה:</b> באפליקציית "פתקים" לוחצים על 📎 ← "סריקת מסמכים", שומרים כ-PDF ומעלים לכאן. אפשר גם לעשות צילום מסך לכרטיס העלייה מאפליקציית חברת התעופה.</p></div>
    <div class="section-title">פרטי טיסה</div>
    <div class="card">
      ${fld('outNum', '🛫 מספר טיסה הלוך', 'LY2365')}${fld('outTime', 'מועד ההמראה', '', 'datetime-local')}
      ${connUI('out')}
      <div class="leg-sep"></div>
      ${fld('retNum', '🛬 מספר טיסה חזור', 'LY2366')}${fld('retTime', 'מועד ההמראה', '', 'datetime-local')}
      ${connUI('ret')}
      <div class="leg-sep"></div>
      ${fld('pnr', '🔖 מספר הזמנה (Booking number / PNR)', 'למשל: X7K2QP')}
      <p class="muted" style="font-size:12px;margin:4px 0 0">קוד של 6 אותיות ומספרים מאישור ההזמנה של חברת התעופה (נקרא גם "קוד הזמנה" או Booking reference). צריך אותו לצ'ק-אין ולשינויים בטיסה.</p>
      <div class="grid2" style="margin-top:12px"><button class="btn secondary small" style="width:100%" data-act="track">📡 מעקב חי</button><button class="btn secondary small" style="width:100%" data-act="calendar">🔔 תזכורת ביומן</button></div>
      <p class="muted" style="font-size:12px;margin:8px 0 0">"תזכורת ביומן" מוסיפה את כל הטיסות (כולל קונקשנים) ליומן של הטלפון עם התראה יום לפני ו-4 שעות לפני.</p>
    </div>
    <div class="section-title">איך מגיעים לשדה?</div>
    <div class="card"><p class="muted" style="margin:0 0 10px">רכב, רכבת, אוטובוס או מונית – עם שעת יציאה מחושבת לפי הטיסה.</p>
      <div class="grid2"><button class="btn secondary small" style="width:100%" data-act="airport" data-k="tlv">🇮🇱 מהבית לנתב״ג</button><button class="btn secondary small" style="width:100%" data-act="airport" data-k="abroad">${dest().flag} מהמלון לשדה</button></div></div>
    <div class="section-title">לינה</div>
    <div class="card">
      ${fld('hotel', 'שם המלון / הדירה', 'Hotel ...')}
      ${fld('address', 'כתובת (באנגלית / בשפה המקומית)', 'Street 1, City')}
      ${fld('hotelPhone', 'טלפון', '+36 ...', 'tel')}
      <div class="grid2"><div>${fld('checkin', 'צ\'ק-אין', '', 'date')}</div><div>${fld('checkout', 'צ\'ק-אאוט', '', 'date')}</div></div>
      <div class="grid2" style="margin-top:12px"><button class="btn secondary small" style="width:100%" data-act="taxi">🚕 הצג לנהג</button><button class="btn secondary small" style="width:100%" data-act="nav-hotel">🧭 ניווט למלון</button></div>
    </div>
    <div class="section-title">עוד</div>
    <div class="card"><textarea data-bind="flight.more" placeholder="השכרת רכב, מספר ביטוח, אנשי קשר...">${esc(f.more || '')}</textarea></div>
  </div>`;
}

const moneySeg = () => `<div class="seg"><button class="${S.ui.money !== 'rest' ? 'on' : ''}" data-act="money-seg" data-k="exp">💸 הוצאות וממיר</button><button class="${S.ui.money === 'rest' ? 'on' : ''}" data-act="money-seg" data-k="rest">🍽️ מחשבון מסעדה</button></div>`;
const num = (v) => parseFloat(String(v ?? '').replace(/,/g, '')) || 0;
function calcState() {
  const d = dest();
  if (!S.calc) S.calc = { bill: '', cur: d.currency, tip: d.tipPct ?? 10, incl: false, mode: 'equal', n: Math.max(people().length, S.trip.people || 1), items: {}, payer: 'me' };
  return S.calc;
}
const diners = () => { const c = calcState(), sk = c.skip || {}; return people().filter((p) => !sk[p.id]); };
function calcCompute() {
  const c = calcState(), ps = diners();
  const bill = num(c.bill), pct = c.incl ? 0 : num(c.tip);
  const tip = bill * pct / 100, grand = bill + tip;
  let rows = [], warn = '';
  if (c.mode === 'equal') {
    const n = Math.max(1, c.n), base = bill / n;
    rows = [{ name: n > 1 ? `כל אחד (${n} סועדים)` : 'הסכום', base, tip: base * pct / 100 }];
  } else {
    const sum = ps.reduce((a, p) => a + num(c.items[p.id]), 0), rest = bill - sum;
    if (rest < -0.01) warn = `ההזמנות יוצאות ${fmtN(-rest)} יותר מהחשבון – כדאי לבדוק`;
    const restEach = rest > 0 && ps.length ? rest / ps.length : 0;
    rows = ps.map((p) => { const base = num(c.items[p.id]) + restEach; return { id: p.id, name: p.name, base, tip: base * pct / 100 }; });
    if (rest > 0.01) warn = `${fmtN(rest)} לא שויכו לאף אחד (מנות משותפות?) – חולקו שווה בשווה`;
  }
  return { c, bill, pct, tip, grand, rows, warn };
}
function niceRound(x) { if (!x) return 0; const step = Math.max(1, Math.pow(10, Math.floor(Math.log10(x)) - 2)); return Math.ceil(x / step) * step; }
function calcResultHTML() {
  const { c, bill, pct, tip, grand, rows, warn } = calcCompute();
  if (!bill) return '<p class="muted" style="text-align:center;margin:0">מכניסים את הסכום שבחשבון ☝️</p>';
  const per = ilsPer(c.cur), sym = curSym(c.cur), money = (v) => `<span style="direction:ltr;display:inline-block">${fmtN(v)} ${sym}</span>`;
  const r = niceRound(grand);
  return `${rows.map((x) => `<div class="exp"><div><b>${esc(x.name)}</b><div class="muted" style="font-size:12px">${money(x.base)} + טיפ ${money(x.tip)}</div></div><div class="amt" style="font-size:18px">${money(x.base + x.tip)}<small>₪${fmtN((x.base + x.tip) * per, 0)}</small></div></div>`).join('')}
    ${warn ? `<p class="muted" style="font-size:13px;color:var(--accent)">⚠️ ${warn}</p>` : ''}
    <div class="facts" style="margin-top:12px"><div class="fact"><small>טיפ (${pct}%)</small><b>${money(tip)}</b></div><div class="fact"><small>סה"כ לשלם</small><b>${money(grand)}</b></div>
    <div class="fact wide"><small>בשקלים</small><b>₪${fmtN(grand * per, 0)}</b>${r > grand + 0.001 ? ` <span class="muted" style="font-size:13px">· אפשר לעגל ל-${money(r)}</span>` : ''}</div></div>`;
}
const personChip = (p, ctx, off) => `<button class="chip small-chip person-chip ${off ? 'off' : ''}" data-act="person-edit" data-id="${p.id}" data-ctx="${ctx}">${p.id === 'me' ? '🙋 ' : ''}${esc(p.name)} <span class="pen">✎</span></button>`;
function viewRestaurant() {
  const d = dest(), c = calcState(), ps = diners(), sk = c.skip || {};
  const tips = [0, 5, 10, 12.5, 15, 18, 20];
  return `<div class="card">
      <label style="margin-top:0">כמה יצא החשבון?</label>
      <div class="row"><input class="conv-amount" style="font-size:28px;padding:10px" inputmode="decimal" data-calc="bill" value="${esc(c.bill)}" placeholder="0">${curButton('calc', c.cur, 'flex:.7')}</div>
    </div>
    <div class="card"><h3>💁 כמה טיפ?</h3>
      <p class="muted" style="margin:0 0 10px;font-size:13px">ב${esc(d.city)}: ${esc(d.tipping)}</p>
      <label class="tog" style="margin-bottom:10px"><input type="checkbox" data-calc-chk="incl" ${c.incl ? 'checked' : ''}> השירות כבר כלול בחשבון (service charge)</label>
      ${c.incl ? '' : `<div class="chips">${tips.map((t) => `<button class="chip small-chip ${num(c.tip) === t ? 'on' : ''}" data-act="calc-tip" data-v="${t}">${t}%${t === d.tipPct ? ' ⭐' : ''}</button>`).join('')}</div>
      <div class="row" style="margin-top:8px"><span class="muted" style="flex:none">אחר:</span><input inputmode="decimal" data-calc="tip" value="${esc(c.tip)}" style="max-width:90px"><span style="flex:none">%</span></div>`}
    </div>
    <div class="card"><h3>👥 איך מתחלקים?</h3>
      <div class="row" style="flex-wrap:wrap;gap:6px;margin-bottom:10px"><span class="muted" style="flex:none">מי אוכל:</span>${people().map((p) => personChip(p, 'calc', sk[p.id])).join('')}<button class="chip small-chip" style="border-style:dashed" data-act="person-add" data-ctx="calc">+ להוסיף</button></div>
      <p class="muted" style="font-size:12px;margin:-4px 0 10px">לוחצים על שם כדי לשנות, להוציא מהחשבון או למחוק</p>
      <div class="seg"><button class="${c.mode === 'equal' ? 'on' : ''}" data-act="calc-mode" data-k="equal">שווה בשווה</button><button class="${c.mode === 'items' ? 'on' : ''}" data-act="calc-mode" data-k="items">כל אחד מה שהזמין</button></div>
      ${c.mode === 'equal' ? `<div class="stepper" style="margin:4px 0"><button data-act="calc-n" data-d="1">+</button><b>${c.n}</b><button data-act="calc-n" data-d="-1">−</button></div><p class="muted" style="text-align:center;margin:0">סועדים</p>`
      : `${ps.map((p) => `<div class="row" style="margin-bottom:8px"><button class="diner-name" data-act="person-edit" data-id="${p.id}" data-ctx="calc">${esc(p.name)} <span class="pen">✎</span></button><input inputmode="decimal" data-calc-item="${p.id}" value="${esc(c.items[p.id] || '')}" placeholder="כמה הזמין/ה"></div>`).join('') || '<p class="muted">אף אחד לא מסומן כסועד – לוחצים על שם למעלה</p>'}
         <p class="muted" style="font-size:12px;margin:8px 0 0">מנות משותפות? משאירים אותן בחוץ – מה שלא שויך יתחלק שווה בשווה. הטיפ מתחלק לפי כמה כל אחד הזמין.</p>`}
    </div>
    <div class="section-title">כמה כל אחד משלם</div>
    <div class="card" id="calc-res">${calcResultHTML()}</div>
    <div class="card">
      ${c.mode === 'equal' && ps.length > 1 ? `<select data-calc-sel="payer" style="margin-bottom:8px">${ps.map((p) => `<option value="${p.id}" ${p.id === c.payer ? 'selected' : ''}>שילם/ה את כל החשבון: ${esc(p.name)}</option>`).join('')}</select>` : ''}
      <button class="btn" data-act="calc-save">💾 לרשום בהוצאות</button>
      <button class="btn ghost" data-act="calc-clear" style="margin-top:4px">ניקוי</button>
    </div>`;
}

function viewMoney() {
  if (S.ui.money === 'rest') return `<div class="view">${moneySeg()}${viewRestaurant()}</div>`;
  const d = dest();
  const cur = S.conv.cur || d.currency;
  const per = ilsPer(cur);
  const amt = parseFloat(String(S.conv.amt).replace(/,/g, '')) || 0;
  const toILS = S.conv.dir === 'toILS';
  const result = toILS ? amt * per : amt / per;
  const sym = curSym;
  // quick table
  const nice = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000, 1000000];
  const rows = nice.filter((n) => n * per >= 3 && n * per <= 3000).slice(0, 8);
  const upd = S.rates ? new Date(S.rates.at) : null;
  const total = S.expenses.reduce((s, e) => s + e.amt * ilsPer(e.cur), 0);
  const ps = people();
  return `<div class="view">${moneySeg()}
    <div class="card">
      ${curButton('conv', cur)}
      <input class="conv-amount" inputmode="decimal" data-conv value="${esc(S.conv.amt)}" placeholder="0">
      <div style="text-align:center" class="muted">${toILS ? `${esc(curName(cur))} ← שקלים` : `שקלים ← ${esc(curName(cur))}`}</div>
      <button class="swap" data-act="conv-swap" aria-label="החלף כיוון">⇅</button>
      <div class="conv-result" id="conv-res">${toILS ? '₪' : sym(cur)} ${fmtN(result)}</div>
      <p class="muted" style="text-align:center;margin:4px 0 0;font-size:13px">1 ${cur} = ₪${fmtN(per, 4)} · ${upd ? 'עודכן ' + upd.toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'שער משוער – יתעדכן כשיהיה אינטרנט'}
      · <a href="#" data-act="rates-refresh" style="color:var(--sky)">רענון</a></p>
    </div>
    <div class="section-title">מעקב הוצאות</div>
    <div class="card">
      <div class="row" style="flex-wrap:wrap;gap:6px;margin-bottom:10px"><span class="muted" style="flex:none">מי בטיול:</span>${ps.map((p) => personChip(p, 'exp')).join('')}<button class="chip small-chip" style="border-style:dashed" data-act="person-add" data-ctx="exp">+ להוסיף</button></div>
      <div class="total"><span>סה"כ הוצאות</span><span style="direction:ltr">₪${fmtN(total, 0)}</span></div>
      <div class="row" style="margin-top:12px"><input id="exp-amt" inputmode="decimal" placeholder="סכום" style="flex:.6">${curButton('exp', d.currency, 'flex:.8')}<input type="hidden" id="exp-cur" value="${d.currency}"></div>
      ${ps.length > 1 ? `<div class="row" style="margin-top:8px"><select id="exp-who">${ps.map((p) => `<option value="${p.id}" ${p.id === S.ui.lastWho ? 'selected' : ''}>שילם/ה: ${esc(p.name)}</option>`).join('')}</select><label class="tog"><input type="checkbox" id="exp-personal"> רק שלו/ה</label></div>` : ''}
      <div class="add-line"><input id="exp-desc" placeholder="על מה? (קפה, מונית...)" enterkeyhint="done" data-enter="exp-add"><button class="btn small" style="flex:none" data-act="exp-add">+</button></div>
      <div style="margin-top:8px">${S.expenses.slice().reverse().map((e) => `<div class="exp"><div><b>${esc(e.desc || 'הוצאה')}</b><div class="muted" style="font-size:12px">${fmtDay(e.date)}${ps.length > 1 ? ` · ${esc(personName(e.who))}${e.personal ? ' (אישי)' : ''}` : ''}</div></div><div class="row" style="flex:none;gap:4px"><div class="amt">₪${fmtN(e.amt * ilsPer(e.cur), 0)}${e.cur !== 'ILS' ? `<small>${fmtN(e.amt)} ${e.cur}</small>` : ''}</div><button class="del" style="color:var(--muted);width:30px;height:30px" data-act="exp-del" data-id="${e.id}">✕</button></div></div>`).join('') || '<p class="muted">עוד לא נרשמו הוצאות</p>'}</div>
    </div>
    ${ps.length > 1 ? (() => { const B = balances(), max = Math.max(1, ...B.bal.map((x) => x.paid)); return `<div class="section-title">השוואה – מי הוציא כמה</div>
    <div class="card">${B.bal.map((x, i) => `<div class="cmp"><div class="row"><b>${esc(x.name)}</b><span style="direction:ltr;flex:none;font-weight:700">₪${fmtN(x.paid, 0)}</span></div><div class="bar"><i style="width:${(x.paid / max) * 100}%;background:${APP_COLORS[i % APP_COLORS.length]}"></i></div></div>`).join('')}
      <p class="muted" style="margin:10px 0 0;font-size:13px">הוצאות משותפות: ₪${fmtN(B.shared, 0)} · חלק של כל אחד: ₪${fmtN(B.share, 0)}</p></div>
    <div class="section-title">איך מתחשבנים</div>
    <div class="card">${B.moves.length ? B.moves.map((m) => `<div class="tip"><span class="e">💸</span><span><b>${esc(m[0])}</b> מעביר/ה ל<b>${esc(m[1])}</b> <b style="color:var(--accent);direction:ltr;display:inline-block">₪${fmtN(m[2], 0)}</b></span></div>`).join('') : '<p class="muted" style="margin:0">הכל מאוזן – אף אחד לא חייב לאף אחד 🤝</p>'}</div>`; })() : ''}
    <div class="section-title">טבלה מהירה – ${esc(curName(cur))}</div>
    <div class="card"><table class="rate-table">${rows.map((n) => `<tr><td>${fmtN(n, 0)} ${sym(cur)}</td><td>₪${fmtN(n * per, n * per < 10 ? 2 : 0)}</td></tr>`).join('')}</table></div>
  </div>`;
}

const APP_COLORS = ['#ff6b4a', '#1f6feb', '#18a058', '#8e44ad', '#e67e22', '#16a3b8', '#d63384'];
const appStore = (n) => `itms-apps://search.itunes.apple.com/WebObjects/MZSearch.woa/wa/search?media=software&term=${encodeURIComponent(n.split('/')[0].trim())}`;
function viewGuide() {
  const d = dest(), g = S.ui.guide;
  const seg = `<div class="seg"><button class="${g === 'know' ? 'on' : ''}" data-act="guide" data-g="know">💡 חשוב לדעת</button><button class="${g === 'apps' ? 'on' : ''}" data-act="guide" data-g="apps">📱 אפליקציות</button><button class="${g === 'dict' ? 'on' : ''}" data-act="guide" data-g="dict">🗣️ מילון</button></div>`;
  let body = '';
  if (g === 'know') {
    body = `<div class="card"><div class="facts">
        <div class="fact"><small>מטבע</small><b>${esc(curName(d.currency))} (${d.currency})</b></div>
        <div class="fact"><small>שפה</small><b>${esc(d.lang)}</b></div>
        <div class="fact wide"><small>🔌 שקע חשמל</small><b>${esc(d.plug)}</b></div>
        <div class="fact wide"><small>🆘 חירום</small><b>${esc(d.emergency)}</b></div>
        <div class="fact wide"><small>💁 טיפים במסעדות</small><b>${esc(d.tipping)}</b></div>
      </div></div>
      ${d.tips.length ? `<div class="section-title">טיפים ל${esc(d.city)}</div><div class="card">${d.tips.map((x) => `<div class="tip"><span class="e">👉</span><span>${esc(x)}</span></div>`).join('')}</div>` : ''}
      ${window.LANDMARKS[S.trip.dest] ? (() => { const L = window.LANDMARKS[S.trip.dest]; return `<p class="muted" style="font-size:12px;text-align:center;margin:4px 0 10px">📷 ברקע: ${esc(L.name)} · צילום: <a href="${esc(L.url)}" target="_blank" style="color:inherit">${esc(L.by)}</a> · ${esc(L.lic)}</p>`; })() : ''}
      ${d.custom ? '<div class="card"><p class="muted" style="margin:0">ליעד שבחרת אין לי עדיין טיפים מוכנים. אפשר לכתוב כאן למטה מה שתגלו 👇</p></div>' : ''}
      <div class="section-title">לפני כל טיסה</div><div class="card">${window.GENERAL_TIPS.map((x) => `<div class="tip"><span class="e">✅</span><span>${esc(x)}</span></div>`).join('')}</div>
      <div class="section-title">הטיפים שלי</div><div class="card"><textarea data-bind="myTips" placeholder="מה למדתם בדרך...">${esc(S.myTips || '')}</textarea></div>`;
  } else if (g === 'apps') {
    const row = (a, i) => `<div class="app-row"><div class="app-ic" style="background:${APP_COLORS[i % APP_COLORS.length]}">${esc(a[0][0])}</div><div class="grow"><b>${esc(a[0])}</b><div class="muted">${esc(a[1])}</div></div><a href="${appStore(a[0])}">הורדה</a></div>`;
    body = (d.apps.length ? `<div class="section-title">מומלצות ב${esc(d.country || d.city)}</div><div class="card">${d.apps.map(row).join('')}</div>` : '') +
      `<div class="section-title">חובה לכל טיול</div><div class="card">${window.GENERAL_APPS.map((a, i) => row(a, i + 3)).join('')}</div>`;
  } else {
    const ph = d.phrases.concat(S.phrasesMine.map((p) => [p[0], p[1], p[2] || '', true]));
    body = `${d.custom ? '<p class="muted">ליעד הזה מוצגות מילים באנגלית. אפשר להוסיף מילים בשפה המקומית למטה.</p>' : ''}
      <div class="card">${ph.map((p, i) => `<div class="phrase"><div class="grow"><div class="he">${esc(p[0])}</div><div class="loc">${esc(p[1])}</div>${p[2] ? `<div class="pr">${esc(p[2])}</div>` : ''}</div>
        ${p[3] ? `<button class="del" style="color:var(--muted);width:30px" data-act="ph-del" data-i="${i - d.phrases.length}">✕</button>` : ''}
        <button class="speak" data-act="speak" data-t="${esc(p[1])}">🔊</button></div>`).join('')}</div>
      <div class="section-title">להוסיף מילה משלי</div>
      <div class="card"><input id="ph-he" placeholder="בעברית"><div style="height:8px"></div><input id="ph-loc" placeholder="בשפה המקומית"><div style="height:8px"></div><input id="ph-pr" placeholder="איך מבטאים (לא חובה)"><button class="btn secondary" style="margin-top:10px" data-act="ph-add">הוספה למילון</button></div>`;
  }
  return `<div class="view">${seg}${body}</div>`;
}

const VIEWS = { home: ['בית', '🏠', viewHome], plan: ['לו"ז', '🗓️', viewPlan], pack: ['ציוד', '🎒', viewPack], docs: ['מסמכים', '🎫', viewDocs], money: ['כסף', '💱', viewMoney], guide: ['מדריך', '🧭', viewGuide] };
const TITLES = { home: (d) => (S.trip.name ? `היי ${esc(S.trip.name)} 👋` : `הטיול ל${esc(d.city)}`), plan: () => (S.ui.plan === 'places' ? 'מקומות ששווה לבקר' : 'הלו"ז שלי'), summary: () => 'סיכום הטיול 📖', pack: () => 'רשימת ציוד', docs: () => 'מסמכים וכרטיסים', money: () => 'כסף ומטבע', guide: (d) => `מדריך ${esc(d.city)}` };

// faint landmark photo of the chosen destination, behind everything
function setBackdrop() {
  const k = OB ? OB.data.dest : S.trip && S.trip.dest;
  const url = k && window.LANDMARKS && window.LANDMARKS[k] ? `landmarks/${k}.jpg` : '';
  const el = $('#bgimg'); if (!el || el.dataset.k === url) return;
  el.dataset.k = url; el.classList.remove('on');
  if (!url) { el.style.backgroundImage = 'none'; return; }
  const im = new Image(); im.onload = () => { el.style.backgroundImage = `url(${url})`; el.classList.add('on'); }; im.src = url;
}

// logo + name, always visible at the top
const BRAND = `<button class="brand" data-act="tab" data-tab="home" aria-label="ראש שקט – לעמוד הבית"><img class="brand-ic" src="icons/roshaket-180.png?v=2" alt=""><img class="brand-name" src="img/logo-name.png" alt="roshaket"></button>`;

function render() {
  const root = $('#app');
  setBackdrop();
  if (OB) { root.innerHTML = renderOnboarding(); $('#tabbar').classList.add('hidden'); return; }
  if (!S.trip) { startOnboarding(false); return; }
  const d = dest(), tab = S.ui.tab in VIEWS || S.ui.tab === 'summary' ? S.ui.tab : 'home';
  const y = tab === render.lastTab ? window.scrollY : 0;
  const nTrips = Object.keys(S.trips || {}).length + 1;
  root.innerHTML = `<header class="topbar">${BRAND}<span class="grow"></span><button class="trip-pill" data-act="trips" aria-label="החלפת טיול">${d.flag} <b>${esc(d.city)}</b>${nTrips > 1 ? `<i>${nTrips}</i>` : ''}<span>▾</span></button><button class="icon-btn" data-act="settings" aria-label="הגדרות"><span class="gear">⚙️</span></button></header>
    <div class="page-title"><h1>${TITLES[tab](d)}</h1></div>${tab === 'summary' ? viewSummary() : VIEWS[tab][2]()}`;
  const tb = $('#tabbar'); tb.classList.remove('hidden');
  tb.innerHTML = `<div class="tabbar-inner">${Object.entries(VIEWS).map(([k, v]) => `<button class="tab ${k === tab || (tab === 'summary' && k === 'plan') ? 'active' : ''}" data-act="tab" data-tab="${k}" ${k === tab ? 'aria-current="page"' : ''}><span class="ti" aria-hidden="true">${v[1]}</span>${v[0]}</button>`).join('')}</div>`;
  window.scrollTo(0, y); render.lastTab = tab;
}

// ---------- sheets ----------
function sheet(html) {
  closeSheet();
  const bg = document.createElement('div'); bg.className = 'sheet-bg'; bg.id = 'sheet';
  bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  bg.addEventListener('click', (e) => { if (e.target === bg) closeSheet(); });
  document.body.appendChild(bg);
}
// ---------- feedback (arrives by email via Web3Forms; queued while offline) ----------
const FB_KINDS = [['bug', '🐞 באג'], ['idea', '💡 רעיון'], ['other', '💬 אחר']];
function openFeedback(keep = {}) {
  const k = S.ui.fbk || 'idea';
  sheet(`<h2>💬 ספרו לי</h2>
    <p class="muted" style="margin-top:0">רעיון, באג או סתם מחשבה – ההודעה מגיעה ישר אליי ועוזרת לשפר את האפליקציה 🙏</p>
    <div class="seg">${FB_KINDS.map(([x, l]) => `<button class="${k === x ? 'on' : ''}" data-act="fb-kind" data-k="${x}" aria-pressed="${k === x}">${l}</button>`).join('')}</div>
    <label for="fb-msg">${k === 'bug' ? 'מה קרה?' : k === 'idea' ? 'מה הרעיון?' : 'מה רצית לספר?'}</label>
    <textarea id="fb-msg" rows="5" placeholder="${k === 'bug' ? 'באיזה מסך, מה עשית, ומה ציפית שיקרה?' : k === 'idea' ? 'מה היה עוזר לך בטיול?' : 'כתבו כאן...'}">${esc(keep.m || '')}</textarea>
    <label for="fb-contact">איך אפשר לחזור אליך? (לא חובה)</label>
    <input id="fb-contact" value="${esc(keep.c || '')}" placeholder="אינסטגרם / מייל / טלפון">
    <p class="muted" style="font-size:12px">נשלחים רק מה שכתבת, מספר הגרסה וסוג המכשיר – בלי פרטי הטיול.</p>
    <button class="btn" data-act="fb-send">📩 שליחה</button>
    <button class="btn ghost" data-act="close-sheet">סגירה</button>`);
}
function devName() {
  const u = navigator.userAgent, m = (re) => (u.match(re) || [])[1];
  if (/iPhone|iPad/.test(u)) return (/iPad/.test(u) ? 'iPad' : 'iPhone') + ' · iOS ' + (m(/OS (\d+[_\d]*)/) || '').replace(/_/g, '.');
  if (/Android/.test(u)) return 'Android ' + (m(/Android ([\d.]+)/) || '') + (m(/; ([^;)]+) Build/) ? ' · ' + m(/; ([^;)]+) Build/) : '');
  return /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : 'מחשב';
}
const fbQueue = () => { try { return JSON.parse(localStorage.getItem('rs-fb-q') || '[]'); } catch (e) { return []; } };
let fbBusy = false;
async function flushFeedback() {
  if (!FEEDBACK_ON || fbBusy) return false;
  fbBusy = true; let ok = true;
  try {
    for (const it of fbQueue()) {
      try {
        // form-encoded body = a "simple" request, no CORS preflight
        const r = await fetch(FEEDBACK_URL, { method: 'POST', body: new URLSearchParams({ kind: it.kind, msg: it.msg, contact: it.contact || '', dev: it.dev, ver: String(it.ver), app: it.app, at: it.at }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.ok) throw new Error('send');
        localStorage.setItem('rs-fb-q', JSON.stringify(fbQueue().filter((x) => x.id !== it.id)));
      } catch (e) { ok = false; break; }
    }
  } finally { fbBusy = false; }
  return ok;
}
async function sendFeedback() {
  const msg = ($('#fb-msg').value || '').trim(), contact = ($('#fb-contact').value || '').trim();
  if (msg.length < 3) { toast('כתבו כמה מילים 🙂'); return; }
  const kind = Object.fromEntries(FB_KINDS)[S.ui.fbk || 'idea'];
  const q = fbQueue(); q.push({ id: uid(), kind, msg: msg.slice(0, 4000), contact: contact.slice(0, 200), ver: APP_VERSION, app: STANDALONE ? 'מסך הבית' : 'דפדפן', dev: devName(), at: new Date().toLocaleString('he-IL') });
  localStorage.setItem('rs-fb-q', JSON.stringify(q));
  closeSheet(); toast('שולח...');
  toast((await flushFeedback()) ? 'תודה! ההודעה נשלחה 🙏' : 'אין חיבור כרגע – ההודעה תישלח לבד כשיחזור אינטרנט');
}
function closeSheet() { const s = $('#sheet'); if (s) s.remove(); }

function openTaxi() {
  const f = S.flight;
  if (!f.address && !f.hotel) { S.ui.tab = 'docs'; render(); toast('קודם צריך להוסיף את כתובת המלון'); return; }
  const el = document.createElement('div'); el.className = 'taxi'; el.id = 'taxi';
  el.innerHTML = `<div class="t1">Please take me to · בבקשה קח אותי ל</div><div class="t2">${esc(f.hotel || '')}</div><div class="t3">${esc(f.address || '')}</div>${f.hotelPhone ? `<div class="t3" style="margin-top:14px">☎ ${esc(f.hotelPhone)}</div>` : ''}<button class="btn" style="margin-top:40px" data-act="close-taxi">סגירה</button>`;
  document.body.appendChild(el);
}
// ---------- getting to the airport ----------
const hm = (d) => d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
const gdir = (from, to, mode) => `https://www.google.com/maps/dir/?api=1${from ? '&origin=' + encodeURIComponent(from) : ''}&destination=${encodeURIComponent(to)}&travelmode=${mode}`;
const RAIL = () => window.RAIL_STATIONS.filter((x) => x[0] !== window.TLV.rail).slice().sort((a, b) => a[1].localeCompare(b[1], 'he'));
const railUrl = (from, to, d) => `https://www.rail.co.il/?page=routePlanSearchResults&fromStation=${from}&toStation=${to}&date=${iso(d)}&hours=${String(d.getHours()).padStart(2, '0')}&minutes=${String(d.getMinutes()).padStart(2, '0')}&scheduleType=2`;
function apInfo(k) {
  const f = S.flight, d = dest(), T = window.TLV;
  if (k === 'tlv') return { k, title: '🛫 מהבית לנתב״ג', fromKey: 'homeAddr', from: f.homeAddr || '', fromLbl: 'יוצאים מ... (כתובת)', fromPh: 'למשל: הרצל 10, רמת גן', to: T.en, toHe: 'נתב״ג – טרמינל 3', flight: f.outTime, num: f.outNum, earlyKey: 'earlyTlv', early: +(f.earlyTlv || 3), driveKey: 'driveTlv', drive: +(f.driveTlv || 60), il: true };
  const ap = (window.AIRPORTS || {})[S.trip.dest] || ['', `${d.custom ? (S.trip.custom && S.trip.custom.city) || d.city : d.city} airport`];
  return { k, title: `🛬 מהמלון לשדה ב${d.city}`, fromKey: 'address', from: f.address || f.hotel || '', fromLbl: 'כתובת המלון / הדירה', fromPh: 'Street 1, City', to: f.apAbroad || ap[1], apDef: ap[1], code: ap[0], toHe: `שדה התעופה${ap[0] ? ' ' + ap[0] : ''}`, flight: f.retTime, num: f.retNum, earlyKey: 'earlyAbroad', early: +(f.earlyAbroad || 2.5), driveKey: 'driveAbroad', drive: +(f.driveAbroad || 45), il: false };
}
function apTimes(x) {
  if (!x.flight) return null;
  const fl = new Date(x.flight), arrive = new Date(fl - x.early * 3600e3), leave = new Date(arrive - x.drive * 60e3);
  return { fl, arrive, leave };
}
function openAirport(k, keepScroll) {
  const x = apInfo(k), tm = apTimes(x), f = S.flight;
  const modes = x.il ? [['car', '🚗 רכב'], ['train', '🚆 רכבת'], ['bus', '🚌 אוטובוס'], ['taxi', '🚕 מונית']] : [['taxi', '🚕 מונית'], ['bus', '🚌 תחב״צ'], ['car', '🚗 רכב']];
  const mode = modes.some((m) => m[0] === S.ui.apMode) ? S.ui.apMode : modes[0][0];
  const chips = (key, vals, cur, fmt) => `<div class="chips ap-chips">${vals.map((v) => `<button class="chip ${+cur === v ? 'on' : ''}" data-act="ap-set" data-k="${k}" data-f="${key}" data-v="${v}">${fmt(v)}</button>`).join('')}</div>`;
  const when = tm ? tm.fl.toLocaleString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  const head = tm ? `<div class="ap-flight">✈️ <b style="direction:ltr;display:inline-block">${esc(x.num || 'הטיסה')}</b> · ${when}</div>`
    : `<div class="ap-flight warn">💡 כדי לחשב מתי לצאת, צריך להוסיף את מועד ההמראה ב"מסמכים" ← פרטי טיסה</div>`;
  const arriveBox = tm ? `<div class="ap-time"><small>להגיע לשדה עד</small><b>${hm(tm.arrive)}</b>${chips(x.earlyKey, x.il ? [2.5, 3, 3.5] : [2, 2.5, 3], x.early, (v) => `${v} ש׳ לפני`)}</div>` : '';
  const leaveBox = tm ? `<div class="ap-time leave"><small>⏰ לצאת ב</small><b>${hm(tm.leave)}</b><span class="muted" style="font-size:13px">זמן נסיעה משוער:</span>${chips(x.driveKey, [20, 30, 45, 60, 90, 120], x.drive, (v) => v < 60 ? `${v} דק׳` : `${v / 60 === 1 ? 'שעה' : v / 60 + ' ש׳'}`)}
    <button class="btn secondary small" style="margin-top:8px" data-act="ap-remind" data-k="${k}">🔔 תזכורת ביומן לצאת בזמן</button></div>` : '';
  let body = '';
  if (mode === 'car') {
    body = leaveBox + `<div class="grid2"><a class="btn small" style="width:100%;text-decoration:none" target="_blank" href="${x.il ? `https://waze.com/ul?ll=${window.TLV.lat},${window.TLV.lon}&navigate=yes` : `https://waze.com/ul?q=${encodeURIComponent(x.to)}&navigate=yes`}">🧭 Waze</a><a class="btn secondary small" style="width:100%;text-decoration:none" target="_blank" href="${gdir(x.from, x.to, 'driving')}">🗺️ Google Maps</a></div>
      <p class="muted ap-tip">💡 ${x.il ? 'ביום הטיסה Waze יראה את הפקקים בזמן אמת – כדאי לבדוק שוב לפני היציאה. חניה ארוכה בנתב״ג: כדאי להזמין מקום מראש באתר רשות שדות התעופה.' : 'רכב שכור? צריך להחזיר אותו לפני הצ׳ק-אין – כדאי להוסיף חצי שעה לזמן הנסיעה.'}</p>`;
  } else if (mode === 'train') {
    const st = window.RAIL_STATIONS.find((s0) => s0[0] === +f.railFrom);
    const trainBy = tm ? new Date(tm.arrive - 10 * 60e3) : null;
    const day = trainBy ? trainBy.getDay() : -1, h = trainBy ? trainBy.getHours() : 0;
    const shabbat = trainBy && ((day === 5 && h >= 15) || (day === 6 && h < 21));
    body = `<label>תחנת יציאה</label><div class="row"><select data-bind="flight.railFrom" data-ap="${k}"><option value="">בחירת תחנה...</option>${RAIL().map((s0) => `<option value="${s0[0]}" ${+f.railFrom === s0[0] ? 'selected' : ''}>${esc(s0[1])}</option>`).join('')}</select><button class="btn secondary small" style="flex:none;width:auto" data-act="ap-near">📍 הכי קרובה</button></div>
      ${shabbat ? '<div class="ap-flight warn">⚠️ הטיסה יוצאת בשבת – ביום שישי אחה״צ ובשבת אין רכבות. כדאי לבחור מונית או רכב.</div>' : ''}
      ${trainBy ? `<div class="ap-time"><small>רכבת שמגיעה לנתב״ג עד</small><b>${hm(trainBy)}</b><span class="muted" style="font-size:13px">התחנה נמצאת בטרמינל 3 – מהרציף לדלפקים כ-10 דקות</span></div>` : ''}
      <a class="btn ${st && trainBy ? '' : 'disabled'}" style="text-decoration:none;margin-top:8px" target="_blank" ${st && trainBy ? `href="${railUrl(st[0], window.TLV.rail, trainBy)}"` : 'aria-disabled="true"'}>🚆 לוח זמנים ברכבת ישראל</a>
      ${!st ? '<p class="muted ap-tip">בוחרים תחנה, והקישור יפתח את אתר רכבת ישראל עם כל הרכבות שמגיעות לנתב״ג בזמן.</p>' : `<a class="btn secondary small" style="text-decoration:none;margin-top:8px" target="_blank" href="${gdir(x.from, st[1] + ' תחנת רכבת', 'transit')}">🧭 איך מגיעים לתחנה ${esc(st[1])}</a>`}`;
  } else if (mode === 'bus') {
    body = `${tm ? `<p class="muted ap-tip" style="margin:0 0 10px">🕐 בגוגל מפות לוחצים על "יציאה עכשיו" ← "הגעה עד" ← <b>${hm(tm.arrive)}</b>, ומקבלים את הקו שמגיע בזמן.</p>` : ''}
      <div class="grid2"><a class="btn small" style="width:100%;text-decoration:none" target="_blank" href="${gdir(x.from, x.to, 'transit')}">🗺️ Google Maps</a>${x.il ? `<a class="btn secondary small" style="width:100%;text-decoration:none" target="_blank" href="https://moovitapp.com/?to=${encodeURIComponent(window.TLV.name)}&tll=${window.TLV.lat}_${window.TLV.lon}&lang=he">🚌 Moovit</a>` : `<a class="btn secondary small" style="width:100%;text-decoration:none" target="_blank" href="https://moovitapp.com/?to=${encodeURIComponent(x.to)}&lang=he">🚌 Moovit</a>`}</div>
      <p class="muted ap-tip">💡 ${x.il ? 'גוגל מפות ומוביט משלבים רכבות ואוטובוסים יחד ומראים את הדרך הכי מהירה מהכתובת שלך.' : 'ברוב הערים יש רכבת או אוטובוס ישיר לשדה (Airport Express) – זול בהרבה ממונית.'}</p>`;
  } else {
    body = leaveBox + (x.il ? `<p class="muted ap-tip">🚕 כדאי להזמין מונית מראש ליום הטיסה (באפליקציות כמו Gett או Yango) ${tm ? `לשעה <b>${hm(tm.leave)}</b>` : ''}. בלילה ובחגים יש תוספת תעריף.</p>`
      : `<button class="btn small" data-act="ap-taxi" data-k="${k}">🚕 הצג לנהג: לשדה התעופה</button><p class="muted ap-tip">💡 אפליקציות מוניות נפוצות בחו״ל: Uber, Bolt, Free Now. כדאי להזמין מהמלון כמה דקות לפני שעת היציאה.</p>`);
  }
  const sc = keepScroll && $('#sheet .sheet') ? $('#sheet .sheet').scrollTop : 0;
  sheet(`<h2>${x.title}</h2>${head}
    <label>${x.fromLbl}</label><input data-bind="flight.${x.fromKey}" value="${esc(x.from)}" placeholder="${x.fromPh}">
    ${x.il ? '' : `<label>שדה התעופה</label><input data-bind="flight.apAbroad" value="${esc(S.flight.apAbroad || '')}" placeholder="${esc(x.apDef)}">`}
    ${arriveBox}
    <div class="seg" style="margin-top:12px">${modes.map(([m, l]) => `<button class="${m === mode ? 'on' : ''}" data-act="ap-mode" data-k="${k}" data-v="${m}">${l}</button>`).join('')}</div>
    ${body}
    <button class="btn ghost" style="margin-top:10px" data-act="close-sheet">סגירה</button>`);
  if (sc) $('#sheet .sheet').scrollTop = sc;
}
function nearestStation() {
  if (!navigator.geolocation) { toast('אין גישה למיקום'); return; }
  toast('מחפש את התחנה הקרובה...');
  navigator.geolocation.getCurrentPosition((p) => {
    const { latitude: la, longitude: lo } = p.coords, R = window.RAIL_STATIONS.filter((x) => x[0] !== window.TLV.rail);
    const d2 = (s0) => (s0[2] - la) ** 2 + ((s0[3] - lo) * Math.cos(la * Math.PI / 180)) ** 2;
    const best = R.slice().sort((a, b) => d2(a) - d2(b))[0];
    S.flight.railFrom = String(best[0]); save(); openAirport('tlv', true); toast('התחנה הכי קרובה: ' + best[1]);
  }, () => toast('לא הצלחתי לקבל מיקום – אפשר לבחור מהרשימה'), { timeout: 10000, maximumAge: 600000 });
}
function remindLeave(k) {
  const x = apInfo(k), tm = apTimes(x);
  if (!tm) { toast('קודם צריך למלא את מועד ההמראה'); return; }
  const p2 = (n) => String(n).padStart(2, '0'), d = tm.leave;
  const local = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
  shareIcs(icsWrap([icsEvent(local, x.drive, `🚗 לצאת ל${x.toHe}`, `${x.num ? 'טיסה ' + x.num + ' · ' : ''}להגיע לשדה עד ${hm(tm.arrive)}`, [['-PT30M', 'עוד חצי שעה יוצאים לשדה – דרכון, טלפון, מטען 🧳'], ['PT0M', 'הגיע הזמן לצאת לשדה ✈️']])]), 'leave-for-airport.ics');
}
function openTaxiTo(k) {
  const x = apInfo(k);
  const el = document.createElement('div'); el.className = 'taxi'; el.id = 'taxi';
  el.innerHTML = `<div class="t1">Please take me to the airport · בבקשה קח אותי לשדה התעופה</div><div class="t2">✈️ ${esc(x.to)}</div>${x.code ? `<div class="t3">${esc(x.code)}</div>` : ''}<button class="btn" style="margin-top:40px" data-act="close-taxi">סגירה</button>`;
  document.body.appendChild(el);
}
function openSOS() {
  const d = dest();
  sheet(`<h2>🆘 חירום ב${esc(d.city)}</h2>
    <div class="card"><div class="facts"><div class="fact wide"><small>מספר חירום מקומי</small><b style="font-size:20px">${esc(d.emergency)}</b></div></div>
    ${(String(d.emergency).match(/\d{3,4}/g) || []).slice(0, 3).map((n) => `<a class="btn" style="margin-top:10px;text-decoration:none" href="tel:${n}">📞 התקשר ${n}</a>`).join('')}</div>
    <div class="card"><b>מוקד החירום של משרד החוץ (24/7)</b><p class="muted" style="margin:4px 0 10px">לישראלים שנמצאים בחו"ל בשעת חירום</p><a class="btn secondary" style="text-decoration:none" href="tel:+97225303155">📞 ‎+972-2-530-3155</a></div>
    <p class="muted" style="font-size:13px">כדאי לשמור גם את מספר הטלפון של חברת הביטוח בלשונית "מסמכים".</p>
    <button class="btn ghost" data-act="close-sheet">סגירה</button>`);
}
function openSettings() {
  sheet(`<h2>⚙️ הגדרות</h2>
    <div class="card"><button class="btn secondary" data-act="edit-trip">✏️ עריכת פרטי הטיול</button>
    <p class="muted" style="margin:10px 0 0;font-size:13px">יעד, תאריכים, מספר נוסעים ומה מחפשים</p></div>
    <div class="card"><h3>🌙 מצב תצוגה</h3><div class="seg" style="margin:0">${[['auto', 'אוטומטי'], ['light', '☀️ יום'], ['dark', '🌙 לילה']].map(([k, l]) => `<button class="${(S.ui.theme || 'auto') === k ? 'on' : ''}" data-act="theme" data-k="${k}">${l}</button>`).join('')}</div></div>
    <div class="card"><h3>🧭 אפליקציית ניווט</h3><div class="seg" style="margin:0">${[['', 'לשאול'], ['apple', 'Apple'], ['google', 'Google'], ['waze', 'Waze']].map(([k, l]) => `<button class="${(S.ui.mapApp || '') === k ? 'on' : ''}" data-act="map-set" data-k="${k}">${l}</button>`).join('')}</div></div>
    <div class="card"><h3>♿ נגישות</h3>
      <label style="margin-top:0">גודל טקסט</label><div class="seg" style="margin:0 0 12px">${[[1, 'רגיל'], [1.12, 'גדול'], [1.25, 'גדול מאוד']].map(([k, l]) => `<button class="${(S.ui.fs || 1) === k ? 'on' : ''}" data-act="a11y-fs" data-k="${k}" aria-pressed="${(S.ui.fs || 1) === k}">${l}</button>`).join('')}</div>
      <div class="row" style="margin-bottom:10px"><div><b>ניגודיות גבוהה</b><p class="muted" style="margin:2px 0 0;font-size:13px">טקסט כהה יותר, מסגרות ובלי תמונת רקע</p></div><button class="btn small ${S.ui.contrast ? '' : 'secondary'}" style="flex:none" data-act="a11y-tog" data-k="contrast" aria-pressed="${!!S.ui.contrast}">${S.ui.contrast ? 'פעיל' : 'כבוי'}</button></div>
      <div class="row"><div><b>פחות אנימציות</b><p class="muted" style="margin:2px 0 0;font-size:13px">בלי תנועות ומעברים</p></div><button class="btn small ${S.ui.motion ? '' : 'secondary'}" style="flex:none" data-act="a11y-tog" data-k="motion" aria-pressed="${!!S.ui.motion}">${S.ui.motion ? 'פעיל' : 'כבוי'}</button></div>
      <p class="muted" style="font-size:12px;margin:10px 0 0">הגדלה בצביטה כבויה כדי שהמסך לא יקפוץ. בתמונות ובכרטיסים אפשר עדיין להגדיל עם שתי אצבעות או בלחיצה כפולה.</p></div>
    <div class="card"><div class="row"><div><h3 style="margin:0">💡 חלונית "הידעתם?"</h3><p class="muted" style="margin:2px 0 0;font-size:13px">טיפ או עובדה מעניינת בכל פתיחה</p></div><button class="btn small ${S.ui.dykOff ? 'secondary' : ''}" style="flex:none" data-act="dyk-set">${S.ui.dykOff ? 'כבוי' : 'פעיל'}</button></div></div>
    <div class="card"><h3>👥 טסים ביחד?</h3><p class="muted" style="margin:0 0 10px">שולחים את כל הטיול למי שטס איתך, והוא/היא מקבל/ת הכל מוכן.</p>
      <div class="grid2"><button class="btn" data-act="share-open">⬆️ שיתוף הטיול</button><label class="btn secondary" style="margin:0">📥 קבלת טיול מחבר<input type="file" accept="application/json,.json" hidden data-recv></label></div></div>
    <div class="card"><h3>💾 גיבוי</h3><p class="muted" style="margin:0 0 10px">כל המידע שמור רק בטלפון הזה. אפשר לשמור קובץ גיבוי ולשחזר ממנו, למשל במכשיר אחר.</p>
      <div class="grid2"><button class="btn secondary" data-act="export">שמירת גיבוי</button><label class="btn secondary" style="margin:0">שחזור<input type="file" accept="application/json,.json" hidden data-import></label></div></div>
    <div class="card"><div class="grid2"><button class="btn secondary" data-act="trips">🧳 הטיולים שלי</button><button class="btn secondary" data-act="trip-new">➕ טיול חדש</button></div>
      <button class="btn ghost danger-text" style="margin-top:6px" data-act="trip-del" data-id="${S.curTrip}">🗑️ מחיקת הטיול הזה</button></div>
    ${FEEDBACK_ON ? `<div class="card"><h3>💬 רעיון? באג? הערה?</h3><p class="muted" style="margin:0 0 10px">ההודעה מגיעה ישר למי שבנה את האפליקציה.</p><button class="btn" data-act="feedback">📩 שליחת הודעה</button></div>` : ''}
    <div class="set-logo"><img src="img/logo-mark.png" alt=""><img class="lw" src="img/logo-word.png" alt="Roshaket"></div>
    <p class="muted" style="text-align:center;font-size:12px"><span data-act="ver-tap">ראש שקט · גרסה ${APP_VERSION}</span> · עובד גם בלי אינטרנט · הפרטים שלך נשארים במכשיר (נשלחת רק ספירה אנונימית של כניסות)<br>תמונות הרקע: Wikimedia Commons · <a href="https://github.com/carmelbd/Roshaket/blob/main/landmarks/CREDITS.md" target="_blank" style="color:inherit">קרדיטים</a></p>`);
}
function editItem(di, ii) {
  const it = S.itinerary[di].items[ii];
  sheet(`<h2>עריכת פעילות</h2>
    <label>שעה</label><input type="time" id="e-time" value="${esc(it.time)}">
    <label>מה עושים</label><input id="e-title" value="${esc(it.title)}">
    <label>הערה</label><input id="e-note" value="${esc(it.note)}" placeholder="כתובת, מחיר, הזמנה...">
    <label>להעביר ליום</label><select id="e-day">${S.itinerary.map((d, i) => `<option value="${i}" ${i === di ? 'selected' : ''}>יום ${i + 1} · ${fmtDay(d.date)}</option>`).join('')}</select>
    <button class="btn" style="margin-top:18px" data-act="it-save" data-d="${di}" data-i="${ii}">שמירה</button>
    <button class="btn ghost danger-text" style="margin-top:6px" data-act="it-del" data-d="${di}" data-i="${ii}">🗑️ מחיקת הפעילות</button>`);
}
function insertSorted(items, item) {
  if (!item.time) { items.push(item); return; }
  const idx = items.findIndex((x) => x.time && x.time > item.time);
  // keep last-day "to airport" style entries (no time) at the end
  if (idx === -1) { const lastNoTime = items.length && !items[items.length - 1].time && items.length > 1 ? items.length - 1 : items.length; items.splice(lastNoTime, 0, item); }
  else items.splice(idx, 0, item);
}
async function openDoc(id) {
  const doc = DOCS.find((x) => x.id === id); if (!doc) return;
  const url = URL.createObjectURL(doc.blob);
  const el = document.createElement('div'); el.className = 'viewer'; el.id = 'viewer';
  el.innerHTML = `<div class="vbar"><button data-act="close-viewer">✕ סגירה</button><button data-act="doc-rename" data-id="${id}">✏️ שם</button>${doc.type === 'pdf' ? `<a href="${url}" target="_blank" style="color:#fff;font-weight:700">פתיחה ↗</a>` : ''}<button data-act="doc-del" data-id="${id}">🗑️</button></div>
    <div class="vbody">${doc.type === 'img' ? `<img src="${url}" alt="">` : `<iframe src="${url}"></iframe>`}</div>`;
  el.dataset.url = url;
  document.body.appendChild(el); enablePinch(el.querySelector('.vbody img'));
}
function openPhoto(id) {
  const ph = PHOTOS.find((x) => x.id === id); if (!ph) return;
  const url = URL.createObjectURL(ph.blob);
  const el = document.createElement('div'); el.className = 'viewer'; el.id = 'viewer'; el.dataset.url = url;
  el.innerHTML = `<div class="vbar"><button data-act="close-viewer">✕</button><button data-act="photo-star" data-id="${id}">${ph.star ? '⭐ חשובה' : '☆ חשובה'}</button><button data-act="photo-hl" data-id="${id}">✨ להיילייט</button><button data-act="photo-share" data-id="${id}">⬆️ שמירה / שיתוף</button><button data-act="photo-del" data-id="${id}">🗑️</button></div>
    <div class="vbody" style="background:#000"><img src="${url}" alt=""></div>
    <div style="padding:10px 14px calc(var(--safe-bottom) + 12px)"><input id="ph-caption" data-id="${id}" value="${esc(ph.caption)}" placeholder="✍️ להוסיף כיתוב..." style="background:#1c2028;color:#fff;border-color:#333"><div style="color:#9aa3b2;font-size:12px;margin-top:6px;text-align:center">${new Date(ph.taken).toLocaleString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</div></div>`;
  document.body.appendChild(el); enablePinch(el.querySelector('.vbody img'));
}
// pinch / double-tap zoom inside the photo & ticket viewer (the rest of the app doesn't zoom)
function enablePinch(img) {
  if (!img) return;
  let sc = 1, x = 0, y = 0, st = null, lastTap = 0;
  const apply = (anim) => { img.style.transition = anim ? 'transform .2s' : 'none'; img.style.transform = `translate(${x}px,${y}px) scale(${sc})`; };
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  img.style.touchAction = 'none';
  img.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) { st = { m: 'pinch', d: dist(e.touches), sc }; return; }
    if (e.touches.length !== 1) return;
    const now = Date.now();
    if (now - lastTap < 300) { sc = sc > 1 ? 1 : 2.5; x = y = 0; apply(true); lastTap = 0; st = null; return; }
    lastTap = now; st = { m: 'pan', px: e.touches[0].clientX, py: e.touches[0].clientY, x, y };
  }, { passive: true });
  img.addEventListener('touchmove', (e) => {
    if (!st) return; e.preventDefault();
    if (st.m === 'pinch' && e.touches.length === 2) sc = Math.min(5, Math.max(1, st.sc * dist(e.touches) / st.d));
    else if (st.m === 'pan' && sc > 1) { x = st.x + e.touches[0].clientX - st.px; y = st.y + e.touches[0].clientY - st.py; }
    apply(false);
  }, { passive: false });
  img.addEventListener('touchend', (e) => {
    if (e.touches.length === 1 && st && st.m === 'pinch') { st = { m: 'pan', px: e.touches[0].clientX, py: e.touches[0].clientY, x, y }; return; }
    if (!e.touches.length) { if (sc < 1.05) { sc = 1; x = y = 0; apply(true); } st = null; }
  });
}
// no page zoom: pinch and double-tap don't enlarge the app (iOS ignores user-scalable=no, so block its gesture events)
['gesturestart', 'gesturechange', 'gestureend'].forEach((t) => document.addEventListener(t, (e) => e.preventDefault(), { passive: false }));
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 && !e.target.closest('.vbody img')) e.preventDefault(); }, { passive: false });
function closeViewer() { const v = $('#viewer'); if (v) { URL.revokeObjectURL(v.dataset.url); v.remove(); } }

async function exportBackup() {
  saveNow();
  const allDocs = await dbAll('docs'), allPhotos = await dbAll('photos');
  const docs = await Promise.all(allDocs.map((d) => new Promise((res) => { const r = new FileReader(); r.onload = () => res({ ...d, blob: undefined, data: r.result }); r.readAsDataURL(d.blob); })));
  const photos = await Promise.all(allPhotos.map((d) => new Promise((res) => { const r = new FileReader(); r.onload = () => res({ ...d, blob: undefined, data: r.result }); r.readAsDataURL(d.blob); })));
  const blob = new Blob([JSON.stringify({ app: 'trip-pocket', state: S, docs, photos })], { type: 'application/json' });
  const name = `trip-backup-${iso(new Date())}.json`;
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'גיבוי טיול' }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function importBackup(file) {
  try {
    const j = JSON.parse(await file.text());
    if (j.app !== 'trip-pocket' || !j.state) throw new Error('bad');
    if (!await ask({ title: 'לשחזר מהגיבוי?', text: 'כל המידע הנוכחי באפליקציה יוחלף במה שבקובץ.', ok: 'שחזור', icon: '💾', danger: false })) return;
    S = Object.assign(blank(), j.state); migrate(); saveNow();
    for (const st of ['docs', 'photos']) for (const d of await dbAll(st)) await dbDel(d.id, st);
    for (const d of j.docs || []) { const blob = await (await fetch(d.data)).blob(); const o = { ...d, blob }; delete o.data; await dbPut(o); }
    for (const d of j.photos || []) { const blob = await (await fetch(d.data)).blob(); const o = { ...d, blob }; delete o.data; await dbPut(o, 'photos'); }
    await loadDocs(); applyTheme();
    closeSheet(); render(); toast('שוחזר בהצלחה ✓');
  } catch (e) { toast('הקובץ לא תקין'); }
}

// ---------- places worth visiting (rating, review, photos) ----------
function places() {
  if (!Array.isArray(S.places)) {
    const d = dest(), ints = new Set(S.trip.interests || []);
    S.places = d.custom ? [] : (d.attractions || []).slice().sort((a, b) => (ints.has(b[1]) ? 1 : 0) - (ints.has(a[1]) ? 1 : 0))
      .map((a) => ({ id: uid(), name: a[0], tag: a[1], note: a[3] || '', sugg: true, visited: false, stars: 0, review: '', at: 0 }));
  }
  return S.places;
}
const placePhotos = (id) => PHOTOS.filter((p) => p.place === id).sort((a, b) => a.taken - b.taken);
const tagEmoji = (k) => { const x = window.INTERESTS.find((i) => i[0] === k); return x ? x[1] : '📍'; };
const starsHTML = (n, act, id, big) => `<span class="stars ${big ? 'big' : ''}" role="group" aria-label="דירוג ${n || 0} מתוך 5">${[1, 2, 3, 4, 5].map((i) => act ? `<button data-act="${act}" data-id="${id || ''}" data-n="${i}" class="${i <= n ? 'on' : ''}" aria-label="${i} כוכבים">★</button>` : `<i class="${i <= n ? 'on' : ''}">★</i>`).join('')}</span>`;
const planSeg = () => `<div class="seg"><button class="${S.ui.plan !== 'places' ? 'on' : ''}" data-act="plan-seg" data-k="plan">🗓️ לו"ז</button><button class="${S.ui.plan === 'places' ? 'on' : ''}" data-act="plan-seg" data-k="places">📍 מקומות</button></div>`;
function placeCard(p) {
  const ph = placePhotos(p.id);
  return `<div class="card place ${p.visited ? 'visited' : ''}">
    <div class="place-top" data-act="place-open" data-id="${p.id}">
      <div class="place-ic">${ph[0] ? `<img src="${ph[0].thumb}" alt="">` : tagEmoji(p.tag)}</div>
      <div class="what"><b>${esc(p.name)}</b>${p.visited ? `<small>${p.stars ? starsHTML(p.stars) : 'ביקרנו ✓ · עוד לא דירגתם'}</small>` : `<small>${esc(p.note || tagLabel(p.tag))}</small>`}${p.visited && p.review ? `<q>${esc(p.review)}</q>` : ''}</div>
    </div>
    ${ph.length > 1 ? `<div class="place-strip">${ph.slice(1, 8).map((x) => `<img src="${x.thumb}" alt="" data-act="photo-open" data-id="${x.id}">`).join('')}</div>` : ''}
    <div class="place-acts">
      ${p.visited ? `<button data-act="place-open" data-id="${p.id}">✍️ ${p.stars ? 'הביקורת שלי' : 'לדרג'}</button>` : `<button class="go" data-act="place-visit" data-id="${p.id}">✓ ביקרנו</button>`}
      <label>📷 תמונות<input type="file" accept="image/*" multiple hidden data-place-photos="${p.id}"></label>
      <button data-act="place-nav" data-id="${p.id}">📍 ניווט</button>
    </div></div>`;
}
function viewPlaces() {
  const ps = places(), f = S.ui.plf || 'all', nv = ps.filter((p) => p.visited).length;
  const list = ps.filter((p) => f === 'all' || (f === 'done' ? p.visited : !p.visited));
  return `<div class="card summary-cta" data-act="summary"><div><b>📖 סיכום הטיול</b><small>המקומות, הביקורות, הרגעים מהגלריה והכסף – בעמוד אחד יפה לשיתוף</small></div><span>←</span></div>
    <div class="seg"><button class="${f === 'all' ? 'on' : ''}" data-act="plf" data-k="all">הכל (${ps.length})</button><button class="${f === 'want' ? 'on' : ''}" data-act="plf" data-k="want">💭 רוצים</button><button class="${f === 'done' ? 'on' : ''}" data-act="plf" data-k="done">✓ ביקרנו (${nv})</button></div>
    <div class="card"><div class="add-line" style="margin:0"><input id="pl-new" placeholder="להוסיף מקום משלכם..." enterkeyhint="done" data-enter="place-add"><button class="btn small" style="flex:none" data-act="place-add">+</button></div></div>
    ${list.map(placeCard).join('') || `<div class="card" style="text-align:center"><div style="font-size:40px">📍</div><b>${f === 'done' ? 'עוד לא סימנתם מקומות שביקרתם' : 'אין כאן מקומות'}</b><p class="muted">${f === 'done' ? 'לוחצים "✓ ביקרנו" ליד מקום, נותנים כוכבים וכותבים איך היה' : 'מוסיפים מקום למעלה ✍️'}</p></div>`}`;
}
function placeSheet(id) {
  const p = places().find((x) => x.id === id); if (!p) return;
  const ph = placePhotos(id);
  sheet(`<h2>${tagEmoji(p.tag)} ${esc(p.name)}</h2>
    <label class="tog" style="margin:4px 0 12px"><input type="checkbox" id="pl-visited" ${p.visited ? 'checked' : ''}> ✓ ביקרנו כאן</label>
    <label>איך היה?</label><div style="text-align:center;margin:4px 0 6px">${starsHTML(p.stars, 'place-star', id, true)}</div>
    <label>הביקורת שלנו</label><textarea id="pl-review" placeholder="מה היה מיוחד? שווה את הזמן? טיפ למי שמגיע?">${esc(p.review)}</textarea>
    <label>📸 תמונות מהמקום</label>
    ${ph.length ? `<div class="gal-grid" style="margin-bottom:8px">${ph.map((x) => `<button class="gal" data-act="photo-open" data-id="${x.id}"><img src="${x.thumb}" alt=""></button>`).join('')}</div>` : ''}
    <label class="btn secondary" style="margin:0">➕ הוספת תמונות<input type="file" accept="image/*" multiple hidden data-place-photos="${id}"></label>
    <details style="margin-top:12px"><summary class="muted" style="cursor:pointer">✏️ שם והערה</summary><label>שם המקום</label><input id="pl-name" value="${esc(p.name)}"><label>הערה / כתובת</label><input id="pl-note" value="${esc(p.note)}"></details>
    <button class="btn" style="margin-top:16px" data-act="place-save" data-id="${id}">שמירה</button>
    <div class="grid2" style="margin-top:6px"><button class="btn ghost" data-act="place-nav" data-id="${id}">📍 ניווט</button><button class="btn ghost danger-text" data-act="place-del" data-id="${id}">🗑️ הסרה</button></div>`);
}

// ---------- trip summary ----------
const PURL = {};
const purl = (p) => PURL[p.id] || (PURL[p.id] = URL.createObjectURL(p.blob));
function summaryData() {
  const d = dest(), days = tripDays(), ps = places();
  const visited = ps.filter((p) => p.visited).sort((a, b) => (b.stars - a.stars) || ((a.at || 0) - (b.at || 0)));
  const moments = PHOTOS.filter((p) => !p.star).sort((a, b) => a.taken - b.taken);
  const total = S.expenses.reduce((s, e) => { const v = e.amt * ilsPer(e.cur); return s + (isFinite(v) ? v : 0); }, 0);
  const best = visited.find((p) => p.stars >= 4) || null;
  const cover = (best && placePhotos(best.id)[0]) || visited.map((p) => placePhotos(p.id)[0]).find(Boolean) || moments.find((p) => p.caption) || moments[0] || null;
  const k = S.trip.dest, bg = window.LANDMARKS && window.LANDMARKS[k] ? `landmarks/${k}.jpg` : 'img/plane.jpg';
  const dayRows = days.map((date, di) => {
    const it = (S.itinerary[di] ? S.itinerary[di].items : []).filter((i) => i.done).map((i) => i.title);
    const pl = visited.filter((p) => p.at && iso(new Date(p.at)) === date).map((p) => p.name);
    const nph = moments.filter((p) => iso(new Date(p.taken)) === date).length;
    return { di, date, things: [...new Set([...pl, ...it])], nph };
  }).filter((r) => r.things.length || r.nph);
  return { d, days, visited, moments, total, best, cover, bg, dayRows };
}
// one markup for the in-app page and the shared file; img(photo, px) gives the picture url
function summaryBody(x, img, file) {
  const d = x.d, r = S.review || {}, names = people().map((p) => p.name), days = x.days, we = names.length > 1;
  const coverUrl = x.cover ? img(x.cover, 1200) : x.bg;
  const sec = (ic, t) => `<div class="sum-sec"><span>${ic}</span>${t}</div>`;
  const tile = (ic, v, l) => `<div><i>${ic}</i><b>${v}</b><span>${l}</span></div>`;
  let h = `<div class="sum-cover" style="background-image:url('${coverUrl}')"><div class="sum-badge">✈️ roshaket · סיכום טיול</div><div class="sum-cover-in">
      <div class="sum-kicker">${d.flag} ${we ? 'הטיול שלנו' : 'הטיול שלי'} ל</div><h2>${esc(d.city)}</h2>
      <div class="sub">${fmtD(days[0])}–${fmtD(days[days.length - 1])} · ${days.length} ימים${d.country ? ' · ' + esc(d.country) : ''}</div>
      ${we ? `<div class="sum-people">${names.map((n) => `<span>${esc(n)}</span>`).join('')}</div>` : ''}
      ${r.stars ? `<div class="sum-stars" aria-label="דירוג ${r.stars} מתוך 5">${'★'.repeat(r.stars)}<span>${'★'.repeat(5 - r.stars)}</span></div>` : ''}</div></div>
    <div class="sum-stats">${tile('🗓️', days.length, 'ימים')}${tile('📍', x.visited.length, 'מקומות')}${tile('📸', x.moments.length, 'רגעים')}${tile('💸', x.total ? '₪' + fmtN(x.total, 0) : '–', 'הוצאות')}</div>`;
  if (file) {
    if (r.text) h += `<div class="sum-review"><div class="q">”</div><p>${esc(r.text)}</p>${names.length ? `<small>— ${names.map(esc).join(we ? ', ' : '')}</small>` : ''}</div>`;
    if (r.best || r.tip) h += `<div class="sum-hl">${r.best ? `<div><i>🏆</i><small>הרגע הכי טוב</small><b>${esc(r.best)}</b></div>` : ''}${r.tip ? `<div><i>💡</i><small>טיפ למי שטס אחרינו</small><b>${esc(r.tip)}</b></div>` : ''}</div>`;
  } else {
    h += `<div class="card sum-edit"><h3>✍️ איך היה?</h3><div style="text-align:center;margin-bottom:8px">${starsHTML(r.stars || 0, 'trip-star', '', true)}</div>
      <textarea data-bind="review.text" placeholder="במשפט או שניים – איך היה הטיול?">${esc(r.text)}</textarea>
      <label>🏆 הרגע הכי טוב</label><input data-bind="review.best" value="${esc(r.best)}" placeholder="למשל: השקיעה על הדנובה">
      <label>💡 טיפ למי שטס אחרינו</label><input data-bind="review.tip" value="${esc(r.tip)}" placeholder="למשל: להזמין את הפרלמנט מראש"></div>`;
  }
  if (x.best) {
    const bp = placePhotos(x.best.id)[0];
    const cap = `<small>🏆 המקום הכי שווה</small><h3>${esc(x.best.name)}</h3>${starsHTML(x.best.stars)}`;
    h += `<div class="sum-best">${bp ? `<div class="ph" style="background-image:url('${img(bp, 1000)}')"><div class="cap">${cap}</div></div>` : `<div class="in nophoto">${cap}</div>`}${x.best.review ? `<div class="in"><div class="sum-quote">${esc(x.best.review)}</div></div>` : ''}</div>`;
  }
  if (x.visited.length) {
    const medal = ['🥇', '🥈', '🥉'];
    h += sec('📍', 'איפה היינו') + x.visited.map((p, i) => {
      const ph = placePhotos(p.id), m = p.stars && i < 3 ? `<em class="medal">${medal[i]}</em>` : '';
      return `<div class="card sum-place"><div class="pic">${ph[0] ? `<img class="main" src="${img(ph[0], 400)}" alt="">` : `<div class="main ic">${tagEmoji(p.tag)}</div>`}${m}</div><div class="txt"><b>${esc(p.name)}</b>${p.stars ? `<div>${starsHTML(p.stars)}</div>` : ''}${p.review ? `<p>${esc(p.review)}</p>` : ''}${ph.length > 1 ? `<div class="place-strip">${ph.slice(1, 5).map((q) => `<img src="${img(q, 300)}" alt="">`).join('')}</div>` : ''}</div></div>`;
    }).join('');
  } else if (!file) h += `<div class="card" style="text-align:center"><b>📍 עוד אין מקומות בסיכום</b><p class="muted" style="margin:6px 0 10px">מסמנים "✓ ביקרנו", נותנים כוכבים ומוסיפים תמונות</p><button class="btn secondary small" data-act="places-go">למקומות ←</button></div>`;
  if (x.moments.length) {
    const c = x.moments.length, n = c >= 9 ? 9 : c >= 6 ? 6 : c >= 3 ? 3 : c;
    h += sec('📸', 'רגעים מהטיול') + `<div class="sum-collage ${n < 3 ? 'c' + n : ''}">${x.moments.slice(0, n).map((p, i) => `<figure${file ? '' : ` data-act="photo-open" data-id="${p.id}"`}><img src="${img(p, i ? 400 : 900)}" alt="">${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ''}</figure>`).join('')}</div>`;
  }
  if (x.dayRows.length) {
    h += sec('🗓️', 'יום אחרי יום') + `<div class="card"><div class="sum-tl">${x.dayRows.map((rw) => `<div class="sum-tl-d"><b>יום ${rw.di + 1} · ${fmtDay(rw.date)}</b><div>${rw.things.map(esc).join(' · ')}${rw.nph ? `${rw.things.length ? ' · ' : ''}<span class="muted">📸 ${rw.nph} תמונות</span>` : ''}</div></div>`).join('')}</div></div>`;
  }
  if (S.expenses.length) {
    const b = balances(), mx = Math.max(1, ...b.bal.map((p) => p.paid)), top = S.expenses.slice().sort((a, c) => c.amt * ilsPer(c.cur) - a.amt * ilsPer(a.cur)).slice(0, 3);
    h += sec('💸', 'הכסף') + `<div class="card sum-money"><div class="tot"><span>סה"כ הוצאות</span><b>₪${fmtN(x.total, 0)}</b><small>בערך ₪${fmtN(x.total / days.length, 0)} ליום${we ? ` · ₪${fmtN(x.total / names.length, 0)} לאדם` : ''}</small></div>
      ${b.bal.length > 1 ? b.bal.map((p) => `<div class="who"><span>${esc(p.name)}</span><span>₪${fmtN(p.paid, 0)}</span></div><div class="sum-bar"><i style="width:${Math.round((p.paid / mx) * 100)}%"></i></div>`).join('') : ''}
      <div class="tops">${top.map((e) => `<span>${esc(e.desc || 'הוצאה')} · ₪${fmtN(e.amt * ilsPer(e.cur), 0)}</span>`).join('')}</div></div>`;
  }
  return h;
}
function viewSummary() {
  S.review = S.review || { stars: 0, text: '', best: '', tip: '' };
  const x = summaryData();
  return `<div class="view sum">${summaryBody(x, (p) => purl(p), false)}
    <div class="grid2" style="margin-top:6px"><button class="btn" data-act="sum-share">⬆️ שיתוף הסיכום</button><button class="btn secondary" data-act="sum-text">💬 כטקסט</button></div>
    <p class="muted" style="font-size:12px;text-align:center;margin-top:8px">הסיכום נשלח כקובץ שנפתח בכל טלפון – עם כל התמונות</p>
    <div class="sum-foot"><img src="icons/roshaket-180.png?v=2" alt="">נוצר עם <b>Roshaket</b> ✈️</div></div>`;
}
async function shrinkData(p, max) { try { const im = await loadImg(p.blob); const c = toCanvas(im, max); URL.revokeObjectURL(im.src); return c.toDataURL('image/jpeg', 0.82); } catch (e) { return p.thumb; } }
async function shareSummary() {
  saveNow(); track('summary-shared'); toast('מכין את הסיכום...');
  const x = summaryData(), cache = {}, jobs = [];
  // first pass collects the pictures the page needs, second pass builds it with embedded pictures
  summaryBody(x, (p, w) => { const k = p.id + ':' + w; if (!(k in cache)) { cache[k] = ''; jobs.push([k, p, w]); } return ''; }, true);
  for (const [k, p, w] of jobs) cache[k] = await shrinkData(p, w);
  let bgData = '';
  if (!x.cover) { try { const b = await (await fetch(x.bg)).blob(); bgData = await blobToData(b); } catch (e) {} }
  let logoData = ''; try { logoData = await blobToData(await (await fetch('icons/roshaket-180.png?v=2')).blob()); } catch (e) {}
  let body = summaryBody(x, (p, w) => cache[p.id + ':' + w], true);
  if (bgData) body = body.replace(`url('${x.bg}')`, `url('${bgData}')`);
  const city = x.d.city, link = location.origin + location.pathname;
  const html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>הטיול ל${esc(city)} · Roshaket</title><style>${SUM_FILE_CSS}${SUM_CSS}</style></head><body><main class="sum">${body}<div class="sum-foot">${logoData ? `<img src="${logoData}" alt="">` : ''}<span>נוצר עם <a href="${link}">Roshaket</a> ✈️ – כל הטיול באפליקציה אחת</span></div></main></body></html>`;
  const name = `roshaket-${S.trip.dest === 'custom' ? 'trip' : S.trip.dest}-summary.html`;
  const file = new File([html], name, { type: 'text/html' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: `הטיול ל${city}` }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('הסיכום נשמר ✓');
}
function summaryText() {
  const x = summaryData(), r = S.review || {}, d = x.d;
  const L = [`✈️ ${people().length > 1 ? 'הטיול שלנו' : 'הטיול שלי'} ל${d.city} ${d.flag}`, `${fmtD(x.days[0])}–${fmtD(x.days[x.days.length - 1])} · ${x.days.length} ימים`];
  if (r.stars) L.push('⭐'.repeat(r.stars));
  if (r.text) L.push('', `"${r.text}"`);
  if (x.visited.length) { L.push('', '📍 איפה היינו:'); x.visited.forEach((p) => L.push(`• ${p.name}${p.stars ? ' ' + '⭐'.repeat(p.stars) : ''}${p.review ? ' – ' + p.review : ''}`)); }
  if (r.best) L.push('', `🏆 הרגע הכי טוב: ${r.best}`);
  if (r.tip) L.push(`💡 טיפ: ${r.tip}`);
  L.push('', `נוצר עם Roshaket ✈️ ${location.origin + location.pathname}`);
  return L.join('\n');
}
const SUM_CSS = `
.sum-cover{border-radius:28px;overflow:hidden;background:#13284d center/cover no-repeat;min-height:400px;position:relative;display:flex;align-items:flex-end;color:#fff;margin-bottom:12px;box-shadow:0 14px 34px rgba(0,0,0,.22)}
.sum-cover:before{content:'';position:absolute;inset:0;background:linear-gradient(to top,rgba(8,14,30,.92) 0%,rgba(8,14,30,.35) 55%,rgba(8,14,30,.1) 100%)}
.sum-badge{position:absolute;top:14px;inset-inline-start:14px;z-index:1;background:rgba(255,255,255,.2);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);color:#fff;font-size:12px;font-weight:800;padding:6px 12px;border-radius:999px}
.sum-cover-in{position:relative;padding:22px 20px 20px;width:100%}
.sum-kicker{font-size:16px;font-weight:700;opacity:.92}
.sum-cover h2{font-size:48px;font-weight:900;line-height:1;margin:4px 0 8px;color:#fff;letter-spacing:-1px}
.sum-cover .sub{font-size:14px;opacity:.9}
.sum-people{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}.sum-people span{background:rgba(255,255,255,.2);padding:4px 11px;border-radius:99px;font-size:13px;font-weight:700}
.sum-stars{color:#FFC14D;font-size:26px;letter-spacing:3px;margin-top:10px}.sum-stars span{color:rgba(255,255,255,.28)}
.sum-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:14px}
.sum-stats div{background:var(--card);border-radius:18px;padding:12px 4px 10px;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,.06)}
.sum-stats i{font-style:normal;font-size:18px;display:block;margin-bottom:2px}
.sum-stats b{display:block;font-size:19px;font-weight:900;color:var(--ink);direction:ltr}.sum-stats span{font-size:12px;color:var(--muted)}
.sum-sec{display:flex;align-items:center;gap:10px;font-size:19px;font-weight:900;margin:24px 2px 10px;color:var(--ink)}
.sum-sec span{width:34px;height:34px;border-radius:11px;background:var(--card);display:grid;place-items:center;font-size:18px;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.sum-review{background:var(--card);border-radius:22px;padding:18px 20px 16px;margin-bottom:10px;box-shadow:0 1px 3px rgba(0,0,0,.05);border-top:4px solid var(--accent)}
.sum-review .q{font-size:70px;line-height:.7;height:30px;color:var(--accent);font-family:Georgia,serif;font-weight:900}
.sum-review p{font-size:19px;font-weight:700;line-height:1.5;margin:4px 0 8px}.sum-review small{color:var(--muted);font-weight:700}
.sum-hl{display:grid;gap:8px;margin-bottom:12px}
.sum-hl>div{background:var(--card);border-radius:18px;padding:12px 14px;display:grid;grid-template-columns:auto 1fr;column-gap:12px;align-items:center;box-shadow:0 1px 3px rgba(0,0,0,.05)}
.sum-hl i{font-style:normal;font-size:28px;grid-row:span 2}.sum-hl small{color:var(--muted);font-size:12px;font-weight:700}.sum-hl b{font-size:15px;line-height:1.4}
.sum-best{border-radius:24px;overflow:hidden;margin:14px 0 12px;background:var(--card);box-shadow:0 8px 24px rgba(0,0,0,.12)}
.sum-best .ph{height:250px;background:#223 center/cover;position:relative;display:flex;align-items:flex-end}
.sum-best .ph:after{content:'';position:absolute;inset:0;background:linear-gradient(to top,rgba(0,0,0,.75),transparent 60%)}
.sum-best .cap{position:relative;z-index:1;padding:14px 16px;color:#fff}.sum-best .cap h3,.sum-best .nophoto h3{font-size:23px;margin:2px 0 4px;font-weight:900}
.sum-best small{font-weight:900;color:#FFC14D;font-size:13px}.sum-best .nophoto small{color:var(--accent)}
.sum-best .in{padding:12px 16px 16px}
.sum-quote{font-size:16px;line-height:1.55;font-weight:600;border-inline-start:4px solid var(--accent);padding-inline-start:12px}
.sum-place{display:flex;gap:12px;align-items:flex-start}.sum-place .pic{position:relative;flex:none}
.sum-place .main{width:88px;height:88px;border-radius:16px;object-fit:cover;display:block}
.sum-place .main.ic{display:grid;place-items:center;font-size:34px;background:var(--line)}
.sum-place .medal{position:absolute;top:-8px;inset-inline-start:-8px;font-style:normal;font-size:26px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.3))}
.sum-place .txt{flex:1;min-width:0}.sum-place b{font-size:16px;line-height:1.3;display:block;margin-bottom:2px}.sum-place p{margin:6px 0 0;font-size:14px;line-height:1.5}
.sum-collage{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;border-radius:22px;overflow:hidden;margin-bottom:12px}
.sum-collage figure{margin:0;position:relative;aspect-ratio:1;cursor:pointer;overflow:hidden}.sum-collage figure:first-child{grid-column:span 2;grid-row:span 2}
.sum-collage.c1{grid-template-columns:1fr}.sum-collage.c2{grid-template-columns:1fr 1fr}
.sum-collage.c1 figure:first-child,.sum-collage.c2 figure:first-child{grid-column:auto;grid-row:auto}.sum-collage.c1 figure{aspect-ratio:4/3}
.sum-collage img{width:100%;height:100%;object-fit:cover;display:block}
.sum-collage figcaption{position:absolute;inset:auto 0 0 0;padding:22px 10px 8px;font-size:12px;font-weight:700;color:#fff;background:linear-gradient(transparent,rgba(0,0,0,.7))}
.sum-tl{position:relative;padding-inline-start:22px}
.sum-tl:before{content:'';position:absolute;inset-inline-start:6px;top:8px;bottom:8px;width:2px;background:var(--line);border-radius:2px}
.sum-tl-d{position:relative;padding-bottom:14px;font-size:14px;line-height:1.5}.sum-tl-d:last-child{padding-bottom:0}
.sum-tl-d:before{content:'';position:absolute;inset-inline-start:-21px;top:5px;width:12px;height:12px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 3px var(--card)}
.sum-tl-d b{display:block;font-size:13px;color:var(--accent);margin-bottom:1px}
.sum-money .tot{text-align:center;padding:4px 0 12px}.sum-money .tot span{display:block;color:var(--muted);font-size:13px;font-weight:700}
.sum-money .tot b{display:block;font-size:34px;font-weight:900;direction:ltr}.sum-money .tot small{color:var(--muted);font-size:13px}
.sum-money .who{display:flex;justify-content:space-between;font-size:14px;font-weight:700}
.sum-bar{height:9px;border-radius:9px;background:var(--line);overflow:hidden;margin:4px 0 10px}.sum-bar i{display:block;height:100%;border-radius:9px;background:linear-gradient(270deg,#2BB3A8,#ff7a59)}
.sum-money .tops{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}.sum-money .tops span{background:var(--line);padding:5px 10px;border-radius:99px;font-size:12px;font-weight:700}
.sum-foot{text-align:center;color:var(--muted);font-size:13px;margin:24px 0 8px;display:flex;align-items:center;justify-content:center;gap:8px}
.sum-foot img{width:30px;height:30px;border-radius:9px}.sum-foot a,.sum-foot b{color:var(--accent);font-weight:900}
.stars{display:inline-flex;gap:2px;direction:rtl}.stars i,.stars button{font-style:normal;color:#d5d8de;font-size:16px;padding:0;background:none;border:0;line-height:1}
.stars .on{color:#f5b301}.stars.big button{font-size:40px;padding:0 4px;cursor:pointer}
.place-strip{display:flex;gap:4px;margin-top:8px;overflow-x:auto}.place-strip img{width:64px;height:64px;object-fit:cover;border-radius:10px;flex:none}
`;
const SUM_FILE_CSS = `:root{--card:#fff;--ink:#1c2330;--muted:#6b7280;--line:#eceae6;--accent:#ff7a59}
@media (prefers-color-scheme:dark){:root{--card:#1a1e26;--ink:#eef1f6;--muted:#98a2b3;--line:#2a303b}body{background:#0f1217!important}}
*{box-sizing:border-box}body{margin:0;background:#f6f3ef;color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif}
main{max-width:560px;margin:0 auto;padding:14px 14px 30px}.card{background:var(--card);border-radius:20px;padding:16px;margin-bottom:12px;box-shadow:0 1px 3px rgba(0,0,0,.05)}
.card h3{margin:0}.card p{margin:8px 0 0}.section-title{font-size:13px;font-weight:700;color:var(--muted);margin:18px 4px 8px}
.row{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:3px 0}.muted{color:var(--muted)}`;

// ---------- share the whole trip with a travel buddy (file via WhatsApp / AirDrop, no server) ----------
const blobToData = (b) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });
const tripCity = (t) => (t.dest !== 'custom' && D[t.dest] ? D[t.dest].city : (t.custom && t.custom.city) || 'היעד');
const tripFlag = (t) => (t.dest !== 'custom' && D[t.dest] ? D[t.dest].flag : '🌍');
function openShare() {
  const nd = DOCS.length, np = PHOTOS.length;
  sheet(`<h2>👥 שיתוף הטיול</h2>
    <p class="muted" style="margin-top:0">שולחים את כל הטיול למי שטס איתך: לו"ז, רשימת ציוד, טיסה, הוצאות ופתקים. הוא/היא פותח/ת את הקובץ באפליקציה – ולא צריך למלא כלום מחדש.</p>
    <div class="card">
      <label class="tog" style="margin-bottom:10px"><input type="checkbox" id="sh-docs" ${nd ? 'checked' : 'disabled'}> 🎫 לצרף מסמכים וכרטיסים (${nd})</label>
      <label class="tog"><input type="checkbox" id="sh-photos" ${np ? '' : 'disabled'}> 📸 לצרף תמונות מהגלריה (${np})</label>
      ${nd ? '<p class="muted" style="font-size:12px;margin:10px 0 0">💡 מסמכים אישיים (כמו צילום דרכון) עוברים גם הם – אפשר לבטל את הסימון.</p>' : ''}
    </div>
    <button class="btn" data-act="share-send">⬆️ שליחה (וואטסאפ / AirDrop)</button>
    <div class="card" style="margin-top:14px"><b>ומה עושה מי שקיבל?</b>
      <ol class="muted" style="margin:6px 0 0;padding-inline-start:20px;font-size:14px;line-height:1.6"><li>שומר/ת את הקובץ ("שמירה בקבצים")</li><li>פותח/ת את ראש שקט ← ⚙️ ← <b>"📥 קבלת טיול מחבר"</b></li><li>בוחר/ת את הקובץ – והטיול נכנס כטיול נוסף ✓</li></ol></div>
    <button class="btn ghost" data-act="close-sheet">סגירה</button>`);
}
async function shareTrip() {
  saveNow(); track('trip-shared');
  const withDocs = !!($('#sh-docs') && $('#sh-docs').checked), withPhotos = !!($('#sh-photos') && $('#sh-photos').checked);
  if (withDocs || withPhotos) toast('מכין את הקובץ...');
  const pack = (arr) => Promise.all(arr.map(async (d) => ({ ...d, blob: undefined, data: await blobToData(d.blob) })));
  const payload = { app: 'roshaket-trip', v: 1, from: (S.trip.name || '').trim(), sent: Date.now(), trip: tripSnap(), docs: withDocs ? await pack(DOCS) : [], photos: withPhotos ? await pack(PHOTOS) : [] };
  const city = tripCity(S.trip);
  const name = `roshaket-trip-${S.trip.dest === 'custom' ? 'trip' : S.trip.dest}-${S.trip.from || iso(new Date())}.json`;
  const file = new File([JSON.stringify(payload)], name, { type: 'application/json' });
  const text = `${payload.from ? payload.from + ' שיתף/ה' : 'שיתפו'} איתך את הטיול ל${city} ✈️\nשומרים את הקובץ, ואז באפליקציית ראש שקט: ⚙️ ← "📥 קבלת טיול מחבר".\nאין לך את האפליקציה? ${location.origin + location.pathname}`;
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], text }); closeSheet(); toast('נשלח ✓'); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  closeSheet(); toast('הקובץ נשמר – שלחו אותו למי שטס איתכם');
}
let RECV = null;
async function receiveTrip(file) {
  let j; try { j = JSON.parse(await file.text()); } catch (e) { toast('הקובץ לא תקין'); return; }
  if (j && j.app === 'trip-pocket' && j.state) { importBackup(file); return; } // a full backup file – use restore
  if (!j || j.app !== 'roshaket-trip' || !j.trip || !j.trip.trip) { toast('זה לא קובץ טיול של ראש שקט'); return; }
  RECV = { j, who: null };
  const t = j.trip, ppl = (t.people || []).filter((p) => p.id !== 'me');
  const days = (t.itinerary || []).length, nd = (j.docs || []).length, np = (j.photos || []).length;
  const myName = (S.trip && S.trip.name) || S.ui.lastName || (OB && OB.data.name) || '';
  sheet(`<h2>📥 ${tripFlag(t.trip)} טיול ל${esc(tripCity(t.trip))}</h2>
    <p class="muted" style="margin-top:0">${j.from ? `<b>${esc(j.from)}</b> שיתף/ה איתך את הטיול. ` : ''}${t.trip.from && t.trip.to ? `${fmtDay(t.trip.from)} – ${fmtDay(t.trip.to)} · ` : ''}${days} ימים בלו"ז${nd ? ` · ${nd} מסמכים` : ''}${np ? ` · ${np} תמונות` : ''}</p>
    ${ppl.length ? `<label>מי את/ה ברשימת הנוסעים?</label><div class="chips">${ppl.map((p) => `<button class="chip" data-act="recv-who" data-id="${esc(p.id)}">${esc(p.name)}</button>`).join('')}<button class="chip" data-act="recv-who" data-id="">מישהו אחר</button></div>` : ''}
    <label>השם שלך</label><input id="rv-name" value="${esc(myName)}" placeholder="השם שלך">
    <button class="btn" style="margin-top:16px" data-act="recv-go">✓ הוספת הטיול</button>
    <p class="muted" style="font-size:12px;text-align:center">הטיול ייכנס כטיול נוסף – שום דבר קיים אצלך לא יימחק.</p>
    <button class="btn ghost" data-act="close-sheet">ביטול</button>`);
}
async function applyReceived(myName, whoId) {
  track('trip-received');
  const j = RECV.j, t = clone(j.trip);
  const senderId = 'p' + uid().slice(0, 8), map = { me: senderId };
  let ppl = (t.people && t.people.length ? t.people : [{ id: 'me', name: j.from || (t.trip && t.trip.name) || 'חבר/ה' }]).map((p) => ({ ...p }));
  const sender = ppl.find((p) => p.id === 'me'); if (sender) { sender.id = senderId; if (j.from && (!sender.name || sender.name === 'אני')) sender.name = j.from; }
  let mine = whoId && ppl.find((p) => p.id === whoId);
  if (!mine && myName) mine = ppl.find((p) => p.id !== senderId && p.name.trim() === myName);
  if (mine) map[mine.id] = 'me'; else { mine = { name: '' }; ppl.push(mine); }
  mine.id = 'me'; mine.name = myName || mine.name || 'אני';
  t.people = [mine, ...ppl.filter((p) => p !== mine)];
  const re = (id) => (id in map ? map[id] : id);
  (t.expenses || []).forEach((e) => (e.who = re(e.who || 'me')));
  if (t.calc) {
    const c = t.calc, rk = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [re(k), v]));
    c.items = rk(c.items); c.skip = rk(c.skip); if (c.payer) c.payer = re(c.payer);
  }
  t.trip.name = myName;
  if (S.trip) S.trips[S.curTrip] = tripSnap();
  clearTripKeys(); Object.assign(S, t);
  const id = uid(); S.curTrip = id; S.conv.cur = null; S.ui.dykOrder = null; S.ui.tab = 'home'; S.ui.lastWho = 'me';
  for (const [arr, st] of [[j.docs || [], 'docs'], [j.photos || [], 'photos']]) for (const d of arr) {
    try { const blob = await (await fetch(d.data)).blob(); const o = { ...d, id: uid(), trip: id, blob }; delete o.data; await dbPut(o, st); } catch (e) {}
  }
  OB = null; RECV = null; await loadDocs(); saveNow(); closeSheet(); render(); refreshRates(); refreshWeather();
  toast(`הטיול ל${tripCity(S.trip)} נוסף ✓`);
}

function speak(text) {
  if (!('speechSynthesis' in window)) { toast('אין תמיכה בהשמעה'); return; }
  const t = text.split(' / ')[0].replace(/\(.*?\)/g, '').trim();
  const u = new SpeechSynthesisUtterance(t);
  u.lang = SPEECH[S.trip.dest] || 'en-US'; u.rate = 0.85;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
}

// ---------- events ----------
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const a = el.dataset.act, di = +el.dataset.d, ii = +el.dataset.i;
  const it = () => S.itinerary[di].items;
  switch (a) {
    // onboarding
    case 'ob-dest': OB.data.dest = el.dataset.k; render(); if (el.dataset.k !== 'custom') setTimeout(() => { OB.step = 2; render(); }, 180); break;
    case 'ob-people': OB.data.people = Math.max(1, Math.min(30, OB.data.people + +el.dataset.d)); if (OB.data.people === 1) OB.data.company = 'solo'; else if (OB.data.company === 'solo') OB.data.company = 'couple'; render(); break;
    case 'ob-company': { const k = el.dataset.k, D0 = OB.data; D0.company = k; if (k === 'solo') D0.people = 1; else if (k === 'couple') D0.people = 2; else if (D0.people < 2) D0.people = k === 'family' ? 3 : 2; render(); break; }
    case 'feedback': openFeedback(); break;
    case 'cur-pick': openCurPicker(el.dataset.t, el.dataset.v); break;
    case 'cur-set': setCur(el.dataset.t, el.dataset.v); break;
    case 'cur-jump': { const h = document.getElementById('cur-L-' + el.dataset.k); if (h) h.scrollIntoView({ block: 'start', behavior: 'smooth' }); break; }
    case 'fb-kind': { const keep = { m: $('#fb-msg').value, c: $('#fb-contact').value }; S.ui.fbk = el.dataset.k; save(); openFeedback(keep); break; }
    case 'fb-send': sendFeedback(); break;
    case 'ver-tap': if ((verTaps = (verTaps || 0) + 1) >= 5) { verTaps = 0; const off = !localStorage.getItem('rs-notrack'); if (off) localStorage.setItem('rs-notrack', '1'); else localStorage.removeItem('rs-notrack'); toast(off ? 'המכשיר הזה לא נספר בסטטיסטיקה ✅' : 'המכשיר הזה נספר שוב'); } break;
    case 'ob-int': { const s = OB.data.interests, k = el.dataset.k; s.includes(k) ? s.splice(s.indexOf(k), 1) : s.push(k); render(); break; }
    case 'ob-back': OB.step--; render(); break;
    case 'ob-cancel': OB = null; render(); break;
    case 'ob-next': if (!obValid()) return; if (OB.step === 4) finishOnboarding(); else { OB.step++; render(); } window.scrollTo(0, 0); break;
    // nav
    case 'tab': S.ui.tab = el.dataset.tab; save(); render(); if (el.dataset.tab === 'home') maybeDYK(); break;
    case 'guide': S.ui.guide = el.dataset.g; S.ui.tab = 'guide'; save(); render(); break;
    case 'settings': openSettings(); break;
    case 'close-sheet': closeSheet(); break;
    case 'hide-install': S.ui.hideInstall = true; save(); render(); break;
    case 'taxi': openTaxi(); break;
    case 'close-taxi': $('#taxi').remove(); break;
    case 'sos': openSOS(); break;
    case 'edit-trip': closeSheet(); startOnboarding(true); break;
    case 'trips': openTrips(); break;
    case 'trip-go': switchTrip(el.dataset.id); break;
    case 'trip-new': closeSheet(); startOnboarding(false, true); break;
    case 'trip-del': deleteTrip(el.dataset.id); break;
    case 'export': exportBackup(); break;
    case 'share-open': closeSheet(); openShare(); break;
    case 'plan-seg': S.ui.plan = el.dataset.k; S.ui.tab = 'plan'; save(); render(); break;
    case 'places-go': S.ui.plan = 'places'; S.ui.tab = 'plan'; save(); render(); break;
    case 'plf': S.ui.plf = el.dataset.k; save(); render(); break;
    case 'summary': S.ui.tab = 'summary'; save(); render(); break;
    case 'place-add': { const inp = $('#pl-new'), v = inp && inp.value.trim(); if (!v) { toast('מה שם המקום?'); return; } places().unshift({ id: uid(), name: v, tag: '', note: '', sugg: false, visited: false, stars: 0, review: '', at: 0 }); S.ui.plf = 'all'; save(); render(); toast('נוסף ✓'); break; }
    case 'place-open': placeSheet(el.dataset.id); break;
    case 'place-visit': { const p = places().find((x) => x.id === el.dataset.id); p.visited = true; p.at = p.at || Date.now(); save(); render(); placeSheet(p.id); break; }
    case 'place-star': { const p = places().find((x) => x.id === el.dataset.id); p.stars = +el.dataset.n; p.visited = true; p.at = p.at || Date.now(); save(); const cb = $('#pl-visited'); if (cb) cb.checked = true; el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.n <= p.stars)); break; }
    case 'place-save': {
      const p = places().find((x) => x.id === el.dataset.id); if (!p) return;
      p.review = $('#pl-review').value.trim(); p.visited = $('#pl-visited').checked; if (p.visited) p.at = p.at || Date.now();
      const nm = $('#pl-name').value.trim(); if (nm) p.name = nm; p.note = $('#pl-note').value.trim();
      save(); closeSheet(); render(); toast('נשמר ✓'); break;
    }
    case 'place-nav': { const p = places().find((x) => x.id === el.dataset.id); if (p) { closeSheet(); navigateTo(p.note && /\d/.test(p.note) ? `${p.name} ${p.note}` : placeQuery(p.name)); } break; }
    case 'place-del': {
      const ps = places(), i = ps.findIndex((x) => x.id === el.dataset.id), p = ps[i];
      if (!await ask({ title: 'להסיר את המקום?', text: `"${p.name}" יוסר מהרשימה${placePhotos(p.id).length ? '. התמונות יישארו בגלריה' : ''}.`, ok: 'הסרה' })) return;
      ps.splice(i, 1); save(); closeSheet(); render(); undoToast('המקום הוסר', () => { places().splice(i, 0, p); }); break;
    }
    case 'trip-star': S.review = S.review || {}; S.review.stars = +el.dataset.n; save(); render(); break;
    case 'sum-share': shareSummary(); break;
    case 'sum-text': { const t = summaryText(); if (navigator.share) { try { await navigator.share({ text: t }); } catch (e) {} } else { try { await navigator.clipboard.writeText(t); toast('הועתק ✓'); } catch (e) { toast('לא הצלחתי להעתיק'); } } break; }
    case 'share-send': shareTrip(); break;
    case 'recv-who': { RECV.who = el.dataset.id || null; document.querySelectorAll('[data-act="recv-who"]').forEach((b) => b.classList.toggle('on', b === el)); const p = RECV.who && RECV.j.trip.people.find((x) => x.id === RECV.who); if (p) $('#rv-name').value = p.name; else if (!el.dataset.id) { $('#rv-name').value = ''; $('#rv-name').focus(); } break; }
    case 'recv-go': { const nm = $('#rv-name').value.trim(); if (!nm) { toast('מה השם שלך?'); $('#rv-name').focus(); return; } applyReceived(nm, RECV.who); break; }
    // plan
    case 'regen-plan': {
      if (!await ask({ title: 'לבנות מחדש את הלו"ז?', text: 'השינויים שעשית בלו"ז יוחלפו בלו"ז חדש.', ok: 'בנה מחדש', icon: '🔄', danger: false })) return;
      const old = clone(S.itinerary); S.itinerary = genItinerary(); save(); render(); undoToast('הלו"ז נבנה מחדש', () => { S.itinerary = old; }); break;
    }
    case 'it-done': it()[ii].done = !it()[ii].done; save(); render(); break;
    case 'it-up': if (ii > 0) { const x = it(); [x[ii - 1], x[ii]] = [x[ii], x[ii - 1]]; save(); render(); } else if (di > 0) { const x = it().splice(ii, 1)[0]; S.itinerary[di - 1].items.push(x); save(); render(); } break;
    case 'it-down': { const x = it(); if (ii < x.length - 1) { [x[ii + 1], x[ii]] = [x[ii], x[ii + 1]]; save(); render(); } else if (di < S.itinerary.length - 1) { const m = x.splice(ii, 1)[0]; S.itinerary[di + 1].items.unshift(m); save(); render(); } break; }
    case 'it-edit': editItem(di, ii); break;
    case 'it-save': {
      const item = it()[ii]; item.time = $('#e-time').value; item.title = $('#e-title').value.trim() || item.title; item.note = $('#e-note').value.trim();
      const nd = +$('#e-day').value; it().splice(ii, 1);
      if (nd !== di || item.time) insertSorted(S.itinerary[nd].items, item); else S.itinerary[nd].items.splice(ii, 0, item);
      save(); closeSheet(); render(); break;
    }
    case 'it-del': {
      const item = it()[ii]; if (!await ask({ title: 'למחוק את הפעילות?', text: item.title })) return;
      it().splice(ii, 1); save(); closeSheet(); render(); undoToast('הפעילות נמחקה', () => { S.itinerary[di].items.splice(ii, 0, item); }); break;
    }
    case 'add-item': {
      const inp = $('#a-' + di), t = $('#t-' + di), v = inp.value.trim(); if (!v) { inp.focus(); return; }
      insertSorted(it(), { id: uid(), time: t.value, title: v, note: '', done: false }); save(); render(); toast('נוסף ✓'); break;
    }
    case 'idea': {
      const title = el.dataset.t, note = el.dataset.n;
      sheet(`<h2>לאיזה יום להוסיף?</h2><p class="muted">${esc(title)}</p>${S.itinerary.map((d, i) => `<button class="btn secondary" style="margin-bottom:8px" data-act="idea-to" data-d="${i}" data-t="${esc(title)}" data-n="${esc(note)}">יום ${i + 1} · ${fmtDay(d.date)}</button>`).join('')}`);
      break;
    }
    case 'idea-to': S.itinerary[di].items.splice(Math.max(0, S.itinerary[di].items.length - (di === S.itinerary.length - 1 ? 1 : 0)), 0, { id: uid(), time: '', title: el.dataset.t, note: el.dataset.n, done: false }); save(); closeSheet(); render(); toast(`נוסף ליום ${di + 1} ✓`); break;
    // packing
    case 'pack-tog': { const x = S.packing.find((p) => p.id === el.dataset.id); x.on = !x.on; save(); render(); if (S.packing.every((p) => p.on)) toast('הכל ארוז! 🎉'); break; }
    case 'pack-del': {
      const i = S.packing.findIndex((p) => p.id === el.dataset.id), x = S.packing[i];
      if (!await ask({ title: 'למחוק מהרשימה?', text: x.text })) return;
      S.packing.splice(i, 1); save(); render(); undoToast('הפריט נמחק', () => { S.packing.splice(i, 0, x); }); break;
    }
    case 'pack-add': {
      const v = $('#pack-new').value.trim(); if (!v) return;
      const cat = packCurCat(), at = S.packing.findIndex((p) => p.cat === cat);
      S.packing.splice(at < 0 ? 0 : at, 0, { id: uid(), cat, text: v, on: false });
      S.ui.packCat = cat; S.ui.packNewCat = ''; save(); render(); toast(`נוסף ל"${cat}"`); setTimeout(() => $('#pack-new')?.focus(), 50); break;
    }
    case 'pack-cat-edit': {
      const c = packCats()[+el.dataset.c]; if (c == null) return;
      sheet(`<h2>✏️ שם הקטגוריה</h2><input id="pc-name" value="${esc(c)}" maxlength="40" enterkeyhint="done" data-enter="pack-cat-save" data-d="${el.dataset.c}"><p class="muted" style="margin:8px 0 0">אם תבחרו שם של קטגוריה שכבר קיימת – הפריטים יתאחדו איתה.</p><button class="btn" style="margin-top:16px" data-act="pack-cat-save" data-d="${el.dataset.c}">שמירה</button>`);
      setTimeout(() => { const i = $('#pc-name'); if (i) { i.focus(); i.select(); } }, 60); break;
    }
    case 'pack-cat-save': {
      const c = packCats()[+el.dataset.d], v = ($('#pc-name')?.value || '').trim().slice(0, 40);
      if (c == null) { closeSheet(); return; }
      if (!v) { toast('צריך שם לקטגוריה'); return; }
      if (v !== c) { const merge = packCats().includes(v); if (merge) { const mv = S.packing.filter((p) => p.cat === c); S.packing = S.packing.filter((p) => p.cat !== c); let at = -1; S.packing.forEach((p, i) => { if (p.cat === v) at = i; }); S.packing.splice(at + 1, 0, ...mv); } S.packing.forEach((p) => { if (p.cat === c) p.cat = v; }); if (S.ui.packCat === c) S.ui.packCat = v; save(); toast(merge ? `אוחד עם "${v}"` : 'השם עודכן ✓'); }
      closeSheet(); render(); break;
    }
    case 'pack-cat-new-save': {
      const v = ($('#pc-new')?.value || '').trim().slice(0, 40); if (!v) { toast('צריך שם לקטגוריה'); return; }
      S.ui.packCat = v; S.ui.packNewCat = packCats().includes(v) ? '' : v; closeSheet(); render(); setTimeout(() => $('#pack-new')?.focus(), 50); break;
    }
    case 'pack-reset': {
      if (!await ask({ title: 'לבטל את כל הסימונים?', text: 'כל הפריטים יסומנו כלא ארוזים.', ok: 'איפוס', icon: '🎒', danger: false })) return;
      const was = S.packing.map((p) => p.on); S.packing.forEach((p) => (p.on = false)); save(); render(); undoToast('הסימונים אופסו', () => { S.packing.forEach((p, i) => (p.on = was[i])); }); break;
    }
    // docs
    case 'doc-open': openDoc(el.dataset.id); break;
    case 'close-viewer': closeViewer(); break;
    // highlights
    case 'hl-open': { save(); const id = el.dataset.id; if (hlPhotos(id).length) openStory(id); else openHlEdit(id); break; }
    case 'hl-new': { const h = { id: uid(), name: 'חדש', emoji: '📸' }; highlights().push(h); save(); render(); openHlEdit(h.id, true); break; }
    case 'hl-emoji': { const h = hlById(el.dataset.id); if (!h) return; h.emoji = el.dataset.e; save(); openHlEdit(h.id); render(); break; }
    case 'hl-cover': { const h = hlById(el.dataset.id); if (!h) return; h.cover = el.dataset.p; save(); openHlEdit(h.id); render(); toast('זו התמונה שבעיגול ✓'); break; }
    case 'hl-rm': { const ph = PHOTOS.find((x) => x.id === el.dataset.p); if (!ph) return; await hlSetPhoto(ph, el.dataset.id, false); openHlEdit(el.dataset.id); render(); toast('הוצאה מההיילייט (נשארת בגלריה)'); break; }
    case 'hl-pick': { const nm = $('#hl-name'), h = hlById(el.dataset.id); if (h && nm && nm.value.trim()) { h.name = nm.value.trim().slice(0, 24); save(); } openHlPick(el.dataset.id); break; }
    case 'hl-pick-tog': el.classList.toggle('on'); break;
    case 'hl-pick-save': {
      const id = el.dataset.id, on = new Set([...document.querySelectorAll('.hl-th.pick.on')].map((b) => b.dataset.p));
      for (const ph of PHOTOS) { const has = (ph.hl || []).includes(id); if (has !== on.has(ph.id)) await hlSetPhoto(ph, id, on.has(ph.id)); }
      render(); openHlEdit(id); break;
    }
    case 'hl-save': {
      const id = el.dataset.id || el.dataset.d, h = hlById(id); if (!h) return;
      const v = ($('#hl-name')?.value || '').trim().slice(0, 24); if (v) h.name = v;
      save(); closeSheet(); render(); if (hlPhotos(id).length) openStory(id); break;
    }
    case 'hl-del': {
      const h = hlById(el.dataset.id); if (!h) return;
      const n = hlPhotos(h.id).length;
      if (!await ask({ title: `למחוק את "${h.name}"?`, text: n ? `${n} התמונות יישארו בגלריה.` : '' })) return;
      const i = S.highlights.indexOf(h), phs = hlPhotos(h.id);
      S.highlights.splice(i, 1); for (const ph of phs) await hlSetPhoto(ph, h.id, false);
      save(); closeSheet(); render();
      undoToast('ההיילייט נמחק', async () => { S.highlights.splice(i, 0, h); for (const ph of phs) await hlSetPhoto(ph, h.id, true); }); break;
    }
    case 'story-close': closeStory(); break;
    case 'story-edit': { const id = el.dataset.id; closeStory(); openHlEdit(id); break; }
    case 'photo-hl': {
      const ph = PHOTOS.find((x) => x.id === el.dataset.id); if (!ph) return;
      sheet(`<h2>✨ להוסיף להיילייט</h2><p class="muted" style="margin-top:0">אפשר לבחור כמה</p>${highlights().map((h) => `<button class="hl-opt ${(ph.hl || []).includes(h.id) ? 'on' : ''}" data-act="photo-hl-tog" data-id="${ph.id}" data-h="${h.id}"><span>${h.emoji}</span><b>${esc(h.name)}</b><i>${(ph.hl || []).includes(h.id) ? '✓' : ''}</i></button>`).join('')}<button class="btn" style="margin-top:12px" data-act="close-sheet">סיום</button>`);
      $('#sheet').classList.add('over-viewer'); break;
    }
    case 'photo-hl-tog': {
      const ph = PHOTOS.find((x) => x.id === el.dataset.id); if (!ph) return;
      const on = !(ph.hl || []).includes(el.dataset.h); await hlSetPhoto(ph, el.dataset.h, on); save();
      el.classList.toggle('on', on); el.querySelector('i').textContent = on ? '✓' : ''; render(); break;
    }
    case 'doc-del': {
      const doc = DOCS.find((d) => d.id === el.dataset.id);
      if (!await ask({ title: 'למחוק את המסמך?', text: doc.name })) return;
      await dbDel(doc.id); DOCS = DOCS.filter((d) => d.id !== doc.id); closeViewer(); render();
      undoToast('המסמך נמחק', async () => { await dbPut(doc); DOCS.push(doc); DOCS.sort((a, b) => a.added - b.added); }); break;
    }
    case 'doc-rename': { const doc = DOCS.find((d) => d.id === el.dataset.id); const n = prompt('שם המסמך', doc.name); if (n && n.trim()) { doc.name = n.trim(); await dbPut(doc); closeViewer(); render(); } break; }
    // money
    case 'conv-swap': S.conv.dir = S.conv.dir === 'toILS' ? 'fromILS' : 'toILS'; save(); render(); break;
    case 'rates-refresh': e.preventDefault(); refreshRates(true); break;
    case 'exp-add': {
      const amt = parseFloat($('#exp-amt').value.replace(/,/g, '')); if (!amt) { $('#exp-amt').focus(); return; }
      const who = $('#exp-who') ? $('#exp-who').value : people()[0].id; S.ui.lastWho = who;
      S.expenses.push({ id: uid(), amt, cur: $('#exp-cur').value, desc: $('#exp-desc').value.trim(), date: iso(new Date()), who, personal: !!($('#exp-personal') && $('#exp-personal').checked) }); save(); render(); toast('נרשם ✓'); break;
    }
    case 'exp-del': {
      const i = S.expenses.findIndex((x) => x.id === el.dataset.id), x = S.expenses[i];
      if (!await ask({ title: 'למחוק את ההוצאה?', text: `${x.desc || 'הוצאה'} · ${fmtN(x.amt)} ${x.cur}` })) return;
      S.expenses.splice(i, 1); save(); render(); undoToast('ההוצאה נמחקה', () => { S.expenses.splice(i, 0, x); }); break;
    }
    // restaurant calculator
    case 'money-seg': S.ui.money = el.dataset.k; S.ui.tab = 'money'; save(); render(); break;
    case 'calc-tip': calcState().tip = +el.dataset.v; save(); render(); break;
    case 'calc-mode': calcState().mode = el.dataset.k; save(); render(); break;
    case 'calc-n': { const c = calcState(); c.n = Math.max(1, Math.min(40, c.n + +el.dataset.d)); save(); render(); break; }
    case 'calc-clear': { const c = calcState(); c.bill = ''; c.items = {}; save(); render(); break; }
    case 'calc-save': {
      const { c, grand, rows } = calcCompute();
      if (!grand) { toast('קודם מכניסים את סכום החשבון'); return; }
      const date = iso(new Date());
      if (c.mode === 'equal') S.expenses.push({ id: uid(), amt: Math.round(grand * 100) / 100, cur: c.cur, desc: '🍽️ מסעדה', date, who: people().some((p) => p.id === c.payer) ? c.payer : people()[0].id, personal: false });
      else rows.forEach((r) => { const v = r.base + r.tip; if (v > 0) S.expenses.push({ id: uid(), amt: Math.round(v * 100) / 100, cur: c.cur, desc: '🍽️ מסעדה', date, who: r.id, personal: true }); });
      c.bill = ''; c.items = {}; S.ui.money = 'exp'; save(); render(); toast('נרשם בהוצאות ✓'); break;
    }
    // did you know
    case 'dyk-next': showDYK(true); break;
    case 'dyk-close': hideDYK(); break;
    case 'dyk-set': S.ui.dykOff = !S.ui.dykOff; save(); openSettings(); break;
    // theme
    case 'theme': S.ui.theme = el.dataset.k; applyTheme(); save(); openSettings(); break;
    case 'a11y-fs': S.ui.fs = +el.dataset.k; applyA11y(); save(); openSettings(); break;
    case 'a11y-tog': { const k = el.dataset.k; S.ui[k] = !S.ui[k]; applyA11y(); save(); openSettings(); break; }
    case 'theme-toggle': S.ui.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; applyTheme(); save(); render(); break;
    // navigation
    case 'map-set': S.ui.mapApp = el.dataset.k; save(); openSettings(); break;
    case 'map-pick': S.ui.mapApp = el.dataset.k; save(); closeSheet(); window.open(mapUrl(el.dataset.k, el.dataset.q), '_blank'); break;
    case 'nav-item': navigateTo(placeQuery(it()[ii].title)); break;
    case 'nav-hotel': { const f = S.flight; if (!f.address && !f.hotel) { S.ui.tab = 'docs'; S.ui.docs = 'docs'; render(); toast('קודם צריך להוסיף את כתובת המלון'); return; } navigateTo(f.address || `${f.hotel} ${dest().city}`); break; }
    // flights
    case 'track': { const nl = nextLeg(), any = legs().find((x) => x.num); const num = (nl && nl.num) || (any && any.num); if (!num) { toast('קודם צריך למלא מספר טיסה'); return; } window.open(flightUrl(num), '_blank'); break; }
    case 'conn-add': { const k = el.dataset.k + 'Conn'; S.flight[k] = (S.flight[k] || []).concat([{ via: '', num: '', time: '' }]); save(); render(); break; }
    case 'conn-del': { const k = el.dataset.k + 'Conn'; (S.flight[k] || []).splice(+el.dataset.i, 1); save(); render(); break; }
    case 'airport': openAirport(el.dataset.k); break;
    case 'ap-set': { S.flight[el.dataset.f] = el.dataset.v; save(); openAirport(el.dataset.k, true); break; }
    case 'ap-mode': S.ui.apMode = el.dataset.v; save(); openAirport(el.dataset.k, true); break;
    case 'ap-near': nearestStation(); break;
    case 'ap-remind': remindLeave(el.dataset.k); break;
    case 'ap-taxi': openTaxiTo(el.dataset.k); break;
    case 'calendar': addToCalendar(); break;
    // gallery
    case 'docs-seg': S.ui.docs = el.dataset.k; S.ui.tab = 'docs'; save(); render(); break;
    case 'gal': S.ui.gal = el.dataset.k; save(); render(); break;
    case 'photo-open': openPhoto(el.dataset.id); break;
    case 'photo-star': { const ph = PHOTOS.find((x) => x.id === el.dataset.id); ph.star = !ph.star; await dbPut(ph, 'photos'); el.textContent = ph.star ? '⭐ חשובה' : '☆ חשובה'; render(); break; }
    case 'photo-share': { const ph = PHOTOS.find((x) => x.id === el.dataset.id); const file = new File([ph.blob], `roshaket-${ph.id}.jpg`, { type: 'image/jpeg' }); if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch (e) {} } else { const a2 = document.createElement('a'); a2.href = URL.createObjectURL(file); a2.download = file.name; a2.click(); } break; }
    case 'photo-del': {
      const ph = PHOTOS.find((x) => x.id === el.dataset.id);
      if (!await ask({ title: 'למחוק את התמונה?', text: 'התמונה תימחק מהגלריה של האפליקציה.' })) return;
      await dbDel(ph.id, 'photos'); PHOTOS = PHOTOS.filter((x) => x.id !== ph.id); closeViewer(); render();
      undoToast('התמונה נמחקה', async () => { await dbPut(ph, 'photos'); PHOTOS.push(ph); }); break;
    }
    // people
    case 'person-add':
      sheet(`<h2>➕ להוסיף אדם</h2><label>שם</label><input id="pa-name" placeholder="למשל: דנה" enterkeyhint="done" data-enter="person-add-save" data-ctx="${el.dataset.ctx || ''}"><button class="btn" style="margin-top:16px" data-act="person-add-save" data-ctx="${el.dataset.ctx || ''}">הוספה</button>`);
      setTimeout(() => $('#pa-name') && $('#pa-name').focus(), 80); break;
    case 'person-add-save': {
      const v = ($('#pa-name') || {}).value; if (!v || !v.trim()) { toast('צריך לכתוב שם'); return; }
      people().push({ id: uid(), name: v.trim() });
      const c = calcState(); c.n = Math.max(c.n, diners().length);
      save(); closeSheet(); render(); toast(`${v.trim()} נוסף/ה ✓`); break;
    }
    case 'person-edit': {
      const p = people().find((x) => x.id === el.dataset.id); if (!p) return;
      const ctx = el.dataset.ctx || 'exp', c = calcState(), sk = c.skip || {};
      const nExp = S.expenses.filter((e) => (e.who || 'me') === p.id).length, others = people().filter((x) => x.id !== p.id);
      sheet(`<h2>✏️ ${esc(p.name)}</h2>
        <label>שם</label><input id="pe-name" value="${esc(p.name)}" enterkeyhint="done">
        ${ctx === 'calc' ? `<label class="tog" style="margin-top:14px"><input type="checkbox" id="pe-incalc" ${sk[p.id] ? '' : 'checked'}> אוכל/ת איתנו בארוחה הזאת</label>` : ''}
        ${nExp ? `<p class="muted" style="font-size:13px;margin:12px 0 0">💸 ${nExp === 1 ? 'הוצאה אחת רשומה' : nExp + ' הוצאות רשומות'} על ${esc(p.name)}</p>` : ''}
        <button class="btn" style="margin-top:16px" data-act="person-save" data-id="${p.id}" data-ctx="${ctx}">שמירה</button>
        ${others.length ? `<button class="btn ghost danger-text" style="margin-top:6px" data-act="person-del" data-id="${p.id}">🗑️ מחיקה מהטיול</button>` : '<p class="muted" style="font-size:13px;text-align:center">צריך לפחות אדם אחד בטיול</p>'}`);
      break;
    }
    case 'person-save': {
      const p = people().find((x) => x.id === el.dataset.id); const v = $('#pe-name').value.trim(); if (v) p.name = v;
      if (el.dataset.ctx === 'calc' && $('#pe-incalc')) { const c = calcState(); c.skip = c.skip || {}; if ($('#pe-incalc').checked) delete c.skip[p.id]; else c.skip[p.id] = true; c.n = Math.max(1, diners().length); }
      save(); closeSheet(); render(); toast('נשמר ✓'); break;
    }
    case 'person-del': {
      const i = people().findIndex((x) => x.id === el.dataset.id), p = S.people[i];
      const moved = S.expenses.filter((e) => (e.who || 'me') === p.id), to = S.people.find((x) => x.id !== p.id);
      if (!await ask({ title: `למחוק את ${p.name}?`, text: moved.length === 1 ? `ההוצאה של ${p.name} תועבר ל${to.name}, כדי שהסכום הכולל לא ישתנה.` : moved.length ? `${moved.length} ההוצאות של ${p.name} יועברו ל${to.name}, כדי שהסכום הכולל לא ישתנה.` : 'מרשימת האנשים בטיול ובמחשבון המסעדה.' })) return;
      const c = calcState(), item = c.items[p.id], skipped = (c.skip || {})[p.id], payer = c.payer;
      moved.forEach((e) => (e.who = to.id)); S.people.splice(i, 1); delete c.items[p.id]; if (c.skip) delete c.skip[p.id]; if (c.payer === p.id) c.payer = to.id;
      if (S.ui.lastWho === p.id) S.ui.lastWho = to.id; c.n = Math.max(1, Math.min(c.n, diners().length || 1));
      save(); closeSheet(); render();
      undoToast(`${p.name} נמחק/ה`, () => { S.people.splice(i, 0, p); moved.forEach((e) => (e.who = p.id)); if (item !== undefined) c.items[p.id] = item; if (skipped) { c.skip = c.skip || {}; c.skip[p.id] = true; } c.payer = payer; });
      break;
    }
    // dictionary
    case 'speak': speak(el.dataset.t); break;
    case 'ph-add': { const he = $('#ph-he').value.trim(), loc = $('#ph-loc').value.trim(); if (!he || !loc) { toast('צריך למלא עברית ושפה מקומית'); return; } S.phrasesMine.push([he, loc, $('#ph-pr').value.trim()]); save(); render(); toast('נוסף למילון ✓'); break; }
    case 'ph-del': {
      const x = S.phrasesMine[ii]; if (!await ask({ title: 'למחוק מהמילון?', text: `${x[0]} – ${x[1]}` })) return;
      S.phrasesMine.splice(ii, 1); save(); render(); undoToast('המילה נמחקה', () => { S.phrasesMine.splice(ii, 0, x); }); break;
    }
  }
});

document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.id === 'cur-q') { filterCur(el.value); return; }
  if (el.dataset.ob) {
    const path = el.dataset.ob.split('.'); let o = OB.data; while (path.length > 1) o = o[path.shift()]; o[path[0]] = el.value;
    const btn = document.querySelector('[data-act="ob-next"]');
    if (btn) { const ok = obValid(); btn.disabled = !ok; btn.style.opacity = ok ? '' : '.45'; }
    // dates: update only the hint – re-rendering would close the iPhone date picker mid-scroll
    if (el.type === 'date') { const h = $('#ob-date-hint'), to = document.querySelector('[data-ob="to"]'); if (h) h.innerHTML = obDateHint(OB.data); if (to) to.min = OB.data.from || ''; }
    else if (el.tagName === 'SELECT') render();
    return;
  }
  if (el.dataset.bind) { const path = el.dataset.bind.split('.'); let o = S; while (path.length > 1) { const k = path.shift(); o[k] = o[k] || {}; o = o[k]; } o[path[0]] = el.value; save(); return; }
  if (el.dataset.calc || el.dataset.calcItem) {
    const c = calcState();
    if (el.dataset.calcItem) c.items[el.dataset.calcItem] = el.value; else c[el.dataset.calc] = el.value;
    save(); const r = $('#calc-res'); if (r) r.innerHTML = calcResultHTML();
    if (el.dataset.calc === 'tip') document.querySelectorAll('[data-act="calc-tip"]').forEach((b) => b.classList.toggle('on', +b.dataset.v === num(el.value)));
    return;
  }
  if (el.hasAttribute('data-conv')) {
    S.conv.amt = el.value; save();
    const cur = S.conv.cur || dest().currency, per = ilsPer(cur), amt = parseFloat(el.value.replace(/,/g, '')) || 0;
    const toILS = S.conv.dir === 'toILS';
    $('#conv-res').textContent = `${toILS ? '₪' : curSym(cur)} ${fmtN(toILS ? amt * per : amt / per)}`;
  }
});
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.actChange === 'conv-cur') { S.conv.cur = el.value; save(); render(); }
  if (el.dataset.actChange === 'pack-cat') {
    if (el.value === '__new') { el.value = packCurCat(); sheet(`<h2>➕ קטגוריה חדשה</h2><input id="pc-new" placeholder="למשל: ציוד צילום" maxlength="40" enterkeyhint="done" data-enter="pack-cat-new-save"><button class="btn" style="margin-top:16px" data-act="pack-cat-new-save">יצירה</button>`); setTimeout(() => $('#pc-new')?.focus(), 60); }
    else { S.ui.packCat = el.value; save(); }
  }
  if (el.dataset.ap) { openAirport(el.dataset.ap, true); return; }
  if (el.dataset.calcSel) { calcState()[el.dataset.calcSel] = el.value; save(); render(); }
  if (el.dataset.calcChk) { calcState()[el.dataset.calcChk] = el.checked; save(); render(); }
  if (el.hasAttribute('data-file') && el.files.length) { addFiles([...el.files]); el.value = ''; }
  if (el.hasAttribute('data-photos') && el.files.length) { addPhotos([...el.files]); el.value = ''; }
  if (el.dataset.hlPhotos && el.files.length) { const id = el.dataset.hlPhotos, h = hlById(id), nm = $('#hl-name'); if (h && nm && nm.value.trim()) h.name = nm.value.trim().slice(0, 24); save(); addPhotos([...el.files], { hl: [id] }); el.value = ''; }
  if (el.id === 'ph-caption') { const ph = PHOTOS.find((x) => x.id === el.dataset.id); if (ph) { ph.caption = el.value.trim(); dbPut(ph, 'photos'); } }
  if (el.hasAttribute('data-import') && el.files[0]) importBackup(el.files[0]);
  if (el.hasAttribute('data-recv') && el.files[0]) { receiveTrip(el.files[0]); el.value = ''; }
  if (el.dataset.placePhotos && el.files.length) { const id = el.dataset.placePhotos, p = places().find((x) => x.id === id); if (p && !p.visited) { p.visited = true; p.at = Date.now(); } const rv = $('#pl-review'); if (p && rv) { p.review = rv.value.trim(); const nm = $('#pl-name'), nt = $('#pl-note'); if (nm && nm.value.trim()) p.name = nm.value.trim(); if (nt) p.note = nt.value.trim(); } save(); addPhotos([...el.files], { place: id }); el.value = ''; }
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const el = e.target.closest('[data-enter]'); if (!el) return;
  e.preventDefault();
  const fake = document.createElement('button'); fake.dataset.act = el.dataset.enter; if (el.dataset.d) fake.dataset.d = el.dataset.d;
  fake.style.display = 'none'; document.body.appendChild(fake); fake.click(); fake.remove();
});
window.addEventListener('online', () => { refreshRates(); refreshWeather(); });

// ---------- "הידעתם?" pop-up ----------
let dykT;
function dykPool() {
  const d = dest(), k = S.trip && S.trip.dest;
  return [...(window.DYK_DEST[k] || []).map((x) => [`🌍 ${d.city}`, x]), ...(d.tips || []).map((x) => [`💡 טיפ ל${d.city}`, x]), ...window.DYK.map((x) => ['✈️ הידעתם?', x])];
}
function showDYK(manual) {
  if (!S.trip || OB || (S.ui.dykOff && !manual)) return;
  const pool = dykPool(); if (!pool.length) return;
  // walk through a shuffled order so facts don't repeat until all were shown
  if (!S.ui.dykOrder || S.ui.dykOrder.length !== pool.length) { S.ui.dykOrder = pool.map((_, i) => i).sort(() => Math.random() - 0.5); S.ui.dykI = 0; }
  const [title, text] = pool[S.ui.dykOrder[S.ui.dykI % pool.length]];
  S.ui.dykI = (S.ui.dykI + 1) % pool.length; save();
  let el = $('#dyk');
  if (!el) { el = document.createElement('div'); el.id = 'dyk'; el.className = 'dyk'; document.body.appendChild(el); el.addEventListener('touchstart', () => clearTimeout(dykT), { passive: true }); }
  el.innerHTML = `<div class="dyk-t">${esc(title)}</div><div class="dyk-x">${esc(text)}</div><div class="dyk-b"><button data-act="dyk-next">עוד אחד ←</button><button data-act="dyk-close" aria-label="סגירה">✕</button></div>`;
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  clearTimeout(dykT); dykT = setTimeout(hideDYK, 12000);
}
function hideDYK() { const el = $('#dyk'); if (el) el.classList.remove('on'); clearTimeout(dykT); }
let dykLast = 0;
function maybeDYK() { if (Date.now() - dykLast > 45000) { dykLast = Date.now(); setTimeout(() => showDYK(false), 900); } }
document.addEventListener('visibilitychange', () => { if (!document.hidden) maybeDYK(); });

function migrate() {
  S.trips = S.trips || {};
  if (S.trip && !S.curTrip) { S.curTrip = uid(); S.legacyTrip = S.curTrip; }
}

// ---------- boot ----------
(async () => {
  { const st = document.createElement('style'); st.textContent = SUM_CSS; document.head.appendChild(st); }
  applyTheme();
  migrate(); saveNow();
  await loadDocs();
  { const me = new URLSearchParams(location.search).get('me'); if (me === '1') localStorage.setItem('rs-notrack', '1'); if (me === '0') localStorage.removeItem('rs-notrack'); }
  track(STANDALONE ? '/app' : '/', false); track('new-device', true, true); if (STANDALONE) track('installed', true, true);
  render();
  flushFeedback(); window.addEventListener('online', () => flushFeedback());
  if (S.trip) { refreshRates(); refreshWeather(); maybeDYK(); }
  // keep the installed app up to date: check for a new version on every open, and reload once when it arrives
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; saveNow(); location.reload(); } });
  }
})();
})();
