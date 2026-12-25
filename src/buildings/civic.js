// Public buildings: schools, kindergartens, clinics, hospitals, fire and police stations, libraries, halls (special lots, src/buildings/uses.js) and the ordinary lots of zone CIVIC.
//
// How a building is made. plan(S, b, rng) decides everything on a Site and runs alike for every lod and for far(): volumes S.vol(...), claimed ground, closures S.add((mb, lod, r) => ...) for all that hangs on or stands beside them.
//  - Volumes are boxes for massing() of the kit, drawn by mass(): facade per side, own material for the ground storey (g), ledges / balconies (led), piers (pier), pitched roof (top) or flat roof with edge and equipment (clut).
//  - Ground: every thing gets a claimed rectangle. fit() searches free ground, so pools, bicycle sheds, trees and cars never stand in each other. Street access goes through gate(): ramps and steps when the lot lies higher.
//  - r is a private stream of the closure (same numbers on every lod).
import { fitFar } from './farfit.js';
import { M, FAR } from '../../core/matids.js';
import { LAYER } from '../../core/constants.js';
import { Rng, hashN } from '../../core/rng.js';
import { mixHex } from '../../core/plantkit.js';
import {
  onWall,
  onSide,
  at,
  beam,
  disc,
  hollow,
  sheet,
  strip,
  yards,
  lotBase,
  fence,
  fenceLot,
  gate,
  bikeShed,
  plantBed,
  parkedCars,
  prop,
  windowGeo,
  door,
  rollerDoor,
  entrance,
  sash,
  pane,
  exteriorStair,
  acColumn,
  acUnit,
  meterBoxes,
  pipeRun,
  vent,
  ladder,
  massing,
  parapet,
  gableRoof,
  hipRoof,
  barrelRoof,
  leanTo,
  sawtooth,
  railing,
  roofClutter,
  helipad,
  fasciaSign,
  banner,
  cafeTables,
  vary,
} from '../../core/buildkit.js';
export const family = 'civic';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t,
  TAU = Math.PI * 2,
  HALF = Math.PI / 2,
  MARK = LAYER.MARKING;
const WALL = [0xf4f1ea, 0xede7db, 0xe3e8ec, 0xd8e2ea, 0xf2e4d0, 0xe9d9c3, 0xdce6e2, 0xcfdce8],
  BRICK = [0xc8705a, 0xb9695a, 0xd98b66, 0xc98468],
  TILE = [0x5f6f88, 0xb5614c, 0x4f6a72, 0x8c5f4e, 0x6e8a78],
  FLAT = [0xc3ccd2, 0xb5c0c8, 0xd3d8d8, 0x9dbfa2, 0xa9c4d8],
  METAL = [0x7f93a8, 0x9fb4c4, 0x6f9a94, 0xb9745e, 0x8fa6c2, 0x9dbfa2];
const ACC = [0xe5522f, 0x2f7fc9, 0xf2b33c, 0x3f9a78, 0xd8688a, 0x5b6fb5, 0xef8a4a, 0x35a3a8],
  STONE = [0xe6e0d2, 0xdcdfe0, 0xeae2d0, 0xd9d4cc, 0xe3e6e6],
  WOODS = [0xb98a5e, 0xc79a6c, 0xa87650, 0xd3ae82],
  GLASS = [0x9cc7ea, 0xb5d8f2, 0xa9d3e8, 0xc9e4f4],
  STEEL = 0x8b99a8,
  WHITE = 0xf6f4ee,
  INK = 0x4a5a74,
  RED = 0xe5522f;

// ------------------------------------------------------------------------------------------------ site
const BEDTREE = { sakura: 'tree_sakura', round: 'tree_zelkova', pine: 'tree_pine' };
let cur = null; // the wall on which a part is being drawn
/** Rain pipe that keeps clear of the piers of its wall and whose clamps never end level with a ledge. */
function drain(mb, x, y0, y1, z, o, lod) {
  if (lod) return;
  const { v, side, L } = cur,
    p = v.pier,
    at = v.ly && (v.led.sides || 'f').includes(side) ? v.ly : [];
  if (p && (p.sides || 'f').includes(side)) {
    const k = L / Math.max(1, Math.round(L / (p.bay ?? v.bay)));
    if (k > (p.w ?? 0.36) + 0.4) x = (clamp(Math.floor(x / k), 0, Math.round(L / k) - 1) + 0.5) * k;
  }
  for (let j = 0; j < 10; j++, y1 -= 0.037) {
    const n = clamp(Math.round((y1 - y0) / 2.4), 1, 14);
    let ok = true;
    for (let i = 0; i < n && ok; i++) {
      const y = lerp(y0, y1, (i + 0.6) / n);
      ok = at.every((q) => Math.abs(y - q) > 0.014 && Math.abs(y + 0.05 - q) > 0.014);
    }
    if (ok) break;
  }
  pipeRun(mb, x, y0, y1, z, o, lod);
}
class Site {
  constructor(b, rng) {
    Object.assign(this, {
      b,
      X: b.w / 2,
      Z: b.d / 2,
      H: Math.max(0, -(b.front || 0)),
      r: rng,
      V: [],
      C: [],
      A: [],
      foot: [],
      D: [],
      G: [],
      rd: 0,
      ground: { kind: 'paving' },
      fence: null,
    });
  }
  free(x0, z0, x1, z1, m = 0) {
    if (x0 < -this.X + 0.35 || x1 > this.X - 0.35 || z0 < -this.Z + 0.35 || z1 > this.Z - 0.35) return false;
    for (const c of this.C) if (c[0] < x1 + m && c[2] > x0 - m && c[1] < z1 + m && c[3] > z0 - m) return false;
    return true;
  }
  claim(x0, z0, x1, z1) {
    this.C.push([x0, z0, x1, z1]);
    return { x0, z0, x1, z1 };
  }
  /** Volume of the building from y0 (default 0) to y1. Fields: see mass(). */
  vol(x0, z0, x1, z1, y1, o = {}) {
    const v = { x0, z0, x1, z1, y0: 0, y1, hex: 0xf4f1ea, m: M.WIN_PUNCHED, bay: 3.2, fh: 3.6, ...o };
    this.V.push(v);
    if (v.y0 < 2.4) this.claim(x0 - 0.5, z0 - 0.5, x1 + 0.5, z1 + 0.5);
    if (v.y0 === 0) this.foot.push({ x0, z0, x1, z1 });
    return v;
  }
  add(fn) {
    const i = this.D.length;
    this.D.push((mb, lod) => fn(mb, lod, new Rng(hashN(this.b.seed, i, 5))));
  }
  /** Works on one wall of a volume: fn(mb, L, lod, r), x along the wall, y above the lot, z out of the wall. */
  on(v, side, fn, max = 0) {
    this.add((mb, lod, r) => {
      if (lod <= max)
        onSide(mb, v, side, (L) => {
          cur = { v, side, L };
          fn(mb, L, lod, r);
        });
    });
  }
  area(kind, x0, z0, x1, z1, o) {
    if (x1 - x0 > 0.05 && z1 - z0 > 0.05)
      this.A.push({
        kind,
        x0: Math.max(x0, -this.X),
        z0: Math.max(z0, -this.Z),
        x1: Math.min(x1, this.X),
        z1: Math.min(z1, this.Z),
        ...o,
      });
  }
  /** Street access, centre x, width w: 'ramp' for vehicles or 'steps'. Returns the depth it takes from the front edge. */
  gate(x, w, kind = 'ramp') {
    const { b, H, X, Z } = this,
      x0 = clamp(x - w / 2, -X + 0.6, X - 0.6 - w),
      x1 = x0 + w;
    let dep = 0;
    if (kind === 'ramp' && H / 0.3 > b.d * 0.4) kind = 'steps'; // on a shallow lot high above the street a ramp would take the place of the house
    if (H > 0.3) {
      if (kind === 'ramp')
        dep = clamp(H / 0.15, Math.min(H / 0.3, b.d * 0.7), Math.max(Math.min(8, b.d * 0.45), H / 0.3));
      else {
        const n = Math.max(2, Math.ceil(H / 0.175));
        dep = (n - 1) * clamp(Math.min(4.5, b.d * 0.45) / (n - 1), 0.2, 0.31);
      }
    }
    if (this.G.some((g) => x0 < g.x1 + 0.8 && x1 > g.x0 - 0.8)) return dep;
    this.G.push({ kind, x0, x1, ...(kind === 'ramp' ? { maxDepth: 8 } : {}) });
    this.claim(x0 - 0.3, Z - Math.max(dep + 0.4, 2), x1 + 0.3, Z);
    this.rd = Math.max(this.rd, dep);
    return dep;
  }
  /** Depth a gate would take, before it is made. */
  need(kind = 'ramp') {
    const g = this.G.length,
      c = this.C.length,
      d = this.rd,
      v = this.gate(0, 2, kind);
    this.G.length = g;
    this.C.length = c;
    this.rd = d;
    return v;
  }
  /** Free ground for w x d, best by score(cx, cz); claims it. */
  fit(w, d, score = (x, z) => z, m = 0.4) {
    const { X, Z } = this,
      nx = clamp(Math.ceil((2 * X - w) / 1.5), 1, 34),
      nz = clamp(Math.ceil((2 * Z - d) / 1.5), 1, 30);
    let B = null,
      s = -1e9;
    if (w > 2 * X - 1.8 || d > 2 * Z - 1.8) return null;
    for (let i = 0; i <= nx; i++)
      for (let j = 0; j <= nz; j++) {
        const x0 = lerp(-X + 0.9, X - 0.9 - w, i / nx),
          z0 = lerp(-Z + 0.9, Z - 0.9 - d, j / nz),
          v = score(x0 + w / 2, z0 + d / 2);
        if (v > s && this.free(x0, z0, x0 + w, z0 + d, m)) {
          s = v;
          B = [x0, z0, x0 + w, z0 + d];
        }
      }
    return B ? this.claim(...B) : null;
  }
  tree(x, z, id = 'tree_zelkova', s = 0.8, pit = true) {
    const e = 0.75;
    if (!this.free(x - e, z - e, x + e, z + e)) return false;
    this.claim(x - e, z - e, x + e, z + e);
    const yaw = this.r.f(0, 6.28),
      sd = this.r.i(1, 9999),
      k = s * this.r.f(0.88, 1.12);
    if (pit) this.area('grass', x - 0.7, z - 0.7, x + 0.7, z + 0.7);
    this.add((mb, lod) => {
      if (lod < 2) prop(mb, id, x, 0, z, yaw, k, sd);
    });
    return true;
  }
  /** Trees along lot sides. */
  row(sides, { step = 8, inset = 3, id = 'tree_sakura', s = 0.8, pit = true } = {}) {
    const { X, Z } = this,
      I = Math.min(inset, X * 0.3, Z * 0.3);
    for (const e of sides) {
      const L = e === 'f' || e === 'b' ? 2 * X : 2 * Z,
        n = Math.max(1, Math.floor((L - 2 * I) / step));
      for (let i = 0; i <= n; i++) {
        const t = lerp(I, L - I, (i + (i && i < n ? this.r.f(-0.15, 0.15) : 0)) / n),
          k = Array.isArray(id) ? this.r.pick(id) : id;
        if (e === 'f') this.tree(t - X, Z - I, k, s, pit);
        else if (e === 'b') this.tree(t - X, -Z + I, k, s, pit);
        else if (e === 'l') this.tree(-X + I, t - Z, k, s, pit);
        else this.tree(X - I, t - Z, k, s, pit);
      }
    }
  }
  /** Scatters trees, bushes and benches on what is left. */
  scatter(n, ids = ['tree_zelkova', 'tree_round_s'], s = 0.75, box = null) {
    const q = box || { x0: -this.X + 2.6, x1: this.X - 2.6, z0: -this.Z + 2.6, z1: this.Z - 2.6 };
    for (let i = 0; i < n; i++) {
      const x = this.r.f(q.x0, q.x1),
        z = this.r.f(q.z0, q.z1),
        id = this.r.pick(ids);
      if (this.free(x - 1.7, z - 1.7, x + 1.7, z + 1.7)) this.tree(x, z, id, s);
    }
  }
  small(id, x, z, yaw = 0, w = 1.8, d = 0.8) {
    const t = Math.abs(Math.sin(yaw)) > 0.7,
      a = (t ? d : w) / 2,
      c = (t ? w : d) / 2;
    if (!this.free(x - a, z - c, x + a, z + c)) return;
    this.claim(x - a, z - c, x + a, z + c);
    const sd = this.r.i(1, 999);
    this.add((mb, lod) => {
      if (lod < 1) prop(mb, id, x, 0, z, yaw, 1, sd);
    });
  }
  bed(x0, z0, x1, z1, o = {}) {
    if (x1 - x0 < 0.8 || z1 - z0 < 0.8 || !this.free(x0, z0, x1, z1)) return;
    this.claim(x0, z0, x1, z1);
    this.foot.push({ x0, z0, x1, z1 });
    const { trees = 0, kind, h = [4, 5], ...q } = o,
      r = this.r;
    this.add((mb, lod, r) => plantBed(mb, x0, z0, x1, z1, 0, q, r, lod));
    const T = Array.from({ length: trees }, (_, i) => [
      lerp(x0, x1, (i + 0.5 + r.f(-0.15, 0.15)) / trees),
      lerp(z0, z1, 0.5),
      r.f(...h) / 9,
      r.f(0, TAU),
    ]);
    if (T.length)
      this.add((mb, lod) => {
        if (lod < 2) for (const [x, z, s, a] of T) prop(mb, BEDTREE[kind] || 'tree_round_s', x, 0.14, z, a, s);
      });
  }
  /** Asphalt with a row of bays at z (open towards dir); returns false when the ground is taken. */
  cars(x0, x1, z, dir = 1, o = {}) {
    const n = Math.floor((x1 - x0) / 2.5),
      a = dir > 0 ? z : z - 5.2,
      X1 = x0 + n * 2.5;
    if (n < 1 || !this.free(x0, a, X1, a + 5.2)) return false;
    this.claim(x0, a, X1, a + 5.2);
    this.area('asphalt', x0 - 0.3, a - 0.1, X1 + 0.3, a + 5.3);
    this.add((mb, lod, r) => parkedCars(mb, x0, X1, z, 0, { dir, fill: 0.65, ...o }, r, lod));
    return true;
  }
  /** Car park somewhere on free ground: a row of bays with its lane, as long as it fits. */
  park(sizes = [14, 10, 7, 4], score = (x, z) => -z, o = {}) {
    for (const n of sizes) {
      const q = this.fit(n * 2.5 + 0.4, 10.8, score, 0.3);
      if (!q) continue;
      this.area('asphalt', q.x0, q.z0, q.x1, q.z1);
      this.add((mb, lod, r) => parkedCars(mb, q.x0 + 0.2, q.x1 - 0.2, q.z0 + 0.1, 0, { fill: 0.7, ...o }, r, lod));
      return q;
    }
    return null;
  }
  car(id, x, z, yaw = 0) {
    const sd = this.r.i(1, 999);
    this.add((mb, lod) => {
      if (lod < 2) prop(mb, id, x, 0, z, yaw, 1, sd);
    });
  }
  shed(x0, x1, z, o = {}) {
    const d = 2.1;
    if (x1 - x0 < 1.6 || !this.free(x0, z, x1, z + d)) return;
    this.claim(x0, z, x1, z + d);
    this.add((mb, lod, r) => bikeShed(mb, x0, x1, z, 0, { fill: 0.75, ...o }, r, lod));
  }
  build(mb, lod) {
    const { b } = this;
    mass(mb, b, this.V, lod);
    for (const d of this.D) d(mb, lod);
    if (lod > 1) return;
    const q = lotBase(b, mb, lod, {
      ...this.ground,
      yards: lod ? this.A.filter((q) => (q.x1 - q.x0) * (q.z1 - q.z0) > 12) : this.A,
      footprint: this.foot,
      front: this.G.length
        ? this.G.map((g) => {
            const P = (this.porch || []).filter((p) => p[0] < g.x1 && p[1] > g.x0);
            return P.length ? { ...g, room: this.Z - Math.max(...P.map((p) => p[2])) } : g;
          })
        : false,
      ...(this.fence ? { rim: false } : {}),
    });
    if (this.fence) {
      const F = this.fence;
      for (const g of fenceLot(mb, b, { ...F, gates: q.gates }, lod))
        if (F.gate)
          gate(
            mb,
            g,
            0,
            { kind: F.gate, h: Math.min(1.5, F.h || 1.3), hex: F.gateHex ?? 0x6f7f92, open: F.open ?? 0.9 },
            lod,
          );
    }
  }
  far(fac = FAR.PUNCHED) {
    if (this.F) return { fac, ...this.F };
    const L = this.V.map((v) => [
        (v.x0 + v.x1) / 2,
        (v.z0 + v.z1) / 2,
        v.x1 - v.x0,
        v.z1 - v.z0,
        Math.max(0, v.y0),
        v.y1 + (v.top ? (v.top.rise || 0) * 0.5 : 0.8),
      ])
        .filter((q) => q[2] > 0 && q[3] > 0)
        .sort((p, q) => q[2] * q[3] * (q[5] - q[4]) - p[2] * p[3] * (p[5] - p[4])),
      v = this.V[0];
    return { color: v.hex, roof: v.top?.hex ?? v.roof ?? 0xc3ccd2, fac, boxes: L.slice(0, 3) };
  }
}
/** Draws the volumes. v: { hex, m: material | {f,r,b,l}, bay, fh, g: { h, m, hex, bay, fh } ground storey, led: { sides, h, d, hex, rail, ys } ledges at every floor (rail = balcony), pier: { sides, w, d, hex, bay },
 *  top: { k: gable | hip | barrel | lean | saw, rise, axis, hex, mat, over, high }, roof: colour, edge: options of parapet() | false, clut: options of roofClutter() } */
const A2 = (v) => (v.x1 - v.x0) * (v.z1 - v.z0) > 120;
function mass(mb, b, V, lod) {
  V = V.map((v, i) => ({ ...v, no: i }));
  if (lod > 1) {
    const A = (v) => (v.x1 - v.x0) * (v.z1 - v.z0),
      few = new Set([...V].sort((a, c) => A(c) - A(a)).slice(0, 5));
    V = V.filter((v) => (few.has(v) && A(v) > 9) || (!v.low && (v.y0 > 0 || v.y1 > 5 || A(v) > 90)));
  }
  /* the five largest volumes stay, so that lod 2 keeps the plan of lod 1 */ const L = massing(
    V.map((v) => ({ ...v, y0: lod > 1 && v.y0 === 0 ? -b.drop : v.y0 })),
  );
  for (const v of V) v.ly = null;
  L.forEach((v, i) => {
    const Y0 = V[i].y0,
      gy = v.g && (lod < 2 || v.g.far) ? Y0 + v.g.h : -1e3,
      g = v.g || {},
      fh = v.fh;
    for (const w of v.walls) {
      const put = (y0, y1, m, bay, f, hex) => {
        const id = typeof m === 'number' ? m : (m[w.side] ?? M.PLASTER);
        if (id < 0 || y1 - y0 < 0.05) return;
        if (id >= 40) mb.facade(w.x0, w.z0, w.x1, w.z1, y0, y1, id, bay, f, hex);
        else {
          mb.use(hex, id);
          onWall(mb, w.x0, w.z0, w.x1, w.z1, (l) => mb.box(0, y0, 0, l, y1, 0, 'Z'));
        }
      };
      const t = clamp(gy, w.y0, w.y1);
      put(w.y0, t, g.m ?? v.m, g.bay ?? v.bay, g.fh ?? g.h, g.hex ?? v.hex);
      put(t, w.y1, v.m, v.bay, fh, v.hex);
      if (lod > 0) continue;
      const l = Math.hypot(w.x1 - w.x0, w.z1 - w.z0),
        e = v.led,
        p = v.pier;
      if (l < 1.5) continue;
      onWall(mb, w.x0, w.z0, w.x1, w.z1, () => {
        const pq =
            p && (p.sides || 'f').includes(w.side)
              ? (() => {
                  const s = w.side,
                    F = s === 'f' || s === 'b' ? v.x1 - v.x0 : v.z1 - v.z0,
                    o = s === 'f' ? w.x0 - v.x0 : s === 'b' ? v.x1 - w.x0 : s === 'r' ? v.z1 - w.z0 : w.z0 - v.z0,
                    n = Math.max(1, Math.round(F / (p.bay ?? v.bay))),
                    k = p.w ?? 0.36;
                  return Array.from({ length: n + 1 }, (_, j) => (F * j) / n - o)
                    .filter((x) => x >= -0.01 && x <= l + 0.01)
                    .map((x) => clamp(x, k / 2 + 0.04, l - k / 2 - 0.04))
                    .flatMap((x) => [x - k / 2, x + k / 2]);
                })()
              : [],
          off = (a, d) => (pq.some((x) => Math.abs(x - a) < 0.018) ? a + d : a),
          ea = off(0.06, 0.05),
          eb = off(l - 0.06, -0.05); /* a ledge never ends in the plane of a pier's side */
        if (e && (e.sides || 'f').includes(w.side)) {
          const h = e.h ?? 0.16,
            d = e.d ?? 0.4,
            base = v.g ? gy : Y0;
          for (let y = base + (e.from ?? (v.g ? 0 : fh)) + 0.034 + (i % 5) * 0.021; y < v.y1 - 0.5; y += fh) {
            if (y - h < w.y0 + 0.05 || y > w.y1 - 0.2) continue;
            (V[i].ly ||= []).push(y, y - h);
            mb.use(e.hex ?? WHITE, M.PLASTER).box(ea, y - h, 0, eb, y, d, 'xXyYZ');
            if (e.rail) {
              railing(
                mb,
                [
                  [0.12, 0],
                  [0.12, d - 0.06],
                  [l - 0.12, d - 0.06],
                  [l - 0.12, 0],
                ].map(([a, c]) => [a, c]),
                y,
                { kind: e.rail, h: 1.1, hex: e.railHex ?? 0xd3dade, step: 0.4 },
                lod,
              );
            }
          }
        }
        if (p && (p.sides || 'f').includes(w.side)) {
          const s = w.side,
            F = s === 'f' || s === 'b' ? v.x1 - v.x0 : v.z1 - v.z0,
            o = s === 'f' ? w.x0 - v.x0 : s === 'b' ? v.x1 - w.x0 : s === 'r' ? v.z1 - w.z0 : w.z0 - v.z0,
            n = Math.max(1, Math.round(F / (p.bay ?? v.bay))),
            k = p.w ?? 0.36,
            y0 = Math.max(w.y0, p.y0 ?? -1e3);
          /* bays of the whole side, also where only a part of it shows */ for (let j = 0; j <= n; j++) {
            const x0 = (F * j) / n - o;
            if (x0 < -0.01 || x0 > l + 0.01) continue;
            const x = clamp(x0, k / 2 + 0.04, l - k / 2 - 0.04);
            mb.use(p.hex ?? v.hex, p.mat ?? M.PLASTER).box(
              x - k / 2,
              y0,
              0,
              x + k / 2,
              w.y1 - 0.04,
              p.d ?? 0.22,
              'xXYZ',
            );
          }
        }
      });
    }
    if (v.top) {
      const t = v.top,
        o = { over: 0.5, hex: 0x5f6f88, ...t },
        q = [mb, v.x0, v.z0, v.x1, v.z1, v.y1];
      if (t.k === 'gable' && lod > 1) lowGable(mb, v, t, o.hex, o.mat ?? M.ROOF_TILE);
      else if (t.k === 'gable') gableRoof(...q, t.rise, { gable: v.hex, ...o }, lod);
      else if (t.k === 'hip') hipRoof(...q, t.rise, o, lod);
      else if (t.k === 'barrel') barrelRoof(...q, { wall: v.hex, ...o, over: Math.min(0.4, o.over) }, lod);
      else if (t.k === 'lean') leanTo(...q, { wall: v.hex, ...o }, lod);
      else if (t.k === 'saw') sawtooth(...q, { wall: v.hex, ...o }, lod);
      return;
    }
    mb.use(v.roof ?? 0xc3ccd2, v.roofMat ?? M.ROOF_FLAT);
    for (const q of v.roofs) mb.box(q.x0, v.y1, q.z0, q.x1, v.y1, q.z1, 'Y');
    if (v.edge !== false && lod < 2)
      parapet(mb, v, v.y1, { hex: v.hex, kind: 'plain', h: 0.8, ...v.edge, gates: v.gates, surface: false }, lod);
    if (v.clut && (lod < 2 || (v.y1 > 6 && A2(v)))) {
      const av = V.filter(
        (o) =>
          o !== V[i] &&
          o.y1 > v.y1 + 0.1 &&
          o.y0 <= v.y1 + 3 &&
          o.x0 < v.x1 &&
          o.x1 > v.x0 &&
          o.z0 < v.z1 &&
          o.z1 > v.z0,
      ).map((o) => ({ x0: o.x0 - 0.5, z0: o.z0 - 0.5, x1: o.x1 + 0.5, z1: o.z1 + 0.5 }));
      roofClutter(
        mb,
        v.x0,
        v.z0,
        v.x1,
        v.z1,
        v.y1,
        new Rng(hashN(b.seed, v.no, 9)),
        {
          density: 0.5,
          big: v.y1 > 42,
          home: false,
          hex: v.hex,
          max: 10,
          margin: 1.1,
          ...v.clut,
          ...(lod > 1 && { max: 3 }),
          avoid: [...av, ...(v.clut.avoid || [])],
        },
        lod,
      );
    }
  });
}

/** Pitched roof for lod 2: two slopes and two gables. */
function lowGable(mb, { x0, z0, x1, z1, y1: y, hex }, t, rh, mat) {
  const Y = y + t.rise,
    x = (x0 + x1) / 2,
    z = (z0 + z1) / 2;
  mb.use(rh, mat);
  if (t.axis === 'z') {
    mb.quad([x1, y, z1], [x1, y, z0], [x, Y, z0], [x, Y, z1]);
    mb.quad([x0, y, z0], [x0, y, z1], [x, Y, z1], [x, Y, z0]);
    mb.use(hex, M.PLASTER);
    mb.tri([x0, y, z1], [x1, y, z1], [x, Y, z1]);
    mb.tri([x1, y, z0], [x0, y, z0], [x, Y, z0]);
  } else {
    mb.quad([x0, y, z1], [x1, y, z1], [x1, Y, z], [x0, Y, z]);
    mb.quad([x1, y, z0], [x0, y, z0], [x0, Y, z], [x1, Y, z]);
    mb.use(hex, M.PLASTER);
    mb.tri([x1, y, z1], [x1, y, z0], [x1, Y, z]);
    mb.tri([x0, y, z0], [x0, y, z1], [x0, Y, z]);
  }
}

// ------------------------------------------------------------------------------------------------ letters, clocks, emblems
const lum = (h) => ((h >> 16) & 255) * 0.3 + ((h >> 8) & 255) * 0.59 + (h & 255) * 0.11;
const GLYPH = {
  // strokes [x0,y0,x1,y1] on a 4 x 6 (Latin) or 8 x 8 grid
  A: [
    [0, 0, 2, 6],
    [2, 6, 4, 0],
    [0.8, 2.2, 3.2, 2.2],
  ],
  B: [
    [0, 0, 0, 6],
    [0, 6, 3, 6],
    [0, 3.1, 3.4, 3.1],
    [0, 0, 3.4, 0],
    [3.4, 0, 3.6, 3],
    [3, 3.2, 3, 6],
  ],
  C: [
    [0, 0, 0, 6],
    [0, 6, 4, 6],
    [0, 0, 4, 0],
  ],
  D: [
    [0, 0, 0, 6],
    [0, 6, 2.6, 6],
    [2.6, 6, 4, 4.4],
    [4, 4.4, 4, 1.6],
    [4, 1.6, 2.6, 0],
    [2.6, 0, 0, 0],
  ],
  E: [
    [0, 0, 0, 6],
    [0, 6, 4, 6],
    [0, 3, 3.2, 3],
    [0, 0, 4, 0],
  ],
  F: [
    [0, 0, 0, 6],
    [0, 6, 4, 6],
    [0, 3, 3.2, 3],
  ],
  G: [
    [4, 6, 0, 6],
    [0, 6, 0, 0],
    [0, 0, 4, 0],
    [4, 0, 4, 2.8],
    [4, 2.8, 2.2, 2.8],
  ],
  H: [
    [0, 0, 0, 6],
    [4, 0, 4, 6],
    [0, 3, 4, 3],
  ],
  I: [[2, 0, 2, 6]],
  K: [
    [0, 0, 0, 6],
    [0, 2.4, 4, 6],
    [1.4, 3.6, 4, 0],
  ],
  L: [
    [0, 0, 0, 6],
    [0, 0, 4, 0],
  ],
  M: [
    [0, 0, 0, 6],
    [0, 6, 2, 2.6],
    [2, 2.6, 4, 6],
    [4, 6, 4, 0],
  ],
  N: [
    [0, 0, 0, 6],
    [0, 6, 4, 0],
    [4, 0, 4, 6],
  ],
  O: [
    [0, 0, 0, 6],
    [4, 0, 4, 6],
    [0, 6, 4, 6],
    [0, 0, 4, 0],
  ],
  P: [
    [0, 0, 0, 6],
    [0, 6, 4, 6],
    [4, 6, 4, 3],
    [4, 3, 0, 3],
  ],
  R: [
    [0, 0, 0, 6],
    [0, 6, 4, 6],
    [4, 6, 4, 3],
    [4, 3, 0, 3],
    [2, 3, 4, 0],
  ],
  S: [
    [4, 6, 0, 6],
    [0, 6, 0, 3],
    [0, 3, 4, 3],
    [4, 3, 4, 0],
    [4, 0, 0, 0],
  ],
  T: [
    [0, 6, 4, 6],
    [2, 6, 2, 0],
  ],
  U: [
    [0, 6, 0, 0],
    [0, 0, 4, 0],
    [4, 0, 4, 6],
  ],
  V: [
    [0, 6, 2, 0],
    [2, 0, 4, 6],
  ],
  W: [
    [0, 6, 1, 0],
    [1, 0, 2, 4],
    [2, 4, 3, 0],
    [3, 0, 4, 6],
  ],
  Y: [
    [0, 6, 2, 3],
    [4, 6, 2, 3],
    [2, 3, 2, 0],
  ],
  1: [
    [2, 0, 2, 6],
    [0.8, 4.8, 2, 6],
  ],
  9: [
    [4, 3, 0, 3],
    [0, 3, 0, 6],
    [0, 6, 4, 6],
    [4, 6, 4, 0],
    [4, 0, 0, 0],
  ],
  小: [
    [4, 0.2, 4, 8],
    [2.2, 5.2, 0.9, 1.8],
    [5.8, 5.2, 7.1, 1.8],
  ],
  中: [
    [4, 0, 4, 8],
    [1, 2.8, 7, 2.8],
    [1, 6.2, 7, 6.2],
    [1, 2.8, 1, 6.2],
    [7, 2.8, 7, 6.2],
  ],
  学: [
    [1.5, 8, 2.2, 6.9],
    [4, 8, 4.2, 6.9],
    [6.6, 8, 5.7, 6.9],
    [0.6, 6.1, 7.4, 6.1],
    [0.6, 6.1, 0.6, 5],
    [7.4, 6.1, 7.4, 5],
    [2, 4.8, 6, 4.8],
    [6, 4.8, 4.2, 3.6],
    [4.2, 3.6, 4.2, 0],
    [4.2, 0, 3.2, 0.5],
    [0.6, 2.6, 7.4, 2.6],
  ],
  文: [
    [3.8, 8, 4.3, 7],
    [0.5, 6.3, 7.5, 6.3],
    [2.2, 6.2, 7.2, 0],
    [5.8, 6.2, 0.8, 0],
  ],
  医: [
    [0.8, 7.6, 7.4, 7.6],
    [0.8, 7.6, 0.8, 0.3],
    [0.8, 0.3, 7.5, 0.3],
    [3, 6.9, 2.1, 5.4],
    [2.6, 5.6, 6.6, 5.6],
    [1.8, 3.8, 7, 3.8],
    [4.4, 5.6, 4.4, 3.6],
    [4.4, 3.6, 2, 1.3],
    [4.5, 3.4, 6.8, 1.3],
  ],
  院: [
    [0.6, 0, 0.6, 7.7],
    [0.6, 7.7, 2.3, 7.7],
    [2.3, 7.7, 1.5, 5.4],
    [1.5, 5.4, 2.4, 3.4],
    [2.4, 3.4, 1.4, 2.6],
    [5.3, 8, 5.4, 7.2],
    [3.1, 6.8, 7.6, 6.8],
    [3.1, 6.8, 3.1, 5.9],
    [7.6, 6.8, 7.6, 5.9],
    [3.9, 5.2, 6.8, 5.2],
    [3.1, 3.8, 7.6, 3.8],
    [4.6, 3.8, 3, 0.2],
    [5.9, 3.8, 5.9, 0.3],
    [5.9, 0.3, 7.6, 0.3],
    [7.6, 0.3, 7.6, 1.5],
  ],
  区: [
    [0.8, 7.6, 7.4, 7.6],
    [0.8, 7.6, 0.8, 0.4],
    [0.8, 0.4, 7.5, 0.4],
    [6, 6.6, 2.1, 1.5],
    [2.4, 6, 6.6, 1.6],
  ],
  火: [
    [4, 8, 4, 4],
    [4, 4, 1, 0],
    [4, 4, 7, 0],
    [1.4, 6, 2.1, 4.3],
    [6.8, 6.3, 5.9, 4.6],
  ],
  水: [
    [4, 8, 4, 0],
    [4, 0, 3, 0.6],
    [0.8, 5.7, 3, 5.7],
    [3, 5.7, 0.7, 1.2],
    [7, 6.5, 4.5, 4.6],
    [4.5, 4.6, 7.4, 1.2],
  ],
  会: [
    [4, 8, 0.5, 4.6],
    [4, 8, 7.5, 4.6],
    [2.4, 4.8, 5.6, 4.8],
    [1, 3.2, 7, 3.2],
    [3.2, 3.2, 1.8, 0.7],
    [1.6, 0.7, 6, 0.7],
    [5.2, 2.1, 6.6, 0.1],
  ],
  公: [
    [3.2, 7.6, 0.9, 4.6],
    [4.8, 7.6, 7.1, 4.6],
    [3.8, 4.6, 1.8, 0.8],
    [1.6, 0.8, 6, 0.8],
    [5.4, 2.5, 6.8, 0.2],
  ],
  市: [
    [4, 8, 4, 0],
    [0.5, 6.7, 7.5, 6.7],
    [1.4, 4.9, 6.6, 4.9],
    [1.4, 4.9, 1.4, 1],
    [6.6, 4.9, 6.6, 1],
  ],
  法: [
    [0.6, 7.5, 1.6, 6.6],
    [0.3, 5.1, 1.3, 4.3],
    [0.5, 0.5, 1.8, 2.9],
    [3, 6.2, 7.2, 6.2],
    [5, 8, 5, 4],
    [2.6, 4, 7.6, 4],
    [5, 4, 3.2, 0.8],
    [3, 0.8, 7, 0.8],
    [6.2, 2.5, 7.4, 0.2],
  ],
  '〒': [
    [0.8, 7.4, 7.2, 7.4],
    [0.8, 5, 7.2, 5],
    [4, 5, 4, 0],
  ],
  '+': [
    [4, 0.4, 4, 7.6],
    [0.4, 4, 7.6, 4],
  ],
  ' ': [],
};
/** Raised letters on a wall: centre x, lower edge y, height h. o: hex, vert (stacked), mat. */
function text(mb, s, x, y, z, h, { hex = INK, vert = false, w = 0.13, glow = false } = {}, lod = 0) {
  if (lod) return;
  const C = [...s].map((c) => {
      const cj = !/[A-Z0-9 ]/.test(c);
      return { g: GLYPH[c] || [], k: h / (cj ? 8 : 6), w: cj ? h : h * 0.667 };
    }),
    gap = h * 0.26,
    W = C.reduce((a, c) => a + c.w + gap, -gap),
    t = (h * w) / 2;
  let X = vert ? x : x - W / 2,
    Y = y;
  mb.use(hex, glow ? M.EMISSIVE : M.PLAIN, glow ? 90 : 0);
  const Z = z + 0.05;
  for (const c of C) {
    const ox = vert ? x - c.w / 2 : X;
    for (const [a, b0, c1, d] of c.g) {
      const x0 = ox + a * c.k,
        y0 = Y + b0 * c.k,
        x1 = ox + c1 * c.k,
        y1 = Y + d * c.k,
        l = Math.hypot(x1 - x0, y1 - y0),
        nx = (-(y1 - y0) / l) * t,
        ny = ((x1 - x0) / l) * t,
        ux = ((x1 - x0) / l) * t * 0.9,
        uy = ((y1 - y0) / l) * t * 0.9;
      mb.quad(
        [x0 - nx - ux, y0 - ny - uy, Z],
        [x1 - nx + ux, y1 - ny + uy, Z],
        [x1 + nx + ux, y1 + ny + uy, Z],
        [x0 + nx - ux, y0 + ny - uy, Z],
      );
    }
    if (vert) Y -= h * 1.24;
    else X += c.w + gap;
  }
}
/** Wall clock, centre (x, y). */
function clock(mb, x, y, z, r, lod = 0, hex = INK) {
  if (lod > 1) return;
  mb.use(hex, M.PLAIN);
  if (!lod) mb.push().translate(x, y, z).rotateX(HALF).cyl(0, 0, 0, r, 0.12, 20, { cap: false }).pop();
  disc(mb, x, y, z + (lod ? 0.1 : 0.12), r, lod ? 8 : 20);
  mb.use(0xfbf6e6, M.EMISSIVE, 70);
  disc(mb, x, y, z + (lod ? 0.2 : 0.15), r * 0.88, lod ? 8 : 20);
  if (lod) return;
  const Z = z + 0.18;
  mb.use(INK, M.PLAIN);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU,
      c = Math.cos(a),
      s = Math.sin(a),
      k = i % 3 ? 0.022 : 0.04,
      u = r * 0.7,
      v = r * 0.82,
      n = r * k;
    mb.quad(
      [x + c * u + s * n, y + s * u - c * n, Z],
      [x + c * v + s * n, y + s * v - c * n, Z],
      [x + c * v - s * n, y + s * v + c * n, Z],
      [x + c * u - s * n, y + s * u + c * n, Z],
    );
  }
  for (const [a, l, n] of [
    [2.2, 0.42, 0.05],
    [0.95, 0.62, 0.032],
  ]) {
    const c = Math.cos(a),
      s = Math.sin(a),
      w = r * n,
      L = r * l,
      o = -r * 0.1;
    mb.quad(
      [x + c * o + s * w, y + s * o - c * w, Z + (n < 0.04 ? 0.02 : 0)],
      [x + c * L + s * w, y + s * L - c * w, Z + (n < 0.04 ? 0.02 : 0)],
      [x + c * L - s * w, y + s * L + c * w, Z + (n < 0.04 ? 0.02 : 0)],
      [x + c * o - s * w, y + s * o + c * w, Z + (n < 0.04 ? 0.02 : 0)],
    );
  }
}
/** Medical cross box on a wall, standing 0.2 m off it; both faces when double. */
function cross(mb, x, y, z, s, hex = 0x3f9a78, lod = 0) {
  if (lod > 1) return;
  mb.use(hex, M.EMISSIVE, 90);
  const t = s * 0.17,
    a = z,
    b = z + 0.18;
  mb.box(x - t, y - s / 2, a, x + t, y + s / 2, b, 'xXyYZ');
  for (const k of [-1, 1])
    mb.box(k < 0 ? x - s / 2 : x + t, y - t, a, k < 0 ? x - t : x + s / 2, y + t, b, k < 0 ? 'xyYZ' : 'XyYZ');
}
function star(mb, x, y, z, r, hex = 0xf2c33c, lod = 0) {
  if (lod) return;
  mb.use(hex, M.EMISSIVE, 60);
  const P = Array.from({ length: 10 }, (_, i) => {
    const a = HALF + (i / 10) * TAU,
      k = i % 2 ? r * 0.42 : r;
    return [x + Math.cos(a) * k, y + Math.sin(a) * k, z + 0.05];
  });
  for (let i = 0; i < 10; i++) mb.tri([x, y, z + 0.09], P[i], P[(i + 1) % 10]);
}

