// Reading and geometry shared by the railway checks (verify/checks/rail.mjs, stations.mjs, timetable.mjs) and their selftest. Works from the finished artifacts only:
// rail.json, net.skt, buildings.skt, rivers.json, terrain. Nothing of the generator is used except the reader ctx.mjs. Where the rails of a line lie is defined by
// src/layers/rail-geom.js (offsets of the tracks from the axis, spread around island platforms): the drawn track follows it, so the checks measure that track, not the axis.
import { makeCtx } from '../gen/lib/ctx.mjs';
import { SpatialGrid } from '../core/geo.js';
import { trackOffsets, stationOffsets, spread, platforms, kindOf } from '../src/layers/rail-geom.js';
export const hyp = Math.hypot,
  clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  r1 = (v) => Math.round(v * 10) / 10,
  r2 = (v) => Math.round(v * 100) / 100,
  r3 = (v) => Math.round(v * 1000) / 1000;
/** Artifacts of a build; what a trial build does not hold (relief, water, zones) comes from build/. */
export const open = (build) => {
  const [b, ...more] = build.split(',');
  return makeCtx({ build: b, base: [...more, 'build'].join(','), data: 'build/.tmp-data' });
}; // 'build/dev/x,build/next': more folders to look in
/** Name of the reference group of a kind of line in docs/reference/rail.json. */
export const GROUP = {
  loop: 'commuter',
  main: 'commuter',
  private: 'private',
  metro: 'metro',
  hsr: 'hsr',
  monorail: 'monorail',
  freight: 'freight',
  mountain: 'mountain',
  tram: 'tram',
  funicular: 'funicular',
};
export const median = (a) => {
  if (!a.length) return NaN;
  const b = a.slice().sort((p, q) => p - q);
  return b[b.length >> 1];
};
/** Collects failures and metrics of one check. limit(...) keeps the worst first. */
export class Report {
  constructor() {
    this.m = {};
    this.f = [];
  }
  fail(what, at, value, limit, sev = 1) {
    this.f.push({
      what,
      at: at && [Math.round(at[0]), Math.round(at[1])],
      value: typeof value === 'number' ? r2(value) : value,
      limit,
      sev,
    });
  }
  /** One number against a range of the reference table (entry { min, max }), with a tolerance for rounding. */
  range(what, at, v, q, tol = 0) {
    const lo = q.min - tol,
      hi = q.max + tol;
    if (v >= lo && v <= hi) return true;
    this.fail(
      what,
      at,
      v,
      `${q.min} .. ${q.max}`,
      v < lo ? (lo - v) / (Math.abs(lo) || 1) + 1 : (v - hi) / (Math.abs(hi) || 1) + 1,
    );
    return false;
  }
  done() {
    const c = {};
    for (const f of this.f) {
      const k = f.what.split(':')[0];
      c[k] = (c[k] || 0) + 1;
    }
    this.f.sort((a, b) => b.sev - a.sev);
    return {
      pass: !this.f.length,
      metrics: { ...this.m, faults: c },
      failures: this.f.slice(0, 200).map(({ sev, ...f }) => f),
    };
  }
}
/** Lines of rail.json with arc lengths and a fast lookup. */
export class Line {
  constructor(l) {
    Object.assign(this, l);
    this.src = l;
    const p = l.pts,
      n = p.length,
      S = (this.S = new Float64Array(n));
    for (let i = 1; i < n; i++) S[i] = S[i - 1] + hyp(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
    this.L = S[n - 1];
    this.n = n;
    this.off = trackOffsets(l.kind, l.tracks);
    this.sta = (l.stations || []).filter((q) => q.name);
    this.so = this.sta.map((q) => stationOffsets(l.kind, l.tracks, q));
  }
  wrap(s) {
    return this.closed ? ((s % this.L) + this.L) % this.L : s;
  }
  span(s) {
    const { S } = this;
    let a = 0,
      b = S.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (S[m] <= s) a = m;
      else b = m;
    }
    return a;
  }
  /** Axis at arc position s: { x, y, z, dx, dz (heading), g (grade), st, i }. Beyond the ends the line goes straight on. */
  at(s) {
    s = this.wrap(s);
    const i = this.span(clamp(s, 0, this.L)),
      a = this.pts[i],
      b = this.pts[i + 1],
      d = this.S[i + 1] - this.S[i] || 1,
      t = (s - this.S[i]) / d,
      k = clamp(t, 0, 1);
    return {
      x: a[0] + (b[0] - a[0]) * t,
      y: a[1] + (b[1] - a[1]) * k,
      z: a[2] + (b[2] - a[2]) * t,
      dx: (b[0] - a[0]) / d,
      dz: (b[2] - a[2]) / d,
      g: (b[1] - a[1]) / d,
      st: this.st[i],
      i,
    };
  }
  near(u) {
    return this.closed ? u - Math.round(u / this.L) * this.L : u;
  }
  /** Lateral place of track i at s (left positive). */
  lat(i, s) {
    let best = 0,
      v = this.off[i];
    this.sta.forEach((q, k) => {
      if (q.platform !== 'island') return;
      const f = spread(q, this.near(s - q.s));
      if (f > best) {
        best = f;
        v = this.off[i] + (this.so[k][i] - this.off[i]) * f;
      }
    });
    return v;
  }
  /** Heading smoothed over the two neighbouring spans, so that points beside the axis do not jump at the vertices. */
  norm(s) {
    const a = this.at(this.closed ? s - 6 : Math.max(0, s - 6)),
      b = this.at(this.closed ? s + 6 : Math.min(this.L, s + 6)),
      x = b.x - a.x,
      z = b.z - a.z,
      m = hyp(x, z) || 1;
    return [z / m, -x / m];
  }
  track(i, s) {
    const p = this.at(s),
      n = this.norm(s),
      o = this.lat(i, s);
    return { x: p.x + n[0] * o, y: p.y, z: p.z + n[1] * o, st: p.st, dx: -n[1], dz: n[0], o };
  }
  /** Outermost rails left and right at s, tracks only. */
  span2(s) {
    let a = 1e9,
      b = -1e9;
    for (let i = 0; i < this.off.length; i++) {
      const o = this.lat(i, s);
      a = Math.min(a, o);
      b = Math.max(b, o);
    }
    return [a, b];
  }
  platforms(k) {
    return platforms(this.kind, this.tracks, this.sta[k]);
  }
}
export const loadLines = (ctx) => ctx.readJSON('rail.json').lines.map((l) => new Line(l));
export { kindOf, SpatialGrid };
/** Radius through three points. */
export function radius(a, b, c) {
  const ab = Math.atan2(b.z - a.z, b.x - a.x),
    bc = Math.atan2(c.z - b.z, c.x - b.x);
  let d = bc - ab;
  d -= Math.round(d / 6.283185307) * 6.283185307;
  const l = (hyp(b.x - a.x, b.z - a.z) + hyp(c.x - b.x, c.z - b.z)) / 2;
  return Math.abs(d) < 1e-5 ? 1e9 : l / 2 / Math.sin(Math.min(Math.PI / 2, Math.abs(d) / 2));
}
/** Height field sampled at a point, sea bottom counts as 0. */
export const groundOf = (H) => (x, z) => Math.max(0, H.at(x, z));
/** Water surface and bed at a point: { level, bed } or null. */
export function waterIndex(ctx, H) {
  const W = ctx.readArr('water_mask.u8'),
    WL = ctx.readArr('water_level.f32'),
    G = new SpatialGrid(200),
    n = 4801;
  for (const r of ctx.readJSON('rivers.json').rivers)
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1],
        b = r.pts[i],
        w = Math.max(a.w, b.w) / 2;
      G.insert(
        { a, b },
        Math.min(a.x, b.x) - w,
        Math.min(a.z, b.z) - w,
        Math.max(a.x, b.x) + w,
        Math.max(a.z, b.z) + w,
      );
    }
  const mask = (x, z) => {
    const i = Math.round((x + 24000) / 10),
      j = Math.round((z + 24000) / 10);
    return i < 0 || j < 0 || i >= n || j >= n ? 0 : W[j * n + i];
  };
  return {
    mask,
    at(x, z) {
      const m = mask(x, z);
      if (!m) return null;
      const k = clamp(Math.round((z + 24000) / 10), 0, n - 1) * n + clamp(Math.round((x + 24000) / 10), 0, n - 1),
        lv = WL[k];
      let bed = Infinity;
      G.query(x, z, x, z, ({ a, b }) => {
        const dx = b.x - a.x,
          dz = b.z - a.z,
          t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        if (hyp(x - a.x - dx * t, z - a.z - dz * t) < Math.max(a.w, b.w) / 2) bed = Math.min(bed, a.bed);
      });
      return { kind: m, level: Number.isFinite(lv) ? lv : 0, bed: Math.min(bed, H.at(x, z)) };
    },
  };
}
/** Buildings of buildings.skt as records with a grid: { x, y, z, yaw, w, d, h, drop, floors, id }. */
export async function buildings(ctx) {
  const { unpackInfo } = await import('../core/constants.js'),
    {
      meta,
      arrays: { b_f32: F, b_u32: U },
    } = ctx.readPack('buildings.skt'),
    n = U.length / 3,
    CELL = 60,
    N = 800,
    M = 44,
    head = new Int32Array(N * N).fill(-1),
    item = [],
    next = [],
    seen = new Uint32Array(n),
    c = (v) => clamp(Math.floor((v + 24000) / CELL), 0, N - 1);
  let stamp = 0;
  const put = (k, i) => {
    item.push(i);
    next.push(head[k]);
    head[k] = item.length - 1;
  }; // small lots in the cell of their centre, lots larger than M metres (half diagonal) in every cell they reach
  for (let i = 0; i < n; i++) {
    const o = i * 9,
      x = F[o],
      z = F[o + 2],
      h = hyp(F[o + 4], F[o + 5]) / 2;
    if (h <= M) {
      put(c(z) * N + c(x), i);
      continue;
    }
    for (let q = c(z - h); q <= c(z + h); q++) for (let p = c(x - h); p <= c(x + h); p++) put(q * N + p, i);
  }
  const get = (i) => {
    const o = i * 9,
      q = unpackInfo(U[i * 3 + 2]);
    return {
      i,
      x: F[o],
      y: F[o + 1],
      z: F[o + 2],
      yaw: F[o + 3],
      w: F[o + 4],
      d: F[o + 5],
      h: F[o + 6],
      drop: F[o + 7],
      floors: q.floors,
      id: meta.archetypes[U[i * 3]],
    };
  };
  /** Calls f(i, distance to the lot rectangle, 0 inside) for every lot within r of a point. */
  const near = (x, z, r, f) => {
    const R = r + M;
    stamp++;
    for (let q = c(z - R); q <= c(z + R); q++)
      for (let p = c(x - R); p <= c(x + R); p++)
        for (let e = head[q * N + p]; e >= 0; e = next[e]) {
          const i = item[e];
          if (seen[i] === stamp) continue;
          seen[i] = stamp;
          const o = i * 9,
            dx = x - F[o],
            dz = z - F[o + 2];
          const s = Math.sin(F[o + 3]),
            k = Math.cos(F[o + 3]),
            u = Math.max(0, Math.abs(dx * k - dz * s) - F[o + 4] / 2),
            v = Math.max(0, Math.abs(dx * s + dz * k) - F[o + 5] / 2),
            d = hyp(u, v);
          if (d <= r) f(i, d);
        }
  };
  return { n, get, near, F, U, meta };
}
/** Segments of the road network that pass the filter, in a grid: { e, a, b, s (arc of a), l }. */
export function roadIndex(g, ok, cell = 80) {
  const G = new SpatialGrid(cell);
  for (const e of g.edges) {
    if (e.dead || !ok(e)) continue;
    let s = 0;
    for (let i = 1; i < e.pts.length; i++) {
      const a = e.pts[i - 1],
        b = e.pts[i],
        l = hyp(b[0] - a[0], b[2] - a[2]);
      G.insert(
        { e, a, b, s, l },
        Math.min(a[0], b[0]),
        Math.min(a[2], b[2]),
        Math.max(a[0], b[0]),
        Math.max(a[2], b[2]),
      );
      s += l;
    }
    e.len = s;
  }
  return G;
}
/** Closest place on a segment: { d, t, y }. */
export function toSeg(x, z, a, b) {
  const dx = b[0] - a[0],
    dz = b[2] - a[2],
    t = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return { d: hyp(x - a[0] - dx * t, z - a[2] - dz * t), t, y: a[1] + (b[1] - a[1]) * t };
}
