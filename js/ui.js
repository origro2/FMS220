// UI: CDU rendering, keyboard, side panels, persistence, main loop
{
const $ = id => document.getElementById(id);
const SAVE_KEY = 'fms-cdu-trainer-v1';

// ---------- persistence ----------
function save() {
  try {
    storeSettings();
    const shared = S.units[0].data === S.units[1].data;
    const units = S.units.map(u => ({ data: u.data, custom: u.custom, cdu: { page: u.cdu.page === 'SELECT' ? 'IDENT' : u.cdu.page, p: u.cdu.page === 'SELECT' ? 0 : u.cdu.p, ctx: u.cdu.page === 'SELECT' ? {} : u.cdu.ctx, sp: u.cdu.sp, msgs: u.cdu.msgs, recall: u.cdu.recall, mod: u.cdu.mod, inact: u.cdu.inact, restore: u.cdu.restore, pendAct: u.cdu.pendAct, color: u.cdu.color, brt: u.cdu.brt, px: u.cdu.px, py: u.cdu.py } }));
    const o = { v: 1, UID, shared, units, S: Object.assign({}, S, { units: undefined, flags: {}, _settingsUnit: undefined, _settingsData: undefined }) };
    localStorage.setItem(SAVE_KEY, JSON.stringify(o));
  } catch (e) { /* storage unavailable */ }
}
function load() {
  try {
    const o = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); if (!o || o.v !== 1) return false;
    Object.assign(S, o.S, { flags: {} }); S.simT = Date.now(); UID = o.UID || 1000;
    S.units = o.units.map((x, i) => { const u = mkUnit(i + 1, x.data); u.custom = x.custom; Object.assign(u.cdu, x.cdu); return u; });
    if (o.shared) S.units[1].data = S.units[0].data;
    return true;
  } catch (e) { return false; }
}
function hardReset() { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} location.reload(); }

// ---------- layout ----------
function layout() {
  const cdu = $('cdu');
  const wide = innerWidth >= 980;
  const availW = Math.min(wide ? 460 : innerWidth - 12, 520);
  const availH = (cdu.clientHeight || innerHeight - 60) - 30;
  // bezel width w; screen chars 24; lsk col = 0.085w ; keys height from remaining height
  let w = availW;
  for (let k = 0; k < 30; k++) {
    const lw = w * 0.085, cw = (w - 16 - 2 * lw - 6) / 24, rh = cw * 1.58;
    const scrH = rh * 14 + rh * 0.5 + 6;
    const kh = Math.min(48, (w - 16) / 10 * 0.86);
    const total = 30 + scrH + 10 + 7 * kh + 6 * 5 + 22;
    if (total <= availH || w < 300) break;
    w -= 10;
  }
  const lw = w * 0.085, cw = (w - 16 - 2 * lw - 6) / 24, rh = cw * 1.58;
  const kh = Math.min(48, (w - 16) / 10 * 0.86);
  const r = document.documentElement.style;
  r.setProperty('--bw', w + 'px'); r.setProperty('--lw', lw + 'px'); r.setProperty('--cw', cw + 'px'); r.setProperty('--rh', rh + 'px');
  r.setProperty('--fl', (cw * 1.62) + 'px'); r.setProperty('--fm', (cw * 1.45) + 'px'); r.setProperty('--fs', (cw * 1.3) + 'px');
  r.setProperty('--kh', kh + 'px'); r.setProperty('--kg', Math.max(3, w * 0.012) + 'px');
  const top = rh * 0.25 + 2;
  ['lskL', 'lskR'].forEach(id => [...$(id).children].forEach((b, i) => { b.style.top = (top + rh * (2 * (i + 1)) + rh / 2) + 'px'; }));
}

