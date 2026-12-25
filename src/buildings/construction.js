// BUILDING SITES: works in every stage between the old house and the finished one. Levelled plot, piling, excavation with struts, raft with reinforcement, steel frame, concrete frame, tower with a core ahead,
// scaffolded house, timber frame house, row of new houses, steel hall, finished shell with hoist, large repair, demolition.
//
// Made with A({ plan, draw, sil }) like openlots.js: plan(b, rng) decides (only place that draws from the caller's rng), draw(b, mb, lod, s) builds with private streams R(b, k), sil(b, s) lists boxes for the far version.
// Every type is registered twice: as a rare building of its zones and (id + '_lot') for special lots of use 'site'. Structures keep clear of the hoarding, cranes keep their jib above the own lot.
// Whatever stands on the ground claims its rectangle in a Plot. The pit cannot go below the lot base (terrain lies 0.2 m under it): its rim is a raised working level behind the hoarding instead.
import { fitFar } from './farfit.js';
import { M, FAR } from '../../core/matids.js';
import { BFLAG } from '../../core/constants.js';
import { Rng, hashN } from '../../core/rng.js';
import { mixHex } from '../../core/plantkit.js';
import { print, panel, plate, letters } from '../props/signs3d.js';
import { cell, wordIndex } from '../../core/roadsignatlas.js';
import { luffer, hammer, lattice, FOOT } from '../props/construction.js';
import {
  at,
  onSide,
  onWall,
  strip,
  sheet,
  disc,
  vary,
  lotBase,
  yards,
  cutPath,
  prop,
  windowGeo,
  parapet,
  roofClutter,
  balconyStack,
  fasciaSign,
} from '../../core/buildkit.js';

export const family = 'construction';
const TAU = Math.PI * 2,
  H90 = Math.PI / 2,
  G2 = 0.3,
  WHITE = 0xf6f4ee,
  PALE = 0xdde2e5,
  STEEL = 0x9aa7b4,
  TRIM = 0x66748a,
  YEL = 0xf4c63d,
  WOOD = 0xe0bd86,
  PLY = 0xe3bd7e,
  RUSTY = 0xb0694c,
  CONC = 0xd3d8d8,
  LAMP = 0xfff0d0;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t,
  R = (b, k) => new Rng(hashN(b.seed, k, 91));
const SOILS = [0xc9ab84, 0xbf9f7a, 0xd3bb94, 0xc8bda8, 0xb99a78],
  WALLS = [0xf4f1ea, 0xede7db, 0xe3e8ec, 0xd8e2ea, 0xf2e4d0, 0xe9d9c3, 0xdce6e2, 0xcfdce8, 0xe2a77a, 0xd98b66],
  ROOFS = [0xc3ccd2, 0xb5c0c8, 0xd3d8d8, 0x9dbfa2, 0xa9c4d8];
const FIRMS = [
  ['海都工业', 0x2f6fb8],
  ['白鹤工业', 0x3f9a6c],
  ['高松工事', 0xd9583f],
  ['大岛工业', 0x2f6fb8],
  ['赤羽工事', 0xc8503c],
  ['霁海工业', 0x3a86c8],
  ['青叶工业', 0x4f9f72],
  ['龟泽工事', 0x6a78a8],
  ['椿山工业', 0xb8506c],
  ['岩木工事', 0x8f6a4a],
  ['虹町工业', 0xe08a3c],
];
const SHEETS = [0xe8edf0, 0xd5dee6, 0x9cc0e2, 0xbcd8c4, 0xc3ccd6, 0xf0eadc, 0x86b0dc, 0xa9cbb6];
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
          work: ['INDUSTRIAL', 'PORT', 'TECH'],
          pub: ['CIVIC', 'RESORT'],
          land: ['FARM'],
        })[k] || [k]
      ).map((z) => [z, v]),
    ),
  );
// Sites fit every number of floors, so the chooser prefers them wherever a lot has an unusual height. These factors bring them to about one building in a hundred in every zone (special lots come on top).
const RARE = {
  CBD: 0.15,
  COMMERCIAL: 0.2,
  VERTICAL: 0.17,
  MIXED: 0.22,
  WATERFRONT: 0.5,
  RES_LOW: 0.3,
  RES_MID: 0.35,
  SUBURB: 0.7,
  RES_HIGH: 0.07,
  DANCHI: 0.22,
  OLDTOWN: 0.8,
  POOR: 0.33,
  HERITAGE: 0.18,
  HILLSIDE: 1,
  INDUSTRIAL: 0.38,
  PORT: 1.4,
  TECH: 0.6,
  CIVIC: 0.6,
  RESORT: 0.18,
  FARM: 0.5,
};
const ALL = [
  'CBD',
  'COMMERCIAL',
  'VERTICAL',
  'MIXED',
  'WATERFRONT',
  'RES_LOW',
  'RES_MID',
  'SUBURB',
  'RES_HIGH',
  'DANCHI',
  'OLDTOWN',
  'POOR',
  'HERITAGE',
  'HILLSIDE',
  'INDUSTRIAL',
  'PORT',
  'TECH',
  'CIVIC',
  'RESORT',
  'FARM',
];
export const archetypes = [];
const A = (o) => {
  const plan = (b, rng) => {
    const wall = vary(rng, rng.pick(WALLS), 0.05),
      roof = rng.pick(ROOFS),
      firm = rng.pick(FIRMS);
    const s = {
      wall,
      roof,
      g: vary(rng, rng.pick(SOILS), 0.04),
      gm: rng.pick([M.SOIL, M.SOIL, M.GRAVEL]),
      firm,
      sheet: rng.pick(SHEETS),
      fh: b.w * b.d < 260 ? rng.pick([2, 2.4, 3]) : 3,
      fence: vary(rng, rng.pick([0xf6f4ee, 0xf6f4ee, 0xe9eef0, 0xf0eadc, 0xdfe9ee]), 0.02),
      band: rng.pick([firm[1], firm[1], 0x7fb46c, 0x86b0dc, 0]),
      open: rng.chance(0.62),
      flip: rng.chance(0.5),
    };
    const H = -Math.min(0, b.front || 0);
    s.car = b.d >= 18 && b.w >= 14;
    s.gw = s.car ? Math.min(6.5, b.w * 0.24 + 1.4) : b.w < 9 ? 1.8 : 2.8;
    const n = Math.ceil(H / 0.175);
    s.dep =
      H <= 0.3
        ? 0
        : s.car
          ? clamp(H / 0.15, H / 0.3, Math.max(Math.min(9, b.d * 0.3), H / 0.3))
          : (n - 1) * clamp(2 / Math.max(1, n - 1), 0.2, 0.31);
    const c = (s.flip ? -1 : 1) * (b.w / 2 - 0.75 - s.gw / 2) * (s.car ? rng.pick([0.95, 0.8, 0.4]) : 1);
    s.gate = [c - s.gw / 2, c + s.gw / 2];
    o.plan(b, rng, s);
    return s;
  };
  const a = {
    int: [0, 1],
    floors: [1, 19],
    floorH: 3.1,
    ...o,
    zones: Object.fromEntries(Object.entries(Z(o.zones)).map(([z, v]) => [z, v * 0.02 * RARE[z]])),
    build(b, mb, lod, rng) {
      mb.setSeed(b.seed);
      o.draw(b, mb, lod, plan(b, rng));
    },
    far(b, rng) {
      const s = plan(b, rng),
        L = (o.sil(b, s) || []).filter((q) => q[2] > 0 && q[3] > 0 && q[5] > q[4]).slice(0, 2);
      return {
        color: L.length ? (s.far ?? s.wall) : s.fence,
        roof: L.length ? s.roof : s.g,
        fac: s.fac ?? FAR.PLAIN,
        boxes:
          L.length && L[0][5] > 2.6
            ? [
                ...L,
                [0, 0, b.w - 0.6, b.d - 0.6, 0, 0.6],
              ] /* the house first: farfit takes a lot whose first box is low for an open one */
            : [[0, 0, b.w - 0.6, b.d - 0.6, 0, L.length ? 0.6 : 1.6], ...L],
      };
    },
  };
  delete a.plan;
  delete a.draw;
  delete a.sil;
  archetypes.push(a, {
    ...a,
    id: a.id + '_lot',
    use: 'site',
    zones: Object.fromEntries(ALL.map((z) => [z, Z(o.zones)[z] || 0])),
  });
};

// ================================================================================================ ground, hoarding, places
class Plot {
  constructor(b, m = 0.45) {
    this.x0 = -b.w / 2 + m;
    this.x1 = b.w / 2 - m;
    this.z0 = -b.d / 2 + m;
    this.z1 = b.d / 2 - m;
    this.q = [];
  }
  hit(x0, z0, x1, z1) {
    return this.q.some((r) => x0 < r[2] - 1e-3 && x1 > r[0] + 1e-3 && z0 < r[3] - 1e-3 && z1 > r[1] + 1e-3);
  }
  hold(x0, z0, x1, z1) {
    this.q.push([x0, z0, x1, z1]);
    return this;
  }
  free(x0, z0, x1, z1) {
    return (
      x0 >= this.x0 - 1e-3 &&
      x1 <= this.x1 + 1e-3 &&
      z0 >= this.z0 - 1e-3 &&
      z1 <= this.z1 + 1e-3 &&
      !this.hit(x0, z0, x1, z1)
    );
  }
  /** Puts prop id on a free place, its footprint from FOOT. o: y, yaws (allowed directions), edge (prefers the border), area [x0,z0,x1,z1]. Returns the place or null. */
  put(mb, id, r, { y = 0, yaws = [0, H90, Math.PI, -H90], edge = false, area, gap = 0.15, tries = 30 } = {}) {
    const [hw, bk, fr] = FOOT[id] || SMALL[id],
      [ax0, az0, ax1, az1] = area || [this.x0, this.z0, this.x1, this.z1],
      sd = r.i(0, 255);
    for (let i = 0; i < tries; i++) {
      const yaw = r.pick(yaws),
        s = Math.round(Math.sin(yaw)),
        c = Math.round(Math.cos(yaw)),
        X0 = s ? (s > 0 ? -bk : -fr) : -hw,
        X1 = s ? (s > 0 ? fr : bk) : hw,
        Z0 = c ? (c > 0 ? -bk : -fr) : -hw,
        Z1 = c ? (c > 0 ? fr : bk) : hw,
        lx = ax1 - ax0 - (X1 - X0),
        lz = az1 - az0 - (Z1 - Z0);
      let u = r.next(),
        v = r.next();
      const e = r.i(0, 3);
      if (lx < 0 || lz < 0) continue;
      if (edge) {
        if (e === 0) u = 0;
        else if (e === 1) u = 1;
        else if (e === 2) v = 0;
        else v = 1;
      }
      const x = ax0 + u * lx - X0,
        z = az0 + v * lz - Z0;
      if (!this.free(x + X0 - gap * (u > 0), z + Z0 - gap * (v > 0), x + X1 + gap * (u < 1), z + Z1 + gap * (v < 1)))
        continue;
      this.hold(x + X0, z + Z0, x + X1, z + Z1);
      prop(mb, id, x, y, z, yaw, 1, sd);
      return { x, z, yaw };
    }
    return null;
  }
}
const SMALL = {
  person_worker: [0.35, 0.35, 0.35],
  person_guard: [0.4, 0.4, 0.4],
  person_officeman: [0.35, 0.35, 0.35],
  truck_dump: [1.4, 4.1, 4.1],
  truck_mixer: [1.4, 4.1, 4.1],
  truck_flatbed: [1.4, 4.1, 4.1],
  truck_crane: [1.4, 5.8, 5.8],
  truck_kei: [0.85, 1.8, 1.8],
  van_delivery: [0.95, 2.45, 2.45],
  garbage_truck: [1.2, 3.4, 3.4],
};
/** Fills the free ground: list of [id, times, options]; times < 1 is a chance. Large lots get more of everything. */
function stock(b, mb, lod, plot, k, list, o = {}) {
  if (lod > 1) return;
  const r = R(b, k),
    f = clamp(((b.w * b.d) / 850) ** 0.72, 0.6, 4);
  for (const [id, n, q] of list) {
    const t = n * (n < 1 ? 1 : f),
      m = Math.floor(t) + (r.next() < t - Math.floor(t) ? 1 : 0);
    for (let i = 0; i < m; i++) plot.put(mb, id, r, { ...o, ...q });
  }
}
const HUTS = [
  ['con_office_2', 0.6, { edge: true }],
  ['con_office', 0.5, { edge: true }],
  ['con_office_s', 0.6, { edge: true }],
  ['con_toilet', 0.95, { edge: true }],
  ['con_toilet', 0.3, { edge: true }],
];
const LIFE = [
  ['person_worker', 2.4],
  ['con_generator', 0.7, { edge: true }],
  ['con_balloon', 0.95],
  ['con_mastlight', 0.3],
  ['con_cones', 0.8],
  ['con_barrier', 0.6],
  ['person_officeman', 0.3],
];

