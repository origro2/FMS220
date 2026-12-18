// RTE, DEP/ARR, LEGS and PROGRESS pages (book ch.3/5/9, App.A)
// Configuration assumed (verify against aircraft CFG): FIX (not ROTOR),
// 4-page PROGRESS + CARP page, DMAP not configured, BACKTRACK configured,
// CO ROUTE filter ORIG_DEST, 20 USER ROUTES, MIN RNP 0.30.
function openRte(u) { goPage(u, 'RTE', 0, { ri: u.data.act }); }
function openLegs(u) { goPage(u, 'LEGS', 0, { ri: u.data.act }); }
function liveSarInterrupt(u, leg) { // DELETE on active SAR leg = INTERRUPT (11-19)
  const live = u.data.routes[u.data.act];
  return !!(live.sarRun && leg.sar && live.sarRun.uid === leg.uid);
}
const rteLabel = (u, ri) => (ri === u.data.act ? 'ACT ' : '') + 'RTE ' + (ri + 1);
// inactive route pages are monochrome cyan (A-272); active labels green, data white
const rteClr = (u, ri) => ri === u.data.act ? 'c' : 'c';
const labClr = (u, ri) => ri === u.data.act ? 'g' : 'c';
const datClr = (u, ri) => ri === u.data.act ? 'w' : 'c';

function renumber(rt) { rt.legs.forEach(l => { l.uid = uid(); }); }

// ---------- shared change prompts: ERASE/RESTORE (active MOD) / CANCEL-SAVE?-CONFIRM (inactive) ----------
function renderChangeRow(G, u, ri) {
  if (inactPending(u, ri)) { confirmRow(G, 'SAVE'); return 'inact'; }
  if (ri === u.data.act && u.cdu.mod) {
    G.t(DR(6), 0, AL + (u.cdu.restore ? 'RESTORE' : 'ERASE'), 'k');
    return 'mod';
  }
  return null;
}
function changeL6(u, ri) { // true if 6L was CANCEL/ERASE/RESTORE
  if (inactPending(u, ri)) { cancelInact(u); spClear(u); return true; }
  if (ri === u.data.act && u.cdu.mod) { erase(u); spClear(u); return true; }
  return false;
}
function changeR6(u, ri) { // true if 6R was CONFIRM
  if (inactPending(u, ri)) { confirmInact(u); spClear(u); return true; }
  return false;
}

// ---------- leg functions (slash suffixes, App.A A-292) ----------
function applyLegFn(u, ri, rt, idx, f) {
  const leg = rt.legs[idx];
  if (!leg || leg.disco) return invalid(u);
  switch (f) {
    case '/D':
      if (idx === 0 || (ri === u.data.act && idx <= rt.act)) return invalid(u); // not before first / TO
      rt.legs.splice(idx, 0, mkDisco()); cleanDisco(rt); break;
    case '/O': leg.ovf = true; break;
    case '/T': // TYPE 2 tactical DTO: discontinuity after the point (11-69)
      leg.tac = true;
      if (rt.legs[idx + 1] && !rt.legs[idx + 1].disco) rt.legs.splice(idx + 1, 0, mkDisco());
      break;
    case '/C': {
      const ex = carpLegOf(rt);
      if (ex && ex !== leg) { spClear(u); return goPage(u, 'CARP', 0, { ri, uid: ex.uid }); } // one CARP per route
      if (!leg.carpPlan) {
        leg.carpPlan = defCarp();
        if (leg.id !== 'CRP01') leg.carpPlan.pi = { id: leg.id, lat: leg.lat, lon: leg.lon };
        buildCarp(rt, leg);
      }
      spClear(u); return goPage(u, 'CARP', 0, { ri, uid: leg.uid });
    }
    case '/A': {
      const ex = tacAppLegOf(rt);
      if (ex && ex !== leg) { spClear(u); return goPage(u, 'TACAPP', 0, { ri, uid: ex.uid }); } // one approach per route
      if (!leg.tacapp) {
        leg.tacapp = defTacApp(leg);
        const tr = S.flags.tacRef;
        if (tr && tr.tempId === leg.id) { leg.tacapp.refId = tr.refId; leg.tacapp.rad = tr.rad; leg.tacapp.dis = tr.dis; }
        buildTacApp(rt, leg);
      }
      spClear(u); return goPage(u, 'TACAPP', 0, { ri, uid: leg.uid });
    }
    case '/H': if (!leg.hold) leg.hold = defHold(rt, idx); spClear(u); goPage(u, 'HOLD', 0, { ri, uid: leg.uid }); return;
    case '/S': {
      const ex = rt.legs.find(l => l.sar && l !== leg);
      if (ex) return invalid(u); // only one SAR armed/active - delete it first (11-26)
      if (!leg.sar) leg.sar = defSar();
      spClear(u); goPage(u, 'SAR', 0, { ri, uid: leg.uid }); return;
    }
    case '/R': spClear(u); goPage(u, 'RADIALTO', 0, { ri, fix: { id: leg.id, lat: leg.lat, lon: leg.lon } }); return;
    case '/': // selective cancel: only that procedure, point stays (10-22/11-29/11-92)
      if (leg.hold) leg.hold = null;
      else if (leg.sar) { rt.legs = rt.legs.filter(l => l.sarTp !== leg.uid); leg.sar = null; }
      else if (leg.tacapp) removeTacApp(rt);
      else if (leg.carpPlan) removeCarp(rt);
      else if (leg.tac) { leg.tac = false; if (rt.legs[idx + 1] && rt.legs[idx + 1].disco) rt.legs.splice(idx + 1, 1); }
      else if (leg.ovf && !leg.sarTp) leg.ovf = false;
      else if (leg.proc === 'APP') leg.proc = null;
      break;
    default: return invalid(u);
  }
  spClear(u);
}
// Resolve a route point entry, honouring IDENT/H style suffixes, along-track
// (ABC/20), PB-PB/PBD/lat-lon (via resolvePt) and runway idents in TO.
function resolveEntryPoint(u, ri, s, cb) {
  const { base, fn } = splitSlash(s);
  if (!base) return invalid(u);
  if (base === 'CRP01' && fn === '/C') // CARP initiation placeholder (11-97)
    return cb({ id: 'CRP01', lat: S.ac.lat, lon: S.ac.lon, kind: 'WPT', db: 'TEMP', temp: true }, fn);
  const rt = viewRoute(u, ri);
  const am = /^([A-Z0-9]{1,7})\//.exec(base);
  if (isAlongTrack(base) && am && rt.legs.some(l => !l.disco && l.id === am[1])) { // else PBD e.g. WIL076/10
    const p = alongTrackPt(u, rt, base);
    if (p) cb(p, fn);
    return;
  }
  const rw = /^(?:RW)?(\d{2}[LRC]?)$/.exec(base);
  if (rw) {
    for (const apt of [rt.dest, rt.origin]) {
      const P = NAVDB.procs[apt];
      if (P && P.runways && P.runways.includes(rw[1])) {
        const a = findAirport(apt);
        return cb({ id: 'RW' + rw[1], lat: a.lat, lon: a.lon, kind: 'WPT', db: 'NAV' }, fn);
      }
    }
  }
  resolvePt(u, base, p => cb(p, fn));
}
// Insert a new point at idx in the edit copy. A point inserted mid-route that is
// not connected creates a discontinuity after it (book 5-7/5-13).
function insertPointAt(u, ri, idx, pt, fn) {
  const rt = editRoute(u, ri);
  if (fn === '/R' && pt._pbd) { // radial-to segment: entry point then FIX
    const leg = mkLeg(pt); leg.radial = pt._pbd;
    const refIdx = rt.legs.findIndex(l => !l.disco && l.id === pt._pbd.fix);
    if (refIdx < 0) { // reference not in route: segment after LSK waypoint
      const fix = findPts(u, pt._pbd.fix)[0];
      const at = Math.min(idx + 1, rt.legs.length);
      rt.legs.splice(at, 0, leg, mkLeg(fix));
    } else if (idx <= refIdx) { // replaces segment into the reference
      rt.legs.splice(Math.min(idx + (idx === refIdx ? 0 : 1), refIdx), 0, leg);
    } else { // abnormal: after reference, discontinuity follows
      const fix = findPts(u, pt._pbd.fix)[0];
      rt.legs.splice(idx, 0, leg, mkLeg(fix), mkDisco());
    }
    cleanDisco(rt);
    if (rt.act < 0) initAct(rt);
    return spClear(u);
  }
  const act = ri === u.data.act;
  if (act && idx === rt.act && rt.legs.length && !S.ac.onGnd) {
    directTo(u, rt, -1, pt);
    if (fn) applyLegFn(u, ri, rt, rt.act, fn); else spClear(u);
    return;
  }
  const at = Math.min(idx, rt.legs.length);
  const leg = mkLeg(pt);
  rt.legs.splice(at, 0, leg);
  const next = rt.legs[at + 1];
  if (next && !next.disco && at > 0) rt.legs.splice(at + 1, 0, mkDisco());
  cleanDisco(rt);
  if (rt.act < 0) initAct(rt);
  if (fn) applyLegFn(u, ri, rt, at, fn); else spClear(u);
}
function offsetStr(o) { return (o < 0 ? 'L' : 'R') + Math.abs(o).toFixed(1) + ' NM'; }
function offsetEntry(u, ri, s) {
  const live = u.data.routes[u.data.act];
  if (s === 'DELETE' || /^[LR]?0(\.0)?$/.test(s)) {
    if (!live.offset && !(u.cdu.mod && u.cdu.mod.offset)) return spClear(u);
    editRoute(u, ri).offset = 0; // cancel takes effect on EXEC
    return spClear(u);
  }
  const m = /^([LR])(\d{1,2}(?:\.\d)?)$/.exec(s);
  if (!m || +m[2] > 99.9 || +m[2] === 0) return invalid(u);
  if (!offsetAllowed(viewRoute(u, ri))) return msg(u, '!NO OFFSET ALLOWED');
  editRoute(u, ri).offset = (m[1] === 'L' ? -1 : 1) * +m[2]; // pending EXEC
  spClear(u);
}
function activateRoute(u, ri) {
  const d = u.data;
  if (ri === d.act || inactPending(u, ri)) return;
  if (!d.routes[ri].legs.length) return; // ACTIVATE not displayed for empty route
  if (hasMovingWpt(d.routes[d.act])) return invalid(u); // rejected with moving waypoint (A-279)
  u.cdu.mod = null; u.cdu.restore = false; u.cdu.pendAct = ri; // EXEC activates
}
function eraseRoute(u, ri) {
  const rt = editRoute(u, ri);
  rt.legs = []; rt.origin = ''; rt.dest = ''; rt.name = ''; rt.inv = false;
  rt.runway = ''; rt.offset = 0; rt.act = -1; rt.from = null; rt.mission = false; rt.rta = null;
  if (ri === u.data.act) u.cdu.restore = true; // RESTORE in 6L, EXEC confirms
  spClear(u);
}

