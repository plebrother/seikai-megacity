// Ground of a block (the land between streets): a polygon whose border follows the streets, filled by a fixed triangulation.
// The generator grades the terrain and sets lots on exactly the surface that src/layers/blocks.js draws. Shared by both, so do not change one side only.
// Item: { x, z, k: kind, p: [dx, dz, y, ...] } in whole centimetres; dx, dz relative to (x, z), y absolute. Holes are joined to the outline by slits.
import { signedArea } from './geo.js';

/** Ear clipping that takes the shortest cut first. P: simple polygon with positive area (slits allowed), Y: heights. Returns flat index triples.
 *  Points along a straight border are kept for triangles that reach into the block: three of them in one triangle would stand upright. */
export function earTin(P, Y = null) {
  const n = P.length,
    prev = new Int32Array(n),
    next = new Int32Array(n),
    cost = new Float64Array(n),
    T = [];
  if (n < 3) return T;
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
    same = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 1e-9;
  /** Height of b above the straight line from a to c. */
  const dev = (a, b, c) => {
    if (!Y) return 0;
    const la = Math.hypot(P[b][0] - P[a][0], P[b][1] - P[a][1]),
      lc = Math.hypot(P[c][0] - P[b][0], P[c][1] - P[b][1]);
    return Math.abs(Y[b] - Y[a] - ((Y[c] - Y[a]) * la) / (la + lc || 1));
  };
  for (let i = 0; i < n; i++) {
    prev[i] = (i + n - 1) % n;
    next[i] = (i + 1) % n;
  }
  const rate = (i) => {
    const a = P[prev[i]],
      b = P[i],
      c = P[next[i]],
      k = cr(a, b, c);
    if (k <= 1e-9) return k > -1e-9 ? (dev(prev[i], i, next[i]) < 0.006 ? -1 : 1e9) : Infinity; // flat corner without a change of slope: drop at once
    for (let j = next[next[i]]; j !== prev[i]; j = next[j]) {
      const q = P[j];
      if (
        cr(a, b, q) >= -1e-9 &&
        cr(b, c, q) >= -1e-9 &&
        cr(c, a, q) >= -1e-9 &&
        !same(q, a) &&
        !same(q, b) &&
        !same(q, c)
      )
        return Infinity;
    }
    const l = (a[0] - c[0]) ** 2 + (a[1] - c[1]) ** 2,
      f = k / (l + 1e-6);
    return f < 0.06 && dev(prev[i], i, next[i]) > 0.004 ? l + 1e8 * (1 - f / 0.06) : l;
  };
  let left = n,
    at = 0;
  for (let i = 0; i < n; i++) cost[i] = rate(i);
  while (left > 3) {
    let b = -1,
      m = Infinity,
      i = at;
    for (let k = 0; k < left; k++, i = next[i])
      if (cost[i] < m) {
        m = cost[i];
        b = i;
      }
    if (b < 0) {
      i = at;
      for (let k = 0; k < left; k++, i = next[i]) {
        cost[i] = rate(i);
        if (cost[i] < m) {
          m = cost[i];
          b = i;
        }
      }
      if (b < 0) {
        let w = -Infinity;
        i = at;
        for (let k = 0; k < left; k++, i = next[i]) {
          const c = cr(P[prev[i]], P[i], P[next[i]]);
          if (c > w) {
            w = c;
            b = i;
          }
        }
      }
    } // crossing input: take the most convex corner
    if (cost[b] !== -1 && cost[b] !== 1e9) T.push(prev[b], b, next[b]);
    const p = prev[b],
      q = next[b];
    next[p] = q;
    prev[q] = p;
    at = p;
    left--;
    cost[p] = rate(p);
    cost[q] = rate(q);
  }
  if (cr(P[prev[at]], P[at], P[next[at]]) > 1e-9) T.push(prev[at], at, next[at]);
  return flips(P, T);
}
/** Swaps diagonals until every triangle is as round as it can be (Delaunay inside the outline): no needles along straight borders. */
function flips(P, T) {
  const m = T.length / 3;
  if (m < 2) return T;
  const n = P.length,
    E = new Map(),
    key = (a, b) => (a < b ? a * n + b : b * n + a),
    cr = (a, b, c) => (P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[b][1] - P[a][1]) * (P[c][0] - P[a][0]);
  const add = (t) => {
      for (let k = 0; k < 3; k++) {
        const q = key(T[t * 3 + k], T[t * 3 + ((k + 1) % 3)]),
          e = E.get(q);
        if (!e) E.set(q, [t]);
        else if (!e.includes(t)) e.push(t);
      }
    },
    del = (t) => {
      for (let k = 0; k < 3; k++) {
        const e = E.get(key(T[t * 3 + k], T[t * 3 + ((k + 1) % 3)])),
          i = e ? e.indexOf(t) : -1;
        if (i >= 0) e.splice(i, 1);
      }
    };
  for (let t = 0; t < m; t++) add(t);
  const Q = [...E.keys()].filter((k) => E.get(k).length === 2);
  let left = m * 24;
  while (Q.length && left-- > 0) {
    const q = Q.pop(),
      e = E.get(q);
    if (!e || e.length !== 2) continue;
    const [t, u] = e,
      k = [0, 1, 2].find((i) => key(T[t * 3 + i], T[t * 3 + ((i + 1) % 3)]) === q),
      a = T[t * 3 + k],
      b = T[t * 3 + ((k + 1) % 3)],
      c = T[t * 3 + ((k + 2) % 3)],
      d = T[u * 3] + T[u * 3 + 1] + T[u * 3 + 2] - a - b;
    if (c === d || cr(c, a, d) <= 1e-7 || cr(d, b, c) <= 1e-7) continue;
    const ax = P[a][0] - P[d][0],
      ay = P[a][1] - P[d][1],
      bx = P[b][0] - P[d][0],
      by = P[b][1] - P[d][1],
      cx = P[c][0] - P[d][0],
      cy = P[c][1] - P[d][1],
      A = ax * ax + ay * ay,
      B = bx * bx + by * by,
      C = cx * cx + cy * cy,
      det = ax * (by * C - B * cy) - ay * (bx * C - B * cx) + A * (bx * cy - by * cx);
    if (det <= 1e-6 * (A + B + C)) continue;
    del(t);
    del(u);
    T[t * 3] = c;
    T[t * 3 + 1] = a;
    T[t * 3 + 2] = d;
    T[u * 3] = d;
    T[u * 3 + 1] = b;
    T[u * 3 + 2] = c;
    add(t);
    add(u);
    for (const [x, y] of [
      [c, a],
      [a, d],
      [d, b],
      [b, c],
    ])
      Q.push(key(x, y));
  }
  return T;
}
/** Joins hole rings ([x, z, y], negative area) to the outline by slits, so that one simple polygon remains. */
export function bridge(ring, holes) {
  let R = ring.slice();
  const left = holes.slice(),
    hit = (a, b, c, d) => {
      const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]),
        s = o(a, b, c),
        t = o(a, b, d),
        u = o(c, d, a),
        v = o(c, d, b);
      return s * t < 0 && u * v < 0;
    };
  while (left.length) {
    let best = null;
    left.forEach((h, k) => {
      for (let i = 0; i < h.length; i++)
        for (let j = 0; j < R.length; j++) {
          const d = (h[i][0] - R[j][0]) ** 2 + (h[i][1] - R[j][1]) ** 2;
          if (best && d >= best.d) continue;
          if ([R, ...left].some((q) => q.some((a, m) => hit(h[i], R[j], a, q[(m + 1) % q.length])))) continue;
          best = { d, k, i, j };
        }
    });
    if (!best) break;
    const h = left.splice(best.k, 1)[0],
      w = [...h.slice(best.i), ...h.slice(0, best.i + 1)];
    R = [...R.slice(0, best.j + 1), ...w, ...R.slice(best.j)];
  }
  return R;
}
/** Makes a ring of whole centimetres simple: no double points, no spikes, no small loops (rounding and very sharp street corners cause them). p: [[x, z, y]...] */
export function tidy(p) {
  const same = (a, b) => a[0] === b[0] && a[1] === b[1],
    cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let round = 0; round < 60; round++) {
    for (let i = 0; i < p.length && p.length > 3;) {
      const n = p.length,
        a = p[(i + n - 1) % n],
        b = p[i],
        c = p[(i + 1) % n],
        ux = b[0] - a[0],
        uz = b[1] - a[1],
        vx = c[0] - b[0],
        vz = c[1] - b[1];
      if (
        same(a, b) ||
        (ux * vx + uz * vz < 0 &&
          Math.abs(ux * vz - uz * vx) <= 1.5 * Math.max(Math.hypot(ux, uz), Math.hypot(vx, vz)) &&
          !(same(a, c) && slit(p, i)))
      ) {
        p.splice(i, 1);
        i = Math.max(0, i - 2);
      } else i++;
    }
    const n = p.length;
    let hit = null;
    for (let i = 0; i < n && !hit; i++) {
      const a = p[i],
        b = p[(i + 1) % n],
        x0 = Math.min(a[0], b[0]),
        x1 = Math.max(a[0], b[0]),
        z0 = Math.min(a[1], b[1]),
        z1 = Math.max(a[1], b[1]);
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        const c = p[j],
          d = p[(j + 1) % n];
        if (
          Math.max(c[0], d[0]) < x0 ||
          Math.min(c[0], d[0]) > x1 ||
          Math.max(c[1], d[1]) < z0 ||
          Math.min(c[1], d[1]) > z1
        )
          continue;
        const s = cr(a, b, c),
          t = cr(a, b, d),
          u = cr(c, d, a),
          v = cr(c, d, b);
        if (((s > 0 && t < 0) || (s < 0 && t > 0)) && ((u > 0 && v < 0) || (u < 0 && v > 0))) {
          hit = [i, j, s / (s - t)];
          break;
        }
      }
    }
    if (!hit) return p;
    const [i, j, f] = hit,
      c = p[j],
      d = p[(j + 1) % n],
      X = [
        Math.round(c[0] + (d[0] - c[0]) * f),
        Math.round(c[1] + (d[1] - c[1]) * f),
        Math.round(c[2] + (d[2] - c[2]) * f),
      ],
      inner = p.slice(i + 1, j + 1),
      outer = [...p.slice(j + 1), ...p.slice(0, i + 1)],
      ar = (q) => {
        let s = 0;
        const r = [X, ...q];
        for (let k = 0; k < r.length; k++) {
          const m = r[(k + 1) % r.length];
          s += r[k][0] * m[1] - m[0] * r[k][1];
        }
        return s;
      };
    p = ar(inner) > ar(outer) ? [X, ...inner] : [X, ...outer];
  }
  return p;
}
/** Is point i the end of a slit that joins a hole (the walk goes there and back on purpose)? */
const slit = (p, i) => {
  const n = p.length;
  for (let k = 0; k < n; k++) if (k !== i && p[k][0] === p[i][0] && p[k][1] === p[i][1]) return true;
  return false;
};
/** ring: [[x, z, y]...] positive area, holes negative. Returns the item without kind. */
export function packGround(ring, holes = []) {
  let x0 = 0,
    z0 = 0;
  for (const p of ring) {
    x0 += p[0];
    z0 += p[1];
  }
  const x = Math.round(x0 / ring.length),
    z = Math.round(z0 / ring.length),
    cm = (r) =>
      tidy(r.map((q) => [Math.round((q[0] - x) * 100), Math.round((q[1] - z) * 100), Math.round(q[2] * 100)])),
    R = cm(ring),
    H = holes.map(cm).filter((h) => h.length > 2);
  return { x, z, p: (H.length ? bridge(R, H) : R).flat() };
}
/** World coordinates and triangles of an item: { P: [[x, z]...], Y, T }. */
export function openGround(it) {
  const n = it.p.length / 3,
    P = new Array(n),
    Y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    P[i] = [it.p[i * 3] / 100, it.p[i * 3 + 1] / 100];
    Y[i] = it.p[i * 3 + 2] / 100;
  }
  const T = earTin(P, Y);
  for (const q of P) {
    q[0] += it.x;
    q[1] += it.z;
  }
  return { P, Y, T };
}
/** Do the triangles fail to cover the outline exactly (outline crosses itself)? */
export function groundFault({ P, T }) {
  let s = 0;
  for (let i = 0; i < T.length; i += 3) {
    const a = P[T[i]],
      b = P[T[i + 1]],
      c = P[T[i + 2]];
    s += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
  }
  const A = signedArea(P);
  return Math.abs(s - A) > 0.03 + A * 1e-4;
}
/** Height of the surface at a point, NaN outside. */
export function groundAt(G, x, z) {
  const { P, Y, T } = G;
  for (let t = 0; t < T.length; t += 3) {
    const a = P[T[t]],
      b = P[T[t + 1]],
      c = P[T[t + 2]],
      d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
      u = ((b[0] - x) * (c[1] - z) - (b[1] - z) * (c[0] - x)) / d,
      v = ((c[0] - x) * (a[1] - z) - (c[1] - z) * (a[0] - x)) / d,
      w = 1 - u - v;
    if (u >= -1e-7 && v >= -1e-7 && w >= -1e-7) return u * Y[T[t]] + v * Y[T[t + 1]] + w * Y[T[t + 2]];
  }
  return NaN;
}
/** Lowest and highest place of the surface inside a convex polygon (lot corners, positive area). */
export function groundRange(G, C) {
  const { P, Y, T } = G;
  let lo = Infinity,
    hi = -Infinity;
  for (let t = 0; t < T.length; t += 3) {
    let q = [0, 1, 2].map((k) => {
      const i = T[t + k];
      return [P[i][0], P[i][1], Y[i]];
    });
    for (let i = 0; i < C.length && q.length; i++) {
      const a = C[i],
        b = C[(i + 1) % C.length],
        s = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]),
        o = [];
      q.forEach((p, k) => {
        const r = q[(k + 1) % q.length],
          u = s(p),
          v = s(r);
        if (u >= 0) o.push(p);
        if (u >= 0 !== v >= 0) {
          const f = u / (u - v);
          o.push([p[0] + (r[0] - p[0]) * f, p[1] + (r[1] - p[1]) * f, p[2] + (r[2] - p[2]) * f]);
        }
      });
      q = o;
    }
    for (const p of q) {
      if (p[2] < lo) lo = p[2];
      if (p[2] > hi) hi = p[2];
    }
  }
  return [lo, hi];
}
