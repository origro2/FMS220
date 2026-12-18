// RTE, LEGS, DEP/ARR and PROG pages
function openRte(u) { goPage(u, 'RTE', 0, { ri: u.data.act }); }
function openLegs(u) { goPage(u, 'LEGS', 0, { ri: u.data.act }); }
const rteLabel = (u, ri) => (ri === u.data.act ? 'ACT ' : '') + 'RTE ' + (ri + 1);
const rteClr = (u, ri) => ri === u.data.act ? 'c' : 'b';

function renumber(rt) { rt.legs.forEach(l => { l.uid = uid(); }); }

// ---------- leg functions (shortcuts) ----------
function applyLegFn(u, ri, rt, idx, f) {
  const leg = rt.legs[idx];
  if (!leg || leg.disco) return invalid(u);
  switch (f) {
    case 'D/': rt.legs.splice(idx, 0, mkDisco()); cleanDisco(rt); break;
    case 'O/': leg.ovf = true; break;
    case 'T/': leg.tac = true; break;
    case 'H/': if (!leg.hold) leg.hold = defHold(rt, idx); spClear(u); goPage(u, 'HOLD', 0, { ri, uid: leg.uid }); return;
    case 'S/': if (!leg.sar) leg.sar = defSar(); spClear(u); goPage(u, 'SAR', 0, { ri, uid: leg.uid }); return;
    case '/': leg.ovf = false; leg.tac = false; leg.hold = null; leg.sar = null; if (leg.proc === 'APP') leg.proc = null; break;
  }
  spClear(u);
}

