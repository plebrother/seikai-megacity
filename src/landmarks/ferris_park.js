// 虹岛乐园 Niji Park: 115 m rainbow Ferris wheel, wooden and steel coasters, fairy-tale castle, log flume, drop tower, carousel.
// Local frame: main gate at the front (+z, sea side). The monorail (viaduct about 9 m up) enters over the back edge and ends at
// (55, -45): the promenade below it is a public strip without tall parts.
// Moving parts have their own buckets (ferris_wheel, ferris_cabins, ferris_spin_*, ferris_trains). They are complete static meshes;
// src/systems/ferris.js turns them when it runs. Nothing is drawn twice.
import { M } from '../../core/matids.js';
import { Rng } from '../../core/rng.js';
import { gardenTree, shrub, hedge } from '../../core/plantkit.js';

const TAU = Math.PI * 2,
  { sin, cos, hypot, max, min, abs, PI } = Math;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const l = hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp = (a, b, t) => a + (b - a) * t;
const segDist = (x, z, a, b) => {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    t = max(0, min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return hypot(x - a[0] - dx * t, z - a[1] - dz * t);
};

// ------------------------------------------------------------------------------------------------ small kit (also used by racecourse.js)
/** Horizontal convex quad of [x,z] corners in any order of turning, always facing up. */
export function flat(mb, a, b, c, d, y) {
  const s = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
    P = (p) => [p[0], y, p[1]];
  if (s < 0) mb.quad(P(a), P(b), P(c), P(d));
  else mb.quad(P(d), P(c), P(b), P(a));
}
/** Flat ring sector, r0 may be 0. */
export function ring(mb, cx, cz, r0, r1, y, seg = 24, a0 = 0, a1 = TAU, sx = 1, sz = 1) {
  const b = mb.nv;
  for (let i = 0; i <= seg; i++) {
    const a = a0 + ((a1 - a0) * i) / seg,
      c = cos(a) * sx,
      s = sin(a) * sz;
    for (const r of [r0, r1]) mb.v(cx + c * r, y, cz + s * r, 0, 1, 0, cx + c * r, cz + s * r);
  }
  for (let i = 0; i < seg; i++) {
    const k = b + i * 2;
    if (r0 > 0) mb.i3(k, k + 2, k + 1);
    mb.i3(k + 1, k + 2, k + 3);
  }
}
/** Ribbon of width w along [x,z] points at height y with thin side faces of height h. */
export function path(mb, pts, w, y, h = 0) {
  const n = pts.length,
    L = [],
    R = [];
  for (let i = 0; i < n; i++) {
    const a = pts[max(0, i - 1)],
      b = pts[min(n - 1, i + 1)],
      l = hypot(b[0] - a[0], b[1] - a[1]) || 1,
      nx = (b[1] - a[1]) / l,
      nz = -(b[0] - a[0]) / l;
    L.push([pts[i][0] + (nx * w) / 2, pts[i][1] + (nz * w) / 2]);
    R.push([pts[i][0] - (nx * w) / 2, pts[i][1] - (nz * w) / 2]);
  }
  for (let i = 0; i < n - 1; i++) {
    flat(mb, L[i], L[i + 1], R[i + 1], R[i], y);
    if (h) {
      const P = (p, v) => [p[0], v, p[1]];
      mb.quad(P(L[i + 1], y - h), P(L[i], y - h), P(L[i], y), P(L[i + 1], y));
      mb.quad(P(R[i], y - h), P(R[i + 1], y - h), P(R[i + 1], y), P(R[i], y));
    }
  }
}
/** Rounded polyline through [x,z] points. */
export function curve2(pts, n = 6) {
  const o = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p = [pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(pts.length - 1, i + 2)]];
    for (let k = 0; k < n; k++) {
      const t = k / n,
        t2 = t * t,
        t3 = t2 * t;
      o.push(
        [0, 1].map(
          (q) =>
            0.5 *
            (2 * p[1][q] +
              (p[2][q] - p[0][q]) * t +
              (2 * p[0][q] - 5 * p[1][q] + 4 * p[2][q] - p[3][q]) * t2 +
              (3 * p[1][q] - p[0][q] - 3 * p[2][q] + p[3][q]) * t3),
        ),
      );
    }
  }
  o.push(pts[pts.length - 1]);
  return o;
}
/** Sweeps a closed or open section [[side, up]...] (counter-clockwise seen along the heading) through frames { p, s, u }. */
export function sweep(mb, F, sec, open = false) {
  let v0 = 0;
  const n = sec.length;
  for (let e = 0; e < (open ? n - 1 : n); e++) {
    const a = sec[e],
      b = sec[(e + 1) % n],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      l = hypot(dx, dy) || 1,
      ns = dy / l,
      nu = -dx / l,
      base = mb.nv;
    let d = 0;
    F.forEach((f, i) => {
      if (i) d += hypot(f.p[0] - F[i - 1].p[0], f.p[1] - F[i - 1].p[1], f.p[2] - F[i - 1].p[2]);
      const N = [0, 1, 2].map((k) => f.s[k] * ns + f.u[k] * nu);
      for (const [q, w] of [
        [a, v0],
        [b, v0 + l],
      ])
        mb.v(
          f.p[0] + f.s[0] * q[0] + f.u[0] * q[1],
          f.p[1] + f.s[1] * q[0] + f.u[1] * q[1],
          f.p[2] + f.s[2] * q[0] + f.u[2] * q[1],
          N[0],
          N[1],
          N[2],
          w,
          d,
        );
    });
    for (let i = 0; i < F.length - 1; i++) {
      const k = base + i * 2;
      mb.i3(k, k + 2, k + 3);
      mb.i3(k, k + 3, k + 1);
    }
    v0 += l;
  }
}
export const rect = (s0, u0, s1, u1) => [
  [s0, u0],
  [s1, u0],
  [s1, u1],
  [s0, u1],
];
const CLOTH = [
    0xe85a4f, 0x3f7fd0, 0xf4f1ea, 0xf2c14e, 0x5fb0a0, 0xf29bb4, 0x7a6ac0, 0x4a5a78, 0xffffff, 0x8cc66e, 0xef8f4a,
  ],
  SKIN = [0xf6d3b8, 0xeec3a2, 0xd9a47e],
  HAIR = [0x4a4452, 0x6b4a3a, 0x8a6a4a, 0x55586a];
/** Standing or sitting figure, about 45 triangles standing. */
export function person(mb, x, y, z, yaw, r, sit = false) {
  const h = r.f(0.86, 1.06) * (r.chance(0.14) ? 0.68 : 1),
    top = r.pick(CLOTH),
    leg = r.pick([0x5a6e92, 0x4a5670, 0xcfc6b4, 0x8a93a8, 0xe6dfd2]),
    hair = r.pick(HAIR),
    skin = r.pick(SKIN);
  mb.setSeed(r.i(0, 255));
  mb.push().translate(x, y, z).rotateY(yaw).scale(h);
  if (sit) mb.use(leg).box(-0.17, 0.42, 0, 0.17, 0.58, 0.5, 'xXYZ').translate(0, -0.42, 0);
  else mb.use(leg).box(-0.16, 0, -0.1, 0.16, 0.8, 0.1, 'xXzZ');
  mb.use(top).cyl(0, 0.78, 0, 0.24, 0.66, 4, { r1: 0.17, cap: true, a0: PI / 4, a1: PI * 2.25 });
  mb.use(skin).cyl(0, 1.44, 0.02, 0.11, 0.24, 4, { r1: 0.115, cap: false, a0: PI / 4, a1: PI * 2.25 });
  mb.use(hair).cyl(0, 1.62, -0.02, 0.15, 0.15, 4, { r1: 0.085, a0: PI / 4, a1: PI * 2.25 });
  mb.pop();
}
export function lampPost(mb, x, z, y = 0, h = 4.6, hex = 0x5f7a9a) {
  mb.use(hex, M.METAL_PANEL).cyl(x, y, z, 0.16, 0.5, 6, { r1: 0.1, cap: false });
  mb.cyl(x, y + 0.5, z, 0.065, h - 0.5, 5, { cap: false });
  mb.box(x - 0.62, y + h - 0.42, z - 0.03, x + 0.62, y + h - 0.34, z + 0.03, 'xXyYzZ');
  for (const s of [-0.62, 0.62]) mb.use(0xfff1cf, M.EMISSIVE, 40).sphere(x + s, y + h - 0.12, z, 0.23, 6, 3);
}
export function bench(mb, x, z, yaw, y = 0) {
  mb.push()
    .translate(x, y, z)
    .rotateY(yaw)
    .use(0xb98a5e, M.WOOD)
    .box(-0.9, 0.4, -0.22, 0.9, 0.47, 0.24, 'xXyYzZ')
    .box(-0.9, 0.6, -0.3, 0.9, 0.92, -0.25, 'xXyYzZ')
    .use(0x6a7890)
    .box(-0.75, 0, -0.29, -0.67, 0.4, 0.2, 'xXzZ')
    .box(0.67, 0, -0.29, 0.75, 0.4, 0.2, 'xXzZ')
    .pop();
}
export function parasol(mb, x, z, hex, r, y = 0) {
  mb.use(0xe8ecf0).cyl(x, y, z, 0.04, 2.5, 4, { cap: false });
  const R = 1.5;
  for (let i = 0; i < 8; i++)
    mb.use(i % 2 ? 0xfaf7ee : hex).cyl(x, y + 2.15, z, R, 0.55, 1, {
      r1: 0.03,
      cap: false,
      a0: (i / 8) * TAU,
      a1: ((i + 1) / 8) * TAU,
    });
  mb.use(0xf4f1ea).cyl(x, y + 0.7, z, 0.55, 0.05, 8, { capBottom: true });
  for (let i = 0; i < 3; i++) {
    const a = r.f(0, 0.6) + (i / 3) * TAU;
    mb.use(0xe9d3b0, M.WOOD)
      .cbox(x + cos(a) * 0.95, y + 0.42, z + sin(a) * 0.95, 0.42, 0.05, 0.42, 'xXyYzZ')
      .cbox(x + cos(a) * 0.95, y, z + sin(a) * 0.95, 0.08, 0.42, 0.08, 'xXzZ');
  }
}
/** Railing along [x,z] points: posts and two bars. */
export function railing(mb, pts, y, h, hex, { step = 2.5, t = 0.05, bars = 2, mat = M.PLAIN } = {}) {
  mb.use(hex, mat);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i],
      b = pts[i + 1],
      L = hypot(b[0] - a[0], b[1] - a[1]),
      n = max(1, Math.round(L / step));
    for (let k = 0; k < n + (i === pts.length - 2 ? 1 : 0); k++)
      mb.cbox(lerp(a[0], b[0], k / n), y, lerp(a[1], b[1], k / n), t * 1.4, h - t / 2, t * 1.4, 'xXzZ');
    for (let k = 0; k < bars; k++) {
      const q = y + h * (1 - (k * 0.8) / bars);
      stick(mb, [a[0], q, a[1]], [b[0], q, b[1]], t);
    }
  }
}
/** Steps from height y0 (front, larger local z) up to y1; local frame, going up towards -z from z0. */
export function steps(mb, x0, x1, z0, y0, y1, hex, run = 0.32) {
  const n = max(1, Math.round((y1 - y0) / 0.17)),
    h = (y1 - y0) / n;
  mb.use(hex, M.STONE);
  for (let i = 0; i < n; i++)
    mb.box(x0, y0 + i * h, z0 - i * run - run, x1, y0 + (i + 1) * h, z0 - i * run, 'YZ').box(
      x0,
      y0,
      z0 - i * run - run,
      x1,
      y0 + (i + 1) * h,
      z0 - i * run,
      'xX',
    );
  return z0 - n * run;
}
const FONT = {
  N: [
    [0, 0, 0, 1],
    [0, 1, 1, 0],
    [1, 0, 1, 1],
  ],
  I: [[0.5, 0, 0.5, 1]],
  J: [
    [0.9, 1, 0.9, 0.25],
    [0.9, 0.25, 0.6, 0],
    [0.6, 0, 0.2, 0.08],
    [0.2, 0.08, 0.05, 0.3],
  ],
  P: [
    [0, 0, 0, 1],
    [0, 1, 0.8, 1],
    [0.8, 1, 0.95, 0.75],
    [0.95, 0.75, 0.8, 0.48],
    [0.8, 0.48, 0, 0.48],
  ],
  A: [
    [0, 0, 0.5, 1],
    [0.5, 1, 1, 0],
    [0.2, 0.35, 0.8, 0.35],
  ],
  R: [
    [0, 0, 0, 1],
    [0, 1, 0.8, 1],
    [0.8, 1, 0.95, 0.75],
    [0.95, 0.75, 0.8, 0.48],
    [0.8, 0.48, 0, 0.48],
    [0.45, 0.48, 1, 0],
  ],
  K: [
    [0, 0, 0, 1],
    [0.95, 1, 0, 0.4],
    [0.3, 0.6, 1, 0],
  ],
  Y: [
    [0, 1, 0.5, 0.5],
    [1, 1, 0.5, 0.5],
    [0.5, 0.5, 0.5, 0],
  ],
  W: [
    [0, 1, 0.25, 0],
    [0.25, 0, 0.5, 0.8],
    [0.5, 0.8, 0.75, 0],
    [0.75, 0, 1, 1],
  ],
  E: [
    [0, 0, 0, 1],
    [0, 1, 0.9, 1],
    [0, 0.5, 0.75, 0.5],
    [0, 0, 0.9, 0],
  ],
  S: [
    [0.95, 0.85, 0.6, 1],
    [0.6, 1, 0.2, 0.95],
    [0.2, 0.95, 0.1, 0.7],
    [0.1, 0.7, 0.9, 0.35],
    [0.9, 0.35, 0.75, 0.05],
    [0.75, 0.05, 0.05, 0.12],
  ],
  T: [
    [0, 1, 1, 1],
    [0.5, 1, 0.5, 0],
  ],
  U: [
    [0, 1, 0, 0.2],
    [0, 0.2, 0.3, 0],
    [0.3, 0, 0.7, 0],
    [0.7, 0, 1, 0.2],
    [1, 0.2, 1, 1],
  ],
  F: [
    [0, 0, 0, 1],
    [0, 1, 0.9, 1],
    [0, 0.5, 0.75, 0.5],
  ],
  '-': [[0.1, 0.5, 0.9, 0.5]],
};
/** Free standing letters of height h centred at x, standing on y, facing local +z. */
export function letters(mb, str, x, y, z, h, th = h * 0.16, dep = 0.35) {
  const w = h * 0.62,
    g = h * 0.28,
    W = str.length * (w + g) - g;
  [...str].forEach((c, i) => {
    for (const [a, b, d, e] of FONT[c] || []) {
      const X = x - W / 2 + i * (w + g);
      const v = abs(a - d) < 1e-6;
      mb.beam([X + a * w, y + b * h, z], [X + d * w, y + e * h, z], v ? th : dep, v ? dep : th);
    }
  });
}
/** Thin three-sided bar without ends, 6 triangles: lattice members, handrails, ties. */
export function stick(mb, a, b, w) {
  let dx = b[0] - a[0],
    dy = b[1] - a[1],
    dz = b[2] - a[2];
  const l = hypot(dx, dy, dz);
  if (l < 1e-4) return;
  dx /= l;
  dy /= l;
  dz /= l;
  let sx = -dz,
    sz = dx,
    q = hypot(sx, sz);
  if (q < 1e-3) {
    sx = 1;
    sz = 0;
    q = 1;
  }
  sx /= q;
  sz /= q;
  const u = [-sz * dy, sz * dx - sx * dz, sx * dy],
    k = w * 0.62,
    O = [
      [-1, -0.55],
      [1, -0.55],
      [0, 1.1],
    ].map(([c, d]) => [sx * c * k + u[0] * d * k, u[1] * d * k, sz * c * k + u[2] * d * k]);
  for (let i = 0; i < 3; i++) {
    const c = O[i],
      d = O[(i + 1) % 3];
    mb.quad(add(a, c), add(b, c), add(b, d), add(a, d));
  }
}
/** Sticks given as [a, b] pairs. */
export const bars = (mb, L, w) => {
  for (const [a, b] of L) stick(mb, a, b, w);
};

// ------------------------------------------------------------------------------------------------ tracks
/** Dense closed track through control points [x, z, y] or { p:[x,y,z], up }. Returns frames { p, t, s, u, d } about `step` m apart. */
function makeTrack(ctrl, step, { H, bank = 1, smooth = 6 } = {}) {
  const C = ctrl.map((c) => (Array.isArray(c) ? { p: [c[0], c[2], c[1]], up: null } : c)),
    n = C.length,
    D = [];
  for (let i = 0; i < n; i++) {
    const P = [C[(i + n - 1) % n].p, C[i].p, C[(i + 1) % n].p, C[(i + 2) % n].p],
      T = [0];
    for (let k = 0; k < 3; k++)
      T.push(T[k] + max(0.05, hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1], P[k + 1][2] - P[k][2]) ** 0.5));
    const L = hypot(P[2][0] - P[1][0], P[2][1] - P[1][1], P[2][2] - P[1][2]),
      m = max(2, Math.ceil(L));
    for (let k = 0; k < m; k++) {
      const t = lerp(T[1], T[2], k / m),
        g = (a, b, u, v) => a.map((q, j) => (q * (v - t) + b[j] * (t - u)) / (v - u));
      const A1 = g(P[0], P[1], T[0], T[1]),
        A2 = g(P[1], P[2], T[1], T[2]),
        A3 = g(P[2], P[3], T[2], T[3]),
        B1 = g(A1, A2, T[0], T[2]),
        B2 = g(A2, A3, T[1], T[3]),
        a = C[i].up,
        b = C[(i + 1) % n].up;
      D.push({
        p: g(B1, B2, T[1], T[2]),
        up: a && b ? unit(a.map((q, j) => lerp(q, b[j], k / m))) : a && !k ? a : null,
      });
    }
  }
  let S = 0;
  const cum = D.map((d, i) => {
    const v = S,
      e = D[(i + 1) % D.length].p;
    S += hypot(e[0] - d.p[0], e[1] - d.p[1], e[2] - d.p[2]);
    return v;
  });
  const N = Math.round(S / step),
    F = [];
  let j = 0;
  for (let i = 0; i < N; i++) {
    const s = (i * S) / N;
    while (j < D.length - 1 && cum[j + 1] <= s) j++;
    const a = D[j],
      b = D[(j + 1) % D.length],
      t = (s - cum[j]) / ((j + 1 < D.length ? cum[j + 1] : S) - cum[j]);
    F.push({ p: a.p.map((q, k) => lerp(q, b.p[k], t)), up: a.up || (t > 0.5 ? b.up : null), d: s });
  }
  for (let k = 0; k < smooth; k++) {
    const q = F.map((f, i) => {
      const a = F[(i + N - 1) % N].p,
        b = F[(i + 1) % N].p;
      return f.p.map((v, m) => v * 0.5 + (a[m] + b[m]) * 0.25);
    });
    F.forEach((f, i) => {
      f.p = q[i];
    });
  }
  let U = F.map((f, i) => {
    f.t = unit(add(F[(i + 1) % N].p, F[(i + N - 1) % N].p, -1));
    if (f.up) return f.up;
    const a = F[(i + N - 2) % N].p,
      b = F[(i + 2) % N].p,
      ax = b[0] + a[0] - 2 * f.p[0],
      az = b[2] + a[2] - 2 * f.p[2],
      k = 1 / (4 * step * step),
      v2 = 19.6 * max(3, H - f.p[1]),
      g = min(1.5, (hypot(ax, az) * k * v2) / 9.8) * bank,
      l = hypot(ax, az) || 1;
    return unit([(ax / l) * g, 1, (az / l) * g]);
  });
  for (let k = 0; k < 10; k++)
    U = U.map((u, i) =>
      F[i].up ? u : unit(u.map((v, m) => v * 0.5 + (U[(i + N - 1) % N][m] + U[(i + 1) % N][m]) * 0.25)),
    );
  F.forEach((f, i) => {
    f.s = unit(cross(f.t, U[i]));
    f.u = cross(f.s, f.t);
  });
  F.len = S;
  return F;
}
/** Teardrop loop starting at p, heading along +z (dir 1) or -z, drifting sideways by dx. */
function loopPts(x, y, z, dir, dx, rb, rt) {
  const o = [],
    n = 22;
  let f = 0,
    h = 0;
  const D = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU;
    D.push([f, h, a]);
    for (let k = 0; k < 8; k++) {
      const b = a + ((k + 0.5) / 8 / n) * TAU,
        r = lerp(rb, rt, ((1 - cos(b)) / 2) ** 0.6);
      f += cos(b) * r * (TAU / n / 8);
      h += sin(b) * r * (TAU / n / 8);
    }
  }
  for (const [q, e, a] of D) {
    const t = a / TAU,
      s = t * t * (3 - 2 * t);
    o.push({ p: [x + dx * s, y + e, z + dir * q], up: [0, cos(a), -dir * sin(a)] });
  }
  return o;
}
let CACHE = null;
/** All three tracks, computed once. Also used by src/systems/ferris.js. */
export function tracks() {
  if (CACHE) return CACHE;
  const lp = loopPts(167, 3.4, 52, 1, -6.5, 17, 7.2),
    e = lp[lp.length - 1].p,
    helix = [];
  for (let i = 0; i <= 18; i++) {
    const a = (i / 18) * 3 * PI,
      q = i / 18;
    helix.push([143 + cos(a) * lerp(17.5, 13, q), 104 + sin(a) * lerp(17.5, 13, q), lerp(17.5, 6.5, q)]);
  }
  const steel = makeTrack(
    [
      [104, 44, 4],
      [104, 60, 4],
      [104, 78, 4],
      [105, 94, 4.2],
      [110, 116, 4.6],
      [124, 133, 5],
      [146, 140, 5.4],
      [172, 138, 6],
      [190, 126, 7],
      [198, 108, 9.5],
      [199, 90, 17],
      [199, 70, 26],
      [199, 50, 35],
      [199, 34, 42],
      [198, 20, 45.5],
      [193, 7, 45.8],
      [184, 0, 45],
      [174, 3, 42],
      [169, 13, 33],
      [167.4, 24, 19],
      [167, 35, 8.5],
      [167, 44, 4],
      ...lp,
      [e[0], e[2] + 9, 5.5],
      ...helix,
      [130, 86, 5.4],
      [131, 66, 6.5],
      [133, 47, 12],
      [133, 29, 15.5],
      [127, 13, 15.5],
      [114, 5, 13.5],
      [102.5, 12, 10.5],
      [99.5, 24, 7],
      [102, 35, 4.6],
    ],
    2,
    { H: 49 },
  );
  const wood = makeTrack(
    [
      [98, -82, 3.6],
      [82, -82, 3.6],
      [64, -82, 3.6],
      [48, -84, 3.6],
      [34, -93, 3.8],
      [28, -110, 4],
      [29, -130, 4.4],
      [37, -145, 5],
      [52, -151, 7],
      [70, -151.5, 12.5],
      [96, -151.5, 22.5],
      [122, -151.5, 32.5],
      [138, -151.5, 38.4],
      [148, -151.3, 39.8],
      [158, -150.6, 37],
      [168, -149, 27.5],
      [178, -146, 15.5],
      [188, -140, 7],
      [196, -130, 5],
      [200, -116, 9],
      [201, -102, 17],
      [200.5, -88, 21.5],
      [200, -74, 18],
      [200, -60, 9.5],
      [199, -46, 6.5],
      [193, -33, 11],
      [180, -27, 17],
      [166, -31, 17],
      [159, -43, 11],
      [158, -58, 6],
      [158, -73, 9],
      [154, -88, 14.5],
      [144, -101, 15.5],
      [130, -107, 14],
      [114, -109, 11.5],
      [98, -110, 6.5],
      [82, -111, 7.5],
      [68, -112, 10.5],
      [54, -113.5, 9],
      [44, -120, 7],
      [44, -131, 6.4],
      [54, -138, 7],
      [70, -139, 9.8],
      [86, -138, 9],
      [100, -135, 5.8],
      [112, -127, 4.6],
      [119, -114, 4],
      [120, -100, 3.8],
      [114, -87, 3.6],
    ],
    2.7,
    { H: 42, bank: 0.55 },
  );
  const flume = makeTrack(
    [
      [-92, 26, 2.4],
      [-108, 31, 2.4],
      [-130, 33, 2.35],
      [-156, 32, 2.3],
      [-180, 24, 2.25],
      [-195, 6, 2.2],
      [-198, -18, 2.2],
      [-198, -34, 3.2],
      [-198, -52, 10.5],
      [-197, -66, 15.6],
      [-192, -82, 16.2],
      [-180, -98, 16.1],
      [-162, -106, 16],
      [-144, -105, 16.4],
      [-130, -101, 19.5],
      [-118, -96, 23.2],
      [-109, -87, 24.6],
      [-106, -76, 24.4],
      [-106, -68, 21],
      [-106, -58, 14],
      [-106, -47, 6.4],
      [-106, -38, 1.9],
      [-106, -26, 1.45],
      [-105, -8, 1.45],
      [-100, 4, 1.7],
      [-86, 10, 2.1],
      [-83, 19, 2.4],
    ],
    2.2,
    { H: 3, bank: 0, smooth: 4 },
  );
  return (CACHE = { steel, wood, flume });
}
const nearIdx = (F, x, z) =>
  F.reduce(
    (b, f, i) => {
      const d = hypot(f.p[0] - x, f.p[2] - z);
      return d < b[1] ? [i, d] : b;
    },
    [0, 1e9],
  )[0];
