// CDU pages. Grid: 14 rows x 24 columns. Row 0 title, rows 1..12 = 6 label/data pairs, row 13 scratchpad.
const COLS = 24, ROWS = 14;
const AL = '◄', AR = '►';
class Grid {
  constructor() { this.c = Array.from({ length: ROWS }, () => Array(COLS).fill(null)); this.fields = {}; }
  t(r, col, s, clr = 'w', sm = false, inv = false) {
    s = String(s);
    for (let i = 0; i < s.length; i++) { const x = col + i; if (x >= 0 && x < COLS) this.c[r][x] = { ch: s[i], clr, sm, inv }; }
    return this;
  }
  r(r, s, clr, sm, inv) { return this.t(r, COLS - String(s).length, s, clr, sm, inv); }
  m(r, s, clr, sm, inv) { return this.t(r, Math.floor((COLS - String(s).length) / 2), s, clr, sm, inv); }
}
const LR = i => 2 * i - 1, DR = i => 2 * i;
function title(G, u, text, page, clr) {
  const c = u.cdu;
  let x = 0;
  // ACT/MOD field in cyan; page number cyan large (book fig.2-10)
  if (c.mod && G.modTitle) { G.t(0, 0, 'MOD', 'c', false, true); x = 4; text = text.replace(/^ACT /, ''); }
  if (x) G.t(0, x, text, clr || 'c'); else G.m(0, text, clr || 'c');
  if (page) G.r(0, page, 'c');
}
const lab = (G, i, side, s, clr = 'g') => side === 'L' ? G.t(LR(i), 0, s, clr, true) : G.r(LR(i), s, clr, true);
const dat = (G, i, side, s, clr = 'w', sm, inv) => {
  G.fields[side + i] = String(s); // for LSK copy-to-scratchpad (book 2-15/2-21)
  return side === 'L' ? G.t(DR(i), 0, s, clr, sm, inv) : G.r(DR(i), s, clr, sm, inv);
};
// computed/system data in medium font (book 2-13: large=manual/DB, medium=computed, small=units)
const datM = (G, i, side, s, clr = 'w', inv) => dat(G, i, side, s, clr, 2, inv);
// prompts are cyan large in the STANDARD colour convention (book 2-12/2-13)
const pl = (G, i, s, clr = 'c') => G.t(DR(i), 0, AL + s, clr);
const pr = (G, i, s, clr = 'c') => G.r(DR(i), s + AR, clr);
const sel = (G, i, side, opts, cur) => { // ►VALUE style toggles
  if (side === 'L') G.t(DR(i), 0, AR + cur, 'w'); else G.r(DR(i), cur + AL, 'w');
};

const USER_DB_PAGES = ['WPTLISTS', 'WLIST', 'NEWWPT', 'WPTDATA', 'PREDEF'];
function goPage(u, page, p = 0, ctx) {
  const c = u.cdu;
  // while user-database synchronization runs, user DB pages are busy (3-33)
  if (USER_DB_PAGES.includes(page) && Date.now() < (S.syncBusyUntil || 0)) { msg(u, '!SYSTEM BUSY - TRY LATER'); return; }
  // synchronized dual: only one FMS modifies the user database at a time (3-33)
  if (page === 'NEWWPT' && u.data.sync && other(u).cdu.page === 'NEWWPT') { msg(u, '!CDU ENTRY CONFLICT'); return; }
  c.page = page; c.p = p; c.ctx = ctx || {}; c.hl = null;
  if (page === 'RECALL') { // viewing acknowledges all at once (App.E E-2);
    c.recallSeen = (c.unacked || []).slice(); // '*' marks those just acknowledged
    c.unacked = [];
    c.msgs = c.msgs.filter(m => msgType(m) !== 'alert'); // cleared from scratchpad
  }
  if (page === 'MAINTMSG') c.maintSeen = maintList(u);
}
function spTake(u) { const c = u.cdu; const s = c.del ? 'DELETE' : c.sp; return s; }
function spClear(u) { u.cdu.sp = ''; u.cdu.del = false; u.cdu.spSrc = null; }
function needAir(u) { if (S.ac.onGnd) { invalid(u); return false; } return true; } // no book message for ground rejection
function fnum(s, re) { const m = re.exec(s); return m; }
const posStr = p => S.setup.coord === 'UTM' ? fmtUTM(p) : fmtPos(p);
const navMode = () => S.gpsFail ? 'DR' : (S.milciv === 'CIV' ? 'GPS' : 'INS/GPS');
const fmsName = u => 'FMS' + u.n;

const PAGES = {};

// ================= INIT/REF helpers =================
const bdStr = (fr, to) => dispCrs(gBrg(fr, to), fr) + '/' + fmtDist(gDist(fr, to)) + 'NM';
const spPos = p => fmtPos(p).replace(/°/g, '').replace(' ', '/'); // scratchpad entry format
function confirmRow(G, word) { // CANCEL / <word>? / CONFIRM on row 6 (book pattern)
  G.t(DR(6), 0, AL + 'CANCEL', 'k');
  G.m(DR(6), word + '?', 'w');
  G.r(DR(6), 'CONFIRM' + AR, 'k');
}
function maintList(u) { // maintenance messages from current faults (book A-160)
  const f = [];
  if (S.fmsFail === u.n) f.push('FMS' + u.n + ' FAILED');
  if (S.gpsFail) f.push((S.milciv === 'MIL' ? 'EGI' : 'GPS') + u.n + ' FAILED');
  return f;
}
const hasMaint = u => maintList(u).length > 0;
function userFree(u) { return Math.max(0, 460 - u.data.user.wpts.length); }

// ================= INIT/REF INDEX =================
// Layout per book A-140..A-145. BULLS EYE (3L, variant B) and MISSION (4R,
// variant D) are both shown: every prompt sits in a book position, but the
// combination is a configuration choice to verify against the aircraft CFG.
// FIX INFO is at 4L; MARK ON TOP prompt is absent because the MARK key
// is configured (book 11-32). VNAV sits at 3L of 2/2 (empty in the book example; prompt position is
// configuration-dependent, A-416). SIMULATE/FUEL/PLATFORM/GLONASS are not
// configured in this installation, so their prompts are absent.
PAGES.INDEX = {
  n: () => 2,
  render(G, u, p) {
    G.t(0, 0, fmsName(u) + ' INIT/REF INDEX', 'c'); G.r(0, (p + 1) + '/2', 'c');
    if (p === 0) {
      pl(G, 1, 'IDENT'); pl(G, 2, 'POS INIT'); pl(G, 3, 'BULLS EYE'); pl(G, 4, 'FIX INFO'); pl(G, 5, 'SETUP');
      pl(G, 6, 'MSG RECALL', (u.cdu.unacked || []).length ? 'a' : 'c'); // amber = unacked alert
      pr(G, 1, 'WPT DATA'); pr(G, 2, 'WPT LISTS'); pr(G, 3, 'NEAREST'); pr(G, 4, 'MISSION'); pr(G, 5, 'NAV STATUS'); pr(G, 6, 'DES+SAR');
    } else {
      pl(G, 1, 'CENTRAL CLR'); pr(G, 1, 'DISPLAY'); pl(G, 3, 'VNAV'); pr(G, 3, 'TIMER');
      pl(G, 4, 'PLAN DATA'); pr(G, 4, 'EFIS');
      if (S.ac.onGnd) pr(G, 5, 'DATA LOAD');
      pl(G, 6, 'FLIGHT LOG');
      if (S.ac.onGnd && hasMaint(u)) pr(G, 6, 'MAINT'); // ground + internal failure only
    }
  },
  L1: u => goPage(u, u.cdu.p ? 'CCLR' : 'IDENT'), L2: u => !u.cdu.p && goPage(u, 'POSINIT'),
  L3: u => goPage(u, u.cdu.p ? 'VNAV' : 'BULL'), L4: u => goPage(u, u.cdu.p ? 'PLAN' : 'FIX', 0, {}),
  L5: u => !u.cdu.p && goPage(u, 'SETUP'), L6: u => goPage(u, u.cdu.p ? 'FLOG' : 'RECALL'),
  R1: u => goPage(u, u.cdu.p ? 'DISPLAY' : 'WPTDATA'), R2: u => !u.cdu.p && goPage(u, 'WPTLISTS'),
  R3: u => goPage(u, u.cdu.p ? 'TIMER' : 'NEAREST'), R4: u => goPage(u, u.cdu.p ? 'EFIS' : 'MISSION'),
  R5: u => u.cdu.p ? (S.ac.onGnd && goPage(u, 'DLOAD')) : goPage(u, 'NAVSTAT'),
  R6: u => u.cdu.p ? (S.ac.onGnd && hasMaint(u) && goPage(u, 'MAINTMSG')) : goPage(u, 'DESSAR'),
};

// ================= IDENT =================
PAGES.IDENT = {
  n: () => 2,
  render(G, u, p) {
    G.m(0, fmsName(u) + ' IDENT', 'c'); G.r(0, (p + 1) + '/2', 'c');
    if (p === 0) {
      lab(G, 1, 'L', ' NAV DATABASE'); lab(G, 1, 'R', 'ACTIVE ');
      dat(G, 1, 'L', NAVDB.name); dat(G, 1, 'R', NAVDB.eff);
      dat(G, 2, 'L', NAVDB.secondName); lab(G, 2, 'R', 'SECOND '); dat(G, 2, 'R', NAVDB.secondDate);
      lab(G, 3, 'L', ' OP PROGRAM'); lab(G, 3, 'R', 'CFG NO '); dat(G, 3, 'L', '614876-320.00'); dat(G, 3, 'R', '3-61534');
      lab(G, 4, 'L', ' CUSTOM DATABASE'); lab(G, 4, 'R', 'DATE '); dat(G, 4, 'L', u.custom.name); dat(G, 4, 'R', u.custom.date);
      lab(G, 5, 'L', ' USER DATABASE'); lab(G, 5, 'R', 'DATE ');
      dat(G, 5, 'L', u.data.user.name || '********'); dat(G, 5, 'R', u.data.user.date);
    } else { // book A-132; values are training configuration
      lab(G, 1, 'L', ' PLATFORM DB'); lab(G, 1, 'R', 'DATE '); dat(G, 1, 'L', '********'); dat(G, 1, 'R', '********');
      lab(G, 2, 'L', ' MAGVAR MODEL'); dat(G, 2, 'L', '2010 (DEF)');
      lab(G, 3, 'L', ' PERFO MODEL(DEF)'); lab(G, 3, 'R', 'DATE '); dat(G, 3, 'L', 'FIX(DEF)'); dat(G, 3, 'R', 'DEC08/26');
      lab(G, 4, 'L', ' RADIO LIB NO'); dat(G, 4, 'L', 'TRN00001/0000001');
      lab(G, 5, 'L', ' TACTICAL DATABASE'); lab(G, 5, 'R', 'DATE '); dat(G, 5, 'L', 'TRN-TACT'); dat(G, 5, 'R', 'DEC08/26');
    }
    pl(G, 6, 'SETUP', 'c'); pr(G, 6, 'POS INIT', 'c');
  },
  R2(u) { if (!u.cdu.p) { u.cdu.sp = NAVDB.secondDate; u.cdu.del = false; } }, // copy SECOND date
  R1(u) { // make SECOND active: ground only, deletes flight plan (book CAUTION)
    if (u.cdu.p) return;
    if (spTake(u) !== NAVDB.secondDate || !S.ac.onGnd) return invalid(u);
    [NAVDB.name, NAVDB.secondName] = [NAVDB.secondName, NAVDB.name];
    [NAVDB.eff, NAVDB.secondDate] = [NAVDB.secondDate, NAVDB.eff];
    const seen = new Set();
    S.units.forEach(x => { if (!seen.has(x.data)) { seen.add(x.data); x.data.routes = [mkRoute(), mkRoute()]; x.data.act = 0; } x.cdu.mod = null; x.cdu.pendAct = -1; });
    spClear(u);
  },
  L6: u => goPage(u, 'SETUP'), R6: u => goPage(u, 'POSINIT'),
};

// ================= POS INIT =================
PAGES.POSINIT = {
  n: () => 2,
  render(G, u, p) {
    G.m(0, 'POS INIT/REF', 'c'); G.r(0, (p + 1) + '/2', 'c');
    const ac = S.ac, pi = S.posInit;
    if (p === 0) {
      lab(G, 1, 'L', 'FMS POS  ' + navMode()); dat(G, 1, 'L', ' ' + posStr(ac));
      const ref = pi.refId && findPts(u, pi.refId)[0];
      lab(G, 2, 'L', ref && ref.kind === 'AIRPORT' ? 'REF AIRPORT' : 'REF WAYPOINT');
      dat(G, 2, 'L', pi.refId || '-----');
      if (ref) dat(G, 2, 'R', bdStr(ac, ref));
      lab(G, 3, 'L', 'INS MODE'); dat(G, 3, 'L', 'NAV');
      lab(G, 3, 'R', 'NAV TIME '); dat(G, 3, 'R', fmtDur((S.simT - S.navT0) / 1000));
      lab(G, 4, 'L', 'ALIGN'); dat(G, 4, 'L', AR + 'NAV', 'c');
      lab(G, 4, 'R', 'SET INS POS '); dat(G, 4, 'R', pi.setPos ? posStr(pi.setPos) : '----------------', 'w', true);
      lab(G, 5, 'L', 'UTC'); dat(G, 5, 'L', fmtZ(S.simT));
      lab(G, 5, 'R', 'DATE '); dat(G, 5, 'R', fmtDate(S.simT));
      pl(G, 6, 'SETUP', 'c'); pr(G, 6, 'UPDATE POS', 'c');
    } else {
      lab(G, 1, 'L', 'FMS POS  ' + navMode()); dat(G, 1, 'L', ' ' + posStr(ac));
      const brg = u.cdu.ctx.brg;
      lab(G, 2, 'R', 'ACCUR/BRG '); dat(G, 2, 'R', (brg ? 'BRG' : 'ACCUR') + AL, 'c');
      G.t(5, 0, 'MODE    STS  DIS   ' + (brg ? 'BRG' : 'ACCUR'), 'g', true);
      const dr = S.gpsFail, actMode = dr ? 'INS' : (S.milciv === 'MIL' ? 'INS/GPS' : 'GPS');
      const rows = [
        ['INS/GPS', dr ? 'DR  ' : 'H ON', 0, S.anp],
        ['GPS', dr ? 'FAIL' : '3D+T', 0.01, dr ? null : 0.01],
        ['DME/DME', 'NAV ', 0.05, 0.10],
        ['VOR/DME', 'NAV ', 0.08, 0.15],
        ['INS', 'NAV ', Math.min(9.99, S.anp), 0.03 + (dr ? S.anp : 0)],
      ];
      rows.forEach((r, i) => {
        const y = 6 + i, act = r[0] === actMode;
        G.t(y, 0, r[0], act ? 'k' : 'g', true, act);
        G.t(y, 8, r[1], 'w'); G.t(y, 13, r[2].toFixed(2), 'w');
        if (brg) G.r(y, r[2] < 0.005 ? '---' : dispCrs((i * 67 + 40) % 360, ac), 'w');
        else G.r(y, r[3] == null ? '-.--NM' : r[3].toFixed(2) + 'NM', 'w');
      });
      pl(G, 6, 'SETUP', 'c'); pr(G, 6, 'ROUTE', 'c');
    }
  },
  L1(u) { if (!u.cdu.p) { u.cdu.sp = spPos(S.ac); u.cdu.del = false; } },
  R1(u) { // manual FMS POS entry: inhibited in GPS / INS-GPS (book)
    if (u.cdu.p) return;
    const p = parseLatLon(spTake(u)); if (!p) return invalid(u);
    if (!S.gpsFail) return invalid(u);
    S.ac.lat = p.lat; S.ac.lon = p.lon; spClear(u);
  },
  L2(u) {
    if (u.cdu.p) return;
    const s = spTake(u);
    if (s === 'DELETE') { S.posInit.refId = null; return spClear(u); }
    if (!s) { if (S.posInit.refId) { u.cdu.sp = S.posInit.refId; u.cdu.del = false; } return; }
    resolvePt(u, s, p => { S.posInit.refId = p.id; spClear(u); });
  },
  R2(u) { if (u.cdu.p) u.cdu.ctx.brg = !u.cdu.ctx.brg; }, // ACCUR <-> BRG toggle
  R4(u) {
    if (u.cdu.p) return;
    const s = spTake(u);
    if (s === 'DELETE') { S.posInit.setPos = null; return spClear(u); }
    const p = parseLatLon(s); if (!p) return invalid(u);
    S.posInit.setPos = p; spClear(u);
  },
  L5(u) { // UTC entry HHMMSS (book: 175704)
    if (u.cdu.p) return;
    const m = /^(\d{2})(\d{2})(\d{2})$/.exec(spTake(u).replace(/:/g, ''));
    if (!m || +m[1] > 23 || +m[2] > 59 || +m[3] > 59) return invalid(u);
    const d = new Date(S.simT), old = S.simT;
    S.simT = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), +m[1], +m[2], +m[3]);
    S.navT0 += S.simT - old;
    spClear(u);
  },
  R5(u) { // DATE entry MMMDD/YY (book: OCT20/04)
    if (u.cdu.p) return;
    const m = /^([A-Z]{3})(\d{2})\/(\d{2})$/.exec(spTake(u));
    const M = 'JANFEBMARAPRMAYJUNJULAUGSEPOCTNOVDEC', mi = m && M.indexOf(m[1]) / 3;
    if (!m || mi < 0 || mi % 1 || +m[2] < 1 || +m[2] > 31) return invalid(u);
    const d = new Date(S.simT), old = S.simT;
    S.simT = Date.UTC(2000 + +m[3], mi, +m[2], d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds());
    S.navT0 += S.simT - old;
    spClear(u);
  },
  L6: u => goPage(u, 'SETUP'),
  R6(u) {
    if (u.cdu.p) return openRte(u);
    const p = S.posInit.setPos;
    if (!p || !S.gpsFail) return invalid(u); // UPDATE POS only outside GPS/INS-GPS
    S.ac.lat = p.lat; S.ac.lon = p.lon; S.posInit.setPos = null;
  },
};

