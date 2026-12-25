// Prosperous and unusual houses: architect cubes, concrete courtyards, pool villas, timber and glass, Mediterranean, English and French styles, town house rows,
// and (style 'garden') the deep front garden villas of 田园台.
//
// How a house is made. plan(b, rng) decides everything and returns { m, vols, roof, ... }; far(), lod 2, 1 and 0 all start from the same plan.
//  - DESIGN COORDINATES: the car and drive are on the left (x < 0), the house stands towards the right. m = -1 mirrors the whole design. House.q / x / on() convert.
//  - vols: boxes { x0,z0,x1,z1,y0,y1, hex, mat, base, roof } that may touch and overlap in plan; massing() keeps the visible walls. base { h, hex, mat }: other material at the foot.
//    roof.k: flat (edge) | slab (over, th) | gable (axis, rise, over) | hip | shed (high, rise) | mansard | cone | none.   shape: 'oct' (octagonal tower) or round: radius (one round front corner).
//  - House.on(vol, side, (w) => ...) works on one wall. w.win / door / put keep a list of what hangs there, so windows never collide with each other, with a wing or a porch.
//  - House.site() lays out the ground: drive (at street level when the lot lies higher), gate, path, fences, gate posts. House.plants() fills what is left with trees and shrubs.
import { fitHouse } from './farhouse.js';
import { lotLife } from './houses_walls.js';
import { M, FAR } from '../../core/matids.js';
import { Rng, hashN } from '../../core/rng.js';
import { mixHex, lump } from '../../core/plantkit.js';
import {
  onWall,
  onSide,
  at,
  beam,
  strip,
  hollow,
  outline,
  yards,
  lotBase,
  fence,
  gate,
  carport,
  plantBed,
  yardTree,
  prop,
  windowGeo,
  bayWindow as bayKit,
  door,
  entrance,
  awning,
  sash,
  balcony,
  railing,
  laundryFrame,
  acUnit,
  meterBoxes,
  pipeRun,
  cableBox,
  vent,
  lampWall,
  ivy,
  bands,
  parapet,
  gableRoof as gableTop,
  hipRoof,
  mansard,
  leanTo,
  chimney,
  dormer,
  antenna,
  dish,
  skylight,
  solarArray,
  roofClutter,
  cafeTables,
  planterPot,
  gardenShed,
  massing,
  roundedCorner,
  vary,
} from '../../core/buildkit.js';
export const family = 'houses_modern';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t,
  TAU = Math.PI * 2,
  MIR = { l: 'r', r: 'l', f: 'f', b: 'b' };
const WHITE = [0xf6f3ec, 0xf1eee6, 0xeef1f2, 0xf3eadb, 0xe9eef1],
  WOOD = [0xb98a5e, 0xc79a6c, 0xa87650, 0xd3ae82, 0x9f7a56],
  DARK = [0x6b7787, 0x5f6f88, 0x7f8c98, 0x6d6a72, 0x5d7480],
  CONC = [0xcbd3da, 0xc6ccd0, 0xd3d4d2, 0xbcc6cf];
const BRICK = [0xc8705a, 0xb9695a, 0xd98b66, 0xc98468, 0xd8a888],
  STONE = [0xd9cdb8, 0xcfc6b4, 0xe2d6c0, 0xc4c6c2],
  STUCCO = [0xf4e3c4, 0xf2d2b0, 0xf0c9a8, 0xf6ecd8, 0xefc7b2, 0xf3ddb0, 0xf1e2d6],
  CLAY = [0xc8694f, 0xb5614c, 0xd07f5c, 0xbf7656];
const SLATE = [0x5f6f88, 0x5a6a7e, 0x6e8a78, 0x7a6a78, 0x4f6a72, 0x6b7787],
  TRIM = [0xf6f4ee, 0xf2ebdc, 0xe9ecee],
  ACC = [0x7fa8d0, 0xe59a78, 0xf0c878, 0x86b8a0, 0x8f9cc8, 0xe0a0b0, 0x7fbcc0],
  FLOWER = [0xf2a9c0, 0xf7e07a, 0xe5836a, 0xc9a4e0, 0xfafaf5];
const SHUT = [0x5f8a78, 0x5f7fa6, 0x8c5f4e, 0x7f93a8, 0x6e8a78, 0xb5745c];

// ------------------------------------------------------------------------------------------------ plan helpers
const site = (b) => {
  const H = Math.max(0, -(b.front || 0));
  return { X: b.w / 2, Z: b.d / 2, H, step: H > 0.3 ? (Math.ceil(H / 0.175) - 1) * 0.24 + 0.35 : 0 };
};
/** Where the main body stands: q (design box), f (front yard), car { x0, x1, depth } or null. W, D = [min, max] of the body, fy = front yard as a share of the depth, car = chance of a parking place. */
function room(b, r, { W, D, fy = [0.14, 0.28], gap = 0.95, back = 1.3, car = 0.85 }) {
  const { X, Z, H, step } = site(b),
    kF = r.next(),
    kW = r.next(),
    kB = r.next(),
    kC = r.next() < car,
    sm = b.w < 9.5 ? 0.75 : b.w < 13 ? gap : gap + 0.35;
  const w = clamp(Math.min(W[1], b.w - 2 * sm) * (1 - 0.1 * kW), Math.min(W[0], b.w - 2 * sm), W[1]),
    left = b.w - sm - w;
  let f = Math.max(1.6, step + 0.7, b.d * lerp(fy[0], fy[1], kF));
  const wide = left >= 3.5;
  if (kC && !wide && b.d - 5.8 - back >= D[0]) f = Math.max(f, 5.8);
  f = Math.min(f, b.d - back - D[0]);
  const d = Math.min(D[1], b.d - f - back);
  f += Math.max(0, b.d - f - back - d) * (0.2 + 0.4 * kB);
  const x1 = X - sm - Math.max(0, left - 6.6) * 0.5,
    q = { x0: x1 - w, x1, z1: Z - f, z0: Z - f - d },
    has = kC && (wide || f >= 5.75),
    two = q.x0 + X > 6.3 && b.d > 13;
  return {
    X,
    Z,
    H,
    step,
    q,
    f,
    w,
    d,
    car: has ? { x0: -X + 0.45, x1: -X + (two ? 5.6 : 3.25), depth: 5.3, n: two ? 2 : 1 } : null,
  };
}
const vol = (q, y0, y1, o) => ({ x0: q.x0, z0: q.z0, x1: q.x1, z1: q.z1, y0, y1, ...o });
const grow = (q, l, r, b, f) => ({ x0: q.x0 - l, x1: q.x1 + r, z0: q.z0 - b, z1: q.z1 + f });

// ------------------------------------------------------------------------------------------------ one wall
/** Height of the roof of v above its walls, d metres inside its edge; X: seen from the front or back. */
function roofAt(v, X, d) {
  const o = v.roof;
  if (!o?.rise) return 0;
  const w = v.x1 - v.x0,
    l = v.z1 - v.z0;
  if (o.k === 'cone' || o.k === 'shed' || (o.k === 'gable' && (o.axis === 'x') !== X)) return o.rise;
  return Math.min(o.rise, (d * o.rise) / ((o.k === 'hip' ? Math.min(w, l) : X ? l : w) / 2)) + 0.25;
}
class Wall {
  constructor(h, Q, S, L, v, s) {
    const X = S === 'f' || S === 'b';
    Object.assign(this, { h, mb: h.mb, lod: h.lod, L, v, s, X, top: v.y1 });
    this.inv = S === 'r' || S === 'b';
    this.o = { f: Q.x0, r: Q.z1, b: Q.x1, l: Q.z0 }[S];
    const p = { f: Q.z1, r: Q.x1, b: Q.z0, l: Q.x0 }[S],
      out = S === 'f' || S === 'r';
    const key = S + p.toFixed(2);
    this.used = h.used.get(key) || [];
    h.used.set(key, this.used);
    this.hid = h.V.filter(
      (o) =>
        o !== Q &&
        (out
          ? o[X ? 'z0' : 'x0'] < p + 0.45 && o[X ? 'z1' : 'x1'] > p + 0.02
          : o[X ? 'z1' : 'x1'] > p - 0.45 && o[X ? 'z0' : 'x0'] < p - 0.02),
    ).map((o) => [
      o[X ? 'x0' : 'z0'],
      o[X ? 'x1' : 'z1'],
      o.y0,
      o.y1 + roofAt(o.v, X, out ? o[X ? 'z1' : 'x1'] - p : p - o[X ? 'z0' : 'x0']),
    ]);
  }
  /** Design coordinate along the wall (x for front and back, z for the sides) to wall coordinate. */
  c(u) {
    const a = this.X ? this.h.m * u : u;
    return this.inv ? this.o - a : a - this.o;
  }
  /** Rectangle x0..x1, y0..y1 in wall coordinates: inside the wall and free? */
  free(x0, x1, y0, y1, e = 0.1) {
    if (x0 < 0.12 || x1 > this.L - 0.12 || y0 < this.v.y0 || y1 > this.top - 0.05) return false;
    const a = this.inv ? this.o - x1 : this.o + x0,
      c = this.inv ? this.o - x0 : this.o + x1,
      hit = (q) => q[0] < c + e && q[1] > a - e && q[2] < y1 + e && q[3] > y0 - e;
    return !this.used.some(hit) && !this.hid.some(hit);
  }
  claim(x0, x1, y0, y1) {
    this.used.push(this.inv ? [this.o - x1, this.o - x0, y0, y1] : [this.o + x0, this.o + x1, y0, y1]);
    return this;
  }
  /** Takes the place if it is free and runs fn(x centre). */
  put(x, y, w, h, fn, e) {
    if (!this.free(x - w / 2, x + w / 2, y, y + h, e)) return false;
    this.claim(x - w / 2, x + w / 2, y, y + h);
    fn(x);
    return true;
  }
  /** Window with sill at y, centre at wall coordinate x. */
  win(x, y, w, h, o = {}) {
    const t = o.trim !== undefined ? 0.14 : 0.02,
      s = t + (o.shutters !== undefined ? Math.min(0.55, w * 0.42) + 0.05 : 0.06),
      lo = t + (o.sill === false ? 0 : 0.09) + (o.flowers ? 0.3 : 0),
      hi = t + (o.hood ? 0.22 : 0);
    if (!this.free(x - w / 2 - s, x + w / 2 + s, y - Math.min(lo, y - this.v.y0), y + h + hi, 0.03)) return false;
    this.claim(x - w / 2 - s, x + w / 2 + s, y - lo, y + h + hi);
    windowGeo(this.mb, x, y, 0, w, h, o, this.lod);
    return true;
  }
  /** n windows spread over a..b (wall coordinates). */
  row(n, y, w, h, o, a = 0, b = this.L) {
    for (let i = 0; i < n; i++) this.win(lerp(a, b, (i + 0.5) / n), y, w, h, o);
    return this;
  }
  /** Windows of mixed sizes on a 0.3 m grid: the loose pattern of architects' houses. */
  loose(r, n, y0, y1, o, sizes = SIZES) {
    const q = new Rng(r.uint());
    for (let i = 0, t = 0; i < n && t < n * 9; t++) {
      const [w, h] = q.pick(sizes),
        x = Math.round(q.f(w / 2 + 0.4, this.L - w / 2 - 0.4) / 0.3) * 0.3,
        y = y0 + 0.3 + Math.round(q.next() * Math.max(0, (y1 - y0 - h - 0.6) / 0.3)) * 0.3;
      if (
        h < y1 - y0 - 0.4 &&
        this.free(x - w / 2 - 0.35, x + w / 2 + 0.35, Math.max(this.v.y0 + 0.02, y - 0.3), y + h + 0.3) &&
        this.win(x, y, w, h, { nx: w > 1.7 ? 2 : 1, kind: 'fixed', ...o })
      )
        i++;
    }
    return this;
  }
  /** Flat bar on the wall between two corners, broken by everything that is already there. */
  bar(x0, y0, x1, y1, hex, d = 0.04, mat = M.WOOD) {
    if (this.lod) return;
    const v = y1 - y0 > x1 - x0,
      A = this.inv ? (x) => this.o - x : (x) => this.o + x,
      cut = [];
    for (const q of [...this.used, ...this.hid]) {
      const a = Math.min(A(0) < A(1) ? q[0] - this.o : this.o - q[1], 1e9),
        b = A(0) < A(1) ? q[1] - this.o : this.o - q[0];
      if (a < x1 && b > x0 && q[2] < y1 && q[3] > y0) cut.push(v ? [q[2], q[3]] : [a, b]);
    }
    cut.sort((p, q) => p[0] - q[0]);
    let s = v ? y0 : x0;
    const e = v ? y1 : x1,
      put = (a, b) => {
        if (b - a > 0.12) {
          if (v) this.mb.use(hex, mat).box(x0, a, 0, x1, b, d, 'xXyYZ');
          else this.mb.use(hex, mat).box(a, y0, 0, b, y1, d, 'xXyYZ');
        }
      };
    for (const [a, b] of cut) {
      put(s, a);
      s = Math.max(s, b);
    }
    put(s, e);
  }
}
const SIZES = [
  [0.75, 0.75],
  [1.2, 1.2],
  [1.5, 1.8],
  [0.6, 1.8],
  [2.4, 0.6],
  [2.1, 1.5],
  [0.9, 1.5],
  [1.8, 0.75],
];

