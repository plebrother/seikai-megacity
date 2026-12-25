// Tools for street patterns (gen/streets/<pat>.mjs). Everything is in plan: points are [x, z], lines are point lists.
import { ROADS as R, ROAD_LIST } from '../../core/constants.js';
import {
  polyLen,
  pointAt,
  resample,
  dist2,
  bbox,
  inPoly,
  signedArea,
  closestOnLine,
  chaikin,
  offsetLine,
  cut2,
  area,
} from '../../core/geo.js';
import { planarize, facesOf } from '../../core/planar.js';
import { insetParts } from '../../core/polybool.js';
export {
  polyLen,
  pointAt,
  resample,
  dist2,
  inPoly,
  closestOnLine,
  chaikin,
  offsetLine,
  cut2,
  area,
  insetParts,
  planarize,
  facesOf,
  R,
};

export const DEG = Math.PI / 180;
/** Extent of a polygon along the unit direction (dx, dz): [min, max] of the dot product. */
export function extent(poly, dx, dz) {
  let a = Infinity,
    b = -Infinity;
  for (const p of poly) {
    const s = p[0] * dx + p[1] * dz;
    if (s < a) a = s;
    if (s > b) b = s;
  }
  return [a, b];
}
/** Parts of the infinite line through (x,z) with direction (dx,dz) inside a polygon: [[t0, t1], ...] sorted, with the ring segments hit: {t0,t1,i0,i1}. */
export function chords(poly, x, z, dx, dz) {
  const T = [],
    n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i],
      b = poly[(i + 1) % n],
      sa = (a[0] - x) * dz - (a[1] - z) * dx,
      sb = (b[0] - x) * dz - (b[1] - z) * dx;
    if (sa > 0 === sb > 0) continue;
    const f = sa / (sa - sb),
      px = a[0] + (b[0] - a[0]) * f,
      pz = a[1] + (b[1] - a[1]) * f;
    T.push([(px - x) * dx + (pz - z) * dz, i]);
  }
  T.sort((a, b) => a[0] - b[0]);
  const o = [];
  for (let k = 0; k + 1 < T.length; k += 2) o.push({ t0: T[k][0], t1: T[k + 1][0], i0: T[k][1], i1: T[k + 1][1] });
  return o;
}
/** Unit normal into the polygon (positive area) of ring segment i. */
export function inward(poly, i) {
  const a = poly[i],
    b = poly[(i + 1) % poly.length],
    l = dist2(a, b) || 1;
  return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
}
/** Smooth curve from A to B leaving A in direction da and reaching B against direction db (both unit vectors pointing away from their ends). */
export function hermite(A, da, B, db, k = 0.35, step = 12) {
  const l = dist2(A, B),
    n = Math.max(1, Math.round(l / step)),
    o = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      a = (1 - t) ** 3,
      b = 3 * t * (1 - t) ** 2,
      c = 3 * t * t * (1 - t),
      d = t ** 3;
    o.push([0, 1].map((q) => A[q] * a + (A[q] + da[q] * l * k) * b + (B[q] + db[q] * l * k) * c + B[q] * d));
  }
  return o;
}
/** Arc of a circle as points; a0..a1 in radians. */
export function arc(cx, cz, r, a0, a1, step = 10) {
  const n = Math.max(2, Math.ceil((Math.abs(a1 - a0) * r) / step));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
  });
}
/** Cuts a polygon with a line that crosses it. Returns { parts: [poly], line: [pieces inside] }. */
export function cutPoly(poly, line) {
  const g = planarize(
      [
        { pts: [...poly, poly[0]], pr: 9 },
        { pts: line, pr: 1 },
      ],
      { snap: 1.2, endSnap: 0 },
    ),
    F = facesOf(g, { minArea: 20 }),
    used = new Set();
  for (const f of F) for (const s of f.sides) used.add(s.e);
  return {
    parts: F.map((f) => f.poly),
    line: g.edges.filter((e, i) => !e.dead && e.line === 1 && used.has(i)).map((e) => e.pts),
  };
}

/** Fills a polygon with streets by cutting it again and again until the pieces have block size. Always gives closed blocks without slivers.
 *  o: { tu, tv: target block length and depth (street centre to street centre), ang: preferred direction in radians (null = follow the piece),
 *       regular: 0..1 (1 = straight grid, 0 = follows the outline), jitter: 0..0.4 shift of the cuts, bend: 0..1 curvature of the cuts,
 *       cls(area, depth) -> road class, stop(poly) -> true to keep a piece whole, min: smallest piece side }
 *  Returns { lines, blocks }. Cuts prefer the gates of the superblock. */
