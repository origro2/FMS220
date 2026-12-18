// Core state, database lookup, route model and editing
// Route edit model (book ch.3/5/9, App.A):
//  - active route edits go to a MOD copy, applied with [EXEC], cancelled with ERASE (6L)
//  - inactive route edits go to a draft copy, shown with <CANCEL  SAVE?  CONFIRM> (6L/6R)
//  - erasing the active route / deleting ORIGIN shows RESTORE in 6L instead of ERASE
// Slash leg functions are suffixes: /H hold, /S search, /O fly-over, /T tactical DTO,
// /A tactical approach, /R radial-to, /C CARP, /D discontinuity, / cancel (App.A A-292).
let UID = 1;
const uid = () => UID++;
const clone = o => JSON.parse(JSON.stringify(o));

const S = {
  ac: { lat: 31.2083, lon: 35.0123, trk: 300, gs: 0, tas: 240, alt: 1330, tgtAlt: 8000, onGnd: true, mode: 'LNAV', hdg: 300, hdgCmd: 300 },
  wind: { dir: 270, spd: 20 },
  simSpeed: 1, simT: Date.now(),
  milciv: 'MIL', fmsSel: 2, view: 1,
  gpsFail: false, fmsFail: 0, // 0 = none, 1/2 = failed FMS unit (major failure, display blank)
  syncBusyUntil: 0,
  anp: 0.05, rnpMan: null, hsiScale: null, qnh: 1013,
  log: { to: null, ldg: null, miles: 0, landings: 0, infl: 0 },
  timer: { kind: null, clock: null, remain: 0, target: null, running: false },
  setup: { mag: 'MAG', time: 'UTC', off: 0, coord: 'LAT_LONG', datum: 'WGS84' },
  plan: { transAlt: 18000, transLvl: 180, wind: null, tas: 480, defined: false }, // CRZ TAS default FIX 480
  efis: { NAVAID: true, NDB: true, AIRPORT: true, 'USER WPT': true, SARSAT: true, 'BULLS EYE': true, 'MOD RTE': true, PLATFORM: true, 'INACT RTE': true },
  efisRef: 'PPOS', tempWpts: [], predef: {}, posInit: { refId: null, setPos: null }, deselect: [], hybrid: true, navT0: Date.now(),
  carp: null,
  units: [],
  flags: {},
};

function mkRoute() {
  return { name: '', inv: false, origin: '', dest: '', runway: '', flt: '', dmap: false, legs: [], act: -1, from: null,
    offset: 0, holdRun: null, sarRun: null, sarResume: null, mission: false, turning: false, rta: null };
}
function mkData() {
  return { routes: [mkRoute(), mkRoute()], act: 0, user: DEFAULT_USER(), sync: true, backtrack: [], settings: null };
}
function mkCdu() {
  return { page: 'IDENT', p: 0, sp: '', msgs: [], unacked: [], mod: null, inact: null, restore: false, pendAct: -1, del: false, spSrc: null, ctx: {},
    color: true, brt: 1, brtDir: -1, px: 0, py: 0, boot: 0, cur: -1, recall: [], viewRte: -1, hl: null };
}
function mkUnit(n, data) { return { n, data, custom: DEFAULT_CUSTOM(), cdu: mkCdu() }; }
function initUnits() {
  const d = mkData();
  S.units = [mkUnit(1, d), mkUnit(2, d)];
}
const U = () => S.units[S.view - 1];
const other = u => S.units[2 - u.n];
function dataOfRoute(rt) { const u = S.units.find(x => x.data.routes.includes(rt)); return u ? u.data : null; }

// ---------- messages ----------
// Three scratchpad types (book 2-21/2-22, App.E E-1/E-2):
//  - System Alert: amber, highest priority, cannot be typed over, must be
//    acknowledged with CLR (or by viewing MESSAGE RECALL) before data entry,
//    listed in MESSAGE RECALL with '*' while unacknowledged, lights MSG,
//    auto-clears when its condition clears. In synchronized dual operation
//    alerts are synchronized to both FMSs (book 3-33).
//  - Data Entry advisory: leading '!', white, no recall, no MSG annunciator.
//  - Status Advisory: white, lowest priority, can be typed over, no recall.
// Maintenance alerts never appear in the scratchpad (MAINT MESSAGES only).
const STATUS_MSGS = ['END OF OFFSET', 'END OF OFFSET ON EXEC', 'END OF SEARCH',
  'TRANS ALT/LVL MISMATCH', 'CHECK TRANS/ALT LVL', 'SLOWDOWN', 'GREEN LIGHT', 'RED LIGHT'];
const isStatusMsg = t => STATUS_MSGS.includes(t) || / HOLD ENTRY$/.test(t) ||
  /^(20|10|1) MIN TO CARP$/.test(t) || t === '5 SEC TO CARP' || t === 'NO INTERCEPT \u2013 SEL HDG (EDIT)';
const msgType = t => t[0] === '!' ? 'data' : isStatusMsg(t) ? 'status' : 'alert';
// internal alert priority, highest first (App.E: highest at top of recall)
const ALERT_PRIO = ['FMS FAILED', 'ROUTE CORRUPTION', 'FMS-FMS POS DISAGREE', 'EGI NAV LOST',
  'GPS NAV LOST', 'CHECK ANP', 'LNAV APPR ACTIVE', 'INDEPENDENT OP', 'ACT RTE DISAGREE',
  'ACTIVE WPT DISAGREE', 'NAV DB EXPIRED', 'END OF ROUTE', 'NO INTERCEPT \u2013 SEL HDG',
  'LNAV TO DISENGAGE', 'UNABLE HOLD SIZE', 'HIGH SAR SPEED', 'END OF OFFSET NEXT WPT', 'TIMER ALARM'];