// ================= BULLS EYE 1/3..3/3 =================
function bullDraft(u) {
  const c = u.cdu.ctx;
  if (!c.bd) c.bd = u.data.user.bull ? Object.assign({}, u.data.user.bull) : { id: null, lat: null, lon: null };
  if (!c.td) c.td = u.data.user.bullTgt ? clone(u.data.user.bullTgt)
    : { id: 'BETGT', lat: null, lon: null, type: 'FIXED', crs: null, spd: null, alt: null, refId: null, rad: null, dis: null };
  return c;
}
PAGES.BULL = {
  n: () => 3,
  render(G, u, p) {
    G.m(0, 'BULLS EYE', 'c'); G.r(0, (p + 1) + '/3', 'c');
    const c = bullDraft(u), b = u.data.user.bull, t = u.data.user.bullTgt;
    if (p === 0) {
      const fr = c.refTo !== true;
      lab(G, 1, 'L', ' PPOS'); lab(G, 1, 'R', 'REF ');
      dat(G, 1, 'L', b ? (b.id || 'BULL') + ' ' + (fr ? bdStr(b, S.ac) : bdStr(S.ac, b)) : '-----');
      dat(G, 1, 'R', (fr ? 'FR' : 'TO') + AL, 'c');
      lab(G, 2, 'L', ' TGT POS');
      const rt = u.data.routes[u.data.act];
      if (t && rt.legs.some(l => l.id === t.id)) lab(G, 2, 'R', 'BETGT ACT RTE ');
      dat(G, 2, 'L', t && t.lat != null ? 'PPOS ' + bdStr(S.ac, t) : '-----');
      if (t && t.lat != null && b) dat(G, 3, 'L', (b.id || 'BULL') + ' ' + bdStr(b, t));
      lab(G, 4, 'L', ' RDV POS');
      if (t && t.lat != null) {
        const gs = S.ac.onGnd ? S.plan.tas : Math.max(S.ac.gs, 1);
        const tgs = t.type === 'MOVING' ? (t.spd || 0) : 0;
        if (tgs >= gs && gDist(S.ac, t) > 1) dat(G, 4, 'L', 'UNACHIEVABLE', 'w');
        else {
          dat(G, 4, 'L', 'PPOS ' + bdStr(S.ac, t));
          const ete = gDist(S.ac, t) / Math.max(gs - tgs, 1) * 3600;
          lab(G, 5, 'L', ' ETA'); dat(G, 5, 'L', fmtZ(S.simT + ete * 1000));
          G.t(LR(5), 10, 'ETE/TTG', 'g', true); G.t(DR(5), 10, fmtDur(ete), 'w');
        }
      }
      lab(G, 5, 'R', 'DELTA ALT ');
      dat(G, 5, 'R', t && t.alt != null ? Math.round(t.alt - S.ac.alt) + 'FT' : '-----FT');
      pl(G, 6, 'EFIS', 'c');
    } else if (p === 1) {
      const d = c.td;
      lab(G, 1, 'L', ' TGT ID'); lab(G, 1, 'R', 'TGT POS ');
      dat(G, 1, 'L', d.id || '-----'); dat(G, 1, 'R', d.lat != null ? posStr(d) : '----------------', 'w', true);
      lab(G, 2, 'L', ' BRG/DIS');
      dat(G, 2, 'L', d.lat != null && b ? bdStr(b, d) : '---°/---.-NM');
      lab(G, 2, 'R', 'TK/GS ');
      dat(G, 2, 'R', d.crs != null ? pad(d.crs, 3) + (S.setup.mag === 'MAG' ? '°' : 'T') + '/' + (d.spd || 0) + 'KT' : '---°/---KT');
      lab(G, 3, 'L', ' TYPE'); dat(G, 3, 'L', AR + d.type, 'c');
      lab(G, 3, 'R', 'MSL ALT '); dat(G, 3, 'R', d.alt != null ? d.alt + 'FT' : '-----FT');
      lab(G, 4, 'L', ' REF WPT ID'); lab(G, 4, 'R', 'RAD/DIS ');
      dat(G, 4, 'L', d.refId || '-----');
      dat(G, 4, 'R', d.rad != null ? pad(d.rad, 3) + '°/' + d.dis.toFixed(1) + 'NM' : '---°/---.-NM');
      lab(G, 5, 'L', ' REF WPT POS');
      const rp = d.refId && findPts(u, d.refId)[0];
      dat(G, 5, 'L', rp ? posStr(rp) : '----------------', 'w', true);
      if (c.confirm) confirmRow(G, c.confirm);
      else if (t) pl(G, 6, 'DELETE');
    } else {
      const d = c.bd;
      lab(G, 1, 'L', ' BULL ID'); lab(G, 1, 'R', 'BULL POS ');
      dat(G, 1, 'L', d.id || '-----'); dat(G, 1, 'R', d.lat != null ? posStr(d) : '----------------', 'w', true);
      lab(G, 2, 'L', ' BRG/DIS');
      dat(G, 2, 'L', d.lat != null ? bdStr(S.ac, d) : '---°/---.-NM');
      lab(G, 4, 'L', ' REF WPT ID'); lab(G, 4, 'R', 'RAD/DIS ');
      dat(G, 4, 'L', c.bref || '-----');
      dat(G, 4, 'R', c.brad != null ? pad(c.brad, 3) + '°/' + c.bdis.toFixed(1) + 'NM' : '---°/---.-NM');
      lab(G, 5, 'L', ' REF WPT POS');
      const rp = c.bref && findPts(u, c.bref)[0];
      dat(G, 5, 'L', rp ? posStr(rp) : '----------------', 'w', true);
      if (c.confirm) confirmRow(G, c.confirm); else pl(G, 6, 'INIT/REF', 'c');
    }
  },
  R1(u) {
    const c = bullDraft(u);
    if (u.cdu.p === 0) { c.refTo = !c.refTo; return; }
    const p = parseLatLon(spTake(u)); if (!p) return invalid(u);
    if (u.cdu.p === 1) { Object.assign(c.td, p); } else { Object.assign(c.bd, p); if (!c.bd.id) c.bd.id = 'BULL'; }
    c.confirm = 'SAVE'; spClear(u);
  },
  L1(u) {
    const c = bullDraft(u), s = spTake(u);
    if (u.cdu.p === 0) { u.cdu.sp = spPos(S.ac); u.cdu.del = false; return; }
    if (!s) return;
    if (s === 'DELETE') { if (u.cdu.p === 2 && u.data.user.bull) c.confirm = 'DELETE'; return spClear(u); }
    resolvePt(u, s, p => {
      if (u.cdu.p === 1) { c.td.id = p.id; c.td.lat = p.lat; c.td.lon = p.lon; }
      else { c.bd = { id: p.id, lat: p.lat, lon: p.lon }; }
      c.confirm = 'SAVE'; spClear(u);
    });
  },
  L2(u) {
    const c = bullDraft(u);
    if (u.cdu.p === 0) { const t = u.data.user.bullTgt; if (t && t.lat != null) { u.cdu.sp = spPos(t); u.cdu.del = false; } return; }
    if (u.cdu.p !== 1) return;
    const m = /^(\d{1,3})\/(\d{1,3}(?:\.\d)?)$/.exec(spTake(u));
    const b = u.data.user.bull;
    if (!m || +m[1] > 360 || !b) return invalid(u);
    Object.assign(c.td, gDest(b, toTrue(+m[1] % 360, b), +m[2])); c.confirm = 'SAVE'; spClear(u);
  },
  R2(u) {
    if (u.cdu.p !== 1) return;
    const m = /^(\d{1,3})\/(\d{1,3})$/.exec(spTake(u)); if (!m || +m[1] > 360) return invalid(u);
    const c = bullDraft(u); c.td.crs = +m[1] % 360; c.td.spd = +m[2]; c.td.type = 'MOVING'; c.confirm = 'SAVE'; spClear(u);
  },
  L3(u) { if (u.cdu.p === 1) { const c = bullDraft(u); c.td.type = c.td.type === 'MOVING' ? 'FIXED' : 'MOVING'; c.confirm = 'SAVE'; } },
  R3(u) {
    if (u.cdu.p !== 1) return;
    const s = spTake(u); if (!/^-?\d{1,5}$/.test(s)) return invalid(u);
    const c = bullDraft(u); c.td.alt = +s; c.confirm = 'SAVE'; spClear(u);
  },
  L4(u) {
    if (!u.cdu.p) return;
    const s = spTake(u); if (!s) return;
    resolvePt(u, s, p => {
      const c = bullDraft(u);
      if (u.cdu.p === 1) c.td.refId = p.id; else c.bref = p.id;
      spClear(u);
    });
  },
  R4(u) {
    if (!u.cdu.p) return;
    const m = /^(\d{1,3})\/(\d{1,3}(?:\.\d)?)$/.exec(spTake(u)); if (!m || +m[1] > 360) return invalid(u);
    const c = bullDraft(u), refId = u.cdu.p === 1 ? c.td.refId : c.bref;
    const rp = refId && findPts(u, refId)[0]; if (!rp) return invalid(u);
    const pos = gDest(rp, toTrue(+m[1] % 360, rp), +m[2]);
    if (u.cdu.p === 1) { Object.assign(c.td, pos); c.td.rad = +m[1] % 360; c.td.dis = +m[2]; }
    else { Object.assign(c.bd, pos); if (!c.bd.id) c.bd.id = 'BULL'; c.brad = +m[1] % 360; c.bdis = +m[2]; }
    c.confirm = 'SAVE'; spClear(u);
  },
  L6(u) {
    const c = bullDraft(u);
    if (u.cdu.p === 0) return goPage(u, 'EFIS');
    if (c.confirm) { c.bd = null; c.td = null; c.confirm = null; bullDraft(u); return; } // CANCEL
    if (u.cdu.p === 1) { if (u.data.user.bullTgt) c.confirm = 'DELETE'; return; }
    goPage(u, 'INDEX');
  },
  R6(u) {
    const c = bullDraft(u); if (!c.confirm) return;
    if (c.confirm === 'DELETE') {
      if (u.cdu.p === 1) u.data.user.bullTgt = null; else u.data.user.bull = null;
    } else if (u.cdu.p === 1) {
      if (c.td.lat == null) return invalid(u);
      u.data.user.bullTgt = clone(c.td);
    } else {
      if (c.bd.lat == null) return invalid(u);
      u.data.user.bull = { id: c.bd.id || 'BULL', lat: c.bd.lat, lon: c.bd.lon };
    }
    c.confirm = null; c.bd = null; c.td = null; bullDraft(u);
  },
};

// ================= NEAREST =================
const NEAR_CATS = ['AIRPORT', 'VHF NAV', 'NDB', 'USER WPT', 'CUSTOM WPT'];
function nearList(u, cat, ref) {
  const src = cat === 0 ? NAVDB.airports : cat === 1 ? NAVDB.vhf : cat === 2 ? NAVDB.ndb : cat === 3 ? u.data.user.wpts : u.custom.wpts;
  const from = ref || S.ac;
  return src.map(p => ({ p, d: gDist(from, p), b: gBrg(from, p) })).filter(x => x.d <= 640).sort((a, b) => a.d - b.d).slice(0, 50);
}
PAGES.NEAREST = {
  render(G, u) {
    G.m(0, 'NEAREST', 'c'); G.r(0, '1/1', 'c');
    pl(G, 1, 'AIRPORT'); pl(G, 2, 'VHF NAV'); pl(G, 3, 'NDB'); pr(G, 1, 'USER WPTS'); pr(G, 2, 'CUSTOM WPTS');
  },
  L1: u => goPage(u, 'NEARL', 0, { cat: 0 }), L2: u => goPage(u, 'NEARL', 0, { cat: 1 }), L3: u => goPage(u, 'NEARL', 0, { cat: 2 }),
  R1: u => goPage(u, 'NEARL', 0, { cat: 3 }), R2: u => goPage(u, 'NEARL', 0, { cat: 4 }),
};
PAGES.NEARL = {
  per(u) { return u.cdu.ctx.cat === 0 ? 4 : 8; },
  list(u) {
    const c = u.cdu;
    if (!c.ctx.cache || S.simT - c.ctx.at > 10000 || c.ctx.at > S.simT) {
      c.ctx.cache = nearList(u, c.ctx.cat, c.ctx.refPt); c.ctx.at = S.simT;
    }
    if (!c.ctx.init && c.ctx.cache.length) { // first item reverse video + scratchpad
      c.ctx.init = true; c.ctx.sel = c.ctx.cache[0].p.id; c.sp = c.ctx.sel; c.del = false;
    }
    return c.ctx.cache;
  },
  n(u) { return Math.max(1, Math.ceil(this.list(u).length / this.per(u))); },
  render(G, u, p) {
    const L = this.list(u), per = this.per(u), cat = u.cdu.ctx.cat;
    G.m(0, 'NEAREST ' + NEAR_CATS[cat], 'c'); G.r(0, (p + 1) + '/' + this.n(u), 'c');
    if (!L.length) G.m(6, 'NONE WITHIN 640NM', 'w');
    if (cat === 0) {
      G.t(1, 0, 'ID      BRG/DIS', 'g', true); G.t(1, 16, 'NAME', 'g', true);
      for (let k = 0; k < 4; k++) {
        const x = L[p * 4 + k]; if (!x) break;
        const hl = u.cdu.ctx.sel === x.p.id;
        dat(G, k + 1, 'L', x.p.id, hl ? 'w' : 'g', false, hl);
        G.t(DR(k + 1), 8, dispCrs(x.b, S.ac) + '/' + fmtDist(x.d) + 'NM', 'w');
        G.t(DR(k + 1) + 1, 1, (x.p.name || '').substr(0, 15), 'g', true); // name under ID
      }
    } else {
      [0, 12].forEach(col => { G.t(1, col, 'ID', 'g', true); G.t(1, col + 5, 'BRG/DIS', 'g', true); });
      for (let k = 0; k < 8; k++) {
        const x = L[p * 8 + k]; if (!x) break;
        const col = k < 4 ? 0 : 12, row = DR((k % 4) + 1);
        const hl = u.cdu.ctx.sel === x.p.id;
        G.t(row, col, x.p.id.substr(0, 5), hl ? 'w' : 'g', false, hl);
        const v = dispCrs(x.b, S.ac).replace('°', '').replace('T', '') + '/' + (x.d < 10 ? x.d.toFixed(1) : Math.round(x.d));
        G.t(row, col + 12 - v.length, v, 'w', true);
      }
    }
    pl(G, 5, 'DIRECT-TO');
    lab(G, 5, 'R', 'REF ID '); dat(G, 5, 'R', u.cdu.ctx.refId || 'PPOS');
    pl(G, 6, 'NEAREST', 'c'); pr(G, 6, 'DES+SAR', 'c');
  },
  pick(u, idx) {
    const x = this.list(u)[idx]; if (!x) return;
    u.cdu.ctx.sel = x.p.id; u.cdu.sp = x.p.id; u.cdu.del = false;
  },
  L5(u) { // DIRECT-TO selected
    const id = u.cdu.ctx.sel; if (!id) return;
    resolvePt(u, id, p => {
      const rt = editRoute(u, u.data.act);
      const idx = rt.legs.findIndex((l, i) => i >= Math.max(rt.act, 0) && l.id === p.id);
      if (idx >= 0) directTo(u, rt, idx); else directTo(u, rt, -1, p);
      goPage(u, 'LEGS', 0, { ri: u.data.act });
    });
  },
  R5(u) { // REF ID: re-sort from reference (DELETE -> PPOS)
    const s = spTake(u), c = u.cdu.ctx;
    if (s === 'DELETE') { c.refId = null; c.refPt = null; c.cache = null; c.init = false; u.cdu.p = 0; return spClear(u); }
    if (!s) return;
    resolvePt(u, s, p => {
      c.refId = p.id; c.refPt = { lat: p.lat, lon: p.lon };
      c.cache = null; c.init = false; u.cdu.p = 0; spClear(u);
    });
  },
  L6: u => goPage(u, 'NEAREST'),
  R6: u => goPage(u, 'DESSAR', 0, { ref: u.cdu.ctx.sel || null }),
};
[1, 2, 3, 4].forEach(i => {
  PAGES.NEARL['L' + i] = u => PAGES.NEARL.pick(u, u.cdu.p * PAGES.NEARL.per(u) + i - 1);
  PAGES.NEARL['R' + i] = u => PAGES.NEARL.pick(u, u.cdu.ctx.cat === 0
    ? u.cdu.p * 4 + i - 1 : u.cdu.p * 8 + 4 + i - 1);
});

// ================= SETUP =================
// DISTANCE (NM/KM) and extra COORD grids are configuration options not
// enabled in this installation (book A-335); DATUM is selectable.
const DATUMS = ['WGS84', 'WGS72', 'NAD83', 'NAD27', 'ED50', 'OSGB36', 'TOKYO', 'AGD66', 'ARC1950', 'INDIAN', 'PULKOVO', 'CH1903'];
PAGES.SETUP = {
  render(G, u) {
    G.m(0, fmsName(u) + ' SETUP', 'c'); G.r(0, '1/1', 'c');
    lab(G, 1, 'L', ' DISPLAY'); dat(G, 1, 'L', AR + S.setup.mag, 'c');
    lab(G, 2, 'L', ' TIME'); dat(G, 2, 'L', AR + S.setup.time, 'c');
    lab(G, 2, 'R', 'OFFSET '); dat(G, 2, 'R', (S.setup.off >= 0 ? '+' : '') + S.setup.off.toFixed(1) + 'HRS');
    lab(G, 3, 'L', ' COORD'); dat(G, 3, 'L', AR + S.setup.coord, 'c');
    lab(G, 3, 'R', 'DATUM '); dat(G, 3, 'R', (S.setup.datum || 'WGS84') + AL);
    lab(G, 5, 'L', ' FMS OPERATION'); dat(G, 5, 'L', AR + (u.data.sync ? 'SYNCHRONIZED' : 'INDEPENDENT'), 'c');
    if (u.cdu.ctx.confirmSync) {
      G.m(LR(6), u.data.sync ? 'FORCE INDEPENDENT?' : 'SYNC ALL FMS WITH FMS' + u.n + '?', 'w', true);
      confirmRow(G, u.data.sync ? 'INDEPENDENT' : 'SYNC');
    } else { pl(G, 6, 'POS INIT', 'c'); pr(G, 6, 'ROUTE', 'c'); }
  },
  L1: u => { S.setup.mag = S.setup.mag === 'MAG' ? 'TRUE' : 'MAG'; },
  L2: u => { S.setup.time = S.setup.time === 'UTC' ? 'LOCAL' : 'UTC'; },
  R2(u) { // OFFSET: +/-12.0 hrs in 0.5 hr steps (book)
    const m = /^([+-]?)(\d{1,2}(?:\.\d)?)$/.exec(spTake(u));
    if (!m || +m[2] > 12 || (+m[2] * 2) % 1) return invalid(u);
    S.setup.off = (m[1] === '-' ? -1 : 1) * +m[2]; spClear(u);
  },
  L3: u => { S.setup.coord = S.setup.coord === 'LAT_LONG' ? 'UTM' : 'LAT_LONG'; },
  R3(u) {
    const s = spTake(u);
    if (s) { if (!DATUMS.includes(s)) return invalid(u); S.setup.datum = s; spClear(u); }
    else S.setup.datum = DATUMS[(DATUMS.indexOf(S.setup.datum || 'WGS84') + 1) % DATUMS.length];
  },
  L5: u => { u.cdu.ctx.confirmSync = true; },
  L6(u) { if (u.cdu.ctx.confirmSync) u.cdu.ctx.confirmSync = false; else goPage(u, 'POSINIT'); },
  // synchronization is prevented while any of these is active on either
  // FMS (book 3-34/3-35): hold entry/active, search, offset, approach or
  // missed approach phase, MOD in progress, FMS failure, user DB mismatch
  syncBlocked(u) {
    const o = other(u);
    if (S.fmsFail) return true;
    if (u.cdu.mod || o.cdu.mod || u.cdu.inact || o.cdu.inact) return true;
    if ((u.data.user.name || '') !== (o.data.user.name || '')) return true;
    return [u, o].some(x => {
      const rt = x.data.routes[x.data.act], to = rt.legs[rt.act];
      return rt.holdRun || rt.sarRun || rt.offset ||
        (to && (to.hold || to.sar)) ||
        (to && to.proc === 'APP') ||
        rt.legs.some((l, i) => i >= rt.act && l.via === 'MISSED APPR' && rt.act >= rt.legs.findIndex(k => k.role === 'MAP'));
    });
  },
  R6(u) {
    if (!u.cdu.ctx.confirmSync) return openRte(u);
    u.cdu.ctx.confirmSync = false;
    const o = other(u);
    if (u.data.sync) {
      storeSettings();
      u.data.sync = false;
      o.data = clone(u.data); o.data.sync = false; o.cdu.mod = null; o.cdu.inact = null;
      if (S._settingsUnit === o.n) { S._settingsUnit = 0; S._settingsData = null; }
      msgAll('INDEPENDENT OP');
    } else {
      if (this.syncBlocked(u)) { msg(u, '!UNABLE FMS-FMS SYNC'); return; }
      storeSettings();
      u.data.sync = true; o.data = u.data; o.cdu.mod = null; o.cdu.inact = null; o.cdu.pendAct = -1;
      // flight plan/settings/alerts of the commanding FMS override (3-32/3-33);
      // user-database sync takes a few seconds: !SYSTEM BUSY meanwhile
      S.syncBusyUntil = Date.now() + 2500;
      o.cdu.recall = clone(u.cdu.recall); o.cdu.unacked = u.cdu.unacked.slice();
      clearMsgAll('INDEPENDENT OP'); // removed only after CONFIRM (book)
      clearMsgAll('ACT RTE DISAGREE'); clearMsgAll('ACTIVE WPT DISAGREE');
    }
  },
};

// ================= MSG RECALL / MAINT MESSAGES =================
PAGES.RECALL = {
  list(u) {
    return u.cdu.recall.map(m => typeof m === 'string' ? { t: m, fmu: null } : m)
      .sort((a, b) => msgPrio(a.t) - msgPrio(b.t)); // highest priority at top (E-2)
  },
  n(u) { return Math.max(1, Math.ceil(this.list(u).length / 10)); },
  render(G, u, p) {
    G.m(0, 'MESSAGE RECALL', 'c'); G.r(0, (p + 1) + '/' + this.n(u), 'c');
    const list = this.list(u), page = list.slice(p * 10, p * 10 + 10);
    if (!list.length) G.t(3, 0, ' NO ACTIVE MESSAGES', 'w', true);
    const seen = u.cdu.recallSeen || u.cdu.unacked || [];
    page.forEach((m, i) => {
      // '*' = not yet acknowledged when the page was brought in view (E-2);
      // viewing acknowledges all, so the mark is the entry snapshot
      G.t(2 + i, 0, (seen.includes(m.t) ? '*' : ' ') + m.t, 'a', true);
      if (m.fmu) G.r(2 + i, String(m.fmu), 'a', true);
    });
    if (hasMaint(u)) pr(G, 6, 'MAINT MSG', 'c');
  },
  R6: u => hasMaint(u) && goPage(u, 'MAINTMSG'),
};
PAGES.MAINTMSG = {
  render(G, u) {
    G.t(0, 0, fmsName(u) + ' MAINT MESSAGES', 'c'); G.r(0, '1/1', 'c');
    const f = maintList(u);
    const seen = u.cdu.maintSeen || [];
    f.forEach((t, i) => {
      G.t(2 + i, 0, (seen.includes(t) ? '*' : ' ') + t, 'a', true);
      if (!u.data.sync) G.r(2 + i, String(u.n), 'a', true);
    });
    pl(G, 6, 'MSG RECALL', 'c');
  },
  L6: u => goPage(u, 'RECALL'),
};

