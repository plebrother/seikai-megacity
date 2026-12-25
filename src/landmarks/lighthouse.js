// 泊岛灯塔 Tomari Lighthouse: white masonry tower with lantern, keeper's house, sea shrine and garden on the island top.
// Pad 50 x 50 m, y = 0 is the ground. The gate is in the middle of the front (+z); tower in the axis, house west, shrine east.
import { M } from '../../core/matids.js';
import { planter } from '../../core/plantkit.js';
import { bar, bush, hedge, lampPost, railing, range, text, tree } from './rainbow_bridge.js';

const WHITE = 0xf7f5ef,
  TRIM = 0xe6eaec,
  STONE = 0xd9d5ca,
  STONE2 = 0xc4c3bb,
  VERD = 0x7fbfae,
  RED = 0xb5614c,
  WOOD = 0xb98a5e,
  WOOD2 = 0x8f6a4a,
  VERM = 0xe0563a,
  BLUE = 0x5d8fc0,
  LIGHT = 0xffefc2;
const TX = 0,
  TZ = -9,
  TAU = Math.PI * 2;
const rad = (y) => 2.7 + 1.35 * Math.max(0, (19.6 - y) / 18.4) ** 1.8; // shaft radius, a little entasis at the foot
const at = (mb, x, y, z, yaw, f) => {
  mb.push().translate(x, y, z).rotateY(yaw);
  f();
  mb.pop();
};

/** Gable roof with closed undersides at both gable overhangs. */
function roof(mb, x0, z0, x1, z1, y0, rise, o) {
  mb.gable(x0, z0, x1, z1, y0, rise, o);
  const X = o.axis === 'x',
    [a0, a1, b0, b1] = X ? [x0, x1, z0, z1] : [z0, z1, x0, x1],
    m = (b0 + b1) / 2,
    k = (rise / (b1 - b0)) * 2,
    y = (b) => y0 + rise - Math.abs(b - m) * k - 0.02;
  mb.use(TRIM, M.WOOD);
  for (const [p, q] of [
    [a0 - o.over + 0.02, a0],
    [a1, a1 + o.over - 0.02],
  ])
    for (const [b, c] of [
      [b0 - o.over + 0.02, m],
      [m, b1 + o.over - 0.02],
    ]) {
      const V = X
        ? [
            [p, y(b), b],
            [q, y(b), b],
            [q, y(c), c],
            [p, y(c), c],
          ]
        : [
            [b, y(b), p],
            [c, y(c), p],
            [c, y(c), q],
            [b, y(b), q],
          ];
      mb.quad(...V);
    }
}
/** Sash window with frame, sill, glazing bars and optional shutters; drawn at the origin on a wall facing +z. */
function sash(mb, w, h, { shutters = 0, arch = false } = {}) {
  mb.use(TRIM, M.PLAIN)
    .box(-w / 2 - 0.12, -0.12, 0, w / 2 + 0.12, h + 0.12, 0.07, 'xXyYZ')
    .box(-w / 2 - 0.2, -0.24, 0, w / 2 + 0.2, -0.12, 0.2, 'xXyYZ')
    .use(0x86bfe4, M.GLASS)
    .box(-w / 2, 0, 0.07, w / 2, h, 0.1, 'Z');
  mb.use(LIGHT, M.EMISSIVE, 0)
    .box(-w / 2 + 0.06, 0.06, 0.1, w / 2 - 0.06, h * 0.46, 0.13, 'Z')
    .use(WHITE, M.PLAIN)
    .box(-0.03, 0, 0.13, 0.03, h, 0.17, 'xXZ')
    .box(-w / 2, h * 0.5 - 0.03, 0.13, w / 2, h * 0.5 + 0.03, 0.16, 'yYZ');
  if (arch) mb.use(TRIM, M.PLAIN).box(-w / 2 - 0.3, h + 0.12, 0, w / 2 + 0.3, h + 0.34, 0.22, 'xXyYZ');
  if (shutters)
    for (const s of [-1, 1]) {
      const a = s * (w / 2 + 0.14),
        b = s * (w / 2 + 0.14 + w * 0.48);
      mb.use(shutters, M.WOOD).box(Math.min(a, b), -0.08, 0, Math.max(a, b), h + 0.08, 0.06, 'xXyYZ');
    }
}
function door(mb, w, h, hex) {
  mb.use(TRIM, M.PLAIN)
    .box(-w / 2 - 0.16, 0, 0, w / 2 + 0.16, h + 0.16, 0.08, 'xXYZ')
    .use(hex, M.WOOD)
    .box(-w / 2, 0, 0.08, w / 2, h, 0.12, 'Z')
    .use(0xd9b04a, M.PLAIN)
    .cbox(w / 2 - 0.16, h * 0.45, 0.16, 0.08, 0.16, 0.08, 'xXyYZ');
}

