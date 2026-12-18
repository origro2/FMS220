// Core state, database lookup, route model and editing
let UID = 1;
const uid = () => UID++;
const clone = o => JSON.parse(JSON.stringify(o));

const S = {
  ac: { lat: 31.2083, lon: 35.0123, trk: 300, gs: 0, tas: 240, alt: 1330, tgtAlt: 8000, onGnd: true, mode: 'LNAV', hdg: 300, hdgCmd: 300 },
  wind: { dir: 270, spd: 20 },
  simSpeed: 1, simT: Date.now(),
  milciv: 'MIL', fmsSel: 2, view: 1,
  gpsFail: false, fmsFail: false,
  anp: 0.05, rnpMan: null,
  log: { to: null, ldg: null, miles: 0, landings: 0 },
  timer: { alarm: null, remain: 0, running: false },
  setup: { mag: 'MAG', time: 'UTC', off: 0, coord: 'LAT_LONG' },
  plan: { transAlt: 18000, transLvl: 180, wind: null, tas: 240 },
  efis: { NAVAID: true, NDB: true, AIRPORT: true, 'USER WPT': true, 'BULLS EYE': true },
  carp: null,
  units: [],
  flags: {},
};

function mkRoute() {
  return { name: '', inv: false, origin: '', dest: '', runway: '', flt: '', dmap: false, legs: [], act: -1, from: null,
    offset: 0, holdRun: null, sarRun: null, sarResume: null, mission: false, turning: false };
}
function mkData() {
  return { routes: [mkRoute(), mkRoute()], act: 0, user: DEFAULT_USER(), sync: true };
}
function mkCdu() {
  return { page: 'IDENT', p: 0, sp: '', msgs: [], mod: null, pendAct: -1, del: false, spSrc: null, ctx: {},
    color: true, brt: 1, brtDir: -1, px: 0, py: 0, boot: 0, cur: -1, recall: [], viewRte: -1, hl: null };
}
function mkUnit(n, data) { return { n, data, custom: DEFAULT_CUSTOM(), cdu: mkCdu() }; }
function initUnits() {
  const d = mkData();
  S.units = [mkUnit(1, d), mkUnit(2, d)];
}
const U = () => S.units[S.view - 1];
const other = u => S.units[2 - u.n];

// ---------- messages ----------
function msg(u, text) {
  const c = u.cdu;
  if (!c.msgs.includes(text)) c.msgs.push(text);
  if (!c.recall.includes(text)) c.recall.push(text);
}
function msgAll(text) { S.units.forEach(u => msg(u, text)); }
function invalid(u) { msg(u, 'INVALID ENTRY'); }

// ---------- lookup ----------
function allPts(u) {
  return [].concat(u.data.user.wpts, u.custom.wpts, NAVDB.airports, NAVDB.vhf, NAVDB.ndb, NAVDB.fixes);
}
function findPts(u, id) { return allPts(u).filter(p => p.id === id).map(p => Object.assign({}, p)); }
function findAirport(id) { return NAVDB.airports.find(a => a.id === id); }
function tempName(u, base) {
  base = base.replace(/[^A-Z0-9]/g, '').substr(0, 3);
  const used = new Set(allPts(u).map(p => p.id));
  u.data.routes.forEach(r => r.legs.forEach(l => used.add(l.id)));
  if (u.cdu.mod) u.cdu.mod.legs.forEach(l => used.add(l.id));
  for (let i = 1; i < 100; i++) { const n = base + pad(i, 2); if (!used.has(n)) return n; }
  return base + '99';
}
// Resolve scratchpad text to a point. cb(pt) may be called later (duplicate selection page).
function resolvePt(u, s, cb) {
  const ll = parseLatLon(s);
  if (ll) {
    const id = (ll.lat < 0 ? 'S' : 'N') + pad(Math.floor(Math.abs(ll.lat)), 2) + (ll.lon < 0 ? 'W' : 'E') + pad(Math.floor(Math.abs(ll.lon)), 3);
    return cb(Object.assign(ll, { id, kind: 'WPT', db: 'TEMP', temp: true }));
  }
  const m = /^([A-Z0-9]+?)(\d{3})\/(\d{1,3}(?:\.\d)?)$/.exec(s);
  if (m) {
    const brg = +m[2], d = +m[3];
    if (brg > 360 || d <= 0) return invalid(u);
    return resolvePt(u, m[1], ref => {
      const p = gDest(ref, (brg % 360) + (S.setup.mag === 'MAG' ? magVar(ref.lat, ref.lon) : 0), d);
      cb(Object.assign(p, { id: tempName(u, ref.id), kind: 'WPT', db: 'TEMP', temp: true }));
    });
  }
  if (!/^[A-Z0-9]{1,7}$/.test(s)) return invalid(u);
  const list = findPts(u, s);
  if (!list.length) return msg(u, 'NOT IN DATA BASE');
  if (list.length === 1) return cb(list[0]);
  goPage(u, 'SELECT', 0, { list, cb, back: { page: u.cdu.page, p: u.cdu.p, ctx: u.cdu.ctx } });
}

