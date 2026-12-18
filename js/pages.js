// CDU pages. Grid: 14 rows x 24 columns. Row 0 title, rows 1..12 = 6 label/data pairs, row 13 scratchpad.
const COLS = 24, ROWS = 14;
const AL = '◄', AR = '►';
class Grid {
  constructor() { this.c = Array.from({ length: ROWS }, () => Array(COLS).fill(null)); }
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
  if (c.mod && G.modTitle) { G.t(0, 0, 'MOD', 'w', false, true); x = 4; text = text.replace(/^ACT /, ''); }
  if (x) G.t(0, x, text, clr || 'c'); else G.m(0, text, clr || 'c');
  if (page) G.r(0, page, 'w', true);
}
const lab = (G, i, side, s, clr = 'g') => side === 'L' ? G.t(LR(i), 0, s, clr, true) : G.r(LR(i), s, clr, true);
const dat = (G, i, side, s, clr = 'w', sm, inv) => side === 'L' ? G.t(DR(i), 0, s, clr, sm, inv) : G.r(DR(i), s, clr, sm, inv);
const pl = (G, i, s, clr = 'w') => G.t(DR(i), 0, AL + s, clr);
const pr = (G, i, s, clr = 'w') => G.r(DR(i), s + AR, clr);
const sel = (G, i, side, opts, cur) => { // ►VALUE style toggles
  if (side === 'L') G.t(DR(i), 0, AR + cur, 'w'); else G.r(DR(i), cur + AL, 'w');
};

function goPage(u, page, p = 0, ctx) {
  const c = u.cdu; c.page = page; c.p = p; c.ctx = ctx || {}; c.hl = null;
}
function spTake(u) { const c = u.cdu; const s = c.del ? 'DELETE' : c.sp; return s; }
function spClear(u) { u.cdu.sp = ''; u.cdu.del = false; u.cdu.spSrc = null; }
function needAir(u) { if (S.ac.onGnd) { msg(u, 'NOT AVAILABLE ON GROUND'); return false; } return true; }
function fnum(s, re) { const m = re.exec(s); return m; }
const posStr = p => S.setup.coord === 'UTM' ? fmtUTM(p) : fmtPos(p);
const navMode = () => S.gpsFail ? 'DR' : (S.milciv === 'CIV' ? 'GPS' : 'INS/GPS');
const fmsName = u => 'FMS' + u.n;

const PAGES = {};

// ================= INIT/REF INDEX =================
PAGES.INDEX = {
  n: () => 2,
  render(G, u, p) {
    G.t(0, 0, fmsName(u) + ' INIT/REF INDEX', 'w'); G.r(0, (p + 1) + '/2', 'w', true);
    if (p === 0) {
      ['IDENT', 'POS INIT', 'BULLS EYE', 'NEAREST', 'SETUP', 'MSG RECALL'].forEach((s, i) => pl(G, i + 1, s));
      ['WPT DATA', 'WPT LISTS', 'VNAV', 'MISSION', 'NAV STATUS', 'DES+SAR'].forEach((s, i) => pr(G, i + 1, s));
    } else {
      pl(G, 1, 'CENTRAL CLR'); pr(G, 1, 'DISPLAY'); pr(G, 3, 'TIMER'); pl(G, 4, 'PLAN DATA'); pr(G, 4, 'EFIS');
      if (S.ac.onGnd) pr(G, 5, 'DATA LOAD');
      pl(G, 6, 'FLIGHT LOG'); pr(G, 6, 'MAINT');
    }
  },
  L1: u => goPage(u, u.cdu.p ? 'CCLR' : 'IDENT'), L2: u => !u.cdu.p && goPage(u, 'POSINIT'),
  L3: u => !u.cdu.p && goPage(u, 'BULL'), L4: u => goPage(u, u.cdu.p ? 'PLAN' : 'NEAREST'),
  L5: u => !u.cdu.p && goPage(u, 'SETUP'), L6: u => goPage(u, u.cdu.p ? 'FLOG' : 'RECALL'),
  R1: u => goPage(u, u.cdu.p ? 'DISPLAY' : 'WPTDATA'), R2: u => !u.cdu.p && goPage(u, 'WPTLISTS'),
  R3: u => goPage(u, u.cdu.p ? 'TIMER' : 'VNAV'), R4: u => goPage(u, u.cdu.p ? 'EFIS' : 'MISSION'),
  R5: u => u.cdu.p ? (S.ac.onGnd && goPage(u, 'DLOAD')) : goPage(u, 'NAVSTAT'),
  R6: u => goPage(u, u.cdu.p ? 'MAINT' : 'DESSAR'),
};

// ================= IDENT =================
PAGES.IDENT = {
  n: () => 2,
  render(G, u, p) {
    G.m(0, fmsName(u) + ' IDENT', 'c'); G.r(0, (p + 1) + '/2', 'w', true);
    if (p === 0) {
      lab(G, 1, 'L', ' NAV DATABASE'); lab(G, 1, 'R', 'ACTIVE ');
      dat(G, 1, 'L', NAVDB.name); dat(G, 1, 'R', NAVDB.eff);
      lab(G, 2, 'R', 'SECOND '); dat(G, 2, 'L', NAVDB.second);
      lab(G, 3, 'L', ' OP PROGRAM'); lab(G, 3, 'R', 'CFG NO '); dat(G, 3, 'L', '614876-320'); dat(G, 3, 'R', '0-61534');
      lab(G, 4, 'L', ' CUSTOM DATABASE'); lab(G, 4, 'R', 'DATE '); dat(G, 4, 'L', u.custom.name); dat(G, 4, 'R', u.custom.date);
      lab(G, 5, 'L', ' USER DATABASE'); lab(G, 5, 'R', 'DATE '); dat(G, 5, 'R', u.data.user.date);
    } else {
      lab(G, 1, 'L', ' MAGVAR DATABASE'); dat(G, 1, 'L', 'MV2015'); lab(G, 1, 'R', 'DATE '); dat(G, 1, 'R', '01JAN15');
      lab(G, 3, 'L', ' TRAINING DATA ONLY', 'a'); dat(G, 3, 'L', 'NOT FOR NAVIGATION', 'a', true);
    }
    pl(G, 6, 'SETUP', 'c'); pr(G, 6, 'POS INIT', 'c');
  },
  L6: u => goPage(u, 'SETUP'), R6: u => goPage(u, 'POSINIT'),
};

// ================= POS INIT =================
PAGES.POSINIT = {
  n: () => 2,
  render(G, u, p) {
    G.m(0, 'POS INIT/REF', 'c'); G.r(0, (p + 1) + '/2', 'w', true);
    const ac = S.ac;
    if (p === 0) {
      lab(G, 1, 'L', 'FMS POS  ' + navMode()); dat(G, 1, 'L', ' ' + posStr(ac));
      lab(G, 2, 'L', 'EGI POS'); dat(G, 2, 'L', S.milciv === 'MIL' || true ? ' ' + posStr(ac) : '');
      lab(G, 3, 'L', 'GPS POS'); dat(G, 3, 'L', S.gpsFail ? ' ----------------' : ' ' + posStr(ac));
      lab(G, 4, 'L', 'UTC'); dat(G, 4, 'L', fmtZ(S.simT)); lab(G, 4, 'R', 'DATE'); dat(G, 4, 'R', fmtDate(S.simT));
      lab(G, 5, 'L', 'GND SPD'); dat(G, 5, 'L', Math.round(ac.gs) + 'KT');
    } else {
      lab(G, 1, 'L', 'FMS POS  ' + navMode()); dat(G, 1, 'L', ' ' + fmtPos(ac));
      G.t(4, 0, 'MODE    STS  DIS  ACCUR', 'g', true);
      const dr = S.gpsFail;
      G.t(5, 0, 'INS/GPS', S.milciv === 'MIL' ? 'k' : 'g', true, S.milciv === 'MIL');
      G.t(5, 8, dr ? 'DR  ' : 'H ON', 'w'); G.t(5, 13, '0.00', 'w'); G.r(5, S.anp.toFixed(2) + 'NM', 'w');
      G.t(6, 0, 'GPS', S.milciv === 'CIV' ? 'k' : 'g', true, S.milciv === 'CIV');
      G.t(6, 8, dr ? 'FAIL' : '3D+T', 'w'); G.t(6, 13, '0.00', 'w'); G.r(6, dr ? '-.--NM' : '0.00NM', 'w');
      G.t(9, 0, 'INS', 'g', true); G.t(9, 8, 'NAV', 'w'); G.t(9, 13, '0.00', 'w'); G.r(9, '0.03NM', 'w');
    }
    pl(G, 6, 'SETUP', 'c'); pr(G, 6, 'ROUTE', 'c');
  },
  L6: u => goPage(u, 'SETUP'), R6: u => openRte(u),
};

