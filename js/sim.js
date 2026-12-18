// Flight simulation, LNAV guidance, waypoint sequencing, holds, SAR, timers
const TURN_RATE = 3; // deg/s (rate 1)
function turnRadius(gs) { return Math.max(0.3, (gs / 3600) / (TURN_RATE * D2R)); }
function uniqueData() { const a = []; S.units.forEach(u => { if (!a.includes(u.data)) a.push(u.data); }); return a; }
function unitsOf(d) { return S.units.filter(u => u.data === d); }

function effOffset(rt, i) {
  const to = rt.legs[i], next = rt.legs[i + 1];
  if (!rt.offset || !to || to.disco || !next || next.disco) return 0;
  if (to.ovf || to.hold || to.sar || to.tac || to.carp || to.proc === 'APP' || to.proc === 'TACAPP' || to.proc === 'CARP' || rt.holdRun || rt.sarRun) return 0;
  if (next.legType === 'AF' || next.legType === 'RF') return 0;
  return rt.offset;
}
function endOffset(rt, why) {
  if (!rt.offset) return;
  rt.offset = 0; rt._offEndMsg = 0;
  unitsOfRoute(rt).forEach(u => adv(u, why || 'END OF OFFSET'));
}
function legSteer(from, to, off) {
  const dtk = gBrg(from, to);
  const xtk = gXtk(from, to, S.ac);
  const e = xtk - off;
  const cmd = norm360(dtk - clamp(e * 30, -45, 45));
  const len = gDist(from, to), rem = len - gAtd(from, to, S.ac);
  return { dtk, xtk: e, cmd, rem };
}
function sequence(rt) {
  const to = rt.legs[rt.act];
  if (to && to.role === 'MAP') S.flags.mapSeqT = S.simT;
  rt.ata = S.simT; rt.turning = false;
  if (to) rt.from = { lat: to.lat, lon: to.lon, id: to.id };
  // backtrack collection (book 11-60): flown points except SID/STAR/APPROACH/
  // tactical legs; hold/SAR origin points are included. Kept per FMS data so
  // it survives an RTE1 -> RTE2 activation.
  const d = dataOfRoute(rt);
  if (d && to && !to.disco && !to.dtoPt && !to.cond && !to.proc && !to.tac && !S.ac.onGnd) {
    d.backtrack = d.backtrack || [];
    const last = d.backtrack[d.backtrack.length - 1];
    if (!last || last.id !== to.id) d.backtrack.push({ id: to.id, lat: to.lat, lon: to.lon, kind: to.kind, db: to.db, alt: to.alt, spd: to.spd });
    if (d.backtrack.length > 100) d.backtrack.shift();
  }
  if (to && to.proc === 'CARP') { // CARP sequence advisories (11-120..11-123)
    const m = { SD: 'SLOWDOWN', CRP: 'GREEN LIGHT', XTE: 'RED LIGHT' }[to.role];
    if (m) unitsOfRoute(rt).forEach(u => adv(u, m));
  }
  rt.act++;
  if (rt.act > 1) rt.runway = ''; // runway deleted after passing the first waypoint
  if (rt.offset && rt.act >= rt.legs.length - 1) endOffset(rt);
  if (rt.act >= rt.legs.length) {
    rt.act = rt.legs.length;
    const last = rt.legs[rt.legs.length - 1];
    if (!(last && last.tac)) unitsOfRoute(rt).forEach(u => msg(u, 'END OF ROUTE')); // no EOR after TYPE 2 tac (11-67)
  }
}
function unitsOfRoute(rt) { return S.units.filter(u => u.data.routes[u.data.act] === rt); }

