// Geodesy and formatting helpers (spherical earth, nautical miles, true degrees)
const D2R = Math.PI / 180, R2D = 180 / Math.PI, RE = 3440.065;

function norm360(a) { return ((a % 360) + 360) % 360; }
function angDiff(a, b) { return ((a - b + 540) % 360) - 180; } // a-b in [-180,180)
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function gDist(a, b) {
  const p1 = a.lat * D2R, p2 = b.lat * D2R, dp = p2 - p1, dl = (b.lon - a.lon) * D2R;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * RE * Math.asin(Math.min(1, Math.sqrt(h)));
}
function gBrg(a, b) {
  const p1 = a.lat * D2R, p2 = b.lat * D2R, dl = (b.lon - a.lon) * D2R;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return norm360(Math.atan2(y, x) * R2D);
}
function gDest(p, brg, d) {
  const dr = d / RE, t = brg * D2R, p1 = p.lat * D2R, l1 = p.lon * D2R;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(dr) + Math.cos(p1) * Math.sin(dr) * Math.cos(t));
  const l2 = l1 + Math.atan2(Math.sin(t) * Math.sin(dr) * Math.cos(p1), Math.cos(dr) - Math.sin(p1) * Math.sin(p2));
  return { lat: p2 * R2D, lon: ((l2 * R2D + 540) % 360) - 180 };
}
// cross track (NM, + = right of track a->b)
function gXtk(a, b, p) {
  const d13 = gDist(a, p) / RE;
  const t13 = gBrg(a, p) * D2R, t12 = gBrg(a, b) * D2R;
  return Math.asin(clamp(Math.sin(d13) * Math.sin(t13 - t12), -1, 1)) * RE;
}
// along-track distance from a toward b
function gAtd(a, b, p) {
  const d13 = gDist(a, p) / RE, x = gXtk(a, b, p) / RE;
  const v = Math.acos(clamp(Math.cos(d13) / Math.cos(x), -1, 1)) * RE;
  return Math.cos((gBrg(a, p) - gBrg(a, b)) * D2R) < 0 ? -v : v;
}
// magnetic variation (east +), simple training model for the region
function magVar(lat, lon) { return 4.6 + (lon - 35) * 0.12 + (lat - 31) * 0.05; }

function pad(n, w, ch) { n = String(n); while (n.length < w) n = (ch || '0') + n; return n; }
function fmtLat(lat) {
  const h = lat < 0 ? 'S' : 'N'; lat = Math.abs(lat);
  let d = Math.floor(lat), m = (lat - d) * 60;
  if (m >= 59.995) { d++; m = 0; }
  return h + pad(d, 2) + '°' + pad(m.toFixed(2), 5);
}
function fmtLon(lon) {
  const h = lon < 0 ? 'W' : 'E'; lon = Math.abs(lon);
  let d = Math.floor(lon), m = (lon - d) * 60;
  if (m >= 59.995) { d++; m = 0; }
  return h + pad(d, 3) + '°' + pad(m.toFixed(2), 5);
}
function fmtPos(p) { return fmtLat(p.lat) + ' ' + fmtLon(p.lon); }

// Coordinate entry (book 5-10): degrees with optional minutes to 0.01',
// e.g. N3120.2/E03520.3, N3120.2E03520.3, N60W146, N3120/E035, N31/E03520.5
function parseLatLon(s) {
  const m = /^([NS])(\d{2})(\d{2}(?:\.\d{1,2})?)?\/?([EW])(\d{3})(\d{2}(?:\.\d{1,2})?)?$/.exec(s);
  if (!m) return null;
  const latM = m[3] ? +m[3] : 0, lonM = m[6] ? +m[6] : 0;
  if (latM >= 60 || lonM >= 60) return null;
  const lat = (+m[2] + latM / 60) * (m[1] === 'S' ? -1 : 1);
  const lon = (+m[5] + lonM / 60) * (m[4] === 'W' ? -1 : 1);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

// UTM (WGS84)
function toUTM(lat, lon) {
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996;
  const e2 = f * (2 - f), ep2 = e2 / (1 - e2);
  const zone = Math.floor((lon + 180) / 6) + 1;
  const lon0 = ((zone - 1) * 6 - 180 + 3) * D2R;
  const phi = lat * D2R, lam = lon * D2R;
  const N = a / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
  const T = Math.tan(phi) ** 2, C = ep2 * Math.cos(phi) ** 2, A = Math.cos(phi) * (lam - lon0);
  const M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * phi
    - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * phi)
    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * phi)
    - (35 * e2 ** 3 / 3072) * Math.sin(6 * phi));
  const E = k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T ** 2 + 72 * C - 58 * ep2) * A ** 5 / 120) + 500000;
  let Nn = k0 * (M + N * Math.tan(phi) * (A ** 2 / 2 + (5 - T + 9 * C + 4 * C ** 2) * A ** 4 / 24
    + (61 - 58 * T + T ** 2 + 600 * C - 330 * ep2) * A ** 6 / 720));
  if (lat < 0) Nn += 10000000;
  const bands = 'CDEFGHJKLMNPQRSTUVWX';
  const band = bands[clamp(Math.floor((lat + 80) / 8), 0, 19)];
  return { zone, band, e: Math.round(E), n: Math.round(Nn) };
}
function fmtUTM(p) {
  const u = toUTM(p.lat, p.lon);
  return u.zone + u.band + ' ' + pad(u.e, 6) + ' ' + pad(u.n, 8);
}

// time helpers: t is ms since epoch (UTC)
function fmtZ(t) { // 1757:04z (book UTC format)
  const d = new Date(t);
  return pad(d.getUTCHours(), 2) + pad(d.getUTCMinutes(), 2) + ':' + pad(d.getUTCSeconds(), 2) + 'z';
}
function fmtClock(sec) { // HHMM:SS from seconds of day
  sec = ((Math.round(sec) % 86400) + 86400) % 86400;
  return pad(Math.floor(sec / 3600), 2) + pad(Math.floor(sec / 60) % 60, 2) + ':' + pad(sec % 60, 2);
}
function fmtDur(sec) { // H+MM:SS (INFLIGHT / endurance)
  sec = Math.max(0, Math.round(sec));
  return Math.floor(sec / 3600) + '+' + pad(Math.floor(sec / 60) % 60, 2) + ':' + pad(sec % 60, 2);
}
function fmtHMS(sec) {
  sec = Math.max(0, Math.round(sec));
  return pad(Math.floor(sec / 3600), 2) + ':' + pad(Math.floor(sec / 60) % 60, 2) + ':' + pad(sec % 60, 2);
}
function fmtDate(t) {
  const d = new Date(t), M = 'JANFEBMARAPRMAYJUNJULAUGSEPOCTNOVDEC';
  return M.substr(d.getUTCMonth() * 3, 3) + pad(d.getUTCDate(), 2) + '/' + pad(d.getUTCFullYear() % 100, 2); // OCT20/04
}
function fmtDist(d) {
  if (d >= 999.5) return Math.round(d) + '';
  if (d >= 99.95) return d.toFixed(0);
  return d.toFixed(d < 9.995 ? 2 : 1);
}