// ================= BULLS EYE =================
PAGES.BULL = {
  render(G, u) {
    G.m(0, 'BULLS EYE', 'c'); G.r(0, '1/1', 'w', true);
    const b = u.data.user.bull;
    lab(G, 1, 'L', ' BULLS EYE ID'); dat(G, 1, 'L', b ? b.id : '-------');
    if (b) {
      lab(G, 2, 'L', ' POS'); dat(G, 2, 'L', posStr(b));
      lab(G, 3, 'L', ' PPOS FROM BULLS EYE');
      dat(G, 3, 'L', dispCrs(gBrg(b, S.ac), b) + '/' + fmtDist(gDist(b, S.ac)) + 'NM');
    }
    pl(G, 6, 'INIT/REF', 'c');
  },
  L1(u) {
    const s = spTake(u);
    if (s === 'DELETE') { u.data.user.bull = null; return spClear(u); }
    if (!s) return;
    resolvePt(u, s, p => { u.data.user.bull = { id: p.id, lat: p.lat, lon: p.lon }; spClear(u); goPage(u, 'BULL'); });
  },
  L6: u => goPage(u, 'INDEX'),
};

// ================= NEAREST =================
const NEAR_CATS = [['AIRPORT', 'AIRPORTS'], ['VHF NAV', 'VHF NAV'], ['NDB', 'NDB'], ['USER WPTS', 'USER WPTS'], ['CUSTOM WPTS', 'CUSTOM WPTS']];
function nearList(u, cat) {
  const src = cat === 0 ? NAVDB.airports : cat === 1 ? NAVDB.vhf : cat === 2 ? NAVDB.ndb : cat === 3 ? u.data.user.wpts : u.custom.wpts;
  return src.map(p => ({ p, d: gDist(S.ac, p), b: gBrg(S.ac, p) })).filter(x => x.d <= 640).sort((a, b) => a.d - b.d).slice(0, 50);
}
PAGES.NEAREST = {
  render(G, u) {
    G.m(0, 'NEAREST', 'c'); G.r(0, '1/1', 'w', true);
    pl(G, 1, 'AIRPORT'); pl(G, 2, 'VHF NAV'); pl(G, 3, 'NDB'); pr(G, 1, 'USER WPTS'); pr(G, 2, 'CUSTOM WPTS');
    pl(G, 6, 'INIT/REF', 'c');
  },
  L1: u => goPage(u, 'NEARL', 0, { cat: 0 }), L2: u => goPage(u, 'NEARL', 0, { cat: 1 }), L3: u => goPage(u, 'NEARL', 0, { cat: 2 }),
  R1: u => goPage(u, 'NEARL', 0, { cat: 3 }), R2: u => goPage(u, 'NEARL', 0, { cat: 4 }), L6: u => goPage(u, 'INDEX'),
};
PAGES.NEARL = {
  list(u) {
    const c = u.cdu;
    if (!c.ctx.cache || S.simT - c.ctx.at > 10000 || c.ctx.at > S.simT) { c.ctx.cache = nearList(u, c.ctx.cat); c.ctx.at = S.simT; }
    return c.ctx.cache;
  },
  n(u) { return Math.max(1, Math.ceil(this.list(u).length / 5)); },
  render(G, u, p) {
    const L = this.list(u), n = this.n(u);
    G.m(0, 'NEAREST ' + NEAR_CATS[u.cdu.ctx.cat][1], 'c'); G.r(0, (p + 1) + '/' + n, 'w', true);
    if (!L.length) G.m(6, 'NONE WITHIN 640NM', 'w');
    for (let k = 0; k < 5; k++) {
      const x = L[p * 5 + k]; if (!x) break;
      lab(G, k + 1, 'L', ' ' + (x.p.name || x.p.freq || '')); lab(G, k + 1, 'R', 'BRG/DIS ');
      const hl = u.cdu.hl === x.p.id;
      dat(G, k + 1, 'L', x.p.id, hl ? 'w' : 'g', false, hl);
      dat(G, k + 1, 'R', dispCrs(x.b, S.ac) + '/' + fmtDist(x.d) + 'NM');
    }
    pl(G, 6, 'NEAREST', 'c');
  },
  L6: u => goPage(u, 'NEAREST'),
};
[1, 2, 3, 4, 5].forEach(i => {
  PAGES.NEARL['L' + i] = PAGES.NEARL['R' + i] = u => {
    const x = PAGES.NEARL.list(u)[u.cdu.p * 5 + i - 1]; if (!x) return;
    u.cdu.sp = x.p.id; u.cdu.del = false; u.cdu.hl = x.p.id;
  };
});

// ================= SETUP =================
PAGES.SETUP = {
  render(G, u) {
    G.m(0, fmsName(u) + ' SETUP', 'c'); G.r(0, '1/1', 'w', true);
    lab(G, 1, 'L', ' DISPLAY'); dat(G, 1, 'L', AR + S.setup.mag, 'c');
    lab(G, 2, 'L', ' TIME'); dat(G, 2, 'L', AR + S.setup.time, 'c');
    lab(G, 2, 'R', 'OFFSET '); dat(G, 2, 'R', (S.setup.off >= 0 ? '+' : '') + S.setup.off.toFixed(1) + 'HRS');
    lab(G, 3, 'L', ' COORD'); dat(G, 3, 'L', AR + S.setup.coord, 'c');
    lab(G, 3, 'R', 'DATUM '); dat(G, 3, 'R', 'WGS84' + AL);
    lab(G, 5, 'L', ' FMS OPERATION'); dat(G, 5, 'L', AR + (u.data.sync ? 'SYNCHRONIZED' : 'INDEPENDENT'), 'c');
    pl(G, 6, 'POS INIT', 'c'); pr(G, 6, 'ROUTE', 'c');
  },
  L1: u => { S.setup.mag = S.setup.mag === 'MAG' ? 'TRU' : 'MAG'; },
  L2: u => { S.setup.time = S.setup.time === 'UTC' ? 'LOCAL' : 'UTC'; },
  R2(u) {
    const s = spTake(u); const m = /^([+-]?)(\d{1,2}(?:\.\d)?)$/.exec(s);
    if (!m || +m[2] > 14) return invalid(u);
    S.setup.off = (m[1] === '-' ? -1 : 1) * +m[2]; spClear(u);
  },
  L3: u => { S.setup.coord = S.setup.coord === 'LAT_LONG' ? 'UTM' : 'LAT_LONG'; },
  L5(u) {
    const o = other(u);
    if (u.data.sync) {
      u.data.sync = false;
      o.data = clone(u.data); o.data.sync = false; o.cdu.mod = null;
      msgAll('INDEPENDENT OP');
    } else {
      // sync both FMS to the one where SYNC was pressed
      u.data.sync = true; o.data = u.data; o.cdu.mod = null; o.cdu.pendAct = -1;
      S.units.forEach(x => { x.cdu.msgs = x.cdu.msgs.filter(m => m !== 'INDEPENDENT OP'); x.cdu.recall = x.cdu.recall.filter(m => m !== 'INDEPENDENT OP'); });
    }
  },
  L6: u => goPage(u, 'POSINIT'), R6: u => openRte(u),
};

// ================= MSG RECALL =================
PAGES.RECALL = {
  render(G, u) {
    G.m(0, fmsName(u) + ' MESSAGE RECALL', 'c'); G.r(0, '1/1', 'w', true);
    G.r(1, 'FMS', 'g', true);
    const list = u.cdu.recall.slice(-10);
    if (!list.length) G.t(3, 0, ' NO ACTIVE MESSAGES', 'w', true);
    list.forEach((m, i) => { const act = u.cdu.msgs.includes(m); G.t(2 + i, 0, (act ? '*' : ' ') + m, 'w', true); G.r(2 + i, String(u.n), 'w', true); });
    pr(G, 6, 'MAINT MSG', 'c');
  },
  R6: u => goPage(u, 'MAINTMSG'),
};
PAGES.MAINTMSG = {
  render(G, u) {
    G.m(0, 'MAINT MESSAGES', 'c'); G.r(0, '1/1', 'w', true);
    const f = [];
    if (S.gpsFail) f.push(['GPS' + u.n + ' RCVR NO DATA', '34-58-01']);
    if (S.fmsFail) f.push(['FMS' + u.n + ' CPU WATCHDOG', '34-61-07']);
    if (!u.data.sync) f.push(['XFMS COMM DEGRADED', '34-61-22']);
    if (!f.length) G.t(3, 0, ' NO FAULTS RECORDED', 'w', true);
    f.forEach((x, i) => { G.t(2 + 2 * i, 0, x[0], 'w', true); G.r(3 + 2 * i, 'FC ' + x[1], 'g', true); });
    pl(G, 6, 'MSG RECALL', 'c');
  },
  L6: u => goPage(u, 'RECALL'),
};

