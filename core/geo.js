// 2D/3D geometry helpers. 2D points are [x,z] arrays (polylines may carry y: [x,y,z] is "p3").
// Polygons are arrays of [x,z] without a repeated last point. "ccw" is meant with x right, z DOWN
// (map view, north up): signedArea > 0 means clockwise on screen; use orient() to normalise.

export const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const leftOf = (dx, dz) => [dz, -dx]; // left of a heading (drive-on-left side)
export const rightOf = (dx, dz) => [-dz, dx];

export function polyLen(p) {
  let s = 0;
  for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return s;
}

/** Point and unit heading at arc length s of a 2D polyline. */
export function pointAt(p, s) {
  for (let i = 1; i < p.length; i++) {
    const dx = p[i][0] - p[i - 1][0],
      dz = p[i][1] - p[i - 1][1],
      l = Math.hypot(dx, dz);
    if (s <= l || i === p.length - 1) {
      const t = l > 0 ? Math.min(1, Math.max(0, s / l)) : 0;
      return { x: p[i - 1][0] + dx * t, z: p[i - 1][1] + dz * t, dx: l ? dx / l : 1, dz: l ? dz / l : 0, i: i - 1, t };
    }
    s -= l;
  }
  return { x: p[0][0], z: p[0][1], dx: 1, dz: 0, i: 0, t: 0 };
}
/** Resample to about `step` spacing, end points kept. */
export function resample(p, step) {
  const L = polyLen(p),
    n = Math.max(1, Math.round(L / step)),
    out = [];
  let seg = 1,
    acc = 0;
  for (let k = 0; k <= n; k++) {
    const s = (L * k) / n;
    while (seg < p.length - 1 && acc + dist2(p[seg - 1], p[seg]) < s) {
      acc += dist2(p[seg - 1], p[seg]);
      seg++;
    }
    const l = dist2(p[seg - 1], p[seg]) || 1,
      t = Math.min(1, Math.max(0, (s - acc) / l));
    out.push(p[seg].map((v, i) => p[seg - 1][i] + (v - p[seg - 1][i]) * t));
  }
  out[0] = p[0].slice();
  out[n] = p[p.length - 1].slice();
  return out;
}
/** Centripetal Catmull-Rom through control points of any dimension. */
export function catmull(c, step = 50, closed = false) {
  const n = c.length,
    out = [],
    D = c[0].length;
  const at = (i) => (closed ? c[(i + n * 4) % n] : c[Math.max(0, Math.min(n - 1, i))]);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1),
      p1 = at(i),
      p2 = at(i + 1),
      p3 = at(i + 2);
    const m = Math.max(1, Math.ceil(dist2(p1, p2) / step));
    const t0 = 0,
      t1 = t0 + Math.sqrt(dist2(p0, p1)) || 1e-3,
      t2 = t1 + (Math.sqrt(dist2(p1, p2)) || 1e-3),
      t3 = t2 + (Math.sqrt(dist2(p2, p3)) || 1e-3);
    for (let k = 0; k < m; k++) {
      const t = t1 + ((t2 - t1) * k) / m,
        q = new Array(D);
      for (let d = 0; d < D; d++) {
        const a1 = t1 - t0 < 1e-6 ? p1[d] : ((t1 - t) * p0[d] + (t - t0) * p1[d]) / (t1 - t0);
        const a2 = ((t2 - t) * p1[d] + (t - t1) * p2[d]) / (t2 - t1);
        const a3 = t3 - t2 < 1e-6 ? p2[d] : ((t3 - t) * p2[d] + (t - t2) * p3[d]) / (t3 - t2);
        const b1 = ((t2 - t) * a1 + (t - t0) * a2) / (t2 - t0),
          b2 = ((t3 - t) * a2 + (t - t1) * a3) / (t3 - t1);
        q[d] = ((t2 - t) * b1 + (t - t1) * b2) / (t2 - t1);
      }
      out.push(q);
    }
  }
  if (!closed) out.push(c[n - 1].slice());
  return out;
}
/** Chaikin corner cutting for 2D polylines. */
export function chaikin(p, it = 1, closed = false) {
  for (let k = 0; k < it; k++) {
    const q = [],
      n = p.length;
    if (!closed) q.push(p[0]);
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = p[i],
        b = p[(i + 1) % n];
      q.push(
        a.map((v, d) => v * 0.75 + b[d] * 0.25),
        a.map((v, d) => v * 0.25 + b[d] * 0.75),
      );
    }
    if (!closed) q.push(p[n - 1]);
    p = q;
  }
  return p;
}
/** Parallel offset of an open polyline; positive d = left side. Mitre limited. */
export function offsetLine(p, d) {
  const n = p.length,
    out = [];
  for (let i = 0; i < n; i++) {
    const a = p[Math.max(0, i - 1)],
      b = p[i],
      c = p[Math.min(n - 1, i + 1)];
    let d1x = b[0] - a[0],
      d1z = b[1] - a[1],
      d2x = c[0] - b[0],
      d2z = c[1] - b[1];
    let l1 = Math.hypot(d1x, d1z),
      l2 = Math.hypot(d2x, d2z);
    if (l1 < 1e-6) {
      d1x = d2x;
      d1z = d2z;
      l1 = l2;
    }
    if (l2 < 1e-6) {
      d2x = d1x;
      d2z = d1z;
      l2 = l1;
    }
    d1x /= l1;
    d1z /= l1;
    d2x /= l2;
    d2z /= l2;
    let nx = d1z + d2z,
      nz = -d1x - d2x;
    const nl = Math.hypot(nx, nz) || 1;
    nx /= nl;
    nz /= nl;
    const cosh = Math.max(0.35, nx * d1z - nz * d1x);
    out.push([b[0] + (nx * d) / cosh, b[1] + (nz * d) / cosh]);
  }
  return out;
}
/** Closest point on a 2D polyline: {d,x,z,s,i,t,side} side>0 when the point is on the left. */
export function closestOnLine(p, x, z) {
  let best = { d: Infinity, x: 0, z: 0, s: 0, i: 0, t: 0, side: 0 },
    acc = 0;
  for (let i = 1; i < p.length; i++) {
    const ax = p[i - 1][0],
      az = p[i - 1][1],
      dx = p[i][0] - ax,
      dz = p[i][1] - az,
      l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    const px = ax + dx * t,
      pz = az + dz * t,
      d = Math.hypot(x - px, z - pz),
      l = Math.sqrt(l2);
    if (d < best.d) best = { d, x: px, z: pz, s: acc + l * t, i: i - 1, t, side: (x - ax) * dz - (z - az) * dx };
    acc += l;
  }
  return best;
}
/** Segment intersection: {t,u,x,z} or null. */
export function segInt(a, b, c, d, eps = 1e-9) {
  const rx = b[0] - a[0],
    rz = b[1] - a[1],
    sx = d[0] - c[0],
    sz = d[1] - c[1],
    den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-12) return null;
  const qx = c[0] - a[0],
    qz = c[1] - a[1],
    t = (qx * sz - qz * sx) / den,
    u = (qx * rz - qz * rx) / den;
  if (t < -eps || t > 1 + eps || u < -eps || u > 1 + eps) return null;
  return { t, u, x: a[0] + rx * t, z: a[1] + rz * t };
}
export function signedArea(p) {
  let s = 0;
  for (let i = 0, n = p.length; i < n; i++) {
    const a = p[i],
      b = p[(i + 1) % n];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}
export const area = (p) => Math.abs(signedArea(p));
/** Returns the polygon with positive signedArea (in x,z). */
export const orient = (p) => (signedArea(p) < 0 ? p.slice().reverse() : p);
export function centroid(p) {
  let a = 0,
    x = 0,
    z = 0;
  for (let i = 0, n = p.length; i < n; i++) {
    const q = p[i],
      r = p[(i + 1) % n],
      c = q[0] * r[1] - r[0] * q[1];
    a += c;
    x += (q[0] + r[0]) * c;
    z += (q[1] + r[1]) * c;
  }
  if (Math.abs(a) < 1e-9)
    return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
  return [x / (3 * a), z / (3 * a)];
}
export function inPoly(p, x, z) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i],
      b = p[j];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
