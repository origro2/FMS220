// NAVD-style moving map
const MAP = { range: 20, trkUp: true, ranges: [2.5, 5, 10, 20, 40, 80, 160, 320] };
function drawMap() {
  const cv = document.getElementById('map'); if (!cv || !cv.offsetParent) return;
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  const ac = S.ac, cx = W / 2, cy = MAP.trkUp ? H * 0.68 : H / 2;
  const R = Math.min(W / 2, MAP.trkUp ? H * 0.62 : H / 2) - 14, sc = R / MAP.range;
  const rot = MAP.trkUp ? -ac.trk * D2R : 0;
  const P = p => { // lat/lon -> screen
    const d = gDist(ac, p), b = gBrg(ac, p) * D2R + rot;
    return [cx + Math.sin(b) * d * sc, cy - Math.cos(b) * d * sc];
  };
  const F = '12px "B612 Mono", monospace';
  x.font = F; x.lineWidth = 1.5;
  // compass rose / range ring
  x.strokeStyle = '#ffffff55'; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.stroke();
  x.setLineDash([3, 5]); x.beginPath(); x.arc(cx, cy, R / 2, 0, 7); x.stroke(); x.setLineDash([]);
  x.fillStyle = '#bbb';
  for (let a = 0; a < 360; a += 10) {
    const ang = a * D2R + rot, l = a % 30 ? 6 : 11;
    x.strokeStyle = '#ffffffaa'; x.beginPath();
    x.moveTo(cx + Math.sin(ang) * R, cy - Math.cos(ang) * R); x.lineTo(cx + Math.sin(ang) * (R - l), cy - Math.cos(ang) * (R - l)); x.stroke();
    if (a % 30 === 0) { const t = a === 0 ? 'N' : a === 90 ? 'E' : a === 180 ? 'S' : a === 270 ? 'W' : String(a / 10);
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, cx + Math.sin(ang) * (R - 22), cy - Math.cos(ang) * (R - 22)); }
  }
  x.fillStyle = '#8fd0ff'; x.textAlign = 'left'; x.fillText(String(MAP.range / 2), cx + 4, cy - R / 2 - 6);

  const u = S.units[S.fmsSel - 1], d = u.data, rt = d.routes[d.act];
  // EFIS points
  const near = [];
  const add = (arr, kind, on) => { if (on) arr.forEach(p => near.push({ p, kind, d: gDist(ac, p) })); };
  add(NAVDB.airports, 'APT', S.efis.AIRPORT); add(NAVDB.vhf, 'VOR', S.efis.NAVAID); add(NAVDB.ndb, 'NDB', S.efis.NDB);
  add(d.user.wpts, 'USR', S.efis['USER WPT']);
  near.sort((a, b) => a.d - b.d).slice(0, 15).forEach(n => {
    if (n.d > MAP.range * 1.3) return;
    const [px, py] = P(n.p); x.strokeStyle = x.fillStyle = n.kind === 'APT' ? '#4fe3ff' : n.kind === 'USR' ? '#b8b8b8' : '#4fe3ff';
    x.beginPath();
    if (n.kind === 'APT') x.arc(px, py, 5, 0, 7);
    else if (n.kind === 'VOR') { for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; x.lineTo(px + 6 * Math.cos(a), py + 6 * Math.sin(a)); } x.closePath(); }
    else if (n.kind === 'NDB') { x.arc(px, py, 4, 0, 7); }
    else { x.rect(px - 3, py - 3, 6, 6); }
    x.stroke(); x.fillText(n.p.id, px + 8, py + 10);
  });
  if (d.user.bull && S.efis['BULLS EYE']) { const [px, py] = P(d.user.bull); x.strokeStyle = '#38f25a'; for (const r of [4, 8]) { x.beginPath(); x.arc(px, py, r, 0, 7); x.stroke(); } x.fillStyle = '#38f25a'; x.fillText('BE', px + 10, py - 6); }

  const wpt = (p, clr, lbl) => {
    const [px, py] = P(p); x.strokeStyle = clr; x.fillStyle = clr; x.beginPath();
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; x.lineTo(px + 7 * Math.sin(a), py - 7 * Math.cos(a)); x.lineTo(px + 2 * Math.sin(a + Math.PI / 4), py - 2 * Math.cos(a + Math.PI / 4)); }
    x.closePath(); x.stroke(); if (lbl) x.fillText(lbl, px + 9, py - 6);
  };
  const drawRoute = (r, clr, dash, actClr) => {
    if (!r || !r.legs.length) return;
    const st = Math.max(r.act, 0);
    x.setLineDash(dash || []);
    let prev = (r === rt || r === u.cdu.mod) && r.act >= 0 ? (r.from || ppos()) : null;
    for (let i = st; i < r.legs.length; i++) {
      const l = r.legs[i];
      if (l.disco) { prev = null; continue; }
      if (prev) {
        x.strokeStyle = i === r.act && actClr ? actClr : clr; x.lineWidth = 2;
        x.beginPath(); x.moveTo(...P(prev)); x.lineTo(...P(l)); x.stroke();
        const off = r === rt ? effOffset(r, i) : 0;
        if (off) {
          const b = gBrg(prev, l); const a1 = gDest(prev, b + 90, off), a2 = gDest(l, b + 90, off);
          x.save(); x.setLineDash([6, 5]); x.strokeStyle = '#ff4bf0'; x.beginPath(); x.moveTo(...P(a1)); x.lineTo(...P(a2)); x.stroke(); x.restore();
        }
      }
      prev = l;
    }
    x.setLineDash([]); x.lineWidth = 1.5;
    for (let i = st; i < r.legs.length; i++) { const l = r.legs[i]; if (!l.disco) wpt(l, i === r.act && actClr ? actClr : clr, l.id + (l.ovf ? ' O' : '')); }
  };
  // inactive route, then pending MOD, then active
  if (S.efis['INACT RTE'] !== false) drawRoute(u.cdu.inact ? u.cdu.inact.rt : d.routes[1 - d.act], '#4fe3ff', [7, 6]); // inactive monochrome cyan
  if (u.cdu.mod && S.efis['MOD RTE'] !== false) drawRoute(u.cdu.mod, '#f2f2ee', [5, 5]);
  drawRoute(rt, '#f2f2ee', null, '#ff4bf0');
  // SAR points
  const sr = rt.sarRun || rt.sarResume;
  if (sr) {
    x.strokeStyle = '#4fe3ff'; x.setLineDash([4, 4]); x.beginPath(); x.moveTo(...P(sr.fix)); sr.pts.forEach(p => x.lineTo(...P(p))); x.stroke(); x.setLineDash([]);
    sr.pts.forEach((p, i) => { const [px, py] = P(p); x.fillStyle = i === sr.i ? '#ff4bf0' : '#4fe3ff'; x.beginPath(); x.arc(px, py, 3, 0, 7); x.fill(); if (i === sr.i || i % 10 === 9) x.fillText(p.id, px + 5, py - 5); });
  }
  const carpL = carpLegOf(rt);
  if (carpL) { const [px, py] = P(carpL); x.strokeStyle = '#ffb21e'; x.strokeRect(px - 6, py - 6, 12, 12); x.fillStyle = '#ffb21e'; x.fillText('CARP', px + 9, py + 12); }

  // aircraft symbol
  x.save(); x.translate(cx, cy); x.rotate(MAP.trkUp ? 0 : ac.trk * D2R);
  x.strokeStyle = '#fff'; x.lineWidth = 2.5; x.beginPath();
  x.moveTo(0, -14); x.lineTo(0, 12); x.moveTo(-11, -2); x.lineTo(11, -2); x.moveTo(-5, 10); x.lineTo(5, 10); x.stroke();
  x.restore();
  if (MAP.trkUp) { x.strokeStyle = '#fff'; x.beginPath(); x.moveTo(cx, cy - R - 2); x.lineTo(cx - 7, cy - R - 12); x.lineTo(cx + 7, cy - R - 12); x.closePath(); x.stroke(); }

  // data block
  x.textAlign = 'left'; x.textBaseline = 'top'; x.font = '13px "B612 Mono", monospace';
  const mv = S.setup.mag === 'MAG' ? magVar(ac.lat, ac.lon) : 0, deg = S.setup.mag === 'MAG' ? '°' : 'T';
  x.fillStyle = '#f2f2ee';
  x.fillText('GS ' + Math.round(ac.gs) + '  TAS ' + Math.round(ac.tas), 8, 8);
  x.fillText('TRK ' + pad(Math.round(norm360(ac.trk - mv)) % 360, 3) + deg, 8, 26);
  x.fillStyle = S.wind.spd < 5 ? '#888' : '#f2f2ee';
  x.fillText(S.wind.spd < 5 ? 'XX/XX' : pad(Math.round(norm360(S.wind.dir - mv)), 3) + deg + '/' + Math.round(S.wind.spd), 8, 44);
  x.fillStyle = '#38f25a'; x.fillText((ac.mode === 'LNAV' ? 'LNAV' : 'HDG ' + pad(Math.round(norm360(ac.hdgCmd - mv)), 3)) + '  FMS' + S.fmsSel, 8, 62);
  x.textAlign = 'right';
  const to = rt.legs[rt.act];
  if (to && !to.disco) {
    x.fillStyle = '#ff4bf0'; x.fillText(to.id, W - 8, 8);
    x.fillStyle = '#f2f2ee'; x.fillText(fmtDist(gDist(ac, to)) + ' NM', W - 8, 26);
    const e = etaOf(rt, rt.act); if (e) x.fillText(fmtZ(e), W - 8, 44);
  } else if (rt.legs.length) { x.fillStyle = '#ffb21e'; x.fillText(rt.act >= rt.legs.length ? 'END OF ROUTE' : 'DISCONTINUITY', W - 8, 8); }
  let fy = 62;
  if (rt.offset) { x.fillStyle = '#ff4bf0'; x.fillText('OFF SET ' + (rt.offset < 0 ? 'L' : 'R') + Math.abs(rt.offset).toFixed(1), W - 8, fy); fy += 18; }
  if (rt.holdRun) { x.fillStyle = '#4fe3ff'; x.fillText('HOLD ' + (rt.holdRun.exit ? 'EXIT ARMED' : 'IN PROGRESS'), W - 8, fy); fy += 18; }
  if (rt.sarRun) { x.fillStyle = '#4fe3ff'; x.fillText('SAR ' + pad(rt.sarRun.i + 1, 2), W - 8, fy); fy += 18; }
  if (S.setup.mag === 'TRUE') { x.fillStyle = '#4fe3ff'; x.fillText('TRUE', W - 8, fy); fy += 18; }
  if (S.gpsFail) { x.fillStyle = '#ffb21e'; x.fillText('DR', W - 8, fy); }
  if (rt._nav && !ac.onGnd) { x.textAlign = 'right'; x.fillStyle = '#f2f2ee'; x.fillText('XTK ' + Math.abs(rt._nav.xtk).toFixed(2) + (rt._nav.xtk < 0 ? 'L' : 'R'), W - 8, H - 22); }
  if (ac.onGnd) { x.textAlign = 'right'; x.fillStyle = '#ffb21e'; x.fillText('ON GROUND', W - 8, H - 22); }
}
