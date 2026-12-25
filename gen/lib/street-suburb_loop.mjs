// Planned suburbs (patterns suburb_loop and radial_garden): one engine that lays out a neighbourhood of 2 to 130 ha inside its border P.
//   frames   a back lane behind the lots along the main roads, so that few streets meet the main road (only at gates)
//   green    school and park (or a pond garden) in the middle, a tree-lined main street from there to the station or the main road, a green path to the other side
//   rows     evenly spaced house streets through a direction field: straight, arcs around a far centre, ovals around the green, contour lines where the land rolls
//   links    short cross streets, shifted from strip to strip so that nearly all junctions are T junctions
//   loop     ring street with U-shaped side streets, culs-de-sac and footpaths instead of rows
//   culs     dead ends with a turning place in the blocks that are still too deep
import { ROADS as R } from '../../core/constants.js';
import * as K from './street-danchi_estate.mjs';
import { roadHalf } from './street-kit.mjs';
const { PI, clamp, inPoly, area, polyLen, pointAt, resample, closestOnLine, dist2, centroid, offsetLine } = K,
  TAU = 2 * PI;
export { K, roadHalf, PI, TAU, clamp };

// ---------------------------------------------------------------- spatial lists
export class Segs {
  constructor(c = 40) {
    this.c = c;
    this.m = new Map();
  }
  add(pts, o) {
    const { c, m } = this;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1],
        [bx, bz] = pts[i],
        l = Math.hypot(bx - ax, bz - az);
      if (l < 0.01) continue;
      const s = { ax, az, bx, bz, dx: (bx - ax) / l, dz: (bz - az) / l, l, o };
      for (let p = Math.floor(Math.min(ax, bx) / c); p <= Math.floor(Math.max(ax, bx) / c); p++)
        for (let q = Math.floor(Math.min(az, bz) / c); q <= Math.floor(Math.max(az, bz) / c); q++) {
          const k = p * 65536 + q,
            L = m.get(k);
          if (L) L.push(s);
          else m.set(k, [s]);
        }
    }
    return this;
  }
  each(x0, z0, x1, z1, f) {
    const { c, m } = this;
    for (let p = Math.floor(x0 / c); p <= Math.floor(x1 / c); p++)
      for (let q = Math.floor(z0 / c); q <= Math.floor(z1 / c); q++) {
        const L = m.get(p * 65536 + q);
        if (L) for (const s of L) f(s);
      }
  }
  /** First segment that the way from a to b crosses: { t, x, z, s } or null. */
  hit(ax, az, bx, bz, skip = null) {
    let b = null;
    const dx = bx - ax,
      dz = bz - az;
    this.each(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), (s) => {
      if (s.o === skip) return;
      const ex = s.bx - s.ax,
        ez = s.bz - s.az,
        D = dx * ez - dz * ex;
      if (Math.abs(D) < 1e-9) return;
      const t = ((s.ax - ax) * ez - (s.az - az) * ex) / D,
        u = ((s.ax - ax) * dz - (s.az - az) * dx) / D;
      if (t >= 0 && t <= 1 && u >= -0.001 && u <= 1.001 && (!b || t < b.t)) b = { t, s };
    });
    if (b) {
      b.x = ax + dx * b.t;
      b.z = az + dz * b.t;
    }
    return b;
  }
  /** Smallest distance to a segment that passes the filter, less its margin o.m: { d, s, x, z } or null. */
  near(x, z, r, f = null) {
    let b = null,
      m = r;
    this.each(x - r, z - r, x + r, z + r, (s) => {
      if (f && !f(s)) return;
      const t = clamp((x - s.ax) * s.dx + (z - s.az) * s.dz, 0, s.l),
        px = s.ax + s.dx * t,
        pz = s.az + s.dz * t,
        d = Math.hypot(px - x, pz - z) - (s.o.m || 0);
      if (d < m) {
        m = d;
        b = { d, s, x: px, z: pz };
      }
    });
    return b;
  }
}
export class Pts {
  constructor(c = 30) {
    this.c = c;
    this.m = new Map();
  }
  add(x, z, v = 0) {
    const k = Math.floor(x / this.c) * 65536 + Math.floor(z / this.c),
      L = this.m.get(k),
      p = { x, z, v };
    if (L) L.push(p);
    else this.m.set(k, [p]);
  }
  near(x, z, r) {
    let b = null,
      m = r;
    const { c } = this;
    for (let p = Math.floor((x - r) / c); p <= Math.floor((x + r) / c); p++)
      for (let q = Math.floor((z - r) / c); q <= Math.floor((z + r) / c); q++)
        for (const w of this.m.get(p * 65536 + q) || []) {
          const d = Math.hypot(w.x - x, w.z - z);
          if (d < m) {
            m = d;
            b = w;
          }
        }
    return b && { d: m, x: b.x, z: b.z, v: b.v };
  }
}

// ---------------------------------------------------------------- kinds of streets
export const STREET = (o = {}) => ({ cls: R.STREET, w: 6, sw: 2, pr: 24, ...o });
export const LANE = (o = {}) => ({ cls: R.LANE, w: 5, sw: 0, pr: 12, ...o });
export const PATH = (o = {}) => ({
  cls: R.PEDESTRIAN,
  w: 3,
  lf: 0,
  lb: 0,
  sw: 0,
  pr: 8,
  x: { kind: 'greenway' },
  ...o,
});
const MAIN = (s) => s.t === 'road' && s.cls <= R.AVENUE;

/** Lays out the neighbourhood P of superblock sb. o: { plan: 'grid' | 'arc' | 'oval' | 'loop' | 'farm', pitch: distance of the house streets, block: length of the blocks, front: depth of the lots along main roads, land: 0..1.5 how much
 *  the streets follow the contour lines, dead: share of house streets that end before the collector, tree, green: 0..1 size of the green, ang, center: [x, z] centre of the arcs, name: { main, green, ring }, out(x, z): land that is taken,
 *  walls: [{ pts }] streets around it, st: stations near, J: junctions on shared streets }. Returns { lines, areas }. */