// ================= WPT DATA =================
function wptTypeClass(p) {
  if (p.db === 'USER' && p.utype) return p.utype === 'VHF NAV' ? 'VORDME/' + (p.cls || 'C/H') : p.utype;
  if (p.kind === 'AIRPORT') return 'AIRPORT';
  if (p.kind === 'NDB') return 'NDB';
  if (p.kind === 'VORDME') return 'VORDME/' + (p.cls || 'C/H');
  if (p.kind === 'PLATFORM') return 'PLATFORM';
  return 'WAYPOINT';
}
PAGES.WPTDATA = {
  render(G, u) {
    G.m(0, 'WPT DATA', 'c'); G.r(0, '1/1', 'c');
    const p = u.cdu.ctx.pt;
    if (!p) { lab(G, 1, 'L', 'ID'); dat(G, 1, 'L', '-----'); }
    else {
      G.t(1, 0, p.id, 'w'); G.r(1, 'WPT POS', 'g', true);
      G.r(2, posStr(p), 'w', true);
      G.t(3, 0, 'BRG/DIS', 'g', true); G.t(3, 8, bdStr(S.ac, p), 'w', true);
      let y = 4;
      const row = (k, v) => { G.t(y, 1, k, 'g', true); G.t(y, 12, v, 'w', true); y++; };
      if (p.name) { G.t(y, 1, p.name.substr(0, 22), 'w'); y++; } // NAME (airport/platform)
      row('DATABASE', { NAV: 'NAVIGATION', CUSTOM: 'CUSTOM', USER: 'USER', TEMP: 'TEMPORARY' }[p.db] || p.db);
      if (p.region || p.db === 'NAV') row('REGION', (p.region || 'LL') === 'LL' ? 'MES LL' : 'EUR ' + p.region);
      row('TYPE/CLASS', wptTypeClass(p));
      if (p.type === 'MOVING') row('TK/GS', dispCrs(p.crs || 0, p) + '/' + (p.spd || 0) + 'KT');
      if (p.elev != null && (p.kind === 'AIRPORT' || p.kind === 'VORDME' || p.utype === 'PLATFORM' || p.utype === 'AIRPORT'))
        row('ELEVATION', (p.elev >= 0 ? '+' : '') + p.elev + 'FT');
      if (p.chan) row('CHAN', p.chan);
      if (p.freq && p.kind === 'VORDME') row('FREQ', p.freq + 'MHZ'); // FREQ (MHz) VHF only
      const v = p.declin != null ? p.declin : magVar(p.lat, p.lon);
      if (p.kind === 'VORDME') row('DECLIN', (v >= 0 ? 'E' : 'W') + pad(Math.abs(Math.round(v)), 3) + '°');
      else row('MAGVAR', (v >= 0 ? 'E' : 'W') + pad(Math.abs(Math.round(v)), 3) + '°');
    }
    if (u.cdu.ctx.confirm) confirmRow(G, 'DELETE');
    else {
      pl(G, 6, p && p.db === 'USER' ? 'EDT/NEW WPT' : 'NEW USER WPT', 'c');
      pr(G, 6, 'DES+SAR', 'c');
    }
  },
  L1(u) {
    const s = spTake(u), p = u.cdu.ctx.pt;
    if (!s) { if (p) { u.cdu.sp = p.id; u.cdu.del = false; } return; } // copy ID
    if (s === 'DELETE') { if (p && p.db === 'USER') u.cdu.ctx.confirm = true; spClear(u); return; }
    resolvePt(u, s, q => { spClear(u); goPage(u, 'WPTDATA', 0, { pt: q }); });
  },
  R1(u) { const p = u.cdu.ctx.pt; if (p) { u.cdu.sp = spPos(p); u.cdu.del = false; } }, // copy POS
  L6(u) {
    const c = u.cdu.ctx;
    if (c.confirm) { c.confirm = false; return; } // CANCEL
    if (c.pt && c.pt.db === 'USER') goPage(u, 'NEWWPT', 0, { editId: c.pt.id });
    else goPage(u, 'NEWWPT', 0, {});
  },
  R6(u) {
    const c = u.cdu.ctx;
    if (c.confirm) { // DELETE? CONFIRM
      u.data.user.wpts = u.data.user.wpts.filter(w => w.id !== c.pt.id);
      c.pt = null; c.confirm = false; return;
    }
    goPage(u, 'DESSAR', 0, { ref: c.pt ? c.pt.id : null }); // point -> REF ID
  },
};

// ================= WPT LISTS / USER WPT LIST / PREDEF =================
PAGES.WPTLISTS = {
  render(G, u) {
    G.m(0, 'WPT LISTS', 'c'); G.r(0, '1/1', 'c');
    pl(G, 1, 'USER WPT'); pl(G, 3, 'PREDEF WPT'); pl(G, 6, 'NEW USER WPT', 'c');
  },
  L1: u => goPage(u, 'WLIST'), L3: u => goPage(u, 'PREDEF'),
  L6: u => goPage(u, 'NEWWPT', 0, {}),
};
PAGES.WLIST = {
  list(u) { return u.data.user.wpts.slice().sort((a, b) => a.id < b.id ? -1 : 1); },
  n(u) { return Math.max(1, Math.ceil(this.list(u).length / 10)); },
  render(G, u, p) {
    const L = this.list(u);
    G.m(0, 'USER WPT LIST', 'c'); G.r(0, (p + 1) + '/' + this.n(u), 'c');
    G.t(1, 6, 'DIS NM', 'g', true); G.t(1, 18, 'DIS NM', 'g', true);
    if (!L.length) G.m(5, 'NO WAYPOINTS', 'w');
    for (let k = 0; k < 5; k++) {
      [0, 1].forEach(s => {
        const w = L[p * 10 + k * 2 + s]; if (!w) return;
        const col = s * 12;
        G.t(DR(k + 1), col, w.id, 'w');
        G.t(DR(k + 1), col + 6, fmtDist(gDist(S.ac, w)), 'w', true);
        if (w.type === 'MOVING') G.t(DR(k + 1) + 1, col, 'MOV', 'k', true, true);
      });
    }
    if (u.cdu.ctx.confirm) confirmRow(G, u.cdu.ctx.confirm);
    else { pl(G, 6, 'NEW USER WPT', 'c'); pr(G, 6, 'DEL ALL'); }
  },
  pick(u, idx) {
    const w = this.list(u)[idx]; if (!w) return;
    if (u.cdu.del) { u.cdu.ctx.confirm = 'DELETE'; u.cdu.ctx.delId = w.id; spClear(u); return; }
    goPage(u, 'WPTDATA', 0, { pt: Object.assign({}, w) });
  },
  L6(u) { if (u.cdu.ctx.confirm) { u.cdu.ctx.confirm = null; return; } goPage(u, 'NEWWPT', 0, {}); },
  R6(u) {
    const c = u.cdu.ctx;
    if (!c.confirm) { c.confirm = 'DELETE ALL'; c.delId = null; return; }
    if (c.delId) u.data.user.wpts = u.data.user.wpts.filter(w => w.id !== c.delId);
    else u.data.user.wpts = [];
    c.confirm = null; c.delId = null;
  },
};
[1, 2, 3, 4, 5].forEach(i => {
  PAGES.WLIST['L' + i] = u => PAGES.WLIST.pick(u, u.cdu.p * 10 + (i - 1) * 2);
  PAGES.WLIST['R' + i] = u => PAGES.WLIST.pick(u, u.cdu.p * 10 + (i - 1) * 2 + 1);
});
PAGES.PREDEF = {
  n: () => 2,
  rows(u) {
    const rt = u.data.routes[u.data.act], to = rt.legs[rt.act];
    const sar = rt.legs.find(l => l.sar), pd = S.predef || {};
    return u.cdu.p === 0 ? [
      ['FMS POS ' + navMode(), S.ac], ['TO WAYPOINT', to && !to.disco ? to : null],
      ['SAR ORIGIN', sar || null], ['LAST DMAP POS', pd.dmapPos || null], ['DMAP CENTER', pd.dmapCenter || null],
    ] : [
      ['MARK ON TOP', pd.mark || null], ['LAST MARK', pd.lastMark || null],
      ['BULLS EYE', u.data.user.bull || null], ['BULL TGT', u.data.user.bullTgt && u.data.user.bullTgt.lat != null ? u.data.user.bullTgt : null],
      ['LAST JOYSTICK', pd.joystick || null],
    ];
  },
  render(G, u, p) {
    G.m(0, 'PREDEF WPT', 'c'); G.r(0, (p + 1) + '/2', 'c');
    this.rows(u).forEach(([k, v], i) => {
      lab(G, i + 1, 'L', ' ' + k);
      if (v && v.t) G.r(LR(i + 1), fmtZ(v.t) + ' ', 'g', true); // time of applicability
      dat(G, i + 1, 'L', v ? ' ' + posStr(v) : ' ----------------', 'w', true);
    });
    if (p === 1) { pl(G, 5, 'UPDATE POS', 'c'); pr(G, 5, 'MARK', 'c'); }
    pl(G, 6, 'NEW USER WPT', 'c'); pr(G, 6, 'DES+SAR', 'c');
  },
  L5(u) { if (u.cdu.p === 1) goPage(u, 'POSINIT', 0, {}); }, // UPDATE POS (11-31)
  R5(u) { if (u.cdu.p === 1) markOnTop(u); }, // <MARK> resamples ONTOP
  L6(u) { // most recent position -> USER WPT creation (11-33)
    const rows = this.rows(u).map(r => r[1]).filter(v => v && v.lat != null);
    const v = rows.sort((a, b) => (b.t || 0) - (a.t || 0))[0];
    goPage(u, 'NEWWPT', 0, v ? { prefillPos: { lat: v.lat, lon: v.lon } } : {});
  },
  R6(u) { // DES+SAR with MARK ON TOP in REF ID when on 2/2 (11-38)
    const pd = S.predef || {};
    goPage(u, 'DESSAR', 0, u.cdu.p === 1 && pd.mark ? { ref: 'ONTOP' } : {});
  },
};
[1, 2, 3, 4].forEach(i => {
  // right LSK copies the position to the scratchpad (book 11-33)
  PAGES.PREDEF['R' + i] = u => {
    const v = PAGES.PREDEF.rows(u)[i - 1][1];
    if (v) { u.cdu.sp = spPos(v); u.cdu.del = false; }
  };
});

// ================= USER WPT 1/2 + 2/2 =================
function uwDraft(u) {
  const c = u.cdu.ctx;
  if (!c.d) {
    const ex = c.editId && u.data.user.wpts.find(w => w.id === c.editId);
    c.d = ex ? { id: ex.id, pos: { lat: ex.lat, lon: ex.lon }, type: ex.type || 'FIXED',
        crs: ex.crs != null ? Math.round(norm360(ex.crs - (S.setup.mag === 'MAG' ? magVar(ex.lat, ex.lon) : 0))) : null,
        spd: ex.spd || null, refId: null, rad: null, dis: null, utype: ex.utype || 'WAYPOINT',
        region: ex.region || null, cls: ex.cls || null, chan: ex.chan || null,
        declin: ex.declin != null ? ex.declin : null, elev: ex.elev != null ? ex.elev : null, existing: ex.id }
      : { id: c.prefillId || null, pos: c.prefillPos || null, type: 'FIXED', crs: null, spd: null,
          refId: c.prefillRef || null, rad: null, dis: null, utype: 'WAYPOINT',
          region: null, cls: null, chan: null, declin: null, elev: null, existing: null };
    c.dirty = !!(c.prefillPos && c.prefillId);
  }
  return c;
}
const uwReady = d => !!(d.id && d.pos && (d.utype !== 'AIRPORT' || d.elev != null));
PAGES.NEWWPT = {
  n: () => 2,
  render(G, u, p) {
    G.m(0, 'USER WPT', 'c'); G.r(0, (p + 1) + '/2', 'c');
    const c = uwDraft(u), d = c.d;
    if (p) G.m(1, 'FREE= ' + userFree(u), 'g', true); else G.r(1, 'FREE= ' + userFree(u), 'g', true);
    if (p === 0) {
      lab(G, 1, 'L', ' ID/POS');
      dat(G, 1, 'L', d.id || '-----'); dat(G, 1, 'R', d.pos ? posStr(d.pos) : '----------------', 'w', true);
      lab(G, 2, 'L', ' BRG/DIS'); dat(G, 2, 'L', d.pos ? bdStr(S.ac, d.pos) : '---°/---.-NM');
      lab(G, 2, 'R', 'TK/GS ');
      dat(G, 2, 'R', d.crs != null ? pad(d.crs, 3) + (S.setup.mag === 'MAG' ? '°' : 'T') + '/' + (d.spd || 0) + 'KT' : '---°/---KT');
      lab(G, 3, 'L', ' TYPE'); dat(G, 3, 'L', AR + d.type, 'c');
      lab(G, 4, 'L', ' REF WPT ID'); lab(G, 4, 'R', 'RAD/DIS ');
      dat(G, 4, 'L', d.refId || '-----');
      dat(G, 4, 'R', d.rad != null ? pad(d.rad, 3) + '°/' + d.dis.toFixed(1) + 'NM' : '---°/---.-NM');
      lab(G, 5, 'L', ' REF WPT POS');
      const rp = d.refId && findPts(u, d.refId)[0];
      dat(G, 5, 'L', rp ? posStr(rp) : '----------------', 'w', true);
    } else {
      lab(G, 1, 'L', ' ID'); lab(G, 1, 'R', 'TYPE ');
      dat(G, 1, 'L', d.id || '-----'); dat(G, 1, 'R', d.utype + AL, 'c');
      lab(G, 2, 'L', ' REGION'); dat(G, 2, 'L', d.region || '-----');
      lab(G, 2, 'R', 'CLASS '); dat(G, 2, 'R', d.cls || '---');
      lab(G, 3, 'L', ' CHAN'); dat(G, 3, 'L', d.chan || '----');
      lab(G, 3, 'R', 'DECLIN ');
      dat(G, 3, 'R', d.declin != null ? (d.declin >= 0 ? 'E' : 'W') + pad(Math.abs(d.declin), 3) + '°' : '----°');
      lab(G, 5, 'R', 'ELEVATION '); dat(G, 5, 'R', d.elev != null ? d.elev + 'FT' : '-----FT');
    }
    if (c.confirm) confirmRow(G, c.confirm);
    else if (c.dirty && uwReady(d)) confirmRow(G, 'SAVE');
    else if (p === 0) { pl(G, 6, 'WPT DATA', 'c'); pr(G, 6, 'WPT LIST', 'c'); }
    else { pl(G, 6, 'WPT DATA', 'c'); pr(G, 6, 'DELETE ALL'); }
  },
  L1(u) {
    const c = uwDraft(u), s = spTake(u);
    if (u.cdu.p) return;
    if (!/^[A-Z0-9]{1,5}$/.test(s)) return invalid(u);
    const ex = u.data.user.wpts.find(w => w.id === s);
    if (ex && s !== c.d.existing) { c.editId = s; c.d = null; uwDraft(u); spClear(u); return; } // load for edit
    if (findPts(u, s).some(p => p.db !== 'USER')) msg(u, '!DUPLICATE WAYPOINT'); // allowed, advisory
    c.d.id = s; c.dirty = true; spClear(u);
  },
  R1(u) {
    const c = uwDraft(u);
    if (u.cdu.p) { const o = ['WAYPOINT', 'AIRPORT', 'VHF NAV', 'TACAN', 'PLATFORM'];
      c.d.utype = o[(o.indexOf(c.d.utype) + 1) % o.length]; c.dirty = true; return; }
    const p = parseLatLon(spTake(u)); if (!p) return invalid(u);
    c.d.pos = p; c.dirty = true; spClear(u);
  },
  L2(u) {
    const c = uwDraft(u);
    if (u.cdu.p) { const s = spTake(u); if (!/^[A-Z]{2}(\/[A-Z]{2})?$/.test(s)) return invalid(u);
      c.d.region = s; c.dirty = true; return spClear(u); }
    const m = /^(\d{1,3})\/(\d{1,3}(?:\.\d)?)$/.exec(spTake(u)); // BRG/DIS from PPOS
    if (!m || +m[1] > 360) return invalid(u);
    c.d.pos = gDest(S.ac, toTrue(+m[1] % 360, S.ac), +m[2]); c.dirty = true; spClear(u);
  },
  R2(u) {
    const c = uwDraft(u);
    if (u.cdu.p) { const s = spTake(u); if (!/^[A-Z]\/[A-Z]$/.test(s)) return invalid(u);
      c.d.cls = s; c.dirty = true; return spClear(u); }
    const m = /^(\d{1,3})\/(\d{1,3})$/.exec(spTake(u)); if (!m || +m[1] > 360) return invalid(u);
    c.d.crs = +m[1] % 360; c.d.spd = +m[2]; c.d.type = 'MOVING'; c.dirty = true; spClear(u);
  },
  L3(u) {
    const c = uwDraft(u);
    if (u.cdu.p) { const s = spTake(u); if (!/^\d{1,3}[XY]$/.test(s)) return invalid(u);
      c.d.chan = s; c.dirty = true; return spClear(u); }
    c.d.type = c.d.type === 'MOVING' ? 'FIXED' : 'MOVING'; c.dirty = true;
  },
  R3(u) {
    if (!u.cdu.p) return;
    const m = /^([EW])(\d{1,3})$/.exec(spTake(u)); if (!m) return invalid(u);
    const c = uwDraft(u); c.d.declin = (+m[2]) * (m[1] === 'W' ? -1 : 1); c.dirty = true; spClear(u);
  },
  L4(u) {
    if (u.cdu.p) return;
    const s = spTake(u); if (!s) return;
    resolvePt(u, s, p => { const c = uwDraft(u); c.d.refId = p.id; spClear(u); });
  },
  R4(u) {
    if (u.cdu.p) return;
    const m = /^(\d{1,3})\/(\d{1,3}(?:\.\d)?)$/.exec(spTake(u)); if (!m || +m[1] > 360) return invalid(u);
    const c = uwDraft(u), rp = c.d.refId && findPts(u, c.d.refId)[0];
    if (!rp) return invalid(u);
    c.d.pos = gDest(rp, toTrue(+m[1] % 360, rp), +m[2]);
    c.d.rad = +m[1] % 360; c.d.dis = +m[2]; c.dirty = true; spClear(u);
  },
  R5(u) {
    if (!u.cdu.p) return;
    const s = spTake(u); if (!/^-?\d{1,5}$/.test(s)) return invalid(u);
    const c = uwDraft(u); c.d.elev = +s; c.dirty = true; spClear(u);
  },
  L6(u) {
    const c = uwDraft(u);
    if (c.confirm || (c.dirty && uwReady(c.d))) { // CANCEL: revert draft
      c.confirm = null; c.d = null; c.dirty = false; uwDraft(u); return;
    }
    goPage(u, 'WPTDATA', 0, c.d.existing ? { pt: Object.assign({}, u.data.user.wpts.find(w => w.id === c.d.existing)) } : {});
  },
  R6(u) {
    const c = uwDraft(u), d = c.d;
    if (c.confirm === 'DELETE ALL') { u.data.user.wpts = []; c.confirm = null; c.d = null; c.editId = null; uwDraft(u); return; }
    if (!(c.dirty && uwReady(d))) {
      if (u.cdu.p) { c.confirm = 'DELETE ALL'; return; }
      return goPage(u, 'WLIST');
    }
    const W = u.data.user.wpts;
    if (!d.existing && W.length >= 460) return msg(u, '!USER DATABASE FULL');
    const w = { id: d.id, lat: d.pos.lat, lon: d.pos.lon, db: 'USER', type: d.type, utype: d.utype,
      kind: d.utype === 'AIRPORT' ? 'AIRPORT' : (d.utype === 'VHF NAV' || d.utype === 'TACAN') ? 'VORDME' : 'WPT',
      region: d.region ? d.region.split('/')[0] : undefined, cls: d.cls || undefined,
      chan: d.chan || undefined, declin: d.declin != null ? d.declin : undefined,
      elev: d.elev != null ? d.elev : undefined };
    if (d.type === 'MOVING' && d.crs != null) { w.crs = toTrue(d.crs, w); w.spd = d.spd || 0; }
    const i = W.findIndex(x => x.id === d.existing);
    if (i >= 0) W[i] = w; else W.push(w);
    u.cdu.sp = w.id; u.cdu.del = false;
    goPage(u, 'WPTDATA', 0, { pt: Object.assign({}, w) });
  },
};

