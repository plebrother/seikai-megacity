// 霁海国际机场: the geometric plan of the whole airport as pure data. Everything is written in the frame of the island: u along the long side (heading 082, about
// east), v to the right of it (about south), origin in the middle. wv() and uv() go to world coordinates and back, YAW is the heading of the frame.
// Used by src/layers/airfield.js (surfaces, markings, buildings), src/landmarks/airport_terminal.js (stands and lanes on the pad), src/systems/aircraft.js (with
// core/airport.traffic.js), gen/streets/airport.mjs (landside roads), gen/lib/groundmap.mjs (groundMarks) and verify/airport-plan.mjs, which checks all of it.
// Dimensions follow ICAO Annex 14 for code 4E, see docs/reference/airport-port-industry.md: runway to taxiway 180 m, taxiway to taxiway 80, taxiway to object 43.5.
import { ISLANDS, LANDMARKS } from '../plan/masterplan.js';
import { ROADS } from './constants.js';
import { region } from './polybool.js';
import { signedArea, inPoly, bbox } from './geo.js';

const I = ISLANDS.find((i) => i.id === 'airport') || {
    cx: 4800,
    cz: 18000,
    w: 5600,
    d: 3000,
    yaw: 0.14,
    h: 5.5,
    cut: 160,
  },
  L = LANDMARKS.find((l) => l.id === 'airport_terminal') || { x: 4750, z: 17750, w: 1100, d: 420, yaw: 0.14 };
export const YAW = I.yaw,
  HW = I.w / 2,
  HD = I.d / 2,
  CUT = Math.max(160, I.cut || 0);
/** Height of the island and of everything paved on it: 0.4 m above the grass, runways, aprons and yards in one plane. */
export const GRASS = I.h,
  TOP = I.h + 0.4;
const C = Math.cos(YAW),
  S = Math.sin(YAW);
export const wv = (u, v) => [I.cx + u * C + v * S, I.cz - u * S + v * C];
export const uv = (x, z) => {
  const a = x - I.cx,
    b = z - I.cz;
  return [a * C - b * S, a * S + b * C];
};
/** World yaw (front = +z turned by yaw) of something that looks along (du, dv). */
export const yawOf = (du, dv) => Math.atan2(du, dv) + YAW;
export const REACH = Math.hypot(HW, HD) + 250;
const pc = uv(L.x, L.z);
/** Pad of the terminal: the landmark paves it, in its own coordinates x = u - PAD.u, z = v - PAD.v. */
export const PAD = {
  u: pc[0],
  v: pc[1],
  w: L.w,
  d: L.d,
  u0: pc[0] - L.w / 2,
  u1: pc[0] + L.w / 2,
  v0: pc[1] - L.d / 2,
  v1: pc[1] + L.d / 2,
};
export const rect = (u0, v0, u1, v1) => [
  [u0, v0],
  [u1, v0],
  [u1, v1],
  [u0, v1],
];
export const chamfer = (hu, hv, c) => [
  [-hu + c, -hv],
  [hu - c, -hv],
  [hu, -hv + c],
  [hu, hv - c],
  [hu - c, hv],
  [-hu + c, hv],
  [-hu, hv - c],
  [-hu, -hv + c],
];
export const ISLAND = chamfer(HW, HD, CUT);
const sym = (f) => [f(-1), f(1)].flat();

// ------------------------------------------------------------------------------------------------ runways
/** a: designation at the west end (read when landing eastwards), b: at the east end. Outer ones are for landing, inner ones for take-off. */
export const RUNWAYS = [
  { id: 'N1', v: -1300, u0: -2050, u1: 650, w: 60, a: '08L', b: '26R', use: 'land' },
  { id: 'N2', v: -920, u0: -2050, u1: 950, w: 60, a: '08R', b: '26L', use: 'start' },
  { id: 'S1', v: 920, u0: -2050, u1: 950, w: 60, a: '09L', b: '27R', use: 'start' },
  { id: 'S2', v: 1300, u0: -2050, u1: 650, w: 60, a: '09R', b: '27L', use: 'land' },
];
export const STRIP = 140,
  RESA = 300,
  TW = 12.5,
  TS = 19,
  HOLD = 107.5,
  BLAST = 60; // half strip, free length behind an end, half taxiway, half with shoulders, holding line from the runway axis

// ------------------------------------------------------------------------------------------------ taxiways
/** Arc that joins two arms leaving P in the directions a and b, tangent to both. */
export function fillet(P, a, b, R) {
  const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1])),
    phi = Math.acos(dot),
    t = R / Math.tan(phi / 2),
    h = R / Math.sin(phi / 2),
    m = Math.hypot(a[0] + b[0], a[1] + b[1]);
  if (m < 1e-6) return { t: 0, pts: [P] };
  const O = [P[0] + ((a[0] + b[0]) / m) * h, P[1] + ((a[1] + b[1]) / m) * h],
    s = [P[0] + a[0] * t - O[0], P[1] + a[1] * t - O[1]],
    sw = Math.PI - phi,
    sg = a[0] * b[1] - a[1] * b[0] > 0 ? -1 : 1,
    n = Math.max(3, Math.ceil((sw * R) / Math.max(4, R * 0.12))),
    pts = [];
  for (let i = 0; i <= n; i++) {
    const q = (sg * sw * i) / n,
      c = Math.cos(q),
      d = Math.sin(q);
    pts.push([O[0] + s[0] * c - s[1] * d, O[1] + s[0] * d + s[1] * c]);
  }
  return { t, pts };
}
const dir = (a, b) => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, l];
};
/** Polyline with rounded corners: R one radius or one per inner corner. */
export function rounded(p, R) {
  const o = [p[0]];
  for (let i = 1; i < p.length - 1; i++) {
    const a = dir(p[i], p[i - 1]),
      b = dir(p[i], p[i + 1]),
      r = Array.isArray(R) ? R[i - 1] : R;
    if (Math.abs(a[0] * b[1] - a[1] * b[0]) < 1e-3) {
      o.push(p[i]);
      continue;
    }
    o.push(
      ...fillet(
        p[i],
        a,
        b,
        Math.min(
          r,
          Math.min(a[2], b[2]) * 0.98 * Math.tan(Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))) / 2),
        ),
      ).pts,
    );
  }
  o.push(p[p.length - 1]);
  return o.filter((q, i) => !i || Math.hypot(q[0] - o[i - 1][0], q[1] - o[i - 1][1]) > 0.02);
}
const T = (id, a, b, o = {}) => ({ id, pts: [a, b], kind: 'taxi', ...o }),
  LN = (id, a, b) => T(id, a, b, { kind: 'lane' });