export function quarter(sb, P, o) {
  const { rng } = sb,
    q = {
      sb,
      P,
      o,
      rng,
      lines: [],
      areas: [],
      B: new Segs(),
      F: new Segs(),
      J: new Pts(),
      M: new Pts(),
      G: o.J || new Pts(),
      A: area(P),
      res: [],
    };
  const L = K.labels(sb, P);
  q.runs = K.runs(P, L);
  const thick = (2 * q.A) / polyLen([...P, P[0]]);
  q.thick = thick;
  for (const r of q.runs) {
    const s = r.lab.s,
      main = r.lab.k === 'road' && MAIN(s),
      h = s?.t === 'road' ? (s.w || 8) / 2 + (main ? 4 : 2) : 0;
    r.f = r.L < 80 || thick < 92 ? 0 : main && o.front ? h + o.front + 3 : r.lab.k === 'wall' ? h + 20 : 0;
    if (r.f > thick * 0.42) r.f = 0;
    r.o = { k: r.lab.k, m: r.lab.k === 'bar' ? 5 : main ? 6 : 0, f: r.f, r };
    q.B.add(r.pts, r.o);
    if (r.f) q.F.add(resample(r.pts, 24), r.o);
  }
  for (const h of sb.holes) if (inPoly(P, h[0][0], h[0][1])) q.B.add([...h, h[0]], { k: 'bar', m: 5 });
  for (const w of o.walls || []) q.B.add(w.pts, { k: 'frame', m: 0, l: w });
  frames(q);
  if (o.plan === 'loop' && thick > 150 && loop(q)) {
    culs(q);
    return done(q);
  }
  if (thick > 105) greens(q);
  rows(q);
  cross(q);
  entries(q);
  links(q);
  culs(q);
  return done(q);
}
const done = (q) => ({ lines: q.lines, areas: q.areas });
/** metres behind the frames of the main roads (negative: on the lots along the road) */
const deep = (q, x, z) => {
  let m = 99;
  q.F.each(x - 85, z - 85, x + 85, z + 85, (s) => {
    const t = clamp((x - s.ax) * s.dx + (z - s.az) * s.dz, 0, s.l),
      d = Math.hypot(s.ax + s.dx * t - x, s.az + s.dz * t - z) - s.o.f;
    if (d < m) m = d;
  });
  return m;
};
const free = (q, x, z, d = 0) =>
  inPoly(q.P, x, z) &&
  deep(q, x, z) > d &&
  !q.res.some((r) => inPoly(r, x, z)) &&
  !(q.o.out && q.o.out(x, z)) &&
  !q.sb.holes.some((h) => inPoly(h, x, z));
/** Adds a line: k = kind in the list of segments. */
function put(q, pts, spec, k, extra = {}) {
  if (pts.length < 2 || polyLen(pts) < 8) return null;
  const l = { ...spec, pts, k };
  q.lines.push(l);
  l.o = { k, m: 0, l, ...extra };
  q.B.add(pts, l.o);
  return l;
}
const joint = (q, x, z, own) => {
  q.J.add(x, z);
  if (own) q.G.add(x, z);
};
const taken = (q, x, z, r) => {
  const a = q.J.near(x, z, r),
    b = q.G.near(x, z, r);
  return !a ? b : !b ? a : a.d < b.d ? a : b;
};

// ---------------------------------------------------------------- back lanes along the main roads
function frames(q) {
  const N = [];
  for (const r of q.runs) {
    if (!r.f) continue;
    let run = [];
    const end = () => {
      if (polyLen(run) > 45) N.push(run);
      run = [];
    };
    for (const p of offsetLine(resample(r.pts, 9), -r.f))
      if (inPoly(q.P, p[0], p[1]) && deep(q, p[0], p[1]) > -1.3 && !(q.o.out && q.o.out(p[0], p[1]))) run.push(p);
      else end();
    end();
  }
  // pieces that follow each other become one line
  for (let i = 0; i < N.length; i++)
    for (let j = 0; j < N.length; j++) {
      if (i === j || !N[i] || !N[j]) continue;
      const a = N[i],
        b = N[j];
      if (dist2(a[a.length - 1], b[0]) < 7 && dist2(a[0], b[b.length - 1]) > 9) {
        N[i] = [...a, ...b.slice(1)];
        N[j] = null;
        j = -1;
      }
    }
  const L = N.filter(Boolean)
    .map((p) => put(q, p, LANE({ w: q.o.frameW ?? 5.6, pr: 20 }), 'frame'))
    .filter(Boolean);
  for (const l of L)
    for (const e of [0, 1]) {
      const p = l.pts,
        a = e ? p[p.length - 1] : p[0],
        b = e ? p[p.length - 3] || p[0] : p[2] || p[1],
        d = dist2(a, b) || 1,
        ux = (a[0] - b[0]) / d,
        uz = (a[1] - b[1]) / d;
      if (L.some((m) => m !== l && Math.min(dist2(a, m.pts[0]), dist2(a, m.pts[m.pts.length - 1])) < 4)) continue;
      const h = q.B.hit(a[0] + ux * 0.5, a[1] + uz * 0.5, a[0] + ux * 80, a[1] + uz * 80, l.o);
      if (!h) continue;
      if (h.s.o.k === 'road' && MAIN(h.s.o.r.lab.s) && h.t * 80 < 20) continue;
      const x = h.x + ux * 1.4,
        z = h.z + uz * 1.4;
      q.B.add([a, [x, z]], l.o);
      if (e) p.push([x, z]);
      else p.unshift([x, z]);
      joint(q, h.x, h.z, h.s.o.k === 'own');
    }
}

// ---------------------------------------------------------------- direction of the house streets
/** Angle of the house streets at a place: the plan, bent towards the contour line where the land is steeper than about 3 %. */
function field(q) {
  const { sb, o } = q,
    a0 = q.ang,
    c = q.c,
    kind = o.plan,
    land = o.land ?? 1,
    cache = new Map(),
    wob = [q.rng.f(0, TAU), q.rng.f(0, TAU)];
  const base = (x, z) => {
    if (o.fade) {
      const t = o.fade(x, z);
      if (t) return t;
    }
    if (kind === 'oval') {
      const ca = Math.cos(a0),
        sa = Math.sin(a0),
        u = (x - c[0]) * ca + (z - c[1]) * sa,
        v = -(x - c[0]) * sa + (z - c[1]) * ca,
        gu = u / (q.ax * q.ax),
        gv = v / (q.az * q.az);
      return [Math.atan2(gu, -gv) + a0, 1];
    }
    if (kind === 'arc') return [Math.atan2(z - q.far[1], x - q.far[0]) + PI / 2, 1];
    if (kind === 'farm')
      return [
        a0 + 0.42 * Math.sin((x * 0.8 + z * 0.6) / 95 + wob[0]) + 0.3 * Math.sin((z * 0.8 - x * 0.5) / 60 + wob[1]),
        1,
      ];
    return [a0, 1];
  };
  const at = (i, j) => {
    const k = i * 65536 + j;
    let v = cache.get(k);
    if (!v) {
      const x = i * 28,
        z = j * 28,
        [a, w] = base(x, z);
      let X = Math.cos(2 * a) * w,
        Z = Math.sin(2 * a) * w;
      const [gx, gz] = sb.grad(x, z, 42),
        s = Math.hypot(gx, gz),
        t = land * clamp((s - 0.028) / 0.04, 0, 1.6) * 1.2;
      if (t > 0) {
        const b = 2 * (Math.atan2(gz, gx) + PI / 2);
        X += Math.cos(b) * t;
        Z += Math.sin(b) * t;
      }
      const l = Math.hypot(X, Z) || 1;
      cache.set(k, (v = [X / l, Z / l]));
    }
    return v;
  };
  return (x, z) => {
    if (kind === 'oval' && Math.hypot(x - c[0], z - c[1]) < 90) {
      const [a] = base(x, z);
      return [Math.cos(a), Math.sin(a)];
    }
    const u = x / 28,
      v = z / 28,
      i = Math.floor(u),
      j = Math.floor(v),
      f = u - i,
      g = v - j,
      A = at(i, j),
      B = at(i + 1, j),
      C = at(i, j + 1),
      D = at(i + 1, j + 1),
      X = (A[0] * (1 - f) + B[0] * f) * (1 - g) + (C[0] * (1 - f) + D[0] * f) * g,
      Z = (A[1] * (1 - f) + B[1] * f) * (1 - g) + (C[1] * (1 - f) + D[1] * f) * g,
      a = Math.atan2(Z, X) / 2;
    return [Math.cos(a), Math.sin(a)];
  };
}
/** Main direction: along the main road or the long side; of the two directions of a grid the one that climbs less and looks more south. */
function axis(q) {
  const { sb, P, o } = q;
  let a = o.ang ?? null;
  if (a === null) {
    let b = null;
    for (const r of q.runs) {
      const n = r.pts.length,
        p = r.pts[0],
        e = r.pts[n - 1],
        d = dist2(p, e);
      if (d > r.L * 0.93 && d > 90 && (!b || d * (r.f ? 1.3 : 1) > b.d))
        b = { d: d * (r.f ? 1.3 : 1), a: Math.atan2(e[1] - p[1], e[0] - p[0]) };
    }
    a = b ? b.a : K.longAxis(P);
  }
  let s = [0, 0],
    n = 0;
  const box = K.bbox(P);
  for (let i = 0; i < 60; i++) {
    const x = box.x0 + (box.x1 - box.x0) * ((i * 0.61803) % 1),
      z = box.z0 + (box.z1 - box.z0) * ((i * 0.75488) % 1);
    if (!inPoly(P, x, z)) continue;
    const g = sb.grad(x, z, 40);
    s[0] += g[0];
    s[1] += g[1];
    n++;
  }
  s = [s[0] / (n || 1), s[1] / (n || 1)];
  const v = (t) => Math.abs(Math.cos(t) * s[0] + Math.sin(t) * s[1]) * 22 + Math.abs(Math.sin(t)) * 0.35,
    L = K.longAxis(P),
    w = (t) => v(t) + Math.abs(Math.sin(t - L)) * 0.3;
  q.tilt = Math.hypot(s[0], s[1]);
  return w(a) <= w(a + PI / 2) ? a : a + PI / 2;
}

