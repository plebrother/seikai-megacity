// Science parks and universities (zone TECH; a few in CIVIC and INDUSTRIAL): laboratories, faculties, library, lecture halls, clean-room factory, data centre, observatory, greenhouses, sports ground, campus squares (use 'quad').
//
// How a building is made (the Site of civic.js with campus parts added). plan(S, b, rng) decides everything and runs alike for every lod and for far(): volumes S.vol(...), claimed ground, closures S.add((mb, lod, r) => ...).
//  - lay(S) divides the lot: front garden, service drive on one side with bays, court behind. It returns the box that is left for the building. finish(S) plants and furnishes what is still free.
//  - Volumes are boxes for massing() of the kit, drawn by mass(). S.roof() puts a thing on a flat roof where nothing stands yet, S.on() draws on one wall, S.fit() finds free ground.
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
  sheet,
  strip,
  lotBase,
  fence,
  fenceLot,
  gate,
  bikeShed,
  plantBed,
  parkedCars,
  prop,
  door,
  loadingDock,
  entrance,
  exteriorStair,
  straightStair,
  ductRiser,
  fins,
  bands,
  ivy,
  massing,
  parapet,
  gableRoof,
  hipRoof,
  barrelRoof,
  leanTo,
  sawtooth,
  railing,
  roofClutter,
  roofGarden,
  solarArray,
  chiller,
  coolingTower,
  fasciaSign,
  cafeTables,
  awning,
  chimney,
  vary,
} from '../../core/buildkit.js';
export const family = 'tech';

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
    if (lod < 2) soffits(mb, this.V);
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
        if (e && (e.sides || 'f').includes(w.side)) {
          const h = e.h ?? 0.16,
            d = e.d ?? 0.4,
            base = v.g ? gy : Y0;
          for (let y = base + (e.from ?? (v.g ? 0 : fh)) + 0.034 + (i % 5) * 0.021; y < v.y1 - 0.5; y += fh) {
            if (y - h < w.y0 + 0.05 || y > w.y1 - 0.2) continue;
            (V[i].ly ||= []).push(y, y - h);
            mb.use(e.hex ?? WHITE, M.PLASTER).box(0.06, y - h, 0, l - 0.06, y, d, 'xXyYZ');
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
          const n = Math.max(1, Math.round(l / (p.bay ?? v.bay))),
            k = p.w ?? 0.36,
            y0 = Math.max(w.y0, p.y0 ?? -1e3);
          for (let j = 0; j <= n; j++) {
            const x = clamp((l * j) / n, k / 2 + 0.04, l - k / 2 - 0.04),
              X = lerp(w.x0, w.x1, x / l),
              Z = lerp(w.z0, w.z1, x / l),
              h = (V[i].holes || []).find((q) => X > q[0] && X < q[2] && Z > q[1] && Z < q[3]);
            mb.use(p.hex ?? v.hex, p.mat ?? M.PLASTER).box(
              x - k / 2,
              h ? Math.max(y0, Y0 + h[4]) : y0,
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

// ------------------------------------------------------------------------------------------------ letters, clocks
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
  0: [
    [0, 0, 0, 6],
    [4, 0, 4, 6],
    [0, 6, 4, 6],
    [0, 0, 4, 0],
  ],
  2: [
    [0, 6, 4, 6],
    [4, 6, 4, 3],
    [4, 3, 0, 3],
    [0, 3, 0, 0],
    [0, 0, 4, 0],
  ],
  3: [
    [0, 6, 4, 6],
    [4, 6, 4, 0],
    [0.6, 3, 4, 3],
    [0, 0, 4, 0],
  ],
  4: [
    [0, 6, 0, 2.6],
    [0, 2.6, 4, 2.6],
    [3, 6, 3, 0],
  ],
  5: [
    [4, 6, 0, 6],
    [0, 6, 0, 3],
    [0, 3, 4, 3],
    [4, 3, 4, 0],
    [4, 0, 0, 0],
  ],
  6: [
    [4, 6, 0, 6],
    [0, 6, 0, 0],
    [0, 0, 4, 0],
    [4, 0, 4, 3],
    [4, 3, 0, 3],
  ],
  7: [
    [0, 6, 4, 6],
    [4, 6, 1.6, 0],
  ],
  8: [
    [0, 0, 0, 6],
    [4, 0, 4, 6],
    [0, 6, 4, 6],
    [0, 0, 4, 0],
    [0, 3, 4, 3],
  ],
  本: [
    [4, 8, 4, 0],
    [0.6, 5.9, 7.4, 5.9],
    [4, 5.9, 0.6, 1.4],
    [4, 5.9, 7.4, 1.4],
    [2.5, 1.8, 5.5, 1.8],
  ],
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

// ------------------------------------------------------------------------------------------------ yard furniture (origin on the ground, front +z)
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
  fountain(mb, R = 2.6) {
    mb.use(0xdcdfe0, M.STONE);
    mb.cyl(0, 0, 0, R, 0.55, 20, { cap: false });
    ringFlat(mb, oval(0, 0, R, R, 5), oval(0, 0, R - 0.3, R - 0.3, 5), 0.55);
    mb.use(0x7cc4e8, M.WATER_STILL).cyl(0, 0.38, 0, R - 0.28, 0.01, 20);
    mb.use(0xe3e6e6, M.STONE).cyl(0, 0.38, 0, 0.3, 1.1, 10, { r1: 0.2 });
    mb.cyl(0, 1.48, 0, 0.35, 0.25, 12, { r1: R * 0.38, capBottom: true });
    mb.use(0xc9e8f6, M.PLAIN).cyl(0, 1.73, 0, 0.16, 0.7, 7, { r1: 0.03 });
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
  (v.holes ||= []).push([x - k - 0.5, z - k - 0.5, x + k + 0.5, z + k + 0.5, h + 1]);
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
  });
  return def;
}
/** The same design on lots with a fixed use, or with other limits. */
const twin = (def, o) => arch({ ...def, ...o });
const GINKGO = 'tree_ginkgo',
  GLZ = [0xcfe6f2, 0xbfe0f0, 0xd6ecee];

// ------------------------------------------------------------------------------------------------ campus parts
/** Undersides of volumes that hang in the air: the part of the floor no lower volume carries. */
function soffits(mb, V) {
  for (const v of V) {
    if (v.y0 < 2.2 || v.noSoffit) continue;
    const S = V.filter(
        (o) =>
          o !== v &&
          o.y0 < v.y0 - 0.01 &&
          o.y1 > v.y0 - 0.02 &&
          o.x0 < v.x1 &&
          o.x1 > v.x0 &&
          o.z0 < v.z1 &&
          o.z1 > v.z0,
      ),
      cut = (k0, k1, a, b) =>
        [...new Set([a, b, ...S.flatMap((o) => [o[k0], o[k1]]).filter((q) => q > a + 1e-3 && q < b - 1e-3)])].sort(
          (p, q) => p - q,
        ),
      X = cut('x0', 'x1', v.x0, v.x1),
      Z = cut('z0', 'z1', v.z0, v.z1);
    mb.use(mixHex(v.hex, 0xffffff, 0.35), M.METAL_PANEL);
    for (let i = 1; i < X.length; i++)
      for (let j = 1; j < Z.length; j++) {
        const x = (X[i] + X[i - 1]) / 2,
          z = (Z[j] + Z[j - 1]) / 2;
        if (!S.some((o) => x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1))
          mb.box(X[i - 1], v.y0, Z[j - 1], X[i], v.y0, Z[j], 'y');
      }
  }
}
/**
 * Divides the lot: front garden, service drive with bays on one side, court behind. Returns the box for the building { x0, z0, x1, z1, sg (side of the drive), court }.
 * fr: depth of the front garden as a share of the lot, frMin / frMax its limits; bk, side: free strips; drive, court: probabilities; base: ground.
 */
function lay(S, { fr = 0.2, frMin = 5, frMax = 17, bk = 2.4, side = 2.4, drive = 0.85, court = 0.6, base } = {}) {
  const r = S.r,
    { X, Z } = S,
    D = 2 * Z,
    W = 2 * X,
    sg = r.sign(),
    k = Array.from({ length: 6 }, () => r.next()),
    nd = S.need('steps') + 2.6;
  S.ground = { kind: base ?? (k[0] < 0.7 ? 'grass' : 'paving') };
  const E = {
    x0: -X + side,
    x1: X - side,
    z0: -Z + bk,
    z1: Z - clamp(D * fr * (0.8 + k[1] * 0.45), Math.max(frMin, nd), Math.max(frMax, nd)),
    sg,
    court: null,
    drive: false,
  };
  S.E = E;
  if (k[2] < drive && W > 46) {
    const dw = 4.2,
      a = sg > 0 ? X - 0.7 - dw : -X + 0.7,
      deep = D > 47 && k[4] < court,
      bays = W > 70 && k[3] < 0.65,
      inn = sg > 0 ? a : a + dw;
    E.drive = true;
    S.gate(a + dw / 2, dw, 'ramp');
    S.claim(a, -Z + 0.6, a + dw, Z);
    S.area('asphalt', a, -Z + 0.6, a + dw, Z);
    let used = 0.7 + dw + 1.4;
    if (deep) {
      const z1 = -Z + 11.6,
        x0 = -X + 0.8,
        x1 = X - 0.8;
      S.area('asphalt', x0, -Z + 0.6, x1, z1);
      S.claim(x0, -Z + 0.6, x1, z1);
      const A = sg > 0 ? x0 + 0.4 : a + dw - 2.6,
        n = Math.floor((W - dw - 6) / 2.5),
        m = Math.max(2, Math.floor(n * (0.4 + k[5] * 0.6))),
        X0 = sg > 0 ? A : x1 - 0.4 - m * 2.5;
      S.add((mb, lod, q) => parkedCars(mb, X0, X0 + m * 2.5, -Z + 0.9, 0, { fill: 0.65 }, q, lod));
      E.z0 = -Z + 12.6;
      E.court = { x0, x1, z0: -Z + 6.2, z1 };
    }
    if (bays) {
      const z0 = E.z0 + 1,
        z1 = Math.min(E.z1, Z - S.rd - 2),
        n = Math.floor((z1 - z0) / 2.5);
      if (n > 2) {
        S.carsZ(inn - (sg > 0 ? 5.1 : -5.1), z0, z0 + n * 2.5, sg);
        used += 5.3;
      }
    }
    if (sg > 0) E.x1 = X - used;
    else E.x0 = -X + used;
  }
  return E;
}
/** Row of bays along z with the closed end at x, open towards dir * x. */
Site.prototype.carsZ = function (x, z0, z1, dir, o = {}) {
  const a = Math.min(x, x + dir * 5.1),
    b = Math.max(x, x + dir * 5.1);
  this.claim(a, z0, b, z1);
  this.area('asphalt', a, z0 - 0.1, b, z1 + 0.1);
  this.add((mb, lod, r) =>
    at(mb, x, 0, dir > 0 ? z1 : z0, dir * HALF, () => parkedCars(mb, 0, z1 - z0, 0, 0, { fill: 0.65, ...o }, r, lod)),
  );
};
/** Paved way from the entrance in the front of v (u along the wall) to the street. */
Site.prototype.approach = function (v, u, w = 4, kind = this.r.pick(['stone', 'brick', 'plaza', 'setts'])) {
  const x = v.x0 + u;
  this.gate(x, w, 'steps');
  this.area(kind, x - w / 2, v.z1, x + w / 2, this.Z);
  this.claim(x - w / 2, v.z1, x + w / 2, this.Z);
  this.way = { x, w, z0: v.z1 + 4 };
};
/** Puts a thing of w x d on the flat roof of v where nothing stands: fn(mb, lod, r, w, d) with the origin on the roof. */
Site.prototype.roof = function (v, w, d, fn, score = () => this.r.next(), edge = 1.15) {
  if (v.top || v.x1 - v.x0 < w + 2 * edge || v.z1 - v.z0 < d + 2 * edge) return null;
  v.clut = { density: 0.35, ...v.clut };
  const av = (v.clut.avoid = v.clut.avoid || []),
    up = this.V.filter((o) => o !== v && o.y1 > v.y1 + 0.05 && o.y0 <= v.y1 + 3);
  let B = null,
    s = -1e9;
  for (let i = 0; i <= 12; i++)
    for (let j = 0; j <= 6; j++) {
      const x = lerp(v.x0 + edge, v.x1 - edge - w, i / 12),
        z = lerp(v.z0 + edge, v.z1 - edge - d, j / 6),
        q = score((x + w / 2 - v.x0) / (v.x1 - v.x0), (z + d / 2 - v.z0) / (v.z1 - v.z0));
      if (
        q > s &&
        ![...av, ...up].some((o) => o.x0 < x + w + 0.5 && o.x1 > x - 0.5 && o.z0 < z + d + 0.5 && o.z1 > z - 0.5)
      ) {
        s = q;
        B = { x0: x, z0: z, x1: x + w, z1: z + d };
      }
    }
  if (B) {
    av.push(B);
    this.add((mb, lod, r) => at(mb, (B.x0 + B.x1) / 2, v.y1, (B.z0 + B.z1) / 2, 0, () => fn(mb, lod, r, w, d)));
  }
  return B;
};
/** Plant room behind louvres, set back from the roof edge. */
Site.prototype.plant = function (v, { k = 0.6, kz = 0.55, h = 3.6, m = M.LOUVER, hex = 0xd3dade, u = 0.5, clut } = {}) {
  const w = (v.x1 - v.x0) * k,
    d = (v.z1 - v.z0) * kz,
    x = lerp(v.x0 + 1.6, v.x1 - 1.6 - w, u),
    z = (v.z0 + v.z1 - d) / 2;
  return w < 3 || d < 3
    ? null
    : this.vol(x, z, x + w, z + d, v.y1 + h, { y0: v.y1, hex, m, bay: 3, fh: h, edge: { h: 0.4 }, clut });
};
/** Fume stacks of laboratories: plenum box with a row of tall pipes. */
const stacks =
  (n, h, hex = 0xe3e8ec, tip = 0xe5522f) =>
  (mb, lod, r, w, d) => {
    if (lod > 1) return;
    mb.use(0xc9d2d8, M.METAL_PANEL).cbox(0, 0, 0, w, 1.1, d, 'xXzZY');
    const lx = w > d,
      m = lod ? Math.min(n, 2) : n;
    for (let i = 0; i < m; i++) {
      const t = ((i + 0.5) / m - 0.5) * ((lx ? w : d) - 0.4),
        x = lx ? t : 0,
        z = lx ? 0 : t,
        R = Math.min(0.42, Math.min(w, d) * 0.3),
        H = h * (1 + 0.06 * ((i * 7) % 3));
      mb.use(hex, M.METAL_PANEL).cyl(x, 1.1, z, R, H, lod ? 5 : 10, { cap: !!lod });
      if (lod) continue;
      mb.use(tip, M.PLAIN).cyl(x, 1.1 + H, z, R * 1.12, 0.5, 10, { r1: R * 0.8, cap: false, capBottom: true });
      mb.use(0x7f8ca0, M.PLAIN).cyl(x, 1.1 + H * 0.55, z, R + 0.05, 0.12, 10, { cap: true, capBottom: true });
      mb.use(0x5b6884, M.PLAIN).cyl(x, 1.1 + H + 0.32, z, R * 0.86, 0.02, 10);
    }
  };
/** Radio dish on a pedestal, for a roof or a lawn. */
const bigDish =
  (R, hex = 0xf4f4f0) =>
  (mb, lod, r) => {
    if (lod > 1) return;
    const n = lod ? 7 : 18,
      yaw = r.f(0, 6.28),
      H = R * 1.05 + 0.6;
    mb.use(0xc9d2d8, M.METAL_PANEL).cyl(0, 0, 0, R * 0.3, H - R * 0.35, lod ? 5 : 10, { r1: R * 0.2 });
    at(mb, 0, H, 0, yaw, () => {
      mb.push().rotateX(0.75);
      mb.use(hex, M.PLAIN);
      const P = (a, q) => [Math.cos(a) * R * q, R * 0.42 * q * q, -Math.sin(a) * R * q],
        N = lod ? 1 : 3;
      for (let j = 0; j < N; j++)
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU,
            b = ((i + 1) / n) * TAU,
            u = 0.08 + (0.92 * j) / N,
            v = 0.08 + (0.92 * (j + 1)) / N,
            A = [P(a, u), P(b, u), P(b, v), P(a, v)];
          mb.quad(...A);
          mb.quad(
            ...A.slice()
              .reverse()
              .map(([x, y, z]) => [x, y - 0.07, z]),
          );
        }
      mb.use(0x8b99a8, M.PLAIN).cyl(0, 0, 0, 0.22, 0.4, 8);
      if (!lod) {
        for (const a of [0.5, 2.6, 4.7]) beam(mb, P(a, 0.8), [0, R * 0.95, 0], 0.05, 0.05);
        mb.cyl(0, R * 0.9, 0, 0.16, 0.35, 8, { capBottom: true });
      }
      mb.pop();
    });
  };
/** Observatory dome with its slit: radius R, drum height h. */
const domeOf =
  (R, h, hex = 0xeef1f2, a0 = 0) =>
  (mb, lod) => {
    const n = lod > 1 ? 8 : lod ? 12 : 28,
      k = lod > 1 ? 2 : lod ? 4 : 9;
    mb.use(0xe3e8ec, M.METAL_PANEL).cyl(0, 0, 0, R * 0.97, h, n, { cap: false });
    mb.use(hex, M.METAL_PANEL).sphere(0, h, 0, R, n, k, { half: true });
    if (lod > 1) return;
    if (!lod) mb.use(0x8b99a8, M.PLAIN).cyl(0, h - 0.25, 0, R + 0.12, 0.3, n, { capBottom: true });
    at(mb, 0, h, 0, a0, () => {
      const q = R * 0.2,
        m = lod ? 3 : 9,
        o = lod ? 0.25 : 0.1,
        P = (s, i, e) => {
          const t = 0.25 + (1.25 * i) / m;
          return [s * q, Math.sin(t) * (R + e), Math.cos(t) * (R + e)];
        };
      for (let i = 0; i < m; i++) {
        mb.use(0x5b6f92, M.PLAIN).quad(P(-1, i, o), P(1, i, o), P(1, i + 1, o), P(-1, i + 1, o));
        if (!lod) {
          mb.use(0xc9d2d8, M.PLAIN);
          for (const s of [-1, 1])
            beam(mb, P(s * 1.12, i, 0.14), P(s * 1.12, i + 1, 0.14), 0.2, 0.34, i === 0 || i === m - 1);
        }
      }
    });
  };
/** Solar field on the roof of v: k of its area. */
Site.prototype.solar = function (v, k = 0.6, u = null) {
  const w = (v.x1 - v.x0 - 3) * k,
    d = Math.min(v.z1 - v.z0 - 2.8, 26) * 0.92;
  return this.roof(
    v,
    w,
    d,
    (mb, lod, r, a, c) => solarArray(mb, -a / 2, -c / 2, a / 2, c / 2, 0, {}, lod),
    u === null ? undefined : (x) => -Math.abs(x - u),
  );
};
/** Raised letters on the parapet over the front (or on another side), h high. */
Site.prototype.name = function (v, side, s, { h = 0.8, hex, t = 0.5, glow = false } = {}) {
  v.edge = { ...v.edge, kind: 'plain', h: Math.max(v.edge?.h || 0, h + 0.45) };
  this.on(v, side, (mb, L, lod) => {
    h = Math.min(h, (L - 1.2) / (s.length * 0.93));
    /* never wider than its wall */ const W = s.length * h * 0.93;
    text(
      mb,
      s,
      clamp(L * t, W / 2 + 0.6, Math.max(W / 2 + 0.6, L - W / 2 - 0.6)),
      v.y1 + 0.24,
      0,
      h,
      { hex: hex ?? (lum(v.hex) < 150 ? WHITE : INK), glow },
      lod,
    );
  });
};
/** Tall building number on a blind wall. */
Site.prototype.num = function (v, side, s, { h = 2.6, hex = 0xffffff, y = v.y1 - h - 1.2, t = 0.18 } = {}) {
  this.on(v, side, (mb, L, lod) => text(mb, s, clamp(L * t, h, L - h), y, 0, h, { hex, w: 0.17 }, lod));
};
/** Open stair tower beside a wall, its back on the wall. */
Site.prototype.stair = function (v, side, u, fl, fh, o = {}) {
  if (side === 'b') this.claim(v.x1 - u - 6.5, v.z0 - 3, v.x1 - u + 0.3, v.z0);
  this.on(v, side, (mb, L, lod) => exteriorStair(mb, u, 0, 0, fl, fh, { w: 1.1, ...o }, lod), 1);
};
/** Bicycle racks near the front, with or without roof. */
Site.prototype.bikes = function (len = 8, score) {
  for (const L of [len, len * 0.6, 4]) {
    const q = this.fit(L, 2.2, score || ((x, z) => z * 0.4 - Math.abs(x - (this.way?.x ?? 0)) * 0.25), 0.5);
    if (!q) continue;
    this.area('concrete', q.x0 - 0.2, q.z0 - 0.2, q.x1 + 0.2, q.z1 + 0.3);
    this.add((mb, lod, r) =>
      bikeShed(
        mb,
        q.x0,
        q.x1,
        q.z0,
        0,
        { fill: 0.75, hex: 0x8b99a8, roof: r.pick([0xa9c4d8, 0x9dbfa2, 0xd3dade]) },
        r,
        lod,
      ),
    );
    return q;
  }
  return null;
};
/** Liquid nitrogen and helium tanks behind a mesh fence. */
Site.prototype.gas = function (score) {
  const n = this.r.i(1, 3),
    w = 2.8 * n + 1.6,
    q = this.fit(w, 4.2, score || ((x, z) => -z), 0.5);
  if (!q) return;
  this.area('concrete', q.x0, q.z0, q.x1, q.z1);
  const H = Array.from({ length: n }, () => this.r.f(4.5, 7.5)),
    nh = this.r.pick(['N', 'O', 'H']);
  this.add((mb, lod) => {
    if (lod > 1) return;
    H.forEach((h, i) => {
      const x = q.x0 + 2.2 + i * 2.8,
        z = (q.z0 + q.z1) / 2,
        R = 0.95;
      if (!lod) {
        mb.use(0x8b99a8, M.PLAIN);
        for (let k = 0; k < 4; k++) {
          const a = HALF * (k + 0.5);
          mb.cbox(x + Math.cos(a) * 0.7, 0, z + Math.sin(a) * 0.7, 0.14, 1, 0.14, 'xXzZ');
        }
      }
      mb.use(0xf4f4f0, M.PLAIN).cyl(x, lod ? 0 : 0.9, z, R, h - (lod ? 0 : 0.9), lod ? 5 : 14, {
        cap: !!lod,
        capBottom: !lod,
      });
      if (!lod) mb.sphere(x, h, z, R, 14, 4, { half: true, sy: 0.45 });
      if (!lod) {
        mb.use(0x4f86c6, M.PLAIN).cyl(x, h * 0.72, z, R + 0.04, 0.5, 14, { cap: false });
        at(mb, x, 0, z + R, 0, () => {
          mb.use(0x8b99a8, M.PLAIN);
          text(mb, nh, 0, h * 0.42, -0.02, 0.6, { hex: 0x4f86c6 });
        });
        mb.use(0xb9c4cc, M.PLAIN);
        beam(mb, [x + 0.3, 0.6, z], [x + 1.35, 0.6, z], 0.1, 0.1);
      }
    });
    if (!lod)
      fence(
        mb,
        [
          [q.x0 + 0.15, q.z1 - 0.15],
          [q.x1 - 0.15, q.z1 - 0.15],
          [q.x1 - 0.15, q.z0 + 0.15],
          [q.x0 + 0.15, q.z0 + 0.15],
        ],
        0,
        { kind: 'mesh', h: 1.8, closed: true, hex: 0x9db0b8 },
        0,
      );
  });
};
const SCULPT = {
  arcs(mb, c) {
    mb.use(c, M.PLAIN);
    for (let k = 0; k < 3; k++) {
      const R = 2.3 - k * 0.62,
        P = Array.from({ length: 9 }, (_, i) => [
          Math.cos((Math.PI * i) / 8) * R,
          0.35 + Math.sin((Math.PI * i) / 8) * R * 1.25,
          (k - 1) * 0.42,
        ]);
      for (let i = 1; i < 9; i++) beam(mb, P[i - 1], P[i], 0.3, 0.18);
    }
  },
  mobius(mb, c) {
    mb.use(c, M.PLAIN);
    const n = 22,
      R = 1.45,
      P = (i, s) => {
        const a = (i / n) * TAU,
          t = a / 2,
          q = R + s * Math.cos(t);
        return [Math.cos(a) * q, 2.35 + Math.sin(a) * q, s * Math.sin(t)];
      };
    for (let i = 0; i < n; i++) {
      const A = [P(i, -0.45), P(i + 1, -0.45), P(i + 1, 0.45), P(i, 0.45)];
      mb.quad(...A);
      mb.quad(...A.reverse());
    }
    mb.use(0x8b99a8, M.PLAIN).cbox(0, 0.35, 0, 0.3, 0.75, 0.3, 'xXzZ');
  },
  atom(mb, c) {
    mb.use(0x8b99a8, M.PLAIN).cyl(0, 0.35, 0, 0.12, 1.7, 8);
    mb.use(c, M.PLAIN).sphere(0, 2.4, 0, 0.42, 12, 8);
    [0, 1.05, 2.1].forEach((a, k) => {
      mb.use(0xc9d2d8, M.PLAIN);
      const P = Array.from({ length: 17 }, (_, i) => {
        const t = (i / 16) * TAU,
          x = Math.cos(t) * 1.5,
          y = Math.sin(t) * 0.55;
        return [x * Math.cos(a) - y * Math.sin(a), 2.4 + x * Math.sin(a) + y * Math.cos(a), Math.sin(t) * 0.9];
      });
      mb.tube(P, 0.045, 5);
      mb.use([0xf2b33c, 0x2f7fc9, 0xe5522f][k], M.PLAIN).sphere(...P[3 + k * 4], 0.16, 7, 5);
    });
  },
  cubes(mb, c) {
    [
      [0, 0.35, 0, 1.3, 0.2],
      [0.15, 1.65, -0.1, 1, 0.75],
      [-0.1, 2.65, 0.05, 0.72, 0.3],
    ].forEach(([x, y, z, s, a], i) =>
      at(mb, x, y, z, a, () =>
        mb.use(mixHex(c, 0xffffff, i * 0.25), M.PLAIN).cbox(0, 0, 0, s, s, s, i ? 'xXyYzZ' : 'xXYzZ'),
      ),
    );
  },
  helix(mb, c) {
    const H = 5,
      n = 26;
    for (const o of [0, Math.PI]) {
      mb.use(o ? 0xf6f4ee : c, M.PLAIN).tube(
        Array.from({ length: n + 1 }, (_, i) => [
          Math.cos(o + i * 0.36) * 0.75,
          0.35 + (H * i) / n,
          Math.sin(o + i * 0.36) * 0.75,
        ]),
        0.09,
        6,
      );
    }
    mb.use(0x8b99a8, M.PLAIN);
    for (let i = 1; i < n; i += 2)
      beam(
        mb,
        [Math.cos(i * 0.36) * 0.75, 0.35 + (H * i) / n, Math.sin(i * 0.36) * 0.75],
        [-Math.cos(i * 0.36) * 0.75, 0.35 + (H * i) / n, -Math.sin(i * 0.36) * 0.75],
        0.05,
        0.05,
        false,
      );
  },
};
FURN.sculpture = (mb, id, c) => {
  mb.use(0xd3d8d8, M.CONCRETE).cbox(0, 0, 0, id === 'arcs' ? 5.2 : 2, 0.35, 2, 'xXYzZ');
  SCULPT[id](mb, c);
};
FURN.totem = (mb, c, n) => {
  mb.use(0xe6e0d2, M.STONE).cbox(0, 0, 0, 1.5, 0.2, 0.7, 'xXYzZ');
  mb.use(c, M.METAL_PANEL).cbox(0, 0.2, 0, 1.1, 3.1, 0.3, 'xXYzZ');
  for (const y of [0, Math.PI])
    at(mb, 0, 0, 0, y, () => {
      text(mb, n, 0, 2.35, 0.15, 0.62, { hex: 0xf8f6f0 });
      mb.use(0xf8f6f0, M.PLAIN);
      for (let i = 0; i < 5; i++)
        mb.box(-0.38, 0.75 + i * 0.27, 0.175, i % 2 ? 0.2 : 0.38, 0.83 + i * 0.27, 0.175, 'Z');
    });
};
FURN.pergola = (mb) => {
  mb.use(0xb98a5e, M.WOOD);
  for (const x of [-2.4, 0, 2.4]) for (const z of [-1.2, 1.2]) mb.cbox(x, 0, z, 0.16, 2.4, 0.16, 'xXzZ');
  for (const z of [-1.2, 1.2]) mb.box(-2.7, 2.4, z - 0.08, 2.7, 2.58, z + 0.08);
  for (let i = 0; i < 9; i++) mb.cbox(-2.5 + i * 0.625, 2.62, 0, 0.1, 0.12, 3.1);
  mb.use(0x7fbf63, M.LEAVES).box(-2.5, 2.78, -1.1, 1.2, 2.95, 1.0);
  mb.use(0xd3ae82, M.WOOD).box(-2, 0.4, -0.3, 2, 0.48, 0.3);
  for (const x of [-1.6, 1.6]) mb.cbox(x, 0, 0, 0.12, 0.4, 0.5, 'xXzZ');
};
FURN.weather = (mb) => {
  mb.use(0xf6f4ee, M.PLAIN);
  for (const x of [-0.35, 0.35]) for (const z of [-0.3, 0.3]) mb.cbox(x, 0, z, 0.07, 1.2, 0.07, 'xXzZ');
  mb.use(0xf6f4ee, M.CORRUGATED).cbox(0, 1.2, 0, 0.9, 0.75, 0.75, 'xXyzZ');
  mb.use(0xe3e8ec, M.PLAIN).gable(-0.55, -0.45, 0.55, 0.45, 1.95, 0.2, { over: 0, th: 0.04, gableHex: 0xf6f4ee });
  mb.use(0xb9c4cc, M.PLAIN).cyl(1.6, 0, 0, 0.05, 5, 6);
  beam(mb, [1.2, 4.6, 0], [2, 4.6, 0], 0.04, 0.04);
};
const SIZE = {
  sculpture: [2.6, 2.6],
  totem: [1.9, 1.2],
  pergola: [5.8, 3.4],
  weather: [3.8, 2],
  post_clock: [1, 1],
  board: [2.8, 1.2],
  fountain: [5.8, 5.8],
};
/** Aprons, tree rows, racks, art, lamps, scattered trees and the edge of the lot. o: bikes, art, trees, front (tree id), fence, n. */
function finish(S, o = {}) {
  const r = S.r,
    { X, Z, E } = S,
    w = S.way,
    green = S.ground.kind === 'grass',
    acc = r.pick(ACC),
    T =
      o.trees ||
      r.pick([
        [GINKGO, 'tree_zelkova'],
        ['tree_zelkova', 'tree_round_s'],
        ['tree_sakura', 'tree_zelkova'],
        ['tree_camphor', 'tree_round_s'],
        [GINKGO, 'tree_pine'],
      ]),
    F = o.front || r.pick([GINKGO, GINKGO, 'tree_sakura', 'tree_zelkova']),
    ap = r.pick(['paving', 'stone', 'concrete', 'plaza']),
    wd = green ? 1.6 : 0;
  if (wd)
    S.A.unshift(
      ...S.V.filter((v) => v.y0 === 0).map((v) => ({
        kind: ap,
        x0: Math.max(-X, v.x0 - wd),
        z0: Math.max(-Z, v.z0 - wd),
        x1: Math.min(X, v.x1 + wd),
        z1: Math.min(Z, v.z1 + wd + 0.6),
      })),
    );
  const near = (x, z) => -Math.abs(x - (w ? w.x : 0)) + z * 0.4 + r.f(0, 1.5),
    put = (id, sc, ...a) => {
      const [a1, d1] = id === 'sculpture' && a[0] === 'arcs' ? [5.8, 2.6] : SIZE[id];
      return S.toy(id, a1, d1, sc, ...a);
    };
  if (r.chance(0.75))
    put(
      'totem',
      (x, z) => z - Math.abs(Math.abs(x - (w ? w.x : 0)) - 4) * 0.4,
      r.pick([INK, 0x2f7fc9, 0x3f9a78, 0xc8705a]),
      o.no ?? String(r.i(1, 99)),
    );
  if (o.bikes !== false) {
    S.bikes(r.f(6, 13));
    if (2 * X > 60) S.bikes(r.f(5, 9));
  }
  if (r.chance(o.art ?? 0.55)) put('sculpture', near, r.pick(['arcs', 'mobius', 'atom', 'cubes', 'helix']), acc);
  if (r.chance(0.3)) put('pergola', (x, z) => -Math.abs(z) - Math.abs(x) * 0.1 + r.f(0, 8));
  if (r.chance(0.3)) put('board', near);
  if (r.chance(0.18)) put('post_clock', near, 0x55657e);
  if (r.chance(0.14)) put('weather', (x, z) => -z);
  if (w)
    for (let z = Z - 1.6; z > w.z0; z -= 8)
      for (const s of [-1, 1]) S.small(z > Z - 5 ? 'bollard' : 'lamp_alley', w.x + s * (w.w / 2 + 0.7), z, 0, 0.7, 0.7);
  if (w) for (const s of [-1, 1]) S.small('bench', w.x + s * (w.w / 2 + 1.1), (w.z0 + Z) / 2, s * -HALF, 1.8, 0.8);
  S.row('f', { step: r.f(6.5, 9), inset: 2.6, id: F, s: r.f(0.65, 0.9), pit: !green });
  if (E && !E.court) S.row('b', { step: 9, inset: 1.6, id: T, s: 0.6, pit: !green });
  S.row('lr', { step: r.f(7, 10), inset: 1.5, id: T, s: 0.6, pit: !green });
  if (green) S.scatter(o.n ?? Math.round((X * Z) / 28), [...T, 'bush_a', 'bush_b'], 0.7);
  else S.lawns(T, 5, 0.7);
  if (S.fence === null && o.fence !== false && r.chance(o.fence ?? 0.4))
    S.fence = r.pick([
      { kind: 'hedge', h: 0.9, sides: 'rbl' },
      { kind: 'bars', h: 1.5 },
      { kind: 'brick', h: 0.8 },
      { kind: 'mesh', h: 1.6, sides: 'rbl' },
      { kind: 'metal', h: 1.3, sides: 'rbl' },
    ]);
}
/** Wall with arched openings along x in the plane z, seen from both sides, th thick. n openings. */
function arcade(mb, x0, x1, y0, y1, z, n, { th = 0.45, pier = 0.7, hex, mat = M.BRICK, trim = STONE[0] } = {}, lod) {
  const W = (x1 - x0) / n;
  if (lod) return;
  for (let i = 0; i < n; i++) {
    const a = x0 + i * W,
      b = a + W,
      l = a + pier / 2,
      r = b - pier / 2,
      R = (r - l) / 2,
      c = (l + r) / 2,
      ys = Math.min(y1 - 0.5 - R, y0 + 2.4),
      k = Math.max(0.35, (Math.min(y1 - 0.4, ys + R) - ys) / R),
      m = 8,
      P = Array.from({ length: m + 1 }, (_, j) => {
        const t = Math.PI - (Math.PI * j) / m;
        return [c + Math.cos(t) * R, ys + Math.sin(t) * R * k];
      });
    mb.use(hex, mat);
    for (const f of [1, 0]) {
      const Zf = f ? z : z - th,
        q = (p) => (f ? mb.quad(...p) : mb.quad(...p.reverse()));
      q([
        [a, y0, Zf],
        [l, y0, Zf],
        [l, y1, Zf],
        [a, y1, Zf],
      ]);
      q([
        [r, y0, Zf],
        [b, y0, Zf],
        [b, y1, Zf],
        [r, y1, Zf],
      ]);
      for (let j = 0; j < m; j++)
        q([
          [P[j][0], P[j][1], Zf],
          [P[j + 1][0], P[j + 1][1], Zf],
          [P[j + 1][0], y1, Zf],
          [P[j][0], y1, Zf],
        ]);
    }
    mb.use(trim, M.STONE);
    mb.quad([l, y0, z], [l, y0, z - th], [l, ys, z - th], [l, ys, z]);
    mb.quad([r, y0, z - th], [r, y0, z], [r, ys, z], [r, ys, z - th]);
    for (let j = 0; j < m; j++)
      mb.quad(
        [P[j][0], P[j][1], z],
        [P[j][0], P[j][1], z - th],
        [P[j + 1][0], P[j + 1][1], z - th],
        [P[j + 1][0], P[j + 1][1], z],
      );
    for (let j = 0; j < m; j++) {
      const o = (p) => [c + (p[0] - c) * 1.13, ys + (p[1] - ys) * 1.13],
        A = o(P[j]),
        B = o(P[j + 1]);
      mb.quad(
        [P[j][0], P[j][1], z + 0.03],
        [P[j + 1][0], P[j + 1][1], z + 0.03],
        [B[0], B[1], z + 0.03],
        [A[0], A[1], z + 0.03],
      );
    }
  }
}
/** Prism over a convex outline (front left, front right, back right, back left...) whose roof slopes: h(x, z) = height. */
function slant(mb, P, h, { hex, mat, roof = 0xc3ccd2, foot = 0, rim = 0.5, bandHex }, lod) {
  const n = P.length,
    cx = P.reduce((a, p) => a + p[0], 0) / n,
    cz = P.reduce((a, p) => a + p[1], 0) / n,
    H = P.map((p) => h(...p)),
    e = lod > 1 ? 0 : rim,
    I = P.map(([x, z]) => [cx + (x - cx) * 0.97, cz + (z - cz) * 0.97]);
  let u = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      a = P[i],
      b = P[j],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    mb.use(hex, mat).quad(
      [a[0], foot, a[1]],
      [b[0], foot, b[1]],
      [b[0], H[j] + e, b[1]],
      [a[0], H[i] + e, a[1]],
      [
        [u, foot],
        [u + L, foot],
        [u + L, H[j] + e],
        [u, H[i] + e],
      ],
    );
    u += L;
    if (!e) continue;
    const c = I[i],
      d = I[j];
    mb.use(bandHex ?? mixHex(hex, 0xffffff, 0.4), M.PLASTER).quad(
      [a[0], H[i] + e, a[1]],
      [b[0], H[j] + e, b[1]],
      [d[0], h(...d) + e, d[1]],
      [c[0], h(...c) + e, c[1]],
    );
    mb.quad([d[0], h(...d), d[1]], [c[0], h(...c), c[1]], [c[0], h(...c) + e, c[1]], [d[0], h(...d) + e, d[1]]);
  }
  mb.use(roof, M.ROOF_METAL).poly(e ? I : P, h);
}
/** Folded plate roof over a rectangle: n ridges along z. */
function folded(mb, x0, z0, x1, z1, y, n, rise, { hex = 0xf6f4ee, th = 0.28 } = {}, lod = 0) {
  const w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const a = x0 + i * w,
      c = a + w / 2,
      b = a + w;
    for (const [p, yp, q, yq] of [
      [a, y, c, y + rise],
      [c, y + rise, b, y],
    ]) {
      mb.use(hex, M.ROOF_METAL).quad([p, yp + th, z1], [q, yq + th, z1], [q, yq + th, z0], [p, yp + th, z0]);
      if (lod > 1) continue;
      mb.use(mixHex(hex, 0xd3ae82, 0.55), M.WOOD).quad([p, yp, z0], [q, yq, z0], [q, yq, z1], [p, yp, z1]);
      mb.use(hex, M.PLAIN).quad([p, yp, z1], [q, yq, z1], [q, yq + th, z1], [p, yp + th, z1]);
      mb.quad([q, yq, z0], [p, yp, z0], [p, yp + th, z0], [q, yq + th, z0]);
    }
  }
  if (lod < 2) {
    mb.use(hex, M.PLAIN).box(x0, y, z0, x0, y + th, z1, 'x');
    mb.box(x1, y, z0, x1, y + th, z1, 'X');
  }
}
/** Glasshouse with n ridges along z on a low wall. */
function glasshouse(mb, q, n, h, rise, { hex = 0xd6ecee, open = 0.4, foot = 0 } = {}, r, lod) {
  const { x0, z0, x1, z1 } = q,
    w = (x1 - x0) / n,
    y0 = lod > 1 ? foot : 0.55;
  if (lod < 2) mb.use(0xd9d4cc, M.CONCRETE).box(x0 - 0.06, 0, z0 - 0.06, x1 + 0.06, 0.55, z1 + 0.06);
  mb.use(mixHex(hex, 0x7fbf63, 0.35), M.GLASS_ROOF).box(x0, y0, z0, x1, Math.max(1.6, y0 + 0.5), z1, 'xXzZ');
  mb.use(hex, M.GLASS_ROOF).box(x0, Math.max(1.6, y0 + 0.5), z0, x1, h, z1, 'xXzZ');
  for (let i = 0; i < n; i++) {
    const a = x0 + i * w,
      b = a + w,
      c = a + w / 2,
      Y = h + rise;
    mb.use(mixHex(hex, 0xffffff, 0.2), M.GLASS_ROOF).quad([b, h, z1], [b, h, z0], [c, Y, z0], [c, Y, z1]);
    mb.quad([a, h, z0], [a, h, z1], [c, Y, z1], [c, Y, z0]);
    mb.tri([a, h, z1], [b, h, z1], [c, Y, z1]);
    mb.tri([b, h, z0], [a, h, z0], [c, Y, z0]);
    if (lod) {
      r.next();
      continue;
    }
    mb.use(0xf4f6f6, M.PLAIN).box(c - 0.07, Y - 0.04, z0 - 0.05, c + 0.07, Y + 0.08, z1 + 0.05, 'xXYzZ');
    if (i) mb.box(a - 0.13, h + 0.02, z0 - 0.04, a + 0.13, h + 0.24, z1 + 0.04, 'xXYzZ');
    const m = Math.max(1, Math.floor((z1 - z0) / 3)),
      o = r.f(0.12, 0.5) * (open > 0 ? 1 : 0);
    for (let k = 0; k < m; k++) {
      const za = z0 + ((k + 0.12) * (z1 - z0)) / m,
        zb = z0 + ((k + 0.88) * (z1 - z0)) / m,
        ex = w * 0.2,
        sl = rise / (w / 2),
        P = [
          [c + 0.1, Y - 0.1 * sl + 0.12, za],
          [c + 0.1, Y - 0.1 * sl + 0.12, zb],
          [c + ex, Y - ex * sl + 0.12 + o, zb],
          [c + ex, Y - ex * sl + 0.12 + o, za],
        ];
      mb.use(0xe6f3f8, M.GLASS).quad(P[1], P[2], P[3], P[0]);
      mb.quad(P[0], P[3], P[2], P[1]);
    }
  }
  if (!lod)
    at(mb, (x0 + x1) / 2 + (n % 2 ? 0 : w / 2), 0, z1 + 0.06, 0, () =>
      door(mb, 0, 0, 0, 1.8, 2.3, { kind: 'glass', hex: 0xf4f6f6 }, lod),
    );
}
/** Terraces of a stand: rows climbing towards -z from z = 0, L long, seats in colour c. */
function stand(mb, L, rows, c, { roof = true, h0 = 0.6, foot = 0 } = {}, lod) {
  const t = 0.8,
    rs = 0.42,
    D = rows * t,
    H = h0 + rows * rs;
  if (lod) {
    mb.use(c, M.PLAIN).quad([-L / 2, h0, 0], [L / 2, h0, 0], [L / 2, H, -D], [-L / 2, H, -D]);
    mb.use(0xcfd8dc, M.CONCRETE).box(-L / 2, foot, 0, L / 2, h0, 0, 'Z');
    mb.box(-L / 2, foot, -D, L / 2, H, -D, 'z');
    for (const s of [-1, 1]) {
      const x = (s * L) / 2,
        P = [
          [x, foot, -D],
          [x, foot, 0],
          [x, h0, 0],
          [x, H, -D],
        ];
      mb.quad(...(s > 0 ? P.reverse() : P));
    }
  } else {
    const A = [-L / 6, L / 6];
    for (let i = 0; i < rows; i++) {
      const z1 = -i * t,
        y = h0 + (i + 1) * rs;
      mb.use(0xd3d8d8, M.CONCRETE).box(-L / 2, 0, z1 - t, L / 2, y, z1, 'xXY');
      mb.box(-L / 2, i ? y - rs : 0, z1, L / 2, y, z1, 'Z');
      let a = -L / 2 + 0.3;
      for (const b of [...A, L / 2 - 0.3 + 0.7]) {
        mb.use(i % 2 ? c : mixHex(c, 0xffffff, 0.18), M.PLAIN).box(
          a,
          y,
          z1 - 0.62,
          b - 0.7,
          y + 0.34,
          z1 - 0.2,
          'xXYzZ',
        );
        a = b + 0.7;
      }
    }
    mb.use(0xd3d8d8, M.CONCRETE).box(-L / 2, 0, -D, L / 2, H, -D, 'z');
    railing(
      mb,
      [
        [L / 2 - 0.08, -D + 0.08],
        [-L / 2 + 0.08, -D + 0.08],
      ],
      H,
      { kind: 'pipe', h: 1.1, hex: 0xf2f2ee },
    );
  }
  if (!roof) return;
  const y = H + 3,
    n = Math.max(2, Math.round(L / 5));
  mb.use(0xf4f6f6, M.ROOF_METAL);
  const P = [
    [-L / 2 - 0.4, y + 1.1, 0.8],
    [L / 2 + 0.4, y + 1.1, 0.8],
    [L / 2 + 0.4, y, -D - 0.6],
    [-L / 2 - 0.4, y, -D - 0.6],
  ];
  if (lod > 1) {
    mb.quad(...P);
    mb.quad(...P.slice().reverse());
    return;
  }
  mb.quad(...P.map(([a, b, d]) => [a, b + 0.16, d]));
  mb.quad(...P.slice().reverse());
  mb.use(c, M.PLAIN).quad(
    [P[0][0], y + 1.1, 0.8],
    [P[1][0], y + 1.1, 0.8],
    [P[1][0], y + 1.26, 0.8],
    [P[0][0], y + 1.26, 0.8],
  );
  mb.quad([P[1][0], y, -D - 0.6], [P[0][0], y, -D - 0.6], [P[0][0], y + 0.16, -D - 0.6], [P[1][0], y + 0.16, -D - 0.6]);
  if (lod) return;
  for (const s of [0, 1]) {
    const q = s ? [P[1], P[2]] : [P[3], P[0]];
    mb.quad(q[0], q[1], [q[1][0], q[1][1] + 0.16, q[1][2]], [q[0][0], q[0][1] + 0.16, q[0][2]]);
  }
  mb.use(0xe9ecee, M.PLAIN);
  for (let i = 0; i <= n; i++) {
    const x = lerp(-L / 2 + 0.25, L / 2 - 0.25, i / n);
    mb.cbox(x, H, -D + 0.45, 0.18, 3.05, 0.18, 'xXzZ');
    beam(mb, [x, H + 1.6, -D + 0.45], [x, y + 0.62, -D * 0.38], 0.12, 0.12, false);
  }
}
/** Flood light mast. */
Site.prototype.mast = function (x, z, h, yaw) {
  const e = 0.5;
  if (!this.free(x - e, z - e, x + e, z + e)) return;
  this.claim(x - e, z - e, x + e, z + e);
  this.add((mb, lod) => {
    if (lod > 1) return;
    mb.use(0xd3dade, M.PLAIN).cyl(x, 0, z, 0.16, h, lod ? 4 : 8, { r1: 0.1 });
    if (lod) return;
    at(mb, x, h, z, yaw, () => {
      mb.use(0x8b99a8, M.PLAIN).cbox(0, 0, 0, 2.3, 0.14, 0.18);
      for (let i = 0; i < 4; i++) {
        mb.use(0x8b99a8, M.PLAIN).cbox(-0.85 + i * 0.57, 0.14, 0, 0.46, 0.5, 0.26, 'xXYz');
        mb.use(0xfdf6dc, M.EMISSIVE, 90).cbox(-0.85 + i * 0.57, 0.14, 0, 0.46, 0.5, 0.26, 'Z');
      }
    });
  });
};