// ================= RTE =================
function rteEntries(rt) { return rt.legs.filter((l, i) => !l.disco && !l.dtoPt && !(i === 0 && isAirport(l) && l.id === rt.origin)); }
PAGES.RTE = {
  n(u) { const rt = viewRoute(u, u.cdu.ctx.ri); return 1 + Math.max(1, Math.ceil((rteEntries(rt).length + 1) / 5)); },
  render(G, u, p) {
    const c = u.cdu, d = u.data, ri = c.ctx.ri, rt = viewRoute(u, ri), act = ri === d.act;
    G.modTitle = act;
    let t = rteLabel(u, ri);
    if (c.pendAct === ri) { G.t(0, 0, 'MOD', 'w', false, true); G.t(0, 5, 'RTE ' + (ri + 1), 'c'); }
    else title(G, u, t, '', rteClr(u, ri));
    G.r(0, (p + 1) + '/' + this.n(u), 'w', true);
    const ac = act ? 'w' : 'b';
    if (p === 0) {
      lab(G, 1, 'L', ' ORIGIN'); dat(G, 1, 'L', rt.origin || '□□□□', ac);
      lab(G, 1, 'R', 'DEST '); dat(G, 1, 'R', rt.dest || '□□□□', ac);
      lab(G, 2, 'L', ' RUNWAY'); dat(G, 2, 'L', rt.runway || '-----', ac);
      lab(G, 2, 'R', 'FLT NO '); dat(G, 2, 'R', rt.flt || '--------', ac);
      lab(G, 3, 'L', ' DMAP APPEND'); dat(G, 3, 'L', AR + (rt.dmap ? 'ON' : 'OFF'), 'c');
      lab(G, 3, 'R', 'ROUTE '); dat(G, 3, 'R', rt.name ? rt.name + (rt.inv ? ' INV' : '') : '----------', ac);
      pr(G, 4, 'CO ROUTES'); pr(G, 5, 'USER ROUTES');
      if (!act && rt.mission) { lab(G, 4, 'L', ' MISSION RTE', 'm'); pl(G, 4, 'CONFIRM', 'm'); }
      if (act) pl(G, 5, 'BACKTRACK'); else pl(G, 5, 'RTE COPY');
      pl(G, 6, 'RTE ' + (2 - ri), 'c');
      if (act) { lab(G, 6, 'R', 'OFFSET '); const o = rt.offset; dat(G, 6, 'R', (o < 0 ? 'L' : 'R') + Math.abs(o).toFixed(1) + 'NM', o ? 'm' : 'w'); }
      else pr(G, 6, 'ACTIVATE');
    } else {
      const E = rteEntries(rt);
      lab(G, 1, 'L', ' VIA'); lab(G, 1, 'R', 'TO ');
      for (let k = 0; k < 5; k++) {
        const j = (p - 1) * 5 + k;
        if (j < E.length) { dat(G, k + 1, 'L', E[j].via || 'DIRECT', ac); dat(G, k + 1, 'R', E[j].id, ac); }
        else if (j === E.length) { dat(G, k + 1, 'L', c.ctx.via || '-----', c.ctx.via ? 'w' : ac); dat(G, k + 1, 'R', '□□□□□', ac); break; }
      }
      pl(G, 6, 'RTE ' + (2 - ri), 'c');
      if (!act) pr(G, 6, 'ACTIVATE');
    }
  },
  pg2(u, k, side) {
    const c = u.cdu, ri = c.ctx.ri, rt0 = viewRoute(u, ri), E = rteEntries(rt0);
    const j = (c.p - 1) * 5 + k - 1, s = spTake(u);
    if (j !== E.length) { if (!s && E[j]) { c.sp = E[j].id; } return; }
    if (side === 'L') {
      if (!NAVDB.airways[s]) return msg(u, 'NOT IN DATA BASE');
      c.ctx.via = s; return spClear(u);
    }
    if (!s) return;
    const rt = editRoute(u, ri);
    const insertAt = () => { const L = rt.legs; return (L.length && isAirport(L[L.length - 1]) && L[L.length - 1].id === rt.dest) ? L.length - 1 : L.length; };
    if (c.ctx.via) {
      const aw = NAVDB.airways[c.ctx.via]; const last = rteEntries(rt).slice(-1)[0] || rt.legs[0];
      const from = last ? last.id : null; const i1 = aw.indexOf(from), i2 = aw.indexOf(s);
      if (i1 < 0 || i2 < 0 || i1 === i2) return msg(u, 'NOT ON AIRWAY');
      const seg = i1 < i2 ? aw.slice(i1 + 1, i2 + 1) : aw.slice(i2, i1).reverse();
      const at = insertAt();
      const legs = seg.map(id => { const l = mkLeg(findPts(u, id)[0]); l.via = c.ctx.via; return l; });
      rt.legs.splice(at, 0, ...legs); c.ctx.via = null; if (rt.act < 0) initAct(rt); return spClear(u);
    }
    resolvePt(u, s, p => { const r2 = editRoute(u, ri); r2.legs.splice(insertAt(), 0, mkLeg(p)); if (r2.act < 0) initAct(r2); spClear(u); });
  },
  L1(u) {
    if (u.cdu.p) return this.pg2(u, 1, 'L');
    const s = spTake(u), ri = u.cdu.ctx.ri;
    if (!s) return;
    const rt = editRoute(u, ri);
    if (s === 'DELETE') { if (rt.legs[0] && rt.legs[0].id === rt.origin) rt.legs.shift(); rt.origin = ''; return spClear(u); }
    const a = findAirport(s); if (!a) return msg(u, 'NOT IN DATA BASE');
    if (rt.legs[0] && isAirport(rt.legs[0]) && rt.legs[0].id === rt.origin) rt.legs.shift();
    rt.legs.unshift(mkLeg(a)); rt.origin = s; initAct(rt); spClear(u);
  },
  R1(u) {
    if (u.cdu.p) return this.pg2(u, 1, 'R');
    const s = spTake(u), ri = u.cdu.ctx.ri; if (!s) return;
    const rt = editRoute(u, ri), L = rt.legs;
    if (s === 'DELETE') { if (L.length && L[L.length - 1].id === rt.dest) L.pop(); rt.dest = ''; return spClear(u); }
    const a = findAirport(s); if (!a) return msg(u, 'NOT IN DATA BASE');
    if (L.length > 1 && isAirport(L[L.length - 1]) && L[L.length - 1].id === rt.dest) L.pop();
    L.push(mkLeg(a)); rt.dest = s; if (rt.act < 0) initAct(rt); spClear(u);
  },
  L2(u) { if (u.cdu.p) return this.pg2(u, 2, 'L'); const s = spTake(u); if (!s) return; const rt = editRoute(u, u.cdu.ctx.ri); rt.runway = s === 'DELETE' ? '' : s.substr(0, 5); spClear(u); },
  R2(u) { if (u.cdu.p) return this.pg2(u, 2, 'R'); const s = spTake(u); if (!s) return; const rt = editRoute(u, u.cdu.ctx.ri); rt.flt = s === 'DELETE' ? '' : s.substr(0, 8); spClear(u); },
  L3(u) { if (u.cdu.p) return this.pg2(u, 3, 'L'); const rt = viewRoute(u, u.cdu.ctx.ri); rt.dmap = !rt.dmap; },
  R3(u) {
    if (u.cdu.p) return this.pg2(u, 3, 'R');
    const s = spTake(u); if (!s || s === 'DELETE') return;
    const r = u.custom.routes.find(x => x.name === s) || u.data.user.routes.find(x => x.name === s);
    if (!r) return msg(u, 'NOT IN DATA BASE');
    loadRouteInto(u, editRoute(u, u.cdu.ctx.ri), r, false); spClear(u);
  },
  L4(u) {
    if (u.cdu.p) return this.pg2(u, 4, 'L');
    const ri = u.cdu.ctx.ri, rt = u.data.routes[ri];
    if (ri !== u.data.act && rt.mission) { rt.mission = false; u.cdu.msgs = u.cdu.msgs.filter(m => m !== 'ATOS TRANSFER COMPLETE'); }
  },
  R4(u) { if (u.cdu.p) return this.pg2(u, 4, 'R'); goPage(u, 'RLIST', 0, { ri: u.cdu.ctx.ri, src: 'CO', load: 'DIRECT' }); },
  L5(u) {
    if (u.cdu.p) return this.pg2(u, 5, 'L');
    const d = u.data, ri = u.cdu.ctx.ri;
    if (ri !== d.act) {
      const src = clone(viewRoute(u, d.act)); renumber(src); src.holdRun = src.sarRun = src.sarResume = null; src.offset = 0;
      d.routes[ri] = src; msg(u, 'RTE COPY COMPLETE'); return;
    }
    if (!needAir(u)) return;
    const rt = editRoute(u, ri);
    const passed = rt.legs.slice(0, Math.max(rt.act, 0)).filter(l => !l.disco && !l.proc);
    if (!passed.length) return msg(u, 'NO WPTS TO BACKTRACK');
    const tmp = mkLeg({ id: tempName(u, 'TMP'), lat: S.ac.lat, lon: S.ac.lon, db: 'TEMP', kind: 'WPT', temp: true }); tmp.dtoPt = true;
    const back = passed.reverse().map(l => { const n = mkLeg(l); n.alt = null; return n; });
    rt.legs = [tmp].concat(back); rt.act = 1; rt.dto = tmp.uid; rt.offset = 0;
    rt.origin = ''; rt.dest = isAirport(back[back.length - 1]) ? back[back.length - 1].id : '';
    openLegs(u);
  },
  R5(u) { if (u.cdu.p) return this.pg2(u, 5, 'R'); goPage(u, 'RLIST', 0, { ri: u.cdu.ctx.ri, src: 'USER', load: 'DIRECT' }); },
  L6(u) { const ri = 1 - u.cdu.ctx.ri; goPage(u, 'RTE', 0, { ri }); },
  R6(u) {
    const d = u.data, ri = u.cdu.ctx.ri;
    if (ri !== d.act) { if (!d.routes[ri].legs.length) return msg(u, 'ROUTE EMPTY'); u.cdu.mod = null; u.cdu.pendAct = ri; return; }
    if (u.cdu.p) return;
    const s = spTake(u); if (!s) return;
    const live = d.routes[d.act];
    if (s === 'DELETE' || /^[LR]?0(\.0)?$/.test(s)) { live.offset = 0; if (u.cdu.mod) u.cdu.mod.offset = 0; return spClear(u); }
    const m = /^([LR])(\d{1,2}(?:\.\d)?)$/.exec(s);
    if (!m || +m[2] > 99.9) return invalid(u);
    if (!needAir(u)) return;
    const to = live.legs[live.act], lastIdx = live.legs.length - 1;
    if (!to || to.disco || to.ovf || to.hold || live.holdRun || live.sarRun || live.act >= lastIdx) return msg(u, 'OFFSET NOT AVAILABLE');
    live.offset = (m[1] === 'L' ? -1 : 1) * +m[2]; if (u.cdu.mod) u.cdu.mod.offset = live.offset; spClear(u);
  },
};

