// 国会议事堂 National Diet: two chamber wings around a stepped-pyramid tower, eight-column portico, forecourt with an oval
// lawn, clipped pines and an iron fence. Local +z = front (east). Uses the masonry kit of central_station.js.
import { M } from '../../core/matids.js';
import {
  onWall,
  bay,
  grid,
  stripes,
  sweep,
  ring4,
  lathe,
  ringXY,
  steps,
  balustrade,
  column,
  ground,
  island,
  glyphs,
  candelabra,
  bench,
  tree,
  flagpole,
  flowers,
} from './central_station.js';

const STONE = 0xf1e8d8,
  SHADE = 0xe2d5c0,
  BASE = 0xd6cbb9,
  PYR = 0xd9cdb8,
  COPPER = 0x8fbfa8,
  BRONZE = 0x6b7f78,
  GL = 0xa9cfe6,
  LAWN = 0x9fd077,
  HEDGE = 0x5ba35a;
const S = { hex: STONE, mat: M.STONE, trim: SHADE, glass: GL, sash: 0xf6f3ea };
const Y0 = 0.15,
  YB = 5.6,
  YE = 16,
  HW = 18.6; // paving, top of the rusticated base, underside of the entablature, parapet
const ROWS = [
  { y0: Y0, y1: YB, w: 1.7, c: 1.7, d: 4.3, mx: 2, my: 2, rev: 0.45, sill: true, key: true },
  {
    y0: YB,
    y1: 10.9,
    w: 1.8,
    c: 6.7,
    d: 9.7,
    mx: 2,
    my: 3,
    rev: 0.4,
    trim: 0.26,
    sill: true,
    alt: [{ hood: 'tri' }, { hood: 'arc' }],
  },
  { y0: 10.9, y1: YE, w: 1.8, c: 12, d: 14.6, mx: 2, my: 2, rev: 0.4, trim: 0.26, sill: true },
];
const RUST = [0.95, 1.6, 2.25, 2.9, 3.55, 4.2];
const entab = (y, k = 1) => [
  [0, y],
  [0.2 * k, y],
  [0.2 * k, y + 0.9],
  [0.45 * k, y + 1.05],
  [0.95 * k, y + 1.2],
  [0.95 * k, y + 1.55],
  [0.1, y + 1.7],
];