// ------------------------------------------------------------------------------------------------ yard furniture (origin on the ground, front +z)
const rod = (mb, x, y0, y1, z, r = 0.04, n = 6) => mb.cyl(x, y0, z, r, y1 - y0, n, { cap: false });
function flagpoles(mb, x, z, n, h, r, lod) {
  if (lod) return;
  for (let i = 0; i < n; i++) {
    const X = x + (i - (n - 1) / 2) * 1.7,
      H = h * (i === n >> 1 ? 1.08 : 1);
    mb.use(0xd3dade, M.PLAIN).cyl(X, 0, z, 0.07, H, 7, { r1: 0.035 });
    mb.cbox(X, 0, z, 0.5, 0.12, 0.5);
    mb.use(0xf2c33c, M.PLAIN).sphere(X, H + 0.06, z, 0.09, 6, 4);
    const c = r.pick([0xf8f4ea, 0x4f86c6, 0xe5522f, 0x3f9a78, 0xf2b33c]),
      c2 = r.pick([0x2f7fc9, 0xf8f4ea, 0xf2c33c]),
      y0 = H - 1.25,
      y1 = H - 0.15,
      P = (k, y) => [X + 0.05 + k * 1.5, y - k * 0.12, z + Math.sin(k * 5 + i) * 0.13 * k];
    for (let s = 0; s < 3; s++) {
      const a = s / 3,
        b = (s + 1) / 3,
        m = (y0 + y1) / 2;
      for (const [u, v, hx] of [
        [y0, m, c],
        [m, y1, c2],
      ]) {
        mb.use(hx, M.PLAIN);
        mb.quad(P(a, u), P(b, u), P(b, v), P(a, v));
        mb.quad(P(b, u), P(a, u), P(a, v), P(b, v));
      }
    }
  }
}
const FURN = {
  goal(mb, w = 5, h = 2.1, d = 1.3) {
    mb.use(0xf8f6f0, M.PLAIN);
    for (const s of [-1, 1]) {
      mb.cbox((s * w) / 2, 0, 0, 0.1, h, 0.1);
      beam(mb, [(s * w) / 2, h - 0.05, -0.05], [(s * w) / 2, 0.05, -d], 0.05, 0.05);
    }
    mb.box(-w / 2 + 0.05, h - 0.1, -0.05, w / 2 - 0.05, h, 0.05, 'yYzZ');
    mb.box(-w / 2, 0, -d - 0.03, w / 2, 0.06, -d + 0.03, 'xXYzZ');
    mb.use(0xdfe6ea, M.MESH);
    for (const k of [0, 1]) {
      const P = [
        [-w / 2 + 0.1, 0.08, -d + 0.05],
        [w / 2 - 0.1, 0.08, -d + 0.05],
        [w / 2 - 0.1, h - 0.12, -0.1],
        [-w / 2 + 0.1, h - 0.12, -0.1],
      ];
      mb.quad(...(k ? P.reverse() : P));
    }
  },
  hoop(mb, hex = 0x4f86c6) {
    mb.use(hex, M.PLAIN).cbox(0, 0, -0.9, 0.18, 2.9, 0.18);
    mb.cbox(0, 0, -0.75, 0.9, 0.16, 1.1);
    beam(mb, [0, 2.8, -0.9], [0, 3.1, -0.06], 0.1, 0.12);
    mb.use(0xf8f6f0, M.PLAIN).box(-0.9, 2.75, -0.04, 0.9, 3.8, 0.02, 'xXyYzZ');
    mb.use(RED, M.PLAIN);
    for (const [a, b, c, d] of [
      [-0.3, 2.92, 0.3, 2.97],
      [-0.3, 3.32, 0.3, 3.37],
      [-0.3, 2.97, -0.25, 3.32],
      [0.25, 2.97, 0.3, 3.32],
    ])
      mb.box(a, b, 0.045, c, d, 0.045, 'Z');
    mb.push().translate(0, 2.95, 0.28);
    mb.cyl(0, 0, 0, 0.24, 0.05, 10, { cap: false });
    mb.pop();
  },
  bars(mb, hex = 0x4f86c6) {
    mb.use(hex, M.PLAIN);
    for (let i = 0; i <= 3; i++) rod(mb, -2.7 + i * 1.8, 0, 1.05 + i * 0.3, 0, 0.05);
    for (let i = 0; i < 3; i++)
      beam(mb, [-2.7 + i * 1.8, 1.0 + i * 0.3, 0], [-0.9 + i * 1.8, 1.0 + i * 0.3, 0], 0.04, 0.04);
  },
  swings(mb, hex = 0xe5522f) {
    mb.use(hex, M.PLAIN);
    for (const x of [-2.4, 0, 2.4])
      for (const s of [-1, 1]) beam(mb, [x, 2.35, s * 0.06], [x, 0, s * 0.95], 0.08, 0.08);
    mb.box(-2.5, 2.33, -0.05, 2.5, 2.43, 0.05);
    [-1.75, -0.65, 0.65, 1.75].forEach((x, i) => {
      const z = [0.12, -0.2, 0.3, 0][i];
      mb.use(0x9fa8b2, M.PLAIN);
      for (const s of [-0.2, 0.2]) beam(mb, [x + s, 2.33, 0], [x + s, 0.45, z], 0.02, 0.02);
      mb.use(0x4f86c6, M.PLAIN).cbox(x, 0.42, z, 0.48, 0.04, 0.2);
    });
  },
  slide(mb, hex = 0xf2b33c) {
    mb.use(hex, M.PLAIN);
    for (const [x, z] of [
      [-0.5, -1.6],
      [0.5, -1.6],
      [-0.5, -0.6],
      [0.5, -0.6],
    ])
      mb.cbox(x, 0, z, 0.08, 2.5, 0.08);
    mb.use(0x4f86c6, M.PLAIN).box(-0.6, 1.55, -1.7, 0.6, 1.63, -0.5);
    mb.use(0xe5522f, M.PLAIN);
    mb.quad([-0.75, 2.5, -0.4], [0.75, 2.5, -0.4], [0.75, 3.05, -1.1], [-0.75, 3.05, -1.1]);
    mb.quad([0.75, 2.5, -1.8], [-0.75, 2.5, -1.8], [-0.75, 3.05, -1.1], [0.75, 3.05, -1.1]);
    mb.quad([0.75, 2.5, -0.4], [-0.75, 2.5, -0.4], [-0.75, 3.05, -1.1], [0.75, 3.05, -1.1]);
    mb.quad([-0.75, 2.5, -1.8], [0.75, 2.5, -1.8], [0.75, 3.05, -1.1], [-0.75, 3.05, -1.1]);
    mb.use(0xb5d8f2, M.PLAIN);
    beam(mb, [0, 1.55, -0.5], [0, 0.2, 1.8], 0.6, 0.06);
    for (const s of [-1, 1]) beam(mb, [s * 0.33, 1.68, -0.5], [s * 0.33, 0.33, 1.8], 0.05, 0.22);
    mb.use(STEEL, M.PLAIN);
    for (let i = 0; i < 5; i++) mb.box(-0.4, 0.3 + i * 0.28, -1.78, 0.4, 0.34 + i * 0.28, -1.72);
  },
  jungle(mb, hex = 0x3f9a78) {
    mb.use(hex, M.PLAIN);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++)
        mb.cbox(-1.2 + i * 0.8, 0, -1.2 + j * 0.8, 0.045, i % 3 && j % 3 ? 2.4 : 1.65, 0.045, 'xXzZY');
    for (const y of [0.75, 1.55])
      for (let i = 0; i < 4; i++) {
        mb.box(-1.2, y, -1.215 + i * 0.8, 1.2, y + 0.03, -1.185 + i * 0.8, 'yYzZ');
        mb.box(-1.215 + i * 0.8, y + 0.045, -1.2, -1.185 + i * 0.8, y + 0.075, 1.2, 'yYxX');
      }
    mb.box(-0.4, 2.35, -0.415, 0.4, 2.38, -0.385);
    mb.box(-0.4, 2.35, 0.385, 0.4, 2.38, 0.415);
  },
  sandbox(mb) {
    mb.use(0xefe2bc, M.SAND).box(-1.7, 0.1, -1.7, 1.7, 0.1, 1.7, 'Y');
    mb.use(0xb98a5e, M.WOOD);
    strip(
      mb,
      [
        [-1.8, 1.8],
        [1.8, 1.8],
        [1.8, -1.8],
        [-1.8, -1.8],
      ],
      0.2,
      0,
      0.24,
      { closed: true },
    );
    mb.use(0xe5522f, M.PLAIN).cyl(0.7, 0.1, 0.4, 0.09, 0.2, 7, { r1: 0.12 });
    mb.use(0xefe2bc, M.SAND).cyl(-0.5, 0.1, -0.4, 0.6, 0.35, 8, { r1: 0.1 });
  },
  dome(mb, hex = 0xf2a9c0) {
    mb.use(hex, M.PLASTER).sphere(0, 0, 0, 2, 12, 8, { half: true, sy: 0.85 });
    mb.use(0x5b6884, M.PLAIN);
    for (const a of [0.4, 2.6, 4.4])
      at(mb, 0, 0, 0, a, () => {
        mb.push().translate(0, 0.62, 1.86).rotateX(-0.42);
        disc(mb, 0, 0, 0.06, 0.42, 10);
        mb.pop();
      });
  },
  post_clock(mb, hex) {
    mb.use(hex ?? 0x55657e, M.PLAIN).cyl(0, 0, 0, 0.12, 3.6, 8, { r1: 0.08 });
    mb.cbox(0, 0, 0, 0.5, 0.25, 0.5);
    mb.box(-0.45, 3.6, -0.14, 0.45, 4.5, 0.14);
    clock(mb, 0, 4.05, 0.14, 0.38);
    at(mb, 0, 0, 0, Math.PI, () => clock(mb, 0, 4.05, 0.14, 0.38));
  },
  board(mb) {
    mb.use(0x8f6a4a, M.WOOD);
    for (const s of [-1, 1]) mb.cbox(s * 1.05, 0, 0, 0.1, 2.05, 0.1, 'xXzZ');
    mb.box(-1.25, 2.05, -0.25, 1.25, 2.13, 0.3);
    mb.use(0x7fa58c, M.PLAIN).box(-1, 0.75, -0.04, 1, 1.95, 0.04);
    [
      [-0.8, 1.1, 0xf8f4ea],
      [-0.25, 1.2, 0xf2d95c],
      [0.3, 1.05, 0xf8f4ea],
      [0.62, 1.35, 0xf2a9c0],
    ].forEach(([x, y, c]) => mb.use(c, M.PLAIN).box(x, y, 0.065, x + 0.3, y + 0.42, 0.065, 'Z'));
  },
  statue(mb) {
    mb.use(0xd3d8d8, M.STONE).cbox(0, 0, 0, 1.1, 0.3, 1.1);
    mb.cbox(0, 0.3, 0, 0.75, 1.1, 0.75, 'xXYzZ');
    mb.use(0x5f8a78, M.PLAIN);
    mb.cyl(0, 1.4, 0, 0.24, 0.75, 7, { r1: 0.16 });
    mb.cyl(0, 2.15, 0, 0.2, 0.5, 7, { r1: 0.22 });
    mb.sphere(0, 2.86, 0, 0.17, 8, 6);
    beam(mb, [-0.2, 2.55, 0], [-0.55, 2.2, 0.25], 0.1, 0.1);
    beam(mb, [0.2, 2.55, 0], [0.5, 2.95, 0.1], 0.1, 0.1);
  },
  nameWall(mb, s = '小学', hex = 0xe6e0d2, ink = INK) {
    mb.use(hex, M.STONE).cbox(0, 0, 0, 2.6, 1.45, 0.35, 'xXYzZ');
    text(mb, s, 0, 0.45, 0.175, 0.62, { hex: ink });
    at(mb, 0, 0, 0, Math.PI, () => text(mb, s, 0, 0.45, 0.175, 0.62, { hex: ink }));
    mb.use(0x8cc66e, M.LEAVES).cbox(0, 0, 0.45, 2.4, 0.32, 0.5);
  },
  fountain(mb, R = 2.6) {
    mb.use(0xdcdfe0, M.STONE);
    mb.cyl(0, 0, 0, R, 0.55, 20, { cap: false });
    ringFlat(mb, oval(0, 0, R, R, 5), oval(0, 0, R - 0.3, R - 0.3, 5), 0.55);
    mb.use(0x7cc4e8, M.WATER_STILL).cyl(0, 0.38, 0, R - 0.28, 0.01, 20);
    mb.use(0xe3e6e6, M.STONE).cyl(0, 0.38, 0, 0.3, 1.1, 10, { r1: 0.2 });
    mb.cyl(0, 1.48, 0, 0.35, 0.25, 12, { r1: R * 0.38, capBottom: true });
    mb.use(0xc9e8f6, M.PLAIN).cyl(0, 1.73, 0, 0.16, 0.7, 7, { r1: 0.03 });
  },
  sculpture(mb, hex = 0xe5522f) {
    mb.use(0xd3d8d8, M.CONCRETE).cbox(0, 0, 0, 1.8, 0.35, 1.8, 'xXYzZ');
    mb.use(hex, M.PLAIN);
    beam(mb, [-0.6, 0.35, 0], [0.5, 2.8, 0.2], 0.35, 0.35);
    beam(mb, [0.6, 0.35, 0.3], [-0.3, 2.2, -0.3], 0.3, 0.3);
    mb.sphere(0.5, 3.1, 0.2, 0.5, 10, 7);
  },
  kiosk(mb, hex = 0xf4f1ea) {
    mb.use(hex, M.PLASTER).cbox(0, 0, 0, 1.9, 2.3, 1.7, 'xXzZ');
    mb.use(0x7f93a8, M.METAL_PANEL).cbox(0, 2.3, 0, 2.4, 0.16, 2.2, 'xXyYzZ');
    for (const y of [0, HALF, -HALF])
      at(mb, 0, 0, 0, y, () => windowGeo(mb, 0, 1.05, y ? 0.95 : 0.85, 1.2, 0.95, { kind: 'sliding', sill: false }));
  },
};
Site.prototype.furn = function (id, x, z, yaw = 0, w = 3, d = 3, ...o) {
  const t = Math.abs(Math.sin(yaw)) > 0.7,
    a = (t ? d : w) / 2,
    c = (t ? w : d) / 2;
  if (!this.free(x - a, z - c, x + a, z + c)) return false;
  this.claim(x - a, z - c, x + a, z + c);
  this.add((mb, lod) => {
    if (!lod) at(mb, x, 0, z, yaw, () => FURN[id](mb, ...o));
  });
  return true;
};
/** Puts a piece where there is room (best score). */
Site.prototype.toy = function (id, w, d, score, ...o) {
  const q = this.fit(w, d, score, 0.3);
  if (!q) return false;
  const x = (q.x0 + q.x1) / 2,
    z = (q.z0 + q.z1) / 2;
  this.add((mb, lod) => {
    if (!lod) at(mb, x, 0, z, 0, () => FURN[id](mb, ...o));
  });
  return true;
};
Site.prototype.flags = function (x, z, n = 3, h = 8) {
  const w = n * 0.85 + 0.5;
  if (!this.free(x - w, z - 0.5, x + w + 0.8, z + 0.5)) return;
  this.claim(x - w, z - 0.5, x + w + 0.8, z + 0.5);
  this.add((mb, lod, r) => flagpoles(mb, x, z, n, h, r, lod));
};
/** Net of height h along a path (posts and mesh), two-sided. */
function net(mb, pts, y, h, lod, hex = 0x6f9a94) {
  if (lod > 1) return;
  mb.use(mixHex(hex, 0xffffff, 0.35), M.MESH);
  if (!lod) sheet(mb, pts, y + 0.05, y + h);
  mb.use(hex, M.PLAIN);
  for (let i = 1; i < pts.length; i++)
    onWall(mb, ...pts[i - 1], ...pts[i], (L) => {
      const n = Math.max(1, Math.round(L / (lod ? 16 : 4.5)));
      for (let k = i > 1 ? 1 : 0; k <= n; k++) mb.cbox((L * k) / n, y, 0, 0.12, h, 0.12, 'xXzZY');
      if (!lod) mb.box(0.06, y + h - 0.12, -0.03, L - 0.06, y + h - 0.05, 0.03, 'yYzZ');
    });
}

// ------------------------------------------------------------------------------------------------ sports grounds, pool, walkways, porticoes
/** Stadium shaped loop, half sizes hx, hz, n points per quarter + 1. Angle grows from +x to +z. */
const oval = (cx, cz, hx, hz, n = 7) => {
  const r = Math.min(hx, hz),
    P = [];
  for (let k = 0; k < 4; k++)
    for (let i = 0; i <= n; i++) {
      const a = (k + i / n) * HALF,
        sx = k === 0 || k === 3 ? 1 : -1,
        sz = k < 2 ? 1 : -1;
      P.push([cx + sx * (hx - r) + Math.cos(a) * r, cz + sz * (hz - r) + Math.sin(a) * r]);
    }
  return P;
};
const ringFlat = (mb, A, B, y) => {
  for (let i = 0; i < A.length; i++) {
    const j = (i + 1) % A.length;
    if (Math.hypot(A[i][0] - A[j][0], A[i][1] - A[j][1]) < 0.01) continue;
    mb.quad([A[i][0], y, A[i][1]], [B[i][0], y, B[i][1]], [B[j][0], y, B[j][1]], [A[j][0], y, A[j][1]]);
  }
};
/** School ground in a rectangle: 'sand' with a painted track, 'track' red track round a lawn, 'turf' green pitch. All surfaces lie in one plane side by side. */
/** Lawns with trees, benches and shrubs on what is left of a large lot, so that no wide bare paving remains. */
Site.prototype.lawns = function (ids = ['tree_zelkova', 'tree_sakura', 'tree_round_s'], n = 5, s = 0.7) {
  const r = this.r;
  for (let i = 0; i < n; i++) {
    let q = null;
    for (const [w, d] of [
      [34, 20],
      [20, 34],
      [26, 14],
      [14, 26],
      [18, 10],
      [10, 18],
      [12, 7],
      [7, 12],
    ]) {
      q = this.fit(w, d, (x, z) => -z + r.f(0, 6), 1.3);
      if (q) break;
    }
    if (!q) return;
    this.area('grass', q.x0, q.z0, q.x1, q.z1);
    const w = q.x1 - q.x0,
      d = q.z1 - q.z0,
      k = clamp(Math.round((w * d) / 62), 1, 8),
      T = [],
      id = r.pick(ids);
    for (let j = 0; j < k * 3 && T.length < k; j++) {
      const x = r.f(q.x0 + 1.4, q.x1 - 1.4),
        z = r.f(q.z0 + 1.4, q.z1 - 1.4);
      if (T.every((t) => Math.hypot(t[0] - x, t[1] - z) > 5))
        T.push([x, z, r.chance(0.7) ? id : r.pick(ids), s * r.f(0.8, 1.15), r.f(0, 6.28), r.i(1, 9999)]);
    }
    this.add((mb, lod) => {
      if (lod < 2) for (const [x, z, t, e, a, c] of T) prop(mb, t, x, 0, z, a, e, c);
    });
    const lx = w > d,
      bx = lx ? (q.x0 + q.x1) / 2 : q.x1 + 0.7,
      bz = lx ? q.z1 + 0.7 : (q.z0 + q.z1) / 2;
    this.add((mb, lod) => {
      if (!lod) prop(mb, 'bench', bx, 0, bz, lx ? 0 : HALF, 1);
    });
  }
};
Site.prototype.field = function (x0, z0, x1, z1, kind, { goals = true } = {}) {
  const w = x1 - x0,
    d = z1 - z0,
    cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2,
    lw = clamp(Math.min(w, d) * 0.13, 2.4, 5),
    long = w > d;
  this.claim(x0, z0, x1, z1);
  this.foot.push({ x0, z0, x1, z1 });
  this.add((mb, lod) => {
    const y = lod > 1 ? 0.35 : 0,
      n = lod ? 3 : 7,
      sand = [0xe9dcb6, M.SAND],
      hx = w / 2,
      hz = d / 2;
    if (lod > 1) {
      const F = kind === 'track' ? [0xd9826a, 0x9dcf76] : kind === 'turf' ? [0x86c283] : [0xe9dcb6];
      mb.use(F[F.length - 1], M.PLAIN);
      if (F.length < 2) mb.box(x0, y, z0, x1, y, z1, 'Y');
      else {
        mb.box(x0 + lw, y, z0 + lw, x1 - lw, y, z1 - lw, 'Y');
        mb.use(F[0], M.PLAIN).box(x0, y, z0, x1, y, z0 + lw, 'Y');
        mb.box(x0, y, z1 - lw, x1, y, z1, 'Y');
        mb.box(x0, y, z0 + lw, x0 + lw, y, z1 - lw, 'Y');
        mb.box(x1 - lw, y, z0 + lw, x1, y, z1 - lw, 'Y');
      }
      return;
    }
    if (kind === 'turf') {
      mb.use(0x86c283, M.COURT).box(x0, y, z0, x1, y, z1, 'Y');
    } else {
      const A = oval(cx, cz, hx, hz, n),
        B = oval(cx, cz, hx - lw, hz - lw, n),
        red = kind === 'track' ? [0xd9826a, M.COURT] : [0xefe4c4, M.SAND],
        inn = kind === 'track' ? [0x9dcf76, M.GRASS] : sand;
      mb.use(...(kind === 'track' ? [0x9dcf76, M.GRASS] : sand));
      for (let k = 0; k < 4; k++) {
        const c = [
          [x1, z1],
          [x0, z1],
          [x0, z0],
          [x1, z0],
        ][k];
        for (let i = 0; i < n; i++) {
          const p = A[k * (n + 1) + i],
            q = A[k * (n + 1) + i + 1];
          mb.tri([c[0], y, c[1]], [p[0], y, p[1]], [q[0], y, q[1]]);
        }
      }
      mb.use(...red);
      ringFlat(mb, A, B, y);
      mb.use(...inn).poly(B, y);
    }
    if (lod) return;
    mb.use(0xf8f6f0, M.PLAIN);
    const Y = MARK,
      ln = (a, b, c, e) => mb.box(a, Y, b, c, Y, e, 'Y'),
      t = 0.08;
    if (kind !== 'turf') {
      const m = Math.round(lw / 1.2);
      for (let i = 0; i <= m; i++) {
        const e = 0.12 + ((lw - 0.2) * i) / m;
        ringFlat(mb, oval(cx, cz, hx - e, hz - e), oval(cx, cz, hx - e - t, hz - e - t), Y);
      }
    }
    const ex = kind === 'turf' ? hx - 1 : hx - lw - (long ? Math.min(hx, hz) * 0.45 : 1.6),
      ez = kind === 'turf' ? hz - 1 : hz - lw - (long ? 1.6 : Math.min(hx, hz) * 0.45);
    if (ex < 5 || ez < 5) return;
    ln(cx - ex, cz - ez, cx + ex, cz - ez + t);
    ln(cx - ex, cz + ez - t, cx + ex, cz + ez);
    ln(cx - ex, cz - ez + t, cx - ex + t, cz + ez - t);
    ln(cx + ex - t, cz - ez + t, cx + ex, cz + ez - t);
    const R = Math.min(ex, ez) * 0.3;
    if (long) ln(cx - t / 2, cz - ez + t, cx + t / 2, cz + ez - t);
    else ln(cx - ex + t, cz - t / 2, cx + ex - t, cz + t / 2);
    mb.use(0xf2d95c, M.PLAIN);
    if (R > 1) ringFlat(mb, oval(cx, cz, R, R, 5), oval(cx, cz, R - t, R - t, 5), Y + 0.02);
    if (goals)
      for (const s of [-1, 1])
        at(
          mb,
          cx + (long ? s * (ex - 0.1) : 0),
          0,
          cz + (long ? 0 : s * (ez - 0.1)),
          long ? (s > 0 ? -HALF : HALF) : s > 0 ? Math.PI : 0,
          () => FURN.goal(mb, Math.min(5, Math.min(ex, ez) * 0.8)),
        );
  });
};
/** Raised pool deck with water, lanes, starting blocks, screen fence and changing hut. y0: height it stands on (roof pools). */
function poolDeck(
  mb,
  q,
  y0,
  h,
  lod,
  { lanes = 5, hex = 0xdfe9ec, fenceKind = 'mesh', hut = 3.2, accent = 0x4f86c6, b = null } = {},
) {
  if (lod > 1) hut = 0;
  const long = q.x1 - q.x0 > q.z1 - q.z0;
  let { x0, z0, x1, z1 } = q;
  const T = y0 + h,
    W = {
      x0: x0 + (long ? hut + 1.6 : 1.7),
      x1: x1 - (long ? 1.7 : 1.7),
      z0: z0 + (long ? 1.7 : hut + 1.6),
      z1: z1 - 1.7,
    },
    wl = T - 0.22;
  if (h > 0.01) mb.use(0xcfd8dc, M.CONCRETE).box(x0, lod > 1 && b && !y0 ? -b.drop : y0, z0, x1, T, z1, 'xXzZ');
  const U = { x0, x1: long ? x0 + hut : x1, z0, z1: long ? z1 : z0 + hut };
  yards(mb, x0, z0, x1, z1, T, [], { kind: 'court', hex }, [W, ...(hut ? [U] : [])]);
  mb.use(0xa9dcf0, M.TILE_SMALL);
  hollow(mb, W.x0, wl, W.z0, W.x1, T, W.z1, 'xXzZ');
  mb.box(W.x0, wl, W.z1, W.x1, T, W.z1, 'z');
  mb.use(0x5cbce8, M.WATER_STILL).box(W.x0, wl, W.z0, W.x1, wl, W.z1, 'Y');
  if (hut) {
    const H = 2.5;
    mb.use(0xf4f1ea, M.PLASTER).box(U.x0, T, U.z0, U.x1, T + H, U.z1, 'xXzZ');
    mb.use(accent, M.ROOF_METAL).box(
      U.x0 - (lod > 1 ? 0 : 0.2),
      T + H,
      U.z0 - (lod > 1 ? 0 : 0.2),
      U.x1 + (lod > 1 ? 0 : 0.2),
      T + H + 0.18,
      U.z1 + (lod > 1 ? 0 : 0.2),
      'xXyYzZ',
    );
    if (!lod)
      onSide(mb, U, long ? 'r' : 'f', (L) => {
        for (const k of [0.25, 0.75])
          door(mb, L * k, T, 0, 0.9, 2, { kind: 'flat', hex: k < 0.5 ? 0x4f86c6 : 0xd8688a });
        for (let i = 0; i < 3; i++)
          windowGeo(mb, L * (0.4 + i * 0.1), T + 1.7, 0, 0.6, 0.45, { kind: 'fixed', sill: false });
      });
  }
  if (lod) return;
  const n = lanes;
  for (let i = 1; i < n; i++)
    for (let k = 0; k < 6; k++) {
      mb.use(k % 2 ? 0xf8f6f0 : i === 1 || i === n - 1 ? 0x4f86c6 : 0xe5522f, M.PLAIN);
      if (long) {
        const z = lerp(W.z0, W.z1, i / n),
          L = (W.x1 - W.x0) / 6;
        mb.box(W.x0 + k * L, wl + 0.04, z - 0.05, W.x0 + (k + 1) * L, wl + 0.04, z + 0.05, 'Y');
      } else {
        const x = lerp(W.x0, W.x1, i / n),
          L = (W.z1 - W.z0) / 6;
        mb.box(x - 0.05, wl + 0.04, W.z0 + k * L, x + 0.05, wl + 0.04, W.z0 + (k + 1) * L, 'Y');
      }
    }
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n,
      x = long ? W.x0 - 0.45 : lerp(W.x0, W.x1, t),
      z = long ? lerp(W.z0, W.z1, t) : W.z0 - 0.45;
    mb.use(0xf8f6f0, M.PLAIN).cbox(x, T, z, 0.5, 0.45, 0.5, 'xXzZ');
    mb.use(accent, M.PLAIN).cbox(x, T + 0.45, z, 0.56, 0.05, 0.56, 'xXyYzZ');
  }
  const e = 0.12,
    P = long
      ? [
          [U.x1 + 0.05, z1 - e],
          [x1 - e, z1 - e],
          [x1 - e, z0 + e],
          [U.x1 + 0.05, z0 + e],
        ]
      : [
          [x0 + e, U.z1 + 0.05],
          [x0 + e, z1 - e],
          [x1 - e, z1 - e],
          [x1 - e, U.z1 + 0.05],
        ];
  fence(mb, P, T, { kind: fenceKind, h: 1.7, hex: 0x8fb8d0, piers: false }, lod);
  mb.use(0xf8f6f0, M.PLAIN);
  const lx = x1 - 0.7,
    lz = z1 - 0.7;
  mb.cbox(lx, T, lz, 0.5, 1.5, 0.5, 'xXzZY');
}
Site.prototype.pool = function (
  score,
  lens = [
    [13, 27],
    [11, 22],
    [9.5, 17],
    [7.5, 12.5],
  ],
  hut = 3,
) {
  const h = this.r.f(0.5, 1.2),
    ac = this.r.pick(ACC),
    hx = this.r.pick([0xdfe9ec, 0xc9e0dc, 0xe6ddd0]);
  for (const [a, c] of lens)
    for (const [w, d] of [
      [a, c],
      [c, a],
    ]) {
      const q = this.fit(w, d, score, 0.7);
      if (!q) continue;
      this.foot.push(q);
      this.add((mb, lod) => {
        poolDeck(mb, q, 0, h, lod, { lanes: Math.max(3, Math.round(a / 2.2)), accent: ac, hex: hx, hut, b: this.b });
      });
      if (this.free(q.x1 - 1.7, q.z1 + 0.75, q.x1 - 0.4, q.z1 + 2.6)) {
        this.claim(q.x1 - 1.7, q.z1, q.x1 - 0.4, q.z1 + 2.6);
        this.add((mb, lod) => {
          if (!lod) flight(mb, q.x1 - 1.6, q.x1 - 0.5, q.z1, h);
        });
      }
      return q;
    }
  return null;
};
/** Covered walkway: slab on slim posts over a rectangle. */
Site.prototype.walk = function (x0, z0, x1, z1, { h = 2.7, hex = 0x9fb4c4, wood = false } = {}) {
  if (x1 - x0 < 0.6 || z1 - z0 < 0.6) return;
  this.claim(x0, z0, x1, z1);
  this.area('paving', x0, z0, x1, z1);
  this.add((mb, lod) => {
    if (lod > 1) return;
    mb.use(hex, wood ? M.WOOD : M.ROOF_METAL).box(x0 + 0.03, h, z0 + 0.03, x1 - 0.03, h + 0.18, z1 - 0.03, 'xXyYzZ');
    if (lod) return;
    const lx = x1 - x0 > z1 - z0,
      L = lx ? x1 - x0 : z1 - z0,
      n = Math.max(1, Math.round(L / 3.6));
    mb.use(wood ? 0x8f6a4a : STEEL, wood ? M.WOOD : M.PLAIN);
    for (let i = 0; i <= n; i++) {
      const t = lerp(0.25, L - 0.25, i / n);
      for (const s of [0, 1]) {
        const o = s ? (lx ? z1 : x1) - 0.2 : (lx ? z0 : x0) + 0.2;
        mb.cbox(lx ? x0 + t : o, 0, lx ? o : z0 + t, 0.12, h, 0.12, 'xXzZ');
      }
    }
  });
};
/** Flight of steps down to +z from the edge z of a platform at height y1. */
function flight(mb, x0, x1, z, y1, y0 = 0, lod = 0, hex = 0xdde0de) {
  if (lod > 1) return;
  const n = Math.max(1, Math.round((y1 - y0) / 0.165)),
    r = (y1 - y0) / n,
    t = 0.32;
  mb.use(hex, M.STONE);
  if (lod) {
    mb.quad([x0, y0, z + n * t], [x1, y0, z + n * t], [x1, y1, z], [x0, y1, z]);
    for (const s of [0, 1]) {
      const x = s ? x1 : x0,
        P = [
          [x, y0, z],
          [x, y0, z + n * t],
          [x, y1, z],
        ];
      mb.tri(...(s ? P.reverse() : P));
    }
    return;
  }
  for (let i = 1; i < n; i++) {
    const y = y1 - i * r;
    mb.box(x0, y0, z + (i - 1) * t, x1, y, z + i * t, 'xXY');
  }
  for (let i = 2; i <= n; i++) mb.box(x0, y1 - i * r, z + (i - 1) * t, x1, y1 - (i - 1) * r, z + (i - 1) * t, 'Z');
}
const flightRun = (h) => Math.max(1, Math.round(h / 0.165)) * 0.32;
/** Row of columns with entablature in front of the wall z0, from floor y0 to y1. k: round | square | pair. */
Site.prototype.portico = function (
  x0,
  x1,
  z0,
  z1,
  y0,
  y1,
  n,
  { k = 'round', hex = 0xf4f1ea, ent = 1.2, ped = 0, r = 0.42 } = {},
) {
  this.add((mb, lod) => {
    const c = y1 - ent;
    if (lod > 1) {
      mb.facadeBox(
        x0,
        z0,
        x1,
        z1,
        y0,
        y1,
        { f: M.CURTAIN_FINS, l: M.PLASTER, r: M.PLASTER, b: -1 },
        (x1 - x0) / (n - 1),
        y1 - y0,
        hex,
      );
      mb.use(hex, M.ROOF_FLAT).box(x0, y1, z0, x1, y1, z1, 'Y');
    } else {
      mb.use(hex, M.STONE).box(x0, c, z0, x1, y1, z1, 'xXyZY');
      if (!lod) {
        mb.use(mixHex(hex, 0xffffff, 0.5), M.PLASTER).box(
          x0 - 0.18,
          y1 - 0.34,
          z0,
          x1 + 0.18,
          y1 - 0.12,
          z1 + 0.18,
          'xXyYZ',
        );
      }
      const xs = Array.from({ length: n }, (_, i) => lerp(x0 + r + 0.25, x1 - r - 0.25, i / (n - 1))),
        zc = z1 - r - 0.2;
      mb.use(hex, M.PLASTER);
      for (const x of xs)
        for (const o of k === 'pair' ? [-r * 1.3, r * 1.3] : [0]) {
          const R = k === 'pair' ? r * 0.75 : r;
          if (k === 'square') {
            mb.cbox(x, y0, zc, 2 * R, c - y0, 2 * R, 'xXzZ');
            continue;
          }
          mb.cyl(x + o, y0, zc, R, c - y0, lod ? 6 : 12, { r1: R * 0.86, cap: false });
          if (!lod) {
            mb.cbox(x + o, y0, zc, 2.5 * R, 0.25, 2.5 * R, 'xXzZY');
            mb.cbox(x + o, c - 0.28, zc, 2.5 * R, 0.28, 2.5 * R, 'xXzZy');
          }
        }
    }
    if (ped) {
      mb.use(hex, M.STONE);
      const xm = (x0 + x1) / 2,
        y = y1,
        a = lod > 1 ? 0 : 0.1;
      mb.tri([x0 + a, y, z1 - 0.25], [x1 - a, y, z1 - 0.25], [xm, y + ped, z1 - 0.25]);
      mb.use(0x8c9aa8, M.ROOF_METAL);
      mb.quad([x1 - a, y, z1 - 0.25], [x1 - a, y, z0], [xm, y + ped, z0], [xm, y + ped, z1 - 0.25]);
      mb.quad([x0 + a, y, z0], [x0 + a, y, z1 - 0.25], [xm, y + ped, z1 - 0.25], [xm, y + ped, z0]);
      if (!lod) {
        mb.use(mixHex(hex, 0xffffff, 0.5), M.PLASTER);
        for (const s of [-1, 1])
          beam(
            mb,
            [xm + s * 0.0, y + ped + 0.05, z1 - 0.2],
            [xm + s * ((x1 - x0) / 2 + 0.1), y + 0.05, z1 - 0.2],
            0.45,
            0.26,
          );
      }
    }
  });
};

