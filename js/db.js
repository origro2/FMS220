// TRAINING DATABASE — invented sample data for practice only. Not for navigation.
const NAVDB = {
  name: 'TRN2612', eff: 'DEC10/26', secondName: 'TRN2611', secondDate: 'NOV12/26',
  airports: [
    ['LLBG', 32.0114, 34.8867, 135, 'BEN GURION'], ['LLOV', 29.9403, 34.9358, 1492, 'OVDA'],
    ['LLHA', 32.8094, 35.0431, 28, 'HAIFA'], ['LLER', 29.7237, 35.0114, 288, 'RAMON INTL'],
    ['LLNV', 31.2083, 35.0123, 1330, 'NEVATIM'], ['LLHS', 31.7625, 34.7272, 148, 'HATZOR'],
    ['LLEK', 31.8395, 34.8218, 193, 'TEL NOF'], ['LLRD', 32.6651, 35.1795, 185, 'RAMAT DAVID'],
    ['LLIB', 32.9810, 35.5719, 922, 'ROSH PINA'], ['LLBS', 31.2870, 34.7228, 656, 'BEERSHEBA'],
    ['LLMZ', 31.3282, 35.3886, -1266, 'BAR YEHUDA'], ['LLRM', 30.7761, 34.6667, 1910, 'RAMON'],
    ['LCLK', 34.8751, 33.6249, 8, 'LARNACA'], ['LCPH', 34.7180, 32.4857, 41, 'PAPHOS'],
  ].map(([id, lat, lon, elev, name]) => ({ id, lat, lon, elev, name, kind: 'AIRPORT', db: 'NAV', region: id.startsWith('LC') ? 'LC' : 'LL' })),
  vhf: [
    ['BGN', 32.005, 34.877, '113.50'], ['HFA', 32.802, 35.035, '115.00'], ['OVD', 29.952, 34.944, '112.30'],
    ['NVT', 31.214, 35.030, '114.70'], ['MZD', 31.330, 35.402, '116.90'], ['LCA', 34.880, 33.620, '112.80'],
    ['ELT', 29.570, 34.960, '117.55'], ['RMN', 30.770, 34.680, '108.80'],
  ].map(([id, lat, lon, freq]) => ({ id, lat, lon, freq, kind: 'VORDME', db: 'NAV', region: 'LL', cls: 'C/H' })),
  ndb: [
    ['NV', 31.226, 34.998, '345'], ['RM', 30.784, 34.660, '285'], ['BS', 31.293, 34.716, '402'],
    ['HZ', 31.770, 34.735, '366'], ['EK', 31.846, 34.830, '311'],
  ].map(([id, lat, lon, freq]) => ({ id, lat, lon, freq, kind: 'NDB', db: 'NAV', region: 'LL' })),
  fixes: [
    ['NVS01', 31.300, 35.120], ['NVS02', 31.420, 35.230], ['NVA01', 31.110, 35.140], ['NVA02', 31.330, 34.900],
    ['OVA01', 30.080, 34.990], ['BGA01', 31.900, 34.760], ['BGD01', 32.120, 34.760], ['HAA01', 32.700, 34.930],
    ['LCA01', 34.650, 33.800], ['ZOFAR', 30.880, 35.380],
  ].map(([id, lat, lon]) => ({ id, lat, lon, kind: 'WPT', db: 'NAV', region: 'LL' })),
  airways: {
    T10: ['NETAN', 'SOREK', 'GAZIT', 'LAHAV', 'ARADI', 'ROHAM', 'ZOFAR', 'PARAN', 'YOTVA'],
    T22: ['ATLIT', 'NETAN', 'BGN', 'SOREK', 'OFAKM', 'NEGEV', 'MITZP', 'TZEEL', 'OVD'],
    T35: ['HFA', 'KINER', 'GOLAN'],
    G12: ['BGN', 'LCA01', 'LCA'],
  },
  // Procedures: leg tuple [id, altDb, spdDb, role, legType]. Conditional
  // waypoints '(1500)'/'(INTC)' exist only via procedure selection (book A-285).
  procs: {
    LLNV: { runways: ['08L', '08R', '26L', '26R'],
      sid: { NV1A: { rwys: ['08L', '08R'], legs: [['(1500)', '1500A'], ['KSEFA', '3000A', 250], ['NVS02', '6000A']], trans: { DIMON: [['DIMON', '8000A']] } },
             NV2W: { rwys: ['26L', '26R'], legs: [['WIL', '4000A'], ['NEGEV', '6000A']], trans: { ROHAM: [['ROHAM', '9000A']] } } },
      star: { NV1E: { legs: [['NVS02', '8000B'], ['KSEFA', '4000A', 210]], trans: { ZOFAR: [['ZOFAR', '10000B']] } },
              NV2S: { legs: [['ROHAM', '7000B'], ['NVA01', '4000']] } },
      app: { ILS08L: { rwys: ['08L'], minima: 1530, legs: [['NVA02', '3000A', 180], ['NVA01', '2500', 160, 'FAF'], ['LLNV', '1330', null, 'MAP']],
                       trans: { KSEFA: [['KSEFA', '4000A']] }, missed: [['(INTC)', '3000A', null, null, 'HDG'], ['NVS01', '6000A', null, null, 'FR']] },
             RNAV26R: { rwys: ['26R'], minima: 1700, legs: [['NVS01', '3500A', 180], ['KSEFA', '2800', 160, 'FAF'], ['LLNV', '1330', null, 'MAP']] } } },
    LLOV: { runways: ['02', '20'],
      sid: { OV1N: { rwys: ['02'], legs: [['OVA01', '3500A'], ['PARAN', '6000A']] } },
      star: { OV1P: { legs: [['PARAN', '9000B'], ['OVA01', '5000', 210]] } },
      app: { ILS20: { rwys: ['20'], minima: 1750, legs: [['OVA01', '4000A', 180], ['LLOV', '1492', null, 'MAP']] } } },
    LLBG: { runways: ['08', '12', '21', '26', '30'],
      sid: { BG1S: { rwys: ['26', '30'], legs: [['BGA01', '4000A', 250], ['SOREK', '8000A']] } },
      star: { BG1S: { legs: [['GAZIT', '9000B'], ['BGA01', '5000', 210]] }, BG2N: { legs: [['BGD01', '6000B']] } },
      app: { ILS30: { rwys: ['30'], minima: 335, legs: [['BGA01', '3000A', 180, 'FAF'], ['LLBG', '135', null, 'MAP']] } } },
    LLHA: { runways: ['16', '34'],
      sid: { HA1W: { rwys: ['34'], legs: [['HAA01', '3000A']] } },
      star: { HA1A: { legs: [['ATLIT', '5000B'], ['HAA01', '3000']] } },
      app: { RNAV34: { rwys: ['34'], minima: 600, legs: [['HAA01', '2000A', 160, 'FAF'], ['LLHA', '28', null, 'MAP']] } } },
    LCLK: { runways: ['04', '22'],
      sid: { LC1E: { rwys: ['04'], legs: [['LCA01', '5000A']] } },
      star: { LC1W: { legs: [['LCA01', '8000B']] } },
      app: { ILS22: { rwys: ['22'], minima: 208, legs: [['LCA01', '3000A', 180, 'FAF'], ['LCLK', '8', null, 'MAP']] } } },
  },
};