/** Pilaster with base and capital between two bays. */
function pilaster(mb, x, w, y0, y1, out = 0.34) {
  mb.use(STONE, M.STONE)
    .box(x - w / 2, y0 + 0.5, 0, x + w / 2, y1 - 0.7, out, 'xXZ')
    .box(x - w / 2 - 0.14, y0, 0, x + w / 2 + 0.14, y0 + 0.5, out + 0.14, 'xXYZ')
    .box(x - w / 2 - 0.1, y1 - 0.7, 0, x + w / 2 + 0.1, y1 - 0.5, out + 0.1, 'xXyYZ')
    .box(x - w / 2 - 0.02, y1 - 0.5, 0, x + w / 2 + 0.02, y1 - 0.25, out + 0.03, 'xXZ')
    .box(x - w / 2 - 0.2, y1 - 0.25, 0, x + w / 2 + 0.2, y1, out + 0.2, 'xXyZ');
}
/** One facade of the body: rusticated base, giant order, entablature is added by the caller. rich = pilasters. */
function front(mb, x0, z0, x1, z1, n, lod, rich = true) {
  onWall(mb, x0, z0, x1, z1, (L) => {
    if (lod) {
      mb.facade(0, 0, L, 0, Y0, YB, M.WIN_PUNCHED, L / n, 5.4, BASE);
      mb.facade(0, 0, L, 0, YB, YE, M.WIN_PUNCHED, L / n, 5.2, STONE);
      if (rich)
        for (let i = 0; i <= n; i += 2)
          mb.use(STONE, M.STONE).box(
            (L * i) / n - (i ? 0.6 : 0),
            YB,
            0,
            (L * i) / n + (i < n ? 0.6 : 0),
            YE,
            0.4,
            'xXZ',
          );
      return;
    }
    grid(mb, 0, L, n, [ROWS[0]], { ...S, hex: BASE });
    grid(mb, 0, L, n, ROWS.slice(1), S);
    for (const y of RUST) stripes(mb, 0, L, n, [y], 1.7, BASE, 0.56, 0.06);
    mb.use(BASE, M.STONE).box(0, 4.86, 0, L, 5.36, 0.06, 'yYZ');
    for (let i = 1; i < n; i++) if (rich) pilaster(mb, (L * i) / n, 1.05, YB + 0.25, YE);
    mb.use(SHADE, M.STONE);
    for (let i = 0; i < n; i++)
      mb.box((L * (i + 0.5)) / n - 0.9, 10.55, 0, (L * (i + 0.5)) / n + 0.9, 11.25, 0.06, 'xXyYZ');
  });
}
/** Closed or open run of mouldings around a block. */
function mouldings(mb, line, lod, o) {
  if (lod) {
    mb.use(STONE, M.STONE);
    sweep(
      mb,
      line,
      [
        [0, YE],
        [0.9, YE + 0.9],
        [0.9, YE + 1.55],
        [0.1, YE + 1.65],
        [0.1, HW],
        [-0.6, HW],
      ],
      o,
    );
    return;
  }
  mb.use(BASE, M.STONE);
  sweep(
    mb,
    line,
    [
      [0.4, Y0],
      [0.4, 0.7],
      [0.18, 0.85],
    ],
    o,
  );
  mb.use(SHADE, M.STONE);
  sweep(
    mb,
    line,
    [
      [0, YB - 0.24],
      [0.24, YB - 0.24],
      [0.24, YB + 0.22],
      [0, YB + 0.25],
    ],
    o,
  );
  mb.use(STONE, M.STONE);
  sweep(mb, line, entab(YE), o);
  sweep(
    mb,
    line,
    [
      [0.1, YE + 1.7],
      [0.1, HW - 0.3],
      [0.24, HW - 0.24],
      [0.24, HW],
      [-0.5, HW],
      [-0.5, YE + 1.3],
    ],
    o,
  );
}
const roof = (mb, x0, z0, x1, z1, y, hex = 0xcdd3cf) => mb.use(hex, M.ROOF_FLAT).box(x0, y, z0, x1, y, z1, 'Y');
function wing(mb, s, lod) {
  // s = 1 south wing, -1 north wing
  const X = (a, b) => (s > 0 ? [a, b] : [-b, -a]),
    [a, b] = X(23, 79);
  front(mb, a, -5, b, -5, 11, lod);
  front(mb, b, -43, a, -43, 11, lod, false);
  for (const l of [
    [
      [a, -5],
      [b, -5],
    ],
    [
      [b, -43],
      [a, -43],
    ],
  ])
    mouldings(mb, l, lod, { closed: false });
  roof(mb, a, -42.6, b, -5.4, YE + 1.35);
  // chamber: clerestory, stepped copper roof, glass laylight
  const cx = s * 51,
    R = ring4(cx - 16, -35, cx + 16, -13),
    y = YE + 1.35,
    h = 4.2;
  R.forEach((p, i) => {
    const q = R[(i + 1) % 4];
    onWall(mb, p[0], p[1], q[0], q[1], (L) =>
      lod
        ? mb.facade(0, 0, L, 0, y, y + h, M.WIN_PUNCHED, 3.2, 4.2, STONE)
        : grid(
            mb,
            0,
            L,
            Math.round(L / 3.2),
            [{ y0: y, y1: y + h, w: 1.9, c: y + 1.3, d: y + 3.5, rise: 0.95, mx: 2, my: 1, trim: 0.2 }],
            S,
          ),
    );
  });
  mb.use(STONE, M.STONE);
  sweep(
    mb,
    R,
    lod
      ? [
          [0, y + h],
          [0.7, y + h + 0.3],
          [0.7, y + h + 0.8],
        ]
      : entab(y + h, 0.7),
  );
  mb.use(COPPER, M.ROOF_METAL);
  sweep(mb, R, [
    [lod ? 0.7 : 0.07, y + h + (lod ? 0.8 : 1.7)],
    [-2.2, y + h + 2.6],
    [-2.2, y + h + 3.2],
    [-4.6, y + h + 4],
    [-4.6, y + h + 4.5],
  ]);
  mb.use(0xb5d8f2, M.GLASS_ROOF);
  sweep(mb, R, [
    [-4.6, y + h + 4.5],
    [-10.99, y + h + 7.2],
  ]);
  if (lod) return;
  mb.use(0xf3f1ea);
  for (const x of [-7, 0, 7]) mb.cbox(cx + x, y + h + 7.05, -24, 0.3, 0.35, 0.3, 'xXzZY'); // roof plant: vents and a row of low skylights
  for (let i = 0; i < 5; i++) {
    const x = a + 6 + i * 11;
    for (const z of [-39.5, -9]) {
      mb.use(0xe3e8ec, M.METAL_PANEL).cbox(x, y, z, 2.6, 1.3, 1.6, 'xXzZY');
      mb.use(0xb5d8f2, M.GLASS).cbox(x + 5, y, z, 3.4, 0.5, 1.4, 'xXzZY');
    }
  }
}
function endPavilion(mb, s, lod) {
  const [x0, x1] = s > 0 ? [79, 103] : [-103, -79],
    z0 = -47,
    z1 = -1,
    R = ring4(x0, z0, x1, z1),
    inner = s > 0 ? 3 : 1;
  R.forEach((p, i) => {
    const q = R[(i + 1) % 4];
    if (i === inner) {
      onWall(mb, p[0], p[1], q[0], q[1], (L) =>
        mb
          .use(STONE, M.STONE)
          .box(0, Y0, 0, 4, YE, 0, 'Z')
          .box(L - 4, Y0, 0, L, YE, 0, 'Z'),
      );
      return;
    }
    front(mb, p[0], p[1], q[0], q[1], i & 1 ? 9 : 5, lod, true);
  });
  mouldings(mb, R, lod);
  if (!lod)
    for (const [x, z] of R)
      mb.use(STONE, M.STONE).cbox(
        x + (x < (x0 + x1) / 2 ? 0.25 : -0.25),
        YB + 0.25,
        z + (z < -24 ? 0.25 : -0.25),
        1.36,
        YE - YB - 0.25,
        1.36,
        'xXzZ',
      );
  roof(mb, x0 + 0.4, z0 + 0.4, x1 - 0.4, z1 - 0.4, YE + 1.35);
  // stepped attic echoes the tower
  mb.use(STONE, M.STONE);
  const A = ring4(x0 + 3, z0 + 3, x1 - 3, z1 - 3),
    y = YE + 1.35;
  sweep(mb, A, [
    [0, y],
    [0, y + 3.6],
    [0.3, y + 3.7],
    [0.3, y + 4.1],
    [-1.6, y + 4.1],
  ]);
  mb.use(PYR, M.STONE);
  sweep(mb, A, [
    [-1.6, y + 4.1],
    [-1.6, y + 5.1],
    [-3, y + 5.1],
    [-3, y + 6.1],
    [-4.4, y + 6.1],
    [-4.4, y + 7.1],
  ]);
  mb.use(COPPER, M.ROOF_METAL);
  sweep(mb, A, [
    [-4.4, y + 7.1],
    [-8.99, y + 8.6],
  ]);
  if (lod) return;
  for (const [z, t] of [
    [z1 - 3, 1],
    [z0 + 3, -1],
  ])
    onWall(mb, t > 0 ? x0 + 3 : x1 - 3, z, t > 0 ? x1 - 3 : x0 + 3, z, (L) => {
      for (let i = 0; i < 5; i++) {
        const x = (L * (i + 0.5)) / 5;
        mb.use(SHADE, M.STONE).box(x - 1.15, y + 1.2, 0, x + 1.15, y + 3.1, 0.06, 'xXyYZ');
      }
    });
}
/** Middle block with the portico. */
function middle(mb, lod) {
  const x0 = -23,
    x1 = 23,
    z0 = -53,
    z1 = 3,
    FL = 2.4,
    PX = 16.4,
    PZ = 11;
  const H = 20.4;
  for (const s of [-1, 1]) {
    front(mb, s > 0 ? PX : x0, z1, s > 0 ? x1 : -PX, z1, 1, lod, false);
    onWall(mb, ...(s > 0 ? [x1, z1, x1, z0] : [x0, z0, x0, z1]), (L) => 0);
    front(mb, ...(s > 0 ? [x1, z1, x1, -5] : [x0, -5, x0, z1]), 2, lod, false);
    front(mb, ...(s > 0 ? [x1, -43, x1, z0] : [x0, z0, x0, -43]), 3, lod, false);
  }
  front(mb, x1, z0, x0, z0, 9, lod, true);
  const R = ring4(x0, z0, x1, z1);
  mb.use(STONE, M.STONE);
  if (!lod) {
    mb.use(BASE, M.STONE);
    for (const l of [
      [
        [x0, z0 + 10],
        [x0, z0],
        [x1, z0],
        [x1, z0 + 10],
      ].reverse(),
      [
        [x0, z1 - 8],
        [x0, z1],
        [-PX, z1],
      ],
      [
        [PX, z1],
        [x1, z1],
        [x1, z1 - 8],
      ],
    ]) {
      mb.use(BASE, M.STONE);
      sweep(
        mb,
        l,
        [
          [0.4, Y0],
          [0.4, 0.7],
          [0.18, 0.85],
        ],
        { closed: false },
      );
      mb.use(SHADE, M.STONE);
      sweep(
        mb,
        l,
        [
          [0, YB - 0.24],
          [0.24, YB - 0.24],
          [0.24, YB + 0.22],
          [0, YB + 0.25],
        ],
        { closed: false },
      );
    }
    mb.use(STONE, M.STONE);
  }
  sweep(mb, R, [
    ...(lod
      ? [
          [0, YE],
          [0.95, YE + 1.2],
          [0.95, YE + 1.6],
          [0, YE + 1.7],
        ]
      : entab(YE + 0.03)),
    [0, YE + 1.75],
    [0, H - 0.35],
    [0.25, H - 0.3],
    [0.25, H],
    [-0.6, H],
    [-0.6, H - 1],
  ]);
  roof(mb, x0 + 0.5, z0 + 0.5, x1 - 0.5, z1 - 0.5, H - 0.9);
  // rear entrance for members, skylights over the central hall
  if (!lod) {
    for (const x of [-4.2, 4.2]) for (const z of [-55.2]) column(mb, x, Y0, z, 0.42, 4.6, STONE);
    mb.use(STONE, M.STONE).box(-5.6, 4.75, -56.2, 5.6, 5.3, z0, 'xXyYz');
    mb.use(BRONZE).box(-1.6, Y0, z0 - 0.42, 1.6, 3.6, z0, 'xXYz');
    mb.use(GL, M.GLASS)
      .box(-1.4, 0.4, z0 - 0.46, -0.1, 3.3, z0 - 0.42, 'z')
      .box(0.1, 0.4, z0 - 0.46, 1.4, 3.3, z0 - 0.42, 'z');
    for (const s of [-1, 1])
      for (let i = 0; i < 4; i++) {
        mb.use(0xe3e8ec, M.METAL_PANEL).cbox(s * 19.4, H - 0.9, -44 + i * 11, 2.6, 0.5, 7, 'xXzZ');
        mb.use(0xb5d8f2, M.GLASS_ROOF);
        mb.push().translate(s * 19.4, 0, -44 + i * 11);
        mb.quad([-1.3, H - 0.4, 3.5], [0, H + 0.4, 3.5], [0, H + 0.4, -3.5], [-1.3, H - 0.4, -3.5].slice());
        mb.pop();
      }
  }
  // portico: podium, stairs, columns, entablature, name
  onWall(mb, -PX, z1, PX, z1, (L) => {
    if (lod) {
      mb.use(0xcfd6d8, M.STONE).box(0, FL, 0, L, YE, 0, 'Z');
      mb.use(GL, M.GLASS);
      for (let i = 0; i < 7; i += 2)
        mb.box((L * (i + 0.5)) / 7 - 1.1, FL, 0, (L * (i + 0.5)) / 7 + 1.1, 12, 0.12, 'xXYZ');
    } else {
      grid(
        mb,
        0,
        L,
        7,
        [
          {
            y0: FL,
            y1: 10.4,
            w: 2.5,
            c: FL,
            d: 8.2,
            rise: 1.25,
            mx: 2,
            my: 4,
            fan: 6,
            door: true,
            trim: 0.4,
            key: true,
            rev: 0.5,
            sash: BRONZE,
          },
          { y0: 10.4, y1: YE, w: 2.2, c: 11.4, d: 14.4, mx: 2, my: 2, trim: 0.3, sill: true },
        ],
        S,
      );
      mb.use(SHADE, M.STONE);
      for (let i = 1; i < 7; i++) mb.box((L * i) / 7 - 0.4, FL, 0, (L * i) / 7 + 0.4, YE, 0.16, 'xXZ');
    }
  });
  mb.use(BASE, M.STONE)
    .box(-PX - 1.2, Y0, z1, PX + 1.2, FL, PZ, 'xXZ')
    .box(-PX - 1.2, FL, z1, PX + 1.2, FL, PZ, 'Y');
  if (lod) mb.quad([-PX, Y0, PZ + 5.4], [PX, Y0, PZ + 5.4], [PX, FL, PZ + 0.02], [-PX, FL, PZ + 0.02]);
  else steps(mb, -PX, PX, PZ + 5.4, Y0, FL, 15, 0.36, 0xe6ddcd, '');
  for (const s of [-1, 1]) {
    const x = s * (PX + 0.6);
    mb.use(BASE, M.STONE).box(x - 0.6, Y0, PZ, x + 0.6, FL + 0.6, PZ + 6.2, 'xXZY');
    if (lod) continue;
    mb.use(BASE, M.STONE).box(x - 1, Y0, PZ + 6.2, x + 1, FL + 1, PZ + 8.2, 'xXzZY');
    candelabra(mb, x, FL + 1, PZ + 7.2, 4.4, 5, BRONZE);
  }
  for (let i = 0; i < 8; i++) {
    const x = -PX + 1.4 + ((2 * PX - 2.8) * i) / 7;
    column(mb, x, FL, PZ - 1.4, 0.92, YE - FL, STONE, lod, 'leaf');
    if (!lod && (i === 0 || i === 7)) column(mb, x, FL, z1 + 1.5, 0.8, YE - FL, STONE, 0, 'leaf');
  }
  mb.use(STONE, M.STONE);
  const PL = [
    [-PX, z1],
    [-PX, PZ],
    [PX, PZ],
    [PX, z1],
  ];
  if (lod) mb.box(-PX, YE, z1 + 1, PX, 21.6, PZ, 'xXyYZ');
  else {
    mb.box(-PX, YE, z1, PX, YE, PZ, 'y');
    sweep(
      mb,
      PL,
      [
        ...entab(YE),
        [0, YE + 1.75],
        [0, 20.8],
        [0.25, 20.9],
        [0.25, 21.3],
        [-0.9, 21.3],
        [-0.9, 21.9],
        [-1.8, 21.9],
        [-1.8, 22.5],
        [-5.6, 22.5],
      ],
      { closed: false },
    );
    onWall(mb, -PX, PZ, PX, PZ, (L) => {
      glyphs(mb, '国会', L / 2, YE + 3.3, 1.9, 0xc89a3c, { z: 0.02, gap: 2.2 });
      for (const s of [-1, 1]) {
        mb.use(SHADE, M.STONE);
        for (let k = 0; k < 4; k++) {
          const x = L / 2 + s * (5.6 + k * 2.8);
          mb.box(x - 1, YE + 2.4, 0, x + 1, 20.3, 0.07, 'xXyYZ');
          mb.use(STONE, M.STONE);
          ringXY(mb, x, YE + 3.35, 0.42, 0.6, 0.13, 0.06, 16);
          ringXY(mb, x, YE + 3.35, 0, 0.24, 0.13, 0.06, 10);
          mb.use(SHADE, M.STONE);
        }
      }
    });
    for (let i = 0; i < 3; i++) {
      mb.use(BRONZE).cyl(-7 + i * 7, 11.6, 7, 0.035, 4.4, 5, { cap: false });
      mb.use(0xfff3d2, M.EMISSIVE, 90);
      lathe(
        mb,
        -7 + i * 7,
        7,
        [
          [0.1, 10],
          [0.5, 10.3],
          [0.62, 11.2],
          [0.3, 11.6],
          [0, 11.65],
        ],
        10,
      );
    }
  }
}