// ---------- CDU construction ----------
function buildCdu() {
  $('ann').innerHTML = ['FAIL', 'MSG', 'POS', 'OFST', 'NPA', 'IND', 'RNP'].map(a => `<span id="an${a}">${a}</span>`).join('');
  for (const s of ['L', 'R']) $('lsk' + s).innerHTML = [1, 2, 3, 4, 5, 6].map(i => `<button aria-label="LSK ${i}${s}" data-lsk="${s}${i}"></button>`).join('');
  const fn = (k, lbl, cls = '') => `<button class="fn ${cls}" data-k="${k}">${lbl}</button>`;
  const kb = (k, lbl, cls = '') => `<button class="${cls}" data-k="${k}">${lbl || k}</button>`;
  let h = '<div class="fnrow0">' + fn('MENU', 'MENU') + fn('PREV', 'PREV', 'ul') + fn('NEXT', 'NEXT', 'ul') + fn('INIT', '<small>INIT<br>REF</small>') +
    fn('RTE', 'RTE') + fn('DEPARR', '<small>DEP<br>ARR</small>') + fn('LEGS', 'LEGS') + fn('PROG', 'PROG') + fn('EXEC', 'EXEC', 'exec') + '</div>';
  h += kb('1', '', 'num') + kb('2', '', 'num') + kb('3', '', 'num') + '<div class="fnrow">' + ['RADIO', 'FUEL', 'MARK', 'HOLD', 'FIX', 'BRT'].map(k => fn(k, k)).join('') + '</div>';
  const rows = [['4', '5', '6', 'A', 'B', 'C', 'D', 'E', 'F', 'G'], ['7', '8', '9', 'H', 'I', 'J', 'K', 'L', 'M', 'N'], ['.', '0', '+/-', 'O', 'P', 'Q', 'R', 'S', 'T', 'U'], ['', '/', 'SP', 'V', 'W', 'X', 'Y', 'Z', 'CLR']];
  rows.forEach((r, ri) => r.forEach((k, ci) => {
    if (k === '') { h += '<span class="gap"></span>'; return; }
    const num = ci < 3; const lbl = k === '+/-' ? '+/−' : k === '.' ? '•' : k;
    if (k === 'CLR') h += `<button class="fn" data-k="CLR" style="grid-column:span 2">CLR</button>`;
    else h += kb(k, lbl, num ? 'num' + (k === 'SP' ? ' fn' : '') : '');
  }));
  $('keys').innerHTML = h;
  $('scrIn').innerHTML = Array.from({ length: 14 }, (_, i) => `<div class="row${i === 13 ? ' sp' : ''}"></div>`).join('');
}

// ---------- rendering ----------
const esc = s => s === '<' ? '&lt;' : s === '>' ? '&gt;' : s === '&' ? '&amp;' : s;
function renderCdu() {
  const u = U(), c = u.cdu, G = new Grid();
  applySettings(u); // viewed unit's FMS settings (independent = separate)
  const scr = $('scrIn');
  scr.classList.toggle('mono', !c.color);
  scr.style.transform = `translate(${c.px * 2}px,${c.py * 2}px)`;
  const failed = S.fmsFail === u.n;
  let boot = c.boot && Date.now() < c.boot;
  const annTest = boot && c.bootStart && Date.now() - c.bootStart < 1000; // annunciator test first (3-3)
  scr.classList.toggle('boot', !!boot);
  scr.style.setProperty('--brt', String(failed ? 1.3 : c.brt)); // FAIL at maximum brightness
  if (failed) {
    // major failure: display blank, FAIL annunciator lit (book 2-14)
  } else if (boot) {
    if (!annTest) { G.m(3, 'FMS ' + u.n, 'g'); G.m(5, 'SELF TEST IN PROGRESS', 'g', true); G.m(7, 'NAV SOURCE: ' + (S.milciv === 'MIL' ? 'EGI' : 'GPS'), 'g', true); }
  } else {
    if (c.boot) c.boot = 0;
    const pg = PAGES[c.page] || PAGES.IDENT;
    const n = pg.n ? pg.n(u) : 1; if (c.p >= n) c.p = n - 1;
    try { pg.render(G, u, c.p); } catch (e) { console.error(e); } // no implementation error text on the CDU
    c._fields = G.fields;
    // scratchpad: alert amber, data-entry/status white (book 2-21/2-22)
    if (c.msgs.length) G.t(13, 0, msgDisplay(c.msgs[0]).substr(0, 24), msgType(c.msgs[0]) === 'alert' ? 'a' : 'w');
    else if (c.del) G.t(13, 0, 'DELETE', 'w');
    else if (c.page !== 'SPED') G.t(13, 0, c.sp.substr(-24), 'w');
  }
  const rows = scr.children;
  for (let r = 0; r < 14; r++) {
    let h = '';
    for (const cell of G.c[r]) {
      if (!cell) { h += '<i> </i>'; continue; }
      h += `<i class="${cell.clr}${cell.sm === 2 ? ' md' : cell.sm ? ' s' : ''}${cell.inv ? ' v' : ''}">${esc(cell.ch)}</i>`;
    }
    if (rows[r]._h !== h) { rows[r].innerHTML = h; rows[r]._h = h; }
  }
  // annunciators (book 2-14/2-15): FAIL/MSG/POS/RNP amber, OFST/NPA/IND green
  const live = u.data.routes[u.data.act];
  const to = live.legs[live.act];
  const npa = !S.ac.onGnd && !S.gpsFail && to && (to.proc === 'TACAPP' ||
    (to.proc === 'APP' && /^RNAV/.test(to.procName || '')));
  const lit = {
    FAIL: failed, MSG: !failed && msgAnnunciator(u), POS: S.gpsFail,
    OFST: !!live.offset, NPA: !!npa, IND: !u.data.sync,
    RNP: S.anp > rnpNow(live),
  };
  for (const k of ['FAIL', 'MSG', 'POS', 'OFST', 'NPA', 'IND', 'RNP']) {
    const e = $('an' + k);
    e.classList.toggle('lit', !!(annTest || lit[k]));
    e.classList.toggle('grn', ['OFST', 'NPA', 'IND'].includes(k));
    e.style.filter = `brightness(${failed && k === 'FAIL' ? 1.3 : c.brt})`; // BRT drives annunciators too
  }
  document.querySelector('[data-k=EXEC]').classList.toggle('lit', !!(c.mod || c.pendAct >= 0) && !boot && !failed);
  $('unitLbl').textContent = 'CDU ' + u.n + (u.data.sync ? '' : ' INDEP');
  // remote MSG annunciator + Master Caution (panel, book 2-14/App.E)
  const remote = S.units.some(x => S.fmsFail !== x.n && msgAnnunciator(x));
  $('stat').innerHTML = `<span class="${S.ac.onGnd ? '' : 'air'}">${S.ac.onGnd ? 'GND' : 'AIR'}</span><span class="z"> ${fmtZ(S.simT)}</span>${S.simSpeed > 1 ? ' ×' + S.simSpeed : ''}` +
    (remote ? ' <span class="rmsg">MSG</span>' : '') + (S.fmsFail ? ' <span class="mc">MASTER CAUTION</span>' : '');
}