// ---------------------------------------------------------------- the green in the middle
/** Best place for a figure of radius r: as far from the borders as wished, near the middle. */
function site(q, r) {
  const b = K.bbox(q.P),
    c = centroid(q.P),
    st = clamp(Math.sqrt(q.A) / 14, 16, 60);
  let m = null;
  for (let z = b.z0 + st / 2; z < b.z1; z += st)
    for (let x = b.x0 + st / 2; x < b.x1; x += st) {
      if (!free(q, x, z, r) || !q.sb.ok(x, z)) continue;
      const n = q.B.near(x, z, r + 60),
        d = n ? n.d : r + 60;
      if (d < r + 6) continue;
      const v =
        Math.hypot(x - c[0], z - c[1]) -
        d * 1.2 +
        q.sb.slope(x, z, 45) * 1800 +
        (q.res.length ? Math.max(0, 420 - Math.hypot(x - q.res[0][0][0], z - q.res[0][0][1])) * 2 : 0);
      if (!m || v < m.v) m = { v, x, z, d };
    }
  return m;
}
function greens(q) {
  const { o, rng } = q;
  q.ang = axis(q);
  if (o.plan === 'arc') {
    const s = Math.sqrt(q.A),
      a = q.ang + PI / 2 + rng.f(-0.25, 0.25) + (rng.chance(0.5) ? PI : 0),
      c = centroid(q.P),
      d = s * rng.f(0.62, 1);
    q.far = o.center || [c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d];
  }
  if (o.plan === 'farm' || q.A < 5 * K.HA) {
    q.c = centroid(q.P);
    if (o.plan === 'oval') {
      q.ax = 1.3;
      q.az = 1;
    }
    return;
  }
  const n = o.fade || q.A > 60 * K.HA ? Math.max(1, Math.round(q.A / (30 * K.HA))) : 1;
  for (let i = 0; i < n; i++) {
    const big = q.A > 13 * K.HA && i % 2 === 0,
      k = (o.green ?? 1) * rng.f(0.92, 1.08);
    let W = big ? 172 * k : 84 * k,
      D = big ? 104 * k : 58 * k;
    let s = site(q, Math.max(W, D) * 0.5);
    if (!s) {
      W *= 0.72;
      D *= 0.8;
      s = site(q, W * 0.5);
    }
    if (!s) continue;
    const c = [s.x, s.z],
      round = o.plan === 'oval';
    let a = q.ang;
    if (!i) {
      q.c = c;
      q.ax = W / 2;
      q.az = D / 2;
    }
    if (!round || i) {
      const F = field({ ...q, c, ax: 1.4, az: 1 }),
        d = F(c[0], c[1]);
      a = Math.atan2(d[1], d[0]);
    }
    const ca = Math.cos(a),
      sa = Math.sin(a),
      at = (u, v) => [c[0] + u * ca - v * sa, c[1] + u * sa + v * ca],
      R0 = [];
    if (round)
      for (let t = 0; t < 32; t++) R0.push(at((W / 2) * Math.cos((t * TAU) / 32), (D / 2) * Math.sin((t * TAU) / 32)));
    else {
      const e = 9;
      for (const [u, v] of [
        [-W / 2 + e, -D / 2],
        [W / 2 - e, -D / 2],
        [W / 2, -D / 2 + e],
        [W / 2, D / 2 - e],
        [W / 2 - e, D / 2],
        [-W / 2 + e, D / 2],
        [-W / 2, D / 2 - e],
        [-W / 2, -D / 2 + e],
      ])
        R0.push(at(u, v));
    }
    q.res.push(R0);
    q.site = q.site || { c, a, W, D, at };
    put(q, [...R0, R0[0]], STREET({ w: 5.5, sw: 1.5, pr: 22, x: o.tree ? { tree: o.tree } : undefined }), 'green', {
      res: 1,
    });
    if (big) {
      const t = rng.chance(0.5) ? 1 : -1,
        u = W * 0.13 * t;
      q.lines.push({ ...PATH({ w: 4, pr: 16 }), pts: [at(u, -D / 2 - 1), at(u, D / 2 + 1)], k: 'path' });
      const S = at(-t * W * 0.2, 0),
        G = at(t * W * 0.33, 0);
      q.areas.push({ use: 'school', x: r1(S[0]), z: r1(S[1]) }, { role: 'park', x: r1(G[0]), z: r1(G[1]) });
      for (const v of [-D / 2, D / 2]) joint(q, ...at(u, v));
    } else q.areas.push({ role: 'park', x: r1(c[0]), z: r1(c[1]) });
  }
  if (!q.c) {
    q.c = centroid(q.P);
    q.ax = 1.3;
    q.az = 1;
  }
}
export const r1 = (v) => Math.round(v * 10) / 10;