/** Ground, hoarding and gate. Returns the Plot with the gate lane held. yd: areas of other ground, base: { hex, mat }. */
function site(b, mb, lod, s, { yd = [], hex = s.g, mat = s.gm, lane = 7, depth = s.dep } = {}) {
  const X = b.w / 2,
    D = b.d / 2,
    plot = new Plot(b),
    [g0, g1] = s.gate;
  if (lod > 1) {
    mb.use(0xc2c8cc, M.CONCRETE).box(-X + 0.05, -b.drop, -D + 0.05, X - 0.05, G2, D - 0.05, 'xXzZ');
    mb.use(hex, mat).box(-X + 0.05, 0, -D + 0.05, X - 0.05, G2, D - 0.05, 'Y');
    mb.use(s.fence, M.PLAIN);
    const e = 0.35;
    mb.box(-X + e, G2, -D + e, X - e, s.fh, D - e, 'xXzZ');
    sheetIn(mb, -X + e, -D + e, X - e, D - e, G2, s.fh);
    return plot;
  }
  const zl = D - depth,
    plates = [];
  if (s.car && !lod && lane > 3) {
    const r = R(b, 5),
      n = Math.max(1, Math.round(s.gw / 1.55)),
      m = Math.max(1, Math.round((lane - 0.4) / 3));
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++)
        if (zl - (j + 1) * 3 > -D + 1)
          plates.push({
            x0: lerp(g0, g1, i / n),
            x1: lerp(g0, g1, (i + 1) / n),
            z0: zl - (j + 1) * 3,
            z1: zl - j * 3,
            hex: mixHex(0xaeb1b4, 0xb89a86, r.f(0, 0.7)),
            mat: M.PLAIN,
          });
  }
  lotBase(b, mb, lod, {
    hex,
    mat,
    rim: false,
    yards: [...plates.filter((p) => !yd.some((q) => p.x0 < q.x1 && p.x1 > q.x0 && p.z0 < q.z1 && p.z1 > q.z0)), ...yd],
    front: { kind: s.car ? 'ramp' : 'steps', x0: g0, x1: g1, maxDepth: s.car ? Math.min(9, b.d * 0.3) : 2 },
    rampHex: 0xb4b8ba,
  });
  hoarding(b, mb, lod, s);
  plot.hold(g0 - 0.1, D - depth - (s.car ? lane + 4 : 3.2), g1 + 0.1, D);
  /* no hut or stack right behind the open gate */ return plot;
}
const sheetIn = (mb, x0, z0, x1, z1, y0, y1) => {
  mb.quad([x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1]);
  mb.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]);
  mb.quad([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1]);
  mb.quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]);
};
const FI = 0.28; // hoarding stands this far inside the border
function hoarding(b, mb, lod, s) {
  const X = b.w / 2 - FI,
    D = b.d / 2 - FI,
    H = s.fh,
    F = Math.min(0, b.front || 0),
    [g0, g1] = s.gate,
    r = R(b, 6),
    c = cutPath(
      [
        [-X, D],
        [X, D],
        [X, -D],
        [-X, -D],
      ],
      [[g0 + X, g1 + X]],
      true,
    ),
    T = { closed: c.whole, top: false };
  const y1 = H * 0.62,
    y2 = H * 0.8,
    w = 0.06;
  for (const p of c.solid) {
    mb.use(s.fence, M.CORRUGATED);
    if (s.band && !lod) {
      strip(mb, p, w, 0, y1, T);
      mb.use(s.band, M.CORRUGATED);
      strip(mb, p, w, y1, y2, T);
      mb.use(s.fence, M.CORRUGATED);
      strip(mb, p, w, y2, H, { closed: c.whole });
    } else strip(mb, p, w, 0, H, { closed: c.whole });
  }
  if (lod) return;
  mb.use(STEEL, M.PLAIN);
  for (const [x, z, n, dx, dz] of [
    [-X, 0, b.d, 1, 0],
    [X, 0, b.d, -1, 0],
    [0, -D, b.w, 0, 1],
  ]) {
    const m = Math.max(1, Math.floor(n / 5.5));
    for (let i = 0; i < m; i++) {
      const t = ((i + 0.5) / m - 0.5) * (n - 1),
        px = x + (dz ? t : 0.08 * dx),
        pz = z + (dx ? t : 0.08 * dz);
      mb.box(px - 0.03, 0, pz - 0.03, px + 0.03, H - 0.1, pz + 0.03, 'xXzZY');
    }
  }
  gateLeaf(b, mb, s, r, D, H, F);
  const sides = [
    ['f', -X, D, g0 - 0.25, D],
    ['f', g1 + 0.25, D, X, D],
  ];
  if (b.flags & BFLAG.SIDE_R) sides.push(['r', X, D, X, -D]);
  if (b.flags & BFLAG.SIDE_L) sides.push(['l', -X, -D, -X, D]);
  sides.forEach(([k, ax, az, bx, bz], i) => {
    if (Math.hypot(bx - ax, bz - az) < 1.6) return;
    onWall(mb, ax, az, bx, bz, (L) => decorate(mb, s, r, L, H, i));
    void k;
  });
}
function gateLeaf(b, mb, s, r, D, H, F) {
  const [g0, g1] = s.gate,
    y0 = s.dep ? F : 0,
    top = Math.max(y0 + 2.6, H) + 0.12;
  mb.use(0x5f7fa8, M.PLAIN);
  for (const x of [g0 - 0.02, g1 + 0.02]) mb.box(x - 0.09, y0, D - 0.09, x + 0.09, top, D + 0.09);
  if (s.car) mb.box(g0 + 0.07, top - 0.02, D - 0.05, g1 - 0.07, top + 0.12, D + 0.05, 'yYzZ');
  const n = Math.max(2, Math.round((g1 - g0) / 0.95)) & ~1,
    half = (g1 - g0) / 2 - 0.12,
    sp = s.open ? half * 0.24 : half - 0.04,
    am = s.open ? 0.62 : 0.14,
    zz = D - 0.02;
  mb.use(mixHex(s.fence, 0xc9d4dc, 0.35), M.CORRUGATED);
  for (const e of [0, 1]) {
    const p = [];
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * sp;
      p.push([e ? g1 - 0.12 - t : g0 + 0.12 + t, zz - (i & 1 ? am : 0)]);
    }
    const yb = y0 + 0.08 + (s.dep && s.open ? 0.25 : s.dep ? 0.1 : 0);
    for (let i = 0; i < n; i++) {
      const [ax, az] = p[i],
        [bx, bz] = p[i + 1];
      mb.quad([ax, yb, az], [bx, yb, bz], [bx, top - 0.12, bz], [ax, top - 0.12, az]);
      mb.quad([bx, yb, bz], [ax, yb, az], [ax, top - 0.12, az], [bx, top - 0.12, bz]);
    }
  }
  const gy = (z) => (s.dep ? F * clamp(1 - (b.d / 2 - z) / s.dep, 0, 1) : 0),
    m = b.d / 2;
  if (s.car) {
    const x = s.flip ? g1 - half * 0.42 : g0 + half * 0.42;
    if (s.open) prop(mb, 'person_guard', x, gy(m - 1.5), m - 1.5, r.f(-0.3, 0.3));
  } else if (s.open && !s.dep) prop(mb, 'person_worker', (g0 + g1) / 2, 0, m - 1.1, r.f(-0.6, 0.6));
}
/** What hangs on the outside of the hoarding, in a wall frame of length L: prints of green plants, boards with the firm, notices, safety cross. */
function decorate(mb, s, r, L, H, i) {
  const z = 0.032;
  mb.use(0xff5a48, M.EMISSIVE, 70);
  for (let x = 1.2; x < L; x += 3.6) mb.box(x - 0.06, H, -0.06, x + 0.06, H + 0.14, 0.06);
  let x = 0.35,
    k = i;
  while (x < L - 1.1) {
    const room = L - x - 0.3,
      kind = k === 0 ? 'note' : r.pick(['green', 'green', 'firm', 'cross', 'note', 'gap', 'gap', 'sign']);
    k++;
    if (kind === 'green' && room > 2.6) {
      const w = Math.min(room, r.f(3.4, 7.6)),
        y0 = 0.22,
        y1 = H - 0.25;
      mb.use(0xeaf4dc, M.PLAIN).box(x, y0, z, x + w, y1, z + 0.02, 'xXyYZ');
      [
        [0xa6d67f, 0.78],
        [0x7dc067, 0.54],
        [0x5ba35a, 0.3],
      ].forEach(([hex, f], j) => {
        mb.use(hex, M.PLAIN);
        let u = x + 0.15 + j * 0.2;
        while (u < x + w - 0.4) {
          const q = Math.min(r.f(0.45, 1.05), (x + w - u) / 2 - 0.02);
          if (q < 0.15) break;
          half(
            mb,
            u + q,
            y0 + 0.02 + j * 0.005,
            z + 0.044 + j * 0.022,
            q,
            (y1 - y0 - 0.1) * f * r.f(0.8, 1.25) * Math.min(1, q / 0.4),
          );
          u += q * r.f(1.3, 1.9);
        }
      });
      mb.use(r.pick([0xf7c6d6, 0xf9e08a, 0xffffff]), M.PLAIN);
      const m = Math.floor(w * 1.6);
      for (let j = 0; j < m; j++)
        disc(mb, x + 0.2 + ((j + 0.5) / m) * (w - 0.4), y0 + r.f(0.25, 0.6) * (y1 - y0), z + 0.112, 0.07, 5);
      x += w + 0.4;
    } else if (kind === 'firm' && room > 2.6) {
      const w = Math.min(room, 3.4),
        h = 0.72,
        y = H * 0.55;
      at(mb, x + w / 2, y + h / 2, z, 0, () => firmBoard(mb, s, w, h));
      x += w + 0.4;
    } else if (kind === 'cross' && room > 1.3) {
      const y = H - 1.55,
        q = 0.36;
      mb.use(WHITE, M.PLAIN).box(x, y, z, x + 1.2, y + 1.2, z + 0.04, 'xXyYZ');
      mb.use(0x3f9f68, M.PLAIN);
      const c = x + 0.6,
        d = y + 0.6;
      for (const [u0, v0, u1, v1] of [
        [c - q / 2, d - 0.48, c + q / 2, d + 0.48],
        [c - 0.48, d - q / 2, c - q / 2, d + q / 2],
        [c + q / 2, d - q / 2, c + 0.48, d + q / 2],
      ])
        mb.quad([u0, v0, z + 0.062], [u1, v0, z + 0.062], [u1, v1, z + 0.062], [u0, v1, z + 0.062]);
      x += 1.6;
    } else if (kind === 'sign' && room > 1) {
      at(mb, x + 0.45, 0, z - 0.02, 0, () =>
        plate(mb, r.pick(['works', 'caution', 'no_entry', 'slow']), 0, H * 0.6, 0.8, 0.045, false),
      );
      x += 1.2;
    } else if (kind === 'note') {
      const n = clamp(Math.floor(room / 1.15), 1, 3);
      for (let j = 0; j < n; j++) {
        const u = x + j * 1.12,
          y = 1.0,
          h = 0.82,
          hx = [0x3f7fc0, 0x3f9f68, s.firm[1]][j];
        mb.use(WHITE, M.PLAIN).box(u, y, z, u + 0.98, y + h, z + 0.03, 'xXyYZ');
        if (j === 1) print(mb, cell.word(wordIndex('施工中')), u + 0.49, y + h - 0.13, 0.86, 0.2, z + 0.052);
        else
          mb.use(hx, M.PLAIN).quad(
            [u + 0.05, y + h - 0.2, z + 0.052],
            [u + 0.93, y + h - 0.2, z + 0.052],
            [u + 0.93, y + h - 0.05, z + 0.052],
            [u + 0.05, y + h - 0.05, z + 0.052],
          );
        mb.use(0x9fb0c0, M.PLAIN);
        for (let q = 0; q < 4; q++) {
          const v = y + 0.08 + q * 0.125,
            e = u + (q ? 0.92 : 0.6);
          mb.quad(
            [u + 0.07, v, z + 0.052],
            [e, v, z + 0.052],
            [e, v + 0.05, z + 0.052],
            [u + 0.07, v + 0.05, z + 0.052],
          );
        }
      }
      x += n * 1.12 + 0.4;
    } else x += r.f(1, 2.4);
  }
}
/** Name board of the firm centred at the origin, back at z = 0: frame in the colour of the firm, blue field, white characters. */
function firmBoard(mb, s, w, h, lod = 0) {
  const e = Math.min(0.12, h * 0.1),
    d = lod ? 0.1 : 0.06;
  mb.use(s.firm[1], M.PLAIN).box(-w / 2, -h / 2, 0, w / 2, h / 2, d, 'xXyYzZ');
  if (lod) return;
  panel(mb, 0, 0, 0, w - 2 * e, h - 2 * e, d + 0.03);
  letters(mb, s.firm[0], 0, 0, Math.min((h - 2 * e) * 0.86, w / 4.5), d + 0.06);
}
function half(mb, x, y, z, rx, ry, n = 7) {
  const k = mb.nv;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI;
    mb.v(x + Math.cos(a) * rx, y + Math.sin(a) * ry, z, 0, 0, 1, 0, 0);
  }
  for (let i = 1; i < n; i++) mb.i3(k, k + i, k + i + 1);
}

// ================================================================================================ scaffold, crane, hoist
const grow = (q, e) => ({ x0: q.x0 - e, z0: q.z0 - e, x1: q.x1 + e, z1: q.z1 + e }),
  SA = 0.24;
const scafDepth = (b) => (b.w < 11 ? 0.5 : 0.75),
  scafRoom = (b) => SA + scafDepth(b) + 0.14,
  sideRoom = (b, k = 0.07) => Math.max(FI + 0.12 + scafRoom(b), Math.min(4.5, b.w * k));
const corners = (q) => [
  [q.x0, q.z1],
  [q.x1, q.z1],
  [q.x1, q.z0],
  [q.x0, q.z0],
];
/** Path round q on the given consecutive sides (order f r b l). */
function round(q, sides) {
  const C = corners(q),
    O = 'frbl';
  if (sides.length === 4) return { p: C, closed: true };
  let k = 0;
  for (let i = 0; i < 4; i++) if (sides.includes(O[i]) && !sides.includes(O[(i + 3) % 4])) k = i;
  const p = [C[k]];
  for (let i = 0; i < sides.length; i++) p.push(C[(k + i + 1) % 4]);
  return { p, closed: false };
}
/** Tube scaffold round the walls q from y0, height H. cover(side, i of n, j of m) tells whether a sheet hangs there. see: mesh sheets one can look through. */
function scaffold(
  b,
  mb,
  q,
  y0,
  H,
  { sides = 'frbl', cover = () => true, hex, see = false, key = 20, rail = 1 } = {},
  lod = 0,
) {
  const dp = scafDepth(b),
    o = SA + dp,
    L = Math.max(1, Math.round(H / 1.85)),
    h = H / L,
    r = R(b, key),
    top = y0 + H + rail,
    Q = grow(q, o + 0.09);
  if (lod && see) return; // mesh one can look through: from afar the building behind it counts
  for (const k of sides)
    onSide(mb, Q, k, (W) => {
      // sheets
      const n = lod > 1 ? 1 : Math.max(1, Math.round(W / 3.6)),
        m = lod > 1 ? 1 : Math.max(1, Math.round((H + rail) / 5.4));
      if (lod > 1) {
        let c = 0;
        for (let i = 0; i < 9; i++) c += cover(k, (i % 3) / 3, Math.floor(i / 3) / 3, i) ? 1 : 0;
        if (c < 5) return;
        mb.use(hex, M.PLAIN).quad([0, y0, 0], [W, y0, 0], [W, top, 0], [0, top, 0]);
        return;
      }
      for (let i = 0; i < n; i++)
        for (let j = 0; j < m; j++) {
          const t = r.f(-0.05, 0.05);
          if (!cover(k, i / n, j / m, i + j * n)) continue;
          const x0 = (W * i) / n + (lod ? 0 : 0.03),
            x1 = (W * (i + 1)) / n - (lod ? 0 : 0.03),
            a = lerp(y0 + 0.15, top, j / m),
            c = lerp(y0 + 0.15, top, (j + 1) / m) - (lod ? 0 : 0.04),
            e = lod ? 0 : r.f(0, 0.03);
          mb.use(mixHex(hex, t > 0 ? 0xffffff : 0x5f7898, Math.abs(t) * 2), see && !lod ? M.MESH : M.PLAIN).quad(
            [x0, a, e],
            [x1, a, e],
            [x1, c, e],
            [x0, c, e],
          );
          if (!lod) mb.quad([x1, a, e - 0.025], [x0, a, e - 0.025], [x0, c, e - 0.025], [x1, c, e - 0.025]);
        }
    });
  if (lod) return;
  const out = round(grow(q, o), sides),
    mid = round(grow(q, SA + dp / 2 + 0.02), sides),
    S = { closed: out.closed };
  for (let i = 1; i <= L; i++) {
    const y = y0 + i * h;
    mb.use(i & 1 ? 0xc9ced2 : 0xd6c39c, M.PLAIN);
    strip(mb, mid.p, dp - 0.12, y - 0.05, y, { ...S, bottom: true });
    mb.use(STEEL, M.PLAIN);
    if (i === L || L < 12) strip(mb, out.p, 0.05, y + 0.95, y + 1.0, { ...S, bottom: true });
  }
  for (const k of sides)
    for (const e of [SA, o])
      onSide(mb, grow(q, e), k, (W) => {
        const n = Math.max(1, Math.round(W / (H > 25 ? 3.6 : 1.8)));
        mb.use(0x8b99a8, M.PLAIN);
        for (let i = 0; i < n; i++) {
          const x = (W * i) / n;
          mb.box(x - 0.03, y0, -0.03, x + 0.03, y0 + H + (e === o ? 1 : 0), 0.03, 'xXzZ');
        }
        if (e === o)
          for (let i = 0; i < n; i += 2)
            for (let j = i & 2 ? 1 : 0; j < L; j += H > 25 ? 4 : 2)
              mb.beam(
                [(W * i) / n, y0 + j * h + 0.1, -0.06],
                [(W * (i + 1)) / n, y0 + (j + 1) * h - 0.1, -0.06],
                0.035,
                0.035,
                false,
              );
      });
}
/** Firm's banner on the sheets of a scaffold front. */
function bannerOn(b, mb, q, y, s, lod) {
  if (lod > 1) return;
  const W = q.x1 - q.x0,
    w = Math.min(W * 0.62, 9),
    e = scafDepth(b) + SA + 0.09;
  if (w < 2.4) return;
  at(mb, (q.x0 + q.x1) / 2, y + w * 0.13, q.z1 + e + 0.05, 0, () => firmBoard(mb, s, w, w * 0.26, lod));
}
/** Tower crane at (x, z) that keeps jib and counterweight above the own lot. */
function crane(b, mb, lod, x, z, y0, top, k, { hammerOk = true, clear = 7, J } = {}) {
  const r = R(b, k),
    X = b.w / 2 + 0.2,
    D = b.d / 2 + 0.2,
    room = (a, m = 0) => {
      const s = Math.sin(a),
        c = Math.cos(a);
      return Math.min(
        Math.abs(s) < 1e-3 ? 1e9 : ((s > 0 ? X - m : m - X) - x) / s,
        Math.abs(c) < 1e-3 ? 1e9 : ((c > 0 ? D - m : m - D) - z) / c,
      );
    },
    hex = r.pick([
      [0xf6f4ee, 0xe5522f],
      [0xf6f4ee, 0xe5522f],
      [0xf4c63d],
      [0x86b0dc, 0xf6f4ee],
      [0xef7f3f],
      [0xf6f4ee, 0x4f86c9],
    ]),
    load = r.pick(['beam', 'bucket', 'panel', null]),
    h = top - y0 + clear + r.f(0, 5);
  const back = (a) => {
    const s = Math.sin(a),
      c = Math.cos(a),
      one = (o) => {
        const px = x + c * o,
          pz = z - s * o;
        return Math.min(
          Math.abs(s) < 1e-3 ? 1e9 : ((s > 0 ? X : -X) - px) / s,
          Math.abs(c) < 1e-3 ? 1e9 : ((c > 0 ? D : -D) - pz) / c,
        );
      };
    return Math.min(one(-1.3), one(1.3));
  };
  let best = null;
  for (let i = 0; i < 14; i++) {
    const a = r.f(0, TAU),
      f = room(a),
      g = back(a + Math.PI);
    if (g < 4.1) continue;
    const v = Math.min(f, 40) + r.f(0, 8);
    if (!best || v > best.v) best = { a, f, g, v };
  }
  if (!best) {
    const a = Math.atan2(-x, -z) + Math.PI;
    best = { a: a + Math.PI, f: room(a + Math.PI), g: Math.max(4.1, back(a)) };
  }
  const ham = hammerOk && r.chance(0.4) && best.f > 24,
    span = J ?? clamp(b.w * 0.45 + 12, 16, 48);
  if (ham)
    hammer(
      mb,
      x,
      z,
      y0,
      h,
      {
        J: Math.min(best.f - 0.9, 46),
        C: Math.min(best.g - 0.7, Math.max(6, best.f * 0.3)),
        yaw: best.a,
        hex: hex.length > 1 && r.chance(0.5) ? hex : [hex[0] === 0xf6f4ee ? 0xf4c63d : hex[0]],
        load,
        drop: Math.min(clear, h) * r.f(0.45, 0.9),
        at: r.f(0.35, 0.85),
      },
      lod,
    );
  else {
    let hang = load,
      f = room(best.a, hang === 'beam' ? 2.4 : hang === 'panel' ? 1.7 : 0.8) - 1.5;
    if (f < 2.2) {
      hang = hang && 'bucket';
      f = Math.max(2.2, room(best.a, 0.8) - 1.5);
    }
    /* what hangs on the hook stays over the lot too */ const phi = clamp(
      Math.acos(clamp(f / span, 0.13, 0.6)),
      0.93,
      1.44,
    );
    luffer(
      mb,
      x,
      z,
      y0,
      h,
      {
        J: Math.min(span, f / Math.cos(phi)),
        phi,
        yaw: best.a,
        tail: clamp(best.g - 1.1, 3, 5.2),
        hex,
        house: r.pick([0xf6f4ee, 0xdfe9ee, 0xf4c63d]),
        load: hang,
        drop: r.f(4, 9) + span * 0.35,
      },
      lod,
    );
  }
}
/** Hoist in a wall frame at x: mast, two cages, landing at every floor. */
function hoist(mb, lod, x, H, fh, r, y0 = 0) {
  if (lod > 1) return;
  mb.push().translate(x, y0, 0);
  lattice(mb, [0, 0, 1.0], [0, H + 3, 1.0], 0.65, 0.65, Math.round((H + 3) / 1.6), [0xf4c63d], lod, { t: 0.08 });
  const hex = r.pick([0xf0953c, 0xd9583f, 0x4f86c9, 0xf4c63d]);
  for (const e of [-1, 1]) {
    const y = Math.floor(r.f(0, H / fh - 1)) * fh + 0.15;
    mb.use(hex, M.PLAIN).box(e > 0 ? 0.42 : -1.82, y, 0.42, e > 0 ? 1.82 : -0.42, y + 2.6, 1.6, 'xXyYzZ');
    if (!lod)
      mb.use(0xcfd8de, M.MESH).quad(
        [e > 0 ? 0.5 : -1.74, y + 0.9, 1.622],
        [e > 0 ? 1.74 : -0.5, y + 0.9, 1.622],
        [e > 0 ? 1.74 : -0.5, y + 2.4, 1.622],
        [e > 0 ? 0.5 : -1.74, y + 2.4, 1.622],
      );
  }
  if (!lod)
    for (let y = fh; y < H - 1; y += fh) {
      mb.use(STEEL, M.PLAIN).box(-1.9, y - 0.12, 0, 1.9, y - 0.04, 0.38, 'xXyYZ');
      mb.use(0x7fb46c, M.PLAIN)
        .box(-1.7, y + 0.1, 0.05, -0.5, y + 1.6, 0.09, 'xXyYzZ')
        .box(0.5, y + 0.1, 0.05, 1.7, y + 1.6, 0.09, 'xXyYzZ');
    }
  mb.pop();
}
/** Work lights hanging below a slab: y = underside. */
function lights(mb, lod, xs, zs, y, r) {
  const n = lod ? 1 : 3;
  for (let i = 0; i < 3; i++) {
    const u = r.i(0, xs.length - 2),
      v = i ? zs.length - 2 : r.i(0, zs.length - 2),
      x = (xs[u] + xs[u + 1]) / 2 + (i - 1) * 0.01,
      z = (zs[v] + zs[v + 1]) / 2 + (i === 2 ? 0.5 : 0);
    if (i < n) mb.use(LAMP, M.EMISSIVE, 60).box(x - 0.7, y - 0.2, z - 0.07, x + 0.7, y - 0.1, z + 0.07, 'xXyYzZ');
  }
}