// ================= CO / USER ROUTES list =================
PAGES.RLIST = {
  list(u) {
    const c = u.cdu.ctx, rt = viewRoute(u, c.ri);
    const all = c.src === 'CO' ? u.custom.routes : u.data.user.routes;
    if (rt.origin && rt.dest) return all.filter(r => (r.pts[0] === rt.origin && r.pts[r.pts.length - 1] === rt.dest) || (r.pts[0] === rt.dest && r.pts[r.pts.length - 1] === rt.origin));
    return all;
  },
  n(u) { return Math.max(1, Math.ceil(this.list(u).length / 8)); },
  render(G, u, p) {
    const c = u.cdu.ctx, L = this.list(u);
    G.m(0, 'SELECT ' + c.src + ' ROUTE', 'c'); G.r(0, (p + 1) + '/' + this.n(u), 'w', true);
    for (let k = 0; k < 4; k++) {
      const a = L[p * 8 + k * 2], b = L[p * 8 + k * 2 + 1];
      if (a) dat(G, k + 1, 'L', a.name, 'w'); if (b) dat(G, k + 1, 'R', b.name, 'w');
    }
    if (!L.length) G.m(4, c.src === 'USER' ? 'NO USER ROUTES' : 'NO MATCHING ROUTES', 'w');
    lab(G, 5, 'L', ' LOAD'); dat(G, 5, 'L', AR + c.load, 'c');
    if (c.src === 'USER') { lab(G, 5, 'R', 'SAVE ROUTE '); dat(G, 5, 'R', '----------'); pr(G, 6, c.delAll ? 'CONFIRM DEL' : 'DELETE ALL'); }
    pl(G, 6, 'ROUTE', 'c');
  },
  pick(u, k) {
    const r = this.list(u)[u.cdu.p * 8 + k]; if (!r) return;
    const c = u.cdu.ctx;
    loadRouteInto(u, editRoute(u, c.ri), r, c.load === 'INVERSE');
    goPage(u, 'RTE', 0, { ri: c.ri });
  },
  L5: u => { const c = u.cdu.ctx; c.load = c.load === 'DIRECT' ? 'INVERSE' : 'DIRECT'; },
  R5(u) {
    const c = u.cdu.ctx; if (c.src !== 'USER') return;
    const s = spTake(u); if (!/^[A-Z0-9]{1,10}$/.test(s)) return invalid(u);
    const rt = viewRoute(u, c.ri), R = u.data.user.routes;
    const st = routeToStore(rt, s);
    if (!st.pts.length) return msg(u, 'ROUTE EMPTY');
    if (st.pts.length > 199) return msg(u, 'ROUTE FULL');
    const i = R.findIndex(r => r.name === s);
    if (i >= 0) R[i] = st; else { if (R.length >= 20) return msg(u, 'USER ROUTES FULL'); R.push(st); }
    if (!rt.name) rt.name = s;
    spClear(u); msg(u, 'ROUTE SAVED');
  },
  R6(u) {
    const c = u.cdu.ctx; if (c.src !== 'USER') return;
    if (!c.delAll) { c.delAll = true; return; }
    u.data.user.routes = []; c.delAll = false; msg(u, 'USER ROUTES DELETED');
  },
  L6: u => goPage(u, 'RTE', 0, { ri: u.cdu.ctx.ri }),
};
[1, 2, 3, 4].forEach(i => { PAGES.RLIST['L' + i] = u => PAGES.RLIST.pick(u, (i - 1) * 2); PAGES.RLIST['R' + i] = u => PAGES.RLIST.pick(u, (i - 1) * 2 + 1); });

