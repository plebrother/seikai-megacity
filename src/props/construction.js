// Building site machines, stores and huts, plus the two tower cranes (functions, drawn into a building mesh by src/buildings/construction.js).
// Origin on the ground, front = +z. Alpha 255 = takes the instance tint (machine paint), alpha 254 = keeps its colour. Footprints in FOOT ([half width, back, front]) for whoever places them.
import { M } from '../../core/matids.js';
import { triangulate } from '../../core/geo.js';
const KEEP = 254,
  TAU = Math.PI * 2,
  DARK = 0x4a5463,
  TRIM = 0x66748a,
  STEEL = 0xa9b4bf,
  PALE = 0xdde2e5,
  GLASS = 0x8fc4e8,
  YEL = 0xf4c63d,
  RED = 0xe0523a,
  WHITE = 0xf6f4ee,
  WOOD = 0xc9a06c,
  RUSTY = 0xb0694c,
  GREEN = 0x4f9f72,
  BLUE = 0x4f86c9;
const lerp = (a, b, t) => a + (b - a) * t,
  c = (mb, hex, mat = M.PLAIN, p = 0) => mb.color(hex, KEEP).mat(mat, p, 0),
  tint = (mb, hex = 0xffffff) => mb.color(hex, 255).mat(M.PLAIN, 0, 0);
const MACHINE = [0xf4c63d, 0xf0953c, 0x74a8e0, 0xa3d0a0, 0xf4efe2, 0xf4c63d],
  CABIN = [0xf6f4ee, 0xdfe9ee, 0xcfe3dc, 0xe9e2d2, 0xcfdcec];

