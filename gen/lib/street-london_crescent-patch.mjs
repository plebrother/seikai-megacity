// Four-sided patches for street patterns (london_crescent, waterfront_canal): a piece of land with four corners gets coordinates s (along) and t (across), both 0..1, that follow its borders (Coons patch).
// A plan drawn in s and t never leaves slivers at the edge, and its streets bend the way the borders bend.
import { polyLen, resample, area, inPoly, closestOnLine } from '../../core/geo.js';
export const HA = 1e4,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t;
export const ringLen = (p) => polyLen([...p, p[0]]),
  thick = (p) => (2 * area(p)) / ringLen(p);
const N = 64;
/** Every choice of four corners of a polygon, best first: [[i0, i1, i2, i3] ...] (indices into the ring of N points that is returned as well). */
function choices(poly) {
  // equally spaced points, the nearest one moved onto each sharp vertex, so that corners stay corners
  const P = resample([...poly, poly[0]], ringLen(poly) / N).slice(0, -1),
    n = P.length,
    L = ringLen(poly);
  const sharp = poly
    .map((p, i) => {
      const a = poly[(i + poly.length - 1) % poly.length],
        b = poly[(i + 1) % poly.length],
        t = Math.atan2(b[1] - p[1], b[0] - p[0]) - Math.atan2(p[1] - a[1], p[0] - a[0]);
      return [p, Math.abs(t - Math.round(t / (2 * Math.PI)) * 2 * Math.PI)];
    })
    .filter((q) => q[1] > 0.3)
    .sort((a, b) => a[1] - b[1]);
  for (const [p] of sharp) {
    let b = 0,
      d = Infinity;
    for (let i = 0; i < n; i++) {
      const q = Math.hypot(P[i][0] - p[0], P[i][1] - p[1]);
      if (q < d) {
        d = q;
        b = i;
      }
    }
    if (d < (L / n) * 0.75) P[b] = [p[0], p[1]];
  }
  const T = P.map((p, i) => {
    const a = P[(i + n - 4) % n],
      b = P[(i + 4) % n];
    let t = Math.atan2(b[1] - p[1], b[0] - p[0]) - Math.atan2(p[1] - a[1], p[0] - a[0]);
    t -= Math.round(t / (2 * Math.PI)) * 2 * Math.PI;
    return t;
  });
  const C = [];
  for (let i = 0; i < n; i++) if (T[i] > 0.25 && T[i] >= T[(i + 1) % n] && T[i] > T[(i + n - 1) % n]) C.push(i);
  C.sort((a, b) => T[b] - T[a]);
  C.length = Math.min(C.length, 8);
  for (let k = 0; C.length < 7 && k < 8; k++) {
    const i = Math.round((k * n) / 8) % n;
    if (
      !C.some((c) => {
        const d = Math.abs(c - i);
        return Math.min(d, n - d) < 4;
      })
    )
      C.push(i);
  }
  C.sort((a, b) => a - b);
  const O = [];
  for (let a = 0; a < C.length; a++)
    for (let b = a + 1; b < C.length; b++)
      for (let c = b + 1; c < C.length; c++)
        for (let d = c + 1; d < C.length; d++) {
          const q = [C[a], C[b], C[c], C[d]],
            l = q.map((v, i) => (i < 3 ? q[i + 1] - v : q[0] + n - v));
          let s = 0;
          for (const v of q) s += Math.min(T[v], 1.6) - 0.35 * Math.max(0, T[v] - 1.9);
          s -= 0.9 * Math.abs(Math.log(l[0] / l[2])) + 0.9 * Math.abs(Math.log(l[1] / l[3]));
          if (Math.min(...l) < 4) s -= 1.5;
          O.push([s, q]);
        }
  return {
    P,
    O: O.sort((a, b) => b[0] - a[0])
      .slice(0, 6)
      .map((o) => o[1]),
  };
}
/** Coordinates for a polygon, or null when no four corners fit. { map(s, t) -> [x, z], U: length along s, V: along t, at(t): length along s at t, up(s): length along t at s, sides: { b, r, t, l } } */
export function patch(poly) {
  if (poly.length < 3 || area(poly) < 400) return null;
  const { P, O } = choices(poly),
    n = P.length;
  for (const q of O) {
    const run = (a, b) => {
        const o = [];
        for (let i = a; ; i = (i + 1) % n) {
          o.push(P[i]);
          if (i === b) return o;
        }
      },
      M = 25,
      even = (p) => {
        const l = polyLen(p),
          o = [];
        let acc = 0,
          i = 1;
        for (let k = 0; k < M; k++) {
          const s = (l * k) / (M - 1);
          while (i < p.length - 1 && acc + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) < s) {
            acc += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
            i++;
          }
          const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) || 1,
            f = clamp((s - acc) / d, 0, 1);
          o.push([lerp(p[i - 1][0], p[i][0], f), lerp(p[i - 1][1], p[i][1], f)]);
        }
        return o;
      };
    const B = even(run(q[0], q[1])),
      Rr = even(run(q[1], q[2])),
      Tt = even(run(q[2], q[3])).reverse(),
      Ll = even(run(q[3], q[0])).reverse(),
      e = make(B, Rr, Tt, Ll);
    if (e) return { ...e, poly };
  }
  return null;
}
function make(B, Rr, Tt, Ll) {
  const M = B.length,
    on = (c, f) => {
      const v = clamp(f, 0, 1) * (M - 1),
        i = Math.min(M - 2, Math.floor(v)),
        k = v - i;
      return [c[i][0] + (c[i + 1][0] - c[i][0]) * k, c[i][1] + (c[i + 1][1] - c[i][1]) * k];
    };
  const map = (s, t) => {
    const b = on(B, s),
      u = on(Tt, s),
      l = on(Ll, t),
      r = on(Rr, t),
      o = [0, 0];
    for (const k of [0, 1])
      o[k] =
        (1 - t) * b[k] +
        t * u[k] +
        (1 - s) * l[k] +
        s * r[k] -
        ((1 - s) * (1 - t) * B[0][k] + s * (1 - t) * B[M - 1][k] + (1 - s) * t * Tt[0][k] + s * t * Tt[M - 1][k]);
    return o;
  };
  let lo = Infinity,
    hi = 0;
  const K = 8,
    G = [];
  for (let i = 0; i <= K; i++) for (let j = 0; j <= K; j++) G.push(map(i / K, j / K));
  const g = (i, j) => G[i * (K + 1) + j];
  for (let i = 0; i < K; i++)
    for (let j = 0; j < K; j++) {
      const a = g(i, j),
        b = g(i + 1, j),
        c = g(i, j + 1),
        d = g(i + 1, j + 1),
        l1 = Math.hypot(b[0] - a[0], b[1] - a[1]),
        l2 = Math.hypot(c[0] - a[0], c[1] - a[1]),
        J = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
        J2 = (d[0] - c[0]) * (d[1] - b[1]) - (d[1] - c[1]) * (d[0] - b[0]);
      if (J / (l1 * l2 || 1) < 0.42 || J2 <= 0) return null;
      lo = Math.min(lo, J);
      hi = Math.max(hi, J);
    }
  if (lo < hi * 0.13) return null;
  const len = (f) => {
      let l = 0,
        p = f(0);
      for (let i = 1; i <= 12; i++) {
        const q = f(i / 12);
        l += Math.hypot(q[0] - p[0], q[1] - p[1]);
        p = q;
      }
      return l;
    },
    at = (t) => len((v) => map(v, t)),
    up = (s) => len((v) => map(s, v));
  return {
    map,
    at,
    up,
    U: at(0.5),
    V: up(0.5),
    sides: { b: B, r: Rr, t: Tt, l: Ll },
    turn: () => make(Ll.slice().reverse(), B, Rr.slice().reverse(), Tt),
  };
}
/** The same patch seen from another side: k quarter turns. */
export function turned(E, k) {
  let e = E;
  for (let i = 0; i < k; i++) {
    const S = e.sides,
      f = make(S.r, S.t.slice().reverse(), S.l, S.b.slice().reverse());
    if (!f) return e;
    e = { ...f, poly: E.poly };
  }
  return e;
}
/** Line in a patch from (s0, t0) to (s1, t1), a point about every `step` metres. */
export function line(E, s0, t0, s1, t1, step = 16) {
  const a = E.map(s0, t0),
    b = E.map(s1, t1),
    n = Math.max(1, Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) / step)),
    o = [];
  for (let i = 0; i <= n; i++) o.push(E.map(lerp(s0, s1, i / n), lerp(t0, t1, i / n)));
  return o;
}
/** Arc through A and B that rises h metres to the left (k = 1) or right (k = -1) of the way from A to B. Returns { pts, c: centre, r, top }. */
export function bow(A, B, h, k = 1, step = 7) {
  const c = Math.hypot(B[0] - A[0], B[1] - A[1]),
    r = (c * c) / (8 * h) + h / 2,
    ux = (B[0] - A[0]) / c,
    uz = (B[1] - A[1]) / c,
    nx = -uz * k,
    nz = ux * k,
    m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2],
    C = [m[0] + nx * (h - r), m[1] + nz * (h - r)],
    half = h > r ? Math.PI - Math.asin(Math.min(1, c / 2 / r)) : Math.asin(Math.min(1, c / 2 / r)),
    n = Math.max(4, Math.round((2 * half * r) / step)),
    pts = [];
  for (let i = 0; i <= n; i++) {
    const a = -half + (2 * half * i) / n;
    pts.push([C[0] + ux * r * Math.sin(a) + nx * r * Math.cos(a), C[1] + uz * r * Math.sin(a) + nz * r * Math.cos(a)]);
  }
  pts[0] = A;
  pts[n] = B;
  return { pts, c: C, r, top: [m[0] + nx * h, m[1] + nz * h], n: [nx, nz], u: [ux, uz] };
}
/** Parts of a line outside (out = true) or inside a circle; shorter parts than min go. */
export function circleCut(pts, x, z, r, min = 14) {
  const q = resample(pts, 3),
    O = [];
  let c = [];
  for (const p of q)
    if (Math.hypot(p[0] - x, p[1] - z) >= r) c.push(p);
    else {
      if (c.length > 1) O.push(c);
      c = [];
    }
  if (c.length > 1) O.push(c);
  if (O.length === 1 && O[0].length === q.length) return [pts];
  return O.filter((l) => polyLen(l) > min).map((l) => {
    const k = [l[0], ...thin(l.slice(1, -1), 4), l[l.length - 1]];
    for (const e of [0, k.length - 1]) {
      const p = k[e],
        d = Math.hypot(p[0] - x, p[1] - z);
      if (d < r + 3.2) k[e] = [x + ((p[0] - x) * r) / d, z + ((p[1] - z) * r) / d];
    }
    return k;
  });
}
const thin = (l, k) => l.filter((_, i) => i % k === k >> 1);
/** Width of land that the thing on the border takes at the middle of a patch side: half the main road, a strip for the street along water and parks; 0 for ordinary streets. */
export function borderPad(sb, side) {
  const m = side[side.length >> 1];
  let b = null;
  for (const s of sb.sides) {
    const c = closestOnLine(s.pts, m[0], m[1]);
    if (c.d < 4 && (!b || c.d < b.d)) b = { d: c.d, s };
  }
  if (!b) return 0;
  const s = b.s;
  return s.t === 'road' ? (s.w || 14) / 2 + 3 : s.t === 'land' ? (s.edge ? 8 : 4) : 14;
}
/** Moves the end of a line on a main road to a gate of the superblock that is near (the street across the road starts there too). */
export function toGates(sb, pts, reach = 24) {
  if (!sb.gates.length || pts.length < 2) return pts;
  let o = pts;
  for (const e of [0, 1]) {
    const p = e ? o[o.length - 1] : o[0],
      q = e ? o[o.length - 2] : o[1];
    let b = null,
      d = reach;
    for (const g of sb.gates) {
      const v = Math.hypot(g.x - p[0], g.z - p[1]);
      if (v < d) {
        d = v;
        b = g;
      }
    }
    if (!b || d < 0.5) continue;
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    if (((q[0] - p[0]) * b.dx + (q[1] - p[1]) * b.dz) / l < 0.5) continue;
    if (sb.sides.every((s) => s.t !== 'road' || closestOnLine(s.pts, p[0], p[1]).d > 5)) continue;
    const L = polyLen(o),
      R0 = Math.min(90, L * 0.6),
      dx = b.x - p[0],
      dz = b.z - p[1];
    let acc = 0;
    const w = e ? o.slice().reverse() : o;
    const k = w.map((v, i) => {
      if (i) acc += Math.hypot(v[0] - w[i - 1][0], v[1] - w[i - 1][1]);
      const f = clamp(1 - acc / R0, 0, 1),
        g = f * f * (3 - 2 * f);
      return [v[0] + dx * g, v[1] + dz * g];
    });
    o = e ? k.reverse() : k;
  }
  return o;
}
/** Cuts a superblock into quarters of the wished size; the cuts are streets of their own. spec(area, no) -> line. */
export function quarters(
  sb,
  kit,
  { tu, tv, max, spec, bend = 0.45, regular = 0.6, jitter = 0.14 },
  lines,
  poly = sb.poly,
) {
  let no = 0;
  const r = kit.subdivide(
    sb,
    { tu, tv, ang: sb.ang, regular, jitter, bend, cls: () => 0, stop: (p) => area(p) < max },
    poly,
  );
  r.lines.sort((a, b) => b.a - a.a);
  for (const l of r.lines) lines.push({ ...spec(l.a, no++), pts: l.pts });
  return r.blocks;
}
export { inPoly };

