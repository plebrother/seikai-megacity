// 绫川竞马场 Ayakawa Racecourse: left-handed oval with a 30 m turf course and a dirt course inside it, a 410 m grandstand with a
// cantilever roof, paddock and gate square behind it, giant screen, infield garden with ponds and a horseshoe of flowers, stable village.
// Local frame: the grandstand is on the +z side and looks north over the track (-z); town entrance at the front edge (+z).
import { M } from '../../core/matids.js';
import { Rng } from '../../core/rng.js';
import { triangulate } from '../../core/geo.js';
import { shrub, hedge } from '../../core/plantkit.js';
import {
  flat,
  ring,
  path,
  curve2,
  sweep,
  rect,
  person,
  lampPost,
  bench,
  parasol,
  railing,
  letters,
  steps,
  basin,
  bars,
  stick,
} from './ferris_park.js';

const TAU = Math.PI * 2,
  PI = Math.PI,
  { sin, cos, hypot, max, min, abs, floor, round } = Math,
  lerp = (a, b, t) => a + (b - a) * t;
// ------------------------------------------------------------------------------------------------ oval
const CX = -95,
  CZ = -72,
  LS = 300,
  R_OUT = 222,
  R_TURF = 192,
  R_DIRT = 187,
  R_IN = 163,
  J_OUT = 156,
  J_IN = 143; // half length of the straights, radii of the rails
/** Points of the oval running left-handed: base point on the spine and outward normal. The home straight (+z side) runs towards +x. */
const oval = (arc, st) => {
  const o = [];
  for (let i = 0; i < st; i++) o.push([lerp(-LS, LS, i / st), 0, 1]);
  for (let i = 0; i < arc; i++) {
    const a = (i / arc) * PI;
    o.push([LS, sin(a), cos(a)]);
  }
  for (let i = 0; i < st; i++) o.push([lerp(LS, -LS, i / st), 0, -1]);
  for (let i = 0; i < arc; i++) {
    const a = (i / arc) * PI;
    o.push([-LS, -sin(a), -cos(a)]);
  }
  o.push(o[0].slice());
  return o;
};
const at = (q, r) => [CX + q[0] + q[1] * r, CZ + q[2] * r];
const frames = (O, r, y = 0) =>
  O.map((q) => {
    const p = at(q, r);
    return { p: [p[0], y, p[1]], s: [q[1], 0, q[2]], u: [0, 1, 0] };
  });
const strip = (mb, O, r0, r1, y, col) => {
  for (let i = 0; i < O.length - 1; i++) {
    if (col) mb.use(col(i), M.GRASS);
    flat(mb, at(O[i], r0), at(O[i + 1], r0), at(O[i + 1], r1), at(O[i], r1), y);
  }
};
/** Distance from the spine, i.e. the radius a point has on the oval. */
const rad = (x, z) => hypot(max(0, abs(x - CX) - LS), z - CZ);
function track(mb, lod, r) {
  const O = lod ? oval(12, 6) : oval(36, 30),
    y = lod ? 0.15 : 0.06;
  mb.setSeed(2);
  strip(mb, O, R_TURF, R_OUT, y, (i) => (i % 2 && !lod ? 0x93c968 : 0xa9d880));
  strip(mb, O, J_IN, J_OUT, y, (i) => (i % 2 && !lod ? 0x9ccf70 : 0xaed988));
  mb.use(0xdcc3a0, M.SAND);
  strip(mb, O, R_IN, R_DIRT, y);
  mb.use(0xdfd6c6, M.PAVING);
  for (let i = 0; i < O.length - 1; i++)
    if (O[i][2] < 0.75)
      flat(mb, at(O[i], R_OUT + 2.4), at(O[i + 1], R_OUT + 2.4), at(O[i + 1], R_OUT + 5.6), at(O[i], R_OUT + 5.6), y);
  if (lod) {
    mb.use(0xf8f6f0);
    strip(mb, O, R_OUT, R_OUT + 1.6, 0.3);
    strip(mb, O, R_DIRT + 1.2, R_TURF - 1.2, 0.3);
    strip(mb, O, R_IN - 2.4, R_IN - 0.8, 0.3);
    return;
  }
  // running rails: posts leaning outwards below a rounded top bar
  const F = oval(48, 30),
    P = oval(72, 62);
  for (const [q, e] of [
    [R_OUT + 0.6, 1],
    [R_TURF - 0.6, -1],
    [R_DIRT + 0.6, 1],
    [R_IN - 0.6, -1],
  ]) {
    mb.setSeed(3).use(0xfaf9f5, M.PLAIN);
    sweep(mb, frames(F, q, 1.05), [
      [-0.09, 0],
      [0.09, 0],
      [0.07, 0.13],
      [-0.07, 0.13],
    ]);
    for (let i = 0; i < P.length - 1; i++) {
      const a = at(P[i], q + e * 0.32),
        b = at(P[i], q);
      stick(mb, [a[0], 0, a[1]], [b[0], 1.06, b[1]], 0.1);
    }
  }
  for (const q of [J_OUT + 0.8, J_IN - 0.8]) {
    mb.use(0x5ba35a, M.LEAVES);
    sweep(
      mb,
      frames(F, q, 0),
      [
        [0.4, 0],
        [0.4, 0.55],
        [-0.4, 0.55],
        [-0.4, 0],
      ],
      true,
    );
  }
  // obstacle course: brush fences with white wings, one water jump
  for (const [x, s] of [
    [-300, 1],
    [-190, 1],
    [180, 1],
    [270, 1],
    [200, -1],
    [60, -1],
    [-90, -1],
    [-230, -1],
  ]) {
    const X = CX + x,
      z = (k) => CZ + s * k;
    mb.setSeed(5)
      .use(0x4f9a5f, M.LEAVES)
      .box(X - 0.9, 0.06, z(J_IN + 0.6), X + 0.9, 1.35, z(J_OUT - 0.6));
    mb.use(0xc98f5e, M.WOOD)
      .box(X - 1.15, 0.06, z(J_IN + 0.7), X - 0.93, 0.62, z(J_OUT - 0.7), 'xYzZ')
      .box(X + 0.93, 0.06, z(J_IN + 0.7), X + 1.15, 0.62, z(J_OUT - 0.7), 'XYzZ');
    mb.use(0xffffff);
    for (const k of [J_IN - 0.1, J_OUT + 0.1]) mb.beam([X - 3, 1.2, z(k)], [X + 3, 1.6, z(k)], 0.1, 0.5);
  }
  // furlong poles every 200 m back from the finish, chequered post and line, white distance boards
  const FIN = 95;
  mb.use(0xffffff)
    .box(FIN - 0.15, 0.1, CZ + R_IN + 0.5, FIN + 0.15, 0.1, CZ + R_DIRT - 0.3, 'Y')
    .box(FIN - 0.15, 0.1, CZ + R_TURF + 0.3, FIN + 0.15, 0.1, CZ + R_OUT - 0.3, 'Y');
  for (const z of [CZ + R_OUT + 1.8, CZ + R_TURF - 2.4]) {
    mb.use(0xe8483f)
      .cyl(FIN, 0, z, 0.22, 7.2, 10)
      .use(0xffffff)
      .cyl(FIN, 2, z, 0.25, 1, 10)
      .cyl(FIN, 4, z, 0.25, 1, 10);
    mb.use(0xf2c14e)
      .push()
      .translate(FIN, 8.4, z)
      .rotateZ(PI / 2)
      .cyl(0, -0.2, 0, 1.5, 0.4, 24, { capBottom: true })
      .use(0xffffff)
      .cyl(0, 0.2, 0, 1.1, 0.05, 20)
      .cyl(0, -0.25, 0, 1.1, 0.05, 20, { cap: false, capBottom: true })
      .pop();
  }
  for (let k = 1; k <= 11; k++) {
    let d = k * 200,
      p;
    const h = LS * 2;
    const s = FIN - CX + LS - d;
    if (s >= 0) p = [CX - LS + s, CZ + R_TURF - 2.4];
    else {
      const q = -s,
        A = PI * (R_TURF - 2.4);
      if (q < A) {
        const a = q / (R_TURF - 2.4);
        p = [CX - LS - sin(a) * (R_TURF - 2.4), CZ + cos(a) * (R_TURF - 2.4)];
      } else if (q < A + h) p = [CX - LS + (q - A), CZ - R_TURF + 2.4];
      else {
        const a = (q - A - h) / (R_TURF - 2.4);
        if (a > PI) break;
        p = [CX + LS + sin(a) * (R_TURF - 2.4), CZ - cos(a) * (R_TURF - 2.4)];
      }
    }
    for (let i = 0; i < 5; i++)
      mb.use(i % 2 ? 0xffffff : k % 2 ? 0xe8483f : 0x2f6fc8).cyl(p[0], i * 0.9, p[1], 0.16, 0.9, 8, { cap: i === 4 });
    mb.use(0xffffff).cbox(p[0], 4.6, p[1], 1.1, 1.1, 0.16, 'xXyYzZ');
  }
  // patrol towers at the bends
  for (const [x, z] of [
    [-630, -110],
    [-560, 88],
    [380, 96],
    [425, -200],
    [-300, -302],
  ]) {
    mb.setSeed(r.i(0, 255)).use(0xf4f1ea, M.METAL_PANEL);
    const L = [];
    for (const a of [-1.3, 1.3])
      for (const b of [-1.3, 1.3])
        L.push([
          [x + a * 1.4, 0, z + b * 1.4],
          [x + a, 10, z + b],
        ]);
    for (let i = 0; i < 4; i++)
      for (const s of [-1.35, 1.35])
        L.push(
          [
            [x - s, i * 2.4, z + s],
            [x + s, i * 2.4 + 2.4, z + s],
          ],
          [
            [x + s, i * 2.4, z - s],
            [x + s, i * 2.4 + 2.4, z + s],
          ],
        );
    bars(mb, L, 0.14);
    mb.box(x - 1.9, 10, z - 1.9, x + 1.9, 10.25, z + 1.9, 'xXyYzZ');
    mb.facadeBox(x - 1.5, z - 1.5, x + 1.5, z + 1.5, 10.25, 12.7, M.STORE_GLASS, 1.5, 2.45, 0xe9eef2);
    mb.use(0x2f8f6a, M.ROOF_METAL).hip(x - 1.5, z - 1.5, x + 1.5, z + 1.5, 12.7, 1, { over: 0.5 });
    railing(
      mb,
      [
        [x - 1.85, z - 1.85],
        [x + 1.85, z - 1.85],
        [x + 1.85, z + 1.85],
        [x - 1.85, z + 1.85],
        [x - 1.85, z - 1.85],
      ],
      10.25,
      1,
      0xffffff,
      { step: 1.9 },
    );
  }
}
const COAT = [0x8a5236, 0x6b3f2c, 0xa9683f, 0x4a3a3a, 0xc9c2bc, 0x7a4630],
  SILK = [0xe8483f, 0x2f6fc8, 0xf7c948, 0x5fb06a, 0xf28fa8, 0xffffff, 0x9a7be8, 0xf2a03c];