/** Straight centre lines. kind 'lane': stand taxilane, paved only between the taxiway and the apron. */
export const TAXI = [
  ...sym((s) => {
    const n = s < 0 ? 0 : 1;
    return [
      T('AF'[n], [-2025, 1110 * s], [760, 1110 * s]),
      T('BE'[n], [-2025, 740 * s], [930, 740 * s]),
      T('CD'[n], [-1560, 660 * s], [760, 660 * s]),
      T('AF'[n] + '1', [-2025, 1300 * s], [-2025, 740 * s]),
      T('BE'[n] + '2', [-1900, 920 * s], [-1900, 740 * s]),
      T('AF'[n] + '5', [-372, 1110 * s], [-372, 660 * s]),
      T('AF'[n] + '8', [760, 1110 * s], [760, 660 * s]),
      T('AF'[n] + '9', [630, 1300 * s], [630, 1110 * s]),
      T('BE'[n] + '9', [930, 920 * s], [930, 740 * s]),
    ];
  }),
  T('K', [-1560, -740], [-1560, 740]),
  T('L', [-1480, -740], [-1480, 740]),
  T('Q', [-1660, -480], [-1660, 480]),
  T('Q1', [-1660, -480], [-1560, -480]),
  T('Q2', [-1660, 0], [-1560, 0]),
  T('Q3', [-1660, 480], [-1560, 480]),
  T('R', [-1480, -480], [-1300, -480]),
  LN('N1', [-740, -740], [-740, -112]),
  LN('N2', [-540, -740], [-540, -262]),
  LN('N3', [-205, -740], [-205, -300]),
  LN('N4', [175, -740], [175, -300]),
  LN('N5', [510, -740], [510, -315]),
  LN('N6', [760, -660], [760, -385]),
  LN('M1', [-1480, 200], [160, 200]),
  LN('M2', [-1480, 520], [1080, 520]),
  LN('M4', [-980, 200], [-980, 740]),
  LN('M3', [160, 200], [160, 740]),
  LN('M6', [620, 520], [620, 740]),
  LN('M5', [1000, 520], [1000, 616]),
];
/** Rapid exits: leave the runway at 30 degrees. e = 1 for landings to the east. */
export const EXITS = sym((s) => {
  const n = s < 0 ? 0 : 1,
    X = (id, u, e, v0, v1, R1) => {
      const k = Math.abs(v0 - v1) / Math.tan(Math.PI / 6);
      return {
        id,
        e,
        rw: RUNWAYS.find((r) => r.v === v0 * s).id,
        pts: rounded(
          [
            [u - 190 * e, v0 * s],
            [u, v0 * s],
            [u + k * e, v1 * s],
            [u + (k + 70) * e, v1 * s],
          ],
          [550, R1],
        ),
      };
    };
  return [
    X('AF'[n] + '6', -300, 1, 1300, 1110, 170),
    X('AF'[n] + '7', 60, 1, 1300, 1110, 170),
    X('AF'[n] + '3', -1050, -1, 1300, 1110, 170),
    X('BE'[n] + '7', 260, 1, 920, 740, 170),
    X('BE'[n] + '4', -960, -1, 920, 740, 170),
  ];
});
/** Curves at the crossings of the straight lines. rw: joins a runway (pavement only, no painted line). */
export const CURVES = (() => {
  const o = [],
    A = [
      ...TAXI,
      ...RUNWAYS.map((r) => ({
        id: r.id,
        rw: 1,
        pts: [
          [r.u0, r.v],
          [r.u1, r.v],
        ],
      })),
    ];
  for (let i = 0; i < A.length; i++)
    for (let j = i + 1; j < A.length; j++) {
      const a = A[i],
        b = A[j];
      if (a.rw && b.rw) continue;
      const [p, q] = a.pts,
        [r, s] = b.pts,
        d1 = dir(p, q),
        d2 = dir(r, s),
        den = d1[0] * d2[1] - d1[1] * d2[0];
      if (Math.abs(den) < 0.5) continue;
      const k = ((r[0] - p[0]) * d2[1] - (r[1] - p[1]) * d2[0]) / den,
        m = ((r[0] - p[0]) * d1[1] - (r[1] - p[1]) * d1[0]) / den;
      if (k < -1 || k > d1[2] + 1 || m < -1 || m > d2[2] + 1) continue;
      const P = [p[0] + d1[0] * k, p[1] + d1[1] * k],
        R = a.kind === 'lane' && b.kind === 'lane' ? 34 : 39.9;
      for (const x of [-1, 1])
        for (const y of [-1, 1]) {
          const la = x < 0 ? k : d1[2] - k,
            lb = y < 0 ? m : d2[2] - m;
          if (la < R || lb < R) continue;
          o.push({
            P,
            R,
            a: a.id,
            b: b.id,
            rw: a.rw || b.rw || 0,
            pts: fillet(P, [d1[0] * x, d1[1] * x], [d2[0] * y, d2[1] * y], R).pts,
          });
        }
    }
  return o;
})();