// ---------------------------------------------------------------- house streets
function trace(q, F, x, z, sign, { pitch, max = 1600, quer = 0, through = 0, self = null } = {}) {
  const o = [],
    st = 7;
  const D = (x, z) => {
    const d = F(x, z);
    return quer ? [-d[1], d[0]] : d;
  };
  let [dx, dz] = D(x, z);
  dx *= sign;
  dz *= sign;
  const x0 = x,
    z0 = z;
  let stop = null;
  for (let s = 0; s < max; s += st) {
    let e = D(x + dx * 3.5, z + dz * 3.5);
    if (e[0] * dx + e[1] * dz < 0) e = [-e[0], -e[1]];
    const nx = x + e[0] * st,
      nz = z + e[1] * st;
    const h = q.B.hit(x + (s ? 0 : e[0] * 1.2), z + (s ? 0 : e[1] * 1.2), nx, nz, self);
    if (h && !(through && ['row', 'frame', 'link', 'green'].includes(h.s.o.k))) {
      o.push([h.x, h.z]);
      stop = { h, dx: e[0], dz: e[1] };
      break;
    }
    if (h && through) q.J.add(h.x, h.z);
    dx = e[0];
    dz = e[1];
    x = nx;
    z = nz;
    if (!quer) {
      const n = q.B.near(x, z, pitch * 0.6, (t) => Math.abs(t.dx * dx + t.dz * dz) > 0.8);
      if (n) {
        stop = { n, dx, dz };
        break;
      }
      if (s > 90 && Math.hypot(x - x0, z - z0) < st) {
        stop = { round: 1 };
        break;
      }
    }
    o.push([x, z]);
  }
  return { pts: o, stop };
}
function rows(q) {
  const { o, rng, P } = q,
    pitch = o.pitch;
  q.ang ??= axis(q);
  q.c ??= centroid(P);
  q.ax ??= 1.3;
  q.az ??= 1;
  if (o.plan === 'arc' && !q.far) {
    const s = Math.sqrt(q.A);
    q.far = [q.c[0] - Math.sin(q.ang) * s, q.c[1] + Math.cos(q.ang) * s];
  }
  const F = (q.field = field(q)),
    Q = [];
  let n = 0;
  const par = (x, z, r, d) => q.B.near(x, z, r, (t) => Math.abs(t.dx * d[0] + t.dz * d[1]) > 0.72);
  const offer = (pts, step = 21) => {
    for (const p of resample(pts, step)) {
      const d = F(p[0], p[1]);
      for (const k of [1, -1]) Q.push([p[0] - d[1] * pitch * k, p[1] + d[0] * pitch * k]);
    }
  };
  // first beside the green and the frames, then beside every new street, at last wherever a gap is left
  for (const l of q.lines) if (l.k === 'green') offer(l.pts);
  for (const l of q.lines) if (l.k === 'frame') offer(l.pts);
  for (const w of o.walls || []) offer(w.pts);
  for (const r of q.runs)
    if (!r.f && ['own', 'bar', 'land'].includes(r.lab.k)) {
      const s = Q.length;
      offer(r.pts, 30);
      for (let i = s; i < Q.length; i++) void 0;
    }
  const b = K.bbox(P),
    g = pitch * 0.8;
  for (let z = b.z0 + g / 2; z < b.z1; z += g) for (let x = b.x0 + g / 2; x < b.x1; x += g) Q.push([x, z, 1]);
  const seed = (x, z, m) => {
    const d = F(x, z),
      c = par(x, z, pitch * m, d);
    if (c || !free(q, x, z, 12)) return null;
    const A = trace(q, F, x, z, 1, { pitch }),
      B = A.stop?.round ? { pts: [], stop: null } : trace(q, F, x, z, -1, { pitch }),
      pts = [...B.pts.reverse(), [x, z], ...A.pts];
    if (A.stop?.round) pts.push(pts[0]);
    const L = polyLen(pts);
    if (L < (o.minRow ?? 62)) return null;
    return { pts, ends: A.stop?.round ? [null, null] : [B.stop, A.stop], L, round: !!A.stop?.round };
  };
  let head = 0;
  const late = [];
  while (head < Q.length && n < 900) {
    const [x, z, l] = Q[head++];
    if (l) {
      late.push([x, z]);
      continue;
    }
    const r = seed(x, z, 0.94);
    if (r) {
      row(q, r, n++);
      offer(r.pts);
    }
  }
  for (const [x, z] of late) {
    const r = seed(x, z, 0.8);
    if (r) {
      row(q, r, n++);
      const s = Q.length;
      offer(r.pts);
      while (Q.length > s) {
        const [u, v] = Q.pop(),
          t = seed(u, v, 0.94);
        if (t) row(q, t, n++);
      }
    }
  }
}
function row(q, r, n) {
  const { o, rng } = q;
  let pts = r.pts,
    dead = 0;
  for (const e of [0, 1]) {
    const s = r.ends[e];
    if (!s || s.round) continue;
    const P = e ? pts : pts.slice().reverse(),
      last = P[P.length - 1];
    if (s.n) {
      if (rng.chance(0.55) && s.n.s.o.k !== 'bar') {
        P.push([s.n.x + (s.n.x - last[0]) * 0.03, s.n.z + (s.n.z - last[1]) * 0.03]);
        joint(q, s.n.x, s.n.z, s.n.s.o.k === 'own');
      }
      pts = e ? P : P.reverse();
      continue;
    }
    const h = s.h,
      k = h.s.o.k,
      near = taken(q, h.x, h.z, 24),
      L = polyLen(P),
      blind =
        k === 'wall' ||
        (k === 'road' && MAIN(h.s.o.r.lab.s) && q.G.near(h.x, h.z, 58)) ||
        (near && near.d > 8 && near.d < 20 && k !== 'green'),
      dot = Math.abs(h.s.dx * s.dx + h.s.dz * s.dz);
    if (
      L > 95 &&
      !dead &&
      (blind || dot > 0.8 || (['own', 'frame', 'land'].includes(k) && rng.chance(o.dead ?? 0.2)))
    ) {
      const m = L - rng.f(23, 29),
        c = [];
      let a = 0;
      for (let i = 0; i < P.length; i++) {
        if (i) a += dist2(P[i - 1], P[i]);
        if (a > m) break;
        c.push(P[i]);
      }
      if (c.length > 2) {
        const w = c[c.length - 1];
        if (!blind && rng.chance(0.45) && ['own', 'frame'].includes(k)) {
          put(q, [w, [h.x + s.dx * 1.2, h.z + s.dz * 1.2]], PATH({ w: rng.f(2.2, 3), x: undefined }), 'path');
          joint(q, h.x, h.z, k === 'own');
        }
        dead = 1;
        pts = e ? c : c.reverse();
        continue;
      }
    }
    if (near && near.d < 9 && near.d > 0.5) {
      P[P.length - 1] = [near.x + s.dx * 1.2, near.z + s.dz * 1.2];
    } else {
      P.push([h.x + s.dx * 1.4, h.z + s.dz * 1.4]);
      joint(q, h.x, h.z, k === 'own' || k === 'road');
    }
    pts = e ? P : P.reverse();
  }
  const one = r.L > 150 && rng.chance(o.one ?? 0.3),
    spec =
      o.plan === 'farm'
        ? LANE({ w: rng.f(3.6, 4.6) })
        : one
          ? LANE({ w: rng.f(4, 4.4), lf: 1, lb: 0 })
          : LANE({ w: rng.f(4.4, 5.6) });
  q.one = (q.one || 0) + (one ? 1 : 0);
  return put(q, one && q.one % 2 ? pts.slice().reverse() : pts, spec, 'row');
}