// ================= DEP/ARR =================
PAGES.DEPARR = {
  render(G, u) {
    const d = u.data;
    G.m(0, 'DEP/ARR INDEX', 'c'); G.r(0, '1/1', 'w', true);
    [d.act, 1 - d.act].forEach((ri, k) => {
      const rt = viewRoute(u, ri), r0 = k * 2 + 1;
      G.m(LR(r0), rteLabel(u, ri), rteClr(u, ri), true);
      if (rt.origin) { pl(G, r0, 'DEP'); G.m(DR(r0), rt.origin, 'w'); pr(G, r0, 'ARR'); }
      if (rt.dest) { G.m(DR(r0 + 1), rt.dest, 'w'); pr(G, r0 + 1, 'ARR'); }
    });
    if (!viewRoute(u, d.act).origin && !viewRoute(u, d.act).dest) G.m(11, 'ENTER ORIGIN/DEST ON RTE', 'w', true);
  },
  go(u, k, side) {
    const d = u.data, ri = k < 2 ? d.act : 1 - d.act, rt = viewRoute(u, ri), first = k % 2 === 0;
    const apt = first ? rt.origin : rt.dest; if (!apt) return;
    if (side === 'L' && !first) return;
    const kind = side === 'L' ? 'sid' : 'star';
    goPage(u, 'PROC', 0, { ri, apt, kind });
  },
  L1: u => PAGES.DEPARR.go(u, 0, 'L'), R1: u => PAGES.DEPARR.go(u, 0, 'R'), R2: u => PAGES.DEPARR.go(u, 1, 'R'),
  L3: u => PAGES.DEPARR.go(u, 2, 'L'), R3: u => PAGES.DEPARR.go(u, 2, 'R'), R4: u => PAGES.DEPARR.go(u, 3, 'R'),
};
PAGES.PROC = {
  list(u) { const c = u.cdu.ctx; const P = NAVDB.procs[c.apt]; return P && P[c.kind] ? Object.keys(P[c.kind]) : []; },
  render(G, u) {
    const c = u.cdu.ctx, L = this.list(u), rt = viewRoute(u, c.ri);
    G.modTitle = c.ri === u.data.act;
    title(G, u, c.apt + (c.kind === 'sid' ? ' DEPARTURES' : ' ARRIVALS'), '1/1');
    lab(G, 1, 'L', c.kind === 'sid' ? ' SIDS' : ' STARS');
    if (!L.length) G.m(4, 'NONE IN DATA BASE', 'w');
    const tag = c.kind === 'sid' ? 'SID' : 'STAR';
    L.slice(0, 5).forEach((n, i) => {
      const on = rt.legs.some(l => l.proc === tag && l.procApt === c.apt && l.procName === n);
      dat(G, i + 1, 'L', n, on ? 'g' : 'w'); if (on) G.r(DR(i + 1), '<ACT>', 'g'); else G.r(DR(i + 1), '<SEL>', 'w', true);
      const P = NAVDB.procs[c.apt][c.kind][n]; if (i) G.t(LR(i + 1), 1, P.map(x => x[0]).join(' '), 'g', true);
    });
    pl(G, 6, 'INDEX', 'c'); pr(G, 6, 'ROUTE', 'c');
  },
  L6: u => goPage(u, 'DEPARR'), R6: u => goPage(u, 'RTE', 0, { ri: u.cdu.ctx.ri }),
};
[1, 2, 3, 4, 5].forEach(i => {
  PAGES.PROC['L' + i] = PAGES.PROC['R' + i] = u => {
    const n = PAGES.PROC.list(u)[i - 1]; if (!n) return;
    const c = u.cdu.ctx; insertProc(u, editRoute(u, c.ri), c.kind, c.apt, n);
  };
});

