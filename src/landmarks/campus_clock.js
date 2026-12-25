// 大讲堂 University Hall of 霁海大学: tan brick collegiate hall with a clock tower and an apse auditorium, cloisters, a library
// and two faculty ranges around a quad, the ginkgo avenue, a pond garden, a cafe pavilion and tennis courts. Local +z = main gate.
// Uses the masonry kit of central_station.js.
import { M } from '../../core/matids.js';
import {
  onWall,
  bay,
  grid,
  stripes,
  sweep,
  ring4,
  ringN,
  lathe,
  annulus,
  ringXY,
  steps,
  balustrade,
  ground,
  island,
  glyphs,
  candelabra,
  bench,
  tree,
  flagpole,
  pediment,
  pane,
  arch,
  clock,
  outline,
  flowers,
  flowerRound,
} from './central_station.js';

const BRICK = 0xdcaa80,
  STONE = 0xf3ecdd,
  SLATE = 0x6d829b,
  SLATE_D = 0x5c7088,
  COPPER = 0x86bba6,
  COPPER_D = 0x6fa693,
  GL = 0xa9cfe6,
  WOOD = 0x9a6d48,
  LAWN = 0x9fd077,
  Y0 = 0.15;
const S = { hex: BRICK, mat: M.BRICK, trim: STONE, glass: GL, sash: 0xf6f3ea },
  SS = { ...S, hex: STONE, mat: M.STONE };
const corn = (y, k = 1) => [
  [0, y],
  [0.16 * k, y + 0.05],
  [0.16 * k, y + 0.35],
  [0.45 * k, y + 0.6],
  [0.45 * k, y + 0.9],
  [-0.4, y + 0.9],
];
const course = (y, h = 0.35, o = 0.12) => [
  [0, y],
  [o, y],
  [o, y + h],
  [0, y + h + 0.06],
];
const plinth = [
  [0.3, Y0],
  [0.3, 1.1],
  [0, 1.35],
];
const lancet = (y0, y1, w, c, d, o) => ({
  y0,
  y1,
  w,
  c,
  d,
  rise: w * 0.866,
  pointed: true,
  mx: 2,
  my: 3,
  rev: 0.4,
  trim: 0.32,
  sill: true,
  n: 12,
  ...o,
});

