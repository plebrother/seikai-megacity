// Relief, water and what stands on it, read from the final artifacts for verify/checks/{terrain,rivers,coast}.mjs. Own rules, nothing from the generator.
// A build folder of a trial run holds only what its stages wrote: missing files are taken from `build`, where stages 00 to 25 of the full run lie.
import fs from 'node:fs';
import path from 'node:path';
import { RoadGraph } from '../../core/graph.js';
import { decodePack } from '../../core/pack.js';
import { HM, LU, WORLD } from '../../core/constants.js';
import { triHeight } from '../../core/heightfield.js';
export const n = HM.n,
  RES = HM.res,
  H = WORLD.half,
  X = (k) => (k % n) * RES - H,
  Z = (k) => ((k / n) | 0) * RES - H,
  idx = (x, z) =>
    Math.min(n - 1, Math.max(0, Math.round((z + H) / RES))) * n +
    Math.min(n - 1, Math.max(0, Math.round((x + H) / RES)));
const TA = { f32: Float32Array, u8: Uint8Array };

export function reader(build) {
  const L = [...build.split(','), 'build'],
    file = (f) => {
      const d = L.find((q) => fs.existsSync(path.join(q, f)));
      if (!d) throw new Error('no artifact ' + f + ' in ' + L.join(', '));
      return path.join(d, f);
    };
  return {
    file,
    arr: (f) => {
      const b = fs.readFileSync(file(f)),
        T = TA[f.split('.').pop()];
      return new T(b.buffer, b.byteOffset, b.byteLength / T.BYTES_PER_ELEMENT);
    },
    json: (f) => JSON.parse(fs.readFileSync(file(f), 'utf8')),
    net: (f = 'net.skt') => RoadGraph.decode(fs.readFileSync(file(f))),
    pack: (f) => decodePack(fs.readFileSync(file(f))),
  };
}
/** Height on the drawn triangles. */
export function at(T, x, z) {
  const u = Math.min(n - 1.001, Math.max(0, (x + H) / RES)),
    v = Math.min(n - 1.001, Math.max(0, (z + H) / RES)),
    i = u | 0,
    j = v | 0,
    k = j * n + i;
  return triHeight(T[k], T[k + 1], T[k + n], T[k + n + 1], u - i, v - j);
}
export const zoneAt = (Zn, x, z) =>
  Zn[
    Math.min(LU.n - 1, Math.max(0, Math.floor((z + H) / LU.res))) * LU.n +
      Math.min(LU.n - 1, Math.max(0, Math.floor((x + H) / LU.res)))
  ];

export const quant = (a, q) => {
  if (!a.length) return NaN;
  const s = Float64Array.from(a).sort();
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};
export const r1 = (v) => Math.round(v * 10) / 10,
  r2 = (v) => Math.round(v * 100) / 100,
  r3 = (v) => Math.round(v * 1000) / 1000;
/** Collects failures, worst first (score), at most 200 in the end; `count` keeps the true numbers per kind. */
export class Faults {
  constructor() {
    this.l = [];
    this.count = {};
  }
  add(what, x, z, value, limit, score = 1, extra) {
    this.count[what] = (this.count[what] || 0) + 1;
    this.l.push({ what, at: [Math.round(x), Math.round(z)], value, limit, score, ...extra });
  }
  get n() {
    return this.l.length;
  }
  /** The kinds take turns, so that a common fault does not hide a rare one. */
  list(max = 200) {
    const by = new Map();
    for (const f of this.l) (by.get(f.what) || by.set(f.what, []).get(f.what)).push(f);
    const L = [...by.values()].map((l) => l.sort((a, b) => b.score - a.score)),
      out = [];
    for (let i = 0; out.length < max && L.some((l) => l.length > i); i++)
      for (const l of L) if (l[i] && out.length < max) out.push(l[i]);
    return out.map(({ score, ...f }) => f);
  }
}

