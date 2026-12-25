// Smooth roads: arcs instead of kinks in plan (stage 45), parabolas instead of kinks in the profile (heights.mjs).
import { ROADS as R, ROAD_LIST } from '../../core/constants.js';
import { polyLen, pointAt, dist2, closestOnLine, resample } from '../../core/geo.js';
const { hypot, abs, min, max, atan2, tan, sin, cos, ceil } = Math,
  RAD = Math.PI / 180;

/** Turns the vertices of a plan line [[x, z]...] into arcs of radius r (smaller where the room is missing). a / b: metres at the ends that stay straight. The ends keep their places. */
export function rounded(p, r, a = 0, b = 0) {
  const n = p.length;
  if (n < 3) return p;
  const l = [],
    f = [],
    t = new Float64Array(n);
  for (let i = 1; i < n; i++) l.push(dist2(p[i - 1], p[i]));
  for (let i = 1; i < n - 1; i++) {
    const ux = p[i][0] - p[i - 1][0],
      uz = p[i][1] - p[i - 1][1],
      vx = p[i + 1][0] - p[i][0],
      vz = p[i + 1][1] - p[i][1];
    f[i] = atan2(ux * vz - uz * vx, ux * vx + uz * vz);
    const q = abs(f[i]);
    if (q > 2.5 * RAD) t[i] = min(r, q > 1.2 && r < 45 ? 12 : r) * tan(min(q, 2.6) / 2);
  }
  const w = t.slice();
  for (let i = 0; i < n - 1; i++) {
    const room = max(0, l[i] - (i ? 0 : a) - (i < n - 2 ? 0 : b)),
      s = w[i] + w[i + 1];
    if (s <= room) continue;
    const k = s ? room / s : 0;
    t[i] = min(t[i], w[i] * k);
    t[i + 1] = min(t[i + 1], w[i + 1] * k);
  }
  const o = [p[0]];
  for (let i = 1; i < n - 1; i++) {
    if (t[i] < 0.12) {
      o.push(p[i]);
      continue;
    }
    const q = f[i],
      ux = (p[i][0] - p[i - 1][0]) / l[i - 1],
      uz = (p[i][1] - p[i - 1][1]) / l[i - 1],
      R1 = t[i] / tan(abs(q) / 2),
      x = p[i][0] - ux * t[i],
      z = p[i][1] - uz * t[i],
      m = max(1, ceil(abs(q) / (5 * RAD))),
      s = Math.sign(q),
      last = o[o.length - 1];
    if (dist2(last, [x, z]) > 0.35) o.push([x, z]);
    /* no scraps: they would fold the inner border */ for (let k = 1; k <= m; k++) {
      const g = (abs(q) * k) / m,
        c = R1 * sin(g),
        d = R1 * (1 - cos(g)) * s;
      o.push([x + ux * c - uz * d, z + uz * c + ux * d]);
    }
  }
  if (o.length > 1 && dist2(o[o.length - 1], p[n - 1]) < 0.35) o.pop();
  o.push(p[n - 1]);
  return o;
}