// ------------------------------------------------------------------------------------------------ facades
const CONC = 0xd5dade,
  ALU = [0xe3e8ec, 0xdfe6ea, 0xf0f1ee, 0xcfdce8, 0xdcdfe0];
const SKIN = {
  ribbon: (r, h) => ({
    hex: h,
    m: { f: M.WIN_RIBBON, b: M.WIN_RIBBON, l: M.TILE_SMALL, r: M.TILE_SMALL },
    bay: 3.6,
    led: { sides: 'fb', d: 0.4, h: 0.14, hex: r.pick([WHITE, mixHex(h, 0x7f93a8, 0.35)]) },
  }),
  sun: (r, h) => ({
    hex: h,
    m: { f: M.WIN_RIBBON, b: M.WIN_RIBBON, l: M.CONCRETE, r: M.CONCRETE },
    bay: 3.4,
    led: { sides: 'fb', d: 1.15, h: 0.14, hex: r.pick([0xf6f4ee, 0xe3e8ec]), rail: r.chance(0.5) ? 'pipe' : undefined },
  }),
  fins: (r, h) => ({
    hex: h,
    m: { f: M.CURTAIN_FINS, b: M.CURTAIN_FINS, l: M.METAL_PANEL, r: M.METAL_PANEL },
    bay: 2.8,
  }),
  grid: (r) => ({
    hex: r.pick(GLASS),
    m: { f: M.CURTAIN_GRID, b: M.CURTAIN_GRID, l: M.CURTAIN_GRID, r: M.CURTAIN_GRID },
    bay: 3,
    led: r.chance(0.6) ? { sides: 'fb', d: 0.7, h: 0.1, hex: 0xf0f1ee } : undefined,
  }),
  piers: (r, h) => ({
    hex: h,
    m: M.WIN_PUNCHED,
    bay: 3.2,
    pier: { sides: 'fb', d: 0.42, w: 0.55, hex: mixHex(h, 0xffffff, 0.35) },
  }),
  brick: (r) => ({
    hex: r.pick(BRICK),
    m: { f: M.WIN_BAND_BRICK, b: M.WIN_BAND_BRICK, l: M.BRICK, r: M.BRICK },
    bay: 3.6,
  }),
  loft: (r, h) => ({
    hex: h,
    m: { f: M.WIN_LOFT, b: M.WIN_LOFT, l: M.PLASTER, r: M.PLASTER },
    bay: 4,
    pier: { sides: 'f', d: 0.25, w: 0.4 },
  }),
  warm: (r) => ({
    hex: r.pick([0xe9d9c3, 0xf2e4d0, 0xede7db]),
    m: { f: M.CURTAIN_WARM, b: M.WIN_RIBBON, l: M.STONE, r: M.STONE },
    bay: 3.2,
  }),
};
const skin = (S, set, fh, o = {}) => {
  const r = S.r,
    k = r.pick(set),
    h = vary(r, r.pick(WALL), 0.03);
  return { ...SKIN[k](r, h), fh, roof: r.pick(FLAT), ...o };
};
const glassV = (r, fh, o = {}) => ({ hex: r.pick(GLASS), m: M.CURTAIN_GRID, bay: 2.6, fh, roof: 0xb5d8f2, ...o });
/** Glazing of foyers and halls (the shop glass of the kit shows mannequins). */
const HALLG = M.CURTAIN_WARM;
const LET = 'ABCDEFGHKLMN';
/** Does nothing lean on the wall between a and c (metres along it)? */
Site.prototype.bare = function (v, side, a, c, y0 = 0, y1 = v.y1) {
  const e = 0.8,
    q =
      side === 'f'
        ? [v.x0 + a, v.z1, v.x0 + c, v.z1 + e]
        : side === 'b'
          ? [v.x1 - c, v.z0 - e, v.x1 - a, v.z0]
          : side === 'l'
            ? [v.x0 - e, v.z0 + a, v.x0, v.z0 + c]
            : [v.x1, v.z1 - c, v.x1 + e, v.z1 - a];
  return !this.V.some(
    (o) =>
      o !== v &&
      o.x0 < q[2] - 1e-3 &&
      o.x1 > q[0] + 1e-3 &&
      o.z0 < q[3] - 1e-3 &&
      o.z1 > q[1] + 1e-3 &&
      o.y0 < y1 &&
      o.y1 > y0,
  );
};
/** Duct risers up a wall between the entrances, hoods at the roof edge. */
Site.prototype.ducts = function (v, side, n, hex = 0xc9d2d8) {
  if (v.pier) v.pier = { ...v.pier, sides: (v.pier.sides || 'f').replace(side, '') || '-' };
  this.on(
    v,
    side,
    (mb, L, lod) => {
      for (let i = 0; i < n; i++) {
        const x = (L * (i + 0.5)) / n + 1.1;
        if (x < L - 0.8 && this.bare(v, side, x - 0.7, x + 0.7))
          ductRiser(mb, x, 0, 0.4, v.y1 + 0.35, { w: 0.85, d: 0.55, hex, hood: false }, lod);
      }
    },
    1,
  );
};
Site.prototype.sunfins = function (v, side, o) {
  this.on(
    v,
    side,
    (mb, L, lod) =>
      fins(
        mb,
        L,
        v.y0 + (o.from ?? v.g?.h ?? v.fh) + 0.05,
        v.y1 - 0.05,
        0,
        { dir: 'v', step: 1.8, d: 0.55, ...o },
        lod,
      ),
    1,
  );
};

