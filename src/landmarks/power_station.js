// 滨见火力发电所: four lattice-braced 200 m stacks, two enclosed coal boilers, two open-frame gas boilers, turbine hall,
// coal dome with conveyors, two LNG tanks, 275 kV switchyard, sea water intake. +z is the sea front, -z the town side.
// The first half of the file is a small kit of industrial parts, shared with refinery.js.
import { M } from '../../core/matids.js';
import { gardenTree, shrub, hedge } from '../../core/plantkit.js';

const PI = Math.PI,
  TAU = PI * 2,
  { cos, sin, hypot, min, max, abs, round, ceil } = Math;
export const C = {
  cream: 0xf1ece0,
  white: 0xf5f3ee,
  pale: 0xd9e6ee,
  blue: 0x7fb0d8,
  deep: 0x4f86bd,
  steel: 0xb9c5cf,
  dark: 0x6f7f92,
  silver: 0xd6dde3,
  conc: 0xcbd3da,
  concD: 0xb4bfc9,
  red: 0xe5522f,
  bandW: 0xf6f4ee,
  yellow: 0xf2c33c,
  green: 0x79b48c,
  teal: 0x6fb3ae,
  brown: 0xb9836a,
  asphalt: 0x9aa1ab,
  gravel: 0xc4c8c6,
  grass: 0x9fcf78,
  water: 0x46a2e4,
  frame: 0x9fb2c2,
};

// ---------------------------------------------------------------------------------------------- kit
/** Square beam with outward faces. MeshBuilder.beam winds its faces inwards (they are lit from the wrong side), so the landmark's builder gets this one. */
function beam(a, b, w, h = w, ends = true) {
  let dx = b[0] - a[0],
    dy = b[1] - a[1],
    dz = b[2] - a[2];
  const L = hypot(dx, dy, dz);
  if (L < 1e-5) return this;
  dx /= L;
  dy /= L;
  dz /= L;
  let sx = -dz,
    sz = dx;
  const l = hypot(sx, sz);
  if (l < 1e-4) {
    sx = 1;
    sz = 0;
  } else {
    sx /= l;
    sz /= l;
  }
  const ux = -sz * dy,
    uy = sz * dx - sx * dz,
    uz = sx * dy,
    P = (p, s, u) => [
      p[0] + (sx * s * w + ux * u * h) / 2,
      p[1] + (uy * u * h) / 2,
      p[2] + (sz * s * w + uz * u * h) / 2,
    ],
    K = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ],
    A = K.map((k) => P(a, ...k)),
    B = K.map((k) => P(b, ...k));
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4,
      q = i % 2 ? h : w;
    this.quad(A[j], A[i], B[i], B[j], [
      [0, q],
      [0, 0],
      [L, 0],
      [L, q],
    ]);
  }
  if (ends) {
    this.quad(A[0], A[1], A[2], A[3]);
    this.quad(B[3], B[2], B[1], B[0]);
  }
  return this;
}
export const prepare = (mb) => {
  mb.beam = beam;
  return mb;
};
/** Ground patchwork: rects [x0,z0,x1,z1,y,hex,mat], later ones win. One surface everywhere, steps get faces, rim down to -8: the shore may fall away close to the pad.
 *  The grid cells share all their corners, so there are no hairline cracks. lod 1 snaps to 9 m and drops small patches. */
export function ground(mb, W, D, rects, lod = 0, side = C.conc) {
  if (lod) rects = rects.filter((r, i) => !i || (r[2] - r[0]) * (r[3] - r[1]) > 2400);
  const s = lod ? 9 : 0.01,
    q = (v, m) => max(-m, min(m, abs(v) > m - 0.01 ? v : round(v / s) * s)),
    R = rects.map((r) => [q(r[0], W / 2), q(r[1], D / 2), q(r[2], W / 2), q(r[3], D / 2), r[4], r[5], r[6]]);
  const X = [...new Set(R.flatMap((r) => [r[0], r[2]]))].sort((a, b) => a - b),
    Z = [...new Set(R.flatMap((r) => [r[1], r[3]]))].sort((a, b) => a - b),
    nx = X.length - 1,
    nz = Z.length - 1,
    g = [];
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      let t = null;
      const x = (X[i] + X[i + 1]) / 2,
        z = (Z[j] + Z[j + 1]) / 2;
      for (const r of R) if (x > r[0] && x < r[2] && z > r[1] && z < r[3]) t = r;
      g.push(t);
    }
  const Y = (i, j) => (i < 0 || j < 0 || i >= nx || j >= nz ? -8 : g[j * nx + i][4]);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const r = g[j * nx + i],
        y = r[4],
        a = X[i],
        b = X[i + 1],
        c = Z[j],
        d = Z[j + 1];
      mb.use(r[5], r[6]).quad([a, y, d], [b, y, d], [b, y, c], [a, y, c]);
      mb.use(side, M.CONCRETE);
      let h;
      if ((h = Y(i - 1, j)) < y - 1e-3) mb.quad([a, h, c], [a, h, d], [a, y, d], [a, y, c]);
      if ((h = Y(i + 1, j)) < y - 1e-3) mb.quad([b, h, d], [b, h, c], [b, y, c], [b, y, d]);
      if ((h = Y(i, j - 1)) < y - 1e-3) mb.quad([b, h, c], [a, h, c], [a, y, c], [b, y, c]);
      if ((h = Y(i, j + 1)) < y - 1e-3) mb.quad([a, h, d], [b, h, d], [b, y, d], [a, y, d]);
    }
}
/** Painted strip on the road at height y (0.028 above the asphalt). */
export const paint = (mb, x0, z0, x1, z1, hex = 0xf8f8f4, y = 0.028) => mb.use(hex).box(x0, y, z0, x1, y, z1, 'Y');
/** Pipe with rounded elbows through points. */
export function pipe(mb, pts, r, hex, seg = 6, mat = M.PLAIN) {
  const o = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i],
      a = pts[i - 1],
      b = pts[i + 1],
      la = hypot(a[0] - p[0], a[1] - p[1], a[2] - p[2]),
      lb = hypot(b[0] - p[0], b[1] - p[1], b[2] - p[2]),
      k = min(r * 2.6, la * 0.45, lb * 0.45);
    const A = p.map((v, j) => v + ((a[j] - v) / la) * k),
      B = p.map((v, j) => v + ((b[j] - v) / lb) * k);
    o.push(
      A,
      p.map((v, j) => v * 0.5 + (A[j] + B[j]) * 0.25),
      B,
    );
  }
  o.push(pts[pts.length - 1]);
  mb.use(hex, mat).tube(o, r, seg);
}
/** Flat bar seen from both sides, 4 triangles; (ux,uy,uz) = half width. Used where a square bar would only cost triangles. */
function strip(mb, a, b, ux, uy, uz) {
  const p = [a[0] - ux, a[1] - uy, a[2] - uz],
    q = [b[0] - ux, b[1] - uy, b[2] - uz],
    r = [b[0] + ux, b[1] + uy, b[2] + uz],
    t = [a[0] + ux, a[1] + uy, a[2] + uz];
  mb.quad(p, q, r, t);
  mb.quad(q, p, t, r);
}
/** Safety rail along floor-level points: posts, top and knee rail. */
export function rail(mb, pts, hex = C.yellow, h = 1.05, step = 3, lite = false) {
  mb.use(hex);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i],
      b = pts[i + 1],
      L = hypot(a[0] - b[0], a[2] - b[2]),
      n = max(1, round(L / step)),
      dx = ((b[0] - a[0]) / (L || 1)) * 0.03,
      dz = ((b[2] - a[2]) / (L || 1)) * 0.03;
    if (lite) strip(mb, [a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], dz, 0.03, -dx);
    else mb.beam([a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], 0.07, 0.07, false); // lite: one bar leaning 45 degrees
    strip(mb, [a[0], a[1] + h * 0.52, a[2]], [b[0], b[1] + h * 0.52, b[2]], 0, 0.028, 0);
    for (let k = i ? 1 : 0; k <= n; k++) {
      const t = k / n,
        x = a[0] + (b[0] - a[0]) * t,
        y = a[1] + (b[1] - a[1]) * t,
        z = a[2] + (b[2] - a[2]) * t;
      strip(mb, [x, y, z], [x, y + h - 0.035, z], dx, 0, dz);
    }
  }
}
export const rectRail = (mb, x0, z0, x1, z1, y, hex, step) =>
  rail(
    mb,
    [
      [x0, y, z0],
      [x1, y, z0],
      [x1, y, z1],
      [x0, y, z1],
      [x0, y, z0],
    ],
    hex,
    1.05,
    step,
  );