// ================================================================================================ structures
/** Rectangle of the new building: clear of hoarding, scaffold and gate ramp; wide lots keep a yard on the side of the gate. */
function body(b, s, rng, { front = 7, share = [0.62, 0.8], back = 1, wide = 30, room = 0.07 } = {}) {
  const m = sideRoom(b, room),
    f = Math.max(b.d > 24 ? Math.min(front, b.d * 0.24) : b.d >= 18 ? 4 : FI + scafRoom(b) + 0.35, s.dep + 0.5),
    W = b.w - 2 * m,
    k = b.w > wide ? rng.f(...share) : 1,
    w = W * k,
    dir = s.gate[0] + s.gate[1] > 0 ? -1 : 1,
    x0 = dir < 0 ? -b.w / 2 + m : b.w / 2 - m - w;
  return { x0, x1: x0 + w, z0: -b.d / 2 + Math.max(m * back, FI + 0.12 + scafRoom(b)), z1: b.d / 2 - f };
}
const cx = (q) => (q.x0 + q.x1) / 2,
  cz = (q) => (q.z0 + q.z1) / 2,
  line = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n)),
  boxOf = (q, y0, y1) => [cx(q), cz(q), q.x1 - q.x0, q.z1 - q.z0, y0, y1];
const holdQ = (plot, q, e = 0) => plot.hold(q.x0 - e, q.z0 - e, q.x1 + e, q.z1 + e);
/** Columns, beams and slabs between the levels from and to (level l at l * fh); slabs up to level `slabs`; the last tier is only half erected when half is set. o: nx, nz, fh, cw, hex, mat, net, slabHex. */
function frame(mb, lod, q, o, r) {
  const { nx, nz, fh, cw, hex, mat = M.PLAIN, from, to, slabs, half: hf, net, slabHex = CONC, beamsAll = true } = o,
    e = 0.12 + cw / 2,
    xs = line(q.x0 + e, q.x1 - e, nx),
    zs = line(q.z0 + e, q.z1 - e, nz),
    y0 = from * fh,
    mid = Math.floor(nx / 2),
    bw = cw * 0.56,
    bh = Math.min(0.6, fh * 0.15);
  if (lod > 1) {
    if (slabs > from) {
      mb.setSeed(o.seed ?? 0);
      mb.facadeBox(q.x0, q.z0, q.x1, q.z1, y0, slabs * fh, M.PARKING_DECK, 6, fh, slabHex);
      mb.use(slabHex, M.CONCRETE).box(q.x0, y0, q.z0, q.x1, slabs * fh, q.z1, 'Y');
    }
    if (to > slabs)
      mb.use(hex, M.LATTICE).box(
        q.x0 + 0.3,
        Math.max(from, slabs) * fh,
        q.z0 + 0.3,
        q.x1 - 0.3,
        to * fh,
        q.z1 - 0.3,
        'xXzZ',
      );
    return { xs, zs };
  }
  const few = lod && nx * nz > 9;
  mb.use(hex, mat);
  xs.forEach((x, i) =>
    zs.forEach((z, j) => {
      if (few && i > 0 && i < nx && j > 0 && j < nz) return;
      const T = (hf && i > mid ? to - 1 : to) * fh + (to > slabs ? 0.35 : 0);
      if (T > y0 + 0.1) mb.box(x - cw / 2, y0, z - cw / 2, x + cw / 2, T, z + cw / 2, 'xXzZY');
    }),
  );
  for (let l = from + 1; l <= to; l++) {
    const y = l * fh,
      slab = l <= slabs,
      t = slab ? 0.16 : 0.02,
      top = y - t,
      all = beamsAll && (l > slabs - 3 || nx * nz < 13);
    if (lod && slab) {
      /* the slab is enough */
    } else {
      mb.use(hex, mat);
      const F = slab ? 'xXyzZ' : 'xXyYzZ';
      for (let j = 0; j <= nz; j++) {
        if ((lod || !all) && j > 0 && j < nz) continue;
        for (let i = 0; i < nx; i++)
          if (!(hf && l === to && i >= mid))
            mb.box(
              xs[i] + cw / 2,
              top - bh,
              zs[j] - bw / 2,
              xs[i + 1] - cw / 2,
              top,
              zs[j] + bw / 2,
              F.replace(/[xX]/g, ''),
            );
      }
      for (let i = 0; i <= nx; i++) {
        if (((lod || !all) && i > 0 && i < nx) || (hf && l === to && i > mid)) continue;
        for (let j = 0; j < nz; j++)
          mb.box(
            xs[i] - bw / 2,
            top - bh,
            zs[j] + cw / 2,
            xs[i] + bw / 2,
            top,
            zs[j + 1] - cw / 2,
            F.replace(/[zZ]/g, ''),
          );
      }
    }
    if (slab) {
      mb.use(slabHex, M.CONCRETE).box(q.x0, y - 0.16, q.z0, q.x1, y, q.z1, 'xXyYzZ');
      if (l % 2 && l > slabs - 6) lights(mb, lod, xs, zs, y - 0.17, r);
      if (net && !lod && l > slabs - 7) {
        mb.use(net, M.MESH);
        sheet(mb, corners(grow(q, -0.06)), y + 0.02, y + 1.2, true);
        mb.use(YEL, M.PLAIN);
        strip(mb, corners(grow(q, -0.06)), 0.05, y + 1.2, y + 1.25, { closed: true, bottom: true });
      }
    }
  }
  return { xs, zs };
}
/** Concrete core with its climbing form on top. */
function core(mb, lod, c, y0, y1, r, hex = 0xcfd6d8) {
  mb.use(hex, M.CONCRETE).box(c.x0, y0, c.z0, c.x1, y1 - 0.6, c.z1, 'xXzZ');
  mb.use(r.pick([0xf4c63d, 0x4f86c9, 0xe3bd7e, 0xd9583f]), M.PLAIN);
  if (lod) {
    mb.box(c.x0 - 0.22, y1 - 3.6, c.z0 - 0.22, c.x1 + 0.22, y1, c.z1 + 0.22, 'xXyYzZ');
    return;
  }
  strip(mb, corners(grow(c, 0.11)), 0.22, y1 - 3.6, y1, { closed: true, bottom: true });
  mb.use(PLY, M.WOOD).box(c.x0, y1 - 0.9, c.z0, c.x1, y1 - 0.8, c.z1, 'Y');
  {
    const n = Math.max(2, Math.round((c.x1 - c.x0) / 1.1)),
      m = Math.max(2, Math.round((c.z1 - c.z0) / 1.1));
    mb.use(RUSTY, M.PLAIN);
    for (const x of line(c.x0 + 0.2, c.x1 - 0.2, n))
      for (const z of line(c.z0 + 0.2, c.z1 - 0.2, m))
        if (x < c.x0 + 0.3 || x > c.x1 - 0.3 || z < c.z0 + 0.3 || z > c.z1 - 0.3)
          mb.box(x - 0.03, y1 - 0.8, z - 0.03, x + 0.03, y1 + 0.75, z + 0.03, 'xXzZY');
  }
  mb.use(STEEL, M.PLAIN);
  strip(mb, corners(grow(c, 0.7)), 0.8, y1 - 3.72, y1 - 3.62, { closed: true, bottom: true });
  mb.use(YEL, M.PLAIN);
  for (const h of [2.6, 3.1])
    strip(mb, corners(grow(c, 1.05)), 0.05, y1 - h - 0.05, y1 - h, { closed: true, bottom: true });
  mb.use(TRIM, M.PLAIN);
  for (const [x, z] of corners(grow(c, 1.05)))
    mb.box(x - 0.03, y1 - 3.65, z - 0.03, x + 0.03, y1 - 2.55, z + 0.03, 'xXzZY');
}
const bars = (mb, x, z, y, h, w, n = 2) => {
  mb.use(RUSTY, M.PLAIN);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const u = x + (i / (n - 1) - 0.5) * w,
        v = z + (j / (n - 1) - 0.5) * w;
      mb.box(u - 0.025, y, v - 0.025, u + 0.025, y + h + ((i + j) & 1) * 0.12, v + 0.025, 'xXzZY');
    }
};
/** Reinforcement mat over a rectangle: bars in both directions, lod 0 only. */
function mat(mb, q, y, step, flat = false) {
  mb.use(RUSTY, M.PLAIN);
  const nx = Math.min(44, Math.round((q.x1 - q.x0) / step)),
    nz = Math.min(44, Math.round((q.z1 - q.z0) / step));
  for (let i = 0; i <= nx; i++) {
    const x = lerp(q.x0, q.x1, i / nx);
    mb.box(x - 0.03, y, q.z0, x + 0.03, y + 0.05, q.z1, flat ? 'Y' : 'xXY');
  }
  for (let i = 0; i <= nz; i++) {
    const z = lerp(q.z0, q.z1, i / nz);
    mb.box(q.x0, y + 0.05, z - 0.03, q.x1, y + 0.1, z + 0.03, flat ? 'Y' : 'zZY');
  }
}

// ---- steel frame
A({
  id: 'con_steel',
  zh: '钢结构施工中的大楼',
  zones: { core: 1.2, mix: 0.9, pub: 1, TECH: 1, INDUSTRIAL: 0.5, RES_HIGH: 0.5, RES_MID: 0.4, OLDTOWN: 0.4 },
  w: [7.5, 95],
  d: [11, 80],
  floors: [3, 19],
  floorH: 3.9,
  plan(b, rng, s) {
    s.q = body(b, s, rng);
    const { q } = s,
      W = q.x1 - q.x0,
      D = q.z1 - q.z0;
    s.F = Math.max(3, b.floors);
    s.nx = Math.max(1, Math.round(W / rng.f(6.2, 8.4)));
    s.nz = Math.max(1, Math.round(D / rng.f(6.2, 8.4)));
    s.t = rng.f(0.35, 1);
    s.k = Math.max(2, Math.round(s.F * s.t));
    s.slabs = Math.max(0, s.k - rng.i(1, 3));
    s.clad = s.F > 5 && s.t > 0.6 ? Math.max(0, s.slabs - rng.i(2, 5)) : 0;
    s.half = rng.chance(0.6);
    s.hex = rng.pick([0xb8664c, 0xb8664c, 0x9aa7b4, 0xc8866a, 0x8fa9a0, 0xd9d4c8]);
    s.fm = rng.pick([M.CURTAIN_BLUE, M.WIN_RIBBON, M.CURTAIN_GRID, M.WIN_PUNCHED, M.CURTAIN_FINS]);
    s.net = rng.pick([0x5f9ad8, 0xf0953c, 0x6fb48a, 0xdfe6ea]);
    s.wrap = !s.clad && rng.chance(0.3) ? rng.pick(['b', 'lb', 'br', 'rbl']) : '';
    s.far = s.clad > s.k / 2 ? s.wall : s.hex;
    s.fac = s.clad > s.k / 2 ? FAR.CURTAIN : FAR.INDUSTRIAL;
    s.roof = CONC;
  },
  sil: (b, s) => [boxOf(s.q, 0, s.slabs * b.floorH || 1), boxOf(grow(s.q, -0.4), s.slabs * b.floorH, s.k * b.floorH)],
  draw(b, mb, lod, s) {
    const { q } = s,
      r = R(b, 1),
      fh = b.floorH,
      plot = site(b, mb, lod, s, { yd: [{ ...grow(q, 0.35), hex: 0xc9cfd1, mat: M.CONCRETE }] }),
      big = b.w >= 20 && b.d >= 20;
    holdQ(plot, q, 0.6);
    const y0 = lod > 1 ? G2 : 0.03;
    if (s.clad) {
      const Y = s.clad * fh;
      mb.facadeBox(q.x0 + 0.05, q.z0 + 0.05, q.x1 - 0.05, q.z1 - 0.05, y0, Y - 0.16, s.fm, 3.4, fh, s.wall);
      mb.use(CONC, M.CONCRETE).box(q.x0, Y - 0.16, q.z0, q.x1, Y, q.z1, 'xXyYzZ');
      if (!lod) {
        mb.use(0x6f7d8c, M.PLAIN);
        const w = Math.min(4, (q.x1 - q.x0) * 0.4);
        mb.box(cx(q) - w / 2, 0.03, q.z1 - 0.05, cx(q) + w / 2, 3.1, q.z1 + 0.02, 'xXYZ');
      }
    }
    const g = frame(
      mb,
      lod,
      q,
      {
        nx: s.nx,
        nz: s.nz,
        fh,
        cw: b.w > 24 ? 0.6 : 0.4,
        hex: s.hex,
        from: s.clad,
        to: s.k,
        slabs: s.slabs,
        half: s.half && s.nx > 1,
        net: s.net,
        seed: b.seed & 255,
      },
      r,
    );
    if (s.wrap) scaffold(b, mb, q, y0, s.k * fh - 0.3, { sides: s.wrap, cover: () => true, hex: s.sheet }, lod);
    if (!lod) {
      mb.use(s.hex, M.PLAIN);
      for (let l = Math.max(s.clad, s.slabs - 2); l < s.k - 1; l++) {
        const z = q.z1 - 0.12 - (b.w > 24 ? 0.3 : 0.2),
          i = r.i(0, s.nx - 1),
          c = 0.4;
        mb.beam([g.xs[i] + c, l * fh + 0.2, z], [g.xs[i + 1] - c, (l + 1) * fh - 0.9, z], 0.16, 0.16, false);
        mb.beam(
          [g.xs[i + 1] - c, l * fh + 0.2, z - 0.2],
          [g.xs[i] + c, (l + 1) * fh - 0.9, z - 0.2],
          0.16,
          0.16,
          false,
        );
      }
    }
    if (b.w >= 15 && b.d >= 17) {
      const i = clamp(Math.floor(s.nx / 2) - (s.nx > 3 ? r.i(0, 1) : 0), 0, s.nx - 1),
        j = clamp(Math.floor(s.nz / 2), 0, s.nz - 1);
      crane(b, mb, lod, (g.xs[i] + g.xs[i + 1]) / 2, (g.zs[j] + g.zs[j + 1]) / 2, y0, s.k * fh, 2);
    }
    if (lod < 2 && s.slabs > s.clad)
      for (let i = 0; i < 4; i++)
        prop(
          mb,
          i ? 'person_worker' : 'con_beams',
          r.f(q.x0 + 2.4, Math.max(q.x0 + 2.5, q.x1 - 2.4)),
          (i > 1 && s.slabs - 1 > s.clad ? s.slabs - 1 : s.slabs) * fh,
          r.f(q.z0 + 1.2, q.z1 - 1.2),
          i ? r.f(0, 6) : H90,
          i || b.w > 14 ? 1 : 0.4,
        );
    stock(b, mb, lod, plot, 3, [
      ['truck_flatbed', big ? 0.9 : 0, { yaws: [H90, -H90] }],
      ...HUTS,
      ['con_beams', 1.6],
      ['con_beams', 0.6],
      ['truck_crane', big ? 0.35 : 0],
      ['con_bags', 0.6],
      ['con_skip', 0.7, { edge: true }],
      ['con_mast', big ? 0.5 : 0],
      ...LIFE,
    ]);
  },
});