// ================= WPT DATA =================
function wptDataLines(G, u, p) {
  G.t(1, 0, p.id, 'w'); G.r(1, 'WPT POS', 'g', true);
  G.r(2, posStr(p), 'w', true);
  G.t(3, 0, 'BRG/DIS', 'g', true); G.t(3, 8, dispCrs(gBrg(S.ac, p), S.ac) + '/' + fmtDist(gDist(S.ac, p)) + 'NM', 'w', true);
  const dbn = { NAV: 'NAVIGATION', CUSTOM: 'CUSTOM', USER: 'USER', TEMP: 'TEMPORARY' }[p.db] || p.db;
  G.t(5, 1, 'DATABASE', 'g', true); G.t(5, 10, dbn, 'w');
  if (p.db === 'NAV') { G.t(7, 1, 'REGION', 'g', true); G.t(7, 10, (p.region || 'LL') === 'LL' ? 'MES LL' : 'EUR ' + p.region, 'w'); }
  if (p.db === 'USER') { G.t(7, 1, 'TYPE/CLASS', 'g', true); G.t(7, 12, 'WAYPOINT' + (p.type === 'MOVING' ? ' MOV' : ''), 'w'); }
  if (p.kind !== 'WPT' && p.db === 'NAV') { G.t(8, 1, 'TYPE/CLASS', 'g', true); G.t(8, 12, p.kind === 'AIRPORT' ? 'AIRPORT' : p.kind === 'NDB' ? 'NDB/H' : 'VORDME/C/H', 'w', true); }
  if (p.elev != null) { G.t(9, 1, 'ELEVATION', 'g', true); G.t(9, 12, (p.elev >= 0 ? '+' : '') + p.elev + 'FT', 'w', true); }
  if (p.freq) { G.t(10, 1, 'FREQ', 'g', true); G.t(10, 12, p.freq + (p.kind === 'NDB' ? 'KHZ' : 'MHZ'), 'w', true); }
  if (p.db === 'NAV' || p.db === 'USER') { const v = magVar(p.lat, p.lon); G.t(11, 1, p.db === 'USER' ? 'MAGVAR' : 'DECLIN', 'g', true); G.t(11, 12, (v >= 0 ? 'E' : 'W') + pad(Math.abs(v).toFixed(0), 3) + '°', 'w', true); }
}
PAGES.WPTDATA = {
  render(G, u) {
    G.m(0, 'WPT DATA', 'c'); G.r(0, '1/1', 'w', true);
    const p = u.cdu.ctx.pt;
    if (!p) { lab(G, 1, 'L', 'WPT IDENT'); dat(G, 1, 'L', '-------'); }
    else wptDataLines(G, u, p);
    pl(G, 6, 'NEW USER WPT', 'c'); pr(G, 6, 'DES+SAR', 'c');
  },
  L1(u) {
    const s = spTake(u); if (!s || s === 'DELETE') return;
    resolvePt(u, s, p => { spClear(u); goPage(u, 'WPTDATA', 0, { pt: p }); });
  },
  L6: u => goPage(u, 'NEWWPT', 0, { back: 'WPTDATA' }), R6: u => goPage(u, 'DESSAR'),
};

// ================= WPT LISTS =================
PAGES.WPTLISTS = {
  render(G, u) {
    G.m(0, 'WPT LISTS', 'c'); G.r(0, '1/1', 'w', true);
    pl(G, 1, 'USER WPT'); pl(G, 3, 'PREDEF WPT'); pl(G, 6, 'NEW USER WPT', 'c');
  },
  L1: u => goPage(u, 'WLIST', 0, { db: 'USER' }), L3: u => goPage(u, 'WLIST', 0, { db: 'CUSTOM' }),
  L6: u => goPage(u, 'NEWWPT', 0, { back: 'WPTLISTS' }),
};
PAGES.WLIST = {
  list(u) { return (u.cdu.ctx.db === 'USER' ? u.data.user.wpts : u.custom.wpts).slice().sort((a, b) => a.id < b.id ? -1 : 1); },
  n(u) { return Math.max(1, Math.ceil(this.list(u).length / 10)); },
  render(G, u, p) {
    const L = this.list(u);
    G.m(0, (u.cdu.ctx.db === 'USER' ? 'USER' : 'PREDEF') + ' WPTS', 'c'); G.r(0, (p + 1) + '/' + this.n(u), 'w', true);
    if (!L.length) G.m(5, 'NO WAYPOINTS', 'w');
    for (let k = 0; k < 5; k++) {
      const a = L[p * 10 + k * 2], b = L[p * 10 + k * 2 + 1];
      if (a) dat(G, k + 1, 'L', a.id); if (b) dat(G, k + 1, 'R', b.id);
    }
    pl(G, 6, 'WPT LISTS', 'c'); pr(G, 6, 'NEW USER WPT', 'c');
  },
  L6: u => goPage(u, 'WPTLISTS'), R6: u => goPage(u, 'NEWWPT', 0, { back: 'WPTLISTS' }),
};
[1, 2, 3, 4, 5].forEach(i => {
  ['L', 'R'].forEach((s, k) => {
    PAGES.WLIST[s + i] = u => { const p = PAGES.WLIST.list(u)[u.cdu.p * 10 + (i - 1) * 2 + k]; if (p) goPage(u, 'WPTDATA', 0, { pt: Object.assign({}, p) }); };
  });
});

// ================= NEW USER WPT =================
PAGES.NEWWPT = {
  render(G, u) {
    const c = u.cdu.ctx;
    G.m(0, 'NEW USER WPT', 'c'); G.r(0, '1/1', 'w', true);
    lab(G, 1, 'L', ' IDENT'); dat(G, 1, 'L', c.id || '-----');
    lab(G, 2, 'L', ' POS'); dat(G, 2, 'L', c.pos ? posStr(c.pos) : '--------------');
    lab(G, 3, 'L', ' REF WPT/RAD/DIS'); dat(G, 3, 'L', c.ref || '-------/---°/---.-');
    lab(G, 4, 'L', ' TYPE'); dat(G, 4, 'L', AR + (c.type || 'FIXED'), 'c');
    if (c.type === 'MOVING') { lab(G, 4, 'R', 'CRS/SPD '); dat(G, 4, 'R', c.mv ? pad(c.mv.crs, 3) + '°/' + c.mv.spd + 'KT' : '---°/---KT'); }
    pl(G, 6, c.back === 'WPTDATA' ? 'WPT DATA' : 'WPT LISTS', 'c');
    if (c.id && c.pos) pr(G, 6, 'STORE');
  },
  L1(u) { const s = spTake(u); if (!/^[A-Z0-9]{1,5}$/.test(s)) return invalid(u); u.cdu.ctx.id = s; spClear(u); },
  L2(u) { const p = parseLatLon(spTake(u)); if (!p) return invalid(u); u.cdu.ctx.pos = p; u.cdu.ctx.ref = null; spClear(u); },
  L3(u) {
    const s = spTake(u); if (!s) return;
    if (!/\d{3}\/[\d.]+$/.test(s)) return invalid(u);
    resolvePt(u, s, p => { const c = u.cdu.ctx; c.pos = { lat: p.lat, lon: p.lon }; c.ref = s; if (!c.id) c.id = p.id; spClear(u); });
  },
  L4: u => { const c = u.cdu.ctx; c.type = c.type === 'MOVING' ? 'FIXED' : 'MOVING'; },
  R4(u) {
    if (u.cdu.ctx.type !== 'MOVING') return;
    const m = /^(\d{1,3})\/(\d{1,3})$/.exec(spTake(u)); if (!m || +m[1] > 360) return invalid(u);
    u.cdu.ctx.mv = { crs: +m[1] % 360, spd: +m[2] }; spClear(u);
  },
  L6: u => goPage(u, u.cdu.ctx.back || 'WPTLISTS'),
  R6(u) {
    const c = u.cdu.ctx; if (!c.id || !c.pos) return;
    const W = u.data.user.wpts;
    if (W.length >= 500) return msg(u, 'USER DATABASE FULL');
    if (W.find(w => w.id === c.id)) return msg(u, 'DUPLICATE IDENT');
    const w = { id: c.id, lat: c.pos.lat, lon: c.pos.lon, kind: 'WPT', db: 'USER', type: c.type || 'FIXED' };
    if (c.type === 'MOVING' && c.mv) { w.crs = toTrue(c.mv.crs, w); w.spd = c.mv.spd; }
    W.push(w);
    u.cdu.sp = w.id; msg(u, 'WPT STORED');
    goPage(u, 'WPTDATA', 0, { pt: Object.assign({}, w) });
  },
};