/** Trains: cars per train, spacing and start index on the track. */
export const TRAINS = [
  { track: 'steel', car: 'steel', n: 6, gap: 2.6, at: [167.2, 28] },
  { track: 'wood', car: 'wood', n: 7, gap: 2.9, at: [172, -148] },
  { track: 'wood', car: 'wood', n: 7, gap: 2.9, at: [72, -82] },
  ...[
    [-150, 32.4],
    [-196, 0],
    [-198, -58],
    [-172, -102],
    [-106, -61],
    [-106, -14],
  ].map((at) => ({ track: 'flume', car: 'log', n: 1, gap: 4, at })),
];
/** Frame at distance d on a closed track, interpolated. */
export function frameAt(F, d) {
  const N = F.length,
    q = ((((d % F.len) + F.len) % F.len) / F.len) * N,
    i = Math.floor(q) % N,
    a = F[i],
    b = F[(i + 1) % N],
    t = q - Math.floor(q),
    m = (k) => a[k].map((v, j) => lerp(v, b[k][j], t));
  return { p: m('p'), t: unit(m('t')), s: unit(m('s')), u: unit(m('u')) };
}
/** Matrix rows (3x4) of an object with +z along the track and +y along the track normal. */
export const basis = (f, y = 0) => [
  -f.s[0],
  f.u[0],
  f.t[0],
  f.p[0] + f.u[0] * y,
  -f.s[1],
  f.u[1],
  f.t[1],
  f.p[1] + f.u[1] * y,
  -f.s[2],
  f.u[2],
  f.t[2],
  f.p[2] + f.u[2] * y,
];
export function buildCar(mb, kind, lead, r) {
  const seat = (z, n = 2, y = 0.35) => {
    for (let i = 0; i < n; i++) person(mb, (i - (n - 1) / 2) * 0.72, y - 0.35, z, 0, r, true);
  };
  mb.setSeed(40);
  if (kind === 'log') {
    mb.use(0xa9744a, M.WOOD).cyl(0, -0.02, 0, 0.62, 0.62, 8, { r1: 0.78, cap: false, capBottom: false });
    mb.box(-0.72, 0, -1.7, 0.72, 0.62, 1.5, 'xXzZ').use(0x8a5c3a, M.WOOD).box(-0.72, 0.12, -1.7, 0.72, 0.16, 1.5, 'Y');
    mb.use(0xe2bd8e).cbox(0, 0.05, 1.56, 1.1, 0.5, 0.12, 'xXYZ');
    seat(-0.9, 2, 0.3);
    seat(0.35, 2, 0.3);
    return;
  }
  const c = kind === 'steel' ? 0xf5c52e : 0xc8423a,
    t = kind === 'steel' ? 0x2f6fc8 : 0xf0d9a8;
  mb.use(c, M.METAL_PANEL)
    .box(-0.78, 0.12, -1.12, 0.78, 0.42, 1.12, 'xXyYzZ')
    .box(-0.78, 0.42, -1.12, 0.78, 1.2, -0.95, 'xXYzZ')
    .use(t, M.METAL_PANEL)
    .box(-0.8, 0.44, -0.95, -0.7, 0.8, 1.05, 'xXYZ')
    .box(0.7, 0.44, -0.95, 0.8, 0.8, 1.05, 'xXYZ');
  if (lead) {
    mb.use(c, M.METAL_PANEL).quad([-0.78, 0.42, 1.12], [0.78, 0.42, 1.12], [0.62, 0.95, 0.72], [-0.62, 0.95, 0.72]);
    mb.quad([-0.78, 0.12, 1.12], [0.78, 0.12, 1.12], [0.5, 0.3, 1.7], [-0.5, 0.3, 1.7]).quad(
      [-0.5, 0.3, 1.7],
      [0.5, 0.3, 1.7],
      [0.78, 0.42, 1.12],
      [-0.78, 0.42, 1.12],
    );
    mb.tri([0.78, 0.12, 1.12], [0.78, 0.42, 1.12], [0.5, 0.3, 1.7]);
    mb.tri([-0.78, 0.42, 1.12], [-0.78, 0.12, 1.12], [-0.5, 0.3, 1.7]);
    mb.use(0xfff3d0, M.EMISSIVE, 60).cbox(0, 0.5, 1.0, 0.5, 0.16, 0.2, 'xXYZ');
  }
  seat(0.1, 2, 0.45);
  mb.use(0x55606e).box(-0.6, -0.05, -0.8, 0.6, 0.12, -0.5, 'xXyzZ').box(-0.6, -0.05, 0.5, 0.6, 0.12, 0.8, 'xXyzZ');
}

// ------------------------------------------------------------------------------------------------ Ferris wheel
export const WHEEL = { x: -134, y: 60.4, z: 86, R: 53.6, n: 40, period: 300 };
export const RAINBOW = [
  0xf2606a, 0xf58a4e, 0xf7c948, 0x9ad04f, 0x4fc08a, 0x46bcd8, 0x5b8df0, 0x9a7be8, 0xe87ac4, 0xf2607f,
];
const hue = (t) => {
  const q = (((t % 1) + 1) % 1) * RAINBOW.length,
    i = Math.floor(q),
    a = RAINBOW[i % 10],
    b = RAINBOW[(i + 1) % 10],
    f = q - i;
  return [16, 8, 0].reduce((o, s) => o | (Math.round(lerp((a >> s) & 255, (b >> s) & 255, f)) << s), 0);
};
export const cabinHue = (i) => RAINBOW[i % 10];
/** Hanging cabin, origin at its pivot. part 'body' takes the tint, 'trim' is neutral. */
export function buildCabin(mb, part, hex, lod) {
  if (lod) {
    if (part === 'body') mb.use(hex, M.METAL_PANEL).cyl(0, -2.86, 0, 1.35, 2.3, 4, { r1: 0.6, cap: false });
    return;
  }
  const s = 8;
  if (part === 'body') {
    mb.use(hex, M.METAL_PANEL).cyl(0, -2.62, 0, 1.16, 0.95, s, { r1: 1.3, cap: false });
    mb.cyl(0, -2.86, 0, 0.62, 0.24, s, { r1: 1.16, cap: false, capBottom: true });
    mb.cyl(0, -0.74, 0, 1.34, 0.34, s, { r1: 0.7, cap: false, capBottom: true });
    mb.cyl(0, -0.4, 0, 0.7, 0.14, s, { r1: 0.2 });
    return;
  }
  mb.use(0xa8d4ee, M.GLASS).cyl(0, -1.67, 0, 1.17, 0.93, s, { cap: false });
  mb.use(0xf7f5ee).cyl(0, -1.74, 0, 1.33, 0.09, s, { capBottom: true });
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * TAU;
    mb.push().rotateY(a).box(-0.05, -1.65, 1.12, 0.05, -0.74, 1.24, 'xXZ').pop();
  }
  mb.use(0xe8ecf0, M.METAL_PANEL)
    .cbox(0, -0.27, 0, 0.16, 0.2, 0.5, 'xXzZ')
    .box(-0.09, -0.09, -1.55, 0.09, 0.09, 1.55, 'xXyYzZ');
  mb.use(0xfff0c8, M.EMISSIVE, 30).cyl(0, -0.8, 0, 0.35, 0.05, 6, { cap: false, capBottom: true });
}
/** Flat ring band r0..r1 between z0 and z1 in the wheel plane, one colour per sector; sectors share their borders. */
function band(w, x, y, z, r0, r1, z0, z1, n, sub, col) {
  for (let i = 0; i < n * sub; i++) {
    const a = (i / n / sub) * TAU,
      b = ((i + 1) / n / sub) * TAU,
      P = (r, q, t) => [x + cos(q) * r, y + sin(q) * r, z + t];
    w.use(col(Math.floor(i / sub) / n), M.NEON);
    w.quad(P(r0, a, z1), P(r1, a, z1), P(r1, b, z1), P(r0, b, z1))
      .quad(P(r1, a, z0), P(r0, a, z0), P(r0, b, z0), P(r1, b, z0))
      .quad(P(r1, a, z1), P(r1, a, z0), P(r1, b, z0), P(r1, b, z1))
      .quad(P(r0, a, z0), P(r0, a, z1), P(r0, b, z1), P(r0, b, z0));
  }
}
function wheel(out, lod) {
  const { x, y, z, R, n } = WHEEL,
    w = out.mesh('ferris_wheel'),
    P = (r, a, q) => [x + cos(a) * r, y + sin(a) * r, z + q],
    loop = (r, q, seg, a0 = 0, a1 = TAU) =>
      Array.from({ length: seg + 1 }, (_, i) => P(r, a0 + ((a1 - a0) * i) / seg, q));
  const W = 0xf8f6f0;
  w.setSeed(11);
  if (lod) {
    w.use(W);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * TAU,
        q = i % 2 ? 2 : -2;
      stick(w, P(3, a, q * 1.8), P(48.6, a, q), 0.55);
    }
    for (const q of [-3.1, 2.7]) band(w, x, y, z, 45.2, 50.2, q, q + 0.4, 28, 1, hue);
    w.use(0xf2b8cc)
      .push()
      .translate(x, y, z - 6.5)
      .rotateX(PI / 2)
      .cyl(0, 0, 0, 3.2, 13, 8, { capBottom: true })
      .pop();
    const c = out.mesh('ferris_cabins');
    for (let i = 0; i < n; i++) {
      const p = P(R, (i / n) * TAU, 0);
      c.setSeed(i * 6);
      c.push().translate(...p);
      buildCabin(c, 'body', cabinHue(i), 1);
      c.pop();
    }
    return;
  }
  w.use(W, M.METAL_PANEL);
  for (const q of [-2.1, 2.1]) {
    w.tube(loop(50.6, q, 80), 0.3, 5);
    w.tube(loop(46.4, q * 0.86, 80), 0.24, 4);
    w.tube(loop(18, q * 1.9, 30), 0.14, 4);
    w.tube(loop(32.5, q * 1.38, 48), 0.16, 4);
  }
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU,
      b = ((i + 0.5) / n) * TAU,
      c = ((i + 1) / n) * TAU;
    for (const s of [-1, 1]) {
      w.use(W, M.METAL_PANEL);
      bars(
        w,
        [
          [P(46.4, a, s * 1.81), P(50.6, b, s * 2.1)],
          [P(50.6, b, s * 2.1), P(46.4, c, s * 1.81)],
          [P(46.4, a, s * 1.81), P(50.6, a, s * 2.1)],
        ],
        0.16,
      );
      w.beam(P(50.6, a, s * 2.1), P(R + 0.1, a, s * 1.62), 0.2, 0.36);
    }
    w.use(W, M.METAL_PANEL);
    bars(
      w,
      [
        [P(46.4, a, -1.81), P(46.4, a, 1.81)],
        [P(46.4, a, -1.81), P(46.4, c, 1.81)],
      ],
      0.14,
    );
  }
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU,
      a2 = ((i + 0.5) / 20) * TAU;
    for (const s of [-1, 1]) {
      w.use(W, M.METAL_PANEL);
      w.tube([P(3.2, a, s * 5.2), P(46.4, a, s * 1.81)], 0.19, 6);
      w.tube([P(18, a, s * 3.99), P(32.5, a2, s * 2.9), P(46.4, ((i + 1) / 20) * TAU, s * 1.81)], 0.09, 4);
      w.tube([P(18, ((i + 1) / 20) * TAU, s * 3.99), P(32.5, a2, s * 2.9), P(46.4, a, s * 1.81)], 0.09, 4);
      w.use(hue(i / 20), M.NEON).tube([P(6, a, s * 5.42), P(45, a, s * 2.28)], 0.12, 5);
    }
  }
  for (const q of [-2.72, 2.5]) band(w, x, y, z, 47.4, 49.5, q, q + 0.22, 40, 3, hue);
  // hub with a flower of ten petals on both faces
  w.use(0xf2b8cc, M.METAL_PANEL)
    .push()
    .translate(x, y, z - 5.6)
    .rotateX(PI / 2)
    .cyl(0, 0, 0, 3.3, 11.2, 24, { capBottom: true })
    .pop();
  w.use(0xe8ecf0, M.METAL_PANEL)
    .push()
    .translate(x, y, z - 7.4)
    .rotateX(PI / 2)
    .cyl(0, 0, 0, 1.5, 14.8, 16, { capBottom: true })
    .pop();
  for (const s of [-1, 1])
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU,
        h = 0.31,
        q = s * 5.75,
        pts = [
          P(1.7, a - h * 0.5, q),
          P(4.6, a - h * 0.85, q),
          P(5.7, a, q),
          P(4.6, a + h * 0.85, q),
          P(1.7, a + h * 0.5, q),
        ];
      w.use(RAINBOW[i], M.EMISSIVE, 30);
      const O = s > 0 ? pts : pts.slice().reverse();
      w.quad(O[0], O[1], O[3], O[4]);
      w.tri(O[1], O[2], O[3]);
    }
  const c = out.mesh('ferris_cabins');
  for (let i = 0; i < n; i++) {
    const p = P(R, (i / n) * TAU, 0);
    c.setSeed((i * 37) & 255);
    c.push().translate(...p);
    buildCabin(c, 'body', cabinHue(i), 0);
    buildCabin(c, 'trim', 0, 0);
    c.pop();
  }
}
function wheelBase(mb, lod, r) {
  const { x, y, z } = WHEEL;
  mb.setSeed(21).use(0xf4f1ea, M.METAL_PANEL);
  for (const s of [-1, 1]) {
    const top = [x, y, z + s * 7.1];
    for (const e of [-1, 1]) {
      const foot = [x + e * 25, 0.8, z + s * 15.5];
      if (lod) mb.beam(foot, top, 2, 2, false);
      else {
        mb.use(0xf4f1ea, M.METAL_PANEL).tube([foot, top], 1.15, 12);
        mb.use(RAINBOW[e > 0 ? 6 : 8], M.NEON).tube(
          [add(foot, [0, 4, s * 1.25]), add(top, [0, -3, s * 1.25])],
          0.12,
          5,
        );
        mb.use(0xcbd3da, M.CONCRETE).cbox(foot[0], 0, foot[2], 5.4, 1.5, 5.4);
      }
    }
    for (const [h, t] of [
      [21, 0.34],
      [39, 0.64],
    ]) {
      const f = 25 * (1 - t),
        q = z + s * lerp(15.5, 7.1, t);
      mb.use(0xf4f1ea, M.METAL_PANEL);
      lod
        ? mb.beam([x - f, h, q], [x + f, h, q], 1, 1.2, false)
        : mb.tube(
            [
              [x - f, h, q],
              [x + f, h, q],
            ],
            0.55,
            8,
          );
    }
    if (!lod) {
      mb.use(0xe8ecf0, M.METAL_PANEL)
        .push()
        .translate(x, y, z + s * 7.1 - 1.1)
        .rotateX(PI / 2)
        .cyl(0, 0, 0, 2.3, 2.2, 20, { capBottom: true })
        .pop();
      bars(
        mb.use(0xf4f1ea, M.METAL_PANEL),
        [
          [
            [x - 16.5, 21, z + s * 12.64],
            [x, 39, z + s * 10.12],
          ],
          [
            [x + 16.5, 21, z + s * 12.64],
            [x, 39, z + s * 10.12],
          ],
        ],
        0.6,
      );
    }
  }
  // station: shop floor, boarding deck at 3.6 m, canopies either side of the cabins, stairs towards the sea
  mb.setSeed(23);
  const X0 = x - 17,
    X1 = x + 17,
    deck = 3.6;
  mb.use(0xf6ead9, M.PLASTER);
  if (lod) {
    mb.box(X0, 0, z - 6, X1, deck, z + 12);
    mb.use(0xf28fa8).box(X0, 6.8, z + 3.4, X1, 7.4, z + 12, 'xXyYzZ');
    return;
  }
  mb.facadeBox(
    X0,
    z - 6,
    X1,
    z + 12,
    0,
    deck,
    { f: M.STORE_GLASS, b: M.PLASTER, l: M.STORE_GLASS, r: M.STORE_GLASS },
    3.4,
    3.6,
    0xf6ead9,
  );
  mb.use(0xe2c9b0, M.PAVING).box(X0, deck, z - 6, X1, deck, z + 12, 'Y');
  mb.use(0xf2c33c)
    .box(x - 9, deck + 0.03, z - 2.6, x + 9, deck + 0.03, z - 2.2, 'Y')
    .box(x - 9, deck + 0.03, z + 2.2, x + 9, deck + 0.03, z + 2.6, 'Y');
  railing(
    mb,
    [
      [X0 + 0.2, z + 5],
      [X0 + 0.2, z - 5.8],
      [X1 - 0.2, z - 5.8],
      [X1 - 0.2, z + 5],
    ],
    deck,
    1.1,
    0xffffff,
  );
  for (let i = 0; i < 3; i++)
    railing(
      mb,
      [
        [x - 9 + (i % 2) * 2, z + 4.4 + i * 1.4],
        [x + 7 + (i % 2) * 2, z + 4.4 + i * 1.4],
      ],
      deck,
      1,
      0x7fb2e0,
      { bars: 1 },
    );
  for (const px of [-15.5, -5, 5, 15.5])
    for (const pz of [4, 11.2]) mb.use(0xffffff, M.METAL_PANEL).cyl(x + px, deck, z + pz, 0.16, 3.2, 8, { cap: false });
  mb.use(0xf28fa8, M.ROOF_METAL);
  const n = 17;
  for (let i = 0; i < n; i++) {
    mb.use(i % 2 ? 0xfaf7ee : 0xf28fa8, M.ROOF_METAL);
    const a = X0 + (i * 34) / n,
      b = X0 + ((i + 1) * 34) / n;
    mb.quad([a, 6.8, z + 12.8], [b, 6.8, z + 12.8], [b, 7.9, z + 7.6], [a, 7.9, z + 7.6]).quad(
      [a, 7.9, z + 7.6],
      [b, 7.9, z + 7.6],
      [b, 7, z + 3.2],
      [a, 7, z + 3.2],
    );
    mb.quad([b, 6.8, z + 12.8], [a, 6.8, z + 12.8], [a, 7.9, z + 7.6], [b, 7.9, z + 7.6]).quad(
      [b, 7.9, z + 7.6],
      [a, 7.9, z + 7.6],
      [a, 7, z + 3.2],
      [b, 7, z + 3.2],
    );
    mb.tri([a, 6.8, z + 12.8], [(a + b) / 2, 6.35, z + 12.8], [b, 6.8, z + 12.8]);
    mb.tri([b, 6.8, z + 12.8], [(a + b) / 2, 6.35, z + 12.8], [a, 6.8, z + 12.8]);
  }
  for (const e of [-1, 1]) steps(mb, x + e * 12 - 2.5, x + e * 12 + 2.5, z + 12 + 21 * 0.32, 0.1, deck, 0xd9d3ca);
  mb.use(0xffffff, M.EMISSIVE, 60);
  letters(mb, 'NIJI', x, 8.1, z + 9, 2.6, 0.42, 0.4);
  for (let i = 0; i < 17; i++)
    person(mb, x + r.f(-14, 14), deck, z + (r.chance(0.7) ? r.f(3.2, 10.5) : r.f(-5, -3)), r.f(0, TAU), r);
}