// ---------- legs ----------
function mkLeg(p) {
  return { uid: uid(), id: p.id, lat: p.lat, lon: p.lon, db: p.db || 'NAV', kind: p.kind || 'WPT', alt: null, ovf: false,
    tac: false, hold: null, sar: null, proc: null, temp: !!p.temp, intc: null, via: null };
}
function mkDisco() { return { uid: uid(), disco: true, id: '' }; }

function ppos() { return { lat: S.ac.lat, lon: S.ac.lon, id: 'PPOS' }; }
function isAirport(l) { return l && l.kind === 'AIRPORT'; }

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

// route currently displayed for route index ri (mod copy for the active one)
function viewRoute(u, ri) {
  if (ri === u.data.act && u.cdu.mod) { syncModAct(u); return u.cdu.mod; }
  return u.data.routes[ri];
}
// route to edit (creates MOD for the active route; EXEC needed)
function editRoute(u, ri) {
  if (ri !== u.data.act) return u.data.routes[ri];
  if (!u.cdu.mod) u.cdu.mod = clone(u.data.routes[ri]);
  return u.cdu.mod;
}
function syncModAct(u) {
  const m = u.cdu.mod; if (!m || m.dto) return;
  const live = u.data.routes[u.data.act];
  const cur = live.legs[live.act];
  if (cur) { const j = m.legs.findIndex(l => l.uid === cur.uid); if (j >= 0) m.act = j; }
  m.from = live.from; m.holdRun = live.holdRun; m.sarRun = live.sarRun; m.offset = live.offset;
}
function erase(u) { u.cdu.mod = null; u.cdu.pendAct = -1; u.cdu.ctx.intc = null; }

function execute(u) {
  const c = u.cdu, d = u.data;
  if (c.pendAct >= 0) {
    d.act = c.pendAct; c.pendAct = -1; c.mod = null;
    initAct(d.routes[d.act]);
    if (other(u).data === d) other(u).cdu.mod = null;
    return;
  }
  if (!c.mod) return;
  const live = d.routes[d.act], m = c.mod;
  if (m.dto) {
    const t = m.legs.find(l => l.uid === m.dto);
    if (t) { t.lat = S.ac.lat; t.lon = S.ac.lon; }
    m.from = ppos();
    if (m.intcSet != null) { const to = m.legs[m.act]; if (to) to.intc = toTrue(m.intcSet, to); }
    m.offset = 0; m.holdRun = null; m.sarRun = null; m.turning = false;
  } else if (S.ac.onGnd) {
    initAct(m);
  } else {
    const cur = live.legs[live.act];
    const j = cur ? m.legs.findIndex(l => l.uid === cur.uid) : -1;
    if (j >= 0) m.act = j;
    else { m.act = Math.min(Math.max(m.act, 0), m.legs.length - 1); m.from = ppos(); }
    if (!m.legs.find(l => live.holdRun && l.uid === live.holdRun.uid)) m.holdRun = null;
    if (!m.legs.find(l => live.sarRun && l.uid === live.sarRun.uid)) m.sarRun = null;
  }
  delete m.dto; delete m.intcSet;
  d.routes[d.act] = m; c.mod = null; c.ctx.intc = null;
  if (S.units[0].data === S.units[1].data) other(u).cdu.mod = null;
}

// Direct-to: target is index in legs (>= act) or a new point
function directTo(u, rt, idx, pt) {
  const hist = rt.legs.slice(0, Math.max(rt.act, 0));
  const tmp = mkLeg({ id: tempName(u, 'TMP'), lat: S.ac.lat, lon: S.ac.lon, kind: 'WPT', db: 'TEMP', temp: true });
  tmp.dtoPt = true;
  let rest;
  if (pt) rest = [mkLeg(pt), mkDisco()].concat(rt.legs.slice(Math.max(rt.act, 0)));
  else rest = rt.legs.slice(idx);
  rt.legs = hist.concat([tmp], rest);
  rt.act = hist.length + 1;
  rt.dto = tmp.uid;
  rt.intcSet = null;
  cleanDisco(rt);
}
function cleanDisco(rt) {
  const L = rt.legs;
  for (let i = L.length - 1; i > 0; i--) if (L[i].disco && L[i - 1].disco) L.splice(i, 1);
  if (L.length && L[L.length - 1].disco) L.pop();
}