const TECH = (w = 1) => ({ zones: { TECH: w }, int: [0, 1] });
// 1 ---------------------------------------------------------------------------------------------- laboratories with ducts and stacks
arch({
  id: 'tech_lab_ducts',
  zh: '外挂风管实验楼',
  zones: { TECH: 1.2, CIVIC: 0.05 },
  int: [0, 1],
  fac: FAR.RIBBON,
  w: [34, 115],
  d: [28, 85],
  floors: [3, 9],
  floorH: 3.9,
  plan(S, b, rng) {
    const E = lay(S, { fr: 0.18 }),
      r = S.r,
      H = b.floors * b.floorH,
      W = E.x1 - E.x0,
      D = E.z1 - E.z0,
      fh = b.floorH,
      sk = skin(S, ['ribbon', 'sun', 'piers', 'fins', 'brick'], fh),
      acc = r.pick(ACC),
      dp = D > 34 ? r.f(15, 20) : Math.min(D, r.f(16, 22)),
      core = r.f(6, 8),
      s = E.sg,
      big = r.pick(['L', 'T', 'bar', 'H']),
      g = { h: fh, m: r.pick([M.WIN_RIBBON, M.WIN_PUNCHED, M.CURTAIN_GRID]), hex: sk.hex };
    const cx = s > 0 ? [E.x0, E.x0 + core] : [E.x1 - core, E.x1],
      bx = s > 0 ? [E.x0 + core, E.x1] : [E.x0, E.x1 - core],
      z0 = E.z1 - dp;
    const lw = bx[1] - bx[0],
      stepd = lw > 40 && b.floors > 3 && r.chance(0.65),
      wl = lw * r.f(0.45, 0.65),
      hs = (b.floors - r.i(1, Math.min(3, b.floors - 2))) * fh,
      v = S.vol(
        s > 0 ? bx[0] : bx[1] - (stepd ? wl : lw),
        z0,
        s > 0 ? bx[0] + (stepd ? wl : lw) : bx[1],
        E.z1 - 0.9,
        H,
        { ...sk, g },
      );
    if (stepd) {
      const alt = r.chance(0.5) ? skin(S, ['ribbon', 'brick', 'fins', 'loft', 'grid'], fh) : sk,
        v2 = S.vol(
          s > 0 ? bx[0] + wl : bx[0],
          z0 + r.f(0.4, 2.4),
          s > 0 ? bx[1] : bx[1] - wl,
          E.z1 - 0.9 - r.pick([-0.85, 1.2, 2.2]),
          hs,
          { ...alt, g: { ...g, hex: alt.hex } },
        );
      S.plant(v2, { k: 0.4, h: 2.8 });
      if (r.chance(0.6)) S.solar(v2, 0.4);
      S.roof(v2, 4.4, 1.4, stacks(4, 3.4));
    }
    const c = S.vol(cx[0], z0 + 1.2, cx[1], E.z1, H + 3.4, {
      hex: r.pick([CONC, mixHex(acc, 0xffffff, 0.15), mixHex(acc, 0xffffff, 0.45), 0xb9695a]),
      m: { f: r.pick([M.CONCRETE, M.TILE_SMALL, M.METAL_PANEL]), b: M.CONCRETE, l: M.CONCRETE, r: M.CONCRETE },
      fh,
      roof: sk.roof,
    });
    if (D - dp > 9 && big !== 'bar') {
      const bw = big === 'T' ? W * 0.3 : W * 0.28,
        h2 = Math.max(2, b.floors - r.i(0, 3)) * fh,
        wx =
          big === 'T'
            ? [(E.x0 + E.x1 - bw) / 2, (E.x0 + E.x1 + bw) / 2]
            : s > 0
              ? [E.x1 - bw - 1, E.x1 - 1]
              : [E.x0 + 1, E.x0 + 1 + bw],
        w2 = S.vol(wx[0], E.z0, wx[1], z0, h2, {
          ...sk,
          led: undefined,
          pier: undefined,
          m: { f: M.PLASTER, b: M.TILE_SMALL, l: M.WIN_RIBBON, r: M.WIN_RIBBON },
          clut: { density: 0.5 },
        });
      S.ducts(w2, s > 0 ? 'l' : 'r', 3);
      if (big === 'H' && W > 50)
        S.vol(cx[0], E.z0 + 2, cx[1], z0 + 1.2, 2 * fh, { ...sk, led: undefined, pier: undefined, m: M.WIN_RIBBON });
    }
    const u = clamp(s > 0 ? 7 : v.x1 - v.x0 - 7, 4, v.x1 - v.x0 - 4);
    S.entry(v, 'f', u, { w: r.f(5, 7), h: 3.3, depth: 3, accent: acc });
    S.approach(v, u, r.f(3, 5));
    const L = v.x1 - v.x0;
    S.plant(v, {
      k: r.f(0.35, 0.6),
      kz: 0.45,
      h: 3.4,
      u: r.f(0.2, 0.8),
      m: r.pick([M.LOUVER, M.METAL_PANEL]),
      hex: r.pick(ALU),
    });
    const n = r.i(4, 8);
    for (let i = 0; i < (L > 40 ? 3 : 2); i++)
      S.roof(
        v,
        n * 1.05,
        1.5,
        stacks(n, r.f(3.5, 6), r.pick([0xe3e8ec, 0xf4f4f0, 0xd3dade]), r.pick([acc, 0xf8f6f0, 0xc9d2d8])),
      );
    if (r.chance(0.5)) S.solar(v, 0.35);
    S.ducts(v, 'b', clamp(Math.round(L / 9), 2, 7));
    if (r.chance(0.6)) S.ducts(c, s > 0 ? 'l' : 'r', 2, acc);
    const no = r.pick([...LET]) + r.i(1, 9);
    S.num(c, 'f', no, { h: Math.min(2.8, core * 0.4), hex: lum(c.hex) > 170 ? INK : WHITE, t: 0.5 });
    S.name(v, 'f', r.pick(['SCIENCE LAB', 'BIO LAB', 'NANO LAB', 'MATERIALS', 'CHEMISTRY']), {
      t: s > 0 ? 0.85 : 0.15,
    });
    S.gas();
    if (r.chance(0.5)) S.gas();
    finish(S, { no });
  },
});

// 2 ---------------------------------------------------------------------------------------------- two wings and a glass court between them
arch({
  id: 'tech_lab_atrium',
  zh: '玻璃中庭研究所',
  zones: { TECH: 1.1, CIVIC: 0.06 },
  int: [0.15, 1],
  fac: FAR.CURTAIN,
  w: [34, 115],
  d: [28, 85],
  floors: [3, 10],
  floorH: 4,
  plan(S, b, rng) {
    const E = lay(S, { fr: 0.18, court: 0.4 }),
      r = S.r,
      fh = b.floorH,
      H = b.floors * fh,
      D = Math.min(E.z1 - E.z0, r.f(34, 46)),
      z0 = E.z1 - D,
      sk = skin(S, ['ribbon', 'fins', 'piers', 'warm', 'sun', 'grid'], fh),
      acc = r.pick(ACC),
      aw = clamp((E.x1 - E.x0) * r.f(0.2, 0.3), 9, 18),
      side = r.f(0.35, 0.65),
      xa = lerp(E.x0, E.x1 - aw, side),
      h2 = Math.max(2, b.floors - r.i(1, 3)) * fh,
      hl = r.chance(0.5),
      sides = { ...(typeof sk.m === 'number' ? { f: sk.m, b: sk.m } : sk.m), l: M.WIN_RIBBON, r: M.WIN_RIBBON };
    const A = S.vol(E.x0, z0, xa, E.z1, hl ? H : h2, { ...sk, m: sides }),
      B = S.vol(xa + aw, z0 + r.f(0, 3), E.x1, E.z1 - r.f(0, 3), hl ? h2 : H, {
        ...sk,
        m: sides,
        ...(r.chance(0.4) ? skin(S, ['ribbon', 'brick', 'fins'], fh) : {}),
      }),
      k = r.pick(['barrel', 'gable', 'lean', 'flat', 'barrel']),
      gh = Math.min(H, h2) - fh * r.pick([0.5, 1]) - 0.4,
      in0 = r.f(1.5, 4);
    const G = S.vol(xa, z0 + 4, xa + aw, E.z1 - in0, gh, {
      ...glassV(r, fh),
      m: {
        f: r.pick([M.CURTAIN_GRID, M.CURTAIN_DIAG, M.CURTAIN_GRID]),
        b: M.CURTAIN_GRID,
        l: M.CURTAIN_GRID,
        r: M.CURTAIN_GRID,
      },
      low: false,
      top:
        k === 'flat'
          ? undefined
          : {
              k,
              axis: 'z',
              rise: aw * 0.24,
              over: 0,
              hex: 0xc9e4f4,
              mat: M.GLASS_ROOF,
              gable: 0xc9e4f4,
              gableMat: M.GLASS_ROOF,
              high: 'b',
              ridge: false,
            },
      roofMat: M.GLASS_ROOF,
      edge: { h: 0.4 },
    });
    if (k === 'flat') G.roof = 0xc9e4f4;
    S.entry(G, 'f', aw / 2, { w: Math.min(aw - 2, 9), h: 4.4, depth: 3.6, accent: acc });
    S.approach(G, aw / 2, Math.min(aw - 3, r.f(4, 7)));
    for (const v of [A, B]) {
      S.plant(v, { k: r.f(0.4, 0.6), h: 3.2, hex: r.pick(ALU) });
      if (r.chance(0.6)) S.roof(v, 4.4, 1.4, stacks(4, 3.6));
      if (r.chance(0.6)) S.solar(v, 0.4);
    }
    S.name(r.chance(0.5) ? A : B, 'f', r.pick(['SEIKAI INSTITUTE', 'BRAIN SCIENCE', 'LIFE SCIENCE', 'PHOTONICS']), {
      h: 0.75,
      hex: r.chance(0.4) ? acc : undefined,
    });
    if (!E.court) S.ducts(A, 'b', 3);
    if (r.chance(0.5)) S.gas();
    finish(S);
  },
});

