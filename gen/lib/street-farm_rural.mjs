// The road net of the farmland (pattern farm_rural): field roads on the borders of the painted parcels, lanes along dikes, forest edges and terrace edges, villages, estates.
//   Lattice: every farm district paints its flat land in blocks of 200 x 120 m along its own axis (fieldPieces in src/layers/terrain.paint.js, gravel track 1.0 to 3.8 m beside every border). A paved field road
//   lies exactly on the track of a border, so it never cuts a parcel. Which borders are paved comes from hashes of the lattice, so roads go on in the next superblock, across main roads.
//   new Net(sb, kit): net.lanes (dikes, foot of the hills), net.ways(...) unit pieces of the lattice, net.take(...) the chosen ones, net.lines() -> lines for the kernel
import { ROADS as R } from '../../core/constants.js';
import { hash01 } from '../../core/rng.js';
import { DISTRICTS } from '../../plan/districts.js';
import { farmOf } from '../../src/layers/terrain.paint.js';
export const BU = 200,
  BV = 120,
  OFF = 1.4,
  CU = 6,
  CV = 10; // block of parcels, middle of its track, cell of 1200 x 1200 m that shares one plan
const rad = Math.PI / 180,
  FARMS = DISTRICTS.filter((d) => d.zone === 'FARM').map((d) => ({
    id: d.id,
    x: d.x,
    z: d.z,
    c: Math.cos(d.ang * rad),
    s: Math.sin(d.ang * rad),
    crop: d.crop || 'paddy',
    a: d.ang * rad,
  }));
export const frame = (i) => FARMS[i];
export { farmOf };
export const toWorld = (f, u, v) => [f.x + u * f.c - v * f.s, f.z + u * f.s + v * f.c],
  toLocal = (f, x, z) => [(x - f.x) * f.c + (z - f.z) * f.s, (z - f.z) * f.c - (x - f.x) * f.s];
/** Which borders inside a cell are paved: along u (every 240 to 480 m) and, between two of them, along v (every 400 to 600 m, or 200 where vegetables are grown). */
const PLAN = {
  paddy: {
    V: [
      [3, 6],
      [2, 5, 8],
      [3, 7],
      [4, 7],
      [3, 5, 8],
      [4, 7],
    ],
    U: [[2, 4], [3], [2, 4], [4], [2], [2, 5]],
    same: 0.4,
  },
  field: {
    V: [
      [3, 7],
      [2, 5, 8],
      [4, 7],
      [3, 6],
      [5, 8],
    ],
    U: [[2, 4], [1, 3, 5], [3], [2, 5], [2], [4]],
    same: 0.3,
  },
  tea: {
    V: [
      [3, 7],
      [4, 7],
      [2, 5, 8],
      [3, 6],
    ],
    U: [[3], [2, 4], [2], [4], [3, 5]],
    same: 0.2,
  },
};
const pick = (L, h) => L[Math.min(L.length - 1, Math.floor(h * L.length))],
  K = (d, m, n) => ((m + 512) * 1024 + n + 512) * 2 + d;

/** Lines around the places where a value passes a level: marching squares on a raster g[j * nx + i], points in raster units. */
export function iso(g, nx, ny, level) {
  const next = new Map(),
    P = new Map(),
    at = (i, j) => g[j * nx + i] - level,
    put = (a, b) => {
      (next.get(a) || next.set(a, []).get(a)).push(b);
      (next.get(b) || next.set(b, []).get(b)).push(a);
    };
  const X = (i, j) => {
      const k = (j * nx + i) * 2;
      if (!P.has(k)) {
        const a = at(i, j),
          b = at(i + 1, j);
        P.set(k, [i + a / (a - b), j]);
      }
      return k;
    },
    Y = (i, j) => {
      const k = (j * nx + i) * 2 + 1;
      if (!P.has(k)) {
        const a = at(i, j),
          b = at(i, j + 1);
        P.set(k, [i, j + a / (a - b)]);
      }
      return k;
    };
  for (let j = 0; j + 1 < ny; j++)
    for (let i = 0; i + 1 < nx; i++) {
      const a = at(i, j) > 0,
        b = at(i + 1, j) > 0,
        c = at(i + 1, j + 1) > 0,
        d = at(i, j + 1) > 0;
      if (a === b && b === c && c === d) continue;
      const E = [];
      if (a !== b) E.push(X(i, j));
      if (b !== c) E.push(Y(i + 1, j));
      if (c !== d) E.push(X(i, j + 1));
      if (d !== a) E.push(Y(i, j));
      if (E.length === 2) put(E[0], E[1]);
      else {
        put(E[0], E[a ? 1 : 3]);
        put(E[2], E[a ? 3 : 1]);
      }
    }
  const out = [],
    used = new Set(),
    walk = (k) => {
      const l = [];
      while (k !== undefined && !used.has(k)) {
        used.add(k);
        l.push(P.get(k));
        k = next.get(k).find((q) => !used.has(q));
      }
      return l;
    };
  for (const [k, l] of next) if (l.length === 1 && !used.has(k)) out.push(walk(k));
  for (const k of next.keys())
    if (!used.has(k)) {
      const l = walk(k);
      if (l.length > 2) l.push(l[0]);
      out.push(l);
    }
  return out;
}