// ------------------------------------------------------------------------------------------------ the house
class House {
  constructor(b, mb, lod, P) {
    const s = site(b);
    Object.assign(this, { b, mb, lod, P, m: P.m, X: s.X, Z: s.Z, H: s.H, used: new Map(), occ: [] });
  }
  q(r) {
    return this.m > 0 ? r : { ...r, x0: -r.x1, x1: -r.x0 };
  }
  x(v) {
    return this.m * v;
  }
  /** Walls and roofs of all volumes. */
  shell() {
    const { mb, lod, b } = this;
    this.V = this.P.vols.map((v) => ({ ...this.q(v), y0: lod > 1 && !v.y0 ? -b.drop : v.y0, v }));
    massing(this.V);
    for (const q of this.V) {
      const v = q.v,
        mat = v.mat ?? M.PLASTER;
      if (v.shape || v.round) {
        const p = this.outline(q);
        if (lod < 2) {
          mb.use(v.hex, mat).prism(p, q.y0, v.y1, { top: false });
        } else mb.prism(p, q.y0, v.y1, { top: false, sideMat: M.WIN_DOUBLE, sideHex: v.hex, bay: 2.4, floorH: 3 });
      } else
        for (const w of q.walls) {
          const L = Math.abs(w.x1 - w.x0) + Math.abs(w.z1 - w.z0);
          if (lod > 1) {
            if (L > 1.6 && w.y1 - w.y0 > 2 && !v.blind) {
              mb.facade(
                w.x0,
                w.z0,
                w.x1,
                w.z1,
                w.y0,
                w.y1,
                w.side === 'f' || w.side === 'b' ? M.WIN_DOUBLE : M.WIN_SMALL,
                2.7,
                3,
                v.hex,
              );
              continue;
            }
            mb.use(v.hex, mat);
            onWall(mb, w.x0, w.z0, w.x1, w.z1, (l) => mb.box(0, w.y0, 0, l, w.y1, 0, 'Z'));
            continue;
          }
          const t = v.base ? clamp(v.base.h, w.y0, w.y1) : w.y0;
          if (t > w.y0 + 1e-3) this.sheet(w, w.y0, t, v.base.hex, v.base.mat ?? mat, v.base.rot);
          if (w.y1 > t + 1e-3) this.sheet(w, t, w.y1, v.hex, mat, v.rot);
        }
      this.roof(q, v, v.roof || { k: 'flat' });
    }
    for (const v of this.P.caps || []) this.roof({ ...this.q(v), v, roofs: [], gates: [] }, v, v.roof);
  }
  /** Plain wall piece with uv in metres; rot: boards run horizontally. */
  sheet(w, y0, y1, hex, mat, rot) {
    const { mb } = this;
    mb.use(hex, mat);
    onWall(mb, w.x0, w.z0, w.x1, w.z1, (L) =>
      mb.quad(
        [0, y0, 0],
        [L, y0, 0],
        [L, y1, 0],
        [0, y1, 0],
        rot
          ? [
              [y0, 0],
              [y0, L],
              [y1, L],
              [y1, 0],
            ]
          : [
              [0, y0],
              [L, y0],
              [L, y1],
              [0, y1],
            ],
      ),
    );
  }
  outline(q) {
    const v = q.v;
    if (v.shape) {
      const x = (q.x0 + q.x1) / 2,
        z = (q.z0 + q.z1) / 2,
        R = (q.x1 - q.x0) / 2 / Math.cos(Math.PI / 8);
      return Array.from({ length: 8 }, (_, i) => [
        x + R * Math.cos(((i + 0.5) * TAU) / 8),
        z + R * Math.sin(((i + 0.5) * TAU) / 8),
      ]);
    }
    return roundedCorner(
      q,
      v.round,
      this.m > 0 || v.corner.length > 2 ? v.corner : v.corner === 'fl' ? 'fr' : 'fl',
      this.lod > 1 ? 3 : this.lod ? 5 : 10,
    );
  }
  roof(q, v, o) {
    const { mb, lod } = this,
      y = v.y1,
      hex = o.hex ?? this.P.roof,
      B = [q.x0, q.z0, q.x1, q.z1],
      lap =
        Math.min(this.b.w / 2 - Math.max(-q.x0, q.x1), this.b.d / 2 - Math.max(-q.z0, q.z1)) -
        0.002 -
        (this.b.seed % 7) * 0.004,
      g = { hex, over: Math.min(o.over ?? 0.5, Math.max(0.16, lap)), mat: o.mat ?? M.ROOF_TILE }; // eaves end at the border of the lot, never inside those of the neighbour
    if (o.k === 'none') return;
    if (o.k === 'flat') {
      if (v.shape || v.round) {
        parapet(mb, this.outline(q), y, { hex: v.hex, mat: v.mat, roof: hex, kind: 'coping', h: 0.5, ...o.edge }, lod);
        return;
      }
      mb.use(hex, o.mat ?? M.ROOF_FLAT);
      for (const t of q.roofs) mb.box(t.x0, y, t.z0, t.x1, y, t.z1, 'Y');
      if (o.edge !== false && lod < 2)
        parapet(
          mb,
          q,
          y,
          { hex: v.hex, mat: v.mat, kind: 'coping', h: 0.45, ...o.edge, gates: q.gates, surface: false },
          lod,
        );
    } else if (o.k === 'slab') {
      const e = o.over ?? 0.4,
        t = o.th ?? 0.28;
      mb.use(o.rim ?? 0xf4f2ec, M.PLASTER).box(
        q.x0 - e,
        y,
        q.z0 - e,
        q.x1 + e,
        y + t,
        q.z1 + e,
        lod > 1 ? 'xXzZ' : 'xXyzZ',
      );
      mb.use(hex, M.ROOF_FLAT).box(q.x0 - e, y + t, q.z0 - e, q.x1 + e, y + t, q.z1 + e, 'Y');
    } else if (o.k === 'gable')
      gableRoof(
        mb,
        ...B,
        y,
        o.rise,
        {
          ...g,
          axis: o.axis,
          gable: o.gable ?? v.hex,
          gableMat: o.gableMat ?? v.mat ?? M.PLASTER,
          ridge: o.ridge,
          rafters: o.rafters,
          ornament: o.ornament,
        },
        lod,
      );
    else if (o.k === 'hip') {
      const X = q.x1 - q.x0 >= q.z1 - q.z0,
        e = Math.min(q.x1 - q.x0, q.z1 - q.z0) / 2,
        E = X ? [q.x0 + e, q.x1 - e] : [q.z0 + e, q.z1 - e],
        K = X ? ['x0', 'x1'] : ['z0', 'z1'];
      hipRoof(
        mb,
        ...B,
        y,
        o.rise,
        {
          ...g,
          ridge: o.ridge,
          cut: this.V.some((w) => E.some((u) => K.some((k) => Math.abs(w[k] - u) < 0.014)))
            ? 0.04
            : 0 /* end of the ridge not in the plane of a wall */,
        },
        lod,
      );
    } else if (o.k === 'mansard')
      mansard(
        mb,
        ...B,
        y,
        { h: o.h, inset: o.inset, hex, dormers: o.dormers, wall: o.wall ?? v.hex, cornice: true },
        lod,
      );
    else if (o.k === 'shed')
      leanTo(
        mb,
        ...B,
        y,
        {
          rise: o.rise,
          high: this.m < 0 ? MIR[o.high] : o.high,
          over: o.over ?? 0.35,
          hex,
          mat: o.mat ?? M.ROOF_METAL,
          wall: v.hex,
          wallMat: v.mat ?? M.PLASTER,
        },
        lod,
      );
    else if (o.k === 'cone') {
      const e = lod > 1 ? 0 : 0.3,
        x = (q.x0 + q.x1) / 2,
        z = (q.z0 + q.z1) / 2,
        p = this.outline(q).map(([a, c]) => [
          x + (a - x) * (1 + e / ((q.x1 - q.x0) / 2)),
          z + (c - z) * (1 + e / ((q.x1 - q.x0) / 2)),
        ]);
      mb.use(hex, M.ROOF_SHINGLE);
      for (let i = 0; i < 8; i++) {
        const a = p[i],
          c = p[(i + 1) % 8];
        mb.tri([c[0], y, c[1]], [a[0], y, a[1]], [x, y + o.rise, z]);
      }
      if (e) {
        mb.use(v.hex, M.PLASTER).poly(p, y - 0.02, false);
        if (!lod) mb.use(0xb9c4cc, M.PLAIN).cyl(x, y + o.rise - 0.15, z, 0.05, 1.1, 5, { r1: 0.01 });
      }
    }
  }
  /** Porch roof of lod 2: the slab only (the columns are thinner than a pixel). */
  farPorch(x0, x1, z0, z1, y, hex, roof) {
    if (this.lod < 2) return;
    this.mb.use(hex, M.PLASTER);
    this.box(x0 - 0.14, y, z0, x1 + 0.14, y + 0.2, z1 + 0.12, 'xXZ');
    this.mb.use(roof, M.ROOF_FLAT);
    this.box(x0 - 0.14, y, z0, x1 + 0.14, y + 0.2, z1 + 0.12, 'Y');
  }
  on(v, s, fn) {
    const Q = this.V.find((q) => q.v === v),
      S = this.m < 0 ? MIR[s] : s;
    return onSide(this.mb, Q, S, (L) => fn(new Wall(this, Q, S, L, v, s)));
  }
  /** Box in design coordinates. */
  box(x0, y0, z0, x1, y1, z1, faces) {
    if (this.m < 0) {
      [x0, x1] = [-x1, -x0];
      faces = faces?.replace(/[xX]/g, (c) => (c === 'x' ? 'X' : 'x'));
    }
    this.mb.box(x0, y0, z0, x1, y1, z1, faces);
    return this;
  }
  /** Underside of a cantilever. */
  under(x0, z0, x1, z1, y, hex = 0xe9e6de, mat = M.PLASTER) {
    if (this.lod < 2 && x1 - x0 > 0.02 && z1 - z0 > 0.02) {
      this.mb.use(hex, mat);
      this.box(x0, y, z0, x1, y, z1, 'y');
    }
    return this;
  }
  path(pts) {
    return this.m > 0 ? pts : pts.map(([x, z]) => [-x, z]).reverse();
  }
  rail(pts, y, o) {
    railing(this.mb, this.path(pts), y, o, this.lod);
    return this;
  }
  /** Panel lying on a roof slope of volume v above wall side s: along the wall u0..u1 (wall coordinates), s0..s1 = plan distance from the wall. */
  onSlope(v, s, u0, u1, s0, s1, lift = 0.09, hex = 0x4f78b0, mat = M.SOLAR) {
    if (this.lod > 1) return;
    const o = v.roof,
      X = s === 'f' || s === 'b',
      half = (X ? v.z1 - v.z0 : v.x1 - v.x0) / (o.k === 'shed' ? 1 : 2),
      k = o.rise / half,
      t = (o.k === 'shed' ? 0.14 : 0.16) + v.y1;
    this.on(v, s, () => {
      const { mb } = this,
        P = (u, d, e) => [u, t + d * k + e, -d],
        A = [
          [u0, s0],
          [u1, s0],
          [u1, s1],
          [u0, s1],
        ];
      mb.use(hex, mat).quad(...A.map(([u, d]) => P(u, d, this.lod ? 0.12 : lift)));
      if (!this.lod) {
        mb.use(0xdfe5ea, M.PLAIN);
        A.forEach((a, i) => {
          const c = A[(i + 1) % 4];
          mb.quad(P(...a, -0.02), P(...c, -0.02), P(...c, lift), P(...a, lift));
        });
      }
    });
  }
  /**
   * Ground, access, fences. o: ground / hex (YARD kind of the base), gate { x, w }, door [x, z] the path leads to, path (YARD kind), car (from room()), drive (YARD kind), areas (design boxes with kind),
   * front { kind, h, hex, cap } | null, side { kind, h, hex } | null, posts { hex, mat, h, lamp, ball, w }, leaf (gate leaf kind), leafHex, slide (chance made by the caller: car gate).
   */
  site(o, r) {
    const { mb, lod, b, X, Z, H } = this,
      q = new Rng(r.uint()),
      low = H > 0.3,
      room = Math.max(0.9, Math.min(Math.max(1.8, site(b).step), Z - o.door[1] - 1)),
      g = o.gate,
      w = g.w ?? 1.5,
      car = o.car,
      e = 0.2 + (b.seed % 8) * 0.015,
      want = [{ ...this.q({ x0: g.x - w / 2, x1: g.x + w / 2 }), kind: 'steps', maxDepth: room }];
    for (const x of o.gates || [])
      want.push({ ...this.q({ x0: x - w / 2, x1: x + w / 2 }), kind: 'steps', maxDepth: room });
    const cars = (car ? [].concat(car) : []).filter(
      (c) => !(low && o.door[1] > Z - c.depth - 1.3 && o.door[0] > c.x0 - 0.7 && o.door[0] < c.x1 + 0.7),
    );
    /* no sunken bay under the front door */ for (const c of cars)
      want.push({ ...this.q(c), kind: low ? 'sunk' : 'none', depth: c.depth });
    const A = [...(o.areas || [])];
    for (const c of cars)
      A.push({ x0: c.x0, x1: c.x1, z0: Z - (c.pad ?? c.depth), z1: Z, kind: o.drive || 'concrete', hex: o.driveHex });
    const [dx, dz] = o.door,
      p = o.path || 'stone';
    for (const x of [g.x, ...(o.gates || [])])
      A.push({ x0: x - w / 2, x1: x + w / 2, z0: dz, z1: Z, kind: p, hex: o.pathHex });
    if (Math.abs(dx - g.x) > 0.3)
      A.push({
        x0: Math.min(dx - w / 2, g.x - w / 2),
        x1: Math.max(dx + w / 2, g.x + w / 2),
        z0: dz,
        z1: dz + 1.3,
        kind: p,
        hex: o.pathHex,
      });
    this.occ.push(...A.slice(o.areas?.length || 0));
    for (const a of o.areas || []) if (!a.soft) this.occ.push(a);
    for (const v of this.V) if (v.v.y0 < 3) this.occ.push({ x0: v.v.x0, x1: v.v.x1, z0: v.v.z0, z1: v.v.z1 });
    const lot = lotLife(b, mb, lod, {
      kind: o.ground || 'grass',
      hex: o.hex,
      wall: o.wall,
      wallMat: o.wallMat,
      yards: A.map((a) => this.q(a)),
      footprint: this.V.filter((v) => v.v.y0 <= 0 && !v.v.shape && !v.v.round).map(({ x0, z0, x1, z1 }) => ({
        x0,
        z0,
        x1,
        z1,
      })),
      front: want,
    });
    for (const c of cars) {
      const zr = Z - c.depth - 0.12,
        wall = this.V.find(({ v }) => v.y0 < 1 && v.z1 > zr - 0.4 && v.z0 < zr && v.x0 < c.x1 && v.x1 > c.x0),
        za = Math.max(zr, wall ? wall.z1 + 0.15 : zr);
      if (low && H > 0.6) {
        // rail round the sunken drive, open where a house wall stands
        const O = { kind: 'bars', h: 0.87, step: 0.24 },
          xr = c.x1 + 0.12,
          zs = Math.max(
            za,
            ...this.V.map(({ v }) => (v.y0 < 1 && v.x0 < xr + 0.15 && v.x1 > xr - 0.15 ? v.z1 + 0.15 : za)),
          ),
          back = !(wall && wall.v.x0 < c.x0 + 0.5);
        if (zs === za) this.rail([...(back ? [[c.x0 - 0.05, za]] : []), [xr, za], [xr, Z - 0.85]], 0, O);
        else {
          if (back)
            this.rail(
              [
                [c.x0 - 0.05, za],
                [xr - 0.3, za],
              ],
              0,
              O,
            );
          if (Z - 0.85 - zs > 0.4)
            this.rail(
              [
                [xr, zs],
                [xr, Z - 0.85],
              ],
              0,
              O,
            );
        }
      }
      for (let i = 0; i < c.n; i++) {
        const id = q.weighted(...RIDES),
          s = q.chance(0.7),
          sd = q.i(1, 999);
        if (c.empty || (i && q.chance(0.35))) continue;
        prop(
          mb,
          id,
          this.x(lerp(c.x0, c.x1, (i + 0.5) / c.n)),
          low ? -H : 0,
          Z - (c.at ?? c.depth / 2) - 0.1,
          s ? 0 : Math.PI,
          1,
          sd,
        );
      }
    }
    const F = o.front,
      half = F ? ({ hedge: 0.36, stone: 0.27, plaster: 0.33, brick: 0.17, block: 0.09 }[F.kind] ?? 0.06) : 0,
      ef = Math.max(e, half + 0.02),
      O = o.posts && { ...o.posts, h: Math.max(o.posts.h ?? 1.6, (F?.h ?? 0) + 0.2, (o.side?.h ?? 0) + 0.1) },
      pw = O ? (O.w ?? 0.46) - 0.16 : 0.04,
      isWalk = (u) => Math.abs((this.m * (u[0] + u[1])) / 2 - g.x) < 0.3,
      G = lot.gates.map((u) => ({ x0: u[0], x1: u[1], z0: Z - ef, z1: Z - ef, walk: isWalk(u) }));
    G.sort((u, v) => u.x0 - v.x0);
    G.forEach((u, i) => {
      const v = G[i + 1];
      if (v && O && !O.one && v.x0 - u.x1 < 2 * (O.w ?? 0.46) + 0.25) {
        u.mid = v.x0 - u.x1;
        v.shared = true;
      }
    }); // two gates close together share one post
    const ends = (u) => {
      const [a, c] =
        !O || (O.one && !u.walk) ? [0.04, 0.04] : O.one ? (this.m > 0 ? [0.04, pw] : [pw, 0.04]) : [pw, pw];
      return [u.shared ? 0 : a, u.mid !== undefined ? u.mid : c];
    };
    if (F)
      fence(
        mb,
        [
          [-X + ef, Z - ef],
          [X - ef, Z - ef],
        ],
        0,
        {
          ...F,
          gates: G.map((u) => {
            const [p0, p1] = ends(u);
            return [u.x0 - p0 + X - ef, u.x1 + p1 + X - ef];
          }),
          piers: O ? false : F.piers,
        },
        lod,
      );
    G.forEach((u) => {
      const id = q.i(0, 31),
        v = { ...u, x0: u.x0 - 0.13, x1: u.x1 + 0.13 };
      if (u.shared) v.x0 = u.x0 - 0.1;
      if (F && !low && u.walk && o.leaf)
        gate(mb, v, 0, { kind: o.leaf, h: Math.min(1.3, F.h ?? 1.2), hex: o.leafHex, open: o.open ?? 0 }, lod);
      if (F && !low && !u.walk && o.slide) gate(mb, v, 0, { kind: 'slide', h: 1.15, hex: o.leafHex }, lod);
      if (O && (u.walk || !O.one)) this.posts(u, u.walk, F ? O : { ...O, one: true, off: 0.35 }, id, ef);
    });
    const pz = O ? (F ? O.off || 0 : 0.35) + 0.4 : 0,
      pr = (s) =>
        O && G.some((u) => (s > 0 ? X - u.x1 : u.x0 + X) < e + (O.w ?? 0.46) + 0.1)
          ? Math.max(half + 0.09, pz)
          : half + 0.09;
    if (o.side?.kind === 'hedge' && this.V.some(({ x0, x1, v }) => v.y0 < 1 && Math.min(X - x1, x0 + X) < 1.25))
      o.side = { kind: 'wood', h: Math.min(1.4, o.side.h ?? 1.3), thin: 1 };
    const es = o.side?.thin
      ? 0.09
      : Math.max(e, ({ hedge: 0.36, stone: 0.27, plaster: 0.33 }[o.side?.kind] ?? 0) + 0.02);
    if (o.side)
      fence(
        mb,
        [
          [X - es, Z - ef - pr(1)],
          [X - es, -Z + es],
          [-X + es, -Z + es + 0.05],
          [-X + es, Z - ef - pr(-1) - 0.06],
        ],
        0,
        o.side,
        lod,
      ); // the two ends differ: hedges of neighbours never end in one plane
    return lot;
  }
  /** Gate posts at both ends of an opening; the post of the garden gate carries number, letter box and lamp. */
  posts(u, walk, o, slot, ef) {
    const { mb, lod, Z } = this,
      w = o.w ?? 0.46,
      h = o.h ?? 1.6,
      hex = o.hex ?? 0xe9e4d8,
      mat = o.mat ?? M.STONE,
      z = Z - ef - 0.045 - (o.off || 0),
      L = o.one ? [this.m > 0 ? u.x1 + w / 2 - 0.05 : u.x0 - w / 2 + 0.05] : [u.x0 - w / 2 + 0.05, u.x1 + w / 2 - 0.05];
    if (!o.one && u.mid !== undefined) L[1] = u.x1 + u.mid / 2;
    if (!o.one && u.shared) L.shift();
    L.forEach((x, i) => {
      if (u.mid !== undefined && u.mid < 0.12 && i === L.length - 1) return;
      x = clamp(x, -this.X + w / 2 + 0.03, this.X - w / 2 - 0.03);
      const ww =
        (u.mid !== undefined && Math.abs(u.mid - w) < 0.05) || Math.abs(Math.abs(x) + w / 2 - this.X + ef) < 0.025
          ? w + 0.1
          : w;
      /* a post that ends with the wall behind it covers its end */ mb.use(hex, mat).cbox(x, 0, z, ww, h, 0.46);
      if (lod) return;
      mb.use(o.cap ?? mixHex(hex, 0xffffff, 0.5), M.CONCRETE).cbox(x, h, z, w + 0.12, 0.09, 0.58, 'xXyYzZ');
      if (o.ball) mb.use(mixHex(hex, 0xffffff, 0.35), M.PLAIN).sphere(x, h + 0.27, z, 0.2, 7, 4);
      else if (o.lamp) {
        mb.use(0x55657e, M.PLAIN).cbox(x, h + 0.09, z, 0.16, 0.05, 0.16);
        mb.use(0xfff0cc, M.EMISSIVE, 110).cbox(x, h + 0.14, z, 0.13, 0.24, 0.13);
      }
      if (walk && i === L.length - 1) {
        const f = z + 0.23;
        mb.sign('s', slot, x, h - 0.32, f + 0.022, 0.26, 0.26);
        mb.use(0x7f93a8, M.PLAIN).box(x - 0.17, h - 0.82, f, x + 0.17, h - 0.6, f + 0.05, 'xXyYZ');
      }
    });
  }
  /** Outward faces of an octagonal tower that look to the front or the sides: fn(length, i) in the wall frame. */
  oct(v, fn) {
    const p = outline(this.outline({ ...this.q(v), v })),
      cx = (this.q(v).x0 + this.q(v).x1) / 2,
      inner = this.m > 0 ? -1 : 1;
    p.forEach((a, i) => {
      const c = p[(i + 1) % 8],
        nx = (a[0] + c[0]) / 2 - cx,
        nz = (a[1] + c[1]) / 2 - (v.z0 + v.z1) / 2;
      if (nz < -0.3 || (nx * inner > 0.3 && nz < 0.3)) return;
      onWall(this.mb, ...a, ...c, (L) => fn(L, i));
    });
  }
  /** Ribbon window that follows the rounded corners of a volume. */
  curve(v, y, H, hex, ny = 1) {
    const { mb, lod } = this;
    if (lod > 1) return;
    const p = outline(this.outline({ ...this.q(v), v })),
      g = lod ? 0.1 : 0.03;
    p.forEach((a, i) => {
      const c = p[(i + 1) % p.length],
        dx = Math.abs(a[0] - c[0]),
        dz = Math.abs(a[1] - c[1]);
      if (dx < 1e-3 || dz < 1e-3 || Math.max(a[1], c[1]) < v.z0 + 0.5) return;
      onWall(mb, ...a, ...c, (L) => {
        glassPoly(
          mb,
          [
            [0, y],
            [L, y],
            [L, y + H],
            [0, y + H],
          ],
          g,
        );
        if (lod) return;
        mb.use(hex, M.PLAIN);
        mb.box(0, y - 0.07, 0, L, y, 0.09, 'yYZ');
        mb.box(0, y + H, 0, L, y + H + 0.07, 0.09, 'yYZ');
        if (i % 2) mb.box(-0.025, y, 0.0, 0.025, y + H, 0.075, 'xXZ');
        for (let j = 1; j < ny; j++) mb.box(0, y + (H * j) / ny - 0.03, g, L, y + (H * j) / ny + 0.03, 0.065, 'yYZ');
      });
    });
  }
  /** Clipped box hedge round a lawn or flower bed (design coordinates). */
  hedgeRing(x0, z0, x1, z1, hex) {
    if (z1 - z0 < 1.1) return;
    const q = this.q({ x0, z0, x1, z1 });
    this.mb.use(hex, M.LEAVES);
    strip(this.mb, outline(q), 0.34, 0, 0.42, { closed: true });
    this.occ.push(
      { x0: x0 - 0.2, x1: x1 + 0.2, z0: z0 - 0.2, z1: z0 + 0.3 },
      { x0: x0 - 0.2, x1: x1 + 0.2, z0: z1 - 0.3, z1: z1 + 0.2 },
      { x0: x0 - 0.2, x1: x0 + 0.3, z0, z1 },
      { x0: x1 - 0.3, x1: x1 + 0.2, z0, z1 },
    );
  }
  /**
   * Porch in front of a wall at z0 (design coordinates): floor at y with steps at sx, columns, beam and roof whose underside is at H.
   * col 'post' | 'round' | 'pier' | 'none'; roof 'slab' | 'balcony' | 'pediment' | 'none' (something else covers it); rail kind between the columns.
   */
  porch(o, r) {
    const { mb, lod } = this,
      { x0, x1, z0, z1, y, H, n, hex } = o,
      k = Math.max(2, Math.round(y / 0.165)),
      sw = o.sw,
      g = r.chance(0.6);
    if (lod > 1) return;
    this.occ.push(
      { x0: x0 - 0.1, x1: x1 + 0.1, z0, z1: z1 + 0.1 },
      { x0: o.sx - sw / 2, x1: o.sx + sw / 2, z0: z1, z1: z1 + k * 0.3 },
    );
    mb.use(o.floor === 'wood' ? 0xc79a6c : 0xd9d2c4, o.floor === 'wood' ? M.WOOD : M.TILE_SMALL);
    this.box(x0, 0, z0, x1, y, z1, 'xXYZ');
    mb.use(0xcfd3d2, M.CONCRETE);
    if (lod) this.box(o.sx - sw / 2, 0, z1, o.sx + sw / 2, y * 0.6, z1 + 0.3, 'xXYZ');
    else
      for (let i = 1; i < k; i++)
        this.box(o.sx - sw / 2, 0, z1 + (i - 1) * 0.3, o.sx + sw / 2, (y * (k - i)) / k, z1 + i * 0.3, 'xXYZ');
    const C = Array.from({ length: n }, (_, i) => lerp(x0 + 0.2, x1 - 0.2, n < 2 ? 0.5 : i / (n - 1))),
      bh = 0.26,
      top = o.beam || o.roof !== 'none' ? H - bh : H,
      zc = z1 - 0.2;
    if (n > 2)
      C.forEach((c, i) => {
        if (i && i < n - 1 && Math.abs(c - o.sx) < sw / 2 + 0.22) C[i] = o.sx + (c < o.sx ? -1 : 1) * (sw / 2 + 0.22);
      }); // no column in front of the steps
    if (o.col !== 'none')
      for (const c of C) {
        const X = this.x(c);
        if (o.col === 'round') column(mb, X, y, zc, top - y, o.H > 4.5 ? 0.21 : 0.15, hex, lod);
        else if (o.col === 'pier') {
          mb.use(o.pier, o.pierMat).cbox(X, y, zc, 0.44, 0.95, 0.4);
          mb.use(hex, M.WOOD).cbox(X, y + 0.95, zc, 0.22, top - y - 0.95, 0.22, 'xXzZ');
        } else mb.use(hex, M.PLAIN).cbox(X, y, zc, 0.19, top - y, 0.19, 'xXzZ');
      }
    if (o.roof !== 'none' || o.beam) {
      mb.use(hex, M.PLASTER);
      this.box(x0 + 0.03, top, z1 - 0.31, x1 - 0.03, H, z1 - 0.09, lod ? 'xXZ' : 'xXyzZ');
      if (o.roof !== 'none' && !lod)
        for (const c of [x0 + 0.09, x1 - 0.31]) this.box(c, top, z0, c + 0.22, H, z1 - 0.31, 'xXy');
    }
    if (o.rail && !lod) {
      const O = { kind: o.rail, h: 0.85, hex: o.railHex ?? hex, step: 0.2 },
        t = o.col === 'pier' ? 0.13 : 0,
        S = [o.sx - sw / 2 - 0.1, o.sx + sw / 2 + 0.1];
      for (let i = 0; i < n - 1; i++) {
        const p = C[i] + t,
          q = C[i + 1] - t;
        for (const [u, v] of S[0] > q || S[1] < p
          ? [[p, q]]
          : [
              [p, S[0]],
              [S[1], q],
            ])
          if (v - u > 0.45)
            this.rail(
              [
                [u, zc],
                [v, zc],
              ],
              y,
              O,
            );
      }
      for (const c of [C[0], C[n - 1]])
        if (zc - t - z0 > 0.6)
          this.rail(
            [
              [c, z0 + 0.12],
              [c, zc - t],
            ],
            y,
            O,
          );
    }
    if (o.roof === 'slab' || o.roof === 'balcony') {
      mb.use(hex, M.PLASTER);
      this.box(x0 - 0.14, H, z0, x1 + 0.14, H + 0.2, z1 + 0.12, 'xXyZ');
      mb.use(o.roof === 'slab' ? this.P.roof : 0xd9d2c4, o.roof === 'slab' ? M.ROOF_METAL : M.TILE_SMALL);
      this.box(x0 - 0.14, H, z0, x1 + 0.14, H + 0.2, z1 + 0.12, 'Y');
      if (o.roof === 'balcony') {
        const p = [
          [x0 + 0.05, z0 + 0.02],
          [x0 + 0.05, z1 - 0.06],
          [x1 - 0.05, z1 - 0.06],
          [x1 - 0.05, z0 + 0.02],
        ];
        if (g) balusters(this, p, H + 0.2, hex);
        else this.rail(p, H + 0.2, { kind: 'bars', h: 0.95, hex: 0x55657e });
      }
    }
    if (o.roof === 'pediment') {
      const Q = this.q({ x0: x0 - 0.05, x1: x1 + 0.05 });
      this.under(x0 - 0.05, z0, x1 + 0.05, z1 + 0.05, H, hex);
      mb.use(hex, M.PLASTER).box(Q.x0, H, z0, Q.x1, H + 0.35, z1 + 0.05, 'xXZ');
      gableRoof(
        mb,
        Q.x0,
        z0 - 0.6,
        Q.x1,
        z1 + 0.05,
        H + 0.35,
        (Q.x1 - Q.x0) * 0.2,
        { axis: 'z', over: 0.22, th: 0.14, hex: o.roofHex, mat: M.ROOF_SHINGLE, gable: hex, ridge: false },
        lod,
      );
      if (!lod) windowGeo(mb, (Q.x0 + Q.x1) / 2, H + 0.42, z1 + 0.05, 0.42, 0.42, { kind: 'round' }, lod);
    }
    if (o.urns && !lod && y > 0.3)
      for (const s of [-1, 1]) planterPot(mb, this.x(o.sx + s * (sw / 2 + 0.35)), 0, z1 + 0.35, 0.24, r, lod);
    else if (o.urns) {
      r.uint();
      r.uint();
    }
  }
  /** Trees and shrubs on free ground. o: trees, kinds, h [min,max], shrubs, big (street tree props), flowers. */
  plants(o, r) {
    const { mb, lod, X, Z } = this,
      q = new Rng(r.uint()),
      T = [],
      hit = (x, z, e) => this.occ.some((a) => x > a.x0 - e && x < a.x1 + e && z > a.z0 - e && z < a.z1 + e),
      tall = (x, z, e) =>
        this.V.some(({ v }) => v.y1 > 2 && x > v.x0 - e && x < v.x1 + e && z > v.z0 - e && z < v.z1 + e),
      clear = (x, z, e) => T.every((t) => Math.hypot(t[0] - x, t[1] - z) > t[2] + e);
    for (const id of o.big || []) {
      const s = q.f(0.5, 0.72),
        R = (3.3 * s) / 0.7,
        yaw = q.f(0, TAU);
      for (let t = 0; t < 24; t++) {
        const x = q.f(-X + 1.6, X - 1.6),
          z = q.f(-Z + 1.4, Z - 1.6);
        if (
          Math.max(Math.abs(x) - X, Math.abs(z) - Z) > -R * 0.75 ||
          hit(x, z, 0.5) ||
          tall(x, z, R * 0.7) ||
          !clear(x, z, R)
        )
          continue;
        T.push([x, z, R * 0.7]);
        prop(mb, id, this.x(x), 0, z, yaw, s, t + 1);
        break;
      }
    }
    for (let i = 0; i < (o.trees ?? 2); i++) {
      const kind = q.pick(o.kinds || ['round', 'round', 'sakura', 'column']),
        h = q.f(...(o.h || [3, 5])),
        R = h * (kind === 'column' ? 0.2 : kind === 'pine' ? 0.27 : 0.4);
      for (let t = 0; t < 26; t++) {
        const x = q.f(-X + 0.7, X - 0.7),
          z = i % 2 ? q.f(-Z + 0.8, Z - 0.8) : q.f(0, Z - 0.9);
        if (
          Math.max(Math.abs(x) - X, Math.abs(z) - Z) >
            -R * (kind === 'column' || kind === 'pine' ? 1.3 : 0.9) -
              (kind === 'column' || kind === 'pine' ? 0.45 : 0) ||
          hit(x, z, 0.35) ||
          tall(x, z, R * 0.8) ||
          !clear(x, z, R * 0.8)
        )
          continue;
        T.push([x, z, R * 0.8]);
        yardTree(mb, this.x(x), 0, z, h, { kind }, q, lod);
        break;
      }
    }
    if (lod) return;
    const n = o.shrubs ?? 7;
    for (let i = 0, t = 0; i < n && t < n * 8; t++) {
      const R = q.f(0.28, 0.6),
        x = q.f(-X + 0.9, X - 0.9),
        z = q.f(-Z + 0.9, Z - 0.9),
        fl = q.chance(o.flowers ?? 0.3),
        c = q.pick(fl ? FLOWER : [0x6fb45c, 0x5ba35a, 0x8cc66e, 0x7fbf63]);
      if (hit(x, z, R + 0.08) || !T.every((p) => Math.hypot(p[0] - x, p[1] - z) > R + 0.25)) continue;
      T.push([x, z, -0.1]);
      lump(mb, this.x(x), R * 0.2, z, R, R * 0.85, R, {
        low: mixHex(c, 0x2f7a62, fl ? 0.35 : 0.45),
        top: c,
        seg: 6,
        rings: 3,
        open: true,
      });
      i++;
    }
  }
  /** Shrubs along the foot of a wall, where nothing stands in the way: a..b in design coordinates. */
  border(x0, z0, x1, z1, o = {}, r) {
    z1 = Math.min(z1, this.Z - 0.62);
    if (z1 - z0 < 0.3 || x1 - x0 < 0.3) return this;
    const q = this.q({ x0, z0, x1, z1 });
    this.occ.push({ x0, z0, x1, z1 });
    plantBed(this.mb, q.x0, q.z0, q.x1, q.z1, 0, { kerb: true, ...o }, r, this.lod);
    return this;
  }
  /** What hangs on the sides and the back of every house: air conditioners, meters, rainwater pipes, vents. */
  services(v, r, o = {}) {
    const q = new Rng(r.uint()),
      { mb, lod } = this,
      top = v.y1 - 0.25;
    for (const s of o.sides || 'lrb')
      this.on(v, s, (w) => {
        const c = o.pipe ?? 0xd3dade;
        if (!v.y0 && w.L > 2.5) {
          w.put(0.24, 0.1, 0.2, top - 0.1, (x) => pipeRun(mb, x, 0.05, top, 0, { shoe: true, hex: c }, lod), 0.02);
          for (let i = 0; i < (s === 'b' ? 2 : 1); i++) {
            const x = q.f(0.9, w.L - 0.9);
            w.put(x, 0.02, 0.95, 0.75, (X) => acUnit(mb, X, 0.02, 0, { foot: true }, lod));
          }
        }
        const x = q.f(0.6, w.L - 0.6),
          k = q.i(0, 2);
        if (k === 0 && !v.y0) w.put(x, 1.1, 0.75, 0.5, (X) => meterBoxes(mb, X, 1.22, 0, 2, {}, lod));
        else if (k === 1 && !v.y0)
          w.put(x, 0.85, 0.5, 0.75, (X) => cableBox(mb, X, 0.9, 0, { up: 0, h: 0.65, hex: 0xe3e6e6 }, lod));
        const X2 = q.f(0.6, w.L - 0.6);
        w.put(X2, top - 0.55, 0.4, 0.4, (X) =>
          vent(mb, X, top - 0.5, 0, { kind: q.pick(['hood', 'round', 'grille']), w: 0.28 }, lod),
        );
      });
  }
}
const RIDES = [
  ['car_suv', 'car_sedan', 'car_wagon', 'car_compact', 'car_sport', 'car_kei'],
  [4, 3, 3, 2, 1.4, 1],
];

// ------------------------------------------------------------------------------------------------ parts of this family
/** Lit glass of any convex outline [[x,y],...] counter-clockwise, one room behind it. */
function glassPoly(mb, p, z, hex = 0xe6eef2) {
  const X = p.map((q) => q[0]),
    Y = p.map((q) => q[1]),
    x0 = Math.min(...X),
    y0 = Math.min(...Y),
    W = Math.max(...X) - x0,
    H = Math.max(...Y) - y0,
    s = mb.seed;
  mb.setSeed(hashN(s, Math.round(x0 * 8), Math.round(y0 * 8))).use(
    hex,
    M.CURTAIN_GRID,
    clamp(Math.round(W * 11.6), 1, 255),
    clamp(Math.round(H * 14.7), 1, 255),
  );
  const k = mb.nv;
  for (const [x, y] of p) mb.v(x, y, z, 0, 0, 1, 0.12 + (0.86 * (x - x0)) / W, 0.31 + (0.68 * (y - y0)) / H);
  for (let i = 1; i < p.length - 1; i++) mb.i3(k, k + i, k + i + 1);
  mb.setSeed(s);
}
/** Glass gable: fills wall and gable triangle from y0 up to the slope (wall top y1, rise over half the width) with posts n. Wall frame, centre at L / 2. */
function glassGable(mb, L, y0, y1, rise, n, hex, lod, m = 0.5) {
  const X0 = m,
    X1 = L - m,
    k = rise / (L / 2),
    T = (x) => y1 + k * Math.min(x, L - x) - 0.32,
    g = lod ? 0.1 : 0.03;
  const C = [X0];
  for (let i = 1; i < n; i++) C.push(lerp(X0, X1, i / n));
  C.push(X1);
  if (!C.some((x) => Math.abs(x - L / 2) < 0.02)) C.push(L / 2);
  C.sort((a, b) => a - b);
  for (let i = 1; i < C.length; i++)
    glassPoly(
      mb,
      [
        [C[i - 1], y0],
        [C[i], y0],
        [C[i], T(C[i])],
        [C[i - 1], T(C[i - 1])],
      ],
      g,
    );
  if (lod) return;
  mb.use(hex, M.WOOD);
  for (const x of C) mb.box(x - 0.06, y0, 0, x + 0.06, T(x) + 0.02, 0.14, 'xXYZ');
  mb.box(X0 - 0.05, y0 - 0.1, 0, X1 + 0.05, y0, 0.18, 'xXyYZ');
  for (let i = 1; i < C.length; i++) {
    const a = C[i - 1] + 0.06,
      b = C[i] - 0.06,
      y = Math.min(y1, T(a) - 0.2, T(b) - 0.2) - 0.1;
    if (y > y0 + 1.6) mb.box(a, y, 0, b, y + 0.12, 0.11, 'yYZ');
    beam(mb, [C[i - 1], T(C[i - 1]) + 0.05, 0.07], [C[i], T(C[i]) + 0.05, 0.07], 0.12, 0.14);
  }
}
/** Arched arcade in a wall frame from 0 to L, y0 to y0 + H, thickness t behind z = 0, n arches: front, back and soffits. */
function arcade(mb, L, y0, H, n, { hex, mat = M.PLASTER, t = 0.32, pier = 0.42, seg = 6 }, lod = 0) {
  if (lod) seg = 4;
  const w = (L - pier) / n,
    r = (w - pier) / 2,
    ry = Math.min(r, H * 0.36),
    ys = y0 + H - 0.38 - ry,
    top = y0 + H;
  mb.use(hex, mat);
  const both = (a, b, c, d) => {
    mb.quad([a, b, 0], [c, b, 0], [c, d, 0], [a, d, 0]);
    mb.quad([c, b, -t], [a, b, -t], [a, d, -t], [c, d, -t]);
  };
  for (let i = 0; i <= n; i++) {
    const a = i * w;
    both(a, y0, a + pier, top);
    if (i) mb.quad([a, y0, 0], [a, y0, -t], [a, ys, -t], [a, ys, 0]);
    if (i < n) mb.quad([a + pier, y0, -t], [a + pier, y0, 0], [a + pier, ys, 0], [a + pier, ys, -t]);
  }
  for (let i = 0; i < n; i++) {
    const c = i * w + pier + r,
      P = (j) => {
        const a = Math.PI - (Math.PI * j) / seg;
        return [c + Math.cos(a) * r, ys + Math.sin(a) * ry];
      };
    for (let j = 0; j < seg; j++) {
      const [x0, a] = P(j),
        [x1, b] = P(j + 1);
      mb.quad([x0, a, 0], [x1, b, 0], [x1, top, 0], [x0, top, 0]);
      mb.quad([x1, b, -t], [x0, a, -t], [x0, top, -t], [x1, top, -t]);
      mb.quad([x0, a, -t], [x1, b, -t], [x1, b, 0], [x0, a, 0]);
    }
  }
}
/** Round column with base and capital. */
function column(mb, x, y, z, h, r = 0.16, hex = 0xf6f4ee, lod = 0) {
  mb.use(hex, M.PLAIN);
  if (lod) {
    mb.cbox(x, y, z, r * 1.8, h, r * 1.8, 'xXzZ');
    return;
  }
  mb.cbox(x, y, z, r * 2.9, 0.14, r * 2.9);
  mb.cyl(x, y + 0.14, z, r, h - 0.3, 12, { r1: r * 0.86, cap: false });
  mb.cbox(x, y + h - 0.16, z, r * 2.8, 0.16, r * 2.8, 'xXyzZ');
}
/** Corner stones on the two front corners of a design box. */
function quoins(h, v, y0, y1, hex) {
  h.on(v, 'f', (w) => w.claim(0, 0.52, y0, y1).claim(w.L - 0.52, w.L, y0, y1));
  if (h.lod) return;
  const n = Math.round((y1 - y0) / 0.62),
    s = (y1 - y0) / n;
  h.mb.use(hex, M.STONE);
  for (let i = 0; i < n; i++) {
    const a = i % 2 ? 0.5 : 0.34,
      c = i % 2 ? 0.34 : 0.5,
      y = y0 + i * s;
    h.box(v.x0 - 0.035, y + 0.02, v.z1 - c, v.x0 + a, y + s - 0.02, v.z1 + 0.035, 'xyYZXz');
    h.box(v.x1 - a, y + 0.02, v.z1 - c, v.x1 + 0.035, y + s - 0.02, v.z1 + 0.035, 'xXyYzZ');
  }
}
/** Half timbering on the free parts of a wall between y0 and y1, uprights every step metres, braces at the ends. */
function timber(w, y0, y1, hex, step = 0.85, brace = true) {
  if (w.lod) return;
  const { L } = w,
    t = 0.15;
  w.bar(0, y0, L, y0 + 0.18, hex, 0.055);
  w.bar(0, y1 - 0.18, L, y1, hex, 0.055);
  const n = Math.max(2, Math.round((L - t) / step));
  for (let i = 0; i <= n; i++) {
    const x = lerp(0, L - t, i / n);
    w.bar(x, y0 + 0.18, x + t, y1 - 0.18, hex);
  }
  if (brace)
    for (const e of [0, 1]) {
      const s = (L - t) / n,
        a = e ? L - s : t,
        b = e ? L - t : s,
        ya = y0 + 0.2,
        yb = Math.min(y1 - 0.2, ya + (b - a) * 1.7);
      if (b - a > 0.35 && w.free(Math.max(0.13, a), Math.min(L - 0.13, b), ya, yb, 0)) {
        const m = w.mb,
          k = 0.13;
        m.use(hex, M.WOOD);
        const p = e
          ? [
              [b - k, ya],
              [b, ya],
              [a + k, yb],
              [a, yb],
            ]
          : [
              [a, ya],
              [a + k, ya],
              [b, yb],
              [b - k, yb],
            ];
        m.quad(...p.map(([x, y]) => [x, y, 0.03]));
        w.claim(a, b, ya, yb);
      }
    }
}
/** Timbers in a gable triangle above the wall (wall frame, plane z = 0). */
function gableTimber(mb, L, y, rise, hex, lod) {
  if (lod) return;
  const k = rise / (L / 2),
    n = Math.max(2, Math.round(L / 0.95)),
    t = 0.24;
  mb.use(hex, M.WOOD);
  for (let i = 1; i < n; i++) {
    const x = (L * i) / n,
      e = y + k * Math.min(x, L - x) - t;
    if (e > y + 0.3) mb.box(x - 0.075, y, 0, x + 0.075, e, 0.04, 'xXZ');
  }
  for (const p of [
    [
      [t / k, y],
      [L / 2, y + rise - t],
      [L / 2, y + rise],
      [0, y],
    ],
    [
      [L / 2, y + rise - t],
      [L - t / k, y],
      [L, y],
      [L / 2, y + rise],
    ],
  ])
    mb.quad(...p.map(([a, c]) => [a, c, 0.065]));
}
/** Window in a projecting box frame. */
function boxWindow(w, x, y, W, H, hex, d = 0.35, o = {}) {
  return w.put(x, y - 0.1, W + 0.24, H + 0.22, () => {
    const { mb, lod } = w,
      a = x - W / 2,
      b = x + W / 2,
      t = 0.1;
    windowGeo(mb, x, y, 0, W, H, { kind: 'fixed', sill: false, nx: W > 1.7 ? 2 : 1, ...o }, lod);
    mb.use(hex, M.PLAIN);
    if (lod) return;
    mb.box(a - t, y - t, 0, a, y + H + t, d, 'xXyYZ');
    mb.box(b, y - t, 0, b + t, y + H + t, d, 'xXyYZ');
    mb.box(a, y + H, 0, b, y + H + t, d, 'yYZ');
    mb.box(a, y - t, 0, b, y, d, 'yYZ');
  });
}
/** Screen of vertical slats in a thin frame: hides a balcony, a landing window or the bins. */
function slats(w, x, y, W, H, hex) {
  return w.put(x, y, W, H, () => {
    const { mb, lod } = w,
      n = Math.round(W / 0.17),
      d = lod ? 0.12 : 0.05;
    mb.use(mixHex(hex, 0x4b5670, 0.35), M.WOOD);
    if (lod) return mb.use(hex, M.WOOD).box(x - W / 2, y, 0, x + W / 2, y + H, d, 'xXyYZ');
    mb.box(x - W / 2, y, 0, x + W / 2, y + H, d, 'xXyYZ');
    mb.use(hex, M.WOOD);
    for (let i = 0; i < n; i++) {
      const c = x - W / 2 + (W * (i + 0.5)) / n;
      mb.box(c - 0.04, y + 0.02, d, c + 0.04, y + H - 0.02, 0.13, 'xXYZ');
    }
  });
}
/** Garage door with frame on a wall. */
const garage = (w, x, W, hex, H = 2.3) =>
  w.put(x, 0, W + 0.2, H + 0.1, () => door(w.mb, x, 0.02, 0, W, H, { kind: 'garage', hex }, w.lod), 0.02);
