// Water surfaces as ONE conforming mesh, built from rivers.json. Pure JS: used by the water system and by verify/water-geometry.mjs.
//
// Surfaces are laid down by priority (lakes, rivers, streams, canals, sea). Every new polygon is cut by everything that
// already lies there, so nothing can overlap. The cut leaves both sides with the same border line; the lower ranking water
// takes over the height of the higher one there (rivers go down to sea level where they touch the sea). A last pass inserts
// every vertex that lies on a neighbour's edge into that edge: no T junctions, no pinholes.
// Plan positions are snapped to 1/512 m, which a 32 bit float holds exactly up to 32 km from the origin.
import { signedArea, inPoly, closestOnLine, triangulate } from '../../core/geo.js';

// vertex record while cutting: plan position, height, bob weight, then what the shader needs
const X = 0,
  Z = 1,
  Y = 2,
  B = 3,
  U = 4,
  T = 5,
  HW = 6,
  FOAM = 7,
  SEA = 8,
  LAKE = 9,
  FLOW = 10,
  VX = 11,
  VZ = 12,
  WALL = 13,
  N = 14;
const SNAP = 512,
  MERGE = 0.02,
  WELD = 0.03,
  snap = (v) => Math.round(v * SNAP) / SNAP,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  fin = Number.isFinite;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const mixV = (a, b, t) => {
  const o = new Array(N);
  for (let i = 0; i < N; i++) o[i] = a[i] + (b[i] - a[i]) * t;
  return o;
};
const seaV = (x, z, y) => [x, z, y, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
  walled = (s) => (/wall|quay|trench|canal|lock/.test(s) ? 1 : 0);

/** Part of a convex polygon on one side of the line through a and b: s = 1 left hand inside of a positive polygon, -1 the rest. */
function cut(p, a, b, s) {
  const nx = -(b[Z] - a[Z]) * s,
    nz = (b[X] - a[X]) * s,
    out = [],
    n = p.length;
  for (let i = 0; i < n; i++) {
    const q = p[i],
      r = p[(i + 1) % n],
      dq = (q[X] - a[X]) * nx + (q[Z] - a[Z]) * nz,
      dr = (r[X] - a[X]) * nx + (r[Z] - a[Z]) * nz;
    if (dq >= 0) out.push(q);
    if (dq >= 0 !== dr >= 0) out.push(mixV(q, r, dq / (dq - dr)));
  }
  return out;
}
/** Polygon thinner than `w` metres (or empty)? */
function thin(p, w) {
  const n = p.length;
  if (n < 3) return true;
  let x0 = p[0][X],
    x1 = x0,
    z0 = p[0][Z],
    z1 = z0,
    s = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = p[j],
      b = p[i];
    s += a[X] * b[Z] - b[X] * a[Z];
    if (b[X] < x0) x0 = b[X];
    else if (b[X] > x1) x1 = b[X];
    if (b[Z] < z0) z0 = b[Z];
    else if (b[Z] > z1) z1 = b[Z];
  }
  return Math.abs(s) * 0.5 < w * (x1 - x0 + z1 - z0) + 1e-4;
}
/** Removes vertices that lie within 4 mm of the line between their neighbours. Later cuts use the lines through the edges of p, and the
 *  direction of an edge of a few centimetres is worthless after snapping. The weld puts shared vertices back. */
function tidy(p) {
  for (;;) {
    let best = 0.004,
      at = -1;
    for (let i = 0, n = p.length; n > 3 && i < n; i++) {
      const a = p[(i + n - 1) % n],
        b = p[i],
        c = p[(i + 1) % n],
        dx = c[X] - a[X],
        dz = c[Z] - a[Z],
        d = Math.abs((b[X] - a[X]) * dz - (b[Z] - a[Z]) * dx) / (Math.hypot(dx, dz) || 1);
      if (d < best) {
        best = d;
        at = i;
      }
    }
    if (at < 0) return;
    p.splice(at, 1);
  }
}
/** p minus q (both convex, positive). Returns null when they do not really overlap. */
function subtract(p, q) {
  for (let i = 0; i < q.length; i++) {
    const a = q[i],
      b = q[(i + 1) % q.length],
      dx = b[X] - a[X],
      dz = b[Z] - a[Z],
      e = 0.002 * Math.hypot(dx, dz);
    let out = true;
    for (const v of p)
      if (dx * (v[Z] - a[Z]) - dz * (v[X] - a[X]) > e) {
        out = false;
        break;
      }
    if (out) return null;
  }
  const out = [];
  let rest = p;
  for (let i = 0; i < q.length; i++) {
    const a = q[i],
      b = q[(i + 1) % q.length],
      o = cut(rest, a, b, -1);
    if (!thin(o, 0.003)) out.push(o);
    rest = cut(rest, a, b, 1);
    if (thin(rest, 0.004)) return null;
  }
  return out;
}
const boxOf = (p) => {
  let x0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    z1 = -Infinity;
  for (const q of p) {
    x0 = Math.min(x0, q[X]);
    x1 = Math.max(x1, q[X]);
    z0 = Math.min(z0, q[Z]);
    z1 = Math.max(z1, q[Z]);
  }
  return [x0, z0, x1, z1];
};
const cellKey = (i, j) => (i + 32768) * 65536 + (j + 32768);