/** Ring platform around a vessel between angles, with outer rail. */
export function ring(mb, cx, y, cz, r0, r1, seg = 12, a0 = 0, a1 = TAU, hex = C.steel, rl = true) {
  const P = (r, i) => {
      const a = a0 + ((a1 - a0) * i) / seg;
      return [cx + cos(a) * r, cz - sin(a) * r];
    },
    t = 0.16;
  mb.use(hex, M.PLAIN);
  for (let i = 0; i < seg; i++) {
    const a = P(r0, i),
      b = P(r1, i),
      c = P(r1, i + 1),
      d = P(r0, i + 1);
    mb.quad([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [d[0], y, d[1]]);
    mb.quad([d[0], y - t, d[1]], [c[0], y - t, c[1]], [b[0], y - t, b[1]], [a[0], y - t, a[1]]);
    mb.quad([b[0], y - t, b[1]], [c[0], y - t, c[1]], [c[0], y, c[1]], [b[0], y, b[1]]);
  }
  if (a1 - a0 < TAU - 0.01) {
    const e = [P(r0, 0), P(r1, 0), P(r0, seg), P(r1, seg)];
    mb.quad([e[0][0], y - t, e[0][1]], [e[1][0], y - t, e[1][1]], [e[1][0], y, e[1][1]], [e[0][0], y, e[0][1]]);
    mb.quad([e[3][0], y - t, e[3][1]], [e[2][0], y - t, e[2][1]], [e[2][0], y, e[2][1]], [e[3][0], y, e[3][1]]);
  }
  if (rl) {
    const p = [];
    for (let i = 0; i <= seg; i++) {
      const q = P(r1 - 0.06, i);
      p.push([q[0], y, q[1]]);
    }
    rail(mb, p, C.yellow, 1.05, 3, true);
  }
}
/** Caged ladder standing off a wall, facing yaw. */
export function ladder(mb, x, z, y0, y1, yaw, hex = C.yellow) {
  mb.push().translate(x, 0, z).rotateY(yaw).use(hex);
  for (const s of [-0.24, 0.24]) mb.beam([s, y0, 0.2], [s, y1 + 1, 0.2], 0.06, 0.06, false);
  for (let y = y0 + 0.4; y < y1; y += 1)
    mb.quad([-0.21, y, 0.2], [0.21, y, 0.2], [0.21, y + 0.06, 0.2], [-0.21, y + 0.06, 0.2]);
  for (let y = y0 + 2.4; y < y1 + 1; y += 2.5) {
    strip(mb, [-0.4, y, 0.25], [-0.4, y, 0.87], 0, 0.035, 0);
    strip(mb, [0.4, y, 0.25], [0.4, y, 0.87], 0, 0.035, 0);
    strip(mb, [-0.4, y, 0.87], [0.4, y, 0.87], 0, 0.035, 0);
  }
  if (y1 - y0 > 4) for (const s of [-0.38, 0, 0.38]) strip(mb, [s, y0 + 2.4, 0.9], [s, y1 + 0.9, 0.9], 0.03, 0, 0);
  mb.pop();
}
/** Open steel stair tower, w along x, d along z, two flights per floor. */
export function stairTower(mb, x, z, w, d, y0, y1, fh = 4, hex = C.steel) {
  const n = max(1, round((y1 - y0) / fh)),
    h = (y1 - y0) / n,
    a = 1.1,
    zz = d - 2 * a;
  mb.use(hex);
  for (const [i, j] of [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ])
    mb.cbox(x + i * w, y0, z + j * d, 0.24, y1 - y0 + 1.1, 0.24);
  for (let i = 0; i < n; i++) {
    const y = y0 + i * h,
      m = y + h / 2,
      t = y + h;
    mb.use(hex, M.PLAIN);
    mb.box(x + 0.13, m - 0.12, z + d - a, x + w - 0.13, m, z + d - 0.13, 'xXyYzZ');
    mb.box(x + 0.13, t - 0.12, z + 0.13, x + w - 0.13, t, z + a, 'xXyYzZ');
    const l = w / 2 - 0.2;
    mb.beam([x + w * 0.27, y - 0.08, z + a - 0.02], [x + w * 0.27, m - 0.08, z + a + zz + 0.02], l, 0.14);
    mb.beam([x + w * 0.73, m - 0.08, z + a + zz + 0.02], [x + w * 0.73, t - 0.08, z + a - 0.02], l, 0.14);
    rail(
      mb,
      [
        [x + 0.22, y, z + a],
        [x + 0.22, m, z + a + zz],
        [x + 0.22, m, z + d - 0.22],
        [x + w - 0.22, m, z + d - 0.22],
        [x + w - 0.22, m, z + a + zz],
        [x + w - 0.22, t, z + a],
        [x + w - 0.22, t, z + 0.22],
      ],
      C.yellow,
      1,
      2.6,
    );
  }
}
/** Square lattice tower. lv = [[y, half], ...], col(y) = colour of the panel. Members differ in size so no two share a plane. */
export function lattice(mb, cx, cz, lv, leg, br, col, { lite = false, sides = [0, 1, 2, 3], tri = false } = {}) {
  const K = [
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ],
    P = (l, k) => [cx + K[k][0] * l[1], l[0], cz + K[k][1] * l[1]];
  for (let i = 0; i < lv.length - 1; i++) {
    const a = lv[i],
      b = lv[i + 1];
    mb.use(col((a[0] + b[0]) / 2));
    for (let k = 0; k < 4; k++)
      if (!tri) mb.beam(P(a, k), P(b, k), leg, leg, false);
      else {
        const p = P(a, k),
          q = P(b, k),
          [i, j] = K[k],
          o = leg / 2,
          n = [
            [i * o, j * o],
            [i * -o, j * o],
            [i * o, j * -o],
          ],
          F = (u, v) =>
            mb.quad(
              [p[0] + u[0], p[1], p[2] + u[1]],
              [p[0] + v[0], p[1], p[2] + v[1]],
              [q[0] + v[0], q[1], q[2] + v[1]],
              [q[0] + u[0], q[1], q[2] + u[1]],
            ),
          w = i * j > 0;
        w ? F(n[1], n[0]) : F(n[0], n[1]);
        w ? F(n[0], n[2]) : F(n[2], n[0]);
        w ? F(n[2], n[1]) : F(n[1], n[2]);
      } // tri: three-sided legs for lod 1
    for (const k of sides) {
      const j = (k + 1) % 4;
      if (lite) {
        for (const [p, q] of [(i + k) & 1 ? [P(a, k), P(b, j)] : [P(a, j), P(b, k)]]) {
          const s = br / 2,
            u = [
              [p[0], p[1] - s, p[2]],
              [q[0], q[1] - s, q[2]],
              [q[0], q[1] + s, q[2]],
              [p[0], p[1] + s, p[2]],
            ];
          mb.quad(...u);
          mb.quad(u[1], u[0], u[3], u[2]);
        }
        continue;
      }
      mb.beam(P(a, k), P(b, j), br, br, false);
      mb.beam(P(a, j), P(b, k), br * 0.8, br * 0.8, false);
      mb.beam(P(b, k), P(b, j), br * 1.25, br * 1.25, false);
    }
  }
}
/** Horizontal drum with dished heads, centre (x,y,z), axis 'x' or 'z', on two saddles. */
export function drum(mb, x, y, z, len, r, axis = 'x', hex = C.silver, seg = 14, floor = 0.15) {
  mb.push()
    .translate(x, y, z)
    .rotateY(axis === 'x' ? 0 : PI / 2);
  if (floor !== null) {
    mb.use(C.concD, M.CONCRETE);
    for (const s of [-1, 1]) mb.cbox(s * len * 0.3, floor - y, 0, 0.5, y - floor - r * 0.55, r * 1.5);
  }
  mb.rotateZ(-PI / 2)
    .use(hex, M.PLAIN)
    .cyl(0, -len / 2, 0, r, len, seg, { cap: false });
  for (const s of [-1, 1]) mb.cyl(0, s * len * 0.3 - 0.15, 0, r + 0.05, 0.3, seg, { cap: false });
  mb.push()
    .translate(0, len / 2, 0)
    .sphere(0, 0, 0, r, seg, 2, { half: true, sy: 0.5 })
    .pop();
  mb.translate(0, -len / 2, 0)
    .rotateX(PI)
    .sphere(0, 0, 0, r, seg, 2, { half: true, sy: 0.5 });
  mb.pop();
}
/** Pump set: plinth, casing, motor. */
export function pump(mb, x, z, yaw = 0, s = 1, hex = C.deep, y = 0.15) {
  mb.push().translate(x, y, z).rotateY(yaw).scale(s);
  mb.use(C.concD, M.CONCRETE).box(-1.4, 0, -0.5, 1.4, 0.35, 0.5);
  mb.use(hex)
    .push()
    .translate(0.75, 0.85, 0)
    .rotateZ(PI / 2)
    .cyl(0, -0.6, 0, 0.38, 1.2, 8, { cap: true, capBottom: true })
    .pop();
  mb.use(C.steel).cyl(-0.75, 0.35, 0, 0.5, 0.95, 8);
  mb.use(C.yellow).cbox(-0.05, 0.66, 0, 0.4, 0.34, 0.4);
  mb.pop();
}
/** Area lamp: pole with emissive head. */
export function lamp(mb, x, z, h = 9, yaw = 0, y = 0.15) {
  mb.push()
    .translate(x, y, z)
    .rotateY(yaw)
    .use(0xaab6c0)
    .cyl(0, 0, 0, 0.12, h, 6, { r1: 0.07, cap: false })
    .cbox(0, 0, 0, 0.5, 0.4, 0.5);
  mb.beam([0, h - 0.1, 0], [0, h + 0.25, 1.5], 0.09, 0.09);
  mb.cbox(0, h + 0.2, 1.7, 0.42, 0.14, 0.9);
  mb.use(0xfff0c8, M.EMISSIVE, 90).box(-0.17, h + 0.17, 1.32, 0.17, h + 0.17, 2.08, 'y');
  mb.pop();
}
/** High mast with a crown of floodlights: the light of the yard at night. */
export function mast(mb, x, z, h = 28, lod = 0, y = 0.15) {
  if (lod) {
    glim(mb, x, h, z, 2.8);
    return;
  }
  mb.use(C.conc, M.CONCRETE).cbox(x, y - 0.05, z, 1.8, 0.7, 1.8);
  mb.use(0xb4c0ca).cyl(x, y + 0.6, z, 0.34, h - y - 0.6, 8, { r1: 0.16, cap: false });
  ring(mb, x, h, z, 0.1, 1.15, 8);
  for (let k = 0; k < 8; k++) {
    mb.push()
      .translate(x, h - 0.55, z)
      .rotateY((k / 8) * TAU);
    mb.use(C.dark).box(-0.42, -0.5, 1, 0.42, 0.36, 1.24, 'xXYyz');
    mb.use(0xfff0cc, M.EMISSIVE, 70).quad([-0.4, -0.5, 1.29], [0.4, -0.5, 1.29], [0.4, 0.34, 1.25], [-0.4, 0.34, 1.25]);
    mb.pop();
  }
}
/** lod 1 light: a tetrahedron, 4 triangles, seen from everywhere. */
export function glim(mb, x, y, z, s = 2.4, hex = 0xfff0cc) {
  const h = s / 2,
    a = [x + h, y + h, z + h],
    b = [x - h, y - h, z + h],
    c = [x - h, y + h, z - h],
    d = [x + h, y - h, z - h];
  mb.use(hex, M.EMISSIVE, 40).tri(a, c, b).tri(a, b, d).tri(a, d, c).tri(b, c, d);
}
/** Fluorescent tube hanging along x or z under a floor edge. */
export function tubeLight(mb, x, y, z, len = 2.6, axis = 'x') {
  const a = axis === 'x' ? len / 2 : 0.12,
    b = axis === 'x' ? 0.12 : len / 2;
  mb.use(0xfff4d8, M.EMISSIVE, 70).box(x - a, y, z - b, x + a, y + 0.2, z + b, 'xXyzZ');
}
/** Floodlight bank on a short post, facing yaw. */
export function flood(mb, x, y, z, yaw, w = 2.4) {
  mb.push()
    .translate(x, y, z)
    .rotateY(yaw)
    .use(C.dark)
    .cbox(0, 0, 0, 0.12, 1.2, 0.12, 'xXzZ')
    .translate(0, 1.6, 0)
    .rotateX(0.35)
    .box(-w / 2, -0.45, -0.2, w / 2, 0.45, 0.1, 'xXyYz')
    .use(0xfff0cc, M.EMISSIVE, 70)
    .box(-w / 2, -0.45, 0.1, w / 2, 0.45, 0.1, 'Z')
    .pop();
}
/** Lit band round a shell under a platform: the steel glows at night, a cream ring by day. */
export function glowRing(mb, x, y, z, r, seg, h = 0.26) {
  mb.use(0xffedc4, M.EMISSIVE, 70).cyl(x, y, z, r + 0.14, h, seg, { cap: false });
}
/** Small work light: a bulkhead lantern, or a bare glowing block for obstacle lights (hood = false). */
export function spark(mb, x, y, z, s = 0.28, hex = 0xfff1cf, hood = s < 0.5) {
  mb.use(hex, M.EMISSIVE, 80).cbox(x, y, z, s, s * 1.1, s, 'xXyYzZ');
  if (hood) mb.use(C.dark).cbox(x, y + s * 1.1 + 0.02, z, s * 1.7, 0.08, s * 1.7, 'xXyYzZ');
}
/** Storage tank. roof: 'dome' | 'cone' | 'float'. Spiral stair, wind girders, roof rail and nozzles on lod 0. */
export function tank(
  mb,
  x,
  z,
  r,
  h,
  {
    roof = 'cone',
    hex = C.white,
    band = C.blue,
    lod = 0,
    a0 = 0.6,
    y = 0.15,
    seg = lod ? max(8, min(16, round(r * 0.6) + 4)) : max(20, min(56, round(r * 1.4) + 8)),
    stair = true,
    bandAt = 0.72,
  } = {},
) {
  const top = y + h,
    b0 = y + h * bandAt,
    b1 = b0 + max(0.8, h * 0.09);
  if (!lod) mb.use(C.concD, M.CONCRETE).cyl(x, y - 0.1, z, r + 0.6, 0.5, seg);
  mb.use(hex, M.METAL_PANEL)
    .cyl(x, y, z, r, b0 - y, seg, { cap: false })
    .cyl(x, b1, z, r, top - b1, seg, { cap: false });
  mb.use(band).cyl(x, b0, z, r, b1 - b0, seg, { cap: false });
  mb.use(hex === C.white ? 0xe3e8ea : hex, M.PLAIN);
  if (roof === 'dome')
    mb.push()
      .translate(x, top, z)
      .sphere(0, 0, 0, r, seg, lod ? 3 : 7, { half: true, sy: 0.27 })
      .pop();
  else if (roof === 'cone') mb.cyl(x, top, z, r, r * 0.09, seg, { r1: 0.3, cap: !lod });
  else if (lod) mb.use(0xc4ccd1).cyl(x, top - 0.9, z, r * 0.97, 0.5, seg, { cap: true });
  else {
    // open top with a floating roof two metres down
    const P = [];
    for (let i = 0; i <= seg; i++) P.push([cos((i / seg) * TAU), -sin((i / seg) * TAU)]);
    for (let i = 0; i < seg; i++) {
      const p = P[i],
        q = P[i + 1],
        k = r - 0.25;
      mb.quad(
        [x + q[0] * k, top - h * 0.24, z + q[1] * k],
        [x + p[0] * k, top - h * 0.24, z + p[1] * k],
        [x + p[0] * k, top, z + p[1] * k],
        [x + q[0] * k, top, z + q[1] * k],
      );
      mb.quad(
        [x + p[0] * k, top, z + p[1] * k],
        [x + p[0] * r, top, z + p[1] * r],
        [x + q[0] * r, top, z + q[1] * r],
        [x + q[0] * k, top, z + q[1] * k],
      );
    }
    mb.use(0xc4ccd1, M.ROOF_FLAT).cyl(x, top - h * 0.24 - 0.5, z, r - 0.27, 0.5, seg);
    if (!lod) {
      mb.use(0xdfe4e6).cyl(x, top - h * 0.24, z, r * 0.62, 0.55, seg, { cap: true });
      mb.beam([x + r - 0.6, top - 0.1, z], [x + r * 0.3, top - h * 0.24 + 0.65, z], 0.9, 0.2);
    }
  }
  if (lod) return;
  mb.use(C.steel).cyl(x, top - 0.32, z, r + 0.13, 0.24, seg, { cap: true, capBottom: true });
  if (h > 9) mb.cyl(x, y + h * 0.45, z, r + 0.1, 0.2, seg, { cap: true, capBottom: true });
  if (roof !== 'float') {
    const p = [];
    for (let i = 0; i <= seg; i += 2)
      p.push([
        x + cos((i / seg) * TAU) * (r - 0.3),
        top + (roof === 'cone' ? 0.03 : 0.1),
        z - sin((i / seg) * TAU) * (r - 0.3),
      ]);
    rail(mb, p, C.yellow, 1.05, 3.2);
    mb.use(C.steel).cyl(x, top, z, 0.8, (roof === 'dome' ? r * 0.27 : r * 0.09) + 0.9, 8);
  }
  if (stair) {
    // spiral stair hugging the shell
    const n = max(6, round(h / 0.55)),
      da = min(2.6, (h * 1.45) / r),
      w = 0.95,
      Q = (i, rr) => {
        const a = a0 + (da * i) / n;
        return [x + cos(a) * rr, z - sin(a) * rr];
      },
      p = [];
    for (let i = 0; i < n; i++) {
      const yy = y + ((i + 1) * h) / n,
        a = Q(i, r + 0.05),
        b = Q(i, r + w),
        c = Q(i + 1.15, r + w),
        d = Q(i + 1.15, r + 0.05);
      mb.use(C.steel).quad([a[0], yy, a[1]], [b[0], yy, b[1]], [c[0], yy, c[1]], [d[0], yy, d[1]]);
      mb.quad([d[0], yy - 0.12, d[1]], [c[0], yy - 0.12, c[1]], [b[0], yy - 0.12, b[1]], [a[0], yy - 0.12, a[1]]);
      mb.quad([b[0], yy - 0.12, b[1]], [c[0], yy - 0.12, c[1]], [c[0], yy, c[1]], [b[0], yy, b[1]]);
      if (i % 3 === 0 || i === n - 1) p.push([b[0], yy, b[1]]);
    }
    rail(mb, p, C.yellow, 1.05, 9, true);
  }
  for (const a of [a0 - 0.5, a0 - 0.9]) {
    const c = cos(a),
      s = -sin(a);
    pipe(
      mb,
      [
        [x + c * (r - 0.1), y + 1.1, z + s * r],
        [x + c * (r + 2.2), y + 1.1, z + s * (r + 2.2)],
        [x + c * (r + 2.2), y - 0.1, z + s * (r + 2.2)],
      ],
      0.24,
      C.silver,
      6,
    );
  }
}
/** Roller door / man door standing 5 cm proud of a wall that faces yaw. */
export function door(mb, x, y, z, w, h, yaw, hex = 0x8fb4cf, mat = M.SHUTTER) {
  mb.push()
    .translate(x, y, z)
    .rotateY(yaw)
    .use(C.dark)
    .box(-w / 2 - 0.12, 0, 0, w / 2 + 0.12, h + 0.12, 0.05, 'xXYZ');
  if (mat >= 40) mb.facade(-w / 2, 0.09, w / 2, 0.09, 0, h, mat, w, h, hex);
  else mb.use(hex, mat).box(-w / 2, 0, 0.09, w / 2, h, 0.09, 'Z');
  mb.pop();
}
/** Security fence: low concrete base, steel posts, three rails and flat bars. */
export function fence(mb, x0, z0, x1, z1, y = 0.15, lod = 0) {
  if (lod) {
    mb.use(0xc9d6dc).beam([x0, y + 0.9, z0], [x1, y + 0.9, z1], 0.25, 1.9);
    return;
  }
  mb.use(C.conc, M.CONCRETE).beam([x0, y + 0.2, z0], [x1, y + 0.2, z1], 0.3, 0.42);
  mb.use(0xe8eeee);
  for (const h of [0.62, 1.95]) mb.beam([x0, y + h, z0], [x1, y + h, z1], 0.07, 0.09, false);
  const L = hypot(x1 - x0, z1 - z0),
    n = round(L / 2.6);
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      x = x0 + (x1 - x0) * t,
      z = z0 + (z1 - z0) * t;
    mb.beam([x, y + 0.3, z], [x, y + 2.15, z], 0.1, 0.1);
    if (i < n) {
      const u = (i + 0.5) / n;
      strip(
        mb,
        [x0 + (x1 - x0) * u, y + 0.62, z0 + (z1 - z0) * u],
        [x0 + (x1 - x0) * u, y + 1.95, z0 + (z1 - z0) * u],
        ((x1 - x0) / L) * 0.03,
        0,
        ((z1 - z0) / L) * 0.03,
      );
    }
  }
}
/** Enclosed conveyor gallery on trestles from a to b (points on the gallery floor). */
export function gallery(mb, a, b, { w = 4, h = 3.4, hex = C.cream, lod = 0, step = 22, floor = () => 0.15 } = {}) {
  const L = hypot(b[0] - a[0], b[2] - a[2]),
    up = [0, h / 2, 0],
    n = max(1, round(L / step)),
    dx = (b[0] - a[0]) / L,
    dz = (b[2] - a[2]) / L;
  mb.use(hex, M.CORRUGATED).beam([a[0], a[1] + up[1], a[2]], [b[0], b[1] + up[1], b[2]], w, h, false);
  mb.use(C.blue).beam([a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], w + 0.5, 0.34, false);
  if (!lod) {
    mb.use(0xb9d9ea, M.EMISSIVE, 20);
    for (let s = 3; s < L - 3; s += 4.5) {
      const t = s / L,
        t2 = (s + 2.2) / L,
        p = (q, o, e) => [
          a[0] + (b[0] - a[0]) * q + dz * o,
          a[1] + (b[1] - a[1]) * q + e,
          a[2] + (b[2] - a[2]) * q - dx * o,
        ],
        o = w / 2 + 0.04;
      mb.quad(p(t2, o, 1.4), p(t, o, 1.4), p(t, o, 2.3), p(t2, o, 2.3));
      mb.quad(p(t, -o, 1.4), p(t2, -o, 1.4), p(t2, -o, 2.3), p(t, -o, 2.3));
    }
  }
  for (let i = 1; i < n; i++) {
    const t = i / n,
      x = a[0] + (b[0] - a[0]) * t,
      y = a[1] + (b[1] - a[1]) * t,
      z = a[2] + (b[2] - a[2]) * t,
      f = floor(x, z);
    if (y - f < 2.5) continue;
    const o = w / 2 - 0.3,
      e = o + (y - f) * 0.07;
    mb.use(C.frame);
    const p = (s, k) => [x + dz * s, k, z - dx * s];
    for (const s of [-1, 1]) mb.beam(p(s * e, f), p(s * o, y - 0.02), 0.55, 0.55, false);
    if (lod) continue;
    mb.use(C.concD, M.CONCRETE);
    for (const s of [-1, 1]) {
      const q = p(s * e, 0);
      mb.cbox(q[0], f - 0.1, q[2], 1.3, 0.6, 1.3);
    }
    mb.use(C.frame);
    const m = max(1, round((y - f) / 6));
    for (let j = 0; j < m; j++) {
      const u = j / m,
        v = (j + 1) / m,
        eu = e + (o - e) * u,
        ev = e + (o - e) * v,
        yu = f + (y - f) * u + 0.3,
        yv = f + (y - f) * v - 0.3;
      mb.beam(p(-eu, yu), p(ev, yv), 0.26, 0.26, false);
      mb.beam(p(eu, yu), p(-ev, yv), 0.21, 0.21, false);
      if (j < m - 1) mb.beam(p(-ev, yv + 0.3), p(ev, yv + 0.3), 0.32, 0.32, false);
    }
  }
}
const DIG = {
  0: [
    [0, 0, 0, 1],
    [0, 1, 1, 1],
    [1, 1, 1, 0],
    [1, 0, 0, 0],
  ],
  5: [
    [1, 1, 0, 1],
    [0, 1, 0, 0.55],
    [0, 0.55, 1, 0.55],
    [1, 0.55, 1, 0],
    [1, 0, 0, 0],
  ],
  6: [
    [1, 1, 0, 1],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [1, 0, 1, 0.5],
    [1, 0.5, 0, 0.5],
  ],
  7: [
    [0, 1, 1, 1],
    [1, 1, 0.4, 0],
  ],
  8: [
    [0, 0, 0, 1],
    [0, 1, 1, 1],
    [1, 1, 1, 0],
    [1, 0, 0, 0],
    [0, 0.5, 1, 0.5],
  ],
  '-': [[0.1, 0.5, 0.9, 0.5]],
  C: [
    [1, 1, 0, 1],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
  ],
  F: [
    [1, 1, 0, 1],
    [0, 1, 0, 0],
    [0, 0.52, 0.8, 0.52],
  ],
  1: [[0.5, 0, 0.5, 1]],
  2: [
    [0, 1, 1, 1],
    [1, 1, 1, 0.5],
    [1, 0.5, 0, 0.5],
    [0, 0.5, 0, 0],
    [0, 0, 1, 0],
  ],
  3: [
    [0, 1, 1, 1],
    [1, 1, 1, 0],
    [0.2, 0.5, 1, 0.5],
    [0, 0, 1, 0],
  ],
  4: [
    [0, 1, 0, 0.42],
    [0, 0.42, 1, 0.42],
    [0.72, 0.8, 0.72, 0],
  ],
  H: [
    [0, 0, 0, 1],
    [1, 0, 1, 1],
    [0, 0.5, 1, 0.5],
  ],
  A: [
    [0, 0, 0.5, 1],
    [0.5, 1, 1, 0],
    [0.2, 0.36, 0.8, 0.36],
  ],
  M: [
    [0, 0, 0, 1],
    [0, 1, 0.5, 0.4],
    [0.5, 0.4, 1, 1],
    [1, 1, 1, 0],
  ],
  I: [[0.5, 0, 0.5, 1]],
  B: [
    [0, 0, 0, 1],
    [0, 1, 0.8, 1],
    [0.8, 1, 0.8, 0.52],
    [0, 0.52, 1, 0.52],
    [1, 0.52, 1, 0],
    [0, 0, 1, 0],
  ],
  U: [
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [1, 0, 1, 1],
  ],
  R: [
    [0, 0, 0, 1],
    [0, 1, 1, 1],
    [1, 1, 1, 0.48],
    [1, 0.48, 0, 0.48],
    [0.45, 0.48, 1, 0],
  ],
  T: [
    [0, 1, 1, 1],
    [0.5, 1, 0.5, 0],
  ],
  S: [
    [1, 1, 0, 1],
    [0, 1, 0, 0.5],
    [0, 0.5, 1, 0.5],
    [1, 0.5, 1, 0],
    [1, 0, 0, 0],
  ],
  O: [
    [0, 0, 0, 1],
    [0, 1, 1, 1],
    [1, 1, 1, 0],
    [1, 0, 0, 0],
  ],
  P: [
    [0, 0, 0, 1],
    [0, 1, 1, 1],
    [1, 1, 1, 0.48],
    [1, 0.48, 0, 0.48],
  ],
  W: [
    [0, 1, 0.22, 0],
    [0.22, 0, 0.5, 0.7],
    [0.5, 0.7, 0.78, 0],
    [0.78, 0, 1, 1],
  ],
  E: [
    [1, 1, 0, 1],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0.5, 0.8, 0.5],
  ],
  L: [
    [0, 1, 0, 0],
    [0, 0, 1, 0],
  ],
  N: [
    [0, 0, 0, 1],
    [0, 1, 1, 0],
    [1, 0, 1, 1],
  ],
  G: [
    [1, 1, 0, 1],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [1, 0, 1, 0.45],
    [1, 0.45, 0.55, 0.45],
  ],
};
// Characters as strokes on a 10 x 10 grid (x0,y0,x1,y1 in tenths)
const SAN = '10,93,20,84;4,64,15,56;4,5,20,35;',
  HAN = Object.fromEntries(
    Object.entries({
      安: '50,100,50,90;10,85,90,85;10,85,10,73;90,85,90,73;10,50,90,50;50,75,25,25;25,25,80,0;70,50,60,25;60,25,20,0',
      全: '50,100,10,65;50,100,90,65;30,60,70,60;30,33,70,33;15,3,85,3;50,60,50,3',
      第: '15,100,8,83;18,92,43,92;60,100,53,83;63,92,90,92;20,75,80,75;80,75,80,55;20,55,80,55;20,55,20,34;20,34,85,34;85,34,80,8;50,75,50,0;46,34,15,3',
      一: '5,50,95,50',
      滨:
        SAN +
        '60,100,60,90;32,86,94,86;32,86,32,74;94,86,94,74;78,73,46,66;46,66,46,28;46,48,86,48;70,48,70,28;30,28,96,28;52,20,38,2;74,20,90,2',
      见: '20,100,80,100;20,100,20,35;80,100,80,35;50,80,50,45;48,45,12,0;60,36,60,6;60,6,94,6;94,6,94,20',
      油: SAN + '36,72,92,72;36,72,36,4;92,72,92,4;36,4,92,4;36,38,92,38;64,100,64,4',
      津: SAN + '38,86,86,86;86,86,86,54;30,70,96,70;38,54,86,54;38,36,90,36;30,19,98,19;62,100,62,0',
      苍: '10,88,90,88;33,100,33,78;67,100,67,78;50,78,10,44;50,78,90,44;34,44,70,44;70,44,68,26;68,26,56,28;34,44,34,4;34,4,84,4;84,4,84,16',
      岳: '75,100,30,90;30,90,30,50;30,72,84,72;64,72,64,50;10,50,90,50;50,42,50,4;18,30,18,4;82,30,82,4;18,4,82,4',
      寺: '25,87,75,87;50,100,50,66;8,66,92,66;12,44,88,44;66,56,66,4;66,4,52,9;26,30,38,18',
    }).map(([k, v]) => [k, v.split(';').map((q) => q.split(',').map((n) => n / 100))]),
  );