/** Side outline [[z, y], ...] (any winding) extruded from x0 to x1. */
export function plateYZ(mb, pts, x0, x1, ends = true) {
  let A = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i],
      q = pts[(i + 1) % n];
    A += p[1] * q[0] - q[1] * p[0];
  }
  const P = A > 0 ? pts : pts.slice().reverse(); // counter-clockwise in (y, z)
  for (let i = 0; i < n; i++) {
    const [z, y] = P[i],
      [Z, Y] = P[(i + 1) % n];
    mb.quad([x1, y, z], [x0, y, z], [x0, Y, Z], [x1, Y, Z]);
  }
  if (ends)
    for (const [a, b, d] of triangulate(P.map((p) => [p[1], p[0]]))) {
      const v = (i, x) => [x, P[i][1], P[i][0]];
      mb.tri(v(a, x1), v(b, x1), v(d, x1));
      mb.tri(v(a, x0), v(d, x0), v(b, x0));
    }
  return mb;
}
/** Bent arm: centre line [[z, y], ...] with half thickness per point. */
function arm(mb, P, h, x0, x1) {
  const n = P.length,
    a = [],
    b = [];
  for (let i = 0; i < n; i++) {
    const p = P[Math.max(0, i - 1)],
      q = P[Math.min(n - 1, i + 1)],
      l = Math.hypot(q[0] - p[0], q[1] - p[1]),
      nz = -(q[1] - p[1]) / l,
      ny = (q[0] - p[0]) / l;
    a.push([P[i][0] + nz * h[i], P[i][1] + ny * h[i]]);
    b.push([P[i][0] - nz * h[i], P[i][1] - ny * h[i]]);
  }
  return plateYZ(mb, [...a, ...b.reverse()], x0, x1);
}
const rod = (mb, x, a, b, t) => mb.beam([x, a[1], a[0]], [x, b[1], b[0]], t, t, false);
/** Two crawler tracks: half gauge g (centre), belt width w, length l, height h. */
function tracks(mb, lod, g, w, l, h) {
  for (const s of [-1, 1]) {
    const x0 = s * g - w / 2,
      x1 = s * g + w / 2,
      r = h / 2,
      L = l / 2;
    c(mb, DARK);
    if (lod) {
      mb.box(x0, 0, -L, x1, h, L);
      continue;
    }
    plateYZ(
      mb,
      [
        [-L + r, 0],
        [L - r, 0],
        [L - r * 0.3, r * 0.3],
        [L, r],
        [L - r * 0.3, h - r * 0.3],
        [L - r, h],
        [-L + r, h],
        [-L + r * 0.3, h - r * 0.3],
        [-L, r],
        [-L + r * 0.3, r * 0.3],
      ],
      x0,
      x1,
    );
    c(mb, TRIM);
    const X = s > 0 ? x1 + 0.03 : x0 - 0.03;
    mb.box(
      Math.min(X, s * g),
      r * 0.55,
      -L + r * 1.1,
      Math.max(X, s * g),
      r * 1.35,
      L - r * 1.1,
      s > 0 ? 'XyYzZ' : 'xyYzZ',
    );
  }
}
/** Operator's cab: glass box with posts and a roof. */
function cab(mb, lod, x0, y0, z0, x1, y1, z1) {
  tint(mb).box(x0, y0, z0, x1, y0 + (y1 - y0) * 0.36, z1);
  c(mb, GLASS, M.GLASS).box(x0 + 0.03, y0 + (y1 - y0) * 0.36, z0 + 0.03, x1 - 0.03, y1 - 0.12, z1 - 0.03, 'xXzZ');
  tint(mb).box(x0 - 0.03, y1 - 0.12, z0 - 0.03, x1 + 0.03, y1, z1 + 0.05, 'xXyYzZ');
  if (!lod)
    for (const x of [x0, x1 - 0.07])
      for (const z of [z0, z1 - 0.07]) mb.box(x, y0 + (y1 - y0) * 0.36, z, x + 0.07, y1 - 0.12, z + 0.07, 'xXzZ');
}
const POSE = {
  dig: {
    b: [
      [0.5, 1.55],
      [2.5, 4.2],
      [5.1, 3.5],
    ],
    a: [
      [4.75, 4.15],
      [5.1, 3.5],
      [6.6, 1.35],
    ],
    k: 'bucket',
    kr: 0.5,
  },
  load: {
    b: [
      [0.5, 1.55],
      [1.9, 4.6],
      [4.3, 5.2],
    ],
    a: [
      [3.8, 5.7],
      [4.3, 5.2],
      [6.3, 3.7],
    ],
    k: 'bucket',
    kr: 0.1,
  },
  high: {
    b: [
      [0.5, 1.55],
      [1.6, 5.1],
      [3.6, 7.6],
    ],
    a: [
      [3.05, 8.0],
      [3.6, 7.6],
      [6.2, 6.3],
    ],
    k: 'jaw',
    kr: 0,
  },
  grab: {
    b: [
      [0.5, 1.55],
      [2.2, 4.5],
      [4.8, 4.4],
    ],
    a: [
      [4.4, 5.0],
      [4.8, 4.4],
      [6.2, 2.2],
    ],
    k: 'fork',
    kr: 0.3,
  },
};
/** Crawler excavator of 20 t, scaled for others. turn = angle of the upper part against the tracks. */
function excavator(mb, lod, pose, turn = 0) {
  const P = POSE[pose];
  mb.push().rotateY(-turn);
  tracks(mb, lod, 1.1, 0.6, 4.2, 0.92);
  c(mb, TRIM).box(-0.82, 0.35, -0.9, 0.82, 0.95, 0.9, 'YzZ');
  mb.pop();
  if (!lod) c(mb, DARK).cyl(0, 0.95, 0, 0.62, 0.14, 10, { cap: false });
  tint(mb).box(-1.3, 1.08, -1.75, 1.3, 1.3, 1.35, 'xXyYzZ');
  if (lod) {
    tint(mb).box(-1.3, 1.3, -2.7, 1.3, 2.15, 0.1, 'xXyYzZ');
  } else {
    c(mb, TRIM);
    plateYZ(
      mb,
      [
        [-1.76, 1.02],
        [-2.45, 1.1],
        [-2.75, 1.45],
        [-2.7, 2.0],
        [-2.45, 2.18],
        [-1.76, 2.18],
      ],
      -1.3,
      1.3,
    );
    tint(mb).box(-1.28, 1.3, -1.74, 1.28, 2.1, -0.25, 'xXYZ');
    tint(mb).box(-1.28, 1.3, -0.25, -0.45, 1.75, 1.2, 'xXYZ');
    c(mb, DARK).box(-0.9, 2.1, -1.3, -0.7, 2.5, -1.1, 'xXzZY');
    for (const x of [-1.31, 1.31])
      mb.box(Math.min(x, x * 0.98), 1.5, -1.5, Math.max(x, x * 0.98), 1.95, -0.6, x > 0 ? 'XyYzZ' : 'xyYzZ');
  }
  cab(mb, lod, 0.32, 1.3, -0.12, 1.28, 2.95, 1.5);
  const x0 = -0.32,
    x1 = 0.12;
  tint(mb);
  if (lod) {
    const B = P.b;
    for (let i = 0; i < 2; i++) mb.beam([-0.1, B[i][1], B[i][0]], [-0.1, B[i + 1][1], B[i + 1][0]], 0.42, 0.6, i === 1);
    mb.beam([-0.1, P.a[0][1], P.a[0][0]], [-0.1, P.a[2][1], P.a[2][0]], 0.34, 0.45);
  } else {
    arm(mb, P.b, [0.22, 0.42, 0.18], x0, x1);
    arm(mb, P.a, [0.14, 0.28, 0.13], x0 + 0.06, x1 - 0.06);
    c(mb, STEEL);
    const b = P.b;
    for (const x of [x0 - 0.09, x1 + 0.09])
      rod(mb, x, [1.0, 1.4], [lerp(b[0][0], b[1][0], 0.75) + 0.25, lerp(b[0][1], b[1][1], 0.75)], 0.13);
    rod(mb, -0.1, [b[1][0] + 0.2, b[1][1] + 0.62], [P.a[0][0], P.a[0][1] + 0.05], 0.15);
    rod(mb, -0.1, [P.a[0][0] + 0.55, P.a[0][1] - 0.1], [P.a[2][0] + 0.15, P.a[2][1] + 0.5], 0.12);
  }
  const [tz, ty] = P.a[2];
  mb.push().translate(-0.1, ty, tz).rotateX(P.kr);
  if (P.k === 'bucket') {
    c(mb, lod ? DARK : TRIM);
    if (lod) mb.box(-0.55, -0.95, -0.6, 0.55, 0, 0.35, 'xXyYzZ');
    else {
      plateYZ(
        mb,
        [
          [0.2, 0.05],
          [0.42, -0.5],
          [0.15, -0.95],
          [-0.55, -1.05],
          [-0.62, -0.95],
          [-0.1, -0.72],
          [-0.1, 0.05],
        ],
        -0.55,
        0.55,
      );
      for (let i = 0; i < 4; i++) mb.box(-0.5 + i * 0.29, -1.09, -0.86, -0.38 + i * 0.29, -1.0, -0.6, 'xXyYz');
    }
  } else if (P.k === 'jaw') {
    c(mb, lod ? DARK : TRIM).box(-0.25, -0.3, -0.15, 0.25, 0.3, 0.5, 'xXyYzZ');
    for (const s of [-1, 1])
      plateYZ(
        mb,
        [
          [0.5, s * 0.08],
          [0.5, s * 0.42],
          [1.0, s * 0.62],
          [1.7, s * 0.3],
          [1.65, s * 0.18],
          [1.05, s * 0.3],
        ],
        -0.17,
        0.17,
      );
  } else {
    c(mb, lod ? DARK : TRIM).box(-0.3, -0.35, -0.2, 0.3, 0, 0.2, 'xXyYzZ');
    for (const s of [-1, 1])
      for (const x of lod ? [0] : [-0.45, 0, 0.45])
        plateYZ(
          mb,
          [
            [s * 0.1, -0.35],
            [s * 0.55, -0.75],
            [s * 0.12, -1.3],
            [s * 0.32, -0.8],
          ],
          x - 0.06,
          x + 0.06,
        );
  }
  mb.pop();
}
function mini(mb, lod) {
  tracks(mb, lod, 0.62, 0.3, 1.95, 0.45);
  c(mb, TRIM).box(-0.47, 0.2, -0.5, 0.47, 0.5, 0.5, 'YzZ');
  tint(mb).box(-0.72, 0.52, -0.95, 0.72, 1.05, 0.55, 'xXyYzZ').box(-0.62, 1.05, -0.95, 0.62, 1.32, -0.35, 'xXYzZ');
  c(mb, TRIM).box(-0.75, 0.12, 1.15, 0.75, 0.42, 1.22, 'xXyYzZ').box(-0.3, 0.2, 0.5, 0.3, 0.3, 1.15, 'xXyY');
  tint(mb).box(-0.68, 2.2, -0.95, 0.68, 2.28, 0.5, 'xXyYzZ');
  c(mb, DARK);
  if (!lod) {
    for (const x of [-0.62, 0.56])
      mb.box(x, 1.32, -0.9, x + 0.06, 2.2, -0.84, 'xXzZ').box(x, 1.05, 0.38, x + 0.06, 2.2, 0.44, 'xXzZ');
    mb.box(-0.25, 1.05, -0.3, 0.25, 1.2, 0.1, 'xXYzZ');
  }
  tint(mb);
  arm(
    mb,
    [
      [0.62, 0.8],
      [1.3, 2.15],
      [2.35, 2.0],
    ],
    [0.09, 0.16, 0.08],
    -0.11,
    0.11,
  );
  arm(
    mb,
    [
      [2.15, 2.3],
      [2.35, 2.0],
      [2.75, 0.75],
    ],
    [0.06, 0.11, 0.06],
    -0.08,
    0.08,
  );
  c(mb, TRIM);
  plateYZ(
    mb,
    [
      [2.85, 0.8],
      [2.95, 0.5],
      [2.75, 0.24],
      [2.4, 0.2],
      [2.6, 0.45],
      [2.65, 0.8],
    ],
    -0.22,
    0.22,
  );
}
function dozer(mb, lod) {
  tracks(mb, lod, 0.95, 0.5, 2.9, 0.95);
  c(mb, TRIM).box(-0.7, 0.35, -1.2, 0.7, 0.8, 1.2, 'zZ');
  tint(mb).box(-0.62, 0.8, -1.35, 0.62, 1.15, 1.5, 'xXyYzZ').box(-0.5, 1.15, 0.1, 0.5, 1.75, 1.45, 'xXYzZ');
  cab(mb, lod, -0.75, 1.15, -1.2, 0.75, 2.75, 0.07);
  c(mb, DARK).box(0.2, 1.75, 0.8, 0.32, 2.3, 0.92, 'xXYzZ');
  tint(mb);
  plateYZ(
    mb,
    [
      [1.95, 0.05],
      [2.12, 0.05],
      [2.05, 0.5],
      [2.2, 1.1],
      [2.05, 1.1],
      [1.9, 0.5],
    ],
    -1.5,
    1.5,
  );
  c(mb, TRIM);
  for (const x of [-1.32, 1.24]) mb.box(x, 0.35, -0.2, x + 0.08, 0.5, 1.93, 'xXyYz');
}
const wheelX = (mb, lod, x, z, r, w) => {
  const n = lod ? 6 : 12;
  c(mb, DARK);
  mb.push()
    .translate(x - w / 2, r, z)
    .rotateZ(-Math.PI / 2)
    .cyl(0, 0, 0, r, w, n, { capBottom: true });
  mb.pop();
  if (!lod) {
    c(mb, PALE);
    for (const s of [-1, 1]) {
      mb.push()
        .translate(x + s * (w / 2 + 0.022), r, z)
        .rotateZ((-s * Math.PI) / 2)
        .cyl(0, -0.02, 0, r * 0.5, 0.02, 8);
      mb.pop();
    }
  }
};
function roller(mb, lod) {
  for (const z of [-1.0, 1.0]) {
    c(mb, STEEL);
    mb.push()
      .translate(-0.7, 0.5, z)
      .rotateZ(-Math.PI / 2)
      .cyl(0, 0, 0, 0.5, 1.4, lod ? 8 : 16, { capBottom: true });
    mb.pop();
    tint(mb).box(-0.8, 0.95, z - 0.6, 0.8, 1.1, z + 0.6, 'xXyYzZ');
    for (const s of [-1, 1]) mb.box(s > 0 ? 0.73 : -0.8, 0.4, z - 0.1, s > 0 ? 0.8 : -0.73, 0.95, z + 0.1, 'xXyzZ');
  }
  tint(mb).box(-0.65, 0.6, -0.42, 0.65, 1.45, 0.42, 'xXyYzZ').box(-0.72, 2.3, -0.9, 0.72, 2.38, 0.8, 'xXyYzZ');
  c(mb, DARK);
  for (const x of [-0.6, 0.54]) for (const z of [-0.8, 0.6]) mb.box(x, 1.1, z, x + 0.06, 2.3, z + 0.06, 'xXzZ');
  mb.box(-0.3, 1.45, -0.35, 0.3, 1.85, -0.25, 'xXYzZ');
}
function dumper(mb, lod) {
  // crawler carrier with a tipping body
  tracks(mb, lod, 0.85, 0.5, 3.4, 0.75);
  c(mb, TRIM).box(-0.6, 0.3, -1.4, 0.6, 0.85, 1.4, 'zZY');
  cab(mb, lod, 0.1, 0.9, 0.75, 1.05, 2.35, 1.75);
  tint(mb).box(-1.05, 0.9, 0.75, 0.07, 1.6, 1.75, 'xXyYzZ');
  plateYZ(
    mb,
    [
      [0.6, 0.95],
      [0.75, 1.75],
      [-1.95, 1.75],
      [-1.6, 0.95],
    ],
    -1.1,
    1.1,
  );
  c(mb, 0xa98a68, M.SOIL).poly(
    [
      [-0.98, -1.75],
      [0.98, -1.75],
      [0.98, 0.6],
      [-0.98, 0.6],
    ],
    1.79,
  );
  if (!lod) mb.cyl(0, 1.79, -0.55, 0.95, 0.35, 8, { r1: 0.25 });
}
/** Lattice girder of square section between two points (vertical or not): chords, diagonals. n bays. Colours change every `band` bays. lod 1 and 2: four faces with the lattice material. */
export function lattice(mb, a, b, s0, s1, n, [h0, h1 = h0], lod, { t = 0.11, band = 3 } = {}) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    L = Math.hypot(...d),
    hz = Math.hypot(d[0], d[2]),
    u = hz < 1e-3 ? [1, 0, 0] : [d[2] / hz, 0, -d[0] / hz],
    e = d.map((v) => v / L),
    w = [u[1] * e[2] - u[2] * e[1], u[2] * e[0] - u[0] * e[2], u[0] * e[1] - u[1] * e[0]]; // u x e
  const C = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ],
    P = (k, i) => {
      const f = k / n,
        s = lerp(s0, s1, f) / 2,
        [p, q] = C[((i % 4) + 4) % 4];
      return [0, 1, 2].map((j) => a[j] + d[j] * f + (u[j] * p + w[j] * q) * s);
    };
  if (lod) {
    for (let i = 0; i < 4; i++) {
      mb.use(h0, M.LATTICE);
      const A = P(0, i),
        B = P(0, i + 1),
        D = P(n, i + 1),
        E = P(n, i);
      mb.quad(B, A, E, D, [
        [0, 0],
        [s0, 0],
        [s0, L],
        [0, L],
      ]);
    }
    return;
  }
  for (let i = 0; i < 4; i++)
    for (let k = 0; k < n; k += band)
      mb.use((k / band) & 1 ? h1 : h0).beam(P(k, i), P(Math.min(n, k + band), i), t, t, false);
  for (let k = 0; k < n; k++) {
    mb.use(Math.floor(k / band) & 1 ? h1 : h0);
    for (let i = 0; i < 4; i++) {
      const o = (k + i) & 1,
        A = P(k, i + o),
        B = P(k + 1, i + 1 - o),
        m = (f) => A.map((v, j) => v + (B[j] - v) * f);
      mb.beam(m(0.04), m(0.96), t * 0.6, t * 0.6, false);
    }
  }
}
/** Luffing tower crane at (x, z): mast from y0 to y0 + H, jib of length J raised by phi, looking to yaw, tail = length behind the mast. load: 'beam' | 'bucket' | 'panel' | null, drop: length of the rope. */
export function luffer(
  mb,
  x,
  z,
  y0,
  H,
  {
    J = 30,
    phi = 1.1,
    yaw = 0,
    tail = 4.5,
    hex = [0xf6f4ee, 0xe5522f],
    house = 0xf6f4ee,
    load = 'beam',
    drop = 12,
    s = 1.8,
  } = {},
  lod = 0,
) {
  const n = Math.max(2, Math.round(H / (H > 45 ? 3.6 : 2.4)));
  if (lod) lattice(mb, [x, y0, z], [x, y0 + H, z], s, s, n, hex, 1);
  else lattice(mb, [x, y0, z], [x, y0 + H, z], s, s, n, hex, 0, { t: 0.16 });
  mb.push()
    .translate(x, y0 + H, z)
    .rotateY(yaw);
  const Y = 0.75,
    tz = 1.2 + Math.cos(phi) * J,
    ty = Y + 0.5 + Math.sin(phi) * J;
  if (!lod) mb.use(0x7d8a9a).cyl(0, 0, 0, 1.25, 0.42, 12, { capBottom: true });
  mb.use(house)
    .box(-1.25, 0.42, -tail, 1.25, Y, 1.7, 'xXyYzZ')
    .box(-1.1, Y, -tail + 0.95, 1.1, Y + 1.7, -0.9, 'xXYzZ');
  mb.use(0x8f9aa6, M.CONCRETE).box(-1.35, 0.1, -tail - 0.35, 1.35, Y + 1.25, -tail + 0.9, lod ? 'xXyYz' : 'xXyYzZ');
  lattice(mb, [0, Y + 0.5, 1.2], [0, ty, tz], 1.25, 0.75, Math.max(4, Math.round(J / 2.3)), hex, lod, {
    t: 0.11,
    band: 4,
  });
  if (!lod) {
    const top = [0, Y + 6.2, -0.7];
    mb.use(hex[0]);
    for (const e of [-0.85, 0.85]) {
      mb.beam([e, Y, 0.9], [0, top[1], top[2]], 0.16, 0.16, false);
      mb.beam([e, Y, -tail + 1.4], [0, top[1], top[2]], 0.13, 0.13, false);
    }
    mb.use(hex[1] ?? hex[0]).box(1.3, 0.3, 0.1, 2.3, 0.45, 1.8, 'xXyYzZ');
    mb.use(GLASS, M.GLASS).box(1.35, 0.45, 0.15, 2.25, 1.95, 1.75, 'xXzZ');
    mb.use(house).box(1.3, 1.95, 0.1, 2.3, 2.08, 1.85, 'xXyYzZ');
    mb.use(0x66748a);
    for (const e of [-0.3, 0.3]) mb.beam(top, [e * 0.6, ty, tz], 0.05, 0.05, false);
    mb.beam([0, Y + 1.7, -1.6], top, 0.05, 0.05, false);
    mb.use(0xff4a3a, M.EMISSIVE, 90).cbox(0, ty + 0.35, tz, 0.3, 0.3, 0.3, 'xXyYzZ');
    const hz = tz + 0.3,
      hy = ty - drop;
    mb.use(0x66748a);
    for (const e of [-0.14, 0.14]) mb.beam([e, ty - 0.2, hz], [e, hy, hz], 0.045, 0.045, false);
    mb.use(YEL).cbox(0, hy - 0.8, hz, 0.45, 0.8, 0.35, 'xXyYzZ');
    if (load) {
      const w = load === 'beam' ? 4.4 : load === 'panel' ? 3 : 1,
        y = hy - (load === 'bucket' ? 2.6 : 2.3),
        r = yaw * 1.7;
      mb.use(0x66748a);
      mb.push().translate(0, y, hz).rotateY(r);
      for (const e of [-1, 1]) mb.beam([0, 1.5, 0], [e * w * 0.35, 0, 0], 0.04, 0.04, false);
      if (load === 'beam') mb.use(RUSTY).cbox(0, -0.4, 0, w, 0.4, 0.22, 'xXyYzZ');
      else if (load === 'panel') mb.use(WHITE).cbox(0, -2.4, 0, w, 2.4, 0.14, 'xXyYzZ');
      else mb.use(BLUE).cyl(0, -1.3, 0, 0.3, 1.3, 10, { r1: 0.62, capBottom: true });
      mb.pop();
    }
  }
  mb.pop();
}
/** Flat top tower crane: horizontal jib J, counter jib C, looking to yaw. */
export function hammer(
  mb,
  x,
  z,
  y0,
  H,
  { J = 28, C = 9, yaw = 0, hex = [0xf4c63d], load = 'beam', drop = 10, at = 0.7, s = 1.7 } = {},
  lod = 0,
) {
  const n = Math.max(2, Math.round(H / 2.4));
  lattice(mb, [x, y0, z], [x, y0 + H, z], s, s, n, hex, lod, { t: 0.15 });
  mb.push()
    .translate(x, y0 + H, z)
    .rotateY(yaw);
  mb.use(hex[0]).box(-1.05, 0, -1.05, 1.05, 1.5, 1.05, 'xXyYzZ');
  lattice(mb, [0, 0.95, 1.05], [0, 1.1, J], 1.15, 0.8, Math.max(4, Math.round(J / 2.4)), hex, lod, { t: 0.1, band: 5 });
  mb.use(hex[0]).box(-0.7, 0.5, -C, 0.7, 0.72, -1.05, 'xXyYz');
  mb.use(0x8f9aa6, M.CONCRETE).box(-0.85, -1.3, -C - 0.3, 0.85, 1.5, -C + 1.3, 'xXyYzZ');
  if (!lod) {
    mb.use(hex[0]);
    for (const e of [-0.68, 0.64]) mb.box(e, 1.6, -C + 1.3, e + 0.04, 1.65, -1.05, 'xXyY');
    mb.use(WHITE).box(-0.5, 0.72, -C * 0.62, 0.5, 1.5, -C * 0.34, 'xXYzZ');
    mb.use(GLASS, M.GLASS).box(1.1, -1.2, 0, 2.0, 0.3, 1.5, 'xXzZ');
    mb.use(hex[0]).box(1.05, 0.3, -0.05, 2.05, 0.42, 1.6, 'xXyYzZ').box(1.05, -1.35, -0.05, 2.05, -1.2, 1.55, 'xXyYzZ');
    const hz = lerp(4, J - 1, at),
      hy = -drop;
    mb.use(TRIM).cbox(0, 0.05, hz, 1.2, 0.22, 1.1, 'xXyYzZ');
    for (const e of [-0.2, 0.2]) mb.beam([e, 0.05, hz], [e, hy, hz], 0.045, 0.045, false);
    mb.use(RED).cbox(0, hy - 0.7, hz, 0.6, 0.7, 0.3, 'xXyYzZ');
    mb.use(0xff4a3a, M.EMISSIVE, 90).cbox(0, 1.6, J - 0.3, 0.3, 0.3, 0.3, 'xXyYzZ');
    if (load) {
      mb.use(TRIM);
      for (const e of [-1, 1]) mb.beam([0, hy - 0.7, hz], [e * 1.2, hy - 1.9, hz], 0.04, 0.04, false);
      if (load === 'panel') mb.use(WOOD, M.WOOD).cbox(0, hy - 2.5, hz, 2.6, 0.6, 1.1, 'xXyYzZ');
      else mb.use(RUSTY).cbox(0, hy - 2.15, hz, 4, 0.25, 0.4, 'xXyYzZ');
    }
  }
  mb.pop();
}
function crawlerBase(mb, lod, g = 1.95, l = 5.6) {
  tracks(mb, lod, g, 0.8, l, 1.05);
  c(mb, TRIM).box(-g + 0.4, 0.4, -1.1, g - 0.4, 1.05, 1.1, 'YzZ');
  tint(mb).box(-1.5, 1.2, -3.4, 1.5, 1.45, 1.7, 'xXyYzZ').box(-1.45, 1.45, -2.5, 1.45, 2.7, 0.1, 'xXYzZ');
  c(mb, TRIM).box(-1.7, 1.3, -4.2, 1.7, 2.6, -2.5, 'xXyYzZ');
  cab(mb, lod, 0.45, 1.45, 0.2, 1.5, 3.1, 1.9);
}
function crawler(mb, lod) {
  crawlerBase(mb, lod);
  const p = 1.25,
    J = 25,
    tz = 1.2 + Math.cos(p) * J,
    ty = 1.6 + Math.sin(p) * J;
  lattice(mb, [-0.45, 1.6, 1.2], [-0.45, ty, tz], 1.15, 0.7, 11, [0xf4c63d, 0xf4c63d], lod);
  if (lod) return;
  c(mb, TRIM).beam([-0.45, 2.7, -1.8], [-0.45, 6.2, -2.4], 0.18, 0.18);
  mb.beam([-0.45, 6.2, -2.4], [-0.45, ty, tz], 0.05, 0.05, false);
  mb.beam([-0.45, 6.2, -2.4], [-0.45, 2.6, -3.9], 0.06, 0.06, false);
  mb.beam([-0.45, ty, tz + 0.35], [-0.45, 9, tz + 0.35], 0.05, 0.05, false);
  c(mb, RED).cbox(-0.45, 8.1, tz + 0.35, 0.5, 0.9, 0.4, 'xXyYzZ');
}
function piler(mb, lod) {
  // drilling rig: leader, auger with drive, back stays
  crawlerBase(mb, lod);
  const z = 3.1,
    H = 19;
  if (lod) lattice(mb, [0, 0.4, z], [0, H, z], 0.9, 0.9, 4, [0xe5522f], 1);
  else {
    lattice(mb, [0, 0.4, z], [0, H, z], 0.85, 0.85, 12, [0xe5522f, 0xf6f4ee], 0, { t: 0.13 });
    for (const x of [-1.1, 1.1]) {
      c(mb, STEEL).beam([x, 2.7, -1.6], [x * 0.3, H * 0.74, z - 0.45], 0.16, 0.16, false);
    }
    tint(mb).box(-0.45, 1.2, 1.7, 0.45, 1.45, z - 0.43, 'xXyY');
  }
  c(mb, TRIM).box(-0.55, 11.4, z + 0.5, 0.55, 13.1, z + 1.4, 'xXyYzZ');
  c(mb, STEEL).cyl(0, 0, z + 0.95, 0.24, 11.4, lod ? 5 : 8, { cap: false });
  if (!lod) {
    for (let k = 0; k < 14; k++) mb.cyl(0, 0.3 + k * 0.5, z + 0.95, 0.46, 0.06, 8, { r1: 0.46, capBottom: true });
    c(mb, 0xa98a68, M.SOIL).cyl(0, 0, z + 0.95, 1.05, 0.35, 9, { r1: 0.5 });
  }
}
function pump(mb, lod) {
  // concrete pump lorry with its boom raised over the front
  c(mb, DARK).box(-0.45, 0.55, -4.1, 0.45, 0.95, 2.6, 'xXyYzZ');
  if (lod) mb.box(-1.15, 0, -3.65, 1.15, 0.9, -1.65, 'xXzZ').box(-1.15, 0, 2.75, 1.15, 0.75, 3.65, 'xXz');
  else for (const z of [-3.2, -2.1, 3.2]) for (const s of [-1, 1]) wheelX(mb, lod, s * 1.03, z, 0.48, 0.3);
  tint(mb).box(-1.22, 0.75, 2.5, 1.22, 1.75, 4.3, 'xXyYzZ');
  c(mb, GLASS, M.GLASS).box(-1.16, 1.75, 2.6, 1.16, 2.6, 4.15, 'xXzZ');
  tint(mb).box(-1.22, 2.6, 2.5, 1.22, 2.95, 4.2, 'xXyYzZ').box(-1.2, 0.98, -3.6, 1.2, 1.3, 2.3, 'xXyYzZ');
  c(mb, TRIM).box(-0.8, 0.7, -4.9, 0.8, 1.6, -4.1, 'xXyYzZ');
  tint(mb).box(-0.6, 1.3, 0.7, 0.6, 2.7, 1.9, 'xXYzZ');
  c(mb, STEEL);
  for (const s of [-1, 1])
    for (const z of [-3.9, 2.0])
      mb.box(s > 0 ? 1.2 : -2.3, 0.7, z - 0.1, s > 0 ? 2.3 : -1.2, 0.9, z + 0.1, 'xXyYzZ')
        .box(s * 2.2 - 0.09, 0.12, z - 0.09, s * 2.2 + 0.09, 0.7, z + 0.09, 'xXzZ')
        .cbox(s * 2.2, 0, z, 0.6, 0.12, 0.6);
  const P = [
    [1.3, 2.75],
    [-1.6, 11.4],
    [5.4, 14.2],
    [11.2, 10.6],
    [12.6, 5.4],
  ];
  tint(mb);
  for (let i = 0; i < 4; i++)
    mb.beam(
      [i & 1 ? 0.22 : -0.12, P[i][1], P[i][0]],
      [i & 1 ? 0.22 : -0.12, P[i + 1][1], P[i + 1][0]],
      0.3 - i * 0.03,
      0.42 - i * 0.06,
    );
  if (!lod) {
    c(mb, DARK);
    mb.beam([0.05, 5.4, 12.6], [0.05, 1.7, 12.75], 0.14, 0.14);
    c(mb, STEEL);
    for (let i = 0; i < 4; i++)
      mb.beam([0.55, P[i][1] + 0.1, P[i][0]], [0.55, P[i + 1][1] + 0.1, P[i + 1][0]], 0.11, 0.11, false);
  }
}
function generator(mb, lod) {
  tint(mb).box(-0.95, 0.12, -0.55, 0.95, 1.4, 0.55, 'xXYzZ');
  c(mb, TRIM).box(-0.98, 0, -0.58, 0.98, 0.12, 0.58, 'xXzZ');
  if (lod) return;
  c(mb, DARK)
    .box(-0.85, 0.4, 0.55, -0.1, 1.1, 0.58, 'xXyYZ')
    .box(0.95, 0.4, -0.4, 0.98, 1.1, 0.4, 'XyYzZ')
    .box(0.5, 1.4, -0.2, 0.62, 1.7, -0.08, 'xXYzZ');
  c(mb, YEL).box(0.2, 0.7, 0.55, 0.75, 1.1, 0.58, 'xXyYZ');
}
function balloon(mb, lod) {
  // balloon light on a tripod
  c(mb, TRIM).box(-0.45, 0, -0.35, 0.45, 0.55, 0.35, 'xXYzZ');
  c(mb, STEEL).box(-0.03, 0.55, -0.03, 0.03, 3.3, 0.03, 'xXzZ');
  c(mb, 0xfff3d6, M.EMISSIVE, 120).sphere(0, 3.75, 0, 0.62, lod ? 6 : 12, lod ? 4 : 7, { sy: 0.78 });
  if (!lod) {
    c(mb, WHITE).cyl(0, 4.2, 0, 0.4, 0.08, 10, { r1: 0.1 });
    c(mb, STEEL);
    for (let i = 0; i < 3; i++) {
      const a = 0.5 + (i * TAU) / 3;
      mb.beam([Math.cos(a) * 0.95, 0.02, Math.sin(a) * 0.95], [0, 1.5, 0], 0.045, 0.045, false);
    }
  }
}
function mastLight(mb, lod) {
  tint(mb).box(-0.6, 0.4, -0.9, 0.6, 1.3, 0.9, 'xXyYzZ');
  for (const s of [-1, 1]) wheelX(mb, lod, s * 0.72, 0, 0.3, 0.18);
  c(mb, STEEL).box(-0.06, 1.3, -0.06, 0.06, 6.4, 0.06, 'xXzZ');
  c(mb, TRIM).box(-0.95, 6.4, -0.06, 0.95, 6.5, 0.06, 'xXyYzZ');
  for (const x of [-0.7, -0.25, 0.25, 0.7]) {
    if (lod && x < 0.2 && x > -0.6) continue;
    mb.push().translate(x, 6.72, 0.08).rotateX(0.45);
    c(mb, TRIM).box(-0.19, -0.16, -0.08, 0.19, 0.16, 0.05, 'xXyYz');
    c(mb, 0xfff3d6, M.EMISSIVE, 110).box(-0.19, -0.16, 0.05, 0.19, 0.16, 0.05, 'Z');
    mb.pop();
  }
  if (!lod) {
    c(mb, STEEL);
    for (const s of [-1, 1])
      for (const z of [-0.8, 0.8]) mb.beam([s * 0.6, 0.45, z], [s * 1.05, 0.03, z * 1.2], 0.06, 0.06);
  }
}
function cone(mb, lod, x, z) {
  c(mb, 0xef6a3a).cbox(x, 0, z, 0.38, 0.05, 0.38);
  c(mb, 0xef6a3a).cyl(x, 0.05, z, 0.14, 0.3, lod ? 4 : 8, { r1: 0.095, cap: false });
  c(mb, WHITE).cyl(x, 0.35, z, 0.095, 0.15, lod ? 4 : 8, { r1: 0.07, cap: false });
  c(mb, 0xef6a3a).cyl(x, 0.5, z, 0.07, 0.2, lod ? 4 : 8, { r1: 0.03 });
}
function cones(mb, lod) {
  for (let i = 0; i < 4; i++) cone(mb, lod, -2.25 + i * 1.5, 0);
  if (lod) return;
  for (let i = 0; i < 3; i++)
    for (let k = 0; k < 4; k++)
      c(mb, k & 1 ? 0x4a5463 : YEL).box(
        -2.2 + i * 1.5 + k * 0.35,
        0.6,
        -0.02,
        -2.2 + i * 1.5 + (k + 1) * 0.35,
        0.64,
        0.02,
        k === 3 ? 'XyYzZ' : k ? 'yYzZ' : 'xyYzZ',
      );
}
function barrier(mb, lod) {
  // two tube frames with a board of yellow and dark stripes
  for (const x of [-1.05, 0.05]) {
    c(mb, 0xf4c63d);
    for (const e of [x + 0.05, x + 0.95])
      for (const s of [-1, 1]) mb.beam([e, 0, s * 0.28], [e, 0.95, s * 0.03], 0.04, 0.04, false);
    for (let k = 0; k < 6; k++) {
      c(mb, k & 1 ? DARK : YEL).box(x + k / 6, 0.55, 0.05, x + (k + 1) / 6, 0.85, 0.09, 'zZyY');
    }
    c(mb, YEL).box(x, 0.93, -0.03, x + 1, 0.98, 0.03, 'xXyYzZ');
  }
  void lod;
}
const bed = (mb, w, l, y = 0.1) => {
  c(mb, WOOD, M.WOOD);
  for (const z of [-l * 0.32, l * 0.32]) mb.cbox(0, 0, z, w, y, 0.12, 'xXzZY');
};
function rebar(mb, lod) {
  bed(mb, 1.7, 5.5);
  const L = lod
    ? [
        [-0.4, 0.75],
        [0.45, 0.7],
      ]
    : [
        [-0.62, 0.42],
        [-0.05, 0.5],
        [0.5, 0.4],
      ];
  for (const [x, w] of L) c(mb, RUSTY, M.RUST).box(x - w / 2, 0.1, -2.75, x + w / 2, 0.36, 2.75);
  if (lod) return;
  c(mb, 0x9a5a44);
  for (const [x, w] of L)
    for (let k = 0; k < 4; k++) {
      const u = x - w / 2 + (w * (k + 0.5)) / 4;
      mb.box(u - 0.025, 0.36, -2.9 + k * 0.05, u + 0.025, 0.4, 2.8 + k * 0.06, 'xXYzZ');
    }
  c(mb, PALE);
  for (const [x, w] of L)
    for (const z of [-1.6, 1.6]) mb.box(x - w / 2 - 0.03, 0.12, z, x + w / 2 + 0.03, 0.44, z + 0.05, 'xXYzZ');
  c(mb, BLUE).box(-0.86, 0.1, -0.5, -0.84, 0.3, -0.1, 'xXyYzZ');
}
function beams(mb, lod) {
  bed(mb, 2.2, 7);
  const one = (x, y) => {
    if (lod) return mb.box(x - 0.16, y, -3.6, x + 0.16, y + 0.42, 3.6);
    mb.box(x - 0.16, y, -3.6, x + 0.16, y + 0.04, 3.6, 'xXyYzZ')
      .box(x - 0.16, y + 0.38, -3.6, x + 0.16, y + 0.42, 3.6, 'xXyYzZ')
      .box(x - 0.03, y + 0.04, -3.6, x + 0.03, y + 0.38, 3.6, 'xXzZ');
  };
  for (let i = 0; i < 5; i++) one(tintR(mb, -0.84 + i * 0.42), 0.1);
  for (let i = 0; i < 3; i++) one(tintR(mb, -0.6 + i * 0.44), 0.56);
}
const tintR = (mb, x) => (mb.color(0xffffff, 255).mat(M.PLAIN), x);
function pipes(mb, lod) {
  // scaffold tubes in a rack
  c(mb, BLUE);
  for (const z of [-1.1, 1.1])
    mb.box(-0.62, 0, z - 0.04, 0.62, 0.12, z + 0.04, 'xXYzZ')
      .box(-0.62, 0.12, z - 0.04, -0.55, 1.1, z + 0.04, 'xXYzZ')
      .box(0.55, 0.12, z - 0.04, 0.62, 1.1, z + 0.04, 'xXYzZ');
  if (lod) {
    c(mb, STEEL).box(-0.52, 0.12, -2, 0.52, 0.85, 2, 'xXYzZ');
    return;
  }
  c(mb, STEEL);
  for (let r = 0; r < 4; r++)
    for (let i = 0; i < 6; i++)
      mb.push()
        .translate(-0.44 + i * 0.176 + (r & 1) * 0.03, 0.21 + r * 0.17, -2 + ((i * 7 + r * 3) % 5) * 0.06)
        .rotateX(Math.PI / 2)
        .cyl(0, 0, 0, 0.075, 4, 5, { capBottom: true })
        .pop();
}
function planks(mb, lod) {
  bed(mb, 1.8, 1.8);
  c(mb, 0xe3bd7e, M.WOOD).box(-0.9, 0.1, -0.45, 0.9, 0.75, 0.45);
  c(mb, 0xf0953c).box(-0.88, 0.75, -0.44, 0.88, 0.79, 0.44, 'xXYzZ');
  if (lod) return;
  bed2(mb);
  c(mb, WOOD, M.WOOD);
  for (let i = 0; i < 4; i++)
    mb.box(-1.9 + i * 0.13, 0.0 + (i & 1) * 0.0, 0.65 + i * 0.16, 1.7 + i * 0.1, 0.1, 0.76 + i * 0.16);
}
const bed2 = (mb) => {
  c(mb, WOOD, M.WOOD);
  for (const x of [-0.7, 0.7]) mb.cbox(x, 0.79, 0, 0.1, 0.08, 0.8, 'xXzZ');
  c(mb, 0xd9b070, M.WOOD).box(-0.9, 0.87, -0.45, 0.9, 1.2, 0.45, 'xXyYzZ');
};
function bags(mb, lod) {
  c(mb, WOOD, M.WOOD).box(-0.6, 0, -0.5, 0.6, 0.14, 0.5);
  for (let r = 0; r < (lod ? 1 : 4); r++)
    for (let i = 0; i < (lod ? 1 : 2); i++)
      tint(mb, r & 1 ? 0xf2ede2 : 0xffffff).box(
        lod ? -0.55 : -0.56 + i * 0.57 + (r & 1) * 0.02,
        0.14 + r * 0.17,
        -0.45 + (r % 3) * 0.02,
        lod ? 0.55 : -0.01 + i * 0.57 + (r & 1) * 0.02,
        lod ? 0.82 : 0.29 + r * 0.17,
        0.45 - (r % 3) * 0.03,
        'xXyYzZ',
      );
}
function blocks(mb, lod) {
  for (const [x, h] of [
    [-0.65, 1.0],
    [0.65, 0.7],
  ]) {
    c(mb, WOOD, M.WOOD).box(x - 0.58, 0, -0.5, x + 0.58, 0.13, 0.5);
    tint(mb)
      .mat(M.BRICK)
      .box(x - 0.55, 0.13, -0.46, x + 0.55, 0.13 + h, 0.46);
    if (!lod) {
      c(mb, PALE);
      mb.box(x - 0.57, 0.13, -0.05, x + 0.57, 0.15 + h, 0.03, 'xXYzZ');
    }
  }
}
function skip(mb, lod) {
  // waste container with rubble
  tint(mb);
  plateYZ(
    mb,
    [
      [-1.35, 0.15],
      [1.35, 0.15],
      [1.75, 1.35],
      [-1.75, 1.35],
    ],
    -0.95,
    0.95,
  );
  mb.box(-1.02, 1.35, -1.82, 1.02, 1.45, 1.82, 'xXyzZ');
  c(mb, 0xb9b2a6, M.GRAVEL).poly(
    [
      [-1.02, -1.82],
      [1.02, -1.82],
      [1.02, 1.82],
      [-1.02, 1.82],
    ],
    1.45,
  );
  if (lod) return;
  c(mb, DARK);
  for (const x of [-0.7, 0.5]) mb.box(x, 0, -1.3, x + 0.2, 0.15, 1.3, 'xXzZ');
  for (const [x, z, s, h] of [
    [-0.4, -0.7, 0.6, 0x9f8f7c],
    [0.3, 0.3, 0.8, 0xc7bfb2],
    [-0.3, 1.0, 0.5, 0xd8b98a],
  ]) {
    c(mb, h)
      .push()
      .translate(x, 1.4, z)
      .rotateY(x * 3)
      .rotateX(0.35)
      .box(-s / 2, 0, -s / 2, s / 2, s * 0.45, s / 2)
      .pop();
  }
  c(mb, WOOD, M.WOOD).beam([-0.7, 1.5, -1.2], [0.6, 1.9, 0.9], 0.12, 0.05);
}
/** Prefabricated office: n boxes wide, f storeys, with outside stairs. */
function office(mb, lod, n, f) {
  const w = n * 2.4,
    d = 5.4,
    h = 2.65,
    x0 = -w / 2;
  for (let k = 0; k < f; k++) {
    const y = 0.15 + k * h;
    tint(mb)
      .mat(M.METAL_PANEL)
      .box(x0, y, -d / 2, -x0, y + h - 0.16, d / 2, 'xXzZ');
    c(mb, BLUE).box(x0 - 0.04, y + h - 0.16, -d / 2 - 0.04, -x0 + 0.04, y + h, d / 2 + 0.04, 'xXyYzZ');
    for (let i = 0; i < n; i++) {
      const x = x0 + (i + 0.5) * 2.4;
      if (i === n - 1) {
        c(mb, 0x8b99a8).box(x - 0.42, y, d / 2, x + 0.42, y + 2.0, d / 2 + 0.05, 'xXYZ');
        if (!lod)
          c(mb, 0xffe9bd, M.EMISSIVE, 40).box(x - 0.2, y + 1.2, d / 2 + 0.05, x + 0.2, y + 1.8, d / 2 + 0.075, 'xXyYZ');
      } else {
        c(mb, WHITE).box(x - 0.85, y + 0.85, d / 2, x + 0.85, y + 1.95, d / 2 + 0.05, 'xXyYZ');
        c(mb, 0xffeec4, M.EMISSIVE, 30).box(
          x - 0.78,
          y + 0.92,
          d / 2 + 0.05,
          x + 0.78,
          y + 1.88,
          d / 2 + 0.075,
          'xXyYZ',
        );
      }
      if (!lod) {
        c(mb, 0x8fc4e8, M.GLASS).box(x - 0.7, y + 0.95, -d / 2 - 0.05, x + 0.7, y + 1.85, -d / 2, 'xXyYz');
        if (i % 2 === 0) {
          c(mb, WHITE).box(x + 0.0, y + 0.1, -d / 2 - 0.4, x + 0.8, y + 0.7, -d / 2 - 0.08, 'xXyYzZ');
        }
      }
    }
  }
  c(mb, TRIM).box(x0 + 0.1, 0, -d / 2 + 0.1, -x0 - 0.1, 0.15, d / 2 - 0.1, 'xXzZ');
  if (f < 2) return;
  const X = -x0,
    H = 0.15 + h; // gallery in front, stairs beside it
  c(mb, STEEL).box(x0, H - 0.08, d / 2 + 0.045, X + 1.0, H + 0.02, d / 2 + 1.0, 'xXyYzZ');
  if (lod) {
    mb.beam([X + 0.5, 0.1, d / 2 - 3.2], [X + 0.5, H, d / 2 + 0.05], 0.8, 0.12);
    return;
  }
  for (const x of [x0 + 0.05, 0, X + 0.9]) mb.box(x, 0, d / 2 + 0.88, x + 0.07, H - 0.08, d / 2 + 0.95, 'xXzZ');
  for (let i = 0; i < 12; i++)
    mb.box(
      X + 0.12,
      0.2 + i * 0.215,
      d / 2 - 3.2 + i * 0.27,
      X + 0.92,
      0.24 + i * 0.215,
      d / 2 - 2.93 + i * 0.27,
      'xXyYzZ',
    );
  for (const y of [0.5, 1.0]) mb.box(x0, H + y, d / 2 + 0.92, X + 1.0, H + y + 0.05, d / 2 + 0.97, 'xXyYzZ');
  for (let i = 0; i <= n * 2; i++) {
    const x = lerp(x0 + 0.03, X + 0.97, i / (n * 2));
    mb.box(x - 0.025, H + 0.02, d / 2 + 0.93, x + 0.025, H + 1.0, d / 2 + 0.96, 'xXzZ');
  }
  mb.beam([X + 0.95, 1.2, d / 2 - 3.1], [X + 0.95, H + 1.0, d / 2], 0.05, 0.05, false);
}
function toilet(mb, lod) {
  tint(mb).box(-0.45, 0.12, -0.55, 0.45, 2.15, 0.55, 'xXzZ');
  c(mb, TRIM).box(-0.5, 0, -0.6, 0.5, 0.12, 0.6);
  c(mb, WHITE).box(-0.5, 2.15, -0.6, 0.5, 2.32, 0.6, 'xXyYzZ');
  if (lod) return;
  c(mb, WHITE).box(-0.36, 0.2, 0.55, 0.36, 2.0, 0.58, 'xXyYZ');
  c(mb, DARK).box(0.22, 1.05, 0.58, 0.3, 1.2, 0.61, 'xXyYZ');
  c(mb, BLUE).box(-0.12, 1.45, 0.58, 0.12, 1.69, 0.605, 'xXyYZ');
  c(mb, STEEL).cyl(0.3, 2.32, -0.4, 0.05, 0.5, 6);
}
function silo(mb, lod) {
  for (const [x, h, r] of [
    [-1.35, 5.2, 1.2],
    [1.35, 4.1, 1.2],
  ]) {
    tint(mb).cyl(x, 1.2, 0, r, h, lod ? 8 : 16, { cap: true });
    tint(mb).cyl(x, 0.45, 0, 0.3, 0.75, lod ? 8 : 16, { r1: r, cap: false });
    c(mb, TRIM);
    for (let i = 0; i < 4; i++) {
      const a = (i + 0.5) * (TAU / 4);
      mb.cbox(x + Math.cos(a) * r * 0.86, 0, Math.sin(a) * r * 0.86, 0.14, 1.5, 0.14, 'xXzZ');
    }
  }
  if (!lod) {
    c(mb, STEEL).box(-0.35, 6.1, -0.4, 0.6, 6.2, 0.4, 'xXyYzZ');
    for (let i = 0; i < 14; i++) mb.box(-1.55, 1.5 + i * 0.35, 1.24, -1.15, 1.54 + i * 0.35, 1.28, 'yYZ');
    for (const x of [-1.6, -1.15]) mb.box(x, 0.4, 1.22, x + 0.05, 6.8, 1.3, 'xXzZY');
  }
}
function cage(mb, lod) {
  // reinforcement cage of a bored pile
  const r = 0.55,
    L = 7;
  bed(mb, 1.5, 6);
  if (lod) {
    c(mb, RUSTY, M.LATTICE);
    mb.push()
      .translate(0, r + 0.12, -L / 2)
      .rotateX(Math.PI / 2)
      .cyl(0, 0, 0, r, L, 8, { cap: false })
      .pop();
    return;
  }
  c(mb, RUSTY);
  for (let i = 0; i < 10; i++) {
    const a = (i * TAU) / 10,
      x = Math.cos(a) * r,
      y = r + 0.14 + Math.sin(a) * r;
    mb.beam([x, y, -L / 2], [x, y, L / 2], 0.05, 0.05, false);
  }
  for (let k = 0; k < 9; k++) {
    const z = -L / 2 + 0.2 + (k * (L - 0.4)) / 8;
    for (let i = 0; i < 10; i++) {
      const a = (i * TAU) / 10,
        b = ((i + 1) * TAU) / 10,
        R = r + 0.045;
      mb.beam(
        [Math.cos(a) * R, r + 0.14 + Math.sin(a) * R, z],
        [Math.cos(b) * R, r + 0.14 + Math.sin(b) * R, z],
        0.03,
        0.03,
        false,
      );
    }
  }
}
function mastParts(mb, lod) {
  for (const [x, z, h] of [
    [-1.15, 0, 0],
    [1.15, 0.5, 0],
    [-1.05, 0.3, 2.0],
  ])
    lattice(mb, [x, 1.0 + h, z - 2.9], [x, 1.0 + h, z + 2.9], 1.75, 1.75, 3, [h ? 0xe5522f : 0xf6f4ee], lod, {
      t: 0.14,
    });
}
/** Heap: rings of an irregular cone. mat by kind. */
function heap(mb, lod, rng, r, h, hex, mat, debris) {
  const n = lod ? 7 : 13,
    R = lod
      ? [
          [1, 0],
          [0.45, 0.72],
          [0, 1],
        ]
      : [
          [1, 0],
          [0.8, 0.3],
          [0.5, 0.68],
          [0.22, 0.94],
          [0, 1],
        ],
    J = Array.from({ length: 13 }, () => rng.f(0.86, 1.08)),
    P = R.map(([a, y], k) =>
      Array.from({ length: n }, (_, i) => {
        const j = J[(i * (lod ? 2 : 1)) % 13],
          q = (i * TAU) / n + k * 0.05;
        return [
          Math.cos(q) * r * a * j,
          y * h * (k && k < R.length - 1 ? 0.92 + 0.12 * j : 1),
          Math.sin(q) * r * 0.86 * a * j,
        ];
      }),
    );
  tint(mb, hex).mat(mat);
  for (let k = 0; k < P.length - 1; k++)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n,
        a = P[k][i],
        b = P[k][j],
        d = P[k + 1][j],
        e = P[k + 1][i];
      if (k === P.length - 2) mb.tri(b, a, e);
      else mb.quad(b, a, e, d);
    }
  if (debris && !lod)
    for (let i = 0; i < 16; i++) {
      const a = rng.f(0, TAU),
        q = rng.f(0.25, 0.95),
        y = h * (1 - q) * 0.95,
        s = rng.f(0.3, 0.8);
      c(mb, rng.pick([0xc3c0ba, 0xb0a89c, 0xd8d2c6, 0xc08a6c]), M.CONCRETE)
        .push()
        .translate(Math.cos(a) * r * q, y, Math.sin(a) * r * 0.86 * q)
        .rotateY(a * 2.3)
        .rotateX(rng.f(-0.6, 0.6))
        .box(-s / 2, -0.1, -s / 2, s / 2, s * 0.35, s / 2)
        .pop();
      if (i % 3 === 0) {
        c(mb, RUSTY);
        mb.beam(
          [Math.cos(a) * r * q, y, Math.sin(a) * r * 0.86 * q],
          [Math.cos(a) * r * q + rng.f(-0.7, 0.7), y + rng.f(0.6, 1.2), Math.sin(a) * r * 0.86 * q + rng.f(-0.7, 0.7)],
          0.04,
          0.04,
          false,
        );
      }
    }
}
function saw(mb) {
  // work bench with circular saw and timber
  c(mb, 0xd9b070, M.WOOD).box(-0.9, 0.72, -0.45, 0.9, 0.78, 0.45, 'xXyYzZ');
  c(mb, STEEL);
  for (const x of [-0.8, 0.74]) for (const z of [-0.4, 0.34]) mb.box(x, 0, z, x + 0.06, 0.72, z + 0.06, 'xXzZ');
  c(mb, RED).box(-0.2, 0.78, -0.2, 0.25, 1.02, 0.1, 'xXYzZ');
  c(mb, WOOD, M.WOOD).box(0.35, 0.78, -0.42, 0.55, 0.86, 0.42, 'xXYzZ');
}