// ================= VNAV APPR =================
PAGES.VNAV = {
  render(G, u) {
    const rt = u.data.routes[u.data.act];
    const dest = rt.dest && findAirport(rt.dest);
    const faf = dest && rt.legs.filter(l => !l.disco && l.id !== dest.id).slice(-1)[0];
    if (u.cdu.mod) { G.t(0, 0, 'MOD', 'c', false, true); G.t(0, 4, 'VNAV ' + (dest ? dest.id : 'APPR'), 'c'); }
    else G.m(0, dest ? 'ACT VNAV ' + dest.id : 'VNAV APPR', 'c');
    G.r(0, '1/1', 'c');
    const c = Object.assign({}, rt.vnav, u.cdu.mod && u.cdu.mod.vnav, u.cdu.ctx), vpa = c.vpa || 3.0;
    lab(G, 1, 'L', ' ALT'); G.t(LR(1), 9, 'MINIMA', 'g', true); lab(G, 1, 'R', 'MDA-DA ');
    dat(G, 1, 'L', S.gpsFail ? 'BARO' : 'GNSS'); G.t(DR(1), 9, 'LNAV/VNAV', 'w', true);
    dat(G, 1, 'R', dest ? String(c.mda != null ? c.mda : dest.elev + 200) : '-----');
    const leg = (i, id, tag, pt) => {
      lab(G, i, 'L', ' ' + (pt ? dispCrs(gBrg(S.ac, pt), S.ac) : '---°') + '  ' +
        (pt ? fmtDist(gDist(S.ac, pt)) + 'NM' : '---.-NM') + '  -' + vpa.toFixed(2) + '°');
      dat(G, i, 'L', id); G.t(DR(i), 9, tag, 'w', true);
      dat(G, i, 'R', pt && pt.alt ? String(pt.alt).replace(/[AB]$/, '') : dest ? String(dest.elev) : '-----');
    };
    leg(2, faf ? faf.id : '-----', 'FAF', faf);
    leg(3, dest ? dest.id : '-----', '/OMAP', dest);
    lab(G, 4, 'L', ' MAG WIND'); G.t(LR(4), 11, 'GS', 'g', true); lab(G, 4, 'R', 'VDEV ');
    const wdir = norm360(S.wind.dir - (S.setup.mag === 'MAG' ? magVar(S.ac.lat, S.ac.lon) : 0));
    dat(G, 4, 'L', AR + pad(Math.round(wdir), 3) + '°/' + S.wind.spd + 'KT', 'c');
    G.t(DR(4), 11, Math.round(S.ac.gs) + 'KT', 'w');
    let vdev = '-----';
    if (dest && !S.ac.onGnd) vdev = String(Math.round(S.ac.alt - (dest.elev + Math.tan(vpa * D2R) * gDist(S.ac, dest) * 6076)));
    dat(G, 4, 'R', vdev);
    lab(G, 5, 'L', ' TEMP'); G.t(LR(5), 9, 'QNH', 'g', true); lab(G, 5, 'R', 'TGT VS ');
    dat(G, 5, 'L', c.temp != null ? c.temp + '°C' : '---°C');
    G.t(DR(5), 9, c.qnh || '----', 'w');
    dat(G, 5, 'R', S.ac.gs > 30 ? Math.round(-S.ac.gs * Math.tan(vpa * D2R) * 101.27) + 'FPM' : '-----FPM');
    if (u.cdu.mod) G.t(DR(6), 0, AL + 'ERASE', 'k'); else pl(G, 6, 'INIT/REF', 'c');
  },
  edit(u, fn) { const rt = editRoute(u, u.data.act); rt.vnav = rt.vnav || {}; fn(rt.vnav); spClear(u); }, // VNAV change = MOD+EXEC (2-16)
  R1(u) { const s = spTake(u); if (!/^\d{1,5}$/.test(s)) return invalid(u); this.edit(u, v => v.mda = +s); },
  L4(u) { const m = /^(\d{1,3})\/(\d{1,3})$/.exec(spTake(u)); if (!m || +m[1] > 360) return invalid(u);
    S.wind = { dir: toTrue(+m[1] % 360, S.ac), spd: +m[2] }; spClear(u); },
  L5(u) { const s = spTake(u); if (!/^-?\d{1,2}$/.test(s)) return invalid(u); this.edit(u, v => v.temp = +s); },
  L6: u => u.cdu.mod ? erase(u) : goPage(u, 'INDEX', 1),
};
PAGES.VNAV.R5 = u => { const s = spTake(u); if (!/^\d{3,4}$/.test(s)) return invalid(u); PAGES.VNAV.edit(u, v => v.qnh = s); };

// ================= MISSION / RADAR ID X-REF =================
function missionState() {
  if (!S.flags.mission) {
    const mk = (brg, d) => Object.assign(gDest(S.ac, brg, d), { t: S.simT });
    S.flags.mission = { st: 'REQUESTED', busy: false, radar: mk(40, 25), atos: mk(120, 40) };
  }
  return S.flags.mission;
}
PAGES.MISSION = {
  render(G, u) {
    const m = missionState();
    G.m(0, 'MISSION', 'c'); G.r(0, '1/1', 'c');
    lab(G, 1, 'L', ' RADAR TARGET'); G.r(LR(1), fmtZ(m.radar.t), 'w', true);
    dat(G, 1, 'L', ' ' + posStr(m.radar), 'w', true);
    lab(G, 2, 'L', ' ATOS TARGET'); G.r(LR(2), fmtZ(m.atos.t), 'w', true);
    dat(G, 2, 'L', ' ' + posStr(m.atos), 'k', true, true); // latest: reverse video
    lab(G, 3, 'L', '  ATOS TRANSFER STATUS');
    dat(G, 3, 'L', m.unit && m.unit !== u.n && m.busy ? 'IDLE' : m.st);
    if (m.st === 'REQUESTED' && !m.busy) pr(G, 3, 'START');
    pl(G, 5, 'RADAR ID X-REF');
    pl(G, 6, 'NEW USER WPT'); pr(G, 6, 'DES+SAR');
  },
  L1(u) { u.cdu.sp = spPos(missionState().radar); u.cdu.del = false; },
  L2(u) { u.cdu.sp = spPos(missionState().atos); u.cdu.del = false; },
  R3(u) {
    const m = missionState();
    if (m.st !== 'REQUESTED' || m.busy) return;
    if (u.cdu.mod) return msg(u, '!MOD IN PROGRESS');
    m.st = 'IN PROGRESS'; m.busy = true; m.unit = u.n; m.t0 = Date.now();
  },
  L5: u => goPage(u, 'RADARX'),
  L6(u) { const m = missionState(); goPage(u, 'NEWWPT', 0, { prefillPos: { lat: m.atos.lat, lon: m.atos.lon }, prefillRef: 'ATOS' }); },
  R6(u) { // temp waypoint from latest target -> REF ID
    const m = missionState(), id = tempName(u, 'ATO');
    S.tempWpts = S.tempWpts || [];
    S.tempWpts.push({ id, lat: m.atos.lat, lon: m.atos.lon, kind: 'WPT', db: 'TEMP' });
    goPage(u, 'DESSAR', 0, { ref: id });
  },
};
PAGES.RADARX = {
  render(G, u) {
    G.m(0, 'RADAR ID X-REF', 'c'); G.r(0, '1/1', 'c');
    G.t(1, 8, 'EFIS', 'g', true); G.r(1, 'RADAR', 'g', true);
    const rt = u.data.routes[u.data.act], legs = rt.legs.filter(l => !l.disco);
    const from = rt.from && rt.from.id ? rt.from.id : '( )';
    const rows = [['FROM', from], ['TO', legs[Math.max(rt.act, 0)] ? legs[Math.max(rt.act, 0)].id : '( )'],
      ['NEXT', legs[Math.max(rt.act, 0) + 1] ? legs[Math.max(rt.act, 0) + 1].id : '( )']];
    legs.slice(Math.max(rt.act, 0) + 2, Math.max(rt.act, 0) + 5).forEach(l => rows.push(['', l.id]));
    rows.slice(0, 5).forEach((r, i) => {
      lab(G, i + 1, 'L', ' ' + r[0]); G.t(DR(i + 1), 8, r[1], 'w'); dat(G, i + 1, 'R', String(i));
    });
    pr(G, 6, 'MISSION', 'c');
  },
  R6: u => goPage(u, 'MISSION'),
};

// ================= NAV STATUS =================
function navFields(u, sub, p) {
  const ac = S.ac, tkgs = dispCrs(ac.trk, ac) + '/' + Math.round(ac.gs) + 'KT';
  const pos = ['POSITION', posStr(ac)], utc = ['UTC/DATE', fmtZ(S.simT) + ' ' + fmtDate(S.simT)];
  const navT = ['NAV TIME', fmtDur((S.simT - S.navT0) / 1000)];
  if (sub === 'GPS') {
    if (S.milciv === 'MIL') return p ? [['VERT SPD', '0FPM'], ['SAT VIS/TRK', S.gpsFail ? '0/0' : '11/9'], ['SERVICE', S.gpsFail ? 'NONE' : 'PPS'], utc]
      : [pos, ['MODE', S.gpsFail ? 'FAIL' : 'HYB GPS SEL'], ['TK/GS', tkgs], ['HOR ACCURACY', S.gpsFail ? '-.--NM' : '0.01NM'], ['MSL ALT', Math.round(ac.alt) + 'FT']];
    return p ? [['TK/GS', tkgs], ['SERVICE', S.gpsFail ? 'NONE' : 'SPS'], ['KEY STATUS', 'VALID'], utc]
      : [['OP MODE', S.gpsFail ? 'FAIL' : '3D NAV'], ['SAT VIS/TRK', S.gpsFail ? '0/0' : '11/9'],
         ['HOR FOM/DOP', S.gpsFail ? '-/-' : '1/1.2'], ['VER FOM/DOP', S.gpsFail ? '-/-' : '1/1.8'], pos];
  }
  if (sub === 'INS/GPS' || sub === 'INS/DVS') return p
    ? [['VERT SPD', '0FPM'], navT, utc]
    : [pos, ['MODE', S.gpsFail ? 'INS ONLY' : 'HYB GPS SEL'], ['HOR ACCURACY', S.anp.toFixed(2) + 'NM'],
       ['TK/GS', tkgs + '  ALT ' + Math.round(ac.alt) + 'FT']];
  if (sub === 'INS') return [['MODE', 'NAVIGATION'], ['HDG/DA  PITCH/ROLL', dispCrs(ac.hdg, ac) + '/L0  D0.0°/R0.0°'],
    pos, ['ACCURACY', (0.03 + (S.gpsFail ? S.anp : 0)).toFixed(2) + 'NM  TK/GS ' + tkgs],
    ['ALT', Math.round(ac.alt) + 'FT  NAV TIME ' + fmtDur((S.simT - S.navT0) / 1000)]];
  if (sub === 'DME') return NAVDB.vhf.slice().sort((a, b) => gDist(ac, a) - gDist(ac, b)).slice(0, 5)
    .map(s => [s.id + ' ' + s.freq, fmtDist(gDist(ac, s)) + 'NM' + ((S.deselect || []).includes(s.id) ? ' INHIB' : '')]);
  if (sub === 'VOR/DME/TCN') { const s = NAVDB.vhf.slice().sort((a, b) => gDist(ac, a) - gDist(ac, b))[0];
    return [['STATION', s.id], ['FREQ', s.freq + 'MHZ'], ['BRG/DIS', bdStr(ac, s)], ['MODE', 'VOR/DME']]; }
  if (sub === 'DVS') return [['MODE', 'NAV'], ['TK/GS', tkgs], pos, ['ACCURACY', '0.10NM']];
  if (sub === 'PREDICT RAIM') return [['REQ TIME', fmtZ(S.simT)], ['DURATION', '30MIN'],
    ['RAIM', S.gpsFail ? 'UNAVAILABLE' : 'AVAILABLE'], ['HOR LIMIT', '0.30NM']];
  if (sub === 'PREDICT MINIMA') return [['REQ TIME', fmtZ(S.simT)],
    ['MINIMA', S.gpsFail ? 'LNAV' : 'LNAV/VNAV'], ['MDA-DA', '200FT']];
  return [];
}
PAGES.NAVSTAT = {
  n(u) { const s = u.cdu.ctx.sub; return s === 'GPS' || s === 'INS/GPS' || s === 'INS/DVS' ? 2 : 1; },
  render(G, u, p) {
    const sub = u.cdu.ctx.sub;
    if (!sub) {
      G.m(0, 'NAV STATUS INDEX', 'c'); G.r(0, '1/1', 'c');
      pl(G, 1, 'PREDICT RAIM'); pr(G, 1, 'GPS');
      pl(G, 2, 'PREDICT MINIMA'); pr(G, 2, 'DME');
      pl(G, 3, 'DVS'); pr(G, 3, 'VOR/DME/TCN');
      pl(G, 4, 'INS/GPS'); pr(G, 4, 'INS');
      pl(G, 5, 'INS/DVS'); pr(G, 6, 'DESELECT');
      return;
    }
    G.m(0, sub + ' STATUS', 'c'); G.r(0, (p + 1) + '/' + this.n(u), 'c');
    navFields(u, sub, p).slice(0, 5).forEach(([k, v], i) => {
      lab(G, i + 1, 'L', ' ' + k); dat(G, i + 1, 'L', ' ' + v, 'w', v.length > 14);
    });
    if ((sub === 'INS/GPS' || sub === 'INS/DVS') && !p) {
      lab(G, 5, 'L', ' HYBRIDIZATION'); // row 5 fields above stop at 4 for these
      dat(G, 5, 'L', AR + (S.hybrid ? 'ON' : 'OFF'), 'c');
    }
    pl(G, 6, 'NAV STATUS', 'c');
  },
  go(u, sub) { if (!u.cdu.ctx.sub) { u.cdu.ctx.sub = sub; u.cdu.p = 0; } },
  L1(u) { this.go(u, 'PREDICT RAIM'); }, R1(u) { this.go(u, 'GPS'); },
  L2(u) { this.go(u, 'PREDICT MINIMA'); }, R2(u) { this.go(u, 'DME'); },
  L3(u) { this.go(u, 'DVS'); }, R3(u) { this.go(u, 'VOR/DME/TCN'); },
  L4(u) { this.go(u, 'INS/GPS'); }, R4(u) { this.go(u, 'INS'); },
  L5(u) { if (!u.cdu.ctx.sub) this.go(u, 'INS/DVS');
    else if ((u.cdu.ctx.sub === 'INS/GPS' || u.cdu.ctx.sub === 'INS/DVS') && !u.cdu.p) S.hybrid = !S.hybrid; },
  R6(u) { if (!u.cdu.ctx.sub) goPage(u, 'DESELECT'); },
  L6(u) { if (u.cdu.ctx.sub) { u.cdu.ctx.sub = null; u.cdu.p = 0; } },
};
PAGES.DESELECT = {
  n: () => Math.ceil(NAVDB.vhf.length / 5),
  render(G, u, p) {
    G.m(0, 'DESELECT', 'c'); G.r(0, (p + 1) + '/' + this.n(u), 'c');
    NAVDB.vhf.slice(p * 5, p * 5 + 5).forEach((s, i) => {
      lab(G, i + 1, 'L', ' ' + s.id + ' ' + s.freq);
      dat(G, i + 1, 'L', AR + ((S.deselect || []).includes(s.id) ? 'OFF' : 'ON'), 'c');
      dat(G, i + 1, 'R', fmtDist(gDist(S.ac, s)) + 'NM');
    });
    pl(G, 6, 'NAV STATUS', 'c');
  },
  L6: u => goPage(u, 'NAVSTAT'),
};
[1, 2, 3, 4, 5].forEach(i => {
  PAGES.DESELECT['L' + i] = u => {
    const s = NAVDB.vhf[u.cdu.p * 5 + i - 1]; if (!s) return;
    S.deselect = S.deselect || [];
    const j = S.deselect.indexOf(s.id);
    if (j >= 0) S.deselect.splice(j, 1); else S.deselect.push(s.id);
  };
});

// ================= DES + SAR =================
// Configuration (verify vs CFG): CARP + TACTICAL APPR + SAR + TACT DTO (TYPE 2)
// configured, MARK key configured, TACT key and HOVER not configured (FIX
// installation, part 2) - hence DES+SAR 1/4..4/4, no HOVER> prompt, title
// DES+SAR (not TACTICAL), no MARK ON TOP prompt on INDEX (MARK key instead).
const degSuf = () => S.setup.mag === 'MAG' ? '°' : 'T';
const radDisStr = rd => rd ? pad(rd.r, 3) + degSuf() + '/' + rd.d.toFixed(1) + 'NM' : '---' + degSuf() + '/----NM';
function isMovingId(u, id) { const p = id && findPts(u, id)[0]; return !!(p && (p.type === 'MOVING' || p.kind === 'MOVING')); }
function markOnTop(u) {
  const pd = S.predef = S.predef || {};
  if (pd.mark) pd.lastMark = pd.mark;
  pd.mark = { lat: S.ac.lat, lon: S.ac.lon, t: S.simT, id: 'ONTOP' };
  S.tempWpts = (S.tempWpts || []).filter(w => w.id !== 'ONTOP');
  S.tempWpts.push({ id: 'ONTOP', lat: pd.mark.lat, lon: pd.mark.lon, kind: 'WPT', db: 'TEMP', temp: true });
}
PAGES.DESSAR = {
  n: () => 4,
  render(G, u, p) {
    const c = u.cdu.ctx;
    if (!c._init) { // valid position in scratchpad -> temp waypoint in REF ID (A-53)
      c._init = true;
      const ll = u.cdu.sp && parseLatLon(u.cdu.sp);
      if (ll && !c.ref) { const t = mkTempPt(u, ll, 'TMP'); if (t) { S.tempWpts.push(t); c.ref = t.id; spClear(u); } }
    }
    // INACT pages denied while active in MOD and vice versa (A-134/A-137)
    if (p >= 2 && u.cdu.mod) { msg(u, '!ACTIVE ROUTE IN MOD'); u.cdu.p = p = 1; }
    if (p < 2 && inactPending(u)) { if (c._seen) msg(u, '!INACTIVE ROUTE IN MOD'); u.cdu.p = p = 2; }
    c._seen = true;
    const inact = p >= 2, clr = inact ? 'c' : undefined;
    G.m(0, (inact ? 'INACT ' : '') + 'DES+SAR', 'c'); G.r(0, (p + 1) + '/4', 'c');
    lab(G, 1, 'L', ' REF ID', clr); dat(G, 1, 'L', c.ref || '-----', clr);
    lab(G, 2, 'L', ' RAD/DIS', clr); dat(G, 2, 'L', radDisStr(c.rd), clr);
    const moving = isMovingId(u, c.ref); // prompts blanked for moving REF (A-53)
    if (p % 2 === 0) {
      pr(G, 1, 'RTE DISCON', clr);
      if (!moving) { pl(G, 3, 'SAR', clr); pr(G, 3, 'HOLD', clr); pr(G, 4, 'RADIAL-TO', clr); pr(G, 5, 'TACT DTO', clr); pl(G, 6, 'FLY OVER', clr); }
      pr(G, 6, 'DIRECT-TO', clr);
    } else if (!moving) { pr(G, 3, 'CARP', clr); pr(G, 4, 'TACT APPR', clr); }
  },
  L1(u) {
    const c = u.cdu.ctx, s = spTake(u);
    if (s === 'DELETE') { c.ref = null; c.rd = null; return spClear(u); }
    if (!s) { if (c.ref) { u.cdu.sp = c.ref; u.cdu.del = false; } return; }
    resolvePt(u, s, p => { c.ref = p.id; if (p.temp && !S.tempWpts.find(w => w.id === p.id)) S.tempWpts.push(p); spClear(u); });
  },
  L2(u) {
    const c = u.cdu.ctx, s = spTake(u);
    if (s === 'DELETE') { c.rd = null; return spClear(u); }
    if (!s) { if (c.rd) { u.cdu.sp = pad(c.rd.r, 3) + '/' + c.rd.d.toFixed(1); u.cdu.del = false; } return; }
    const m = /^(\d{1,3})\/(\d{1,4}(?:\.\d)?)$/.exec(s);
    if (!m || +m[1] > 360 || +m[2] > 9999) return invalid(u);
    if (isMovingId(u, c.ref)) return invalid(u); // no temp from moving waypoint
    c.rd = { r: +m[1] % 360, d: +m[2] }; spClear(u);
  },
  L3: u => u.cdu.p % 2 === 0 && dsFn(u, '/S'), R1: u => u.cdu.p % 2 === 0 && dsFn(u, '/D'),
  R3: u => u.cdu.p % 2 === 0 ? dsFn(u, '/H') : dsFn(u, '/C'),
  R4: u => u.cdu.p % 2 === 0 ? dsFn(u, '/R') : dsFn(u, '/A'),
  R5: u => u.cdu.p % 2 === 0 && dsFn(u, '/T'), L6: u => u.cdu.p % 2 === 0 && dsFn(u, '/O'),
  R6: u => u.cdu.p % 2 === 0 && dsFn(u, 'DTO'),
};
// DES+SAR functions put ID/qualifier in the scratchpad and show LEGS for
// insertion anywhere in the route (book A-53..A-57); no immediate apply.
function dsFn(u, f) {
  const c = u.cdu.ctx, d = u.data, ri = u.cdu.p >= 2 ? 1 - d.act : d.act;
  const rt = viewRoute(u, ri);
  const legs = sp => { u.cdu.sp = sp; u.cdu.del = false; goPage(u, 'LEGS', 0, { ri, holdPpos: f === '/H' && ri === d.act && !S.ac.onGnd }); };
  if (f === '/D') return legs('□□□□□'); // RTE DISCON, independent of REF ID
  if (!c.ref) {
    if (f === '/S') return goPage(u, 'SAR', 0, { ri, uid: null });
    if (f === '/H') { // as HOLD key: HOLD page if a hold exists, else /H in LEGS
      const l = rt.legs.find(x => x.hold);
      if (l) return goPage(u, 'HOLD', 0, { ri, uid: l.uid });
      return legs('/H');
    }
    if (f === '/C') { const l = carpLegOf(rt); if (l) return goPage(u, 'CARP', 0, { ri, uid: l.uid }); return legs('CRP01/C'); }
    if (f === '/A') { const l = tacAppLegOf(rt); if (l) return goPage(u, 'TACAPP', 0, { ri, uid: l.uid }); return legs('/A'); }
    if (f === 'DTO') return goPage(u, 'LEGS', 0, { ri });
    return legs(f); // /R /T /O
  }
  if (isMovingId(u, c.ref)) return; // prompts blanked/disabled
  resolvePt(u, c.ref, base => {
    let id = base.id;
    if (c.rd) { // temporary waypoint relative to REF ID
      const q = gDest(base, toTrue(c.rd.r, base), c.rd.d);
      const t = mkTempPt(u, q, base.id); if (!t) return;
      S.tempWpts.push(t); id = t.id;
      S.flags.tacRef = { tempId: id, refId: base.id, rad: c.rd.r, dis: c.rd.d };
    }
    if (f === '/R') return goPage(u, 'RADIALTO', 0, { ri, fix: base, crs: c.rd ? c.rd.r : null, dis: c.rd ? c.rd.d : null });
    if (f === '/C') {
      const l = carpLegOf(rt);
      if (l) { if (!l.carpPlan.pi || l.carpPlan.pi.id !== id) u.cdu.sp = id; return goPage(u, 'CARP', 0, { ri, uid: l.uid }); }
    }
    if (f === 'DTO') return legs(id);
    legs(id + f);
  });
}