/** Stepped buttress in the wall frame, with sloping stone weatherings. */
function buttress(mb, x, y1, lod, w = 1.1, d = 1.3) {
  const st = lod
    ? [[Y0, y1, d * 0.8]]
    : [
        [Y0, y1 * 0.42, d],
        [y1 * 0.42 + 0.5, y1 * 0.78, d * 0.72],
        [y1 * 0.78 + 0.45, y1, d * 0.45],
      ];
  const a = x - w / 2,
    b = x + w / 2;
  st.forEach(([p, q, o], i) => {
    const nx = st[i + 1]?.[2] ?? 0,
      h = st[i + 1] ? st[i + 1][0] - q : 0.6;
    mb.use(BRICK, M.BRICK).box(a, p, 0, b, q, o, 'xXZ');
    mb.use(STONE, M.STONE);
    mb.quad([a, q, o], [b, q, o], [b, q + h, nx], [a, q + h, nx]);
    for (const [X, f] of [
      [a, 0],
      [b, 1],
    ]) {
      const A = [X, q, o],
        B = [X, q, nx],
        C = [X, q + h, nx],
        D = [X, q, 0],
        E = [X, q + h, 0];
      f ? mb.tri(A, B, C) : mb.tri(B, A, C);
      if (nx > 0) f ? mb.quad(B, D, E, C) : mb.quad(D, B, C, E);
    }
  });
}
/** Slate roof with gable ends, ridge along the longer side given by axis, copper ridge and rafters' end moulding. */
function slate(mb, x0, z0, x1, z1, y, rise, axis, lod, over = 0.55) {
  mb.use(SLATE, M.ROOF_SHINGLE).gable(x0, z0, x1, z1, y, rise, {
    axis,
    over,
    th: 0.3,
    gableHex: BRICK,
    gableMat: M.BRICK,
  });
  if (lod) return;
  mb.use(COPPER_D);
  const c = axis === 'x' ? (z0 + z1) / 2 : (x0 + x1) / 2,
    t = y + rise + 0.2;
  if (axis === 'x') mb.box(x0 - over - 0.05, t, c - 0.22, x1 + over + 0.05, t + 0.34, c + 0.22, 'xXzZYy');
  else mb.box(c - 0.22, t, z0 - over - 0.05, c + 0.22, t + 0.34, z1 + over + 0.05, 'xXzZYy');
}
/** Little gabled dormer; wall frame, front at z = 0. */
function dormer(mb, cx, y, w, h, dep, lod) {
  const a = cx - w / 2,
    b = cx + w / 2;
  mb.use(STONE, M.STONE);
  if (lod) mb.box(a, y, -dep, b, y + h, 0, 'xXZ');
  else {
    bay(mb, a, b, y, y + h, { w: w - 0.7, c: y + 0.5, d: y + h - 0.12, mx: 2, my: 2, rev: 0.18 }, SS);
    mb.use(STONE, M.STONE)
      .box(a, y, -dep, b, y + h, 0, 'xX')
      .box(a - 0.1, y + 0.2, 0, b + 0.1, y + 0.4, 0.14, 'xXyYZ');
  }
  pediment(mb, cx, y + h, w / 2 + 0.3, w * 0.62, -dep, 0.25, 2, SLATE_D, M.ROOF_SHINGLE);
  if (!lod) pediment(mb, cx, y + h + 0.05, w / 2 - 0.02, w * 0.44, 0.25, 0.3, 2, STONE);
}
/** Open arcade: a row of pointed arches along a line, roofed walk of depth dep behind it (towards -z of the frame). */
function cloister(mb, x0, z0, x1, z1, n, dep, lod, { ends = '', deck = true, H = 5.2 } = {}) {
  onWall(mb, x0, z0, x1, z1, (L) => {
    if (lod) {
      mb.use(BRICK, M.BRICK).box(0, 3.9, -dep, L, H + 0.7, 0, 'zZxXY');
      for (let i = 0; i <= n; i += 2)
        mb.use(STONE, M.STONE).box(
          Math.max(0, (L * i) / n - 0.5),
          Y0,
          -0.7,
          Math.min(L, (L * i) / n + 0.5),
          3.9,
          -0.05,
          'xXzZ',
        );
      return;
    }
    const w = L / n;
    for (let i = 0; i < n; i++)
      arch(mb, w * i, w * (i + 1), Y0, H, w - 1.15, 4.5, (w - 1.15) * 0.62, 0.7, S, true, true);
    for (let i = 0; i <= n; i++) {
      mb.use(STONE, M.STONE).box(Math.max(0, w * i - 0.32), Y0, 0, Math.min(L, w * i + 0.32), H - 0.8, 0.3, 'xXZY');
    }
    for (const f of ['l', 'r'])
      if (ends.includes(f)) {
        mb.push();
        if (f === 'l') mb.translate(0, 0, -dep).rotateY(-Math.PI / 2);
        else mb.translate(L, 0, 0).rotateY(Math.PI / 2);
        arch(mb, 0, dep, Y0, H, dep - 1.9, 4.5, (dep - 1.9) * 0.62, 0.7, S, true, true);
        mb.pop();
      }
    mb.use(STONE, M.PLASTER).box(0.71, H - 0.12, -dep, L - 0.71, H - 0.12, -0.71, 'y');
    mb.use(STONE, M.STONE)
      .box(-0.05, H, 0, L + 0.05, H + 0.5, 0.3, 'xXyYZ')
      .box(0, H, -dep, L, H + 0.5, 0, 'xX');
    mb.use(0xcdd3cf, M.PAVING).box(0, H + 0.42, -dep, L, H + 0.42, 0, 'Y');
    if (deck) balustrade(mb, 0.1, L - 0.1, H + 0.5, 0.1, STONE, { h: 0.95, step: 0.6, post: w });
    for (let i = 0; i < n; i += 2) {
      const x = w * (i + 0.5);
      mb.use(0x5f7f78).cyl(x, 4.4, -dep / 2 - 0.3, 0.025, 0.7, 5, { cap: false });
      mb.use(0xfff3d2, M.EMISSIVE, 90).sphere(x, 4.2, -dep / 2 - 0.3, 0.24, 8, 6);
    }
  });
}
/** Hall with apse, side gables and buttressed nave walls. */
function hall(mb, lod) {
  const X = 32,
    zf = -46,
    zb = -84,
    H = 15.4,
    R = ring4(-X, zb, X, zf),
    nave = (L, n, sk) => {
      if (lod) {
        mb.facade(0, 0, L, 0, Y0, 5, M.WIN_PUNCHED, L / n, 4.8, BRICK);
        mb.facade(0, 0, L, 0, 5, H, M.WIN_ARCH, L / n, 10.4, BRICK);
      } else {
        grid(
          mb,
          0,
          L,
          n,
          [
            { y0: Y0, y1: 5, w: 2.4, c: 1.7, d: 3.9, mx: 3, my: 2, rev: 0.35, trim: 0.28, quoin: true, sill: true },
            lancet(5, H, 2.7, 6.2, 13.8, { mx: 3, my: 4, key: true }),
          ],
          S,
        );
        stripes(mb, 0, L, n, [7.2, 9, 10.8], 3.7, STONE, 0.22);
      }
      for (let i = 0; i <= n; i++)
        if (!sk?.includes(i)) buttress(mb, Math.min(L - 0.55, Math.max(0.55, (L * i) / n)), H - 1, lod);
    };
  onWall(mb, -X, zf, -6.5, zf, (L) => nave(L, 5, [5]));
  onWall(mb, 6.5, zf, X, zf, (L) => nave(L, 5, [0]));
  onWall(mb, X, zb, 17.8, zb, (L) => nave(L, 3, [3]));
  onWall(mb, -17.8, zb, -X, zb, (L) => nave(L, 3, [0]));
  // gable ends with a great traceried window
  for (const s of [-1, 1])
    onWall(mb, ...(s > 0 ? [X, zf, X, zb] : [-X, zb, -X, zf]), (L) => {
      if (lod) {
        mb.use(BRICK, M.BRICK).box(0, Y0, 0, L, H, 0, 'Z');
        pane(mb, outline(L / 2 - 4, L / 2 + 4, 5, 19, 6, 8, true), 0.12, GL);
        return;
      }
      const e = 13;
      grid(
        mb,
        0,
        e,
        2,
        [{ y0: Y0, y1: 5, w: 1.8, c: 1.7, d: 3.9, mx: 2, my: 2, trim: 0.28, sill: true }, lancet(5, H, 2, 6.4, 12.6)],
        S,
      );
      grid(
        mb,
        L - e,
        e,
        2,
        [{ y0: Y0, y1: 5, w: 1.8, c: 1.7, d: 3.9, mx: 2, my: 2, trim: 0.28, sill: true }, lancet(5, H, 2, 6.4, 12.6)],
        S,
      );
      mb.use(BRICK, M.BRICK);
      bay(
        mb,
        e,
        L - e,
        Y0,
        H,
        {
          w: 8,
          c: 5.4,
          d: 14.9,
          rise: 5.6,
          pointed: true,
          mx: 6,
          my: 3,
          rev: 0.6,
          trim: 0.55,
          sill: true,
          key: true,
          n: 20,
        },
        S,
      );
      mb.use(STONE, M.STONE);
      ringXY(mb, L / 2, H + 4.6, 1.7, 2.3, 0.2, 0.2, 28);
      pane(
        mb,
        Array.from({ length: 20 }, (_, i) => [
          L / 2 + 1.7 * Math.cos(i * 0.31416),
          H + 4.6 + 1.7 * Math.sin(i * 0.31416),
        ]),
        0.05,
        GL,
      );
      mb.use(STONE, M.STONE);
      for (let i = 0; i < 4; i++) {
        mb.push()
          .translate(L / 2, H + 4.6, 0)
          .rotateZ((i * Math.PI) / 4);
        mb.box(-1.69, -0.06, 0.05, 1.69, 0.06, 0.11 + i * 0.013, 'yYZ');
        mb.pop();
      }
      for (const x of [0.55, e, L - e, L - 0.55]) buttress(mb, x, H - 1, lod);
    });
  slate(mb, -X, zb, X, zf, H, 12.5, 'x', lod, 0.7);
  mb.use(STONE, M.STONE);
  if (!lod) {
    const F = [
      [
        [-X, zf],
        [-6.5, zf],
      ],
      [
        [6.5, zf],
        [X, zf],
        [X, zb],
        [17.8, zb],
      ],
      [
        [-17.8, zb],
        [-X, zb],
        [-X, zf],
      ],
    ];
    for (const l of F) {
      sweep(mb, l, plinth, { closed: false });
      sweep(mb, l, course(4.75, 0.5, 0.16), { closed: false });
    }
    for (const [a, b] of [
      [-X, -6.5],
      [6.5, X],
    ])
      onWall(mb, a, zf, b, zf, (L) => {
        mb.use(STONE, M.STONE).box(0, H - 0.75, 0, L, H - 0.45, 0.24, 'xXyYZ');
      });
  }
  for (let i = 0; i < 6; i++) {
    if (lod && i % 2) continue;
    for (const s of [-1, 1]) {
      const x = s * (10.5 + (i % 3) * 8),
        f = i < 3;
      mb.push();
      if (f) mb.translate(x, 0, zf - 5.4);
      else mb.translate(x, 0, zb + 5.4).rotateY(Math.PI);
      dormer(mb, 0, H + 2.9, 2.6, 2.4, 4.2, lod);
      mb.pop();
    }
  }
  for (const s of [-1, 1]) {
    mb.use(BRICK, M.BRICK).cbox(s * 24, 22, -65, 2, 9.5, 1.4, 'xXzZ');
    mb.use(STONE, M.STONE).cbox(s * 24, 31.5, -65, 2.4, 0.45, 1.8, 'xXzZyY');
  }
  // flèche on the ridge
  mb.use(COPPER, M.ROOF_METAL);
  lathe(
    mb,
    0,
    -70,
    lod
      ? [
          [1.8, 27],
          [1.8, 30],
          [0, 36],
        ]
      : [
          [2, 27.2],
          [2, 28],
          [1.5, 28.2],
          [1.5, 30.4],
          [1.9, 30.6],
          [1.7, 31],
          [0.6, 33.2],
          [0.12, 36],
        ],
    8,
  );
  // apse: the auditorium, seven sides of a dodecagon
  const P = ringN(0, zb, 17.8, 12),
    side = [3, 4, 5, 6, 7, 8, 9];
  const AH = 12.6;
  for (const i of side) {
    const p = P[i],
      q = P[(i + 1) % 12],
      cut = i === 3 || i === 9;
    if (cut) continue;
    onWall(mb, p[0], p[1], q[0], q[1], (L) => {
      if (lod) {
        mb.facade(0, 0, L, 0, Y0, AH, M.WIN_ARCH, L / 2, 6.2, BRICK);
        return;
      }
      grid(
        mb,
        0,
        L,
        2,
        [{ y0: Y0, y1: 5, w: 1.8, c: 1.7, d: 3.9, mx: 2, my: 2, trim: 0.28, sill: true }, lancet(5, AH, 2.2, 6, 11.4)],
        S,
      );
      buttress(mb, L / 2, AH - 0.8, 0);
    });
  }
  const AP = side
    .slice(1, 6)
    .map((i) => P[i])
    .concat([P[9]]);
  mb.use(STONE, M.STONE);
  if (!lod) {
    sweep(mb, AP, plinth, { closed: false });
    sweep(mb, AP, course(4.75, 0.5, 0.16), { closed: false });
  }
  sweep(
    mb,
    AP,
    lod
      ? [
          [0, AH],
          [0.5, AH + 0.5],
          [0, AH + 0.9],
        ]
      : corn(AH),
    { closed: false },
  );
  const L4 = P[4],
    R9 = P[9];
  for (const [a, b] of [
    [[17.8, zb], L4],
    [R9, [-17.8, zb]],
  ]) {
    mb.use(BRICK, M.BRICK).quad([a[0], Y0, a[1]], [b[0], Y0, b[1]], [b[0], AH + 0.9, b[1]], [a[0], AH + 0.9, a[1]]);
  }
  const HP = [[17.8, zb], ...AP, [-17.8, zb]];
  mb.use(COPPER, M.ROOF_METAL);
  for (let i = 0; i < HP.length - 1; i++) {
    const a = HP[i],
      b = HP[i + 1],
      y = AH + 0.95,
      k = 1.03,
      t = [0, H + 8.6, zb + 6];
    const e = (p) => [p[0] * k, y, zb + (p[1] - zb) * k];
    mb.tri(e(a), e(b), t);
    if (!lod) {
      mb.use(COPPER_D);
      mb.beam([b[0] * k, y + 0.05, zb + (b[1] - zb) * k], [0, H + 8.65, zb + 6], 0.18, 0.18, false);
      mb.use(COPPER, M.ROOF_METAL);
    }
  }
}
/** Clock tower over the main portal. */
function tower(mb, lod) {
  const w = 6.6,
    zc = -42.6,
    T = ring4(-w, zc - w, w, zc + w),
    HT = 33.4;
  T.forEach((p, i) => {
    const q = T[(i + 1) % 4];
    onWall(mb, p[0], p[1], q[0], q[1], (L) => {
      const lo = i === 2 ? 20 : Y0;
      if (lod) {
        mb.use(BRICK, M.BRICK).box(0, lo, 0, L, HT, 0, 'Z');
        if (i !== 2) {
          mb.use(GL, M.GLASS).box(L / 2 - 2.6, 12.5, 0, L / 2 + 2.6, 24.6, 0.14, 'xXYZ');
          if (i === 0) pane(mb, outline(L / 2 - 2.6, L / 2 + 2.6, 0.9, 9, 4.4, 8, true), 0.16, 0x7a8fae);
        }
        clock(mb, L / 2, 29.2, 2.2, 0.02, 1);
        return;
      }
      if (i === 0) {
        bay(
          mb,
          0,
          L,
          Y0,
          11.4,
          {
            w: 6,
            c: 0.75,
            d: 9.6,
            rise: 5,
            pointed: true,
            mx: 4,
            my: 2,
            door: true,
            rev: 1.5,
            trim: 0.7,
            out: 0.2,
            key: true,
            n: 20,
            sash: WOOD,
            bar: 0.16,
          },
          S,
        );
        mb.use(STONE, M.STONE);
        mb.push().translate(0, 0, -0.75);
        for (const s of [-1, 1])
          mb.box(
            L / 2 + s * 3 - (s > 0 ? 0.42 : 0),
            0.75,
            0,
            L / 2 + s * 3 + (s > 0 ? 0 : 0.42),
            4.6,
            0.5,
            s > 0 ? 'xZ' : 'XZ',
          );
        mb.pop();
        mb.use(WOOD, M.WOOD);
        for (const s of [-1, 0]) mb.box(L / 2 + s * 1.5 + 0.09, 0.8, -1.48, L / 2 + s * 1.5 + 1.41, 3.6, -1.36, 'xXYZ');
        pediment(mb, L / 2, 11.2, 4.4, 2.6, 0, 0.35, 2, STONE);
        mb.use(0xc89a3c);
        ringXY(mb, L / 2, 12, 0.5, 0.75, 0.47, 0.12, 20);
      } else if (i !== 2) {
        grid(
          mb,
          0,
          L,
          2,
          [
            { y0: Y0, y1: 5, w: 1.8, c: 1.7, d: 3.9, mx: 2, my: 2, trim: 0.28, sill: true },
            lancet(5, 11.4, 2, 6.2, 10.4),
          ],
          S,
        );
      }
      if (i !== 2)
        (grid(
          mb,
          1.2,
          L - 2.4,
          2,
          [lancet(11.4, 25.6, 2.5, i === 0 ? 14.6 : 12.8, 24.2, { mx: 2, my: 7, rev: 0.6, trim: 0.4, key: true })],
          S,
        ),
          mb
            .use(BRICK, M.BRICK)
            .box(0, 11.4, 0, 1.2, 25.6, 0, 'Z')
            .box(L - 1.2, 11.4, 0, L, 25.6, 0, 'Z'));
      else mb.use(BRICK, M.BRICK).box(0, 20, 0, L, 25.6, 0, 'Z');
      mb.use(BRICK, M.BRICK).box(0, 25.6, 0, L, HT, 0, 'Z');
      mb.use(STONE, M.STONE);
      ringXY(mb, L / 2, 29.2, 2.32, 2.85, 0.2, 0.2, 32);
      clock(mb, L / 2, 29.2, 2.3, 0.04);
      for (const s of [-1, 1])
        for (const y of [27.4, 29.05, 30.7])
          mb.use(STONE, M.STONE).box(L / 2 + s * 4.2 - 0.9, y, 0, L / 2 + s * 4.2 + 0.9, y + 0.3, 0.05, 'xXyYZ');
      if (i === 0) {
        mb.use(STONE, M.STONE).box(L / 2 - 3.4, 12.9 - 0.02 + 1.02, 0, L / 2 + 3.4, 14.1, 0.1, 'xXyYZ');
      }
    });
  });
  mb.use(STONE, M.STONE);
  const cl = (y, h, o) => (lod ? 0 : sweep(mb, T, course(y, h, o)));
  cl(11.15, 0.5, 0.2);
  cl(25.4, 0.5, 0.2);
  sweep(
    mb,
    T,
    lod
      ? [
          [0, HT - 0.6],
          [0.9, HT + 0.2],
          [0.9, HT + 1.1],
          [-0.6, HT + 1.1],
        ]
      : [
          [0, HT - 0.7],
          [0.25, HT - 0.6],
          [0.25, HT - 0.1],
          [0.75, HT + 0.2],
          [0.75, HT + 0.55],
          [0.5, HT + 0.6],
          [0.5, HT + 1.5],
          [0.05, HT + 1.5],
          [0.05, HT + 0.6],
        ],
  );
  mb.use(0xcdd3cf, M.ROOF_FLAT).box(-w, HT + 0.62, zc - w, w, HT + 0.62, zc + w, 'Y');
  if (!lod)
    for (const [a, b] of T.map((p, i) => [p, T[(i + 1) % 4]]))
      onWall(mb, a[0], a[1], b[0], b[1], (L) => {
        mb.use(STONE, M.STONE);
        for (let i = 0; i < 6; i++) {
          const x = 2.0 + ((L - 4) * i) / 5;
          mb.box(x - 0.5, HT + 1.5, 0.07, x + 0.5, HT + 2.2, 0.48, 'xXzZY');
        }
      });
  // octagonal corner turrets
  for (const [x, z] of T) {
    const px = x * 1.0,
      pz = z,
      lo = z < zc ? 14 : Y0,
      r = 1.35;
    mb.use(BRICK, M.BRICK);
    const O = ringN(px, pz, r, 8);
    sweep(mb, O, [
      [0, lo],
      [0, HT + 2.6],
    ]);
    mb.use(STONE, M.STONE);
    if (!lod) {
      for (const y of [4.75, 11.15, 18.3, 25.4]) if (y > lo) sweep(mb, O, course(y, 0.45, 0.16));
      if (lo < 1) sweep(mb, O, plinth);
      for (const y of [27, 28.6, 30.2, 31.8]) sweep(mb, O, course(y, 0.25, 0.05));
    }
    sweep(mb, O, [
      [0, HT + 2.6],
      [0.3, HT + 2.8],
      [0.3, HT + 3.3],
      [-0.05, HT + 3.35],
    ]);
    mb.use(COPPER, M.ROOF_METAL);
    sweep(mb, O, [
      [0.05, HT + 3.35],
      [-0.35, HT + 4.4],
      [-r + 0.02, HT + 7],
    ]);
    mb.use(0xe9c46a).sphere(px, HT + 7.1, pz, 0.22, 6, 4);
  }
  // belfry and cupola
  const B = ringN(0, zc, 3.5, 8),
    b0 = HT + 0.6,
    b1 = b0 + 5.6;
  B.forEach((p, i) => {
    const q = B[(i + 1) % 8];
    onWall(mb, p[0], p[1], q[0], q[1], (L) => {
      if (lod) {
        mb.use(STONE, M.STONE).box(0, b0, 0, L, b1, 0, 'Z');
        mb.use(0x5e8fc2, M.GLASS).box(0.7, b0 + 1.4, 0, L - 0.7, b1 - 0.8, 0.1, 'xXYZ');
      } else
        bay(
          mb,
          0,
          L,
          b0,
          b1,
          {
            w: 1.7,
            c: b0 + 1.5,
            d: b1 - 0.6,
            rise: 1.47,
            pointed: true,
            mx: 2,
            my: 5,
            rev: 0.4,
            trim: 0.22,
            sill: true,
            glass: 0x7ea6cc,
          },
          SS,
        );
    });
  });
  mb.use(STONE, M.STONE);
  sweep(mb, B, corn(b1, 0.9));
  mb.use(COPPER, M.ROOF_METAL);
  const c0 = b1 + 0.9;
  sweep(
    mb,
    B,
    lod
      ? [
          [0.4, c0],
          [-0.6, c0 + 2],
          [-2.6, c0 + 4],
          [-3.4, c0 + 5],
        ]
      : [
          [0.4, c0],
          [0, c0 + 0.4],
          [-0.25, c0 + 1.2],
          [-0.8, c0 + 2.2],
          [-1.7, c0 + 3.1],
          [-2.6, c0 + 3.7],
          [-3.1, c0 + 4.4],
          [-3.35, c0 + 5.4],
        ],
    { smooth: true },
  );
  mb.use(0xe9c46a);
  lathe(
    mb,
    0,
    zc,
    [
      [0.18, c0 + 5.2],
      [0.38, c0 + 5.6],
      [0.1, c0 + 6],
      [0, c0 + 7.4],
    ],
    lod ? 4 : 8,
  );
  if (lod) return;
  steps(mb, -5.2, 5.2, zc + w + 4.4, Y0, 0.75, 4, 0.4);
  mb.use(0xe3e0d8, M.STONE)
    .box(-5.2, 0.75, zc + w - 1.5, 5.2, 0.75, zc + w + 2.8, 'Y')
    .box(-5.2, Y0, zc + w, 5.2, 0.75, zc + w + 2.8, 'xX');
  for (const s of [-1, 1]) {
    mb.use(STONE, M.STONE).cbox(s * 5.9, Y0, zc + w + 3.4, 1.3, 1.5, 2.6);
    candelabra(mb, s * 5.9, 1.65, zc + w + 3.4, 3.6, 3);
  }
  mb.push().translate(9.2, Y0, zc + w + 5);
  mb.use(0xcfc8bd, M.STONE).cbox(0, 0, 0, 4.6, 0.4, 1.2).cbox(0, 0.4, 0, 4, 1.7, 0.7);
  onWall(mb, -2, 0.35, 2, 0.35, (L) =>
    glyphs(mb, '大讲堂', L / 2, 1.28, 0.95, 0x6b4a2e, { mat: M.PLAIN, th: 0.09, gap: 1.2 }),
  );
  mb.pop();
}
/** Three-storey range along z, long sides at x0 and x1. inner = side (-1 left, 1 right) facing the quad. */
function range(mb, x0, x1, z0, z1, H, kind, inner, lod) {
  const L0 = z1 - z0,
    n = Math.round(L0 / 5),
    D = x1 - x0;
  const rows =
    kind === 'library'
      ? [
          { y0: Y0, y1: 5.4, w: 2.2, c: 1.7, d: 4.2, mx: 3, my: 2, trim: 0.28, quoin: true, sill: true },
          {
            y0: 5.4,
            y1: H,
            w: 2.9,
            c: 6.6,
            d: H - 1.6,
            rise: 1.45,
            mx: 3,
            my: 4,
            rev: 0.5,
            trim: 0.4,
            sill: true,
            key: true,
          },
        ]
      : [
          { y0: Y0, y1: 5.4, w: 2.1, c: 1.7, d: 4.3, mx: 2, my: 2, trim: 0.28, quoin: true, sill: true },
          { y0: 5.4, y1: 9.7, w: 2.5, c: 6.5, d: 8.9, mx: 3, my: 2, trim: 0.28, sill: true, hood: 'flat' },
          lancet(9.7, H, 2.3, 10.6, H - 0.8, { rise: 1.2, my: 2 }),
        ];
  const R = ring4(x0, z0, x1, z1);
  R.forEach((p, i) => {
    const q = R[(i + 1) % 4],
      m = i & 1 ? n : 3;
    onWall(mb, p[0], p[1], q[0], q[1], (L) => {
      if (lod) {
        mb.facade(0, 0, L, 0, Y0, H, M.WIN_PUNCHED, L / m, 4.6, BRICK);
        mb.use(STONE, M.STONE).box(0, 5, 0, L, 5.6, 0.16, 'yYZ');
        return;
      }
      grid(mb, 0, L, m, rows, S);
      if (i & 1)
        for (let k = kind === 'library' ? 0 : 2; k <= m; k += kind === 'library' ? 1 : 4)
          buttress(mb, Math.min(L - 0.55, Math.max(0.55, (L * k) / m)), H - 1.2, 0, 0.95, 0.95);
      if (kind !== 'library') stripes(mb, 0, L, m, [7.2, 8.2], 3.2, STONE, 0.2);
    });
  });
  if (!lod) {
    mb.use(STONE, M.STONE);
    sweep(mb, R, plinth);
    sweep(mb, R, course(5.15, 0.45, 0.15));
    if (kind !== 'library') sweep(mb, R, course(9.5, 0.35, 0.12));
  }
  if (kind === 'science') {
    mb.use(STONE, M.STONE);
    sweep(mb, R, [...corn(H).slice(0, 5), [0.1, H + 1], [0.1, H + 1.9], [-0.35, H + 1.9], [-0.35, H + 0.6]]);
    mb.use(0xb5c8c4, M.ROOF_FLAT).box(x0 + 0.35, H + 0.7, z0 + 0.35, x1 - 0.35, H + 0.7, z1 - 0.35, 'Y');
    return;
  }
  if (!lod) {
    mb.use(STONE, M.STONE);
    for (const i of [1, 3]) {
      const p = R[i],
        q = R[(i + 1) % 4];
      onWall(mb, p[0], p[1], q[0], q[1], (L) => {
        mb.use(STONE, M.STONE).box(0, H - 0.7, 0, L, H - 0.4, 0.22, 'xXyYZ');
      });
    }
  }
  const rise = D * 0.42;
  slate(mb, x0, z0, x1, z1, H, rise, 'z', lod);
  const m = Math.max(2, Math.round(L0 / 10));
  for (let i = 0; i < m; i++)
    for (const s of [-1, 1]) {
      if (lod && (i & 1 || s === -inner)) continue;
      const z = z0 + (L0 * (i + 0.5)) / m;
      mb.push()
        .translate(s < 0 ? x0 + 1.9 : x1 - 1.9, 0, z)
        .rotateY((s * Math.PI) / 2);
      dormer(mb, 0, H + 1.2, 2.2, 2, 3.2, lod);
      mb.pop();
    }
  for (const f of [0.2, 0.55, 0.85]) {
    const z = z0 + L0 * f + 2.6;
    mb.use(BRICK, M.BRICK).cbox((x0 + x1) / 2 + 2.6, H + rise * 0.6, z, 1.2, rise * 0.4 + 2.6, 2, 'xXzZ');
    if (!lod) {
      mb.use(STONE, M.STONE).cbox((x0 + x1) / 2 + 2.6, H + rise + 2.6, z, 1.6, 0.35, 2.4, 'xXzZyY');
      mb.use(0xb9695a);
      for (const d of [-0.6, 0, 0.6]) mb.cyl((x0 + x1) / 2 + 2.6, H + rise + 2.95, z + d, 0.18, 0.6, 6, { r1: 0.15 });
    }
  }
  if (!lod)
    for (const [z, t] of [
      [z1, 1],
      [z0, -1],
    ]) {
      onWall(mb, t > 0 ? x0 : x1, z, t > 0 ? x1 : x0, z, (L) => {
        mb.use(STONE, M.STONE);
        ringXY(mb, L / 2, H + 2.6, 0.95, 1.35, 0.14, 0.14, 20);
        pane(
          mb,
          Array.from({ length: 16 }, (_, i) => [
            L / 2 + 0.95 * Math.cos(i * 0.3927),
            H + 2.6 + 0.95 * Math.sin(i * 0.3927),
          ]),
          0.05,
          GL,
        );
      });
    }
}
/** Cross gable with an entrance or an oriel in the middle of a range; frame origin on the wall, +z outwards. */
function crossGable(mb, x, z, yaw, w, H, lod, dep = 9) {
  mb.push().translate(x, 0, z).rotateY(yaw);
  const h = w / 2,
    p = 1.6;
  onWall(mb, -h, p, h, p, (L) => {
    if (lod) {
      mb.use(BRICK, M.BRICK).box(0, Y0, 0, L, H, 0, 'Z');
      pane(mb, outline(L / 2 - 1.6, L / 2 + 1.6, 6, H - 0.5, 2, 6, true), 0.12, GL);
      return;
    }
    bay(
      mb,
      0,
      L,
      Y0,
      5.6,
      {
        w: 3.4,
        c: 0.45,
        d: 4.9,
        rise: 2.5,
        pointed: true,
        mx: 2,
        my: 1,
        door: true,
        rev: 0.8,
        trim: 0.5,
        out: 0.14,
        key: true,
        sash: WOOD,
        n: 14,
      },
      S,
    );
    bay(
      mb,
      0,
      L,
      5.6,
      H,
      { w: 4.6, c: 6.9, d: H - 0.7, rise: 2.8, pointed: true, mx: 4, my: 4, trim: 0.4, sill: true, rev: 0.5, n: 16 },
      S,
    );
    stripes(mb, 0, L, 1, [1.8, 2.8, 3.8, 7.6, 8.8, 10], 6, STONE, 0.24);
    for (const e of [0.5, L - 0.5]) buttress(mb, e, H - 0.6, 0, 0.98, 1);
  });
  mb.use(BRICK, M.BRICK).box(-h, Y0, 0, h, H, p, 'xX');
  if (!lod) {
    mb.use(STONE, M.STONE);
    sweep(
      mb,
      [
        [-h, 0],
        [-h, p],
        [h, p],
        [h, 0],
      ],
      course(5.35, 0.45, 0.16),
      { closed: false },
    );
    steps(mb, -2.4, 2.4, p + 1.4, Y0, 0.45, 2, 0.4);
    mb.use(0xe3e0d8, M.STONE).box(-2.4, Y0, p, 2.4, 0.45, p + 0.6, 'xXY');
  }
  mb.use(SLATE, M.ROOF_SHINGLE).gable(-h, -dep, h, p, H, w * 0.5, {
    axis: 'z',
    over: 0.35,
    th: 0.28,
    gableHex: BRICK,
    gableMat: M.BRICK,
  });
  mb.pop();
}
/** Round stair turret with a conical roof. */
function turret(mb, x, z, r, H, rise, lod) {
  mb.use(BRICK, M.BRICK).cyl(x, Y0, z, r, H - Y0, lod ? 10 : 24, { cap: false });
  mb.use(STONE, M.STONE);
  const b = (y, h, o) =>
    lathe(
      mb,
      x,
      z,
      [
        [r, y],
        [r + o, y],
        [r + o, y + h],
        [r, y + h + 0.05],
      ],
      lod ? 10 : 24,
    );
  b(H - 0.5, 0.9, 0.35);
  mb.use(COPPER, M.ROOF_METAL);
  lathe(
    mb,
    x,
    z,
    [
      [r + 0.55, H + 0.4],
      [r + 0.1, H + 1.1],
      [r * 0.5, H + rise * 0.6],
      [0, H + rise],
    ],
    lod ? 10 : 24,
  );
  mb.use(0xe9c46a).sphere(x, H + rise, z, 0.25, 6, 4);
  if (lod) return;
  mb.use(STONE, M.STONE);
  lathe(
    mb,
    x,
    z,
    [
      [r + 0.25, Y0],
      [r + 0.25, 1.1],
      [r, 1.3],
    ],
    24,
  );
  for (const y of [5.15, 9.5, 13.4]) if (y < H - 2) b(y, 0.4, 0.14);
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7 + 0.35,
      y = 2 + i * 1.55;
    if (y + 2.2 > H) break;
    mb.push()
      .translate(x, 0, z)
      .rotateY(a)
      .translate(0, 0, r + 0.02);
    mb.use(STONE, M.STONE).box(-0.55, y, -0.3, 0.55, y + 2, 0.1, 'xXyYZ');
    pane(
      mb,
      [
        [-0.33, y + 0.2],
        [0.33, y + 0.2],
        [0.33, y + 1.8],
        [-0.33, y + 1.8],
      ],
      0.14,
      GL,
    );
    mb.pop();
  }
}
// ------------------------------------------------------------------------------------------------ grounds
const PAVE = 0xe2d6c4,
  SETT = 0xd2c9bd,
  ASPH = 0xa4a9b0,
  PATH = 0xead9bd;
