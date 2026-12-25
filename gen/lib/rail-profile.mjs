// Longitudinal profile of a railway line: the cheapest chain of long grades that keeps every clearance. Dynamic programming over (place, height, grade).
// Heights are rail tops in metres. All distances along the line refer to the dense centre line of gen/lib/rail-align.mjs.
import { CLEAR, DECK, ROADS as R } from '../../core/constants.js';
import { SpatialGrid, segInt } from '../../core/geo.js';
import { trackOffsets } from '../../src/layers/rail-geom.js';
import { DS, openHalf, staHalf } from './rail-align.mjs';
// ds step, gq grade quantum, gm steepest grade, dg largest change of grade per step (vertical curve radius = ds / dg at least), sm rounding length, cg cost of a change of grade
const K = (ds, gq, gm, dg, sm, cg) => ({ ds, gq, gm, dg, sm, cg });
export const PROFILE = {
  loop: K(50, 0.005, 0.025, 0.015, 100, 0.5),
  main: K(50, 0.005, 0.025, 0.015, 100, 0.5),
  hsr: K(100, 0.0025, 0.015, 0.0075, 200, 0.8),
  private: K(50, 0.005, 0.03, 0.015, 90, 0.45),
  metro: K(50, 0.005, 0.035, 0.015, 90, 0.35),
  monorail: K(50, 0.01, 0.05, 0.03, 60, 0.4),
  freight: K(50, 0.005, 0.015, 0.01, 100, 0.6),
  mountain: K(25, 0.01, 0.07, 0.02, 40, 0.15),
  funicular: K(25, 0.04, 0.56, 0.08, 40, 0.3),
};
export const profileOf = (k) => PROFILE[k] || PROFILE.main;
export const TUBE = { cover: 12, water: 12, cross: 10, near: 13.5 }; // rail below the ground, below a river bed; levels of crossing tubes; plan distance of two tubes in soil
/** Rail over something: free height plus depth of the deck. */
export const over = (kind) => (kind === 'hsr' ? CLEAR.hsr : kind === 'tram' ? CLEAR.tram : CLEAR.rail) + DECK.rail;
export const ROAD_BELOW = CLEAR.road + DECK.rail,
  ROAD_ABOVE = CLEAR.rail + DECK.road;