/** Round or polygonal tower: centre, radius, height y1. o: hex, m, bay, fh, seg, roof: 'flat' | 'cone' | 'dome', rh, rhex, y0. */
Site.prototype.drum = function (
  cx,
  cz,
  r,
  y1,
  {
    hex = 0xf4f1ea,
    m = M.CURTAIN_GRID,
    bay = 1.6,
    fh = 3.6,
    seg = 16,
    roof = 'flat',
    rh = 3,
    rhex = 0x5f6f88,
    y0 = 0,
    over = 0.4,
  } = {},
) {
  if (!y0) this.claim(cx - r - 0.3, cz - r - 0.3, cx + r + 0.3, cz + r + 0.3);
  this.add((mb, lod) => {
    const n = lod > 1 ? 6 : lod ? 10 : seg,
      P = Array.from({ length: n }, (_, i) => {
        const a = ((i + 0.5) / n) * TAU;
        return [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
      }),
      b0 = !y0 && lod > 1 ? -this.b.drop : y0;
    mb.use(hex, M.PLASTER).prism(P, b0, y1, {
      sideMat: m,
      bay,
      floorH: fh,
      top: roof === 'flat',
      topMat: M.ROOF_FLAT,
      topHex: 0xc3ccd2,
    });
    if (roof === 'cone')
      mb.use(rhex, M.ROOF_METAL).cyl(cx, y1 - (lod ? 0 : 0.1), cz, r + (lod > 1 ? 0.02 : over), rh, n, {
        r1: 0.05,
        capBottom: lod < 2,
      });
    else if (roof === 'dome') {
      mb.use(rhex, M.ROOF_METAL).sphere(cx, y1, cz, r * 0.96, n, lod ? 4 : 8, { half: true, sy: rh / r });
      if (!lod) mb.use(WHITE, M.PLASTER).cyl(cx, y1 - 0.25, cz, r + 0.18, 0.3, n, { capBottom: true });
    } else if (lod < 2) {
      mb.use(mixHex(hex, 0xffffff, 0.4), M.PLASTER);
      const Q = P.map(([x, z]) => [cx + (x - cx) * 1.03, cz + (z - cz) * 1.03]),
        I = P.map(([x, z]) => [cx + (x - cx) * 0.94, cz + (z - cz) * 0.94]);
      mb.prism(Q, y1 - 0.2, y1 + 0.7, { top: false, bottom: !lod });
      ringFlat(mb, Q, I, y1 + 0.7);
      mb.prism(
        I.map((p) => p),
        y1,
        y1 + 0.7,
        { top: false, sides: false },
      );
      for (let i = 0; i < n; i++) {
        const a = I[i],
          c = I[(i + 1) % n];
        mb.quad([a[0], y1, a[1]], [c[0], y1, c[1]], [c[0], y1 + 0.7, c[1]], [a[0], y1 + 0.7, a[1]]);
      }
    }
  });
};
/** Entrance with glass front and canopy on wall `side` of v, centre u along the wall. */
Site.prototype.entry = function (
  v,
  side,
  u,
  { w = 6, h = 3.1, depth = 2.8, accent = 0x5f8a78, hex, kind = 'lobby' } = {},
) {
  const x = side === 'f' ? v.x0 + u : side === 'b' ? v.x1 - u : side === 'l' ? v.x0 : v.x1,
    z = side === 'f' ? v.z1 : side === 'b' ? v.z0 : side === 'l' ? v.z0 + u : v.z1 - u,
    D = depth + 0.5,
    k = w / 2 + 0.4;
  if (side === 'f') {
    (this.porch ||= []).push([x - k, x + k, z + D - 0.15]);
    this.claim(x - k, z, x + k, z + D);
  } else if (side === 'b') this.claim(x - k, z - D, x + k, z);
  else if (side === 'l') this.claim(x - D, z - k, x, z + k);
  else this.claim(x, z - k, x + D, z + k);
  this.on(
    v,
    side,
    (mb, L, lod, r) => entrance(mb, u, 0, 0, { kind, w, h, depth, accent, hex, sign: false }, r, lod),
    1,
  );
};

export const archetypes = [];
/** Registers an archetype. def.plan(S, b, rng) as described on top; def.fac = far facade class. */
function arch(def) {
  const { plan, fac, ...a } = def,
    make = (b, rng) => {
      const S = new Site(b, rng);
      plan(S, b, rng);
      return S;
    };
  archetypes.push({
    slope: undefined,
    ...a,
    build(b, mb, lod, rng) {
      mb.setSeed(b.seed);
      make(b, rng).build(mb, lod);
    },
    far(b, rng) {
      return make(b, rng).far(fac);
    },
    /** x of the main gate, for stage 60: b.front is then the height of the street there, not at the middle of a long front. */ gateX(
      b,
      rng,
    ) {
      const G = make({ ...b, floorH: a.floorH }, rng).G;
      return G.length ? G.map((g) => [g.x1 - g.x0, (g.x0 + g.x1) / 2]).sort((p, q) => q[0] - p[0])[0][1] : null;
    },
  });
  return def;
}
/** The same design on ordinary lots of the given zones. */
const twin = (def, id, zones, o = {}) => arch({ ...def, use: undefined, id, zones, ...o });
/** Every fixed use may stand in any quarter. */
const ANY = { CIVIC: 1 };

// ================================================================================================ schools
const mir = (s, a, b) => (s > 0 ? [a, b] : [-b, -a]);
/** Classroom block: long windows to the yard, corridor windows behind, blind ends. */
const klass = (hex, o = {}) => ({
  hex,
  m: { f: M.WIN_SCHOOL, b: M.WIN_SCHOOL, l: M.CONCRETE, r: M.CONCRETE },
  bay: 4,
  fh: 3.7,
  ...o,
});
/** Styles of classroom facades. */
function klassStyle(rng, hex, acc) {
  const k = rng.i(0, 4);
  return klass(
    hex,
    k === 0
      ? {
          led: { sides: 'f', d: 1.15, h: 0.18, rail: 'pipe', railHex: rng.pick([0xf6f4ee, acc]) },
          pier: { sides: 'b', d: 0.2 },
        }
      : k === 1
        ? { led: { sides: 'fb', d: 0.45, hex: WHITE }, pier: { sides: 'f', d: 0.3, w: 0.42 } }
        : k === 2
          ? { pier: { sides: 'fb', d: 0.42, w: 0.5, hex: mixHex(hex, 0xffffff, 0.4) } }
          : k === 3
            ? { led: { sides: 'f', d: 0.6, hex: acc }, pier: { sides: 'b', d: 0.2 } }
            : { led: { sides: 'fb', d: 0.3, h: 0.5, hex: mixHex(hex, 0xffffff, 0.5) } },
  );
}
/** Gymnasium: blind walls with high windows, barrel or pitched roof, wide doors. */
function gym(S, x0, z0, x1, z1, { hex, h = 8.6, roof, door: ds = 'f', k } = {}) {
  const r = S.r,
    lx = x1 - x0 > z1 - z0,
    kind = k ?? r.pick(['barrel', 'gable', 'barrel', 'lean']),
    rh = Math.min(x1 - x0, z1 - z0) * r.f(0.11, 0.17),
    c = r.pick([M.PLASTER, M.CONCRETE, M.METAL_PANEL, M.CORRUGATED]),
    rx = roof ?? r.pick(METAL);
  const v = S.vol(x0, z0, x1, z1, h, {
    hex,
    m: M.WIN_RIBBON,
    bay: 3,
    fh: 2.4,
    g: { h: h - 2.4, m: c, fh: 6 },
    pier: { sides: 'frbl', bay: 4.6, d: 0.28, w: 0.4 },
    top: {
      k: kind,
      rise: Math.max(1.6, rh),
      axis: lx ? 'x' : 'z',
      hex: rx,
      mat: M.ROOF_METAL,
      over: 0.45,
      high: lx ? 'b' : 'l',
    },
  });
  for (const s of ds) {
    const L = s === 'f' || s === 'b' ? x1 - x0 : z1 - z0,
      u = 2.3 + 4.6 * Math.max(0, Math.round((L / 4.6 - 1) / 2) - 0) - 0,
      n = Math.max(1, Math.round(L / 4.6)),
      c0 = (L * ((n >> 1) + 0.5)) / n;
    void u;
    if (s === 'f') S.claim(x0 + c0 - 2, z1, x0 + c0 + 2, z1 + 2.2);
    S.on(
      v,
      s,
      (mb, l, lod) => {
        door(mb, c0, 0, 0, 2.6, 2.4, { kind: 'double', hex: 0x5f8a78, canopy: 1.4 }, lod);
        if (!lod)
          for (const q of [0.5, n - 0.5])
            if (Math.abs((L * q) / n - c0) > 2.5) vent(mb, (L * q) / n, 1, 0, { kind: 'grille', w: 0.7 });
      },
      1,
    );
  }
  return v;
}
/** Clock tower with one of several heads. */
function clockTower(
  S,
  x0,
  z0,
  x1,
  z1,
  y1,
  hex,
  sides = 'f',
  head = S.r.pick(['flat', 'hip', 'frame', 'flat', 'lean']),
  roof = 0xb5614c,
  o = {},
) {
  const w = Math.min(x1 - x0, z1 - z0),
    R = Math.min(1.35, w * 0.27),
    v = S.vol(x0, z0, x1, z1, y1, {
      hex,
      m: { f: M.WIN_SMALL, b: M.PLASTER, l: M.PLASTER, r: M.PLASTER },
      bay: 3,
      fh: 3.7,
      ...o,
      ...(head === 'hip'
        ? { top: { k: 'hip', rise: w * 0.75, hex: roof, over: 0.4 } }
        : head === 'lean'
          ? { top: { k: 'lean', rise: w * 0.35, high: 'b', hex: roof } }
          : { edge: { kind: 'coping', h: 0.6 } }),
    });
  for (const s of sides)
    S.on(
      v,
      s,
      (mb, L, lod) => {
        if (lod === 0)
          mb.use(mixHex(hex, 0xffffff, 0.5), M.PLASTER).box(
            L / 2 - R - 0.35,
            y1 - 2 * R - 0.95,
            0,
            L / 2 + R + 0.35,
            y1 - 0.25,
            0.1,
            'xXyYZ',
          );
        clock(mb, L / 2, y1 - R - 0.6, lod ? 0 : 0.1, R, lod);
      },
      1,
    );
  if (head === 'frame')
    S.add((mb, lod) => {
      if (lod > 1) return;
      const cx = (x0 + x1) / 2,
        cz = (z0 + z1) / 2,
        a = w * 0.32,
        H = 3;
      mb.use(0xf6f4ee, M.PLAIN);
      for (const i of [-1, 1]) for (const j of [-1, 1]) mb.cbox(cx + i * a, y1, cz + j * a, 0.3, H, 0.3, 'xXzZ');
      mb.use(roof, M.ROOF_METAL);
      mb.cyl(cx, y1 + H, cz, a * 1.95, 1.6, 4, { r1: 0.05, capBottom: true, a0: Math.PI / 4, a1: Math.PI / 4 + TAU });
      if (!lod) mb.use(0xc79a4a, M.PLAIN).cyl(cx, y1 + 1.4, cz, 0.5, 0.75, 9, { r1: 0.25 });
    });
  return v;
}
/** Things of a school yard near the edges: bars, hoops, slide, sheds. small = kindergarten and lower school toys. */
function yardLife(S, toys, n = 5) {
  const r = S.r,
    { X, Z } = S,
    edge = (x, z) => Math.max(Math.abs(x) / X, Math.abs(z) / Z) + r.f(0, 0.1);
  for (const t of toys.slice(0, n)) {
    const c = r.pick(ACC),
      D = {
        bars: [6.4, 1.8],
        swings: [6, 3.6],
        slide: [2.4, 5],
        jungle: [4, 4],
        sandbox: [4.4, 4.4],
        dome: [5, 5],
        hoop: [2.6, 3],
        board: [2.8, 1.2],
        statue: [1.8, 1.8],
        post_clock: [1.2, 1.2],
      }[t];
    S.toy(t, D[0], D[1], edge, t === 'sandbox' || t === 'board' || t === 'statue' ? undefined : c);
  }
}
/** Stairs, pipes, meters and lettering of a school block. */
function klassLife(S, v, { stair = null, back = true } = {}) {
  const H = v.y1,
    n = Math.round(H / 3.7);
  if (back) {
    const d = (v.x1 - v.x0) / Math.max(1, Math.round((v.x1 - v.x0) / 4)) / 2;
    S.claim(v.x1 - d - 1.3, v.z0 - 2.4, v.x1 - d + 1.3, v.z0);
  }
  /* no pool in front of the back door */ if (stair) {
    const x = stair === 'l' ? v.x0 : v.x1;
    if (stair === 'l') S.claim(x - 2.5, v.z0, x, v.z1);
    else S.claim(x, v.z0, x + 2.5, v.z1);
    S.on(
      v,
      stair,
      (mb, L, lod) =>
        exteriorStair(
          mb,
          Math.max(0.3, L / 2 - 2.4),
          0,
          0,
          Math.max(1, n - 1),
          3.7,
          { hex: 0x9fb4c4, fine: 1, w: 0.9 },
          lod,
        ),
      1,
    );
  }
  if (back)
    S.on(v, 'b', (mb, L, lod) => {
      const k = Math.max(1, Math.round(L / 4)),
        d = L / k;
      for (let i = 1; i < k; i += 3) drain(mb, i * d + d / 2, 0.1, H - 0.15, 0, { shoe: true }, lod);
      door(mb, d * 0.5, 0, 0, 1.6, 2.2, { kind: 'double', hex: 0x7f93a8 }, lod);
      if (k > 3) meterBoxes(mb, d * 2.5, 0.35, 0, 3, {}, lod);
    });
}
const school = { use: 'school', zones: ANY, int: [0, 1], fac: FAR.RIBBON },
  SAK = ['tree_sakura', 'tree_sakura', 'tree_sakura', 'tree_zelkova'];
const schoolFence = (r) => ({
  kind: r.pick(['mesh', 'bars', 'metal', 'hedge', 'mesh']),
  h: r.f(1.5, 1.9),
  hex: undefined,
  gate: 'slide',
  open: 0,
});
/** Gate with name wall at x. */
function schoolGate(S, x, name = S.r.pick(['小学', '中学', '小学']), w = 5) {
  const d = S.gate(x, w, 'ramp'),
    z = S.Z - Math.max(1.1, 1.1),
    s = x > 0 ? -1 : 1;
  S.furn('nameWall', clamp(x + s * (w / 2 + 2.1), -S.X + 2, S.X - 2), z, 0, 2.8, 1.5, name, S.r.pick(STONE));
  return d;
}

arch({
  ...school,
  id: 'civic_school_line',
  zh: '一字形校舍与操场',
  w: [60, 130],
  d: [50, 108],
  floors: [3, 4],
  floorH: 3.7,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick(WALL)),
      acc = rng.pick(ACC),
      s = rng.chance(0.5) ? 1 : -1,
      H = clamp(b.floors, 2, 4) * 3.7,
      st = klassStyle(rng, hex, acc),
      bd = rng.f(9.4, 11),
      bm = clamp(D * 0.05, 2.6, 5),
      z0 = -Z + bm,
      z1 = z0 + bd,
      gw = clamp(W * 0.21, 14, 23),
      gd = clamp(D * 0.33, 17.5, 31),
      end = W > 94 && rng.chance(0.6),
      pw = 6.4,
      dbl = D > 84 && rng.chance(0.65);
    const [gx0, gx1] = mir(s, X - 2.8 - gw, X - 2.8),
      bar = mir(s, -X + 3.2, end ? X - 2.8 - gw - 5 : X - 3.2),
      v = S.vol(bar[0], z0, bar[1], z1, H, {
        ...st,
        clut: { density: 0.35, solar: rng.chance(0.4) },
        edge: { kind: rng.pick(['rail', 'coping', 'plain']), h: 1 },
        roof: rng.pick(FLAT),
      });
    let zf = z1;
    const L = bar[1] - bar[0],
      tw = 7,
      cx = rng.pick([0.5, 0.33, 0.67]) * L + bar[0];
    clockTower(
      S,
      cx - tw / 2,
      z0 + 1.5,
      cx + tw / 2,
      z1 + 1.5,
      H + rng.f(3.4, 4.4),
      rng.chance(0.5) ? mixHex(hex, 0xffffff, 0.5) : rng.chance(0.5) ? mixHex(acc, 0xffffff, 0.35) : hex,
    );
    const p = S.vol(cx - 6.5, z1, cx + 6.5, z1 + 4, 3.5, {
      hex: mixHex(hex, 0xffffff, 0.3),
      m: M.PLASTER,
      fh: 3.5,
      edge: v.led?.rail ? { kind: 'curb' } : { kind: 'rail', h: 1.1 },
      roof: 0xd9cdb8,
    });
    S.entry(p, 'f', 6.5, { w: 10, h: 3, depth: 1.8, accent: acc });
    klassLife(S, v, { stair: s > 0 ? 'l' : 'r' });
    S.on(v, s > 0 ? 'r' : 'l', (mb, l, lod) => text(mb, '学', l / 2, H - 3.6, 0, 1.9, { hex: acc }, lod));
    if (dbl) {
      const a = mir(s, X - 3.2 - W * 0.5, end ? X - 2.8 - gw - 5 : X - 3.2),
        y0 = z1 + 13,
        /* beside the hall at the end of the bar, not in it */ v2 = S.vol(a[0], y0, a[1], y0 + bd, H - 3.7, {
          ...st,
          clut: { density: 0.3 },
        });
      const c = mir(s, X - 3.2 - W * 0.5 + 6, X - 3.2 - W * 0.5 + 10);
      S.vol(c[0], z1, c[1], y0, 7.4 - 0.4, {
        hex,
        m: { l: M.WIN_RIBBON, r: M.WIN_RIBBON, f: M.PLASTER, b: M.PLASTER },
        bay: 3,
        fh: 3.5,
      });
      klassLife(S, v2, {});
      S.area('grass', a[0], z1 + 3, a[1], y0 - 2);
      zf = z1;
      S.dbl = y0 + bd;
    }
    const gz = end ? z0 : (dbl ? S.dbl : z1) + 6;
    if (gz + gd < Z - 3) {
      gym(S, gx0, gz, gx1, gz + gd, {
        hex: vary(rng, mixHex(hex, rng.pick(WALL), 0.5)),
        h: rng.f(8, 9.6),
        door: s > 0 ? 'l' : 'r',
      });
      if (!end && !dbl) {
        const [a, c] = mir(s, X - 2.8 - gw + 2, X - 2.8 - gw + 5.5);
        S.walk(a, zf + 0.5, c, gz - 0.5);
      }
    }
    const pathC = -s * (X - pw / 2 - 0.4),
      rd = schoolGate(S, pathC);
    S.area('asphalt', pathC - 2.6, z1 + 2, pathC + 2.6, Z);
    S.area('paving', -X, z1, X, z1 + 7);
    const fx = mir(s, -X + pw + 1.6, end ? X - 3 : X - 2.8 - gw - 2.4),
      fz0 = dbl ? Math.max(z1 + 8, 0) : z1 + 8;
    const F1 = dbl ? mir(s, -X + pw + 1.6, X - 3.2 - Math.max(W * 0.5, gw) - 2) : fx,
      z9 = Z - 5.2;
    void rd;
    if (F1[1] - F1[0] > 16 && z9 - fz0 > 14)
      S.field(F1[0], fz0, F1[1], z9, rng.weighted(['sand', 'track', 'turf'], [6, 3, 1]));
    S.pool((x, z) => s * x + z * 0.4);
    S.flags(cx + 12, z1 + 5.4, 3, 9);
    S.shed(...mir(-s, X - 14, X - 7.4), z1 + 1);
    S.ground = { kind: 'sand', hex: 0xe6dac0 };
    S.row('f' + (s > 0 ? 'lr' : 'rl'), { step: rng.f(6.5, 9), inset: 2.6, id: SAK, s: 0.85 });
    yardLife(S, ['bars', 'jungle', 'swings', 'slide', 'statue', 'board'], 5);
    S.scatter(10, ['tree_zelkova', 'tree_sakura', 'tree_ginkgo'], 0.75);
    S.fence = schoolFence(rng);
  },
});

arch({
  ...school,
  id: 'civic_school_court',
  zh: '围合庭院校舍',
  w: [60, 130],
  d: [50, 108],
  floors: [2, 4],
  floorH: 3.7,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick(WALL)),
      acc = rng.pick(ACC),
      s = rng.chance(0.5) ? 1 : -1,
      n = clamp(b.floors, 2, 4),
      H = n * 3.7,
      st = klassStyle(rng, hex, acc),
      bd = rng.f(9.2, 10.6),
      z0 = -Z + 3,
      z1 = z0 + bd,
      U = W > 88 && rng.chance(0.7),
      pitched = rng.chance(0.4),
      rh = rng.pick(TILE),
      rf = rng.pick(FLAT),
      top = (axis) =>
        pitched
          ? { top: { k: 'gable', rise: 2.6, axis, hex: rh, mat: M.ROOF_METAL, over: 0.6 } }
          : { roof: rf, clut: { density: 0.35, garden: rng.chance(0.3) }, edge: { kind: 'coping', h: 1 } };
    const xo = X - 3.2,
      wl = clamp(D * rng.f(0.5, 0.66), 24, D - 18),
      side = klass(hex, {
        m: { l: M.WIN_SCHOOL, r: M.WIN_SCHOOL, f: M.CONCRETE, b: M.CONCRETE },
        led: st.led && { ...st.led, sides: s > 0 ? 'l' : 'r' },
        pier: st.pier && { ...st.pier, sides: s > 0 ? 'l' : 'r' },
      });
    const v = S.vol(-xo, z0, xo, z1, H, { ...st, ...top('x') });
    const [wx0, wx1] = mir(s, xo - bd, xo),
      w1 = S.vol(wx0, z1, wx1, z0 + wl, H - (pitched ? 0.6 : 3.7 * (n > 2 ? 1 : 0)) - (pitched || n > 2 ? 0 : 0.5), {
        ...side,
        ...top('z'),
      });
    if (U) {
      const [a, c] = mir(-s, xo - bd, xo);
      S.vol(a, z1, c, z0 + wl * 0.62, H - (n > 2 ? 3.7 : 0.7), {
        ...side,
        led: side.led && { ...side.led, sides: s > 0 ? 'r' : 'l' },
        pier: side.pier && { ...side.pier, sides: s > 0 ? 'r' : 'l' },
        ...top('z'),
      });
    }
    const cx = s * (xo - bd - 2.2),
      cz = z1 + 2.2;
    S.drum(cx, cz, 4.4, H + 3.8, {
      hex: mixHex(acc, 0xffffff, 0.45),
      m: rng.pick([M.CURTAIN_GRID, M.WIN_RIBBON, M.CURTAIN_WARM]),
      roof: rng.pick(['cone', 'flat', 'dome']),
      rhex: rh,
      rh: 3,
      seg: 18,
    });
    S.add((mb, lod) =>
      at(mb, cx - s * 4.35 * 0.72, 0, cz + 4.35 * 0.72, (-s * Math.PI) / 4, () => {
        if (lod < 2) {
          mb.use(WHITE, M.PLASTER).box(-1.5, H + 0.5, -0.8, 1.5, H + 3.5, 0.25, 'xXyYZ');
          clock(mb, 0, H + 2, 0.25, 1.2, lod);
        }
      }),
    );
    S.on(v, 'b', (mb, L, lod) => {
      for (let i = 1; i < L / 13; i++) drain(mb, i * 12 + 0.4, 0.1, H - 0.2, 0, { shoe: true }, lod);
    });
    S.on(
      w1,
      'f',
      (mb, L, lod) => {
        exteriorStair(mb, L / 2 - 2.4, 0, 0, Math.max(1, Math.round(w1.y1 / 3.7) - 1), 3.7, { hex: acc, fine: 2 }, lod);
      },
      1,
    );
    S.claim(wx0, w1.z1, wx1, w1.z1 + 2.6);
    const pcx = -s * W * (U ? 0.06 : 0.16),
      p = S.vol(pcx - 5, z1, pcx + 5, z1 + 3.2, 3.5, {
        hex: mixHex(acc, 0xffffff, 0.55),
        m: M.PLASTER,
        edge: { kind: 'curb' },
      });
    S.entry(p, 'f', 5, { w: 8, h: 3, depth: 2, accent: acc });
    const gy = z0 + wl + 5,
      gw = clamp(W * 0.24, 16, 26),
      room = Z - 4 - gy;
    if (room > 16) {
      const a = mir(s, xo - gw, xo);
      gym(S, a[0], gy, a[1], gy + clamp(room, 16, 32), { hex: vary(rng, hex), door: s > 0 ? 'l' : 'r' });
    }
    const gx = -s * W * 0.18;
    schoolGate(S, gx);
    S.area('paving', -X + 3, z1, X - 3, z1 + 6.5);
    const f1 = z1 + 7.5,
      x1 = room > 16 ? xo - gw - 2.5 : xo - bd - 3,
      F = mir(s, -xo + (U ? (f1 < z0 + wl * 0.62 ? bd + 3 : 0) : 2.6), x1),
      f2 = Z - 7;
    if (f2 - f1 > 13) S.field(F[0], f1, F[1], f2, rng.weighted(['sand', 'track', 'turf'], [4, 4, 1]));
    S.area('paving', gx - 2.5, f2, gx + 2.5, Z);
    S.pool(
      (x, z) => z - s * x * 0.5,
      [
        [11, 22],
        [9.5, 17],
        [7.5, 12.5],
      ],
    );
    S.ground = { kind: rng.pick(['sand', 'paving']), hex: 0xe4dccb };
    S.shed(...mir(-s, X - 12, X - 4), f2 + 1.2 > Z - 3 ? z1 + 1 : f2 + 1);
    S.row('f', { step: 7, inset: 2.4, id: SAK, s: 0.85 });
    S.row('lr', { step: 9, inset: 1.7, id: SAK, s: 0.7 });
    S.flags(pcx + 9, z1 + 4.6, 3, 9);
    yardLife(S, ['jungle', 'bars', 'post_clock', 'slide', 'board'], 5);
    S.scatter(8);
    S.fence = schoolFence(rng);
  },
});