// ================= RTE =================
function rteRows(rt) { // VIA/TO rows: everything after the origin leg, incl. discontinuities
  const rows = [];
  rt.legs.forEach((l, i) => {
    if (i === 0 && rt.origin && l.id === rt.origin) return;
    if (l.dtoPt) return;
    rows.push({ leg: l, idx: i });
  });
  return rows;
}
function rteAppendJ(rt, E) { // entry boxes sit before the DEST row
  return (E.length && rt.dest && E[E.length - 1].leg.id === rt.dest) ? E.length - 1 : E.length;
}
function rteInsertAt(rt) {
  const L = rt.legs;
  return (L.length && rt.dest && L[L.length - 1].id === rt.dest) ? L.length - 1 : L.length;
}
PAGES.RTE = {
  n(u) { const rt = viewRoute(u, u.cdu.ctx.ri); return 1 + Math.max(1, Math.ceil((rteRows(rt).length + 1) / 5)); },
  render(G, u, p) {
    const c = u.cdu, d = u.data, ri = c.ctx.ri, rt = viewRoute(u, ri), act = ri === d.act;
    G.modTitle = act;
    if (c.pendAct === ri) { G.t(0, 0, 'MOD', 'c', false, true); G.t(0, 5, 'RTE ' + (ri + 1), 'c'); G.r(0, (p + 1) + '/' + this.n(u), 'c'); }
    else title(G, u, rteLabel(u, ri), (p + 1) + '/' + this.n(u), 'c');
    const ac = datClr(u, ri), lc = labClr(u, ri);
    if (p === 0) {
      lab(G, 1, 'L', ' ORIGIN', lc); dat(G, 1, 'L', rt.origin || '□□□□□', ac);
      lab(G, 1, 'R', 'DEST ', lc); dat(G, 1, 'R', rt.dest || '□□□□□', ac);
      lab(G, 2, 'L', ' RUNWAY', lc); dat(G, 2, 'L', rt.runway || '-----', ac);
      lab(G, 2, 'R', 'FLT NO ', lc); dat(G, 2, 'R', rt.flt || '--------', ac);
      // DMAP APPEND only if DMAP configured: not configured in this installation
      lab(G, 3, 'R', 'ROUTE ', lc);
      if (rt.name) {
        if (rt.inv) { G.t(DR(3), Math.max(11, 21 - rt.name.length), 'INV', 'w', false, true); G.r(DR(3), rt.name, ac); }
        else dat(G, 3, 'R', rt.name, ac);
      } else dat(G, 3, 'R', '----------', ac);
      if (rt.legs.length) pl(G, 4, 'ERASE RTE' + (ri + 1), act ? 'w' : 'c');
      pr(G, 4, 'CO ROUTES', act ? 'w' : 'c');
      if (act) { if ((d.backtrack || []).length && !S.ac.onGnd) pl(G, 5, 'BACKTRACK'); }
      else pl(G, 5, 'RTE COPY', 'c');
      pr(G, 5, 'USER ROUTES', act ? 'w' : 'c');
    } else {
      const E = rteRows(rt), aj = rteAppendJ(rt, E);
      lab(G, 1, 'L', ' VIA', lc); lab(G, 1, 'R', 'TO ', lc);
      for (let k = 0; k < 5; k++) {
        const j = (p - 1) * 5 + k;
        if (j === aj) {
          dat(G, k + 1, 'L', c.ctx.via || '-----', c.ctx.via ? 'w' : ac);
          dat(G, k + 1, 'R', '□□□□□', ac);
        } else {
          const e = E[j < aj ? j : j - 1];
          if (!e) break;
          const l = e.leg;
          if (l.disco) { dat(G, k + 1, 'L', '-----', ac); dat(G, k + 1, 'R', '□□□□□', ac); }
          else { dat(G, k + 1, 'L', l.via || 'DIRECT', ac); dat(G, k + 1, 'R', l.id, ac); }
        }
      }
    }
    const mode = renderChangeRow(G, u, ri);
    if (!mode) pl(G, 6, 'RTE ' + (2 - ri), 'c');
    if (mode !== 'inact') {
      if (act) { lab(G, 6, 'R', 'OFFSET ', lc); dat(G, 6, 'R', offsetStr(rt.offset || 0), 'w'); }
      else if (rt.legs.length) pr(G, 6, 'ACTIVATE', 'c');
    }
  },
  // VIA/TO page entry (existing rows editable; append row at the end)
  pg2(u, k, side) {
    const c = u.cdu, ri = c.ctx.ri, view = viewRoute(u, ri), E = rteRows(view);
    const j = (c.p - 1) * 5 + k - 1, s = spTake(u);
    const aj = rteAppendJ(view, E);
    const append = j === aj;
    const row = append ? null : E[j < aj ? j : j - 1];
    if (!append && !row) return;
    if (side === 'L') { // VIA: DIRECT or airway
      if (!s) { if (row && !row.leg.disco) c.sp = row.leg.via || 'DIRECT'; return; }
      if (s === 'DELETE') { if (row && !row.leg.disco) { editRoute(u, ri).legs[row.idx].via = null; spClear(u); } return; }
      if (s !== 'DIRECT' && !NAVDB.airways[s]) return msg(u, '!NOT IN DATABASE');
      if (append) { c.ctx.via = s === 'DIRECT' ? null : s; return spClear(u); }
      if (row.leg.disco) return invalid(u);
      const rt = editRoute(u, ri);
      if (s === 'DIRECT') { rt.legs[row.idx].via = null; return spClear(u); }
      // airway to this TO: expand from previous point (or intercept on first row)
      const aw = NAVDB.airways[s];
      const i2 = aw.indexOf(row.leg.id);
      if (i2 < 0) return invalid(u);
      let prev = null;
      for (let x = row.idx - 1; x >= 0; x--) if (!rt.legs[x].disco) { prev = rt.legs[x]; break; }
      let i1 = prev ? aw.indexOf(prev.id) : -1;
      if (i1 < 0) { // airway intercept: join at airway point nearest previous/PPOS
        const ref = prev || ppos();
        let best = 1e9;
        aw.forEach((id, x) => { const p = findPts(u, id)[0]; if (p && gDist(ref, p) < best) { best = gDist(ref, p); i1 = x; } });
        if (i1 === i2) { rt.legs[row.idx].via = s; return spClear(u); }
      }
      const seg = i1 < i2 ? aw.slice(i1 + 1, i2) : aw.slice(i2 + 1, i1).reverse();
      const legs = seg.map(id => { const l = mkLeg(findPts(u, id)[0]); l.via = s; return l; });
      rt.legs.splice(row.idx, 0, ...legs);
      rt.legs[row.idx + legs.length].via = s;
      return spClear(u);
    }
    // TO side
    if (!s) { if (row && !row.leg.disco) { c.sp = row.leg.id; c.spSrc = { uid: row.leg.uid, ri, id: row.leg.id }; } return; }
    if (s === 'DELETE') {
      if (!row) return invalid(u);
      const rt = editRoute(u, ri);
      rt.legs.splice(row.idx, 1);
      cleanDisco(rt);
      return spClear(u);
    }
    // airway name in TO with a VIA airway set: airway-airway intersection
    if (append && c.ctx.via && NAVDB.airways[s] && s !== c.ctx.via) return this.airwayCross(u, ri, s);
    resolveEntryPoint(u, ri, s, (pt, fn) => {
      const rt = editRoute(u, ri);
      if (append && c.ctx.via) {
        const aw = NAVDB.airways[c.ctx.via];
        const entries = rteRows(rt).filter(r => !r.leg.disco);
        const last = entries.length ? entries[entries.length - 1].leg : rt.legs[0];
        let i1 = last ? aw.indexOf(last.id) : -1;
        const i2 = aw.indexOf(pt.id);
        if (i2 < 0) return invalid(u);
        if (i1 < 0) { // intercept: join airway at nearest point
          const ref = last || ppos(); let best = 1e9;
          aw.forEach((id, x) => { const p = findPts(u, id)[0]; if (p && gDist(ref, p) < best) { best = gDist(ref, p); i1 = x; } });
        }
        if (i1 === i2) return invalid(u);
        const seg = i1 < i2 ? aw.slice(i1 + 1, i2 + 1) : aw.slice(i2, i1).reverse();
        const at = rteInsertAt(rt);
        const legs = seg.map(id => { const l = mkLeg(findPts(u, id)[0]); l.via = c.ctx.via; return l; });
        rt.legs.splice(at, 0, ...legs);
        c.ctx.via = null;
        if (rt.act < 0) initAct(rt);
        if (fn) applyLegFn(u, ri, rt, at + legs.length - 1, fn); else spClear(u);
        return;
      }
      if (append) {
        const at = rteInsertAt(rt);
        rt.legs.splice(at, 0, mkLeg(pt));
        if (rt.act < 0) initAct(rt);
        if (fn) applyLegFn(u, ri, rt, at, fn); else spClear(u);
      } else if (row.leg.disco) {
        rt.legs.splice(row.idx, 1, mkLeg(pt)); // fill discontinuity
        if (fn) applyLegFn(u, ri, rt, row.idx, fn); else spClear(u);
      } else {
        const old = rt.legs[row.idx];
        const leg = mkLeg(pt);
        leg.alt = old.alt; leg.spd = old.spd; leg.via = old.via;
        rt.legs.splice(row.idx, 1, leg);
        if (fn) applyLegFn(u, ri, rt, row.idx, fn); else spClear(u);
      }
    });
  },
  airwayCross(u, ri, aw2) {
    const c = u.cdu, aw1 = NAVDB.airways[c.ctx.via], other = NAVDB.airways[aw2];
    const common = aw1.find(id => other.includes(id));
    const rt = editRoute(u, ri);
    const entries = rteRows(rt).filter(r => !r.leg.disco);
    const last = entries.length ? entries[entries.length - 1].leg : rt.legs[0];
    let i1 = last ? aw1.indexOf(last.id) : -1;
    let crossPt = null, i2 = -1;
    if (common) { i2 = aw1.indexOf(common); crossPt = findPts(u, common)[0]; }
    else { // geometric crossing -> X<airway> temp point
      outer: for (let a = 0; a < aw1.length - 1; a++) for (let b = 0; b < other.length - 1; b++) {
        const p1 = findPts(u, aw1[a])[0], p2 = findPts(u, aw1[a + 1])[0];
        const q1 = findPts(u, other[b])[0], q2 = findPts(u, other[b + 1])[0];
        if (!p1 || !p2 || !q1 || !q2) continue;
        const kx = Math.cos(p1.lat * D2R) * 60;
        const X = p => [p.lon * kx, p.lat * 60];
        const [x1, y1] = X(p1), [x2, y2] = X(p2), [x3, y3] = X(q1), [x4, y4] = X(q2);
        const den = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
        if (!den) continue;
        const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / den;
        const s2 = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / den;
        if (t >= 0 && t <= 1 && s2 >= 0 && s2 <= 1) {
          crossPt = { lat: (y1 + t * (y2 - y1)) / 60, lon: (x1 + t * (x2 - x1)) / kx, id: 'X' + aw2, kind: 'WPT', db: 'TEMP', temp: true };
          i2 = a; break outer;
        }
      }
      if (!crossPt) return invalid(u);
    }
    if (i1 < 0) i1 = 0;
    const seg = i1 < i2 ? aw1.slice(i1 + 1, i2 + 1) : aw1.slice(i2, i1).reverse();
    const at = rteInsertAt(rt);
    const legs = seg.map(id => { const l = mkLeg(findPts(u, id)[0]); l.via = c.ctx.via; return l; });
    if (!common || legs[legs.length - 1].id !== crossPt.id) { const cl = mkLeg(crossPt); cl.via = c.ctx.via; legs.push(cl); }
    rt.legs.splice(at, 0, ...legs);
    c.ctx.via = aw2; // continue on the second airway
    if (rt.act < 0) initAct(rt);
    spClear(u);
  },
  L1(u) {
    if (u.cdu.p) return this.pg2(u, 1, 'L');
    const s = spTake(u), ri = u.cdu.ctx.ri;
    if (!s) { const rt = viewRoute(u, ri); if (rt.origin) u.cdu.sp = rt.origin; return; }
    if (s === 'DELETE') { // deleting ORIGIN erases the whole route (A-277)
      const rt = editRoute(u, ri);
      rt.legs = []; rt.origin = ''; rt.dest = ''; rt.name = ''; rt.inv = false; rt.runway = ''; rt.act = -1; rt.from = null;
      if (ri === u.data.act) u.cdu.restore = true;
      return spClear(u);
    }
    const dup = findPts(u, splitSlash(s).base);
    if (dup.length > 1 && !dup.some(p => p.kind === 'AIRPORT')) return msg(u, '!NOT IN DATABASE');
    resolveEntryPoint(u, ri, s, pt => {
      const rt = editRoute(u, ri);
      const had = rt.legs.length > 0 && rt.origin && rt.origin !== pt.id;
      if (had) { rt.legs = []; rt.dest = ''; rt.name = ''; rt.inv = false; rt.runway = ''; if (ri === u.data.act) u.cdu.restore = true; }
      else if (rt.legs[0] && rt.legs[0].id === rt.origin) rt.legs.shift();
      rt.legs.unshift(mkLeg(pt)); rt.origin = pt.id;
      initAct(rt); spClear(u);
    });
  },
  R1(u) {
    if (u.cdu.p) return this.pg2(u, 1, 'R');
    const s = spTake(u), ri = u.cdu.ctx.ri;
    if (!s) { const rt = viewRoute(u, ri); if (rt.dest) u.cdu.sp = rt.dest; return; }
    const clearArrivals = rt => { rt.legs = rt.legs.filter(l => !(l.proc === 'STAR' || l.proc === 'APP')); };
    if (s === 'DELETE') {
      const rt = editRoute(u, ri);
      if (rt.legs.length && rt.legs[rt.legs.length - 1].id === rt.dest) rt.legs.pop();
      clearArrivals(rt); rt.dest = '';
      return spClear(u);
    }
    const dup = findPts(u, splitSlash(s).base);
    if (dup.length > 1 && !dup.some(p => p.kind === 'AIRPORT')) return msg(u, '!NOT IN DATABASE');
    resolveEntryPoint(u, ri, s, pt => {
      const rt = editRoute(u, ri);
      if (rt.dest && rt.dest !== pt.id) clearArrivals(rt); // new DEST deletes old arrival procedures
      if (rt.legs.length > 1 && rt.legs[rt.legs.length - 1].id === rt.dest) rt.legs.pop();
      else if (rt.legs.length === 1 && rt.legs[0].id === rt.dest && rt.dest !== rt.origin) rt.legs.pop();
      rt.legs.push(mkLeg(pt)); rt.dest = pt.id;
      if (rt.act < 0) initAct(rt);
      spClear(u);
    });
  },
  L2(u) {
    if (u.cdu.p) return this.pg2(u, 2, 'L');
    const s = spTake(u); if (!s) return;
    const ri = u.cdu.ctx.ri, view = viewRoute(u, ri);
    if (s === 'DELETE') { editRoute(u, ri).runway = ''; return spClear(u); }
    const m = /^(?:RW)?(\d{2}[LRC]?)$/.exec(s);
    const P = NAVDB.procs[view.origin];
    if (!m || !P || !P.runways || !P.runways.includes(m[1])) return invalid(u); // origin runways only
    editRoute(u, ri).runway = m[1]; spClear(u);
  },
  R2(u) {
    if (u.cdu.p) return this.pg2(u, 2, 'R');
    const s = spTake(u); if (!s) return;
    if (s === 'DELETE') { editRoute(u, u.cdu.ctx.ri).flt = ''; return spClear(u); }
    if (!/^[A-Z0-9]{1,8}$/.test(s)) return invalid(u);
    editRoute(u, u.cdu.ctx.ri).flt = s; spClear(u);
  },
  L3(u) { if (u.cdu.p) return this.pg2(u, 3, 'L'); },
  R3(u) {
    if (u.cdu.p) return this.pg2(u, 3, 'R');
    const s = spTake(u); if (!s || s === 'DELETE') return;
    const r = u.custom.routes.find(x => x.name === s) || u.data.user.routes.find(x => x.name === s);
    if (!r) return msg(u, '!NOT IN DATABASE');
    msg(u, '!WAIT');
    loadRouteInto(u, editRoute(u, u.cdu.ctx.ri), r, false, u.cdu.ctx.ri);
    spClear(u);
  },
  L4(u) {
    if (u.cdu.p) return this.pg2(u, 4, 'L');
    const ri = u.cdu.ctx.ri;
    if (viewRoute(u, ri).legs.length) eraseRoute(u, ri);
  },
  R4(u) { if (u.cdu.p) return this.pg2(u, 4, 'R'); goPage(u, 'RLIST', 0, { ri: u.cdu.ctx.ri, src: 'CO', load: 'DIRECT' }); },
  L5(u) {
    if (u.cdu.p) return this.pg2(u, 5, 'L');
    const d = u.data, ri = u.cdu.ctx.ri;
    if (ri !== d.act) { // RTE COPY through CANCEL/CONFIRM
      const src = clone(viewRoute(u, d.act)); renumber(src);
      src.holdRun = src.sarRun = src.sarResume = null; src.offset = 0; src.mission = false;
      const rt = editRoute(u, ri);
      Object.assign(rt, src);
      return;
    }
    // BACKTRACK: MOD with TO + discontinuity + collected backtrack points (A-274)
    const bt = d.backtrack || [];
    if (!bt.length || S.ac.onGnd) return;
    const live = d.routes[d.act], to = live.legs[live.act];
    const rt = editRoute(u, ri);
    const back = bt.slice().reverse().map(p => { const l = mkLeg(p); l.alt = p.alt || null; l.spd = p.spd || null; return l; });
    rt.legs = (to && !to.disco ? [clone(to), mkDisco()] : []).concat(back);
    rt.act = 0; rt.from = live.from; rt.offset = 0; rt.dto = null;
    delete rt.dto; delete rt.intcSet; delete rt.intcDef;
    openLegs(u);
  },
  R5(u) { if (u.cdu.p) return this.pg2(u, 5, 'R'); goPage(u, 'RLIST', 0, { ri: u.cdu.ctx.ri, src: 'USER', load: 'DIRECT' }); },
  L6(u) {
    const ri = u.cdu.ctx.ri;
    if (changeL6(u, ri)) return;
    goPage(u, 'RTE', 0, { ri: 1 - ri });
  },
  R6(u) {
    const d = u.data, ri = u.cdu.ctx.ri;
    if (changeR6(u, ri)) return;
    if (ri !== d.act) return activateRoute(u, ri);
    const s = spTake(u); if (!s) return;
    offsetEntry(u, ri, s);
  },
};