// ================= VNAV / MISSION / NAV STATUS =================
PAGES.VNAV = {
  render(G, u) { G.m(0, 'VNAV', 'c'); G.r(0, '1/1', 'w', true); G.m(6, 'VNAV NOT ACTIVE', 'w'); pl(G, 6, 'INIT/REF', 'c'); },
  L6: u => goPage(u, 'INDEX'),
};
PAGES.MISSION = {
  render(G, u) {
    const m = S.flags.mission || { st: 'REQUESTED' };
    G.m(0, 'MISSION', 'c'); G.r(0, '1/1', 'w', true);
    lab(G, 1, 'L', ' RADAR TARGET', 'y'); G.r(LR(1), 'Z', 'w', true);
    lab(G, 2, 'L', ' ATOS TARGET', 'y'); G.r(LR(2), 'Z', 'w', true);
    lab(G, 3, 'L', '  ATOS TRANSFER STATUS', 'y');
    dat(G, 3, 'L', m.unit && m.unit !== u.n ? 'IDLE' : m.st, 'w');
    if (!m.busy) pr(G, 3, 'START', 'g');
    pl(G, 5, 'RADAR ID X-REF', 'y');
    pl(G, 6, 'NEW USER WPT', 'y'); pr(G, 6, 'DES+SAR', 'y');
  },
  R3(u) {
    if (S.flags.mission && S.flags.mission.busy) return;
    S.flags.mission = { st: 'IN PROGRESS 0%', busy: true, unit: u.n, t0: Date.now() };
  },
  L6: u => goPage(u, 'NEWWPT', 0, { back: 'WPTLISTS' }), R6: u => goPage(u, 'DESSAR'),
};
PAGES.NAVSTAT = {
  render(G, u) {
    const c = u.cdu.ctx;
    if (!c.sub) {
      G.m(0, 'NAV STATUS INDEX', 'c'); G.r(0, '1/1', 'w', true);
      pr(G, 1, 'GPS'); pl(G, 4, 'INS/GPS'); pr(G, 4, 'INS'); pr(G, 6, 'DESELECT');
      return;
    }
    G.m(0, c.sub + ' STATUS', 'c'); G.r(0, '1/1', 'w', true);
    if (S.milciv === 'CIV') {
      lab(G, 1, 'L', ' SOURCE'); dat(G, 1, 'L', 'FMS' + u.n + ' GPS (CIV)');
      lab(G, 2, 'L', ' GPS POS'); dat(G, 2, 'L', S.gpsFail ? '----------------' : fmtPos(S.ac), 'w', true);
    } else {
      lab(G, 1, 'L', ' SOURCE'); dat(G, 1, 'L', 'EGI (MIL) ' + c.sub);
      lab(G, 2, 'L', ' NAV SOLUTION'); dat(G, 2, 'L', S.gpsFail ? 'INS ONLY' : (c.sub === 'INS' ? 'INS ONLY' : c.sub === 'GPS' ? 'GPS ONLY' : 'BLENDED'));
    }
    lab(G, 3, 'L', ' MODE'); dat(G, 3, 'L', S.gpsFail ? 'DEAD RECKONING' : (c.sub === 'INS' ? 'NAV' : '3D NAV'));
    lab(G, 3, 'R', 'SATS '); dat(G, 3, 'R', S.gpsFail ? '0' : '9');
    lab(G, 4, 'L', ' HFOM'); dat(G, 4, 'L', S.gpsFail ? '-.--NM' : '0.02NM');
    lab(G, 4, 'R', 'FOM '); dat(G, 4, 'R', S.gpsFail ? '9' : '1');
    pl(G, 6, 'NAV STATUS', 'c');
  },
  R1: u => { if (!u.cdu.ctx.sub) u.cdu.ctx.sub = 'GPS'; },
  L4: u => { if (!u.cdu.ctx.sub) u.cdu.ctx.sub = 'INS/GPS'; },
  R4: u => { if (!u.cdu.ctx.sub) u.cdu.ctx.sub = 'INS'; },
  R6: u => { if (!u.cdu.ctx.sub) msg(u, 'NAV SOURCE DESELECT N/A'); },
  L6: u => { if (u.cdu.ctx.sub) u.cdu.ctx.sub = null; },
};

// ================= DES + SAR =================
PAGES.DESSAR = {
  n: () => 4,
  render(G, u, p) {
    const c = u.cdu.ctx, sb = p >= 2;
    G.m(0, (sb ? 'STBY ' : '') + 'DES+SAR', 'c'); G.r(0, (p + 1) + '/4', 'w', true);
    if (p % 2 === 0) {
      lab(G, 1, 'L', ' REF ID'); dat(G, 1, 'L', c.ref || '-------');
      lab(G, 2, 'L', ' RAD/DIS'); dat(G, 2, 'L', c.rd ? pad(c.rd.r, 3) + '°/' + c.rd.d.toFixed(1) + 'NM' : '   °/    NM');
      pr(G, 1, 'RTE DISCON'); pl(G, 3, 'SAR'); pr(G, 3, 'HOLD'); pr(G, 4, 'RADIAL-TO'); pr(G, 5, 'TACT DTO');
      pl(G, 6, 'FLY OVER'); pr(G, 6, 'DIRECT-TO');
    } else {
      pl(G, 1, 'CARP'); pl(G, 2, 'TACTICAL APPROACH'); pl(G, 6, 'INIT/REF', 'c');
    }
  },
  L1(u) {
    if (u.cdu.p % 2) return goPage(u, 'CARP');
    const s = spTake(u);
    if (s === 'DELETE') { u.cdu.ctx.ref = null; u.cdu.ctx.rd = null; return spClear(u); }
    if (!/^[A-Z0-9]{1,7}$/.test(s)) return invalid(u);
    resolvePt(u, s, () => { u.cdu.ctx.ref = s; spClear(u); });
  },
  L2(u) {
    if (u.cdu.p % 2) return goPage(u, 'TACAPP', 0, {});
    const m = /^(\d{1,3})\/(\d{1,3}(?:\.\d)?)$/.exec(spTake(u)); if (!m || +m[1] > 360) return invalid(u);
    u.cdu.ctx.rd = { r: +m[1] % 360, d: +m[2] }; spClear(u);
  },
  L3: u => u.cdu.p % 2 === 0 && dsFn(u, 'S/'), R1: u => u.cdu.p % 2 === 0 && dsFn(u, 'D/'),
  R3: u => u.cdu.p % 2 === 0 && dsFn(u, 'H/'), R4: u => u.cdu.p % 2 === 0 && dsFn(u, 'R/'),
  R5: u => u.cdu.p % 2 === 0 && dsFn(u, 'T/'), L6: u => u.cdu.p % 2 === 0 ? dsFn(u, 'O/') : goPage(u, 'INDEX'),
  R6: u => u.cdu.p % 2 === 0 && dsFn(u, 'DTO'),
};
// Apply a DES+SAR function. Without REF ID: write the shortcut in the scratchpad.
function dsFn(u, f) {
  const c = u.cdu.ctx, d = u.data, ri = u.cdu.p >= 2 ? 1 - d.act : d.act;
  if (!c.ref) {
    if (f === 'DTO') { msg(u, 'ENTER REF ID'); return; }
    u.cdu.sp = f; u.cdu.del = false;
    goPage(u, 'LEGS', 0, { ri });
    return;
  }
  resolvePt(u, c.ref, base => {
    let pt = base;
    if (c.rd) { const q = gDest(base, toTrue(c.rd.r, base), c.rd.d); pt = Object.assign(q, { id: tempName(u, base.id), kind: 'WPT', db: 'TEMP', temp: true }); }
    if (f === 'R/') return goPage(u, 'RADIALTO', 0, { fix: base, crs: c.rd ? c.rd.r : null, dis: c.rd ? c.rd.d : null });
    const rt = editRoute(u, ri);
    let idx = c.rd ? -1 : rt.legs.findIndex((l, i) => i >= Math.max(rt.act, 0) && l.id === pt.id);
    if (f === 'DTO') {
      if (idx >= 0) directTo(u, rt, idx); else directTo(u, rt, -1, pt);
      if (ri !== d.act) delete rt.dto;
      return goPage(u, 'LEGS', 0, { ri });
    }
    if (idx < 0) {
      if (f === 'D/') return msg(u, 'NOT IN ROUTE');
      directTo(u, rt, -1, pt); if (ri !== d.act) delete rt.dto; idx = rt.act;
    }
    applyLegFn(u, ri, rt, idx, f);
    if (f === 'D/' || f === 'O/' || f === 'T/') goPage(u, 'LEGS', 0, { ri });
  });
}