// ------------------------------------------------------------------------------------------------ castle
const ROOF = 0x3fa0aa,
  ROOF2 = 0xe58a7a,
  GOLD = 0xeec25a,
  WALL = 0xfaf1ea,
  WALL2 = 0xf5dfe2,
  BASE = 0xcfc5cf;
/** Tall window with a round head in the local xy plane facing +z: frame plate and pane, 4 and 8 cm proud. */
function archWin(mb, x, y, z, w, h, hex = 0xffe6a6, frame = 0xffffff) {
  const P = (k, q) => {
    const o = [
      [x - w / 2 - k, y - k, z + q],
      [x + w / 2 + k, y - k, z + q],
    ];
    for (let i = 0; i <= 5; i++) {
      const a = (i / 5) * PI;
      o.push([x + cos(a) * (w / 2 + k), y + h - w / 2 + sin(a) * (w / 2 + k), z + q]);
    }
    return o;
  };
  for (const [k, q, c, m] of [
    [0.16, 0.05, frame, M.PLASTER],
    [0, 0.1, hex, M.EMISSIVE],
  ]) {
    mb.use(c, m, 40);
    const p = P(k, q);
    for (let i = 1; i < p.length - 1; i++) mb.tri(p[0], p[i], p[i + 1]);
  }
}
function flag(mb, x, y, z, h, hex) {
  mb.use(GOLD)
    .cyl(x, y, z, 0.07, h, 4, { cap: false })
    .sphere(x, y + h, z, 0.16, 5, 3);
  const a = [x + 0.08, y + h - 0.15, z],
    b = [x + 2.3, y + h - 0.75, z + 0.35],
    c = [x + 0.08, y + h - 1.4, z];
  mb.use(hex).tri(a, c, b).tri(a, b, c);
}
function tower(
  mb,
  x,
  z,
  r,
  y0,
  h,
  rh,
  { roof = ROOF, wall = WALL, seg = 16, lod = 0, win = 2, crown = true, fl = true, y1 = null } = {},
) {
  const top = y0 + h;
  if (lod) {
    mb.use(wall, M.PLASTER).cyl(x, y0, z, r, h, 6, { cap: false });
    mb.use(roof, M.ROOF_TILE).cyl(x, top - 0.3, z, r * 1.42, rh, 6, { r1: 0, cap: false });
    return;
  }
  mb.use(wall, M.PLASTER).cyl(x, y0, z, r, h - 3.4, seg, { cap: false });
  mb.cyl(x, top - 3.4, z, r, 0.9, seg, { r1: r * 1.2, cap: false }).cyl(x, top - 2.5, z, r * 1.2, 2.5, seg, {
    cap: false,
  });
  mb.use(GOLD, M.EMISSIVE).cyl(x, top - 2.62, z, r * 1.2 + 0.09, 0.26, seg, { capBottom: true });
  mb.use(BASE, M.STONE).cyl(x, y0, z, r + 0.12, 1.1, seg, { r1: r + 0.05 });
  if (crown)
    for (let i = 0; i < seg; i += 2) {
      const a = ((i + 0.5) / seg) * TAU;
      mb.push().translate(x, 0, z).rotateY(a);
      archWin(mb, 0, top - 2.05, r * 1.2 * cos(PI / seg) + 0.02, min(0.62, r * 0.24), 1.45);
      mb.pop();
    }
  const k = rh / 10;
  mb.use(roof, M.ROOF_TILE)
    .cyl(x, top, z, r * 1.42, 1.6 * k, seg, { r1: r * 1.04, cap: false, capBottom: true })
    .cyl(x, top + 1.6 * k, z, r * 1.04, 4.2 * k, seg, { r1: r * 0.47, cap: false })
    .cyl(x, top + 5.8 * k, z, r * 0.47, 4.2 * k, seg, { r1: 0.05, cap: false });
  mb.use(GOLD, M.EMISSIVE).cyl(x, top - 0.12, z, r * 1.42 + 0.06, 0.2, seg, { capBottom: true });
  mb.sphere(x, top + rh, z, 0.28, 6, 4);
  if (fl) flag(mb, x, top + rh, z, 2.6, roof === ROOF ? 0xf28fa8 : 0xf7c948);
  for (let j = 0; j < win; j++) {
    const yy = lerp(y1 ?? y0 + 2.5, top - 6, win > 1 ? j / (win - 1) : 0.6);
    for (let i = 0; i < 4; i++) {
      mb.push()
        .translate(x, 0, z)
        .rotateY(((i * 4 + 0.5 + j * 2) / 16) * TAU);
      archWin(mb, 0, yy, r * cos(PI / seg) + 0.02, min(0.8, r * 0.3), 1.9);
      mb.pop();
    }
  }
}
function battlement(mb, a, b, y, t, hex) {
  const L = hypot(b[0] - a[0], b[1] - a[1]),
    n = max(2, Math.round(L / 1.7)),
    yaw = Math.atan2(b[0] - a[0], b[1] - a[1]) - PI / 2;
  mb.use(hex, M.PLASTER);
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n;
    mb.push()
      .translate(lerp(a[0], b[0], k), y, lerp(a[1], b[1], k))
      .rotateY(yaw)
      .cbox(0, 0, 0, 0.95, 0.85, t);
    mb.pop();
  }
}
function dormer(mb, x, y, z, w, yaw) {
  mb.push()
    .translate(x, y, z)
    .rotateY(yaw)
    .use(WALL, M.PLASTER)
    .box(-w / 2, 0, -2, w / 2, 1.9, 0, 'xXZ');
  mb.use(ROOF, M.ROOF_TILE).gable(-w / 2, -2, w / 2, 0, 1.9, w * 0.75, {
    axis: 'z',
    over: 0.22,
    th: 0.12,
    gableHex: WALL,
  });
  archWin(mb, 0, 0.3, 0.02, w * 0.45, 1.6);
  mb.pop();
}
/** Raised basin with an oval rim; water 15 cm below the coping. inner = share of the radius hidden under what stands in it. */
export function basin(mb, cx, cz, rx, rz, h, seg, { inner = 0, rim = 0.5, stone = 0xe4ded4, water = 0x7cc8ee } = {}) {
  mb.use(water, M.WATER_STILL);
  ring(mb, cx, cz, inner, 1, h - 0.15, seg, 0, TAU, rx, rz);
  const E = (k, i) => {
    const a = (i / seg) * TAU;
    return [cx + cos(a) * (rx + k), cz + sin(a) * (rz + k)];
  };
  mb.use(stone, M.STONE);
  for (let i = 0; i < seg; i++) {
    const a = E(0, i),
      b = E(0, i + 1),
      c = E(rim, i),
      d = E(rim, i + 1),
      P = (p, y) => [p[0], y, p[1]];
    flat(mb, a, b, d, c, h);
    mb.quad(P(d, 0), P(c, 0), P(c, h), P(d, h));
    mb.quad(P(a, h - 0.15), P(b, h - 0.15), P(b, h), P(a, h));
  }
}
function castle(mb, lod, r) {
  mb.push().translate(15, 0, -11).setSeed(31);
  const B = 3.6;
  const oct = (a, b, c) => [
      [-a + c, b],
      [a - c, b],
      [a, b - c],
      [a, -b + c],
      [a - c, -b],
      [-a + c, -b],
      [-a, -b + c],
      [-a, b - c],
    ],
    lo = oct(24.5, 17.5, 6),
    hi = oct(23, 16, 5.6);
  mb.use(BASE, M.TATAMI_STONE);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8,
      P = (p, y) => [p[0], y, p[1]];
    mb.quad(P(lo[i], 0), P(lo[j], 0), P(hi[j], B), P(hi[i], B));
  }
  mb.use(0xe6dccf, M.PAVING).poly(hi, B);
  basin(mb, 0, 3, 34, 27, 0.75, lod ? 16 : 48, { inner: 0.55 });
  const T = [
    // x, z, radius, base, height, roof height, options
    [-17.5, 11, 2.9, B, 13, 8, { roof: ROOF2, win: 1 }],
    [17.5, 11, 2.9, B, 13, 8, { roof: ROOF2, win: 1 }],
    [-17.5, -11, 2.9, B, 15.5, 8.5, { win: 1 }],
    [17.5, -11, 2.9, B, 14, 8.5, { roof: ROOF2, win: 1 }],
    [-5.2, 12.4, 2.5, B, 15.5, 8.5, { win: 1 }],
    [5.2, 12.4, 2.5, B, 15.5, 8.5, { win: 1 }],
    [0, -3.5, 4.1, B + 19, 21, 12.2, { win: 2, y1: B + 28 }],
    [-12.4, -4.6, 3, B, 31, 11, { win: 3, y1: B + 12 }],
    [12.6, -6.6, 2.7, B, 35.5, 10.5, { roof: ROOF2, win: 3, y1: B + 12 }],
    [-7.6, -11.6, 2.1, B, 28, 8.5, { win: 2, roof: ROOF2, y1: B + 12 }],
    [6, -11.4, 1.9, B, 24, 7.5, { win: 1 }],
    [13.6, 2.6, 2.2, B, 20.5, 8, { win: 2, y1: B + 9 }],
    [-13.4, 3.4, 2, B, 17.5, 7.5, { win: 1, roof: ROOF2 }],
  ];
  for (const [x, z, q, y, h, rh, o] of T) {
    mb.setSeed((40 + x * 7) & 255);
    tower(mb, x, z, q, y, h, rh, { lod, seg: q > 4 ? 20 : 16, wall: o.roof === ROOF2 ? WALL2 : WALL, ...o });
  }
  mb.setSeed(35).use(WALL2, M.PLASTER);
  const W = [
    [-17.5, 11, -5.2, 11],
    [5.2, 11, 17.5, 11],
    [17.5, -11, -17.5, -11],
    [-17.5, -11, -17.5, 11],
    [17.5, 11, 17.5, -11],
  ];
  for (const [a, b, c, d] of W) {
    const X = b === d,
      L = X ? [min(a, c), b - 0.7, max(a, c), b + 0.7] : [a - 0.7, min(b, d), a + 0.7, max(b, d)];
    mb.use(WALL2, M.PLASTER).box(L[0], B, L[1], L[2], B + 7, L[3], X ? 'YzZ' : 'xXY');
    if (lod) continue;
    mb.use(GOLD, M.EMISSIVE);
    X
      ? mb.box(L[0], B + 6.1, L[1] - 0.12, L[2], B + 6.4, L[3] + 0.12, 'yYzZ')
      : mb.box(L[0] - 0.12, B + 6.1, L[1], L[2] + 0.12, B + 6.4, L[3], 'xXyY');
    const n = hypot(c - a, d - b);
    battlement(
      mb,
      X ? [a, b + 0.42 * Math.sign(b)] : [a + 0.42 * Math.sign(a), b],
      X ? [c, d + 0.42 * Math.sign(b)] : [c + 0.42 * Math.sign(a), d],
      B + 7,
      0.5,
      WALL2,
    );
    for (let k = 0.5; k < n / 4.2 - 0.4; k++) {
      const t = (k * 4.2) / n;
      mb.push()
        .translate(lerp(a, c, t), 0, lerp(b, d, t))
        .rotateY(X ? (b > 0 ? 0 : PI) : a > 0 ? PI / 2 : -PI / 2);
      archWin(mb, 0, B + 2, 0.72, 0.8, 2.2);
      mb.pop();
    }
  }
  // gate between the two front towers
  mb.use(WALL, M.PLASTER).box(-3.4, B, 9.6, 3.4, B + 10.6, 12.6, 'YzZ');
  if (!lod) {
    mb.use(ROOF, M.ROOF_TILE).gable(-3.4, 9.6, 3.4, 12.6, B + 10.6, 3.4, { axis: 'x', over: 0.2, gableHex: WALL });
    archWin(mb, 0, B + 0.02, 12.62, 3.6, 5.6, 0xffd98c);
    mb.use(0x8f6a4a, M.WOOD);
    for (let i = -2; i <= 2; i++) mb.box(i * 0.68 - 0.06, B + 2.6, 12.78, i * 0.68 + 0.06, B + 5.2, 12.88, 'xXyZ');
    mb.box(-1.7, B + 3.2, 12.92, 1.7, B + 3.32, 13, 'yYZxX');
    archWin(mb, -1.6, B + 7.2, 12.62, 0.8, 2);
    archWin(mb, 1.6, B + 7.2, 12.62, 0.8, 2);
    for (const s of [-1, 1]) {
      mb.use(0xf28fa8).quad(
        [s * 3.0 - 0.55, B + 3.4, 12.9],
        [s * 3.0 + 0.55, B + 3.4, 12.9],
        [s * 3.0 + 0.55, B + 9.2, 12.9],
        [s * 3.0 - 0.55, B + 9.2, 12.9],
      );
      mb.use(GOLD).box(s * 3 - 0.7, B + 9.2, 12.6, s * 3 + 0.7, B + 9.34, 12.98, 'xXyYZ');
    }
  }
  // great hall with steep roof, corner turrets, clock gable
  const K = [-10, -9.5, 10, 3.5],
    H = B + 19;
  mb.setSeed(36).use(WALL, M.PLASTER).box(K[0], B, K[1], K[2], H, K[3], 'xXzZ');
  mb.use(ROOF, M.ROOF_TILE).hip(K[0], K[1], K[2], K[3], H, 10.5, { over: 0.7, th: 0.3 });
  if (lod) {
    mb.use(WALL).box(-3.8, B, 3.5, 3.8, B + 15, 6.4, 'xXZ');
    mb.use(ROOF, M.ROOF_TILE).gable(-3.8, 2, 3.8, 6.4, B + 15, 5.5, { axis: 'z', over: 0.3, gableHex: WALL });
    mb.pop();
    return;
  }
  mb.use(GOLD, M.EMISSIVE)
    .box(K[0] - 0.18, H - 1.5, K[1] - 0.18, K[2] + 0.18, H - 1.15, K[3] + 0.18, 'xXyYzZ')
    .box(K[0] - 0.12, B + 7.2, K[1] - 0.12, K[2] + 0.12, B + 7.45, K[3] + 0.12, 'xXyYzZ');
  mb.use(BASE, M.STONE).box(K[0] - 0.25, B, K[1] - 0.25, K[2] + 0.25, B + 1.2, K[3] + 0.25);
  for (let k = 0; k < 4; k++) {
    mb.push().rotateY(0);
    const side = k % 2,
      half = side ? 6.5 : 10,
      cz = -3;
    mb.translate(0, 0, side ? cz : 0).rotateY((k * PI) / 2);
    const zf = k === 0 ? K[3] : k === 2 ? -K[1] : 10;
    for (const y of [B + 2, B + 8.6, B + 13])
      for (const x of side ? [-4.6, -1.6, 1.6, 4.6] : [-8.2, -5.6, 5.6, 8.2, ...(k === 2 ? [-3, 0, 3] : [])])
        if (abs(x) < half) archWin(mb, x, y, zf + 0.02, 1.15, y > B + 12 ? 3 : 3.9);
    mb.pop();
  }
  for (const [x, z] of [
    [K[0], K[3]],
    [K[2], K[3]],
    [K[2], K[1]],
    [K[0], K[1]],
  ]) {
    mb.use(GOLD).cyl(x, H - 8.2, z, 0.12, 2.6, 12, { r1: 1.55, cap: false, capBottom: true });
    tower(mb, x, z, 1.55, H - 5.6, 9.6, 7, { seg: 12, win: 0, roof: ROOF2, wall: WALL });
  }
  mb.use(WALL, M.PLASTER).box(-3.8, B, 3.5, 3.8, B + 15, 6.4, 'xXZ');
  mb.use(ROOF, M.ROOF_TILE).gable(-3.8, 0, 3.8, 6.4, B + 15, 6, { axis: 'z', over: 0.4, th: 0.25, gableHex: WALL });
  mb.use(GOLD).box(-3.95, B + 14.5, 3.5, 3.95, B + 14.8, 6.55, 'xXyYZ');
  mb.push()
    .translate(0, B + 12.1, 6.42)
    .rotateX(PI / 2);
  mb.use(GOLD).cyl(0, 0, 0, 1.75, 0.16, 24);
  mb.use(0xfffaf0, M.EMISSIVE, 30).cyl(0, 0.16, 0, 1.48, 0.06, 24);
  for (let i = 0; i < 12; i++)
    mb.push()
      .rotateY((i / 12) * TAU)
      .use(0x5a6e92)
      .box(-0.05, 0.22, 1.05, 0.05, 0.27, 1.35)
      .pop();
  mb.use(0x4a5a78).push().rotateY(2.6).box(-0.06, 0.24, -0.15, 0.06, 0.32, 0.85).pop();
  mb.push().rotateY(-1.1).box(-0.05, 0.34, -0.15, 0.05, 0.4, 1.2).pop();
  mb.pop();
  for (const x of [-2.2, 0, 2.2]) archWin(mb, x, B + 6.9, 6.42, 1.1, 2.8);
  mb.use(0xf4efe6, M.STONE).box(-3.6, B + 6, 6.4, 3.6, B + 6.35, 8.2, 'xXyYZ');
  railing(
    mb,
    [
      [-3.4, 6.6],
      [-3.4, 8],
      [3.4, 8],
      [3.4, 6.6],
    ],
    B + 6.35,
    1,
    0xffffff,
    { step: 0.5, bars: 1 },
  );
  for (const s of [-1, 1])
    mb.use(0xf4efe6, M.STONE).beam([s * 3, B + 4.4, 6.4], [s * 3, B + 6.05, 7.8], 0.4, 0.4, false);
  archWin(mb, 0, B + 1.22, 6.42, 2.4, 4, 0xffd98c);
  for (const x of [-6.4, 6.4]) dormer(mb, x, H + 1.6, 2.7, 2, 0);
  for (const x of [-5, 0, 5]) dormer(mb, x, H + 1.6, -8.7, 2, PI);
  for (const s of [-1, 1]) dormer(mb, s * 9.2, H + 1.6, -3, 2, (s * PI) / 2);
  // covered bridge from the great tower to the east tower
  mb.use(WALL2, M.PLASTER).box(3.4, B + 27, -5.4, 10.6, B + 30, -3.2, 'yzZ');
  mb.use(ROOF2, M.ROOF_TILE).gable(3.4, -5.4, 10.6, -3.2, B + 30, 1.5, { axis: 'x', over: 0.25, gableHex: WALL2 });
  for (const x of [5, 7, 9]) archWin(mb, x, B + 27.8, -3.18, 0.8, 1.7);
  // bridge over the moat and the main stair
  const z1 = 17 + 17 * 0.32;
  mb.use(0xe4ded4, M.STONE).box(-3.4, 0.4, z1, 3.4, 0.86, 29.4, 'xXyY');
  steps(mb, -3.4, 3.4, 29.4 + 1.6, 0.12, 0.86, 0xd9d3ca, 0.4);
  steps(mb, -3.4, 3.4, z1, 0.86, B, 0xd9d3ca, (z1 - 16.03) / 16);
  for (const s of [-1, 1]) {
    mb.use(0xf4efe6, M.STONE).box(s * 3.4, 0.86, z1, s * 3.75, 1.75, 29.4, 'xXYzZ');
    for (const z of [z1 + 0.2, 29.2])
      mb.cbox(s * 3.575, 0, z, 0.8, 2.3, 0.8)
        .use(0xfff1cf, M.EMISSIVE, 40)
        .sphere(s * 3.575, 2.65, z, 0.36, 8, 5)
        .use(0xf4efe6, M.STONE);
  }
  for (let i = 0; i < 26; i++) {
    const a = r.f(0, TAU),
      x = cos(a) * 21.3,
      z = sin(a) * 14.6;
    if (abs(x) + abs(z) > 32 || (abs(x) < 7 && z > 0)) continue;
    i % 3 ? shrub(mb, x, B, z, r.f(0.5, 0.9), r) : gardenTree(mb, x, B + (i % 7) * 0.05, z, r.f(3, 5), r, 0, 'column');
  }
  for (const [x, z] of [
    [-9, 7.4],
    [9, 7.4],
    [-7.4, 9],
    [7.4, 9],
  ])
    gardenTree(mb, x, B, z, r.f(3.5, 4.5), r, 0, 'sakura');
  for (let i = 0; i < 14; i++)
    person(mb, r.f(-2.8, 2.8), i < 6 ? 0.86 : B, i < 6 ? r.f(z1 + 1, 28.5) : r.f(13.4, 15.2), r.f(0, TAU), r);
  mb.pop();
}