// ================= LEGS =================
function legsStart(rt) { return Math.max(rt.act, 0); }
PAGES.LEGS = {
  n(u) { const rt = viewRoute(u, u.cdu.ctx.ri); return Math.max(1, Math.ceil((rt.legs.length - legsStart(rt) + 1) / 5)); },
  render(G, u, p) {
    const c = u.cdu, d = u.data, ri = c.ctx.ri, rt = viewRoute(u, ri), act = ri === d.act;
    G.modTitle = act;
    title(G, u, rteLabel(u, ri) + ' LEGS', (p + 1) + '/' + this.n(u), rteClr(u, ri));
    const L = rt.legs, st = legsStart(rt);
    let override = false;
    for (let k = 0; k < 5; k++) {
      const i = st + p * 5 + k, l = L[i], n = k + 1;
      if (i > L.length) break;
      if (i === L.length) {
        if (!L.length) { dat(G, n, 'L', '□□□□□', act ? 'w' : 'b'); break; }
        G.m(LR(n), '-----END OF ROUTE-----', 'w', true); break;
      }
      if (l.disco) {
        G.t(LR(n), 0, ' THEN', 'w', true); dat(G, n, 'L', '□□□□□', 'w'); override = true; continue;
      }
      if (override) { G.t(LR(n), 0, '-- ROUTE DISCONTINUITY -', 'w', true); override = false; }
      else {
        const lc = legCourse(rt, i);
        if (lc) {
          const cs = (l.intc != null && i === rt.act) ? dispCrs(l.intc, l) + ' INTC' : dispCrs(lc.crs, l) + ' CRS';
          G.t(LR(n), 1, cs, 'w', true);
          G.r(LR(n), fmtDist(lc.d) + 'NM', 'w');
        } else if (i === 0) G.t(LR(n), 1, isAirport(l) ? 'ORIGIN' : '', 'g', true);
      }
      let nm = l.id, clr = act ? 'g' : 'b', inv = false;
      if (act && i === rt.act) { clr = rt.turning && !c.mod ? 'w' : 'm'; inv = true; }
      dat(G, n, 'L', nm, clr, false, inv);
      let x = nm.length + 1, tag = '';
      if (l.ovf) tag += ' /O'; if (l.tac) tag += ' /T'; if (l.hold) tag += ' HOLD'; if (l.sar) tag += ' SAR'; if (l.proc) tag += ' ' + l.proc;
      if (tag) G.t(DR(n), x, tag.trim(), 'w', true);
      if (l.alt) dat(G, n, 'R', l.alt, 'w');
      if (act && rt.offset && i >= rt.act && effOffset(rt, i)) G.t(LR(n), 10, (rt.offset < 0 ? 'L' : 'R') + Math.abs(rt.offset).toFixed(1), 'm', true);
    }
    if (act && c.mod) G.t(DR(6), 0, AL + 'ERASE', 'k', false, true); else pl(G, 6, 'RTE ' + (2 - ri) + ' LEGS', 'c');
    if (act && c.mod && c.mod.dto) { lab(G, 6, 'R', 'INTC CRS '); dat(G, 6, 'R', c.mod.intcSet != null ? pad(c.mod.intcSet, 3) + '°' : '---°'); }
    else pr(G, 6, 'LEGS ETA', 'c');
  },
  idx(u, k) { const rt = viewRoute(u, u.cdu.ctx.ri); return legsStart(rt) + u.cdu.p * 5 + k - 1; },
  left(u, k) {
    const c = u.cdu, d = u.data, ri = c.ctx.ri, act = ri === d.act;
    const view = viewRoute(u, ri), idx = this.idx(u, k), vleg = view.legs[idx];
    if (idx > view.legs.length) return;
    const s = spTake(u);
    if (!s) { if (vleg && !vleg.disco) { c.sp = vleg.id; c.spSrc = { uid: vleg.uid, ri, id: vleg.id }; } return; }
    if (s === 'R/' || s === 'A/') {
      if (!vleg || vleg.disco) return invalid(u);
      spClear(u);
      return goPage(u, s === 'R/' ? 'RADIALTO' : 'TACAPP', 0, { fix: Object.assign({}, vleg) });
    }
    if (/^[HSOTD]\/$/.test(s) || s === '/') { const rt = editRoute(u, ri); return applyLegFn(u, ri, rt, idx, s); }
    if (s === 'DELETE') {
      if (!vleg) return invalid(u);
      const rt = editRoute(u, ri), l = rt.legs[idx];
      if (l.disco) rt.legs.splice(idx, 1); else rt.legs.splice(idx, 1, mkDisco());
      cleanDisco(rt); return spClear(u);
    }
    // move / copy an existing route point
    let j = -1;
    if (c.spSrc && c.spSrc.ri === ri && c.spSrc.id === s) j = view.legs.findIndex(l => l.uid === c.spSrc.uid);
    if (j < 0) { j = view.legs.findIndex((l, x) => x >= idx && !l.disco && l.id === s); }
    if (j >= legsStart(view)) {
      const rt = editRoute(u, ri);
      if (j === idx) { if (act && idx === rt.act) directTo(u, rt, idx); else return spClear(u); }
      else if (j > idx) { if (act && idx === rt.act) directTo(u, rt, j); else rt.legs.splice(idx, j - idx); }
      else {
        if ((rt.legs[idx - 1] && rt.legs[idx - 1].id === s) || (rt.legs[idx] && rt.legs[idx].id === s)) return invalid(u);
        const cp = mkLeg(rt.legs[j]); rt.legs.splice(idx, 0, cp);
      }
      cleanDisco(rt); return spClear(u);
    }
    resolvePt(u, s, p => {
      const rt = editRoute(u, ri);
      if (act && idx === rt.act && rt.legs.length) directTo(u, rt, -1, p);
      else { rt.legs.splice(Math.min(idx, rt.legs.length), 0, mkLeg(p)); if (rt.act < 0) initAct(rt); }
      cleanDisco(rt); spClear(u);
    });
  },
  right(u, k) {
    const c = u.cdu, ri = c.ctx.ri, idx = this.idx(u, k), view = viewRoute(u, ri), vl = view.legs[idx];
    const s = spTake(u);
    if (!vl || vl.disco) return;
    if (!s) { if (vl.alt) c.sp = vl.alt; return; }
    const rt = editRoute(u, ri), l = rt.legs[idx];
    if (s === 'DELETE') { l.alt = null; return spClear(u); }
    const m = /^\/?(FL\d{3}|\d{1,5})([AB]?)$/.exec(s);
    if (!m) return invalid(u);
    l.alt = m[1] + m[2]; spClear(u);
  },
  L6(u) {
    const c = u.cdu;
    if (c.ctx.ri === u.data.act && c.mod) return erase(u);
    goPage(u, 'LEGS', 0, { ri: 1 - c.ctx.ri });
  },
  R6(u) {
    const c = u.cdu;
    if (c.ctx.ri === u.data.act && c.mod && c.mod.dto) {
      const s = spTake(u);
      if (s === 'DELETE') { c.mod.intcSet = null; return spClear(u); }
      if (!/^\d{1,3}$/.test(s) || +s > 360) return invalid(u);
      c.mod.intcSet = +s % 360; return spClear(u);
    }
    goPage(u, 'LEGSETA', 0, { ri: c.ctx.ri });
  },
};
[1, 2, 3, 4, 5].forEach(i => { PAGES.LEGS['L' + i] = u => PAGES.LEGS.left(u, i); PAGES.LEGS['R' + i] = u => PAGES.LEGS.right(u, i); });

