// 霁海塔 Seikai Tower, 333 m. Self-supporting lattice broadcast tower: four box-truss legs on piers, latticed arches between them,
// belt trusses at 51, 87 and 117 m, an octagonal main deck (127 to 149 m), a round upper deck (223 m), antenna mast from 252 m.
// Foot town with roof garden between the legs. The small steel / garden helpers at the top are shared with sky_spire.js.
import { M } from '../../core/matids.js';
import { signedArea } from '../../core/geo.js';
import { gardenTree, shrub, hedge, planter } from '../../core/plantkit.js';

// ------------------------------------------------------------------------------------------------ helpers
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const UP = [0, 1, 0];
/** Rectangular steel member from a to b: width w in the plane of the panel, depth d along the panel normal n. */
export function bar(mb, a, b, n, w, d = w, ends = false) {
  const t = norm(sub(b, a)),
    k = n[0] * t[0] + n[1] * t[1] + n[2] * t[2],
    u = norm([n[0] - t[0] * k, n[1] - t[1] * k, n[2] - t[2] * k]),
    s = cross(u, t);
  const P = (p, i, j) => [
    p[0] + (s[0] * i * w) / 2 + (u[0] * j * d) / 2,
    p[1] + (s[1] * i * w) / 2 + (u[1] * j * d) / 2,
    p[2] + (s[2] * i * w) / 2 + (u[2] * j * d) / 2,
  ];
  const A = [P(a, -1, -1), P(a, 1, -1), P(a, 1, 1), P(a, -1, 1)],
    B = [P(b, -1, -1), P(b, 1, -1), P(b, 1, 1), P(b, -1, 1)];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    mb.quad(A[i], A[j], B[j], B[i]);
  }
  if (ends) {
    mb.quad(A[3], A[2], A[1], A[0]);
    mb.quad(B[0], B[1], B[2], B[3]);
  }
}
/** Round member. */
export function pipe(mb, a, b, r0, r1 = r0, seg = 6, caps = false) {
  const t = norm(sub(b, a)),
    s = norm(cross(t, Math.abs(t[1]) > 0.95 ? [1, 0, 0] : UP)),
    u = cross(s, t),
    base = mb.nv;
  for (let i = 0; i <= seg; i++) {
    const q = (i / seg) * Math.PI * 2,
      c = Math.cos(q),
      e = Math.sin(q),
      n = [s[0] * c + u[0] * e, s[1] * c + u[1] * e, s[2] * c + u[2] * e];
    mb.v(a[0] + n[0] * r0, a[1] + n[1] * r0, a[2] + n[2] * r0, ...n, i, 0);
    mb.v(b[0] + n[0] * r1, b[1] + n[1] * r1, b[2] + n[2] * r1, ...n, i, 1);
  }
  for (let i = 0; i < seg; i++) {
    const k = base + i * 2;
    mb.i3(k, k + 1, k + 2);
    mb.i3(k + 2, k + 1, k + 3);
  }
  if (caps)
    for (const [p, r, f] of [
      [a, r0, -1],
      [b, r1, 1],
    ]) {
      const c = mb.nv;
      mb.v(...p, t[0] * f, t[1] * f, t[2] * f);
      for (let i = 0; i <= seg; i++) {
        const q = (i / seg) * Math.PI * 2,
          x = Math.cos(q) * r,
          y = Math.sin(q) * r;
        mb.v(
          p[0] + s[0] * x + u[0] * y,
          p[1] + s[1] * x + u[1] * y,
          p[2] + s[2] * x + u[2] * y,
          t[0] * f,
          t[1] * f,
          t[2] * f,
        );
      }
      for (let i = 0; i < seg; i++) f > 0 ? mb.i3(c, c + 2 + i, c + 1 + i) : mb.i3(c, c + 1 + i, c + 2 + i);
    }
}
/** Mitred square column through [x, y, z, width] points; use(i) sets the paint of segment i. */
export function column(mb, pts, use, cap = false) {
  const R = pts.map(([x, y, z, w]) => {
    const h = w / 2;
    return [
      [x - h, y, z + h],
      [x + h, y, z + h],
      [x + h, y, z - h],
      [x - h, y, z - h],
    ];
  });
  for (let i = 0; i < pts.length - 1; i++) {
    use(i);
    for (let k = 0; k < 4; k++) {
      const j = (k + 1) % 4;
      mb.quad(R[i][k], R[i][j], R[i + 1][j], R[i + 1][k]);
    }
  }
  if (cap) mb.quad(...R[R.length - 1]);
}
/** Wall between two rings with the same number of points (slanted glazing, soffits, cones). Facade materials get whole bays per side. */
export function skin(mb, pa, ya, pb, yb, hex, mat = M.PLAIN, bay = 3, floors = 1, skip) {
  if (signedArea(pa) < 0 || (signedArea(pa) === 0 && signedArea(pb) < 0)) {
    pa = pa.slice().reverse();
    pb = pb.slice().reverse();
  }
  const n = pa.length;
  mb.color(hex);
  for (let i = 0; i < n; i++) {
    if (skip && skip(i)) continue;
    const j = (i + 1) % n,
      L = Math.hypot(pa[j][0] - pa[i][0], pa[j][1] - pa[i][1]) || Math.hypot(pb[j][0] - pb[i][0], pb[j][1] - pb[i][1]);
    const q = [
      [pa[j][0], ya, pa[j][1]],
      [pa[i][0], ya, pa[i][1]],
      [pb[i][0], yb, pb[i][1]],
      [pb[j][0], yb, pb[j][1]],
    ];
    if (mat >= 40) {
      const nb = Math.max(1, Math.round(L / bay));
      mb.mat(
        mat,
        Math.min(255, Math.round((L / nb) * 10)),
        Math.min(255, Math.round((Math.abs(yb - ya) / floors) * 10)),
      );
      mb.quad(...q, [
        [0, 0],
        [nb, 0],
        [nb, floors],
        [0, floors],
      ]);
    } else {
      mb.mat(mat);
      mb.quad(...q);
    }
  }
}
export const octa = (h, c, k = h) => [
  [-h, k - c],
  [-h + c, k],
  [h - c, k],
  [h, k - c],
  [h, -k + c],
  [h - c, -k],
  [-h + c, -k],
  [-h, -k + c],
];
export const circle = (r, n, a0 = 0, cx = 0, cz = 0) =>
  Array.from({ length: n }, (_, i) => {
    const a = a0 + (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
  });
/** Glass balustrade with a metal cap along points [x,z] at floor height y. */
export function balustrade(mb, pts, y, { h = 1.15, closed = true, hex = 0xbfe0f2, cap = 0xeef2f4, skip } = {}) {
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    if (skip && skip(i)) continue;
    const a = pts[i],
      b = pts[(i + 1) % pts.length];
    mb.use(hex, M.GLASS);
    bar(mb, [a[0], y + h / 2, a[1]], [b[0], y + h / 2, b[1]], UP, 0.07, h, !closed);
    mb.use(cap);
    bar(mb, [a[0], y + h + 0.03, a[1]], [b[0], y + h + 0.03, b[1]], UP, 0.16, 0.1, true);
  }
}
/** Flight of steps falling towards local +z from (z0, yTop) to yBot, x0..x1. Leave out 'xX' when cheek walls close the sides. */
export function steps(mb, x0, x1, z0, yTop, yBot, hex = 0xd9d7d0, tread = 0.34, faces = 'YZxX') {
  const n = Math.max(1, Math.round((yTop - yBot) / 0.165)),
    r = (yTop - yBot) / n;
  mb.use(hex, M.STONE);
  for (let i = 1; i < n; i++) mb.box(x0, yBot, z0 + (i - 1) * tread, x1, yTop - i * r, z0 + i * tread, faces);
  return z0 + (n - 1) * tread;
}
export function lamp(mb, x, z, y = 0, h = 4.6, twin = false) {
  mb.use(0x6f7d92, M.PLAIN);
  mb.cbox(x, y, z, 0.42, 0.35, 0.42);
  mb.cyl(x, y + 0.35, z, 0.09, h - 0.35, 6, { r1: 0.06, cap: false });
  if (!twin) {
    mb.use(0xfff0cc, M.EMISSIVE, 40).sphere(x, y + h + 0.22, z, 0.3, 8, 6);
    return;
  }
  bar(mb, [x - 0.9, y + h, z], [x + 0.9, y + h, z], UP, 0.1, 0.1, true);
  mb.use(0xfff0cc, M.EMISSIVE, 40);
  for (const s of [-0.9, 0.9]) mb.sphere(x + s, y + h - 0.32, z, 0.27, 8, 6);
}
export function bench(mb, x, z, yaw = 0, y = 0) {
  mb.push()
    .translate(x, y, z)
    .rotateY(yaw)
    .use(0xb98a5e, M.WOOD)
    .box(-0.9, 0.42, -0.24, 0.9, 0.5, 0.24, 'xXyYzZ')
    .box(-0.9, 0.62, -0.32, 0.9, 0.98, -0.26, 'xXyYzZ');
  mb.use(0x6f7d92);
  for (const s of [-0.7, 0.7]) mb.box(s - 0.05, 0, -0.3, s + 0.05, 0.42, 0.2, 'xXzZ');
  mb.pop();
}
/** Cafe table with parasol and two stools. */
export function parasol(mb, x, z, hex, y = 0) {
  mb.use(0xeef2f4)
    .cyl(x, y, z, 0.04, 2.5, 5, { cap: false })
    .cyl(x, y + 0.7, z, 0.45, 0.05, 8, { capBottom: true });
  mb.use(hex).cyl(x, y + 2.15, z, 1.45, 0.5, 8, { r1: 0.03, cap: false });
  mb.use(0xe8dfd2).cyl(x, y + 2.14, z, 0.03, 0.0, 3, { cap: false });
  skin(mb, circle(0.05, 8, 0, x, z), y + 2.6, circle(1.43, 8, 0, x, z), y + 2.13, 0xe8dfd2);
  mb.use(0xb98a5e, M.WOOD);
  for (const [a, b] of [
    [0.85, 0.2],
    [-0.85, -0.2],
  ])
    mb.cbox(x + a, y, z + b, 0.38, 0.45, 0.38);
}
export function flagpole(mb, x, z, h, hex, y = 0) {
  mb.use(0xe3e8ec)
    .cbox(x, y, z, 0.7, 0.3, 0.7)
    .cyl(x, y + 0.3, z, 0.08, h, 6, { r1: 0.05 });
  mb.use(hex);
  const f = [
    [0, 0],
    [0.8, 0.13],
    [1.6, -0.08],
    [2.4, 0.1],
  ];
  for (let i = 0; i < 3; i++)
    for (const s of [1, -1]) {
      const [a, b] = [f[i], f[i + 1]],
        P = (p, v) => [x + 0.08 + p[0], y + h - 1.55 + v, z + p[1] + s * 0.02],
        q = [P(a, 0), P(b, 0), P(b, 1.5), P(a, 1.5)];
      mb.quad(...(s > 0 ? q : q.reverse()));
    }
}
/** Park tree for lod 1: one blob, same first random draw (colour) and size as gardenTree. */
export function farTree(mb, x, y, z, h, rng, kind) {
  const c =
    kind === 'sakura'
      ? rng.pick([0xf7c6d6, 0xf2a9c0, 0xfbd7e2])
      : kind === 'pine'
        ? 0x3f8a5e
        : rng.pick([0x6fb45c, 0x5ba35a, 0x7fbf63, 0x4f9a5f, 0x8cc66e]);
  mb.use(c, M.LEAVES);
  if (kind === 'pine') mb.cyl(x, y + h * 0.15, z, h * 0.26, h * 0.85, 5, { r1: 0.02, cap: false });
  else mb.sphere(x, y + h * 0.6, z, h * 0.36, 5, 3, { sy: 1.05 });
}
/** Lawn with a stone kerb: top 0.2 m above the paving. */
export function lawn(mb, poly, y = 0, h = 0.2, hex = 0xa6d27c) {
  const c = poly.reduce((s, p) => [s[0] + p[0] / poly.length, s[1] + p[1] / poly.length], [0, 0]),
    inner = poly.map((p) => {
      const dx = p[0] - c[0],
        dz = p[1] - c[1],
        l = Math.hypot(dx, dz),
        k = (l - 0.42) / l;
      return [c[0] + dx * k, c[1] + dz * k];
    });
  mb.use(0xdde2e5, M.CONCRETE).prism(poly, y, y + h, { top: false });
  mb.use(0xdde2e5, M.CONCRETE);
  skin(mb, poly, y + h, inner, y + h + 0.001, 0xdde2e5, M.CONCRETE);
  mb.use(hex, M.GRASS).poly(inner, y + h + 0.001);
}
// Stroke letters on a grid of 4 x 6 (Latin) and 12 x 12 (Han)
const GLYPH = {
  S: [[4, 6, 0, 6, 0, 3, 4, 3, 4, 0, 0, 0]],
  E: [
    [4, 6, 0, 6, 0, 0, 4, 0],
    [0, 3, 3.2, 3],
  ],
  I: [[2, 0, 2, 6]],
  K: [
    [0, 0, 0, 6],
    [4, 6, 0.3, 3, 4, 0],
  ],
  A: [
    [0, 0, 2, 6, 4, 0],
    [0.9, 2, 3.1, 2],
  ],
  T: [
    [0, 6, 4, 6],
    [2, 6, 2, 0],
  ],
  O: [[0, 0, 0, 6, 4, 6, 4, 0, 0, 0]],
  W: [[0, 6, 1, 0, 2, 4.4, 3, 0, 4, 6]],
  R: [
    [0, 0, 0, 6, 4, 6, 4, 3, 0, 3],
    [1.9, 3, 4, 0],
  ],
  Y: [
    [0, 6, 2, 3, 4, 6],
    [2, 3, 2, 0],
  ],
  P: [[0, 0, 0, 6, 4, 6, 4, 3, 0, 3]],
  霁: [
    [2, 11.6, 10, 11.6],
    [0.8, 7.5, 0.8, 9.9, 11.2, 9.9, 11.2, 7.5],
    [6, 11.6, 6, 7.3],
    [2.6, 8.8, 4.4, 8.8],
    [7.6, 8.8, 9.4, 8.8],
    [2.6, 7.6, 4.4, 7.6],
    [7.6, 7.6, 9.4, 7.6],
    [1.5, 6, 10.5, 6],
    [8.6, 6, 2, 2.8],
    [3.4, 6, 10, 2.8],
    [4, 3.6, 3.7, 1.6, 2.2, 0],
    [8, 3.6, 8, 0],
  ],
  海: [
    [1, 10.5, 2.5, 9],
    [0.5, 7.5, 2, 6.2],
    [0.3, 0.5, 2.6, 4],
    [5.8, 11.6, 4, 8.6],
    [5.2, 9.9, 11.5, 9.9],
    [5.6, 8, 4.8, 1.8, 10.6, 1.8],
    [5.6, 8, 11, 8, 10.4, 0.3, 8.8, 0.6],
    [3.4, 4.8, 12, 4.8],
    [7.6, 7, 8.4, 5.9],
    [7.2, 3.9, 8, 2.8],
  ],
  塔: [
    [0, 7.4, 4.4, 7.4],
    [2.2, 11, 2.2, 2.2],
    [0, 1.4, 4.6, 3],
    [5, 10.2, 12, 10.2],
    [7, 11.6, 7, 8.8],
    [10, 11.6, 10, 8.8],
    [5, 5.4, 8.5, 9, 12, 5.4],
    [7, 5.4, 10, 5.4],
    [6.4, 0.4, 6.4, 3.8, 10.6, 3.8, 10.6, 0.4, 6.4, 0.4],
  ],
  云: [
    [2, 10.4, 10, 10.4],
    [0.5, 7, 11.5, 7],
    [5.5, 7, 2, 1.4, 9.8, 2],
    [8, 4.6, 10.8, 0.4],
  ],
  顶: [
    [0, 10.6, 5.5, 10.6],
    [3, 10.6, 3, 0.8, 1.4, 1.6],
    [6, 11.2, 12, 11.2],
    [9, 11.2, 8.4, 9.2],
    [6.8, 3.4, 6.8, 9.2, 11.4, 9.2, 11.4, 3.4],
    [9.1, 7.6, 8.8, 4, 6, 0.4],
    [9.8, 3, 12, 0.4],
  ],
};
/** Free-standing letters, text centred at x, bottom at y, facing +z. Sets nothing: call mb.use first. */
export function letters(mb, text, x, y, z, h, depth = 0.3) {
  const han = (c) => c > '\u2fff',
    adv = (c) => (c === ' ' ? 0.45 : han(c) ? 1.2 : c === 'I' ? 0.46 : 0.95) * h;
  let W = 0;
  for (const c of text) W += adv(c);
  let px = x - W / 2;
  for (const c of text) {
    const g = GLYPH[c],
      s = han(c) ? h / 12 : h / 6,
      w = (han(c) ? 0.095 : 0.15) * h,
      off = c === 'I' ? -0.24 * h : 0;
    if (g)
      g.forEach((q, k) => {
        for (let i = 0; i + 3 < q.length; i += 2)
          bar(
            mb,
            [px + off + q[i] * s, y + w / 2 + q[i + 1] * s * 0.94, z],
            [px + off + q[i + 2] * s, y + w / 2 + q[i + 3] * s * 0.94, z],
            [0, 0, 1],
            w,
            depth - (k % 3) * 0.05 - (i % 4) * 0.0125,
            true,
          );
      });
    px += adv(c);
  }
}