// ---- reinforced concrete frame
A({
  id: 'con_concrete',
  zh: '混凝土主体施工',
  zones: { core: 0.8, mix: 1, home: 0.6, RES_MID: 1, tower: 1, old: 0.7, HERITAGE: 0, hill: 0.6, pub: 1, work: 0.5 },
  w: [8, 80],
  d: [11, 70],
  floors: [2, 19],
  floorH: 3.1,
  plan(b, rng, s) {
    s.q = body(b, s, rng, { share: [0.55, 0.78] });
    const { q } = s;
    s.F = Math.max(2, b.floors);
    s.k = Math.max(1, Math.round(s.F * rng.f(0.3, 1)));
    s.nx = Math.max(1, Math.round((q.x1 - q.x0) / rng.f(4.6, 6.4)));
    s.nz = Math.max(1, Math.round((q.z1 - q.z0) / rng.f(4.6, 6.6)));
    s.sc = s.F > 3 || rng.chance(0.6) ? rng.pick(['frbl', 'frbl', 'fr', 'lf', 'rb', 'rbl']) : 'frbl';
    s.cv = rng.f(0.25, 1);
    s.see = rng.chance(0.35);
    s.up = rng.chance(0.4);
    s.core = rng.f(0.25, 0.7);
    s.far = 0xcdd3d4;
    s.fac = FAR.INDUSTRIAL;
    s.roof = PLY;
  },
  sil: (b, s) => [boxOf(s.q, 0, s.k * b.floorH)],
  draw(b, mb, lod, s) {
    const { q } = s,
      r = R(b, 1),
      fh = b.floorH,
      plot = site(b, mb, lod, s, { yd: [{ ...grow(q, 0.3), hex: 0xc9cfd1, mat: M.CONCRETE }] }),
      y0 = lod > 1 ? G2 : 0.03,
      T = s.k * fh,
      W = q.x1 - q.x0,
      D = q.z1 - q.z0,
      big = b.w >= 20 && b.d >= 20;
    holdQ(plot, q, scafRoom(b));
    const g = frame(
      mb,
      lod,
      q,
      {
        nx: s.nx,
        nz: s.nz,
        fh,
        cw: 0.55,
        hex: 0xc9d0d2,
        mat: M.CONCRETE,
        from: 0,
        to: s.k,
        slabs: s.k - (lod < 2 ? 1 : 0),
        slabHex: 0xd6dbdb,
        beamsAll: false,
        seed: b.seed & 255,
      },
      r,
    );
    const c = {
      x0: cx(q) - 1.7,
      x1: cx(q) + 1.7,
      z0: q.z0 + 0.9 + (D - 5) * s.core * 0.5,
      z1: q.z0 + 0.9 + (D - 5) * s.core * 0.5 + 3,
    };
    for (const [a, e, P] of [
      ['x0', 'x1', g.xs],
      ['z0', 'z1', g.zs],
    ])
      for (
        let k = 0;
        k < 9 &&
        P.some((v) =>
          [-0.275, 0.275].some((f) =>
            [0, 0.22, 0.3, 1.025, 1.075, 1.1].some(
              (o) => Math.abs(c[a] - o - v - f) < 0.02 || Math.abs(c[e] + o - v - f) < 0.02,
            ),
          ),
        );
        k++
      ) {
        c[a] += 0.045;
        c[e] += 0.045;
      } // no face of the core in the plane of a column
    if (lod < 2) {
      // forming deck of the next slab, shores below, reinforcement on it, starter bars, infill walls
      mb.use(PLY, M.WOOD).box(q.x0 - 0.12, T, q.z0 - 0.12, q.x1 + 0.12, T + 0.14, q.z1 + 0.12, 'xXyYzZ');
      const nx = Math.min(9, Math.round(W / 1.7)),
        nz = Math.min(8, Math.round(D / 1.9));
      if (!lod) {
        for (const l of s.k > 1 ? [0, 1] : [0]) {
          const yb = (s.k - 1 - l) * fh + (s.k - 1 - l ? 0 : 0.03),
            yt = l ? T - fh - 0.16 : T;
          mb.use(l ? 0x8fb0d4 : 0xd98a52, M.PLAIN);
          for (let i = 0; i <= nx; i++)
            for (let j = 0; j <= nz; j++) {
              if (l && i > 0 && i < nx && j > 0 && j < nz) continue;
              const x = lerp(q.x0 + 0.95, q.x1 - 0.95, i / nx),
                z = lerp(q.z0 + 0.95, q.z1 - 0.95, j / nz);
              if (g.xs.some((v) => Math.abs(v - x) < 0.36) && g.zs.some((v) => Math.abs(v - z) < 0.36)) continue;
              if (x > c.x0 - 1.25 && x < c.x1 + 1.25 && z > c.z0 - 1.25 && z < c.z1 + 1.25) continue;
              mb.box(x - 0.04, yb, z - 0.04, x + 0.04, yt, z + 0.04, 'xXzZ');
            }
        }
        const cut = lerp(q.x0, q.x1, r.f(0.35, 0.8));
        mat(mb, { x0: q.x0 + 0.25, z0: q.z0 + 0.25, x1: cut, z1: q.z1 - 0.25 }, T + 0.14, 0.55, true);
        for (const x of g.xs)
          for (const z of g.zs)
            if (W <= 9 || D <= 9 || x < c.x0 - 1.4 || x > c.x1 + 1.4 || z < c.z0 - 1.4 || z > c.z1 + 1.4)
              bars(mb, x, z, T + 0.14, 1.1, 0.4);
        if (s.up)
          for (const x of g.xs)
            for (const z of g.zs)
              if (
                x > cut + 0.6 &&
                (W <= 9 || D <= 9 || x < c.x0 - 1.8 || x > c.x1 + 1.8 || z < c.z0 - 1.8 || z > c.z1 + 1.8)
              )
                mb.use(PLY, M.WOOD).box(x - 0.4, T + 0.14, z - 0.4, x + 0.4, T + 1.0, z + 0.4, 'xXYzZ');
      }
      for (let l = 0; l < s.k - 1; l++)
        for (let i = 0; i < s.nx; i++)
          for (const [z, f] of [
            [q.z1 - 0.3, 1],
            [q.z0 + 0.3, 0],
          ])
            if (r.chance(f ? 0.22 : 0.6))
              mb.use(0xd3d9da, M.CONCRETE).box(
                g.xs[i] + 0.275,
                l * fh + (l ? 0 : 0.03),
                z - 0.1,
                g.xs[i + 1] - 0.275,
                (l + 1) * fh - 0.16,
                z + 0.1,
                'zZ',
              );
    }
    if (W > 9 && D > 9 && lod < 2) core(mb, lod, c, y0, T + 3.4, r);
    const see = s.see;
    scaffold(
      b,
      mb,
      q,
      y0,
      T,
      {
        sides: s.sc,
        cover: (k, u, v, i) => hashN(b.seed, i, k.charCodeAt(0)) % 100 < s.cv * 100,
        hex: s.sheet,
        see,
        rail: 1.2,
      },
      lod,
    );
    if (s.sc.includes('f') && s.k > 2 && s.cv > 0.75) bannerOn(b, mb, q, T * 0.62, s, lod);
    if (b.w >= 15 && b.d >= 16 && s.F > 4) {
      const i = s.nx > 2 ? 0 : s.nx - 1,
        j = s.nz > 1 ? s.nz - 1 : 0;
      crane(b, mb, lod, (g.xs[i] + g.xs[i + 1]) / 2, (g.zs[j] + g.zs[j + 1]) / 2, y0, T, 2);
    }
    if (lod < 2)
      for (let i = 0; i < 4; i++)
        prop(mb, 'person_worker', r.f(q.x0 + 1, q.x1 - 1), T + 0.14, r.f(q.z0 + 1, q.z1 - 1), r.f(0, 6));
    stock(b, mb, lod, plot, 3, [
      ['con_pump', big ? 0.7 : 0, { yaws: [Math.PI, H90, -H90] }],
      ['truck_mixer', big ? 0.95 : 0, { yaws: [H90, -H90, Math.PI] }],
      ...HUTS,
      ['con_rebar', 1.7],
      ['con_planks', 1.4],
      ['con_pipes', 1.2],
      ['con_saw', 0.8],
      ['con_bags', 0.6],
      ['con_skip', 0.6, { edge: true }],
      ...LIFE,
    ]);
  },
});

// ---- high-rise: concrete core ahead, steel frame, curtain wall climbing up, two luffing cranes
A({
  id: 'con_tower',
  zh: '超高层在建塔楼',
  zones: { CBD: 1.6, VERTICAL: 1, COMMERCIAL: 0.8, RES_HIGH: 1.2, WATERFRONT: 0.9, MIXED: 0.5, CIVIC: 0.4 },
  w: [26, 95],
  d: [26, 80],
  floors: [18, 48],
  floorH: 4,
  plan(b, rng, s) {
    const p = body(b, s, rng, { front: 9, share: [0.5, 0.7], room: 0.1 }),
      W = p.x1 - p.x0,
      D = p.z1 - p.z0,
      kw = Math.min(1, 46 / W),
      kd = Math.min(1, 42 / D);
    s.pod = rng.chance(0.6) && W > 24;
    s.p = p;
    const e = s.pod ? 1.6 : 0;
    s.q = {
      x0: cx(p) - (W * kw) / 2 + e,
      x1: cx(p) + (W * kw) / 2 - e,
      z0: cz(p) - (D * kd) / 2 + e,
      z1: cz(p) + (D * kd) / 2 - e,
    };
    const { q } = s;
    s.F = b.floors;
    s.k = Math.round(s.F * rng.f(0.45, 1));
    s.slabs = s.k - rng.i(2, 4);
    s.clad = Math.max(3, s.slabs - rng.i(3, 8));
    s.nx = Math.max(2, Math.round((q.x1 - q.x0) / 8.6));
    s.nz = Math.max(2, Math.round((q.z1 - q.z0) / 8.6));
    s.fm = rng.pick([M.CURTAIN_BLUE, M.CURTAIN_GRID, M.CURTAIN_FINS, M.WIN_RIBBON, M.BALCONY_GLASS, M.CURTAIN_DIAG]);
    s.wall = rng.pick([0x9cc7ea, 0xb5d8f2, 0xa9d3e8, 0xc9e4f4, 0xe3e8ec, 0xf0eadc]);
    s.hex = rng.pick([0xb8664c, 0x9aa7b4, 0xc8866a]);
    s.net = rng.pick([0x5f9ad8, 0xf0953c, 0xdfe6ea]);
    s.screen = rng.chance(0.55) ? rng.pick([0xf4c63d, 0xe8edf0, 0x7fb0dc, 0x9fcf9a]) : 0;
    s.podH = rng.i(2, 4);
    s.fac = FAR.CURTAIN;
    s.roof = CONC;
  },
  sil: (b, s) => [
    boxOf(s.q, 0, s.slabs * b.floorH),
    s.pod
      ? boxOf(s.p, 0, s.podH * b.floorH)
      : boxOf(grow(s.q, -(s.q.x1 - s.q.x0) * 0.3), s.slabs * b.floorH, (s.k + 2) * b.floorH),
  ],
  draw(b, mb, lod, s) {
    const { q, p } = s,
      r = R(b, 1),
      fh = b.floorH,
      plot = site(b, mb, lod, s, { yd: [{ ...grow(s.pod ? p : q, 0.3), hex: 0xc9cfd1, mat: M.CONCRETE }], lane: 8 }),
      y0 = lod > 1 ? G2 : 0.03,
      Y = s.clad * fh,
      W = q.x1 - q.x0,
      D = q.z1 - q.z0;
    holdQ(plot, s.pod ? p : q, 0.6);
    let yb = y0;
    if (s.pod) {
      yb = s.podH * fh;
      if (s.k * 0.6 > s.podH) {
        mb.facadeBox(p.x0, p.z0, p.x1, p.z1, y0, yb - 0.3, M.WIN_RIBBON, 4, fh, mixHex(s.wall, 0xf4f1ea, 0.5));
        mb.use(CONC, M.CONCRETE).box(p.x0 - 0.15, yb - 0.3, p.z0 - 0.15, p.x1 + 0.15, yb, p.z1 + 0.15, 'xXyYzZ');
      }
    }
    mb.facadeBox(q.x0 + 0.05, q.z0 + 0.05, q.x1 - 0.05, q.z1 - 0.05, yb, Y - 0.16, s.fm, 3, fh, s.wall);
    mb.use(CONC, M.CONCRETE).box(q.x0, Y - 0.16, q.z0, q.x1, Y, q.z1, 'xXyYzZ');
    const g = frame(
      mb,
      lod,
      q,
      {
        nx: s.nx,
        nz: s.nz,
        fh,
        cw: 0.7,
        hex: s.hex,
        from: s.clad,
        to: s.k,
        slabs: s.slabs,
        half: false,
        net: s.net,
        seed: b.seed & 255,
      },
      r,
    );
    if (s.screen && s.slabs - 2 > s.clad) {
      const e = grow(q, 0.55),
        a = (s.slabs - 2) * fh + 0.7,
        t = (s.slabs + 1) * fh - 0.5;
      mb.use(s.screen, lod ? M.PLAIN : M.CORRUGATED).box(e.x0, a, e.z0, e.x1, t, e.z1, 'xXzZ');
      if (lod < 2) sheetIn(mb, e.x0, e.z0, e.x1, e.z1, a, t);
      if (lod < 2) at(mb, cx(q), (a + t) / 2, e.z1 + 0.05, 0, () => firmBoard(mb, s, 10.5, 2.7, lod));
    }
    const i0 = Math.floor((s.nx - 1) / 2),
      two = W > 22,
      c = {
        x0: g.xs[i0] + 1.1 - (s.nx > 3 ? 2.8 : s.nx > 2 ? 1.2 : 0),
        x1: g.xs[Math.min(s.nx, i0 + 1)] - 0.9,
        z0: lerp(q.z0, q.z1, 0.28),
        z1: lerp(q.z0, q.z1, 0.72),
      };
    /* clear of the crane masts */ if (two) c.x0 = Math.max(c.x0, (g.xs[0] + g.xs[1]) / 2 + 2.63);
    c.x1 = Math.min(c.x1, (g.xs[s.nx] + g.xs[s.nx - 1]) / 2 - 2.63);
    core(mb, lod, c, Y + (lod > 1 ? 0 : 0), (s.k + 2) * fh, r);
    const n = two ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const x =
          n > 1 ? (i ? (g.xs[s.nx] + g.xs[s.nx - 1]) / 2 : (g.xs[0] + g.xs[1]) / 2) : (g.xs[s.nx] + g.xs[s.nx - 1]) / 2,
        z = (i ? g.zs[0] + g.zs[1] : g.zs[s.nz] + g.zs[s.nz - 1]) / 2;
      crane(b, mb, lod, x, z, Y, (s.k + 1) * fh, 2 + i * 7, { hammerOk: false, clear: 8, J: clamp(W * 0.8, 24, 40) });
    }
    onSide(mb, q, s.flip ? 'l' : 'r', (L) =>
      at(mb, 0, 0, 0, 0, () => {
        if (!s.pod) hoist(mb, lod, L * 0.45, Math.min(Y, s.slabs * fh), fh * 2, r, y0);
      }),
    );
    if (lod < 2)
      for (let i = 0; i < 5; i++)
        prop(
          mb,
          i > 1 ? 'person_worker' : 'con_beams',
          r.f(q.x0 + 4, q.x1 - 4),
          s.slabs * fh,
          q.z1 - r.f(1.5, 3),
          i > 1 ? r.f(0, 6) : H90,
        );
    void D;
    if (s.pod && !lod && s.k * 0.6 > s.podH)
      parapet(mb, grow(p, 0.15), s.podH * fh, { kind: 'rail', roof: CONC, surface: false, h: 1.1 }, lod);
    stock(b, mb, lod, plot, 3, [
      ['con_office_2', 1, { edge: true }],
      ['truck_flatbed', 1.2, { yaws: [H90, -H90, Math.PI] }],
      ['truck_mixer', 0.9, { yaws: [H90, -H90, Math.PI] }],
      ...HUTS,
      ['con_beams', 1.8],
      ['con_mast', 1],
      ['con_rebar', 1],
      ['truck_crane', 0.6],
      ['con_silo', 0.4, { edge: true }],
      ['con_skip', 1.2, { edge: true }],
      ['con_mastlight', 1],
      ...LIFE,
    ]);
  },
});

// ---- small and middle building behind scaffold and sheets
A({
  id: 'con_scaffold',
  zh: '脚手架围护中的楼房',
  zones: { core: 1, mix: 1.2, home: 0.9, RES_MID: 1.2, tower: 0.7, old: 1, hill: 0.9, pub: 0.7, work: 0.4 },
  w: [7, 45],
  d: [10, 40],
  floors: [2, 14],
  floorH: 3,
  plan(b, rng, s) {
    s.q = body(b, s, rng, { wide: 24, front: 5 });
    s.F = b.floors;
    s.cv = rng.pick([1, 1, 0.9, 0.7, 0.5]);
    s.top = rng.chance(0.3) ? rng.f(0.55, 0.85) : 1;
    s.see = rng.chance(0.3);
    s.wm = rng.pick([M.WIN_DOUBLE, M.WIN_PUNCHED, M.WIN_RIBBON, M.WIN_ABANDONED, M.WIN_SMALL]);
    s.pk = rng.pick(['coping', 'rail', 'plain']);
    s.pitch = b.floors < 4 && rng.chance(0.45);
    s.canopy = rng.chance(0.5);
    s.far = s.see ? s.wall : mixHex(s.sheet, s.wall, 0.25);
    s.crane = rng.chance(0.45);
  },
  sil: (b, s) => [boxOf(grow(s.q, 0.7), 0, s.F * b.floorH * s.top + 1), boxOf(s.q, 0, s.F * b.floorH)],
  draw(b, mb, lod, s) {
    const { q } = s,
      r = R(b, 1),
      H = s.F * b.floorH,
      plot = site(b, mb, lod, s, { yd: [{ ...grow(q, 0.3), hex: 0xc9cfd1, mat: M.CONCRETE }] }),
      y0 = lod > 1 ? G2 : 0.03;
    holdQ(plot, q, scafRoom(b));
    mb.facadeBox(
      q.x0,
      q.z0,
      q.x1,
      q.z1,
      y0,
      H,
      { f: s.wm, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL },
      3.2,
      b.floorH,
      s.wall,
    );
    if (s.pitch) {
      mb.use(r.pick([0x5f6f88, 0xb5614c, 0x7a6a78, 0x7f8f9f]), M.ROOF_TILE).gable(
        q.x0,
        q.z0,
        q.x1,
        q.z1,
        H,
        Math.min(q.x1 - q.x0, q.z1 - q.z0) * 0.26,
        { axis: q.x1 - q.x0 > q.z1 - q.z0 ? 'x' : 'z', over: 0.18, gableHex: s.wall },
      );
    } else {
      parapet(mb, q, H, { kind: lod ? 'plain' : s.pk, hex: s.wall, roof: s.roof, h: 0.9 }, lod);
      if (!lod && q.x1 - q.x0 > 6)
        roofClutter(mb, q.x0, q.z0, q.x1, q.z1, H, r, { density: 0.35, hex: s.wall, garden: false, home: false }, lod);
    }
    scaffold(
      b,
      mb,
      q,
      y0,
      H * s.top,
      {
        cover: (k, u, v, i) => hashN(b.seed, i, k.charCodeAt(0)) % 100 < s.cv * 100,
        hex: s.sheet,
        see: s.see,
        rail: s.pitch ? 0.6 : 1.3,
      },
      lod,
    );
    if (s.F > 2 && s.cv > 0.8) bannerOn(b, mb, q, H * s.top * 0.6, s, lod);
    const e = SA + scafDepth(b) + 0.1;
    if (s.canopy && !lod && b.d / 2 - FI - q.z1 - e > 1.6) {
      const y = 3.4;
      mb.use(0xd8c49a, M.PLAIN);
      const z = q.z1 + e + 0.06;
      mb.quad([q.x0, y, z], [q.x1, y, z], [q.x1, y + 0.7, z + 1.3], [q.x0, y + 0.7, z + 1.3]);
      mb.quad([q.x1, y, z], [q.x0, y, z], [q.x0, y + 0.7, z + 1.3], [q.x1, y + 0.7, z + 1.3]);
    }
    if (s.crane && b.w > 19 && b.d > 19 && s.F > 5)
      crane(
        b,
        mb,
        lod,
        q.x0 > -b.w / 2 + 6 ? q.x0 - 3 : q.x1 + 3 < b.w / 2 - 3 ? q.x1 + 3 : cx(q),
        cz(q),
        q.x0 > -b.w / 2 + 6 || q.x1 + 3 < b.w / 2 - 3 ? y0 : H,
        H,
        2,
      );
    stock(b, mb, lod, plot, 3, [
      ['truck_flatbed', b.d > 24 ? 0.7 : 0, { yaws: [H90, -H90] }],
      ...HUTS,
      ['con_pipes', 1.8],
      ['con_planks', 0.9],
      ['con_bags', 1.2],
      ['con_blocks', 0.8],
      ['con_skip', 0.8, { edge: true }],
      ['van_delivery', 0.4],
      ...LIFE,
    ]);
  },
});