// ------------------------------------------------------------------------------------------------- tower
function tower(mb, lod) {
  const n = lod ? 12 : 36;
  mb.push().translate(TX, 0, TZ);
  mb.use(STONE, M.STONE)
    .push()
    .rotateY(Math.PI / 8)
    .cyl(0, 0, 0, 5.4, 0.55, 8)
    .pop();
  mb.use(TRIM, M.STONE).cyl(0, 0.55, 0, 4.45, 0.7, n);
  const Y = lod ? [1.25, 5, 11, 19.6] : [1.25, 2.2, 3.4, 4.8, 6.4, 8.2, 10.2, 12.6, 15, 17.3, 19.6];
  mb.use(WHITE, M.PLASTER);
  for (let i = 1; i < Y.length; i++)
    mb.cyl(0, Y[i - 1], 0, rad(Y[i - 1]), Y[i] - Y[i - 1], n, { r1: rad(Y[i]), cap: false });
  // cornice, gallery, watch room, lantern gallery
  mb.use(TRIM, M.PLASTER)
    .cyl(0, 19.6, 0, 2.95, 0.3, n, { capBottom: true })
    .cyl(0, 19.9, 0, 2.75, 0.9, n, { r1: 3.5, cap: false });
  mb.use(WHITE, M.PLASTER).cyl(0, 20.8, 0, 4.15, 0.32, n, { capBottom: true });
  mb.cyl(0, 21.12, 0, 2.35, 1.7, n, { cap: false });
  mb.use(TRIM, M.PLASTER).cyl(0, 22.82, 0, 2.95, 0.2, n, { capBottom: true });
  mb.use(WHITE, M.PLAIN).cyl(0, 23.02, 0, 1.86, 0.75, n, { cap: true });
  // lens
  mb.use(LIGHT, M.EMISSIVE, 110)
    .cyl(0, 23.77, 0, 0.75, 0.5, lod ? 8 : 18, { r1: 1.02, cap: false })
    .cyl(0, 24.27, 0, 1.02, 0.85, lod ? 8 : 18, { cap: false })
    .cyl(0, 25.12, 0, 1.02, 0.5, lod ? 8 : 18, { r1: 0.7 });
  // roof
  mb.use(VERD, M.ROOF_METAL)
    .cyl(0, 25.95, 0, 2.2, 0.28, n, { capBottom: true, cap: false })
    .sphere(0, 26.23, 0, 2.2, lod ? 10 : 28, lod ? 3 : 8, { half: true, sy: 0.72 });
  mb.cyl(0, 27.72, 0, 0.42, 0.5, 10).sphere(0, 28.45, 0, 0.36, lod ? 6 : 12, lod ? 3 : 8);
  mb.use(TRIM, M.PLAIN).cyl(0, 28.7, 0, 0.05, 1.7, 5);
  if (lod) {
    mb.use(0x7fa9c6, M.PLAIN);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      mb.cbox(Math.sin(a) * 1.8, 23.77, Math.cos(a) * 1.8, 0.16, 2.2, 0.16, 'xXzZ');
    }
    mb.use(0x6b95b8, M.PLAIN);
    for (const [y, a] of [
      [4, 0.5],
      [9, -0.4],
      [14, 0.4],
    ])
      at(mb, 0, y, 0, a, () => mb.box(-0.5, 0, rad(y) - 0.4, 0.5, 1.5, rad(y) + 0.12, 'xXYZ'));
    mb.pop();
    return;
  }
  // string courses, corbels, railings, glazing bars
  mb.use(TRIM, M.PLASTER);
  for (const y of [6.4, 12.6]) mb.cyl(0, y - 0.14, 0, rad(y) + 0.12, 0.28, n, { capBottom: true });
  for (let i = 0; i < 18; i++)
    at(mb, 0, 0, 0, (i / 18) * TAU, () => {
      mb.use(TRIM, M.PLASTER)
        .box(-0.16, 20.15, 2.7, 0.16, 20.8, 3.95, 'xXyZ')
        .box(-0.13, 19.75, 2.7, 0.13, 20.15, 3.3, 'xXyZ');
    });
  const ring = (r, y, k) =>
    Array.from({ length: k + 1 }, (_, i) => [Math.sin((i / k) * TAU) * r, y, Math.cos((i / k) * TAU) * r]);
  railing(mb, ring(4.02, 21.12, 24), 1.1, 1.1, WHITE);
  railing(mb, ring(2.84, 23.02, 16), 1.1, 0.95, WHITE);
  for (let i = 0; i < 12; i++)
    at(mb, 0, 0, 0, ((i + 0.5) / 12) * TAU, () => {
      mb.use(WHITE, M.PLAIN).cbox(0, 23.77, 1.8, 0.09, 2.2, 0.09, 'xXzZ');
    });
  const q = ring(1.8, 24.85, 24);
  mb.use(WHITE, M.PLAIN);
  for (let i = 1; i < q.length; i++) bar(mb, q[i - 1], q[i], 0.07, 0.07);
  for (let i = 0; i < 14; i++)
    at(mb, 0, 0, 0, (i / 14) * TAU, () => mb.use(0x6c93a8, M.PLAIN).cbox(0, 24.27, 1.04, 0.05, 0.85, 0.05, 'xXZ'));
  mb.use(0x6c93a8, M.PLAIN).cyl(0, 24.62, 0, 1.07, 0.1, 18, { cap: false });
  mb.use(VERD, M.ROOF_METAL);
  for (let i = 0; i < 12; i++) {
    const P = range(0.1, 1.45, 0.27).map((t) => [
      Math.cos(t) * 2.23 * Math.sin((i / 12) * TAU),
      26.23 + Math.sin(t) * 2.23 * 0.72,
      Math.cos(t) * 2.23 * Math.cos((i / 12) * TAU),
    ]);
    mb.tube(P, 0.045, 4);
  }
  // weather vane: a tern
  mb.use(0x55708a, M.PLAIN);
  bar(mb, [-0.9, 29.7, 0], [0.9, 29.7, 0], 0.05, 0.05);
  for (const s of [1, -1]) {
    const f = (a, b, c) => (s > 0 ? mb.tri(a, b, c) : mb.tri(c, b, a)),
      z = s * 0.02;
    f([0.5, 29.5, z], [1.05, 29.7, z], [0.5, 29.9, z]);
    f([-0.9, 29.72, z], [0.1, 30.0, z], [-0.35, 30.55, z]);
    f([-0.95, 29.72, z], [-0.55, 29.8, z], [-1.05, 30.0, z]);
  }
  // windows climbing with the stair, door with porch and steps
  [
    [3.7, 0.75],
    [6.9, 2.1],
    [9.6, 3.4],
    [12.9, 4.8],
    [16, 6.0],
  ].forEach(([y, a]) =>
    at(mb, 0, y, 0, a, () => {
      mb.use(TRIM, M.PLASTER)
        .box(-0.56, -0.24, rad(y) - 0.6, 0.56, 1.56, rad(y) - 0.02, 'xXYZ')
        .push()
        .translate(0, 0, rad(y) - 0.02);
      sash(mb, 0.75, 1.4, { arch: true });
      mb.pop();
      mb.use(TRIM, M.PLASTER).box(-0.5, -0.5, rad(y) - 0.5, 0.5, -0.24, rad(y) + 0.1, 'xXyYZ');
    }),
  );
  for (let i = 0; i < 4; i++)
    at(mb, 0, 21.5, 0, (i / 4) * TAU + 0.6, () => {
      mb.translate(0, 0, 2.35);
      sash(mb, 0.7, 0.9);
    });
  mb.use(WHITE, M.PLASTER).box(-1.35, 1.25, 3.4, 1.35, 4.3, 5.2, 'xXZ');
  mb.use(RED, M.ROOF_TILE);
  roof(mb, -1.35, 3.6, 1.35, 5.2, 4.3, 0.9, { axis: 'z', over: 0.25, th: 0.12, gableHex: WHITE });
  at(mb, 0, 1.25, 5.2, 0, () => door(mb, 1.15, 2.2, 0x4a7fa8));
  mb.use(LIGHT, M.EMISSIVE, 50).cbox(0, 3.95, 5.32, 0.34, 0.34, 0.22);
  mb.use(STONE, M.STONE);
  for (let i = 0; i < 4; i++) mb.box(-1.7, 0, 5.2 + i * 0.36, 1.7, 1.25 - i * 0.31, 5.56 + i * 0.36, 'xXYZ');
  for (const s of [-1, 1]) {
    mb.box(s * 1.7, 0, 5.2, s * 2.0, 1.4, 6.7, 'xXYZ');
    mb.use(0x6c8296, M.PLAIN).cyl(s * 1.85, 1.4, 6.45, 0.05, 0.8, 6, { cap: false });
    mb.use(STONE, M.STONE);
  }
  mb.use(0x6c8296, M.PLAIN);
  for (const s of [-1, 1]) bar(mb, [s * 1.85, 2.2, 6.5], [s * 1.85, 2.4, 5.25], 0.07, 0.07);
  mb.use(0xd8c27a, M.PLAIN).box(-0.72, 4.5, 5.45, 0.72, 5.0, 5.52, 'xXyYZ');
  mb.pop();
  text(mb, '泊岛灯塔', TX, 4.75, TZ + 5.52, 0.3, 0, BLUE, false, M.PLAIN);
}