// ------------------------------------------------------------------------------------------------ ground plan
const PATHS = [
  [
    18.7,
    [
      [15, 127.9],
      [15, 60],
    ],
  ],
  [
    10,
    [
      [12, 112],
      [-30, 112],
      [-62, 110],
      [-100, 114],
      [-134, 115],
      [-176, 113],
    ],
  ],
  [
    9,
    [
      [20, 112],
      [48, 112],
      [70, 107],
      [85, 90],
      [89, 64],
      [84, 40],
      [60, 45],
      [36, 44],
    ],
  ],
  [
    9,
    [
      [0, 47],
      [-26, 60],
      [-56, 62],
      [-70, 78],
      [-80, 98],
      [-92, 113],
    ],
  ],
  [
    8,
    [
      [-56, 62],
      [-70, 44],
      [-67, 20],
      [-72, -8],
      [-78, -32],
      [-68, -56],
      [-44, -64],
      [-14, -52],
      [12, -47],
      [40, -33],
      [62, -20],
      [84, -6],
      [90, 14],
      [84, 40],
    ],
  ],
  [
    7,
    [
      [-3, 34],
      [-25, 24],
      [-27, -8],
      [-22, -34],
      [-14, -52],
    ],
  ],
  [
    8,
    [
      [88, 4],
      [108, -5],
      [122, -22],
      [124, -44],
      [110, -62],
      [92, -69],
    ],
  ],
  [
    6,
    [
      [-176, 113],
      [-196, 96],
      [-200, 70],
      [-196, 48],
      [-172, 42],
      [-140, 42],
      [-110, 42],
      [-72, 46],
    ],
  ],
  [
    5,
    [
      [121, -31],
      [138, -37],
      [153, -51],
      [160, -66],
      [165, -78],
    ],
  ],
].map(([w, p]) => ({ w, p: curve2(p) }));
const PROM = [
  [-179, -174.2],
  [100, -20],
]; // public promenade below the monorail
const DISCS = [
  [15, 42, 24],
  [-44, 83, 12],
  [-46, 41, 16],
  [-42, -34, 11],
  [60, 67.5, 12],
  [62, 91.5, 11],
  [64, 19, 12],
  [-134, 112, 15],
  [-46, 8, 15],
];
const BLOCK = [
  [-10, 58, 40, 126],
  [-24, 118, 54, 160],
  [-66, 124, 96, 160],
  [-166, 64, -102, 108],
  [-25, -44, 55, 22],
  [94, 36, 116, 86],
  [60, -92, 102, -70],
  [-116, -46, -94, 0],
  [-100, 18, -78, 38],
  [-64, -154, -4, -112],
  [186, 128, 206, 156],
  [-18, -119, 26, -96],
  [164, -122, 194, -58],
];
const onPath = (x, z, m = 0) =>
  PATHS.some((q) => q.p.some((a, i) => i && segDist(x, z, q.p[i - 1], a) < q.w / 2 + m)) ||
  segDist(x, z, ...PROM) < 14 + m;
const blocked = (x, z, m) =>
  onPath(x, z, m) ||
  DISCS.some((d) => hypot(x - d[0], z - d[1]) < d[2] + m) ||
  BLOCK.some((b) => x > b[0] - m && x < b[2] + m && z > b[1] - m && z < b[3] + m) ||
  hypot(x + 150, z + 52) < 40 + m;
const nearTrack = (x, z, m, y) => {
  const T = tracks();
  for (const F of [T.steel, T.wood, T.flume])
    for (const f of F) if (f.p[1] < y + 1.5 && hypot(f.p[0] - x, f.p[2] - z) < m) return true;
  return false;
};

function ground(mb, lod, r, L) {
  const w = L.w / 2,
    d = L.d / 2,
    y1 = lod ? 0.12 : 0.05,
    y2 = lod ? 0.26 : 0.1;
  mb.setSeed(1).use(0xcfd3d0, M.CONCRETE).box(-w, -2, -d, w, 0, d, 'xXzZ');
  mb.use(0xa6d27c, M.GRASS).box(-w, 0, -d, w, 0, d, 'Y');
  mb.use(0xecdcc6, M.PAVING);
  for (const q of PATHS) {
    const p = lod ? q.p.filter((_, i) => i % 6 === 0) : q.p;
    path(mb, p, q.w, y1);
  }
  const pu = unit([PROM[1][0] - PROM[0][0], 0, PROM[1][1] - PROM[0][1]]),
    pe = (q) => [PROM[1][0] + pu[2] * q, PROM[1][1] - pu[0] * q],
    pa = (q) => {
      const e = pe(q),
        t = (-159.9 - e[1]) / pu[2];
      return [e[0] + pu[0] * t, -159.9];
    };
  flat(mb, pa(-11), pe(-11), pe(11), pa(11), y1);
  for (const [i, D] of DISCS.entries()) {
    mb.use([0xf3e4d6, 0xf6dbe0, 0xdfeaf2, 0xe3e0ec, 0xf5e6c4, 0xf3e4d6, 0xdff0ea, 0xf3e4d6, 0xe8dcc8][i], M.PAVING);
    ring(mb, D[0], D[1], 0, D[2], y2, lod ? 14 : 40);
    if (!lod && i !== 4) {
      mb.use([0xe5a7a0, 0xf28fa8, 0x8fbbe0, 0xa89ad0, 0, 0xe5a7a0, 0x7cc4b4, 0xf2b8cc, 0xcf9f70][i], M.PAVING);
      ring(mb, D[0], D[1], D[2] * 0.84, D[2] * 0.9, y2 + 0.03, 40);
    }
  }
  // forecourt with a rainbow fan in front of the gate
  mb.use(0xe9e3d8, M.PAVING).box(-64, y2, 128, 94, y2, d, 'Y');
  if (lod) {
    for (let i = 0; i < 4; i++) {
      mb.use(RAINBOW[[0, 2, 4, 6][i]], M.PAVING);
      ring(mb, 15, 128, 11 + i * 3.5, 14.5 + i * 3.5, 0.4, 8, 0, PI);
    }
    mb.use(ROOF);
    for (const x of [-40, 70]) mb.cbox(x, 0, 139, 19, 4.6, 6);
    return;
  }
  for (let i = 0; i < 7; i++) {
    mb.use(RAINBOW[i], M.PAVING);
    ring(mb, 15, 128, 11 + i * 2, 12.9 + i * 2, y2 + 0.03, 40, 0, PI);
  }
  for (const [x0, z0, x1, z1] of [
    [94, 40, 98.2, 84],
    [66, -76, 98, -71],
  ])
    mb.use(0xd9d3ca, M.PAVING).box(x0, y2, z0, x1, y2, z1, 'Y');
  // flower beds and hedges along the paths
  for (const q of PATHS)
    for (let i = 3; i < q.p.length - 3; i += 2)
      for (const s of [-1, 1]) {
        const a = q.p[i],
          b = q.p[i + 1],
          l = hypot(b[0] - a[0], b[1] - a[1]),
          nx = ((b[1] - a[1]) / l) * s,
          nz = (-(b[0] - a[0]) / l) * s,
          m = q.w / 2 + 1.1,
          A = [a[0] + nx * m, a[1] + nz * m],
          B = [b[0] + nx * m, b[1] + nz * m];
        if (
          [A, B, [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]].some((p) => blocked(p[0], p[1], 0.6)) ||
          nearTrack(A[0], A[1], 3, 0)
        )
          continue;
        mb.setSeed(r.i(0, 255));
        if (r.chance(0.45)) hedge(mb, ...A, ...B, 0, 0.8, 0.9, r.pick([0x6fb45c, 0x5ba35a, 0x7fbf63]));
        else {
          mb.use(0x7fae5c, M.LEAVES).beam([A[0], 0.1, A[1]], [B[0], 0.1, B[1]], 1.3, 0.35);
          const n = Math.floor(l / 1.05),
            c = r.pick([0xf2a9c0, 0xf7c948, 0xffffff, 0xe85a4f, 0xb79ae8]);
          for (let k = 0; k < n; k++)
            mb.use(k % 3 ? c : 0xfaf7ee, M.LEAVES).sphere(
              lerp(A[0], B[0], (k + 0.5) / n) + r.f(-0.35, 0.35),
              0.24,
              lerp(A[1], B[1], (k + 0.5) / n) + r.f(-0.35, 0.35),
              0.38,
              5,
              2,
              { half: true },
            );
        }
      }
}
const POND = { x: 179, z: -90, rx: 11, rz: 27 };
/** Smooth closed outline around a centre. */
const blob = (x, z, a, b, n, ph) =>
  Array.from({ length: n }, (_, i) => {
    const q = (i / n) * TAU,
      k = 1 + 0.15 * sin(2 * q + ph) + 0.09 * sin(3 * q + ph * 1.7);
    return [x + cos(q) * a * k, z + sin(q) * b * k];
  });
/** Swan pond in the arm of the wooden coaster, rainbow flower field at the promenade, flower drifts, rocks and topiary.
 *  Returns the flower drifts as [x, z, radius] so that trees keep off them. */
function gardens(mb, lod, r, out) {
  const { x, z, rx, rz } = POND;
  if (lod) {
    mb.setSeed(1).use(0x6fbcec, M.WATER_STILL);
    ring(mb, x, z, 0, 1, 0.3, 12, 0, TAU, rx, rz);
    for (let k = 0; k < 4; k++) {
      mb.use(RAINBOW[[0, 2, 4, 6][k]], M.LEAVES);
      ring(mb, 4, -98, 5 + k * 3.5, 8.5 + k * 3.5, 0.4, 8, PI, TAU);
    }
    return [];
  }
  mb.setSeed(201);
  basin(mb, x, z, rx, rz, 0.35, 40, { rim: 0.7, water: 0x6fbcec, stone: 0xe0d4bc });
  for (let i = 0; i < 26; i++) {
    const a = ((i + r.f(0, 0.4)) / 26) * TAU;
    if (abs(a - PI) < 0.35 || r.chance(0.25)) continue;
    mb.setSeed(r.i(0, 255))
      .use(r.pick([0xb9bcc0, 0xd0cbc2, 0xc6bcb4]), M.STONE)
      .sphere(x + cos(a) * (rx + 0.9), 0.1, z + sin(a) * (rz + 0.9), r.f(0.5, 1.1), 6, 4, { sy: 0.7 });
  }
  // pier and swan boats
  mb.setSeed(203)
    .use(0xc9a67a, M.WOOD)
    .box(165.5, 0.42, z - 1.6, 173.5, 0.6, z + 1.6, 'xXyYzZ');
  for (const [a, b] of [
    [172.6, 1.3],
    [172.6, -1.3],
    [169.6, 1.3],
    [169.6, -1.3],
  ])
    mb.use(0x8f6a4a, M.WOOD).cyl(a, 0.1, z + b, 0.13, 1.4, 6);
  mb.box(165.7, 0.05, z - 1.4, 166.1, 0.42, z + 1.4, 'xXzZ');
  path(
    mb.use(0xecdcc6, M.PAVING),
    [
      [165, -78],
      [164.2, -84],
      [164.4, z],
    ],
    3.4,
    0.09,
  );
  const swan = (sx, sz, yaw, hex) => {
    mb.push().translate(sx, 0.2, sz).rotateY(yaw);
    mb.use(hex).push().translate(0, 0.35, 0).scale(0.95, 0.62, 1.6).sphere(0, 0, 0, 1, 12, 7).pop();
    mb.tube(
      [
        [0, 0.6, 1.2],
        [0, 1.3, 1.65],
        [0, 2, 1.55],
        [0, 2.35, 1.75],
        [0, 2.2, 2.05],
      ],
      0.17,
      7,
    );
    mb.sphere(0, 2.3, 1.9, 0.26, 8, 6)
      .use(0xf2a03c)
      .cyl(0, 2.12, 2.05, 0.1, 0.12, 6)
      .beam([0, 2.24, 2.1], [0, 2.14, 2.45], 0.14, 0.1);
    mb.use(hex);
    for (const e of [-1, 1])
      mb.push()
        .translate(e * 0.85, 0.75, -0.25)
        .rotateX(-0.25)
        .scale(0.16, 0.42, 1.05)
        .sphere(0, 0, 0, 1, 8, 5)
        .pop();
    for (const e of [-0.36, 0.36]) person(mb, e, 0.35, -0.35, 0, r, true);
    mb.pop();
  };
  [
    [178, -72, 0.4],
    [184, -84, 2.2],
    [178.5, -100, -0.7],
    [183, -109, 3.4],
    [175.2, -91.5, 0.1],
  ].forEach(([a, b, c], i) => swan(a, b, c, i % 2 ? 0xfbdde6 : 0xfffaf2));
  for (let i = 0; i < 9; i++) {
    const a = r.f(0, TAU),
      q = r.f(0.72, 0.9);
    mb.use(0x7fbf63, M.LEAVES).cyl(x + cos(a) * rx * q, 0.21, z + sin(a) * rz * q, r.f(0.35, 0.7), 0.04, 8);
  }
  for (const [a, b, t] of [
    [166.5, -68, 'tree_sakura'],
    [167, -112, 'tree_sakura'],
    [190.8, -66, 'tree_round_s'],
  ])
    out.inst(t, a, 0, b, r.f(0, 6), 0.75, r.i(0, 99));
  for (let i = 0; i < 9; i++) person(mb, r.f(162.8, 165.8), 0.09, r.f(z - 5, z + 9), r.f(0, TAU), r);
  bench(mb, 162.2, z + 2, PI / 2, 0);
  bench(mb, 162.2, z - 3, PI / 2, 0);
  lampPost(mb, 162.4, z - 0.5, 0, 4.2);
  // rainbow flower field, seven bands rising away from the promenade
  for (let k = 0; k < 7; k++) {
    const a = 5 + k * 2,
      b = a + 1.7,
      h = 0.4 + k * 0.09;
    mb.setSeed(210 + k).use(RAINBOW[k], M.LEAVES);
    ring(mb, 4, -98, a, b, h, 24, PI, TAU);
    for (let i = 0; i < 24; i++) {
      const q = PI + (i / 24) * PI,
        w = PI + ((i + 1) / 24) * PI,
        P = (R, t, y) => [4 + cos(t) * R, y, -98 + sin(t) * R];
      mb.quad(P(b, w, 0), P(b, q, 0), P(b, q, h), P(b, w, h)).quad(P(a, q, 0), P(a, w, 0), P(a, w, h), P(a, q, h));
    }
    for (const e of [-1, 1])
      mb.quad(
        [4 + e * a - (e < 0 ? 1.7 : 0), 0, -98],
        [4 + e * a + (e > 0 ? 1.7 : 0), 0, -98],
        [4 + e * a + (e > 0 ? 1.7 : 0), h, -98],
        [4 + e * a - (e < 0 ? 1.7 : 0), h, -98],
      );
  }
  // flower drifts with a lighter heart
  const put = [];
  for (let k = 0; k < 1500 && put.length < 22; k++) {
    const a = r.f(3.2, 6.8),
      b = r.f(2.2, 3.6),
      X = r.f(-196, 196),
      Z = r.f(-148, 150),
      m = max(a, b) * 1.2;
    if (
      blocked(X, Z, m + 1.2) ||
      nearTrack(X, Z, m + 0.5, 1.5) ||
      hypot(X - x, Z - z) < 34 ||
      put.some((p) => hypot(p[0] - X, p[1] - Z) < 17)
    )
      continue;
    put.push([X, Z, m]);
    const c = r.pick([
        [0xf28fa8, 0xfbdde6],
        [0xf7c948, 0xfaf7ee],
        [0xe8607a, 0xf2a9c0],
        [0xb79ae8, 0xe6dcf8],
        [0x8fa8f0, 0xf4f1fa],
        [0xf2a03c, 0xf7d98c],
      ]),
      ph = r.f(0, 6);
    mb.setSeed(r.i(0, 255))
      .use(0x7fae5c, M.LEAVES)
      .prism(blob(X, Z, a, b, 14, ph), 0, 0.16);
    for (let i = 0; i < 13; i++) {
      const q = i * 2.4,
        R = ((i + 0.4) / 13) ** 0.5 * 0.82,
        k = 1 + 0.15 * sin(2 * q + ph) + 0.09 * sin(3 * q + ph * 1.7);
      mb.use(i < 5 ? c[1] : c[0], M.LEAVES).sphere(
        X + cos(q) * a * R * k,
        0.12,
        Z + sin(q) * b * R * k,
        r.f(0.75, 1.05),
        5,
        2,
        { half: true, sy: 0.72 },
      );
    }
  }
  // clipped figures: rabbit, elephant, bear, giraffe
  const G = 0x5fae5a,
    S = (a, b, c, R, sy = 1) => mb.sphere(a, b, c, R, R > 0.7 ? 9 : 6, R > 0.7 ? 5 : 4, { sy }),
    at = [
      [-20, 71, 0.6, 0],
      [-21, 97, 1.2, 1],
      [44, 80, -1, 2],
      [-14, 22, 1, 3],
      [73, -6, -0.8, 0],
      [-116, 100, 0.4, 1],
    ];
  for (const [X, Z, yaw, t] of at) {
    mb.setSeed(r.i(0, 255)).push().translate(X, 0, Z).rotateY(yaw);
    mb.use(0xe8607a, M.LEAVES).cyl(0, 0, 0, 2.5, 0.35, 14);
    mb.use(G, M.LEAVES);
    if (t === 0) {
      S(0, 1.35, 0, 1.15, 1.1);
      S(0, 2.95, 0.35, 0.78);
      for (const e of [-0.32, 0.32]) {
        mb.push().translate(e, 4.1, 0.15).rotateX(-0.12);
        S(0, 0, 0, 0.26, 3);
        mb.pop();
        S(e * 1.9, 0.6, 0.9, 0.42);
      }
      S(0, 1.05, -1.2, 0.36);
    }
    if (t === 1) {
      mb.push().translate(0, 1.9, -0.3).scale(1, 0.95, 1.35);
      S(0, 0, 0, 1.25);
      mb.pop();
      S(0, 2.5, 1.45, 0.85);
      for (const e of [-1, 1]) {
        mb.push()
          .translate(e * 0.95, 2.6, 1.15)
          .scale(0.25, 1, 0.8);
        S(0, 0, 0, 0.8);
        mb.pop();
        for (const q of [-1.1, 0.7]) mb.cyl(e * 0.7, 0.35, q, 0.36, 1.2, 8, { cap: false });
      }
      mb.tube(
        [
          [0, 2.4, 2.1],
          [0, 1.7, 2.5],
          [0, 1.1, 2.6],
          [0, 0.9, 3],
        ],
        0.2,
        6,
      );
    }
    if (t === 2) {
      S(0, 1.45, 0, 1.2, 1.1);
      S(0, 3.05, 0.15, 0.85);
      S(0, 2.9, 0.95, 0.32);
      for (const e of [-1, 1]) {
        S(e * 0.62, 3.7, 0.1, 0.3);
        S(e * 1.05, 1.9, 0.5, 0.4, 1.3);
        S(e * 0.7, 0.6, 0.85, 0.5);
      }
    }
    if (t === 3) {
      mb.push().translate(0, 2.3, -0.2).scale(0.8, 0.8, 1.3);
      S(0, 0, 0, 1);
      mb.pop();
      mb.tube(
        [
          [0, 2.4, 0.7],
          [0, 3.6, 1.2],
          [0, 5, 1.5],
        ],
        0.3,
        7,
      );
      mb.push().translate(0, 5.2, 1.75).scale(0.7, 0.75, 1.2);
      S(0, 0, 0, 0.5);
      mb.pop();
      for (const e of [-0.45, 0.45]) {
        for (const q of [-1, 0.7]) mb.cyl(e, 0.35, q, 0.19, 1.6, 7, { cap: false });
        mb.cyl(e * 0.4, 5.5, 1.5, 0.07, 0.5, 5);
      }
    }
    mb.pop();
  }
  return put;
}
function perimeter(mb, lod, r, out, L) {
  const w = L.w / 2 - 2,
    d = L.d / 2 - 2,
    gapA = [-172, -d],
    gapB = [-133, -d];
  if (lod) {
    mb.use(0x5ba35a, M.LEAVES);
    for (const [a, b] of [
      [
        [-w + 3.2, -d],
        [w - 3.2, -d],
      ],
      [
        [-w, -d],
        [-w, d],
      ],
      [
        [w, -d],
        [w, d],
      ],
      [
        [-w + 3.2, d],
        [-68, d],
      ],
      [
        [98, d],
        [w - 3.2, d],
      ],
    ])
      mb.box(a[0] - 1.5, 0, a[1] - 1.5, b[0] + 1.5, 3, b[1] + 1.5);
    return;
  }
  const lines = [
    [[-68, 126.5], [-68, d], [-w, d], [-w, -d], gapA],
    [gapB, [w, -d], [w, d], [98, d], [98, 126.5]],
    [
      [-68, 126.5],
      [-24, 126.5],
    ],
    [
      [54, 126.5],
      [98, 126.5],
    ],
  ];
  for (const l of lines) {
    railing(mb, l, 0, 2.1, 0xf7f5ee, { step: 4.8, t: 0.09 });
    for (let i = 0; i < l.length - 1; i++) {
      const a = l[i],
        b = l[i + 1],
        n = hypot(b[0] - a[0], b[1] - a[1]),
        ux = (b[0] - a[0]) / n,
        uz = (b[1] - a[1]) / n;
      mb.use(0xf7f5ee);
      for (let k = 0.5; k < n; k += 2.1)
        mb.push()
          .translate(a[0] + ux * k, 0.3, a[1] + uz * k)
          .rotateY(Math.atan2(ux, uz) - PI / 2)
          .box(-0.03, 0, -0.015, 0.03, 1.75, 0.015, 'zZ')
          .pop();
    }
  }
  for (const [a, b] of [
    [
      [-w + 2, -d + 4],
      [-w + 2, d - 4],
    ],
    [
      [-w + 6, d - 2],
      [-72, d - 2],
    ],
    [
      [104, d - 2],
      [w - 4, d - 2],
    ],
    [
      [-w + 4, -d + 2],
      [-180, -d + 2],
    ],
    [
      [-122, -d + 2],
      [22, -d + 2],
    ],
  ]) {
    hedge(mb, ...a, ...b, 0, 1.3, 1.1);
    const n = Math.floor(hypot(b[0] - a[0], b[1] - a[1]) / 9);
    for (let i = 0; i <= n; i++) {
      const x = lerp(a[0], b[0], i / max(1, n)) + r.f(-1, 1),
        z = lerp(a[1], b[1], i / max(1, n));
      out.inst(
        r.pick(['tree_zelkova', 'tree_camphor', 'tree_sakura', 'tree_round_s']),
        x,
        0,
        z + (a[1] === b[1] ? -Math.sign(z) * 3 : 0),
        r.f(0, TAU),
        r.f(0.75, 1.05),
        r.i(0, 999),
      );
    }
  }
  // promenade below the monorail: fences, station gate, lamps at the edges
  const [A, B] = PROM,
    l = hypot(B[0] - A[0], B[1] - A[1]),
    ux = (B[0] - A[0]) / l,
    uz = (B[1] - A[1]) / l,
    Q = (s, q) => [A[0] + ux * s + uz * q, A[1] + uz * s - ux * q],
    s0 = (s) => (-158 - A[1] + ux * s) / uz;
  for (const q of [-12, 12]) {
    railing(mb, [Q(s0(q) + 0.5, q), Q(l - 40, q)], 0, 1.8, 0xf7f5ee, { step: 2.6, t: 0.08 });
    railing(mb, [Q(l - 26, q), Q(l + 2, q)], 0, 1.8, 0xf7f5ee, { step: 2.6, t: 0.08 });
    for (let s = s0(q) + 8; s < l; s += 22) {
      const p = Q(s, q * 0.87);
      lampPost(mb, p[0], p[1], 0.05, 4.2);
    }
    for (let k = 0; k < 7; k++) {
      const p = Q(l - 38.6 + k * 1.95, q);
      mb.use(k % 2 ? 0x5b8df0 : 0xf28fa8, M.METAL_PANEL)
        .push()
        .translate(p[0], 0.05, p[1])
        .rotateY(Math.atan2(ux, uz))
        .cbox(0, 0, 0, 1.5, 1.05, 0.35)
        .pop();
    }
  }
  railing(mb, [Q(l + 2, -12), Q(l + 2, 12)], 0, 1.8, 0xf7f5ee, { step: 2.6, t: 0.08 });
  for (let i = 0; i < 26; i++) {
    const p = Q(r.f(s0(0) + 14, l - 4), r.f(-8, 8));
    person(mb, p[0], 0.05, p[1], r.f(0, TAU), r);
  }
}