/** Buckets of polygons, 64 m. */
class Buckets {
  constructor(c = 64) {
    this.c = c;
    this.m = new Map();
    this.stamp = 0;
  }
  add(o) {
    const [x0, z0, x1, z1] = o.box,
      c = this.c;
    for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++)
      for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) {
        const k = cellKey(i, j),
          a = this.m.get(k);
        if (a) a.push(o);
        else this.m.set(k, [o]);
      }
  }
  near([x0, z0, x1, z1]) {
    const c = this.c,
      s = ++this.stamp,
      out = [];
    for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++)
      for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++)
        for (const o of this.m.get(cellKey(i, j)) || [])
          if (o.stamp !== s) {
            o.stamp = s;
            if (o.box[0] <= x1 && o.box[2] >= x0 && o.box[1] <= z1 && o.box[3] >= z0) out.push(o);
          }
    return out;
  }
  at(x, z) {
    for (const o of this.m.get(cellKey(Math.floor(x / this.c), Math.floor(z / this.c))) || [])
      if (inside(o.v, x, z)) return o;
    return null;
  }
}
const inside = (p, x, z) => {
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length];
    if ((b[X] - a[X]) * (z - a[Z]) - (b[Z] - a[Z]) * (x - a[X]) < -1e-6) return false;
  }
  return true;
};
/** Values of a (nearly) planar convex polygon at a point inside it. */
function sample(p, x, z) {
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[0],
      b = p[i],
      c = p[i + 1],
      d = (b[X] - a[X]) * (c[Z] - a[Z]) - (b[Z] - a[Z]) * (c[X] - a[X]);
    if (Math.abs(d) < 1e-9) continue;
    const v = ((x - a[X]) * (c[Z] - a[Z]) - (z - a[Z]) * (c[X] - a[X])) / d,
      w = ((b[X] - a[X]) * (z - a[Z]) - (b[Z] - a[Z]) * (x - a[X])) / d;
    if ((v >= -1e-4 && w >= -1e-4 && v + w <= 1.0001) || i === p.length - 2)
      return a.map((q, k) => q + (b[k] - q) * v + (c[k] - q) * w);
  }
  return p[0];
}

const pt = (p) => (Array.isArray(p) ? [+p[0], +p[p.length > 2 ? 2 : 1]] : [+p?.x, +p?.z]),
  line = (l) => (Array.isArray(l) ? l.map(pt).filter((p) => fin(p[0]) && fin(p[1])) : []);
/** Shore polylines from whatever form `coast` has: one polyline, a list of them, or objects with p / pts / poly. Land is on the left. */
export function parseCoast(c) {
  if (!Array.isArray(c)) return [];
  c = c.filter(Boolean);
  if (!c.length) return [];
  const nested = Array.isArray(c[0]) && (Array.isArray(c[0][0]) || typeof c[0][0] === 'object'),
    obj = !Array.isArray(c[0]) && typeof c[0] === 'object' && !('x' in c[0]);
  return (nested ? c : obj ? c.map((q) => q.p || q.pts || q.poly || q.points) : [c])
    .map(line)
    .filter((l) => l.length > 1)
    .map((p) => ({
      p,
      closed: p.length > 3 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 2,
    }));
}
/** Outlines of islands (land inside) as closed shore lines. */
const parseIslands = (l) =>
  Array.isArray(l)
    ? l
        .map((o) => line(o?.poly))
        .filter((p) => p.length > 2)
        .map((p) => ({ p: [...p, p[0]], closed: true }))
    : [];
const RANK = { river: 0, stream: 1, canal: 2 };

/** River centre line with everything that varies along it. */
function prepare(r, warn) {
  const P = [];
  for (const q of Array.isArray(r.pts) ? r.pts : []) {
    if (!q) continue;
    const x = +q.x,
      z = +q.z;
    if (!fin(x) || !fin(z)) continue;
    const l = P[P.length - 1],
      y = fin(q.level) ? +q.level : l ? l.y : NaN;
    if (l && Math.hypot(x - l.x, z - l.z) < 0.15) continue;
    P.push({ x, z, y, w: clamp(fin(q.w) ? +q.w : (l?.w ?? 10), 1.5, 3000), wl: walled(q.bankL), wr: walled(q.bankR) });
  }
  for (let i = P.length - 2; i >= 0; i--) if (!fin(P[i].y)) P[i].y = P[i + 1].y;
  if (P.length < 2 || !fin(P[0].y)) {
    warn.push(`river ${r.id}: unusable points`);
    return null;
  }
  if (P[0].y < P[P.length - 1].y - 0.05) {
    P.reverse();
    for (const p of P) [p.wl, p.wr] = [p.wr, p.wl];
  } // index order is downstream
  const n = P.length,
    kind = r.kind in RANK ? r.kind : 'river';
  P[0].s = 0;
  for (let i = 1; i < n; i++) P[i].s = P[i - 1].s + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z);
  // cross sections follow the chord over about half a river width: wide rivers do not fold in their own bends
  for (let i = 0; i < n; i++) {
    const p = P[i],
      R = Math.max(4, p.w * 0.45);
    let a = i,
      b = i;
    while (a > 0 && p.s - P[a].s < R) a--;
    while (b < n - 1 && P[b].s - p.s < R) b++;
    const dx = P[b].x - P[a].x,
      dz = P[b].z - P[a].z,
      l = Math.hypot(dx, dz) || 1;
    p.dx = dx / l;
    p.dz = dz / l;
    p.ext = clamp(3 + p.w * 0.12, 3, 11);
  }
  for (let i = 0; i < n; i++) {
    const a = P[Math.max(0, i - 1)],
      b = P[Math.min(n - 1, i + 1)];
    dynamics(P[i], Math.max(0, (a.y - b.y) / Math.max(0.2, b.s - a.s)), kind);
  }
  // white water starts where the river has come down, not above the crest, and drifts on below a steep piece
  for (let i = 1; i < n; i++)
    P[i].foam = Math.max(
      smooth(0.006, 0.05, (P[i - 1].y - P[i].y) / Math.max(0.2, P[i].s - P[i - 1].s)),
      P[i - 1].foam * Math.exp(-(P[i].s - P[i - 1].s) / 30),
    );
  P[0].u = 0;
  for (let i = 1; i < n; i++) P[i].u = P[i - 1].u + (P[i].s - P[i - 1].s) / clamp((P[i].v + P[i - 1].v) / 2, 0.6, 2.6); // travel time coordinate: strokes run faster and get longer where the river is steep
  return { id: r.id, kind, P, sea: null, width: P.reduce((s, p) => s + p.w, 0) / n };
}
function dynamics(p, slope, kind) {
  p.slope = slope;
  p.v = kind === 'canal' ? 0.12 : clamp(0.3 + 14 * Math.sqrt(slope), 0.3, 4.2);
  p.foam = smooth(0.006, 0.05, slope);
}