// ------------------------------------------------------------------------------------------------ the tower
const RED = 0xe5522f,
  WHITE = 0xf6f5f0,
  CREAM = 0xeef0f0,
  GLASS = 0x8fc4ea;
const table = (T) => (y) => {
  let i = 1;
  while (i < T.length - 1 && T[i][0] < y) i++;
  const [a, b] = [T[i - 1], T[i]],
    t = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0]))),
    m = (p, q) => (q[1] - p[1]) / (q[0] - p[0]),
    m0 = i > 1 ? (m(T[i - 2], a) + m(a, b)) / 2 : m(a, b),
    m1 = i < T.length - 1 ? (m(a, b) + m(b, T[i + 1])) / 2 : m(a, b),
    h = b[0] - a[0];
  return (
    a[1] * (1 + 2 * t) * (1 - t) ** 2 +
    m0 * h * t * (1 - t) ** 2 +
    b[1] * t * t * (3 - 2 * t) +
    m1 * h * t * t * (t - 1)
  );
};
/** half width of the tower at the outer chord, and side of the box section of one leg */
const W = table([
  [0, 46],
  [16, 39.6],
  [30, 34.3],
  [51, 27.4],
  [72, 21.8],
  [94, 17.4],
  [117, 14],
  [149, 10.9],
  [176, 8.6],
  [200, 6.9],
  [222, 5.6],
  [252, 3.5],
]);
const S = table([
  [0, 8.6],
  [51, 6.4],
  [94, 4.9],
  [126, 4],
]);
const BANDS = [
  [30, RED],
  [51, WHITE],
  [87, RED],
  [117, WHITE],
  [152, RED],
  [176, WHITE],
  [200, RED],
  [222, WHITE],
  [234, RED],
  [252, WHITE],
  [276, RED],
  [298, WHITE],
  [400, RED],
];
const paint = (y) => BANDS.find((b) => y < b[0])[1];
/** Paint of a member at height y. lit = floodlit at night: 2 chords and arches, 1 girders and rings (only on the red bands, white would burn out), 0 bracing. */
const steel = (mb, y, lit = 2) => {
  const c = paint(y);
  mb.use(c, lit === 2 || (lit && c === RED) ? M.EMISSIVE : M.PLAIN);
};
/** face k of the square tower: u across (to the right seen from outside), y up, o outwards */
const FACE = [(u, y, o) => [u, y, o], (u, y, o) => [o, y, -u], (u, y, o) => [-u, y, -o], (u, y, o) => [-o, y, u]],
  NRM = [
    [0, 0, 1],
    [1, 0, 0],
    [0, 0, -1],
    [-1, 0, 0],
  ];