const P = (fn, o = {}) => ({
  build: (mb, lod, rng) => {
    if (lod < 2) fn(mb, lod, rng);
  },
  cast: true,
  maxLod: 1,
  ...o,
});
export const props = {
  con_excavator: P((mb, l) => excavator(mb, l, 'dig', 0.35), { tint: MACHINE }),
  con_excavator_load: P((mb, l) => excavator(mb, l, 'load', -0.8), { tint: MACHINE }),
  con_excavator_crush: P((mb, l) => excavator(mb, l, 'high', 0.2), { tint: MACHINE }),
  con_excavator_fork: P((mb, l) => excavator(mb, l, 'grab', 1.1), { tint: MACHINE }),
  con_mini: P((mb, l) => mini(mb, l), { tint: MACHINE }),
  con_dozer: P((mb, l) => dozer(mb, l), { tint: MACHINE }),
  con_roller: P((mb, l) => roller(mb, l), { tint: MACHINE }),
  con_dumper: P((mb, l) => dumper(mb, l), { tint: MACHINE }),
  con_crawler: P((mb, l) => crawler(mb, l), { tint: [0xf4c63d, 0xe86a4a, 0x74a8e0, 0xf4efe2] }),
  con_piler: P((mb, l) => piler(mb, l), { tint: [0xf4c63d, 0xf4efe2, 0x74a8e0] }),
  con_pump: P((mb, l) => pump(mb, l), { tint: [0xf6f4ee, 0x9cc4ee, 0xf4c63d, 0xa3d0a0] }),
  con_generator: P((mb, l) => generator(mb, l), { tint: [0xf4efe2, 0x74a8e0, 0xf4c63d] }),
  con_balloon: P((mb, l) => balloon(mb, l)),
  con_mastlight: P((mb, l) => mastLight(mb, l), { tint: [0xf4c63d, 0xf4efe2] }),
  con_cones: P((mb, l) => cones(mb, l)),
  con_barrier: P((mb, l) => barrier(mb, l)),
  con_rebar: P((mb, l) => rebar(mb, l)),
  con_beams: P((mb, l) => beams(mb, l), { tint: [0xb0694c, 0x9aa7b4, 0xc77a58] }),
  con_pipes: P((mb, l) => pipes(mb, l)),
  con_planks: P((mb, l) => planks(mb, l)),
  con_bags: P((mb, l) => bags(mb, l), { tint: [0xf4efe2, 0xc9d8e6, 0xe3d3b4] }),
  con_blocks: P((mb, l) => blocks(mb, l), { tint: [0xc8705a, 0xc9ccc9, 0xe3cfae] }),
  con_skip: P((mb, l) => skip(mb, l), { tint: [0x5fae86, 0x5b8fd0, 0xf0953c, 0xd9604a] }),
  con_office: P((mb, l) => office(mb, l, 2, 1), { tint: CABIN }),
  con_office_s: P((mb, l) => office(mb, l, 1, 1), { tint: CABIN }),
  con_office_2: P((mb, l) => office(mb, l, 3, 2), { tint: CABIN }),
  con_toilet: P((mb, l) => toilet(mb, l), { tint: [0x8fc0e4, 0xbfe0cf, 0xf4efe2] }),
  con_silo: P((mb, l) => silo(mb, l), { tint: [0xf4efe2, 0xbcd6ea, 0xf0c9a0] }),
  con_cage: P((mb, l) => cage(mb, l)),
  con_mast: P((mb, l) => mastParts(mb, l)),
  con_saw: P((mb, l) => saw(mb, l)),
  con_soil: P((mb, l, r) => heap(mb, l, r, 2.6, 1.9, 0xffffff, M.SOIL), { tint: [0xb08d68, 0xa58260, 0xbd9c78] }),
  con_gravel: P((mb, l, r) => heap(mb, l, r, 1.7, 1.2, 0xffffff, M.GRAVEL), { tint: [0xc9c9c4, 0xe0cfa4, 0xb9b4ac] }),
  con_rubble: P((mb, l, r) => heap(mb, l, r, 3.0, 1.7, 0xffffff, M.GRAVEL, true), {
    tint: [0xc6bfb4, 0xbdb0a2, 0xcfc9c0],
  }),
};
/** Room a prop needs on the ground: [half width, metres behind, metres in front of the origin]. */
export const FOOT = {
  con_excavator: [1.6, 2.8, 7.2],
  con_excavator_load: [2.2, 2.8, 6.9],
  con_excavator_crush: [1.8, 2.8, 5.2],
  con_excavator_fork: [2.2, 2.8, 6.9],
  con_mini: [0.85, 1.05, 3.05],
  con_dozer: [1.55, 1.55, 2.3],
  con_roller: [0.9, 1.65, 1.65],
  con_dumper: [1.2, 2.05, 1.9],
  con_crawler: [2.45, 4.3, 9.6],
  con_piler: [2.45, 4.3, 4.7],
  con_pump: [2.6, 5.0, 4.5],
  con_generator: [1.05, 0.65, 0.65],
  con_balloon: [1.05, 0.95, 1.05],
  con_mastlight: [1.15, 1.05, 1.05],
  con_cones: [2.5, 0.25, 0.25],
  con_barrier: [1.15, 0.35, 0.35],
  con_rebar: [0.95, 2.95, 3.05],
  con_beams: [1.15, 3.65, 3.65],
  con_pipes: [0.7, 2.05, 2.3],
  con_planks: [2.05, 0.6, 1.3],
  con_bags: [0.65, 0.55, 0.55],
  con_blocks: [1.3, 0.55, 0.55],
  con_skip: [1.1, 1.9, 1.9],
  con_office: [2.5, 3.2, 2.85],
  con_office_s: [1.3, 3.2, 2.85],
  con_office_2: [4.7, 3.2, 3.75],
  con_toilet: [0.55, 0.65, 0.65],
  con_silo: [2.65, 1.3, 1.4],
  con_cage: [0.8, 3.55, 3.55],
  con_mast: [2.1, 3.0, 3.5],
  con_saw: [0.95, 0.5, 0.5],
  con_soil: [2.8, 2.4, 2.4],
  con_gravel: [1.85, 1.6, 1.6],
  con_rubble: [3.3, 2.9, 2.9],
};