/** A line of which a road of half width h (sidewalk included) can turn every corner without its inner border folding over: where two corners stand too close together the lesser one goes. first / last: the corners next to the ends stay (approaches to junctions). */
export function roomy(p, h, first = false, last = false) {
  if (p.length < 3) return p;
  const o = p.slice(),
    ang = (i) => {
      const a = o[i - 1],
        b = o[i],
        c = o[i + 1],
        ux = b[0] - a[0],
        uz = b[1] - a[1],
        vx = c[0] - b[0],
        vz = c[1] - b[1];
      return abs(atan2(ux * vz - uz * vx, ux * vx + uz * vz));
    },
    need = (i) => (i <= 0 || i >= o.length - 1 ? 0 : h * tan(min(ang(i), 2.7) / 2));
  for (let guard = 0; guard < 400 && o.length > 2; guard++) {
    let at = -1,
      w = 0.02;
    const free = (i) => i > 0 && i < o.length - 1 && !(first && i === 1) && !(last && i === o.length - 2);
    for (let i = 0; i < o.length - 1; i++) {
      if (!free(i) && !free(i + 1)) continue;
      const f = need(i) + need(i + 1) - dist2(o[i], o[i + 1]);
      if (f > w) {
        w = f;
        at = i;
      }
    }
    if (at < 0) break;
    o.splice(!free(at) ? at + 1 : !free(at + 1) ? at : ang(at) < ang(at + 1) ? at : at + 1, 1);
  }
  return o;
}
/** Takes hooks off the ends of a street: where it leaves its junction the wrong way and doubles back within `far` metres, it starts in the direction in which it goes on. */
export function unhook(p, far = 30) {
  const cut = (l) => {
    let s = 0,
      k = 0;
    for (let i = 1; i < l.length - 1; i++) {
      s += dist2(l[i - 1], l[i]);
      if (s > far) break;
      const j = min(l.length - 1, i + 1);
      let ux = l[i][0] - l[0][0],
        uz = l[i][1] - l[0][1],
        m = j,
        t = dist2(l[i], l[j]);
      while (m < l.length - 1 && t < 6) {
        t += dist2(l[m], l[m + 1]);
        m++;
      }
      const vx = l[m][0] - l[i][0],
        vz = l[m][1] - l[i][1],
        a = hypot(ux, uz) * hypot(vx, vz);
      if (a > 0 && (ux * vx + uz * vz) / a < -0.42) k = m;
    }
    if (k) while (k < l.length - 1 && dist2(l[0], l[k]) < 9) k++;
    return k ? [l[0], ...l.slice(k)] : l;
  };
  if (p.length < 3) return p;
  const a = cut(p);
  return a.length < 3 ? a : cut(a.slice().reverse()).reverse();
}
const turn = (a, b) => atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz);
/** Course of a road through a joint: pa ends where pb starts. Returns both lines with a curve of radius r (or the widest that fits) through the joint, which moves at most `off` metres; null when they are smooth already. */
export function through(pa, pb, r, { far = 60, off = 4 } = {}) {
  const La = polyLen(pa),
    Lb = polyLen(pb),
    at = (s) => (s < 0 ? pointAt(pa, La + s) : pointAt(pb, s));
  if (abs(turn(at(-1), at(1))) < 2.5 * RAD) return null;
  const q = pb[0];
  let best = null;
  for (const W of [3, 4.5, 6, 9, 13, 18, 25, 35, 45, 60, 80, 105, 130]) {
    if (W > min(La, Lb) * 0.46 || W > far) break;
    const A = at(-W),
      B = at(W),
      g = abs(turn(A, B));
    if (g > 2.4) break;
    const D = hypot(B.x - A.x, B.z - A.z),
      h = (D * (4 / 3) * tan(g / 4)) / (2 * sin(g / 2) || 1) || D / 3,
      c = [
        [A.x, A.z],
        [A.x + A.dx * h, A.z + A.dz * h],
        [B.x - B.dx * h, B.z - B.dz * h],
        [B.x, B.z],
      ],
      n = 2 * max(2, ceil(max(g / (5 * RAD), W / 12))),
      P = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        u = 1 - t,
        k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      P.push([0, 1].map((d) => c.reduce((s, v, j) => s + v[d] * k[j], 0)));
    }
    let R1 = 1e9;
    for (let i = 1; i < n; i++) {
      const a1 = atan2(P[i][1] - P[i - 1][1], P[i][0] - P[i - 1][0]),
        a2 = atan2(P[i + 1][1] - P[i][1], P[i + 1][0] - P[i][0]),
        d = abs(atan2(sin(a2 - a1), cos(a2 - a1)));
      R1 = min(R1, (dist2(P[i - 1], P[i]) + dist2(P[i], P[i + 1])) / 2 / (d || 1e-9));
    }
    if (dist2(P[n / 2], q) > off) break;
    if (!best || R1 > best.R1) best = { R1, W, P, n };
    if (R1 >= r) break;
  }
  if (!best) return null;
  const { W, P, n } = best,
    keep = (p, s0, s1) => {
      let s = 0;
      return p.filter((v, i) => {
        if (i) s += dist2(p[i - 1], v);
        return s >= s0 && s <= s1;
      });
    };
  return [
    [...keep(pa, 0, La - W - 0.3), ...P.slice(0, n / 2 + 1)],
    [...P.slice(n / 2), ...keep(pb, W + 0.3, Lb)],
  ].map((l, i) => {
    if (i ? dist2(l[l.length - 1], pb[pb.length - 1]) > 1e-6 : dist2(l[0], pa[0]) > 1e-6)
      i ? l.push(pb[pb.length - 1]) : l.unshift(pa[0]);
    return l;
  });
}