// ------------------------------------------------------------------------------------------------ gate, main street, stalls
function gate(mb, lod, r) {
  const Z = 124.5;
  mb.setSeed(51);
  const TW = [-22, -6, 36, 52];
  if (lod) {
    mb.use(WALL).box(-22, 5.6, Z - 1.6, 52, 8.6, Z + 1.6, 'xXyYzZ');
    for (const x of TW) {
      mb.use(WALL2).cyl(x, 0, Z, 2.6, (x < 0 && x > -10) || x === 36 ? 14 : 10, 6, { cap: false });
      mb.use(x === -22 || x === 52 ? ROOF2 : ROOF).cyl(x, (x < 0 && x > -10) || x === 36 ? 14 : 10, Z, 3.6, 7, 6, {
        r1: 0,
        cap: false,
      });
    }
    return;
  }
  TW.forEach((x, i) => {
    const big = i === 1 || i === 2;
    mb.setSeed(52 + i);
    tower(mb, x, Z, 2.4, 0, big ? 15 : 10.5, big ? 8.5 : 6.5, {
      roof: big ? ROOF : ROOF2,
      wall: WALL2,
      win: 1,
      crown: true,
    });
  });
  mb.setSeed(57);
  for (const [a, b, n, y, t] of [
    [-19.7, -8.3, 3, 4.4, 7.6],
    [-3.7, 33.7, 7, 5, 9],
    [38.3, 49.7, 3, 4.4, 7.6],
  ]) {
    // arcades with ticket gates
    const p = (b - a) / n;
    for (let i = 0; i <= n; i++)
      if (i && i < n)
        mb.use(0xf4efe6, M.STONE)
          .cbox(a + i * p, 0, Z, 0.9, 0.6, 1.3)
          .use(WALL, M.PLASTER)
          .cbox(a + i * p, 0.6, Z, 0.6, y - 1.4, 0.9, 'xXzZ');
    for (let i = 0; i < n; i++) {
      const c = a + (i + 0.5) * p,
        R = p / 2 - 0.3;
      mb.use(WALL, M.PLASTER);
      for (let k = 0; k < 8; k++) {
        const q0 = (k / 8) * PI,
          q1 = ((k + 1) / 8) * PI,
          X0 = c - cos(q0) * R,
          X1 = c - cos(q1) * R,
          Y0 = y - 0.8 + (sin(q0) * R * (t - y)) / (R + 1.2),
          Y1 = y - 0.8 + (sin(q1) * R * (t - y)) / (R + 1.2);
        for (const s of [-1, 1]) {
          const z = Z + s * 0.45,
            q = [
              [X0, Y0, z],
              [X1, Y1, z],
              [X1, t, z],
              [X0, t, z],
            ];
          s > 0 ? mb.quad(...q) : mb.quad(q[1], q[0], q[3], q[2]);
        }
        mb.quad([X0, Y0, Z - 0.45], [X1, Y1, Z - 0.45], [X1, Y1, Z + 0.45], [X0, Y0, Z + 0.45]);
      }
      for (const e of [-1, 1]) {
        const q = [c + e * R, c + (e * p) / 2];
        mb.box(min(...q), y - 0.8, Z - 0.45, max(...q), t, Z + 0.45, 'zZ');
      }
      for (const x of [-1.5, 0, 1.5])
        if (abs(x) < R)
          mb.use(0x5b8df0, M.METAL_PANEL)
            .cbox(c + x, 0.1, Z + 1.7, 0.28, 1.05, 1.5)
            .use(0xf7c948, M.EMISSIVE, 60)
            .cbox(c + x, 1.15, Z + 2.2, 0.2, 0.12, 0.3);
    }
    mb.use(GOLD).box(a - 1, t, Z - 0.6, b + 1, t + 0.3, Z + 0.6, 'yYzZ');
    mb.use(ROOF2, M.ROOF_TILE).gable(a - 1, Z - 0.5, b + 1, Z + 0.5, t + 0.3, 1.1, {
      axis: 'x',
      over: 0.3,
      gableHex: WALL,
    });
  }
  // sign: rainbow arch and letters over the middle arcade
  for (let i = 0; i < 5; i++) {
    const R = 13.4 + i * 0.62,
      P = [];
    for (let k = 0; k <= 20; k++) {
      const a = (k / 20) * PI;
      P.push([15 - cos(a) * R, 9.6 + sin(a) * R * 0.52, Z]);
    }
    mb.use(RAINBOW[[0, 2, 3, 6, 8][i]], M.NEON).tube(P, 0.27, 6);
  }
  for (const [k, c, q] of [
    [1, GOLD, 0],
    [0.94, 0xfffaf2, 0.12],
  ]) {
    mb.use(c, M.METAL_PANEL);
    const o = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU;
      o.push([15 + cos(a) * 9 * k, 12.55 + sin(a) * 3.6 * k]);
    }
    for (let i = 1; i < 27; i++) {
      const t = (z) => [
        [...o[0], z],
        [...o[i], z],
        [...o[i + 1], z],
      ];
      mb.tri(...t(Z + 0.05 + q));
      mb.tri(...t(Z - 0.25 - q).reverse());
    }
  }
  for (const s of [1, -1]) {
    mb.push()
      .translate(15, 0, Z - 0.1)
      .rotateY(s > 0 ? 0 : PI);
    'NIJI'.split('').forEach((c, i) => {
      mb.use(RAINBOW[[0, 1, 4, 6][i]], M.EMISSIVE, 50);
      letters(mb, c, (i - 1.5) * 2.9, 12.35, 0.45, 2.7, 0.56, 0.3);
    });
    mb.use(0x5b8df0, M.EMISSIVE, 50);
    letters(mb, 'PARK', 0, 10.35, 0.45, 1.35, 0.26, 0.3);
    mb.pop();
  }
  mb.use(0xdfe4e8, M.METAL_PANEL);
  for (const x of [8.6, 12.8, 17.2, 21.4]) mb.box(x - 0.07, 8.9, Z - 0.2, x + 0.07, 10.6, Z + 0.0, 'xXzZ');
  // ticket pavilions, bollards, lamps, trees, visitors on the forecourt
  for (const [x, yaw, s] of [
    [-40, 0.25, 3],
    [70, -0.25, 9],
  ]) {
    mb.setSeed(60 + s)
      .push()
      .translate(x, 0.1, 139)
      .rotateY(yaw);
    mb.facadeBox(
      -9,
      -2.5,
      9,
      2.5,
      0.5,
      3.6,
      { f: M.STORE_GLASS, b: M.PLASTER, l: M.PLASTER, r: M.PLASTER },
      2.25,
      3.1,
      0xfaf1ea,
    );
    mb.use(0x8fbbe0, M.STONE).box(-9.1, 0, -2.6, 9.1, 0.5, 2.6, 'xXYzZ');
    for (let i = 0; i < 12; i++)
      mb.use(i % 2 ? 0xfaf7ee : 0xe8707f)
        .quad(
          [-9 + i * 1.5, 2.9, 4.2],
          [-7.5 + i * 1.5, 2.9, 4.2],
          [-7.5 + i * 1.5, 3.5, 2.55],
          [-9 + i * 1.5, 3.5, 2.55],
        )
        .quad(
          [-7.5 + i * 1.5, 2.88, 4.2],
          [-9 + i * 1.5, 2.88, 4.2],
          [-9 + i * 1.5, 3.48, 2.55],
          [-7.5 + i * 1.5, 3.48, 2.55],
        );
    mb.use(ROOF, M.ROOF_TILE).hip(-9, -2.5, 9, 2.5, 3.6, 2.2, { over: 0.5 });
    mb.sign('h', s, 0, 4.4, 3.4, 5.2);
    mb.use(0xe8ecf0).box(-2.7, 3.7, 3.25, 2.7, 5.1, 3.38, 'xXyYz');
    for (let i = 0; i < 14; i++)
      person(mb, -7.5 + (i % 5) * 3.6, 0, 4.6 + Math.floor(i / 5) * 1.1 + r.f(0, 0.4), PI + r.f(-0.3, 0.3), r);
    mb.pop();
  }
  for (let x = -62; x <= 92; x += 3.85) mb.setSeed(3).use(0x5f7a9a, M.METAL_PANEL).cyl(x, 0.1, 158.6, 0.11, 0.85, 6);
  for (const x of [-58, -16, 46, 88]) for (const z of [133, 152]) lampPost(mb, x, z, 0.1, 5.6);
  for (const [x, z] of [
    [-26, 149],
    [-8, 153],
    [38, 153],
    [56, 149],
    [-54, 144],
    [84, 144],
  ]) {
    mb.setSeed(r.i(0, 255)).use(0xe4ded4, M.STONE).cyl(x, 0.1, z, 2.3, 0.55, 16);
    mb.use(0x8cc66e, M.LEAVES).cyl(x, 0.65, z, 2, 0.1, 14);
    gardenTree(mb, x, 0.7, z, r.f(5.5, 7), r, 0, 'sakura');
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      mb.use(i % 2 ? 0xf7c948 : 0xf2a9c0, M.LEAVES).sphere(x + cos(a) * 1.6, 0.78, z + sin(a) * 1.6, 0.3, 5, 2, {
        half: true,
      });
    }
  }
  for (let i = 0; i < 38; i++) person(mb, r.f(-56, 86), 0.1, r.f(130, 157), r.f(0, TAU), r);
}
/** Rear and free end wall of a shop house: windows, service door, half-timbering, a mural arch, downpipe, air conditioner. */
function houseBack(mb, w, h, d, c, i, s) {
  const WOOD = 0x8f6a4a,
    frame = (x, y, z, W, H) => mb.use(WOOD, M.WOOD).box(x - W / 2, y, z, x + W / 2, y + H, z + 0.06, 'xXyYZ');
  mb.push().translate(0, 0, -d).rotateY(PI);
  const n = Math.floor(w / 3);
  for (let k = 0; k < n; k++) {
    const x = -w / 2 + (w * (k + 0.5)) / n;
    archWin(mb, x, 4.4, 0.02, 0.95, 1.8);
    if (k !== 1) archWin(mb, x, 1.4, 0.02, 0.95, 1.7);
  }
  {
    const x = -w / 2 + (w * 1.5) / n;
    mb.use(0x6a8f9a, M.WOOD)
      .box(x - 0.6, 0.45, 0, x + 0.6, 2.6, 0.08, 'xXYZ')
      .use(0xe4ded4, M.STONE)
      .box(x - 0.9, 0, 0, x + 0.9, 0.44, 1.1, 'xXYZ')
      .use(0xe8707f, M.ROOF_METAL)
      .box(x - 1, 2.8, 0, x + 1, 2.92, 1, 'xXyYZ');
  }
  frame(0, 3.55, 0, w - 0.1, 0.26);
  mb.use(0xb8c4ce, M.METAL_PANEL).cyl(w / 2 - 0.3, 0.45, 0.14, 0.07, h - 0.6, 5, { cap: false });
  mb.use(0xeef1f2, M.METAL_PANEL).box(-w / 2 + 0.5, 0.46, 0.15, -w / 2 + 1.4, 1.16, 0.5, 'xXYZ');
  mb.pop();
  if (i !== 0 && i !== 3) return;
  const e = i === 3 ? s : -s; // wall towards the gate (i = 3) or the castle plaza (i = 0)
  mb.push()
    .translate((e * w) / 2, 0, -d / 2)
    .rotateY((e * PI) / 2);
  const L = d - 0.1;
  for (const y of [3.55, h - 0.3]) frame(0, y, 0, L, 0.26);
  for (const x of [-L / 2 + 0.14, -L / 6, L / 6, L / 2 - 0.14]) frame(x, 3.81, 0, 0.26, h - 4.11);
  for (const k of [-1, 1]) mb.beam([k * (L / 6 + 0.2), 3.9, 0.055], [k * (L / 2 - 0.35), h - 0.4, 0.055], 0.05, 0.2);
  archWin(mb, 0, 4.2, 0.02, 1.5, min(2.4, h - 4.7));
  mb.use(0x8f6a4a, M.WOOD).box(-1, 3.85, 0.1, 1, 4.1, 0.5, 'xXyYZ');
  for (let k = 0; k < 6; k++)
    mb.use([0xf2a9c0, 0xffffff, 0xf7c948][k % 3], M.LEAVES).sphere(-0.8 + k * 0.32, 4.1, 0.32, 0.22, 5, 2, {
      half: true,
    });
  for (let k = 0; k < 5; k++) ring3(mb, 0, 0.9, 0.03, 0.95 + k * 0.3, 1.23 + k * 0.3, RAINBOW[[6, 3, 2, 1, 0][k]]);
  mb.use(0xfffaf2);
  for (const k of [-1, 1])
    for (const [q, y, R] of [
      [1.35, 0.86, 0.5],
      [1.9, 0.8, 0.4],
      [2.35, 0.78, 0.3],
    ])
      mb.push()
        .translate(k * q, y + 0.12, 0.05 + R * 0.02)
        .rotateX(PI / 2)
        .cyl(0, 0, 0, R, 0.05 + q * 0.04, 12)
        .pop();
  for (const x of [-4.4, 4.4]) {
    mb.use(0xe4ded4, M.STONE).box(x - 1.1, 0, 0, x + 1.1, 0.7, 0.9, 'xXYZ');
    for (let k = 0; k < 4; k++)
      mb.use([0x6fb45c, 0xf2a9c0][k % 2], M.LEAVES).sphere(x - 0.75 + k * 0.5, 0.7, 0.45, 0.42, 5, 2, { half: true });
  }
  mb.pop();
}
/** Half ring standing in the local xy plane, facing +z. */
function ring3(mb, cx, cy, z, r0, r1, hex) {
  mb.use(hex);
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * PI,
      b = ((k + 1) / 14) * PI,
      P = (R, q) => [cx + cos(q) * R, cy + sin(q) * R, z];
    mb.quad(P(r0, a), P(r1, a), P(r1, b), P(r0, b));
  }
}
function street(mb, lod, r) {
  // shop houses either side of the main street
  for (const s of [-1, 1]) {
    let z = 61;
    for (let i = 0; i < 4; i++) {
      const w = [11.4, 9.8, 11, 10.6][(i + (s > 0 ? 2 : 0)) % 4],
        h = [7.2, 9.4, 6.8, 8.6][(i * 3 + (s > 0 ? 1 : 0)) % 4],
        c = [0xf7dfe3, 0xfaf1da, 0xdcebf3, 0xe5efdd, 0xf4e3cf, 0xe9e2f2, 0xfbe9d8, 0xddeee9][i + (s > 0 ? 4 : 0)],
        rf = [ROOF, ROOF2, 0x8a7cc0, 0x5f8fd0][(i + (s > 0 ? 1 : 0)) % 4],
        d = 12.4;
      mb.setSeed(70 + i * 9 + s)
        .push()
        .translate(15 + s * 9.4, 0, z + w / 2)
        .rotateY((-s * PI) / 2); // front faces the street, z = 0 is the front wall
      if (lod) {
        mb.use(c, M.PLASTER).box(-w / 2, 0, -d, w / 2, h, 0);
        mb.use(rf, M.ROOF_TILE).gable(-w / 2, -d, w / 2, 0, h, 4, { axis: i % 2 ? 'x' : 'z', over: 0.3, gableHex: c });
        mb.pop();
        z += w + 0.25;
        continue;
      }
      const x0 = -w / 2,
        x1 = w / 2;
      mb.use(0xe4ded4, M.STONE).box(x0, 0, -d, x1, 0.45, 0, 'xXzZ');
      mb.facade(x0, 0, x1, 0, 0.45, 3.7, M.STORE_GLASS, 2.2, 3.25, c);
      mb.use(c, M.PLASTER).box(x0, 3.7, -d, x1, h, 0, 'Z').box(x0, 0.45, -d, x1, h, 0, 'xXz');
      mb.use(0xffffff)
        .box(x0 - 0.1, 3.55, 0, x1 + 0.1, 3.85, 0.22, 'xXyYZ')
        .box(x0 - 0.1, h - 0.35, 0, x1 + 0.1, h - 0.05, 0.2, 'xXyYZ');
      const n = Math.floor(w / 2.6);
      for (let k = 0; k < n; k++) {
        const x = x0 + (w * (k + 0.5)) / n;
        archWin(mb, x, 4.4, 0.02, 1.05, 1.9);
        mb.use([0xe85a4f, 0x5b8df0, 0x5fb0a0][(i + k) % 3])
          .box(x - 0.98, 4.4, 0.03, x - 0.6, 6, 0.13, 'xXyYZ')
          .box(x + 0.6, 4.4, 0.03, x + 0.98, 6, 0.13, 'xXyYZ');
        mb.use(0x8f6a4a, M.WOOD).box(x - 0.6, 4.02, 0.22, x + 0.6, 4.24, 0.48, 'xXyYzZ');
        for (let q = 0; q < 4; q++)
          mb.use(q % 2 ? 0xf2a9c0 : 0xffffff, M.LEAVES).sphere(x - 0.42 + q * 0.28, 4.24, 0.35, 0.18, 5, 2, {
            half: true,
          });
      }
      const m = 8;
      for (let k = 0; k < m; k++) {
        const a = x0 + 0.4 + ((w - 0.8) * k) / m,
          b = x0 + 0.4 + ((w - 0.8) * (k + 1)) / m,
          C = k % 2 ? 0xfaf7ee : [0xe8707f, 0x5b8df0, 0x5fb0a0, 0xf2a03c][i];
        mb.use(C)
          .quad([a, 2.75, 1.9], [b, 2.75, 1.9], [b, 3.45, 0.06], [a, 3.45, 0.06])
          .quad([b, 2.72, 1.9], [a, 2.72, 1.9], [a, 3.42, 0.06], [b, 3.42, 0.06])
          .box(a, 2.45, 1.86, b, 2.75, 1.9, 'zZ');
      }
      if (i % 2) {
        mb.use(rf, M.ROOF_TILE).gable(x0, -d, x1, 0, h, 4.2, { axis: 'x', over: 0.4, gableHex: c });
        dormer(mb, -w * 0.22, h + 0.6, -0.9, 1.7, 0);
        dormer(mb, w * 0.22, h + 0.6, -0.9, 1.7, 0);
      } else {
        mb.use(rf, M.ROOF_TILE).gable(x0, -d, x1, 0, h, 4.6, { axis: 'z', over: 0.35, gableHex: c });
        archWin(mb, 0, h + 0.7, 0.02, 0.9, 1.7);
        for (const e of [-1, 1])
          mb.use(0x8f6a4a, M.WOOD).beam([e * w * 0.42, h + 0.35, 0.06], [e * 0.4, h + 3.9, 0.06], 0.14, 0.2);
      }
      houseBack(mb, w, h, d, c, i, s);
      mb.bladeSign('s', 3 + i * 3 + (s > 0 ? 14 : 0), x1 - 0.9, 5.1, 0.95, 1.1);
      mb.use(0x6a7890).box(x1 - 0.93, 5.68, 0, x1 - 0.87, 5.74, 1.5, 'xXyYZ');
      mb.sign('h', 11 + i * 7 + (s > 0 ? 40 : 0), 0, 3.3 + 0.86, 0.3, 2.6, 0.55);
      mb.pop();
      z += w + 0.25;
    }
  }
  if (lod) return;
  for (const s of [-1, 1])
    for (let z = 66; z < 108; z += 10.5) {
      lampPost(mb, 15 + s * 6.4, z, 0.05, 4.2, 0x8a7cc0);
      mb.use(0xe4ded4, M.STONE).cbox(15 + s * 6.4, 0.05, z + 5, 1.2, 0.6, 2.4);
      gardenTree(mb, 15 + s * 6.4, 0.65, z + 5, r.f(3, 3.8), r, 0, 'round');
    }
  for (let z = 64; z < 106; z += 6.8) {
    const P = [],
      n = 14;
    for (let k = 0; k <= n; k++) P.push([15 - 9.3 + (18.6 * k) / n, 7.1 - 1.5 * sin((k / n) * PI), z]);
    mb.use(0x8a93a8).tube(P, 0.03, 3);
    P.forEach((p, k) => {
      if (k && k < n) {
        mb.use(RAINBOW[(k * 3) % 10])
          .tri([p[0] - 0.3, p[1] - 0.05, z], [p[0], p[1] - 0.75, z], [p[0] + 0.3, p[1] - 0.05, z])
          .tri([p[0] + 0.3, p[1] - 0.05, z], [p[0], p[1] - 0.75, z], [p[0] - 0.3, p[1] - 0.05, z]);
        if (k % 2) mb.use(0xfff1cf, M.NEON).sphere(p[0] + 0.55, p[1] - 0.14, z, 0.1, 4, 3);
      }
    });
  }
}
/** Food and souvenir stall, front +z. */
function stall(mb, x, z, yaw, k, r) {
  const c = [0xe8707f, 0x5b8df0, 0xf2a03c, 0x5fb0a0, 0x9a7be8][k % 5];
  mb.setSeed(90 + k * 5)
    .push()
    .translate(x, 0.05, z)
    .rotateY(yaw);
  mb.use(0xfaf1ea, M.WOOD).box(-1.8, 0, -1.3, 1.8, 1.05, 1.1);
  mb.box(-1.8, 1.05, -1.3, 1.8, 2.7, -1.15, 'xXzZ');
  for (const s of [-1, 1]) mb.use(0xffffff).box(s * 1.8, 1.05, 0.95, s * 1.68, 2.7, 1.1, 'xXzZ');
  mb.use(0xd9b27c, M.WOOD).box(-1.95, 1.05, 0.7, 1.95, 1.13, 1.4, 'xXyYzZ');
  person(mb, 0.4, 0.3, -0.4, 0, r);
  const n = 8,
    w = 4.4;
  for (let i = 0; i < n; i++) {
    const a = -w / 2 + (w * i) / n,
      b = a + w / n;
    mb.use(i % 2 ? 0xfaf7ee : c)
      .quad([a, 2.55, 2.1], [b, 2.55, 2.1], [b, 3.3, 0], [a, 3.3, 0])
      .quad([b, 2.55, -1.8], [a, 2.55, -1.8], [a, 3.3, 0], [b, 3.3, 0])
      .box(a, 2.25, 2.06, b, 2.55, 2.1, 'zZ')
      .box(a, 2.3, -1.8, b, 2.55, -1.76, 'zZ');
    mb.quad([b, 2.52, 2.1], [a, 2.52, 2.1], [a, 3.27, 0], [b, 3.27, 0]).quad(
      [a, 2.52, -1.8],
      [b, 2.52, -1.8],
      [b, 3.27, 0],
      [a, 3.27, 0],
    );
  }
  mb.use(0xe8ecf0).box(-1.3, 3.36, 0.34, 1.3, 4.02, 0.46, 'xXyYz');
  mb.sign('h', 5 + k * 9, 0, 3.69, 0.48, 2.5);
  mb.use(0xffd98c, M.EMISSIVE, 50).sphere(-1.2, 2.35, 1.3, 0.16, 6, 4).sphere(1.2, 2.35, 1.3, 0.16, 6, 4);
  person(mb, -0.6, 0, 2.6, PI, r);
  if (k % 2) person(mb, 0.4, 0, 3.4, PI, r);
  mb.pop();
}