// ================= CO / USER ROUTES list =================
PAGES.RLIST = {
  list(u) {
    const c = u.cdu.ctx, rt = viewRoute(u, c.ri);
    const all = (c.src === 'CO' ? u.custom.routes : u.data.user.routes).slice();
    let L = all;
    if (c.src === 'CO' && S.ac.onGnd) { // ORIG_DEST config; in flight all routes
      if (rt.origin && rt.dest) L = all.filter(r => (r.pts[0] === rt.origin && r.pts[r.pts.length - 1] === rt.dest) || (r.pts[0] === rt.dest && r.pts[r.pts.length - 1] === rt.origin));
      else if (rt.origin) L = all.filter(r => r.pts[0] === rt.origin || r.pts[r.pts.length - 1] === rt.origin);
    }
    L.sort((a, b) => (a.pts[0] || '').localeCompare(b.pts[0] || '') || a.name.localeCompare(b.name));
    return L;
  },
  n(u) { return Math.max(1, Math.ceil((this.list(u).length + (u.cdu.ctx.src === 'USER' ? 1 : 0)) / 8)); },
  render(G, u, p) {
    const c = u.cdu.ctx, L = this.list(u);
    G.m(0, c.src === 'USER' ? 'USER ROUTES' : 'SELECT CO ROUTE', 'c'); G.r(0, (p + 1) + '/' + this.n(u), 'c');
    for (let k = 0; k < 4; k++) {
      for (const [side, j] of [['L', p * 8 + k * 2], ['R', p * 8 + k * 2 + 1]]) {
        if (L[j]) dat(G, k + 1, side, L[j].name, 'w');
        else if (c.src === 'USER' && j === L.length) dat(G, k + 1, side, '----------', 'w'); // save slot in the list
      }
    }
    lab(G, 5, 'L', ' LOAD'); dat(G, 5, 'L', AR + c.load, 'c');
    if (c.confirm) { confirmRow(G, c.confirm.word); return; }
    pl(G, 6, 'ROUTE', 'c');
    if (c.src === 'USER' && u.data.user.routes.length) pr(G, 6, 'DELETE ALL');
  },
  pick(u, k) {
    const c = u.cdu.ctx, L = this.list(u), j = u.cdu.p * 8 + k, r = L[j];
    if (c.confirm) return;
    if (c.src === 'USER' && u.cdu.del) { // CLR + LSK deletes a single user route
      if (!r) return;
      c.confirm = { word: 'DELETE', action: 'delOne', name: r.name };
      spClear(u);
      return;
    }
    if (!r) {
      if (c.src === 'USER' && j === L.length) { // save current route under entered name
        const s = spTake(u);
        if (!/^[A-Z0-9]{1,10}$/.test(s)) return invalid(u);
        if (u.data.user.routes.some(x => x.name === s)) return msg(u, '!USER ROUTE EXISTS');
        const st = routeToStore(viewRoute(u, c.ri), s);
        if (!st.pts.length) return invalid(u);
        if (st.pts.length > 199) return msg(u, '!ROUTE FULL');
        if (u.data.user.routes.length >= 20) return invalid(u); // 20-route installation
        c.confirm = { word: 'SAVE', action: 'save', name: s, store: st };
        spClear(u);
      }
      return;
    }
    msg(u, '!WAIT');
    loadRouteInto(u, editRoute(u, c.ri), r, c.load === 'INVERSE', c.ri);
    goPage(u, 'RTE', 0, { ri: c.ri });
  },
  L5: u => { const c = u.cdu.ctx; if (!c.confirm) c.load = c.load === 'DIRECT' ? 'INVERSE' : 'DIRECT'; },
  R6(u) {
    const c = u.cdu.ctx;
    if (c.confirm) {
      const a = c.confirm; c.confirm = null;
      if (a.action === 'save') u.data.user.routes.push(a.store);
      if (a.action === 'delOne') u.data.user.routes = u.data.user.routes.filter(r => r.name !== a.name);
      if (a.action === 'delAll') u.data.user.routes = [];
      return;
    }
    if (c.src === 'USER' && u.data.user.routes.length) c.confirm = { word: 'DELETE', action: 'delAll' };
  },
  L6(u) {
    const c = u.cdu.ctx;
    if (c.confirm) { c.confirm = null; return; }
    goPage(u, 'RTE', 0, { ri: c.ri });
  },
};
[1, 2, 3, 4].forEach(i => { PAGES.RLIST['L' + i] = u => PAGES.RLIST.pick(u, (i - 1) * 2); PAGES.RLIST['R' + i] = u => PAGES.RLIST.pick(u, (i - 1) * 2 + 1); });

