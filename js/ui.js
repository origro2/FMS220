// UI: CDU rendering, keyboard, side panels, persistence, main loop
{
const $ = id => document.getElementById(id);
const SAVE_KEY = 'fms-cdu-trainer-v1';

// ---------- persistence ----------
function save() {
  try {
    const shared = S.units[0].data === S.units[1].data;
    const units = S.units.map(u => ({ data: u.data, custom: u.custom, cdu: { page: u.cdu.page === 'SELECT' ? 'IDENT' : u.cdu.page, p: u.cdu.page === 'SELECT' ? 0 : u.cdu.p, ctx: u.cdu.page === 'SELECT' ? {} : u.cdu.ctx, sp: u.cdu.sp, msgs: u.cdu.msgs, recall: u.cdu.recall, mod: u.cdu.mod, pendAct: u.cdu.pendAct, color: u.cdu.color, brt: u.cdu.brt, px: u.cdu.px, py: u.cdu.py } }));
    const o = { v: 1, UID, shared, units, S: Object.assign({}, S, { units: undefined, flags: {} }) };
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
  r.setProperty('--fl', (cw * 1.62) + 'px'); r.setProperty('--fs', (cw * 1.3) + 'px');
  r.setProperty('--kh', kh + 'px'); r.setProperty('--kg', Math.max(3, w * 0.012) + 'px');
  const top = rh * 0.25 + 2;
  ['lskL', 'lskR'].forEach(id => [...$(id).children].forEach((b, i) => { b.style.top = (top + rh * (2 * (i + 1)) + rh / 2) + 'px'; }));
}

// ---------- CDU construction ----------
function buildCdu() {
  $('ann').innerHTML = ['FAIL', 'MSG', 'POS', 'OFST', 'NPA', 'GSM', 'SMS'].map(a => `<span id="an${a}">${a}</span>`).join('');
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
  const scr = $('scrIn');
  scr.classList.toggle('mono', !c.color);
  scr.style.transform = `translate(${c.px * 2}px,${c.py * 2}px)`;
  scr.style.setProperty('--brt', String(c.brt));
  let boot = c.boot && Date.now() < c.boot;
  scr.classList.toggle('boot', !!boot);
  if (S.fmsFail) {
    G.m(5, 'FMS ' + u.n + ' FAILED', 'a'); G.m(7, 'DO NOT USE', 'a', true); G.m(9, 'SEE MAINT MESSAGES', 'w', true);
  } else if (boot) {
    G.m(3, 'FMS ' + u.n, 'g'); G.m(5, 'SELF TEST IN PROGRESS', 'g', true); G.m(7, 'NAV SOURCE: ' + (S.milciv === 'MIL' ? 'EGI' : 'GPS'), 'g', true);
  } else {
    if (c.boot) c.boot = 0;
    const pg = PAGES[c.page] || PAGES.IDENT;
    const n = pg.n ? pg.n(u) : 1; if (c.p >= n) c.p = n - 1;
    try { pg.render(G, u, c.p); } catch (e) { G.t(12, 0, 'ERR ' + String(e.message).substr(0, 20), 'a', true); console.error(e); }
    // scratchpad
    if (c.msgs.length) G.t(13, 0, c.msgs[0].substr(0, 24), 'w');
    else if (c.del) G.t(13, 0, 'DELETE', 'w');
    else if (c.page !== 'SPED') G.t(13, 0, c.sp.substr(-24), 'w');
  }
  const rows = scr.children;
  for (let r = 0; r < 14; r++) {
    let h = '';
    for (const cell of G.c[r]) {
      if (!cell) { h += '<i> </i>'; continue; }
      h += `<i class="${cell.clr}${cell.sm ? ' s' : ''}${cell.inv ? ' v' : ''}">${esc(cell.ch)}</i>`;
    }
    if (rows[r]._h !== h) { rows[r].innerHTML = h; rows[r]._h = h; }
  }
  // annunciators
  const live = u.data.routes[u.data.act];
  const lit = { FAIL: S.fmsFail, MSG: c.msgs.length > 0, POS: S.gpsFail, OFST: !!live.offset };
  for (const k of ['FAIL', 'MSG', 'POS', 'OFST', 'NPA', 'GSM', 'SMS']) { const e = $('an' + k); e.classList.toggle('lit', !!lit[k]); e.classList.toggle('wht', k === 'OFST'); }
  document.querySelector('[data-k=EXEC]').classList.toggle('lit', !!(c.mod || c.pendAct >= 0) && !boot);
  $('unitLbl').textContent = 'CDU ' + u.n + (u.data.sync ? '' : ' INDEP');
  $('stat').innerHTML = `<span class="${S.ac.onGnd ? '' : 'air'}">${S.ac.onGnd ? 'GND' : 'AIR'}</span><span class="z"> ${fmtZ(S.simT)}</span>${S.simSpeed > 1 ? ' ×' + S.simSpeed : ''}`;
}

// ---------- key handling ----------
function blocked(u) { return S.fmsFail || (u.cdu.boot && Date.now() < u.cdu.boot); }
function typeCh(ch) {
  const u = U(), c = u.cdu; if (blocked(u)) return;
  if (c.msgs.length) return; // a message must be cleared first
  if (c.del) { c.del = false; c.sp = ''; }
  if (c.page === 'SPED') { if (c.sp.length < 24) { c.sp = c.sp.slice(0, c.cur) + ch + c.sp.slice(c.cur); c.cur++; } return; }
  if (c.sp.length < 24) c.sp += ch;
}
function clrShort() {
  const u = U(), c = u.cdu; if (blocked(u)) return;
  if (c.msgs.length) { c.msgs.shift(); return; }
  if (c.page === 'SPED') { if (c.cur > 0) { c.sp = c.sp.slice(0, c.cur - 1) + c.sp.slice(c.cur); c.cur--; } return; }
  if (c.del) { c.del = false; return; }
  if (c.sp) { c.sp = c.sp.slice(0, -1); return; }
  c.del = true;
}
function clrLong() { const c = U().cdu; if (c.msgs.length) c.msgs = []; c.sp = ''; c.del = false; c.spSrc = null; if (c.page === 'SPED') c.cur = 0; }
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
    case 'DEPARR': return pageKey('DEPARR', u => goPage(u, 'DEPARR'));
    case 'LEGS': return pageKey('LEGS', openLegs);
    case 'PROG': return pageKey('PROG', u => goPage(u, 'PROG', 0, { ete: c.page === 'PROG' ? c.ctx.ete : false }));
    case 'NEXT': case 'PREV': {
      const pg = PAGES[c.page]; const n = pg.n ? pg.n(u) : 1;
      c.p = (c.p + (k === 'NEXT' ? 1 : n - 1)) % n; return;
    }
    case 'EXEC': return execute(u);
    case 'MARK': return goPage(u, 'MARK', 0, { pos: { lat: S.ac.lat, lon: S.ac.lon }, t: S.simT, id: tempName(u, 'MRK') });
    case 'FIX': return goPage(u, 'FIX', 0, {});
    case 'HOLD': {
      const rt = viewRoute(u, u.data.act);
      const l = rt.legs.find((x, i) => i >= Math.max(rt.act, 0) && x.hold);
      if (l) return goPage(u, 'HOLD', 0, { ri: u.data.act, uid: l.uid });
      if (!c.msgs.length) { c.sp = 'H/'; c.del = false; }
      if (c.page !== 'LEGS') openLegs(u);
      return;
    }
    case 'MENU': case 'RADIO': case 'FUEL': return msg(u, 'KEY NOT IN USE');
  }
}
function lsk(id) {
  const u = U(), c = u.cdu; if (blocked(u)) return;
  if (c.msgs.length && c.sp === '' && !c.del) { /* allow selecting with message showing */ }
  const pg = PAGES[c.page]; const fn = pg && pg[id];
  if (fn) { try { fn.call(pg, u); } catch (e) { console.error(e); msg(u, 'INVALID ENTRY'); } }
}