const hyp = Math.hypot,
  ss = (a, b, v) => {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

/** Rail height that keeps the underside of the bridge 0.7 m above the flood a dike is built for (crown minus 1.2 m of freeboard). */
const floodOf = (q) =>
  q.crestL && (q.cs === 'levee' || q.cs === 'wall' || q.cs === 'mouth')
    ? Math.min(q.crestL, q.crestR) - 1.2 + 0.7 + Math.min(DECK.rail, Math.max(0.5, 0.06 * q.w))
    : -1e9;

/** What the lines have to respect: terrain, water, main roads, landmark pads and the lines that are already fixed. */
export class Scene {
  constructor({ H, W, rivers, graph, pads, zones }) {
    Object.assign(this, { H, W, graph, pads, zones });
    this.rails = new SpatialGrid(100);
    this.roads = new SpatialGrid(100);
    this.riv = new SpatialGrid(200);
    this.solved = new Map();
    for (const e of graph.edges) {
      if (e.dead) continue;
      for (let i = 1; i < e.pts.length; i++) {
        const a = e.pts[i - 1],
          b = e.pts[i];
        this.roads.insert(
          { e, i, a, b },
          Math.min(a[0], b[0]),
          Math.min(a[2], b[2]),
          Math.max(a[0], b[0]),
          Math.max(a[2], b[2]),
        );
      }
    }
    for (const r of rivers.rivers)
      for (let i = 1; i < r.pts.length; i++) {
        const a = r.pts[i - 1],
          b = r.pts[i],
          w = Math.max(a.w, b.w) / 2;
        this.riv.insert(
          { r, a, b, w },
          Math.min(a.x, b.x) - w,
          Math.min(a.z, b.z) - w,
          Math.max(a.x, b.x) + w,
          Math.max(a.z, b.z) + w,
        );
      }
  }
  /** Index of the roads that run below the ground, for the metro: call it once the underpasses are cut. */
  dig() {
    this.dug = new SpatialGrid(100);
    for (const e of this.graph.edges)
      if (!e.dead && (e.st === 'T' || e.st === 'U' || e.lvl < 0))
        for (let i = 1; i < e.pts.length; i++) {
          const a = e.pts[i - 1],
            b = e.pts[i];
          this.dug.insert(
            { e, a, b },
            Math.min(a[0], b[0]) - 20,
            Math.min(a[2], b[2]) - 20,
            Math.max(a[0], b[0]) + 20,
            Math.max(a[2], b[2]) + 20,
          );
        }
  }
  wet(x, z) {
    const n = 4801,
      i = Math.round((x + 24000) / 10),
      j = Math.round((z + 24000) / 10);
    return i < 0 || j < 0 || i >= n || j >= n ? 0 : this.W[j * n + i];
  }
  /** Water at a point: { level, bed } or null. */
  water(x, z) {
    const m = this.wet(x, z);
    if (!m) return null;
    let b = null,
      bd = 1e9;
    this.riv.query(x, z, x, z, (q) => {
      const dx = q.b.x - q.a.x,
        dz = q.b.z - q.a.z,
        t = Math.max(0, Math.min(1, ((x - q.a.x) * dx + (z - q.a.z) * dz) / (dx * dx + dz * dz || 1))),
        d = hyp(x - q.a.x - dx * t, z - q.a.z - dz * t);
      if (d < bd) {
        bd = d;
        b = { level: q.a.level, bed: q.a.bed, flood: floodOf(q.a) };
      }
    });
    return b || { level: m === 1 ? 0 : this.H.at(x, z) + 2, bed: this.H.at(x, z) };
  }
  /** Makes a finished line an obstacle for the next ones. l.y = height per dense point, l.hw = half width per dense point. */
  add(l) {
    this.solved.set(l.id, l);
    for (let i = 1; i < l.P.length; i += 2) {
      const j = Math.min(l.P.length - 1, i + 1),
        a = l.P[i - 1],
        b = l.P[j];
      this.rails.insert(
        { l, a, b, ya: l.y[i - 1], yb: l.y[j], h: Math.max(l.hw[i - 1], l.hw[j]) },
        Math.min(a[0], b[0]) - 20,
        Math.min(a[1], b[1]) - 20,
        Math.max(a[0], b[0]) + 20,
        Math.max(a[1], b[1]) + 20,
      );
    }
  }
}
/** Half width per dense point. */
export function halfWidths(l) {
  const o = openHalf(l.kind, l.tracks),
    h = new Float32Array(l.P.length).fill(o);
  for (const q of l.sta) {
    const w = staHalf(l.kind, l.tracks, q),
      r = q.len / 2 + 14;
    for (let i = 0; i < h.length; i++) {
      let u = l.S[i] - q.s;
      if (l.closed) u -= Math.round(u / l.L) * l.L;
      if (Math.abs(u) < r) h[i] = Math.max(h[i], w);
      else if (q.platform === 'island' && Math.abs(u) < r + 90)
        h[i] = Math.max(h[i], o + (w - o) * (1 - (Math.abs(u) - r) / 90));
    }
  }
  return h;
}

/** Main roads crossed by a line: [{ s, e, y, sin, half, x, z }]. */
export function roadCrossings(l, sc) {
  const o = [];
  for (let i = 1; i < l.P.length; i++) {
    const a = l.P[i - 1],
      b = l.P[i];
    sc.roads.query(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), (q) => {
      const r = segInt(a, b, [q.a[0], q.a[2]], [q.b[0], q.b[2]]);
      if (!r) return;
      const dx = b[0] - a[0],
        dz = b[1] - a[1],
        ex = q.b[0] - q.a[0],
        ez = q.b[2] - q.a[2],
        sin = Math.abs(dx * ez - dz * ex) / ((hyp(dx, dz) || 1) * (hyp(ex, ez) || 1));
      o.push({
        s: l.S[i - 1] + (l.S[i] - l.S[i - 1]) * r.t,
        e: q.e,
        i: q.i,
        u: r.u,
        y: q.a[1] + (q.b[1] - q.a[1]) * r.u,
        sin,
        half: (q.e.w / 2 + Math.max(q.e.swL, q.e.swR) + trackOffsets(l.kind, l.tracks)[0]) / Math.max(0.3, sin),
        x: a[0] + dx * r.t,
        z: a[1] + dz * r.t,
      });
    });
  }
  return o.sort((p, q) => p.s - q.s);
}
/** Is the crossing far enough from both ends of the road for ramps of an underpass (level part, 6 to 8 percent, rounding)? */
export function fitsUnderpass(c, g) {
  const e = c.e;
  if (e.st !== 'G' || e.lvl !== 0) return false;
  let s = 0,
    L = 0;
  for (let i = 1; i < e.pts.length; i++) {
    const l = hyp(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][2] - e.pts[i - 1][2]);
    if (i < c.i) s += l;
    else if (i === c.i) s += l * c.u;
    L += l;
  }
  c.es = s;
  c.eL = L;
  const need = 176 + c.half;
  return s > need && L - s > need && c.sin > 0.62;
}
export const QUIET = new Set([R.AVENUE, R.COLLECTOR, R.INDUSTRIAL, R.MOUNTAIN, R.STREET]);