/** The tower: plinth, shaft with slot windows, open loggia, stepped pyramid, lantern. */
function tower(mb, lod) {
  const cz = -24,
    Q = (h) => ring4(-h, cz - h, h, cz + h),
    sides = (h, fn) =>
      Q(h).forEach((p, i, a) => {
        const q = a[(i + 1) % 4];
        onWall(mb, p[0], p[1], q[0], q[1], (L) => fn(L, i));
      });
  mb.use(STONE, M.STONE);
  sweep(mb, Q(16), [
    [0, 19.5],
    [0, 23.4],
    [0.35, 23.6],
    [0.35, 24.1],
    [-1, 24.1],
    [-1, 25.6],
    [-2, 25.6],
    [-2, 26.4],
    [-3.2, 26.4],
  ]);
  const h = 12.8,
    y0 = 26.4,
    y1 = 41;
  sides(h, (L) => {
    if (lod) {
      mb.use(STONE, M.STONE).box(0, y0, 0, L, y1, 0, 'Z');
      mb.use(0x8fb9da, M.GLASS);
      for (const k of [-1, 0, 1]) mb.box(L / 2 + k * 5 - 1.1, y0 + 1.6, 0, L / 2 + k * 5 + 1.1, y1 - 1.8, 0.12, 'xXYZ');
      mb.use(STONE, M.STONE);
      for (const x of [2, L - 2]) mb.box(x - 1.9, y0, 0, x + 1.9, y1 - 2.6, 0.7, 'xXYZ');
      return;
    }
    const e = 5.3,
      w = (L - 2 * e) / 3;
    mb.use(STONE, M.STONE)
      .box(0, y0, 0, e, y1, 0, 'Z')
      .box(L - e, y0, 0, L, y1, 0, 'Z');
    for (let i = 0; i < 3; i++)
      bay(
        mb,
        e + w * i,
        e + w * (i + 1),
        y0,
        y1,
        {
          w: 2.6,
          c: y0 + 1.6,
          d: y1 - 1.6,
          rise: 1.3,
          mx: 2,
          my: 7,
          rev: 0.7,
          trim: 0.36,
          sill: true,
          key: true,
          fan: 0,
        },
        S,
      );
    for (let i = 0; i <= 3; i++)
      mb.use(STONE, M.STONE).box(e + w * i - 0.45, y0 + 0.02, 0, e + w * i + 0.45, y1 - 0.4, 0.42, 'xXZY');
    for (const x of [2.0, L - 2.0]) {
      mb.box(x - 1.9, y0, 0, x + 1.9, y1 - 2.6, 0.7, 'xXYZ');
      mb.use(SHADE, M.STONE).box(x - 1.2, y0 + 1.4, 0.7, x + 1.2, y1 - 4.2, 0.77, 'xXyYZ');
      mb.use(STONE, M.STONE);
    }
  });
  mb.use(STONE, M.STONE);
  sweep(mb, Q(h), [
    [0, y1],
    [0.3, y1 + 0.05],
    [0.3, y1 + 0.7],
    [1.1, y1 + 1],
    [1.1, y1 + 1.5],
    [-0.6, y1 + 1.5],
    [-0.6, y1 + 2.3],
    [-1.6, y1 + 2.3],
    [-1.6, y1 + 3],
    [-2.4, y1 + 3],
  ]);
  if (!lod)
    for (const [x, z] of Q(h - 0.05)) {
      const px = x - Math.sign(x) * 1.1,
        pz = z - Math.sign(z - cz) * 1.1;
      mb.use(STONE, M.STONE).cbox(px, y1 + 1.5, pz, 1.7, 1.8, 1.7, 'xXzZY');
      mb.cbox(px, y1 + 3.3, pz, 1.1, 0.7, 1.1, 'xXzZY');
    }
  // loggia: dark core behind a ring of columns
  const l0 = y1 + 3,
    l1 = l0 + 6.6,
    lh = h - 2.4;
  mb.use(SHADE, M.STONE);
  sides(lh - 2.2, (L) => {
    if (lod) {
      mb.facade(0, 0, L, 0, l0, l1, M.WIN_PUNCHED, 3.2, 6.6, SHADE);
      return;
    }
    grid(mb, 0, L, 5, [{ y0: l0, y1: l1, w: 1.7, c: l0 + 0.7, d: l1 - 0.9, rise: 0.85, mx: 2, my: 3, rev: 0.4 }], {
      ...S,
      hex: SHADE,
    });
  });
  sides(lh, (L) => {
    const n = lod ? 4 : 7;
    for (let k = 0; k < n; k++) {
      const x = 1 + ((L - 2) * k) / n;
      column(mb, x, l0, -1, 0.5, l1 - l0, STONE, lod);
    }
    if (!lod) balustrade(mb, 1.6, L - 1.6, l0, -0.35, STONE, { h: 0.95, step: 0.5, post: 3.2 });
  });
  mb.use(STONE, M.STONE);
  sweep(mb, Q(lh), [
    [-2.2, l1],
    [0, l1],
    [0, l1 + 0.7],
    [0.3, l1 + 0.85],
    [0.8, l1 + 1],
    [0.8, l1 + 1.45],
    [-0.5, l1 + 1.45],
  ]);
  // stepped pyramid
  const p0 = l1 + 1.45,
    n = 8,
    prof = [],
    st = (lh - 0.5 - 2.7) / n;
  for (let i = 0; i < n; i++) prof.push([-0.5 - st * i, p0 + 1.0 * i], [-0.5 - st * i, p0 + 1.0 * (i + 1)]);
  prof.push([-(lh - 2.5), p0 + n]);
  mb.use(PYR, M.STONE);
  sweep(mb, Q(lh), prof);
  if (!lod)
    for (let i = 0; i < 4; i++) {
      mb.push()
        .translate(0, 0, cz)
        .rotateY((i * Math.PI) / 2);
      mb.use(STONE, M.STONE);
      for (let k = 0; k < n - 1; k += 2) {
        const r = lh - 0.5 - st * k;
        mb.box(-1.5 + k * 0.1, p0 + k, r, 1.5 - k * 0.1, p0 + k + 1.5, r + 0.45, 'xXZY');
      }
      mb.pop();
    }
  const t0 = p0 + n;
  sides(2.5, (L) => {
    if (lod) {
      mb.use(STONE, M.STONE).box(0, t0, 0, L, t0 + 2.6, 0, 'Z');
      mb.use(0xfff0c8, M.EMISSIVE, 60).box(1, t0 + 0.5, 0, L - 1, t0 + 2.1, 0.1, 'xXYZ');
    } else
      bay(
        mb,
        0,
        L,
        t0,
        t0 + 2.6,
        { w: 2.8, c: t0 + 0.4, d: t0 + 2.3, mx: 3, my: 1, rev: 0.3, glass: 0xfff0c8, glassMat: M.CURTAIN_GRID },
        S,
      );
  });
  mb.use(STONE, M.STONE);
  sweep(mb, Q(2.5), [
    [0, t0 + 2.6],
    [0.4, t0 + 2.75],
    [0.4, t0 + 3.1],
    [-0.4, t0 + 3.1],
  ]);
  mb.use(COPPER, M.ROOF_METAL);
  sweep(mb, Q(2.5), [
    [-0.4, t0 + 3.1],
    [-0.4, t0 + 3.6],
    [-2.35, t0 + 5],
  ]);
  mb.use(0xe9c46a);
  lathe(
    mb,
    0,
    cz,
    [
      [0.2, t0 + 4.9],
      [0.35, t0 + 5.3],
      [0.08, t0 + 5.7],
      [0, t0 + 6.9],
    ],
    lod ? 4 : 8,
  );
}
// ------------------------------------------------------------------------------------------------ grounds
const PAVE = 0xe4dccd,
  SETT = 0xcfc8bd,
  GRAV = 0xe9dfca;