function msgPrio(t) {
  const ty = msgType(t);
  if (ty === 'alert') { const i = ALERT_PRIO.indexOf(t); return i < 0 ? 100 : i; }
  return ty === 'data' ? 200 : 300;
}
const sortMsgs = c => c.msgs.sort((a, b) => msgPrio(a) - msgPrio(b));
const hasAlert = u => u.cdu.msgs.some(m => msgType(m) === 'alert');
function postMsg(u, text) {
  const c = u.cdu;
  if (!c.msgs.includes(text)) { c.msgs.push(text); sortMsgs(c); }
  if (msgType(text) === 'alert') {
    if (!c.recall.some(m => (m.t || m) === text)) c.recall.push({ t: text, fmu: u.data.sync ? null : u.n });
    c.recall.sort((a, b) => msgPrio(a.t || a) - msgPrio(b.t || b));
    if (!c.unacked.includes(text)) c.unacked.push(text);
  }
}
function msg(u, text) {
  // NO INTERCEPT raised while editing is a status advisory; after EXEC the
  // same text is an alert. Callers in edit context use adv() with (EDIT) tag
  // stripped for display via msgDisplay().
  if (msgType(text) === 'alert' && u.data.sync) S.units.forEach(x => postMsg(x, text));
  else postMsg(u, text);
}
// status advisory: scratchpad only, no recall entry, can be typed over
function adv(u, text) { postMsg(u, text === 'NO INTERCEPT \u2013 SEL HDG' ? text + ' (EDIT)' : text); }
const msgDisplay = t => t.replace(/ \(EDIT\)$/, '');
function msgAll(text) { S.units.forEach(u => postMsg(u, text)); }
function clearMsg(u, text) { // condition corrected: drop everywhere
  const c = u.cdu;
  c.msgs = c.msgs.filter(m => m !== text && m !== text + ' (EDIT)');
  c.recall = c.recall.filter(m => (m.t || m) !== text);
  c.unacked = (c.unacked || []).filter(m => m !== text);
  if (c.recallSeen) c.recallSeen = c.recallSeen.filter(m => m !== text);
}
function clearMsgAll(text) { S.units.forEach(u => clearMsg(u, text)); }
// CLR acknowledges the highest-priority message shown; the next one appears.
// The alert stays in MESSAGE RECALL while its condition remains (2-14).
function ackTopMsg(u) {
  const c = u.cdu; if (!c.msgs.length) return false;
  const t = c.msgs.shift();
  c.unacked = (c.unacked || []).filter(m => m !== t);
  return true;
}
// MSG annunciator suppression in critical phases (App.E E-2..E-4, configured):
// takeoff until 60 s airborne or +35 ft; approach from MAP as TO until on
// ground stopped or 90 s after MAP sequencing. Critical alerts still light it.
const MSG_CRITICAL = ['CHECK ANP', 'FMS FAILED', 'FMS-FMS POS DISAGREE', 'GPS NAV LOST',
  'EGI NAV LOST', 'INDEPENDENT OP', 'LNAV APPR ACTIVE', 'ROUTE CORRUPTION'];
function criticalPhase(u) {
  const ac = S.ac, F = S.flags;
  if (!ac.onGnd && F.toT != null && S.simT - F.toT < 60000 && ac.alt - (F.toAlt || 0) < 35) return true;
  const rt = u.data.routes[u.data.act], to = rt.legs[rt.act];
  if (!ac.onGnd && to && to.role === 'MAP') return true;
  if (!ac.onGnd && F.mapSeqT != null && S.simT - F.mapSeqT < 90000) return true;
  return false;
}
function msgAnnunciator(u) {
  const un = u.cdu.unacked || [];
  if (!un.length) return false;
  if (!criticalPhase(u)) return true;
  return un.some(t => MSG_CRITICAL.includes(t));
}
function invalid(u) { msg(u, '!INVALID ENTRY'); }

// ---------- per-FMS settings (synchronized = shared, independent = separate) ----------
// FMS settings, plan data, timer, EFIS selections, temp waypoints etc. live
// in u.data.settings; the S.* globals mirror the viewed unit so page code
// keeps working. In sync both units share one data object (hence settings);
// in independent operation no entry on one FMS is reflected on the other
// (book 3-33/3-35).
const SETTING_KEYS = ['setup', 'plan', 'timer', 'efis', 'efisRef', 'qnh', 'rnpMan',
  'hsiScale', 'tempWpts', 'predef', 'posInit', 'deselect', 'hybrid'];
function settingsOf(d) {
  if (!d.settings) {
    d.settings = {};
    SETTING_KEYS.forEach(k => d.settings[k] = clone(S[k] === undefined ? null : S[k]));
  }
  return d.settings;
}
function storeSettings() {
  const n = S._settingsUnit; if (!n || !S.units[n - 1]) return;
  const st = settingsOf(S.units[n - 1].data);
  SETTING_KEYS.forEach(k => st[k] = S[k]);
}
function applySettings(u) {
  if (S._settingsUnit === u.n && S._settingsData === u.data) return;
  storeSettings();
  const st = settingsOf(u.data);
  SETTING_KEYS.forEach(k => S[k] = st[k]);
  S._settingsUnit = u.n; S._settingsData = u.data;
}