/** The main street of the neighbourhood and the green path: square to the house streets, from the green outwards. */
function cross(q) {
  const { o, rng } = q,
    s = q.site;
  if (q.thick < 105 || o.plan === 'farm') return;
  const c = s ? s.c : q.c,
    d0 = q.field(c[0], c[1]),
    D = [];
  for (const k of [1, -1]) {
    let p = c;
    if (s) {
      const h = q.B.hit(c[0], c[1], c[0] - d0[1] * k * 160, c[1] + d0[0] * k * 160);
      if (!h || h.s.o.k !== 'green') continue;
      p = [h.x, h.z];
    } else if (!free(q, c[0], c[1], 8)) return;
    const save = q.J;
    q.J = new Pts();
    const t = trace(q, q.field, p[0], p[1], k, { quer: 1, through: 1, pitch: o.pitch, max: 900 }),
      J = q.J;
    q.J = save;
    if (!t.stop?.h) continue;
    const pts = [p, ...t.pts],
      L = polyLen(pts);
    if (L < 45) continue;
    D.push({
      pts,
      J,
      h: t.stop.h,
      L,
      dx: t.stop.dx,
      dz: t.stop.dz,
      k,
      st: (o.st || []).reduce((m, w) => Math.min(m, Math.hypot(w.x - t.stop.h.x, w.z - t.stop.h.z)), 1e4),
    });
  }
  if (o.plan === 'grid' && q.A > 17 * K.HA) {
    const dir = q.field(c[0], c[1]),
      w = Math.sqrt(q.A);
    for (const u of [w * 0.4, -w * 0.4, w * 0.82, -w * 0.82]) {
      const x = c[0] + dir[0] * u,
        z = c[1] + dir[1] * u;
      if (!free(q, x, z, 20) || q.M.near(x, z, 190)) continue;
      const save = q.J;
      q.J = new Pts();
      const A = trace(q, q.field, x, z, 1, { quer: 1, through: 1, max: 700 }),
        B = trace(q, q.field, x, z, -1, { quer: 1, through: 1, max: 700 }),
        J = q.J;
      q.J = save;
      const ends = [B, A].map((t) =>
        t.stop?.h &&
        !['bar', 'wall'].includes(t.stop.h.s.o.k) &&
        !(t.stop.h.s.o.k === 'road' && q.G.near(t.stop.h.x, t.stop.h.z, 60))
          ? t.stop
          : null,
      );
      let pts = [...B.pts.slice(0, -1).reverse(), [x, z], ...A.pts.slice(0, -1)];
      if (pts.length < 6) continue;
      for (const p of resample(pts, 18)) q.M.add(p[0], p[1]);
      for (const L of J.m.values()) for (const p of L) q.J.add(p.x, p.z);
      if (ends[0]) {
        pts.unshift([ends[0].h.x + ends[0].dx * 1.4, ends[0].h.z + ends[0].dz * 1.4]);
        joint(q, ends[0].h.x, ends[0].h.z, 1);
      }
      if (ends[1]) {
        pts.push([ends[1].h.x + ends[1].dx * 1.4, ends[1].h.z + ends[1].dz * 1.4]);
        joint(q, ends[1].h.x, ends[1].h.z, 1);
      }
      put(q, pts, STREET({ w: 6, sw: 1.5, pr: 21 }), 'main');
    }
  }
  const w = (e) => (e.h.s.o.k === 'road' ? 0 : e.h.s.o.k === 'own' ? 260 : 3000) + Math.min(e.st, 1500) + e.L * 0.3;
  D.sort((a, b) => w(a) - w(b));
  D.forEach((e, i) => {
    const { h } = e,
      k = h.s.o.k;
    let pts = [...e.pts.slice(0, -1), [h.x + e.dx * 1.4, h.z + e.dz * 1.4]];
    const near = taken(q, h.x, h.z, 26);
    if (near && near.d < 26) {
      while (pts.length > 2 && dist2(pts[pts.length - 2], [near.x, near.z]) < near.d + 14) pts.splice(-2, 1);
      pts[pts.length - 1] = [near.x, near.z];
    }
    const main = i === 0 && k !== 'bar' && k !== 'wall';
    if (k === 'wall') return;
    q.o.many = 1;
    const l = put(
      q,
      pts,
      main
        ? STREET({ w: 6.5, sw: 2.5, pr: 30, x: o.tree ? { tree: o.tree } : undefined, name: o.name?.main })
        : PATH({
            w: rng.f(3, 4.2),
            pr: 14,
            x: { kind: 'greenway', ...(o.tree ? { tree: o.tree } : {}) },
            name: o.name?.green,
          }),
      main ? 'main' : 'path',
    );
    if (!l) return;
    for (const L of e.J.m.values()) for (const p of L) q.J.add(p.x, p.z);
    joint(q, h.x, h.z, k === 'own' || k === 'road');
    joint(q, e.pts[0][0], e.pts[0][1]);
    for (const p of resample(pts, 16)) q.M.add(p[0], p[1]);
    if (main) q.mainEnd = [h.x, h.z];
    if (main && k === 'road') {
      const m = pointAt(pts, Math.max(0, polyLen(pts) - 60));
      q.areas.push({ role: 'centre', x: r1(m.x), z: r1(m.z) });
    }
  });
}

/** Short streets from the gates of the main roads to the back lanes. */
function entries(q) {
  const { sb, o } = q,
    gap = o.gate ?? 100;
  for (const r of q.runs) {
    if (!r.f || r.lab.k !== 'road') continue;
    const S = [];
    for (const g of sb.gates) {
      const c = closestOnLine(r.pts, g.x, g.z);
      if (c.d < 1.5) S.push({ ...g, s: c.s });
    }
    S.sort((a, b) => a.s - b.s);
    if (!S.length && r.L > 120) {
      const p = pointAt(r.pts, r.L / 2),
        a = pointAt(r.pts, r.L / 2 + 3),
        l = Math.hypot(a.x - p.x, a.z - p.z) || 1;
      S.push({ x: p.x, z: p.z, dx: -(a.z - p.z) / l, dz: (a.x - p.x) / l, s: r.L / 2 });
    }
    let last = -1e9;
    for (const g of S) {
      if (g.s - last < gap || q.G.near(g.x, g.z, Math.min(gap, 70))) continue;
      const h = q.B.hit(g.x + g.dx * 3, g.z + g.dz * 3, g.x + g.dx * r.f * 1.7, g.z + g.dz * r.f * 1.7);
      if (!h || !['frame', 'row', 'main', 'green'].includes(h.s.o.k) || Math.abs(h.s.dx * g.dx + h.s.dz * g.dz) > 0.6)
        continue;
      const n = q.J.near(h.x, h.z, 23);
      let e = [h.x + g.dx, h.z + g.dz];
      if (n) {
        if (Math.abs((n.x - g.x) * g.dz - (n.z - g.z) * g.dx) > r.f * 0.45) continue;
        e = [n.x, n.z];
      }
      put(
        q,
        [[g.x - g.dx, g.z - g.dz], e],
        q.rng.chance(0.4) ? STREET({ sw: 1.5, pr: 18 }) : LANE({ w: 5.5, pr: 18 }),
        'entry',
      );
      joint(q, e[0], e[1]);
      q.G.add(g.x, g.z);
      q.M.add((g.x + e[0]) / 2, (g.z + e[1]) / 2);
      last = g.s;
    }
  }
}