// ---------- key handling ----------
function blocked(u) { return S.fmsFail === u.n || !!(u.cdu.boot && Date.now() < u.cdu.boot); }
function typeCh(ch) {
  const u = U(), c = u.cdu; if (blocked(u)) return;
  if (hasAlert(u)) return; // alert cannot be typed over; CLR first (2-21)
  if (c.msgs.length) c.msgs = []; // status/data-entry advisories can be typed over
  if (c.del) { c.del = false; c.sp = ''; }
  if (c.page === 'SPED') { if (c.sp.length < 24) { c.sp = c.sp.slice(0, c.cur) + ch + c.sp.slice(c.cur); c.cur++; } return; }
  if (c.sp.length < 24) c.sp += ch;
}
function plusMinus() { // first press '-', second '+' (book 2-18 item 25)
  const u = U(), c = u.cdu; if (blocked(u) || hasAlert(u)) return;
  const last = c.sp[c.sp.length - 1];
  if (c.page !== 'SPED' && (last === '-' || last === '+')) { c.sp = c.sp.slice(0, -1) + (last === '-' ? '+' : '-'); return; }
  typeCh('-');
}
function clrShort() {
  const u = U(), c = u.cdu; if (blocked(u)) return;
  if (c.page === 'SPED' && hasAlert(u)) return; // CLR inhibited vs alert in editor (A-329)
  if (c.msgs.length && c.page !== 'SPED') { ackTopMsg(u); return; } // one at a time, next appears
  if (c.page === 'SPED') { if (c.cur > 0) { c.sp = c.sp.slice(0, c.cur - 1) + c.sp.slice(c.cur); c.cur--; } return; }
  if (c.del) { c.del = false; return; }
  if (c.sp) { c.sp = c.sp.slice(0, -1); return; }
  c.del = true;
}
function clrLong() { // long CLR clears only the scratchpad, never messages (2-17/2-22)
  const u = U(), c = u.cdu; if (blocked(u)) return;
  if (c.page === 'SPED' && hasAlert(u)) return;
  c.sp = ''; c.del = false; c.spSrc = null; if (c.page === 'SPED') c.cur = 0;
}
function pageKey(name, open) {
  const u = U(), c = u.cdu;
  if (c.page === name || (name === 'LEGS' && (c.page === 'LEGSETA' || c.page === 'LEGSPOS') && false)) {
    const pg = PAGES[c.page]; const n = pg.n ? pg.n(u) : 1; c.p = (c.p + 1) % n; return;
  }
  open(u);
}
function funcKey(k) {
  const u = U(), c = u.cdu; if (blocked(u)) return;
  switch (k) {
    case 'INIT': return pageKey('INDEX', u => goPage(u, 'INDEX'));
    case 'RTE': return pageKey('RTE', openRte);
    case 'DEPARR': {
      // [DEP/ARR]: ground -> DEPARTURES of active route; air before mid-route
      // -> INDEX, after mid-route -> ARRIVALS (book A-1/A-45/A-48)
      if (c.page === 'DEPARR' || c.page === 'PROC') { const pg = PAGES[c.page], n = pg.n ? pg.n(u) : 1; c.p = (c.p + 1) % n; return; }
      const rt = viewRoute(u, u.data.act);
      if (S.ac.onGnd && rt.origin && findAirport(rt.origin)) return goPage(u, 'PROC', 0, { ri: u.data.act, apt: rt.origin, kind: 'sid' });
      if (!S.ac.onGnd && rt.legs.length && rt.act > rt.legs.length / 2 && rt.dest && findAirport(rt.dest))
        return goPage(u, 'PROC', 0, { ri: u.data.act, apt: rt.dest, kind: 'star' });
      return goPage(u, 'DEPARR');
    }
    case 'LEGS': {
      // NEXT functionality configured: repeat pages within LEGS / LEGS ETA /
      // LEGS POS, wrapping to the next leg-data page after the last one
      if (c.page === 'LEGS' || c.page === 'LEGSETA' || c.page === 'LEGSPOS') {
        const pg = PAGES[c.page], n = pg.n ? pg.n(u) : 1;
        if (c.p < n - 1) { c.p++; return; }
        if (c.page === 'LEGS') return goPage(u, 'LEGSETA', 0, { ri: c.ctx.ri });
        if (c.page === 'LEGSETA') return goPage(u, c.ctx.ri === u.data.act ? 'LEGSPOS' : 'LEGS', 0, { ri: c.ctx.ri });
        return openLegs(u);
      }
      return openLegs(u);
    }
    case 'PROG': return pageKey('PROG', u => goPage(u, 'PROG', 0, { ete: c.page === 'PROG' ? c.ctx.ete : false, windRef: c.page === 'PROG' ? c.ctx.windRef : undefined }));
    case 'NEXT': case 'PREV': {
      const pg = PAGES[c.page]; const n = pg.n ? pg.n(u) : 1;
      c.p = (c.p + (k === 'NEXT' ? 1 : n - 1)) % n; return;
    }
    case 'EXEC': if (hasAlert(u)) return; return execute(u); // acknowledge alert before data entry
    case 'MARK': if (hasAlert(u)) return; markOnTop(u); return goPage(u, 'PREDEF', 1, {}); // ONTOP + PREDEF WPT 2/2 (11-32)
    case 'FIX': return goPage(u, 'FIX', 0, {});
    case 'HOLD': {
      if (hasAlert(u)) return; // alert blocks entry; page does not change
      if (c.page === 'HOLD') { const n = PAGES.HOLD.n(u); c.p = (c.p + 1) % n; return; }
      const rt = viewRoute(u, u.data.act);
      const l = rt.legs.find(x => x.hold); // any hold in the flight plan (2-17)
      if (l) return goPage(u, 'HOLD', 0, { ri: u.data.act, uid: l.uid });
      c.msgs = []; c.sp = '/H'; c.del = false; // HOLD key puts /H in scratchpad
      goPage(u, 'LEGS', 0, { ri: u.data.act, holdPpos: !S.ac.onGnd });
      return;
    }
    case 'MENU': return pageKey('MENU', u => goPage(u, 'MENU'));
    case 'RADIO': return pageKey('RADIO', u => goPage(u, 'RADIO'));
    case 'FUEL': return pageKey('FUEL', u => goPage(u, 'FUEL'));
  }
}
function lsk(id) {
  const u = U(), c = u.cdu; if (blocked(u)) return;
  applySettings(u);
  // alert must be acknowledged before data entry; navigation to MESSAGE
  // RECALL / MAINT MESSAGES stays available (INDEX 6L, RECALL 6R, MAINT 6L)
  if (hasAlert(u)) {
    const navOk = (c.page === 'INDEX' && !c.p && id === 'L6') ||
      (c.page === 'RECALL' && id === 'R6') || (c.page === 'MAINTMSG' && id === 'L6');
    if (!navOk) return;
  } else if (c.msgs.length && !c.sp && !c.del) c.msgs = []; // typed/selected over
  const pg = PAGES[c.page]; const fn = pg && pg[id];
  const field = c._fields && c._fields[id];
  const snap = () => JSON.stringify([c.page, c.p, c.sp, c.del, !!c.mod, !!c.inact, c.ctx,
    S.setup, S.efis, S.plan, S.timer, S.qnh, u.data.act]);
  const before = snap();
  if (fn) { try { fn.call(pg, u); } catch (e) { console.error(e); msg(u, '!INVALID ENTRY'); } }
  // general rule (2-15/2-21): LSK on a data field with empty scratchpad
  // copies the field to the scratchpad, when the LSK did nothing else
  if (!c.sp && !c.del && field && snap() === before &&
      !/^[\u25ba\u25c4]/.test(field) && !/[\u25ba\u25c4]$/.test(field) &&
      !/^[\u25a1-]+$/.test(field.trim()) && field.trim()) {
    c.sp = field.trim().substr(0, 24);
  }
  storeSettings();
}