// ---------- lookup ----------
function allPts(u) {
  return [].concat(u.data.user.wpts, S.tempWpts || [], u.custom.wpts, NAVDB.airports, NAVDB.vhf, NAVDB.ndb, NAVDB.fixes);
}
function findPts(u, id) { return allPts(u).filter(p => p.id === id).map(p => Object.assign({}, p)); }
function findAirport(id) { return NAVDB.airports.find(a => a.id === id); }
function tempCount(u) {
  let n = (S.tempWpts || []).length;
  u.data.routes.forEach(r => r.legs.forEach(l => { if (l.temp) n++; }));
  if (u.cdu.mod) u.cdu.mod.legs.forEach(l => { if (l.temp) n++; });
  if (u.cdu.inact) u.cdu.inact.rt.legs.forEach(l => { if (l.temp) n++; });
  return n;
}
function tempName(u, base) {
  base = base.replace(/[^A-Z0-9]/g, '').substr(0, 3);
  const used = new Set(allPts(u).map(p => p.id));
  u.data.routes.forEach(r => r.legs.forEach(l => used.add(l.id)));
  if (u.cdu.mod) u.cdu.mod.legs.forEach(l => used.add(l.id));
  if (u.cdu.inact) u.cdu.inact.rt.legs.forEach(l => used.add(l.id));
  for (let i = 1; i < 100; i++) { const n = base + pad(i, 2); if (!used.has(n)) return n; }
  return base + '99';
}
// Split a trailing slash leg-function: 'ABC/H' -> {base:'ABC', fn:'/H'}; '/H' -> {base:'', fn:'/H'}
const SLASH_FNS = ['/H', '/S', '/O', '/T', '/A', '/R', '/C', '/D', '/'];
function splitSlash(s) {
  const m = /^(.+?)(\/[HSOTARCD])$/.exec(s);
  if (m) return { base: m[1], fn: m[2] };
  if (SLASH_FNS.includes(s)) return { base: '', fn: s };
  if (/^.+\/$/.test(s)) return { base: s.slice(0, -1), fn: '/' };
  return { base: s, fn: null };
}
function mkTempPt(u, p, baseId) {
  if (tempCount(u) >= 99) { msg(u, '!TEMP DATABASE FULL'); return null; }
  return Object.assign(p, { id: tempName(u, baseId || 'TMP'), kind: 'WPT', db: 'TEMP', temp: true });
}
// Intersection of two radials (PB-PB, book 5-8): local tangent-plane solution
function radialIntersect(a, brgA, b, brgB) {
  const kx = Math.cos(a.lat * D2R) * 60, ky = 60;
  const ax = a.lon * kx, ay = a.lat * ky, bx = b.lon * kx, by = b.lat * ky;
  const dax = Math.sin(brgA * D2R), day = Math.cos(brgA * D2R);
  const dbx = Math.sin(brgB * D2R), dby = Math.cos(brgB * D2R);
  const den = dax * dby - day * dbx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((bx - ax) * dby - (by - ay) * dbx) / den;
  const s = ((bx - ax) * day - (by - ay) * dax) / den;
  if (t < 0 || s < 0) return null;
  return { lat: (ay + t * day) / ky, lon: (ax + t * dax) / kx };
}
// Resolve scratchpad text to a point. cb(pt) may be called later (duplicate selection page).
// Supports lat/lon (incl. short N60W146), PBD (ABC180/5) and PB-PB (ABC180/DEF090).
function resolvePt(u, s, cb) {
  const ll = parseLatLon(s);
  if (ll) {
    if (tempCount(u) >= 99) return msg(u, '!TEMP DATABASE FULL');
    // degree-cell name is a configuration option (book 5-10); if another point
    // already owns it at different coordinates, fall back to a serial WPTnn
    // name so two points in one degree cell never share an ident.
    let id = (ll.lat < 0 ? 'S' : 'N') + pad(Math.floor(Math.abs(ll.lat)), 2) + (ll.lon < 0 ? 'W' : 'E') + pad(Math.floor(Math.abs(ll.lon)), 3);
    const clash = allPts(u).some(p => p.id === id && gDist(p, ll) > 0.01) ||
      u.data.routes.some(r => r.legs.some(l => l.id === id && gDist(l, ll) > 0.01));
    if (clash) id = tempName(u, 'WPT');
    return cb(Object.assign(ll, { id, kind: 'WPT', db: 'TEMP', temp: true }));
  }
  let m = /^([A-Z0-9]+?)(\d{3})\/([A-Z0-9]+?)(\d{3})$/.exec(s); // PB-PB
  if (m) {
    const b1 = +m[2], b2 = +m[4];
    if (b1 > 360 || b2 > 360) return invalid(u);
    return resolvePt(u, m[1], r1 => resolvePt(u, m[3], r2 => {
      const mv = p => S.setup.mag === 'MAG' ? magVar(p.lat, p.lon) : 0;
      const p = radialIntersect(r1, (b1 % 360) + mv(r1), r2, (b2 % 360) + mv(r2));
      if (!p) return msg(u, '!OUT OF RANGE');
      const t = mkTempPt(u, p, r1.id); if (t) cb(t);
    }));
  }
  m = /^([A-Z0-9]+?)(\d{3})\/(\d{1,3}(?:\.\d)?)$/.exec(s); // PBD
  if (m) {
    const brg = +m[2], d = +m[3];
    if (brg > 360 || d <= 0) return invalid(u);
    return resolvePt(u, m[1], ref => {
      const p = gDest(ref, (brg % 360) + (S.setup.mag === 'MAG' ? magVar(ref.lat, ref.lon) : 0), d);
      const t = mkTempPt(u, p, ref.id); if (t) { t._pbd = { fix: ref.id, crs: brg % 360, dis: d }; cb(t); }
    });
  }
  if (!/^[A-Z0-9]{1,7}$/.test(s)) return invalid(u);
  const list = findPts(u, s);
  if (!list.length) return msg(u, '!NOT IN DATABASE');
  if (list.length === 1) return cb(list[0]);
  goPage(u, 'SELECT', 0, { list, cb, id: s, ref: u.cdu.ctx._selRef || null, back: { page: u.cdu.page, p: u.cdu.p, ctx: u.cdu.ctx } });
}
// Along-track point (book 5-9): 'KILLA/20' / 'KILLA/-20' relative to a route leg.
// Returns a temp point, or null after posting the proper message.
function alongTrackPt(u, rt, s) {
  const m = /^([A-Z0-9]{1,7})\/(-?\d{1,3}(?:\.\d)?)$/.exec(s);
  if (!m) return null;
  const d = +m[2];
  const i = rt.legs.findIndex(l => !l.disco && l.id === m[1]);
  if (i < 0) { invalid(u); return null; }
  let prev = null, next = null;
  for (let j = i - 1; j >= 0; j--) if (!rt.legs[j].disco) { prev = rt.legs[j]; break; }
  for (let j = i + 1; j < rt.legs.length; j++) if (!rt.legs[j].disco) { next = rt.legs[j]; break; }
  const ref = d >= 0 ? next : prev;
  if (!ref) { msg(u, '!OUT OF RANGE'); return null; }
  const segLen = gDist(rt.legs[i], ref);
  if (Math.abs(d) >= segLen) { msg(u, '!OUT OF RANGE'); return null; } // overlaps adjacent waypoint
  const p = gDest(rt.legs[i], gBrg(rt.legs[i], ref), Math.abs(d));
  return mkTempPt(u, p, m[1]);
}
const isAlongTrack = s => /^[A-Z0-9]{1,7}\/-?\d{1,3}(?:\.\d)?$/.test(s);

// ---------- legs ----------
function mkLeg(p) {
  return { uid: uid(), id: p.id, lat: p.lat, lon: p.lon, db: p.db || 'NAV', kind: p.kind || 'WPT',
    alt: null, spd: null, altDb: null, spdDb: null, ovf: false, tac: false, carp: false,
    hold: null, sar: null, tacapp: null, carpPlan: null, sarTp: null, proc: null, procApt: null, procName: null, role: null, cond: null,
    legType: 'TF', turnDir: null, temp: !!p.temp, intc: null, via: null, rnp: null };
}
function mkDisco() { return { uid: uid(), disco: true, id: '' }; }

function ppos() { return { lat: S.ac.lat, lon: S.ac.lon, id: 'PPOS' }; }
function isAirport(l) { return l && l.kind === 'AIRPORT'; }
function hasMovingWpt(rt) { return rt.legs.some(l => !l.disco && (l.kind === 'MOVING' || l.moving)); }

// set active leg for a freshly loaded/activated route
function initAct(rt) {
  rt.holdRun = null; rt.sarRun = null; rt.sarResume = null; rt.turning = false; rt.offset = 0;
  const L = rt.legs;
  if (!L.length) { rt.act = -1; rt.from = null; return; }
  let i = 0;
  if (isAirport(L[0]) && L.length > 1) i = 1;
  while (i < L.length && L[i].disco) i++;
  rt.act = Math.min(i, L.length - 1);
  rt.from = (S.ac.onGnd && i === 1) ? { lat: L[0].lat, lon: L[0].lon, id: L[0].id } : ppos();
}

