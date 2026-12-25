// Surfaces that lie on the drawn terrain. The terrain is a 10 m grid with every quad split from (i, j) to (i + 1, j + 1); a surface that is cut along
// the same lines and lifted by a constant stays exactly parallel to it, however thin the gap is.
const EPS = 1e-9;
/** Convex polygon q [[x, z]...] cut by the half plane a * x + b * z + c >= 0. */
export function half(q, a, b, c) {
  const o = [];
  for (let i = 0; i < q.length; i++) {
    const p = q[i],
      r = q[(i + 1) % q.length],
      u = a * p[0] + b * p[1] + c,
      v = a * r[0] + b * r[1] + c;
    if (u >= -EPS) o.push(p);
    if ((u > EPS && v < -EPS) || (u < -EPS && v > EPS)) {
      const t = u / (u - v);
      o.push([p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t]);
    }
  }
  return o;
}
const area2 = (q) => {
  let s = 0;
  for (let i = 1; i + 1 < q.length; i++)
    s += (q[i][0] - q[0][0]) * (q[i + 1][1] - q[0][1]) - (q[i][1] - q[0][1]) * (q[i + 1][0] - q[0][0]);
  return s;
};
/** Does the segment touch the rectangle? */
function touches(a, b, x0, z0, x1, z1) {
  let t0 = 0,
    t1 = 1;
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  for (const [p, d, lo, hi] of [
    [a[0], dx, x0, x1],
    [a[1], dz, z0, z1],
  ]) {
    if (Math.abs(d) < EPS) {
      if (p < lo || p > hi) return false;
      continue;
    }
    let u = (lo - p) / d,
      v = (hi - p) / d;
    if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u);
    t1 = Math.min(t1, v);
    if (t0 > t1) return false;
  }
  return true;
}

/** Points and triangles of a stored surface in world metres. */
export function open(P, X, Z) {
  const p = new Array(P.length / 2);
  for (let i = 0; i < p.length; i++) p[i] = [X + P[i * 2] / 100, Z + P[i * 2 + 1] / 100];
  return p;
}
/** Outline edges of a triangle list [[i, j]...], interior on the left of a positive outline. */
export function rim(p, T) {
  const m = new Map(),
    key = (i) => Math.round(p[i][0] * 100) * 65537 + Math.round(p[i][1] * 100);
  const E = [];
  for (let t = 0; t < T.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = T[t + k],
        b = T[t + ((k + 1) % 3)],
        u = key(a),
        v = key(b),
        r = `${v}|${u}`,
        o = m.get(r);
      if (o !== undefined) {
        E[o] = null;
        m.delete(r);
      } else {
        m.set(`${u}|${v}`, E.length);
        E.push([a, b]);
      }
    }
  return E.filter(Boolean);
}

/**
 * Draws a surface. H: { at(x, z) } terrain, p points, T triangles (positive), lift above the terrain, S: grid step (10, on lod 2: 20), skirt: depth below the terrain or null,
 * edge: colour of the skirt, open(a, b): true for outline edges without a skirt (borders between cells).
 */