function bindKeys() {
  const held = {};
  const press = (el, e) => {
    const k = el.dataset.k, L = el.dataset.lsk;
    el.classList.add('dn');
    if (L) { lsk(L); renderCdu(); return; }
    if (k === 'SP' || k === 'CLR' || k === 'BRT' || k === 'INIT') {
      held[k] = { t: Date.now(), long: false };
      if (k === 'BRT') { // after 5 s first press always brightens; then alternate (2-16)
        const c = U().cdu, now = Date.now();
        c.brtDir = (!c.brtAt || now - c.brtAt > 5000) ? 1 : -c.brtDir;
        c.brtAt = now;
      }
      held[k].timer = setTimeout(() => {
        held[k].long = true;
        if (k === 'CLR') clrLong();
        if (k === 'INIT') { const u = U(); if (!blocked(u)) goPage(u, 'RECALL'); } // long INIT/REF = MESSAGE RECALL (2-18)
        if (k === 'SP') { const u = U(); if (!blocked(u) && !hasAlert(u)) { const c = u.cdu; const back = { page: c.page, p: c.p, ctx: c.ctx }; goPage(u, 'SPED', 0, { back }); c.cur = c.sp.length; } }
        if (k === 'BRT') { const c = U().cdu; held.BRT.iv = setInterval(() => { c.brt = clamp(c.brt + c.brtDir * 0.05, 0.25, 1.3); c.brtAt = Date.now(); renderCdu(); }, 80); }
        renderCdu();
      }, k === 'BRT' ? 250 : 1000);
      return;
    }
    if (/^[A-Z0-9]$/.test(k) || k === '/' || k === '.') typeCh(k);
    else if (k === '+/-') plusMinus();
    else funcKey(k);
    renderCdu();
  };
  const release = el => {
    el.classList.remove('dn');
    const k = el.dataset.k; const h = held[k]; if (!h) return;
    clearTimeout(h.timer); if (h.iv) clearInterval(h.iv);
    if (!h.long) {
      if (k === 'SP') typeCh(' ');
      if (k === 'CLR') clrShort();
      if (k === 'INIT') funcKey('INIT');
      if (k === 'BRT') { const c = U().cdu; c.brt = clamp(c.brt + c.brtDir * 0.1, 0.25, 1.3); }
    }
    delete held[k]; renderCdu();
  };
  const root = $('bezel');
  root.addEventListener('pointerdown', e => { const el = e.target.closest('button'); if (!el) return; e.preventDefault(); el._p = true; press(el, e); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => root.addEventListener(t, e => { const el = e.target.closest('button'); if (el && el._p) { el._p = false; release(el); } }, true));
  root.addEventListener('contextmenu', e => e.preventDefault());
  // physical keyboard
  addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('input')) return;
    const k = e.key.toUpperCase();
    if (/^[A-Z0-9]$/.test(k) || k === '/' || k === '.') typeCh(k);
    else if (k === '-' || k === '+') plusMinus();
    else if (k === ' ') typeCh(' ');
    else if (k === 'BACKSPACE') clrShort();
    else if (k === 'DELETE') clrLong();
    else if (k === 'ENTER') funcKey('EXEC');
    else if (k === 'PAGEDOWN' || k === 'ARROWRIGHT') funcKey('NEXT');
    else if (k === 'PAGEUP' || k === 'ARROWLEFT') funcKey('PREV');
    else if (/^F([1-9]|1[0-2])$/.test(k)) { const n = +k.substr(1); lsk((n <= 6 ? 'L' : 'R') + (n <= 6 ? n : n - 6)); }
    else return;
    e.preventDefault(); renderCdu();
  });
}