/** Level corrections at given places along a river, fading out on both sides. knots: [{ s, c, run }] sorted by s; run links a contact interval. */
function correct(P, knots) {
  if (!knots.length) return;
  const reach = (c) => clamp(Math.abs(c) / 0.004, 60, 400),
    fall = (c, d) => c * (1 - smooth(0, reach(c), d));
  let k = 0;
  for (const p of P) {
    while (k < knots.length && knots[k].s < p.s) k++;
    const a = knots[k - 1],
      b = knots[k];
    if (a && b) {
      const g = b.s - a.s;
      p.y +=
        a.run === b.run || g < reach(a.c) + reach(b.c)
          ? a.c + ((b.c - a.c) * (p.s - a.s)) / (g || 1)
          : fall(a.c, p.s - a.s) + fall(b.c, b.s - p.s);
    } else p.y += a ? fall(a.c, p.s - a.s) : fall(b.c, b.s - p.s);
  }
}

/**
 * @param R rivers.json   @param H coarse HeightField (50 m)
 * Returns { pos, flow, info, dir, idx, tri (surface index per triangle), surfaces, field, shores, warnings }
 *  flow: u (stream coordinate), t (metres from the centre line), half width, white water 0..1      info: sea, lake, flow, bob weights      dir: current m/s, 1 = upright bank on this side
 */
