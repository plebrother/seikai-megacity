// Polygon booleans and insets by exact arrangement and winding numbers. Works for any input: self cutting, touching, nested.
// Polygons are [[x,z],...] without a repeated last point; positive signedArea = interior on the left in (x,z).
import { signedArea, area, inPoly, insetSides, dist2, bbox } from './geo.js';

const hash = (x, z, k) => {
  const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s) - 0.5;
};

/** Boundary of the region { inside(w) } where w[s] is the winding number of the loops of set s.
 *  loops: [{ pts, set = 0, src? }], src(i) or src[i] labels the segment pts[i] -> pts[i+1].
 *  Returns [{ poly, src, holes: [poly], holeSrc: [labels] }]; poly has positive area, holes negative. Parts below minArea and holes below minHole are left out. */
export function region(
  loops,
  inside,
  { minArea = 1, minHole = Math.min(minArea, 30), tidy = 0.004, jitter = 1e-5 } = {},
) {
  let sets = 1;
  for (const l of loops) sets = Math.max(sets, (l.set || 0) + 1);
  // segments in general position: every loop is moved by a hair of its own, every vertex too
  const X = [],
    Z = [],
    S = []; // S: a, b, set, label
  loops.forEach((l, li) => {
    const p = l.pts,
      n = p.length,
      lab = typeof l.src === 'function' ? l.src : l.src ? (i) => l.src[i] : (i) => i,
      v = [];
    const ox = jitter * 7 * (((li * 0.618) % 1) - 0.37),
      oz = jitter * 7 * (((li * 0.414) % 1) - 0.61);
    for (let i = 0; i < n; i++) {
      const [x, z] = p[i];
      v.push(X.length);
      X.push(x + ox + jitter * hash(x, z, li * 31 + i));
      Z.push(z + oz + jitter * hash(z, x, li * 17 + i * 3 + 1));
    }
    for (let i = 0; i < n; i++) {
      const a = v[i],
        b = v[(i + 1) % n];
      if (Math.abs(X[a] - X[b]) + Math.abs(Z[a] - Z[b]) > 0)
        S.push([
          a,
          b,
          l.set || 0,
          lab(i),
          Math.min(X[a], X[b]),
          Math.max(X[a], X[b]),
          Math.min(Z[a], Z[b]),
          Math.max(Z[a], Z[b]),
        ]);
    }
  });
  const m = S.length;
  if (m < 3) return [];
  const cuts = S.map(() => []),
    ord = S.map((_, i) => i).sort((a, b) => S[a][4] - S[b][4]);
  for (let i = 0; i < m; i++) {
    const s = S[ord[i]];
    for (let j = i + 1; j < m; j++) {
      const t = S[ord[j]];
      if (t[4] > s[5]) break;
      if (t[6] > s[7] || t[7] < s[6] || s[0] === t[1] || s[1] === t[0] || s[0] === t[0] || s[1] === t[1]) continue;
      const rx = X[s[1]] - X[s[0]],
        rz = Z[s[1]] - Z[s[0]],
        qx = X[t[1]] - X[t[0]],
        qz = Z[t[1]] - Z[t[0]],
        d = rx * qz - rz * qx;
      if (d === 0) continue;
      const wx = X[t[0]] - X[s[0]],
        wz = Z[t[0]] - Z[s[0]],
        u = (wx * qz - wz * qx) / d,
        v = (wx * rz - wz * rx) / d;
      if (u <= 0 || u >= 1 || v <= 0 || v >= 1) continue;
      const id = X.length;
      X.push(X[s[0]] + rx * u);
      Z.push(Z[s[0]] + rz * u);
      cuts[ord[i]].push([u, id]);
      cuts[ord[j]].push([v, id]);
    }
  }
  // which segments a horizontal ray can meet: sorted by z range in buckets
  let z0 = Infinity,
    z1 = -Infinity;
  for (const s of S) {
    z0 = Math.min(z0, s[6]);
    z1 = Math.max(z1, s[7]);
  }
  const nb = Math.max(1, Math.min(2000, m >> 1)),
    bh = (z1 - z0) / nb || 1,
    B = Array.from({ length: nb }, () => []);
  S.forEach((s, i) => {
    for (
      let b = Math.max(0, Math.floor((s[6] - z0) / bh)), e = Math.min(nb - 1, Math.floor((s[7] - z0) / bh));
      b <= e;
      b++
    )
      B[b].push(i);
  });
  const w = new Int32Array(sets),
    out = new Map(),
    inn = new Map();
  let kept = 0;
  const keep = (a, b, lab) => {
    const e = { a, b, lab, used: false };
    kept++;
    if (!out.has(a)) out.set(a, []);
    out.get(a).push(e);
    inn.set(b, (inn.get(b) || 0) + 1);
  };
  for (let i = 0; i < m; i++) {
    const s = S[i],
      c = cuts[i].sort((a, b) => a[0] - b[0]);
    let a = s[0];
    for (let k = 0; k <= c.length; k++) {
      const b = k < c.length ? c[k][1] : s[1],
        mx = (X[a] + X[b]) / 2,
        mz = (Z[a] + Z[b]) / 2;
      w.fill(0);
      for (const j of B[Math.max(0, Math.min(nb - 1, Math.floor((mz - z0) / bh)))]) {
        if (j === i) continue;
        const t = S[j];
        if (t[6] > mz || t[7] < mz) continue;
        const ax = X[t[0]],
          az = Z[t[0]],
          bx = X[t[1]],
          bz = Z[t[1]],
          cr = (bx - ax) * (mz - az) - (mx - ax) * (bz - az);
        if (az <= mz) {
          if (bz > mz && cr > 0) w[t[2]]++;
        } else if (bz <= mz && cr < 0) w[t[2]]--;
      }
      const up = Z[s[1]] > Z[s[0]];
      if (up) w[s[2]]++;
      const L = !!inside(w);
      w[s[2]]--;
      const R = !!inside(w);
      if (L !== R) {
        if (L) keep(a, b, s[3]);
        else keep(b, a, s[3]);
      }
      a = b;
    }
  }
  if (!kept) return [];
  // link the kept edges, always taking the sharpest left turn so that parts touching in a point stay apart
  const outer = [],
    inner = [];
  for (const list of out.values())
    for (const e0 of list) {
      if (e0.used) continue;
      const pts = [],
        src = [];
      let e = e0,
        ok = false;
      for (let g = 0; g <= kept; g++) {
        e.used = true;
        pts.push([X[e.a], Z[e.a]]);
        src.push(e.lab);
        if (e.b === e0.a) {
          ok = true;
          break;
        }
        const o = out.get(e.b);
        let best = null,
          ba = -9;
        const ix = X[e.b] - X[e.a],
          iz = Z[e.b] - Z[e.a];
        if (o)
          for (const q of o) {
            if (q.used) continue;
            const dx = X[q.b] - X[q.a],
              dz = Z[q.b] - Z[q.a],
              t = Math.atan2(ix * dz - iz * dx, ix * dx + iz * dz);
            if (t > ba) {
              ba = t;
              best = q;
            }
          }
        if (!best) break;
        e = best;
      }
      if (!ok || pts.length < 3) continue;
      clean(pts, src, tidy);
      if (pts.length < 3) continue;
      const A = signedArea(pts);
      if (A >= minArea) outer.push({ poly: pts, src, holes: [], holeSrc: [], A, b: bbox(pts) });
      else if (A <= -minHole) inner.push([pts, src]);
    }
  for (const [h, hs] of inner) {
    let best = null;
    for (const o of outer) {
      if (h[0][0] < o.b.x0 - 1e-3 || h[0][0] > o.b.x1 + 1e-3 || h[0][1] < o.b.z0 - 1e-3 || h[0][1] > o.b.z1 + 1e-3)
        continue;
      const c = h.reduce((n, p) => n + (inPoly(o.poly, p[0], p[1]) ? 1 : -1), 0);
      if (c > 0 && (!best || o.A < best.A)) best = o;
    }
    if (best) {
      best.holes.push(h);
      best.holeSrc.push(hs);
    }
  }
  return outer.map(({ poly, src, holes, holeSrc }) => ({ poly, src, holes, holeSrc }));
}
/** Removes points closer than tol to their neighbour and points on a straight line between edges of the same label. */
function clean(p, src, tol) {
  for (let again = true, g = 0; again && g < 4 && p.length > 3; g++) {
    again = false;
    for (let i = p.length - 1; i >= 0 && p.length > 3; i--) {
      const n = p.length,
        a = p[(i + n - 1) % n],
        b = p[i],
        c = p[(i + 1) % n],
        l = dist2(b, c);
      if (l < tol) {
        p.splice(i, 1);
        src.splice(i, 1);
        again = true;
        continue;
      }
      const L = dist2(a, c),
        cr = Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / (L || 1);
      if (
        src[i] === src[(i + n - 1) % n]
          ? cr < tol && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) > 0
          : L < tol
      ) {
        p.splice(i, 1);
        src.splice(i, 1);
        again = true;
      }
    }
  }
}
const pos = (p) => (signedArea(p) < 0 ? p.slice().reverse() : p);
/** a AND b, a AND NOT b, a OR b for lists of simple polygons (any orientation). Result: [{ poly, src, holes }]. */
export const intersect = (a, b, o) =>
  region(
    [...a.map((p) => ({ pts: pos(p), set: 0 })), ...b.map((p) => ({ pts: pos(p), set: 1 }))],
    (w) => w[0] > 0 && w[1] > 0,
    o,
  );
