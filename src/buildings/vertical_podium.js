// Podium-and-tower complexes: a shopping podium of four to six storeys that fills the lot, a garden deck with pool and clubhouse on its roof, one to four slender towers on the deck. Zones VERTICAL, RES_HIGH, CBD.
//
// How it works: plan() and the maker of an archetype decide everything from private streams (P.S(tag)), so all levels of detail and far() agree. draw() puts it together:
//   ground block  0 .. P.y1     shops, mall entrance, lobby, garage, bus hall or market along the street, escalator in a notch of the front
//   terrace       at P.y1       = 6.5 m above the street. An open strip along the whole front, 5 m deep, for the skywalk network; P.links = places where a bridge may dock (railing gate and portal). See skywalk() below
//   upper podium  P.vols        one box, or several that step back (each roof strip is a planted terrace)
//   deck          at P.yp       garden without overlaps: every item claims a rectangle
//   towers        P.T           plan = list of [x, z, kind, slots]; the kind belongs to the edge that starts there: E end wall of an arm, L flank, S wall inside a slot. V plan with slots, V2 without (lod 2, crowns, lobby)
import { fitFar } from './farfit.js';
import { blindLife } from './cbd_blindwalls.js';
import { M, FAR } from '../../core/matids.js';
import { BFLAG, LAYER } from '../../core/constants.js';
import { Rng } from '../../core/rng.js';
import { mixHex } from '../../core/plantkit.js';
import {
  onWall,
  onSide,
  at,
  outline,
  hollow,
  strip,
  sweep,
  vary,
  lotBase,
  yards,
  railing,
  shopFront,
  entrance,
  door,
  rollerDoor,
  loadingDock,
  trashCorner,
  exteriorStair,
  pipeRun,
  ductRiser,
  parapet,
  roofClutter,
  helipad,
  fasciaSign,
  billboardFrame,
  bladeSigns,
  roundedCorner,
  barrelRoof,
  cafeTables,
  planterPot,
  plantBed,
  prop,
  chiller,
  coolingTower,
  antenna,
  lightningRod,
  meterBoxes,
  lampWall,
  neonOutline,
  signSlot,
  banner,
  standSign,
  laundry,
} from '../../core/buildkit.js';
export const family = 'vertical_podium';

const TAU = Math.PI * 2,
  FH = 3.15,
  TD = 5.2,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t,
  range = (n) => Array.from({ length: Math.max(0, n) }, (_, i) => i);
const wide = (q) => q.x1 - q.x0,
  deep = (q) => q.z1 - q.z0,
  grow = (q, e) => ({ x0: q.x0 - e, z0: q.z0 - e, x1: q.x1 + e, z1: q.z1 + e }),
  hits = (a, b, g = 0) => a.x0 < b.x1 + g && a.x1 > b.x0 - g && a.z0 < b.z1 + g && a.z1 > b.z0 - g;
const box = (q) => [
  [q.x0, q.z1],
  [q.x1, q.z1],
  [q.x1, q.z0],
  [q.x0, q.z0],
];

// ================================================================================================ colours
const WARM = 0xffeccb,
  WHITE = 0xf4f2ec,
  STEEL = 0x8b99a8,
  CONC = 0xcbd3da;
const RES = [
  // wall, recess, bays, accent
  [0xf4ede0, 0xe2b594, 0xf8f4ea, 0xc98570],
  [0xf3e2d6, 0xd9a58f, 0xf8f0e6, 0xb97a68],
  [0xeaf0f3, 0xa9c4dc, 0xf6f6f2, 0x6f93bd],
  [0xf4f1ea, 0xb9d2c4, 0xf8f6ee, 0x7fa894],
  [0xf2e4d0, 0xcf9a78, 0xf6eee0, 0xa87258],
  [0xe3e8ec, 0x9db4cc, 0xf4f6f6, 0xe0906c],
  [0xf6e6e0, 0xe0a9a4, 0xf8f4ee, 0x8fa9c8],
  [0xe8efe6, 0xa9c9b0, 0xf6f6ec, 0xd9a86c],
  [0xf1ecdd, 0xc9b48c, 0xf8f4e6, 0x7c98ba],
  [0xe6e3ee, 0xb3acd0, 0xf6f4f4, 0x8a84b8],
];
const LUX = [
  [0xf1efe9, 0xc9bfae, 0xb5d8f2, 0xb79a72],
  [0xe3e8ec, 0xb5c0c8, 0xa9d3ee, 0x86a3c6],
  [0xf4f1ea, 0xd3c4ac, 0xbfe3ec, 0xa98f70],
  [0xd8e2ea, 0x9fb6cc, 0x9cc7ea, 0x7d95b4],
  [0xefe6d8, 0xc4a68a, 0xc9e4f4, 0x9c7a62],
];
const OLD = [
  [0xefd9c8, 0xd9a48c, 0xf3ead8, 0xb5614c],
  [0xd9e6dc, 0x9fc3b0, 0xf0efe0, 0x5f9a86],
  [0xf0e3b8, 0xd8b878, 0xf4efe0, 0xc87f4c],
  [0xd3e0ea, 0x93b3cc, 0xeeeee6, 0x5e8fc2],
  [0xf0d2d2, 0xd99a9e, 0xf4ece4, 0x9a86a8],
];
const GLASS = [0xa9d3ee, 0x9cc7ea, 0xb5d8f2, 0x8fc0e6, 0xbfe3ec, 0xa5dbe0],
  ACC = [0xe5836a, 0xf2b45a, 0x6fb0d8, 0x7fc0a4, 0xd98ba0, 0x8a9fd0, 0xe5522f, 0x5fa8b8],
  SKIN = [0xf1efe8, 0xe3e8ec, 0xe9ddca, 0xd8e2ea, 0xefe3d6, 0xdfe6e2, 0xe6d6c8];

// ================================================================================================ tower plans
/** Edges of a closed path of [x, z, kind]: direction d, outer normal n, cv = convex corner at the start, p / q = edge before / after. */
function edges(V) {
  const E = V.map((a, i) => {
    const b = V[(i + 1) % V.length],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]),
      dx = (b[0] - a[0]) / l,
      dz = (b[1] - a[1]) / l;
    return { i, a, b, l, dx, dz, nx: -dz, nz: dx, k: a[2] };
  });
  E.forEach((e, i) => {
    e.p = E[(i + E.length - 1) % E.length];
    e.p.q = e;
    e.cv = e.p.dx * e.dz - e.p.dz * e.dx < 0;
  });
  return E;
}
/** Path moved inwards by d. */
const inset = (V, d) =>
  edges(V).map((e) => {
    const p = e.p,
      det = p.nx * e.nz - p.nz * e.nx;
    if (Math.abs(det) < 0.05) return [e.a[0] - e.nx * d, e.a[1] - e.nz * d, e.k];
    return [e.a[0] + (d * p.nz - d * e.nz) / det, e.a[1] + (d * e.nx - d * p.nx) / det, e.k];
  });
/** Cuts the wished slots (4th number of a vertex) into the edges: sw wide, sd deep. */
function slots(V, sw, sd) {
  return V.flatMap((v, i) => {
    const w = V[(i + 1) % V.length],
      L = Math.hypot(w[0] - v[0], w[1] - v[1]),
      ux = (w[0] - v[0]) / L,
      uz = (w[1] - v[1]) / L,
      n = Math.min(v[3] || 0, Math.floor((L - 2.6) / (sw + 2.6)));
    if (n < 1) return [[v[0], v[1], v[2]]];
    const m = (L - n * sw) / (n + 1),
      o = [[v[0], v[1], v[2]]],
      P = (u, s, k) => [v[0] + ux * u + uz * s, v[1] + uz * u - ux * s, k];
    for (let j = 0; j < n; j++) {
      const u = m + j * (m + sw);
      o.push(P(u, 0, 'S'), P(u, sd, 'S'), P(u + sw, sd, 'S'), P(u + sw, 0, v[2]));
    }
    return o;
  });
}
const R = (x0, z0, x1, z1) => ({ x0, z0, x1, z1 });
/** Every plan: { V: vertices round the origin, core: box that is surely inside (machine rooms), pads: boxes for roof equipment }. w, d = outer size. */
const PLAN = {
  cross(w, d, o = {}) {
    const W = w / 2,
      D = d / 2,
      a = o.a ?? clamp(w * 0.19, 3.5, 5.6),
      c = o.c ?? clamp(d * 0.19, 3.5, 5.6),
      s = o.s ?? 1;
    return {
      V: [
        [-a, D, 'E', s],
        [a, D, 'L'],
        [a, c, 'L'],
        [W, c, 'E', s],
        [W, -c, 'L'],
        [a, -c, 'L'],
        [a, -D, 'E', s],
        [-a, -D, 'L'],
        [-a, -c, 'L'],
        [-W, -c, 'E', s],
        [-W, c, 'L'],
        [-a, c, 'L'],
      ],
      core: R(-a, -c, a, c),
      pads: [R(-a, c, a, D), R(a, -c, W, c), R(-a, -D, a, -c), R(-W, -c, -a, c)],
    };
  },
  tee(w, d, o = {}) {
    const W = w / 2,
      D = d / 2,
      t = o.t ?? clamp(d * 0.42, 7.2, 10.5),
      s = o.st ?? clamp(w * 0.17, 3.7, 5.2),
      f = D - t;
    return {
      V: [
        [-W, D, 'E', o.s ?? 3],
        [W, D, 'L'],
        [W, f, 'L'],
        [s, f, 'L'],
        [s, -D, 'E', 1],
        [-s, -D, 'L'],
        [-s, f, 'L'],
        [-W, f, 'L'],
      ],
      core: R(-s, f - 2.5, s, D - 0.8),
      pads: [R(-W, f, -s, D), R(s, f, W, D), R(-s, -D, s, f - 2.5)],
    };
  },
  slab(w, d, o = {}) {
    const W = w / 2,
      D = d / 2,
      s = o.s ?? 2;
    return {
      V: [
        [-W, D, 'E', s],
        [W, D, 'L', o.e ?? 1],
        [W, -D, 'E', s],
        [-W, -D, 'L', o.e ?? 1],
      ],
      core: R(-Math.min(W * 0.4, 6), -D * 0.5, Math.min(W * 0.4, 6), D * 0.5),
      pads: [R(-W, -D, -Math.min(W * 0.4, 6), D), R(Math.min(W * 0.4, 6), -D, W, D)],
    };
  },
  aitch(w, d, o = {}) {
    const W = w / 2,
      D = d / 2,
      t = o.t ?? clamp(w * 0.36, 7.2, 9.5),
      g = clamp(d * 0.2, 3.4, 5),
      h = W - t;
    return {
      V: [
        [-W, D, 'E', 1],
        [-h, D, 'L'],
        [-h, g, 'C'],
        [h, g, 'L'],
        [h, D, 'E', 1],
        [W, D, 'L', 1],
        [W, -D, 'E', 1],
        [h, -D, 'L'],
        [h, -g, 'C'],
        [-h, -g, 'L'],
        [-h, -D, 'E', 1],
        [-W, -D, 'L', 1],
      ],
      core: R(-h - 1, -g, h + 1, g),
      pads: [R(-W, g, -h, D), R(h, g, W, D), R(-W, -D, -h, -g), R(h, -D, W, -g)],
    };
  },
  pin(w, d, o = {}) {
    const W = w / 2,
      D = d / 2,
      h = Math.min(w, d) * 0.29,
      a = clamp(h * 1.25, 6.4, 9),
      s = 1;
    return {
      V: [
        [-h, D, 'E', s],
        [-h + a, D, 'L'],
        [-h + a, h, 'L'],
        [W, h, 'E', s],
        [W, h - a, 'L'],
        [h, h - a, 'L'],
        [h, -D, 'E', s],
        [h - a, -D, 'L'],
        [h - a, -h, 'L'],
        [-W, -h, 'E', s],
        [-W, -h + a, 'L'],
        [-h, -h + a, 'L'],
      ],
      core: R(-h * 0.8, -h * 0.8, h * 0.8, h * 0.8),
      pads: [R(-h, h, -h + a, D), R(h, h - a, W, h), R(h - a, -D, h, -h), R(-W, -h, -h, -h + a)],
    };
  },
  /** three wings at 120 degrees, two of them towards the front (or one, flip) */
  wye(w, d, o = {}) {
    const r = Math.min(w / 2.02, d / 1.75),
      t = clamp(r * 0.27, 3.6, 5),
      f = o.flip ? 1 : -1,
      V = [];
    for (const k of range(3)) {
      const a = f * (-Math.PI / 2) + Math.PI - (k * TAU) / 3,
        u = [Math.cos(a), Math.sin(a)],
        n = [Math.sin(a), -Math.cos(a)],
        b = a - Math.PI / 3,
        j = t / Math.sin(Math.PI / 3);
      V.push(
        [u[0] * r - n[0] * t, u[1] * r - n[1] * t, 'E', 1],
        [u[0] * r + n[0] * t, u[1] * r + n[1] * t, 'L'],
        [Math.cos(b) * j, Math.sin(b) * j, 'L'],
      );
    }
    const oz = -f * r * 0.135;
    for (const v of V) v[1] += oz;
    return { V, core: R(-t * 0.8, oz - t * 0.8, t * 0.8, oz + t * 0.8), pads: [] };
  },
  /** square with cut or stepped corners */
  notch(w, d, o = {}) {
    const W = w / 2,
      D = d / 2,
      c = o.c ?? 2.4,
      s = o.s ?? 1;
    return {
      V: o.cut
        ? [
            [-W + c, D, 'E', s],
            [W - c, D, 'K'],
            [W, D - c, 'E', s],
            [W, -D + c, 'K'],
            [W - c, -D, 'E', s],
            [-W + c, -D, 'K'],
            [-W, -D + c, 'E', s],
            [-W, D - c, 'K'],
          ]
        : [
            [-W + c, D, 'E', s],
            [W - c, D, 'K'],
            [W - c, D - c, 'K'],
            [W, D - c, 'E', s],
            [W, -D + c, 'K'],
            [W - c, -D + c, 'K'],
            [W - c, -D, 'E', s],
            [-W + c, -D, 'K'],
            [-W + c, -D + c, 'K'],
            [-W, -D + c, 'E', s],
            [-W, D - c, 'K'],
            [-W + c, D - c, 'K'],
          ],
      core: R(-W * 0.55, -D * 0.55, W * 0.55, D * 0.55),
      pads: [R(-W + c, D * 0.55, W - c, D), R(-W + c, -D, W - c, -D * 0.55)],
    };
  },
  oval(w, d, o = {}) {
    const n = o.n ?? 28,
      p = o.pow ?? 0.8,
      g = (v) => Math.sign(v) * Math.abs(v) ** p;
    return {
      V: range(n).map((i) => {
        const a = Math.PI * 0.75 - (i / n) * TAU;
        return [(g(Math.cos(a)) * w) / 2, (g(Math.sin(a)) * d) / 2, 'O'];
      }),
      core: R(-w * 0.24, -d * 0.24, w * 0.24, d * 0.24),
      pads: [],
    };
  },
};
const shift = (p, x, z) => {
  const f = (q) => R(q.x0 + x, q.z0 + z, q.x1 + x, q.z1 + z);
  return { V: p.V.map((v) => [v[0] + x, v[1] + z, v[2], v[3]]), core: f(p.core), pads: p.pads.map(f) };
};

// ================================================================================================ towers
/**
 * Adds a tower to P: plan key (or a finished plan), centre, size, y0 = deck. o: n storeys, fh, col [wall, recess, bays, accent], mats { E, L, S, bay }, fE / fL features of end walls and flanks ('bay' | 'bal' | 'mix' | 'fin' | 'none'), rail, refuge (every so many storeys),
 * pil corner pilasters, ac, life, crown { k, h }, foot height of the lobby storey, sw / sd slots, next: [plan, n] = upper part that steps back.
 */
function tower(P, key, x, z, w, d, o) {
  const p = shift(typeof key === 'string' ? PLAN[key](w, d, o.plan) : key, x, z),
    fh = o.fh ?? FH,
    foot = o.foot ?? 5.2,
    y0 = P.yp + foot,
    n = Math.max(6, o.n ?? Math.round((P.H - (o.less || 0) * fh - y0) / fh)),
    xs = p.V.map((v) => v[0]),
    zs = p.V.map((v) => v[1]);
  const T = {
    fE: 'bay',
    fL: 'mix',
    rail: 'glass',
    bd: 1.25,
    bw: 2.4,
    sw: 1.5,
    sd: 2.2,
    pil: true,
    ac: 0.3,
    life: 0.2,
    ...o,
    x,
    z,
    fh,
    foot,
    y0,
    n,
    yd: P.yp,
    core: grow(p.core, -0.7),
    pads: p.pads,
    V2: p.V,
    V: slots(p.V, o.sw ?? 1.5, o.sd ?? 2.2),
    V3: p.V[0][2] === 'O' ? p.V.filter((v, i) => i % 2 === 0) : p.V,
    m: {
      E: M.WIN_HOTEL,
      L: M.WIN_HOTEL,
      S: M.WIN_SMALL,
      C: M.WIN_SMALL,
      K: M.WIN_SMALL,
      O: M.CURTAIN_GRID,
      bay: M.WIN_HOTEL,
      ...o.mats,
    },
    bb: R(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)),
    seed: P.S('tower' + P.T.length).uint(),
  };
  if (o.next)
    T.up = {
      ...T,
      ...o.next,
      V2: shift(o.next.plan, x, z).V,
      V: slots(shift(o.next.plan, x, z).V, T.sw, T.sd),
      core: grow(shift(o.next.plan, x, z).core, -0.7),
      pads: shift(o.next.plan, x, z).pads,
      y0: y0 + n * fh,
      up: null,
    };
  T.cut ??= 22;
  const L = T.up || T;
  T.top = L.y0 + L.n * L.fh;
  P.T.push(T);
  return T;
}
const hexOf = (T, k) =>
  k === 'S' || k === 'C' ? T.col[1] : k === 'K' ? T.col[3] : k === 'L' ? (T.wallL ?? T.col[0]) : T.col[0];