/** Tapered round limb between two points. */
function limb(mb, a, b, ra, rb, n = 4) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    l = hypot(...d) || 1,
    t = d.map((v) => v / l),
    s = abs(t[0]) > 0.9 ? [0, 0, 1] : [1, 0, 0],
    k = s[0] * t[0] + s[1] * t[1] + s[2] * t[2],
    e = s.map((v, i) => v - t[i] * k),
    el = hypot(...e),
    u = e.map((v) => v / el),
    w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]],
    o = mb.nv;
  for (let i = 0; i <= n; i++) {
    const q = (i / n) * TAU,
      N = u.map((v, m) => v * cos(q) + w[m] * sin(q));
    mb.v(a[0] + N[0] * ra, a[1] + N[1] * ra, a[2] + N[2] * ra, ...N);
    mb.v(b[0] + N[0] * rb, b[1] + N[1] * rb, b[2] + N[2] * rb, ...N);
  }
  for (let i = 0; i < n; i++) {
    const q = o + i * 2;
    mb.i3(q, q + 2, q + 1);
    mb.i3(q + 2, q + 3, q + 1);
  }
}
/** Horse facing +z, gait 0 standing .. 1 full gallop with a stride phase. rider: silk colour or 0. About 330 triangles with rider. */
function horse(
  mb,
  x,
  y,
  z,
  yaw,
  r,
  { gait = 0, rider = 0, coat = r.pick(COAT), mat = M.PLAIN, k = 1, ph = r.f(0, TAU) } = {},
) {
  mb.push().translate(x, y, z).rotateY(yaw).scale(k).setSeed(r.i(0, 255));
  const up = gait * 0.12 * sin(ph),
    H = 1.18 + up,
    dk = mat === M.PLAIN ? (coat === 0xc9c2bc ? 0x8f8a88 : 0x3f3238) : coat;
  mb.use(coat, mat)
    .push()
    .translate(0, H + 0.12, 0)
    .scale(0.29, 0.33, 0.9)
    .sphere(0, 0, 0, 1, 8, 6)
    .pop();
  const nk = [0, H + lerp(0.85, 0.52, gait), lerp(1.05, 1.36, gait)],
    ns = [0, nk[1] - lerp(0.36, 0.2, gait), nk[2] + lerp(0.42, 0.52, gait)];
  limb(mb, [0, H + 0.16, 0.55], nk, 0.26, 0.13, 6);
  limb(mb, [0, nk[1] + 0.08, nk[2] - 0.08], ns, 0.15, 0.08, 6);
  mb.cbox(0, ns[1] - 0.09, ns[2] - 0.02, 0.13, 0.17, 0.1, 'xXyYZ');
  for (const e of [-0.07, 0.07])
    mb.tri(
      [e - 0.04, nk[1] + 0.18, nk[2] - 0.05],
      [e + 0.04, nk[1] + 0.18, nk[2] - 0.05],
      [e, nk[1] + 0.36, nk[2] - 0.06],
    ).tri(
      [e + 0.04, nk[1] + 0.18, nk[2] - 0.05],
      [e - 0.04, nk[1] + 0.18, nk[2] - 0.05],
      [e, nk[1] + 0.36, nk[2] - 0.06],
    );
  [
    [-0.14, 0.58, 0],
    [0.14, 0.58, 0.7],
    [-0.14, -0.6, 2.6],
    [0.14, -0.6, 3.3],
  ].forEach(([a, b, d]) => {
    const s = gait * 0.8 * sin(ph + d),
      lift = gait * 0.4 * max(0, cos(ph + d)),
      kn = [a, H * 0.52 + lift * 0.6, b + s * 0.6 + (b > 0 ? 0.05 : -0.1)];
    mb.use(coat, mat);
    limb(mb, [a, H + 0.08, b], kn, b > 0 ? 0.13 : 0.17, 0.07);
    mb.use(dk, mat);
    limb(mb, kn, [a, lift + 0.03, b + s * 1.2], 0.06, 0.07);
  });
  mb.use(dk, mat).beam([0, H + 0.5, 0.55], [0, nk[1] + 0.2, nk[2] - 0.16], 0.06, 0.16, false);
  limb(mb, [0, H + 0.26, -0.84], [0, H - lerp(0.55, 0.02, gait), -1.12 - gait * 0.5], 0.07, 0.09);
  if (rider) {
    const Y = H + 0.46,
      W = mat === M.PLAIN;
    mb.use(W ? 0xfaf7ee : coat, mat).box(-0.17, Y - 0.06, -0.28, 0.17, Y + 0.03, 0.2, 'xXYzZ');
    for (const e of [-1, 1]) {
      mb.use(W ? 0xfaf7ee : coat, mat).beam([e * 0.16, Y - 0.01, -0.04], [e * 0.33, Y - 0.36, -0.04], 0.5, 0.05);
      mb.use(W ? 0xfffdf6 : coat, mat);
      limb(mb, [e * 0.12, Y + 0.38, -0.22], [e * 0.27, Y + 0.2, 0.26], 0.13, 0.1);
      mb.use(W ? 0x3f3a44 : coat, mat);
      limb(mb, [e * 0.27, Y + 0.22, 0.26], [e * 0.29, Y - 0.2, 0], 0.08, 0.06);
      mb.use(rider, mat);
      limb(mb, [e * 0.19, Y + 0.62, 0.36], [e * 0.09, Y + 0.34, 0.76], 0.08, 0.05);
    }
    mb.use(rider, mat);
    limb(mb, [0, Y + 0.38, -0.24], [0, Y + 0.64, 0.44], 0.15, 0.18, 7);
    mb.sphere(0, Y + 0.38, -0.22, 0.15, 6, 4)
      .use(W ? 0xf2d2b6 : coat, mat)
      .cbox(0, Y + 0.64, 0.58, 0.18, 0.2, 0.19, 'xXyzZ')
      .use(rider === 0xffffff ? 0x2f6fc8 : rider, mat)
      .sphere(0, Y + 0.82, 0.58, 0.165, 7, 3, { half: true });
  }
  mb.pop();
}
function race(mb, out, r) {
  // the field on the home straight, starting gate behind, ambulance following
  let x = 74;
  for (let i = 0; i < 14; i++) {
    horse(mb, x, 0.06, CZ + R_TURF + 3 + ((i * 7) % 13) * 1.35 + r.f(-0.3, 0.3), PI / 2, r, {
      gait: 1,
      rider: SILK[i % 8],
    });
    x -= r.f(1.2, 4.6);
  }
  out.inst('ambulance', -10, 0.06, CZ + R_DIRT - 6, PI / 2, 1, 1);
  out.inst('car_wagon', -34, 0.06, CZ + R_DIRT - 6, PI / 2, 1, 0);
  const gx = -376,
    z0 = CZ + R_TURF + 2;
  mb.setSeed(9).use(0x2f8f6a, M.METAL_PANEL);
  for (let i = 0; i <= 16; i++) {
    const z = z0 + i * 1.5;
    mb.box(gx - 1.8, 0.5, z - 0.06, gx + 1.8, 2.3, z + 0.06, 'xXyYzZ');
    if (i < 16)
      mb.use(0xf4f1ea)
        .box(gx + 1.8, 0.9, z + 0.14, gx + 1.9, 2.1, z + 1.36, 'xXyYzZ')
        .use(0x2f8f6a, M.METAL_PANEL);
  }
  mb.box(gx - 1.9, 2.5, z0 - 0.4, gx + 2, 3.5, z0 + 24.4, 'xXyYzZ').box(
    gx - 0.2,
    0.3,
    z0 - 0.4,
    gx + 0.2,
    0.5,
    z0 + 24.4,
    'xXyYzZ',
  );
  for (const z of [z0 - 0.7, z0 + 24.7]) {
    mb.use(0x4a5570)
      .push()
      .translate(gx, 0.55, z - 0.2)
      .rotateX(PI / 2)
      .cyl(0, 0, 0, 0.55, 0.4, 12, { capBottom: true })
      .pop();
    mb.use(0xf2c14e, M.METAL_PANEL).box(gx - 0.12, 1.1, z - 0.1, gx + 0.12, 2.5, z + 0.1, 'xXzZ');
  }
  out.inst('truck_box', gx - 14, 0.06, z0 + 8, PI / 2, 1, 3);
}

// ------------------------------------------------------------------------------------------------ grandstand
const X0 = -265,
  X1 = 145,
  NB = 30,
  BW = (X1 - X0) / NB;
const TIERS = [
  // front z, first row height, rows, tread, rise
  [178, 1.2, 24, 0.9, 0.36],
  [194, 14.2, 16, 0.85, 0.46],
  [200, 26.2, 14, 0.86, 0.5],
];
const roofFront = (x) => {
    const u = (x - (X0 + X1) / 2) / ((X1 - X0) / 2);
    return 168.5 + 9 * u * u + 5.5 * (1 - abs(sin((PI * (x - X0)) / 82)));
  },
  roofY = (z) => 34.9 + 4.1 * ((237 - z) / 66);