// route currently displayed for route index ri (MOD copy / inactive draft when editing)
function viewRoute(u, ri) {
  if (ri === u.data.act && u.cdu.mod) { syncModAct(u); return u.cdu.mod; }
  if (ri !== u.data.act && u.cdu.inact && u.cdu.inact.ri === ri) return u.cdu.inact.rt;
  return u.data.routes[ri];
}
// route to edit: active -> MOD copy (EXEC); inactive -> draft copy (CANCEL/CONFIRM)
function editRoute(u, ri) {
  // synchronized dual: only one FMS may modify the flight plan at a time;
  // a conflicting attempt gets !CDU ENTRY CONFLICT and edits a throwaway
  // copy so the live route is never touched (book 3-33/3-34)
  if (u.data.sync && !u.cdu.mod && !u.cdu.inact && u.cdu.pendAct < 0) {
    const o = other(u);
    if (o.cdu.mod || o.cdu.inact || o.cdu.pendAct >= 0) {
      msg(u, '!CDU ENTRY CONFLICT');
      return clone(u.data.routes[ri]);
    }
  }
  if (ri === u.data.act) {
    if (!u.cdu.mod) { u.cdu.mod = clone(u.data.routes[ri]); u.cdu.restore = false; }
    return u.cdu.mod;
  }
  if (!u.cdu.inact || u.cdu.inact.ri !== ri) u.cdu.inact = { ri, rt: clone(u.data.routes[ri]) };
  return u.cdu.inact.rt;
}
function inactPending(u, ri) { return !!(u.cdu.inact && (ri == null || u.cdu.inact.ri === ri)); }
function confirmInact(u) {
  const d = u.cdu.inact; if (!d) return;
  if (d.rt.legs.some(l => l.carpPlan && !carpComplete(l.carpPlan))) { msg(u, '!CARP DATA MISSING'); return; }
  if (d.rt.legs.some(l => l.tacapp && (l.tacapp.fac == null || l.tacapp.rwyElev == null))) { msg(u, '!OUT OF RANGE'); return; }
  insertSarTps(u, d.rt);
  u.data.routes[d.ri] = d.rt; u.cdu.inact = null;
}
function cancelInact(u) { u.cdu.inact = null; }
function syncModAct(u) {
  const m = u.cdu.mod; if (!m || m.dto) return;
  const live = u.data.routes[u.data.act];
  const cur = live.legs[live.act];
  if (cur) { const j = m.legs.findIndex(l => l.uid === cur.uid); if (j >= 0) m.act = j; }
  m.from = live.from; m.holdRun = live.holdRun; m.sarRun = live.sarRun; // offset stays as edited (pending EXEC)
}
function erase(u) { u.cdu.mod = null; u.cdu.pendAct = -1; u.cdu.restore = false; u.cdu.ctx.intc = null; }

function execute(u) {
  const c = u.cdu, d = u.data;
  if (c.pendAct >= 0) {
    d.act = c.pendAct; c.pendAct = -1; c.mod = null; c.restore = false;
    if (c.inact && c.inact.ri === d.act) c.inact = null;
    initAct(d.routes[d.act]);
    return; // other unit MOD (if any) is preserved; conflict is prevented at edit time
  }
  if (!c.mod) return;
  const live = d.routes[d.act], m = c.mod;
  // CARP / tactical approach mandatory data must be complete before EXEC
  // (book 11-98 !CARP DATA MISSING; 11-80 FAC + RWY ELEV mandatory)
  if (m.legs.some(l => l.carpPlan && !carpComplete(l.carpPlan))) { msg(u, '!CARP DATA MISSING'); return; }
  if (m.legs.some(l => l.tacapp && (l.tacapp.fac == null || l.tacapp.rwyElev == null))) { msg(u, '!OUT OF RANGE'); return; }
  insertSarTps(u, m); // TP before each SAR origin on EXEC (book 11-1/11-10)
  if (m.dto) {
    const t = m.legs.find(l => l.uid === m.dto);
    if (t) { t.lat = S.ac.lat; t.lon = S.ac.lon; }
    m.from = ppos();
    if (m.intcSet != null) {
      const to = m.legs[m.act];
      if (to) {
        to.intc = toTrue(m.intcSet, to);
        if (!intcGeom(to, to.intc).ok) msg(u, 'NO INTERCEPT – SEL HDG'); // alert after EXEC (9-8)
      }
    }
    m.offset = 0; m.holdRun = null; m.turning = false;
    if (live.sarRun || live.sarResume) adv(u, 'END OF SEARCH'); // exit SAR by DTO (11-27)
    m.sarRun = null; m.sarResume = null;
  } else if (S.ac.onGnd) {
    const keepOff = m.offset; initAct(m); m.offset = keepOff && offsetAllowed(m) ? keepOff : 0;
  } else {
    const cur = live.legs[live.act];
    const j = cur ? m.legs.findIndex(l => l.uid === cur.uid) : -1;
    if (m.legs[m.act] && m.legs[m.act].id === 'PPOS' && (m.legs[m.act].hold || m.legs[m.act].sar)) m.from = ppos(); // PPOS procedure is TO
    else if (j >= 0) m.act = j;
    else { m.act = Math.min(Math.max(m.act, 0), m.legs.length - 1); m.from = ppos(); }
    if (!m.legs.find(l => live.holdRun && l.uid === live.holdRun.uid && l.hold)) m.holdRun = null;
    if (!m.legs.find(l => live.sarRun && l.uid === live.sarRun.uid && l.sar)) { if (live.sarRun) adv(u, 'END OF SEARCH'); m.sarRun = null; }
    if (!m.legs.find(l => live.sarResume && l.uid === live.sarResume.uid && l.sar)) m.sarResume = null;
  }
  // hold exit / resume pending in MOD (book A-117..A-123)
  if (m.holdExit && live.holdRun && live.holdRun.uid === m.holdExit) { live.holdRun.exit = true; m.holdRun = live.holdRun; }
  if (m.holdResume && live.holdRun && live.holdRun.uid === m.holdResume) { live.holdRun.exit = false; m.holdRun = live.holdRun; }
  if (live.offset && !m.offset) adv(u, 'END OF OFFSET ON EXEC');
  // SAR INTERRUPT / RESUME pending in MOD (book 11-19..11-21)
  if (m.sarInt && live.sarRun && live.sarRun.uid === m.sarInt) {
    live.sarResume = live.sarRun; live.sarResume.intp = ppos(); live.sarRun = null;
    m.sarResume = live.sarResume; m.sarRun = null; m.from = ppos();
  }
  if (m.sarRes && live.sarResume && live.sarResume.uid === m.sarRes) {
    const r = live.sarResume;
    if (m.sarEntry) { r.i = Math.min(r.pts.length - 1, m.sarEntry - 1); r.intp = null; }
    live.sarRun = r; live.sarResume = null; m.sarRun = r; m.sarResume = null;
  }
  delete m.dto; delete m.intcSet; delete m.intcDef; delete m.holdExit; delete m.holdResume;
  delete m.sarInt; delete m.sarRes; delete m.sarEntry;
  d.routes[d.act] = m; c.mod = null; c.restore = false; c.ctx.intc = null;
  // other unit MOD is preserved (entry conflict prevented in editRoute)
}

// Intercept-course geometry: can the present track intercept the course line before the fix?
function intcGeom(to, intcTrue) {
  const from = gDest(to, intcTrue + 180, 100);
  const xtk = gXtk(from, to, S.ac);           // + = right of course line
  const atd = gAtd(from, to, S.ac);           // along course line from 100NM point
  const toFix = 100 - atd;                    // distance along line remaining to fix
  const rel = angDiff(S.ac.trk, intcTrue);
  let ok = toFix > 0;
  if (Math.abs(xtk) > 0.05) {
    // track must converge toward the line and reach it before the fix
    const converge = -Math.sign(xtk) * Math.sin(rel * D2R); // >0 closing
    if (converge <= 0.01) ok = false;
    else {
      const distToLine = Math.abs(xtk) / converge;
      const alongAtLine = distToLine * Math.cos(rel * D2R);
      if (alongAtLine > toFix) ok = false;
    }
  }
  return { xtk, toFix, ok };
}