/** Raised stroke lettering on a wall that faces yaw, (x,y,z) = lower left corner of the text centre line. */
export function letters(mb, txt, x, y, z, h, yaw, hex, mat = M.PLAIN, p0 = 0) {
  const cs = [...txt].map((c) => [HAN[c] || DIG[c] || [], h * (HAN[c] ? 1 : 0.62)]),
    g = h * 0.28;
  let X = -cs.reduce((n, c) => n + c[1] + g, -g) / 2;
  mb.push().translate(x, y, z).rotateY(yaw).use(hex, mat, p0);
  for (const [st, w] of cs) {
    const t = h * (w === h ? 0.105 : 0.16);
    for (const [a, b, c, d] of st)
      mb.beam([X + a * w, b * h, 0.02], [X + c * w, d * h, 0.02], b === d ? 0.12 : t, b === d ? t : 0.12);
    X += w + g;
  }
  mb.pop();
}
/** Lettering round a tank of radius r, centred at angle yaw (0 = +z). */
export function curveText(mb, txt, x, z, r, y, h, yaw, hex) {
  const w = [...txt].map((c) => h * (HAN[c] ? 1.28 : c === ' ' ? 0.6 : 0.95)),
    L = w.reduce((a, b) => a + b, 0);
  let p = -L / 2;
  [...txt].forEach((c, i) => {
    const a = yaw + (p + w[i] / 2) / r;
    p += w[i];
    if (c !== ' ') letters(mb, c, x + sin(a) * (r + 0.05), y, z + cos(a) * (r + 0.05), h, a, hex);
  });
}
/** Works sign: white board, green cross, 安全第一. */
export function safety(mb, x, y, z, h, yaw) {
  mb.push().translate(x, y, z).rotateY(yaw);
  mb.use(C.white).box(-h * 3.6, 0, 0, h * 3.6, h * 1.6, 0.1, 'xXyYZ');
  mb.use(0x2f9a5f)
    .box(-h * 3.2, h * 0.6, 0.1, -h * 2.1, h, 0.16, 'xXyYZ')
    .box(-h * 2.85, h * 0.25, 0.1, -h * 2.45, h * 1.35, 0.19, 'xXyYZ');
  letters(mb, '安全第一', h * 0.75, h * 0.3, 0.16, h, 0, 0x2f9a5f);
  mb.pop();
}
/** Yard life between the plants: containers, pipe stacks, cable drums, crates, cabinets, gas bottles, plates. */
export function clutter(mb, x0, z0, x1, z1, T, { y = 0.15, step = 8, fill = 0.66 } = {}) {
  for (let x = x0 + step / 2; x < x1; x += step)
    for (let z = z0 + step / 2; z < z1; z += step) {
      const k = T.i(0, 7),
        a = T.pick([0, 0, PI / 2]) + T.f(-0.05, 0.05),
        go = T.chance(fill),
        c1 = T.pick([C.deep, C.teal, 0xd98b66, C.pale, C.green, C.yellow]),
        n = T.i(2, 4);
      if (!go) continue;
      mb.push()
        .translate(x + T.f(-0.8, 0.8), y, z + T.f(-0.8, 0.8))
        .rotateY(a);
      if (k === 0) {
        mb.facadeBox(-3, -1.22, 3, 1.22, 0.1, 2.7, M.CONTAINER, 6, 2.6, c1);
        mb.use(c1).box(-3, 0.1, -1.22, 3, 2.7, 1.22, 'Y');
        mb.use(C.dark).box(-2.9, 0, -1.1, 2.9, 0.1, 1.1, 'xXzZ');
      } else if (k === 1) {
        mb.use(0xb98a5e, M.WOOD).cbox(-1.8, 0, 0, 0.2, 0.2, 2.6).cbox(1.8, 0, 0, 0.2, 0.2, 2.6);
        for (let r = 0; r < 3; r++)
          for (let i = 0; i < 5 - r; i++) {
            const p = [-3, 0.42 + r * 0.38, -0.9 + i * 0.45 + r * 0.225];
            mb.use(r & 1 ? C.steel : C.silver).tube([p, [3, p[1], p[2]]], 0.21, 7);
          }
      } else if (k === 2)
        for (let i = 0; i < n; i++) {
          mb.push()
            .translate(-2.4 + i * 1.5, 1, 0)
            .rotateZ(PI / 2)
            .use(0xc59a6a, M.WOOD)
            .cyl(0, -0.5, 0, 1, 0.12, 12, { capBottom: true })
            .cyl(0, 0.38, 0, 1, 0.12, 12, { capBottom: true })
            .use(C.dark)
            .cyl(0, -0.38, 0, 0.68, 0.76, 12, { cap: false })
            .pop();
        }
      else if (k === 3)
        for (let i = 0; i < n; i++) {
          const h = T.f(0.8, 1.6);
          mb.use(0x9c7a54, M.WOOD).cbox(-2.3 + i * 1.5, 0, 0, 1.2, 0.15, 1.1);
          mb.use(i & 1 ? 0xd3ae82 : 0x7fb0d8, i & 1 ? M.WOOD : M.PLAIN).cbox(-2.3 + i * 1.5, 0.15, 0, 1.08, h, 1);
        }
      else if (k === 4) {
        mb.use(C.concD, M.CONCRETE).box(-2.4, 0, -0.8, 2.4, 0.3, 0.8);
        for (let i = 0; i < 4; i++)
          mb.use(i === 1 ? C.pale : 0xc3cfd6, M.METAL_PANEL).cbox(-1.65 + i * 1.1, 0.3, 0, 1.02, 2, 0.9);
      } else if (k === 5) {
        mb.use(C.yellow);
        for (const [i, j] of [
          [-1.3, -0.6],
          [1.3, -0.6],
          [1.3, 0.6],
          [-1.3, 0.6],
        ])
          mb.cbox(i, 0, j, 0.08, 2.1, 0.08);
        mb.cbox(0, 2.1, 0, 2.9, 0.08, 1.5, 'xXyYzZ');
        for (let i = 0; i < 7; i++)
          for (const j of [-0.25, 0.2])
            mb.use([C.green, C.white, C.red][i % 3])
              .cyl(-1.05 + i * 0.35, 0, j, 0.14, 1.45, 6, { cap: false })
              .cyl(-1.05 + i * 0.35, 1.45, j, 0.14, 0.16, 6, { r1: 0.05 });
      } else if (k === 6) {
        for (let i = 0; i < n; i++)
          mb.use(i & 1 ? 0xb58a72 : C.steel).box(
            -2.4 + i * 0.12,
            0.12 + i * 0.16,
            -1.2 + i * 0.06,
            2.4 - i * 0.2,
            0.25 + i * 0.16,
            1.2 - i * 0.1,
            'xXYyzZ',
          );
      } else {
        mb.use(C.yellow, M.METAL_PANEL).box(-1.6, 0.3, -0.7, 1.6, 1.9, 0.7);
        mb.use(C.dark).box(-1.8, 0, -0.6, 1.8, 0.3, 0.6).cyl(1.1, 1.9, 0.3, 0.09, 0.5, 6);
        mb.facade(-1, 0.73, 0.6, 0.73, 0.7, 1.5, M.LOUVER, 1.6, 0.8, 0x8f9aa6);
      }
      mb.pop();
    }
}
/** Tree for lod 1: 8 to 20 triangles. */
export function farTree(mb, x, y, z, h, kind) {
  const c = kind === 'sakura' ? 0xf4b8cc : kind === 'pine' ? 0x3f8a5e : 0x66ab5a;
  mb.use(c, M.LEAVES);
  if (kind === 'pine') mb.cyl(x, y + h * 0.15, z, h * 0.3, h * 0.85, 5, { r1: 0.01, cap: false });
  else mb.sphere(x, y + h * 0.6, z, h * 0.38, 4, 3);
}
/** Flat-roofed box building with parapet. fac = facade material of the long sides. */
export function block(
  mb,
  x0,
  z0,
  x1,
  z1,
  y0,
  y1,
  { hex = C.cream, fac = M.WIN_INDUSTRIAL, bay = 5, fh = 5, lod = 0, roof = 0xb9c6ce, ph = 0.9 } = {},
) {
  if (fac >= 40) mb.facadeBox(x0, z0, x1, z1, y0, y1, fac, bay, fh, hex);
  else mb.use(hex, fac).box(x0, y0, z0, x1, y1, z1, 'xXzZ');
  if (lod) mb.use(roof, M.ROOF_FLAT).box(x0, y0, z0, x1, y1, z1, 'Y');
  else mb.color(hex).flatRoof(x0, z0, x1, z1, y1, { ph, t: 0.35, roofHex: roof, wallMat: M.CONCRETE });
}
const BANDS = 7,
  H = 200;
