// Things that stand in parks: play equipment, sports gear, stone lanterns, graves, zoo animals, water plants. Origin on the ground, +z is the front.
import { M } from '../../core/matids.js';
import { lump, blossom, mixHex } from '../../core/plantkit.js';
import { at, strip, gableRoof } from '../../core/buildkit.js';
import { C, G0, TAU, pipe, pole, slab, beast, grave } from './park.kit.js';
const D = (f, o = {}) => ({
    build(mb, lod, rng) {
      if (lod <= (o.maxLod ?? 1)) f(mb, lod, rng);
    },
    maxLod: 1,
    ...o,
  }),
  near = (f, o = {}) => ({
    build(mb, lod, rng) {
      if (lod === 0) f(mb, lod, rng);
    },
    maxLod: 0,
    ...o,
  });
const TINTG = [0xffffff, 0xf2f8e8, 0xfff6e2, 0xe6f3ec],
  TOY = [C.red, C.blue, C.yellow, C.green];
const lamp = (mb, x, y, z, w, h, d) => mb.use(0xfff0cc, M.EMISSIVE, 110).cbox(x, y, z, w, h, d, 'xXYyzZ');
/** Chute with side walls from [x, y0, z0] down to z1. */
function chute(mb, hex, x, w, y0, z0, z1, y1 = 0.32, lod = 0) {
  const n = lod ? 3 : 8,
    P = (i) => {
      const f = i / n,
        e = f < 0.85 ? f / 0.85 : 1;
      return [y0 + (y1 - y0) * e, z0 + (z1 - z0) * f];
    };
  for (let i = 0; i < n; i++) {
    const [a, u] = P(i),
      [b, v] = P(i + 1);
    mb.use(0xdfe6ea, M.PLAIN).quad([x - w / 2, b, v], [x + w / 2, b, v], [x + w / 2, a, u], [x - w / 2, a, u]);
    mb.quad([x + w / 2, b - 0.025, v], [x - w / 2, b - 0.025, v], [x - w / 2, a - 0.025, u], [x + w / 2, a - 0.025, u]);
    for (const s of [-1, 1])
      mb.use(hex, M.PLAIN).beam(
        [x + (s * w) / 2, a + 0.07, u],
        [x + (s * w) / 2, b + 0.07, v],
        0.05,
        0.24,
        i === 0 || i === n - 1,
      );
  }
}
const ladderz = (mb, hex, x, w, y1, z0, z1, n = 6) => {
  for (const s of [-1, 1])
    mb.use(hex, M.PLAIN).beam([x + (s * w) / 2, -0.1, z0], [x + (s * w) / 2, y1 + 0.75, z1], 0.06, 0.06);
  for (let i = 1; i <= n; i++) {
    const f = i / (n + 1);
    mb.beam([x - w / 2, y1 * f, z0 + (z1 - z0) * f], [x + w / 2, y1 * f, z0 + (z1 - z0) * f], 0.05, 0.05, false);
  }
};