// ------------------------------------------------------------------------------------------------ paved areas
const q = PAD;
/** kind: apron (concrete, aircraft), yard (asphalt, vehicles). They touch but never overlap. */
export const AREAS = [
  {
    id: 'north',
    kind: 'apron',
    poly: [
      [-860, -616],
      [1160, -616],
      [1160, -350],
      [560, -350],
      [560, -292],
      [q.u1, -292],
      [q.u1, q.v0],
      [q.u0, q.v0],
      [q.u0, -70],
      [-860, -70],
    ],
  },
  {
    id: 'south',
    kind: 'apron',
    poly: [
      [-1030, 156],
      [206, 156],
      [206, 300],
      [1130, 300],
      [1130, 616],
      [-1030, 616],
    ],
  },
  { id: 'hangars', kind: 'apron', poly: rect(-1905, -520, -1682, 520) },
  { id: 'runup', kind: 'apron', poly: rect(-1330, -530, -1215, -430) },
  { id: 'fire', kind: 'apron', poly: rect(-1458, -96, -1366, -14) },
  {
    id: 'cargo',
    kind: 'yard',
    poly: [
      [206, 236],
      [880, 236],
      [880, 264],
      [1060, 264],
      [1060, 300],
      [206, 300],
    ],
    gates: [[520, 236, 0, -1]],
  },
  { id: 'gse', kind: 'yard', poly: rect(-1440, 40, -1250, 142) },
  { id: 'fuel', kind: 'yard', poly: rect(-2640, -390, -2170, 390) },
  {
    id: 'P4',
    kind: 'yard',
    park: 1,
    poly: rect(800, -243, 1370, -152),
    gates: [
      [1000, -152, 0, 1],
      [1290, -152, 0, 1],
    ],
  },
  { id: 'P5', kind: 'yard', park: 1, poly: rect(1430, -243, 1690, -168), gates: [[1500, -168, 0, 1]] },
  { id: 'P2', kind: 'yard', park: 1, poly: rect(330, 24, 610, 82), gates: [[470, 24, 0, -1]] },
  {
    id: 'P3',
    kind: 'yard',
    park: 1,
    poly: [
      [655, 14],
      [905, 14],
      [905, 150],
      [760, 128],
      [655, 108],
    ],
    gates: [[780, 14, 0, -1]],
  },
  { id: 'rental', kind: 'yard', park: 1, poly: rect(985, 96, 1222, 184), gates: [[1222, 140, 1, 0]] },
  { id: 'garage', kind: 'yard', poly: rect(985, -84, 1222, 80), gates: [[1222, 0, 1, 0]] },
  { id: 'office', kind: 'yard', poly: rect(1258, -84, 1660, 96), gates: [[1258, 6, -1, 0]] },
  { id: 'expo', kind: 'yard', poly: rect(1258, 112, 1660, 236), gates: [[1258, 170, -1, 0]] },
  {
    id: 'cater',
    kind: 'yard',
    poly: rect(1416, -424, 1884, -312),
    gates: [
      [1500, -424, 0, -1],
      [1760, -424, 0, -1],
    ],
  },
  {
    id: 'crew',
    kind: 'yard',
    poly: rect(1250, -545, 1960, -456),
    gates: [
      [1450, -456, 0, 1],
      [1700, -456, 0, 1],
    ],
  },
  {
    id: 'fwd1',
    kind: 'yard',
    poly: rect(1320, 364, 1884, 454),
    gates: [
      [1450, 454, 0, 1],
      [1700, 454, 0, 1],
    ],
  },
  {
    id: 'fwd2',
    kind: 'yard',
    poly: rect(1160, 486, 1960, 560),
    gates: [
      [1450, 486, 0, -1],
      [1700, 486, 0, -1],
    ],
  },
  {
    id: 'taxi',
    kind: 'yard',
    park: 2,
    poly: rect(-760, 6, -330, 102),
    gates: [
      [-560, 6, 0, -1],
      [-560, 102, 0, 1],
    ],
  },
  { id: 'plant', kind: 'yard', poly: rect(2436, -128, 2580, -10), gates: [[2436, -60, -1, 0]] },
  { id: 'sewage', kind: 'yard', poly: rect(2440, 270, 2720, 520) },
  { id: 'solarN', kind: 'gravel', poly: rect(2080, -1370, 2690, -800) },
  { id: 'solarS', kind: 'gravel', poly: rect(2080, 800, 2690, 1370) },
  // the west end between the approach lights: cargo reserve, depot of the ground services, a small solar field; ponds for the rain water of the runways lie beside them (SITES)
  { id: 'cargoW', kind: 'yard', poly: rect(-2690, -620, -2230, -440) },
  { id: 'depot', kind: 'yard', poly: rect(-2690, 440, -2230, 620) },
  { id: 'solarW', kind: 'gravel', poly: rect(-2700, 1036, -2230, 1184) },
];
/** Service road behind the fence and the ways that join it to aprons and yards. Half width 3.6. */
export const PERIMETER = rounded(
  [
    [1160, -578],
    [1975, -578],
    [1975, -1462],
    [-HW + CUT - 10, -1462],
    [-HW + 38, -HD + CUT + 10],
    [-HW + 38, HD - CUT - 10],
    [-HW + CUT - 10, 1462],
    [1975, 1462],
    [1975, 590],
    [1130, 590],
  ],
  [20, 20, 40, 40, 40, 40, 20, 20],
);
export const SERVICE = [
  { id: 'ring', pts: PERIMETER },
  {
    id: 'fuel',
    pts: [
      [-HW + 38, 0],
      [-2640, 0],
    ],
  },
  {
    id: 'fuel2',
    pts: [
      [-2170, 0],
      [-1905, 0],
    ],
  },
  {
    id: 'gse',
    pts: [
      [-1250, 90],
      [-900, 90],
      [-900, 156],
    ],
  },
  {
    id: 'gse2',
    pts: [
      [-1345, 40],
      [-1345, 0],
    ],
  },
  {
    id: 'mid',
    pts: [
      [-1366, -55],
      [-860, -55 - 60],
    ],
  },
  {
    id: 'west',
    pts: rounded(
      [
        [-2230, -500],
        [-2070, -500],
        [-2070, 0],
      ],
      [30],
    ),
  },
  {
    id: 'west2',
    pts: rounded(
      [
        [-2070, 0],
        [-2070, 500],
        [-2230, 500],
      ],
      [30],
    ),
  },
  {
    id: 'westN',
    pts: [
      [-HW + 38, -530],
      [-2690, -530],
    ],
  },
  {
    id: 'westS',
    pts: [
      [-HW + 38, 530],
      [-2690, 530],
    ],
  },
  {
    id: 'westP',
    pts: [
      [-HW + 38, 1110],
      [-2700, 1110],
    ],
  },
];
/** Fence between airside and landside, and around the island. */
export const FENCES = [
  [
    [q.u1 + 8, -280],
    [572, -280],
    [572, -338],
    [1172, -338],
  ],
  [
    [1172, -440],
    [1172, -566],
    [1987, -566],
    [1987, -1474],
    [-HW + CUT - 6, -1474],
    [-HW + 26, -HD + CUT + 6],
    [-HW + 26, HD - CUT - 6],
    [-HW + CUT - 6, 1474],
    [1987, 1474],
    [1987, 575],
    [1142, 575],
    [1142, 340],
    [1012, 340],
  ],
  [
    [248, 340],
    [218, 340],
    [218, 146],
    [-878, 146],
    [-878, -58],
    [q.u0 - 6, -58],
  ],
];