const DEFAULT_CUSTOM = () => ({
  date: 'DEC08/26', name: 'TRN-SQN',
  wpts: [
    ['WIL', 31.050, 34.850], ['ARADI', 31.260, 35.210], ['DIMON', 31.070, 35.030], ['YERUH', 30.990, 34.930],
    ['MITZP', 30.610, 34.800], ['ZOFAR', 30.550, 35.180], ['PARAN', 30.330, 35.150], ['SHIZF', 30.700, 35.000],
    ['YOTVA', 29.900, 35.060], ['NEGEV', 30.900, 34.800], ['KSEFA', 31.240, 35.100], ['LAHAV', 31.380, 34.870],
    ['GILAT', 31.330, 34.660], ['ROHAM', 30.880, 35.050], ['TZEEL', 30.450, 34.950], ['OFAKM', 31.310, 34.620],
    ['KIDOD', 31.480, 35.100], ['SOREK', 31.750, 34.700], ['NETAN', 32.320, 34.860], ['GOLAN', 32.950, 35.700],
    ['KINER', 32.800, 35.550], ['ATLIT', 32.690, 34.940], ['GAZIT', 31.600, 34.900], ['DZ01', 31.120, 34.960],
  ].map(([id, lat, lon]) => ({ id, lat, lon, kind: 'WPT', db: 'CUSTOM' })),
  routes: [
    { name: 'LLNVLLOV1', pts: ['LLNV', 'KSEFA', 'ROHAM', 'ZOFAR', 'PARAN', 'YOTVA', 'LLOV'] },
    { name: 'LLNVLLOV2', pts: ['LLNV', 'YERUH', 'MITZP', 'TZEEL', 'LLOV'] },
    { name: 'LLOVLLNV1', pts: ['LLOV', 'PARAN', 'SHIZF', 'DIMON', 'LLNV'] },
    { name: 'LLNVLLNV1', pts: ['LLNV', 'WIL', 'NEGEV', 'ROHAM', 'KSEFA', 'LLNV'] },
    { name: 'LLNVLLHA1', pts: ['LLNV', 'LAHAV', 'GAZIT', 'SOREK', 'NETAN', 'ATLIT', 'LLHA'] },
    { name: 'LLNVLLBG1', pts: ['LLNV', 'LAHAV', 'GAZIT', 'LLBG'] },
    { name: 'LLBGLCLK1', pts: ['LLBG', 'NETAN', 'LCA01', 'LCLK'] },
    { name: 'LLHALLIB1', pts: ['LLHA', 'KINER', 'GOLAN', 'LLIB'] },
    { name: 'LLNVLLER1', pts: ['LLNV', 'DIMON', 'SHIZF', 'PARAN', 'LLER'] },
    { name: 'DZTRNG1', pts: ['WIL', 'DZ01', 'DIMON', 'YERUH', 'WIL'] },
  ],
});

const DEFAULT_USER = () => ({
  date: 'DEC08/26', name: 'TRN-USER',
  wpts: [
    { id: 'LZ2', lat: 30.800, lon: 34.900, kind: 'WPT', db: 'USER', type: 'FIXED' },
    { id: 'ZOFAR', lat: 31.000, lon: 35.300, kind: 'WPT', db: 'USER', type: 'FIXED' },
    { id: 'HOME', lat: 31.208, lon: 35.012, kind: 'WPT', db: 'USER', type: 'FIXED' },
  ],
  routes: [],
  bull: null,
});

// mission route that the "GLOBUS" sends through MISSION > START
const MISSION_ROUTE = ['WIL', 'ARADI', 'KIDOD', 'GILAT', 'NEGEV'];