/** Cross streets between neighbouring house streets, shifted against those of the next strip. */
function links(q) {
  const { o, rng } = q,
    S = q.lines
      .filter((l) => ['row', 'frame', 'green'].includes(l.k))
      .concat((o.walls || []).map((w) => ({ ...w, k: 'frame' }))),
    reach = o.pitch * 2.2;
  let no = 0;
  for (const l of S) {
    const L = polyLen(l.pts);
    if (l.k === 'row' && L < 30) continue;
    for (const side of [1, -1]) {
      let s = o.block * rng.f(0.25, 0.95);
      if (L < o.block * 1.1) s = L * rng.f(0.35, 0.65);
      for (; s < L - 14; s += o.block * rng.f(0.8, 1.2)) {
        let ok = null;
        for (const t of [0, 13, -13, 26, -26]) {
          const w = s + t;
          if (w < 16 || w > L - 14) continue;
          const p = pointAt(l.pts, w),
            a = pointAt(l.pts, Math.max(0, w - 4)),
            b = pointAt(l.pts, Math.min(L, w + 4)),
            d = Math.hypot(b.x - a.x, b.z - a.z) || 1,
            nx = (-(b.z - a.z) / d) * side,
            nz = ((b.x - a.x) / d) * side;
          let x = p.x,
            z = p.z;
          if (
            q.res.some((r) => inPoly(r, x + nx * 5, z + nz * 5)) ||
            (o.out && o.out(x + nx * 5, z + nz * 5)) ||
            deep(q, x + nx * 5, z + nz * 5) < 0
          )
            break;
          const j = q.J.near(x, z, 23);
          if (j) {
            if (j.d < 9 && rng.chance(o.cross ?? 0.15)) {
              x = j.x;
              z = j.z;
            } else continue;
          }
          const h = q.B.hit(x + nx * 2, z + nz * 2, x + nx * reach, z + nz * reach);
          if (!h) continue;
          const k = h.s.o.k;
          if (['wall', 'link', 'entry', 'path', 'main', 'cul'].includes(k)) continue;
          if (k === 'road' && (MAIN(h.s.o.r.lab.s) ? q.G.near(h.x, h.z, 60) : q.G.near(h.x, h.z, 30))) continue;
          if (Math.abs(h.s.dx * nx + h.s.dz * nz) > 0.5) continue;
          const n = taken(q, h.x, h.z, 23);
          if (n && n.d > 5) continue;
          const len = Math.hypot(h.x - x, h.z - z);
          if (len < 20) continue;
          if (q.M.near((x + h.x) / 2, (z + h.z) / 2, o.block * 0.6)) continue;
          if (Math.abs(q.sb.hs(x, z) - q.sb.hs(h.x, h.z)) / len > 0.34) continue;
          ok = { x, z, h, nx, nz, k };
          break;
        }
        if (!ok) continue;
        const { x, z, h, nx, nz, k } = ok;
        const u = rng.next(),
          foot = u < (o.foot ?? 0.12);
        put(
          q,
          [
            [x - nx * 0.8, z - nz * 0.8],
            [h.x + nx * (k === 'bar' || k === 'land' ? 2 : 1), h.z + nz * (k === 'bar' || k === 'land' ? 2 : 1)],
          ],
          foot
            ? PATH({ w: rng.f(2.4, 3.2), x: undefined })
            : u < 0.55
              ? LANE({ w: rng.f(4, 4.4), pr: 10 })
              : LANE({ w: rng.f(4.5, 5.4), pr: 10 }),
          'link',
        );
        joint(q, x, z);
        joint(q, h.x, h.z, k === 'own' || k === 'road');
        q.M.add((x + h.x) / 2, (z + h.z) / 2);
        no++;
      }
    }
  }
}

// ---------------------------------------------------------------- dead ends in deep blocks
function culs(q) {
  const { o, rng } = q,
    F = K.faces(q.P, q.lines.concat((o.walls || []).map((w) => ({ pts: w.pts })))),
    min = o.culMin ?? 6800;
  for (const f of F) {
    const A = area(f),
      th = (2 * A) / polyLen([...f, f[0]]);
    if (A < min || th < 27) continue;
    const c = centroid(f);
    if (q.res.some((r) => inPoly(r, c[0], c[1])) || (o.out && o.out(c[0], c[1])) || deep(q, c[0], c[1]) < -8) continue;
    const P1 = [...f, f[0]],
      per = polyLen(P1),
      T = Math.min(4, Math.max(1, Math.round(A / 9000)));
    for (let k = 0, made = 0; k < 14 && made < T; k++) {
      const s = rng.f(0, per),
        a = pointAt(P1, s),
        b = pointAt(P1, Math.min(per, s + 2)),
        l = Math.hypot(b.x - a.x, b.z - a.z) || 1,
        nx = -(b.z - a.z) / l,
        nz = (b.x - a.x) / l,
        e = q.B.near(a.x, a.z, 4, (t) => t.o.l?.k !== 'path');
      if (!e || !['row', 'link', 'frame', 'own', 'loop', 'ring', 'green'].includes(e.s.o.k)) continue;
      if (taken(q, a.x, a.z, 24)) continue;
      const h = q.B.hit(a.x + nx * 4, a.z + nz * 4, a.x + nx * 150, a.z + nz * 150);
      if (!h) continue;
      const D = h.t * 150 + 4,
        n = clamp(D * rng.f(0.5, 0.72), 30, 88),
        m = Math.min(n, D - 24);
      if (m < 30) continue;
      const x = a.x + nx * m,
        z = a.z + nz * m,
        w = q.B.near(x, z, 20);
      if (w && w.d < 17) continue;
      const y = q.B.near(a.x + nx * m * 0.5, a.z + nz * m * 0.5, 20);
      if (y && y.d < 17) continue;
      const along = (t) => Math.abs(t.dx * nx + t.dz * nz) > 0.75;
      if (q.B.near(x, z, 29, along) || q.B.near(a.x + nx * m * 0.4, a.z + nz * m * 0.4, 29, along)) continue;
      if (Math.abs(q.sb.hs(a.x, a.z) - q.sb.hs(x, z)) / m > 0.13) continue;
      const v = rng.f(-0.14, 0.14) * m;
      put(
        q,
        [
          [a.x - nx, a.z - nz],
          [a.x + nx * m * 0.55, a.z + nz * m * 0.55],
          [x - nz * v, z + nx * v],
        ],
        LANE({ x: { turn: 1 }, w: rng.f(4.6, 5.6), pr: 9 }),
        'cul',
      );
      joint(q, a.x, a.z, e.s.o.k === 'own');
      made++;
      if (rng.chance(0.25) && ['row', 'frame', 'green', 'own'].includes(h.s.o.k) && !taken(q, h.x, h.z, 18)) {
        put(
          q,
          [
            [x - nz * v, z + nx * v],
            [h.x + nx, h.z + nz],
          ],
          PATH({ w: 2.4, x: undefined }),
          'path',
        );
        joint(q, h.x, h.z);
      }
    }
  }
}