// 3 ---------------------------------------------------------------------------------------------- brick faculty with arcade, gables and turret
arch({
  id: 'tech_brick_hall',
  zh: '红砖拱廊学院楼',
  zones: { TECH: 1.6, CIVIC: 0.05 },
  int: [0, 1],
  fac: FAR.PUNCHED,
  w: [34, 115],
  d: [28, 85],
  floors: [2, 5],
  floorH: 4.1,
  plan(S, b, rng) {
    const r = S.r,
      E = lay(S, { fr: 0.24, court: 0.35, base: 'grass' }),
      fh = b.floorH,
      H = b.floors * fh,
      W = E.x1 - E.x0,
      D = E.z1 - E.z0,
      hex = vary(r, r.pick(BRICK), 0.04),
      trim = r.pick(STONE),
      slate = r.pick([0x5f6f88, 0x6b7484, 0x4f6a72, 0x7a6a78, 0x8c5f4e]),
      dp = clamp(D * 0.42, 12, 17),
      wing = clamp(W * 0.2, 9, 15),
      kind = D > 26 ? r.pick(['U', 'E', 'H', 'U']) : 'bar',
      A = 2.9;
    const base = {
        hex,
        m: M.WIN_ARCH,
        bay: 3.4,
        fh,
        led: { sides: 'frbl', d: 0.14, h: 0.28, hex: trim },
        g: { h: fh, m: M.WIN_ARCH, hex: mixHex(hex, trim, 0.12) },
      },
      pitch = (a, d) => ({
        k: 'gable',
        axis: a,
        rise: d * r.f(0.32, 0.42),
        hex: slate,
        mat: M.ROOF_SHINGLE,
        over: 0.45,
        gable: hex,
        gableMat: M.BRICK,
      }),
      fwd = kind === 'U' || kind === 'E',
      zb = fwd ? E.z0 + (D > 40 ? r.f(0, 6) : 0) : E.z1 - A - 2 - dp,
      z1 = zb + dp,
      cx = (E.x0 + E.x1) / 2,
      flat = b.floors > 3 || r.chance(0.2);
    const main = S.vol(E.x0 + (kind === 'bar' ? 0 : wing), zb, E.x1 - (kind === 'bar' ? 0 : wing), z1, H, {
      ...base,
      ...(flat ? { edge: { kind: 'cornice', h: 1, hex: trim }, roof: r.pick(FLAT) } : { top: pitch('x', dp) }),
    });
    if (kind !== 'bar')
      for (const s of [-1, 1]) {
        const x0 = s < 0 ? E.x0 : E.x1 - wing,
          za = kind === 'H' ? zb - Math.min(6, zb - E.z0) : zb - Math.min(1.2, zb - E.z0),
          zc = fwd ? E.z1 - (kind === 'E' ? 4 : 0) : z1 + 3.4;
        S.vol(x0, za, x0 + wing, zc, H + (flat ? 0.6 : 0.5), {
          ...base,
          ...(flat
            ? { edge: { kind: 'cornice', h: 1, hex: trim }, roof: r.pick(FLAT), clut: { density: 0.3 } }
            : { top: pitch('z', wing) }),
        });
      }
    const tw = r.f(7, 9.5),
      th = H + r.f(4, 9),
      tz = z1 + A + 0.7,
      head = r.pick(['clock', 'spire', 'gable', 'clock']),
      T = S.vol(cx - tw / 2, tz - tw, cx + tw / 2, tz, head === 'gable' ? H + 2.4 : th, {
        hex: mixHex(hex, 0xffffff, 0.06),
        m: { f: M.BRICK, b: M.BRICK, l: M.WIN_ARCH, r: M.WIN_ARCH },
        bay: 3.4,
        fh,
        led: { sides: 'frbl', d: 0.2, h: 0.32, hex: trim },
        ...(head === 'clock'
          ? { edge: { kind: 'crenel', h: 1.3 } }
          : {
              top: {
                k: head === 'spire' ? 'hip' : 'gable',
                axis: 'z',
                rise: head === 'spire' ? tw * 1.1 : tw * 0.6,
                hex: slate,
                mat: M.ROOF_SHINGLE,
                over: 0.4,
                gable: hex,
                gableMat: M.BRICK,
              },
            }),
      });
    S.on(
      T,
      'f',
      (mb, L, lod) => {
        arcade(
          mb,
          L / 2 - 2.6,
          L / 2 + 2.6,
          0,
          Math.min(6.4, H - 0.6),
          0.62,
          1,
          { hex: mixHex(hex, 0xffffff, 0.06), pier: 1.3, th: 0.6, trim },
          lod,
        );
        if (!lod) {
          mb.use(trim, M.STONE).box(
            L / 2 - 2.75,
            Math.min(6.4, H - 0.6),
            0,
            L / 2 + 2.75,
            Math.min(6.4, H - 0.6) + 0.35,
            0.8,
            'xXyYZ',
          );
          for (const s of [0, 1])
            mb.use(hex, M.BRICK).box(
              s ? L / 2 + 2.6 : L / 2 - 2.6,
              0,
              0,
              s ? L / 2 + 2.6 : L / 2 - 2.6,
              Math.min(6.4, H - 0.6),
              0.62,
              s ? 'X' : 'x',
            );
        }
        door(mb, L / 2, 0, 0, 2.6, 3, { kind: 'double', hex: 0x6f4f3a, lamp: true }, lod);
        const R = Math.min(1.35, L * 0.16);
        if (head !== 'gable') clock(mb, L / 2, T.y1 - R - 0.9, lod ? 0 : 0.1, R, lod);
      },
      1,
    );
    S.claim(T.x0, T.z1, T.x1, T.z1 + 1.5);
    S.approach(T, tw / 2, r.f(4, 6), r.pick(['stone', 'brick']));
    const N = Math.max(2, Math.round((cx - tw / 2 - main.x0) / 3.6));
    for (const [a, c] of [
      [main.x0, cx - tw / 2],
      [cx + tw / 2, main.x1],
    ])
      if (c - a > 4) {
        S.claim(a, z1, c, z1 + A + 0.4);
        S.area('stone', a, z1, c, z1 + A + 0.4);
        S.add((mb, lod) => {
          const top = fh - 0.35;
          if (lod) {
            if (lod < 2) mb.facade(a, z1 + A, c, z1 + A, 0, top, M.WIN_ARCH, (c - a) / N, top, hex);
            if (lod < 2) mb.use(trim, M.STONE).box(a, top, z1, c, top + 0.3, z1 + A, 'YZ');
            return;
          }
          arcade(mb, a, c, 0, top, z1 + A, N, { hex, trim }, lod);
          mb.use(trim, M.STONE).box(a, top, z1, c, top + 0.32, z1 + A + 0.16, 'yYZ');
          if (!lod)
            railing(
              mb,
              [
                [a + 0.1, z1 + A],
                [c - 0.1, z1 + A],
              ],
              top + 0.32,
              { kind: 'bars', h: 0.9, hex: 0x6f7f92, step: 0.5 },
            );
        });
      }
    if (!flat)
      for (const s of [-1, 1])
        S.add((mb, lod) =>
          chimney(
            mb,
            cx + s * ((main.x1 - main.x0) * 0.3),
            zb + dp * 0.3,
            H + 0.4,
            dp * 0.36 + 1,
            { hex: mixHex(hex, 0x6b4f3a, 0.2), pots: 3, w: 1.3 },
            lod,
          ),
        );
    if (r.chance(0.7) && kind !== 'bar')
      S.on(
        S.V[1],
        r.chance(0.5) ? 'l' : 'f',
        (mb, L, lod, q) => ivy(mb, 0.4, Math.min(L * 0.6, 9), 0.1, H * 0.75, 0.21, {}, q, lod),
        1,
      );
    if (flat) S.solar(main, 0.6);
    finish(S, {
      front: r.pick([GINKGO, GINKGO, 'tree_sakura']),
      trees: [GINKGO, 'tree_zelkova'],
      art: 0.35,
      fence: 0.7,
    });
  },
});

// 4 ---------------------------------------------------------------------------------------------- lecture theatre: fan shaped hall on a glass foyer
arch({
  id: 'tech_lecture',
  zh: '扇形大讲堂',
  zones: { TECH: 1.1, CIVIC: 0.05 },
  int: [0, 1],
  fac: FAR.PLAIN,
  w: [34, 95],
  d: [28, 80],
  floors: [2, 4],
  floorH: 4,
  plan(S, b, rng) {
    const r = S.r,
      E = lay(S, { fr: 0.2, court: 0.4 }),
      fh = b.floorH,
      H = b.floors * fh,
      W = E.x1 - E.x0,
      D = Math.min(E.z1 - E.z0, 46),
      acc = r.pick(ACC),
      hex = r.pick([0xc8705a, 0xe6e0d2, 0xd3ae82, 0xcfdce8, 0xb9745e, 0xe9d9c3, 0x9fb4c4]),
      mat = hex === 0xd3ae82 ? M.WOOD : r.pick([M.TILE_SMALL, M.METAL_PANEL, M.STONE, M.BRICK]),
      two = W > 58 && r.chance(0.6),
      fd = clamp(D * 0.24, 6, 9),
      z1 = E.z1,
      s = E.sg,
      cls = !two && W > 44;
    const fw = cls ? W * 0.62 : W,
      fx = s > 0 ? E.x0 : E.x1 - fw,
      foy = S.vol(fx, z1 - fd, fx + fw, z1, fh + 0.8, {
        ...glassV(r, fh + 0.8),
        m: r.pick([M.CURTAIN_GRID, HALLG]),
        bay: 3,
        roof: r.pick(FLAT),
        edge: { h: 0.7, hex: WHITE },
        clut: { density: 0.25, house: false },
      });
    if (cls)
      S.vol(
        s > 0 ? fx + fw : E.x0,
        z1 - Math.min(D, r.f(16, 26)),
        s > 0 ? E.x1 : fx,
        z1 - r.f(1, 3),
        Math.max(2, b.floors) * fh,
        { ...skin(S, ['ribbon', 'sun', 'brick', 'fins'], fh), clut: { density: 0.4 } },
      );
    const n = two ? 2 : 1,
      hw = fw / n;
    for (let i = 0; i < n; i++) {
      const cx = fx + hw * (i + 0.5),
        a = hw * 0.47 - 0.5,
        c = a * r.f(0.45, 0.62),
        zf = z1 - fd - 0.02,
        zb = z1 - D + 0.6 + (i ? r.f(0, 4) : 0),
        rev = r.chance(0.5),
        hh = Math.max(H, fh + 4.5) * (i ? r.f(0.85, 1) : 1) + 0.9,
        lo = fh + 2.6,
        wf = rev ? c : a,
        wb = rev ? a : c;
      const P = [
          [cx - wf, zf],
          [cx + wf, zf],
          [cx + (wf + wb) / 2 + 1.2, (zf + zb) / 2],
          [cx + wb, zb],
          [cx - wb, zb],
          [cx - (wf + wb) / 2 - 1.2, (zf + zb) / 2],
        ],
        hgt = (x, z) => {
          const t = (zf - z) / (zf - zb);
          return rev ? lerp(lo, hh, t) : lerp(hh, lo, t);
        },
        hx = i ? r.pick([hex, mixHex(hex, 0xffffff, 0.4)]) : hex;
      S.claim(cx - a - 1.6, zb, cx + a + 1.6, zf);
      S.add((mb, lod) => {
        slant(mb, P, hgt, { hex: hx, mat, roof: 0xa9b8c4, foot: lod > 1 ? -b.drop : 0 }, lod);
        if (lod) return;
        for (const k of [0, 1, 2, 4, 5]) {
          const p = P[k],
            q = P[(k + 1) % 6];
          onWall(mb, p[0], p[1], q[0], q[1], (L) => {
            const m = Math.max(2, Math.round(L / 2.4));
            mb.use(mixHex(hx, 0x4a5a74, 0.16), M.PLAIN);
            for (let j = 1; j < m; j++) {
              const t = j / m,
                z = lerp(p[1], q[1], t),
                x = lerp(p[0], q[0], t);
              mb.box(L * t - 0.09, 0, 0, L * t + 0.09, hgt(x, z) - 0.15, 0.22, 'xXYZ');
            }
          });
        }
        onWall(mb, ...P[1], ...P[2], (L) =>
          door(
            mb,
            L * 0.5 - 1.2 + (Math.round(L / 2.4) % 2 ? 0 : 1.2),
            0,
            0,
            1.6,
            2.2,
            { kind: 'metal', hex: 0x7f93a8 },
            lod,
          ),
        );
      });
      (S.fans ||= []).push([cx, (zf + zb) / 2, wf + wb + 1, zf - zb, 0, (hh + lo) / 2]);
    }
    const u = fw * r.f(0.35, 0.65);
    S.entry(foy, 'f', u, { w: Math.min(9, fw * 0.4), h: 3.8, depth: 3.6, accent: acc });
    S.approach(foy, u, r.f(5, 8), r.pick(['plaza', 'brick', 'stone']));
    S.name(foy, 'f', r.pick(['AULA', 'LECTURE HALL', 'SCIENCE FORUM']), { hex: acc, t: u / fw > 0.5 ? 0.2 : 0.82 });
    const [f0, ...rest] = S.fans;
    S.F = {
      color: hex,
      roof: 0xa9b8c4,
      boxes: [f0, ...rest, [fx + fw / 2, z1 - fd / 2, fw, fd, 0, fh + 1.5]].slice(0, 3),
    };
    finish(S, { art: 0.8 });
  },
});

// 5 ---------------------------------------------------------------------------------------------- library with planted terraces
arch({
  id: 'tech_library_terrace',
  zh: '阶梯露台图书馆',
  zones: { TECH: 0.8, CIVIC: 0.08 },
  int: [0.1, 1],
  step: true,
  fac: FAR.FINS,
  w: [34, 110],
  d: [28, 85],
  floors: [4, 8],
  floorH: 4,
  plan(S, b, rng) {
    const r = S.r,
      E = lay(S, { fr: 0.16, court: 0.35, bk: 3.5 }),
      fh = b.floorH,
      W = E.x1 - E.x0,
      D = Math.min(E.z1 - E.z0, 52),
      z0 = E.z1 - D,
      acc = r.pick(ACC),
      wall = r.pick([...STONE, 0xd3ae82, 0xcfdce8]),
      mat = wall === 0xd3ae82 ? M.WOOD : r.pick([M.CONCRETE, M.STONE, M.TILE_SMALL]),
      n = clamp(Math.ceil(b.floors / 2) + (D > 30 ? 1 : 0), 2, Math.min(b.floors, 5)),
      dir = r.pick(['f', 'f', 'fl', 'fr', 'lr']),
      depth = clamp((D - 13) / Math.max(1, n - 1), 2.2, 6),
      sx = clamp((W - 18) / (2 * n), 1.5, 5),
      skinM = r.pick([M.CURTAIN_FINS, M.CURTAIN_GRID, M.CURTAIN_WARM, M.CURTAIN_FINS]),
      hx = skinM === M.CURTAIN_GRID ? r.pick(GLASS) : r.pick([0xe3e8ec, 0xf0f1ee, 0xe9d9c3]);
    let x0 = E.x0 + 5.5,
      x1 = E.x1,
      z1 = E.z1,
      y = 0;
    const L = [];
    for (let i = 0; i < n; i++) {
      const top = Math.round((b.floors * (i + 1)) / n) * fh,
        v = S.vol(x0, z0, x1, z1, top, {
          y0: y,
          hex: hx,
          m: { f: skinM, l: dir.includes('l') ? skinM : mat, r: dir.includes('r') ? skinM : mat, b: M.WIN_RIBBON },
          bay: 3,
          fh,
          roof: r.pick([0xb9c2b0, 0xd9cdb8, 0xc3ccd2]),
          edge: { kind: 'coping', h: 0.55, hex: wall },
          led: { sides: 'f', d: 0.5, h: 0.12, hex: WHITE, from: fh },
        });
      L.push(v);
      y = top;
      if (dir.includes('f')) z1 -= depth;
      if (dir.includes('l')) x0 += sx;
      if (dir.includes('r')) x1 -= sx;
    }
    const c = S.vol(E.x0, z0 + 1.5, E.x0 + 5.5, z0 + Math.min(D - 3, 15), b.floors * fh + 3, {
      hex: wall,
      m: mat,
      fh,
      roof: 0xc3ccd2,
    });
    S.num(c, 'f', '本', { h: 2.4, hex: lum(wall) > 170 ? INK : WHITE, t: 0.5 });
    L.slice(0, -1).forEach((v, i) => {
      const u = L[i + 1];
      const beds = [];
      if (v.z1 - u.z1 > 2) beds.push([v.x0 + 0.6, v.z1 - 1.25, v.x1 - 0.6, v.z1 - 0.45]);
      if (u.x0 - v.x0 > 1.4) beds.push([v.x0 + 0.4, v.z0 + 1, v.x0 + 1.1, v.z1 - 1.6]);
      if (v.x1 - u.x1 > 1.4) beds.push([v.x1 - 1.1, v.z0 + 1, v.x1 - 0.4, v.z1 - 1.6]);
      S.add((mb, lod, q) => {
        if (lod > 1) return;
        for (const [a, e, f, g] of beds) {
          mb.use(0xe3e0d6, M.CONCRETE).box(a, v.y1, e, f, v.y1 + 0.5, g, lod ? 'xXzZ' : 'xXzZY');
          const lx = f - a > g - e,
            l = lx ? f - a : g - e;
          mb.use(0x7fbf63, M.LEAVES);
          if (lod) {
            mb.box(a + 0.08, v.y1, e + 0.08, f - 0.08, v.y1 + 1.1, g - 0.08);
            continue;
          }
          const m = Math.floor(l / 1.35);
          for (let k = 0; k < m; k++) {
            const t = ((k + 0.5) / m) * l,
              h = q.f(0.35, 0.62);
            if (q.chance(0.12)) continue;
            mb.use(q.pick([0x7fbf63, 0x6fb45c, 0x8cc66e, 0x5ba35a, 0xf2a9c0]), M.LEAVES).sphere(
              lx ? a + t : (a + f) / 2,
              v.y1 + 0.42,
              lx ? (e + g) / 2 : e + t,
              h,
              6,
              4,
              { sy: 0.9 },
            );
          }
        }
        if (!lod && v.z1 - u.z1 > 3.4)
          for (let k = 0; k < 3; k++) {
            const x = lerp(v.x0 + 2, v.x1 - 2, (k + 0.5) / 3) + q.f(-1.5, 1.5);
            cafeTables(mb, x - 1.3, u.z1 + 0.5, x + 1.3, v.z1 - 1.5, v.y1, { umbrella: q.chance(0.5) }, q, lod);
          }
      });
    });
    const top = L[n - 1];
    S.solar(top, 0.55);
    if (r.chance(0.5))
      S.roof(top, 5, 4, (mb, lod, q, w, d) => {
        if (lod < 2) {
          mb.use(0xf6f4ee, M.PLASTER).cbox(0, 0, 0, w, 1.2, d, 'xXzZ');
          mb.use(0xc9e4f4, M.GLASS_ROOF).hip(-w / 2, -d / 2, w / 2, d / 2, 1.2, 1.1, { over: 0, th: 0.02 });
        }
      });
    const v = L[0],
      u = (v.x1 - v.x0) * r.f(0.35, 0.65);
    S.entry(v, 'f', u, { w: r.f(6, 9), h: 3.4, depth: 3.4, accent: acc });
    S.approach(v, u, r.f(4, 7));
    S.name(v, 'f', 'LIBRARY', { h: 0.9, hex: acc, t: u / (v.x1 - v.x0) > 0.5 ? 0.2 : 0.8 });
    if (!E.court) S.stair(v, 'b', 4, Math.round(v.y1 / fh), fh);
    finish(S, { bikes: true });
  },
});