// Direct-to: target is index in legs (>= act) or a new point
function directTo(u, rt, idx, pt) {
  const hist = rt.legs.slice(0, Math.max(rt.act, 0));
  const tmp = mkLeg({ id: tempName(u, 'TMP'), lat: S.ac.lat, lon: S.ac.lon, kind: 'WPT', db: 'TEMP', temp: true });
  tmp.dtoPt = true;
  let rest, defCrs = null;
  if (pt) rest = [mkLeg(pt), mkDisco()].concat(rt.legs.slice(Math.max(rt.act, 0)));
  else {
    rest = rt.legs.slice(idx);
    // default INTC CRS = inbound course of the route leg (book 9-6)
    let prev = null;
    for (let j = idx - 1; j >= 0; j--) if (!rt.legs[j].disco) { prev = rt.legs[j]; break; }
    if (prev && rest[0] && !rt.legs[idx - 1].disco) defCrs = Math.round(norm360(gBrg(prev, rest[0]) - (S.setup.mag === 'MAG' ? magVar(rest[0].lat, rest[0].lon) : 0))) % 360;
  }
  rt.legs = hist.concat([tmp], rest);
  rt.act = hist.length + 1;
  rt.dto = tmp.uid;
  rt.intcSet = null;
  rt.intcDef = defCrs;
  cleanDisco(rt);
}
function cleanDisco(rt) {
  const L = rt.legs;
  for (let i = L.length - 1; i > 0; i--) if (L[i].disco && L[i - 1].disco) L.splice(i, 1);
  if (L.length && L[L.length - 1].disco) L.pop();
}

// Load a stored route (list of ids) into rt (an edit target: MOD / draft / live for mission).
// In flight into the active route the route is appended after the TO waypoint with a
// discontinuity, the destination is replaced and '+' is appended to the name (3-14/3-16).
function loadRouteInto(u, rt, r, inverse, ri) {
  let ids = r.pts.slice();
  if (inverse) ids.reverse();
  const legs = [];
  for (const id of ids) {
    const dups = findPts(u, id);
    const prev = legs[legs.length - 1] || S.ac;
    let p = dups.sort((a, b) => gDist(prev, a) - gDist(prev, b))[0]; // closest duplicate (A-333)
    if (!p && r.coords && r.coords[id]) p = Object.assign({ id, kind: 'WPT', db: 'TEMP' }, r.coords[id]);
    if (!p) continue;
    const l = mkLeg(p);
    if (r.alts && r.alts[id]) l.alt = r.alts[id];
    if (r.spds && r.spds[id]) l.spd = r.spds[id];
    legs.push(l);
  }
  if (legs.length > 199) { msg(u, '!ROUTE FULL'); return false; }
  const appendAir = ri != null && ri === u.data.act && !S.ac.onGnd && rt.legs.length && rt.act >= 0;
  if (appendAir) {
    const keep = rt.legs.slice(0, rt.act + 1); // through TO waypoint
    rt.legs = keep.concat([mkDisco()], legs);
    rt.name = r.name + '+'; rt.inv = !!inverse;
    rt.dest = legs.length ? legs[legs.length - 1].id : rt.dest;
    // origin unchanged
  } else {
    rt.legs = legs; rt.name = r.name; rt.inv = !!inverse;
    rt.origin = legs.length ? legs[0].id : '';
    rt.dest = legs.length ? legs[legs.length - 1].id : '';
    rt.runway = '';
    if (S.ac.onGnd || ri === u.data.act) initAct(rt);
    else { rt.act = legs.length > 1 ? 1 : 0; rt.from = legs[0] ? { lat: legs[0].lat, lon: legs[0].lon, id: legs[0].id } : null; }
  }
  return true;
}
function routeToStore(rt, name) {
  const pts = [], coords = {}, alts = {}, spds = {};
  rt.legs.forEach(l => {
    if (l.disco || l.dtoPt || l.cond) return;
    pts.push(l.id);
    if (l.db === 'TEMP') coords[l.id] = { lat: l.lat, lon: l.lon };
    if (l.alt) alts[l.id] = l.alt;
    if (l.spd) spds[l.id] = l.spd;
  });
  return { name, pts, coords, alts, spds };
}

// segment geometry helpers for display
function legCourse(rt, i) {
  const L = rt.legs, to = L[i];
  if (!to || to.disco) return null;
  let fr = null;
  if (i === rt.act) fr = rt.from || ppos();
  else { let j = i - 1; while (j >= 0 && L[j].disco) j--; if (j < 0 || L[i - 1].disco) return null; fr = L[j]; }
  if (to.intc != null && i === rt.act) return { crs: to.intc, d: gDist(ppos(), to) };
  return { crs: gBrg(fr, to), d: gDist(i === rt.act ? ppos() : fr, to) };
}
function dispCrs(tcrs, p) { // returns string with ° or T
  if (S.setup.mag === 'MAG') return pad(Math.round(norm360(tcrs - magVar(p.lat, p.lon))) % 360, 3) + '°';
  return pad(Math.round(norm360(tcrs)) % 360, 3) + 'T';
}
function toTrue(c, p) { return S.setup.mag === 'MAG' ? norm360(c + magVar(p.lat, p.lon)) : norm360(c); }

// ---------- speed/altitude constraints (book A-285..A-286, A-293..A-295) ----------
function altFeet(a) { // 'FL350B' -> 35000, '1600A' -> 1600, '300-320' -> 30000 (lower)
  if (!a) return null;
  const m = /^(FL)?(\d+)(?:-(\d+))?[AB]?$/.exec(a);
  if (!m) return null;
  return m[1] || (+m[2] <= 650 && a.includes('-')) ? +m[2] * 100 : +m[2];
}
// Parse a LEGS right-field entry. Returns {spd, alt} (either may be undefined = unchanged)
// or null after posting !INVALID ENTRY. leg is used for DB/final-approach rules.
function parseSpdAlt(u, s, leg) {
  const bad = () => { invalid(u); return null; };
  if (s.includes('.')) return bad(); // decimal point rejected
  const parseAlt = t => {
    let m = /^(\d{1,3})-(\d{1,3})$/.exec(t); // window, FL values
    if (m) { if (+m[1] >= +m[2] || +m[2] > 650) return null; return m[1] + '-' + m[2]; }
    m = /^FL(\d{3})([AB])?$/.exec(t);
    if (m) return 'FL' + m[1] + (m[2] || '');
    m = /^(\d{1,5})([AB])?$/.exec(t);
    if (!m) return null;
    const v = +m[1];
    if (m[1].length <= 3) { // FL, unless final approach where it is feet
      if (leg && leg.proc === 'APP' && (leg.role === 'FAF' || leg.role === 'MAP')) return v + (m[2] || '');
      if (v < 1 || v > 650) return null;
      return 'FL' + pad(v, 3) + (m[2] || '');
    }
    if (v < 1 || v > 65000) return null;
    return v + (m[2] || '');
  };
  let spd, alt;
  if (s.includes('/')) {
    const [a, b] = s.split('/');
    if (a) { if (!/^\d{1,3}$/.test(a) || +a < 1 || +a > 999) return bad(); spd = +a; }
    if (b) { alt = parseAlt(b); if (!alt) return bad(); }
    if (!a && !b) return bad();
  } else {
    alt = parseAlt(s);
    if (!alt) return bad();
  }
  const effAlt = alt !== undefined ? alt : (leg && leg.alt);
  if (spd !== undefined && !effAlt) return bad(); // speed requires an altitude constraint
  // in SID/approach, pilot entry may not go below the DB constraint
  if (leg && leg.altDb && (leg.proc === 'SID' || leg.proc === 'APP') && alt !== undefined) {
    if (altFeet(alt) < altFeet(leg.altDb)) return bad();
  }
  return { spd, alt };
}
function spdAltStr(l) {
  if (l.spd && l.alt) return l.spd + '/' + l.alt;
  if (l.alt) return l.alt;
  if (l.spd) return l.spd + '/';
  return '';
}
function isDbConstraint(l) { return !!(l.altDb || l.spdDb) && l.alt === l.altDb && (l.spd || null) === (l.spdDb || null); }