// ================================================================================================ timber houses
/** House of nf floors in one stage: 0 foundation, 1 bare frame, 2 frame with the roof on, 3 wrapped with windows, 4 finished. y0 = ground. */
function house(mb, lod, q, st, nf, o, r) {
  const fh = 2.8,
    f = 0.42,
    W = q.x1 - q.x0,
    D = q.z1 - q.z0,
    X = W >= D,
    rise = Math.min(W, D) * 0.5 * o.k,
    H = f + nf * fh,
    y0 = lod > 1 ? G2 : 0.03;
  mb.use(0xc9cfd1, M.CONCRETE);
  if (st === 0) {
    if (lod) {
      mb.box(q.x0, y0, q.z0, q.x1, f + 0.2, q.z1);
      return f;
    }
    mb.box(q.x0, y0, q.z0, q.x1, 0.16, q.z1);
    const e = 0.08;
    strip(mb, corners(grow(q, -e)), 0.16, 0.16, 0.62, { closed: true });
    for (const t of [0.35, 0.68]) {
      mb.box(q.x0 + 0.16, 0.16, lerp(q.z0, q.z1, t) - 0.07, q.x1 - 0.16, 0.62, lerp(q.z0, q.z1, t) + 0.07, 'zZY');
    }
    mb.box(
      lerp(q.x0, q.x1, 0.45) - 0.07,
      0.16,
      q.z0 + 0.16,
      lerp(q.x0, q.x1, 0.45) + 0.07,
      0.6,
      lerp(q.z0, q.z1, 0.35) - 0.07,
      'xXY',
    );
    mb.use(STEEL, M.PLAIN);
    for (let i = 1; i < 7; i++) mb.cbox(lerp(q.x0, q.x1, i / 7), 0.62, q.z1 - 0.08, 0.03, 0.12, 0.03, 'xXzZY');
    return f;
  }
  if (lod < 2) mb.box(q.x0 - 0.02, y0, q.z0 - 0.02, q.x1 + 0.02, f, q.z1 + 0.02);
  if (st >= 3 || lod > 1 || (lod && o.light)) {
    const frm = st < 3;
    if (frm) mb.facadeBox(q.x0, q.z0, q.x1, q.z1, lod > 1 ? G2 : f, H, M.WOOD_LATTICE, 1.8, fh, WOOD);
    else if (st === 4)
      mb.facadeBox(
        q.x0,
        q.z0,
        q.x1,
        q.z1,
        lod > 1 ? G2 : f,
        H,
        { f: M.WIN_DOUBLE, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL },
        3,
        fh,
        o.wall,
      );
    else {
      mb.use(o.wrap, M.PLAIN).box(q.x0, lod > 1 ? G2 : f, q.z0, q.x1, H, q.z1, 'xXzZ');
      if (!lod)
        for (const k of 'fb')
          onSide(mb, q, k, (L) => {
            const n = Math.max(1, Math.round(L / 2.8));
            for (let i = 0; i < n; i++)
              for (let l = 0; l < nf; l++)
                windowGeo(
                  mb,
                  (L * (i + 0.5)) / n,
                  f + l * fh + (l || i ? 0.95 : 0.35),
                  0,
                  1.4,
                  l || i ? 1.15 : 1.75,
                  { kind: 'sliding' },
                  lod,
                );
            mb.use(0x7fb0dc, M.PLAIN);
            for (let l = 0; l < nf; l++)
              mb.quad(
                [0.1, f + l * fh + 0.08, 0.022],
                [L - 0.1, f + l * fh + 0.08, 0.022],
                [L - 0.1, f + l * fh + 0.2, 0.022],
                [0.1, f + l * fh + 0.2, 0.022],
              );
          });
    }
  } else {
    // posts, plates, joists, braces
    const nx = Math.max(2, Math.round(W / 1.82)),
      nz = Math.max(2, Math.round(D / 1.82)),
      a = 0.06,
      xs = line(q.x0 + a, q.x1 - a, nx),
      zs = line(q.z0 + a, q.z1 - a, nz),
      im = nx >> 1,
      jm = nz >> 1;
    mb.use(WOOD, M.WOOD);
    for (let l = 0; l < nf; l++) {
      const ya = f + l * fh + (l ? 0.03 : 0),
        yb = f + (l + 1) * fh - 0.24;
      for (let i = 0; i <= nx; i++)
        for (let j = 0; j <= nz; j++) {
          if (i > 0 && i < nx && j > 0 && j < nz && (lod || (i !== im && j !== jm))) continue;
          if (lod && (i + j) & 1) continue;
          mb.box(xs[i] - 0.06, ya, zs[j] - 0.06, xs[i] + 0.06, yb, zs[j] + 0.06, 'xXzZ');
        }
      strip(mb, corners(grow(q, -a)), 0.12, yb, yb + 0.24, { closed: true, bottom: true, top: l === nf - 1 });
      if (l < nf - 1) mb.box(q.x0 + (lod ? 0 : 0.0), yb + 0.24, q.z0, q.x1, yb + 0.27, q.z1, 'xXzZY');
      if (!lod) {
        mb.box(q.x0 + 0.12, yb + 0.02, zs[jm] - 0.06, q.x1 - 0.12, yb + 0.22, zs[jm] + 0.06, 'yYzZ');
        for (let i = 1; i < nx; i++)
          for (const [za, zb] of [
            [q.z0 + 0.12, zs[jm] - 0.06],
            [zs[jm] + 0.06, q.z1 - 0.12],
          ])
            mb.box(xs[i] - 0.05, yb + 0.04, za, xs[i] + 0.05, yb + 0.2, zb, 'xXyY');
        mb.use(0xcfa671, M.WOOD);
        for (const [z, sg] of [
          [q.z1 - a, 1],
          [q.z0 + a, -1],
        ])
          for (const i of [0, nx - 1]) {
            const u = xs[i] + 0.08,
              v = xs[i + 1] - 0.08,
              k = i ? 1 : 0;
            mb.beam([k ? v : u, ya + 0.05, z], [k ? u : v, yb - 0.04, z], 0.04, 0.09, false);
            void sg;
          }
        if (r.chance(0.6)) {
          mb.use(PLY, M.WOOD);
          const n = r.i(1, nz);
          for (let j = 0; j < n; j++)
            mb.box(o.flip ? q.x1 : q.x0 - 0.03, ya, zs[j], o.flip ? q.x1 + 0.03 : q.x0, yb, zs[j + 1] - 0.04, 'xXzZY');
        }
        mb.use(WOOD, M.WOOD);
      }
    }
  }
  const x0 = q.x0,
    x1 = q.x1,
    z0 = q.z0,
    z1 = q.z1;
  if (lod > 1) {
    const y = H + rise,
      a = X
        ? [
            [x0, H, z1],
            [x1, H, z1],
            [x1, H, z0],
            [x0, H, z0],
          ]
        : [
            [x1, H, z1],
            [x1, H, z0],
            [x0, H, z0],
            [x0, H, z1],
          ],
      u = X ? [x0, y, cz(q)] : [cx(q), y, z1],
      v = X ? [x1, y, cz(q)] : [cx(q), y, z0];
    mb.use(st === 4 ? o.tile : st > 1 ? 0x74828f : WOOD, M.PLAIN)
      .quad(a[0], a[1], v, u)
      .quad(a[2], a[3], u, v);
    mb.use(st === 4 ? o.wall : st === 3 ? o.wrap : PLY, M.PLAIN)
      .tri(a[1], a[2], v)
      .tri(a[3], a[0], u);
    return y;
  }
  if (st >= 2 || lod > 1 || (lod && o.light)) {
    mb.use(
      st === 4 ? o.tile : st === 3 ? 0x7a8898 : st === 2 ? 0x6f7f92 : WOOD,
      st === 4 ? M.ROOF_TILE : st === 1 ? M.WOOD : M.PLAIN,
    ).gable(x0, z0, x1, z1, H, rise, {
      axis: X ? 'x' : 'z',
      over: st === 4 && o.light ? 0.4 : 0.14,
      th: 0.16,
      gableHex: st === 4 ? o.wall : st === 3 ? o.wrap : PLY,
      gableMat: st > 2 ? M.PLASTER : M.WOOD,
    });
    if (st === 2 && !lod && r.chance(0.6)) {
      const k = rise / (Math.min(W, D) / 2),
        c = 0.05,
        t = (v) => H + rise - v * k + 0.16 + c,
        a = r.f(0.1, 0.3),
        e = r.f(0.6, 0.9);
      mb.use(0x4f8fd6, M.PLAIN);
      const hh = (Math.min(W, D) / 2) * 0.8,
        P = X ? (u, v) => [lerp(x0, x1, u), t(v), cz(q) + v] : (u, v) => [cx(q) + v, t(v), lerp(z1, z0, u)];
      mb.quad(P(a, hh), P(e, hh), P(e, 0.05), P(a, 0.05));
    }
    return H + rise;
  }
  const hf = Math.min(W, D) / 2,
    L = X ? W : D,
    n = Math.max(3, Math.round(L / (lod ? 1.9 : 0.91))),
    P = (u, v, y) =>
      X ? [lerp(x0 + 0.06, x1 - 0.06, u), y, cz(q) + v] : [cx(q) + v, y, lerp(z0 + 0.06, z1 - 0.06, u)];
  mb.use(WOOD, M.WOOD).beam(P(0, 0, H + rise - 0.1), P(1, 0, H + rise - 0.1), 0.12, 0.24);
  for (let i = 0; i <= n; i++)
    for (const sg of [-1, 1])
      mb.beam(
        P(i / n, sg * 0.07, H + rise),
        P(i / n, sg * (hf + 0.14), H - 0.14 * (rise / hf) + 0.06),
        0.06,
        0.12,
        false,
      );
  for (const v of [-0.5, 0.5])
    mb.beam(P(0, v * hf, H + rise * 0.5 - 0.13), P(1, v * hf, H + rise * 0.5 - 0.13), 0.1, 0.12);
  for (const u of [0, 0.5, 1]) mb.beam(P(u, 0, H), P(u, 0, H + rise - 0.22), 0.1, 0.1, false);
  return H + rise;
}
const HOUSE = (rng) => ({
  k: rng.f(0.42, 0.75),
  wrap: rng.pick([0xf4f5f3, 0xe3e9ec, 0xf0ead8, 0xd9e6e0]),
  wall: vary(rng, rng.pick(WALLS), 0.05),
  tile: rng.pick([0x5f6f88, 0x7a6a78, 0x4f6a72, 0xb5614c, 0x8c5f4e]),
  flip: rng.chance(0.5),
});
A({
  id: 'con_timber',
  zh: '木结构住宅施工',
  zones: { RES_LOW: 1.5, SUBURB: 1.5, RES_MID: 0.8, old: 0.9, HERITAGE: 1, hill: 1.3, land: 1.2, MIXED: 0.4 },
  w: [7, 24],
  d: [10, 26],
  floors: [1, 3],
  floorH: 2.8,
  plan(b, rng, s) {
    const q = body(b, s, rng, { wide: 15, share: [0.6, 0.85], front: 4.5 }),
      D = q.z1 - q.z0,
      mx = 12;
    if (D > mx) q.z0 = q.z1 - mx;
    s.q = q;
    s.st = rng.weighted([1, 2, 3, 0], [4, 3, 2.4, 0.8]);
    s.F = Math.min(b.floors, 3);
    s.o = HOUSE(rng);
    s.sc = s.st > 0 && rng.chance(0.85);
    s.cv = rng.f(0.1, 0.9);
    s.sheet = rng.pick([0xe8edf0, 0x9cc0e2, 0xbcd8c4, 0xd5dee6]);
    s.far = s.st === 3 ? s.o.wrap : WOOD;
    s.roof = s.st > 1 ? 0x6f7f92 : WOOD;
    s.fac = FAR.HOUSE;
  },
  sil: (b, s) => [boxOf(s.q, 0, s.st ? s.F * 2.8 + 1.8 : 0.6)],
  draw(b, mb, lod, s) {
    const { q } = s,
      r = R(b, 1),
      plot = site(b, mb, lod, s, { lane: 4 });
    holdQ(plot, q, s.sc ? scafRoom(b) : 0.5);
    house(mb, lod, q, s.st, s.F, s.o, r);
    if (s.sc)
      scaffold(
        b,
        mb,
        q,
        lod > 1 ? G2 : 0.02,
        s.F * 2.8 + 0.4,
        {
          sides: s.o.flip ? 'frbl' : 'rbl',
          cover: (k, u, v, i) => hashN(b.seed, i, k.charCodeAt(0)) % 100 < s.cv * (k === 'f' ? 40 : 100),
          hex: s.sheet,
          see: true,
          rail: 0.9,
        },
        lod,
      );
    if (lod < 2 && s.st === 1 && s.F > 1) prop(mb, 'person_worker', cx(q), 0.45 + 2.8, cz(q) + 0.6, 1);
    stock(b, mb, lod, plot, 3, [
      ['truck_crane', b.w > 18 && b.d > 20 ? 0.5 : 0],
      ['truck_kei', 0.6],
      ['con_toilet', 0.95, { edge: true }],
      ['con_planks', 1.7],
      ['con_saw', 0.8],
      ['con_blocks', 0.5],
      ['con_bags', 0.5],
      ['con_skip', 0.4, { edge: true }],
      ['con_mini', s.st ? 0.1 : 0.8],
      ['person_worker', 1.6],
      ['con_cones', 0.4],
      ['con_gravel', 0.4],
    ]);
  },
});

// ---- several houses of a developer, each one a step further
A({
  id: 'con_houses',
  zh: '新建住宅小区工地',
  zones: { RES_LOW: 1.2, SUBURB: 1.5, HILLSIDE: 0.7, RES_MID: 0.7, land: 0.8, old: 0.3 },
  w: [18, 60],
  d: [14, 50],
  floors: [1, 3],
  floorH: 2.8,
  slope: false,
  plan(b, rng, s) {
    s.fh = 2;
    const two = b.d > 34,
      n = Math.max(2, Math.floor((b.w - 3) / rng.f(9.5, 11.5))),
      P = (b.w - 2.4) / n,
      base = rng.f(0.5, 3.6),
      front = Math.max(4.6, s.dep + 0.8),
      L = [];
    s.lane = 4.6;
    for (let j = 0; j < (two ? 2 : 1); j++)
      for (let i = 0; i < n; i++) {
        const x = -b.w / 2 + 1.2 + (i + 0.5) * P,
          w = Math.min(P - 2.6, 9.4) * rng.f(0.86, 1),
          zt = b.d / 2 - front - rng.f(0, 0.9) - (two && j ? (b.d - front) / 2 + 1 : 0),
          dm = (two ? (b.d - front) / 2 : b.d - front) - 3.4,
          d = Math.min(dm, 11.5) * rng.f(0.85, 1);
        L.push({
          q: { x0: x - w / 2, x1: x + w / 2, z0: zt - d, z1: zt },
          st: clamp(Math.round(base + rng.f(-1.6, 1.6)), 0, 4),
          F: rng.weighted([1, 2, 3], [1, 6, 1]),
          o: { ...HOUSE(rng), light: true },
        });
      }
    s.L = L;
    s.pitch = P;
    s.far = s.wall;
    s.roof = 0x7a8898;
    s.fac = FAR.HOUSE;
    s.gm = M.GRAVEL;
  },
  sil: (b, s) =>
    s.L.filter((h) => h.st > 0)
      .slice(0, 2)
      .map((h) => boxOf(h.q, 0, h.F * 2.8 + 1.6)),
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      plot = site(b, mb, lod, s, { lane: 3.4 });
    s.L.forEach((h, i) => {
      holdQ(plot, h.q, 0.5);
      const t = R(b, 40 + i),
        sc = (h.st === 1 || h.st === 3) && h.q.x1 - h.q.x0 < s.pitch - 2.2;
      if (sc) holdQ(plot, h.q, 1.05);
      house(mb, lod, h.q, h.st, h.F, h.o, t);
      if (sc && !lod)
        scaffold(
          { ...b, w: 9, seed: b.seed + i },
          mb,
          h.q,
          0.02,
          h.F * 2.8 + 0.3,
          {
            sides: 'frbl',
            cover: (k, u, v, j) => hashN(b.seed, i, j, k.charCodeAt(0)) % 100 < 45,
            hex: s.sheet,
            see: true,
            rail: 0.9,
          },
          lod,
        );
    });
    void r;
    stock(b, mb, lod, plot, 3, [
      ['truck_kei', 0.9],
      ['con_office_s', 0.7, { edge: true }],
      ['con_toilet', 0.95, { edge: true }],
      ['con_mini', 1],
      ['con_planks', 2.2],
      ['con_blocks', 1.2],
      ['con_gravel', 0.9],
      ['con_soil', 0.5],
      ['con_saw', 0.8],
      ['con_skip', 0.7, { edge: true }],
      ['person_worker', 2.4],
      ['con_bags', 1],
    ]);
  },
});