// ================= HOLD =================
function defHold(rt, i) {
  const lc = legCourse(rt, i);
  const fix = rt.legs[i];
  return { dir: 'RIGHT', inbd: lc ? Math.round(norm360(lc.crs - (S.setup.mag === 'MAG' ? magVar(fix.lat, fix.lon) : 0))) % 360 : 360, min: 1.0, nm: null, spd: null, alt: null };
}
function findLeg(u, ri, id) { const rt = viewRoute(u, ri); const i = rt.legs.findIndex(l => l.uid === id); return { rt, i, l: rt.legs[i] }; }
function holdStatus(u, legUid) {
  const live = u.data.routes[u.data.act];
  if (live.holdRun && live.holdRun.uid === legUid) return live.holdRun.exit ? 'EXIT ARMED' : 'ACTIVE';
  const k = live.legs.findIndex(l => l.uid === legUid);
  if (k >= 0 && k === live.act) return 'ARMED';
  return 'INACTIVE';
}
PAGES.HOLD = {
  render(G, u) {
    const c = u.cdu.ctx; const f = findLeg(u, c.ri, c.uid);
    G.modTitle = c.ri === u.data.act;
    const act = c.ri === u.data.act;
    title(G, u, (act ? 'ACT ' : '') + 'RTE ' + (c.ri + 1) + ' HOLD', '1/1', act ? 'c' : 'b');
    if (!f.l || !f.l.hold) { G.m(6, 'NO HOLD', 'w'); return; }
    const h = f.l.hold, st = holdStatus(u, c.uid);
    lab(G, 1, 'L', ' FIX'); dat(G, 1, 'L', f.l.id);
    lab(G, 1, 'R', 'SPD/TGT ALT '); dat(G, 1, 'R', (h.spd || '---') + '/' + (h.alt || '-----'));
    lab(G, 2, 'L', ' TURN DIR'); dat(G, 2, 'L', AR + h.dir, 'c');
    lab(G, 2, 'R', 'FIX ETA '); const e = etaOf(u.data.routes[u.data.act], f.i); dat(G, 2, 'R', st !== 'INACTIVE' || act ? (e ? fmtZ(e) : '----z') : '----z');
    lab(G, 3, 'L', ' INBD CRS'); dat(G, 3, 'L', pad(h.inbd, 3) + (S.setup.mag === 'MAG' ? '°' : 'T'));
    lab(G, 4, 'L', ' LEG TIME/DIS'); dat(G, 4, 'L', (h.nm ? '-.-' : h.min.toFixed(1)) + 'MIN/' + (h.nm ? h.nm.toFixed(1) : '--.-') + 'NM', 'w', false);
    lab(G, 5, 'L', ' EXIT TYPE'); dat(G, 5, 'L', 'MANUAL');
    lab(G, 5, 'R', 'STATUS '); dat(G, 5, 'R', st, st === 'INACTIVE' ? 'w' : 'm');
    if (st === 'ACTIVE') pr(G, 6, 'EXIT');
    if (act && u.cdu.mod) G.t(DR(6), 0, AL + 'ERASE', 'k', false, true);
  },
  edit(u, fn) {
    const c = u.cdu.ctx; const rt = editRoute(u, c.ri); const l = rt.legs.find(x => x.uid === c.uid);
    if (!l || !l.hold) return;
    if (fn(l.hold, l) === false) invalid(u); else spClear(u);
  },
  R1(u) {
    const s = spTake(u);
    this.edit(u, h => { if (s === 'DELETE') { h.spd = h.alt = null; return; } const m = /^(\d{2,3})?\/(\d{3,5}|FL\d{3})?$/.exec(s); if (!m || !s) return false; if (m[1]) h.spd = m[1]; if (m[2]) h.alt = m[2]; });
  },
  L2(u) { const s = spTake(u); this.edit(u, h => { if (s === 'L' || s === 'R') h.dir = s === 'L' ? 'LEFT' : 'RIGHT'; else if (!s) h.dir = h.dir === 'RIGHT' ? 'LEFT' : 'RIGHT'; else return false; }); },
  L3(u) { const s = spTake(u); this.edit(u, h => { if (!/^\d{1,3}$/.test(s) || +s > 360) return false; h.inbd = +s % 360 || 360; }); },
  L4(u) {
    const s = spTake(u);
    this.edit(u, h => {
      let m = /^(\d(?:\.\d)?)$/.exec(s); if (m && +m[1] > 0) { h.min = +m[1]; h.nm = null; return; }
      m = /^\/(\d{1,2}(?:\.\d)?)$/.exec(s); if (m && +m[1] > 0) { h.nm = +m[1]; return; }
      return false;
    });
  },
  R6(u) {
    const live = u.data.routes[u.data.act];
    if (live.holdRun && live.holdRun.uid === u.cdu.ctx.uid) live.holdRun.exit = true;
  },
  L6(u) { if (u.cdu.ctx.ri === u.data.act && u.cdu.mod) erase(u); },
};

// ================= SAR =================
function defSar() { return { type: 'LADDER', leg: 2.0, spc: 1.0, brg: 57, turn: 'RIGHT', ias: 70, dia: 4.0, ang: 30, entry: 1 }; }
PAGES.SAR = {
  render(G, u) {
    const c = u.cdu.ctx; const f = findLeg(u, c.ri, c.uid);
    const live = u.data.routes[u.data.act];
    const running = live.sarRun && live.sarRun.uid === c.uid, susp = live.sarResume && live.sarResume.uid === c.uid;
    G.modTitle = c.ri === u.data.act;
    title(G, u, (running ? 'ACT ' : '') + 'RTE' + (c.ri + 1) + ' SAR', '1/1', c.ri === u.data.act ? 'c' : 'b');
    if (!f.l || !f.l.sar) { G.m(6, 'NO SAR', 'w'); return; }
    const s = f.l.sar;
    lab(G, 1, 'L', ' ID'); dat(G, 1, 'L', f.l.id);
    lab(G, 2, 'L', ' RAD/DIS'); dat(G, 2, 'L', '  °/    NM');
    lab(G, 3, 'L', ' TYPE'); dat(G, 3, 'L', AR + s.type, 'c');
    lab(G, 4, 'L', running || susp ? ' CURRENT WPT' : ' ENTRY WPT');
    dat(G, 4, 'L', running ? pad(live.sarRun.i + 1, 2) : susp ? pad(live.sarResume.i + 1, 2) : (s.entry > 1 ? pad(s.entry, 2) : '--'));
    const B = pad(s.brg, 3) + (S.setup.mag === 'MAG' ? '°' : 'T');
    if (s.type === 'LADDER') {
      lab(G, 1, 'R', 'LEG LENGTH '); dat(G, 1, 'R', s.leg.toFixed(1) + 'NM');
      lab(G, 2, 'R', 'TRACK SPACING '); dat(G, 2, 'R', s.spc.toFixed(1) + 'NM');
      lab(G, 3, 'R', 'BEARING '); dat(G, 3, 'R', B);
      lab(G, 4, 'R', 'TURN '); dat(G, 4, 'R', s.turn + AL, 'c');
    } else if (s.type === 'SQUARE') {
      lab(G, 2, 'R', 'TRACK SPACING '); dat(G, 2, 'R', s.spc.toFixed(1) + 'NM');
      lab(G, 3, 'R', 'BEARING '); dat(G, 3, 'R', B);
    } else {
      lab(G, 1, 'R', 'DIAMETER '); dat(G, 1, 'R', s.dia.toFixed(1) + 'NM');
      lab(G, 2, 'R', 'ANGLE '); dat(G, 2, 'R', pad(s.ang, 2) + '°');
      lab(G, 3, 'R', 'BEARING '); dat(G, 3, 'R', B);
    }
    lab(G, 5, 'R', 'MAX IAS '); dat(G, 5, 'R', s.ias + 'KT');
    if (running) pr(G, 6, 'INTERRUPT'); else if (susp) pr(G, 6, 'RESUME');
    if (c.ri === u.data.act && u.cdu.mod) G.t(DR(6), 0, AL + 'ERASE', 'k', false, true);
  },
  edit: PAGES.HOLD.edit,
  num(u, key, re, lo, hi) {
    const s = spTake(u);
    this.edit(u, (h, l) => { const sar = l.sar; const m = re.exec(s); if (!m || +m[1] < lo || +m[1] > hi) return false; sar[key] = +m[1]; });
  },
  R1(u) { const s = this.cur(u); if (!s) return; if (s.type === 'LADDER') this.num(u, 'leg', /^(\d{1,2}(?:\.\d)?)$/, 0.1, 99); else if (s.type === 'SECTOR') this.num(u, 'dia', /^(\d{1,2}(?:\.\d)?)$/, 0.2, 99); },
  R2(u) { const s = this.cur(u); if (!s) return; if (s.type === 'SECTOR') this.num(u, 'ang', /^(\d{1,2})$/, 10, 90); else this.num(u, 'spc', /^(\d{1,2}(?:\.\d)?)$/, 0.1, 99); },
  R3(u) { this.num(u, 'brg', /^(\d{1,3})$/, 0, 360); },
  R4(u) { const s = this.cur(u); if (s && s.type === 'LADDER') this.edit(u, (h, l) => { l.sar.turn = l.sar.turn === 'RIGHT' ? 'LEFT' : 'RIGHT'; }); },
  R5(u) { this.num(u, 'ias', /^(\d{2,3})$/, 40, 300); },
  L3(u) { this.edit(u, (h, l) => { const o = ['LADDER', 'SQUARE', 'SECTOR']; l.sar.type = o[(o.indexOf(l.sar.type) + 1) % 3]; }); },
  L4(u) { this.num(u, 'entry', /^(\d{1,2})$/, 1, 20); },
  cur(u) { const f = findLeg(u, u.cdu.ctx.ri, u.cdu.ctx.uid); return f.l && f.l.sar; },
  R6(u) {
    const live = u.data.routes[u.data.act], id = u.cdu.ctx.uid;
    if (live.sarRun && live.sarRun.uid === id) { live.sarResume = live.sarRun; live.sarRun = null; live.from = ppos(); }
    else if (live.sarResume && live.sarResume.uid === id) { live.sarRun = live.sarResume; live.sarResume = null; }
  },
  L6(u) { if (u.cdu.ctx.ri === u.data.act && u.cdu.mod) erase(u); },
};
// HOLD.edit applies fn(hold, leg); for SAR the first arg is unused
PAGES.SAR.edit = function (u, fn) {
  const c = u.cdu.ctx; const rt = editRoute(u, c.ri); const l = rt.legs.find(x => x.uid === c.uid);
  if (!l || !l.sar) return;
  if (fn(l.sar, l) === false) invalid(u); else spClear(u);
};