/** Streets end a little before railways, ramps and trenches: the round end of a street would reach over the edge of the strip. Cuts lines closer than their half width + 1.5 m to such sides (streets along the strip stay). */
export function keepOff(sb, lines) {
  const S = sb.sides
    .filter((s) => s.t === 'way' || s.t === 'rail' || s.t === 'yard')
    .map((s) => {
      const b = [1e9, 1e9, -1e9, -1e9];
      for (const p of s.pts) {
        b[0] = Math.min(b[0], p[0]);
        b[1] = Math.min(b[1], p[1]);
        b[2] = Math.max(b[2], p[0]);
        b[3] = Math.max(b[3], p[1]);
      }
      return { pts: s.pts, b };
    });
  if (!S.length) return lines;
  const O = [];
  for (const l of lines) {
    const m = (l.w ?? 6) / 2 + (l.sw ?? 0) + 1.5,
      p = resample(l.pts, 3),
      N = S.filter((s) =>
        p.some((q) => q[0] > s.b[0] - m && q[0] < s.b[2] + m && q[1] > s.b[1] - m && q[1] < s.b[3] + m),
      );
    if (!N.length || l.edge) {
      O.push(l);
      continue;
    }
    const bad = p.map((q) => N.some((s) => closestOnLine(s.pts, q[0], q[1]).d < m));
    if (!bad.includes(true)) {
      O.push(l);
      continue;
    }
    let run = [];
    const end = () => {
      if (polyLen(run) > 16) O.push({ ...l, pts: run.filter((_, i) => i % 4 === 0 || i === run.length - 1) });
      run = [];
    };
    p.forEach((q, i) => {
      if (bad[i]) end();
      else run.push(q);
    });
    end();
  }
  return O;
}