export const props = {
  // ------------------------------------------------------------------------------------------------ playground
  park_swing: D((mb, lod) => {
    const h = 2.45,
      X = 2.6;
    for (const s of [-1, 1])
      for (const e of [-1, 1])
        pipe(
          mb,
          C.blue,
          [
            [s * X, h, 0],
            [s * (X + 0.25), G0, e * 1.15],
          ],
          0.045,
          lod ? 3 : 7,
        );
    pipe(
      mb,
      C.blue,
      [
        [-X, h, 0],
        [X, h, 0],
      ],
      0.05,
      lod ? 3 : 7,
    );
    if (!lod) {
      pipe(
        mb,
        C.blue,
        [
          [0, h, 0],
          [0, G0, 1.1],
        ],
        0.04,
      );
      pipe(
        mb,
        C.blue,
        [
          [0, h, 0],
          [0, G0, -1.1],
        ],
        0.04,
      );
    }
    for (const x of [-1.9, -0.85, 0.85, 1.9]) {
      const a = Math.sin(x * 5) * 0.12,
        z = Math.sin(a) * 2,
        y = 0.48 + (1 - Math.cos(a)) * 2;
      if (!lod)
        for (const s of [-0.22, 0.22])
          pipe(
            mb,
            0x9fa8b2,
            [
              [x + s, h, 0],
              [x + s, y, z],
            ],
            0.012,
            3,
          );
      slab(mb, x > 0 ? C.yellow : C.red, x, y, z, 0.5, 0.05, 0.22, 'xXyYzZ');
    }
    if (!lod)
      for (const z of [-2.1, 2.1]) {
        pipe(
          mb,
          C.yellow,
          [
            [-2.7, 0.55, z],
            [2.7, 0.55, z],
          ],
          0.035,
        );
        for (const x of [-2.7, 0, 2.7]) pole(mb, C.yellow, x, z, 0.035, 0.55);
      }
  }),
  park_slide: D((mb, lod) => {
    slab(mb, C.yellow, 0, 1.95, -1.3, 1.1, 0.08, 1.1, 'xXyYzZ');
    for (const x of [-0.5, 0.5])
      for (const z of [-1.8, -0.8]) pole(mb, C.blue, x, z, 0.05, z < -1 ? 2.8 : 2.8, lod ? 3 : 6);
    if (!lod) {
      ladderz(mb, C.blue, 0, 0.7, 1.95, -2.6, -1.85);
      for (const x of [-0.52, 0.52])
        pipe(
          mb,
          C.blue,
          [
            [x, 2.75, -1.8],
            [x, 2.75, -0.8],
          ],
          0.035,
        );
    }
    chute(mb, C.red, 0, 0.62, 2.03, -0.75, 2.4, 0.3, lod);
  }),
  /** Climbing castle with slide, bridge and roof. */
  park_combo: D((mb, lod) => {
    const tower = (x, z, y, hex, roof) => {
      for (const u of [-0.8, 0.8])
        for (const v of [-0.8, 0.8])
          pole(mb, C.wood, x + u, z + v, 0.08, y + 2.1, lod ? 3 : 7, { mat: M.WOOD, cap: !lod });
      slab(mb, 0xc79a6c, x, y - 0.12, z, 1.76, 0.12, 1.76, 'xXyYzZ', M.WOOD);
      if (roof) {
        const h = y + 2.1;
        mb.use(hex, M.PLAIN);
        for (let i = 0; i < 4; i++) {
          const P = [
              [-1.1, -1.1],
              [-1.1, 1.1],
              [1.1, 1.1],
              [1.1, -1.1],
            ],
            a = P[i],
            b = P[(i + 1) % 4];
          mb.tri([x + a[0], h, z + a[1]], [x + b[0], h, z + b[1]], [x, h + 1.1, z]);
        }
        mb.box(x - 1.1, h, z - 1.1, x + 1.1, h, z + 1.1, 'y');
      }
    };
    tower(-2.4, 0, 1.6, C.red, true);
    tower(2.4, -0.4, 1.9, C.blue, true);
    at(mb, 0, 0, 0, 0, () => {
      mb.use(0xc79a6c, M.WOOD);
      const n = lod ? 1 : 9;
      for (let i = 0; i < n; i++) {
        const f = (i + 0.5) / n,
          x = -1.6 + 3.2 * f;
        mb.cbox(x, 1.55 + 0.3 * f - 0.22 * Math.sin(f * Math.PI), -0.2, 3.2 / n - (lod ? 0 : 0.05), 0.07, 1, 'xXyYzZ');
      }
    });
    chute(mb, C.yellow, -2.4, 0.66, 1.62, 0.8, 4.2, 0.3, lod);
    at(mb, 3.2, 0, -0.4, Math.PI / 2, () => chute(mb, C.green, 0, 0.66, 1.92, 0, 3.1, 0.3, lod));
    if (lod) return;
    for (const s of [-0.7, 0.3])
      pipe(
        mb,
        0xe8dcc0,
        [
          [-1.6, 2.4, s],
          [0, 2.3, s],
          [1.6, 2.7, s],
        ],
        0.025,
        5,
      );
    at(mb, -2.4, 0, -0.8, 0, () => {
      mb.use(0xd9b184, M.WOOD).quad([0.7, 0, -1.6], [-0.7, 0, -1.6], [-0.7, 1.6, 0], [0.7, 1.6, 0]);
      mb.quad([-0.7, -0.08, -1.6], [0.7, -0.08, -1.6], [0.7, 1.5, 0], [-0.7, 1.5, 0]);
      for (let i = 0; i < 11; i++) {
        const f = 0.08 + i * 0.085;
        slab(mb, TOY[i % 4], -0.45 + ((i * 7) % 4) * 0.3, 1.6 * f, -1.6 + 1.6 * f, 0.14, 0.12, 0.12, 'xXYzZ');
      }
    });
    ladderz(mb, C.green, 2.4, 0.8, 1.9, -2.4, -1.3, 7);
    for (const [x, z, y] of [
      [-2.4, 0, 1.6],
      [2.4, -0.4, 1.9],
    ])
      for (const s of x < 0 ? [-1] : [1, -1]) {
        if (x > 0 && s > 0) continue;
        slab(
          mb,
          0xf3d9a4,
          x + (x < 0 ? s * 0.8 : 0),
          y + 0.1,
          z + (x < 0 ? 0 : 0.8),
          x < 0 ? 0.05 : 1.44,
          0.7,
          x < 0 ? 1.44 : 0.05,
          'xXyYzZ',
          M.WOOD,
        );
      }
  }),
  /** Octopus slide: pink concrete hill with arms. */
  park_octopus: D((mb, lod, rng) => {
    const n = lod ? 7 : 16,
      H = [0xf08aa8, 0xf6b13c, 0x7fc4e8][0];
    mb.use(H, M.PLASTER).cyl(0, G0, 0, 2.1, 2.2 - G0, n, { r1: 1.5, cap: true });
    mb.sphere(0, 3.05, 0, 1.25, lod ? 7 : 14, lod ? 4 : 9, { sy: 1.05 });
    for (let i = 0; i < 5; i++)
      at(mb, 0, 0, 0, (i / 5) * TAU + 0.3, () => {
        const m = lod ? 3 : 8;
        for (let k = 0; k < m; k++) {
          const Y = (f) => 2.1 * (1 - f) ** 1.25 + 0.22,
            Z = (f) => 1.3 + f * 3.2,
            a = k / m,
            b = (k + 1) / m;
          mb.use(mixHex(H, 0xffffff, 0.25), M.PLASTER).quad(
            [-0.42, Y(b), Z(b)],
            [0.42, Y(b), Z(b)],
            [0.42, Y(a), Z(a)],
            [-0.42, Y(a), Z(a)],
          );
          mb.use(H, M.PLASTER);
          for (const s of [-1, 1]) {
            const x0 = s * 0.42,
              x1 = s * 0.66,
              q = (x, f, h) => [x, h ? Y(f) + 0.3 : G0, Z(f)];
            mb.quad(
              ...(s > 0
                ? [q(x1, a, 1), q(x0, a, 1), q(x0, b, 1), q(x1, b, 1)]
                : [q(x0, a, 1), q(x1, a, 1), q(x1, b, 1), q(x0, b, 1)]),
            );
            mb.quad(
              ...(s > 0
                ? [q(x1, b, 0), q(x1, a, 0), q(x1, a, 1), q(x1, b, 1)]
                : [q(x1, a, 0), q(x1, b, 0), q(x1, b, 1), q(x1, a, 1)]),
            );
            if (!lod)
              mb.quad(
                ...(s > 0
                  ? [[x0, Y(a), Z(a)], [x0, Y(b), Z(b)], q(x0, b, 1), q(x0, a, 1)]
                  : [[x0, Y(b), Z(b)], [x0, Y(a), Z(a)], q(x0, a, 1), q(x0, b, 1)]),
              );
          }
        }
        slab(mb, H, 0, G0, 4.5, 1.32, 0.38, 0.06, 'xXYZ', M.PLASTER);
      });
    if (lod) return;
    for (const s of [-1, 1]) {
      mb.use(C.white, M.PLAIN).sphere(s * 0.5, 3.3, 1.02, 0.27, 9, 6);
      mb.use(0x2f3340, M.PLAIN).sphere(s * 0.52, 3.3, 1.22, 0.13, 7, 5);
    }
    mb.use(0xe5678a, M.PLAIN)
      .push()
      .translate(0, 2.75, 1.05)
      .rotateX(Math.PI / 2)
      .cyl(0, 0, 0, 0.26, 0.5, 10, { r1: 0.2 })
      .pop();
    void rng;
  }),
  /** Climbing dome of pipes. */
  park_dome: D((mb, lod) => {
    const n = lod ? 5 : 10,
      R = 2.1,
      P = (i, k) => {
        const a = (i / n) * TAU + (k % 2 ? Math.PI / n : 0),
          e = (k / 4) * 1.35;
        return [Math.cos(a) * Math.cos(e) * R, Math.sin(e) * R + (k ? 0 : G0), Math.sin(a) * Math.cos(e) * R];
      };
    for (let k = 0; k < 4; k++)
      for (let i = 0; i < n; i++) {
        mb.use(TOY[(k + 1) % 4], M.PLAIN);
        mb.beam(P(i, k), P(i, k + 1), 0.05, 0.05, false);
        if (!lod) mb.beam(P(i, k), P(k % 2 ? (i + 1) % n : (i + n - 1) % n, k + 1), 0.05, 0.05, false);
        if (k && (!lod || k === 2)) mb.beam(P(i, k), P((i + 1) % n, k), 0.05, 0.05, false);
      }
    for (let i = 0; i < n; i++) mb.beam(P(i, 4), P((i + 1) % n, 4), 0.05, 0.05, false);
  }),
  park_sandpit: D((mb, lod) => {
    mb.use(0xd9cfb8, M.STONE);
    const o = [
      [-2.1, 1.5],
      [2.1, 1.5],
      [2.1, -1.5],
      [-2.1, -1.5],
    ];
    strip(mb, o, 0.28, G0, 0.24, { closed: true });
    mb.use(C.sand, M.SAND).box(-1.96, 0.1, -1.36, 1.96, 0.1, 1.36, 'Y');
    if (lod) return;
    mb.use(0xf3e6c5, M.SAND)
      .cyl(-0.5, 0.05, 0.2, 0.75, 0.42, 10, { r1: 0.15 })
      .cyl(0.9, 0.05, -0.5, 0.45, 0.3, 9, { r1: 0.12 });
    mb.use(C.red, M.PLAIN).cyl(0.5, 0.1, 0.6, 0.1, 0.2, 8, { r1: 0.13 });
    mb.use(C.blue, M.PLAIN).cyl(1.3, 0.1, 0.5, 0.09, 0.18, 8, { r1: 0.12 });
    mb.use(C.yellow, M.PLAIN).beam([0.1, 0.14, 0.8], [0.35, 0.16, 1], 0.05, 0.03);
  }),
  park_seesaw: D((mb, lod) => {
    pole(mb, C.steel, 0, 0, 0.09, 0.55, lod ? 4 : 8);
    mb.use(C.green, M.PLAIN).beam([-1.9, 0.25, 0], [1.9, 0.85, 0], 0.22, 0.07);
    if (lod) return;
    for (const s of [-1, 1]) {
      const y = 0.55 + s * 0.3;
      pipe(
        mb,
        C.yellow,
        [
          [s * 1.3, y, -0.2],
          [s * 1.3, y + 0.32, 0],
          [s * 1.3, y, 0.2],
        ],
        0.025,
        5,
      );
      slab(mb, C.red, s * 1.65, y + 0.02, 0, 0.34, 0.06, 0.28, 'xXyYzZ');
    }
    mb.use(0x4a4f5c, M.PLAIN);
    for (const s of [-1, 1]) mb.cyl(s * 1.85, G0, 0, 0.2, 0.3, 9);
  }),
  park_bars: D((mb, lod) => {
    const h = [1.0, 1.35, 1.7];
    for (let i = 0; i < 4; i++) pole(mb, C.blue, -2.1 + i * 1.4, 0, 0.045, i === 3 ? 1.7 : h[i], lod ? 3 : 7);
    h.forEach((y, i) =>
      pipe(
        mb,
        0xc9d2d8,
        [
          [-2.1 + i * 1.4, y - 0.05, 0],
          [-0.7 + i * 1.4, y - 0.05, 0],
        ],
        0.028,
        lod ? 3 : 6,
      ),
    );
    if (lod) return;
    for (const x of [-1.9, -0.6, 0.7, 2]) {
      for (const z of [1.4]) pole(mb, C.yellow, x, z, 0.04, 1.9, 6);
    }
    for (const z of [1.15, 1.65])
      pipe(
        mb,
        C.yellow,
        [
          [-1.9, 1.88, z],
          [2, 1.88, z],
        ],
        0.03,
        5,
      );
    for (let i = 0; i <= 8; i++)
      pipe(
        mb,
        C.red,
        [
          [-1.9 + i * 0.4875, 1.88, 1.15],
          [-1.9 + i * 0.4875, 1.88, 1.65],
        ],
        0.022,
        4,
      );
  }),
  /** Animal on a spring. */
  park_spring: D(
    (mb, lod) => {
      mb.use(0x55606e, M.PLAIN);
      if (lod) mb.cyl(0, G0, 0, 0.12, 0.6, 4, { cap: false });
      else {
        mb.cyl(0, G0, 0, 0.26, 0.22, 10);
        mb.tube(
          Array.from({ length: 25 }, (_, i) => [
            Math.cos(i * 0.95) * 0.11,
            0.04 + i * 0.016,
            Math.sin(i * 0.95) * 0.11,
          ]),
          0.02,
          4,
        );
      }
      mb.use(0xffffff, M.PLAIN).cbox(0, 0.42, 0, 0.34, 0.34, 0.85, 'xXyYzZ');
      mb.beam([0, 0.6, 0.3], [0, 1.0, 0.5], 0.26, 0.28);
      mb.cbox(0, 0.9, 0.58, 0.28, 0.28, 0.36, 'xXyYzZ');
      if (lod) return;
      mb.use(0x2f3340, M.PLAIN);
      for (const s of [-1, 1]) mb.cbox(s * 0.145, 1.06, 0.66, 0.012, 0.06, 0.06, 'xXyYzZ');
      pipe(
        mb,
        C.steel,
        [
          [-0.3, 0.86, 0.32],
          [0.3, 0.86, 0.32],
        ],
        0.02,
        5,
      );
      pipe(
        mb,
        C.steel,
        [
          [-0.3, 0.42, 0.1],
          [0.3, 0.42, 0.1],
        ],
        0.02,
        5,
      );
    },
    { tint: [0xffd257, 0xff9ab8, 0x86c8f0, 0xa6dc7c, 0xff9a6a] },
  ),
  park_tires: D((mb, lod) => {
    for (let i = 0; i < 6; i++) {
      mb.use(TOY[i % 4], M.PLAIN);
      const a = i * 0.42 - 1.05,
        x = Math.sin(a) * 2,
        z = Math.cos(a) * 2 - 1.7;
      if (lod) {
        mb.cbox(x, G0, z, 0.55, 0.5, 0.16);
        continue;
      }
      at(mb, x, 0.02, z, a, () =>
        mb.tube(
          Array.from({ length: 11 }, (_, k) => [
            Math.cos((k / 10) * Math.PI) * 0.3,
            Math.sin((k / 10) * Math.PI) * 0.34 - (k === 0 || k === 10 ? 0.2 : 0),
            0,
          ]),
          0.09,
          7,
        ),
      );
    }
  }),
  // ------------------------------------------------------------------------------------------------ sports
  park_goal: D((mb, lod) => {
    const s = lod ? 3 : 7;
    pipe(
      mb,
      C.white,
      [
        [-3.66, G0, 0],
        [-3.66, 2.44, 0],
        [3.66, 2.44, 0],
        [3.66, G0, 0],
      ],
      0.06,
      s,
    );
    if (lod) return;
    for (const x of [-3.66, 3.66])
      pipe(
        mb,
        0xc9d2d8,
        [
          [x, 2.44, 0],
          [x, 1.9, -0.9],
          [x, 0.02, -1.9],
          [x, 0.02, 0],
        ],
        0.03,
        5,
      );
    mb.use(0xf0f4f6, M.MESH);
    const q = [
        [-3.66, 0.02, -1.9],
        [3.66, 0.02, -1.9],
        [3.66, 1.9, -0.9],
        [-3.66, 1.9, -0.9],
      ],
      U = [
        [0, 0],
        [7.3, 0],
        [7.3, 2.1],
        [0, 2.1],
      ];
    mb.quad(q[0], q[1], q[2], q[3], U);
    mb.quad(q[1], q[0], q[3], q[2], [U[1], U[0], U[3], U[2]]);
  }),
  park_hoop: D((mb, lod) => {
    pole(mb, 0x4a6a9a, 0, -1.2, 0.09, 3, lod ? 4 : 8);
    mb.use(0x4a6a9a, M.PLAIN).beam([0, 2.9, -1.2], [0, 3.35, -0.1], 0.1, 0.1);
    slab(mb, C.white, 0, 2.95, 0, 1.8, 1.05, 0.05, 'xXyYzZ');
    if (lod) return;
    mb.use(C.red, M.PLAIN).box(-0.32, 3.1, 0.03, 0.32, 3.55, 0.035, 'Z');
    mb.tube(
      Array.from({ length: 13 }, (_, i) => [
        Math.cos((i / 12) * TAU) * 0.23,
        3.05,
        0.28 + Math.sin((i / 12) * TAU) * 0.23,
      ]),
      0.02,
      5,
    );
    mb.use(C.white, M.MESH).cyl(0, 2.6, 0.28, 0.13, 0.45, 9, { r1: 0.23, cap: false });
  }),
  park_net: D((mb, lod) => {
    for (const x of [-6.4, 6.4]) pole(mb, 0x3f6f5a, x, 0, 0.05, 1.1, lod ? 3 : 6);
    for (const s of [0, 1]) {
      const a = s ? 6.4 : -6.4;
      mb.use(0x55606e, M.MESH).quad(
        [a, 0.05, 0],
        [-a, 0.05, 0],
        [-a, 1.0, 0],
        [a, 1.0, 0],
        [
          [0, 0],
          [12.8, 0],
          [12.8, 0.95],
          [0, 0.95],
        ],
      );
    }
    slab(mb, C.white, 0, 0.98, 0, 12.8, 0.07, 0.03, 'xXyYzZ');
  }),
  /** Net wall behind home plate, open to +z. */
  park_backstop: D((mb, lod) => {
    const P = [
        [-8, 2.5],
        [-4.5, -1],
        [4.5, -1],
        [8, 2.5],
      ],
      h = 6;
    for (const [x, z] of P) pole(mb, 0x5f8a7a, x, z, 0.09, h, lod ? 4 : 7);
    for (let i = 0; i < 3; i++) {
      const a = P[i],
        b = P[i + 1],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (const [p, q] of [
        [a, b],
        [b, a],
      ])
        mb.use(0x9fb5ad, M.MESH).quad(
          [p[0], 0.05, p[1]],
          [q[0], 0.05, q[1]],
          [q[0], h, q[1]],
          [p[0], h, p[1]],
          [
            [0, 0],
            [l, 0],
            [l, h],
            [0, h],
          ],
        );
      if (!lod)
        pipe(
          mb,
          0x5f8a7a,
          [
            [a[0], h, a[1]],
            [b[0], h, b[1]],
          ],
          0.05,
          5,
        );
    }
    for (const s of [-1, 1]) {
      slab(mb, 0x9fc4a8, s * 11, 0.0, 4.5, 6, 0.1, 2, 'xXYzZ', M.CONCRETE);
      slab(mb, 0x4f8a7a, s * 11, 2.4, 4.5, 6.4, 0.12, 2.6, 'xXyYzZ');
      slab(mb, 0xe3e8ea, s * 11, 0.1, 3.55, 6, 2.3, 0.1);
      slab(mb, C.wood, s * 11, 0.5, 4.1, 5.4, 0.08, 0.4, 'xXyYzZ', M.WOOD);
      for (const x of [-2.9, 2.9]) pole(mb, C.steel, s * 11 + x, 5.6, 0.05, 2.4, lod ? 3 : 6);
    }
  }),
  park_flood: D((mb, lod) => {
    pole(mb, 0xa9b4be, 0, 0, 0.3, 18, lod ? 4 : 9, { r1: 0.16 });
    slab(mb, 0x8b99a8, 0, 17.4, 0.1, 3.3, 0.12, 0.2, 'xXyYzZ');
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 4; i++) {
        if (lod && i % 3) continue;
        const x = lod ? (i ? 0.95 : -0.95) : -1.35 + i * 0.9,
          y = 17.1 + j * 0.9;
        slab(mb, 0x6f7f92, x, y, 0.1, lod ? 1.7 : 0.7, 0.62, 0.3, 'xXyYz');
        mb.use(0xf6f8ff, M.EMISSIVE, 60).box(
          x - (lod ? 0.8 : 0.3),
          y + 0.06,
          0.26,
          x + (lod ? 0.8 : 0.3),
          y + 0.56,
          0.26,
          'Z',
        );
      }
  }),
  park_golfflag: near((mb) => {
    mb.use(0x2f3340, M.PLAIN).cyl(0, 0.012, 0, 0.09, 0.004, 9);
    pole(mb, C.white, 0, 0, 0.018, 2.3, 5);
    for (const s of [1, -1])
      mb.use(C.red, M.PLAIN).tri(
        [0, 2.28, 0],
        s > 0 ? [0, 1.85, 0] : [0.62, 2.07, 0.08],
        s > 0 ? [0.62, 2.07, 0.08] : [0, 1.85, 0],
      );
  }),
  park_ramp: D((mb, lod) => {
    const n = lod ? 3 : 8;
    for (let i = 0; i < n; i++) {
      const f = (a) => [
          (1.7 * (1 - Math.cos(a * 1.25))) / (1 - Math.cos(1.25)),
          1.9 - 3.4 * (Math.sin(a * 1.25) / Math.sin(1.25)),
        ],
        a = f(1 - i / n),
        b = f(1 - (i + 1) / n),
        z = (q) => -q[1] - 0.4;
      mb.use(0xb9c4cc, M.PLAIN).quad(
        [-3, b[0] + 0.03, z(b)],
        [3, b[0] + 0.03, z(b)],
        [3, a[0] + 0.03, z(a)],
        [-3, a[0] + 0.03, z(a)],
      );
      for (const s of [-1, 1])
        mb.use(0x8fa3b2, M.PLAIN).quad(
          ...(s > 0
            ? [
                [3, G0, z(b)],
                [3, G0, z(a)],
                [3, a[0] + 0.03, z(a)],
                [3, b[0] + 0.03, z(b)],
              ]
            : [
                [-3, G0, z(a)],
                [-3, G0, z(b)],
                [-3, b[0] + 0.03, z(b)],
                [-3, a[0] + 0.03, z(a)],
              ]),
        );
    }
    slab(mb, 0xb9c4cc, 0, G0, 2.0, 6, 1.9, 1, 'xXYzZ');
  }),
  park_rail: D((mb, lod) => {
    pipe(
      mb,
      C.yellow,
      [
        [-2, G0, 0],
        [-2, 0.42, 0],
        [2, 0.42, 0],
        [2, G0, 0],
      ],
      0.04,
      lod ? 3 : 7,
    );
  }),
  // ------------------------------------------------------------------------------------------------ squares
  /** Fountain basin, 13 m wide at scale 1. */
  park_fountain: D(
    (mb, lod) => {
      const n = lod === 2 ? 8 : lod ? 12 : 32,
        R = 6;
      if (lod === 2) {
        mb.use(0xe3ded2, M.STONE).cyl(0, G0, 0, R, 0.7, 8, { cap: false });
        mb.use(0x79c0ea, M.WATER_STILL).cyl(0, 0.3, 0, R - 0.1, 0.2, 8);
        return;
      }
      mb.use(0xe3ded2, M.STONE).cyl(0, G0, 0, R, 0.55 - G0, n, { cap: false });
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU,
          b = ((i + 1) / n) * TAU,
          P = (t, r, y) => [Math.cos(t) * r, y, -Math.sin(t) * r];
        mb.use(0xefeadd, M.STONE).quad(P(a, R, 0.55), P(b, R, 0.55), P(b, R - 0.5, 0.55), P(a, R - 0.5, 0.55));
        if (lod < 2) mb.quad(P(b, R - 0.5, 0.2), P(a, R - 0.5, 0.2), P(a, R - 0.5, 0.55), P(b, R - 0.5, 0.55));
      }
      mb.use(0x79c0ea, M.WATER_STILL).cyl(0, 0.36, 0, R - 0.48, 0.02, n);
      mb.use(0xe3ded2, M.STONE).cyl(0, 0.3, 0, 0.55, 1.5, lod ? 6 : 12, { cap: false });
      mb.cyl(0, 1.6, 0, 0.6, 0.35, lod ? 8 : 16, { r1: 1.9, cap: false });
      mb.use(0x8fcdf0, M.WATER_STILL).cyl(0, 1.86, 0, 1.8, 0.03, lod ? 8 : 16);
      mb.use(0xeaf7fd, M.PLAIN).cyl(0, 1.85, 0, 0.16, 2.6, lod ? 5 : 8, { r1: 0.3 });
      const jet = (x, z, dx, dz, h, l) => {
        const p = Array.from({ length: lod ? 4 : 8 }, (_, i) => {
          const t = i / (lod ? 3 : 7);
          return [x + dx * l * t, 0.4 + h * 4 * t * (1 - t), z + dz * l * t];
        });
        mb.use(0xeaf7fd, M.PLAIN).tube(p, 0.055, lod ? 3 : 5);
      };
      const m = lod ? 4 : 14;
      for (let i = 0; i < m; i++) {
        const a = (i / m) * TAU,
          c = Math.cos(a),
          s = Math.sin(a);
        jet(c * 5, s * 5, -c, -s, 1.5, 2.9);
      }
      if (!lod)
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * TAU + 0.2,
            c = Math.cos(a),
            s = Math.sin(a);
          mb.use(0xdff3fc, M.PLAIN).tube(
            [
              [c * 0.3, 4.3, s * 0.3],
              [c * 0.8, 4.5, s * 0.8],
              [c * 1.35, 3.6, s * 1.35],
              [c * 1.6, 1.9, s * 1.6],
            ],
            0.05,
            4,
          );
        }
    },
    { maxLod: 2 },
  ),
  /** Jet standing in a pond. */
  park_jet: D((mb, lod) => {
    mb.use(0xeaf7fd, M.PLAIN).cyl(0, -0.2, 0, 0.12, 5.2, lod ? 4 : 8, { r1: 0.26 });
    if (lod) return;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU,
        c = Math.cos(a),
        s = Math.sin(a);
      mb.tube(
        [
          [c * 0.12, 4.7, s * 0.12],
          [c * 0.5, 5.4, s * 0.5],
          [c * 0.95, 4.3, s * 0.95],
          [c * 1.15, 0, s * 1.15],
        ],
        0.06,
        4,
      );
    }
    mb.use(0xf4fbff, M.PLAIN).cyl(0, -0.05, 0, 1.5, 0.12, 12, { r1: 1.2 });
  }),
  park_sculpt: D(
    (mb, lod) => {
      slab(mb, 0xd9d6cc, 0, G0, 0, 1.5, 0.6 - G0, 1.5, 'xXYzZ', M.STONE);
      const n = lod ? 8 : 22;
      pipe(
        mb,
        0xffffff,
        Array.from({ length: n + 1 }, (_, i) => {
          const a = (i / n) * TAU;
          return [Math.cos(a) * 1.05, 1.95 + Math.sin(a) * 1.15, Math.sin(a * 2) * 0.45];
        }),
        0.16,
        lod ? 4 : 9,
      );
      if (!lod) mb.use(0xf6f8f8, M.PLAIN).sphere(0, 1.95, 0, 0.42, 12, 8);
    },
    { tint: [0x7fc4e8, 0xffd27a, 0xf59ac0, 0xf6f6f2] },
  ),
  park_clock: D((mb, lod) => {
    pole(mb, 0x47605c, 0, 0, 0.11, 4, lod ? 4 : 9, { r1: 0.08 });
    slab(mb, 0x47605c, 0, 4, 0, 0.9, 0.9, 0.24, 'xXyYzZ');
    for (const s of [0, Math.PI])
      at(mb, 0, 0, 0, s, () => {
        mb.use(0xfdf8ea, M.EMISSIVE, 40).box(-0.36, 4.09, 0.13, 0.36, 4.81, 0.13, 'Z');
        if (lod) return;
        mb.use(0x2f3340, M.PLAIN)
          .beam([0, 4.45, 0.15], [0.16, 4.62, 0.15], 0.04, 0.02)
          .beam([0, 4.45, 0.15], [-0.05, 4.74, 0.15], 0.03, 0.02);
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU;
          mb.cbox(Math.cos(a) * 0.31, 4.43 + Math.sin(a) * 0.31, 0.145, 0.035, 0.035, 0.012, 'xXyYZ');
        }
      });
    mb.use(0x47605c, M.PLAIN).cyl(0, 4.9, 0, 0.5, 0.35, 4, { r1: 0.02, a0: Math.PI / 4, a1: Math.PI / 4 + TAU });
    if (!lod) mb.cyl(0, G0, 0, 0.24, 0.7, 10, { r1: 0.13 });
  }),
  /** Open-air stage under a shell. */
  park_stage: D((mb, lod) => {
    const n = lod ? 6 : 14;
    slab(mb, 0xc79a6c, 0, G0, 1.2, 11, 0.85 - G0, 7, 'xXYzZ', M.WOOD);
    const P = (i, z, r) => {
      const a = (i / n) * Math.PI;
      return [Math.cos(a) * r, 0.7 + Math.sin(a) * r * 0.95, z];
    };
    for (let i = 0; i < n; i++) {
      const a = [P(i, 4.2, 5.8), P(i + 1, 4.2, 5.8), P(i + 1, -2.2, 4.6), P(i, -2.2, 4.6)];
      mb.use(i % 2 ? 0xf6f2e8 : 0x9fd0ec, M.PLAIN).quad(a[0], a[3], a[2], a[1]);
      const b = [P(i, 4.2, 5.55), P(i + 1, 4.2, 5.55), P(i + 1, -2.1, 4.35), P(i, -2.1, 4.35)];
      mb.use(0xfdf8ee, M.PLASTER).quad(b[0], b[1], b[2], b[3]);
      mb.use(C.white, M.PLAIN).quad(b[0], a[0], a[1], b[1]);
      mb.tri(P(i + 1, -2.15, 4.6), P(i, -2.15, 4.6), [0, 0.7, -2.15]);
      mb.tri(P(i, -2.05, 4.4), P(i + 1, -2.05, 4.4), [0, 0.7, -2.05]);
    }
    if (lod) return;
    for (const x of [-3.6, 3.6]) slab(mb, 0x3f4a5c, x, 0.85, 3.2, 0.7, 1.3, 0.6);
    mb.use(C.steel, M.PLAIN).cyl(0, 0.85, 3, 0.03, 1.45, 5);
  }),
  park_foodtruck: D(
    (mb, lod) => {
      mb.use(0xffffff, M.PLAIN).box(-2.3, 0.55, -1, 1.5, 2.75, 1, 'xXyYzZ');
      mb.box(1.5, 0.55, -0.95, 2.6, 1.95, 0.95, 'XyYzZ');
      mb.use(0x9fc4d8, M.GLASS).quad([2.5, 1.96, 0.85], [2.5, 1.96, -0.85], [1.52, 2.6, -0.85], [1.52, 2.6, 0.85]);
      mb.use(0x2f3340, M.PLAIN);
      for (const x of [-1.4, 1.8]) mb.box(x - 0.36, -0.02, -0.97, x + 0.36, 0.68, 0.97, 'xXzZy');
      mb.use(0x55606e, M.PLAIN).box(-1.7, 1.25, 1, 1, 2.2, 1.02, 'xXyYZ');
      if (lod) return;
      mb.use(0xd9b98a, M.WOOD).cbox(-0.35, 1.17, 1.2, 2.9, 0.07, 0.44, 'xXyYzZ');
      for (let i = 0; i < 7; i++) {
        const x = -1.85 + i * 0.44;
        mb.use(i % 2 ? 0xfdf6ea : C.red, M.PLAIN).quad(
          [x, 2.12, 2.1],
          [x + 0.44, 2.12, 2.1],
          [x + 0.44, 2.45, 1.01],
          [x, 2.45, 1.01],
        );
        mb.quad([x + 0.44, 2.09, 2.1], [x, 2.09, 2.1], [x, 2.42, 1.01], [x + 0.44, 2.42, 1.01]);
      }
      mb.sign('h', 44, -0.35, 2.58, 1.03, 2, 0.32);
      lamp(mb, -0.35, 2.05, 0.7, 1.4, 0.06, 0.1);
      slab(mb, 0x4a4f5c, 3, 0, -1.4, 0.55, 0.9, 0.06);
    },
    { tint: [0xffe08a, 0x9fd8ee, 0xffb3a0, 0xbfe3a4, 0xf6f2ea], cast: true },
  ),
  /** Umbrella with a round table and four chairs. */
  park_umbrella: D(
    (mb, lod) => {
      mb.use(C.white, M.PLAIN).cyl(0, 0.02, 0, 0.03, 2.5, 5, { cap: false });
      mb.use(0xffffff, M.PLAIN).cyl(0, 2.15, 0, 1.45, 0.55, 8, { r1: 0.05 });
      if (lod) return;
      mb.use(0xe8e2d4, M.PLAIN).cyl(0, 2.13, 0, 1.4, 0.02, 8, { cap: false, capBottom: true });
      mb.use(0xf3efe4, M.PLAIN).cyl(0, 0.7, 0, 0.45, 0.04, 12, { capBottom: true });
      mb.cyl(0, 0, 0, 0.25, 0.05, 10);
      for (let i = 0; i < 4; i++)
        at(mb, 0, 0, 0, i * 1.571 + 0.4, () => {
          mb.use(0xe8d9bc, M.PLAIN)
            .cbox(0, 0.43, 0.82, 0.42, 0.04, 0.42, 'xXyYzZ')
            .cbox(0, 0.47, 1.02, 0.42, 0.42, 0.03, 'xXYzZ');
          for (const x of [-0.18, 0.18]) for (const z of [0.64, 1]) mb.cbox(x, 0, z, 0.03, 0.43, 0.03, 'xXzZ');
        });
    },
    { tint: [0xff9a7a, 0xffd86a, 0x9ad0f0, 0xf6f2e8] },
  ),
  park_table: D((mb, lod) => {
    slab(mb, 0xc79a6c, 0, 0.7, 0, 1.8, 0.06, 0.78, 'xXyYzZ', M.WOOD);
    for (const s of [-1, 1]) slab(mb, 0xc79a6c, 0, 0.42, s * 0.72, 1.8, 0.05, 0.28, 'xXyYzZ', M.WOOD);
    if (lod) return;
    for (const x of [-0.65, 0.65]) {
      mb.use(C.dark, M.WOOD).beam([x, G0, -0.75], [x, 0.7, -0.2], 0.08, 0.08);
      mb.beam([x, G0, 0.75], [x, 0.7, 0.2], 0.08, 0.08);
      mb.beam([x, 0.38, -0.8], [x, 0.38, 0.8], 0.07, 0.08);
    }
  }),
  park_bbq: D((mb, lod) => {
    mb.use(0xb9695a, M.BRICK)
      .box(-0.75, G0, -0.4, -0.5, 0.75, 0.4, 'xXYzZ')
      .box(0.5, G0, -0.4, 0.75, 0.75, 0.4, 'xXYzZ')
      .box(-0.5, G0, -0.4, 0.5, 0.95, -0.2, 'YzZ');
    if (!lod) {
      slab(mb, 0x4a4f5c, 0, 0.62, 0.1, 1, 0.04, 0.6, 'xXyYzZ');
      lamp(mb, 0, 0.42, 0.1, 0.8, 0.05, 0.4);
    }
  }),
  park_tent: D(
    (mb, lod) => {
      const A = [-1.5, 0, 1.7],
        B = [1.5, 0, 1.7],
        Cc = [1.5, 0, -1.7],
        E = [-1.5, 0, -1.7],
        T = [0, 1.75, 0.9],
        U = [0, 1.6, -1];
      mb.use(0xffffff, M.PLAIN).quad(B, Cc, U, T);
      mb.quad(E, A, T, U);
      mb.tri(Cc, E, U);
      mb.tri(A, B, T);
      if (lod) return;
      mb.use(0x55606e, M.PLAIN).tri([-0.45, 0.02, 1.76], [0.45, 0.02, 1.76], [0, 1.45, 1.1]);
      for (const s of [-1, 1])
        mb.use(0xe8dcc0, M.PLAIN).beam([0, 1.7, s > 0 ? 0.9 : -1], [0, 0.02, s * 2.9], 0.015, 0.015, false);
    },
    { tint: [0xff9a6a, 0x86c8f0, 0xa6dc7c, 0xffd86a] },
  ),
  park_scope: near((mb) => {
    pole(mb, 0x5f7a9a, 0, 0, 0.08, 1.15, 8, { r1: 0.06 });
    at(mb, 0, 1.32, 0, 0, () => {
      mb.use(0x7f93a8, M.PLAIN)
        .push()
        .rotateX(Math.PI / 2 - 0.08)
        .cyl(-0.09, -0.25, 0, 0.09, 0.55, 9, { capBottom: true })
        .cyl(0.09, -0.25, 0, 0.09, 0.55, 9, { capBottom: true })
        .pop();
    });
    mb.cbox(0, 1.12, -0.05, 0.3, 0.12, 0.3, 'xXyYzZ');
  }),
  park_board: D((mb, lod) => {
    for (const x of [-0.85, 0.85]) pole(mb, C.dark, x, 0, 0.06, 2.1, lod ? 4 : 6, { mat: M.WOOD });
    slab(mb, 0x9a7658, 0, 0.85, 0, 1.6, 1.05, 0.08, 'xXyYzZ', M.WOOD);
    mb.use(0xf4efe0, M.PLAIN).box(-0.7, 0.95, 0.05, 0.7, 1.8, 0.05, 'Z');
    gableRoof(
      mb,
      -1,
      -0.25,
      1,
      0.25,
      2.05,
      0.22,
      { over: 0.08, th: 0.05, hex: 0x5f6f88, gable: 0x9a7658, gableMat: M.WOOD, ridge: false },
      lod,
    );
    if (!lod)
      for (const [x, y, w, h, c] of [
        [-0.45, 1.35, 0.36, 0.38, 0x9fd0ec],
        [0.0, 1.3, 0.32, 0.42, 0xf6c0d0],
        [0.45, 1.38, 0.34, 0.34, 0xfbe08a],
        [-0.3, 1.0, 0.5, 0.24, 0xbfe3a4],
        [0.32, 1.0, 0.5, 0.24, 0xffffff],
      ])
        mb.use(c, M.PLAIN).box(x - w / 2, y, 0.06, x + w / 2, y + h, 0.075, 'xXyYZ');
  }),
  park_sign: near((mb) => {
    for (const x of [-0.4, 0.4]) pole(mb, C.dark, x, 0, 0.035, 0.75, 5);
    at(mb, 0, 0.85, 0, 0, () => {
      mb.push().rotateX(-0.6);
      slab(mb, 0x4f8a7a, 0, -0.03, 0, 1, 0.05, 0.62, 'xXyYzZ');
      mb.use(0xfdf8ea, M.PLAIN).box(-0.42, 0.03, -0.22, 0.42, 0.03, 0.22, 'Y');
      mb.use(0xe8a06a, M.PLAIN).box(-0.36, 0.035, -0.15, 0, 0.045, 0.15, 'xXYzZ');
      mb.pop();
    });
  }),
  park_tap: near((mb) => {
    slab(mb, 0xc9c7be, 0, G0, 0, 0.36, 0.85 - G0, 0.36, 'xXYzZ', M.STONE);
    slab(mb, 0xd9d6cc, 0, G0, 0.42, 0.62, 0.1 - G0, 0.6, 'xXYzZ', M.STONE);
    mb.use(0xb9c4cc, M.PLAIN).cyl(0, 0.85, 0, 0.14, 0.05, 10, { r1: 0.16 });
    pipe(
      mb,
      0xb9c4cc,
      [
        [0, 0.88, -0.05],
        [0, 1.0, -0.05],
        [0, 1.02, 0.03],
      ],
      0.018,
      5,
    );
    pipe(
      mb,
      0xb9c4cc,
      [
        [0, 0.55, 0.17],
        [0, 0.56, 0.3],
        [0, 0.48, 0.32],
      ],
      0.022,
      5,
    );
  }),
  // ------------------------------------------------------------------------------------------------ stone and garden
  park_lantern: D((mb, lod) => {
    const n = lod ? 4 : 8,
      S = 0xb5b8b2;
    mb.use(S, M.STONE)
      .cyl(0, G0, 0, 0.36, 0.22 - G0, n > 4 ? 6 : 4, { r1: 0.3 })
      .cyl(0, 0.22, 0, 0.13, 0.72, n, { r1: 0.12, cap: false })
      .cyl(0, 0.94, 0, 0.14, 0.14, 6, { r1: 0.29 });
    lamp(mb, 0, 1.08, 0, 0.27, 0.27, 0.27);
    if (!lod) {
      mb.use(S, M.STONE);
      for (const x of [-0.15, 0.15]) for (const z of [-0.15, 0.15]) mb.cbox(x, 1.08, z, 0.08, 0.29, 0.08, 'xXzZ');
    }
    mb.use(mixHex(S, 0x7fae6a, 0.18), M.STONE).cyl(0, 1.34, 0, 0.44, 0.26, 6, { r1: 0.1, capBottom: lod === 0 });
    mb.use(S, M.STONE).cyl(0, 1.58, 0, 0.09, 0.2, 6, { r1: 0.02 });
  }),
  /** Low lantern with a wide roof for the water's edge. */
  park_yukimi: D((mb, lod) => {
    const S = 0xb5b8b2;
    mb.use(S, M.STONE);
    for (const a of [0.6, 2.7, 4.8])
      mb.beam(
        [Math.cos(a) * 0.5, G0, Math.sin(a) * 0.5],
        [Math.cos(a) * 0.2, 0.42, Math.sin(a) * 0.2],
        0.13,
        0.13,
        false,
      );
    mb.cyl(0, 0.4, 0, 0.32, 0.1, 6, { capBottom: true });
    lamp(mb, 0, 0.5, 0, 0.3, 0.24, 0.3);
    mb.use(mixHex(S, 0x7fae6a, 0.2), M.STONE).cyl(0, 0.73, 0, 0.72, 0.24, lod ? 6 : 10, {
      r1: 0.12,
      capBottom: lod === 0,
    });
    mb.cyl(0, 0.96, 0, 0.09, 0.15, 6, { r1: 0.02 });
  }),
  park_rock: D(
    (mb, lod, rng) => {
      for (const [x, z, r, h] of [
        [0, 0, 0.8, 0.62],
        [0.75, 0.3, 0.45, 0.34],
        [-0.55, 0.45, 0.36, 0.24],
      ]) {
        if (lod && r < 0.5) continue;
        const n = lod ? 5 : 7,
          a = rng.f(0, 6);
        const P = [],
          T = [];
        for (let i = 0; i < n; i++) {
          const t = a + (i / n) * TAU,
            f = rng.f(0.82, 1.12);
          P.push([x + Math.cos(t) * r * f, G0, z - Math.sin(t) * r * f * 0.8]);
          T.push([x + Math.cos(t) * r * f * 0.66, h * rng.f(0.75, 1.05), z - Math.sin(t) * r * f * 0.54]);
        }
        mb.use(0xa9aca6, M.STONE);
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          mb.quad(P[i], P[j], T[j], T[i]);
          mb.color(0xbcbfb6)
            .tri(T[i], T[j], [x, h * 1.12, z])
            .color(0xa9aca6);
        }
      }
    },
    { tint: [0xffffff, 0xf0eee6, 0xe6ece8] },
  ),
  park_topiary: D(
    (mb, lod, rng) => {
      lump(mb, 0, 0.42, 0, 0.62, 0.62, 0.62, {
        low: 0x3f8f58,
        top: 0x9ad07a,
        seg: lod ? 5 : 10,
        rings: lod ? 3 : 7,
        rng,
        rough: 0.03,
      });
    },
    { tint: TINTG },
  ),
  park_graves_a: D((mb, lod, rng) => {
    if (lod) {
      mb.use(0xb4b6b3, M.STONE).cbox(0, G0, 0, 8, 1.02 - G0, 0.42, 'xXYzZ');
      return;
    }
    for (let i = 0; i < 6; i++) {
      const x = -3.5 + i * 1.4;
      grave(
        mb,
        x,
        0,
        rng.f(0.92, 1.05),
        rng.f(1.15, 1.6),
        lod,
        rng.pick([0xa9adb0, 0xbfc1bd, 0x8f959c, 0xc9c5ba]),
        i % 3 === 1,
      );
    }
    mb.use(0xcfcdc4, M.STONE).box(-4.15, G0, 0.62, 4.15, 0.14, 0.72, 'xXYzZ');
    if (!lod) mb.box(-4.15, G0, -0.72, 4.15, 0.14, -0.62, 'xXYzZ');
  }),
  park_graves_b: D((mb, lod, rng) => {
    if (lod) {
      mb.use(0xb9bab4, M.STONE).cbox(-0.7, G0, 0, 6.6, 1.1 - G0, 0.44, 'xXYzZ');
      return;
    }
    for (let i = 0; i < 6; i++) {
      const x = -3.5 + i * 1.4;
      if (i === 4) {
        if (!lod) lump(mb, x, 0.2, 0, 0.4, 0.5, 0.4, { low: 0x4a9466, top: 0x9fd47e, seg: 6, rings: 4, rng });
        continue;
      }
      grave(mb, x, 0, rng.f(0.95, 1.1), rng.f(1.2, 1.75), lod, rng.pick([0xb5b8b2, 0x9aa1a8, 0xc6c0b4]), i % 2 === 0);
    }
    mb.use(0xcfcdc4, M.STONE).box(-4.15, G0, 0.62, 4.15, 0.14, 0.72, 'xXYzZ');
  }),
  park_graves_big: D((mb, lod, rng) => {
    if (lod) {
      for (const x of [-2.1, 2.1]) mb.use(0xb6b7b2, M.STONE).cbox(x, G0, -0.7, 1.1, 1.9 - G0, 0.9, 'xXYzZ');
      return;
    }
    for (let i = 0; i < 2; i++) {
      const x = -2.1 + i * 4.2;
      mb.use(0xcfcdc4, M.STONE).cbox(x, G0, 0, 3.7, 0.3 - G0, 3, 'xXYzZ');
      at(mb, x, 0.28, -0.7, 0, () => grave(mb, 0, 0, 1.35, 1.9, lod, rng.pick([0xa9adb0, 0x8f959c]), false));
      if (lod) continue;
      strip(
        mb.use(0xb9b7ad, M.STONE),
        [
          [x - 1.75, 1.4],
          [x - 1.75, -1.4],
          [x + 1.75, -1.4],
          [x + 1.75, 1.4],
        ],
        0.14,
        0.3,
        0.8,
      );
      for (const s of [-1, 1])
        lump(mb, x + s * 1.2, 0.5, 0.7, 0.36, 0.4, 0.36, { low: 0x4a9466, top: 0x9fd47e, seg: 6, rings: 4, rng });
    }
  }),
  park_stone: D((mb, lod) => {
    mb.use(0xb5b8b2, M.STONE).cbox(0, G0, 0, 1.7, 0.35 - G0, 1, 'xXYzZ');
    mb.prism(
      [
        [-0.55, -0.16],
        [0.5, -0.18],
        [0.6, 0.14],
        [-0.5, 0.17],
      ],
      0.35,
      2.1,
    );
    if (!lod) mb.use(0x55606e, M.PLAIN).box(-0.1, 0.8, 0.17, 0.1, 1.8, 0.19, 'xXyYZ');
  }),
  /** Tiny shrine with a gate, for the corner of a neighbourhood park. */
  park_hokora: D((mb, lod) => {
    mb.use(0xb9bcb4, M.STONE).cbox(0, G0, -0.6, 1.9, 0.5 - G0, 1.7, 'xXYzZ');
    mb.use(0xd9543c, M.WOOD).box(-0.5, 0.5, -1.15, 0.5, 1.6, -0.2, 'xXzZ');
    gableRoof(
      mb,
      -0.5,
      -1.15,
      0.5,
      -0.2,
      1.6,
      0.6,
      { over: 0.3, th: 0.08, hex: 0x4f7a68, gable: 0xd9543c, ridge: false },
      lod,
    );
    const s = lod ? 4 : 8,
      r = 0xd9543c;
    for (const x of [-0.85, 0.85]) pole(mb, r, x, 1.5, 0.08, 2.1, s);
    slab(mb, r, 0, 1.68, 1.5, 2.1, 0.13, 0.1, 'xXyYzZ');
    slab(mb, r, 0, 2.08, 1.5, 2.6, 0.16, 0.18, 'xXyYzZ');
    slab(mb, 0x3f4a5c, 0, 2.24, 1.5, 2.75, 0.07, 0.24, 'xXyYzZ');
    if (lod) return;
    slab(mb, 0xf6f2e8, 0, 0.75, -0.19, 0.6, 0.7, 0.02, 'xXyYZ');
    for (const x of [-0.62, 0.62]) {
      slab(mb, 0xf6f2e8, x, 0.5, 0.1, 0.16, 0.36, 0.2);
      slab(mb, 0xf6f2e8, x, 0.8, 0.16, 0.13, 0.13, 0.16);
    }
  }),
  // ------------------------------------------------------------------------------------------------ small buildings of neighbourhood parks
  park_wc: D(
    (mb, lod) => {
      slab(mb, 0xd3d0c8, 0, G0, 0, 4.2, 0.1 - G0, 3, 'xXYzZ', M.CONCRETE);
      mb.use(0xffffff, M.TILE_SMALL).box(-1.8, 0.1, -1.1, 1.8, 2.5, 0.8, 'xXzZ');
      slab(mb, 0xb0bcc6, 0, 2.5, 0, 4.2, 0.18, 2.8, 'xXyYzZ', M.ROOF_FLAT);
      if (lod) return;
      for (const [x, c] of [
        [-1, 0x3f86d6],
        [1, 0xe0607a],
      ]) {
        mb.use(0x4a4f5c, M.PLAIN).box(x - 0.45, 0.1, 0.8, x + 0.45, 2.1, 0.83, 'xXYZ');
        mb.use(c, M.PLAIN).box(x - 0.7, 1.5, 0.8, x - 0.52, 1.9, 0.83, 'xXyYZ');
      }
      slab(mb, 0xe6e2d6, 0, 0.1, 1.05, 0.1, 1.8, 0.5);
    },
    { tint: [0xf0e2c8, 0xd9e8e6, 0xf0d6c6, 0xe3ecd6] },
  ),
  park_wisteria: D((mb, lod, rng) => {
    mb.use(C.dark, M.WOOD);
    const X = 2.8,
      Zz = 1.3;
    for (const x of [-X, 0, X]) for (const z of [-Zz, Zz]) mb.cbox(x, G0, z, 0.14, 2.45 - G0, 0.14, 'xXzZ');
    if (lod) {
      mb.use(0x8cbf6d, M.LEAVES).box(-X - 0.4, 2.6, -Zz - 0.4, X + 0.4, 2.85, Zz + 0.4, 'xXYzZ');
      mb.use(0xb7a2dc, M.LEAVES).box(-X - 0.4, 2.2, -Zz - 0.4, X + 0.4, 2.6, Zz + 0.4, 'xXyzZ');
      return;
    }
    for (const z of [-Zz, Zz]) mb.cbox(0, 2.45, z, X * 2 + 0.7, 0.14, 0.12, 'xXyYzZ');
    for (let i = 0; i <= 9; i++) mb.cbox(-X + (i * X * 2) / 9, 2.59, 0, 0.08, 0.1, Zz * 2 + 0.7, 'xXyYzZ');
    for (let i = 0; i < 9; i++)
      lump(mb, rng.f(-X, X), 2.78, rng.f(-Zz, Zz), rng.f(0.6, 1), 0.22, rng.f(0.5, 0.8), {
        low: 0x6faa5c,
        top: 0xa9d880,
        seg: 6,
        rings: 3,
        rng,
      });
    for (let i = 0; i < 42; i++) {
      const h = rng.f(0.3, 0.65);
      mb.use(rng.pick([0xb59ae0, 0xc6b0ea, 0xa88ad8, 0xd9c8f2]), M.LEAVES).cyl(
        rng.f(-X, X),
        2.62 - h,
        rng.f(-Zz, Zz),
        0.03,
        h,
        5,
        { r1: 0.12, cap: false },
      );
    }
    slab(mb, C.wood, 0, 0.42, -Zz + 0.4, 4.6, 0.07, 0.4, 'xXyYzZ', M.WOOD);
    for (const x of [-1.8, 0, 1.8]) slab(mb, C.dark, x, G0, -Zz + 0.4, 0.1, 0.42 - G0, 0.32, 'xXzZ', M.WOOD);
  }),
  /** Steel hoops that keep bicycles and cars out of an entrance. */
  park_gatebars: D((mb, lod) => {
    for (const [x, z] of [
      [-0.75, 0],
      [0.75, 0],
    ]) {
      pipe(
        mb,
        C.yellow,
        [
          [x - 0.5, G0, z],
          [x - 0.5, 0.72, z],
          [x - 0.4, 0.82, z],
          [x + 0.4, 0.82, z],
          [x + 0.5, 0.72, z],
          [x + 0.5, G0, z],
        ],
        0.035,
        lod ? 3 : 7,
      );
    }
  }),
  // ------------------------------------------------------------------------------------------------ plants
  park_reeds: near(
    (mb, lod, rng) => {
      for (let i = 0; i < 15; i++) {
        const a = rng.f(0, TAU),
          r = rng.f(0, 0.65),
          x = Math.cos(a) * r,
          z = Math.sin(a) * r,
          h = rng.f(0.9, 1.7),
          t = rng.f(0, TAU),
          w = 0.035,
          dx = Math.cos(t),
          dz = Math.sin(t),
          b = rng.f(0.1, 0.4),
          hex = rng.pick([0x7fb35c, 0x93c06a, 0xa9c87a]);
        mb.use(hex, M.LEAVES);
        const p = [
          [x - dz * w, 0, z + dx * w],
          [x + dz * w, 0, z - dx * w],
          [x + dx * b, h, z + dz * b],
        ];
        mb.tri(p[0], p[1], p[2]);
        mb.tri(p[1], p[0], p[2]);
        if (i % 3 === 0) mb.use(0x9a6a45, M.PLAIN).cyl(x + dx * b * 0.8, h * 0.86, z + dz * b * 0.8, 0.035, 0.26, 5);
      }
    },
    { tint: TINTG },
  ),
  park_iris: near(
    (mb, lod, rng) => {
      for (let i = 0; i < 13; i++) {
        const a = rng.f(0, TAU),
          r = rng.f(0, 0.55),
          x = Math.cos(a) * r,
          z = Math.sin(a) * r,
          h = rng.f(0.45, 0.8),
          t = rng.f(0, TAU),
          w = 0.03,
          dx = Math.cos(t),
          dz = Math.sin(t);
        mb.use(0x6fae62, M.LEAVES);
        const p = [
          [x - dz * w, -0.05, z + dx * w],
          [x + dz * w, -0.05, z - dx * w],
          [x + dx * 0.14, h, z + dz * 0.14],
        ];
        mb.tri(p[0], p[1], p[2]);
        mb.tri(p[1], p[0], p[2]);
        if (i % 2 === 0)
          blossom(
            mb,
            { p: [x, h + 0.08, z], n: [0, 1, 0] },
            0.11,
            rng,
            rng.pick([0x8f7fe0, 0xa58be8, 0x7a6ad0, 0xf2ecfb]),
          );
      }
    },
    { tint: [0xffffff, 0xfff0ff, 0xf0f0ff] },
  ),
  park_tulips: near(
    (mb, lod, rng) => {
      for (let i = 0; i < 14; i++) {
        const x = -0.8 + (i % 7) * 0.27,
          z = i < 7 ? -0.16 : 0.16,
          h = rng.f(0.3, 0.42);
        mb.use(0x6fae62, M.LEAVES).cyl(x, -0.05, z, 0.014, h, 3, { cap: false });
        mb.use(0xffffff, M.PLAIN).cyl(x, h - 0.06, z, 0.045, 0.12, 5, { r1: 0.055 });
      }
    },
    { tint: [0xff7f8f, 0xffd257, 0xfff4f0, 0xf59ac0, 0xb59ae0] },
  ),
  park_lotus: near((mb, lod, rng) => {
    for (let i = 0; i < 9; i++) {
      const a = rng.f(0, TAU),
        r = rng.f(0, 1.6),
        x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      mb.use(rng.pick([0x74b862, 0x86c46e, 0x66ab5a]), M.LEAVES).cyl(x, 0.03 * i, z, 0.34, 0.02, 8, {
        a0: a,
        a1: a + 5.7,
      });
      if (i % 3 === 0) blossom(mb, { p: [x, 0.12, z], n: [0, 1, 0] }, 0.17, rng, 0xf9b3cf);
    }
  }),
  // ------------------------------------------------------------------------------------------------ zoo
  park_elephant: D((mb, lod) => {
    const g = 0xa3aab6,
      q = beast(mb, lod, {
        l: 3.6,
        h: 2.8,
        w: 1.9,
        hex: g,
        neck: 0.35,
        up: 0.4,
        head: [1.1, 1.1, 0.95],
        leg: 0.27,
        tail: 0.9,
      }),
      t = q.top;
    mb.use(g, M.PLAIN);
    mb.tube(
      [
        [0, t[1], t[2] + 0.8],
        [0, t[1] - 0.5, t[2] + 1.15],
        [0, t[1] - 1.4, t[2] + 1.2],
        [0, t[1] - 1.8, t[2] + 1.45],
      ],
      0.16,
      lod ? 4 : 7,
    );
    for (const s of [-1, 1]) {
      mb.use(mixHex(g, 0xffd6d6, 0.15), M.PLAIN);
      const a = [s * 0.48, t[1] + 0.45, t[2] + 0.1],
        b = [s * 1.25, t[1] + 0.25, t[2] - 0.35],
        c = [s * 1.05, t[1] - 0.75, t[2] - 0.3],
        d = [s * 0.48, t[1] - 0.5, t[2] + 0.05];
      mb.quad(a, b, c, d);
      mb.quad(d, c, b, a);
      if (!lod)
        mb.use(0xf6f0e0, M.PLAIN).beam(
          [s * 0.3, t[1] - 0.4, t[2] + 0.8],
          [s * 0.36, t[1] - 0.65, t[2] + 1.45],
          0.09,
          0.09,
        );
    }
  }),
  park_giraffe: D((mb, lod, rng) => {
    beast(mb, lod, {
      l: 2.3,
      h: 2.9,
      w: 0.95,
      hex: 0xf0c878,
      belly: 0xf6e3b4,
      neck: 2.3,
      up: 1.25,
      head: [0.75, 0.36, 0.3],
      leg: 0.11,
      tail: 0.8,
    });
    if (lod) return;
    mb.use(0xb9773f, M.PLAIN);
    for (let i = 0; i < 16; i++) {
      const s = i % 2 ? 1 : -1,
        z = -0.8 + (i / 16) * 1.7,
        y = rng.f(1.9, 2.6);
      mb.cbox(s * 0.44, y, z, 0.08, 0.24, 0.22, 'xXyYzZ');
    }
    for (let i = 0; i < 7; i++) {
      const f = 0.1 + i * 0.12,
        y = 2.55 + Math.sin(1.25) * 2.3 * f,
        z = 0.86 + Math.cos(1.25) * 2.3 * f;
      for (const s of [-1, 1]) mb.cbox(s * 0.125, y, z, 0.03, 0.17, 0.17, 'xXyYzZ');
    }
  }),
  park_zebra: D((mb, lod) => {
    beast(mb, lod, {
      l: 1.9,
      h: 1.45,
      w: 0.66,
      hex: 0xf4f2ec,
      belly: 0x4a4f5c,
      neck: 0.62,
      up: 0.95,
      head: [0.55, 0.28, 0.24],
      leg: 0.07,
    });
    if (lod) return;
    mb.use(0x4a4f5c, M.PLAIN);
    for (let i = 0; i < 8; i++) {
      const z = -0.72 + i * 0.2;
      mb.push()
        .translate(0, 1.1, z)
        .rotateX(Math.PI / 2)
        .cyl(0, -0.035, 0, 0.338, 0.07, 9, { cap: true, capBottom: true })
        .pop();
    }
  }),
  park_lion: D((mb, lod, rng) => {
    const q = beast(mb, lod, {
      l: 1.7,
      h: 1.1,
      w: 0.58,
      hex: 0xe6b873,
      neck: 0.3,
      up: 0.8,
      head: [0.42, 0.34, 0.34],
      leg: 0.09,
      tail: 0.8,
    });
    lump(mb, 0, q.top[1] + 0.02, q.top[2] - 0.04, 0.42, 0.45, 0.3, {
      low: 0xa8693a,
      top: 0xc98447,
      seg: lod ? 5 : 9,
      rings: lod ? 3 : 5,
      rng,
    });
  }),
  park_bear: D((mb, lod) => {
    beast(mb, lod, {
      l: 1.9,
      h: 1.25,
      w: 0.95,
      hex: 0x8a6550,
      belly: 0xb08a6c,
      neck: 0.25,
      up: 0.5,
      head: [0.5, 0.44, 0.46],
      leg: 0.15,
      tail: 0,
    });
  }),
  park_rhino: D((mb, lod) => {
    const q = beast(mb, lod, {
        l: 2.9,
        h: 1.7,
        w: 1.25,
        hex: 0x9da4a8,
        neck: 0.4,
        up: 0.1,
        head: [0.95, 0.6, 0.5],
        leg: 0.2,
        tail: 0.5,
      }),
      t = q.top;
    mb.use(0xdcd6c6, M.PLAIN);
    mb.push()
      .translate(0, t[1] + 0.25, t[2] + 0.65)
      .cyl(0, 0, 0, 0.12, 0.55, lod ? 4 : 7, { r1: 0.02 })
      .pop();
  }),
  park_capybara: D((mb, lod) => {
    beast(mb, lod, {
      l: 1.05,
      h: 0.58,
      w: 0.44,
      hex: 0xb08a62,
      belly: 0x8f6a4a,
      neck: 0.1,
      up: 0.5,
      head: [0.36, 0.26, 0.24],
      leg: 0.06,
      tail: 0,
    });
  }),
  park_panda: D((mb, lod) => {
    const W = 0xf6f4ee,
      K = 0x3a3f4c;
    mb.use(W, M.PLAIN).sphere(0, 0.62, 0, 0.55, lod ? 6 : 12, lod ? 4 : 8, { sy: 1.05 });
    mb.sphere(0, 1.3, 0.12, 0.38, lod ? 6 : 12, lod ? 4 : 7);
    mb.use(K, M.PLAIN);
    for (const s of [-1, 1]) {
      mb.sphere(s * 0.28, 1.6, 0.05, 0.13, lod ? 4 : 7, 4);
      mb.beam([s * 0.42, 0.95, 0.1], [s * 0.25, 0.65, 0.52], 0.2, 0.2);
      mb.beam([s * 0.35, 0.2, 0.2], [s * 0.42, 0.16, 0.8], 0.24, 0.24);
      if (!lod) mb.cbox(s * 0.14, 1.3, 0.46, 0.12, 0.13, 0.06, 'xXyYZ');
    }
    if (!lod) {
      mb.cbox(0, 1.2, 0.48, 0.08, 0.06, 0.05, 'xXyYZ');
      mb.use(0x8cc66e, M.PLAIN).beam([-0.1, 0.5, 0.6], [0.25, 1.15, 0.6], 0.04, 0.04);
    }
  }),
  park_monkey: D((mb, lod) => {
    const H = 0x9a7658;
    mb.use(H, M.PLAIN).sphere(0, 0.34, 0, 0.24, lod ? 5 : 9, lod ? 3 : 6, { sy: 1.25 });
    mb.sphere(0, 0.76, 0.05, 0.17, lod ? 5 : 9, lod ? 3 : 6);
    mb.use(0xf0b8a0, M.PLAIN).cbox(0, 0.67, 0.18, 0.2, 0.17, 0.06, 'xXyYZ');
    if (lod) return;
    mb.use(H, M.PLAIN);
    for (const s of [-1, 1]) {
      mb.beam([s * 0.2, 0.52, 0.05], [s * 0.2, 0.08, 0.25], 0.08, 0.08);
      mb.beam([s * 0.14, 0.1, 0.05], [s * 0.2, 0.05, 0.35], 0.1, 0.1);
    }
    mb.tube(
      [
        [0, 0.12, -0.2],
        [0.1, 0.06, -0.45],
        [0.2, 0.2, -0.6],
      ],
      0.03,
      5,
    );
  }),
  park_penguin: D((mb, lod) => {
    mb.use(0x3f4a66, M.PLAIN).sphere(0, 0.38, 0, 0.21, lod ? 5 : 9, lod ? 4 : 7, { sy: 1.75 });
    mb.sphere(0, 0.82, 0.02, 0.13, lod ? 5 : 9, lod ? 3 : 6);
    mb.use(0xfaf8f2, M.PLAIN).sphere(0, 0.36, 0.06, 0.18, lod ? 5 : 9, lod ? 3 : 6, { sy: 1.6 });
    if (lod) return;
    mb.use(0xf6a13c, M.PLAIN).cbox(0, 0.8, 0.17, 0.06, 0.04, 0.12, 'xXyYzZ');
    for (const s of [-1, 1]) {
      mb.cbox(s * 0.09, 0, 0.08, 0.1, 0.04, 0.18, 'xXYzZ');
      mb.use(0x3f4a66, M.PLAIN)
        .beam([s * 0.2, 0.62, 0], [s * 0.3, 0.26, 0.02], 0.05, 0.13)
        .use(0xf6a13c, M.PLAIN);
    }
  }),
  park_flamingo: D((mb, lod) => {
    const P = 0xf79aae;
    mb.use(P, M.PLAIN);
    mb.push()
      .translate(0, 0.92, 0)
      .sphere(0, 0, 0, 0.2, lod ? 5 : 9, lod ? 3 : 6)
      .pop();
    mb.beam([0, 0.95, -0.1], [0, 0.88, -0.42], 0.2, 0.1);
    mb.tube(
      [
        [0, 0.98, 0.14],
        [0, 1.2, 0.3],
        [0, 1.42, 0.18],
        [0, 1.5, 0.3],
      ],
      0.04,
      lod ? 3 : 6,
    );
    if (!lod)
      mb.cbox(0, 1.44, 0.34, 0.09, 0.1, 0.14, 'xXyYzZ')
        .use(0x3a3f4c, M.PLAIN)
        .beam([0, 1.48, 0.42], [0, 1.4, 0.5], 0.04, 0.05);
    mb.use(0xe8788e, M.PLAIN);
    for (const s of [-1, 1]) mb.cyl(s * 0.07, 0, 0.02, 0.016, 0.8, 4, { cap: false });
  }),
};
/** Solid box for walk mode [w, d, h] and the farthest level on which a thing is drawn into the mesh of the cell. */
export const INFO = {
  park_swing: { solid: [5.6, 0.4, 0.6], far: 1 },
  park_slide: { solid: [1.1, 4.4, 1.8], far: 1 },
  park_combo: { solid: [7, 2.4, 2], far: 1 },
  park_octopus: { solid: [4.6, 4.6, 3], far: 1 },
  park_dome: { solid: [3.8, 3.8, 1.6], far: 1 },
  park_sandpit: { solid: null, far: 1 },
  park_seesaw: { solid: [3.6, 0.4, 0.6], far: 1 },
  park_bars: { solid: [4.4, 0.2, 1.4], far: 1 },
  park_spring: { solid: [0.5, 0.9, 0.9], far: 0 },
  park_tires: { solid: null, far: 0 },
  park_goal: { solid: [7.4, 0.2, 2.4], far: 1 },
  park_hoop: { solid: [0.3, 0.3, 3], far: 1 },
  park_net: { solid: [12.8, 0.1, 1], far: 1 },
  park_backstop: { solid: [9, 0.4, 5], far: 1 },
  park_flood: { solid: [0.6, 0.6, 5], far: 1 },
  park_golfflag: { solid: null, far: 0 },
  park_ramp: { solid: [6, 4, 1.6], far: 1 },
  park_rail: { solid: [4, 0.1, 0.4], far: 0 },
  park_fountain: { solid: [9.4, 9.4, 1], far: 2 },
  park_jet: { solid: null, far: 1 },
  park_sculpt: { solid: [1.6, 1.6, 3], far: 1 },
  park_clock: { solid: [0.4, 0.4, 4], far: 1 },
  park_stage: { solid: [11, 7, 3], far: 1 },
  park_foodtruck: { solid: [5, 2, 2.7], far: 1 },
  park_umbrella: { solid: [1, 1, 1], far: 1 },
  park_table: { solid: [1.8, 1.7, 0.7], far: 0 },
  park_bbq: { solid: [1.5, 0.8, 0.9], far: 0 },
  park_tent: { solid: [2.6, 3, 1.6], far: 1 },
  park_scope: { solid: [0.3, 0.3, 1.3], far: 0 },
  park_board: { solid: [1.8, 0.3, 2], far: 0 },
  park_sign: { solid: [1, 0.4, 0.8], far: 0 },
  park_tap: { solid: [0.4, 0.4, 0.9], far: 0 },
  park_lantern: { solid: [0.6, 0.6, 1.6], far: 0 },
  park_yukimi: { solid: [0.9, 0.9, 1], far: 0 },
  park_rock: { solid: [1.2, 1, 0.6], far: 0 },
  park_topiary: { solid: [1, 1, 1], far: 0 },
  park_graves_a: { solid: [8.2, 0.9, 1.4], far: 1 },
  park_graves_b: { solid: [8.2, 0.9, 1.4], far: 1 },
  park_graves_big: { solid: [8, 3, 1.4], far: 1 },
  park_stone: { solid: [1.7, 1, 2], far: 0 },
  park_hokora: { solid: [1.9, 1.7, 2], far: 1 },
  park_wc: { solid: [3.8, 2.2, 2.5], far: 1 },
  park_wisteria: { solid: null, far: 1 },
  park_gatebars: { solid: null, far: 0 },
  park_elephant: { solid: [1.9, 4.4, 2.8], far: 1 },
  park_giraffe: { solid: [1, 2.6, 3], far: 1 },
  park_zebra: { solid: [0.7, 2.2, 1.5], far: 1 },
  park_lion: { solid: [0.7, 2, 1.2], far: 1 },
  park_bear: { solid: [1, 2.2, 1.3], far: 1 },
  park_rhino: { solid: [1.3, 3.4, 1.7], far: 1 },
  park_capybara: { solid: [0.5, 1.2, 0.6], far: 0 },
  park_panda: { solid: [1, 1.2, 1.6], far: 0 },
  park_monkey: { solid: null, far: 0 },
  park_penguin: { solid: null, far: 0 },
  park_flamingo: { solid: null, far: 0 },
};