// ================================================================================================ steel hall, finished shell, repair
A({
  id: 'con_hall',
  zh: '钢结构厂房施工',
  zones: {
    INDUSTRIAL: 2.6,
    PORT: 2.4,
    TECH: 1.2,
    SUBURB: 0.5,
    CIVIC: 0.7,
    land: 0.8,
    MIXED: 0.2,
    RESORT: 0.4,
    DANCHI: 0.3,
  },
  w: [20, 95],
  d: [20, 80],
  floors: [1, 3],
  floorH: 4.5,
  plan(b, rng, s) {
    s.q = body(b, s, rng, { front: 9, wide: 44, share: [0.6, 0.85] });
    const { q } = s,
      W = q.x1 - q.x0,
      D = q.z1 - q.z0;
    s.X = W < D;
    s.H = rng.f(6, 9.5);
    s.rise = Math.min(W, D) * rng.f(0.08, 0.16);
    const L = s.X ? D : W;
    s.n = Math.max(3, Math.round(L / 6.2));
    s.up = rng.i(Math.ceil(s.n * 0.5), s.n);
    s.done = rng.i(0, Math.max(0, s.up - 1));
    s.hex = rng.pick([0xb8664c, 0x9aa7b4, 0x6f9fd0, 0xd9d4c8]);
    s.wall = vary(rng, rng.pick([0xe3e8ec, 0xc9dcec, 0xf0eadc, 0xcfe0d4]), 0.03);
    s.roof = rng.pick([0x9fb4c8, 0xc3ccd2, 0x8fb39a]);
    s.far = s.done ? s.wall : s.hex;
    s.fac = FAR.INDUSTRIAL;
  },
  sil: (b, s) => {
    const { q } = s,
      t = s.done / s.n;
    return s.done
      ? [boxOf(s.X ? { ...q, z1: lerp(q.z0, q.z1, t) } : { ...q, x1: lerp(q.x0, q.x1, t) }, 0, s.H + s.rise * 0.5)]
      : [boxOf(q, 0, 1.2)];
  },
  draw(b, mb, lod, s) {
    const { q } = s,
      r = R(b, 1),
      plot = site(b, mb, lod, s, { yd: [{ ...grow(q, 0.5), hex: 0xcfd5d6, mat: M.CONCRETE }], lane: 8 }),
      y0 = lod > 1 ? G2 : 0.03,
      W = q.x1 - q.x0,
      D = q.z1 - q.z0,
      L = s.X ? D : W,
      B = s.X ? W : D,
      H = s.H;
    // local frame: u along the hall from the closed end, v across
    mb.push();
    if (s.X) mb.translate(cx(q), 0, q.z0);
    else mb.translate(q.x0, 0, cz(q)).rotateY(H90);
    const u = (i) => (L * i) / s.n,
      h2 = B / 2,
      k = s.rise / h2; // +z of the frame runs along the hall
    if (s.done) {
      const e = u(s.done);
      mb.facade(-h2, 0, -h2, e, y0, H, M.WIN_INDUSTRIAL, 5, H, s.wall);
      mb.facade(h2, e, h2, 0, y0, H, M.WIN_INDUSTRIAL, 5, H, s.wall);
      mb.use(s.wall, M.CORRUGATED);
      mb.quad([h2, y0, 0], [-h2, y0, 0], [-h2, H, 0], [h2, H, 0]);
      mb.tri([h2, H, 0], [-h2, H, 0], [0, H + s.rise, 0]);
      mb.use(s.roof, M.ROOF_METAL);
      const o = lod > 1 ? 0.1 : 0.35;
      for (const sg of [-1, 1]) {
        const a = [sg * (h2 + o), H - o * k + 0.3, sg > 0 ? e : -0.2],
          c = [sg * (h2 + o), H - o * k + 0.3, sg > 0 ? -0.2 : e],
          d = [0, H + s.rise + 0.3, sg > 0 ? -0.2 : e],
          f = [0, H + s.rise + 0.3, sg > 0 ? e : -0.2];
        mb.quad(a, c, d, f);
        if (lod < 2) {
          mb.use(mixHex(s.roof, 0xffffff, 0.3), M.PLAIN);
          const dn = (p) => [p[0], p[1] - 0.12, p[2]];
          mb.quad(dn(c), dn(a), dn(f), dn(d));
          mb.use(s.roof, M.ROOF_METAL);
        }
      }
      if (lod < 2) {
        mb.use(mixHex(s.wall, 0x8fa6c0, 0.3), M.PLAIN);
        mb.quad([-h2 + 0.15, y0, e], [-h2 + 0.15, y0, 0.15], [-h2 + 0.15, H, 0.15], [-h2 + 0.15, H, e]);
        mb.quad([h2 - 0.15, y0, 0.15], [h2 - 0.15, y0, e], [h2 - 0.15, H, e], [h2 - 0.15, H, 0.15]);
        mb.quad([-h2 + 0.15, y0, 0.15], [h2 - 0.15, y0, 0.15], [h2 - 0.15, H, 0.15], [-h2 + 0.15, H, 0.15]);
      }
    }
    mb.use(s.hex, M.PLAIN);
    if (lod < 2)
      for (let i = s.done ? s.done : 0; i <= s.up; i++) {
        const z = u(i) + (i === s.done && s.done ? 0.28 : 0) - (i === s.n ? 0.2 : 0) + (i === 0 ? 0.2 : 0);
        for (const sg of [-1, 1]) {
          const x = sg * (h2 - 0.42);
          mb.box(x - 0.22, y0, z - 0.14, x + 0.22, H - 0.05, z + 0.14, 'xXzZY');
          mb.beam([x, H - 0.3, z], [0, H + s.rise - 0.32, z], 0.24, 0.5, false);
        }
      }
    if (!lod && s.up > s.done) {
      const a = u(s.done) + 0.3,
        e = u(s.up);
      mb.use(mixHex(s.hex, 0xffffff, 0.3), M.PLAIN);
      for (const sg of [-1, 1]) {
        for (const t of [0.12, 0.4, 0.7, 0.95]) {
          const x = sg * (h2 - 0.42) * (1 - t),
            y = H - 0.3 + (s.rise - 0.02) * t + 0.36;
          mb.box(x - 0.05, y, a, x + 0.05, y + 0.14, e, 'xXyYZz');
        }
        for (const y of [H * 0.35, H * 0.7])
          mb.box(sg * (h2 - 0.13) - 0.05, y, a, sg * (h2 - 0.13) + 0.05, y + 0.12, e, 'xXyYzZ');
        const x = sg * (h2 - 0.42),
          i = s.up - 1;
        mb.beam([x, 0.3, u(i) + 0.4], [x, H - 0.8, u(i + 1) - 0.4], 0.09, 0.09, false);
        mb.beam([x - sg * 0.12, H - 0.8, u(i) + 0.4], [x - sg * 0.12, 0.3, u(i + 1) - 0.4], 0.09, 0.09, false);
      }
    }
    if (lod > 1 && s.up > s.done)
      mb.use(s.hex, M.LATTICE).box(-h2 + 0.3, G2, u(s.done) + 0.1, h2 - 0.3, H, u(s.up) - 0.3, 'xXZ');
    mb.pop();
    if (!s.done && lod > 1) mb.use(0xcfd5d6, M.CONCRETE).box(q.x0, G2, q.z0, q.x1, 0.62, q.z1);
    holdQ(plot, q, 0.6);
    if (lod < 2 && s.up < s.n) {
      const [x, z] = s.X ? [cx(q), q.z1 - (L - u(s.up)) / 2] : [q.x1 - (L - u(s.up)) / 2, cz(q)];
      if (L - u(s.up) > 5 && B > 15) prop(mb, 'truck_crane', x, 0.03, z, s.X ? H90 : 0);
    }
    stock(b, mb, lod, plot, 3, [
      ['con_crawler', 0.6],
      ['truck_flatbed', 1, { yaws: [H90, -H90, Math.PI] }],
      ...HUTS,
      ['con_beams', 2.2],
      ['con_beams', 0.8],
      ['forklift', 0],
      ['con_bags', 0.6],
      ['con_skip', 0.8, { edge: true }],
      ['con_gravel', 0.6],
      ...LIFE,
    ]);
  },
});

A({
  id: 'con_shell',
  zh: '外墙完工收尾中的楼房',
  zones: { core: 0.9, mix: 1, tower: 1.4, RES_MID: 0.8, pub: 1, TECH: 1, old: 0.3, hill: 0.3, home: 0.2 },
  w: [10, 60],
  d: [12, 50],
  floors: [3, 19],
  floorH: 3.2,
  plan(b, rng, s) {
    s.q = body(b, s, rng, { front: 7, share: [0.6, 0.8] });
    s.F = b.floors;
    s.res = !['CBD', 'COMMERCIAL', 'TECH', 'CIVIC'].includes(b.zone) || rng.chance(0.25);
    s.fm = s.res
      ? rng.pick([M.BALCONY_GLASS, M.WIN_DOUBLE, M.WIN_HOTEL])
      : rng.pick([M.WIN_RIBBON, M.CURTAIN_GRID, M.CURTAIN_BLUE, M.WIN_PUNCHED, M.CURTAIN_WARM]);
    s.sm = s.res ? M.WIN_DOUBLE : M.WIN_PUNCHED;
    s.low = rng.chance(0.6) ? Math.min(s.F - 1, rng.i(1, Math.max(1, Math.round(s.F * 0.4)))) : 0;
    s.high = !s.low || rng.chance(0.25) ? 1 : 0;
    s.rail = rng.pick(['bars', 'glass', 'panel']);
    s.pk = rng.pick(['coping', 'rail', 'cornice']);
    s.hs = rng.pick(['f', 'l', 'r']);
    s.fac = s.res ? FAR.BALCONY : FAR.RIBBON;
    s.cr = rng.chance(0.35);
  },
  sil: (b, s) =>
    [boxOf(s.q, 0, s.F * b.floorH + 0.9), s.low ? boxOf(grow(s.q, 0.8), 0, s.low * b.floorH) : null].filter(Boolean),
  draw(b, mb, lod, s) {
    const { q } = s,
      r = R(b, 1),
      fh = b.floorH,
      H = s.F * fh,
      W = q.x1 - q.x0,
      plot = site(b, mb, lod, s, { yd: [{ ...grow(q, 1), hex: 0xcfd3d6, mat: M.PAVING }] }),
      y0 = lod > 1 ? G2 : 0.03;
    holdQ(plot, q, scafRoom(b) + (s.res ? 0.3 : 0));
    const real = !lod && s.res && s.F <= 12;
    mb.facadeBox(
      q.x0,
      q.z0,
      q.x1,
      q.z1,
      y0,
      fh,
      { f: M.STORE_GLASS, b: M.WIN_ABANDONED, l: M.CONCRETE, r: M.CONCRETE },
      3.6,
      fh,
      mixHex(s.wall, 0xb8c2c8, 0.3),
    );
    mb.facadeBox(
      q.x0,
      q.z0,
      q.x1,
      q.z1,
      fh,
      H,
      { f: real ? M.PLASTER : s.fm, b: s.sm, l: M.WIN_SMALL, r: M.WIN_SMALL },
      3.4,
      fh,
      s.wall,
    );
    const zone = s.low * fh,
      hx = clamp(W * 0.22, 2.2, 6),
      skipB = s.hs === 'f';
    if (real)
      balconyStack(
        mb,
        q.x0 + 0.3 + (skipB ? hx + 2 : 0),
        q.x1 - 0.3,
        q.z1,
        fh + 0.1,
        s.F - 1,
        fh,
        { rail: s.rail, hex: mixHex(s.wall, 0xffffff, 0.4), life: 0, depth: 0.72 },
        r,
        lod,
      );
    parapet(mb, q, H, { kind: lod ? 'plain' : s.pk, hex: s.wall, roof: s.roof }, lod);
    roofClutter(
      mb,
      q.x0,
      q.z0,
      q.x1,
      q.z1,
      H,
      r,
      {
        density: 0.55,
        hex: s.wall,
        garden: false,
        home: false,
        avoid:
          s.cr && b.w > 22 && b.d > 22 && s.F > 7
            ? [{ x0: cx(q) - 1.6, x1: cx(q) + 1.6, z0: cz(q) - 1.6, z1: cz(q) + 1.6 }]
            : undefined,
      },
      lod,
    );
    const hs = s.hs !== 'f' && b.w / 2 - Math.abs(s.hs === 'l' ? q.x0 : q.x1) < 2.9 ? 'f' : s.hs;
    if (s.low)
      scaffold(
        b,
        mb,
        q,
        y0,
        zone,
        {
          sides: [...(real ? 'rbl' : 'frbl')].filter((k) => k !== hs).join(''),
          cover: (k, u, v, i) => hashN(b.seed, i, k.charCodeAt(0)) % 100 < 80,
          hex: s.sheet,
          rail: 1.1,
        },
        lod,
      );
    const room = hs === 'f' ? b.d / 2 - FI - q.z1 : b.w / 2 - FI - Math.abs(hs === 'l' ? q.x0 : q.x1);
    if (room > 2.1 && !(real && hs === 'f' && !skipB))
      onSide(mb, q, hs, (L) => hoist(mb, lod, hs === 'f' ? hx : L * 0.4, H, fh, r, y0));
    if (!lod && s.high) {
      onSide(mb, q, 'b', (L) => {
        for (let i = 0; i < 2; i++) {
          const x = L * (i ? 0.72 : 0.25),
            y = Math.max(r.f(0.3, 0.8) * H, zone + 1.5);
          /* above the scaffold */ mb.use(0xf0953c, M.PLAIN).box(x - 1.6, y, 0.12, x + 1.6, y + 0.12, 0.75, 'xXyYzZ');
          mb.use(STEEL, M.PLAIN).box(x - 1.6, y + 0.12, 0.71, x + 1.6, y + 1.05, 0.75, 'xXYzZ');
          mb.use(TRIM, M.PLAIN);
          for (const e of [-1.5, 1.5]) mb.box(x + e - 0.02, y + 1.05, 0.42, x + e + 0.02, H + 0.5, 0.46, 'xXzZ');
        }
      });
    }
    if (s.cr && b.w > 22 && b.d > 22 && s.F > 7)
      crane(b, mb, lod, cx(q), cz(q), H, H, 2, { hammerOk: false, clear: 6 });
    stock(b, mb, lod, plot, 3, [
      ['truck_flatbed', b.w > 20 ? 0.6 : 0, { yaws: [H90, -H90] }],
      ['van_delivery', 0.9],
      ...HUTS,
      ['con_pipes', 1.4],
      ['con_bags', 1.6],
      ['con_blocks', 1.4],
      ['con_mini', 0.6],
      ['con_gravel', 0.5],
      ['con_skip', 1, { edge: true }],
      ...LIFE,
    ]);
  },
});

A({
  id: 'con_repair',
  zh: '外墙大修中的公寓',
  zones: { tower: 1.4, RES_MID: 1, mix: 0.9, core: 0.5, old: 0.6, pub: 0.4 },
  w: [13, 95],
  d: [14, 60],
  floors: [3, 15],
  floorH: 2.9,
  plan(b, rng, s) {
    s.fh = 2;
    s.open = true;
    s.q = body(b, s, rng, { front: 11, wide: 60, share: [0.75, 0.95], back: 1 });
    const { q } = s,
      D = q.z1 - q.z0;
    if (D > 15) q.z0 = q.z1 - 15 * rng.f(0.8, 1);
    s.F = b.floors;
    s.fm = rng.pick([M.BALCONY_RAIL, M.BALCONY_RAIL, M.BALCONY_GLASS]);
    s.cut = rng.f(0.3, 0.8);
    s.mode = rng.pick(['cols', 'cols', 'rows', 'all']);
    s.see = rng.chance(0.5);
    s.gm = M.ASPHALT;
    s.g = 0xb3b8bd;
    s.fac = FAR.BALCONY;
    s.gal = rng.chance(0.5);
    s.sheet = rng.pick([0xe8edf0, 0x9cc0e2, 0xbcd8c4, 0xc3ccd6]);
    s.stripe = rng.pick([0xd98b66, 0x86a9cc, 0x9dbfa2, 0xc8705a, 0xe9d9c3]);
    s.pk = rng.pick(['coping', 'rail']);
  },
  sil: (b, s) => [boxOf(s.q, 0, s.F * b.floorH + 0.9)],
  draw(b, mb, lod, s) {
    const { q } = s,
      r = R(b, 1),
      fh = b.floorH,
      H = s.F * fh,
      plot = site(b, mb, lod, s, {
        yd: [{ x0: -b.w / 2, x1: b.w / 2, z0: -b.d / 2, z1: q.z0, hex: 0xa6c983, mat: M.GRASS }],
      }),
      y0 = lod > 1 ? G2 : 0.03;
    holdQ(plot, q, scafRoom(b));
    mb.facadeBox(
      q.x0,
      q.z0,
      q.x1,
      q.z1,
      y0,
      H,
      { f: s.fm, b: s.gal ? M.GALLERY : M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL },
      3.3,
      fh,
      s.wall,
    );
    if (!lod)
      for (const k of 'lr')
        onSide(mb, q, k, (L) => {
          const g = 0.05;
          mb.use(s.stripe, M.TILE_SMALL).box(L * 0.42, 0.4, 0, L * 0.58, H - 0.3, g, 'xXYyZ');
        });
    parapet(mb, q, H, { kind: lod ? 'plain' : s.pk, hex: s.wall, roof: s.roof }, lod);
    roofClutter(mb, q.x0, q.z0, q.x1, q.z1, H, r, { density: 0.6, hex: s.wall, home: true }, lod);
    const c = (k, u, v, i) =>
      s.mode === 'all'
        ? hashN(b.seed, i) % 100 < 88
        : s.mode === 'cols'
          ? s.flip
            ? u < s.cut
            : u > 1 - s.cut
          : v < s.cut;
    scaffold(b, mb, q, y0, H, { sides: s.gal ? 'lf' : 'fr', cover: c, hex: s.sheet, see: s.see, rail: 1.2 }, lod);
    if (s.F > 4 && s.mode === 'all') bannerOn(b, mb, q, H * 0.55, s, lod);
    stock(b, mb, lod, plot, 3, [
      ['con_pipes', 1.6],
      ['con_office_s', 0.9, { edge: true }],
      ['con_toilet', 0.9, { edge: true }],
      ['con_bags', 1],
      ['truck_kei', 0.8],
      ['van_delivery', 0.7],
      ['con_generator', 0.4],
      ['con_cones', 1.2],
      ['con_skip', 0.5, { edge: true }],
      ['person_worker', 2],
    ]);
  },
});