// ---------- offset (book 5-27..5-29) ----------
function offsetAllowed(rt) {
  if (S.ac.onGnd) return false;
  const to = rt.legs[rt.act], next = rt.legs[rt.act + 1];
  if (!to || to.disco || !next || next.disco) return false;
  if (to.ovf || to.hold || to.sar || to.tac || to.carp || to.proc === 'APP' || to.proc === 'TACAPP' || to.proc === 'CARP') return false;
  if (rt.holdRun || rt.sarRun) return false;
  if (to.legType && to.legType !== 'TF' && to.legType !== 'DF') return false;
  if (next.legType === 'AF' || next.legType === 'RF') return false;
  const crsIn = gBrg(rt.from || ppos(), to), crsOut = gBrg(to, next);
  if (Math.abs(angDiff(crsOut, crsIn)) > 90) return false;
  return true;
}

// ---------- ETA / EFA ----------
// Ground speed for a segment: system TAS + wind component (plan data on ground)
function segGs(fr, to) {
  let tas, wind;
  if (!S.ac.onGnd && S.ac.gs > 30) { tas = S.ac.tas; wind = S.wind; }
  else { tas = S.plan.tas || 480; wind = S.plan.wind || { dir: 0, spd: 0 }; }
  const crs = gBrg(fr, to);
  const tail = wind.spd * Math.cos((wind.dir + 180 - crs) * D2R);
  return Math.max(60, tas + tail);
}
function etaSpeed() { return (!S.ac.onGnd && S.ac.gs > 30) ? S.ac.gs : (S.plan.tas || 480); }
// distance from aircraft along route to leg i (active route)
function distAlong(rt, i) {
  if (rt.act < 0 || i < rt.act) return null;
  let d = 0, prev = ppos();
  for (let k = rt.act; k <= i; k++) {
    const l = rt.legs[k]; if (!l || l.disco) continue;
    d += gDist(prev, l); prev = l;
  }
  return d;
}
// distance along an inactive route from its first leg to leg i (great-circle over discontinuities)
function distAlongInact(rt, i, fromPpos) {
  let d = 0, prev = fromPpos ? ppos() : null;
  for (let k = 0; k <= i && k < rt.legs.length; k++) {
    const l = rt.legs[k]; if (!l || l.disco) continue;
    if (prev) d += gDist(prev, l);
    prev = l;
  }
  return prev ? d : null;
}
function etaOf(rt, i, isAct) {
  if (isAct === false) { // inactive: plan TAS/wind from route start
    let t = S.simT, prev = null;
    for (let k = 0; k <= i && k < rt.legs.length; k++) {
      const l = rt.legs[k]; if (!l || l.disco) continue;
      if (prev) t += gDist(prev, l) / segGs(prev, l) * 3600e3;
      prev = l;
    }
    return prev ? t : null;
  }
  if (S.ac.onGnd && !S.plan.defined) return null; // ETA blank on ground without PLAN DATA
  if (rt.act < 0 || i < rt.act) return null;
  let t = S.simT, prev = ppos();
  for (let k = rt.act; k <= i; k++) {
    const l = rt.legs[k]; if (!l || l.disco) continue;
    t += gDist(prev, l) / segGs(prev, l) * 3600e3;
    prev = l;
  }
  return t;
}
function fuelAt(rt, i, isAct) {
  const d = isAct === false ? distAlongInact(rt, i) : distAlong(rt, i);
  if (d == null) return null;
  return Math.max(0, (S.fuel || 18000) - d / etaSpeed() * 2300); // training burn; FUEL not configured
}

// ---------- procedures (SID / STAR / APPROACH / TRANS) ----------
// NAVDB.procs[apt] = { runways:[], sid:{NAME:{legs,rwys,trans}}, star:{...}, app:{...} }
// leg tuple: [id, altDb, spdDb, role, legType]
function procDef(apt, kind, name) {
  const P = NAVDB.procs[apt];
  return P && P[kind] && P[kind][name] ? P[kind][name] : null;
}
function procLegs(u, apt, tag, name, tuples, via) {
  return tuples.map(t => {
    const [id, alt, spd, role, legType] = t;
    let l;
    if (id[0] === '(') { // conditional waypoint, e.g. (1500) / (INTC)
      const a = findAirport(apt);
      l = mkLeg({ id, lat: a.lat, lon: a.lon, kind: 'WPT', db: 'NAV' });
      l.cond = id;
    } else {
      const p = findPts(u, id)[0] || findAirport(apt);
      l = mkLeg(p);
    }
    l.alt = alt || null; l.altDb = alt || null;
    l.spd = spd || null; l.spdDb = spd || null;
    l.proc = tag; l.procApt = apt; l.procName = name; l.role = role || null;
    l.legType = legType || 'TF'; l.via = via || name;
    if (role === 'MAP' || role === 'FAF') l.ovf = role === 'MAP';
    return l;
  });
}
function removeProc(rt, tag, apt) {
  rt.legs = rt.legs.filter(l => !(l.proc === tag && l.procApt === apt));
}
// Insert (or toggle off) a SID/STAR/APPROACH with optional transition. Returns true if inserted.
function insertProc(u, rt, kind, apt, name, trans) {
  const def = procDef(apt, kind, name);
  if (!def) return false;
  const tag = kind === 'sid' ? 'SID' : kind === 'star' ? 'STAR' : 'APP';
  const existing = rt.legs.some(l => l.proc === tag && l.procApt === apt && l.procName === name && (!trans || l.transName === trans));
  removeProc(rt, tag, apt);
  if (existing && !trans) return false; // toggle/delete
  let tuples = def.legs.slice();
  let legs = procLegs(u, apt, tag, name, tuples, kind === 'app' ? 'APPR' : name);
  if (trans && def.trans && def.trans[trans]) {
    const tl = procLegs(u, apt, tag, name, def.trans[trans], kind === 'app' ? 'APPR TRANS' : name + ' TRANS');
    tl.forEach(l => l.transName = trans);
    legs = kind === 'sid' ? legs.concat(tl) : tl.concat(legs);
  }
  if (kind === 'app' && def.missed) {
    const ml = procLegs(u, apt, tag, name, def.missed, 'MISSED APPR');
    legs = legs.concat([mkDisco()], ml);
  }
  let at;
  if (kind === 'sid') { at = rt.legs.findIndex(l => l.id === apt); at = at < 0 ? 0 : at + 1; }
  else {
    at = -1;
    for (let i = rt.legs.length - 1; i >= 0; i--) if (rt.legs[i].id === apt) { at = i; break; }
    if (at < 0) at = rt.legs.length;
    if (kind === 'star') { // before approach legs if present
      const ai = rt.legs.findIndex(l => l.proc === 'APP' && l.procApt === apt);
      if (ai >= 0 && ai < at) at = ai;
    }
  }
  rt.legs.splice(at, 0, ...legs);
  // drop a duplicated transition fix where STAR meets APPROACH
  for (let i = rt.legs.length - 1; i > 0; i--) {
    const a = rt.legs[i - 1], b = rt.legs[i];
    if (!a.disco && !b.disco && a.id === b.id && a.proc && b.proc && a.proc !== b.proc) rt.legs.splice(i - 1, 1);
  }
  cleanDisco(rt);
  if (rt.act < 0) initAct(rt);
  return true;
}
function selectedProc(rt, kind, apt) {
  const tag = kind === 'sid' ? 'SID' : kind === 'star' ? 'STAR' : 'APP';
  const l = rt.legs.find(x => x.proc === tag && x.procApt === apt);
  return l ? l.procName : null;
}