/** Vertical polygon [[z,y]...] in a plane x = const facing -x or +x. */
function sidePoly(mb, x, P, plus) {
  for (const t of triangulate(P)) {
    const [a, b, c] = t.map((i) => [x, P[i][1], P[i][0]]),
      nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    nx > 0 === plus ? mb.tri(a, b, c) : mb.tri(a, c, b);
  }
}
function grandstand(mb, lod, r) {
  const CONC = 0xe9ece9,
    WHITE = 0xf8f6f0,
    A0 = X0 - 9,
    A1 = X1 + 9;
  mb.setSeed(31);
  // lower tier as a solid, two cantilevered decks, glass halls between them
  for (const [k, [z, y, n, t, h]] of TIERS.entries()) {
    const zE = z + n * t,
      yE = y + n * h;
    mb.use(CONC, M.CONCRETE);
    if (lod) {
      mb.use([0x7fb89a, 0x8fb8d8, 0x7fb89a][k], M.PLAIN).quad([X1, y, z], [X0, y, z], [X0, yE, zE], [X1, yE, zE]);
      mb.use(WHITE).box(X0, k ? y - 1 : 0, z - 0.3, X1, y + 0.9, z, 'z');
    } else
      for (let i = 0; i < n; i++)
        mb.box(
          X0,
          i ? y + (i - 1) * h : k ? y : 0,
          z + i * t,
          X1,
          y + i * h + (i ? 0 : 0.001),
          z + (i + 1) * t,
          i ? 'zY' : k ? 'Y' : 'zY',
        );
    if (k) {
      mb.use(WHITE, M.METAL_PANEL).quad(
        [X0, y - 1.1, z],
        [X1, y - 1.1, z],
        [X1, y + (zE - z) * 0.3 - 1.1, zE],
        [X0, y + (zE - z) * 0.3 - 1.1, zE],
      );
      if (!lod) {
        mb.box(X0, y - 1.1, z - 0.3, X1, y + 1.05, z, 'yYzZ');
        mb.use(k === 1 ? 0x2f8f6a : 0x2f6fc8, M.EMISSIVE, 20).box(
          X0 + 0.5,
          y - 0.75,
          z - 0.36,
          X1 - 0.5,
          y - 0.35,
          z - 0.36,
          'z',
        );
        mb.use(0xb8d8ea, M.GLASS).box(X0, y + 1.05, z - 0.12, X1, y + 1.35, z - 0.08, 'zZY');
      }
    }
  }
  const G = (x0, x1, z, y0, y1, m, b, f, c) => mb.facade(x1, z, x0, z, y0, y1, m, b, f, c); // facing the track
  mb.use(0xdfe4e6, M.PAVING);
  if (!lod) mb.box(X0, 9.48 + 0.002, 199.6, X1, 9.48 + 0.002, 205, 'Y').box(X0, 21.1, 207.6, X1, 21.1, 208, 'Y');
  G(X0, X1, 205, 9.48, 16.2, M.CURTAIN_GRID, 3.4, 6.7, 0xa9d3e8);
  G(X0, X1, 208, 21.1, 27.5, M.CURTAIN_GRID, 3.4, 3.2, 0x9cc7ea);
  mb.use(0xdfe4e6, M.PAVING).box(X0, 32.7, 212.04, X1, 32.7, 233, 'Y');
  // town side: glass hall below, fins above, terraces over the paddock; service cores and end walls
  const B = 233;
  mb.facade(X0, B, X1, B, 0, 8.4, M.CURTAIN_GRID, 4.2, 4.2, 0xb5d8f2);
  mb.facade(X0, B, X1, B, 8.4, 32.7, lod ? M.CURTAIN_GRID : M.CURTAIN_FINS, 3.4, 4.05, 0xd8e8f0);
  const E = [
    [178, 0],
    [178, 1.2],
    [199.6, 9.48],
    [205, 9.48],
    [205, 16.2],
    [194, 13.1],
    [194, 14.2],
    [207.6, 21.1],
    [208, 21.1],
    [208, 27.5],
    [200, 25.1],
    [200, 26.2],
    [212.04, 32.7],
    [B, 32.7],
    [B, 0],
  ];
  mb.use(WHITE, M.METAL_PANEL);
  sidePoly(mb, X0, E, false);
  sidePoly(mb, X1, E, true);
  for (const s of [0, 1]) {
    const a = s ? X1 + 0.6 : A0 - 0.6,
      b = s ? A1 + 0.6 : X0 - 0.6;
    mb.setSeed(33 + s);
    mb.facadeBox(
      a,
      211,
      b,
      229,
      0,
      36.2,
      { f: M.CURTAIN_BLUE, b: M.CURTAIN_BLUE, l: s ? -1 : M.CURTAIN_BLUE, r: s ? M.CURTAIN_BLUE : -1 },
      3,
      4.02,
      0x9cc7ea,
    );
    mb.use(WHITE, M.METAL_PANEL).box(a - 0.3, 36.2, 210.7, b + 0.3, 36.9, 229.3, 'xXyYzZ');
    if (!lod)
      for (let k = 0; k < 8; k++) {
        const y0 = 0.4 + k * 4.05;
        mb.use(0xe8483f, M.METAL_PANEL)
          .beam(
            [s ? b + 0.9 : a - 0.9, y0, k % 2 ? 214 : 226],
            [s ? b + 0.9 : a - 0.9, y0 + 4.05, k % 2 ? 226 : 214],
            1.4,
            0.3,
          )
          .box(
            s ? b + 0.2 : a - 1.6,
            y0 + 3.95,
            k % 2 ? 226 : 212.6,
            s ? b + 1.6 : a - 0.2,
            y0 + 4.15,
            k % 2 ? 227.4 : 214,
            'xXyYzZ',
          );
      }
  }
  // roof: a wing rising towards the track, deeper in the middle
  const nx = lod ? 15 : NB,
    nz = 5,
    xs = (i) => lerp(X0 - 6, X1 + 6, i / nx),
    zs = (x, j) => lerp(238, roofFront(x), j / nz),
    th = (j) => lerp(1.5, 0.45, j / nz);
  mb.setSeed(36);
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const a = xs(i),
        b = xs(i + 1),
        P = (x, k, d) => {
          const z = zs(x, k);
          return [x, roofY(z) - d, z];
        };
      const gl = (j === 1 || j === 3) && i % 2 === 0;
      mb.use(gl ? 0xa9d3e8 : WHITE, gl ? M.GLASS_ROOF : M.ROOF_METAL).quad(
        P(a, j, 0),
        P(b, j, 0),
        P(b, j + 1, 0),
        P(a, j + 1, 0),
      );
      mb.use(0xe3eaee, M.METAL_PANEL).quad(
        P(b, j, th(j)),
        P(a, j, th(j)),
        P(a, j + 1, th(j + 1)),
        P(b, j + 1, th(j + 1)),
      );
      if (j === nz - 1) {
        mb.use(0x2f8f6a, M.METAL_PANEL).quad(P(b, nz, 0.451), P(a, nz, 0.451), P(a, nz, 0), P(b, nz, 0));
      }
      if (!j) mb.use(WHITE).quad(P(a, 0, th(0)), P(b, 0, th(0)), P(b, 0, 0), P(a, 0, 0));
      if (!i) mb.quad(P(a, j, th(j)), P(a, j, 0), P(a, j + 1, 0), P(a, j + 1, th(j + 1)).slice());
      if (i === nx - 1) mb.use(WHITE).quad(P(b, j, 0), P(b, j, th(j)), P(b, j + 1, th(j + 1)), P(b, j + 1, 0));
    }
  if (lod) {
    mb.use(WHITE, M.METAL_PANEL);
    for (const [q, a, b, d] of [
      [8.4, -190, 70, 8.6],
      [12.45, -166, 46, 6.8],
      [16.5, -142, 22, 5],
      [20.55, -118, -2, 3.2],
    ])
      mb.box(a, q - 1, B, b, q, B + d, 'xXYZ');
    mb.use(WHITE);
    for (let i = 0; i <= 15; i += 3) {
      const x = xs(i);
      mb.beam([x, 36.6, 230], [x, roofY(roofFront(x)) + 0.4, roofFront(x) + 1], 0.8, 1.6, false);
    }
    return;
  }
  for (let i = 1; i < NB; i++) {
    const x = xs(i),
      zf = roofFront(x) + 0.6;
    mb.setSeed(37)
      .use(i % 6 ? 0xf4f1ea : 0x2f8f6a, M.METAL_PANEL)
      .beam([x, roofY(236) + 0.36, 236], [x, roofY(zf) + 0.2, zf], i % 6 ? 0.3 : 0.7, i % 6 ? 0.8 : 1.1);
  }
  for (let i = 0; i <= NB; i++) {
    const x = X0 + i * BW,
      zf = roofFront(x) + 1.2,
      L = [];
    mb.setSeed(38).use(0xf4f1ea, M.METAL_PANEL);
    const Yt = (z) => roofY(z) - lerp(1.5, 0.45, (238 - z) / (238 - zf)) - 0.02,
      Yb = (z) => Yt(z) - lerp(2.4, 0.15, max(0, (214 - z) / (214 - zf))) * (z > 214 ? max(0.25, (236 - z) / 22) : 1),
      Z = [233, 226, 220, 214, 207, 200, 193, 186, 179, zf]; // truss below the roof
    for (let k = 0; k < Z.length - 1; k++) {
      L.push(
        [
          [x, Yb(Z[k]), Z[k]],
          [x, Yb(Z[k + 1]), Z[k + 1]],
        ],
        [
          [x, k % 2 ? Yb(Z[k]) : Yt(Z[k]), Z[k]],
          [x, k % 2 ? Yt(Z[k + 1]) : Yb(Z[k + 1]), Z[k + 1]],
        ],
      );
    }
    bars(mb, L, 0.32);
    if (i > 0 && i < NB) {
      mb.cyl(x, 32.7, 214, 0.45, Yb(214) - 32.7, 10, { cap: false }).cyl(x, 32.7, 231.4, 0.28, Yb(231.4) - 32.7, 8, {
        cap: false,
      });
    }
    if (i < NB) {
      mb.beam([x, Yb(214) + 0.4, 214], [x + BW, Yb(214) + 0.4, 214], 0.3, 0.5, false);
      mb.use(0xfff6df, M.EMISSIVE, 30)
        .box(x + 2, roofY(190) - 1.05, 189.5, x + BW - 2, roofY(190) - 0.95, 190.5, 'xXyzZ')
        .box(x + 2, roofY(178) - 0.85, 177.6, x + BW - 2, roofY(178) - 0.75, 178.4, 'xXyzZ');
    }
  }
  // seats by block with aisles, portals, crowd
  const SEAT = [
    [0x4fae86, 0x6cc09a, 0x3f9a78],
    [0x5b93d0, 0x7ab0e0, 0x4a7fc0],
    [0x4fae86, 0x8fd0b0, 0x3f9a78],
  ];
  for (const [k, [z, y, n, t, h]] of TIERS.entries())
    for (let i = 0; i < NB; i++) {
      const a = X0 + i * BW + 0.75,
        b = a + BW - 1.5,
        por = i % 3 === 1;
      mb.setSeed((i * 17 + k * 50) & 255);
      for (let q = k ? 1 : 0; q < n - 1; q++) {
        const yy = y + q * h,
          zz = z + q * t,
          cut = por && q > n * 0.4 && q < n * 0.4 + 5;
        mb.use(r.pick(SEAT[k]), M.PLAIN);
        for (const [c, d] of cut
          ? [
              [a, a + BW / 2 - 2.8],
              [b - BW / 2 + 2.8, b],
            ]
          : [[a, b]])
          mb.box(c, yy + 0.32, zz + 0.36, d, yy + 0.42, zz + 0.7, 'zY').box(
            c,
            yy + 0.32,
            zz + 0.7,
            d,
            yy + 0.8,
            zz + 0.78,
            'zY',
          );
        const f = k === 0 ? 0.1 : k === 1 ? 0.045 : 0.028;
        for (let x = a + 0.4; x < b; x += 0.62)
          if (r.chance(f * (q < n * 0.6 ? 1 : 0.6)) && !(cut && abs(x - (a + b) / 2) < 3))
            fan(mb, x, yy + 0.4, zz + 0.52, r, true);
      }
      if (por) {
        const q = round(n * 0.4) + 1,
          zz = z + q * t,
          yy = y + (q - 1) * h,
          c = (a + b) / 2;
        mb.use(CONC, M.CONCRETE).box(c - 2, yy, zz, c + 2, yy + 3, zz + 5, 'xXYz');
        mb.use(0x5a6880).box(c - 1.4, yy + 0.1, zz - 0.05, c + 1.4, yy + 2.4, zz - 0.05, 'z');
        mb.sign('h', (i * 5 + k) % 128, c, yy + 2.68, zz - 0.04, 1.9, 0.46, PI);
      }
    }
  // aprons and terraces on the town side, letters
  for (const y0 of [0, 1, 2, 3]) {
    const x = X0 + 61.5 + y0 * 95.7;
    mb.setSeed(45 + y0)
      .use(0xf0e6d8, M.STONE)
      .box(x - 4.6, 0, B, x + 4.6, 35.6, B + 3.4, 'xXYZ');
    mb.facade(x - 1.6, B + 3.45, x + 1.6, B + 3.45, 9.4, 34, M.CURTAIN_BLUE, 3.2, 4.1, 0x9cc7ea);
    mb.use(0x2f8f6a, M.METAL_PANEL)
      .box(x - 2.2, 9, B + 3.4, x - 1.7, 34.6, B + 3.9, 'xXyYZ')
      .box(x + 1.7, 9, B + 3.4, x + 2.2, 34.6, B + 3.9, 'xXyYZ');
  }
  for (const [y, a, b] of [
    [12.45, -166, 46],
    [16.5, -142, 22],
    [20.55, -118, -2],
    [24.6, 0, 0],
    [32.2, 0, 0],
  ]) {
    mb.setSeed(40).use(WHITE, M.METAL_PANEL);
    for (const [c, d] of a
      ? [
          [X0, a - 0.02],
          [b + 0.02, X1],
        ]
      : [[X0, X1]])
      mb.box(c, y - 0.42, B, d, y - 0.08, B + 0.75, 'xXyYZ');
  }
  for (const [y, a, b, d] of [
    [8.4, -190, 70, 8.6],
    [12.45, -166, 46, 6.8],
    [16.5, -142, 22, 5],
    [20.55, -118, -2, 3.2],
  ]) {
    mb.setSeed(41)
      .use(WHITE, M.METAL_PANEL)
      .box(a, y - 0.5, B, b, y, B + d, 'xXyYZ');
    mb.use(0xd8c4a8, M.WOOD).box(a + 0.3, y + 0.04, B + 0.3, b - 0.3, y + 0.04, B + d - 0.3, 'Y');
    for (let x = a + 3; x < b - 2; x += 6.2) {
      mb.use(0xe4ded4, M.CONCRETE).cbox(x, y + 0.04, B + d - 0.75, 4.6, 0.55, 0.8);
      for (let q = 0; q < 3; q++)
        mb.use(r.pick([0x6fb45c, 0x5ba35a, 0x8cc66e, 0xf2a9c0]), M.LEAVES).sphere(
          x - 1.55 + q * 1.55,
          y + 0.62,
          B + d - 0.7,
          r.f(0.62, 0.85),
          5,
          2,
          { half: true },
        );
    }
    railing(
      mb,
      [
        [a + 0.15, B],
        [a + 0.15, B + d - 0.15],
        [b - 0.15, B + d - 0.15],
        [b - 0.15, B],
      ],
      y,
      1.15,
      0xeaf2f6,
      { step: 2.2 },
    );
    for (let x = a + 4; x < b; x += BW)
      if (y < 10) mb.use(WHITE).cyl(x, 0, B + d - 1, 0.35, y - 0.5, 12, { cap: false });
    for (let x = a + 3; x < b - 3; x += r.f(5, 9)) {
      if (d > 4 && r.chance(0.42))
        parasol(mb, x, B + max(1.62, d - 2.8), r.pick([0xf7f3ea, 0x4fae86, 0x5b93d0]), r, y + 0.04);
      person(mb, x + 2, y + 0.04, B + d - 1.6, r.f(-0.5, 0.5), r);
    }
  }
  mb.use(WHITE, M.METAL_PANEL)
    .box(X0 - 0.4, 8, B + 0.02, -190.3, 8.6, B + 1.6, 'xyYZ')
    .box(70.3, 8, B + 0.02, X1 + 0.4, 8.6, B + 1.6, 'XyYZ');
  mb.use(0x2f8f6a, M.EMISSIVE, 30);
  letters(mb, 'AYAKAWA TURF', -60, 27, B + 0.4, 4, 0.72, 0.4);
  for (const x of [-120, -60, 0]) {
    mb.setSeed(43)
      .use(0x2f8f6a, M.METAL_PANEL)
      .box(x - 7, 4.2, B, x + 7, 4.55, B + 6.6, 'xXyYZ');
    for (const e of [-6.4, 6.4]) mb.use(WHITE).cyl(x + e, 0, B + 6, 0.2, 4.2, 8, { cap: false });
  }
}
/** Parked car for the middle of a car park, 32 triangles. */
function parked(mb, x, y, z, yaw, r) {
  const c = r.pick([
      0xf4f3ee, 0xf4f3ee, 0xd5dbe0, 0xb9c3cc, 0x6f86a8, 0x4a5a78, 0xd8605a, 0x7fb2e0, 0xe6d3a8, 0x6aa090,
    ]),
    t = r.f(1.38, 1.72),
    a = r.f(-1.75, -1.35),
    b = r.f(0.75, 1.05);
  mb.push().translate(x, y, z).rotateY(yaw);
  mb.use(0x4a5466).box(-0.76, 0.12, -1.65, 0.76, 0.3, 1.65, 'xX');
  for (const q of [-1.25, 1.25]) mb.box(-0.87, 0, q - 0.3, 0.87, 0.6, q + 0.3, 'xX');
  mb.use(c, M.METAL_PANEL).box(-0.84, 0.3, -2.05, 0.84, 0.88, 2.05);
  const L = [
      [-0.77, a],
      [0.77, a],
      [0.77, b],
      [-0.77, b],
    ],
    H = [
      [-0.62, a + 0.35],
      [0.62, a + 0.35],
      [0.62, b - 0.65],
      [-0.62, b - 0.65],
    ],
    P = (p, h) => [p[0], h, p[1]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    mb.use(0x7fa6c8, M.GLASS).quad(P(L[j], 0.88), P(L[i], 0.88), P(H[i], t), P(H[j], t));
  }
  mb.use(c, M.METAL_PANEL).quad(P(H[3], t), P(H[2], t), P(H[1], t), P(H[0], t));
  mb.pop();
}
/** Spectator in the crowd: 12 triangles seated, 28 standing. */
function fan(mb, x, y, z, r, sit) {
  const c = r.pick([0xf4f1ea, 0xe85a4f, 0x3f7fd0, 0xf2c14e, 0x5fb0a0, 0xf29bb4, 0x5a6e92, 0xd9d2c4]),
    hair = r.pick([0x5a4a48, 0x6b4a3a, 0xf4efe4, 0x4a5570]);
  if (sit) {
    mb.use(c)
      .cbox(x, y, z, 0.42, 0.62, 0.26, 'xXYz')
      .use(hair)
      .cbox(x, y + 0.62, z, 0.2, 0.26, 0.2, 'zY');
    return;
  }
  mb.use(r.pick([0x4a5570, 0x6b6470, 0xb9a48c, 0x5a6e92]))
    .cbox(x, y, z, 0.28, 0.78, 0.2, 'xXzZ')
    .use(c)
    .cbox(x, y + 0.78, z, 0.44, 0.6, 0.27, 'xXYzZ')
    .use(hair)
    .cbox(x, y + 1.38, z, 0.2, 0.26, 0.21, 'xXYzZ');
}
function apron(mb, lod, r) {
  // standing terrace, lawn and winners' circle between rail and stand
  const y = lod ? 0.18 : 0.12;
  mb.setSeed(51)
    .use(0xe6ddd0, M.PAVING)
    .box(X0 - 40, y, 160, X1 + 60, y, 178, 'Y');
  mb.use(0xa9d880, M.GRASS).box(X0 - 40, y - 0.04, 152.6, X1 + 60, y - 0.04, 160, 'Y');
  if (lod) return;
  railing(
    mb,
    [
      [X0 - 40, 153.2],
      [X1 + 60, 153.2],
    ],
    0.08,
    1.1,
    0x5b93d0,
    { step: 3 },
  );
  for (let k = 0; k < 225; k++) {
    const x = -250 + (k + r.f(0, 0.4)) * 1.77,
      z = r.chance(0.65) ? r.f(153.8, 158) : r.f(158, 176);
    if (abs(x - 118) < 15) continue;
    fan(mb, x, 0.12, z, r, false);
  }
  for (let x = X0 - 30; x < X1 + 50; x += 27.3) {
    lampPost(mb, x, 168, 0.12, 5, 0xf4f1ea);
    bench(mb, x + 9, 172, PI, 0.12);
    bench(mb, x + 14, 172, PI, 0.12);
  }
  mb.use(0xf3e4d6, M.PAVING);
  ring(mb, 118, 162, 0, 11, 0.16, 40);
  mb.use(0xd8506a, M.LEAVES);
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * PI;
    mb.use(i % 3 ? 0xe8607a : 0xfaf7ee, M.LEAVES).sphere(118 + cos(a) * 9.6, 0.25, 162 + sin(a) * 9.6, 0.62, 6, 3);
  }
  mb.use(0xf4efe6, M.STONE).box(114, 0.16, 163, 122, 0.8, 166.4, 'xXYzZ');
  mb.use(0x2f8f6a, M.METAL_PANEL).box(114, 0.8, 166.1, 122, 3.8, 166.4, 'xXYzZ');
  mb.push().translate(118, 0, 166.05).rotateY(PI).use(0xf2c14e, M.EMISSIVE, 50);
  letters(mb, 'WINNER', 0, 2, 0.12, 1.1, 0.2, 0.12);
  mb.pop();
  horse(mb, 118, 0.16, 158.6, PI / 2, r, { rider: 0xf7c948 });
  for (let i = 0; i < 9; i++) person(mb, 113 + i * 1.2, i % 2 ? 0.8 : 0.16, i % 2 ? 164.4 : 160.8, PI, r);
}