// ================= DEP/ARR INDEX =================
PAGES.DEPARR = {
  render(G, u) {
    const d = u.data;
    G.m(0, 'DEP/ARR INDEX', 'c'); G.r(0, '1/1', 'c');
    [0, 1].forEach(ri => { // fixed order RTE 1 then RTE 2 (A-45)
      const rt = viewRoute(u, ri), r0 = ri * 2 + 1, act = ri === d.act;
      const pre = act ? (u.cdu.mod ? 'MOD ' : 'ACT ') : (inactPending(u, ri) ? 'MOD ' : '');
      G.m(LR(r0), pre + 'RTE ' + (ri + 1), 'c', true);
      const pc = act ? 'w' : 'c';
      if (rt.origin) { pl(G, r0, 'DEP', pc); G.m(DR(r0), rt.origin, datClr(u, ri)); pr(G, r0, 'ARR', pc); }
      if (rt.dest) { G.m(DR(r0 + 1), rt.dest, datClr(u, ri)); pr(G, r0 + 1, 'ARR', pc); }
    });
    const ri = inactPending(u) ? u.cdu.inact.ri : d.act;
    renderChangeRow(G, u, ri);
  },
  go(u, ri, side, first) {
    const rt = viewRoute(u, ri);
    const apt = first ? rt.origin : rt.dest;
    if (!apt || !findAirport(apt)) return;
    if (side === 'L' && !first) return;
    goPage(u, 'PROC', 0, { ri, apt, kind: side === 'L' ? 'sid' : 'star' });
  },
  L1: u => PAGES.DEPARR.go(u, 0, 'L', true), R1: u => PAGES.DEPARR.go(u, 0, 'R', true), R2: u => PAGES.DEPARR.go(u, 0, 'R', false),
  L3: u => PAGES.DEPARR.go(u, 1, 'L', true), R3: u => PAGES.DEPARR.go(u, 1, 'R', true), R4: u => PAGES.DEPARR.go(u, 1, 'R', false),
  L6(u) { const ri = inactPending(u) ? u.cdu.inact.ri : u.data.act; changeL6(u, ri); },
  R6(u) { const ri = inactPending(u) ? u.cdu.inact.ri : u.data.act; changeR6(u, ri); },
};

// ================= DEPARTURES / ARRIVALS =================
PAGES.PROC = {
  procs(u, kind) {
    const c = u.cdu.ctx, P = NAVDB.procs[c.apt];
    return P && P[kind] ? Object.keys(P[kind]) : [];
  },
  n(u) {
    const c = u.cdu.ctx;
    const left = this.procs(u, c.kind).length;
    const right = c.kind === 'sid' ? (NAVDB.procs[c.apt].runways || []).length : this.procs(u, 'app').length;
    return Math.max(1, Math.ceil(Math.max(left, right) / 4));
  },
  selTag(G, u, row, side, name, kind) {
    const c = u.cdu.ctx, rt = viewRoute(u, c.ri), live = u.data.routes[c.ri];
    const tag = kind === 'sid' ? 'SID' : kind === 'star' ? 'STAR' : 'APP';
    const inView = rt.legs.some(l => l.proc === tag && l.procApt === c.apt && l.procName === name);
    if (!inView) return false;
    const inLive = c.ri === u.data.act && live.legs.some(l => l.proc === tag && l.procApt === c.apt && l.procName === name);
    const t = inLive && !u.cdu.mod ? '<ACT>' : '<SEL>';
    if (side === 'L') G.t(DR(row), 12, t, 'g', true); else G.t(DR(row), 12, t, 'g', true);
    return true;
  },
  render(G, u, p) {
    const c = u.cdu.ctx, rt = viewRoute(u, c.ri), act = c.ri === u.data.act;
    const dep = c.kind === 'sid';
    G.modTitle = act;
    title(G, u, c.apt + (dep ? ' DEPARTURES' : ' ARRIVALS'), (p + 1) + '/' + this.n(u), 'c');
    G.m(LR(1), 'RTE ' + (c.ri + 1), 'c', true);
    const lc = labClr(u, c.ri), dc = datClr(u, c.ri), pc = act ? 'w' : 'c';
    const P = NAVDB.procs[c.apt] || {};
    const selSid = selectedProc(rt, 'sid', c.apt), selStar = selectedProc(rt, 'star', c.apt), selApp = selectedProc(rt, 'app', c.apt);
    if (dep) {
      lab(G, 1, 'L', ' SIDS', lc); lab(G, 1, 'R', 'RUNWAYS ', lc);
      let sids = this.procs(u, 'sid');
      if (rt.runway) sids = sids.filter(n => !P.sid[n].rwys || P.sid[n].rwys.includes(rt.runway));
      sids.slice(p * 4, p * 4 + 4).forEach((n, i) => {
        const on = this.selTag(G, u, i + 1, 'L', n, 'sid');
        dat(G, i + 1, 'L', n, on ? 'g' : dc);
      });
      let rwys = P.runways || [];
      if (selSid && P.sid[selSid].rwys) rwys = rwys.filter(r => P.sid[selSid].rwys.includes(r));
      rwys.slice(0, 4).forEach((r, i) => dat(G, i + 1, 'R', r + (rt.runway === r ? ' <SEL>' : ''), rt.runway === r ? 'g' : dc));
      const trans = selSid && P.sid[selSid].trans ? Object.keys(P.sid[selSid].trans) : [];
      if (trans.length) {
        lab(G, 5, 'L', ' TRANS', lc);
        trans.slice(0, 2).forEach((t, i) => {
          const on = rt.legs.some(l => l.transName === t);
          dat(G, 5, i ? 'R' : 'L', t + (on ? ' <SEL>' : ''), on ? 'g' : dc);
        });
      }
    } else {
      lab(G, 1, 'L', ' STARS', lc); lab(G, 1, 'R', 'APPROACHES ', lc);
      this.procs(u, 'star').slice(p * 4, p * 4 + 4).forEach((n, i) => {
        const on = this.selTag(G, u, i + 1, 'L', n, 'star');
        dat(G, i + 1, 'L', n, on ? 'g' : dc);
      });
      this.procs(u, 'app').slice(0, 3).forEach((n, i) => {
        const on = this.selTag(G, u, i + 1, 'R', n, 'app');
        dat(G, i + 1, 'R', n, on ? 'g' : dc);
      });
      lab(G, 4, 'R', 'RUNWAYS ', lc);
      let rwys = P.runways || [];
      if (selApp && P.app[selApp].rwys) rwys = rwys.filter(r => P.app[selApp].rwys.includes(r));
      rwys.slice(0, 2).forEach((r, i) => dat(G, 5, i ? 'R' : 'L', '', dc));
      if (rwys.length) G.r(DR(5), rwys.join(' '), dc, true);
      const trans = (selStar && P.star[selStar].trans && Object.keys(P.star[selStar].trans)) ||
                    (selApp && P.app[selApp].trans && Object.keys(P.app[selApp].trans)) || [];
      if (trans.length) {
        lab(G, 5, 'L', ' TRANS', lc);
        trans.slice(0, 1).forEach(t => {
          const on = rt.legs.some(l => l.transName === t);
          dat(G, 5, 'L', t + (on ? ' <SEL>' : ''), on ? 'g' : dc);
        });
      }
      if (selApp) G.m(DR(6), 'APPR LOADED', 'g', true);
    }
    const mode = renderChangeRow(G, u, c.ri);
    if (!mode) pl(G, 6, dep ? 'DEP/ARR' : 'PREDICT', 'c');
    if (mode !== 'inact') pr(G, 6, 'ROUTE', 'c');
  },
  left(u, k) {
    const c = u.cdu.ctx, dep = c.kind === 'sid';
    if (k === 5) { // TRANS
      const rt = viewRoute(u, c.ri), P = NAVDB.procs[c.apt];
      const kind = dep ? 'sid' : (selectedProc(rt, 'star', c.apt) ? 'star' : 'app');
      const sel = selectedProc(rt, kind, c.apt);
      const trans = sel && P[kind][sel].trans ? Object.keys(P[kind][sel].trans) : [];
      if (trans[0]) insertProc(u, editRoute(u, c.ri), kind, c.apt, sel, trans[0]);
      return;
    }
    let list = this.procs(u, c.kind);
    const rt0 = viewRoute(u, c.ri), P = NAVDB.procs[c.apt];
    if (dep && rt0.runway) list = list.filter(n => !P.sid[n].rwys || P.sid[n].rwys.includes(rt0.runway));
    const n = list[u.cdu.p * 4 + k - 1];
    if (!n) return;
    if (u.cdu.del) { // CLR + LSK deletes the procedure
      const rt = editRoute(u, c.ri);
      removeProc(rt, dep ? 'SID' : 'STAR', c.apt);
      spClear(u);
      return;
    }
    insertProc(u, editRoute(u, c.ri), c.kind, c.apt, n);
  },
  right(u, k) {
    const c = u.cdu.ctx, dep = c.kind === 'sid', P = NAVDB.procs[c.apt] || {};
    const rt0 = viewRoute(u, c.ri);
    if (dep) {
      if (k === 5) { // second TRANS
        const sel = selectedProc(rt0, 'sid', c.apt);
        const trans = sel && P.sid[sel].trans ? Object.keys(P.sid[sel].trans) : [];
        if (trans[1]) insertProc(u, editRoute(u, c.ri), 'sid', c.apt, sel, trans[1]);
        return;
      }
      let rwys = P.runways || [];
      const sel = selectedProc(rt0, 'sid', c.apt);
      if (sel && P.sid[sel].rwys) rwys = rwys.filter(r => P.sid[sel].rwys.includes(r));
      const r = rwys[k - 1];
      if (r) editRoute(u, c.ri).runway = rt0.runway === r ? '' : r;
      return;
    }
    if (k <= 3) {
      const n = this.procs(u, 'app')[k - 1];
      if (!n) return;
      if (u.cdu.del) { removeProc(editRoute(u, c.ri), 'APP', c.apt); spClear(u); return; }
      insertProc(u, editRoute(u, c.ri), 'app', c.apt, n);
    }
  },
  L6(u) {
    const c = u.cdu.ctx;
    if (changeL6(u, c.ri)) return;
    if (c.kind === 'sid') goPage(u, 'DEPARR');
    else goPage(u, 'PREDICT', 0, { ri: c.ri, apt: c.apt });
  },
  R6(u) {
    const c = u.cdu.ctx;
    if (changeR6(u, c.ri)) return;
    goPage(u, 'RTE', 0, { ri: c.ri });
  },
};
[1, 2, 3, 4, 5].forEach(i => { PAGES.PROC['L' + i] = u => PAGES.PROC.left(u, i); PAGES.PROC['R' + i] = u => PAGES.PROC.right(u, i); });
PAGES.PREDICT = {
  render(G, u) {
    const c = u.cdu.ctx, rt = viewRoute(u, c.ri), app = selectedProc(rt, 'app', c.apt);
    const def = app ? procDef(c.apt, 'app', app) : null;
    G.m(0, 'PREDICT', 'c'); G.r(0, '1/1', 'c');
    lab(G, 1, 'L', ' AIRPORT'); dat(G, 1, 'L', c.apt);
    lab(G, 2, 'L', ' APPROACH'); dat(G, 2, 'L', app || '-----');
    lab(G, 3, 'L', ' APPR MINIMA'); dat(G, 3, 'L', (c.minima != null ? c.minima : def && def.minima) ? (c.minima != null ? c.minima : def.minima) + 'FT' : '-----FT');
    lab(G, 4, 'L', ' RAIM'); dat(G, 4, 'L', S.gpsFail ? 'NOT AVAIL' : 'AVAILABLE', 'w');
    pl(G, 6, 'ARRIVALS', 'c');
  },
  L3(u) { const s = spTake(u); if (!/^\d{2,5}$/.test(s)) return invalid(u); u.cdu.ctx.minima = +s; spClear(u); },
  L6: u => goPage(u, 'PROC', 0, { ri: u.cdu.ctx.ri, apt: u.cdu.ctx.apt, kind: 'star' }),
};