// ---------- SAR pattern generation (book 11-1..11-11, A-307..A-317) ----------
// BEARING is the direction of the first leg of the pattern. Patterns run to
// 79 waypoints, then END OF SEARCH (11-11). Entry waypoint is fly-over for
// LADDER (11-3); a computed TP precedes the origin (insertSarTps).
function sarPoints(fix, s) {
  const pts = [], b = s.brg;
  if (s.type === 'LADDER') {
    const side = s.turn === 'RIGHT' ? 90 : -90;
    let p = fix;
    for (let k = 0; pts.length < 79; k++) {
      p = gDest(p, b + (k % 2 ? 180 : 0), s.leg); pts.push(p);       // leg along bearing / reciprocal
      if (pts.length < 79) { p = gDest(p, b + side, s.spc); pts.push(p); } // track-spacing step
    }
  } else if (s.type === 'SQUARE') {
    let p = fix, len = s.spc;
    for (let k = 0; pts.length < 79; k++) {
      p = gDest(p, b + (k % 4) * 90, len); pts.push(p);
      if (k % 2 === 1) len += s.spc;
    }
  } else { // SECTOR
    const r = s.dia / 2, A = s.ang;
    for (let k = 0; pts.length < 79; k++) {
      const g = Math.floor(k / 4), j = k % 4;
      const a = [2 * g * A, 180 + 2 * g * A, 180 + (2 * g + 1) * A, (2 * g + 1) * A][j];
      pts.push(gDest(fix, b + a, r));
    }
  }
  return pts.slice(0, 79).map((p, i) => ({ lat: p.lat, lon: p.lon, id: pad(i + 1, 2) }));
}
function sarMinSeg(s) {
  if (s.type === 'LADDER') return Math.min(s.leg, s.spc);
  if (s.type === 'SQUARE') return s.spc;
  return Math.max(0.2, s.dia * Math.sin(s.ang * D2R) / 2);
}
// MAX SAR GS / MAX IAS are computed (never entered): turn radius limited by
// the smallest pattern segment, GS + wind with hysteresis (book 11-8).
function sarMaxGs(s) { return Math.max(30, Math.round(sarMinSeg(s) * 0.45 * 188.5)); }
function sarMaxIas(s) {
  const v = sarMaxGs(s) + Math.round(S.wind.spd / 2);
  if (s._ias == null || Math.abs(v - s._ias) > 2) s._ias = v; // hysteresis
  return s._ias;
}
// Insert/reposition the computed Turning Point before each SAR origin.
// PPOS SAR (id PPOS) gets no TP (book 11-1).
function insertSarTps(u, rt) {
  for (let i = rt.legs.length - 1; i >= 0; i--) {
    const l = rt.legs[i];
    if (!l.sar || l.id === 'PPOS') continue;
    const pts = sarPoints(l, Object.assign({}, l.sar, { brg: toTrue(l.sar.brg, l) }));
    const entry = Math.min(pts.length - 1, (l.sar.entry || 1) - 1);
    const from = entry === 0 ? l : pts[entry - 1];
    const dir = gBrg(from, pts[entry]);
    const tas = S.ac.onGnd ? (S.plan.tas || 480) : Math.max(S.ac.tas, 80);
    const dist = clamp((tas / 3600) / (3 * D2R), 0.5, 4);
    const tpPos = gDest(l, dir + 180, dist);
    const prev = rt.legs[i - 1];
    if (prev && prev.sarTp === l.uid) { prev.lat = tpPos.lat; prev.lon = tpPos.lon; }
    else {
      const tp = mkLeg({ id: 'TP', lat: tpPos.lat, lon: tpPos.lon, kind: 'WPT', db: 'NAV' });
      tp.ovf = true; tp.sarTp = l.uid; tp.role = 'TP';
      rt.legs.splice(i, 0, tp);
      if (rt.act === i) rt.act = i; // TP becomes TO when origin was TO
      else if (rt.act > i) rt.act++;
    }
  }
}

