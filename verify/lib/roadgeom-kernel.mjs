// Worker of roadgeom.mjs. Exact areas: a quad of a ribbon is convex, so any junction outline can be clipped against it; two junctions are compared triangle by triangle.
import { triangulate } from '../../core/geo.js';
const { min, max, abs, floor } = Math,
  CELL = 40,
  GAP = 4.5; // GAP: roads further apart in height pass over each other (free heights are checked elsewhere, this is the least one for cars, roads.json clearance_road_m.min)
let S;
export function init(s) {
  S = s;
}
/** clips polygon p (flat x, z) by the convex polygon q (any winding) */
function clip(p, q) {
  let A = 0;
  const m = q.length / 2;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    A += q[i * 2] * q[j * 2 + 1] - q[j * 2] * q[i * 2 + 1];
  }
  const sg = A < 0 ? -1 : 1;
  let o = p;
  for (let i = 0; i < m && o.length; i++) {
    const j = (i + 1) % m,
      ax = q[i * 2],
      az = q[i * 2 + 1],
      dx = (q[j * 2] - ax) * sg,
      dz = (q[j * 2 + 1] - az) * sg,
      r = [],
      n = o.length / 2;
    let px = o[n * 2 - 2],
      pz = o[n * 2 - 1],
      pd = dx * (pz - az) - dz * (px - ax);
    for (let k = 0; k < n; k++) {
      const x = o[k * 2],
        z = o[k * 2 + 1],
        d = dx * (z - az) - dz * (x - ax);
      if (d >= 0 !== pd >= 0) {
        const t = pd / (pd - d);
        r.push(px + (x - px) * t, pz + (z - pz) * t);
      }
      if (d >= 0) r.push(x, z);
      px = x;
      pz = z;
      pd = d;
    }
    o = r;
  }
  return o;
}
function measure(p) {
  let A = 0,
    X = 0,
    Z = 0;
  const n = p.length / 2;
  if (n < 3) return [0, 0, 0];
  const ox = p[0],
    oz = p[1];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      a = p[i * 2] - ox,
      b = p[i * 2 + 1] - oz,
      c = p[j * 2] - ox,
      d = p[j * 2 + 1] - oz,
      k = a * d - c * b;
    A += k;
    X += (a + c) * k;
    Z += (b + d) * k;
  }
  return abs(A) < 1e-9 ? [0, ox, oz] : [abs(A) / 2, ox + X / (3 * A), oz + Z / (3 * A)];
}
const box = (p) => {
  let a = Infinity,
    b = Infinity,
    c = -Infinity,
    d = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    a = min(a, p[i]);
    b = min(b, p[i + 1]);
    c = max(c, p[i]);
    d = max(d, p[i + 1]);
  }
  return [a, b, c, d];
};
export function job({ x0, x1, first, last }) {
  const { off, P, hw, ends, no, Q, co, C, ny } = S,
    nE = off.length - 1,
    nN = no.length - 1,
    I = [],
    M = 90;
  if (first) x0 = -1e9;
  if (last) x1 = 1e9;
  for (let e = 0; e < nE; e++)
    for (let i = off[e]; i + 1 < off[e + 1]; i++) {
      const a = i * 5,
        b = a + 5;
      if (max(P[a], P[b]) < x0 - M || min(P[a], P[b]) > x1 + M) continue;
      const L = hw[e * 4 + 1],
        R = hw[e * 4 + 2],
        q = quad(a, L, R),
        B = box(q);
      if (B[2] < x0 || B[0] > x1) continue;
      I.push({ o: e, i, q, B, h: hw[e * 4], c: null });
    }
  for (let n = 0; n < nN; n++) {
    if (no[n + 1] === no[n]) continue;
    const q = Q.subarray(no[n] * 2, no[n + 1] * 2);
    if (q[0] < x0 - M || q[0] > x1 + M) continue;
    const B = box(q);
    if (B[2] < x0 || B[0] > x1) continue;
    I.push({ o: nE + n, i: -1, q: Array.from(q), B, c: null });
  }
  function quad(a, L, R) {
    const b = a + 5;
    return [
      P[a] + P[a + 3] * L,
      P[a + 1] + P[a + 4] * L,
      P[b] + P[b + 3] * L,
      P[b + 1] + P[b + 4] * L,
      P[b] - P[b + 3] * R,
      P[b + 1] - P[b + 4] * R,
      P[a] - P[a + 3] * R,
      P[a + 1] - P[a + 4] * R,
    ];
  }
  const core = (v) =>
      (v.c ||= v.o < nE ? quad(v.i * 5, v.h, v.h) : Array.from(C.subarray(co[v.o - nE] * 2, co[v.o - nE + 1] * 2))),
    tri = (v, p, key) =>
      (v[key] ||= triangulate(Array.from({ length: p.length / 2 }, (_, i) => [p[i * 2], p[i * 2 + 1]])).map((t) => {
        const o = [];
        for (const k of t) o.push(p[k * 2], p[k * 2 + 1]);
        return o;
      }));
  const yAt = (v, x, z) => {
    if (v.o >= nE) return ny[v.o - nE];
    const a = v.i * 5,
      b = a + 5,
      dx = P[b] - P[a],
      dz = P[b + 1] - P[a + 1],
      t = max(0, min(1, ((x - P[a]) * dx + (z - P[a + 1]) * dz) / (dx * dx + dz * dz || 1)));
    return P[a + 2] + (P[b + 2] - P[a + 2]) * t;
  };
  const lap = (u, v, inner) => {
    const p = inner ? core(u) : u.q,
      q = inner ? core(v) : v.q;
    if (v.o < nE) return measure(clip(p, q));
    if (u.o < nE) return measure(clip(q, p));
    let A = 0,
      X = 0,
      Z = 0;
    for (const t of tri(v, q, inner ? 't1' : 't0')) {
      if (measure(t)[0] < 1e-4) continue;
      const m = measure(clip(p, t));
      A += m[0];
      X += m[1] * m[0];
      Z += m[2] * m[0];
    }
    return [A, A ? X / A : 0, A ? Z / A : 0];
  };
  const G = new Map(),
    out = [];
  I.forEach((v, k) => {
    for (let i = floor(max(v.B[0], x0) / CELL); i <= floor(min(v.B[2], x1) / CELL); i++)
      for (let j = floor(v.B[1] / CELL); j <= floor(v.B[3] / CELL); j++) {
        const c = i * 4096 + j;
        let l = G.get(c);
        if (!l) G.set(c, (l = []));
        l.push(k);
      }
  });
  for (const [c, l] of G)
    for (let a = 0; a < l.length; a++)
      for (let b = a + 1; b < l.length; b++) {
        let u = I[l[a]],
          v = I[l[b]];
        if (u.o === v.o) continue;
        const U = u.B,
          V = v.B;
        if (U[0] >= V[2] || V[0] >= U[2] || U[1] >= V[3] || V[1] >= U[3]) continue;
        const x = max(U[0], V[0]),
          z = max(U[1], V[1]);
        if (x < x0 || x >= x1 || floor(x / CELL) * 4096 + floor(z / CELL) !== c) continue;
        if (u.o > v.o) [u, v] = [v, u];
        // the first straight piece of a ribbon begins at the end line of its own junction, the next ribbon at a plain joint shares its end line
        if (v.o >= nE && u.o < nE) {
          const n = v.o - nE,
            e = u.o;
          if ((ends[e * 2] === n && u.i === off[e]) || (ends[e * 2 + 1] === n && u.i === off[e + 1] - 2)) continue;
        }
        const r = lap(u, v, false);
        if (r[0] < 0.01) continue;
        const dy = yAt(u, r[1], r[2]) - yAt(v, r[1], r[2]);
        if (abs(dy) > GAP) continue;
        const m = lap(u, v, true);
        out.push(u.o, v.o, r[0], m[0], r[1], r[2], dy);
      }
  return Float64Array.from(out);
}