// ================= LEGS =================
function legsStart(u, ri, rt) { return ri === u.data.act ? Math.max(rt.act, 0) : 0; }
PAGES.LEGS = {
  n(u) { const ri = u.cdu.ctx.ri, rt = viewRoute(u, ri); return Math.max(1, Math.ceil((rt.legs.length - legsStart(u, ri, rt) + 1) / 5)); },
  render(G, u, p) {
    const c = u.cdu, d = u.data, ri = c.ctx.ri, rt = viewRoute(u, ri), act = ri === d.act;
    G.modTitle = act;
    title(G, u, rteLabel(u, ri) + ' LEGS', (p + 1) + '/' + this.n(u), 'c');
    const L = rt.legs, st = legsStart(u, ri, rt), dc = datClr(u, ri), lc = labClr(u, ri);
    let override = false;
    for (let k = 0; k < 5; k++) {
      const i = st + p * 5 + k, l = L[i], n = k + 1;
      if (i > L.length) break;
      if (i === L.length) {
        if (!L.length) dat(G, n, 'L', '□□□□□', dc);
        else G.t(DR(n), 0, '-----', dc, true);
        break;
      }
      if (l.disco) {
        G.t(LR(n), 0, ' THEN', lc, true); dat(G, n, 'L', '□□□□□', dc); override = true; continue;
      }
      if (override) { G.t(LR(n), 0, '-- ROUTE DISCONTINUITY -', lc, true); override = false; }
      else {
        const lcrs = legCourse(rt, i);
        if (lcrs) {
          let cs;
          if (act && i === rt.act && rt.sarRun) cs = 'SEARCH';
          else if (l.intc != null && i === rt.act && act) cs = dispCrs(l.intc, l) + ' INTC';
          else if (l.legType === 'HDG') cs = dispCrs(lcrs.crs, l) + ' HDG';
          else if (l.legType === 'FR') cs = dispCrs(lcrs.crs, l) + ' FR ' + (L[i - 1] && !L[i - 1].disco ? L[i - 1].id : '');
          else if (l.legType === 'PT') cs = 'P-T';
          else cs = dispCrs(lcrs.crs, l); // TF leg: course with no suffix
          if (l.turnDir) cs = l.turnDir + cs;
          G.t(LR(n), 1, cs, lc, true);
          G.r(LR(n), fmtDist(lcrs.d) + 'NM', lc);
        }
      }
      const isTo = act && i === rt.act;
      let clr = act ? 'g' : 'c', inv = false;
      if (isTo) { clr = rt.turning && !c.mod ? 'w' : 'm'; inv = true; }
      const nm = l.cond || l.id;
      const fafMap = l.role === 'FAF' || l.role === 'MAP';
      dat(G, n, 'L', nm, fafMap && !isTo ? 'w' : clr, false, inv || fafMap);
      let tag = '';
      if (l.ovf && !fafMap && l.proc !== 'CARP' && l.proc !== 'TACAPP') tag += ' /O';
      if (l.tac) tag += ' /T';
      if (l.hold) tag += ' /H';
      if (l.sar) tag += ' /s';
      if (l.carpPlan) tag += ' /C';
      if (l.tacapp) tag += ' /A';
      if (l.radial) tag += ' /R';
      if (tag) G.t(DR(n), nm.length + 1, tag.trim(), dc, true);
      const sa = spdAltStr(l);
      if (sa) dat(G, n, 'R', sa, dc, isDbConstraint(l)); // DB constraint small font, pilot large
    }
    const mode = renderChangeRow(G, u, ri);
    if (!mode) pl(G, 6, 'RTE ' + (2 - ri) + ' LEGS', 'c');
    if (mode === 'inact') return;
    if (act && c.mod && c.mod.dto) {
      lab(G, 6, 'R', 'INTC CRS ');
      if (c.mod.intcSet != null) dat(G, 6, 'R', pad(c.mod.intcSet, 3) + '°', 'w'); // entered/armed: large
      else if (c.mod.intcDef != null) dat(G, 6, 'R', pad(c.mod.intcDef, 3) + '°', 'w', true); // default: medium
      else dat(G, 6, 'R', '---°', 'w', true);
    } else if (c.ctx.holdPpos && act && !S.ac.onGnd) pr(G, 6, 'HOLD PPOS', 'c');
    else pr(G, 6, 'LEGS ETA', 'c');
  },
  idx(u, k) { const ri = u.cdu.ctx.ri, rt = viewRoute(u, ri); return legsStart(u, ri, rt) + u.cdu.p * 5 + k - 1; },
  left(u, k) {
    const c = u.cdu, d = u.data, ri = c.ctx.ri, act = ri === d.act;
    const view = viewRoute(u, ri), idx = this.idx(u, k), vleg = view.legs[idx];
    if (idx > view.legs.length) return;
    const s = spTake(u);
    if (!s) { if (vleg && !vleg.disco && !vleg.cond) { c.sp = vleg.id; c.spSrc = { uid: vleg.uid, ri, id: vleg.id }; } return; }
    if (s === '□□□□□') { // RTE DISCON boxes: discontinuity before selected leg
      if (!vleg) return invalid(u);
      return applyLegFn(u, ri, editRoute(u, ri), idx, '/D');
    }
    if (vleg && view.legs[idx - 1] && view.legs[idx - 1].sarTp === vleg.uid && s !== 'DELETE' && !splitSlash(s).fn)
      return msg(u, '!SAR PATTERN WPT'); // nothing between TP and SAR origin (11-10)
    const { base, fn } = splitSlash(s);
    if (!base && fn) { // bare slash function on this leg
      if (!vleg) return invalid(u);
      return applyLegFn(u, ri, editRoute(u, ri), idx, fn);
    }
    if (s === 'DELETE' && vleg && liveSarInterrupt(u, vleg)) {
      const rt = editRoute(u, ri); rt.sarInt = vleg.uid; return spClear(u);
    }
    if (s === 'DELETE') {
      if (!vleg) return invalid(u);
      if (vleg.sarTp) return msg(u, act && idx === view.act ? '!INVALID DELETE' : '!SAR PATTERN WPT');
      if (act && idx === view.act && !vleg.disco && !(liveSarInterrupt(u, vleg))) return invalid(u); // active TO cannot be deleted
      const rt = editRoute(u, ri);
      if (vleg.proc === 'TACAPP') removeTacApp(rt);
      else if (vleg.proc === 'CARP') removeCarp(rt);
      else if (vleg.disco) rt.legs.splice(idx, 1);
      else {
        if (vleg.sar) rt.legs = rt.legs.filter(l => l.sarTp !== vleg.uid);
        const j = rt.legs.findIndex(l => l.uid === vleg.uid);
        rt.legs.splice(j, 1, mkDisco()); // CLR leaves discontinuity, hold/search go with the leg
      }
      cleanDisco(rt);
      return spClear(u);
    }
    // move / copy an existing route point (close-up / duplicate, book 5-14)
    let j = -1;
    if (!fn && c.spSrc && c.spSrc.ri === ri && c.spSrc.id === s) j = view.legs.findIndex(l => l.uid === c.spSrc.uid);
    if (j < 0 && !fn) j = view.legs.findIndex((l, x) => x >= legsStart(u, ri, view) && !l.disco && l.id === s);
    if (j >= legsStart(u, ri, view) && idx <= view.legs.length) {
      const rt = editRoute(u, ri);
      if (j === idx) {
        if (act && idx === rt.act && !S.ac.onGnd) directTo(u, rt, idx);
        else if (!act) { directTo(u, rt, idx); delete rt.dto; } // inactive DTO ends in CONFIRM
        else return spClear(u);
      } else if (j > idx) {
        if (act && idx === rt.act && !S.ac.onGnd) directTo(u, rt, j);
        else if (!act && idx === Math.max(rt.act, 0)) { directTo(u, rt, j); delete rt.dto; }
        else rt.legs.splice(idx, j - idx);
      } else {
        if ((rt.legs[idx - 1] && rt.legs[idx - 1].id === s) || (rt.legs[idx] && rt.legs[idx].id === s)) return invalid(u);
        const cp = mkLeg(rt.legs[j]);
        cp.alt = rt.legs[j].alt; cp.spd = rt.legs[j].spd;
        rt.legs.splice(idx, 0, cp);
      }
      cleanDisco(rt);
      return spClear(u);
    }
    // IDENT/H on a point already in the route applies the function to that leg
    if (fn) {
      const j2 = view.legs.findIndex((l, x) => x >= legsStart(u, ri, view) && !l.disco && l.id === base);
      if (j2 >= 0 && idx >= view.legs.length) return applyLegFn(u, ri, editRoute(u, ri), j2, fn);
    }
    const prevLeg = view.legs.slice(0, idx).reverse().find(l => !l.disco);
    u.cdu.ctx._selRef = prevLeg ? { lat: prevLeg.lat, lon: prevLeg.lon } : null;
    resolveEntryPoint(u, ri, s, (pt, f2) => insertPointAt(u, ri, idx, pt, f2));
  },
  right(u, k) {
    const ri = u.cdu.ctx.ri, idx = this.idx(u, k), view = viewRoute(u, ri), vl = view.legs[idx];
    const s = spTake(u);
    if (!vl || vl.disco) return;
    if (!s) return invalid(u); // speed/altitude field-to-scratchpad is rejected
    const rt = editRoute(u, ri), l = rt.legs[idx];
    if (s === 'DELETE') {
      if (l.altDb || l.spdDb) {
        if (isDbConstraint(l)) return invalid(u); // DB constraint can never be deleted
        l.alt = l.altDb; l.spd = l.spdDb; // deleting pilot constraint restores DB
      } else { l.alt = null; l.spd = null; }
      return spClear(u);
    }
    const r = parseSpdAlt(u, s, l);
    if (!r) return;
    if (r.spd !== undefined) l.spd = r.spd;
    if (r.alt !== undefined) l.alt = r.alt;
    spClear(u);
  },
  L6(u) {
    const ri = u.cdu.ctx.ri;
    if (changeL6(u, ri)) return;
    goPage(u, 'LEGS', 0, { ri: 1 - ri });
  },
  R6(u) {
    const c = u.cdu, ri = c.ctx.ri;
    if (changeR6(u, ri)) return;
    if (ri === u.data.act && c.mod && c.mod.dto) { // INTC CRS entry / arm default
      const s = spTake(u);
      const to = c.mod.legs[c.mod.act];
      const check = v => { if (to && !intcGeom(to, toTrue(v, to)).ok) adv(u, 'NO INTERCEPT – SEL HDG'); };
      if (s === 'DELETE') { c.mod.intcSet = null; return spClear(u); }
      if (!s) {
        if (c.mod.intcDef == null) return invalid(u);
        c.mod.intcSet = c.mod.intcDef; // press with empty scratchpad arms the default
        check(c.mod.intcSet);
        return;
      }
      if (!/^\d{1,3}$/.test(s) || +s > 360) return invalid(u);
      c.mod.intcSet = +s % 360;
      check(c.mod.intcSet);
      return spClear(u);
    }
    if (c.ctx.holdPpos && ri === u.data.act && !S.ac.onGnd) { // HOLD PPOS (A-296)
      c.ctx.holdPpos = false;
      const rt = editRoute(u, ri);
      const leg = mkLeg({ id: 'PPOS', lat: S.ac.lat, lon: S.ac.lon, kind: 'WPT', db: 'TEMP', temp: true }); // PPOS/H (10-16)
      const at = Math.max(rt.act, 0);
      rt.legs.splice(at, 0, leg);
      leg.hold = defHold(rt, at);
      spClear(u);
      return goPage(u, 'HOLD', 0, { ri, uid: leg.uid });
    }
    goPage(u, 'LEGSETA', 0, { ri });
  },
};
[1, 2, 3, 4, 5].forEach(i => { PAGES.LEGS['L' + i] = u => PAGES.LEGS.left(u, i); PAGES.LEGS['R' + i] = u => PAGES.LEGS.right(u, i); });