/** Pieces of line in cells of 80 m: who is near, what is crossed. */
export class Segs {
  constructor() {
    this.m = new Map();
  }
  add(pts, o) {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1],
        b = pts[i],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]),
        n = Math.max(1, Math.ceil(l / 70));
      if (l < 0.01) continue;
      for (let k = 0; k < n; k++) {
        const p = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n],
          q = [a[0] + ((b[0] - a[0]) * (k + 1)) / n, a[1] + ((b[1] - a[1]) * (k + 1)) / n],
          s = { p, q, dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l, ...o, o };
        this.each(p, q, 0, (c, key) => {
          if (c) c.push(s);
          else this.m.set(key, [s]);
        });
      }
    }
  }
  each(p, q, r, f) {
    const c = (v) => Math.floor((v + 24000) / 80);
    for (let j = c(Math.min(p[1], q[1]) - r); j <= c(Math.max(p[1], q[1]) + r); j++)
      for (let i = c(Math.min(p[0], q[0]) - r); i <= c(Math.max(p[0], q[0]) + r); i++)
        f(this.m.get(j * 1024 + i), j * 1024 + i);
  }
  /** nearest piece within r that passes a test: { d, x, z, s } */
  near(x, z, r, ok = null) {
    let b = null,
      bd = r;
    this.each([x, z], [x, z], r, (c) => {
      if (c)
        for (const s of c) {
          const l = (s.q[0] - s.p[0]) * s.dx + (s.q[1] - s.p[1]) * s.dz,
            t = Math.max(0, Math.min(l, (x - s.p[0]) * s.dx + (z - s.p[1]) * s.dz)),
            px = s.p[0] + s.dx * t,
            pz = s.p[1] + s.dz * t,
            d = Math.hypot(px - x, pz - z);
          if (d < bd && (!ok || ok(s))) {
            bd = d;
            b = { d, x: px, z: pz, s };
          }
        }
    });
    return b;
  }
  /** crossings of the piece a -> b: [{ t (m from a), s, sin }] */
  hits(a, b) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      ux = (b[0] - a[0]) / L,
      uz = (b[1] - a[1]) / L,
      o = [],
      seen = new Set();
    this.each(a, b, 0, (c) => {
      if (c)
        for (const s of c) {
          if (seen.has(s)) continue;
          seen.add(s);
          const p = (s.p[0] - a[0]) * -uz + (s.p[1] - a[1]) * ux,
            q = (s.q[0] - a[0]) * -uz + (s.q[1] - a[1]) * ux;
          if (p > 0 === q > 0) continue;
          const f = p / (p - q),
            t = (s.p[0] + (s.q[0] - s.p[0]) * f - a[0]) * ux + (s.p[1] + (s.q[1] - s.p[1]) * f - a[1]) * uz;
          if (t >= 0 && t <= L) o.push({ t, s, sin: Math.abs(ux * s.dz - uz * s.dx) });
        }
    });
    return o.sort((p, q) => p.t - q.t);
  }
}