// ------------------------------------------------------------------------------------------------- keeper's house
function house(mb, lod, rng, out) {
  const x0 = -22.5,
    x1 = -14.5,
    z0 = 0,
    z1 = 13,
    h = 3.5;
  mb.use(STONE, M.STONE).box(x0 - 0.15, 0, z0 - 0.15, x1 + 0.15, 0.5, z1 + 0.15, 'xXzZY');
  mb.use(WHITE, M.PLASTER).box(x0, 0.5, z0, x1, h + 0.5, z1, 'xXzZ');
  mb.use(RED, M.ROOF_TILE);
  roof(mb, x0, z0, x1, z1, h + 0.5, 2.7, { axis: 'z', over: 0.55, th: 0.2, gableHex: WHITE });
  // cross wing to the west side of the yard and the verandah towards the court
  mb.use(WHITE, M.PLASTER)
    .box(-14.5, 0.5, 8.6, -11.6, 3.7, 12.6, 'XzZ')
    .use(STONE, M.STONE)
    .box(-14.35, 0, 8.45, -11.45, 0.5, 12.75, 'XzZY');
  mb.use(RED, M.ROOF_TILE);
  roof(mb, -16.2, 8.6, -11.6, 12.6, 3.7, 1.4, { axis: 'x', over: 0.45, th: 0.18, gableHex: WHITE });
  mb.use(WHITE, M.PLASTER)
    .box(-19.6, 5.6, 2.2, -18.7, 8.2, 3.2, 'xXzZ')
    .use(RED, M.BRICK)
    .box(-19.75, 8.2, 2.05, -18.55, 8.5, 3.35, 'xXyYzZ');
  mb.use(0x8ba6b8, M.ROOF_METAL)
    .quad([-12.3, 3.05, 8.45], [-12.3, 3.05, 0], [-14.45, 3.75, 0], [-14.45, 3.75, 8.45])
    .quad([-12.3, 3.05, 0], [-12.3, 3.05, 8.45], [-14.45, 3.72, 8.45], [-14.45, 3.72, 0]);
  if (lod) {
    mb.use(0x7fa9c6, M.PLAIN);
    for (const z of [2, 5, 10]) mb.box(x0 - 0.12, 1.5, z, x0, 2.8, z + 1.2, 'xzZY');
    for (const x of [-21, -17.3]) mb.box(x, 1.5, z1, x + 1, 2.8, z1 + 0.12, 'xXYZ');
    mb.use(LIGHT, M.EMISSIVE, 0);
    for (const z of [2, 5, 10]) mb.box(x0 - 0.24, 1.55, z + 0.1, x0 - 0.23, 2.1, z + 1.1, 'x');
    for (const x of [-21, -17.3]) mb.box(x + 0.1, 1.55, z1 + 0.23, x + 0.9, 2.1, z1 + 0.24, 'Z');
    for (const z of [1.6, 6.9]) mb.box(x1 + 0.11, 1.5, z - 0.5, x1 + 0.12, 2.8, z + 0.5, 'X');
    return;
  }
  mb.use(WOOD, M.WOOD).box(-14.35, 0, 0.1, -12.4, 0.42, 8.4, 'XzZ').box(-14.35, 0, 0.1, -12.4, 0.42, 8.4, 'Y');
  mb.use(WHITE, M.PLAIN);
  for (const z of [0.3, 2.9, 5.6, 8.2]) mb.cbox(-12.6, 0.42, z, 0.14, 2.62, 0.14, 'xXzZ');
  mb.box(-12.7, 2.86, 0.1, -12.5, 3.02, 8.4, 'xXyzZ');
  for (const [a, b] of [
    [0.3, 2.9],
    [5.6, 8.2],
  ])
    railing(
      mb,
      [
        [-12.6, 0.42, a + 0.12],
        [-12.6, 0.42, b - 0.12],
      ],
      0.8,
      0.9,
      WHITE,
      [0.45],
    );
  mb.use(STONE, M.STONE).box(-12.4, 0, 3.3, -11.9, 0.22, 5.2, 'XzZY');
  at(mb, x1, 0.52, 4.25, Math.PI / 2, () => door(mb, 1.05, 2.15, 0x4f8f86));
  const S = 0x6fa3b8;
  for (const z of [1.6, 6.9]) at(mb, x1, 1.5, z, Math.PI / 2, () => sash(mb, 1.1, 1.35, { shutters: S }));
  for (const z of [2, 5, 8, 11]) at(mb, x0, 1.5, z, -Math.PI / 2, () => sash(mb, 1, 1.35, { shutters: S }));
  for (const x of [-20.6, -16.8]) {
    at(mb, x, 1.5, z1, 0, () => sash(mb, 1.05, 1.35, { shutters: S }));
    at(mb, x, 1.5, z0, Math.PI, () => sash(mb, 1.05, 1.35, { shutters: S }));
  }
  at(mb, -18.5, 4.7, z1, 0, () => sash(mb, 0.8, 0.9));
  at(mb, -11.6, 1.4, 10.6, Math.PI / 2, () => sash(mb, 1.7, 1.4, { shutters: S }));
  at(mb, -13, 1.4, 12.6, 0, () => sash(mb, 0.9, 1.3));
  // life: rocker and table on the verandah, pots, laundry, garden, cistern, wood pile, bicycle
  mb.use(WOOD2, M.WOOD)
    .cbox(-13.5, 0.85, 6.6, 0.7, 0.06, 0.7)
    .cbox(-13.5, 0.42, 6.6, 0.1, 0.43, 0.1, 'xXzZ')
    .cbox(-13.6, 0.82, 7.6, 0.55, 0.07, 0.55)
    .cbox(-13.6, 0.42, 7.6, 0.45, 0.4, 0.45, 'xXzZ')
    .box(-13.87, 0.89, 7.33, -13.8, 1.45, 7.87);
  for (const z of [0.6, 2.2]) {
    mb.use(RED, M.PLAIN).cyl(-12.95, 0.42, z, 0.15, 0.3, 8, { r1: 0.2 });
    mb.use(0xf2a9c0, M.LEAVES).sphere(-12.95, 0.95, z, 0.3, 7, 4);
  }
  mb.use(WOOD2, M.WOOD);
  for (const z of [-7.4, -2]) mb.cbox(-20.6, 0, z, 0.12, 2.1, 0.12);
  mb.use(0xe8edf0, M.PLAIN);
  bar(mb, [-20.6, 1.95, -7.4], [-20.6, 1.95, -2], 0.03, 0.03);
  [0xf8f6f0, 0x8fc0e4, 0xf7d98a, 0xf2a9a0, 0xf8f6f0].forEach((c, i) =>
    mb.use(c, M.PLAIN).box(-20.625, 0.8 + rng.f(0, 0.3), -6.9 + i * 0.98, -20.575, 1.93, -6.15 + i * 0.98, 'xXyzZ'),
  );
  mb.use(0x9b7a5c, M.SOIL).box(-18.6, 0.02, -7.6, -13.2, 0.2, -1.8, 'xXYzZ');
  for (let i = 0; i < 4; i++)
    for (let k = 0; k < 8; k++)
      mb.use(rng.pick([0x7fbf63, 0x6fb45c, 0xa6d27c, 0xd97b4a]), M.LEAVES).sphere(
        -18 + i * 1.4,
        0.24,
        -7.1 + k * 0.7,
        rng.f(0.16, 0.3),
        5,
        3,
        { half: true },
      );
  hedge(mb, -18.9, -8, -12.9, -8, 0.02, 0.6, 0.4);
  mb.use(0xb9c8cf, M.CONCRETE)
    .cyl(-23.1, 0, -10.5, 1.1, 2, 16)
    .use(0x7d98a8, M.PLAIN)
    .cyl(-23.1, 2, -10.5, 1.16, 0.08, 16);
  for (let i = 0; i < 16; i++) {
    const y = 0.12 + (i % 4) * 0.24;
    mb.use(i & 1 ? 0xc99a68 : 0xb98a5e, M.WOOD)
      .push()
      .translate(-23.05 - 0.35, y, 6 + (i >> 2) * 0.25 + 8)
      .rotateZ(-Math.PI / 2)
      .cyl(0, 0, 0, 0.115, 0.7, 6, { capBottom: true })
      .pop();
  }
  out.inst('bicycle_parked', -11.0, 0.02, 10, 0, 1, 11);
}

