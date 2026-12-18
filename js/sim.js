// Flight simulation, LNAV guidance, waypoint sequencing, holds, SAR, timers
const TURN_RATE = 3; // deg/s (rate 1)
function turnRadius(gs) { return Math.max(0.3, (gs / 3600) / (TURN_RATE * D2R)); }
function uniqueData() { const a = []; S.units.forEach(u => { if (!a.includes(u.data)) a.push(u.data); }); return a; }
function unitsOf(d) { return S.units.filter(u => u.data === d); }

function effOffset(rt, i) {
  const to = rt.legs[i];
  if (!rt.offset || !to || to.ovf || to.hold || to.sar || to.proc === 'APP' || rt.holdRun || rt.sarRun) return 0;
  if (i >= rt.legs.length - 1) return 0;
  return rt.offset;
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
  rt.ata = S.simT; rt.turning = false;
  if (to) rt.from = { lat: to.lat, lon: to.lon, id: to.id };
  if (to && to.tac) { rt.legs.splice(rt.act + 1); } // overflying a TAC DTO point deletes the rest of the route
  rt.act++;
  if (rt.act >= rt.legs.length) { rt.act = rt.legs.length; unitsOfRoute(rt).forEach(u => msg(u, 'END OF ROUTE')); }
}
function unitsOfRoute(rt) { return S.units.filter(u => u.data.routes[u.data.act] === rt); }