PAGES.LEGSETA = {
  n: PAGES.LEGS.n,
  render(G, u, p) {
    const ri = u.cdu.ctx.ri, rt = viewRoute(u, ri), act = ri === u.data.act, pos = u.cdu.page === 'LEGSPOS';
    G.modTitle = false;
    G.t(0, 0, rteLabel(u, ri) + (pos ? ' LEGS POS' : ' LEGS ETA'), rteClr(u, ri)); G.r(0, (p + 1) + '/' + this.n(u), 'w', true);
    if (!pos) { G.t(1, 10, 'ETA', 'g', true); G.t(1, 19, 'EFA', 'g', true); }
    const st = legsStart(rt);
    for (let k = 0; k < 5; k++) {
      const i = st + p * 5 + k, l = rt.legs[i];
      if (i === rt.legs.length) { G.m(DR(k + 1), '-END OF ROUTE-', 'w', true); break; }
      if (!l) break;
      if (l.disco) { dat(G, k + 1, 'L', '□□□□□', 'w'); continue; }
      const isA = act && i === rt.act;
      if (pos) {
        G.t(LR(k + 1), 0, l.id, isA ? 'm' : 'g', false, isA);
        G.r(DR(k + 1), posStr(l), 'w', true);
      } else {
        dat(G, k + 1, 'L', l.id, isA ? 'm' : 'g', false, isA);
        const e = act ? etaOf(rt, i) : null, f = act ? fuelAt(rt, i) : null;
        G.t(DR(k + 1), 9, e ? fmtZ(e) : '----.-z', 'w'); G.r(DR(k + 1), f != null ? Math.round(f) + 'KG' : '-----KG', 'w', true);
      }
    }
    pl(G, 6, pos ? 'LEGS ETA' : 'LEGS', 'c'); pr(G, 6, pos ? 'LEGS' : 'LEGS POS', 'c');
  },
  L6: u => goPage(u, u.cdu.page === 'LEGSPOS' ? 'LEGSETA' : 'LEGS', 0, { ri: u.cdu.ctx.ri }),
  R6: u => goPage(u, u.cdu.page === 'LEGSPOS' ? 'LEGS' : 'LEGSPOS', 0, { ri: u.cdu.ctx.ri }),
};
PAGES.LEGSPOS = PAGES.LEGSETA;

// ================= PROGRESS =================
function navState(rt) { return rt._nav || null; }
function flightPhase(rt) {
  const alt = S.ac.alt, dest = rt.dest && findAirport(rt.dest), org = rt.origin && findAirport(rt.origin);
  const ddest = dest ? gDist(S.ac, dest) : 999, dorg = org ? gDist(S.ac, org) : 999;
  const app = rt.legs.find((l, i) => i >= rt.act && l.proc === 'APP');
  if (app && alt < 15000 && gDist(S.ac, app) < 2 + 5) return 'APPROACH';
  if ((alt < 15000 && ddest < 30) || (alt < 16000 && dorg < 33)) return 'TERMINAL';
  return 'EN-ROUTE';
}
function rnpNow(rt) {
  if (S.rnpMan) return S.rnpMan;
  const ph = flightPhase(rt); return ph === 'APPROACH' ? 0.3 : ph === 'TERMINAL' ? 1.0 : 2.0;
}
function cdiScale(rnp) { return rnp < 1 ? 0.3 : rnp < 2 ? 1.0 : rnp < 4 ? 2.0 : 4.0; }