// ------------------------------------------------------------------------------------------------- shrine
function shrine(mb, lod, rng) {
  mb.push().translate(17.2, 0, -14.5); // axis of the approach, +z towards the torii
  mb.use(STONE, M.STONE)
    .box(-4.6, 0, -4.6, 4.6, 0.9, 3.4, 'xXzZ')
    .use(0xe4dfd2, M.PAVING)
    .box(-4.6, 0, -4.6, 4.6, 0.9, 3.4, 'Y');
  const w = 2.1,
    z0 = -3.4,
    z1 = 0;
  mb.use(lod ? WOOD : WOOD2, M.WOOD).box(-w, 0.9, z0, w, 3.9, z1, 'xXzZ');
  // roof with a long curved front slope
  const P = [
      [-4.5, 3.75],
      [-3.6, 4.35],
      [-2.7, 5.3],
      [-2.0, 6.3],
      [-1.3, 5.45],
      [-0.3, 4.6],
      [0.9, 3.95],
      [2.3, 3.55],
    ],
    X = 3.1,
    t = 0.2;
  mb.use(VERD, M.ROOF_METAL);
  const R = lod ? [P[0], P[3], P[5], P[7]] : P;
  for (let i = 1; i < R.length; i++) {
    const [a, b] = R[i - 1],
      [c, d] = R[i];
    mb.use(VERD, M.ROOF_METAL)
      .quad([-X, d + t, c], [X, d + t, c], [X, b + t, a], [-X, b + t, a])
      .use(WOOD, M.WOOD)
      .quad([-X, b, a], [X, b, a], [X, d, c], [-X, d, c])
      .use(0xd8a94e, M.PLAIN)
      .quad([X, d, c], [X, b, a], [X, b + t, a], [X, d + t, c])
      .quad([-X, b, a], [-X, d, c], [-X, d + t, c], [-X, b + t, a]);
  }
  {
    const a = R[0],
      b = R[R.length - 1];
    mb.quad([X, a[1], a[0]], [-X, a[1], a[0]], [-X, a[1] + t, a[0]], [X, a[1] + t, a[0]]).quad(
      [-X, b[1], b[0]],
      [X, b[1], b[0]],
      [X, b[1] + t, b[0]],
      [-X, b[1] + t, b[0]],
    );
  }
  mb.use(0x6d9f92, M.ROOF_METAL).box(-X - 0.15, 6.25, -2.25, X + 0.15, 6.85, -1.75, 'xXyYzZ');
  const torii = (z, k) => {
    mb.use(VERM, M.PLAIN);
    for (const s of [-1, 1]) {
      mb.push()
        .translate(s * 1.75 * k, 0, z)
        .rotateZ(s * 0.045)
        .cyl(0, 0.3, 0, 0.2 * k, 4.1 * k, lod ? 6 : 12, { cap: false })
        .pop();
      mb.use(0x55606f, M.STONE)
        .cyl(s * 1.75 * k, 0, z, 0.32 * k, 0.42, lod ? 6 : 12)
        .use(VERM, M.PLAIN);
    }
    mb.cbox(0, 3.2 * k, z, 4.5 * k, 0.32 * k, 0.24 * k, 'xXyYzZ');
    const T = [-2.75, -1.5, 0, 1.5, 2.75].map((x) => [x * k, 4.35 * k + 0.055 * x * x * k]);
    for (let i = 1; i < T.length; i++) {
      const [a, b] = T[i - 1],
        [c, d] = T[i];
      for (const [dy, h, e, hex] of [
        [0, 0.3 * k, 0.2 * k, VERM],
        [0.3 * k, 0.16 * k, 0.28 * k, 0x4b5870],
      ]) {
        mb.use(hex, M.PLAIN)
          .quad([a, b + dy + h, z + e], [c, d + dy + h, z + e], [c, d + dy + h, z - e], [a, b + dy + h, z - e])
          .quad([a, b + dy, z + e], [c, d + dy, z + e], [c, d + dy + h, z + e], [a, b + dy + h, z + e])
          .quad([c, d + dy, z - e], [a, b + dy, z - e], [a, b + dy + h, z - e], [c, d + dy + h, z - e])
          .quad([a, b + dy, z - e], [c, d + dy, z - e], [c, d + dy, z + e], [a, b + dy, z + e]);
        if (i === 1) mb.quad([a, b + dy, z - e], [a, b + dy, z + e], [a, b + dy + h, z + e], [a, b + dy + h, z - e]);
        if (i === T.length - 1)
          mb.quad([c, d + dy, z + e], [c, d + dy, z - e], [c, d + dy + h, z - e], [c, d + dy + h, z + e]);
      }
    }
    mb.use(0x4b5870, M.PLAIN).cbox(0, 3.52 * k, z, 0.55 * k, 0.8 * k, 0.16 * k, 'xXzZ');
  };
  torii(13, 1);
  if (lod) {
    mb.pop();
    return;
  }
  torii(9.4, 0.8);
  // posts, steps, rope, bell, offering box, doors
  mb.use(WOOD, M.WOOD);
  for (const x of [-2.3, 2.3]) {
    mb.cbox(x, 0.9, 1.7, 0.24, 2.75, 0.24, 'xXzZ');
    for (const z of [z0, z1]) mb.cbox(x * 0.93, 0.9, z, 0.3, 3.05, 0.3, 'xXzZ');
  }
  mb.box(-2.7, 3.15, 1.6, 2.7, 3.4, 1.8, 'xXyYzZ');
  mb.use(STONE, M.STONE);
  for (let i = 0; i < 3; i++) mb.box(-1.6, 0, 3.4 + i * 0.36, 1.6, 0.68 - i * 0.22, 3.76 + i * 0.36, 'xXYZ');
  mb.use(0xe8c98f, M.WOOD).box(-1.5, 0.9, 0, 1.5, 3.2, 0.08, 'xXYZ');
  mb.use(WOOD2, M.PLAIN);
  for (let i = -5; i <= 5; i++) mb.cbox(i * 0.27, 0.95, 0.11, 0.06, 2.2, 0.06, 'xXZ');
  for (const y of [1.7, 2.5]) mb.box(-1.45, y, 0.08, 1.45, y + 0.07, 0.17, 'yYZ');
  mb.use(0xe9dcae, M.PLAIN).tube(
    range(-1.9, 1.9, 0.38).map((x) => [x, 3.0 - 0.16 * Math.cos(x * 0.8), 1.86]),
    0.13,
    7,
  );
  for (const x of [-1.1, 0, 1.1])
    mb.use(0xf8f6f0, M.PLAIN)
      .cbox(x, 2.25, 1.9, 0.2, 0.5, 0.03)
      .cbox(x + 0.13, 1.95, 1.9, 0.2, 0.38, 0.03);
  mb.use(0xe0b84e, M.PLAIN).sphere(0, 2.75, 1.25, 0.2, 9, 6).use(VERM, M.PLAIN).cyl(0, 1.5, 1.25, 0.05, 1.1, 6);
  mb.use(WOOD, M.WOOD).cbox(0, 0.9, 0.95, 1.5, 0.62, 0.62).use(WOOD2, M.PLAIN);
  for (let i = 0; i < 6; i++) mb.cbox(-0.6 + i * 0.24, 1.52, 0.95, 0.06, 0.05, 0.6);
  // stone lanterns, tern guardians, votive rack, water basin, fence
  for (const s of [-1, 1]) {
    const x = s * 2.6;
    mb.use(STONE2, M.STONE)
      .cyl(x, 0, 7.6, 0.42, 0.25, 6)
      .cyl(x, 0.25, 7.6, 0.16, 1.0, 8, { cap: false })
      .cyl(x, 1.25, 7.6, 0.2, 0.2, 6, { r1: 0.38, capBottom: true })
      .use(LIGHT, M.EMISSIVE, 60)
      .cbox(x, 1.45, 7.6, 0.36, 0.36, 0.36, 'xXzZ')
      .use(STONE2, M.STONE)
      .cyl(x, 1.81, 7.6, 0.56, 0.3, 6, { r1: 0.12, capBottom: true })
      .sphere(x, 2.2, 7.6, 0.12, 6, 4);
    mb.cbox(s * 2.6, 0, 5.2, 0.9, 0.9, 1.1);
    mb.use(0xe7e4da, M.STONE)
      .push()
      .translate(s * 2.6, 1.32, 5.2)
      .rotateX(0.35)
      .sphere(0, 0, 0, 0.42, 10, 7, { sy: 0.85 })
      .pop();
    for (const q of [-1, 1])
      mb.push()
        .translate(s * 2.6 + q * 0.38, 1.42, 5.05)
        .rotateX(0.45)
        .scale(0.35, 0.6, 1.5)
        .sphere(0, 0, 0, 0.42, 8, 5)
        .pop();
    mb.sphere(s * 2.6, 1.82, 5.5, 0.24, 9, 6)
      .use(0xe0a03a, M.PLAIN)
      .push()
      .translate(s * 2.6, 1.8, 5.7)
      .rotateX(Math.PI / 2)
      .cyl(0, 0, 0, 0.07, 0.3, 6, { r1: 0.01, cap: false })
      .pop();
  }
  mb.use(WOOD, M.WOOD)
    .cbox(-3.9, 0, 8.2, 0.12, 1.7, 0.12)
    .cbox(-3.9, 0, 10.4, 0.12, 1.7, 0.12)
    .box(-3.98, 1.05, 8.2, -3.82, 1.13, 10.4, 'xXyY')
    .box(-3.98, 1.5, 8.2, -3.82, 1.58, 10.4, 'xXyY')
    .box(-4.35, 1.7, 7.9, -3.45, 1.8, 10.7, 'xXyYzZ');
  for (let i = 0; i < 12; i++)
    mb.use(rng.pick([0xe8c98f, 0xf0d8a8, 0xdab47a]), M.PLAIN).cbox(
      -3.79,
      i % 2 ? 0.75 : 1.2,
      8.45 + (i >> 1) * 0.33,
      0.04,
      0.24,
      0.27,
    );
  mb.use(STONE2, M.STONE)
    .cbox(4.1, 0, 9.6, 1.0, 0.75, 1.8, 'xXzZY')
    .use(0x6fbcec, M.WATER_STILL)
    .box(3.72, 0.78, 8.82, 4.48, 0.78, 10.38, 'Y')
    .use(WOOD, M.WOOD);
  for (const [x, z] of [
    [3.35, 8.5],
    [4.85, 8.5],
    [3.35, 10.7],
    [4.85, 10.7],
  ])
    mb.cbox(x, 0, z, 0.13, 2.3, 0.13, 'xXzZ');
  mb.use(VERD, M.ROOF_METAL);
  roof(mb, 3.3, 8.45, 4.9, 10.75, 2.3, 0.65, { axis: 'z', over: 0.35, th: 0.1, gableHex: WOOD, gableMat: M.WOOD });
  mb.use(VERM, M.PLAIN);
  const F = [
    [-4.4, 3.2],
    [-4.4, -4.4],
    [4.4, -4.4],
    [4.4, 3.2],
  ];
  for (let i = 1; i < 4; i++) {
    const [a, b] = F[i - 1],
      [c, d] = F[i],
      l = Math.hypot(c - a, d - b),
      n = Math.round(l / 0.55);
    for (let k = i > 1 ? 1 : 0; k <= n; k++)
      mb.cbox(a + ((c - a) * k) / n, 0.9, b + ((d - b) * k) / n, 0.13, 0.95, 0.13);
    for (const y of [1.25, 1.62]) bar(mb, [a, y, b], [c, y, d], 0.06, 0.09);
  }
  text(mb, '泊岛神社', -5.6, 1.25, 12.6, 0.5, 0, 0x4b5870, true, M.PLAIN);
  mb.use(STONE2, M.STONE).cbox(-5.6, 0, 12.42, 0.8, 2.6, 0.32);
  mb.pop();
}

