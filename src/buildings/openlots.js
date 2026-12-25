// OPEN LOTS: everything between the houses that is not a house. Car parks (coin, gated, monthly, lock-ups, stackers, multi-storey, automatic tower), empty lots, small parks,
// playgrounds, courts, gardens, allotments, filling stations, sports grounds, golf range, small utilities (substation, exchange, pumping station, fire tank), storage, nursery, graves, plazas.
//
// Every archetype is made with A({ plan, draw, sil }): plan(b, rng) decides colours and variants (the only place that draws from the caller's rng), draw(b, mb, lod, s) builds, sil(b, s) lists the boxes of the far version.
// Parts use private random streams R(b, k), so all lods agree. Things on the ground claim their rectangle in a Plot first: nothing stands in anything else.
// Heights: 0 = lot, marking height MK for paint, up(lod) for larger coloured fields. lod 2 shows the ground of the lot as a low slab (top at G2) because the colour of these lots is all there is to see from afar.
import { lotLife } from './houses_walls.js';
import { blindLife } from './cbd_blindwalls.js';
import { fitFar } from './farfit.js';
import { M, FAR } from '../../core/matids.js';
import { LAYER, BFLAG } from '../../core/constants.js';
import { Rng, hashN } from '../../core/rng.js';
import { mixHex, shrub } from '../../core/plantkit.js';
import { print, panel, digits, letters } from '../props/signs3d.js';
import { cell, wordIndex, canWrite } from '../../core/roadsignatlas.js';
import {
  at,
  onSide,
  onWall,
  strip,
  sheet,
  disc,
  outline,
  vary,
  wallColors,
  yards,
  fence,
  fenceLot,
  gate,
  bikeShed,
  gardenShed,
  plantBed,
  yardTree,
  prop,
  CARS,
  windowGeo,
  door,
  rollerDoor,
  awning,
  shopFront,
  railing,
  ladder,
  acUnit,
  lampWall,
  pipeRun,
  vent,
  parapet,
  gableRoof,
  roofClutter,
  antenna,
  stairHouse,
  fasciaSign,
  standSign,
  nobori,
} from '../../core/buildkit.js';

export const family = 'openlots';
const TAU = Math.PI * 2,
  H90 = Math.PI / 2,
  MK = LAYER.MARKING,
  G2 = 0.3,
  WHITE = 0xf8f8f4,
  STEEL = 0x8b99a8,
  PALE = 0xdde2e5,
  YEL = 0xf2c33c,
  DARK = 0x55657e,
  WOOD = 0xb98a5e,
  GRASS = 0x9dcf76,
  RED = 0xd9583f;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  up = (lod) => [0.03, 0.12, G2 + 0.3][lod],
  R = (b, k) => new Rng(hashN(b.seed, k, 77));
/** Zones by character, for the weights. */
const Z = (o) =>
  Object.fromEntries(
    Object.entries(o).flatMap(([k, v]) =>
      (
        ({
          core: ['CBD', 'COMMERCIAL', 'VERTICAL'],
          mix: ['MIXED', 'WATERFRONT'],
          home: ['RES_LOW', 'RES_MID', 'SUBURB'],
          tower: ['RES_HIGH', 'DANCHI'],
          old: ['OLDTOWN', 'POOR', 'HERITAGE'],
          hill: ['HILLSIDE'],
          work: ['INDUSTRIAL', 'PORT'],
          pub: ['CIVIC', 'TECH', 'RESORT'],
          land: ['FARM'],
        })[k] || [k]
      ).map((z) => [z, v]),
    ),
  );
const EVERY = { core: 1, mix: 1, home: 1, tower: 1, old: 1, hill: 1, work: 1, pub: 1, land: 0.6 };
/** Rubble never lies quite level: its top would share the plane of floors and walls beside it. */
const tilt = (a) => a + (a < 0 ? -0.07 : 0.07);
/** Makes an archetype record. */
let crowns = 0,
  autos = 0; // trees and cars drawn on lod 2 of the lot in work
const PAINT = [0xf4f2ea, 0x5f8fd0, 0xd9dee2, 0xe0644a, 0x6f7a8c, 0xf2ede0, 0xf0b84a, 0x7fb8a0];
const A = (o) => ({
  int: [0, 1],
  floors: [1, 1],
  floorH: 3,
  ...o,
  zones: Z(o.zones),
  build(b, mb, lod, rng) {
    crowns = autos = 0;
    mb.setSeed(b.seed);
    o.draw(b, mb, lod, o.plan(b, rng));
  },
  far(b, rng) {
    const s = o.plan(b, rng),
      L = (o.sil?.(b, s) || []).filter((q) => q[2] > 0 && q[3] > 0 && q[5] > q[4]).slice(0, 2);
    return {
      color: s.wall ?? s.g,
      roof: L.length ? (s.roof ?? s.wall ?? s.g) : s.g,
      fac: s.fac ?? FAR.PLAIN,
      boxes: [[0, 0, b.w - 0.6, b.d - 0.6, 0, G2 + 0.05], ...L],
    };
  },
});

// ================================================================================================ ground, places
/** Lot base. o: kind | hex + mat, yards, gate [x0, x1] in lot x, car (the gate is a ramp on lots above the street). Returns { depth } of steps or ramp behind the front edge. On lod 2 a low slab with the larger areas. */
function base(b, mb, lod, o = {}) {
  if (lod > 1) {
    const X = b.w / 2 - 0.3,
      D = b.d / 2 - 0.3,
      L = (o.yards || [])
        .map((a) => [a, (a.x1 - a.x0) * (a.z1 - a.z0)])
        .filter((q) => q[1] > Math.max(12, b.w * b.d * 0.05))
        .sort((p, q) => q[1] - p[1])
        .slice(0, 4)
        .map((q) => q[0]);
    mb.use(0xc2c8cc, M.CONCRETE).box(-X, -b.drop, -D, X, G2, D, 'xXzZ');
    yards(
      mb,
      -X,
      -D,
      X,
      D,
      G2,
      (o.yards || []).filter((a) => L.includes(a)),
      { kind: o.kind, hex: o.hex, mat: o.mat },
    );
    return { depth: 0 };
  }
  const g = o.gate,
    L = lotLife(b, mb, lod, {
      ...o,
      rim: o.rim ?? false,
      front: g
        ? {
            kind: o.sunk ? 'sunk' : o.car ? 'ramp' : 'auto',
            depth: o.sunk,
            x0: g[0],
            x1: g[1],
            maxDepth: o.maxDepth ?? (o.car ? 9 : 3),
          }
        : false,
    }),
    F = Math.min(0, b.front || 0);
  // the ramp goes on under the house front (o.face): a basement gate with a shutter closes the opening below it
  if (g && o.face !== undefined && F < -0.4 && L.depth > b.d / 2 - o.face + 0.05) {
    let f = o.face;
    const yAt = (z) => F * (1 - (b.d / 2 - z) / L.depth),
      st = L.stairs?.find((q) => q.kind === 'steps');
    // too high for a ramp: steps run through below the gate. It moves a little inwards until none of its faces lies in the plane of a riser or tread
    if (st) {
      const off = (v, s) => Math.abs(v / s - Math.round(v / s)) * s;
      let best = -1;
      for (let k = 0; k < 24 && best < 0.015; k++) {
        const c = o.face - k * 0.014,
          m = Math.min(
            off(yAt(c) + 0.05 - F, st.r),
            ...[-0.14, -0.045, -0.03, -0.02, 0.01, 0.2].map((e) => off(b.d / 2 - c - e, st.t)),
          );
        if (m > best) {
          best = m;
          f = c;
        }
      }
    }
    const y = yAt(f),
      h = -y - 0.3;
    mb.use(0x7f8b99, M.CONCRETE)
      .box(g[0], y - 0.3, f - 0.14, g[1], 0, f - 0.14, 'Z')
      .box(g[0], -0.24, f - 0.14, g[1], 0, f - 0.03, 'yZ');
    if (h > 1.7) rollerDoor(mb, g[0] + 0.25, g[1] - 0.25, y - 0.05, f - 0.12, Math.min(h, 3), { hex: 0xc3ccd2 }, lod);
  }
  return L;
}
/** Claimed rectangles of a lot, m = free margin along the border. */
class Plot {
  constructor(b, m = 0.45) {
    this.x0 = -b.w / 2 + m;
    this.x1 = b.w / 2 - m;
    this.z0 = -b.d / 2 + m;
    this.z1 = b.d / 2 - m;
    this.q = [];
  }
  hit(x, z, w, d) {
    return this.q.some(
      (r) => x - w / 2 < r[2] - 1e-3 && x + w / 2 > r[0] + 1e-3 && z - d / 2 < r[3] - 1e-3 && z + d / 2 > r[1] + 1e-3,
    );
  }
  /** Reserves the rectangle without asking. */
  hold(x0, z0, x1, z1) {
    this.q.push([x0, z0, x1, z1]);
    return this;
  }
  take(x, z, w, d, gap = 0) {
    const e = 1e-3;
    if (
      x - w / 2 < this.x0 - e ||
      x + w / 2 > this.x1 + e ||
      z - d / 2 < this.z0 - e ||
      z + d / 2 > this.z1 + e ||
      this.hit(x, z, w + 2 * gap, d + 2 * gap)
    )
      return false;
    this.q.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2]);
    return true;
  }
  /** Looks for a free place w x d (turned by 90 degrees too when turn is set). edge: prefers the border. Returns { x, z, yaw } or null. */
  find(
    r,
    w,
    d,
    { turn = false, edge = false, gap = 0.3, tries = 26, x0 = this.x0, x1 = this.x1, z0 = this.z0, z1 = this.z1 } = {},
  ) {
    for (let i = 0; i < tries; i++) {
      const t = turn && r.chance(0.5),
        a = t ? d : w,
        c = t ? w : d;
      if (x1 - x0 < a || z1 - z0 < c) {
        r.next();
        continue;
      }
      let x = r.f(x0 + a / 2, x1 - a / 2),
        z = r.f(z0 + c / 2, z1 - c / 2);
      if (edge) {
        const k = r.i(0, 2);
        if (k === 0) z = z0 + c / 2;
        else x = k === 1 ? x0 + a / 2 : x1 - a / 2;
      }
      if (this.take(x, z, a, c, gap)) return { x, z, yaw: t ? (x < 0 ? H90 : -H90) : 0 };
    }
    return null;
  }
}
/** Paint: union of rectangles [x0,z0,x1,z1] in one plane, no overlaps. */
function paint(mb, L, hex = WHITE, y = MK) {
  if (!L.length) return;
  const f = (i, m) => m(...L.map((q) => q[i]));
  yards(
    mb,
    f(0, Math.min),
    f(1, Math.min),
    f(2, Math.max),
    f(3, Math.max),
    y,
    L.map(([x0, z0, x1, z1]) => ({ x0, z0, x1, z1, hex, mat: M.PLAIN })),
    false,
  );
}
/** Lines of a rectangle, w wide, as rectangles for paint(). */
const frame = (x0, z0, x1, z1, w = 0.05) => [
  [x0, z0, x1, z0 + w],
  [x0, z1 - w, x1, z1],
  [x0, z0, x0 + w, z1],
  [x1 - w, z0, x1, z1],
];
/** Flat ring or ring part, angles from +x towards -z. */
function arc(mb, x, z, r, w, y = MK, a0 = 0, a1 = TAU, seg = 20) {
  for (let i = 0; i < seg; i++) {
    const a = a0 + ((a1 - a0) * i) / seg,
      c = a0 + ((a1 - a0) * (i + 1)) / seg,
      P = (t, q) => [x + Math.cos(t) * q, y, z - Math.sin(t) * q];
    mb.quad(P(a, r), P(c, r), P(c, r - w), P(a, r - w));
  }
}
/** The same ring looking down. */
function arcDown(mb, x, z, r, w, y, seg = 20) {
  for (let i = 0; i < seg; i++) {
    const a = (TAU * i) / seg,
      c = (TAU * (i + 1)) / seg,
      P = (t, q) => [x + Math.cos(t) * q, y, z - Math.sin(t) * q];
    mb.quad(P(a, r - w), P(c, r - w), P(c, r), P(a, r));
  }
}
/** Flat polygon given as a function of the angle or a list, looking up. */
const field = (mb, pts, y) => mb.poly(pts, y);
const round = (x, z, rx, rz = rx, n = 16) =>
  Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * TAU) * rx, z - Math.sin((i / n) * TAU) * rz]);
/** Figures painted on the ground from strokes, height s, readable from +z. */
const SEG = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
function figure(mb, n, x, z, s) {
  const t = s * 0.16,
    w = s * 0.5,
    S = String(n);
  [...S].forEach((c, i) => {
    const X = x + (i - (S.length - 1) / 2) * (w + t * 1.6),
      q = (a, u, v, p, e) => SEG[+c].includes(a) && mb.box(X + u, MK, z + v, X + p, MK, z + e, 'Y'),
      h = w / 2,
      k = s / 2;
    q('a', -h + t, -k, h - t, -k + t);
    q('g', -h + t, -t / 2, h - t, t / 2);
    q('d', -h + t, k - t, h - t, k);
    q('f', -h, -k, -h + t, -0.01);
    q('b', h - t, -k, h, -0.01);
    q('e', -h, 0.01, -h + t, k);
    q('c', h - t, 0.01, h, k);
  });
}
/** Round bar through points. */
const pipe = (mb, pts, r = 0.03, n = 4) => mb.tube(pts, r, n);
/** Tree of the prop library, made small enough for its distance to the borders, on lod 0 and 1, a small green (pink) body on lod 2. h = natural height of the prop times s. */
const TREE = {
  tree_zelkova: [12, 5],
  tree_ginkgo: [13.5, 2.9],
  tree_sakura: [7, 4.4],
  tree_camphor: [13, 6],
  tree_round_s: [5, 1.7],
  tree_pine: [9, 3],
  tree_cedar: [16, 2.6],
  tree_palm: [9.5, 2.6],
};
function tree(b, mb, lod, id, x, z, s = 1, yaw = 0) {
  const room = Math.min(b.w / 2 - Math.abs(x), z + b.d / 2) + 0.5;
  s = Math.min(s, room / TREE[id][1]);
  if (s < 0.42) {
    id = 'tree_round_s';
    s = clamp(room / 1.8, 0.5, 1);
  }
  if (lod < 2) return prop(mb, id, x, 0, z, yaw, s);
  if (++crowns > 3) return;
  const [h, r] = TREE[id];
  mb.use(
    id === 'tree_sakura' ? 0xf4b9cc : id === 'tree_pine' || id === 'tree_cedar' ? 0x4f9670 : 0x78ba62,
    M.LEAVES,
  ).cyl(x, G2 + h * s * 0.25, z, r * s * 0.7, h * s * 0.65, 4, { r1: r * s * 0.42 });
}
/** Grass tufts and herbs on bare ground inside a rectangle. */
function weeds(mb, r, x0, z0, x1, z1, n, { tall = 0.4, hex = [0x7fbf63, 0x9cc86a, 0xb7c878, 0x6fae5c] } = {}) {
  const at0 = [];
  for (let i = 0; i < n; i++) {
    let x = r.f(x0, x1),
      z = r.f(z0, z1);
    for (let k = 0; k < 5 && at0.some((q) => Math.abs(q[0] - x) + Math.abs(q[1] - z) < 0.2); k++) {
      x = r.f(x0, x1);
      z = r.f(z0, z1);
    }
    at0.push([x, z]);
    /* tufts never grow through each other */ const h = r.f(0.12, tall),
      a = r.f(0, 6),
      k = r.chance(0.12);
    mb.use(r.pick(hex), M.LEAVES);
    for (let j = 0; j < 5; j++) {
      const t = a + j * 1.257,
        c = Math.cos(t),
        s = Math.sin(t),
        l = h * (0.1 + 0.16 * (j % 3)),
        e = h * (1 - 0.13 * ((j * 2) % 5)),
        w = 0.03 + h * 0.07,
        P = [x + c * 0.03 - s * w, 0, z + s * 0.03 + c * w],
        Q = [x + c * 0.03 + s * w, 0, z + s * 0.03 - c * w],
        O = [x + c * (0.05 + l), e, z + s * (0.05 + l)];
      mb.tri(P, Q, O);
      mb.tri(Q, P, O);
    }
    if (k) mb.use(r.pick([0xf6e06a, WHITE, 0xf2a9c0, 0xb58be0]), M.PLAIN).cbox(x, h, z, 0.1, 0.07, 0.1);
  }
}
/** Fence along the street side only, ends clear of the side fences (whose inset is e). gates in lot x. */
function front(b, mb, lod, o, gates = [], e = 0.2) {
  const X = b.w / 2 - e - (o.kind === 'hedge' ? 0.4 : 0.26),
    z = b.d / 2 - (o.kind === 'hedge' ? 0.42 : 0.25);
  return fence(
    mb,
    [
      [-X, z],
      [X, z],
    ],
    0,
    { piers: false, ...o, gates: gates.map(([p, q]) => [p + X, q + X]) },
    lod,
  );
}
/** Person of the library, near only. */
const PEOPLE = [
  'person_casual_f',
  'person_polo',
  'person_youth',
  'person_housewife',
  'person_oldman',
  'person_oldlady',
  'person_summergirl',
  'person_officeman',
];
const person = (mb, lod, r, x, z, yaw = r.f(0, 6), ids = PEOPLE) => {
  const id = r.pick(ids);
  if (!lod) prop(mb, id, x, 0, z, yaw, 1, r.i(1, 999));
};

// ================================================================================================ parking
const KEI = [
    ['car_kei', 'car_compact', 'truck_kei', 'car_wagon', 'car_minivan', 'van_delivery', 'car_retro'],
    [5, 3, 2.2, 2, 2, 1.4, 0.4],
  ],
  MIXC = [
    [...CARS[0], 'car_minivan', 'taxi'],
    [...CARS[1], 3, 0.3],
  ];
/**
 * Divides a length L into rows of bays (l deep) and lanes: { rows: [{ p, dir }], lanes: [[a, b]], green: [[a, b]] }. A row has its back at p and opens towards dir. Null when nothing fits.
 */
function strips(L, l = 5, lane = 5.2) {
  let q = null;
  for (let a = 1; a < 14; a++)
    for (const k of [2 * a, 2 * a - 1]) if (k * l + a * lane <= L + 1e-6 && (!q || k > q.k)) q = { a, k };
  if (!q) return null;
  const { a, k } = q,
    lw = Math.min((L - k * l) / a, 7),
    g = (L - k * l - a * lw) / a,
    o = { rows: [], lanes: [], green: [] };
  let p = 0;
  for (let i = 0; i < a; i++) {
    o.rows.push({ p, dir: 1 });
    o.lanes.push([p + l, p + l + lw]);
    p += l + lw;
    if (2 * i + 1 < k) {
      p += l;
      o.rows.push({ p, dir: -1 });
    }
    if (g > 0.5) o.green.push([p, p + g]);
    p += g;
  }
  return o;
}
/** Bays of a car park lot: { rows: [{ x, z, yaw, n, w, l, along }], gate: [x0, x1], spot: [x, z] for machine and sign, green: [{ x0, z0, x1, z1 }] }. Rows run along their own +x and open towards +z after the turn by yaw. */
function layout(b, r, { prefer } = {}) {
  const m = 0.5,
    X = b.w / 2 - m,
    Zb = -b.d / 2 + m,
    Zf = b.d / 2,
    W = 2 * X,
    D = Zf - Zb,
    high = (b.front || 0) < -0.3,
    o = { rows: [], green: [] },
    c1 = r.next(),
    c2 = r.chance(0.5),
    sg = c2 ? 1 : -1;
  const side = (s, x, za, zb, w, l, along) => {
    const n = Math.floor((zb - za) / w + 1e-6);
    if (n > 0)
      o.rows.push(
        s < 0
          ? { x, z: zb, yaw: H90, n, w: (zb - za) / n > w * 1.12 ? w : (zb - za) / n, l, along }
          : { x, z: zb - n * w, yaw: -H90, n, w, l, along },
      );
  };
  const cols = strips(W),
    rows = W >= 12.5 ? strips(D - 0.6) : null;
  let kind =
    prefer || (W < 16 && D < 13.5 && c1 < 0.55) || D < 10.7
      ? 'street'
      : rows && cols
        ? c1 < 0.55
          ? 'rows'
          : 'cols'
        : cols
          ? 'cols'
          : rows
            ? 'rows'
            : 'along';
  if (kind === 'along' && D < 13.5) kind = 'street';
  if (kind === 'street') {
    const n = Math.max(1, Math.floor((W - 1.3) / 2.5)),
      w = Math.min(2.75, (W - 1.3) / n),
      z = high ? Zb + 0.2 : Math.max(Zb, Zf - 5.4 - c1 * Math.min(1.2, D - 5.6));
    o.rows.push({ x: sg > 0 ? -X : X - n * w, z, yaw: 0, n, w, l: 5 });
    o.gate = [-X, X];
    o.spot = [sg * (X - 0.55), high ? z + 1.9 : Zf - 1.2];
    o.back = z;
  } else if (kind === 'along') {
    const w2 = W >= 8.3,
      rear = D > 14.4,
      za = rear ? Zb + 5.7 : Zb,
      zb = Zf - 1.9,
      nr = Math.floor(W / 2.5);
    if (rear) o.rows.push({ x: -X, z: Zb, yaw: 0, n: nr, w: W / nr, l: 5 });
    side(-sg, -sg * X, za, zb, 5.8, 2.25, true);
    if (w2) side(sg, sg * X, za, zb - 0.6, 5.8, 2.25, true);
    const a = -sg * X + sg * 2.3,
      e = sg * X - (w2 ? sg * 2.3 : 0);
    o.gate = [Math.min(a, e), Math.max(a, e)];
    o.spot = [-sg * (X - 0.6), Zf - 1];
    if (o.gate[1] - o.gate[0] > 5) o.gate = [sg > 0 ? o.gate[0] : o.gate[1] - 5, sg > 0 ? o.gate[0] + 5 : o.gate[1]];
  } else if (kind === 'cols') {
    const many = cols.lanes.length > 1,
      za = Zb,
      zb = Zf - (many ? 7 : 2);
    for (const q of cols.rows) side(q.dir > 0 ? -1 : 1, -X + q.p, za, zb, 2.5, 5);
    for (const [a, e] of cols.green) o.green.push({ x0: -X + a, z0: za, x1: -X + e, z1: zb });
    const [a, e] = cols.lanes[c2 ? 0 : cols.lanes.length - 1],
      w = Math.min(e - a, 6),
      c = -X + (a + e) / 2;
    o.gate = [c - w / 2, c + w / 2];
    const left = c > 0 || cols.rows.length < 2;
    o.spot = [left ? Math.max(-X + 0.7, c - w / 2 - 0.9) : Math.min(X - 0.7, c + w / 2 + 0.9), Zf - 1.05];
  } else {
    const many = rows.lanes.length > 1,
      gw = 5.4,
      gx = sg * (many ? X - gw / 2 : X - gw / 2 - (W > 20 ? 1.8 + c1 * (W * 0.45) : 1.7));
    o.gate = [gx - gw / 2, gx + gw / 2];
    o.spot = [gx - sg * (gw / 2 + 0.75), Zf - 1.15];
    if (many) o.keep = [gx - gw / 2, Zb, gx + gw / 2, Zf];
    else
      o.keep = [
        Math.min(gx - gw / 2, o.spot[0] - 0.6),
        Zb + (rows.lanes[0][0] + 0.2),
        Math.max(gx + gw / 2, o.spot[0] + 0.6),
        Zf,
      ];
    const n = Math.floor(W / 2.5),
      w = W / n;
    for (const q of rows.rows)
      o.rows.push(
        q.dir > 0 ? { x: -X, z: Zb + q.p, yaw: 0, n, w, l: 5 } : { x: X, z: Zb + q.p, yaw: Math.PI, n, w, l: 5 },
      );
    for (const [a, e] of rows.green)
      for (const [k0, k1] of [
        [-X, o.keep[0] - 0.4],
        [o.keep[2] + 0.4, X],
      ])
        if (k1 - k0 > 1 && Math.min(Zf - 0.75, Zb + e) - Zb - a > 0.7)
          o.green.push({ x0: k0, z0: Zb + a, x1: k1, z1: Math.min(Zf - 0.75, Zb + e) });
  }
  o.kind = kind;
  return o;
}
/** Draws one row. Bays that hit a claimed place are left out. o: fill, cars, lines 'line' | 'u' | 'rope' | 'none', flap, nums, stops, hex. Returns the number of bays drawn. no = first number. */
function row(mb, lod, r, P, q, o = {}) {
  let last = false,
    cnt = 0;
  at(mb, q.x, 0, q.z, q.yaw, () => {
    for (let i = 0; i < q.n; i++) {
      const c = (i + 0.5) * q.w,
        C = Math.cos(q.yaw),
        S = Math.sin(q.yaw),
        wx = q.x + C * c + (S * q.l) / 2,
        wz = q.z - S * c + (C * q.l) / 2,
        t = Math.abs(S) > 0.5,
        on = r.chance(o.fill ?? 0.7),
        id = r.weighted(...(o.cars || MIXC)),
        out = r.chance(0.7),
        dx = r.f(-0.1, 0.1),
        dz = r.f(-0.08, 0.12),
        sd = r.i(1, 9999),
        raised = r.chance(0.8);
      const ok = P.take(wx, wz, (t ? q.l : q.w) - 0.02, (t ? q.w : q.l) - 0.02);
      if (!ok) {
        last = false;
        continue;
      }
      const no = (o.no ?? 1) + cnt++;
      if (on && lod < 2)
        prop(
          mb,
          id,
          c + dx,
          o.y ?? 0,
          q.along ? q.l / 2 : q.l / 2 + dz,
          q.along ? (out ? H90 : -H90) : out ? 0 : Math.PI,
          1,
          sd,
        );
      if (on && lod > 1 && i % 2 === 0 && autos++ < (o.far ?? 5))
        mb.use(PAINT[sd % 8], M.PLAIN).cbox(c, G2, q.l / 2, q.along ? 4.2 : 1.8, 1.35, q.along ? 1.8 : 4.2, 'xXYzZ');
      if (lod) {
        last = true;
        continue;
      }
      const hex = o.hex ?? WHITE,
        k = o.lines ?? 'line',
        d0 = 0.08,
        d1 = q.l;
      if (k !== 'none') {
        if (k === 'rope') mb.use(0xe8e2c8, M.PLAIN);
        else mb.use(hex, M.PLAIN);
        const X = (v) => clamp(v, 0.05, q.n * q.w - 0.05),
          ln = (x) =>
            k === 'u'
              ? mb.box(x - 0.13, MK, d0, x - 0.07, MK, d1, 'Y') &&
                mb.box(x + 0.07, MK, d0, x + 0.13, MK, d1, 'Y') &&
                mb.box(x - 0.07, MK, d1 - 0.06, x + 0.07, MK, d1, 'Y')
              : mb.box(x - (k === 'rope' ? 0.025 : 0.05), MK, d0, x + (k === 'rope' ? 0.025 : 0.05), MK, d1, 'Y');
        const e = k === 'u' ? 0.09 : 0;
        if (!last) ln(X(i * q.w) + (i ? 0 : e));
        ln(X((i + 1) * q.w) - (i === q.n - 1 ? e : 0));
      }
      if (o.stops !== false && !q.along) {
        mb.use(o.stopHex ?? PALE, o.wood ? M.WOOD : M.CONCRETE);
        if (o.wood) mb.cbox(c, 0, 0.5, 1.7, 0.12, 0.14);
        else for (const s of [-0.45, 0.45]) mb.cbox(c + s, 0, 0.5, 0.56, 0.11, 0.15);
      }
      if (o.flap && !q.along) {
        const z = q.l * 0.44;
        mb.use(0xe6b93a, M.METAL_PANEL).cbox(c - 0.72, 0, z, 0.16, 0.15, 0.62);
        mb.cbox(c + 0.72, 0, z, 0.16, 0.15, 0.62);
        mb.use(0x9aa5b0, M.METAL_PANEL);
        if (on && raised)
          mb.quad(
            [c - 0.6, 0.04, z + 0.28],
            [c + 0.6, 0.04, z + 0.28],
            [c + 0.6, 0.2, z - 0.05],
            [c - 0.6, 0.2, z - 0.05],
          );
        else mb.cbox(c, 0, z, 1.24, 0.045, 0.56);
      }
      if (o.nums && !q.along) {
        mb.use(hex, M.PLAIN);
        figure(mb, no, c, q.l - 0.75, 0.55);
      }
      if (o.tags) {
        mb.use(STEEL, M.PLAIN).cyl(c, 0, 0.12, 0.025, 0.75, 4);
        mb.use(WHITE, M.PLAIN).cbox(c, 0.75, 0.12, 0.42, 0.24, 0.03, 'xXyYzZ');
        at(mb, c, 0, 0.12, 0, () => digits(mb, no, 0, 0.87, 0.17, 2, 0.04));
      }
      last = true;
    }
  });
  return cnt;
}
/** Pay machine under a small roof, front +z. */
function payMachine(mb, lod, hex = YEL) {
  if (lod) return;
  mb.use(PALE, M.CONCRETE).cbox(0, 0, 0, 1.15, 0.12, 0.85);
  mb.use(0xe9ecee, M.METAL_PANEL).cbox(0, 0.12, -0.05, 0.72, 1.55, 0.44);
  mb.use(hex, M.PLAIN).cbox(0, 1.67, -0.05, 0.78, 0.2, 0.5, 'xXyYzZ');
  mb.use(0xd8f0ff, M.EMISSIVE, 90).box(-0.26, 1.2, 0.2, 0.26, 1.52, 0.2, 'Z');
  mb.use(DARK, M.PLAIN);
  mb.box(-0.26, 0.86, 0.17, -0.02, 1.1, 0.2, 'xXyYZ');
  mb.box(0.06, 0.72, 0.17, 0.26, 1.1, 0.2, 'xXyYZ');
  mb.use(STEEL, M.PLAIN);
  for (const s of [-1, 1]) mb.cbox(s * 0.5, 0.12, -0.32, 0.05, 2.18, 0.05, 'xXzZ');
  mb.use(hex, M.METAL_PANEL).cbox(0, 2.3, 0.02, 1.2, 0.07, 0.95, 'xXyYzZ');
}
/** Sign mast of a car park, faces both ways: P plate, name strip, number of bays. h = total height. Stands on a 1.1 x 0.5 m foot. */
function parkSign(mb, lod, { h = 4.2, hex = YEL, n = 8, slot = 0, w = 1.1 } = {}) {
  if (lod > 1) return;
  const y = h - w;
  mb.use(hex, M.PLAIN);
  if (lod) {
    mb.cbox(0, 0, 0, w * 0.7, h, 0.25);
    for (const e of [0, Math.PI]) mb.sign('s', slot, 0, y + w / 2, e ? -0.24 : 0.24, w * 0.95, w * 0.95, e);
    return;
  }
  mb.use(PALE, M.CONCRETE).cbox(0, 0, 0, 1.05, 0.16, 0.44);
  mb.use(STEEL, M.PLAIN);
  for (const s of [-1, 1]) mb.cbox(s * w * 0.36, 0.16, 0, 0.09, y - 0.16, 0.09, 'xXzZ');
  mb.use(hex, M.PLAIN).box(-w / 2 - 0.05, y - 0.02, -0.11, w / 2 + 0.05, h + 0.04, 0.11, 'xXyYzZ');
  mb.use(WHITE, M.PLAIN).box(-w / 2, y - 1.2, -0.09, w / 2, y - 0.08, 0.09, 'xXyYzZ');
  for (const e of [0, Math.PI])
    at(mb, 0, 0, 0, e, () => {
      mb.sign('s', slot, 0, y + w / 2, 0.14, w, w);
      print(mb, cell.word(wordIndex('停车场 P')), 0, y - 0.24, w * 0.9, w * 0.22, 0.12);
      digits(mb, n, -w * 0.12, y - 0.62, 0.32, 0, 0.12);
      digits(mb, `24-${3 + (n % 7)}00`, 0, y - 1.0, 0.22, 2, 0.12);
    });
}
/** Barrier post with an arm of length L along +x. */
function barrier(mb, lod, L, open) {
  if (lod) return;
  mb.use(0xf2f2ee, M.METAL_PANEL).cbox(0, 0, 0, 0.32, 1.05, 0.3);
  mb.use(RED, M.PLAIN).cbox(0, 1.05, 0, 0.34, 0.08, 0.32, 'xXyYzZ');
  at(mb, 0.1, 0.92, 0.19, 0, () => {
    mb.push().rotateZ(open ? 1.35 : 0.02);
    const n = Math.max(2, Math.round(L / 0.5));
    for (let i = 0; i < n; i++)
      mb.use(i % 2 ? RED : WHITE, M.PLAIN).box(
        (i * L) / n,
        -0.05,
        -0.03,
        ((i + 1) * L) / n,
        0.05,
        0.03,
        i === n - 1 ? 'XyYzZ' : 'yYzZ',
      );
    mb.pop();
  });
}
/** Lamp post with one or two heads. */
function lamp(mb, lod, h = 6, two = false) {
  if (lod > 1) return;
  mb.use(STEEL, M.PLAIN).cyl(0, 0, 0, 0.07, h, lod ? 4 : 6, { cap: false });
  if (lod) return;
  for (const s of two ? [-1, 1] : [1]) {
    mb.use(STEEL, M.PLAIN).box(Math.min(0, s * 1.05), h - 0.06, -0.05, Math.max(0, s * 1.05), h + 0.04, 0.05, 'xXYzZ');
    mb.use(0xfff2d0, M.EMISSIVE, 90).box(s * 0.7 - 0.35, h - 0.12, -0.12, s * 0.7 + 0.35, h - 0.08, 0.12, 'xXyYzZ');
  }
}
/** Floodlight mast: h high, lamps look towards +z. */
function flood(mb, lod, h = 14, n = 6) {
  mb.use(PALE, M.PLAIN).cyl(
    0,
    lod > 1 ? G2 : 0,
    0,
    lod > 1 ? 0.28 : 0.2,
    h - (lod > 1 ? G2 : 0),
    lod > 1 ? 3 : lod ? 4 : 8,
    { r1: lod > 1 ? 0.2 : 0.11, cap: !lod },
  );
  const W = n * 0.36;
  if (lod) {
    mb.use(0xf4f6f4, M.EMISSIVE, 60).cbox(0, h - 1, 0.3, W, 0.9, 0.3, lod > 1 ? 'xXzZ' : 'xXyYzZ');
    return;
  }
  mb.use(STEEL, M.PLAIN);
  for (const y of [h - 0.9, h - 0.15]) mb.box(-W / 2, y - 0.04, 0.12, W / 2, y + 0.04, 0.2, 'xXyYzZ');
  for (let i = 0; i < n * 2; i++) {
    const x = ((i % n) - (n - 1) / 2) * 0.66 * (W / (n * 0.66)),
      y = i < n ? h - 0.9 : h - 0.15;
    at(mb, x, y, 0.36, 0, () => {
      mb.push().rotateX(0.45);
      mb.use(DARK, M.PLAIN).box(-0.16, -0.16, -0.12, 0.16, 0.16, 0.06, 'xXyYz');
      mb.use(0xfff6dc, M.EMISSIVE, 120).box(-0.16, -0.16, 0.06, 0.16, 0.16, 0.06, 'Z');
      mb.pop();
    });
  }
}
/** Net between poles along a path. p0 = mesh width in cm. */
function net(
  mb,
  lod,
  path,
  h,
  { hex = 0x5f9f86, pole = 0x7fa396, step = 6, r = 0.07, p0 = 30, y0 = 0, closed = false } = {},
) {
  const g = lod > 1 ? G2 : 0;
  mb.use(hex, M.MESH, lod > 1 ? 120 : p0);
  sheet(mb, path, y0 + g + 0.1, h, closed);
  if (lod > 1 && h < 9) return;
  const Q = closed ? [...path, path[0]] : path,
    seen = [];
  for (let i = 0; i < Q.length - 1; i++) {
    const [ax, az] = Q[i],
      [bx, bz] = Q[i + 1],
      L = Math.hypot(bx - ax, bz - az),
      n = Math.max(1, Math.round(L / (step * [1, 2.6, 3.4][lod])));
    for (let k = 0; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n,
        z = az + ((bz - az) * k) / n;
      if (seen.some((s) => Math.hypot(s[0] - x, s[1] - z) < 0.3)) continue;
      seen.push([x, z]);
      mb.use(pole, M.PLAIN).cyl(x, g, z, r * (lod ? 1.6 : 1), h - g + 0.1, lod ? 3 : 6, { r1: r * (lod ? 1.3 : 0.7) });
    }
  }
  if (!lod) {
    mb.use(pole, M.PLAIN);
    strip(mb, path, 0.05, h - 0.06, h, { bottom: true, closed });
  }
}
/** Board on two legs, front +z, centre x = 0. draw(w, h) prints on the plane z = 0 of the board (0.05 in front of it). */
function board(mb, lod, w, h, y, hex, print2, leg = STEEL) {
  if (lod > 1) return;
  const t = lod ? 0.1 : 0.04;
  mb.use(hex, M.PLAIN).box(-w / 2, y, -t, w / 2, y + h, t, 'xXyYzZ');
  if (lod) return;
  mb.use(leg, leg === WOOD ? M.WOOD : M.PLAIN);
  for (const s of [-1, 1]) mb.cbox(s * (w / 2 - 0.12), 0, -0.1, 0.08, y + h * 0.8, 0.08);
  at(mb, 0, y, 0.07, 0, () => print2?.(w, h));
}
/** Name in blue plates, centred; falls back to nothing when the atlas lacks a character. */
const name = (mb, s, x, y, size, z, col = false) => canWrite(s) && letters(mb, s, x, y, size, z, col);
/** Parasol table with stools. */
function parasol(mb, lod, r, hex) {
  const a = r.f(0, 1.5),
    n = 3;
  if (lod > 1) return;
  mb.use(hex, M.PLAIN).cyl(0, 2.05, 0, 1.25, 0.42, lod ? 6 : 8, { r1: 0.03, cap: false });
  if (lod) return;
  mb.cyl(0, 2.0, 0, 1.25, 0.05, 8, { cap: false, capBottom: true });
  mb.use(0xf2f2ee, M.PLAIN).cyl(0, 0, 0, 0.025, 2.0, 5, { cap: false });
  mb.use(0xe9dcc4, M.WOOD).cyl(0, 0.68, 0, 0.42, 0.05, 9, { capBottom: true });
  for (let i = 0; i < n; i++) {
    const t = a + (i * TAU) / n;
    mb.use(WOOD, M.WOOD).cyl(Math.cos(t) * 0.78, 0, Math.sin(t) * 0.78, 0.17, 0.45, 6);
  }
}
/** Small flat-roofed box building {x0,z0,x1,z1} of one storey: walls, roof slab with overhang. Returns nothing; openings are placed by the caller. */
function hut(
  mb,
  lod,
  q,
  h,
  { hex = 0xf0ece2, mat = M.PLASTER, roof = 0xc3ccd2, over = 0.25, rmat = M.ROOF_METAL, faces = 'xXzZ' } = {},
) {
  mb.use(hex, mat).box(q.x0, 0, q.z0, q.x1, h, q.z1, faces);
  const o = lod > 1 ? 0 : over;
  mb.use(roof, rmat);
  if (lod > 1) mb.box(q.x0, h, q.z0, q.x1, h, q.z1, 'Y');
  else mb.box(q.x0 - o, h, q.z0 - o, q.x1 + o, h + 0.18, q.z1 + o, 'xXyYzZ');
}

// ================================================================================================ car parks (use 'carpark')
const GROUND = [
    [0x9aa1ab, M.ASPHALT],
    [0xa7adb5, M.ASPHALT],
    [0x8f97a3, M.ASPHALT],
    [0xb5b2ae, M.ASPHALT],
    [0xcfd4d6, M.CONCRETE],
  ],
  OPER = [YEL, 0x2f7fc9, 0x3f9a78, 0xe5522f, 0xef8a4a, 0x35a3a8, 0x5b6fb5];
/** Ground, ramp and claims of a car park with a layout. */
function lotOfCars(b, mb, lod, s, L, o = {}) {
  const B = base(b, mb, lod, { hex: s.g, mat: s.gm, gate: L.gate, car: true, ...o }),
    P = new Plot(b, 0.3),
    Zf = b.d / 2;
  P.zr = Zf - B.depth;
  if (B.depth) P.hold(L.gate[0], P.zr, L.gate[1], Zf);
  if (L.keep) P.hold(...L.keep);
  return P;
}
/** Border of a car park: chosen fence on the closed sides, low rail or hedge on the street. */
function carBorder(b, mb, lod, s, L) {
  const street = L.kind === 'street',
    e = s.fence === 'hedge' ? 0.42 : 0.2;
  if (s.fence) fenceLot(mb, b, { kind: s.fence, h: s.fh, hex: s.fhex, sides: 'rbl', inset: e, piers: false }, lod);
  if (!street)
    front(
      b,
      mb,
      lod,
      { kind: s.rail, h: s.rail === 'hedge' ? 0.7 : 0.75, w: 0.2, hex: s.rail === 'pipe' ? s.op : undefined },
      [
        [L.gate[0] - 0.15, L.gate[1] + 0.15],
        [L.spot[0] - 0.75, L.spot[0] + 0.75],
      ],
      e,
    );
}
const planCars = (b, rng) => {
  const [g, gm] = rng.pick(GROUND);
  return {
    g: vary(rng, g, 0.04),
    gm,
    op: rng.pick(OPER),
    fence: rng.pick(['block', 'mesh', 'mesh', 'metal', 'block', 'pipe', '']),
    fh: rng.f(1, 1.9),
    rail: rng.pick(['pipe', 'pipe', 'hedge', 'mesh']),
    v: rng.next(),
    fill: rng.f(0.35, 0.95),
    lay: rng.uint(),
  };
};
const CP = { use: 'carpark', w: [8, 40], d: [10, 35] };

const coin = A({
  ...CP,
  id: 'open_coin',
  zh: '投币停车场（挡板式）',
  zones: { ...EVERY, land: 0.2 },
  plan: planCars,
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      L = layout(b, new Rng(s.lay)),
      P = lotOfCars(b, mb, lod, s, L),
      [sx, sz] = L.spot,
      z0 = b.d / 2 - 0.65,
      front = L.kind !== 'street' || sz > b.d / 2 - 2,
      zs = Math.min(front ? z0 : sz, P.zr - 0.3);
    P.hold(sx - 0.6, zs - 1.75, sx + 0.6, zs + 0.3);
    let no = 1;
    const style = {
      fill: s.fill,
      flap: b.w * b.d < 900,
      nums: true,
      lines: s.v < 0.6 ? 'line' : 'u',
      stopHex: s.v < 0.3 ? s.op : PALE,
    };
    for (const q of L.rows) no += row(mb, lod, r, P, q, { ...style, no });
    carBorder(b, mb, lod, s, L);
    const n = no - 1;
    at(mb, sx, 0, zs, 0, () =>
      parkSign(mb, lod, { h: 3.6 + s.v * 1.6, hex: s.op, n: 1 + (n % 9), slot: s.v < 0.45 ? 1 : 0 }),
    );
    at(mb, sx, 0, zs - 1.15, 0, () => payMachine(mb, lod, s.op));
    for (const g of L.green) if (!lod) weeds(mb, r, g.x0 + 0.2, g.z0 + 0.2, g.x1 - 0.2, g.z1 - 0.2, 10);
    const X = b.w / 2 - 0.35,
      zb = -b.d / 2 + 0.4;
    if (L.kind === 'street' && L.back > zb + 1.6) {
      const k = r.next();
      if (k < 0.4) {
        if (lod < 2) prop(mb, 'vending_pair', -sx * 0.5, 0, zb + 0.6, 0);
      } else if (k < 0.75 && L.back > zb + 2.2)
        bikeShed(mb, -X + 0.6, Math.min(X - 0.6, -X + 5), zb + 0.05, 0, { roofed: false, fill: 0.6 }, r, lod);
      else if (!lod) weeds(mb, r, -X, zb, X, L.back - 0.2, 14);
    }
    if (L.lamp !== false) at(mb, -X + (L.kind === 'street' ? 0 : 0.02), 0, zb - 0.05, -0.8, () => lamp(mb, lod, 5));
    if (!lod && L.kind !== 'street') {
      mb.use(YEL, M.PLAIN);
      const gx = (L.gate[0] + L.gate[1]) / 2,
        g = P.zr - 2.6;
      if (!L.keep && g - 2.2 > -b.d / 2 + 0.6) {
        const y = MK + 0.022;
        /* over the lines of the bays */ mb.box(gx - 0.08, y, g - 1.5, gx + 0.08, y, g + 0.6, 'Y');
        mb.tri([gx - 0.3, y, g - 1.5], [gx + 0.3, y, g - 1.5], [gx, y, g - 2.2]);
      }
    }
  },
});

const gated = A({
  ...CP,
  w: [15, 40],
  d: [15, 35],
  id: 'open_gated',
  zh: '道闸停车场',
  zones: { core: 1.2, mix: 1, home: 0.5, tower: 1, old: 0.4, hill: 0.4, work: 0.6, pub: 1.6, land: 0.1 },
  plan: (b, rng) => ({
    ...planCars(b, rng),
    roof: rng.chance(0.5),
    sak: rng.pick(['tree_round_s', 'tree_sakura', 'tree_ginkgo', 'tree_round_s']),
    booth: rng.chance(0.5),
  }),
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      L = layout(b, new Rng(s.lay)),
      P = lotOfCars(b, mb, lod, s, L),
      Zf = b.d / 2,
      gx = (L.gate[0] + L.gate[1]) / 2,
      zg = Math.min(Zf - 2.6, P.zr - 1.2),
      g0 = L.gate[0],
      g1 = L.gate[1];
    P.hold(g0 - 0.4, zg - 1.6, g1 + 0.4, Zf);
    P.hold(L.spot[0] - 0.6, Zf - 2.4, L.spot[0] + 0.6, Zf);
    s = { ...s, fence: s.fence || 'hedge', rail: 'hedge' };
    const roofRow = s.roof ? L.rows.findIndex((q) => q.n >= 4 && !q.along) : -1;
    let no = 1;
    L.rows.forEach((q, i) => {
      no += row(mb, lod, r, P, q, { fill: s.fill, no, lines: 'u', nums: i === roofRow });
      if (i !== roofRow) return; // steel canopy with solar panels over one row
      at(mb, q.x, lod > 1 ? G2 : 0, q.z, q.yaw, () => {
        const W = q.n * q.w,
          y = 2.5;
        mb.use(0x5f7fae, M.SOLAR);
        const p = (x, z) => [x, y + 0.1 + z * 0.1, z];
        mb.quad(p(0.1, 4.9), p(W - 0.1, 4.9), p(W - 0.1, 0.15), p(0.1, 0.15));
        mb.use(PALE, M.PLAIN);
        if (lod < 2) mb.quad([0.1, y, 0.15], [W - 0.1, y, 0.15], [W - 0.1, y + 0.47, 4.9], [0.1, y + 0.47, 4.9]);
        if (lod) return;
        mb.box(0.1, y + 0.47, 4.9, W - 0.1, y + 0.59, 4.95, 'xXyYZ');
        for (let i2 = 0; i2 <= q.n; i2 += 2) {
          const x = clamp(i2 * q.w, 0.25, W - 0.25);
          mb.cbox(x, 0, 0.3, 0.16, y + 0.02, 0.16, 'xXzZ');
          mb.beam([x, y - 0.04, 0.2], [x, y + 0.38, 4.7], 0.12, 0.14);
        }
      });
    });
    carBorder(b, mb, lod, s, { ...L, kind: 'x' });
    if (!lod) {
      mb.use(YEL, M.PLAIN);
      strip(mb, outline({ x0: gx - 0.42, x1: gx + 0.42, z0: zg - 1.1, z1: zg + 1.9 }), 0.12, 0, 0.18, { closed: true });
      mb.use(PALE, M.CONCRETE).box(gx - 0.36, 0, zg - 1.04, gx + 0.36, 0.14, zg + 1.84, 'Y');
      for (const [sg, op] of [
        [1, r.chance(0.3)],
        [-1, r.chance(0.3)],
      ])
        at(mb, gx, 0.14, zg - sg * 0.6, sg > 0 ? 0 : Math.PI, () => barrier(mb, lod, (g1 - g0) / 2 - 0.5, op));
      at(mb, gx, 0.14, zg + 1.35, 0, () => {
        mb.use(s.op, M.PLAIN).cbox(0, 0, 0, 0.34, 1.35, 0.4, 'xXYzZ');
        mb.use(0xd8f0ff, M.EMISSIVE, 90).box(-0.2, 0.85, 0, -0.2, 1.15, 0.14, 'x');
      });
    }
    at(mb, L.spot[0], 0, Math.min(Zf - 0.75, P.zr - 0.3), 0, () =>
      parkSign(mb, lod, { h: 4.6, hex: s.op, n: 3 + (no % 40), slot: 1 }),
    );
    if (s.booth && !lod) {
      const x = L.spot[0],
        z = Math.min(Zf - 1.75, P.zr - 1.3);
      at(mb, x, 0, z, 0, () => payMachine(mb, lod, s.op));
    }
    for (const g of L.green)
      if (g.x1 - g.x0 > 0.6 && g.z1 - g.z0 > 0.6) {
        plantBed(mb, g.x0 + 0.1, g.z0 + 0.1, g.x1 - 0.1, g.z1 - 0.1, 0, { trees: 0 }, r, lod);
        const long = Math.max(g.x1 - g.x0, g.z1 - g.z0),
          k = Math.min(5, Math.floor(long / 6)),
          X = g.x1 - g.x0 > g.z1 - g.z0;
        for (let i = 0; i < k; i++)
          tree(
            b,
            mb,
            lod,
            s.sak,
            X ? g.x0 + ((i + 0.5) * long) / k : (g.x0 + g.x1) / 2,
            X ? (g.z0 + g.z1) / 2 : g.z0 + ((i + 0.5) * long) / k,
            r.f(0.6, 0.85),
            r.f(0, 6),
          );
      }
  },
});

const monthly = A({
  ...CP,
  id: 'open_monthly',
  zh: '月租碎石停车场',
  zones: { core: 0.15, mix: 0.6, home: 1.3, tower: 0.4, old: 1.5, hill: 1.5, work: 1, pub: 0.2, land: 2 },
  plan: (b, rng) => {
    const s = planCars(b, rng),
      k = rng.next();
    return {
      ...s,
      g: vary(rng, k < 0.6 ? 0xcdc8bb : k < 0.85 ? 0xb9a88c : 0xbdbdb4, 0.05),
      gm: k < 0.6 ? M.GRAVEL : k < 0.85 ? M.SOIL : M.GRAVEL,
      fence: rng.pick(['block', 'mesh', 'wood', 'metal', 'block', '', 'hedge']),
      rail: rng.pick(['pipe', 'mesh', 'hedge', 'wood']),
      roofed: rng.chance(0.3),
      wood: rng.chance(0.5),
    };
  },
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      L = layout(b, new Rng(s.lay)),
      P = lotOfCars(b, mb, lod, s, L),
      Zf = b.d / 2,
      zs = Math.min(Zf - 0.6, P.zr - 0.3),
      sx = L.spot[0];
    P.hold(sx - 0.6, zs - 0.4, sx + 0.6, zs + 0.3);
    let no = 1;
    for (const q of L.rows) {
      const start = no;
      no += row(mb, lod, r, P, q, { fill: s.fill, cars: KEI, no, lines: 'rope', wood: s.wood, tags: true });
      if (s.roofed && start === 1 && !q.along && q.n > 1 && no - start === q.n) {
        at(mb, q.x, lod > 1 ? G2 : 0, q.z, q.yaw, () => {
          const W = q.n * q.w,
            y = 2.3;
          mb.use(0x9db4c4, M.ROOF_METAL);
          mb.quad([0, y + 0.35, 4.6], [W, y + 0.35, 4.6], [W, y, -0.05], [0, y, -0.05]);
          if (lod > 1) return;
          mb.quad([0, y - 0.04, -0.05], [W, y - 0.04, -0.05], [W, y + 0.31, 4.6], [0, y + 0.31, 4.6]);
          if (lod) return;
          mb.use(0xb08a64, M.WOOD);
          for (let i = 0; i <= q.n; i++)
            for (const z of [0.1, 4.3])
              mb.cbox(clamp(i * q.w, 0.08, W - 0.08), 0, z, 0.1, y - 0.03 + z * 0.075, 0.1, 'xXzZ');
        });
      }
    }
    carBorder(b, mb, lod, { ...s, op: 0xc9ced2 }, L);
    at(mb, sx, 0, zs, 0, () =>
      board(
        mb,
        lod,
        1.1,
        1.25,
        1.0,
        WHITE,
        () => {
          print(mb, cell.word(wordIndex('停车场 P')), 0, 1.05, 0.98, 0.25, 0);
          mb.use(0x2f7fc9, M.PLAIN);
          letters(mb, '月', -0.36, 0.62, 0.28, 0);
          digits(mb, `${70 + (b.seed % 97)}00`, 0.14, 0.62, 0.27, 2, 0);
          digits(mb, `0${3 + (b.seed % 6)}-${1200 + (b.seed % 7919)}`, 0, 0.2, 0.19, 2, 0);
        },
        s.wood ? WOOD : STEEL,
      ),
    );
    if (!lod) {
      const X = b.w / 2 - 0.4,
        D = b.d / 2 - 0.4;
      weeds(mb, r, -X, -D, X, -D + 0.5, Math.min(14, b.w | 0));
      weeds(mb, r, -X, -D, -X + 0.35, D - 2, 8);
      weeds(mb, r, X - 0.35, -D, X, D - 2, 8);
    }
    if (L.kind === 'street' && L.back > -b.d / 2 + 3.4)
      gardenShed(
        mb,
        sx > 0 ? -b.w / 2 + 0.7 : b.w / 2 - 3.1,
        -b.d / 2 + 0.7,
        2.4,
        1.6,
        0,
        { wood: s.wood, hex: 0xc9d4c4 },
        lod,
      );
  },
});
/** Simple row of blue tablets that reads as lettering from afar (no print for this word in the atlas). */

const lockups = A({
  ...CP,
  w: [10, 40],
  d: [10, 35],
  id: 'open_lockups',
  zh: '出租车库院',
  zones: { core: 0.1, mix: 0.4, home: 0.6, tower: 0.3, old: 0.9, hill: 0.8, work: 0.6, pub: 0.1, land: 0.4 },
  plan: (b, rng) => {
    const s = planCars(b, rng),
      c = wallColors(rng, rng.pick(['poor', 'industrial', 'brick', 'pastel']));
    return {
      ...s,
      g: vary(rng, 0xc6ccd0, 0.04),
      gm: M.CONCRETE,
      wall: c.wall,
      door: rng.pick([0x8fb0c8, 0x9dbfa2, 0xd9b48a, 0xc9ced2, 0xb5614c]),
      roof: vary(rng, 0xa9b7c0),
      brick: rng.chance(0.35),
      h: rng.f(2.5, 2.9),
    };
  },
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      L = layout(b, new Rng(s.lay)),
      P = lotOfCars(b, mb, lod, s, L),
      h = s.h,
      mat = s.brick ? M.BRICK : M.CONCRETE;
    let no = 1;
    if (L.kind !== 'street') P.hold(L.gate[0], -b.d / 2, L.gate[1], b.d / 2);
    for (const q of L.rows) {
      const C = Math.cos(q.yaw),
        S = Math.sin(q.yaw),
        t = Math.abs(S) > 0.5,
        ok = [];
      if (q.along) {
        row(mb, lod, r, P, q, { fill: s.fill });
        continue;
      }
      for (let i = 0; i < q.n; i++) {
        const c = (i + 0.5) * q.w,
          wx = q.x + C * c + (S * q.l) / 2,
          wz = q.z - S * c + (C * q.l) / 2;
        ok.push(P.take(wx, wz, (t ? q.l : q.w) - 0.02, (t ? q.w : q.l) - 0.02));
      }
      for (let i = 0; i < q.n; i++) {
        if (!ok[i]) continue;
        let j = i;
        while (j < q.n && ok[j]) j++;
        const n = j - i,
          i0 = i;
        i = j;
        at(mb, q.x + C * i0 * q.w, 0, q.z - S * i0 * q.w, q.yaw, () => {
          const W = n * q.w,
            D = q.l;
          mb.use(s.wall, mat).box(0, 0, 0, W, h, D, 'xXz');
          mb.use(s.roof, M.ROOF_METAL);
          if (lod > 1) mb.box(0, h, 0, W, h, D, 'Y');
          else mb.box(-0.12, h, -0.12, W + 0.12, h + 0.14, D + 0.22, 'xXyYzZ');
          if (lod) {
            mb.facade(0, D, W, D, 0, h, M.SHUTTER, q.w, h, s.door);
            return;
          }
          for (let k = 0; k < n; k++) {
            const x = k * q.w,
              a = x + 0.16,
              e = x + q.w - 0.16,
              top = h - 0.38,
              op = r.chance(0.16),
              hx = r.chance(0.75) ? s.door : r.pick([0xc9ced2, 0xb9745e, 0x8fb0c8]);
            mb.use(s.wall, mat).box(x, 0, D, a, h, D, 'Z');
            mb.box(e, 0, D, x + q.w, h, D, 'Z');
            mb.box(a, top, D, e, h, D, 'Z');
            if (op) {
              mb.use(0xb9b4aa, M.CONCRETE)
                .box(a, 0, 0.1, e, top, 0.1, 'Z')
                .box(a, 0, 0.1, a, top, D, 'X')
                .box(e, 0, 0.1, e, top, D, 'x')
                .box(a, top, 0.1, e, top, D, 'y');
              const id = r.weighted(...KEI);
              prop(mb, id, (a + e) / 2, 0, D / 2 - 0.1, 0, 1, k + 1);
            } else {
              mb.use(s.wall, mat)
                .box(a, 0, D - 0.12, a, top, D, 'X')
                .box(e, 0, D - 0.12, e, top, D, 'x')
                .box(a, top, D - 0.12, e, top, D, 'y');
              mb.facade(a, D - 0.12, e, D - 0.12, 0, top, M.SHUTTER, e - a, top, hx);
            }
            at(mb, x + q.w / 2, 0, D + 0.05, 0, () => {
              panel(mb, 2, 0, h - 0.19, 0.4, 0.24, 0);
              digits(mb, no, 0, h - 0.19, 0.19, 2, 0.025);
            });
            no++;
            if (k % 3 === 2 && k < n - 1) pipeRun(mb, x + q.w, 0.05, h - 0.02, D, { shoe: true }, lod);
          }
          if (r.chance(0.7)) lampWall(mb, 0.08, h - 0.55, D, 'arm', {}, lod);
          mb.use(mixHex(s.wall, s.door, 0.55), M.CONCRETE)
            .box(-0.03, 0, -0.03, W + 0.03, 0.85, 0, 'xXYz')
            .box(-0.03, 0, 0, 0, 0.85, D - 0.03, 'xYZ')
            .box(W, 0, 0, W + 0.03, 0.85, D - 0.03, 'XYZ'); // painted foot
          at(mb, W, 0, 0, Math.PI, () => {
            for (let k = 0; k < n; k++) vent(mb, (k + 0.5) * q.w, h - 0.62, 0, { kind: 'grille', w: 0.6 }, lod);
          });
          const [px, pz, py, room] =
            Math.abs(S) < 0.5 ? [W * 0.5, 0, Math.PI, W] : S > 0 ? [0, D * 0.5, -H90, D] : [W, D * 0.5, H90, D];
          if (C < 0.5 && room > 3)
            at(mb, px, 0, pz, py, () => {
              mb.use(0x2f7fc9, M.PLAIN).box(-1.15, 1.02, 0, 1.15, 1.72, 0.06, 'xXyYZ');
              print(mb, cell.word(wordIndex('停车场 P')), 0, 1.37, 1.9, 0.48, 0.085);
            });
        });
      }
    }
    carBorder(b, mb, lod, { ...s, fence: s.brick ? 'brick' : 'block', fh: 1.5, rail: 'metal' }, L);
    if (!lod && L.kind !== 'street') {
      const gx = (L.gate[0] + L.gate[1]) / 2;
      mb.use(0xb5bcc2, M.PLAIN).box(gx - 0.18, MK, -b.d / 2 + 0.6, gx + 0.18, MK, P.zr - 0.3, 'Y');
    }
  },
  sil: (b, s) => {
    const L = layout(b, new Rng(s.lay)),
      q = L.rows[0],
      t = Math.abs(Math.sin(q.yaw)) > 0.5,
      W = q.n * q.w;
    if (q.along) return [];
    const cx = q.x + (Math.cos(q.yaw) * W) / 2 + (Math.sin(q.yaw) * q.l) / 2,
      cz = q.z - (Math.sin(q.yaw) * W) / 2 + (Math.cos(q.yaw) * q.l) / 2;
    return [[cx, cz, t ? q.l : W, t ? W : q.l, 0, s.h]];
  },
});

const stacker = A({
  ...CP,
  d: [10, 35],
  id: 'open_stacker',
  zh: '双层机械车位',
  zones: { core: 0.8, mix: 1, home: 0.6, tower: 0.8, old: 0.5, hill: 0.3, work: 0.2, pub: 0.2, land: 0 },
  plan: (b, rng) => ({
    ...planCars(b, rng),
    lv: rng.chance(0.35) ? 3 : 2,
    col: rng.pick([0xe9ecee, 0x7f93a8, 0x9dbfa2, 0xf2c33c, 0xc9d6e2]),
  }),
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      L = layout(b, new Rng(s.lay)),
      P = lotOfCars(b, mb, lod, s, L),
      Zf = b.d / 2,
      sx = L.spot[0],
      zs = Math.min(Zf - 0.65, P.zr - 0.3),
      H = 2.05,
      g = lod > 1 ? G2 : 0;
    P.hold(sx - 0.6, zs - 0.4, sx + 0.6, zs + 0.3);
    for (const q of L.rows) {
      if (q.along) {
        row(mb, lod, r, P, q, { fill: s.fill });
        continue;
      }
      const C = Math.cos(q.yaw),
        S = Math.sin(q.yaw),
        t = Math.abs(S) > 0.5;
      let last = false,
        run;
      const runs = [];
      at(mb, q.x, 0, q.z, q.yaw, () => {
        for (let i = 0; i < q.n; i++) {
          const c = (i + 0.5) * q.w,
            wx = q.x + C * c + (S * q.l) / 2,
            wz = q.z - S * c + (C * q.l) / 2,
            dn = r.chance(0.5),
            ids = Array.from({ length: s.lv }, () => [r.chance(s.fill), r.weighted(...MIXC), r.i(1, 9999)]);
          if (!P.take(wx, wz, (t ? q.l : q.w) - 0.02, (t ? q.w : q.l) - 0.02)) {
            last = false;
            continue;
          }
          const x0 = i * q.w,
            x1 = x0 + q.w,
            top = H * (s.lv - 1) + 1.75;
          for (let k = 0; k < s.lv; k++) {
            const y = g + 0.06 + k * H;
            if (lod > 1) continue;
            mb.use(k ? 0xaab6c0 : 0x9aa5b0, M.METAL_PANEL).box(
              x0 + 0.16,
              y,
              0.25,
              x1 - 0.16,
              y + 0.1,
              q.l - 0.15,
              k ? 'xXyYzZ' : 'xXYzZ',
            );
            if (!lod) {
              mb.use(YEL, M.PLAIN).box(x0 + 0.16, y - 0.02, q.l - 0.15, x1 - 0.16, y + 0.14, q.l - 0.09, 'xXyYZ');
            }
            const [on, id, sd] = ids[k];
            if (on)
              prop(
                mb,
                id === 'car_minivan' || id === 'van_delivery' ? 'car_compact' : id,
                c,
                y + 0.1,
                q.l / 2 + 0.05,
                dn ? 0 : Math.PI,
                1,
                sd,
              );
          }
          if (lod < 2) {
            mb.use(s.col, M.PLAIN);
            for (const x of last ? [x1 - 0.07] : [x0 + 0.07, x1 - 0.07])
              for (const z of lod ? [q.l - 0.4] : [0.35, q.l - 0.4]) mb.cbox(x, 0, z, 0.13, top, 0.13, 'xXYzZ');
            if (!lod) {
              mb.box(x0 + 0.14, top - 0.16, 0.29, x1 - 0.14, top - 0.04, 0.41, 'yYzZ');
              if (!last) mb.box(x0 + 0.02, top - 0.14, 0.42, x0 + 0.12, top - 0.04, q.l - 0.47, 'xXyY');
              mb.box(x1 - 0.12, top - 0.14, 0.42, x1 - 0.02, top - 0.04, q.l - 0.47, 'xXyY');
              if (i % 3 === 0) {
                mb.use(0xf2f2ee, M.PLAIN).cbox(x0 + 0.07, 1.1, q.l - 0.27, 0.24, 0.36, 0.12, 'xXyYzZ');
                mb.use(0x55c07a, M.EMISSIVE, 100).box(
                  x0 + 0.02,
                  1.3,
                  q.l - 0.21 + 0.02,
                  x0 + 0.12,
                  1.38,
                  q.l - 0.19,
                  'Z',
                );
              }
            }
          }
          if (lod > 1) {
            if (last) run[1] = x1;
            else runs.push((run = [x0, x1]));
          }
          last = true;
        }
        for (const [a, e] of runs)
          mb.use(0x9fb0c0, M.PLAIN).box(
            a + 0.1,
            G2 + H * (s.lv - 1),
            0.3,
            e - 0.1,
            G2 + H * (s.lv - 1) + 1.2,
            4.8,
            'xXYzZ',
          );
      });
    }
    carBorder(b, mb, lod, s, L);
    at(mb, sx, 0, zs, 0, () => parkSign(mb, lod, { h: 4.4, hex: s.op, n: 2 + (b.seed % 7) }));
    if (L.kind === 'street' && L.back > -b.d / 2 + 2.6 && lod < 2)
      for (let i = 0; i < 3; i++)
        prop(
          mb,
          r.pick(['motorbike', 'scooter', 'scooter_delivery']),
          -b.w / 2 + 1.4 + i * 1.3,
          0,
          -b.d / 2 + 1.5,
          r.f(-0.15, 0.15),
          1,
          i + 2,
        );
  },
});

// ------------------------------------------------------------------------------------------------ large car parks on ordinary lots
const bigLot = A({
  w: [28, 100],
  d: [24, 100],
  id: 'open_carfield',
  zh: '大型地面停车场',
  zones: { mix: 0.03, tower: 0.04, work: 0.06, pub: 0.06, SUBURB: 0.05, RES_LOW: 0.03, CBD: 0.01 },
  plan: (b, rng) => ({
    ...planCars(b, rng),
    sak: rng.pick(['tree_ginkgo', 'tree_zelkova', 'tree_sakura', 'tree_round_s']),
    wc: rng.chance(0.5),
  }),
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      inner = b.flags & BFLAG.INNER,
      L = layout(b, new Rng(s.lay)),
      P = lotOfCars(b, mb, lod, s, L),
      big = b.w * b.d > 2600;
    const zs = Math.min(b.d / 2 - 0.65, P.zr - 0.3);
    P.hold(L.spot[0] - 0.8, Math.min(b.d / 2 - 2.4, zs - 0.4), L.spot[0] + 0.8, b.d / 2);
    let no = 1,
      nt = 0;
    const islands = [];
    L.rows.forEach((q) => {
      const C = Math.cos(q.yaw),
        S = Math.sin(q.yaw),
        t = Math.abs(S) > 0.5,
        step = 9,
        off = r.i(1, 3);
      for (let i = off; i < q.n; i += step) {
        const c = (i + 0.5) * q.w,
          wx = q.x + C * c + (S * q.l) / 2,
          wz = q.z - S * c + (C * q.l) / 2;
        if (P.take(wx, wz, (t ? q.l : q.w) - 0.02, (t ? q.w : q.l) - 0.02)) islands.push([wx, wz, t]);
      }
      no += row(mb, lod, r, P, q, {
        fill: inner ? 0.4 : s.fill * (big ? 0.75 : 0.9),
        no,
        lines: 'line',
        stops: !big,
        nums: false,
      });
    });
    for (const [x, z, t] of islands) {
      const hw = t ? 2.35 : 1.05,
        hd = t ? 1.05 : 2.35;
      if (lod < 2) {
        mb.use(0x8cc66e, M.GRASS).box(x - hw, 0, z - hd, x + hw, 0.16, z + hd, 'Y');
        if (!lod)
          strip(mb.use(PALE, M.CONCRETE), outline({ x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd }), 0.16, 0, 0.22, {
            closed: true,
          });
      }
      if (lod < 2 || nt++ < 3) tree(b, mb, lod, s.sak, x, z, s.sak === 'tree_round_s' ? 1 : 0.65, r.f(0, 6));
    }
    carBorder(b, mb, lod, { ...s, fence: s.fence || 'mesh', rail: 'hedge' }, { ...L, kind: 'x' });
    at(mb, L.spot[0], 0, zs, 0, () => parkSign(mb, lod, { h: 5.2, w: 1.5, hex: s.op, n: no - 1 }));
    if (lod < 2)
      for (const g of L.green.slice(0, 6)) {
        mb.use(0x8cc66e, M.GRASS).box(g.x0 + 0.12, 0, g.z0 + 0.12, g.x1 - 0.12, 0.12, g.z1 - 0.12, 'xXYzZ');
      }
    if (!lod)
      for (const x of [-0.25, 0.25])
        for (const z of [-0.25, 0.25]) {
          const X = b.w * x,
            D = b.d * z;
          if (!P.hit(X, D, 0.5, 0.5))
            at(mb, X, 0, D, 0, () => {
              mb.use(PALE, M.CONCRETE).cbox(0, 0, 0, 0.5, 0.6, 0.5);
              lamp(mb, lod, 7.5, true);
            });
        }
  },
});
const deckBox = (b, s) => {
  const x = b.w / 2 - 1,
    z0 = -b.d / 2 + 1,
    z1 = b.d / 2 - (b.d > 34 ? 5 : 2.2);
  return { x0: -x, x1: x, z0, z1 };
};
const multi = A({
  w: [21, 90],
  d: [22, 80],
  floors: [2, 8],
  floorH: 3,
  id: 'open_multistorey',
  zh: '立体停车楼',
  zones: { core: 0.03, mix: 0.03, tower: 0.02, pub: 0.03, SUBURB: 0.008, work: 0.03, RES_MID: 0.008 },
  int: [0.1, 1],
  plan(b, rng) {
    const c = wallColors(rng, rng.pick(['office', 'civic', 'industrial', 'pastel']));
    return {
      g: 0xb5bac0,
      gm: M.ASPHALT,
      wall: c.wall,
      acc: rng.pick(OPER),
      roof: 0xa7aeb6,
      skin: rng.pick(['band', 'band', 'fins', 'mesh', 'green', 'louver']),
      side: rng.sign(),
      drum: rng.chance(0.6),
      lay: rng.uint(),
      slope: rng.chance(0.4),
      fac: FAR.RIBBON,
    };
  },
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      q = deckBox(b, s),
      fh = b.floorH,
      n = b.floors,
      H = n * fh,
      W = q.x1 - q.x0,
      D = q.z1 - q.z0,
      sg = s.side,
      drum = s.drum && W > 44 && D > 26,
      Zf = b.d / 2;
    if (drum) {
      if (sg > 0) q.x1 -= 11;
      else q.x0 += 11;
    }
    const tw = 4.4,
      tx0 = sg > 0 ? q.x0 - 0.3 : q.x1 + 0.3 - tw,
      tz1 = q.z1 + 1,
      tz0 = q.z1 - 5.2,
      gw = 7,
      gx = clamp(
        sg > 0 ? q.x1 - gw / 2 - 3 : q.x0 + gw / 2 + 3,
        q.x0 + (sg > 0 ? tw + gw / 2 + 0.5 : gw / 2 + 0.5),
        q.x1 - (sg > 0 ? gw / 2 + 0.5 : tw + gw / 2 + 0.5),
      ); // stair tower at one front corner, car entrance near the other
    base(b, mb, lod, { hex: s.g, mat: s.gm, gate: [gx - gw / 2, gx + gw / 2], car: true, maxDepth: 6, face: q.z1 });
    const T = { x0: tx0, x1: tx0 + tw, z0: tz0, z1: tz1 },
      tower = () => {
        const h = H + 3.1;
        mb.facadeBox(
          T.x0,
          T.z0,
          T.x1,
          T.z1,
          lod > 1 ? -b.drop : 0,
          h,
          {
            f: M.CURTAIN_GRID,
            l: sg > 0 ? M.CURTAIN_GRID : M.METAL_PANEL,
            r: sg > 0 ? M.METAL_PANEL : M.CURTAIN_GRID,
            b: M.METAL_PANEL,
          },
          tw / 3,
          fh,
          s.wall,
        );
        if (lod > 1) {
          mb.use(s.roof, M.ROOF_FLAT).box(T.x0, h, T.z0, T.x1, h, T.z1, 'Y');
          return;
        }
        parapet(mb, T, h, { kind: 'coping', h: 0.5, hex: s.wall }, lod);
        const o = lod ? 0.12 : 0.04,
          Y = h - 2.4;
        mb.use(s.acc, M.PLAIN).box(T.x0 + 0.6, Y - 0.1, T.z1, T.x1 - 0.6, Y + 2.1, T.z1 + o + 0.06, 'xXyYZ');
        mb.sign('s', 0, (T.x0 + T.x1) / 2, Y + 1, T.z1 + o + 0.12 + (lod ? 0.06 : 0), 2, 2);
        if (lod) return;
        mb.use(PALE, M.CONCRETE).box(T.x0 + 0.9, 2.55, T.z1, T.x1 - 0.9, 2.75, T.z1 + 1.1, 'xXyYZ');
        mb.use(0x8fb6d6, M.GLASS).box(T.x0 + 1.2, 0, T.z1 + 0.05, T.x1 - 1.2, 2.3, T.z1 + 0.05, 'Z');
        mb.use(DARK, M.PLAIN).box(
          (T.x0 + T.x1) / 2 - 0.03,
          0,
          T.z1 + 0.05,
          (T.x0 + T.x1) / 2 + 0.03,
          2.3,
          T.z1 + 0.09,
          'xXZ',
        );
      };
    if (lod) {
      const Y = lod > 1 ? -b.drop : 0;
      mb.facadeBox(q.x0, q.z0, q.x1, q.z1, Y, H, M.PARKING_DECK, 7.8, fh, s.wall);
      if (lod > 1) {
        mb.facadeBox(q.x0, q.z0, q.x1, q.z1, H, H + 1, M.PLAIN, 4, 1, s.wall);
        mb.use(s.roof, M.ROOF_FLAT).box(q.x0, H + 1, q.z0, q.x1, H + 1, q.z1, 'Y');
      } else {
        mb.use(s.wall, M.CONCRETE);
        strip(mb, outline(q), 0.2, H, H + 1, { closed: true, off: -0.1 });
        mb.use(s.roof, M.ROOF_FLAT).box(q.x0, H + 0.05, q.z0, q.x1, H + 0.05, q.z1, 'Y');
        if (s.skin === 'fins' || s.skin === 'louver') {
          mb.use(s.acc, M.PLAIN);
          for (let i = 0; i < 8; i++) {
            const x = q.x0 + ((i + 0.5) * W) / 8;
            if (x < q.x1 - 0.3 && (x < T.x0 - 0.4 || x > T.x1 + 0.4))
              mb.box(x - 0.2, fh, q.z1, x + 0.2, H, q.z1 + 0.5, 'xXZ');
          }
        }
      }
    } else {
      const nx = Math.max(3, Math.round((q.x1 - q.x0) / 7.8)),
        nz = Math.max(3, Math.round(D / 7.8)),
        bx = (i) => q.x0 + 0.45 + ((q.x1 - q.x0 - 0.9) * i) / nx,
        bz = (i) => q.z0 + 0.45 + ((D - 0.9) * i) / nz,
        inT = (x, z) => x > T.x0 - 0.35 && x < T.x1 + 0.35 && z > T.z0 - 0.35;
      mb.use(0xa3abb4, M.ASPHALT).box(q.x0, 0.03, q.z0, q.x1, 0.03, q.z1, 'Y');
      const core = {
        x0: q.x0 + W * 0.22,
        x1: q.x1 - W * 0.22,
        z0: q.z0 + Math.min(9, D * 0.36),
        z1: q.z1 - Math.min(9, D * 0.36),
      };
      mb.use(0xb3bac2, M.CONCRETE).box(core.x0, 0.03, core.z0, core.x1, H - 0.3, core.z1, 'xXzZ'); // ramps and lifts inside
      for (let k = 1; k <= n; k++) {
        const y = k * fh,
          hx = s.skin === 'band' && k % 2 === 0 ? mixHex(s.wall, s.acc, 0.12) : s.wall;
        mb.use(0xc9ced2, M.CONCRETE).box(q.x0 + 0.1, y - 0.3, q.z0 + 0.1, q.x1 - 0.1, y, q.z1 - 0.1, 'yY');
        mb.use(hx, M.CONCRETE);
        strip(mb, outline(q), 0.18, y - 0.36, y + (k === n ? 1.15 : 0.95), { closed: true, bottom: true, off: -0.02 });
        for (const z of [q.z1 - 2.6, q.z0 + 2.6])
          mb.use(0xf6f4e6, M.EMISSIVE, 70).box(q.x0 + 2, y - 0.38, z - 0.09, q.x1 - 2, y - 0.33, z + 0.09, 'yzZ');
      }
      mb.use(0xd3d8db, M.CONCRETE);
      for (let k = 0; k < n; k++) {
        const y0 = k ? k * fh : 0.03,
          y1 = (k + 1) * fh - 0.3;
        const col = (x, z) => {
          if (!inT(x, z)) mb.cbox(x, y0, z, 0.5, y1 - y0, 0.5, 'xXzZ');
        };
        for (let i = 0; i <= nx; i++) {
          if (Math.abs(bx(i) - gx) > gw / 2 - 0.2 || k) col(bx(i), q.z1 - 0.45);
          if (k < 5) col(bx(i), q.z0 + 0.45);
        }
        if (k < 5)
          for (let i = 1; i < nz; i++) {
            col(q.x0 + 0.45, bz(i));
            col(q.x1 - 0.45, bz(i));
          }
      }
      let cars = 0;
      for (let k = 0; k <= n; k++)
        for (let i = 0; i < Math.floor((q.x1 - q.x0 - 1) / 2.6); i++) {
          const on = r.chance(k === n ? 0.35 : 0.5),
            id = r.weighted(...MIXC),
            x = q.x0 + 1.9 + i * 2.6,
            out = r.chance(0.5),
            sd = r.i(1, 9999);
          if (
            !on ||
            cars > 34 ||
            inT(x, q.z1 - 3) ||
            (x < T.x0 + 5.8 && x > T.x0 - 1.4) ||
            (k === 0 && Math.abs(x - gx) < gw / 2 + 1)
          )
            continue;
          cars++;
          prop(mb, id, x, k ? k * fh : 0.03, q.z1 - 3.2, out ? 0 : Math.PI, 1, sd);
        }
      // skin in front of the street side
      const X0 = sg > 0 ? T.x1 + 0.4 : q.x0 + 0.2,
        X1 = sg > 0 ? q.x1 - 0.2 : T.x0 - 0.4,
        zf = q.z1 + 0.09;
      if (s.skin === 'fins') {
        const m = Math.round((X1 - X0) / 1.1);
        for (let i = 0; i <= m; i++) {
          const x = X0 + ((X1 - X0) * i) / m;
          mb.use(i % 7 === 3 ? s.acc : mixHex(s.acc, 0xffffff, 0.55), M.PLAIN).box(
            x - 0.05,
            fh - 0.2,
            zf,
            x + 0.05,
            H + 1.3,
            zf + 0.42,
            'xXyYZ',
          );
        }
      } else if (s.skin === 'mesh' || s.skin === 'green') {
        mb.use(s.skin === 'mesh' ? 0xd9e2e8 : 0x8fae96, M.MESH, 18);
        sheet(
          mb,
          [
            [X0, zf + 0.3],
            [X1, zf + 0.3],
          ],
          fh + 0.05,
          H + 1.1,
        );
        mb.use(STEEL, M.PLAIN);
        const m = Math.round((X1 - X0) / 5);
        for (let i = 0; i <= m; i++)
          mb.cbox(X0 + ((X1 - X0) * i) / m, fh - 0.1, zf + 0.2, 0.08, H + 1.2 - fh, 0.1, 'xXYyzZ');
        if (s.skin === 'green')
          for (let i = 0; i < m * 2; i++) {
            const c = (X1 - X0) / (m * 2),
              x = X0 + (i + 0.5) * c,
              h = r.f(1.5, H - fh);
            mb.use(r.pick([0x6fb45c, 0x5ba35a, 0x8cc66e]), M.LEAVES).box(
              x - c * r.f(0.2, 0.48),
              fh,
              zf + 0.32 + (i % 3) * 0.05,
              x + c * r.f(0.2, 0.48),
              fh + h,
              zf + 0.37 + (i % 3) * 0.05,
              'xXYZ',
            );
          }
      } else if (s.skin === 'louver')
        for (let k = 1; k < n; k++) {
          mb.use(s.acc, M.PLAIN);
          for (let j = 0; j < 4; j++)
            mb.box(X0, k * fh + 1.15 + j * 0.36, zf - 0.02, X1, k * fh + 1.27 + j * 0.36, zf + 0.12, 'xXyYZ');
        }
      at(mb, gx, 0, q.z1 + 0.13, 0, () => {
        mb.use(s.acc, M.PLAIN).box(-gw / 2, 2.62, -0.02, gw / 2, 3.18, 0.06, 'xXyYZ');
        print(mb, cell.word(wordIndex('入口 IN')), -gw / 4, 2.9, 1.9, 0.46, 0.09);
        print(mb, cell.word(wordIndex('出口 EXIT')), gw / 4, 2.9, 1.9, 0.46, 0.09);
        mb.use(YEL, M.PLAIN)
          .cyl(-gw / 2 + 0.3, 0, 0.3, 0.1, 1, 6)
          .cyl(gw / 2 - 0.3, 0, 0.3, 0.1, 1, 6);
      });
      for (const e of [-1, 1])
        at(mb, gx + e * 0.25, 0, q.z1 - 1.6, e > 0 ? 0 : Math.PI, () => barrier(mb, lod, gw / 2 - 0.7, e > 0));
      if (n > 1) stairHouse(mb, (core.x0 + core.x1) / 2, core.z0 + 1.8, H, { w: 5, d: 3.4, h: 2.6, hex: s.wall }, lod);
      for (const x of [q.x0 + W * 0.33, q.x1 - W * 0.33]) at(mb, x, H, q.z1 - 6.4, 0, () => lamp(mb, lod, 4.4, true));
    }
    if (drum) {
      const cx = sg > 0 ? q.x1 + 5.6 : q.x0 - 5.6,
        cz = (q.z0 + q.z1) / 2,
        rd = 5.2;
      if (lod)
        mb.use(s.wall, M.CONCRETE).cyl(
          cx,
          lod > 1 ? -b.drop : 0,
          cz,
          rd,
          H + 0.9 + (lod > 1 ? b.drop : 0),
          lod > 1 ? 8 : 14,
        );
      else {
        mb.use(0xb3bac2, M.CONCRETE).cyl(cx, 0, cz, 1.6, H + 1.4, 12);
        for (let k = 0; k <= n; k++) {
          const y = k * fh,
            y0 = k ? y - 0.36 : 0;
          mb.use(s.wall, M.CONCRETE).cyl(cx, y0, cz, rd, y + 0.95 - y0, 24, { cap: false });
          mb.use(0xc9ced2, M.CONCRETE);
          arc(mb, cx, cz, rd - 0.02, rd - 1.62, y + 0.05, 0, TAU, 24);
          if (k) arcDown(mb, cx, cz, rd - 0.02, rd - 1.62, y - 0.34, 24);
          arc(mb, cx, cz, rd, 0.16, y + 0.95, 0, TAU, 24);
        }
      }
    }
    tower();
    if (b.d > 34 && lod < 2)
      for (let i = 0; i < 5; i++) {
        const x = -b.w / 2 + 2.5 + (i * (b.w - 5)) / 4;
        if (Math.abs(x - gx) > gw / 2 + 1.5 && (x < T.x0 - 1.5 || x > T.x1 + 1.5))
          tree(b, mb, lod, 'tree_round_s', x, Zf - 1.6, 0.9, r.f(0, 6));
      }
  },
  sil: (b, s) => {
    const q = deckBox(b, s),
      W = q.x1 - q.x0,
      drum = s.drum && W > 44 && q.z1 - q.z0 > 26;
    if (drum) {
      if (s.side > 0) q.x1 -= 11;
      else q.x0 += 11;
    }
    const tx = s.side > 0 ? q.x0 + 2.2 : q.x1 - 2.2;
    return [
      [(q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2, q.x1 - q.x0, q.z1 - q.z0, 0, b.floors * b.floorH + 1],
      [tx, q.z1 - 2.1, 4.4, 6.2, 0, b.floors * b.floorH + 3.1],
    ];
  },
});

const towerBox = (b, s) => {
  const tw = Math.min(b.w - 0.7, b.w > 13 ? 7.4 : 8.2),
    td = Math.min(b.d - 1.4, 7.2 + s.v * 1.4),
    z1 = b.d / 2 - (b.d > 14 ? 5.6 : 0.9),
    x = b.w > 13 ? s.side * (b.w / 2 - tw / 2 - 0.4) : 0;
  return { x0: x - tw / 2, x1: x + tw / 2, z0: Math.max(-b.d / 2 + 0.4, z1 - td), z1 };
};
const autoTower = A({
  w: [5.8, 26],
  d: [7.5, 34],
  floors: [6, 15],
  floorH: 3,
  id: 'open_autotower',
  zh: '自动停车塔',
  zones: { core: 0.08, mix: 0.06, RES_MID: 0.02, tower: 0.02, CIVIC: 0.02 },
  int: [0.15, 1],
  plan(b, rng) {
    const c = wallColors(rng, rng.pick(['office', 'industrial', 'pastel']));
    return {
      g: 0xb5bac0,
      gm: M.ASPHALT,
      wall: rng.chance(0.4) ? rng.pick([0xe9ecee, 0xcfdce8, 0xa9c4d8]) : c.wall,
      acc: rng.pick(OPER),
      roof: 0xb5c0c8,
      v: rng.next(),
      side: rng.sign(),
      mat: rng.pick([M.METAL_PANEL, M.CORRUGATED, M.METAL_PANEL]),
      style: rng.i(0, 3),
      lay: rng.uint(),
    };
  },
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      q = towerBox(b, s),
      H = b.floors * b.floorH + 1.2,
      W = q.x1 - q.x0,
      cx = (q.x0 + q.x1) / 2,
      dw = Math.min(3, W - 2),
      Zf = b.d / 2;
    base(b, mb, lod, {
      hex: s.g,
      mat: s.gm,
      gate: [cx - dw / 2 - 0.3, cx + dw / 2 + 0.3],
      car: true,
      maxDepth: 5,
      face: q.z1,
    });
    const Y = lod > 1 ? -b.drop : 0,
      face = (y0, y1, hex, fs) => mb.use(hex, s.mat).box(q.x0, y0, q.z0, q.x1, y1, q.z1, fs);
    const cut = s.style === 1 ? H * 0.72 : s.style === 2 ? 5.2 : 0,
      c2 = mixHex(s.wall, s.acc, s.style === 1 ? 0.55 : 0.3);
    if (cut) {
      face(Y, cut, s.style === 1 ? s.wall : c2, 'xXzZ');
      face(cut, H, s.style === 1 ? c2 : s.wall, 'xXzZ');
    } else face(Y, H, s.wall, 'xXzZ');
    if (lod > 1) {
      mb.use(s.roof, M.ROOF_FLAT).box(q.x0, H, q.z0, q.x1, H, q.z1, 'Y');
      mb.sign('s', 0, cx, H - W * 0.45 - 0.6, q.z1 + 0.32, W * 0.6, W * 0.6);
      return;
    }
    const o = lod ? 0.12 : 0.03;
    parapet(mb, q, H, { kind: 'coping', h: 0.7, hex: s.wall }, lod);
    const ps = W * 0.56,
      py = H - 0.9 - ps / 2;
    mb.sign('s', 0, cx, py, q.z1 + o + 0.05, ps, ps);
    mb.sign('s', 0, cx, py, q.z0 - o - 0.05, ps, ps, Math.PI);
    if (s.style === 0) {
      mb.use(s.acc, M.PLAIN);
      for (const x of [q.x0 + 0.5, q.x1 - 0.9]) mb.box(x, 5.2, q.z1, x + 0.4, H - 1, q.z1 + o + 0.02, 'xXyYZ');
    } else if (s.style === 3)
      for (let k = 0; k < 4; k++)
        mb.use(mixHex(s.acc, 0xffffff, k * 0.22), M.PLAIN).box(
          q.x0 + 0.5,
          6 + k * 1.1,
          q.z1,
          q.x1 - 0.5,
          6.6 + k * 1.1,
          q.z1 + o + 0.02,
          'xXyYZ',
        );
    if (H > 18)
      for (const k of 'lr')
        onSide(mb, q, k, (L) =>
          blindLife(
            mb,
            {
              seed: b.seed + (k === 'l' ? 11 : 23),
              x0: 0.5,
              x1: L - 0.5,
              y0: 6.6,
              y1: H - 1.2,
              fh: 6,
              hex: s.wall,
              lift: 0.08,
              avoid: [6, 12, 18, 24, 30, 36, 42].flatMap((y) => [y, y + 0.12]),
            },
            lod,
          ),
        );
    if (!lod) {
      mb.use(PALE, M.PLAIN);
      for (let y = 6; y < H - 1; y += 6)
        for (const x of [q.x0, q.x1])
          mb.box(
            x - (x === q.x0 ? 0.05 : 0),
            y,
            q.z0 + 0.3,
            x + (x === q.x1 ? 0.05 : 0),
            y + 0.12,
            q.z1 - 0.3,
            x === q.x0 ? 'xyYzZ' : 'XyYzZ',
          );
      at(mb, cx, 0, q.z1, 0, () => {
        mb.use(s.acc, M.PLAIN)
          .box(-dw / 2 - 0.35, 0, 0, -dw / 2, 3.1, 0.35, 'xXYZ')
          .box(dw / 2, 0, 0, dw / 2 + 0.35, 3.1, 0.35, 'xXYZ')
          .box(-dw / 2, 2.65, 0, dw / 2, 3.1, 0.35, 'yYZ');
        mb.facade(-dw / 2, 0.04, dw / 2, 0.04, 0, 2.65, M.SHUTTER, dw, 2.65, 0xd9e0e4);
        print(mb, cell.word(wordIndex('入口 IN')), 0, 2.88, 1.5, 0.36, 0.38);
        mb.use(0xe9ecee, M.METAL_PANEL).box(dw / 2 + 0.5, 0.9, 0, dw / 2 + 0.85, 1.5, 0.14, 'xXyYZ');
      });
      mb.use(0xe6b93a, M.PLAIN);
      paint(mb, frame(cx - 1.35, q.z1 + 0.4, cx + 1.35, Math.min(Zf - 0.2, q.z1 + 5.4), 0.1), YEL);
      onSide(mb, q, 'b', (L) => ladder(mb, L * 0.8, 2.2, H + 0.6, 0, { cage: true }, lod));
      lampWall(mb, cx - dw / 2 - 0.9, 3, q.z1, 'arm', {}, lod);
      const by = Math.min(5.6, H * 0.4);
      if (Zf - q.z1 < 1.2) {
        mb.use(s.acc, M.PLAIN).cbox(q.x1 - 0.5, by, q.z1 + 0.45, 0.24, 2.9, 0.75, 'xXyYzZ');
        for (const e of [1, -1]) mb.sign('s', 1, q.x1 - 0.5 + e * 0.15, by + 2.45, q.z1 + 0.45, 0.72, 0.72, e * H90);
      }
    }
    const P = new Plot(b, 0.4);
    P.hold(q.x0 - 0.4, q.z0 - 0.4, q.x1 + 0.4, Zf);
    if (b.w > 13) {
      const x0 = s.side > 0 ? -b.w / 2 + 0.5 : q.x1 + 0.6,
        x1 = s.side > 0 ? q.x0 - 0.6 : b.w / 2 - 0.5,
        n = Math.floor((x1 - x0) / 2.6);
      if (n > 0)
        row(
          mb,
          lod,
          r,
          P,
          { x: x0, z: Math.max(-b.d / 2 + 0.5, Zf - 6), yaw: 0, n, w: (x1 - x0) / n, l: 5 },
          { fill: 0.7, nums: true },
        );
      if (b.d > 13) {
        const zb = -b.d / 2 + 0.5,
          dd = Math.min(5, b.d - 7.4),
          g = { x0, x1, z0: zb, z1: zb + dd };
        hut(mb, lod, g, 3.1, { hex: s.wall, mat: M.METAL_PANEL, over: 0.12 });
        if (!lod) {
          onSide(mb, g, 'f', (L) => {
            door(mb, 0.8, 0, 0, 0.9, 2.1, { kind: 'flat', hex: s.acc }, lod);
            if (L > 4) windowGeo(mb, L - 1.6, 1, 0, 1.6, 1.2, {}, lod);
          });
          acUnit(mb, x0 + 0.9, 3.3, zb + 1, { foot: true }, lod);
        }
      }
    } else if (b.d > 17) {
      const g = { x0: q.x0, x1: q.x1, z0: -b.d / 2 + 0.5, z1: q.z0 - 1.2 };
      if (g.z1 - g.z0 > 2.4) {
        hut(mb, lod, g, 4.2, { hex: s.wall, mat: M.METAL_PANEL, over: 0.12 });
        if (!lod) onSide(mb, g, 'r', (L) => vent(mb, L / 2, 2.6, 0, { kind: 'grille', w: 0.8 }, lod));
      }
    }
  },
  sil: (b, s) => {
    const q = towerBox(b, s);
    return [[(q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2, q.x1 - q.x0, q.z1 - q.z0, 0, b.floors * b.floorH + 1.2]];
  },
});

// ================================================================================================ empty lots (use 'vacant')
const VC = { use: 'vacant', w: [5, 30], d: [8, 30] };
/** For-sale board of an estate agent. */
function saleBoard(mb, lod, r, hex) {
  const w = r.f(1.5, 2.1),
    area = r.i(48, 390),
    tel = `0${r.i(3, 8)}-${r.i(1000, 9999)}`;
  board(
    mb,
    lod,
    w,
    1.3,
    0.75,
    WHITE,
    () => {
      mb.use(hex, M.PLAIN).box(-w / 2 + 0.04, 0.86, 0, w / 2 - 0.04, 1.26, 0, 'Z');
      const word = r.pick(['住宅地', '空地', '房地产']);
      mb.use(WHITE, M.PLAIN);
      const X = -w / 2 + 0.36;
      mb.box(X - 0.12, 0.92, 0.022, X + 0.12, 1.06, 0.022, 'Z');
      mb.tri([X - 0.18, 1.06, 0.022], [X + 0.18, 1.06, 0.022], [X, 1.2, 0.022]);
      letters(mb, word, X + 0.24 + word.length * 0.15, 1.06, 0.29, 0.022);
      digits(mb, area + 'm', 0, 0.64, 0.34, 2, 0.004 + 0.02);
      digits(mb, tel, 0, 0.24, 0.26, 2, 0.024);
    },
    WOOD,
  );
}
const planVac = (b, rng) => ({
  g: vary(rng, rng.pick([0xb8cf8c, 0xc3bd94, 0xa9cc80, 0xc9b996]), 0.05),
  gm: M.GRASS,
  v: rng.next(),
  v2: rng.next(),
  side: rng.sign(),
  acc: rng.pick(OPER),
});
const weedy = A({
  ...VC,
  id: 'open_vacant_weeds',
  zh: '杂草空地',
  zones: { ...EVERY, core: 0.4, old: 1.6, land: 1 },
  plan: planVac,
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      gr = { x0: -X, z0: D - Math.min(2.6, b.d * 0.2), x1: X, z1: D, hex: 0xc9bfa6, mat: M.SOIL },
      sp = {
        x0: -X * r.f(0.2, 0.8),
        z0: -D * r.f(0.1, 0.7),
        x1: X * r.f(0.1, 0.7),
        z1: D * r.f(-0.05, 0.3),
        hex: 0xbfae8c,
        mat: M.SOIL,
      };
    base(b, mb, lod, { hex: s.g, mat: s.gm, yards: [gr, sp] });
    const P = new Plot(b, 0.5);
    if (s.v < 0.75) {
      const k = s.v2 < 0.4 ? 'pipe' : s.v2 < 0.75 ? 'mesh' : 'wood';
      front(
        b,
        mb,
        lod,
        { kind: k, h: k === 'pipe' ? 0.8 : 1.4, hex: k === 'wood' ? 0xb7a58c : 0xc9d2d8 },
        s.v < 0.35 ? [[0.3, 1.5]] : [],
      );
    }
    if (s.v2 > 0.35) fenceLot(mb, b, { kind: s.v > 0.5 ? 'block' : 'mesh', h: 1.5, sides: 'rbl', piers: false }, lod);
    const sx = s.side * (X - 1.6);
    if (b.w > 5.6) {
      P.take(sx, D - 1.3, 2.3, 0.6);
      at(mb, sx, 0, D - 1.3, -s.side * 0.12, () => saleBoard(mb, lod, R(b, 5), s.acc));
    }
    const p = b.w > 8 && P.find(r, 4.4, 4.4, { z1: D * 0.5 });
    if (p)
      tree(b, mb, lod, r.pick(['tree_round_s', 'tree_pine', 'tree_sakura', 'tree_camphor']), p.x, p.z, 0.55, r.f(0, 6));
    if (lod) {
      for (let i = 0; i < Math.min(4, b.w / 3); i++)
        shrub(
          mb,
          -X + (b.w * (i + 0.5)) / Math.min(4, Math.ceil(b.w / 3)),
          lod > 1 ? G2 : 0,
          r.f(-D + 1, D * 0.4),
          0.8,
          r,
          1,
        );
      return;
    }
    const n = Math.min(110, 24 + (b.w * b.d) / 4);
    weeds(mb, r, -X + 0.5, -D + 0.5, X - 0.5, D - 1.8, n * 0.8, { tall: 0.8 });
    weeds(mb, r, -X + 0.4, -D + 0.4, X - 0.4, -D + 1.6, n * 0.25, { tall: 1.5, hex: [0xc7c98a, 0x9cc86a, 0xd9cf9a] });
    for (let i = 0; i < b.w / 4; i++) {
      const q = P.find(r, 1.4, 1.4, {});
      if (q) shrub(mb, q.x, 0, q.z, r.f(0.4, 0.8), r, 0);
    }
    const j = P.find(r, 2.2, 0.9, { edge: true, turn: true });
    if (j) prop(mb, r.pick(['crates', 'trash_pile', 'cones', 'crates_b']), j.x, 0, j.z, j.yaw);
  },
});
const devLot = A({
  ...VC,
  id: 'open_vacant_plot',
  zh: '待建整地',
  zones: { ...EVERY, core: 1.2, mix: 1.2, old: 0.7, land: 0.2 },
  plan: (b, rng) => ({
    ...planVac(b, rng),
    g: vary(rng, rng.pick([0xcfc7b5, 0xd3cfc4, 0xbdb7a8, 0xc7b591]), 0.04),
    gm: M.GRAVEL,
  }),
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      two = b.w > 14 && s.v2 < 0.6;
    base(b, mb, lod, { hex: s.g, mat: s.gm });
    if (!lod) {
      mb.use(0x8f97a3, M.PLAIN);
      const pegs = [
        [-X + 0.9, D - 0.6],
        [X - 0.9, D - 0.6],
        [X - 0.9, -D + 0.9],
        [-X + 0.9, -D + 0.9],
        ...(two
          ? [
              [0, D - 0.6],
              [0, -D + 0.9],
            ]
          : []),
      ];
      for (const [x, z] of pegs) {
        mb.use(0xd9583f, M.PLAIN).cbox(x, 0, z, 0.07, 0.6, 0.07);
      }
      mb.use(YEL, M.PLAIN);
      const rope = (a, c) => mb.beam([a[0], 0.5, a[1]], [c[0], 0.5, c[1]], 0.02, 0.02, false);
      rope(pegs[0], pegs[1]);
      rope(pegs[1], pegs[2]);
      rope(pegs[2], pegs[3]);
      rope(pegs[3], pegs[0]);
      if (two) rope(pegs[4], pegs[5]);
    }
    // concrete kerb of a prepared building plot, water meter, dirt heap
    fenceLot(mb, b, { kind: 'block', h: s.v < 0.5 ? 0.6 : 1.2, sides: 'rbl', piers: false }, lod);
    const bw = Math.min(5.5, b.w - 2.4),
      bh = bw * 0.62,
      x = -s.side * (X - bw / 2 - 1),
      z = D - 1.4;
    if (lod < 2)
      at(mb, x, 0, z, 0, () => {
        const t = lod ? 0.12 : 0.05,
          y = 0.7;
        mb.use(0xe9f3fa, M.PLAIN).box(-bw / 2, y, -t, bw / 2, y + bh, t, 'xXyYzZ');
        if (lod) return;
        mb.use(STEEL, M.PLAIN);
        for (const e of [-1, 1]) {
          mb.cbox(e * (bw / 2 - 0.3), 0, -0.14, 0.1, y + bh * 0.9, 0.1, 'xXYzZ');
          mb.beam([e * (bw / 2 - 0.3), 0, -1.0], [e * (bw / 2 - 0.3), y + bh * 0.6, -0.18], 0.06, 0.06, false);
        }
        const Z0 = t + 0.022,
          art = R(b, 9),
          pic = (x0, y0, x1, y1, hex, k = 0) =>
            mb.use(hex, M.PLAIN).box(x0, y + y0, Z0 + k * 0.022, x1, y + y1, Z0 + k * 0.022, 'Z'),
          w2 = bw / 2 - 0.12;
        pic(-w2, bh * 0.3, w2, bh - 0.12, 0x9fd0f0);
        pic(-w2, bh * 0.3, w2, bh * 0.4, 0x9dcf76, 1);
        let px = -w2 * 0.75;
        const n = art.i(2, 4);
        for (let i = 0; i < n; i++) {
          const w = (w2 * 1.5) / n,
            h = bh * art.f(0.22, 0.5);
          pic(px + 0.05, bh * 0.4, px + w - 0.05, bh * 0.4 + h, [0xf8f6f0, 0xd8e2ea, 0xf2e4d0][i % 3], 1);
          for (let k = 0; k < 3; k++)
            pic(
              px + w * 0.2,
              bh * 0.4 + h * (0.2 + k * 0.26),
              px + w * 0.8,
              bh * 0.4 + h * (0.32 + k * 0.26),
              0x7fb2e0,
              2,
            );
          px += w;
        }
        mb.sign(
          'h',
          art.i(60, 79),
          0,
          y + bh * 0.16,
          Z0,
          Math.min(bw - 0.4, bh * 0.9),
          Math.min(bw - 0.4, bh * 0.9) / 4,
        );
      });
    const P = new Plot(b, 1);
    P.hold(x - bw / 2 - 0.2, D - 3, x + bw / 2 + 0.2, D);
    if (b.w > 7 && s.v < 0.6) {
      const q = P.find(r, 3, 2.4, {});
      if (q && lod < 2) mb.use(0xb79a72, M.SOIL).cyl(q.x, 0, q.z, 1.5, r.f(0.7, 1.2), lod ? 6 : 9, { r1: 0.25 });
    }
    if (!lod) {
      const q = P.find(r, 1.5, 1.2, { edge: true });
      if (q) {
        mb.use(0x7d8894, M.CONCRETE).cbox(q.x, 0, q.z, 1.2, 0.5, 0.3).cbox(q.x, 0.5, q.z, 0.8, 0.25, 0.3);
      }
      weeds(mb, r, -X + 0.5, -D + 0.5, X - 0.5, D - 2, 14);
      const c = P.find(r, 2.7, 0.6, {});
      if (c) prop(mb, r.pick(['cones', 'road_barrier']), c.x, 0, c.z, 0);
      if (s.v > 0.6 && b.w > 9) {
        const t = P.find(r, 2.4, 4.4, {});
        if (t) prop(mb, 'truck_kei', t.x, 0, t.z, r.f(-0.3, 0.3));
      }
    }
  },
});
const ruin = A({
  ...VC,
  id: 'open_vacant_ruin',
  zh: '拆除后的旧宅基',
  zones: { core: 0.3, mix: 0.7, home: 1, tower: 0.4, old: 1.6, hill: 1.2, work: 1, pub: 0.4, land: 1.5 },
  plan: (b, rng) => ({ ...planVac(b, rng), pool: rng.chance(0.4), wall: undefined }),
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      gx = s.side * Math.min(X * 0.4, X - 1.5),
      f = { x0: -X + r.f(0.9, 1.4), x1: X - r.f(0.9, 1.6), z0: -D + r.f(0.9, 2), z1: D - r.f(2.2, 3.4) };
    base(b, mb, lod, {
      hex: s.g,
      mat: s.gm,
      gate: [gx - 0.8, gx + 0.8],
      yards: [{ x0: gx - 0.8, x1: gx + 0.8, z0: f.z1, z1: D, kind: 'stone' }],
    });
    front(b, mb, lod, { kind: s.v < 0.5 ? 'block' : 'stone', h: s.v < 0.5 ? 1.3 : 0.9, piers: true }, [
      [gx - 0.95, gx + 0.95],
    ]);
    if (lod < 2) {
      const h = lod ? 0.25 : 0.22;
      mb.use(0xcfd3d0, M.WALL_STAIN).box(f.x0, 0, f.z0, f.x1, h, f.z1, 'xXYzZ');
    }
    if (!lod) {
      const w = f.x1 - f.x0,
        d = f.z1 - f.z0;
      mb.use(0xb9bfc0, M.WALL_STAIN);
      for (const [x0, z0, x1, z1] of [
        [f.x0 + 0.1, f.z0 + 0.1, f.x0 + w * 0.6, f.z0 + 0.25],
        [f.x0 + 0.1, f.z0 + 0.25, f.x0 + 0.25, f.z0 + d * 0.8],
        [f.x0 + w * 0.55, f.z0 + 0.4, f.x0 + w * 0.55 + 0.14, f.z0 + d * 0.5],
      ])
        mb.box(x0, 0.22, z0, x1, 0.22 + r.f(0.25, 0.8), z1, 'xXYzZ'); // stubs of walls, tiled bathroom floor, front steps
      const bx = f.x0 + w * 0.6 + 0.25,
        bz = f.z0 + d * 0.55;
      mb.use(0x9fd0d8, M.TILE_SMALL).box(
        bx,
        0.22,
        bz,
        Math.min(f.x1 - 0.2, bx + 1.7),
        0.26,
        Math.min(f.z1 - 0.3, bz + 1.6),
        'xXYzZ',
      );
      mb.use(0xd9d7d0, M.STONE).box(gx - 0.7, 0, f.z1, gx + 0.7, 0.12, f.z1 + 0.5, 'xXYZ');
      weeds(mb, r, -X + 0.5, -D + 0.4, X - 0.5, f.z0 - 0.1, 14, { tall: 1.1 });
      if (w * d > 60) {
        const box = (u0, v0, u1, v1, hex, mat, y) =>
          mb.use(hex, mat).box(f.x0 + w * u0, 0.22, f.z0 + d * v0, f.x0 + w * u1, y, f.z0 + d * v1, 'xXYzZ');
        box(0.06, 0.1, 0.5, 0.34, 0xc9a47c, M.WOOD, 0.26);
        box(0.12, 0.4, 0.34, 0.62, 0xe3c9b4, M.TILE_SMALL, 0.26);
        box(0.72, 0.08, 0.735, 0.44, 0xb9bfc0, M.WALL_STAIN, 0.9);
        box(0.75, 0.42, 0.96, 0.44, 0xb9bfc0, M.WALL_STAIN, 0.6);
        for (let i = 0; i < 14; i++) {
          const h = r.f(0.12, 0.4);
          mb.push()
            .translate(f.x0 + w * r.f(0.36, 0.52), 0.22, f.z0 + d * r.f(0.6, 0.78))
            .rotateY((i + r.f(0, 0.25)) * 0.112)
            .rotateX(tilt((((i * 5) % 14) + r.f(0.41, 0.59)) * 0.047 - 0.33));
          mb.use(r.pick([0xb9bfc0, 0xb5614c, 0xc9a47c, 0xd9d7d0]), M.WALL_STAIN).cbox(
            0,
            -0.05,
            0,
            r.f(0.3, 1),
            h,
            r.f(0.25, 0.6),
            'xXYzZ',
          );
          mb.pop();
        }
      }
      at(mb, 0, 0.22, 0, 0, () =>
        weeds(mb, r, f.x0 + 0.3, f.z0 + d * 0.8, f.x1 - 0.3, f.z1 - 0.2, Math.min(24, w * d * 0.07), { tall: 0.6 }),
      );
      weeds(mb, r, -X + 0.4, f.z1 + 0.6, gx - 1, D - 0.5, 10, { tall: 0.7 });
      weeds(mb, r, gx + 1, f.z1 + 0.6, X - 0.4, D - 0.5, 10, { tall: 0.7 });
      mb.use(YEL, M.PLAIN);
      mb.beam([gx - 0.8, 0.8, D - 0.22], [gx + 0.8, 0.8, D - 0.22], 0.03, 0.03, false);
      for (let i = 0; i < 3; i++)
        shrub(
          mb,
          f.x0 + 0.6 + ((w - 1.2) * (i + r.f(0.28, 0.72))) / 3,
          0.2,
          r.f(f.z0 + d * 0.82, f.z1 - 0.4),
          r.f(0.25, 0.5),
          r,
          0,
        );
    }
    if (b.w > 7.5)
      tree(
        b,
        mb,
        lod,
        s.v2 < 0.35 ? 'tree_pine' : s.v2 < 0.7 ? 'tree_sakura' : 'tree_round_s',
        -s.side * (X - 1.6),
        D - 1.5,
        0.5,
        r.f(0, 6),
      );
    if (s.pool && b.w > 9) {
      const q = { x0: -s.side * (X - 3.4) - 1.1, z0: f.z1 + 0.35 };
      if (!lod && q.x0 + 2.4 < gx - 1 === s.side > 0) prop(mb, 'crates', q.x0 + 1, 0, D - 0.9, 0);
    }
    if (b.w > 6)
      at(mb, gx - s.side * 2.1, 0, D - 0.75, 0, () => {
        if (Math.abs(gx - s.side * 2.1) < X - 1.2 && s.v < 0.55) saleBoard(mb, lod, R(b, 5), s.acc);
      });
  },
});
const bloom = A({
  ...VC,
  id: 'open_vacant_bloom',
  zh: '邻里花田空地',
  zones: { core: 0.3, mix: 0.7, home: 1, tower: 1, old: 0.8, hill: 1, work: 0.2, pub: 1, land: 0.6 },
  plan: (b, rng) => ({
    ...planVac(b, rng),
    g: vary(rng, 0xa6d27c, 0.04),
    hue: rng.pick([
      [0xf2a9c0, 0xf7c6d6, WHITE],
      [0xf6d84a, 0xf2b33c, 0xf8efb0],
      [0xb58be0, 0xd3b8ee, WHITE],
      [0xe5522f, 0xf2b33c, 0xf7c6d6],
      [0x8fa8e8, 0xc3d2f6, WHITE],
    ]),
  }),
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      pw = Math.min(1.4, b.w * 0.22),
      px = b.w > 9 ? s.side * X * 0.25 : 0,
      path = [{ x0: px - pw / 2, x1: px + pw / 2, z0: -D + 1.6, z1: D, hex: 0xd9c9a4, mat: M.SAND }],
      m = 0.6,
      z0 = -D + 0.6,
      z1 = D - 1.1;
    const beds = [];
    for (const [a, c] of [
      [-X + m, px - pw / 2 - 0.3],
      [px + pw / 2 + 0.3, X - m],
    ]) {
      if (c - a < 1) continue;
      const n = Math.max(1, Math.round((z1 - z0) / 3.4));
      for (let i = 0; i < n; i++)
        beds.push({ x0: a, x1: c, z0: z0 + ((z1 - z0) * i) / n + 0.25, z1: z0 + ((z1 - z0) * (i + 1)) / n - 0.25 });
    }
    base(b, mb, lod, {
      hex: s.g,
      mat: M.GRASS,
      gate: [px - pw / 2, px + pw / 2],
      maxDepth: 2,
      yards: [
        ...path,
        ...beds.map((q, i) => ({ ...q, hex: lod ? s.hue[i % 3] : 0x9b7f5e, mat: lod ? M.LEAVES : M.SOIL })),
      ],
    });
    if (!lod)
      beds.forEach((q, i) => {
        if (i === 1 && q.x1 - q.x0 > 1.9) {
          prop(mb, 'bench', (q.x0 + q.x1) / 2, 0, (q.z0 + q.z1) / 2, px > (q.x0 + q.x1) / 2 ? H90 : -H90);
          return;
        }
        const c = s.hue[i % 3],
          n = clamp(Math.round((q.x1 - q.x0) * (q.z1 - q.z0) * 1.3), 4, 16);
        for (let k = 0; k < n; k++) {
          const x = r.f(q.x0 + 0.3, q.x1 - 0.3),
            z = r.f(q.z0 + 0.3, q.z1 - 0.3),
            h = r.f(0.25, 0.7),
            a = r.f(0, 6);
          mb.use(0x6fae5c, M.LEAVES).cyl(x, 0, z, 0.1, h, 4, { r1: 0.24, cap: false, a0: a, a1: a + TAU });
          mb.use(c, M.LEAVES).cyl(x, h, z, 0.26, 0.16, 5, { r1: 0.12, a0: a, a1: a + TAU });
        }
      });
    front(
      b,
      mb,
      lod,
      { kind: s.v < 0.5 ? 'picket' : 'bamboo', h: 0.8 },
      [[px - pw / 2, px + pw / 2]],
      s.v2 < 0.5 ? 0.7 : 0.2,
    );
    fenceLot(mb, b, { kind: s.v2 < 0.5 ? 'hedge' : 'wood', h: 1.2, sides: 'rbl', inset: s.v2 < 0.5 ? 0.4 : 0.2 }, lod);
    if (!lod) {
      person(mb, lod, r, px, -D + 3);
      if (b.w > 7) prop(mb, 'planter_tub', px + pw / 2 + 0.6, 0, D - 0.75, 0);
      at(mb, px - pw / 2 - 0.75, 0, D - 0.75, 0, () =>
        board(mb, lod, 0.8, 0.5, 0.7, WOOD, () => name(mb, '花园', 0, 0.25, 0.3, 0), WOOD),
      );
    }
  },
});

// ================================================================================================ filling stations (use 'gas')
const GS = { use: 'gas', w: [20, 35], d: [18, 32], floorH: 5 };
/** Tall price mast. */
function priceMast(mb, lod, r, h, hex, w = 2) {
  if (lod > 1) {
    mb.use(hex, M.PLAIN).cbox(0, h - 4.2, 0, w, 4.2, 0.5, 'xXyYzZ');
    mb.use(STEEL, M.PLAIN).cbox(0, G2, 0, 0.4, h - 4.5, 0.4, 'xXzZ');
    return;
  }
  const o = lod ? 0.12 : 0.03;
  mb.use(PALE, M.CONCRETE).cbox(0, 0, 0, w * 0.9, 0.3, 0.8, 'xXYzZ');
  mb.use(STEEL, M.PLAIN);
  for (const s of [-1, 1]) mb.cbox(s * w * 0.3, 0.3, 0, 0.18, h - 4.5, 0.18, 'xXzZ');
  mb.use(hex, M.PLAIN).cbox(0, h - 4.2, 0, w, 4.2, 0.44, 'xXyYzZ');
  const L = [r.i(142, 189), r.i(152, 199), r.i(118, 148)];
  for (const e of [0, Math.PI])
    at(mb, 0, h - 4.2, 0, e, () => {
      mb.use(0x2c3f63, M.PLAIN).box(-w / 2 + 0.12, 0.15, 0.22 + o, w / 2 - 0.12, 2.85, 0.22 + o, 'Z');
      mb.sign('h', 121, 0, 3.52, 0.22 + o + 0.03, w - 0.16, (w - 0.16) / 3.4);
      if (lod) return;
      L.forEach((v, i) => {
        mb.use([RED, YEL, 0x3f9a78][i], M.PLAIN).box(
          -w / 2 + 0.2,
          2.0 - i * 0.88,
          0.275,
          -w / 2 + 0.5,
          2.6 - i * 0.88,
          0.275,
          'Z',
        );
        digits(mb, v, 0.22, 2.3 - i * 0.88, 0.62, 2, 0.275);
      });
    });
}
/** Pump island along x, length L, n pumps. */
function island(mb, lod, L, n, hex) {
  if (lod > 1) return;
  const p = (x) => {
    mb.use(0xf4f4f0, M.PLAIN).cbox(x, 0.18, 0, 0.78, 1.5, 0.5);
    if (lod) return;
    mb.use(hex, M.PLAIN).cbox(x, 1.68, 0, 0.84, 0.34, 0.54, 'xXyYzZ');
    for (const s of [1, -1]) {
      mb.use(0x2c3f63, M.PLAIN).box(x - 0.28, 1.2, s * 0.27, x + 0.28, 1.52, s * 0.27, s > 0 ? 'Z' : 'z');
      [RED, YEL, 0x3f9a78].forEach((c, i) =>
        mb
          .use(c, M.PLAIN)
          .box(
            x - 0.27 + i * 0.2,
            0.75,
            s > 0 ? 0.25 : -0.33,
            x - 0.13 + i * 0.2,
            1.02,
            s > 0 ? 0.33 : -0.25,
            s > 0 ? 'xXyYZ' : 'xXyYz',
          ),
      );
      mb.use(DARK, M.PLAIN);
      mb.tube(
        [
          [x + s * 0.2, 0.8, s * 0.33],
          [x + s * 0.32, 0.4, s * 0.42],
          [x + s * 0.43, 0.9, s * 0.3],
          [x + s * 0.41, 1.66, s * 0.16],
        ],
        0.02,
        3,
      );
    }
  };
  mb.use(PALE, M.CONCRETE).cbox(0, 0, 0, L, 0.18, 1.1);
  for (let i = 0; i < n; i++) p((i - (n - 1) / 2) * Math.min(3.2, (L - 1.6) / Math.max(1, n - 1 || 1)));
  if (lod) return;
  mb.use(YEL, M.PLAIN);
  for (const s of [-1, 1])
    mb.tube(
      [
        [s * (L / 2 - 0.12), 0.18, -0.4],
        [s * (L / 2 - 0.12), 0.95, -0.4],
        [s * (L / 2 - 0.12), 0.95, 0.4],
        [s * (L / 2 - 0.12), 0.18, 0.4],
      ],
      0.05,
      5,
    );
  mb.use(0x3f7fc4, M.PLAIN).cbox(L / 2 - 0.55, 0.18, 0, 0.4, 0.7, 0.4);
}
function gasStation(kind) {
  return (b, mb, lod, s) => {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      sg = s.side,
      bh = kind === 'old' ? 7 : 3.7,
      bd = clamp(b.d * 0.27, 5, 8),
      bz0 = -D + 0.9,
      bz1 = bz0 + bd,
      bw = b.w * (kind === 'self' ? 0.42 : 0.56),
      kx0 = sg > 0 ? -X + 0.9 : X - 0.9 - bw,
      K = { x0: kx0, x1: kx0 + bw, z0: bz0, z1: bz1 },
      cz1 = D - 2.2,
      cz0 = Math.max(bz1 + (kind === 'old' ? 0 : 1.2), cz1 - clamp(b.d * 0.48, 7, 13)),
      cw = b.w * (kind === 'old' ? 0.6 : 0.68),
      cx = -sg * (kind === 'old' ? b.w * 0.1 : 0) + sg * 0.4,
      H = 5.1,
      up2 = lod > 1 ? G2 : 0,
      mast = [sg * (X - 1.5), D - 1.1];
    const kerb = b.w * 0.24,
      ap = 0xc2c8cc;
    base(b, mb, lod, {
      hex: s.g,
      mat: M.CONCRETE,
      gate: [-X + 0.4, X - 0.4],
      car: true,
      maxDepth: 4,
      yards: [{ x0: cx - cw / 2, x1: cx + cw / 2, z0: cz0, z1: cz1, hex: mixHex(ap, s.acc, 0.1), mat: M.CONCRETE }],
    });
    mb.use(s.wall, M.PLASTER);
    if (lod < 2) {
      mb.use(0xe6e6e0, M.CONCRETE);
      strip(
        mb,
        [
          [-X + 0.25, D * 0.35],
          [-X + 0.25, -D + 0.25],
          [X - 0.25, -D + 0.25],
          [X - 0.25, D * 0.35],
        ],
        0.18,
        0,
        2.1,
      );
      mb.use(s.acc, M.PLAIN);
      if (!lod)
        strip(
          mb,
          [
            [-X + 0.36, D * 0.35 - 0.1],
            [-X + 0.36, -D + 0.36],
            [X - 0.36, -D + 0.36],
            [X - 0.36, D * 0.35 - 0.1],
          ],
          0.02,
          1.5,
          1.8,
          { bottom: true },
        );
    }
    // canopy
    const nx = cw > 17 ? 2 : 1,
      rowsN = cz1 - cz0 > 11 ? 2 : 1,
      zc = (cz0 + cz1) / 2,
      isl = [];
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < rowsN; j++) isl.push([cx + (i - (nx - 1) / 2) * (cw / 2), zc + (j - (rowsN - 1) / 2) * 5.6]);
    const C = { x0: cx - cw / 2, x1: cx + cw / 2, z0: cz0, z1: cz1 },
      th = 0.85;
    if (kind === 'self') {
      mb.use(0xf4f6f6, M.METAL_PANEL);
      const n = lod ? 4 : 10,
        Pp = (t) => [C.x0 + cw * t, H + up2 + 0.5 + 1.1 * Math.abs(Math.sin(t * TAU * (nx === 2 ? 1 : 0.5)))];
      for (let i = 0; i < n; i++) {
        const a = Pp(i / n),
          e = Pp((i + 1) / n);
        mb.quad([a[0], a[1], cz1], [e[0], e[1], cz1], [e[0], e[1], cz0], [a[0], a[1], cz0]);
        if (lod < 2) {
          mb.quad(
            [a[0], a[1] - 0.45, cz0],
            [e[0], e[1] - 0.45, cz0],
            [e[0], e[1] - 0.45, cz1],
            [a[0], a[1] - 0.45, cz1],
          );
          mb.quad([a[0], a[1] - 0.45, cz1], [e[0], e[1] - 0.45, cz1], [e[0], e[1], cz1], [a[0], a[1], cz1]);
          mb.quad([e[0], e[1] - 0.45, cz0], [a[0], a[1] - 0.45, cz0], [a[0], a[1], cz0], [e[0], e[1], cz0]);
        }
      }
      const y0 = Pp(0)[1],
        y1 = Pp(1)[1];
      if (lod < 2) mb.box(C.x0, y0 - 0.45, cz0, C.x0, y0, cz1, 'x').box(C.x1, y1 - 0.45, cz0, C.x1, y1, cz1, 'X');
    } else {
      mb.use(s.acc, M.METAL_PANEL).box(C.x0, H + up2, C.z0, C.x1, H + up2 + th, C.z1, 'xXzZ');
      mb.use(0xc9d2d8, M.ROOF_METAL).box(
        C.x0,
        H + up2 + th - (lod ? 0 : 0.12),
        C.z0,
        C.x1,
        H + up2 + th - (lod ? 0 : 0.12),
        C.z1,
        'Y',
      );
      if (lod < 2) {
        mb.use(0xf4f6f6, M.PLAIN).box(C.x0, H, C.z0, C.x1, H, C.z1, 'y');
        const o = lod ? 0.1 : 0.03;
        mb.use(WHITE, M.PLAIN);
        strip(
          mb,
          outline({ x0: C.x0 - o - 0.01, x1: C.x1 + o + 0.01, z0: C.z0 - o - 0.01, z1: C.z1 + o + 0.01 }),
          0.02,
          H + 0.12,
          H + 0.3,
          { closed: true, bottom: true },
        );
        mb.sign('h', 121, cx - cw * 0.28, H + th * 0.66, C.z1 + o + 0.05, 1.9, 0.44);
      }
    }
    if (lod < 2) {
      const lamps = lod ? 0 : 1;
      for (const [x, z] of isl) {
        at(mb, x, 0, z, 0, () => island(mb, lod, 6.2, 2, s.acc));
        mb.use(0xf4f6f6, M.METAL_PANEL);
        const y = kind === 'self' ? H + 0.05 : H;
        for (const e of cw > 14 && nx === 1 ? [-1, 1] : [0])
          mb.cbox(
            x + e * 2.75,
            0.18,
            z,
            0.42,
            y -
              0.18 +
              (kind === 'self'
                ? 1.1 * Math.abs(Math.sin(((x + e * 2.75 - C.x0) / cw) * TAU * (nx === 2 ? 1 : 0.5)))
                : 0),
            0.42,
            'xXzZ',
          );
        if (lamps && kind !== 'self')
          for (const u of [-1.9, 1.9])
            for (const v of [-1.7, 1.7])
              mb.use(0xfffaf0, M.EMISSIVE, 120).box(
                x + u - 0.45,
                H - 0.03,
                z + v - 0.3,
                x + u + 0.45,
                H - 0.03,
                z + v + 0.3,
                'y',
              );
        for (const v of [-1, 1])
          if (r.chance(0.5))
            prop(mb, r.weighted(...MIXC), x + r.f(-0.8, 0.8), 0, z + v * 1.85, v > 0 ? H90 : -H90, 1, r.i(1, 999));
          else r.next();
      }
    }
    // building
    mb.setSeed(b.seed + 1);
    const Y = lod > 1 ? -b.drop : 0,
      shopW = kind === 'self' ? bw : bw * 0.5,
      bays = kind === 'self' ? 0 : Math.max(1, Math.floor((bw - shopW - 0.4) / 3.9)),
      sx0 = sg > 0 ? K.x0 : K.x1 - shopW,
      sx1 = sx0 + shopW,
      gx0 = sg > 0 ? sx1 : K.x0;
    if (lod) {
      mb.facadeBox(
        K.x0,
        K.z0,
        K.x1,
        K.z1,
        Y,
        bh,
        { f: kind === 'old' ? M.WIN_RIBBON : M.STORE_GLASS, b: M.PLASTER, l: M.PLASTER, r: M.PLASTER },
        3,
        bh,
        s.wall,
      );
      mb.use(0xc3ccd2, M.ROOF_FLAT).box(K.x0, bh, K.z0, K.x1, bh, K.z1, 'Y');
      if (lod < 2) {
        mb.use(s.acc, M.PLAIN).box(K.x0, bh - 0.8, K.z1, K.x1, bh, K.z1 + 0.15, 'xXyYZ');
      }
    } else {
      mb.use(s.wall, M.PLASTER).box(K.x0, 0, K.z0, K.x1, bh, K.z1, 'xXz');
      mb.box(K.x0, 3.1, K.z1, K.x1, bh, K.z1, 'Z');
      shopFront(
        mb,
        sx0,
        sx1,
        0,
        K.z1,
        3.1,
        { kind: 'glass', group: 'industry', front: 0, awning: false, goods: false },
        R(b, 3),
        lod,
      );
      if (bays) {
        const gw = bw - shopW;
        mb.use(s.wall, M.PLASTER);
        const m = (gw - bays * 3.5) / (bays + 1);
        for (let i = 0; i <= bays; i++) {
          const a = gx0 + i * (3.5 + m);
          mb.box(a, 0, K.z1, a + m, 3.1, K.z1, 'Z');
        }
        for (let i = 0; i < bays; i++) {
          const a = gx0 + m + i * (3.5 + m),
            op = i === 0;
          if (op) {
            mb.use(0xe3e8ec, M.TILE_SMALL)
              .box(a, 0, K.z0 + 0.4, a + 3.5, 3.1, K.z0 + 0.4, 'Z')
              .box(a, 0, K.z0 + 0.4, a, 3.1, K.z1, 'X')
              .box(a + 3.5, 0, K.z0 + 0.4, a + 3.5, 3.1, K.z1, 'x')
              .box(a, 3.1, K.z0 + 0.4, a + 3.5, 3.1, K.z1, 'y');
            mb.use(0xb5bcc2, M.CONCRETE).box(a, 0.03, K.z0 + 0.4, a + 3.5, 0.03, K.z1, 'Y');
            mb.use(s.acc, M.METAL_PANEL).cbox(a + 0.5, 0.03, K.z0 + 0.9, 0.7, 1.1, 0.5);
            prop(mb, 'car_compact', a + 1.75, bd > 5.5 ? 0.6 : 0.03, K.z1 - bd * 0.45, 0, 1, 5);
            mb.use(YEL, M.PLAIN);
            for (const e of [0.55, 2.95]) mb.cbox(a + e, 0.03, K.z1 - bd * 0.45, 0.16, 2.3, 0.3);
          } else {
            mb.use(s.wall, M.PLASTER)
              .box(a, 0, K.z1 - 0.1, a, 3.1, K.z1, 'X')
              .box(a + 3.5, 0, K.z1 - 0.1, a + 3.5, 3.1, K.z1, 'x')
              .box(a, 3.1, K.z1 - 0.1, a + 3.5, 3.1, K.z1, 'y');
            mb.facade(a, K.z1 - 0.1, a + 3.5, K.z1 - 0.1, 0, 3.1, M.SHUTTER, 3.5, 3.1, 0xd3dade);
          }
        }
      }
      if (kind === 'old') {
        for (let i = 0; i < Math.floor(bw / 3); i++)
          windowGeo(mb, K.x0 + (i + 0.5) * (bw / Math.floor(bw / 3)), 4.5, K.z1, 1.9, 1.3, { sill: true }, lod);
        onSide(mb, K, sg > 0 ? 'l' : 'r', (L) => {
          if (L > 5) acUnit(mb, L * 0.5, 4.2, 0, {}, lod);
        });
        fasciaSign(mb, (K.x0 + K.x1) / 2, 6.1, K.z1, Math.min(5, bw - 1), 0.8, { slot: 115 }, r, lod);
      } else {
        mb.use(s.acc, M.PLAIN).box(K.x0 + 0.1, 3.18, K.z1, K.x1 - 0.1, bh - 0.05, K.z1 + 0.12, 'xXyYZ');
      }
      parapet(mb, K, bh, { kind: 'coping', h: 0.4, hex: s.wall }, lod);
      for (let i = 0; i < 2; i++) acUnit(mb, K.x0 + 1.4 + i * 1.3, bh, K.z0 + 1.2, { foot: true }, lod);
    }
    // yard on the free side of the building: car wash or tyres, vents, tank lids
    const fx0 = sg > 0 ? K.x1 + 0.7 : -X + 0.8,
      fx1 = sg > 0 ? X - 0.8 : K.x0 - 0.7,
      fw = fx1 - fx0,
      fz0 = -D + 0.8;
    if (kind === 'self' && fw > 5) {
      const W = Math.min(4.6, fw),
        q = { x0: (fx0 + fx1) / 2 - W / 2, x1: (fx0 + fx1) / 2 + W / 2, z0: fz0, z1: Math.min(fz0 + 9, cz0 - 1.4) };
      mb.use(0xdfeaf2, M.METAL_PANEL);
      if (lod) {
        mb.box(q.x0, Y, q.z0, q.x1, 3.7, q.z1, 'xXYzZ');
      } else {
        mb.box(q.x0, 0, q.z0, q.x0 + 0.25, 3.3, q.z1, 'xXzZ').box(q.x1 - 0.25, 0, q.z0, q.x1, 3.3, q.z1, 'xXzZ');
        mb.use(s.acc, M.METAL_PANEL).box(q.x0 - 0.1, 3.3, q.z0 - 0.1, q.x1 + 0.1, 3.95, q.z1 + 0.1, 'xXyYzZ');
        mb.sign('s', 7, q.x1 - 0.7, 3.62, q.z1 + 0.13, 0.55, 0.55);
        print(mb, cell.word(wordIndex('入口 IN')), (q.x0 + q.x1) / 2 - 0.4, 3.62, 1.7, 0.42, q.z1 + 0.13);
        for (const x of [q.x0 + 0.62, q.x1 - 0.62])
          for (const z of [q.z0 + 1.6, q.z1 - 1.8])
            mb.use(x < (q.x0 + q.x1) / 2 ? 0x3f7fc4 : RED, M.LEAVES).cyl(x, 0.2, z, 0.36, 2.7, 8);
        prop(mb, 'car_suv', (q.x0 + q.x1) / 2, 0, q.z1 + 2.2 > cz0 ? q.z0 + 3.4 : q.z1 + 1.4, Math.PI, 1, 3);
      }
    } else if (!lod && fw > 1.6) {
      for (let i = 0; i < Math.min(4, fw / 1.0); i++)
        for (let k = 0; k < 4; k++)
          mb.use(k % 2 ? 0x4c5768 : 0x5b677a, M.PLAIN).cyl(fx0 + 0.5 + i * 0.85, k * 0.24, fz0 + 0.5, 0.34, 0.22, 8);
      if (fw > 6) prop(mb, 'car_sedan', fx0 + 1.6, 0, fz0 + 4, 0, 1, 9);
      if (fw > 3.4) prop(mb, 'vending_machine', fx1 - 0.9, 0, fz0 + 0.5, 0);
    }
    if (!lod) {
      mb.use(WHITE, M.PLAIN);
      const px = sg * (X - 0.75);
      for (let i = 0; i < 3; i++) {
        const z = -D * 0.15 - i * 0.35;
        mb.cyl(px, 0, z, 0.045, 4.2, 5);
        mb.cbox(px, 4.2, z, 0.2, 0.08, 0.2, 'xXyYzZ');
      }
      mb.use(0xe6b93a, M.PLAIN);
      for (let i = 0; i < 3; i++) mb.cyl(sg * (X - 2.4), 0, -D * 0.05 - i * 1.6, 0.34, 0.035, 10);
      person(mb, lod, r, cx - 1.6, zc + (rowsN > 1 ? 0 : 1.1), 0, ['person_worker']);
      const hx = -sg * (X - 0.9);
      if (kind !== 'old') nobori(mb, hx, 0, D - 3.2, { n: 3, yaw: H90, group: 'fun' }, r, lod);
    }
    if (lod < 2 && (b.front || 0) >= -0.3) {
      mb.use(PALE, M.CONCRETE);
      const kx = 0,
        z = D - 0.65;
      mb.cbox(kx, 0, z, kerb, 0.2, 0.7);
      if (!lod) prop(mb, 'planter_box', kx, 0.2, z, 0);
    }
    at(mb, mast[0], 0, mast[1], 0, () => priceMast(mb, lod, R(b, 4), kind === 'old' ? 6.4 : 8.2 + s.v, s.acc, 1.9));
  };
}
const planGas = (b, rng) => {
    const c = wallColors(rng, 'office');
    return {
      g: vary(rng, 0xc9ced1, 0.03),
      wall: c.wall,
      acc: rng.pick([0xe5522f, 0x2f7fc9, 0xf2b33c, 0x3f9a78, 0xef8a4a, 0xd8688a, 0x35a3a8]),
      side: rng.sign(),
      v: rng.f(0, 2),
      roof: 0xd3dade,
    };
  },
  silGas = (b, s) => [
    [0, b.d * 0.12, b.w * 0.66, b.d * 0.42, 4.9, 5.9],
    [-s.side * b.w * 0.2, -b.d / 2 + 4, b.w * 0.5, 6, 0, 3.7],
  ];
const gasFull = A({
    ...GS,
    id: 'open_gas_canopy',
    zh: '加油站（平顶棚）',
    zones: EVERY,
    plan: planGas,
    draw: gasStation('full'),
    sil: silGas,
  }),
  gasSelf = A({
    ...GS,
    id: 'open_gas_self',
    zh: '自助加油站与洗车房',
    zones: { ...EVERY, old: 0.4 },
    plan: planGas,
    draw: gasStation('self'),
    sil: silGas,
  }),
  gasOld = A({
    ...GS,
    id: 'open_gas_old',
    zh: '老式加油站修车铺',
    zones: { ...EVERY, core: 0.3, old: 1.8, land: 1.6 },
    floorH: 6,
    plan: planGas,
    draw: gasStation('old'),
    sil: silGas,
  });

// ================================================================================================ sports grounds (use 'sports')
const SP = { use: 'sports', w: [30, 130], d: [25, 100] },
  TURF = [0x8fcf74, 0x7fc57c, 0x9ad07a, 0x74bd86];
/** Club house with veranda, front +z, centre of the front at the origin: w x 4.6 m, 3.1 high. */
function club(mb, lod, w, wall, roof, r, kind = 0) {
  const q = { x0: -w / 2, x1: w / 2, z0: -4.6, z1: 0 },
    h = 3;
  if (lod) {
    mb.facadeBox(
      q.x0,
      q.z0,
      q.x1,
      q.z1,
      0,
      h,
      { f: M.WIN_PUNCHED, b: M.PLASTER, l: M.PLASTER, r: M.PLASTER },
      2.6,
      h,
      wall,
    );
    mb.use(roof, M.ROOF_METAL);
    if (kind) mb.gable(q.x0, q.z0, q.x1, q.z1, h, 1.3, { over: 0, gableHex: wall });
    else mb.box(q.x0, h, q.z0, q.x1, h, q.z1, 'Y');
    return;
  }
  mb.use(wall, M.PLASTER).box(q.x0, 0, q.z0, q.x1, h, q.z1, 'xXzZ');
  if (kind)
    gableRoof(mb, q.x0, q.z0, q.x1, q.z1, h, 1.3, { hex: roof, mat: M.ROOF_METAL, gable: wall, over: 0.5 }, lod);
  else mb.use(roof, M.ROOF_METAL).box(q.x0 - 0.3, h, q.z0 - 0.3, q.x1 + 0.3, h + 0.2, q.z1 + 1.4, 'xXyYzZ');
  const n = Math.max(2, Math.floor(w / 2.6));
  for (let i = 0; i < n; i++) {
    const x = q.x0 + ((i + 0.5) * w) / n;
    i === 1
      ? door(mb, x, 0, 0, 1.5, 2.1, { kind: 'double', hex: 0x6f8aa6 }, lod)
      : windowGeo(mb, x, 0.95, 0, Math.min(1.7, w / n - 0.5), 1.2, {}, lod);
  }
  if (!kind) {
    mb.use(PALE, M.PLAIN);
    for (let i = 0; i <= n; i++)
      mb.cbox(clamp(q.x0 + (i * w) / n, q.x0 + 0.1, q.x1 - 0.1), 0, 1.25, 0.1, h, 0.1, 'xXzZ');
  }
  onWall(mb, q.x1, q.z1, q.x1, q.z0, (L) => {
    acUnit(mb, L * 0.6, 0.1, 0, { foot: true }, lod);
  });
}
/** Entrance strip of a sports ground: club house, bicycle stand, vending machines, benches, a few parked cars. zs = inner edge of the strip. */
function sportFront(b, mb, lod, s, r, zs, gx) {
  const X = b.w / 2,
    D = b.d / 2,
    cw = clamp(b.w * 0.16, 6.5, 15),
    P = new Plot(b, 0.7);
  P.hold(gx - 1.6, zs, gx + 1.6, D);
  const cx = clamp(gx + s.side * (cw / 2 + 3), -X + cw / 2 + 1, X - cw / 2 - 1),
    cz = zs + 5.3;
  if (D - zs > 6.4) {
    P.hold(cx - cw / 2 - 1.2, zs, cx + cw / 2 + 1.2, cz + 1.6);
    at(mb, cx, 0, cz, 0, () => club(mb, lod, cw, s.wall, s.roof, r, s.gab));
    if (!lod) prop(mb, 'vending_pair', cx + s.side * (cw / 2 - 1.6), 0, cz + 1.95, 0);
  }
  const n = Math.min(12, Math.floor((X - 2.5) / 2.5));
  if (D - zs > 6)
    row(
      mb,
      lod,
      r,
      P,
      { x: s.side > 0 ? -X + 0.8 : Math.max(2.4, X - 0.8 - n * 2.5), z: D - 5.9, yaw: 0, n, w: 2.5, l: 5 },
      { fill: 0.6, stops: false, far: 0 },
    );
  if (lod < 2)
    for (let i = 0; i < 3; i++) {
      const p = P.find(r, 3.2, 1.9, { z0: zs });
      if (p) prop(mb, i ? 'bench' : 'bicycle_row', p.x, 0, p.z, 0);
    }
  for (let i = 0; i < (lod > 1 ? 1 : b.w / 22); i++) {
    const p = P.find(r, 3, 3, { z0: zs, edge: true });
    if (p) tree(b, mb, lod, s.tree, p.x, p.z, 0.75, r.f(0, 6));
  }
  return P;
}
const planSport = (b, rng) => {
  const c = wallColors(rng, 'civic');
  return {
    g: vary(rng, rng.pick([0xc9bfa6, 0xb5bac0, 0xd3cfc4]), 0.03),
    gm: M.GRAVEL,
    turf: vary(rng, rng.pick(TURF), 0.03),
    wall: c.wall,
    acc: c.accent,
    roof: vary(rng, rng.pick([0x7f93a8, 0x9dbfa2, 0xb5614c, 0xa9c4d8])),
    side: rng.sign(),
    v: rng.next(),
    v2: rng.next(),
    gab: rng.i(0, 1),
    tree: rng.pick(['tree_zelkova', 'tree_sakura', 'tree_ginkgo', 'tree_camphor']),
    net: rng.pick([0x5f9f86, 0x6f8fb0, 0x5f9f86]),
  };
};
/** Goal with net, mouth towards +z. */
function goal(mb, lod, w = 7.3, h = 2.4) {
  if (lod > 1) return;
  mb.use(WHITE, M.PLAIN);
  const t = lod ? 0.09 : 0.06;
  mb.tube(
    [
      [-w / 2, 0, 0],
      [-w / 2, h, 0],
      [w / 2, h, 0],
      [w / 2, 0, 0],
    ],
    t,
    lod ? 3 : 6,
  );
  if (lod) return;
  mb.use(0xe9f0f4, M.MESH, 14);
  sheet(
    mb,
    [
      [w / 2, -1.6],
      [-w / 2, -1.6],
    ],
    0,
    1.4,
  );
  for (const s of [-1, 1]) {
    const a = [(s * w) / 2, 0, 0],
      c = [(s * w) / 2, 0, -1.6],
      d = [(s * w) / 2, 1.4, -1.6],
      e = [(s * w) / 2, h, -0.05];
    mb.quad(a, c, d, e);
    mb.quad(e, d, c, a);
  }
  mb.quad([-w / 2, 1.4, -1.6], [-w / 2, h, -0.05], [w / 2, h, -0.05], [w / 2, 1.4, -1.6]);
  mb.quad([w / 2, 1.4, -1.6], [w / 2, h, -0.05], [-w / 2, h, -0.05], [-w / 2, 1.4, -1.6]);
}
/** Football pitch L (along local x) x W centred at the origin, paint at height y. */
function soccer(mb, lod, L, W, y) {
  if (lod > 1) {
    paint(
      mb,
      [
        [-L / 2, -W / 2, L / 2, -W / 2 + 0.5],
        [-L / 2, W / 2 - 0.5, L / 2, W / 2],
        [-0.25, -W / 2 + 0.5, 0.25, W / 2 - 0.5],
      ],
      WHITE,
      y,
    );
    return;
  }
  const t = lod ? 0.22 : 0.12,
    a = L / 2,
    c = W / 2,
    pb = Math.min(16.5, L * 0.16),
    pw = Math.min(20, W * 0.3),
    gb = pb * 0.34,
    gw = pw * 0.46,
    rc = Math.min(9.15, W * 0.15),
    Q = [...frame(-a, -c, a, c, t), [-t / 2, -c, t / 2, c]];
  if (!lod)
    for (const s of [-1, 1])
      Q.push(
        ...[
          [pb, pw],
          [gb, gw],
        ].flatMap(([u, v]) => {
          const x0 = s < 0 ? -a : a - u,
            x1 = x0 + u;
          return frame(x0, -v, x1, v, t);
        }),
      );
  paint(mb, Q, WHITE, y);
  mb.use(WHITE, M.PLAIN);
  const k = t / rc + 0.01,
    n = lod ? 6 : 12;
  arc(mb, 0, 0, rc, t, y, H90 + k, 1.5 * Math.PI - k, n);
  arc(mb, 0, 0, rc, t, y, -H90 + k, H90 - k, n);
  if (!lod)
    for (const s of [-1, 1]) {
      mb.cyl(s * (a - pb * 0.68), y - 0.004, 0, 0.16, 0.006, 8);
      for (const e of [-1, 1]) {
        mb.use(RED, M.PLAIN);
        mb.cyl(s * a, 0, e * c, 0.025, 1.5, 4);
        mb.tri([s * a, 1.5, e * c], [s * a, 1.2, e * c], [s * a + 0.4, 1.35, e * c]);
        mb.tri([s * a + 0.4, 1.35, e * c + 0.01], [s * a, 1.2, e * c + 0.01], [s * a, 1.5, e * c + 0.01]);
        mb.use(WHITE, M.PLAIN);
      }
    }
  for (const s of [-1, 1])
    at(mb, s * a, lod ? 0.1 : 0.03, 0, -s * H90, () => goal(mb, lod, Math.min(7.3, W * 0.16), W > 40 ? 2.44 : 2));
}
const fieldRect = (b) => {
  const deep = b.d > 38 ? 7.4 : 3.2;
  return { x0: -b.w / 2 + 2, x1: b.w / 2 - 2, z0: -b.d / 2 + 2, z1: b.d / 2 - deep };
};
const pitch = A({
  ...SP,
  id: 'open_sports_field',
  zh: '运动场（足球、棒球、田径）',
  zones: EVERY,
  plan: planSport,
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      q = fieldRect(b),
      W = q.x1 - q.x0,
      D = q.z1 - q.z0,
      cx = 0,
      cz = (q.z0 + q.z1) / 2,
      X = b.w / 2,
      gx = -s.side * X * 0.35,
      kind =
        W > 78 && D > 42 && W > D * 1.3 && s.v < 0.45 ? 'track' : Math.min(W, D) > 34 && s.v2 < 0.5 ? 'base' : 'soccer',
      dirt = kind === 'soccer' && s.v > 0.7,
      turf = dirt ? 0xd9c39a : s.turf,
      Y = up(lod);
    base(b, mb, lod, {
      hex: s.g,
      mat: s.gm,
      gate: [gx - 1.6, gx + 1.6],
      yards:
        kind === 'base' ? [{ ...q, hex: s.turf, mat: M.GRASS }] : [{ ...q, hex: turf, mat: dirt ? M.SAND : M.GRASS }],
    });
    if (kind === 'soccer') {
      const along = W >= D,
        L = (along ? W : D) - 5,
        B2 = Math.min((along ? D : W) - 4, L * 0.68);
      if (!dirt && lod < 2) {
        const n = Math.max(4, Math.round(L / 8));
        mb.use(mixHex(turf, 0xffffff, 0.14), M.GRASS);
        for (let i = 0; i < n; i += 2) {
          const a = -L / 2 + (i * L) / n,
            e = a + L / n;
          along
            ? mb.box(cx + a, lod ? 0.06 : 0.015, cz - B2 / 2, cx + e, lod ? 0.06 : 0.015, cz + B2 / 2, 'Y')
            : mb.box(cx - B2 / 2, lod ? 0.06 : 0.015, cz + a, cx + B2 / 2, lod ? 0.06 : 0.015, cz + e, 'Y');
        }
      }
      at(mb, cx, 0, cz, along ? 0 : H90, () => soccer(mb, lod, L, B2, lod ? Y + 0.06 : 0.04));
    } else if (kind === 'track') {
      const h = D / 2 - 0.8,
        a = W / 2 - 0.8 - h,
        w = Math.min(8, h * 0.28),
        n = lod > 1 ? 4 : lod ? 8 : 18,
        P = (rad, i) => {
          const o = [];
          for (let k = 0; k <= n; k++) {
            const t = -H90 + (k * Math.PI) / n;
            o.push([cx + a + Math.cos(t) * rad, cz - Math.sin(t) * rad]);
          }
          for (let k = 0; k <= n; k++) {
            const t = H90 + (k * Math.PI) / n;
            o.push([cx - a + Math.cos(t) * rad, cz - Math.sin(t) * rad]);
          }
          return o;
        },
        ring = (r0, r1, hex, mat, y) => {
          const A2 = P(r0),
            B2 = P(r1);
          mb.use(hex, mat);
          for (let i = 0; i < A2.length; i++) {
            const j = (i + 1) % A2.length;
            mb.quad([A2[i][0], y, A2[i][1]], [A2[j][0], y, A2[j][1]], [B2[j][0], y, B2[j][1]], [B2[i][0], y, B2[i][1]]);
          }
        };
      ring(h, h - w, 0xd98468, M.COURT, Y);
      if (!lod)
        for (let k = 0; k <= Math.round(w / 1.22); k++) {
          const rr = h - 0.1 - (k * (w - 0.3)) / Math.round(w / 1.22);
          ring(rr, rr - 0.06, WHITE, M.PLAIN, Y + 0.02);
        }
      if (lod < 2)
        at(mb, cx, 0, cz, 0, () =>
          soccer(
            mb,
            lod,
            Math.min(2 * a + 2 * Math.sqrt(((h - w) * 0.975) ** 2 - (h - w - 1.5) ** 2) - 1.4, 105),
            2 * (h - w) - 3,
            Y,
          ),
        );
    } else {
      const n = lod > 1 ? 3 : lod ? 5 : 12,
        size = Math.min(W, D) - 3,
        bs = Math.min(27.4, size * 0.4),
        sx = s.side,
        hx = sx > 0 ? q.x0 + 3 : q.x1 - 3,
        hz = q.z0 + 3,
        Q = (t, rad) => [hx + sx * Math.cos(t) * rad, hz + Math.sin(t) * rad],
        rad = bs * 1.42;
      const fan = [
        [hx - sx * 2, hz - 2],
        ...Array.from({ length: n + 1 }, (_, i) => Q(-0.06 + ((H90 + 0.12) * i) / n, rad)),
      ];
      mb.use(0xc79b6c, M.SOIL);
      field(mb, sx > 0 ? fan : fan.reverse(), Y);
      const g = bs * 0.8;
      if (lod < 2) {
        mb.use(s.turf, M.GRASS).box(
          Math.min(hx + sx * bs * 0.12, hx + sx * (bs * 0.12 + g)),
          Y + 0.03,
          hz + bs * 0.12,
          Math.max(hx + sx * bs * 0.12, hx + sx * (bs * 0.12 + g)),
          Y + 0.03,
          hz + bs * 0.12 + g,
          'Y',
        );
        mb.use(0xc79b6c, M.SOIL).cyl(hx + (sx * bs) / 2, Y, hz + bs / 2, 2.4, 0.2, lod ? 7 : 14, { r1: 1.2 });
      }
      if (!lod) {
        mb.use(WHITE, M.PLAIN);
        const base2 = (u, v) => mb.cbox(hx + sx * u, Y, hz + v, 0.42, 0.07, 0.42);
        base2(0, 0);
        base2(bs, 0);
        base2(0, bs);
        base2(bs, bs);
        const far = [sx > 0 ? q.x1 - 1 : q.x0 + 1, q.z1 - 1];
        mb.box(
          Math.min(hx + sx * (rad + 0.4), far[0]),
          0.03,
          hz - 0.06,
          Math.max(hx + sx * (rad + 0.4), far[0]),
          0.03,
          hz + 0.06,
          'Y',
        );
        mb.box(hx - 0.06, 0.03, hz + rad + 0.4, hx + 0.06, 0.03, far[1], 'Y');
      }
      net(
        mb,
        lod,
        sx > 0
          ? [
              [q.x0 + 0.2, q.z0 + 17],
              [q.x0 + 0.2, q.z0 + 0.2],
              [q.x0 + 17, q.z0 + 0.2],
            ]
          : [
              [q.x1 - 17, q.z0 + 0.2],
              [q.x1 - 0.2, q.z0 + 0.2],
              [q.x1 - 0.2, q.z0 + 17],
            ],
        8,
        { hex: s.net, step: 5.6 },
      );
      if (lod < 2)
        for (const [x, z] of [[hx + sx * bs * 0.9, q.z0 + 1.1]]) {
          const t = { x0: x - 4, x1: x + 4, z0: z - 0.9 + 0.3, z1: z + 0.9 + 0.3 };
          mb.use(s.acc, M.ROOF_METAL).box(t.x0, 2.2, t.z0, t.x1, 2.34, t.z1, 'xXyYzZ');
          mb.use(PALE, M.CONCRETE).box(t.x0 + 0.1, 0, t.z0 + 0.1, t.x1 - 0.1, 2.2, t.z0 + 0.25, 'xXzZ');
          if (!lod) {
            mb.use(WOOD, M.WOOD).box(t.x0 + 0.5, 0.3, t.z0 + 0.5, t.x1 - 0.5, 0.45, t.z0 + 0.95, 'xXyYzZ');
            mb.use(STEEL, M.PLAIN);
            for (const e of [t.x0 + 0.15, x, t.x1 - 0.15]) mb.cbox(e, 0, t.z1 - 0.12, 0.08, 2.2, 0.08, 'xXzZ');
          }
        }
    }
    const nets = Math.min(b.w, b.d) > 40;
    if (kind !== 'base' && nets)
      for (const x of [q.x0 - 0.9, q.x1 + 0.9])
        net(
          mb,
          lod,
          [
            [x, q.z1 - 1],
            [x, q.z0 + 1],
          ],
          7,
          { hex: s.net, step: 8 },
        );
    const f =
      b.w > 45 && b.d > 36
        ? [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ]
        : [
            [-1, 1],
            [1, 1],
          ];
    for (const [u, v] of f)
      at(mb, u * (X - 1.1), 0, v > 0 ? q.z1 + 0.9 : q.z0 - 0.9, Math.atan2(-u, -v * 1.2), () =>
        flood(mb, lod, clamp(Math.min(b.w, b.d) * 0.3, 8, 18), b.w > 60 ? 6 : 4),
      );
    fenceLot(mb, b, { kind: 'mesh', h: 1.9, inset: 0.3, gates: [[gx - 1.6, gx + 1.6]], hex: 0x9db0b8 }, lod);
    sportFront(b, mb, lod, s, r, q.z1 + 0.2, gx);
    if (!lod) {
      for (let i = 0; i < 7; i++)
        person(mb, lod, r, r.f(q.x0 + W * 0.2, q.x1 - W * 0.2), r.f(q.z0 + D * 0.2, q.z1 - D * 0.2), r.f(0, 6), [
          'person_runner',
          'person_runner_f',
          'person_kid_play',
          'person_youth',
        ]);
      if (kind === 'soccer') for (const u of [-0.25, 0.25]) prop(mb, 'bench', W * u, 0, q.z1 - 0.7, Math.PI);
    }
  },
});
const tennis = A({
  ...SP,
  id: 'open_sports_tennis',
  zh: '网球俱乐部',
  zones: { ...EVERY, old: 0.5, work: 0.6 },
  plan: (b, rng) => ({
    ...planSport(b, rng),
    gm: M.PAVING,
    court: rng.pick([
      [0x5f9fc8, 0x7fbf9a],
      [0x7fb39a, 0xc98468],
      [0x6f8fd0, 0x9dc8a0],
      [0xc98468, 0x8fae78],
      [0x7fc08c, 0x5fa283],
    ]),
  }),
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      deep = b.d > 46 ? 7.4 : 2.8,
      q = { x0: -X + 1.6, x1: X - 1.6, z0: -D + 1.4, z1: D - deep },
      W = q.x1 - q.x0,
      H = q.z1 - q.z0,
      gx = -s.side * X * 0.3,
      fit = (cw, cl) => [Math.max(0, Math.floor(W / cw)), Math.max(0, Math.floor(H / cl))];
    let [a, c] = fit(16.6, 33),
      [a2, c2] = fit(33, 16.6),
      turn = a2 * c2 > a * c;
    if (!turn && !(a * c)) {
      turn = W > H;
      a = c = a2 = c2 = 1;
    }
    if (turn) {
      a = a2;
      c = c2;
    }
    a = Math.max(1, a);
    c = Math.max(1, c);
    const cw = W / a,
      ch = H / c,
      areas = [],
      pads = [];
    for (let i = 0; i < a; i++) for (let j = 0; j < c; j++) pads.push([q.x0 + (i + 0.5) * cw, q.z0 + (j + 0.5) * ch]);
    const L = Math.min(23.77, (turn ? cw : ch) - 5),
      w2 = Math.min(10.97, (turn ? ch : cw) - 3.4);
    areas.push({ ...q, hex: s.court[1], mat: M.COURT });
    for (const [x, z] of pads)
      areas.push(
        turn
          ? { x0: x - L / 2, x1: x + L / 2, z0: z - w2 / 2, z1: z + w2 / 2, hex: s.court[0], mat: M.COURT }
          : { x0: x - w2 / 2, x1: x + w2 / 2, z0: z - L / 2, z1: z + L / 2, hex: s.court[0], mat: M.COURT },
      );
    base(b, mb, lod, { hex: s.g, mat: s.gm, gate: [gx - 1.4, gx + 1.4], yards: areas });
    for (const [x, z] of pads)
      at(mb, x, 0, z, turn ? 0 : H90, () => {
        const y = lod ? up(lod) : MK,
          t = lod ? 0.14 : 0.06,
          S = w2 / 2 - 1.37,
          V = 6.4 * (L / 23.77);
        if (lod < 2)
          paint(
            mb,
            lod
              ? [
                  [-L / 2, -w2 / 2, L / 2, -w2 / 2 + t],
                  [-L / 2, w2 / 2 - t, L / 2, w2 / 2],
                ]
              : [
                  ...frame(-L / 2, -w2 / 2, L / 2, w2 / 2, t),
                  [-L / 2, -S - t / 2, L / 2, -S + t / 2],
                  [-L / 2, S - t / 2, L / 2, S + t / 2],
                  [-V - t / 2, -S, -V + t / 2, S],
                  [V - t / 2, -S, V + t / 2, S],
                  [-V, -t / 2, V, t / 2],
                ],
            WHITE,
            y,
          );
        if (lod < 2) {
          if (!lod) {
            mb.use(0xe9f0f4, M.MESH, 12);
            sheet(
              mb,
              [
                [0, w2 / 2 + 0.8],
                [0, -w2 / 2 - 0.8],
              ],
              0.05,
              0.98,
            );
          }
          mb.use(WHITE, M.PLAIN).box(
            -0.03,
            lod ? 0.5 : 0.96,
            -w2 / 2 - 0.8,
            0.03,
            1.04,
            w2 / 2 + 0.8,
            lod ? 'xX' : 'xXyYzZ',
          );
          if (!lod) {
            mb.use(0x3f8a5e, M.PLAIN);
            for (const e of [-1, 1]) mb.cyl(0, 0, e * (w2 / 2 + 0.86), 0.05, 1.08, 6);
            mb.use(0xf4f4f0, M.PLAIN);
            const z0 = w2 / 2 + 1.45;
            for (const u of [-0.4, 0.4]) for (const v of [0, 0.7]) mb.cbox(u, 0, z0 + v, 0.05, 1.6, 0.05, 'xXzZ');
            mb.cbox(0, 1.6, z0 + 0.35, 0.9, 0.08, 0.8, 'xXyYzZ');
            if (r.chance(0.7))
              for (const e of [-1, 1])
                person(mb, lod, r, e * L * 0.44, r.f(-2, 2), e > 0 ? -H90 : H90, [
                  'person_runner',
                  'person_runner_f',
                  'person_polo',
                ]);
            else {
              r.next();
            }
          }
        }
      });
    net(mb, lod, outline({ x0: q.x0 - 0.2, x1: q.x1 + 0.2, z0: q.z0 - 0.2, z1: q.z1 + 0.2 }), 3.6, {
      hex: s.net,
      step: 4.5,
      r: 0.045,
      p0: 10,
      closed: true,
    });
    if (a > 1 && c * a > 1 && lod < 2)
      for (let i = 1; i < a; i++) {
        const x = q.x0 + i * cw;
        net(
          mb,
          lod,
          [
            [x, q.z1 - 1.5],
            [x, q.z0 + 1.5],
          ],
          2.4,
          { hex: s.net, step: 7, r: 0.04, p0: 10 },
        );
      }
    for (let i = 0; i <= a; i++)
      for (const z of [q.z0 + H * 0.25, q.z0 + H * 0.75]) {
        if (i && i < a && (lod || a > 4) && i % 2) continue;
        const x = q.x0 + i * cw + (i === 0 ? 0.5 : i === a ? -0.5 : 0.35);
        if (lod < 2) at(mb, x, 0, z, i === a ? Math.PI : 0, () => lamp(mb, lod, 7.6, i > 0 && i < a));
      }
    fenceLot(mb, b, { kind: 'hedge', h: 1.3, inset: 0.45, gates: [[gx - 1.4, gx + 1.4]], w: 0.26 }, lod);
    if (deep > 5) sportFront(b, mb, lod, s, r, q.z1 + 0.4, gx);
    else if (!lod) {
      prop(mb, 'bench', gx + s.side * 4, 0, D - 1.7, Math.PI);
      prop(mb, 'vending_machine', gx + s.side * 6.4, 0, D - 1.6, 0);
    }
  },
});
const center = A({
  ...SP,
  id: 'open_sports_centre',
  zh: '泳池体育馆',
  zones: { ...EVERY, land: 0.2, work: 0.5 },
  floorH: 9,
  plan: (b, rng) => ({ ...planSport(b, rng), gm: M.PAVING, fac: FAR.RIBBON }),
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      q = center0(b, s),
      W = q.x1 - q.x0,
      HD = q.z1 - q.z0,
      h = clamp(W * 0.2, 5, 7.5),
      rise = W * 0.14,
      sg = s.side,
      ox0 = sg > 0 ? q.x1 + 2.5 : -X + 1.8,
      ox1 = sg > 0 ? X - 1.8 : q.x0 - 2.5,
      oz0 = -D + 1.8,
      oz1 = D - (b.d > 40 ? 7.5 : 3),
      gx = clamp((q.x0 + q.x1) / 2, -X + 2.5, X - 2.5),
      OW = ox1 - ox0,
      OD = oz1 - oz0,
      split = OD > 30,
      pz = split ? oz0 + OD * 0.52 : oz1,
      pool = { x0: ox0, x1: ox1, z0: oz0, z1: pz },
      court = split ? { x0: ox0, x1: ox1, z0: pz + 1.4, z1: oz1 } : null;
    const inP = (() => {
      const w = Math.min(25, OW - 5),
        d = Math.min(12.5, pz - oz0 - 4.5),
        cx = (ox0 + ox1) / 2,
        cz = (oz0 + pz) / 2 + 0.6;
      return { x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2 };
    })();
    base(b, mb, lod, {
      hex: s.g,
      mat: s.gm,
      gate: [gx - 1.8, gx + 1.8],
      yards: [
        { ...pool, hex: 0xdfe8ec, mat: M.TILE_SMALL },
        ...(lod ? [{ ...inP, hex: 0x5fc0ea, mat: M.WATER_STILL }] : []),
        ...(court ? [{ ...court, hex: s.v < 0.5 ? 0x7fb39a : 0x7fa8cc, mat: M.COURT }] : []),
      ],
      footprint: lod ? [] : [inP],
    });
    if (!lod) {
      mb.use(0x5fc0ea, M.WATER_STILL).box(inP.x0, 0.12, inP.z0, inP.x1, 0.12, inP.z1, 'Y');
      mb.use(WHITE, M.STONE);
      strip(mb, outline({ x0: inP.x0 - 0.22, x1: inP.x1 + 0.22, z0: inP.z0 - 0.22, z1: inP.z1 + 0.22 }), 0.4, 0, 0.24, {
        closed: true,
      });
      const n = Math.max(3, Math.round((inP.z1 - inP.z0) / 2.1));
      for (let i = 1; i < n; i++) {
        const z = inP.z0 + ((inP.z1 - inP.z0) * i) / n;
        mb.use(i % 2 ? RED : 0xf2b33c, M.PLAIN).box(inP.x0, 0.12, z - 0.05, inP.x1, 0.19, z + 0.05, 'YzZ');
      }
      for (let i = 0; i < n; i++) {
        const z = inP.z0 + ((inP.z1 - inP.z0) * (i + 0.5)) / n;
        mb.use(0xf4f4f0, M.PLAIN).cbox(inP.x0 - 0.85, 0, z, 0.6, 0.55, 0.6);
      }
      const cx = (inP.x0 + inP.x1) / 2;
      mb.use(WHITE, M.PLAIN);
      for (const u of [-0.35, 0.35])
        mb.tube(
          [
            [cx + u, 0, inP.z1 + 1.35],
            [cx + u * 0.7, 2, inP.z1 + 0.95],
          ],
          0.04,
          4,
        );
      mb.cbox(cx, 1.7, inP.z1 + 1.05, 0.7, 0.08, 0.6, 'xXyYzZ');
      for (let i = 0; i < 3; i++)
        at(mb, pool.x0 + 2 + (i * (OW - 4)) / 2, 0, pool.z0 + 1.35, 0, () => {
          if (inP.z0 - pool.z0 > 2.9) parasol(mb, lod, r, [s.acc, WHITE, 0xf2b33c][i]);
        });
    }
    if (lod < 2)
      fence(
        mb,
        [
          [pool.x0, pool.z1 - 0.15],
          [pool.x1, pool.z1 - 0.15],
          [pool.x1, pool.z0 + 0.1],
          [pool.x0, pool.z0 + 0.1],
        ],
        0,
        { kind: 'mesh', h: 2.2, closed: true, hex: 0x9fd0e8 },
        lod,
      );
    if (court) basketball(mb, lod, court, 0, r);
    // hall under a barrel roof
    mb.setSeed(b.seed);
    mb.facadeBox(
      q.x0,
      q.z0,
      q.x1,
      q.z1,
      lod > 1 ? -b.drop : 0,
      h,
      { f: M.WIN_BAND_BRICK, b: M.WIN_SMALL, l: M.WIN_RIBBON, r: M.WIN_RIBBON },
      4,
      h / 2,
      s.wall,
    );
    const n = lod > 1 ? 4 : lod ? 6 : 12,
      e = lod > 1 ? 0 : 0.5,
      U = (t) => [q.x0 - e + (W + 2 * e) * t, h + rise * Math.sin(Math.PI * t) + (lod > 1 ? 0 : 0.12)];
    for (let i = 0; i < n; i++) {
      const a = U(i / n),
        c = U((i + 1) / n);
      mb.use(s.roof, M.ROOF_METAL).quad(
        [a[0], a[1], q.z1 + e],
        [c[0], c[1], q.z1 + e],
        [c[0], c[1], q.z0 - e],
        [a[0], a[1], q.z0 - e],
      );
      if (lod < 2) {
        mb.use(WHITE, M.PLAIN).quad(
          [a[0], a[1] - 0.12, q.z0 - e],
          [c[0], c[1] - 0.12, q.z0 - e],
          [c[0], c[1] - 0.12, q.z1 + e],
          [a[0], a[1] - 0.12, q.z1 + e],
        );
        mb.quad(
          [a[0], a[1] - 0.12, q.z1 + e],
          [c[0], c[1] - 0.12, q.z1 + e],
          [c[0], c[1], q.z1 + e],
          [a[0], a[1], q.z1 + e],
        );
        mb.quad(
          [c[0], c[1] - 0.12, q.z0 - e],
          [a[0], a[1] - 0.12, q.z0 - e],
          [a[0], a[1], q.z0 - e],
          [c[0], c[1], q.z0 - e],
        );
      }
    }
    const m = lod > 1 ? 4 : lod ? 6 : 12,
      V = (t) => [q.x0 + W * t, h + rise * Math.sin(Math.PI * ((W * t + e) / (W + 2 * e))) - (lod > 1 ? 0 : 0.02)];
    for (const [z, f] of [
      [q.z1, 1],
      [q.z0, -1],
    ]) {
      mb.use(lod || f < 0 ? s.wall : 0x9cc7ea, lod || f < 0 ? M.PLASTER : M.GLASS);
      for (let i = 0; i < m; i++) {
        const a = V(i / m),
          c = V((i + 1) / m),
          Q = [
            [a[0], h, z],
            [c[0], h, z],
            [c[0], c[1], z],
            [a[0], a[1], z],
          ];
        if (f < 0) Q.reverse();
        mb.quad(...Q);
      }
    }
    if (!lod) {
      const cx = (q.x0 + q.x1) / 2;
      mb.use(PALE, M.CONCRETE).box(cx - 3.2, 3, q.z1, cx + 3.2, 3.3, q.z1 + 2.6, 'xXyYZ');
      mb.use(STEEL, M.PLAIN);
      for (const u of [-2.9, 2.9]) mb.cyl(cx + u, 0, q.z1 + 2.3, 0.1, 3, 8, { cap: false });
      mb.use(0x8fb6d6, M.GLASS).box(cx - 2, 0.02, q.z1 + 0.05, cx + 2, 2.7, q.z1 + 0.05, 'xXZ');
      mb.use(DARK, M.PLAIN);
      for (const u of [-2, -0.02, 1.96]) mb.box(cx + u, 0, q.z1 + 0.05, cx + u + 0.05, 2.75, q.z1 + 0.1, 'xXYZ');
      at(mb, cx, 0, q.z1 + 2.62, 0, () => {
        mb.use(0x2f7fc9, M.PLAIN).box(-1.8, 3.34, -0.14, 1.8, 4.0, 0, 'xXyYzZ');
        name(mb, '市民会馆', 0, 3.67, 0.5, 0.025);
      });
      if (b.d / 2 - q.z1 > 7) {
        prop(mb, 'bicycle_row', cx + 6, 0, q.z1 + 1.7, 0);
        prop(mb, 'vending_trio', cx - 6, 0, q.z1 + 0.6, 0);
      }
    }
    fenceLot(mb, b, { kind: 'metal', h: 1.3, inset: 0.3, gates: [[gx - 1.8, gx + 1.8]] }, lod);
    const P = new Plot(b, 0.8);
    P.hold(q.x0 - 1, q.z0, q.x1 + 1, q.z1 + 4.4);
    P.hold(ox0 - 0.5, oz0, ox1 + 0.5, oz1 + 0.4);
    P.hold(gx - 2, q.z1, gx + 2, D);
    const nn = Math.floor((W - 5) / 2.5);
    if (D - q.z1 > 11.5) {
      row(mb, lod, r, P, { x: q.x0 + 0.4, z: D - 6, yaw: 0, n: Math.max(1, nn), w: 2.5, l: 5 }, { fill: 0.6, far: 0 });
    }
    for (let i = 0; i < 5; i++) {
      const p = P.find(r, 2.8, 2.8, { z0: q.z1 });
      if (p) tree(b, mb, lod, s.tree, p.x, p.z, 0.6, r.f(0, 6));
    }
  },
  sil: (b, s) => {
    const q = center0(b, s),
      W = q.x1 - q.x0;
    return [[(q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2, W, q.z1 - q.z0, 0, clamp(W * 0.2, 5, 7.5) + W * 0.08]];
  },
});
/** Hall of the sports centre. */
function center0(b, s) {
  const W = clamp(b.w * 0.42, 13, 44),
    D = clamp(b.d * 0.62, 14, 42),
    x0 = s.side > 0 ? -b.w / 2 + 1.5 : b.w / 2 - 1.5 - W;
  return { x0, x1: x0 + W, z0: -b.d / 2 + 1.5, z1: -b.d / 2 + 1.5 + D };
}
/** Hoop with board, player side +z. */
function hoop(mb, lod) {
  if (lod > 1) return;
  mb.use(0x3f6fb0, M.PLAIN);
  if (lod) {
    mb.cbox(0, 0, -0.9, 0.2, 3.4, 0.2, 'xXYzZ');
    mb.use(WHITE, M.PLAIN).cbox(0, 2.9, 0, 1.8, 1.05, 0.1, 'xXyYzZ');
    return;
  }
  mb.cbox(0, 0, -1.2, 0.3, 0.12, 0.8);
  mb.tube(
    [
      [0, 0.1, -1.2],
      [0, 2.7, -1.15],
      [0, 3.35, -0.1],
    ],
    0.08,
    6,
  );
  mb.use(WHITE, M.PLAIN).cbox(0, 2.9, 0, 1.8, 1.05, 0.05, 'xXyYzZ');
  mb.use(RED, M.PLAIN);
  for (const [x0, y0, x1, y1] of frame(-0.3, 3.03, 0.3, 3.48, 0.05)) mb.box(x0, y0, 0.05, x1, y1, 0.05, 'Z');
  mb.tube(
    Array.from({ length: 11 }, (_, i) => [
      Math.cos((i / 10) * TAU) * 0.23,
      3.05,
      0.36 + Math.sin((i / 10) * TAU) * 0.23,
    ]),
    0.014,
    4,
  );
  mb.use(0xf2f2ee, M.MESH, 8).cyl(0, 2.62, 0.36, 0.12, 0.42, 8, { r1: 0.23, cap: false });
}
/** Basketball court in a rectangle, along its longer side. */
function basketball(mb, lod, q, _y, r) {
  const W = q.x1 - q.x0,
    D = q.z1 - q.z0,
    al = W >= D,
    L = Math.min(28, Math.max(W, D) - 1.6),
    B = Math.min(15, Math.min(W, D) - 1.2);
  at(mb, (q.x0 + q.x1) / 2, 0, (q.z0 + q.z1) / 2, al ? 0 : H90, () => {
    const y = lod ? up(lod) : MK,
      t = lod ? 0.14 : 0.06,
      half = L < 17,
      rc = Math.min(1.8, B * 0.12),
      kw = Math.min(4.9, B * 0.34) / 2,
      kl = Math.min(5.8, L * 0.3);
    if (lod < 2) {
      const Q = [...frame(-L / 2, -B / 2, L / 2, B / 2, t)];
      if (!half) Q.push([-t / 2, -B / 2, t / 2, B / 2]);
      if (!lod)
        for (const s of half ? [-1] : [-1, 1])
          Q.push(...frame(s < 0 ? -L / 2 : L / 2 - kl, -kw, s < 0 ? -L / 2 + kl : L / 2, kw, t));
      paint(mb, Q, WHITE, y);
      mb.use(WHITE, M.PLAIN);
      if (!lod) {
        const k = t / rc + 0.02;
        if (!half) {
          arc(mb, 0, 0, rc, t, y, H90 + k, 1.5 * Math.PI - k, 9);
          arc(mb, 0, 0, rc, t, y, -H90 + k, H90 - k, 9);
        }
        for (const s of half ? [-1] : [-1, 1]) {
          const R3 = Math.min(6.75, B / 2 - 0.4),
            c = s * (L / 2 - 1.5),
            lim = Math.acos(clamp(-(1.5 - 2 * t) / R3, -1, 1));
          arc(mb, c, 0, R3, t, y, s < 0 ? -lim : Math.PI - lim, s < 0 ? lim : Math.PI + lim, 16);
        }
      }
    }
    for (const s of half ? [-1] : [-1, 1]) at(mb, s * (L / 2 - 1.1), 0, 0, -s * H90, () => hoop(mb, lod));
    if (!lod)
      for (let i = 0; i < 4; i++)
        person(mb, lod, r, r.f(-L * 0.35, L * 0.35), r.f(-B * 0.35, B * 0.35), r.f(0, 6), [
          'person_youth',
          'person_runner',
          'person_kid_play',
        ]);
  });
}

// ================================================================================================ allotments (use 'allotment')
const AL = { use: 'allotment', w: [15, 60], d: [12, 50] },
  SOILS = [0xa98a66, 0x9b7f5e, 0xb39a7a, 0x8f7658];
/** Vegetable bed: soil in a frame (or a ridge) with one of ten crops. fine: number of details 0..1. */
function bed(mb, lod, r, q, fine = 1, framed = true) {
  const w = q.x1 - q.x0,
    d = q.z1 - q.z0,
    k = r.i(0, 9),
    sd = r.uint(),
    v = new Rng(sd),
    soil = v.pick(SOILS),
    g = v.pick([0x6fb45c, 0x8cc66e, 0x5ba35a, 0x9ccf62, 0x7fae58]);
  if (lod > 1) return;
  if (lod) {
    mb.use(k === 8 ? soil : mixHex(g, soil, 0.25), k === 8 ? M.SOIL : M.LEAVES).box(
      q.x0,
      0,
      q.z0,
      q.x1,
      [0.3, 0.45, 0.35, 1.2, 0.35, 1.3, 0.5, 0.7, 0.14, 0.9][k],
      q.z1,
      'xXYzZ',
    );
    return;
  }
  mb.use(soil, M.SOIL).box(q.x0, 0, q.z0, q.x1, 0.16, q.z1, 'xXYzZ');
  if (framed) {
    mb.use(0xb98a5e, M.WOOD);
    strip(mb, outline(q), 0.08, 0, 0.24, { closed: true });
  }
  const X = w > d,
    L = (X ? w : d) - 0.5,
    S = (X ? d : w) - 0.4,
    n = Math.max(1, Math.round(S / 0.75)),
    y = 0.16,
    P = (a, c) => (X ? [q.x0 + 0.25 + a * L, q.z0 + 0.2 + c * S] : [q.x0 + 0.2 + c * S, q.z0 + 0.25 + a * L]),
    bar = (c, h, t, hex, a0 = 0, a1 = 1, h0 = 0) => {
      const [ax, az] = P(a0, c),
        [bx, bz] = P(a1, c);
      mb.use(hex, M.LEAVES).box(
        Math.min(ax, bx) - (X ? 0 : t),
        y + h0,
        Math.min(az, bz) - (X ? t : 0),
        Math.max(ax, bx) + (X ? 0 : t),
        y + h,
        Math.max(az, bz) + (X ? t : 0),
        h0 ? 'xXyYzZ' : 'xXYzZ',
      );
    };
  const dots = (h, rad, hex, m) => {
      for (let i = 0; i < n; i++)
        for (let j = 0; j < m; j++) {
          const [x, z] = P((j + 0.5) / m, (i + 0.5) / n);
          mb.use(v.chance(0.2) ? mixHex(hex, 0xffffff, 0.2) : hex, M.LEAVES).cyl(
            x,
            y,
            z,
            rad * 0.7,
            h * v.f(0.8, 1.2),
            5,
            { r1: rad, a0: j, a1: j + TAU },
          );
        }
    },
    m = Math.max(2, Math.round((L / 0.6) * fine));
  if (k === 0) dots(0.2, 0.2, 0x9ccf62, m);
  else if (k === 1) dots(0.3, 0.24, 0x6fae78, m);
  else if (k === 2) for (let i = 0; i < n; i++) bar((i + 0.5) / n, 0.32, 0.14, g);
  else if (k === 3 || k === 5) {
    for (let i = 0; i < n; i++) {
      const c = (i + 0.5) / n;
      bar(c, 1.25, 0.12, g, 0, 1, 0.1);
      const e = Math.max(2, Math.round(L / 1.4));
      for (let j = 0; j <= e; j++) {
        const [x, z] = P(j / e, c);
        mb.use(0xd8be86, M.WOOD).cyl(x, y, z, 0.02, 1.65, 3, { cap: false });
        if (j < e) {
          const [x2, z2] = P((j + 0.5) / e, c);
          mb.use(k === 3 ? 0xe5522f : 0x9a6fc0, M.PLAIN).cbox(
            x2 + (X ? 0 : 0.14),
            y + v.f(0.4, 1),
            z2 + (X ? 0.14 : 0),
            0.1,
            0.1,
            0.1,
            'xXyYzZ',
          );
        }
      }
    }
  } else if (k === 4) {
    for (let i = 0; i < n; i++) bar((i + 0.5) / n, 0.22, 0.2, g, 0, 0.6);
    dots(0.42, 0.13, 0x7fbf63, 2);
  } else if (k === 6) {
    const e = lod ? 2 : 4;
    mb.use(0xf0f6f4, M.MESH, 5);
    for (let i = 0; i < e; i++) {
      const A2 = (t) => [Math.cos(Math.PI * (1 - t)) * (S / 2), Math.sin(Math.PI * t) * 0.75],
        a = A2(i / e),
        c = A2((i + 1) / e),
        cx = (q.x0 + q.x1) / 2,
        cz = (q.z0 + q.z1) / 2,
        F = ([u, h], s) => (X ? [cx + (s * L) / 2, y + h, cz + u] : [cx + u, y + h, cz + (s * L) / 2]);
      for (const f of [0, 1])
        f ? mb.quad(F(a, 1), F(c, 1), F(c, -1), F(a, -1)) : mb.quad(F(a, -1), F(c, -1), F(c, 1), F(a, 1));
    }
    for (let i = 0; i < n; i++) bar((i + 0.5) / n, 0.25, 0.12, 0x8cc66e);
  } else if (k === 7) dots(0.65, 0.16, 0x7fae58, m);
  else if (k === 9)
    for (let i = 0; i < n; i++) {
      const e = Math.max(2, Math.round((L / 0.8) * fine));
      for (let j = 0; j < e; j++) {
        const [x, z] = P((j + 0.5) / e, (i + 0.5) / n),
          h = v.f(1.1, 1.7),
          a = v.f(-0.4, 0.4);
        mb.use(0x6fae5c, M.LEAVES).cyl(x, y, z, 0.05, h, 3, { r1: 0.1, cap: false });
        at(mb, x, y + h, z, a, () => {
          mb.push().rotateX(0.35);
          mb.use(0xf6c93a, M.PLAIN);
          disc(mb, 0, 0, 0.05, 0.2, 8);
          mb.use(0x8f5f3a, M.PLAIN);
          disc(mb, 0, 0, 0.075, 0.09, 6);
          mb.pop();
        });
      }
    }
}
/** Water butt, wheelbarrow, scarecrow, compost: things between the beds. */
function farmBits(mb, lod, r, k) {
  if (lod) return;
  if (k === 0) {
    mb.use(0x3f7fc4, M.PLAIN).cyl(0, 0, 0, 0.32, 0.95, 9);
    mb.use(STEEL, M.PLAIN).cyl(0.55, 0, 0, 0.04, 1, 5);
    mb.cbox(0.55, 0.85, 0.12, 0.05, 0.05, 0.22, 'xXyYzZ');
  } else if (k === 1) {
    mb.use(0x4f9a78, M.PLAIN);
    mb.cyl(0, 0.35, 0, 0.24, 0.3, 6, { r1: 0.42 });
    mb.tube(
      [
        [0.2, 0.4, 0.2],
        [0.24, 0.55, 1.0],
      ],
      0.02,
      3,
    );
    mb.tube(
      [
        [-0.2, 0.4, 0.2],
        [-0.24, 0.55, 1.0],
      ],
      0.02,
      3,
    );
    mb.use(DARK, M.PLAIN).cbox(0, 0, -0.42, 0.1, 0.34, 0.34);
  } else if (k === 2) {
    mb.use(WOOD, M.WOOD).cyl(0, 0, 0, 0.035, 1.75, 4);
    mb.cbox(0, 1.25, 0, 1.3, 0.06, 0.06, 'xXyYzZ');
    mb.use(r.pick([0x3f7fc4, RED, 0xf2b33c]), M.PLAIN).cyl(0, 0.75, 0, 0.3, 0.6, 6, { r1: 0.16 });
    mb.use(0xe9d9c3, M.PLAIN).sphere(0, 1.62, 0, 0.15, 6, 4);
    mb.use(0xd8be86, M.PLAIN).cyl(0, 1.7, 0, 0.32, 0.2, 7, { r1: 0.04 });
  } else {
    mb.use(0xa3805c, M.WOOD).cbox(0, 0, 0, 1.1, 0.8, 1.1, 'xXzZ');
    mb.use(0x7d6348, M.SOIL).cbox(0, 0.6, 0, 1.0, 0.05, 1.0, 'Y');
  }
}
const planAllot = (b, rng) => ({
  g: vary(rng, rng.pick([0xc3b48c, 0xb9a988, 0xa9c87f]), 0.05),
  side: rng.sign(),
  v: rng.next(),
  v2: rng.next(),
  acc: rng.pick([0x5f8a78, 0xb5614c, 0x5f6f88, 0xb98a5e]),
  hut: rng.pick([0xcfd9d2, 0xd3ae82, 0xc9d4e2, 0xe4c9a8]),
});
const plots = A({
  ...AL,
  id: 'open_allot_plots',
  zh: '市民农园',
  zones: EVERY,
  plan: planAllot,
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      pw = 1.5,
      px = s.side * X * (b.w > 24 ? 0.2 : 0.05),
      top = D - 4.2,
      z0 = -D + 1,
      fine = clamp(500 / (b.w * b.d), 0.35, 1),
      yardsL = [
        { x0: -X, x1: X, z0: top, z1: D, hex: 0xcfc7b5, mat: M.GRAVEL },
        { x0: px - pw / 2, x1: px + pw / 2, z0: z0, z1: top, hex: 0xcfc7b5, mat: M.GRAVEL },
      ],
      beds = [];
    const nz = Math.max(2, Math.round((top - z0) / (2.6 + s.v * 1.4))),
      dz = (top - z0) / nz;
    for (const [a, c] of [
      [-X + 1, px - pw / 2 - 0.35],
      [px + pw / 2 + 0.35, X - 1],
    ]) {
      const nx = Math.max(1, Math.round((c - a) / (4.4 + s.v2 * 2))),
        dx = (c - a) / nx;
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < nz; j++)
          beds.push({
            x0: a + i * dx + 0.3,
            x1: a + (i + 1) * dx - 0.3,
            z0: z0 + j * dz + 0.3,
            z1: z0 + (j + 1) * dz - 0.3,
          });
    }
    base(b, mb, lod, {
      hex: s.g,
      mat: M.GRASS,
      gate: [px - 0.9, px + 0.9],
      maxDepth: 2.6,
      yards:
        lod > 1
          ? [
              ...yardsL,
              ...Array.from({ length: Math.min(3, nz >> 1) }, (_, i) => ({
                x0: -X + 1,
                x1: X - 1,
                z0: z0 + i * 2 * dz,
                z1: z0 + (i * 2 + 1) * dz,
                hex: 0x8fb866,
                mat: M.LEAVES,
              })),
            ]
          : yardsL,
    });
    for (const q of beds) {
      const u = r.next(),
        rr = new Rng(r.uint());
      if (u < 0.05 && q.x1 - q.x0 > 2) {
        if (lod < 2) at(mb, (q.x0 + q.x1) / 2, 0, (q.z0 + q.z1) / 2, 0, () => farmBits(mb, lod, rr, 2));
      } else bed(mb, lod, rr, q, fine, s.v > 0.4);
    }
    const wood = s.v2 > 0.5;
    gardenShed(
      mb,
      clamp(px + s.side * 2.4 - (s.side < 0 ? 3 : 0), -X + 0.8, X - 3.8),
      top + 0.4,
      3,
      2.1,
      0,
      { wood, hex: s.hut },
      lod,
    );
    const o = -s.side,
      P = new Plot(b, 0.8);
    P.hold(px - 1, top, px + 1, D);
    P.hold(
      clamp(px + s.side * 2.4 - (s.side < 0 ? 3 : 0), -X + 0.8, X - 3.8) - 0.3,
      top,
      clamp(px + s.side * 2.4 - (s.side < 0 ? 3 : 0), -X + 0.8, X - 3.8) + 3.3,
      D - 1,
    );
    for (let i = 0; i < 4; i++) {
      const p = P.find(r, 1.5, 1.4, { z0: top });
      if (p) at(mb, p.x, 0, p.z, 0, () => farmBits(mb, lod, r, [0, 1, 3, 0][i]));
    }
    const t = P.find(r, 2.2, 2.2, { z0: top });
    if (t && lod < 2) prop(mb, r.pick(['bench', 'bicycle_parked', 'crates']), t.x, 0, t.z, 0);
    if (P.take(px + o * 2.3, D - 1.1, 1.9, 0.5))
      at(mb, px + o * 2.3, 0, D - 1.1, 0, () =>
        board(mb, lod, 1.7, 0.62, 0.8, 0x2f7fc9, () => name(mb, '市民农园', 0, 0.31, 0.38, 0), WOOD),
      );
    fenceLot(
      mb,
      b,
      {
        kind: s.v < 0.35 ? 'mesh' : s.v < 0.6 ? 'wood' : 'hedge',
        h: 1,
        inset: s.v < 0.6 ? 0.25 : 0.42,
        gates: [[px - 0.9, px + 0.9]],
        piers: false,
      },
      lod,
    );
    for (let i = 0; i < 3; i++)
      person(mb, lod, r, px + r.f(-0.4, 0.4), r.f(z0 + 1, top), r.f(0, 6), [
        'person_oldman',
        'person_oldlady',
        'person_housewife',
        'person_worker',
      ]);
  },
});
const huts = A({
  ...AL,
  w: [15, 60],
  d: [12, 50],
  id: 'open_allot_huts',
  zh: '小屋菜园（带小木屋的园区）',
  zones: { ...EVERY, core: 0.3 },
  plan: planAllot,
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      pw = 2,
      z0 = -D + 0.8,
      z1 = D - 0.9,
      nx = Math.max(2, Math.round((b.w - pw) / 10.5)),
      left = s.side > 0 ? Math.ceil(nx / 2) : Math.floor(nx / 2),
      dx = (b.w - 1.6 - pw) / nx,
      px = -X + 0.8 + left * dx + pw / 2,
      nz = Math.max(1, Math.round((z1 - z0) / 10)),
      dz = (z1 - z0) / nz,
      many = nx * nz > 9;
    base(b, mb, lod, {
      hex: 0xa6d27c,
      mat: M.GRASS,
      gate: [px - 0.95, px + 0.95],
      maxDepth: 2.6,
      yards: [{ x0: px - pw / 2, x1: px + pw / 2, z0, z1: D, hex: 0xd6c8a8, mat: M.SAND }],
    });
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const x0 = -X + 0.8 + i * dx + (i >= left ? pw : 0),
          q = { x0: x0 + 0.35, x1: x0 + dx - 0.35, z0: z0 + j * dz + 0.35, z1: z0 + (j + 1) * dz - 0.35 },
          rr = new Rng(r.uint()),
          hw = rr.f(2.6, 3.4),
          hd = rr.f(2.2, 2.9),
          hx = rr.pick([0xd3ae82, 0xe4c9a8, 0xb5614c, 0x8fb0a0, 0xc9d8e8, 0xf0dcb0, 0x9a7f66]),
          rf = rr.pick([0xb5614c, 0x5f6f88, 0x6e8a78, 0x8c5f4e]),
          h = rr.f(2, 2.3),
          sideX = rr.chance(0.5),
          T = rr.next(),
          hq = sideX ? { x0: q.x0 + 0.4, x1: q.x0 + 0.4 + hw } : { x0: q.x1 - 0.4 - hw, x1: q.x1 - 0.4 };
        hq.z0 = q.z0 + 0.4;
        hq.z1 = hq.z0 + hd;
        if (lod > 1) {
          if ((i * 3 + j) % Math.max(1, Math.ceil((nx * nz) / 3)) === 0) {
            mb.use(hx, M.WOOD).box(hq.x0, 0, hq.z0, hq.x1, h, hq.z1, 'xXzZ');
            mb.use(rf, M.ROOF_SHINGLE).gable(hq.x0, hq.z0, hq.x1, hq.z1, h, 0.8, { over: 0, gableHex: hx });
          }
          continue;
        }
        mb.use(hx, M.WOOD).box(hq.x0, 0, hq.z0, hq.x1, h, hq.z1, 'xXzZ');
        gableRoof(
          mb,
          hq.x0,
          hq.z0,
          hq.x1,
          hq.z1,
          h,
          0.85,
          { axis: 'x', over: 0.3, hex: rf, mat: M.ROOF_SHINGLE, gable: hx, gableMat: M.WOOD, ridge: false },
          lod || (many ? 1 : 0),
        );
        if (!lod) {
          mb.use(rr.pick([0x5f8a78, 0xf4f1ea, 0x6f8aa6]), M.WOOD).box(
            hq.x0 + 0.35,
            0.02,
            hq.z1,
            hq.x0 + 1.15,
            1.9,
            hq.z1 + 0.05,
            'xXYZ',
          );
          mb.use(WHITE, M.PLAIN).box(hq.x1 - 1.2, 0.85, hq.z1, hq.x1 - 0.35, 1.65, hq.z1 + 0.05, 'xXyYZ');
          mb.use(0x8fb6d6, M.GLASS).box(hq.x1 - 1.13, 0.92, hq.z1 + 0.075, hq.x1 - 0.42, 1.58, hq.z1 + 0.075, 'Z');
        }
        const bz = hq.z1 + 1.5,
          bd = (q.z1 - bz - 0.3) / 2,
          half = (q.x1 - q.x0) / 2;
        if (bd > 0.9)
          for (let k = 0; k < (many ? (lod ? (i + j) % 2 : 2) : 3); k++) {
            const bx = q.x0 + 0.3 + (k % 2) * half,
              c = { x0: bx, x1: bx + half - 0.7, z0: bz + (k >> 1) * (bd + 0.4), z1: bz + (k >> 1) * (bd + 0.4) + bd };
            bed(mb, lod, rr, c, 0.45, false);
          }
        const tx = sideX ? q.x1 - 1.5 : q.x0 + 1.5;
        if (!lod) yardTree(mb, tx, 0, q.z0 + 1.5, rr.f(2.6, 3.8), { kind: T < 0.3 ? 'sakura' : 'round' }, rr, lod);
        else rr.next();
      }
    if (lod < 2) {
      mb.use(0x5ba35a, M.LEAVES);
      for (const [n0, n1] of [
        [0, left],
        [left, nx],
      ]) {
        const a = -X + 0.8 + n0 * dx + (n0 ? pw : 0),
          e = -X + 0.8 + n1 * dx + (n0 ? pw : 0);
        for (let i = 1; i < n1 - n0; i++)
          mb.box(a + i * dx - 0.18, 0, z0 + 0.3, a + i * dx + 0.18, 0.95, z1 - 0.4, 'xXYzZ');
        for (let j = 1; j < nz; j++)
          for (let i = 0; i < n1 - n0; i++)
            mb.box(
              a + i * dx + 0.24,
              0,
              z0 + j * dz - 0.18,
              Math.min(e, a + (i + 1) * dx) - 0.24,
              0.9,
              z0 + j * dz + 0.18,
              'xXYzZ',
            );
      }
    }
    fenceLot(mb, b, { kind: 'hedge', h: 1.4, inset: 0.42, gates: [[px - 0.95, px + 0.95]] }, lod);
    if (!lod) {
      mb.use(WOOD, M.WOOD);
      for (const e of [-1, 1]) mb.cbox(px + e * 1.15, 0, D - 0.42, 0.14, 2.5, 0.14);
      mb.cbox(px, 2.5, D - 0.42, 3, 0.16, 0.2, 'xXyYzZ');
      at(mb, px, 0, D - 0.3, 0, () => {
        mb.use(0x2f7fc9, M.PLAIN).box(-0.85, 2.02, -0.04, 0.85, 2.46, 0, 'xXyYzZ');
        name(mb, '田园小屋', 0, 2.24, 0.34, 0.025);
      });
      person(mb, lod, r, px, 0, 0, ['person_oldman', 'person_housewife']);
    }
  },
});

// ================================================================================================ parks, play, gardens
/** Swings for n children, 1.8 m deep, along x. */
function swing(mb, lod, n, hex) {
  const w = 1.3 * n + 0.4;
  if (lod > 1) return;
  mb.use(0xc9b28a, M.SAND).box(-w / 2 - 0.4, 0, -1.7, w / 2 + 0.4, 0.03, 1.7, 'xXYzZ');
  mb.use(hex, M.PLAIN);
  const t = lod ? 0.07 : 0.045,
    k = lod ? 3 : 5;
  for (const s of [-1, 1])
    mb.tube(
      [
        [(s * w) / 2, 0, -0.8],
        [s * (w / 2 - 0.12), 2.2, 0],
        [(s * w) / 2, 0, 0.8],
      ],
      t,
      k,
    );
  mb.tube(
    [
      [-w / 2 + 0.12, 2.2, 0],
      [w / 2 - 0.12, 2.2, 0],
    ],
    t,
    k,
  );
  if (lod) return;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 1.3,
      z = i % 2 ? 0.12 : -0.05;
    mb.use(STEEL, M.PLAIN);
    for (const s of [-0.22, 0.22])
      mb.tube(
        [
          [x + s, 2.18, 0],
          [x + s, 0.5, z],
        ],
        0.012,
        3,
      );
    mb.use(0x55657e, M.PLAIN).cbox(x, 0.45, z, 0.5, 0.05, 0.2);
  }
  mb.use(YEL, M.PLAIN);
  for (const z of [-1.5, 1.5])
    mb.tube(
      [
        [-w / 2, 0, z],
        [-w / 2, 0.6, z],
        [w / 2, 0.6, z],
        [w / 2, 0, z],
      ],
      0.03,
      4,
    );
}
/** Slide, ladder at the back (-z), 1.0 x 4.6 m. h = platform. */
function slide(mb, lod, hex, h = 1.7) {
  if (lod > 1) return;
  const L = h * 1.45;
  mb.use(hex, M.PLAIN);
  const a = -0.6,
    c = a + L,
    q = (z, y, dy = 0) => [
      [-0.24, y + dy, z],
      [0.24, y + dy, z],
    ];
  const [p0, p1] = q(a, h),
    [r0, r1] = q(c, 0.32),
    [e0, e1] = q(c + 0.5, 0.28);
  mb.quad(r0, r1, p1, p0);
  mb.quad(e0, e1, r1, r0);
  mb.use(STEEL, M.PLAIN).quad([p0[0], h - 0.05, a], [p1[0], h - 0.05, a], [r1[0], 0.27, c], [r0[0], 0.27, c]);
  if (lod) {
    mb.cbox(0, 0, -0.95, 0.5, h, 0.6, 'xXYzZ');
    return;
  }
  mb.use(mixHex(hex, WHITE, 0.4), M.PLAIN);
  for (const s of [-0.27, 0.27]) {
    mb.beam([s, h + 0.08, a], [s, 0.42, c], 0.05, 0.2);
    mb.beam([s, 0.4, c], [s, 0.36, c + 0.5], 0.05, 0.16);
    mb.use(STEEL, M.PLAIN);
    mb.tube(
      [
        [s, 0, -1.7],
        [s, h + 0.75, -1.05],
        [s, h + 0.75, -0.7],
        [s, h + 0.1, -0.6],
      ],
      0.03,
      4,
    );
    mb.cbox(s, 0, -0.62, 0.06, h - 0.05, 0.06, 'xXzZ');
    mb.use(mixHex(hex, WHITE, 0.4), M.PLAIN);
  }
  mb.use(STEEL, M.PLAIN).box(-0.24, h - 0.05, -1.2, 0.24, h, a, 'xXyYzZ');
  for (let i = 1; i < 6; i++) {
    const t = i / 6;
    mb.cbox(0, h * t, -1.7 + 0.5 * t, 0.5, 0.05, 0.1);
  }
}
/** Climbing dome of bars, radius r. */
function dome(mb, lod, hex, r = 2, hex2 = hex) {
  if (lod > 1) return;
  const n = lod ? 5 : 8,
    m = lod ? 2 : 3,
    P = (i, j) => {
      const a = ((i + (j % 2) * 0.5) / n) * TAU,
        e = (j / m) * 1.25;
      return [Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r];
    };
  for (let j = 0; j <= m; j++)
    for (let i = 0; i < n; i++) {
      mb.use(j % 2 ? hex2 : hex, M.PLAIN);
      const t = lod ? 0.05 : 0.028;
      if (j) mb.beam(P(i, j), P(i + 1, j), t * 1.8, t * 1.8, false);
      if (j < m) {
        const o = j % 2;
        mb.beam(P(i, j), P(i + o, j + 1), t * 1.6, t * 1.6, false);
        if (!lod) mb.beam(P(i, j), P(i + o - 1, j + 1), t * 1.6, t * 1.6, false);
      }
    }
}
/** Play hill of painted concrete with steps, slide and tunnel, radius r. */
function hill(mb, lod, hex, r = 2.6) {
  if (lod > 1) {
    mb.use(hex, M.CONCRETE).cyl(0, G2, 0, r, r * 0.6, 8, { r1: r * 0.35 });
    return;
  }
  const h = r * 0.72;
  mb.use(hex, M.CONCRETE).cyl(0, 0, 0, r, h * 0.62, lod ? 8 : 16, { r1: r * 0.62, cap: false });
  mb.use(0xf4f6f4, M.CONCRETE).cyl(0, h * 0.62, 0, r * 0.62, h * 0.38, lod ? 8 : 16, { r1: r * 0.36 });
  if (lod) return;
  mb.use(DARK, M.PLAIN);
  at(mb, 0, 0, 0, H90, () => {
    disc(mb, 0, 0.36, r * 0.93, 0.36, 10);
    mb.use(0xd98468, M.CONCRETE).cyl(0, 0, r * 0.92, 0.01, 0.01, 3);
  });
  mb.use(0x8fc4e8, M.PLAIN);
  for (let i = 0; i < 6; i++) {
    const t = (i + 0.7) / 7,
      z = r * (1 - 0.62 * t),
      y = h * t;
    mb.box(-0.55, y - h / 8, -z, 0.55, y, -z + r * 0.12, 'xXYz');
  }
  mb.use(0x9aa5b0, M.METAL_PANEL);
  mb.quad([-0.45, 0.12, r + 0.25], [0.45, 0.12, r + 0.25], [0.45, h + 0.05, r * 0.34], [-0.45, h + 0.05, r * 0.34]);
  mb.use(0xf4f6f4, M.CONCRETE);
  for (const s of [-1, 1]) mb.beam([s * 0.52, 0.12, r + 0.3], [s * 0.52, h + 0.1, r * 0.34], 0.13, 0.26);
}
/** Rocking animal. */
function rocker(mb, lod, hex) {
  if (lod) return;
  mb.use(DARK, M.PLAIN).cyl(0, 0, 0, 0.09, 0.4, 6);
  mb.use(hex, M.PLAIN).cbox(0, 0.4, 0, 0.26, 0.4, 0.8);
  mb.cbox(0, 0.72, 0.42, 0.22, 0.36, 0.3);
  mb.use(0x55657e, M.PLAIN).cbox(0, 0.87, 0.21, 0.6, 0.05, 0.05);
  mb.use(WHITE, M.PLAIN).cbox(0, 0.8, -0.1, 0.3, 0.05, 0.4);
}
/** Seesaw, 3 m along x. */
function seesaw(mb, lod, hex) {
  if (lod) return;
  mb.use(STEEL, M.PLAIN).cbox(0, 0, 0, 0.3, 0.5, 0.4);
  mb.use(hex, M.WOOD).beam([-1.6, 0.35, 0], [1.6, 0.8, 0], 0.24, 0.07);
  mb.use(YEL, M.PLAIN);
  for (const s of [-1, 1]) mb.cbox(s * 1.2, s > 0 ? 0.78 : 0.45, 0, 0.05, 0.28, 0.36);
}
/** Three horizontal bars of rising height along x, 4.4 m. */
function bars(mb, lod, hex) {
  if (lod) return;
  mb.use(hex, M.PLAIN);
  let x = -2.1;
  [1.0, 1.25, 1.6].forEach((h) => {
    mb.tube(
      [
        [x, 0, 0],
        [x, h, 0],
        [x + 1.36, h, 0],
        [x + 1.36, 0, 0],
      ],
      0.035,
      5,
    );
    x += 1.42;
  });
}
/** Sand pit with kerb. */
function sandpit(mb, lod, w, d) {
  if (lod > 1) return;
  mb.use(0xeadfbb, M.SAND).box(-w / 2 + 0.2, 0.08, -d / 2 + 0.2, w / 2 - 0.2, 0.08, d / 2 - 0.2, 'Y');
  mb.use(WOOD, M.WOOD);
  strip(mb, outline({ x0: -w / 2 + 0.12, x1: w / 2 - 0.12, z0: -d / 2 + 0.12, z1: d / 2 - 0.12 }), 0.22, 0, 0.3, {
    closed: true,
  });
  if (lod) return;
  mb.use(0xdfd0a4, M.SAND).cyl(0.4, 0.09, -0.2, 0.42, 0.3, 7, { r1: 0.16 });
  mb.use(RED, M.PLAIN).cyl(-0.5, 0.09, 0.3, 0.09, 0.2, 6, { r1: 0.13 });
  mb.use(0x3f7fc4, M.PLAIN).cyl(-0.2, 0.09, 0.45, 0.13, 0.08, 6);
}
/** Public toilet 4.8 x 3.2 m, front +z. */
function toilet(mb, lod, r) {
  const q = { x0: -2.2, x1: 2.2, z0: -1.4, z1: 1.2 },
    h = 2.5,
    v = r.i(0, 2),
    hex = r.pick([0xf0ece2, 0xe6d3b8, 0xd8e6e4]),
    rf = r.pick([0x6e8a78, 0xb5614c, 0x7f93a8]);
  mb.use(hex, v === 1 ? M.WOOD : M.TILE_SMALL).box(q.x0, 0, q.z0, q.x1, h, q.z1, 'xXzZ');
  if (v === 2 || lod > 1)
    mb.use(rf, M.ROOF_METAL).box(
      q.x0 - 0.3,
      h,
      q.z0 - 0.3,
      q.x1 + 0.3,
      h + 0.2,
      q.z1 + 0.9,
      lod > 1 ? 'xXYzZ' : 'xXyYzZ',
    );
  else gableRoof(mb, q.x0, q.z0, q.x1, q.z1, h, 1.1, { hex: rf, mat: M.ROOF_SHINGLE, gable: hex, over: 0.4 }, lod);
  if (lod) return;
  [
    [-1.45, 0x3f7fc4],
    [1.45, 0xd8688a],
  ].forEach(([x, c]) => {
    mb.use(0x6f7d92, M.PLAIN).box(x - 0.5, 0, q.z1 + 0.025, x + 0.5, 2.1, q.z1 + 0.025, 'Z');
    mb.use(c, M.PLAIN).box(x - 0.62, 0, q.z1, x - 0.5, 2.15, q.z1 + 0.5, 'xXYZ');
  });
  mb.use(0xe9ecee, M.PLAIN).box(-0.5, 0, q.z1 + 0.025, 0.5, 2.1, q.z1 + 0.025, 'Z');
  const g = cell.sign('toilet');
  mb.use(WHITE, M.PLAIN).box(-0.34, 1.4, q.z1, 0.34, 2.08, q.z1 + 0.06, 'xXyYZ');
  print(mb, g, 0, 1.74, 0.6, 0.6, q.z1 + 0.085);
  mb.use(0xb5d8f2, M.GLASS);
  for (const x of [-1.4, 1.4]) mb.box(x - 0.5, 1.9, q.z0 - 0.025, x + 0.5, 2.2, q.z0 - 0.025, 'z');
}
/** Pergola with climbing plants, w x d. */
function pergola(mb, lod, w, d, hex) {
  if (lod > 1) {
    mb.use(hex, M.LEAVES).cbox(0, 2.3, 0, w, 0.35, d, 'xXYzZ');
    return;
  }
  mb.use(0xa98058, M.WOOD);
  for (const x of [-w / 2 + 0.2, w / 2 - 0.2])
    for (const z of [-d / 2 + 0.2, d / 2 - 0.2]) mb.cbox(x, 0, z, 0.16, 2.3, 0.16, 'xXzZ');
  if (!lod) {
    for (const z of [-d / 2 + 0.2, d / 2 - 0.2]) mb.cbox(0, 2.3, z, w, 0.14, 0.12, 'xXyYzZ');
    const n = Math.round(w / 0.6);
    for (let i = 0; i <= n; i++) mb.cbox(-w / 2 + 0.08 + ((w - 0.16) * i) / n, 2.44, 0, 0.07, 0.12, d + 0.3, 'xXyYzZ');
  }
  mb.use(hex, M.LEAVES);
  const m = lod ? 1 : 4;
  for (let i = 0; i < m; i++)
    mb.cbox(
      -w / 2 + ((i + 0.5) * w) / m,
      2.57,
      i % 2 ? d * 0.12 : -d * 0.1,
      w / m - 0.08,
      0.2 + (i % 3) * 0.07,
      d * 0.85,
      'xXyYzZ',
    );
  if (!lod && hex !== 0x6fb45c)
    for (let i = 0; i < 9; i++)
      mb.cyl(-w / 2 + 0.4 + ((w - 0.8) * i) / 8, 1.95, ((i % 3) - 1) * d * 0.3, 0.02, 0.5, 4, { r1: 0.12, cap: false });
  if (!lod) prop(mb, 'bench_stone', 0, 0, -0.2, 0);
}
/** Drinking fountain, clock, notice board, bin. */
function fountainPost(mb, lod) {
  if (lod) return;
  mb.use(0xcfd4d6, M.STONE).cbox(0, 0, 0, 0.42, 0.85, 0.42);
  mb.use(STEEL, M.PLAIN).cyl(0, 0.85, 0, 0.03, 0.14, 5);
  mb.use(0xb9c0c4, M.CONCRETE).cbox(0, 0, 0.55, 0.7, 0.05, 0.6);
}
const FUNC = [RED, 0x3f7fc4, YEL, 0x3f9a78, 0xef8a4a, 0x9a6fc0];
/** Equipment that fits, largest first. list of names; returns nothing. */
function equip(b, mb, lod, r, P, list, area = {}) {
  for (const k of list) {
    const c = r.pick(FUNC),
      c2 = r.pick(FUNC),
      sd = r.uint(),
      D = {
        swing2: [4.0, 3.6],
        swing4: [6.6, 3.6],
        slide: [1.6, 5.2],
        dome: [4.6, 4.6],
        hill: [6, 6.4],
        rocker: [1.2, 1.6],
        seesaw: [3.6, 1],
        bars: [4.6, 1.2],
        sand: [3.6, 3],
        sandL: [5.4, 4.4],
        toilet: [5.4, 4.2],
        pergola: [4.4, 3],
        bench: [1.9, 1.2],
        water: [0.9, 1.4],
        clock: [0.8, 0.6],
        map: [2, 0.7],
        vend: [2.8, 1.3],
        bikes: [3.3, 2.1],
        tree: [3.4, 3.4],
        treeL: [6.5, 6.5],
        bush: [1.6, 1.6],
      }[k],
      turn = !/toilet|clock|vend/.test(k),
      p = P.find(r, D[0], D[1], {
        turn,
        edge: /toilet|bench|vend|bikes|bars|pergola/.test(k),
        gap: /tree|bench|bush/.test(k) ? 0.15 : 0.5,
        ...area,
      });
    if (!p) continue;
    at(mb, p.x, 0, p.z, p.yaw, () => {
      const q = new Rng(sd);
      if (k === 'swing2') swing(mb, lod, 2, c);
      else if (k === 'swing4') swing(mb, lod, 4, c);
      else if (k === 'slide') slide(mb, lod, c, 1.5 + q.next() * 0.5);
      else if (k === 'dome') dome(mb, lod, c, 2.1, c2);
      else if (k === 'hill') hill(mb, lod, c, 2.6);
      else if (k === 'rocker') rocker(mb, lod, c);
      else if (k === 'seesaw') seesaw(mb, lod, c);
      else if (k === 'bars') bars(mb, lod, c);
      else if (k === 'sand') sandpit(mb, lod, 3.4, 2.8);
      else if (k === 'sandL') sandpit(mb, lod, 5.2, 4.2);
      else if (k === 'toilet') toilet(mb, lod, q);
      else if (k === 'pergola') pergola(mb, lod, 4.2, 2.6, q.pick([0xb99ae0, 0x6fb45c, 0xc9a8e8]));
      else if (k === 'water') fountainPost(mb, lod);
      else if (lod < 2 && !/tree/.test(k))
        prop(
          mb,
          {
            bench: 'bench',
            clock: 'street_clock',
            map: 'map_board',
            vend: 'vending_pair',
            bikes: 'bicycle_row',
            bush: 'bush_a',
          }[k],
          0,
          0,
          0,
          0,
        );
    });
    if (k === 'tree') tree(b, mb, lod, 'tree_round_s', p.x, p.z, 0.9 + (sd % 5) * 0.05, sd % 6);
    else if (k === 'treeL')
      tree(b, mb, lod, ['tree_zelkova', 'tree_sakura', 'tree_ginkgo', 'tree_camphor'][sd % 4], p.x, p.z, 0.7, sd % 6);
  }
}
const planPark = (b, rng) => ({
  g: vary(rng, rng.pick([0xa6d27c, 0x9dcf76, 0x93c874]), 0.04),
  path: vary(rng, rng.pick([0xe2d8c8, 0xd9c9a4, 0xd9d7d0, 0xcf9c80]), 0.03),
  pm: rng.pick([M.PAVING, M.SAND, M.PAVING, M.STONE]),
  side: rng.sign(),
  v: rng.next(),
  v2: rng.next(),
  edge: rng.pick(['hedge', 'pipe', 'stone', 'bars', 'wood']),
  hue: rng.pick(FUNC),
});
/** Park base: lawn with a path from the gate to a yard; returns { P, px, pw, yard }. */
function parkBase(b, mb, lod, s, { yard, hex, mat, gate = 2 } = {}) {
  const X = b.w / 2,
    D = b.d / 2,
    pw = Math.min(gate, b.w * 0.35),
    px = clamp(s.side * X * 0.3 * s.v, -X + pw, X - pw),
    Q = yard,
    hold = { x0: px - pw / 2, x1: px + pw / 2, z0: Q ? Q.z1 : -D + 1, z1: D },
    B = base(b, mb, lod, {
      hex: s.g,
      mat: M.GRASS,
      gate: [px - pw / 2, px + pw / 2],
      maxDepth: 2.6,
      yards: [{ ...hold, hex: s.path, mat: s.pm }, ...(Q ? [{ ...Q, hex: hex ?? s.path, mat: mat ?? s.pm }] : [])],
    });
  const P = new Plot(b, 0.75);
  P.hold(hold.x0, hold.z0, hold.x1, hold.z1);
  return { P, px, pw, B };
}
function parkFence(b, mb, lod, s, px, pw) {
  const k = s.edge;
  fenceLot(
    mb,
    b,
    {
      kind: k,
      h: { hedge: 0.9, pipe: 0.8, stone: 0.6, bars: 1.1, wood: 0.9 }[k],
      inset: k === 'hedge' ? 0.42 : k === 'stone' ? 0.35 : 0.22,
      hex: k === 'pipe' ? s.hue : undefined,
      gates: [[px - pw / 2 - 0.1, px + pw / 2 + 0.1]],
      piers: false,
    },
    lod,
  );
  if (!lod) {
    mb.use(STEEL, M.PLAIN);
    for (const e of pw > 1.7 ? [-0.32, 0.32] : [0])
      mb.tube(
        [
          [px + e * pw - 0.2, 0, b.d / 2 - 0.35],
          [px + e * pw - 0.2, 0.75, b.d / 2 - 0.35],
          [px + e * pw + 0.2, 0.75, b.d / 2 - 0.35],
          [px + e * pw + 0.2, 0, b.d / 2 - 0.35],
        ],
        0.03,
        4,
      );
  }
}

const pocket = A({
  w: [7, 40],
  d: [9, 40],
  id: 'open_pocket_park',
  zh: '口袋公园',
  zones: { core: 0.05, mix: 0.05, home: 0.05, tower: 0.07, old: 0.05, hill: 0.05, pub: 0.08, work: 0.02 },
  plan: planPark,
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      S = b.w * b.d,
      big = S > 380,
      Q = { x0: -X * r.f(0.45, 0.8), x1: X * r.f(0.45, 0.8), z0: -D * r.f(0.2, 0.7), z1: D * r.f(0.25, 0.5) },
      { P, px, pw } = parkBase(b, mb, lod, s, { yard: Q });
    if (px - pw / 2 < Q.x0 || px + pw / 2 > Q.x1)
      P.hold(Math.min(px - pw / 2, Q.x0), Q.z1 - 1, Math.max(px + pw / 2, Q.x1), Q.z1);
    parkFence(b, mb, lod, s, px, pw);
    const yd = { x0: Q.x0, x1: Q.x1, z0: Q.z0, z1: Q.z1 };
    equip(b, mb, lod, r, P, [
      big ? 'toilet' : 'water',
      S > 700 ? 'treeL' : 'tree',
      S > 220 ? 'pergola' : 'bench',
      'treeL',
    ]);
    equip(
      b,
      mb,
      lod,
      r,
      P,
      big
        ? ['swing2', 'sand', 'slide', 'rocker', 'clock']
        : S > 150
          ? ['slide', 'rocker', 'rocker', 'bench']
          : ['rocker', 'bench'],
      yd,
    );
    equip(
      b,
      mb,
      lod,
      r,
      P,
      [
        'bench',
        'bench',
        'water',
        'map',
        'tree',
        'tree',
        'tree',
        'bush',
        'bush',
        'bush',
        'treeL',
        'bikes',
        'tree',
        'bush',
      ].slice(0, 5 + Math.min(9, S / 90)),
    );
    at(mb, px + (px > 0 ? -1 : 1) * (pw / 2 + 0.55), 0, D - 1.05, 0, () => {
      if (!lod && P.take(px + (px > 0 ? -1 : 1) * (pw / 2 + 0.55), D - 1.05, 0.7, 0.3)) {
        mb.use(0xb9c0c2, M.STONE).cbox(0, 0, 0, 0.6, 0.9, 0.2);
        name(mb, '公园', 0, 0.45, 0.32, 0.125, true);
      }
    });
    if (b.d > 14)
      at(mb, clamp(px - Math.sign(px || 1) * 2.6, -X + 1, X - 1), 0, D - 1.5, 0, () => {
        if (P.take(clamp(px - Math.sign(px || 1) * 2.6, -X + 1, X - 1), D - 1.5, 0.5, 0.5)) {
          if (lod < 2) prop(mb, 'lamp_globe', 0, 0, 0, 0);
        }
      });
    for (let i = 0; i < Math.min(5, S / 130); i++) person(mb, lod, r, r.f(Q.x0, Q.x1), r.f(Q.z0, Q.z1));
  },
});
const play = A({
  w: [13, 60],
  d: [13, 60],
  id: 'open_playground',
  zh: '儿童游乐场（攀爬架）',
  zones: { core: 0.02, mix: 0.05, home: 0.06, tower: 0.09, old: 0.05, hill: 0.05, pub: 0.05, work: 0.01, land: 0.02 },
  plan: planPark,
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      S = b.w * b.d,
      ex = {
        x0: -X + Math.min(3, X * 0.2),
        x1: X - Math.min(3, X * 0.2),
        z0: -D + Math.min(4, D * 0.3),
        z1: D - Math.min(5, D * 0.35),
      },
      col =
        s.v2 < 0.35 ? [0xe8d8b0, M.SAND] : s.v2 < 0.7 ? [mixHex(s.hue, 0xf0e6d0, 0.55), M.COURT] : [0xd9c39a, M.SOIL],
      { P, px, pw } = parkBase(b, mb, lod, s, { yard: ex, hex: col[0], mat: col[1], gate: 2.4 });
    parkFence(b, mb, lod, s, px, pw);
    if (s.v2 >= 0.35 && s.v2 < 0.7 && S > 300 && lod < 2) {
      const hx = mixHex(s.hue, WHITE, 0.2),
        q = [r.f(ex.x0 + 3, ex.x1 - 3), r.f(ex.z0 + 3, ex.z1 - 3)];
      mb.use(hx, M.COURT);
      field(mb, round(q[0], q[1], Math.min(3, X * 0.3), Math.min(2.6, D * 0.25), 18), lod ? 0.12 : 0.015);
    }
    equip(
      b,
      mb,
      lod,
      r,
      P,
      [
        s.v < 0.5 ? 'dome' : 'hill',
        'swing' + (S > 600 ? 4 : 2),
        'slide',
        S > 500 ? 'sandL' : 'sand',
        'seesaw',
        'bars',
        'rocker',
        'rocker',
        ...(S > 900 ? ['dome', 'hill', 'swing4', 'rocker', 'slide'] : []),
      ],
      ex,
    );
    equip(
      b,
      mb,
      lod,
      r,
      P,
      [
        ...(S > 420 ? ['toilet'] : []),
        'treeL',
        'bench',
        'bench',
        'water',
        'clock',
        'tree',
        'tree',
        'bikes',
        'bench',
        'map',
        'treeL',
        'pergola',
        'treeL',
        'bush',
        'tree',
        'bush',
        'treeL',
        'treeL',
      ].slice(0, 7 + Math.min(12, S / 90)),
    );
    for (let i = 0; i < Math.min(8, 1 + S / 130); i++)
      person(mb, lod, r, r.f(ex.x0, ex.x1), r.f(ex.z0, ex.z1), undefined, [
        'person_kid_play',
        'person_child_red',
        'person_child_boy',
        'person_kid_play',
        'person_housewife',
        'person_stroller',
      ]);
  },
});
const ball = A({
  w: [11, 60],
  d: [11, 60],
  id: 'open_ball_court',
  zh: '街头球场（围网）',
  zones: { core: 0.03, mix: 0.04, home: 0.03, tower: 0.07, old: 0.04, hill: 0.02, pub: 0.07, work: 0.03 },
  plan: (b, rng) => ({
    ...planPark(b, rng),
    court: rng.pick([
      [0xd98468, 0x6fae8f],
      [0x5f9fc8, 0x8fb8d8],
      [0x9a86c8, 0xf2b33c],
      [0x6fae8f, 0xd98468],
      [0x8f97a3, 0xb5bac0],
    ]),
    foot: rng.chance(0.35),
  }),
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      strip2 = b.d > 17 ? 3.6 : 1.1,
      q = { x0: -X + 1.1, x1: X - 1.1, z0: -D + 1.1, z1: D - strip2 },
      W = q.x1 - q.x0,
      H = q.z1 - q.z0,
      two = W > 34 && H > 14 && W > H * 1.15,
      gx = -s.side * X * 0.4,
      cells = two
        ? [
            { ...q, x1: -1 },
            { ...q, x0: 1 },
          ]
        : [q];
    base(b, mb, lod, {
      hex: 0xb5bac0,
      mat: M.PAVING,
      gate: [gx - 1.1, gx + 1.1],
      maxDepth: 2.4,
      yards: [
        { ...q, hex: s.court[1], mat: M.COURT },
        ...cells.map((c) => {
          const cw = c.x1 - c.x0,
            ch = c.z1 - c.z0,
            al = cw >= ch,
            L = Math.min(28, Math.max(cw, ch) - 1.6),
            B = Math.min(15, Math.min(cw, ch) - 1.2),
            mx = (c.x0 + c.x1) / 2,
            mz = (c.z0 + c.z1) / 2,
            u = (al ? L : B) / 2,
            v = (al ? B : L) / 2;
          return { x0: mx - u, x1: mx + u, z0: mz - v, z1: mz + v, hex: s.court[0], mat: M.COURT };
        }),
      ],
    });
    cells.forEach((c, i) => {
      if (s.foot && i === 0) {
        const cw = c.x1 - c.x0,
          ch = c.z1 - c.z0,
          al = cw >= ch;
        at(mb, (c.x0 + c.x1) / 2, 0, (c.z0 + c.z1) / 2, al ? 0 : H90, () =>
          soccer(
            mb,
            lod,
            Math.min(28, Math.max(cw, ch) - 1.6) - 1.8,
            Math.min(15, Math.min(cw, ch) - 1.2) - 0.6,
            lod ? up(lod) : MK,
          ),
        );
      } else basketball(mb, lod, c, 0, r);
    });
    const h = b.w < 14 ? 3.2 : 4.4,
      g0 = gx - 0.8,
      e = { x0: q.x0 - 0.2, x1: q.x1 + 0.2, z0: q.z0 - 0.2, z1: q.z1 + 0.2 };
    net(
      mb,
      lod,
      [
        [g0, e.z1],
        [e.x0, e.z1],
        [e.x0, e.z0],
        [e.x1, e.z0],
        [e.x1, e.z1],
        [gx + 0.8, e.z1],
      ],
      h,
      { step: 3.2, r: 0.045, p0: 9, hex: 0x6fa08c },
    );
    if (!lod) mb.use(0x7fa396, M.PLAIN).box(g0, 2.3, e.z1 - 0.03, gx + 0.8, 2.4, e.z1 + 0.03, 'yYzZ');
    if (two && lod < 2)
      net(
        mb,
        lod,
        [
          [0, e.z1 - 2],
          [0, e.z0],
        ],
        3,
        { step: 5, r: 0.04, p0: 9, hex: 0x6fa08c },
      );
    const P = new Plot(b, 0.5);
    P.hold(e.x0 - 0.1, e.z0 - 0.5, e.x1 + 0.1, e.z1 + 0.15);
    P.hold(gx - 1.2, e.z1, gx + 1.2, D);
    if (strip2 > 2)
      equip(
        b,
        mb,
        lod,
        r,
        P,
        ['bikes', 'bench', 'vend', 'bench', 'tree', 'bush', 'tree', 'bush'].slice(0, b.w > 20 ? 8 : 4),
        { edge: false },
      );
    if (b.w > 15)
      for (const x of [e.x0 + 0.4, e.x1 - 0.4]) at(mb, x, 0, e.z0 + 0.5, x < 0 ? -0.8 : -2.3, () => lamp(mb, lod, 7));
    if (!lod) person(mb, lod, r, gx + 2, D - 0.8, 3);
  },
});
const garden = A({
  w: [4.6, 30],
  d: [7.5, 34],
  id: 'open_community_garden',
  zh: '社区花园',
  zones: { core: 0.03, mix: 0.05, home: 0.03, tower: 0.04, old: 0.08, hill: 0.05, pub: 0.04, work: 0.02 },
  plan: (b, rng) => ({ ...planPark(b, rng), mural: rng.chance(0.4), hut: rng.pick([0xd3ae82, 0x8fb0a0, 0xe4c9a8]) }),
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      pw = clamp(b.w * 0.22, 1.05, 1.8),
      px = b.w < 8 ? s.side * (X - pw / 2 - 0.6) : s.side * X * 0.15,
      zt = D - Math.min(2.6, b.d * 0.22),
      zb = -D + Math.min(4.2, b.d * 0.28),
      B = base(b, mb, lod, { hex: s.path, mat: s.pm, gate: [px - pw / 2, px + pw / 2], maxDepth: 2 }),
      P = new Plot(b, 0.55),
      n = Math.max(2, Math.round((zt - zb) / 2.1)),
      dz = (zt - zb) / n;
    P.hold(px - pw / 2, zb, px + pw / 2, D);
    for (const [a, c] of [
      [-X + 0.7, px - pw / 2 - 0.15],
      [px + pw / 2 + 0.15, X - 0.7],
    ]) {
      if (c - a < 0.9) continue;
      const m = Math.max(1, Math.round((c - a) / 4.2)),
        dx = (c - a) / m;
      for (let i = 0; i < m; i++)
        for (let j = 0; j < n; j++) {
          const q = {
              x0: a + i * dx + 0.12,
              x1: a + (i + 1) * dx - 0.32,
              z0: zb + j * dz + 0.2,
              z1: zb + (j + 1) * dz - 0.45,
            },
            k = r.next(),
            rr = new Rng(r.uint());
          P.hold(q.x0, q.z0, q.x1, q.z1);
          if (k < 0.12 && q.x1 - q.x0 > 2 && lod < 2) {
            prop(mb, 'bench', (q.x0 + q.x1) / 2, 0, (q.z0 + q.z1) / 2, 0);
            continue;
          }
          bed(mb, lod, rr, q, 0.8, true);
          if (lod > 1 && (i + j) % 3 === 0)
            mb.use([0x8fb866, 0xf2a9c0, 0x7fae58][(i + j) % 3], M.LEAVES).box(
              q.x0,
              0,
              q.z0,
              q.x1,
              G2 + 0.35,
              q.z1,
              'xXYzZ',
            );
        }
    }
    if (b.w > 5.5) {
      const w = Math.min(2.6, b.w - 2.4),
        x = -s.side * (X - w / 2 - 0.7);
      if (P.take(x, -D + 1.6, w + 0.4, 2))
        gardenShed(mb, x - w / 2, -D + 0.7, w, 1.7, 0, { wood: true, hex: s.hut }, lod);
    }
    if (b.w > 9) {
      const p = P.find(r, 4.2, 2.4, { z1: zb + 0.4 });
      if (p) at(mb, p.x, 0, p.z, p.yaw, () => pergola(mb, lod, 4, 2, 0x6fb45c));
    }
    for (let i = 0; i < 3; i++) {
      const p = P.find(r, 1.5, 1.4, { edge: true });
      if (p) at(mb, p.x, 0, p.z, 0, () => farmBits(mb, lod, r, [0, 3, 1][i]));
    }
    const low = b.w > 8 && P.find(r, 2.4, 2.4, { edge: true });
    if (low) tree(b, mb, lod, 'tree_round_s', low.x, low.z, 0.8);
    front(b, mb, lod, { kind: s.v < 0.5 ? 'picket' : 'wood', h: 0.9 }, [[px - pw / 2, px + pw / 2]]);
    fenceLot(mb, b, { kind: 'block', h: s.mural ? 2 : 1.3, sides: 'rbl', hex: 0xe3ddcf, piers: false }, lod);
    if (s.mural && lod < 2) {
      const y = lod ? 0.12 : 0.03,
        cl = [0x8fc4e8, 0xf2b33c, 0xf2a9c0, 0x8cc66e, 0x9a86c8],
        m = Math.max(3, Math.round(b.w / 1.8));
      for (let i = 0; i < m; i++) {
        const x0 = -X + 0.5 + ((b.w - 1) * i) / m,
          x1 = -X + 0.5 + ((b.w - 1) * (i + 1)) / m;
        mb.use(cl[(i + (b.seed % 5)) % 5], M.PLAIN).box(x0, 0.35, -D + 0.26 + y, x1, 1.75, -D + 0.26 + y, 'Z');
        if (!lod) {
          mb.use(WHITE, M.PLAIN);
          disc(mb, (x0 + x1) / 2, 1.05 + (i % 2) * 0.25, -D + 0.315, 0.22, 8);
          mb.use(cl[(i + 2) % 5], M.PLAIN);
          disc(mb, (x0 + x1) / 2, 1.05 + (i % 2) * 0.25, -D + 0.34, 0.1, 7);
        }
      }
    }
    if (!lod) {
      person(mb, lod, r, px, 0, undefined, ['person_oldlady', 'person_housewife', 'person_oldman']);
      if (b.w > 7) for (const x of [px + s.side * -1.9]) prop(mb, 'flower_pots', x, 0, D - 0.85, 0);
    }
  },
});
const dogs = A({
  w: [13, 80],
  d: [12, 70],
  id: 'open_dog_park',
  zh: '狗狗乐园',
  zones: { mix: 0.025, home: 0.02, tower: 0.05, pub: 0.05, hill: 0.02 },
  plan: planPark,
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      S = b.w * b.d,
      zf = D - 4.6,
      { P, px } = parkBase(b, mb, lod, s, { yard: { x0: -X, x1: X, z0: zf, z1: D }, gate: 2 }),
      lk = 1.6,
      hx = [0x9db0b8, 0xb98a5e][s.v2 < 0.5 ? 0 : 1],
      kind = s.v2 < 0.5 ? 'mesh' : 'picket',
      q = { x0: -X + 0.5, x1: X - 0.5, z0: -D + 0.5, z1: zf - 0.2 },
      split = S > 700;
    fence(
      mb,
      [
        [q.x0, q.z1],
        [q.x1, q.z1],
        [q.x1, q.z0],
        [q.x0, q.z0],
      ],
      0,
      { kind, h: 1.3, hex: hx, closed: true, gates: [[px - q.x0 - lk / 2, px - q.x0 + lk / 2]], piers: false },
      lod,
    );
    P.hold(q.x0 - 0.3, q.z1 - 2.6, q.x1 + 0.3, q.z1 + 0.35);
    fence(
      mb,
      [
        [px - lk / 2 - 0.45, q.z1 - 0.2],
        [px - lk / 2 - 0.45, q.z1 - 2],
        [px + lk / 2 + 0.45, q.z1 - 2],
        [px + lk / 2 + 0.45, q.z1 - 0.2],
      ],
      0,
      { kind, h: 1.3, hex: hx, gates: [[2.2, 3.4]], piers: false },
      lod,
    );
    if (split) {
      const x = -s.side * X * 0.3;
      if (Math.abs(x - px) > 1.8) {
        fence(
          mb,
          [
            [x, q.z1 - 0.3],
            [x, q.z0 + 0.3],
          ],
          0,
          { kind, h: 1, hex: hx },
          lod,
        );
        P.hold(x - 0.2, q.z0, x + 0.2, q.z1);
      }
    }
    const run = { x0: q.x0 + 0.5, x1: q.x1 - 0.5, z0: q.z0 + 0.5, z1: q.z1 - 2.6 },
      put = (w, d, fn) => {
        const p = P.find(r, w, d, { turn: true, gap: 0.6, ...run });
        if (p && lod < 2) at(mb, p.x, 0, p.z, p.yaw, fn);
      };
    const c = s.hue;
    for (let k = 0; k < (S > 700 ? 2 : 1); k++) {
      put(4.6, 1.2, () => {
        mb.use(c, M.PLAIN);
        mb.quad([-2.2, 0.02, 0.45], [0, 1.4, 0.45], [0, 1.4, -0.45], [-2.2, 0.02, -0.45]);
        mb.quad([0, 1.4, 0.45], [2.2, 0.02, 0.45], [2.2, 0.02, -0.45], [0, 1.4, -0.45]);
        mb.use(WHITE, M.PLAIN);
        for (const z of [0.45, -0.45]) {
          const t = [
            [-2.2, 0.02, z],
            [2.2, 0.02, z],
            [0, 1.4, z],
          ];
          mb.tri(...(z > 0 ? t : t.reverse()));
        }
      });
      put(3.4, 1.2, () => {
        mb.use(YEL, M.PLAIN);
        if (!lod)
          mb.tube(
            Array.from({ length: 9 }, (_, i) => [-1.4 + i * 0.35, 0.36, Math.sin(i * 0.5) * 0.25]),
            0.34,
            8,
          );
      });
      put(5, 0.8, () => {
        if (!lod)
          for (let i = 0; i < 6; i++) mb.use(i % 2 ? RED : WHITE, M.PLAIN).cyl(-2.1 + i * 0.84, 0, 0, 0.035, 1.1, 5);
      });
      put(1.6, 0.6, () => {
        if (!lod) {
          mb.use(STEEL, M.PLAIN).cyl(0, 0, 0, 0.04, 0.6, 5);
          mb.use(RED, M.PLAIN).tube(
            Array.from({ length: 11 }, (_, i) => [
              Math.cos((i / 10) * TAU) * 0.42,
              1.0 + Math.sin((i / 10) * TAU) * 0.42,
              0,
            ]),
            0.045,
            4,
          );
        }
      });
    }
    equip(
      b,
      mb,
      lod,
      r,
      P,
      ['treeL', 'bench', 'bench', 'tree', 'treeL', 'bench', 'tree', 'treeL'].slice(0, 4 + Math.min(4, S / 250)),
      run,
    );
    equip(b, mb, lod, r, P, ['map', 'vend', 'bikes', 'water', 'bench'], { z0: zf + 0.3, z1: D - 0.8 });
    front(b, mb, lod, { kind: 'hedge', h: 0.8, w: 0.24 }, [[px - 1.1, px + 1.1]], 0.3);
    if (!lod)
      for (let i = 0; i < Math.min(6, 2 + S / 200); i++)
        person(mb, lod, r, r.f(run.x0, run.x1), r.f(run.z0, run.z1), undefined, [
          'person_dogwalker',
          'person_dogwalker',
          'person_polo',
          'person_casual_f',
        ]);
  },
});
const nursery = A({
  w: [11, 90],
  d: [13, 80],
  id: 'open_tree_nursery',
  zh: '苗木园',
  zones: { SUBURB: 0.05, HILLSIDE: 0.03, RES_LOW: 0.03, FARM: 0.08, TECH: 0.02, DANCHI: 0.015, MIXED: 0.01 },
  plan: (b, rng) => ({
    g: vary(rng, rng.pick([0xb9a27c, 0xa98a66, 0xb7c088]), 0.05),
    side: rng.sign(),
    v: rng.next(),
    v2: rng.next(),
    acc: rng.pick([0x3f9a78, 0xb98a5e, 0x5f8a78]),
  }),
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      px = s.side * (X - 2.4),
      hx = px + (s.side > 0 ? -1.7 : 1.7),
      Fz = D - Math.min(6, b.d * 0.3),
      ox0 = -X + 0.8,
      ox1 = X - 0.8,
      L = [],
      sheds = b.w > 14;
    base(b, mb, lod, {
      hex: s.g,
      mat: M.SOIL,
      gate: [px - 1.6, px + 1.6],
      car: true,
      maxDepth: 5,
      yards: [
        { x0: -X, x1: X, z0: Fz, z1: D, hex: 0xcfc7b5, mat: M.GRAVEL },
        { x0: px - 1.7, x1: px + 1.7, z0: -D + 1, z1: Fz, hex: 0xcfc7b5, mat: M.GRAVEL },
      ],
    });
    const a0 = s.side > 0 ? ox0 : hx + 0.3,
      a1 = s.side > 0 ? hx - 0.3 : ox1;
    let z = -D + 0.9,
      k = 0;
    while (z < Fz - 1.2) {
      const t = r.i(0, 5),
        dp = [2.6, 1.6, 2.2, 1.3, 3, 1.6][t];
      if (z + dp > Fz - 0.2) break;
      L.push([z, dp, t, r.uint()]);
      z += dp + 0.75;
      k++;
    }
    const every = Math.ceil(L.length / 6),
      dens = clamp(780 / (b.w * b.d), 0.3, 1);
    for (const [k1, [z0, dp, t, sd]] of L.entries()) {
      if (lod > 1 && k1 % every) continue;
      const v = new Rng(sd),
        W = a1 - a0,
        zc = z0 + dp / 2,
        g = v.pick([0x6fb45c, 0x5ba35a, 0x8cc66e, 0x4f9a5f]);
      if (lod) {
        mb.use(t === 4 ? 0xf4b9cc : g, M.LEAVES).box(
          a0 + 0.3,
          lod > 1 ? G2 : 0,
          z0 + 0.3,
          a1 - 0.3,
          [2.2, 1, 2.6, 0.7, 2.4, 1.5][t],
          z0 + dp - 0.3,
          'xXYzZ',
        );
        continue;
      }
      if (t === 0) {
        const n = Math.max(2, Math.round((W / 1.9) * Math.min(1, dens * 1.3)));
        for (let i = 0; i < n; i++)
          yardTree(mb, a0 + ((i + 0.5) * W) / n, 0, zc, v.f(2.2, 3), { kind: 'pine' }, v, dens < 0.6 ? 1 : 0);
      } else if (t === 1)
        for (let i = 0; i < 2; i++)
          mb.use(g, M.LEAVES).box(a0 + 0.2, 0, z0 + 0.1 + i * 0.85, a1 - 0.2, 0.9, z0 + 0.6 + i * 0.85, 'xXYzZ');
      else if (t === 2) {
        const n = Math.max(3, Math.round((W / 1.1) * dens));
        for (let i = 0; i < n; i++)
          for (const e of [0.25, 0.75])
            mb.use(v.chance(0.3) ? mixHex(g, 0xffffff, 0.15) : g, M.LEAVES).cyl(
              a0 + ((i + 0.5) * W) / n,
              0,
              z0 + dp * e,
              0.38,
              v.f(1.7, 2.6),
              6,
              { r1: 0.04, cap: false },
            );
      } else if (t === 3) {
        mb.use(0x6f7d92, M.PLAIN).box(a0, 0, z0, a1, 0.06, z0 + dp, 'xXYzZ');
        const n = Math.max(3, Math.round((W / 0.6) * dens));
        for (let i = 0; i < n; i++)
          for (const e of [0.28, 0.74]) {
            const x = a0 + ((i + 0.5) * W) / n;
            mb.use(0xb5715a, M.PLAIN).cyl(x, 0.06, z0 + dp * e, 0.13, 0.24, 5, { r1: 0.18, cap: false });
            mb.use(v.pick([g, 0xf2a9c0, 0xf2b33c, 0x8cc66e, RED]), M.LEAVES).cyl(x, 0.28, z0 + dp * e, 0.24, 0.36, 5, {
              r1: 0.1,
            });
          }
      } else if (t === 4) {
        const n = Math.max(2, Math.round((W / 2.6) * Math.min(1, dens * 1.2)));
        for (let i = 0; i < n; i++)
          yardTree(
            mb,
            a0 + ((i + 0.5) * W) / n,
            0,
            zc,
            v.f(2.4, 3.2),
            { kind: v.chance(0.5) ? 'sakura' : 'round' },
            v,
            dens < 0.7 ? 1 : 0,
          );
      } else {
        const n = Math.max(2, Math.round((W / 1.4) * dens));
        for (let i = 0; i < n; i++) {
          const x = a0 + ((i + 0.5) * W) / n;
          mb.use(0x8f6a4a, M.WOOD).cyl(x, 0, zc, 0.04, 1, 4, { cap: false });
          mb.use(g, M.LEAVES).sphere(x, 1.35, zc, 0.52, 7, 5);
        }
      }
    }
    const P = new Plot(b, 0.6);
    P.hold(px - 1.7, -D, px + 1.7, D);
    if (sheds && lod < 2) {
      const w = Math.min(7, b.w * 0.34),
        x = -s.side * (X - w / 2 - 0.9),
        q = { x0: x - w / 2, x1: x + w / 2, z0: Fz + 0.2, z1: Math.min(D - 1.6, Fz + 3.8) };
      if (P.take(x, (q.z0 + q.z1) / 2, w, q.z1 - q.z0)) {
        mb.use(0xe4dcc8, M.CORRUGATED).box(q.x0, 0, q.z0, q.x1, 2.4, q.z1, 'xXzZ');
        mb.use(s.acc, M.ROOF_METAL).box(q.x0 - 0.3, 2.4, q.z0 - 0.15, q.x1 + 0.3, 2.56, q.z1 + 0.9, 'xXyYzZ');
        if (!lod) {
          door(mb, q.x0 + 1, 0, q.z1, 1.4, 2, { kind: 'double', hex: 0x8f6a4a }, lod);
          if (w > 4.5) windowGeo(mb, q.x1 - 1.4, 0.95, q.z1, 1.6, 1, {}, lod);
          fasciaSign(mb, x + 0.6, 2.62, q.z1 + 0.7, Math.min(3, w - 1), 0.62, { slot: 9, group: 'old' }, r, lod);
        }
      }
    }
    if (lod < 2) {
      prop(mb, 'truck_kei', px + s.side * 0.3, 0, Fz - 3 > -D + 3 ? Fz - 3 : 0, 0, 1, 3);
      const p = P.find(r, 2.4, 1.2, { z0: Fz });
      if (p) prop(mb, 'flower_pots', p.x, 0, p.z, 0);
      const c = P.find(r, 1.4, 1.2, { z0: Fz });
      if (c) prop(mb, 'crates', c.x, 0, c.z, 0);
    }
    fenceLot(
      mb,
      b,
      {
        kind: s.v < 0.5 ? 'hedge' : 'mesh',
        h: 1.2,
        inset: s.v < 0.5 ? 0.42 : 0.25,
        w: 0.24,
        gates: [[px - 1.6, px + 1.6]],
        piers: false,
      },
      lod,
    );
    if (!lod) nobori(mb, px - s.side * 3.4, 0, D - 1.1, { n: 2, group: 'old' }, r, lod);
    person(mb, lod, r, px, Fz - 0.4, 0, ['person_worker']);
  },
});
const graves = A({
  w: [7.5, 40],
  d: [9, 44],
  id: 'open_graveyard',
  zh: '街角小墓地',
  zones: { old: 0.05, home: 0.015, hill: 0.04, mix: 0.015, land: 0.06, HERITAGE: 0.07 },
  plan: (b, rng) => ({
    g: vary(rng, rng.pick([0xcfccc2, 0xb7c49a, 0xd3cfc4]), 0.04),
    side: rng.sign(),
    v: rng.next(),
    wall: vary(rng, rng.pick([0xf2ece0, 0xb9c0c2, 0xe6d6ba])),
    tree: rng.pick(['tree_sakura', 'tree_pine', 'tree_ginkgo', 'tree_camphor']),
  }),
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      px = s.side * X * 0.12,
      pw = 1.6,
      zt = D - 3.4,
      z0 = -D + 1,
      B = base(b, mb, lod, {
        hex: s.g,
        mat: M.GRAVEL,
        gate: [px - pw / 2, px + pw / 2],
        maxDepth: 2.6,
        yards: [{ x0: px - pw / 2, x1: px + pw / 2, z0, z1: D, hex: 0xbfc5c8, mat: M.STONE }],
      }),
      P = new Plot(b, 0.7),
      nz = Math.max(1, Math.floor((zt - z0) / 2.1)),
      dz = (zt - z0) / nz;
    P.hold(px - pw / 2, z0, px + pw / 2, D);
    P.hold(-X, z0, X, zt);
    const STO = [0x9aa3aa, 0xb5bcc0, 0x8a949c, 0xc3c8c8, 0x7f8c94, 0xb0a99c],
      area = b.w * b.d,
      simple = area > 700;
    for (let j = 0; j < nz; j++)
      for (const [a, c] of [
        [-X + 0.8, px - pw / 2 - 0.2],
        [px + pw / 2 + 0.2, X - 0.8],
      ]) {
        if (lod > 1 && j % Math.ceil(nz / 4)) continue;
        const n = Math.floor((c - a) / (simple ? 1.7 : 1.45)),
          zc = z0 + (j + 0.5) * dz;
        if (lod) {
          if (n > 0)
            mb.use(0x939da4, M.STONE).box(a + 0.2, lod > 1 ? G2 : 0, zc - 0.4, c - 0.2, 1.15, zc + 0.3, 'xXYzZ');
          continue;
        }
        for (let i = 0; i < n; i++) {
          const x = a + ((i + 0.5) * (c - a)) / n,
            hx = r.pick(STO),
            h = r.f(0.75, 1.15),
            u = r.next(),
            w = r.next();
          if (u < 0.05) {
            shrub(mb, x, 0, zc, 0.4, r, 0);
            continue;
          }
          mb.use(mixHex(hx, 0xffffff, 0.25), M.STONE).cbox(x, 0, zc + 0.1, 1.05, 0.2, 1.25, 'xXYzZ');
          if (u < 0.85) {
            mb.use(hx, M.STONE).cbox(x, 0.2, zc - 0.12, 0.62, 0.28, 0.62, 'xXYzZ');
            mb.cbox(x, 0.48, zc - 0.12, 0.34, h, 0.34, 'xXYzZ');
          } else mb.use(hx, M.STONE).cbox(x, 0.2, zc - 0.12, 0.85, h * 0.8, 0.2, 'xXYzZ');
          if (w < 0.45)
            for (const e of [-0.3, 0.3])
              mb.use(r.pick([0xf2a9c0, 0xf6e06a, WHITE, 0xb58be0]), M.LEAVES).cyl(
                x + e,
                0.2,
                zc + 0.42,
                0.04,
                0.34,
                4,
                { r1: 0.12 },
              );
          if (w > 0.72 && !simple) {
            mb.use(0xd8c49a, M.WOOD);
            for (let q = 0; q < 2; q++) mb.cbox(x - 0.15 + q * 0.2, 0, zc - 0.68, 0.09, 1.7 + q * 0.2, 0.025, 'xXYzZ');
          }
        }
      }
    // tap with buckets under a roof, row of small stone figures with red bibs, tree
    const wx = -s.side * (X - 1.7);
    if (P.take(wx, D - 1.7, 2, 1.4))
      at(mb, wx, 0, D - 1.7, 0, () => {
        if (lod > 1) return;
        mb.use(0x8f6a4a, M.WOOD);
        if (!lod) for (const x of [-0.8, 0.8]) for (const z of [-0.45, 0.45]) mb.cbox(x, 0, z, 0.1, 2, 0.1, 'xXzZ');
        if (lod) mb.use(0x5f6f88, M.ROOF_TILE).cbox(0, 2, 0, 2.2, 0.4, 1.5, 'xXYzZ');
        else
          gableRoof(
            mb,
            -0.85,
            -0.5,
            0.85,
            0.5,
            2,
            0.45,
            { hex: 0x5f6f88, over: 0.25, gable: 0x8f6a4a, gableMat: M.WOOD, ridge: false },
            lod,
          );
        if (!lod) {
          mb.use(0xb5bcc0, M.STONE).cbox(0, 0, -0.1, 0.9, 0.6, 0.5);
          for (let i = 0; i < 4; i++)
            mb.use(0xb98a5e, M.WOOD).cyl(-0.55 + i * 0.37, 0, 0.36, 0.11, 0.24, 6, { r1: 0.13 });
        }
      });
    const jx = s.side * (X - 1.6);
    if (P.take(jx, D - 1.6, 2.2, 1))
      at(mb, jx, 0, D - 1.6, 0, () => {
        if (lod) return;
        mb.use(0xb9c0c2, M.STONE).cbox(0, 0, 0, 2.1, 0.25, 0.8, 'xXYzZ');
        for (let i = 0; i < 5; i++) {
          const x = -0.82 + i * 0.41;
          mb.use(0xb0b7ba, M.STONE).cyl(x, 0.25, 0, 0.13, 0.42, 6, { r1: 0.09 });
          mb.sphere(x, 0.76, 0, 0.11, 6, 4);
          mb.use(RED, M.PLAIN).cyl(x, 0.52, 0, 0.165, 0.12, 6, { r1: 0.12, cap: false });
        }
      });
    const p = P.find(r, 2, 2);
    if (p) tree(b, mb, lod, s.tree, p.x, p.z, 0.55);
    fenceLot(
      mb,
      b,
      {
        kind: s.v < 0.55 ? 'plaster' : s.v < 0.8 ? 'stone' : 'hedge',
        h: s.v < 0.55 ? 1.7 : 1,
        hex: s.v < 0.55 ? s.wall : undefined,
        inset: 0.4,
        gates: [[px - pw / 2 - 0.05, px + pw / 2 + 0.05]],
      },
      lod,
    );
    if (!lod)
      for (const e of [-1, 1]) {
        const x = px + e * (pw / 2 + 0.75),
          z = D - 1.35;
        if (P.take(x, z, 0.6, 0.6, -0.05)) {
          mb.use(0xb9c0c2, M.STONE)
            .cbox(x, 0, z, 0.55, 0.2, 0.55, 'xXYzZ')
            .cyl(x, 0.2, z, 0.11, 0.8, 6, { cap: false })
            .cbox(x, 1, z, 0.42, 0.1, 0.42);
          mb.use(0xffe6b0, M.EMISSIVE, 60).cbox(x, 1.1, z, 0.3, 0.3, 0.3, 'xXzZ');
          mb.use(0xaab2b5, M.STONE).cyl(x, 1.4, z, 0.36, 0.26, 4, {
            r1: 0.05,
            a0: 0.785,
            a1: 0.785 + TAU,
            capBottom: true,
          });
        }
      }
    person(mb, lod, r, px, 0, Math.PI, ['person_oldlady', 'person_oldman']);
  },
});
const plaza = A({
  w: [15, 100],
  d: [15, 95],
  id: 'open_plaza',
  zh: '喷泉广场',
  zones: { core: 0.06, mix: 0.04, tower: 0.05, pub: 0.1 },
  int: [0.25, 1],
  plan: (b, rng) => ({
    g: vary(rng, rng.pick([0xe2d8c8, 0xd9d7d0, 0xe6ddd0, 0xd6c8bc]), 0.03),
    g2: rng.pick([0xcf9c80, 0xb9c4cc, 0xc9b9a4, 0xbfcfc8]),
    p0: rng.i(0, 3),
    side: rng.sign(),
    v: rng.next(),
    v2: rng.next(),
    tree: rng.pick(['tree_zelkova', 'tree_ginkgo', 'tree_sakura', 'tree_camphor', 'tree_palm']),
    acc: rng.pick(OPER),
    round: rng.chance(0.65),
  }),
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      m = Math.min(X, D),
      Rf = clamp(m * 0.34, 2.2, 8),
      gw = Math.min(b.w - 3, 14),
      gx = 0,
      cz = 0,
      big = m > 16,
      areas = [];
    const n = lod > 1 ? 2 : Math.max(1, Math.round(m / 7));
    for (let i = 1; i <= n; i++) {
      const k = i / (n + 0.6),
        x = X * k,
        z = D * k;
      areas.unshift({ x0: -x, x1: x, z0: -z, z1: z, hex: i % 2 ? s.g2 : s.g, mat: M.PAVING, p0: s.p0 });
    }
    if (s.v < 0.5 && lod < 2)
      areas.push(
        { x0: -1.4, x1: 1.4, z0: -D, z1: D, hex: mixHex(s.g2, 0xffffff, 0.3), mat: M.STONE },
        { x0: -X, x1: X, z0: -1.4, z1: 1.4, hex: mixHex(s.g2, 0xffffff, 0.3), mat: M.STONE },
      );
    base(b, mb, lod, { hex: s.g, mat: M.PAVING, gate: [gx - gw / 2, gx + gw / 2], maxDepth: 3, yards: areas });
    const P = new Plot(b, 0.8);
    P.hold(-Rf - 1.4, cz - Rf - 1.4, Rf + 1.4, cz + Rf + 1.4);
    P.hold(-1.6, 0, 1.6, D);
    const g = lod > 1 ? G2 : 0,
      seg = lod > 1 ? 8 : lod ? 12 : 24,
      st = mixHex(s.g, 0xffffff, 0.35);
    if (lod > 1) {
      mb.use(st, M.STONE).cyl(0, g, cz, Rf, 0.5, 6, { cap: false });
      mb.use(0x7cc4e8, M.WATER_STILL);
      field(mb, round(0, cz, Rf, Rf, 6), g + 0.5);
    } else if (s.round) {
      mb.use(st, M.STONE).cyl(0, g, cz, Rf, 0.5, seg, { cap: false });
      arc(mb, 0, cz, Rf, 0.4, g + 0.5, 0, TAU, seg);
      mb.use(0x7cc4e8, M.WATER_STILL).cyl(0, g + 0.38, cz, Rf - 0.4, 0.001, seg);
      if (lod < 2) {
        mb.use(st, M.STONE);
        for (let i = 0; i < seg; i++) {
          const a = (i / seg) * TAU,
            c = ((i + 1) / seg) * TAU,
            q = (t, y) => [Math.cos(t) * (Rf - 0.4), y, cz - Math.sin(t) * (Rf - 0.4)];
          mb.quad(q(c, 0.38), q(a, 0.38), q(a, 0.5), q(c, 0.5));
        }
      }
    } else {
      mb.use(st, M.STONE);
      const o = { x0: -Rf, x1: Rf, z0: cz - Rf * 0.7, z1: cz + Rf * 0.7 };
      strip(mb, outline({ x0: o.x0 + 0.2, x1: o.x1 - 0.2, z0: o.z0 + 0.2, z1: o.z1 - 0.2 }), 0.4, g, g + 0.45, {
        closed: true,
      });
      mb.use(0x7cc4e8, M.WATER_STILL).box(o.x0 + 0.4, g + 0.3, o.z0 + 0.4, o.x1 - 0.4, g + 0.3, o.z1 - 0.4, 'Y');
    }
    if (lod < 2) {
      const jet = (x, z, h, w) => mb.use(0xe6f5fc, M.PLAIN).cyl(x, 0.38, z, w, h, lod ? 4 : 7, { r1: w * 0.3 });
      if (s.v2 < 0.55 && s.round) {
        mb.use(st, M.STONE)
          .cyl(0, 0.3, cz, Rf * 0.12, 1.1, lod ? 6 : 10, { cap: false })
          .cyl(0, 1.4, cz, Rf * 0.1, 0.28, lod ? 7 : 16, { r1: Rf * 0.42, cap: false });
        if (!lod) mb.cyl(0, 1.4, cz, Rf * 0.09, 0.27, 16, { r1: 0.01, cap: false });
        mb.use(0x9fd8f2, M.WATER_STILL).cyl(0, 1.62, cz, Rf * 0.4, 0.02, lod ? 7 : 16);
        mb.use(st, M.STONE)
          .cyl(0, 1.6, cz, Rf * 0.07, 0.7, 8, { cap: false })
          .cyl(0, 2.3, cz, Rf * 0.05, 0.18, 10, { r1: Rf * 0.2 });
        jet(0, cz, 2.9, 0.12);
        if (!lod)
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * TAU,
              c = Math.cos(a),
              d = Math.sin(a);
            mb.use(0xdff2fb, M.PLAIN).tube(
              [
                [c * Rf * 0.41, 1.66, cz + d * Rf * 0.41],
                [c * Rf * 0.5, 1.4, cz + d * Rf * 0.5],
                [c * Rf * 0.56, 0.4, cz + d * Rf * 0.56],
              ],
              0.05,
              4,
            );
          }
      } else {
        const k = lod ? 3 : 7;
        for (let i = 0; i < k; i++) {
          const t = (i / (k - 1)) * 2 - 1;
          jet(t * Rf * 0.65, cz, 1 + (1 - Math.abs(t)) * 1.7, 0.1 + (1 - Math.abs(t)) * 0.06);
        }
      }
    }
    // tree squares with seats round them, trees along the sides, lamps, benches, flags, sculpture, kiosk
    const spots = [];
    const k = big ? [0.62, 0.62] : [0.68, 0.68];
    for (const u of [-1, 1]) for (const v of [-1, 1]) spots.push([u * X * k[0], v * D * k[1]]);
    if (b.w > 45) for (const v of [-1, 1]) spots.push([X * 0.31, v * D * 0.62], [-X * 0.31, v * D * 0.62]);
    spots.forEach(([x, z], i) => {
      const w = clamp(m * 0.2, 1.8, 4),
        hx = s.v2 < 0.5;
      if (!P.take(x, z, w + 1.4, w + 1.4)) return;
      if (lod < 2) {
        mb.use(st, M.STONE);
        if (!lod) {
          strip(
            mb,
            outline({ x0: x - w / 2 + 0.2, x1: x + w / 2 - 0.2, z0: z - w / 2 + 0.2, z1: z + w / 2 - 0.2 }),
            0.4,
            0,
            0.45,
            { closed: true, top: !hx },
          );
          if (hx) {
            mb.use(WOOD, M.WOOD);
            strip(
              mb,
              outline({ x0: x - w / 2 + 0.2, x1: x + w / 2 - 0.2, z0: z - w / 2 + 0.2, z1: z + w / 2 - 0.2 }),
              0.46,
              0.45,
              0.52,
              { closed: true, bottom: true },
            );
          }
        } else mb.cbox(x, 0, z, w, 0.45, w, 'xXzZ');
        mb.use(0x8cc66e, M.GRASS).box(
          x - w / 2 + (lod ? 0 : 0.4),
          0.4,
          z - w / 2 + (lod ? 0 : 0.4),
          x + w / 2 - (lod ? 0 : 0.4),
          0.4,
          z + w / 2 - (lod ? 0 : 0.4),
          'Y',
        );
      }
      if (i < 4 || lod < 2) tree(b, mb, lod, s.tree, x, z, clamp(m / 20, 0.5, 0.85), r.f(0, 6));
    });
    const put = (id, w, d, o = {}) => {
      const p = P.find(r, w, d, { turn: true, ...o });
      if (p && lod < 2) prop(mb, id, p.x, 0, p.z, p.yaw);
    };
    for (let i = 0; i < clamp(m / 4, 2, 7); i++) put(s.v < 0.5 ? 'bench' : 'bench_stone', 2, 1);
    for (let i = 0; i < clamp(m / 9, 1, 4); i++) put('lamp_globe', 1.4, 1.4);
    put('street_clock', 0.9, 0.9);
    put('map_board', 1.8, 0.6);
    put('bin', 1.4, 0.7);
    if (big) {
      const p = P.find(r, 5, 4.4, { edge: true });
      if (p)
        at(mb, p.x, 0, p.z, p.yaw, () => {
          if (lod > 1) {
            mb.use(s.acc, M.PLAIN).cbox(0, 0, 0, 4, 3, 2.8, 'xXYzZ');
            return;
          }
          const q = { x0: -1.9, x1: 1.9, z0: -1.4, z1: 1 };
          hut(mb, lod, q, 2.7, { hex: 0xf4efe4, mat: M.WOOD, roof: s.acc, over: 0.35, faces: lod ? 'xXzZ' : 'xXz' });
          if (!lod) {
            shopFront(mb, q.x0, q.x1, 0, q.z1, 2.7, { kind: 'cafe', front: 0 }, r, lod);
          }
        });
    }
    const f = P.find(r, 5.4, 1, { edge: true });
    if (f && lod < 2 && m > 10)
      at(mb, f.x, 0, f.z, f.yaw, () => {
        for (let i = 0; i < 3; i++) {
          mb.use(0xe9ecee, M.PLAIN).cyl(-2 + i * 2, 0, 0, 0.06, 7.5, lod ? 3 : 6);
          mb.use([s.acc, WHITE, 0x3f7fc4][i], M.PLAIN);
          const q = [
            [-1.93 + i * 2, 6.2, 0],
            [-0.4 + i * 2, 6.1, 0.1],
            [-0.4 + i * 2, 7.1, 0.1],
            [-1.93 + i * 2, 7.2, 0],
          ];
          mb.quad(...q);
          mb.quad(q[3], q[2], q[1], q[0]);
        }
      });
    if (m > 9) {
      const p = P.find(r, 2.6, 2.6);
      if (p && lod < 2)
        at(mb, p.x, 0, p.z, 0.6, () => {
          mb.use(st, M.STONE).cbox(0, 0, 0, 1.6, 0.6, 1.6, 'xXYzZ');
          mb.use(s.acc, M.PLAIN);
          if (s.v < 0.5)
            mb.tube(
              Array.from({ length: lod ? 7 : 19 }, (_, i, a = (i / (lod ? 6 : 18)) * TAU) => [
                Math.cos(a) * 0.9,
                1.75 + Math.sin(a) * 0.95,
                Math.sin(a * 2) * 0.3,
              ]),
              0.17,
              lod ? 4 : 7,
            );
          else {
            mb.cbox(0, 0.6, 0, 0.5, 1.5, 0.5);
            mb.push().translate(0, 2.1, 0).rotateY(0.6);
            mb.use(WHITE, M.PLAIN).cbox(0, 0, 0, 1.2, 0.5, 0.6);
            mb.pop();
            mb.use(YEL, M.PLAIN).sphere(0, 2.98, 0, 0.42, lod ? 6 : 12, lod ? 4 : 8);
          }
        });
    }
    for (let i = 0; i < 8; i++) person(mb, lod, r, r.f(-X * 0.8, X * 0.8), r.f(Rf + 2 < D ? Rf + 1.6 : 0, D - 1));
  },
});
const trucks = A({
  w: [11, 60],
  d: [11, 50],
  id: 'open_food_trucks',
  zh: '餐车集市',
  zones: { core: 0.05, mix: 0.05, tower: 0.02, pub: 0.06, old: 0.015, INDUSTRIAL: 0.02 },
  plan: (b, rng) => ({
    g: vary(rng, rng.pick([0xc9b9a4, 0xb5bac0, 0xd3cfc4]), 0.04),
    gm: rng.pick([M.PAVING, M.ASPHALT, M.GRAVEL]),
    side: rng.sign(),
    v: rng.next(),
    acc: rng.pick(OPER),
    arch: rng.chance(0.6),
  }),
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      gw = Math.min(5, b.w * 0.4),
      B = base(b, mb, lod, { hex: s.g, mat: s.gm, gate: [-gw / 2, gw / 2], car: true, maxDepth: 5 }),
      P = new Plot(b, 0.6),
      tr = [];
    P.hold(-gw / 2, D - 3.5, gw / 2, D);
    const add = (x, z, yaw, w, d) => {
      if (P.take(x, z, w, d, 0.3)) tr.push([x, z, yaw]);
    };
    const n = Math.max(1, Math.floor((b.w - 1.5) / 7.4));
    for (let i = 0; i < n; i++) add(-X + 0.75 + ((i + 0.5) * (b.w - 1.5)) / n, -D + 2.6, -H90, 6.4, 3.4);
    if (b.d > 21 && b.w > 14) {
      const m = Math.min(4, Math.floor((b.d - 12) / 7.4));
      for (let i = 0; i < m; i++)
        for (const u of [-1, 1]) add(u * (X - 2.6), -D + 8.6 + i * 7.4, u > 0 ? Math.PI : 0, 3.4, 6.4);
    }
    tr.forEach(([x, z, yaw], i) => {
      if (lod < 2) prop(mb, i % 3 === 2 ? 'van_delivery' : 'truck_food', x, 0, z, yaw, 1, i + (b.seed % 7));
      else
        mb.use(OPER[i % 7], M.PLAIN).cbox(
          x,
          0,
          z,
          Math.abs(Math.sin(yaw)) > 0.5 ? 6 : 2.4,
          3,
          Math.abs(Math.sin(yaw)) > 0.5 ? 2.4 : 6,
          'xXYzZ',
        );
      if (!lod) {
        const a = yaw === -H90 ? [x + 2.2, z + 2.1] : yaw === 0 ? [x + 2.1, z - 1.6] : [x - 2.1, z + 1.6];
        if (P.take(a[0], a[1], 0.7, 0.7))
          at(mb, a[0], 0, a[1], yaw === -H90 ? 0 : yaw === 0 ? H90 : -H90, () =>
            standSign(mb, 0, 0, 0, { kind: 'aboard' }, r, lod),
          );
      }
    });
    const nt = clamp(Math.round((b.w * b.d) / 34), 2, 14),
      pc = [s.acc, WHITE, 0xf2b33c, 0x3f9a78];
    for (let i = 0; i < nt; i++) {
      const p = P.find(r, 2.5, 2.5, { z0: -D + 4.6 });
      if (p) {
        at(mb, p.x, 0, p.z, 0, () => parasol(mb, lod, r, pc[i % 4]));
        person(mb, lod, r, p.x + 1.1, p.z + 0.2);
      }
    }
    if (b.w * b.d > 260) {
      const p = P.find(r, 6.4, 3.2, { edge: true });
      if (p)
        at(mb, p.x, 0, p.z, p.yaw, () => {
          if (lod > 1) return;
          const q = { x0: -3, x1: 3, z0: -1.2, z1: 1.2 };
          mb.use(s.acc, M.CORRUGATED).box(q.x0, 0, q.z0, q.x1, 2.6, q.z1, lod ? 'xXYzZ' : 'xXYz');
          if (lod) return;
          mb.box(q.x0, 0, q.z1, q.x1, 1.0, q.z1, 'Z')
            .box(q.x0, 2.3, q.z1, q.x1, 2.6, q.z1, 'Z')
            .box(q.x0, 1, q.z1, q.x0 + 0.5, 2.3, q.z1, 'Z')
            .box(q.x1 - 0.5, 1, q.z1, q.x1, 2.3, q.z1, 'Z');
          mb.use(0xffe2b0, M.EMISSIVE, 40).box(q.x0 + 0.5, 1, q.z1 - 0.9, q.x1 - 0.5, 2.3, q.z1 - 0.9, 'Z');
          mb.use(WOOD, M.WOOD).box(q.x0 + 0.4, 0.96, q.z1 - 0.8, q.x1 - 0.4, 1.06, q.z1 + 0.4, 'xXyYzZ');
          awning(mb, q.x0 + 0.3, q.x1 - 0.3, 2.5, q.z1, { depth: 1.2, hex: s.acc }, lod);
        });
    }
    if (lod < 2) {
      if (s.arch) {
        mb.use(DARK, M.PLAIN);
        for (const e of [-1, 1]) mb.cbox(e * (gw / 2 + 0.3), 0, D - 0.5, 0.2, 3.7, 0.2, 'xXYzZ');
        mb.use(s.acc, M.PLAIN).cbox(0, 3.0, D - 0.5, gw + 0.4, 0.95, 0.26, 'xXyYzZ');
        mb.sign('h', 40 + (b.seed % 20), 0, 3.48, D - 0.37 + (lod ? 0.1 : 0.025), 3.2, 0.8);
      }
      const poles = [
        [-X + 0.6, D - 0.7],
        [X - 0.6, D - 0.7],
        [X - 0.6, -D + 0.55],
        [-X + 0.6, -D + 0.55],
      ];
      mb.use(WOOD, M.WOOD);
      for (const [x, z] of poles) mb.cyl(x, 0, z, 0.07, 4.6, lod ? 3 : 6);
      if (!lod)
        for (const [a, c] of [
          [0, 2],
          [1, 3],
          [0, 1],
          [2, 3],
        ]) {
          const p = poles[a],
            q = poles[c],
            k = 14,
            y = (t) => 4.5 - 0.9 * (1 - (2 * t - 1) ** 2) - (a === 1 ? 0.12 : 0),
            Q = (t) => [p[0] + (q[0] - p[0]) * t, y(t), p[1] + (q[1] - p[1]) * t];
          mb.use(DARK, M.PLAIN).tube(
            Array.from({ length: 9 }, (_, i) => Q(i / 8)),
            0.012,
            3,
          );
          for (let i = 1; i < k; i++) {
            const u = Q(i / k);
            mb.use(0xffdf9a, M.EMISSIVE, 160).cbox(u[0], u[1] - 0.16, u[2], 0.11, 0.14, 0.11, 'xXyzZ');
          }
        }
    }
    front(b, mb, lod, { kind: 'wood', h: 0.8 }, [[-gw / 2 - 0.5, gw / 2 + 0.5]]);
    fenceLot(mb, b, { kind: s.v < 0.5 ? 'metal' : 'mesh', h: 1.6, sides: 'rbl', piers: false }, lod);
    const w = P.find(r, 1.4, 1.3, { edge: true });
    if (w && !lod) {
      mb.use(0x7fb2e0, M.PLAIN).cbox(w.x, 0, w.z, 1.1, 2.2, 1.1);
      mb.use(WHITE, M.PLAIN).cbox(w.x, 2.2, w.z, 1.16, 0.12, 1.16, 'xXyYzZ');
    }
  },
});

// ================================================================================================ utilities, storage
const storage = A({
  w: [7, 80],
  d: [11, 80],
  id: 'open_storage_boxes',
  zh: '集装箱自助仓库',
  zones: { core: 0.015, mix: 0.05, home: 0.025, old: 0.03, hill: 0.01, work: 0.09, tower: 0.01, FARM: 0.03 },
  plan: (b, rng) => ({
    g: vary(rng, rng.pick([0xb5bac0, 0xc9c6bb, 0x9aa1ab]), 0.04),
    gm: rng.pick([M.ASPHALT, M.GRAVEL, M.CONCRETE]),
    side: rng.sign(),
    v: rng.next(),
    body: vary(rng, rng.pick([0xf2b33c, 0xef8a4a, 0xd9e2e8, 0x7fb2e0, 0x9dbfa2])),
    dr: rng.pick([0x3f7fc4, 0xe5522f, 0x3f9a78, 0xf4f4f0, 0xf2b33c]),
    acc: rng.pick(OPER),
    two: rng.chance(0.45),
  }),
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      m = 0.5,
      dep = 2.5,
      sd = s.side,
      lane = 4.2,
      W = b.w - 2 * m,
      blocks = [];
    let gx;
    if (W < 9.6) {
      const x = sd * (X - m);
      blocks.push([x, -sd]);
      gx = [sd > 0 ? -X + m : -X + m + dep + 0.3, sd > 0 ? X - m - dep - 0.3 : X - m];
    } else {
      const n = Math.max(1, Math.floor((W + 0.01) / (2 * dep + lane))),
        mw = W / n;
      for (let i = 0; i < n; i++) {
        blocks.push([-X + m + i * mw, 1], [-X + m + (i + 1) * mw - (i < n - 1 ? 0.06 : 0), -1]);
      }
      gx = [-X + m + dep + 0.4, -X + m + mw - dep - 0.4];
      if (gx[1] - gx[0] > 6) gx = [(gx[0] + gx[1]) / 2 - 3, (gx[0] + gx[1]) / 2 + 3];
    }
    base(b, mb, lod, { hex: s.g, mat: s.gm, gate: gx, car: true, maxDepth: 6 });
    const zf = D - (blocks.length > 2 ? 7 : 1.4),
      z0 = -D + m,
      L = zf - z0,
      h = 2.6;
    const lv = s.two && L > 9 ? 2 : 1;
    for (const [x, dir] of blocks)
      for (let k = 0; k < lv; k++) {
        if (lod > 1 && k && blocks.length > 6) continue;
        const len = k ? L - 3.4 : L,
          n = Math.max(1, Math.floor(len / 6.06)),
          u = len / n;
        for (let i = 0; i < n; i++) {
          const za = z0 + i * u + 0.04,
            zb = z0 + (i + 1) * u - 0.04,
            y = k * (h + 0.06) + (lod > 1 ? 0 : 0.12),
            x0 = Math.min(x, x + dir * dep),
            x1 = Math.max(x, x + dir * dep),
            hx = r.chance(0.2) ? mixHex(s.body, 0xffffff, 0.35) : s.body,
            nd = blocks.length > 3 ? 2 : clamp(Math.round(u / 1.5), 2, 4);
          if (lod && i) continue;
          const zB = lod ? z0 + len : zb,
            top = lod > 1 && lv > 1 && blocks.length > 6 ? 2 * h : y + h;
          mb.use(hx, M.CORRUGATED).box(x0, y, za, x1, top, zB, 'xXzZ');
          mb.use(mixHex(hx, 0xffffff, 0.3), M.ROOF_METAL).box(x0, top, za, x1, top, zB, 'Y');
          if (lod) continue;
          onWall(mb, x + dir * dep, dir > 0 ? zb : za, x + dir * dep, dir > 0 ? za : zb, (l) => {
            for (let d = 0; d < nd; d++) {
              const a = 0.15 + ((l - 0.3) * d) / nd + 0.05,
                e = 0.15 + ((l - 0.3) * (d + 1)) / nd - 0.05;
              mb.use(s.dr, M.PLAIN).box(a, y + 0.12, 0, e, y + 2.25, 0.05, 'xXYZ');
              mb.use(0xc9d2d8, M.PLAIN).box(e - 0.14, y + 1.0, 0.05, e - 0.08, y + 1.2, 0.09, 'Z');
              at(mb, (a + e) / 2, 0, 0.075, 0, () => digits(mb, 10 * (k + 1) + d + i * nd, 0, y + 1.9, 0.22, 2, 0));
            }
          });
          mb.use(0x8b99a8, M.PLAIN);
          if (!k) for (const z of [za + 0.3, zb - 0.3]) mb.box(x0 + 0.1, 0, z - 0.15, x1 - 0.1, 0.12, z + 0.15, 'xXzZ');
        }
        if (k && !lod) {
          const xo = x + dir * dep,
            a = dir > 0 ? xo : xo - 0.95,
            y = h + 0.12;
          mb.use(0x9aa5b0, M.METAL_PANEL).box(a, y - 0.08, z0 + 0.05, a + 0.95, y, z0 + L - 0.3, 'xXyYzZ');
          railing(
            mb,
            dir > 0
              ? [
                  [a + 0.9, z0 + L - 0.35],
                  [a + 0.9, z0 + 0.1],
                ]
              : [
                  [a + 0.05, z0 + 0.1],
                  [a + 0.05, z0 + L - 0.35],
                ],
            y,
            { kind: 'bars', step: 0.4 },
            lod,
          );
          for (let j = 0; j <= 2; j++)
            mb.use(STEEL, M.PLAIN).cbox(
              dir > 0 ? a + 0.9 : a + 0.05,
              0,
              z0 + 0.4 + ((L - 1.2) * j) / 2,
              0.08,
              y - 0.08,
              0.08,
              'xXzZ',
            );
        }
      }
    if (lv > 1 && !lod)
      for (const [x, dir] of blocks.slice(0, 2)) {
        const y = h + 0.04,
          x0 = dir > 0 ? x + 0.75 : x - 1.75,
          ze = z0 + L;
        mb.use(0x9aa5b0, M.METAL_PANEL);
        for (let i = 0; i < 12; i++)
          mb.box(
            x0,
            (y * (i + 1)) / 12 - 0.05,
            ze - 0.25 - i * 0.255 - 0.28,
            x0 + 1,
            (y * (i + 1)) / 12,
            ze - 0.25 - i * 0.255,
            'xXyYzZ',
          );
        mb.use(STEEL, M.PLAIN);
        for (const e of [x0 - 0.04, x0 + 1.04]) {
          mb.beam([e, 0.06, ze - 0.2], [e, y, ze - 3.3], 0.05, 0.2);
          mb.beam([e, 1.0, ze - 0.2], [e, y + 0.95, ze - 3.3], 0.05, 0.05);
          mb.cbox(e, 0, ze - 0.2, 0.05, 1.02, 0.05);
        }
      }
    const P = new Plot(b, 0.5);
    for (const [x, dir] of blocks)
      P.hold(Math.min(x, x + dir * (dep + 1)), z0, Math.max(x, x + dir * (dep + 1)), z0 + L);
    P.hold(gx[0], z0, gx[1], D);
    if (lod < 2) {
      prop(mb, r.pick(['truck_kei', 'van_delivery', 'car_wagon']), gx[0] + 1.2, 0, 0, 0, 1, 4);
      const sx = clamp(sd > 0 ? gx[0] - 1 : gx[1] + 1, -X + 1.1, X - 1.1);
      at(mb, sx, 0, D - 0.7, 0, () => {
        mb.use(DARK, M.PLAIN);
        if (!lod) for (const e of [-0.6, 0.6]) mb.cbox(e, 0, -0.05, 0.1, 4.4, 0.1);
        mb.use(s.acc, M.PLAIN).box(-0.95, 2.7, 0, 0.95, 4.6, 0.12, 'xXyYzZ');
        const o = 0.12 + (lod ? 0.1 : 0.025);
        mb.sign('h', 114, 0, 4.2, o, 1.8, 0.45);
        if (!lod) {
          mb.use(WHITE, M.PLAIN).box(-0.85, 2.8, o, 0.85, 3.85, o, 'Z');
          digits(mb, `24h`, 0, 3.55, 0.4, 2, o + 0.025);
          digits(mb, `${3 + (b.seed % 6)}800-`, 0, 3.05, 0.36, 0, o + 0.025);
        }
      });
    }
    fenceLot(mb, b, { kind: 'mesh', h: 1.8, inset: 0.18, sides: 'rbl' }, lod);
    front(b, mb, lod, { kind: 'pipe', h: 0.8, hex: s.acc }, [
      [gx[0], gx[1]],
      [
        clamp(sd > 0 ? gx[0] - 1 : gx[1] + 1, -X + 1.1, X - 1.1) - 1,
        clamp(sd > 0 ? gx[0] - 1 : gx[1] + 1, -X + 1.1, X - 1.1) + 1,
      ],
    ]);
    at(mb, (gx[0] + gx[1]) / 2, 0, -D + 0.35, 0, () => lamp(mb, lod, 5.4));
    if (!lod)
      nobori(
        mb,
        clamp(sd > 0 ? gx[1] + 1.4 : gx[0] - 1.4, -X + 1.4, X - 1.4),
        0,
        D - 0.75,
        { n: 2, gap: 1, group: 'fun' },
        r,
        lod,
      );
  },
  sil: (b, s) => {
    const sd = s.side;
    return b.w < 10.6
      ? [[sd * (b.w / 2 - 1.75), -0.4, 2.5, b.d - 2, 0, 2.6]]
      : [
          [-b.w / 2 + 1.75, -0.4, 2.5, b.d - 3, 0, 2.6],
          [b.w / 2 - 1.75, -0.4, 2.5, b.d - 3, 0, 2.6],
        ];
  },
});
/** Transformer 3.2 x 2.4 m with radiators and bushings. */
function transformer(mb, lod, hex = 0xb9c4cc) {
  const g = lod > 1 ? G2 : 0;
  if (!lod) mb.use(PALE, M.CONCRETE).cbox(0, 0, 0, 4.2, 0.25, 3.2, 'xXYzZ');
  mb.use(hex, M.METAL_PANEL).cbox(0, g + 0.25, 0, 2.6, 2.1, 1.5);
  if (lod) return;
  mb.use(mixHex(hex, 0x3a4660, 0.18), M.PLAIN);
  for (const s of [-1, 1])
    for (let i = 0; i < 6; i++) mb.cbox(-1.05 + i * 0.42, 0.5, s * 1.0, 0.1, 1.6, 0.46, 'xXyYzZ');
  mb.use(hex, M.PLAIN).cyl(-0.9, 2.5, 0.3, 0.05, 0.4, 5);
  mb.push().translate(-1.3, 3.0, 0.3).rotateZ(-H90);
  mb.cyl(0, 0, 0, 0.26, 1.5, 9, { capBottom: true });
  mb.pop();
  mb.use(0xc9785a, M.PLAIN);
  for (let i = 0; i < 3; i++) {
    const x = 0.35 + i * 0.36;
    for (let k = 0; k < 4; k++) mb.cyl(x, 2.35 + k * 0.17, -0.35, 0.12, 0.13, 7, { r1: 0.07 });
    mb.use(STEEL, M.PLAIN).cyl(x, 3.03, -0.35, 0.025, 0.25, 4);
    mb.use(0xc9785a, M.PLAIN);
  }
}
const substation = A({
  w: [7, 50],
  d: [9.5, 50],
  id: 'open_substation',
  zh: '小型变电所',
  zones: { core: 0.012, mix: 0.025, home: 0.018, tower: 0.02, old: 0.02, hill: 0.018, work: 0.04, pub: 0.02 },
  plan: (b, rng) => {
    const c = wallColors(rng, 'industrial');
    return {
      g: vary(rng, 0xc9ccc8, 0.04),
      wall: c.wall,
      side: rng.sign(),
      v: rng.next(),
      met: rng.pick([0xb9c4cc, 0xa9b9a8, 0xc9cfd2, 0x9fb4c4]),
    };
  },
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      gx = s.side * (X - 2.4),
      hall = b.d > 16 || b.w > 14,
      hw = clamp(b.w * 0.4, 3.6, 12),
      q = { x0: s.side > 0 ? -X + 0.9 : X - 0.9 - hw, z0: -D + 0.9 };
    q.x1 = q.x0 + hw;
    q.z1 = q.z0 + clamp(b.d * 0.35, 3.4, 9);
    base(b, mb, lod, {
      hex: s.g,
      mat: M.GRAVEL,
      gate: [gx - 1.7, gx + 1.7],
      car: true,
      maxDepth: 4,
      yards: [{ x0: gx - 1.7, x1: gx + 1.7, z0: -D + 1, z1: D, hex: 0xcfd4d6, mat: M.CONCRETE }],
    });
    const P = new Plot(b, 1);
    P.hold(gx - 1.8, -D, gx + 1.8, D);
    if (hall) {
      const h = 4.4;
      P.hold(q.x0 - 0.4, q.z0 - 0.4, q.x1 + 0.4, q.z1 + 0.8);
      mb.facadeBox(
        q.x0,
        q.z0,
        q.x1,
        q.z1,
        lod > 1 ? -b.drop : 0,
        h,
        { f: M.CONCRETE, b: M.CONCRETE, l: M.CONCRETE, r: M.CONCRETE },
        3,
        h,
        s.wall,
      );
      if (lod < 2) parapet(mb, q, h, { kind: 'coping', h: 0.35, hex: s.wall }, lod);
      else mb.use(0xc3ccd2, M.ROOF_FLAT).box(q.x0, h, q.z0, q.x1, h, q.z1, 'Y');
      if (!lod) {
        rollerDoor(mb, q.x0 + 0.5, Math.min(q.x0 + 3.1, q.x1 - 0.4), 0, q.z1, 3, { hex: 0x9fb4c4 }, lod);
        if (hw > 5.4) {
          door(mb, q.x1 - 1.3, 0, q.z1, 0.95, 2.1, { kind: 'metal' }, lod);
          lampWall(mb, q.x1 - 1.3, 2.5, q.z1, 'box', {}, lod);
        }
        onSide(mb, q, s.side > 0 ? 'r' : 'l', (L) => {
          for (let i = 0; i < Math.floor(L / 1.6); i++)
            vent(mb, 0.9 + i * 1.5, 2.6, 0, { kind: 'grille', w: 0.9 }, lod);
        });
        if (hw > 4) fasciaSign(mb, (q.x0 + q.x1) / 2, 3.35, q.z1, 2.6, 0.62, { slot: 126 }, r, lod);
      }
    }
    const n = clamp(Math.round((b.w * b.d) / 130), 1, 5);
    for (let i = 0; i < n; i++) {
      const p = P.find(r, 4.4, 3.4, { gap: 0.4, tries: 40 });
      if (p) {
        at(mb, p.x, 0, p.z, 0, () => transformer(mb, lod, s.met));
      }
    }
    const m = clamp(Math.round(b.w / 5), 1, 6);
    for (let i = 0; i < m; i++) {
      const w = r.f(1.6, 3),
        p = P.find(r, w, 1.2, { edge: true, turn: false });
      if (p) {
        mb.use(s.met, M.METAL_PANEL).cbox(p.x, lod > 1 ? G2 : 0.1, p.z, w, 2.1, 1.1);
        if (!lod) {
          mb.use(PALE, M.CONCRETE).cbox(p.x, 0, p.z, w + 0.2, 0.1, 1.3, 'xXYzZ');
          mb.use(mixHex(s.met, 0x3a4660, 0.3), M.PLAIN);
          const c = Math.round(w / 0.8);
          for (let j = 1; j < c; j++)
            mb.box(
              p.x - w / 2 + (w * j) / c - 0.02,
              0.2,
              p.z + 0.55,
              p.x - w / 2 + (w * j) / c + 0.02,
              2.1,
              p.z + 0.58,
              'xXZ',
            );
          mb.use(YEL, M.PLAIN);
          mb.tri([p.x - 0.18, 1.35, p.z + 0.6], [p.x + 0.18, 1.35, p.z + 0.6], [p.x, 1.66, p.z + 0.6]);
        }
      }
    }
    if (b.d > 13 && b.w > 10) {
      const p = P.find(r, Math.min(8, b.w - 6), 1.2, { tries: 60, gap: 0.2 }),
        w = Math.min(8, b.w - 6);
      if (p && lod < 2)
        at(mb, p.x, 0, p.z, 0, () => {
          const h = 6.5;
          mb.use(0xb9c4cc, M.PLAIN);
          const t = lod ? 0.2 : 0.09;
          for (const e of [-w / 2 + 0.3, w / 2 - 0.3]) {
            mb.beam([e, 0, 0.4], [e, h, 0], t, t);
            mb.beam([e, 0, -0.4], [e, h, 0], t, t);
            if (!lod) for (let i = 1; i < 5; i++) mb.cbox(e, i * 1.2, 0, 0.05, 0.05, 0.8 * (1 - (i * 1.2) / h));
          }
          mb.cbox(0, h, 0, w, 0.22, 0.22, 'xXyYzZ');
          if (!lod)
            for (let i = 0; i < 3; i++) {
              const x = (i - 1) * w * 0.28;
              mb.use(0xc9785a, M.PLAIN).cyl(x, h - 0.75, 0, 0.09, 0.75, 7);
              mb.use(DARK, M.PLAIN).tube(
                [
                  [x, h - 0.75, 0],
                  [x + 0.1, h - 2.2, 0.1],
                  [x + 0.2, 2.4, 0.15],
                ],
                0.02,
                3,
              );
            }
        });
    }
    const fk = s.v < 0.45 ? 'mesh' : s.v < 0.7 ? 'block' : 'metal';
    for (const g of fenceLot(
      mb,
      b,
      { kind: fk, h: fk === 'mesh' ? 2.2 : 1.9, inset: 0.35, gates: [[gx - 1.7, gx + 1.7]] },
      lod,
    ))
      gate(mb, g, 0, { kind: 'slats', h: 1.8, hex: 0x9db0b8 }, lod);
    if (!lod) {
      const x = gx - s.side * 3.2;
      if (Math.abs(x) < X - 0.8)
        at(mb, x, 0, D - 0.28, 0, () => {
          mb.use(YEL, M.PLAIN).box(-0.4, 0.9, 0, 0.4, 1.6, 0.03, 'xXyYzZ');
          mb.use(DARK, M.PLAIN);
          mb.tri([-0.02, 1.52, 0.05], [-0.2, 1.22, 0.05], [0.04, 1.26, 0.05]);
          mb.tri([-0.04, 1.28, 0.052], [0.2, 1.3, 0.052], [0.02, 0.96, 0.052]);
        });
      weeds(mb, r, -X + 0.6, D - 0.9, X - 0.6, D - 0.6, 8, { tall: 0.3 });
    }
  },
});
const exBox = (b, s) => {
  const x = b.w / 2 - 1.2,
    yard = b.w > 24 ? 6.5 : 0,
    z1 = b.d / 2 - 2.6;
  return { x0: -x + (s.side < 0 ? yard : 0), x1: x - (s.side > 0 ? yard : 0), z0: -b.d / 2 + 1.1, z1 };
};
const exchange = A({
  w: [13, 60],
  d: [14, 55],
  floors: [2, 7],
  floorH: 4.3,
  id: 'open_telephone_exchange',
  zh: '电信局房',
  zones: { core: 0.012, mix: 0.016, home: 0.005, tower: 0.006, old: 0.012, pub: 0.012, work: 0.01, HERITAGE: 0.002 },
  plan(b, rng) {
    const c = wallColors(rng, rng.pick(['civic', 'brick', 'office', 'civic']));
    return {
      g: 0xb9bec2,
      wall: c.wall,
      trim: c.trim,
      dark: c.dark,
      roof: 0xb5c0c8,
      side: rng.sign(),
      v: rng.next(),
      mast: rng.pick(['red', 'red', 'white']),
      mat: rng.pick([M.TILE_SMALL, M.TILE_SMALL, M.CONCRETE, M.BRICK]),
      fac: FAR.PUNCHED,
    };
  },
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      q = exBox(b, s),
      H = b.floors * b.floorH,
      W = q.x1 - q.x0,
      dp = q.z1 - q.z0,
      X = b.w / 2,
      D = b.d / 2,
      n = Math.max(3, Math.round(W / 3.4)),
      bay = W / n,
      ex = s.side > 0 ? q.x1 - bay / 2 : q.x0 + bay / 2,
      yard = b.w > 24,
      gx = yard ? s.side * (X - 3.6) : ex;
    base(b, mb, lod, {
      hex: s.g,
      mat: M.ASPHALT,
      gate: yard ? [gx - 2.2, gx + 2.2] : [gx - 1.5, gx + 1.5],
      car: yard,
      maxDepth: yard ? 5 : 2.2,
    });
    const y0 = lod > 1 ? -b.drop : 0;
    // almost blind walls: a few window strips, louvres for the cooling plant
    if (lod) {
      mb.facadeBox(
        q.x0,
        q.z0,
        q.x1,
        q.z1,
        y0,
        H,
        { f: M.WIN_SMALL, b: s.mat, l: s.mat, r: s.mat },
        bay,
        b.floorH,
        s.wall,
      );
    } else {
      mb.use(s.wall, s.mat).box(q.x0, 0, q.z0, q.x1, H, q.z1, 'xXzZ');
      for (let i = 0; i <= n; i++) {
        const x = q.x0 + i * bay;
        mb.use(mixHex(s.wall, 0xffffff, 0.25), s.mat).box(
          clamp(x - 0.28, q.x0, q.x1 - 0.56),
          0.9,
          q.z1,
          clamp(x + 0.28, q.x0 + 0.56, q.x1),
          H - 0.35,
          q.z1 + 0.32,
          'xXyYZ',
        );
      }
      for (let i = 0; i < n; i++)
        for (let k = 0; k < b.floors; k++) {
          const x = q.x0 + (i + 0.5) * bay,
            y = k * b.floorH,
            u = r.next();
          if (k === 0 && Math.abs(x - ex) < bay / 2) continue;
          if (i % 3 === 1) {
            mb.use(0x9fb0bc, M.LOUVER, bay * 10, 30).box(
              x - bay / 2 + 0.5,
              y + 1,
              q.z1,
              x + bay / 2 - 0.5,
              y + 3.3,
              q.z1 + 0.1,
              'xXyYZ',
            );
            mb.use(mixHex(0x9fb0bc, 0x3a4660, 0.3), M.PLAIN);
            for (let j = 0; j < 5; j++)
              mb.box(
                x - bay / 2 + 0.55,
                y + 1.2 + j * 0.42,
                q.z1 + 0.1,
                x + bay / 2 - 0.55,
                y + 1.3 + j * 0.42,
                q.z1 + 0.14,
                'yYZ',
              );
          } else if (u < 0.6)
            windowGeo(mb, x, y + 1.3, q.z1, Math.min(1.5, bay - 1.45), 1.1, { kind: 'fixed', trim: s.trim }, lod);
        }
      mb.use(s.trim, M.STONE).box(q.x0 - 0.1, H - 0.35, q.z0 - 0.1, q.x1 + 0.1, H - 0.05, q.z1 + 0.42, 'xXyYzZ');
      at(mb, ex, 0, q.z1, 0, () => {
        const cw = Math.min(1.6, bay / 2 - 0.72);
        mb.use(PALE, M.CONCRETE).box(-cw, 2.75, 0, cw, 3, 1.7, 'xXyYZ');
        door(mb, 0, 0, 0.02, 1.8, 2.3, { kind: 'double', hex: 0x6f8aa6 }, lod);
      });
      at(mb, ex, 0, q.z1 + 1.7, 0, () => {
        mb.use(0x2f7fc9, M.PLAIN).box(-1.1, 2.9, 0, 1.1, 3.62, 0.08, 'xXyYzZ');
        name(mb, '电信局', 0, 3.26, 0.56, 0.105);
      });
      onSide(mb, q, 'b', (L) => {
        for (let i = 0; i < 3; i++) pipeRun(mb, L * (0.2 + 0.3 * i), 0.1, H - 0.4, 0, { r: 0.07 }, lod);
      });
      onSide(mb, q, s.side > 0 ? 'r' : 'l', (L) => {
        if (yard) {
          mb.use(0xc9d2d8, M.METAL_PANEL).box(L * 0.3, 0.2, 0, L * 0.3 + 2.6, 2.6, 1.1, 'xXyYZ');
          mb.use(STEEL, M.PLAIN).cyl(L * 0.3 + 0.5, 2.6, 0.55, 0.14, H - 1.6, 8);
          vent(mb, L * 0.7, 3.2, 0, { kind: 'grille', w: 1.6 }, lod);
          rollerDoor(mb, L * 0.7 - 1.4, L * 0.7 + 1.4, 0, 0, 2.7, {}, lod);
        }
      });
    }
    if (lod < 2) parapet(mb, q, H, { kind: 'coping', h: 0.8, hex: s.wall, roof: s.roof }, lod);
    else mb.use(s.roof, M.ROOF_FLAT).box(q.x0, H, q.z0, q.x1, H, q.z1, 'Y');
    const mx = (q.x0 + q.x1) / 2 - s.side * W * 0.2,
      mz = (q.z0 + q.z1) / 2,
      mh = clamp(H * 1.1, 11, 26),
      w0 = Math.min(3.4, dp * 0.32),
      g = H; // lattice mast with dishes, red and white
    const lv = lod > 1 ? 3 : lod ? 4 : 7,
      hw = (k) => (w0 / 2) * (1 - (0.68 * k) / lv),
      t = lod > 1 ? 0.35 : lod ? 0.22 : 0.11;
    for (let k = 0; k < lv; k++) {
      const ya = g + (mh * k) / lv,
        yb = g + (mh * (k + 1)) / lv,
        a = hw(k),
        c = hw(k + 1),
        C = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ];
      mb.use(s.mast === 'red' && k % 2 === 0 ? 0xe5522f : 0xf4f4ee, M.PLAIN);
      if (lod > 1) {
        mb.cyl(mx, ya, mz, a * 1.1, yb - ya, 4, { r1: c * 1.1, cap: k === lv - 1 });
        continue;
      }
      C.forEach(([u, v], i) => {
        const [u2, v2] = C[(i + 1) % 4];
        mb.beam([mx + u * a, ya, mz + v * a], [mx + u * c, yb, mz + v * c], t, t, false);
        if (!lod) {
          mb.beam([mx + u * a, ya, mz + v * a], [mx + u2 * c, yb, mz + v2 * c], t * 0.6, t * 0.6, false);
          mb.beam([mx + u * c, yb, mz + v * c], [mx + u2 * c, yb, mz + v2 * c], t * 0.7, t * 0.7, false);
        }
      });
    }
    if (lod < 2) {
      for (const [k, yaw, rr] of [
        [0.45, 0.4, 0.8],
        [0.62, 2.4, 0.65],
        [0.8, 4, 0.55],
      ]) {
        const y = g + mh * k,
          a = (w0 / 2) * (1 - 0.68 * k) + 0.35;
        at(mb, mx, y, mz, yaw, () => {
          mb.use(0xf2f2ee, M.PLAIN)
            .push()
            .translate(0, 0, a)
            .rotateX(H90)
            .cyl(0, 0, 0, rr * 0.5, 0.35, lod ? 6 : 12, { r1: rr })
            .pop();
        });
      }
      mb.use(STEEL, M.PLAIN).cyl(mx, g + mh, mz, 0.05, 2.4, 4);
      if (!lod) mb.use(0xff5a4a, M.EMISSIVE, 160).cbox(mx, g + mh + 2.4, mz, 0.2, 0.22, 0.2);
      roofClutter(
        mb,
        q.x0,
        q.z0,
        q.x1,
        q.z1,
        H,
        r,
        {
          density: 0.4,
          big: true,
          house: true,
          avoid: [{ x0: mx - w0 / 2 - 0.8, x1: mx + w0 / 2 + 0.8, z0: mz - w0 / 2 - 0.8, z1: mz + w0 / 2 + 0.8 }],
          hex: s.wall,
        },
        lod,
      );
    }
    if (yard) {
      const P = new Plot(b, 0.6);
      P.hold(q.x0 - 0.3, q.z0 - 0.3, q.x1 + 1.3 * (s.side > 0 ? 1 : 0), q.z1 + 2);
      const x0 = s.side > 0 ? q.x1 + 1.5 : -X + 0.7;
      if (lod < 2) {
        prop(mb, 'van_delivery', x0 + 1.4, 0, 0, 0, 1, 2);
        if (b.d > 26) prop(mb, 'truck_crane', x0 + 3, 0, -D + 7.4, 0, 0.8, 2);
      }
    }
    fenceLot(
      mb,
      b,
      {
        kind: 'metal',
        h: 1.6,
        inset: 0.25,
        gates: yard
          ? [[gx - 2.2, gx + 2.2], ...(Math.abs(ex - gx) > 4.6 ? [[ex - 1.4, ex + 1.4]] : [])]
          : [[ex - 1.5, ex + 1.5]],
      },
      lod,
    );
    if (lod < 2 && W > 12)
      for (let i = 0; i < 4; i++) {
        const x = q.x0 + ((i + 0.5) * W) / 4;
        if (Math.abs(x - ex) > 2.6) prop(mb, i % 2 ? 'bush_a' : 'hedge_m', x, 0, D - 1.2, 0);
      }
  },
  sil: (b, s) => {
    const q = exBox(b, s),
      H = b.floors * b.floorH;
    return [
      [(q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2, q.x1 - q.x0, q.z1 - q.z0, 0, H],
      [(q.x0 + q.x1) / 2 - s.side * (q.x1 - q.x0) * 0.2, (q.z0 + q.z1) / 2, 1.6, 1.6, H, H + clamp(H * 1.1, 11, 26)],
    ];
  },
});
/** Round water tank with ladder, railing and pipe collar. */
function tank(mb, lod, rad, h, hex, band) {
  const g = lod > 1 ? G2 : 0;
  mb.use(hex, M.METAL_PANEL).cyl(0, g, 0, rad, h - g, lod > 1 ? 6 : lod ? 14 : 28, { cap: lod > 1 });
  if (lod > 1) return;
  mb.use(mixHex(hex, 0xffffff, 0.35), M.ROOF_METAL).cyl(0, h, 0, rad, rad * 0.16, lod ? 14 : 28, { r1: 0.3 });
  mb.use(band, M.PLAIN).cyl(0, h * 0.72, 0, rad + (lod ? 0.12 : 0.03), h * 0.09, lod ? 14 : 28, { cap: false });
  if (lod) return;
  mb.use(PALE, M.CONCRETE).cyl(0, 0, 0, rad + 0.5, 0.22, 28);
  at(mb, 0, 0, 0, 0.5, () => {
    mb.use(STEEL, M.PLAIN);
    ladder(mb, 0, 0.3, h + 0.9, rad, { cage: true }, 0);
  });
  const n = 18,
    P = (i, q) => [Math.cos((i / n) * TAU) * (rad - 0.12), h + q, Math.sin((i / n) * TAU) * (rad - 0.12)];
  mb.use(STEEL, M.PLAIN);
  mb.tube(
    Array.from({ length: n + 1 }, (_, i) => P(i, 1)),
    0.025,
    4,
  );
  for (let i = 0; i < n; i += 2) mb.cyl(P(i, 0)[0], h, P(i, 0)[2], 0.02, 1, 4, { cap: false });
}
const pump = A({
  w: [12, 95],
  d: [13, 85],
  floors: [1, 2],
  floorH: 5,
  id: 'open_pumping_station',
  zh: '配水泵站',
  zones: {
    mix: 0.02,
    home: 0.025,
    tower: 0.015,
    old: 0.02,
    hill: 0.03,
    pub: 0.02,
    work: 0.03,
    CBD: 0.004,
    FARM: 0.012,
    HERITAGE: 0.003,
  },
  plan: (b, rng) => {
    const old = rng.chance(0.45),
      c = wallColors(rng, old ? 'brick' : 'civic');
    return {
      g: vary(rng, rng.pick([0xa6d27c, 0x9dcf76, 0xc9ccc8]), 0.04),
      old,
      wall: c.wall,
      trim: c.trim,
      roof: vary(rng, rng.pick([0x5f8a94, 0x7f93a8, 0xb5614c])),
      tk: rng.pick([0xcfe0ea, 0xa9d3e8, 0xdfe9e4, 0xb9d8c8]),
      band: rng.pick([0x2f7fc9, 0x35a3a8, 0x3f9a78]),
      side: rng.sign(),
      v: rng.next(),
      tower: rng.chance(0.4),
      fac: FAR.PUNCHED,
    };
  },
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      W = clamp(b.w * 0.48, 6.5, 26),
      dp = clamp(b.d * 0.34, 5, 13),
      sd = s.side,
      q = { x0: sd > 0 ? X - 1.6 - W : -X + 1.6 };
    q.x1 = q.x0 + W;
    q.z1 = D - (b.d > 24 ? 5 : 2.6);
    q.z0 = q.z1 - dp;
    const H = 4.6 + (b.floors - 1) * 1.4,
      gx = clamp(-sd * (X - 3), -X + 2.6, X - 2.6),
      n = Math.max(2, Math.round(W / 3)),
      bay = W / n;
    base(b, mb, lod, {
      hex: s.g,
      mat: s.g === 0xc9ccc8 ? M.GRAVEL : M.GRASS,
      gate: [gx - 1.8, gx + 1.8],
      car: true,
      maxDepth: 5,
      yards: [
        { x0: gx - 1.8, x1: gx + 1.8, z0: Math.max(-D + 2, q.z0), z1: D, hex: 0xb5bac0, mat: M.ASPHALT },
        {
          x0: Math.min(gx + 1.8, q.x0),
          x1: Math.max(gx - 1.8, q.x1),
          z0: q.z1 + 0.1,
          z1: Math.min(D - 0.8, q.z1 + 2.6),
          hex: 0xd9d7d0,
          mat: M.PAVING,
        },
      ],
    });
    const P = new Plot(b, 0.9);
    P.hold(q.x0 - 0.6, q.z0 - 0.6, q.x1 + 0.6, q.z1 + 2.6);
    P.hold(gx - 1.9, q.z0, gx + 1.9, D);
    const fm = s.old ? M.WIN_ARCH : M.WIN_RIBBON;
    if (lod)
      mb.facadeBox(
        q.x0,
        q.z0,
        q.x1,
        q.z1,
        lod > 1 ? -b.drop : 0,
        H,
        { f: fm, b: s.old ? M.BRICK : M.PLASTER, l: s.old ? M.BRICK : M.PLASTER, r: s.old ? M.BRICK : M.PLASTER },
        bay,
        H,
        s.wall,
      );
    else {
      mb.use(s.wall, s.old ? M.BRICK : M.TILE_SMALL).box(q.x0, 0, q.z0, q.x1, H, q.z1, 'xXzZ');
      const di = sd > 0 ? 0 : n - 1;
      for (let i = 0; i < n; i++) {
        const x = q.x0 + (i + 0.5) * bay;
        if (i === di) door(mb, x, 0, q.z1, 1.7, 2.4, { kind: 'double', hex: s.band, canopy: !s.old }, lod);
        else
          windowGeo(
            mb,
            x,
            1.1,
            q.z1,
            Math.min(1.9, bay - 0.9),
            s.old ? 2.4 : 1.9,
            { kind: s.old ? 'arch' : 'grid', sill: true, trim: s.old ? s.trim : undefined },
            lod,
          );
      }
      onSide(mb, q, sd > 0 ? 'l' : 'r', (L) => {
        if (L > 4.5) rollerDoor(mb, L / 2 - 1.4, L / 2 + 1.4, 0, 0, 3, {}, lod);
      });
      onSide(mb, q, 'b', (L) => {
        for (let i = 0; i < 3; i++) vent(mb, L * (0.25 + i * 0.25), 2.6, 0, { kind: 'grille', w: 1 }, lod);
      });
    }
    if (s.old) {
      if (lod > 1)
        mb.use(s.roof, M.ROOF_TILE).gable(q.x0, q.z0, q.x1, q.z1, H, dp * 0.3, {
          over: 0,
          gableHex: s.wall,
          gableMat: M.BRICK,
        });
      else
        gableRoof(
          mb,
          q.x0,
          q.z0,
          q.x1,
          q.z1,
          H,
          dp * 0.3,
          { hex: s.roof, gable: s.wall, gableMat: M.BRICK, over: 0.45 },
          lod,
        );
      if (!lod) {
        mb.use(s.trim, M.STONE).box(q.x0 - 0.06, 0, q.z0 - 0.06, q.x1 + 0.06, 0.5, q.z1 + 0.06, 'xXYz');
      }
    } else if (lod < 2) {
      parapet(mb, q, H, { kind: 'coping', h: 0.6, hex: s.wall, roof: s.roof }, lod);
      if (!lod) roofClutter(mb, q.x0, q.z0, q.x1, q.z1, H, r, { density: 0.4, house: false }, lod);
    } else mb.use(s.roof, M.ROOF_FLAT).box(q.x0, H, q.z0, q.x1, H, q.z1, 'Y');
    const back = q.z0 - 1 + D,
      tall = s.tower && b.w > 20 && b.d > 26;
    if (tall) {
      const p = P.find(r, 8, 8, { tries: 60, z1: q.z0 - 0.6 });
      if (p)
        at(mb, p.x, 0, p.z, 0, () => {
          const h = clamp(b.d * 0.6, 16, 27),
            g = lod > 1 ? G2 : 0,
            k = lod > 1 ? 6 : lod ? 10 : 20;
          mb.use(0xe6e9ea, M.CONCRETE)
            .cyl(0, g, 0, 1.7, h * 0.62 - g, k, { r1: 1.3, cap: false })
            .cyl(0, h * 0.62, 0, 1.3, h * 0.14, k, { r1: 4, cap: false })
            .cyl(0, h * 0.76, 0, 4, h * 0.18, k, { cap: false });
          mb.use(s.band, M.PLAIN).cyl(0, h * 0.8, 0, 4 + (lod ? 0.15 : 0.03), h * 0.05, k, { cap: false });
          mb.use(0xc9d2d8, M.ROOF_METAL).cyl(0, h * 0.94, 0, 4, 0.9, k, { r1: 0.4 });
          if (!lod) {
            mb.use(0x6f8aa6, M.PLAIN).box(-0.5, 0, 1.66, 0.5, 2.1, 1.75, 'xXYZ');
            antenna(mb, 0, 0, h * 0.94 + 0.85, { kind: 'whip', h: 3 }, lod);
          }
        });
    }
    const tk = [];
    for (let i = 0; i < clamp(Math.round((b.w * b.d) / 330), 1, lod > 1 ? 2 : 5); i++) {
      const rad = clamp(Math.min(b.w, back) * 0.2, 1.7, 6.5) * (i ? 0.85 : 1),
        p = P.find(r, rad * 2 + 1.4, rad * 2 + 1.4, { tries: 50, gap: 0.2 });
      if (p) {
        tk.push([p.x, p.z, rad]);
        at(mb, p.x, 0, p.z, 0, () => tank(mb, lod, rad, clamp(rad * 1.25, 3, 7), s.tk, s.band));
      }
    }
    if (!lod) {
      const p = P.find(r, 4.4, 1.6, { turn: true });
      if (p)
        at(mb, p.x, 0, p.z, p.yaw, () => {
          mb.use(s.band, M.PLAIN);
          for (const z of [-0.4, 0.4]) {
            mb.tube(
              [
                [-2, 0, z],
                [-2, 0.7, z],
                [2, 0.7, z],
                [2, 0, z],
              ],
              0.16,
              7,
            );
            mb.use(RED, M.PLAIN).cyl(0.4, 0.86, z, 0.03, 0.35, 5).cyl(0.4, 1.2, z, 0.24, 0.05, 9, { capBottom: true });
            mb.use(s.band, M.PLAIN);
          }
        });
    }
    for (let i = 0; i < clamp((b.w * b.d) / 260, 1, lod > 1 ? 2 : 5); i++) {
      const p = P.find(r, 3, 3, { edge: true });
      if (p) tree(b, mb, lod, i % 2 ? 'tree_sakura' : 'tree_round_s', p.x, p.z, i % 2 ? 0.7 : 1, r.f(0, 6));
    }
    if (lod < 2) prop(mb, 'van_delivery', gx, 0, q.z0 + 2.8, Math.PI, 1, 1);
    for (const g of fenceLot(
      mb,
      b,
      { kind: s.old ? 'bars' : 'mesh', h: 1.6, inset: 0.3, gates: [[gx - 1.8, gx + 1.8]] },
      lod,
    ))
      gate(mb, g, 0, { kind: 'slide', h: 1.4 }, lod);
    if (!lod)
      at(mb, gx + sd * 3.3, 0, D - 0.75, 0, () => {
        mb.use(0xb9c0c2, M.STONE).cbox(0, 0, -0.1, 1.9, 0.95, 0.24);
        mb.use(0x2f7fc9, M.PLAIN).box(-0.85, 0.28, 0.02, 0.85, 0.8, 0.06, 'xXyYZ');
        name(mb, '水道局', 0, 0.54, 0.42, 0.085);
      });
  },
  sil: (b, s) => {
    const W = clamp(b.w * 0.48, 6.5, 26),
      dp = clamp(b.d * 0.34, 5, 13),
      z1 = b.d / 2 - (b.d > 24 ? 5 : 2.6);
    return [
      [s.side * (b.w / 2 - 1.6 - W / 2), z1 - dp / 2, W, dp, 0, 4.6 + (b.floors - 1) * 1.4 + (s.old ? dp * 0.16 : 0)],
    ];
  },
});
const fireTank = A({
  w: [4.6, 18],
  d: [7.5, 24],
  id: 'open_fire_tank',
  zh: '防火水槽与消防团小屋',
  zones: { core: 0.02, mix: 0.03, home: 0.02, old: 0.06, hill: 0.04, work: 0.02, FARM: 0.02 },
  plan: (b, rng) => ({
    g: vary(rng, rng.pick([0xcfd4d6, 0xc9c6bb, 0xb9c79a]), 0.04),
    gm: rng.pick([M.CONCRETE, M.GRAVEL, M.CONCRETE]),
    wall: vary(rng, rng.pick([0xf0ece2, 0xe6d3b8, 0xe9b7a4])),
    side: rng.sign(),
    v: rng.next(),
    under: rng.chance(0.35),
  }),
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      sd = s.side,
      sh = b.w > 7.2 || b.d > 13,
      hw = Math.min(4, b.w > 7.2 ? b.w * 0.45 : b.w - 1.4),
      q = b.w > 7.2 ? { x0: sd > 0 ? -X + 0.5 : X - 0.5 - hw, z1: D - 1.4 } : { x0: -hw / 2, z1: D - 1.2 };
    q.x1 = q.x0 + hw;
    q.z0 = Math.max(-D + 0.5, q.z1 - 5);
    const T =
      b.w > 7.2
        ? {
            x0: sd > 0 ? q.x1 + 1.1 : -X + 0.8,
            x1: sd > 0 ? X - 0.8 : q.x0 - 1.1,
            z0: -D + 0.8,
            z1: Math.min(D - 2.6, -D + 7),
          }
        : { x0: -X + 0.8, x1: X - 0.8, z0: -D + 0.8, z1: sh ? q.z0 - 1 : Math.min(D - 1.8, -D + 6.5) };
    base(b, mb, lod, {
      hex: s.g,
      mat: s.gm,
      gate: [q.x0 + 0.2, q.x1 - 0.2],
      car: true,
      maxDepth: 1.2,
      sunk: b.front < -0.3 && sh ? D - q.z1 + 0.05 : 0,
    });
    const lo = b.front < -0.3 ? b.front : 0; // on a raised lot the engine still drives out on the street: its gate stands at street level
    if (T.z1 - T.z0 > 1.6 && T.x1 - T.x0 > 1.4) {
      const h = s.under ? 0.45 : 1.3;
      mb.use(0xc3cacd, M.WALL_STAIN);
      if (lod) mb.box(T.x0, 0, T.z0, T.x1, h + (lod > 1 ? G2 : 0), T.z1, 'xXzZ');
      else
        strip(mb, outline({ x0: T.x0 + 0.1, x1: T.x1 - 0.1, z0: T.z0 + 0.1, z1: T.z1 - 0.1 }), 0.2, 0, h, {
          closed: true,
        });
      mb.use(0x6fb0b8, M.WATER_STILL).box(
        T.x0 + (lod ? 0 : 0.2),
        h - (lod ? 0 : 0.25) + (lod > 1 ? G2 : 0),
        T.z0 + (lod ? 0 : 0.2),
        T.x1 - (lod ? 0 : 0.2),
        h - (lod ? 0 : 0.25) + (lod > 1 ? G2 : 0),
        T.z1 - (lod ? 0 : 0.2),
        'Y',
      );
      if (!lod) {
        fence(
          mb,
          outline({ x0: T.x0 - 0.22, x1: T.x1 + 0.22, z0: T.z0 - 0.22, z1: T.z1 + 0.22 }),
          0,
          { kind: 'mesh', h: Math.max(1.5, h + 0.8), closed: true },
          lod,
        );
        mb.use(RED, M.PLAIN);
        const x = (T.x0 + T.x1) / 2;
        mb.tube(
          [
            [x, 0, T.z1 + 0.75],
            [x, 0.7, T.z1 + 0.75],
            [x, 0.7, T.z1 + 1.0],
          ],
          0.08,
          6,
        );
        mb.cyl(x, 0.62, T.z1 + 0.75, 0.13, 0.16, 8, { capBottom: true });
        prop(mb, 'hydrant_sign', x + 0.7, 0, T.z1 + 0.8, 0);
      }
    }
    if (sh && q.z1 - q.z0 > 2.6) {
      const h = 3.1;
      mb.use(s.wall, M.PLASTER).box(q.x0, 0, q.z0, q.x1, h, q.z1, 'xXzZ');
      if (lo && lod < 2) mb.box(q.x0 + 0.2, lo, q.z1, q.x1 - 0.2, 0, q.z1, 'Z');
      if (lod > 1)
        mb.use(RED, M.ROOF_METAL).gable(q.x0, q.z0, q.x1, q.z1, h, 1, { axis: 'z', over: 0, gableHex: s.wall });
      else
        gableRoof(
          mb,
          q.x0,
          q.z0,
          q.x1,
          q.z1,
          h,
          1,
          { axis: 'z', hex: 0xc0705a, mat: M.ROOF_METAL, gable: s.wall, over: 0.3 },
          lod,
        );
      if (!lod) {
        rollerDoor(mb, q.x0 + 0.45, q.x1 - 0.45, lo, q.z1, 2.45, { hex: RED, frame: 0xf4f4f0 }, lod);
        at(mb, (q.x0 + q.x1) / 2, h + 0.36, q.z1 + 0.02, 0, () => {
          mb.use(0xf2c33c, M.PLAIN);
          disc(mb, 0, 0, 0, 0.24, 10);
          mb.use(RED, M.PLAIN);
          disc(mb, 0, 0, 0.022, 0.15, 8);
        });
        mb.use(0xff4a3a, M.EMISSIVE, 160).sphere(q.x0 + 0.25, 2.75, q.z1 + 0.14, 0.12, 8, 6);
      }
    }
    // siren and hose mast, red buckets, hand pump on a cart
    const P = new Plot(b, 0.5);
    P.hold(q.x0 - 0.3, sh ? q.z0 - 0.3 : D - 1, q.x1 + 0.3, D);
    P.hold(T.x0 - 0.35, T.z0 - 0.35, T.x1 + 0.35, T.z1 + 1.2);
    const m = P.find(r, 1.1, 1.1, { tries: 40, gap: 0.05 });
    if (m)
      at(mb, m.x, 0, m.z, 0, () => {
        const h = 9 + s.v * 3;
        if (lod > 1) {
          mb.use(0xf4f4ee, M.PLAIN).cyl(0, G2, 0, 0.3, h, 4);
          return;
        }
        mb.use(0xe9ecee, M.PLAIN);
        for (const e of [-0.35, 0.35]) mb.cbox(e, 0, 0, 0.1, h, 0.1, 'xXYzZ');
        if (lod) return;
        for (let i = 1; i < h / 0.8; i++) mb.cbox(0, i * 0.8, 0, 0.6, 0.05, 0.05, 'yYzZ');
        mb.use(RED, M.PLAIN).cbox(0, h, 0, 1, 0.1, 0.6);
        mb.cyl(-0.2, h + 0.1, 0, 0.16, 0.3, 8, { r1: 0.24 });
        mb.cyl(0.25, h + 0.1, 0, 0.1, 0.55, 6);
        mb.use(0xb98a5e, M.PLAIN).cyl(0.02, h - 0.55, 0, 0.17, 0.4, 7, { r1: 0.08 });
      });
    if (!lod) {
      const p = P.find(r, 1.5, 0.6, { edge: true });
      if (p) {
        mb.use(WOOD, M.WOOD).cbox(p.x, 0, p.z, 1.4, 0.5, 0.35);
        for (let i = 0; i < 4; i++)
          mb.use(RED, M.PLAIN).cyl(p.x - 0.52 + i * 0.35, 0.5, p.z, 0.1, 0.26, 7, { r1: 0.14 });
      }
      const v = P.find(r, 1.2, 1, { edge: true });
      if (v) prop(mb, 'vending_machine', v.x, 0, v.z, 0);
      weeds(mb, r, -X + 0.35, -D + 0.32, X - 0.35, -D + 0.42, 7, { tall: 0.3 });
    }
    fenceLot(mb, b, { kind: s.v < 0.5 ? 'block' : 'mesh', h: 1.1, sides: 'rbl', piers: false }, lod);
  },
  sil: (b, s) =>
    b.w > 7.2
      ? [[-s.side * (b.w / 2 - 0.5 - Math.min(4, b.w * 0.45) / 2), b.d / 2 - 3.9, Math.min(4, b.w * 0.45), 4.8, 0, 3.6]]
      : [[0, b.d / 2 - 3.5, b.w - 1.4, 4.4, 0, 3.6]],
});
const gap = A({
  w: [4, 12],
  d: [6, 32],
  id: 'open_gap_lot',
  zh: '夹缝地（贩卖机、单车位）',
  zones: { core: 0.06, mix: 0.05, home: 0.015, old: 0.06, hill: 0.02, tower: 0.02, HERITAGE: 0.05 },
  plan: (b, rng) => ({
    g: vary(rng, rng.pick([0xcfd4d6, 0xb5bac0, 0xc9b9a4]), 0.04),
    gm: rng.pick([M.CONCRETE, M.ASPHALT, M.PAVING]),
    kind: rng.pick(['bikes', 'moto', 'vend', 'garden']),
    side: rng.sign(),
    v: rng.next(),
    acc: rng.pick(OPER),
  }),
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      sd = s.side;
    base(b, mb, lod, { hex: s.g, mat: s.gm, gate: [-Math.min(X - 0.6, 1.2), Math.min(X - 0.6, 1.2)], maxDepth: 2.4 });
    fenceLot(mb, b, { kind: s.v < 0.5 ? 'metal' : 'block', h: 1.5, sides: 'rbl', piers: false }, lod);
    const P = new Plot(b, 0.45);
    if (b.w > 5.6) P.hold(-0.55, -D + 3, 0.55, D);
    const k = s.kind;
    // vending machines in front with their backs to the side
    const vend = (z) => {
      if (P.take(sd * (X - 1.0), z, 1.0, 2.7)) {
        if (lod < 2) prop(mb, 'vending_pair', sd * (X - 0.95), 0, z, -sd * H90);
      }
    };
    vend(D - 1.8);
    if (k === 'vend') {
      vend(D - 4.8);
      vend(D - 7.8);
      if (lod < 2) {
        mb.use(s.acc, M.ROOF_METAL).box(
          sd > 0 ? X - 2.1 : -X + 0.35,
          2.4,
          Math.max(-D + 0.6, D - 9.4),
          sd > 0 ? X - 0.35 : -X + 2.1,
          2.52,
          D - 0.4,
          'xXyYzZ',
        );
        if (!lod) {
          mb.use(STEEL, M.PLAIN);
          for (const z of [D - 0.6, Math.max(-D + 0.8, D - 9.2)])
            mb.cbox(sd * (X - 0.45), 0, z, 0.08, 2.4, 0.08, 'xXzZ');
          mb.use(0xfff2d0, M.EMISSIVE, 100).box(
            sd > 0 ? X - 1.5 : -X + 0.9,
            2.34,
            D - 3,
            sd > 0 ? X - 0.9 : -X + 1.5,
            2.38,
            D - 1.2,
            'xXyzZ',
          );
        }
      }
    }
    if (k === 'bikes' || k === 'moto') {
      const step = k === 'bikes' ? 0.62 : 1.15,
        L = Math.max(1, Math.floor((b.d - 1.4) / step));
      for (let i = 0; i < L; i++) {
        const z = D - 1 - i * step,
          u = r.next(),
          id = k === 'bikes' ? 'bicycle_parked' : r.pick(['motorbike', 'scooter', 'scooter_delivery']),
          l = k === 'bikes' ? 1.8 : 2;
        if (z > -D + 0.8 && P.take(-sd * (X - 0.55 - l / 2), z, l, step - 0.04) && u < 0.75 && lod < 2)
          prop(mb, id, -sd * (X - 0.55 - l / 2), 0, z, sd * H90 * (r.chance(0.8) ? 1 : -1), 1, i + 1);
        else r.next();
        if (!lod && i % 3 === 0 && z > -D + 0.8) {
          mb.use(STEEL, M.PLAIN).tube(
            [
              [-sd * (X - 0.5), 0, z - 0.2],
              [-sd * (X - 0.5), 0.6, z - 0.2],
              [-sd * (X - 0.5), 0.6, z + 0.2],
              [-sd * (X - 0.5), 0, z + 0.2],
            ],
            0.025,
            4,
          );
        }
      }
      if (b.w > 5.2 && !lod && P.take(sd * (X - 0.9), D - 4.6, 1.2, 0.9))
        at(mb, sd * (X - 0.9), 0, D - 4.6, -sd * H90, () => payMachine(mb, lod, s.acc));
      at(mb, -sd * (X - 0.75), 0, -D + 0.9, 0, () => {
        if (P.take(-sd * (X - 0.75), -D + 0.9, 0.9, 0.7))
          parkSign(mb, lod, { h: 3, w: 0.8, hex: s.acc, n: L, slot: 0 });
      });
    }
    if (k === 'garden') {
      for (let i = 0; i < b.d / 2.6; i++) {
        const p = P.find(r, 1.4, 1.2, { edge: true, gap: 0.1 });
        if (p && lod < 2) prop(mb, r.pick(['planter_tub', 'bin_round', 'crates', 'planter_tub']), p.x, 0, p.z, 0);
      }
      const t = P.find(r, 1.8, 1.8, { z1: 0 });
      if (t && lod < 2) yardTree(mb, t.x, 0, t.z, 3.4, {}, r, lod);
      const q = P.find(r, 1.8, 1, { turn: true });
      if (q && lod < 2) prop(mb, 'bench', q.x, 0, q.z, q.yaw);
    }
    if (!lod) {
      weeds(mb, r, -X + 0.35, -D + 0.35, X - 0.35, -D + 0.42, 8, { tall: 0.35 });
      const a = P.find(r, 1.1, 0.7, { edge: true });
      if (a) {
        mb.use(0xcfd6da, M.METAL_PANEL).cbox(a.x, 0.1, a.z, 0.8, 0.65, 0.3);
        mb.use(PALE, M.CONCRETE).cbox(a.x, 0, a.z, 0.9, 0.1, 0.4, 'xXzZ');
      }
      if (b.w > 5) prop(mb, 'cones', 0, 0, -D + 1.4, 0);
    }
    if (lod > 1)
      mb.use(s.acc, M.PLAIN).box(
        sd > 0 ? X - 1.4 : -X + 0.5,
        G2,
        D - 3.2,
        sd > 0 ? X - 0.5 : -X + 1.4,
        2,
        D - 0.6,
        'xXYzZ',
      );
  },
});
const golf = A({
  w: [32, 100],
  d: [27, 100],
  floors: [2, 3],
  floorH: 3.3,
  id: 'open_golf_range',
  zh: '高尔夫练习场',
  zones: { SUBURB: 0.12, RESORT: 0.06, TECH: 0.03, MIXED: 0.015, FARM: 0.01, PORT: 0.02 },
  plan: (b, rng) => {
    const c = wallColors(rng, 'civic');
    return {
      g: 0xb5bac0,
      wall: c.wall,
      acc: rng.pick(OPER),
      roof: vary(rng, 0x9fb4c4),
      turf: vary(rng, 0x8fce78, 0.04),
      net: rng.pick([0x5f9f86, 0x4f9a78, 0x6f8fb0]),
      v: rng.next(),
      side: rng.sign(),
    };
  },
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      park = b.d > 42 ? 7.2 : 1.8,
      bx = X - 2.2,
      z1 = D - park,
      z0 = z1 - 7,
      fh = b.floorH,
      n = b.floors,
      H = n * fh,
      hN = clamp(b.d * 0.42, 14, 32),
      q = { x0: -X + 1, x1: X - 1, z0: -D + 1, z1: z0 },
      cx = s.side * bx * 0.45,
      cw = clamp(b.w * 0.24, 7, 14),
      gx = clamp(cx, -X + 4, X - 4);
    base(b, mb, lod, {
      hex: s.g,
      mat: M.ASPHALT,
      gate: [gx - 3, gx + 3],
      car: true,
      maxDepth: park > 3 ? 5 : 1.4,
      face: z1 + (park > 3 ? 2.4 : 0.8),
      yards: [{ x0: -X, x1: X, z0: -D, z1: z0, hex: s.turf, mat: M.GRASS }],
    });
    // greens with flags, distance boards
    const L = z0 + D,
      k = b.d > 50 ? 4 : 2;
    for (let i = 0; i < k; i++) {
      const x = r.f(-bx * 0.7, bx * 0.7),
        z = -D + 4 + ((i + 0.5) * (L - 9)) / k,
        a = r.f(2.4, 4.4),
        y = up(lod);
      if (lod < 2) {
        mb.use(mixHex(s.turf, 0xffffff, 0.28), M.GRASS);
        field(mb, round(x, z, Math.min(a * 1.4, bx * 0.4), Math.min(a, (L - 9) / k / 2 + 1), lod ? 8 : 18), y);
      }
      if (!lod) {
        mb.use(WHITE, M.PLAIN).cyl(x, y, z, 0.03, 2.4, 5);
        mb.use([RED, YEL, 0x3f7fc4, WHITE][i], M.PLAIN);
        mb.quad([x, 1.9, z], [x + 0.9, 1.95, z], [x + 0.9, 2.4, z], [x, 2.4, z]);
        mb.quad([x, 2.4, z - 0.01], [x + 0.9, 2.4, z - 0.01], [x + 0.9, 1.95, z - 0.01], [x, 1.9, z - 0.01]);
        at(mb, -s.side * (bx - 2), 0, z, 0, () =>
          board(mb, 0, 1.6, 0.9, 0.3, 0xf4f4f0, () => digits(mb, Math.round((z0 - z) / 5) * 5 + 5, 0, 0.45, 0.6, 2, 0)),
        );
        for (let j = 0; j < 14; j++)
          mb.use(0xfaf8f0, M.PLAIN).cbox(r.f(-bx, bx), 0, r.f(-D + 3, z0 - 3), 0.09, 0.07, 0.09);
      }
    }
    // tee building, open to the range at the back; every bay has a mat, a machine and a divider
    const nb = Math.floor((2 * bx) / 2.7),
      bw = (2 * bx) / nb,
      Y = lod > 1 ? -b.drop : 0;
    if (lod) {
      mb.facadeBox(
        -bx,
        z0,
        bx,
        z1,
        Y,
        H,
        { f: M.WIN_BAND_BRICK, b: M.PARKING_DECK, l: M.PLASTER, r: M.PLASTER },
        bw * 2,
        fh,
        s.wall,
      );
      mb.use(s.roof, M.ROOF_METAL).box(
        -bx - (lod > 1 ? 0 : 0.3),
        H,
        z0 - (lod > 1 ? 0 : 0.9),
        bx + (lod > 1 ? 0 : 0.3),
        H + 0.35,
        z1 + (lod > 1 ? 0 : 0.3),
        'xXYzZ',
      );
    } else {
      mb.use(s.wall, M.PLASTER);
      for (const e of [-bx, bx - 0.2]) mb.box(e, 0, z0, e + 0.2, H, z1, 'xXzZ');
      mb.box(-bx + 0.2, 0, z1 - 0.2, bx - 0.2, H, z1, 'zZ');
      for (let f = 0; f < n; f++) {
        const y = f * fh;
        if (f) {
          mb.use(0xd3d8db, M.CONCRETE).box(-bx - 0.05, y - 0.28, z0 - 0.7, bx + 0.05, y, z1 - 0.2 + 0.0, 'xXyYz');
          mb.use(s.net, M.MESH, 14);
          sheet(
            mb,
            [
              [bx, z0 - 0.75],
              [-bx, z0 - 0.75],
            ],
            y - 0.1,
            y + 0.55,
          );
        } else mb.use(0xb9c4b0, M.CONCRETE).box(-bx + 0.2, 0.04, z0, bx - 0.2, 0.04, z1 - 0.2, 'Y');
        const y1 = f ? y : 0.04;
        for (let i = 0; i < nb; i++) {
          const x = -bx + (i + 0.5) * bw;
          mb.use(0x5fa96a, M.GRASS).box(x - 0.75, y1, z0 + 0.3, x + 0.75, y1 + 0.05, z0 + 1.8, 'xXYzZ');
          mb.use(i % 2 ? 0xf4f4f0 : s.acc, M.PLAIN).cbox(x + bw * 0.38, y1, z0 + 1.1, 0.3, 0.62, 0.3, 'xXYzZ');
          if (i % 2 === 0)
            mb.use(STEEL, M.PLAIN).cbox(x + bw / 2, y1, z0 + 0.12, 0.13, fh - 0.28 - (f ? 0 : 0.04), 0.13, 'xXzZ');
          if (i % 3 === 1 && r.chance(0.7))
            prop(
              mb,
              r.pick(['person_polo', 'person_casual_f', 'person_officeman']),
              x - 0.3,
              y1 + 0.05,
              z0 + 1,
              H90,
              1,
              i,
            );
        }
        mb.use(0xfff6e0, M.EMISSIVE, 110).box(
          -bx + 0.5,
          (f + 1) * fh - 0.36,
          z0 + 1.6,
          bx - 0.5,
          (f + 1) * fh - 0.31,
          z0 + 1.8,
          'yzZ',
        );
      }
      mb.use(s.roof, M.ROOF_METAL).box(-bx - 0.3, H, z0 - 1.6, bx + 0.3, H + 0.35, z1 + 0.35, 'xXyYzZ');
      const wn = Math.floor((2 * bx) / 3.4);
      for (let f = 0; f < n; f++)
        for (let i = 0; i < wn; i++) {
          const x = -bx + ((i + 0.5) * 2 * bx) / wn;
          if (Math.abs(x - cx) > cw / 2 + 1.2) windowGeo(mb, x, f * fh + 1.1, z1, 1.9, 1.3, { kind: 'fixed' }, lod);
        }
    }
    if (lod < 2 || park > 3) {
      const Q = { x0: cx - cw / 2, x1: cx + cw / 2, z0: z1, z1: z1 + (park > 3 ? 2.4 : 0.8) },
        h = H + 1.2;
      mb.facadeBox(
        Q.x0,
        Q.z0,
        Q.x1,
        Q.z1,
        Y,
        h,
        { f: M.STORE_GLASS, b: -1, l: M.PLASTER, r: M.PLASTER },
        cw / 3,
        h / 2,
        s.acc,
      );
      if (lod < 2) {
        mb.use(s.acc, M.PLAIN).box(Q.x0 - 0.15, h, Q.z0 + 0.4, Q.x1 + 0.15, h + 1.1, Q.z1 + 0.15, 'xXyYzZ');
        at(mb, cx, 0, Q.z1 + 0.15 + (lod ? 0.1 : 0.025), 0, () => {
          mb.use(0x2f7fc9, M.PLAIN).box(-3, h + 0.12, 0, 3, h + 0.98, 0, 'Z');
          if (!lod) name(mb, '高尔夫球场', 0, h + 0.55, 0.72, 0.025);
        });
        mb.use(0xc3ccd2, M.ROOF_FLAT).box(Q.x0, h, Q.z0, Q.x1, h, Q.z0 + 0.4, 'Y');
        mb.use(s.wall, M.PLASTER).box(Q.x0, H + 0.35, Q.z0 + 0.0, Q.x1, h, Q.z0, 'z');
      } else mb.use(s.roof, M.ROOF_FLAT).box(Q.x0, h, Q.z0, Q.x1, h, Q.z1, 'Y');
    }
    // the cage: tall poles with nets on the three sides of the range and above the building
    net(
      mb,
      lod,
      [
        [q.x0, z0 + 1],
        [q.x0, q.z0],
        [q.x1, q.z0],
        [q.x1, z0 + 1],
      ],
      hN,
      { hex: s.net, pole: 0x8fb8a6, step: 9, r: 0.16, p0: 45 },
    );
    if (lod < 2) {
      mb.use(0x8fb8a6, M.PLAIN);
      for (let y = hN * 0.33; y < hN; y += hN * 0.33)
        strip(
          mb,
          [
            [q.x0, z0 + 1],
            [q.x0, q.z0],
            [q.x1, q.z0],
            [q.x1, z0 + 1],
          ],
          lod ? 0.12 : 0.06,
          y,
          y + (lod ? 0.12 : 0.06),
          { bottom: true },
        );
    }
    const P = new Plot(b, 0.6);
    if (park > 3) {
      P.hold(cx - cw / 2 - 0.5, z1, cx + cw / 2 + 0.5, D);
      P.hold(gx - 3, z1, gx + 3, D);
      for (const [a, c] of [
        [-X + 0.8, Math.min(cx - cw / 2, gx - 3) - 0.6],
        [Math.max(cx + cw / 2, gx + 3) + 0.6, X - 0.8],
      ]) {
        const m = Math.floor((c - a) / 2.5);
        if (m > 0)
          row(
            mb,
            lod,
            r,
            P,
            { x: a, z: z1 + 0.7, yaw: 0, n: m, w: (c - a) / m > 2.9 ? 2.6 : (c - a) / m, l: 5 },
            { fill: 0.7, far: 0 },
          );
      }
    }
    if (lod < 2)
      for (const e of [-1, 1])
        at(mb, e * (bx - 1), H + 0.35, z0 + 1, Math.PI, () => {
          mb.use(STEEL, M.PLAIN).cyl(0, 0, 0, 0.1, 2.6, 5);
          mb.use(0xfff6dc, M.EMISSIVE, 100).cbox(0, 2.6, 0.2, 1.8, 0.6, 0.2);
        });
  },
  sil: (b) => {
    const park = b.d > 42 ? 7.2 : 1.8;
    return [[0, b.d / 2 - park - 3.5, b.w - 4.4, 7, 0, b.floors * 3.3 + 0.35]];
  },
});

export const archetypes = [
  coin,
  gated,
  monthly,
  lockups,
  stacker,
  bigLot,
  multi,
  autoTower,
  weedy,
  devLot,
  ruin,
  bloom,
  gasFull,
  gasSelf,
  gasOld,
  pitch,
  tennis,
  center,
  plots,
  huts,
  pocket,
  play,
  ball,
  garden,
  dogs,
  nursery,
  graves,
  plaza,
  trucks,
  storage,
  substation,
  exchange,
  pump,
  fireTank,
  gap,
  golf,
];
archetypes.forEach(fitFar); // far boxes follow the mesh of lod 2