function fence(mb, x0, z0, x1, z1) {
  // iron railing between stone piers
  onWall(mb, x0, z0, x1, z1, (L) => {
    const n = Math.max(1, Math.round(L / 5.2)),
      s = L / n;
    mb.use(BASE, M.STONE).box(0, Y0, -0.2, L, 0.75, 0.2, 'zZY');
    for (let i = 0; i <= n; i++)
      mb.use(STONE, M.STONE)
        .cbox(i * s, Y0, 0, 0.62, 2.3, 0.62, 'xXzZ')
        .cbox(i * s, Y0 + 2.3, 0, 0.8, 0.22, 0.8);
    mb.use(0x4f6a72);
    for (let i = 0; i < n; i++) {
      const a = i * s + 0.31,
        b = (i + 1) * s - 0.31;
      mb.box(a, 0.95, -0.03, b, 1.02, 0.03, 'yYzZ').box(a, 1.95, -0.03, b, 2.02, 0.03, 'yYzZ');
      const m = Math.round((b - a) / 0.3);
      for (let k = 0; k < m; k++) {
        const x = a + ((b - a) * (k + 0.5)) / m;
        mb.box(x - 0.028, 0.75, -0.021, x + 0.028, 2.22, 0.021, 'xXzZY');
      }
    }
  });
}
const box = (mb, x0, z0, x1, z1, h, y = Y0, hex = HEDGE) => mb.use(hex, M.LEAVES).box(x0, y, z0, x1, y + h, z1);
function gate(mb, x, w, big) {
  for (const s of [-1, 1]) {
    const p = x + s * (w / 2 + (big ? 1 : 0.6)),
      k = big ? 1.9 : 1.1,
      h = big ? 5.2 : 3.4;
    mb.use(BASE, M.STONE).cbox(p, Y0, 61.5, k + 0.3, 0.7, k + 0.3);
    mb.use(STONE, M.STONE)
      .cbox(p, Y0 + 0.7, 61.5, k, h - 0.7, k, 'xXzZ')
      .cbox(p, Y0 + h, 61.5, k + 0.5, 0.4, k + 0.5, 'xXzZyY')
      .cbox(p, Y0 + h + 0.4, 61.5, k * 0.7, 0.4, k * 0.7);
    mb.use(0xfff3d2, M.EMISSIVE, 90).sphere(p, Y0 + h + 1.1, 61.5, big ? 0.42 : 0.3, 10, 7);
    mb.push()
      .translate(p - s * k * 0.5, Y0, 61.5)
      .rotateY(s > 0 ? 1.42 : Math.PI - 1.42);
    mb.use(BRONZE);
    const l = w / 2 - 0.2;
    mb.box(0, 0.12, -0.04, l, 0.25, 0.04, 'xXyYzZ')
      .box(0, 1.5, -0.04, l, 1.6, 0.04, 'xXyYzZ')
      .box(0, big ? 3 : 2.3, -0.04, l, big ? 3.12 : 2.42, 0.04, 'xXyYzZ');
    for (let i = 0; i <= l / 0.28; i++) {
      const q = i * 0.28;
      mb.box(q, 0.25, -0.025, q + 0.055, (big ? 3 : 2.3) + 0.5 * Math.sin((q / l) * Math.PI), 0.025, 'xXzZY');
    }
    mb.pop();
  }
}
function grounds(mb, out, rng, lod) {
  const g = [
    [-115, -65, 115, 65, Y0, PAVE, M.PAVING],
    [-103, -47, 103, -1, null],
    [-23, -53, 23, 3, null],
    [-17.6, 3, 17.6, 11, null],
  ];
  for (const s of [-1, 1]) {
    const f = (a, b) => (s > 0 ? [a, b] : [-b, -a]),
      r = (a, z0, b, z1, ...q) => {
        const [u, v] = f(a, b);
        g.push([u, z0, v, z1, ...q]);
      };
    r(23, -5, 79, -1, Y0, PAVE, M.PAVING);
    r(23, -47, 79, -43, Y0, PAVE, M.PAVING);
    r(23, -1, 103, 6, 0.1, LAWN, M.GRASS);
    r(106, -58, 112, 12, 0.1, LAWN, M.GRASS);
    r(30, 24, 82, 56, 0.1, LAWN, M.GRASS);
    r(100, 24, 112, 56, 0.1, LAWN, M.GRASS);
    r(26, 9, 106, 18, 0.02, SETT, M.PAVING);
    r(86, 18, 96, 65, 0.02, SETT, M.PAVING);
    r(26, -64, 104, -55, 0.02, 0x9aa1ab, M.ASPHALT);
    r(98, -64, 104, 9, 0.02, SETT, M.PAVING);
  }
  g.push([-26, 17.4, 26, 65, 0.02, SETT, M.PAVING], [-26, -64, 26, -55, 0.02, 0x9aa1ab, M.ASPHALT]);
  for (const s of [-1, 1])
    g.push(s > 0 ? [103, -47, 106, -1, Y0, PAVE, M.PAVING] : [-106, -47, -103, -1, Y0, PAVE, M.PAVING]);
  ground(mb, g, lod);
  const on = lod ? 12 : 40,
    oval = Array.from({ length: on }, (_, i) => {
      const t = (Math.PI * 2 * i) / on;
      return [Math.sin(t) * 15, 38 + Math.cos(t) * 11];
    });
  island(mb, oval, 0.02, 0.4, LAWN, M.GRASS, 0xe8e4da, 0.4);
  // clipped pines in formal rows
  const pine = (x, z, k = 1) => tree(mb, out, 'tree_pine', x, 0.05, z, rng, lod, k, 0x3f8a5e, 8);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) for (const z of [29, 51]) pine(s * (34 + i * 8.8), z, 0.85);
    for (let i = 0; i < 7; i++)
      tree(mb, out, i % 2 ? 'tree_camphor' : 'tree_zelkova', s * 109, 0.05, -54 + i * 10, rng, lod, 0.9, 0x5ba35a, 10);
    for (const z of [28, 40, 52]) tree(mb, out, 'tree_sakura', s * 106, 0.05, z, rng, lod, 1, 0xf7c6d6, 8);
  }
  if (lod) {
    // far level: hedge frames, flower strips, fence, gate piers and fountain as plain blocks
    for (const s of [-1, 1]) {
      const f = (hex, mat, a, z0, b, z1, y0, y1) =>
        mb.use(hex, mat).box(s > 0 ? a : -b, y0, z0, s > 0 ? b : -a, y1, z1, 'xXzZY');
      f(HEDGE, M.LEAVES, 31, 24.8, 81, 26, 0.1, 1);
      f(HEDGE, M.LEAVES, 31, 54, 81, 55.2, 0.1, 1);
      f(HEDGE, M.LEAVES, 24.5, -0.6, 78, 0.6, 0.1, 0.9);
      f(0xf2a9c0, M.LEAVES, 41, 34, 78, 37, 0.1, 0.5);
      f(0xffe08a, M.LEAVES, 41, 43, 78, 46, 0.1, 0.5);
      for (const [a, b] of [
        [11.5, 84.4],
        [97.6, 112.5],
      ])
        f(0xc4c3b8, M.STONE, a, 61.2, b, 61.8, Y0, 1.9);
      f(0xc4c3b8, M.STONE, 112.5, -63.4, 113.1, 61.2, Y0, 1.9);
      f(STONE, M.STONE, 9, 60.4, 11.2, 62.6, 0.02, 6);
      f(STONE, M.STONE, 13.8, 55.6, 17.2, 58.4, Y0, 3.4);
      f(COPPER, M.ROOF_METAL, 14.4, 56.1, 16.6, 57.9, 3.4, 4.4);
    }
    mb.use(0xf2a9c0, M.LEAVES).cyl(0, 0.4, 38, 8, 0.3, 12);
    mb.use(0xe8e4da, M.STONE).cyl(0, 0.7, 38, 5, 0.3, 12);
    mb.use(0x6fbcec, M.WATER_STILL).cyl(0, 1, 38, 4.4, 0.12, 12);
    mb.use(0xe8e4da, M.STONE).cyl(0, 1.12, 38, 0.8, 2, 6, { r1: 1.9 });
    return;
  }
  for (const s of [-1, 1]) {
    const f = (a, z0, b, z1, h, y, c) => box(mb, s > 0 ? a : -b, z0, s > 0 ? b : -a, z1, h, y, c);
    // parterre: hedge frame with four beds around a sundial, gravel cross paths
    f(31, 25, 81, 25.8, 0.9, 0.09);
    f(31, 54.2, 81, 55, 0.9, 0.09);
    f(31, 25.8, 31.8, 54.2, 0.9, 0.09);
    f(80.2, 25.8, 81, 38, 0.9, 0.09);
    f(80.2, 42, 81, 54.2, 0.9, 0.09);
    mb.use(GRAV, M.GRAVEL);
    mb.box(s > 0 ? 40 : -81.5, 0.15, 38.9, s > 0 ? 81.5 : -40, 0.15, 41.1, 'Y');
    for (const [bx, k] of [
      [44, 0],
      [54, 1],
      [64, 2],
      [74, 3],
    ])
      for (const [z0, z1] of [
        [33.6, 37.4],
        [42.6, 46.4],
      ]) {
        f(bx - 3.6, z0, bx + 3.6, z0 + 0.5, 0.55, 0.09, 0x4f9a5f);
        f(bx - 3.6, z1 - 0.5, bx + 3.6, z1, 0.55, 0.09, 0x4f9a5f);
        f(bx - 3.6, z0 + 0.5, bx - 3.1, z1 - 0.5, 0.55, 0.09, 0x4f9a5f);
        f(bx + 3.1, z0 + 0.5, bx + 3.6, z1 - 0.5, 0.55, 0.09, 0x4f9a5f);
        mb.use(0x7fbf63, M.LEAVES).box(s * bx - 3.1, 0.09, z0 + 0.5, s * bx + 3.1, 0.3, z1 - 0.5, 'Y');
        flowers(
          mb,
          Array.from({ length: 24 }, (_, i) => [s * bx - 2.6 + (i % 8) * 0.74, z0 + 1.05 + Math.floor(i / 8) * 0.85]),
          0.28,
          rng,
          [
            [0xf2a9c0, 0xfbe0e8],
            [0xffe08a, 0xf8f4d8],
            [0xf28f6a, 0xffc46a],
            [0xfbe0e8, 0xc9a6e0],
          ][k],
          0.38,
        );
      }
    mb.use(0xe8e4da, M.STONE);
    lathe(
      mb,
      s * 37,
      40,
      [
        [1.9, 0.1],
        [1.9, 0.5],
        [1.4, 0.5],
        [1.4, 0.9],
        [0.5, 1.1],
        [0.4, 2],
        [0.9, 2.3],
        [0.9, 2.45],
        [0, 2.45],
      ],
      16,
    );
    mb.use(BRONZE).beam([s * 37, 2.45, 39.6], [s * 37, 3.1, 40.4], 0.08);
    for (let i = 0; i < 9; i++) mb.use(HEDGE, M.LEAVES).sphere(s * (29 + i * 8.8), 0.5, 3.6, 1.1, 10, 7, { sy: 0.85 });
    f(24.5, -0.4, 78, 0.4, 0.8, 0.09);
    for (let x = 33; x < 104; x += 14) {
      candelabra(mb, s * x, Y0, 21, 4.8, 3, BRONZE);
      if (x < 80) bench(mb, s * (x + 7), Y0, 21.6, Math.PI, 2);
    }
    for (let z = 26; z < 58; z += 10) candelabra(mb, s * 84, Y0, z, 4.8, 3, BRONZE);
    flagpole(mb, s * 21, Y0, 15, 15, s > 0 ? 0xf7f5ee : 0x4a90d9);
    for (let i = 0; i < 5; i++)
      out.inst(i === 2 ? 'car_wagon' : 'car_sedan', s * (40 + i * 7.5), 0.02, 11.2, Math.PI / 2, 1, i * 3 + 1);
    for (let i = 0; i < 12; i++) {
      const x = s * (30 + i * 3);
      mb.use(0xf8f8f4).box(x - 0.06, 0.05, -64, x + 0.06, 0.05, -59.2, 'Y');
      if (rng.chance(0.65) && i < 11)
        out.inst(
          rng.pick(['car_sedan', 'car_compact', 'car_suv', 'van_delivery']),
          s * (31.5 + i * 3),
          0.02,
          -61.6,
          0,
          1,
          i * 5,
        );
    }
    fence(mb, s > 0 ? 97.6 : -112.5, 61.5, s > 0 ? 112.5 : -97.6, 61.5);
    fence(mb, s > 0 ? 11.5 : -84.4, 61.5, s > 0 ? 84.4 : -11.5, 61.5);
    s > 0 ? fence(mb, 112.8, 60.8, 112.8, -63.4) : fence(mb, -112.8, -63.4, -112.8, 60.8);
    gate(mb, s * 91, 11, false);
    // guard houses
    mb.push().translate(s * 15.5, Y0, 57);
    mb.use(BASE, M.STONE).cbox(0, 0, 0, 3.6, 0.5, 3);
    const G = ring4(-1.6, -1.3, 1.6, 1.3);
    G.forEach((p, i) => {
      const q = G[(i + 1) % 4];
      onWall(mb, p[0], p[1], q[0], q[1], (L) =>
        bay(mb, 0, L, 0.5, 3, { w: 1.5, c: 1.2, d: 2.6, mx: 2, rev: 0.15, sill: true }, S),
      );
    });
    mb.use(STONE, M.STONE);
    sweep(mb, G, [
      [0, 3],
      [0.4, 3.1],
      [0.4, 3.35],
      [0, 3.4],
    ]);
    mb.use(COPPER, M.ROOF_METAL);
    sweep(mb, G, [
      [0.1, 3.4],
      [-1.25, 4.6],
    ]);
    mb.pop();
    for (let i = 0; i < 6; i++) mb.use(0x8f97a3).cyl(s * (1 + i * 1.5), 0.02, 64.2, 0.11, 0.8, 8);
  }
  gate(mb, 0, 18, true);
  for (const [r, n, c] of [
    [6.1, 48, [0xf28f6a, 0xffc46a]],
    [6.9, 54, [0xffe08a, 0xf8f4d8]],
    [7.7, 60, [0xf2a9c0, 0xfbe0e8]],
  ])
    flowers(
      mb,
      Array.from({ length: n }, (_, i) => [
        Math.sin((i * 2 * Math.PI) / n) * r,
        38 + Math.cos((i * 2 * Math.PI) / n) * r,
      ]),
      0.32,
      rng,
      c,
      0.42,
    );
  mb.use(0xe8e4da, M.STONE);
  lathe(
    mb,
    0,
    38,
    [
      [5, 0.3],
      [5, 0.85],
      [4.4, 0.85],
      [4.4, 0.6],
    ],
    32,
  );
  mb.use(0x6fbcec, M.WATER_STILL).cyl(0, 0.62, 38, 4.4, 0.05, 32);
  mb.use(0xe8e4da, M.STONE);
  lathe(
    mb,
    0,
    38,
    [
      [0.8, 0.67],
      [0.6, 1.7],
      [2, 2.2],
      [2.1, 2.4],
      [1.8, 2.4],
      [0, 2.2],
    ],
    20,
  );
  mb.use(0xe6f6fd);
  for (let i = 0; i < 12; i++) {
    const t = (i * Math.PI) / 6,
      s = Math.sin(t),
      c = Math.cos(t);
    mb.tube(
      [
        [s * 0.1, 2.3, 38 + c * 0.1],
        [s * 0.5, 4.2, 38 + c * 0.5],
        [s * 1.1, 4.9, 38 + c * 1.1],
        [s * 1.8, 4.4, 38 + c * 1.8],
        [s * 2.7, 2.6, 38 + c * 2.7],
        [s * 3.2, 0.7, 38 + c * 3.2],
      ],
      0.045,
      4,
    );
  }
  for (let i = 0; i < 10; i++) {
    const t = (i * Math.PI) / 5;
    mb.use(0x4f9a5f, M.LEAVES).sphere(Math.sin(t) * 12, 0.5, 38 + Math.cos(t) * 8.6, 0.7, 8, 5);
  }
}
export default {
  build(mb, lod, rng, { out }) {
    mb.winCount = 0;
    mb.setSeed(0);
    for (const s of [-1, 1]) {
      wing(mb, s, lod);
      endPavilion(mb, s, lod);
    }
    middle(mb, lod);
    tower(mb, lod);
    grounds(mb, out, rng, lod);
  },
};