// ------------------------------------------------------------------------------------------------ paddock, gate square, car parks
const PAD = [-60, 271]; // paddock centre
function townSide(mb, lod, r, out, L) {
  const y = lod ? 0.16 : 0.08,
    yp = lod ? 0.3 : 0.13,
    D = L.d / 2;
  mb.setSeed(61).use(0xe8dfd2, M.PAVING).box(-330, y, 200, 185, y, D, 'Y');
  mb.use(0xa4a9b0, M.ASPHALT).box(195, y, 196, 636, y, 300, 'Y').box(-640, y, 214, -470, y, 300, 'Y');
  // paddock: clay walk, lawn, stepped stand around it
  const [px, pz] = PAD,
    E = (rx, rz, a) => [px + cos(a) * rx, pz + sin(a) * rz],
    S = lod ? 20 : 56;
  mb.use(0xa9d880, M.GRASS);
  ring(mb, px, pz, 0, 1, yp, S, 0, TAU, 27, 12.5);
  mb.use(0xc98a6a, M.SAND);
  for (let i = 0; i < S; i++) {
    const a = (i / S) * TAU,
      b = ((i + 1) / S) * TAU;
    flat(mb, E(27, 12.5, a), E(27, 12.5, b), E(33, 18, b), E(33, 18, a), yp);
  }
  if (lod) {
    mb.use(0xe9ece9);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * TAU,
        b = ((i + 1) / 20) * TAU,
        p = E(35, 20, a),
        q = E(35, 20, b),
        s = E(41, 25, b),
        t = E(41, 25, a);
      mb.quad([q[0], 0.4, q[1]], [p[0], 0.4, p[1]], [t[0], 2.2, t[1]], [s[0], 2.2, s[1]]);
    }
    mb.use(0x4fae86).box(20, 0, 243, 92, 5, 252);
  } else {
    for (const [a, b, q] of [
      [27, 12.5, 0.95],
      [33.4, 18.4, 1.1],
    ]) {
      const P = [];
      for (let i = 0; i <= 60; i++) P.push(E(a, b, (i / 60) * TAU));
      railing(mb, P, yp, q, 0xffffff, { step: 3.4, t: 0.07 });
    }
    for (let k = 0; k < 5; k++)
      for (let i = 0; i < 56; i++) {
        const a = (i / 56) * TAU,
          b = ((i + 1) / 56) * TAU,
          o = [35 + k * 1.2, 20 + k * 1.05],
          o2 = [35 + (k + 1) * 1.2, 20 + (k + 1) * 1.05],
          h = 0.08 + (k + 1) * 0.36;
        if (abs(cos(a + 0.056)) > 0.97 || sin(a + 0.056) < -0.93) continue;
        const p = E(...o, a),
          q = E(...o, b),
          s = E(...o2, b),
          t = E(...o2, a),
          v = (c, e) => [c[0], e, c[1]];
        mb.use(0xe9ece9, M.CONCRETE);
        flat(mb, p, q, s, t, h);
        mb.quad(v(p, h - 0.36), v(q, h - 0.36), v(q, h), v(p, h));
        if (k === 4) {
          mb.quad(v(s, 0), v(t, 0), v(t, h), v(s, h));
          const z = (c) => [px + (c[0] - px) * 1.002, pz + (c[1] - pz) * 1.004];
          mb.use(i % 2 ? 0x2f8f6a : 0xf7f3ea).quad(v(z(s), 0.5), v(z(t), 0.5), v(z(t), 1.4), v(z(s), 1.4));
          const m = [lerp(t[0], px, 0.004), lerp(t[1], pz, 0.006)],
            w = [lerp(s[0], px, 0.004), lerp(s[1], pz, 0.006)];
          mb.use(0xffffff);
          stick(mb, v(m, h), v(m, h + 1.1), 0.07);
          for (const q of [0.55, 1.1]) stick(mb, v(m, h + q), v(w, h + q), 0.06);
        }
        if (r.chance(0.34))
          for (let c = 0; c < 2; c++) {
            const f = (c + r.f(0.2, 0.8)) / 2,
              m = E(o[0] + 0.6, o[1] + 0.5, lerp(a, b, f));
            fan(mb, m[0], h, m[1], r, false);
          }
      }
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * TAU,
        p = E(30, 15.2, a),
        d = Math.atan2(-sin(a) * 30, cos(a) * 15.2);
      horse(mb, p[0], yp, p[1], d, r, { gait: 0.25, rider: i % 3 ? 0 : SILK[i % 8] });
      person(mb, p[0] + sin(d) * 1.5 + cos(d) * 0.7, yp, p[1] + cos(d) * 1.5 - sin(d) * 0.7, d, r);
    }
    basin(mb, px, pz, 5, 3.4, 0.5, 24, { stone: 0xf4efe6 });
    mb.use(0xf4efe6, M.STONE).cbox(px, 0.35, pz, 3.6, 1.7, 1.6);
    horse(mb, px, 2.05, pz, PI / 2, r, { gait: 0.8, coat: 0xb98a5e, mat: M.METAL_PANEL, k: 1.7, ph: 1.2 });
    for (const [a, b] of [
      [-17, 0],
      [17, 0],
      [-10, 6],
      [10, 6],
      [-10, -6],
      [10, -6],
    ])
      out.inst('tree_round_s', px + a, yp, pz + b, r.f(0, 6), 0.9, r.i(0, 99));
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU,
        p = E(22, 9.4, a);
      mb.use(i % 2 ? 0xf2a9c0 : 0xf7c948, M.LEAVES).sphere(p[0], yp + 0.05, p[1], 0.5, 5, 2, { half: true });
    }
    for (let i = 0; i < 12; i++) person(mb, px + r.f(-12, 12), yp, pz + r.sign() * r.f(4.6, 8), r.f(0, 6), r);
    // saddling boxes
    mb.setSeed(63);
    mb.use(0xf4efe2, M.PLASTER)
      .box(20, 0, 241.6, 92, 4.2, 242, 'xXZ')
      .box(20, 0, 242, 20.3, 4.2, 251, 'xXZ')
      .box(91.7, 0, 242, 92, 4.2, 251, 'xXZ');
    mb.box(20, 0, 241.5, 92, 4.2, 241.5, 'z');
    for (let i = 1; i < 18; i++)
      mb.use(0x9ac9ae, M.WOOD).box(20 + i * 4 - 0.1, 0.08, 242, 20 + i * 4 + 0.1, 2.6, 250, 'xXYZ');
    mb.use(0x2f8f6a, M.ROOF_METAL).gable(20, 241.5, 92, 251, 4.2, 2, { axis: 'x', over: 0.7, gableHex: 0xf4efe2 });
    for (let i = 0; i < 18; i++) {
      mb.use(0xffffff)
        .box(21.4 + i * 4, 3.1, 251.05, 22.6 + i * 4, 3.9, 251.15, 'xXyYZ')
        .use(SILK[i % 8])
        .box(21.6 + i * 4, 3.3, 251.19, 22.4 + i * 4, 3.7, 251.19, 'Z');
      if (r.chance(0.6)) {
        horse(mb, 22 + i * 4, 0.08, 246.6, 0, r);
        person(mb, 23 + i * 4, 0.08, 247.4, -0.6, r);
      }
    }
  }
  const LAWN = [
    [-322, 256, -262, 288],
    [-168, 256, -112, 288],
    [20, 262, 92, 292],
    [108, 258, 176, 292],
  ];
  for (const [a, b, c, d] of LAWN) {
    mb.setSeed(64)
      .use(0xe4ded4, M.STONE)
      .box(a, 0, b, c, lod ? 0.5 : 0.45, d);
    mb.use(0xa6d27c, M.GRASS).box(a + 0.5, lod ? 0.62 : 0.52, b + 0.5, c - 0.5, lod ? 0.62 : 0.52, d - 0.5, 'Y');
    if (lod) {
      for (let i = 0; i < 3; i++) mb.use(0x6fb45c, M.LEAVES).sphere(lerp(a, c, (i + 0.5) / 3), 6, (b + d) / 2, 6, 5, 3);
      continue;
    }
    for (let x = a + 6; x < c - 3; x += 11.5)
      for (const z of [b + 6, d - 6])
        out.inst(
          r.pick(['tree_zelkova', 'tree_sakura', 'tree_camphor']),
          x,
          0.5,
          z,
          r.f(0, 6),
          r.f(0.6, 0.8),
          r.i(0, 999),
        );
    const m = (b + d) / 2,
      col = r.pick([0xf7c948, 0xe8607a, 0xb79ae8]);
    for (let x = a + 4; x < c - 3; x += 1.3)
      mb.use((round(x) >> 2) % 2 ? col : 0xfaf7ee, M.LEAVES).sphere(x, 0.52, m + sin(x * 0.35) * 2.4, 0.62, 5, 2, {
        half: true,
      });
    for (let x = a + 8; x < c; x += 14) bench(mb, x, b - 0.8, PI, y);
  }
  if (!lod) {
    mb.setSeed(65).use(0xd8c3ae, M.PAVING);
    mb.box(-326, y + 0.035, 252.6, -106, y + 0.035, 253.8, 'Y').box(-326, y + 0.035, 306.2, 182, y + 0.035, 307.4, 'Y');
    for (let x = -318; x < 184; x += 12) {
      mb.box(x - 0.3, y + 0.035, 293.4, x + 0.3, y + 0.035, 306.1, 'Y');
      if (abs(x - px) > 48)
        mb.box(
          x - 0.3,
          y + 0.035,
          254,
          x + 0.3,
          y + 0.035,
          LAWN.some((l) => x > l[0] - 0.4 && x < l[2] + 0.4) ? 255.8 : 293.3,
          'Y',
        );
      if (x < 14 || x > 98) mb.box(x - 0.3, y + 0.035, 241, x + 0.3, y + 0.035, 252.5, 'Y');
    }
    mb.use(0x5f7a9a, M.METAL_PANEL);
    for (let x = -328; x < 184; x += 4) mb.cbox(x, y, 308.6, 0.24, 0.85, 0.24);
    for (let i = 0; i < 22; i++) {
      const x = -322 + i * 23.8;
      if (x > -262 && x < -168) continue;
      mb.use(0xf4f1ea, M.METAL_PANEL).cyl(x, y, 304, 0.1, 9, 6);
      const c = SILK[i % 8],
        p = [
          [x + 0.1, 8.8, 304],
          [x + 0.1, 4.4, 304],
          [x + 1.7, 4.5, 304.3],
          [x + 1.7, 8.7, 304.2],
        ];
      mb.use(c)
        .quad(...p)
        .quad(p[3], p[2], p[1], p[0]);
    }
    for (let x = -300; x < 180; x += 26) lampPost(mb, x, 254, y, 5.2, 0xf4f1ea);
  }
  if (!lod)
    for (let x = -104; x < 180; x += 13) {
      mb.setSeed(67)
        .use(0xe4ded4, M.STONE)
        .box(x, 0, 299, x + 5, 0.6, 301, 'xXzZY');
      const c = r.pick([0xe8607a, 0xf7c948, 0xb79ae8]);
      for (let q = 0; q < 4; q++)
        mb.use(q % 2 ? c : 0x6fb45c, M.LEAVES).sphere(x + 0.7 + q * 1.2, 0.6, 300, 0.78, 5, 2, { half: true });
      bench(mb, x + 9, 300, x % 2 ? 0 : PI, 0.08);
    }
  if (!lod) {
    mb.setSeed(68).use(0xd8c3ae, M.PAVING);
    for (let k = 0; k < 28; k++) {
      const a = (k / 28) * TAU,
        p = [px + cos(a) * 42.6, pz + sin(a) * 26.6],
        q = [px + cos(a) * 45, pz + sin(a) * 28.6],
        u = [-sin(a) * 2.4, cos(a) * 1.7];
      if (q[1] < 247 || q[1] > 298) continue;
      flat(
        mb,
        [p[0] - u[0], p[1] - u[1]],
        [p[0] + u[0], p[1] + u[1]],
        [q[0] + u[0], q[1] + u[1]],
        [q[0] - u[0], q[1] - u[1]],
        y + 0.07,
      );
    }
  }
  // main gate on the town side: canopy on tree columns, ticket gates, statue axis with ginkgo avenue
  const gx = -215;
  mb.setSeed(66);
  if (lod) {
    mb.use(0xf8f6f0).box(gx - 44, 8, 291, gx + 44, 9.4, 305, 'xXyYzZ');
    for (const s of [-1, 0, 1]) mb.cbox(gx + s * 30, 0, 298, 2, 8, 2, 'xXzZ');
  } else {
    for (let i = 0; i < 6; i++) {
      const x = gx - 36.5 + i * 14.6;
      mb.use(0xf8f6f0, M.METAL_PANEL).cyl(x, 0.08, 298, 0.55, 4.6, 12, { r1: 0.4, cap: false });
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU + 0.39;
        mb.tube(
          [
            [x, 4.5, 298],
            [x + cos(a) * 2.4, 6.6, 298 + sin(a) * 2.4],
            [x + cos(a) * 5.8, 8.05, 298 + sin(a) * 5.4],
          ],
          0.13,
          5,
        );
      }
      const q = [x - 7.2, 290.8, x + 7.2, 305.4];
      mb.use(0xf8f6f0, M.METAL_PANEL).box(q[0], 8, q[1], q[2], 8.5, q[3], 'xXyzZ');
      mb.use(0x9cc7ea, M.GLASS_ROOF).box(q[0] + 1, 8.62, q[1] + 1, q[2] - 1, 8.62, q[3] - 1, 'Y');
      mb.use(0xf8f6f0, M.METAL_PANEL);
      for (const b of [
        [q[0], q[1], q[2], q[1] + 1],
        [q[0], q[3] - 1, q[2], q[3]],
        [q[0], q[1] + 1, q[0] + 1, q[3] - 1],
        [q[2] - 1, q[1] + 1, q[2], q[3] - 1],
      ])
        mb.box(b[0], 8.5, b[1], b[2], 8.75, b[3], 'xXYzZ');
    }
    for (let i = 0; i < 26; i++) {
      const x = gx - 40 + i * 3.2;
      mb.use(0x2f8f6a, M.METAL_PANEL)
        .cbox(x, 0.08, 296, 0.35, 1.1, 1.9)
        .use(0xf7c948, M.EMISSIVE, 60)
        .cbox(x, 1.18, 296.7, 0.24, 0.12, 0.3);
    }
    mb.use(0x2f8f6a, M.EMISSIVE, 30);
    letters(mb, 'AYAKAWA TURF', gx, 9.1, 304.9, 2.6, 0.5, 0.35);
    mb.use(0xe4ded4, M.STONE).cyl(gx, 0.08, 262, 4.4, 0.5, 28).cyl(gx, 0.58, 262, 2, 2.6, 8, { r1: 1.7 });
    horse(mb, gx, 3.18, 262, 0, r, { gait: 1, coat: 0xd9b45a, mat: M.METAL_PANEL, k: 2.4, ph: 0.6, rider: 0xd9b45a });
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      mb.use([0xe8607a, 0xf7c948, 0xfaf7ee][i % 3], M.LEAVES).sphere(
        gx + cos(a) * 3.5,
        0.6,
        262 + sin(a) * 3.5,
        0.45,
        5,
        2,
        { half: true },
      );
    }
    for (let k = 0; k < 8; k++)
      for (const s of [-1, 1]) {
        if (k !== 7) out.inst('tree_ginkgo', gx + s * 14, 0.08, 242 + k * 7, r.f(0, 6), r.f(0.62, 0.72), r.i(0, 99));
        mb.use(0xcfd3d6, M.STONE);
        if (k !== 7) ring(mb, gx + s * 14, 242 + k * 7, 0.5, 1.2, 0.12, 12);
        if (k % 2) {
          lampPost(mb, gx + s * 9, 238.5 + k * 7, 0.08, 5);
          bench(mb, gx + s * 11.6, 238.5 + k * 7, (-s * PI) / 2, 0.08);
        }
      }
    for (let i = 0; i < 48; i++)
      person(
        mb,
        r.chance(0.6) ? gx + r.f(-40, 40) : r.f(-320, 170),
        0.08,
        r.chance(0.5) ? r.f(240, 252) : r.f(299, 308),
        r.f(0, 6),
        r,
      );
    for (let i = 0; i < 7; i++) {
      const x = [-312, -296, -280, -152, 112, 128, 144][i];
      mb.setSeed(70 + i)
        .push()
        .translate(x, 0.08, 246)
        .use([0xf6ead9, 0xe3efe6, 0xe7edf5][i % 3], M.WOOD)
        .box(-4, 0, -3, 4, 1.05, 3)
        .box(-4, 1.05, -3, 4, 2.9, -2.8, 'xXzZ')
        .use(0xd9b27c, M.WOOD)
        .box(-4.2, 1.05, 2.5, 4.2, 1.15, 3.5, 'xXyYzZ');
      for (const e of [-3.9, 3.9]) mb.use(0xffffff).cbox(e, 1.15, 2.8, 0.14, 1.75, 0.14, 'xXzZ');
      mb.use([0xe8483f, 0x2f8f6a, 0x2f6fc8, 0xf2a03c][i % 4], M.ROOF_METAL).gable(-4, -3, 4, 3, 2.9, 1.3, {
        axis: 'x',
        over: 0.7,
        gableHex: 0xfaf7ee,
      });
      mb.use(0xe8ecf0).box(-3, 2.7, 3.72, 3, 4.1, 3.84, 'xXyYz');
      mb.sign('h', 20 + i * 11, 0, 3.4, 3.86, 5.6, 1.3);
      person(mb, 0.5, 0.2, 1, 0, r);
      for (let k = 0; k < 5; k++) person(mb, r.f(-1.2, 1.2), 0, 4.6 + k * 0.9, PI, r);
      mb.pop();
    }
  }
  // car parks: bays, cars, bus stands
  if (!lod) {
    const cars = ['car_kei', 'car_compact', 'car_sedan', 'car_wagon', 'car_suv', 'car_kei', 'car_compact'];
    mb.setSeed(1);
    for (const [a, b, z0, rows] of [
      [202, 436, 204, 5],
      [-634, -476, 220, 4],
    ])
      for (let q = 0; q < rows; q++) {
        const z = z0 + q * 18.5;
        mb.use(0xf8f8f4);
        for (let x = a; x <= b; x += 2.6) mb.box(x - 0.06, y + 0.03, z, x + 0.06, y + 0.03, z + 10.4, 'Y');
        for (let x = a; x < b; x += 2.6)
          for (const s of [0, 1])
            if (r.chance(0.42)) {
              const far = !(q === 0 && !s) && !(q === rows - 1 && s) && r.chance(0.85);
              far
                ? parked(mb, x + 1.3, y, z + (s ? 7.9 : 2.5), s ? 0 : PI, r)
                : out.inst(r.pick(cars), x + 1.3, y, z + (s ? 7.9 : 2.5), s ? 0 : PI, 1, r.i(0, 999));
            }
      }
    for (let q = 0; q < 4; q++) {
      const z = 215 + q * 20;
      mb.use(0xd9d7d0, M.PAVING).box(462, y, z, 618, y + 0.17, z + 5);
      mb.use(0xf8f6f0, M.METAL_PANEL).box(470, 3.3, z + 0.6, 610, 3.5, z + 4.4, 'xXyYzZ');
      for (let x = 476; x < 610; x += 16) mb.cbox(x, y + 0.17, z + 2.5, 0.2, 3.05, 0.2, 'xXzZ');
      for (let k = 0; k < 5; k++)
        if (r.chance(0.7)) out.inst(q % 2 ? 'bus_coach' : 'bus_city', 484 + k * 27, y, z - 3, PI / 2, 1, r.i(0, 99));
      for (let k = 0; k < 7; k++) person(mb, r.f(470, 610), y + 0.17, z + r.f(0.8, 4.2), r.f(0, 6), r);
    }
  } else
    for (const [a, b, z0, rows] of [
      [202, 436, 204, 5],
      [-634, -476, 220, 4],
    ])
      for (let q = 0; q < rows; q++)
        for (const e of [2.5, 7.9])
          mb.use((q + (e > 5 ? 1 : 0)) % 2 ? 0xc3ccd6 : 0xd2d8de).box(
            a,
            0.3,
            z0 + q * 18.5 + e - 1.7,
            b,
            1.3,
            z0 + q * 18.5 + e + 1.7,
            'zYZ',
          );
  // west garden with a pony ring and picnic lawn
  mb.use(0xdcc3a0, M.SAND);
  ring(mb, -400, 250, 0, 1, y, lod ? 14 : 40, 0, TAU, 30, 20);
  if (!lod) {
    const P = [];
    for (let i = 0; i <= 40; i++) P.push([-400 + cos((i / 40) * TAU) * 30, 250 + sin((i / 40) * TAU) * 20]);
    railing(mb, P, 0, 1.25, 0xf4f1ea, { step: 4.4, t: 0.1, mat: M.WOOD });
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05;
      horse(mb, -400 + cos(a) * 22, y, 250 + sin(a) * 13, Math.atan2(-sin(a) * 22, cos(a) * 13), r, {
        gait: 0.2,
        k: 0.7,
        rider: SILK[i + 1],
      });
    }
    for (let i = 0; i < 14; i++) {
      const x = -442 + (i % 7) * 14 + r.f(-3, 3),
        z = i > 6 ? r.f(278, 294) : r.f(206, 222);
      mb.setSeed(i)
        .use(SILK[i % 8])
        .box(x - 1.4, 0.05, z - 1, x + 1.4, 0.07, z + 1, 'xXYzZ');
      person(mb, x - 0.4, 0.07, z, r.f(0, 6), r, true);
      person(mb, x + 0.6, 0.07, z + 0.2, r.f(0, 6), r, true);
    }
  }
}