// ================================================================================================ demolition
const ROOMS = [0xf2e4d0, 0xcfe0ea, 0xf4d9d4, 0xdcebd4, 0xefe3b8, 0xe3d9ec, 0xe9e4da];
A({
  id: 'con_demolition',
  zh: '拆除中的旧楼',
  zones: { core: 0.6, mix: 0.9, home: 0.6, tower: 0.5, old: 1.2, hill: 0.6, pub: 0.6, work: 0.7, land: 0.4 },
  w: [8, 80],
  d: [11, 70],
  floors: [1, 10],
  floorH: 3,
  plan(b, rng, s) {
    s.q = body(b, s, rng, { front: 5, wide: 20, share: [0.6, 0.85] });
    s.F = b.floors;
    const n = s.F,
      a = rng.f(0.72, 1),
      e = rng.f(0.25, 0.6);
    s.xc = Array.from({ length: n }, (_, i) =>
      clamp(lerp(a, e, n > 1 ? i / (n - 1) : 0.5) + rng.f(-0.06, 0.06), 0.2, 1),
    );
    for (let i = 1; i < n; i++) s.xc[i] = Math.min(s.xc[i], s.xc[i - 1] - 0.02);
    s.wm = rng.pick([M.WIN_ABANDONED, M.WIN_ABANDONED, M.WIN_PUNCHED, M.WIN_TONGLAU]);
    s.wall = vary(rng, rng.pick([0xe0d6c4, 0xd6d8d4, 0xe8dcc8, 0xc9d2d4, 0xd8b99c, 0xdcc6b8]), 0.05);
    s.sc = rng.pick(['rbl', 'bl', 'bl', 'b', 'bl']);
    if (s.xc[0] > 0.97) s.xc[0] = 0.97;
    s.sheet = rng.pick([0xc3ccd6, 0xe8edf0, 0x9cc0e2, 0xd5dee6]);
    s.fac = FAR.PUNCHED;
    s.roof = 0xc9cdca;
  },
  sil: (b, s) => {
    const { q } = s,
      n = s.F,
      X = (f) => lerp(q.x0, q.x1, f),
      k = n >> 1;
    return [
      boxOf({ ...q, x1: X(s.xc[0]) }, 0, Math.max(1, k) * b.floorH),
      n > 1 ? boxOf({ ...q, x1: X(s.xc[k]) }, k * b.floorH, n * b.floorH) : null,
    ].filter(Boolean);
  },
  draw(b, mb, lod, s) {
    const { q } = s,
      r = R(b, 1),
      fh = b.floorH,
      n = s.F,
      t = 0.24,
      plot = site(b, mb, lod, s, { lane: 5 }),
      y0 = lod > 1 ? G2 : 0.03,
      X = (i) => lerp(q.x0, q.x1, s.xc[i]),
      D = q.z1 - q.z0,
      H = n * fh;
    if (lod > 1) {
      const L =
        n > 1
          ? [
              [X(0), y0, (n >> 1) * fh || fh],
              [X(n >> 1), (n >> 1) * fh || fh, H],
            ]
          : [[X(0), y0, H]];
      for (const [x, a, c] of L) {
        if (c - a < 1) continue;
        mb.facadeBox(
          q.x0,
          q.z0,
          x,
          q.z1,
          a,
          c,
          { f: s.wm, b: s.wm, l: M.WIN_SMALL, r: M.PARKING_DECK },
          3.2,
          fh,
          s.wall,
        );
        mb.use(s.roof, M.CONCRETE).box(q.x0, a, q.z0, x, c, q.z1, 'Y');
      }
    } else {
      mb.facade(q.x0, q.z0, q.x0, q.z1, y0, H, M.WIN_SMALL, 3.6, fh, s.wall);
      for (let i = 0; i < n; i++) {
        const x = X(i),
          a = i ? i * fh : y0,
          c = (i + 1) * fh,
          nx = i < n - 1 ? X(i + 1) : x,
          zm = lerp(q.z0, q.z1, 0.5 + 0.12 * (((i * 7) % 3) - 1)),
          top = i === n - 1;
        mb.facade(q.x0, q.z1, x, q.z1, a, c, s.wm, 3.2, fh, s.wall);
        mb.facade(x, q.z0, q.x0, q.z0, a, c, s.wm, 3.2, fh, s.wall);
        mb.use(ROOMS[(b.seed + i * 3) % 7], M.PLASTER);
        mb.quad([q.x0 + t, a, q.z0 + t], [x, a, q.z0 + t], [x, c - 0.22, q.z0 + t], [q.x0 + t, c - 0.22, q.z0 + t]);
        mb.quad([x, a, q.z1 - t], [q.x0 + t, a, q.z1 - t], [q.x0 + t, c - 0.22, q.z1 - t], [x, c - 0.22, q.z1 - t]);
        mb.quad(
          [q.x0 + t, a, q.z1 - t],
          [q.x0 + t, a, q.z0 + t],
          [q.x0 + t, c - 0.22, q.z0 + t],
          [q.x0 + t, c - 0.22, q.z1 - t],
        );
        const xp = !lod && D > 7 ? x - r.f(0.3, 1.4) : 0;
        if (!lod && D > 7 && xp - q.x0 - t > 0.4) {
          mb.use(ROOMS[(b.seed + i * 5 + 2) % 7], M.PLASTER).box(
            q.x0 + t,
            a,
            zm - 0.07,
            xp,
            c - 0.22,
            zm + 0.07,
            'XzZ',
          );
          if (xp - q.x0 > 3.4)
            mb.use(0xa88a6c, M.WOOD).box(xp - 2.2, a, zm + 0.07, xp - 1.4, a + 2.05, zm + 0.1, 'xXYZ');
          if (xp - q.x0 > 6) {
            const xq = lerp(q.x0, xp, 0.45);
            mb.use(ROOMS[(b.seed + i) % 7], M.PLASTER).box(
              xq - 0.07,
              a,
              q.z0 + t,
              xq + 0.07,
              c - 0.22,
              zm - 0.07,
              'xX',
            );
          }
        }
        mb.use(0xbfc3c2, M.CONCRETE);
        for (const [za, zb] of [
          [q.z0, q.z0 + t],
          [q.z1 - t, q.z1],
        ]) {
          mb.box(x, a, za, x, c, zb, 'X');
          if (!top) mb.box(nx, c, za, x, c, zb, 'Y');
        }
        const e = top ? x - 0.35 : Math.min(x + 0.02, nx + 1.1 + (i % 3) * 0.3) - 0.05,
          z = top ? 0 : t;
        if (top)
          mb.use(s.roof, M.CONCRETE)
            .box(q.x0, c - 0.22, q.z0 + t, e, c, q.z1 - t, 'XYy')
            .box(q.x0, c, q.z0, e, c + 0.35, q.z0 + 0.2, 'xXzZY')
            .box(q.x0, c, q.z1 - 0.2, e, c + 0.35, q.z1, 'xXzZY')
            .box(e, c, q.z0, x, c, q.z0 + t, 'Y')
            .box(e, c, q.z1 - t, x, c, q.z1, 'Y');
        else mb.box(q.x0 + t, c - 0.22, q.z0 + z, e, c, q.z1 - z, 'XYy');
        if (!lod) {
          mb.use(RUSTY, M.PLAIN);
          const m = Math.min(14, Math.round(D / 0.8));
          for (let j = 0; j < m; j++) {
            const zz = q.z0 + t + 0.2 + ((D - 2 * t - 0.4) * (j + 0.5)) / m,
              l = r.f(0.3, 1.1);
            mb.beam([e, c - 0.11, zz], [e + l, c - 0.11 - r.f(0, 0.5), zz + r.f(-0.2, 0.2)], 0.045, 0.045, false);
          }
        }
      }
      mb.use(0xb9b2a6, M.CONCRETE).box(q.x0 + t, 0.02, q.z0 + t, q.x1 - 0.3, y0 + 0.02, q.z1 - t, 'XY');
    }
    scaffold(b, mb, q, y0, H, { sides: s.sc, cover: () => true, hex: s.sheet, rail: 1.2 }, lod);
    const xr = X(0),
      hold = { ...q, x1: Math.max(xr, q.x0 + 2) };
    plot.hold(q.x0 - scafRoom(b), q.z0 - scafRoom(b), hold.x1 + 0.9, q.z1 + scafRoom(b));
    if (s.sc.includes('r')) plot.hold(q.x1 + 0.1, q.z0 - scafRoom(b), q.x1 + scafRoom(b), q.z1);
    if (s.sc.includes('b')) plot.hold(q.x0, q.z0 - scafRoom(b), q.x1 + 0.1, q.z0 - 0.1);
    const area = [hold.x1 + 0.4, -b.d / 2 + 0.5, b.w / 2 - 0.5, b.d / 2 - 0.5],
      small = b.w < 14;
    if (lod < 2) {
      const k = R(b, 9);
      plot.put(mb, small ? 'con_mini' : 'con_excavator_crush', k, { yaws: [-H90, Math.PI], area, tries: 60 }) ||
        plot.put(mb, 'con_mini', k, { tries: 40 });
      plot.put(mb, 'con_rubble', k, { tries: 40 });
    }
    stock(b, mb, lod, plot, 3, [
      ['con_rubble', 1.6],
      ['truck_dump', b.d > 18 && b.w > 16 ? 0.9 : 0, { yaws: [H90, -H90, Math.PI, 0] }],
      ['con_excavator_fork', b.w > 26 ? 0.8 : 0],
      ['con_gravel', 0.8],
      ['con_skip', 1.3, { edge: true }],
      ...HUTS.slice(1),
      ...LIFE,
    ]);
  },
});

// ================================================================================================ below ground, ground works
/** Excavation behind sheet piles with walers and struts. The rim is a working level s.E above the lot base, reached by a ramp behind the gate. */
A({
  id: 'con_pit',
  zh: '基坑开挖与支护',
  zones: { core: 1.2, mix: 0.9, tower: 1, pub: 0.7, RES_MID: 0.3 },
  w: [17, 95],
  d: [18, 80],
  floors: [1, 19],
  floorH: 3.1,
  plan(b, rng, s) {
    s.E = b.w > 34 && b.d > 30 ? 2.6 : 2.0;
    s.fh = s.E + 1.25;
    const rise = s.E + Math.max(0, s.dep ? -b.front : 0);
    s.car = true;
    s.gw = clamp(b.w * 0.16, 3.6, 6);
    const side = s.flip ? -1 : 1,
      X = b.w / 2,
      c = side * (X - 0.7 - s.gw / 2);
    s.gate = [c - s.gw / 2, c + s.gw / 2];
    s.run = Math.min(b.d * 0.62, rise / 0.16);
    s.open = true;
    const i = side * (X - 0.7 - s.gw - 1.3),
      o = -side * (X - 1.5 - b.w * 0.02);
    s.p = { x0: Math.min(i, o), x1: Math.max(i, o), z0: -b.d / 2 + 1.5 + b.d * 0.02, z1: b.d / 2 - 1.7 - b.d * 0.03 };
    s.cov = rng.f(0.45, 0.8);
    s.steel = rng.pick([0xb07a5c, 0x8fa9a0, 0xc9a24a, 0x9aa7b4]);
    s.pile = rng.pick([0xa07f6e, 0x9c8f84, 0x8a7a74]);
    s.deck = rng.chance(0.65) && b.w > 26;
    s.far = s.g;
  },
  sil: () => [],
  draw(b, mb, lod, s) {
    const { p, E } = s,
      r = R(b, 1),
      X = b.w / 2,
      D = b.d / 2,
      F = s.dep ? b.front : 0,
      e = FI + 0.05,
      [g0, g1] = s.gate,
      side = s.flip ? -1 : 1,
      rim = 0xc9c4ba;
    mb.setSeed(b.seed);
    if (lod > 1) {
      site(b, mb, lod, s);
      mb.use(rim, M.CONCRETE);
      yards(mb, -X + 0.4, -D + 0.4, X - 0.4, D - 0.4, E, [], { hex: rim, mat: M.GRAVEL }, [p]);
      mb.use(s.pile, M.PLAIN);
      sheetIn(mb, p.x0, p.z0, p.x1, p.z1, G2, E);
      mb.use(s.steel, M.PLAIN);
      const m = Math.max(2, Math.round(((p.x1 - p.x0) * s.cov) / 7));
      for (let i = 1; i <= m; i++) {
        const x = lerp(p.x0, p.x1, (i / (m + 0.5)) * s.cov);
        mb.box(x - 0.3, E - 0.7, p.z0, x + 0.3, E - 0.3, p.z1, 'xXY');
      }
      return;
    }
    // lot base with the street part of the ramp left out: this ramp runs in one slope from the street to the rim
    const ramp = { x0: g0, x1: g1, z0: D - s.run, z1: D };
    mb.use(0xc2c8cc, M.CONCRETE);
    {
      const dr = Math.max(b.drop || 0, 0.02 - F);
      mb.box(-X, -dr, -D, X, 0, D, 'xXz');
      mb.box(-X, -dr, D, g0, 0, D, 'Z');
      mb.box(g1, -dr, D, X, 0, D, 'Z');
      if (dr + F > 0.02) mb.box(g0, -dr, D, g1, F, D, 'Z');
    }
    const slab = { x0: lerp(p.x0, p.x1, 0.06), x1: lerp(p.x0, p.x1, r.f(0.3, 0.55)), z0: p.z0 + 1.2, z1: p.z1 - 1.2 };
    yards(mb, -X, -D, X, D, 0, [{ ...slab, hex: 0xd6dbdb, mat: M.CONCRETE }], { hex: s.g, mat: M.SOIL }, [ramp]);
    yards(mb, -X + e, -D + e, X - e, D - e, E, [], { hex: rim, mat: M.GRAVEL }, [p, { ...ramp, z1: D }]);
    mb.use(0xb4b8ba, M.CONCRETE).quad([g0, F, D], [g1, F, D], [g1, E, ramp.z0], [g0, E, ramp.z0]);
    mb.use(rim, M.CONCRETE);
    const zf = D - e,
      yf = lerp(F, E, e / s.run);
    mb.quad(
      [g0, yf, zf],
      [g0, E, ramp.z0],
      [g0, E, zf],
      [g0, E, zf].map((v) => v),
    );
    mb.quad([g1, E, ramp.z0], [g1, yf, zf], [g1, E, zf], [g1, E, zf]);
    for (const [x, u] of [
      [g0, 1],
      [g1, -1],
    ]) {
      if (F < 0) {
        const a = [x, F, D],
          c = [x, 0, D],
          d = [x, 0, lerp(D, ramp.z0, -F / (E - F))];
        u > 0 ? mb.tri(a, d, c) : mb.tri(d, a, c);
      }
    }
    hoarding(b, mb, lod, { ...s, dep: F < 0 ? s.run : 0 });
    const plot = new Plot(b, 0.6);
    plot.hold(-X, -D, X, D);
    // sheet piles, capping, walers, struts
    onPit(mb, p, (L) => {
      mb.use(s.pile, M.PLAIN);
      const n = lod ? 1 : Math.max(2, Math.round(L / 0.55)) * 2;
      if (lod) {
        mb.quad([0, 0, 0], [L, 0, 0], [L, E, 0], [0, E, 0]);
        return;
      }
      for (let i = 0; i < n; i++) {
        const a = (L * i) / n,
          c = (L * (i + 1)) / n,
          k = i % 4,
          za = [0, 0.18, 0.18, 0][k],
          zc = [0.18, 0.18, 0, 0][k];
        mb.quad([a, 0, za], [c, 0, zc], [c, E - 0.02, zc], [a, E - 0.02, za]);
      }
    });
    mb.use(0xd3d8d8, M.CONCRETE);
    strip(mb, corners(grow(p, 0.08)), 0.62, E - 0.12, E + 0.14, { closed: true, bottom: true });
    const A = E - 1.15,
      B = E - 0.72,
      h = 0.36,
      w0 = 0.26;
    mb.use(s.steel, M.PLAIN);
    for (const x of [p.x0 + w0 + 0.2, p.x1 - w0 - 0.2])
      mb.box(x - 0.2, A, p.z0 + 0.2, x + 0.2, A + h, p.z1 - 0.2, 'xXyY');
    for (const z of [p.z0 + w0 + 0.2, p.z1 - w0 - 0.2])
      mb.box(p.x0 + 0.2, B, z - 0.2, p.x1 - 0.2, B + h, z + 0.2, 'yYzZ');
    const W = p.x1 - p.x0,
      L = p.z1 - p.z0,
      a0 = side > 0 ? p.x0 : p.x1,
      m = Math.max(1, Math.round((W * s.cov) / 5.5)),
      sx = Array.from({ length: m }, (_, i) => a0 + side * W * s.cov * ((i + 0.6) / m)),
      xe = sx[m - 1];
    for (const x of sx) mb.box(x - 0.18, B, p.z0 + w0 + 0.4, x + 0.18, B + h, p.z1 - w0 - 0.4, 'xXyY');
    const k = Math.max(1, Math.round(L / 7)),
      sz = Array.from({ length: k }, (_, i) => lerp(p.z0, p.z1, (i + 0.5) / k));
    for (const z of sz) {
      const u = Math.min(a0 + side * (w0 + 0.4), xe + side * 0.5),
        v = Math.max(a0 + side * (w0 + 0.4), xe + side * 0.5);
      mb.box(u, A, z - 0.18, v, A + h, z + 0.18, 'xXyYzZ');
      if (!lod)
        for (const x of sx) {
          mb.box(x + 0.2, 0.0, z + 0.2, x + 0.45, E - 0.1, z + 0.45, 'xXzZY');
        }
    }
    if (!lod) {
      const f = side > 0 ? p.x1 - w0 - 0.4 : p.x0 + w0 + 0.4;
      for (const [z, d] of [
        [p.z0 + w0 + 0.4, 1],
        [p.z1 - w0 - 0.4, -1],
      ])
        mb.beam([f, A + 0.18, z + d * 4], [f - side * 4, A + 0.18, z], 0.3, 0.3, false);
      mb.use(YEL, M.PLAIN);
      strip(mb, corners(grow(p, 0.3)), 0.05, E + 1.1, E + 1.15, { closed: true, bottom: true });
      for (const kk of 'frbl')
        onSide(mb, grow(p, 0.3), kk, (N) => {
          const c = Math.round(N / 2.4);
          for (let i = 0; i < c; i++)
            mb.box((N * i) / c - 0.025, E + 0.14, -0.025, (N * i) / c + 0.025, E + 1.1, 0.025, 'xXzZ');
        });
    }
    const free = {
        x0: side > 0 ? xe + 0.7 : p.x0 + 0.7,
        x1: side > 0 ? p.x1 - 0.7 : xe - 0.7,
        z0: p.z0 + 0.8,
        z1: p.z1 - 0.8,
      },
      pit = new Plot(b, 0);
    if (s.deck && free.x1 - free.x0 > 5) {
      const w = Math.min(7, free.x1 - free.x0),
        x0 = side > 0 ? p.x1 - w : p.x0,
        x1 = x0 + w,
        z1 = p.z1 + 0.25,
        z0 = p.z1 - Math.min(12, L * 0.42);
      mb.use(0xaeb1b4, M.PLAIN).box(
        side > 0 ? x0 : x0 - 0.25,
        E - 0.28,
        z0,
        side > 0 ? x1 + 0.25 : x1,
        E + 0.24,
        z1,
        'xXyYzZ',
      );
      mb.use(s.steel, M.PLAIN);
      for (const x of [x0 + 0.6, x1 - 0.8])
        for (const z of [z0 + 0.6, (z0 + z1) / 2]) mb.box(x - 0.16, 0, z - 0.16, x + 0.16, E - 0.28, z + 0.16, 'xXzZ');
      pit.hold(x0, z0, x1, z1);
      prop(mb, b.w > 34 ? 'con_excavator_load' : 'con_mini', (x0 + x1) / 2, E + 0.24, z1 - 4, Math.PI);
    }
    const area = [free.x0, free.z0, free.x1, free.z1];
    stock(
      b,
      mb,
      lod,
      pit,
      4,
      [
        ['con_excavator', free.x1 - free.x0 > 5 ? 1 : 0],
        ['con_mini', 1.2],
        ['con_soil', 1.4],
        ['con_dumper', 0.7],
        ['person_worker', 1.6],
      ],
      { area },
    );
    if (lod < 2)
      for (let i = 0; i < 3; i++)
        prop(
          mb,
          'person_worker',
          lerp(slab.x0, slab.x1, r.f(0.15, 0.9)),
          0,
          lerp(slab.z0, slab.z1, r.next()),
          r.f(0, 6),
        );
    if (lod < 2) {
      prop(
        mb,
        'con_balloon',
        p.x0 - 0.1 < -X + 2 ? g0 + side * -0.6 : p.x0 - 1,
        E,
        side > 0 ? ramp.z0 - 1.6 : ramp.z0 - 1.6,
        0,
      );
      if (D * 2 - s.run > 7) {
        prop(mb, 'con_office_s', (g0 + g1) / 2, E, -D + 4.0, 0);
      }
    }
  },
});
/** The four walls of a pit seen from inside: x along the wall, +z into the pit. */
function onPit(mb, p, fn) {
  onWall(mb, p.x0, p.z0, p.x1, p.z0, fn);
  onWall(mb, p.x1, p.z0, p.x1, p.z1, (L) => fn(L));
  onWall(mb, p.x1, p.z1, p.x0, p.z1, fn);
  onWall(mb, p.x0, p.z1, p.x0, p.z0, fn);
}