// load a stored route (list of ids) into rt
function loadRouteInto(u, rt, r, inverse) {
  let ids = r.pts.slice();
  if (inverse) ids.reverse();
  const legs = [];
  for (const id of ids) {
    let p = findPts(u, id)[0];
    if (!p && r.coords && r.coords[id]) p = Object.assign({ id, kind: 'WPT', db: 'TEMP' }, r.coords[id]);
    if (!p) continue;
    const l = mkLeg(p); if (r.alts && r.alts[id]) l.alt = r.alts[id];
    legs.push(l);
  }
  rt.legs = legs; rt.name = r.name; rt.inv = !!inverse;
  rt.origin = isAirport(legs[0]) ? legs[0].id : '';
  rt.dest = isAirport(legs[legs.length - 1]) ? legs[legs.length - 1].id : '';
  initAct(rt);
}
function routeToStore(rt, name) {
  const pts = [], coords = {}, alts = {};
  rt.legs.forEach(l => { if (l.disco || l.dtoPt) return; pts.push(l.id); if (l.db === 'TEMP') coords[l.id] = { lat: l.lat, lon: l.lon }; if (l.alt) alts[l.id] = l.alt; });
  return { name, pts, coords, alts };
}

// segment geometry helpers for display
function legCourse(rt, i) {
  const L = rt.legs, to = L[i];
  if (!to || to.disco) return null;
  let fr = null;
  if (i === rt.act) fr = rt.from || ppos();
  else { let j = i - 1; while (j >= 0 && L[j].disco) j--; if (j < 0 || L[i - 1].disco) return null; fr = L[j]; }
  if (to.intc != null && i === rt.act) return { crs: to.intc, d: gDist(i === rt.act ? ppos() : fr, to) };
  return { crs: gBrg(fr, to), d: gDist(i === rt.act ? ppos() : fr, to) };
}
function dispCrs(tcrs, p) { // returns string with ° or T
  if (S.setup.mag === 'MAG') return pad(Math.round(norm360(tcrs - magVar(p.lat, p.lon))) % 360, 3) + '°';
  return pad(Math.round(norm360(tcrs)) % 360, 3) + 'T';
}
function toTrue(c, p) { return S.setup.mag === 'MAG' ? norm360(c + magVar(p.lat, p.lon)) : norm360(c); }

// planning ground speed (ground: plan data; air: current GS, no wind as the manual says)
function etaSpeed() {
  if (!S.ac.onGnd && S.ac.gs > 30) return S.ac.gs;
  return S.plan.tas || 240;
}
// distance from aircraft along route to leg i
function distAlong(rt, i) {
  if (rt.act < 0 || i < rt.act) return null;
  let d = 0, prev = ppos();
  for (let k = rt.act; k <= i; k++) {
    const l = rt.legs[k]; if (!l || l.disco) continue;
    d += gDist(prev, l); prev = l;
  }
  return d;
}
function etaOf(rt, i) {
  const d = distAlong(rt, i); if (d == null) return null;
  return S.simT + d / etaSpeed() * 3600e3;
}
function fuelAt(rt, i) {
  const d = distAlong(rt, i); if (d == null) return null;
  return Math.max(0, (S.fuel || 18000) - d / etaSpeed() * 2300);
}

// insertion of a SID/STAR
function insertProc(u, rt, kind, apt, name) {
  const P = NAVDB.procs[apt] && NAVDB.procs[apt][kind] && NAVDB.procs[apt][kind][name];
  if (!P) return;
  const tag = kind === 'sid' ? 'SID' : 'STAR';
  rt.legs = rt.legs.filter(l => !(l.proc === tag && l.procApt === apt));
  const legs = P.map(([id, alt]) => { const p = findPts(u, id)[0]; const l = mkLeg(p); l.alt = alt; l.proc = tag; l.procApt = apt; l.procName = name; return l; });
  let at;
  if (kind === 'sid') { at = rt.legs.findIndex(l => l.id === apt); at = at < 0 ? 0 : at + 1; }
  else { at = -1; for (let i = rt.legs.length - 1; i >= 0; i--) if (rt.legs[i].id === apt) { at = i; break; } if (at < 0) at = rt.legs.length; }
  rt.legs.splice(at, 0, ...legs);
  if (rt.act < 0) initAct(rt);
}

// SAR pattern generation
function sarPoints(fix, s) {
  const pts = [], b = s.brg;
  if (s.type === 'LADDER') {
    const side = s.turn === 'RIGHT' ? 90 : -90;
    let p = fix;
    for (let k = 0; k < 10; k++) {
      const dir = k % 2 === 0 ? side : -side;
      p = gDest(p, b + dir, s.leg); pts.push(p);
      p = gDest(p, b, s.spc); pts.push(p);
    }
  } else if (s.type === 'SQUARE') {
    let p = fix, len = s.spc;
    for (let k = 0; k < 12; k++) { p = gDest(p, b + k * 90, len); pts.push(p); if (k % 2 === 1) len += s.spc; }
  } else {
    const r = s.dia / 2, A = s.ang;
    const seq = [0, 180, 180 + A, A, 2 * A, 180 + 2 * A, 180 + 3 * A, 3 * A, 4 * A, 180 + 4 * A];
    seq.forEach(a => pts.push(gDest(fix, b + a, r)));
  }
  return pts.map((p, i) => ({ lat: p.lat, lon: p.lon, id: pad(i + 1, 2) }));
}