arch({
  ...school,
  id: 'civic_school_brick',
  zh: '老红砖钟楼学校',
  w: [60, 130],
  d: [50, 108],
  floors: [2, 3],
  floorH: 4,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([...BRICK, 0xe9d9c3, 0xf2e4d0])),
      rh = rng.pick([0x5f6f88, 0x4f6a72, 0x7a6a78, 0xb5614c]),
      stone = rng.pick(STONE),
      n = clamp(b.floors, 2, 3),
      H = n * 4,
      bd = rng.f(10.5, 12),
      fy = clamp(D * 0.17, Math.max(8.5, S.need() + 1), 16),
      z1 = Z - fy,
      z0 = z1 - bd,
      wm = rng.pick([M.WIN_ARCH, M.WIN_DOUBLE, M.WIN_SCHOOL]);
    const o = {
        hex,
        m: { f: wm, b: wm, l: M.WIN_DOUBLE, r: M.WIN_DOUBLE },
        bay: 3.3,
        fh: 4,
        led: { sides: 'fb', d: 0.22, h: 0.3, hex: stone },
        pier: { sides: 'f', bay: 6.6, w: 0.5, d: 0.2, mat: M.BRICK },
      },
      xo = X - rng.f(3.4, 5),
      pv = clamp(W * 0.13, 8.5, 13),
      top = (axis, rise = 4.2) => ({
        top: { k: 'gable', rise, axis, hex: rh, mat: M.ROOF_SHINGLE, over: 0.5, gable: hex, gableMat: M.BRICK },
      });
    const v = S.vol(-xo + pv, z0, xo - pv, z1, H, { ...o, ...top('x') });
    for (const s of [-1, 1]) {
      const [a, c] = mir(s, xo - pv, xo),
        p = S.vol(a, z0 - 2, c, z1 + 1.8, H + 0.6, {
          ...o,
          pier: null,
          led: { ...o.led, sides: 'fblr' },
          bay: 3,
          ...top('z', pv * 0.42),
        });
      S.on(p, 'f', (mb, L, lod) => {
        if (!lod) windowGeo(mb, L / 2, H + 1.2, 0, 1.5, 1.5, { kind: 'round', sill: false });
      });
    }
    const tw = 8,
      th = H + rng.f(6, 8.5);
    clockTower(S, -tw / 2, z0 + 2, tw / 2, z1 + 1.6, th, hex, 'fb', rng.pick(['hip', 'frame', 'hip']), rh, {
      m: { f: M.WIN_ARCH, b: M.BRICK, l: M.BRICK, r: M.BRICK },
      bay: 2.6,
      fh: 4,
      g: { h: 4.6, m: M.BRICK },
    });
    const steps = 0;
    void steps;
    const pc = S.vol(-3.4, z1 + 1.6, 3.4, z1 + 4, 4.4, { hex: stone, m: M.STONE, edge: { kind: 'cornice', h: 0.7 } });
    S.entry(pc, 'f', 3.4, { w: 4.4, h: 3.4, depth: 1.6, accent: 0x8f6a4a, hex: 0x8f6a4a });
    S.on(v, 'b', (mb, L, lod) => {
      for (const t of [0.12, 0.34, 0.66, 0.88]) drain(mb, L * t, 0.1, H - 0.2, 0, { shoe: true, hex: 0x6f9a94 }, lod);
      door(mb, L * 0.22, 0, 0, 1.8, 2.3, { kind: 'double', hex: 0x8f6a4a, canopy: 1 }, lod);
    });
    const g = S.gate(0, 6, 'ramp');
    S.area('setts', -2.6, z1, 2.6, Z);
    for (const s of [-1, 1]) {
      const [a, c] = mir(s, 6.6, X - 2.4),
        f0 = z1 + 6,
        f1 = Z - Math.max(1.4, 0);
      if (f1 - f0 > 2)
        S.bed(a, f0, c, f1, { trees: Math.round((c - a) / 12), kind: rng.pick(['sakura', 'round']), h: [4.5, 6.5] });
      S.furn('nameWall', s * 5, Z - 0.9, 0, 2.8, 1.3, s > 0 ? '中学' : '学', stone);
    }
    void g;
    // yard behind
    const s = rng.chance(0.5) ? 1 : -1,
      by = z0 - 4,
      gw = clamp(W * 0.25, 15, 25),
      L = by + Z - 3,
      G = mir(s, X - 3 - gw, X - 3);
    if (L > 17) gym(S, G[0], by - clamp(L, 16, 30), G[1], by, { hex, k: 'gable', roof: rh, door: s > 0 ? 'l' : 'r' });
    const F = mir(s, -X + 5, X - 3 - gw - 3);
    if (L > 14)
      S.field(F[0], Math.max(-Z + 4.6, by - 60), F[1], by - 1, rng.weighted(['sand', 'track', 'turf'], [3, 5, 1]));
    S.pool(
      (x, z) => -z,
      [
        [11, 22],
        [9.5, 17],
        [7.5, 12.5],
      ],
    );
    S.ground = { kind: 'paving', hex: 0xe2d8c8 };
    S.shed(...mir(-s, X - 13, X - 5), by + 0.6 > z0 - 2.4 ? -Z + 1 : by + 0.6);
    S.row('blr', { step: 8, inset: 2.4, id: ['tree_zelkova', 'tree_ginkgo', 'tree_sakura'], s: 0.8 });
    yardLife(S, ['statue', 'bars', 'hoop', 'board', 'swings'], 4);
    S.scatter(8);
    S.fence = { kind: rng.pick(['brick', 'bars', 'brick']), h: 1.5, gate: 'bars', hex: undefined };
  },
});

arch({
  ...school,
  id: 'civic_school_stack',
  zh: '屋顶操场城市学校',
  w: [60, 130],
  d: [50, 108],
  floors: [4, 6],
  floorH: 3.7,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([0xf4f1ea, 0xe3e8ec, 0xe9ecee, 0xede7db])),
      acc = rng.pick(ACC),
      ac2 = rng.pick(ACC),
      s = rng.chance(0.5) ? 1 : -1,
      n = clamp(b.floors, 4, 6),
      aw = clamp(W * rng.f(0.36, 0.46), 24, 46),
      fr = Math.max(6, S.need() + 2.5),
      ad = Math.max(14, Math.min(clamp(D * rng.f(0.52, 0.66), 26, 52), D - fr - 14)),
      [ax0, ax1] = mir(s, X - 3 - aw, X - 3),
      az1 = Z - fr,
      az0 = az1 - ad,
      pH = 11.1,
      bd = 11,
      H = n * 3.7;
    const g = S.vol(ax0, az0, ax1, az1, pH, {
      hex: mixHex(hex, 0xb9c4cc, 0.3),
      m: { f: M.CURTAIN_GRID, b: M.WIN_SCHOOL, l: M.WIN_SCHOOL, r: M.WIN_SCHOOL },
      bay: 3.6,
      fh: 3.7,
      g: { h: 3.7, m: { f: M.STORE_GLASS, b: M.CONCRETE, l: M.WIN_SCHOOL, r: M.WIN_SCHOOL } },
      led: { sides: 'flr', d: 0.5, hex: acc },
      edge: { kind: 'plain', h: 0.5 },
      roof: 0x86c283,
    });
    const cz1 = az0 < -Z + 3.9 + bd ? az0 : -Z + 3 + bd /* touches the hall or stands well clear of it */,
      cz0 = cz1 - bd,
      main = S.vol(-X + 3, Math.max(-Z + 3, cz0), X - 3, cz1, H, {
        ...klass(hex, { m: { f: M.WIN_SCHOOL, b: M.WIN_SCHOOL, l: M.LOUVER, r: M.LOUVER } }),
        g: { h: 3.7, m: M.WIN_RIBBON, hex: mixHex(ac2, 0xffffff, 0.5) },
        led: { sides: 'fb', d: 0.5, hex: WHITE },
        clut: { density: 0.5, solar: true, garden: true },
        edge: { kind: 'rail', h: 1.1 },
      });
    if (az0 > cz1 + 0.5) {
      const c = mir(s, X - 3 - aw + 4, X - 3 - 4);
      S.vol(c[0], cz1, c[1], az0, pH - 0.5, { hex, m: M.CURTAIN_WARM, bay: 3, fh: 3.5, edge: { kind: 'curb' } });
    }
    const cols = [acc, ac2, rng.pick(ACC), 0xf2b33c].map((c) => mixHex(c, 0xffffff, 0.22)),
      q = rng.i(0, 3);
    S.on(
      main,
      'f',
      (mb, L, lod) => {
        const k = Math.round(L / 4);
        if (lod > 1) return;
        for (let i = 0; i < k; i++)
          for (let f = 1; f < n; f++)
            if ((i * 7 + f * 5 + q * 3) % 11 < 3) {
              const x = (L * (i + 0.5)) / k,
                y = f * 3.7;
              if (y < pH + 6 && Math.abs(x + main.x0 - (ax0 + ax1) / 2) < aw / 2 + 3) continue;
              mb.use(cols[(i + f) % 4], M.METAL_PANEL).box(
                x - 1.3,
                y + 0.25,
                0,
                x + 1.3,
                y + 1.05,
                lod ? 0.3 : 0.24,
                lod ? 'Z' : 'xXyYZ',
              );
            }
      },
      1,
    );
    S.add((mb, lod) => {
      const y = pH,
        e = 1,
        x0 = ax0 + e,
        x1 = ax1 - e,
        a = az0 + e,
        c = az1 - e,
        h = 5;
      net(
        mb,
        [
          [x0, c],
          [x1, c],
          [x1, a],
          [x0, a],
          [x0, c],
        ],
        y,
        h,
        lod,
        0x6f9a94,
      );
      if (lod) return;
      mb.use(0xf8f6f0, M.PLAIN);
      const X0 = x0 + 1.5,
        X1 = x1 - 1.5,
        A = a + 1.5,
        C = c - 1.5,
        Y = y + MARK,
        t = 0.08;
      mb.box(X0, Y, A, X1, Y, A + t, 'Y');
      mb.box(X0, Y, C - t, X1, Y, C, 'Y');
      mb.box(X0, Y, A + t, X0 + t, Y, C - t, 'Y');
      mb.box(X1 - t, Y, A + t, X1, Y, C - t, 'Y');
      const cz = (A + C) / 2,
        cx = (X0 + X1) / 2;
      mb.box(X0 + t, Y, cz - t, X1 - t, Y, cz, 'Y');
      for (const s2 of [-1, 1])
        at(mb, cx, y, s2 > 0 ? C - 0.3 : A + 0.3, s2 > 0 ? Math.PI : 0, () => FURN.hoop(mb, acc));
      ringFlat(mb, oval(cx, cz, 2, 2, 5), oval(cx, cz, 1.92, 1.92, 5), Y + 0.02);
    });
    const tx = s > 0 ? ax0 - 6 : ax1;
    S.vol(tx, Math.max(cz1, az0 + 3), tx + 6, Math.max(cz1, az0 + 3) + 8, Math.max(H - 3, pH + 5), {
      hex: mixHex(acc, 0xffffff, 0.3),
      m: { f: M.CURTAIN_GRID, l: M.PLASTER, r: M.PLASTER, b: M.PLASTER },
      bay: 2,
      fh: 3.7,
      edge: { kind: 'curb' },
    });
    S.on(S.V[S.V.length - 1], 'f', (mb, L, lod) => clock(mb, L / 2, Math.max(H - 3, pH + 5) - 1.9, 0, 1.3, lod), 1);
    S.entry(g, 'f', aw * 0.5, { w: 9, h: 3.4, depth: 3, accent: acc });
    S.on(g, 'f', (mb, L, lod) => {
      text(mb, '中学', L / 2, pH - 2.6, 0.02, 1.8, { hex: 0xf8f6f0 }, lod);
    });
    const F = mir(s, -X + 3.4, X - 3 - aw - 8),
      f0 = cz1 + 4;
    if (F[1] - F[0] > 14)
      S.field(F[0], f0, F[1], Z - Math.max(6, S.need() + 1), rng.pick(['turf', 'turf', 'track', 'sand']));
    schoolGate(S, -s * (X - W * 0.22), '中学');
    klassLife(S, main, {});
    S.pool(
      (x, z) => z,
      [
        [9.5, 17],
        [7.5, 12.5],
      ],
    );
    S.ground = { kind: 'paving', hex: 0xd9d7d0 };
    S.shed(-X + 3, -X + 12, Z - 4.4);
    S.row('f', { step: 7, inset: 2, id: ['tree_ginkgo', 'tree_zelkova'], s: 0.7 });
    yardLife(S, ['board', 'hoop', 'bars'], 3);
    S.scatter(8);
    S.fence = { kind: rng.pick(['metal', 'bars', 'mesh']), h: 1.8, gate: 'slide', open: 0 };
  },
});

arch({
  ...school,
  id: 'civic_school_wood',
  zh: '木构单元小学',
  w: [60, 130],
  d: [50, 108],
  floors: [1, 2],
  floorH: 3.8,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      wood = vary(rng, rng.pick(WOODS)),
      hex = rng.chance(0.5) ? wood : vary(rng, rng.pick([0xf4f1ea, 0xf2e4d0, 0xede7db])),
      rh = rng.pick([0x5f6f88, 0x6f9a94, 0x7f93a8, 0xb5614c, 0x9dbfa2]),
      s = rng.chance(0.5) ? 1 : -1,
      n = clamp(Math.round((W - 10) / 26), 2, 4),
      H = 3.8 * clamp(b.floors, 1, 2),
      kind = rng.pick(['gable', 'lean', 'gable', 'saw']);
    const cz0 = -Z + 3,
      cw = 5,
      fl = clamp(D * rng.f(0.3, 0.38), 15, 34),
      bw = 9.6,
      pitch = (W - 8) / n,
      _ = S.vol(-X + 4, cz0, X - 4, cz0 + cw, 3.5, {
        hex: wood,
        m: { f: M.WIN_RIBBON, b: M.WIN_SCHOOL, l: M.WOOD, r: M.WOOD },
        bay: 3,
        fh: 3.5,
        low: true,
        roof: rng.pick(FLAT),
        edge: { kind: 'curb' },
      });
    for (let i = 0; i < n; i++) {
      const cx = -X + 4 + pitch * (i + 0.5),
        h = H - (i === n >> 1 ? 0 : (i % 2) * 0.6) + i * 0.02,
        l = fl * rng.f(0.86, 1.05),
        gm = i === (s > 0 ? n - 1 : 0) && pitch > 19,
        w = gm ? Math.min(pitch - 4, 20) : bw;
      if (gm) {
        gym(S, cx - w / 2, cz0 + cw, cx + w / 2, cz0 + cw + l + 6, {
          hex,
          h: 7.6,
          k: rng.pick(['gable', 'barrel']),
          roof: rh,
          door: 'f',
        });
        continue;
      }
      const v = S.vol(cx - w / 2, cz0 + cw, cx + w / 2, cz0 + cw + l, h, {
        hex,
        m: { f: hex === wood ? M.WOOD : M.WIN_SCHOOL, b: M.WOOD, l: M.WIN_SCHOOL, r: M.WIN_SCHOOL },
        bay: 4,
        fh: 3.8,
        led: { sides: 'lr', d: 0.9, h: 0.14, hex: mixHex(wood, 0x8f6a4a, 0.3), from: 3.8 },
        top: {
          k: kind,
          rise: kind === 'gable' ? 2.9 : 2,
          axis: kind === 'saw' ? 'z' : 'z',
          hex: rh,
          mat: M.ROOF_METAL,
          over: 0.8,
          high: i % 2 ? 'l' : 'r',
        },
      });
      S.on(v, 'f', (mb, L, lod) => {
        if (lod) return;
        for (const x of [0.22, 0.78]) windowGeo(mb, L * x, 0.9, 0, 2, 1.5, { kind: 'grid', hex: WHITE });
        door(mb, L / 2, 0, 0, 1.5, 2.2, { kind: 'double', hex: 0x8f6a4a, canopy: 1.3 });
        if (h > 6) windowGeo(mb, L / 2, 4.9, 0, 3.4, 1.6, { kind: 'grid', hex: WHITE });
      });
      S.claim(cx - 1.6, v.z1, cx + 1.6, v.z1 + 1.6);
      if (i < n - 1)
        S.bed(
          cx + w / 2 + 1.6,
          cz0 + cw + 1.6,
          cx + pitch - w / 2 - 1.6 - (pitch > 19 && i === n - 2 && s > 0 ? 5.4 : 0),
          cz0 + cw + l * 0.75,
          { trees: 2, kind: rng.pick(['round', 'sakura']), h: [3.5, 5] },
        );
    }
    const y1 = cz0 + cw + fl * 1.05 + 7.4,
      ex = -s * (X - 13),
      hall = S.vol(ex - 8, Math.min(y1 - 1, Z - 14), ex + 8, Math.min(y1 + 9, Z - 4.5), 4.6, {
        hex: wood,
        m: { f: M.STORE_GLASS, b: M.WIN_RIBBON, l: M.WOOD, r: M.WOOD },
        bay: 2,
        fh: 4.6,
        low: true,
        top: { k: 'hip', rise: 3.2, hex: rh, mat: M.ROOF_METAL, over: 1 },
      });
    S.add((mb, lod) => {
      if (lod > 1) return;
      const cz = (hall.z0 + hall.z1) / 2,
        y = hall.y1 + 1.6;
      mb.use(WHITE, M.PLASTER).box(ex - 1.3, y, cz - 1.3, ex + 1.3, y + 3.6, cz + 1.3, 'xXzZ');
      mb.use(rh, M.ROOF_METAL).cyl(ex, y + 3.6, cz, 2.3, 1.7, 4, {
        r1: 0.04,
        capBottom: true,
        a0: Math.PI / 4,
        a1: Math.PI / 4 + TAU,
      });
      for (const a of [0, Math.PI]) at(mb, ex, 0, cz, a, () => clock(mb, 0, y + 2.3, 1.3, 0.85, lod));
    });
    S.entry(hall, 'f', 8, { w: 6, h: 3, depth: 2, accent: wood, hex: 0x8f6a4a });
    {
      const f = hall.z0 - 0.3,
        k = cz0 + cw + fl * 1.05;
      S.walk(ex - 1.6, k + 0.6, ex + 1.6, f - 0.4, { wood: true, hex: rh, h: 2.6 });
    }
    const F = mir(s, -X + 24, X - 4);
    if (Z - 6 - y1 > 12) S.field(F[0], y1, F[1], Z - 6, rng.pick(['sand', 'track', 'track']));
    schoolGate(S, ex + (s > 0 ? 12 : -12) * 0.6, '小学');
    S.pool(
      (x, z) => z,
      [
        [11, 22],
        [9.5, 17],
        [7.5, 12.5],
      ],
    );
    S.ground = { kind: 'grass' };
    S.area('paving', ex - 9, hall.z1, ex + 9, Z);
    S.area('paving', -X + 3, y1 - 3.6, X - 3, y1 - 0.4);
    yardLife(S, ['slide', 'jungle', 'sandbox', 'swings', 'dome', 'post_clock', 'statue'], 6);
    S.shed(-X + 2, -X + 9, Z - 4.4);
    S.row('fblr', {
      step: 8,
      inset: 2.2,
      id: ['tree_sakura', 'tree_zelkova', 'tree_sakura', 'tree_round_s'],
      s: 0.78,
      pit: false,
    });
    S.scatter(12, ['tree_sakura', 'tree_zelkova', 'tree_round_s'], 0.7);
    S.fence = { kind: rng.pick(['hedge', 'wood', 'metal']), h: 1.3, gate: 'slats' };
  },
});

// ================================================================================================ kindergartens
const kita = { use: 'kindergarten', zones: ANY, int: [0, 1], fac: FAR.HOUSE };
arch({
  ...kita,
  id: 'civic_kita_ring',
  zh: '环形屋顶幼儿园',
  w: [22, 45],
  d: [22, 45],
  floors: [1, 2],
  floorH: 3.5,
  plan(S, b, rng) {
    const { X, Z } = S,
      hex = vary(rng, rng.pick([0xf4f1ea, 0xf2e4d0, 0xf7e6b8, 0xcfe6d6])),
      acc = rng.pick(ACC),
      ac2 = rng.pick(ACC),
      two = b.floors > 1 && Math.min(X, Z) > 13,
      h = two ? 6.6 : 3.4,
      rd = Math.max(S.need(), 0),
      hx = X - 1.6,
      hz = Math.min(Z - 1.6, (2 * Z - 3 - rd) / 2),
      cz = -Z + 1.6 + hz,
      t = clamp(Math.min(hx, hz) * 0.42, 4.2, 6.5),
      gap = rng.f(0.5, 0.72),
      roof = rng.pick([0xd9b98a, 0x9dcf76, 0xc3ccd2, 0xe2a77a]),
      slide = rng.chance(0.7),
      tree = rng.pick(['tree_zelkova', 'tree_sakura']);
    S.F = {
      color: hex,
      roof,
      boxes: [
        [0, cz - hz + t / 2, hx * 1.6, t, 0, h],
        [-hx + t / 2, cz, t, hz * 1.4, 0, h],
        [hx - t / 2, cz, t, hz * 1.4, 0, h],
      ],
    };
    S.claim(-hx, cz - hz, hx, cz + hz);
    S.gate(0, 3, 'ramp');
    S.area('paving', -1.6, cz + hz * 0.5, 1.6, Z);
    S.add((mb, lod, r) => {
      const n = lod > 1 ? 8 : lod ? 16 : 40,
        a0 = HALF + gap,
        a1 = HALF + TAU - gap,
        P = (a, k, e = 0) => {
          const p = 2.6,
            c = Math.cos(a),
            s = Math.sin(a),
            q = (Math.abs(c) ** p + Math.abs(s) ** p) ** (-1 / p);
          return [c * q * (hx - k * t + e), cz + s * q * (hz - k * t + e)];
        },
        A = Array.from({ length: n + 1 }, (_, i) => a0 + ((a1 - a0) * i) / n),
        y0 = lod > 1 ? -b.drop : 0,
        o = lod ? 0 : 0.55,
        sl = 0.35;
      for (let i = 0; i < n; i++) {
        const p = P(A[i], 0),
          q = P(A[i + 1], 0),
          u = P(A[i], 1),
          v = P(A[i + 1], 1),
          L = Math.hypot(p[0] - q[0], p[1] - q[1]),
          l = Math.hypot(u[0] - v[0], u[1] - v[1]),
          g = i % 4;
        mb.facade(
          q[0],
          q[1],
          p[0],
          p[1],
          y0,
          h,
          g === 0 ? (M.PLASTER === 0 ? 40 : M.WIN_SMALL) : two ? M.WIN_PUNCHED : M.WIN_PUNCHED,
          Math.max(1, L),
          3.4,
          g === 0 ? mixHex(acc, 0xffffff, 0.3) : hex,
        );
        mb.facade(u[0], u[1], v[0], v[1], y0, h, M.STORE_GLASS, Math.max(0.8, l), 3.4, mixHex(hex, 0xffffff, 0.3));
      }
      const O = A.map((a) => P(a, 0, o)),
        I = A.map((a) => P(a, 1, -o)),
        up = (y, dn) => {
          for (let i = 0; i < n; i++) {
            const q = [
              [O[i][0], y, O[i][1]],
              [I[i][0], y, I[i][1]],
              [I[i + 1][0], y, I[i + 1][1]],
              [O[i + 1][0], y, O[i + 1][1]],
            ];
            mb.quad(...(dn ? q.reverse() : q));
          }
        };
      mb.use(roof, M.WOOD);
      if (roof === 0x9dcf76) mb.use(roof, M.GRASS);
      up(h + (lod ? 0 : sl));
      const E = [
        [P(a0, 0), P(a0, 1)],
        [P(a1, 1), P(a1, 0)],
      ];
      for (const [u, v] of E)
        mb.facade(u[0], u[1], v[0], v[1], y0, h, M.WIN_ARCH, 2.4, 3.4, mixHex(ac2, 0xffffff, 0.35));
      if (lod) return;
      mb.use(WHITE, M.PLASTER);
      up(h, true);
      for (let i = 0; i < n; i++) {
        mb.quad(
          [O[i + 1][0], h, O[i + 1][1]],
          [O[i][0], h, O[i][1]],
          [O[i][0], h + sl, O[i][1]],
          [O[i + 1][0], h + sl, O[i + 1][1]],
        );
        mb.quad(
          [I[i][0], h, I[i][1]],
          [I[i + 1][0], h, I[i + 1][1]],
          [I[i + 1][0], h + sl, I[i + 1][1]],
          [I[i][0], h + sl, I[i][1]],
        );
      }
      for (const [u, v] of [
        [O[0], I[0]],
        [I[n], O[n]],
      ])
        mb.quad([u[0], h, u[1]], [v[0], h, v[1]], [v[0], h + sl, v[1]], [u[0], h + sl, u[1]]);
      const R = (L) => L.filter((_, i) => i % 2 === 0),
        y = h + sl;
      railing(mb, R(A.map((a) => P(a, 0, o - 0.12))).reverse(), y, { kind: 'pipe', h: 1.1, hex: WHITE }, lod);
      railing(mb, R(A.map((a) => P(a, 1, -o + 0.12))), y, { kind: 'pipe', h: 1.1, hex: WHITE }, lod);
      mb.use(0xc79a6c, M.WOOD);
      for (let i = 1; i < n; i += 2) {
        const p = P(A[i], 1, -o + 0.2);
        mb.cyl(p[0], 0, p[1], 0.09, h, 6, { cap: false });
      }
      for (const k of [0.3, 0.55, 0.75]) {
        const p = P(lerp(a0, a1, k), 0.5);
        mb.use(acc, M.PLAIN).cyl(p[0], y, p[1], 0.7, 0.7, 10, { r1: 0.5 });
      }
      if (slide) {
        const p = P(a0 + 0.35, 1, -o),
          c = [p[0] * 0.55, cz + (p[1] - cz) * 0.35];
        mb.use(ac2, M.PLAIN);
        beam(mb, [p[0], y, p[1]], [c[0], 0.25, c[1]], 0.9, 0.08);
        beam(mb, [p[0], y + 0.12, p[1]], [c[0], 0.37, c[1]], 1.0, 0.03);
      }
      text(mb, '+', 1e3, 0, 0, 0.1, {}, 1);
      void r;
    });
    const ix = hx - t,
      iz = hz - t;
    S.area('sand', -ix * 0.8, cz - iz * 0.75, ix * 0.8, cz + iz * 0.75);
    const sd = rng.i(1, 999);
    S.add((mb, lod) => {
      if (lod > 1) return;
      prop(mb, tree, -ix * 0.35, 0, cz - iz * 0.35, 1, Math.min(0.75, iz * 0.12), sd);
      if (lod) return;
      at(mb, ix * 0.45, 0, cz - iz * 0.4, 0.4, () => FURN.sandbox(mb));
      if (iz > 6) at(mb, ix * 0.35, 0, cz + iz * 0.45, 2, () => FURN.slide(mb, acc));
      else at(mb, 0, 0, cz + iz * 0.3, 0, () => FURN.dome(mb, mixHex(acc, 0xffffff, 0.4)));
    });
    S.ground = { kind: 'grass' };
    S.small('bicycle_parked', -4, Z - 1, 0, 0.7, 1.8);
    S.small('bicycle_parked', -4.8, Z - 1, 0, 0.7, 1.8);
    S.furn('board', 4.6, Z - 0.9, 0, 2.6, 0.7);
    S.row('fblr', { step: 6, inset: 1.6, id: ['tree_sakura', 'tree_round_s'], s: 0.5, pit: false });
    S.fence = {
      kind: rng.pick(['picket', 'picket', 'pipe', 'hedge']),
      h: 1,
      gate: 'bars',
      hex: rng.pick([0xf4f2ea, mixHex(acc, 0xffffff, 0.3), undefined]),
    };
  },
});
arch({
  ...kita,
  id: 'civic_kita_houses',
  zh: '彩色小屋幼儿园',
  w: [22, 45],
  d: [22, 45],
  floors: [1, 2],
  floorH: 3.4,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      n = clamp(Math.round((W - 3) / rng.f(6.4, 8)), 3, 6),
      w = (W - 3.4) / n,
      dep = clamp(D * 0.4, 8, 14),
      z0 = -Z + 1.8,
      cols = [0xf7e6b8, 0xf6d9d2, 0xcfe6d6, 0xcfe0f2, 0xf3cfae, 0xe4d8ee, 0xf4f1ea],
      k = rng.i(0, 6),
      rf = [0xb5614c, 0x5f6f88, 0x6f9a94, 0xef8a4a, 0x3f9a78, 0x5b6fb5],
      acc = rng.pick(ACC),
      ends = rng.chance(0.5),
      s = rng.chance(0.5) ? 1 : -1,
      tower = rng.i(0, n - 1);
    let door0 = null;
    for (let i = 0; i < n; i++) {
      const x0 = -X + 1.7 + i * w,
        two = b.floors > 1 && (i + k) % 3 !== 0,
        h = (two ? 6.2 : 3.3) + ((i * 37) % 5) * 0.12,
        wing = ends && i === (s > 0 ? 0 : n - 1) && D > 28,
        zf = z0 + dep - ((i + k) % 2) * 1.1 + (wing ? 6 : 0),
        hx = vary(rng, cols[(i + k) % 7], 0.03),
        v = S.vol(x0, z0 + ((i * 13) % 3) * 0.3, x0 + w, zf, h, {
          hex: hx,
          m: { f: M.PLASTER, b: M.WIN_DOUBLE, l: M.WIN_DOUBLE, r: M.WIN_DOUBLE },
          bay: 2.8,
          fh: 3.1,
          top: {
            k: 'gable',
            rise: w * rng.f(0.38, 0.52),
            axis: 'z',
            hex: rf[(i + k) % 6],
            mat: rng.pick([M.ROOF_METAL, M.ROOF_SHINGLE]),
            over: 0.28,
          },
        });
      if (i === n >> 1) door0 = v;
      S.on(
        v,
        'f',
        (mb, L, lod) => {
          const c = mixHex(rf[(i + k + 2) % 6], 0xffffff, 0.15);
          if (lod) {
            pane(mb, L * 0.16, 0.6, L * 0.84, 2.4, 0.1);
            if (two) pane(mb, L * 0.25, 4, L * 0.75, 5.2, 0.1);
            return;
          }
          if (i === n >> 1)
            door(mb, L / 2, 0, 0, 1.9, 2.2, { kind: 'double', hex: c, canopy: 1.5, canopyHex: c, lamp: true });
          else windowGeo(mb, L / 2, 0.35, 0, L * 0.62, 1.95, { kind: 'sliding', hex: WHITE, trim: c });
          if (two)
            windowGeo(mb, L / 2, 4, 0, L * 0.45, 1.3, { kind: 'grid', hex: WHITE, trim: c, flowers: i % 2 === 0 });
          windowGeo(mb, L / 2, h + 0.35, 0, 0.9, 0.9, { kind: 'round', sill: false, hex: c });
        },
        1,
      );
      if (i === tower)
        S.add((mb, lod) => {
          if (lod > 1) return;
          const x = x0 + w / 2,
            z = zf - 3,
            y = h + 1.4;
          mb.use(WHITE, M.PLASTER).cbox(x, y, z, 1.8, 3.4, 1.8, 'xXzZ');
          mb.use(rf[(i + k + 1) % 6], M.ROOF_SHINGLE).cyl(x, y + 3.4, z, 1.7, 2.2, 4, {
            r1: 0.03,
            capBottom: true,
            a0: Math.PI / 4,
            a1: Math.PI / 4 + TAU,
          });
          at(mb, x, 0, z, 0, () => clock(mb, 0, y + 2.4, 0.9, 0.62, lod, acc));
        });
    }
    const g = -s * X * 0.45;
    S.gate(g, 3.4, 'ramp');
    S.area('paving', g - 1.7, z0 + dep, g + 1.7, Z);
    S.area('wood', -X + 1.6, z0 + dep - 1.5, X - 1.6, z0 + dep + 1.8);
    S.claim(-X, z0 + dep, X, z0 + dep + 2);
    S.ground = { kind: rng.pick(['sand', 'grass']) };
    void door0;
    S.furn('nameWall', clamp(g + s * 3.4, -X + 2, X - 2), Z - 1.1, 0, 2.7, 1.4, '文', mixHex(acc, 0xffffff, 0.5), acc);
    S.fit(5, 2.6, (x, z) => z) &&
      (() => {
        const c = S.C[S.C.length - 1],
          x = (c[0] + c[2]) / 2,
          z = (c[1] + c[3]) / 2,
          sd = rng.i(1, 99);
        S.area('asphalt', c[0], c[1], c[2], c[3]);
        S.add((mb, lod) => {
          if (lod < 2) prop(mb, 'car_minivan', x, 0, z, HALF, 1, sd);
        });
      })();
    if (rng.chance(0.55)) S.pool((x, z) => Math.abs(x) - z * 0.2, [[5.4, 8.5]], 0);
    yardLife(S, ['slide', 'sandbox', 'swings', 'dome', 'jungle', 'post_clock'], 5);
    S.add((mb, lod) => {
      if (lod) return;
      const y = 4.4;
      for (let i = 0; i < 2; i++) {
        const z = z0 + dep + 2.2 + i * 2.6;
        for (let j = 0; j < 16; j++) {
          const t = (j + 0.5) / 16,
            x = lerp(-X + 2, X - 2, t),
            yy = y - Math.sin(t * Math.PI) * 0.9;
          mb.use(ACC[(j + i * 3) % 8], M.PLAIN);
          const a = [x - 0.2, yy, z],
            c = [x + 0.2, yy, z],
            d = [x, yy - 0.38, z];
          mb.tri(c, a, d);
          mb.tri(a, c, d);
        }
      }
      for (const x of [-X + 2, X - 2]) {
        mb.use(STEEL, M.PLAIN);
        rod(mb, x, 0, 4.5, z0 + dep + 2.2);
        rod(mb, x, 0, 4.5, z0 + dep + 4.8);
      }
    });
    S.small('bicycle_parked', g - s * 3, Z - 1.4, 0, 0.7, 1.8);
    S.small('bicycle_parked', g - s * 3.8, Z - 1.4, 0, 0.7, 1.8);
    S.row('flr', { step: 6, inset: 1.8, id: ['tree_sakura', 'tree_round_s'], s: 0.55 });
    S.scatter(4, ['tree_sakura', 'tree_round_s'], 0.55);
    S.fence = { kind: rng.pick(['picket', 'metal', 'hedge', 'picket']), h: 1.1, gate: 'bars', hex: undefined };
  },
});