// ------------------------------------------------------------------------------------------------ aircraft and stands
/** len, span, height, nose: nose tip in front of the origin (middle of the main gear), ng: nose gear in front of the origin, vr: lift-off speed, code: ICAO letter. */
export const TYPES = {
  nb: { len: 38, span: 35.8, h: 11.9, nose: 17.2, ng: 12.8, vr: 72, code: 'C' },
  nl: { len: 44.5, span: 35.8, h: 12, nose: 20.6, ng: 16.4, vr: 74, code: 'C' },
  wb: { len: 63, span: 60.3, h: 17.2, nose: 29.6, ng: 24.6, vr: 78, code: 'E' },
  wl: { len: 73.5, span: 64.8, h: 18.7, nose: 35.5, ng: 30.4, vr: 81, code: 'E' },
  jb: { len: 70.6, span: 64.4, h: 19.6, nose: 33, ng: 26, vr: 82, code: 'E' },
  tp: { len: 27.2, span: 27, h: 7.7, nose: 12.4, ng: 10.6, vr: 58, code: 'C' },
  bj: { len: 21, span: 20, h: 6.6, nose: 11.2, ng: 9, vr: 62, code: 'B' },
  he: { len: 13.6, span: 11, h: 3.9, nose: 4.3, ng: 2, vr: 0, code: 'H' },
};
/** Prop ids of src/props/aircraft.js per type: ac_<type>_<airline>. f: freighters. */
export const FLEET = {
  nb: ['sk', 'ch', 'so', 'mo'],
  nl: ['ho', 'yu', 'so'],
  wb: ['sk', 'ho', 'mo'],
  wl: ['ch', 'sk'],
  jb: ['sk', 'hk'],
  wf: ['kz'],
  tp: ['sh', 'sk'],
  bj: ['a', 'b'],
  he: ['r', 'b'],
};
const G = [],
  add = (id, u, v, d, type, al, o = {}) =>
    G.push({ id, u, v, d, type: type === 'wf' ? 'wb' : type, prop: `ac_${type}_${al}`, ...o });
{
  // u, v: where the nose tip stops; d: direction the nose points
  const X = (x) => q.u + x,
    Z = (z) => q.v + z,
    W = [-1, 0],
    E = [1, 0],
    N = [0, -1],
    D = [0, 1],
    pier = [-380, 0, 380],
    g = 25;
  // piers 1 to 3 on the pad of the terminal
  [
    [-36, 'nb', 'so'],
    [-78, 'nl', 'ho'],
    [-120, 'nb', 'mo'],
    [-162, 'nb', 'sk'],
  ].forEach(([z, t, a], i) => add('1' + (1 + i), X(pier[0] - g), Z(z), E, t, a, { lane: 'N2', gate: 1, fly: i > 1 }));
  [
    [-58, 'wb', 'sk'],
    [-136, 'wl', 'sk'],
  ].forEach(([z, t, a], i) => add('1' + (6 + i), X(pier[0] + g), Z(z), W, t, a, { lane: 'N3', gate: 1, fly: i > 0 }));
  add('15', X(pier[0]), Z(-214), D, 'wb', 'mo', { lane: 'C', gate: 1 });
  [
    [-58, 'wb', 'mo'],
    [-136, 'jb', 'sk'],
  ].forEach(([z, t, a], i) => add('2' + (1 + i), X(pier[1] - g), Z(z), E, t, a, { lane: 'N3', gate: 1, fly: i > 0 }));
  [
    [-58, 'wl', 'ch'],
    [-136, 'wb', 'ho'],
  ].forEach(([z, t, a], i) => add('2' + (6 + i), X(pier[1] + g), Z(z), W, t, a, { lane: 'N4', gate: 1, fly: i > 0 }));
  add('25', X(pier[1]), Z(-214), D, 'jb', 'sk', { lane: 'C', gate: 1 });
  [
    [-58, 'wb', 'ho'],
    [-136, 'wl', 'ch'],
  ].forEach(([z, t, a], i) => add('3' + (1 + i), X(pier[2] - g), Z(z), E, t, a, { lane: 'N4', gate: 1, fly: i > 0 }));
  [
    [-78, 'nb', 'ch'],
    [-120, 'nl', 'yu'],
    [-162, 'nb', 'sk'],
  ].forEach(([z, t, a], i) => add('3' + (6 + i), X(pier[2] + g), Z(z), W, t, a, { lane: 'N5', gate: 1, fly: i > 0 }));
  add('35', X(pier[2]), Z(-214), D, 'wl', 'sk', { lane: 'C', gate: 1 });
  // remote stands of the west and east apron
  for (let i = 0; i < 10; i++) {
    const v = -582 + i * 45,
      tp = i % 4 === 3;
    if (i < 10)
      add(
        '5' + (i + 1),
        -828,
        v,
        W,
        tp ? 'tp' : i % 3 ? 'nb' : 'nl',
        tp ? 'sh' : ['ho', 'sk', 'so', 'ch', 'so', 'mo', 'yu', 'sk', 'sk', 'so'][i],
        { lane: 'N1', fly: i < 9 && i !== 6 },
      );
    if (i > 0 && i < 9)
      add(
        '6' + i,
        -650,
        v,
        E,
        i % 3 === 2 ? 'tp' : 'nb',
        i % 3 === 2 ? (i % 2 ? 'sk' : 'sh') : ['sk', 'mo', 'so', 'ch'][i % 4],
        { lane: 'N1', fly: i < 8 && i !== 5 },
      );
  }
  for (let i = 0; i < 5; i++) {
    const v = -590 + i * 44;
    add('7' + (1 + i), 670, v, W, i % 2 ? 'tp' : 'nb', i % 2 ? 'sh' : ['sk', 'ch', 'mo'][i >> 1], { lane: 'N6' });
    add('7' + (6 + i), 850, v, E, i % 2 ? 'nb' : 'tp', i % 2 ? 'so' : 'sk', { lane: 'N6' });
  }
  // satellite terminal: wide bodies on the city side and on the runway side
  const wide = [
    ['wb', 'sk'],
    ['wl', 'ch'],
    ['wb', 'ho'],
    ['wb', 'mo'],
    ['jb', 'sk'],
    ['wl', 'sk'],
    ['wb', 'sk'],
    ['wb', 'mo'],
    ['wl', 'ch'],
    ['wb', 'ho'],
    ['wb', 'sk'],
    ['wl', 'sk'],
  ];
  for (let i = 0; i < 12; i++) {
    const u = -862 + i * 77.5,
      [t, a] = wide[i],
      [t2, a2] = wide[(i * 5 + 3) % 12];
    add('8' + String(i + 1).padStart(2, '0'), u, 323, D, t, a, { lane: 'M1', gate: 2, fly: i % 6 !== 4 });
    add('9' + String(i + 1).padStart(2, '0'), u, 377, N, t2, a2, { lane: 'M2', gate: 2, fly: i % 6 !== 2 });
  }
  for (let i = 0; i < 9; i++)
    add(
      'C' + (i + 1),
      290 + i * 78,
      376,
      N,
      ['wf', 'jb', 'wf', 'wf', 'jb', 'wf', 'wf', 'jb', 'wf'][i],
      i % 3 === 1 ? 'hk' : 'kz',
      { lane: 'M2', cargo: 1, fly: i < 4, off: i === 6 },
    );
  // business aviation and helicopters, maintenance
  for (let i = 0; i < 6; i++) add('G' + (i + 1), 925 + i * 38, -596, N, 'bj', i % 3 ? 'a' : 'b', { free: 1 });
  for (let i = 0; i < 4; i++)
    add('G' + (7 + i), 925 + i * 38, -536, N, 'bj', i % 2 ? 'a' : 'b', { free: 1, off: i === 2 });
  [
    ['wb', 'sk', -455],
    ['wl', 'ch', -350],
    ['nb', 'so', -130],
    ['nl', 'ho', -178],
    ['wb', 'mo', 130],
    ['nb', 'ch', 352],
    ['nb', 'sk', 398],
    ['wb', 'ho', 452],
  ].forEach(([t, a, v], i) => add('H' + (i + 1), -1779, v, W, t, a, { free: 1, mx: 1 }));
}
export const STANDS = G;
export const HELIPADS = [
  [930, -405],
  [985, -405],
  [1040, -405],
];