/** One wall of the tower with whole windows. */
const face = (mb, T, e, y0, y1, nf, id = T.m[e.k]) =>
  mb.facade(
    e.a[0],
    e.a[1],
    e.b[0],
    e.b[1],
    y0,
    y1,
    id,
    e.k === 'S' ? 1.6 : (T.bay ?? 3),
    (y1 - y0) / nf,
    hexOf(T, e.k),
  );
const xz = (V) => V.map((v) => [v[0], v[1]]);

function drawTower(mb, T, lod) {
  if (lod > 1) {
    T.V2 = T.V3;
    if (!T.glassy)
      T = {
        ...T,
        col: [mixHex(T.col[0], T.pil ? mixHex(T.col[1], T.col[3], 0.5) : T.col[1], 0.22), ...T.col.slice(1)],
        wallL: undefined,
      };
    for (const e of edges(T.V2)) face(mb, T, e, T.yd, T.y0 + T.n * T.fh, T.n + 1);
    if (T.up) {
      mb.use(T.roof, M.ROOF_FLAT).poly(xz(T.V2), T.up.y0);
      for (const e of edges(T.up.V2)) face(mb, T.up, e, T.up.y0, T.up.y0 + T.up.n * T.fh, T.up.n);
    }
    return crown(mb, T.up || T, lod);
  }
  const r = new Rng(T.seed),
    E = edges(T.V);
  lobby(mb, T, E, lod);
  shaft(mb, T, E, lod, r);
  if (T.up) {
    parapet(mb, xz(T.V), T.up.y0, { kind: 'coping', h: 1.1, hex: T.col[0], roof: T.roof }, lod);
    shaft(mb, T.up, edges(T.up.V), lod, r);
  }
  crown(mb, T.up || T, lod);
}
/** Open storey at the foot of a tower or half way up (fire refuge, sky garden): glass core set back, columns under the corners, soffit. */
function openStorey(mb, T, y0, y1, lod, o = {}) {
  const V = T.V2,
    inn = inset(V, o.back ?? 2.6);
  if (lod) {
    for (const e of edges(T.V)) face(mb, T, e, y0, y1, 1, o.garden ? M.PARKING_DECK : M.CURTAIN_WARM);
    return;
  }
  for (const e of edges(inn))
    mb.facade(
      e.a[0],
      e.a[1],
      e.b[0],
      e.b[1],
      y0,
      y1,
      o.garden ? M.WIN_RIBBON : M.STORE_GLASS,
      3.2,
      y1 - y0,
      o.garden ? T.col[1] : T.col[2],
    );
  mb.use(mixHex(T.col[0], 0xffffff, 0.3), M.METAL_PANEL).poly(xz(T.V), y1, false);
  if (o.garden) mb.use(0xd3d8d8, M.PAVING).poly(xz(T.V), y0);
  mb.use(T.col[o.garden ? 0 : 3], o.garden ? M.PLASTER : M.STONE);
  const c = o.garden ? 0.6 : 0.85,
    C = edges(inset(V, 0.35 + c / 2));
  for (const e of C)
    if (e.k !== 'O' || e.i % 3 === 0)
      at(mb, e.a[0], 0, e.a[1], Math.atan2(-e.dz, e.dx), () => mb.box(-c / 2, y0, -c / 2, c / 2, y1, c / 2, 'xXzZ'));
  for (const e of C)
    if (e.l > 11 && e.k !== 'O')
      onWall(mb, ...e.a.slice(0, 2), ...e.b.slice(0, 2), (L) => {
        const n = Math.round(L / 6.5);
        for (let i = 1; i < n; i++) mb.box((L * i) / n - c / 2, y0, -c / 2, (L * i) / n + c / 2, y1, c / 2, 'xXzZ');
      });
  if (o.garden) {
    mb.use(T.col[2], M.PLASTER);
    strip(
      mb,
      inset(V, 0.16).map((v) => [v[0], v[1]]),
      0.2,
      y0,
      y0 + 1.05,
      { closed: true },
    );
  }
}
function lobby(mb, T, E, lod) {
  openStorey(mb, T, T.yd, T.y0, lod);
}
/** Wall features. x along the wall, z = 0 the wall. */
function balcony(mb, T, x0, x1, y, d, k, r) {
  const g = T.rail === 'glass',
    near = k < 9 || k > T.n - 3;
  if (g) {
    mb.use(T.slab ?? WHITE, M.PLASTER).box(x0, y - 0.2, 0, x1, y, d, 'xXyYZ');
    mb.use(T.glass, M.GLASS).box(x0 + 0.05, y, 0, x1 - 0.05, y + 1.05, d - 0.05, near ? 'xXZ' : 'Z');
    if (near) {
      mb.box(x0 + 0.05, y, d - 0.05, x1 - 0.05, y + 1.05, d - 0.05, 'z');
      mb.use(T.slab ?? WHITE, M.PLAIN).box(x0, y + 1.05, d - 0.1, x1, y + 1.11, d, 'yYZ');
    }
  } else {
    mb.use(T.railHex ?? T.col[2], M.PLASTER).box(x0, y - 0.2, 0, x1, y + 1, d, 'xXyZ');
    if (near) {
      mb.box(x0, y + 1, d - 0.13, x1, y + 1, d, 'Y');
      mb.box(x0 + 0.13, y, d - 0.13, x1 - 0.13, y + 1, d - 0.13, 'z');
    }
    mb.use(0xcfd3d6, M.CONCRETE).box(x0, y, 0, x1, y, d - 0.13, 'Y');
  }
  if (r.next() < T.life) {
    const u = r.next(),
      c = r.pick([0xf4f4f0, 0x9cc7ea, 0xf2a9c0, 0xf7e07a, 0xe5836a, 0x8fc6a8]);
    if (u < 0.6) mb.use(c, M.PLAIN).box(x0 + 0.3, y + 1.2, d - 0.4, x0 + 0.3 + (x1 - x0) * 0.5, y + 2, d - 0.4, 'Z');
    else mb.use(0x6fb45c, M.LEAVES).cyl(lerp(x0, x1, u * 0.9), y, d - 0.5, 0.3, 1.6, 5, { r1: 0.04, cap: false });
  }
}
function shaft(mb, T, E, lod, r) {
  const segs = [];
  let k0 = 0;
  const ref = (lod ? [] : T.ref || []).filter((v) => v < T.n - 4),
    br = !lod && T.cut && T.cut < T.n - 2 && !ref.includes(T.cut) ? [T.cut] : [];
  for (const k of [...ref, ...br, T.n].sort((a, c) => a - c)) {
    segs.push([T.y0 + k0 * T.fh, T.y0 + k * T.fh, k - k0, k0]);
    if (br.includes(k)) {
      k0 = k;
      continue;
    }
    if (k < T.n) openStorey(mb, T, T.y0 + k * T.fh, T.y0 + (k + 1) * T.fh, lod, { garden: true, back: 2.3 });
    k0 = k + 1;
  }
  for (const [ya, yb, nf, k1] of segs)
    for (const e of E) {
      face(mb, T, e, ya, yb, nf);
      if (T.rings && !lod && !e.i) {
        mb.use(WHITE, M.PLASTER);
        const V = xz(T.V);
        for (let j = 1; j <= nf; j++)
          sweep(
            mb,
            V,
            [
              [0, 0.12],
              [T.rings, 0],
              [0, -0.32],
            ],
            { closed: true, y: ya + j * T.fh - 0.15 },
          );
      }
      if (e.k === 'S' || e.k === 'K' || e.k === 'O' || e.l < 2) continue;
      const m0 = e.cv ? 0.45 : 1.9,
        m1 = e.q.cv ? 0.45 : 1.9,
        a = e.l - m0 - m1,
        f =
          e.k === 'E'
            ? T.fE
            : e.k === 'C'
              ? 'none'
              : e.p.k === 'E' || (T.fL !== 'mix' && T.fL !== 'bal')
                ? T.fL
                : 'bay',
        F = [],
        outer = e.p.k === 'E'; // outer: the free end of a flank lies at x = 0
      if (a > 1.5) {
        const add = (k, x0, w) => F.push([k, m0 + x0, m0 + x0 + w]),
          bw = Math.min(T.bw, a),
          row = (k, w, g) => {
            const n = Math.max(1, Math.floor((a + g) / (w + g))),
              p = n > 1 ? (a - w) / (n - 1) : 0;
            for (let i = 0; i < n; i++) add(k, n > 1 ? i * p : (a - w) / 2, w);
          };
        if (f === 'bay') row('bay', bw, 1.1);
        else if (f === 'bal') row('bal', Math.min(a, 4.2), 1.2);
        else if (f === 'fin') row('fin', 0.3, T.bay ?? 3);
        else if (f === 'mix') {
          if (a >= bw * 2 + 4.6) {
            add('bay', 0, bw);
            add('bal', bw + 0.8, a - 2 * bw - 1.6);
            add('bay', a - bw, bw);
          } else if (a >= bw + 3.4) {
            const w = Math.min(a - bw - 0.7, 3.8);
            add('bal', outer ? 0 : a - w, w);
            add('bay', outer ? w + 0.7 : a - w - 0.7 - bw, bw);
          } else add(a < 2.6 ? 'bay' : 'bal', (a - Math.min(a, 3.8)) / 2, Math.min(a, 3.8));
        }
      }
      onWall(mb, e.a[0], e.a[1], e.b[0], e.b[1], (L) => {
        for (const [k, x0, x1] of F) {
          if (k === 'bay') {
            mb.facade(x0, 0.6, x1, 0.6, ya, yb, T.m.bay, x1 - x0, T.fh, T.col[2]);
            mb.use(T.col[2], M.PLASTER).box(x0, ya, 0, x1, yb, 0.6, lod ? 'xX' : 'xXyY');
            if (!lod && T.hood && e.k === 'E')
              for (let j = 3; j < nf; j += 3)
                mb.use(T.col[3], M.PLASTER).box(
                  x0 - 0.08,
                  ya + j * T.fh - 0.12,
                  0,
                  x1 + 0.08,
                  ya + j * T.fh + 0.12,
                  0.72,
                  'xXyYZ',
                );
          } else if (k === 'fin') mb.use(T.finHex ?? T.col[3], M.PLASTER).box(x0, ya, 0, x1, yb, T.fd ?? 0.45, 'xXyYZ');
          else if (lod || k1 >= (T.cut ?? 99)) {
            mb.setSeed(T.seed & 255);
            mb.facade(
              x0,
              T.bd,
              x1,
              T.bd,
              ya,
              yb,
              T.rail === 'glass' ? M.BALCONY_GLASS : M.BALCONY_RAIL,
              x1 - x0,
              T.fh,
              T.rail === 'glass' ? WHITE : (T.railHex ?? T.col[2]),
            );
            mb.use(T.col[0], M.PLASTER).box(x0, ya, 0, x1, yb, T.bd, lod ? 'xX' : 'xXyY');
          } else
            for (let j = 0; j < nf; j++)
              if (k1 + j < (T.cut ?? 99)) balcony(mb, T, x0, x1, ya + j * T.fh + 0.02, T.bd, k1 + j, r);
        }
        if (T.pil && !lod && f !== 'none') {
          mb.use(T.col[3], M.PLASTER);
          for (const [c, x] of [
            [e.cv, 0.07],
            [e.q.cv, L - 0.35],
          ])
            if (c) mb.box(x, ya, 0, x + 0.28, yb, 0.4, 'xXyYZ');
        }
        if (!lod)
          for (const [c, x, s] of [
            [!e.cv, 0, 1],
            [!e.q.cv, L, -1],
          ])
            if (c && L > 3.4 && T.ac) {
              mb.use(mixHex(T.col[1], 0xffffff, 0.3), M.PLAIN).box(x + s * 0.32, ya, 0, x + s * 0.46, yb, 0.14, 'xXZ');
              for (let j = 0; j < nf; j++)
                if (r.next() < T.ac)
                  mb.use(0xe9ecee, M.PLAIN).box(
                    x + s * 0.8,
                    ya + j * T.fh + 0.3,
                    0,
                    x + s * 1.6,
                    ya + j * T.fh + 0.9,
                    0.36,
                    'xXyZ',
                  );
            }
      });
    }
}
/** Top of a tower. T.crown = { k, h }: louver screen | frame | step | pyr | blade | hat | arch | heli | glass | spire. The kinds only use T.core, T.pads and the plan. */
function crown(mb, T, lod) {
  const y = T.y0 + T.n * T.fh,
    { k, h } = T.crown,
    q = T.core,
    P = xz(T.V2),
    PV = lod ? P : xz(T.V),
    c = T.col,
    W = wide(q),
    D = deep(q),
    cx = (q.x0 + q.x1) / 2,
    cz = (q.z0 + q.z1) / 2,
    r = new Rng(T.seed ^ 77),
    body = T.body ?? mixHex(c[0], c[3], 0.2);
  const room = (g, y0, y1, id = M.LOUVER, hex = body, cap = true) => {
    mb.facadeBox(g.x0, g.z0, g.x1, g.z1, y0, y1, id, 3, Math.min(y1 - y0, 4), hex);
    if (cap) mb.use(T.roof, M.ROOF_FLAT).box(g.x0, y1, g.z0, g.x1, y1, g.z1, 'Y');
  };
  const lit = (g, Y) => {
    if (lod < 2) {
      mb.use(WARM, M.EMISSIVE, 70);
      sweep(
        mb,
        box(g),
        [
          [0.05, 0],
          [0.2, 0],
          [0.2, -0.4],
          [0.05, -0.4],
        ],
        { closed: true, y: Y },
      );
    }
  };
  const tall = k === 'louver' || k === 'glass';
  if (lod > 1) mb.use(T.roof, M.ROOF_FLAT).poly(P, y);
  if (tall) {
    if (lod > 1)
      mb.use(k === 'glass' ? T.glass : body, k === 'glass' ? M.GLASS : M.METAL_PANEL).prism(P, y, y + h * 0.6, {
        top: false,
      });
    else if (k === 'louver') {
      mb.use(T.roof, M.ROOF_FLAT).poly(PV, y);
      for (const e of edges(PV)) mb.facade(e.a[0], e.a[1], e.b[0], e.b[1], y, y + h * 0.6, M.LOUVER, 3, 3, body);
      mb.use(body, M.METAL_PANEL);
      sweep(
        mb,
        PV,
        [
          [-0.3, 0],
          [-0.3, h * 0.6],
          [0, h * 0.6],
        ],
        { closed: true, caps: false, y },
      );
    } else {
      parapet(mb, PV, y, { kind: 'curb', hex: c[0], roof: T.roof }, lod);
      mb.use(T.glass, M.GLASS);
      const G = xz(inset(lod ? T.V2 : T.V, 0.11));
      sweep(
        mb,
        G,
        [
          [0, 0.28],
          [0, h * 0.6],
        ],
        { closed: true, caps: false, y },
      );
      sweep(
        mb,
        G,
        [
          [0, h * 0.6],
          [0, 0.28],
        ],
        { closed: true, caps: false, y },
      );
    }
  } else if (lod < 2) parapet(mb, PV, y, { kind: T.edge ?? 'coping', h: 1.25, hex: c[0], roof: T.roof }, lod);
  if (tall || k === 'frame' || k === 'blade') room(q, y, y + h * (k === 'frame' ? 0.6 : 0.8));
  if (k === 'step') {
    const g = grow(q, -Math.min(W, D) * 0.17);
    room(q, y, y + h * 0.55, M.WIN_RIBBON, c[0]);
    room(g, y + h * 0.55, y + h);
    lit(q, y + h * 0.55 - 0.1);
    lit(g, y + h - 0.1);
    if (!lod) antenna(mb, cx, cz, y + h, { kind: 'whip', h: 6 });
  }
  if (k === 'hat') {
    room(q, y, y + h - 0.8, M.CURTAIN_WARM, c[2], false);
    const g = grow(q, 1.5);
    mb.use(WHITE, M.METAL_PANEL).box(g.x0, y + h - 0.8, g.z0, g.x1, y + h, g.z1, 'xXyYzZ');
    if (!lod) lightningRod(mb, cx, cz, y + h, 5);
  }
  if (k === 'pyr') {
    room(q, y, y + h * 0.42, M.WIN_ARCH, c[0], false);
    mb.use(T.cap ?? 0x7fa894, M.ROOF_METAL).hip(q.x0, q.z0, q.x1, q.z1, y + h * 0.42, h * 0.58, {
      over: lod > 1 ? 0 : 0.7,
    });
    if (!lod) mb.use(0xe2c27a, M.PLAIN).cyl(cx, y + h - 0.1, cz, 0.16, 3.4, 5, { r1: 0.03, cap: false });
  }
  if (k === 'arch') {
    room(q, y, y + h * 0.5, M.CURTAIN_WARM, c[0], false);
    const ax = W > D ? 'x' : 'z';
    if (lod > 1)
      mb.use(T.cap ?? c[3], M.ROOF_METAL).gable(q.x0, q.z0, q.x1, q.z1, y + h * 0.5, h * 0.5, {
        axis: ax,
        over: 0,
        gableHex: c[0],
      });
    else
      barrelRoof(
        mb,
        q.x0,
        q.z0,
        q.x1,
        q.z1,
        y + h * 0.5,
        { rise: h * 0.5, axis: ax, hex: T.cap ?? c[3], wall: c[0], over: 0.6, seg: lod ? 5 : 12, ribs: lod ? 0 : 3 },
        lod,
      );
  }
  if (k === 'heli') {
    room(q, y, y + h - 1.1);
    if (lod < 2) helipad(mb, cx, cz, y + h - 1.1, { s: Math.min(W, D) + 1.4, h: 1.1, hex: 0x8fb59a }, lod);
  }
  if (k === 'spire') {
    const a = Math.min(W, D) / 2,
      g = R(cx - a * 0.55, cz - a * 0.55, cx + a * 0.55, cz + a * 0.55);
    room(q, y, y + h * 0.3, M.CURTAIN_WARM, c[2]);
    room(g, y + h * 0.3, y + h * 0.55);
    lit(q, y + h * 0.3 - 0.1);
    mb.use(WHITE, M.PLASTER).cyl(cx, y + h * 0.55, cz, a * 0.34, h * 0.75, lod ? 4 : 8, { r1: 0.12, cap: false });
    if (!lod) {
      mb.use(0xf0503a, M.EMISSIVE, 150).cbox(cx, y + h * 1.3, cz, 0.35, 0.5, 0.35);
    }
  }
  if (k === 'frame' && lod < 2) {
    const G = xz(inset(T.V2, 0.55)),
      E = edges(inset(T.V2, 0.55));
    mb.use(c[2], M.PLASTER);
    strip(mb, G, 0.65, y + h * 0.8 - 0.7, y + h * 0.8, { closed: true, bottom: true });
    mb.use(c[3], M.PLASTER);
    for (const e of E)
      at(mb, e.a[0], 0, e.a[1], Math.atan2(-e.dz, e.dx), () =>
        mb.box(-0.28, y + 1, -0.28, 0.28, y + h * 0.8 - 0.7, 0.28, 'xXzZ'),
      );
  }
  if (k === 'blade') {
    mb.use(c[3], M.PLASTER);
    for (const e of edges(T.V2))
      if (e.k === 'E' || (e.k === 'O' && e.i % 4 === 0))
        onWall(mb, e.a[0], e.a[1], e.b[0], e.b[1], (L) => {
          const w = Math.min(1.6, L * 0.25);
          if (lod > 1 && e.i % 2) return;
          mb.box(L / 2 - w / 2, y + (lod > 1 ? 0 : 1.05), -0.9, L / 2 + w / 2, y + h, -0.3, 'xXzZY');
        });
  }
  if (lod) return;
  if (!tall) {
    const slot = edges(T.V)
      .filter((e) => e.k === 'S' && e.p.k === 'S' && e.q.k === 'S')
      .map((e) =>
        R(
          Math.min(e.a[0], e.b[0], e.p.a[0], e.q.b[0]),
          Math.min(e.a[1], e.b[1], e.p.a[1], e.q.b[1]),
          Math.max(e.a[0], e.b[0], e.p.a[0], e.q.b[0]),
          Math.max(e.a[1], e.b[1], e.p.a[1], e.q.b[1]),
        ),
      );
    for (const g of T.pads) {
      const u = r.next();
      if (k === 'frame' && u < 0.4) continue;
      for (const t of [0, 0.15, 0.3]) {
        const x = lerp((g.x0 + g.x1) / 2, cx, t),
          z = lerp((g.z0 + g.z1) / 2, cz, t),
          m = R(x - 1.9, z - 1.9, x + 1.9, z + 1.9);
        if (
          m.x0 < g.x0 + 0.7 ||
          m.x1 > g.x1 - 0.7 ||
          m.z0 < g.z0 + 0.7 ||
          (m.z1 > g.z1 - 0.7 && t === 0) ||
          hits(m, grow(q, 1.6)) ||
          slot.some((v) => hits(m, v, 0.5))
        )
          continue;
        if (u < 0.35) chiller(mb, x, z, y, { w: 3, d: 1.8, h: 1.9 }, lod);
        else if (u < 0.55) coolingTower(mb, x, z, y, { r: 1.2, h: 2.2 }, lod);
        else if (u < 0.85) mb.use(0xe3e6e6, M.CONCRETE).cbox(x, y, z, 3, 2.7, 3);
        break;
      }
    }
  }
  if (y > 60) {
    mb.use(0xf0503a, M.EMISSIVE, 150);
    const E = edges(inset(T.V2, 0.12)).filter((e) => e.cv),
      s = Math.max(1, E.length >> 2),
      t = tall ? h * 0.6 + (k === 'glass' ? 0.01 : 0) : 1.25;
    if (T.edge !== 'rail') for (let i = 0; i < E.length; i += s) mb.cbox(E[i].a[0], y + t, E[i].a[1], 0.22, 0.4, 0.22);
  }
}