// ------------------------------------------------------------------------------------------------ infield
const blob = (cx, cz, rx, rz, n, s) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU,
      k = 1 + 0.16 * sin(a * 2 + s) + 0.1 * sin(a * 3 + s * 2.1);
    return [cx + cos(a) * rx * k, cz + sin(a) * rz * k];
  });
const PONDS = [
    [-285, -78, 62, 44, 1.3],
    [118, -62, 78, 46, 4.1],
    [-20, -150, 40, 22, 2.2],
  ],
  WALKS = [
    [
      [-360, 20],
      [-250, 10],
      [-160, 10],
      [-95, -10],
      [-30, 8],
      [60, 22],
      [180, 20],
    ],
    [
      [-95, -10],
      [-160, -60],
      [-178, -120],
      [-120, -165],
      [-95, -132],
      [-60, -110],
      [-20, -88],
      [-30, -40],
      [-95, -10],
    ],
    [
      [-160, 10],
      [-215, -20],
      [-222, -90],
      [-178, -120],
    ],
    [
      [-20, -88],
      [30, -110],
      [80, -150],
      [180, -140],
      [226, -80],
      [180, 20],
    ],
    [
      [-222, -90],
      [-330, -136],
      [-400, -126],
      [-486, -76],
      [-430, -8],
      [-360, 20],
    ],
    [
      [226, -80],
      [270, -68],
      [296, -20],
      [250, 16],
      [180, 20],
    ],
  ];