// 6 ---------------------------------------------------------------------------------------------- clean-room factory
arch({
  id: 'tech_cleanroom',
  zh: '半导体洁净室工厂',
  zones: { TECH: 1, INDUSTRIAL: 0.6 },
  int: [0.3, 1],
  fac: FAR.INDUSTRIAL,
  w: [44, 130],
  d: [38, 110],
  floors: [2, 4],
  floorH: 5,
  plan(S, b, rng) {
    const r = S.r,
      E = lay(S, { fr: 0.14, frMax: 13, drive: 1, court: 0.85, bk: 3 }),
      fh = b.floorH,
      H = b.floors * fh + 1.5,
      W = E.x1 - E.x0,
      D = E.z1 - E.z0,
      hex = r.pick([0xf0f1ee, 0xe3e8ec, 0xdfe6ea, 0xede7db]),
      acc = r.pick([0x2f7fc9, 0x3f9a78, 0xe5522f, 0x5b6fb5, 0x35a3a8, 0x7f93a8]),
      od = clamp(D * 0.22, 8, 12),
      s = -E.sg,
      ow = clamp(W * r.f(0.35, 0.6), 16, 34),
      uw = clamp(W * 0.16, 6, 12);
    const hx = s > 0 ? [E.x0, E.x1 - uw] : [E.x0 + uw, E.x1],
      hall = S.vol(hx[0], E.z0, hx[1], E.z1 - od, H, {
        hex,
        m: { f: M.METAL_PANEL, b: M.METAL_PANEL, l: M.METAL_PANEL, r: M.METAL_PANEL },
        fh,
        roof: 0xd3d8d8,
        edge: { h: 1.1 },
        g: { h: 0.9, m: M.CONCRETE, hex: 0xc3ccd2, far: false },
        clut: { density: 0.1, house: false, max: 3 },
      });
    const ut = S.vol(s > 0 ? E.x1 - uw : E.x0, E.z0 + 2, s > 0 ? E.x1 : E.x0 + uw, E.z1 - od - 3, H * 0.62, {
        hex: r.pick(ALU),
        m: M.LOUVER,
        bay: 3,
        fh,
        roof: 0xb5c0c8,
        g: { h: 1.2, m: M.CONCRETE, hex: 0xc3ccd2 },
        clut: { density: 0.1, house: false, max: 2 },
      }),
      ox = r.chance(0.5) ? E.x0 + 2 : E.x1 - ow - 2,
      off = S.vol(
        clamp(ox, hx[0], hx[1] - ow),
        E.z1 - od,
        clamp(ox, hx[0], hx[1] - ow) + ow,
        E.z1,
        Math.max(2, b.floors - 1) * 3.9,
        { ...skin(S, ['ribbon', 'grid', 'fins'], 3.9), clut: { density: 0.4 } },
      );
    const sty = r.pick(['band', 'diag', 'pan']);
    S.add((mb, lod) => {
      if (lod < 2) {
        if (sty !== 'pan')
          bands(
            mb,
            hall,
            sty === 'band' ? [H - 2.6, H - 3.5] : [H * 0.45],
            { h: sty === 'band' ? 0.55 : 1.1, d: 0.06, hex: acc, mat: M.METAL_PANEL },
            lod,
          );
      }
    });
    if (sty === 'pan')
      for (const e of 'fb')
        S.on(
          hall,
          e,
          (mb, L, lod) => {
            const n = Math.floor(L / 6);
            for (let i = 0; i < n; i++)
              mb.use(i % 3 ? mixHex(hex, acc, 0.22) : acc, M.METAL_PANEL).box(
                (L * (i + 0.12)) / n,
                H * 0.72,
                0,
                (L * (i + 0.62)) / n,
                H - 0.6,
                lod ? 0.12 : 0.06,
                'xXyYZ',
              );
          },
          1,
        );
    const n = clamp(Math.round((hall.x1 - hall.x0) / 13), 2, 7);
    for (let i = 0; i < n; i++)
      S.roof(
        hall,
        7.5,
        3.4,
        (mb, lod) => {
          if (lod > 1 || (lod && i % 2)) return;
          mb.use(0xdfe4e8, M.METAL_PANEL).cbox(-0.8, 0.35, 0, 5.6, 2.3, 2.4, lod ? 'xXzZY' : 'xXyzZY');
          if (lod) return;
          mb.use(0x8b99a8, M.PLAIN);
          for (const x of [-3, 1.4]) mb.cbox(x, 0, 0, 0.3, 0.35, 2.2, 'xXzZ');
          mb.use(0x7f8ca0, M.PLAIN);
          for (let k = 0; k < 3; k++) mb.box(-3.2 + k * 1.75, 0.8, 1.225, -1.9 + k * 1.75, 2.2, 1.225, 'Z');
          mb.use(0xc9d2d8, M.METAL_PANEL).box(2, 0.7, -0.7, 3.4, 2, 0.7, 'XYzZy');
        },
        (x) => -Math.abs(x - (i + 0.5) / n) * 3 + r.f(0, 0.4),
      );
    for (let i = 0; i < 2; i++) S.roof(ut, 2.6, Math.min(8, D * 0.2), stacks(3, r.f(4, 7), 0xe3e8ec, acc));
    for (let i = 0; i < 3; i++)
      S.roof(ut, 3.2, 3.2, (mb, lod) => coolingTower(mb, 0, 0, 0, { r: 1.5, h: 3, kind: 'box' }, lod));
    S.on(
      hall,
      'f',
      (mb, L, lod, q) => {
        if (lod) return;
        const x0 = off.x0 - hall.x0,
          x1 = off.x1 - hall.x0;
        for (const [a, c] of [
          [1, x0 - 1.5],
          [x1 + 1.5, L - 1],
        ])
          if (c - a > 6) {
            const y = 5.4;
            mb.use(0x8b99a8, M.PLAIN);
            const m = Math.max(1, Math.round((c - a) / 6));
            if (!lod) for (let i = 0; i <= m; i++) mb.cbox(lerp(a, c, i / m), 0, 1.9, 0.22, y, 0.22, 'xXzZ');
            if (!lod) for (let i = 0; i <= m; i++) mb.cbox(lerp(a, c, i / m), y, 1.15, 0.24, 0.22, 1.9, 'xXyYZ');
            [0xe3e8ec, acc, 0xf2b33c, 0xc9d2d8].slice(0, lod ? 1 : 4).forEach((h, i) =>
              mb.use(h, M.PLAIN).tube(
                [
                  [a - 0.3, y + (lod ? 0.3 : 0.44), 0.55 + i * 0.42],
                  [c + 0.3, y + (lod ? 0.3 : 0.44), 0.55 + i * 0.42],
                ],
                lod ? 0.3 : 0.19 - (i % 2) * 0.07,
                lod ? 4 : 7,
              ),
            );
          }
      },
      1,
    );
    S.claim(hall.x0, hall.z1, hall.x1, hall.z1 + 2.4);
    if (E.court)
      S.on(
        hall,
        'b',
        (mb, L, lod, q) =>
          loadingDock(
            mb,
            L * 0.3,
            L * 0.3 + Math.min(18, L * 0.4),
            0,
            0,
            { depth: 0, dockH: 1, doorH: 3.4, hex: 0xc3ccd2 },
            q,
            lod,
          ),
        1,
      );
    else
      S.on(hall, 'b', (mb, L, lod) => {
        for (const t of [0.25, 0.75]) door(mb, L * t, 0, 0, 1.8, 2.2, { kind: 'metal' }, lod);
      });
    S.name(hall, 'f', r.pick(['SEIKAI SEMICON', 'NIJI DEVICES', 'SUMIHARA FAB 2', 'KAI ELECTRON']), {
      h: 1.5,
      hex: acc,
      t: off.x0 - hall.x0 > (hall.x1 - hall.x0) / 2 ? 0.22 : 0.78,
    });
    const u = r.f(5, ow - 5);
    S.entry(off, 'f', u, { w: 6, h: 3.3, depth: 3, accent: acc });
    S.approach(off, u, 4);
    S.gas((x, z) => -Math.abs(x - (s > 0 ? S.X : -S.X)));
    S.gas((x, z) => -Math.abs(x));
    finish(S, { art: 0.25, fence: 0.9, trees: ['tree_zelkova', 'tree_round_s'] });
  },
});

// 7 ---------------------------------------------------------------------------------------------- start-up cubes
arch({
  id: 'tech_startup_cubes',
  zh: '创业方块集群',
  zones: { TECH: 1, CIVIC: 0.02 },
  int: [0.1, 1],
  step: true,
  fac: FAR.CURTAIN,
  w: [34, 100],
  d: [28, 80],
  floors: [2, 6],
  floorH: 3.7,
  plan(S, b, rng) {
    const r = S.r,
      E = lay(S, { fr: 0.2, court: 0.45 }),
      fh = b.floorH,
      W = E.x1 - E.x0,
      D = E.z1 - E.z0,
      nx = clamp(Math.round(W / r.f(10, 13)), 2, 6),
      nz = clamp(Math.round(D / 14), 1, 3),
      cw = W / nx,
      cd = Math.min(D / nz, 16),
      acc = r.pick(ACC),
      pal = r.pick([
        [0xf4f1ea, 0xe3e8ec, acc],
        [0xd98b66, 0xf2e4d0, 0xf4f1ea],
        [0x9fb4c4, 0xf4f1ea, 0xf2b33c],
        [0x8fa6c2, 0xdce6e2, 0xef8a4a],
        [0xc79a6c, 0xf4f1ea, 0x6f9a94],
      ]),
      top = E.z1 - 2.6;
    let hi = null,
      ent = null;
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        if (nz > 1 && nx > 2 && j < nz - 1 && r.chance(0.22)) {
          r.next();
          continue;
        }
        if (j === nz - 1 && nx > 3 && i > 0 && i < nx - 1 && r.chance(0.2)) continue;
        const f = Math.max(1, r.i(Math.ceil(b.floors * 0.4), b.floors)),
          k = r.pick(['grid', 'loft', 'fins', 'pan', 'ribbon', 'grid']),
          hx = r.pick(pal),
          mats = {
            grid: M.CURTAIN_GRID,
            loft: M.WIN_LOFT,
            fins: M.CURTAIN_FINS,
            pan: M.WIN_PUNCHED,
            ribbon: M.WIN_RIBBON,
          },
          x0 = E.x0 + i * cw,
          z1 = top - (nz - 1 - j) * cd,
          z0 = z1 - cd,
          o = {
            hex: k === 'grid' ? r.pick(GLASS) : hx,
            m: {
              f: mats[k],
              b: mats[k],
              l: k === 'grid' ? M.CURTAIN_GRID : r.pick([M.WIN_SMALL, M.METAL_PANEL]),
              r: k === 'grid' ? M.CURTAIN_GRID : M.WIN_PUNCHED,
            },
            bay: r.pick([3, 3.6]),
            fh,
            roof: r.pick([0xc3ccd2, 0x9dbfa2, 0xd9c7a8, 0xb5c0c8]),
            edge: { kind: r.pick(['plain', 'coping', 'rail']), h: 1.1, hex: hx },
          },
          cut = f > 1 ? r.i(1, f - 1) : 1,
          sh = j === nz - 1 && f > 1 && r.chance(0.6) ? r.f(1.2, 2.4) : 0,
          dz = j === nz - 1 ? (i % 2) * 0.55 + r.f(0, 0.35) : 0;
        const A = S.vol(x0, z0, x0 + cw, z1 - dz, cut * fh, {
          ...o,
          g:
            j === nz - 1
              ? { h: fh, m: { f: HALLG, b: M.PLASTER, l: HALLG, r: HALLG }, bay: 4, hex: 0xe9edf0 }
              : undefined,
        });
        if (f > cut) {
          const B = S.vol(x0, z0, x0 + cw, z1 - dz + sh, f * fh, {
            ...o,
            y0: cut * fh,
            ...(r.chance(0.5) ? { hex: k === 'grid' ? r.pick(GLASS) : r.pick(pal) } : {}),
          });
          if (!hi || B.y1 > hi.y1) hi = B;
          if (r.chance(0.4)) S.solar(B, 0.6);
          else if (r.chance(0.5))
            S.roof(B, Math.min(cw - 3, 7), Math.min(cd - 4, 6), (mb, lod, q, w, d) =>
              roofGarden(mb, -w / 2, -d / 2, w / 2, d / 2, 0, q, lod),
            );
        }
        if (
          j === nz - 1 &&
          (!ent || Math.abs(x0 + cw / 2 - (E.x0 + E.x1) / 2) < Math.abs(ent.v.x0 + cw / 2 - (E.x0 + E.x1) / 2))
        )
          ent = { v: A, sh };
      }
    if (!ent) ent = { v: S.vol(E.x0, top - cd, E.x0 + cw, top, fh, { ...skin(S, ['grid'], fh) }) };
    const v = ent.v;
    S.entry(v, 'f', cw / 2, { w: Math.min(cw - 2.4, 6), h: 2.9, depth: 2.7, accent: acc });
    S.approach(v, cw / 2, 4, r.pick(['setts', 'brick', 'plaza']));
    if (hi) S.name(hi, 'f', r.pick(['HUB', 'START', 'CUBE', 'FAB LAB', 'KOBO']), { h: 1, hex: r.pick(ACC) });
    const T = S.fit(8, 4.6, (x, z) => z * 0.6 + r.f(0, 4), 0.4);
    if (T) {
      S.area('wood', T.x0, T.z0, T.x1, T.z1);
      S.add((mb, lod, q) => {
        cafeTables(mb, T.x0 + 0.3, T.z0 + 0.3, T.x1 - 0.3, T.z1 - 0.3, 0, { hex: q.pick(ACC) }, q, lod);
      });
    }
    const K = S.fit(6.3, 2.8, (x, z) => z + r.f(0, 6), 0.7);
    if (K) {
      S.foot.push(K);
      const kc = r.pick([0x2f7fc9, 0xe5522f, 0x3f9a78, 0xf2b33c]);
      S.add((mb, lod) => {
        if (lod > 1) return;
        const z = (K.z0 + K.z1) / 2,
          x = (K.x0 + K.x1) / 2;
        at(mb, x, 0, z, 0, () => {
          mb.use(kc, M.CORRUGATED).cbox(0, 0, 0, 6.06, 2.6, 2.44, 'xXzZY');
          if (lod) return;
          mb.use(0xfdf0d0, M.EMISSIVE, 60).box(-1.9, 1.02, 1.242, 1.4, 2.12, 1.242, 'Z');
          awning(mb, -2.05, 1.55, 2.4, 1.22, { depth: 0.55, drop: 0.25, hex: 0xf8f4ea, hex2: kc }, lod);
          mb.use(0xd3ae82, M.WOOD).box(-2, 0.93, 1.22, 1.5, 1, 1.5, 'xXyYZ');
        });
      });
    }
    finish(S, { art: 0.7, fence: 0.15 });
  },
});

// 8 ---------------------------------------------------------------------------------------------- data centre
arch({
  id: 'tech_datacenter',
  zh: '数据中心',
  zones: { TECH: 0.7, INDUSTRIAL: 0.5 },
  int: [0.3, 1],
  fac: FAR.PLAIN,
  w: [38, 130],
  d: [34, 110],
  floors: [2, 7],
  floorH: 5,
  plan(S, b, rng) {
    const r = S.r,
      E = lay(S, { fr: 0.15, drive: 1, court: 0.55, bk: 3 }),
      fh = b.floorH,
      H = b.floors * fh,
      W = E.x1 - E.x0,
      hex = r.pick([0xdfe6ea, 0xcfdce8, 0xe9ecee, 0xc3ccd2, 0xe3e6e6]),
      acc = r.pick([0x2f7fc9, 0x35a3a8, 0x5b6fb5, 0x3f9a78, 0xef8a4a]),
      s = E.sg,
      cw = clamp(W * 0.17, 7, 12),
      D = E.z1 - E.z0,
      gy = D > 34 ? 7 : 0,
      z0 = E.z0 + gy,
      sty = r.pick(['louv', 'pan', 'mix', 'fin']),
      wall = { louv: M.LOUVER, pan: M.METAL_PANEL, mix: M.METAL_PANEL, fin: M.METAL_PANEL }[sty];
    const x = s > 0 ? [E.x0, E.x0 + cw] : [E.x1 - cw, E.x1],
      hx = s > 0 ? [E.x0 + cw, E.x1] : [E.x0, E.x1 - cw],
      split = W > 60 && r.chance(0.5) ? r.f(0.4, 0.6) : 0,
      H2 = split ? Math.max(2, b.floors - 1) * fh : H,
      hs = split
        ? [
            [hx[0], lerp(hx[0], hx[1], split) - 3, H],
            [lerp(hx[0], hx[1], split) + 3, hx[1], H2],
          ]
        : [[hx[0], hx[1], H]],
      V = hs.map(([a, c, h]) =>
        S.vol(a, z0, c, E.z1 - 1.4, h, {
          hex,
          m: { f: wall, b: M.LOUVER, l: M.METAL_PANEL, r: M.METAL_PANEL },
          bay: 3,
          fh,
          roof: 0xc9d2d8,
          edge: { kind: r.pick(['louver', 'plain']), h: 2.6, hex: mixHex(hex, 0xffffff, 0.3) },
          g: { h: 1.4, m: M.CONCRETE, hex: 0xb5c0c8 },
        }),
      );
    if (split)
      S.vol(V[0].x1, z0 + 3, V[1].x0, E.z1 - 5, Math.min(H, H2) - fh * 0.5, { ...glassV(r, fh), edge: { h: 0.5 } });
    const c = S.vol(x[0], z0 + 2, x[1], E.z1, H + 1.4, {
      hex: r.pick([acc, 0xf0f1ee, INK]),
      m: { f: M.CURTAIN_GRID, b: M.METAL_PANEL, l: M.METAL_PANEL, r: M.METAL_PANEL },
      bay: 2.4,
      fh,
      roof: 0xc3ccd2,
      clut: { density: 0.3 },
    });
    if (c.hex === INK) c.hex = 0x5b7396;
    S.entry(c, 'f', cw / 2, { w: cw - 2.6, h: 3.2, depth: 2.8, accent: acc });
    S.approach(c, cw / 2, 3.4, 'stone');
    for (const v of V) {
      if (sty === 'fin') S.sunfins(v, 'f', { step: 2.4, d: 0.6, hex: mixHex(hex, 0xffffff, 0.4), from: 1.5 });
      else if (sty !== 'mix') {
        const st = r.f(13, 20),
          sh = r.pick([mixHex(acc, 0xffffff, 0.3), acc, 0x8fa6c2]),
          ww = r.f(0.8, 2.4);
        for (const e of 'fb')
          S.on(
            v,
            e,
            (mb, L, lod) => {
              const n = Math.max(1, Math.round(L / st));
              mb.use(sh, M.METAL_PANEL);
              for (let i = 0; i < n; i++) {
                const x = ((i + 0.5) * L) / n;
                mb.box(x - ww / 2, 1.5, 0, x + ww / 2, v.y1 - 0.4, lod ? 0.14 : 0.08, 'xXyYZ');
              }
            },
            1,
          );
      }
      if (sty === 'mix')
        S.on(
          v,
          'f',
          (mb, L, lod, q) => {
            const n = Math.round(L / 3.2),
              m = Math.floor((v.y1 - 2.2) / 2.6);
            for (let i = 0; i < n; i++)
              for (let j = 0; j < m; j++)
                if (q.chance(0.3)) {
                  mb.use(q.pick([acc, mixHex(acc, 0xffffff, 0.5), 0x9fb4c4]), M.METAL_PANEL).box(
                    (i * L) / n + 0.1,
                    1.9 + j * 2.6,
                    0,
                    ((i + 1) * L) / n - 0.1,
                    1.9 + j * 2.6 + 2.4,
                    lod ? 0.12 : 0.05,
                    lod ? 'Z' : 'xXyYZ',
                  );
                }
          },
          1,
        );
      v.clut = { density: 0.1, house: true };
      const rows = Math.max(1, Math.floor((v.z1 - v.z0 - 4) / 6)),
        cols = Math.max(1, Math.floor((v.x1 - v.x0 - 3) / 6.2));
      for (let i = 0; i < Math.min(16, rows * cols); i++)
        S.roof(
          v,
          5.2,
          2.6,
          (mb, lod) => chiller(mb, 0, 0, 0, { w: 5, d: 2.3, h: 2 }, lod),
          (a, q) =>
            -Math.abs(q - ((i % rows) + 0.5) / rows) * 4 - Math.abs(a - (Math.floor(i / rows) + 0.5) / cols) * 4,
        );
    }
    if (gy) {
      const n = clamp(Math.floor((hx[1] - hx[0] - 2) / 4.4), 1, 9),
        q = { x0: hx[0], z0: E.z0, x1: hx[1], z1: z0 };
      S.claim(q.x0, q.z0, q.x1, q.z1);
      S.area('concrete', q.x0, q.z0, q.x1, q.z1);
      S.add((mb, lod) => {
        if (lod > 1) return;
        for (let i = 0; i < n; i++) {
          const X = lerp(q.x0 + 2.2, q.x1 - 2.2, n > 1 ? i / (n - 1) : 0.5),
            Z = z0 - 3.7;
          mb.use(i % 4 === 3 ? 0x9dbfa2 : 0xe3e6e6, M.METAL_PANEL).cbox(X, 0, Z, 2.7, 2.7, 5.2, 'xXzZY');
          if (lod) continue;
          mb.use(0x7f8ca0, M.PLAIN);
          for (const e of [-1, 1])
            for (let k = 0; k < 3; k++)
              mb.box(X + e * 1.375, 0.6, Z - 2 + k * 1.4, X + e * 1.375, 2.1, Z - 1 + k * 1.4, e > 0 ? 'X' : 'x');
          mb.use(0xb9c4cc, M.METAL_PANEL).cyl(X, 2.7, Z + 1.4, 0.26, 3.2, 8);
          mb.cbox(X, 2.7, Z - 1.2, 1.7, 0.5, 1.7, 'xXzZY');
        }
      });
    }
    // the closed long sides, seen from the street next door: panel ribs, two stair windows over all storeys, dark louvre bands, a tall number
    for (const [v, e] of [
      [c, s > 0 ? 'l' : 'r'],
      [V[s > 0 ? V.length - 1 : 0], s > 0 ? 'r' : 'l'],
    ])
      S.on(
        v,
        e,
        (mb, L, lod) => {
          const n = Math.max(2, Math.round(L / 4.8)),
            p = L / n,
            y1 = v.y1 - 0.5,
            d = lod ? 0.12 : 0.05,
            pale = mixHex(v.hex, 0xffffff, 0.42),
            gl = [Math.floor(n * 0.3), Math.floor(n * 0.75)];
          for (let i = 0; i < n; i++)
            if (gl.includes(i))
              mb.facade((i + 0.5) * p - 0.9, d, (i + 0.5) * p + 0.9, d, 2, y1 - 0.4, M.CURTAIN_GRID, 1.8, fh, 0xa9d3e8);
            else {
              mb.use(mixHex(v.hex, 0x6f8fb0, 0.4), M.LOUVER);
              for (const y of [y1 - 2.6]) mb.box(i * p + 0.5, y, d, (i + 1) * p - 0.5, y + 1.7, d, 'Z');
            }
          mb.use(pale, M.METAL_PANEL);
          for (let i = 0; i <= n; i++) {
            const x = clamp(i * p, 0.2, L - 0.2);
            mb.box(x - 0.16, 1.6, 0, x + 0.16, y1, lod ? 0.24 : 0.16, 'xXyYZ');
          }
        },
        1,
      );
    S.num(c, s > 0 ? 'l' : 'r', String(3 + (b.seed % 7)), { h: 3.2, y: Math.max(3, c.y1 - 7.2), t: 0.5, hex: WHITE });
    S.name(V[0], 'f', r.pick(['SEIKAI DATA', 'KUMO DC 3', 'NODE 47', 'HARBOR CLOUD']), {
      h: 1.2,
      hex: acc,
      t: s > 0 ? 0.75 : 0.25,
    });
    S.fence = { kind: r.pick(['mesh', 'bars', 'bars']), h: 2.1, gate: 'slide' };
    finish(S, { art: 0.15, bikes: r.chance(0.5), trees: ['tree_round_s', 'tree_camphor'] });
  },
});