// one guidance/sequencing step for an active route; returns steering {cmd, dir} or null
function navStep(rt, dt) {
  rt._nav = null;
  if (rt.act < 0 || !rt.legs.length) return null;
  const air = !S.ac.onGnd;
  // ----- HOLD -----
  if (rt.holdRun) {
    const h = rt.holdRun, fix = h.fix;
    if (h.phase === 'turnOut' || h.phase === 'turnIn') {
      const tgt = h.phase === 'turnOut' ? norm360(h.inbdT + 180) : h.inbdT;
      rt._nav = { dtk: tgt, xtk: 0 };
      if (Math.abs(angDiff(S.ac.trk, tgt)) < 2) { h.phase = h.phase === 'turnOut' ? 'out' : 'in'; h.t = 0; h.p0 = { lat: S.ac.lat, lon: S.ac.lon }; }
      return { cmd: tgt, dir: h.dir };
    }
    if (h.phase === 'out') {
      const tgt = norm360(h.inbdT + 180); h.t += dt;
      rt._nav = { dtk: tgt, xtk: 0 };
      if ((h.legNm && gDist(h.p0, S.ac) >= h.legNm) || (!h.legNm && h.t >= h.legT)) h.phase = 'turnIn';
      return { cmd: tgt };
    }
    const from = gDest(fix, h.inbdT + 180, 30), g = legSteer(from, fix, 0);
    rt._nav = { dtk: g.dtk, xtk: g.xtk };
    if (g.rem <= 0.05) {
      if (h.exit) { rt.holdRun = null; sequence(rt); } else h.phase = 'turnOut';
    }
    return { cmd: g.cmd };
  }
  // ----- SAR -----
  if (rt.sarRun) {
    const s = rt.sarRun, to = s.pts[s.i], from = s.i === 0 ? s.fix : s.pts[s.i - 1];
    const g = legSteer(from, to, 0);
    rt._nav = { dtk: g.dtk, xtk: g.xtk };
    if (air && g.rem < Math.min(0.6, turnRadius(S.ac.gs) * 0.7)) {
      s.i++;
      if (s.i >= s.pts.length) { rt.from = { lat: to.lat, lon: to.lon, id: 'SAR' }; rt.sarRun = null; }
    }
    return { cmd: g.cmd };
  }
  const to = rt.legs[rt.act];
  if (!to || to.disco) return null;
  if (rt.offset && (to.hold || to.sar || to.ovf || to.proc === 'APP')) { rt.offset = 0; }
  let from = rt.from || ppos();
  if (to.intc != null) from = gDest(to, to.intc + 180, 100);
  if (gDist(from, to) < 0.01) from = gDest(to, gBrg(S.ac, to) + 180, 1);
  const off = effOffset(rt, rt.act);
  const g = legSteer(from, to, off);
  rt._nav = { dtk: g.dtk, xtk: g.xtk };
  if (!air) return { cmd: g.cmd };
  // tactical direct-to: >15° off the leg -> new direct from present position
  if (to.tac && !rt.turning && Math.abs(angDiff(S.ac.trk, g.dtk)) > 15 && S.ac.mode === 'HDG') rt.from = ppos();
  // fly-by turn anticipation
  let nx = rt.act + 1; const next = rt.legs[nx];
  if (next && !next.disco && !to.ovf && !to.hold && !to.sar) {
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
      const h = to.hold;
      rt.holdRun = { uid: to.uid, fix: { lat: to.lat, lon: to.lon }, inbdT: toTrue(h.inbd, to), dir: h.dir === 'RIGHT' ? 1 : -1,
        legT: (h.min || 1) * 60, legNm: h.nm, phase: 'turnOut', t: 0, exit: false };
      rt.offset = 0;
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

function simTick(dtReal) {
  const dt = dtReal * S.simSpeed;
  S.simT += dt * 1000;
  const ac = S.ac;
  // guidance for every active route (each FMS sequences its own route when independent)
  let steer = null;
  uniqueData().forEach(d => {
    const rt = d.routes[d.act];
    const st = navStep(rt, dt);
    if (S.units[S.fmsSel - 1].data === d) steer = st;
    // end of route / approach warnings
    if (!ac.onGnd && rt.legs.length) {
      const last = rt.legs.length - 1;
      if (rt.act === last && !rt._eor && ac.gs > 30 && gDist(ac, rt.legs[last]) / ac.gs * 3600 < 120) { rt._eor = 1; unitsOf(d).forEach(u => msg(u, 'END OF ROUTE')); }
      if (rt.act < last) rt._eor = 0;
      const dest = rt.dest && findAirport(rt.dest);
      if (dest && !rt._appArm && S.log.to && S.simT - S.log.to > 180e3 && rt.act >= rt.legs.length - 2 && gDist(ac, dest) < 30 && !rt.legs.some(l => l.proc === 'APP')) { rt._appArm = 1; unitsOf(d).forEach(u => msg(u, 'APPROACH ARM')); }
    }
    // moving user waypoints
    d.user.wpts.forEach(w => { if (w.type === 'MOVING' && w.spd) { const p = gDest(w, w.crs || 0, w.spd * dt / 3600); w.lat = p.lat; w.lon = p.lon; } });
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
    S.log.miles += step * 1.02;
  }
  // nav performance
  const prevA = S.anp;
  S.anp = S.gpsFail ? Math.min(9.99, S.anp + 0.08 * dt / 60) : 0.05;
  uniqueData().forEach(d => {
    const rt = d.routes[d.act], rnp = rnpNow(rt);
    if (S.anp > rnp && prevA <= rnp) unitsOf(d).forEach(u => msg(u, 'CHECK ANP'));
  });
  // timer
  const T = S.timer;
  if (T.running) { T.remain -= dt; if (T.remain <= 0) { T.remain = 0; T.running = false; T.alarm = null; msgAll('TIMER ALARM'); } }
  // CARP auto
  // mission transfer & data load progress (real time)
  const M = S.flags.mission;
  if (M && M.busy) {
    const k = (Date.now() - M.t0) / 4000;
    if (k >= 1) {
      M.busy = false; M.st = 'COMPLETE';
      const u = S.units[M.unit - 1], d = u.data, ri = 1 - d.act;
      const rt = d.routes[ri]; loadRouteInto(u, rt, { name: 'MISSION', pts: MISSION_ROUTE }, false); rt.mission = true;
      msg(u, 'ATOS TRANSFER COMPLETE');
    } else M.st = 'IN PROGRESS ' + Math.floor(k * 100) + '%';
  }
  const L = S.flags.load;
  if (L && L.busy) {
    const k = (Date.now() - L.t0) / 5000; L.kb = Math.min(1, k) * 412;
    const word = L.type === 'SAVE' ? 'SAVING ' : 'LOADING ';
    if (k >= 1) {
      L.busy = false; L.st = 'COMPLETE';
      const u = S.units[L.unit - 1];
      if (L.type === 'CUSTOM_DATA') { u.custom = DEFAULT_CUSTOM(); u.custom.date = fmtDate(S.simT); }
      if (L.type === 'USER_DATA') { u.data.user.date = fmtDate(S.simT); }
      msg(u, L.type === 'SAVE' ? 'SAVE COMPLETE' : 'LOAD COMPLETE');
    } else L.st = word + Math.floor(k * 100) + '%';
  }
}

// ---------- sim panel actions ----------
function setAir(air) {
  const ac = S.ac;
  if (air === !ac.onGnd) return;
  if (air) {
    ac.onGnd = false; ac.tas = Math.max(ac.tasCmd * 0.6, 120); ac.gs = ac.tas; S.log.to = S.simT; S.log.ldg = null;
    if (ac.tgtAlt <= ac.alt) ac.tgtAlt = ac.alt + 5000;
    uniqueData().forEach(d => { const rt = d.routes[d.act]; rt._eor = 0; rt._appArm = 0; });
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
function reboot() {
  S.units.forEach(u => { u.cdu.boot = Date.now() + 2600; u.cdu.msgs = []; u.cdu.mod = null; u.cdu.pendAct = -1; u.cdu.sp = ''; u.cdu.del = false; goPage(u, 'IDENT'); });
}