// ------------------------------------------------------------------------------------------------ buildings
/** kind = builder in src/layers/airfield.js; w along the front, d depth, h height; d2 = direction of the front. land: stands beside public roads, is left out where a road of the data is in the way. */
const site = (kind, u, v, w, d, h, f, o = {}) => ({ kind, u, v, w, d, h, f, ...o });
export const SITES = [
  site('hangar', -1845, -400, 200, 110, 34, [1, 0], { hex: 0xdfe8ef, bays: 2 }),
  site('hangar', -1845, -155, 120, 104, 29, [1, 0], { hex: 0xe9e4d6, bays: 1 }),
  site('hangar', -1845, 130, 110, 104, 31, [1, 0], { hex: 0xcfe0ea, bays: 1 }),
  site('hangar', -1845, 400, 200, 108, 30, [1, 0], { hex: 0xe6ebe4, bays: 3 }),
  site('workshop', -1845, -12, 104, 60, 14, [1, 0]),
  site('runup', -1262, -480, 96, 84, 13, [-1, 0]),
  site('firestation', -1398, -55, 78, 34, 10, [-1, 0]),
  site('radar', -1150, 40, 26, 26, 31, [0, 1]),
  site('met', -1050, -20, 44, 30, 10, [0, 1]),
  site('training', -1120, -290, 80, 80, 8, [0, 1]),
  site('gse', -1395, 110, 66, 34, 9, [0, -1]),
  site('gse', -1295, 108, 60, 36, 8, [0, -1]),
  site('fuel', -2405, 0, 470, 780, 18, [0, 1]),
  ...[
    [-814.5, 0],
    [-737, 1],
    [-659.5, 2],
    [-582, 3],
    [-504.5, 4],
    [-427, 5],
    [-349.5, 6],
    [-272, 7],
    [-194.5, 8],
    [-117, 9],
    [-39.5, 10],
    [38, 11],
  ].map(([u, i]) => site('satellite', u - 9, 350, 77.5, 36, 17, [0, 1], { i, last: i === 11 })),
  site('shed', 366, 333, 236, 62, 17, [0, -1], { hex: 0xdce6ee, no: 1 }),
  site('shed', 622, 333, 236, 62, 15.5, [0, -1], { hex: 0xe8e2d2, no: 2 }),
  site('shed', 878, 333, 236, 62, 18, [0, -1], { hex: 0xd6e4dc, no: 3 }),
  site('gaterm', 1200, -392, 74, 40, 10, [-1, 0]),
  site('hangar', 1206, -500, 76, 54, 15, [-1, 0], { hex: 0xe6edf2, bays: 1, small: 1 }),
  site('block', 1500, -366, 120, 66, 15, [0, -1], { land: 1, use: 'cater', zh: 0 }),
  site('block', 1650, -368, 70, 40, 27, [0, -1], { land: 1, use: 'office' }),
  site('block', 1785, -368, 130, 72, 14, [0, -1], { land: 1, use: 'mail' }),
  site('block', 1330, -500, 70, 44, 14, [0, 1], { land: 1, use: 'school' }),
  site('block', 1470, -502, 104, 30, 30, [0, 1], { land: 1, use: 'hotel' }),
  site('block', 1640, -500, 110, 50, 13, [0, 1], { land: 1, use: 'school' }),
  site('block', 1830, -500, 130, 54, 12, [0, 1], { land: 1, use: 'depot' }),
  site('garage', 1100, 0, 160, 118, 22, [0, -1], { land: 1 }),
  site('block', 1330, -22, 74, 34, 44, [0, -1], { land: 1, use: 'hotel' }),
  site('block', 1450, -22, 64, 40, 38, [0, -1], { land: 1, use: 'office' }),
  site('block', 1572, -20, 80, 44, 30, [0, -1], { land: 1, use: 'office' }),
  site('expo', 1460, 178, 260, 86, 21, [0, 1], { land: 1 }),
  site('block', 1420, 404, 150, 62, 15, [0, 1], { land: 1, use: 'depot' }),
  site('block', 1610, 404, 150, 62, 17, [0, 1], { land: 1, use: 'mail' }),
  site('block', 1800, 404, 130, 62, 14, [0, 1], { land: 1, use: 'depot' }),
  site('block', 1270, 526, 150, 44, 13, [0, -1], { land: 1, use: 'depot' }),
  site('block', 1480, 526, 170, 44, 14, [0, -1], { land: 1, use: 'depot' }),
  site('block', 1720, 526, 200, 44, 14, [0, -1], { land: 1, use: 'depot' }),
  site('block', 1890, 526, 80, 44, 9, [0, -1], { land: 1, use: 'school' }),
  site('plant', 2508, -69, 118, 92, 34, [-1, 0], { land: 1 }),
  site('sewage', 2580, 395, 250, 220, 6, [-1, 0], { land: 1 }),
  site('solar', 2385, -1085, 590, 550, 3, [0, 1]),
  site('solar', 2385, 1085, 590, 550, 3, [0, 1]),
  site('solar', -2465, 1110, 450, 130, 2.4, [0, 1]),
  site('shed', -2560, -560, 220, 62, 13, [0, 1], { hex: 0xe8e2d2, no: 4 }),
  site('shed', -2318, -560, 150, 62, 13, [0, 1], { hex: 0xd6e4dc, no: 5 }),
  site('gse', -2620, 486, 98, 36, 8, [0, 1]),
  site('workshop', -2470, 490, 104, 44, 10, [0, 1]),
  site('gse', -2320, 486, 126, 36, 8, [0, 1]),
  site('pond', -2470, -738, 430, 150, 1, [0, 1], { s: 0.6 }),
  site('pond', -2480, 742, 400, 160, 1, [0, 1], { s: 2.3 }),
  site('pond', -2480, -1110, 330, 128, 1, [0, 1], { s: 4.1 }),
];
/** Blocks of panel tables of a solar site with service lanes between them: [{ u, v (middle), w, d, tables, rows }]. */
export function solarBlocks(b) {
  const lane = 12,
    n = Math.max(1, Math.round((b.w + lane) / 126)),
    m = Math.max(1, Math.round((b.d + lane) / 84)),
    w = (b.w - (n - 1) * lane) / n,
    d = (b.d - (m - 1) * lane) / m,
    o = [];
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++)
      o.push({
        u: b.u - b.w / 2 + w / 2 + i * (w + lane),
        v: b.v - b.d / 2 + d / 2 + j * (d + lane),
        w,
        d,
        tables: Math.floor(w / 27),
        rows: Math.floor(d / 8.4),
        i,
        j,
      });
  return o;
}
/** Water line of a pond around the middle of its site, counter-clockwise seen from above: [x, z] in its own frame. */
export function pondLine(b, n) {
  const o = [],
    s = b.s || 0;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * 2 * Math.PI,
      r = (1 + 0.1 * Math.sin(2 * t + s) + 0.075 * Math.sin(3 * t + 2 * s) + 0.035 * Math.sin(5 * t - s)) / 1.21;
    o.push([Math.cos(t) * r * (b.w / 2 - 10), -Math.sin(t) * r * (b.d / 2 - 10)]);
  }
  return o;
}
/** Landside roads that the streets stage adds to the main ones (air, airfront of gen/lib/arterial-plan.mjs): [class, points u, v]. */
export const LANDSIDE = [
  [
    'COLLECTOR',
    [
      [1400, -90],
      [1400, -440],
      [1900, -440],
      [1900, -90],
    ],
  ],
  [
    'SERVICE',
    [
      [1240, -90],
      [1240, 300],
    ],
  ],
  [
    'SERVICE',
    [
      [1300, 250],
      [1300, 470],
      [1900, 470],
      [2070, 380],
      [2070, 230],
    ],
  ],
  [
    'SERVICE',
    [
      [-200, -11],
      [-780, -11],
      [-780, 118],
      [340, 118],
      [340, 92],
    ],
  ],
  [
    'SERVICE',
    [
      [2410, -240],
      [2410, 60],
      [2190, 120],
    ],
  ],
];
/** Land that belongs to others: main roads, expressway and railway as planned (half width). Checked, not drawn. */
export const FOREIGN = [
  {
    id: 'avenue',
    half: 14,
    edge: 14.9,
    y: 0.15,
    pts: [
      [2785, -271],
      [2295, -162],
      [944, -109],
    ],
  },
  {
    id: 'front',
    half: 4,
    edge: 4.2,
    y: 0.12,
    pts: [
      [944, -109],
      [929, -104],
      [719, -27],
      [625, 7],
      [485, 4],
      [245, -2],
      [5, -9],
      [-214, -18],
      [-233, -11],
    ],
  },
  {
    id: 'south',
    half: 4,
    edge: 4.2,
    y: 0.12,
    pts: [
      [-233, -11],
      [-242, 7],
      [-216, 61],
      [-47, 79],
      [205, 90],
      [457, 102],
      [640, 111],
      [705, 132],
      [944, 212],
      [1182, 293],
      [1342, 346],
      [1381, 352],
      [1424, 347],
      [1675, 317],
      [1925, 288],
      [2155, 261],
      [2175, 258],
      [2189, 244],
      [2240, 51],
      [2291, -145],
      [2295, -162],
    ],
  },
  {
    id: 'mono',
    half: 8,
    pts: [
      [2661, -314],
      [1612, -285],
      [737, -262],
      [602, -259],
    ],
  },
  {
    id: 'A1',
    half: 12,
    pts: [
      [2900, -12],
      [2735, 81],
      [2569, 159],
      [2007, 189],
      [1827, 144],
      [1787, 40],
      [1787, -93],
    ],
  },
];