const bandCol = (y) => (Math.floor((y / H) * BANDS) & 1 ? C.bandW : C.red);

// ---------------------------------------------------------------------------------------------- the station
const U = [-75, -21, 33, 87],
  ZS = -56; // unit centre lines, stack row

/** Steel stack in a braced lattice tower, 200 m, seven bands as the aviation rules ask. */
function stack(mb, x, z, lod) {
  const b = H / BANDS,
    R = (y) => 6.3 - 1.3 * (y / H),
    seg = lod ? 6 : 24;
  for (let i = 0; i < BANDS; i++)
    mb.use(bandCol(i * b + 1)).cyl(x, max(0.15, i * b), z, R(i * b), i ? b : b - 0.15, seg, {
      r1: R((i + 1) * b),
      cap: false,
    });
  const lv = lod
    ? [
        [0.15, 15],
        [b, 13.4],
        [2 * b, 11.9],
        [3 * b, 10.6],
        [4 * b, 9.5],
        [5 * b, 8.5],
        [6.5 * b, 7.3],
      ]
    : [
        [1.4, 15],
        [b, 13.4],
        [2 * b, 11.9],
        [2.5 * b, 11.2],
        [3 * b, 10.6],
        [3.5 * b, 10],
        [4 * b, 9.5],
        [4.5 * b, 9],
        [5 * b, 8.5],
        [5.5 * b, 8],
        [6 * b, 7.6],
        [6.5 * b, 7.3],
      ];
  lattice(mb, x, z, lv, lod ? 1.7 : 1.15, lod ? 1.3 : 0.56, bandCol, { lite: !!lod, tri: !!lod });
  mb.use(0x7d8894).cyl(x, H, z, R(H), 0.6, seg, { r1: R(H) + 0.5, cap: true });
  if (lod) {
    mb.use(C.concD, M.CONCRETE).cyl(x, 0, z, 8.4, 4.5, 6);
    for (const l of [3, 6])
      for (const [a, c] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ])
        glim(mb, x + a * lv[l][1], lv[l][0] + 1, z + c * lv[l][1], 2.8, 0xff5a4a);
    for (const l of [2, 4, 6])
      mb.use(0xffedc4, M.EMISSIVE, 40).cyl(x, l * b - 3, z, R(l * b) + 0.35, 1.2, seg, { cap: false });
    return;
  }
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * TAU + 0.5;
    mb.use(C.steel, M.METAL_PANEL).cyl(x + cos(a) * 2.4, H + 0.6, z + sin(a) * 2.4, 1.75, 3.6, 14, { cap: false });
    mb.use(0x59636f).cyl(x + cos(a) * 2.4, H + 3.4, z + sin(a) * 2.4, 1.72, 0.3, 14);
  }
  mb.use(C.concD, M.CONCRETE).cyl(x, 0, z, 8.4, 4.5, 24);
  for (const [i, j] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]) {
    mb.cbox(x + i * 15, 0, z + j * 15, 4.2, 0.7, 4.2);
    mb.cbox(x + i * 15, 0.7, z + j * 15, 2.4, 0.9, 2.4);
  }
  for (let i = 1; i < lv.length; i++) {
    // ring platforms, ties from the flue to the legs, obstacle lights
    const [y, h] = lv[i],
      r = R(y),
      main = i % 2 === 0 || i === 11,
      c = bandCol(y - 1);
    if (main) {
      ring(mb, x, y + 0.5, z, r - 0.05, r + 1.7, 20, 0, TAU, i === 11 ? C.steel : c);
      glowRing(mb, x, y - 0.9, z, r + 0.06, 24, 0.5);
    }
    mb.use(c);
    for (const [a, b2] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      mb.beam([x + a * h, y, z + b2 * h], [x + a * r * 0.6, y, z + b2 * r * 0.6], 0.44, 0.5, false);
      if (i % 4 === 2 || i === 11) {
        mb.use(C.steel).cbox(x + a * h, y + 0.5, z + b2 * h, 1.7, 0.16, 1.7, 'xXyYzZ');
        rectRail(mb, x + a * h - 0.8, z + b2 * h - 0.8, x + a * h + 0.8, z + b2 * h + 0.8, y + 0.66, C.bandW);
        spark(mb, x + a * (h + 0.6), y + 1.8, z + b2 * (h + 0.6), 0.9, 0xff5a4a);
        mb.use(c);
      }
    }
  }
  mb.use(C.steel, M.METAL_PANEL).box(x - 1.1, 4.5, z + R(100) - 0.2, x + 1.1, 7, z + 8.2, 'xXYyZ'); // lift car on its mast
  mb.use(C.dark);
  for (const s of [-0.9, 0.9]) mb.beam([x + s, 0.15, z + 7], [x + s, 185, z + 5.5], 0.22, 0.22, false);
  for (let y = 6; y < 184; y += 6)
    mb.beam([x - 0.9, y, z + 7 - (1.5 * y) / 185], [x + 0.9, y, z + 7 - (1.5 * y) / 185], 0.14, 0.14, false);
}
/** Flue gas path of one unit: air heater, precipitator with hoppers, fans, duct into the stack. */
function gasPath(mb, x, lod, coal) {
  const y = 9,
    x0 = x - 15,
    x1 = x + 15,
    z0 = -31,
    z1 = -9;
  mb.use(coal ? 0xc9d3d9 : 0xbfd2de, M.METAL_PANEL);
  if (lod) {
    mb.box(x0, 4, z0, x1, 24, z1, 'xXYyzZ');
    mb.box(x - 8, 12, z1, x + 8, 22, 2, 'xXYy');
    mb.box(x - 5, 14, ZS + 5, x + 5, 21, z0, 'xXYy');
    return;
  }
  mb.box(x0, y, z0, x1, y + 15, z1, 'xXYzZ'); // casing
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 3; j++) {
      const a = x0 + i * 7.5,
        c = z0 + j * (22 / 3),
        d = 22 / 3,
        t = [a + 3.75, 5.2, c + d / 2],
        P = [
          [a, y, c + d],
          [a + 7.5, y, c + d],
          [a + 7.5, y, c],
          [a, y, c],
        ];
      for (let k = 0; k < 4; k++) mb.tri(P[(k + 1) % 4], P[k], t);
    }
  mb.use(C.frame);
  for (let i = 0; i <= 4; i++)
    for (let j = 0; j <= 3; j++)
      if (i % 4 === 0 || j % 3 === 0)
        mb.cbox(x0 + 0.3 + i * 7.35, 0.15, z0 + 0.3 + j * 7.13, 0.5, y - 0.15, 0.5, 'xXzZ');
  for (let i = 0; i <= 8; i++)
    mb.cbox(x0 + 0.4 + i * 3.65, y + 0.2, z1 + 0.13, 0.3, 14.6, 0.26, 'xXYyZ').cbox(
      x0 + 0.4 + i * 3.65,
      y + 0.2,
      z0 - 0.13,
      0.3,
      14.6,
      0.26,
      'xXYyz',
    );
  for (const yy of [y + 5, y + 10]) mb.box(x0 - 0.3, yy, z0 - 0.35, x1 + 0.3, yy + 0.35, z1 + 0.35, 'xXYyzZ');
  rectRail(mb, x0 + 0.2, z0 + 0.2, x1 - 0.2, z1 - 0.2, y + 15, C.yellow);
  for (let i = 0; i < 4; i++) {
    tubeLight(mb, x0 + 3.75 + i * 7.5, 4.2, z0 + 1.2, 3);
    tubeLight(mb, x0 + 3.75 + i * 7.5, 4.2, z1 - 1.2, 3);
  }
  for (const s of [-1, 1]) flood(mb, x + s * 14, y + 15, z0 + 1.6, PI, 2.6);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 2; j++) {
      mb.use(C.pale, M.METAL_PANEL).cbox(x0 + 3.75 + i * 7.5, y + 15, z0 + 5.5 + j * 11, 3, 1.9, 3.4);
      mb.use(C.blue).cyl(x0 + 3.75 + i * 7.5, y + 16.9, z0 + 5.5 + j * 11, 0.5, 0.8, 8);
    }
  mb.use(0xb2c0ca, M.METAL_PANEL).box(x - 9, 13, z1, x + 9, 21, 1.6, 'xXYy');
  for (let i = 0; i < 3; i++) mb.box(x - 9.25, 12.75, z1 + 2 + i * 3, x + 9.25, 21.25, z1 + 2.5 + i * 3, 'xXYyzZ');
  mb.use(0xb2c0ca, M.METAL_PANEL);
  for (const s of [-1, 1]) {
    mb.box(x + s * 7.5 - 3, 11, z0 - 5, x + s * 7.5 + 3, 17, z0, 'xXYy');
    mb.box(x + s * 7.5 - 3, 0.6, z0 - 8.2, x + s * 7.5 + 3, 17, z0 - 5, 'xXYzZ');
    mb.push()
      .translate(x + s * 7.5, 3.6, z0 - 8.2)
      .rotateX(-PI / 2)
      .use(C.blue)
      .cyl(0, 0, 0, 2.9, 2.6, 18)
      .use(C.dark)
      .cyl(0, 2.6, 0, 0.8, 3.2, 10)
      .pop();
  }
  mb.use(0xb2c0ca, M.METAL_PANEL).box(x - 11.4, 17.3, z0 - 8.6, x + 11.4, 23.3, z0 - 3.6, 'xXYyzZ');
  mb.box(x - 3.4, 17.6, ZS + 5, x + 3.4, 23, z0 - 8.6, 'xXYy');
  mb.use(C.frame);
  for (const s of [-1, 1]) mb.cbox(x + s * 10.8, 0.15, z0 - 6, 0.6, 17.15, 0.6, 'xXzZ');
}
/** Coal unit: clad boiler house with a stepped top and a bunker bay in front. */
function coalBoiler(mb, x, no, lod) {
  const x0 = x - 22,
    x1 = x + 22,
    z0 = 2,
    z1 = 46;
  if (lod) {
    mb.use(C.cream, M.CORRUGATED).box(x0, 0, z0, x1, 32, z1, 'xXYzZ');
    mb.box(x0 + 4, 32, z0 + 4, x1 - 4, 62, z1, 'xXzZ');
    mb.use(0xb9c6ce).box(x0 + 4, 62, z0 + 4, x1 - 4, 62, z1, 'Y');
    mb.use(C.blue)
      .box(x0 - 0.3, 26, z0 - 0.3, x1 + 0.3, 30, z1 + 0.3, 'xXzZ')
      .box(x0 + 3.7, 55, z0 + 3.7, x1 - 3.7, 60, z1 + 0.3, 'xXzZ');
    return;
  }
  mb.use(0xb8c8d4, M.CONCRETE).box(x0 - 0.25, 0, z0 - 0.25, x1 + 0.25, 4.4, z1, 'xXYz');
  mb.use(C.cream, M.CORRUGATED)
    .box(x0, 4.4, z0, x1, 32, z1, 'xXzZ')
    .box(x0 + 4, 32, z0 + 4, x1 - 4, 60, z1 - 0.4, 'xXzZ');
  mb.color(C.cream).flatRoof(x0, z0, x1, z1, 32, { ph: 1.1, t: 0.4 });
  mb.color(C.cream).flatRoof(x0 + 4, z0 + 4, x1 - 4, z1 - 0.4, 60, { ph: 1.1, t: 0.4 });
  mb.use(C.blue, M.CORRUGATED);
  mb.box(x0 - 0.12, 25, z0 - 0.12, x1 + 0.12, 28.4, z1, 'xXYyz');
  mb.box(x0 + 3.88, 54, z0 + 3.88, x1 - 3.88, 57.6, z1 - 0.28, 'xXYyzZ');
  mb.use(C.deep)
    .box(x0 - 0.14, 29, z0 - 0.14, x1 + 0.14, 29.9, z1, 'xXYyz')
    .box(x0 + 3.86, 52, z0 + 3.86, x1 - 3.86, 52.9, z1 - 0.26, 'xXYyzZ');
  for (const [s, X] of [
    [1, x1],
    [-1, x0],
  ]) {
    // side walls: tall window strips, louvres, doors
    const f = (za, zb, ya, yb, m, bay, fh, hx, o = 0.07) =>
      s > 0
        ? mb.facade(X + o, zb, X + o, za, ya, yb, m, bay, fh, hx)
        : mb.facade(X - o, za, X - o, zb, ya, yb, m, bay, fh, hx);
    for (const c of [9, 19, 29, 39]) {
      f(c - 2, c + 2, 7, 22, M.WIN_INDUSTRIAL, 2, 3, 0xdfe7ea);
      const X2 = X - s * 4;
      mb.use(C.pale);
      if (s > 0) mb.facade(X2 + 0.07, c + 1.8, X2 + 0.07, c - 1.8, 36, 49, M.LOUVER, 1.8, 2.2, 0xcfdbe2);
      else mb.facade(X2 - 0.07, c - 1.8, X2 - 0.07, c + 1.8, 36, 49, M.LOUVER, 1.8, 2.2, 0xcfdbe2);
    }
    door(mb, X + s * 0.25, 0.15, 15, 4.6, 4, (s * PI) / 2);
    door(mb, X + s * 0.25, 0.15, 27, 1, 2.1, (s * PI) / 2, C.deep, M.PLAIN);
  }
  for (const c of [-13, 0, 13])
    mb.facade(x + c + 2, z0 + 3.93, x + c - 2, z0 + 3.93, 38, 50, M.WIN_INDUSTRIAL, 2, 3, 0xdfe7ea);
  letters(mb, String(no), x0 + 4 - 0.02, 41, 24, 9, -PI / 2, C.deep);
  letters(mb, String(no), x1 - 4 + 0.02, 41, 24, 9, PI / 2, C.deep);
  stairTower(mb, x1 + 0.6, z0 - 1.2, 3.2, 7, 0.15, 60, 4.27);
  for (let i = 0; i < 4; i++) {
    mb.use(C.steel, M.METAL_PANEL).cbox(x - 12 + i * 8, 60, 14, 5, 2.6, 7);
    mb.use(C.silver).cyl(x - 12 + i * 8, 62.6, 14, 1.1, 1.6, 10);
    mb.cyl(x - 11 + i * 7, 60, 34, 0.7, 5.5, 8).cyl(x - 11 + i * 7, 65.5, 34, 1.05, 1.8, 8);
  } // vents, steam silencers
  mb.use(C.pale, M.CORRUGATED).box(x - 9, 60, 21, x + 9, 65.5, 29, 'xXYzZ');
  rectRail(mb, x0 + 0.5, z0 + 0.5, x1 - 0.5, z1 - 1, 33.1, C.yellow, 4);
}
/** Gas unit: suspended boiler in an open steel frame. */
function gasBoiler(mb, x, no, lod) {
  const x0 = x - 21,
    x1 = x + 21,
    z0 = 3,
    z1 = 45,
    T = 58;
  if (lod) {
    mb.use(0xcfdbe3, M.METAL_PANEL).box(x - 13, 8, 10, x + 13, 54, 38, 'xXzZ');
    mb.use(C.frame);
    for (const y of [0, 14.5, 29, 43.5])
      for (const [a, b] of [
        [x0, z0],
        [x1, z0],
        [x1, z1],
        [x0, z1],
      ])
        mb.cbox(a, y, b, 1.6, 14.5, 1.6, 'xXzZ');
    for (const y of [14, 28, 42]) mb.box(x0, y, z0, x1, y + 0.8, z1, 'xXYyzZ');
    mb.use(0xffedc4, M.EMISSIVE, 40);
    for (const y of [14, 28, 42]) mb.box(x0 + 0.3, y - 1.3, z0 + 0.3, x1 - 0.3, y - 0.4, z1 - 0.3, 'xXzZ');
    mb.use(0xe8edf0)
      .box(x0 - 1.4, T, z0 - 1.4, x1 + 1.4, T + 4.4, z1 + 1.4, 'xXyzZ')
      .use(0xb9c6ce, M.ROOF_FLAT)
      .box(x0 - 1.4, T, z0 - 1.4, x1 + 1.4, T + 4.4, z1 + 1.4, 'Y')
      .use(C.blue)
      .box(x0 - 1.6, T + 0.5, z0 - 1.6, x1 + 1.6, T + 1.9, z1 + 1.6, 'xXzZ');
    return;
  }
  const nx = 5,
    nz = 5,
    X = (i) => x0 + (i * 42) / nx,
    Z = (i) => z0 + (i * 42) / nz,
    fl = [9, 17, 25, 33, 41, 49];
  mb.use(C.frame);
  for (let i = 0; i <= nx; i++)
    for (let j = 0; j <= nz; j++) {
      const edge = i % nx === 0 || j % nz === 0;
      if (!edge) continue;
      mb.cbox(X(i), 0.15, Z(j), 0.9, T - 0.15, 0.9, 'xXzZ');
      mb.use(C.concD, M.CONCRETE).cbox(X(i), 0, Z(j), 1.9, 0.75, 1.9).use(C.frame);
    }
  for (const y of [...fl, T - 1]) {
    mb.box(x0 - 0.2, y - 0.8, z0 - 0.2, x1 + 0.2, y - 0.17, z0 + 0.2, 'yzZ')
      .box(x0 - 0.2, y - 0.8, z1 - 0.2, x1 + 0.2, y - 0.17, z1 + 0.2, 'yzZ')
      .box(x0 - 0.2, y - 0.8, z0 + 0.2, x0 + 0.2, y - 0.17, z1 - 0.2, 'xXy')
      .box(x1 - 0.2, y - 0.8, z0 + 0.2, x1 + 0.2, y - 0.17, z1 - 0.2, 'xXy');
  }
  for (const y of fl) {
    // grating floors around the boiler
    mb.use(0xaebbc6);
    for (const [a, c, b, d] of [
      [x0 - 1, z0 - 1, x1 + 1, 9],
      [x0 - 1, 39, x1 + 1, z1 + 1],
      [x0 - 1, 9, x - 14, 39],
      [x + 14, 9, x1 + 1, 39],
    ])
      mb.box(a, y - 0.17, c, b, y, d, 'Yy');
    mb.box(x0 - 1, y - 0.17, z0 - 1, x1 + 1, y, z1 + 1, 'xXzZ');
    rectRail(mb, x0 - 0.9, z0 - 0.9, x1 + 0.9, z1 + 0.9, y);
    for (let i = 0; i < 5; i++) {
      tubeLight(mb, X(i) + 4.2, y - 0.5, z0 - 0.7, 4);
      tubeLight(mb, X(i) + 4.2, y - 0.5, z1 + 0.7, 4);
      tubeLight(mb, x0 - 0.7, y - 0.5, Z(i) + 4.2, 4, 'z');
      tubeLight(mb, x1 + 0.7, y - 0.5, Z(i) + 4.2, 4, 'z');
    }
  }
  let k = 0;
  for (let l = -1; l < fl.length; l++) {
    const a = l < 0 ? 0.8 : fl[l] + 0.1,
      b = l + 1 < fl.length ? fl[l + 1] - 0.9 : T - 1.9;
    for (const i of [1, 3]) {
      const [p, q] = k++ % 2 ? [i, i + 1] : [i + 1, i];
      mb.use(C.frame);
      for (const z of [z0, z1]) mb.beam([X(p), a, z], [X(q), b, z], 0.42, 0.42, false);
      for (const xx of [x0, x1]) mb.beam([xx, a, Z(p)], [xx, b, Z(q)], 0.42, 0.42, false);
    }
  }
  mb.use(0xd5dfe6, M.METAL_PANEL).box(x - 13, 8, 10, x + 13, 54, 38, 'xXYzZ');
  {
    const P = [
        [x - 13, 8, 38],
        [x + 13, 8, 38],
        [x + 13, 8, 10],
        [x - 13, 8, 10],
      ],
      q = [
        [x - 9, 4, 27],
        [x + 9, 4, 27],
        [x + 9, 4, 21],
        [x - 9, 4, 21],
      ];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      mb.quad(q[i], q[j], P[j], P[i]);
    }
  }
  mb.use(C.steel);
  for (let y = 11; y < 53; y += 3.4) mb.box(x - 13.45, y, 9.55, x + 13.45, y + 0.5, 38.45, 'xXYyzZ'); // buckstays
  for (const s of [-1, 1]) {
    mb.use(C.blue, M.METAL_PANEL).box(x + s * 15.4 - 1.6, 13, 14, x + s * 15.4 + 1.6, 16.6, 34, 'xXYyzZ');
    for (let i = 0; i < 4; i++)
      for (const y of [12, 20])
        pipe(
          mb,
          [
            [x + s * 17.6, y, 16 + i * 5.2],
            [x + s * 13, y, 16 + i * 5.2],
          ],
          0.5,
          C.yellow,
          8,
        );
    pipe(
      mb,
      [
        [x + s * 15, 3, 36],
        [x + s * 15, 52, 36],
        [x + s * 8, 55.4, 36],
      ],
      0.75,
      C.silver,
      8,
    );
  }
  drum(mb, x, 56, 24, 26, 1.5, 'x', C.silver, 14, null);
  pipe(
    mb,
    [
      [x - 8, 55, 34],
      [x - 8, 55, 50],
      [x - 8, 22, 50],
      [x - 8, 22, 53],
    ],
    0.8,
    C.silver,
    10,
  );
  pipe(
    mb,
    [
      [x - 4, 55, 34],
      [x - 4, 55, 48.6],
      [x - 4, 20, 48.6],
      [x - 4, 20, 53],
    ],
    0.6,
    0xc9a58c,
    8,
  );
  mb.use(0xe8edf0, M.CORRUGATED).box(x0 - 1.4, T, z0 - 1.4, x1 + 1.4, T + 3.6, z1 + 1.4, 'xXyzZ');
  mb.use(C.blue).box(x0 - 1.55, T + 0.6, z0 - 1.55, x1 + 1.55, T + 1.8, z1 + 1.55, 'xXYyzZ');
  mb.color(0xe8edf0).flatRoof(x0 - 1.4, z0 - 1.4, x1 + 1.4, z1 + 1.4, T + 3.6, { ph: 0.8 });
  for (let i = 0; i < 5; i++) {
    mb.use(C.silver)
      .cyl(x - 14 + i * 7, T + 3.6, 12, 0.6, 5, 8)
      .cyl(x - 14 + i * 7, T + 8.6, 12, 1, 1.7, 8);
    mb.use(C.steel, M.METAL_PANEL).cbox(x - 14 + i * 7, T + 3.6, 32, 4, 2.2, 6);
  }
  letters(mb, String(no), x + 21 + 1.6, T - 9.5, 24, 8, PI / 2, C.deep);
  mb.use(C.white).box(x + 21 + 1.05, T - 10.6, 19, x + 21 + 1.45, T - 0.4, 29, 'xXyYzZ');
  stairTower(mb, x1 + 1.5, z0 + 2, 3, 7, 0.15, T, 4.13);
}
function turbineHall(mb, lod) {
  const x0 = -103,
    x1 = 115,
    z0 = 55,
    z1 = 89,
    h = 29;
  if (lod) {
    mb.use(C.white, M.CORRUGATED).box(x0, 0, z0, x1, h, z1, 'xXzZ');
    mb.facade(x0, z1 + 0.2, x1, z1 + 0.2, 12, 20, M.WIN_INDUSTRIAL, 5.5, 4, 0xe8eef0);
    mb.use(C.blue).box(x0 - 0.3, 22, z0 - 0.3, x1 + 0.3, 26, z1 + 0.35, 'xXzZ');
    mb.use(0xa9c4d8, M.ROOF_METAL).gable(x0, z0, x1, z1, h, 3.6, { over: 0.5, gableHex: C.white });
    mb.use(C.white).box(x0 + 8, h + 2.6, 69.5, x1 - 8, h + 6, 74.5, 'xXYzZ');
    mb.use(C.cream, M.CORRUGATED).box(x0, 0, 46, 5, 48, 54.6, 'xXYz').box(x0, h, 46, 5, 48, 54.6, 'Z');
    return;
  }
  mb.use(0xb8c8d4, M.CONCRETE).box(x0 - 0.3, 0, z0, x1 + 0.3, 5.4, z1 + 0.3, 'xXYZ');
  mb.use(C.white, M.CORRUGATED).box(x0, 5.4, z0, x1, h, z1, 'xXzZ');
  mb.use(0xa9c4d8, M.ROOF_METAL).gable(x0, z0, x1, z1, h, 3.6, {
    over: 0.9,
    th: 0.4,
    gableHex: C.white,
    gableMat: M.CORRUGATED,
  });
  mb.use(C.blue).box(x0 - 0.14, 21.6, z0 + 0.1, x1 + 0.14, 24.4, z1 + 0.14, 'xXYyZ');
  mb.use(C.deep).box(x0 - 0.17, 25, z0 + 0.1, x1 + 0.17, 25.8, z1 + 0.17, 'xXYyZ');
  mb.use(0xa9d3e8).box(x0 - 0.11, 20.4, z0 + 0.1, x1 + 0.11, 21.2, z1 + 0.11, 'xXYyZ');
  const n = 28,
    bw = (x1 - x0) / n;
  for (let i = 0; i <= n; i++)
    mb.use(0xe2e8ea).box(
      x0 + i * bw - (i ? 0.35 : 0),
      5.4,
      z1,
      x0 + i * bw + (i < n ? 0.35 : 0),
      20,
      z1 + 0.45,
      'xXYZ',
    );
  for (let i = 0; i < n; i++) {
    const a = x0 + i * bw + 0.9,
      b = a + bw - 1.8;
    mb.facade(a, z1 + 0.07, b, z1 + 0.07, 8, 17.6, M.WIN_INDUSTRIAL, 3, 3.2, 0xdde6ea);
    if (i % 7 === 3) door(mb, (a + b) / 2, 0.15, z1 + 0.3, 5, 4.7, 0);
    else if (i % 7 === 5) {
      door(mb, (a + b) / 2, 0.15, z1 + 0.3, 1.1, 2.1, 0, C.deep, M.PLAIN);
      mb.use(C.blue).box((a + b) / 2 - 1, 2.6, z1 + 0.3, (a + b) / 2 + 1, 2.75, z1 + 1.5, 'xXYyZ');
    } else mb.facade(a + 0.4, z1 + 0.36, b - 0.4, z1 + 0.36, 2, 4.4, M.LOUVER, 2.4, 2.4, 0xa7b9c6);
  }
  for (const [X, s] of [
    [x1, 1],
    [x0, -1],
  ]) {
    door(mb, X + s * 0.3, 0.15, 72, 8, 4.9, (s * PI) / 2);
    mb.use(C.white);
    const f = (a, b, ya, yb) =>
      s > 0
        ? mb.facade(X + 0.07, b, X + 0.07, a, ya, yb, M.WIN_INDUSTRIAL, 3, 3.2, 0xdde6ea)
        : mb.facade(X - 0.07, a, X - 0.07, b, ya, yb, M.WIN_INDUSTRIAL, 3, 3.2, 0xdde6ea);
    f(59, 66, 8, 17.6);
    f(68.5, 75.5, 8, 17.6);
    f(78, 85, 8, 17.6);
  }
  letters(mb, '滨见 HAMAMI', x1 + 0.2, 26.3, 72, 2.6, PI / 2, C.deep);
  letters(mb, '滨见', x0 - 0.2, 26.3, 76, 2.8, -PI / 2, C.deep);
  mb.use(C.white, M.CORRUGATED).box(x0 + 8, h + 2.4, 69.4, x1 - 8, h + 6.2, 74.6, 'xXzZ');
  mb.facade(x0 + 9, 74.67, x1 - 9, 74.67, h + 3.9, h + 5.8, M.LOUVER, 4, 1.9, 0xb7c9d4);
  mb.use(C.blue, M.ROOF_METAL).gable(x0 + 8, 69.4, x1 - 8, 74.6, h + 6.2, 0.9, { over: 0.6, gableHex: C.white }); // ridge vent
  for (let i = 0; i < 16; i++)
    for (const s of [-1, 1]) {
      const X = x0 + 11 + i * 13,
        z = 72 + s * 10.5,
        y = h + 3.6 * (1 - 10.5 / 17);
      mb.use(C.silver)
        .cyl(X, y, z, 0.8, 1.9, 10)
        .use(C.steel)
        .cyl(X, y + 1.9, z, 1.25, 0.7, 10, { r1: 0.5, capBottom: true });
    }
  // coal bunker bay of units 1 and 2, between hall and boilers
  mb.use(C.cream, M.CORRUGATED)
    .box(x0, 0, 46, 5, 48, 54.7, 'xXz')
    .box(x0, h + 0.6, 46, 5, 48, 54.7, 'Z');
  mb.color(C.cream).flatRoof(x0, 46, 5, 54.7, 48, { ph: 1, t: 0.35 });
  mb.use(C.blue).box(x0 - 0.12, 43, 45.88, 5.12, 45.4, 54.82, 'xXYyzZ');
  mb.facade(x0 + 1, 54.77, 4, 54.77, 36, 41, M.WIN_BAND_BRICK, 4, 5, C.cream);
}
function transformerBay(mb, lod) {
  for (const x of U) {
    if (lod) {
      mb.use(0xa9b8c2).box(x - 5, 0.5, 93, x + 5, 6, 98, 'xXYzZ');
      continue;
    }
    mb.use(0xc4ccd2, M.CONCRETE);
    for (const s of [-1, 1]) mb.box(x + s * 9 - 0.25, 0, 91.4, x + s * 9 + 0.25, 7, 99, 'xXYzZ'); // fire walls
    mb.box(x - 7, 0, 92.2, x + 7, 0.55, 98.8, 'xXYzZ');
    mb.use(0xa3b7c4, M.METAL_PANEL).box(x - 4, 0.55, 93.6, x + 4, 4.8, 97.4, 'xXYzZ');
    mb.use(0x8fa6b6);
    for (const s of [-1, 1])
      for (let i = 0; i < 9; i++) mb.cbox(x + s * 5.5, 0.9, 93.5 + i * 0.5, 2.4, 3.6, 0.18, 'xXYyzZ');
    drum(mb, x + 1.5, 6.3, 94.4, 4.6, 0.6, 'x', 0xa3b7c4, 10, null);
    mb.use(C.steel)
      .cbox(x + 0.2, 4.8, 94.4, 0.25, 1.2, 0.25)
      .cbox(x + 2.9, 4.8, 94.4, 0.25, 1.2, 0.25);
    for (let p = -1; p <= 1; p++) {
      insulator(mb, x + p * 2.4, 4.8, 96.4, 3);
      mb.use(0xb8a37a).beam([x + p * 2.4, 7.8, 96.4], [x + p * 2.4, 13.55, 95 + p * 1.6], 0.09, 0.09, false);
    }
    mb.use(C.steel, M.METAL_PANEL).box(x - 3, 2, 89.4, x + 3, 4, 93.6, 'xXYy');
    lamp(mb, x + 11, 98.4, 9, PI);
  }
  // overhead bus on portal frames towards the switchyard
  if (lod) return;
  for (const x of [-112, -90, -48, 6, 60, 101]) {
    mb.use(C.frame);
    for (const z of [91.2, 98.8]) mb.beam([x, 0.15, z], [x, 14.6, z], 0.4, 0.4, false);
    mb.beam([x, 14.6, 90.8], [x, 14.6, 99.2], 0.5, 0.5);
    for (let p = -1; p <= 1; p++) mb.use(0xa86f58).cyl(x, 13.6, 95 + p * 1.6, 0.13, 0.76, 6);
  }
  for (let p = -1; p <= 1; p++)
    mb.use(0x8c97a3).tube(
      [
        [-150, 13.5, 95 + p * 1.6],
        [101, 13.5, 95 + p * 1.6],
      ],
      0.08,
      5,
    );
}
function insulator(mb, x, y, z, h) {
  mb.use(0xb87f68);
  mb.cyl(x, y, z, 0.16, h, 6);
  const n = round(h / 0.6);
  for (let i = 0; i < n; i++) mb.cyl(x, y + 0.2 + i * 0.6, z, 0.34, 0.16, 7, { r1: 0.18, cap: false, capBottom: true });
}
/** 275 kV yard: gantries, busbars, breakers and disconnectors in rows, a terminal tower with cable sealing ends. */
function switchyard(mb, lod) {
  const x0 = -200,
    x1 = -132,
    z0 = 24,
    z1 = 98;
  if (lod) {
    for (const z of [34, 58, 82]) {
      mb.use(C.frame);
      for (const x of [-196, -166, -136]) mb.cbox(x, 0, z, 1.2, 17, 1.2);
      mb.box(-196, 15.6, z - 0.5, -136, 17, z + 0.5, 'xXYyzZ');
    }
    mb.use(C.pale).box(-150, 0, 86, -134, 5, 96, 'xXYzZ');
    lattice(
      mb,
      -192,
      90,
      [
        [0, 4],
        [22, 2],
        [44, 0.8],
      ],
      0.9,
      0.5,
      () => 0xc3ced8,
      { lite: true },
    );
    return;
  }
  for (const z of [34, 58, 82]) {
    for (const x of [-196, -166, -136])
      lattice(
        mb,
        x,
        z,
        [
          [0.15, 0.8],
          [5, 0.7],
          [9.5, 0.62],
          [14, 0.55],
          [18.5, 0.45],
        ],
        0.16,
        0.08,
        () => C.frame,
      );
    for (const y of [14, 15.3])
      for (const s of [-0.55, 0.55]) mb.use(C.frame).beam([-196, y, z + s], [-136, y, z + s], 0.14, 0.14);
    for (let x = -194; x < -137; x += 3)
      for (const s of [-0.55, 0.55])
        mb.beam([x, 14, z + s], [x + 1.5, 15.3, z + s], 0.09, 0.09, false).beam(
          [x + 1.5, 15.3, z + s],
          [x + 3, 14, z + s],
          0.07,
          0.07,
          false,
        );
  }
  const ph = [];
  for (const b of [-190, -178, -160, -148]) for (let p = -1; p <= 1; p++) ph.push(b + p * 3);
  for (const x of ph) {
    for (const z of [34, 58, 82]) mb.use(0xa86f58).cyl(x, 12.6, z, 0.14, 1.4, 6);
    mb.use(0x8c97a3).tube(
      [
        [x, 12.6, 34],
        [x, 11.8, 46],
        [x, 12.6, 58],
        [x, 11.8, 70],
        [x, 12.6, 82],
      ],
      0.07,
      4,
    );
    for (const z of [42, 66]) {
      mb.use(C.concD, M.CONCRETE).cbox(x, 0.1, z, 1.2, 0.4, 1.2);
      mb.use(0x9fb0bc).cbox(x, 0.5, z, 0.9, 1.6, 0.9);
      insulator(mb, x, 2.1, z, 2.6);
      mb.use(0x9fb0bc).beam([x, 4.9, z - 1.3], [x, 4.9, z + 1.3], 0.4, 0.4);
      mb.use(0x8c97a3).beam([x, 5.1, z], [x, 11.9, z], 0.07, 0.07, false);
    }
    for (const z of [49, 73]) {
      mb.use(C.frame);
      for (const s of [-1.3, 1.3]) {
        mb.cbox(x, 0.15, z + s, 0.3, 2.6, 0.3, 'xXzZ');
        insulator(mb, x, 2.95, z + s, 1.8);
      }
      mb.use(C.frame).cbox(x, 2.75, z, 0.4, 0.2, 3.4, 'xXYyzZ');
      mb.use(0xb8a37a).beam([x, 4.85, z - 1.5], [x, 4.85, z + 1.5], 0.12, 0.12);
    }
  }
  for (const z of [44.5, 69])
    for (let p = -1; p <= 1; p++)
      mb.use(0x9aa5b0).tube(
        [
          [-196, 6.4, z + p * 0.8 + 0.3],
          [-136, 6.4, z + p * 0.8 + 0.3],
        ],
        0.11,
        5,
      );
  for (const x of [-196, -166, -136])
    for (const z of [44.8, 69.3]) {
      mb.use(C.frame).cbox(x, 0.15, z, 0.4, 4.6, 2.6, 'xXYzZ');
      for (let p = -1; p <= 1; p++) insulator(mb, x, 4.75, z + p * 0.8, 1.5);
    }
  block(mb, -152, 87.5, -135, 97, 0, 5.2, { hex: C.pale, fac: M.WIN_SMALL, bay: 4, fh: 5 });
  door(mb, -143, 0.15, 87.5, 3, 3.2, PI);
  lattice(
    mb,
    -192,
    91,
    [
      [0.15, 4],
      [9, 3.2],
      [18, 2.4],
      [26, 1.7],
      [31, 1.5],
      [36, 1.3],
      [41, 1.1],
      [46, 0.3],
    ],
    0.34,
    0.16,
    () => 0xc3ced8,
  );
  for (const [y, l] of [
    [27, 7],
    [32.5, 8.5],
    [38, 7],
  ])
    for (const s of [-1, 1]) {
      mb.use(0xc3ced8)
        .beam([-192 + s * 1.2, y + 1.5, 91], [-192 + s * l, y, 91], 0.2, 0.2)
        .beam([-192 + s * 1.2, y - 0.4, 91], [-192 + s * l, y - 0.1, 91], 0.24, 0.24, false);
      mb.use(0xa86f58).cyl(-192 + s * l, y - 2, 91, 0.16, 2, 6);
      mb.use(0x8c97a3).tube(
        [
          [-192 + s * l, y - 2, 91],
          [-192 + s * (l - 1.5), y - 8, 87],
          [-190 + s * 4.5, 15.4, 82],
        ],
        0.07,
        4,
      );
    }
  for (let i = 0; i < 6; i++) spark(mb, -190 + i * 10.5, 14.3, 58, 0.3);
  fence(mb, x0 - 2, z0, x1 + 2, z0);
  fence(mb, x1 + 2, z0, x1 + 2, z1);
  fence(mb, x0 - 2, z1, x1 + 2, z1);
}
function coalYard(mb, lod) {
  for (let k = 0; k < (lod ? 4 : 20); k++) {
    const a = (k / (lod ? 4 : 20)) * TAU + 0.16,
      X = -166 + cos(a) * 34.7,
      Z = -78 + sin(a) * 34.7;
    if (lod) glim(mb, X, 9.6, Z, 2.4);
    else spark(mb, X, 8.12, Z, 0.45);
  }
  if (lod)
    for (const [X, Y, Z] of [
      [-122, 22, 2],
      [-122, 36, 38],
      [-200, 14, 60],
      [-166, 15, 58],
      [-149, 27, 112],
      [34, 14, 114],
      [-10, 7, 103],
      [70, 7, 103],
    ])
      glim(mb, X, Y + 2, Z, 2.6);
  const cx = -166,
    cz = -78,
    r = 34,
    seg = lod ? 14 : 40,
    rg = lod ? 4 : 9; // stockpile under an aluminium dome
  mb.use(C.conc, M.CONCRETE).cyl(cx, 0, cz, r, 7, seg, { cap: false });
  mb.use(C.blue).cyl(cx, 7, cz, r + 0.4, 1.1, seg, { cap: true, capBottom: true });
  mb.use(0xdde5ea, M.METAL_PANEL)
    .push()
    .translate(cx, 8.1, cz)
    .sphere(0, 0, 0, r - 0.6, seg, rg, { half: true, sy: 0.82 })
    .pop();
  if (!lod) {
    mb.use(0xb4c4d0);
    for (let i = 0; i < 20; i++)
      for (let j = 0; j < 8; j++) {
        const P = (a, b) => {
          const v = (b / 9) * (PI / 2),
            q = (a / 20) * TAU,
            R = r - 0.45;
          return [cx + cos(q) * cos(v) * R, 8.1 + sin(v) * R * 0.82, cz + sin(q) * cos(v) * R];
        };
        mb.beam(P(i + j / 2, j), P(i + j / 2 + 0.5, j + 1), 0.24, 0.24, false);
        mb.beam(P(i + j / 2 + 1, j), P(i + j / 2 + 0.5, j + 1), 0.2, 0.2, false);
      }
    for (let i = 0; i < 20; i++)
      mb.use(C.concD, M.CONCRETE)
        .push()
        .translate(cx, 0, cz)
        .rotateY((i / 20) * TAU + 0.08)
        .box(-0.5, 0, r - 0.5, 0.5, 6.9, r + 0.7, 'xXYZ')
        .pop();
    door(mb, cx + 24.6, 0.15, cz + 24.6, 5, 5, PI / 4);
  }
  const A = [-200, 9, 106],
    B = [-200, 11, 14],
    T = [cx - 3.5, 37.5, cz + 10],
    S1 = [-122, 3, -58],
    S2 = [-122, 35, 44];
  gallery(mb, A, B, { lod });
  gallery(mb, [B[0], 13, B[2] - 3], T, { lod });
  gallery(mb, S1, S2, { lod });
  gallery(mb, [-118.5, 41.5, 50.5], [-103, 41.5, 50.5], { lod, w: 3.6 });
  const tw = (x, z, w, d, h) => {
    mb.use(C.cream, M.CORRUGATED).cbox(x, 0, z, w, h, d, 'xXzZ');
    mb.use(0xb9c6ce).cbox(x, h, z, w + 0.6, 0.5, d + 0.6, 'xXYyzZ');
    mb.use(C.blue).cbox(x, h - 3, z, w + 0.24, 1.2, d + 0.24, 'xXYyzZ');
    if (!lod) {
      mb.facade(
        x - w / 2 + 1,
        z + d / 2 + 0.07,
        x + w / 2 - 1,
        z + d / 2 + 0.07,
        h - 7.6,
        h - 4.4,
        M.WIN_INDUSTRIAL,
        2,
        3,
        C.cream,
      );
      door(mb, x, 0.15, z + d / 2, 1.1, 2.1, 0, C.deep, M.PLAIN);
    }
  };
  tw(-200, 10.5, 8, 8, 18);
  tw(-122, -61.5, 9, 9, 13);
  tw(-122.5, 48.6, 9, 10, 48.5);
  mb.use(C.cream, M.CORRUGATED).cbox(cx - 3, 34.4, cz + 7, 7, 8, 8, 'xXYzZ');
  gallery(mb, [cx + 22, 2, cz + 6], [-126, 4, -62], { lod, w: 3.4 });
}
function lng(mb, lod) {
  for (const z of [58, -12])
    for (let k = 0; k < (lod ? 3 : 12); k++) {
      const a = (k / (lod ? 3 : 12)) * TAU + 0.3,
        X = 169 + cos(a) * 26.8,
        Z = z + sin(a) * 26.8;
      if (lod) glim(mb, X, 36, Z, 2.6);
      else spark(mb, X, 36.2, Z, 0.45);
    }
  for (const [i, z] of [
    [0, 58],
    [1, -12],
  ]) {
    const x = 169,
      r = 27,
      h = 33,
      seg = lod ? 10 : 48; // pre-stressed concrete tanks
    mb.use(C.conc, M.CONCRETE).cyl(x, 0, z, r + 1.6, 1.4, seg);
    mb.use(0xeeeae0, M.CONCRETE).cyl(x, 1.4, z, r, h - 1.4, seg, { cap: false });
    mb.use(i ? 0x9fd0c4 : 0x9cc7ea).cyl(x, 20, z, r + 0.12, 6, seg, { cap: !lod, capBottom: !lod });
    mb.use(i ? 0x6fb3ae : C.deep).cyl(x, 17.6, z, r + 0.12, 1.4, seg, { cap: !lod, capBottom: !lod });
    mb.use(C.conc).cyl(x, h, z, r + 0.9, 1.6, seg, { capBottom: true });
    mb.use(0xe6ebee, M.PLAIN)
      .push()
      .translate(x, h + 1.5, z)
      .sphere(0, 0, 0, r - 0.6, seg, lod ? 3 : 8, { half: true, sy: 0.3 })
      .pop();
    if (lod) {
      mb.use(C.steel).cbox(x - 4, h + 7, z, 14, 5, 8);
      mb.cbox(x - r - 2.4, 0, z, 3.4, h + 9, 4);
      continue;
    }
    for (let k = 0; k < 4; k++)
      mb.use(C.conc, M.CONCRETE)
        .push()
        .translate(x, 0, z)
        .rotateY((k * PI) / 2 + PI / 4)
        .box(-1.6, 1.4, r - 0.6, 1.6, h, r + 1.3, 'xXYZ')
        .pop();
    {
      const p = [];
      for (let k = 0; k <= 24; k++)
        p.push([x + cos((k / 24) * TAU) * (r + 0.7), h + 1.6, z + sin((k / 24) * TAU) * (r + 0.7)]);
      rail(mb, p, C.yellow, 1.05, 3.6);
    }
    const Y = h + 11.2;
    mb.use(C.frame);
    for (const a of [-11, -5, 1])
      for (const b of [-4, 4]) mb.beam([x + a, h + 4.4, z + b], [x + a, Y, z + b], 0.34, 0.34, false);
    mb.use(0xaebbc6).box(x - 12.2, Y, z - 5, x + 2.2, Y + 0.3, z + 5, 'xXYyzZ');
    rectRail(mb, x - 12.1, z - 4.9, x + 2.1, z + 4.9, Y + 0.3);
    for (const a of [-9, -5, -1]) {
      mb.use(C.silver).cyl(x + a, h + 6, z, 0.55, Y - h - 3, 10);
      mb.use(C.blue).cyl(x + a, Y + 3, z, 0.75, 0.9, 10);
    }
    mb.use(C.yellow)
      .beam([x - 11, Y + 0.3, z + 3], [x - 11, Y + 5.5, z + 3], 0.3, 0.3)
      .beam([x - 11, Y + 5.4, z + 3], [x - 4, Y + 6.4, z + 1], 0.24, 0.3);
    curveText(mb, 'LNG', x, z, r + 0.14, 21, 4, 0.35, C.white);
    stairTower(mb, x - r - 5.6, z - 3.4, 3.2, 6.6, 0.15, Y + 0.3, 4.2);
    mb.use(C.frame).box(x - r - 2.4, Y - 0.4, z - 1, x - 12.2, Y + 0.24, z + 1, 'xXyYzZ');
    rail(mb, [
      [x - r - 2.2, Y + 0.24, z - 0.9],
      [x - 12.4, Y + 0.24, z - 0.9],
    ]);
    rail(mb, [
      [x - r - 2.2, Y + 0.24, z + 0.9],
      [x - 12.4, Y + 0.24, z + 0.9],
    ]);
    for (const [o, rr, c] of [
      [1.9, 0.4, C.silver],
      [2.9, 0.3, C.yellow],
      [3.7, 0.3, C.silver],
    ])
      pipe(
        mb,
        [
          [x - 9, Y + 2, z + o],
          [x - r - 1.6, Y + 2, z + o],
          [x - r - 1.6, 6.4, z + o],
          [131, 6.4, z + o],
        ],
        rr,
        c,
        8,
      );
  }
  // pipe rack along the east road to the boilers
  const rx = 130.5;
  for (let z = -34; z <= 92; z += lod ? 42 : 7) {
    mb.use(C.frame);
    for (const s of [-1.9, 1.9]) mb.cbox(rx + s, 0, z, lod ? 0.6 : 0.36, 8.4, lod ? 0.6 : 0.36, 'xXzZ');
    if (!lod) for (const y of [5.4, 8.1]) mb.box(rx - 2.3, y, z - 0.2, rx + 2.3, y + 0.32, z + 0.2, 'xXyYzZ');
  }
  const cs = [C.silver, C.yellow, C.silver, C.teal, C.silver, 0xe9a35f];
  if (lod) mb.use(C.silver).box(rx - 1.8, 5.8, -35, rx + 1.8, 9.2, 93, 'xXYyzZ');
  else
    for (const y of [5.72, 8.42])
      for (let i = 0; i < 5; i++) {
        const r = [0.3, 0.2, 0.36, 0.18, 0.26][(i + (y > 6 ? 2 : 0)) % 5];
        pipe(
          mb,
          [
            [rx - 1.7 + i * 0.85, y + r, -35],
            [rx - 1.7 + i * 0.85, y + r, 93],
          ],
          r,
          cs[(i + (y > 6 ? 3 : 0)) % 6],
          7,
        );
      }
  if (!lod)
    for (const x of [54.4, 108.6])
      pipe(
        mb,
        [
          [rx - 1, 9.2, 49.7 + (x > 60 ? 0.9 : 0)],
          [x, 9.2, 49.7 + (x > 60 ? 0.9 : 0)],
          [x, 12, 49.7 + (x > 60 ? 0.9 : 0)],
          [x, 12, 40],
        ],
        0.42,
        C.yellow,
        8,
      );
  // sea water vaporisers
  for (let i = 0; i < 5; i++) {
    const x = 144 + i * 11.5,
      z = 97;
    if (lod) {
      if (!i) mb.use(C.pale).box(140, 0, 92, 196, 7.5, 101, 'xXYzZ');
      break;
    }
    mb.use(C.conc, M.CONCRETE).box(x - 4.6, 0, z - 4, x + 4.6, 1.5, z + 4, 'xXYzZ');
    mb.use(C.pale, M.CORRUGATED).box(x - 4.3, 1.5, z - 3.6, x + 4.3, 7.4, z + 3.6, 'xXYz');
    mb.use(C.silver);
    for (let k = 0; k < 14; k++) mb.box(x - 4 + k * 0.6, 1.5, z + 3.6, x - 3.7 + k * 0.6, 6.6, z + 3.75, 'xXYZ');
    mb.use(C.blue).box(x - 4.6, 7.4, z - 3.9, x + 4.6, 7.8, z + 4.1, 'xXYyzZ');
    pipe(
      mb,
      [
        [x, 7, z - 3.5],
        [x, 9, z - 4.6],
        [x, 9, z - 6],
        [rx + 2 + i * 0.1, 9, z - 6],
      ].slice(0, 3),
      0.3,
      C.silver,
      7,
    );
  }
  if (!lod)
    pipe(
      mb,
      [
        [rx + 1.7, 9, 91],
        [195, 9, 91],
      ],
      0.45,
      C.silver,
      8,
    );
}
function seaFront(mb, lod, rng) {
  const Q = 1.2; // quay level; the water lies at 0.05
  if (lod) {
    mb.use(C.pale).box(0, Q, 109, 76, 9, 119, 'xXYzZ');
    mb.use(0x6d86a3).box(-176, 0.1, 113.5, -106, 5, 126, 'xXYzZ');
    mb.use(C.red).box(-152, 21, 99, -146, 24, 127, 'xXYyzZ');
    for (const x of [-154, -144]) for (const z of [108, 111]) mb.cbox(x, Q, z, 1.4, 20, 1.4);
    mb.use(C.white).cbox(-149, 24, 104, 7, 5, 6);
    mb.cbox(-113, 5, 120, 8, 5, 9);
    return;
  }
  // intake: trash racks, travelling screens, four circulating water pumps, gantry crane
  mb.use(C.conc, M.CONCRETE).box(0, 0.05, 111, 76, Q, 119.5, 'xXYZ');
  for (let i = 0; i <= 8; i++) mb.box(i * 9.4 - 0.5 + 0.4, 0.05, 119.5, i * 9.4 + 0.9, 3, 122.5, 'xXYzZ');
  for (let i = 0; i < 8; i++) {
    const x = i * 9.4 + 5.1;
    mb.use(C.dark);
    for (let k = 0; k < 13; k++)
      mb.beam([x - 3.6 + k * 0.6, 0.05, 121.8], [x - 3.6 + k * 0.6, 2.6, 120], 0.1, 0.1, false);
    mb.use(C.blue, M.METAL_PANEL).box(x - 2.6, Q, 116.2, x + 2.6, 5.6, 118.4, 'xXYzZ');
    mb.use(C.pale).box(x - 2.9, 5.6, 115.9, x + 2.9, 6, 118.7, 'xXyYzZ');
  }
  for (let i = 0; i < 4; i++) {
    const x = 9.8 + i * 18.8,
      c = [C.deep, C.teal][i & 1];
    mb.use(C.concD, M.CONCRETE).cbox(x, Q, 112.6, 5, 0.6, 3.4);
    mb.use(c)
      .cyl(x, Q + 0.6, 112.6, 1.3, 1.6, 14)
      .cyl(x, Q + 2.2, 112.6, 0.95, 2.8, 14)
      .cyl(x, Q + 5, 112.6, 1.15, 0.5, 14, { r1: 0.7, capBottom: true });
    pipe(
      mb,
      [
        [x, 2.6, 111.6],
        [x, 2.6, 109],
        [x, 0.6, 109],
      ],
      0.95,
      C.teal,
      12,
    );
  }
  for (const x of [28, 40]) {
    mb.use(C.yellow);
    for (const z of [110.4, 119]) mb.beam([x, Q, z], [x + (x < 30 ? 1 : -1), 12, z], 0.6, 0.6, false);
    mb.box(x - 1.2, 1.2, 109.9, x + 1.2, 1.9, 110.9, 'xXYzZ').box(x - 1.2, 1.2, 118.5, x + 1.2, 1.9, 119.4, 'xXYzZ');
  }
  mb.box(28.4, 12, 109.4, 39.6, 13.3, 120.4, 'xXYyzZ');
  mb.use(C.dark).cbox(34, 13.3, 114, 4, 1.6, 3);
  mb.beam([34, 6, 114], [34, 12, 114], 0.12, 0.12, false);
  rectRail(mb, 28.6, 109.6, 39.4, 120.2, 13.3);
  block(mb, 80, 107.6, 104, 110.8, Q, Q + 4, { hex: C.pale, fac: M.WIN_SMALL, bay: 3, fh: 4, ph: 0.5 }); // chlorination house
  rail(
    mb,
    [
      [80, Q, 110.95],
      [104, Q, 110.95],
    ].map((p) => [p[0], p[1], 111.2 - 0.3]),
    C.white,
  );
  rail(
    mb,
    [
      [-104, Q, 110.8],
      [-2, Q, 110.8],
      [-2, Q, 110.8],
    ].slice(0, 2),
    C.white,
  );
  // coal barge and unloader
  const hull = [
    [-177, 119.6],
    [-173, 114.2],
    [-168, 113.2],
    [-108, 113.2],
    [-105, 115],
    [-105, 124.4],
    [-108, 126.2],
    [-168, 126.2],
    [-173, 125],
  ];
  mb.prism(hull, 0.05, 1.1, { top: false, sideHex: 0xb0584a });
  mb.prism(hull, 1.1, 3.4, { sideHex: 0x4f6f95, topHex: 0xa8b6ad });
  mb.use(0x8f9ea8, M.PLAIN);
  for (let i = 0; i < 4; i++) {
    const a = -166 + i * 11.6;
    mb.use(0xb9c3c6).box(a, 3.4, 115, a + 10.4, 4.9, 124.4, 'xXzZ');
    mb.use(0x4a5563, M.SOIL).box(a, 4.4, 115, a + 10.4, 4.4, 124.4, 'Y');
  }
  mb.use(C.white).box(-117, 3.4, 114.8, -108.5, 9.4, 124.6, 'xXzZ');
  mb.facade(-117.06, 115.5, -117.06, 124, 6.6, 8.9, M.WIN_RIBBON, 2, 2.3, C.white);
  mb.use(C.blue).box(-117.6, 9.4, 114.2, -108, 9.8, 125.2, 'xXYyzZ');
  mb.use(C.red).cyl(-111.5, 9.8, 119.7, 1.1, 3.4, 12);
  mb.use(C.steel).beam([-115, 9.8, 119.7], [-115, 15, 119.7], 0.16, 0.16);
  rail(
    mb,
    [
      [-116, 3.4, 113.6],
      [-107.5, 3.4, 113.6],
    ],
    C.white,
  );
  const ux = -149;
  mb.use(C.red);
  for (const s of [-5, 5]) {
    for (const z of [104.4 + 3.4, 110.4]) mb.beam([ux + s, Q + 1, z], [ux + s * 0.8, 21, z], 0.8, 0.8, false);
    mb.box(ux + s - 1.6, Q, 107.2, ux + s + 1.6, Q + 1, 111, 'xXYyzZ');
    mb.beam([ux + s * 0.98, 4, 107.8], [ux + s * 0.82, 20, 110.4], 0.4, 0.4, false);
  }
  mb.box(ux - 5, 21, 105, ux + 5, 22.4, 112, 'xXYyzZ');
  for (const s of [-2.2, 2.2]) {
    mb.beam([ux + s, 23.4, 98], [ux + s, 23.4, 127], 0.7, 1.5);
    mb.beam([ux + s, 24, 126], [ux + s * 0.4, 34, 109], 0.24, 0.24, false);
    mb.beam([ux + s, 24, 98.4], [ux + s * 0.4, 34, 109], 0.24, 0.24, false);
    mb.beam([ux + s, 22.4, 109], [ux + s * 0.4, 34.4, 109], 0.6, 0.6);
  }
  mb.use(C.white, M.METAL_PANEL).box(ux - 3.6, 24.2, 101, ux + 3.6, 28.4, 107, 'xXYzZ');
  mb.use(0x8db8d8, M.GLASS).box(ux + 2.8, 19.6, 113.4, ux + 4.6, 21.8, 115.4, 'xXyzZ');
  mb.use(C.white).box(ux + 2.7, 21.8, 113.3, ux + 4.7, 22.6, 115.5, 'xXyYzZ');
  mb.use(C.dark).beam([ux, 9, 119], [ux, 23, 119], 0.16, 0.16, false).cbox(ux, 6.6, 119, 3.4, 2.4, 2.2, 'xXyYzZ');
  mb.use(C.cream, M.CORRUGATED).box(ux - 3.4, 9, 103, ux + 3.4, 14.6, 106.6, 'xXYyzZ');
  gallery(mb, [ux - 3.2, 9.4, 104.9], [-196, 9.4, 104.9], { w: 3 });
  for (let x = -196; x < 110; x += 9) {
    mb.use(0x59636f).cbox(x, Q, 110.1, 0.5, 0.55, 0.5);
    if (x < 0 || x > 78) mb.use(0x4a5563).cbox(x + 4, 0.3, 111.15, 0.5, 0.9, 0.3, 'xXYyZ');
  }
  // flood wall with a double-leaf water gate on the sea side
  for (const x of [108, 124]) mb.use(C.conc, M.CONCRETE).cbox(x, 0.1, 128.4, 2.6, 9, 3, 'xXYzZ');
  void rng;
}
function offices(mb, lod, rng) {
  const N = -1; // north-east corner: control and office building, visitor centre
  block(mb, 144, -72, 196, -58, 0, 17.2, { lod, hex: 0xf1ece0, fac: M.WIN_RIBBON, bay: 4, fh: 4.2 });
  block(mb, 150, -58, 176, -50, 0, 8.6, { lod, hex: 0xbfd9ea, fac: M.CURTAIN_GRID, bay: 2.6, fh: 4.2 });
  if (!lod) {
    mb.use(C.blue).box(143.8, 16.2, -72.2, 196.2, 17, -57.8, 'xXYyzZ');
    block(mb, 146, -69, 156, -61, 17.2, 21, { hex: C.white, fac: M.LOUVER, bay: 3, fh: 3.6 });
    mb.use(C.steel).cyl(151, 21, -65, 0.15, 9, 6);
    for (let i = 0; i < 6; i++) mb.use(0xdfe6ea, M.METAL_PANEL).cbox(162 + i * 5, 17.2, -65, 3.2, 1.7, 2.4);
    mb.use(C.white).box(184, 0.15, -77, 192, 0.45, -72, 'xXYz').box(183, 3.6, -78, 193, 4, -72, 'xXYyz');
    for (const x of [184, 192]) mb.cbox(x, 0.45, -77.4, 0.35, 3.15, 0.35, 'xXzZ');
    door(mb, 188, 0.45, -72, 3.4, 2.6, PI, 0x8db8d8, M.GLASS);
    letters(mb, '滨见 HAMAMI', 178, 17.9, -72.05, 2.2, PI, C.deep);
    mb.use(C.frame).box(169, 17.2, -71.9, 187, 17.9, -71.7, 'xXYzZ');
  }
  // workshops, water treatment and stores along the north road
  const sheds = [
    [-96, -124, -60, -102, 11, 0xdfe8ec, C.blue],
    [-52, -122, -22, -104, 9, C.cream, 0x9dbfa2],
    [66, -124, 104, -100, 12, 0xe9e2d2, 0xa9c4d8],
  ];
  for (const [a, c, b, d, h, hex, rf] of sheds) {
    mb.use(hex, M.CORRUGATED).box(a, 0, c, b, h, d, 'xXzZ');
    mb.use(rf, M.ROOF_METAL).gable(a, c, b, d, h, 2.6, { over: 0.7, th: 0.25, gableHex: hex, gableMat: M.CORRUGATED });
    if (lod) continue;
    mb.facade(a + 1, d + 0.07, b - 1, d + 0.07, h - 3.4, h - 1.2, M.WIN_INDUSTRIAL, 3, 2.2, hex);
    for (let x = a + 5; x < b - 4; x += 9) door(mb, x, 0.15, d, 4.4, 4.6, 0);
    door(mb, b - 2.4, 0.15, d, 1, 2.1, 0, C.deep, M.PLAIN);
    for (let x = a + 6; x < b; x += 10)
      mb.use(C.silver)
        .cyl(x, h + 2.4, (c + d) / 2, 0.7, 1.6, 8)
        .cyl(x, h + 4, (c + d) / 2, 1.1, 0.5, 8, { r1: 0.3, capBottom: true });
  }
  for (const [x, z, r, h, c] of [
    [-10, -112, 7, 11, C.blue],
    [7, -112, 7, 11, C.blue],
    [22, -108, 5, 9, C.teal],
    [22, -120, 5, 9, C.teal],
    [40, -113, 9, 13, 0xe9a35f],
  ])
    tank(mb, x, z, r, h, { lod, band: c, roof: 'cone', a0: rng.f(0, 6), seg: lod ? 8 : undefined });
  if (!lod) {
    mb.use(C.conc, M.CONCRETE);
    for (const [a, c, b, d] of [
      [29, -125, 52, -124.6],
      [29, -101.4, 52, -101],
      [28.8, -124.6, 29.2, -101.4],
      [51.8, -124.6, 52.2, -101.4],
    ])
      mb.box(a, 0, c, b, 1.6, d, 'xXYzZ');
    for (const x of [-10, 7, 22]) {
      pump(mb, x, -100.5, 0, 1, C.deep);
      pipe(
        mb,
        [
          [x - 0.7, 1.4, -100.5],
          [x - 0.7, 3, -100.5],
          [x - 0.7, 3, -94.4],
        ],
        0.2,
        C.teal,
      );
    }
    pipe(
      mb,
      [
        [-20, 3, -94],
        [60, 3, -94],
      ],
      0.26,
      C.teal,
      8,
    );
    for (let x = -18; x < 60; x += 6) mb.use(C.frame).cbox(x, 0.15, -94, 0.25, 2.6, 0.25);
  }
  void N;
}
function yards(mb, T) {
  clutter(mb, -172, -34, -132, -8, T);
  clutter(mb, -200, 10, -140, 22, T, { fill: 0.5 });
  clutter(mb, -104, -122, -98, -101, T);
  clutter(mb, 52.5, -124, 65.5, -100, T, { step: 6.4 });
  clutter(mb, -21, -124, -17.6, -103, T, { step: 3.4, fill: 0.4 });
  for (let i = 0; i < 4; i++) {
    // foot of every stack: door, stairs, cabinets, bollards; stairs and piping at the precipitators
    const x = U[i];
    door(mb, x + 8.38, 0.15, ZS, 1.1, 2.2, PI / 2, C.deep, M.PLAIN);
    for (let k = 0; k < 5; k++) mb.use(C.yellow).cyl(x + 11, 0.15, ZS - 4 + k * 2, 0.09, 0.9, 6);
    mb.use(0xc3cfd6, M.METAL_PANEL).box(x + 9.4, 0.15, ZS + 3, x + 10.6, 2.2, ZS + 6);
    stairTower(mb, x + 15.6, -26, 2.8, 6, 0.15, 24, 4);
    if (i) clutter(mb, x - 32, -50, x - 20, -36, T, { step: 6.5, fill: 0.8 });
    mb.use(C.white).box(x - 1.6, 5.4, ZS - 8.62, x + 1.6, 8.4, ZS - 8.45, 'xXyYz');
    letters(mb, String(i + 1), x, 5.8, ZS - 8.62, 2.2, PI, C.red);
    pipe(
      mb,
      [
        [x - 15.8, 7.6, 0.5],
        [x - 15.8, 7.6, -33],
        [x - 15.8, 0.1, -33],
      ],
      0.26,
      C.teal,
      7,
    );
    pipe(
      mb,
      [
        [x - 16.5, 7.6, 0.5],
        [x - 16.5, 7.6, -32],
        [x - 16.5, 0.1, -32],
      ],
      0.18,
      C.yellow,
      6,
    );
    safety(mb, x + 3, 1.6, 89.32, 1.1, 0);
  }
  // ponds with rails, dozer shed; outfall pit with gates and a stop log rack
  rectRail(mb, -196.4, -34.4, -175.6, -21.6, 0.15, C.white);
  rectRail(mb, -196.4, -19.4, -175.6, -6.6, 0.15, C.white);
  for (const z of [-28, -13]) {
    mb.use(C.steel).beam([-196, 0.5, z], [-176, 0.5, z], 0.9, 0.14);
    mb.use(C.blue).cbox(-186, 0.57, z, 1.2, 1.3, 1.2);
  }
  rectRail(mb, 149.4, 111.9, 188.6, 126.6, 1.2, C.white);
  for (let i = 0; i < 4; i++) {
    const x = 156 + i * 8.6;
    mb.use(C.conc, M.CONCRETE).box(x - 0.5, 0.02, 118, x + 0.5, 4.6, 121, 'xXYzZ');
    if (i < 3) {
      mb.use(C.blue).box(x + 0.5, 1.6, 119.2, x + 8.1, 4, 119.6, 'xyYzZ');
      mb.use(C.steel).box(x + 0.5, 4.2, 118.4, x + 8.1, 4.45, 120.6, 'yYzZ');
      mb.use(C.yellow)
        .cyl(x + 4.3, 4.45, 119.5, 0.22, 1.5, 8)
        .cbox(x + 4.3, 5.5, 119.5, 0.9, 0.5, 0.6);
    }
  }
  mb.use(C.frame);
  for (const x of [190.2, 193]) mb.cbox(x, 1.2, 118, 0.3, 3, 8, 'xXYzZ');
  for (let i = 0; i < 7; i++)
    mb.use(i & 1 ? C.yellow : C.deep).box(145, 1.35 + i * 0.36, 112, 147.6, 1.65 + i * 0.36, 121, 'xXyYzZ');
  mb.use(C.white)
    .cyl(204, 1.2, 126.5, 0.7, 5.4, 12, { r1: 0.5 })
    .use(C.red)
    .cyl(204, 6.6, 126.5, 0.9, 0.3, 12, { capBottom: true });
  spark(mb, 204, 6.92, 126.5, 0.7, 0x7fffb0);
}
function build(mb, lod, rng, { out }) {
  prepare(mb);
  const W = 420,
    D = 260,
    A = [C.asphalt, M.ASPHALT],
    P = [0xcdd3d5, M.CONCRETE],
    G = [C.grass, M.GRASS],
    y = 0.15,
    R = [[-210, -130, 210, 130, y, ...P]],
    add = (a, b, c, d, h, m) => R.push([a, b, c, d, h, ...m]);
  add(-210, -130, 210, -125.5, y, G);
  add(-210, -130, -204.5, 104, y, G);
  add(204, -130, 210, 104, y, G);
  add(134, -126, 210, -84, y, G);
  add(136, -80, 210, -45, y, G);
  add(-112, -99, 112, -93, y, G);
  add(134, -44, 136, 94, y, G);
  add(-202, 24, -130, 98, y, [C.gravel, M.GRAVEL]);
  add(-106, -78, 112, -40, y, [C.gravel, M.GRAVEL]);
  add(-204, -91, 204, -83, 0, A);
  add(-114, -91, -107, 106, 0, A);
  add(118, -130, 126, 106, 0, A);
  add(-204, 99.5, 204, 106, 0, A);
  add(140, -109, 196, -91, 0, A);
  add(180, -83, 192, -77.5, 0, A);
  add(-90, -103, -66, -91, 0, A);
  add(-48, -105, -26, -91, 0, A);
  add(70, -101, 100, -91, 0, A);
  add(-210, 107, 210, 130, 1.2, [C.conc, M.CONCRETE]);
  add(-203, 111, 108, 128.4, 0.05, [C.water, M.WATER_STILL]);
  add(-114, 106, -107, 107, 0.6, [C.conc, M.CONCRETE]);
  add(60, 106, 66, 107, 0.6, [C.conc, M.CONCRETE]);
  add(-196, -34, -176, -22, 0.02, [0x7fc3e6, M.WATER_STILL]);
  add(-196, -19, -176, -7, 0.02, [0x7fc3e6, M.WATER_STILL]);
  add(-204, 0, -136, 8, y, G);
  add(150, 112.5, 188, 126, 0.05, [C.water, M.WATER_STILL]);
  add(116, 109, 142, 127, 1.2, G);
  add(194, 109, 206, 127, 1.2, G);
  add(128.6, -34, 132.4, 92, y, [C.gravel, M.GRAVEL]);
  ground(mb, W, D, R, lod);
  for (let i = 0; i < 4; i++) {
    stack(mb, U[i], ZS, lod);
    gasPath(mb, U[i], lod, i < 2);
    (i < 2 ? coalBoiler : gasBoiler)(mb, U[i], i + 1, lod);
  }
  turbineHall(mb, lod);
  transformerBay(mb, lod);
  switchyard(mb, lod);
  coalYard(mb, lod);
  lng(mb, lod);
  seaFront(mb, lod, rng.fork('sea'));
  offices(mb, lod, rng.fork('off'));
  // sea wall, fences, planting
  mb.use(C.conc, M.CONCRETE).box(-209.6, 1.2, 128.9, 209.6, 2.5, 129.5, 'xXYzZ');
  for (const [a, b, c, d] of [
    [-209, -129.4, 115, -129.4],
    [129, -129.4, 209, -129.4],
    [-209.4, -129, -209.4, 106],
    [209.4, -129, 209.4, 106],
  ])
    fence(mb, a, b, c, d, y, lod);
  const T = rng.fork('trees'),
    row = (x0, z0, x1, z1, s, k, h0, h1, Y = y) => {
      const n = round(hypot(x1 - x0, z1 - z0) / (lod ? s * 6 : s));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const xx = x0 + (x1 - x0) * t + T.f(-0.6, 0.6),
          zz = z0 + (z1 - z0) * t + T.f(-0.5, 0.5),
          h = T.f(h0, h1),
          kk = T.chance(0.25) ? 'round' : k;
        lod ? farTree(mb, xx, Y, zz, h * 1.35, kk) : gardenTree(mb, xx, Y, zz, h, T, 0, kk);
      }
    };
  row(-204, -126, 112, -126, 8.5, 'round', 6, 8);
  row(-205.8, -116, -205.8, 100, 9, 'pine', 7, 9);
  row(205.8, -120, 205.8, 100, 9, 'pine', 7, 9);
  row(140, -115, 200, -115, 9, 'sakura', 6, 8);
  row(144, -47.5, 200, -47.5, 8, 'sakura', 6, 8);
  row(118, 111.5, 140, 125, 7, 'pine', 6, 9, 1.2);
  for (const [a, b] of [
    [-117, -40],
    [-117, 8],
    [-48, -42],
    [60, -42],
    [128, -46],
    [138, 22],
    [206, 24],
    [-180, -38],
    [-128, 104.8],
    [66, 109],
  ])
    mast(mb, a, b, 30, lod, 0.1);
  if (lod) return;
  row(200, 111, 200, 125, 6.5, 'pine', 6, 9, 1.2);
  row(122, 125, 140, 112, 8, 'round', 4, 6, 1.2);
  row(-202, 4, -138, 4, 8, 'sakura', 5, 7);
  yards(mb, T.fork('yard'));
  row(-104, -96, 60, -96, 11, 'round', 5, 6.5);
  row(140, -123, 200, -121, 10, 'round', 7, 10);
  for (let i = 0; i < 26; i++) shrub(mb, 141 + i * 2.3, y, -76.6 + (i % 2), T.f(0.5, 0.8), T);
  hedge(mb, 137, -84.6, 178, -84.6, y);
  hedge(mb, 137, -110.4, 200, -110.4, y);
  // gate house, sliding gate, sign
  block(mb, 128, -126, 133.4, -118, 0.15, 3.8, { hex: C.white, fac: M.WIN_RIBBON, bay: 2, fh: 3.4, ph: 0.4 });
  mb.use(C.blue).box(116, 5.4, -124, 134.4, 5.9, -119, 'xXYyzZ');
  for (const x of [117, 127.2]) mb.cbox(x, 0.1, -121.5, 0.5, 5.3, 0.5, 'xXzZ');
  mb.use(C.yellow).beam([118.4, 1, -127], [125.4, 1, -127], 0.12, 0.18);
  mb.cbox(118, 0, -127, 0.5, 1.3, 0.5);
  mb.use(0xe7e3d8, M.STONE).box(134.5, 0.15, -128.2, 146, 2.7, -127.4, 'xXYzZ');
  letters(mb, '滨见 HAMAMI', 140.2, 0.9, -128.25, 1.1, PI, C.deep);
  // road paint
  for (const [z, a, b] of [
    [-87, -202, 116],
    [-87, 128, 202],
    [102.8, -202, 202],
  ])
    for (let x = a; x < b; x += 10) if (abs(x + 110) > 8 && abs(x - 122) > 9) paint(mb, x, z - 0.07, x + 5, z + 0.07);
  for (const [x, a, b] of [
    [-110.5, -80, 96],
    [122, -80, 96],
    [122, -128, -94],
  ])
    for (let z = a; z < b; z += 10) paint(mb, x - 0.07, z, x + 0.07, z + 5);
  for (let i = 0; i <= 20; i++) {
    paint(mb, 142 + i * 2.6, -108.4, 142.12 + i * 2.6, -103.4);
    if (i < 20 && T.chance(0.7))
      out.inst(
        T.pick(['car_kei', 'car_compact', 'car_sedan', 'car_wagon', 'van_delivery']),
        143.4 + i * 2.6,
        0,
        -106,
        T.chance(0.5) ? PI : 0,
        1,
        T.uint() % 1000,
      );
  }
  out.inst('truck_tanker', -30, 0, -96, 0, 1, 3);
  out.inst('truck_box', 84, 0, -95, PI, 1, 4);
  out.inst('truck_dump', -112, 0, -20, PI, 1, 5);
  out.inst('truck_kei', 123.8, 0, 20, PI, 1, 6);
  out.inst('van_delivery', 120.2, 0, 70, 0, 1, 7);
  for (let i = 0; i < 3; i++) out.inst('vending_machine', 178.6 + i * 1.2, 0.15, -73, PI, 1, i);
  for (let i = 0; i < 10; i++) out.inst('bicycle_parked', 160 + i * 0.7, 0.15, -74, 0, 1, i);
  for (let x = -190; x < 200; x += 28) {
    if (abs(x + 110) > 8 && abs(x - 122) > 8) lamp(mb, x, -82, 9, PI);
    lamp(mb, x + 9, 98.9 + 7.9 - 0.7, 8, PI, 0.1);
  }
  for (let z = -66; z < 96; z += 27) {
    lamp(mb, 127, z, 9, -PI / 2);
    lamp(mb, -106.2, z, 9, -PI / 2);
  }
  for (let x = -100; x < 114; x += 8) spark(mb, x, 5.7, 89.6, 0.3);
  for (let z = 14; z < 100; z += 9) spark(mb, -197.7, 13, z, 0.24);
  out.block({ x: 6, z: 72, yaw: 0, w: 218, d: 34, y0: 0, y1: 29 });
  for (const x of U) out.block({ x, z: 24, yaw: 0, w: 44, d: 44, y0: 0, y1: 60 });
  for (const z of [58, -12]) out.block({ x: 169, z, yaw: 0, w: 50, d: 50, y0: 0, y1: 33 });
  out.block({ x: -166, z: -78, yaw: 0, w: 60, d: 60, y0: 0, y1: 30 });
}
export default { build };