function infield(mb, lod, r) {
  const y = lod ? 0.16 : 0.07,
    yr = lod ? 0.34 : 0.13;
  mb.setSeed(81);
  const Wk = WALKS.map((w) => curve2(w, lod ? 2 : 6));
  mb.use(0xeadcc4, M.PAVING);
  for (const w of Wk) path(mb, w, 6, y);
  PONDS.forEach((p, k) => {
    const n = lod ? 14 : 44,
      a = blob(p[0], p[1], p[2], p[3], n, p[4]),
      b = blob(p[0], p[1], p[2] - 2.2, p[3] - 2.2, n, p[4]);
    mb.use(0x4ba3e2, M.WATER_STILL).poly(b, y + 0.02);
    mb.use(0xe0d4bc, M.STONE);
    for (let i = 0; i < n; i++) flat(mb, a[i], a[(i + 1) % n], b[(i + 1) % n], b[i], yr);
    if (lod) return;
    for (let i = 0; i < n; i++) {
      const c = a[i],
        d = a[(i + 1) % n];
      mb.quad([d[0], 0, d[1]], [c[0], 0, c[1]], [c[0], yr, c[1]], [d[0], yr, d[1]]);
      if (r.chance(0.4))
        mb.use(r.pick([0xb9bcc0, 0xd0cbc2]), M.STONE)
          .sphere(c[0], 0.1, c[1], r.f(0.5, 1.2), 5, 3, { sy: 0.6 })
          .use(0xe0d4bc, M.STONE);
      if (r.chance(0.3))
        mb.use(0x7fae5c, M.LEAVES)
          .sphere(b[i][0], 0.15, b[i][1], r.f(0.5, 1), 5, 2, { half: true, sy: 1.5 })
          .use(0xe0d4bc, M.STONE);
    }
    for (let i = 0; i < 9; i++) {
      const q = r.f(0, TAU),
        f = r.f(0.25, 0.7);
      mb.use(0x7fbf63, M.LEAVES).cyl(
        p[0] + cos(q) * p[2] * f,
        y + 0.05,
        p[1] + sin(q) * p[3] * f,
        r.f(0.5, 1),
        0.04,
        9,
      );
    }
    if (k < 2) {
      p = [p[0] + (k ? 36 : -14), p[1] + 6];
      mb.use(0xe4f5fd);
      for (let i = 0; i < 14; i++) {
        const q = (i / 14) * TAU;
        mb.tube(
          [0, 0.3, 0.6, 0.85, 1].map((t) => [
            p[0] + cos(q) * (0.5 + t * 4),
            0.2 + 7 * t * (1.12 - t) * 2.2,
            p[1] + sin(q) * (0.5 + t * 4),
          ]),
          0.08,
          4,
        );
      }
      mb.use(0xe4ded4, M.STONE).cyl(p[0], 0, p[1], 1.1, 0.5, 14);
    }
  });
  // horseshoe of flowers, open towards the stand
  const hx = -95,
    hz = -78;
  for (let i = 0; i < (lod ? 12 : 48); i++) {
    const n = lod ? 12 : 48,
      A = (k) => -PI * 0.5 - PI * 0.8 + (k / n) * PI * 1.6;
    for (const [a, b, c, h] of [
      [13, 15.5, 0xf7c948, 0.55],
      [15.5, 20.5, 0xe8607a, 0.7],
      [20.5, 23, 0xfaf7ee, 0.55],
    ]) {
      mb.use(c, M.LEAVES);
      const P = [
        [a, i],
        [b, i],
        [b, i + 1],
        [a, i + 1],
      ].map(([q, k]) => [hx + cos(A(k)) * q, hz + sin(A(k)) * q * 1.12]);
      flat(mb, ...P, h);
      const v = (p, e) => [p[0], e, p[1]];
      if (a < 14) mb.quad(v(P[0], 0), v(P[3], 0), v(P[3], h), v(P[0], h));
      if (b > 22) mb.quad(v(P[2], 0), v(P[1], 0), v(P[1], h), v(P[2], h));
    }
    if (!lod && i % 6 === 3)
      mb.use(0x8fbbe0, M.LEAVES).sphere(hx + cos(A(i)) * 18, 0.85, hz + sin(A(i)) * 20.2, 1, 8, 4);
  }
  // flower fields at both ends, island pavilion with a red arched bridge
  const FL = [0xe8607a, 0xf7c948, 0xb79ae8, 0xfaf7ee, 0xf28fa8, 0xf2a03c, 0x8f8ae0];
  for (let i = 0; i < 13; i++) {
    mb.setSeed(82)
      .use(FL[i % 7], M.LEAVES)
      .box(-470 + abs(i - 6) * 2, 0, -110 + i * 6, -410 - abs(i - 6) * 2, 0.55, -106.2 + i * 6);
    if (i < 6)
      mb.use(i % 2 ? 0xf7c948 : 0xf5b83c, M.LEAVES).box(
        300 + abs(i - 2.5),
        0,
        -118 + i * 6,
        328 - abs(i - 2.5),
        1.5,
        -114 + i * 6,
      );
  }
  {
    const ix = 96,
      iz = -66;
    mb.setSeed(83)
      .use(0xa6d27c, M.GRASS)
      .cyl(ix, 0, iz, 10, 0.7, lod ? 8 : 24, { r1: 8.6 });
    mb.use(0x4fae86, M.ROOF_TILE).cyl(ix, 4.6, iz, 5.4, 2.6, lod ? 6 : 8, { r1: 0.2, cap: false, capBottom: true });
    if (!lod) {
      mb.use(0xe4ded4, M.STONE).cyl(ix, 0.7, iz, 4.4, 0.35, 8);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        mb.use(0xc8504a, M.WOOD).cyl(ix + cos(a) * 3.9, 1.05, iz + sin(a) * 3.9, 0.16, 3.7, 8, { cap: false });
      }
      mb.use(0xf2c14e).sphere(ix, 7.4, iz, 0.35, 8, 5);
      const F = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        F.push({
          p: [ix - 8 - t * 66, 0.8 + sin(t * PI) * 3.2 - t * 0.55, iz + 8 * t],
          s: [0.12, 0, 0.99],
          u: [0, 1, 0],
        });
      }
      mb.use(0xd8c4a8, M.WOOD);
      sweep(mb, F, rect(-1.7, -0.3, 1.7, 0));
      mb.use(0xd8483f);
      for (const s of [-1.62, 1.62]) {
        sweep(mb, F, rect(s - 0.06, 0.95, s + 0.06, 1.08));
        F.forEach((f, i) => {
          mb.beam(
            [f.p[0] + f.s[0] * s, f.p[1], f.p[2] + f.s[2] * s],
            [f.p[0] + f.s[0] * s, f.p[1] + 1, f.p[2] + f.s[2] * s],
            0.12,
            0.12,
            false,
          );
          if (i % 4 === 2)
            mb.cyl(f.p[0] + f.s[0] * s, 0.05, f.p[2] + f.s[2] * s, 0.16, f.p[1] - 0.3, 6, { cap: false });
        });
      }
      for (let i = 0; i < 5; i++) shrub(mb, ix + cos(i * 1.2 + 1) * 6.8, 0.6, iz + sin(i * 1.2 + 1) * 6.8, 1, r);
    }
  }
  // giant screen and tote board on steel frames, facing the stand
  const sx = -70,
    sz = 52;
  mb.setSeed(85)
    .use(0xdfe5ea, M.METAL_PANEL)
    .box(sx - 35, 5, sz - 1.6, sx + 35, 17.6, sz, 'xXyYzZ');
  mb.use(0xffffff, M.SCREEN).quad(
    [sx - 33.6, 5.9, sz + 0.12],
    [sx + 33.6, 5.9, sz + 0.12],
    [sx + 33.6, 16.8, sz + 0.12],
    [sx - 33.6, 16.8, sz + 0.12],
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
  );
  for (let i = 0; i < (lod ? 3 : 9); i++) {
    const x = sx - 32 + (i * 64) / (lod ? 2 : 8);
    mb.use(0xb8c4ce, M.METAL_PANEL).cbox(x, 0, sz - 0.9, 0.7, 5, 0.7, 'xXzZ');
    if (!lod)
      mb.beam([x, 0, sz - 8], [x, 13, sz - 1.7], 0.4, 0.4, false).beam(
        [x, 6.4, sz - 4.9],
        [x, 5.4, sz - 1.7],
        0.25,
        0.25,
        false,
      );
  }
  mb.use(0x3f5a78, M.METAL_PANEL).box(sx + 44, 3.4, sz - 1.2, sx + 72, 13, sz, 'xXyYzZ');
  if (lod) return;
  for (const x of [sx + 47, sx + 58, sx + 69])
    mb.use(0xb8c4ce, M.METAL_PANEL).cbox(x, 0, sz - 0.6, 0.5, 3.4, 0.5, 'xXzZ');
  for (let i = 0; i < 6; i++)
    for (let k = 0; k < 9; k++)
      mb.use(k === 0 ? 0xf7c948 : i % 2 ? 0x9ff0c0 : 0xffb08a, M.EMISSIVE, 110).box(
        sx + 45.4 + k * 2.9,
        4.2 + i * 1.4,
        sz + 0.06,
        sx + 45.4 + k * 2.9 + r.f(1.2, 2.2),
        5 + i * 1.4,
        sz + 0.06,
        'Z',
      );
  mb.use(0xffffff, M.EMISSIVE, 40);
  letters(mb, 'AYAKAWA', sx, 18.2, sz - 0.6, 2.2, 0.4, 0.35);
  // tunnel portals from the stand, playground, tents, hedge maze, bridge
  for (const x of [-190, 60]) {
    mb.setSeed(88)
      .use(0xe9ece9, M.CONCRETE)
      .box(x - 5, 0, 26, x + 5, 3.8, 42, 'xXYZ')
      .box(x - 5, 0, 26, x - 3.6, 3.8, 26, 'z')
      .box(x + 3.6, 0, 26, x + 5, 3.8, 26, 'z')
      .box(x - 3.6, 3, 26, x + 3.6, 3.8, 26, 'z');
    mb.use(0x5a6880).box(x - 3.6, 0, 26.05, x + 3.6, 3, 26.05, 'z');
    mb.use(0x7fbf63, M.LEAVES).box(x - 4.6, 3.8, 26.6, x + 4.6, 4.3, 41.6);
    mb.use(0xeadcc4, M.PAVING).box(x - 4, y + 0.03, 19, x + 4, y + 0.03, 25.9, 'Y');
    for (let i = 0; i < 6; i++) person(mb, x + r.f(-3, 3), y + 0.03, r.f(19, 25), r.f(0, 6), r);
  }
  for (let i = 0; i < 5; i++) {
    const x = -330 + i * 13,
      z = 36 + (i % 2) * 7;
    mb.setSeed(90 + i)
      .use(SILK[i])
      .sphere(x, 0, z, 4.4 - i * 0.4, 14, 5, { half: true, sy: 0.75 });
    if (i < 4)
      mb.use(0xfaf7ee).tube(
        [
          [x + 3, 2.8, z],
          [x + 7, 3.6, z + 1],
          [x + 10, 2.6, z + 2],
        ],
        0.9,
        8,
      );
  }
  mb.use(0xf2c14e, M.PLAIN).beam([-268, 0, 32], [-262, 5, 32], 1.4, 0.2).cbox(-260, 4.8, 32, 3.4, 0.3, 3.4, 'xXyYzZ');
  for (const [a, b] of [
    [-1.4, -1.4],
    [1.4, -1.4],
    [-1.4, 1.4],
    [1.4, 1.4],
  ])
    mb.use(0x5b93d0).cbox(-260 + a, 0, 32 + b, 0.25, 7.4, 0.25, 'xXzZ');
  mb.use(0xe8483f, M.ROOF_METAL).hip(-261.7, 30.3, -258.3, 33.7, 7.4, 1.8);
  for (let i = 0; i < 12; i++) {
    const x = 90 + (i % 6) * 9,
      z = 30 + floor(i / 6) * 9;
    mb.setSeed(95 + i);
    for (let k = 0; k < 4; k++)
      mb.use(k % 2 ? 0xfaf7ee : SILK[(i + 1) % 8]).cyl(x, 2.4, z, 3.4, 1.5, 1, {
        r1: 0.05,
        cap: false,
        a0: (k + 0.5) * (PI / 2),
        a1: (k + 1.5) * (PI / 2),
      });
    for (const a of [0, 1, 2, 3])
      mb.use(0xf4f1ea).cyl(x + cos(((a + 0.5) * PI) / 2) * 3.2, 0, z + sin(((a + 0.5) * PI) / 2) * 3.2, 0.06, 2.45, 4, {
        cap: false,
      });
    for (let k = 0; k < 3; k++) person(mb, x + r.f(-2, 2), 0, z + r.f(-2, 2), r.f(0, 6), r);
  }
  const mx = 235,
    mz = -118;
  mb.setSeed(99);
  for (let k = 0; k < 5; k++) {
    const a = 4 + k * 3.6,
      g = (k % 4) * (PI / 2) + 0.4,
      n = 8 + k * 6;
    for (let i = 0; i < n; i++) {
      const q = g + (i / n) * (TAU - 0.5),
        q2 = g + ((i + 1) / n) * (TAU - 0.5);
      hedge(mb, mx + cos(q) * a, mz + sin(q) * a, mx + cos(q2) * a, mz + sin(q2) * a, 0, 2, 0.9, 0x5ba35a);
    }
  }
  mb.use(0xf4efe6, M.STONE).cyl(mx, 0, mz, 1.6, 0.6, 10);
  for (let i = 0; i < 6; i++)
    mb.cyl(mx + cos(i * 1.047) * 1.3, 0.6, mz + sin(i * 1.047) * 1.3, 0.12, 2.6, 6, { cap: false });
  mb.use(0x4fae86, M.ROOF_METAL).cyl(mx, 3.2, mz, 1.9, 1.2, 12, { r1: 0.05, cap: false, capBottom: true });
  for (const w of Wk)
    w.forEach((p, i) => {
      if (i % 5 === 2 && i < w.length - 1) {
        const q = w[i + 1],
          l = hypot(q[0] - p[0], q[1] - p[1]) || 1,
          nx = (q[1] - p[1]) / l,
          nz = -(q[0] - p[0]) / l;
        mb.setSeed(3);
        lampPost(mb, p[0] + nx * 3.7, p[1] + nz * 3.7, 0, 4.4, 0x4f7a68);
        if (i % 10 === 2) bench(mb, p[0] - nx * 3.8, p[1] - nz * 3.8, Math.atan2(nx, nz), 0);
      }
      if (r.chance(0.42)) person(mb, p[0] + r.f(-2.4, 2.4), y, p[1] + r.f(-2.4, 2.4), r.f(0, 6), r);
    });
}

