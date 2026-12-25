// Shared by verify/checks/terrain.mjs, rivers.mjs and coast.mjs: reads the final artifacts, rasters them on the 10 m grid and answers "what water is here".
// Nothing in here comes from gen/lib except the reader of the build folder (ctx.mjs).
import { makeCtx } from '../gen/lib/ctx.mjs';
import { HM, WORLD } from '../core/constants.js';
import { HeightField } from '../core/heightfield.js';
import { bbox, inPoly, SpatialGrid } from '../core/geo.js';
export const N = HM.n,
  H = WORLD.half,
  X = (k) => (k % N) * 10 - H,
  Z = (k) => ((k / N) | 0) * 10 - H,
  cell = (x, z) =>
    Math.max(0, Math.min(N - 1, Math.round((z + H) / 10))) * N + Math.max(0, Math.min(N - 1, Math.round((x + H) / 10)));
export const r1 = (v) => Math.round(v * 10) / 10,
  r2 = (v) => Math.round(v * 100) / 100,
  r3 = (v) => Math.round(v * 1000) / 1000,
  at = (x, z) => [Math.round(x), Math.round(z)];
/** Artifacts missing in the build under test are the ones of build/ it was made from (stages before the first one it ran). */
export const open = (build) => makeCtx({ build, base: 'build', data: 'public/data' });
export const quant = (a, q) => {
  if (!a.length) return NaN;
  const s = Float64Array.from(a).sort();
  return s[Math.floor(q * (s.length - 1))];
};
/** Collects failures: worst first, at most `cap` of a kind. */
export class Faults {
  constructor() {
    this.m = new Map();
  }
  add(what, x, z, value, limit, bad = 1) {
    let l = this.m.get(what);
    if (!l) this.m.set(what, (l = []));
    l.push({ what, at: at(x, z), value: typeof value === 'number' ? r2(value) : value, limit, bad });
  }
  count(what) {
    return this.m.get(what)?.length || 0;
  }
  get counts() {
    return Object.fromEntries([...this.m].map(([k, l]) => [k, l.length]));
  }
  list(cap = 200) {
    const L = [...this.m.values()].map((l) => l.sort((a, b) => b.bad - a.bad)),
      out = [];
    for (let i = 0; out.length < cap && L.some((l) => i < l.length); i++)
      for (const l of L)
        if (i < l.length && out.length < cap) {
          const { bad, ...q } = l[i];
          out.push(q);
        }
    return out;
  }
}
/** f(cell) for every grid point inside the rings (even-odd). */
export function fillRings(rings, f) {
  let z0 = Infinity,
    z1 = -Infinity;
  for (const r of rings)
    for (const p of r) {
      if (p[1] < z0) z0 = p[1];
      if (p[1] > z1) z1 = p[1];
    }
  const xs = [];
  for (let j = Math.max(0, Math.ceil((z0 + H) / 10)), J = Math.min(N - 1, Math.floor((z1 + H) / 10)); j <= J; j++) {
    const z = j * 10 - H + 1e-4;
    xs.length = 0;
    for (const r of rings)
      for (let i = 0, k = r.length - 1; i < r.length; k = i++) {
        const a = r[i],
          b = r[k];
        if (a[1] > z !== b[1] > z) xs.push(a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]));
      }
    xs.sort((a, b) => a - b);
    for (let q = 0; q + 1 < xs.length; q += 2)
      for (
        let i = Math.max(0, Math.ceil((xs[q] + H) / 10)), e = Math.min(N - 1, Math.floor((xs[q + 1] + H) / 10));
        i <= e;
        i++
      )
        f(j * N + i);
  }
}
/** f(cell, distance) for every grid point within R of the segment. */
export function stampSeg(ax, az, bx, bz, R, f) {
  const dx = bx - ax,
    dz = bz - az,
    l2 = dx * dx + dz * dz || 1,
    i0 = Math.max(0, Math.ceil((Math.min(ax, bx) - R + H) / 10)),
    i1 = Math.min(N - 1, Math.floor((Math.max(ax, bx) + R + H) / 10)),
    j0 = Math.max(0, Math.ceil((Math.min(az, bz) - R + H) / 10)),
    j1 = Math.min(N - 1, Math.floor((Math.max(az, bz) + R + H) / 10));
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const x = i * 10 - H - ax,
        z = j * 10 - H - az;
      let t = (x * dx + z * dz) / l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(x - dx * t, z - dz * t);
      if (d <= R) f(j * N + i, d, t);
    }
}
export const field = (T) => new HeightField(T, N, 10);
/** Water in plan, exact from rivers.json: at(x, z) -> { kind: 'sea' | 'river' | 'stream' | 'canal' | 'lake', id, level, deep (metres inside the edge) } or null. */
export class Water {
  constructor(R) {
    this.R = R;
    const G = (this.G = new SpatialGrid(100));
    for (const r of R.rivers)
      for (let i = 1; i < r.pts.length; i++) {
        const a = r.pts[i - 1],
          b = r.pts[i],
          m = Math.max(a.w, b.w) / 2;
        G.insert(
          { r, a, b },
          Math.min(a.x, b.x) - m,
          Math.min(a.z, b.z) - m,
          Math.max(a.x, b.x) + m,
          Math.max(a.z, b.z) + m,
        );
      }
    this.shore = new SpatialGrid(200);
    const seg = (p, q, t, isl) =>
      this.shore.insert(
        { p, q, t, isl },
        Math.min(p[0], q[0]) - 200,
        Math.min(p[1], q[1]) - 200,
        Math.max(p[0], q[0]) + 200,
        Math.max(p[1], q[1]) + 200,
      );
    R.coast.forEach((p, i) => {
      if (i) seg(R.coast[i - 1], p, R.coastTypes[i - 1], null);
    });
    for (const s of R.islands) s.poly.forEach((p, i) => seg(p, s.poly[(i + 1) % s.poly.length], null, s));
    const c = R.coast;
    this.main = [...c, [60000, c[c.length - 1][1]], [60000, -60000], [-60000, -60000], [-60000, c[0][1]]];
    this.lakes = R.lakes.map((l) => ({ l, b: bbox(l.poly) }));
    this.isl = R.islands.map((s) => ({ s, b: bbox(s.poly) }));
    this.mask = new Uint8Array(N * N);
    fillRings([this.main], (k) => {
      this.mask[k] = 1;
    });
    for (const s of R.islands)
      fillRings([s.poly], (k) => {
        this.mask[k] = 2;
      }); // 1 mainland, 2 island, 0 sea
  }
  /** Distance to the shore line, at most 200 m. */
  coast(x, z) {
    let d = 200,
      s = null;
    this.shore.query(x, z, x, z, (e) => {
      const q = segDist(e.p, e.q, x, z);
      if (q < d) {
        d = q;
        s = e;
      }
    });
    return { d, s };
  }
  land(x, z) {
    const i = Math.floor((x + H) / 10),
      j = Math.floor((z + H) / 10);
    if (i >= 0 && j >= 0 && i < N - 1 && j < N - 1) {
      const k = j * N + i,
        m = this.mask,
        a = m[k] > 0;
      if (a === m[k + 1] > 0 && a === m[k + N] > 0 && a === m[k + N + 1] > 0 && this.coast(x, z).d > 15) return a;
    }
    return (
      inPoly(this.main, x, z) ||
      this.isl.some(({ s, b }) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && inPoly(s.poly, x, z))
    );
  }
  river(x, z, m = 0) {
    let best = null;
    this.G.query(x - m, z - m, x + m, z + m, ({ r, a, b }) => {
      const dx = b.x - a.x,
        dz = b.z - a.z,
        t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1))),
        d = (a.w + (b.w - a.w) * t) / 2 - Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
      if (d > -m && (!best || d > best.deep))
        best = {
          kind: r.kind,
          id: r.id,
          level: a.level + (b.level - a.level) * t,
          deep: d,
          lake: a.lake && b.lake,
          p: a,
          r,
        };
    });
    return best;
  }
  lake(x, z) {
    for (const { l, b } of this.lakes)
      if (
        x >= b.x0 &&
        x <= b.x1 &&
        z >= b.z0 &&
        z <= b.z1 &&
        inPoly(l.poly, x, z) &&
        !(l.holes || []).some((h) => inPoly(h, x, z)) &&
        !(l.causeways || []).some((c) => {
          const s = Math.sin(c.yaw),
            q = Math.cos(c.yaw),
            dx = x - c.x,
            dz = z - c.z;
          return Math.abs(dx * q - dz * s) < c.w / 2 && Math.abs(dx * s + dz * q) < c.len / 2 + 1;
        })
      ) {
        let d = 1e9;
        for (const g of [l.poly, ...(l.holes || [])])
          for (let i = 0; i < g.length; i++) d = Math.min(d, segDist(g[i], g[(i + 1) % g.length], x, z));
        return { kind: 'lake', id: l.id, level: l.level, deep: d };
      }
    return null;
  }
  at(x, z) {
    const l = this.lake(x, z);
    if (l) return l;
    const r = this.river(x, z);
    if (r && !r.lake) return r;
    if (!this.land(x, z)) return { kind: 'sea', id: 'sea', level: 0, deep: this.coast(x, z).d };
    return null;
  }
  /** Uint8 raster, 1 where a point of the 10 m square around the grid point can be wet: quick no for most places. */
  near() {
    if (this.nr) return this.nr;
    const A = (this.nr = new Uint8Array(N * N));
    for (let k = 0; k < A.length; k++) if (!this.mask[k]) A[k] = 1;
    for (const r of this.R.rivers)
      for (let i = 1; i < r.pts.length; i++) {
        const a = r.pts[i - 1],
          b = r.pts[i];
        stampSeg(a.x, a.z, b.x, b.z, Math.max(a.w, b.w) / 2 + 15, (k) => {
          A[k] = 1;
        });
      }
    for (const l of this.R.lakes) {
      fillRings([l.poly], (k) => {
        A[k] = 1;
      });
      l.poly.forEach((p, i) => {
        const q = l.poly[(i + 1) % l.poly.length];
        stampSeg(p[0], p[1], q[0], q[1], 15, (k) => {
          A[k] = 1;
        });
      });
    }
    const ring = (g) =>
      g.forEach((p, i) => {
        const q = g[(i + 1) % g.length];
        if (i + 1 < g.length || g !== this.R.coast)
          stampSeg(p[0], p[1], q[0], q[1], 15, (k) => {
            A[k] = 1;
          });
      });
    ring(this.R.coast);
    for (const s of this.R.islands) ring(s.poly);
    return A;
  }
}
export const segDist = (p, q, x, z) => {
  const dx = q[0] - p[0],
    dz = q[1] - p[1],
    t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - p[0] - dx * t, z - p[1] - dz * t);
};
/** What hides the ground: 1 = block with its own surface, 2 = road, sidewalk; 3 = open land or farmland of a block; 0 = bare terrain. Also the grid of roads within `reach` metres (1). */
export function cover(ctx, g, reach = 26) {
  const C = new Uint8Array(N * N),
    near = new Uint8Array(N * N);
  if (ctx.has('blocks.skt')) {
    const { arrays: A } = ctx.readPack('blocks.skt'),
      n = A.bi.length / 5;
    for (let b = 0; b < n; b++) {
      const v = A.go[b + 1] > A.go[b] ? 1 : 3,
        R = [];
      for (let r = A.bi[b * 5 + 3]; r < A.bi[b * 5 + 4]; r++) {
        const q = [];
        for (let i = A.ro[r]; i < A.ro[r + 1]; i++) q.push([A.P[i * 3], A.P[i * 3 + 1]]);
        R.push(q);
      }
      fillRings(R, (k) => {
        C[k] = v;
      });
    }
  }
  for (const e of g.edges) {
    if (e.st === 'T' || e.lvl > 0) continue;
    const w = e.w / 2 + Math.max(e.swL, e.swR);
    for (let i = 1; i < e.pts.length; i++) {
      const p = e.pts[i - 1],
        q = e.pts[i];
      stampSeg(p[0], p[2], q[0], q[2], w + reach, (k, d) => {
        near[k] = 1;
        if (d <= w && e.st !== 'B') C[k] = 2;
      });
    }
  }
  return { C, near };
}
export const slopeAt = (T, k) => Math.hypot(T[k + 1] - T[k - 1], T[k + N] - T[k - N]) / 20;
/** Depth of closed hollows (grid points below their own outlet), from a flood that starts at `out` cells and at the border. Buckets of 5 cm. */
export function hollows(T, out) {
  let lo = 1e9,
    hi = -1e9;
  for (let k = 0; k < T.length; k++) {
    if (T[k] < lo) lo = T[k];
    if (T[k] > hi) hi = T[k];
  }
  const Q = 20,
    m = Math.ceil((hi - lo) * Q) + 2,
    head = new Int32Array(m).fill(-1),
    next = new Int32Array(T.length).fill(-2),
    F = new Float32Array(T.length),
    O = [1, -1, N, -N, N + 1, N - 1, 1 - N, -N - 1],
    put = (k, y) => {
      F[k] = y;
      const b = Math.floor((y - lo) * Q);
      next[k] = head[b];
      head[b] = k;
    };
  for (let k = 0; k < T.length; k++) {
    const i = k % N;
    if (out[k] || !i || i === N - 1 || k < N || k >= N * (N - 1)) put(k, T[k]);
  }
  for (let b = 0; b < m; b++)
    while (head[b] >= 0) {
      const k = head[b];
      head[b] = next[k];
      const i = k % N;
      for (const o of O) {
        const q = k + o;
        if (q < 0 || q >= T.length || next[q] !== -2 || Math.abs((q % N) - i) > 1) continue;
        put(q, Math.max(T[q], F[k]));
      }
    } // next === -2: not reached yet
  for (let k = 0; k < F.length; k++) F[k] -= T[k];
  return F;
}