// ================================================================================================ clinics and hospitals
const CLIN = [60, 61, 67, 73, 77],
  MEDC = [0x3f9a78, 0x2f7fc9, 0xe5522f, 0x35a3a8];
const clinic = { use: 'clinic', zones: ANY, int: [0, 1], fac: FAR.PUNCHED };
arch({
  ...clinic,
  id: 'civic_clinic_box',
  zh: '街角诊所',
  w: [12, 30],
  d: [14, 30],
  floors: [1, 4],
  floorH: 3.4,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([0xf4f1ea, 0xe3e8ec, 0xf2e4d0, 0xdce6e2, 0xf6d9d2])),
      acc = rng.pick(MEDC),
      n = clamp(b.floors, 1, 4),
      H = 3.6 + (n - 1) * 3.4,
      up = S.H > 0.3,
      side = W >= 20 && rng.chance(0.7),
      s = rng.chance(0.5) ? 1 : -1,
      fr = up ? Math.max(S.need('steps') + 1.6, 3) : !side && D > 18.5 ? 7 : 3,
      bays = side ? 6.6 : 0;
    const [x0, x1] = mir(s, -X + 1.2, X - 1.2 - bays),
      z0 = -Z + 1.2,
      z1 = Z - fr,
      round = rng.chance(0.5),
      v = S.vol(x0, z0, x1, z1, H, {
        hex,
        m: { f: rng.pick([M.WIN_RIBBON, M.WIN_PUNCHED, M.WIN_DOUBLE]), b: M.WIN_SMALL, l: M.WIN_SMALL, r: M.WIN_SMALL },
        bay: 3,
        fh: 3.4,
        g: {
          h: 3.6,
          m: { f: M.STORE_GLASS, b: M.PLASTER, l: M.WIN_SMALL, r: M.WIN_SMALL },
          hex: mixHex(hex, rng.chance(0.5) ? acc : 0xb9c4cc, 0.25),
        },
        led: { sides: 'f', d: 0.35, hex: acc, h: 0.22 },
        clut: { density: 0.6, home: true, big: false },
        edge: { kind: rng.pick(['coping', 'rail', 'plain']), h: 0.9 },
      });
    if (round)
      S.drum(s > 0 ? x1 - 1.9 : x0 + 1.9, z1 - 1.1, 2.6, H + (n > 1 ? 1.2 : 2), {
        hex: mixHex(acc, 0xffffff, 0.5),
        m: M.CURTAIN_GRID,
        bay: 1.4,
        fh: 3.4,
        seg: 16,
        roof: rng.pick(['flat', 'cone']),
        rh: 1.8,
        rhex: acc,
        over: 0.2,
      });
    const L = x1 - x0,
      ex = s > 0 ? L * 0.3 : L * 0.7;
    S.entry(v, 'f', ex, { w: Math.min(3.4, L * 0.4), h: 3, depth: 1.5, accent: acc });
    const slot = rng.pick(CLIN),
      sx = s > 0 ? L * 0.3 : L * 0.7,
      sw = Math.min(L * 0.42, 4);
    S.on(
      v,
      'f',
      (mb, l, lod, r) => {
        if (n > 1) fasciaSign(mb, sx, 3.85, 0.0, sw, sw / 4, { slot, hex: WHITE, d: 0.42 }, r, lod);
      },
      1,
    );
    S.on(
      v,
      s > 0 ? 'l' : 'r',
      (mb, l, lod) => {
        cross(mb, s > 0 ? l - 1.2 : 1.2, H - 1.1, 0, 1.3, acc, lod);
      },
      1,
    );
    S.on(v, 'b', (mb, l, lod, r) => {
      drain(mb, 0.5, 0.1, H - 0.2, 0, { shoe: true }, lod);
      acColumn(mb, l - 1.1, 0, 0.6, n, 3.4, { side: 1 }, r, lod);
      door(mb, l * 0.4, 0, 0, 0.95, 2.1, { kind: 'metal' }, lod);
    });
    const gx = s > 0 ? x0 + ex : x0 + ex;
    if (up) S.gate(gx, 2.2, 'steps');
    else {
      S.claim(gx - 1.4, z1, gx + 1.4, Z);
      if (side) {
        const [a, c] = mir(s, X - 0.6 - 5.3, X - 0.6);
        S.area('asphalt', a, -Z, c, Z);
        const k = Math.floor((D - 7) / 2.5);
        S.claim(a, -Z, c, Z);
        S.add((mb, lod, r) =>
          at(mb, s > 0 ? c - 0.1 : a + 0.1, 0, -Z + 1 + (k * 2.5) / 2, s > 0 ? -HALF : HALF, () =>
            parkedCars(mb, (-k * 2.5) / 2, (k * 2.5) / 2, 0, 0, { fill: 0.6 }, r, lod),
          ),
        );
      } else if (fr > 6) {
        const [a, c] = mir(s, -X + 0.6, X - 0.6);
        if (gx + 1.5 < c - 2.6) S.cars(Math.max(a, gx + 1.5), c, z1 + 1.4, 1);
        if (gx - 1.5 > a + 2.6) {
          const w = Math.floor((gx - 1.5 - a) / 2.5) * 2.5;
          S.cars(gx - 1.5 - w, gx - 1.5, z1 + 1.4, 1);
        }
      }
    }
    S.bed(x0 + 0.2, z1 + 0.6, gx - 1.8, z1 + 1.3, { hedge: true });
    S.bed(gx + 1.8, z1 + 0.6, x1 - 0.2, z1 + 1.3, { hedge: true });
    S.small('bicycle_parked', gx + 2, Z - 1.1, 0, 0.7, 1.8);
    S.row(s > 0 ? 'l' : 'r', { step: 9, inset: 0.0 + 1.2, s: 0.4, id: 'tree_round_s' });
    S.fence = { kind: rng.pick(['metal', 'block', 'hedge']), h: 1.1, sides: 'rbl', hex: undefined };
  },
});
arch({
  ...clinic,
  id: 'civic_clinic_house',
  zh: '带花园的家庭诊所',
  w: [12, 30],
  d: [14, 30],
  floors: [1, 2],
  floorH: 3.2,
  fac: FAR.HOUSE,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([0xf4f1ea, 0xf2e4d0, 0xf6d9d2, 0xcfe6d6, 0xcfe0f2])),
      acc = rng.pick(MEDC),
      rh = rng.pick(TILE),
      H = clamp(b.floors, 1, 2) * 3.2,
      s = rng.chance(0.5) ? 1 : -1,
      up = S.H > 0.3,
      fr = Math.max(up ? S.need('steps') + 2 : 0, D > 20 ? 6.8 : 3.4),
      z1 = Z - fr,
      z0 = Math.max(-Z + 1.6, z1 - 13),
      w = Math.min(W - 3.4, 17),
      c0 = s * (X - 1.7 - w / 2),
      split = rng.f(0.42, 0.6),
      xm = c0 - w / 2 + w * split,
      wood = rng.chance(0.4),
      rk = rng.pick(['gable', 'gable', 'hip']);
    const a = S.vol(c0 - w / 2, z0, xm, z1, H, {
        hex,
        m: { f: M.PLASTER, b: M.WIN_DOUBLE, l: M.WIN_DOUBLE, r: M.WIN_DOUBLE },
        bay: 2.8,
        fh: 3.2,
        top: { k: 'gable', rise: w * split * 0.42, axis: 'z', hex: rh, over: 0.45 },
      }),
      c = S.vol(xm, z0 + 1.2, c0 + w / 2, z1 - 1.6, Math.max(3.2, H - 0.7), {
        hex: wood ? 0xc79a6c : mixHex(hex, acc, 0.12),
        m: { f: wood ? M.WOOD : M.PLASTER, b: M.WIN_SMALL, l: M.WIN_SMALL, r: M.WIN_DOUBLE },
        bay: 2.8,
        fh: 3.2,
        top: { k: rk, rise: 2.1, axis: 'x', hex: rh, over: 0.45 },
      });
    S.on(
      a,
      'f',
      (mb, L, lod) => {
        windowGeo(mb, L / 2, 0.5, 0, L * 0.6, 1.9, { kind: 'grid', hex: WHITE }, lod);
        if (H > 5) windowGeo(mb, L / 2, 4, 0, L * 0.4, 1.3, { kind: 'casement', hex: WHITE, flowers: true }, lod);
        cross(mb, L / 2, H + 0.6, 0, 1.1, acc, lod);
      },
      1,
    );
    S.entry(c, 'f', (c.x1 - c.x0) * 0.5, { kind: 'house', w: 1.6, depth: 1.5 });
    if (H > 5)
      S.on(
        c,
        'f',
        (mb, L, lod) => {
          windowGeo(mb, L * 0.3, 3.5 + 0.2, 0, 1.2, 1.2, { kind: 'sliding' }, lod);
          windowGeo(mb, L * 0.7, 3.5 + 0.2, 0, 1.2, 1.2, { kind: 'sliding' }, lod);
        },
        1,
      );
    else
      S.on(
        c,
        'f',
        (mb, L, lod) => {
          if (L > 6) for (const k of [0.13, 0.87]) windowGeo(mb, L * k, 0.9, 0, 1, 1.2, { kind: 'sliding' }, lod);
        },
        1,
      );
    const gx = (c.x0 + c.x1) / 2,
      slot = rng.pick(CLIN);
    if (up) S.gate(gx, 1.8, 'steps');
    else S.claim(gx - 0.9, c.z1, gx + 0.9, Z);
    S.area('brick', gx - 0.9, c.z1, gx + 0.9, Z);
    if (!up && fr > 6) {
      const q = s > 0 ? [-X + 0.7, gx - 1.2] : [gx + 1.2, X - 0.7],
        k = Math.floor((q[1] - q[0]) / 2.5);
      if (k > 0) S.cars(s > 0 ? q[0] : q[1] - k * 2.5, s > 0 ? q[0] + k * 2.5 : q[1], Z - 5.5, 1, { lines: true });
    }
    const px = clamp(gx - s * 1.9, -X + 1.3, X - 1.3);
    if (S.free(px - 0.9, Z - 1.3, px + 0.9, Z - 0.5)) {
      S.claim(px - 0.9, Z - 1.3, px + 0.9, Z - 0.5);
      S.add((mb, lod, r) => {
        if (!lod)
          at(mb, px, 0, Z - 0.9, 0, () => {
            mb.use(0xb98a5e, M.WOOD);
            for (const k of [-0.75, 0.75]) mb.cbox(k, 0, 0, 0.1, 1.9, 0.1);
            fasciaSign(mb, 0, 1.2, 0.06, 1.4, 0.35, { slot, hex: WHITE, d: 0.06 }, r, 0);
          });
      });
    }
    S.bed(a.x0 + 0.2, a.z1 + 0.6, a.x1 - 1.2, a.z1 + 1.5, {});
    S.ground = { kind: 'grass' };
    S.row('bl', { step: 6, inset: 1.5, id: ['tree_sakura', 'tree_round_s'], s: 0.42, pit: false });
    S.scatter(6, ['tree_round_s', 'tree_sakura'], 0.45, { x0: -X + 1.8, x1: X - 1.8, z0: -Z + 1.8, z1: Z - 1.8 });
    S.toy('sandbox', 4.4, 4.4, (x, z) => z);
    S.fence = { kind: rng.pick(['hedge', 'picket', 'metal', 'brick']), h: 1, sides: 'rbl', hex: undefined };
  },
});
/** Ambulance bay on the side of a hospital, red letters and canopy; x = wall, s = side. */
function ambulanceBay(S, x, s, z0, acc) {
  const w = 7.5,
    [a, c] = s > 0 ? [x, x + w] : [x - w, x],
    z1 = z0 + 8;
  if (!S.free(a + (s > 0 ? 0.6 : 0), z0, c - (s > 0 ? 0 : 0.6), z1)) return;
  S.claim(a, z0, c, z1);
  S.add((mb, lod) => {
    if (lod > 1) return;
    mb.use(0xf6f4ee, M.METAL_PANEL).box(
      s > 0 ? a : a + 0.4,
      4,
      z0,
      s > 0 ? c - 0.4 : c,
      4.5,
      z1,
      s > 0 ? 'XyYzZ' : 'xyYzZ',
    );
    if (lod) return;
    mb.use(STEEL, M.PLAIN);
    for (const z of [z0 + 0.6, z1 - 0.6]) mb.cyl(s > 0 ? c - 0.9 : a + 0.9, 0, z, 0.16, 4, 8, { cap: false });
    mb.use(RED, M.PLAIN);
    const o = s > 0 ? c - 0.4 : a + 0.4;
    at(mb, o, 0, (z0 + z1) / 2, s * HALF, () => {
      mb.box(-3.6, 4.08, 0.04, 3.6, 4.42, 0.04, 'Z');
    });
    at(mb, (a + c) / 2, 0, z1, 0, () => text(mb, 'ER', 0, 4.65, -0.4, 0.9, { hex: RED, glow: true }));
    at(mb, x, 0, (z0 + z1) / 2, s * HALF, () => door(mb, 0, 0, 0, 3, 2.6, { kind: 'double', hex: 0x7f93a8 }));
  });
  S.car('ambulance', s > 0 ? a + 4.4 : c - 4.4, (z0 + z1) / 2, rngYaw(S));
  void acc;
}
const rngYaw = (S) => (S.r.chance(0.5) ? 0 : Math.PI);
const hospital = { use: 'hospital', zones: ANY, int: [0, 1], fac: FAR.RIBBON };
const HOSP = arch({
  ...hospital,
  id: 'civic_hospital_tower',
  zh: '综合医院高层病房楼',
  w: [50, 110],
  d: [45, 90],
  floors: [6, 14],
  floorH: 3.9,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([0xf4f1ea, 0xe3e8ec, 0xede7db, 0xdce6e2, 0xf2e4d0])),
      acc = rng.pick(MEDC),
      s = rng.chance(0.5) ? 1 : -1,
      fr = clamp(D * 0.27, 13.5, 21),
      pf = D > 60 && rng.chance(0.5) ? 3 : 2,
      pH = pf * 4.2,
      n = clamp(b.floors, 6, 14),
      H = pH + (n - pf) * 3.9,
      sm = 9,
      [px0, px1] = mir(s, -X + 3.4, X - sm),
      pz0 = -Z + 3.4,
      pz1 = Z - fr,
      wm = rng.pick([M.WIN_RIBBON, M.WIN_PUNCHED, M.WIN_HOTEL, M.WIN_DOUBLE]),
      base = mixHex(hex, rng.chance(0.4) ? 0xd98b66 : 0xb9c4cc, 0.35);
    const p = S.vol(px0, pz0, px1, pz1, pH, {
        hex: base,
        m: { f: M.WIN_RIBBON, b: M.WIN_PUNCHED, l: M.WIN_PUNCHED, r: M.WIN_PUNCHED },
        bay: 4,
        fh: 4.2,
        g: { h: 4.2, m: { f: M.STORE_GLASS, b: M.WIN_SMALL, l: M.WIN_PUNCHED, r: M.WIN_PUNCHED } },
        led: { sides: 'flr', d: 0.4, h: 0.3, hex: WHITE },
        clut: { density: 0.45, garden: rng.chance(0.6), max: 12 },
        edge: { kind: 'coping', h: 1 },
      }),
      pw = px1 - px0,
      pd = pz1 - pz0,
      kind = pd > 34 ? rng.pick(['cross', 'bar', 'twin']) : 'bar',
      t = clamp(pd * 0.5, 13, 18),
      o = {
        hex,
        y0: pH,
        m: { f: wm, b: wm, l: M.WIN_PUNCHED, r: M.WIN_PUNCHED },
        bay: 3.4,
        fh: 3.9,
        led: rng.chance(0.6) ? { sides: 'fb', d: 0.35, h: 0.2, hex: WHITE } : null,
        pier: rng.chance(0.4) ? { sides: 'f', d: 0.25, bay: 6.8 } : null,
        clut: { density: 0.55 },
        edge: { kind: 'coping', h: 1.1 },
      };
    let T;
    if (kind === 'cross') {
      const zc = lerp(pz0 + t / 2 + 6, pz1 - t / 2 - 4, 0.5),
        xc = (px0 + px1) / 2;
      T = S.vol(px0 + 4, zc - t / 2, px1 - 4, zc + t / 2, H, o);
      S.vol(xc - t / 2, pz0 + 1.6, xc + t / 2, pz1 - 1.8, H - 3.9 * rng.i(1, 2), {
        ...o,
        m: { f: M.WIN_PUNCHED, b: M.WIN_PUNCHED, l: wm, r: wm },
        led: null,
        pier: null,
      });
    } else if (kind === 'twin') {
      T = S.vol(px0 + 3, pz0 + 2, px1 - 3 - pw * 0.12, pz0 + 2 + 13, H, o);
      S.vol(px0 + 3 + pw * 0.16, pz1 - 14.6, px1 - 3, pz1 - 1.6, H - 3.9 * 2, o);
      S.vol((px0 + px1) / 2 - 4, pz0 + 15, (px0 + px1) / 2 + 4, pz1 - 14.6, H + 2.4, {
        ...o,
        m: M.PLASTER,
        led: null,
        pier: null,
        hex: mixHex(acc, 0xffffff, 0.55),
        clut: null,
      });
    } else {
      const [a, c] = mir(s, -pw / 2 + 3, pw / 2 - 3 - pw * rng.f(0, 0.2)).map((v) => v + (px0 + px1) / 2);
      T = S.vol(a, pz0 + 2 + (pd - t) * 0.3, c, pz0 + 2 + (pd - t) * 0.3 + t, H, o);
      const cx = lerp(a, c, rng.f(0.35, 0.65));
      S.vol(cx - 4, T.z0 + 2, cx + 4, T.z1 + 1.6, H + 4, {
        ...o,
        m: { f: M.CURTAIN_GRID, b: M.PLASTER, l: M.PLASTER, r: M.PLASTER },
        bay: 2,
        led: null,
        pier: null,
        hex: mixHex(acc, 0xffffff, 0.5),
        clut: null,
        edge: { kind: 'curb' },
      });
    }
    const heli = rng.chance(0.7),
      hs = Math.min(15, T.z1 - T.z0 - 0.6),
      ta = s > 0 ? T.x0 : T.x1,
      hx = ta + (ta < 0 ? 1 : -1) * (hs / 2 + 0.6),
      hz = (T.z0 + T.z1) / 2;
    if (heli && kind !== 'cross') {
      T.clut = { density: 0.5, avoid: [{ x0: hx - hs / 2 - 0.5, z0: T.z0, x1: hx + hs / 2 + 0.5, z1: T.z1 }] };
      S.add((mb, lod) => helipad(mb, hx, hz, H, { s: hs, h: 2.6 }, lod));
    }
    const L = T.x1 - T.x0;
    S.on(T, 'f', (mb, l, lod) => {
      const x = ta < 0 ? 3.2 : l - 3.2;
      if (lod) return;
      mb.use(WHITE, M.PLASTER).box(x - 2, H - 4.3, 0, x + 2, H - 0.4, 0.5, 'xXyYZ');
      cross(mb, x, H - 2.35, 0.5, 2.8, acc, 0);
    });
    S.on(T, s > 0 ? 'l' : 'r', (mb, l, lod) => {
      if (l > 10) {
        if (lod < 1) mb.use(WHITE, M.PLASTER).box(l / 2 - 1.6, H - 9.4, 0, l / 2 + 1.6, H - 0.9, 0.4, 'xXyYZ');
        text(mb, '医院', l / 2, H - 4, 0.4, 2.4, { vert: true, hex: acc, glow: true }, lod);
      }
    });
    void L;
    const ex = clamp(-s * W * 0.1, px0 + 10, px1 - 10),
      can = 10.5;
    S.entry(p, 'f', ex - px0, { w: 12, h: 3.7, depth: 0.8, accent: acc });
    S.claim(ex - 11, pz1, ex + 11, pz1 + can + 0.3);
    S.add((mb, lod) => {
      if (lod > 1) return;
      mb.use(WHITE, M.METAL_PANEL).box(ex - 10, 4.4, pz1, ex + 10, 5, pz1 + can, 'xXyYZ');
      if (lod) return;
      mb.use(0xd3dade, M.PLAIN);
      for (const x of [-8.6, 0, 8.6])
        for (const z of [2.4, can - 0.8]) mb.cyl(ex + x, 0, pz1 + z, 0.24, 4.4, 10, { cap: false });
      at(mb, ex, 0, pz1 + can, 0, () => text(mb, 'HOSPITAL', 0, 5.12, -0.5, 1.15, { hex: acc, glow: true }));
      mb.use(0xfff0cc, M.EMISSIVE, 110);
      for (const x of [-5, 0, 5]) mb.box(ex + x - 0.8, 4.38, pz1 + 5, ex + x + 0.8, 4.38, pz1 + 5.3, 'y');
    });
    S.car('taxi', ex - 4, pz1 + 6.4, HALF);
    if (rng.chance(0.6)) S.car('car_minivan', ex + 4.5, pz1 + 6.4, HALF);
    const rz = pz1 + 4;
    S.area('asphalt', -X + 3, rz, X - 3, rz + 5.4);
    S.claim(-X + 3, rz, X - 3, rz + 5.4);
    ambulanceBay(S, s > 0 ? px1 : px0, s, pz1 - 17, acc);
    {
      const [a, c] = mir(s, X - sm + 0.8, X - 1);
      S.area('asphalt', a, -Z + 3, c, rz + 0);
    }
    S.gate(-X + 8, 6, 'ramp');
    S.gate(X - 8, 6, 'ramp');
    for (const g of [-X + 8, X - 8]) S.area('asphalt', g - 3, rz + 5, g + 3, Z);
    S.furn('nameWall', -X + 14.5, Z - 1.4, 0, 2.8, 1.4, '医院', WHITE, acc);
    S.flags(X - 16, Z - 1.8, 2, 8);
    {
      const f0 = pz1 + can + 0.7,
        m = clamp(ex + s * 12, -X + 17, X - 19),
        park = fr > 16.6;
      for (const [a, c] of [
        [-X + 17, m - 0.6],
        [m + 0.6, X - 19],
      ]) {
        if (c - a < 4) continue;
        const far = Math.min(Math.abs(a - ex), Math.abs(c - ex)) > 10.8;
        if (park && far) {
          const k = Math.floor((c - a) / 2.5) * 2.5;
          S.cars(a, a + k, rz + 10.7, -1);
          S.bed(a, rz + 11.4, c, Z - 0.8, { trees: Math.round((c - a) / 6), h: [3.6, 5.4] });
        } else S.bed(a, f0, c, Z - 0.8, { trees: Math.round((c - a) / 6), h: [3.6, 5.4] });
      }
      S.small('bus_stop', ex - 13, Z - 1.1, 0, 2.6, 0.8);
    }
    S.on(p, 'b', (mb, l, lod) => {
      for (let i = 1; i < l / 9; i++) drain(mb, i * 9, 0.1, pH - 0.2, 0, {}, lod);
      door(mb, l * 0.24, 0, 0, 1.8, 2.3, { kind: 'metal' }, lod);
    });
    const [ga, gb] = mir(s, X - sm + 2.4, X - 2.4);
    void ga;
    S.fit(Math.min(4.6, gb - ga), 7, (x, z) => -z) &&
      (() => {
        const q = S.C[S.C.length - 1];
        S.add((mb, lod) => {
          if (lod > 1) return;
          mb.use(0xf6f4ee, M.PLAIN).cyl((q[0] + q[2]) / 2, 0.3, (q[1] + q[3]) / 2, 1.2, 5.5, lod ? 8 : 14);
          if (!lod) mb.use(acc, M.PLAIN).cyl((q[0] + q[2]) / 2, 4.2, (q[1] + q[3]) / 2, 1.23, 0.5, 14, { cap: false });
          mb.use(0xcdd2d2, M.CONCRETE).box(q[0], 0, q[1], q[2], 0.3, q[3], 'xXYzZ');
        });
      })();
    S.row('blr', { step: 9, inset: 1.6, id: ['tree_zelkova', 'tree_camphor', 'tree_round_s'], s: 0.5 });
    S.scatter(6);
    S.fence = { kind: 'hedge', h: 1, sides: 'rbl' };
  },
});
twin(HOSP, 'civic_medical_centre', { CIVIC: 0.12 }, { int: [0.3, 1], w: [50, 130], d: [45, 110] });
arch({
  ...hospital,
  id: 'civic_hospital_comb',
  zh: '梳形老医院',
  w: [50, 110],
  d: [45, 90],
  floors: [3, 6],
  floorH: 3.8,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([0xf2e4d0, 0xe9d9c3, 0xd98b66, 0xf4f1ea, 0xdce6e2])),
      acc = rng.pick(MEDC),
      n = clamp(b.floors, 3, 6),
      H = n * 3.8,
      fr = clamp(D * 0.22, 11, 18),
      bd = 12.5,
      z1 = Z - fr,
      z0 = z1 - bd,
      xo = X - 3.6,
      k = W > 84 ? 3 : 2,
      ww = 10.5,
      wl = z0 + Z - 4,
      rail = rng.pick(['pipe', 'bars', 'glass']),
      pitched = rng.chance(0.45),
      rh = rng.pick(TILE),
      wm = rng.pick([M.WIN_DOUBLE, M.WIN_PUNCHED, M.WIN_SCHOOL]),
      top = (axis) =>
        pitched
          ? { top: { k: 'hip', rise: 3, axis, hex: rh, over: 0.6 } }
          : { clut: { density: 0.5 }, edge: { kind: 'cornice', h: 1 } };
    const v = S.vol(-xo, z0, xo, z1, H, {
        hex,
        m: { f: wm, b: wm, l: M.WIN_DOUBLE, r: M.WIN_DOUBLE },
        bay: 3.2,
        fh: 3.8,
        led: { sides: 'f', d: 0.3, h: 0.22, hex: WHITE },
        ...top('x'),
      }),
      tw = 13,
      tH = H + 3.9,
      c = S.vol(-tw / 2, z0 + 1.4, tw / 2, z1 + 2, tH, {
        hex: mixHex(hex, 0xffffff, 0.35),
        m: { f: M.WIN_RIBBON, b: M.PLASTER, l: M.PLASTER, r: M.PLASTER },
        bay: 3.2,
        fh: 3.8,
        g: { h: 3.8, m: { f: M.STORE_GLASS, b: M.PLASTER, l: M.PLASTER, r: M.PLASTER } },
        edge: { kind: 'crown', h: 1.1 },
        clut: { density: 0.4 },
      });
    void v;
    for (let i = 0; i < k; i++) {
      const cx = lerp(-xo + ww / 2, xo - ww / 2, k > 1 ? i / (k - 1) : 0.5),
        h = H - 3.8 * (n > 3 ? 1 + (i % 2) : 0) - 0.4,
        w = S.vol(cx - ww / 2, -Z + 4 + (i % 2) * 2, cx + ww / 2, z0, h, {
          hex: mixHex(hex, 0xffffff, 0.15 * (i % 2)),
          m: { f: M.PLASTER, b: M.WIN_DOUBLE, l: wm, r: wm },
          bay: 3.2,
          fh: 3.8,
          ...top('z'),
        });
      S.on(w, 'b', (mb, L, lod) => {
        if (lod) return;
        for (let f = 1; f < Math.round(h / 3.8); f++) {
          mb.use(WHITE, M.PLASTER).box(0.6, f * 3.8 - 0.18, 0, L - 0.6, f * 3.8, 1.7, 'xXyYZ');
          railing(
            mb,
            [
              [0.66, 0],
              [0.66, 1.62],
              [L - 0.66, 1.62],
              [L - 0.66, 0],
            ],
            f * 3.8,
            { kind: rail, h: 1.1 },
            lod,
          );
        }
      });
    }
    for (let i = 0; i < k - 1; i++) {
      const a = lerp(-xo + ww / 2, xo - ww / 2, i / (k - 1)) + ww / 2 + 2,
        c2 = lerp(-xo + ww / 2, xo - ww / 2, (i + 1) / (k - 1)) - ww / 2 - 2,
        zc = z0 - wl * 0.45;
      S.area('grass', a, -Z + 4, c2, z0 - 2);
      if (i || rng.chance(0.6)) S.furn('fountain', (a + c2) / 2, zc, 0, 5.6, 5.6, 2.4);
      S.scatter(9, ['tree_sakura', 'tree_round_s', 'tree_camphor'], 0.6, {
        x0: a + 1,
        x1: c2 - 1,
        z0: -Z + 5,
        z1: z0 - 3.4,
      });
    }
    S.entry(c, 'f', tw / 2, { w: 7, h: 3.4, depth: 4, accent: acc });
    S.on(
      c,
      'f',
      (mb, L, lod) => {
        cross(mb, L / 2, tH + 0.95 - 0.1, 0.03, 1.6, acc, lod);
        text(mb, 'HOSPITAL', L / 2, tH - 1.2, 0.02, 0.85, { hex: acc, glow: true }, lod);
      },
      1,
    );
    const s = rng.chance(0.5) ? 1 : -1;
    S.gate(-s * 0, 7, 'ramp');
    S.area('asphalt', -3.4, z1 + 3, 3.4, Z);
    S.area('asphalt', -xo, z1 + 6.6 - 0.2, xo, z1 + 6.6 + 3.8);
    for (const q of [-1, 1]) {
      const [a, e] = mir(q, 7.4, X - 4),
        m = Math.floor((e - a) / 2.5) * 2.5;
      if (fr > 15.5) S.cars(q > 0 ? a : e - m, q > 0 ? a + m : e, z1 + 1.2, 1);
      S.bed(a, Math.max(z1 + 11, Z - 4), e, Z - 0.8, {
        trees: Math.round((e - a) / 7),
        kind: rng.pick(['round', 'sakura']),
        h: [3.6, 5],
      });
    }
    S.car('ambulance', s * 6.5, z1 + 5.2 + 3.2, HALF);
    if (rng.chance(0.6)) {
      const q = S.fit(1.9, 1.9, (x, z) => -z - Math.abs(x) * 0.2);
      if (q)
        S.add((mb, lod) => {
          if (lod < 2) {
            mb.use(0xc98468, M.BRICK).cyl((q.x0 + q.x1) / 2, 0, (q.z0 + q.z1) / 2, 0.9, H + 6, lod ? 7 : 12, {
              r1: 0.6,
            });
          }
        });
    }
    S.shed(-X + 1.4, -X + 3.2, 0);
    S.flags(8.4 * s, z1 + 4.4, 2, 9);
    S.row('blr', { step: 8, inset: 1.9, id: ['tree_zelkova', 'tree_sakura', 'tree_camphor'], s: 0.55 });
    S.fence = { kind: rng.pick(['hedge', 'bars', 'brick']), h: 1.2, sides: 'rbl' };
  },
});