// ================= RADIAL-TO / TACT APPROACH / CARP / FIX / MARK =================
PAGES.RADIALTO = {
  render(G, u) {
    const c = u.cdu.ctx;
    G.m(0, 'RTE ' + (u.data.act + 1) + ' RADIAL-TO', 'c'); G.r(0, '1/1', 'w', true);
    lab(G, 1, 'L', ' FIX'); dat(G, 1, 'L', c.fix ? c.fix.id : '-----');
    lab(G, 2, 'L', ' INBD CRS'); dat(G, 2, 'L', c.crs != null ? pad(c.crs, 3) + '°' : '---°');
    lab(G, 3, 'L', ' DISTANCE'); dat(G, 3, 'L', c.dis != null ? c.dis.toFixed(1) + 'NM' : '--.-NM');
    if (c.fix && c.crs != null && c.dis != null) pl(G, 6, 'NEW RADIAL-TO');
  },
  L1(u) { const s = spTake(u); if (!s) return; resolvePt(u, s, p => { u.cdu.ctx.fix = p; spClear(u); }); },
  L2(u) { const s = spTake(u); if (!/^\d{1,3}$/.test(s) || +s > 360) return invalid(u); u.cdu.ctx.crs = +s % 360; spClear(u); },
  L3(u) { const s = spTake(u); if (!/^\d{1,3}(\.\d)?$/.test(s) || +s <= 0) return invalid(u); u.cdu.ctx.dis = +s; spClear(u); },
  L6(u) {
    const c = u.cdu.ctx; if (!(c.fix && c.crs != null && c.dis != null)) return;
    u.cdu.sp = c.fix.id + pad(c.crs, 3) + '/' + c.dis; u.cdu.del = false;
    goPage(u, 'LEGS', 0, { ri: u.data.act });
  },
};
PAGES.TACAPP = {
  render(G, u) {
    const c = u.cdu.ctx;
    G.m(0, 'TACTICAL APPROACH', 'c'); G.r(0, '1/1', 'w', true);
    lab(G, 1, 'L', ' FIX'); dat(G, 1, 'L', c.fix ? c.fix.id : '-----');
    lab(G, 2, 'L', ' FINAL CRS'); dat(G, 2, 'L', c.crs != null ? pad(c.crs, 3) + '°' : '---°');
    lab(G, 3, 'L', ' FINAL DIST'); dat(G, 3, 'L', (c.dis || 5).toFixed(1) + 'NM');
    if (c.fix && c.crs != null) pr(G, 6, 'INSERT');
    pl(G, 6, 'DES+SAR', 'c');
  },
  L1: PAGES.RADIALTO.L1, L2: PAGES.RADIALTO.L2,
  L3(u) { const s = spTake(u); if (!/^\d{1,2}(\.\d)?$/.test(s) || +s < 1) return invalid(u); u.cdu.ctx.dis = +s; spClear(u); },
  L6: u => goPage(u, 'DESSAR', 1),
  R6(u) {
    const c = u.cdu.ctx; if (!(c.fix && c.crs != null)) return;
    const rt = editRoute(u, u.data.act);
    const crsT = toTrue(c.crs, c.fix), dis = c.dis || 5;
    const fafP = gDest(c.fix, crsT + 180, dis);
    const faf = mkLeg(Object.assign(fafP, { id: tempName(u, c.fix.id), kind: 'WPT', db: 'TEMP', temp: true })); faf.proc = 'APP';
    let i = rt.legs.findIndex((l, k) => k >= Math.max(rt.act, 0) && l.id === c.fix.id);
    if (i < 0) { const fx = mkLeg(c.fix); fx.proc = 'APP'; rt.legs.push(faf, fx); }
    else { rt.legs[i].proc = 'APP'; rt.legs.splice(i, 0, faf); }
    if (rt.act < 0) initAct(rt);
    goPage(u, 'LEGS', 0, { ri: u.data.act });
  },
};
PAGES.CARP = {
  render(G, u) {
    const c = S.carp || {};
    G.m(0, 'CARP', 'c'); G.r(0, '1/1', 'w', true);
    lab(G, 1, 'L', ' TARGET ID'); dat(G, 1, 'L', c.tgt ? c.tgt.id : '-----');
    lab(G, 2, 'L', ' RUN-IN CRS'); dat(G, 2, 'L', c.crs != null ? pad(c.crs, 3) + '°' : '---°');
    lab(G, 3, 'L', ' DROP ALT'); dat(G, 3, 'L', c.alt ? c.alt + 'FT' : '-----FT');
    lab(G, 4, 'L', ' DROP IAS'); dat(G, 4, 'L', (c.ias || 130) + 'KT');
    lab(G, 5, 'L', ' STATUS'); dat(G, 5, 'L', c.active ? 'ACTIVE' : 'INACTIVE', c.active ? 'm' : 'w');
    if (c.tgt && c.crs != null && c.alt) pr(G, 6, c.active ? 'DEACTIVATE' : 'ACTIVATE');
    pl(G, 6, 'DES+SAR', 'c');
  },
  L1(u) { const s = spTake(u); if (!s) return; resolvePt(u, s, p => { S.carp = Object.assign(S.carp || {}, { tgt: p }); spClear(u); }); },
  L2(u) { const s = spTake(u); if (!/^\d{1,3}$/.test(s) || +s > 360) return invalid(u); S.carp = Object.assign(S.carp || {}, { crs: +s % 360 }); spClear(u); },
  L3(u) { const s = spTake(u); if (!/^\d{3,5}$/.test(s)) return invalid(u); S.carp = Object.assign(S.carp || {}, { alt: +s }); spClear(u); },
  L4(u) { const s = spTake(u); if (!/^\d{2,3}$/.test(s)) return invalid(u); S.carp = Object.assign(S.carp || {}, { ias: +s }); spClear(u); },
  R6(u) { if (S.carp && S.carp.tgt) S.carp.active = !S.carp.active; },
  L6: u => goPage(u, 'DESSAR', 1),
};
PAGES.FIX = {
  render(G, u) {
    const c = u.cdu.ctx;
    G.m(0, 'FIX INFO', 'c'); G.r(0, '1/1', 'w', true);
    lab(G, 1, 'L', ' REF ID'); dat(G, 1, 'L', c.ref ? c.ref.id : '-----');
    lab(G, 2, 'L', ' RAD/DIS'); dat(G, 2, 'L', c.rd ? pad(c.rd.r, 3) + '°/' + c.rd.d.toFixed(1) + 'NM' : '---°/---.-NM');
    if (c.ref) { lab(G, 1, 'R', 'BRG/DIS FR '); dat(G, 1, 'R', dispCrs(gBrg(c.ref, S.ac), c.ref) + '/' + fmtDist(gDist(c.ref, S.ac))); }
    const p = this.pt(u);
    if (p) { lab(G, 3, 'L', ' FIX POS'); dat(G, 3, 'L', posStr(p), 'w', true); lab(G, 4, 'L', ' IDENT'); dat(G, 4, 'L', c.id || tempName(u, c.ref.id)); pr(G, 6, 'STORE'); }
  },
  pt(u) { const c = u.cdu.ctx; if (!c.ref || !c.rd) return null; return gDest(c.ref, toTrue(c.rd.r, c.ref), c.rd.d); },
  L1(u) { const s = spTake(u); if (!s) return; resolvePt(u, s, p => { u.cdu.ctx.ref = p; spClear(u); }); },
  L2(u) { const m = /^(\d{1,3})\/(\d{1,3}(?:\.\d)?)$/.exec(spTake(u)); if (!m || +m[1] > 360) return invalid(u); u.cdu.ctx.rd = { r: +m[1] % 360, d: +m[2] }; spClear(u); },
  L4(u) { const s = spTake(u); if (!/^[A-Z0-9]{1,5}$/.test(s)) return invalid(u); u.cdu.ctx.id = s; spClear(u); },
  R6(u) {
    const p = this.pt(u); if (!p) return; const c = u.cdu.ctx;
    const id = c.id || tempName(u, c.ref.id);
    if (u.data.user.wpts.find(w => w.id === id)) return msg(u, 'DUPLICATE IDENT');
    u.data.user.wpts.push({ id, lat: p.lat, lon: p.lon, kind: 'WPT', db: 'USER', type: 'FIXED' });
    u.cdu.sp = id; msg(u, 'WPT STORED'); c.id = null;
  },
};
PAGES.MARK = {
  render(G, u) {
    const c = u.cdu.ctx;
    G.m(0, 'MARK', 'c'); G.r(0, '1/1', 'w', true);
    lab(G, 1, 'L', ' MARK POS'); dat(G, 1, 'L', posStr(c.pos), 'w', true);
    lab(G, 2, 'L', ' TIME'); dat(G, 2, 'L', fmtZ(c.t));
    lab(G, 3, 'L', ' IDENT'); dat(G, 3, 'L', c.id);
    lab(G, 4, 'L', ' BRG/DIS FROM PPOS'); dat(G, 4, 'L', dispCrs(gBrg(S.ac, c.pos), S.ac) + '/' + fmtDist(gDist(S.ac, c.pos)) + 'NM');
    if (!c.stored) pr(G, 6, 'STORE'); else dat(G, 6, 'R', 'STORED', 'g');
  },
  L3(u) { const s = spTake(u); if (!/^[A-Z0-9]{1,5}$/.test(s)) return invalid(u); u.cdu.ctx.id = s; spClear(u); },
  R6(u) {
    const c = u.cdu.ctx; if (c.stored) return;
    if (u.data.user.wpts.find(w => w.id === c.id)) return msg(u, 'DUPLICATE IDENT');
    u.data.user.wpts.push({ id: c.id, lat: c.pos.lat, lon: c.pos.lon, kind: 'WPT', db: 'USER', type: 'FIXED' });
    c.stored = true; u.cdu.sp = c.id;
  },
};