PAGES.LEGSETA = {
  n(u) { const ri = u.cdu.ctx.ri, rt = viewRoute(u, ri); return Math.max(1, Math.ceil((rt.legs.length - legsStart(u, ri, rt) + 1) / 5)); },
  render(G, u, p) {
    const ri = u.cdu.ctx.ri, rt = viewRoute(u, ri), act = ri === u.data.act, pos = u.cdu.page === 'LEGSPOS';
    G.modTitle = act;
    title(G, u, rteLabel(u, ri) + (pos ? ' LEGS POS' : ' LEGS ETA'), (p + 1) + '/' + this.n(u), 'c');
    const dc = datClr(u, ri), lc = labClr(u, ri);
    if (!pos) { G.t(LR(1), 9, 'ETA', lc, true); G.t(LR(1), 18, 'EFA', lc, true); }
    const st = legsStart(u, ri, rt);
    for (let k = 0; k < 5; k++) {
      const i = st + p * 5 + k, l = rt.legs[i];
      if (i === rt.legs.length) { G.m(DR(k + 1), '-END OF ROUTE-', dc, true); break; }
      if (!l) break;
      if (l.disco) { dat(G, k + 1, 'L', '□□□□□', dc); continue; }
      const isA = act && i === rt.act;
      if (pos) {
        const lcrs = legCourse(rt, i);
        if (lcrs) { G.t(LR(k + 1), 1, dispCrs(lcrs.crs, l), lc, true); G.r(LR(k + 1), fmtDist(lcrs.d) + 'NM', lc); }
        if (l.rnp) G.t(LR(k + 1), 9, 'LEG RNP ' + l.rnp.toFixed(2), lc, true);
        dat(G, k + 1, 'L', l.cond || l.id, isA ? 'm' : (act ? 'g' : 'c'), false, isA);
        G.r(DR(k + 1), posStr(l).replace(/°/g, '').replace(' ', '/'), dc, true);
      } else {
        dat(G, k + 1, 'L', l.cond || l.id, isA ? 'm' : (act ? 'g' : 'c'), false, isA);
        let e, f;
        if (act) { e = etaOf(rt, i, true); f = fuelAt(rt, i, true); }
        else if (u.cdu.ctx.simul) { // SIMUL RTEx: simulate from present position
          const d = distAlongInact(rt, i, true);
          e = d == null ? null : S.simT + d / etaSpeed() * 3600e3;
          f = fuelAt(rt, i, false);
        } else { e = etaOf(rt, i, false); f = fuelAt(rt, i, false); }
        const est = S.ac.onGnd || !act;
        G.t(DR(k + 1), 8, e ? fmtZ(e) : '----:--z', dc);
        G.r(DR(k + 1), f != null ? (est ? 'EST' + Math.round(f) : Math.round(f) + 'KG') : '-----KG', dc, true);
      }
    }
    const mode = renderChangeRow(G, u, ri);
    if (!mode) pl(G, 6, pos ? 'LEGS ETA' : 'LEGS', 'c');
    if (mode === 'inact') return;
    if (pos) pr(G, 6, 'LEGS', 'c');
    else if (!act) pr(G, 6, 'SIMUL RTE' + (ri + 1), u.cdu.ctx.simul ? 'g' : 'c');
    else pr(G, 6, 'LEGS POS', 'c');
  },
  right(u, k) { // LEG RNP entry on LEGS POS
    if (u.cdu.page !== 'LEGSPOS') return;
    const ri = u.cdu.ctx.ri, rt0 = viewRoute(u, ri);
    const idx = legsStart(u, ri, rt0) + u.cdu.p * 5 + k - 1;
    const vl = rt0.legs[idx];
    if (!vl || vl.disco) return;
    const s = spTake(u);
    if (s === 'DELETE') { editRoute(u, ri).legs[idx].rnp = null; return spClear(u); }
    if (!/^\d{1,2}(\.\d{1,2})?$/.test(s) || +s < 0.1 || +s > 20) return invalid(u);
    editRoute(u, ri).legs[idx].rnp = +s;
    spClear(u);
  },
  L6(u) {
    const ri = u.cdu.ctx.ri;
    if (changeL6(u, ri)) return;
    goPage(u, u.cdu.page === 'LEGSPOS' ? 'LEGSETA' : 'LEGS', 0, { ri });
  },
  R6(u) {
    const ri = u.cdu.ctx.ri;
    if (changeR6(u, ri)) return;
    if (u.cdu.page === 'LEGSPOS') return goPage(u, 'LEGS', 0, { ri });
    if (ri !== u.data.act) { u.cdu.ctx.simul = !u.cdu.ctx.simul; return; }
    goPage(u, 'LEGSPOS', 0, { ri });
  },
};
[1, 2, 3, 4, 5].forEach(i => { PAGES.LEGSETA['R' + i] = u => PAGES.LEGSETA.right(u, i); });
PAGES.LEGSPOS = PAGES.LEGSETA;

// ================= PROGRESS (4-page + CARP page, A-243..A-269, A-39..A-42) =================
function flightPhase(rt) {
  const alt = S.ac.alt, dest = rt.dest && findAirport(rt.dest), org = rt.origin && findAirport(rt.origin);
  const ddest = dest ? gDist(S.ac, dest) : 999, dorg = org ? gDist(S.ac, org) : 999;
  const app = rt.legs.find((l, i) => i >= rt.act && l.proc === 'APP');
  if (app && alt < 15000 && gDist(S.ac, app) < 7) return 'APPROACH';
  if ((alt < 15000 && ddest < 30) || (alt < 16000 && dorg < 33)) return 'TERMINAL';
  return 'EN-ROUTE';
}
function rnpNow(rt) {
  if (S.rnpMan) return S.rnpMan;
  const ph = flightPhase(rt); return ph === 'APPROACH' ? 0.3 : ph === 'TERMINAL' ? 1.0 : 2.0;
}
function cdiScale(rnp) { return rnp < 1 ? 0.3 : rnp < 2 ? 1.0 : rnp < 4 ? 2.0 : 4.0; }
const eteStr = ms => ms == null ? '-+--:--' : fmtDur(ms / 1000);
function sunTimes(p) { // approximate sunrise/sunset UTC (training)
  const d = new Date(S.simT);
  const N = Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0)) / 86400e3);
  const decl = -23.44 * Math.cos((360 / 365 * (N + 10)) * D2R) * D2R;
  const cosH = (Math.sin(-0.833 * D2R) - Math.sin(p.lat * D2R) * Math.sin(decl)) / (Math.cos(p.lat * D2R) * Math.cos(decl));
  if (cosH < -1 || cosH > 1) return null;
  const H = Math.acos(cosH) * R2D;
  const noon = 12 - p.lon / 15;
  const f = h => { h = ((h % 24) + 24) % 24; return pad(Math.floor(h), 2) + pad(Math.floor((h % 1) * 60), 2) + 'z'; };
  return { rise: f(noon - H / 15), set: f(noon + H / 15) };
}