// 9 ---------------------------------------------------------------------------------------------- physics with an observatory dome
arch({
  id: 'tech_observatory',
  zh: '天文台物理楼',
  zones: { TECH: 0.7, CIVIC: 0.03 },
  int: [0, 1],
  fac: FAR.PUNCHED,
  w: [34, 100],
  d: [28, 80],
  floors: [3, 8],
  floorH: 3.8,
  plan(S, b, rng) {
    const r = S.r,
      E = lay(S, { fr: 0.2 }),
      fh = b.floorH,
      H = b.floors * fh,
      W = E.x1 - E.x0,
      D = E.z1 - E.z0,
      sk = skin(S, ['piers', 'loft', 'brick', 'ribbon', 'warm'], fh),
      acc = r.pick(ACC),
      dp = Math.min(D, r.f(15, 19)),
      s = r.sign(),
      tw = clamp(Math.min(W * 0.28, dp), 9.5, 15),
      z0 = E.z1 - dp,
      mid = W > 50 && r.chance(0.45),
      ww = mid ? W * r.f(0.24, 0.34) : 0,
      tx = s > 0 ? E.x1 - tw - ww : E.x0 + ww,
      th = H + fh * r.pick([0, 1, 1]),
      round = r.chance(0.45),
      R = tw * 0.4;
    const bx = s > 0 ? [E.x0, tx] : [tx + tw, E.x1],
      v = S.vol(bx[0], z0 + 1.2, bx[1], E.z1 - 1.8, H, {
        ...sk,
        g: { h: fh, m: r.pick([M.WIN_PUNCHED, M.CURTAIN_GRID, M.WIN_ARCH]), hex: mixHex(sk.hex, 0xffffff, 0.2) },
      });
    if (D - dp > 10)
      S.vol(
        s > 0 ? E.x0 : E.x1 - W * 0.34,
        E.z0 + 1,
        s > 0 ? E.x0 + W * 0.34 : E.x1,
        z0 + 1.2,
        Math.max(1, b.floors - 2) * fh,
        {
          ...sk,
          led: undefined,
          pier: undefined,
          m: { f: M.PLASTER, b: M.WIN_PUNCHED, l: M.WIN_PUNCHED, r: M.WIN_PUNCHED },
          clut: { density: 0.4 },
        },
      );
    const T = S.vol(tx, E.z1 - tw, tx + tw, E.z1, th, {
        hex: r.pick([sk.hex, 0xe9ecee, 0xf4f1ea, 0xc8705a]),
        m: { f: M.WIN_SMALL, b: M.PLASTER, l: M.WIN_SMALL, r: M.WIN_SMALL },
        bay: 3.2,
        fh,
        edge: { kind: 'rail', h: 1.2 },
        clut: { density: 0, house: false, max: 1, avoid: [{ x0: tx, z0: E.z1 - tw, x1: tx + tw, z1: E.z1 }] },
      }),
      a0 = r.f(-0.9, 0.9),
      dh = r.f(1.2, 2.6),
      dhx = r.pick([0xeef1f2, 0xd3dfe6, 0x9fc4b4, 0xe3c69a]);
    S.add((mb, lod) => at(mb, tx + tw / 2, th, E.z1 - tw / 2, 0, () => domeOf(R, dh, dhx, a0)(mb, lod)));
    if (round)
      S.on(T, 'f', (mb, L, lod) => {
        for (let i = 1; i < b.floors; i++) {
          mb.use(WHITE, M.PLASTER);
          if (!lod)
            mb.push()
              .translate(L / 2, i * fh + 2, 0)
              .rotateX(HALF)
              .cyl(0, 0, 0, 1.05, 0.16, 18, { cap: false })
              .pop();
          mb.use(0x5e8fc2, M.GLASS);
          if (!lod) disc(mb, L / 2, i * fh + 2, 0.1, 0.98, 18);
        }
      });
    if (mid) {
      const w3 = S.vol(
        s > 0 ? tx + tw : E.x0,
        z0 + 0.4,
        s > 0 ? E.x1 : tx,
        E.z1 - 1,
        Math.max(1, b.floors - r.i(1, 2)) * fh,
        { ...(r.chance(0.5) ? sk : skin(S, ['loft', 'grid', 'brick', 'fins'], fh)) },
      );
      S.solar(w3, 0.5);
    }
    const small = r.chance(0.5) && S.roof(v, 5.4, 5.4, domeOf(2.4, 1.4, dhx, a0 + 0.7), (x) => (s > 0 ? -x : x));
    if (!small || r.chance(0.4)) S.roof(v, 5, 5, bigDish(2.2));
    if (r.chance(0.5)) S.roof(v, 3.2, 3.2, bigDish(1.4));
    if (r.chance(0.5)) S.solar(v, 0.35);
    const u = (bx[1] - bx[0]) * r.f(0.35, 0.65);
    S.entry(v, 'f', u, { w: 5.6, h: 3.2, depth: 2.8, accent: acc });
    S.approach(v, u, r.f(3, 5));
    S.name(v, 'f', r.pick(['PHYSICS', 'ASTRONOMY', 'EARTH SCIENCE', 'GEOPHYSICS']), {
      h: 0.8,
      t: u > (bx[1] - bx[0]) / 2 ? 0.2 : 0.8,
    });
    if (r.chance(0.5)) {
      const q = S.fit(6.4, 6.4, (x, z) => -Math.abs(x) * 0.1 - z * 0.2 + r.f(0, 4), 0.8);
      if (q)
        S.add((mb, lod) =>
          at(mb, (q.x0 + q.x1) / 2, 0, (q.z0 + q.z1) / 2, 0, () => bigDish(2.7)(mb, lod, new Rng(b.seed))),
        );
    }
    finish(S, { art: 0.6 });
  },
});