// ================= INIT REF 2/2 pages =================
PAGES.CCLR = {
  render(G, u) {
    G.m(0, 'CENTRAL CLEAR ?', 'c');
    G.m(4, 'ARE YOU SURE YOU', 'w'); G.m(5, 'WANT TO PERFORM A', 'w'); G.m(6, 'CENTRAL CLEAR AND', 'w'); G.m(7, 'DELETE ALL DATA?', 'w');
    G.t(DR(6), 0, AL + 'CANCEL', 'k', false, true); G.r(DR(6), 'CONFIRM' + AR, 'k', false, true);
  },
  L6: u => goPage(u, 'INDEX', 1),
  R6(u) {
    const d = u.data;
    d.routes = [mkRoute(), mkRoute()]; d.act = 0; d.user = DEFAULT_USER(); d.user.wpts = [];
    S.units.forEach(x => { if (x.data === d) { x.cdu.mod = null; x.cdu.pendAct = -1; } });
    msg(u, 'CENTRAL CLEAR COMPLETE'); goPage(u, 'INDEX', 1);
  },
};
PAGES.PLAN = {
  render(G, u) {
    G.m(0, 'PLAN DATA', 'c'); G.r(0, '1/1', 'w', true);
    const P = S.plan;
    lab(G, 1, 'L', ' TRANS ALT'); dat(G, 1, 'L', P.transAlt + 'FT', 'w', true);
    lab(G, 2, 'L', ' TRANS LVL'); dat(G, 2, 'L', 'FL' + pad(P.transLvl, 3), 'w', true);
    if (S.ac.onGnd) {
      lab(G, 1, 'R', 'CRZ WIND '); dat(G, 1, 'R', P.wind ? pad(P.wind.dir, 3) + 'T/' + pad(P.wind.spd, 3) + 'KT' : '---T/---KT', 'w', true);
      lab(G, 2, 'R', 'CRZ TAS '); dat(G, 2, 'R', P.tas + 'KT', 'w', true);
      lab(G, 4, 'L', ' EST FLT TIME'); const rt = u.data.routes[u.data.act];
      const tot = rt.legs.length ? distAlong(rt, rt.legs.length - 1) : null;
      if (tot != null) { const gs = P.tas - (P.wind ? 0 : 0); dat(G, 4, 'L', fmtHMS(tot / gs * 3600).substr(0, 5) + ' / ' + fmtDist(tot) + 'NM'); }
    }
    pl(G, 6, 'INIT/REF', 'c');
  },
  L1(u) { const s = spTake(u); if (!/^\d{4,5}$/.test(s)) return invalid(u); S.plan.transAlt = +s; spClear(u); },
  L2(u) { const s = spTake(u).replace(/^FL/, ''); if (!/^\d{2,3}$/.test(s)) return invalid(u); S.plan.transLvl = +s; spClear(u); },
  R1(u) { if (!S.ac.onGnd) return; const s = spTake(u); if (s === 'DELETE') { S.plan.wind = null; return spClear(u); } const m = /^(\d{1,3})\/(\d{1,3})$/.exec(s); if (!m || +m[1] > 360) return invalid(u); S.plan.wind = { dir: +m[1] % 360, spd: +m[2] }; spClear(u); },
  R2(u) { if (!S.ac.onGnd) return; const s = spTake(u); if (s === 'DELETE') { S.plan.tas = 240; return spClear(u); } if (!/^\d{2,3}$/.test(s) || +s < 80) return invalid(u); S.plan.tas = +s; spClear(u); },
  L6: u => goPage(u, 'INDEX', 1),
};
PAGES.FLOG = {
  render(G, u) {
    const L = S.log;
    G.m(0, 'FLIGHT LOG', 'c'); G.r(0, '1/1', 'w', true);
    lab(G, 1, 'L', ' TAKEOFF'); dat(G, 1, 'L', L.to ? fmtZ(L.to) : '----.-z');
    lab(G, 1, 'R', 'LANDING '); dat(G, 1, 'R', L.ldg ? fmtZ(L.ldg) : '----.-z');
    lab(G, 2, 'L', ' INFLIGHT');
    const ft = L.to && !S.ac.onGnd ? (S.simT - L.to) / 60000 : 0;
    dat(G, 2, 'L', pad(Math.floor(ft / 60), 2) + '+' + pad((ft % 60).toFixed(1), 4));
    lab(G, 2, 'R', 'AIR MILES '); dat(G, 2, 'R', Math.round(L.miles) + 'NM');
    lab(G, 3, 'R', 'LANDINGS '); dat(G, 3, 'R', String(L.landings));
    pl(G, 6, 'INIT/REF', 'c');
  },
  L6: u => goPage(u, 'INDEX', 1),
};
PAGES.DISPLAY = {
  render(G, u) {
    G.m(0, 'DISPLAY', 'c'); G.r(0, '1/1', 'w', true);
    lab(G, 1, 'L', ' MODE'); dat(G, 1, 'L', AR + (u.cdu.color ? 'COLOR' : 'GREEN'), 'c');
    pr(G, 3, 'PARALLAX'); pl(G, 6, 'INIT/REF', 'c');
  },
  L1: u => { u.cdu.color = !u.cdu.color; }, R3: u => goPage(u, 'PARALLAX'), L6: u => goPage(u, 'INDEX', 1),
};
PAGES.PARALLAX = {
  render(G, u) {
    G.m(0, 'PARALLAX ADJUST', 'c'); G.r(0, '1/1', 'w', true);
    for (let i = 1; i <= 6; i++) { G.t(DR(i), 0, '-', 'w'); G.r(DR(i), '-', 'w'); }
    pr(G, 2, 'MOVE UP'); G.t(DR(3), 0, AL + 'LEFT  --MOVE--  RIGHT' + AR, 'w'); pr(G, 4, 'MOVE DOWN'); pl(G, 6, 'DISPLAY');
  },
  R2: u => { u.cdu.py = Math.max(-6, u.cdu.py - 1); }, R4: u => { u.cdu.py = Math.min(6, u.cdu.py + 1); },
  L3: u => { u.cdu.px = Math.max(-6, u.cdu.px - 1); }, R3: u => { u.cdu.px = Math.min(6, u.cdu.px + 1); },
  L6: u => goPage(u, 'DISPLAY'),
};
PAGES.TIMER = {
  render(G, u) {
    const T = S.timer;
    G.m(0, 'TIMER', 'c'); G.r(0, '1/1', 'w', true);
    lab(G, 1, 'L', ' ALARM TIME'); lab(G, 1, 'R', 'COUNTDOWN ');
    dat(G, 1, 'L', T.alarm ? fmtHMS(((T.alarm / 1000) % 86400)).replace(/:(\d\d)$/, ':$1').substr(0, 8) + 'z' : '--:--:--z', 'w', true);
    dat(G, 1, 'R', fmtHMS(T.remain), T.running ? 'w' : 'c');
    pr(G, 2, 'ADD 5 MIN'); pr(G, 3, 'ADD 15 MIN'); pr(G, 4, 'ADD 30 MIN');
    dat(G, 5, 'L', AR + (T.running ? 'STOP' : 'START'), 'w'); pr(G, 5, 'CLEAR');
    pl(G, 6, 'INIT/REF', 'c');
  },
  setRemain(sec) { const T = S.timer; T.remain = Math.max(0, sec); if (T.running) T.alarm = S.simT + T.remain * 1000; else T.alarm = null; },
  L1(u) {
    const s = spTake(u).replace(/:/g, ''); const m = /^(\d{2})(\d{2})(\d{2})?$/.exec(s);
    if (!m || +m[1] > 23 || +m[2] > 59) return invalid(u);
    const now = new Date(S.simT); const t = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), +m[1], +m[2], +(m[3] || 0));
    let a = t; if (a <= S.simT) a += 86400e3;
    S.timer.alarm = a; S.timer.remain = (a - S.simT) / 1000; S.timer.running = true; spClear(u);
  },
  R1(u) {
    const s = spTake(u); const m = /^(\d{1,2}):?(\d{2}):?(\d{2})$/.exec(s);
    if (!m || +m[2] > 59 || +m[3] > 59) return invalid(u);
    this.setRemain(+m[1] * 3600 + +m[2] * 60 + +m[3]); spClear(u);
  },
  R2() { PAGES.TIMER.setRemain(S.timer.remain + 300); }, R3() { PAGES.TIMER.setRemain(S.timer.remain + 900); }, R4() { PAGES.TIMER.setRemain(S.timer.remain + 1800); },
  L5() { const T = S.timer; T.running = !T.running && T.remain > 0; T.alarm = T.running ? S.simT + T.remain * 1000 : null; },
  R5() { S.timer = { alarm: null, remain: 0, running: false }; },
  L6: u => goPage(u, 'INDEX', 1),
};
PAGES.EFIS = {
  keys: ['NAVAID', 'NDB', 'AIRPORT', 'USER WPT', 'BULLS EYE'],
  render(G, u) {
    G.m(0, 'EFIS', 'c'); G.r(0, '1/1', 'w', true);
    const E = S.efis;
    lab(G, 1, 'L', ' NAVAID'); dat(G, 1, 'L', AR + (E.NAVAID ? 'ON' : 'OFF'));
    lab(G, 2, 'L', ' NDB'); dat(G, 2, 'L', AR + (E.NDB ? 'ON' : 'OFF'));
    lab(G, 1, 'R', 'AIRPORT '); dat(G, 1, 'R', (E.AIRPORT ? 'ON' : 'OFF') + AL);
    lab(G, 2, 'R', 'USER WPT '); dat(G, 2, 'R', (E['USER WPT'] ? 'ON' : 'OFF') + AL);
    lab(G, 3, 'R', 'BULLS EYE '); dat(G, 3, 'R', (E['BULLS EYE'] ? 'ON' : 'OFF') + AL);
    lab(G, 5, 'R', 'REF ID '); dat(G, 5, 'R', 'PPOS');
    pl(G, 6, 'INIT/REF', 'c');
    const any = this.keys.some(k => E[k]); pr(G, 6, any ? 'ALL OFF' : 'ALL ON');
  },
  L1() { S.efis.NAVAID = !S.efis.NAVAID; }, L2() { S.efis.NDB = !S.efis.NDB; }, R1() { S.efis.AIRPORT = !S.efis.AIRPORT; },
  R2() { S.efis['USER WPT'] = !S.efis['USER WPT']; }, R3() { S.efis['BULLS EYE'] = !S.efis['BULLS EYE']; },
  R6() { const any = PAGES.EFIS.keys.some(k => S.efis[k]); PAGES.EFIS.keys.forEach(k => { S.efis[k] = !any; }); },
  L6: u => goPage(u, 'INDEX', 1),
};
PAGES.DLOAD = {
  types: ['CUSTOM_DATA', 'USER_DATA', 'NAV_DATA'],
  render(G, u) {
    const c = u.cdu.ctx; c.type = c.type || 'CUSTOM_DATA';
    const L = S.flags.load && S.flags.load.unit === u.n ? S.flags.load : null;
    G.m(0, 'DATA LOAD', 'c'); G.r(0, '1/1', 'w', true);
    lab(G, 1, 'L', ' TYPE'); dat(G, 1, 'L', AR + c.type, 'c');
    lab(G, 2, 'L', ' STATUS'); dat(G, 2, 'L', L ? L.st : 'IDLE'); dat(G, 2, 'R', (L ? pad(Math.round(L.kb), 4) : '0000') + 'KB', 'w', true);
    if (!L || !L.busy) pr(G, 3, 'START');
    if (c.type === 'USER_DATA' && (!L || !L.busy)) pr(G, 4, 'SAVE');
    pl(G, 6, 'INIT/REF', 'c');
  },
  L1: u => { const t = PAGES.DLOAD.types; u.cdu.ctx.type = t[(t.indexOf(u.cdu.ctx.type) + 1) % 3]; },
  R3(u) {
    if (!S.ac.onGnd) return msg(u, 'NOT AVAILABLE IN AIR');
    if (S.fmsSel === u.n) return msg(u, 'SET FMS SEL TO FMS' + (3 - u.n));
    S.flags.load = { unit: u.n, type: u.cdu.ctx.type, st: 'LOADING 0%', busy: true, t0: Date.now(), kb: 0 };
  },
  R4(u) {
    if (u.cdu.ctx.type !== 'USER_DATA') return;
    S.flags.load = { unit: u.n, type: 'SAVE', st: 'SAVING 0%', busy: true, t0: Date.now(), kb: 0 };
  },
  L6: u => goPage(u, 'INDEX', 1),
};
PAGES.MAINT = {
  render(G, u) {
    G.m(0, 'MAINTENANCE', 'c'); G.r(0, '1/1', 'w', true);
    lab(G, 2, 'L', ' ENTER PASSWORD'); dat(G, 2, 'L', '--------');
    G.m(8, 'FOR MAINTENANCE USE', 'w', true);
    pl(G, 6, 'INIT/REF', 'c');
  },
  L2(u) { if (spTake(u)) { spClear(u); msg(u, 'INVALID PASSWORD'); } },
  L6: u => goPage(u, 'INDEX', 1),
};