// ================================================================================================ fire and police
const FD = 4.3;
arch({
  use: 'fire',
  zones: ANY,
  int: [0, 1],
  fac: FAR.RIBBON,
  id: 'civic_fire_modern',
  zh: '消防署',
  w: [18, 40],
  d: [20, 40],
  floors: [2, 5],
  floorH: 3.8,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([0xf4f1ea, 0xe3e8ec, 0xede7db, 0xd98b66, 0xcfdce8])),
      s = rng.chance(0.5) ? 1 : -1,
      n = clamp(b.floors, 2, 5),
      oh = 4.9,
      H = oh + (n - 1) * 3.8,
      ow = clamp(W * 0.26, 5.4, 9),
      k = clamp(Math.floor((W - 3 - ow) / 4.9), 2, 5),
      gw = k * 4.9,
      fr = Math.max(clamp(D * 0.3, 6, 10.5), S.need() + 1),
      z1 = Z - fr,
      z0 = Math.max(-Z + 2.75, z1 - 19) /* the escape stair behind the hall needs 2.4 m in front of the fence */,
      tot = gw + ow,
      g0 = s > 0 ? -tot / 2 : -tot / 2 + ow,
      red = rng.pick([0xe5522f, 0xd9482e, 0xc8403a]),
      doors = rng.pick([red, 0xf6f4ee, 0xd3dade]);
    const gh = n > 3 && rng.chance(0.5) ? H - 3.8 : H,
      m = rng.pick([M.WIN_RIBBON, M.WIN_PUNCHED, M.WIN_SCHOOL]),
      g = S.vol(g0, z0, g0 + gw, z1, gh, {
        hex,
        m: { f: m, b: M.WIN_PUNCHED, l: M.WIN_SMALL, r: M.WIN_SMALL },
        bay: 3.2,
        fh: 3.8,
        g: {
          h: oh,
          m: { f: M.CONCRETE, b: M.PLASTER, l: M.WIN_SMALL, r: M.WIN_SMALL },
          hex: mixHex(hex, 0xffffff, 0.3),
        },
        led: { sides: 'f', d: 0.9, h: 0.35, hex: red },
        clut: { density: 0.5 },
        edge: { kind: 'rail', h: 1.1 },
      }),
      ox = s > 0 ? g0 + gw : g0 - ow,
      o = S.vol(ox, z0 + 1.2, ox + ow, z1 + 1.2, gh + (gh < H ? 3.8 : 0.9), {
        hex: rng.chance(0.5) ? mixHex(red, 0xffffff, 0.1) : mixHex(hex, 0xb9c4cc, 0.4),
        m: { f: M.CURTAIN_GRID, b: M.WIN_SMALL, l: M.WIN_PUNCHED, r: M.WIN_PUNCHED },
        bay: 2,
        fh: 3.8,
        clut: { density: 0.4 },
        edge: { kind: 'coping' },
      });
    const open = Array.from({ length: k }, () => (rng.chance(0.3) ? 0.9 : 0));
    S.on(
      g,
      'f',
      (mb, L, lod) => {
        for (let i = 0; i < k; i++)
          rollerDoor(mb, i * 4.9 + 0.45, i * 4.9 + 4.45, 0, 0, FD, { hex: doors, open: open[i] }, lod);
      },
      1,
    );
    S.entry(o, 'f', ow / 2, { w: Math.min(4, ow - 1.4), h: 3.2, depth: 1.8, accent: red });
    S.on(o, 'f', (mb, L, lod) => {
      star(mb, L / 2, o.y1 - 1.6, 0.05, 1.0, 0xf2c33c, lod);
    });
    S.on(g, 'f', (mb, L, lod) =>
      text(mb, 'FIRE 119', L / 2, oh + 0.35 + 0, 0.86, 0.95, { hex: lum(hex) < 185 ? WHITE : red, glow: true }, lod),
    );
    const tw = 3.4,
      tH = Math.max(H + 5, 15) + rng.f(0, 3),
      tx = clamp(s > 0 ? g0 + 2.4 : g0 + gw - 2.4 - tw, -X + 1.5, X - 1.5 - tw),
      tz = Math.max(-Z + 1, z0 - tw),
      lat = rng.chance(0.35);
    if (z0 - tw > -Z + 0.8) {
      S.vol(tx, z0 - tw, tx + tw, z0, tH, {
        hex: mixHex(hex, 0xffffff, 0.3),
        m: { f: M.PLASTER, b: M.WIN_LOFT, l: M.PLASTER, r: M.PLASTER },
        bay: 1.7,
        fh: 3.4,
        edge: { kind: 'rail', h: 1 },
      });
    } else
      S.vol(tx, z0 + 3, tx + tw, z0 + 3 + tw, tH, {
        hex: mixHex(hex, 0xffffff, 0.3),
        m: { f: M.WIN_LOFT, b: M.PLASTER, l: M.PLASTER, r: M.PLASTER },
        bay: 1.7,
        fh: 3.4,
        edge: { kind: 'rail', h: 1 },
      });
    void lat;
    void tz;
    const T = S.V[S.V.length - 1];
    S.add((mb, lod) => {
      if (lod > 1) return;
      mb.use(red, M.PLASTER);
      const q = { x0: T.x0, x1: T.x1, z0: T.z0, z1: T.z1 },
        e = 0.1,
        y = tH - 2.2;
      mb.box(q.x0 - e, y, q.z0 - (q.z0 < z0 ? e : e), q.x1 + e, y + 1.2, q.z1 + e, 'xXyYzZ');
      if (lod) return;
      const x = (q.x0 + q.x1) / 2,
        z = (q.z0 + q.z1) / 2;
      mb.use(RED, M.PLAIN).cyl(x, tH, z, 0.09, 6, 6, { r1: 0.03 });
      mb.use(RED, M.EMISSIVE, 160).sphere(x, tH + 6.05, z, 0.14, 6, 5);
      for (const a of [3.6, 4.6]) mb.box(x - 0.7, tH + a, z - 0.02, x + 0.7, tH + a + 0.04, z + 0.02);
    });
    const gx = g0 + gw / 2;
    S.gate(clamp(gx, -X + gw / 2 + 0.7, X - gw / 2 - 0.7), Math.min(gw, W - 2), 'ramp');
    S.claim(g0, z1, g0 + gw, Z);
    S.area('asphalt', g0 - 0.4, z1, g0 + gw + 0.4, Z);
    const lines = Array.from({ length: k }, () => rng.i(0, 5));
    if (S.H < 0.3 && fr > 8.6) {
      const i = rng.i(0, k - 1);
      if (open[i]) S.car('firetruck', g0 + i * 4.9 + 2.45, z1 + fr * 0.52, 0);
      else S.car('ambulance', g0 + i * 4.9 + 2.45, z1 + 4, 0);
    }
    void lines;
    S.add((mb, lod) => {
      if (lod) return;
      mb.use(0xf2c33c, M.PLAIN);
      for (let i = 0; i <= k; i++) {
        const x = g0 + i * 4.9;
        mb.box(
          clamp(x - 0.08, g0, g0 + gw - 0.16),
          MARK,
          z1 + 0.6,
          clamp(x + 0.08, g0 + 0.16, g0 + gw),
          MARK,
          z1 + Math.max(2, fr - S.need() - 1),
          'Y',
        );
      }
    });
    S.flags(ox + ow / 2, z1 + 1.2 + 3.4, 2, 7);
    S.on(
      g,
      'b',
      (mb, L, lod) => {
        if (L > 8)
          exteriorStair(
            mb,
            s > 0 ? L * 0.06 : L * 0.94 - 5,
            0,
            0,
            Math.max(1, n - 1),
            3.8,
            { hex: STEEL, fine: 1 },
            lod,
          );
      },
      1,
    );
    S.claim(g0, z0 - 2.6, g0 + gw, z0);
    if (z0 + Z > 12) S.park([8, 6, 4, 3], (x, z) => -z);
    S.shed(ox + 0.4, ox + ow - 0.4, Z - 2.6);
    S.toy('bars', 6.4, 1.8, (x, z) => -z, red);
    S.small('vending_machine', ox + (s > 0 ? ow - 0.8 : 0.8), z1 + 1.8, 0, 1.1, 0.8);
    S.row('blr', { step: 7, inset: 1.5, id: ['tree_zelkova', 'tree_round_s'], s: 0.45 });
    S.ground = { kind: 'concrete' };
    S.fence = { kind: rng.pick(['mesh', 'metal', 'block']), h: 1.5, sides: 'rbl' };
  },
});
arch({
  use: 'fire',
  zones: ANY,
  int: [0, 1],
  fac: FAR.HOUSE,
  id: 'civic_fire_brick',
  zh: '红砖望楼消防署',
  w: [18, 40],
  d: [20, 40],
  floors: [2, 3],
  floorH: 4,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([...BRICK, 0xf2e4d0])),
      stone = rng.pick(STONE),
      rh = rng.pick(TILE),
      s = rng.chance(0.5) ? 1 : -1,
      H = 5 + (clamp(b.floors, 2, 3) - 1) * 3.8,
      tw = 5,
      k = clamp(Math.floor((W - 3 - tw) / 5), 2, 5),
      gw = k * 5,
      fr = Math.max(clamp(D * 0.28, 5.6, 10), S.need() + 1),
      z1 = Z - fr,
      z0 = Math.max(-Z + 1.8, z1 - 16),
      tot = gw + tw,
      g0 = s > 0 ? -tot / 2 : -tot / 2 + tw,
      red = rng.pick([0xe5522f, 0xb5413a, 0x3f7a5a]),
      hip = rng.chance(0.5);
    const g = S.vol(g0, z0, g0 + gw, z1, H, {
        hex,
        m: { f: M.WIN_ARCH, b: M.WIN_DOUBLE, l: M.WIN_DOUBLE, r: M.WIN_DOUBLE },
        bay: 2.5,
        fh: 3.8,
        g: { h: 5, m: { f: M.BRICK, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL } },
        led: { sides: 'f', d: 0.24, h: 0.35, hex: stone },
        top: {
          k: hip ? 'hip' : 'gable',
          rise: clamp((z1 - z0) * 0.26, 2.6, 4.4),
          axis: 'x',
          hex: rh,
          over: 0.5,
          gable: hex,
          gableMat: M.BRICK,
        },
      }),
      tx = s > 0 ? g0 + gw : g0 - tw,
      tH = H + rng.f(8, 11),
      T = S.vol(tx, z1 - tw - 0.8, tx + tw, z1 + 0.8, tH, {
        hex,
        m: { f: M.WIN_ARCH, b: M.BRICK, l: M.BRICK, r: M.BRICK },
        bay: 2.6,
        fh: 4,
        g: { h: 4, m: M.BRICK },
        edge: { kind: 'cornice', h: 1, hex: stone, mat: M.STONE },
      });
    S.on(
      g,
      'f',
      (mb, L, lod) => {
        for (let i = 0; i < k; i++) {
          const c = i * 5 + 2.5;
          if (lod) {
            mb.use(red, M.WOOD).box(c - 1.9, 0, 0.1, c + 1.9, 4, 0.1, 'Z');
            continue;
          }
          mb.use(stone, M.STONE);
          for (const q of [-1, 1]) mb.box(c + (q < 0 ? -2.25 : 1.9), 0, 0, c + (q < 0 ? -1.9 : 2.25), 3.2, 0.2, 'xXZ');
          const P = (r, a) => [c + Math.cos(a) * r, 3.2 + Math.sin(a) * r * 0.55];
          for (let j = 0; j < 8; j++) {
            const a = (j / 8) * Math.PI,
              e = ((j + 1) / 8) * Math.PI,
              [p, q, u, v] = [P(1.9, a), P(2.25, a), P(2.25, e), P(1.9, e)];
            mb.quad([...p, 0.2], [...q, 0.2], [...u, 0.2], [...v, 0.2]);
            mb.quad([...q, 0], [...u, 0], [...u, 0.2], [...q, 0.2]);
          }
          mb.use(red, M.WOOD).box(c - 1.9, 0, 0.05, c + 1.9, 3.2, 0.05, 'Z');
          const n0 = mb.nv;
          void n0;
          for (let j = 0; j < 8; j++) {
            const p = P(1.9, (j / 8) * Math.PI),
              q = P(1.9, ((j + 1) / 8) * Math.PI);
            mb.tri([c, 3.2, 0.05], [...p, 0.05], [...q, 0.05]);
          }
          for (const x of [-0.95, 0.95])
            sash(mb, c + x - 0.75, 1.9, c + x + 0.75, 3.05, 0.11, { nx: 3, ny: 2, hex: WHITE });
          mb.use(mixHex(red, 0x3a4660, 0.4), M.PLAIN).box(c - 0.02, 0.05, 0.075, c + 0.02, 1.85, 0.075, 'Z');
        }
        text(mb, 'FIRE STATION', L / 2, 4.92 - 0.0, 0.2, 0.62, { hex: hex === 0xf2e4d0 ? red : stone }, 1);
      },
      1,
    );
    S.on(
      T,
      'f',
      (mb, L, lod) => {
        door(mb, L / 2, 0, 0, 1.3, 2.4, { kind: 'panel', hex: red, canopy: 1, lamp: true }, lod);
        text(mb, '119', L / 2, 4.5, 0.02, 1.1, { hex: stone }, lod);
        clock(mb, L / 2, tH - 1.7, 0, 1, lod);
      },
      1,
    );
    S.claim(tx, z1, tx + tw, z1 + 2);
    S.add((mb, lod) => {
      if (lod > 1) {
        mb.use(rh, M.ROOF_SHINGLE).cyl(tx + tw / 2, tH, T.z1 - (T.z1 - T.z0) / 2, 2.6, 5, 4, {
          r1: 0.05,
          a0: Math.PI / 4,
          a1: Math.PI / 4 + TAU,
        });
        return;
      }
      const x = tx + tw / 2,
        z = (T.z0 + T.z1) / 2;
      mb.use(stone, M.STONE);
      for (const i of [-1, 1]) for (const j of [-1, 1]) mb.cbox(x + i * 1.7, tH, z + j * 1.7, 0.4, 3.2, 0.4, 'xXzZ');
      mb.use(rh, M.ROOF_SHINGLE).cyl(x, tH + 3.2, z, 3.3, 3, lod ? 4 : 4, {
        r1: 0.05,
        capBottom: true,
        a0: Math.PI / 4,
        a1: Math.PI / 4 + TAU,
      });
      if (lod) return;
      mb.use(0xc79a4a, M.PLAIN).cyl(x, tH + 1.7, z, 0.6, 0.9, 10, { r1: 0.28 });
      mb.use(STEEL, M.PLAIN);
      rod(mb, x, tH + 6, tH + 8, z, 0.03);
    });
    S.gate(g0 + gw / 2, Math.min(gw, W - 1.6), 'ramp');
    S.claim(g0, z1, g0 + gw, Z);
    S.area('setts', g0, z1, g0 + gw, Z);
    if (S.H < 0.3 && fr > 9.4) S.car('firetruck', g0 + 2.5, z1 + fr * 0.52, 0);
    S.on(g, 'b', (mb, L, lod, r) => {
      drain(mb, 0.6, 0.1, H - 0.4, 0, { shoe: true, hex: 0x6f9a94 }, lod);
      door(mb, L * 0.5, 0, 0, 1, 2.1, { kind: 'metal' }, lod);
      void r;
    });
    if (z0 + Z > 12.4) S.park([6, 4, 3], (x, z) => -z);
    S.flags(tx + tw / 2, Z - 1.3, 1, 7);
    S.furn('statue', tx + tw / 2 - s * 0.0, Z - 2.8, 0, 1.6, 1.6);
    S.toy('bars', 6.4, 1.8, (x, z) => -z, 0x8b99a8);
    S.row('blr', { step: 7, inset: 1.5, id: ['tree_round_s', 'tree_zelkova', 'tree_sakura'], s: 0.45 });
    S.ground = { kind: 'paving', hex: 0xd3d3cc };
    S.fence = { kind: rng.pick(['brick', 'bars']), h: 1.3, sides: 'rbl' };
  },
});
const POL = 0x3d5fa8;
const KOBAN = arch({
  use: 'police',
  zones: ANY,
  int: [0, 1],
  fac: FAR.HOUSE,
  id: 'civic_police_box',
  zh: '交番派出所',
  w: [12, 28],
  d: [14, 30],
  floors: [1, 2],
  floorH: 3.2,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([0xf4f1ea, 0xede7db, 0xe9d9c3, 0xd98b66, 0xdce6e2])),
      rk = rng.pick(['pyramid', 'gable', 'lean', 'round', 'flat']),
      n = clamp(b.floors, 1, 2),
      H = n * 3.2 + 0.3,
      up = S.H > 0.3,
      fr = up ? S.need('steps') + 1.8 : rng.f(2.6, 3.6),
      w = clamp(W * 0.52, 5.6, 9),
      dep = clamp(D * 0.36, 5, 8),
      s = rng.chance(0.5) ? 1 : -1,
      cx = s * (X - 1.2 - w / 2),
      z1 = Z - fr,
      z0 = z1 - dep,
      rh = rng.pick([POL, ...TILE]),
      x0 = cx - w / 2,
      x1 = cx + w / 2;
    const v = S.vol(x0, z0, x1, z1, H, {
      hex,
      m: { f: M.PLASTER, b: M.PLASTER, l: M.WIN_SMALL, r: M.WIN_SMALL },
      bay: 2.8,
      fh: 3.2,
      ...(rk === 'pyramid'
        ? { top: { k: 'hip', rise: 3, hex: rh, over: 0.7 } }
        : rk === 'gable'
          ? { top: { k: 'gable', rise: 2.4, axis: rng.pick(['x', 'z']), hex: rh, over: 0.6 } }
          : rk === 'lean'
            ? { top: { k: 'lean', rise: 1.6, high: rng.pick(['b', 'f']), hex: rh, over: 0.6 } }
            : {
                edge: { kind: 'coping', h: 0.8, hex: rk === 'flat' ? POL : hex },
                clut: { density: 0.4, big: false, home: true },
              }),
    });
    if (rk === 'round')
      S.drum(s > 0 ? x0 + 1.7 : x1 - 1.7, z1 - 0.9, 2.3, H + 1.6, {
        hex: mixHex(hex, 0xffffff, 0.4),
        m: M.CURTAIN_GRID,
        roof: 'cone',
        rh: 1.8,
        rhex: rh,
        seg: 14,
        bay: 1.3,
        fh: 3.2,
        over: 0.3,
      });
    const dx = rk === 'round' ? (s > 0 ? w * 0.68 : w * 0.32) : w / 2;
    S.on(v, 'f', (mb, L, lod) => {
      if (lod) {
        pane(mb, dx - 1.6, 0.1, dx + 1.6, 2.4, 0.1);
        return;
      }
      sash(mb, dx - 0.9, 0.05, dx + 0.9, 2.3, 0.09, { nx: 2, hex: 0x55657e });
      if (rk !== 'round') {
        windowGeo(mb, L * 0.16, 0.8, 0, Math.min(1.5, L * 0.2), 1.4, { kind: 'fixed' });
        windowGeo(mb, L * 0.84, 0.8, 0, Math.min(1.5, L * 0.2), 1.4, { kind: 'fixed' });
      }
      mb.use(0xf6f4ee, M.PLASTER).box(dx - 1.9, 2.62, 0, dx + 1.9, 2.8, 1.35, 'xXyZ');
      mb.use(POL, M.PLAIN).box(dx - 1.9, 2.8, 0, dx + 1.9, 3.35, 1.35, 'xXYZ');
      text(mb, 'KOBAN', dx, 2.9, 1.32, 0.36, { hex: 0xf6f4ee, glow: true });
      mb.use(RED, M.EMISSIVE, 170).sphere(dx, 2.42, 1.0, 0.16, 8, 6);
      star(mb, dx, 3.35 + 0.22, 1.12, 0.3);
      if (n > 1) for (const k of [0.25, 0.75]) windowGeo(mb, L * k, 4.35, 0, 1.4, 1.2, { kind: 'sliding' });
    });
    S.on(v, 'b', (mb, L, lod) => {
      if (lod) return;
      windowGeo(mb, L * 0.3, 1.1, 0, 1.3, 1.1, { kind: 'sliding', grille: true }, lod);
      door(mb, L * 0.75, 0, 0, 0.9, 2, { kind: 'flat' }, lod);
      acUnit(mb, L * 0.52, 0.05, 0, { foot: true }, lod);
    });
    if (up) S.gate(x0 + dx, 2, 'steps');
    S.claim(x0 + dx - 1.2, z1, x0 + dx + 1.2, Z);
    if (D > 21) {
      const hz1 = z0 - 3.2,
        hz0 = Math.max(-Z + 1.4, hz1 - 8),
        hw = Math.min(W - 3, 10);
      if (hz1 - hz0 > 4.5)
        S.vol(-hw / 2, hz0, hw / 2, hz1, 5.8, {
          hex: mixHex(hex, 0xf2e4d0, 0.5),
          m: { f: M.WIN_DOUBLE, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL },
          bay: 2.8,
          fh: 2.9,
          top: { k: 'gable', rise: 2, axis: 'x', hex: rng.pick(TILE), over: 0.5 },
        });
    }
    const [a, c] = mir(s, -X + 0.8, X - 1.2 - w - 0.8);
    if (!up && c - a > 2.7) {
      S.area('asphalt', a, z0, c, Z);
      const k = Math.max(1, Math.floor((c - a) / 2.8));
      for (let i = 0; i < k; i++) {
        const x = lerp(a, c, (i + 0.5) / k),
          id = i ? rng.pick(['scooter', 'car_kei', 'police']) : 'police';
        S.claim(x - 1.2, Z - 6.6, x + 1.2, Z);
        S.car(id, x, Z - 3.6 - rng.f(0, 0.8), Math.PI);
      }
    }
    for (const i of [0, 1]) {
      const x = s > 0 ? x1 - 0.7 - i * 0.7 : x0 + 0.7 + i * 0.7;
      S.small('bicycle_parked', x, Z - 1.3, 0, 0.6, 1.8);
    }
    S.furn('board', clamp(x0 + dx - s * 2.8, -X + 1.7, X - 1.7), z1 + 0.9, 0, 2.6, 0.7);
    S.flags(x0 + 1.2, z1 + 1.2, 1, 6);
    S.row('blr', { step: 6, inset: 1.4, id: ['tree_round_s', 'tree_sakura'], s: 0.42 });
    S.scatter(3, ['tree_round_s'], 0.45);
    S.ground = { kind: rng.pick(['paving', 'concrete']) };
    S.fence = { kind: rng.pick(['block', 'metal', 'hedge']), h: 1.2, sides: 'rbl' };
  },
});
twin(
  KOBAN,
  'civic_koban_small',
  { RES_MID: 0.0165, MIXED: 0.0275, SUBURB: 0.011, COMMERCIAL: 0.0275, RES_LOW: 0.0055, DANCHI: 0.055 },
  { w: [12, 22], d: [14, 22] },
);
const POLICE = arch({
  use: 'police',
  zones: ANY,
  int: [0, 1],
  fac: FAR.PUNCHED,
  id: 'civic_police_station',
  zh: '警察署',
  w: [18, 45],
  d: [18, 40],
  floors: [3, 8],
  floorH: 3.8,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([0xe3e8ec, 0xede7db, 0xe9d9c3, 0xd9d4cc, 0xcfdce8])),
      s = rng.chance(0.5) ? 1 : -1,
      n = clamp(b.floors, 3, 8),
      H = 4.4 + (n - 1) * 3.8,
      fr = Math.max(clamp(D * 0.26, 4.4, 10), S.need() + 1.4),
      z1 = Z - fr,
      z0 = -Z + 1.8,
      sm = W > 27 ? 5.8 : 1.4,
      [x0, x1] = mir(s, -X + 1.5, X - sm),
      w = x1 - x0,
      m = rng.pick([M.WIN_PUNCHED, M.WIN_DOUBLE, M.WIN_RIBBON]),
      low = rng.i(1, Math.max(1, n - 2)),
      cut2 = w * rng.f(0.6, 0.76),
      [ta, tb] = s > 0 ? [x0, x0 + cut2] : [x1 - cut2, x1];
    const base = {
        h: 4.4,
        m: { f: M.WIN_RIBBON, b: M.WIN_SMALL, l: M.WIN_SMALL, r: M.WIN_SMALL },
        hex: mixHex(hex, 0x7f93a8, 0.45),
      },
      o = {
        hex,
        m: { f: m, b: m, l: M.WIN_SMALL, r: M.WIN_SMALL },
        bay: 3,
        fh: 3.8,
        g: base,
        pier: { sides: 'f', bay: 3, d: 0.35, w: 0.45, y0: 4.4 },
      },
      t = S.vol(ta, z0, tb, z1, H, { ...o, clut: { density: 0.6 }, edge: { kind: 'coping', h: 1.2 } }),
      [la, lb] = s > 0 ? [tb, x1] : [x0, ta];
    S.vol(la, z0 + 1.4, lb, z1 - 1.2, 4.4 + low * 3.8, {
      ...o,
      m: { f: M.WIN_RIBBON, b: M.WIN_PUNCHED, l: M.WIN_SMALL, r: M.WIN_SMALL },
      pier: null,
      led: { sides: 'f', d: 0.4, hex: WHITE },
      clut: { density: 0.5, garden: true },
      edge: { kind: 'rail', h: 1.1 },
    });
    const L = tb - ta;
    S.entry(t, 'f', L / 2, { w: Math.min(7, L * 0.6), h: 3.6, depth: 2.4, accent: POL });
    S.on(t, 'f', (mb, l, lod) => {
      if (lod) return;
      mb.use(POL, M.PLAIN).box(l / 2 - 2.6, H - 1.35, 0, l / 2 + 2.6, H - 0.25, 0.46, 'xXyYZ');
      text(mb, 'POLICE', l / 2, H - 1.12, 0.46, 0.66, { hex: 0xf6f4ee, glow: true });
      star(mb, l / 2, 4.4 + 0.85, 0.42, 0.7);
    });
    S.on(t, s > 0 ? 'l' : 'r', (mb, l, lod, r) => {
      drain(mb, l * 0.5, 0.1, H - 0.2, 0, { shoe: true }, lod);
      void r;
    });
    S.add((mb, lod) => {
      if (lod) return;
      const x = (ta + tb) / 2,
        z = z0 + 2.2,
        h = 9;
      mb.use(RED, M.PLAIN);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU;
        beam(
          mb,
          [x + Math.cos(a) * 0.9, H, z + Math.sin(a) * 0.9],
          [x + Math.cos(a) * 0.15, H + h, z + Math.sin(a) * 0.15],
          0.08,
          0.08,
        );
      }
      mb.use(WHITE, M.PLAIN);
      for (const y of [0.25, 0.5, 0.75]) mb.cyl(x, H + h * y, z, 0.95 - y * 0.75, 0.08, 6, { capBottom: true });
      mb.use(0xf6f4ee, M.PLAIN).cyl(x, H + h, z, 0.05, 2.5, 5);
    });
    t.clut.avoid = [{ x0: (ta + tb) / 2 - 1.6, x1: (ta + tb) / 2 + 1.6, z0: z0 + 0.5, z1: z0 + 4 }];
    S.gate((ta + tb) / 2, 4, 'ramp');
    if (sm > 5) {
      const [a, c] = mir(s, X - sm + 0.4, X - 0.6);
      S.area('asphalt', a, -Z, c, Z);
      S.gate((a + c) / 2, 4, 'ramp');
      S.claim(a, z1 - 2, c, Z);
      for (let i = 0; i < Math.floor((z1 - z0 - 2) / 2.8); i++) {
        const z = z0 + 1.2 + i * 2.8;
        if (rng.chance(0.75))
          S.car(rng.pick(['police', 'police', 'car_sedan', 'police']), (a + c) / 2 + s * 0.2, z, -s * HALF);
      }
    }
    if (fr > 8.2 && S.H < 0.3) {
      const [a, c] = s > 0 ? [(ta + tb) / 2 + 2.7, X - sm] : [-X + sm, (ta + tb) / 2 - 2.7];
      const k = Math.floor((c - a) / 2.7);
      for (let i = 0; i < k; i++) {
        const x = a + (i + 0.5) * 2.7;
        if (S.free(x - 1.2, Z - 5.6, x + 1.2, Z - 0.5)) {
          S.claim(x - 1.2, Z - 5.6, x + 1.2, Z - 0.5);
          if (rng.chance(0.7)) S.car('police', x, Z - 3, Math.PI);
        }
      }
    }
    S.flags((ta + tb) / 2 - s * 4.6, Z - 1.2, 2, 8);
    S.furn('board', (ta + tb) / 2 - s * 4.4, Z - 2.8, 0, 2.6, 0.7);
    S.bed(ta + 0.3, z1 + 0.8, (ta + tb) / 2 - 4, z1 + 1.9, { hedge: true });
    S.bed((ta + tb) / 2 + 4, z1 + 0.8, tb - 0.3, z1 + 1.9, { hedge: true });
    S.small('scooter', (ta + tb) / 2 + 3.3, Z - 1.6, 0, 0.8, 1.8);
    S.row('fblr', { step: 6.5, inset: 1.4, id: ['tree_zelkova', 'tree_ginkgo', 'tree_round_s'], s: 0.45 });
    S.ground = { kind: 'concrete' };
    S.fence = { kind: rng.pick(['metal', 'block', 'bars']), h: 1.6, sides: 'rbl' };
  },
});
twin(POLICE, 'civic_police_hq', { CIVIC: 0.35 }, { w: [26, 60], d: [24, 50], floors: [4, 10] });