// ---------------------------------------------------------------- loops and lollipops
function loop(q) {
  const { sb, P, o, rng } = q,
    pitch = o.pitch * 1.06,
    HAs = q.A / K.HA;
  const D = clamp(q.thick * 0.42, 84, 118);
  let ring = null,
    best = 9;
  for (const k of [1, 0.9, 1.1]) {
    const w = K.insetParts(P, D * k, 9000).sort((a, b) => area(b.poly) - area(a.poly))[0];
    if (!w) continue;
    const l = K.smooth(w.poly, 48),
      v = K.climb(sb, l);
    if (polyLen(l) > 420 && v < best) {
      best = v;
      ring = l;
    }
    if (best < 0.07) break;
  }
  if (!ring) return false;
  // the back lanes are not needed here: the loop reaches the main road only at its entrances
  q.lines = q.lines.filter((l) => l.k !== 'frame');
  q.B = new Segs();
  for (const r of q.runs) q.B.add(r.pts, r.o);
  for (const h of sb.holes) if (inPoly(P, h[0][0], h[0][1])) q.B.add([...h, h[0]], { k: 'bar', m: 5 });
  q.J = new Pts();
  const len = polyLen(ring),
    n = Math.max(6, Math.round(len / pitch)),
    st = len / n,
    at = (i) => {
      const s = (((i % n) + n) % n) * st,
        p = pointAt(ring, s),
        a = pointAt(ring, Math.max(0, s - 6)),
        b = pointAt(ring, Math.min(len, s + 6)),
        l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      return { x: p.x, z: p.z, nx: (b.z - a.z) / l, nz: -(b.x - a.x) / l };
    };
  const inner = area(ring.slice(0, -1));
  put(q, ring, STREET({ w: 6.5, sw: 2.5, pr: 30, x: { tree: o.tree || 'zelkova' }, name: o.name?.ring }), 'ring');
  // ---- the green inside the loop: school and park, reached on foot from all culs-de-sac
  let core = null;
  const e = 82;
  for (const k of [e, 66, 52]) {
    const w = K.insetParts(ring.slice(0, -1), k, 2600).sort((a, b) => area(b.poly) - area(a.poly))[0];
    if (w && area(w.poly) < 4.4 * K.HA) {
      if ((2 * area(w.poly)) / polyLen([...w.poly, w.poly[0]]) < 24) continue;
      core = { poly: K.smooth(w.poly, 30).slice(0, -1), e: k };
      break;
    }
    if (w && k === e) {
      const s = Math.min(1.45, Math.sqrt(area(w.poly) / (3.8 * K.HA))),
        c = centroid(w.poly);
      core = {
        poly: K.smooth(
          w.poly.map((p) => [c[0] + (p[0] - c[0]) / s, c[1] + (p[1] - c[1]) / s]),
          34,
        ).slice(0, -1),
        e: 200,
      };
      break;
    }
  }
  if (core && !core.poly.every((p) => inPoly(ring, p[0], p[1]))) core = null;
  if (core) {
    const A = area(core.poly),
      C = [...core.poly, core.poly[0]];
    q.res.push(core.poly);
    put(
      q,
      C,
      A > 9000 ? LANE({ w: 5, sw: 1.5, pr: 18, x: { tree: o.tree || 'zelkova' } }) : PATH({ w: 3.6, pr: 16 }),
      'green',
    );
    const c = centroid(core.poly);
    if (A > 11000) {
      const a = K.longAxis(core.poly),
        l = K.through(core.poly, [c[0] + Math.cos(a) * 18, c[1] + Math.sin(a) * 18], a + PI / 2, { over: 1 });
      if (l) {
        q.lines.push({ ...PATH({ w: 4, pr: 15 }), pts: l, k: 'path' });
        joint(q, l[0][0], l[0][1]);
        joint(q, l[l.length - 1][0], l[l.length - 1][1]);
        q.areas.push(
          { use: 'school', x: r1(c[0] - Math.cos(a) * 26), z: r1(c[1] - Math.sin(a) * 26) },
          { role: 'park', x: r1(c[0] + Math.cos(a) * 60), z: r1(c[1] + Math.sin(a) * 60) },
        );
      }
    } else q.areas.push({ role: 'park', x: r1(c[0]), z: r1(c[1]) });
  }
  if (!core) {
    const R0 = ring.slice(0, -1),
      l = K.through(R0, centroid(R0), K.longAxis(R0) + PI / 2, { over: 1 });
    if (l) {
      put(q, l, LANE({ w: 5.5, pr: 18 }), 'main');
      joint(q, l[0][0], l[0][1]);
      joint(q, l[l.length - 1][0], l[l.length - 1][1]);
    }
  }
  const used = { 1: new Set(), [-1]: new Set() },
    leg = (i, k, d) => {
      const a = at(i);
      return [a.x + a.nx * k * d, a.z + a.nz * k * d];
    },
    room = (i, k) => {
      const a = leg(i, k, 4),
        b = leg(i, k, 240),
        h = q.B.hit(a[0], a[1], b[0], b[1]);
      return h ? { d: h.t * 236 + 4, h } : null;
    };
  // ---- entrances: towards the station, then well apart
  const E = [],
    want = clamp(Math.round(HAs / 8), 2, 5);
  {
    const C = [];
    for (let i = 0; i < n; i++) {
      const r = room(i, 1);
      if (!r) continue;
      const k = r.h.s.o.k;
      if (['wall', 'bar', 'green', 'ring'].includes(k)) continue;
      const a = at(i),
        g = sb.gates.reduce((m, t) => Math.min(m, Math.hypot(t.x - r.h.x, t.z - r.h.z)), 60),
        s = (o.st || []).reduce((m, w) => Math.min(m, Math.hypot(w.x - r.h.x, w.z - r.h.z)), 900),
        dot = Math.abs(r.h.s.dx * a.nx + r.h.s.dz * a.nz);
      if (dot > 0.6 || r.d > 210) continue;
      C.push({ i, r, a, v: g + s * 0.15 + r.d * 0.3 + dot * 80 + (k === 'road' ? 0 : 30) });
    }
    C.sort((a, b) => a.v - b.v);
    for (const c of C) {
      if (E.length >= want) break;
      if (
        E.some((q2) => {
          const w = Math.abs(q2.i - c.i);
          return Math.min(w, n - w) < Math.max(3, n / (want + 2));
        }) ||
        q.G.near(c.r.h.x, c.r.h.z, 45)
      )
        continue;
      E.push(c);
    }
    if (!E.length && C.length) E.push(C[0]);
    if (!E.length) return false;
  }
  E.forEach((c, j) => {
    const { a, r } = c;
    let end = [r.h.x + a.nx * 1.4, r.h.z + a.nz * 1.4];
    const g = sb.gates.reduce((m, t) => {
      const w = Math.hypot(t.x - r.h.x, t.z - r.h.z);
      return w < 26 && (!m || w < m.w) ? { t, w } : m;
    }, null);
    let pts = [[a.x, a.z], end];
    if (g) pts = K.hermite([a.x, a.z], [a.nx, a.nz], [g.t.x - g.t.dx, g.t.z - g.t.dz], [g.t.dx, g.t.dz], 0.35, 11);
    put(
      q,
      pts,
      STREET({ w: 6.5, sw: 2.5, pr: 30, x: { tree: o.tree || 'zelkova' }, name: j ? undefined : o.name?.main }),
      'main',
    );
    used[1].add(c.i);
    joint(q, a.x, a.z);
    q.G.add(end[0], end[1]);
    if (!j && r.h.s.o.k === 'road') {
      const m = pointAt(pts, polyLen(pts) - Math.min(60, polyLen(pts) / 2));
      q.areas.push({ role: 'centre', x: r1(m.x), z: r1(m.z) });
    }
  });
  // ---- legs on both sides of the ring: U-shaped lanes, culs-de-sac, footpaths to the next street
  const near = (p, k) => {
      const w = q.B.near(
        p[0],
        p[1],
        pitch * 0.66,
        (t) => t.o.k !== 'ring' && t.o.k !== 'path' && t.o.k !== 'green' && t.o.k !== 'own' && t.o.k !== 'road',
      );
      return !!w;
    },
    foot = (p, i, k, r, c) => {
      if (!r || !rng.chance(c)) return;
      const h = r.h,
        kk = h.s.o.k;
      if (['wall', 'bar', 'ring', 'cul', 'loop'].includes(kk) || (kk !== 'green' && taken(q, h.x, h.z, 30))) return;
      if (kk === 'green' && q.J.near(h.x, h.z, 17)) return;
      const a = at(i);
      put(
        q,
        [p, [h.x + a.nx * k * 1.2, h.z + a.nz * k * 1.2]],
        PATH({ w: rng.f(2.4, 3.4), x: rng.chance(0.4) ? { kind: 'greenway' } : undefined }),
        'path',
      );
      joint(q, h.x, h.z, kk === 'own' || kk === 'road');
    };
  const rear = (r) => {
    const s = r.h.s.o;
    return s.k === 'road' && MAIN(s.r.lab.s)
      ? (o.front || 30) + (s.r.lab.s.w || 16) / 2 + 6
      : s.k === 'ring'
        ? r.d * 0.5 + 13
        : s.k === 'own' || s.k === 'road'
          ? 27
          : 25;
  };
  if (core) {
    let m = 0,
      j0 = -1;
    for (let t = 0, i0 = Math.floor(rng.next() * n); t < n && m < 2; t++) {
      const i = (i0 + t) % n,
        r = room(i, -1);
      if (
        !r ||
        r.h.s.o.k !== 'green' ||
        r.d > 170 ||
        (j0 >= 0 && Math.min(Math.abs(i - j0), n - Math.abs(i - j0)) < n * 0.36) ||
        q.J.near(r.h.x, r.h.z, 24)
      )
        continue;
      const a = at(i);
      put(
        q,
        [leg(i, -1, -0.5), [r.h.x - a.nx, r.h.z - a.nz]],
        m ? LANE({ w: 5.5, pr: 18 }) : STREET({ w: 6, sw: 2, pr: 22 }),
        'loop',
      );
      used[-1].add(i);
      joint(q, a.x, a.z);
      joint(q, r.h.x, r.h.z);
      j0 = i;
      m++;
    }
  }
  for (const k of [1, -1]) {
    let i = 0;
    const off = Math.floor(rng.next() * n);
    let since = 0;
    for (i = 0; i < n; i++) {
      const a = i + off,
        id = (w) => ((w % n) + n) % n;
      if (used[k].has(id(a))) {
        since = 0;
        continue;
      }
      const r = room(a, k),
        r2 = room(a + 1, k);
      if (!r) continue;
      const d = Math.min(r.d - rear(r), 98);
      if (d < 30) continue;
      const both = r2 && !used[k].has(id(a + 1)) && i + 1 < n,
        d2 = both ? Math.min(r2.d - rear(r2), 98) : 0,
        U = both && d2 > 42 && d > 42 && since !== 1 && rng.chance(o.uShare ?? 0.8);
      if (U) {
        const h = Math.min(d, d2, rng.f(70, 98)),
          p = leg(a, k, h),
          p2 = leg(a + 1, k, h),
          w = dist2(p, p2);
        if (w > 27 && !near(p, k) && !near(p2, k)) {
          const c1 = leg(a, k, h - 8),
            c2 = leg(a + 1, k, h - 8),
            t = [(p2[0] - p[0]) / w, (p2[1] - p[1]) / w];
          put(
            q,
            [
              leg(a, k, -0.5),
              leg(a, k, h * 0.5),
              c1,
              [p[0] + t[0] * 8, p[1] + t[1] * 8],
              [p2[0] - t[0] * 8, p2[1] - t[1] * 8],
              c2,
              leg(a + 1, k, h * 0.5),
              leg(a + 1, k, -0.5),
            ],
            LANE({ w: rng.f(4.2, 5.4) }),
            'loop',
          );
          joint(q, ...leg(a, k, 0));
          joint(q, ...leg(a + 1, k, 0));
          used[k].add(id(a));
          used[k].add(id(a + 1));
          const m = [(p[0] + p2[0]) / 2, (p[1] + p2[1]) / 2],
            hh = q.B.hit(
              m[0] + at(a).nx * k * 3,
              m[1] + at(a).nz * k * 3,
              m[0] + at(a).nx * k * 90,
              m[1] + at(a).nz * k * 90,
            );
          if (hh) foot(m, a, k, { h: hh }, 0.45);
          since = 1;
          i++;
          continue;
        }
      }
      const h = Math.min(d, rng.f(46, 90)),
        p = leg(a, k, h);
      if (near(p, k)) continue;
      const long = r.h.s.o.k === 'green' && r.d < 130 && rng.chance(0.25);
      if (long && !q.J.near(r.h.x, r.h.z, 22)) {
        put(q, [leg(a, k, -0.5), [r.h.x + at(a).nx * k, r.h.z + at(a).nz * k]], LANE({ w: 5.5, pr: 16 }), 'loop');
        joint(q, r.h.x, r.h.z);
      } else {
        const v = rng.f(0.1, 0.24) * (rng.chance(0.5) ? 1 : -1) * h,
          nx = at(a).nx * k,
          nz = at(a).nz * k,
          e2 = [p[0] - nz * v, p[1] + nx * v];
        put(q, [leg(a, k, -0.5), leg(a, k, h * 0.55), e2], LANE({ x: { turn: 1 }, w: rng.f(4.6, 5.6) }), 'cul');
        foot(e2, a, k, r, 0.4);
      }
      joint(q, ...leg(a, k, 0));
      used[k].add(id(a));
      since = 0;
    }
  }
  void inner;
  return true;
}