export function buildWater(R, H) {
  const warn = [],
    surfaces = [],
    polys = [],
    spots = new Map(),
    grid = new Buckets(),
    half = (H.n - 1) * H.res * 0.5,
    sea0 = fin(R?.sea?.level) ? R.sea.level : 0,
    coast = [...parseCoast(R?.coast), ...parseIslands(R?.islands)];
  const inMap = (x, z) => Math.abs(x) <= half && Math.abs(z) <= half;
  /** Lays a convex polygon down below everything that is already there. */
  function lay(poly, srf, target, clip = true) {
    if (signedArea(poly) < 0) poly.reverse();
    if (thin(poly, 0.003)) return;
    const near = clip ? grid.near(boxOf(poly)).filter((o) => target === polys || o.low < sea0 + 3) : [];
    let parts = [poly],
      touched = false;
    for (const o of near) {
      const next = [];
      for (const p of parts) {
        const r = subtract(p, o.v);
        if (r) {
          next.push(...r);
          touched = true;
        } else next.push(p);
      }
      parts = next;
    }
    const others = touched || near.some((o) => o.srf !== srf) ? near : [];
    for (let p of parts) {
      for (const q of p) {
        spot(q);
        for (const o of others) {
          const e = onEdge(o.v, q);
          if (e && Math.abs(e[Y] - q[Y]) < 3) {
            q[Y] = e[Y];
            q[B] = e[B];
            break;
          }
        }
      }
      p = p.filter((q, i) => {
        const r = p[(i + 1) % p.length];
        return q[X] !== r[X] || q[Z] !== r[Z];
      });
      if (target === polys) tidy(p);
      if (thin(p, 0.003)) continue;
      const o = { v: p, srf, box: boxOf(p), low: p.reduce((m, q) => Math.min(m, q[Y]), Infinity) };
      target.push(o);
      if (target === polys) grid.add(o);
    }
  }
  /** Snaps a vertex; two vertices closer than MERGE become one. */
  function spot(q) {
    const x = snap(q[X]),
      z = snap(q[Z]),
      i = Math.floor(x * 32),
      j = Math.floor(z * 32),
      at = (a, b) => spots.get(a * 16777216 + b);
    let v = null;
    for (let b = Math.floor((z - MERGE) * 32); b <= Math.floor((z + MERGE) * 32) && !v; b++)
      for (let a = Math.floor((x - MERGE) * 32); a <= Math.floor((x + MERGE) * 32); a++) {
        const o = at(a, b);
        if (o && Math.hypot(o[0] - x, o[1] - z) < MERGE) {
          v = o;
          break;
        }
      }
    if (v) {
      q[X] = v[0];
      q[Z] = v[1];
    } else {
      q[X] = x;
      q[Z] = z;
      spots.set(i * 16777216 + j, [x, z]);
    }
  }
  const copy = (p) => p.map((q) => q.slice());

  // ------------------------------------------------------------------------------------------------ rivers and lakes from the data
  const list = (l) => (Array.isArray(l) ? l.filter((o) => o && typeof o === 'object') : []),
    rivers = list(R?.rivers)
      .map((r) => prepare(r, warn))
      .filter(Boolean)
      .sort((a, b) => RANK[a.kind] - RANK[b.kind] || b.width - a.width);
  const lakes = list(R?.lakes)
    .map((l) => ({
      id: l.id,
      kind: l.kind,
      y: +l.level,
      poly: line(l.poly),
      holes: list(l.holes)
        .map(line)
        .filter((h) => h.length > 2),
    }))
    .filter((l) => {
      const ok = fin(l.y) && l.poly.length > 2;
      if (!ok) {
        warn.push(`lake ${l.id}: unusable polygon or level`);
        return false;
      }
      l.holes = l.holes.filter((h) => {
        const all = h.every((p) => inPoly(l.poly, p[0], p[1]));
        if (!all) warn.push(`lake ${l.id}: island outside the lake ignored`);
        return all;
      });
      return true;
    });
  if (!Array.isArray(R?.rivers) || !Array.isArray(R?.lakes)) warn.push('rivers.json has no rivers or no lakes list');

  // ------------------------------------------------------------------------------------------------ where the sea is: flood fill on the coarse samples
  const n = H.n,
    own = new Int32Array(n * n).fill(-1),
    ownY = new Float32Array(n * n),
    at = (v) => clamp(Math.round((v + half) / H.res), 0, n - 1),
    wx = (i) => -half + i * H.res;
  rivers.forEach((r, ri) => {
    for (let i = 1; i < r.P.length; i++) {
      const a = r.P[i - 1],
        b = r.P[i],
        w = Math.max(a.w, b.w) / 2 + 2,
        dx = b.x - a.x,
        dz = b.z - a.z,
        l2 = dx * dx + dz * dz;
      if (!inMap(a.x, a.z) && !inMap(b.x, b.z)) continue;
      for (let j = at(Math.min(a.z, b.z) - w); j <= at(Math.max(a.z, b.z) + w); j++)
        for (let q = at(Math.min(a.x, b.x) - w); q <= at(Math.max(a.x, b.x) + w); q++) {
          const t = ((wx(q) - a.x) * dx + (wx(j) - a.z) * dz) / l2;
          if (t < -0.02 || t > 1.02) continue;
          if (Math.hypot(wx(q) - a.x - dx * t, wx(j) - a.z - dz * t) <= w && own[j * n + q] < 0) {
            own[j * n + q] = ri;
            ownY[j * n + q] = a.y + (b.y - a.y) * t;
          }
        }
    }
  });
  const side = new Int8Array(n * n),
    shores = []; // 1 land, -1 sea, known only close to the coast lines
  for (const c of coast)
    for (let i = 1; i < c.p.length; i++) {
      const a = c.p[i - 1],
        b = c.p[i];
      if (!inMap(a[0], a[1]) && !inMap(b[0], b[1])) continue;
      for (let j = at(Math.min(a[1], b[1]) - 100); j <= at(Math.max(a[1], b[1]) + 100); j++)
        for (let q = at(Math.min(a[0], b[0]) - 100); q <= at(Math.max(a[0], b[0]) + 100); q++) {
          const k = j * n + q;
          if (side[k]) continue;
          const o = closestOnLine(c.p.slice(Math.max(0, i - 4), i + 4), wx(q), wx(j));
          if (o.d < 110) side[k] = (c.closed ? inPoly(c.p, wx(q), wx(j)) : o.side > 0) ? 1 : -1;
        }
    }
  const deep = (k) => H.d[k] < sea0 - 0.02 && own[k] < 0,
    steps = new Uint8Array(n * n).fill(255),
    Q = []; // steps = samples since the coast line was crossed inland
  for (let i = 0; i < n; i++)
    for (const k of [i, (n - 1) * n + i, i * n, i * n + n - 1])
      if (deep(k) && H.d[k] < sea0 - 0.3 && side[k] <= 0 && steps[k]) {
        steps[k] = 0;
        Q.push(k);
      }
  const step = (q, from) => {
    if (!deep(q)) return;
    const s = side[q] < 0 ? 0 : side[q] > 0 || from ? from + 1 : 0;
    if (s < steps[q] && s < 9) {
      steps[q] = s;
      Q.push(q);
    }
  };
  for (let h = 0; h < Q.length; h++) {
    const k = Q[h],
      i = k % n,
      s = steps[k];
    if (i > 0) step(k - 1, s);
    if (i < n - 1) step(k + 1, s);
    if (k >= n) step(k - n, s);
    if (k < n * (n - 1)) step(k + n, s);
  }
  const isSea = (k) => steps[k] < 255;

  // ------------------------------------------------------------------------------------------------ mouths: sea level where a river touches the sea
  for (const r of rivers) {
    const P = r.P,
      knots = [];
    let run = 0,
      was = false,
      first = Infinity;
    for (const p of P) {
      const w = p.w / 2 + 80;
      let hit = false;
      for (let j = at(p.z - w); j <= at(p.z + w); j++)
        for (let i = at(p.x - w); i <= at(p.x + w); i++) {
          const k = j * n + i;
          if (!isSea(k) || Math.hypot(wx(i) - p.x, wx(j) - p.z) > w) continue;
          if (p.y > sea0 + 0.35) steps[k] = 255;
          else hit = true;
        }
      if (hit) {
        if (!was) run++;
        knots.push({ s: p.s, c: sea0 - p.y, run });
        first = Math.min(first, p.s);
      }
      was = hit;
    }
    correct(P, knots);
    if (first < Infinity)
      for (const p of P) {
        if (Math.abs(p.y - sea0) < 1e-6) p.y = sea0;
        p.sea = smooth(first - Math.max(260, p.w * 2.2), first + p.w * 0.35, p.s);
      }
  }

  // ------------------------------------------------------------------------------------------------ lakes
  for (const l of lakes) {
    const srf = surfaces.push({ id: l.id, kind: 'lake', type: l.kind }) - 1,
      vtx = (p) => [p[0], p[1], l.y, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0],
      rings = [l.poly, ...l.holes];
    for (const t of triangulateHoles(l.poly, l.holes)) lay(t.map(vtx), srf, polys);
    // apron: the surface goes on a few metres under the banks
    rings.forEach((ring, ri) => {
      const g = signedArea(ring) > 0 === (ri === 0) ? ring : ring.slice().reverse(),
        m = g.length,
        nr = g.map((p, i) => {
          const a = g[(i + m - 1) % m],
            b = g[(i + 1) % m];
          let ex = b[1] - a[1],
            ez = a[0] - b[0];
          const q = Math.hypot(ex, ez) || 1;
          ex /= q;
          ez /= q;
          return [p[0] + ex * 5, p[1] + ez * 5];
        });
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m;
        for (const t of [
          [g[i], g[j], nr[j]],
          [g[i], nr[j], nr[i]],
        ])
          lay(t.map(vtx), srf, polys);
      }
    });
  }
  // ------------------------------------------------------------------------------------------------ river ribbons
  for (const r of rivers) {
    const P = r.P,
      srf = surfaces.push({ id: r.id, kind: r.kind }) - 1,
      K = clamp(Math.ceil((Math.max(...P.map((p) => p.w)) + 12) / 75), 2, 6);
    // meetings with higher ranking water: take over its level there
    const knots = [];
    let run = 0,
      was = null;
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1],
        b = P[i],
        m = Math.max(1, Math.ceil((b.s - a.s) / 6));
      if (a.y - b.y > 3 && a.y - b.y > 0.3 * (b.s - a.s)) {
        was = null;
        continue;
      }
      /* a dam or fall: its slanting heights say nothing about the level of the water */ for (let q = 0; q < m; q++) {
        const t = q / m,
          x = a.x + (b.x - a.x) * t,
          z = a.z + (b.z - a.z) * t,
          w = (a.w + (b.w - a.w) * t) / 2 + a.ext;
        let o = null,
          hx = 0,
          hz = 0;
        for (const f of [0, -1, 1, -0.5, 0.5]) {
          hx = x + a.dz * w * f;
          hz = z - a.dx * w * f;
          if ((o = grid.at(hx, hz))) break;
        }
        if (o) {
          const lv = sample(o.v, hx, hz)[Y],
            c = lv - (a.y + (b.y - a.y) * t),
            k = { s: a.s + (b.s - a.s) * t, c };
          if (Math.abs(c) > 8) {
            if (was !== 'far')
              warn.push(
                `${r.id} meets ${surfaces[o.srf].id} at ${hx.toFixed(0)},${hz.toFixed(0)} with ${c.toFixed(1)} m level difference: left as a drop`,
              );
            was = 'far';
            continue;
          }
          if (was !== o.srf) {
            run++;
            if (Math.abs(c) > 0.3)
              warn.push(
                `${r.id} meets ${surfaces[o.srf].id} at ${hx.toFixed(0)},${hz.toFixed(0)}: level adjusted by ${c.toFixed(2)} m`,
              );
          }
          k.run = run;
          knots.push(k);
          was = o.srf;
        } else was = null;
      }
    }
    correct(P, knots);
    const nearH = (s) => {
      let d = 1e9;
      for (const k of knots) d = Math.min(d, Math.abs(k.s - s));
      return smooth(0, 60, d);
    };
    const flowW = { river: 1, stream: 1, canal: 0.12 }[r.kind],
      row = P.map((p) => {
        const e = p.w / 2 + p.ext,
          still = flowW * (knots.length ? 0.35 + 0.65 * nearH(p.s) : 1),
          o = [];
        for (let k = 0; k <= K; k++) {
          const t = -e + (2 * e * k) / K;
          o.push([
            snap(p.x - p.dz * t),
            snap(p.z + p.dx * t),
            p.y,
            p.sea || 0,
            p.u,
            t,
            p.w / 2,
            p.foam,
            p.sea || 0,
            r.kind === 'canal' ? 0.6 : 0,
            still,
            p.dx * p.v,
            p.dz * p.v,
            t < 0 ? p.wl : p.wr,
          ]);
        }
        return o;
      });
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1],
        b = P[i],
        drop = a.y - b.y;
      if (drop > 6 && drop / (b.s - a.s) > 0.5 && dammed(lakes, a, drop)) {
        warn.push(`${r.id}: ${drop.toFixed(0)} m drop at the dam ${a.x.toFixed(0)},${a.z.toFixed(0)} left open`);
        continue;
      }
      for (let k = 0; k < K; k++) {
        const A = row[i - 1][k],
          C = row[i - 1][k + 1],
          D = row[i][k],
          E = row[i][k + 1];
        for (const t of [
          [A, C, E],
          [A, E, D],
        ])
          lay(copy(t), srf, polys);
      }
    }
    // round pieces where the ribbon is too narrow: sharp bends and both ends
    P.forEach((p, i) => {
      const a = P[Math.max(0, i - 1)],
        b = P[Math.min(P.length - 1, i + 1)],
        bent =
          Math.min(
            (p.x - a.x) * p.dx + (p.z - a.z) * p.dz - 0.93 * (p.s - a.s),
            (b.x - p.x) * p.dx + (b.z - p.z) * p.dz - 0.93 * (b.s - p.s),
          ) < 0;
      if (!bent && i && i < P.length - 1) return;
      const e = p.w / 2 + p.ext;
      if (p.slope > 0.2) return;
      lay(
        Array.from({ length: 20 }, (_, k) => {
          const c = Math.cos(k * 0.314159265) * e,
            d = Math.sin(k * 0.314159265) * e;
          return [
            p.x + p.dx * c - p.dz * d,
            p.z + p.dz * c + p.dx * d,
            p.y,
            p.sea || 0,
            p.u + c,
            d,
            p.w / 2,
            p.foam,
            p.sea || 0,
            r.kind === 'canal' ? 0.6 : 0,
            flowW * 0.35,
            p.dx * p.v,
            p.dz * p.v,
            d < 0 ? p.wl : p.wr,
          ];
        }),
        srf,
        polys,
      );
    });
  }
  // ------------------------------------------------------------------------------------------------ sea: quadtree of 50 m cells, cut where other water lies
  const srf = surfaces.push({ id: 'sea', kind: 'sea' }) - 1,
    seaPolys = [],
    m = n - 1,
    cell = new Uint8Array(m * m),
    c50 = H.res;
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const k = j * n + i;
      if (isSea(k) || isSea(k + 1) || isSea(k + n) || isSea(k + n + 1)) cell[j * m + i] = 1;
    }
  const nextTo = (i, j) => {
      for (let b = Math.max(0, j - 1); b <= Math.min(m - 1, j + 1); b++)
        for (let a = Math.max(0, i - 1); a <= Math.min(m - 1, i + 1); a++) if (cell[b * m + a] === 1) return true;
      return false;
    },
    more = [];
  const cellAt = (v) => clamp(Math.floor((v + half) / c50), 0, m - 1);
  for (const c of coast)
    for (let i = 1; i < c.p.length; i++) {
      const a = c.p[i - 1],
        b = c.p[i],
        q = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 12));
      for (let t = 0; t <= q; t++) {
        const x = a[0] + ((b[0] - a[0]) * t) / q,
          z = a[1] + ((b[1] - a[1]) * t) / q;
        if (!inMap(x, z)) continue;
        for (const [ox, oz] of [
          [-9, -9],
          [9, -9],
          [-9, 9],
          [9, 9],
        ]) {
          const u = cellAt(x + ox),
            v = cellAt(z + oz);
          if (!cell[v * m + u] && nextTo(u, v)) more.push(v * m + u);
        }
      }
    }
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const k = j * n + i;
      if (cell[j * m + i]) continue;
      for (const q of [k, k + 1, k + n, k + n + 1])
        if (own[q] >= 0 && ownY[q] < sea0 + 0.05 && nextTo(i, j)) {
          more.push(j * m + i);
          break;
        }
    }
  for (const k of more) cell[k] = 1;
  const busy = new Uint8Array(m * m);
  for (const o of polys) {
    const [x0, z0, x1, z1] = o.box;
    if (x1 < -half || x0 > half || z1 < -half || z0 > half) continue;
    for (let j = cellAt(z0 - 0.01); j <= cellAt(z1 + 0.01); j++)
      for (let i = cellAt(x0 - 0.01); i <= cellAt(x1 + 0.01); i++) busy[j * m + i] = 1;
  }
  const sat = (a) => {
      const s = new Int32Array((m + 1) * (m + 1));
      for (let j = 0; j < m; j++) {
        let r = 0;
        for (let i = 0; i < m; i++) {
          r += a[j * m + i];
          s[(j + 1) * (m + 1) + i + 1] = s[j * (m + 1) + i + 1] + r;
        }
      }
      return (x0, z0, x1, z1) =>
        s[z1 * (m + 1) + x1] - s[z0 * (m + 1) + x1] - s[z1 * (m + 1) + x0] + s[z0 * (m + 1) + x0];
    },
    full = sat(cell),
    mixed = sat(busy);
  const beyond = polys
    .filter((o) => o.box[0] < -half || o.box[1] < -half || o.box[2] > half || o.box[3] > half)
    .map((o) => o.box); // rivers that go on outside the map
  const root = 8192,
    off = (root - m) / 2,
    big = (i, s) => Math.max(0, -(i + s), i - m);
  (function rec(i, j, s) {
    // i, j, s in cells relative to the map corner; everything outside the map is open sea
    const x0 = clamp(i, 0, m),
      x1 = clamp(i + s, 0, m),
      z0 = clamp(j, 0, m),
      z1 = clamp(j + s, 0, m),
      c = full(x0, z0, x1, z1),
      ar = (x1 - x0) * (z1 - z0),
      out = s * s - ar;
    if (!c && !out) return;
    const u0 = -half + i * c50,
      v0 = -half + j * c50,
      w = s * c50,
      b =
        mixed(x0, z0, x1, z1) || (out && beyond.some((o) => o[0] < u0 + w && o[2] > u0 && o[1] < v0 + w && o[3] > v0)),
      q = [
        [i, j],
        [i + s, j],
        [i + s, j + s],
        [i, j + s],
      ].map(([u, v]) => seaV(-half + u * c50, -half + v * c50, sea0));
    if (c === ar && !b && s <= Math.max(16, big(i, s), big(j, s))) {
      lay(q, srf, seaPolys, false);
      return;
    }
    if (s === 1) {
      lay(q, srf, seaPolys, b > 0);
      return;
    }
    const h = s / 2;
    rec(i, j, h);
    rec(i + h, j, h);
    rec(i, j + h, h);
    rec(i + h, j + h, h);
  })(-off, -off, root);

  // ------------------------------------------------------------------------------------------------ shore lines for foam: coast segments with land behind them, lake edges
  for (const c of coast)
    for (let i = 1; i < c.p.length; i++) {
      const a = c.p[i - 1],
        b = c.p[i],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]),
        k = Math.max(1, Math.round(l / 60)),
        s = c.closed && signedArea(c.p) > 0 ? -1 : 1;
      if (l < 0.1) continue;
      const nx = ((b[1] - a[1]) / l) * s,
        nz = (-(b[0] - a[0]) / l) * s;
      for (let q = 0; q < k; q++) {
        const A = [a[0] + ((b[0] - a[0]) * q) / k, a[1] + ((b[1] - a[1]) * q) / k],
          C = [a[0] + ((b[0] - a[0]) * (q + 1)) / k, a[1] + ((b[1] - a[1]) * (q + 1)) / k],
          x = (A[0] + C[0]) / 2,
          z = (A[1] + C[1]) / 2;
        if (inMap(x, z) && Math.max(H.at(x + nx * 45, z + nz * 45), H.at(x + nx * 20, z + nz * 20)) > sea0 + 0.3)
          shores.push([A[0], A[1], C[0], C[1]]);
      }
    }
  for (const l of lakes)
    for (const g of [l.poly, ...l.holes])
      g.forEach((p, i) => {
        const q = g[(i + 1) % g.length];
        shores.push([p[0], p[1], q[0], q[1]]);
      });

  // centimetre slivers can still flip at one tolerance and not at another: take the first clean result
  const all = [...polys, ...seaPolys];
  let mesh = null;
  for (const tol of [WELD, 0.022, 0.026, 0.036, 0.042]) {
    const w = weld(all, tol);
    if (!mesh || w.doubled < mesh.doubled) mesh = w;
    if (!mesh.doubled) break;
  }
  if (mesh.doubled) warn.push(`${mesh.doubled} doubled edges left in the water mesh`);
  return {
    ...mesh,
    surfaces,
    shores,
    warnings: warn,
    rivers,
    field: new WaterField({ grid, cell, m, half, res: c50, sea0, surfaces, seaSurface: srf }),
  };
}
/** y and bob weight of polygon q's border at a vertex lying on it. */
function onEdge(q, v) {
  for (let i = 0; i < q.length; i++) {
    const a = q[i],
      b = q[(i + 1) % q.length],
      dx = b[X] - a[X],
      dz = b[Z] - a[Z],
      l2 = dx * dx + dz * dz,
      t = clamp(((v[X] - a[X]) * dx + (v[Z] - a[Z]) * dz) / l2, 0, 1);
    if (Math.hypot(v[X] - a[X] - dx * t, v[Z] - a[Z] - dz * t) < WELD) {
      const o = [];
      o[Y] = a[Y] + (b[Y] - a[Y]) * t;
      o[B] = a[B] + (b[B] - a[B]) * t;
      return o;
    }
  }
  return null;
}
const dammed = (lakes, p, drop) =>
  lakes.some(
    (l) =>
      l.y > p.y - drop * 0.5 &&
      Math.abs(l.y - p.y) < drop &&
      (inPoly(l.poly, p.x, p.z) || closestOnLine([...l.poly, l.poly[0]], p.x, p.z).d < 200),
  );