// ------------------------------------------------------------------------------------------------ small rides
export const SPIN = {
  ferris_spin_carousel: { x: -44, z: 83, speed: 0.42 },
  ferris_spin_swing: { x: -46, z: 41, speed: -0.75 },
  ferris_spin_cups: { x: 62, z: 91.5, speed: 0.35 },
  ferris_spin_planes: { x: 64, z: 19, speed: -0.5 },
};
const stripes = (mb, x, y, z, r0, h, r1, n, A, B) => {
  for (let i = 0; i < n; i++)
    mb.use(i % 2 ? A : B).cyl(x, y, z, r0, h, 2, { r1, cap: false, a0: (i / n) * TAU, a1: ((i + 1) / n) * TAU });
};
function horse(mb, r) {
  const c = r.pick([0xfffaf2, 0xf2e2cc, 0xf6d3dc, 0xd8e6f4]);
  mb.use(c).push().translate(0, 1.15, 0).scale(0.27, 0.3, 0.62).sphere(0, 0, 0, 1, 7, 5).pop();
  mb.beam([0, 1.3, 0.42], [0, 1.9, 0.78], 0.2, 0.3, false).beam([0, 1.92, 0.66], [0, 1.72, 1.12], 0.18, 0.24);
  for (const [x, z, q] of [
    [-0.14, 0.42, 0.3],
    [0.14, 0.42, 0.12],
    [-0.14, -0.42, -0.2],
    [0.14, -0.42, -0.36],
  ])
    mb.beam([x, 1.02, z], [x, 0.42, z + q], 0.1, 0.1, false);
  mb.use(r.pick([0xf28fa8, 0x7fb2e0, 0xf7c948, 0x9a7be8]))
    .box(-0.3, 1.28, -0.22, 0.3, 1.47, 0.22, 'xXYzZ')
    .beam([0, 1.5, 0.32], [0, 2.02, 0.62], 0.07, 0.28)
    .beam([0, 1.25, -0.6], [0, 0.75, -0.85], 0.12, 0.14);
  mb.use(GOLD).cyl(0, 0.35, 0.02, 0.04, 3.5, 5, { cap: false });
}
function rides(out, mb, lod, r) {
  {
    // carousel
    const { x, z } = SPIN.ferris_spin_carousel,
      c = out.mesh('ferris_spin_carousel');
    mb.setSeed(101);
    mb.use(0xe4ded4, M.STONE).cyl(x, 0, z, 9.2, 0.35, lod ? 10 : 32);
    c.setSeed(102);
    if (lod) {
      c.use(0xf28fa8).cyl(x, 4.6, z, 9, 3.4, 10, { r1: 0.5, capBottom: true });
      c.use(0xfaf1da).cyl(x, 0.35, z, 2.2, 4.3, 6, { cap: false });
    } else {
      c.use(0xf5e0c0, M.WOOD).cyl(x, 0.42, z, 8.4, 0.22, 32, { capBottom: true });
      stripes(c, x, 5.1, z, 8.9, 3, 1, 16, 0xfaf7ee, 0xf28fa8);
      c.use(0xfff4e4).cyl(x, 5.04, z, 8.7, 0.04, 32, { cap: false, capBottom: true });
      stripes(c, x, 4.4, z, 8.95, 0.7, 8.95, 32, GOLD, 0xe8707f);
      c.use(0xf28fa8).cyl(x, 8.1, z, 1, 0.9, 12, { r1: 0.8 }).use(GOLD).cyl(x, 9, z, 0.8, 1.5, 10, { r1: 0.05 });
      for (let i = 0; i < 32; i++) {
        const a = ((i + 0.5) / 32) * TAU;
        c.use(0xfff1cf, M.NEON).sphere(x + cos(a) * 9.05, 4.75, z - sin(a) * 9.05, 0.13, 5, 3);
      }
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU,
          b = ((i + 1) / 12) * TAU;
        c.use(i % 2 ? 0xbfe0f4 : 0xf7e3b0, i % 2 ? M.GLASS : M.PLAIN).cyl(x, 0.64, z, 2.1, 4, 1, {
          cap: false,
          a0: a,
          a1: b,
        });
      }
      for (let i = 0; i < 12; i++) {
        const a = ((i + 0.5) / 12) * TAU;
        c.use(GOLD).cyl(x + cos(a) * 8.1, 0.64, z - sin(a) * 8.1, 0.07, 4.4, 5, { cap: false });
      }
      for (let ringI = 0; ringI < 2; ringI++)
        for (let i = 0; i < 10 + ringI * 4; i++) {
          const a = ((i + ringI * 0.5) / (10 + ringI * 4)) * TAU,
            R = 4.4 + ringI * 2.4;
          c.setSeed(r.i(0, 255))
            .push()
            .translate(x + cos(a) * R, 0.55 + r.f(0, 0.5), z - sin(a) * R)
            .rotateY(a + PI);
          horse(c, r);
          if (r.chance(0.6)) person(c, 0, 1.06, -0.05, 0, r, true);
          c.pop();
        }
    }
  }
  {
    // wave swinger
    const { x, z } = SPIN.ferris_spin_swing,
      c = out.mesh('ferris_spin_swing');
    mb.setSeed(104)
      .use(0xdfe8f0, M.METAL_PANEL)
      .cyl(x, 0, z, 4.5, 0.7, lod ? 8 : 24, { r1: 4 })
      .cyl(x, 0.7, z, 1.5, 9.8, lod ? 6 : 16, { r1: 1, cap: false });
    c.setSeed(105);
    if (lod) c.use(0x5b8df0).cyl(x, 10.5, z, 7.6, 2.8, 10, { r1: 1, capBottom: true });
    else {
      stripes(c, x, 11.3, z, 7.8, 2.4, 1.4, 16, 0xfaf7ee, 0x5b8df0);
      stripes(c, x, 10.4, z, 7.4, 0.9, 7.8, 16, 0xf7c948, 0xfaf7ee);
      c.use(0xeaf2fa).cyl(x, 10.4, z, 7.4, 0.02, 24, { cap: false, capBottom: true });
      c.use(0xf7c948).cyl(x, 13.7, z, 1.4, 1.2, 12, { r1: 0.1 });
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU;
        c.use(0xfff1cf, M.NEON).sphere(x + cos(a) * 7.72, 10.9, z - sin(a) * 7.72, 0.14, 5, 3);
      }
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU,
          R = i % 2 ? 6.8 : 5.2,
          top = [x + cos(a) * R, 10.42, z - sin(a) * R],
          q = [x + cos(a) * (R + 4.6), 4.2, z - sin(a) * (R + 4.6)];
        c.use(0x8a93a8);
        for (const s of [-0.25, 0.25])
          c.beam(add(top, [sin(a) * s, 0, cos(a) * s]), add(q, [sin(a) * s, 0, cos(a) * s]), 0.035, 0.035, false);
        c.push()
          .translate(...q)
          .rotateY(a + PI)
          .rotateZ(0.62)
          .use(RAINBOW[i % 10])
          .box(-0.3, -0.5, -0.28, 0.3, -0.42, 0.25, 'xXyYzZ')
          .box(-0.3, -0.42, -0.28, 0.3, 0.1, -0.22, 'xXYzZ');
        if (r.chance(0.8)) person(c, 0, -0.42, -0.1, 0, r, true);
        c.pop();
      }
      const F = [];
      for (let i = 0; i <= 26; i++) F.push([x + cos((i / 26) * TAU) * 14.4, z + sin((i / 26) * TAU) * 14.4]);
      railing(mb, F.slice(0, 24), 0.1, 1.05, 0xffffff);
    }
  }
  {
    // tea cups
    const { x, z } = SPIN.ferris_spin_cups,
      c = out.mesh('ferris_spin_cups');
    mb.setSeed(107);
    c.setSeed(108);
    mb.use(0xe8dcf2).cyl(x, 0, z, 9, 0.3, lod ? 10 : 32);
    c.use(0xf6c4d4).cyl(x, 0.33, z, 8.3, 0.2, lod ? 10 : 32);
    if (!lod) {
      for (let i = 0; i < 9; i++) {
        const a = (i / 8) * TAU,
          R = i === 8 ? 0 : 5.6,
          X = x + cos(a) * R,
          Z = z - sin(a) * R,
          C = RAINBOW[i],
          k = i === 8 ? 1.5 : 1;
        c.use(0xfffaf2).cyl(X, 0.53, Z, 1.75 * k, 0.12, 16, { r1: 1.95 * k });
        if (i === 8) {
          c.use(C)
            .sphere(X, 1.75, Z, 1.25, 12, 8)
            .use(0xfffaf2)
            .cyl(X, 2.85, Z, 0.8, 0.25, 12, { r1: 0.5 })
            .use(GOLD)
            .sphere(X, 3.25, Z, 0.2, 6, 4)
            .tube(
              [
                [X + 1.1, 1.6, Z],
                [X + 1.8, 1.9, Z],
                [X + 2.2, 2.6, Z],
              ],
              0.2,
              6,
            )
            .tube(
              [
                [X - 1.1, 2.4, Z],
                [X - 1.9, 2.3, Z],
                [X - 1.9, 1.4, Z],
                [X - 1.1, 1.2, Z],
              ],
              0.13,
              5,
            );
          continue;
        }
        c.use(C).cyl(X, 0.65, Z, 0.95, 0.85, 16, { r1: 1.42, cap: false });
        c.use(0xfffaf2).cyl(X, 1.38, Z, 1.43, 0.14, 16, { cap: false });
        c.use(0xf5e0c0).cyl(X, 0.95, Z, 0, 0.3, 16, { r1: 1.32, cap: false });
        c.use(C).tube(
          [
            [X + cos(a) * 1.35, 1.35, Z - sin(a) * 1.35],
            [X + cos(a) * 1.95, 1.25, Z - sin(a) * 1.95],
            [X + cos(a) * 1.85, 0.85, Z - sin(a) * 1.85],
            [X + cos(a) * 1.15, 0.8, Z - sin(a) * 1.15],
          ],
          0.09,
          5,
        );
        for (let q = 0; q < 2; q++) person(c, X + (q ? 0.55 : -0.55), 0.85, Z, q ? -1.57 : 1.57, r, true);
      }
      const F = [];
      for (let i = 0; i <= 22; i++)
        F.push([x + cos((i / 24) * TAU + 3.4) * 10.4, z + sin((i / 24) * TAU + 3.4) * 10.4]);
      railing(mb, F, 0.1, 1, 0xf28fa8);
    }
  }
  {
    // flying planes
    const { x, z } = SPIN.ferris_spin_planes,
      c = out.mesh('ferris_spin_planes');
    mb.setSeed(110)
      .use(0xf4f1ea, M.METAL_PANEL)
      .cyl(x, 0, z, 2.6, 1.2, lod ? 6 : 16, { r1: 2 });
    c.setSeed(111)
      .use(0xe8707f)
      .cyl(x, 1.25, z, 1.1, 4.2, lod ? 6 : 14, { r1: 0.8 });
    if (!lod) {
      c.use(GOLD).sphere(x, 6.1, z, 0.9, 12, 8);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU,
          y = 3.2 + 1.6 * sin(i * 2.1),
          P = [x + cos(a) * 8, y, z - sin(a) * 8];
        c.use(0xe8ecf0, M.METAL_PANEL).beam([x + cos(a) * 0.8, 3.4, z - sin(a) * 0.8], P, 0.18, 0.24);
        c.push()
          .translate(P[0], y + 0.1, P[2])
          .rotateY(a)
          .use(RAINBOW[i]);
        c.push()
          .rotateX(PI / 2)
          .cyl(0, -1.5, 0, 0.25, 1.4, 10, { r1: 0.62, capBottom: true, cap: false })
          .cyl(0, -0.1, 0, 0.62, 1.3, 10, { r1: 0.5 })
          .pop();
        c.use(0xfaf7ee)
          .box(-2.1, -0.12, -0.1, 2.1, 0.02, 0.7, 'xXyYzZ')
          .box(-0.8, 0.1, -1.55, 0.8, 0.18, -1.15, 'xXyYzZ')
          .box(-0.05, 0.1, -1.6, 0.05, 0.9, -1.1, 'xXYzZ');
        c.use(GOLD).box(-0.7, -0.08, 1.24, 0.7, 0.08, 1.3, 'xXyYzZ');
        person(c, 0, 0.02, -0.15, 0, r, true);
        c.pop();
      }
    }
  }
  {
    // pirate ship: A frames and a hull swung to one side
    const x = -46,
      z = 8;
    mb.setSeed(113).use(0x5b8df0, M.METAL_PANEL);
    for (const s of [-1, 1])
      for (const e of [-1, 1])
        lod
          ? mb.beam([x + e * 7, 0.1, z + s * 5.2], [x, 14, z + s * 3.2], 0.8, 0.8, false)
          : mb.tube(
              [
                [x + e * 7, 0.1, z + s * 5.2],
                [x, 14, z + s * 3.2],
              ],
              0.36,
              8,
            );
    mb.use(0xf7c948)
      .push()
      .translate(x, 14, z - 3.8)
      .rotateX(PI / 2)
      .cyl(0, 0, 0, 0.6, 7.6, lod ? 6 : 12, { capBottom: true })
      .pop();
    mb.push().translate(x, 14, z).rotateZ(0.42);
    if (lod) mb.use(0x9a5a3c).box(-8, -11.6, -1.7, 8, -9.4, 1.7, 'xXyYzZ');
    else {
      const N = 12,
        S = (i) => {
          const t = (i / N) * 2 - 1;
          return [
            t * 9,
            -11.6 + 2.6 * t * t * t * t + 0.5 * t * t,
            1.75 * (1 - 0.72 * abs(t) ** 3),
            -9.6 + 1.9 * t * t,
          ];
        };
      for (let i = 0; i < N; i++) {
        const a = S(i),
          b = S(i + 1);
        for (const s of [1, -1]) {
          const q = [
            [a[0], a[1], s * a[2] * 0.35],
            [b[0], b[1], s * b[2] * 0.35],
            [b[0], b[3], s * b[2]],
            [a[0], a[3], s * a[2]],
          ];
          mb.use(i % 2 ? 0x9a5a3c : 0xa9683f, M.WOOD);
          s > 0 ? mb.quad(...q) : mb.quad(q[1], q[0], q[3], q[2]);
          mb.use(GOLD).beam([a[0], a[3] + 0.05, s * a[2]], [b[0], b[3] + 0.05, s * b[2]], 0.14, 0.2, false);
        }
        mb.use(0x8a5236, M.WOOD).quad(
          [a[0], a[1], -a[2] * 0.35],
          [b[0], b[1], -b[2] * 0.35],
          [b[0], b[1], b[2] * 0.35],
          [a[0], a[1], a[2] * 0.35],
        );
        mb.use(0xd9b27c, M.WOOD).quad(
          [a[0], a[3] - 0.55, a[2] * 0.93],
          [b[0], b[3] - 0.55, b[2] * 0.93],
          [b[0], b[3] - 0.55, -b[2] * 0.93],
          [a[0], a[3] - 0.55, -a[2] * 0.93],
        );
        if (i > 1 && i < N - 2)
          for (const s of [-0.9, -0.3, 0.3, 0.9])
            person(mb, (a[0] + b[0]) / 2, (a[3] + b[3]) / 2 - 0.9, s, i < N / 2 ? PI / 2 : -PI / 2, r, true);
      }
      mb.use(0xe8ecf0);
      for (const s of [-1, 1])
        for (const e of [-1, 1]) mb.beam([e * 5, -9.3, s * 1.5], [0, 0, s * 2.4], 0.2, 0.2, false);
      mb.use(GOLD)
        .sphere(9.2, -6.9, 0, 0.55, 8, 6)
        .tube(
          [
            [8.6, -7.6, 0],
            [10.2, -6.7, 0],
            [11.4, -5.2, 0],
          ],
          0.14,
          5,
        );
      mb.use(0xe8707f)
        .beam([-0.12, -9.6, 0], [-0.12, -4.4, 0], 0.18, 0.18)
        .use(0xfffaf2)
        .tri([0, -4.6, 0.05], [0, -8.6, 0.05], [3.6, -8.4, 0.05])
        .tri([0, -8.6, 0.05], [0, -4.6, 0.05], [3.6, -8.4, 0.05]);
    }
    mb.pop();
    if (!lod)
      railing(
        mb,
        [
          [x - 13, z + 6.5],
          [x + 13, z + 6.5],
          [x + 13, z - 6.5],
          [x - 13, z - 6.5],
          [x - 13, z + 3],
        ],
        0.1,
        1.1,
        0xffffff,
      );
  }
  {
    // drop tower, 72 m
    const x = -42,
      z = -34,
      H = 70,
      a = 1.5;
    mb.setSeed(115);
    if (lod) {
      mb.use(0xf4f1ea).box(x - 1.6, 0, z - 1.6, x + 1.6, H, z + 1.6);
      for (let y = 8; y < H - 6; y += 16) mb.use(0xf2606a).box(x - 1.8, y, z - 1.8, x + 1.8, y + 8, z + 1.8, 'xXzZ');
      mb.use(0xf7c948).cyl(x, H, z, 3.2, 4.6, 8, { r1: 0.4, capBottom: true });
      mb.use(0x5b8df0).cyl(x, 0, z, 6.4, 3.4, 8);
      return;
    }
    const n = 28,
      C = (y) => (Math.floor(y / 8) % 2 ? 0xf2606a : 0xfaf7ee);
    for (let i = 0; i < n; i++) {
      const y0 = 3 + (i * (H - 3)) / n,
        y1 = 3 + ((i + 1) * (H - 3)) / n;
      mb.use(C((y0 + y1) / 2), M.METAL_PANEL);
      for (const [p, q] of [
        [-a, -a],
        [a, -a],
        [a, a],
        [-a, a],
      ])
        mb.cbox(x + p, y0, z + q, 0.42, y1 - y0, 0.42, 'xXzZ');
      const K = [
        [-a, a],
        [a, a],
        [a, -a],
        [-a, -a],
      ];
      for (let k = 0; k < 4; k++) {
        const p = K[k],
          q = K[(k + 1) % 4];
        stick(mb, [x + p[0], i % 2 ? y0 : y1, z + p[1]], [x + q[0], i % 2 ? y1 : y0, z + q[1]], 0.16);
        stick(mb, [x + p[0], y1 - 0.12, z + p[1]], [x + q[0], y1 - 0.12, z + q[1]], 0.16);
      }
    }
    for (const s of [-1, 1])
      for (const e of [-1, 1])
        mb.use(0x5b8df0, M.NEON).box(
          x + s * 1.77,
          4,
          z + e * 1.5 - 0.06,
          x + s * 1.89,
          H - 1,
          z + e * 1.5 + 0.06,
          'xXzZ',
        );
    mb.use(0xf7c948, M.METAL_PANEL).cyl(x, H, z, 3.3, 1.4, 20, { capBottom: true });
    mb.use(0xf2606a).cyl(x, H + 1.4, z, 2.8, 2.4, 20, { r1: 0.5 });
    mb.use(0xfff1cf, M.NEON).cyl(x, H + 0.5, z, 3.38, 0.3, 20, { cap: false });
    mb.use(0xffffff)
      .cyl(x, H + 3.8, z, 0.08, 3, 5)
      .use(0xff5a4a, M.EMISSIVE, 120)
      .sphere(x, H + 6.9, z, 0.24, 6, 4);
    mb.use(0x5b8df0, M.METAL_PANEL).cyl(x, 0, z, 6.8, 0.8, 24, { r1: 6.6 });
    mb.use(0xfaf7ee).cyl(x, 0.8, z, 2.9, 2.2, 16);
    const gy = 44;
    mb.use(0xf7c948, M.METAL_PANEL);
    for (const y of [gy, gy + 1.7]) {
      const P = [];
      for (let i = 0; i <= 20; i++) P.push([x + cos((i / 20) * TAU) * 3.1, y, z + sin((i / 20) * TAU) * 3.1]);
      mb.tube(P, 0.2, 6);
    }
    for (let i = 0; i < 20; i++) {
      const q = ((i + 0.5) / 20) * TAU;
      mb.push()
        .translate(x, gy, z)
        .rotateY(q)
        .use(i % 2 ? 0xf2606a : 0x5b8df0)
        .box(-0.36, 0.2, 3.3, 0.36, 1.75, 3.44, 'xXyYzZ')
        .box(-0.36, 0.2, 3.44, 0.36, 0.34, 3.95, 'xXyYZ');
      person(mb, 0, 0.32, 3.52, 0, r, true);
      mb.pop();
    }
    const F = [];
    for (let i = 0; i <= 22; i++) F.push([x + cos((i / 24) * TAU + 1.2) * 9.4, z + sin((i / 24) * TAU + 1.2) * 9.4]);
    railing(mb, F, 0.1, 1.1, 0xffffff);
  }
}