// 10 --------------------------------------------------------------------------------------------- agronomy: head house, glasshouses, trial plots
arch({
  id: 'tech_agri_greenhouse',
  zh: '农学部玻璃温室',
  zones: { TECH: 0.7, FARM: 0.02 },
  int: [0, 0.9],
  fac: FAR.CURTAIN,
  w: [34, 110],
  d: [28, 90],
  floors: [1, 3],
  floorH: 3.9,
  plan(S, b, rng) {
    const r = S.r,
      E = lay(S, { fr: 0.16, court: 0.2, base: 'grass' }),
      fh = b.floorH,
      W = E.x1 - E.x0,
      D = E.z1 - E.z0,
      s = -E.sg,
      hw = clamp(W * r.f(0.24, 0.36), 9, 20),
      H = b.floors * fh,
      acc = r.pick([0x3f9a78, 0xf2b33c, 0xe5522f, 0x6f9a94]),
      hx = s > 0 ? [E.x0, E.x0 + hw] : [E.x1 - hw, E.x1],
      pit = r.chance(0.45),
      hd = Math.min(D, r.f(14, 26)),
      head = S.vol(hx[0], E.z1 - hd, hx[1], E.z1, H, {
        ...skin(S, ['brick', 'loft', 'piers', 'warm'], fh),
        ...(pit
          ? {
              top: {
                k: r.pick(['gable', 'lean', 'saw']),
                rise: 2.4,
                axis: 'z',
                hex: r.pick(METAL),
                mat: M.ROOF_METAL,
                high: 'b',
                n: 3,
              },
            }
          : {}),
      });
    const gx0 = s > 0 ? hx[1] + 2.2 : E.x0,
      gx1 = s > 0 ? E.x1 : hx[0] - 2.2,
      gw = gx1 - gx0,
      sp = r.f(6, 8),
      rows = D > 40 ? r.i(1, 2) : 1,
      hex = r.pick(GLZ),
      B = [];
    let z = E.z1 - r.f(0, 3);
    const palm = r.chance(0.5) && gw > 24;
    for (let k = 0; k < rows; k++) {
      const d = clamp((D - 4) / (rows + (D > 34 ? 0.55 : 0)) - 2, 9, 26),
        w2 = k || !palm ? gw : gw - 14,
        n = Math.max(1, Math.round(w2 / sp)),
        q = { x0: gx0, z0: z - d, x1: gx0 + w2, z1: z },
        h = r.f(3.2, 4.4),
        rise = (w2 / n) * r.f(0.26, 0.4);
      if (q.z0 < E.z0) break;
      S.claim(q.x0 - 0.5, q.z0 - 0.5, q.x1 + 0.5, q.z1 + 1.4);
      S.foot.push({ x0: q.x0 - 0.06, z0: q.z0 - 0.06, x1: q.x1 + 0.06, z1: q.z1 + 0.06 });
      S.area('concrete', q.x0 - 1.3, q.z0 - 1.3, q.x1 + 1.3, q.z1 + 1.6);
      S.add((mb, lod, r2) => glasshouse(mb, q, n, h, rise, { hex, foot: -b.drop }, r2, lod));
      B.push([(q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2, w2, d, 0, h + rise * 0.6]);
      if (w2 < gw) {
        const R = Math.min(6, d / 2),
          cx = gx1 - 7 + 0.4,
          cz = z - R - 0.3,
          pr = r.f(4.5, 6.5);
        S.claim(cx - R - 0.8, cz - R - 0.8, cx + R + 0.8, cz + R + 1.2);
        S.area('stone', cx - R - 0.8, cz - R - 0.8, cx + R + 0.8, cz + R + 1.2);
        S.add((mb, lod) => {
          const m = lod > 1 ? 8 : lod ? 10 : 20;
          mb.use(0xe3e0d6, M.STONE).cyl(cx, lod > 1 ? -b.drop : 0, cz, R + 0.12, lod > 1 ? b.drop + 0.8 : 0.8, m);
          mb.use(mixHex(hex, 0x7fbf63, 0.3), M.GLASS_ROOF).cyl(cx, 0.8, cz, R, pr - 0.8, m, { cap: false });
          mb.use(hex, M.GLASS_ROOF).sphere(cx, pr, cz, R, m, lod > 1 ? 2 : lod ? 3 : 7, { half: true, sy: 0.8 });
          if (lod) return;
          mb.use(0xf4f6f6, M.PLAIN).cyl(cx, pr - 0.1, cz, R + 0.1, 0.22, m, { capBottom: true });
          mb.cyl(cx, pr + R * 0.8 - 0.05, cz, 0.8, 0.9, 10);
          mb.sphere(cx, pr + R * 0.8 + 0.85, cz, 0.75, 10, 4, { half: true });
          at(mb, cx, 0, cz + R * 0.99, 0, () => door(mb, 0, 0, 0.15, 1.8, 2.3, { kind: 'glass', hex: 0xf4f6f6 }, lod));
        });
        B.push([cx, cz, R * 1.7, R * 1.7, 0, pr + R * 0.5]);
      }
      z = q.z0 - 4;
    }
    S.F = {
      color: 0xd6ecee,
      roof: 0xe3f1f3,
      boxes: [...B, [(hx[0] + hx[1]) / 2, E.z1 - hd / 2, hw, hd, 0, H + 1]].slice(-3),
    };
    for (let i = 0; i < 4; i++) {
      const w = r.f(9, 16),
        q = S.fit(w, r.f(4.5, 7), (x, z1) => -z1 + r.f(0, 5), 1.1) || S.fit(6.5, 3.6, (x, z1) => -z1, 0.9);
      if (!q) break;
      S.area('soil', q.x0, q.z0, q.x1, q.z1);
      const c = [0x8cc66e, 0x6fb45c, 0xd9c25a, 0x5ba35a, 0xa9c95a];
      S.add((mb, lod, r2) => {
        if (lod) return;
        const n = Math.max(2, Math.round((q.z1 - q.z0) / 0.9)),
          sec = 3;
        for (let j = 0; j < n; j++)
          for (let k = 0; k < sec; k++) {
            const h = r2.f(0.25, 0.8),
              zc = q.z0 + (j + 0.5) * ((q.z1 - q.z0) / n),
              a = lerp(q.x0 + 0.4, q.x1 - 0.4, k / sec) + 0.2,
              e = lerp(q.x0 + 0.4, q.x1 - 0.4, (k + 1) / sec) - 0.2;
            mb.use(r2.pick(c), M.LEAVES).box(a, 0, zc - 0.24, e, h, zc + 0.24, 'xXYzZ');
          }
      });
    }
    if (r.chance(0.6)) {
      const q = S.fit(3.6, 3.6, (x, z1) => -z1, 0.6);
      if (q)
        S.add((mb, lod) => {
          if (lod > 1) return;
          const x = (q.x0 + q.x1) / 2,
            zc = (q.z0 + q.z1) / 2;
          mb.use(0xb9d3dc, M.CORRUGATED).cyl(x, 0, zc, 1.5, 4.2, lod ? 6 : 14, { cap: false });
          mb.use(0xd3dade, M.ROOF_METAL).cyl(x, 4.2, zc, 1.62, 0.9, lod ? 6 : 14, { r1: 0.2, capBottom: true });
        });
    }
    const u = hw * 0.5;
    S.entry(head, 'f', u, { w: Math.min(5, hw - 3), h: 2.9, depth: 2.4, accent: acc });
    S.approach(head, u, 3.2, 'brick');
    if (!pit) {
      S.solar(head, 0.5);
      S.name(head, 'f', r.pick(['AGRI LAB', 'BOTANY', 'PLANT BIO']), { h: Math.min(0.75, hw / 11), hex: 0x3f9a78 });
    }
    finish(S, { art: 0.15, trees: ['tree_round_s', 'tree_zelkova'], fence: 0.5 });
  },
});

// 11 --------------------------------------------------------------------------------------------- student union under a wide roof
arch({
  id: 'tech_student_union',
  zh: '学生会馆',
  zones: { TECH: 1.4, CIVIC: 0.05 },
  int: [0, 1],
  fac: FAR.CURTAIN,
  w: [34, 100],
  d: [28, 80],
  floors: [2, 4],
  floorH: 4.2,
  plan(S, b, rng) {
    const r = S.r,
      E = lay(S, { fr: 0.26, frMin: 7, court: 0.4, base: r.chance(0.5) ? 'paving' : 'grass' }),
      fh = b.floorH,
      H = b.floors * fh,
      W = E.x1 - E.x0,
      D = Math.min(E.z1 - E.z0, 34),
      z0 = E.z1 - D,
      acc = r.pick(ACC),
      hex = r.pick([0xd98b66, 0xf4f1ea, 0xf2e4d0, 0xc9a27a, 0xdce6e2]),
      te = clamp(D * 0.2, 3.4, 7),
      s = r.sign(),
      sw = 5.2,
      rk = r.pick(['slab', 'fold', 'slab', 'barrel']);
    const lo = S.vol(E.x0, z0, E.x1, E.z1 - 0.6, fh, {
        hex,
        m: { f: HALLG, b: M.PLASTER, l: HALLG, r: HALLG },
        bay: 4.2,
        fh,
        roof: 0xd9c7a8,
        edge: { kind: 'rail', h: 1.2, rail: r.pick(['glass', 'bars', 'slats']) },
        clut: { density: 0, house: false, max: 1, avoid: [{ x0: E.x0, z0, x1: E.x1, z1: E.z1 }] },
      }),
      ux0 = E.x0 + (s < 0 ? 1.4 : W * 0.12),
      ux1 = E.x1 - (s < 0 ? W * 0.12 : 1.4),
      up = S.vol(ux0, z0 + 1.2, ux1, E.z1 - 0.6 - te, H, {
        y0: fh,
        hex: r.pick([hex, 0xf4f1ea, mixHex(acc, 0xffffff, 0.35)]),
        m: {
          f: r.pick([M.CURTAIN_GRID, M.CURTAIN_WARM, M.CURTAIN_FINS]),
          b: M.WIN_RIBBON,
          l: M.WIN_LOFT,
          r: M.WIN_LOFT,
        },
        bay: 3,
        fh,
        roof: r.pick(FLAT),
        edge: rk === 'slab' ? {} : { h: 0.4 },
        clut:
          rk === 'slab' ? undefined : { density: 0, house: false, max: 1, avoid: [{ x0: ux0, z0, x1: ux1, z1: E.z1 }] },
      });
    const rx0 = E.x0 + 0.3,
      rx1 = E.x1 - 0.3,
      rz1 = E.z1 - 0.1,
      rz0 = z0 + 0.4,
      ry = H + 0.9,
      ph = r.pick([0xf6f4ee, mixHex(acc, 0xffffff, 0.2), 0x9fb4c4, 0xc79a6c]);
    if (rk === 'slab') {
      S.plant(up, { k: 0.4, h: 2.6 });
      S.solar(up, 0.4);
      S.add((mb, lod) => {
        if (lod > 1) return;
        const y = H - 0.35,
          zf = E.z1 - 0.6 - te,
          x0 = ux0 - 0.1,
          x1 = ux1 + 0.1;
        mb.use(ph, M.METAL_PANEL).box(x0, y, zf, x1, y + 0.3, rz1, 'xXyYZ');
        if (lod) return;
        mb.use(0xf4f6f6, M.PLAIN);
        const n = Math.max(2, Math.round((x1 - x0) / 6));
        for (let i = 0; i <= n; i++)
          mb.cyl(lerp(x0 + 0.5, x1 - 0.5, i / n), fh, rz1 - 1.1, 0.13, y - fh, 8, { cap: false });
      });
    } else
      S.add((mb, lod) => {
        if (rk === 'fold')
          folded(
            mb,
            rx0,
            lod > 1 ? z0 + 1.2 : rz0,
            rx1,
            lod > 1 ? E.z1 - 0.6 : rz1,
            ry,
            Math.max(3, Math.round((rx1 - rx0) / (lod ? 12 : 6))),
            1.5,
            { hex: ph },
            lod,
          );
        else if (lod > 1)
          barrelRoof(mb, rx0, z0 + 1.2, rx1, E.z1 - 0.6, ry, { rise: 2.6, axis: 'x', hex: ph, wall: hex }, lod);
        else {
          const m = lod ? 6 : 18,
            hz = (rz1 - rz0) / 2,
            cz = (rz0 + rz1) / 2,
            P = (i) => {
              const t = (i / m) * 2 - 1;
              return [cz - t * hz, ry + 2.4 * (1 - t * t)];
            };
          for (let i = 0; i < m; i++) {
            const [za, ya] = P(i),
              [zb, yb] = P(i + 1);
            mb.use(ph, M.ROOF_METAL).quad(
              [rx0, ya + 0.3, za],
              [rx1, ya + 0.3, za],
              [rx1, yb + 0.3, zb],
              [rx0, yb + 0.3, zb],
            );
            mb.use(0xd3ae82, M.WOOD).quad([rx0, yb, zb], [rx1, yb, zb], [rx1, ya, za], [rx0, ya, za]);
            mb.use(ph, M.PLAIN).quad([rx1, ya, za], [rx1, yb, zb], [rx1, yb + 0.3, zb], [rx1, ya + 0.3, za]);
            mb.quad([rx0, yb, zb], [rx0, ya, za], [rx0, ya + 0.3, za], [rx0, yb + 0.3, zb]);
          }
          mb.box(rx0, ry, rz1, rx1, ry + 0.3, rz1, 'Z');
          mb.box(rx0, ry, rz0, rx1, ry + 0.3, rz0, 'z');
        }
        if (lod) return;
        mb.use(0xf4f6f6, M.PLAIN);
        const n = Math.max(3, Math.round((rx1 - rx0) / 6));
        for (let i = 0; i <= n; i++) {
          const w = (rx1 - rx0) / n,
            x = clamp(rx0 + i * w, rx0 + 0.45, rx1 - 0.45);
          mb.cyl(x, fh, rz1 - 1.1, 0.13, ry - fh + 0.12, 8, { cap: false });
        }
        for (const e of [0, 1]) {
          const x = e ? ux1 - 1 : ux0 + 1;
          for (const z of [z0 + 2.4, rz1 - te - 2.4]) mb.cbox(x, H, z, 0.22, ry - H + 0.1, 0.22, 'xXzZ');
        }
      });
    // stair from the forecourt to the terrace
    const run = Math.ceil(fh / 0.165) * 0.3,
      stx = s > 0 ? E.x1 - sw - 1 : E.x0 + 1,
      has = Z_(S) - E.z1 > run + 2.4;
    if (has) {
      S.claim(stx - 0.3, E.z1 - 0.6, stx + sw + 0.3, E.z1 + run + 0.6);
      const n = Math.ceil(fh / 0.165);
      lo.edge.kind = 'coping';
      lo.edge.h = 0.5;
      S.add((mb, lod) =>
        straightStair(
          mb,
          stx + sw / 2,
          E.z1 - 0.53 + n * 0.3,
          0,
          fh + 0.5,
          { w: sw, n, tread: 0.3, hex: 0xe2ded6, mat: M.STONE, rail: 'both', back: false },
          lod,
        ),
      );
    }
    const u = s > 0 ? W * 0.32 : W * 0.68;
    S.entry(lo, 'f', u, { w: 7, h: 3.3, depth: 3, accent: acc });
    S.approach(lo, u, r.f(4, 7));
    S.on(
      lo,
      'f',
      (mb, L, lod, q) => {
        const a = s > 0 ? [0.4, u - 4.4] : [u + 4.4, L - 0.4];
        if (a[1] - a[0] > 3.5)
          fasciaSign(mb, (a[0] + a[1]) / 2, fh - 0.95, 0, 3.2, 0.8, { group: 'food', hex: 0xf8f4ea }, q, lod);
      },
      1,
    );
    S.name(up, 'f', r.pick(['UNION', 'CO OP', 'CAMPUS HALL']), { h: 1, hex: acc, t: s > 0 ? 0.2 : 0.8 });
    if (rk !== 'slab') {
      up.edge = { h: 0.4 };
      S.D.pop();
    }
    for (let i = 0; i < 3; i++) {
      const T = S.fit(r.f(6, 11), 4.4, (x, z) => -Math.abs(z - E.z1 - 3) + r.f(0, 3), 0.4);
      if (T) {
        S.area('wood', T.x0, T.z0, T.x1, T.z1);
        S.add((mb, lod, q) => cafeTables(mb, T.x0 + 0.3, T.z0 + 0.3, T.x1 - 0.3, T.z1 - 0.3, 0, { hex: acc }, q, lod));
      }
    }
    S.add((mb, lod, q) => {
      if (!lod)
        cafeTables(
          mb,
          ux0 + 1.5,
          E.z1 - 0.6 - te + 0.6,
          ux0 + (ux1 - ux0) * 0.6,
          E.z1 - 2.4,
          fh,
          { umbrella: false },
          q,
          lod,
        );
    });
    S.small('vending_machine', s > 0 ? E.x0 + 1.5 : E.x1 - 1.5, E.z1 + 0.6, 0, 1.2, 0.9);
    finish(S, { art: 0.5, fence: 0.15 });
  },
});
function Z_(S) {
  return S.Z - S.rd;
}

// 12 --------------------------------------------------------------------------------------------- campus sports ground with a stand
arch({
  id: 'tech_sports_ground',
  zh: '带看台的学园运动场',
  zones: { TECH: 0.45 },
  int: [0, 1],
  fac: FAR.PLAIN,
  w: [44, 125],
  d: [32, 100],
  floors: [1, 2],
  floorH: 3.8,
  plan(S, b, rng) {
    const r = S.r,
      { X, Z } = S,
      acc = r.pick(ACC),
      nd = S.need('steps'),
      rows = clamp(Math.round((2 * Z - 26) / 6), 3, 7),
      club = clamp(X * 0.36, 9, 22),
      s = r.sign(),
      front = Math.max(3.2, nd + 1.4);
    S.ground = { kind: r.pick(['grass', 'paving']) };
    const dp = rows * 0.8 + 1.2,
      back = r.chance(0.55),
      H = b.floors * b.floorH,
      hd = clamp(2 * Z * 0.13, 6.5, 10);
    const zt = Z - front,
      sh = Math.max(dp + 0.6, hd),
      f0 = { x0: -X + 2.2, x1: X - 2.2, z0: back ? -Z + dp + 2 : -Z + 2.2, z1: zt - (back ? hd + 1.6 : sh + 1.6) },
      kind = r.pick(['track', 'turf', 'turf', 'track', 'sand']);
    const cx = s > 0 ? [X - 2.2 - club, X - 2.2] : [-X + 2.2, -X + 2.2 + club],
      v = S.vol(cx[0], zt - hd, cx[1], zt, H, {
        ...skin(S, ['loft', 'brick', 'piers', 'ribbon'], b.floorH),
        ...(r.chance(0.4) ? { top: { k: 'lean', rise: 1.8, high: 'f', hex: r.pick(METAL), over: 0.5 } } : {}),
      });
    S.field(f0.x0, f0.z0, f0.x1, f0.z1, kind);
    const L = clamp((f0.x1 - f0.x0) * r.f(0.45, 0.65), 14, 60),
      sx = back ? r.f(-0.15, 0.15) * X : s > 0 ? (-X + 2.2 + cx[0] - 1.6) / 2 : (cx[1] + 1.6 + X - 2.2) / 2,
      Ls = back ? L : Math.min(L, s > 0 ? cx[0] + X - 2.2 - 3.6 : X - 2.2 - cx[1] - 3.6),
      zs = back ? f0.z0 - 0.8 : f0.z1 + 0.8,
      roof = r.chance(0.7),
      sc = r.pick([0x2f7fc9, 0xe5522f, 0xf2b33c, 0x3f9a78]);
    S.claim(sx - Ls / 2 - 1.6, back ? zs - dp : zs, sx + Ls / 2 + 1.6, back ? zs : zs + dp);
    S.add((mb, lod) =>
      at(mb, sx, 0, zs, back ? 0 : Math.PI, () => stand(mb, Ls, rows, sc, { roof, foot: lod > 1 ? -b.drop : 0 }, lod)),
    );
    const mh = r.f(11, 16);
    for (const a of [-1, 1])
      for (const c of [0, 1]) S.mast(a * (X - 1.1), c ? f0.z1 - 3 : f0.z0 + 3, mh, a > 0 ? -HALF : HALF);
    if (r.chance(0.8)) {
      const e = 1.05;
      S.add((mb, lod) =>
        net(
          mb,
          [
            [-X + e - 0.5, f0.z1],
            [-X + e - 0.5, -Z + 0.6],
            [X - e + 0.5, -Z + 0.6],
            [X - e + 0.5, f0.z1],
          ],
          0,
          4.2,
          lod,
        ),
      );
      S.claim(-X, -Z, X, -Z + 1.1);
    }
    const u = club * 0.5;
    S.entry(v, 'f', u, { w: 4.4, h: 2.8, depth: 2, accent: acc });
    S.approach(v, u, 3.4);
    S.name(v, 'f', r.pick(['GYM', 'ATHLETICS', 'KAI AC']), { h: 0.7, hex: acc, t: 0.8 });
    if (v.top) {
      v.edge = undefined;
      S.D.pop();
    }
    {
      const sb = S.fit(6, 1.2, (x, z) => -Math.abs(Math.abs(x) - X * 0.6) + z * 0.05, 0.3);
      if (sb)
        S.add((mb, lod) => {
          if (lod > 1) return;
          at(mb, (sb.x0 + sb.x1) / 2, 0, (sb.z0 + sb.z1) / 2, 0, () => {
            mb.use(0x8b99a8, M.PLAIN);
            for (const x of [-2.2, 2.2]) mb.cbox(x, 0, 0, 0.2, 2.4, 0.2, 'xXzZ');
            mb.use(0x3f6f8c, M.PLAIN).cbox(0, 2.4, 0, 5.4, 2.2, 0.3);
            if (!lod)
              for (const y of [0, Math.PI])
                at(mb, 0, 0, 0, y, () => text(mb, '3 1', 0, 2.8, 0.15, 1.2, { hex: 0xfdf0a0, glow: true }));
          });
        });
    }
    S.way.z0 = v.z1 + 2;
    S.F = {
      color: v.hex,
      roof: v.roof ?? 0xc3ccd2,
      boxes: [
        [(cx[0] + cx[1]) / 2, zt - hd / 2, club, hd, 0, H + 0.8],
        [sx, back ? zs - dp / 2 : zs + dp / 2, Ls, dp, 0, rows * 0.42 + (roof ? 4 : 0.6)],
      ],
    };
    finish(S, { art: 0.2, fence: 0.3, n: 10 });
  },
});

// 13 --------------------------------------------------------------------------------------------- cafeteria pavilion in a garden
arch({
  id: 'tech_cafeteria',
  zh: '林间食堂亭',
  zones: { TECH: 1.1, CIVIC: 0.02 },
  int: [0, 1],
  fac: FAR.HOUSE,
  w: [34, 84],
  d: [28, 66],
  floors: [1, 2],
  floorH: 4.2,
  plan(S, b, rng) {
    const r = S.r,
      E = lay(S, { fr: 0.3, frMin: 6, court: 0.3, base: 'grass', drive: 0.6 }),
      fh = b.floorH,
      W = Math.min(E.x1 - E.x0, r.f(26, 44)),
      D = Math.min(E.z1 - E.z0, r.f(15, 24)),
      off = (E.x1 - E.x0 - W) * r.next(),
      x0 = E.x0 + off,
      x1 = x0 + W,
      z1 = E.z1,
      z0 = z1 - D,
      acc = r.pick(ACC),
      kind = r.pick(['fold', 'round', 'slab', 'fold', 'wing']),
      H = b.floors * fh,
      ov = 1.9,
      kd = clamp(D * 0.3, 4, 7),
      ph = r.pick([0xf6f4ee, 0xc79a6c, 0x9fb4c4, 0x9dbfa2, 0xe5a07a]);
    if (kind === 'round') {
      const R = Math.min(W, D) / 2 - 0.4,
        cx = (x0 + x1) / 2,
        cz = z1 - R - 0.4;
      S.drum(cx, cz, R - ov, H, {
        hex: 0xe9edf0,
        m: b.floors > 1 ? M.CURTAIN_GRID : HALLG,
        bay: 3,
        fh: b.floors > 1 ? fh : H,
        seg: 24,
        roof: 'none',
      });
      S.add((mb, lod) => {
        const n = lod > 1 ? 8 : lod ? 12 : 32;
        mb.use(ph, M.METAL_PANEL).cyl(cx, H, cz, lod > 1 ? R - ov : R, 0.5, n, { capBottom: lod < 2 });
        if (lod > 1) return;
        mb.use(0x9dcf76, M.GRASS).cyl(cx, H + 0.5, cz, R * 0.86, 0.22, n);
        mb.use(0xc9e4f4, M.GLASS_ROOF).cyl(cx, H + 0.72, cz, R * 0.3, 0.7, n, { r1: R * 0.12, cap: true });
        if (lod) return;
        mb.use(0xf4f6f6, M.PLAIN);
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU + 0.13;
          mb.cyl(cx + Math.cos(a) * (R - 0.6), 0, cz + Math.sin(a) * (R - 0.6), 0.1, H, 7, { cap: false });
        }
        at(mb, cx, 0, cz + (R - ov) * 0.995, 0, () =>
          door(mb, 0, 0, 0.12, 2.4, 2.4, { kind: 'double', hex: acc }, lod),
        );
      });
      const v = { x0: cx - R + ov, z1: cz + R - ov, y1: H };
      S.approach(v, R - ov, 4);
      S.F = { color: 0xe9edf0, roof: ph, boxes: [[cx, cz, (R - ov) * 1.8, (R - ov) * 1.8, 0, H + 0.5]] };
    } else {
      const hall = S.vol(x0 + ov, z0 + kd, x1 - ov, z1 - ov, H, {
          hex: 0xe9edf0,
          m:
            b.floors > 1
              ? { f: M.CURTAIN_GRID, b: M.PLASTER, l: M.CURTAIN_GRID, r: M.CURTAIN_GRID }
              : { f: HALLG, b: M.PLASTER, l: HALLG, r: HALLG },
          bay: 3.4,
          fh: b.floors > 1 ? fh : H,
          roof: 0xc3ccd2,
          edge: false,
        }),
        kit = S.vol(x0 + ov + W * 0.12, z0, x1 - ov - W * 0.12, z0 + kd, 3.6, {
          hex: r.pick([0xf4f1ea, 0xd98b66, 0xc79a6c]),
          m: { f: M.PLASTER, b: M.WIN_SMALL, l: M.PLASTER, r: M.PLASTER },
          fh: 3.6,
          clut: { density: 0.9, home: false, house: false },
        });
      for (let i = 0; i < 2; i++) S.roof(kit, 3, 1.3, stacks(3, 1.6));
      const a = x0,
        c = x1,
        za = z0 + kd + 0.3,
        zb = z1,
        y = H + 0.35;
      S.add((mb, lod) => {
        const q = lod > 1 ? [a + ov, za, c - ov, zb - ov] : [a, za, c, zb];
        if (kind === 'fold') folded(mb, ...q, y, Math.max(2, Math.round(W / (lod ? 11 : 5.5))), 1.7, { hex: ph }, lod);
        else if (kind === 'slab') {
          mb.use(ph, M.METAL_PANEL).box(q[0], y, q[1], q[2], y + 0.45, q[3], lod > 1 ? 'xXzZ' : 'xXyzZ');
          mb.use(0xb9d3a0, M.GRASS).box(q[0], y + 0.45, q[1], q[2], y + 0.45, q[3], 'Y');
          if (!lod) solarArray(mb, a + 2.5, za + 1.6, (a + c) / 2, zb - 2, y + 0.45, {}, lod);
        } else {
          const xm = lerp(q[0], q[2], 0.42),
            hs = [2.6, 0, 3.2],
            X = [q[0], xm, q[2]];
          for (let i = 0; i < 2; i++) {
            const P = [
              [X[i], y + hs[i], q[3]],
              [X[i + 1], y + hs[i + 1], q[3]],
              [X[i + 1], y + hs[i + 1], q[1]],
              [X[i], y + hs[i], q[1]],
            ];
            mb.use(ph, M.ROOF_METAL).quad(...P.map(([u, v, w]) => [u, v + 0.3, w]));
            if (lod > 1) {
              mb.use(0xe9edf0, M.PLASTER).tri([X[i], y, q[3]], [X[i + 1], y, q[3]], i ? P[1] : P[0]);
              mb.tri([X[i + 1], y, q[1]], [X[i], y, q[1]], i ? P[2] : P[3]);
              mb.quad(
                ...(i
                  ? [[X[2], y, q[3]], [X[2], y, q[1]], P[2], P[1]]
                  : [[X[0], y, q[1]], [X[0], y, q[3]], P[0], P[3]]),
              );
              continue;
            }
            mb.use(0xd3ae82, M.WOOD).quad(...P.slice().reverse());
            mb.use(ph, M.PLAIN).quad(P[0], P[1], [P[1][0], P[1][1] + 0.3, q[3]], [P[0][0], P[0][1] + 0.3, q[3]]);
            mb.quad(P[2], P[3], [P[3][0], P[3][1] + 0.3, q[1]], [P[2][0], P[2][1] + 0.3, q[1]]);
            if (i) mb.quad(P[1], P[2], [P[2][0], P[2][1] + 0.3, q[1]], [P[1][0], P[1][1] + 0.3, q[3]]);
            else mb.quad(P[3], P[0], [P[0][0], P[0][1] + 0.3, q[3]], [P[3][0], P[3][1] + 0.3, q[1]]);
          }
          if (lod < 2) {
            const W0 = x0 + ov + 0.05,
              W1 = x1 - ov - 0.05,
              hY = (x) => y + (x < xm ? (hs[0] * (xm - x)) / (xm - a) : (hs[2] * (x - xm)) / (c - xm));
            mb.use(0xcfe6f2, M.GLASS_ROOF);
            for (const [zz, f] of [
              [z1 - ov - 0.05, 1],
              [z0 + kd + 0.4, 0],
            ]) {
              const T1 = [
                  [W0, H, zz],
                  [xm, H, zz],
                  [xm, hY(xm), zz],
                  [W0, hY(W0), zz],
                ],
                T2 = [
                  [xm, H, zz],
                  [W1, H, zz],
                  [W1, hY(W1), zz],
                  [xm, hY(xm), zz],
                ];
              for (const t of [T1, T2]) mb.quad(...(f ? t : t.reverse()));
            }
            mb.quad(
              [W1, H, z1 - ov - 0.05],
              [W1, H, z0 + kd + 0.4],
              [W1, hY(W1), z0 + kd + 0.4],
              [W1, hY(W1), z1 - ov - 0.05],
            );
            mb.quad(
              [W0, H, z0 + kd + 0.4],
              [W0, H, z1 - ov - 0.05],
              [W0, hY(W0), z1 - ov - 0.05],
              [W0, hY(W0), z0 + kd + 0.4],
            );
          }
        }
        if (lod) return;
        mb.use(kind === 'slab' ? 0xf4f6f6 : 0xb98a5e, kind === 'slab' ? M.PLAIN : M.WOOD);
        const n = Math.max(2, Math.round((c - a) / 5.5));
        for (let i = 0; i <= n; i++) {
          const x = clamp(lerp(a, c, i / n), a + 0.4, c - 0.4),
            up =
              kind === 'wing'
                ? 0.05 +
                  (x < lerp(a, c, 0.42)
                    ? (2.6 * (lerp(a, c, 0.42) - x)) / ((c - a) * 0.42)
                    : (3.2 * (x - lerp(a, c, 0.42))) / ((c - a) * 0.58))
                : kind === 'fold'
                  ? 0.14
                  : 0.0;
          mb.cbox(x, 0, zb - 0.45, 0.2, y + up, 0.2, 'xXzZ');
        }
      });
      const u = (hall.x1 - hall.x0) * r.f(0.3, 0.7);
      S.on(
        hall,
        'f',
        (mb, L, lod, q) => {
          door(mb, u, 0, 0, 2.4, 2.4, { kind: 'double', hex: acc }, lod);
          fasciaSign(mb, u, 2.75, 0, 2.8, 0.7, { group: 'food', hex: 0xf8f4ea }, q, lod);
        },
        1,
      );
      S.approach(hall, u, 4);
      S.F = {
        color: 0xe9edf0,
        roof: ph,
        boxes: [
          [(x0 + x1) / 2, (hall.z0 + hall.z1) / 2, W - 2 * ov, hall.z1 - hall.z0, 0, H + 1.1],
          [(kit.x0 + kit.x1) / 2, z0 + kd / 2, kit.x1 - kit.x0, kd, 0, 4.2],
        ],
      };
    }
    for (let i = 0; i < 3; i++) {
      const T = S.fit(
        r.f(6, 10),
        5,
        (x, z) => -Math.abs(z - z1 - 3) - Math.abs(x - (x0 + x1) / 2) * 0.2 + r.f(0, 2),
        0.4,
      );
      if (T) {
        S.area(r.pick(['wood', 'stone']), T.x0, T.z0, T.x1, T.z1);
        S.add((mb, lod, q) => cafeTables(mb, T.x0 + 0.3, T.z0 + 0.3, T.x1 - 0.3, T.z1 - 0.3, 0, { hex: acc }, q, lod));
      }
    }
    S.way.z0 = z1 + 1;
    finish(S, { art: 0.5, fence: 0.3 });
  },
});

// 14 --------------------------------------------------------------------------------------------- research tower on a podium
arch({
  id: 'tech_research_tower',
  zh: '高层研究塔',
  zones: { TECH: 0.8, CIVIC: 0.05 },
  int: [0.2, 1],
  fac: FAR.CURTAIN,
  w: [34, 120],
  d: [28, 90],
  floors: [8, 14],
  floorH: 3.9,
  plan(S, b, rng) {
    const r = S.r,
      E = lay(S, { fr: 0.2, court: 0.5 }),
      fh = b.floorH,
      H = b.floors * fh,
      W = E.x1 - E.x0,
      D = Math.min(E.z1 - E.z0, 44),
      z0 = E.z1 - D,
      acc = r.pick(ACC),
      pf = r.i(1, 3),
      P = pf * fh + 0.6,
      tw = clamp(W * r.f(0.42, 0.62), 17, 40),
      td = clamp(D * 0.6, 13, 19),
      s = r.sign(),
      tx = s > 0 ? E.x1 - tw - Math.min(1, W - tw) : E.x0 + Math.min(1, W - tw),
      tz = E.z1 - r.f(1.5, Math.max(1.6, Math.min(6, D - td - 1.2))) - td,
      sk = skin(S, ['fins', 'ribbon', 'grid', 'sun', 'piers', 'warm'], fh),
      cw = clamp(tw * 0.24, 4.5, 7.5);
    const pod = S.vol(E.x0, z0, E.x1, E.z1, P, {
      hex: r.pick([0xe9edf0, 0xe6e0d2, 0xd98b66, 0xf4f1ea]),
      m: { f: HALLG, b: M.WIN_RIBBON, l: M.WIN_PUNCHED, r: M.WIN_PUNCHED },
      bay: 4,
      fh: P,
      roof: r.pick([0x9dbfa2, 0xc3ccd2, 0xd9c7a8]),
      edge: { kind: 'coping', h: 0.9 },
      ...(pf > 1
        ? { m: r.pick([M.CURTAIN_GRID, M.CURTAIN_WARM, M.WIN_LOFT]), fh: P / pf, hex: r.pick([...GLASS, 0xe9d9c3]) }
        : {}),
    });
    const cs = s > 0 ? [tx, tx + cw] : [tx + tw - cw, tx + tw],
      bx = s > 0 ? [tx + cw, tx + tw] : [tx, tx + tw - cw],
      tk = r.pick(['slab', 'step', 'twin', 'waist']),
      lv = Math.floor((H - P) / fh),
      yk = P + clamp(Math.round(lv * (tk === 'step' ? r.f(0.55, 0.75) : r.f(0.3, 0.6))), 2, lv - 1) * fh,
      crown = { kind: 'louver', h: 2.4, hex: mixHex(sk.hex, 0xffffff, 0.3) },
      xm = (bx[0] + bx[1]) / 2;
    let T;
    if (tk === 'step') {
      S.vol(bx[0], tz, bx[1], tz + td, yk, { ...sk, y0: P, clut: { density: 0, house: false, garden: true, max: 1 } });
      const c2 = (bx[1] - bx[0]) * r.f(0.25, 0.4);
      T = S.vol(s > 0 ? bx[0] : bx[0] + c2, tz, s > 0 ? bx[1] - c2 : bx[1], tz + td - 1.6, H, {
        ...sk,
        y0: yk,
        edge: crown,
      });
    } else if (tk === 'twin') {
      T = S.vol(s > 0 ? bx[0] : xm, tz, s > 0 ? xm : bx[1], tz + td, H, { ...sk, y0: P, edge: crown });
      S.vol(s > 0 ? xm : bx[0], tz + 2.6, s > 0 ? bx[1] : xm, tz + td + 1.1, Math.max(yk, H - 3 * fh), {
        ...(r.chance(0.5) ? sk : skin(S, ['fins', 'grid', 'ribbon', 'brick'], fh)),
        y0: P,
      });
    } else if (tk === 'waist') {
      S.vol(bx[0], tz, bx[1], tz + td, yk, { ...sk, y0: P, clut: false });
      S.vol(bx[0] + 1.8, tz + 1.6, bx[1] - 1.8, tz + td - 1.9, yk + fh, {
        ...glassV(r, fh),
        y0: yk,
        edge: false,
        clut: false,
      });
      T = S.vol(bx[0], tz, bx[1], tz + td, H, { ...sk, y0: yk + fh, edge: crown });
    } else T = S.vol(bx[0], tz, bx[1], tz + td, H, { ...sk, y0: P, edge: crown });
    const C = S.vol(cs[0], tz + 1.4, cs[1], tz + td - 1.4, H + 5, {
      y0: P,
      hex: r.pick([CONC, 0xf4f1ea, mixHex(acc, 0xffffff, 0.22), 0xb9695a, 0x8fa6c2]),
      m: { f: r.pick([M.CONCRETE, M.METAL_PANEL, M.CURTAIN_GRID]), b: M.CONCRETE, l: M.WIN_SMALL, r: M.WIN_SMALL },
      bay: 3,
      fh,
      roof: 0xc3ccd2,
    });
    S.plant(T, { k: 0.5, h: 4, hex: r.pick(ALU) });
    S.roof(T, 6.5, 1.5, stacks(6, 4.5));
    if (r.chance(0.6)) S.roof(T, 3.2, 3.2, bigDish(1.4));
    S.roof(C, 2, 2, (mb, lod) => {
      if (lod < 2) mb.use(0xe5522f, M.PLAIN).cyl(0, 0, 0, 0.12, 9, lod ? 3 : 7, { r1: 0.04 });
    });
    if (E.court) S.ducts(T, 'b', 3);
    if (r.chance(0.65)) {
      const g = r.i(1, 2);
      for (let i = 0; i < g; i++)
        S.roof(pod, Math.min(12, W * 0.24), Math.min(7, D * 0.2), (mb, lod, q, w, d) =>
          roofGarden(mb, -w / 2, -d / 2, w / 2, d / 2, 0, q, lod),
        );
    }
    S.solar(pod, 0.3);
    if (typeof sk.m !== 'number' && r.chance(0.35) && !sk.led)
      S.sunfins(T, 'f', { step: 2.8, d: 0.7, from: 0.2, hex: r.pick([0xf0f1ee, acc]) });
    S.num(C, 'f', r.pick(['N', 'K', 'S', 'R']) + r.i(1, 9), {
      h: cw * 0.3,
      y: H + 1.2,
      hex: lum(C.hex) > 170 ? acc : WHITE,
      t: 0.5,
    });
    const u = clamp(tx - E.x0 + tw / 2, 6, W - 6);
    S.entry(pod, 'f', u, { w: 8, h: Math.min(4.4, P - 0.6), depth: 3.6, accent: acc });
    S.approach(pod, u, r.f(5, 8));
    S.name(pod, 'f', r.pick(['SEIKAI TECH', 'INNOVATION', 'ROBOTICS', 'MOONSHOT LAB']), {
      h: 0.9,
      hex: acc,
      t: s > 0 ? 0.2 : 0.8,
    });
    finish(S);
  },
});