/** Triangles of a polygon with holes: each hole is joined to the outline by a bridge, then ear clipping. */
function triangulateHoles(poly, holes) {
  let o = signedArea(poly) > 0 ? poly.slice() : poly.slice().reverse();
  const hs = holes
    .map((h) => (signedArea(h) < 0 ? h.slice() : h.slice().reverse()))
    .sort((a, b) => Math.max(...b.map((p) => p[0])) - Math.max(...a.map((p) => p[0])));
  const cross = (a, b, c, d) => {
    const s = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0;
  };
  for (const h of hs) {
    let best = null;
    const cand = [];
    for (let i = 0; i < o.length; i++)
      for (let j = 0; j < h.length; j++) cand.push([Math.hypot(o[i][0] - h[j][0], o[i][1] - h[j][1]), i, j]);
    cand.sort((a, b) => a[0] - b[0]);
    for (const [, i, j] of cand) {
      const a = o[i],
        b = h[j];
      if (![o, ...hs].some((g) => g.some((p, k) => cross(a, b, p, g[(k + 1) % g.length])))) {
        best = [i, j];
        break;
      }
    }
    if (!best) continue;
    const [i, j] = best;
    o = [...o.slice(0, i + 1), ...h.slice(j), ...h.slice(0, j + 1), ...o.slice(i)];
  }
  return triangulate(o).map((t) => t.map((i) => o[i]));
}
/** Triangles of a small polygon that is convex up to snapping errors and has vertices along its edges: best shaped ear first. */
function ears(P) {
  const L = P.map((_, i) => i),
    out = [],
    cr = (a, b, c) => (b[X] - a[X]) * (c[Z] - a[Z]) - (b[Z] - a[Z]) * (c[X] - a[X]);
  while (L.length > 2) {
    let best = -1,
      score = 0,
      flat = 0,
      least = Infinity;
    for (let i = 0, n = L.length; i < n; i++) {
      const a = P[L[(i + n - 1) % n]],
        b = P[L[i]],
        c = P[L[(i + 1) % n]],
        s = cr(a, b, c);
      if (Math.abs(s) < least) {
        least = Math.abs(s);
        flat = i;
      }
      if (s <= 1e-9) continue;
      const q =
        s /
        ((c[X] - a[X]) ** 2 +
          (c[Z] - a[Z]) ** 2 +
          (b[X] - a[X]) ** 2 +
          (b[Z] - a[Z]) ** 2 +
          (c[X] - b[X]) ** 2 +
          (c[Z] - b[Z]) ** 2);
      if (q <= score) continue;
      if (
        n > 3 &&
        L.some((k) => {
          const p = P[k];
          return p !== a && p !== b && p !== c && cr(a, b, p) >= -1e-9 && cr(b, c, p) >= -1e-9 && cr(c, a, p) >= -1e-9;
        })
      )
        continue;
      best = i;
      score = q;
    }
    const n = L.length,
      i = best < 0 ? flat : best;
    if (best >= 0) out.push([L[(i + n - 1) % n], L[i], L[(i + 1) % n]]);
    L.splice(i, 1);
  }
  return out;
}
/** Inserts vertices that lie on foreign edges and writes the final buffers. doubled = edges that two triangles run along in the same direction (an overlap). */
function weld(list, tol) {
  let places = 0,
    doubled = 0;
  const S = 32,
    V = new Map(),
    G = new Map(),
    key = (q) =>
      Math.abs(q[X]) < 32000 && Math.abs(q[Z]) < 32000 ? q[X] * SNAP * 33554432 + q[Z] * SNAP : q[X] + ',' + q[Z],
    put = (i, j, v) => {
      const k = cellKey(i, j),
        a = G.get(k);
      if (a) a.push(v);
      else G.set(k, [v]);
    };
  for (const o of list)
    for (const q of o.v) {
      const k = key(q);
      if (V.has(k)) continue;
      V.set(k, q);
      const a = Math.floor((q[X] - tol) / S),
        b = Math.floor((q[X] + tol) / S),
        c = Math.floor((q[Z] - tol) / S),
        d = Math.floor((q[Z] + tol) / S);
      for (let j = c; j <= d; j++)
        for (let i = a; i <= b; i++) if (Math.abs(i) < 32000 && Math.abs(j) < 32000) put(i, j, q);
    }
  const pos = [],
    flow = [],
    info = [],
    dir = [],
    idx = [],
    tri = [],
    shared = new Map(),
    place = new Map(),
    used = new Set(),
    runs = new Set(),
    spotOf = (q) => {
      const k = key(q),
        l = place.get(k) || [];
      let e = l.find((p) => Math.abs(p[0] - q[Y]) < 3);
      if (!e) {
        e = [q[Y], places++];
        l.push(e);
        if (l.length === 1) place.set(k, l);
      }
      return e[1];
    },
    run = (i, j) => {
      const k = i * 67108864 + j;
      if (runs.has(k)) doubled++;
      else runs.add(k);
    },
    emit = (q) => {
      pos.push(q[X], q[Y], q[Z]);
      flow.push(q[U], q[T], q[HW], q[FOAM]);
      info.push(q[SEA], q[LAKE], q[FLOW], q[B]);
      dir.push(q[VX], q[VZ], q[WALL]);
      return pos.length / 3 - 1;
    };
  // Vertices within `tol` of the segment a-b, in order. An edge that bends to pass through one of them can come close to another
  // vertex, so the pieces are examined again until nothing is left: then no vertex lies on a foreign edge and thin slivers vanish.
  const memo = new Map(),
    num = (q) => V.get(key(q)),
    chain = (a, b, depth) => {
      const ka = key(a),
        kb = key(b),
        sw = ka > kb,
        k = sw ? kb + '|' + ka : ka + '|' + kb;
      let c = memo.get(k);
      if (!c) {
        const p = sw ? b : a,
          q = sw ? a : b,
          h = depth < 8 ? onSegment(p, q) : [];
        c = [];
        let last = num(p);
        for (const v of [...h, num(q)]) {
          if (h.length) c.push(...chain(last, v, depth + 1));
          if (v !== num(q)) c.push(v);
          last = v;
        }
        memo.set(k, c);
      }
      return sw ? c.slice().reverse() : c;
    };
  function onSegment(a, b) {
    const dx = b[X] - a[X],
      dz = b[Z] - a[Z],
      l = Math.hypot(dx, dz),
      hit = [];
    if (l < tol) return [];
    const i0 = Math.floor((Math.min(a[X], b[X]) - tol) / S),
      i1 = Math.floor((Math.max(a[X], b[X]) + tol) / S);
    for (let c = Math.max(i0, -1000); c <= Math.min(i1, 1000); c++) {
      let z0 = Math.min(a[Z], b[Z]),
        z1 = Math.max(a[Z], b[Z]);
      if (Math.abs(dx) > 1) {
        const p = a[Z] + (dz * (c * S - tol - a[X])) / dx,
          q = a[Z] + (dz * ((c + 1) * S + tol - a[X])) / dx;
        z0 = Math.max(z0, Math.min(p, q) - 0.01);
        z1 = Math.min(z1, Math.max(p, q) + 0.01);
      }
      for (let e = Math.max(-1000, Math.floor((z0 - tol) / S)); e <= Math.min(1000, Math.floor((z1 + tol) / S)); e++)
        for (const v of G.get(cellKey(c, e)) || []) {
          const t = ((v[X] - a[X]) * dx + (v[Z] - a[Z]) * dz) / (l * l);
          if (
            t <= 0 ||
            t >= 1 ||
            Math.abs((v[X] - a[X]) * dz - (v[Z] - a[Z]) * dx) / l > tol ||
            (v[X] === a[X] && v[Z] === a[Z]) ||
            (v[X] === b[X] && v[Z] === b[Z])
          )
            continue;
          if (!hit.some((h) => h.v === v)) hit.push({ t, v });
        }
    }
    return hit.sort((p, q) => p.t - q.t).map((h) => h.v);
  }
  for (const o of list) {
    const P = [],
      same = (p, q) => p[X] === q[X] && p[Z] === q[Z];
    for (let i = 0; i < o.v.length; i++) {
      const a = o.v[i],
        b = o.v[(i + 1) % o.v.length],
        dx = b[X] - a[X],
        dz = b[Z] - a[Z],
        l2 = dx * dx + dz * dz || 1;
      P.push(a);
      for (const v of chain(a, b, 0)) {
        const q = mixV(a, b, clamp(((v[X] - a[X]) * dx + (v[Z] - a[Z]) * dz) / l2, 0, 1));
        q[X] = v[X];
        q[Z] = v[Z];
        if (Math.abs(v[Y] - q[Y]) < 3) {
          q[Y] = v[Y];
          q[B] = v[B];
        }
        P.push(q);
      }
    }
    for (let i = 0; P.length > 2 && i < P.length;) {
      const n = P.length,
        a = (i + 1) % n,
        b = (i + 2) % n;
      if (same(P[i], P[a])) P.splice(a, 1);
      else if (same(P[i], P[b])) {
        P.splice(Math.max(a, b), 1);
        P.splice(Math.min(a, b), 1);
        i = Math.max(0, i - 2);
      } else i++;
    } // spikes
    if (P.length < 3) continue;
    const id = P.map((q) => {
      const k = key(q),
        a = shared.get(k) || [];
      for (const e of a)
        if (e[0] === o.srf && Math.abs(e[1] - q[U]) < 0.01 && Math.abs(e[2] - q[T]) < 0.01) return e[3];
      const i = emit(q);
      a.push([o.srf, q[U], q[T], i]);
      if (a.length === 1) shared.set(k, a);
      return i;
    });
    const at = P.map(spotOf);
    for (const [a, b, c] of ears(P)) {
      // slivers of a few centimetres can collapse onto the same three points: keep one
      const [i, j, k] = [at[a], at[b], at[c]].sort((p, q) => p - q),
        t = i * 1048576 + j + ':' + k;
      if (i === j || j === k || used.has(t)) continue;
      used.add(t);
      run(at[a], at[b]);
      run(at[b], at[c]);
      run(at[c], at[a]);
      idx.push(id[a], id[c], id[b]);
      tri.push(o.srf);
    } // positive area in (x, z) is clockwise from above, hence the swap
  }
  return {
    doubled,
    pos: Float32Array.from(pos),
    flow: Float32Array.from(flow),
    info: Float32Array.from(info),
    dir: Float32Array.from(dir),
    idx: Uint32Array.from(idx),
    tri: Uint16Array.from(tri),
  };
}