export const subtract = (a, b, o) =>
  region(
    [...a.map((p) => ({ pts: pos(p), set: 0 })), ...b.map((p) => ({ pts: pos(p), set: 1 }))],
    (w) => w[0] > 0 && !(w[1] > 0),
    o,
  );
export const unite = (a, o) =>
  region(
    a.map((p) => ({ pts: pos(p), set: 0 })),
    (w) => w[0] > 0,
    o,
  );

/** Inset of a polygon (positive signedArea) by dist metres, a number or dist(i) for the edge poly[i] -> poly[i+1]. Handles every shape;
 *  the result may fall apart. Returns [{ poly, src, holes }], src[k] = source edge behind result edge k. */
export function insetParts(poly, dist, minArea = 20) {
  const D = typeof dist === 'number' ? () => dist : dist,
    q = insetSides(poly, D);
  if (q) return area(q.poly) >= minArea ? [{ ...q, holes: [] }] : [];
  if (area(poly) < minArea) return [];
  const n = poly.length,
    E = [];
  for (let i = 0; i < n; i++) {
    const a = poly[i],
      b = poly[(i + 1) % n],
      l = dist2(a, b);
    if (l > 1e-4) E.push({ i, a, b, ux: (b[0] - a[0]) / l, uz: (b[1] - a[1]) / l, d: D(i) });
  }
  const pts = [],
    src = [],
    put = (x, z, s) => {
      pts.push([x, z]);
      src.push(s);
    };
  E.forEach((e, k) => {
    const f = E[(k + 1) % E.length];
    put(e.a[0] - e.uz * e.d, e.a[1] + e.ux * e.d, e.i);
    const cr = e.ux * f.uz - e.uz * f.ux,
      dt = e.ux * f.ux + e.uz * f.uz; // corner between e and f at e.b
    put(e.b[0] - e.uz * e.d, e.b[1] + e.ux * e.d, e.i);
    if (cr >= -0.02 && dt > -0.99) {
      if (cr > 0.02) put(e.b[0], e.b[1], f.i);
      return;
    } // inward corners pass through the corner itself, which keeps the winding right
    const a0 = Math.atan2(e.ux, -e.uz),
      t = -Math.acos(Math.max(-1, Math.min(1, dt))),
      st = Math.ceil(-t / 0.5),
      r = Math.max(e.d, f.d) / Math.cos(-t / st / 2);
    for (let j = 0; j < st; j++) {
      const a = a0 + (t * (j + 0.5)) / st;
      put(e.b[0] + Math.cos(a) * r, e.b[1] + Math.sin(a) * r, j < st / 2 ? e.i : f.i);
    }
  });
  return region([{ pts, src }], (w) => w[0] > 0, { minArea });
}