// ---------- side panels ----------
function seg(id, opts, cur, cls) { return `<div class="seg" id="${id}">` + opts.map(([v, l]) => `<button data-v="${v}" class="${String(v) === String(cur) ? 'on ' + (cls && cls[v] || '') : ''}">${l}</button>`).join('') + '</div>'; }
function stp(id, val) { return `<div class="stp"><button data-d="-10" data-s="${id}">−10</button><button data-d="-1" data-s="${id}">−1</button><output id="${id}">${val}</output><button data-d="1" data-s="${id}">+1</button><button data-d="10" data-s="${id}">+10</button></div>`; }
function flyControls() {
  const ac = S.ac, mv = S.setup.mag === 'MAG' ? magVar(ac.lat, ac.lon) : 0;
  return `<div class="ln"><span>מצב</span>${seg('sGnd', [['g', 'קרקע'], ['a', 'אוויר']], ac.onGnd ? 'g' : 'a', { a: 'air' })}</div>
  <div class="ln"><span>טייס אוטומטי</span>${seg('sMode', [['LNAV', 'LNAV'], ['HDG', 'HDG']], ac.mode)}</div>
  <div class="ln"><span>HDG</span>${stp('sHdg', pad(Math.round(norm360(ac.hdgCmd - mv)) % 360 || 360, 3) + (mv ? '°' : 'T'))}</div>
  <div class="ln"><span>מהירות סימולציה</span>${seg('sSpd', [[1, '×1'], [2, '×2'], [4, '×4'], [8, '×8'], [16, '×16']], S.simSpeed)}</div>`;
}
function buildSim() {
  const ac = S.ac;
  $('sim').innerHTML = `
  <div class="grp"><h3>טיסה</h3>${flyControls()}
    <div class="ln"><span>TAS <b id="vTas">${ac.tasCmd}</b> KT</span></div><input type="range" id="iTas" min="120" max="320" step="5" value="${ac.tasCmd}">
    <div class="ln"><span>גובה מטרה <b id="vAlt">${ac.tgtAlt}</b> FT</span></div><input type="range" id="iAlt" min="0" max="28000" step="500" value="${ac.tgtAlt}">
    <div class="ln"><span>רוח <b id="vWind">${pad(S.wind.dir, 3)}T/${S.wind.spd}</b> KT</span></div>
    <label class="ln"><span>כיוון</span></label><input type="range" id="iWd" aria-label="כיוון רוח" min="0" max="355" step="5" value="${S.wind.dir}"><label class="ln"><span>עוצמה</span></label><input type="range" id="iWs" aria-label="עוצמת רוח" min="0" max="80" step="1" value="${S.wind.spd}">
    <button class="btn" id="bRepo">הצב מטוס בתחילת הנתיב הפעיל</button>
  </div>
  <div class="grp"><h3>פאנל NSEL / NPWR</h3>
    <div class="ln"><span>FMS MODE</span>${seg('sMil', [['MIL', 'MIL'], ['CIV', 'CIV']], S.milciv)}</div>
    <div class="ln"><span>FMS SEL (מזין את הט"א)</span>${seg('sSel', [[1, 'FMS 1'], [2, 'FMS 2']], S.fmsSel)}</div>
    <div class="ln"><span>CDU מוצג</span>${seg('sView', [[1, 'CDU 1'], [2, 'CDU 2']], S.view)}</div>
  </div>
  <div class="grp"><h3>תקלות לתרגול</h3>
    <div class="ln"><span>אובדן GPS (DR)</span>${seg('sGps', [[0, 'תקין'], [1, 'תקלה']], S.gpsFail ? 1 : 0, { 1: 'warn' })}</div>
    <div class="ln"><span>כשל FMS (יחידה)</span>${seg('sFail', [[0, 'תקין'], [1, 'FMS 1'], [2, 'FMS 2']], S.fmsFail || 0, { 1: 'warn', 2: 'warn' })}</div>
  </div>
  <div class="grp help"><h3>טיפים לממשק</h3>
    <ul>
      <li>לחיצה ארוכה (שנייה) על <code>SP</code> פותחת את SCRATCHPAD EDITOR, על <code>CLR</code> מוחקת את כל השורה (לא הודעות), ועל <code>INIT REF</code> פותחת MESSAGE RECALL. הודעת alert בענבר חייבת אישור ב-<code>CLR</code> לפני הזנה.</li>
      <li><code>CLR</code> כשהשורה ריקה כותב <code>DELETE</code>; לחיצה על נקודה מחליפה אותה ב-DISCO.</li>
      <li>קיצורים: <code>/H</code> <code>/S</code> <code>/O</code> <code>/R</code> <code>/T</code> <code>/A</code> <code>/C</code> <code>/D</code> <code>/</code> ואז מקש הבחירה שליד הנקודה ב-LEGS, או צמוד לנקודה: <code>ABC/H</code>.</li>
      <li>נקודה חדשה: שם מה-DB, <code>N3120.2/E03520.3</code>, <code>N60W146</code>, <code>WIL180/5</code> (PBD), <code>WIL180/NEGEV090</code> (PB-PB), <code>KSEFA/20</code> (along-track).</li>
      <li>אילוץ מהירות/גובה במקש הימני ב-LEGS: <code>280/1600A</code>, <code>FL350B</code>, <code>300-320</code>, <code>350</code> (=FL350).</li>
      <li>עריכת מסלול פעיל = MOD + EXEC (ביטול ERASE); מסלול לא-פעיל = CANCEL/CONFIRM.</li>
      <li>OFFSET (באוויר): <code>R0.2</code> בשורת OFFSET בדף RTE ואז EXEC; ביטול <code>0</code> + EXEC.</li>
      <li>מקש LEGS חוזר מדפדף (NEXT) בתוך LEGS/ETA/POS ועובר לדף הבא בסוף; <code>+/-</code> ראשון מינוס, שני פלוס. מקשי <code>RADIO</code>/<code>FUEL</code>/<code>MENU</code> פותחים את דפיהם.</li>
      <li>מקלדת פיזית: אותיות/ספרות, Backspace = CLR, Enter = EXEC, F1–F6 / F7–F12 = מקשי בחירה.</li>
    </ul>
    <p>שדות לדוגמה: LLNV LLOV LLBG LLHA LLER · נתיבי CO: LLNVLLOV1, LLNVLLNV1, DZTRNG1 ועוד.</p>
  </div>
  <div class="grp"><h3>איפוס</h3><button class="btn red" id="bReset">${S.flags.confirmReset ? 'לחץ שוב לאישור איפוס מלא' : 'איפוס האמולטור לברירת מחדל'}</button></div>`;
  $('quick').innerHTML = `<div class="grp" dir="rtl" style="width:100%;max-width:640px">${flyControls()}</div>`;
}
function bindPanels() {
  const onSeg = (id, v) => {
    switch (id) {
      case 'sGnd': setAir(v === 'a'); break;
      case 'sMode': S.ac.mode = v; if (v === 'HDG') S.ac.hdgCmd = Math.round(S.ac.hdg); break;
      case 'sSpd': S.simSpeed = +v; break;
      case 'sMil': if (S.milciv !== v) { S.milciv = v; reboot(); } break;
      case 'sSel': S.fmsSel = +v; break;
      case 'sView': S.view = +v; break;
      case 'sGps': S.gpsFail = v === '1'; if (S.gpsFail) msgAll(S.milciv === 'MIL' ? 'EGI NAV LOST' : 'GPS NAV LOST'); else { clearMsgAll('EGI NAV LOST'); clearMsgAll('GPS NAV LOST'); } break;
      case 'sFail': {
        S.fmsFail = +v; clearMsgAll('FMS FAILED');
        if (S.fmsFail) { const o = other(S.units[S.fmsFail - 1]); postMsg(o, 'FMS FAILED'); } // failed CDU is blank; other FMS alerts
        break;
      }
    }
    buildSim(); renderCdu(); save();
  };
  document.body.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const sg = b.closest('.seg'); if (sg && b.dataset.v != null) return onSeg(sg.id, b.dataset.v);
    if (b.dataset.s === 'sHdg') { S.ac.hdgCmd = norm360(S.ac.hdgCmd + +b.dataset.d); if (S.ac.mode === 'LNAV') { S.ac.mode = 'HDG'; } buildSim(); return; }
    if (b.id === 'bRepo') { reposition(); renderCdu(); return; }
    if (b.id === 'bReset') { if (S.flags.confirmReset) hardReset(); else { S.flags.confirmReset = true; buildSim(); setTimeout(() => { S.flags.confirmReset = false; buildSim(); }, 4000); } return; }
    if (b.dataset.tab) { document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b)); document.querySelectorAll('.panel').forEach(p => p.classList.toggle('on', p.id === b.dataset.tab)); layout(); drawMap(); return; }
    if (b.id === 'rngUp' || b.id === 'rngDn') { const R = MAP.ranges, i = R.indexOf(MAP.range); MAP.range = R[clamp(i + (b.id === 'rngUp' ? 1 : -1), 0, R.length - 1)]; $('rngLbl').textContent = MAP.range; drawMap(); return; }
    if (b.id === 'orient') { MAP.trkUp = !MAP.trkUp; b.textContent = MAP.trkUp ? 'TRK UP' : 'N UP'; drawMap(); }
  });
  $('sim').addEventListener('input', e => {
    const t = e.target, v = +t.value;
    if (t.id === 'iTas') { S.ac.tasCmd = v; $('vTas').textContent = v; }
    if (t.id === 'iAlt') { S.ac.tgtAlt = v; $('vAlt').textContent = v; }
    if (t.id === 'iWd') S.wind.dir = v;
    if (t.id === 'iWs') S.wind.spd = v;
    if (t.id === 'iWd' || t.id === 'iWs') $('vWind').textContent = pad(S.wind.dir, 3) + 'T/' + S.wind.spd;
  });
}