/** Point queries on the finished water. */
export class WaterField {
  constructor(o) {
    Object.assign(this, o);
  }
  poly(x, z) {
    return this.grid.at(x, z);
  }
  isSea(x, z) {
    const i = Math.floor((x + this.half) / this.res),
      j = Math.floor((z + this.half) / this.res);
    return i < 0 || j < 0 || i >= this.m || j >= this.m || this.cell[j * this.m + i] === 1;
  }
  /** Surface height, or null where the plan has no water. The bank zone under the shore counts as water. */
  level(x, z) {
    const o = this.grid.at(x, z);
    return o ? sample(o.v, x, z)[Y] : this.isSea(x, z) ? this.sea0 : null;
  }
  /** Current in m/s, written to out: strongest in the middle of a river, none in lakes, a slow drift in the sea. */
  current(x, z, out) {
    out[0] = out[1] = 0;
    const o = this.grid.at(x, z);
    if (o) {
      const q = sample(o.v, x, z),
        f = q[HW] > 0 ? Math.max(0, 1.25 - 1.1 * (q[T] / q[HW]) ** 2) * (1 - 0.7 * q[SEA]) : 0;
      out[0] = q[VX] * f;
      out[1] = q[VZ] * f;
    } else if (this.isSea(x, z)) {
      out[0] = 0.08 * Math.sin(z * 0.0004 + 1);
      out[1] = 0.05 * Math.cos(x * 0.0005);
    }
    return out;
  }
  /** Id of the river, lake or 'sea' at a place, or null. */
  name(x, z) {
    const o = this.grid.at(x, z);
    return o ? this.surfaces[o.srf].id : this.isSea(x, z) ? 'sea' : null;
  }
}