PAGES.PROG = {
  n: () => 5,
  render(G, u, p) {
    const d = u.data, rt = d.routes[d.act], nv = rt._nav || {}, ac = S.ac;
    G.t(0, 0, 'ACT RTE ' + (d.act + 1) + ' PROGRESS', 'c'); G.r(0, (p + 1) + '/5', 'w', true);
    const to = rt.legs[rt.act];
    let nxt = null; for (let k = rt.act + 1; k < rt.legs.length; k++) if (!rt.legs[k].disco) { nxt = k; break; }
    const ete = c => c ? fmtHMS(c * 60).substr(0, 5).replace(':', '+') : '--+--';
    const tStr = i => { const e = etaOf(rt, i); if (!e) return '----.-z'; return u.cdu.ctx.ete ? ete((e - S.simT) / 60000) : fmtZ(e); };
    if (p === 0) {
      lab(G, 1, 'L', ' TO'); lab(G, 1, 'R', 'DTG    ' + (u.cdu.ctx.ete ? 'ETE ' : 'ETA '));
      if (to && !to.disco) { dat(G, 1, 'L', to.id, 'm'); G.t(DR(1), 10, fmtDist(distAlong(rt, rt.act)) + 'NM', 'w', true); G.r(DR(1), tStr(rt.act)); }
      lab(G, 2, 'L', ' NEXT');
      if (nxt != null) { dat(G, 2, 'L', rt.legs[nxt].id, 'w'); G.t(DR(2), 10, fmtDist(distAlong(rt, nxt)) + 'NM', 'w', true); G.r(DR(2), tStr(nxt)); }
      lab(G, 3, 'L', ' ' + S.setup.mag + ' WIND'); lab(G, 3, 'R', 'TK ');
      const w = S.wind, wd = S.setup.mag === 'MAG' ? norm360(w.dir - magVar(ac.lat, ac.lon)) : w.dir;
      dat(G, 3, 'L', pad(Math.round(wd) % 360 || 360, 3) + (S.setup.mag === 'MAG' ? '°' : 'T') + '/' + Math.round(w.spd) + 'KT');
      dat(G, 3, 'R', nv.dtk != null ? dispCrs(nv.dtk, ac) : '---°');
      lab(G, 4, 'L', ' GS'); lab(G, 4, 'R', 'TKE    XTK ');
      dat(G, 4, 'L', Math.round(ac.gs) + 'KT');
      if (nv.dtk != null) { const tke = angDiff(ac.trk, nv.dtk); G.t(DR(4), 10, Math.abs(tke).toFixed(0) + '°' + (tke < 0 ? 'L' : 'R'), 'w', true); G.r(DR(4), Math.abs(nv.xtk).toFixed(2) + 'NM' + (nv.xtk < 0 ? 'L' : 'R')); }
      const rnp = rnpNow(rt);
      lab(G, 5, 'L', ' RNP   ANP'); lab(G, 5, 'R', 'HSI SCALE ');
      dat(G, 5, 'L', rnp.toFixed(2), S.rnpMan ? 'c' : 'w'); G.t(DR(5), 6, S.anp.toFixed(2), S.anp > rnp ? 'a' : 'w');
      dat(G, 5, 'R', cdiScale(rnp).toFixed(1) + 'NM');
      lab(G, 6, 'L', ' NAV MODE'); dat(G, 6, 'L', navMode(), S.gpsFail ? 'a' : 'w');
      pr(G, 6, u.cdu.ctx.ete ? 'ETA' : 'ETE', 'c');
    } else if (p === 1) {
      lab(G, 1, 'L', ' FROM'); lab(G, 1, 'R', 'ALT    ATA ');
      const fr = rt.from; dat(G, 1, 'L', fr ? fr.id : '-----'); G.t(DR(1), 9, Math.round(ac.alt) + '', 'w', true); G.r(DR(1), rt.ata ? fmtZ(rt.ata) : '----.-z');
      lab(G, 2, 'L', ' TO'); lab(G, 2, 'R', 'DTG    ETE ');
      if (to && !to.disco) { dat(G, 2, 'L', to.id, 'm'); G.t(DR(2), 9, fmtDist(distAlong(rt, rt.act)), 'w', true); G.r(DR(2), ete((etaOf(rt, rt.act) - S.simT) / 60000)); }
      lab(G, 3, 'L', ' NEXT');
      if (nxt != null) { dat(G, 3, 'L', rt.legs[nxt].id); G.t(DR(3), 9, fmtDist(distAlong(rt, nxt)), 'w', true); G.r(DR(3), ete((etaOf(rt, nxt) - S.simT) / 60000)); }
      lab(G, 4, 'L', ' DEST');
      const di = rt.legs.length - 1;
      if (di >= rt.act && rt.legs[di] && !rt.legs[di].disco) { dat(G, 4, 'L', rt.legs[di].id); G.t(DR(4), 9, fmtDist(distAlong(rt, di)), 'w', true); G.r(DR(4), ete((etaOf(rt, di) - S.simT) / 60000)); }
    } else if (p === 2) {
      const r = u.cdu.ctx.rta || (u.cdu.ctx.rta = {});
      lab(G, 1, 'L', ' RTA WPT'); dat(G, 1, 'L', r.id || '-----');
      let i = r.id ? rt.legs.findIndex((l, k) => k >= rt.act && l.id === r.id) : -1;
      const dis = i >= 0 ? distAlong(rt, i) : null;
      lab(G, 1, 'R', 'DIS '); dat(G, 1, 'R', dis != null ? fmtDist(dis) + 'NM' : '---NM');
      lab(G, 2, 'L', ' RTA'); lab(G, 2, 'R', 'RTA TAS ');
      const wcomp = r.wind || 0;
      if (dis != null && r.t) {
        const sec = (r.t - S.simT) / 1000; const gs = sec > 0 ? dis / (sec / 3600) : null;
        dat(G, 2, 'L', fmtZ(r.t), 'c'); dat(G, 2, 'R', gs ? Math.round(gs - wcomp) + 'KT' : 'UNABLE', gs ? 'w' : 'a');
      } else if (dis != null && r.tas) {
        const gs = r.tas + wcomp; dat(G, 2, 'L', fmtZ(S.simT + dis / gs * 3600e3)); dat(G, 2, 'R', r.tas + 'KT', 'c');
      } else { dat(G, 2, 'L', '----.-z'); dat(G, 2, 'R', Math.round(ac.tas) + 'KT'); }
      lab(G, 3, 'L', ' RTA WIND'); dat(G, 3, 'L', (wcomp >= 0 ? 'T' : 'H') + Math.abs(wcomp) + 'KT');
    } else if (p === 3) {
      const rel = (S.wind.dir - ac.trk) * D2R;
      const hw = S.wind.spd * Math.cos(rel), xw = S.wind.spd * Math.sin(rel);
      lab(G, 1, 'L', ' HEADWIND'); dat(G, 1, 'L', (hw >= 0 ? 'H' : 'T') + Math.abs(Math.round(hw)) + 'KT');
      lab(G, 1, 'R', 'CROSSWIND '); dat(G, 1, 'R', (xw >= 0 ? 'R' : 'L') + Math.abs(Math.round(xw)) + 'KT');
      lab(G, 2, 'L', ' HDG'); dat(G, 2, 'L', dispCrs(ac.hdg, ac));
      lab(G, 2, 'R', 'DA '); const da = angDiff(ac.trk, ac.hdg); dat(G, 2, 'R', Math.abs(da).toFixed(0) + '°' + (da < 0 ? 'L' : 'R'));
      lab(G, 3, 'L', ' MAGVAR'); const mv = magVar(ac.lat, ac.lon); dat(G, 3, 'L', (mv >= 0 ? 'E' : 'W') + Math.abs(mv).toFixed(1) + '°');
      lab(G, 4, 'L', ' ALT'); dat(G, 4, 'L', Math.round(ac.alt) + 'FT');
      lab(G, 4, 'R', 'TAS '); dat(G, 4, 'R', Math.round(ac.tas) + 'KT');
    } else {
      const c = S.carp;
      if (c && c.active && c.tgt) {
        lab(G, 1, 'L', ' CARP TGT'); dat(G, 1, 'L', c.tgt.id);
        lab(G, 1, 'R', 'DIS '); dat(G, 1, 'R', fmtDist(gDist(ac, c.tgt)) + 'NM');
        lab(G, 2, 'L', ' RUN-IN CRS'); dat(G, 2, 'L', pad(c.crs, 3) + '°');
        lab(G, 2, 'R', 'TTG '); dat(G, 2, 'R', ac.gs > 30 ? fmtHMS(gDist(ac, c.tgt) / ac.gs * 3600).substr(3) : '--:--');
        lab(G, 3, 'L', ' DROP ALT'); dat(G, 3, 'L', c.alt + 'FT');
        lab(G, 3, 'R', 'DROP IAS '); dat(G, 3, 'R', (c.ias || 130) + 'KT');
      }
    }
  },
  L1(u) {
    if (u.cdu.p !== 2) return; const s = spTake(u), r = u.cdu.ctx.rta || (u.cdu.ctx.rta = {});
    if (s === 'DELETE') { u.cdu.ctx.rta = {}; return spClear(u); }
    const rt = u.data.routes[u.data.act];
    if (!rt.legs.some((l, k) => k >= rt.act && l.id === s)) return msg(u, 'NOT IN ROUTE');
    r.id = s; spClear(u);
  },
  L2(u) {
    if (u.cdu.p !== 2) return; const s = spTake(u).replace(/Z$/, ''), r = u.cdu.ctx.rta || {};
    const m = /^(\d{2})(\d{2})(?:\.(\d))?$/.exec(s); if (!m || +m[1] > 23 || +m[2] > 59) return invalid(u);
    const n = new Date(S.simT); let t = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), +m[1], +m[2], (+m[3] || 0) * 6);
    if (t < S.simT) t += 86400e3; r.t = t; r.tas = null; spClear(u);
  },
  R2(u) { if (u.cdu.p !== 2) return; const s = spTake(u), r = u.cdu.ctx.rta || {}; if (!/^\d{2,3}$/.test(s)) return invalid(u); r.tas = +s; r.t = null; spClear(u); },
  L3(u) { if (u.cdu.p !== 2) return; const m = /^([HT])(\d{1,3})$/.exec(spTake(u)); if (!m) return invalid(u); (u.cdu.ctx.rta || {}).wind = (m[1] === 'T' ? 1 : -1) * +m[2]; spClear(u); },
  L5(u) {
    if (u.cdu.p !== 0) return; const s = spTake(u);
    if (s === 'DELETE') { S.rnpMan = null; return spClear(u); }
    if (!/^\d{1,2}(\.\d{1,2})?$/.test(s) || +s < 0.1 || +s > 20) return invalid(u);
    S.rnpMan = +s; spClear(u);
  },
  R6(u) { if (u.cdu.p === 0) u.cdu.ctx.ete = !u.cdu.ctx.ete; },
};