// ================================================================================================ libraries and halls
/** Forecourt of a public building: gate, path to the door at x, flags, benches, trees, bicycles, car park behind or beside. */
function forecourt(
  S,
  x,
  z1,
  {
    w = 6,
    kind = 'plaza',
    hex,
    trees = ['tree_zelkova', 'tree_ginkgo'],
    s = 0.65,
    park = true,
    flags = 3,
    art = true,
    gates = 1,
  } = {},
) {
  const { X, Z } = S,
    r = S.r,
    fr = Z - z1;
  for (let i = 0; i < gates; i++) S.gate(x, Math.min(w, 2 * X - 3), 'ramp');
  S.area(kind, x - w / 2, z1, x + w / 2, Z);
  S.ground = S.ground.kind === 'paving' ? { kind: r.pick(['paving', 'plaza', 'concrete', 'tile']), hex } : S.ground;
  const sd = r.chance(0.5) ? 1 : -1;
  if (flags && fr > 4.5) S.flags(clamp(x + sd * (w / 2 + flags * 0.9 + 1.4), -X + 3.4, X - 4.4), Z - 1.6, flags, 8.5);
  if (art && fr > 7)
    S.furn(
      r.pick(['fountain', 'sculpture', 'statue', 'post_clock']),
      clamp(x - sd * (w / 2 + 4), -X + 3.4, X - 3.4),
      z1 + fr * 0.5,
      0,
      5.4,
      5.4,
    );
  if (park && 2 * Z > 34) S.park(undefined, (a, c) => -c);
  S.shed(sd > 0 ? -X + 1.4 : X - 7.4, sd > 0 ? -X + 7.4 : X - 1.4, Z - 2.9);
  S.row('f', { step: r.f(6, 8), inset: 1.8, id: trees, s });
  S.row('blr', { step: r.f(7, 9), inset: 1.6, id: trees, s: s * 0.8 });
  S.small('bench', x + w / 2 + 1.6, z1 + 2.2, 0, 1.9, 0.8);
  S.small('bench', x - w / 2 - 1.6, z1 + 2.2, 0, 1.9, 0.8);
  S.small('vending_machine', -X + 1.4, Math.min(z1 + 0.8, Z - 4), 0, 1.1, 0.9);
  S.claim(x - w / 2, z1, x + w / 2, Z);
  if (4 * X * Z > 1500 && S.ground.kind !== 'grass') S.lawns(trees, 6, s);
  S.scatter(8, trees, s);
}
/** Soffit of an upper volume v where it hangs over the lower one p. */
function under(mb, v, p) {
  mb.use(WHITE, M.PLASTER);
  const f = (a, b, c, d) => {
    if (c - a > 0.02 && d - b > 0.02) mb.box(a, v.y0, b, c, v.y0, d, 'y');
  };
  f(v.x0, v.z0, p.x0, v.z1);
  f(p.x1, v.z0, v.x1, v.z1);
  const x0 = Math.max(v.x0, p.x0),
    x1 = Math.min(v.x1, p.x1);
  f(x0, v.z0, x1, p.z0);
  f(x0, p.z1, x1, v.z1);
}
const lib = { use: 'library', zones: ANY, int: [0, 1] };
const LIBA = arch({
  ...lib,
  fac: FAR.FINS,
  id: 'civic_library_stack',
  zh: '错层玻璃图书馆',
  w: [28, 70],
  d: [25, 60],
  floors: [2, 5],
  floorH: 4.4,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([0xf4f1ea, 0xe3e8ec, 0xe9d9c3, 0xc9e4f4])),
      n = clamp(b.floors, 2, 5),
      fr = Math.max(clamp(D * 0.24, 6, 14), S.need() + 2),
      z1 = Z - fr,
      z0 = -Z + clamp(D * 0.1, 2.6, 13),
      xo = Math.min(X - 3, 27),
      acc = rng.pick(ACC),
      wood = rng.chance(0.5),
      fin = rng.pick([M.CURTAIN_FINS, M.CURTAIN_FINS, M.CURTAIN_WARM, M.CURTAIN_GRID]),
      side = rng.chance(0.5) ? 1 : -1;
    let y = 0,
      prev = null;
    for (let i = 0; i < n; i++) {
      const g = i === 0,
        sh = g ? 0 : side * (i % 2 ? 1 : -1) * rng.f(0.6, 1.6),
        a = g ? xo - 2.6 : xo - 1.8 - (i > 2 ? 1.6 : 0),
        h = g ? 4.6 : 4.4,
        dz = g ? 0 : i % 2 ? 1.5 : -0.4,
        bz = g ? z0 + 0.8 : z0 + (i % 2 ? 0 : 0.7),
        v = S.vol(-a + sh, bz, a + sh, z1 + dz, y + h - (i < n - 1 ? 0.0 : 0), {
          y0: y,
          hex: i % 2 && wood ? mixHex(0xd3ae82, hex, 0.35) : hex,
          m: g
            ? { f: M.STORE_GLASS, b: M.WIN_PUNCHED, l: M.CURTAIN_WARM, r: M.CURTAIN_WARM }
            : { f: fin, l: fin, r: fin, b: M.WIN_RIBBON },
          bay: 1.8,
          fh: h,
          edge: i === n - 1 ? { kind: 'coping', h: 1 } : { kind: 'rail', h: 1, rail: 'glass' },
          roof: i % 2 ? 0x9dbfa2 : 0xd3d8d8,
          clut: i === n - 1 ? { density: 0.5, solar: true } : null,
        });
      if (prev) {
        const p = prev;
        S.add((mb, lod) => {
          if (lod < 2) under(mb, v, p);
        });
      }
      prev = v;
      S.on(v, 'f', (mb, L, lod) => {
        if (lod) return;
        mb.use(WHITE, M.METAL_PANEL).box(0.05, v.y1 - 0.42, 0, L - 0.05, v.y1 - 0.02, 0.18, 'xXyYZ');
        if (!g) mb.box(0.05, v.y0 + 0.02, 0, L - 0.05, v.y0 + 0.3, 0.18, 'xXyYZ');
      });
      y += h;
    }
    const g = S.V[0],
      ex = -side * xo * 0.3;
    S.entry(g, 'f', ex - g.x0, { w: 7, h: 3.7, depth: 2.6, accent: acc });
    S.on(S.V[1], 'f', (mb, L, lod) =>
      text(mb, 'LIBRARY', side > 0 ? L * 0.74 : L * 0.26, S.V[1].y0 + 0.55, 0.2, 1, { hex: acc, glow: true }, lod),
    );
    S.on(g, 'b', (mb, L, lod) => {
      door(mb, L * 0.2, 0, 0, 1.8, 2.3, { kind: 'metal' }, lod);
      drain(mb, L * 0.6, 0.1, 4.2, 0, { shoe: true }, lod);
    });
    const T = S.fit(7, 4.4, (x, z) => side * x + z * 0.5);
    if (T) {
      S.area('wood', T.x0, T.z0, T.x1, T.z1);
      S.add((mb, lod, r) => cafeTables(mb, T.x0, T.z0, T.x1, T.z1, 0, { hex: acc }, r, lod));
    }
    forecourt(S, ex, z1, { art: true });
    S.fence = rng.chance(0.5) ? { kind: 'hedge', h: 0.9, sides: 'rbl' } : null;
  },
});
const LIBB = arch({
  ...lib,
  fac: FAR.PUNCHED,
  id: 'civic_library_vault',
  zh: '拱顶阅览室图书馆',
  w: [28, 70],
  d: [25, 60],
  floors: [2, 3],
  floorH: 4.6,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([...STONE, ...BRICK])),
      brick = BRICK.some((c) => Math.abs(((c >> 8) & 255) - ((hex >> 8) & 255)) < 12),
      stone = rng.pick(STONE),
      rh = rng.pick([0x6f9a94, 0x8fa6c2, 0x9dbfa2, 0x7f93a8]),
      n = clamp(b.floors, 2, 3),
      H = n * 4.4,
      fr = Math.max(clamp(D * 0.26, 7, 15), S.need() + 2.6),
      z1 = Z - fr,
      z0 = -Z + clamp(D * 0.08, 2.4, 12),
      xo = Math.min(X - 2.6, 28),
      mw = clamp(xo * 0.8, 12, 20),
      wall = brick ? M.BRICK : M.STONE;
    const m = S.vol(-mw / 2, z0, mw / 2, z1, H + 3, {
        hex,
        m: { f: wall, b: M.WIN_ARCH, l: wall, r: wall },
        bay: 3.4,
        fh: H + 3,
        top: {
          k: rng.pick(['barrel', 'gable']),
          rise: mw * 0.27,
          axis: 'z',
          hex: rh,
          mat: M.ROOF_METAL,
          over: 0.4,
          gable: hex,
          gableMat: wall,
        },
      }),
      o = {
        hex,
        m: { f: M.WIN_ARCH, b: M.WIN_PUNCHED, l: M.WIN_ARCH, r: M.WIN_ARCH },
        bay: 3,
        fh: 4.4,
        led: { sides: 'flr', d: 0.2, h: 0.35, hex: stone },
        edge: { kind: 'cornice', h: 1, hex: stone, mat: M.STONE },
        clut: { density: 0.35 },
      },
      a1 = rng.f(0.7, 1);
    S.vol(-xo, z0 + 2.2, -mw / 2, z1 - 2.4, H, o);
    S.vol(mw / 2, z0 + 2.2, lerp(mw / 2, xo, a1 > 0.85 ? 1 : a1), z1 - 2.4, H, o);
    S.on(m, 'f', (mb, L, lod) => {
      if (lod > 1) {
        mb.facade(1.5, 0.35, L - 1.5, 0.35, 5, H + 2, M.WIN_ARCH, 6, H - 3, 0xc9e4f4);
        return;
      }
      const c = L / 2,
        r = mw * 0.3,
        y0 = 4.4,
        k = lod ? 6 : 14,
        z = lod ? 0.12 : 0.07;
      mb.use(stone, M.STONE);
      const P = (q, i) => [c + Math.cos((i / k) * Math.PI) * q, H + 0.4 - 0 + Math.sin((i / k) * Math.PI) * q * 0.75];
      mb.use(0xbfe0f2, M.GLASS).box(c - r, y0, z, c + r, H + 0.4, z, 'Z');
      for (let i = 0; i < k; i++) {
        const p = P(r, i),
          q = P(r, i + 1);
        mb.tri([c, H + 0.4, z], [...p, z], [...q, z]);
      }
      if (lod) return;
      mb.use(stone, M.STONE);
      for (let i = 0; i < k; i++) {
        const p = P(r, i),
          q = P(r, i + 1),
          u = P(r + 0.5, i),
          v = P(r + 0.5, i + 1),
          t = 0.3;
        mb.quad([...p, t], [...u, t], [...v, t], [...q, t]);
        mb.quad(
          [...u, 0],
          [...v, 0],
          [...v, t],
          [...u, t].map((e) => e),
        );
        mb.quad([...q, 0.07], [...p, 0.07], [...p, t], [...q, t]);
      }
      for (const s of [-1, 1])
        mb.box(c + (s < 0 ? -r - 0.5 : r), y0 + 0.7, 0, c + (s < 0 ? -r : r + 0.5), H + 0.4, 0.3, 'xXyZ');
      mb.use(WHITE, M.PLAIN);
      for (let i = 1; i < 6; i++) {
        const x = c - r + (2 * r * i) / 6;
        mb.box(
          x - 0.06,
          y0,
          0.07,
          x + 0.06,
          H + 0.4 + Math.sqrt(Math.max(0, 1 - ((x - c) / r) ** 2)) * r * 0.75 - 0.05,
          0.16,
          'xXZ',
        );
      }
      for (const y of [6.2, 8]) if (y < H + 0.2) mb.box(c - r, y, 0.07, c + r, y + 0.1, 0.13, 'yYZ');
    });
    S.vol(-5, z1, 5, z1 + 2.2, 4, { hex: stone, m: M.STONE, edge: { kind: 'cornice', h: 0.7 } });
    S.entry(S.V[S.V.length - 1], 'f', 5, { w: 6, h: 3.4, depth: 1.8, accent: 0x8f6a4a, hex: 0x8f6a4a });
    S.on(m, 'f', (mb, L, lod) =>
      text(mb, '文', L / 2, H + 3 + mw * 0.03, brick ? 0.0 : 0, mw * 0.08, { hex: stone }, 1),
    );
    forecourt(S, 0, z1 + 2.2, { trees: ['tree_ginkgo', 'tree_zelkova', 'tree_sakura'] });
    S.fence = { kind: rng.pick(['bars', 'hedge', 'brick']), h: 1, sides: 'rbl' };
  },
});
twin(LIBA, 'civic_archive_stack', { CIVIC: 0.8, TECH: 0.15 }, { w: [28, 80], d: [26, 70] });
twin(LIBB, 'civic_archive_vault', { CIVIC: 0.6 }, { w: [28, 80], d: [26, 70] });
const hallU = { use: 'hall', zones: ANY, int: [0, 1] };
const HALLA = arch({
  ...hallU,
  fac: FAR.CURTAIN,
  id: 'civic_hall_community',
  zh: '市民会馆',
  w: [25, 80],
  d: [25, 70],
  floors: [2, 4],
  floorH: 4.2,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([0xf4f1ea, 0xede7db, 0xe9d9c3, 0xdce6e2, 0xd98b66])),
      acc = rng.pick(ACC),
      s = rng.chance(0.5) ? 1 : -1,
      n = clamp(b.floors, 2, 4),
      fr = Math.max(clamp(D * 0.24, 6, 15), S.need() + 2.4),
      z1 = Z - fr,
      z0 = -Z + clamp(D * 0.07, 2.4, 8),
      xo = Math.min(X - 2.6, 33),
      hw = 2 * xo * rng.f(0.5, 0.62),
      [hx0, hx1] = mir(s, xo - hw, xo),
      [ox0, ox1] = mir(s, -xo, xo - hw),
      HH = 8 + n * 1.6,
      OH = n * 4.2,
      lb = clamp((z1 - z0) * 0.24, 4, 7.5),
      roof = rng.pick(['barrel', 'lean', 'lean', 'flat', 'saw']);
    const tile = rng.pick([
        [M.TILE_SMALL, rng.pick([...BRICK, 0xe6ddd0])],
        [M.METAL_PANEL, rng.pick([0xcfdce8, 0xc9d2d8])],
        [M.CONCRETE, hex],
        [M.WOOD, rng.pick(WOODS)],
      ]),
      aud = S.vol(hx0, z0, hx1, z1 - lb, HH, {
        hex: tile[1],
        m: tile[0],
        fh: HH,
        pier: { sides: 'lrb', bay: 5, d: 0.35, w: 0.5 },
        ...(roof === 'flat'
          ? { clut: { density: 0.3 }, edge: { kind: 'coping' } }
          : {
              top: {
                k: roof,
                rise: roof === 'saw' ? 2 : 3,
                axis: 'x',
                high: rng.pick(['b', 'f']),
                hex: rng.pick(METAL),
                mat: M.ROOF_METAL,
                over: 0.6,
              },
            }),
      });
    const off = S.vol(ox0, z0 + 1.5, ox1, z1 - 1.2, OH, {
        hex,
        m: { f: M.WIN_RIBBON, b: M.WIN_PUNCHED, l: M.WIN_PUNCHED, r: M.WIN_PUNCHED },
        bay: 3.4,
        fh: 4.2,
        led: { sides: 'f', d: 0.8, h: 0.2, hex: WHITE },
        clut: { density: 0.5, garden: rng.chance(0.5) },
        edge: { kind: 'rail', h: 1.1 },
      }),
      foy = S.vol(hx0 + (s > 0 ? 0 : 0.6), z1 - lb, hx1 - (s > 0 ? 0.6 : 0), z1, Math.min(HH - 1.4, 8.2), {
        hex: 0xe9ecee,
        m: { f: M.CURTAIN_GRID, b: M.PLASTER, l: M.CURTAIN_GRID, r: M.CURTAIN_GRID },
        bay: 2.2,
        fh: 4.1,
        edge: { kind: 'curb' },
        roof: 0xd3d8d8,
      });
    if (rng.chance(0.55) && roof !== 'saw')
      S.vol(
        lerp(hx0, hx1, 0.2),
        z0 + 1,
        lerp(hx0, hx1, 0.8),
        z0 + 1 + (z1 - z0) * 0.24,
        HH + (roof === 'flat' ? 5 : 6.5),
        { y0: HH - 0.5, hex: mixHex(tile[1], 0xffffff, 0.2), m: tile[0], fh: 5, edge: { kind: 'coping' } },
      );
    const fw = foy.x1 - foy.x0;
    S.entry(foy, 'f', fw / 2, { w: Math.min(9, fw * 0.6), h: 3.8, depth: 3, accent: acc });
    S.on(off, 'f', (mb, L, lod) => {
      text(mb, '市会', L / 2, OH - 1.5, 0.02, 1, { hex: acc }, 1);
      clock(mb, s > 0 ? L - 1.6 : 1.6, OH - 1.3, 0, 0.8, 1 + (lod > 1));
    });
    S.on(foy, 'f', (mb, L, lod) => {
      if (lod) return;
      mb.use(acc, M.METAL_PANEL).box(0.4, foy.y1 - 0.95, 0, L - 0.4, foy.y1 - 0.06, 0.16, 'xXyYZ');
      text(mb, 'CITY HALL', L / 2, foy.y1 - 0.8, 0.16, 0.58, { hex: 0xf6f4ee, glow: true });
    });
    S.on(foy, 'f', (mb, L, lod, r) => {
      if (!lod)
        for (const x of [1.2, L - 1.2]) banner(mb, x, foy.y1 - 1.3, 0.1, 0.9, { group: 'fun', vertical: true }, r, lod);
    });
    S.on(off, 'b', (mb, L, lod) => {
      door(mb, 1.8, 0, 0, 1.6, 2.2, { kind: 'metal' }, lod);
      drain(mb, L - 0.9, 0.1, OH - 0.2, 0, { shoe: true }, lod);
    });
    S.furn('board', clamp((ox0 + ox1) / 2, -X + 2, X - 2), z1 + 1.4, 0, 2.6, 0.7);
    forecourt(S, (foy.x0 + foy.x1) / 2, z1, { w: 7 });
    S.fence = rng.chance(0.6) ? { kind: 'hedge', h: 0.9, sides: 'rbl' } : null;
  },
});
const HALLB = arch({
  ...hallU,
  fac: FAR.FINS,
  id: 'civic_hall_theatre',
  zh: '剧场',
  w: [30, 80],
  d: [30, 70],
  floors: [3, 5],
  floorH: 4,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([0xf4f1ea, 0xeae2d0, 0xe3e8ec, 0xc8705a])),
      acc = rng.pick([0xc8403a, 0x5b6fb5, 0x35a3a8, 0xd8688a]),
      ph = 1.32,
      fr = Math.max(clamp(D * 0.27, 9, 17), S.need() + 6),
      z1 = Z - fr,
      z0 = -Z + 2.6,
      xo = Math.min(X - 3, 30),
      L = z1 - z0,
      fly = clamp(L * 0.28, 6, 14),
      HA = 11 + b.floors,
      HF = HA + rng.f(6, 9),
      cyl = rng.chance(0.5),
      fz = clamp(L * 0.3, 5.5, 13),
      al = xo * 0.84;
    S.vol(-xo - 0.8, z0 - 0.6, xo + 0.8, z1 + 1.6, ph, {
      hex: 0xdcdfe0,
      m: M.STONE,
      edge: false,
      roof: 0xe2ded6,
      roofMat: M.PAVING,
    });
    S.vol(-al, z0 + 0.4, al, z0 + 0.4 + fly, HF, {
      y0: ph,
      hex: mixHex(hex, 0xb9c4cc, 0.3),
      m: rng.pick([M.METAL_PANEL, M.CONCRETE, M.CORRUGATED]),
      edge: { kind: 'coping' },
      clut: { density: 0.3 },
    });
    S.vol(-al + 1.2, z0 + 0.4 + fly, al - 1.2, z1 - fz, HA, {
      y0: ph,
      hex,
      m: M.TILE_SMALL,
      top: { k: 'lean', rise: 2.4, high: 'b', hex: rng.pick(METAL), over: 0 },
      pier: { sides: 'lr', bay: 4, d: 0.4, w: 0.4 },
    });
    const f = S.vol(-xo, z1 - fz, xo, z1 - (cyl ? 1.6 : 0), 9.8, {
      y0: ph,
      hex: 0xe9ecee,
      m: {
        f: rng.pick([M.CURTAIN_FINS, M.CURTAIN_GRID, M.CURTAIN_WARM]),
        l: M.CURTAIN_GRID,
        r: M.CURTAIN_GRID,
        b: M.PLASTER,
      },
      bay: 2,
      fh: 8.4,
      edge: { kind: 'curb' },
    });
    S.add((mb, lod) => {
      const o = lod > 1 ? 0.5 : 2.2,
        y = 10.2;
      mb.use(WHITE, M.METAL_PANEL).box(
        -xo - (lod > 1 ? 0.3 : 0.9),
        y,
        z1 - fz - 0.4,
        xo + (lod > 1 ? 0.3 : 0.9),
        y + 0.6,
        z1 + o - (lod > 1 ? 0.5 : 0),
        'xXyYzZ',
      );
      if (lod > 1) return;
      mb.use(WHITE, M.PLASTER);
      const n = clamp(Math.round(xo / 3.4), 4, 10);
      for (let i = 0; i < n; i++)
        mb.cyl(lerp(-xo + 0.6, xo - 0.6, i / (n - 1)), ph, z1 + 1.1, 0.26, y - ph, lod ? 5 : 10, { cap: false });
    });
    S.claim(-xo - 1, z1, xo + 1, z1 + 1.6 + flightRun(ph));
    S.add((mb, lod) => flight(mb, -xo * 0.7, xo * 0.7, z1 + 1.6, ph, 0, lod));
    S.on(
      f,
      'f',
      (mb, l, lod) => {
        entrance(
          mb,
          l / 2,
          ph,
          0,
          { kind: 'lobby', w: Math.min(12, l * 0.5), h: 3.6, depth: 0.7, accent: acc, sign: false },
          null,
          lod,
        );
        if (lod) return;
        for (let i = 0; i < 4; i++) {
          const x = l * [0.08, 0.17, 0.83, 0.92][i];
          mb.use(i % 2 ? acc : mixHex(acc, 0xf2c33c, 0.5), M.PLAIN).box(
            x - 0.55,
            ph + 3,
            0.34,
            x + 0.55,
            ph + 7.8,
            0.34,
            'Z',
          );
          mb.use(0xf6f4ee, M.PLAIN).box(x - 0.3, ph + 5.4, 0.37, x + 0.3, ph + 6.2, 0.37, 'Z');
        }
      },
      1,
    );
    S.add((mb, lod) =>
      at(mb, 0, 0, z1 + 2.2, 0, () => text(mb, 'THEATRE', 0, 10.85, -0.5, 1.5, { hex: acc, glow: true }, lod)),
    );
    S.on(S.V[1], 'b', (mb, l, lod) => {
      rollerDoor(mb, l / 2 - 2, l / 2 + 2, ph, 0, 4, { hex: 0x7f93a8 }, lod);
      ladder(mb, l * 0.9, ph + 0.4, HF, 0, { cage: true }, lod);
    });
    forecourt(S, 0, z1 + 1.6 + flightRun(ph), { w: 9, flags: 3 });
    S.fence = null;
  },
});
const HALLC = arch({
  ...hallU,
  fac: FAR.PLAIN,
  id: 'civic_hall_sports',
  zh: '区民体育馆',
  w: [32, 80],
  d: [30, 70],
  floors: [2, 3],
  floorH: 5,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([0xf4f1ea, 0xe3e8ec, 0xdce6e2, 0xede7db])),
      acc = rng.pick(ACC),
      rh = rng.pick([0x8fa6c2, 0x6f9a94, 0xa9c4d8, 0x9dbfa2, 0xb9745e, 0x5b8fc4]),
      fr = Math.max(clamp(D * 0.22, 7, 14), S.need() + 2),
      z1 = Z - fr,
      z0 = -Z + 2.6,
      xo = Math.min(X - 2.8, 34),
      H = 7.5 + b.floors,
      lb = 6,
      kind = rng.pick(['barrel', 'barrel', 'twin', 'tent']),
      an = clamp(xo * 0.34, 0, 11);
    const o = {
        hex,
        m: { f: M.WIN_RIBBON, b: M.WIN_RIBBON, l: M.WIN_RIBBON, r: M.WIN_RIBBON },
        bay: 3,
        fh: 2.6,
        g: { h: H - 2.6, m: M.CONCRETE, fh: 6, far: true },
        pier: { sides: 'lrb', bay: 5, w: 0.5, d: 0.5 },
      },
      top = (rise, axis) => ({ top: { k: 'barrel', rise, axis, hex: rh, mat: M.ROOF_METAL, over: 0.4, ribs: 5 } }),
      zz = z1 - lb;
    if (kind === 'twin') {
      S.vol(-xo, z0, -0.8, zz, H, { ...o, ...top(4, 'z') });
      S.vol(-0.8, z0 + 1.6, 0.8, zz, H - 0.8, { hex: acc, m: M.METAL_PANEL, edge: { kind: 'curb' } });
      S.vol(0.8, z0, xo, zz, H, { ...o, ...top(4, 'z') });
    } else
      S.vol(-xo, z0, xo, zz, H, {
        ...o,
        ...(kind === 'tent'
          ? { top: { k: 'gable', rise: xo * 0.2, axis: 'z', hex: rh, mat: M.ROOF_METAL, over: 0.6 } }
          : top(Math.min(xo, (zz - z0) / 2) * 0.36, 'x')),
      });
    const f = S.vol(-xo + 2 + an * 0.4, zz, xo - 2, z1, 5.4, {
        hex: mixHex(hex, 0xffffff, 0.4),
        m: { f: M.STORE_GLASS, b: M.PLASTER, l: M.WIN_PUNCHED, r: M.WIN_PUNCHED },
        bay: 2.6,
        fh: 5.4,
        edge: { kind: 'plain', h: 1, hex: acc },
        clut: { density: 0.35 },
      }),
      L = f.x1 - f.x0;
    S.entry(f, 'f', L / 2, { w: 8, h: 3.8, depth: 3, accent: acc });
    S.on(f, 'f', (mb, l, lod) => {
      text(mb, 'SPORTS', l * 0.22, 5.5, 0.02, 0.75, { hex: WHITE, glow: true }, lod);
    });
    S.on(S.V[0], 'b', (mb, l, lod) => {
      door(mb, l * 0.5, 0, 0, 2.4, 2.4, { kind: 'double', hex: 0x7f93a8 }, lod);
    });
    S.toy('hoop', 2.6, 3, (x, z) => -z, acc);
    S.toy('bars', 6.4, 1.8, (x, z) => -z, acc);
    forecourt(S, (f.x0 + f.x1) / 2, z1, { w: 7, art: rng.chance(0.4) });
    S.fence = { kind: rng.pick(['hedge', 'mesh', 'bars']), h: 1.2, sides: 'rbl' };
  },
});
twin(HALLA, 'civic_community_centre', { CIVIC: 0.8, TECH: 0.05, DANCHI: 0.06 }, { w: [26, 80], d: [25, 80] });
twin(HALLB, 'civic_theatre', { CIVIC: 0.7 }, { w: [30, 110], d: [30, 100] });
twin(HALLC, 'civic_sports_hall', { CIVIC: 0.6, TECH: 0.06, DANCHI: 0.05 }, { w: [32, 100], d: [30, 90] });