export class Net {
  constructor(sb, kit) {
    this.sb = sb;
    this.kit = kit;
    this.G = new Segs();
    this.lanes = [];
    this.N = new Map();
    this.E = FARMS.map(() => new Map());
    this.on = FARMS.map(() => new Set());
    this.ban = FARMS.map(() => new Set());
    this.rib = FARMS.map(() => new Set());
    this.stubs = [];
    for (const s of [...sb.sides, ...sb.inner])
      this.G.add(s.pts, { t: s.t, open: s.t === 'road' ? s.open : true, cls: s.cls ?? 99, id: s.id });
    for (const c of sb.canals) this.G.add(c.pts, { t: 'canal', open: true, half: c.half });
    const { x0, z0, x1, z1 } = sb.box;
    this.F = [
      ...new Set(
        FARMS.length
          ? Array.from({ length: 81 }, (_, i) =>
              farmOf(x0 + ((x1 - x0) * (i % 9)) / 8, z0 + ((z1 - z0) * ((i / 9) | 0)) / 8),
            )
          : [],
      ),
    ];
    this.borders();
  }
  /** Where the fields of two districts meet, a road runs along the border. */
  borders() {
    const { sb } = this,
      D = Math.hypot(sb.box.x1 - sb.box.x0, sb.box.z1 - sb.box.z0);
    for (const i of this.F)
      for (const j of this.F)
        if (i < j) {
          const a = FARMS[i],
            b = FARMS[j],
            l = Math.hypot(b.x - a.x, b.z - a.z),
            dx = -(b.z - a.z) / l,
            dz = (b.x - a.x) / l,
            cx = (sb.box.x0 + sb.box.x1) / 2,
            cz = (sb.box.z0 + sb.box.z1) / 2,
            m = [(a.x + b.x) / 2, (a.z + b.z) / 2],
            t0 = (cx - m[0]) * dx + (cz - m[1]) * dz;
          let run = [];
          const end = () => {
            if (run.length > 6) {
              this.G.add(run, { t: 'frame', open: true });
              this.lanes.push({ pts: run, w: 5.5, pr: 9 });
            }
            run = [];
          };
          for (let s = -D; s <= D; s += 20) {
            const x = m[0] + dx * (t0 + s),
              z = m[1] + dz * (t0 + s),
              k = farmOf(x + (a.x - x) * 1e-3, z + (a.z - z) * 1e-3);
            if (sb.inside(x, z) && (k === i || k === j)) run.push([x, z]);
            else end();
          }
          end();
        }
  }
  /** A lane that is there before the field roads: they end on it or cross it. Leaves out what runs too close beside other roads. */
  lane(pts, o = {}, { min = 160, clear = 46 } = {}) {
    const { sb } = this,
      q = this.kit.resample(pts, 18);
    let run = [],
      made = 0;
    const end = () => {
      if (this.kit.polyLen(run) >= min) {
        this.G.add(run, { t: 'lane', open: true });
        this.lanes.push({ w: 4.4, pr: 6, ...o, pts: run });
        made++;
      }
      run = [];
    };
    q.forEach((p, i) => {
      const a = q[Math.max(0, i - 1)],
        b = q[Math.min(q.length - 1, i + 1)],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        n =
          clear &&
          this.G.near(
            p[0],
            p[1],
            clear,
            (s) =>
              (s.t === 'road' || s.t === 'lane' || s.t === 'frame') &&
              Math.abs((s.dx * (b[0] - a[0]) + s.dz * (b[1] - a[1])) / l) > 0.75,
          );
      if (sb.inside(p[0], p[1]) && sb.ok(p[0], p[1]) && !n) run.push(p);
      else {
        if (n && run.length) run.push([n.x, n.z]);
        end();
      }
    });
    end();
    return made;
  }
  node(f, m, n) {
    const k = K(0, m, n) * 4 + f;
    let v = this.N.get(k);
    if (v === undefined) {
      const p = toWorld(FARMS[f], m * BU + OFF, n * BV + OFF);
      v = { p, in: this.sb.inside(p[0], p[1]) && this.sb.ok(p[0], p[1]) && farmOf(p[0], p[1]) === f };
      this.N.set(k, v);
    }
    return v;
  }
  /** Follows the way from a towards b: { full } or { t: metres that can be used, at: 'road' | 'lane' } or null. */
  walk(a, b, main) {
    const { sb, G } = this,
      L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      ux = (b[0] - a[0]) / L,
      uz = (b[1] - a[1]) / L,
      H = G.hits(a, b);
    let stop = L,
      good = null,
      lane = null;
    const spans = [];
    for (const h of H) {
      if (h.s.t === 'canal') {
        if (main && h.sin > 0.7) spans.push([h.t - h.s.half - 14, h.t + h.s.half + 14]);
        else {
          stop = h.t - h.s.half;
          break;
        }
      } else if (h.s.t !== 'lane' && h.s.t !== 'frame') {
        stop = h.t;
        if (h.s.t === 'road' ? h.s.open && h.sin > 0.74 : h.s.t === 'land' && h.s.id !== 'none' && h.sin > 0.6)
          good = h;
        /* beside water, forest and expressways only as far as the lane there */ break;
      } else if (h.s.t === 'frame') {
        stop = h.t;
        if (h.sin > 0.7) good = h;
        break;
      }
    }
    const n = Math.max(2, Math.ceil(stop / 14)),
      st = stop / n;
    let y0 = null,
      y1 = null;
    for (let i = 0; i <= n; i++) {
      const t = i * st,
        x = a[0] + ux * t,
        z = a[1] + uz * t,
        y = sb.hs(x, z),
        br = spans.some((s) => t > s[0] && t < s[1]);
      if ((!br && !sb.ok(x, z) && t < stop - 7) || (!br && y0 !== null && Math.abs(y - y0) > 28 * 0.082)) {
        stop = Math.max(0, t - st);
        good = null;
        break;
      }
      y0 = br ? null : y1;
      y1 = y;
    }
    for (const h of H) if (h.s.t === 'lane' && h.t < stop - 2 && h.t > 14 && h.sin > 0.6) lane = h;
    if (stop >= L - 0.01 && !good) return { full: true };
    if (good && good.t > 2) return { t: good.t, at: 'road', side: good.s };
    return lane ? { t: lane.t, at: 'lane' } : null;
  }
  /** Unit piece of the lattice: d 0 along u from (m, n) to (m + 1, n), d 1 along v. Returns { full } | { a, b } (usable parts at both ends) | null */
  way(f, d, m, n, main = false) {
    const k = K(d, m, n),
      c = this.E[f].get(k);
    if (c !== undefined && (!main || c === null || c.full || c.main)) return c;
    const A = this.node(f, m, n),
      B = d ? this.node(f, m, n + 1) : this.node(f, m + 1, n);
    let r = null;
    if (A.in || B.in) {
      const S = [0.12, 0.31, 0.5, 0.69, 0.88].filter((t) => {
        const x = A.p[0] + (B.p[0] - A.p[0]) * t,
          z = A.p[1] + (B.p[1] - A.p[1]) * t,
          l = d ? BV : BU,
          dx = (B.p[0] - A.p[0]) / l,
          dz = (B.p[1] - A.p[1]) / l,
          q = this.G.near(x, z, 52, (s) => s.t !== 'canal' && Math.abs(s.dx * dx + s.dz * dz) > 0.8);
        return !!q;
      });
      if (S.length < 3) {
        const a = A.in ? this.walk(A.p, B.p, main) : null;
        if (a?.full && B.in) r = { full: true };
        else {
          const b = B.in ? this.walk(B.p, A.p, main) : null;
          if ((a && !a.full) || (b && !b.full)) r = { a: a?.full ? null : a, b: b?.full ? null : b };
        }
      }
    }
    if (r) r.main = main;
    this.E[f].set(k, r);
    return r;
  }
  /** Is this border of parcels paved? 0 no, 1 field road, 2 main farm road */
  want(f, d, m, n) {
    const I = Math.floor(m / CU),
      J = Math.floor(n / CV),
      mi = m - I * CU,
      ni = n - J * CV,
      T = PLAN[FARMS[f].crop] || PLAN.paddy,
      h = (k) => hash01(I, J, f, k);
    if (!d) return ni === 0 ? 2 : pick(T.V, h(1)).includes(ni) ? 1 : 0;
    if (mi === 0) return 2;
    const V = pick(T.V, h(1));
    let band = 0;
    for (const v of V) if (ni >= v) band++;
    return pick(T.U, h(1) < T.same ? h(3) : hash01(I, J, f, 10 + band)).includes(mi) ? 1 : 0;
  }
  range(f) {
    const b = this.sb.box,
      F = FARMS[f],
      Q = [
        [b.x0, b.z0],
        [b.x1, b.z0],
        [b.x0, b.z1],
        [b.x1, b.z1],
      ].map((p) => toLocal(F, p[0], p[1]));
    return {
      m0: Math.floor(Math.min(...Q.map((q) => q[0])) / BU) - 1,
      m1: Math.ceil(Math.max(...Q.map((q) => q[0])) / BU) + 1,
      n0: Math.floor(Math.min(...Q.map((q) => q[1])) / BV) - 1,
      n1: Math.ceil(Math.max(...Q.map((q) => q[1])) / BV) + 1,
    };
  }
  /** All unit pieces of a rectangle of lattice blocks: { rim: [[d, m, n]...], core: [...] } */
  rect(m0, n0, a, b) {
    const rim = [],
      core = [];
    for (let n = n0; n <= n0 + b; n++)
      for (let m = m0; m < m0 + a; m++) (n === n0 || n === n0 + b ? rim : core).push([0, m, n]);
    for (let m = m0; m <= m0 + a; m++)
      for (let n = n0; n < n0 + b; n++) (m === m0 || m === m0 + a ? rim : core).push([1, m, n]);
    return { rim, core };
  }
  /** Chooses the field roads, then repairs loose ends: they turn along the next border to another road, or go straight to the main road. */
  choose() {
    for (const f of this.F) {
      const r = this.range(f),
        on = this.on[f],
        ban = this.ban[f];
      for (let m = r.m0; m <= r.m1; m++)
        for (let n = r.n0; n <= r.n1; n++)
          for (const d of [0, 1]) {
            const w = this.want(f, d, m, n),
              k = K(d, m, n);
            if (w && !ban.has(k) && this.way(f, d, m, n, w === 2)) on.add(k);
          }
      const arms = (m, n) =>
          [
            [0, m, n, 1],
            [0, m - 1, n, 0],
            [1, m, n, 1],
            [1, m, n - 1, 0],
          ].map(([d, a, b, s]) => ({ d, m: a, n: b, s, to: d ? [a, s ? b + 1 : b] : [s ? a + 1 : a, b] })),
        use = (q) => {
          const w = on.has(K(q.d, q.m, q.n)) && this.way(f, q.d, q.m, q.n);
          return !w ? 0 : w.full ? 1 : (q.s ? w.a : w.b) ? 2 : 0;
        },
        deg = (m, n) => arms(m, n).filter(use).length;
      for (let pass = 0; pass < 2; pass++)
        for (let m = r.m0; m <= r.m1; m++)
          for (let n = r.n0; n <= r.n1; n++) {
            if (!this.node(f, m, n).in || deg(m, n) !== 1) continue;
            if (hash01(m, n, f, 21 + pass) < 0.16) continue;
            const from = arms(m, n).find(use),
              seen = new Map([[m * 1024 + n, null]]),
              Q = [[m, n, 0]];
            for (let g = from, i = 0; g && i < 5; i++) {
              seen.set(g.to[0] * 1024 + g.to[1], null);
              g = arms(g.to[0], g.to[1]).find((q) => q.d === from.d && q.s === from.s && use(q) === 1);
            }
            let hit = null; // not back to the road it comes from
            while (Q.length && !hit) {
              const [a, b, s] = Q.shift();
              if (s >= 4) continue;
              for (const q of arms(a, b)) {
                const k = K(q.d, q.m, q.n),
                  t = q.to[0] * 1024 + q.to[1];
                if (seen.has(t) || ban.has(k) || on.has(k)) continue;
                const w = this.way(f, q.d, q.m, q.n);
                if (!w) continue;
                if (!w.full) {
                  if (q.s ? w.a : w.b) {
                    hit = [k];
                    let c = a * 1024 + b;
                    while (seen.get(c)) {
                      const p = seen.get(c);
                      hit.push(p[0]);
                      c = p[1];
                    }
                    break;
                  }
                  continue;
                }
                seen.set(t, [k, a * 1024 + b]);
                if (deg(q.to[0], q.to[1]) > 0) {
                  hit = [];
                  let c = t;
                  while (seen.get(c)) {
                    const p = seen.get(c);
                    hit.push(p[0]);
                    c = p[1];
                  }
                  break;
                }
                Q.push([q.to[0], q.to[1], s + 1]);
              }
            }
            if (hit) for (const k of hit) on.add(k);
            else {
              const p = this.node(f, m, n).p,
                q = this.G.near(p[0], p[1], 230, (s) => s.t === 'road' && s.open);
              if (q && q.d > 20) {
                const e = [q.x + (q.x - p[0]) * (3 / q.d), q.z + (q.z - p[1]) * (3 / q.d)],
                  w = this.walk(p, e);
                if (w?.at === 'road') this.stubs.push([p, e]);
              }
            }
          }
    }
  }
  /** The chosen pieces joined to long straight lines. */
  lines(style) {
    const out = [];
    for (const f of this.F) {
      const r = this.range(f),
        on = this.on[f];
      for (const d of [0, 1]) {
        const [a0, a1, b0, b1] = d ? [r.m0, r.m1, r.n0, r.n1] : [r.n0, r.n1, r.m0, r.m1];
        for (let a = a0; a <= a1; a++) {
          let run = null,
            rib = false;
          const end = () => {
            if (run && Math.hypot(run.b[0] - run.a[0], run.b[1] - run.a[1]) > 12)
              out.push({ ...style(run.main, f, d, a, run.rib), pts: [run.a, run.b] });
            run = null;
          };
          for (let b = b0 - 1; b <= b1 + 1; b++) {
            const m = d ? a : b,
              n = d ? b : a,
              k = K(d, m, n),
              w = on.has(k) ? this.way(f, d, m, n) : null,
              main = (d ? a % CU : a % CV) === 0;
            if (!w) {
              end();
              continue;
            }
            if (this.rib[f].has(k) !== rib) {
              end();
              rib = !rib;
            }
            const A = this.node(f, m, n).p,
              B = (d ? this.node(f, m, n + 1) : this.node(f, m + 1, n)).p,
              L = d ? BV : BU,
              at = (P, Q, t) => [P[0] + ((Q[0] - P[0]) * t) / L, P[1] + ((Q[1] - P[1]) * t) / L];
            if (w.full) {
              if (!run) run = { a: A, b: B, main, rib };
              run.b = B;
              continue;
            }
            if (w.a) {
              if (!run) run = { a: A, b: A, main, rib };
              run.b = at(A, B, w.a.t + 3);
            }
            end();
            if (w.b) run = { a: at(B, A, w.b.t + 3), b: B, main, rib };
          }
          end();
        }
      }
    }
    return out;
  }
}