// ------------------------------------------------------------------------------------------------ coasters and flume
/** True when a vertical support at (x,z) reaching up to y would cut a lower pass of any track. */
function cuts(x, z, y, F, i, rad) {
  const T = tracks();
  for (const G of [T.steel, T.wood, T.flume])
    for (let j = 0; j < G.length; j++) {
      const f = G[j];
      if (G === F && min(abs(i - j), G.length - abs(i - j)) < 6) continue;
      if (f.p[1] < y - 1.2 && hypot(f.p[0] - x, f.p[2] - z) < rad) return true;
    }
  return false;
}
const off = (f, s, u) => [
  f.p[0] + f.s[0] * s + f.u[0] * u,
  f.p[1] + f.s[1] * s + f.u[1] * u,
  f.p[2] + f.s[2] * s + f.u[2] * u,
];
/** Near version: deviates less than 9 cm from the dense track. */
const nearRing = (F) => farRing(F, 0.9976, 0.9965, 10);
/** Thinned closed track: a frame is kept where direction or bank has turned too far (cosines ct, cu) or after len metres. Default: far version. */
const farRing = (F, ct = 0.914, cu = 0.88, len = 34) => {
  const o = [F[0]];
  let l = 0;
  const step = F.len / F.length,
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (let i = 1; i < F.length - 2; i++)
    if (dot(F[i].t, F[l].t) < ct || dot(F[i].u, F[l].u) < cu || (i - l) * step > len) {
      o.push(F[i]);
      l = i;
    }
  o.push(F[0]);
  return o;
};
function steelCoaster(mb, lod, r) {
  const F = tracks().steel,
    C = lod ? farRing(F) : nearRing(F),
    RED = 0xe8483f;
  mb.setSeed(121);
  if (lod) {
    mb.use(RED);
    sweep(mb, C, rect(-0.9, -1.1, 0.9, 0.1));
    mb.use(0xf4f1ea);
    for (let i = 0; i < F.length; i += 14) {
      const f = F[i];
      if (f.p[1] > 7 && f.u[1] > 0.5 && !cuts(f.p[0], f.p[2], f.p[1], F, i, 1.5))
        stick(mb, [f.p[0], 0, f.p[2]], [f.p[0], f.p[1] - 1.1, f.p[2]], 0.9);
    }
    mb.use(0xe9dfd2).box(98.4, 0, 42, 109.6, 6.8, 82, 'xXzZ');
    for (let k = 0; k < 6; k++)
      mb.use(k % 2 ? 0xf5c52e : 0xe8483f, M.ROOF_METAL).box(
        97.4 + k * 2.2,
        6.8,
        41,
        99.6 + k * 2.2,
        9.6 - abs(k - 2.5) * 0.7,
        83.5,
        'Y' + (k ? '' : 'x') + (k === 5 ? 'X' : ''),
      );
    return;
  }
  mb.use(RED, M.METAL_PANEL);
  for (const s of [-0.6, 0.6])
    mb.tube(
      C.map((f) => off(f, s, -0.1)),
      0.1,
      4,
    );
  mb.tube(
    C.map((f) => off(f, 0, -0.95)),
    0.27,
    6,
  );
  for (let i = 0; i < F.length; i += 1) {
    const f = F[i];
    stick(mb, off(f, -0.6, -0.12), off(f, 0, -0.75), 0.14);
    stick(mb, off(f, 0.6, -0.12), off(f, 0, -0.75), 0.14);
    if (i % 2) stick(mb, off(f, -0.6, -0.12), off(f, 0.6, -0.12), 0.14);
  }
  mb.use(0xffb0a0, M.NEON);
  sweep(
    mb,
    C,
    [
      [0.29, -0.98],
      [0.29, -0.9],
    ],
    true,
  );
  sweep(
    mb,
    C,
    [
      [-0.29, -0.9],
      [-0.29, -0.98],
    ],
    true,
  );
  // lift hill: chain guide, stair with rail on one side
  const up = F.map((f, i) => i).filter(
      (i) => F[i].p[0] > 196 && F[i].t[2] < -0.5 && F[i].p[1] > 10 && F[i].p[1] < 44.5,
    ),
    U = up.map((i) => F[i]);
  mb.use(0x8a93a8);
  sweep(mb, U, rect(-0.12, -0.2, 0.12, -0.05));
  mb.use(0xcfd6dc, M.METAL_PANEL);
  sweep(mb, U, rect(1.0, -0.5, 1.75, -0.42));
  mb.use(0xf4f1ea);
  sweep(mb, U, rect(1.7, 0.6, 1.77, 0.67));
  U.forEach((f, k) => {
    if (k % 2 === 0)
      mb.beam(off(f, 1.73, -0.42), off(f, 1.73, 0.6), 0.06, 0.06, false).beam(
        off(f, 0.2, -0.95),
        off(f, 1.6, -0.5),
        0.1,
        0.1,
        false,
      );
  });
  // columns
  mb.use(0xf7f5ee, M.METAL_PANEL);
  const foot = (x, z) => mb.use(0xcbd3da, M.CONCRETE).cbox(x, 0, z, 1.4, 0.4, 1.4).use(0xf7f5ee, M.METAL_PANEL);
  let last = -99;
  for (let i = 0; i < F.length; i++) {
    const f = F[i],
      h = f.p[1];
    if (h < 2.6 || f.u[1] < 0.35 || i - last < (h > 26 ? 7 : 5)) continue;
    const top = off(f, 0, -1.15),
      sx = -f.t[2] / (hypot(f.t[0], f.t[2]) || 1),
      sz = f.t[0] / (hypot(f.t[0], f.t[2]) || 1),
      ok = (x, z, y) =>
        abs(x) < 208 &&
        abs(z) < 157 &&
        !cuts(x, z, y, F, i, 2.1) &&
        !onPath(x, z, 0.8) &&
        !BLOCK.some((b) => x > b[0] && x < b[2] && z > b[1] && z < b[3]);
    if (h > 15) {
      const k = h * 0.17,
        A = [top[0] + sx * k, top[2] + sz * k],
        B = [top[0] - sx * k, top[2] - sz * k],
        q = (t, s) => [top[0] + s * sx * k * (1 - t), top[1] * t, top[2] + s * sz * k * (1 - t)];
      if (ok(...A, h) && ok(...B, h) && ok(top[0], top[2], h)) {
        for (const p of [A, B]) {
          foot(...p);
          mb.tube([[p[0], 0.3, p[1]], top], 0.3, 6);
        }
        for (let t = 0.22; t < 0.85; t += 9 / h) {
          mb.beam(q(t, 1), q(t, -1), 0.24, 0.24, false);
          if (t + 9 / h < 0.85) mb.beam(q(t, 1), q(t + 9 / h, -1), 0.16, 0.16, false);
        }
        last = i;
        continue;
      }
    }
    let done = false;
    for (const k of [0, 2.6, -2.6, 4.4, -4.4]) {
      const x = top[0] + sx * k,
        z = top[2] + sz * k;
      if (!ok(x, z, h)) continue;
      foot(x, z);
      k ? mb.tube([[x, 0.3, z], [x, top[1] - abs(k) * 0.55, z], top], 0.27, 6) : mb.tube([[x, 0.3, z], top], 0.27, 6);
      done = true;
      break;
    }
    if (done) last = i;
  }
  // loop: a portal beside the ring carries its crown
  const li = F.reduce((b, f, i) => (f.u[1] < F[b].u[1] ? i : b), 0),
    f = F[li],
    T = off(f, 0, -0.95);
  for (const s of [-1, 1]) {
    const X = T[0] + s * 6.4;
    foot(X, T[2] - 0.01);
    mb.tube(
      [
        [X, 0.3, T[2]],
        [X - s * 1.2, T[1] - 3, T[2]],
        [T[0], T[1] + 0.35, T[2]],
      ],
      0.36,
      8,
    );
  }
  for (const k of [-0.09, 0.09]) {
    const g = F[(li + Math.round(k * F.length * 0.24) + F.length) % F.length],
      q = off(g, 0, -0.95),
      s = Math.sign(k);
    if (q[1] > 6) mb.tube([[T[0] + s * 6 * 0.95, q[1] - 1.5, T[2]], q], 0.2, 6);
  }
  // station
  mb.setSeed(125);
  const X = 104;
  for (const s of [-1, 1])
    mb.use(0xe9dfd2, M.PAVING)
      .box(X + s * 1.35, 0, 42, X + s * 5.6, 3.7, 82)
      .use(0xf2c33c)
      .box(X + s * 1.5, 3.73, 42.4, X + s * 1.8, 3.73, 81.6, 'Y');
  for (let z = 45; z < 82; z += 8.5)
    for (const s of [-1, 1])
      mb.use(0xffffff, M.METAL_PANEL).tube(
        [
          [X + s * 5.1, 3.7, z],
          [X + s * 5.6, 7.4, z],
          [X + s * 3.2, 9, z],
          [X, 9.5, z],
        ],
        0.16,
        6,
      );
  for (const e of [1, -1]) {
    const S = [
      [-6.6, 7],
      [-5.4, 8.2],
      [-3, 9.3],
      [0, 9.8],
      [3, 9.3],
      [5.4, 8.2],
      [6.6, 7],
    ];
    for (let k = 0; k < 6; k++) {
      const a = S[k],
        b = S[k + 1],
        q = [
          [X + a[0], a[1], 83.5],
          [X + b[0], b[1], 83.5],
          [X + b[0], b[1], 41],
          [X + a[0], a[1], 41],
        ];
      mb.use(e > 0 ? (k % 2 ? 0xf5c52e : 0xe8483f) : 0xf4f1ea, M.ROOF_METAL);
      e > 0 ? mb.quad(...q) : mb.quad(...q.map((p) => [p[0], p[1] - 0.12, p[2]]).reverse());
    }
  }
  mb.use(0xe8483f, M.EMISSIVE, 50);
  mb.push()
    .translate(X - 7, 0, 62)
    .rotateY(-PI / 2);
  letters(mb, 'KAITEN', 0, 7.6, 0, 1.9, 0.34, 0.35);
  mb.pop();
  mb.push()
    .translate(X - 5.6, 0, 0)
    .rotateY(-PI / 2);
  for (const z of [48, 76]) steps(mb, z - 2, z + 2, 22 * 0.32, 0.1, 3.7, 0xd9d3ca);
  mb.pop();
  railing(
    mb,
    [
      [X - 5.4, 50.2],
      [X - 5.4, 73.8],
    ],
    3.7,
    1.1,
    0xffffff,
  );
  railing(
    mb,
    [
      [X + 5.4, 42.4],
      [X + 5.4, 81.6],
    ],
    3.7,
    1.1,
    0xffffff,
  );
  for (let i = 0; i < 18; i++) person(mb, X - r.f(2.2, 5), 3.7, r.f(44, 80), r.f(0, TAU), r);
}
function woodCoaster(mb, lod, r) {
  const F = tracks().wood,
    C = lod ? farRing(F) : nearRing(F),
    WD = 0xe9d6b4,
    D2 = 0xb9794f;
  mb.setSeed(131);
  if (lod) {
    mb.use(D2);
    sweep(mb, C, rect(-1.5, -0.6, 1.5, 0));
    mb.use(WD);
    let P = null;
    for (let i = 0; i < F.length; i += 6) {
      const f = F[i];
      if (f.p[1] < 6 || onPath(f.p[0], f.p[2], 0)) {
        P = null;
        continue;
      }
      const h = f.p[1] - 0.6,
        k = 1.2 + h * 0.1,
        s = (i / 6) % 2 ? 1 : -1,
        a = [f.p[0] + f.s[0] * k * s, 0, f.p[2] + f.s[2] * k * s],
        m = [f.p[0], h * 0.55, f.p[2]];
      stick(mb, a, [f.p[0] + f.s[0] * s, h, f.p[2] + f.s[2] * s], 0.6);
      if (P && h > 12) stick(mb, P, m, 0.5);
      P = m;
    }
    mb.use(0xe2c9a4)
      .box(64, 0, -88, 98, 7.3, -76.2, 'xXzZ')
      .use(0xc8504a, M.ROOF_SHINGLE)
      .gable(64, -88, 98, -76.2, 7.3, 4.4, { axis: 'x', over: 0.9, gableHex: 0xfaf1da });
    return;
  }
  mb.use(D2, M.WOOD);
  sweep(mb, C, rect(-1, -0.5, 1, -0.14));
  mb.use(0x7f8b9c, M.METAL_PANEL);
  for (const s of [-0.62, 0.62])
    sweep(
      mb,
      C,
      [
        [s + 0.09, -0.14],
        [s + 0.09, 0],
        [s - 0.09, 0],
        [s - 0.09, -0.14],
      ],
      true,
    );
  mb.use(WD, M.WOOD);
  for (const s of [-1, 1]) {
    sweep(
      mb,
      C,
      s > 0
        ? [
            [1.03, -0.36],
            [1.6, -0.36],
            [1.6, -0.28],
            [1.03, -0.28],
          ]
        : [
            [-1.03, -0.28],
            [-1.6, -0.28],
            [-1.6, -0.36],
            [-1.03, -0.36],
          ],
      true,
    );
    mb.use(0xffe3a8, M.EMISSIVE);
    sweep(mb, C, [
      [s * 1.62 - 0.05, 0.72],
      [s * 1.62 + 0.05, 0.72],
      [s * 1.62, 0.82],
    ]);
    mb.use(WD, M.WOOD);
  }
  const N = F.length,
    G = 4.4,
    B = [];
  for (let i = 0; i < N - 1; i += 2) {
    const f = F[i],
      h = f.p[1] - 0.55,
      l = hypot(f.s[0], f.s[2]) || 1,
      s = [f.s[0] / l, f.s[2] / l],
      c = h > 1.6 && !cuts(f.p[0], f.p[2], f.p[1], F, i, 3.6) && !onPath(f.p[0], f.p[2], 1.2);
    B.push({
      f,
      h,
      s,
      ok: c,
      P: (y, q) => [f.p[0] + s[0] * q * (1.3 + (h - y) * 0.1), y, f.p[2] + s[1] * q * (1.3 + (h - y) * 0.1)],
    });
  }
  B.forEach((b, i) => {
    for (const s of [-1, 1]) stick(mb, off(b.f, s * 1.62, -0.36), off(b.f, s * 1.62, 0.76), 0.07);
    if (!b.ok) return;
    const { h, P } = b,
      c = B[(i + 1) % B.length];
    for (const s of [-1, 1]) stick(mb, P(0, s), P(h, s), 0.26);
    stick(mb, P(h - 0.1, -1.25), P(h - 0.1, 1.25), 0.26);
    for (let y = G, k = 0; y - G < h - 1.2; y += G, k++) {
      const y0 = y - G,
        y1 = min(y, h - 0.15);
      stick(mb, P(y0, (k + i) % 2 ? 1 : -1), P(y1, (k + i) % 2 ? -1 : 1), 0.13);
      if (y < h - 0.8) {
        stick(mb, P(y, -1), P(y, 1), 0.2);
        if (c.ok && y < c.h - 0.4) for (const s of [-1, 1]) stick(mb, P(y, s), c.P(y, s), 0.2);
      }
      if (c.ok && i % 4 === (k % 2) * 2 && y1 < c.h) for (const s of [-1, 1]) stick(mb, P(y0, s), c.P(y1, s), 0.12);
    }
  });
  // station with a red gabled roof
  mb.setSeed(135);
  const x0 = 64,
    x1 = 98;
  mb.use(0xe2c9a4, M.WOOD).box(x0, 0, -80.6, x1, 3.3, -76.2, 'xXYzZ').box(x0, 0, -88, x1, 3.3, -83.4, 'xXYzZ');
  for (let x = x0 + 1; x <= x1 - 1; x += 6.4)
    for (const z of [-76.8, -87.4])
      mb.use(0xfaf1da, M.WOOD)
        .cbox(x, 3.3, z, 0.3, 4, 0.3, 'xXzZ')
        .beam([x, 6, z], [x, 7.3, z + (z > -80 ? -1.6 : 1.6)], 0.16, 0.16, false);
  mb.use(0xc8504a, M.ROOF_SHINGLE).gable(x0, -88, x1, -76.2, 7.3, 4.4, {
    axis: 'x',
    over: 0.9,
    th: 0.25,
    gableHex: 0xfaf1da,
    gableMat: M.WOOD,
  });
  mb.use(0xe9d6b4, M.WOOD).box(x0 + 0.1, 7.28, -87.9, x1 - 0.1, 7.28, -76.3, 'y');
  mb.use(0xfaf1da, M.WOOD).box(77, 11.7, -83.8, 85, 13.4, -80.4, 'xXzZ');
  mb.use(0xc8504a, M.ROOF_SHINGLE).hip(77, -83.8, 85, -80.4, 13.4, 2, { over: 0.4 });
  mb.use(0xc8504a, M.EMISSIVE, 40);
  letters(mb, 'TAIFU', 81, 8.3, -74.2, 1.7, 0.3, 0.3);
  mb.use(0x8f6a4a, M.WOOD).box(75.2, 8, -75.4, 86.8, 8.2, -74.2, 'xXyYzZ');
  for (const x of [68, 92]) steps(mb, x - 1.8, x + 1.8, -76.2 + 19 * 0.32, 0.1, 3.3, 0xd9d3ca);
  railing(
    mb,
    [
      [70, -76.5],
      [90, -76.5],
    ],
    3.3,
    1.1,
    0xfaf1da,
    { mat: M.WOOD },
  );
  for (let i = 0; i < 16; i++) person(mb, r.f(66, 96), 3.3, r.f(-80, -77.2), r.f(0, TAU), r);
}
function mountain(mb, lod, r) {
  // faceted rock with a waterfall in one sector
  const cx = -150,
    cz = -52,
    R = 38,
    H = 37,
    S = lod ? 12 : 30,
    K = lod ? 4 : 10,
    V = [];
  for (let k = 0; k <= K; k++) {
    const q = k / K,
      o = [];
    for (let i = 0; i < S; i++) {
      const a = (i / S) * TAU,
        w = 1 + 0.12 * sin(a * 3 + 1) + 0.07 * sin(a * 5 + 2.3),
        n = q > 0.02 && q < 0.99 ? r.f(-1, 1) : 0,
        rr = q * R * w + n * 1.1,
        prof = (1 - q) ** 0.8 * (0.74 + 0.26 * cos(a * 2 + q * 3)) + 0.22 * max(0, 1 - q * 3.2);
      o.push([cx + cos(a) * rr, k === K ? -0.3 : max(0, H * prof * 0.92 + n * 1.7), cz + sin(a) * rr * 0.96]);
    }
    V.push(o);
  }
  const fall = lod ? 1 : 4;
  const pk = [cx, H * 0.96, cz];
  for (let i = 0; i < S; i++) V[0][i] = pk;
  mb.setSeed(141);
  for (let k = 0; k < K; k++)
    for (let i = 0; i < S; i++) {
      const j = (i + 1) % S,
        a = V[k][i],
        b = V[k + 1][i],
        c = V[k + 1][j],
        d = V[k][j],
        put = (p, q, s) => {
          const n = unit(cross(add(q, p, -1), add(s, p, -1))),
            g = n[1],
            y = (p[1] + q[1] + s[1]) / 3;
          if (!lod && i === fall && k > 1) mb.use(k % 2 ? 0xbfe6fa : 0xe4f5fd, M.PLAIN);
          else if (g > 0.76 || y < 3) mb.use(r.pick([0x8cc66e, 0x7fbf63, 0x9ccc78]), M.GRASS);
          else mb.use(r.pick([0xd8c4ae, 0xcdb7a4, 0xe0cfba, 0xc2ada0]), M.STONE);
          mb.tri(p, q, s);
        };
      if (k === 0) put(a, c, b);
      else {
        put(a, d, c);
        put(a, c, b);
      }
    }
  if (lod) return;
  for (let i = 0; i < 46; i++) {
    const k = r.i(3, K - 1),
      q = r.i(0, S - 1);
    if (abs(q - fall) < 2) continue;
    const v = V[k][q];
    gardenTree(mb, v[0], v[1] - 0.3, v[2], r.f(3.2, 6.5), r, 0, r.chance(0.65) ? 'pine' : 'round');
  }
  const a = ((fall + 0.5) / S) * TAU;
  basin(mb, cx + cos(a) * 41, cz + sin(a) * 40, 6, 5, 0.55, 20, { stone: 0xcdb7a4 });
}
function flume(mb, lod, r) {
  const F = tracks().flume,
    W = 0x7cc8ee,
    pool = (f) => f.p[2] > -41 && f.p[2] < -3 && abs(f.p[0] + 106) < 9;
  mb.setSeed(145);
  const N = F.length,
    s0 = F.findIndex((f, i) => pool(F[(i + N - 1) % N]) && !pool(f)),
    C = [];
  for (let i = 0; i < N; i++) {
    const f = F[(s0 + i) % N];
    if (!pool(f)) C.push(f);
  }
  const c = 0x9fc0d8;
  if (lod) {
    mb.use(c);
    sweep(
      mb,
      C.filter((_, i) => i % 6 === 0 || i === C.length - 1),
      rect(-1.2, -0.7, 1.2, 0.2),
    );
    for (let i = 0; i < C.length; i += 9)
      if (C[i].p[1] > 4)
        mb.use(0xf4f1ea).beam([C[i].p[0], 0, C[i].p[2]], [C[i].p[0], C[i].p[1] - 0.6, C[i].p[2]], 0.8, 0.8, false);
  } else {
    mb.use(c, M.CONCRETE);
    sweep(
      mb,
      C,
      [
        [-0.98, 0],
        [-0.98, 0.5],
        [-1.16, 0.5],
        [-1.16, -0.34],
        [1.16, -0.34],
        [1.16, 0.5],
        [0.98, 0.5],
        [0.98, 0],
      ],
      true,
    );
    mb.use(W, M.WATER_STILL);
    sweep(
      mb,
      C,
      [
        [0.98, 0],
        [-0.98, 0],
      ],
      true,
    );
    let last = -9;
    C.forEach((f, i) => {
      const h = f.p[1] - 0.34;
      if (i - last < 3) return;
      if (h < 3) {
        mb.use(0xcbd3da, M.CONCRETE)
          .push()
          .translate(f.p[0], 0, f.p[2])
          .rotateY(Math.atan2(f.t[0], f.t[2]))
          .cbox(0, 0, 0, 1.7, h, 0.5, 'xXzZ')
          .pop();
        last = i;
        return;
      }
      if (cuts(f.p[0], f.p[2], f.p[1], F, F.indexOf(f), 2.4)) return;
      last = i;
      const k = 0.95 + h * 0.07,
        P = (y, s) => [f.p[0] + f.s[0] * s * lerp(k, 0.95, y / h), y, f.p[2] + f.s[2] * s * lerp(k, 0.95, y / h)];
      mb.use(0xf4f1ea, M.METAL_PANEL);
      for (const s of [-1, 1]) mb.tube([P(0, s), P(h, s)], 0.17, 6);
      for (let y = 4; y < h - 1; y += 4) {
        mb.beam(P(y, -1), P(y, 1), 0.16, 0.16, false);
        mb.beam(P(y - 4, (y / 4) % 2 ? 1 : -1), P(y, (y / 4) % 2 ? -1 : 1), 0.12, 0.12, false);
      }
    });
  }
  // splash pool
  const x0 = -114,
    x1 = -98,
    z0 = -42,
    z1 = -3;
  mb.use(W, M.WATER_STILL).box(x0 + 0.6, 1.42, z0 + 0.6, x1 - 0.6, 1.42, z1 - 0.6, 'Y');
  mb.use(0xe0cfba, M.STONE);
  for (const b of [
    [x0, z0, x1, z0 + 0.6],
    [x0, z1 - 0.6, x1, z1],
    [x0, z0 + 0.6, x0 + 0.6, z1 - 0.6],
    [x1 - 0.6, z0 + 0.6, x1, z1 - 0.6],
  ])
    mb.box(b[0], 0, b[1], b[2], 1.75, b[3]);
  if (lod) return;
  for (let i = 0; i < 26; i++) {
    const s = r.sign(),
      t = r.f(0, 1);
    mb.use(0xf2fafe, M.PLAIN).sphere(
      -106 + s * (1.2 + t * 3.4),
      1.5 + (1 - t) * r.f(0.2, 1.9),
      -35 + t * 6 + r.f(-0.6, 0.6),
      r.f(0.2, 0.62) * (1.1 - t * 0.5),
      5,
      3,
    );
  }
  // boarding house over the trough
  mb.setSeed(148).use(0xd9b27c, M.WOOD).box(-117, 0, 33.2, -93, 2.5, 38, 'xXYzZ');
  for (const x of [-116.4, -109, -101, -93.6])
    mb.use(0x8f6a4a, M.WOOD).cbox(x, 2.5, 37.5, 0.36, 3.4, 0.36, 'xXzZ').cbox(x, 0, 26.4, 0.36, 5.9, 0.36, 'xXzZ');
  mb.use(0x6e8a78, M.ROOF_SHINGLE).gable(-117, 26, -93, 38, 5.9, 3.6, {
    axis: 'x',
    over: 0.8,
    th: 0.22,
    gableHex: 0xd9b27c,
    gableMat: M.WOOD,
  });
  steps(mb, -98, -94.4, 38 + 14 * 0.32, 0.05, 2.5, 0xc9a67a);
  railing(
    mb,
    [
      [-116.8, 37.8],
      [-98.2, 37.8],
    ],
    2.5,
    1.05,
    0xf5e6c8,
    { mat: M.WOOD },
  );
  for (let i = 0; i < 14; i++) person(mb, r.f(-116, -95), 2.5, r.f(33.8, 37), r.f(0, TAU), r);
}
function trains(out, r) {
  const T = tracks(),
    mb = out.mesh('ferris_trains');
  for (const t of TRAINS) {
    const F = T[t.track],
      i0 = nearIdx(F, ...t.at),
      d = F[i0].d;
    for (let k = 0; k < t.n; k++) {
      mb.push();
      mb._mul(basis(frameAt(F, d - k * t.gap), 0));
      buildCar(mb, t.car, k === 0, r);
      mb.pop();
    }
  }
}