// Hold entry sector from arrival track vs inbound course (book 10-2):
// teardrop sector augmented by 5 deg. dir: +1 right-hand, -1 left-hand.
function holdEntryType(trk, inbdT, dir) {
  let a = angDiff(trk, inbdT) * dir;
  if (a > 65 && a <= 145) return 'TEARDROP';
  if (a > 145 || a <= -110) return 'PARALLEL';
  return 'DIRECT';
}
// one guidance/sequencing step for an active route; returns steering {cmd, dir} or null
function navStep(rt, dt) {
  rt._nav = null;
  // condition alerts auto-clear when the condition clears (App.E)
  const us = unitsOfRoute(rt), to0 = rt.legs[rt.act];
  if (!to0 || !to0.tac) us.forEach(u => clearMsg(u, 'LNAV TO DISENGAGE'));
  if (!rt.offset) us.forEach(u => clearMsg(u, 'END OF OFFSET NEXT WPT'));
  if (!(to0 && to0.hold) || S.ac.tas <= (to0.hold.spd ? +to0.hold.spd : 230))
    us.forEach(u => clearMsg(u, 'UNABLE HOLD SIZE'));
  const sarL = rt.legs.find(l => l.sar);
  if (!sarL || S.ac.gs <= sarMaxGs(sarL.sar)) us.forEach(u => clearMsg(u, 'HIGH SAR SPEED'));
  if (!(to0 && to0.intc != null) || intcGeom(to0, to0.intc).ok)
    us.forEach(u => clearMsg(u, 'NO INTERCEPT \u2013 SEL HDG'));
  if (rt.act < 0 || !rt.legs.length) return null;
  const air = !S.ac.onGnd;
  // ----- HOLD -----
  if (rt.holdRun) {
    const h = rt.holdRun, fix = h.fix;
    if (h.exitType === 'AT TGT ALT' && h.tgtAlt && Math.abs(S.ac.alt - h.tgtAlt) < 100) h.exit = true;
    const outT = norm360(h.inbdT + 180);
    const legLen = h.legNm || (h.legT / 3600) * Math.max(S.ac.gs, 60);
    if (h.phase === 'tearOut') { // 40 deg offset track on holding side (10-5)
      const tgt = norm360(outT + 40 * h.dir);
      rt._nav = { dtk: tgt, xtk: 0 };
      if (gDist(fix, S.ac) >= legLen) h.phase = 'in';
      return { cmd: tgt, dir: h.dir };
    }
    if (h.phase === 'parOut') { // parallel to inbound, non-holding side (10-3)
      const off = -h.dir * 2 * turnRadius(Math.max(S.ac.gs, 60));
      const a2 = gDest(fix, h.inbdT + 90, off), b2 = gDest(a2, outT, 30);
      const g = legSteer(a2, b2, 0);
      rt._nav = { dtk: g.dtk, xtk: g.xtk };
      h.t += dt;
      if (gDist(fix, S.ac) >= Math.max(legLen, 2.6 * turnRadius(Math.max(S.ac.gs, 60)))) h.phase = 'in';
      return { cmd: g.cmd };
    }
    if (h.phase === 'turnOut' || h.phase === 'turnIn') {
      const tgt = h.phase === 'turnOut' ? outT : h.inbdT;
      rt._nav = { dtk: tgt, xtk: 0 };
      if (Math.abs(angDiff(S.ac.trk, tgt)) < 2) { h.phase = h.phase === 'turnOut' ? 'out' : 'in'; h.t = 0; h.p0 = { lat: S.ac.lat, lon: S.ac.lon }; }
      return { cmd: tgt, dir: h.dir };
    }
    if (h.phase === 'out') {
      // outbound leg parallel to inbound (offset by 2 turn radii, holding
      // side); outbound time wind-adjusted so inbound leg time is as defined
      const off = h.dir * 2 * turnRadius(Math.max(S.ac.gs, 60));
      const a2 = gDest(fix, h.inbdT + 90, off), b2 = gDest(a2, outT, 30);
      const g = legSteer(a2, b2, 0);
      h.t += dt;
      rt._nav = { dtk: g.dtk, xtk: g.xtk };
      const tailIn = S.wind.spd * Math.cos((S.wind.dir + 180 - h.inbdT) * D2R);
      const gsIn = Math.max(40, S.ac.tas + tailIn), gsOut = Math.max(40, S.ac.tas - tailIn);
      const outTsec = h.legT * gsIn / gsOut;
      if ((h.legNm && gDist(h.p0, S.ac) >= h.legNm) || (!h.legNm && h.t >= outTsec)) h.phase = 'turnIn';
      return { cmd: g.cmd };
    }
    const from = gDest(fix, h.inbdT + 180, 30), g = legSteer(from, fix, 0);
    rt._nav = { dtk: g.dtk, xtk: g.xtk };
    if (g.rem <= 0.05) {
      h.circuits = (h.circuits || 0) + 1;
      if (h.exit || (h.exitType === 'ONCE' && h.circuits >= 1)) { rt.holdRun = null; sequence(rt); } else h.phase = 'turnOut';
    }
    return { cmd: g.cmd };
  }
  // ----- SAR -----
  if (rt.sarRun) {
    const s = rt.sarRun, to = s.pts[s.i];
    const from = s.intp || (s.i === 0 ? s.fix : s.pts[s.i - 1]);
    const g = legSteer(from, to, 0);
    rt._nav = { dtk: g.dtk, xtk: g.xtk };
    if (air && g.rem < Math.min(0.6, turnRadius(S.ac.gs) * 0.7)) {
      s.intp = null; s.i++;
      if (s.i >= s.pts.length) { // after 79 search waypoints (11-11)
        rt.from = { lat: to.lat, lon: to.lon, id: 'SAR' }; rt.sarRun = null;
        unitsOfRoute(rt).forEach(u => adv(u, 'END OF SEARCH'));
      }
    }
    return { cmd: g.cmd };
  }
  if (rt.sarResume) return null; // interrupted: no FMS guidance (11-20)
  const to = rt.legs[rt.act];
  if (!to || to.disco) return null;
  if (air && to.hold && to.id === 'PPOS' && !rt.holdRun) { // HOLD PPOS starts at present position
    const h = to.hold, inbdT = toTrue(h.inbd, to), dir = h.dir === 'RIGHT' ? 1 : -1;
    rt.holdRun = { uid: to.uid, fix: { lat: to.lat, lon: to.lon }, inbdT, dir, entry: 'DIRECT',
      legT: (h.min || 1) * 60, legNm: h.nm, phase: 'turnOut', t: 0, exit: false,
      exitType: h.exitType || 'MANUAL', tgtAlt: h.alt ? altFeet(h.alt) : null, circuits: 0 };
    endOffset(rt);
    return navStep(rt, dt);
  }
  if (air && to.sar && to.id === 'PPOS' && !rt.sarRun && !rt.sarResume) {
    const sv = to.sar, pts = sarPoints(to, Object.assign({}, sv, { brg: toTrue(sv.brg, to) }));
    rt.sarRun = { uid: to.uid, fix: { lat: to.lat, lon: to.lon }, pts, i: Math.min(pts.length - 1, (sv.entry || 1) - 1) };
    sequence(rt);
    return navStep(rt, dt);
  }
  if (rt.offset && !effOffset(rt, rt.act)) endOffset(rt);
  if (rt.offset && rt.act === rt.legs.length - 2 && !rt._offEndMsg) {
    rt._offEndMsg = 1;
    unitsOfRoute(rt).forEach(u => msg(u, 'END OF OFFSET NEXT WPT'));
  }
  let from = rt.from || ppos();
  if (to.intc != null) {
    // intercept-course guidance (9-6..9-10): 45 deg capture of the course
    // line; if no intercept is possible, hold present track (wings level)
    const geo = intcGeom(to, to.intc);
    rt._nav = { dtk: to.intc, xtk: geo.xtk };
    if (!air) return { cmd: to.intc };
    if (!geo.ok && Math.abs(geo.xtk) > 0.05) return { cmd: S.ac.trk };
    if (Math.abs(geo.xtk) > 0.05) return { cmd: norm360(to.intc - Math.sign(geo.xtk) * 45) };
    from = gDest(to, to.intc + 180, 100);
  }
  if (gDist(from, to) < 0.01) from = gDest(to, gBrg(S.ac, to) + 180, 1);
  const off = effOffset(rt, rt.act);
  const g = legSteer(from, to, off); // capture limited to 45 deg in legSteer
  rt._nav = { dtk: g.dtk, xtk: g.xtk };
  if (!air) return { cmd: g.cmd };
  // entry / speed advisories about 1 minute before the fix
  const ttg = S.ac.gs > 30 ? gDist(S.ac, to) / S.ac.gs * 3600 : 1e9;
  if (to.hold && ttg < 60) {
    const type = holdEntryType(S.ac.trk, toTrue(to.hold.inbd, to), to.hold.dir === 'RIGHT' ? 1 : -1);
    const key = to.uid + type;
    if (rt._holdEntry !== key) { rt._holdEntry = key; unitsOfRoute(rt).forEach(u => adv(u, type + ' HOLD ENTRY')); }
    if (S.ac.tas > (to.hold.spd ? +to.hold.spd : 230) && rt._unableHold !== to.uid) {
      rt._unableHold = to.uid; unitsOfRoute(rt).forEach(u => msg(u, 'UNABLE HOLD SIZE'));
    }
  }
  if (to.sarTp && ttg < 60 && rt._highSar !== to.uid) {
    const sl = rt.legs.find(l => l.uid === to.sarTp);
    if (sl && sl.sar && S.ac.gs > sarMaxGs(sl.sar)) { rt._highSar = to.uid; unitsOfRoute(rt).forEach(u => msg(u, 'HIGH SAR SPEED')); }
  }
  const carpL = carpLegOf(rt);
  if (carpL && rt.act <= rt.legs.indexOf(carpL)) {
    const dC = distAlong(rt, rt.legs.indexOf(carpL));
    const tC = dC != null && S.ac.gs > 30 ? dC / S.ac.gs * 3600 : null;
    [[1200, '20 MIN TO CARP'], [600, '10 MIN TO CARP'], [60, '1 MIN TO CARP'], [5, '5 SEC TO CARP']].forEach(([lim, m]) => {
      if (tC != null && tC < lim && rt['_carp' + lim] !== carpL.uid) { rt['_carp' + lim] = carpL.uid; unitsOfRoute(rt).forEach(u => adv(u, m)); }
    });
  }
  // TACT DTO TYPE 2 (configured): DTK always bearing to the point, LNAV
  // disengages at minimum turn distance, point never auto-sequences (11-67)
  if (to.tac) {
    if (rt._tacMsg !== to.uid) { rt._tacMsg = to.uid; unitsOfRoute(rt).forEach(u => msg(u, 'LNAV TO DISENGAGE')); }
    const brg = gBrg(S.ac, to);
    rt._nav = { dtk: brg, xtk: 0 };
    if (gDist(S.ac, to) <= turnRadius(Math.max(S.ac.gs, 60))) return null; // LNAV disengaged
    return { cmd: brg };
  }
  // fly-by turn anticipation
  let nx = rt.act + 1; const next = rt.legs[nx];
  if (next && !next.disco && !to.ovf && !to.hold && !to.sar && !to.tac) {
    const dtk2 = gBrg(to, next), dl = angDiff(dtk2, g.dtk);
    const lead = Math.min(turnRadius(S.ac.gs) * Math.tan(Math.abs(dl) * D2R / 2), 8);
    if (g.rem < Math.max(lead, 0.05)) {
      rt.turning = true;
      const g2 = legSteer(to, next, effOffset(rt, nx));
      rt._nav = { dtk: g2.dtk, xtk: g2.xtk };
      if (Math.abs(angDiff(S.ac.trk, g.dtk)) >= Math.abs(dl) / 2 || Math.abs(dl) < 2) sequence(rt);
      return { cmd: g2.cmd };
    }
  }
  if (g.rem <= 0) {
    if (to.hold) {
      const h = to.hold, inbdT = toTrue(h.inbd, to), dir = h.dir === 'RIGHT' ? 1 : -1;
      const entry = holdEntryType(S.ac.trk, inbdT, dir);
      rt.holdRun = { uid: to.uid, fix: { lat: to.lat, lon: to.lon }, inbdT, dir, entry,
        legT: (h.min || 1) * 60, legNm: h.nm,
        phase: entry === 'TEARDROP' ? 'tearOut' : entry === 'PARALLEL' ? 'parOut' : 'turnOut', t: 0, exit: false,
        exitType: h.exitType || 'MANUAL', tgtAlt: h.alt ? altFeet(h.alt) : (to.alt ? altFeet(to.alt) : null), circuits: 0 };
      endOffset(rt);
      return { cmd: g.cmd };
    }
    if (to.sar) {
      const sv = to.sar, pts = sarPoints(to, Object.assign({}, sv, { brg: toTrue(sv.brg, to) }));
      rt.sarRun = { uid: to.uid, fix: { lat: to.lat, lon: to.lon }, pts, i: Math.min(pts.length - 1, (sv.entry || 1) - 1) };
      rt.sarResume = null;
      sequence(rt); return { cmd: g.cmd };
    }
    sequence(rt);
  }
  return { cmd: g.cmd };
}