A({
  id: 'con_raft',
  zh: '基础底板与钢筋绑扎',
  zones: { core: 0.8, mix: 0.9, home: 0.7, tower: 1, old: 0.6, hill: 0.6, pub: 0.8, work: 0.8, land: 0.4 },
  w: [8, 80],
  d: [11, 70],
  floors: [1, 19],
  floorH: 3.1,
  plan(b, rng, s) {
    s.q = body(b, s, rng, { front: 8, share: [0.62, 0.82] });
    const { q } = s;
    s.T = rng.f(0.4, 0.65);
    s.cut = rng.f(0.25, 0.75);
    s.nx = Math.max(1, Math.round((q.x1 - q.x0) / rng.f(5, 7)));
    s.nz = Math.max(1, Math.round((q.z1 - q.z0) / rng.f(5, 7)));
    s.wallH = rng.f(1.4, 2.8);
    s.walls = rng.i(0, 3);
    s.far = 0xd6dbdb;
    s.roof = 0xc98f72;
  },
  sil: (b, s) => [boxOf(s.q, 0, 1.2)],
  draw(b, mb, lod, s) {
    const { q, T } = s,
      r = R(b, 1),
      plot = site(b, mb, lod, s),
      big = b.w >= 20 && b.d >= 20,
      xc = lerp(q.x0, q.x1, s.cut),
      y = lod > 1 ? G2 : 0;
    holdQ(plot, q, 0.75);
    mb.use(0xd6dbdb, M.CONCRETE).box(q.x0, y, q.z0, xc, y + T, q.z1, 'xXYzZ');
    mb.use(0xc9b8a4, M.CONCRETE).box(xc, y, q.z0, q.x1, y + 0.12, q.z1, lod > 1 ? 'XYzZ' : 'Y');
    if (lod > 1) {
      mb.use(0xc08a6c, M.PLAIN).box(xc + 0.4, y + 0.12, q.z0 + 0.4, q.x1 - 0.4, y + T, q.z1 - 0.4, 'xXzZY');
    }
    if (lod === 1) mb.use(0xc08a6c, M.MESH).quad([xc, T, q.z1], [q.x1, T, q.z1], [q.x1, T, q.z0], [xc, T, q.z0]);
    if (lod < 2) {
      mb.use(PLY, M.WOOD);
      const w = 0.05;
      for (const [x0, z0, x1, z1] of [
        [xc, q.z1, q.x1 + w, q.z1 + w],
        [xc, q.z0 - w, q.x1 + w, q.z0],
        [q.x1, q.z0, q.x1 + w, q.z1],
      ])
        mb.box(x0, 0, z0, x1, T + 0.12, z1);
    }
    const xs = line(q.x0 + 0.5, q.x1 - 0.5, s.nx),
      zs = line(q.z0 + 0.5, q.z1 - 0.5, s.nz);
    if (!lod) {
      mat(mb, { x0: xc + 0.05, z0: q.z0 + 0.06, x1: q.x1 - 0.05, z1: q.z1 - 0.06 }, 0.2, 0.62);
      mat(mb, { x0: xc + 0.05, z0: q.z0 + 0.06, x1: q.x1 - 0.05, z1: q.z1 - 0.06 }, T - 0.12, 0.5);
      mb.use(TRIM, M.PLAIN);
      for (let z = q.z0 + 0.8; z < q.z1; z += 1.6)
        mb.beam([q.x1 + 0.06, T, z], [q.x1 + 0.65, 0.02, z], 0.06, 0.06, false);
    }
    if (lod < 2)
      for (const x of xs)
        for (const z of zs) {
          const inn = x < xc - 0.5;
          if (!lod && !(x < xc && s.walls && z === zs[0] && x > q.x0 + 0.55))
            bars(
              mb,
              x > xc - 0.5 && x < xc + 0.34 ? xc + 0.34 : x /* not in the edge of the slab */,
              z,
              inn ? T : 0.12,
              inn ? 1.5 : T + 1.4,
              0.5,
              b.w > 24 ? 2 : 3,
            );
          /* not where the wall stands */ if (inn && s.walls === 3 && z > zs[0])
            mb.use(PLY, M.WOOD).box(x - 0.36, T, z - 0.36, x + 0.36, T + 2.2, z + 0.36, 'xXzZY');
        }
    if (s.walls && lod < 2) {
      const xw = Math.min(xc - 0.4, q.x1),
        L = xw - q.x0 - 0.9,
        h = s.wallH;
      if (L > 1.6) {
        mb.use(0xcdd3d4, M.CONCRETE).box(q.x0 + 0.85, T, q.z0 + 0.38, xw, T + h, q.z0 + 0.63, 'xXYzZ');
        if (!lod) {
          mb.use(PLY, M.WOOD).box(
            q.x0 + 0.85 + L * 0.5,
            T + 0.05,
            q.z0 + 0.63,
            xw - 0.05,
            T + h + 0.12,
            q.z0 + 0.7,
            'xXYZ',
          );
          mb.use(RUSTY, M.PLAIN);
          for (let x = q.x0 + 1; x < xw; x += 0.45)
            mb.box(x - 0.025, T + h, q.z0 + 0.45, x + 0.025, T + h + 0.8, q.z0 + 0.5, 'xXzZY');
          mb.use(TRIM, M.PLAIN);
          for (let x = q.x0 + 1.225 + 0.45 * Math.ceil((L * 0.55) / 0.45); x < xw - 0.3; x += 1.35)
            if (!line(q.x0 + 0.5, q.x1 - 0.5, s.nx).some((v) => Math.abs(v - x) < 0.4))
              mb.beam([x, T + h * 0.8, q.z0 + 0.72], [x, T + 0.03, q.z0 + 0.72 + h * 0.5], 0.07, 0.07, false);
        }
      }
    }
    if (lod < 2) {
      const n = clamp(Math.round(((q.x1 - q.x0) * (q.z1 - q.z0)) / 70), 2, 7);
      for (let i = 0; i < n; i++) {
        const x = r.f(q.x0 + 0.6, q.x1 - 0.6);
        prop(mb, 'person_worker', x, x < xc ? T : T - 0.02, r.f(q.z0 + 1.2, q.z1 - 0.6), r.f(0, 6));
      }
    }
    if (big && b.w > 30 && b.d > 26 && b.floors > 6)
      (crane(b, mb, lod, s.gate[0] > 0 ? q.x1 + 2.2 : q.x0 - 2.2, cz(q), y, 14, 2, { clear: 10 }),
        plot.hold(s.gate[0] > 0 ? q.x1 : q.x0 - 3.4, cz(q) - 1.7, s.gate[0] > 0 ? q.x1 + 3.4 : q.x0, cz(q) + 1.7));
    stock(b, mb, lod, plot, 3, [
      ['con_pump', big ? 0.95 : 0, { yaws: [Math.PI] }],
      ['truck_mixer', b.d > 18 && b.w > 16 ? 1.1 : 0, { yaws: [H90, -H90, Math.PI] }],
      ['con_pump', big ? 0 : 0],
      ...HUTS,
      ['con_rebar', 2.4],
      ['con_planks', 1.5],
      ['con_mini', 0.7],
      ['con_soil', 0.7],
      ['con_gravel', 0.7],
      ['con_saw', 0.6],
      ...LIFE,
    ]);
  },
});

/** Bored piles on a grid: heads done on one side, the rig at work on the other. */
A({
  id: 'con_piling',
  zh: '桩基施工',
  zones: { core: 0.8, mix: 0.8, tower: 1, work: 0.9, pub: 0.7, RES_MID: 0.3 },
  w: [18, 95],
  d: [18, 80],
  floors: [1, 19],
  floorH: 3.1,
  plan(b, rng, s) {
    s.done = rng.f(0.2, 0.75);
    s.gp = rng.f(4, 6);
    s.far = s.g;
    s.gm = M.SOIL;
    s.wet = rng.chance(0.5);
  },
  sil: () => [],
  draw(b, mb, lod, s) {
    const r = R(b, 1),
      X = b.w / 2 - 2.6,
      z1 = b.d / 2 - Math.max(5.5, s.dep + 1),
      z0 = -b.d / 2 + 2.4,
      xd = lerp(-X, X, s.done),
      area = { x0: -X - 1, x1: xd - s.gp * 0.4, z0: z0 - 1, z1: z1 + 1 },
      plot = site(b, mb, lod, s, { yd: [{ ...area, hex: mixHex(s.g, 0xd9d4c8, 0.6), mat: M.GRAVEL }], lane: 8 });
    if (lod > 1) {
      mb.use(mixHex(s.g, 0xd9d4c8, 0.6), M.GRAVEL).box(area.x0, G2, area.z0, area.x1, G2 + 0.35, area.z1, 'xXzZY');
      return;
    }
    if (lod < 2) {
      const k = R(b, 8);
      plot.put(mb, 'con_piler', k, { area: [xd, z0 - 1.5, X + 2, z1 + 1.5], tries: 60 }) ||
        plot.put(mb, 'con_piler', k, { tries: 60 });
    }
    const nx = Math.max(2, Math.round((2 * X) / s.gp)),
      nz = Math.max(2, Math.round((z1 - z0) / s.gp));
    for (const x of line(-X, X, nx))
      for (const z of line(z0, z1, nz)) {
        if (x > xd) {
          if (!lod && plot.free(x - 0.2, z - 0.2, x + 0.2, z + 0.2)) {
            mb.use(0xe0523a, M.PLAIN).box(x - 0.03, 0, z - 0.03, x + 0.03, 0.5, z + 0.03, 'xXzZY');
            plot.hold(x - 0.1, z - 0.1, x + 0.1, z + 0.1);
          }
          continue;
        }
        if (!plot.free(x - 0.75, z - 0.75, x + 0.75, z + 0.75)) continue;
        plot.hold(x - 0.75, z - 0.75, x + 0.75, z + 0.75);
        mb.use(0xcdd3d4, M.CONCRETE).cyl(x, 0, z, 0.55, 0.45, lod ? 6 : 12);
        if (!lod) bars(mb, x, z, 0.45, 1.0, 0.6, 3);
      }
    if (s.wet && b.w > 24) {
      const h = 1.1;
      for (let t = 0; t < 12; t++) {
        const w = 5.6,
          d = 2.6,
          x = r.f(plot.x0 + w / 2, plot.x1 - w / 2),
          z = r.f(plot.z0 + d / 2, plot.z1 - d / 2);
        if (!plot.free(x - w / 2, z - d / 2, x + w / 2, z + d / 2)) continue;
        plot.hold(x - w / 2, z - d / 2, x + w / 2, z + d / 2);
        mb.use(0x5f8fb8, M.CORRUGATED).box(x - w / 2, 0, z - d / 2, x + w / 2, h, z + d / 2, 'xXzZ');
        mb.use(0xb8a488, M.PLAIN).box(x - w / 2, h - 0.2, z - d / 2, x + w / 2, h - 0.2, z + d / 2, 'Y');
        sheetIn(mb, x - w / 2, z - d / 2, x + w / 2, z + d / 2, h - 0.2, h);
        break;
      }
    }
    stock(b, mb, lod, plot, 3, [
      ['con_crawler', b.w > 26 ? 0.95 : 0],
      ['con_silo', 0.7, { edge: true }],
      ['con_cage', 2],
      ['truck_mixer', 0.8, { yaws: [H90, -H90, Math.PI] }],
      ...HUTS,
      ['con_excavator_load', 0.7],
      ['con_soil', 1.4],
      ['con_dumper', 0.6],
      ['con_rebar', 0.8],
      ['con_mastlight', 0.5],
      ...LIFE,
    ]);
  },
});

/** Cleared and levelled plot: batter boards with strings, heaps, earth movers. */
A({
  id: 'con_prep',
  zh: '平整场地准备开工',
  zones: { core: 0.4, mix: 0.8, home: 1, tower: 0.8, old: 0.9, hill: 0.9, work: 1, pub: 0.8, land: 1 },
  w: [7, 95],
  d: [10, 80],
  floors: [1, 19],
  floorH: 3.1,
  plan(b, rng, s) {
    s.q = body(b, s, rng, { front: 7, share: [0.5, 0.75] });
    s.tr = rng.chance(0.55);
    s.far = s.g;
    s.cable = rng.f(0.9, 2.1);
  },
  sil: () => [],
  draw(b, mb, lod, s) {
    const { q } = s,
      r = R(b, 1),
      W = q.x1 - q.x0,
      D = q.z1 - q.z0,
      t = 0.55,
      yd = [];
    if (s.tr)
      for (const [x0, z0, x1, z1] of [
        [q.x0 + 1, q.z1 - 1 - t, q.x1 - 1, q.z1 - 1],
        [q.x0 + 1, q.z0 + 1, q.x1 - 1, q.z0 + 1 + t],
        [q.x0 + 1, q.z0 + 1 + t, q.x0 + 1 + t, q.z1 - 1 - t],
        [q.x1 - 1 - t, q.z0 + 1 + t, q.x1 - 1, q.z1 - 1 - t],
      ])
        yd.push({ x0, z0, x1, z1, hex: mixHex(s.g, 0x7d6a58, 0.45), mat: M.SOIL });
    else yd.push({ ...grow(q, -0.8), hex: mixHex(s.g, 0xe6ddc8, 0.5), mat: M.GRAVEL });
    const plot = site(b, mb, lod, s, { yd, lane: 6 });
    if (lod > 1) {
      mb.use(mixHex(s.g, 0xe6ddc8, 0.5), M.GRAVEL).box(q.x0 + 1, G2, q.z0 + 1, q.x1 - 1, G2 + 0.35, q.z1 - 1, 'xXzZY');
      return;
    }
    if (!lod)
      for (const [x, sx] of [
        [q.x0, 1],
        [q.x1, -1],
      ])
        for (const [z, sz] of [
          [q.z0, 1],
          [q.z1, -1],
        ]) {
          mb.use(WOOD, M.WOOD);
          for (const [u, v] of [
            [0, 0],
            [1.2, 0],
            [0, 1.2],
          ])
            mb.box(x + sx * u - 0.03, 0, z + sz * v - 0.03, x + sx * u + 0.03, 0.8, z + sz * v + 0.03, 'xXzZY');
          mb.use(PLY, M.WOOD).box(
            Math.min(x, x + sx * 1.3),
            0.6,
            z + 0.031 * -sz - 0.012,
            Math.max(x, x + sx * 1.3),
            0.72,
            z + 0.031 * -sz + 0.012 + 0.012,
            'xXyYzZ',
          );
          plot.hold(
            Math.min(x, x + sx * 1.3) - 0.1,
            Math.min(z, z + sz * 1.3) - 0.1,
            Math.max(x, x + sx * 1.3) + 0.1,
            Math.max(z, z + sz * 1.3) + 0.1,
          );
        }
    if (!lod) {
      mb.use(0xf08fb0, M.PLAIN);
      for (const z of [q.z0 + 1, q.z1 - 1]) mb.beam([q.x0 + 0.1, 0.76, z], [q.x1 - 0.1, 0.76, z], 0.03, 0.03, false);
      for (const x of [q.x0 + 1, q.x1 - 1]) mb.beam([x, 0.72, q.z0 + 0.1], [x, 0.72, q.z1 - 0.1], 0.03, 0.03, false);
    }
    const big = W > 12 && D > 12;
    if (lod < 2) {
      const k = R(b, 8);
      plot.put(mb, big ? k.pick(['con_excavator', 'con_excavator_load', 'con_dozer']) : 'con_mini', k, { tries: 60 });
    }
    stock(b, mb, lod, plot, 3, [
      ['truck_dump', big ? 0.8 : 0],
      ['con_roller', big ? 0.8 : 0.2],
      ['con_dozer', big && b.w > 40 ? 0.7 : 0],
      ['con_excavator', b.w > 45 ? 0.8 : 0],
      ['con_soil', 1.5],
      ['con_gravel', 1.3],
      ...HUTS.slice(1),
      ['con_dumper', big ? 0.5 : 0],
      ['con_mini', 0.5],
      ['con_pipes', 0.4],
      ['con_rebar', big ? 0.6 : 0],
      ['truck_kei', 0.4],
      ...LIFE,
    ]);
  },
});
archetypes.forEach(fitFar); // far boxes follow the mesh of lod 2