export function bbox(p) {
  let x0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    z1 = -Infinity;
  for (const q of p) {
    if (q[0] < x0) x0 = q[0];
    if (q[0] > x1) x1 = q[0];
    if (q[1] < z0) z0 = q[1];
    if (q[1] > z1) z1 = q[1];
  }
  return { x0, z0, x1, z1 };
}
/** Clip a convex or simple polygon by the half plane n.(q-p0) >= 0. */
export function clipHalf(p, px, pz, nx, nz) {
  const out = [];
  for (let i = 0, n = p.length; i < n; i++) {
    const a = p[i],
      b = p[(i + 1) % n];
    const da = (a[0] - px) * nx + (a[1] - pz) * nz,
      db = (b[0] - px) * nx + (b[1] - pz) * nz;
    if (da >= 0) out.push(a);
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}
/** Split a simple polygon by an infinite line; returns [sideA, sideB] (either may be empty). */
export const splitPoly = (p, px, pz, dx, dz) => [clipHalf(p, px, pz, dz, -dx), clipHalf(p, px, pz, -dz, dx)];
/** Intersection area of two convex polygons. */
export function convexOverlap(a, b) {
  b = orient(b);
  let q = a;
  for (let i = 0; i < b.length && q.length > 2; i++) {
    const p0 = b[i],
      p1 = b[(i + 1) % b.length];
    q = clipHalf(q, p0[0], p0[1], -(p1[1] - p0[1]), p1[0] - p0[0]);
  }
  return q.length > 2 ? area(q) : 0;
}
/** Inset (d>0 shrinks) of a simple polygon by edge offsets; per-edge distances allowed. Null if it collapses. */
export function insetPoly(poly, d) {
  const p = orient(poly),
    n = p.length,
    L = [];
  for (let i = 0; i < n; i++) {
    const a = p[i],
      b = p[(i + 1) % n],
      l = dist2(a, b);
    if (l < 1e-6) continue;
    const ux = (b[0] - a[0]) / l,
      uz = (b[1] - a[1]) / l,
      di = typeof d === 'function' ? d(poly === p ? i : n - 2 - i < 0 ? n - 1 : n - 2 - i) : d;
    L.push({ x: a[0] - uz * di, z: a[1] + ux * di, ux, uz });
  }
  const out = [],
    m = L.length;
  for (let i = 0; i < m; i++) {
    const A = L[(i + m - 1) % m],
      B = L[i],
      den = A.ux * B.uz - A.uz * B.ux;
    if (Math.abs(den) < 1e-4) {
      out.push([B.x, B.z]);
      continue;
    }
    const t = ((B.x - A.x) * B.uz - (B.z - A.z) * B.ux) / den;
    out.push([A.x + A.ux * t, A.z + A.uz * t]);
  }
  if (out.length < 3 || signedArea(out) <= 0 || signedArea(out) > signedArea(p)) return null;
  return out;
}
/** Part of a 2D polyline between arc positions s0 and s1. */
export function cut2(p, s0, s1) {
  const out = [];
  let acc = 0;
  const at = (i, t) => [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t];
  for (let i = 1; i < p.length; i++) {
    const l = dist2(p[i - 1], p[i]);
    if (l < 1e-9) continue;
    const b = acc + l;
    if (b >= s0 && !out.length) out.push(at(i, Math.max(0, (s0 - acc) / l)));
    if (b >= s1) {
      out.push(at(i, Math.max(0, Math.min(1, (s1 - acc) / l))));
      return out;
    }
    if (out.length && b > s0 + 1e-6) out.push(p[i].slice());
    acc = b;
  }
  if (out.length === 1) out.push(p[p.length - 1].slice());
  return out;
}
/** Does a closed polygon cut itself? */
export function selfCuts(p) {
  const n = p.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const r = segInt(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n], -1e-7);
      if (r) return true;
    }
  return false;
}
/** Winding number of a closed polygon around a point. */
export function winding(p, x, z) {
  let w = 0;
  for (let i = 0, n = p.length; i < n; i++) {
    const a = p[i],
      b = p[(i + 1) % n],
      c = (b[0] - a[0]) * (z - a[1]) - (x - a[0]) * (b[1] - a[1]);
    if (a[1] <= z) {
      if (b[1] > z && c > 0) w++;
    } else if (b[1] <= z && c < 0) w--;
  }
  return w;
}
/** Robust inset with one distance per edge (poly with positive signedArea, dist(i) for the edge poly[i] -> poly[i+1], or a number).
 *  Returns { poly, src } or null (vanished or too complicated: use insetParts of core/polybool.js, which handles every case): src[k] = index of the source edge behind result edge k. Edges that shrink away disappear. */