// ------------------------------------------------------------------------------------------------- yard
/** Hydrangea: a leafy dome with round flower heads. */
function hydrangea(mb, x, z, r, hex, rng) {
  mb.use(0x5fae5a, M.LEAVES).sphere(x, 0.02, z, r, 10, 4, { half: true, sy: 1.25 });
  mb.use(hex, M.LEAVES);
  const a0 = rng.f(0, TAU);
  for (let i = 0; i < 9; i++) {
    const a = a0 + (i < 6 ? i / 6 : i / 3 + 0.08) * TAU,
      e = i < 6 ? 0.35 : 0.95,
      c = Math.cos(e) * r,
      q = rng.f(0.15, 0.2);
    mb.sphere(x + Math.cos(a) * c, 0.02 + Math.sin(e) * r * 1.25, z + Math.sin(a) * c, q, 7, 5, { sy: 0.85 });
  }
}
function yard(mb, lod, rng, out) {
  const H = 24.6;
  mb.use(0x97cd76, M.GRASS).box(-H, 0, -H, H, 0.02, H, 'Y');
  mb.use(STONE2, M.TATAMI_STONE);
  const gate = 3.2;
  // low sea wall around the pad with a cap; opening at the gate
  const seg = (a, b, c, d, f) => {
    mb.use(STONE2, M.TATAMI_STONE).box(a, -2, b, c, 1.0, d, f);
    mb.use(WHITE, M.PLASTER).box(a - 0.06, 1.0, b - 0.06, c + 0.06, 1.18, d + 0.06, 'xXyYzZ');
  };
  const e = 25,
    w = 0.45;
  seg(-e, -e, e, -e + w, 'xXzZ');
  seg(-e, -e + w + 0.07, -e + w, e - w - 0.07, 'xX');
  seg(e - w, -e + w + 0.07, e, e - w - 0.07, 'xX');
  seg(-e, e - w, -gate, e, 'xXzZ');
  seg(gate, e - w, e, e, 'xXzZ');
  mb.use(STONE, M.STONE).box(-3.1, -1, 24.6, 3.1, 0.13, 25, 'xXzZY').box(-2.7, -1, 25, 2.7, -0.03, 25.34, 'xXZY'); // threshold between the gate posts and a step down
  const path = (a, b, c, d) => mb.use(0xe8dfcc, M.PAVING).box(a, 0.02, b, c, 0.1, d, 'xXzZY');
  path(-1.9, 11.4, 1.9, 24.6);
  path(-11.9, 3.2, -4.9, 5.4);
  path(4.9, 3.2, 15.4, 5.4);
  path(15.4, -9.2, 19, 5.4);
  path(-1.9, -2.2, 1.9, 1.6);
  path(7.2, 13.2, 23.6, 22.8);
  // compass rose
  const cz = 6.5,
    n = lod ? 16 : 48;
  mb.use(0xe8dfcc, M.PAVING).cyl(0, 0.02, cz, 5.05, 0.09, n);
  if (!lod) {
    const y = 0.135;
    const tri = (a, b, c, h) => {
      mb.use(h, M.PLAIN);
      const s = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      const p = (q) => [q[0], y, cz + q[1]];
      s > 0 ? mb.tri(p(a), p(c), p(b)) : mb.tri(p(a), p(b), p(c));
    };
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU,
        L = i % 2 ? 2.7 : 4.2,
        k = i % 2 ? 0.62 : 0.8,
        tip = [Math.sin(a) * L, -Math.cos(a) * L],
        l = [Math.sin(a - TAU / 16) * k, -Math.cos(a - TAU / 16) * k],
        r = [Math.sin(a + TAU / 16) * k, -Math.cos(a + TAU / 16) * k];
      tri([0, 0], l, tip, i % 2 ? 0x8fb8d8 : BLUE);
      tri([0, 0], r, tip, i % 2 ? 0xd9e6ee : i ? 0xf6f2e6 : VERM);
    }
    mb.use(BLUE, M.PLAIN);
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * TAU,
        b = ((i + 1) / 48) * TAU,
        p = (r, t) => [Math.sin(t) * r, 0.125, cz + Math.cos(t) * r];
      mb.quad(p(4.35, a), p(4.35, b), p(4.65, b), p(4.65, a));
    }
  }
  // trees bent around the north and west edge
  const T = [
    [-22, -21, 7, 'pine'],
    [-17.5, -22.5, 6, 'pine'],
    [-12, -21.5, 5.5, 'round'],
    [-7.5, -22.8, 5, 'round'],
    [8.8, -22.6, 4.6, 'pine'],
    [22.4, -22.3, 6.4, 'pine'],
    [23.2, -9, 5.5, 'pine'],
    [11.4, -20.5, 4.6, 'sakura'],
    [22.4, 1.6, 4.2, 'sakura'],
    [22.6, 8.6, 5, 'round'],
    [-22.6, 20.5, 6, 'round'],
    [-16.6, 21.4, 5, 'sakura'],
    [-9, 20.4, 5.4, 'sakura'],
    [11.2, -5.6, 4.4, 'round'],
    [-10.2, -10.6, 4.8, 'sakura'],
  ];
  for (const [x, z, h, k] of T) tree(out, mb, x, 0.02, z, h, k, rng, lod);
  // fog signal house and generator hut
  mb.use(WHITE, M.PLASTER).box(4.6, 0.02, -23.2, 8, 3, -19.2, 'xXzZ').box(-9.8, 0.02, -19.4, -6.2, 2.8, -15.8, 'xXzZ');
  mb.use(RED, M.ROOF_TILE)
    .hip(4.6, -23.2, 8, -19.2, 3, 1.2, { over: 0.3, th: 0.14 })
    .hip(-9.8, -19.4, -6.2, -15.8, 2.8, 1.1, { over: 0.3, th: 0.14 });
  if (lod) {
    for (const s of [-1, 1])
      mb.use(WHITE, M.PLASTER)
        .cbox(s * 3.55, -2, 24.7, 0.9, 4.6, 0.9)
        .use(s < 0 ? 0xb79ae4 : 0xf2a9c0, M.LEAVES)
        .box(s * 2.5, 0.02, 13, s * 3.5, 0.7, 23, 'xXYzZ');
    hedge(mb, 6.8, 12.6, 22, 12.6, 0.02, 0.8, 0.6);
    hedge(mb, -10.6, 13.6, -4, 13.6, 0.02, 0.8, 0.6);
    mb.use(LIGHT, M.EMISSIVE, 20);
    for (const [x, y, z] of [
      [-2.6, 3, 19.5],
      [2.6, 3, 14.2],
      [-6, 3, 6.6],
      [6.2, 3, 2.4],
      [14.6, 3, 1.6],
      [6.6, 3, 21.4],
      [23, 3, 13.6],
      [-3.55, 2.65, 24.7],
      [3.55, 2.65, 24.7],
    ])
      mb.cbox(x, y, z, 0.42, 0.42, 0.42);
    return;
  }
  at(mb, 6.3, 0.02, -19.2, 0, () => door(mb, 0.95, 2.05, 0x4a7fa8));
  at(mb, -8, 0.02, -15.8, 0, () => door(mb, 0.95, 2.05, 0x4f8f86));
  at(mb, 8, 1.2, -21.4, Math.PI / 2, () => sash(mb, 0.9, 1));
  at(mb, -6.2, 1.1, -17.6, Math.PI / 2, () => sash(mb, 0.9, 1));
  mb.push()
    .translate(4.6, 2.05, -21.6)
    .rotateZ(Math.PI / 2)
    .use(VERM, M.PLAIN)
    .cyl(0, 0, 0, 0.16, 0.9, 14, { r1: 0.24, cap: false })
    .cyl(0, 0.9, 0, 0.24, 0.55, 14, { r1: 0.62, cap: false })
    .use(0x7a3a30, M.PLAIN)
    .cyl(0, 1.3, 0, 0.5, 0.02, 14)
    .pop();
  // gate, lamps, signs, signal mast, weather station
  for (const s of [-1, 1]) {
    mb.use(WHITE, M.PLASTER)
      .cbox(s * 3.55, -2, 24.7, 0.9, 4.3, 0.9, 'xXzZ')
      .use(STONE, M.STONE)
      .cbox(s * 3.55, 2.3, 24.7, 1.16, 0.2, 1.16, 'xXyYzZ')
      .use(LIGHT, M.EMISSIVE, 50)
      .sphere(s * 3.55, 2.78, 24.7, 0.26, 12, 8);
  }
  text(mb, '泊岛', -3.55, 1.25, 25.16, 0.52, 0, BLUE, true, M.PLAIN);
  text(mb, '灯塔', 3.55, 1.25, 25.16, 0.52, 0, BLUE, true, M.PLAIN);
  for (const [x, z] of [
    [-2.6, 19.5],
    [2.6, 14.2],
    [-6, 6.6],
    [6.2, 2.4],
    [14.6, 1.6],
    [6.6, 21.4],
    [23, 13.6],
  ])
    lampPost(mb, x, 0.02, z, 3);
  mb.use(WHITE, M.PLAIN).cyl(8.6, 0.02, -1.5, 0.11, 10.5, 8, { r1: 0.06 });
  bar(mb, [6.4, 8, -1.5], [10.8, 8, -1.5], 0.09, 0.09);
  mb.use(0xdfe6ea, M.PLAIN);
  bar(mb, [8.6, 10.3, -1.5], [6.45, 8, -1.5], 0.025, 0.025);
  bar(mb, [8.6, 10.3, -1.5], [10.75, 8, -1.5], 0.025, 0.025);
  [
    [6.55, 0xf2c33c, 0x3f7fc4],
    [7.35, VERM, 0xf8f6f0],
    [9.4, 0x3f7fc4, 0xf8f6f0],
    [10.15, 0xf8f6f0, VERM],
  ].forEach(([x, a, b]) => {
    for (let k = 0; k < 2; k++)
      mb.use(k ? b : a, M.PLAIN).box(x, 7.0 - k * 0.95 + 0.42, -1.52, x + 0.62, 7.86 - k * 0.95, -1.48, 'xXyYzZ');
  });
  mb.use(WHITE, M.PLAIN);
  for (const [x, z] of [
    [-0.35, -0.3],
    [0.35, -0.3],
    [-0.35, 0.3],
    [0.35, 0.3],
  ])
    mb.cbox(10.8 + x, 0.02, -11.2 + z, 0.08, 1.2, 0.08, 'xXzZ');
  mb.cbox(10.8, 1.22, -11.2, 0.95, 0.85, 0.85, 'xXyzZ').cbox(10.8, 2.07, -11.2, 1.2, 0.1, 1.1, 'xXyYzZ');
  mb.use(TRIM, M.PLAIN);
  for (let y = 1.3; y < 2; y += 0.14) mb.cbox(10.8, y, -11.2, 0.99, 0.05, 0.89, 'xXyYzZ');
  mb.use(WHITE, M.PLAIN).cyl(12.6, 0.02, -12.4, 0.05, 5, 6);
  bar(mb, [12.2, 4.7, -12.4], [13, 4.7, -12.4], 0.05, 0.05);
  for (const x of [12.2, 13]) mb.use(0x55708a, M.PLAIN).sphere(x, 4.86, -12.4, 0.12, 8, 5);
  mb.use(0x3f5f8f, M.SOLAR)
    .push()
    .translate(12.6, 2.2, -12.2)
    .rotateX(0.75)
    .cbox(0, 0, 0, 1.1, 0.05, 0.75, 'xXyYzZ')
    .pop();
  // look-out terrace over the bay
  mb.use(0x55606f, M.PLAIN);
  for (const x of [11, 15.4, 19.8]) {
    mb.use(WOOD, M.WOOD)
      .cbox(x, 0.52, 20.2, 2.1, 0.08, 0.5)
      .cbox(x, 0.78, 19.88, 2.1, 0.4, 0.07, 'xXyYzZ')
      .use(0x7d8d9e, M.PLAIN)
      .cbox(x - 0.8, 0.1, 20.1, 0.1, 0.42, 0.45, 'xXzZ')
      .cbox(x + 0.8, 0.1, 20.1, 0.1, 0.42, 0.45, 'xXzZ');
    mb.use(BLUE, M.PLAIN)
      .cyl(x + 2.2, 0.1, 22.1, 0.1, 1.15, 8)
      .push()
      .translate(x + 2.2, 1.42, 22.1)
      .rotateX(-0.12)
      .cbox(0, -0.13, 0, 0.42, 0.28, 0.62, 'xXyYzZ')
      .pop();
  }
  mb.use(STONE, M.STONE)
    .cbox(9, 0.1, 22, 2.4, 0.75, 1, 'xXzZ')
    .use(0x9fd0ec, M.PLAIN)
    .quad([7.85, 0.98, 22.45], [10.15, 0.98, 22.45], [10.15, 1.2, 21.55], [7.85, 1.2, 21.55])
    .use(STONE, M.STONE)
    .box(7.8, 0.85, 21.5, 10.2, 0.95, 22.5, 'xXzZY');
  mb.use(0xe0b84e, M.PLAIN)
    .cyl(21.8, 1.55, 16.4, 0.42, 0.5, 14, { r1: 0.24, capBottom: true })
    .use(WOOD2, M.WOOD)
    .cbox(21.2, 0.1, 16.4, 0.16, 2.5, 0.16)
    .cbox(22.4, 0.1, 16.4, 0.16, 2.5, 0.16)
    .cbox(21.8, 2.45, 16.4, 1.7, 0.16, 0.2, 'xXyYzZ')
    .cbox(21.8, 2.05, 16.4, 0.05, 0.4, 0.05, 'xXzZ');
  // planting
  for (const x of [-3.0, 3.0])
    for (let z = 13; z < 23.6; z += 1.15)
      if (Math.abs(z - (x < 0 ? 19.5 : 14.2)) > 0.7)
        hydrangea(mb, x, z, rng.f(0.44, 0.54), rng.pick([0x8fa8e8, 0xb79ae4, 0xf2a9c0, 0x7fb3ec]), rng);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU;
    if (Math.abs(Math.sin(a)) < 0.42 && Math.cos(a) > 0) continue;
    bush(out, mb, TX + Math.sin(a) * 6.4, 0.02, TZ + Math.cos(a) * 6.4, rng.f(0.35, 0.6), rng);
  }
  hedge(mb, -10.6, 13.6, -4, 13.6, 0.02, 0.8, 0.6);
  hedge(mb, 6.8, 12.6, 22, 12.6, 0.02, 0.8, 0.6);
  planter(mb, -8.2, 0.02, 8.4, 2.4, rng);
  planter(mb, 8.2, 0.02, 8.4, 2.4, rng);
  for (let i = 0; i < 26; i++) {
    const x = rng.f(-23.5, 23.5),
      z = rng.chance?.(0.5) ? rng.f(-24, -20.6) : rng.f(14.6, 23.6);
    if (
      (x > 3.4 && z > 12) ||
      (x > -4 && x < 4 && z > 10) ||
      (x > 4 && x < 9 && z < -18.6) ||
      Math.hypot(x - 17.2, z + 17) < 5.6
    )
      continue;
    bush(out, mb, x, 0.02, z, rng.f(0.35, 0.65), rng);
  }
}

export default {
  build(mb, lod, rng, { out }) {
    mb.setSeed(53);
    yard(mb, lod, rng, out);
    tower(mb, lod);
    house(mb, lod, rng, out);
    shrine(mb, lod, rng);
  },
};