/** How much a place invites track on the ground: 0 in the dense city, 1 outside. */
export const groundness = (l, x, z) =>
  ['loop', 'hsr', 'monorail', 'metro'].includes(l.kind)
    ? 0
    : l.kind === 'mountain' || l.kind === 'funicular'
      ? 1
      : ss(6900, 8600, hyp(x + 3000, z - 2500));

/** Fills l.y (rail top per dense point). Returns the total cost; entries above 500 mean that a clearance could not be kept. */
export function solveProfile(l, sc) {
  const k = profileOf(l.kind),
    { P, S, L } = l,
    N = P.length,
    n = Math.max(4, Math.round(L / k.ds)),
    ds = L / n,
    dy = k.gq * ds,
    G = Math.round(k.gm / k.gq),
    nG = 2 * G + 1,
    D = Math.max(1, Math.round(k.dg / k.gq)),
    metro = l.kind === 'metro',
    H = sc.H;
  l.hw = halfWidths(l);
  const zt = new Float64Array(N),
    zlo = new Float64Array(N),
    wat = new Array(N).fill(null);
  let lo = 1e9,
    hi = -1e9;
  for (let i = 0; i < N; i++) {
    const a = P[Math.max(0, i - 1)],
      b = P[Math.min(N - 1, i + 1)],
      m = hyp(b[0] - a[0], b[1] - a[1]) || 1,
      nx = (b[1] - a[1]) / m,
      nz = -(b[0] - a[0]) / m,
      w = Math.min(9, l.hw[i]),
      x = P[i][0],
      z = P[i][1],
      h0 = H.at(x, z),
      h1 = H.at(x + nx * w, z + nz * w),
      h2 = H.at(x - nx * w, z - nz * w);
    zt[i] = Math.max(0, (h0 * 2 + h1 + h2) / 4);
    zlo[i] = Math.min(h0, h1, h2);
    if (sc.wet(x, z)) {
      wat[i] = sc.water(x, z);
      zt[i] = Math.max(0, wat[i].level);
      zlo[i] = wat[i].bed;
    }
    lo = Math.min(lo, zt[i]);
    hi = Math.max(hi, zt[i]);
  }
  l.zt = zt;
  l.zlo = zlo;
  l.wat = wat;
  if (metro) {
    lo -= 62;
    hi -= 8;
  } else {
    lo -= l.kind === 'hsr' || l.kind === 'main' ? 26 : 22;
    hi = Math.min(hi + 26, l.kind === 'mountain' || l.kind === 'funicular' ? 1e9 : lo + 400);
  }
  const nY = Math.ceil((hi - lo) / dy) + 1,
    idx = (s) => Math.max(0, Math.min(N - 1, Math.round((s / L) * (N - 1)))),
    mod = (s) => (l.closed ? ((s % L) + L) % L : s),
    step = (s) => Math.min(n - 1, Math.max(0, Math.floor(mod(s) / ds)));
  // rules per step: [arc, function(y) -> cost]
  const rules = Array.from({ length: n }, () => []),
    rule = (s, f) => {
      if (l.closed || (s >= 0 && s <= L)) {
        const q = mod(s),
          i = step(q);
        rules[i].push([q - i * ds, f]);
      }
    };
  const gw = Float32Array.from({ length: n }, (_, i) => {
      const p = P[idx((i + 0.5) * ds)];
      return groundness(l, p[0], p[1]);
    }),
    forced = (s) => (l.under || []).some(([a, b]) => s > a && s < b);
  // ground and structure, per step and height
  const base = new Float32Array(n * nY),
    dep = [0, 14, 21, 29][l.dep || 1];
  for (let i = 0; i < n; i++) {
    const a = idx(i * ds),
      b = idx((i + 1) * ds),
      smp = [];
    for (let q = a; q <= b; q += 2) smp.push(q);
    const f = ds / 50 / smp.length,
      g = gw[i],
      und = forced((i + 0.5) * ds);
    for (let j = 0; j < nY; j++) {
      const y = lo + j * dy;
      let c = 0;
      for (const q of smp) {
        const h = y - zt[q];
        if (metro) {
          const d = -h;
          c +=
            d < TUBE.cover - 0.5 || y > zlo[q] - (wat[q] ? TUBE.water : 9)
              ? 900
              : 0.03 * Math.abs(d - dep) + 0.0006 * Math.max(0, d - 40) ** 2;
          continue;
        }
        if (wat[q]) {
          const m = wat[q];
          c +=
            y >= m.level + CLEAR.river + DECK.rail - 0.3
              ? 0.9 + 0.02 * Math.max(0, h - 8)
              : y <= m.bed - TUBE.water
                ? 1.9
                : 700;
          continue;
        }
        if (und) {
          c += y < zlo[q] - 9.5 ? 0.03 * Math.abs(h + 14) : 40;
          continue;
        }
        c +=
          h >= 6.4
            ? 0.55 +
              0.02 * Math.max(0, h - 9.5) +
              0.0018 * Math.max(0, h - 13) ** 2 +
              (h < 8.2 ? (8.2 - h) * 0.35 : 0) +
              (l.kind === 'hsr' ? 0 : g * (l.kind === 'private' || l.kind === 'freight' ? 1 : 0.6))
            : h > 1.9
              ? 0.75 + 0.2 * (h - 1.9) + (1 - g) * 1.4
              : h >= -0.4
                ? 0.1 + 0.08 * Math.abs(h - 0.9) + (1 - g) * 2.6
                : h > -9
                  ? 0.7 + 0.1 * -h + (1 - g) * 1.1
                  : 1.5 + 0.003 * -h + (y > zlo[q] - 8.6 ? 1 : 0);
      }
      base[i * nY + j] = c * f;
    }
  }
  // main roads
  const cr = metro ? [] : roadCrossings(l, sc);
  l.cr = cr;
  const inSta = (s, m) =>
    l.sta.some((q) => {
      let u = s - q.s;
      if (l.closed) u -= Math.round(u / L) * L;
      return Math.abs(u) < q.len / 2 + m;
    });
  for (const c of cr) {
    const tun = c.e.st === 'T',
      yr = c.y,
      plat = inSta(c.s, 14),
      g = gw[step(c.s)],
      quiet = QUIET.has(c.e.cls) && c.sin > 0.72 && ['private', 'main', 'freight', 'mountain'].includes(l.kind),
      fit = fitsUnderpass(c, sc.graph),
      low =
        c.sin < 0.5 || plat
          ? 45
          : quiet
            ? 1.1 + (l.tracks > 2 ? 2 : 0) + (1 - g) * 6
            : fit && l.kind !== 'monorail'
              ? 5 + (1 - g) * 5
              : 45,
      m = Math.min(12, c.half);
    c.fit = fit;
    c.quiet = quiet;
    for (const d of [-m, 0, m])
      rule(
        c.s + d,
        tun
          ? (y) => (y > yr + 9 || y < yr - 9 ? 0 : 300)
          : (y) => {
              const h = y - yr;
              return h >= ROAD_BELOW + 0.35
                ? 0
                : h <= -ROAD_ABOVE - 0.3
                  ? 0.4
                  : d === 0 && Math.abs(h) < 1.3
                    ? low + Math.abs(h) * 0.5
                    : d !== 0 && Math.abs(h) < 1.8
                      ? 0
                      : 300;
            },
      );
  }
  // roads that run along below the line: only a high deck or a tunnel fits
  if (!metro)
    for (let i = 5; i < N; i += 5) {
      const [x, z] = P[i],
        dx = P[i][0] - P[i - 1][0],
        dz = P[i][1] - P[i - 1][1],
        h = l.hw[i];
      let y = null;
      sc.roads.query(x - h - 15, z - h - 15, x + h + 15, z + h + 15, (q) => {
        if (q.e.st === 'T') return;
        const ex = q.b[0] - q.a[0],
          ez = q.b[2] - q.a[2],
          m2 = ex * ex + ez * ez || 1,
          t = Math.max(0, Math.min(1, ((x - q.a[0]) * ex + (z - q.a[2]) * ez) / m2)),
          d = hyp(x - q.a[0] - ex * t, z - q.a[2] - ez * t);
        if (d > h + q.e.w / 2 + 1 || Math.abs(dx * ez - dz * ex) > 0.42 * hyp(dx, dz) * Math.sqrt(m2)) return;
        y = Math.max(y ?? -1e9, q.a[1] + (q.b[1] - q.a[1]) * t);
      });
      if (y !== null) rule(S[i], (v) => (v > y + ROAD_BELOW ? 0 : v < y - ROAD_ABOVE ? 0 : 12));
    }
  // rivers: the deck stays above the levees on both sides
  if (!metro)
    for (let i = 1; i < N; i++)
      if ((wat[i] && !wat[i - 1]) || (!wat[i] && wat[i - 1])) {
        const q = wat[i] ? -1 : 1;
        let c = 0;
        for (let j = 0; j < 9; j++) {
          const p = Math.max(0, Math.min(N - 1, i + q * j));
          if (!wat[p]) c = Math.max(c, H.at(P[p][0], P[p][1]));
        }
        const w = wat[i] || wat[i - 1],
          need = Math.max(w.level + CLEAR.river, Math.min(c, w.level + 9) + 1.2) + DECK.rail;
        rule(S[i], (y) => (y >= need - 0.2 ? 0 : y < w.bed - TUBE.water ? 0 : (need - y) * 40));
      }
  if (!metro)
    for (let i = 0; i < N; i += 2)
      if (wat[i]?.flood > 0) {
        const w = wat[i];
        rule(S[i], (y) => (y >= w.flood || y < w.bed - TUBE.water ? 0 : (w.flood - y) * 12));
      }
  // landmark pads: only deep below, for the metro below three basement levels
  if (metro && sc.dug)
    for (let i = 0; i < N; i += 2) {
      const [x, z] = P[i];
      let y = null;
      sc.dug.query(x, z, x, z, (q) => {
        const ex = q.b[0] - q.a[0],
          ez = q.b[2] - q.a[2],
          t = Math.max(0, Math.min(1, ((x - q.a[0]) * ex + (z - q.a[2]) * ez) / (ex * ex + ez * ez || 1)));
        if (hyp(x - q.a[0] - ex * t, z - q.a[2] - ez * t) > l.hw[i] + q.e.w / 2 + 1) return;
        const v = q.a[1] + (q.b[1] - q.a[1]) * t;
        if (v > zt[i] - 16) y = Math.min(y ?? 1e9, v);
      });
      if (y !== null) rule(S[i], (v) => (v < y - 7.2 ? 0 : 120));
    }
  if (metro)
    for (let i = 0; i < N; i += 4) {
      const [x, z] = P[i];
      for (const p of sc.pads) {
        if (!(p.h >= 40) || p.id === 'central_station' || hyp(x - p.x, z - p.z) > p.w + p.d) continue;
        const c = Math.cos(p.yaw || 0),
          s = Math.sin(p.yaw || 0),
          dx = x - p.x,
          dz = z - p.z;
        if (Math.abs(dx * c - dz * s) < p.w / 2 + l.hw[i] + 3 && Math.abs(dx * s + dz * c) < p.d / 2 + l.hw[i] + 3) {
          const h = zt[i];
          rule(S[i], (y) => (y < h - 19 ? 0 : 60));
        }
      }
    }
  if (!metro)
    for (let i = 0; i < N; i += 4) {
      const [x, z] = P[i];
      for (const p of sc.pads) {
        if (hyp(x - p.x, z - p.z) > p.w + p.d) continue;
        const c = Math.cos(p.yaw),
          s = Math.sin(p.yaw),
          dx = x - p.x,
          dz = z - p.z;
        if (Math.abs(dx * c - dz * s) < p.w / 2 + l.hw[i] && Math.abs(dx * s + dz * c) < p.d / 2 + l.hw[i]) {
          const h = zt[i];
          rule(S[i], (y) => (y < h - 13 ? 0 : 200));
        }
      }
    }
  // other lines
  const need = over(l.kind);
  for (let i = 0; i < N; i += 2) {
    const [x, z] = P[i],
      seen = new Map();
    sc.rails.query(x - 30, z - 30, x + 30, z + 30, (q) => {
      const ex = q.b[0] - q.a[0],
        ez = q.b[1] - q.a[1],
        t = Math.max(0, Math.min(1, ((x - q.a[0]) * ex + (z - q.a[1]) * ez) / (ex * ex + ez * ez || 1))),
        d = hyp(x - q.a[0] - ex * t, z - q.a[1] - ez * t),
        y = q.ya + (q.yb - q.ya) * t,
        m =
          q.l.kind === 'metro' && metro
            ? Math.max(TUBE.near, q.h + l.hw[i] - (l.hw[i] > 8 && q.h > 8 ? 2 : 0))
            : q.h + l.hw[i] - 0.5;
      if (d < m) {
        const o = seen.get(q.l.id);
        if (!o || d < o.d) seen.set(q.l.id, { d, y, q });
      }
    });
    for (const { y, q } of seen.values()) {
      const m2 = q.l.kind === 'metro',
        a = metro && m2 ? TUBE.cross : metro || m2 ? 11 : over(q.l.kind),
        b = metro && m2 ? TUBE.cross : metro || m2 ? 11 : need;
      const e = metro || m2 ? -0.1 : 0.35;
      /* the rounding of the profile takes a little */ rule(S[i], (v) =>
        v >= y + a + e || v <= y - b - e ? 0 : 150 + 30 * Math.min(v - y + b, y + a - v),
      );
    }
  }
  // a line that runs beside another one keeps its height
  for (const f of l.fol) {
    const o = sc.solved.get(f.p.id);
    if (!o) continue;
    const sa = Math.min(f.a.s, f.b.s),
      sb = Math.max(f.a.s, f.b.s);
    let i0 = 0;
    for (let i = 0; i < N; i += 5) {
      const [x, z] = P[i];
      let b = null,
        bd = 90;
      sc.rails.query(x - 80, z - 80, x + 80, z + 80, (q) => {
        if (q.l !== o) return;
        const d = hyp(x - (q.a[0] + q.b[0]) / 2, z - (q.a[1] + q.b[1]) / 2);
        if (d < bd) {
          bd = d;
          b = (q.ya + q.yb) / 2;
        }
      });
      if (b !== null) {
        rule(S[i], (y) => 0.35 * Math.min(3, Math.abs(y - b)));
        i0++;
      }
    }
    void sa;
    void sb;
    void i0;
  }
  if (l.fixY)
    for (let i = 0; i < N; i += 4)
      if (l.fixY[i] === l.fixY[i]) {
        const f = l.fixY[i];
        rule(S[i], (y) => 30 * Math.abs(y - f));
      }
  const cable = l.kind === 'funicular',
    level = new Uint8Array(n);
  if (cable)
    for (const q of l.sta)
      for (const u of [-12, 0, 12]) {
        const s0 = Math.max(0, Math.min(L, q.s + u));
        rule(s0, (y) => {
          const h2 = y - zt[idx(s0)];
          return 4 * Math.max(0, h2 - 1.4, -0.6 - h2);
        });
      }
  else
    for (const q of l.sta) {
      const h = q.len / 2 + k.sm / 2 + 4;
      for (let i = 0; i < n; i++)
        for (const w of l.closed ? [-L, 0, L] : [0])
          if ((i + 1) * ds + w > q.s - h && i * ds + w < q.s + h) level[i] = 1;
      const pl = q.plan?.y;
      if (pl !== undefined) rule(q.s, (y) => 60 * Math.abs(y - pl));
      else
        rule(q.s, (y) => {
          const h2 = y - zt[idx(q.s)];
          return metro ? 0 : h2 > 2.4 && h2 < 7.6 ? 14 : h2 < -7 && !forced(q.s) ? 45 : 0;
        });
    }
  // forward pass
  const INF = 1e18,
    C = new Float64Array(nY * nG).fill(INF),
    back = new Uint8Array((n + 1) * nY * nG),
    Q = new Float64Array(nY * nG);
  let cur = C,
    nxt = Q;
  let startJ = -1;
  if (l.closed) {
    // a closed line starts at the level height that suits the 400 m around its seam best
    let bc = INF;
    const w = Math.round(200 / ds);
    for (let j = 0; j < nY; j++) {
      const y = lo + j * dy;
      let c = Math.abs(y - zt[0] - (metro ? -dep : 9.2)) * 0.05;
      for (let i = -w; i < w; i++) {
        const k = ((i % n) + n) % n;
        c += base[k * nY + j];
        for (const r of rules[k]) c += r[1](y);
      }
      if (c < bc) {
        bc = c;
        startJ = j;
      }
    }
    cur[startJ * nG + G] = 0;
  } else for (let j = 0; j < nY; j++) for (let g = 0; g < nG; g++) if (g === G || cable) cur[j * nG + g] = 0;
  for (let i = 0; i < n; i++) {
    nxt.fill(INF);
    const rs = rules[i],
      lv = level[i];
    for (let g = 0; g < nG; g++) {
      if (lv && g !== G) continue;
      const gr = (g - G) * k.gq,
        dj = g - G,
        g0 = Math.max(0, g - D),
        g1 = Math.min(nG - 1, g + D);
      for (let j = 0; j < nY; j++) {
        const j2 = j + dj;
        if (j2 < 0 || j2 >= nY) continue;
        let b = INF,
          bg = 0;
        for (let p = g0; p <= g1; p++) {
          const c = cur[j * nG + p] + (p === g ? 0 : k.cg + 0.12 * Math.abs(p - g));
          if (c < b) {
            b = c;
            bg = p;
          }
        }
        if (b >= INF) continue;
        const y = lo + j * dy;
        let c = b + (base[i * nY + j] + base[i * nY + j2]) / 2 + Math.abs(dj) * 0.004;
        for (const r of rs) c += r[1](y + gr * r[0]);
        const q = j2 * nG + g;
        if (c < nxt[q]) {
          nxt[q] = c;
          back[(i + 1) * nY * nG + q] = bg;
        }
      }
    }
    const t = cur;
    cur = nxt;
    nxt = t;
  }
  let best = INF,
    bj = 0,
    bg = G;
  for (let j = 0; j < nY; j++)
    for (let g = 0; g < nG; g++) {
      if (l.closed && j !== startJ) continue;
      const c = cur[j * nG + g] + (l.closed ? Math.abs(g - G) * 2 : 0);
      if (c < best) {
        best = c;
        bj = j;
        bg = g;
      }
    }
  if (best >= INF) throw new Error('no profile for ' + l.id);
  const Yn = new Float64Array(n + 1);
  Yn[n] = lo + bj * dy;
  for (let i = n, j = bj, g = bg; i > 0; i--) {
    const p = back[i * nY * nG + j * nG + g];
    j -= g - G;
    g = p;
    Yn[i - 1] = lo + j * dy;
  }
  const raw = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const q = S[i] / ds,
      a = Math.min(n - 1, Math.floor(q));
    raw[i] = Yn[a] + (Yn[a + 1] - Yn[a]) * (q - a);
  }
  const h = Math.round(k.sm / 2 / DS),
    y = (l.y = new Float64Array(N)),
    at = (i) =>
      l.closed
        ? raw[((i % (N - 1)) + N - 1) % (N - 1)]
        : i < 0
          ? 2 * raw[0] - raw[Math.min(N - 1, -i)]
          : i >= N
            ? 2 * raw[N - 1] - raw[Math.max(0, 2 * (N - 1) - i)]
            : raw[i];
  let s = 0;
  for (let i = -h; i <= h; i++) s += at(i);
  for (let i = 0; i < N; i++) {
    y[i] = s / (2 * h + 1);
    s += at(i + h + 1) - at(i - h);
  }
  l.cost = best;
  l.bad = [];
  const grade = (i) => (Yn[i + 1] - Yn[i]) / ds;
  for (let i = 0; i < n; i++)
    for (const r of rules[i]) {
      const v = r[1](Yn[i] + grade(i) * r[0]);
      if (v > 25) l.bad.push([Math.round(i * ds + r[0]), Math.round(v), +(Yn[i] + grade(i) * r[0]).toFixed(1)]);
    }
  return best;
}