// ================================================================================================ ordinary lots of the government quarter
arch({
  id: 'civic_ward_office',
  zh: '区役所',
  zones: { CIVIC: 1.5 },
  int: [0, 1],
  fac: FAR.RIBBON,
  w: [26, 130],
  d: [24, 110],
  floors: [5, 18],
  floorH: 3.9,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([0xf4f1ea, 0xe3e8ec, 0xe9d9c3, 0xede7db, 0xcfdce8])),
      acc = rng.pick(ACC),
      s = rng.chance(0.5) ? 1 : -1,
      n = clamp(b.floors, 5, 18),
      fr = Math.max(clamp(D * 0.24, 5.5, 26), S.need() + 2.4),
      z1 = Z - fr,
      xo = Math.min(X - 2.6, 38),
      z0 = Math.max(-Z + 2.4, z1 - 46),
      pn = n > 7 ? 3 : 2,
      pH = 4.6 + (pn - 1) * 3.9,
      H = 4.6 + (n - 1) * 3.9,
      dep = z1 - z0,
      tw = clamp(xo * 1.3, 17, 46),
      td = Math.min(clamp(dep * 0.66, 11.5, 19), dep - 2.4),
      [tx0, tx1] = mir(s, xo - tw - 1, xo - 1),
      m = rng.pick([M.WIN_RIBBON, M.WIN_PUNCHED, M.CURTAIN_GRID, M.WIN_SCHOOL, M.CURTAIN_FINS]),
      tz0 = z0 + (dep - td) * 0.35;
    const p = S.vol(-xo, z0, xo, z1, pH, {
        hex: mixHex(hex, 0xb9c4cc, 0.3),
        m: { f: M.CURTAIN_GRID, b: M.WIN_PUNCHED, l: M.WIN_RIBBON, r: M.WIN_RIBBON },
        bay: 3,
        fh: 3.9,
        g: { h: 4.6, m: { f: M.STORE_GLASS, b: M.WIN_SMALL, l: M.WIN_PUNCHED, r: M.WIN_PUNCHED } },
        led: { sides: 'flr', d: 0.7, h: 0.3, hex: WHITE },
        clut: { density: 0.45, garden: true },
        edge: { kind: 'rail', h: 1.1 },
      }),
      t = S.vol(tx0, tz0, tx1, tz0 + td, H, {
        y0: pH,
        hex,
        m: { f: m, b: m, l: M.WIN_SMALL, r: M.WIN_SMALL },
        bay: 3.2,
        fh: 3.9,
        led: rng.chance(0.5) ? { sides: 'fb', d: 0.45, h: 0.18, hex: WHITE } : null,
        pier: rng.chance(0.5) ? { sides: 'fb', bay: 6.4, w: 0.7, d: 0.6, hex: WHITE } : null,
        clut: { density: 0.6 },
        edge: { kind: 'coping', h: 1.3 },
      }),
      core = s > 0 ? [tx0 - 4.4, tx0] : [tx1, tx1 + 4.4];
    if (core[0] > -xo + 0.4 && core[1] < xo - 0.4) {
      const c = S.vol(core[0], tz0 + 1.6, core[1], tz0 + td - 2, H + 4, {
        y0: pH,
        hex: mixHex(acc, 0xffffff, 0.45),
        m: M.PLASTER,
        fh: 3.9,
        edge: { kind: 'curb' },
      });
      S.on(
        c,
        'f',
        (mb, L, lod) => {
          clock(mb, L / 2, H + 1.6, 0, 1.4, lod);
          text(mb, '区役所'.slice(0, 1), L / 2, H - 3.2, 0, 1.9, { hex: WHITE }, lod);
        },
        1,
      );
    }
    if (xo > 17) {
      const cx = -s * (xo - 8.4),
        cz = Math.min(z1 - 1.2, Z - 7.6);
      p.clut.avoid = [{ x0: cx - 7.6, z0: cz - 7.6, x1: cx + 7.6, z1: cz + 7.6 }];
      S.drum(cx, cz, 6.8, pH + 1.62, {
        hex: hex,
        m: M.CURTAIN_FINS,
        bay: 1.8,
        fh: pH + 1.62,
        seg: 24,
        roof: rng.pick(['dome', 'flat', 'cone']),
        rh: 2.6,
        rhex: 0x9dbfa2,
        over: 0.5,
      });
    }
    const ex = s * xo * 0.3;
    S.entry(p, 'f', ex + xo, { w: Math.min(9, xo * 0.8), h: 3.9, depth: 4, accent: acc });
    S.on(p, 'f', (mb, L, lod) => {
      if (!lod) {
        const x = ex + xo;
        mb.use(WHITE, M.METAL_PANEL).box(x - 3.2, pH - 2.4, 0, x + 3.2, pH - 0.4, 0.86, 'xXyYZ');
        text(mb, '市 区 会', x, pH - 2, 0.86, 1.2, { hex: acc, glow: true });
      }
    });
    S.on(p, 'b', (mb, L, lod) => {
      rollerDoor(mb, 2, 6, 0, 0, 3.4, {}, lod);
      for (let i = 1; i < L / 10; i++) drain(mb, i * 10, 0.1, pH - 0.2, 0, {}, lod);
    });
    forecourt(S, ex, z1, { w: 9, flags: 3, trees: ['tree_zelkova', 'tree_ginkgo', 'tree_camphor'], s: 0.7 });
    S.fence = null;
    if (z0 + Z > 30) S.park(undefined, (x, z) => -z - s * x);
    S.scatter(10);
  },
});
arch({
  id: 'civic_ministry',
  zh: '柱廊部厅大楼',
  zones: { CIVIC: 1.5 },
  int: [0.1, 1],
  fac: FAR.PUNCHED,
  w: [32, 130],
  d: [28, 110],
  floors: [4, 11],
  floorH: 4,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([...STONE, 0xe9d9c3, 0xe2b998])),
      stone = mixHex(hex, 0xffffff, 0.45),
      ph = 1.155,
      n = clamp(b.floors, 4, 11),
      H = ph + 4.8 + (n - 1) * 4,
      po = 4.4,
      fr = Math.max(clamp(D * 0.2, 9.5, 24), S.need() + 7),
      z1 = Z - fr,
      xo = Math.min(X - 2.8, 46),
      z0 = Math.max(-Z + 2.6, z1 - 60),
      dep = z1 - z0,
      t = clamp(dep * 0.36, 9, 15),
      court = dep > 34 && xo > 20,
      pit = rng.chance(0.5) && n < 8,
      rh = rng.pick([0x6f9a94, 0x5f6f88, 0x7f93a8]),
      wm = rng.pick([M.WIN_PUNCHED, M.WIN_DOUBLE, M.WIN_ARCH, M.WIN_PUNCHED]);
    const o = {
        y0: 0,
        hex,
        m: { f: wm, b: wm, l: wm, r: wm },
        bay: 3.4,
        fh: 4,
        g: {
          h: ph + 4.8,
          m: { f: M.WIN_ARCH, b: M.WIN_PUNCHED, l: M.WIN_PUNCHED, r: M.WIN_PUNCHED },
          hex: mixHex(hex, 0x9fa8b2, 0.2),
        },
        pier: { sides: 'f', bay: 6.8, d: 0.3, w: 0.7, y0: ph + 4.8 },
        led: { sides: 'frbl', d: 0.4, h: 0.4, hex: stone, from: 0 },
      },
      end = pit
        ? { top: { k: 'hip', rise: 4, hex: rh, mat: M.ROOF_METAL, over: 0.7 } }
        : { edge: { kind: 'cornice', h: 1.4, hex: stone, mat: M.STONE }, clut: { density: 0.55 } };
    o.led = { ...o.led, fh: 0 };
    const cw = clamp(xo * 0.7, 15, 30),
      front = S.vol(-xo, z1 - t, xo, z1, H, { ...o, ...end, top: end.top && { ...end.top, axis: 'x' } });
    if (court) {
      for (const q of [-1, 1]) {
        const [a, c] = mir(q, xo - t, xo);
        S.vol(a, z0 + t, c, z1 - t, H - 4.2, { ...o, ...end, top: end.top && { ...end.top, axis: 'z' }, pier: null });
      }
      S.vol(-xo, z0, xo, z0 + t, H - (pit ? 1 : 4.4), { ...o, ...end, pier: null });
      S.area('grass', -xo + t + 2, z0 + t + 2, xo - t - 2, z1 - t - 2);
      S.scatter(8, ['tree_camphor', 'tree_round_s', 'tree_pine'], 0.6, {
        x0: -xo + t + 3,
        x1: xo - t - 3,
        z0: z0 + t + 3,
        z1: z1 - t - 3,
      });
      S.furn('fountain', 0, (z0 + z1) / 2, 0, 5.4, 5.4, 2.4);
    } else if (dep - t > 8)
      S.vol(-xo * 0.6, z0, xo * 0.6, z1 - t, H - 4.3, {
        ...o,
        ...end,
        pier: null,
        top: null,
        clut: { density: 0.5 },
        edge: { kind: 'cornice', h: 1.2, hex: stone },
      });
    const pc = 4 * rng.i(2, Math.max(2, Math.min(4, n - 2))) + ph + 4.15,
      k = rng.pick(['round', 'round', 'pair', 'square']);
    S.vol(-cw / 2, z1, cw / 2, z1 + po + 0.6, ph, {
      hex: stone,
      m: M.STONE,
      edge: false,
      roof: 0xe2ded6,
      roofMat: M.PAVING,
    });
    S.portico(-cw / 2, cw / 2, z1 + 0.02, z1 + po, ph, pc, 2 * rng.i(3, 4), {
      k,
      hex: stone,
      ent: 1.5,
      ped: rng.chance(0.55) ? cw * 0.13 : 0,
      r: clamp(cw / 48, 0.4, 0.62),
    });
    S.on(S.V[0], 'f', (mb, L, lod) => {
      if (lod) return;
      for (const d of [-1, 0, 1]) door(mb, L / 2 + d * 3.6, ph, 0, 1.9, 3.2, { kind: 'double', hex: 0x8f6a4a }, lod);
    });
    const run = flightRun(ph);
    S.claim(-cw / 2 - 0.6, z1, cw / 2 + 0.6, z1 + po + 0.6 + run);
    S.add((mb, lod) => flight(mb, -cw / 2 + 0.6, cw / 2 - 0.6, z1 + po + 0.6, ph, 0, lod));
    if (n > 6 && rng.chance(0.6) && !pit) {
      const c = S.vol(-cw * 0.36, z1 - t + 1.4, cw * 0.36, z1 - 1.8, H + 8, {
        y0: H,
        hex: stone,
        m: { f: M.WIN_ARCH, b: M.PLASTER, l: M.WIN_ARCH, r: M.WIN_ARCH },
        bay: 3,
        fh: 8,
        top: { k: 'hip', rise: 6, hex: rh, mat: M.ROOF_METAL, over: 0.5 },
      });
      S.on(c, 'f', (mb, L, lod) => clock(mb, L / 2, H + 5.4, 0, 1.6, lod), 1);
      if (S.V[0].clut) S.V[0].clut = { density: 0.4 };
    }
    forecourt(S, 0, z1 + po + 0.6 + run, {
      w: 10,
      kind: 'setts',
      trees: ['tree_camphor', 'tree_ginkgo', 'tree_pine'],
      s: 0.65,
      flags: 3,
    });
    for (const q of [-1, 1]) {
      const [a, c] = mir(q, 9, Math.min(X - 2, xo));
      S.bed(a, Z - Math.min(5, fr * 0.3), c, Z - 3.2, { hedge: true });
    }
    S.fence = rng.chance(0.7)
      ? { kind: rng.pick(['bars', 'stone', 'bars']), h: rng.pick([1.1, 1.6]), sides: 'frbl' }
      : null;
    if (S.fence?.kind === 'stone') S.fence.sides = 'rbl';
  },
});
arch({
  id: 'civic_court',
  zh: '法院',
  zones: { CIVIC: 0.9 },
  int: [0.1, 1],
  fac: FAR.FINS,
  w: [30, 110],
  d: [26, 90],
  floors: [3, 8],
  floorH: 4,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([0xd9d4cc, 0xe6e0d2, 0xe9d9c3, 0xc98468, 0xdcdfe0])),
      stone = mixHex(hex, 0xffffff, 0.4),
      n = clamp(b.floors, 3, 8),
      H = 1.32 + n * 4,
      ph = 1.32,
      fr = Math.max(clamp(D * 0.24, 8, 20), S.need() + 5),
      z1 = Z - fr,
      xo = Math.min(X - 2.8, 36),
      z0 = Math.max(-Z + 2.6, z1 - 40),
      mw = xo * rng.f(0.95, 1.2),
      lh = ph + 4 * clamp(Math.round(n * 0.6), 1, 4),
      deep = 2.2;
    const main = S.vol(-mw / 2, z0 + 1, mw / 2, z1 - deep, H, {
      hex,
      m: { f: M.CURTAIN_GRID, b: M.WIN_PUNCHED, l: M.LOUVER, r: M.LOUVER },
      bay: 3,
      fh: 4,
      edge: { kind: 'plain', h: 1 },
      clut: { density: 0.5 },
    });
    for (const q of [-1, 1]) {
      const [a, c] = mir(q, mw / 2, xo);
      S.vol(a, z0, c, z1 - 4, lh, {
        hex: mixHex(hex, 0xb9c4cc, 0.2),
        m: { f: M.WIN_PUNCHED, b: M.WIN_PUNCHED, l: M.WIN_PUNCHED, r: M.WIN_PUNCHED },
        bay: 3,
        fh: 4,
        g: { h: ph, m: M.STONE },
        pier: { sides: 'f', bay: 3, d: 0.6, w: 0.5 },
        clut: { density: 0.45, garden: rng.chance(0.4) },
        edge: { kind: 'coping', h: 1.1 },
      });
    }
    S.vol(-mw / 2 - 1, z1 - deep, mw / 2 + 1, z1 + 0.6, ph, {
      hex: stone,
      m: M.STONE,
      edge: false,
      roof: 0xe2ded6,
      roofMat: M.PAVING,
    });
    S.add((mb, lod) => {
      const x0 = -mw / 2 - 0.4,
        x1 = mw / 2 + 0.4,
        za = z1 - deep,
        y = H + 1.4;
      mb.use(stone, M.STONE);
      mb.box(x0, H - 1.8, za + 0.02, x1, y, z1, 'xXyYzZ');
      const k = 2 * Math.max(2, Math.round(mw / 9));
      for (let i = 0; i < k; i++) {
        const c = lerp(x0 + 0.7, x1 - 0.7, i / (k - 1));
        mb.box(c - 0.55, lod > 1 ? 0 : ph, lod > 1 ? za + 0.02 : z1 - 1.2, c + 0.55, H - 1.8, z1 - 0.12, 'xXzZ');
      }
      if (lod) return;
      at(mb, 0, 0, z1, 0, () => {
        mb.use(0xf2e4c0, M.PLAIN);
        disc(mb, 0, H - 0.2, 0.04, 1.35, 20);
        text(mb, '法', 0, H - 1.1, 0.05, 1.8, { hex: 0x8c5f4e });
      });
    });
    S.on(
      main,
      'f',
      (mb, L, lod) =>
        entrance(
          mb,
          L / 2,
          ph,
          0,
          { kind: 'lobby', w: Math.min(8, mw * 0.4), h: 3.7, depth: 0.8, accent: 0x8f6a4a, sign: false, plants: false },
          null,
          lod,
        ),
      1,
    );
    const run = flightRun(ph);
    S.claim(-mw / 2 - 1, z1, mw / 2 + 1, z1 + 0.6 + run);
    S.add((mb, lod) => flight(mb, -mw / 2 - 0.4, mw / 2 + 0.4, z1 + 0.6, ph, 0, lod));
    S.on(main, 'b', (mb, L, lod) => {
      rollerDoor(mb, L / 2 - 2, L / 2 + 2, 0, 0, 3.2, {}, lod);
      drain(mb, 0.8, 0.1, H - 0.3, 0, { n: 2 }, lod);
    });
    forecourt(S, 0, z1 + 0.6 + run, {
      w: 8,
      trees: ['tree_pine', 'tree_ginkgo', 'tree_camphor'],
      s: 0.65,
      art: rng.chance(0.5),
    });
    S.fence = { kind: rng.pick(['stone', 'bars', 'hedge']), h: 1.1, sides: 'rbl' };
  },
});
arch({
  id: 'civic_museum',
  zh: '美术馆',
  zones: { CIVIC: 0.9, TECH: 0.05 },
  int: [0, 1],
  fac: FAR.PLAIN,
  w: [32, 130],
  d: [28, 110],
  floors: [2, 4],
  floorH: 5,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([0xf4f1ea, 0xede7db, 0xe3e8ec, 0xc98468, 0xd9d4cc])),
      acc = rng.pick(ACC),
      wall = rng.pick([M.CONCRETE, M.PLASTER, M.TILE_SMALL, M.METAL_PANEL]),
      s = rng.chance(0.5) ? 1 : -1,
      fr = Math.max(clamp(D * 0.24, 7, 24), S.need() + 2.4),
      z1 = Z - fr,
      xo = Math.min(X - 3, 42),
      z0 = Math.max(-Z + 3, z1 - 52),
      dep = z1 - z0,
      n = xo > 24 ? 4 : 3,
      cw = (2 * xo) / n,
      lt = 5.2,
      rk = rng.pick(['saw', 'lean', 'barrel', 'flat']),
      high = rng.i(0, n - 1);
    for (let i = 0; i < n; i++) {
      const h = (i === high ? 5 * clamp(b.floors, 2, 4) + 1 : 7 + ((i * 5 + high * 3) % 4) * 1.1) + i * 0.03,
        back = ((i * 7 + high) % 3) * dep * 0.05,
        fwd = ((i * 3 + high) % 3) * 1.7,
        gl = (i + high) % 3 === 1,
        v = S.vol(-xo + i * cw, z0 + back, -xo + (i + 1) * cw, z1 - lt - 2 - fwd, h, {
          hex: i % 2 ? mixHex(hex, 0xffffff, 0.35) : hex,
          m: gl ? { f: M.CURTAIN_GRID, b: wall, l: wall, r: wall } : wall,
          bay: 2.4,
          fh: 4,
          ...(rk === 'flat' || (rk !== 'saw' && i % 2)
            ? { edge: { kind: 'coping', h: 0.7 }, clut: { density: 0.35, garden: i % 2 === 0 } }
            : {
                top: {
                  k: rk,
                  rise: rk === 'saw' ? 2.2 : 2.6,
                  axis: 'z',
                  high: 'b',
                  hex: rng.pick([0xb9c9d4, 0x9fb4c4, 0xc3ccd2]),
                  mat: M.ROOF_METAL,
                  over: 0.2,
                },
              }),
        });
    }
    const f = S.vol(-xo * 0.72 + s * xo * 0.2, z1 - lt - 8, xo * 0.72 + s * xo * 0.2, z1, 5.6, {
        hex: 0xe9ecee,
        m: { f: M.STORE_GLASS, b: M.PLASTER, l: M.STORE_GLASS, r: M.STORE_GLASS },
        bay: 2.4,
        fh: 5.6,
        edge: false,
        roof: 0xf0efe9,
      }),
      L = f.x1 - f.x0;
    S.add((mb, lod) => {
      if (lod > 1) return;
      mb.use(WHITE, M.METAL_PANEL).box(f.x0 - 1.2, 5.7, z1 - lt - 1.6, f.x1 + 1.2, 6.25, z1 + 2.6, 'xXyYzZ');
      if (!lod) {
        mb.use(0xe3e6e6, M.PLAIN);
        for (let i = 0; i < 6; i++) mb.cyl(lerp(f.x0, f.x1, (i + 0.5) / 6), 0, z1 + 2.1, 0.11, 5.7, 8, { cap: false });
      }
    });
    S.claim(f.x0 - 1.2, z1, f.x1 + 1.2, z1 + 2.7);
    S.entry(f, 'f', L * (0.5 - s * 0.2), { w: 6, h: 3.8, depth: 1.4, accent: acc });
    S.on(S.V[high], 'f', (mb, l, lod, r) => {
      const y = S.V[high].y1;
      text(mb, 'MUSEUM', l / 2, y - 2.2, 0.03, Math.min(1.5, l / 7), { hex: hex === 0xc98468 ? WHITE : INK }, lod);
    });
    S.on(f, 'f', (mb, l, lod, r) => {
      if (!lod) for (const k of [0.06, 0.94]) banner(mb, l * k, 5.2, 0.12, 1, { group: 'fun', vertical: true }, r, lod);
    });
    if (xo > 20) {
      const cx = -s * (xo - 6),
        cz = z1 - 1.4;
      if (cx - 5 > -X + 1 && cx + 5 < X - 1)
        S.drum(cx, cz, 4.8, 8.4, {
          hex: mixHex(acc, 0xffffff, 0.55),
          m: rng.pick([M.PLASTER, M.CURTAIN_FINS, M.TILE_SMALL]),
          fh: 8,
          seg: 22,
          roof: rng.pick(['flat', 'dome', 'cone']),
          rh: 2.2,
        });
    }
    S.on(S.V[0], 'b', (mb, l, lod) => {
      rollerDoor(mb, 1.5, 5.5, 0, 0, 3.8, {}, lod);
    });
    for (const id of ['sculpture', 'statue', 'sculpture'])
      S.toy(id, 3.4, 3.4, (x, z) => z - Math.abs(x) * 0.3, id === 'sculpture' ? rng.pick(ACC) : undefined);
    S.ground = { kind: rng.pick(['grass', 'paving', 'gravel']) };
    const gx = f.x0 + L * (0.5 - s * 0.2);
    forecourt(S, gx, z1 + 2.7, { w: 6, s: 0.65, trees: ['tree_zelkova', 'tree_sakura', 'tree_pine'], flags: 0 });
    S.scatter(14, ['tree_zelkova', 'tree_pine', 'tree_round_s'], 0.65);
    S.fence = rng.chance(0.5) ? { kind: 'hedge', h: 0.8, sides: 'rbl' } : null;
  },
});
arch({
  id: 'civic_embassy',
  zh: '使馆花园别墅',
  zones: { CIVIC: 0.8, HILLSIDE: 0.01 },
  int: [0.2, 1],
  fac: FAR.HOUSE,
  slope: undefined,
  w: [26, 64],
  d: [24, 60],
  floors: [2, 4],
  floorH: 3.7,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([0xf4f1ea, 0xf2e4d0, 0xf6e6b8, 0xe9d9c3, 0xcfe0f2, 0xd98b66])),
      stone = WHITE,
      rh = rng.pick([0x5f6f88, 0x6f9a94, 0xb5614c, 0x7a6a78]),
      n = clamp(b.floors, 2, 4),
      H = 0.66 + n * 3.7,
      ph = 0.66,
      w = clamp(W * 0.56, 14, 30),
      dep = clamp(D * 0.36, 9, 17),
      s = rng.chance(0.5) ? 1 : -1,
      cx = -s * clamp(X - w / 2 - 3, 0, W * 0.12),
      fr = Math.max(clamp(D * 0.36, 9, 22), S.need() + 6),
      z1 = Z - fr,
      z0 = Math.max(-Z + 2.4, z1 - dep),
      wm = rng.pick([M.WIN_DOUBLE, M.WIN_ARCH, M.WIN_PUNCHED]);
    const v = S.vol(cx - w / 2, z0, cx + w / 2, z1, H, {
        hex,
        m: wm,
        bay: 3,
        fh: 3.7,
        g: { h: ph, m: M.STONE, hex: stone },
        led: { sides: 'frbl', d: 0.2, h: 0.28, hex: stone, from: 3.7 },
        pier: { sides: 'f', bay: w / 2 - 0.1, w: 0.7, d: 0.24, hex: stone },
        top: {
          k: 'hip',
          rise: Math.min(4.6, dep * 0.32),
          axis: 'x',
          hex: rh,
          mat: rng.pick([M.ROOF_TILE, M.ROOF_SHINGLE, M.ROOF_METAL]),
          over: 0.7,
        },
      }),
      ww = Math.min(8, X - 1.6 - w / 2 + s * cx);
    if (ww > 4.6) {
      const a = s > 0 ? v.x1 : v.x0 - ww;
      S.vol(a, z0 + 1.6, a + ww, z1 - 2.4, 0.66 + 3.7, {
        hex: mixHex(hex, 0xffffff, 0.3),
        m: wm,
        bay: 2.8,
        fh: 3.7,
        g: { h: ph, m: M.STONE, hex: stone },
        edge: { kind: 'rail', h: 1.1 },
      });
    }
    const pw = Math.min(8.4, w * 0.45);
    S.vol(cx - pw / 2 - 0.3, z1, cx + pw / 2 + 0.3, z1 + 3.2, ph, {
      hex: stone,
      m: M.STONE,
      edge: false,
      roof: 0xe2ded6,
      roofMat: M.PAVING,
    });
    S.portico(cx - pw / 2, cx + pw / 2, z1 + 0.02, z1 + 2.8, ph, ph + 4.1, 4, {
      hex: stone,
      ent: 0.7,
      r: 0.24,
      ped: rng.chance(0.5) ? pw * 0.16 : 0,
      k: rng.pick(['round', 'square']),
    });
    S.on(v, 'f', (mb, L, lod) => door(mb, L / 2, ph, 0, 1.8, 2.7, { kind: 'double', hex: 0x8f6a4a }, lod), 0);
    const run = flightRun(ph);
    S.claim(cx - pw / 2 - 0.4, z1, cx + pw / 2 + 0.4, z1 + 3.2 + run);
    S.add((mb, lod) => flight(mb, cx - pw / 2 + 0.3, cx + pw / 2 - 0.3, z1 + 3.2, ph, 0, lod));
    S.on(v, 'b', (mb, L, lod) => {
      drain(mb, 0.6, 0.1, H - 0.3, 0, { shoe: true }, lod);
      door(mb, L * 0.34, 0, 0, 1, 2.1, { kind: 'flat' }, lod);
    });
    S.gate(cx, 4.4, 'ramp');
    S.area('gravel', cx - 2.2, z1, cx + 2.2, Z);
    if (fr > 15) {
      const y = z1 + 3.2 + run + 3;
      S.furn('fountain', cx, y + 1.4, 0, 5, 5, 2.1);
      S.area('gravel', cx - 4.4, y - 2.8, cx + 4.4, y + 5.6);
    }
    S.furn('kiosk', clamp(cx + s * 4.2, -X + 2, X - 2), Z - 2.2, 0, 2.6, 2.6);
    const fx = cx - s * 5.4;
    S.flags(clamp(fx, -X + 3, X - 3), Z - 2.4, 1, 10);
    for (const q of [-1, 1]) {
      const [a, c] = mir(q, 3.6, 3.6 + Math.min(9, X - 6));
      S.bed(cx + a, z1 + 4.6, cx + c, z1 + 5.7, { hedge: true });
      S.bed(cx + a, z1 + 6.4, cx + c, z1 + 8, {});
    }
    S.park([4, 3, 2], (x, z) => -z + s * x * 0.5);
    const T = S.fit(11.6, 6.6, (x, z) => -z, 0.6);
    if (T && b.w > 40) {
      S.foot.push(T);
      S.add((mb, lod) => poolDeck(mb, T, 0, 0.3, lod, { hut: 0, lanes: 1, hex: 0xe6ddd0, fenceKind: 'pipe', b }));
    }
    S.ground = { kind: 'grass' };
    S.row('frbl', {
      step: 5.5,
      inset: 2,
      id: ['tree_camphor', 'tree_pine', 'tree_zelkova', 'tree_round_s'],
      s: 0.6,
      pit: false,
    });
    S.scatter(12, ['tree_camphor', 'tree_sakura', 'tree_round_s', 'tree_pine'], 0.6);
    S.fence = { kind: rng.pick(['plaster', 'stone', 'brick', 'bars']), h: 2, gate: 'bars', open: 0 };
    if (S.fence.kind === 'stone') S.fence.kind = 'brick';
  },
});
arch({
  id: 'civic_pool',
  zh: '市民泳池',
  zones: { CIVIC: 0.45, TECH: 0.03, RESORT: 0.05, DANCHI: 0.03 },
  int: [0, 1],
  fac: FAR.CURTAIN,
  w: [44, 130],
  d: [40, 110],
  floors: [1, 3],
  floorH: 4.2,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([0xf4f1ea, 0xe3e8ec, 0xcfdce8, 0xdce6e2])),
      acc = rng.pick([0x2f7fc9, 0x35a3a8, 0xef8a4a, 0xf2b33c]),
      s = rng.chance(0.5) ? 1 : -1,
      hw = clamp(W * 0.4, 18, 38),
      hd = clamp(D * 0.52, 20, 52),
      fr = Math.max(6, S.need() + 2.4),
      [x0, x1] = mir(s, X - 2.8 - hw, X - 2.8),
      z1 = Z - fr,
      z0 = z1 - hd,
      H = 8 + clamp(b.floors, 1, 3) * 0.8,
      rk = rng.pick(['barrel', 'lean', 'gable']),
      v = S.vol(x0, z0, x1, z1 - 5, H, {
        hex,
        m: { f: M.WIN_RIBBON, b: M.CURTAIN_GRID, l: M.CURTAIN_GRID, r: M.CURTAIN_GRID },
        bay: 3,
        fh: 4,
        pier: { sides: 'lr', bay: 6, d: 0.5, w: 0.5, hex: WHITE },
        top: {
          k: rk,
          rise: hw * 0.17,
          axis: 'z',
          high: s > 0 ? 'r' : 'l',
          hex: rng.pick([0x8fb8d8, 0xa9c4d8, 0x6f9a94]),
          mat: M.ROOF_METAL,
          over: 0.4,
        },
      }),
      f = S.vol(x0 + 1.4, z1 - 5, x1 - 1.4, z1, 4.6, {
        hex: mixHex(hex, 0xffffff, 0.3),
        m: { f: M.STORE_GLASS, b: M.PLASTER, l: M.WIN_PUNCHED, r: M.WIN_PUNCHED },
        bay: 2.6,
        fh: 4.6,
        edge: { kind: 'plain', h: 0.9, hex: acc },
      });
    S.entry(f, 'f', (f.x1 - f.x0) / 2, { w: 6, h: 3.5, depth: 2.4, accent: acc });
    S.on(f, 'f', (mb, L, lod) => text(mb, 'POOL 水', L * 0.2, 4.7, 0.03, 0.62, { hex: WHITE, glow: true }, lod));
    const [a, c] = mir(s, -X + 2.6, X - 2.8 - hw - 3),
      bw = c - a,
      big = bw > 32 && D > 60;
    let q = null;
    if (big) q = [a + 1, z1 - 28, a + Math.min(bw - 1, 56), z1 - 5];
    else q = [a + 0.5, z1 - Math.min(31, D - 16), a + Math.min(bw, 21), z1 - 4];
    if (q[3] - q[1] > 12 && q[2] - q[0] > 9) {
      const Q = { x0: q[0], z0: q[1], x1: q[2], z1: q[3] };
      S.claim(Q.x0, Q.z0, Q.x1, Q.z1);
      S.foot.push(Q);
      S.add((mb, lod) => poolDeck(mb, Q, 0, 0.35, lod, { hut: 0, lanes: 7, accent: acc, hex: 0xe2e6e0, b }));
    }
    // paddling pool and slide tower in the lawn behind
    const P = S.fit(15, 12, (x, z) => -z - s * x * 0.4, 0.8) || S.fit(10, 9, (x, z) => -z, 0.6);
    if (P) {
      const px = (P.x0 + P.x1) / 2,
        pz = (P.z0 + P.z1) / 2,
        hx = (P.x1 - P.x0) / 2,
        hz = (P.z1 - P.z0) / 2;
      S.foot.push(P);
      const pts = (k, n) =>
        Array.from({ length: n }, (_, i) => {
          const t = (i / n) * TAU,
            r = (0.84 + 0.12 * Math.sin(t * 3 + 1)) * k;
          return [px + Math.cos(t) * hx * r, pz + Math.sin(t) * hz * r];
        });
      S.add((mb, lod) => {
        if (lod > 1) {
          mb.use(0x6fc4ea, M.WATER_STILL).poly(pts(1, 8), 0.35);
          return;
        }
        const n = lod ? 12 : 28,
          o = pts(1, n),
          R = o.map(([x, z]) => {
            const t = Math.atan2((z - pz) / hz, (x - px) / hx),
              m = 1 / Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t)));
            return [px + Math.cos(t) * hx * m, pz + Math.sin(t) * hz * m];
          });
        mb.use(0xe6ddd0, M.TILE_SMALL);
        ringFlat(mb, R, o, 0);
        mb.use(0xa9dcf0, M.TILE_SMALL);
        for (let i = 0; i < n; i++) {
          const u = o[i],
            w = o[(i + 1) % n];
          mb.quad([u[0], -0.25, u[1]], [w[0], -0.25, w[1]], [w[0], 0, w[1]], [u[0], 0, u[1]]);
        }
        for (const [cx, cz] of [
          [P.x0, P.z0],
          [P.x1, P.z0],
          [P.x1, P.z1],
          [P.x0, P.z1],
        ]) {
          let best = 0,
            bd = 1e9;
          for (let i = 0; i < n; i++) {
            const A = R[i],
              B = R[(i + 1) % n];
            const onDiff =
              Math.abs(A[0] - B[0]) > 1e-3 && Math.abs(A[1] - B[1]) > 1e-3
                ? Math.hypot(A[0] + B[0] - 2 * cx, A[1] + B[1] - 2 * cz)
                : 1e9;
            if (onDiff < bd) {
              bd = onDiff;
              best = i;
            }
          }
          if (bd < 1e8) {
            const A = R[best],
              B = R[(best + 1) % n];
            mb.use(0xe6ddd0, M.TILE_SMALL).tri([cx, 0, cz], [A[0], 0, A[1]], [B[0], 0, B[1]]);
          }
        }
        mb.use(0x6fc4ea, M.WATER_STILL).poly(o, -0.18);
        if (lod) return;
        mb.use(acc, M.PLAIN).cyl(px, -0.2, pz, 0.12, 2.6, 8);
        mb.use(0xf2b33c, M.PLAIN).cyl(px, 2.2, pz, 1.6, 0.6, 14, { r1: 0.1, capBottom: true });
      });
    }
    const T = S.fit(8.4, 8.4, (x, z) => -s * x - z, 0.5);
    if (T)
      S.add((mb, lod) => {
        const x = (T.x0 + T.x1) / 2,
          z = (T.z0 + T.z1) / 2;
        if (lod > 1) return;
        mb.use(STEEL, M.PLAIN);
        for (const i of [-1, 1]) for (const j of [-1, 1]) mb.cbox(x + i * 1.1, 0, z + j * 1.1, 0.16, 6, 0.16, 'xXzZ');
        mb.use(acc, M.METAL_PANEL).cbox(x, 6, z, 2.7, 0.2, 2.7);
        mb.use(0xf2b33c, M.ROOF_METAL).cyl(x, 8.2, z, 2, 1.3, 4, {
          r1: 0.04,
          capBottom: true,
          a0: Math.PI / 4,
          a1: Math.PI / 4 + TAU,
        });
        const N = lod ? 10 : 30,
          pt = (i) => {
            const t = i / N,
              g = t * TAU * 1.6 + 1.2,
              r = 2.0 + 1.5 * Math.min(1, t * 3);
            return [x + Math.cos(g) * r, 6.1 - t * 5.6, z + Math.sin(g) * r];
          };
        mb.use(0x4fa8e0, M.PLAIN);
        for (let i = 0; i < N; i++) beam(mb, pt(i), pt(i + 1), 0.9, 0.3);
        mb.use(0xe3e6e6, M.PLAIN);
        if (!lod)
          for (const i of [-1, 1])
            for (const j of [-1, 1]) mb.cbox(x + i * 1.1, 6.2, z + j * 1.1, 0.08, 2, 0.08, 'xXzZ');
      });
    S.ground = { kind: 'grass' };
    S.area('paving', -X, z1 - 2.4, X, Z);
    for (let i = 0; i < 5; i++) {
      const u = S.fit(2.6, 2.6, () => S.r.next(), 0.6);
      if (u)
        S.add((mb, lod, r) => {
          if (lod) return;
          const x = (u.x0 + u.x1) / 2,
            z = (u.z0 + u.z1) / 2;
          mb.use(0xf6f4ee, M.PLAIN);
          rod(mb, x, 0, 2.3, z, 0.04);
          mb.use(r.pick(ACC), M.PLAIN).cyl(x, 2.1, z, 1.3, 0.5, 8, { r1: 0.05, capBottom: true });
          mb.use(0xf6f4ee, M.PLAIN).cbox(x + 0.8, 0.25, z, 0.6, 0.08, 1.8, 'xXyYzZ');
          mb.cbox(x + 0.8, 0, z, 0.4, 0.25, 1.4, 'xXzZ');
        });
    }
    forecourt(S, (f.x0 + f.x1) / 2, z1, {
      w: 6,
      flags: 2,
      art: false,
      trees: ['tree_palm', 'tree_zelkova', 'tree_round_s'],
      s: 0.6,
    });
    S.scatter(12, ['tree_palm', 'tree_zelkova'], 0.6);
    S.fence = { kind: rng.pick(['mesh', 'metal', 'hedge']), h: 1.6, sides: 'rbl' };
  },
});
arch({
  id: 'civic_post',
  zh: '邮政局',
  zones: { CIVIC: 0.5, MIXED: 0.022, COMMERCIAL: 0.018, RES_MID: 0.008, SUBURB: 0.005 },
  int: [0, 1],
  fac: FAR.PUNCHED,
  w: [14, 60],
  d: [14, 50],
  floors: [2, 6],
  floorH: 3.8,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([0xf4f1ea, 0xede7db, 0xe3e8ec, 0xd98b66, 0xe9d9c3])),
      red = 0xd9402e,
      n = clamp(b.floors, 2, 6),
      H = 4.4 + (n - 1) * 3.8,
      s = rng.chance(0.5) ? 1 : -1,
      yard = W > 22,
      sm = yard ? clamp(W * 0.3, 7.4, 16) : 1.2,
      fr = Math.max(D > 26 ? 6.4 : 2.6, S.need('steps') + 1.4),
      [x0, x1] = mir(s, -X + 1.3, X - sm),
      z1 = Z - fr,
      z0 = Math.max(-Z + 1.6, z1 - 26),
      m = rng.pick([M.WIN_PUNCHED, M.WIN_RIBBON, M.WIN_DOUBLE]),
      w = x1 - x0;
    const v = S.vol(x0, z0, x1, z1, H, {
      hex,
      m: { f: m, b: M.WIN_PUNCHED, l: M.WIN_SMALL, r: M.WIN_SMALL },
      bay: 3,
      fh: 3.8,
      g: { h: 4.4, m: { f: M.STORE_GLASS, b: M.PLASTER, l: M.PLASTER, r: M.PLASTER } },
      pier: rng.chance(0.5) ? { sides: 'f', bay: 6, w: 0.5, d: 0.25, y0: 4.4 } : null,
      clut: { density: 0.6 },
      edge: { kind: rng.pick(['coping', 'rail', 'cornice']), h: 1 },
    });
    S.on(
      v,
      'f',
      (mb, L, lod) => {
        if (lod < 2) mb.use(red, M.METAL_PANEL).box(0.1, 3.5, 0, L - 0.1, 4.6, lod ? 0.12 : 0.34, lod ? 'Z' : 'xXyYZ');
        text(mb, '〒 POST', L / 2, 3.7, 0.34, 0.7, { hex: 0xf8f4ea, glow: true }, lod);
      },
      1,
    );
    S.entry(v, 'f', w * 0.5, { w: Math.min(4.6, w * 0.4), h: 3.1, depth: 1.5, accent: red });
    S.on(v, s > 0 ? 'l' : 'r', (mb, L, lod) => {
      text(mb, '〒', L / 2, H - 2.6, 0.02, 1.8, { hex: red }, lod);
    });
    if (yard) {
      const ds = s > 0 ? 'r' : 'l',
        L = z1 - z0;
      S.on(
        v,
        ds,
        (mb, l, lod) => {
          const k = Math.max(1, Math.min(3, Math.floor((l - 3) / 4)));
          for (let i = 0; i < k; i++)
            rollerDoor(mb, 1.6 + i * 4, 4.8 + i * 4, 0, 0, 3.2, { hex: 0xd3dade, open: i ? 0 : 0.7 }, lod);
          if (!lod) mb.use(0x9fb4c4, M.METAL_PANEL).box(1.2, 3.5, 0, 1.2 + k * 4 + 0.2, 3.62, 1.8, 'xXyYZ');
        },
        1,
      );
      const [a, c] = mir(s, X - sm + 0.5, X - 0.6);
      S.gate((a + c) / 2, 4.4, 'ramp');
      S.area('asphalt', a - 0.5, -Z, c + 0.6, Z);
      for (let i = 0; i < 4; i++) {
        const z = -Z + 2 + i * 2.8;
        if (z < Z - 9 && rng.chance(0.8))
          S.car(
            rng.pick(['van_delivery', 'truck_kei', 'van_delivery', 'scooter']),
            s > 0 ? c - 3 : a + 3,
            z,
            -s * HALF,
          );
      }
    }
    const ex = x0 + w * 0.5;
    S.gate(ex, 2.4, 'steps');
    S.claim(ex - 1.4, z1, ex + 1.4, Z);
    S.small('postbox', ex + 2.4, z1 + 0.8, 0, 0.8, 0.8);
    S.small('scooter', ex - 2.2, Z - 1.4, 0, 0.8, 1.9);
    S.small('scooter', ex - 3.2, Z - 1.4, 0, 0.8, 1.9);
    S.small('bicycle_parked', ex + 3.4, Z - 1.4, 0, 0.7, 1.8);
    if (fr > 6 && s * ex < 0 + X) S.cars(s > 0 ? x0 : ex + 4.2, s > 0 ? ex - 4.2 : x1, Z - 5.4, 1);
    S.on(v, 'b', (mb, L, lod, r) => {
      drain(mb, 0.6, 0.1, H - 0.2, 0, { shoe: true }, lod);
      acColumn(mb, L * 0.6, 0, 4.9, n - 1, 3.8, {}, r, lod);
      door(mb, L * 0.3, 0, 0, 1, 2.1, { kind: 'metal' }, lod);
    });
    if (z0 + Z > 12.4) S.park([8, 5, 3], (x, z) => -z);
    S.row('fblr', { step: 7, inset: 1.4, id: ['tree_round_s', 'tree_ginkgo'], s: 0.42 });
    S.fence = { kind: rng.pick(['mesh', 'block', 'metal']), h: 1.4, sides: 'rbl' };
  },
});
arch({
  id: 'civic_chapel',
  zh: '陵园礼拜堂',
  zones: { CIVIC: 0.12, HILLSIDE: 0.02, RES_HIGH: 0.01 },
  int: [0, 1],
  fac: FAR.HOUSE,
  w: [26, 70],
  d: [24, 70],
  floors: [1, 2],
  floorH: 4,
  plan(S, b, rng) {
    const { X, Z } = S,
      W = b.w,
      D = b.d,
      hex = vary(rng, rng.pick([0xf4f1ea, 0xede7db, 0xe9d9c3])),
      rh = rng.pick([0x5f6f88, 0x4f6a72, 0x8c5f4e, 0x7f93a8]),
      s = rng.chance(0.5) ? 1 : -1,
      w = clamp(W * 0.3, 9, 13),
      l = clamp(D * 0.42, 11, 22),
      fr = Math.max(clamp(D * 0.3, 7, 16), S.need() + 2),
      z1 = Z - fr,
      z0 = z1 - l,
      cx = s * W * 0.12,
      H = 4.2 + b.floors * 0.6,
      steep = w * rng.f(0.6, 0.85),
      v = S.vol(cx - w / 2, z0, cx + w / 2, z1, H, {
        hex,
        m: { f: M.PLASTER, b: M.PLASTER, l: M.WIN_ARCH, r: M.WIN_ARCH },
        bay: 3,
        fh: H,
        top: { k: 'gable', rise: steep, axis: 'z', hex: rh, mat: M.ROOF_SHINGLE, over: 0.7, gable: hex },
        pier: { sides: 'lr', bay: 3, d: 0.35, w: 0.45 },
      });
    S.on(
      v,
      'f',
      (mb, L, lod) => {
        if (lod) {
          mb.use(0xbfe0f2, M.GLASS).tri([L * 0.28, H, 0.1], [L * 0.72, H, 0.1], [L / 2, H + steep * 0.56, 0.1]);
          return;
        }
        door(mb, L / 2, 0, 0, 2.2, 2.7, { kind: 'double', hex: 0x8f6a4a, canopy: 1.6 });
        mb.use(0xbfe0f2, M.GLASS).tri([L * 0.25, H, 0.06], [L * 0.75, H, 0.06], [L / 2, H + steep * 0.62, 0.06]);
        mb.use(0x8f6a4a, M.WOOD);
        for (const k of [0.34, 0.5, 0.66])
          mb.box(
            L * k - 0.05,
            H,
            0.06,
            L * k + 0.05,
            H + steep * 0.62 * (1 - Math.abs(k - 0.5) * 4) - 0.05,
            0.14,
            'xXZ',
          );
        mb.box(L * 0.22, H - 0.18, 0, L * 0.78, H, 0.16, 'xXyYZ');
      },
      1,
    );
    const tx = cx - s * (w / 2 + 2.4),
      tH = H + steep + rng.f(4, 7),
      t = S.vol(tx - 1.5, z1 - 5, tx + 1.5, z1 - 2, tH, {
        hex: mixHex(hex, 0xffffff, 0.4),
        m: M.PLASTER,
        top: { k: 'hip', rise: 3, hex: rh, over: 0.3, mat: M.ROOF_METAL },
      });
    S.on(t, 'f', (mb, L, lod) => {
      if (lod) return;
      mb.use(0x55657e, M.PLAIN).box(L / 2 - 0.7, tH - 2.6, 0.03, L / 2 + 0.7, tH - 0.7, 0.03, 'Z');
      mb.use(0xc79a4a, M.PLAIN).cyl(L / 2, tH - 2.1, 0.12, 0.38, 0.8, 10, { r1: 0.18 });
    });
    S.vol(tx - 0.9 < cx ? tx + 1.5 : cx + w / 2, z1 - 4.4, tx - 0.9 < cx ? cx - w / 2 : tx - 1.5, z1 - 2.6, 3, {
      hex,
      m: M.WIN_ARCH,
      bay: 0.9,
      fh: 3,
      edge: { kind: 'curb' },
    });
    // hall for guests, walls of urns, rows of stones in the lawn
    const [a, c] = mir(s, cx * s + w / 2 + 5, X - 2.6);
    if (c - a > 6)
      S.vol(a, z0 + 1, c, z0 + 1 + Math.min(10, l - 2), 3.6, {
        hex: mixHex(hex, 0xc79a6c, 0.3),
        m: { f: M.STORE_GLASS, b: M.WIN_PUNCHED, l: M.WOOD, r: M.WOOD },
        bay: 2.4,
        fh: 3.6,
        top: { k: 'hip', rise: 1.8, axis: 'x', hex: rh, over: 0.8 },
      });
    S.gate(cx, 4.4, 'ramp');
    S.area('gravel', cx - 2.2, z1, cx + 2.2, Z);
    S.furn('fountain', cx + s * 7, z1 + fr * 0.45, 0, 4.6, 4.6, 1.8);
    for (let i = 0; i < 26; i++) {
      const row = i % 13,
        zz = -Z + 3 + Math.floor(i / 13) * 3,
        x = -X + 3 + row * ((W - 6) / 13);
      if (S.free(x - 0.7, zz - 0.6, x + 0.7, zz + 1)) {
        S.claim(x - 0.7, zz - 0.6, x + 0.7, zz + 1);
        S.add((mb, lod, r) => {
          if (lod) return;
          const g = r.pick([0xb9c0c2, 0xa9b2b8, 0xcfd3d2]);
          mb.use(g, M.STONE).cbox(x, 0, zz, 0.95, 0.22, 0.95, 'xXYzZ');
          mb.cbox(x, 0.22, zz, 0.42, r.f(0.7, 1.05), 0.36, 'xXYzZ');
          mb.use(r.pick([0xf2a9c0, 0xf2c33c, 0xf8f4ea]), M.LEAVES).cbox(
            x + 0.32,
            0.22,
            zz + 0.3,
            0.12,
            0.3,
            0.12,
            'xXYzZ',
          );
        });
      }
    }
    S.ground = { kind: 'grass' };
    S.park([6, 4], (x, z) => z - s * x * 0.5);
    S.small('bench', cx - 4, z1 + 3, 0, 1.9, 0.8);
    S.small('bench', cx + 3.6, z1 + 1.4, 0, 1.9, 0.8);
    S.row('frbl', {
      step: 5,
      inset: 1.8,
      id: ['tree_cedar', 'tree_sakura', 'tree_pine', 'tree_cedar'],
      s: 0.5,
      pit: false,
    });
    S.scatter(10, ['tree_sakura', 'tree_pine', 'tree_round_s'], 0.55);
    S.fence = { kind: rng.pick(['hedge', 'stone', 'plaster']), h: 1.2, sides: 'rbl' };
  },
});
archetypes.forEach(fitFar); // far boxes follow the mesh of lod 2