// ------------------------------------------------------------------------------------------------ stable village (x 445..640)
function stables(mb, lod, r, out) {
  const y = lod ? 0.14 : 0.06;
  mb.setSeed(111).use(0xd6cbb6, M.GRAVEL).box(444, y, -302, 640, y, 172, 'Y');
  mb.use(0xb9bfc6, M.ASPHALT);
  const y2 = y + (lod ? 0.12 : 0.05);
  mb.box(538, y2, -300, 548, y2, 184, 'Y');
  mb.box(430, y2, 79, 538, y2, 83.5, 'Y');
  let k = 0;
  if (!lod) {
    mb.setSeed(112).use(0xf8f8f4);
    for (let z = -296; z < 180; z += 9) mb.box(542.92, y2 + 0.03, z, 543.08, y2 + 0.03, z + 4.5, 'Y');
    for (let i = 0; i < 14; i++) {
      const z = -290 + i * 31 + 21.7,
        s = i % 2 ? 1 : -1,
        tub = 543 - s * 7.4;
      lampPost(mb, 543 + s * 6.4, z - 15, y, 5, 0x4f7a68);
      for (const q of [-1, 1])
        if (i !== 11 || q > 0)
          out.inst(
            ['tree_sakura', 'tree_ginkgo', 'tree_round_s'][(i + (q > 0 ? 1 : 0)) % 3],
            543 + q * 7.8,
            y,
            z,
            r.f(0, 6),
            0.62,
            r.i(0, 99),
          );
      mb.setSeed(i)
        .use(0xc98f5e, M.WOOD)
        .cyl(tub, y, z - 16, 0.8, 0.6, 10, { r1: 0.95 });
      for (let c = 0; c < 4; c++)
        mb.use([0xf2a9c0, 0xf7c948, 0xe8607a, 0xfaf7ee][(c + i) % 4], M.LEAVES).sphere(
          tub + cos(c * 1.57) * 0.42,
          y + 0.6,
          z - 16 + sin(c * 1.57) * 0.42,
          0.42,
          5,
          2,
          { half: true },
        );
    }
  }
  for (let row = 0; row < 14; row++)
    for (const s of [0, 1]) {
      const z = -290 + row * 31,
        xa = s ? 554 : 452,
        xb = xa + 80,
        w = 12.5,
        kind = (row * 2 + s * 3) % 9;
      k++;
      const c = r.pick([0xf4efe2, 0xe9dcc6, 0xf6ead9, 0xe3e8ea]),
        rf = r.pick([0xb5614c, 0x5f8f78, 0x5f6f88, 0xb5614c, 0x8c5f4e]),
        n = 13;
      mb.setSeed(r.i(0, 255));
      if (kind === 4) {
        // hot walkers and sand pen
        mb.use(0xdcc3a0, M.SAND).box(xa, y2, z, xb, y2, z + 20, 'Y');
        if (lod) continue;
        railing(
          mb,
          [
            [xa, z],
            [xb, z],
            [xb, z + 20],
            [xa, z + 20],
            [xa, z],
          ],
          0,
          1.4,
          0xf4f1ea,
          { step: 4, t: 0.11, mat: M.WOOD },
        );
        for (const e of [18, 58]) {
          const X = xa + e,
            Z = z + 10;
          mb.use(0x5b93d0, M.METAL_PANEL).cyl(X, y2, Z, 0.5, 3.2, 10);
          for (let i = 0; i < 5; i++) {
            const a = i * 1.2566;
            mb.beam([X, 3.1, Z], [X + cos(a) * 7, 2.7, Z + sin(a) * 7], 0.16, 0.16);
            if (i !== 2) horse(mb, X + cos(a) * 7.2, y2, Z + sin(a) * 7.2, -a, r, { gait: 0.2 });
          }
        }
        horse(mb, xa + 38, y2, z + 6, 1, r, { rider: 0x2f6fc8 });
        continue;
      }
      if (kind === 7) {
        // clinic and quarters
        mb.facadeBox(
          xa,
          z,
          xa + 34,
          z + 12,
          0,
          6.6,
          { f: M.WIN_PUNCHED, b: M.WIN_PUNCHED, l: M.WIN_SMALL, r: M.WIN_SMALL },
          3.4,
          3.3,
          c,
        );
        mb.use(rf, M.ROOF_TILE).hip(xa, z, xa + 34, z + 12, 6.6, 2.6, { over: 0.6 });
        mb.facadeBox(
          xa + 42,
          z,
          xb,
          z + 11,
          0,
          9.6,
          { f: M.BALCONY_RAIL, b: M.GALLERY, l: M.WIN_SMALL, r: M.WIN_SMALL },
          4.2,
          3.2,
          0xf2e4d0,
        );
        if (lod) mb.use(0xb9c2c6).box(xa + 42, 9.6, z, xb, 9.6, z + 11, 'Y');
        else {
          mb.use(0xf2e4d0, M.CONCRETE).flatRoof(xa + 42, z, xb, z + 11, 9.6, { ph: 0.8 });
          for (let i = 0; i < 5; i++)
            out.inst(
              r.pick(['car_kei', 'truck_kei', 'car_wagon']),
              xa + 46 + i * 7,
              y,
              z + 16,
              r.sign() > 0 ? 0 : PI,
              1,
              r.i(0, 99),
            );
        }
        continue;
      }
      // stable block: boxes on both long sides under a wide roof with a ventilated ridge
      const h = 3.6;
      mb.use(c, M.WOOD).box(xa, 0, z, xb, h, z + w, 'xXzZ');
      mb.use(rf, M.ROOF_METAL).gable(xa, z, xb, z + w, h, 3.1, {
        axis: 'x',
        over: lod ? 0.8 : 1.6,
        th: 0.2,
        gableHex: c,
        gableMat: M.WOOD,
      });
      if (lod) continue;
      const zc = z + w / 2;
      mb.use(c, M.WOOD).box(xa + 6, h + 2.7, zc - 1.1, xb - 6, h + 4, zc + 1.1, 'xXzZ');
      mb.use(rf, M.ROOF_METAL).gable(xa + 6, zc - 1.1, xb - 6, zc + 1.1, h + 4, 0.7, {
        axis: 'x',
        over: 0.4,
        gableHex: c,
        gableMat: M.WOOD,
      });
      for (const f of [0, 1])
        for (let i = 0; i < n; i++) {
          const x = xa + 2.6 + (i * 74.8) / (n - 1),
            zz = f ? z + w + 0.05 : z - 0.05,
            F = f ? 'Z' : 'z',
            d = f ? 0.06 : -0.06;
          mb.use(0x4f5c70).box(x - 0.75, 1.3, zz, x + 0.75, 2.5, zz, F);
          mb.use(0x5f8f78, M.WOOD)
            .box(x - 0.8, 0.05, zz + d, x + 0.8, 1.3, zz + d, F)
            .box(x + 0.85, 1.35, zz + d, x + 1.9, 2.45, zz + d, F);
          if (r.chance(0.34)) {
            const cc = r.pick(COAT);
            mb.use(cc)
              .beam([x, 1.55, zz - (f ? 0.1 : -0.1)], [x, 2.05, zz + (f ? 0.7 : -0.7)], 0.22, 0.36, false)
              .beam([x, 2.12, zz + (f ? 0.6 : -0.6)], [x, 1.78, zz + (f ? 1.05 : -1.05)], 0.18, 0.22);
          }
        }
      mb.use(0x8f6a4a, M.WOOD)
        .box(xb + 0.05, 0, zc - 1.8, xb + 0.05, 3, zc + 1.8, 'X')
        .box(xa - 0.05, 0, zc - 1.8, xa - 0.05, 3, zc + 1.8, 'x');
      mb.use(0xd9b27c, M.WOOD).cbox(xa + r.f(8, 30), y, z + w + 4.2, 3.2, 1.3, 1.6);
      mb.use(0x5b93d0, M.METAL_PANEL).cyl(xa + r.f(36, 70), y, z + w + 4.4, 0.8, 1.7, 10);
      if (r.chance(0.6)) {
        const X = xa + r.f(10, 70);
        horse(mb, X, y, z + w + 6.6, r.f(0, 6), r);
        person(mb, X + 1.4, y, z + w + 7, r.f(0, 6), r);
      }
      if (r.chance(0.35)) out.inst('truck_box', xa + r.f(10, 60), y, z + w + 8, PI / 2, 1, r.i(0, 99));
    }
  // feed store with silos at the south end
  mb.setSeed(118);
  mb.facadeBox(556, 146, 626, 166, 0, 8, { f: M.SHUTTER, b: M.CORRUGATED, l: M.LOUVER, r: M.LOUVER }, 6, 7.9, 0xdfe6e2);
  mb.use(0x8fb8a4, M.ROOF_METAL).gable(556, 146, 626, 166, 8, 3, { axis: 'x', over: 0.6, gableHex: 0xdfe6e2 });
  for (let i = 0; i < 3; i++) {
    mb.use(0xe8ecf0, M.CORRUGATED).cyl(500 + i * 8, 0, 154, 3.2, 10, lod ? 8 : 18, { cap: false });
    mb.use(0xcfd6dc, M.ROOF_METAL).cyl(500 + i * 8, 10, 154, 3.5, 2.2, lod ? 8 : 18, { r1: 0.3 });
  }
}