/** Pool in a raised deck: deck box d, pool box p (design coordinates). */
function pool(h, d, p, kind, r, H = 0.34) {
  const { mb, lod } = h,
    D = h.q(d),
    W = h.q(p),
    hex = kind === 'wood' ? 0xc79a6c : 0xe2ddd2,
    s = r.chance(0.5),
    n = r.i(1, 2),
    t = r.uint();
  h.occ.push(d);
  if (lod > 1) return;
  mb.use(mixHex(hex, 0x8f8f8f, 0.15), kind === 'wood' ? M.WOOD : M.STONE).box(D.x0, 0, D.z0, D.x1, H, D.z1, 'xXzZ');
  yards(
    mb,
    D.x0,
    D.z0,
    D.x1,
    D.z1,
    H,
    [{ ...grow(W, 0.22, 0.22, 0.22, 0.22), kind: 'stone', hex: 0xf0ede4 }],
    { kind },
    [W],
  );
  mb.use(0x6fc4e6, M.TILE_SMALL);
  hollow(mb, W.x0, H - 0.16, W.z0, W.x1, H, W.z1, 'xXz');
  mb.box(W.x0, H - 0.16, W.z1, W.x1, H, W.z1, 'z');
  mb.use(0x55c0ea, M.WATER_STILL).box(W.x0, H - 0.16, W.z0, W.x1, H - 0.16, W.z1, 'Y');
  if (lod) return;
  const q = new Rng(t),
    z = p.z0 - 0.95;
  if (z - d.z0 > 0.8)
    for (let i = 0; i < n + 1; i++) {
      const x = lerp(p.x0 + 0.6, p.x1 - 0.6, (i + 0.5) / (n + 1));
      at(mb, h.x(x), H, z, Math.PI + q.f(-0.15, 0.15), () => {
        mb.use(0xf6f4ee, M.PLAIN).box(-0.32, 0.22, -0.6, 0.32, 0.3, 0.9, 'xXyYzZ');
        beam(mb, [0, 0.28, -0.6], [0, 0.72, -1.15], 0.64, 0.07);
        for (const a of [-0.26, 0.26])
          mb.box(a - 0.03, 0, 0.6, a + 0.03, 0.22, 0.66, 'xXzZ').box(a - 0.03, 0, -0.5, a + 0.03, 0.22, -0.44, 'xXzZ');
      });
    }
  mb.use(0xd3dade, M.PLAIN);
  for (const x of [0.25, 0.7]) {
    const X = h.x(p.x1 - x),
      Z = s ? p.z0 : p.z1,
      k = s ? 1 : -1;
    mb.tube(
      [
        [X, H - 0.3, Z + k * 0.12],
        [X, H + 0.62, Z + k * 0.12],
        [X, H + 0.7, Z - k * 0.05],
        [X, H + 0.62, Z - k * 0.3],
        [X, H, Z - k * 0.3],
      ],
      0.025,
      5,
    );
  }
}
/** Timber pergola over a design rectangle, posts at the corners. */
function pergola(h, x0, z0, x1, z1, y, H, hex, green) {
  const { mb, lod } = h;
  if (lod > 1) return;
  mb.use(hex, M.WOOD);
  const q = h.q({ x0, x1 });
  if (!lod)
    for (const x of [q.x0 + 0.08, q.x1 - 0.08])
      for (const z of [z0 + 0.08, z1 - 0.08]) mb.cbox(x, y, z, 0.12, H, 0.12, 'xXzZ');
  for (const z of [z0 + 0.08, z1 - 0.08])
    mb.box(q.x0 - 0.1, y + H, z - 0.05, q.x1 + 0.1, y + H + 0.16, z + 0.05, 'xXyYzZ');
  if (lod) return;
  const n = Math.max(3, Math.round((q.x1 - q.x0) / 0.5));
  for (let i = 0; i <= n; i++) {
    const x = lerp(q.x0 + 0.04, q.x1 - 0.04, i / n);
    mb.box(x - 0.03, y + H + 0.13, z0 - 0.15, x + 0.03, y + H + 0.25, z1 + 0.15, 'xXyYzZ');
  }
  if (green)
    for (let i = 0; i < 5; i++)
      lump(mb, lerp(q.x0, q.x1, (i + 0.5) / 5), y + H + 0.27, lerp(z0, z1, i % 2 ? 0.35 : 0.65), 0.62, 0.26, 0.7, {
        low: 0x4f9a5f,
        top: i % 2 ? green : 0x8cc66e,
        seg: 6,
        rings: 3,
        rng: new Rng(i + 5),
      });
}
/** Clipped ball or cone in a square tub. */
function topiary(h, x, z, y, r, cone) {
  const { mb, lod } = h;
  if (lod > 1) return;
  const X = h.x(x);
  mb.use(0xe6dfd2, M.CONCRETE).cbox(X, y, z, r * 1.5, r * 1.1, r * 1.5);
  if (lod) return;
  mb.use(0x5ba35a, M.LEAVES);
  if (cone) mb.cyl(X, y + r * 1.1, z, r * 0.8, r * 3.6, 8, { r1: 0.03, cap: false });
  else {
    mb.use(0x8f6a4a, M.WOOD).cyl(X, y + r * 1.1, z, 0.04, r * 1.4, 5, { cap: false });
    lump(mb, X, y + r * 3, z, r, r, r, { seg: 8, rings: 5 });
  }
}
const make = (o) => ({
  int: [0.55, 1],
  ...o,
  build(b, mb, lod, rng) {
    const P = o.plan(b, rng),
      h = new House(b, mb, lod, P);
    mb.setSeed(b.seed);
    h.shell();
    if (lod < 2) o.draw(h, P, rng, mb, lod);
    else o.simple?.(h, P);
  },
  far(b, rng) {
    const P = o.plan(b, rng),
      S = (v) => (v.x1 - v.x0) * (v.z1 - v.z0) * (v.y1 - v.y0),
      cap = P.caps?.[0];
    let V = P.vols;
    if (cap) V = [{ ...cap, y0: 0 }, ...V.filter((v) => v.roof?.k !== 'none')];
    else if (P.un?.length > 3) V = V.flatMap((v, i) => (i % 2 ? [] : { ...v, x1: V[i + 1]?.x1 ?? v.x1 })); // a row of four: two houses per box
    const L = V.filter((v) => v.y1 > 2.4)
        .sort((p, q) => S(q) - S(p))
        .slice(0, 3),
      up = (v) => (v.roof?.k === 'mansard' ? v.roof.h : (v.roof?.rise || 0) * 0.55 + (v.roof ? 0 : 0.4));
    return {
      color: L[0].hex,
      roof: P.roof,
      fac: FAR.HOUSE,
      boxes: L.map((v) => [(P.m * (v.x0 + v.x1)) / 2, (v.z0 + v.z1) / 2, v.x1 - v.x0, v.z1 - v.z0, v.y0, v.y1 + up(v)]),
    };
  },
});
/** x of the garden gate: in front of the door, but clear of the drive and the lot edge. */
const gateX = (P, x, w = 1.4) =>
  clamp(Math.max(x, P.car ? P.car.x1 + w / 2 + 0.75 : -9e9), -P.X + w / 2 + 0.5, P.X - w / 2 - 0.5);
/** Windows of the side and back walls: levels ys (floor heights), sizes [w, h, sill]. */
function flanks(
  h,
  v,
  r,
  ys,
  o = {},
  {
    side = [
      [0.9, 1.1, 1],
      [0.6, 0.9, 1.3],
      [1.5, 1.1, 0.95],
    ],
    back = [
      [1.6, 1.15, 0.95],
      [1.7, 1.95, 0.12],
      [0.9, 1.1, 1],
    ],
    p = 0.75,
    sides = 'lrb',
  } = {},
) {
  const q = new Rng(r.uint());
  for (const s of sides)
    h.on(v, s, (w) => {
      for (const y of ys) {
        const L = s === 'b' ? back : side,
          n = Math.max(1, Math.round(w.L / (s === 'b' ? 2.7 : 3.4)));
        for (let i = 0; i < n; i++) {
          const [W, H, e] = q.pick(L),
            j = q.f(-0.25, 0.25);
          if (q.chance(p)) w.win((w.L * (i + 0.5)) / n + j, y + e, W, H, o);
        }
      }
    });
}
const levels = (n, fh, y0 = 0) => Array.from({ length: n }, (_, i) => y0 + i * fh);