/** Smallest radius of a line with short steps. */
const least = (P) => {
  let r = 1e9;
  for (let i = 1; i < P.length - 1; i++) {
    const a = atan2(P[i][1] - P[i - 1][1], P[i][0] - P[i - 1][0]),
      b = atan2(P[i + 1][1] - P[i][1], P[i + 1][0] - P[i][0]),
      d = abs(atan2(sin(b - a), cos(b - a)));
    r = min(r, (dist2(P[i - 1], P[i]) + dist2(P[i], P[i + 1])) / 2 / (d || 1e-9));
  }
  return r;
};
/** A street that leaves its junction p[0] in the new direction u: straight for r1 metres, then in an S back to its old course, with curves of at least radius r. Returns { p, m (metres that changed) } or null.
 *  most: the course may change so far along the line. */
export function swung(p, u, r1, r, most, steps) {
  const o = p[0],
    A = [o[0] + u[0] * r1, o[1] + u[1] * r1];
  for (const d of steps) {
    const m = r1 + d;
    if (m > most) return null;
    const B = pointAt(p, m),
      D = hypot(B.x - A[0], B.z - A[1]),
      h = D * 0.4,
      c = [A, [A[0] + u[0] * h, A[1] + u[1] * h], [B.x - B.dx * h, B.z - B.dz * h], [B.x, B.z]],
      n = max(6, ceil(D / 2.5));
    if (D < d * 0.6) continue;
    const P = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        v = 1 - t,
        k = [v * v * v, 3 * v * v * t, 3 * v * t * t, t * t * t];
      P.push([0, 1].map((q) => c.reduce((s, w, j) => s + w[q] * k[j], 0)));
    }
    if (least([o, ...P.slice(1)]) < r || least(P) < r) continue;
    let s = 0;
    return {
      p: [
        o,
        ...P,
        ...p.filter((q, i) => {
          if (i) s += dist2(p[i - 1], q);
          return s > m + 0.4;
        }),
      ],
      m,
    };
  }
  return null;
}

/** Moves a line sideways out of the ribbon of another one. o: line in the way, need: metres between the two centre lines. Returns { p, d0, d1 (shift of the ends), most } or null when nothing overlaps. */
export function pushed(p, o, need) {
  const L = polyLen(p),
    P = resample(p, 3),
    n = P.length,
    st = L / (n - 1),
    Lo = polyLen(o),
    hit = [];
  let most = 0;
  P.forEach((q, i) => {
    const c = closestOnLine(o, q[0], q[1]);
    if (c.d >= need || ((c.s < 0.01 || c.s > Lo - 0.01) && c.d > need * 0.7)) return;
    const d = need - c.d,
      h = pointAt(o, c.s),
      s = c.side >= 0 ? 1 : -1;
    hit.push({ s: i * st, d, x: h.dz * s, z: -h.dx * s });
    most = max(most, d);
  });
  if (!hit.length) return null;
  // one side only: a street that crosses the other road cannot be pushed away
  const h0 = hit.reduce((a, b) => (b.d > a.d ? b : a));
  if (hit.some((h) => h.x * h0.x + h.z * h0.z < 0.3)) return { p: null, most };
  const fade = 14 + most * 7,
    mv = P.map((_, i) => {
      let d = 0,
        h = null;
      for (const q of hit) {
        const v = abs(i * st - q.s) / fade;
        if (v >= 1) continue;
        const e = q.d * (0.5 + 0.5 * cos(Math.PI * v));
        if (e > d) {
          d = e;
          h = q;
        }
      }
      return h ? [h.x * d, h.z * d] : [0, 0];
    });
  return { p: P.map((q, i) => [q[0] + mv[i][0], q[1] + mv[i][1]]), d0: mv[0], d1: mv[n - 1], most };
}