// ------------------------------------------------------------------------------------------------ ground, edge, trees, lights
function ground(mb, lod, L) {
  const w = L.w / 2,
    d = L.d / 2;
  mb.setSeed(1).use(0xcfd3d0, M.CONCRETE).box(-w, -2, -d, w, 0, d, 'xXzZ');
  mb.use(0x8fca74, M.GRASS).box(-w, 0, -d, w, 0, d, 'Y');
}
const keepOut = (x, z, m) => {
  const q = rad(x, z);
  if (q > J_IN - 3 - m && q < R_OUT + 4 + m) return true;
  if (q <= J_IN)
    return (
      PONDS.some((p) => hypot((x - p[0]) / (p[2] * 1.28 + m), (z - p[1]) / (p[3] * 1.28 + m)) < 1) ||
      hypot(x + 95, z + 78) < 30 + m ||
      (z > 14 && x > -350 && x < 200) ||
      (x > -480 - m && x < -400 + m && z > -114 && z < -28) ||
      (x > 296 - m && z > -122 && z < -80) ||
      hypot(x - 235, z + 118) < 21 + m ||
      WALKS.some((w) => {
        const c = curve2(w, 4);
        return c.some((p) => hypot(p[0] - x, p[1] - z) < 7 + m);
      })
    );
  return (
    (x > 438 - m && z < 188 + m) ||
    (x > -336 - m && z > 150 - m && x < 190 + m) ||
    (x > 190 - m && z > 192 - m) ||
    (x < -466 + m && z > 210 - m) ||
    hypot((x + 400) / (33 + m), (z - 250) / (23 + m)) < 1
  );
};
function greenery(mb, lod, r, out, L) {
  const w = L.w / 2,
    d = L.d / 2,
    T = ['tree_zelkova', 'tree_camphor', 'tree_round_s', 'tree_sakura', 'tree_pine', 'tree_ginkgo'],
    put = [];
  if (lod) {
    let n = 0;
    for (let k = 0; k < 2000 && n < 74; k++) {
      const x = r.f(-w + 8, w - 8),
        z = r.f(-d + 8, d - 8);
      if (keepOut(x, z, 4)) continue;
      n++;
      mb.setSeed(k & 255)
        .use(r.pick([0x6fb45c, 0x5ba35a, 0x7fbf63, 0xf2a9c0]), M.LEAVES)
        .sphere(x, 6, z, r.f(5, 8.5), 5, 3);
    }
    mb.use(0x5ba35a, M.LEAVES)
      .box(-w + 1, 0, -d + 1, w - 1, 4, -d + 5)
      .box(-w + 1, 0, -d + 5, -w + 5, 4, 210)
      .box(w - 5, 0, -d + 5, w - 1, 4, 190);
    return;
  }
  for (let k = 0; k < 9000 && put.length < 330; k++) {
    const x = r.f(-w + 7, w - 7),
      z = r.f(-d + 7, d - 7),
      inn = rad(x, z) < J_IN;
    if (inn && r.chance(0.3)) continue;
    if (keepOut(x, z, 2) || put.some((p) => hypot(p[0] - x, p[1] - z) < 7.5)) continue;
    put.push([x, z]);
    out.inst(
      r.weighted(T, inn ? [2, 1, 3, 5, 1.5, 0] : [5, 3, 1, 3, 1, 1]),
      x,
      0,
      z,
      r.f(0, 6),
      r.f(0.65, 1.05),
      r.i(0, 999),
    );
    if (r.chance(0.35)) shrub(mb, x + r.f(-3, 3), 0, z + r.f(-3, 3), r.f(0.6, 1.3), r);
  }
  // boundary: hedge and mesh fence, rows of trees along the back and the stable edge
  const F = [
    [
      [-w + 1.2, d - 1.2],
      [-w + 1.2, -d + 1.2],
      [w - 1.2, -d + 1.2],
      [w - 1.2, d - 1.2],
    ],
  ];
  mb.setSeed(121);
  for (const l of F) railing(mb, l, 0, 2.2, 0xe8ecea, { step: 5, t: 0.09 });
  for (const [a, b] of [
    [
      [-w + 3, 205],
      [-w + 3, -d + 3],
    ],
    [
      [-w + 4, -d + 3],
      [440, -d + 3],
    ],
    [
      [w - 3, -d + 4],
      [w - 3, 190],
    ],
  ]) {
    hedge(mb, ...a, ...b, 0, 1.6, 1.4);
    const n = floor(hypot(b[0] - a[0], b[1] - a[1]) / 15);
    for (let i = 0; i <= n; i++) {
      const x = lerp(a[0], b[0], i / n),
        z = lerp(a[1], b[1], i / n);
      if (rad(x, z) > R_OUT + 5.5)
        out.inst(i % 4 ? 'tree_zelkova' : 'tree_sakura', x, 0, z, r.f(0, 6), r.f(0.55, 0.75), r.i(0, 999));
    }
  }
  for (const [a, b] of [
    [
      [-460, d - 2.6],
      [-340, d - 2.6],
    ],
    [
      [190, 191],
      [430, 191],
    ],
  ])
    hedge(mb, ...a, ...b, 0, 1.2, 1.1);
}
function lights(mb, lod) {
  // floodlight masts for evening racing
  for (const [i, [x, z]] of [
    [-330, 157],
    [235, 157],
    [-560, -210],
    [-650 + 8, -60],
    [370, -240],
    [-200, -303],
    [0, -303],
    [200, -303],
  ].entries()) {
    const h = 34,
      yaw = Math.atan2(CX * 0.4 + x * 0.6 - x, CZ - z);
    mb.setSeed(130 + i)
      .use(0xe8ecf0, M.METAL_PANEL)
      .cyl(x, 0, z, lod ? 0.9 : 0.62, h, lod ? 4 : 10, { r1: lod ? 0.6 : 0.34, cap: false });
    mb.push().translate(x, h, z).rotateY(yaw).rotateX(0.35);
    mb.box(-4.2, -2.4, -0.3, 4.2, 2.4, 0, 'xXyYzZ');
    if (lod) mb.use(0xfff8e6, M.EMISSIVE, 80).box(-3.8, -2, 0.12, 3.8, 2, 0.12, 'Z');
    else
      for (let a = 0; a < 6; a++)
        for (let b = 0; b < 3; b++)
          mb.use(0xfff8e6, M.EMISSIVE, 80).box(
            -3.9 + a * 1.32,
            -2.1 + b * 1.45,
            0,
            -2.75 + a * 1.32,
            -0.85 + b * 1.45,
            0.22,
            'xXyYZ',
          );
    mb.pop();
    if (!lod) mb.use(0xcbd3da, M.CONCRETE).cbox(x, 0, z, 2.2, 0.8, 2.2);
  }
}
export default {
  build(mb, lod, rng, { out, landmark }) {
    const r = (t) => new Rng((rng.s ^ (t * 2654435761)) >>> 0);
    ground(mb, lod, landmark);
    track(mb, lod, r(1));
    grandstand(mb, lod, r(2));
    apron(mb, lod, r(3));
    townSide(mb, lod, r(4), out, landmark);
    infield(mb, lod, r(5));
    stables(mb, lod, r(6), out);
    greenery(mb, lod, r(7), out, landmark);
    lights(mb, lod);
    if (!lod) race(mb, out, r(9));
  },
};