// ================================================================================================ plan of the lot
/**
 * o: pal (tower colours), nf [min, max] storeys of the upper podium, skin (list), kind of ground floor 'mall' | 'bus' | 'market' | 'office', step (metres each upper storey steps back), round corner radius, atrium true, esc false = no escalator, deck (list of garden items in order), roofs, hues.
 */
function plan(b, rng, o = {}) {
  const S = (t) => rng.fork(t),
    r = S('plan'),
    u = range(30).map(() => r.next()),
    X = b.w / 2,
    Z = b.d / 2,
    int = b.int ?? 0.6,
    fr = Math.min(0, b.front || 0),
    H = b.floors * b.floorH,
    sl = !!(b.flags & BFLAG.SIDE_L),
    sr = !!(b.flags & BFLAG.SIDE_R);
  const bus = o.kind === 'bus',
    stair = fr < -0.3 ? Math.max((Math.ceil(-fr / 0.175) - 1) * 0.29, bus ? -fr / 0.24 : 0) + 1 : 0,
    F = Math.min(Math.max(lerp(1.4, b.d > 54 ? 3.8 : 2, u[0]), stair), b.d * 0.2),
    B = b.d >= 48 ? lerp(4.6, 5.8, u[1]) : b.d >= 40 ? 2.6 : 0.95;
  const lane = !sl && !sr && b.w >= 70 && B > 4 && u[2] < 0.55 ? (u[3] < 0.5 ? -1 : 1) : 0,
    gap = (street, s) => (lane === s ? 4.4 : street ? lerp(1.3, 2.6, u[4]) : lerp(0.65, 1, u[5]));
  const y1 = Math.max(4.7, 6.5 + fr),
    fhp = lerp(4.3, 5, u[6]),
    nfM = Math.max(1, Math.floor((H * 0.4 - y1) / fhp)),
    nf = Math.min(nfM, Math.round(lerp(...(o.nf || [2, 3]).map((v, i) => v - 0.49 + i * 0.98), u[7]))),
    yp = y1 + nf * fhp,
    td = TD + (b.d >= 46 ? lerp(0.6, 1.5, u[8]) : 0);
  const q = R(-X + gap(sl, -1), -Z + B, X - gap(sr, 1), Z - F),
    q2 = { ...q, z1: q.z1 - td },
    W = wide(q),
    pal = o.pal || RES,
    col = pal[Math.floor(u[9] * pal.length)].map((c, i) =>
      vary(r, int < 0.35 ? mixHex(c, 0xc9c4b8, 0.22) : c, i === 3 ? 0.05 : 0.025),
    ),
    glass = vary(r, r.pick(GLASS), 0.04),
    acc = vary(r, r.pick(ACC), 0.05),
    body = vary(r, r.pick(SKIN), 0.03);
  const P = {
    b,
    S,
    u,
    X,
    Z,
    int,
    fr,
    H,
    F,
    B,
    lane,
    y1,
    fhp,
    nf,
    yp,
    td,
    q,
    q2,
    W,
    col,
    glass,
    acc,
    body,
    base: mixHex(body, 0xb9c2ca, 0.4),
    roof: vary(r, r.pick([0xc3ccd2, 0xb5c0c8, 0xd3d8d8, 0x9dbfa2, 0xa9c4d8]), 0.03),
    sl,
    sr,
    T: [],
    o,
    skin: r.pick(o.skin || ['glass', 'panel', 'warm', 'deck', 'ribbon', 'diag']),
    pave: r.pick(['paving', 'plaza', 'stone', 'brick', 'plaza']),
    dpave: r.pick(['paving', 'plaza', 'brick', 'stone']),
    fence: r.pick(['glass', 'glass', 'bars']),
    tree: r.pick(['tree_zelkova', 'tree_sakura', 'tree_round_s', 'tree_camphor', 'tree_ginkgo']),
    side: r.pick([M.LOUVER, M.PARKING_DECK, M.WIN_SMALL, M.WIN_RIBBON]),
    dir: u[10] < 0.5 ? 1 : -1,
    busK: u[11],
  };
  // upper podium
  P.vols = [];
  const st = o.step ? Math.min(o.step, (deep(q2) - 20) / Math.max(1, nf - 1)) : 0,
    k = o.step && st > 1.6 ? nf : 1;
  for (const i of range(k))
    P.vols.push({
      q: { ...q2, z1: q2.z1 - i * st },
      y0: y1 + i * fhp,
      y1: k > 1 ? y1 + (i + 1) * fhp : yp,
      n: k > 1 ? 1 : nf,
    });
  P.top = P.vols[k - 1];
  const rd = o.round && k === 1 ? Math.min(o.round, W * 0.2, deep(q2) * 0.45) : 0,
    rc = o.both ? ['fl', 'fr'] : sl && !sr ? ['fl'] : sr && !sl ? ['fr'] : u[12] < 0.5 ? ['fl'] : ['fr'];
  P.rd = rd;
  P.rc = rd ? rc : [];
  P.fx = [q2.x0 + (P.rc.includes('fl') ? rd : 0), q2.x1 - (P.rc.includes('fr') ? rd : 0)];
  P.poly = rd ? roundedCorner(q2, rd, rc, 9) : null;
  // escalator in a notch of the ground block, top landing towards dir
  const len = y1 * 1.75 + 2.6,
    want = o.esc !== false && W >= 50 + (bus ? 18 : 0);
  if (want) {
    const x0 = bus
      ? P.dir > 0
        ? q.x0 + 1.2
        : q.x1 - 1.2 - len
      : q.x0 + clamp(lerp(1.2, W - len - 1.2, u[13]), 1.2, W - len - 1.2);
    P.esc = R(x0, q.z1 - 2.85, x0 + len, q.z1);
  }
  // units of the ground floor
  const free = P.esc
      ? [
          [q.x0, P.esc.x0],
          [P.esc.x1, q.x1],
        ]
      : [[q.x0, q.x1]],
    U = [];
  P.segs = free.map((s) => [...s]);
  const take = (kind, w, x) => {
    let best = -1,
      bd = 1e9;
    free.forEach(([a, e], i) => {
      if (e - a < w) return;
      const d = Math.abs(clamp(x, a + w / 2, e - w / 2) - x);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    if (best < 0) return null;
    const [a, e] = free[best];
    let x0 = clamp(x - w / 2, a, e - w),
      x1 = x0 + w;
    if (x0 - a < 3.4) x0 = a;
    if (e - x1 < 3.4) x1 = e;
    if (x1 - x0 > w * 1.6 + 2) {
      if (x0 === a) x1 = x0 + w;
      else x0 = x1 - w;
    }
    free.splice(
      best,
      1,
      ...[
        [a, x0],
        [x1, e],
      ].filter((s) => s[1] - s[0] > 0.05),
    );
    const n = { k: kind, x0, x1 };
    U.push(n);
    return n;
  };
  const mid = lerp(q.x0, q.x1, lerp(0.35, 0.65, u[14]));
  if (bus) P.bus = take('bus', clamp(W * 0.55, 22, W - (P.esc ? len + 8 : 7)), P.dir > 0 ? q.x1 : q.x0);
  if (!lane && W > 34 && !bus && deep(q) > 24) P.gar = take('garage', 6.2, u[15] < 0.5 ? q.x0 : q.x1);
  if (o.kind !== 'market')
    take('mall', clamp(W * 0.16, 6, 12), o.atrium ? (P.atr = lerp(q.x0, q.x1, lerp(0.4, 0.6, u[14]))) : mid);
  take('lobby', 5.4, u[16] < 0.5 ? q.x0 + W * 0.2 : q.x1 - W * 0.2);
  const uw = o.kind === 'market' ? 4.4 : lerp(5.4, 7.6, u[17]);
  for (const [a, e] of free) {
    const n = Math.max(1, Math.round((e - a) / uw));
    for (const i of range(n))
      U.push({
        k: e - a < 2.6 ? 'wall' : o.kind === 'market' && u[18] < 0.95 ? 'stall' : 'shop',
        x0: lerp(a, e, i / n),
        x1: lerp(a, e, (i + 1) / n),
      });
  }
  P.U = U.sort((a, c) => a.x0 - c.x0);
  P.hs = Math.min(4.2, y1 - 0.6);
  // places where a skywalk may dock
  P.links = [];
  for (const [a, e] of P.segs)
    if (e - a > 9)
      for (const t of e - a > 34 ? [0.22, 0.78] : [0.5]) P.links.push({ x: lerp(a, e, t), y: y1, z: q.z1, w: 4 });
  return P;
}
/** Boxes on the podium front: video wall, giant board, lantern window, green wall, colour box with a logo. Never overlapping, above the heads of the terrace. */
function features(P, max = 3) {
  const r = P.S('feat'),
    [a, e] = P.fx,
    y0 = P.y1 + 4.35,
    yt = P.top.y1;
  P.feat = [];
  const lift = (v) => (v > yt - 0.2 ? Math.max(v, yt + 1.75) : v);
  if (P.vols.length > 1 || yt - y0 < 3) return;
  const atr = P.atrium;
  let x = a + r.f(1.5, 5);
  while (P.feat.length < max && x < e - 6) {
    let k = r.pick(
      P.int < 0.4
        ? ['board', 'board', 'colour', 'lantern']
        : ['screen', 'board', 'lantern', 'green', 'colour', 'lantern'],
    );
    const last = P.feat[P.feat.length - 1];
    if ((last && last.k === k) || (k === 'screen' && P.feat.some((f) => f.k === k)))
      k = k === 'board' ? 'lantern' : 'board';
    const h = Math.min(yt - y0 + r.f(-0.6, 1.6), 13),
      y = y0 + r.f(0, 0.3),
      hh = k === 'board' ? Math.min(h, 4.6) : h,
      w =
        k === 'screen'
          ? Math.min(hh * 1.75, 19)
          : k === 'board'
            ? hh * r.f(3.3, 4.2)
            : k === 'lantern'
              ? r.f(6, 15)
              : r.f(4.5, 9),
      x1 = x + w;
    if (x1 > e - 1) break;
    if (atr && x < atr.x1 + 1.2 && x1 > atr.x0 - 1.2) {
      x = atr.x1 + r.f(1.5, 3);
      continue;
    }
    P.feat.push({
      k,
      x0: x,
      x1,
      y0: y,
      y1: lift(y + hh),
      d: r.f(0.55, 0.95),
      hex: vary(r, r.pick(ACC), 0.06),
      slot: signSlot(k === 'board' ? 'h' : 's', 'shop', r),
    });
    x = x1 + r.f(2.5, 9);
  }
}
/** Garden deck: claims rectangles for the wished items, biggest first. Towers must be in place. */
function garden(P, want) {
  const r = P.S('deck'),
    D = grow(P.top.q, -0.3),
    used = P.T.map((t) => grow(t.bb, 1.7));
  if (P.atrium) used.push(grow(P.atrium, 0.8));
  for (const c of P.rc)
    used.push(c === 'fl' ? R(D.x0, D.z1 - P.rd, D.x0 + P.rd, D.z1) : R(D.x1 - P.rd, D.z1 - P.rd, D.x1, D.z1));
  const things = [];
  const put = (sizes, m = 0.9, tries = 60) => {
    for (const [w, d] of sizes)
      for (const [a, c] of r.chance(0.5)
        ? [
            [w, d],
            [d, w],
          ]
        : [
            [d, w],
            [w, d],
          ]) {
        if (a > wide(D) - 2 * m || c > deep(D) - 2 * m) continue;
        for (let i = 0; i < tries; i++) {
          const x = r.f(D.x0 + m, D.x1 - m - a),
            z = r.f(D.z0 + m, D.z1 - m - c),
            g = R(x, z, x + a, z + c);
          if (!used.some((h) => hits(g, h, 0.7))) {
            used.push(g);
            return g;
          }
        }
      }
    return null;
  };
  const SZ = {
    pool: [
      [26, 11],
      [21, 9.5],
      [16, 8.5],
      [12, 7.5],
      [9, 6.4],
    ],
    club: [
      [17, 9],
      [13, 8],
      [10, 6.5],
      [7, 5.5],
    ],
    court: [
      [19, 11.5],
      [16, 9.5],
    ],
    lawn: [
      [16, 9],
      [11, 7],
      [8, 5],
      [5.5, 4],
    ],
    play: [
      [11, 8],
      [8, 6.5],
    ],
    perg: [
      [11, 3.4],
      [7.5, 3],
    ],
    plant: [
      [9, 5],
      [6.5, 4],
    ],
    light: [
      [9, 5],
      [6, 4],
    ],
    bed: [
      [8, 2.4],
      [5, 2],
      [3, 2],
    ],
    pond: [
      [10, 5],
      [7, 4],
    ],
  };
  for (const k of want) {
    const g = put(SZ[k]);
    if (g) things.push({ k, g, u: [r.next(), r.next(), r.next()] });
  }
  for (const i of range(16)) {
    const g = put([[2.2, 2.2]], 0.9, 14);
    if (g) things.push({ k: 'tree', g, u: [r.next(), r.next(), i] });
  }
  P.deck = things;
  P.D = D;
}

// ================================================================================================ ground block and terrace
const plane = (mb, x0, z0, x1, z1, y0, y1, id, bay, fh, hex) => {
  if (id >= 40) mb.facade(x0, z0, x1, z1, y0, y1, id, bay, fh, hex);
  else {
    mb.use(hex, id);
    onWall(mb, x0, z0, x1, z1, (L) => mb.box(0, y0, 0, L, y1, 0, 'Z'));
  }
};
function drawGround(mb, P, rng, lod) {
  const { b, q, q2, y1, esc, hs, X, Z, u } = P,
    fz = q.z1,
    slope = P.fr < -0.3;
  // lot: steps in front of the entrances, sunk drive to the garage, ramp to the bus hall
  const front = slope
    ? P.U.filter((e) => e.k === 'mall' || e.k === 'lobby' || e.k === 'garage' || e.k === 'bus').map((e) =>
        e.k === 'garage'
          ? { kind: 'sunk', x0: e.x0 + 0.4, x1: e.x1 - 0.4, depth: P.F + 3 }
          : e.k === 'bus'
            ? { kind: 'ramp', x0: e.x0 + 0.6, x1: e.x1 - 0.6, depth: P.F - 0.5 }
            : { kind: 'steps', x0: e.x0 + 0.5, x1: e.x1 - 0.5, maxDepth: P.F - 1.5 },
      )
    : { kind: 'none' };
  if (slope) {
    const cut = [
      q.x0,
      ...front
        .filter((g) => g.kind === 'sunk')
        .flatMap((g) => [g.x0, g.x1])
        .sort((a, c) => a - c),
      q.x1,
    ];
    for (let i = 0; i < cut.length; i += 2) {
      const [a, c] = [cut[i] + 0.4, cut[i + 1] - 0.4];
      if (
        c - a > 2.6 &&
        P.F > 2 &&
        !front.some((g) => g.kind !== 'sunk' && g.x1 > a && g.x0 < c) &&
        P.U.some((e) => /shop|stall/.test(e.k) && e.x1 > a && e.x0 < c)
      )
        front.push({ kind: 'steps', x0: (a + c) / 2 - 1.2, x1: (a + c) / 2 + 1.2, maxDepth: P.F - 1.5 });
    }
  } // no part of the terrace without a way up
  const foot = esc ? [R(q.x0, q.z0, esc.x0, fz), R(esc.x0, q.z0, esc.x1, esc.z0), R(esc.x1, q.z0, q.x1, fz)] : [q],
    ya = [];
  if (P.B > 4) ya.push({ ...R(-X, -Z, X, q.z0), kind: 'asphalt' });
  if (P.lane) ya.push({ ...(P.lane < 0 ? R(-X, -Z, q.x0, Z) : R(q.x1, -Z, X, Z)), kind: 'asphalt' });
  const base = lotBase(b, mb, lod, { kind: P.pave, footprint: foot, yards: ya, front });
  const g = lod > 1 ? -b.drop : 0,
    sideM = (s) => (s ? M.SHOPFRONT : P.side === M.WIN_SMALL ? M.WIN_SMALL : M.LOUVER);
  if (lod > 1) {
    mb.facadeBox(
      q.x0,
      q.z0,
      q.x1,
      q.z1,
      g,
      y1,
      { f: P.bus ? M.PARKING_DECK : M.STORE_GLASS, b: M.WIN_SMALL, l: sideM(P.sl), r: sideM(P.sr) },
      6,
      y1 - g,
      P.base,
    );
    mb.use(0xd9d7d0, M.PAVING).box(q.x0, y1, P.vols[0].q.z1, q.x1, y1, q.z1, 'Y');
    return;
  }
  for (const [s, st] of [
    ['l', P.sl],
    ['r', P.sr],
    ['b', false],
  ])
    onSide(mb, q, s, (L) => {
      if (st) {
        mb.facade(0, 0, L, 0, 0, hs, M.SHOPFRONT, 5, hs, P.base);
        mb.use(P.body, M.METAL_PANEL).box(0, hs, 0, L, y1, 0, 'Z');
      } else {
        mb.facade(0, 0, L, 0, 0, y1, sideM(false), 4, y1, mixHex(P.base, 0xffffff, 0.2));
      }
    });
  // street front
  const z = fz;
  if (esc) {
    plane(mb, esc.x0, esc.z0, esc.x1, esc.z0, 0, y1, M.STORE_GLASS, 4, y1, P.base);
    mb.use(P.body, M.STONE).box(esc.x0, 0, esc.z0, esc.x0, y1, z, 'X');
    mb.box(esc.x1, 0, esc.z0, esc.x1, y1, z, 'x');
  }
  at(mb, 0, 0, z, 0, () => {
    for (const e of P.U) {
      const { x0, x1, k } = e,
        w = x1 - x0,
        xm = (x0 + x1) / 2,
        tall = k === 'mall' || k === 'bus',
        ht = y1 - (k === 'bus' ? 1.1 : 0.75);
      if (!tall) mb.use(P.body, M.METAL_PANEL).box(x0, hs, 0, x1, y1, 0, 'Z');
      if (k === 'wall') mb.use(P.body, M.STONE).box(x0, 0, 0, x1, hs, 0, 'Z');
      if (k === 'shop' || k === 'stall') {
        if (lod) mb.facade(x0, 0, x1, 0, 0, hs, M.SHOPFRONT, 5, hs, P.base);
        else
          shopFront(
            mb,
            x0,
            x1,
            0,
            0,
            hs,
            k === 'stall'
              ? {
                  kind: rng.pick(['open', 'open', 'open', 'old', 'restaurant']),
                  group: 'food',
                  front: Math.min(1, P.F - 0.4),
                  awning: 'slope',
                }
              : {
                  group: rng.pick(['shop', 'food', 'shop', 'clinic', 'food']),
                  front: 0.45,
                  awning: false,
                  goods: false,
                  hex: P.base,
                },
            rng,
            lod,
          );
      }
      if (k === 'lobby') {
        mb.use(P.col[3], M.STONE).box(x0, 0, 0, x1, hs, 0, 'Z');
        entrance(
          mb,
          xm,
          0,
          0,
          {
            kind: 'lobby',
            w: Math.min(3.6, w - 1.2),
            h: hs - 0.3,
            depth: slope ? 0.48 : clamp(P.F - 0.5, 0.4, 1.2),
            accent: P.col[3],
            group: 'office',
          },
          rng,
          lod,
        );
      }
      if (tall && lod) {
        mb.facade(x0, 0, x1, 0, 0, y1, k === 'bus' ? M.PARKING_DECK : M.STORE_GLASS, 6, y1, P.base);
      }
      if (k === 'mall' && !lod) {
        const m = 0.55;
        mb.use(P.acc, M.METAL_PANEL);
        mb.box(x0, 0, 0, x0 + m, y1 - 0.05, 0.45, 'xXYZ');
        mb.box(x1 - m, 0, 0, x1, y1 - 0.05, 0.45, 'xXYZ');
        mb.box(x0 + m, ht, 0, x1 - m, y1 - 0.05, 0.45, 'yYZ');
        mb.box(x0, y1 - 0.05, 0, x1, y1, 0, 'Z');
        mb.use(0xe2d8c8, M.PAVING, 2);
        hollow(mb, x0 + m, 0, -1.3, x1 - m, ht, 0, 'y');
        mb.use(P.body, M.STONE);
        hollow(mb, x0 + m, 0, -1.3, x1 - m, ht, 0, 'xXY');
        mb.facade(x0 + m, -1.3, x1 - m, -1.3, 0, ht, M.STORE_GLASS, 3, ht, WHITE);
        mb.use(WARM, M.EMISSIVE, 90).box(x0 + m + 0.4, ht - 0.05, -0.8, x1 - m - 0.4, ht - 0.05, -0.5, 'y');
        for (const s of w > 8 ? [-1, 1] : [0]) door(mb, xm + s * 1.5, 0, -1.3, 2, 2.5, { kind: 'double' }, lod);
        fasciaSign(
          mb,
          xm,
          ht - 1.5,
          0.46,
          Math.min(w - 1.6, 5.2),
          Math.min(1.25, (w - 1.6) / 4),
          { group: 'shop', slot: (P.b.seed >> 3) % 40, hex: P.acc, d: 0.12 },
          rng,
          lod,
        );
      }
      if (k === 'garage') {
        const m = 0.4,
          h = Math.min(3.6, hs - 0.4),
          d = 3;
        mb.use(P.base, M.CONCRETE);
        mb.box(x0, slope ? 0 : 0, 0, x0 + m, hs, 0, 'Z');
        mb.box(x1 - m, 0, 0, x1, hs, 0, 'Z');
        mb.box(x0 + m, h, 0, x1 - m, hs, 0, 'Z');
        mb.use(0xa3adb8, M.CONCRETE);
        hollow(mb, x0 + m, 0, -d, x1 - m, h, 0, 'xXYz');
        if (!slope) {
          mb.use(0x9aa1ab, M.ASPHALT);
          hollow(mb, x0 + m, 0, -d, x1 - m, h, 0, 'y');
        }
        if (!lod) {
          {
            const yd = slope ? b.front : 0;
            rollerDoor(mb, x0 + m + 0.6, x1 - m - 0.6, yd, -d, Math.min(h - 0.5 - yd, 4.2), { open: 0.4 }, lod);
          }
          /* at the foot of the sunk drive */ mb.use(0xf2c33c, M.PLAIN).box(
            x0 + m,
            h - 0.45,
            -0.25,
            x1 - m,
            h - 0.2,
            -0.1,
            'yYzZ',
          );
          fasciaSign(
            mb,
            xm,
            hs + 0.15,
            0,
            2.2,
            Math.min(0.8, y1 - hs - 0.35),
            { group: 'office', hex: 0x6fb0d8 },
            rng,
            lod,
          );
        }
      }
    }
    if (!lod) {
      busHall(mb, P, rng); // canopies and boards above the shops
      const runs = [];
      for (const e of P.U) {
        if (e.k !== 'shop' && e.k !== 'lobby') continue;
        const l = runs[runs.length - 1];
        if (l && Math.abs(l[1] - e.x0) < 0.01) l[1] = e.x1;
        else runs.push([e.x0, e.x1]);
      }
      const dc = Math.min(P.F + 0.5, 1.9);
      for (const [a, e] of runs) {
        mb.use(WHITE, M.METAL_PANEL).box(a + 0.1, hs + 0.08, 0, e - 0.1, hs + 0.3, dc, 'xXyYZ');
        mb.use(WARM, M.EMISSIVE, 80).box(a + 0.5, hs + 0.05, dc * 0.55, e - 0.5, hs + 0.05, dc * 0.55 + 0.12, 'y');
      }
      if (y1 - hs > 1.6)
        for (const e of P.U)
          if (e.k === 'shop' || e.k === 'stall') {
            const h = Math.min(1, y1 - hs - 1.02),
              w = Math.min(e.x1 - e.x0 - 0.8, h * 4);
            fasciaSign(
              mb,
              (e.x0 + e.x1) / 2,
              hs + 0.48,
              0,
              w,
              h,
              { group: e.k === 'stall' ? 'food' : rng.pick(['shop', 'food', 'shop', 'clinic', 'fun']) },
              rng,
              lod,
            );
          }
    }
  });
  if (!lod) forecourt(mb, P, rng, base);
  if (!lod) backs(mb, P, rng);
  terrace(mb, P, rng, lod);
  if (esc) escalator(mb, P, lod);
}
/** Bus terminus: open hall with islands, columns, waiting rooms at the back. Street level frame z = 0 the front. */
function busHall(mb, P, rng) {
  const e = P.bus;
  if (!e) return;
  const h = P.y1 - 1.1,
    m = 0.7,
    x0 = e.x0 + m,
    x1 = e.x1 - m,
    d = Math.min(deep(P.q) - 3, 19),
    n = Math.max(2, Math.round((x1 - x0) / 5.6)),
    p = (x1 - x0) / n;
  mb.use(P.body, M.CONCRETE).box(e.x0, 0, 0, x0, P.y1, 0, 'Z');
  mb.box(x1, 0, 0, e.x1, P.y1, 0, 'Z');
  mb.box(x0, h, 0, x1, P.y1, 0, 'Z');
  mb.use(0xdfe3e4, M.CONCRETE);
  hollow(mb, x0, 0, -d, x1, h, 0, 'xXY');
  mb.use(0x9aa1ab, M.ASPHALT);
  hollow(mb, x0, 0, -d, x1, h, 0, 'y');
  mb.facade(x0, -d, x1, -d, 0, h, M.CURTAIN_WARM, 3, h, P.base);
  mb.use(0xd9d7d0, M.PAVING).box(x0, 0, -d, x1, 0.16, -d + 2.6, 'YZ');
  for (const i of range(n + 1)) {
    const x = x0 + i * p,
      mid = i > 0 && i < n;
    if (mid) {
      mb.use(0xd9d7d0, M.PAVING).box(x - 0.75, 0, -d + 2.6, x + 0.75, 0.16, -1.2, 'xXYZ');
      mb.use(0xf2c33c, M.PLAIN).box(x - 0.6, 0.16, -1.55, x + 0.6, 0.6, -1.4, 'xXYzZ');
      if (i % 2 === 1 || n < 4)
        for (const z of [-3, -d + 5]) {
          mb.use(WHITE, M.TILE_SMALL).cyl(x, 0.16, z, 0.42, h - 0.16, 10, { cap: false });
          mb.use(P.acc, M.PLAIN).cyl(x, 1.2, z, 0.45, 0.5, 10, { cap: true, capBottom: true });
        }
      mb.use(STEEL, M.PLAIN).box(x - 0.03, 1.05, -d + 6.4, x + 0.03, 1.11, -4.4, 'xXyYzZ');
      for (const j of range(4))
        mb.box(
          x - 0.03,
          0.16,
          lerp(-d + 6.5, -4.5, j / 3) - 0.03,
          x + 0.03,
          1.05,
          lerp(-d + 6.5, -4.5, j / 3) + 0.03,
          'xXzZ',
        );
    }
    if (i < n) {
      const c = x + p / 2;
      mb.use(WARM, M.EMISSIVE, 90).box(c - 0.12, h - 0.06, -d + 1, c + 0.12, h - 0.06, -1.5, 'y');
      mb.use(0x5e8fc2, M.PLAIN).box(c - 0.75, h - 0.95, -1, c + 0.75, h - 0.15, -0.85, 'xXyYzZ');
      mb.sign('s', (i * 7 + P.T.length) % 32, c, h - 0.55, -0.82, 0.7);
      if (rng.chance(0.72))
        prop(
          mb,
          P.busK < 0.5 ? 'bus_double' : 'bus_city',
          c,
          0.02,
          -d + 3 + 6.6 + rng.f(0, 2.4),
          rng.chance(0.85) ? 0 : Math.PI,
          1,
          i,
        );
    }
  }
  const w = Math.min(9, x1 - x0 - 2);
  fasciaSign(mb, (x0 + x1) / 2, h + 0.12, 0, w, 0.86, { group: 'office', hex: 0x5e8fc2, d: 0.44 }, rng, 0);
}
/** Things on the pavement in front of the shops, each with its own place. */
function forecourt(mb, P, rng, base) {
  const { q, Z, F, X } = P,
    z = Z - 0.55;
  if (P.F < 1.7) return;
  const busy = (x) =>
    base.stairs.some((g) => x > g.x0 - 1 && x < g.x1 + 1) ||
    P.U.some((e) => e.k !== 'shop' && e.k !== 'wall' && e.k !== 'stall' && x > e.x0 - 0.6 && x < e.x1 + 0.6) ||
    (P.esc && x > P.esc.x0 - 2 && x < P.esc.x1 + 2);
  for (let x = q.x0 + 2; x < q.x1 - 2; x += rng.f(4.5, 7.5)) {
    const k = rng.next();
    if (busy(x)) continue;
    if (F > 3 && k < 0.5) {
      mb.use(0xe3e0d6, M.CONCRETE).cbox(x, 0, z - 0.4, 1.3, 0.45, 1.3);
      mb.use(0x7fbf63, M.LEAVES).cbox(x, 0.45, z - 0.4, 1.1, 0.12, 1.1);
      prop(mb, P.tree, x, 0.5, z - 0.4, k * 9, 0.62, 3);
    } else if (k < 0.65) planterPot(mb, x, 0, z, 0.34, rng, 0);
    else if (k < 0.8) prop(mb, 'bench', x, 0, z, 0);
    else if (k < 0.9) prop(mb, 'bicycle_parked', x, 0, z, 1.57);
  }
}
/** Service side: docks and stairs in the back lane, pipes and ducts. */
function backs(mb, P, rng) {
  const { q, B, y1, yp } = P,
    W = wide(q);
  onSide(mb, q, 'b', (L) => {
    if (B > 4) {
      loadingDock(mb, L * 0.1, L * 0.1 + 11, 0, 0, { n: 2, depth: 1.3, dockH: 1 }, rng, 0);
      if (L > 32) rollerDoor(mb, L * 0.1 + 13, L * 0.1 + 17, 0, 0, 3.4, {}, 0);
      if (L > 42) trashCorner(mb, L * 0.1 + 18.5, 0.4, 3, 2, 0, {}, rng, 0);
      exteriorStair(mb, L - 6.4, 0, 0, Math.max(1, Math.floor((yp - 0.5) / 3.4)), 3.4, { w: 0.9, fine: 1 }, 0);
    } else {
      door(mb, L * 0.3, 0, 0, 1, 2.1, { kind: 'metal' }, 0);
      door(mb, L * 0.72, 0, 0, 1, 2.1, { kind: 'metal' }, 0);
    }
    if (P.vols.length === 1) {
      mb.use(P.body, M.PLASTER);
      for (let y = y1; y < yp - 1; y += P.fhp)
        for (const [p, k] of spans(0.3, L - 0.3, [
          [L * 0.1 - 2.2, L * 0.1 - 0.6],
          [L - 9.9, L - 0.1],
        ]))
          mb.box(p, y - 0.2, 0, k, y + 0.2, 0.12, 'xXyYZ');
    }
    if (B > 1.5) {
      pipeRun(mb, L * 0.1 - 1.4, 0.1, yp - 0.6, 0, { n: 2, shoe: true }, 0);
      ductRiser(mb, L - 9, 0, y1 * 0.6, yp + 0.4, {}, 0);
    }
  });
  for (const [s, st] of [
    ['l', P.sl],
    ['r', P.sr],
  ])
    if (!st)
      onSide(mb, q, s, (L) => {
        pipeRun(mb, L * 0.35, 0.1, yp - 0.6, 0, { shoe: true }, 0);
        sideWall(mb, P, L, s === 'l', rng);
        if (P.lane === (s === 'l' ? -1 : 1)) {
          rollerDoor(mb, L * 0.5, L * 0.5 + 5.4, 0, 0, 3.2, { open: 0.5 }, 0);
          door(mb, L * 0.5 + 7, 0, 0, 1, 2.1, { kind: 'metal' }, 0);
          lampWall(mb, L * 0.5 + 2.7, 3.7, 0, 'tube', {}, 0);
        }
      });
}
/** Bands and a painted board on a blank side wall of the podium, above the roofs of low neighbours. Front end at x = L for the left side, x = 0 for the right one. */
function sideWall(mb, P, L, left, rng) {
  const a = left ? 0.3 : P.td + (P.rd || 0) + 0.3,
    e = left ? L - P.td - (P.rd || 0) - 0.3 : L - 0.3,
    px = L * 0.35,
    u = rng.next(),
    sl = rng.i(0, 39),
    top = P.top.y1,
    w = Math.min(e - a - 1.5, rng.f(9, 14)),
    h = w / 4,
    x = left ? e - 0.8 - w / 2 : a + 0.8 + w / 2;
  if (P.vols.length > 1) return steppedSide(mb, P, L, left, px);
  const y0 = top - 1.2 - h,
    ad = u < 0.55 && w > 6 && y0 > P.y1 + 2 && Math.abs(x - px) > w / 2 + 0.6;
  mb.use(P.body, M.PLASTER);
  for (let y = P.y1 + P.fhp; y < top - 1; y += P.fhp)
    for (const [p, q] of spans(a, e, [
      [px - 0.5, px + 0.5],
      ...(ad && y > y0 - 0.5 ? [[x - w / 2 - 0.4, x + w / 2 + 0.4]] : []),
    ]))
      mb.box(p, y - 0.22, 0, q, y + 0.22, 0.12, 'xXyYZ');
  if (ad) {
    mb.use(P.acc, M.METAL_PANEL).box(x - w / 2 - 0.25, y0 - 0.25, 0, x + w / 2 + 0.25, y0 + h + 0.25, 0.16, 'xXyYZ');
    mb.sign('h', sl, x, y0 + h / 2, 0.2, w);
  }
}
/** The same for a podium that steps back: bands on every storey line of every step and a painted picture, board or trellis on the lowest one. */
function steppedSide(mb, P, L, left, px) {
  P.vols.forEach((v, i) => {
    if (Math.abs(left ? v.q.x0 - P.q.x0 : v.q.x1 - P.q.x1) > 0.05) return;
    const a = (left ? v.q.z0 - P.q.z0 : P.q.z1 - v.q.z1) + 0.3,
      e = (left ? v.q.z1 - P.q.z0 : P.q.z1 - v.q.z0) - 0.3;
    if (e - a < 4) return;
    const Q = P.poly && !i ? P.rd || 0 : 0,
      x0 = left ? a : a + Q,
      x1 = left ? e - Q : e;
    mb.use(P.body, M.PLASTER);
    for (const [y, h, d] of [
      [v.y0 + 0.35, 0.35, 0.16],
      [v.y1 - 0.75, 0.4, 0.16],
    ])
      for (const [p, q] of spans(x0, x1, [[px - 0.5, px + 0.5]])) mb.box(p, y, 0, q, y + h, d, 'xXyYZ');
  });
  const V = P.vols,
    t = V[V.length - 1],
    a = Math.max(...V.map((v) => (left ? v.q.z0 - P.q.z0 : P.q.z1 - v.q.z1))) + 1,
    e = Math.min(...V.map((v) => (left ? v.q.z1 - P.q.z0 : P.q.z1 - v.q.z0))) - 1;
  if (V.some((v) => Math.abs(left ? v.q.x0 - P.q.x0 : v.q.x1 - P.q.x1) > 0.05)) return;
  const [p, q] = px - a > e - px ? [a, Math.min(e, px - 0.8)] : [Math.max(a, px + 0.8), e],
    w = Math.min(q - p, 22),
    x = left ? q - w : p;
  blindLife(
    mb,
    {
      seed: P.b.seed + (left ? 11 : 23),
      x0: x,
      x1: x + w,
      y0: V[0].y0 + 1,
      y1: t.y1 - 1,
      fh: P.fhp,
      hex: P.base,
      lift: 0.2,
      avoid: V.flatMap((v) => [v.y0 + 0.35, v.y0 + 0.7, v.y1 - 0.75, v.y1 - 0.35]),
    },
    0,
  );
}
/** Walls and floor of the open terrace: railing with gates for skywalks, portals, plants near the wall only. */
function terrace(mb, P, rng, lod) {
  const { q, y1, esc, dir } = P,
    z0 = P.vols[0].q.z1,
    e = 0.14;
  yards(
    mb,
    q.x0,
    z0,
    q.x1,
    q.z1,
    y1,
    [{ ...R(q.x0, z0, q.x1, z0 + 0.95), kind: P.dpave === 'paving' ? 'plaza' : 'paving' }],
    { kind: P.dpave },
    esc ? [esc] : [],
  );
  for (const c of P.rc) {
    const s = P.poly.filter(
        (p) => (c === 'fl' ? p[0] <= q.x0 + P.rd + 1e-6 : p[0] >= q.x1 - P.rd - 1e-6) && p[1] >= z0 - P.rd - 1e-6,
      ),
      k = c === 'fl' ? q.x0 : q.x1;
    mb.use(0xd9d7d0, M.PAVING).poly(
      [[k, z0], ...(c === 'fl' ? s : s.slice().reverse())].filter(
        (p, i, A) => !i || Math.hypot(p[0] - A[i - 1][0], p[1] - A[i - 1][1]) > 0.01,
      ),
      y1,
    );
  }
  const zi = z0 - (P.rd && P.rc.includes('fl') ? P.rd : 0) + 0.02,
    zj = z0 - (P.rd && P.rc.includes('fr') ? P.rd : 0) + 0.02,
    zf = q.z1 - e,
    paths = [];
  let cur = [
    [q.x0 + e, zi],
    [q.x0 + e, zf],
  ];
  const cuts = P.links.map((l) => ({ x0: l.x - l.w / 2, x1: l.x + l.w / 2 }));
  if (esc) cuts.push({ ...esc, esc: 1 });
  cuts.sort((a, c) => a.x0 - c.x0);
  for (const c of cuts) {
    if (!c.esc) {
      cur.push([c.x0, zf]);
      paths.push(cur);
      cur = [[c.x1, zf]];
    } else if (dir > 0) {
      cur.push([c.x0 - e, zf], [c.x0 - e, esc.z0 - e], [c.x1, esc.z0 - e]);
      paths.push(cur);
      cur = [[c.x1 + e, zf]];
    } else {
      cur.push([c.x0 - e, zf]);
      paths.push(cur);
      cur = [
        [c.x0, esc.z0 - e],
        [c.x1 + e, esc.z0 - e],
        [c.x1 + e, zf],
      ];
    }
  }
  cur.push([q.x1 - e, zf], [q.x1 - e, zj]);
  paths.push(cur);
  for (const p of paths) railing(mb, p, y1, { kind: P.fence, h: 1.15 }, lod);
  mb.use(WHITE, M.PLASTER);
  for (const [a, c] of P.segs)
    if (c - a > 0.5)
      onWall(mb, a, q.z1, c, q.z1, (L) => mb.box(0.02, y1 - 0.42, 0, L - 0.02, y1 - 0.06, 0.26, 'xXyYZ'));
  if (lod) return;
  for (const [i, l] of P.links.entries()) {
    const w = l.w / 2;
    mb.use(0x6f7f92, M.PLAIN);
    for (const s of [-1, 1]) {
      mb.cbox(l.x + s * (w + 0.12), y1, q.z1 - 0.36, 0.2, 3.1, 0.2, 'xXzZ');
      mb.box(
        l.x + s * 0.03 - (s < 0 ? w - 0.1 : 0),
        y1 + 0.12,
        zf - 0.02,
        l.x + s * 0.03 + (s > 0 ? w - 0.1 : 0),
        y1 + 1.1,
        zf + 0.02,
        'xXyYzZ',
      );
    }
    mb.use(P.acc, M.METAL_PANEL).cbox(l.x, y1 + 3.1, q.z1 - 0.36, l.w + 0.5, 0.75, 0.3, 'xXyYzZ');
    mb.sign('h', 40 + ((P.b.seed + i) % 40), l.x, y1 + 3.475, q.z1 - 0.18, 2.6);
  }
  const [fa, fb] = P.fx;
  if (P.td > TD + 0.5)
    for (let x = fa + 1; x < fb - 1.5; x += rng.f(3, 6)) {
      const k = rng.next();
      if (P.doors?.some((d) => Math.abs(d - x) < 2.6) || (P.atrium && x > P.atrium.x0 - 1 && x < P.atrium.x1 + 1))
        continue;
      if (k < 0.55) planterPot(mb, x, y1, z0 + 0.5, 0.3, rng, 0);
      else if (k < 0.75) prop(mb, 'bench', x, y1, z0 + 0.5, 0);
    }
}
/** Two-lane escalator with truss, glass sides and a canopy on posts, in the notch P.esc, climbing towards dir. */
function escalator(mb, P, lod) {
  const { esc, y1, dir } = P,
    L = wide(esc),
    a = 1.3,
    c = L - 1.3,
    w = 2.5,
    up = (z) => clamp((z - a) / (c - a), 0, 1) * y1;
  at(mb, dir > 0 ? esc.x0 : esc.x1, 0, (esc.z0 + esc.z1) / 2, (dir * Math.PI) / 2, () => {
    mb.use(0xdfe5ea, M.METAL_PANEL).beam([0, -0.42, a - 0.1], [0, y1 - 0.42, c], w + 0.16, 0.7);
    mb.use(0xb5d8f2, M.GLASS_ROOF).beam([0, 2.95, 0.3], [0, y1 + 2.95, c], w + 0.5, 0.14);
    if (lod) return;
    const n = Math.round(y1 / 0.24),
      hz = (c - a) / n;
    mb.use(0x7d8b9c, M.PLAIN);
    for (const i of range(n))
      mb.box(
        -w / 2 + 0.1,
        up(a + i * hz) + 0.02,
        a + i * hz,
        w / 2 - 0.1,
        up(a + (i + 1) * hz) + 0.02,
        a + (i + 1) * hz,
        'zY',
      );
    mb.use(0xc3ccd2, M.METAL_PANEL).box(-w / 2 + 0.1, 0.03, 0.15, w / 2 - 0.1, 0.03, a, 'Yz');
    mb.box(-w / 2 + 0.1, y1 - 0.2, c, w / 2 - 0.1, y1 + 0.02, L - 0.02, 'xXY');
    for (const x of [-w / 2, 0, w / 2]) {
      mb.use(P.glass, M.GLASS);
      for (const s of [-1, 1]) {
        const X = x + s * 0.03,
          A = [X, 0.05, a],
          B = [X, y1 + 0.05, c],
          C = [X, y1 + 0.92, c],
          D = [X, 0.92, a];
        if (s < 0) mb.quad(A, B, C, D);
        else mb.quad(B, A, D, C);
      }
      mb.use(0x55657e, M.PLAIN).beam([x, 0.96, a - 0.9], [x, 0.96, a], 0.1, 0.09);
      mb.beam([x, 0.96, a], [x, y1 + 0.96, c], 0.1, 0.09, false);
      mb.beam([x, y1 + 0.96, c], [x, y1 + 0.96, L - 0.1], 0.1, 0.09);
    }
    mb.use(STEEL, M.PLAIN);
    const ps = Math.max(2, Math.round((c - a) / 4));
    for (const i of range(ps + 1)) {
      const z = lerp(a - 0.6, c - 0.3, i / ps);
      mb.cyl(
        -dir * (w / 2 + 0.13),
        Math.max(0, up(z) - 0.85),
        z,
        0.06,
        2.9 + up(z) - Math.max(0, up(z) - 0.85) + (z < a ? 0.1 : 0) - 0.04,
        6,
        { cap: false },
      );
    }
  });
}

// ================================================================================================ upper podium and deck
const skinOf = (P, k = P.skin) =>
  ({
    glass: [M.CURTAIN_GRID, P.glass, 3],
    panel: [M.METAL_PANEL, P.body, 3],
    warm: [M.CURTAIN_WARM, P.body, 4],
    deck: [M.PARKING_DECK, mixHex(P.body, 0xffffff, 0.2), 6],
    ribbon: [M.WIN_RIBBON, P.body, 4],
    diag: [M.CURTAIN_DIAG, P.glass, 3.4],
    stone: [M.WIN_ARCH, P.body, 3.4],
    loft: [M.WIN_LOFT, P.body, 4.5],
  })[k];
/** Free parts of [a, e] outside of the ranges in cuts. */
const spans = (a, e, cuts, min = 1) => {
  const o = [];
  let x = a;
  for (const [p, q] of cuts.slice().sort((m, n) => m[0] - n[0])) {
    if (p > x + min) o.push([x, p]);
    x = Math.max(x, q);
  }
  if (e > x + min) o.push([x, e]);
  return o;
};
function drawPodium(mb, P, rng, lod) {
  const { vols, y1, yp, fhp, atrium: A } = P,
    rail = P.side;
  vols.forEach((v, i) => {
    const E = edges(i || !P.poly ? box(v.q) : P.poly),
      sk = skinOf(P, vols.length > 1 && i % 2 ? 'warm' : P.skin),
      glassy = i === 0,
      ym = glassy ? v.y0 + fhp : v.y0;
    for (const e of E) {
      const f = e.nz > 0.02,
        st = (e.nx < -0.99 && P.sl) || (e.nx > 0.99 && P.sr),
        W = (a, c, id, bay, nf, hex) =>
          plane(mb, ...e.a.slice(0, 2), ...e.b.slice(0, 2), a, c, id, bay, (c - a) / nf, hex);
      if (f || st) {
        if (lod > 1) W(v.y0, v.y1, v.n > 1 ? sk[0] : M.STORE_GLASS, sk[2], v.n, sk[1]);
        else {
          if (glassy) W(v.y0, ym, M.STORE_GLASS, 4, 1, P.base);
          if (v.y1 > ym + 0.1) W(ym, v.y1, sk[0], sk[2], glassy ? v.n - 1 : v.n, sk[1]);
        }
      } else W(v.y0, v.y1, e.nz < -0.5 && rail === M.WIN_SMALL ? M.LOUVER : rail, 4.4, v.n, P.base);
    }
    if (i < vols.length - 1) {
      const n = vols[i + 1].q,
        S = R(v.q.x0, n.z1, v.q.x1, v.q.z1);
      if (lod > 1) mb.use(0xaed08c, M.GRASS).box(S.x0, v.y1, S.z0, S.x1, v.y1, S.z1, 'Y');
      else step(mb, P, S, v.y1, rng, lod);
    }
  });
  if (A) {
    const { x0, x1, z0, z1, h } = A,
      Y = yp + h,
      n = Math.max(1, Math.round((Y - y1) / 4));
    mb.facade(x0, z1, x1, z1, y1, Y, M.CURTAIN_BLUE, 2.4, (Y - y1) / n, P.glass);
    mb.facadeBox(x0, z0, x1, z1, yp, Y, { b: M.CURTAIN_BLUE, l: M.CURTAIN_BLUE, r: M.CURTAIN_BLUE }, 2.4, 4, P.glass);
    mb.use(P.glass, M.GLASS).box(x0, y1, P.q2.z1, x1, yp, z1, 'xX');
    if (lod > 1)
      mb.use(mixHex(P.glass, 0xffffff, 0.3), M.GLASS_ROOF).gable(x0, z0, x1, z1, Y, A.rise, {
        axis: 'z',
        over: 0,
        gableHex: P.glass,
        gableMat: M.GLASS,
      });
    else
      barrelRoof(
        mb,
        x0,
        z0,
        x1,
        z1,
        Y,
        {
          rise: A.rise,
          axis: 'z',
          hex: mixHex(P.glass, 0xffffff, 0.3),
          mat: M.GLASS_ROOF,
          wall: P.glass,
          wallMat: M.GLASS,
          over: 0.4,
          seg: lod ? 5 : 12,
          ribs: lod ? 0 : 6,
        },
        lod,
      );
    if (!lod) {
      mb.use(WHITE, M.METAL_PANEL);
      const c = Math.max(2, Math.round((x1 - x0) / 4));
      for (const i of range(c + 1)) {
        const x = lerp(x0 + 0.15, x1 - 0.15, i / c);
        mb.box(x - 0.13, y1 + 3.5, z1, x + 0.13, Y, z1 + 0.35, 'xXyYZ');
      }
    }
  }
  if (lod > 1) {
    mb.use(mixHex(0xa4cc80, 0xd9d7d0, 0.45), M.ROOF_FLAT);
    if (P.poly) mb.poly(P.poly, yp);
    else {
      const g = P.top.q;
      mb.box(g.x0, yp, g.z0, g.x1, yp, g.z1, 'Y');
    }
    return;
  }
  // the glass hall stands in the front edge: the parapet stops at its sides
  const gates = [];
  if (A) {
    const o = outline(P.poly || P.top.q);
    let l = 0;
    o.forEach((a, i) => {
      const c = o[(i + 1) % o.length];
      if (Math.abs(a[1] - c[1]) < 0.01 && a[0] < A.x0 && c[0] > A.x1) gates.push([l + A.x0 - a[0], l + A.x1 - a[0]]);
      l += Math.hypot(c[0] - a[0], c[1] - a[1]);
    });
  }
  parapet(
    mb,
    P.poly || P.top.q,
    yp,
    {
      gates,
      kind: P.skin === 'stone' ? 'cornice' : P.u[20] < 0.5 ? 'coping' : 'rail',
      rail: 'glass',
      h: 1.25,
      hex: P.body,
      surface: false,
    },
    lod,
  );
  at(mb, 0, 0, P.q2.z1, 0, () => {
    const [a, e] = P.fx,
      top = vols[0].y1,
      yb = y1 + fhp;
    for (const f of P.feat) feature(mb, P, f, lod);
    if (lod) return;
    const cut = P.feat.map((f) => [f.x0 - 0.35, f.x1 + 0.35]);
    if (A) cut.push([A.x0 - 0.6, A.x1 + 0.6]);
    for (const x of P.flags) cut.push([x - 0.7, x + 0.7]);
    const c0 = A ? [[A.x0 - 0.6, A.x1 + 0.6]] : [];
    if (top > yb + 1)
      for (const [p, q] of spans(a + 0.4, e - 0.4, cut)) {
        const L = q - p,
          fins = (n, w, d, hex, y0 = yb + 0.25, mat = M.PLAIN) => {
            mb.use(hex, mat);
            for (const i of range(n + 1)) {
              const x = lerp(p + w, q - w, n ? i / n : 0.5);
              if (y0 < yb && P.doors.some((v) => Math.abs(v - x) < 2)) continue;
              mb.box(x - w / 2, y0, 0, x + w / 2, top - 0.25, d, 'xXyYZ');
            }
          },
          k = P.skin;
        if (k === 'glass') fins(Math.round(L / 3), 0.14, 0.4, WHITE);
        else if (k === 'warm') fins(Math.round(L / 1.6), 0.16, 0.35, 0xc79a6c, undefined, M.WOOD);
        else if (k === 'deck') {
          mb.use(P.acc, M.PLAIN);
          const n = Math.round(L / 0.75);
          for (const i of range(n)) {
            const h = 0.35 + 0.65 * Math.abs(Math.sin(i * 0.37 + P.u[21] * 9)),
              x = p + 0.1 + (i * (L - 0.2)) / n;
            mb.use(mixHex(P.acc, WHITE, 1 - h), M.PLAIN).box(
              x,
              yb + 0.3 + (1 - h) * 2,
              0,
              x + 0.14,
              top - 0.3,
              0.3,
              'xXyYZ',
            );
          }
        } else if (k === 'stone')
          fins(Math.max(1, Math.round(L / 6.8)), 0.8, 0.35, mixHex(P.body, 0xffffff, 0.45), y1 + 0.02, M.STONE);
        else if (k === 'ribbon' || k === 'loft') {
          mb.use(WHITE, M.PLASTER);
          for (let y = yb + fhp; y < top - 1; y += fhp) mb.box(p, y - 0.2, 0, q, y + 0.2, 0.55, 'xXyYZ');
        }
      }
    if (P.skin !== 'stone')
      for (const [p, q] of spans(a + 0.2, e - 0.2, c0)) {
        mb.use(WHITE, M.METAL_PANEL).box(p, y1 + 3.55, 0, q, y1 + 3.75, P.td > TD + 0.5 ? 2 : 1.3, 'xXyYZ');
        mb.use(WARM, M.EMISSIVE, 80).box(p + 0.5, y1 + 3.52, 0.7, q - 0.5, y1 + 3.52, 0.82, 'y');
      }
    for (const x of P.doors) door(mb, x, y1, A && x > A.x0 && x < A.x1 ? 0.7 : 0, 2, 2.3, { kind: 'double' }, lod);
    for (const x of P.flags)
      bladeSigns(mb, x, y1 + 4.3, Math.min(top - 0.3, y1 + 11), 0, { group: 'shop', w: 0.95 }, rng, lod);
  });
}
function feature(mb, P, f, lod) {
  const { x0, x1, y0, y1, d, k, hex } = f,
    w = x1 - x0,
    h = y1 - y0,
    xm = (x0 + x1) / 2,
    ym = (y0 + y1) / 2,
    back = y1 > P.yp + 0.05,
    sides = (c, m) => {
      mb.use(c, m).box(x0, y0, 0, x1, y1, d, 'xXyY');
      if (back) mb.box(x0, P.yp, 0, x1, y1, 0, 'z');
    };
  if (k === 'screen') {
    sides(0x5f6f88, M.METAL_PANEL);
    mb.box(x0, y0, d, x1, y1, d, 'Z');
    mb.use(0xffffff, M.SCREEN).quad(
      [x0 + 0.35, y0 + 0.35, d + 0.05],
      [x1 - 0.35, y0 + 0.35, d + 0.05],
      [x1 - 0.35, y1 - 0.35, d + 0.05],
      [x0 + 0.35, y1 - 0.35, d + 0.05],
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    );
  }
  if (k === 'board') {
    sides(hex, M.METAL_PANEL);
    mb.box(x0, y0, d, x1, y1, d, 'Z');
    const W = Math.min(w - 0.5, (h - 0.5) * 4);
    mb.sign('h', f.slot, xm, ym, d + 0.05, W);
  }
  if (k === 'colour') {
    sides(hex, M.METAL_PANEL);
    mb.box(x0, y0, d, x1, y1, d, 'Z');
    mb.sign('s', f.slot, xm, ym, d + 0.05, Math.min(w, h) * 0.62);
  }
  if (k === 'lantern') {
    sides(WHITE, M.PLASTER);
    mb.facade(x0 + 0.3, d - 0.2, x1 - 0.3, d - 0.2, y0 + 0.3, y1 - 0.3, M.CURTAIN_WARM, 2.6, 4, P.glass);
    mb.use(WHITE, M.PLASTER);
    mb.box(x0, y0, 0, x1, y0 + 0.3, d, 'YZ');
    mb.box(x0, y1 - 0.3, 0, x1, y1, d, 'yZ');
    mb.box(x0, y0 + 0.3, 0, x0 + 0.3, y1 - 0.3, d, 'XZ');
    mb.box(x1 - 0.3, y0 + 0.3, 0, x1, y1 - 0.3, d, 'xZ');
  }
  if (k === 'green') {
    sides(0x7fae62, M.LEAVES);
    mb.box(x0, y0, d, x1, y1, d, 'Z');
    if (!lod) {
      const r = new Rng(f.slot * 77 + 5),
        nx = Math.floor((w - 0.2) / 1.25),
        ny = Math.floor((h - 0.2) / 1.15);
      for (const i of range(nx * ny))
        if (r.chance(0.6)) {
          const s = r.f(0.7, 1.1),
            X = x0 + 0.1 + (i % nx) * 1.25,
            Y = y0 + 0.1 + Math.floor(i / nx) * 1.15;
          mb.use(r.pick([0x8cc66e, 0x6fb45c, 0xa6d27c, 0xf2a9c0]), M.LEAVES).box(
            X,
            Y,
            d,
            X + s,
            Y + s * 0.9,
            d + r.f(0.08, 0.35),
            'xXyYZ',
          );
        }
    }
  }
}
/** Planted roof strip of a stepped podium. */
function step(mb, P, S, y, rng, lod) {
  const W = wide(S),
    g = R(S.x0 + 0.22, S.z1 - 1.9, S.x1 - 0.22, S.z1 - 0.22);
  yards(mb, S.x0 + 0.22, S.z0, S.x1 - 0.22, S.z1 - 0.22, y, [{ ...g, kind: 'grass' }], { kind: P.dpave });
  parapet(
    mb,
    S,
    y,
    { kind: 'plain', h: 0.75, hex: P.body, surface: false, gates: [[W + deep(S), 2 * W + deep(S)]] },
    lod,
  );
  if (lod) {
    mb.use(0x7fbf63, M.LEAVES).box(g.x0 + 0.4, y, g.z0 + 0.5, g.x1 - 0.4, y + 1.1, g.z1 - 0.3, 'xXYzZ');
    return;
  }
  for (let x = g.x0 + 1; x < g.x1 - 1; x += rng.f(1.3, 2.6)) {
    const s = rng.f(0.5, 0.95);
    mb.use(rng.pick([0x7fbf63, 0x8cc66e, 0x6fb45c, 0x5ba35a, 0xf2a9c0]), M.LEAVES).sphere(
      x,
      y + s * 0.4,
      S.z1 - 1.05,
      s,
      7,
      4,
    );
    if (rng.chance(0.24)) prop(mb, P.tree, x, y, S.z1 - 1.1, x, 0.5, 2);
  }
}
const beamX = (mb, x0, x1, y, z, w = 0.14) => mb.box(x0, y, z - w / 2, x1, y + 0.2, z + w / 2, 'xXyYzZ');
function drawDeck(mb, P, rng, lod) {
  const g = grow(P.top.q, -0.22),
    y = P.yp,
    areas = [],
    holes = [];
  for (const c of P.rc) {
    const r = P.rd - 0.22,
      l = c === 'fl';
    holes.push(l ? R(g.x0, g.z1 - r, g.x0 + r, g.z1) : R(g.x1 - r, g.z1 - r, g.x1, g.z1));
    const cx = l ? g.x0 + r : g.x1 - r,
      cz = g.z1 - r;
    mb.use(0x9dcf76, M.GRASS).poly(
      [
        [cx, cz],
        ...range(10).map((i) => {
          const a = l ? Math.PI / 2 + ((i / 9) * Math.PI) / 2 : ((i / 9) * Math.PI) / 2;
          return [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
        }),
      ],
      y,
    );
  }
  for (const { k, g: q, u } of P.deck) {
    if (k === 'pool') {
      areas.push({ ...q, kind: 'wood' });
      const m = 1.7,
        w = grow(q, -m);
      areas.push({ ...w, kind: 'water' });
    } else if (k === 'court') areas.push({ ...q, kind: 'court', hex: u[0] < 0.5 ? 0x7fb3cf : 0x86bf9a });
    else if (k === 'lawn' || k === 'bed') areas.push({ ...q, kind: 'grass' });
    else if (k === 'play')
      areas.push(
        { ...q, kind: 'court', hex: 0xe6a27c },
        { ...R(q.x0 + 1, q.z0 + 1, lerp(q.x0, q.x1, 0.55), q.z1 - 1), kind: 'court', hex: 0x8fc6d8 },
      );
    else if (k === 'perg') areas.push({ ...q, kind: 'wood' });
    else if (k === 'pond') areas.push({ ...q, kind: 'gravel' }, { ...grow(q, -0.8), kind: 'water', hex: 0x86c4d8 });
  }
  yards(mb, g.x0, g.z0, g.x1, g.z1, y, areas, { kind: P.dpave }, holes);
  for (const t of P.deck) item(mb, P, t, y, rng, lod);
}
function item(mb, P, { k, g, u }, y, rng, lod) {
  const { x0, z0, x1, z1 } = g,
    W = x1 - x0,
    D = z1 - z0,
    cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2;
  if (k === 'pool' || k === 'pond') {
    const w = grow(g, k === 'pool' ? -1.7 : -0.8);
    if (lod) return;
    mb.use(0xf4f6f6, M.TILE_SMALL);
    strip(mb, box(grow(w, 0.17)), 0.34, y, y + 0.14, { closed: true });
    if (k === 'pond') {
      for (const i of range(5))
        mb.use(0x8cc66e, M.LEAVES).sphere(
          rng.f(w.x0 + 0.8, w.x1 - 0.8),
          y,
          rng.f(w.z0 + 0.8, w.z1 - 0.8),
          rng.f(0.3, 0.6),
          6,
          3,
        );
      return;
    }
    const lx = W >= D,
      L = lx ? W : D,
      n = Math.floor((L - 3) / 1.9);
    for (const i of range(n)) {
      const t = 1.6 + i * 1.9;
      if (rng.chance(0.2)) continue;
      at(mb, lx ? x0 + t : x0 + 0.62, y, lx ? z0 + 0.62 : z0 + t, lx ? 0 : Math.PI / 2, () => {
        mb.use(0xf6f4ee, M.PLAIN).box(-0.3, 0.22, -0.5, 0.3, 0.32, 0.6, 'xXyYzZ');
        mb.quad([-0.3, 0.32, -0.12], [0.3, 0.32, -0.12], [0.3, 0.72, -0.52], [-0.3, 0.72, -0.52]);
        if (i % 2) {
          mb.use(P.acc, M.PLAIN).cyl(0.92, 2, -0.1, 0.95, 0.42, 8, { r1: 0.05, cap: false });
          mb.use(P.acc, M.PLAIN).cyl(0.92, 0, -0.1, 0.03, 2.3, 4, { cap: false });
        }
      });
    }
    return;
  }
  if (k === 'club') {
    const q = grow(g, -1),
      h = u[0] < 0.6 ? 4.3 : 7.6,
      hex = mixHex(P.col[0], 0xffffff, 0.3);
    mb.facadeBox(
      q.x0,
      q.z0,
      q.x1,
      q.z1,
      y,
      y + h,
      u[1] < 0.6 ? M.CURTAIN_WARM : M.STORE_GLASS,
      3,
      h > 5 ? h / 2 : h,
      hex,
    );
    if (u[2] < 0.35)
      barrelRoof(
        mb,
        q.x0,
        q.z0,
        q.x1,
        q.z1,
        y + h,
        { rise: 1.6, axis: W > D ? 'x' : 'z', hex: P.col[3], wall: hex, over: 0.7, seg: lod ? 4 : 10 },
        lod,
      );
    else {
      mb.use(WHITE, M.PLASTER).box(x0, y + h, z0, x1, y + h + 0.4, z1, 'xXyzZ');
      mb.use(u[2] < 0.7 ? 0x9dcf76 : 0xc79a6c, u[2] < 0.7 ? M.GRASS : M.WOOD).box(
        x0,
        y + h + 0.4,
        z0,
        x1,
        y + h + 0.4,
        z1,
        'Y',
      );
      if (!lod) {
        mb.use(P.col[3], M.PLASTER);
        for (const [a, c] of [
          [x0 + 0.35, z0 + 0.35],
          [x1 - 0.35, z0 + 0.35],
          [x0 + 0.35, z1 - 0.35],
          [x1 - 0.35, z1 - 0.35],
        ])
          mb.cbox(a, y, c, 0.3, h, 0.3, 'xXzZ');
      }
    }
    return;
  }
  if (k === 'plant') {
    const h = 2.9;
    mb.facadeBox(x0, z0, x1, z1, y, y + h, M.LOUVER, 2.4, h, 0xd3dadd);
    mb.use(0xb5c0c8, M.METAL_PANEL).box(x0, y + h, z0, x1, y + h, z1, 'Y');
    if (!lod) {
      const n = Math.floor((W - 0.6) / 2.1),
        m = Math.floor((D - 0.6) / 2.1);
      for (const i of range(n))
        for (const j of range(m)) {
          mb.use(0xe9ecee, M.PLAIN).cyl(x0 + 1.3 + i * 2.1, y + h, z0 + 1.3 + j * 2.1, 0.8, 0.45, 9, { cap: false });
          mb.use(0x7d8b9c, M.PLAIN).cyl(x0 + 1.3 + i * 2.1, y + h + 0.2, z0 + 1.3 + j * 2.1, 0.78, 0.03, 9);
        }
    }
    return;
  }
  if (k === 'light') {
    const h = 1,
      r = Math.min(W, D) * 0.3;
    mb.use(WHITE, M.PLASTER).box(x0, y, z0, x1, y + h * 0.6, z1, 'xXzZ');
    mb.use(mixHex(P.glass, 0xffffff, 0.25), M.GLASS_ROOF).hip(x0, z0, x1, z1, y + h * 0.6, r, { over: 0, th: 0.12 });
    return;
  }
  if (k === 'lawn' || k === 'bed') {
    const n = k === 'bed' ? 1 : Math.round((W * D) / 34);
    for (const i of range(n))
      prop(
        mb,
        i % 3 === 2 ? 'bush_a' : u[0] < 0.25 ? 'tree_palm' : P.tree,
        x0 + W * ((i + 0.5) / n),
        y,
        z0 + D * (0.25 + 0.5 * ((i * 0.618 + u[1]) % 1)),
        i * 2 + u[2] * 6,
        i % 3 === 2 ? 1 : 0.55 + 0.2 * u[1],
        i,
      );
    if (!lod) {
      mb.use(0xe3e0d6, M.CONCRETE);
      strip(mb, box(grow(g, -0.1)), 0.2, y, y + 0.28, { closed: true });
      const nx = Math.floor((W - 0.8) / 1.5),
        nz = Math.floor((D - 0.6) / 1.4);
      for (const i of range(nx * nz)) {
        const s = rng.f(0.35, 0.62),
          c = rng.pick([0x7fbf63, 0x6fb45c, 0x8cc66e, 0xf2a9c0]);
        if (rng.chance(k === 'bed' ? 0.75 : 0.25))
          mb.use(c, M.LEAVES).sphere(
            x0 + 0.4 + ((W - 0.8) * ((i % nx) + 0.5)) / nx,
            y + s * 0.3,
            z0 + 0.3 + ((D - 0.6) * (Math.floor(i / nx) + 0.5)) / nz,
            s,
            6,
            3,
          );
      }
    }
    return;
  }
  if (k === 'tree') {
    mb.use(0xe3ded2, M.CONCRETE).cyl(cx, y, cz, 0.95, 0.55, lod ? 6 : 12);
    if (!lod) mb.use(0x7fbf63, M.LEAVES).cyl(cx, y + 0.55, cz, 0.8, 0.12, 10);
    prop(mb, u[2] % 4 === 1 ? 'tree_palm' : P.tree, cx, y + 0.55, cz, u[0] * 6, 0.45 + u[1] * 0.2, u[2]);
    return;
  }
  if (lod) return;
  if (k === 'court') {
    const m = LAYER.MARKING,
      q = grow(g, -0.9),
      lx = W > D;
    mb.use(0xf8f8f4, M.PLAIN);
    strip(mb, box(grow(q, -0.05)), 0.1, y, y + m, { closed: true });
    if (lx) mb.box(cx - 0.05, y, q.z0 + 0.1, cx + 0.05, y + m, q.z1 - 0.1, 'xXY');
    else mb.box(q.x0 + 0.1, y, cz - 0.05, q.x1 - 0.1, y + m, cz + 0.05, 'zZY');
    railing(mb, box(grow(g, -0.1)), y, { kind: 'mesh', h: 3.2, hex: 0x7fae92, closed: true }, lod);
    for (const s of [-1, 1])
      at(
        mb,
        lx ? cx + s * (W / 2 - 0.5) : cx,
        y,
        lx ? cz : cz + s * (D / 2 - 0.5),
        lx ? (-s * Math.PI) / 2 : s > 0 ? Math.PI : 0,
        () => {
          mb.use(0x8b99a8, M.PLAIN).cbox(0, 0, 0, 0.14, 3, 0.14, 'xXzZ');
          mb.use(0xf4f4f0, M.PLAIN).cbox(0, 2.6, 0.25, 1.6, 1, 0.06, 'xXyYzZ');
          mb.use(0xe5522f, M.PLAIN).cbox(0, 2.8, 0.55, 0.45, 0.05, 0.45, 'xXyYzZ');
        },
      );
    return;
  }
  if (k === 'play') {
    mb.use(P.acc, M.PLAIN);
    const X = x0 + W * 0.3;
    for (const [a, c] of [
      [-0.7, -0.7],
      [0.7, -0.7],
      [-0.7, 0.7],
      [0.7, 0.7],
    ])
      mb.cbox(X + a, y, cz + c, 0.12, 2.9, 0.12, 'xXzZ');
    mb.use(0xf2c33c, M.PLAIN).box(X - 0.62, y + 1.4, cz - 0.62, X + 0.62, y + 1.52, cz + 0.62, 'xXyYzZ');
    mb.use(0xe5522f, M.PLAIN).hip(X - 0.8, cz - 0.8, X + 0.8, cz + 0.8, y + 2.9, 0.8, { over: 0.15, th: 0.06 });
    mb.use(0x5fa8d8, M.PLAIN).beam([X + 0.7, y + 1.42, cz], [X + 3, y + 0.25, cz], 0.6, 0.08);
    const s = x1 - 1.6;
    mb.use(STEEL, M.PLAIN);
    mb.cbox(s, y, cz - 1.8, 0.1, 2.2, 0.1, 'xXzZ');
    mb.cbox(s, y, cz + 1.8, 0.1, 2.2, 0.1, 'xXzZ');
    mb.box(s - 0.06, y + 2.2, cz - 1.9, s + 0.06, y + 2.32, cz + 1.9, 'xXyYzZ');
    for (const c of [-0.8, 0.8]) {
      mb.use(0xf2c33c, M.PLAIN).cbox(s, y + 0.5, cz + c, 0.2, 0.05, 0.5, 'xXyYzZ');
      mb.use(STEEL, M.PLAIN).cbox(s, y + 0.55, cz + c, 0.03, 1.65, 0.4, 'xX');
    }
    return;
  }
  if (k === 'perg') {
    const lx = W >= D,
      n = Math.floor((lx ? W : D) / 0.75);
    mb.use(0xf4f1ea, M.PLAIN);
    for (const a of [0.2, 0.5, 0.8])
      for (const s of [0.3, (lx ? D : W) - 0.3])
        mb.cbox(lx ? x0 + W * a : x0 + s, y, lx ? z0 + s : z0 + D * a, 0.16, 2.5, 0.16, 'xXzZ');
    if (lx) {
      beamX(mb, x0 + 0.1, x1 - 0.1, y + 2.5, z0 + 0.3);
      beamX(mb, x0 + 0.1, x1 - 0.1, y + 2.5, z1 - 0.3);
    } else
      for (const x of [x0 + 0.3, x1 - 0.3]) mb.box(x - 0.07, y + 2.5, z0 + 0.1, x + 0.07, y + 2.7, z1 - 0.1, 'xXyYzZ');
    mb.use(0xc79a6c, M.WOOD);
    for (const i of range(n)) {
      const t = 0.35 + i * 0.75;
      if (lx) mb.box(x0 + t - 0.05, y + 2.7, z0, x0 + t + 0.05, y + 2.85, z1, 'xXyYzZ');
      else mb.box(x0, y + 2.7, z0 + t - 0.05, x1, y + 2.85, z0 + t + 0.05, 'xXyYzZ');
    }
    prop(mb, 'bench', cx, y, cz, lx ? 0 : Math.PI / 2);
  }
}

// ================================================================================================ archetypes
const GARDEN = ['pool', 'club', 'plant', 'court', 'lawn', 'play', 'lawn', 'perg', 'bed', 'bed'],
  CIVIC = ['plant', 'light', 'lawn', 'pond', 'perg', 'club', 'lawn', 'bed', 'bed'];
/** Area for towers on the deck; front / side = free strips. */
const site = (P, side = 2, front = 2.4, back = 1.9) => {
  const q = P.top.q;
  return R(q.x0 + side, q.z0 + back, q.x1 - side, q.z1 - front);
};
const CROWN = {
  res: ['louver', 'frame', 'step', 'hat', 'blade', 'arch'],
  office: ['glass', 'louver', 'step', 'spire', 'heli', 'hat'],
};
const LOOK = [
  { fE: 'bay', fL: 'mix' },
  { fE: 'bal', fL: 'bay' },
  { fE: 'bay', fL: 'bal', rail: 'solid' },
  { fE: 'bal', fL: 'mix', rail: 'solid' },
  { fE: 'fin', fL: 'mix' },
  { fE: 'bay', fL: 'mix', hood: true },
];
/** Look shared by the towers of one estate. 14 draws. */
function look(P, r, o = {}) {
  const l = r.pick(o.looks || LOOK),
    a = r.next(),
    c = r.next(),
    h = r.f(5, 10),
    ref = r.next(),
    wins = r.pick([M.WIN_HOTEL, M.WIN_DOUBLE, M.WIN_HOTEL, M.WIN_PUNCHED]),
    sw = r.f(1.3, 1.9),
    sd = r.f(1.7, 2.6),
    k = r.pick(o.crowns || CROWN.res),
    ac = P.int < 0.45 ? 0.75 : 0.3,
    foot = r.f(4.4, 6.2),
    bay = r.pick([M.WIN_HOTEL, M.CURTAIN_BLUE, M.STORE_GLASS, M.WIN_HOTEL]),
    col = P.col.slice();
  if (c < 0.3) [col[1], col[3]] = [col[3], col[1]];
  return {
    ...l,
    col,
    wallL: a < 0.35 ? mixHex(col[0], col[1], 0.35) : undefined,
    glass: P.glass,
    roof: P.roof,
    sw,
    sd,
    ac,
    foot,
    life: P.int < 0.5 ? 0.4 : 0.16,
    mats: { E: wins, L: wins, bay },
    crown: { k, h },
    cap: r.pick([0x7fa894, 0x8c9cb8, 0xb5706a, 0xc3a26a]),
    bw: r.f(2, 2.9),
    refuge: ref < 0.7,
    ...o.set,
  };
}
const place = (P, l, key, x, z, w, d, o = {}) => {
  const T = tower(P, key, x, z, w, d, { ...l, ...o });
  if (l.refuge && T.n > 22 && !T.up)
    T.ref = T.n > 40 ? [Math.round(T.n / 3), Math.round((2 * T.n) / 3)] : [Math.round(T.n / 2)];
  return T;
};
const cxz = (q) => [(q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2];

const list = [];
/** make(P, r) puts the towers up, looking only at P. deck = garden items. */
function reg(id, zh, spec, o, make, deck = GARDEN, nfeat = 3) {
  const setup = (b, rng) => {
    const P = plan(b, rng, o),
      r = P.S('make');
    if (P.atr !== undefined) {
      const w = clamp(P.W * 0.16, 7, 13),
        q = P.q2;
      P.atrium = {
        x0: P.atr - w / 2,
        x1: P.atr + w / 2,
        z0: Math.max(q.z0 + 3, q.z1 - 17),
        z1: q.z1 + 0.7,
        h: r.f(1.5, 4),
        rise: w * 0.36,
      };
    }
    make(P, r);
    features(P, nfeat);
    garden(P, deck);
    const [a, e] = P.fx,
      m = P.S('door');
    P.doors = P.atrium ? [cxz(P.atrium)[0]] : [];
    for (let x = a + m.f(4, 8); x < e - 4; x += m.f(11, 18))
      if (!P.doors.some((d) => Math.abs(d - x) < 9)) P.doors.push(x);
    P.flags =
      P.vols.length > 1 || P.top.y1 - P.y1 < 7
        ? []
        : [a + 0.7, e - 0.7].filter((x) => m.chance(0.5) && !P.feat.some((f) => x > f.x0 - 0.8 && x < f.x1 + 0.8));
    return P;
  };
  list.push({
    id: 'vp_' + id,
    zh,
    floorH: 3.2,
    ...spec,
    /** Places on the terrace where a skywalk may dock: lot coordinates, y above the base plane, w = width of the gate. */
    skywalk: (b, rng) => plan(b, rng, o).links,
    build(b, mb, lod, rng) {
      const P = setup(b, rng),
        r = P.S('draw' + lod);
      mb.setSeed(b.seed);
      drawGround(mb, P, r, lod);
      drawPodium(mb, P, r, lod);
      if (lod < 2) drawDeck(mb, P, r, lod);
      P.T.forEach((T, i) => {
        mb.setSeed((b.seed + i * 53) & 255);
        drawTower(mb, T, lod);
      });
      mb.setSeed(b.seed);
      if (P.bridge) bridge(mb, P, lod);
    },
    far(b, rng) {
      const P = setup(b, rng),
        q = P.q,
        T = P.T,
        bx = (t, y0) => {
          const k = t.V2[0][2] === 'O' ? 0.92 : t.V2.length > 8 ? 0.86 : 1;
          return [t.x, (t.bb.z0 + t.bb.z1) / 2, wide(t.bb) * k, deep(t.bb) * k, y0, t.top + t.crown.h * 0.5];
        },
        pod = [(q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2, wide(q), deep(q), 0, P.yp];
      let B;
      if (T.length < 3) B = [pod, ...T.map((t) => bx(t, P.yp))];
      else if (T.length === 3) B = T.map((t) => bx(t, 0));
      else {
        const j = (a, c) => {
          const p = bx(a, P.yp),
            s = bx(c, P.yp),
            z0 = Math.min(p[1] - p[3] / 2, s[1] - s[3] / 2),
            z1 = Math.max(p[1] + p[3] / 2, s[1] + s[3] / 2);
          return [(p[0] + s[0]) / 2, (z0 + z1) / 2, Math.min(p[2], s[2]) * 0.9, z1 - z0, P.yp, Math.max(p[5], s[5])];
        };
        B = [pod, j(T[0], T[2]), j(T[1], T[3])];
      }
      return {
        color: T[0].glassy ? P.glass : T[0].col[0],
        roof: P.roof,
        fac: T[0].glassy ? FAR.CURTAIN : T[0].fE === 'fin' ? FAR.FINS : FAR.BALCONY,
        boxes: B,
      };
    },
  });
}
/** Sky bridges between the two towers of P.bridge = { x0, x1, z0, z1, ys: [[y0, y1]...] }. */
function bridge(mb, P, lod) {
  const { x0, x1, z0, z1, ys, hex } = P.bridge;
  for (const [a, c] of ys) {
    const n = Math.max(1, Math.round((c - a) / 3.6));
    mb.facade(x0, z1, x1, z1, a, c, M.CURTAIN_BLUE, 2.6, (c - a) / n, P.glass);
    mb.facade(x1, z0, x0, z0, a, c, M.CURTAIN_BLUE, 2.6, (c - a) / n, P.glass);
    mb.use(hex, M.METAL_PANEL).box(x0, a, z0, x1, c, z1, lod > 1 ? 'Y' : 'yY');
    if (!lod) {
      mb.use(WHITE, M.PLASTER);
      for (const y of [a - 0.02, c - 0.45])
        for (const z of [z1, z0 - 0.3]) mb.box(x0, y, z, x1, y + 0.5, z + 0.3, z === z1 ? 'yYZ' : 'yYz');
      mb.use(WARM, M.EMISSIVE, 80).box(
        x0 + 0.5,
        a - 0.06,
        (z0 + z1) / 2 - 0.2,
        x1 - 0.5,
        a - 0.06,
        (z0 + z1) / 2 + 0.2,
        'y',
      );
      railing(
        mb,
        [
          [x0, z1 - 0.2],
          [x1, z1 - 0.2],
        ],
        c,
        { kind: 'glass' },
        0,
      );
      railing(
        mb,
        [
          [x1, z0 + 0.2],
          [x0, z0 + 0.2],
        ],
        c,
        { kind: 'glass' },
        0,
      );
    }
  }
}

reg(
  'twin',
  '商场裙楼双十字塔',
  { zones: { VERTICAL: 1, RES_HIGH: 1 }, w: [54, 110], d: [32, 80], floors: [20, 60], int: [0.25, 1] },
  {},
  (P, r) => {
    const l = look(P, r),
      s = site(P),
      w = Math.min((wide(s) - 4.5) / 2, r.f(25, 31)),
      d = Math.min(deep(s), r.f(23, 29)),
      key = r.pick(['cross', 'cross', 'pin']),
      zz = () => lerp(s.z0 + d / 2, s.z1 - d / 2, r.next()),
      x = Math.min(wide(s) / 2 - w / 2, w / 2 + r.f(2.5, 7)),
      c = cxz(s)[0],
      less = r.i(0, 4);
    place(P, l, key, c - x, zz(), w, d, { less: less % 2 ? less : 0 });
    place(P, l, key, c + x, zz(), w, d, { less: less % 2 ? 0 : less });
  },
);
reg(
  'quad',
  '四塔大型屋苑',
  { zones: { VERTICAL: 1, RES_HIGH: 0.9 }, w: [72, 112], d: [55, 80], floors: [24, 56], int: [0.2, 1] },
  { nf: [2, 3] },
  (P, r) => {
    const l = look(P, r, { set: { refuge: false } }),
      s = site(P, 1.9, 2, 1.7),
      w = Math.min((wide(s) - 4.5) / 2, r.f(24, 29)),
      d = Math.min((deep(s) - 3.6) / 2, 25),
      key = r.pick(['cross', 'cross', 'aitch']),
      h = [0, r.i(0, 3), r.i(1, 6), r.i(1, 6)];
    let i = 0;
    for (const z of [s.z0 + d / 2, s.z1 - d / 2])
      for (const x of [s.x0 + w / 2, s.x1 - w / 2])
        place(P, l, key, x, z, w, d, { less: h[i++], life: l.life * 0.6, cut: 13, ac: 0.15 });
  },
);
reg(
  'wye',
  '三叉形双塔',
  { zones: { VERTICAL: 0.8, RES_HIGH: 1 }, w: [60, 110], d: [40, 80], floors: [24, 60], int: [0.35, 1] },
  { pal: [...RES, ...LUX] },
  (P, r) => {
    const l = look(P, r, { crowns: ['step', 'blade', 'frame', 'hat', 'louver'] }),
      s = site(P),
      w = Math.min((wide(s) - 2.5) / 2, 38),
      d = Math.min(deep(s), 34),
      f = r.chance(0.5),
      c = cxz(s),
      less = r.i(0, 5);
    for (const i of [0, 1])
      place(
        P,
        l,
        'wye',
        c[0] + (i ? 1 : -1) * (wide(s) / 2 - w / 2),
        lerp(s.z0 + d / 2, s.z1 - d / 2, r.next()),
        w,
        d,
        { less: i ? less : 0, plan: { flip: i ? !f : f } },
      );
  },
);
reg(
  'wall',
  '屏风式联排塔',
  { zones: { VERTICAL: 1, RES_HIGH: 0.6 }, w: [56, 112], d: [28, 64], floors: [20, 50], int: [0.1, 0.9] },
  { skin: ['ribbon', 'deck', 'panel', 'warm'] },
  (P, r) => {
    const l = look(P, r, { crowns: ['step', 'louver', 'arch', 'frame'] }),
      s = site(P, 1.8, 1.8, 1.7),
      n = wide(s) > 74 ? 3 : 2,
      w = Math.min((wide(s) - (n - 1) * 3.2) / n, 32),
      d = Math.min(deep(s), r.f(18, 25)),
      g = (wide(s) - w) / (n - 1),
      back = r.f(0, 0.5),
      m = r.i(2, 5),
      up = r.i(0, 2);
    for (const i of range(n))
      place(P, l, 'tee', s.x0 + w / 2 + i * g, lerp(s.z1 - d / 2, s.z0 + d / 2, i % 2 ? back : 0), w, d, {
        less: up === 0 ? i * 2 : up === 1 ? (i % 2) * m : (n - 1 - i) * 2,
        cut: 18,
      });
  },
);
reg(
  'solo',
  '独栋精品塔',
  { zones: { VERTICAL: 1, RES_HIGH: 1, CBD: 0.3 }, w: [34, 62], d: [29, 66], floors: [18, 60], int: [0.2, 1] },
  { pal: [...RES, ...LUX], nf: [2, 4] },
  (P, r) => {
    const l = look(P, r),
      s = site(P),
      key = r.pick(['cross', 'pin', 'notch', 'tee', 'notch']),
      w = Math.min(wide(s), r.f(23, 32)),
      d = Math.min(deep(s), key === 'tee' ? 24 : r.f(20, 29));
    place(P, l, key, lerp(s.x0 + w / 2, s.x1 - w / 2, r.next()), lerp(s.z0 + d / 2, s.z1 - d / 2, r.next()), w, d, {
      plan: { c: key === 'notch' ? r.f(2, 4) : undefined, cut: r.chance(0.5) },
    });
  },
);
reg(
  'hotel',
  '酒店写字楼中庭商场',
  { zones: { VERTICAL: 0.7, CBD: 1, RES_HIGH: 0.15 }, w: [64, 112], d: [42, 82], floors: [18, 52], int: [0.45, 1] },
  { atrium: true, pal: LUX, skin: ['glass', 'panel', 'stone', 'warm', 'diag'], nf: [3, 4] },
  (P, r) => {
    const l = look(P, r, { crowns: CROWN.office, set: { ac: 0, life: 0, refuge: false } }),
      s = site(P),
      side = P.atr > cxz(P.q)[0] ? 1 : -1,
      a = P.atrium,
      A = side > 0 ? R(s.x0, s.z0, a.x0 - 2.2, s.z1) : R(a.x1 + 2.2, s.z0, s.x1, s.z1),
      C = side > 0 ? R(a.x1 + 2.2, s.z0, s.x1, s.z1) : R(s.x0, s.z0, a.x0 - 2.2, s.z1),
      w = Math.min(wide(A), 34),
      d = Math.min(deep(A), 32),
      m = r.pick([M.CURTAIN_FINS, M.CURTAIN_GRID, M.CURTAIN_BLUE, M.CURTAIN_DIAG]);
    place(P, l, 'notch', cxz(A)[0], lerp(s.z0 + d / 2, s.z1 - d / 2, r.next()), w, d, {
      glassy: true,
      fh: 3.9,
      plan: { cut: r.chance(0.5), c: r.f(2, 4.5), s: 0 },
      fE: r.pick(['fin', 'none', 'fin']),
      pil: false,
      mats: { E: m, L: m, K: m },
      col: [P.glass, P.glass, WHITE, P.col[0]],
      finHex: WHITE,
      fd: 0.35,
      bay: 3,
    });
    const w2 = Math.min(wide(C), 20),
      d2 = Math.min(deep(C), 46),
      n = r.i(4, 14);
    place(P, l, 'slab', cxz(C)[0], cxz(s)[1], w2, d2, {
      less: n,
      fh: 3.4,
      plan: { s: w2 > 15 ? 1 : 0, e: 2 },
      fE: r.pick(['bay', 'fin', 'none']),
      fL: r.pick(['fin', 'bay', 'bal']),
      mats: { E: M.WIN_HOTEL, L: M.WIN_HOTEL, bay: M.CURTAIN_BLUE },
      crown: { k: r.pick(['louver', 'arch', 'hat']), h: r.f(4, 7) },
    });
  },
  CIVIC,
);
reg(
  'bus',
  '巴士总站上盖',
  {
    zones: { VERTICAL: 0.8, RES_HIGH: 0.6 },
    w: [58, 112],
    d: [42, 80],
    floors: [22, 52],
    int: [0.2, 0.95],
    slope: false,
  },
  { kind: 'bus', skin: ['deck', 'ribbon', 'panel', 'warm'] },
  (P, r) => {
    const l = look(P, r),
      s = site(P),
      key = r.pick(['aitch', 'cross', 'tee']),
      w = Math.min((wide(s) - 4) / 2, 29),
      d = Math.min(deep(s), key === 'tee' ? 24 : 28),
      t = r.i(0, 3);
    for (const i of [0, 1])
      place(P, l, key, i ? s.x1 - w / 2 : s.x0 + w / 2, lerp(s.z0 + d / 2, s.z1 - d / 2, r.next()), w, d, {
        less: i * t,
      });
  },
);
reg(
  'market',
  '街市上盖旧屋苑',
  { zones: { VERTICAL: 0.9, RES_HIGH: 0.25 }, w: [42, 98], d: [32, 72], floors: [16, 38], int: [0, 0.6] },
  { kind: 'market', pal: OLD, skin: ['ribbon', 'deck', 'loft', 'ribbon'], nf: [1, 2] },
  (P, r) => {
    const l = look(P, r, {
        looks: [
          { fE: 'bay', fL: 'bal', rail: 'solid' },
          { fE: 'bal', fL: 'bal', rail: 'solid' },
          { fE: 'bay', fL: 'mix', hood: true, rail: 'solid' },
        ],
        crowns: ['step', 'step', 'frame', 'arch'],
        set: { ac: 0.6, life: 0.6 },
      }),
      s = site(P),
      n = wide(s) > 48 ? 2 : 1,
      w = Math.min((wide(s) - (n - 1) * 4) / n, 32),
      d = Math.min(deep(s), 27),
      key = r.pick(['aitch', 'aitch', 'cross']);
    for (const i of range(n))
      place(
        P,
        l,
        key,
        n > 1 ? (i ? s.x1 - w / 2 : s.x0 + w / 2) : cxz(s)[0],
        lerp(s.z0 + d / 2, s.z1 - d / 2, r.next()),
        w,
        d,
        { less: i * r.i(0, 3) },
      );
  },
  ['court', 'plant', 'lawn', 'play', 'bed', 'perg', 'bed'],
);
reg(
  'gate',
  '空中连廊门形双塔',
  { zones: { VERTICAL: 0.7, CBD: 0.5, RES_HIGH: 0.5 }, w: [54, 100], d: [36, 80], floors: [24, 58], int: [0.5, 1] },
  { pal: LUX, skin: ['glass', 'warm', 'diag', 'panel'] },
  (P, r) => {
    const office = r.chance(0.5),
      l = look(P, r, { crowns: ['louver', 'glass', 'hat'], set: { ac: 0, refuge: false } }),
      s = site(P),
      g = clamp(wide(s) * 0.22, 8, 16),
      w = Math.min((wide(s) - g) / 2, 27),
      d = Math.min(deep(s), r.f(20, 30)),
      [c, cz] = cxz(s),
      z = lerp(cz, s.z0 + d / 2, r.next()),
      m = r.pick([M.CURTAIN_FINS, M.CURTAIN_GRID, M.CURTAIN_BLUE]),
      o = office
        ? {
            glassy: true,
            fh: 3.9,
            fE: 'fin',
            fL: 'none',
            pil: false,
            mats: { E: m, L: m },
            col: [P.glass, P.glass, WHITE, P.col[0]],
            finHex: WHITE,
            bay: 3,
          }
        : { fL: 'none', pil: false };
    const x = g / 2 + w / 2;
    const A = place(P, l, 'slab', c - x, z, w, d, { ...o, plan: { s: office ? 1 : 2, e: 0 } }),
      B = place(P, l, 'slab', c + x, z, w, d, { ...o, plan: { s: office ? 1 : 2, e: 0 } });
    const y = (k) => A.y0 + k * A.fh,
      k = r.i(2, 4),
      ys = [[y(A.n - k), y(A.n) - 0.3]];
    if (A.n > 26) {
      const j = Math.round(A.n * r.f(0.4, 0.6));
      ys.push([y(j), y(j + 1)]);
    }
    P.bridge = { x0: A.bb.x1, x1: B.bb.x0, z0: z - d * 0.3, z1: z + d * 0.3, ys, hex: P.col[1] };
  },
  CIVIC,
);
reg(
  'canyon',
  '退台绿坡商场塔',
  { zones: { VERTICAL: 0.6, CBD: 0.4, RES_HIGH: 0.6 }, w: [50, 110], d: [48, 82], floors: [20, 56], int: [0.45, 1] },
  { step: 4.6, pal: LUX, nf: [3, 4], skin: ['glass', 'warm'] },
  (P, r) => {
    const l = look(P, r, { crowns: ['hat', 'louver', 'glass', 'blade', 'step'], set: { ac: 0, refuge: false } }),
      s = site(P, 2, 2, 1.8),
      two = wide(s) > 58,
      w = two ? Math.min((wide(s) - 6) / 2, 30) : Math.min(wide(s), 36),
      d = Math.min(deep(s), 28),
      m = r.pick([M.CURTAIN_GRID, M.WIN_HOTEL, M.CURTAIN_WARM]),
      pw = r.f(0.72, 1);
    for (const i of range(two ? 2 : 1))
      place(
        P,
        l,
        'oval',
        two ? (i ? s.x1 - w / 2 : s.x0 + w / 2) : lerp(s.x0 + w / 2, s.x1 - w / 2, r.next()),
        lerp(s.z0 + d / 2, s.z1 - d / 2, r.next()),
        w,
        d,
        {
          glassy: m !== M.WIN_HOTEL,
          rings: r.f(0.6, 1.1),
          less: i * r.i(1, 8),
          plan: { pow: pw, n: 24 },
          mats: { O: m },
          col: [m === M.CURTAIN_GRID ? P.glass : P.col[0], P.col[1], WHITE, P.col[3]],
          pil: false,
        },
      );
  },
  ['pool', 'club', 'lawn', 'plant', 'perg', 'bed', 'bed'],
);
reg(
  'drum',
  '圆角商场混合塔',
  { zones: { VERTICAL: 1, CBD: 0.6, RES_HIGH: 0.4 }, w: [40, 104], d: [36, 82], floors: [18, 56], int: [0.3, 1] },
  { round: 13, skin: ['glass', 'panel', 'warm', 'deck', 'diag'], nf: [2, 4], pal: [...RES, ...LUX] },
  (P, r) => {
    const l = look(P, r),
      s = site(P),
      two = wide(s) > 54,
      left = P.rc.includes('fl') ? 1 : 0,
      w = two ? Math.min((wide(s) - 5) / 2, 30) : Math.min(wide(s), 32),
      d = Math.min(deep(s) - 1, 28),
      m = r.pick([M.CURTAIN_FINS, M.CURTAIN_GRID, M.CURTAIN_BLUE]),
      nx = [s.x0 + w / 2, s.x1 - w / 2],
      n2 = Math.max(2, Math.min(r.i(5, 9), Math.round(((P.H - P.yp) / 3.8) * 0.3)));
    place(P, l, 'notch', nx[left], s.z0 + d / 2, w, d, {
      glassy: true,
      fh: 3.8,
      fE: 'fin',
      pil: false,
      ac: 0,
      refuge: false,
      mats: { E: m, K: m },
      col: [P.glass, P.glass, WHITE, P.col[0]],
      finHex: WHITE,
      crown: { k: r.pick(CROWN.office), h: r.f(5, 10) },
      plan: { cut: r.chance(0.6), c: r.f(2.5, 5), s: 0 },
      next: { plan: PLAN.notch(w * 0.8, d * 0.8, { c: 2.4, cut: true, s: 0 }), n: n2 },
      less: n2,
    });
    if (two)
      place(P, l, r.pick(['cross', 'pin', 'slab']), nx[1 - left], s.z0 + d / 2, Math.min(w, 28), d, {
        less: r.i(2, 9),
      });
  },
  CIVIC,
  2,
);
reg(
  'shaft',
  '写字楼商场综合体',
  { zones: { CBD: 1, VERTICAL: 0.5 }, w: [40, 96], d: [34, 82], floors: [20, 60], int: [0.45, 1] },
  { kind: 'office', skin: ['glass', 'diag', 'stone', 'panel'], pal: LUX, nf: [2, 4] },
  (P, r) => {
    const l = look(P, r, { crowns: CROWN.office }),
      s = site(P, 2, 2.2, 1.9),
      w = Math.min(wide(s), r.f(28, 38)),
      d = Math.min(deep(s), r.f(24, 34)),
      m = r.pick([M.CURTAIN_FINS, M.CURTAIN_GRID, M.CURTAIN_BLUE, M.CURTAIN_WARM]),
      wing = wide(s) - w > 17,
      x = wing ? (r.chance(0.5) ? s.x0 + w / 2 : s.x1 - w / 2) : cxz(s)[0],
      o = { cut: r.chance(0.5), c: r.f(1.6, 4), s: 1 },
      n2 = Math.min(r.i(6, 12), Math.round(((P.H - P.yp) / 3.9) * 0.35)),
      tops = r.chance(0.6) && n2 > 2;
    place(P, l, 'notch', x, lerp(s.z0 + d / 2, s.z1 - d / 2, r.next()), w, d, {
      glassy: m !== M.CURTAIN_WARM,
      fh: 3.9,
      fE: 'fin',
      bay: r.pick([1.8, 3, 4.5]),
      fd: r.f(0.3, 0.6),
      pil: false,
      ac: 0,
      life: 0,
      sw: 2.2,
      sd: 1.2,
      refuge: false,
      mats: { E: m, K: m, S: M.CURTAIN_BLUE },
      col: [m === M.CURTAIN_WARM ? P.col[0] : P.glass, mixHex(P.glass, 0x5e8fc2, 0.3), WHITE, P.col[1]],
      finHex: r.pick([WHITE, P.col[3], 0xc9d6e2]),
      plan: o,
      next: tops ? { plan: PLAN.notch(w * 0.84, d * 0.84, { ...o }), n: n2 } : undefined,
      less: tops ? n2 : 0,
    });
    if (wing) {
      const w2 = Math.min(wide(s) - w - 4, 24),
        d2 = Math.min(deep(s), 26);
      place(P, l, 'slab', x < cxz(s)[0] ? s.x1 - w2 / 2 : s.x0 + w2 / 2, s.z0 + d2 / 2, w2, d2, {
        n: Math.max(6, Math.round((P.T[0].n * 3.9 * r.f(0.35, 0.6)) / 3.4)),
        fh: 3.4,
        plan: { s: 1, e: 1 },
        refuge: false,
        crown: { k: r.pick(['louver', 'arch', 'step']), h: r.f(4, 6) },
      });
    }
  },
  CIVIC,
);
reg(
  'classic',
  '古典拱廊屋苑',
  { zones: { VERTICAL: 0.6, RES_HIGH: 0.9 }, w: [44, 100], d: [32, 78], floors: [20, 50], int: [0.4, 1] },
  {
    skin: ['stone'],
    pal: [
      [0xf4e9d6, 0xd9b48c, 0xf8f2e4, 0xb98a5e],
      [0xf1efe6, 0xc9b8a0, 0xf8f6ee, 0xa9826a],
      [0xf0dccb, 0xd09a7c, 0xf8efe2, 0xa8604e],
      [0xe9ecea, 0xa9bdc4, 0xf6f6f0, 0x7f98a8],
    ],
    nf: [2, 3],
  },
  (P, r) => {
    const l = look(P, r, {
        looks: [
          { fE: 'bay', fL: 'mix', hood: true },
          { fE: 'bal', fL: 'bay', hood: true },
        ],
        crowns: ['pyr'],
        set: { edge: 'cornice' },
      }),
      s = site(P),
      n = wide(s) > 50 ? 2 : 1,
      w = Math.min((wide(s) - (n - 1) * 4.5) / n, 30),
      d = Math.min(deep(s), 28),
      key = r.pick(['notch', 'cross', 'notch']),
      z = r.next();
    l.crown.h = r.f(9, 15);
    for (const i of range(n))
      place(
        P,
        l,
        key,
        n > 1 ? (i ? s.x1 - w / 2 : s.x0 + w / 2) : cxz(s)[0],
        lerp(s.z0 + d / 2, s.z1 - d / 2, z),
        w,
        d,
        { plan: key === 'notch' ? { c: 3, s: 1 } : {} },
      );
  },
  ['pool', 'club', 'lawn', 'pond', 'plant', 'perg', 'bed', 'lawn'],
);
reg(
  'trio',
  '高低三塔',
  { zones: { VERTICAL: 0.8, RES_HIGH: 0.8 }, w: [72, 112], d: [46, 82], floors: [26, 60], int: [0.35, 1] },
  { pal: [...RES, ...LUX], both: true, round: 9 },
  (P, r) => {
    const l = look(P, r),
      s = site(P),
      w = Math.min((wide(s) - 7) / 3, 29),
      d = Math.min(deep(s), 27),
      key = r.pick(['pin', 'cross', 'wye']),
      o = r.shuffle([0, r.i(4, 8), r.i(9, 15)]),
      z = [0, 1, 0].map((v) => lerp(s.z0 + d / 2, s.z1 - d / 2, r.chance(0.5) ? v : r.next()));
    for (const i of [0, 1, 2])
      place(P, l, key, lerp(s.x0 + w / 2, s.x1 - w / 2, i / 2), z[i], w, d, {
        cut: 16,
        less: o[i],
        plan: { flip: i % 2 === 0 },
      });
  },
);
export const archetypes = list;
archetypes.forEach(fitFar); // far boxes follow the mesh of lod 2