// ================= SELECT (duplicate idents) =================
PAGES.SELECT = {
  render(G, u) {
    const L = u.cdu.ctx.list;
    G.m(0, 'SELECT WPT', 'c'); G.r(0, '1/1', 'w', true);
    L.slice(0, 6).forEach((p, i) => {
      lab(G, i + 1, 'L', ' ' + ({ NAV: 'NAV', CUSTOM: 'CUSTOM', USER: 'USER' }[p.db] || p.db) + ' ' + (p.kind === 'AIRPORT' ? 'APT' : p.kind));
      dat(G, i + 1, 'L', AL + p.id + ' ' + fmtPos(p).replace(/°/g, ''), 'w', true);
    });
  },
};
[1, 2, 3, 4, 5, 6].forEach(i => {
  PAGES.SELECT['L' + i] = u => {
    const c = u.cdu.ctx, p = c.list[i - 1]; if (!p) return;
    const b = c.back, cb = c.cb;
    u.cdu.page = b.page; u.cdu.p = b.p; u.cdu.ctx = b.ctx;
    cb(p);
  };
});

// ================= SCRATCHPAD EDITOR =================
PAGES.SPED = {
  render(G, u) {
    const c = u.cdu;
    G.m(0, 'SCRATCHPAD EDITOR', 'c'); G.r(0, '1/1', 'w', true);
    G.t(2, 0, c.sp, 'w');
    G.t(2, Math.min(c.cur, 23), c.sp[c.cur] || '_', 'w', false, true);
    G.t(DR(5), 0, AL + 'LEFT  --MOVE--  RIGHT' + AR, 'g');
    G.m(LR(6), 'SPARE CHAR=' + (24 - c.sp.length), 'g', true);
    pr(G, 6, 'RETURN', 'c');
  },
  L5: u => { u.cdu.cur = Math.max(0, u.cdu.cur - 1); },
  R5: u => { u.cdu.cur = Math.min(u.cdu.sp.length, u.cdu.cur + 1); },
  R6: u => { const b = u.cdu.ctx.back; u.cdu.cur = -1; goPage(u, b.page, b.p, b.ctx); },
};