// ================= HOLD =================
function defHold(rt, i) {
  const lc = legCourse(rt, i);
  const fix = rt.legs[i];
  const altFt = fix && fix.alt ? altFeet(fix.alt) : S.ac.alt;
  // leg time default 1.0 min up to 14,000 ft, 1.5 above (A-117); missed-approach
  // holds from the DB carry EXIT TYPE ONCE / AT TGT ALT, others MANUAL
  return { dir: 'RIGHT', inbd: lc ? Math.round(norm360(lc.crs - (S.setup.mag === 'MAG' ? magVar(fix.lat, fix.lon) : 0))) % 360 : 360,
    min: altFt > 14000 ? 1.5 : 1.0, nm: null, spd: null, alt: null,
    exitType: fix && fix.via === 'MISSED APPR' ? 'ONCE' : 'MANUAL' };
}
function findLeg(u, ri, id) { const rt = viewRoute(u, ri); const i = rt.legs.findIndex(l => l.uid === id); return { rt, i, l: rt.legs[i] }; }
function holdStatus(u, ri, legUid) {
  const live = u.data.routes[u.data.act];
  if (ri === u.data.act && u.cdu.mod && u.cdu.mod.holdExit === legUid) return 'EXITING HOLD';
  if (ri === u.data.act && u.cdu.mod && u.cdu.mod.holdResume === legUid) return 'RESUMING HOLD';
  if (live.holdRun && live.holdRun.uid === legUid) return live.holdRun.exit ? 'EXIT ARMED' : 'IN PROGRESS';
  const k = live.legs.findIndex(l => l.uid === legUid);
  if (ri === u.data.act && k >= 0 && k === live.act) return 'ARMED';
  return 'INACTIVE';
}
PAGES.HOLD = {
  n(u) { const rt = viewRoute(u, u.cdu.ctx.ri != null ? u.cdu.ctx.ri : u.data.act); return Math.max(1, rt.legs.filter(l => l.hold).length); },
  render(G, u, p) {
    const c = u.cdu.ctx; if (c.ri == null) c.ri = u.data.act; const rt = viewRoute(u, c.ri);
    const holds = rt.legs.filter(l => l.hold);
    if (holds.length) { const cur = holds[Math.min(p, holds.length - 1)]; if (c.uid !== cur.uid && c._p !== p) c.uid = cur.uid; c._p = p; }
    const f = findLeg(u, c.ri, c.uid);
    const act = c.ri === u.data.act;
    const st = f.l && f.l.hold ? holdStatus(u, c.ri, c.uid) : 'INACTIVE';
    G.modTitle = act;
    const pre = st === 'IN PROGRESS' || st === 'EXIT ARMED' ? 'ACT ' : '';
    title(G, u, pre + 'RTE ' + (c.ri + 1) + ' HOLD', (p + 1) + '/' + this.n(u), 'c');
    const dc = act ? 'w' : 'c', lc = act ? 'g' : 'c';
    if (!f.l || !f.l.hold) {
      lab(G, 1, 'L', ' FIX', lc); dat(G, 1, 'L', '-----', dc);
      if (!renderChangeRow(G, u, c.ri)) pl(G, 6, 'NEW HOLD', 'c');
      return;
    }
    const h = f.l.hold;
    lab(G, 1, 'L', ' FIX', lc); dat(G, 1, 'L', f.l.id, dc);
    lab(G, 1, 'R', 'SPD/TGT ALT ', lc);
    dat(G, 1, 'R', (h.spd || f.l.spd || '---') + '/' + (h.alt || f.l.alt || '-----'), dc);
    lab(G, 2, 'L', ' TURN DIR', lc); dat(G, 2, 'L', AR + h.dir, 'c');
    lab(G, 2, 'R', 'FIX ETA ', lc);
    dat(G, 2, 'R', st === 'IN PROGRESS' || st === 'EXIT ARMED' ? fmtZ(S.simT) : 'Z', dc);
    lab(G, 3, 'L', ' INBD CRS', lc); dat(G, 3, 'L', pad(h.inbd, 3) + degSuf(), dc);
    lab(G, 4, 'L', ' LEG TIME/DIS', lc); dat(G, 4, 'L', (h.nm ? '-.-' : h.min.toFixed(1)) + 'MIN/' + (h.nm ? h.nm.toFixed(1) : '--.-') + 'NM', dc);
    lab(G, 5, 'L', ' EXIT TYPE', lc); dat(G, 5, 'L', h.exitType || 'MANUAL', dc);
    lab(G, 5, 'R', 'STATUS ', lc); dat(G, 5, 'R', st, st === 'INACTIVE' ? dc : 'k');
    const mode = renderChangeRow(G, u, c.ri);
    if (!mode) pl(G, 6, 'NEW HOLD', 'c');
    if (mode !== 'inact') {
      if (st === 'IN PROGRESS') pr(G, 6, 'EXIT HOLD', 'c');
      else if (st === 'EXIT ARMED') pr(G, 6, 'RESUME HOLD', 'c');
    }
  },
  edit(u, fn) {
    const c = u.cdu.ctx; const rt = editRoute(u, c.ri); const l = rt.legs.find(x => x.uid === c.uid);
    if (!l || !l.hold) return;
    if (fn(l.hold, l) === false) invalid(u); else spClear(u);
  },
  R1(u) {
    const s = spTake(u);
    this.edit(u, h => { if (s === 'DELETE') { h.spd = h.alt = null; return; } const m = /^(\d{2,3})?\/(FL\d{3}[AB]?|\d{3,5}[AB]?)?$/.exec(s); if (!m || (!m[1] && !m[2])) return false; if (m[1]) h.spd = m[1]; if (m[2]) h.alt = m[2]; });
  },
  L2(u) { const s = spTake(u); this.edit(u, h => { if (s === 'L' || s === 'R') h.dir = s === 'L' ? 'LEFT' : 'RIGHT'; else if (!s) h.dir = h.dir === 'RIGHT' ? 'LEFT' : 'RIGHT'; else return false; }); },
  L3(u) { const s = spTake(u); this.edit(u, h => { if (!/^\d{1,3}$/.test(s) || +s > 360) return false; h.inbd = +s % 360 || 360; }); },
  L4(u) {
    const s = spTake(u);
    this.edit(u, h => {
      let m = /^(\d(?:\.\d)?)$/.exec(s); if (m && +m[1] > 0) { h.min = +m[1]; h.nm = null; return; }
      m = /^\/(\d{1,2}(?:\.\d)?)$/.exec(s);
      if (m) { if (+m[1] < 1.0 || +m[1] > 99.9) { msg(u, '!OUT OF RANGE'); return true; } h.nm = +m[1]; return; }
      return false;
    });
  },
  L5(u) { // EXIT TYPE: ONCE / AT TGT ALT may only be changed to MANUAL (A-121)
    this.edit(u, h => { if ((h.exitType || 'MANUAL') !== 'MANUAL') h.exitType = 'MANUAL'; });
  },
  R6(u) {
    const c = u.cdu.ctx;
    if (changeR6(u, c.ri)) return;
    const live = u.data.routes[u.data.act];
    if (!live.holdRun || live.holdRun.uid !== c.uid) return;
    const rt = editRoute(u, u.data.act); // EXIT/RESUME go through MOD + EXEC
    if (!live.holdRun.exit) { rt.holdExit = c.uid; delete rt.holdResume; }
    else { rt.holdResume = c.uid; delete rt.holdExit; }
  },
  L6(u) {
    const c = u.cdu.ctx;
    if (changeL6(u, c.ri)) return;
    u.cdu.sp = '/H'; u.cdu.del = false; // NEW HOLD: LEGS with /H (A-122)
    goPage(u, 'LEGS', 0, { ri: c.ri, holdPpos: !S.ac.onGnd && c.ri === u.data.act });
  },
};

// ================= SAR =================
// Default SQUARE/brg 000 (11-5); last entered values become the default (11-6).
function defSar() {
  return clone(S.sarDef || { type: 'SQUARE', leg: 2.0, spc: 1.0, brg: 0, turn: 'RIGHT', dia: 4.0, ang: 30, entry: null });
}
PAGES.SAR = {
  draft(u) {
    const c = u.cdu.ctx;
    if (!c.d) c.d = { id: null, pt: null, rd: null, sar: defSar() };
    return c.d;
  },
  cur(u) { const f = findLeg(u, u.cdu.ctx.ri, u.cdu.ctx.uid); return f.l && f.l.sar ? { leg: f.l, sar: f.l.sar } : null; },
  render(G, u) {
    const c = u.cdu.ctx; if (c.ri == null) c.ri = u.data.act; const act = c.ri === u.data.act;
    const live = u.data.routes[u.data.act];
    const running = live.sarRun && live.sarRun.uid === c.uid, susp = live.sarResume && live.sarResume.uid === c.uid;
    G.modTitle = act;
    title(G, u, (running ? 'ACT ' : '') + 'RTE ' + (c.ri + 1) + ' SAR', '1/1', 'c');
    const dc = act ? 'w' : 'c', lc = act ? 'g' : 'c';
    const cur = this.cur(u), d = cur ? null : this.draft(u);
    const s = cur ? cur.sar : d.sar;
    lab(G, 1, 'L', ' ID', lc); dat(G, 1, 'L', cur ? cur.leg.id : (d.id || '□□□□□'), dc);
    lab(G, 2, 'L', ' RAD/DIS', lc);
    dat(G, 2, 'L', cur ? '' : radDisStr(d.rd), dc); // blank in route, dashes off-route
    lab(G, 3, 'L', ' TYPE', lc); dat(G, 3, 'L', AR + s.type, 'c');
    lab(G, 4, 'L', ' ENTRY WPT', lc);
    dat(G, 4, 'L', susp ? (c.resumeEntry ? pad(c.resumeEntry, 2) : 'INTP')
      : cur && cur.leg.id === 'PPOS' ? '00' : (s.entry ? pad(s.entry, 2) : '--'), dc);
    if (running || susp) {
      lab(G, 5, 'L', ' CURRENT WPT', lc);
      dat(G, 5, 'L', pad((running ? live.sarRun.i : live.sarResume.i) + 1, 2), dc);
    } else if (d && !d.id && !S.ac.onGnd) pl(G, 5, 'PPOS', 'c'); // SAR at PPOS, airborne only
    const B = pad(s.brg, 3) + degSuf();
    if (s.type === 'LADDER') {
      lab(G, 1, 'R', 'LEG LENGTH ', lc); dat(G, 1, 'R', s.leg.toFixed(1) + 'NM', dc);
      lab(G, 2, 'R', 'TRACK SPACING ', lc); dat(G, 2, 'R', s.spc.toFixed(1) + 'NM', dc);
      lab(G, 3, 'R', 'BEARING ', lc); dat(G, 3, 'R', B, dc);
      lab(G, 4, 'R', 'TURN ', lc); dat(G, 4, 'R', s.turn + AL, 'c');
    } else if (s.type === 'SQUARE') {
      lab(G, 2, 'R', 'TRACK SPACING ', lc); dat(G, 2, 'R', s.spc.toFixed(1) + 'NM', dc);
      lab(G, 3, 'R', 'BEARING ', lc); dat(G, 3, 'R', B, dc);
    } else {
      lab(G, 1, 'R', 'DIAMETER ', lc); dat(G, 1, 'R', s.dia.toFixed(1) + 'NM', dc);
      lab(G, 2, 'R', 'ANGLE ', lc); dat(G, 2, 'R', pad(s.ang, 2) + '°', dc);
      lab(G, 3, 'R', 'BEARING ', lc); dat(G, 3, 'R', B, dc);
    }
    lab(G, 5, 'R', 'MAX IAS ', lc); dat(G, 5, 'R', sarMaxIas(s) + 'KT', dc); // computed, display only
    const mode = renderChangeRow(G, u, c.ri);
    if (d && !mode) {
      pl(G, 6, 'CANCEL', 'c');
      if (d.id) pr(G, 6, 'ACTIVATE', 'c');
    } else if (mode !== 'inact' && act) {
      if (u.cdu.mod && u.cdu.mod.sarInt === c.uid) dat(G, 6, 'R', 'INTERRUPT', 'k', false, true);
      else if (u.cdu.mod && u.cdu.mod.sarRes === c.uid) dat(G, 6, 'R', 'RESUME', 'k', false, true);
      else if (running) pr(G, 6, 'INTERRUPT', 'c');
      else if (susp) pr(G, 6, 'RESUME', 'c');
    }
  },
  edit(u, fn) {
    const c = u.cdu.ctx, cur = this.cur(u);
    if (!cur) { const d = this.draft(u); if (fn(d.sar, null) === false) invalid(u); else { S.sarDef = clone(d.sar); spClear(u); } return; }
    const rt = editRoute(u, c.ri), l = rt.legs.find(x => x.uid === c.uid);
    if (!l || !l.sar) return;
    if (fn(l.sar, l) === false) invalid(u); else { S.sarDef = clone(l.sar); spClear(u); }
  },
  num(u, key, lo, hi, int) {
    const s = spTake(u);
    this.edit(u, sar => {
      if (!/^\d{1,3}(?:\.\d)?$/.test(s)) return false;
      const v = int ? Math.round(+s) : +s;
      if (v < lo || v > hi) { msg(u, '!OUT OF RANGE'); return true; }
      sar[key] = v;
    });
  },
  L1(u) {
    const c = u.cdu.ctx, cur = this.cur(u), s = spTake(u);
    if (cur) { if (!s) { u.cdu.sp = cur.leg.id; u.cdu.del = false; } return; }
    const d = this.draft(u);
    if (s === 'DELETE') { d.id = null; d.pt = null; d.rd = null; return spClear(u); }
    if (!s) { if (d.id) u.cdu.sp = d.id; return; }
    resolvePt(u, s, p => { d.id = p.id; d.pt = p; spClear(u); });
  },
  L2(u) {
    const cur = this.cur(u), s = spTake(u);
    if (cur) return;
    const d = this.draft(u);
    if (s === 'DELETE') { d.rd = null; return spClear(u); }
    const m = /^(\d{1,3})\/(\d{1,4}(?:\.\d)?)$/.exec(s);
    if (!m || +m[1] > 360) return invalid(u);
    d.rd = { r: +m[1] % 360, d: +m[2] }; spClear(u);
  },
  L3(u) { this.edit(u, sar => { const o = ['SQUARE', 'SECTOR', 'LADDER']; sar.type = o[(o.indexOf(sar.type) + 1) % 3]; }); },
  L4(u) {
    const c = u.cdu.ctx, s = spTake(u), live = u.data.routes[u.data.act];
    const susp = live.sarResume && live.sarResume.uid === c.uid;
    if (s === 'DELETE') { if (susp) c.resumeEntry = null; else this.edit(u, sar => { sar.entry = null; }); return spClear(u); }
    if (!/^\d{1,2}$/.test(s)) return invalid(u);
    if (+s < 1 || +s > 79) return msg(u, '!OUT OF RANGE');
    if (susp) { c.resumeEntry = +s; spClear(u); } else this.edit(u, sar => { sar.entry = +s; });
  },
  L5(u) { // PPOS prompt
    const d = this.cur(u) ? null : this.draft(u);
    if (d && !d.id && !S.ac.onGnd) { d.id = 'PPOS'; d.pt = ppos(); }
  },
  R1(u) { const cur = this.cur(u), s = cur ? cur.sar : this.draft(u).sar; if (s.type === 'LADDER') this.num(u, 'leg', 1, 40); else if (s.type === 'SECTOR') this.num(u, 'dia', 1, 40); },
  R2(u) { const cur = this.cur(u), s = cur ? cur.sar : this.draft(u).sar; if (s.type === 'SECTOR') this.num(u, 'ang', 5, 90, true); else this.num(u, 'spc', 0.1, 40); },
  R3(u) { this.num(u, 'brg', 0, 360, true); },
  R4(u) { const cur = this.cur(u), s = cur ? cur.sar : this.draft(u).sar; if (s.type === 'LADDER') this.edit(u, sar => { sar.turn = sar.turn === 'RIGHT' ? 'LEFT' : 'RIGHT'; }); },
  R5() { /* MAX IAS is computed - not an entry field */ },
  R6(u) {
    const c = u.cdu.ctx;
    if (changeR6(u, c.ri)) return;
    const cur = this.cur(u);
    if (!cur) { // ACTIVATE: origin at top of route + direct-to, then EXEC (11-26)
      const d = this.draft(u); if (!d.id) return;
      const rt = editRoute(u, c.ri);
      if (rt.legs.some(l => l.sar)) return invalid(u); // only one SAR armed/active
      let pt = d.pt;
      if (d.rd && pt) { const q = gDest(pt, toTrue(d.rd.r, pt), d.rd.d); pt = mkTempPt(u, q, pt.id); if (!pt) return; }
      if (d.id === 'PPOS') {
        const leg = mkLeg({ id: 'PPOS', lat: S.ac.lat, lon: S.ac.lon, kind: 'WPT', db: 'TEMP', temp: true });
        leg.sar = clone(d.sar);
        const at = Math.max(rt.act, 0);
        rt.legs.splice(at, 0, leg, mkDisco()); cleanDisco(rt); rt.act = at; rt.from = ppos();
        c.uid = leg.uid;
      } else {
        const j = rt.legs.findIndex((l, i) => i >= Math.max(rt.act, 0) && l.id === pt.id);
        if (j >= 0) directTo(u, rt, j); else directTo(u, rt, -1, pt);
        if (c.ri !== u.data.act) delete rt.dto;
        const leg = rt.legs[rt.act]; leg.sar = clone(d.sar); c.uid = leg.uid;
      }
      c.d = null; S.sarDef = clone(d.sar);
      return;
    }
    const live = u.data.routes[u.data.act];
    if (live.sarRun && live.sarRun.uid === c.uid) { const rt = editRoute(u, u.data.act); rt.sarInt = c.uid; delete rt.sarRes; }
    else if (live.sarResume && live.sarResume.uid === c.uid) {
      const rt = editRoute(u, u.data.act); rt.sarRes = c.uid; delete rt.sarInt;
      if (c.resumeEntry) rt.sarEntry = c.resumeEntry;
    }
  },
  L6(u) {
    const c = u.cdu.ctx;
    if (changeL6(u, c.ri)) return;
    if (!this.cur(u)) goPage(u, 'DESSAR', c.ri === u.data.act ? 0 : 2); // CANCEL
  },
};