// ---------- tactical approach procedure legs (book 11-78..11-93) ----------
function defTacApp(ref) {
  return { refId: ref ? ref.id : null, refLat: ref ? ref.lat : null, refLon: ref ? ref.lon : null,
    rad: null, dis: null, fac: null, rwyElev: null, iac: null, tmac: null,
    dTiaf: 3.00, dTfaf: 5.00, dTmap1: 2.00, dTmap2: 4.00, vpa: -3.0, iaa: -3.0,
    altTiaf: null, altTfaf: null, altTmap1: null, altTmap2: null };
}
function tacAppAlts(t) { // computed altitude constraints (MAP = RWY ELEV + 50)
  const elev = t.rwyElev || 0, slope = Math.tan(Math.abs(t.vpa) * D2R) * 6076;
  const map = elev + 50;
  return { map, tfaf: t.altTfaf != null ? t.altTfaf : Math.round(map + t.dTfaf * slope),
    tiaf: t.altTiaf != null ? t.altTiaf : Math.round(map + (t.dTfaf + t.dTiaf) * Math.tan(Math.abs(t.iaa) * D2R) * 6076),
    tmap1: t.altTmap1 != null ? t.altTmap1 : Math.round(map + t.dTmap1 * 6076 * 0.025),
    tmap2: t.altTmap2 != null ? t.altTmap2 : Math.round(map + (t.dTmap1 + t.dTmap2) * 6076 * 0.025) };
}
// (Re)build TIAF/TFAF/MAP/TMAP1/TMAP2 around the MAP leg, with discontinuities
// before TIAF and after TMAP2 (book 11-88). MAP leg keeps its uid/params.
function buildTacApp(rt, mapLeg) {
  const t = mapLeg.tacapp, alts = tacAppAlts(t);
  const facT = t.fac != null ? toTrue(t.fac, mapLeg) : 0;
  const iacT = t.iac != null ? toTrue(t.iac, mapLeg) : facT;
  const tmacT = t.tmac != null ? toTrue(t.tmac, mapLeg) : facT;
  const tfafP = gDest(mapLeg, facT + 180, t.dTfaf);
  const tiafP = gDest(tfafP, iacT + 180, t.dTiaf);
  const tmap1P = gDest(mapLeg, facT, t.dTmap1);
  const tmap2P = gDest(tmap1P, tmacT, t.dTmap2);
  const old = rt.legs.filter(l => l.proc === 'TACAPP');
  const mk = (id, p, role, alt) => {
    const ex = old.find(l => l.role === role);
    const l = ex || mkLeg({ id, lat: p.lat, lon: p.lon, kind: 'WPT', db: 'NAV' });
    l.id = id; l.lat = p.lat; l.lon = p.lon; l.proc = 'TACAPP'; l.role = role;
    l.alt = alt != null ? String(alt) : null; l.altDb = l.alt; l.ovf = role === 'MAP';
    return l;
  };
  mapLeg.proc = 'TACAPP'; mapLeg.role = 'MAP'; mapLeg.ovf = true;
  mapLeg.alt = String(alts.map); mapLeg.altDb = mapLeg.alt;
  const legs = [mk('TIAF', tiafP, 'TIAF', alts.tiaf), mk('TFAF', tfafP, 'TFAF', alts.tfaf), mapLeg,
    mk('TMAP1', tmap1P, 'TMAP1', alts.tmap1), mk('TMAP2', tmap2P, 'TMAP2', alts.tmap2)];
  let at = rt.legs.indexOf(mapLeg);
  const first = rt.legs.findIndex(l => l.proc === 'TACAPP');
  if (first >= 0) at = first;
  rt.legs = rt.legs.filter(l => l.proc !== 'TACAPP');
  at = Math.min(at, rt.legs.length);
  const ins = [];
  if (at > 0 && !rt.legs[at - 1].disco) ins.push(mkDisco());
  ins.push(...legs);
  if (at < rt.legs.length && !rt.legs[at].disco) ins.push(mkDisco());
  rt.legs.splice(at, 0, ...ins);
  cleanDisco(rt);
  if (rt.act < 0) initAct(rt);
  return mapLeg;
}
function removeTacApp(rt) { rt.legs = rt.legs.filter(l => l.proc !== 'TACAPP'); cleanDisco(rt); }

// ---------- CARP procedure legs (book 11-94..11-128) ----------
function defCarp() {
  return { type: 'CUST CARP', ip: null, pi: null, te: null, zoneW: 0.30, escTime: 30, dropTime: null,
    piElev: null, sdDist: null, ias: null, hat: null, temp: null, actHat: null, safety: 2000,
    meanWind: null, gndWind: null, loWind: null, qnh: null, qnhInHg: true,
    ftt: null, vertDist: null, exitTime: null, fallConst: null, decelQuo: null, deplRate: null,
    decelTime: null, hvRate: null, decelDist: null, driveSpd: 20.8, driveFactor: 80, kOpen: null, horizDist: null };
}
function carpComplete(c) {
  if (!c || !c.pi || c.ias == null || c.hat == null) return false;
  if (c.type === 'FREE FALL') return c.horizDist != null && c.exitTime != null;
  if (c.ftt == null && (c.exitTime == null || c.decelQuo == null)) return false;
  if (c.type === 'CUST HARP' && c.actHat == null) return false;
  if (c.type === 'CUST HAHO' && c.kOpen == null) return false;
  return true;
}
function carpCourse(c) { // drop-zone course PI -> TE, else into mean wind
  if (c.pi && c.te) return gBrg(c.pi, c.te);
  const w = c.meanWind || S.wind;
  return norm360(w.dir + 180);
}
// (Re)build IP?/TP/SD/CRP/XTE/ESC legs. CRP leg (id CRP01, /C) keeps uid+params.
// Geometry is a training approximation of the ballistic solution.
function buildCarp(rt, crpLeg) {
  const c = crpLeg.carpPlan;
  const pi = c.pi || { lat: crpLeg.lat, lon: crpLeg.lon, id: 'PI' };
  const crs = carpCourse(c);
  const ias = c.ias || 130;
  const ftt = c.ftt != null ? c.ftt : ((c.exitTime || 0) + (c.decelQuo || 0)) || 10;
  const ftd = c.type === 'FREE FALL' && c.horizDist != null ? c.horizDist / 1852 : ias / 3600 * ftt;
  let crp = gDest(pi, crs + 180, ftd);
  const w = c.meanWind || S.wind; // wind drift during fall
  crp = gDest(crp, w.dir + 180, w.spd / 3600 * ftt * 0.5);
  const zoneLen = c.te ? Math.max(0.1, gDist(pi, c.te)) : 0.5;
  const xte = gDest(crp, crs, zoneLen);
  const esc = gDest(xte, crs, ias / 3600 * (c.escTime || 30));
  const sdD = c.sdDist != null ? c.sdDist : Math.max(1, ias / 60);
  const sd = gDest(crp, crs + 180, sdD);
  const tp = gDest(sd, crs + 180, 2);
  const old = rt.legs.filter(l => l.proc === 'CARP');
  const mk = (id, p, role) => {
    const ex = old.find(l => l.role === role && l !== crpLeg);
    const l = ex || mkLeg({ id, lat: p.lat, lon: p.lon, kind: 'WPT', db: 'NAV' });
    l.id = id; l.lat = p.lat; l.lon = p.lon; l.proc = 'CARP'; l.role = role; l.ovf = true;
    return l;
  };
  crpLeg.id = 'CRP01'; crpLeg.lat = crp.lat; crpLeg.lon = crp.lon;
  crpLeg.proc = 'CARP'; crpLeg.role = 'CRP'; crpLeg.carp = true; crpLeg.ovf = true;
  const legs = [];
  if (c.ip) legs.push(mk(c.ip.id || 'IP', c.ip, 'IP'));
  legs.push(mk('TP', tp, 'TP'), mk('SD', sd, 'SD'), crpLeg, mk('XTE', xte, 'XTE'), mk('ESC', esc, 'ESC'));
  let at = rt.legs.indexOf(crpLeg);
  const first = rt.legs.findIndex(l => l.proc === 'CARP');
  if (first >= 0) at = first;
  rt.legs = rt.legs.filter(l => l.proc !== 'CARP');
  at = Math.min(Math.max(at, 0), rt.legs.length);
  rt.legs.splice(at, 0, ...legs);
  cleanDisco(rt);
  if (rt.act < 0) initAct(rt);
  return crpLeg;
}
function removeCarp(rt) { rt.legs = rt.legs.filter(l => l.proc !== 'CARP'); cleanDisco(rt); }
function carpLegOf(rt) { return rt ? rt.legs.find(l => l.carpPlan) : null; }
function tacAppLegOf(rt) { return rt ? rt.legs.find(l => l.tacapp) : null; }