export function subdivide(sb, o, poly = sb.poly) {
  const { tu, tv, ang = null, regular = 1, jitter = 0.08, bend = 0.3, cls = classByArea(o), stop = () => false } = o,
    lines = [],
    blocks = [],
    rng = sb.rng,
    Q = [[poly, 0]];
  // no good cut was found although the piece is far too large: any straight cut that works, the shortest first
  const split = (p, A, dep) => {
    if (A < tu * tv * 2.4) return false;
    const a = longAxis(p),
      O = [];
    for (const t of [Math.PI / 2, 0, 1.3, 1.85, 0.27, -0.27, 0.79, 2.36]) {
      const dx = Math.cos(a + t),
        dz = Math.sin(a + t),
        [w0, w1] = extent(p, -dz, dx),
        [s0, s1] = extent(p, dx, dz);
      for (const f of [0.5, 0.42, 0.58, 0.33, 0.67, 0.22, 0.78]) {
        const w = w0 + (w1 - w0) * f,
          m = (s0 + s1) / 2;
        for (const c of chords(p, -dz * w + dx * m, dx * w + dz * m, dx, dz))
          if (c.t1 - c.t0 > 14)
            O.push({
              v: c.t1 - c.t0 + Math.abs(f - 0.5) * 150,
              a: [-dz * w + dx * (m + c.t0 - 1.5), dx * w + dz * (m + c.t0 - 1.5)],
              b: [-dz * w + dx * (m + c.t1 + 1.5), dx * w + dz * (m + c.t1 + 1.5)],
            });
      }
    }
    O.sort((x, y) => x.v - y.v);
    for (const o of O.slice(0, 40)) {
      const c = cutPoly(p, [o.a, o.b]);
      if (c.parts.length < 2 || c.parts.some((q) => area(q) > A * 0.93)) continue;
      const k = cls(A, dep);
      for (const q of c.line) lines.push({ cls: k, pts: q, a: A });
      for (const q of c.parts) Q.push([q, dep + 1]);
      return true;
    }
    return false;
  };
  while (Q.length) {
    const [p, dep] = Q.pop(),
      A = area(p);
    if (A < tu * tv * 0.55 || p.length < 3 || dep > 40 || stop(p)) {
      blocks.push(p);
      continue;
    }
    const a = regular > 0.5 && ang !== null ? nearestAxis(p, ang) : longAxis(p),
      ux = Math.cos(a),
      uz = Math.sin(a),
      [u0, u1] = extent(p, ux, uz),
      [v0, v1] = extent(p, -uz, ux),
      lu = u1 - u0,
      lv = v1 - v0;
    let best = null; // try both directions, the one with the larger surplus first
    for (const along of lu / tu >= lv / tv ? [0, 1] : [1, 0]) {
      const L = along ? lv : lu,
        t = along ? tv : tu,
        n = Math.round(L / t);
      if (n < 2) continue;
      const [cx, cz] = along ? [-uz, ux] : [ux, uz],
        base = along ? v0 : u0; // cut positions are measured along (cx,cz), the cut runs across it
      const f = (Math.floor(n / 2) + 0) / n,
        w0 = base + L * f,
        r = (L / n) * jitter;
      const cand = [];
      for (let k = 0; k < 5; k++) cand.push(w0 + (k ? rng.f(-1, 1) * r * (k > 2 ? 3 : 1) : rng.f(-1, 1) * r * 0.6));
      for (const g of sb.gates)
        if (Math.abs(g.dx * cx + g.dz * cz) < 0.55) {
          const s = g.x * cx + g.z * cz;
          if (Math.abs(s - w0) < (L / n) * 0.42) cand.unshift(s);
        }
      for (const w of cand) {
        const mid = along ? (u0 + u1) / 2 : (v0 + v1) / 2,
          dx = along ? ux : -uz,
          dz = along ? uz : ux,
          x = cx * w + dx * mid,
          z = cz * w + dz * mid,
          C = chords(p, x, z, dx, dz);
        if (!C.length) continue;
        const c = C.reduce((m, q) => (q.t1 - q.t0 > m.t1 - m.t0 ? q : m));
        if (c.t1 - c.t0 < Math.min(18, tv * 0.4)) continue;
        let A0 = [x + dx * c.t0, z + dz * c.t0],
          B0 = [x + dx * c.t1, z + dz * c.t1];
        const nA = inward(p, c.i0),
          nB = inward(p, c.i1),
          bad = Math.min(nA[0] * dx + nA[1] * dz, -(nB[0] * dx + nB[1] * dz));
        let score = bad + (sb.gates.length && gateNear(sb, A0, 6) ? 0.25 : 0) + (gateNear(sb, B0, 6) ? 0.25 : 0);
        const gB = gateNear(sb, B0, Math.min(26, t * 0.35)),
          gA = gateNear(sb, A0, Math.min(26, t * 0.35));
        if (gA) A0 = [gA.x, gA.z];
        if (gB) B0 = [gB.x, gB.z];
        if (!best || score > best.score + 0.02) best = { score, A0, B0, nA, nB, dx, dz };
        if (score > 1.2) break;
      }
      if (best && best.score > 0.45) break;
    }
    if (!best || best.score < 0.2) {
      if (!split(p, A, dep)) blocks.push(p);
      continue;
    }
    const { A0, B0, nA, nB, dx, dz } = best,
      mix = (n, s) => {
        const x = n[0] * bend + dx * s * (1 - bend),
          z = n[1] * bend + dz * s * (1 - bend),
          l = Math.hypot(x, z) || 1;
        return [x / l, z / l];
      },
      over = (q, d) => [q[0] - d[0] * 1.5, q[1] - d[1] * 1.5];
    let l =
      bend > 0.02
        ? hermite(over(A0, mix(nA, 1)), mix(nA, 1), over(B0, mix(nB, -1)), mix(nB, -1), 0.33)
        : [over(A0, [dx, dz]), over(B0, [-dx, -dz])];
    let c = cutPoly(p, l);
    if (c.parts.length < 2 && bend > 0.02) c = cutPoly(p, [over(A0, [dx, dz]), over(B0, [-dx, -dz])]);
    if (c.parts.length < 2 || c.parts.some((q) => area(q) > A * 0.97)) {
      if (!split(p, A, dep)) blocks.push(p);
      continue;
    }
    const k = cls(A, dep);
    for (const q of c.line) lines.push({ cls: k, pts: q, a: A });
    for (const q of c.parts) Q.push([q, dep + 1]);
  }
  return { lines, blocks };
}
const gateNear = (sb, p, d) => {
  let b = null;
  for (const g of sb.gates) {
    const q = Math.hypot(g.x - p[0], g.z - p[1]);
    if (q < d) {
      d = q;
      b = g;
    }
  }
  return b;
};
export const classByArea =
  ({ tu, tv }) =>
  (A) =>
    A > 26 * tu * tv ? R.COLLECTOR : A > 5 * tu * tv ? R.STREET : R.LANE;