/** Fills polygons (rings of [x, z], even-odd) into a grid: put(k) for every node inside. m: nodes per side, res: their distance. */
export function fill(rings, put, m = n, res = RES) {
  let z0 = 1e9,
    z1 = -1e9;
  for (const r of rings)
    for (const p of r) {
      if (p[1] < z0) z0 = p[1];
      if (p[1] > z1) z1 = p[1];
    }
  const xs = [];
  for (let j = Math.max(0, Math.ceil((z0 + H) / res)); j <= Math.min(m - 1, Math.floor((z1 + H) / res)); j++) {
    const z = j * res - H;
    xs.length = 0;
    for (const r of rings)
      for (let i = 0, q = r.length - 1; i < r.length; q = i++) {
        const a = r[q],
          b = r[i];
        if (a[1] <= z !== b[1] <= z) xs.push(a[0] + ((z - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2)
      for (
        let q = Math.max(0, Math.ceil((xs[i] + H) / res));
        q <= Math.min(m - 1, Math.floor((xs[i + 1] + H) / res));
        q++
      )
        put(j * m + q);
  }
}
/** put(k, d) for every grid node within r metres of a polyline of [x, z]. */
export function near(l, r, put) {
  for (let s = 1; s < l.length; s++) {
    const [ax, az] = l[s - 1],
      [bx, bz] = l[s],
      dx = bx - ax,
      dz = bz - az,
      L = dx * dx + dz * dz || 1;
    const j1 = Math.min(n - 1, Math.floor((Math.max(az, bz) + r + H) / RES)),
      i1 = Math.min(n - 1, Math.floor((Math.max(ax, bx) + r + H) / RES));
    for (let j = Math.max(0, Math.ceil((Math.min(az, bz) - r + H) / RES)); j <= j1; j++)
      for (let i = Math.max(0, Math.ceil((Math.min(ax, bx) - r + H) / RES)); i <= i1; i++) {
        const x = i * RES - H - ax,
          z = j * RES - H - az,
          t = Math.max(0, Math.min(1, (x * dx + z * dz) / L)),
          d = Math.hypot(x - dx * t, z - dz * t);
        if (d <= r) put(j * n + i, d);
      }
  }
}
/** Connected patches (8 neighbours) of the marked nodes: [{ k: a node, m: nodes, list }]. mark is a Uint8Array and is cleared. */
export function patches(mark) {
  const out = [],
    Q = [];
  for (let k = 0; k < mark.length; k++) {
    if (!mark[k]) continue;
    mark[k] = 0;
    Q.length = 0;
    Q.push(k);
    for (let h = 0; h < Q.length; h++) {
      const c = Q[h],
        i = c % n;
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const q = c + b * n + a;
          if (i + a < 0 || i + a >= n || q < 0 || q >= mark.length || !mark[q]) continue;
          mark[q] = 0;
          Q.push(q);
        }
    }
    out.push({ k, m: Q.length, list: Q.slice() });
  }
  return out;
}
/** Steepest fall of the two triangles of the quad whose first corner is node k, rise over run. */
export function quadSlope(T, k) {
  const a = T[k],
    b = T[k + 1],
    c = T[k + n],
    d = T[k + n + 1],
    p = Math.hypot(b - a, d - b),
    q = Math.hypot(d - c, c - a);
  return (p > q ? p : q) / RES;
}

/** River points as arrays along the water: s (metres from the source), direction of flow and the vector to the left bank for every point. */
export function course(r) {
  const p = r.pts,
    s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z));
  const dir = p.map((_, i) => {
    const a = p[Math.max(0, i - 1)],
      b = p[Math.min(p.length - 1, i + 1)],
      l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return [(b.x - a.x) / l, (b.z - a.z) / l];
  });
  return { r, p, s, dir, len: s[s.length - 1] };
}
export const inMap = (x, z, m = 0) => Math.abs(x) < H - m && Math.abs(z) < H - m;
/** Closest place on a polyline of points { x, z }: { d, i, t }. */
export function onLine(p, x, z) {
  let b = { d: 1e9, i: 0, t: 0 };
  for (let i = 1; i < p.length; i++) {
    const dx = p[i].x - p[i - 1].x,
      dz = p[i].z - p[i - 1].z,
      t = Math.max(0, Math.min(1, ((x - p[i - 1].x) * dx + (z - p[i - 1].z) * dz) / (dx * dx + dz * dz || 1))),
      d = Math.hypot(x - p[i - 1].x - dx * t, z - p[i - 1].z - dz * t);
    if (d < b.d) b = { d, i: i - 1, t };
  }
  return b;
}
/** Buckets of segments for quick questions: add(i, ax, az, bx, bz), near(x, z) -> indices. */
export class Grid {
  constructor(c = 100) {
    this.c = c;
    this.m = new Map();
  }
  key(a, b) {
    return a * 100003 + b;
  }
  add(v, ax, az, bx, bz, r = 0) {
    const c = this.c;
    for (let i = Math.floor((Math.min(ax, bx) - r) / c); i <= Math.floor((Math.max(ax, bx) + r) / c); i++)
      for (let j = Math.floor((Math.min(az, bz) - r) / c); j <= Math.floor((Math.max(az, bz) + r) / c); j++) {
        const k = this.key(i, j),
          l = this.m.get(k);
        if (l) l.push(v);
        else this.m.set(k, [v]);
      }
  }
  at(x, z) {
    return this.m.get(this.key(Math.floor(x / this.c), Math.floor(z / this.c))) || [];
  }
}