// ------------------------------------------------------------------------------------------------ campus squares (use: quad)
const QUAD = {
  use: 'quad',
  zones: { TECH: 1, CIVIC: 0.1 },
  int: [0, 1],
  fac: FAR.PLAIN,
  w: [38, 132],
  d: [33, 112],
  floors: [1, 1],
  floorH: 3.6,
};
/** Walls of a small pavilion under a slab roof: kiosk, cycle shop, café. Returns its box. */
function kiosk(S, w, d, score, o = {}) {
  const q = S.fit(w, d, score, 1);
  if (!q) return null;
  const r = S.r,
    ph = o.hex ?? r.pick([0xf6f4ee, 0xc79a6c, 0x9fb4c4, 0xe5a07a]),
    v = S.vol(q.x0 + 1.4, q.z0 + 0.8, q.x1 - 1.4, q.z1 - 1.6, 3.3, {
      hex: 0xe9edf0,
      m: { f: HALLG, b: M.WOOD, l: HALLG, r: HALLG },
      bay: 3,
      fh: 3.3,
      edge: false,
      low: true,
    });
  S.area('stone', q.x0, q.z0, q.x1, q.z1 + 0.2);
  S.add((mb, lod) => {
    mb.use(ph, M.METAL_PANEL).box(q.x0, 3.45, q.z0, q.x1, 3.85, q.z1, lod > 1 ? 'xXzZY' : 'xXyzZY');
    if (lod) return;
    mb.use(0xf4f6f6, M.PLAIN);
    const n = Math.max(1, Math.round((q.x1 - q.x0) / 4));
    for (let i = 0; i <= n; i++) mb.cbox(lerp(q.x0 + 0.3, q.x1 - 0.3, i / n), 0, q.z1 - 0.3, 0.12, 3.45, 0.12, 'xXzZ');
  });
  S.on(
    v,
    'f',
    (mb, L, lod, e) => {
      door(mb, L / 2, 0, 0, 1.8, 2.3, { kind: 'glass' }, lod);
      fasciaSign(mb, Math.min(L * 0.5, L - 1.4), 2.55, 0, 2.2, 0.55, { group: 'food' }, e, lod);
    },
    1,
  );
  return v;
}
/** Lawn between paths; keeps clear of the claims made before. */
Site.prototype.lawn = function (x0, z0, x1, z1) {
  this.area('grass', x0, z0, x1, z1);
};
const quadFar = (S, extra = []) => {
  S.F = { color: 0x9dcf76, roof: 0x9dcf76, boxes: extra.length ? extra : [[0, 0, 4, 4, 0, 3]] };
};
/** Flat ground of a square for lod 2, when the lot slab is no longer drawn: lawn with paths in one plane. */
const quadLow = (S, hex = 0x9dcf76, path = 0xd9cdb8, pw = 6) =>
  S.add((mb, lod) => {
    if (lod < 2) return;
    const { X, Z } = S,
      y = 0.05,
      p = pw / 2;
    mb.use(hex, M.PLAIN);
    for (const [a, c] of [
      [-X, -p],
      [p, X],
    ])
      for (const [e, f] of [
        [-Z, -p],
        [p, Z],
      ])
        mb.box(a, y, e, c, y, f, 'Y');
    mb.use(path, M.PLAIN).box(-p, y, -Z, p, y, Z, 'Y');
    mb.box(-X, y, -p, -p, y, p, 'Y');
    mb.box(p, y, -p, X, y, p, 'Y');
    if (S.b.drop > 0.3) mb.box(-X, -S.b.drop, -Z, X, y, Z, 'xXzZ');
  });

arch({
  ...QUAD,
  id: 'tech_quad_ginkgo',
  zh: '银杏大道方庭',
  plan(S, b, rng) {
    const r = S.r,
      { X, Z } = S,
      pw = clamp(X * 0.13, 4, 8),
      k = r.pick(['stone', 'setts', 'plaza', 'brick']),
      acc = r.pick(ACC),
      R = r.pick(['fountain', 'sculpture', 'clock']),
      cr = 6.5,
      id = r.pick([GINKGO, GINKGO, GINKGO, 'tree_sakura']);
    S.ground = { kind: 'grass' };
    quadLow(S);
    S.gate(0, pw, 'steps');
    S.way = { x: 0, w: pw, z0: cr + 1.5 };
    S.area(k, -pw / 2, -Z, pw / 2, Z);
    S.area(k, -X, -pw * 0.35, X, pw * 0.35);
    S.area('paving', -X, -Z, X, -Z + 2.2);
    S.area('paving', -X + 1.2, -Z, -X + 3.2, Z);
    S.area('paving', X - 3.2, -Z, X - 1.2, Z);
    S.area(r.pick(['stone', 'plaza']), -cr, -cr, cr, cr);
    S.claim(-pw / 2, -Z, pw / 2, Z);
    S.claim(-X, -pw * 0.35, X, pw * 0.35);
    S.claim(-3, -3, 3, 3);
    const c = acc,
      a = R === 'fountain' ? 'fountain' : R === 'clock' ? 'post_clock' : 'sculpture',
      sid = r.pick(['arcs', 'mobius', 'atom', 'helix']);
    S.add((mb, lod) => {
      if (!lod)
        at(mb, 0, 0, 0, 0, () =>
          a === 'sculpture'
            ? FURN.sculpture(mb, sid, c)
            : a === 'fountain'
              ? FURN.fountain(mb, 2.6)
              : FURN.post_clock(mb, 0x55657e),
        );
    });
    for (const [x, z, y] of [
      [4.6, 4.6, -2.36],
      [-4.6, 4.6, 2.36],
      [4.6, -4.6, -0.78],
      [-4.6, -4.6, 0.78],
    ])
      if (S.free(x - 1, z - 1, x + 1, z + 1)) {
        S.claim(x - 1, z - 1, x + 1, z + 1);
        S.add((mb, lod) => {
          if (!lod) prop(mb, 'bench', x, 0, z, y);
        });
      }
    for (const e of [-1, 1])
      for (let z = Z - 3; z > -Z + 3; z -= r.f(6.5, 7.5)) S.tree(e * (pw / 2 + 1.7), z, id, 0.95, false);
    for (const e of [-1, 1])
      for (let x = 9; x < X - 5; x += 8)
        S.tree(e * x, pw * 0.35 + 1.8, r.chance(0.7) ? id : 'tree_zelkova', 0.8, false);
    if (X > 26) kiosk(S, r.f(10, 14), 7, (x, z) => Math.abs(x) * 0.4 - Math.abs(z) * 0.2 + r.f(0, 6));
    S.bikes(12, (x, z) => -z);
    if (X > 30) S.bikes(10, (x, z) => z);
    for (let i = 0; i < 3; i++) S.toy('pergola', 5.8, 3.4, () => r.f(0, 10));
    finish(S, {
      bikes: false,
      art: 0.3,
      trees: [id, 'tree_zelkova', 'tree_camphor'],
      front: id,
      fence: 0.5,
      n: Math.round((X * Z) / 60),
    });
    quadFar(S);
  },
});
arch({
  ...QUAD,
  id: 'tech_quad_forum',
  zh: '露天阶梯剧场方庭',
  plan(S, b, rng) {
    const r = S.r,
      { X, Z } = S,
      acc = r.pick(ACC),
      n = clamp(Math.round(Math.min(X, Z) / 5.5), 3, 6),
      R0 = clamp(Math.min(X, Z) * 0.24, 4.6, 8),
      t = 1.15,
      R = R0 + n * t,
      cx = r.f(-0.35, 0.35) * Math.max(0, X - R - 3),
      cz = -Z + R + 2.4,
      hex = r.pick([0xe6e0d2, 0xdcdfe0, 0xd3ae82]),
      wd = hex === 0xd3ae82,
      k = r.pick(['plaza', 'stone', 'setts']);
    S.ground = { kind: 'grass' };
    quadLow(S, 0x9dcf76, 0xe2d8c8, 8);
    const pw = 5;
    S.gate(cx, pw, 'steps');
    S.way = { x: cx, w: pw, z0: cz + R0 + 2 };
    S.area(k, cx - R - 1.4, cz - R - 1.4, cx + R + 1.4, cz + 1.4);
    S.area(k, cx - R0 - 2, cz, cx + R0 + 2, cz + R0 + 1);
    S.area('wood', cx - R0 * 0.62, cz + 1.2, cx + R0 * 0.62, cz + R0 * 0.78);
    S.area(k, cx - pw / 2, cz + R0, cx + pw / 2, Z);
    S.area('paving', -X, cz + R0 + 1, X, cz + R0 + 4);
    S.claim(cx - R - 0.6, cz - R - 0.6, cx + R + 0.6, cz + 1.4);
    S.claim(cx - R0 - 2, cz, cx + R0 + 2, cz + R0 + 1);
    S.claim(cx - pw / 2, cz + R0, cx + pw / 2, Z);
    S.add((mb, lod) => {
      const seg = lod > 1 ? 5 : lod ? 7 : 20,
        P = (q, i, y) => {
          const a = Math.PI + (i / seg) * Math.PI;
          return [cx + Math.cos(a) * q, y, cz + Math.sin(a) * q];
        },
        m = lod > 1 ? 1 : lod ? 2 : n,
        hh = n * 0.42;
      for (let j = 0; j < m; j++) {
        const a = R0 + (j * n * t) / m,
          c = R0 + ((j + 1) * n * t) / m,
          y0 = (hh * j) / m,
          y1 = (hh * (j + 1)) / m;
        for (let i = 0; i < seg; i++) {
          mb.use(hex, wd ? M.WOOD : M.STONE).quad(P(a, i, y0), P(a, i + 1, y0), P(a, i + 1, y1), P(a, i, y1));
          mb.use(mixHex(hex, 0xffffff, j % 2 ? 0.3 : 0.12), wd ? M.WOOD : M.STONE).quad(
            P(a, i, y1),
            P(a, i + 1, y1),
            P(c, i + 1, y1),
            P(c, i, y1),
          );
        }
      }
      mb.use(0xcfd4d6, M.CONCRETE);
      for (let i = 0; i < seg; i++)
        mb.quad(P(R, i + 1, lod > 1 ? -b.drop : 0), P(R, i, lod > 1 ? -b.drop : 0), P(R, i, hh), P(R, i + 1, hh));
      for (let j = 0; j < m; j++) {
        const a = R0 + (j * n * t) / m,
          c = R0 + ((j + 1) * n * t) / m,
          y1 = (hh * (j + 1)) / m;
        mb.quad([cx + a, 0, cz], [cx + c, 0, cz], [cx + c, y1, cz], [cx + a, y1, cz]);
        mb.quad([cx - c, 0, cz], [cx - a, 0, cz], [cx - a, y1, cz], [cx - c, y1, cz]);
      }
      if (!lod)
        railing(
          mb,
          Array.from({ length: seg + 1 }, (_, i) => {
            const p = P(R - 0.12, seg - i, 0);
            return [p[0], p[2]];
          }),
          hh,
          { kind: 'pipe', h: 1, hex: 0xf2f2ee },
        );
    });
    if (r.chance(0.6))
      S.add((mb, lod) => {
        if (lod > 1) return;
        const zc = cz + R0 * 0.8,
          h = 4.8,
          w = R0 * 0.72;
        mb.use(0xf4f6f6, M.PLAIN);
        if (!lod) for (const x of [-w, w]) mb.cbox(cx + x, 0, zc, 0.2, h, 0.2, 'xXzZ');
        mb.use(acc, M.PLAIN);
        const A = [
          [cx - w, h, zc],
          [cx + w, h, zc],
          [cx + w * 0.8, h - 1.1, cz + 0.6],
          [cx - w * 0.8, h + 0.6, cz + 0.6],
        ];
        mb.quad(A[0], A[1], A[2], A[3]);
        mb.quad(A[3], A[2], A[1], A[0]);
        if (!lod) {
          mb.use(0xf4f6f6, M.PLAIN);
          for (const [q, x] of [
            [A[2], w * 0.8],
            [A[3], -w * 0.8],
          ])
            mb.cbox(cx + x, 0, cz + 0.6, 0.14, q[1], 0.14, 'xXzZ');
        }
      });
    {
      const q = S.fit(r.f(9, 18), r.f(5, 8), (x, z) => z * 0.2 + r.f(0, 8), 1) || null;
      if (q) {
        S.foot.push({ x0: q.x0, z0: q.z0, x1: q.x1, z1: q.z1 });
        S.add((mb, lod) => {
          if (lod > 1) return;
          mb.use(0xe3e0d6, M.STONE);
          strip(
            mb,
            [
              [q.x0 + 0.2, q.z1 - 0.2],
              [q.x1 - 0.2, q.z1 - 0.2],
              [q.x1 - 0.2, q.z0 + 0.2],
              [q.x0 + 0.2, q.z0 + 0.2],
            ],
            0.4,
            -0.02,
            0.38,
            { closed: true },
          );
          mb.use(0x7cc4e8, M.WATER_STILL).box(q.x0 + 0.4, 0.2, q.z0 + 0.4, q.x1 - 0.4, 0.2, q.z1 - 0.4, 'Y');
          if (lod) return;
          for (let i = 0; i < 3; i++) {
            const x = lerp(q.x0 + 1.6, q.x1 - 1.6, (i + 0.5) / 3),
              z = (q.z0 + q.z1) / 2;
            mb.use(0xe3f1f8, M.PLAIN).cyl(x, 0.2, z, 0.14, 1.5, 6, { r1: 0.03 });
          }
        });
      }
    }
    if (X > 27)
      kiosk(S, r.f(10, 15), 7.4, (x, z) => Math.abs(x) * 0.3 + z * 0.1 + r.f(0, 5), { hex: r.pick([acc, 0xf6f4ee]) });
    S.bikes(10, (x, z) => z);
    finish(S, { bikes: false, art: 0.9, fence: 0.2, n: Math.round((X * Z) / 40) });
    quadFar(S, [[cx, cz - R * 0.6, R * 1.7, R * 0.7, 0, n * 0.42]]);
  },
});
arch({
  ...QUAD,
  id: 'tech_quad_lawn',
  zh: '钟塔草坪方庭',
  plan(S, b, rng) {
    const r = S.r,
      { X, Z } = S,
      m = clamp(Math.min(X, Z) * 0.16, 3.4, 7),
      k = r.pick(['brick', 'plaza', 'stone']),
      brick = r.pick([...BRICK, 0xe6e0d2, 0xcfdce8]),
      th = r.f(15, 24),
      tw = r.f(3.4, 4.6),
      tx = r.pick([-1, 0, 1]) * (X - m - 5),
      acc = r.pick(ACC),
      F = r.pick(['tree_zelkova', 'tree_sakura', GINKGO, 'tree_camphor']);
    S.ground = { kind: k };
    const L = { x0: -X + m, x1: X - m, z0: -Z + m, z1: Z - Math.max(m, S.need('steps') + 2.4) };
    S.gate(tx ? 0 : r.f(-0.4, 0.4) * X, 5, 'steps');
    S.way = { x: 0, w: 5, z0: L.z1 + 0.6 };
    S.lawn(L.x0, L.z0, L.x1, L.z1);
    quadLow(S, 0x9dcf76, 0xd9b8a0, 3);
    const T = S.vol(tx - tw / 2, L.z0 - 0.6, tx + tw / 2, L.z0 - 0.6 + tw, th, {
      hex: brick,
      m: brick > 0xcf0000 && brick < 0xe00000 ? M.BRICK : M.STONE,
      led: { sides: 'frbl', d: 0.18, h: 0.26, hex: WHITE },
      fh: th / 3.02,
      ...(r.chance(0.6)
        ? {
            top: {
              k: 'hip',
              rise: tw * r.f(0.7, 1.4),
              hex: r.pick([0x5f6f88, 0xb5614c, 0x4f8a78]),
              over: 0.35,
              mat: M.ROOF_METAL,
            },
          }
        : { edge: { kind: 'crenel', h: 1.1 } }),
    });
    for (const s of 'frbl') S.on(T, s, (mb, l, lod) => clock(mb, l / 2, th - 1.9, lod ? 0 : 0.1, tw * 0.31, lod), 1);
    S.area(k, tx - tw / 2 - 2.2, L.z0 - 1, tx + tw / 2 + 2.2, L.z0 + tw + 2);
    const net_ = r.chance(0.55);
    if (net_ && X > 24 && Z > 20) {
      const cw = Math.min(28, (L.x1 - L.x0) * 0.5),
        cd = 15,
        cx = -Math.sign(tx || 1) * ((L.x1 - L.x0) / 2 - cw / 2 - 2),
        q = { x0: cx - cw / 2, x1: cx + cw / 2, z0: L.z1 - cd - 2, z1: L.z1 - 2 };
      if (S.free(q.x0, q.z0, q.x1, q.z1)) {
        S.field(q.x0, q.z0, q.x1, q.z1, 'turf', { goals: true });
      }
    }
    for (const e of [-1, 1]) for (let z = L.z1 - 2; z > L.z0 + 2; z -= 7.5) S.tree(e * (X - m * 0.5), z, F, 0.85);
    for (let x = L.x0 + 2; x < L.x1; x += 8) {
      S.tree(x, -Z + m * 0.45, F, 0.8);
      if (Math.abs(x) > 5) S.tree(x, Z - m * 0.4, F, 0.8);
    }
    for (const e of [-1, 1])
      for (let z = L.z1 - 5.7; z > L.z0 + 2; z -= 15) S.small('bench', e * (X - m * 0.5), z, e * -HALF, 1.8, 0.8);
    S.bikes(12, (x, z) => -z);
    for (let i = 0; i < 2; i++) S.toy('pergola', 5.8, 3.4, (x, z) => -Math.abs(z) + r.f(0, 9));
    if (X > 27 && Z > 22) kiosk(S, r.f(10, 13), 7, (x, z) => Math.abs(x) * 0.5 + r.f(0, 6));
    S.toy('sculpture', 5.8, 2.6, (x, z) => -Math.abs(x) - Math.abs(z), r.pick(['arcs', 'helix', 'atom', 'cubes']), acc);
    finish(S, {
      bikes: false,
      art: 0.2,
      fence: 0.25,
      front: F,
      trees: [F, 'tree_round_s'],
      n: Math.round((X * Z) / 75),
    });
    S.F = { color: brick, roof: 0x5f6f88, boxes: [[tx, L.z0 - 0.6 + tw / 2, tw, tw, 0, th + 2]] };
  },
});
archetypes.forEach(fitFar); // far boxes follow the mesh of lod 2