function strip(mb, a, b, w, y, hex = PATH) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    l = Math.hypot(dx, dz),
    nx = ((-dz / l) * w) / 2,
    nz = ((dx / l) * w) / 2;
  mb.use(hex, M.PAVING).poly(
    [
      [a[0] + nx, a[1] + nz],
      [b[0] + nx, b[1] + nz],
      [b[0] - nx, b[1] - nz],
      [a[0] - nx, a[1] - nz],
    ],
    y,
  );
}
function court(mb, x, z, w, d, hex) {
  // tennis court with net and fence posts
  mb.use(hex, M.COURT).box(x - w / 2, 0.16, z - d / 2, x + w / 2, 0.16, z + d / 2, 'Y');
  mb.use(0xf8f8f4);
  const l = (a, b, c, e) => mb.box(x + a, 0.19, z + b, x + c, 0.19, z + e, 'Y'),
    W = 5.48,
    D = 11.88,
    s = 4.11,
    t = 0.06;
  for (const q of [-1, 1]) {
    l(q * W - t, -D, q * W + t, D);
    l(q * s - t, -D + t, q * s + t, D - t);
    l(-W + t, q * D - t, -s - t, q * D + t);
    l(-s + t, q * D - t, s - t, q * D + t);
    l(s + t, q * D - t, W - t, q * D + t);
    l(-s + t, q * 6.4 - t, s - t, q * 6.4 + t);
  }
  l(-t, -6.4 + t, t, 6.4 - t);
  mb.use(0x4f6a72)
    .cyl(x - 6.2, 0.15, z, 0.06, 1.1, 6)
    .cyl(x + 6.2, 0.15, z, 0.06, 1.1, 6);
  mb.use(0xf3f1ea, M.MESH).box(x - 6.2, 0.22, z - 0.012, x + 6.2, 1.05, z + 0.012, 'zZ');
  mb.use(0xf3f1ea).box(x - 6.2, 1.05, z - 0.03, x + 6.2, 1.12, z + 0.03, 'zZyY');
}
function grounds(mb, out, rng, lod) {
  const L = (x0, z0, x1, z1) => [x0, z0, x1, z1, 0.12, LAWN, M.GRASS],
    g = [[-130, -110, 130, 110, Y0, PAVE, M.PAVING]];
  g.push(
    L(-128, -108, 128, -92),
    L(-128, -92, -99, 62),
    L(99, -92, 128, 62),
    L(-66, -46, -21, 1),
    L(21, -46, 66, 1),
    L(-66, 9, -21, 58),
    L(21, 9, 66, 58),
    L(-15, -8, -7, 100),
    L(7, -8, 15, 100),
    L(-128, 66, -21, 101),
    L(21, 66, 128, 101),
    L(-66, -92, -36, -62),
    L(36, -92, 66, -62),
    [-6, -6, 6, 110, 0.06, SETT, M.PAVING],
    [-128, 101, -12, 108, 0.12, LAWN, M.GRASS],
    [12, 101, 128, 108, 0.12, LAWN, M.GRASS],
    [-122, 60, 122, 65.5, 0.06, ASPH, M.ASPHALT],
    [-103.5, -98, -99, 60, 0.06, ASPH, M.ASPHALT],
    [99, -98, 103.5, 60, 0.06, ASPH, M.ASPHALT],
    [-103.5, -98, 103.5, -93.5, 0.06, ASPH, M.ASPHALT],
  );
  g.push(
    [-32, -84, 32, -46, null],
    [-6.6, -49.2, 6.6, -36, null],
    [-94, -72, -74, 56, null],
    [74, -72, 94, 56, null],
    [-94, -6, -74, 8, Y0, PAVE, M.PAVING],
    [-94, 8, -92, 56, Y0, PAVE, M.PAVING],
  );
  ground(mb, g, lod);
  const ginkgo = (x, z) => tree(mb, out, 'tree_ginkgo', x, 0.1, z, rng, lod, 1.12, 0x9cc95a, 12);
  for (let i = 0; i < 12; i++)
    for (const s of [-1, 1]) {
      ginkgo(s * 11, -3 + i * 8.8);
      if ((!lod || i % 2 === 0) && i > 0 && Math.abs(-3 + i * 8.8 - 5) > 5 && Math.abs(i * 8.8 - 66) > 6)
        ginkgo(s * 18, 1.4 + i * 8.8);
    }
  for (let i = 0; i < 18; i++)
    for (const s of [-1, 1]) {
      tree(
        mb,
        out,
        rng.pick(['tree_camphor', 'tree_zelkova', 'tree_camphor', 'tree_round_s']),
        s * rng.f(123, 126),
        0.1,
        -100 + i * 9.2,
        rng,
        lod,
        1.05,
        0x5ba35a,
        11,
      );
      if (i < 14 && (!lod || i % 3))
        tree(
          mb,
          out,
          rng.pick(['tree_camphor', 'tree_zelkova', 'tree_cedar']),
          s * (8 + i * 8.6),
          0.1,
          -104,
          rng,
          lod,
          1,
          0x5ba35a,
          11,
        );
    }
  for (const s of [-1, 1])
    for (const [x, z] of [
      [30, -36],
      [58, -38],
      [60, -8],
      [28, -10],
      [30, 22],
      [60, 18],
      [58, 50],
      [32, 48],
    ])
      tree(
        mb,
        out,
        s * x > 0 && z < 0 ? 'tree_sakura' : 'tree_zelkova',
        s * x,
        0.1,
        z,
        rng,
        lod,
        0.95,
        s * x > 0 && z < 0 ? 0xf7c6d6 : 0x6fb45c,
        9,
      );
  const pond = Array.from({ length: lod ? 10 : 30 }, (_, i) => {
    const n = lod ? 10 : 30,
      t = (Math.PI * 2 * i) / n,
      r = 1 + 0.16 * Math.sin(t * 2 + 0.6) + 0.1 * Math.sin(t * 3 + 2);
    return [74 + Math.sin(t) * 23 * r, 83.5 + Math.cos(t) * 11 * r];
  });
  island(mb, pond, 0.12, 0.42, 0x4ba3e2, M.WATER_STILL, 0xc9c6c0, 0.7, 0.16);
  for (const [x, z, k] of [
    [48, 72, 0],
    [46, 95, 1],
    [58, 97.5, 2],
    [92, 98, 0],
    [101, 90, 1],
    [104, 76, 2],
    [88, 69.5, 0],
    [36, 84, 1],
    [112, 97, 2],
    [113, 82, 0],
    [29, 74, 2],
    [30, 95, 0],
    [-30, 76, 2],
    [-32, 92, 1],
    [-90, 74, 2],
    [-96, 92, 1],
    [-108, 78, 2],
    [-112, 94, 2],
  ])
    tree(
      mb,
      out,
      ['tree_pine', 'tree_sakura', x < -80 ? 'tree_camphor' : 'tree_zelkova'][k],
      x,
      0.1,
      z,
      rng,
      lod,
      0.98,
      [0x3f8a5e, 0xf7c6d6, 0x6fb45c][k],
      9,
    );
  if (lod) {
    mb.use(0xb5d8f2, M.GLASS).box(-76, 0.12, 74, -48, 4.2, 86, 'xXzZ');
    mb.use(0x8cc66e, M.GRASS).box(-78.5, 4.2, 72.5, -45.5, 4.8, 89.5);
    for (const s of [-1, 1]) {
      mb.use(BRICK, M.BRICK).box(s * 70 - 59, 0.1, 103.6, s * 70 + 59, 1.6, 104.4, 'zZY');
      mb.use(COPPER).cyl(s * 9.4, 6.6, 103.6, 3, 4, 4, { r1: 0, cap: false, a0: Math.PI / 4, a1: Math.PI * 2.25 });
      mb.use(BRICK, M.BRICK).cbox(s * 9.4, Y0, 103.6, 4, 6.6, 4, 'xXzZ');
      mb.use(0x5ba35a, M.LEAVES).box(s * 129.2 - 0.5, 0.12, -108, s * 129.2 + 0.5, 1.6, 103, 'xXY');
    }
    for (const z of [-62, -26])
      mb.use(z < -40 ? 0x5f9fc8 : 0xc87f62, M.COURT).box(104.7, 0.24, z - 16.5, 121.7, 0.24, z + 16.5, 'Y');
    return;
  }
  // forecourt: radial paving, flower ring and an armillary sphere
  mb.use(0xd9b69a, M.PAVING);
  annulus(mb, 0, -20, 11.4, 12.4, 0.2, 48);
  mb.use(0xcfd3d6, M.PAVING);
  annulus(mb, 0, -20, 8.4, 9.4, 0.2, 48);
  mb.use(STONE, M.STONE);
  lathe(
    mb,
    0,
    -20,
    [
      [4.6, Y0],
      [4.6, 0.65],
      [4.1, 0.65],
      [4.1, 0.45],
    ],
    36,
  );
  mb.use(0x6fb45c, M.LEAVES);
  annulus(mb, 0, -20, 0, 4.1, 0.47, 30);
  for (const [q, n] of [
    [3.6, 32],
    [2.9, 26],
  ])
    flowers(
      mb,
      Array.from({ length: n }, (_, i) => [Math.sin((i * 6.2832) / n) * q, -20 + Math.cos((i * 6.2832) / n) * q]),
      0.45,
      rng,
      q > 3 ? [0xf2a9c0, 0xfbe0e8] : [0xffe08a, 0xf8f4d8],
      0.36,
    );
  mb.use(STONE, M.STONE);
  lathe(
    mb,
    0,
    -20,
    [
      [1.3, 0.47],
      [1.3, 0.8],
      [0.7, 1],
      [0.6, 2.2],
      [0.9, 2.5],
      [0.9, 2.7],
      [0, 2.7],
    ],
    12,
  );
  mb.use(0x6b7f78);
  for (const [ax, az] of [
    [0, 0],
    [1.57, 0],
    [0.9, 0.5],
    [2.2, -0.4],
  ]) {
    mb.push().translate(0, 4.1, -20).rotateZ(az).rotateX(ax);
    mb.tube(
      Array.from({ length: 25 }, (_, i) => [Math.cos(i * 0.2618) * 1.35, 0, Math.sin(i * 0.2618) * 1.35]),
      0.06,
      5,
    );
    mb.pop();
  }
  mb.beam([-0.9, 2.75, -20.6], [0.9, 5.4, -19.4], 0.07);
  mb.use(0xe9c46a).sphere(0, 4.1, -20, 0.34, 10, 7);
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) * Math.PI) / 3;
    if (i !== 2 && i !== 3) bench(mb, Math.sin(a) * 6.9, Y0, -20 + Math.cos(a) * 6.9, a, 2);
  }
  // lawns: diagonal paths, hedges, benches; people sit here
  for (const s of [-1, 1])
    for (const [z0, z1] of [
      [-46, 1],
      [9, 58],
    ]) {
      const x0 = s * 21,
        x1 = s * 66,
        m = (z0 + z1) / 2,
        c = s * 43.5;
      strip(mb, [x0 + s * 1.2, z0 + 1.2], [c - s * 4.4, m - 4.4], 2.2, 0.17);
      strip(mb, [c + s * 4.4, m + 4.4], [x1 - s * 1.2, z1 - 1.2], 2.2, 0.17);
      strip(mb, [x1 - s * 1.2, z0 + 1.2], [c + s * 4.4, m - 4.4], 2.2, 0.17);
      strip(mb, [c - s * 4.4, m + 4.4], [x0 + s * 1.2, z1 - 1.2], 2.2, 0.17);
      mb.use(PATH, M.PAVING);
      annulus(mb, c, m, 4, 7, 0.22, 32);
      flowerRound(mb, c, 0.12, m, 3.4, rng, z0 < 0 ? [0xf2a9c0, 0xfbe0e8, 0xc9a6e0] : [0xffe08a, 0xf8f4d8, 0xf28f6a]);
      for (const q of [-1, 1]) bench(mb, c + q * 8, 0.12, m, (q * Math.PI) / 2, 2.2);
      mb.use(0x5ba35a, M.LEAVES);
      mb.box(Math.min(x1, x1 + s * 0.9), Y0, z0 + 3, Math.max(x1, x1 + s * 0.9), 1, z1 - 3, 'xXzZY');
    }
  for (let z = -6; z < 100; z += 12)
    for (const s of [-1, 1]) {
      candelabra(mb, s * 6.7, Y0, z, 4.6, 3);
      if (z < 90) bench(mb, s * 15.9, Y0, z + 6, (s * Math.PI) / 2 + Math.PI, 2);
    }
  for (const s of [-1, 1]) for (let z = -40; z < 58; z += 14) candelabra(mb, s * 67.4, Y0, z, 4.2, 1);
  // pond garden
  for (let i = 0; i < 26; i++) {
    const p = pond[i % 30],
      k = 1.04 + rng.f(0, 0.07),
      r = rng.f(0.4, 1);
    mb.use(rng.pick([0xc3c0ba, 0xb4b8bc, 0xd2cdc4]), M.STONE).sphere(
      74 + (p[0] - 74) * k,
      0.25,
      83.5 + (p[1] - 83.5) * k,
      r,
      7,
      4,
      { sy: 0.65 },
    );
  }
  mb.use(WOOD, M.WOOD);
  {
    const q = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      q.push([66, 0.5 + 1.5 * Math.sin(Math.PI * t), 70 + 27 * t]);
    }
    for (let i = 0; i < 10; i++) {
      const a = q[i],
        b = q[i + 1];
      mb.use(0xb5614c, M.WOOD).beam(a, b, 2.2, 0.22, i === 0 || i === 9);
      for (const s of [-1, 1]) {
        mb.use(0xc8553f).beam([a[0] + s * 1, a[1] + 1.05, a[2]], [b[0] + s * 1, b[1] + 1.05, b[2]], 0.12, 0.12);
        mb.cbox(a[0] + s, a[1] + 0.1, a[2], 0.14, 0.95, 0.14, 'xXzZ');
      }
    }
  }
  for (let i = 0; i < 9; i++) {
    mb.use(0x7fbf63, M.LEAVES);
    const a = rng.f(0, 6.28),
      r = rng.f(3, 8);
    annulus(mb, 82 + Math.sin(a) * r, 84 + Math.cos(a) * r * 0.6, 0, rng.f(0.4, 0.7), 0.3 + i * 0.014, 9);
  }
  // cafe pavilion with terrace, bicycle roof
  mb.push().translate(-62, 0, 83);
  mb.use(0xd3cfc9, M.PAVING).box(-20, 0.12, -11, 20, 0.35, 12, 'xXzZY');
  const C = ring4(-14, -9, 14, 3);
  C.forEach((p, i) => {
    const q = C[(i + 1) % 4];
    onWall(mb, p[0], p[1], q[0], q[1], (L) => {
      mb.use(0xf3ecdd, M.CONCRETE);
      mb.facade(0, 0, L, 0, 0.35, 4.2, i === 2 ? M.WOOD_LATTICE : M.STORE_GLASS, 2.4, 3.85, 0xe9ded0);
    });
  });
  mb.use(0xe3e8ec, M.METAL_PANEL).box(-16.5, 4.2, -10.5, 16.5, 4.65, 6.5, 'xXzZyY');
  mb.use(0x8cc66e, M.GRASS).box(-15.2, 4.65, -9.2, 15.2, 4.82, 5.2, 'xXzZY');
  mb.use(WOOD, M.WOOD);
  for (let x = -15; x <= 15; x += 6) mb.cbox(x, 0.35, 5.6, 0.28, 3.85, 0.28, 'xXzZ');
  mb.sign('h', 54, 0, 3.72, 3.1, 3);
  for (const x of [-9, 0, 9]) {
    mb.use(0xe3e8ec, M.METAL_PANEL).cbox(x, 4.68, -3, 5, 0.6, 3, 'xXzZ');
    mb.use(0xb5d8f2, M.GLASS_ROOF).hip(x - 2.5, -4.5, x + 2.5, -1.5, 5.28, 0.6, { over: 0.1, th: 0.08 });
  }
  for (let i = 0; i < 6; i++) {
    const x = -15 + i * 6,
      z = 9;
    mb.use(0xf3f1ea).cyl(x, 1.02, z, 0.6, 0.06, 14, { capBottom: true }).cyl(x, 0.35, z, 0.05, 2.5, 6, { cap: false });
    mb.use([0xe8483f, 0xf7f5ee, 0x3f8f7f][i % 3]);
    lathe(
      mb,
      x,
      z,
      [
        [1.6, 2.5],
        [1.6, 2.58],
        [0, 3.1],
      ],
      8,
    );
    lathe(
      mb,
      x,
      z,
      [
        [0, 3.02],
        [1.6, 2.5],
      ],
      8,
    );
    mb.use(0xb98a5e, M.WOOD);
    for (const a of [0.5, 2.6, 4.7])
      mb.cbox(x + Math.sin(a) * 1.05, 0.8, z + Math.cos(a) * 1.05, 0.42, 0.06, 0.42, 'xXyYzZ').cbox(
        x + Math.sin(a) * 1.05,
        0.35,
        z + Math.cos(a) * 1.05,
        0.12,
        0.45,
        0.12,
        'xXzZ',
      );
  }
  mb.pop();
  for (const s of [-1, 1])
    for (let k = 0; k < 2; k++) {
      const x = s * (28 + k * 14),
        z = 58.9;
      mb.use(0xe8ecee);
      for (const q of [-5, 0, 5]) mb.cbox(x + q, Y0, z - 0.75, 0.12, 2.3, 0.12, 'xXzZ');
      mb.use(0xa9c4d8, M.ROOF_METAL).box(x - 6, 2.45, z - 1.1, x + 6, 2.57, z + 0.9, 'xXzZyY');
      for (let i = 0; i < 15; i++)
        if (rng.chance(0.85)) out.inst('bicycle_parked', x - 5.2 + i * 0.74, Y0, z, 0, 1, i + k * 20);
    }
  // tennis courts east, glasshouses and trial beds west
  for (const z of [-62, -26]) {
    court(mb, 113.2, z, 17, 33, z < -40 ? 0x5f9fc8 : 0xc87f62);
  }
  mb.use(0x4f8a72, M.MESH);
  for (const [x0, z0, z1] of [
    [104.4, -79, -9],
    [122, -79, -9],
  ])
    for (let z = z0; z < z1; z += 7) {
      mb.quad(
        [x0, 0.12, z + 7],
        [x0, 0.12, z],
        [x0, 3.4, z],
        [x0, 3.4, z + 7],
        [
          [0, 0],
          [7, 0],
          [7, 3.3],
          [0, 3.3],
        ],
      );
      mb.quad(
        [x0, 0.12, z],
        [x0, 0.12, z + 7],
        [x0, 3.4, z + 7],
        [x0, 3.4, z],
        [
          [0, 0],
          [7, 0],
          [7, 3.3],
          [0, 3.3],
        ],
      );
    }
  mb.use(0x4f8a72);
  for (const x of [104.4, 122]) for (let z = -79; z <= -9; z += 7) mb.cyl(x, 0.12, z, 0.07, 3.4, 6);
  for (const z of [-70, -48]) {
    mb.use(0xe8ecee).box(-121, 0.12, z - 8, -107, 0.7, z + 8, 'xXzZ');
    mb.use(0xc9e4f4, M.GLASS_ROOF).box(-120.9, 0.7, z - 7.9, -107.1, 2.6, z + 7.9, 'xXzZ');
    mb.use(0xb5d8f2, M.GLASS_ROOF).gable(-120.9, z - 7.9, -107.1, z + 7.9, 2.6, 3, {
      axis: 'z',
      over: 0.15,
      th: 0.1,
      gableHex: 0xc9e4f4,
      gableMat: M.GLASS_ROOF,
    });
  }
  for (let i = 0; i < 8; i++)
    for (const x of [-117.6, -110.4]) {
      const z = -30 + i * 5.4;
      mb.use(0xb98a5e, M.WOOD).cbox(x, 0.12, z, 5.6, 0.4, 3.2, 'xXzZ');
      mb.use([0x8cc66e, 0x6fb45c, 0xf2a9c0, 0xa6d27c, 0xffe08a][(i * 2 + (x > -114 ? 1 : 0)) % 5], M.LEAVES).cbox(
        x,
        0.52,
        z,
        5.4,
        0.16,
        3,
      );
    }
  for (const s of [-1, 1])
    for (let i = 0; i < 6; i++)
      if (rng.chance(0.7))
        out.inst(
          rng.pick(['car_kei', 'car_compact', 'van_delivery', 'car_wagon']),
          s * 102.3,
          0.06,
          22 + i * 6.4,
          s > 0 ? Math.PI : 0,
          1,
          i * 3 + 2,
        );
  // main gate, porter's lodge, boundary fence
  for (const s of [-1, 1]) {
    const x = s * 9.4,
      T = ring4(x - 2, 101.6, x + 2, 105.6);
    T.forEach((p, i) => {
      const q = T[(i + 1) % 4];
      onWall(mb, p[0], p[1], q[0], q[1], (Lw) => {
        bay(
          mb,
          0,
          Lw,
          Y0,
          6.6,
          {
            w: 1.1,
            c: 2,
            d: 4.8,
            rise: 0.95,
            pointed: true,
            mx: 1,
            my: 2,
            rev: 0.25,
            trim: 0.24,
            quoin: true,
            vous: 6,
            sill: true,
          },
          S,
        );
      });
    });
    mb.use(STONE, M.STONE);
    sweep(mb, T, plinth);
    sweep(mb, T, corn(6.6));
    sweep(mb, T, course(5.4, 0.3, 0.1));
    mb.use(COPPER, M.ROOF_METAL);
    sweep(mb, T, [
      [0.3, 7.5],
      [-0.3, 8.1],
      [-1.2, 9.4],
      [-1.98, 11],
    ]);
    mb.use(0xe9c46a).sphere(x, 11.1, 103.6, 0.22, 7, 5);
    mb.use(0xfff3d2, M.EMISSIVE, 90).sphere(x - s * 2.35, 4.2, 103.6, 0.24, 8, 6);
    mb.use(0x5f7f78).box(x - s * 2, 4.42, 103.55, x - s * 2.4, 4.52, 103.65, 'xXyYzZ');
    const X = [s * 11.45, s * 129],
      a = Math.min(...X),
      b = Math.max(...X),
      n = 20,
      w = (b - a) / n;
    onWall(mb, a, 104, b, 104, () => {
      mb.use(BRICK, M.BRICK).box(0, 0.1, -0.2, b - a, 1, 0.2, 'zZ');
      mb.use(STONE, M.STONE).box(0, 1, -0.27, b - a, 1.16, 0.27, 'zZyY');
      for (let i = 0; i <= n; i++) {
        mb.use(BRICK, M.BRICK).cbox(i * w, 0.1, 0, 0.8, 2.3, 0.8, 'xXzZ');
        mb.use(STONE, M.STONE).cbox(i * w, 2.4, 0, 1, 0.25, 1, 'xXzZyY');
      }
      mb.use(0x4f6a72);
      for (let i = 0; i < n; i++) {
        const p = i * w + 0.4,
          m = Math.round((w - 0.8) / 0.32);
        mb.box(p, 1.95, -0.03, p + w - 0.8, 2.02, 0.03, 'zZyY');
        for (let k = 0; k < m; k++)
          mb.box(
            p + ((w - 0.8) * (k + 0.5)) / m - 0.03,
            1.16,
            -0.02,
            p + ((w - 0.8) * (k + 0.5)) / m + 0.03,
            2.2,
            0.02,
            'xXzZY',
          );
      }
    });
    mb.use(0x5ba35a, M.LEAVES).box(s * 129.2 - 0.5, 0.12, -108, s * 129.2 + 0.5, 1.6, 103, 'xXzZY');
  }
  mb.use(0x5ba35a, M.LEAVES).box(-128.6, 0.12, -109.6, 128.6, 1.6, -108.6, 'xXzZY');
  mb.use(0x5f7f78);
  {
    const q = Array.from({ length: 17 }, (_, i) => [
      -7.3 + (14.6 * i) / 16,
      5.6 + 1.9 * Math.sin((Math.PI * i) / 16),
      103.6,
    ]);
    mb.tube(q, 0.09, 6);
    mb.tube(
      q.map((p) => [p[0], p[1] - 1, p[2]]),
      0.09,
      6,
    );
    for (let i = 1; i < 16; i++) mb.beam([q[i][0], q[i][1] - 0.95, 103.6], [q[i][0], q[i][1] - 0.05, 103.6], 0.05);
  }
  onWall(mb, -7, 103.6, 7, 103.6, (Lw) => {
    glyphs(mb, '大学', Lw / 2, 7, 0.72, 0xe9c46a, { z: 0.12, gap: 1.4, th: 0.08 });
  });
  mb.push().translate(17.5, Y0, 97.4);
  {
    const G = ring4(-2.3, -2, 2.3, 2);
    G.forEach((p, i) => {
      const q = G[(i + 1) % 4];
      onWall(mb, p[0], p[1], q[0], q[1], (Lw) =>
        bay(mb, 0, Lw, 0, 3, { w: 1.9, c: 1, d: 2.5, mx: 2, rev: 0.15, trim: 0.18, sill: true }, S),
      );
    });
    mb.use(SLATE, M.ROOF_SHINGLE).hip(-2.3, -2, 2.3, 2, 3, 1.9, { over: 0.5, th: 0.15 });
  }
  mb.pop();
  for (let i = 0; i < 7; i++) mb.use(0x8f97a3).cyl(-4.5 + i * 1.5, 0.06, 108.6, 0.1, 0.8, 8);
  flagpole(mb, -14, Y0, -30, 12, 0x3f8f7f);
  flagpole(mb, -17, Y0, -30, 12, 0xf7f5ee);
  for (const s of [-1, 1]) {
    mb.use(0x5f6f88)
      .cbox(s * 16.6, Y0, 6.6, 0.12, 2.4, 0.12, 'xXzZ')
      .cbox(s * 16.6 + 2.4, Y0, 6.6, 0.12, 2.4, 0.12, 'xXzZ');
    mb.use(0xf7f5ee).box(s * 16.6 - 0.1, 1.05, 6.66, s * 16.6 + 2.5, 2.4, 6.74, 'xXyYzZ');
    mb.push().translate(s * 16.6 + 1.2, 1.72, 6.74);
    mb.use(0xcfe6b0).box(-1.2, -0.6, 0, 1.2, 0.6, 0.03, 'xXyYZ');
    mb.use(0xe9ddc6)
      .box(-0.09, -0.58, 0.03, 0.09, 0.3, 0.05, 'xXyYZ')
      .box(0.1, -0.2, 0.03, 1.1, -0.12, 0.05, 'xXyYZ')
      .box(-1.1, -0.2, 0.03, -0.1, -0.12, 0.05, 'xXyYZ');
    mb.use(0xc98a5a)
      .box(-0.3, 0.32, 0.03, 0.3, 0.5, 0.06, 'xXyYZ')
      .box(-0.95, -0.05, 0.03, -0.78, 0.5, 0.06, 'xXyYZ')
      .box(-0.95, -0.5, 0.03, -0.78, -0.24, 0.06, 'xXyYZ')
      .box(0.78, -0.5, 0.03, 0.95, -0.24, 0.06, 'xXyYZ')
      .box(0.78, -0.05, 0.03, 0.95, 0.5, 0.06, 'xXyYZ');
    mb.use(0x4ba3e2).box(0.35, -0.55, 0.03, 0.7, -0.35, 0.06, 'xXyYZ');
    mb.pop();
  }
}
export default {
  build(mb, lod, rng, { out }) {
    mb.winCount = 0;
    mb.setSeed(0);
    hall(mb, lod);
    tower(mb, lod);
    for (const s of [-1, 1]) {
      const a = s > 0 ? [32, 74] : [-74, -32];
      cloister(mb, a[0], -52, a[1], -52, 9, 6, lod, { deck: false });
      if (!lod) {
        onWall(mb, a[1], -58, a[0], -58, (L) => {
          for (let i = 0; i < 9; i++)
            arch(mb, (L * i) / 9, (L * (i + 1)) / 9, Y0, 5.2, L / 9 - 1.15, 4.5, 2.1, 0.7, S, true, true);
          mb.use(STONE, M.STONE).box(0, 5.2, 0, L, 5.7, 0.3, 'yYZ');
        });
        mb.use(COPPER, M.ROOF_METAL);
        const [x0, x1] = a,
          y = 5.75;
        mb.quad([x0, y, -51.4], [x1, y, -51.4], [x1, y + 1.7, -55], [x0, y + 1.7, -55]);
        mb.quad([x1, y, -58.6], [x0, y, -58.6], [x0, y + 1.7, -55], [x1, y + 1.7, -55]);
        mb.use(COPPER_D)
          .box(x0, y - 0.12, -51.52, x1, y, -51.4, 'Zy')
          .box(x0, y - 0.12, -58.6, x1, y, -58.48, 'zy');
      }
    }
    range(mb, 74, 94, -72, 56, 14.4, 'faculty', -1, lod);
    cloister(mb, 69.6, 54, 69.6, 10.5, 9, 4.4, lod, { ends: '' });
    cloister(mb, 69.6, -2.5, 69.6, -46, 9, 4.4, lod);
    crossGable(mb, 74, 4, -Math.PI / 2, 9, 14.4, lod);
    crossGable(mb, 94, 4, Math.PI / 2, 9, 14.4, lod);
    crossGable(mb, 94, -50, Math.PI / 2, 8, 14.4, lod);
    crossGable(mb, 94, 40, Math.PI / 2, 8, 14.4, lod);
    range(mb, -94, -74, -72, -6, 16.2, 'library', 1, lod);
    range(mb, -92, -74, 8, 56, 14.2, 'science', 1, lod);
    turret(mb, -74, -6, 3.4, 20.5, 7.5, lod);
    crossGable(mb, -74, -36, Math.PI / 2, 9.5, 16.2, lod);
    cloister(mb, -70, 11, -70, 53, 8, 4, lod);
    crossGable(mb, -94, -36, -Math.PI / 2, 9.5, 16.2, lod);
    // teaching observatory on the science hall
    mb.use(STONE, M.STONE);
    lathe(
      mb,
      -83,
      44,
      [
        [4.6, 14.9],
        [4.6, 18.6],
        [5, 18.7],
        [5, 19.1],
        [4.7, 19.2],
      ],
      lod ? 10 : 28,
    );
    mb.use(0xe3e8ec, M.METAL_PANEL).sphere(-83, 19.2, 44, 4.7, lod ? 10 : 24, lod ? 4 : 9, { half: true });
    if (!lod) {
      mb.use(0x5e7fa8);
      mb.push().translate(-83, 19.2, 44).rotateY(0.7);
      for (let i = 0; i < 6; i++) {
        const t = 0.25 + i * 0.2,
          u = t + 0.2,
          P = (q, r) => [r * Math.sin(q), r * Math.cos(q)],
          a = P(Math.PI / 2 - t, 4.76),
          b = P(Math.PI / 2 - u, 4.76);
        mb.quad([-0.7, a[1], a[0]], [0.7, a[1], a[0]], [0.7, b[1], b[0]], [-0.7, b[1], b[0]]);
      }
      mb.pop();
      for (const [x, z, w, d, h] of [
        [-88, 14, 3, 5, 1.6],
        [-79, 16, 2.4, 2.4, 2.2],
        [-87, 24, 4, 3, 1.3],
        [-78, 28, 2, 6, 1],
      ])
        mb.use(0xe3e8ec, M.METAL_PANEL).cbox(x, 14.9, z, w, h, d);
      mb.use(0x5e8fc2, M.SOLAR);
      for (let i = 0; i < 4; i++)
        mb.quad(
          [-90, 15.2, 34 - i * 2.2],
          [-84.5, 15.2, 34 - i * 2.2],
          [-84.5, 16, 32.6 - i * 2.2],
          [-90, 16, 32.6 - i * 2.2],
        );
    }
    grounds(mb, out, rng, lod);
  },
};