function bindKeys() {
  const held = {};
  const press = (el, e) => {
    const k = el.dataset.k, L = el.dataset.lsk;
    el.classList.add('dn');
    if (L) { lsk(L); renderCdu(); return; }
    if (k === 'SP' || k === 'CLR' || k === 'BRT') {
      held[k] = { t: Date.now(), long: false };
      held[k].timer = setTimeout(() => {
        held[k].long = true;
        if (k === 'CLR') clrLong();
        if (k === 'SP') { const u = U(); if (!blocked(u)) { const c = u.cdu; const back = { page: c.page, p: c.p, ctx: c.ctx }; goPage(u, 'SPED', 0, { back }); c.cur = c.sp.length; } }
        if (k === 'BRT') { const c = U().cdu; c.brtDir = -c.brtDir; held.BRT.iv = setInterval(() => { c.brt = clamp(c.brt + c.brtDir * 0.05, 0.25, 1.3); renderCdu(); }, 80); }
        renderCdu();
      }, k === 'BRT' ? 250 : 1000);
      return;
    }
    if (/^[A-Z0-9]$/.test(k) || k === '/' || k === '.') typeCh(k);
    else if (k === '+/-') typeCh('-');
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
      if (k === 'BRT') { const c = U().cdu; c.brtDir = -c.brtDir; c.brt = clamp(c.brt + c.brtDir * 0.1, 0.25, 1.3); }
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
    else if (k === '-') typeCh('-');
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
    <div class="ln"><span>כשל FMS</span>${seg('sFail', [[0, 'תקין'], [1, 'תקלה']], S.fmsFail ? 1 : 0, { 1: 'warn' })}</div>
  </div>
  <div class="grp help"><h3>טיפים לממשק</h3>
    <ul>
      <li>לחיצה ארוכה (שנייה) על <code>SP</code> פותחת את SCRATCHPAD EDITOR, ועל <code>CLR</code> מוחקת את כל השורה.</li>
      <li><code>CLR</code> כשהשורה ריקה כותב <code>DELETE</code>; לחיצה על נקודה מחליפה אותה ב-DISCO.</li>
      <li>קיצורים: <code>H/</code> <code>S/</code> <code>O/</code> <code>R/</code> <code>T/</code> <code>A/</code> <code>D/</code> <code>/</code> ואז מקש הבחירה שליד הנקודה ב-LEGS.</li>
      <li>נקודה חדשה: שם מה-DB, <code>N3120.2/E03520.3</code>, או <code>WIL180/5</code>.</li>
      <li>אילוץ גובה: <code>2000B</code> / <code>691A</code> במקש הימני שליד הנקודה.</li>
      <li>OFFSET (באוויר): <code>R0.2</code> בשורת OFFSET בדף RTE.</li>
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
      case 'sGps': S.gpsFail = v === '1'; if (S.gpsFail) msgAll(S.milciv === 'MIL' ? 'EGI NAV LOST' : 'GPS NAV LOST'); break;
      case 'sFail': S.fmsFail = v === '1'; if (S.fmsFail) msgAll('FMS FAILED'); break;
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
if (!load()) { initUnits(); goPage(S.units[0], 'IDENT'); goPage(S.units[1], 'IDENT'); }
if (S.ac.tasCmd == null) S.ac.tasCmd = 240;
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