export function insetSides(poly, dist) {
  const n = poly.length,
    D = typeof dist === 'number' ? () => dist : dist;
  let L = [];
  for (let i = 0; i < n; i++) {
    const a = poly[i],
      b = poly[(i + 1) % n],
      l = dist2(a, b);
    if (l < 1e-5) continue;
    const ux = (b[0] - a[0]) / l,
      uz = (b[1] - a[1]) / l,
      d = D(i);
    L.push({ i, ux, uz, x: a[0] - uz * d, z: a[1] + ux * d, ex: b[0] - uz * d, ez: b[1] + ux * d });
  }
  for (let guard = 0; guard < 400 && L.length > 2; guard++) {
    const m = L.length,
      P = new Array(m); // P[k] = [end of line k-1, start of line k]
    for (let k = 0; k < m; k++) {
      const A = L[(k + m - 1) % m],
        B = L[k],
        den = A.ux * B.uz - A.uz * B.ux;
      if (Math.abs(den) < 0.02) {
        if (A.ux * B.ux + A.uz * B.uz < 0) {
          P[k] = [
            [A.ex, A.ez],
            [B.x, B.z],
          ];
          continue;
        }
        const o = (B.x - A.x) * -A.uz + (B.z - A.z) * A.ux;
        if (Math.abs(o) < 0.02) {
          P[k] = [
            [B.x, B.z],
            [B.x, B.z],
          ];
        } else
          P[k] = [
            [A.ex, A.ez],
            [B.x, B.z],
          ];
        continue;
      }
      const t = ((B.x - A.x) * B.uz - (B.z - A.z) * B.ux) / den,
        q = [A.x + A.ux * t, A.z + A.uz * t];
      P[k] = [q, q];
    }
    let worst = -1,
      wl = -1e-6;
    for (let k = 0; k < m; k++) {
      const a = P[k][1],
        b = P[(k + 1) % m][0],
        l = (b[0] - a[0]) * L[k].ux + (b[1] - a[1]) * L[k].uz;
      if (l < wl) {
        wl = l;
        worst = k;
      }
    }
    if (worst >= 0) {
      L.splice(worst, 1);
      continue;
    }
    const out = [],
      src = [];
    for (let k = 0; k < m; k++) {
      const [a, b] = P[k];
      if (a !== b && dist2(a, b) > 0.02) {
        out.push(a);
        src.push(L[k].i);
      }
      out.push(b);
      src.push(L[k].i);
    }
    for (let k = out.length - 1; k >= 0 && out.length > 3; k--)
      if (dist2(out[k], out[(k + 1) % out.length]) < 0.01) {
        out.splice(k, 1);
        src.splice(k, 1);
      }
    const S = signedArea(out);
    if (out.length < 3 || S <= 0.5 || S > signedArea(poly) + 1 || selfCuts(out)) return null;
    for (let k = 0; k < out.length * 2; k++)
      for (let i = 0; i < n; i++) {
        const u = out[k >> 1],
          v = out[((k >> 1) + 1) % out.length],
          q = k & 1 ? [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2] : u;
        const a = poly[i],
          b = poly[(i + 1) % n],
          dx = b[0] - a[0],
          dz = b[1] - a[1],
          l2 = dx * dx + dz * dz;
        if (l2 < 1e-9) continue;
        const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dz) / l2)),
          d = D(i) - 0.25;
        if ((q[0] - a[0] - dx * t) ** 2 + (q[1] - a[1] - dz * t) ** 2 < d * d) return null;
      } // too close to some other side
    return { poly: out, src };
  }
  return null;
}
/** Smallest-area oriented bounding box: {cx,cz,yaw,w,d} with w along (cos yaw, -sin yaw). */
export function obbOf(p) {
  let best = null;
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length],
      l = dist2(a, b);
    if (l < 1e-6) continue;
    const ux = (b[0] - a[0]) / l,
      uz = (b[1] - a[1]) / l;
    let u0 = Infinity,
      u1 = -Infinity,
      v0 = Infinity,
      v1 = -Infinity;
    for (const q of p) {
      const u = q[0] * ux + q[1] * uz,
        v = -q[0] * uz + q[1] * ux;
      if (u < u0) u0 = u;
      if (u > u1) u1 = u;
      if (v < v0) v0 = v;
      if (v > v1) v1 = v;
    }
    const A = (u1 - u0) * (v1 - v0);
    if (!best || A < best.A) {
      const u = (u0 + u1) / 2,
        v = (v0 + v1) / 2;
      best = { A, cx: u * ux - v * uz, cz: u * uz + v * ux, yaw: Math.atan2(-uz, ux), w: u1 - u0, d: v1 - v0 };
    }
  }
  return best;
}
/** Corners of a lot rectangle (same convention as building records). */
export function lotCorners(x, z, yaw, w, d) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    hw = w / 2,
    hd = d / 2;
  return [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ].map(([lx, lz]) => [x + lx * c + lz * s, z - lx * s + lz * c]);
}
/** Yaw that makes local +z point along the world direction (dx,dz). */
export const yawFacing = (dx, dz) => Math.atan2(dx, dz);
/** Separating-axis overlap of two rectangles; margin>0 demands a gap, margin<0 tolerates overlap. */
export function obbHit(A, B, margin = 0) {
  const dx = B.x - A.x,
    dz = B.z - A.z;
  const ax = [
    [Math.cos(A.yaw), -Math.sin(A.yaw)],
    [Math.sin(A.yaw), Math.cos(A.yaw)],
  ];
  const bx = [
    [Math.cos(B.yaw), -Math.sin(B.yaw)],
    [Math.sin(B.yaw), Math.cos(B.yaw)],
  ];
  for (const u of [ax[0], ax[1], bx[0], bx[1]]) {
    const ra =
      (A.w / 2) * Math.abs(u[0] * ax[0][0] + u[1] * ax[0][1]) + (A.d / 2) * Math.abs(u[0] * ax[1][0] + u[1] * ax[1][1]);
    const rb =
      (B.w / 2) * Math.abs(u[0] * bx[0][0] + u[1] * bx[0][1]) + (B.d / 2) * Math.abs(u[0] * bx[1][0] + u[1] * bx[1][1]);
    if (Math.abs(dx * u[0] + dz * u[1]) >= ra + rb + margin) return false;
  }
  return true;
}
/** Distance between segments (2D). */
export function segSegDist(a, b, c, d) {
  if (segInt(a, b, c, d)) return 0;
  const f = (p, q, r) => {
    const dx = r[0] - q[0],
      dz = r[1] - q[1],
      l = dx * dx + dz * dz,
      t = l ? Math.max(0, Math.min(1, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dz) / l)) : 0;
    return Math.hypot(p[0] - q[0] - dx * t, p[1] - q[1] - dz * t);
  };
  return Math.min(f(a, c, d), f(b, c, d), f(c, a, b), f(d, a, b));
}
/** Ear clipping triangulation of a simple polygon; returns index triples. */
export function triangulate(poly) {
  const n = poly.length;
  if (n < 3) return [];
  const idx = [];
  const ccw = signedArea(poly) > 0;
  for (let i = 0; i < n; i++) idx.push(ccw ? i : n - 1 - i);
  const out = [];
  let guard = n * n + 10;
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  while (idx.length > 3 && guard-- > 0) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length],
        ib = idx[i],
        ic = idx[(i + 1) % idx.length];
      const a = poly[ia],
        b = poly[ib],
        c = poly[ic],
        k = cr(a, b, c);
      if (k <= 1e-10) {
        if (k > -1e-10 && Math.abs(k) <= 1e-10) {
          idx.splice(i, 1);
          cut = true;
          break;
        }
        continue;
      }
      let ok = true;
      for (const j of idx) {
        if (j === ia || j === ib || j === ic) continue;
        const q = poly[j];
        if (cr(a, b, q) >= -1e-9 && cr(b, c, q) >= -1e-9 && cr(c, a, q) >= -1e-9) {
          if (
            Math.abs(q[0] - a[0]) + Math.abs(q[1] - a[1]) < 1e-9 ||
            Math.abs(q[0] - b[0]) + Math.abs(q[1] - b[1]) < 1e-9 ||
            Math.abs(q[0] - c[0]) + Math.abs(q[1] - c[1]) < 1e-9
          )
            continue;
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      out.push([ia, ib, ic]);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) {
      out.push([idx[0], idx[1], idx[2]]);
      idx.splice(1, 1);
    }
  }
  if (idx.length === 3) out.push([idx[0], idx[1], idx[2]]);
  return ccw ? out : out.map(([a, b, c]) => [c, b, a]);
}

/** Uniform hash grid for boxes. insert(item,x0,z0,x1,z1); query(...) calls cb(item) once per item. */
export class SpatialGrid {
  constructor(cell = 50) {
    this.c = cell;
    this.m = new Map();
    this.stamp = 0;
    this.seen = new Map();
  }
  key(i, j) {
    return (i + 32768) * 65536 + (j + 32768);
  }
  insert(item, x0, z0, x1, z1) {
    const c = this.c;
    for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++)
      for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) {
        const k = this.key(i, j);
        let a = this.m.get(k);
        if (!a) this.m.set(k, (a = []));
        a.push(item);
      }
  }
  query(x0, z0, x1, z1, cb) {
    const c = this.c,
      seen = new Set();
    for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++)
      for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) {
        const a = this.m.get(this.key(i, j));
        if (!a) continue;
        for (const it of a) {
          if (seen.has(it)) continue;
          seen.add(it);
          if (cb(it) === true) return true;
        }
      }
    return false;
  }
}