const TREES = ['tree_round_s', 'tree_sakura', 'tree_zelkova', 'tree_camphor', 'tree_pine'];
// ------------------------------------------------------------------------------------------------ everything else
function life(mb, lod, r, out, beds) {
  if (lod) {
    const G = [0x6fb45c, 0x5ba35a, 0x7fbf63, 0xf2a9c0];
    let n = 0;
    for (let k = 0; k < 900 && n < 23; k++) {
      const x = r.f(-200, 200),
        z = r.f(-150, 150);
      if (blocked(x, z, 1) || nearTrack(x, z, 5, 9)) continue;
      n++;
      mb.setSeed(k & 255)
        .use(r.pick(G), M.LEAVES)
        .sphere(x, 5.4, z, r.f(4, 6), 5, 3);
    }
    return;
  }
  const pts = [];
  let n = 0;
  for (let k = 0; k < 6000 && n < 245; k++) {
    const x = r.f(-203, 203),
      z = r.f(-153, 153),
      near = onPath(x, z, 6);
    if (
      (!near && r.chance(0.55)) ||
      blocked(x, z, 2) ||
      nearTrack(x, z, 4.6, 8) ||
      beds.some((p) => hypot(p[0] - x, p[1] - z) < p[2] + 0.8) ||
      pts.some((p) => hypot(p[0] - x, p[1] - z) < 6)
    )
      continue;
    pts.push([x, z]);
    n++;
    const t = r.weighted(TREES, [4, 5, 2, 2, 1.5]);
    out.inst(t, x, 0, z, r.f(0, TAU), r.f(0.6, 1) * (t === 'tree_camphor' ? 0.75 : 1), r.i(0, 999));
    if (r.chance(0.3)) shrub(mb, x + r.f(-2, 2), 0, z + r.f(-2, 2), r.f(0.5, 1), r);
  }
  for (let k = 0; k < 900 && n < 262; k++) {
    const x = r.f(-203, 203),
      z = r.f(-153, 153);
    if (blocked(x, z, 2) || nearTrack(x, z, 3, 2) || beds.some((p) => hypot(p[0] - x, p[1] - z) < p[2] + 0.8)) continue;
    n++;
    mb.setSeed(r.i(0, 255));
    shrub(mb, x, 0, z, r.f(0.5, 1.2), r);
  }
  for (const q of PATHS.slice(1))
    for (let i = 2, k = 0; i < q.p.length - 1; i += 3, k++) {
      const a = q.p[i],
        b = q.p[i + 1],
        l = hypot(b[0] - a[0], b[1] - a[1]),
        s = k % 2 ? 1 : -1,
        nx = ((b[1] - a[1]) / l) * s,
        nz = (-(b[0] - a[0]) / l) * s,
        at = (m) => [a[0] + nx * m, a[1] + nz * m],
        p = at(q.w / 2 - 0.5);
      if (PATHS.some((o) => o !== q && o.p.some((c, j) => j && segDist(...p, o.p[j - 1], c) < o.w / 2))) continue;
      mb.setSeed(r.i(0, 255));
      lampPost(mb, ...p, 0.05, 4.4);
      const c = [a[0] - nx * (q.w / 2 - 0.7), a[1] - nz * (q.w / 2 - 0.7)];
      if (k % 2) bench(mb, ...c, Math.atan2(nx, nz), 0.05);
    }
  for (const q of PATHS)
    for (let i = 0; i < q.p.length * 0.2; i++) {
      const a = r.pick(q.p);
      person(mb, a[0] + r.f(-0.36, 0.36) * q.w, 0.05, a[1] + r.f(-0.36, 0.36) * q.w, r.f(0, TAU), r);
    }
  for (let i = 0; i < 26; i++) {
    const a = r.f(0, TAU),
      R = r.f(9, 22);
    person(mb, 15 + cos(a) * R, 0.1, 42 + sin(a) * R, r.f(0, TAU), r);
  }
  // fountain on the castle plaza, balloon seller, food court
  mb.setSeed(161);
  basin(mb, 15, 44, 5.4, 5.4, 0.7, 32, { rim: 0.6, stone: 0xf4efe6 });
  mb.use(0xf4efe6, M.STONE)
    .cyl(15, 0.4, 44, 0.9, 2, 12, { r1: 0.5, cap: false })
    .cyl(15, 2.4, 44, 0.5, 0.5, 20, { r1: 2.2, cap: false });
  mb.use(0x7cc8ee, M.WATER_STILL).cyl(15, 2.78, 44, 2, 0.02, 20);
  mb.use(GOLD).cyl(15, 2.8, 44, 0.3, 1.4, 10, { r1: 0.2 }).sphere(15, 4.5, 44, 0.45, 10, 7);
  mb.use(0xe4f5fd);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    mb.tube(
      [0, 0.33, 0.66, 1].map((t) => [
        15 + cos(a) * (2.2 + t * 1.9),
        2.8 + 1.5 * t - 3.7 * t * t,
        44 + sin(a) * (2.2 + t * 1.9),
      ]),
      0.07,
      4,
    );
  }
  for (const [x, z] of [
    [-2, 56],
    [74, 50],
    [-60, 98],
    [-96, 121],
  ]) {
    person(mb, x, 0.11, z, 0.4, r);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4,
        q = i ? 0.72 : 0,
        y = 2.9 + (i % 3) * 0.62;
      mb.use(RAINBOW[i]).sphere(x + 0.3 + cos(a) * q, y, z + sin(a) * q, 0.27, 7, 5, { sy: 1.2 });
      mb.use(0xffffff).beam([x + 0.3, 1.2, z], [x + 0.3 + cos(a) * q, y - 0.3, z + sin(a) * q], 0.015, 0.015, false);
    }
  }
  for (let i = 0; i < 11; i++) {
    const a = i < 7 ? (i / 7) * TAU : ((i - 7) / 4) * TAU + 0.3,
      R = i < 7 ? 9.2 : 4;
    mb.setSeed(170 + i);
    parasol(mb, 60 + cos(a) * R, 68 + sin(a) * R, RAINBOW[i % 10], r, 0.1);
    for (let k = 0; k < 2; k++)
      person(mb, 60 + cos(a) * R + (k ? 1.05 : -1.05), 0.1, 68 + sin(a) * R, k ? -1.57 : 1.57, r, true);
  }
  [
    [74.5, 62, -1.57],
    [74.5, 70, -1.57],
    [46, 62, 1.57],
    [46, 71, 1.57],
    [-8, 57.5, 2.4],
    [-60, 53, 0.2],
    [-88, 98, 0.9],
    [-110, 121.5, PI],
    [-150, 122, PI],
    [-60, 14, -1.57],
    [-61, -20, -1.57],
    [-14, -64.5 + 17, 0.1],
    [101, -14, 0.8],
    [115, -34, 1.57],
    [79, 28, 1.2],
    [38, 56, -2.4],
    [-160, 36.8, 0.1],
    [-26, 104, 0],
    [34, 104.5, 0],
  ].forEach(([x, z, y], i) => stall(mb, x, z, y, i, r));
  // service yard behind the promenade
  mb.setSeed(190).use(0xb9bfc6, M.ASPHALT).box(-60, 0.05, -153, -8, 0.05, -123, 'Y');
  mb.facadeBox(
    -54,
    -149,
    -20,
    -137,
    0.05,
    6.4,
    { f: M.SHUTTER, b: M.WIN_SMALL, l: M.METAL_PANEL, r: M.WIN_SMALL },
    4.2,
    6.35,
    0xd8e2ea,
  );
  mb.use(0xa9c4d8, M.ROOF_METAL).gable(-54, -149, -20, -137, 6.4, 1.6, { axis: 'x', over: 0.3, gableHex: 0xd8e2ea });
  for (let i = 0; i < 6; i++)
    out.inst(
      r.pick(['car_kei', 'truck_kei', 'car_compact', 'van_delivery']),
      -50 + i * 6.5,
      0.05,
      -127,
      i % 2 ? 0 : PI,
      1,
      r.i(0, 99),
    );
}
export default {
  build(mb, lod, rng, { out, landmark }) {
    const r = (t) => new Rng((rng.s ^ (t * 2654435761)) >>> 0);
    ground(mb, lod, r(1), landmark);
    perimeter(mb, lod, r(2), out, landmark);
    wheel(out, lod);
    wheelBase(mb, lod, r(3));
    castle(mb, lod, r(4));
    gate(mb, lod, r(5));
    street(mb, lod, r(6));
    rides(out, mb, lod, r(7));
    steelCoaster(mb, lod, r(8));
    woodCoaster(mb, lod, r(9));
    mountain(mb, lod, r(10));
    flume(mb, lod, r(11));
    const beds = gardens(mb, lod, r(14), out);
    life(mb, lod, r(12), out, beds);
    if (!lod) trains(out, r(13));
  },
};