// ---------- boot ----------
// Every load is a power-up: annunciator test -> self test -> IDENT (3-3/3-4).
// Airborne restore is a warm start (flight plan/MOD retained); on ground it
// is a cold start (MOD/scratchpad/messages cleared, routes/user DB retained).
const _loaded = load();
if (!_loaded) { initUnits(); goPage(S.units[0], 'IDENT'); goPage(S.units[1], 'IDENT'); }
if (S.fmsFail === true) S.fmsFail = S.fmsSel || 2; // migrate old global-fail saves
if (!S.fmsFail) S.fmsFail = 0;
// fill fields added after older saves (INIT/REF audit fixes)
S.setup = Object.assign({ mag: 'MAG', time: 'UTC', off: 0, coord: 'LAT_LONG', datum: 'WGS84' }, S.setup);
if (S.setup.mag === 'TRU') S.setup.mag = 'TRUE';
S.efis = Object.assign({ NAVAID: true, NDB: true, AIRPORT: true, 'USER WPT': true, SARSAT: true, 'BULLS EYE': true, 'MOD RTE': true, PLATFORM: true, 'INACT RTE': true }, S.efis);
S.log = Object.assign({ to: null, ldg: null, miles: 0, landings: 0, infl: 0 }, S.log);
if (!S.timer || S.timer.kind === undefined) S.timer = { kind: null, clock: null, remain: 0, target: null, running: false };
if (S.timer.running) S.timer.target = S.simT + (S.timer.remain || 0) * 1000; // clock resets on load
S.tempWpts = S.tempWpts || []; S.sarDef = S.sarDef || null; S.predef = S.predef || {}; S.deselect = S.deselect || [];
S.posInit = S.posInit || { refId: null, setPos: null }; S.efisRef = S.efisRef || 'PPOS';
if (S.hybrid === undefined) S.hybrid = true; if (!S.navT0) S.navT0 = S.simT;
S.units.forEach(u => { u.cdu.unacked = u.cdu.unacked || []; u.cdu.recall = (u.cdu.recall || []).map(m => typeof m === 'string' ? { t: m, fmu: null } : m); u.cdu.inact = u.cdu.inact || null; u.cdu.restore = !!u.cdu.restore; u.data.backtrack = u.data.backtrack || []; });
S.plan = Object.assign({ transAlt: 18000, transLvl: 180, wind: null, tas: 480, defined: false }, S.plan);
if (S.qnh == null) S.qnh = 1013; if (S.hsiScale === undefined) S.hsiScale = null;
if (S.ac.tasCmd == null) S.ac.tasCmd = 240;
// per-FMS settings: seed from globals for old saves (clone if independent)
S.units.forEach(u => { if (!u.data.settings) settingsOf(u.data); });
S._settingsUnit = 0; S._settingsData = null; applySettings(U());
powerUp(!S.ac.onGnd);
buildCdu(); bindKeys(); buildSim(); bindPanels();
layout(); addEventListener('resize', layout);
if (document.fonts) document.fonts.ready.then(layout);
renderCdu();
let last = performance.now(), saveT = 0, panelT = 0;
setInterval(() => {
  const now = performance.now(), dt = Math.min(0.5, (now - last) / 1000); last = now;
  simTick(dt);
  renderCdu(); drawMap();
  if ((panelT += dt) > 1) { panelT = 0; document.querySelectorAll('#sGnd button').forEach(b => { const on = (b.dataset.v === 'a') !== S.ac.onGnd; b.className = on ? 'on' + (b.dataset.v === 'a' ? ' air' : '') : ''; }); const q = $('quick'); if (q.offsetParent) q.querySelector('#sHdg') && (q.querySelectorAll('output').forEach(o => { const mv = S.setup.mag === 'MAG' ? magVar(S.ac.lat, S.ac.lon) : 0; o.textContent = pad(Math.round(norm360(S.ac.hdgCmd - mv)) % 360 || 360, 3) + (mv ? '°' : 'T'); })); }
  if ((saveT += dt) > 3) { saveT = 0; save(); }
}, 200);
addEventListener('pagehide', save);
window.__fms = { S, U, PAGES, typeCh, funcKey, lsk, clrShort, clrLong, simTick, setAir, reposition };
}