/** Raster of 20 m over the superblock with the distance (m) to land that is too steep for fields, and the height of that land. */
export function slopes(sb, { step = 20, lim = 0.078, least = 9, reach = 70 } = {}) {
  const x0 = Math.floor(sb.box.x0 / step) * step - 60,
    z0 = Math.floor(sb.box.z0 / step) * step - 60,
    nx = Math.ceil((sb.box.x1 - x0 + 60) / step),
    nz = Math.ceil((sb.box.z1 - z0 + 60) / step),
    n = nx * nz,
    D = new Float32Array(n).fill(1e3),
    L = new Int32Array(n).fill(-1),
    S = new Uint8Array(n);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * step,
        z = z0 + j * step;
      if (sb.slope(x, z, 14) > lim && sb.ok(x, z)) S[j * nx + i] = 1;
    }
  const size = [];
  const Q = new Int32Array(n);
  for (let k = 0; k < n; k++)
    if (S[k] && L[k] < 0) {
      const id = size.length;
      let a = 0,
        b = 0;
      Q[b++] = k;
      L[k] = id;
      while (a < b) {
        const q = Q[a++],
          i = q % nx,
          j = (q / nx) | 0;
        for (let v = -1; v <= 1; v++)
          for (let u = -1; u <= 1; u++) {
            const p = (j + v) * nx + i + u;
            if (i + u < 0 || i + u >= nx || j + v < 0 || j + v >= nz || !S[p] || L[p] >= 0) continue;
            L[p] = id;
            Q[b++] = p;
          }
      }
      size.push(b);
    }
  const src = new Int32Array(n).fill(-1);
  for (let k = 0; k < n; k++)
    if (S[k] && size[L[k]] >= least) {
      D[k] = 0;
      src[k] = k;
    }
  const near = (k, q) => {
    if (src[q] < 0) return;
    const s = src[q],
      d = Math.hypot((k % nx) - (s % nx), ((k / nx) | 0) - ((s / nx) | 0)) * step;
    if (d < D[k]) {
      D[k] = d;
      src[k] = s;
    }
  };
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (i) near(k, k - 1);
      if (j) {
        near(k, k - nx);
        if (i) near(k, k - nx - 1);
        if (i + 1 < nx) near(k, k - nx + 1);
      }
    }
  for (let j = nz - 1; j >= 0; j--)
    for (let i = nx - 1; i >= 0; i--) {
      const k = j * nx + i;
      if (i + 1 < nx) near(k, k + 1);
      if (j + 1 < nz) {
        near(k, k + nx);
        if (i + 1 < nx) near(k, k + nx + 1);
        if (i) near(k, k + nx - 1);
      }
    }
  void reach;
  return {
    x0,
    z0,
    nx,
    nz,
    step,
    D,
    L,
    src,
    size,
    at: (x, z) => {
      const i = Math.round((x - x0) / step),
        j = Math.round((z - z0) / step);
      return i < 0 || j < 0 || i >= nx || j >= nz ? 1e3 : D[j * nx + i];
    },
  };
}