const CORNERS = [
  [1, 1],
  [1, -1],
  [-1, -1],
  [-1, 1],
];

function legs(mb, lod) {
  const L = lod
    ? [2.6, 16, 30, 51, 69, 87, 117, 126]
    : [2.6, 9, 16, 23, 30, 37, 44, 51, 57.5, 64, 70.5, 77, 82, 87, 92, 97, 102, 107, 112, 117, 122, 127];
  const cw = lod ? (y) => 1.9 - y * 0.004 : (y) => 1.15 - y * 0.0028;
  for (const [sx, sz] of CORNERS) {
    const P = (i, j, y) => {
        const o = W(y),
          q = o - S(y);
        return [sx * (i ? q : o), y, sz * (j ? q : o)];
      },
      ring = [
        [0, 0],
        [0, 1],
        [1, 1],
        [1, 0],
      ],
      nr = [
        [sx, 0, 0],
        [0, 0, -sz],
        [-sx, 0, 0],
        [0, 0, sz],
      ];
    for (const [i, j] of ring)
      column(
        mb,
        L.map((y) => {
          const p = P(i, j, y);
          return [...p, cw(y)];
        }),
        (k) => steel(mb, (L[k] + L[k + 1]) / 2),
      );
    for (let k = 0; k < L.length - 1; k++)
      for (let f = 0; f < 4; f++) {
        const [a, b] = [ring[f], ring[(f + 1) % 4]],
          y0 = L[k],
          y1 = L[k + 1],
          A0 = P(...a, y0),
          A1 = P(...a, y1),
          B0 = P(...b, y0),
          B1 = P(...b, y1);
        const outer = f === 0 || f === 3;
        steel(mb, (y0 + y1) / 2, 0);
        if (lod) {
          if (outer) {
            bar(mb, k % 2 ? A0 : B0, k % 2 ? B1 : A1, nr[f], 1.15, 0.8);
            if (k % 2 === 0) {
              steel(mb, y1 - 0.1, 1);
              bar(mb, A1, B1, nr[f], 1.2, 1);
            }
          }
          continue;
        }
        bar(mb, A0, B1, nr[f], 0.42, 0.42);
        bar(mb, B0, A1, nr[f], 0.42, 0.34);
        if (y0 < 51) {
          bar(mb, mix3(A0, A1, 0.5), mix3(B0, B1, 0.5), nr[f], 0.3, 0.26);
          const q = mix3(A0, B0, 0.5),
            m = mix3(mix3(A0, A1, 0.5), mix3(B0, B1, 0.5), 0.5);
          if (k) bar(mb, q, m, nr[f], 0.26, 0.22);
        }
        steel(mb, y1 - 0.1, 1);
        bar(mb, A1, B1, nr[f], 0.55, 0.5);
        if (outer)
          for (const [p, d] of [
            [A1, 1],
            [B1, -1],
          ]) {
            const t = norm(sub(B1, A1));
            bar(
              mb,
              [p[0] + t[0] * d * 0.3, y1, p[2] + t[2] * d * 0.3],
              [p[0] + t[0] * d * 1.45, y1, p[2] + t[2] * d * 1.45],
              nr[f],
              1.5,
              0.6,
              true,
            );
          } // gusset plates
      }
    if (!lod)
      for (const y of [16, 30, 44, 64, 77]) {
        steel(mb, y - 0.1, 0);
        bar(mb, P(0, 0, y), P(1, 1, y), UP, 0.35, 0.3);
        bar(mb, P(0, 1, y), P(1, 0, y), UP, 0.35, 0.38);
      } // plan bracing keeps the box square
  }
}
/** Latticed arches, belt trusses and big diagonals between the legs. */
function between(mb, lod) {
  for (let f = 0; f < 4; f++) {
    const F = FACE[f],
      n = NRM[f],
      U = 34.2,
      Y0 = 8.5,
      RISE = 37,
      N = lod ? 9 : 26;
    for (const inner of lod ? [0] : [0, 1]) {
      const at = (u, y) => F(u, y, W(y) - (inner ? S(y) : 0)),
        arc = (g, t) => {
          const a = Math.PI * t,
            r = g;
          return at(-Math.cos(a) * (U + r), Y0 + Math.sin(a) * (RISE + r));
        };
      for (let i = 0; i < N; i++) {
        const t0 = i / N,
          t1 = (i + 1) / N,
          a = arc(0, t0),
          b = arc(0, t1),
          c = arc(2.7, t0),
          d = arc(2.7, t1),
          y = (a[1] + b[1]) / 2;
        if (y < 10) continue;
        steel(mb, y);
        if (lod) {
          bar(mb, arc(1.3, t0), arc(1.3, t1), n, 2.6, 1.4);
          continue;
        }
        bar(mb, a, b, n, 0.85, 0.8);
        steel(mb, y, 1);
        bar(mb, c, d, n, 0.7, 0.66);
        steel(mb, y, 0);
        bar(mb, b, d, n, 0.3, 0.5);
        bar(mb, i < N / 2 ? a : c, i < N / 2 ? d : b, n, 0.32, 0.4);
        if (inner && i % 2 === 0) {
          const q = W(a[1]),
            g = Math.PI * t0,
            p = F(-Math.cos(g) * U, a[1], q);
          bar(mb, a, p, UP, 0.35, 0.35);
        }
      }
      if (!lod && !inner) {
        // spandrel: posts and diagonals between the arch and the first belt
        const yOn = (u) => Y0 + (RISE + 2.7) * Math.sqrt(Math.max(0, 1 - (u / (U + 2.7)) ** 2));
        steel(mb, 45, 0);
        for (let u = -22; u <= 22.1; u += 4) {
          const uu = u + 0;
          bar(mb, at(uu, yOn(uu)), at(uu, 51), n, 0.42, 0.42);
          if (u < 21) {
            const v = uu + 4;
            bar(mb, at(uu, uu < 0 ? 51 : yOn(uu)), at(v, uu < 0 ? yOn(v) : 51), n, 0.32, 0.3);
          }
        }
      }
    }
    for (const [y0, y1, m] of [
      [51, 57.5, 10],
      [87, 92, 8],
      [117, 122, 6],
    ])
      for (const inner of lod ? [0] : [0, 1]) {
        const o = (y) => W(y) - (inner ? S(y) : 0),
          u0 = W(y0) - S(y0),
          u1 = W(y1) - S(y1),
          k = lod ? m / 2 : m;
        steel(mb, y0 + 1, 1);
        bar(mb, F(-u0, y0, o(y0)), F(u0, y0, o(y0)), n, lod ? 1.5 : 0.8, lod ? 1.3 : 0.7);
        bar(mb, F(-u1, y1, o(y1)), F(u1, y1, o(y1)), n, lod ? 1.5 : 0.8, lod ? 1.3 : 0.7);
        steel(mb, y0 + 1, 0);
        for (let i = 0; i < k; i++) {
          const p = (q, y, u) => F(u * (-1 + (2 * q) / k), y, o(y));
          if (lod) {
            bar(mb, p(i, i % 2 ? y0 : y1, i % 2 ? u0 : u1), p(i + 1, i % 2 ? y1 : y0, i % 2 ? u1 : u0), n, 1, 0.8);
            continue;
          }
          bar(mb, p(i, y0, u0), p(i + 1, y1, u1), n, 0.36, 0.42);
          bar(mb, p(i + 1, y0, u0), p(i, y1, u1), n, 0.36, 0.34);
          if (i) bar(mb, p(i, y0, u0), p(i, y1, u1), n, 0.4, 0.5);
        }
        if (inner)
          for (let i = 0; i <= 4; i++) {
            const t = -1 + i / 2,
              a = F(u1 * t, y1, W(y1)),
              b = F(u1 * t, y1, o(y1));
            bar(mb, a, b, UP, 0.4, 0.36);
          }
      }
    for (const [y0, y1, d] of [
      [57.5, 87, 1.9],
      [92, 117, 1.5],
    ]) {
      // X of the open panels: each arm is itself a small ladder truss
      const o = (y) => W(y) - 0.0,
        u0 = W(y0) - S(y0),
        u1 = W(y1) - S(y1),
        ym = y0 + (y1 - y0) * (u0 / (u0 + u1));
      steel(mb, y0 + 6, 1);
      for (const s of [-1, 1]) {
        const a = F(s * u0, y0, o(y0)),
          m = F(0, ym, o(ym)),
          b = F(-s * u1, y1, o(y1));
        if (lod) {
          bar(mb, a, b, n, 1.5, s > 0 ? 1.1 : 0.9);
          continue;
        }
        for (const [p, q] of [
          [a, m],
          [m, b],
        ]) {
          steel(mb, y0 + 6, 1);
          const t = norm(sub(q, p)),
            v = norm(cross(n, t)),
            e = (r, k) => [r[0] + (v[0] * k * d) / 2, r[1] + (v[1] * k * d) / 2, r[2] + (v[2] * k * d) / 2],
            N2 = 8,
            dz = s > 0 ? 0.06 : 0;
          for (const k of [-1, 1]) bar(mb, e(p, k), e(q, k), n, 0.42, 0.42 + dz);
          steel(mb, y0 + 6, 0);
          for (let i = 0; i < N2; i++)
            bar(
              mb,
              mix3(e(p, i % 2 ? 1 : -1), e(q, i % 2 ? 1 : -1), i / N2),
              mix3(e(p, i % 2 ? -1 : 1), e(q, i % 2 ? -1 : 1), (i + 1) / N2),
              n,
              0.24,
              0.24 + dz / 2,
            );
        }
      }
      const um = W(ym) - S(ym);
      bar(mb, F(-um, ym, o(ym)), F(um, ym, o(ym)), n, lod ? 1.2 : 0.6, lod ? 0.7 : 0.54);
    }
  }
}
/** Lift shaft, open stair around it and the ties to the belts. */
function shaft(mb, lod) {
  const h = 3.1;
  mb.use(0xd8e2ea, M.METAL_PANEL).box(-h, 20, -h, h, 122, h, 'xXzZ');
  if (lod) return;
  for (const [sx, sz] of CORNERS) {
    const p = (y) => [sx * 5.6, y, sz * 5.6, 0.5],
      Y = [21.6, 30, 51, 87, 117, 122];
    column(mb, Y.map(p), (i) => steel(mb, (Y[i] + Y[i + 1]) / 2, 1));
  }
  for (let f = 0; f < 4; f++) {
    const F = FACE[f];
    mb.use(0x9cc7ea, M.GLASS);
    for (const s of [-1.5, 1.5])
      mb.quad(F(s - 0.9, 26, h + 0.06), F(s + 0.9, 26, h + 0.06), F(s + 0.9, 120, h + 0.06), F(s - 0.9, 120, h + 0.06));
  }
  const n = 46,
    dy = (118 - 21.6) / n; // zigzag stair of about 600 steps, four flights per turn
  for (let i = 0; i < n; i++) {
    const F = FACE[i % 4],
      y0 = 21.6 + i * dy,
      y1 = y0 + dy,
      m = NRM[i % 4];
    steel(mb, y0, 0);
    bar(mb, F(-3.4, y0 + 0.1, 4.3), F(3.4, y1 + 0.1, 4.3), UP, 1.1, 0.16);
    bar(mb, F(3.3, y1 + 0.1, 4.3), F(4.9, y1 + 0.1, 4.3), UP, 1.24, 0.14, true);
    mb.use(0xeef2f4);
    bar(mb, F(-3.4, y0 + 0.75, 4.86), F(3.4, y1 + 0.75, 4.86), m, 1.0, 0.06);
    steel(mb, y0, 0);
    bar(mb, F(-5.6, y1, 5.6), F(5.6, y1, 5.6), m, 0.28, 0.28);
    if (i % 2) bar(mb, F(-5.6, y0, 5.6), F(5.6, y1, 5.6), m, 0.22, 0.2);
  }
  for (const y of [57.5, 92]) {
    steel(mb, y - 1);
    for (const [sx, sz] of CORNERS) {
      const q = W(y) - S(y);
      bar(mb, [sx * 5.6, y - 0.6, sz * 5.6], [sx * q, y - 0.6, sz * q], UP, 0.6, 0.7);
      bar(mb, [sx * 5.6, y - 5, sz * 5.6], [sx * q, y - 0.9, sz * q], UP, 0.35, 0.35);
    }
  }
}
function mainDeck(mb, lod) {
  const P = (h) => octa(h, h * 0.27),
    tr = (hex, m = M.PLAIN) => mb.use(hex, m),
    slab = (h, y0, y1, hex, m) => {
      tr(hex, m);
      mb.prism(P(h), y0, y1, { bottom: true });
    };
  slab(17, 126.4, 127.4, WHITE, M.METAL_PANEL);
  skin(mb, P(16.2), 127.4, P(17.2), 132.2, GLASS, lod ? M.CURTAIN_GRID : M.GLASS, 2.6, 1);
  slab(18.1, 132.2, 133.1, RED, M.EMISSIVE);
  skin(mb, P(17.1), 133.1, P(18.3), 139.2, GLASS, lod ? M.CURTAIN_GRID : M.GLASS, 2.6, 2);
  slab(19.2, 139.2, 140.2, WHITE, M.METAL_PANEL);
  skin(mb, P(13.6), 140.2, P(13.6), 145.2, 0xa9d3e8, lod ? M.CURTAIN_GRID : M.GLASS, 2.4, 1);
  slab(14.8, 145.2, 146.1, RED, M.EMISSIVE);
  slab(12.2, 146.1, 149.4, WHITE, M.LOUVER);
  if (lod) return;
  mb.use(CREAM, M.METAL_PANEL).prism(P(9.5), 121.5, 126.4, { top: false, bottom: true }); // plant floor under the deck
  for (const [ha, ya, hb, yb, b, mid] of [
    [16.2, 127.4, 17.2, 132.2, 1.7, 129.7],
    [17.1, 133.1, 18.3, 139.2, 1.7, 136.2],
    [13.6, 140.2, 13.6, 145.2, 1.7, 143],
  ]) {
    // real mullions, sill and transom in front of the glass
    const a = P(ha + 0.06),
      c = P(hb + 0.06),
      t = (mid - ya) / (yb - ya),
      m = P(ha + 0.05 + (hb - ha) * t),
      sl = P(ha + 0.05 + (hb - ha) * (0.95 / (yb - ya)));
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8,
        k = Math.round(Math.hypot(a[j][0] - a[i][0], a[j][1] - a[i][1]) / b),
        nn = norm([a[i][0] + a[j][0], 0, a[i][1] + a[j][1]]);
      mb.use(WHITE);
      for (let q = 0; q < k; q++)
        bar(
          mb,
          mix3([a[i][0], ya, a[i][1]], [a[j][0], ya, a[j][1]], q / k),
          mix3([c[i][0], yb, c[i][1]], [c[j][0], yb, c[j][1]], q / k),
          nn,
          q ? 0.14 : 0.3,
          0.2,
        );
      bar(mb, [m[i][0], mid, m[i][1]], [m[j][0], mid, m[j][1]], nn, 0.12, 0.14);
      mb.use(0xe7ecef, M.METAL_PANEL);
      bar(mb, [sl[i][0], ya + 0.45, sl[i][1]], [sl[j][0], ya + 0.45, sl[j][1]], nn, 0.9, 0.3);
    }
  }
  mb.use(0xffe6b0, M.EMISSIVE, 20);
  for (const [h, y] of [
    [17.2, 132.12],
    [18.3, 139.12],
  ])
    skin(mb, P(h - 0.9), y, P(h - 1.5), y + 0.01, 0xffe6b0, M.EMISSIVE); // cove light behind the glass head
  balustrade(mb, P(18.7), 140.2, { h: 1.5 }); // open-air deck
  for (let i = 0; i < 8; i++) {
    const a = P(16.4)[i],
      b = P(16.4)[(i + 1) % 8];
    mb.use(0xcfd3d6, M.METAL_PANEL);
    const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
      an = Math.atan2(c[0], c[1]);
    if (i % 2) {
      bench(mb, c[0], c[1], an + Math.PI, 140.2);
    } else
      for (const s of [-1, 1]) {
        const x = c[0] + (b[0] - a[0]) * 0.3 * s,
          z = c[1] + (b[1] - a[1]) * 0.3 * s;
        mb.use(0x5e6f88).cyl(x, 140.2, z, 0.1, 1.1, 6).cyl(x, 141.3, z, 0.22, 0.34, 6, { capBottom: true });
      }
  } // benches and coin telescopes
  for (let f = 0; f < 4; f++) {
    // brackets carry the deck edge back to the leg chords
    const F = FACE[f],
      n = NRM[f];
    mb.use(RED, M.EMISSIVE);
    for (const u of [-12.4, -9.2, -4.6, 0, 4.6, 9.2, 12.4]) {
      bar(mb, F(u, 118.5, W(118.5) + 0.2), F(u, 126.4, 16.4), F(1, 0, 0), 0.5, 0.36);
    }
    bar(mb, F(-12.8, 122.6, 15.1), F(12.8, 122.6, 15.1), n, 0.36, 0.42);
    mb.use(0x8fa1b5, M.METAL_PANEL);
    for (const u of [-6, 6]) {
      mb.push();
      const p = F(u, 146.1, 13.4);
      mb.cbox(p[0], 146.1, p[2], 1.5, 1.4, 1.5);
      mb.pop();
    }
    mb.use(0xe8f0f4).push();
    {
      const p = F(0, 141.9, 19.75);
      mb.translate(...p).rotateY((f * Math.PI) / 2);
      mb.box(-2.2, -3.6, -0.35, 2.2, -2.5, 0.55, 'xXyzZ');
      mb.use(0x6f7d92);
      for (const s of [-1.9, 1.9]) {
        bar(mb, [s, -2.5, 0.1], [s, 1.2, 0.1], [0, 0, 1], 0.1);
        bar(mb, [s, 1.2, 0.15], [s, 1.2, -3.6], UP, 0.16);
      }
    }
    mb.pop(); // window cleaning gondola
  }
}
/** Single-box upper lattice between the decks and up to the mast. */
function upper(mb, lod) {
  const run = (L, wide) => {
    for (const [sx, sz] of CORNERS)
      column(
        mb,
        L.map((y) => [sx * W(y), y, sz * W(y), lod ? 1.7 - (y - 149) * 0.004 : 0.95 - (y - 149) * 0.003]),
        (k) => steel(mb, (L[k] + L[k + 1]) / 2),
      );
    for (let k = 0; k < L.length - 1; k++)
      for (let f = 0; f < 4; f++) {
        const F = FACE[f],
          n = NRM[f],
          y0 = L[k],
          y1 = L[k + 1],
          P = (t, y) => F(t * W(y), y, W(y)),
          m = !lod && y0 < wide ? 2 : 1;
        steel(mb, (y0 + y1) / 2, 0);
        for (let i = 0; i < m; i++) {
          const a = -1 + (2 * i) / m,
            b = -1 + (2 * (i + 1)) / m;
          bar(mb, P(a, y0), P(b, y1), n, lod ? 1.1 : 0.42, lod ? 0.9 : 0.42);
          bar(mb, P(b, y0), P(a, y1), n, lod ? 1.1 : 0.42, lod ? 0.7 : 0.34);
          if (i) bar(mb, P(a, y0), P(a, y1), n, 0.4, 0.5);
        }
        steel(mb, y1 - 0.1, 1);
        bar(mb, P(-1, y1), P(1, y1), n, lod ? 1.2 : 0.55, lod ? 1 : 0.56);
      }
  };
  run(
    lod
      ? [147, 162, 176, 188, 200, 211, 222.5]
      : [146.1, 152, 158, 164, 170, 176, 182, 188, 194, 200, 205.5, 211, 216.5, 223],
    188,
  );
  run(lod ? [233, 243, 252] : [232.5, 237, 241, 244.7, 248.4, 252], 0);
  mb.use(0xdfe7ec, M.METAL_PANEL).box(-1.9, 149.4, -1.9, 1.9, 221, 1.9, 'xXzZ');
  mb.use(paint(240), M.EMISSIVE).box(-0.8, 234, -0.8, 0.8, 252, 0.8, 'xXzZ');
  if (lod) return;
  const R = [
    [164, 0],
    [188, 1],
    [205.5, 0],
  ]; // catwalks with microwave dishes
  for (const [y, o] of R) {
    const w = W(y);
    for (let f = 0; f < 4; f++) {
      const F = FACE[f],
        n = NRM[f];
      mb.use(0xc3ccd2, M.METAL_PANEL);
      bar(mb, F(-w - 1.5, y + 0.45, w + 0.95), F(w + 0.35, y + 0.45, w + 0.95), UP, 1.1, 0.14, true);
      mb.use(WHITE);
      bar(mb, F(-w - 1.5, y + 1.1, w + 1.46), F(w + 1.5, y + 1.1, w + 1.46), n, 0.9, 0.06, true);
      for (let i = 0; i < 3; i++) {
        if ((i + f + o) % 3 === 0) continue;
        const r = 0.9 + 0.35 * ((i * 7 + f * 3) % 3),
          p = F(w * (-0.62 + 0.62 * i), y + 2.9 + (i % 2), w + 0.7),
          q = F(w * (-0.62 + 0.62 * i), y + 2.9 + (i % 2), w + 1.55);
        mb.use(0xeef0ee);
        pipe(mb, p, q, r, r, 12, true);
        mb.use(0x8fa1b5);
        pipe(
          mb,
          F(w * (-0.62 + 0.62 * i), y + 0.5, w + 0.5),
          F(w * (-0.62 + 0.62 * i), y + 4.6, w + 0.5),
          0.12,
          0.12,
          5,
        );
      }
    }
  }
}
function topDeck(mb, lod) {
  const n = lod ? 10 : 32,
    C = (r) => circle(r, n),
    G2 = lod ? M.CURTAIN_GRID : M.GLASS,
    slab = (r, y0, y1, hex, m) => {
      mb.use(hex, m);
      mb.prism(C(r), y0, y1, { bottom: true });
    };
  skin(mb, C(6.4), 219.6, C(10.2), 222.6, WHITE, M.METAL_PANEL);
  slab(10.9, 222.6, 223.4, RED, M.EMISSIVE);
  skin(mb, C(10.1), 223.4, C(10.9), 227.4, GLASS, G2, 1.8, 1);
  slab(11.6, 227.4, 228.2, WHITE, M.METAL_PANEL);
  skin(mb, C(7.8), 228.2, C(7.8), 231.4, 0xa9d3e8, G2, 1.8, 1);
  slab(8.6, 231.4, 232.1, RED, M.EMISSIVE);
  skin(mb, C(7.6), 232.1, C(5.2), 233.6, WHITE, M.METAL_PANEL);
  mb.use(WHITE, M.METAL_PANEL).poly(C(5.2), 233.6);
  if (lod) return;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2,
      c = Math.cos(a),
      s = Math.sin(a),
      nn = [c, 0, s];
    mb.use(WHITE);
    bar(mb, [c * 10.14, 223.4, s * 10.14], [c * 10.94, 227.4, s * 10.94], nn, 0.13, 0.16);
    bar(mb, [c * 7.84, 228.2, s * 7.84], [c * 7.84, 231.4, s * 7.84], nn, 0.11, 0.14);
    if (i % 2 === 0) {
      mb.use(RED, M.EMISSIVE);
      bar(mb, [c * 6.9, 218.6, s * 6.9], [c * 10.4, 222.6, s * 10.4], nn, 0.26, 0.34);
    }
  }
  balustrade(mb, C(11.2), 228.2, { h: 1.4 });
}
function mast(mb, lod) {
  const seg = lod ? 5 : 10,
    cyl = (y0, y1, r0, r1, y = y0) => {
      steel(mb, y + 0.1);
      mb.cyl(0, y0, 0, r0, y1 - y0, seg, { r1 });
    };
  if (lod) {
    mb.use(WHITE, M.METAL_PANEL).box(-4.4, 251.6, -4.4, 4.4, 252.8, 4.4, 'xXyYzZ');
    cyl(252.8, 276, 2, 1.8);
    cyl(276, 298, 1.6, 1.4);
    cyl(298, 320, 1.1, 0.8);
    cyl(320, 333, 0.6, 0.35);
    return;
  }
  mb.use(WHITE, M.METAL_PANEL).box(-4.5, 251.7, -4.5, 4.5, 252.3, 4.5, 'xXyYzZ');
  balustrade(
    mb,
    [
      [-4.3, -4.3],
      [4.3, -4.3],
      [4.3, 4.3],
      [-4.3, 4.3],
    ],
    252.3,
    { h: 1.1, hex: 0xeef2f4 },
  );
  cyl(252.3, 276, 0.75, 0.7);
  cyl(276, 298, 0.62, 0.5);
  cyl(298, 322, 0.5, 0.3);
  cyl(322, 331, 0.2, 0.09);
  // lower mast: square lattice with rows of broadcast panels, upper mast: panel rings, tip: batwing dipoles
  const A = [252.3, 256.2, 260.2, 264.2, 268.2, 272.1, 276],
    hw = (y) => 1.95 - (y - 252) * 0.016;
  for (const [sx, sz] of CORNERS)
    column(
      mb,
      A.map((y) => [sx * hw(y), y, sz * hw(y), 0.34]),
      () => steel(mb, 260),
      true,
    );
  for (let k = 0; k < A.length - 1; k++)
    for (let f = 0; f < 4; f++) {
      const F = FACE[f],
        n = NRM[f],
        P = (t, y) => F(t * hw(y), y, hw(y));
      steel(mb, 260);
      bar(mb, P(k % 2 ? -1 : 1, A[k]), P(k % 2 ? 1 : -1, A[k + 1]), n, 0.24, 0.22);
      bar(mb, P(-1, A[k + 1] - 0.1), P(1, A[k + 1] - 0.1), n, 0.3, 0.26);
      mb.use(CREAM);
      for (const v of [0.9, 2.5]) {
        const p = F(0, A[k] + v, hw(A[k]) + 0.42),
          q = F(0, A[k] + v + 1.1, hw(A[k]) + 0.42);
        bar(mb, p, q, n, 1.5, 0.3, true);
      }
    }
  for (let k = 0; k < 7; k++) {
    const y = 277.2 + k * 2.95;
    steel(mb, 280);
    mb.cyl(0, y - 0.35, 0, 1.25, 0.18, 10, { capBottom: true });
    for (let f = 0; f < 4; f++) {
      mb.use(CREAM);
      bar(mb, FACE[f](0, y, 1), FACE[f](0, y + 2.1, 1), NRM[f], 0.85, 0.3, true);
    }
  }
  for (let k = 0; k < 8; k++) {
    const y = 299.6 + k * 2.6;
    steel(mb, 310);
    for (let f = 0; f < 4; f++) {
      const F = FACE[f];
      bar(mb, F(0, y, 0.3), F(0, y, 1.35), UP, 0.14, 0.14, true);
      bar(mb, F(0, y - 0.6, 1.3), F(0, y + 0.6, 1.3), NRM[f], 0.16, 0.12, true);
    }
  }
  mb.use(0xff4a3a, M.EMISSIVE, 160);
  for (const y of [276.1, 298.1, 322]) mb.sphere(0, y + 0.1, 0, 0.8, 8, 6, { sy: 0.45 });
  mb.sphere(0, 331.2, 0, 0.32, 8, 6);
  mb.use(0x8fa1b5).cyl(0, 331.4, 0, 0.05, 1.6, 5);
}