function windTriTrk(trk) {
  const tas = S.ac.tas, ws = S.wind.spd, wt = norm360(S.wind.dir + 180);
  const cross = ws * Math.sin((wt - trk) * D2R);
  const wca = Math.asin(clamp(cross / tas, -1, 1)) * R2D;
  return { hdg: norm360(trk - wca), gs: tas * Math.cos(wca * D2R) + ws * Math.cos((wt - trk) * D2R) };
}
function windTriHdg(hdg) {
  const tas = S.ac.tas, ws = S.wind.spd, wt = (S.wind.dir + 180) * D2R, h = hdg * D2R;
  const vx = tas * Math.sin(h) + ws * Math.sin(wt), vy = tas * Math.cos(h) + ws * Math.cos(wt);
  return { trk: norm360(Math.atan2(vx, vy) * R2D), gs: Math.hypot(vx, vy) };
}

function navDbExpired() {
  const m = /^([A-Z]{3})(\d{2})\/(\d{2})$/.exec(NAVDB.eff || '');
  if (!m) return false;
  const mon = 'JANFEBMARAPRMAYJUNJULAUGSEPOCTNOVDEC'.indexOf(m[1]) / 3;
  const eff = Date.UTC(2000 + +m[3], mon, +m[2]);
  return S.simT > eff + 28 * 86400e3; // 28-day cycle
}
function simTick(dtReal) {
  const dt = dtReal * S.simSpeed;
  S.simT += dt * 1000;
  const ac = S.ac;
  // guidance for every active route (each FMS sequences its own route when independent)
  let steer = null;
  uniqueData().forEach(d => {
    const rt = d.routes[d.act];
    const owners = unitsOf(d);
    const failed = owners.length && owners.every(u => S.fmsFail === u.n);
    const st = failed ? null : navStep(rt, dt); // roll steering invalid from failed FMS (E-65)
    if (S.units[S.fmsSel - 1].data === d && S.fmsFail !== S.fmsSel) steer = st;
    // end of route / approach warnings
    if (!ac.onGnd && rt.legs.length) {
      const last = rt.legs.length - 1;
      if (rt.act === last && !rt._eor && ac.gs > 30 && gDist(ac, rt.legs[last]) / ac.gs * 3600 < 120) { rt._eor = 1; unitsOf(d).forEach(u => msg(u, 'END OF ROUTE')); }
      if (rt.act < last) { rt._eor = 0; unitsOf(d).forEach(u => clearMsg(u, 'END OF ROUTE')); }
      // LNAV APPR ACTIVE (App.E): GPS approach active - TO is an approach leg
      const toL = rt.legs[rt.act];
      const appActive = !S.gpsFail && toL && (toL.proc === 'APP' || toL.proc === 'TACAPP') &&
        rt.legs.some(l => l.proc === 'APP' && /^RNAV/.test(l.procName || '') || l.proc === 'TACAPP');
      if (appActive && !rt._lnavAppr) { rt._lnavAppr = 1; unitsOf(d).forEach(u => msg(u, 'LNAV APPR ACTIVE')); }
      if (!appActive && rt._lnavAppr) { rt._lnavAppr = 0; unitsOf(d).forEach(u => clearMsg(u, 'LNAV APPR ACTIVE')); }
    }
    // moving user waypoints
    d.user.wpts.forEach(w => { if (w.type === 'MOVING' && w.spd) { const p = gDest(w, w.crs || 0, w.spd * dt / 3600); w.lat = p.lat; w.lon = p.lon; } });
    const bt = d.user.bullTgt;
    if (bt && bt.type === 'MOVING' && bt.spd && bt.lat != null) { const p = gDest(bt, toTrue(bt.crs || 0, bt), bt.spd * dt / 3600); bt.lat = p.lat; bt.lon = p.lon; }
  });

  if (ac.onGnd) { ac.gs = 0; }
  else {
    ac.tas += clamp(ac.tasCmd - ac.tas, -2 * dt, 2 * dt);
    ac.alt += clamp(ac.tgtAlt - ac.alt, -25 * dt, 25 * dt);
    let wantTrk, dir = 0;
    if (ac.mode === 'LNAV' && steer) { wantTrk = steer.cmd; dir = steer.dir || 0; }
    else if (ac.mode === 'LNAV') { wantTrk = ac.trk; } // no guidance: wings level (holds track)
    if (wantTrk != null) {
      let dlt = angDiff(wantTrk, ac.trk);
      if (dir && Math.abs(dlt) > 2 && Math.sign(dlt) !== dir) dlt = dir * (360 - Math.abs(dlt));
      ac.trk = norm360(ac.trk + clamp(dlt, -TURN_RATE * dt, TURN_RATE * dt));
      const w = windTriTrk(ac.trk); ac.hdg = w.hdg; ac.gs = w.gs; ac.hdgCmd = Math.round(ac.hdg);
    } else {
      const dlt = angDiff(ac.hdgCmd, ac.hdg);
      ac.hdg = norm360(ac.hdg + clamp(dlt, -TURN_RATE * dt, TURN_RATE * dt));
      const w = windTriHdg(ac.hdg); ac.trk = w.trk; ac.gs = w.gs;
    }
    const step = ac.gs * dt / 3600;
    const p = gDest(ac, ac.trk, step); ac.lat = p.lat; ac.lon = p.lon;
    S.log.miles += step; S.log.infl = (S.log.infl || 0) + dt;
  }
  // nav performance
  const prevA = S.anp;
  S.anp = S.gpsFail ? Math.min(9.99, S.anp + 0.08 * dt / 60) : 0.05;
  uniqueData().forEach(d => {
    const rt = d.routes[d.act], rnp = rnpNow(rt);
    if (S.anp > rnp && prevA <= rnp) unitsOf(d).forEach(u => msg(u, 'CHECK ANP'));
    if (S.anp <= rnp) unitsOf(d).forEach(u => clearMsg(u, 'CHECK ANP'));
    // route integrity guard
    const corrupt = rt.legs.some(l => !l.disco && (!isFinite(l.lat) || !isFinite(l.lon)));
    if (corrupt) unitsOf(d).forEach(u => msg(u, 'ROUTE CORRUPTION'));
    else unitsOf(d).forEach(u => clearMsg(u, 'ROUTE CORRUPTION'));
  });
  // NAV DB EXPIRED: active database cycle (28 days from effective date) passed
  const dbExp = navDbExpired();
  if (dbExp) msgAll('NAV DB EXPIRED'); else clearMsgAll('NAV DB EXPIRED');
  // dual disagreement in independent operation while airborne (App.E)
  if (!S.units[0].data.sync && !ac.onGnd) {
    const r1 = S.units[0].data.routes[S.units[0].data.act], r2 = S.units[1].data.routes[S.units[1].data.act];
    const ids = r => r.legs.filter(l => !l.disco).map(l => l.id).join(',');
    if (ids(r1) !== ids(r2)) msgAll('ACT RTE DISAGREE'); else clearMsgAll('ACT RTE DISAGREE');
    const t1 = r1.legs[r1.act], t2 = r2.legs[r2.act];
    if (t1 && t2 && t1.id !== t2.id) msgAll('ACTIVE WPT DISAGREE'); else clearMsgAll('ACTIVE WPT DISAGREE');
    // positions are a single simulated aircraft position, so FMS-FMS POS
    // DISAGREE can only arise from divergent manual POS INIT updates
    const p1 = settingsOf(S.units[0].data).posInit, p2 = settingsOf(S.units[1].data).posInit;
    if (p1 && p2 && p1.setPos && p2.setPos && gDist(p1.setPos, p2.setPos) > 2) msgAll('FMS-FMS POS DISAGREE');
    else clearMsgAll('FMS-FMS POS DISAGREE');
  } else { clearMsgAll('ACT RTE DISAGREE'); clearMsgAll('ACTIVE WPT DISAGREE'); clearMsgAll('FMS-FMS POS DISAGREE'); }
  // timers: each FMS data has its own (synchronized = shared)
  uniqueData().forEach(d => {
    const T = settingsOf(d).timer;
    if (T && T.running && S.simT >= T.target) {
      T.remain = 0; T.running = false; T.target = null;
      unitsOf(d).forEach(u => msg(u, 'TIMER ALARM'));
    }
  });
  // CARP auto
  // mission transfer & data load progress (real time)
  const M = S.flags.mission;
  if (M && M.busy) {
    const k = (Date.now() - M.t0) / 4000;
    if (k >= 1) {
      M.busy = false; M.st = 'COMPLETED';
      const u = S.units[M.unit - 1], d = u.data, ri = 1 - d.act;
      const rt = d.routes[ri]; loadRouteInto(u, rt, { name: 'MISSION', pts: MISSION_ROUTE }, false, ri); rt.mission = true;
      unitsOf(d).forEach(x => { if (x.cdu.inact && x.cdu.inact.ri === ri) x.cdu.inact = null; });
    }
  }
  const L = S.flags.load;
  if (L && L.busy) {
    const k = (Date.now() - L.t0) / 5000; L.kb = Math.min(1, k) * 412; L.pct = Math.min(100, k * 100);
    if (k >= 1) {
      L.busy = false;
      const u = S.units[L.unit - 1];
      if (L.type === 'LOAD') { const keep = u.data.user; u.data.user = DEFAULT_USER(); u.data.user.date = fmtDate(S.simT); if (!keep) {} }
      else u.data.user.date = fmtDate(S.simT); // SAVE stamps the user database
    }
  }
}