/** Distance of a point from a polyline. */
export function lineDist(p, x, y) {
  let m = 1e9;
  for (let i = 0; i + 1 < p.length; i++) {
    const [ax, ay] = p[i],
      dx = p[i + 1][0] - ax,
      dy = p[i + 1][1] - ay,
      t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    m = Math.min(m, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return m;
}
/** Landside roads as this module paves them (the pattern stage does not visit the island): LANDSIDE outside the corridors of the main roads, and the way from every yard gate to the next road.
 *  roads: [{ pts, h: half width }], ramps: [{ poly: [a, b, c, d], y: height of the far side c, d above the grass }] down to the main roads. */
export const LAND = (() => {
  const roads = [],
    ramps = [],
    G0 = FOREIGN.filter((f) => f.edge),
    RL = 7,
    near = (x, y) => {
      let b = null,
        m = 1e9;
      for (const f of G0) {
        const d = lineDist(f.pts, x, y) - f.edge;
        if (d < m) {
          m = d;
          b = f;
        }
      }
      return [m, b];
    };
  const ramp = (p, d, h) => {
    const [m, f] = near(p[0], p[1]);
    if (m > RL + 1.5) return;
    const side = (s) => {
        const x = p[0] - d[1] * s,
          y = p[1] + d[0] * s;
        let k = 0;
        while (k < 26 && lineDist(f.pts, x + d[0] * k, y + d[1] * k) > f.edge) k += 0.1;
        return [
          [x, y],
          [x + d[0] * k, y + d[1] * k],
        ];
      },
      a = side(-h),
      b = side(h);
    ramps.push({ poly: [a[0], b[0], b[1], a[1]], y: f.y });
  };
  for (const [c, pts] of LANDSIDE) {
    const h = c === 'COLLECTOR' ? 5 : 3.75;
    let cur = [];
    const end = () => {
      if (cur.length > 1) {
        let L = 0;
        for (let i = 1; i < cur.length; i++) L += Math.hypot(cur[i][0] - cur[i - 1][0], cur[i][1] - cur[i - 1][1]);
        if (L > 35) {
          roads.push({ pts: cur, h });
          const n = cur.length - 1,
            a = dir(cur[1], cur[0]),
            b = dir(cur[n - 1], cur[n]);
          ramp(cur[0], a, h);
          ramp(cur[n], b, h);
        }
      }
      cur = [];
    };
    for (let i = 0; i + 1 < pts.length; i++) {
      const [dx, dy, l] = dir(pts[i], pts[i + 1]),
        n = Math.ceil(l / 0.5);
      let was = cur.length > 0;
      for (let k = 0; k <= n; k++) {
        const q = [pts[i][0] + (dx * l * k) / n, pts[i][1] + (dy * l * k) / n],
          ok = near(q[0], q[1])[0] > RL;
        if (ok && !was) {
          end();
          cur = [q];
        }
        if (!ok && was) {
          if (cur.length) cur.push(q);
          end();
        }
        if (ok && was && k === n) cur.push(q);
        was = ok;
      }
    }
    end();
  }
  for (const a of [...AREAS, { id: 'terminal', gates: [-500, 40, 500].map((x) => [PAD.u + x, PAD.v1, 0, 1]) }])
    for (const [u, v, du, dv] of a.gates || []) {
      const p = [u - du * 0.4, v - dv * 0.4];
      let k = 0,
        hit = 0;
      for (; k < 130 && !hit; k += 0.25) {
        const x = u + du * k,
          y = v + dv * k;
        if (roads.some((q) => !q.gate && lineDist(q.pts, x, y) < 0.3)) hit = 1;
        else if (near(x, y)[0] < RL) hit = 2;
      }
      if (!hit || k < 0.6) {
        if (hit === 2) ramp([u, v], [du, dv], 5);
        continue;
      }
      const e = [u + du * k, v + dv * k];
      roads.push({ pts: [p, e], h: 5, gate: a.id });
      if (hit === 2) ramp(e, [du, dv], 5);
    }
  return { roads, ramps };
})();

// ------------------------------------------------------------------------------------------------ surfaces
export function ribbon(p, h) {
  const l = [],
    r = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[Math.max(0, i - 1)],
      b = p[i],
      c = p[Math.min(p.length - 1, i + 1)],
      d = i ? dir(a, b) : dir(b, c),
      e = i < p.length - 1 ? dir(b, c) : d,
      nx = -d[1] - e[1],
      ny = d[0] + e[0],
      k = (2 * h) / Math.max(0.5, nx * nx + ny * ny);
    l.push([b[0] - nx * k, b[1] - ny * k]);
    r.push([b[0] + nx * k, b[1] + ny * k]);
  }
  return [...l, ...r.reverse()];
}
const ccw = (p) => (signedArea(p) < 0 ? p.slice().reverse() : p);
/** Taxilanes are paved from the taxiway to the apron, the rest lies on it. */
const paved = () => [...TAXI, ...EXITS, ...CURVES].map((t) => t.pts);
/** Partition of everything paved: list = [{ kind: 'runway' | 'taxi' | 'apron' | 'yard' | 'gravel' | 'road' | 'shoulder', id?, poly, holes }], one plane, no overlaps;
 *  rim = outlines of all of it together with src labels, -1 = border of the clip polygon. clip (u, v): only the part inside this convex polygon. */
export function surfaces(clip = null) {
  // region() loses a loop now and then where many lines meet: the pieces must add up to the outline, else once more with another jitter
  const net = (l) =>
      l.reduce(
        (s, r) => s + Math.abs(signedArea(r.poly)) - r.holes.reduce((t, h) => t + Math.abs(signedArea(h)), 0),
        0,
      ),
    p = rect(q.u0, q.v0, q.u1, q.v1),
    pad = clip
      ? net(
          region(
            [
              { pts: ccw(p), set: 0 },
              { pts: ccw(clip), set: 1 },
            ],
            (w) => w[0] > 0 && w[1] > 0,
            { minArea: 0.05 },
          ),
        )
      : PAD.w * PAD.d;
  let best = null,
    err = 1e18;
  for (const jitter of [1e-5, 1.7e-5, 2.9e-5, 0.6e-5, 4.3e-5]) {
    const S = partition(clip, jitter),
      e = Math.abs(net(S.list) + pad - net(S.rim));
    if (e < err) {
      err = e;
      best = S;
    }
    if (e < (clip ? 1 : 30)) break;
  }
  return best;
}
function partition(clip, jitter) {
  const O = { minArea: 0.05, tidy: 0.002, jitter },
    b = clip ? bbox(clip) : null,
    near = (p) => {
      if (!b) return true;
      const k = bbox(p);
      return k.x0 < b.x1 && k.x1 > b.x0 && k.z0 < b.z1 && k.z1 > b.z0;
    },
    set = (n, L2) => L2.filter(near).map((p) => ({ pts: ccw(p), set: n }));
  const rw = RUNWAYS.map((r) => rect(r.u0, r.v - r.w / 2, r.u1, r.v + r.w / 2)),
    ar = AREAS.map((a) => a.poly),
    pad = [rect(q.u0, q.v0, q.u1, q.v1)],
    P = paved(),
    tin = P.map((p) => ribbon(p, TW)),
    out = P.map((p) => ribbon(p, TS));
  const sh = RUNWAYS.map((r) => rect(r.u0 - BLAST, r.v - r.w / 2 - 7.5, r.u1 + BLAST, r.v + r.w / 2 + 7.5)),
    rd = [...SERVICE.map((s) => ribbon(s.pts, 3.6)), ...LAND.roads.map((s) => ribbon(s.pts, s.h))],
    list = [],
    cl = clip ? [{ pts: ccw(clip), set: 2, src: () => -1 }] : [],
    inC = (w) => !clip || w[2] > 0;
  const cut = (kind, id, p) => {
    if (!near(p)) return;
    for (const r of clip
      ? region([...set(0, [p]), ...cl], (w) => w[0] > 0 && w[2] > 0, O)
      : [{ poly: ccw(p), holes: [] }])
      list.push({ kind, id, poly: r.poly, holes: r.holes });
  };
  RUNWAYS.forEach((r, i) => cut('runway', r.id, rw[i]));
  for (const a of AREAS) cut(a.kind, a.id, a.poly);
  const solid = [...set(1, rw), ...set(1, ar), ...set(1, pad)];
  for (const [k, a, e] of [
    ['taxi', tin, []],
    ['road', rd, tin],
    ['shoulder', [...sh, ...out], [...tin, ...rd]],
  ]) {
    const A = set(0, a);
    if (A.length)
      for (const r of region([...A, ...solid, ...set(1, e), ...cl], (w) => w[0] > 0 && !(w[1] > 0) && inC(w), O))
        list.push({ kind: k, poly: r.poly, holes: r.holes });
  }
  const all = set(0, [...rw, ...ar, ...pad, ...tin, ...out, ...sh, ...rd]);
  return { list, rim: all.length ? region([...all, ...cl], (w) => w[0] > 0 && inC(w), O) : [] };
}
/** For the picture of the whole city (gen/lib/groundmap.mjs reads build/ground_marks.json): in painting order, world coordinates. */
export function groundMarks() {
  const o = [],
    w = (p) => p.map((a) => wv(a[0], a[1]).map((k) => +k.toFixed(1))),
    put = (p, kind, color) => o.push({ poly: w(p), kind, color });
  for (const p of paved()) put(ribbon(p, TS), 'taxiway', 0x9aa1a8);
  for (const r of RUNWAYS) put(rect(r.u0 - BLAST, r.v - 38, r.u1 + BLAST, r.v + 38), 'runway', 0x9aa1a8);
  for (const s of SERVICE) put(ribbon(s.pts, 4.5), 'taxiway', 0xa9adb3);
  for (const s of LAND.roads) put(ribbon(s.pts, s.h + 1), 'taxiway', 0xa9adb3);
  for (const p of paved()) put(ribbon(p, TW), 'taxiway', 0xb0b5ba);
  put(rect(q.u0, q.v0, q.u1, q.v1), 'apron', 0xc9d0d6);
  for (const a of AREAS)
    put(
      a.poly,
      a.id.startsWith('solar') ? 'solar' : 'apron',
      a.id.startsWith('solar') ? 0xc3caa6 : a.kind === 'apron' ? 0xc9d0d6 : 0xb4b9bf,
    );
  for (const r of RUNWAYS) put(rect(r.u0, r.v - 30, r.u1, r.v + 30), 'runway', 0x868e9b);
  for (const b of SITES)
    if (b.kind === 'solar')
      for (const q of solarBlocks(b))
        put(
          rect(q.u - q.w / 2, q.v - q.d / 2, q.u + q.w / 2, q.v + q.d / 2),
          'solar',
          [0x7f9cc4, 0x8ba6c9, 0x7693bd][(q.i * 2 + q.j) % 3],
        );
    else if (b.kind === 'pond')
      put(
        pondLine(b, 28).map(([x, z]) => [b.u + x, b.v + z]),
        'pond',
        0x58aee6,
      );
  for (const b of SITES)
    if (['hangar', 'gse', 'workshop', 'shed', 'satellite', 'block', 'garage', 'expo'].includes(b.kind))
      put(siteBox(b), 'plaza', 0xe4e9ee);
  return o;
}
export const siteBox = (b, m = 0) => {
  const s = [b.f[1], -b.f[0]],
    w = b.w / 2 + m,
    d = b.d / 2 + m;
  return [
    [-w, -d],
    [w, -d],
    [w, d],
    [-w, d],
  ].map(([x, z]) => [b.u + s[0] * x + b.f[0] * z, b.v + s[1] * x + b.f[1] * z]);
};
/** Outline, wing and tail of an aircraft at (u, v) = nose tip: two rectangles. */
export function footprint(type, u, v, d, m = 0) {
  const t = TYPES[type],
    P = (a, b) => [u - d[0] * a - d[1] * b, v - d[1] * a + d[0] * b],
    w = t.span / 2 + m,
    f = 3.2 + m,
    c = t.nose;
  return [
    [P(-m, -f), P(-m, f), P(t.len + m, f), P(t.len + m, -f)],
    [P(c - 6 - m, -3 - m), P(c - 6 - m, 3 + m), P(c + 12 + m, w), P(c + 12 + m, -w)],
  ];
}
export const onIsland = (u, v) => inPoly(ISLAND, u, v);
/** Holding positions: across the taxiway, 107.5 m from the axis of the runway. [{ u, v, a: direction to the runway, rw }] */
export const HOLDS = TAXI.filter(
  (t) => t.pts[0][0] === t.pts[1][0] && !['K', 'L', 'Q'].includes(t.id) && t.kind === 'taxi',
).flatMap((t) =>
  RUNWAYS.flatMap((r) => {
    const u = t.pts[0][0],
      v0 = Math.min(t.pts[0][1], t.pts[1][1]),
      v1 = Math.max(t.pts[0][1], t.pts[1][1]);
    return [-1, 1]
      .filter((s) => r.v + s * HOLD > v0 && r.v + s * HOLD < v1 && r.v + s * 20 > v0 - 21 && r.v + s * 20 < v1 + 21)
      .map((s) => ({ u, v: r.v + s * HOLD, a: [0, -s], rw: r, id: t.id }));
  }),
);
export { ROADS };