PAGES.PROG = {
  n: () => 5,
  render(G, u, p) {
    const d = u.data, ri = d.act, rt = viewRoute(u, ri), live = d.routes[ri], nv = live._nav || {}, ac = S.ac;
    const mod = !!u.cdu.mod;
    const titles = ['PROGRESS', 'PROGRESS', 'RTA PROGRESS', 'PROGRESS', 'CARP PROGRESS'];
    if (mod) { G.t(0, 0, 'MOD', 'c', false, true); G.t(0, 4, titles[p], 'c'); }
    else G.t(0, 0, 'ACT ' + titles[p], 'c');
    G.r(0, (p + 1) + '/5', 'c');
    const to = rt.legs[rt.act];
    let nxt = null; for (let k = rt.act + 1; k < rt.legs.length; k++) if (!rt.legs[k].disco) { nxt = k; break; }
    const tStr = i => {
      const e = etaOf(rt, i, true);
      if (!e) return '----:--z';
      return u.cdu.ctx.ete ? eteStr(e - S.simT) : fmtZ(e);
    };
    if (p === 0) {
      lab(G, 1, 'L', ' TO'); lab(G, 1, 'R', 'DTG    ' + (u.cdu.ctx.ete ? 'ETE ' : 'ETA '));
      const sr = live.sarRun;
      if (sr) {
        const cur = sr.pts[sr.i], nx2 = sr.pts[sr.i + 1];
        dat(G, 1, 'L', pad(sr.i + 1, 2), 'w'); G.t(DR(1), 3, 'SAR', 'k', false, true);
        if (cur) { G.t(DR(1), 10, fmtDist(gDist(ac, cur)) + 'NM', 'w', true); G.r(DR(1), ac.gs > 30 ? fmtZ(S.simT + gDist(ac, cur) / ac.gs * 3600e3) : '----:--z'); }
        lab(G, 2, 'L', ' NEXT');
        if (nx2) { dat(G, 2, 'L', pad(sr.i + 2, 2), 'w'); G.t(DR(2), 3, 'SAR', 'w', true); G.t(DR(2), 10, fmtDist(gDist(ac, cur) + gDist(cur, nx2)) + 'NM', 'w', true); }
      } else if (to && !to.disco) {
        dat(G, 1, 'L', (to.cond || to.id) + (to.hold ? ' /H' : to.sar ? ' /s' : ''), 'm');
        G.t(DR(1), 10, fmtDist(distAlong(rt, rt.act)) + 'NM', 'w', true); G.r(DR(1), tStr(rt.act));
        lab(G, 2, 'L', ' NEXT');
        if (nxt != null) { dat(G, 2, 'L', rt.legs[nxt].cond || rt.legs[nxt].id, 'w'); G.t(DR(2), 10, fmtDist(distAlong(rt, nxt)) + 'NM', 'w', true); G.r(DR(2), tStr(nxt)); }
      } else lab(G, 2, 'L', ' NEXT');
      const trueWind = u.cdu.ctx.windRef === 'TRUE';
      lab(G, 3, 'L', ' ' + (trueWind ? 'TRUE' : 'MAG') + ' WIND'); lab(G, 3, 'R', 'TK/GS ');
      const w = S.wind, wd = trueWind ? w.dir : norm360(w.dir - magVar(ac.lat, ac.lon));
      datM(G, 3, 'L', pad(Math.round(wd) % 360 || 360, 3) + (trueWind ? 'T' : '°') + '/' + Math.round(w.spd) + 'KT');
      datM(G, 3, 'R', dispCrs(ac.trk, ac) + '/' + Math.round(ac.gs) + 'KT');
      if (live.sarRun) { const sl = live.legs.find(l => l.uid === live.sarRun.uid); lab(G, 4, 'L', ' MAX SAR GS'); dat(G, 4, 'L', (sl && sl.sar ? sarMaxGs(sl.sar) : '---') + 'KT', 'c'); }
      else lab(G, 4, 'L', ' TKE');
      lab(G, 4, 'R', 'XTK ');
      if (nv.dtk != null) {
        const tke = angDiff(ac.trk, nv.dtk);
        if (!live.sarRun) datM(G, 4, 'L', Math.abs(tke).toFixed(0) + '°' + (tke < 0 ? 'L' : 'R'));
        datM(G, 4, 'R', Math.abs(nv.xtk).toFixed(2) + 'NM' + (nv.xtk < 0 ? 'L' : 'R'));
      } else { if (!live.sarRun) dat(G, 4, 'L', '---°'); dat(G, 4, 'R', '--.--NM'); }
      const rnp = rnpNow(rt);
      lab(G, 5, 'L', ' RNP/ANP'); lab(G, 5, 'R', 'HSI SCALE ');
      datM(G, 5, 'L', rnp.toFixed(2) + '/' + S.anp.toFixed(2) + 'NM', S.rnpMan ? 'c' : 'w');
      dat(G, 5, 'R', (S.hsiScale || cdiScale(rnp)).toFixed(1) + 'NM', S.hsiScale ? 'c' : 'w');
      lab(G, 6, 'L', ' NAV MODE'); dat(G, 6, 'L', navMode(), 'w');
      if (live.holdRun) pr(G, 6, 'EXIT HOLD', 'c');
      else if (to && to.hold) pr(G, 6, 'HOLD AT', 'c');
      else if (rt.legs.some((l, i) => i >= rt.act && l.role === 'FAF')) pr(G, 6, 'VTF', 'c');
      else if (rt.legs.some(l => l.role === 'MAP') && rt.act >= rt.legs.findIndex(l => l.role === 'MAP')) pr(G, 6, 'MISSED APPR', 'c');
    } else if (p === 1) {
      lab(G, 1, 'L', ' FROM'); lab(G, 1, 'R', 'ALT    ATA ');
      const fr = rt.from; dat(G, 1, 'L', fr ? fr.id : '-----');
      G.t(DR(1), 9, Math.round(ac.alt) + '', 'w', true); G.r(DR(1), live.ata ? fmtZ(live.ata) : '----:--z');
      lab(G, 2, 'L', ' TO'); lab(G, 2, 'R', 'DTG    ETE ');
      if (to && !to.disco) { dat(G, 2, 'L', to.cond || to.id, 'm'); G.t(DR(2), 9, fmtDist(distAlong(rt, rt.act)), 'w', true); const e = etaOf(rt, rt.act, true); G.r(DR(2), e ? eteStr(e - S.simT) : '-+--:--'); }
      lab(G, 3, 'L', ' NEXT');
      if (nxt != null) { dat(G, 3, 'L', rt.legs[nxt].cond || rt.legs[nxt].id); G.t(DR(3), 9, fmtDist(distAlong(rt, nxt)), 'w', true); const e = etaOf(rt, nxt, true); G.r(DR(3), e ? eteStr(e - S.simT) : '-+--:--'); }
      lab(G, 4, 'L', ' DEST');
      const di = rt.legs.length - 1;
      if (di >= rt.act && rt.legs[di] && !rt.legs[di].disco) { dat(G, 4, 'L', rt.legs[di].id); G.t(DR(4), 9, fmtDist(distAlong(rt, di)), 'w', true); const e = etaOf(rt, di, true); G.r(DR(4), e ? eteStr(e - S.simT) : '-+--:--'); }
      lab(G, 5, 'L', ' QNH SET'); dat(G, 5, 'L', (S.qnh || 1013) + 'HPA');
      lab(G, 5, 'R', 'ALT REF '); dat(G, 5, 'R', S.gpsFail ? 'GPS' : 'CORR');
    } else if (p === 2) {
      const r = rt.rta || {};
      lab(G, 1, 'L', ' RTA WPT'); dat(G, 1, 'L', r.id || '-----', r.id ? 'c' : 'w');
      let i = r.id ? rt.legs.findIndex((l, k) => k >= rt.act && l.id === r.id) : -1;
      const dis = i >= 0 ? distAlong(rt, i) : null;
      lab(G, 1, 'R', 'RTA ');
      lab(G, 2, 'L', ' RTA TAS'); lab(G, 2, 'R', 'DIS ');
      dat(G, 2, 'R', dis != null ? fmtDist(dis) + 'NM' : '---NM');
      const wdir = r.windDir != null ? r.windDir : Math.round(S.ac.onGnd && S.plan.wind ? S.plan.wind.dir : S.wind.dir);
      const wspd = r.windSpd != null ? r.windSpd : Math.round(S.ac.onGnd && S.plan.wind ? S.plan.wind.spd : S.wind.spd);
      const crs = i >= 0 ? gBrg(ac, rt.legs[i]) : ac.trk;
      const wcomp = wspd * Math.cos((wdir + 180 - crs) * D2R);
      const defTas = Math.round(S.ac.onGnd ? (S.plan.tas || 480) : ac.tas);
      if (dis != null && r.t) {
        const sec = (r.t - S.simT) / 1000;
        const gs = sec > 0 ? dis / (sec / 3600) : null;
        dat(G, 1, 'R', fmtZ(r.t).replace('z', ''), 'c');
        dat(G, 2, 'L', gs ? Math.round(gs - wcomp) + 'KT' : 'UNABLE', 'w');
      } else if (dis != null) {
        const tas = r.tas || defTas, gs = tas + wcomp;
        dat(G, 1, 'R', gs > 0 ? fmtZ(S.simT + dis / gs * 3600e3).replace('z', '') : '----:--');
        dat(G, 2, 'L', tas + 'KT', r.tas ? 'c' : 'w');
      } else { dat(G, 1, 'R', '----:--'); dat(G, 2, 'L', defTas + 'KT'); }
      lab(G, 3, 'L', ' RTA WIND');
      dat(G, 3, 'L', pad(wdir % 360 || 360, 3) + 'T/' + wspd + 'KT', r.windDir != null ? 'c' : 'w');
    } else if (p === 3) {
      const rel = (S.wind.dir - ac.trk) * D2R;
      const hw = S.wind.spd * Math.cos(rel), xw = S.wind.spd * Math.sin(rel);
      lab(G, 1, 'L', ' HEADWIND'); dat(G, 1, 'L', (hw >= 0 ? 'H' : 'T') + Math.abs(Math.round(hw)) + 'KT');
      lab(G, 1, 'R', 'CROSSWIND '); dat(G, 1, 'R', (xw >= 0 ? 'R' : 'L') + Math.abs(Math.round(xw)) + 'KT');
      lab(G, 2, 'L', ' HDG'); dat(G, 2, 'L', dispCrs(ac.hdg, ac));
      lab(G, 2, 'R', 'DA '); const da = angDiff(ac.trk, ac.hdg); dat(G, 2, 'R', Math.abs(da).toFixed(0) + '°' + (da < 0 ? 'L' : 'R'));
      lab(G, 3, 'L', ' MAGVAR'); const mv = magVar(ac.lat, ac.lon); dat(G, 3, 'L', (mv >= 0 ? 'E' : 'W') + Math.abs(mv).toFixed(1) + '°');
      lab(G, 3, 'R', 'TAS '); dat(G, 3, 'R', Math.round(ac.tas) + 'KT');
      lab(G, 4, 'L', ' ALT'); dat(G, 4, 'L', Math.round(ac.alt) + 'FT ' + (S.gpsFail ? 'GPS' : 'CORR'));
      lab(G, 4, 'R', 'METRIC ALT '); dat(G, 4, 'R', Math.round(ac.alt * 0.3048) + 'M');
      lab(G, 5, 'L', ' QNH SET'); dat(G, 5, 'L', (S.qnh || 1013) + 'HPA');
      lab(G, 5, 'R', 'QNH REF '); dat(G, 5, 'R', '1013HPA');
      const sun = sunTimes(ac);
      lab(G, 6, 'L', ' SUNRISE'); dat(G, 6, 'L', sun ? sun.rise : '----z');
      lab(G, 6, 'R', 'SUNSET '); dat(G, 6, 'R', sun ? sun.set : '----z');
    } else { // CARP PROGRESS 5/5
      const leg = carpLegOf(live), k = leg && leg.carpPlan;
      const crpI = leg ? live.legs.indexOf(leg) : -1;
      const xteL = live.legs.find(l => l.proc === 'CARP' && l.role === 'XTE');
      const escL = live.legs.find(l => l.proc === 'CARP' && l.role === 'ESC');
      const sdL = live.legs.find(l => l.proc === 'CARP' && l.role === 'SD');
      const tgt = !leg ? null : live.act > crpI + 1 ? escL : live.act === crpI + 1 ? xteL : leg;
      const atk = tgt ? distAlong(live, live.legs.indexOf(tgt)) : null;
      const ete = atk != null && ac.gs > 30 ? atk / ac.gs * 3600 : null;
      let status = '';
      if (leg && !ac.onGnd) {
        const to = live.legs[live.act];
        if (to && to.proc === 'CARP' && (to.role === 'XTE')) status = 'DROP ZONE';
        else if (to && to.proc === 'CARP' && to.role === 'ESC') status = 'ESCAPE';
        else if (ete != null && live.act <= crpI && ete < 5) status = 'AT CARP';
        else if (ete != null && live.act <= crpI && ete < 60) status = 'NEAR CARP';
        else if ((to && to.proc === 'CARP') || (ete != null && ete < 1200)) status = 'ACTIVE';
      }
      lab(G, 1, 'L', ' CARP POS'); dat(G, 1, 'L', leg ? posStr(leg) : '-----', 'w', true);
      lab(G, 1, 'R', 'STATUS '); dat(G, 1, 'R', status, status ? 'k' : 'w');
      lab(G, 2, 'L', ' ATK DISTANCE');
      dat(G, 2, 'L', atk == null ? '---NM' : atk > 99.9 ? '***NM' : atk.toFixed(1) + 'NM');
      lab(G, 2, 'R', 'XTK ');
      const xtkFt = leg && xteL ? Math.abs(gXtk(leg, xteL, ac)) * 6076 : null;
      dat(G, 2, 'R', xtkFt == null ? '----FT' : xtkFt > 9999 ? '****FT' : Math.round(xtkFt) + 'FT');
      lab(G, 3, 'L', ' ' + (tgt && tgt.role === 'XTE' ? 'XTE' : tgt && tgt.role === 'ESC' ? 'ESC' : 'CARP') + ' ETE');
      dat(G, 3, 'L', ete == null ? '---SEC' : Math.round(ete) + 'SEC');
      lab(G, 3, 'R', 'ETA '); dat(G, 3, 'R', ete == null ? '----:--' : fmtZ(S.simT + ete * 1000).replace('z', ''));
      lab(G, 4, 'L', ' CURRENT TAS'); dat(G, 4, 'L', Math.round(ac.tas) + 'KT');
      const showTgt = leg && sdL && (live.act > live.legs.indexOf(sdL) || (ete != null && ete < 60));
      lab(G, 4, 'R', 'TARGET TAS '); dat(G, 4, 'R', showTgt && k.ias ? k.ias + 'KT' : '---KT');
      lab(G, 5, 'L', ' CURRENT ALT'); dat(G, 5, 'L', Math.round(ac.alt) + 'FT');
      lab(G, 5, 'R', 'TARGET ALT '); dat(G, 5, 'R', showTgt && k.hat != null ? (k.hat + (k.piElev || 0)) + 'FT' : '-----FT');
      if (leg) pl(G, 6, 'CARP PLAN', 'c');
      if (status) pr(G, 6, 'CARP MARK', 'c');
    }
    if (mod) G.t(DR(6), 0, AL + (u.cdu.restore ? 'RESTORE' : 'ERASE'), 'k'); // ERASE 6L on every MOD page
  },
  rtaEdit(u, fn) {
    const rt = editRoute(u, u.data.act);
    rt.rta = rt.rta || {};
    fn(rt.rta);
  },
  L1(u) {
    if (u.cdu.p !== 2) return;
    const s = spTake(u);
    if (s === 'DELETE') { this.rtaEdit(u, r => { r.id = null; r.t = null; }); return spClear(u); }
    const rt = viewRoute(u, u.data.act);
    if (!rt.legs.some((l, k) => k >= rt.act && l.id === s)) return invalid(u);
    this.rtaEdit(u, r => r.id = s);
    spClear(u);
  },
  R1(u) {
    if (u.cdu.p === 0) { u.cdu.ctx.ete = !u.cdu.ctx.ete; return; } // ETA/ETE toggle on the ETA field
    if (u.cdu.p !== 2) return;
    const s = spTake(u).replace(/Z$/, '');
    if (s === 'DELETE') { this.rtaEdit(u, r => r.t = null); return spClear(u); }
    const m = /^(\d{2})(\d{2})(?::?(\d{2})|\.(\d))?$/.exec(s);
    if (!m || +m[1] > 23 || +m[2] > 59) return invalid(u);
    const n = new Date(S.simT);
    let t = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), +m[1], +m[2], m[3] ? +m[3] : (+m[4] || 0) * 6);
    if (t < S.simT) t += 86400e3;
    this.rtaEdit(u, r => { r.t = t; r.tas = null; });
    spClear(u);
  },
  L2(u) {
    if (u.cdu.p !== 2) return;
    const s = spTake(u);
    if (s === 'DELETE') { this.rtaEdit(u, r => r.tas = null); return spClear(u); }
    if (!/^\d{2,3}$/.test(s)) return invalid(u);
    this.rtaEdit(u, r => { r.tas = +s; r.t = null; });
    spClear(u);
  },
  L3(u) {
    if (u.cdu.p === 0) {
      const s = spTake(u);
      if (s && S.gpsFail) { // wind entry when frozen
        const m = /^(\d{1,3})T?\/(\d{1,3})$/.exec(s);
        if (!m || +m[1] > 360) return invalid(u);
        S.wind = { dir: +m[1] % 360, spd: +m[2] };
        return spClear(u);
      }
      u.cdu.ctx.windRef = u.cdu.ctx.windRef === 'TRUE' ? 'MAG' : 'TRUE'; // TRUE/MAG WIND toggle
      return;
    }
    if (u.cdu.p !== 2) return;
    const s = spTake(u);
    if (s === 'DELETE') { this.rtaEdit(u, r => { r.windDir = null; r.windSpd = null; }); return spClear(u); }
    const m = /^(\d{1,3})T?\/(\d{1,3})(?:KT)?$/.exec(s);
    if (!m || +m[1] > 360) return invalid(u);
    this.rtaEdit(u, r => { r.windDir = +m[1] % 360; r.windSpd = +m[2]; });
    spClear(u);
  },
  R3(u) { // TK/GS entry in DR
    if (u.cdu.p !== 0 || !S.gpsFail) return;
    const m = /^(\d{1,3})\/(\d{1,3})$/.exec(spTake(u));
    if (!m || +m[1] > 360) return invalid(u);
    S.ac.trk = toTrue(+m[1] % 360, S.ac); S.ac.gs = +m[2];
    spClear(u);
  },
  L5(u) {
    if (u.cdu.p === 1 || u.cdu.p === 3) { // QNH SET entry
      const s = spTake(u);
      if (s === 'DELETE') { S.qnh = 1013; return spClear(u); }
      if (!/^\d{3,4}$/.test(s) || +s < 900 || +s > 1100) return invalid(u);
      S.qnh = +s;
      return spClear(u);
    }
    if (u.cdu.p !== 0) return;
    const s = spTake(u);
    if (s === 'DELETE') { S.rnpMan = null; return spClear(u); }
    if (!/^\d{1,2}(\.\d{1,2})?$/.test(s) || +s < 0.3 || +s > 20) return invalid(u); // MIN RNP 0.30 to 20.00
    S.rnpMan = +s; spClear(u);
  },
  R5(u) { // HSI SCALE entry: 1 or 2 NM enroute
    if (u.cdu.p !== 0) return;
    const s = spTake(u), rt = viewRoute(u, u.data.act);
    if (s === 'DELETE') { S.hsiScale = null; return spClear(u); }
    if (flightPhase(rt) !== 'EN-ROUTE' || !/^[12](\.0)?$/.test(s)) return invalid(u);
    S.hsiScale = +s; spClear(u);
  },
  L6(u) {
    if (u.cdu.mod) return erase(u);
    if (u.cdu.p === 0) return goPage(u, 'POSINIT', 1); // NAV MODE -> POS REF 2/X
    if (u.cdu.p === 4) { const l = carpLegOf(u.data.routes[u.data.act]); if (l) return goPage(u, 'CARP', 0, { ri: u.data.act, uid: l.uid }); return; }
  },
  R6(u) {
    const d = u.data, rt = viewRoute(u, d.act), live = d.routes[d.act];
    if (u.cdu.p === 4) { // CARP MARK: temporary position update from IP (11-128..11-132, approx)
      const leg = carpLegOf(live);
      if (!leg || !leg.carpPlan.ip) return;
      const rt2 = editRoute(u, d.act), l2 = rt2.legs.find(l => l.uid === leg.uid), k = l2.carpPlan;
      const dLat = S.ac.lat - k.ip.lat, dLon = S.ac.lon - k.ip.lon;
      [k.ip, k.pi, k.te].forEach(pt => { if (pt) { pt.lat += dLat; pt.lon += dLon; } });
      buildCarp(rt2, l2);
      return;
    }
    if (u.cdu.p !== 0) return;
    if (live.holdRun) return goPage(u, 'HOLD', 0, { ri: d.act, uid: live.holdRun.uid });
    const to = rt.legs[rt.act];
    if (to && to.hold) return goPage(u, 'HOLD', 0, { ri: d.act, uid: to.uid });
    const faf = rt.legs.findIndex((l, i) => i >= rt.act && l.role === 'FAF');
    if (faf >= 0 && !S.ac.onGnd) { const m = editRoute(u, d.act); directTo(u, m, faf); goPage(u, 'LEGS', 0, { ri: d.act }); }
  },
};