export function drape(mb, H, p, T, lift, { S = 10, skirt = null, edge = null, border = null, E = null } = {}) {
  const vid = new Map(),
    hs = new Map(),
    corner = (i, j) => {
      const k = i * 100003 + j;
      let h = hs.get(k);
      if (h === undefined) hs.set(k, (h = H.at(i * S, j * S)));
      return h;
    };
  /** Height on the grid triangle a point belongs to. */
  const Y =
    S === 10
      ? (x, z) => H.at(x, z)
      : (x, z) => {
          const i = Math.floor(x / S),
            j = Math.floor(z / S),
            u = x / S - i,
            v = z / S - j,
            a = corner(i, j),
            c = corner(i + 1, j + 1);
          return u >= v
            ? a + (corner(i + 1, j) - a) * u + (c - corner(i + 1, j)) * v
            : a + (corner(i, j + 1) - a) * v + (c - corner(i, j + 1)) * u;
        };
  const V = (x, z) => {
      const k = Math.round(x * 200) * 4e7 + Math.round(z * 200);
      let i = vid.get(k);
      if (i === undefined) vid.set(k, (i = mb.v(x, Y(x, z) + lift, z, 0, 1, 0, x, z)));
      return i;
    },
    fan = (q) => {
      if (q.length < 3 || area2(q) < 1e-4) return;
      const n = q.map((e) => V(e[0], e[1]));
      for (let i = 1; i + 1 < n.length; i++)
        if (n[0] !== n[i] && n[i] !== n[i + 1] && n[0] !== n[i + 1]) mb.i3(n[0], n[i + 1], n[i]);
    };
  const edges = E || rim(p, T),
    cut = new Set(),
    K = (i, j) => i * 100003 + j,
    big = T.length > 3;
  if (big)
    for (const [a, b] of edges) {
      const A = p[a],
        B = p[b],
        i0 = Math.floor(Math.min(A[0], B[0]) / S - 1e-6),
        i1 = Math.floor(Math.max(A[0], B[0]) / S + 1e-6),
        j0 = Math.floor(Math.min(A[1], B[1]) / S - 1e-6),
        j1 = Math.floor(Math.max(A[1], B[1]) / S + 1e-6);
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++)
          if (touches(A, B, i * S - 1e-6, j * S - 1e-6, (i + 1) * S + 1e-6, (j + 1) * S + 1e-6)) cut.add(K(i, j));
    }
  const full = new Set();
  for (let t = 0; t < T.length; t += 3) {
    const q = [p[T[t]], p[T[t + 1]], p[T[t + 2]]],
      i0 = Math.floor(Math.min(q[0][0], q[1][0], q[2][0]) / S + 1e-7),
      i1 = Math.floor(Math.max(q[0][0], q[1][0], q[2][0]) / S - 1e-7),
      j0 = Math.floor(Math.min(q[0][1], q[1][1], q[2][1]) / S + 1e-7),
      j1 = Math.floor(Math.max(q[0][1], q[1][1], q[2][1]) / S - 1e-7);
    for (let i = i0; i <= i1; i++) {
      let col = i0 === i1 ? q : half(half(q, 1, 0, -i * S), -1, 0, (i + 1) * S);
      if (col.length < 3) continue;
      for (let j = j0; j <= j1; j++) {
        const k = K(i, j);
        if (big && !cut.has(k)) {
          if (full.has(k)) continue;
          const c = half(half(col, 0, 1, -j * S), 0, -1, (j + 1) * S);
          if (area2(c) > 1e-3) {
            full.add(k);
            const x = i * S,
              z = j * S;
            fan([
              [x, z],
              [x + S, z],
              [x + S, z + S],
            ]);
            fan([
              [x, z],
              [x + S, z + S],
              [x, z + S],
            ]);
          }
          continue;
        }
        const c = j0 === j1 ? col : half(half(col, 0, 1, -j * S), 0, -1, (j + 1) * S);
        if (c.length < 3) continue;
        const d = j * S - i * S;
        fan(half(c, 1, -1, d));
        fan(half(c, -1, 1, -d));
      }
    }
  }
  if (skirt === null) return;
  if (edge !== null) mb.color(edge);
  const side = (a, b) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.012) return;
    const nx = (b[1] - a[1]) / l,
      nz = -(b[0] - a[0]) / l,
      ya = Y(a[0], a[1]),
      yb = Y(b[0], b[1]),
      u = a[0] + a[1],
      q = [
        [b, yb - skirt],
        [a, ya - skirt],
        [a, ya + lift],
        [b, yb + lift],
      ].map(([e, y], i) => mb.v(e[0], y, e[1], nx, 0.35, nz, i === 0 || i === 3 ? u + l : u, y));
    mb.i3(q[0], q[1], q[2]);
    mb.i3(q[0], q[2], q[3]);
  };
  for (const [a, b] of edges) {
    const A = p[a],
      B = p[b];
    if (border && border(A, B)) continue;
    for (const [u, v] of chop(A, B, S)) side(u, v);
  }
}
/** Segment cut where it crosses the lines of the grid. */
export function chop(A, B, S = 10) {
  const t = [0, 1],
    dx = B[0] - A[0],
    dz = B[1] - A[1];
  for (const [p, d] of [
    [A[0], dx],
    [A[1], dz],
    [A[0] - A[1], dx - dz],
  ]) {
    if (Math.abs(d) < 1e-6) continue;
    const lo = Math.ceil(Math.min(p, p + d) / S),
      hi = Math.floor(Math.max(p, p + d) / S);
    for (let k = lo; k <= hi; k++) {
      const u = (k * S - p) / d;
      if (u > 1e-4 && u < 1 - 1e-4) t.push(u);
    }
  }
  t.sort((a, b) => a - b);
  const o = [];
  for (let i = 1; i < t.length; i++) {
    if (t[i] - t[i - 1] < 1e-4) continue;
    o.push([
      [A[0] + dx * t[i - 1], A[1] + dz * t[i - 1]],
      [A[0] + dx * t[i], A[1] + dz * t[i]],
    ]);
  }
  return o;
}
/** Looks up how high the topmost surface of a cell lies above the terrain. */
export class Tops {
  constructor() {
    this.g = new Map();
  }
  add(p, T, lift) {
    for (let t = 0; t < T.length; t += 3) {
      const a = p[T[t]],
        b = p[T[t + 1]],
        c = p[T[t + 2]],
        e = [a, b, c, lift];
      for (let i = Math.floor(Math.min(a[0], b[0], c[0]) / 8); i <= Math.floor(Math.max(a[0], b[0], c[0]) / 8); i++)
        for (let j = Math.floor(Math.min(a[1], b[1], c[1]) / 8); j <= Math.floor(Math.max(a[1], b[1], c[1]) / 8); j++) {
          const k = i * 100003 + j,
            l = this.g.get(k);
          if (l) l.push(e);
          else this.g.set(k, [e]);
        }
    }
  }
  at(x, z) {
    let m = 0;
    for (const [a, b, c, l] of this.g.get(Math.floor(x / 8) * 100003 + Math.floor(z / 8)) || []) {
      if (l <= m) continue;
      const s = (p, q) => (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]);
      if (s(a, b) > -1e-3 && s(b, c) > -1e-3 && s(c, a) > -1e-3) m = l;
    }
    return m;
  }
}