// ================= RADIAL-TO =================
PAGES.RADIALTO = {
  render(G, u) {
    const c = u.cdu.ctx; if (c.ri == null) c.ri = u.data.act; const act = c.ri === u.data.act;
    const dc = act ? 'w' : 'c', lc = act ? 'g' : 'c';
    G.m(0, 'RTE ' + (c.ri + 1) + ' RADIAL-TO', 'c'); G.r(0, '1/1', 'c');
    lab(G, 1, 'L', ' FIX', lc); dat(G, 1, 'L', c.fix ? c.fix.id : '-----', dc);
    lab(G, 2, 'L', ' INBD CRS', lc); dat(G, 2, 'L', c.crs != null ? pad(c.crs, 3) + degSuf() : '---' + degSuf(), dc);
    lab(G, 3, 'L', ' DISTANCE', lc); dat(G, 3, 'L', c.dis != null ? c.dis.toFixed(1) + 'NM' : '--.-NM', dc);
    if (c.fix && c.crs != null && c.dis != null) pl(G, 6, 'NEW RADIAL-TO', 'c');
  },
  L1(u) {
    const s = spTake(u);
    if (!s) { if (u.cdu.ctx.fix) u.cdu.sp = u.cdu.ctx.fix.id; return; }
    if (s.length > 5) return invalid(u); // FIX max 5 chars, not moving (A-264)
    resolvePt(u, s, p => { if (p.type === 'MOVING') return invalid(u); u.cdu.ctx.fix = p; spClear(u); });
  },
  L2(u) { const s = spTake(u); if (!/^\d{1,3}$/.test(s) || +s > 360) return invalid(u); u.cdu.ctx.crs = +s % 360; spClear(u); },
  L3(u) {
    const s = spTake(u);
    if (!/^\d{1,3}(?:\.\d)?$/.test(s)) return invalid(u);
    if (+s > 99.9) return msg(u, '!OUT OF RANGE');
    u.cdu.ctx.dis = +s; spClear(u);
  },
  L6(u) {
    const c = u.cdu.ctx; if (!(c.fix && c.crs != null && c.dis != null)) return;
    u.cdu.sp = c.fix.id + pad(c.crs, 3) + '/' + c.dis.toFixed(1) + '/R'; u.cdu.del = false;
    goPage(u, 'LEGS', 0, { ri: c.ri });
  },
};

// ================= TACTICAL APPROACH 1-3/3 =================
PAGES.TACAPP = {
  n: () => 3,
  leg(u) { const f = findLeg(u, u.cdu.ctx.ri != null ? u.cdu.ctx.ri : u.data.act, u.cdu.ctx.uid); return f.l && f.l.tacapp ? f.l : null; },
  render(G, u, p) {
    const c = u.cdu.ctx, act = c.ri === u.data.act, leg = this.leg(u);
    G.modTitle = act;
    title(G, u, 'TACTICAL APPR', (p + 1) + '/3', 'c');
    const dc = act ? 'w' : 'c', lc = act ? 'g' : 'c';
    if (!leg) { dat(G, 1, 'L', '-----', dc); renderChangeRow(G, u, c.ri); return; }
    const t = leg.tacapp, alts = tacAppAlts(t), suf = degSuf();
    const crs = v => v == null ? '□□□' : pad(v, 3) + suf;
    if (p === 0) {
      lab(G, 1, 'L', ' REF WPT ID', lc); dat(G, 1, 'L', t.refId || '-----', dc);
      lab(G, 1, 'R', 'RAD/DIS ', lc); dat(G, 1, 'R', t.rad != null ? pad(t.rad, 3) + suf + '/' + t.dis.toFixed(2) + 'NM' : '   ' + suf + '/     NM', dc);
      lab(G, 2, 'L', ' TIAF (' + t.iaa.toFixed(1) + '°)', lc);
      dat(G, 2, 'L', crs(t.iac != null ? t.iac : t.fac) + '/' + t.dTiaf.toFixed(2) + 'NM', dc);
      lab(G, 2, 'R', 'ALT ', lc); dat(G, 2, 'R', alts.tiaf + 'FT', dc);
      lab(G, 3, 'L', ' TFAF FAF', lc); dat(G, 3, 'L', crs(t.fac) + '/' + t.dTfaf.toFixed(2) + 'NM', dc);
      lab(G, 3, 'R', 'ALT ', lc); dat(G, 3, 'R', alts.tfaf + 'FT', dc);
      lab(G, 4, 'L', ' ' + leg.id + ' MAP', lc); dat(G, 4, 'L', crs(t.fac), dc);
      lab(G, 4, 'R', 'RWY ELEV ', lc); dat(G, 4, 'R', (t.rwyElev == null ? '□□□□□' : t.rwyElev) + 'FT', dc);
      lab(G, 5, 'L', ' VPA', lc); dat(G, 5, 'L', t.vpa.toFixed(1) + '°', dc);
      lab(G, 5, 'R', 'TRANS LVL ', lc); dat(G, 5, 'R', 'FL' + pad(S.plan.transLvl || 180, 3), dc);
    } else if (p === 1) {
      lab(G, 1, 'L', ' ' + leg.id + ' MAP', lc); dat(G, 1, 'L', crs(t.fac) + '/' + t.dTmap1.toFixed(2) + 'NM', dc);
      lab(G, 1, 'R', 'RWY ELEV ', lc); dat(G, 1, 'R', (t.rwyElev == null ? '-----' : t.rwyElev) + 'FT', dc);
      lab(G, 2, 'L', ' TMAP1', lc); dat(G, 2, 'L', crs(t.tmac != null ? t.tmac : t.fac) + '/' + t.dTmap2.toFixed(2) + 'NM', dc);
      lab(G, 2, 'R', 'ALT ', lc); dat(G, 2, 'R', alts.tmap1 + 'FT', dc);
      lab(G, 3, 'L', ' TMAP2', lc); lab(G, 3, 'R', 'ALT ', lc); dat(G, 3, 'R', alts.tmap2 + 'FT', dc);
      lab(G, 4, 'L', ' CLIMB GRADIENT', lc); dat(G, 4, 'L', '2.5%/2.5%', dc);
      lab(G, 5, 'L', ' REF WPT ID', lc); dat(G, 5, 'L', t.refId || '-----', dc);
      lab(G, 5, 'R', 'RAD/DIS ', lc); dat(G, 5, 'R', t.rad != null ? pad(t.rad, 3) + suf + '/' + t.dis.toFixed(2) + 'NM' : '   ' + suf + '/     NM', dc);
    } else {
      lab(G, 1, 'L', ' TACT APPR:', lc);
      const rows = [['TIAF', alts.tiaf, t.iac != null ? t.iac : t.fac, t.dTiaf, t.iaa],
        ['TFAF FAF', alts.tfaf, t.fac, t.dTfaf, t.vpa], [leg.id + ' MAP', alts.map, t.fac, t.dTmap1, null],
        ['TMAP1', alts.tmap1, t.tmac != null ? t.tmac : t.fac, t.dTmap2, null], ['TMAP2', alts.tmap2, null, null, null]];
      rows.forEach((r, i) => {
        dat(G, i + 1, 'L', ' ' + r[0], dc);
        dat(G, i + 1, 'R', r[1] + 'FT', dc);
        if (r[2] != null) G.t(LR(i + 1) + 1, 1, pad(r[2], 3) + suf, lc, true);
        if (r[3] != null) G.r(LR(i + 1) + 1, r[3].toFixed(2) + 'NM' + (r[4] != null ? '/' + r[4].toFixed(1) + '°' : '/2.5%'), lc, true);
      });
    }
    renderChangeRow(G, u, c.ri);
  },
  edit(u, fn) {
    const c = u.cdu.ctx, rt = editRoute(u, c.ri), leg = rt.legs.find(l => l.uid === c.uid);
    if (!leg || !leg.tacapp) return;
    const r = fn(leg.tacapp);
    if (r === false) return invalid(u);
    if (r === 'range') return msg(u, '!OUT OF RANGE');
    buildTacApp(rt, leg); spClear(u);
  },
  crsDist(u, s, setCrs, setDist, lo, hi, base) {
    // entries: CRS/DIST, /DIST, or CRS alone
    const m = /^(\d{1,3})?(?:\/(\d{1,2}(?:\.\d{1,2})?))?$/.exec(s);
    if (!m || (!m[1] && !m[2])) return false;
    if (m[2] && (+m[2] < lo || +m[2] > hi)) return 'range';
    if (m[1] && base != null && Math.abs(angDiff(+m[1] % 360, base)) > 30) return 'range';
    if (m[1]) setCrs(+m[1] % 360);
    if (m[2]) setDist(+m[2]);
    return true;
  },
  L1(u) { // copy MAP id + /A to scratchpad, LEGS for re-insertion (11-90)
    const leg = this.leg(u); if (!leg || u.cdu.p !== 0) return;
    u.cdu.sp = leg.id + '/A'; u.cdu.del = false;
    goPage(u, 'LEGS', 0, { ri: u.cdu.ctx.ri });
  },
  L2(u) {
    const s = spTake(u), p = u.cdu.p;
    if (p === 2) return;
    this.edit(u, t => p === 0
      ? this.crsDist(u, s, v => t.iac = v, v => t.dTiaf = v, 2, 20, t.fac)
      : this.crsDist(u, s, v => t.tmac = v, v => t.dTmap2 = v, 1, 20, t.fac));
  },
  L3(u) {
    const s = spTake(u);
    if (u.cdu.p !== 0) return;
    this.edit(u, t => this.crsDist(u, s, v => t.fac = v, v => t.dTfaf = v, 4, 20, null));
  },
  L4(u) {
    const s = spTake(u);
    if (u.cdu.p !== 0) return;
    this.edit(u, t => { if (!/^\d{1,3}$/.test(s) || +s > 360) return false; t.fac = +s % 360; });
  },
  L5(u) {
    const s = spTake(u);
    if (u.cdu.p !== 0) return;
    this.edit(u, t => {
      if (s === 'DELETE') { t.vpa = -3.0; return; }
      const m = /^-?(\d(?:\.\d)?)$/.exec(s); if (!m) return false;
      const v = -Math.abs(+m[1]);
      if (v < -10 || v > -1) return 'range';
      t.vpa = v; t.iaa = v;
    });
  },
  R1(u) { const s = spTake(u); if (u.cdu.p === 1) this.edit(u, t => this.crsDist(u, s, () => {}, v => t.dTmap1 = v, 1, 10, null)); },
  R2(u) { const s = spTake(u); this.edit(u, t => { if (s === 'DELETE') { if (u.cdu.p === 0) t.altTiaf = null; else t.altTmap1 = null; return; } if (!/^\d{1,5}$/.test(s)) return false; if (u.cdu.p === 0) t.altTiaf = +s; else t.altTmap1 = +s; }); },
  R3(u) { const s = spTake(u); this.edit(u, t => { if (s === 'DELETE') { if (u.cdu.p === 0) t.altTfaf = null; else t.altTmap2 = null; return; } if (!/^\d{1,5}$/.test(s)) return false; if (u.cdu.p === 0) t.altTfaf = +s; else t.altTmap2 = +s; }); },
  R4(u) {
    const s = spTake(u);
    if (u.cdu.p !== 0) return;
    this.edit(u, t => { if (!/^-?\d{1,5}$/.test(s)) return false; const v = +s; if (v < -1000 || v > 9999) return 'range'; t.rwyElev = v; });
  },
  L6(u) { changeL6(u, u.cdu.ctx.ri); },
  R6(u) { changeR6(u, u.cdu.ctx.ri); },
};