/** Direction of the long side of the smallest rectangle around p. */
export function longAxis(p) {
  let best = null;
  const n = p.length;
  for (let i = 0; i < n; i++) {
    const a = p[i],
      b = p[(i + 1) % n],
      l = dist2(a, b);
    if (l < 6) continue;
    const ux = (b[0] - a[0]) / l,
      uz = (b[1] - a[1]) / l,
      [u0, u1] = extent(p, ux, uz),
      [v0, v1] = extent(p, -uz, ux),
      A = (u1 - u0) * (v1 - v0);
    if (!best || A < best.A) best = { A, a: u1 - u0 >= v1 - v0 ? Math.atan2(uz, ux) : Math.atan2(ux, -uz) };
  }
  return best ? best.a : 0;
}
/** The preferred direction, turned towards the outline where the outline differs by less than about 14 degrees (blocks along main roads stay clean). */
function nearestAxis(p, ang) {
  let s = 0,
    c = 0;
  const n = p.length;
  for (let i = 0; i < n; i++) {
    const a = p[i],
      b = p[(i + 1) % n],
      l = dist2(a, b),
      t = Math.atan2(b[1] - a[1], b[0] - a[0]) - ang,
      q = t - Math.round(t / (Math.PI / 2)) * (Math.PI / 2);
    if (Math.abs(q) < 0.25) {
      s += l * q;
      c += l;
    }
  }
  return ang + (c > 0 ? s / c : 0);
}
/** Lines parallel to the outline, d metres inside it (perimeter streets). which(side) selects sides. */
export const ringStreet = (sb, d, cls = R.LANE) =>
  insetParts(sb.poly, d, 200).map((q) => ({ cls, pts: [...q.poly, q.poly[0]] }));
/** Follows a direction field from (x,z): dir(x,z) -> [dx,dz]. Stops at the outline, where ok fails or after max metres. */
export function traceField(sb, x, z, dir, { step = 12, max = 1500, ok = () => true, sign = 1 } = {}) {
  const o = [[x, z]];
  let [dx, dz] = dir(x, z);
  dx *= sign;
  dz *= sign;
  for (let s = 0; s < max; s += step) {
    let [ex, ez] = dir(x + dx * step * 0.5, z + dz * step * 0.5);
    if (ex * dx + ez * dz < 0) {
      ex = -ex;
      ez = -ez;
    }
    dx = ex;
    dz = ez;
    x += dx * step;
    z += dz * step;
    o.push([x, z]);
    if (!inPoly(sb.poly, x, z) || !ok(x, z)) break;
  }
  return o;
}
export const roadHalf = (cls) => {
  const c = ROAD_LIST[cls];
  return ((c.lf + c.lb) * c.lw + c.med + 2 * c.sh) / 2 + c.sw;
};
export { signedArea, bbox };