// ---------- sim panel actions ----------
function setAir(air) {
  const ac = S.ac;
  if (air === !ac.onGnd) return;
  if (air) {
    ac.onGnd = false; ac.tas = Math.max(ac.tasCmd * 0.6, 120); ac.gs = ac.tas; S.log.to = S.simT; S.log.ldg = null; // INFLIGHT/AIR MILES resume
    S.flags.toT = S.simT; S.flags.toAlt = ac.alt; S.flags.mapSeqT = null;
    if (ac.tgtAlt <= ac.alt) ac.tgtAlt = ac.alt + 5000;
    uniqueData().forEach(d => { const rt = d.routes[d.act]; rt._eor = 0; rt._lnavAppr = 0; });
  } else {
    ac.onGnd = true; ac.gs = 0; S.log.ldg = S.simT; S.log.landings++;
    const apt = NAVDB.airports.map(a => ({ a, d: gDist(ac, a) })).sort((x, y) => x.d - y.d)[0];
    ac.alt = apt && apt.d < 5 ? apt.a.elev : ac.alt;
    uniqueData().forEach(d => { d.routes.forEach(r => { r.offset = 0; }); });
  }
}
function reposition() {
  const u = S.units[S.fmsSel - 1], rt = u.data.routes[u.data.act];
  const p = rt.legs.find(l => !l.disco) || findAirport('LLNV');
  S.ac.lat = p.lat; S.ac.lon = p.lon; S.ac.alt = p.elev != null ? p.elev : S.ac.alt;
  const nx = rt.legs.find(l => !l.disco && l !== p);
  if (nx) { S.ac.trk = S.ac.hdg = S.ac.hdgCmd = Math.round(gBrg(p, nx)); }
  uniqueData().forEach(d => { const r = d.routes[d.act]; if (r.legs.length) initAct(r); });
}
// Power-up (book 3-3/3-4): annunciator test (all lit), self test, then
// IDENT 1/2. Cold start on ground clears MOD/scratchpad/messages; warm
// start airborne retains the flight plan and MOD.
function powerUp(warm) {
  S.navT0 = S.simT;
  S.units.forEach(u => {
    const c = u.cdu;
    c.bootStart = Date.now(); c.boot = Date.now() + 2600; c.brtAt = 0;
    if (!warm) { c.msgs = []; c.unacked = []; c.recall = []; c.mod = null; c.inact = null; c.pendAct = -1; c.sp = ''; c.del = false; }
    goPage(u, 'IDENT');
  });
}
function reboot() { // MIL/CIV change = cold start: flight log resets (book A-79)
  if (S.ac.onGnd) S.log = { to: null, ldg: null, miles: 0, landings: 0, infl: 0 };
  powerUp(false);
}