/** Radius of the curves in plan by class: the smallest the road rules allow for the design speed. */ export const bow =
  (cls) => BOW[cls] ?? ROAD_LIST[cls].rmin;
const BOW = { [R.STREET]: 31, [R.LANE]: 16, [R.ALLEY]: 8 };
/** Radius of vertical curves (crest, sag) by class: the minimum of the road rules for the design speed, with a little reserve. */
const VR = {
  [R.TRUNK]: 1120,
  [R.BOULEVARD]: 780,
  [R.AVENUE]: 780,
  [R.COLLECTOR]: 500,
  [R.INDUSTRIAL]: 500,
  [R.MOUNTAIN]: 290,
};
/** Crests and sags of a run of road. s, y: distance and height of its points; mid(d) / end: radius between the junctions and in the last metres before one; hold(d): the height stays (level junctions,
 *  rails); low(d): lowest height; g(d): steepest grade. Returns null when the profile is smooth, otherwise { step, y } with a height every `step` metres. */
export function vertical(s, y, { cls, hold, low, g, a, b }) {
  const L = s[s.length - 1],
    n = max(4, ceil(L / 3.5)),
    h = L / n,
    big = VR[cls] || 0;
  if (L < 8) return null;
  let k = 1;
  const v = new Float64Array(n + 1),
    f = new Uint8Array(n + 1),
    c = new Float64Array(n + 1),
    lo = new Float64Array(n + 1),
    gm = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const d = i === n ? L : i * h;
    while (k < s.length - 1 && s[k] < d) k++;
    const t = (d - s[k - 1]) / (s[k] - s[k - 1] || 1);
    v[i] = y[k - 1] + (y[k] - y[k - 1]) * max(0, min(1, t));
    f[i] = i === 0 || i === n || hold(d) ? 1 : 0;
    const e = min(d - a, L - b - d),
      r = big ? (e < 24 ? 500 : big) : e < 14 ? 48 : 130;
    c[i] = (h * h) / r;
    lo[i] = min(v[i], low(d));
    gm[i] = g(d) * h;
  }
  for (let i = 1; i <= n; i++) gm[i] = max(gm[i], abs(v[i] - v[i - 1]));
  let bad = 0;
  for (let i = 1; i < n; i++) bad = max(bad, abs(v[i - 1] - 2 * v[i] + v[i + 1]) / c[i]);
  if (bad < 1.15) return null;
  for (let it = 0; it < 260; it++) {
    let most = 0;
    const fw = it & 1;
    for (let q = 1; q < n; q++) {
      const i = fw ? q : n - q,
        x = v[i - 1] - 2 * v[i] + v[i + 1],
        ex = abs(x) - c[i];
      if (ex <= 0) continue;
      most = max(most, ex / c[i]);
      const w0 = f[i - 1] ? 0 : 1,
        w1 = f[i] ? 0 : 4,
        w2 = f[i + 1] ? 0 : 1,
        w = w0 + w1 + w2;
      if (!w) continue;
      const m = (x > 0 ? ex : -ex) / w;
      v[i - 1] -= w0 * m;
      v[i] += (w1 / 2) * m;
      v[i + 1] -= w2 * m;
    }
    for (let q = 1; q <= n; q++) {
      const i = fw ? q : n + 1 - q,
        d = v[i] - v[i - 1],
        x = abs(d) - gm[i];
      if (x <= 0) continue;
      const m = d > 0 ? x : -x,
        w0 = f[i - 1] ? 0 : 1,
        w1 = f[i] ? 0 : 1;
      if (!(w0 + w1)) continue;
      v[i - 1] += (m * w0) / (w0 + w1);
      v[i] -= (m * w1) / (w0 + w1);
    }
    for (let i = 0; i <= n; i++) if (!f[i] && v[i] < lo[i]) v[i] = lo[i];
    if (most < 0.08) break;
  }
  return { step: h, y: v };
}
