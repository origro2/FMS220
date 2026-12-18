// TRAINING DATABASE — invented sample data for practice only. Not for navigation.
const NAVDB = {
  name: 'TRN2612', eff: '10DEC-07JAN/27', second: 'TRN2611  12NOV-09DEC/26',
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
  ].map(([id, lat, lon, freq]) => ({ id, lat, lon, freq, kind: 'VORDME', db: 'NAV', region: 'LL' })),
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
  procs: {
    LLNV: { sid: { NV1A: [['KSEFA', '3000A'], ['NVS02', '6000A']], NV2W: [['WIL', '4000A'], ['NEGEV', '6000A']] },
            star: { NV1E: [['NVS02', '8000B'], ['KSEFA', '4000A']], NV2S: [['ROHAM', '7000B'], ['NVA01', '4000']] } },
    LLOV: { sid: { OV1N: [['OVA01', '3500A'], ['PARAN', '6000A']] }, star: { OV1P: [['PARAN', '9000B'], ['OVA01', '5000']] } },
    LLBG: { sid: { BG1S: [['BGA01', '4000A'], ['SOREK', '8000A']] }, star: { BG1S: [['GAZIT', '9000B'], ['BGA01', '5000']], BG2N: [['BGD01', '6000B']] } },
    LLHA: { sid: { HA1W: [['HAA01', '3000A']] }, star: { HA1A: [['ATLIT', '5000B'], ['HAA01', '3000']] } },
    LCLK: { sid: { LC1E: [['LCA01', '5000A']] }, star: { LC1W: [['LCA01', '8000B']] } },
  },
};

const DEFAULT_CUSTOM = () => ({
  date: '08DEC26', name: 'TRN-SQN',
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
  date: '08DEC26',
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