// ================= CARP PLAN 1-3/3 =================
PAGES.CARP = {
  n: () => 3,
  leg(u) { const f = findLeg(u, u.cdu.ctx.ri != null ? u.cdu.ctx.ri : u.data.act, u.cdu.ctx.uid); return f.l && f.l.carpPlan ? f.l : null; },
  active(u, leg) {
    const rt = u.data.routes[u.data.act];
    if (u.cdu.ctx.ri !== u.data.act || !leg) return false;
    const to = rt.legs[rt.act];
    if (to && to.proc === 'CARP') return true;
    const e = etaOf(rt, rt.legs.indexOf(leg), true);
    return !!(e && e - S.simT < 20 * 60e3 && !S.ac.onGnd);
  },
  render(G, u, p) {
    const c = u.cdu.ctx, act = c.ri === u.data.act, leg = this.leg(u);
    G.modTitle = act;
    title(G, u, (this.active(u, leg) ? 'ACT ' : '') + 'RTE' + (c.ri + 1) + ' CARP PLAN', (p + 1) + '/3', 'c');
    const dc = act ? 'w' : 'c', lc = act ? 'g' : 'c';
    if (!leg) { renderChangeRow(G, u, c.ri); return; }
    const k = leg.carpPlan;
    const ptRow = (i, label, pt) => {
      lab(G, i, 'L', ' ' + (pt ? pt.id : '□□□□□') + ' ' + label, lc);
      dat(G, i, 'L', pt ? ' ' + posStr(pt) : ' □□□□ □□.□□ □□□□□ □□.□□', dc, true);
    };
    if (p === 0) {
      lab(G, 1, 'L', ' TYPE', lc); dat(G, 1, 'L', AR + k.type, 'c');
      ptRow(2, 'IDENT POINT (IP)', k.ip);
      ptRow(3, 'POINT IMPACT (PI)', k.pi);
      if (k.type !== 'CUST HAHO') ptRow(4, 'TRAILING EDGE (TE)', k.te);
      if (k.type === 'CUST HAHO') { lab(G, 5, 'L', ' DROP TIME', lc); dat(G, 5, 'L', (k.dropTime == null ? '---' : k.dropTime) + 'SEC', dc); }
      else { lab(G, 5, 'L', ' ZONE WIDTH', lc); dat(G, 5, 'L', k.zoneW.toFixed(2) + 'NM', dc); }
      lab(G, 5, 'R', 'ESC TIME ', lc); dat(G, 5, 'R', k.escTime + 'SEC', dc);
    } else if (p === 1) {
      lab(G, 1, 'L', ' PI ELEV', lc); dat(G, 1, 'L', (k.piElev == null ? '-----' : k.piElev) + 'FT', dc);
      lab(G, 1, 'R', 'SD DIST ', lc); dat(G, 1, 'R', (k.sdDist == null ? '---' : k.sdDist.toFixed(1)) + 'NM', dc);
      lab(G, 2, 'L', ' IAS/HAT -DROP-', lc);
      dat(G, 2, 'L', (k.ias == null ? '□□□' : k.ias) + 'KT/' + (k.hat == null ? '□□□□□' : k.hat) + 'FT', dc);
      lab(G, 2, 'R', 'TEMP ', lc); dat(G, 2, 'R', (k.temp == null ? '-----' : (k.temp >= 0 ? '+' : '') + k.temp.toFixed(1)) + '°C', dc);
      if (k.type === 'CUST HARP') { lab(G, 3, 'L', ' ACTUATION HAT', lc); dat(G, 3, 'L', (k.actHat == null ? '□□□□□' : k.actHat) + 'FT', dc); }
      if (k.type === 'CUST HAHO') { lab(G, 3, 'L', ' SAFETY FACTOR', lc); dat(G, 3, 'L', k.safety + 'FT', dc); }
      pr(G, 3, 'WIND', 'c');
      const wStr = w => w ? pad(w.dir, 3) + degSuf() + '/' + w.spd + 'KT' : '---' + degSuf() + '/--KT';
      lab(G, 4, 'L', k.type === 'CUST HARP' ? ' HI MEAN -WIND-' : ' MEAN -WIND-', lc);
      dat(G, 4, 'L', wStr(k.meanWind || S.wind), k.meanWind ? dc : 'g');
      lab(G, 4, 'R', 'GROUND ', lc); dat(G, 4, 'R', wStr(k.gndWind), dc);
      if (k.type === 'CUST HARP') { lab(G, 5, 'L', ' LO MEAN WIND', lc); dat(G, 5, 'L', wStr(k.loWind), dc); }
      lab(G, 5, 'R', 'PI QNH ', lc);
      const q = k.qnh != null ? k.qnh : S.qnh;
      dat(G, 5, 'R', k.qnhInHg ? (q / 33.8639).toFixed(2) + 'INHG' : Math.round(q) + 'HPA', k.qnh != null ? dc : 'g');
    } else {
      const f = (i, side, label, v, unit) => { lab(G, i, side, (side === 'L' ? ' ' : '') + label + (side === 'R' ? ' ' : ''), lc); dat(G, i, side, (v == null ? '□□□□' : v) + unit, dc); };
      if (k.type === 'FREE FALL') f(1, 'L', 'HORIZONTAL DIST', k.horizDist, 'M');
      else f(1, 'L', 'FTT', k.ftt != null ? k.ftt.toFixed(1) : (k.exitTime != null && k.decelQuo != null ? (k.exitTime + k.decelQuo).toFixed(1) : null), 'SEC');
      if (k.type === 'CUST CARP' || k.type === 'CUST HARP') f(1, 'R', 'VERT DIST', k.vertDist, 'FT');
      f(2, 'L', 'EXIT TIME', k.exitTime != null ? k.exitTime.toFixed(1) : null, 'SEC');
      if (k.type === 'CUST CARP' || k.type === 'CUST HARP') f(2, 'R', 'FALL CONST', k.fallConst != null ? k.fallConst.toFixed(1) : null, 'SEC');
      if (k.type !== 'FREE FALL') f(3, 'L', 'DECEL QUO', k.decelQuo != null ? k.decelQuo.toFixed(1) : null, 'SEC');
      if (k.type === 'CUST CARP' || k.type === 'CUST HARP') f(3, 'R', 'DEPL RATE', k.deplRate != null ? k.deplRate.toFixed(1) : null, 'FT/SEC');
      if (k.type === 'CUST HARP') { f(4, 'L', 'DECEL TIME', k.decelTime != null ? k.decelTime.toFixed(1) : null, 'SEC'); f(4, 'R', 'HV RATE', k.hvRate != null ? k.hvRate.toFixed(1) : null, 'FT/SEC'); f(5, 'L', 'DECEL DIST', k.decelDist, 'FT'); }
      if (k.type === 'CUST HAHO') {
        lab(G, 4, 'L', ' SPEED -DRIVE-', lc); dat(G, 4, 'L', k.driveSpd.toFixed(1) + 'KT', dc);
        lab(G, 4, 'R', 'FACTOR ', lc); dat(G, 4, 'R', k.driveFactor + '%', dc);
        f(5, 'L', 'K-OPEN', k.kOpen, '');
      }
      pr(G, 5, 'RESET', 'c');
    }
    const mode = renderChangeRow(G, u, c.ri);
    if (!mode && act) pl(G, 6, 'CARP PROGRESS', 'c');
  },
  edit(u, fn) {
    const c = u.cdu.ctx, rt = editRoute(u, c.ri), leg = rt.legs.find(l => l.uid === c.uid);
    if (!leg || !leg.carpPlan) return;
    const r = fn(leg.carpPlan);
    if (r === false) return invalid(u);
    if (r === 'range') return msg(u, '!OUT OF RANGE');
    buildCarp(rt, leg); spClear(u);
  },
  num(u, key, lo, hi, int) {
    const s = spTake(u);
    this.edit(u, k => {
      if (s === 'DELETE') { k[key] = defCarp()[key]; return; }
      if (!/^-?\d{1,5}(?:\.\d)?$/.test(s)) return false;
      const v = int ? Math.round(+s) : +s;
      if (v < lo || v > hi) return 'range';
      k[key] = v;
    });
  },
  ptEntry(u, key) {
    const s = spTake(u), leg = this.leg(u);
    if (!leg) return;
    if (!s) { const pt = leg.carpPlan[key]; if (pt) { u.cdu.sp = pt.id; u.cdu.del = false; } return; }
    if (s === 'DELETE') return this.edit(u, k => { k[key] = null; });
    const ll = parseLatLon(s);
    if (ll) return this.edit(u, k => { k[key] = Object.assign(ll, { id: tempName(u, 'WPT') }); });
    resolvePt(u, s, p => this.edit(u, k => { k[key] = { id: p.id, lat: p.lat, lon: p.lon }; }));
  },
  windEntry(u, key) {
    const s = spTake(u);
    this.edit(u, k => {
      if (s === 'DELETE') { k[key] = null; return; }
      const m = /^(\d{1,3})\/(\d{1,2})$/.exec(s);
      if (!m || +m[1] > 360 || +m[2] > 99) return 'range';
      k[key] = { dir: +m[1] % 360, spd: +m[2] };
      if (key === 'gndWind') k.meanWind = null; else if (key === 'meanWind' || key === 'loWind') k.gndWind = null;
    });
  },
  L1(u) {
    if (u.cdu.p === 0) this.edit(u, k => { const o = ['CUST CARP', 'CUST HARP', 'CUST HAHO', 'FREE FALL']; k.type = o[(o.indexOf(k.type) + 1) % 4]; });
    else if (u.cdu.p === 1) this.num(u, 'piElev', -1000, 9999, true);
    else { const leg = this.leg(u); this.num(u, leg && leg.carpPlan.type === 'FREE FALL' ? 'horizDist' : 'ftt', 0, leg && leg.carpPlan.type === 'FREE FALL' ? 999 : 99.9, leg && leg.carpPlan.type === 'FREE FALL'); }
  },
  L2(u) {
    if (u.cdu.p === 0) return this.ptEntry(u, 'ip');
    if (u.cdu.p === 2) return this.num(u, 'exitTime', 0, 99.9);
    const s = spTake(u);
    this.edit(u, k => {
      if (s === 'DELETE') { k.ias = k.hat = null; return; }
      const m = /^(\d{2,3})?(?:\/(\d{1,5}))?$/.exec(s);
      if (!m || (!m[1] && !m[2])) return false;
      if (m[1] && (+m[1] < 50 || +m[1] > 175)) return 'range';
      if (m[2] && (+m[2] > 19999 || (k.piElev != null && +m[2] + k.piElev > 19999))) return 'range';
      if (m[1]) k.ias = +m[1];
      if (m[2]) k.hat = +m[2];
    });
  },
  L3(u) {
    if (u.cdu.p === 0) return this.ptEntry(u, 'pi');
    if (u.cdu.p === 2) return this.num(u, 'decelQuo', 0, 99.9);
    const leg = this.leg(u); if (!leg) return;
    if (leg.carpPlan.type === 'CUST HARP') this.num(u, 'actHat', 0, 19999, true);
    else if (leg.carpPlan.type === 'CUST HAHO') this.num(u, 'safety', 0, 5000, true);
  },
  L4(u) {
    if (u.cdu.p === 0) { const leg = this.leg(u); if (leg && leg.carpPlan.type !== 'CUST HAHO') this.ptEntry(u, 'te'); return; }
    if (u.cdu.p === 1) return this.windEntry(u, 'meanWind');
    const leg = this.leg(u); if (!leg) return;
    if (leg.carpPlan.type === 'CUST HARP') this.num(u, 'decelTime', 0, 99.9);
    else if (leg.carpPlan.type === 'CUST HAHO') this.num(u, 'driveSpd', 0, 99.9);
  },
  L5(u) {
    if (u.cdu.p === 0) { const leg = this.leg(u); if (leg && leg.carpPlan.type === 'CUST HAHO') this.num(u, 'dropTime', 1, 999, true); else this.num(u, 'zoneW', 0.03, 9.99); return; }
    if (u.cdu.p === 1) { const leg = this.leg(u); if (leg && leg.carpPlan.type === 'CUST HARP') this.windEntry(u, 'loWind'); return; }
    const leg = this.leg(u); if (!leg) return;
    if (leg.carpPlan.type === 'CUST HARP') this.num(u, 'decelDist', 0, 9999, true);
    else if (leg.carpPlan.type === 'CUST HAHO') this.num(u, 'kOpen', 0, 99, true);
  },
  R1(u) { if (u.cdu.p === 1) this.num(u, 'sdDist', 0, 99.9); else if (u.cdu.p === 2) this.num(u, 'vertDist', 1, 2999, true); },
  R2(u) {
    if (u.cdu.p === 1) return this.num(u, 'temp', -99.9, 99.9);
    if (u.cdu.p === 2) this.num(u, 'fallConst', 1, 99.9);
  },
  R3(u) {
    if (u.cdu.p === 1) return goPage(u, 'CARPWIND', 0, { ri: u.cdu.ctx.ri, uid: u.cdu.ctx.uid });
    if (u.cdu.p === 2) this.num(u, 'deplRate', 1, 69.9);
  },
  R4(u) {
    if (u.cdu.p === 1) return this.windEntry(u, 'gndWind');
    if (u.cdu.p === 2) { const leg = this.leg(u); if (!leg) return; if (leg.carpPlan.type === 'CUST HARP') this.num(u, 'hvRate', 1, 999.9); else if (leg.carpPlan.type === 'CUST HAHO') this.num(u, 'driveFactor', 0, 100, true); }
  },
  R5(u) {
    if (u.cdu.p === 0) return this.num(u, 'escTime', 1, 999, true);
    if (u.cdu.p === 2) return this.edit(u, k => { const d = defCarp(); Object.keys(d).forEach(key => { if (!['type', 'ip', 'pi', 'te'].includes(key)) k[key] = d[key]; }); });
    const s = spTake(u);
    this.edit(u, k => {
      if (!s) { k.qnhInHg = !k.qnhInHg; return; }
      if (s === 'DELETE') { k.qnh = null; return; }
      if (!/^\d{2,4}(?:\.\d{1,2})?$/.test(s)) return false;
      const v = +s;
      if (v >= 27 && v <= 32) k.qnh = v * 33.8639;
      else if (v >= 915 && v <= 1083) k.qnh = v;
      else return 'range';
    });
  },
  L6(u) {
    const c = u.cdu.ctx;
    if (changeL6(u, c.ri)) return;
    if (c.ri === u.data.act) goPage(u, 'PROG', 4, {});
  },
  R6(u) { changeR6(u, u.cdu.ctx.ri); },
};
PAGES.CARPWIND = {
  leg(u) { return PAGES.CARP.leg(u); },
  render(G, u) {
    const leg = this.leg(u), k = leg && leg.carpPlan;
    G.m(0, 'CRP01 WIND', 'c'); G.r(0, '1/1', 'c');
    if (!k) return;
    const wStr = w => w ? pad(w.dir, 3) + degSuf() + '/' + w.spd + 'KT' : '---' + degSuf() + '/--KT';
    lab(G, 1, 'L', ' MEAN WIND'); dat(G, 1, 'L', wStr(k.meanWind || S.wind));
    lab(G, 2, 'L', ' GROUND WIND'); dat(G, 2, 'L', wStr(k.gndWind));
    if (k.type === 'CUST HARP') { lab(G, 3, 'L', ' LO MEAN WIND'); dat(G, 3, 'L', wStr(k.loWind)); }
    pl(G, 6, 'CARP PLAN', 'c');
    renderChangeRow(G, u, u.cdu.ctx.ri);
  },
  L1(u) { PAGES.CARP.windEntry(u, 'meanWind'); },
  L2(u) { PAGES.CARP.windEntry(u, 'gndWind'); },
  L3(u) { PAGES.CARP.windEntry(u, 'loWind'); },
  L6(u) { if (changeL6(u, u.cdu.ctx.ri)) return; goPage(u, 'CARP', 1, { ri: u.cdu.ctx.ri, uid: u.cdu.ctx.uid }); },
  R6(u) { changeR6(u, u.cdu.ctx.ri); },
};

// ================= FIX INFO (downtrack fixes, book 5-30..5-33) =================
PAGES.FIX = {
  // intersection of a radial ray / distance circle / abeam with the route ahead
  intersect(u, spec) {
    const c = u.cdu.ctx, fix = c.fix;
    if (!fix) return null;
    const rt = u.data.routes[u.data.act];
    const pts = [ppos()];
    for (let i = Math.max(rt.act, 0); i < rt.legs.length; i++) {
      const l = rt.legs[i];
      if (l.disco) { if (pts.length > 1) break; continue; }
      pts.push(l);
    }
    if (pts.length < 2) return null;
    let best = null, along = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], segLen = gDist(a, b), crs = gBrg(a, b);
      const cand = [];
      if (spec.kind === 'abeam') {
        const t = clamp(gAtd(a, b, fix), 0, segLen);
        cand.push({ p: gDest(a, crs, t), t });
      } else if (spec.kind === 'rad') {
        const p = radialIntersect(fix, toTrue(spec.v, fix), a, crs);
        if (p) { const t = gAtd(a, b, p); if (t >= -0.01 && t <= segLen + 0.01) cand.push({ p, t: clamp(t, 0, segLen) }); }
      } else { // distance circle around fix
        const d0 = gDist(fix, a), xtk = gXtk(a, b, fix), atd = gAtd(a, b, fix);
        if (Math.abs(xtk) <= spec.v) {
          const half = Math.sqrt(Math.max(0, spec.v * spec.v - xtk * xtk));
          [atd - half, atd + half].forEach(t => { if (t >= 0 && t <= segLen) cand.push({ p: gDest(a, crs, t), t }); });
        }
        if (d0 === spec.v) cand.push({ p: a, t: 0 });
      }
      cand.sort((x, y) => x.t - y.t);
      if (cand.length && (spec.kind !== 'abeam' || along + cand[0].t > 0.01)) {
        const p = cand[0].p;
        if (gDist(fix, p) <= 500) { best = { p, dtg: along + cand[0].t }; break; }
      }
      along += segLen;
    }
    return best;
  },
  render(G, u) {
    const c = u.cdu.ctx;
    if (!c._init) {
      c._init = true; c.ref = c.ref || 'TO'; c.down = c.down || [null, null];
      if (!c.fix && u.cdu.sp && /^[A-Z0-9]{1,7}$/.test(u.cdu.sp)) {
        const p = findPts(u, u.cdu.sp)[0];
        if (p) { c.fix = p; spClear(u); }
      }
    }
    G.m(0, 'FIX INFO', 'c'); G.r(0, '1/1', 'c');
    lab(G, 1, 'L', ' FIX'); lab(G, 1, 'R', 'REF ');
    if (c.fix) {
      dat(G, 1, 'L', c.fix.id);
      const brg = c.ref === 'TO' ? gBrg(S.ac, c.fix) : gBrg(c.fix, S.ac);
      G.t(DR(1), 8, dispCrs(brg, c.fix) + '/' + fmtDist(gDist(S.ac, c.fix)) + 'NM', 'w');
      dat(G, 1, 'R', c.ref + AL, 'c');
    } else dat(G, 1, 'L', '-----');
    G.m(LR(2), '-- DOWNTRACK FIXES --', 'g', true);
    G.t(LR(3), 1, 'RAD/DIS', 'g', true); G.t(LR(3), 12, 'DTG', 'g', true); G.r(LR(3), 'ETA ', 'g', true);
    const row = (i, spec, label) => {
      if (label) pl(G, i, label);
      if (!spec || !c.fix) { if (!label) dat(G, i, 'L', '---' + degSuf() + '/---NM', 'w', true); return; }
      const hit = this.intersect(u, spec);
      const rd = hit ? dispCrs(gBrg(c.fix, hit.p), c.fix) + '/' + fmtDist(gDist(c.fix, hit.p)) + 'NM'
        : (spec.kind === 'rad' ? pad(spec.v, 3) + degSuf() + '/---NM' : spec.kind === 'dis' ? '---' + degSuf() + '/' + spec.v + 'NM' : '---' + degSuf() + '/---NM');
      G.t(DR(i), label ? 8 : 1, rd, 'w', true);
      if (hit) {
        G.t(DR(i), 14, fmtDist(hit.dtg) + 'NM', 'w', true);
        const gs = S.ac.gs > 30 ? S.ac.gs : (S.plan.tas || 480);
        G.r(DR(i), fmtZ(S.simT + hit.dtg / gs * 3600e3), 'w', true);
      }
    };
    row(3, c.down[0]); row(4, c.down[1]); row(5, c.abeam ? { kind: 'abeam' } : null, 'ABEAM');
    if (c.down[0] || c.down[1] || c.abeam) pl(G, 6, 'ERASE FIXES', 'c');
  },
  entry(u, slot) {
    const c = u.cdu.ctx, s = spTake(u); c.down = c.down || [null, null];
    if (!c.fix) return invalid(u);
    if (!s) { // copy intersection to scratchpad as PBD
      const spec = slot === 2 ? (c.abeam ? { kind: 'abeam' } : null) : c.down[slot];
      if (!spec) return;
      const hit = this.intersect(u, spec);
      if (!hit) return msg(u, '!INVALID INTERSECTION');
      u.cdu.sp = c.fix.id.length >= 7 ? spPos(hit.p)
        : c.fix.id + (Math.round(norm360(gBrg(c.fix, hit.p) - (S.setup.mag === 'MAG' ? magVar(c.fix.lat, c.fix.lon) : 0)) * 10) / 10).toFixed(1).padStart(5, '0') + '/' + gDist(c.fix, hit.p).toFixed(1);
      u.cdu.del = false;
      return;
    }
    let spec = null;
    if (/^\d{1,3}$/.test(s) && +s <= 360) spec = { kind: 'rad', v: +s % 360 };
    else if (/^\/\d{1,3}(?:\.\d)?$/.test(s)) spec = { kind: 'dis', v: +s.slice(1) };
    else return invalid(u);
    if (slot === 2) return invalid(u);
    c.down[slot] = spec; spClear(u);
    if (!this.intersect(u, spec)) msg(u, '!INVALID INTERSECTION'); // entry retained
  },
  L1(u) {
    const c = u.cdu.ctx, s = spTake(u);
    if (!s) { if (c.fix) u.cdu.sp = c.fix.id; return; }
    if (s === 'DELETE') { c.fix = null; c.down = [null, null]; c.abeam = false; return spClear(u); }
    resolvePt(u, s, p => { c.fix = p; spClear(u); });
  },
  R1(u) { const c = u.cdu.ctx; c.ref = c.ref === 'TO' ? 'FROM' : 'TO'; },
  L3(u) { this.entry(u, 0); },
  L4(u) { this.entry(u, 1); },
  L5(u) {
    const c = u.cdu.ctx;
    if (spTake(u)) return this.entry(u, 2);
    if (!c.fix) return invalid(u);
    if (!c.abeam) { c.abeam = true; if (!this.intersect(u, { kind: 'abeam' })) msg(u, '!INVALID INTERSECTION'); }
    else this.entry(u, 2);
  },
  L6(u) { const c = u.cdu.ctx; c.down = [null, null]; c.abeam = false; },
};

// ================= MARK ON TOP (PREDEF WPT 2/2, book 11-30..11-33) =================
// The MARK page itself is PREDEF (see PAGES.PREDEF); MARK key samples the
// position into ONTOP and shows PREDEF WPT 2/2. No direct STORE / IDENT.
PAGES.MARK = PAGES.PREDEF;