// ------------------------------------------------------------------------------------------------ foot town and park
function footTown(mb, lod, rng) {
  const P = (h, c = 8) => octa(h, c),
    H = 26,
    top = 21.4;
  skin(mb, P(H - 1.4), 0.3, P(H - 1.4), 5.2, GLASS, M.STORE_GLASS, 3.4, 1);
  mb.use(WHITE, M.METAL_PANEL).prism(P(H + 0.5), 5.2, 6, { bottom: true });
  skin(mb, P(H - 0.4), 6, P(H - 0.4), 17.1, 0xf4f1ea, M.WIN_RIBBON, 3.2, 3);
  skin(mb, P(H - 0.4), 17.1, P(H - 0.4), 20.8, 0xdceaf3, M.CURTAIN_GRID, 3.2, 1);
  mb.use(RED, M.METAL_PANEL).prism(P(H + 0.3), 20.8, top, { bottom: true, topHex: 0xb5c0c8, topMat: M.ROOF_FLAT });
  // entrance hall under the south arch
  mb.use(0xe9e5dc, M.STONE).box(-15, 0, H - 1.4, 15, 0.3, 44, 'xXYZ');
  mb.use(WHITE, M.METAL_PANEL).box(-11.6, 11, H - 0.4, 11.6, 11.9, 41.5, 'xXyYZ');
  mb.facade(-10, 39.5, 10, 39.5, 0.3, 11, lod ? M.CURTAIN_GRID : M.STORE_GLASS, 2.5, lod ? 3.6 : 5.35, 0xb5d8f2);
  mb.facade(10, 39.5, 10, H - 0.4, 0.3, 11, M.CURTAIN_GRID, 2.5, 3.6, 0xb5d8f2);
  mb.facade(-10, H - 0.4, -10, 39.5, 0.3, 11, M.CURTAIN_GRID, 2.5, 3.6, 0xb5d8f2);
  mb.use(0xe9e5dc, M.STONE).prism(P(H - 0.8), 0, 0.3);
  mb.use(0xe3e8ec, M.METAL_PANEL).prism(P(7.2, 2), top, 26, { topHex: 0xc3ccd2 }); // lift lobby on the roof
  if (lod) {
    mb.use(0xa6d27c, M.GRASS)
      .box(-22, top, -20, -10, top + 0.4, 12, 'xXYzZ')
      .box(10, top, -20, 22, top + 0.4, 12, 'xXYzZ');
    return;
  }
  mb.use(WHITE);
  for (let i = 0; i < 9; i++) bar(mb, [-10 + i * 2.5, 0.3, 39.62], [-10 + i * 2.5, 11, 39.62], [0, 0, 1], 0.16, 0.24);
  bar(mb, [-10, 3.4, 39.64], [10, 3.4, 39.64], [0, 0, 1], 0.4, 0.3, true);
  for (const x of [-10.6, 10.6]) {
    mb.use(RED).cyl(x, 0.3, 41, 0.35, 10.7, 12, { cap: false });
  }
  mb.use(0x5e6f88, M.GLASS);
  for (const x of [-3.6, 0, 3.6]) {
    mb.use(0xa9d3e8, M.GLASS).cyl(x, 0.3, 40.2, 1.25, 2.7, 14, { cap: false });
    mb.use(0xeef2f4).cyl(x, 3, 40.2, 1.45, 0.32, 14, { capBottom: true });
    mb.use(0x6f7d92);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.5;
      bar(
        mb,
        [x + Math.cos(a) * 1.28, 0.3, 40.2 + Math.sin(a) * 1.28],
        [x + Math.cos(a) * 1.28, 3, 40.2 + Math.sin(a) * 1.28],
        [Math.cos(a), 0, Math.sin(a)],
        0.1,
      );
    }
  } // revolving doors
  mb.use(RED, M.EMISSIVE, 30);
  letters(mb, '霁海塔', 0, 12.3, 40.8, 3.4, 0.4);
  mb.use(0x7a8698);
  for (let i = -4; i <= 4; i++) bar(mb, [i * 1.6, 11.9, 40.45], [i * 1.6, 15.4, 40.45], [0, 0, 1], 0.1);
  for (const y of [12.6, 14.6]) bar(mb, [-6.8, y, 40.4], [6.8, y, 40.4], [0, 0, 1], 0.1);
  mb.use(0xffe2a8, M.EMISSIVE, 20);
  for (const x of [-7.5, -2.5, 2.5, 7.5]) mb.box(x - 1.6, 10.7, 39.8, x + 1.6, 10.98, 41.2, 'xXyzZ'); // downlights of the porch
  steps(mb, -15, 15, 44, 0.3, 0, 0xe2ded4);
  // facade relief: fins on the long sides, signs, shop awnings, side doors
  const fins = P(H - 0.4),
    ground = P(H - 1.4);
  for (let i = 0; i < 8; i++) {
    const a = fins[i],
      b = fins[(i + 1) % 8],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      k = Math.round(L / 3.2),
      n = norm([-(b[1] - a[1]), 0, b[0] - a[0]]);
    if (n[0] * a[0] + n[2] * a[1] < 0) {
      n[0] = -n[0];
      n[2] = -n[2];
    }
    for (let q = 0; q <= k; q++) {
      const p = mix3([a[0], 0, a[1]], [b[0], 0, b[1]], q / k),
        front = p[2] > 25 && Math.abs(p[0]) < 11.7;
      mb.use(q % 3 ? WHITE : RED);
      bar(
        mb,
        [p[0] + n[0] * 0.22, front ? 12 : 6, p[2] + n[2] * 0.22],
        [p[0] + n[0] * 0.22, 20.8, p[2] + n[2] * 0.22],
        n,
        0.2,
        0.44,
      );
    }
    const c = ground[i],
      d = ground[(i + 1) % 8];
    for (let q = 0; q < Math.round(L / 6.8); q++) {
      const m = Math.round(L / 6.8),
        p = mix3([c[0], 0, c[1]], [d[0], 0, d[1]], (q + 0.5) / m),
        yaw = Math.atan2(n[0], n[2]);
      if (p[2] > 22 && Math.abs(p[0]) < 16) continue;
      mb.push().translate(p[0], 0, p[2]).rotateY(yaw);
      mb.sign('h', rng.i(0, 127), 0, 4.45, 0.12, 4.2);
      mb.use(rng.pick([RED, 0x3f8fd0, 0xf2c33c, 0x5fb0a0, WHITE]));
      mb.quad([-2.6, 3.0, 1.75], [2.6, 3.0, 1.75], [2.6, 3.7, 0.05], [-2.6, 3.7, 0.05]);
      mb.quad([2.6, 2.99, 1.75], [-2.6, 2.99, 1.75], [-2.6, 3.69, 0.05], [2.6, 3.69, 0.05]);
      if (q % 2) planter(mb, 0, 0, 2.6, 2.4, rng);
      mb.pop();
    }
  }
  balustrade(mb, P(H - 0.3), top, { h: 1.3 });
  // roof garden: lawns, trees, playground, cafe, small stage
  const y = top;
  for (const s of [-1, 1]) {
    lawn(
      mb,
      [
        [s * 10.5, -19],
        [s * 22, -14],
        [s * 22, 6],
        [s * 10.5, 6],
      ],
      y,
    );
    for (const [x, z, h, k] of [
      [13, -16, 4.2, 'sakura'],
      [18.5, -11, 5, 'round'],
      [13.5, -5, 4.4, 'round'],
      [19.5, -2, 4.6, 'sakura'],
      [15, 3, 3.8, 'round'],
    ])
      gardenTree(mb, s * x, y + 0.2, z, h, rng, 0, k);
    for (let i = 0; i < 6; i++) shrub(mb, s * rng.f(11.5, 21), y + 0.2, rng.f(-13, 5), 0.6, rng);
    bench(mb, s * 9.4, -8, (s * -Math.PI) / 2, y);
    bench(mb, s * 9.4, 0, (s * -Math.PI) / 2, y);
  }
  for (let i = 0; i < 6; i++)
    parasol(mb, 11 + (i % 3) * 4, 11 + ((i >> 1) & 1) * 4.2 + (i > 3 ? 0 : 0), [RED, 0xf2c33c, 0x5fb0d8][i % 3], y);
  mb.use(0xf2c33c)
    .cbox(-15, y, 12, 0.2, 2.4, 0.2)
    .cbox(-13.4, y, 12, 0.2, 2.4, 0.2)
    .cbox(-15, y, 13.6, 0.2, 2.4, 0.2)
    .cbox(-13.4, y, 13.6, 0.2, 2.4, 0.2);
  mb.use(0x5fb0a0).cbox(-14.2, y + 1.3, 12.8, 1.5, 0.12, 1.5, 'xXyYzZ');
  mb.use(RED);
  skin(
    mb,
    octa(1.2, 0.001).map(([a, b]) => [a - 14.2, b + 12.8]),
    y + 2.4,
    octa(0.03, 0.001).map(([a, b]) => [a - 14.2, b + 12.8]),
    y + 3.3,
    RED,
  );
  mb.use(0xf08a3c);
  bar(mb, [-13.4, y + 1.36, 12.8], [-11, y + 0.15, 12.8], UP, 0.8, 0.08, true);
  mb.use(0xe3e8ec, M.METAL_PANEL);
  for (const x of [-6, -2.5, 1, 4.5]) mb.cbox(x, y, -20.5, 2.6, 1.9, 2);
  mb.use(0x8fa1b5, M.LOUVER);
  for (const x of [-6, -2.5, 1, 4.5]) mb.box(x - 1, y + 1.9, -21.2, x + 1, y + 2.1, -19.8, 'xXYzZ');
}
/** Carp streamers on a cable from a to b. */
function carps(mb, a, b, n, sag, rng) {
  const at = (t) => {
    const p = mix3(a, b, t);
    p[1] -= sag * 4 * t * (1 - t);
    return p;
  };
  mb.use(0x8a96a6);
  for (let i = 0; i < 10; i++) bar(mb, at(i / 10), at((i + 1) / 10), UP, 0.05);
  const C = [0xe5522f, 0x2f6fc0, 0xf2a9c0, 0x3f9f7a, 0xf2c33c, 0x6a5bc0, 0x3a4a78];
  for (let i = 0; i < n; i++) {
    const p = at((i + 0.7) / (n + 0.4)),
      L = rng.f(2, 2.9),
      dy = rng.f(-0.5, -0.15),
      dir = norm([0.8, dy, 0.6]),
      q = (d) => [p[0] + dir[0] * d * L, p[1] - 0.35 + dir[1] * d * L, p[2] + dir[2] * d * L],
      c = C[(i + rng.i(0, 1)) % C.length];
    mb.use(0xf8f6f0);
    pipe(mb, q(0), q(0.2), 0.3, 0.34, 7, true);
    mb.use(c);
    pipe(mb, q(0.2), q(0.72), 0.35, 0.2, 7);
    mb.use(0xf8f6f0);
    pipe(mb, q(0.72), q(0.8), 0.2, 0.15, 7);
    mb.use(c);
    pipe(mb, q(0.79), q(1), 0.14, 0.32, 7, true);
    mb.use(0x2f3a50);
    for (const e of [-0.31, 0.31]) mb.sphere(q(0.09)[0], q(0.09)[1] + 0.1, q(0.09)[2] + e, 0.08, 5, 4);
  }
}
function grounds(mb, lod, rng) {
  const E = 75;
  mb.use(0xc9c6bd, M.STONE).box(-E, -2, -E, E, 0, E, 'xXzZ');
  mb.use(0xe4ded0, M.PAVING).box(-E, 0, -E, E, 0, E, 'Y');
  for (const [sx, sz] of CORNERS) {
    // stepped piers under the legs
    const c = W(2) - S(2) / 2,
      x = sx * c,
      z = sz * c;
    mb.use(0xc9d0d4, M.STONE).cbox(x, 0, z, 15, 1, 15).cbox(x, 1, z, 12.4, 0.9, 12.4);
    mb.use(0xdfe4e6, M.CONCRETE);
    if (lod) mb.cbox(x, 1.9, z, 11, 0.9, 11);
    else
      for (const [i, j] of [
        [0, 0],
        [0, 1],
        [1, 1],
        [1, 0],
      ]) {
        const o = W(2.6),
          q = o - S(2.6);
        mb.cbox(sx * (i ? q : o), 1.9, sz * (j ? q : o), 2.7, 0.9, 2.7);
      }
    // corner garden
    const G2 = [
        [51, 72.4],
        [72.4, 72.4],
        [72.4, 28],
        [58, 28],
        [51, 36],
      ].map(([a, b]) => [sx * a, sz * b]),
      G3 = [
        [48, 72.4],
        [48, 53],
        [36, 53],
        [27, 60],
        [27, 72.4],
      ].map(([a, b]) => [sx * a, sz * b]);
    if (lod) {
      mb.use(0x9ccb74, M.GRASS).prism(G2, 0, 0.2);
      mb.prism(G3, 0, 0.2);
    } else {
      lawn(mb, G2);
      lawn(mb, G3);
    }
    const T = [
      [55, 68],
      [62, 70],
      [69, 66],
      [69, 57],
      [60, 59],
      [54, 54],
      [69, 48],
      [62, 45],
      [56, 40],
      [69, 38],
      [64, 33],
      [44, 69],
      [36, 69],
      [30, 67],
      [44, 59],
      [35, 60],
    ];
    T.forEach(([a, b], i) => {
      const h = rng.f(5.5, 9.5),
        k = i % 4 === 1 ? 'sakura' : i % 7 === 3 ? 'pine' : 'round',
        o = rng.f(-0.8, 0.8);
      if (!lod) gardenTree(mb, sx * a + o, 0.2, sz * b - o, h, rng.fork(i), 0, k);
      else if (i % 3 === 1) farTree(mb, sx * a + o, 0.2, sz * b - o, h * 1.3, rng.fork(i), k);
    });
    if (lod) continue;
    for (let i = 0; i < 16; i++) {
      const g = i % 2;
      shrub(
        mb,
        sx * (g ? rng.f(53, 71) : rng.f(38, 47)),
        0.2,
        sz * (g ? rng.f(38, 71) : rng.f(56, 71)),
        rng.f(0.5, 0.9),
        rng,
      );
    }
    mb.use(rng.pick([0xf2a9c0, 0xf2c33c, 0xe8748a]), M.LEAVES);
    for (let i = 0; i < 9; i++) mb.sphere(sx * (52.4 + i * 0.05), 0.32, sz * (40 + i * 1.3), 0.5, 6, 3, { half: true });
    // clipped hedge along the pad edge
    hedge(mb, sx * 73.9, sz * 27, sx * 73.9, sz * 74.2, 0, 1.0, 0.8);
    hedge(mb, sx * 26, sz * 73.9, sx * 73.4, sz * 73.9, 0, 1.06, 0.8);
    lamp(mb, sx * 49.5, sz * 46, 0, 4.6, true);
    lamp(mb, sx * 25, sz * 66, 0, 4.6, true);
    lamp(mb, sx * 25, sz * 54, 0, 4.6, true);
    lamp(mb, sx * 66, sz * 25.5, 0, 4.6, true);
    lamp(mb, sx * 56, sz * 25.5, 0, 4.6, true);
    bench(mb, sx * 25.3, sz * 62.5, (sx * -Math.PI) / 2);
    bench(mb, sx * 25.3, sz * 69, (sx * -Math.PI) / 2);
    bench(mb, sx * 60, sz * 26.4, sz > 0 ? Math.PI : 0);
    for (let i = 0; i < 4; i++) {
      mb.use(0xdfe5e8);
      const a = [
          [1, 1],
          [1, -1],
          [-1, -1],
          [-1, 1],
        ][i],
        b = [
          [1, -1],
          [-1, -1],
          [-1, 1],
          [1, 1],
        ][i];
      const p = (q) => [x + q[0] * 6.9, z + q[1] * 6.9];
      balustrade(mb, [p(a), p(b)], 1, { closed: false, h: 0.9, hex: 0xc7d3db });
    } // guard rail on the pier
    mb.use(0xfff0cc, M.EMISSIVE, 30);
    for (const [i, j] of [
      [-1, 1],
      [1, -1],
    ])
      mb.cbox(x + i * 6.2, 1.9, z + j * 6.2, 0.7, 0.5, 0.7); // floodlights on the pier
  }
  if (lod) {
    mb.use(0x6fbcec, M.WATER_STILL).cyl(0, 0, 59, 7.5, 0.5, 16);
    return;
  }
  // paving pattern: separate slabs with joints, all on one height and never overlapping
  const slabAt = (x, z, w, d, hex) =>
    mb.use(hex, M.PAVING).box(x - w / 2, 0.03, z - d / 2, x + w / 2, 0.031, z + d / 2, 'Y');
  for (let i = -6; i <= 6; i++)
    for (let j = 0; j < 7; j++) {
      const x = i * 3.6,
        z = 49.2 + j * 3.6;
      if (Math.hypot(x, z - 59) < 13 || (j === 6 && Math.abs(i) < 3)) continue;
      slabAt(x, z, 3.1, 3.1, (i + j) & 1 ? 0xd3c5ae : 0xefe9dd);
    }
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * 6.28319,
      b = a + 0.225,
      P = (r, q) => [Math.cos(q) * r, 0.03, 59 + Math.sin(q) * r];
    mb.use(i & 1 ? 0xd98b66 : 0xefe9dd, M.PAVING);
    mb.quad(P(8.9, b), P(10.6, b), P(10.6, a), P(8.9, a));
  } // ring of slabs round the fountain
  for (let j = 0; j < 12; j++) {
    const c = j & 1 ? 0xd3c5ae : 0xefe9dd;
    for (const s of [-1, 1]) slabAt(s * 47, -23.1 + j * 4.2, 2.4, 3.6, c);
    slabAt(-23.1 + j * 4.2, -49, 3.6, 2.4, c);
  }
  // fountain
  mb.use(0xe9e5dc, M.STONE);
  skin(mb, circle(8.4, 32, 0, 0, 59), 0, circle(8.2, 32, 0, 0, 59), 0.55, 0xe9e5dc, M.STONE);
  skin(mb, circle(8.2, 32, 0, 0, 59), 0.55, circle(7.4, 32, 0, 0, 59), 0.56, 0xf2efe8, M.STONE);
  skin(mb, circle(7.4, 32, 0, 0, 59).reverse(), 0.55, circle(7.4, 32, 0, 0, 59).reverse(), 0.2, 0xd5dde0, M.STONE);
  {
    const p = circle(7.4, 32, 0, 0, 59);
    mb.use(0x6fbcec, M.WATER_STILL).poly(p, 0.38);
    const q = p.map((v, i) => [v, p[(i + 1) % 32]]);
    mb.use(0xd5dde0, M.STONE);
    for (const [a, b] of q) mb.quad([a[0], 0.3, a[1]], [b[0], 0.3, b[1]], [b[0], 0.555, b[1]], [a[0], 0.555, a[1]]);
  }
  mb.use(0xe9e5dc, M.STONE)
    .cyl(0, 0.38, 59, 1.4, 0.9, 16, { r1: 0.9 })
    .cyl(0, 1.28, 59, 0.5, 0.5, 12, { r1: 2.2, cap: false });
  mb.use(0xe9e5dc, M.STONE).cyl(0, 1.78, 59, 2.2, 0.16, 16, { cap: false });
  mb.use(0x8ad2ee, M.WATER_STILL).poly(circle(2.2, 16, 0, 0, 59), 1.94);
  mb.use(0xf0fafd, M.EMISSIVE, 40);
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2,
      big = i % 2,
      r0 = big ? 6.6 : 5.2,
      r1 = big ? 3.4 : 2.7,
      h = big ? 2.6 : 1.7,
      p = Array.from({ length: 7 }, (_, k) => {
        const t = k / 6,
          r = r0 + (r1 - r0) * t;
        return [Math.cos(a) * r, 0.38 + h * 4 * t * (1 - t), 59 + Math.sin(a) * r];
      });
    mb.tube(p, big ? 0.05 : 0.035, 4);
  }
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9,
      r = i ? 0.55 : 0;
    mb.cyl(Math.cos(a) * r, 1.94, 59 + Math.sin(a) * r, 0.07, i ? 2.1 : 3.6, 5, { r1: 0.02 });
  }
  // name, ticket kiosks, flags, streamers
  mb.use(0xd2d8da, M.STONE).box(-9, 0, 71.6, 9, 0.55, 72.8);
  mb.use(RED, M.EMISSIVE, 30);
  letters(mb, 'SEIKAI TOWER', 0, 0.55, 72.3, 1.7, 0.42);
  for (const s of [-1, 1]) {
    mb.push().translate(s * 18.5, 0, 45.5);
    mb.use(WHITE, M.METAL_PANEL).cbox(0, 0, 0, 4.6, 3, 2.6);
    mb.use(RED).cbox(0, 3, 0, 5.4, 0.35, 3.4, 'xXyYzZ');
    mb.use(GLASS, M.GLASS).box(-1.9, 1.1, 1.34, 1.9, 2.3, 1.36, 'xXyYZ');
    mb.use(0xe3e8ec).box(-2.1, 0.95, 1.3, 2.1, 1.05, 1.7, 'xXyYZ');
    mb.sign('h', 11 + s, 0, 2.68, 1.36, 2.2);
    mb.pop();
    for (let i = 0; i < 4; i++) flagpole(mb, s * (12 + i * 2.6), 74, 8.5, [RED, 0xf8f6f0, 0x3f8fd0, 0xf2c33c][i]);
  }
  const hang = (u, y) => [u, y, W(y) + 0.5];
  for (const [u, x, z] of [
    [-13, -21.5, 71],
    [-4.5, -8, 69.8],
    [4.5, 8, 69.8],
    [13, 21.5, 71],
  ]) {
    carps(mb, hang(u, 51), [x, 1.2, z], 15, 5, rng);
    mb.use(0xc9d0d4, M.CONCRETE).cbox(x, 0, z, 0.9, 1.2, 0.9);
  }
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 6; j++) slabAt(-70 + i * 4.2, -23 + j * 4.2, 3.7, 3.7, (i + j) & 1 ? 0xd3c5ae : 0xefe9dd);
  for (let i = 0; i < 6; i++) {
    const z = -24.4 + i * 4.6;
    planter(mb, -50.4, 0, z, 1.3, rng, 0, 1.3, 0.6);
  }
  for (const z of [-25.4, 1.2])
    for (const x of [-71, -63]) {
      mb.use(0xd9d4cc, M.CONCRETE).cbox(x, 0, z, 2, 0.5, 2);
      gardenTree(mb, x, 0.5, z, rng.f(4.5, 5.8), rng.fork(x + z), 0, x === -71 ? 'sakura' : 'round');
    }
  for (const s of [-1, 1])
    for (const x of [-22, 0, 22]) {
      mb.use(0xd9d4cc, M.CONCRETE).cbox(x + s * 3, 0, -67, 2, 0.5, 2);
      gardenTree(mb, x + s * 3, 0.5, -67, rng.f(5, 7), rng.fork(x * 3 + s), 0, s > 0 ? 'round' : 'sakura');
    }
  // west: cafe garden, east: coach bays, north: service yard and bicycle shelter
  for (let i = 0; i < 8; i++)
    parasol(mb, -53.5 - (i % 4) * 4.8, -9 + (i >> 2) * 6, [RED, WHITE, 0xf2c33c, 0x5fb0d8][(i * 3) % 4]);
  mb.push().translate(-61, 0, 9.5);
  mb.use(0xb98a5e, M.WOOD).box(-9, 0, -3, 9, 0.25, 7, 'xXYzZ');
  mb.facadeBox(
    -7,
    -1,
    7,
    5.4,
    0.25,
    3.6,
    { f: M.PLASTER, l: M.WIN_PUNCHED, r: M.WIN_PUNCHED, b: M.STORE_GLASS },
    2.4,
    3.35,
    0xf2e4d0,
  );
  mb.use(0x6e8a78, M.ROOF_METAL);
  bar(mb, [-8.4, 3.95, 1.6], [8.4, 3.95, 1.6], [0, 1, 0.16], 9.6, 0.3, true);
  mb.sign('h', 40, 0, 3.05, -1.12, 5, 1.1, Math.PI);
  mb.pop();
  mb.use(0xa4a9b0, M.ASPHALT).box(51.5, 0, -22, 74, 0.04, 22, 'xXYzZ');
  mb.use(0xf8f8f4);
  for (let i = 0; i <= 8; i++) mb.box(56, 0.07, -20 + i * 5, 72, 0.071, -19.85 + i * 5, 'Y');
  mb.use(0xe3e8ec, M.METAL_PANEL).box(-18, 2.7, -60, 0, 2.86, -56.5, 'xXyYzZ');
  mb.use(0x6f7d92);
  for (let i = 0; i < 7; i++) mb.cbox(-17.4 + i * 2.8, 0, -59.6, 0.12, 2.7, 0.12, 'xXzZ');
  mb.use(0x8fa1b5);
  for (let i = 0; i < 16; i++) {
    const x = -17 + i * 1.08;
    bar(mb, [x, 0, -58.8], [x, 0.75, -58.6], [1, 0, 0], 0.06);
    bar(mb, [x, 0.75, -58.6], [x, 0, -58.2], [1, 0, 0], 0.06);
  }
  mb.use(0xc9d0d4, M.CONCRETE).box(5, 0, -64, 22, 0.15, -53, 'xXYzZ');
  mb.use(0xdfe6ea, M.METAL_PANEL).box(7, 0.15, -62.5, 13, 3.4, -56).box(14.5, 0.15, -62, 20, 2.8, -57);
  mb.use(0x8fa1b5, M.LOUVER).box(8, 0.8, -55.95, 12, 2.8, -55.9, 'xXyYZ');
  mb.use(0x7d9f86, M.METAL_PANEL);
  for (const [a, b, c, d] of [
    [5, -64, 22, -64],
    [22, -64, 22, -53],
    [5, -64, 5, -53],
  ])
    bar(mb, [a, 1.25, b], [c, 1.25, d], UP, 0.12, 2.2, true);
  for (let i = 0; i < 9; i++)
    for (const s of [-1, 1]) {
      mb.use(0x8a96a6);
      mb.cyl(-20 + i * 5, 0, s * 74.2, 0.13, 0.85, 8);
      mb.cyl(s * 74.2, 0, -20 + i * 5, 0.13, 0.85, 8);
    }
  for (const x of [-40, -33, 33, 40]) planter(mb, x, 0, 27, 4, rng, 0, 1.4, 0.55);
  for (const s of [-1, 1]) for (const z of [-26, -13, 0, 13, 26]) lamp(mb, s * 44, z, 0, 4.6);
}
const PROPS = [
  ['bus_coach', 64, 0.04, -17.4, 1.5708],
  ['bus_coach', 64, 0.04, -7.4, 1.5708],
  ['bus_coach', 64, 0.04, 2.6, -1.5708],
  ['bus_coach', 64, 0.04, 12.6, 1.5708],
  ['vending_machine', 16, 0, 47.5, 0],
  ['vending_machine', -16, 0, 47.5, 0],
  ['bin', 23.4, 0, 57, 0],
  ['bin', -23.4, 0, 57, 0],
  ['bin', -50, 0, -16, 0],
  ...Array.from({ length: 12 }, (_, i) => ['bicycle_parked', -16.6 + i * 1.08, 0, -57.8, 0]),
];

export default {
  build(mb, lod, rng, { out }) {
    mb.setSeed(37);
    legs(mb, lod);
    between(mb, lod);
    shaft(mb, lod);
    mainDeck(mb, lod);
    upper(mb, lod);
    topDeck(mb, lod);
    mast(mb, lod);
    footTown(mb, lod, rng.fork('town'));
    grounds(mb, lod, rng.fork('park'));
    if (lod === 0) PROPS.forEach(([id, x, y, z, yaw], i) => out.inst(id, x, y, z, yaw, 1, i * 7));
  },
};