export const archetypes = [
  make({
    id: 'hm_cube',
    zh: '白色方块宅',
    zones: { RES_LOW: 0.7, HILLSIDE: 0.9, SUBURB: 0.4 },
    w: [7.5, 19.5],
    d: [10, 22],
    floors: [2, 3],
    floorH: 3,
    plan(b, r) {
      const wall = vary(r, r.pick(WHITE), 0.03),
        roof = vary(r, r.pick([0xc3ccd2, 0xd3d8d8, 0xb5c0c8])),
        acc = vary(r, r.pick([...WOOD, ...WOOD, ...DARK, ...ACC])),
        wood = r.chance(0.6),
        kind = r.i(0, 3),
        m = r.sign(),
        n = b.floors,
        fh = 3,
        o = room(b, r, { W: [5.4, 10.5], D: [6, 11], fy: [0.1, 0.26] }),
        { q, w, d } = o,
        a = r.f(1.1, 1.6),
        t = r.f(0.34, 0.5),
        k = r.next(),
        rail = r.pick(['glass', 'glass', 'bars', 'wall']),
        vols = [],
        A = { hex: acc, mat: wood ? M.WOOD : M.METAL_PANEL },
        dark = r.pick(DARK),
        P = { ...o, m, roof, wall, acc, kind, rail, dark, n, k };
      const g = { hex: wall, roof: { k: 'flat', edge: { h: 0.35, coping: mixHex(wall, dark, 0.5) } } };
      if (kind === 0) {
        // upper floor pushed out over the entrance and the car
        const cut = o.H < 0.35 && w > 7.6 ? 2.95 : 0;
        if (cut)
          P.car = {
            x0: q.x0 + 0.12,
            x1: q.x0 + cut - 0.1,
            depth: Math.min(5.6, o.f + d * 0.5),
            n: 1,
            at: o.f + 1.2 > 3.4 ? 2.7 : o.f + 1.2,
          };
        else if (o.car && o.f < 5.75) P.car = q.x0 + o.X > 3.3 ? o.car : null;
        P.g = vol({ ...q, x0: q.x0 + cut, z1: q.z1 - a }, 0, fh, { ...g, ...(k < 0.6 ? A : {}) });
        P.u = vol(q, fh, 2 * fh, g);
        vols.push(P.g, P.u);
        P.cut = cut;
        P.a = a;
        if (n > 2)
          vols.push(
            (P.t = vol(
              { x0: q.x0 + w * t, x1: q.x1 - 0.5, z0: q.z0 + 0.4, z1: q.z1 - d * 0.35 },
              2 * fh,
              3 * fh - 0.2,
              { ...g, ...(k < 0.6 ? {} : A) },
            )),
          );
      } else if (kind === 1) {
        // shifted stack
        P.g = vol(q, 0, fh, { ...g, ...(k < 0.35 ? { hex: mixHex(wall, dark, 0.5), mat: M.CONCRETE } : {}) });
        P.u = vol(
          { x0: q.x0 + w * t * 0.7, x1: q.x1 + 0.45, z0: q.z0 + 0.5, z1: q.z1 + Math.min(1.1, a * 0.7) },
          fh,
          2 * fh,
          g,
        );
        vols.push(P.g, P.u);
        if (n > 2)
          vols.push(
            (P.t = vol(
              { x0: P.u.x0 - 0.7, x1: P.u.x1 - w * t, z0: P.u.z0 + 0.6, z1: P.u.z1 - 1.3 },
              2 * fh,
              3 * fh - 0.2,
              { ...g, ...A },
            )),
          );
      } else if (kind === 2) {
        // corner cut out as a roofed terrace
        P.g = vol(q, 0, (n - 1) * fh, g);
        const x = q.x0 + w * (0.4 + t * 0.4),
          z = q.z0 + d * 0.45;
        P.u = vol({ ...q, x0: x }, (n - 1) * fh, n * fh, g);
        P.v = vol({ ...q, x1: x, z1: z }, (n - 1) * fh, n * fh, { ...g, ...(k < 0.5 ? A : {}) });
        vols.push(P.g, P.u, P.v);
        P.c = { x0: q.x0, x1: x, z0: z, z1: q.z1 };
      } else {
        const x = q.x0 + w * lerp(0.3, 0.55, k);
        P.g = vol(q, 0, n * fh, g);
        P.s = vol({ x0: x - 1.15, x1: x + 1.15, z1: q.z1 + 0.65, z0: q.z1 - 2.6 }, 0, n * fh + 1.5, { ...g, ...A });
        vols.push(P.g, P.s);
      }
      P.dx = kind === 3 ? (P.s.x0 + P.s.x1) / 2 : clamp(P.g.x1 - 1.3 - k * 1.5, P.g.x0 + 0.9, P.g.x1 - 0.9);
      return { ...P, vols };
    },
    draw(h, P, r, mb, lod) {
      const { g, u, t, v, s, c, q, kind, n } = P,
        e = s || g,
        O = { hex: P.dark, sill: false },
        fence = r.pick([
          null,
          null,
          { kind: 'block', h: 1.05, hex: P.wall },
          { kind: 'hedge', h: 0.8 },
          { kind: 'metal', h: 1.2, hex: 0x7d8b9c },
        ]),
        gk = r.pick(['gravel', 'paving', 'grass', 'concrete', 'grass']),
        sk = r.pick(['block', 'metal', 'wood']),
        dk = r.pick(['flat', 'panel', 'glass']),
        dh = r.pick([0x8f6a4a, 0x5f6f88, P.acc]),
        gx = gateX(P, P.dx),
        T = r.i(1, 3),
        box = r.chance(0.5);
      h.on(e, 'f', (w) => {
        w.put(w.c(P.dx), 0, 1.4, 2.55, (x) => {
          door(
            mb,
            x,
            0.02,
            0,
            1,
            2.3,
            { kind: dk, hex: dh, step: 0.13, canopy: kind === 0 || kind === 1 ? 0 : 0.9, canopyHex: P.wall },
            lod,
          );
          lampWall(mb, x - 0.62, 1.75, 0, 'box', {}, lod);
        });
        if (!s) {
          w.win(w.L - w.c(P.dx) > w.c(P.dx) ? w.L - 1.7 : 1.7, 0.4, 2.2, 2, { ...O, nx: 2, kind: 'fixed' });
          w.loose(r, 1, 0.3, 2.9, O);
        } else w.win(w.L / 2, 3.4, 0.7, (n - 1) * 3 - 0.6, { ...O, kind: 'grid', nx: 1, ny: n * 2 });
      });
      if (s) {
        h.on(g, 'f', (w) => {
          if (box) boxWindow(w, w.c(q.x1 - 1.6), 3.7, 1.7, 1.7, P.acc);
          w.win(w.c(q.x1 - 1.7), 0.35, 1.9, 2.05, { ...O, nx: 2, kind: 'fixed' });
          for (let i = 0; i < n; i++) w.loose(r, 2, i * 3, i * 3 + 3, O);
        });
      }
      const sl = r.pick([...WOOD, P.dark]);
      if (r.chance(0.7)) {
        const v0 = u || g;
        h.on(v0, 'f', (w) =>
          slats(w, w.L * (P.k < 0.5 ? 0.76 : 0.24), v0.y0 + 0.5 + (v0 === g ? 3 : 0), Math.min(2, w.L * 0.3), 2.2, sl),
        );
      }
      if (kind === 2)
        h.on(g, 'f', (w) => {
          for (let i = 1; i < n - 1; i++) w.loose(r, 3, i * 3, i * 3 + 3, O);
        });
      for (const y of [u, v, t])
        if (y) {
          if (y === u && box && kind !== 2) h.on(y, 'f', (w) => boxWindow(w, w.L * 0.34, y.y0 + 0.65, 1.8, 1.7, P.acc));
          h.on(y, 'f', (w) => w.loose(r, 3, y.y0, y.y1, O));
          for (const x of 'lrb') h.on(y, x, (w) => w.loose(r, x === 'b' ? 3 : 2, y.y0, y.y1, O));
        }
      flanks(h, g, r, levels(Math.round(g.y1 / 3), 3), O);
      if (kind === 0) {
        h.under(q.x0, g.z1, q.x1, q.z1, 3).under(q.x0, q.z0, g.x0, g.z1, 3);
        if (P.cut) {
          mb.use(P.dark, M.PLAIN);
          if (!lod) h.box(q.x0 + 0.1, 0, q.z1 - 0.24, q.x0 + 0.22, 3, q.z1 - 0.12, 'xXzZ');
        }
        if (!lod) {
          mb.use(0xfff0cc, M.EMISSIVE, 90);
          h.box(P.dx - 0.12, 2.96, g.z1 + 0.5, P.dx + 0.12, 3, g.z1 + 0.74, 'xXyzZ');
        }
      }
      if (kind === 1) {
        h.under(q.x0, q.z1, u.x1, u.z1, 3).under(q.x1, u.z0, u.x1, q.z1, 3);
        h.rail(
          [
            [u.x0 - 0.05, q.z1 - 0.12],
            [q.x0 + 0.12, q.z1 - 0.12],
            [q.x0 + 0.12, q.z0 + 0.12],
            [u.x0 - 0.05, q.z0 + 0.12],
          ].reverse(),
          3.35,
          { kind: P.rail === 'wall' ? 'glass' : P.rail, h: 0.75 },
        );
        if (t) h.under(t.x0, t.z0, u.x0, t.z1, 6, P.acc, t.mat);
      }
      if (c) {
        const y = g.y1,
          Y = u.y1;
        mb.use(P.wall, M.PLASTER);
        h.box(c.x0, y + 0.35, c.z1 - 0.3, c.x0 + 0.3, Y - 0.3, c.z1, 'xXzZ');
        h.box(c.x0, Y - 0.3, c.z1 - 0.3, c.x1, Y + 0.02, c.z1, 'xyYzZ');
        h.box(c.x0, Y - 0.3, c.z0, c.x0 + 0.3, Y + 0.02, c.z1 - 0.3, 'xXyY');
        h.rail(
          [
            [c.x0 + 0.42, c.z1 - 0.14],
            [c.x1 - 0.02, c.z1 - 0.14],
          ],
          y + 0.35,
          { kind: P.rail === 'wall' ? 'glass' : P.rail, h: 0.75 },
        );
        planterPot(mb, h.x(c.x1 - 0.6), y, c.z0 + 0.8, 0.24, r, lod);
        if (r.chance(0.6)) cafeTables(mb, ...ord(h, c.x0 + 0.8, c.x1 - 1), y, { umbrella: false }, r, lod);
      }
      const top = t || u || g;
      if (top) {
        const a = h.q(top);
        roofClutter(
          mb,
          a.x0 + 0.3,
          a.z0 + 0.3,
          a.x1 - 0.3,
          a.z1 - 0.3,
          top.y1,
          r,
          { density: 0.18, house: false, solar: P.k > 0.6, avoid: s ? [grow(h.q(s), 0.3, 0.3, 0.3, 0.3)] : [] },
          lod,
        );
      }
      h.services(g, r);
      h.site(
        {
          ground: gk,
          gate: { x: gx },
          door: [P.dx, e.z1],
          car: P.car,
          path: r.pick(['stone', 'plaza', 'wood', 'concrete']),
          drive: r.pick(['concrete', 'setts', 'gravel']),
          front: fence,
          side: { kind: sk, h: 1.55, hex: sk === 'block' ? P.wall : undefined },
          posts: { hex: r.pick([P.wall, 0xc6ccd0, P.dark]), mat: M.CONCRETE, h: 1.35, w: 0.75, one: true },
        },
        r,
      );
      h.plants({ trees: T, h: [2.6, 5], shrubs: 5, kinds: ['round', 'round', 'sakura', 'pine'] }, r);
    },
  }),
  make({
    id: 'hm_court',
    zh: '清水混凝土中庭宅',
    zones: { RES_LOW: 0.35, HILLSIDE: 0.45, SUBURB: 0.2 },
    w: [9, 20],
    d: [12, 24],
    floors: [1, 2],
    floorH: 3.1,
    plan(b, r) {
      const wall = vary(r, r.pick(CONC), 0.03),
        roof = vary(r, 0xc0c6c8),
        acc = vary(r, r.pick([...WOOD, 0x6b7787, 0xf1eee6])),
        m = r.sign(),
        { X, Z, H, step } = site(b),
        n = b.floors,
        fh = 3.1,
        f = Math.max(1.3, step + 0.5),
        sm = b.w < 11 ? 0.75 : 1.1,
        x0 = -X + sm,
        x1 = X - sm,
        z1 = Z - f,
        z0 = -Z + 1.2,
        w = x1 - x0,
        d = z1 - z0,
        k = r.next(),
        bar = clamp(d * r.f(0.36, 0.44), 3.6, 7),
        wing = clamp(w * r.f(0.3, 0.4), 2.6, 5),
        gar = H < 0.35 && f + d > 11 && w > 8.5 && r.chance(0.75),
        kind = r.i(0, 2),
        vols = [],
        e = { hex: wall, mat: M.CONCRETE, roof: { k: 'flat', edge: { kind: 'plain', h: 0.3 } } },
        up = { ...e, ...(k < 0.5 ? { hex: acc, mat: acc === 0xf1eee6 ? M.PLASTER : M.WOOD } : {}) },
        hw = 2.5 + k * 0.9;
      const P = { X, Z, H, m, wall, roof, acc, kind, n, k, x0, x1, z0, z1, w, d, bar, wing, gar };
      P.b = vol({ x0, x1, z0, z1: z0 + bar }, 0, n * fh, e);
      P.s = vol(
        { x0: x1 - wing, x1: x1 + 0.1, z0: z0 + bar - 0.5, z1: z1 + 0.12 },
        0,
        kind === 1 && n > 1 ? n * fh - 0.25 : fh - 0.2,
        kind === 1 ? up : e,
      );
      vols.push(P.b, P.s);
      P.f = vol({ x0: gar ? x0 - 0.1 : x0, x1: P.s.x0, z0: z1 - (gar ? 3 : 0.24), z1 }, 0, gar ? 2.75 : hw, {
        ...e,
        blind: true,
      });
      if (gar) P.f = { ...P.f, x1: x0 + 5.6 < P.s.x0 - 1.6 ? x0 + 5.6 : Math.min(P.s.x0, x0 + 3.2), z0: z1 - 5.6 };
      vols.push(P.f);
      if (gar && P.f.x1 < P.s.x0 - 0.1)
        vols.push(
          (P.wl = vol(
            { x0: P.f.x1, x1: P.s.x0, z0: z1 - 0.54, z1: z1 - 0.3 },
            0,
            hw + (Math.abs(hw - 2.75) < 0.1 ? 0.25 : 0),
            { ...e, blind: true },
          )),
        );
      vols.push(
        (P.l = vol({ x0: x0 - 0.05, x1: x0 + 0.2, z0: z0 + bar - 0.1, z1: P.f.z0 + 0.1 }, 0, Math.min(hw, 2.6) - 0.15, {
          ...e,
          blind: true,
        })),
      );
      if (n > 1 && kind === 2)
        vols.push(
          (P.u = vol({ x0: x0 + w * 0.35, x1: x1 + 0.3, z0: z0 + 0.3, z1: z0 + bar + 1.1 }, fh, n * fh + 0.35, up)),
        );
      P.dx = P.s.x0 + 0.95;
      P.c = { x0: x0 + 0.2, x1: P.s.x0, z0: z0 + bar, z1: P.f.z0 };
      if (gar) P.c.z1 = P.f.z0;
      P.car = gar ? { x0: x0 + 0.15, x1: P.f.x1 - 0.15, depth: f, pad: f, n: 1, empty: true } : null;
      return { ...P, vols };
    },
    draw(h, P, r, mb, lod) {
      const { b, s, f, c, u, x0, z1, n } = P,
        O = { hex: 0x5f6f88, sill: false, kind: 'fixed' },
        ck = r.pick(['gravel', 'wood', 'grass', 'stone']),
        tk = r.pick(['tree_sakura', 'round', 'pine', 'round']),
        fr = r.chance(0.35),
        T = r.i(0, 1),
        g = P.X;
      h.on(s, 'f', (w) => {
        w.put(w.c(P.dx), 0, 1.35, 2.55, (x) => {
          door(mb, x, 0.02, 0, 1.05, 2.35, { kind: 'panel', hex: P.k < 0.5 ? P.acc : 0x8f6a4a, step: 0.12 }, lod);
          lampWall(mb, x + 0.64 * (h.m > 0 ? 1 : -1), 1.8, 0, 'box', {}, lod);
        });
        w.win(w.L - w.c(P.dx) > w.c(P.dx) ? w.L - 0.75 : 0.75, 0.3, 0.45, 2.2, O);
        if (s.y1 > 4)
          w.loose(r, 2, 3.1, s.y1, O, [
            [2.1, 0.6],
            [1.5, 1.5],
            [0.5, 2],
            [1.2, 1.2],
          ]);
      });
      h.on(f, 'f', (w) => {
        if (P.gar) garage(w, w.L / 2, Math.min(w.L - 0.7, 4.7), mixHex(P.wall, 0x55657e, 0.35), 2.2);
        else {
          w.win(w.L * 0.3, 0.5, 0.35, 1.5, O);
          w.win(w.L * 0.62, 1.35, 1.8, 0.32, O);
          slats(w, w.L * 0.9 - 0.3, 0.12, 1, Math.min(2.4, f.y1 - 0.5), P.k < 0.5 ? 0xb98a5e : 0xa87650);
        }
        formwork(w, 0, f.y1, P.wall);
      });
      if (P.wl)
        h.on(P.wl, 'f', (w) => {
          if (w.L > 1.4) w.win(w.L / 2, 0.45, Math.min(1.2, w.L * 0.5), 0.35, O);
        });
      h.on(b, 'f', (w) => {
        const a = Math.min(w.c(c.x0), w.c(c.x1)),
          e = Math.max(w.c(c.x0), w.c(c.x1));
        w.win((a + e) / 2, 0.12, e - a - 0.7, 2.45, { ...O, nx: Math.max(2, Math.round((e - a) / 1.5)) });
        if (n > 1) {
          w.win((a + e) / 2, 3.95, (e - a) * 0.5, 1.5, { ...O, nx: 2 });
          w.loose(r, 1, 3.1, 6.2, O);
        }
      });
      h.on(s, 'l', (w) => {
        const a = w.c(c.z0 + 0.3),
          e = w.c(Math.min(c.z1, s.z1 - 0.4));
        if (Math.abs(e - a) > 1.6)
          w.win((a + e) / 2, 0.12, Math.abs(e - a) - 0.5, 2.3, {
            ...O,
            nx: Math.max(2, Math.round(Math.abs(e - a) / 1.4)),
          });
        if (s.y1 > 4) w.loose(r, 1, 3.1, s.y1, O);
      });
      if (u) {
        for (const x of 'frlb') h.on(u, x, (w) => w.loose(r, 2, u.y0, u.y1, O));
        h.under(u.x0, b.z1, u.x1, u.z1, u.y0, P.acc, u.mat).under(b.x1, u.z0, u.x1, b.z1, u.y0, P.acc, u.mat);
        if (s.y1 > 4)
          h.rail(
            [
              [s.x0 + 0.2, s.z1 - 0.3],
              [s.x0 + 0.2, u.z1],
            ],
            s.y1 + 0.3,
            { kind: 'glass', h: 0.8 },
          );
      }
      flanks(h, b, r, levels(n, 3.1), O, {
        p: 0.6,
        side: [
          [0.45, 2, 0.4],
          [0.9, 0.9, 1.2],
          [1.8, 0.45, 1.9],
        ],
      });
      h.on(s, 'r', (w) =>
        w.loose(r, 2, 0.2, 2.9, O, [
          [0.45, 1.9],
          [1.8, 0.45],
          [0.75, 0.75],
        ]),
      );
      const a = h.q(b);
      if (!u)
        roofClutter(
          mb,
          a.x0 + 0.3,
          a.z0 + 0.3,
          a.x1 - 0.3,
          a.z1 - 0.3,
          b.y1,
          r,
          { density: 0.15, house: false, solar: P.k > 0.5 },
          lod,
        );
      if (!lod && !u) skylight(mb, h.x((s.x0 + s.x1) / 2), z1 - 1.6, s.y1, { w: 1.2, d: 1.2, h: 0.35 });
      h.services(b, r);
      for (const [y, i] of [
        [s, 'r'],
        [b, 'r'],
        [b, 'l'],
      ])
        h.on(y, i, (w) => formwork(w, 0, Math.min(y.y1, 6.1), P.wall));
      h.site(
        {
          ground: 'gravel',
          wallMat: M.CONCRETE,
          gate: { x: clamp(P.dx, -g + 1.3, g - 1.3), w: 1.5 },
          door: [P.dx, s.z1],
          car: P.car,
          path: r.pick(['stone', 'concrete', 'setts']),
          drive: 'concrete',
          areas: [{ ...c, kind: ck }],
          front: null,
          side: { kind: 'block', h: 1.4, hex: P.wall },
          posts: { hex: P.wall, mat: M.CONCRETE, h: 1.3, w: 0.8 },
        },
        r,
      );
      const cx = (c.x0 + c.x1) / 2,
        cz = lerp(c.z0, c.z1, 0.55),
        cw = c.x1 - c.x0,
        cd = c.z1 - c.z0;
      if (cd > 1.8) {
        if (tk === 'tree_sakura') prop(mb, tk, h.x(cx - cw * 0.12), 0, cz, P.k * 6, 0.55);
        else yardTree(mb, h.x(cx - cw * 0.12), 0, cz, 4.2 + P.k * 1.6, { kind: tk }, r, lod);
        if (cd > 3.4) {
          const Q = h.q({ x0: cx + cw * 0.12, x1: c.x1 - 0.5, z0: c.z0 + 0.7, z1: c.z0 + 0.7 + cd * 0.3 });
          if (Q.x1 - Q.x0 > 0.9 && !lod) {
            mb.use(0xc6ccd0, M.CONCRETE);
            strip(mb, outline(Q), 0.2, 0, 0.28, { closed: true });
            mb.use(0x6fc4e6, M.WATER_STILL).box(Q.x0 + 0.1, 0.18, Q.z0 + 0.1, Q.x1 - 0.1, 0.18, Q.z1 - 0.1, 'Y');
          }
        }
      }
      if (fr && h.H < 0.35)
        h.border(P.wl ? f.x1 + 0.4 : x0 + 0.4, z1 + 0.25, P.dx - 1.2, P.Z - 0.25, { hedge: T > 0 }, r);
      h.plants({ trees: 1, h: [2.6, 3.8], shrubs: 6 }, r);
    },
  }),
  make({
    id: 'hm_villa',
    zh: '水平板泳池别墅',
    zones: { RES_LOW: 0.4, HILLSIDE: 0.7, SUBURB: 0.35 },
    w: [12.5, 24],
    d: [14, 26],
    floors: [1, 2],
    floorH: 3.2,
    int: [0.65, 1],
    plan(b, r) {
      const wall = vary(r, r.pick(WHITE), 0.03),
        roof = vary(r, r.pick([0xd3d8d8, 0xc3ccd2])),
        acc = vary(r, r.pick(WOOD)),
        stone = vary(r, r.pick(STONE)),
        m = r.sign(),
        { X, Z, H, step } = site(b),
        n = b.floors,
        fh = 3.2,
        sm = 1.05,
        k = r.next(),
        j = r.next(),
        over = r.f(0.7, 1.05),
        x0 = -X + sm + 0.3,
        x1 = X - sm - 0.3,
        z0 = -Z + 1.6,
        w = x1 - x0,
        bar = clamp(b.d * 0.36, 4.6, 7.6),
        wing = clamp(w * r.f(0.3, 0.36), 3.7, 6),
        f = Math.max(1.6, step + 0.6),
        z1 = Math.min(Z - f, z0 + bar + 9.5),
        gar = H < 0.35,
        flat = (o = {}) => ({ k: 'slab', over, th: 0.3, rim: 0xf4f2ec, ...o });
      const P = { X, Z, H, m, wall, roof, acc, stone, n, k, j, x0, x1, z0, z1, w, wing, gar, over };
      P.b = vol({ x0, x1, z0, z1: z0 + bar }, 0, fh, { hex: wall, roof: flat() });
      P.s = vol({ x0: x0 - 0.12, x1: x0 + wing, z0: z0 + bar - 1, z1 }, 0, fh - 0.45, {
        hex: stone,
        mat: k < 0.6 ? M.STONE : M.PLASTER,
        roof: { k: 'slab', over: 0.45, th: 0.26 },
      });
      const vols = [P.b, P.s];
      if (n > 1) {
        const a = j < 0.5 ? x0 + w * 0.12 : x0 + w * 0.38;
        P.u = vol(
          { x0: a, x1: a + w * (0.42 + 0.14 * k), z0: z0 + 0.45, z1: z0 + bar + (j < 0.5 ? 1.5 : 0.35) },
          fh + 0.3,
          2 * fh + 0.3,
          { hex: acc, mat: M.WOOD, roof: flat({ over: 0.75, th: 0.26 }) },
        );
        if (k > 0.6) {
          P.u.hex = wall;
          P.u.mat = M.PLASTER;
        }
        vols.push(P.u);
      }
      P.dx = P.s.x1 + 0.95;
      P.d0 = z0 + bar;
      P.car = gar
        ? { x0: P.s.x0 + 0.5, x1: P.s.x1 - 0.3, depth: Math.min(Z - z1, 5.3), n: 1, empty: Z - z1 < 4.9 }
        : null;
      return { ...P, vols };
    },
    draw(h, P, r, mb, lod) {
      const { b, s, u, x0, x1, z1, d0, X, Z, dx } = P,
        O = { hex: 0x5f6f88, sill: false, kind: 'fixed' },
        dk = r.pick(['wood', 'stone', 'plaza', 'wood']),
        fk = r.pick(['hedge', 'block', 'hedge', 'bars']),
        tree = r.pick([['tree_palm'], [], ['tree_zelkova'], []]),
        T = r.i(1, 3),
        rail = r.pick(['glass', 'glass', 'pipe']),
        px0 = dx + 1,
        px1 = X - 0.75,
        slide = r.chance(0.4);
      h.on(b, 'f', (w) => {
        const a = w.c(P.s.x1 + 0.3),
          e = w.c(x1 - 0.4),
          lo = Math.min(a, e),
          hi = Math.max(a, e);
        w.put(w.c(dx), 0, 1.3, 2.7, (x) =>
          door(mb, x, 0.02, 0, 1.15, 2.45, { kind: 'panel', hex: P.acc, step: 0.12 }, lod),
        );
        const g0 = h.m > 0 ? lo + 1.55 : lo,
          g1 = h.m > 0 ? hi : hi - 1.55;
        w.win((g0 + g1) / 2, 0.36, g1 - g0 - 0.3, 2.45, { ...O, nx: Math.max(2, Math.round((g1 - g0) / 1.5)) });
      });
      if (!lod) {
        mb.use(0xe9ecee, M.PLAIN);
        for (const t of [0.42, 1])
          mb.cyl(h.x(lerp(dx + 0.8, x1 - 0.1, t)), 0.34, d0 + P.over - 0.2, 0.06, 2.86, 8, { cap: false });
        mb.use(0xfff0cc, M.EMISSIVE, 90);
        for (const t of [0.1, 0.4, 0.7])
          h.box(lerp(dx, x1, t) - 0.08, 3.17, d0 + 0.4, lerp(dx, x1, t) + 0.08, 3.198, d0 + 0.56, 'xXyzZ');
      }
      h.on(s, 'f', (w) => {
        if (P.gar) garage(w, w.L / 2, Math.min(w.L - 0.9, 4.8), r.chance(0.5) ? P.acc : 0xdfe3e4, 2.25);
        else w.win(w.L / 2, 0.4, Math.min(2.6, w.L - 1), 2, { ...O, nx: 3 });
      });
      h.on(s, 'r', (w) => {
        const a = w.c(d0 + 1.4),
          e = w.c(z1 - 0.3),
          L = Math.abs(e - a);
        if (L > 1.8) w.win((a + e) / 2, 0.36, L - 0.4, 2.1, { ...O, nx: Math.max(2, Math.round(L / 1.4)) });
      });
      if (u) {
        h.on(u, 'f', (w) => {
          if (P.k < 0.5) w.win(w.L / 2, u.y0 + 0.35, w.L * 0.72, 2.2, { ...O, nx: 4 });
          else w.row(2, u.y0 + 0.5, Math.min(2.2, w.L * 0.3), 1.9, { ...O, nx: 2 });
        });
        const Y = b.y1 + 0.3,
          e = P.over - 0.18;
        for (const q of 'lrb')
          h.on(u, q, (w) => {
            if (q === 'r' && u.x1 + 1 < x1)
              for (const z of [d0 + e, P.z0 - e]) w.claim(w.c(z) - 0.06, w.c(z) + 0.06, Y, Y + 1.05);
            /* the railing of the deck ends here */ w.loose(r, 2, u.y0, u.y1, O);
          });
        if (u.x1 + 1 < x1)
          h.rail(
            [
              [u.x1 + 0.02, d0 + e],
              [x1 + e, d0 + e],
              [x1 + e, P.z0 - e],
              [u.x1 + 0.02, P.z0 - e],
            ],
            Y,
            { kind: rail, h: 1 },
          );
        if (u.z1 > d0 + 0.8) {
          h.under(u.x0, d0 + P.over, u.x1, u.z1, u.y0, P.wall);
        }
        if (x1 - u.x1 > 3) {
          const a = h.x((u.x1 + x1) / 2);
          cafeTables(mb, a - 1.1, d0 - 2.6, a + 1.1, d0 - 0.2, Y, {}, r, lod);
        }
      } else skylight(mb, h.x(lerp(x0, x1, 0.6)), (P.z0 + d0) / 2, b.y1 + 0.3, { w: 1.6, d: 1.6, h: 0.4 }, lod);
      {
        const v = u || b,
          q = h.q(v);
        if (P.j > 0.45)
          solarArray(
            mb,
            q.x0 + 0.5,
            q.z0 + 0.5,
            lerp(q.x0, q.x1, u ? 0.75 : 0.38),
            q.z0 + 3.2,
            v.y1 + (u ? 0.26 : 0.3),
            {},
            lod,
          );
      }
      flanks(h, b, r, [0], O, {
        back: [
          [2.4, 0.7, 1.7],
          [1.7, 1.95, 0.15],
          [0.9, 1.2, 1],
        ],
      });
      h.on(s, 'l', (w) => w.row(2, 1.6, 1.5, 0.7, O));
      h.services(b, r);
      h.occ.push({ x0: dx - 0.7, x1: dx + 0.7, z0: d0, z1: Z });
      const D = { x0: px0, x1: px1, z0: d0 + 0.02, z1: Math.min(z1 + 0.4, Z - 1.1) },
        dw = D.x1 - D.x0,
        dd = D.z1 - D.z0,
        pz = d0 + dd * 0.5;
      if (dw > 2.6 && dd > 3.6) pool(h, D, { x0: D.x0 + 0.55, x1: D.x1 - 0.6, z0: pz, z1: D.z1 - 0.55 }, dk, r);
      else h.areas = [{ ...D, kind: 'wood' }];
      const rk = r.pick([P.wall, P.stone, 0xe9e4d8]);
      h.site(
        {
          ground: 'grass',
          areas: h.areas,
          gate: { x: gateX(P, dx) },
          door: [dx, d0],
          car: P.car,
          path: r.pick(['stone', 'plaza', 'setts']),
          drive: r.pick(['setts', 'plaza', 'concrete']),
          front: { kind: fk, h: fk === 'hedge' ? 1.35 : 1.25, hex: fk === 'block' ? rk : undefined },
          side: { kind: r.pick(['block', 'hedge', 'wood']), h: 1.6 },
          posts: { hex: P.stone, mat: M.STONE, h: 1.65, w: 0.55 },
          leaf: 'slats',
          leafHex: 0x5f6f88,
          slide,
        },
        r,
      );
      h.plants({ big: tree, trees: T, h: [3, 5], kinds: ['round', 'column', 'sakura'], shrubs: 9 }, r);
    },
  }),
  make({
    id: 'hm_woodglass',
    zh: '木构玻璃宅',
    zones: { RES_LOW: 0.45, HILLSIDE: 0.8, SUBURB: 0.4 },
    w: [9, 21],
    d: [11, 24],
    floors: [1, 2],
    floorH: 3,
    plan(b, r) {
      const wood = vary(r, r.pick(WOOD)),
        roof = vary(r, r.pick([0x6b7787, 0x5f6f88, 0x7f8c98, 0x6f8f86, 0x8c6a5a])),
        kind = r.i(0, 2),
        second = r.pick([0xf3eadb, 0xeef1f2, 0x8a93a0, 0xd9cdb8]),
        m = r.sign(),
        n = b.floors,
        k = r.next(),
        o = room(b, r, { W: [6.6, 13], D: [5.8, 11], fy: [0.18, 0.34] }),
        { q, w, d } = o,
        H = n === 1 ? 3 : 5.3,
        vols = [],
        T = { hex: wood, mat: M.WOOD },
        P = { ...o, m, roof, wood, second, kind, n, k };
      if (kind === 0) {
        const wg = clamp(w * 0.3, 2.1, 3.6);
        P.a = vol({ ...q, x0: q.x0 + wg }, 0, H, {
          ...T,
          roof: { k: 'gable', axis: 'z', rise: (w - wg) * lerp(0.2, 0.36, k), over: 0.75, mat: M.ROOF_METAL },
        });
        P.e = vol({ x0: q.x0, x1: q.x0 + wg, z0: q.z0 + 0.6, z1: q.z1 - 1.3 }, 0, 2.75, {
          hex: second,
          roof: { k: 'slab', over: 0.3, th: 0.24, rim: roof },
        });
        vols.push(P.a, P.e);
        P.dx = q.x0 + wg / 2;
        P.dz = P.e.z1;
      } // big glazed gable towards the street
      else if (kind === 1) {
        const x = q.x0 + w * lerp(0.36, 0.46, k);
        P.a = vol({ ...q, x0: x }, 0, H, { ...T, roof: { k: 'shed', high: 'r', rise: (q.x1 - x) * 0.26, over: 0.6 } });
        P.e = vol({ ...q, x1: x + 0.0, z0: q.z0 + 0.8, z1: q.z1 - 1.1 }, 0, H - 0.05, {
          hex: second,
          roof: { k: 'shed', high: 'l', rise: (x - q.x0) * 0.24, over: 0.55 },
        });
        vols.push(P.a, P.e);
        P.dx = x - 0.95;
        P.dz = P.e.z1;
      } // butterfly
      else {
        P.a = vol(q, 0, H, {
          ...T,
          base: n > 1 ? { h: 2.7, hex: second, mat: M.PLASTER } : undefined,
          roof: {
            k: 'gable',
            axis: 'x',
            rise: d * lerp(0.17, 0.25, k),
            over: 0.95,
            mat: k < 0.5 ? M.ROOF_METAL : M.ROOF_SHINGLE,
          },
        });
        vols.push(P.a);
        P.dx = q.x0 + 1.1;
        P.dz = q.z1;
      } // long house under wide eaves
      return { ...P, vols };
    },
    draw(h, P, r, mb, lod) {
      const { a, e, kind, n, Z, dx, dz } = P,
        F = mixHex(P.wood, 0x6b4f3a, 0.45),
        O = { hex: F, sill: false, kind: 'fixed' },
        H = a.y1,
        fk = r.pick(['wood', 'hedge', 'stone', null]),
        dep = Math.min(2.4, P.f - 0.6, P.step ? P.f - P.step - 0.9 : 9),
        T = r.i(2, 4),
        ch = r.chance(0.6),
        dg = r.pick([0x5f8a78, 0x5f6f88, 0x8f6a4a, 0xb5614c]),
        pg = r.chance(0.4);
      h.on(e || a, 'f', (w) => {
        w.put(w.c(dx), 0, 1.35, 2.5, (x) => {
          door(mb, x, 0.02, 0, 1, 2.2, { kind: 'panel', hex: dg, step: 0.14 }, lod);
          lampWall(mb, x + 0.62, 1.75, 0, 'globe', {}, lod);
        });
        if (e && kind === 1) {
          w.win(w.L - w.c(dx), 0.5, Math.min(1.7, w.L - 2.4), 1.8, O);
          if (n > 1) w.win(w.L / 2, 3.4, w.L - 1.1, 1.3, { ...O, nx: 3 });
        }
      });
      if (kind === 0)
        h.on(a, 'f', (w) => {
          glassGable(mb, w.L, 0.22, H, a.roof.rise, Math.max(3, Math.round(w.L / 1.5)), F, lod, 0.45);
          w.claim(0, w.L, 0, H);
          if (n > 1 && !lod) mb.use(F, M.WOOD).box(0.45, 2.62, 0.02, w.L - 0.45, 2.9, 0.2, 'xXyYZ');
        });
      else if (kind === 1)
        h.on(a, 'f', (w) => {
          for (let i = 0; i < n; i++)
            w.win(w.L / 2, 0.2 + i * 2.75, w.L - 0.9, i ? 2.1 : 2.35, { ...O, nx: Math.max(2, Math.round(w.L / 1.5)) });
        });
      else
        h.on(a, 'f', (w) => {
          const s = h.m > 0 ? [2.1, w.L - 0.5] : [0.5, w.L - 2.1];
          w.win((s[0] + s[1]) / 2, 0.2, s[1] - s[0], 2.3, { ...O, nx: Math.max(3, Math.round((s[1] - s[0]) / 1.4)) });
          if (n > 1) {
            w.win(w.L / 2, 3.35, w.L - 1.4, 1.35, { ...O, nx: Math.round(w.L / 1.2) });
          }
        });
      if (kind === 1 && a.roof)
        h.on(a, 'r', (w) => {
          w.top = H + a.roof.rise;
          w.win(w.L / 2, H - 0.25 + 0.1, w.L - 1.2, a.roof.rise * 0.72, { ...O, nx: Math.round(w.L / 1.3) });
        });
      if (kind === 0)
        h.on(a, 'b', (w) => {
          gableTimber(mb, w.L, H, a.roof.rise, F, lod);
        });
      flanks(h, a, r, n > 1 ? [0, 2.75] : [0], O, {
        side: [
          [1.5, 0.6, 1.7],
          [0.7, 1.7, 0.4],
          [1.2, 1.2, 0.9],
        ],
      });
      if (e) flanks(h, e, r, [0], O, { p: 0.5 });
      if (ch) {
        const k = a.roof.k === 'gable' ? a.y1 + a.roof.rise * 0.55 : a.y1 - 0.2,
          x = kind === 2 ? a.x0 + (a.x1 - a.x0) * 0.72 : a.x1 - 0.95;
        chimney(
          mb,
          h.x(x),
          lerp(a.z0, a.z1, kind === 2 ? 0.32 : 0.4),
          k,
          2.3,
          { w: 0.95, d: 0.75, hex: 0xc9bfae, mat: M.STONE, pots: 1 },
          lod,
        );
      }
      if (kind === 2) {
        h.onSlope(a, 'f', 1.2, Math.min(5.5, a.x1 - a.x0 - 1.4), 0.5, Math.min(2.4, P.d / 2 - 0.6));
        if (!lod) {
          mb.use(F, M.WOOD);
          const nP = Math.max(2, Math.round((a.x1 - a.x0) / 2.6));
          for (let i = 0; i <= nP; i++)
            mb.cbox(
              h.x(lerp(a.x0 + 0.1, a.x1 - 0.1, i / nP)),
              0,
              a.z1 + 0.72,
              0.12,
              a.y1 - ((0.95 * a.roof.rise) / (P.d / 2)) * 0.76,
              0.12,
              'xXzZ',
            );
        }
      } else if (kind === 0)
        h.onSlope(a, P.k < 0.5 ? 'r' : 'l', 0.8, Math.min(5.2, P.d - 1), 0.4, Math.min(2.2, P.w * 0.3));
      const D = { x0: kind === 2 ? dx + 0.9 : a.x0 + 0.05, x1: a.x1 + 0.3, z0: a.z1, z1: a.z1 + dep };
      if (P.car && D.x0 < P.car.x1 + 0.2 && D.z1 > Z - P.car.depth - 0.2) D.x0 = P.car.x1 + 0.25;
      if (dep > 0.9 && D.x1 - D.x0 > 1.4) {
        const Q = h.q(D);
        mb.use(mixHex(P.wood, 0xd9c7a8, 0.35), M.WOOD).box(Q.x0, 0, Q.z0, Q.x1, 0.2, Q.z1, 'xXYZ');
        if (dep > (kind === 2 ? 2.3 : 1.7))
          cafeTables(
            mb,
            lerp(Q.x0, Q.x1, 0.45),
            Q.z0 + (kind === 2 ? 0.85 : 0.2),
            Q.x1 - 0.2,
            Q.z1 - 0.1,
            0.2,
            { umbrella: pg },
            r,
            lod,
          );
        h.occ.push(D);
      }
      h.services(a, r, { sides: 'rb' });
      h.site(
        {
          ground: 'grass',
          gate: { x: gateX(P, dx) },
          door: [dx, dz],
          car: P.car,
          path: r.pick(['stone', 'wood', 'gravel']),
          drive: r.pick(['gravel', 'setts', 'concrete']),
          front: fk && {
            kind: fk,
            h: { wood: 1.3, hedge: 1.1, stone: 0.8 }[fk],
            hex: fk === 'wood' ? P.wood : undefined,
          },
          side: { kind: r.pick(['wood', 'hedge', 'bamboo']), h: 1.6 },
          posts: { hex: 0xb98a5e, mat: M.WOOD, h: 1.45, w: 0.6, one: true },
        },
        r,
      );
      h.plants({ trees: T, h: [3.2, 5.6], shrubs: 10, kinds: ['round', 'round', 'pine', 'sakura'] }, r);
    },
  }),
  make({
    id: 'hm_medit',
    zh: '地中海别墅',
    zones: { RES_LOW: 0.4, HILLSIDE: 0.8, SUBURB: 0.45 },
    w: [9, 23],
    d: [12, 25],
    floors: [2, 3],
    floorH: 3.1,
    plan(b, r) {
      const wall = vary(r, r.pick(STUCCO)),
        roof = vary(r, r.pick(CLAY)),
        trim = r.pick([0xf6f4ee, 0xe9d3b4, 0xf2ebdc]),
        sh = r.pick([0x5f8a78, 0x5f7fa6, 0x8c5f4e, 0x6e8a78]),
        m = r.sign(),
        k = r.next(),
        n = b.floors,
        fh = 3.1,
        o = room(b, r, { W: [7, 14.5], D: [7.2, 12], fy: [0.16, 0.3] }),
        { q, w, d } = o,
        lg = clamp(d * 0.22, 1.5, 2.4),
        tw = clamp(w * 0.32, 2.7, 3.7),
        R = (v, s = 0.36, over = 0.45) => ({ k: 'hip', rise: (Math.min(v.x1 - v.x0, v.z1 - v.z0) / 2) * s, over }),
        P = { ...o, m, wall, roof, trim, sh, k, n, lg };
      const wg = w > 11.2 ? 3.6 : 0,
        H = 2 * fh - 0.1;
      P.a = vol({ ...q, x0: q.x0 + wg, z1: q.z1 - lg }, 0, H, { hex: wall });
      P.a.roof = R(P.a, 0.38);
      const zt = q.z1 - lg - Math.min(1.6, d * 0.2);
      P.t = vol({ x0: q.x1 - tw, x1: q.x1 + 0.12, z0: zt, z1: q.z1 + 0.3 }, 0, n > 2 ? H + 2.7 : H + 0.9, {
        hex: k < 0.5 ? wall : mixHex(wall, 0xffffff, 0.35),
      });
      P.t.roof = R(P.t, 0.5, 0.4);
      P.vols = [P.a, P.t];
      if (wg) {
        P.g = vol({ x0: q.x0, x1: q.x0 + wg + 0.3, z0: q.z0 + 0.5, z1: q.z1 - 0.4 }, 0, 2.75, { hex: wall });
        P.g.roof = R(P.g, 0.4, 0.35);
        P.vols.push(P.g);
        if (o.H < 0.35)
          P.car = {
            x0: q.x0 + 0.35,
            x1: q.x0 + wg - 0.25,
            depth: Math.min(5.3, o.Z - P.g.z1),
            pad: o.Z - P.g.z1,
            n: 1,
            empty: o.Z - P.g.z1 < 4.9,
          };
        else if (o.car && o.car.x1 > q.x0 && o.f < 5.75) P.car = null;
      }
      P.L = { x0: P.a.x0, x1: P.t.x0 };
      P.dx = P.t.x0 - 1.15;
      if (P.car && P.dx < P.car.x1 + 1) P.dx = (P.L.x0 + P.L.x1) / 2;
      return P;
    },
    draw(h, P, r, mb, lod) {
      const { a, t, g, L, lg, q, dx, sh, trim, n } = P,
        O = { kind: 'casement', hex: 0xf4f1e6, shutters: sh, sillHex: trim },
        A = { kind: 'arch', trim, hex: 0x8f6a4a },
        fl = r.pick(FLOWER),
        k = r.i(0, 1),
        rail = r.pick(['bars', 'balustrade', 'wall']),
        iv = r.chance(0.5),
        T = r.i(2, 4),
        H = 2.95,
        LW = L.x1 - L.x0,
        nA = Math.max(1, Math.round(LW / 2.1)),
        w3 = { hex: P.wall };
      {
        const x0 = h.m > 0 ? L.x0 : -L.x1,
          x1 = x0 + LW,
          z1 = q.z1,
          y = 0.16;
        mb.use(0xe0b48e, M.TILE_SMALL).box(x0, 0, a.z1, x1, y, z1 + 0.35, 'xXYZ');
        onWall(mb, x0, z1, x1, z1, (l) => arcade(mb, l, y, H - y, nA, w3, lod));
        h.on(a, 'f', (w) => w.claim(0, w.L, H - 0.05, H + 1.15));
        if (!g) {
          const X0 = h.x(L.x0),
            s = h.m > 0;
          s
            ? onWall(mb, X0, a.z1, X0, z1, (l) => arcade(mb, l, y, H - y, 1, w3, lod))
            : onWall(mb, X0, z1, X0, a.z1, (l) => arcade(mb, l, y, H - y, 1, w3, lod));
        }
        const Q = { x0: x0 - (h.m > 0 ? 0.12 : 0), x1: x1 + (h.m > 0 ? 0 : 0.12) };
        mb.use(trim, M.PLASTER).box(Q.x0, H, a.z1, Q.x1, H + 0.2, z1 + 0.12, 'xXyZ');
        mb.use(0xd9a884, M.TILE_SMALL).box(Q.x0, H + 0.2, a.z1, Q.x1, H + 0.2, z1 + 0.12, 'Y');
        const p = [
          [L.x0 + 0.06, a.z1 + 0.02],
          [L.x0 + 0.06, z1 - 0.06],
          [L.x1 - 0.02, z1 - 0.06],
        ];
        if (rail === 'balustrade') balusters(h, p, H + 0.2, trim);
        else h.rail(p, H + 0.2, { kind: rail, h: 0.95, hex: rail === 'wall' ? P.wall : 0x55657e });
        h.occ.push({ x0: L.x0, x1: L.x1, z0: a.z1, z1: z1 + 0.4 });
        if (!lod) {
          mb.use(0xfff0cc, M.EMISSIVE, 110).cbox(
            h.x((L.x0 + L.x1) / 2),
            H - 0.45,
            (a.z1 + z1) / 2,
            0.2,
            0.3,
            0.2,
            'xXyYzZ',
          );
          mb.use(0x55657e, M.PLAIN).cbox(h.x((L.x0 + L.x1) / 2), H - 0.15, (a.z1 + z1) / 2, 0.03, 0.15, 0.03, 'xXzZ');
        }
      }
      h.on(a, 'f', (w) => {
        w.put(w.c(dx), 0.16, 1.4, 2.4, (x) => door(mb, x, 0.18, 0, 1.15, 2.2, { kind: 'panel', hex: 0x8f6a4a }, lod));
        w.win(w.c(lerp(L.x0, L.x1, 0.22)), 0.6, 1.2, 1.7, { ...O, shutters: undefined });
        const m = Math.max(1, Math.round(LW / 2.6));
        for (let i = 0; i < m; i++) {
          const u = w.c(lerp(L.x0, L.x1, (i + 0.5) / m));
          w.used = [];
          w.win(u, H + 0.28, 1.1, 2.05, { ...O, sill: false, trim: k ? trim : undefined });
        }
      });
      h.on(t, 'f', (w) => {
        const c = w.L / 2;
        w.win(c, 0.75, Math.min(1.5, w.L - 1.3), 1.9, A);
        w.win(c, 3.75, 1.0, 1.45, { ...O, flowers: fl });
        if (n > 2) w.row(2, 6.55, 0.75, 1.45, { ...A, sill: false, nx: 1 });
        else w.win(c, 5.95, 0.6, 0.6, { kind: 'round', trim });
      });
      for (const s of 'rl')
        h.on(t, s, (w) => {
          w.win(w.L / 2, 3.75, 0.9, 1.4, O);
          if (n > 2) w.row(Math.max(1, Math.round(w.L / 1.5)), 6.55, 0.75, 1.45, { ...A, sill: false, nx: 1 });
        });
      if (n > 2) h.on(t, 'b', (w) => w.row(2, 6.55, 0.75, 1.45, { ...A, sill: false, nx: 1 }));
      if (g) {
        h.on(g, 'f', (w) => {
          if (h.H < 0.35) garage(w, w.L / 2, 2.7, 0x9f7a56, 2.15);
          else w.win(w.L / 2, 0.5, 1.5, 1.7, A);
        });
        flanks(h, g, r, [0], O, { p: 0.6, sides: 'lb', back: [[1, 1.2, 1]] });
      }
      flanks(h, a, r, [0, 3], O, {
        side: [
          [0.9, 1.2, 1],
          [0.7, 1, 1.2],
        ],
        back: [
          [1.1, 1.3, 0.95],
          [1.5, 2, 0.12],
          [0.9, 1.2, 1],
        ],
      });
      h.services(a, r, { pipe: 0xc98468 });
      chimney(
        mb,
        h.x(lerp(a.x0, a.x1, 0.3)),
        lerp(a.z0, a.z1, 0.36),
        a.y1 + a.roof.rise * 0.4,
        a.roof.rise * 0.75 + 0.5,
        { w: 0.7, d: 0.6, hex: P.wall, mat: M.PLASTER, pots: 1 },
        lod,
      );
      if (iv)
        h.on(t, 'f', (w) => ivy(mb, 0.1, Math.min(0.75, w.L * 0.24), 0, 4.6, lod * 0.1, { hex: 0xd77fb4 }, r, lod));
      const fk = r.pick(['plaster', 'bars', 'plaster', 'stone']);
      for (const s of [0.18, 0.82]) planterPot(mb, h.x(lerp(L.x0, L.x1, s)), 0.16, q.z1 + 0.16 - lg * 0.4, 0.2, r, lod);
      h.site(
        {
          ground: r.pick(['gravel', 'grass', 'plaza']),
          gate: { x: gateX(P, dx) },
          door: [dx, q.z1 + 0.35],
          car: P.car,
          path: r.pick(['brick', 'plaza', 'tile']),
          drive: r.pick(['setts', 'plaza', 'gravel']),
          front: {
            kind: fk,
            h: { plaster: 1.35, bars: 1.4, stone: 0.95 }[fk],
            hex: fk === 'plaster' ? P.wall : undefined,
            cap: fk === 'plaster' ? P.roof : undefined,
          },
          side: { kind: 'block', h: 1.6, hex: mixHex(P.wall, 0xcdd2d2, 0.4) },
          posts: { hex: P.wall, mat: M.PLASTER, h: 1.75, w: 0.5, lamp: true, cap: P.roof },
          leaf: 'bars',
          leafHex: 0x55657e,
          slide: r.chance(0.3),
        },
        r,
      );
      h.plants(
        {
          big: P.k > 0.75 && P.X > 6.5 ? ['tree_palm'] : [],
          trees: T,
          h: [2.8, 5.4],
          kinds: ['column', 'column', 'round'],
          shrubs: 8,
          flowers: 0.55,
        },
        r,
      );
    },
  }),
  make({
    id: 'hm_cottage',
    zh: '英式乡村小屋',
    zones: { RES_LOW: 0.45, HILLSIDE: 0.3, SUBURB: 0.7 },
    w: [8, 17],
    d: [10, 23],
    floors: [2, 2],
    floorH: 2.7,
    int: [0.5, 1],
    plan(b, r) {
      const kind = r.i(0, 2),
        up = vary(r, r.pick([0xf4f1ea, 0xf3eadb, 0xf2e4d0])),
        brick = vary(r, r.pick(BRICK)),
        roof = vary(r, r.pick([0x8c5f4e, 0xb5614c, 0x6b7787, 0x7a6a78, 0x5f6f88])),
        stone = vary(r, r.pick(STONE)),
        wood = r.pick([0x7d5f45, 0x6b5a50, 0x8f6a4a, 0x5f6f88]),
        m = r.sign(),
        k = r.next(),
        o = room(b, r, { W: [5.8, 11.5], D: [5.8, 8.2], fy: [0.18, 0.34], back: 1.5 }),
        { q, w, d } = o,
        E = 4.55,
        cw = clamp(w * r.f(0.4, 0.48), 2.8, 4.4),
        out = Math.min(1.1, o.f - 1.4, o.step ? o.f - o.step - 0.15 : 9),
        P = { ...o, m, kind, wall: kind === 2 ? stone : up, up, brick, roof, stone, wood, k };
      const S =
          kind === 0
            ? { hex: up, base: { h: 2.55, hex: brick, mat: M.BRICK } }
            : kind === 1
              ? { hex: brick, mat: M.BRICK }
              : { hex: stone, mat: M.STONE },
        km = lerp(0.88, 1.08, k),
        rise = (d / 2) * km,
        mat = kind === 2 ? M.ROOF_SHINGLE : M.ROOF_TILE;
      P.a = vol({ ...q, z1: q.z1 - 0.0 }, 0, E, {
        ...S,
        roof: {
          k: 'gable',
          axis: 'x',
          rise,
          over: 0.38,
          mat,
          gable: kind === 0 ? up : S.hex,
          gableMat: kind === 0 ? M.PLASTER : S.mat,
        },
      });
      const rc = (cw / 2) * 1.2,
        right = r.chance(0.5),
        x0 = right ? q.x1 - cw - 0.47 : q.x0 + 0.47;
      P.c = vol(
        { x0, x1: x0 + cw, z1: q.z1 + Math.max(0.5, out), z0: q.z1 - Math.min(d * 0.45, rc / km + 0.25) },
        0,
        E + 0.12,
        {
          ...S,
          base: S.base && { ...S.base, h: S.base.h },
          roof: {
            k: 'gable',
            axis: 'z',
            rise: rc,
            over: 0.38,
            mat,
            gable: kind === 1 ? up : S.hex,
            gableMat: kind === 1 ? M.PLASTER : S.mat,
          },
        },
      );
      P.right = right;
      P.out = Math.max(0.5, out);
      P.dx = right ? P.c.x0 - 1.08 : P.c.x1 + 1.08;
      if (P.car && !right && P.car.x1 > Math.min(P.dx - 0.8, P.c.x0 - 0.15) && o.f - P.out < 5.8)
        P.car = q.x0 + o.X > 3.3 ? P.car : null;
      return { ...P, vols: [P.a, P.c] };
    },
    draw(h, P, r, mb, lod) {
      const { a, c, q, kind, dx, wood, X, Z, right } = P,
        W = {
          kind: r.pick(['grid', 'grid', 'casement']),
          hex: kind === 0 ? 0xf4f1e6 : 0xf6f4ee,
          ny: 3,
          nx: 3,
          sillHex: kind === 1 ? P.up : 0xe0d6c4,
        },
        fl = r.pick(FLOWER),
        fk = r.pick(['picket', 'hedge', 'brick', 'stone', 'picket']),
        T = r.i(1, 3),
        dh = r.pick([0x5f8a78, 0xb5614c, 0x5f7fa6, 0x8f6a4a, 0x7a6a98]),
        rose = r.chance(0.6),
        bay = r.chance(0.65),
        E = a.y1,
        por = r.pick(['gable', 'lean', 'gable']);
      h.on(c, 'f', (w) => {
        const m = w.L / 2;
        if (bay) {
          w.put(m, 0, 2.3, 2.75, () =>
            bayWindow(
              mb,
              m,
              0.28,
              0,
              Math.min(2.2, w.L - 0.9),
              2.05,
              {
                kind: 'canted',
                d: 0.62,
                wall: kind === 0 ? P.brick : c.hex,
                mat: kind === 0 ? M.BRICK : c.mat,
                roof: P.roof,
                sill: 0.6,
                bottom: false,
                ny: 2,
              },
              lod,
            ),
          );
          if (!lod)
            mb.use(P.stone, M.STONE).box(
              m - Math.min(2.2, w.L - 0.9) / 2 + 0.1,
              0,
              0,
              m + Math.min(2.2, w.L - 0.9) / 2 - 0.1,
              0.16,
              0.5,
              'xXZ',
            );
        } else w.win(m, 0.75, 1.7, 1.4, { ...W, trim: kind === 1 ? P.up : undefined, flowers: fl });
        w.win(m, 3.25, 1.5, 1.15, { ...W, flowers: bay ? fl : undefined });
        w.top = E + 3;
        if (kind === 0) timber(w, 2.6, c.y1, wood, 0.7);
        if (kind !== 2) gableTimber(mb, w.L, c.y1, c.roof.rise, wood, lod);
        else if (!lod) windowGeo(mb, m, c.y1 + 0.45, 0, 0.5, 0.75, { kind: 'arch', trim: 0xe6dcc8, nx: 1 }, lod);
      });
      if (kind === 0)
        for (const s of 'lr')
          h.on(c, s, (w) =>
            timber(
              w.claim(...ordered(w.c(c.z0), w.c(a.z1 + 0.44)), E - 0.45, E + 0.2),
              2.6,
              c.y1 - 0.02,
              wood,
              0.75,
              false,
            ),
          );
      h.on(a, 'f', (w) => {
        w.put(w.c(dx), 0, 1.25, 2.55, (x) => {
          door(mb, x, 0.02, 0, 0.95, 2.05, { kind: 'panel', hex: dh, step: 0.15 }, lod);
          lampWall(mb, x + 0.68, 1.75, 0, 'arm', {}, lod);
        });
        const lo = right ? a.x0 + 0.3 : dx + 1,
          hi = right ? dx - 1 : a.x1 - 0.3;
        if (hi - lo > 1.2) {
          w.win(w.c((lo + hi) / 2), 0.9, Math.min(1.6, hi - lo - 0.3), 1.25, { ...W, flowers: fl });
        }
        const u0 = right ? a.x0 : c.x1,
          u1 = right ? c.x0 : a.x1;
        w.win(w.c((u0 + u1) / 2), 3.1, Math.min(1.3, u1 - u0 - 0.8), 1.05, W);
        if (kind === 0) {
          w.claim(...ordered(w.c(c.x0 - 0.42), w.c(c.x1 + 0.42)), E - 0.45, E);
          w.claim(...ordered(w.c(dx - 1.02), w.c(dx + 1.02)), 2.5, por === 'gable' ? 3.75 : 3.3);
          timber(w, 2.6, E, wood);
        }
      });
      {
        const px = h.x(dx),
          y = 2.62,
          D = 1.15;
        if (por === 'gable') {
          gableRoof(
            mb,
            px - 0.95,
            a.z1 - 0.02,
            px + 0.95,
            a.z1 + D,
            y,
            0.95,
            { axis: 'z', over: 0.14, th: 0.12, hex: P.roof, gable: kind === 2 ? P.stone : P.up, ridge: false },
            lod,
          );
        } else
          leanTo(
            mb,
            px - 0.95,
            a.z1,
            px + 0.95,
            a.z1 + D,
            y,
            { rise: 0.55, high: 'b', over: 0.14, hex: P.roof, mat: M.ROOF_SHINGLE, wall: P.up },
            lod,
          );
        if (!lod) {
          mb.use(wood, M.WOOD);
          for (const s of [-1, 1]) {
            mb.cbox(px + s * 0.84, 0, a.z1 + D - 0.13, 0.13, y, 0.13, 'xXzZ');
            beam(
              mb,
              [px + s * 0.84, y - 0.5, a.z1 + D - 0.13],
              [px + s * 0.84, y - 0.06, a.z1 + D - 0.6],
              0.08,
              0.08,
              false,
            );
          }
          mb.box(px - 0.9, y - 0.12, a.z1 + D - 0.16, px + 0.9, y, a.z1 + D - 0.1, 'xXyzZ');
        }
        h.occ.push({ x0: dx - 1, x1: dx + 1, z0: a.z1, z1: a.z1 + D });
      }
      for (const s of 'lr')
        h.on(a, s, (w) => {
          const m = w.L / 2,
            up2 = 3.2;
          w.win(m + 0.9, up2, 0.9, 1.05, W);
          if (s === (right ? 'l' : 'r')) {
            const H = E + a.roof.rise + 0.9;
            w.put(m, 0, 1.25, E - 0.1, (x) => {
              mb.use(kind === 2 ? P.stone : P.brick, kind === 2 ? M.STONE : M.BRICK);
              mb.box(x - 0.6, 0, 0, x + 0.6, 2.6, 0.55, 'xXZ');
              if (!lod) {
                mb.quad([x - 0.6, 2.6, 0.55], [x + 0.6, 2.6, 0.55], [x + 0.42, 3.1, 0.55], [x - 0.42, 3.1, 0.55]);
                mb.quad([x + 0.6, 2.6, 0.55], [x + 0.6, 2.6, 0], [x + 0.42, 3.1, 0], [x + 0.42, 3.1, 0.55]);
                mb.quad([x - 0.6, 2.6, 0], [x - 0.6, 2.6, 0.55], [x - 0.42, 3.1, 0.55], [x - 0.42, 3.1, 0]);
              }
              mb.box(x - 0.42, lod ? 2.6 : 3.1, 0, x + 0.42, H, 0.55, 'xXZz');
              if (lod) return mb.box(x - 0.42, H, 0, x + 0.42, H, 0.55, 'Y');
              mb.use(0xe6dfd2, M.CONCRETE).box(x - 0.5, H, -0.07, x + 0.5, H + 0.14, 0.62, 'xXyYzZ');
              mb.use(0xd98b66, M.PLAIN);
              for (const e of [-0.2, 0.2]) mb.cyl(x + e, H + 0.14, 0.28, 0.12, 0.42, 7, { r1: 0.09 });
            });
          }
          if (kind === 0) {
            timber(w, 2.6, E, wood, 0.95);
            gableTimber(mb, w.L, E, a.roof.rise, wood, lod);
          } else w.win(m - 0.7, 0.95, 0.9, 1.15, W);
        });
      flanks(h, a, r, [0, 2.35], W, {
        sides: 'b',
        p: 0.9,
        back: [
          [1.4, 1.15, 0.9],
          [1.1, 1.1, 0.95],
        ],
      });
      h.services(a, r, { sides: 'b', pipe: 0x7f8c98 });
      {
        const u = right ? (a.x0 + c.x0) / 2 : (a.x1 + c.x1) / 2,
          k = a.roof.rise / (P.d / 2),
          s = 0.9;
        if (Math.abs(right ? c.x0 - a.x0 : a.x1 - c.x1) > 2.6)
          dormer(
            mb,
            h.x(u),
            E + 0.16 + k * s,
            a.z1 - s,
            1.3,
            1.05,
            { k, kind: 'gable', wall: P.up, roof: P.roof, roofMat: a.roof.mat },
            lod,
          );
      }
      if (rose)
        h.on(c, right ? 'l' : 'r', (w) => {
          if (w.L > 0.4) ivy(mb, 0.05, w.L - 0.05, 0, 2.3, lod * 0.1, { hex: fl }, r, lod);
        });
      h.border(
        right ? c.x0 + 0.1 : Math.max(c.x0, P.car ? P.car.x1 + 0.4 : -99),
        c.z1 + (bay ? 0.8 : 0.1),
        c.x1 - 0.1,
        c.z1 + (bay ? 1.4 : 0.75),
        { kerb: false },
        r,
      );
      h.site(
        {
          ground: 'grass',
          gate: { x: gateX(P, dx, 1.2), w: 1.2 },
          door: [dx, a.z1 + 0.02],
          car: P.car,
          path: r.pick(['brick', 'stone', 'gravel']),
          drive: r.pick(['gravel', 'brick', 'setts']),
          front: {
            kind: fk,
            h: { picket: 0.95, hedge: 1.05, brick: 0.85, stone: 0.8 }[fk],
            hex: fk === 'brick' ? P.brick : fk === 'stone' ? P.stone : undefined,
          },
          side: { kind: r.pick(['hedge', 'wood', 'hedge']), h: 1.5 },
          posts:
            fk === 'picket'
              ? { hex: 0xf2efe6, mat: M.PLAIN, h: 1.25, w: 0.24 }
              : {
                  hex: kind === 2 ? P.stone : P.brick,
                  mat: kind === 2 ? M.STONE : M.BRICK,
                  h: 1.35,
                  w: 0.48,
                  lamp: r.chance(0.5),
                },
          leaf: fk === 'picket' ? 'wood' : 'bars',
          leafHex: fk === 'picket' ? 0xf2efe6 : 0x5f6f88,
          open: 0.4,
        },
        r,
      );
      if (q.z0 + Z > 2.6 && !lod)
        gardenShed(mb, h.x(-X + 1.7) - 0.8, -Z + 0.55, 1.6, 0.9, 0, { wood: true, hex: 0xb98a5e }, lod);
      h.plants({ trees: T, h: [3, 5], kinds: ['round', 'sakura', 'round'], shrubs: 14, flowers: 0.65 }, r);
    },
  }),
  make({
    id: 'hm_mansard',
    zh: '孟莎顶法式宅',
    zones: { RES_LOW: 0.4, HILLSIDE: 0.45, SUBURB: 0.35 },
    w: [7, 19],
    d: [10, 23],
    floors: [2, 3],
    floorH: 3,
    int: [0.6, 1],
    plan(b, r) {
      const kind = r.i(0, 2),
        wall = vary(r, r.pick([0xf4f1ea, 0xf3eadb, 0xe9dfcf, 0xe3e8ec, 0xf2e4d0, 0xd8a888, 0xc98468])),
        roof = vary(r, r.pick([0x5f6f88, 0x5a6a7e, 0x6b7787, 0x4f6a72, 0x7a6a78])),
        trim = r.pick(TRIM),
        sh = r.pick(SHUT),
        m = r.sign(),
        k = r.next(),
        n = b.floors,
        o = room(b, r, { W: [5.4, 12], D: [6, 10.5], fy: [0.14, 0.3] }),
        { q, w, d } = o,
        H = (n - 1) * 3.05 + 0.3,
        brick = (wall & 255) < 150,
        S = { hex: wall, mat: brick ? M.BRICK : M.PLASTER, base: { h: 0.45, hex: 0xc9ced0, mat: M.STONE } },
        P = { ...o, m, kind: w < 7.2 ? 2 : kind, wall, roof, trim, sh, k, n, H, brick };
      P.a = vol(q, 0, H, {
        ...S,
        roof: { k: 'mansard', h: lerp(2.5, 2.9, k), inset: lerp(0.8, 1.15, k), dormers: 'f', wall: trim },
      });
      P.vols = [P.a];
      const cx = (q.x0 + q.x1) / 2;
      P.dx = cx;
      if (P.kind === 0) {
        P.c = vol({ x0: cx - 1.45, x1: cx + 1.45, z0: q.z1 - 1.8, z1: q.z1 + 0.35 }, 0, H + 0.45, {
          ...S,
          roof: { k: 'gable', axis: 'z', rise: 1.35, over: 0.22, mat: M.ROOF_SHINGLE, gable: trim, ridge: false },
        });
        P.a.roof.dormers = '';
        P.vols.push(P.c);
      } else if (P.kind === 1) {
        const D = clamp(w * 0.36, 2.7, 3.6);
        P.t = vol({ x0: q.x1 - D + 0.35, x1: q.x1 + 0.35, z0: q.z1 - D + 0.55, z1: q.z1 + 0.55 }, 0, H + 0.75, {
          hex: wall,
          mat: S.mat,
          shape: 'oct',
          roof: { k: 'cone', rise: D * lerp(1.05, 1.45, k) },
        });
        P.a.roof.dormers = '';
        P.vols.push(P.t);
        P.dx = q.x0 + (w - D) * 0.5;
      } else P.dx = q.x0 + 1.75;
      return P;
    },
    draw(h, P, r, mb, lod) {
      const { a, c, t, q, dx, H, n, trim, kind, k } = P,
        F = { kind: 'casement', ny: 3, hex: 0xf4f4f0, trim, sillHex: trim },
        sh = r.chance(0.55) ? P.sh : undefined,
        iron = 0x55657e,
        dh = r.pick([0x5f7fa6, 0x5f8a78, 0x8f6a4a, 0x7a6a98, 0xb5614c]),
        fl = r.pick(FLOWER),
        gm = r.pick(['bars', 'hedge', 'bars', 'plaster']),
        T = r.i(1, 3),
        top = r.chance(0.5),
        Y = (i) => 0.35 + i * 3.05,
        e = c || a;
      h.on(e, 'f', (w) => {
        w.put(w.c(dx), 0, 1.75, 2.95, (x) => {
          mb.use(0xd3d8d8, M.STONE);
          if (!lod) {
            mb.box(x - 0.95, 0, 0, x + 0.95, 0.17, 0.95, 'xXYZ');
            mb.box(x - 0.75, 0.17, 0, x + 0.75, 0.34, 0.6, 'xXYZ');
          }
          door(mb, x, 0.34, 0, 1.15, 2.2, { kind: k < 0.5 ? 'panel' : 'double', hex: dh }, lod);
          for (const s of [-1, 1]) lampWall(mb, x + s * 0.8, 2, 0, 'arm', { hex: iron }, lod);
          awning(mb, x - 0.85, x + 0.85, 2.93, 0, { kind: 'glass', depth: 0.8, drop: 0.22, rods: false }, lod);
        });
        for (let i = 1; i < n - 1; i++) {
          const x = w.c(dx);
          if (w.win(x, Y(i), 1.15, 2.2, { ...F, sill: false }) && !lod && w.claim(x - 1.08, x + 1.08, Y(i), Y(i) + 1))
            balcony(
              mb,
              x - 1,
              x + 1,
              0,
              Y(i) - 0.04,
              { depth: 0.55, rail: 'bars', h: 0.95, hex: iron, slab: trim, th: 0.12 },
              lod,
            );
        }
        if (c && !lod) windowGeo(mb, w.L / 2, H + 0.6, 0, 0.62, 0.62, { kind: 'round', trim }, lod);
      });
      if (kind !== 1 && !P.brick) quoins(h, a, 0.5, H - 0.3, trim);
      h.on(a, 'f', (w) => {
        const L = w.L,
          N = Math.max(2, Math.round(L / 2.05));
        for (let i = 0; i < n - 1; i++)
          for (let j = 0; j < N; j++)
            w.win((L * (j + 0.5)) / N, Y(i) + (i ? 0.25 : 0.4), 0.95, i ? 1.65 : 1.8, {
              ...F,
              shutters: L / N > 2.15 ? sh : undefined,
              flowers: i && (j + i) % 2 ? fl : undefined,
            });
      });
      if (t)
        h.oct(t, (L, i) => {
          for (let j = 0; j < n - 1; j++)
            windowGeo(
              mb,
              L / 2,
              Y(j) + 0.45,
              0,
              Math.min(0.75, L - 0.35),
              1.65,
              { ...F, nx: 1, trim: undefined, sill: false /* the tower stands close to the garden wall */ },
              lod,
            );
          if (!lod) mb.use(trim, M.PLASTER).box(0, H + 0.45, 0, L, H + 0.75, 0.09, 'yYZ');
        });
      if (kind !== 1) {
        if (kind === 0) {
          const kr = a.roof.h / a.roof.inset,
            s = 0.35;
          for (const u of [lerp(q.x0, c.x0, 0.52), lerp(c.x1, q.x1, 0.48)])
            if (c.x0 - q.x0 > 1.6)
              dormer(
                mb,
                h.x(u),
                H + s * kr,
                q.z1 - s,
                1.05,
                1.25,
                { k: kr, kind: 'gable', wall: trim, roof: P.roof, over: 0.1 },
                lod,
              );
        }
      }
      if (n > 2 && !lod && kind !== 1)
        bands(mb, h.q({ x0: q.x0, x1: q.x1, z0: q.z0, z1: q.z1 }), [3.12], { h: 0.16, d: 0.045, hex: trim }, lod);
      flanks(
        h,
        a,
        r,
        levels(n - 1, 3.05, 0.3),
        { ...F, trim: undefined },
        {
          side: [
            [0.85, 1.45, 0.85],
            [0.6, 1, 1.2],
          ],
          back: [
            [0.95, 1.5, 0.85],
            [1.5, 1.9, 0.15],
          ],
        },
      );
      h.services(a, r, { sides: 'lb', pipe: 0x7f8c98 });
      const ry = H + a.roof.h;
      for (const s of k < 0.5 ? [0, 1] : [0])
        chimney(
          mb,
          h.x(lerp(q.x0 + a.roof.inset + 0.7, q.x1 - a.roof.inset - 0.7, s)),
          q.z0 + a.roof.inset + 0.7,
          ry - 0.9,
          2.3,
          { w: 1, d: 0.6, hex: P.brick ? P.wall : 0xc98468, pots: 3 },
          lod,
        );
      if (top && !lod) antenna(mb, h.x(q.x1 - 2.4), q.z0 + 1.9, ry, { kind: 'tv', h: 1.8 }, lod);
      const zf = (c || a).z1;
      if (P.f > 2.6)
        for (const s of [-1, 1])
          if (!(P.car && s < 0 && dx - 1.45 < P.car.x1 + 0.3)) topiary(h, dx + s * 1.4, zf + 0.85, 0, 0.32, k < 0.5);
      h.occ.push({ x0: dx - 1.8, x1: dx + 1.8, z0: zf, z1: zf + 1.3 });
      h.site(
        {
          ground: r.pick(['grass', 'gravel', 'grass']),
          gate: { x: gateX(P, dx) },
          door: [dx, zf + (lod ? 0 : 0.95)],
          car: P.car,
          path: r.pick(['stone', 'plaza', 'setts']),
          drive: r.pick(['setts', 'gravel', 'plaza']),
          front: {
            kind: gm,
            h: { bars: 1.5, hedge: 1.2, plaster: 1.3 }[gm],
            hex: gm === 'bars' ? iron : gm === 'plaster' ? mixHex(P.wall, 0xf4f1ea, 0.6) : undefined,
            cap: P.trim,
            baseHex: 0xc9ced0,
            base: 0.45,
          },
          side: { kind: r.pick(['block', 'hedge']), h: 1.6 },
          posts: {
            hex: P.brick ? P.wall : 0xe2d6c0,
            mat: P.brick ? M.BRICK : M.STONE,
            h: 1.75,
            w: 0.5,
            ball: k < 0.4,
            lamp: k > 0.4,
          },
          leaf: 'bars',
          leafHex: iron,
          slide: r.chance(0.4),
        },
        r,
      );
      h.plants({ trees: T, h: [2.8, 5], kinds: ['column', 'round', 'sakura'], shrubs: 9, flowers: 0.45 }, r);
    },
  }),
  make({
    id: 'hm_curve',
    zh: '流线圆角宅',
    zones: { RES_LOW: 0.3, HILLSIDE: 0.45, SUBURB: 0.2 },
    w: [7.5, 19],
    d: [10, 23],
    floors: [2, 3],
    floorH: 3,
    plan(b, r) {
      const wall = vary(r, r.pick([0xf6f3ec, 0xf1eee6, 0xf2e4d0, 0xdce6e2, 0xf6d9d2, 0xd8e2ea])),
        roof = vary(r, r.pick([0xc3ccd2, 0xd3d8d8, 0xa9c4d8])),
        acc = r.pick([0x7fa8d0, 0x86b8a0, 0xe59a78, 0x6b7787, 0xc9a27a]),
        kind = r.i(0, 2),
        m = r.sign(),
        k = r.next(),
        n = b.floors,
        o = room(b, r, { W: [5.6, 11], D: [6, 10.5], fy: [0.14, 0.28] }),
        { q, w, d } = o,
        R = Math.min(w, d) * lerp(0.34, 0.46, k),
        E = { k: 'flat', edge: { kind: 'plain', h: 0.4 } },
        P = { ...o, m, wall, roof, acc, kind, k, n, R };
      if (kind === 0) {
        P.g = vol(q, 0, 6, { hex: wall, round: R, corner: 'fr', roof: E });
        P.vols = [P.g];
        if (n > 2)
          P.vols.push(
            (P.t = vol({ x0: q.x0 + 0.5, x1: q.x0 + w * 0.6, z0: q.z0 + 0.5, z1: q.z0 + d * 0.62 }, 6, 8.7, {
              hex: mixHex(wall, acc, 0.25),
              roof: { k: 'slab', over: 0.45, th: 0.2 },
            })),
          );
        P.dx = q.x0 + 1.2;
      } // ship's bridge
      else if (kind === 1) {
        const D = clamp(w * 0.34, 2.4, 3.2),
          x = q.x0 + w * lerp(0.3, 0.5, k);
        P.g = vol({ ...q, z1: q.z1 - 0.6 }, 0, (n > 2 ? 3 : 2) * 3, { hex: wall, roof: E });
        P.s = vol({ x0: x - D / 2, x1: x + D / 2, z0: q.z1 - 1.8, z1: q.z1 + D * 0.3 }, 0, P.g.y1 + 1.3, {
          hex: mixHex(wall, acc, 0.5),
          round: 9,
          corner: 'flfr',
          roof: E,
        });
        P.vols = [P.g, P.s];
        P.dx = P.s.x1 + 1.05 < q.x1 - 0.7 ? P.s.x1 + 1.05 : P.s.x0 - 1.05;
      } // round stair tower
      else {
        P.g = vol({ ...q, z1: q.z1 - 1.2 }, 0, 3, { hex: mixHex(wall, acc, 0.35), roof: E });
        P.u = vol({ x0: q.x0 - 0.1, x1: q.x1 + 0.1, z0: q.z0 + 0.4, z1: q.z1 }, 3, 6, {
          hex: wall,
          round: Math.min(2.2, R),
          corner: 'flfr',
          roof: E,
        });
        P.vols = [P.g, P.u];
        if (n > 2)
          P.vols.push(
            (P.t = vol({ x0: q.x0 + w * 0.35, x1: q.x1 - 0.7, z0: q.z0 + 0.9, z1: q.z1 - 2.4 }, 6, 8.6, {
              hex: wall,
              roof: { k: 'slab', over: 0.4, th: 0.2 },
            })),
          );
        P.dx = q.x1 - 1.5;
      } // rounded upper floor on a recessed base
      return P;
    },
    draw(h, P, r, mb, lod) {
      const { g, s, u, t, q, kind, R, dx, acc } = P,
        F = 0x5f6f88,
        O = { hex: F, sill: false, kind: 'fixed' },
        dh = r.pick([0x5f7fa6, 0x8f6a4a, 0x5f8a78]),
        port = r.i(1, 3),
        band = r.chance(0.7),
        fk = r.pick(['hedge', 'block', 'pipe', null]),
        T = r.i(1, 2);
      const C =
        kind === 0
          ? [
              [g, 0],
              [g, 3],
            ]
          : kind === 2
            ? [[u, 3]]
            : [];
      for (const [v, y] of C) h.curve(v, y + 0.85, 1.55, F);
      h.on(g, 'f', (w) => {
        w.v === g && kind === 0 && w.claim(...ordered(w.c(q.x1 - R), w.c(q.x1)), 0, 9);
        w.put(w.c(dx), 0, 1.35, 2.5, (x) => {
          door(mb, x, 0.02, 0, 1, 2.15, { kind: 'panel', hex: dh, step: 0.14 }, lod);
          lampWall(mb, x + 0.66, 1.75, 0, 'globe', {}, lod);
          if (!lod && kind < 2) {
            mb.use(P.wall, M.PLASTER).cyl(x, 2.62, 0, 1.15, 0.16, 12, { a0: Math.PI, a1: TAU, capBottom: true });
          }
        });
        for (let i = 0; i < Math.round(g.y1 / 3); i++) {
          const lo = Math.min(w.c(q.x0), w.c(kind === 0 ? q.x1 - R : q.x1)),
            hi = Math.max(w.c(q.x0), w.c(kind === 0 ? q.x1 - R : q.x1));
          w.win(
            (lo + hi) / 2 + (i ? 0 : 0.9 * h.m),
            i * 3 + 0.85,
            clamp((hi - lo) * (i ? 0.72 : 0.36), 0.7, 4.6),
            1.55,
            { ...O, nx: Math.max(1, Math.round((hi - lo) / 2)) },
          );
          if (kind === 1)
            for (const x of [0.2, 0.8]) w.win(w.L * x, i * 3 + 0.85, Math.min(2, w.L * 0.26), 1.55, { ...O, nx: 2 });
        }
        for (let i = 0; i < port; i++)
          w.win(w.c(dx) + (i - (port - 1) / 2) * 0.95, 3.75, 0.62, 0.62, { kind: 'round', hex: F });
      });
      if (s) h.curve(s, 1, s.y1 - 2.1, F, 4);
      if (u) {
        h.on(u, 'f', (w) =>
          w.win(w.L / 2, 3.85, w.L - 2 * Math.min(2.2, R) - 0.5, 1.55, { ...O, nx: Math.max(2, Math.round(w.L / 2)) }),
        );
        for (const x of 'lr') h.on(u, x, (w) => w.win(w.L * ((x === 'r') === h.m > 0 ? 0.66 : 0.34), 4.1, 1.5, 1.1, O));
        mb.use(P.wall, M.PLASTER).poly(clipZ(h.outline({ ...h.q(u), v: u }), g.z1), 3, false);
      }
      if (band)
        for (const v of [g, u, s])
          if (v && (v.round || !lod)) {
            const p = v.round ? h.outline({ ...h.q(v), v }) : h.q(v);
            bands(
              mb,
              p,
              v === g && kind !== 2 ? [2.72, 2.95, 5.6] : v === u ? [5.55] : v === s ? [s.y1 - 0.55, s.y1 - 0.25] : [],
              { h: 0.1, d: 0.05, hex: acc },
              lod ? 2 : 0,
            );
          }
      if (t) {
        for (const x of 'frlb')
          h.on(t, x, (w) =>
            w.win(w.L / 2, t.y0 + 0.4, w.L * (x === 'f' ? 0.75 : 0.45), x === 'f' ? 2 : 1.1, { ...O, nx: 2 }),
          );
        const v = u || g,
          p = h.outline({ ...h.q(v), v }).map(([x, z]) => {
            const cx = h.x((v.x0 + v.x1) / 2),
              cz = (v.z0 + v.z1) / 2,
              kx = 1 - 0.13 / ((v.x1 - v.x0) / 2),
              kz = 1 - 0.13 / ((v.z1 - v.z0) / 2);
            return [cx + (x - cx) * kx, cz + (z - cz) * kz];
          });
        railing(mb, outline(p), v.y1 + 0.4, { kind: 'pipe', h: 0.7, hex: 0xf4f4f0, closed: true }, lod);
        if (!lod) planterPot(mb, h.x(t.x1 + 0.8), 6, t.z1 - 0.4, 0.25, r, lod);
        else r.uint();
      }
      flanks(h, g, r, levels(Math.round(g.y1 / 3), 3), O, {
        sides: kind === 0 ? 'lb' : 'lrb',
        side: [
          [0.6, 0.6, 1.4],
          [1.5, 1.1, 1],
          [2.1, 0.6, 1.6],
        ],
      });
      if (u)
        flanks(h, u, r, [3.35], O, {
          sides: 'b',
          back: [
            [1.5, 1.1, 0.75],
            [0.6, 0.6, 1.2],
          ],
        });
      if (kind === 0)
        h.on(g, 'r', (w) => {
          const a = w.c(q.z0 + 0.4),
            e = w.c(q.z1 - R - 0.4);
          for (const y of [0.85, 3.85]) w.win((a + e) / 2, y, Math.min(2.4, Math.abs(e - a)), 1.55, { ...O, nx: 2 });
        });
      h.services(g, r, { sides: 'lb' });
      if (!t && !lod) roofPipe(h, u || g, r);
      else r.uint();
      const zf = g.z1;
      h.site(
        {
          ground: r.pick(['grass', 'gravel', 'paving']),
          gate: { x: gateX(P, dx) },
          door: [dx, zf],
          car: P.car,
          path: r.pick(['stone', 'concrete', 'plaza']),
          drive: r.pick(['concrete', 'setts']),
          front: fk && {
            kind: fk,
            h: { hedge: 0.95, block: 0.95, pipe: 0.95 }[fk],
            hex: fk === 'block' ? P.wall : undefined,
          },
          side: { kind: 'block', h: 1.5, hex: P.wall },
          posts: { hex: P.wall, mat: M.PLASTER, h: 1.3, w: 0.7, one: true, cap: acc },
        },
        r,
      );
      h.plants(
        { trees: T, h: [2.8, 5], kinds: ['round', 'pine', 'column'], shrubs: 8, big: P.k > 0.8 ? ['tree_palm'] : [] },
        r,
      );
    },
  }),
  make({
    id: 'hm_row',
    zh: '联排别墅',
    zones: { RES_LOW: 0.45, HILLSIDE: 0.35, SUBURB: 0.45 },
    w: [9.5, 24],
    d: [10, 24],
    floors: [2, 3],
    floorH: 2.9,
    corner: 'never',
    int: [0.36, 1],
    plan(b, r) {
      const kind = r.i(0, 2),
        base = r.pick([WHITE, STUCCO, BRICK, [0xf6d9d2, 0xf7e6b8, 0xcfe6d6, 0xcfe0f2, 0xe4d8ee, 0xf3cfae]]),
        roof = vary(r, r.pick([...SLATE, 0xb5614c])),
        c0 = r.uint(),
        m = r.sign(),
        k = r.next(),
        { X, Z, H, step } = site(b),
        sm = 0.62,
        n = clamp(Math.round((b.w - 2 * sm) / lerp(4.5, 5.6, k)), 2, 4),
        U = (b.w - 2 * sm) / n,
        flat = H < 0.35,
        pad = flat && U >= 4.35 && b.d >= 13.6,
        gar = flat && !pad && U >= 4.3,
        f = pad ? 5.7 : Math.max(kind === 2 ? 2.2 : 1.6, step + 0.6),
        d = Math.min(10.5, b.d - f - 1.3),
        fl = b.floors,
        q = { x0: -X + sm, x1: X - sm, z1: Z - f, z0: Z - f - d },
        c = new Rng(c0),
        un = [];
      let ph = 0,
        po = -1;
      const same = c.chance(0.4),
        hx = vary(c, c.pick(base));
      for (let i = 0; i < n; i++) {
        const hex = same && kind === 2 ? hx : vary(c, c.pick(base)),
          brick = BRICK.some((v) => Math.abs((v & 255) - (hex & 255)) < 14 && (hex & 255) < 150),
          x0 = q.x0 + i * U;
        let y = fl * 2.9 + (kind === 0 ? c.pick([0, 0.45, -0.5, 0.9]) : kind === 1 ? c.pick([-0.35, 0, 0.4]) : 0);
        if (kind < 2 && Math.abs(y - ph) < 0.2) y += 0.32;
        ph = y;
        let o = kind === 0 ? c.pick([0, 0.45, 0.9]) : kind === 1 ? c.pick([0, 0.25]) : 0;
        if (kind === 0 && o === po) o = (o + 0.45) % 1.35;
        po = o;
        const v = vol({ x0, x1: x0 + U, z0: q.z0 + (kind === 0 ? c.pick([0, 0.3, 0.6]) : 0), z1: q.z1 - o }, 0, y, {
          hex,
          mat: brick ? M.BRICK : kind === 0 ? c.pick([M.PLASTER, M.PLASTER, M.WOOD, M.TILE_SMALL]) : M.PLASTER,
          roof:
            kind === 0
              ? { k: 'flat', hex: c.pick([0xc3ccd2, 0xd3d8d8, 0xb5c0c8]), edge: { h: 0.4 } }
              : kind === 1
                ? {
                    k: 'gable',
                    axis: 'z',
                    rise: (U / 2) * c.pick([1, 1.15, 0.9]),
                    over: 0,
                    hex: vary(c, c.pick(SLATE)),
                    mat: M.ROOF_SHINGLE,
                    ridge: false,
                  }
                : { k: 'none' },
        });
        if (v.mat === M.WOOD) v.hex = vary(c, c.pick(WOOD));
        if (brick || kind === 2) v.base = undefined;
        un.push({
          v,
          x0,
          x1: x0 + U,
          s: kind === 2 ? (i % 2 ? -1 : 1) : 1,
          win: c.i(0, 2),
          door: c.pick([0x5f7fa6, 0x5f8a78, 0xb5614c, 0x8f6a4a, 0x7a6a98, 0xe0b45c, 0x5f6f88]),
          rail: c.pick(['bars', 'glass', 'wall', 'wood']),
          acc: c.pick(ACC),
          car: c.next(),
          sh: c.pick(SHUT),
        });
      }
      const P = {
        X,
        Z,
        H,
        m,
        q,
        f,
        d,
        w: q.x1 - q.x0,
        kind,
        k,
        n,
        U,
        un,
        pad,
        gar,
        fl,
        roof,
        vols: un.map((u) => u.v),
      };
      if (kind === 2)
        P.caps = [
          vol(q, fl * 2.9, fl * 2.9, {
            hex: un[0].v.hex,
            mat: un[0].v.mat,
            roof: { k: 'gable', axis: 'x', rise: d * 0.31, over: 0.36, gable: un[0].v.hex },
          }),
        ];
      for (const u of un) {
        u.dx = u.s > 0 ? u.x1 - 0.95 : u.x0 + 0.95;
        u.cx = u.s > 0 ? u.x0 + 0.28 + 1.25 : u.x1 - 0.28 - 1.25;
      }
      P.cars =
        pad || gar
          ? un.map((u) => ({
              x0: u.cx - 1.25,
              x1: u.cx + 1.25,
              depth: pad ? 5.4 : f + q.z1 - u.v.z1,
              n: 1,
              empty: gar || u.car > 0.72,
            }))
          : null;
      return P;
    },
    draw(h, P, r, mb, lod) {
      const { un, kind, U, fl, q, Z } = P,
        sk = r.pick(['wood', 'block', 'hedge']),
        pk = r.pick(['setts', 'concrete', 'brick']),
        dv = r.pick(['hedge', 'wall', 'hedge']),
        F = [
          { kind: 'sliding', hex: 0x5f6f88 },
          { kind: 'sash', hex: 0xf6f4ee, trim: 0xf4f1ea, nx: 2 },
          { kind: 'grid', hex: 0xf6f4ee },
        ];
      un.forEach((u, i) => {
        const { v } = u,
          W = kind === 0 ? { kind: 'fixed', hex: 0x5f6f88, sill: false } : F[u.win],
          bay = kind === 2 && !P.gar,
          z1 = v.z1,
          sd = r.i(0, 31);
        h.on(v, 'f', (w) => {
          w.put(w.c(u.dx), 0, 1.35, 2.75, (x) => {
            door(
              mb,
              x,
              0.02,
              0,
              0.95,
              2.1,
              {
                kind: u.win === 2 ? 'glass' : 'panel',
                hex: u.door,
                step: 0.15,
                canopy: kind === 1 ? 0 : 0.8,
                canopyHex: kind === 0 ? u.acc : 0xf0ece2,
                lamp: true,
                number: sd,
              },
              lod,
            );
            if (kind === 1)
              awning(
                mb,
                x - 0.7,
                x + 0.7,
                2.66,
                0,
                { kind: 'slope', depth: 0.75, drop: 0.35, hex: u.acc, stripes: false, valance: 0 },
                lod,
              );
          });
          const cx = w.c(u.cx);
          if (P.gar) garage(w, cx, 2.4, mixHex(v.hex, 0x7f8c98, 0.45), 2.15);
          else if (bay)
            w.put(cx, 0, 2.2, fl * 2.9 - 0.6, () =>
              bayWindow(
                mb,
                cx,
                0.25,
                0,
                2.1,
                (fl > 2 ? 2 : 1) * 2.75 - 0.15,
                {
                  kind: 'canted',
                  d: 0.6,
                  floors: fl > 2 ? 2 : 1,
                  wall: mixHex(v.hex, 0xf4f1ea, 0.75),
                  roof: P.roof,
                  sill: 0.65,
                  bottom: true,
                },
                lod,
              ),
            );
          else w.win(cx, 0.5, 1.8, 1.75, W);
          for (let j = 1; j < fl; j++) {
            const y = j * 2.9;
            if (kind === 0) {
              if (j === 1 && u.win) {
                w.put(w.L / 2, y + 0.05, w.L - 0.5, 2.5, () => {
                  balcony(
                    mb,
                    0.35,
                    w.L - 0.35,
                    0,
                    y + 0.12,
                    { depth: 0.95, rail: u.rail, hex: u.rail === 'wall' ? v.hex : undefined, th: 0.18, far: true },
                    lod,
                  );
                  if (!lod)
                    windowGeo(
                      mb,
                      w.L / 2,
                      y + 0.14,
                      0,
                      Math.min(2.8, w.L - 1.3),
                      2.05,
                      { kind: 'sliding', hex: 0x5f6f88, sill: false, nx: 3 },
                      lod,
                    );
                  else windowGeo(mb, w.L / 2, y + 1.3, 0, w.L - 1.3, 0.9, {}, lod);
                });
              } else w.loose(r, 2, y, Math.min(y + 2.9, v.y1), W);
            } else {
              w.win(cx, y + 0.8, 1.35, 1.35, {
                ...W,
                shutters: kind === 1 && U > 4.8 ? u.sh : undefined,
                flowers: kind === 1 && j === 1 ? u.acc : undefined,
              });
              w.win(w.c(u.dx), y + 0.8, 0.85, 1.35, W);
            }
          }
          if (kind === 1) {
            const R = v.roof.rise;
            w.top = v.y1 + R;
            w.win(w.L / 2, v.y1 + 0.35, 0.8, Math.min(1.1, R * 0.45), { kind: 'arch', trim: 0xf4f1ea, nx: 1 });
            if (!lod) {
              mb.use(0xf4f1ea, M.PLASTER).box(0.12, v.y1 - 0.24, 0, w.L - 0.12, v.y1 - 0.06, 0.09, 'xXyYZ');
              mb.box(w.L / 2 - 0.3, v.y1 + R - 0.1, -0.35, w.L / 2 + 0.3, v.y1 + R + 0.45, 0.06, 'xXyYzZ');
            }
          }
          pipeRun(
            mb,
            u.s * h.m > 0 ? 0.16 : w.L - 0.16,
            0.05,
            v.y1 - 0.4,
            0,
            { shoe: true, hex: mixHex(v.hex, 0x7f8c98, 0.4) },
            lod,
          );
        });
        h.on(v, 'b', (w) => {
          for (let j = 0; j < fl; j++) {
            w.win(w.L * 0.3, j * 2.9 + (j ? 0.9 : 0.12), 1.5, j ? 1.15 : 1.95, { ...W, sill: undefined });
            w.win(w.L * 0.76, j * 2.9 + 1.1, 0.7, 0.95, W);
          }
          w.put(w.L * 0.58, 0, 0.9, 0.7, (x) => acUnit(mb, x, 0.02, 0, { foot: true }, lod));
        });
        if (kind === 0) {
          const Q = h.q(v);
          roofClutter(
            mb,
            Q.x0 + 0.5,
            Q.z0 + 0.4,
            Q.x1 - 0.5,
            Q.z1 - 0.4,
            v.y1,
            r,
            { density: 0.3, house: false, solar: u.win === 0, garden: u.win === 1, max: 3 },
            lod,
          );
        }
        if (kind === 1 && (i % 2 || P.n < 3))
          chimney(
            mb,
            h.x(u.x0 + U * 0.28),
            q.z0 + 2,
            v.y1 + v.roof.rise * 0.4,
            v.roof.rise * 0.6 + 0.8,
            { w: 0.7, d: 0.6, hex: 0xc98468, pots: 2 },
            lod,
          );
        if (i && P.f > 2.2) {
          const x = h.x(u.x0),
            z = Math.min(un[i - 1].v.z1, v.z1) + 0.9;
          if (dv === 'hedge')
            fence(
              mb,
              [
                [x, Z - 0.5],
                [x, z],
              ],
              0,
              { kind: 'hedge', h: 0.8, w: 0.16 },
              lod,
            );
          else {
            mb.use(mixHex(v.hex, 0xcdd2d2, 0.5), M.PLASTER).box(x - 0.09, 0, z, x + 0.09, 0.75, Z - 0.5, 'xXYzZ');
          }
          h.occ.push({ x0: u.x0 - 0.3, x1: u.x0 + 0.3, z0: z, z1: Z });
        }
      });
      if (kind === 2) {
        const y = P.caps[0].y1,
          R = P.caps[0].roof.rise,
          D = P.d / 2,
          zc = (q.z0 + q.z1) / 2,
          e = 0.42,
          kk = R / D;
        for (let i = 0; i <= P.n; i++)
          if (i && i < P.n) {
            const x = h.x(q.x0 + i * U),
              t = 0.13,
              Pt = [
                [zc + D + e, y - e * kk],
                [zc + D + e, y - e * kk + 0.42],
                [zc, y + R + 0.48],
                [zc - D - e, y - e * kk + 0.42],
                [zc - D - e, y - e * kk],
              ];
            mb.use(0xe9e4d8, M.PLASTER);
            for (const s of [-1, 1]) {
              const A = Pt.map(([z, Y]) => [x + s * t, Y, z]);
              for (const T of [
                [0, 1, 2],
                [0, 2, 4],
                [2, 3, 4],
              ]) {
                const p = T.map((j) => A[j]);
                s < 0 ? mb.tri(p[0], p[1], p[2]) : mb.tri(p[2], p[1], p[0]);
              }
            }
            mb.quad(
              [x - t, Pt[0][1], Pt[0][0]],
              [x + t, Pt[0][1], Pt[0][0]],
              [x + t, Pt[1][1], Pt[1][0]],
              [x - t, Pt[1][1], Pt[1][0]],
            );
            mb.quad(
              [x - t, Pt[1][1], Pt[1][0]],
              [x + t, Pt[1][1], Pt[1][0]],
              [x + t, Pt[2][1], zc],
              [x - t, Pt[2][1], zc],
            );
            mb.quad(
              [x + t, Pt[3][1], Pt[3][0]],
              [x - t, Pt[3][1], Pt[3][0]],
              [x - t, Pt[2][1], zc],
              [x + t, Pt[2][1], zc],
            );
            mb.quad(
              [x + t, Pt[4][1], Pt[4][0]],
              [x - t, Pt[4][1], Pt[4][0]],
              [x - t, Pt[3][1], Pt[3][0]],
              [x + t, Pt[3][1], Pt[3][0]],
            );
            chimney(mb, x, zc - D * 0.4, y + R * 0.6, R * 0.4 + 1.5, { w: 0.62, d: 1.1, hex: 0xb9695a, pots: 0 }, lod);
          }
        un.forEach((u) => {
          if (u.win)
            dormer(
              mb,
              h.x(u.cx),
              y + 0.16 + kk * 1.1,
              q.z1 - 1.1,
              1.3,
              1,
              { k: kk, kind: 'shed', wall: 0xf4f1ea, roof: P.roof },
              lod,
            );
        });
      }
      for (const s of 'lr')
        h.on(un[s === 'l' ? 0 : P.n - 1].v, s, (w) => {
          for (let j = 0; j < fl; j++) w.win(w.L * 0.62, j * 2.9 + 1.2, 0.8, 0.9, F[0]);
          w.put(w.L * 0.3, 1.1, 1, 0.5, (x) => meterBoxes(mb, x, 1.2, 0, 2, {}, lod));
        });
      h.site(
        {
          ground: P.pad ? r.pick(['grass', 'setts', 'gravel']) : r.pick(['grass', 'paving']),
          gate: { x: un[0].dx, w: 1.1 },
          gates: un.slice(1).map((u) => u.dx),
          door: [un[0].dx, P.H > 0.3 ? q.z1 - 1.3 : q.z1],
          car: P.cars,
          path: r.pick(['stone', 'plaza', 'brick']),
          drive: pk,
          front: null,
          side: { kind: sk, h: 1.4 },
        },
        r,
      );
      h.plants(
        {
          trees: P.f > 4 ? P.n - 1 : 1,
          h: [2.4, 3.6],
          shrubs: P.n * 4,
          kinds: ['round', 'column', 'sakura'],
          flowers: 0.4,
        },
        r,
      );
    },
  }),
  // ---------------------------------------------------------------------------------------------- 田园台: garden suburb of the 1920s, never repeated, always behind hedges and tall trees
  make({
    id: 'hm_g_tower',
    zh: '田园台 塔楼洋馆',
    style: 'garden',
    zones: { RES_LOW: 1 },
    w: [7, 26],
    d: [10, 32],
    floors: [2, 3],
    floorH: 3.1,
    int: [0.45, 1],
    plan(b, r) {
      const wall = vary(r, r.pick([0xf3eadb, 0xdce6e2, 0xf2e4d0, 0xd8e2ea, 0xf6e6c8, 0xe9d3c4, 0xcfe0d4])),
        roof = vary(r, r.pick([0xb5614c, 0x5f6f88, 0x6e8a78, 0x7a6a78, 0x8c5f4e])),
        trim = r.pick(TRIM),
        m = r.sign(),
        k = r.next(),
        o = room(b, r, G([6, 12], [6, 9])),
        { q, w, d } = o,
        H = 6,
        D = clamp(w * 0.34, 2.3, 3.6),
        tall = b.floors > 2,
        cw = clamp(w * 0.42, 2.6, 4.2),
        P = { ...o, m, wall, roof, trim, k, H, D, tall, rail: r.pick(['wood', 'bars']), wide: w > 8.4 };
      const S = {
          hex: wall,
          mat: k < 0.5 ? M.PLASTER : M.WOOD,
          rot: true,
          base: { h: 0.5, hex: 0xc9ced0, mat: M.STONE },
        },
        rise = (d / 2) * lerp(0.75, 0.95, k);
      P.a = vol(q, 0, H, { ...S, roof: { k: 'gable', axis: 'x', rise, over: 0.45, gable: mixHex(wall, trim, 0.4) } });
      P.t = vol(
        { x0: q.x1 - D + 0.4, x1: q.x1 + 0.4, z0: q.z1 - D * 0.62, z1: q.z1 + D * 0.38 },
        0,
        H + (tall ? 2.2 : 0.5),
        { hex: mixHex(wall, 0xffffff, 0.15), shape: 'oct', roof: { k: 'cone', rise: D * lerp(0.95, 1.4, k) } },
      );
      P.vols = [P.a, P.t];
      if (P.wide) {
        P.c = vol(
          { x0: q.x0 + 0.5, x1: q.x0 + 0.5 + cw, z0: q.z1 - Math.min(d * 0.4, 2.8), z1: q.z1 + 0.7 },
          0,
          H + 0.2,
          { ...S, roof: { k: 'gable', axis: 'z', rise: (cw / 2) * 1.05, over: 0.4, gable: trim } },
        );
        P.vols.push(P.c);
      }
      P.px0 = P.wide ? P.c.x1 + 0.05 : q.x0 + 0.1;
      P.px1 = P.t.x0 - 0.02;
      P.dx = (P.px0 + P.px1) / 2;
      P.PD = clamp(o.f * 0.3, 1.2, 1.7);
      return P;
    },
    simple(h, P) {
      h.farPorch(P.px0, P.px1, P.a.z1, P.a.z1 + P.PD, 3.05, P.trim, P.roof);
    },
    draw(h, P, r, mb, lod) {
      const { a, c, t, dx, trim, H, k, px0, px1 } = P,
        F = { kind: r.pick(['sash', 'grid']), hex: 0xf6f4ee, trim, nx: 2, ny: 2, sillHex: trim },
        dh = r.pick([0x8f6a4a, 0x5f8a78, 0x5f7fa6, 0xb5614c]),
        fl = r.pick(FLOWER),
        { PD } = P,
        up = r.chance(0.5),
        wood = r.pick([0x8f6a4a, 0x7d5f45, trim]);
      h.porch(
        {
          x0: px0,
          x1: px1,
          z0: a.z1,
          z1: a.z1 + PD,
          y: 0.48,
          H: 3.05,
          n: Math.max(2, Math.round((px1 - px0) / 1.7) + 1),
          hex: trim,
          roof: 'slab',
          rail: P.rail,
          sx: dx,
          sw: Math.min(1.5, px1 - px0 - 0.6),
        },
        r,
      );
      h.on(a, 'f', (w) => {
        w.claim(...ordered(w.c(px0), w.c(px1)), 2.6, 3.4);
        w.put(w.c(dx), 0.48, 1.2, 2.1, (x) =>
          door(mb, x, 0.5, 0, Math.min(1.1, px1 - px0 - 0.3), 2.05, { kind: 'panel', hex: dh }, lod),
        );
        w.win(w.c(dx), 3.75, Math.min(1.5, px1 - px0 - 0.5), 1.55, { ...F, flowers: up ? fl : undefined });
      });
      if (c)
        h.on(c, 'f', (w) => {
          const m = w.L / 2;
          w.put(m, 0, 2.4, 2.9, () =>
            bayWindow(
              mb,
              m,
              0.5,
              0,
              Math.min(2.4, w.L - 0.7),
              2.2,
              { kind: 'canted', d: 0.65, wall: c.hex, roof: P.roof, sill: 0.6 },
              lod,
            ),
          );
          w.win(m, 3.8, 1.6, 1.45, { ...F, nx: 3 });
          w.top = H + 4;
          if (!lod) windowGeo(mb, m, c.y1 + 0.45, 0, 0.7, 0.8, { kind: 'arch', trim: P.wall, nx: 1 }, lod);
          if (k > 0.45) gableTimber(mb, w.L, c.y1, c.roof.rise, wood, lod);
        });
      h.oct(t, (L) => {
        const w = Math.min(0.85, L - 0.3);
        if (w < 0.45) return;
        windowGeo(mb, L / 2, 0.95, 0, w, 1.65, { kind: 'sash', hex: 0xf6f4ee, sillHex: trim }, lod);
        windowGeo(mb, L / 2, 3.85, 0, w, 1.55, { kind: 'sash', hex: 0xf6f4ee, sillHex: trim }, lod);
        if (P.tall) windowGeo(mb, L / 2, 6.6, 0, w, 1.05, { kind: 'arch', hex: 0xf6f4ee, nx: 1, sill: false }, lod);
        if (!lod) {
          mb.use(trim, M.PLASTER);
          for (const y of [2.95, t.y1 - 0.3]) mb.box(0, y, 0, L, y + 0.2, 0.08, 'yYZ');
        }
      });
      flanks(h, a, r, [0.3, 3.2], F, {
        back: [
          [1.1, 1.4, 0.8],
          [1.6, 1.9, 0.2],
          [0.8, 1.2, 1],
        ],
      });
      for (const s of 'lr')
        h.on(a, s, (w) => {
          w.top = H + a.roof.rise;
          w.win(w.L / 2, H + 0.6, 0.9, 1.2, F);
        });
      h.services(a, r, { sides: 'lb', pipe: trim });
      const ck = a.roof.rise;
      chimney(
        mb,
        h.x(lerp(a.x0, a.x1, P.wide ? 0.55 : 0.3)),
        lerp(a.z0, a.z1, 0.36),
        H + ck * 0.6,
        ck * 0.4 + 1.3,
        { w: 0.9, d: 0.65, hex: 0xc8705a, pots: 2 },
        lod,
      );
      {
        const kk = a.roof.rise / (P.d / 2);
        if (px1 - px0 > 1.5)
          dormer(
            mb,
            h.x(dx),
            H + 0.16 + kk * 1,
            a.z1 - 1,
            1.15,
            0.95,
            { k: kk, wall: trim, roof: P.roof, roofMat: M.ROOF_TILE },
            lod,
          );
      }
      gardenLot(h, P, r, dx, a.z1 + PD + 0.9, { posts: { hex: 0xe2d6c0, ball: k < 0.5, lamp: k >= 0.5 } });
    },
  }),
  make({
    id: 'hm_g_portico',
    zh: '田园台 门廊大宅',
    style: 'garden',
    zones: { RES_LOW: 0.9 },
    w: [8.4, 28],
    d: [11.5, 34],
    floors: [2, 2],
    floorH: 3.1,
    int: [0.5, 1],
    plan(b, r) {
      const kind = r.i(0, 2),
        brick = kind === 2 || r.chance(0.25),
        wall = vary(r, brick ? r.pick(BRICK) : r.pick([0xf4f1ea, 0xf3eadb, 0xe3e8ec, 0xf2e4d0, 0xf6e3c0])),
        roof = vary(r, r.pick(SLATE)),
        trim = r.pick(TRIM),
        sh = r.pick(SHUT),
        m = r.sign(),
        k = r.next(),
        o = room(b, r, G([6.6, 14], [6.6, 10])),
        { q, w, d } = o,
        H = 6.3,
        P = { ...o, m, kind, wall, roof, trim, sh, k, H, brick },
        S = { hex: wall, mat: brick ? M.BRICK : M.PLASTER, base: { h: 0.45, hex: 0xc9ced0, mat: M.STONE } },
        wg = w > 11.2 ? 2.9 : 0;
      P.a = vol({ ...q, x0: q.x0 + wg }, 0, H, S);
      const rs = (Math.min(q.x1 - q.x0 - wg, d) / 2) * lerp(0.62, 0.8, k);
      P.a.roof =
        kind === 1
          ? { k: 'gable', axis: 'x', rise: (d / 2) * 0.72, over: 0.35, mat: M.ROOF_SHINGLE }
          : { k: 'hip', rise: rs, over: 0.5, mat: M.ROOF_SHINGLE };
      P.vols = [P.a];
      if (wg) {
        P.g = vol({ x0: q.x0, x1: q.x0 + wg, z0: q.z0 + 0.8, z1: q.z1 - 0.7 }, 0, 3.1, {
          hex: k < 0.5 ? wall : trim,
          mat: k < 0.5 ? S.mat : M.PLASTER,
          roof: { k: 'flat', hex: 0xd3d8d8, edge: { kind: 'cornice', h: 0.5 } },
        });
        P.vols.push(P.g);
      }
      P.dx = (P.a.x0 + P.a.x1) / 2;
      P.PD = clamp(o.f * 0.3, 1.2, 1.8);
      P.pw = kind === 0 ? clamp((P.a.x1 - P.a.x0) * 0.44, 2.8, 5) : 2.7;
      return P;
    },
    simple(h, P) {
      if (P.kind !== 2)
        h.farPorch(
          P.dx - P.pw / 2,
          P.dx + P.pw / 2,
          P.a.z1,
          P.a.z1 + P.PD,
          P.kind === 0 ? P.H - 0.9 : 3.2,
          P.trim,
          P.kind === 0 ? P.roof : 0xd9d2c4,
        );
    },
    draw(h, P, r, mb, lod) {
      const { a, g, dx, trim, kind, H, k } = P,
        F = {
          kind: 'grid',
          nx: 2,
          ny: 4,
          hex: 0xf6f4ee,
          trim: P.brick ? undefined : trim,
          sillHex: trim,
          hood: P.brick ? 'eyebrow' : undefined,
          hoodHex: trim,
        },
        sh = r.chance(0.65) ? P.sh : undefined,
        dh = r.pick([0x4f6a72, 0x5f7fa6, 0x5f8a78, 0xb5614c, 0x8f6a4a]),
        LA = a.x1 - a.x0,
        { PD, pw } = P,
        side = Math.max(1, Math.round((LA - pw) / 2 / 2)),
        fy = 0.48;
      if (kind === 2)
        h.porch(
          {
            x0: dx - pw / 2,
            x1: dx + pw / 2,
            z0: a.z1,
            z1: a.z1 + 0.95,
            y: fy,
            H: 3,
            n: 2,
            col: 'none',
            hex: trim,
            roof: 'none',
            sx: dx,
            sw: 1.7,
          },
          r,
        );
      else
        h.porch(
          {
            x0: dx - pw / 2,
            x1: dx + pw / 2,
            z0: a.z1,
            z1: a.z1 + PD,
            y: fy,
            H: kind === 0 ? H - 0.9 : 3.2,
            n: kind === 0 && pw > 3.6 ? 4 : 2,
            col: 'round',
            hex: trim,
            roof: kind === 0 ? 'pediment' : 'balcony',
            roofHex: P.roof,
            sx: dx,
            sw: 1.9,
            urns: true,
          },
          r,
        );
      if (!P.brick) quoins(h, a, 0.5, H - 0.4, trim);
      h.on(a, 'f', (w) => {
        const x = w.c(dx);
        w.put(x, fy, 2.3, 2.5, () => {
          door(mb, x, fy + 0.02, 0, 1.15, 2.15, { kind: 'panel', hex: dh, frame: trim }, lod);
          if (!lod)
            for (const s of [-1, 1])
              windowGeo(mb, x + s * 0.9, fy + 0.1, 0, 0.34, 2, { kind: 'grid', nx: 1, ny: 5, sill: false }, lod);
          if (kind === 2) {
            if (!lod) {
              mb.use(trim, M.PLASTER);
              for (const s of [-1, 1]) mb.box(x + s * 1.25 - 0.13, fy, 0, x + s * 1.25 + 0.13, 3, 0.16, 'xXYZ');
            }
            at(mb, x, 0, 0, 0, () =>
              gableRoof(
                mb,
                -1.45,
                0,
                1.45,
                0.45,
                3.02,
                0.62,
                { axis: 'z', over: 0.1, th: 0.1, hex: trim, mat: M.PLAIN, gable: trim, ridge: false },
                lod,
              ),
            );
          }
        });
        if (kind === 0)
          w.claim(...ordered(w.c(dx - pw / 2 - 0.2), w.c(dx - pw / 2 + 0.1)), 0, H).claim(
            ...ordered(w.c(dx + pw / 2 - 0.1), w.c(dx + pw / 2 + 0.2)),
            0,
            H,
          );
        if (kind === 1) {
          w.claim(...ordered(w.c(dx - pw / 2 - 0.2), w.c(dx + pw / 2 + 0.2)), 3, 3.55);
          if (!lod) windowGeo(mb, x, 3.62, 0, 1.4, 2.1, { ...F, trim: undefined, sill: false, hood: undefined }, lod);
        } else w.win(x, 3.95, 1.25, 1.65, F);
        for (const s of [-1, 1])
          for (let i = 0; i < side; i++) {
            const u = x + s * (pw / 2 + ((LA - pw) / 2) * ((i + 0.5) / side));
            w.win(u, 0.95, 1.05, 1.85, { ...F, shutters: (LA - pw) / 2 / side > 2.3 ? sh : undefined });
            w.win(u, 3.95, 1.05, 1.65, { ...F, shutters: (LA - pw) / 2 / side > 2.3 ? sh : undefined });
          }
        if (!lod) mb.use(trim, M.PLASTER).box(0, H - 0.54, 0, w.L, H - 0.06, 0.14, 'xXyYZ');
      });
      if (g) {
        h.on(g, 'f', (w) =>
          w.win(w.L / 2, 0.6, w.L - 0.9, 2, { ...F, nx: 5, ny: 3, trim: undefined, hood: undefined }),
        );
        h.on(g, 'l', (w) =>
          w.row(Math.max(1, Math.round(w.L / 2.3)), 0.6, 1.7, 2, {
            ...F,
            nx: 4,
            ny: 3,
            trim: undefined,
            hood: undefined,
          }),
        );
      }
      flanks(h, a, r, [0.3, 3.3], F, {
        side: [
          [1, 1.6, 0.7],
          [0.8, 1.2, 1],
        ],
        back: [
          [1, 1.6, 0.7],
          [1.6, 1.95, 0.2],
        ],
      });
      h.services(a, r, { sides: 'rb', pipe: 0xd3dade });
      const kk = kind === 1 ? 0.72 : a.roof.rise / (Math.min(LA, P.d) / 2),
        N = LA > 9.5 ? [-0.27, 0.27] : kind === 0 ? [] : [0];
      if (kind !== 0 || N.length)
        for (const s of N)
          dormer(
            mb,
            h.x(dx + s * LA),
            H + 0.16 + kk * 0.9,
            a.z1 - 0.9,
            1.15,
            1.05,
            { k: kk, wall: trim, roof: P.roof },
            lod,
          );
      for (const s of kind === 1 ? [0.1, 0.9] : [0.3, 0.7])
        chimney(
          mb,
          h.x(lerp(a.x0, a.x1, s)),
          lerp(a.z0, a.z1, kind === 1 ? 0.42 : 0.4),
          H + a.roof.rise * 0.5,
          a.roof.rise * 0.5 + 1.2,
          { w: 1, d: 0.6, hex: P.brick ? P.wall : 0xc8705a, pots: 3 },
          lod,
        );
      gardenLot(h, P, r, dx, a.z1 + (kind === 2 ? 0.95 : PD) + 0.9, {
        formal: true,
        posts: { hex: P.brick ? P.wall : 0xe9e4d8, mat: P.brick ? M.BRICK : M.STONE, ball: true, h: 1.9 },
      });
    },
  }),
  make({
    id: 'hm_g_veranda',
    zh: '田园台 檐廊木屋',
    style: 'garden',
    zones: { RES_LOW: 0.9 },
    w: [7, 26],
    d: [10, 32],
    floors: [1, 2],
    floorH: 3,
    int: [0.4, 1],
    plan(b, r) {
      const wall = vary(r, r.pick([0xa9bfa8, 0xf3eadb, 0xc9b28c, 0x9fb4c4, 0xe9dcc0, 0xd8b896])),
        roof = vary(r, r.pick([0x6e8a78, 0x8c5f4e, 0x6b7787, 0x7a6a78, 0xa86a50])),
        trim = r.pick([0xf6f4ee, 0xf2ebdc, 0x8f6a4a]),
        pier = vary(r, r.pick([...STONE, ...BRICK])),
        kind = r.i(0, 1),
        m = r.sign(),
        k = r.next(),
        o = room(b, r, G([6, 13], [6.4, 10.5])),
        { q, w, d } = o,
        vd = clamp(d * 0.24, 1.6, 2.3),
        two = b.floors > 1,
        H = 3.3,
        P = {
          ...o,
          m,
          kind,
          wall,
          roof,
          trim,
          pier,
          k,
          vd,
          two,
          H,
          brick: BRICK.some((c) => Math.abs(((c >> 8) & 255) - ((pier >> 8) & 255)) < 9 && (pier & 255) < 170),
        };
      const S = { hex: wall, mat: M.WOOD, rot: true, base: { h: 0.55, hex: pier, mat: P.brick ? M.BRICK : M.STONE } };
      P.a = vol({ ...q, z1: q.z1 - vd }, 0, H, { ...S, roof: { k: 'none' } });
      P.vols = [P.a];
      const R = { over: 0.75, gable: mixHex(wall, 0xf3eadb, 0.55), mat: M.ROOF_SHINGLE, ridge: false };
      if (kind === 0)
        P.caps = [
          vol(q, H, H, { hex: wall, roof: { ...R, k: 'gable', axis: 'x', rise: (d / 2) * (two ? 0.72 : 0.5) } }),
        ];
      else {
        P.caps = [
          vol(q, H, H, { hex: wall, roof: { ...R, k: 'gable', axis: 'z', rise: (w / 2) * (two ? 0.6 : 0.42) } }),
        ];
      }
      if (two && kind === 1) {
        P.u = vol(
          { x0: q.x0 + w * 0.2, x1: q.x1 - w * 0.2, z0: q.z0 + 0.7, z1: q.z0 + 0.7 + (d - vd) * 0.62 },
          H,
          H + 3.1,
          { ...S, base: undefined, hex: mixHex(wall, 0xf3eadb, 0.4) },
        );
        P.u.roof = { ...R, k: 'gable', axis: 'x', rise: (P.u.z1 - P.u.z0) * 0.22, over: 0.6 };
        P.vols.push(P.u);
      }
      P.dx = q.x0 + w * (r.chance(0.5) ? 0.5 : 0.36);
      return P;
    },
    draw(h, P, r, mb, lod) {
      const { a, u, q, dx, trim, H, kind, k, w: W0 } = P,
        C = P.caps[0].roof,
        F = { kind: 'sash', hex: 0xf6f4ee, trim: trim === 0x8f6a4a ? 0xe9dcc0 : trim, nx: 2, sillHex: 0xe6e0d2 },
        dh = r.pick([0x8f6a4a, 0xb5614c, 0x5f7fa6, 0x5f8a78]),
        wood = mixHex(0x8f6a4a, 0x6b4f3a, k),
        swing = r.chance(0.6),
        y = 0.5;
      h.under(q.x0, a.z1, q.x1, q.z1, H - 0.01, 0xd9c7a8, M.WOOD);
      h.porch(
        {
          x0: q.x0 + 0.12,
          x1: q.x1 - 0.12,
          z0: a.z1,
          z1: q.z1 - 0.08,
          y,
          H: H - 0.02,
          n: clamp(Math.round(W0 / 2.6) + 1, 2, 5),
          col: 'pier',
          hex: trim,
          pier: P.pier,
          pierMat: P.brick ? M.BRICK : M.STONE,
          floor: 'wood',
          roof: 'none',
          beam: true,
          rail: 'wood',
          railHex: trim,
          sx: dx,
          sw: 1.5,
        },
        r,
      );
      h.on(a, 'f', (w) => {
        w.put(w.c(dx), y, 1.3, 2.3, (x) => {
          door(mb, x, y + 0.02, 0, 1.05, 2.1, { kind: 'panel', hex: dh, lamp: true }, lod);
        });
        for (const [p, e] of [
          [q.x0, dx - 0.9],
          [dx + 0.9, q.x1],
        ])
          if (e - p > 1.4)
            w.win(w.c((p + e) / 2), 1.1, Math.min(2.4, e - p - 0.95), 1.5, { ...F, nx: e - p > 3 ? 4 : 2 });
      });
      if (kind === 0) {
        const kk = C.rise / (P.d / 2);
        if (P.two) {
          const dw = clamp(W0 * 0.42, 2.2, 4.6),
            s = 1.5;
          dormer(
            mb,
            h.x(lerp(q.x0, q.x1, 0.5)),
            H + 0.16 + kk * s,
            q.z1 - s,
            dw,
            1.35,
            { k: kk, kind: k < 0.5 ? 'shed' : 'gable', wall: mixHex(P.wall, 0xf3eadb, 0.5), roof: P.roof, over: 0.3 },
            lod,
          );
          if (!lod) {
            mb.use(0xf6f4ee, M.PLAIN);
            for (const e of [-0.25, 0.25])
              mb.box(
                h.x((q.x0 + q.x1) / 2) + e * dw - 0.05,
                H + 0.16 + kk * s + 0.1,
                q.z1 - s,
                h.x((q.x0 + q.x1) / 2) + e * dw + 0.05,
                H + kk * s + 1.4,
                q.z1 - s + 0.035,
                'xXZ',
              );
          }
        }
        for (const s of [-1, 1])
          onSide(mb, h.q(q), s < 0 ? 'l' : 'r', (L) => {
            if (P.two) windowGeo(mb, L / 2, H + 0.55, 0, 1.2, 1.15, F, lod);
            else vent(mb, L / 2, H + 0.4, 0, { kind: 'grille', w: 0.6 }, lod);
            if (!lod) knees(mb, L, H, kk, trim, P.two ? 2.6 : 1.7);
          });
      } else {
        const kk = C.rise / (W0 / 2);
        onSide(mb, h.q(q), 'f', (L) => {
          gableTimber(mb, L, H, C.rise, trim, lod);
          if (!lod) knees(mb, L, H, kk, trim, 9);
          if (C.rise > 1.7)
            windowGeo(mb, L / 2, H + 0.3, 0.05, 1, 0.75, { kind: 'grid', hex: 0xf6f4ee, sill: false }, lod);
        });
        if (u) {
          h.on(u, 'f', (w) => {
            w.win(w.L / 2, u.y1 - 1.25, w.L - 1, 0.95, { ...F, nx: 5, trim: undefined });
          });
          for (const s of 'lrb')
            h.on(u, s, (w) => {
              {
                const cx = lerp(q.x0, q.x1, kind === 0 ? 0.28 : 0.22),
                  cz = lerp(q.z0, q.z1, 0.36),
                  x = w.c(s === 'b' ? cx : cz);
                if (s === 'b' ? Math.abs(cz - u.z0) < 0.5 : Math.abs(cx - (s === 'l' ? u.x0 : u.x1)) < 0.65)
                  w.claim(x - 0.62, x + 0.62, 0, 99);
              }
              for (const k of [0.5, 0.3, 0.7])
                if (w.win(w.L * k, u.y1 - 1.3, Math.min(1.5, w.L - 0.9), 1, { ...F, trim: undefined })) break;
            });
        }
      }
      flanks(h, a, r, [0.35], F, {
        side: [
          [0.95, 1.4, 0.75],
          [1.6, 1.3, 0.8],
          [0.7, 0.8, 1.3],
        ],
        p: 0.85,
      });
      h.on(a, r.chance(0.5) ? 'l' : 'r', (w) =>
        w.put(
          w.L * 0.42,
          0,
          1.4,
          H - 0.1,
          (x) => {
            mb.use(P.pier, P.brick ? M.BRICK : M.STONE).box(x - 0.6, 0, 0, x + 0.6, H - 0.55, 0.42, 'xXYZ');
          },
          0,
        ),
      );
      {
        const f = kind === 0 ? 0.28 : 0.22,
          X = lerp(q.x0, q.x1, f),
          Zc = lerp(q.z0, q.z1, 0.36),
          rh = kind === 0 ? C.rise * 0.72 : C.rise * 0.44;
        chimney(
          mb,
          h.x(X),
          Zc,
          H + rh * 0.8,
          C.rise - rh * 0.8 + 0.9,
          { w: 0.95, d: 0.7, hex: P.pier, mat: P.brick ? M.BRICK : M.STONE, pots: 2 },
          lod,
        );
      }
      h.services(a, r, { sides: 'lb', pipe: mixHex(P.wall, 0x6b7787, 0.3) });
      if (swing && !lod) {
        const X = dx < (q.x0 + q.x1) / 2 + 0.1 ? lerp(dx + 0.8, q.x1, 0.55) : lerp(q.x0, dx - 0.8, 0.45),
          z = (a.z1 + q.z1) / 2;
        at(mb, h.x(X), 0, z, 0, () => {
          mb.use(wood, M.WOOD)
            .box(-0.65, 0.95, -0.25, 0.65, 1.01, 0.25, 'xXyYzZ')
            .box(-0.65, 1.06, -0.27, 0.65, 1.45, -0.21, 'xXyYzZ');
          mb.use(0xc9d2d8, M.PLAIN);
          for (const e of [-0.6, 0.6]) mb.box(e - 0.012, 1.01, -0.012, e + 0.012, H - 0.02, 0.012, 'xXzZ');
        });
      }
      gardenLot(h, P, r, dx, q.z1 + 0.85, {
        soft: true,
        posts: { hex: P.pier, mat: P.brick ? M.BRICK : M.STONE, lamp: true, h: 1.35 },
      });
    },
  }),
  make({
    id: 'hm_g_wayo',
    zh: '田园台 和洋折衷邸',
    style: 'garden',
    zones: { RES_LOW: 0.8 },
    w: [7.6, 27],
    d: [10, 34],
    floors: [1, 2],
    floorH: 3,
    int: [0.4, 1],
    plan(b, r) {
      const wall = vary(r, r.pick([0xf0e6d2, 0xe6d6ba, 0xf4f1ea, 0xe9dcc0])),
        roof = vary(r, r.pick([0x5f6f88, 0x5a6a7e, 0x6b7484, 0x4f6a72])),
        west = vary(r, r.pick([0xf3eadb, 0xf6e3c0, 0xdce6e2, 0xf4f1ea])),
        wr = vary(r, r.pick([0xb5614c, 0x6e8a78, 0x8c5f4e, 0x5f8a78])),
        wood = r.pick([0x8f6a4a, 0x7d5f45, 0x9f7a56]),
        m = r.sign(),
        k = r.next(),
        two = b.floors > 1,
        o = room(b, r, G([6.4, 14], [6.4, 10])),
        { q, w, d } = o,
        H = 3.05,
        ew = 1.15,
        cw = clamp(w * 0.38, 2.7, 4.1),
        P = { ...o, m, wall, roof, west, wr, wood, k, two, H, cw };
      const S = { hex: wall, base: { h: 1.0, hex: wood, mat: M.WOOD } },
        irimoya = r.chance(0.5);
      P.a = vol({ ...q, z1: q.z1 - ew }, 0, H, { ...S });
      P.a.roof = { k: 'hip', rise: (Math.min(w, d - ew) / 2) * 0.46, over: 0.85 };
      P.e = vol({ x0: q.x0 + cw + 0.75, x1: q.x1 - 0.25, z0: P.a.z1, z1: q.z1 }, 0, 2.42, {
        hex: wood,
        mat: M.WOOD,
        roof: { k: 'shed', high: 'b', rise: 0.42, over: 0.55, mat: M.ROOF_TILE },
      });
      P.e.y1 = 2.2;
      P.c = vol({ x0: q.x0 - 0.12, x1: q.x0 + cw, z0: q.z1 - 3.4, z1: q.z1 + 0.35 }, 0, 3.35, {
        hex: west,
        base: { h: 0.6, hex: 0xc98468, mat: M.BRICK },
        roof: {
          k: 'gable',
          axis: 'z',
          rise: (cw / 2) * lerp(1.15, 1.4, k),
          over: 0.4,
          hex: wr,
          mat: M.ROOF_SHINGLE,
          gable: west,
          ridge: false,
        },
      });
      P.vols = [P.a, P.e, P.c];
      if (two) {
        const x0 = q.x0 + w * 0.3;
        P.u = vol({ x0, x1: q.x1 - 0.55, z0: q.z0 + 0.6, z1: P.a.z1 - 0.9 }, H, H + 3.0, { hex: wall });
        P.u.roof = irimoya
          ? { k: 'gable', axis: 'x', rise: (P.u.z1 - P.u.z0) * 0.25, over: 0.75, ornament: true, rafters: true }
          : { k: 'hip', rise: (Math.min(P.u.x1 - x0, P.u.z1 - P.u.z0) / 2) * 0.48, over: 0.8 };
        P.vols.push(P.u);
      }
      P.dx = q.x0 + cw + 0.75 + 0.95;
      P.wide = P.e.x1 - P.e.x0 > 3.4;
      return P;
    },
    draw(h, P, r, mb, lod) {
      const { a, e, c, u, q, dx, wood, k, H } = P,
        J = { kind: 'sliding', hex: 0x8f6a4a, sillHex: wood },
        F = { kind: 'casement', ny: 3, hex: 0xf6f4ee, trim: 0xf4f1ea },
        z1 = e.z1,
        stone = r.pick(['tree_pine', 'round', 'tree_pine']),
        lan = r.chance(0.7),
        top = r.pick(['arch', 'round']);
      h.on(e, 'f', (w) => {
        const x = w.c(dx);
        w.put(x, 0, 1.75, 2.1, () => {
          door(mb, x, 0.02, 0, 1.5, 2, { kind: 'lattice', hex: wood }, lod);
        });
        const lo = dx + 1,
          hi = e.x1 - 0.15;
        if (hi - lo > 1) {
          const s = ordered(w.c(lo), w.c(hi));
          w.win((s[0] + s[1]) / 2, 0.42, s[1] - s[0] - 0.1, 1.68, {
            ...J,
            nx: Math.max(2, Math.round((hi - lo) / 0.95)),
            ny: 2,
            sill: false,
          });
          if (!lod)
            mb.use(0xb9b4a8, M.STONE).box(
              (s[0] + s[1]) / 2 - 0.55,
              0,
              0.12,
              (s[0] + s[1]) / 2 + 0.55,
              0.24,
              0.52,
              'xXYZz',
            );
        }
      });
      {
        const x = h.x(dx),
          Y = 2.3;
        gableRoof(
          mb,
          x - 1.15,
          z1 - 0.05,
          x + 1.15,
          z1 + 1.15,
          Y,
          0.62,
          { axis: 'z', over: 0.22, th: 0.13, hex: P.roof, gable: P.wall },
          lod,
        );
        if (!lod) {
          mb.use(wood, M.WOOD);
          for (const s of [-1, 1]) mb.cbox(x + s * 1, 0, z1 + 0.98, 0.14, Y, 0.14, 'xXzZ');
          mb.box(x - 1.1, Y - 0.16, z1 + 0.93, x + 1.1, Y, z1 + 1.03, 'xXyzZ');
          mb.use(0xb9b4a8, M.STONE).box(x - 1.2, 0, z1, x + 1.2, 0.1, z1 + 1.3, 'xXYZ');
          mb.use(0xfff0cc, M.EMISSIVE, 110).cbox(x, Y - 0.42, z1 + 0.7, 0.2, 0.26, 0.2, 'xXyYzZ');
        }
        h.occ.push({ x0: dx - 1.4, x1: dx + 1.4, z0: z1, z1: z1 + 1.4 });
      }
      h.on(c, 'f', (w) => {
        const m = w.L / 2;
        w.put(m, 0, 2.3, 2.9, () => {
          if (k < 0.55)
            bayWindow(
              mb,
              m,
              0.6,
              0,
              Math.min(2.3, w.L - 0.7),
              2.15,
              { kind: k < 0.3 ? 'canted' : 'box', d: 0.6, wall: P.west, roof: P.wr, sill: 0.45 },
              lod,
            );
          else windowGeo(mb, m, 0.95, 0, Math.min(1.7, w.L - 0.9), 1.65, { ...F, kind: 'arch' }, lod);
        });
        if (!lod) windowGeo(mb, m, c.y1 + 0.35, 0, 0.62, 0.85, { kind: top, trim: 0xf4f1ea, nx: 1 }, lod);
      });
      for (const s of 'lr')
        h.on(c, s, (w) => w.win(w.c(s === 'l' ? (c.z0 + c.z1) / 2 : c.z1 - 0.9), 1.05, 0.85, 1.5, F));
      if (u) {
        h.on(u, 'f', (w) => {
          w.win(w.L / 2, H + 1.05, Math.min(3.6, w.L - 1.1), 1.25, { ...J, nx: 4, grille: undefined });
          w.bar(0, H + 2.66, w.L, H + 2.8, wood, 0.05);
        });
        for (const s of 'lrb')
          h.on(u, s, (w) => {
            w.win(w.L / 2, H + 1.15, Math.min(1.6, w.L - 1), 1.1, J);
            for (const x of [0, w.L - 0.12]) w.bar(x, H + 0.3, x + 0.12, H + 2.95, wood);
          });
      }
      flanks(h, a, r, [0], J, {
        side: [
          [1.5, 1, 1.15],
          [0.8, 0.8, 1.3],
        ],
        back: [
          [1.7, 1.75, 0.35],
          [1.2, 0.8, 1.2],
        ],
        p: 0.85,
        sides: 'rb',
      });
      h.on(a, 'l', (w) => w.win(w.c(lerp(a.z0, c.z0, 0.5)), 1.2, 1.1, 0.95, J));
      h.services(a, r, { sides: 'rb', pipe: 0xa87f58 });
      chimney(
        mb,
        h.x(c.x0 + 0.65),
        c.z0 + 0.8,
        3.7,
        c.roof.rise * 0.75 + 0.9,
        { w: 0.6, d: 0.6, hex: 0xc8705a, pots: 1 },
        lod,
      );
      const L0 = dx + 1.7,
        L1 = Math.min(P.X - 1.1, q.x1);
      if (lan && !lod && P.f > 3.8 && L1 - L0 > 0.7) {
        stoneLantern(mb, h.x(Math.min(L1, L0 + 0.9)), z1 + 1.35);
        h.occ.push({
          x0: Math.min(L1, L0 + 0.9) - 0.4,
          x1: Math.min(L1, L0 + 0.9) + 0.4,
          z0: z1 + 0.95,
          z1: z1 + 1.75,
        });
      }
      gardenLot(h, P, r, dx, z1 + 1.3, {
        path: 'stone',
        pine: stone === 'tree_pine',
        roofed: k > 0.4,
        posts: { hex: k > 0.4 ? 0x8f6a4a : 0xc9c4b8, mat: k > 0.4 ? M.WOOD : M.STONE, h: 1.75, w: 0.36 },
      });
    },
  }),
  make({
    id: 'hm_g_prairie',
    zh: '田园台 草原式宅邸',
    style: 'garden',
    zones: { RES_LOW: 0.9 },
    w: [7, 28],
    d: [10, 34],
    floors: [2, 2],
    floorH: 3,
    int: [0.5, 1],
    plan(b, r) {
      const wall = vary(r, r.pick([0xf0e4cc, 0xf4f1ea, 0xe9d9c3, 0xe3dccb])),
        pier = vary(r, r.pick([0xb9695a, 0xc98468, 0xcfc6b4, 0xd8a888, 0xb8a78e])),
        roof = vary(r, r.pick([0x6e8a78, 0x8c5f4e, 0x6b7787, 0x7f8c98, 0xa86a50])),
        m = r.sign(),
        k = r.next(),
        o = room(b, r, G([6, 14.5], [6.2, 11])),
        { q, w, d } = o,
        H = 2.95,
        pm = ((pier >> 8) & 255) < 150 ? M.BRICK : M.STONE,
        R = (v, s, over) => ({
          k: 'hip',
          rise: (Math.min(v.x1 - v.x0, v.z1 - v.z0) / 2) * s,
          over,
          mat: M.ROOF_SHINGLE,
          ridge: false,
        }),
        P = { ...o, m, wall, pier, pm, roof, k, H };
      const gl = o.car && w > 9 && k < 0.7;
      P.a = vol({ ...q, z1: q.z1 - 1.1 }, 0, H, { hex: wall, base: { h: 0.95, hex: pier, mat: pm } });
      P.a.roof = R(P.a, 0.34, 0.85);
      const x = q.x0 + w * lerp(0.2, 0.32, k);
      P.u = vol({ x0: x, x1: q.x1 - w * 0.08, z0: q.z0 + 0.8, z1: q.z1 - 1.9 }, H, H + 3.1, { hex: wall });
      P.u.roof = R(P.u, 0.36, 1);
      P.c = vol({ x0: q.x1 - w * 0.5, x1: q.x1 - 0.35, z0: P.a.z1 - 0.8, z1: q.z1 }, 0, H + 0.55, {
        hex: wall,
        base: { h: 1.15, hex: pier, mat: pm },
        roof: { k: 'slab', over: 0.75, th: 0.24, rim: mixHex(roof, 0xffffff, 0.35) },
      });
      P.s = vol({ x0: P.c.x0 - 1.25, x1: P.c.x0 + 0.1, z0: q.z1 - 2.3, z1: q.z1 + 0.22 }, 0, H + 4.3, {
        hex: pier,
        mat: pm,
        blind: true,
        roof: { k: 'slab', over: 0.16, th: 0.18, hex: 0xd3d8d8 },
      });
      for (const e of [P.s.x0, P.s.x1]) if (Math.abs(P.u.x0 - e) < 0.12) P.u.x0 = e + 0.2;
      P.vols = [P.a, P.u, P.c, P.s];
      P.gl = gl;
      P.dx = P.s.x0 - 0.85;
      return P;
    },
    draw(h, P, r, mb, lod) {
      const { a, u, c, s, q, dx, H, k, pier, pm } = P,
        F = { kind: 'grid', ny: 3, hex: 0x8f6a4a, sill: false },
        tr = 0xe3dccb,
        dh = r.pick([0x8f6a4a, 0x9f7a56, 0x5f8a78]),
        pl = r.pick(FLOWER);
      h.on(a, 'f', (w) => {
        w.put(w.c(dx), 0, 1.35, 2.5, (x) => {
          door(mb, x, 0.02, 0, 1.05, 2.15, { kind: 'panel', hex: dh, step: 0.15 }, lod);
          lampWall(mb, x + 0.68, 1.7, 0, 'box', {}, lod);
        });
        const lo = q.x0 + 0.3,
          hi = dx - 0.85;
        if (hi - lo > 1)
          w.win(w.c((lo + hi) / 2), 1.2, hi - lo - 0.2, 1.4, { ...F, nx: Math.max(2, Math.round((hi - lo) / 0.6)) });
      });
      h.on(c, 'f', (w) => w.win(w.L / 2, 1.3, w.L - 0.9, 1.75, { ...F, nx: Math.max(3, Math.round(w.L / 0.62)) }));
      h.on(c, 'r', (w) => w.win(w.L / 2, 1.3, Math.min(1.1, w.L - 0.5), 1.75, { ...F, nx: 2 }));
      h.on(u, 'f', (w) => {
        w.win(w.L / 2, H + 1.55, w.L - 0.9, 1.3, { ...F, nx: Math.max(4, Math.round(w.L / 0.62)) });
      });
      for (const x of 'lrb')
        h.on(u, x, (w) => {
          w.win(w.L / 2, H + 1.55, w.L * 0.55, 1.3, { ...F, nx: Math.max(2, Math.round(w.L * 0.8)) });
        });
      if (!lod) {
        bands(mb, h.q(u), [H + 1.36, H + 2.88], { h: 0.13, d: 0.06, hex: mixHex(pier, 0x6b5a50, 0.3), mat: M.WOOD });
        mb.use(tr, M.CONCRETE);
        for (const v of [c]) h.on(v, 'f', (w) => mb.box(-0.06, 1.12, 0, w.L + 0.06, 1.24, 0.1, 'xXyYZ'));
        h.on(s, 'f', (w) => {
          const n = 3;
          mb.use(tr, M.CONCRETE);
          for (let i = 0; i < n; i++)
            mb.box(w.L / 2 - 0.09, 1.5 + i * 1.7, 0, w.L / 2 + 0.09, 2.9 + i * 1.7, 0.06, 'xXyYZ');
        });
      }
      h.border(c.x0 + 0.15, c.z1 + 0.15, c.x1 - 0.1, c.z1 + 0.85, { hedge: k > 0.6 }, r);
      if (!lod) {
        const Q = h.q({ x0: q.x0 + 0.1, x1: dx - 1 });
        if (Q.x1 - Q.x0 > 1.2) {
          mb.use(pier, pm).box(Q.x0, 0, a.z1 + 0.05, Q.x1, 0.55, a.z1 + 0.6, 'xXYZz');
          const n = Math.round((Q.x1 - Q.x0) / 0.55);
          for (let i = 0; i < n; i++) {
            const cc = i % 2 ? pl : 0x6fb45c;
            lump(mb, lerp(Q.x0, Q.x1, (i + 0.5) / n), 0.62, a.z1 + 0.32, 0.26, 0.24, 0.24, {
              low: mixHex(cc, 0x2f7a62, 0.4),
              top: cc,
              seg: 6,
              rings: 3,
              open: true,
            });
          }
        }
      }
      h.occ.push({ x0: q.x0, x1: dx - 0.9, z0: a.z1, z1: a.z1 + 0.65 });
      flanks(
        h,
        a,
        r,
        [0],
        { ...F, kind: 'casement' },
        {
          side: [
            [1.6, 1.1, 1.2],
            [0.8, 1.1, 1.2],
          ],
          back: [
            [1.7, 2, 0.15],
            [1.4, 1.1, 1.15],
          ],
        },
      );
      h.services(a, r, { sides: 'lb', pipe: 0xa87f58 });
      if (P.gl && P.car && lod < 2) {
        const C = h.q(P.car),
          z = Math.min(P.Z - 0.9, a.z1 + 5.4);
        if (h.H < 0.35 && z - a.z1 > 2.5 && P.car.x1 < dx - 0.9)
          h.occ.push({ x0: P.car.x0 - 0.8, x1: P.car.x1 + 0.8, z0: a.z1, z1: z + 0.8 }) &&
            carport(
              mb,
              Math.max(C.x0, -P.X + 0.95),
              a.z1 + 0.95,
              Math.min(C.x1, P.X - 0.95),
              z,
              0,
              { kind: 'wood', posts: 'both', h: 2.2, roof: mixHex(P.roof, 0xffffff, 0.2) },
              lod,
            );
      }
      gardenLot(h, P, r, dx, a.z1, {
        path: r.pick(['brick', 'stone']),
        low: true,
        posts: { hex: pier, mat: pm, h: 1.25, w: 0.62, lamp: k > 0.5 },
      });
    },
  }),
];
/** x range of a design range as [x0, z0, x1, z1] helper for kit parts: here a small terrace group. */
function ord(h, a, c) {
  return [Math.min(h.x(a), h.x(c)), h.P.c.z0 + 0.7, Math.max(h.x(a), h.x(c)), h.P.c.z1 - 0.7];
}
/** Joints of the formwork panels on fair faced concrete, broken by windows, and the tie holes. */
function formwork(w, y0, y1, hex) {
  if (w.lod) return;
  const c = mixHex(hex, 0x55657e, 0.3),
    n = Math.max(1, Math.round(w.L / 1.8)),
    m = Math.max(1, Math.round((y1 - y0) / 1));
  for (let i = 1; i < n; i++) {
    const x = (w.L * i) / n;
    w.bar(x - 0.012, y0 + 0.05, x + 0.012, y1 - 0.05, c, 0.024, M.PLAIN);
  }
  for (let j = 1; j < m; j++) {
    const y = lerp(y0, y1, j / m);
    w.bar(0, y - 0.012, w.L, y + 0.012, c, 0.046, M.PLAIN);
  }
}
/** Stone balustrade along a design path. */
function balusters(h, pts, y, hex) {
  const { mb, lod } = h,
    p = h.path(pts);
  mb.use(hex, M.PLASTER);
  if (lod) {
    strip(mb, p, 0.16, y, y + 0.95);
    return;
  }
  strip(mb, p, 0.2, y, y + 0.12, {});
  strip(mb, p, 0.24, y + 0.82, y + 0.95, { bottom: true });
  for (let i = 1; i < p.length; i++) {
    const [a, c] = [p[i - 1], p[i]],
      L = Math.hypot(c[0] - a[0], c[1] - a[1]),
      n = Math.max(2, Math.round(L / 0.27));
    mb.use(hex, M.PLAIN);
    for (let j = 0; j <= n; j++) {
      const x = lerp(a[0], c[0], j / n),
        z = lerp(a[1], c[1], j / n);
      if (j === 0 || j === n) {
        if (i === 1 || j) mb.cbox(x, y + 0.12, z, 0.21, 0.7, 0.21, 'xXzZ');
      } else mb.cyl(x, y + 0.12, z, 0.075, 0.7, 5, { r1: 0.045, cap: false });
    }
  }
}
const ordered = (a, c) => (a < c ? [a, c] : [c, a]);
/** Yard proportions of 田园台: a third to nearly half of the depth is front garden. */
const G = (W, D) => ({ W, D, fy: [0.3, 0.44], gap: 1.1, back: 1.2, car: 0.8 });
/** Front garden, hedge, gate posts and tall trees that all 田园台 houses share; every part varies. zd = where the path ends. o: posts, formal (clipped, symmetrical), soft (flowers), pine, path, low, roofed (tiled gate). */
function gardenLot(h, P, r, dx, zd, o) {
  const { b, mb, lod, X, Z } = h,
    big = r.pick([
      ['tree_zelkova'],
      ['tree_sakura'],
      ['tree_ginkgo'],
      ['tree_camphor'],
      ['tree_sakura', 'tree_zelkova'],
    ]),
    fk = o.low ? r.pick(['stone', 'hedge', 'brick']) : r.pick(['hedge', 'hedge', 'hedge', 'stone', 'bars']),
    hh = r.f(1.05, 1.6),
    tone = r.pick([0x5ba35a, 0x6fb45c, 0x4f9a5f, 0x67a964]),
    gx = gateX(P, dx),
    pk = o.path || r.pick(['brick', 'stone', 'setts', 'gravel']),
    dk = r.pick(['gravel', 'setts', 'brick']),
    T = r.i(1, 3),
    bird = r.chance(0.5),
    bk = r.pick(['pergola', 'shed', 'none', 'laundry']);
  if (o.formal && Z - zd > 2.4 && !lod) {
    const lo = P.car ? P.car.x1 + 0.4 : -X + 0.9;
    for (const [a, c] of [
      [lo, gx - 1.15],
      [gx + 1.15, X - 0.9],
    ])
      if (c - a > 1.2) {
        h.hedgeRing(a, zd + 0.3, c, Z - 1.1, tone);
        if (bird && c - a > 2.2) {
          const x = h.x((a + c) / 2),
            z = (zd + Z - 0.8) / 2;
          mb.use(0xd9cdb8, M.STONE).cyl(x, 0, z, 0.16, 0.75, 8, { r1: 0.1, cap: false });
          mb.cyl(x, 0.75, z, 0.14, 0.14, 10, { r1: 0.42, cap: false });
          mb.use(0x6fc4e6, M.WATER_STILL).cyl(x, 0.85, z, 0.36, 0.001, 10, {});
        }
      }
  }
  h.site(
    {
      ground: 'grass',
      gate: { x: gx, w: 1.45 },
      door: [dx, zd],
      car: P.car,
      path: pk,
      drive: dk,
      front: {
        kind: fk,
        h: { hedge: hh, stone: 0.85, brick: 0.8, bars: 1.45 }[fk],
        hex: { hedge: tone, bars: 0x55657e, brick: o.posts.mat === M.BRICK ? o.posts.hex : 0xc98468 }[fk],
        baseHex: 0xd9cdb8,
        base: 0.5,
      },
      side: { kind: 'hedge', h: hh + 0.25, hex: tone },
      posts: { h: 1.65, w: 0.5, ...o.posts },
      leaf: fk === 'hedge' && r.chance(0.4) ? 'wood' : 'bars',
      leafHex: o.posts.mat === M.WOOD ? 0x8f6a4a : 0x55657e,
      open: r.pick([0, 0, 0.6]),
      slide: r.chance(0.25),
    },
    r,
  );
  if (o.roofed && h.H < 0.35 && !lod) {
    const x = h.x(gx),
      z = Z - 0.5,
      y = 2.25;
    mb.use(0x8f6a4a, M.WOOD);
    for (const s of [-1, 1]) mb.cbox(x + s * 0.93, 1.84, z + 0.06, 0.16, y - 1.84, 0.16, 'xXzZ');
    gableRoof(
      mb,
      x - 1.2,
      z - 0.3,
      x + 1.2,
      z + 0.35,
      y,
      0.3,
      { axis: 'x', over: 0.14, th: 0.1, hex: P.roof, gable: 0x8f6a4a, gableMat: M.WOOD },
      lod,
    );
    mb.use(0x8f6a4a, M.WOOD).box(x - 1.2, y - 0.001, z - 0.3, x + 1.2, y, z + 0.35, 'y');
  }
  const bz = P.q.z0 + Z;
  if (bz > 3 && lod < 2) {
    const x0 = clamp(P.dx - 3, -X + 0.9, X - 4),
      y0 = -Z + 0.8;
    if (bk === 'pergola') {
      pergola(h, x0, y0, x0 + 3, y0 + Math.min(2.2, bz - 1), 0, 2.2, 0x9f7a56, 0xc9a4e0);
      h.occ.push({ x0, x1: x0 + 3, z0: y0, z1: y0 + 2.2 });
    } else if (bk === 'laundry') {
      laundryFrame(mb, ...ordered(h.x(x0), h.x(x0 + 2.8)), y0 + 0.7, 0, r, lod);
      h.occ.push({ x0, x1: x0 + 2.8, z0: y0, z1: y0 + 1.4 });
    } else if (bk === 'shed') {
      const Q = h.q({ x0, x1: x0 + 2 });
      gardenShed(mb, Q.x0, y0, 2, 1.3, 0, { wood: true, hex: 0xb98a5e }, lod);
      h.occ.push({ x0, x1: x0 + 2, z0: y0, z1: y0 + 1.5 });
    }
  }
  h.plants(
    {
      big: o.pine ? ['tree_pine', ...big.slice(1)] : big,
      trees: T + (b.w > 13 ? 2 : 0),
      h: [3.2, 6],
      kinds: o.pine
        ? ['round', 'sakura', 'round']
        : o.formal
          ? ['column', 'round', 'column']
          : ['round', 'sakura', 'round', 'column'],
      shrubs: o.formal ? 8 : 15,
      flowers: o.soft ? 0.7 : 0.45,
    },
    r,
  );
}
/** Gable roof of the kit plus the undersides of its overhang at the gable ends, which one sees from the street. */
const gableRoof = gableTop;
/** Bay window of the kit; far away its front keeps the glass, one pane per floor. */
const bayWindow = bayKit;
/** Triangular knee braces under a low gable; the middle one only when the gable is higher than free. */
function knees(mb, L, H, k, hex, free) {
  mb.use(hex, M.WOOD);
  for (const t of (k * L) / 2 > free ? [0.06, 0.5, 0.94] : [0.06, 0.94]) {
    const x = L * t,
      y = H + k * Math.min(x, L - x) - 0.12;
    mb.box(x - 0.05, y - 0.5, 0, x + 0.05, y - 0.02, 0.09, 'xXyYZ');
    mb.box(x - 0.05, y - 0.11, 0.09, x + 0.05, y - 0.02, 0.6, 'xXyYZ');
    beam(mb, [x, y - 0.46, 0.08], [x, y - 0.1, 0.5], 0.07, 0.07, false);
  }
}
/** Stone lantern of a Japanese garden, 1.4 m high. */
function stoneLantern(mb, x, z) {
  const c = 0xb9b8b0;
  mb.use(c, M.STONE).cyl(x, 0, z, 0.26, 0.14, 6, {});
  mb.cyl(x, 0.14, z, 0.1, 0.6, 6, { cap: false });
  mb.cyl(x, 0.74, z, 0.13, 0.12, 6, { r1: 0.24 });
  mb.use(0xfff0cc, M.EMISSIVE, 70).cbox(x, 0.86, z, 0.22, 0.2, 0.22, 'xXzZ');
  mb.use(c, M.STONE).cyl(x, 1.06, z, 0.36, 0.2, 6, { r1: 0.06, capBottom: true });
  mb.sphere(x, 1.31, z, 0.07, 5, 3);
}
/** Antenna or vents on a small flat roof. */
function roofPipe(h, v, r) {
  const { mb } = h,
    x = h.x(lerp(v.x0, v.x1, 0.3)),
    z = lerp(v.z0, v.z1, 0.3);
  if (r.chance(0.5)) antenna(mb, x, z, v.y1, { kind: 'tv', h: 2 });
  else dish(mb, x, z, v.y1, { r: 0.45 });
}
/** Part of a convex plan polygon in front of the line z = z0. */
function clipZ(p, z0) {
  const o = [];
  p.forEach((a, i) => {
    const c = p[(i + 1) % p.length];
    if (a[1] >= z0) o.push(a);
    if (a[1] >= z0 !== c[1] >= z0) o.push([lerp(a[0], c[0], (z0 - a[1]) / (c[1] - a[1])), z0]);
  });
  return o;
}
archetypes.forEach(fitHouse); // far boxes and the colours of the simpler levels follow the mesh