// ================= INIT REF 2/2 pages =================
PAGES.CCLR = {
  render(G, u) {
    G.m(0, 'CENTRAL CLEAR ?', 'c');
    G.m(2, 'ARE YOU SURE YOU', 'w'); G.m(3, 'WANT TO PERFORM A', 'w');
    G.m(4, 'CENTRAL CLEAR AND', 'w'); G.m(5, 'DELETE ALL DATA?', 'w');
    G.t(DR(6), 0, AL + 'CANCEL', 'k'); G.r(DR(6), 'CONFIRM' + AR, 'k');
  },
  L6: u => goPage(u, 'INDEX', 1),
  R6(u) { // book list: routes, user/temp/predef/SARSAT/bull, tactical, POS INIT ref
    const d = u.data;
    d.routes = [mkRoute(), mkRoute()]; d.act = 0;
    d.user.wpts = []; d.user.routes = []; d.user.bull = null; d.user.bullTgt = null;
    S.tempWpts = []; S.predef = {}; S.carp = null; S.flags.mission = null;
    S.posInit = { refId: null, setPos: null };
    S.units.forEach(x => { if (x.data === d) { x.cdu.mod = null; x.cdu.pendAct = -1; } });
    goPage(u, 'INDEX', 1);
  },
};
PAGES.PLAN = {
  show(u) { return S.ac.onGnd || S.flags.tasFail; }, // ground or TAS failed
  render(G, u) {
    G.m(0, 'PLAN DATA', 'c'); G.r(0, '1/1', 'c');
    const P = S.plan;
    lab(G, 1, 'L', ' TRANS ALT'); dat(G, 1, 'L', P.transAlt + 'FT');
    lab(G, 2, 'L', ' TRANS LVL'); dat(G, 2, 'L', 'FL' + pad(P.transLvl, 3));
    if (this.show(u)) {
      lab(G, 1, 'R', 'CRZ WIND '); dat(G, 1, 'R', P.wind ? pad(P.wind.dir, 3) + 'T/' + pad(P.wind.spd, 3) + 'KT' : '---T/---KT');
      lab(G, 2, 'R', 'CRZ TAS '); dat(G, 2, 'R', P.tas + 'KT');
    }
    pl(G, 6, 'INIT/REF', 'c');
  },
  setTrans(u, s) { // 0-450 = FL, 1000-45000 = FT, mutual conversion (book)
    if (s === 'DELETE') { S.plan.transAlt = 18000; S.plan.transLvl = 180; clearMsg(u, 'TRANS ALT/LVL MISMATCH'); return spClear(u); }
    const v = +s.replace(/^FL/, '');
    if (!/^\d+$/.test(s.replace(/^FL/, '')) || !((v >= 0 && v <= 450) || (v >= 1000 && v <= 45000))) return invalid(u);
    if (v <= 450) { S.plan.transLvl = v; S.plan.transAlt = v * 100; }
    else { S.plan.transAlt = v; S.plan.transLvl = Math.round(v / 100); }
    if (S.plan.transAlt !== S.plan.transLvl * 100) adv(u, 'TRANS ALT/LVL MISMATCH'); else clearMsg(u, 'TRANS ALT/LVL MISMATCH');
    spClear(u);
  },
  L1(u) { this.setTrans(u, spTake(u)); },
  L2(u) { this.setTrans(u, spTake(u)); },
  R1(u) { if (!this.show(u)) return; const s = spTake(u);
    if (s === 'DELETE') { S.plan.wind = null; return spClear(u); }
    const m = /^(\d{1,3})\/(\d{1,3})$/.exec(s);
    if (!m || +m[1] > 360 || +m[2] > 200) return invalid(u); // 0-360 / 0-200KT
    S.plan.wind = { dir: +m[1] % 360, spd: +m[2] }; S.plan.defined = true; spClear(u); },
  R2(u) { if (!this.show(u)) return; const s = spTake(u);
    if (s === 'DELETE') { S.plan.tas = 480; return spClear(u); } // FIX default
    if (!/^\d{1,3}$/.test(s)) return invalid(u); // 0-999KT
    S.plan.tas = +s; S.plan.defined = true; spClear(u); },
  L6(u) { const P = S.plan;
    if (P.transAlt !== P.transLvl * 100) adv(u, 'CHECK TRANS/ALT LVL');
    goPage(u, 'INDEX', 1); },
};
PAGES.FLOG = {
  render(G, u) {
    const L = S.log;
    G.m(0, 'FLIGHT LOG', 'c'); G.r(0, '1/1', 'c');
    lab(G, 1, 'L', ' TAKEOFF'); dat(G, 1, 'L', L.to ? fmtZ(L.to) : '----:--z');
    lab(G, 1, 'R', 'LANDING '); dat(G, 1, 'R', L.ldg ? fmtZ(L.ldg) : '----:--z');
    lab(G, 2, 'L', ' INFLIGHT'); dat(G, 2, 'L', fmtDur(L.infl || 0)); // freezes at landing
    lab(G, 2, 'R', 'AIR MILES '); dat(G, 2, 'R', Math.round(L.miles) + 'NM');
    lab(G, 3, 'R', 'LANDINGS '); dat(G, 3, 'R', String(L.landings));
    pl(G, 6, 'INIT/REF', 'c');
  },
  L6: u => goPage(u, 'INDEX', 1),
};
PAGES.DISPLAY = {
  render(G, u) {
    G.m(0, 'DISPLAY', 'c'); G.r(0, '1/1', 'c');
    pl(G, 1, 'PARALLAX');
    lab(G, 3, 'L', ' DISPLAY'); dat(G, 3, 'L', AR + (u.cdu.color ? 'COLOR' : 'MONOCHROME'), 'c');
    pl(G, 6, 'INIT/REF', 'c');
  },
  L1: u => goPage(u, 'PARALLAX'), L3: u => { u.cdu.color = !u.cdu.color; },
  L6: u => goPage(u, 'INDEX', 0), // back to INIT/REF 1/2 (book)
};
PAGES.PARALLAX = {
  render(G, u) {
    G.m(0, 'PARALLAX ADJUST', 'c'); G.r(0, '1/1', 'c');
    for (let i = 1; i <= 6; i++) { G.t(DR(i), 0, '-', 'w'); G.r(DR(i), '-', 'w'); }
    pr(G, 2, 'MOVE UP'); G.t(DR(3), 0, AL + 'LEFT  --MOVE--  RIGHT' + AR, 'w'); pr(G, 4, 'MOVE DOWN'); pl(G, 6, 'DISPLAY');
  },
  // +/-6 steps is an emulator display limit, not documented FMS behaviour
  R2: u => { u.cdu.py = Math.max(-6, u.cdu.py - 1); }, R4: u => { u.cdu.py = Math.min(6, u.cdu.py + 1); },
  L3: u => { u.cdu.px = Math.max(-6, u.cdu.px - 1); }, R3: u => { u.cdu.px = Math.min(6, u.cdu.px + 1); },
  L6: u => goPage(u, 'DISPLAY'),
};
PAGES.TIMER = {
  remain() { const T = S.timer; return T.running ? Math.max(0, (T.target - S.simT) / 1000) : T.remain; },
  render(G, u) {
    const T = S.timer, rem = this.remain();
    G.m(0, 'TIMER', 'c'); G.r(0, '1/1', 'c');
    lab(G, 1, 'L', ' ALARM TIME'); lab(G, 1, 'R', 'COUNTDOWN ');
    const local = S.setup.time === 'LOCAL';
    dat(G, 1, 'L', T.kind === 'ALARM' ? fmtClock(T.clock) + (local ? '' : 'z') : '----:--' + (local ? '' : 'z'));
    dat(G, 1, 'R', T.kind === 'COUNT' ? fmtClock(rem) : '----:--', T.running ? 'w' : 'c');
    [[2, 300, 'ADD 5 MIN'], [3, 900, 'ADD 15 MIN'], [4, 1800, 'ADD 30 MIN']].forEach(([i, s, t]) => {
      if (T.kind && rem + s <= 86399) pr(G, i, t); // hidden if it would exceed 2359:59
    });
    if (T.kind && !T.running && rem > 0) dat(G, 5, 'L', AR + 'START', 'w');
    if (T.running) dat(G, 5, 'L', AR + 'STOP', 'w');
    if (T.kind) pr(G, 5, 'CLEAR');
  },
  L1(u) { // ALARM TIME entry HHMMSS; does not start until START
    const m = /^(\d{2})(\d{2})(\d{2})?$/.exec(spTake(u).replace(/:/g, ''));
    if (!m || +m[1] > 23 || +m[2] > 59 || +(m[3] || 0) > 59) return invalid(u);
    const T = S.timer;
    T.kind = 'ALARM'; T.clock = +m[1] * 3600 + +m[2] * 60 + +(m[3] || 0);
    T.running = false; T.target = null; T.remain = this.alarmRemain();
    spClear(u);
  },
  alarmRemain() {
    const d = new Date(S.simT);
    let now = d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds();
    if (S.setup.time === 'LOCAL') now = (now + S.setup.off * 3600 + 86400) % 86400;
    let r = S.timer.clock - now; if (r <= 0) r += 86400;
    return r;
  },
  R1(u) { // COUNTDOWN entry, max 2359:59
    const m = /^(\d{1,2}):?(\d{2}):?(\d{2})$/.exec(spTake(u));
    if (!m || +m[2] > 59 || +m[3] > 59) return invalid(u);
    const sec = +m[1] * 3600 + +m[2] * 60 + +m[3];
    if (sec > 86399) return invalid(u);
    const T = S.timer;
    T.kind = 'COUNT'; T.clock = null; T.remain = sec; T.running = false; T.target = null;
    spClear(u);
  },
  add(sec) {
    const T = S.timer; if (!T.kind) return;
    const rem = this.remain(); if (rem + sec > 86399) return;
    if (T.kind === 'ALARM') T.clock = (T.clock + sec) % 86400;
    if (T.running) T.target += sec * 1000; else T.remain = rem + sec;
  },
  R2() { PAGES.TIMER.add(300); }, R3() { PAGES.TIMER.add(900); }, R4() { PAGES.TIMER.add(1800); },
  L5() {
    const T = S.timer; if (!T.kind) return;
    if (T.running) { T.remain = PAGES.TIMER.remain(); T.running = false; T.target = null; }
    else {
      if (T.kind === 'ALARM') T.remain = PAGES.TIMER.alarmRemain();
      if (T.remain <= 0) return;
      T.target = S.simT + T.remain * 1000; T.running = true;
    }
  },
  R5() { S.timer = { kind: null, clock: null, remain: 0, target: null, running: false }; clearMsgAll('TIMER ALARM'); },
};
PAGES.EFIS = {
  keys: ['NAVAID', 'NDB', 'AIRPORT', 'USER WPT', 'SARSAT', 'BULLS EYE', 'MOD RTE', 'PLATFORM', 'INACT RTE'],
  render(G, u) {
    G.m(0, 'EFIS', 'c'); G.r(0, '1/1', 'c');
    const E = S.efis, on = k => E[k] !== false;
    const L = (i, k) => { lab(G, i, 'L', ' ' + k); dat(G, i, 'L', AR + (on(k) ? 'ON' : 'OFF')); };
    const R = (i, k) => { lab(G, i, 'R', k + ' '); dat(G, i, 'R', (on(k) ? 'ON' : 'OFF') + AL); };
    L(1, 'NAVAID'); R(1, 'AIRPORT'); L(2, 'NDB'); R(2, 'USER WPT');
    L(3, 'SARSAT'); R(3, 'BULLS EYE'); L(4, 'MOD RTE'); R(4, 'PLATFORM'); L(5, 'INACT RTE');
    lab(G, 5, 'R', 'REF ID '); dat(G, 5, 'R', S.efisRef || 'PPOS');
    pl(G, 6, 'INIT/REF', 'c');
    pr(G, 6, this.keys.some(k => !on(k)) ? 'ALL ON' : 'ALL OFF'); // book logic
  },
  tog(k) { S.efis[k] = S.efis[k] === false; },
  L1() { this.tog('NAVAID'); }, R1() { this.tog('AIRPORT'); },
  L2() { this.tog('NDB'); }, R2() { this.tog('USER WPT'); },
  L3() { this.tog('SARSAT'); }, R3() { this.tog('BULLS EYE'); },
  L4() { this.tog('MOD RTE'); }, R4() { this.tog('PLATFORM'); },
  L5() { this.tog('INACT RTE'); },
  R5(u) {
    const s = spTake(u);
    if (s === 'DELETE') { S.efisRef = 'PPOS'; return spClear(u); }
    if (!s) return;
    resolvePt(u, s, p => { S.efisRef = p.id; spClear(u); });
  },
  R6() { const anyOff = PAGES.EFIS.keys.some(k => S.efis[k] === false);
    PAGES.EFIS.keys.forEach(k => { S.efis[k] = anyOff; }); },
  L6: u => goPage(u, 'INDEX', 1),
};
PAGES.DLOAD = {
  render(G, u) {
    const L = S.flags.load && S.flags.load.unit === u.n ? S.flags.load : null;
    G.m(0, 'DATA LOAD', 'c'); G.r(0, '1/1', 'c');
    lab(G, 1, 'L', ' TYPE'); dat(G, 1, 'L', AR + 'USER_DATA', 'c');
    lab(G, 2, 'L', ' STATUS');
    if (L && L.busy) dat(G, 2, 'L', (L.type === 'SAVE' ? 'SAVING TO DISK ' : 'LOADING FROM DISK ') +
      pad(Math.round(L.kb), 4) + 'KB / ' + Math.floor(L.pct || 0) + '%', 'w', true);
    else dat(G, 2, 'R', pad(Math.round(L ? L.kb : 0), 4) + 'KB', 'w', true);
    if (L && L.busy) pl(G, 4, 'ABORT');
    else { pr(G, 4, 'LOAD'); pr(G, 6, 'SAVE'); }
    pl(G, 6, 'INIT/REF', 'c');
  },
  start(u, type) {
    if (!S.ac.onGnd || (S.flags.load && S.flags.load.busy)) return;
    S.flags.load = { unit: u.n, type, busy: true, t0: Date.now(), kb: 0, pct: 0 };
  },
  R4(u) { this.start(u, 'LOAD'); },
  R6(u) { this.start(u, 'SAVE'); },
  L4() { if (S.flags.load && S.flags.load.busy) S.flags.load = null; }, // ABORT
  L6: u => goPage(u, 'INDEX', 1),
};

// ================= SELECT WPT (duplicate idents, book A-333/A-334) =================
// Title carries the ident; sorted by increasing distance from the previous
// flight-plan waypoint (PPOS for direct-to); region/country/type label per
// point; selection by left or right LSK; PREV/NEXT for further pages.
function selectType(p) {
  if (p.db === 'USER') return 'USER WPT';
  if (p.db === 'CUSTOM') return 'CO WPT';
  if (p.db === 'TEMP') return 'TEMP WPT';
  if (p.kind === 'AIRPORT') return 'AIRPORT';
  if (p.kind === 'VORDME') return 'VHF NAV';
  if (p.kind === 'NDB') return 'NDB NAV';
  if (p.kind === 'PLATFORM') return 'PLATFORM';
  return 'WAYPOINT';
}
PAGES.SELECT = {
  sorted(u) {
    const c = u.cdu.ctx;
    if (!c.sorted) {
      const ref = c.ref || S.ac; // previous FP waypoint, else PPOS
      c.sorted = c.list.slice().sort((a, b) => gDist(ref, a) - gDist(ref, b));
    }
    return c.sorted;
  },
  n(u) { return Math.max(1, Math.ceil(this.sorted(u).length / 6)); },
  render(G, u, p) {
    const L = this.sorted(u), c = u.cdu.ctx;
    G.m(0, 'SELECT WPT ' + (c.id || (L[0] && L[0].id) || ''), 'c');
    G.r(0, (p + 1) + '/' + this.n(u), 'c');
    L.slice(p * 6, p * 6 + 6).forEach((pt, i) => {
      // ICAO region/country blank for custom/user/temp points (A-334)
      const rc = pt.db === 'NAV' && pt.region ? 'MES ' + pt.region : '';
      lab(G, i + 1, 'L', ' ' + rc);
      G.r(LR(i + 1), selectType(pt) + ' ', 'g', true);
      dat(G, i + 1, 'L', AL + fmtPos(pt), 'w', true);
      G.r(DR(i + 1), pt.id + AR, 'w', true);
    });
  },
  pick(u, i) {
    const c = u.cdu.ctx, pt = this.sorted(u)[u.cdu.p * 6 + i - 1]; if (!pt) return;
    const b = c.back, cb = c.cb;
    u.cdu.page = b.page; u.cdu.p = b.p; u.cdu.ctx = b.ctx;
    cb(pt);
  },
};
[1, 2, 3, 4, 5, 6].forEach(i => {
  PAGES.SELECT['L' + i] = u => PAGES.SELECT.pick(u, i);
  PAGES.SELECT['R' + i] = u => PAGES.SELECT.pick(u, i);
});

// ================= RADIO / FUEL / MCDU MENU (function keys) =================
// RADIO key: radio tuning page (book ch.13, horizontal format: active left,
// standby right; entry goes to standby, LSK on active swaps). Frequencies
// are training values; NAV standby accepts a navaid ident from the DB.
PAGES.RADIO = {
  radios(u) {
    if (!u.data.radio) u.data.radio = [
      { name: 'COM1', act: '121.500', sby: '124.700', lo: 118, hi: 136.975 },
      { name: 'COM2', act: '121.500', sby: '118.100', lo: 118, hi: 136.975 },
      { name: 'NAV1', act: '113.50', sby: '115.00', lo: 108, hi: 117.95 },
      { name: 'NAV2', act: '112.30', sby: '114.70', lo: 108, hi: 117.95 },
      { name: 'ADF1', act: '345', sby: '285', lo: 190, hi: 1750 },
    ];
    return u.data.radio;
  },
  render(G, u) {
    G.m(0, 'RADIO', 'c'); G.r(0, '1/1', 'c');
    this.radios(u).forEach((r, i) => {
      lab(G, i + 1, 'L', ' ' + r.name);
      dat(G, i + 1, 'L', r.act);
      dat(G, i + 1, 'R', r.sby);
    });
    pl(G, 6, 'INIT/REF', 'c');
  },
  entry(u, i) {
    const r = this.radios(u)[i - 1]; if (!r) return;
    const s = spTake(u);
    if (!s) { [r.act, r.sby] = [r.sby, r.act]; return; } // swap active/standby
    if (s === 'DELETE') return invalid(u);
    const nav = NAVDB.vhf.concat(NAVDB.ndb).find(p => p.id === s);
    if (nav && (r.name.startsWith('NAV') || r.name.startsWith('ADF'))) { r.sby = nav.freq; return spClear(u); }
    const v = parseFloat(s);
    if (!/^\d{2,4}(\.\d{1,3})?$/.test(s) || isNaN(v) || v < r.lo || v > r.hi) return invalid(u);
    r.sby = r.name.startsWith('ADF') ? String(Math.round(v)) : v.toFixed(r.name.startsWith('COM') ? 3 : 2);
    spClear(u);
  },
  L6: u => goPage(u, 'INDEX'),
};
[1, 2, 3, 4, 5].forEach(i => {
  PAGES.RADIO['L' + i] = u => PAGES.RADIO.entry(u, i);
  PAGES.RADIO['R' + i] = u => PAGES.RADIO.entry(u, i);
});

// FUEL key: RTE x FUEL EST pages (book ch.14). FUEL WT / FUEL FLOW are
// manual entries (EST in title); endurance/range/mileage computed from them.
PAGES.FUEL = {
  n: () => 2,
  st(u) {
    if (!u.data.fuel) u.data.fuel = { wt: S.fuel || 18000, flow: 2300, reserve: 300, unit: 'KG' };
    return u.data.fuel;
  },
  render(G, u, p) {
    const f = this.st(u), ri = u.data.act, rt = viewRoute(u, ri);
    const conv = f.unit === 'LB' ? 2.20462 : 1, un = f.unit;
    title(G, u, (u.cdu.mod ? 'MOD ' : 'ACT ') + 'RTE ' + (ri + 1) + ' FUEL EST', (p + 1) + '/2', 'c');
    if (p === 0) {
      const gs = etaSpeed(), endur = f.flow > 0 ? Math.max(0, f.wt - f.reserve) / f.flow : 0;
      lab(G, 1, 'L', ' MAX RANGE'); lab(G, 1, 'R', 'GROSS WT ');
      datM(G, 1, 'L', Math.round(endur * gs) + 'NM');
      datM(G, 1, 'R', Math.round((f.wt + 12000) * conv) + un);
      lab(G, 2, 'L', ' ENDURANCE'); lab(G, 2, 'R', 'FUEL WT ');
      datM(G, 2, 'L', fmtDur(endur * 3600));
      dat(G, 2, 'R', Math.round(f.wt * conv) + un, 'c');
      lab(G, 3, 'L', ' FUEL FLOW'); lab(G, 3, 'R', 'MILEAGE ');
      dat(G, 3, 'L', Math.round(f.flow * conv) + un + '/HR', 'c');
      datM(G, 3, 'R', gs > 0 ? (f.flow * conv / gs).toFixed(1) + un + '/NM' : '---');
      const dest = rt.legs[rt.legs.length - 1];
      const dDest = dest && !dest.disco ? distAlong(rt, rt.legs.length - 1) : null;
      lab(G, 4, 'L', ' FUEL REMAINING AT'); lab(G, 4, 'R', (dest && !dest.disco ? dest.id : 'FIX') + ' ');
      datM(G, 4, 'L', dDest != null ? Math.round(Math.max(0, f.wt - dDest / gs * f.flow) * conv) + un : '-----');
      lab(G, 5, 'R', 'UNIT '); dat(G, 5, 'R', f.unit + AL, 'c');
      pl(G, 6, 'RTE ' + (2 - ri) + ' FUEL', 'c');
    } else {
      lab(G, 1, 'L', ' FUEL+RES'); datM(G, 1, 'L', Math.round(f.wt * conv) + un);
      lab(G, 2, 'L', ' RESERVE'); dat(G, 2, 'L', Math.round(f.reserve * conv) + un, 'c');
      lab(G, 6, 'R', 'UNIT '); dat(G, 6, 'R', f.unit + AL, 'c');
      pl(G, 6, 'INIT/REF', 'c');
    }
  },
  num(u, set) {
    const s = spTake(u);
    if (!/^\d{1,6}$/.test(s)) return invalid(u);
    const f = this.st(u);
    set(f, +s / (f.unit === 'LB' ? 2.20462 : 1));
    S.fuel = f.wt; spClear(u);
  },
  R2(u) { if (!u.cdu.p) this.num(u, (f, v) => f.wt = v); },
  L3(u) { if (!u.cdu.p) this.num(u, (f, v) => f.flow = v); },
  L2(u) { if (u.cdu.p) this.num(u, (f, v) => f.reserve = v); },
  R5(u) { if (!u.cdu.p) { const f = this.st(u); f.unit = f.unit === 'KG' ? 'LB' : 'KG'; } },
  R6(u) { if (u.cdu.p) { const f = this.st(u); f.unit = f.unit === 'KG' ? 'LB' : 'KG'; } },
  L6(u) {
    if (u.cdu.p) return goPage(u, 'INDEX', 1);
    // RTE x FUEL prompt switches the displayed route (activates via EXEC model)
    const ri = 1 - u.data.act;
    goPage(u, 'RTE', 0, { ri });
  },
};

// MENU key: MCDU MENU (book ch.16) - internal FMS plus configured external
// sub-systems. No external sub-system is configured in this installation.
PAGES.MENU = {
  render(G, u) {
    G.m(0, 'MCDU MENU', 'c'); G.r(0, '1/1', 'c');
    pl(G, 1, 'FMS' + u.n); G.t(DR(1), 12, '<ACTIVE>', 'g', true);
    pl(G, 2, 'FMS' + (3 - u.n)); G.t(DR(2), 12, u.data.sync ? '<ACTIVE>' : '<INDEP>', 'g', true);
  },
  L1: u => goPage(u, 'INDEX'),
  L2(u) { S.view = 3 - u.n; goPage(other(u), 'INDEX'); },
};

// ================= SCRATCHPAD EDITOR (book A-329) =================
// Opened by holding [SP] 1 s, only with no alert in the scratchpad.
// LEFT [4L] / RIGHT [4R]; CLR erases left of cursor and is inhibited if an
// alert arrives while editing.
PAGES.SPED = {
  render(G, u) {
    const c = u.cdu;
    G.m(0, 'SCRATCHPAD EDITOR', 'c'); G.r(0, '1/1', 'c');
    G.t(2, 0, c.sp, 'w');
    G.t(2, Math.min(c.cur, 23), c.sp[c.cur] || '_', 'w', false, true);
    G.t(DR(4), 0, AL + 'LEFT', 'g');
    G.m(DR(4), '-MOVE-', 'g', true);
    G.r(DR(4), 'RIGHT' + AR, 'g');
    G.m(LR(6), 'SPARE CHAR=' + (24 - c.sp.length), 'g', true);
    pr(G, 6, 'RETURN', 'c');
  },
  L4: u => { u.cdu.cur = Math.max(0, u.cdu.cur - 1); },
  R4: u => { u.cdu.cur = Math.min(u.cdu.sp.length, u.cdu.cur + 1); },
  R6: u => { const b = u.cdu.ctx.back; u.cdu.cur = -1; goPage(u, b.page, b.p, b.ctx); },
};
