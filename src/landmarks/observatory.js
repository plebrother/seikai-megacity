// 苍岳天文台 Sogaku Observatory: a small science village on the ridge. Main dome with an open slit and a yoke mounted reflector, four
// smaller domes, sky survey hut with a roll-off roof, solar tower with underground spectrograph hall, radio dish, dormitory, lookout.
import { M } from '../../core/matids.js';
import { Rng } from '../../core/rng.js';
import {
  patch,
  bar,
  steps,
  lamp,
  bench,
  bin,
  rail,
  letters,
  tree,
  infoBoard,
  planterBox,
  rrect,
} from './museum_quarter.js';
const PI = Math.PI,
  TAU = PI * 2,
  SILVER = 0xf3f6f8,
  WALL = 0xf4efe4,
  WARM = 0xe6d2b4,
  STEEL = 0xaab8c4,
  BLUE = 0x4f86bf,
  RED = 0xe0604c,
  WOOD = 0xb98a5e,
  STONE = 0xc8c4ba,
  GLASS = 0x9cc7e4,
  PAVE = 0xdcd8cc;

/** Vertical body of revolution from [[radius, y], ...], outside only. */
function lathe(mb, prof, seg, sub = 1) {
  const n = prof.length - 1;
  patch(
    mb,
    (u, v) => {
      const q = Math.min(n - 1e-6, v * n),
        i = Math.floor(q),
        t = q - i,
        a = -u * TAU,
        r = prof[i][0] + (prof[i + 1][0] - prof[i][0]) * t;
      return [Math.cos(a) * r, prof[i][1] + (prof[i + 1][1] - prof[i][1]) * t, Math.sin(a) * r];
    },
    seg,
    n * sub,
    {
      uv: (u, v) => {
        const q = Math.min(n - 1e-6, v * n),
          i = Math.floor(q);
        return [u * TAU * prof[0][0], prof[i][1] + (prof[i + 1][1] - prof[i][1]) * (q - i)];
      },
    },
  );
}
/** Observatory dome, centre at the local origin, slit of half angle A towards +z from the rim past the zenith. The panels run parallel to
 *  the slit because the arch girders on both sides of it carry the shell. */
function slitDome(mb, r, A, lod, { hex = SILVER, open = 1.9, base = 0.16, trim = STEEL } = {}) {
  const E = PI / 2 - 0.03,
    P = (R) => (a, b) => [Math.sin(a) * R, Math.cos(a) * Math.sin(b) * R, Math.cos(a) * Math.cos(b) * R],
    O = P(r),
    I = P(r - Math.max(0.12, r * 0.022)),
    na = lod ? 3 : 10,
    nb = lod ? 8 : 30;
  const seg = (F, a0, a1, b0, b1, x, y, flip) =>
    patch(mb, (u, v) => F(a0 + (a1 - a0) * u, b0 + (b1 - b0) * v), x, y, {
      flip,
      uv: (u, v) => [(a0 + (a1 - a0) * u) * r, (b0 + (b1 - b0) * v) * r],
    });
  for (const [F, h, flip] of [
    [O, hex, false],
    [I, 0x8d9db2, true],
  ]) {
    const k = flip ? 0.6 : 1,
      x = Math.ceil(na * k),
      y = Math.ceil(nb * k);
    mb.use(h, M.METAL_PANEL);
    seg(F, A, E, 0, PI, x, y, flip);
    seg(F, -E, -A, 0, PI, x, y, flip);
    seg(F, -A, A, open, PI, 2, lod ? 3 : 10, flip);
    seg(F, -A, A, 0, base, 2, 1, flip);
  }
  mb.use(trim, M.PLAIN);
  for (const s of [-1, 1])
    patch(
      mb,
      (u, v) => {
        const b = base + (open - base) * v,
          p = O(s * A, b),
          q = I(s * A, b);
        return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u];
      },
      1,
      lod ? 5 : 20,
      { flip: s < 0 },
    );
  mb.use(0x7c8ca3, M.PLAIN).cyl(0, -0.3, 0, r - 0.2, 0.25, lod ? 10 : 32); // observing floor
  // shutters slid open to both sides, running on rails
  const S = P(r + r * 0.03 + 0.06),
    w = Math.min(0.42, A * 1.25),
    a0 = A + 0.03,
    a1 = a0 + w,
    b0 = base * 0.7,
    b1 = open + 0.08,
    nS = lod ? 5 : 20;
  for (const s of [-1, 1]) {
    mb.use(0xe3e9ee, M.METAL_PANEL);
    s > 0 ? seg(S, a0, a1, b0, b1, lod ? 1 : 3, nS, false) : seg(S, -a1, -a0, b0, b1, lod ? 1 : 3, nS, false);
    mb.use(trim, M.PLAIN);
    for (const [a, f] of [
      [a0, s > 0],
      [a1, s < 0],
    ])
      patch(
        mb,
        (u, v) => {
          const b = b0 + (b1 - b0) * v,
            p = S(s * a, b),
            q = O(s * a, b);
          return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u];
        },
        1,
        nS,
        { flip: f },
      );
    for (const [b, f] of [
      [b0, 1],
      [b1, 0],
    ])
      patch(
        mb,
        (u, v) => {
          const a = s * (a0 + (a1 - a0) * u),
            p = S(a, b),
            q = O(a, b);
          return [p[0] + (q[0] - p[0]) * v, p[1] + (q[1] - p[1]) * v, p[2] + (q[2] - p[2]) * v];
        },
        2,
        1,
        { flip: s > 0 === !!f },
      );
  }
  if (lod) return;
  mb.use(0xd3dce3, M.PLAIN);
  for (let a = a1 + 0.1; a < E; a += 0.2)
    for (const s of [-1, 1]) {
      const T = [];
      for (let i = 0; i <= 22; i++) T.push(O(s * a, (PI * i) / 22));
      mb.tube(T, 0.012 * r * 0.5 + 0.02, 4);
    }
  mb.use(trim, M.PLAIN)
    .cyl(-r + 0.05, 0, 0, 0.5, 0.3, 8)
    .cyl(r - 0.05, 0, 0, 0.5, 0.3, 8);
  lathe(
    mb,
    [
      [r * 1.0, -0.12],
      [r + 0.22, -0.12],
      [r + 0.22, 0.35],
      [r - 0.02, 0.42],
    ],
    40,
  );
}
function balcony(mb, r, y, w, lod, seg = 36) {
  // ring walk with railing around a drum
  mb.use(0xdfe5e9, M.METAL_PANEL);
  lathe(
    mb,
    [
      [r, y - 0.18],
      [r + w, y - 0.18],
      [r + w, y],
      [r, y],
    ].map(([a, b]) => [a, b]),
    lod ? 14 : seg,
  );
  if (lod) return;
  const P = [];
  for (let i = 0; i <= 28; i++) {
    const a = (i * TAU) / 28;
    P.push([Math.cos(a) * (r + w - 0.12), y, Math.sin(a) * (r + w - 0.12)]);
  }
  rail(mb, P, { step: 9, hex: 0x8fa3b5, bars: 2 });
  mb.use(STEEL, M.PLAIN);
  for (let i = 0; i < 20; i++) {
    const a = (i * TAU) / 20;
    bar(
      mb,
      [Math.cos(a) * r, y - 0.95, Math.sin(a) * r],
      [Math.cos(a) * (r + w - 0.2), y - 0.25, Math.sin(a) * (r + w - 0.2)],
      0.12,
    );
  }
}
function drumWalls(mb, r, y0, y1, mat, bay, fl, hex, seg, a0 = 0, a1 = TAU) {
  for (let i = 0; i < seg; i++) {
    const a = a0 + ((a1 - a0) * i) / seg,
      b = a0 + ((a1 - a0) * (i + 1)) / seg;
    mb.facade(Math.cos(b) * r, Math.sin(b) * r, Math.cos(a) * r, Math.sin(a) * r, y0, y1, mat, bay, fl, hex);
  }
}
/** Reflector with an open truss tube, pointing up through the slit. */
function reflector(mb, k, elev) {
  mb.use(0xc3ccd4, M.CONCRETE).cyl(0, -9 * k, 0, 1.5 * k, 7 * k, 16);
  mb.use(BLUE, M.PLAIN).cbox(0, -2 * k, 0, 6.4 * k, 0.8 * k, 2.2 * k, 'xXyYzZ');
  for (const s of [-1, 1]) mb.cbox(s * 2.8 * k, -1.2 * k, 0, 0.8 * k, 3.0 * k, 1.8 * k, 'xXYzZ');
  mb.push()
    .translate(0, 1.0 * k, 0)
    .rotateX(-elev)
    .scale(k);
  const cz = (z, r, h, seg, o) =>
    mb
      .push()
      .translate(0, 0, z)
      .rotateX(PI / 2)
      .cyl(0, 0, 0, r, h, seg, o)
      .pop();
  mb.use(0xf2f5f7, M.METAL_PANEL);
  cz(-2.6, 2.1, 1.9, 24, { capBottom: true });
  mb.use(RED, M.PLAIN);
  cz(-0.7, 2.25, 0.35, 24, { capBottom: true });
  mb.use(0xcfe4f2, M.GLASS);
  cz(-0.36, 1.75, 0.04, 24);
  mb.use(0xe9eef2, M.PLAIN);
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8,
      b = a + ((i % 2 ? 1 : -1) * TAU) / 16;
    bar(mb, [Math.cos(a) * 1.95, Math.sin(a) * 1.95, -0.4], [Math.cos(b) * 1.9, Math.sin(b) * 1.9, 6.2], 0.15);
  }
  const R = [];
  for (let i = 0; i <= 20; i++) R.push([Math.cos((i * TAU) / 20) * 1.95, Math.sin((i * TAU) / 20) * 1.95, 6.2]);
  mb.use(RED, M.PLAIN).tube(R, 0.2, 6);
  mb.use(0x6f8194, M.PLAIN);
  cz(5.8, 0.5, 0.9, 12, { capBottom: true });
  for (let i = 0; i < 4; i++) {
    const a = (i * TAU) / 4 + 0.4;
    bar(mb, [Math.cos(a) * 0.4, Math.sin(a) * 0.4, 6.2], [Math.cos(a) * 1.85, Math.sin(a) * 1.85, 6.2], 0.06, 0.3);
  }
  mb.use(0xf2f5f7, M.PLAIN);
  cz(-3.4, 0.45, 0.8, 10, { capBottom: true });
  mb.pop();
}
function mainDome(mb, lod) {
  mb.push().translate(24, 0, -11);
  const n = lod ? 14 : 48;
  // ring building with offices and the exhibition room, terrace on its roof
  mb.use(0xbdb8ad, M.TATAMI_STONE);
  lathe(
    mb,
    [
      [15.2, 0],
      [14.9, 1.1],
    ],
    n,
  );
  drumWalls(mb, 14.6, 1.1, 5.2, M.WIN_RIBBON, 2.4, 4.1, WALL, lod ? 14 : 24);
  mb.use(0xe9e2d2, M.CONCRETE);
  lathe(
    mb,
    [
      [14.7, 5.2],
      [15.3, 5.2],
      [15.3, 5.75],
      [15.0, 5.75],
      [15.0, 5.4],
      [10.2, 5.4],
    ],
    n,
  );
  // drum: pilasters, high windows, ventilation louvres below the rail
  mb.use(WALL, M.PLASTER).cyl(0, 5.4, 0, 10.3, 13.2, n, { cap: false });
  if (!lod) {
    for (let i = 0; i < 16; i++) {
      const a = (i * TAU) / 16;
      mb.push().rotateY(a);
      mb.use(0xe6dfd0, M.CONCRETE).box(-0.45, 5.4, 10.1, 0.45, 17.2, 10.75, 'xXYZ');
      mb.pop();
      mb.push().rotateY(a + TAU / 32);
      mb.facade(-0.9, 10.36, 0.9, 10.36, 7.2, 10.6, M.CURTAIN_WARM, 0.9, 1.7, GLASS);
      mb.use(0xd9d2c3, M.CONCRETE)
        .box(-1.1, 6.95, 10.1, 1.1, 7.2, 10.6, 'xXyYZ')
        .box(-1.1, 10.6, 10.1, 1.1, 10.85, 10.6, 'xXyYZ');
      mb.use(0xb9c6d0, M.LOUVER).box(-1.0, 12.2, 10.1, 1.0, 13.4, 10.5, 'xXyYZ');
      mb.pop();
    }
    mb.use(BLUE, M.PLAIN);
    lathe(
      mb,
      [
        [10.3, 17.2],
        [10.55, 17.2],
        [10.55, 17.5],
        [10.3, 17.5],
      ],
      n,
    );
    for (let i = 0; i < 24; i++) {
      const a = (i * TAU) / 24;
      mb.push().rotateY(a).use(0x6f8194, M.PLAIN).cbox(0, 18.35, 10.75, 0.5, 0.42, 0.5, 'xXyzZ').pop();
    } // bogies that carry the dome
  } else
    for (let i = 0; i < 16; i++) {
      mb.push().rotateY((i * TAU) / 16);
      mb.use(0xe6dfd0, M.CONCRETE).box(-0.45, 5.4, 10.0, 0.45, 15.4, 10.75, 'xXZ');
      mb.rotateY(TAU / 32).facade(-0.95, 10.5, 0.95, 10.5, 7.2, 10.8, M.CURTAIN_WARM, 0.95, 1.8, GLASS);
      mb.use(0xb9c6d0, M.LOUVER).quad([-1, 12.2, 10.5], [1, 12.2, 10.5], [1, 13.4, 10.5], [-1, 13.4, 10.5]);
      mb.pop();
    }
  balcony(mb, 10.3, 15.6, 1.5, lod);
  mb.use(0xdfe5e9, M.METAL_PANEL);
  lathe(
    mb,
    [
      [10.3, 18.0],
      [11.2, 18.0],
      [11.2, 18.6],
      [10.3, 18.6],
    ],
    n,
  );
  mb.push().translate(0, 19, 0).rotateY(0.55);
  slitDome(mb, 11.4, 0.16, lod);
  if (!lod) reflector(mb, 1.0, 0.95);
  mb.use(STEEL, M.PLAIN).cyl(0, 11.2, -3.4, 0.06, 2.6, 5, { r1: 0.02 });
  mb.pop();
  if (!lod) {
    // curved outside stair from the roof terrace to the balcony
    const T = 34,
      S = (u) => 1.2 + u * 2.1,
      Y = (u) => 5.4 + u * 10.05;
    mb.use(0xcfd8df, M.METAL_PANEL);
    for (let i = 0; i < T; i++) {
      const a = S(i / T),
        b = S((i + 1) / T),
        y = Y((i + 1) / T),
        p = (r, q) => [Math.cos(q) * r, y, Math.sin(q) * r];
      const A = p(11.0, a),
        B = p(12.1, a),
        C = p(12.1, b),
        D = p(11.0, b),
        d = (q) => [q[0], y - 0.12, q[2]];
      mb.quad(A, D, C, B).quad(d(A), d(B), d(C), d(D)).quad(d(B), B, C, d(C)).quad(d(A), A, B, d(B));
    }
    const R = [];
    for (let i = 0; i <= 14; i++) R.push([Math.cos(S(i / 14)) * 12.05, Y(i / 14), Math.sin(S(i / 14)) * 12.05]);
    rail(mb, R, { step: 9, hex: 0x8fa3b5, bars: 1 });
    const G = [];
    for (let i = 0; i <= 30; i++) {
      const a = (i * TAU) / 30;
      G.push([Math.cos(a) * 14.8, 5.75, Math.sin(a) * 14.8]);
    }
    rail(mb, G, { h: 0.8, step: 9, hex: 0x8fa3b5 });
    // entrance towards the forecourt
    mb.push().rotateY(-0.35).translate(0, 0, 14.5);
    mb.use(WARM, M.STONE).box(-4.2, 0, -1.5, 4.2, 5.9, 2.2, 'xXYZ');
    mb.use(0xf6f1e6, M.STONE).box(-4.6, 5.9, -1.2, 4.6, 6.3, 3.4, 'xXyYzZ');
    mb.use(0x5e86a8, M.GLASS).box(-1.6, 1.1, 2.2, 1.6, 4.0, 2.26, 'xXYZ');
    mb.use(WOOD, M.WOOD)
      .box(-2.0, 1.1, 2.2, -1.6, 4.3, 2.6, 'xXYZ')
      .box(1.6, 1.1, 2.2, 2.0, 4.3, 2.6, 'xXYZ')
      .box(-1.6, 4.0, 2.2, 1.6, 4.3, 2.6, 'yYZ')
      .box(-0.06, 1.1, 2.26, 0.06, 4.0, 2.4, 'xXZ');
    mb.use(0xe0b85c, M.PLAIN)
      .push()
      .translate(0, 5.05, 2.2)
      .rotateX(PI / 2)
      .cyl(0, 0, 0, 0.48, 0.12, 20)
      .pop();
    mb.use(PAVE, M.STONE).box(-4.2, 0, 2.2, 4.2, 1.1, 4.4, 'xXY');
    steps(mb, 0, 0, 4.4, 8.4, 1.1, 7, 0.36, 0xe4dfd3);
    for (const s of [-1, 1]) lamp(mb, s * 3.9, 1.1, 3.8, 3.0, 'globe');
    mb.pop();
  }
  mb.pop();
}
function smallDome(mb, x, z, r, h, az, lod, { hex = SILVER, wall = WALL, k = 0, rim = BLUE } = {}) {
  mb.push().translate(x, 0, z);
  const n = lod ? 10 : 28,
    y0 = 0;
  mb.use(STONE, M.TATAMI_STONE);
  lathe(
    mb,
    [
      [r + 0.5, y0],
      [r + 0.4, 0.8],
      [r - 0.1, 0.8],
    ],
    n,
  );
  mb.use(wall, M.PLASTER).cyl(0, 0.8, 0, r - 0.1, h - 0.8, n, { cap: false });
  mb.use(rim, M.PLAIN);
  lathe(
    mb,
    [
      [r - 0.1, h - 0.7],
      [r + 0.25, h - 0.7],
      [r + 0.25, h - 0.3],
      [r - 0.1, h - 0.3],
    ],
    n,
  );
  mb.push().translate(0, h, 0).rotateY(az);
  slitDome(mb, r, 0.24, lod, { hex });
  if (!lod && r > 3) reflector(mb, r / 11, 0.9);
  else if (!lod) {
    mb.use(RED, M.PLAIN);
    mb.push()
      .translate(0, 0.4, 0)
      .rotateX(-0.9)
      .translate(0, 0, -1)
      .rotateX(PI / 2)
      .cyl(0, 0, 0, 0.32, 2.8, 12, { capBottom: true })
      .pop();
  }
  mb.pop();
  if (!lod) {
    const b = 0.7 + k;
    mb.push()
      .rotateY(b)
      .translate(0, 0, r - 0.2);
    mb.use(WOOD, M.WOOD).box(-0.55, 0.8, 0, 0.55, 2.9, 0.22, 'xXYZ');
    mb.use(PAVE, M.STONE).box(-1.1, 0, 0, 1.1, 0.74, 1.5, 'xXY');
    steps(mb, 0, 0, 1.5, 2.2, 0.74, 5, 0.32, 0xe4dfd3);
    mb.use(0xffedc4, M.EMISSIVE, 60).cbox(0.85, 2.4, 0.16, 0.2, 0.3, 0.2, 'xXyYZ');
    mb.pop();
    for (let i = 0; i < 3; i++) {
      mb.push()
        .rotateY(b + 1.5 + i * 1.5)
        .translate(0, 0, r - 0.1);
      const y = h * 0.45;
      mb.facade(-0.45, 0.06, 0.45, 0.06, y, y + 1.1, M.CURTAIN_WARM, 0.9, 1.1, GLASS);
      mb.use(0xe6dfd0, M.CONCRETE)
        .box(-0.6, y - 0.16, -0.1, 0.6, y, 0.2, 'xXyYZ')
        .box(-0.6, y + 1.1, -0.1, 0.6, y + 1.24, 0.2, 'xXyYZ');
      mb.pop();
    }
  }
  mb.pop();
}
function solarTower(mb, lod) {
  mb.push().translate(-38, 0, -20);
  const n = lod ? 12 : 36;
  // sculpted shaft: flared foot, waist, flared head. Inside the light path drops to a spectrograph below ground.
  const prof = [
    [6.4, 0],
    [5.2, 1.4],
    [4.4, 3.4],
    [3.8, 6.2],
    [3.4, 10],
    [3.15, 14],
    [3.1, 17.5],
    [3.4, 19.6],
    [4.2, 21.2],
    [4.3, 21.8],
  ];
  mb.use(0xf7f3ea, M.PLASTER);
  lathe(mb, prof, n, lod ? 1 : 2);
  mb.use(0xdfe5e9, M.PAVING).cyl(0, 21.6, 0, 4.1, 0.2, n);
  if (lod)
    for (const g of [0.2, 0.2 + PI * 0.66, 0.2 - PI * 0.66])
      for (const [y, r] of [
        [4, 4.1],
        [7.3, 3.7],
        [10.6, 3.42],
        [13.9, 3.24],
        [17.2, 3.3],
      ]) {
        mb.push().rotateY(g);
        mb.use(0x9cc3e0, M.GLASS).quad(
          [-0.8, y + 0.1, r + 0.25],
          [0.8, y + 0.1, r + 0.25],
          [0.8, y + 2, r + 0.25],
          [-0.8, y + 2, r + 0.25],
        );
        mb.pop();
      }
  if (!lod) {
    const P = [];
    for (let i = 0; i <= 18; i++) {
      const a = (i * TAU) / 18;
      P.push([Math.cos(a) * 4.12, 21.8, Math.sin(a) * 4.12]);
    }
    rail(mb, P, { step: 9, hex: 0x8fa3b5, bars: 2 });
    // window strip set in deep wavy hoods, front and back
    for (const ang of [0.2, 0.2 + PI * 0.66, 0.2 - PI * 0.66])
      for (let i = 0; i < 5; i++) {
        const y = 4 + i * 3.3,
          q = Math.min(
            prof.length - 2,
            prof.findIndex((p, k) => prof[k + 1][1] > y + 1.2),
          ),
          t = (y + 1.2 - prof[q][1]) / (prof[q + 1][1] - prof[q][1]),
          r = prof[q][0] + (prof[q + 1][0] - prof[q][0]) * t;
        mb.push()
          .rotateY(ang)
          .translate(0, 0, r - 0.35);
        mb.use(0xeae3d5, M.PLASTER)
          .box(-1.05, y - 0.2, 0, 1.05, y + 0.1, 0.95, 'xXyYZ')
          .box(-1.05, y + 2.0, 0, 1.05, y + 2.3, 0.95, 'xXyYZ')
          .box(-1.05, y + 0.1, 0, -0.8, y + 2.0, 0.8, 'xXZ')
          .box(0.8, y + 0.1, 0, 1.05, y + 2.0, 0.8, 'xXZ');
        mb.facade(-0.8, 0.6, 0.8, 0.6, y + 0.1, y + 2.0, M.CURTAIN_WARM, 0.8, 1.9, GLASS);
        mb.pop();
      }
  }
  mb.use(0xf3efe5, M.PLASTER).cyl(0, 21.8, 0, 2.3, 1.7, n, { cap: false });
  mb.push().translate(0, 23.6, 0).rotateY(0.2);
  slitDome(mb, 2.5, 0.4, lod, { hex: 0x7fb8a8, trim: 0x6a8f86 });
  if (!lod) {
    mb.use(0xcfe4f2, M.GLASS).push().translate(0, 0.6, 0.3).rotateX(-0.8).cbox(0, 0, 0, 1.5, 1.5, 0.12, 'xXyYzZ').pop();
    mb.use(0x6f8194, M.PLAIN).cbox(0, -0.4, 0, 0.4, 0.9, 0.4, 'xXzZ');
  }
  mb.pop();
  // spectrograph hall: long low vault under turf, with skylight
  mb.push().translate(0, 0, 4);
  const L = 19;
  mb.use(0xe9e2d2, M.PLASTER);
  const S = lod ? 5 : 14,
    H = (x) => 3.7 * Math.sqrt(Math.max(0, 1 - (x / 5) ** 2));
  for (let i = 0; i < S; i++) {
    const a = PI * (1 - i / S),
      b = PI * (1 - (i + 1) / S),
      x0 = Math.cos(a) * 5,
      x1 = Math.cos(b) * 5,
      y0 = H(x0),
      y1 = H(x1);
    mb.use(0x9ccb78, M.GRASS).quad([x0, y0, L], [x1, y1, L], [x1, y1, 0], [x0, y0, 0]);
    mb.use(WARM, M.STONE).quad([x0, 0, L], [x1, 0, L], [x1, y1, L], [x0, y0, L]);
  }
  if (!lod) {
    mb.use(0xf4efe4, M.STONE);
    const A = [];
    for (let i = 0; i <= 14; i++) {
      const a = PI * (1 - i / 14);
      A.push([Math.cos(a) * 5.05, H(Math.cos(a) * 5) + 0.02, L + 0.05]);
    }
    mb.tube(A, 0.28, 6);
    mb.use(WOOD, M.WOOD).box(-1.1, 0, L, 1.1, 2.5, L + 0.12, 'xXYZ');
    mb.facade(-3.4, L + 0.05, -1.6, L + 0.05, 0.8, 2.2, M.CURTAIN_WARM, 0.9, 1.4, GLASS);
    mb.facade(1.6, L + 0.05, 3.4, L + 0.05, 0.8, 2.2, M.CURTAIN_WARM, 0.9, 1.4, GLASS);
    mb.use(0xe9e2d2, M.CONCRETE).box(-0.9, 3.4, 4.5, 0.9, 4.1, 15, 'xXzZ');
    mb.use(0xa9d8f0, M.GLASS_ROOF).box(-0.9, 3.4, 4.5, 0.9, 4.1, 15, 'Y');
  }
  mb.pop();
  mb.pop();
}
function dish(mb, x, z, lod) {
  mb.push().translate(x, 0, z);
  const n = lod ? 10 : 32,
    R = 4.6;
  mb.use(0xd5d2c8, M.CONCRETE).cyl(0, 0, 0, 3, 0.5, n);
  mb.use(SILVER, M.METAL_PANEL).cyl(0, 0.5, 0, 1.5, 3.6, lod ? 8 : 16, { r1: 1.1 });
  mb.use(0xc9d3db, M.METAL_PANEL).cbox(0, 4.1, 0, 2.6, 1.7, 1.8);
  mb.translate(0, 5.6, 0).rotateY(-0.7).rotateX(-0.75);
  const D = (r) => 0.6 + (r * r) / 9;
  mb.use(0xf7f9fa, M.PLAIN);
  patch(
    mb,
    (u, v) => {
      const a = u * TAU,
        r = 0.02 + R * v;
      return [Math.cos(a) * r, Math.sin(a) * r, D(r)];
    },
    n,
    lod ? 2 : 6,
  );
  mb.use(0xd5dee5, M.METAL_PANEL);
  patch(
    mb,
    (u, v) => {
      const a = u * TAU,
        r = 0.02 + R * v;
      return [Math.cos(a) * r, Math.sin(a) * r, D(r) - 0.12];
    },
    n,
    lod ? 2 : 6,
    { flip: true },
  );
  mb.use(RED, M.PLAIN);
  const T = [];
  for (let i = 0; i <= n; i++) T.push([Math.cos((i * TAU) / n) * R, Math.sin((i * TAU) / n) * R, D(R) - 0.06]);
  mb.tube(T, 0.1, 4);
  if (!lod) {
    mb.use(0xb7c4ce, M.PLAIN);
    for (let i = 0; i < 12; i++) {
      const a = (i * TAU) / 12;
      bar(
        mb,
        [Math.cos(a) * 0.9, Math.sin(a) * 0.9, -0.2],
        [Math.cos(a) * 3.6, Math.sin(a) * 3.6, D(3.6) - 0.22],
        0.09,
      );
    }
    for (let i = 0; i < 3; i++) {
      const a = (i * TAU) / 3 + 0.5;
      bar(mb, [Math.cos(a) * 3.2, Math.sin(a) * 3.2, D(3.2)], [Math.cos(a) * 0.2, Math.sin(a) * 0.2, 4.9], 0.09);
    }
    mb.use(0x6f8194, M.PLAIN).cbox(0, -0.35, 4.7, 0.6, 0.7, 0.8, 'xXyYzZ');
  }
  mb.pop();
}
function dormitory(mb, lod, rng) {
  // 3 storeys, 32 x 11, every room looks south over the valley
  mb.push().translate(-19, 0, 21);
  const W = 16,
    D = 5.5,
    fh = 3.1,
    H = 0.6 + 3 * fh;
  mb.use(0xb9b3a7, M.TATAMI_STONE).box(-W - 0.2, 0, -D - 0.2, W + 0.2, 0.6, D + 0.2, 'xXYzZ');
  mb.facadeBox(-W, -D, W, D, 0.6, H, { b: M.WIN_SMALL, l: M.WIN_SMALL, r: M.WIN_SMALL, f: M.WIN_DOUBLE }, 4, fh, WALL);
  mb.use(0x6f7f92, M.ROOF_METAL).gable(-W, -D, W, D, H, 3.0, {
    axis: 'x',
    over: 0.9,
    th: 0.3,
    gableHex: 0xc99a66,
    gableMat: M.WOOD,
  });
  if (lod) {
    mb.use(0xc99a66, M.WOOD);
    for (let i = 0; i <= 8; i++) {
      const x = -W + i * 4 + (i ? 0 : 0.12) - (i === 8 ? 0.12 : 0);
      mb.box(x - 0.12, 0.6, D, x + 0.12, H, D + 1.2, 'xXZ');
    }
    for (const f of [1, 2]) mb.use(0xd3ae82, M.WOOD).box(-W, 0.4 + f * fh, D + 0.1, W, 1.6 + f * fh, D + 1.35, 'yYZ');
    mb.use(0xb98a5e, M.WOOD).box(-W, 0, D + 0.3, W * 0.35, 0.5, D + 4, 'xXYZ');
    mb.pop();
    return;
  }
  mb.use(0xc99a66, M.WOOD)
    .box(-W - 0.14, 0.6, D - 0.001, -W, H, D + 1.4, 'xXZ')
    .box(W, 0.6, D - 0.001, W + 0.14, H, D + 1.4, 'xXzZ');
  for (let f = 0; f < 3; f++) {
    const y = 0.6 + f * fh;
    if (f) mb.use(0xe9e2d2, M.CONCRETE).box(-W, y - 0.2, D, W, y, D + 1.35, 'yYZ');
    for (let i = 0; i < 8; i++) {
      const x = -W + i * 4;
      if (i) mb.use(0xc99a66, M.WOOD).box(x - 0.07, y, D, x + 0.07, y + fh - 0.2, D + 1.2, 'xXZ');
      if (f) {
        mb.use(0xa9764a, M.WOOD).box(x + 0.12, y + 0.95, D + 1.2, x + 3.88, y + 1.05, D + 1.32, 'xXyYzZ');
        mb.use(0xd3ae82, M.WOOD).box(x + 0.3, y + 0.12, D + 1.23, x + 3.7, y + 0.8, D + 1.29, 'xXyYzZ');
      }
      const q = rng.i(0, 5);
      if (f && q < 3)
        mb.use([0xf7f4ee, 0x8fbfe0, 0xf2b8a0][q], M.PLAIN).box(
          x + 0.7,
          y + 0.35,
          D + 1.33,
          x + 2.1,
          y + 1.12,
          D + 1.42,
          'xXyYZz',
        );
      else if (q === 4) mb.use(0xe8ecee, M.METAL_PANEL).cbox(x + 3.2, y, D + 0.45, 0.8, 0.6, 0.35);
    }
  }
  // ground floor lounge with a deck, porch, snow guards, chimney, solar panels
  mb.use(0xb98a5e, M.WOOD).box(-W, 0, D + 0.2, W * 0.35, 0.5, D + 4, 'xXYZ');
  for (const x of [-13, -8, -3, 2]) bench(mb, x, 0.5, D + 3.2, 0);
  rail(
    mb,
    [
      [-W + 0.1, 0.5, D + 3.9],
      [W * 0.35 - 0.1, 0.5, D + 3.9],
    ],
    { hex: 0xa9764a, step: 1.8 },
  );
  mb.use(0xc8705a, M.BRICK).cbox(9, H + 1.2, -2.4, 1.3, 3.4, 1.0);
  mb.use(0xd9d2c3, M.CONCRETE).cbox(9, H + 4.6, -2.4, 1.6, 0.2, 1.3, 'xXyYzZ');
  const sl = Math.atan2(3.0, D);
  for (let i = 0; i < 6; i++) {
    mb.push()
      .translate(-13 + i * 3.2, H + 1.75, D * 0.5)
      .rotateX(sl);
    mb.use(0x47719f, M.SOLAR).box(-1.4, 0.18, -1.7, 1.4, 0.3, 1.7, 'xXYzZ');
    mb.pop();
  }
  mb.push().translate(12.5, 0, D);
  mb.use(0xb9b3a7, M.STONE).box(-2, 0, 0.2, 2, 0.5, 3, 'xXY');
  steps(mb, 0, 0, 3, 4, 0.5, 3, 0.35, 0xe4dfd3);
  mb.use(0x6f7f92, M.ROOF_METAL).gable(-2.4, 1.4, 2.4, 3.4, 3.3, 1.1, {
    axis: 'z',
    over: 0.3,
    gableHex: 0xc99a66,
    gableMat: M.WOOD,
  });
  for (const s of [-2, 2]) mb.use(0xa9764a, M.WOOD).cbox(s, 0.5, 3.0, 0.22, 2.8, 0.22, 'xXzZ');
  mb.use(WOOD, M.WOOD).box(-0.7, 0.5, 0.03, 0.7, 2.7, 0.14, 'xXYZ');
  mb.pop();
  mb.pop();
}
function surveyHut(mb, x, z, lod) {
  // the roof rolls away on rails, two camera telescopes look out
  mb.push().translate(x, 0, z);
  mb.use(STONE, M.CONCRETE).box(-3.6, 0, -3, 3.6, 0.3, 3);
  mb.use(0xd98b66, M.WOOD);
  for (const [x0, z0, x1, z1] of [
    [-3.4, 2.6, 3.4, 2.8],
    [-3.4, -2.8, 3.4, -2.6],
    [-3.4, -2.6, -3.2, 2.6],
    [3.2, -2.6, 3.4, 2.6],
  ])
    mb.box(x0, 0.3, z0, x1, 2.9, z1);
  mb.use(0x8d9aa6, M.CONCRETE).box(-3.2, 0.3, -2.6, 3.2, 0.4, 2.6, 'Y');
  mb.use(0x7d93a8, M.ROOF_METAL).gable(3.6, -2.8, 10.4, 2.8, 3.1, 1.0, {
    axis: 'x',
    over: 0.15,
    gableHex: 0xd98b66,
    gableMat: M.WOOD,
  });
  if (!lod) {
    mb.use(0x6f8194, M.PLAIN);
    for (const s of [-2.7, 2.7]) {
      mb.box(-3.4, 2.92, s - 0.07, 10.4, 3.04, s + 0.07, 'xXyYzZ');
      for (const q of [6.8, 10.2]) mb.cbox(q, 0, s, 0.18, 2.92, 0.18, 'xXzZ');
    }
    for (const q of [-1.6, 1.5]) {
      mb.use(0xe9eef2, M.PLAIN).cyl(q, 0.4, 0, 0.25, 1.6, 10);
      mb.push()
        .translate(q, 2.3, 0)
        .rotateY(0.6)
        .rotateX(-0.9)
        .translate(0, 0, -0.7)
        .rotateX(PI / 2);
      mb.use(q < 0 ? BLUE : RED, M.PLAIN).cyl(0, 0, 0, 0.36, 1.9, 14, { capBottom: true });
      mb.pop();
    }
  }
  mb.pop();
}
/** Solid volumes for walk mode, in pad coordinates. */
function walkMap(out) {
  for (const [x, z, w, d, y1, yaw = 0] of [
    [24, -11, 26, 26, 30, 0.4],
    [-19, 21, 32, 11, 12],
    [-9, -25, 8, 8, 13],
    [49, -20, 6.4, 6.4, 9],
    [51, -3, 4.6, 4.6, 7],
    [53, 7.6, 4, 4, 6],
    [-38, -20, 9, 9, 24],
    [-38, -6, 9, 20, 3.7],
    [44.6, 14.8, 7, 5.8, 3],
    [-50, 9, 3, 3, 8],
    [-6.5, -11.2, 32, 2.8, 3.4],
    [47.5, -34, 5.4, 4.6, 3.3],
    [55, -33, 4.4, 4.4, 4.2],
  ])
    out.block({ x, z, yaw, w, d, y0: 0, y1 });
}
function site(mb, lod, rng, out) {
  // paved areas (none overlap): entrance road with turning circle, courtyard, terraces
  const slab = (poly, h, hex, mat) => mb.use(hex, mat).prism(poly, 0, h),
    n = lod ? 1 : 5;
  slab(
    [
      [6.5, 40],
      [6.5, 21],
      [8, 19],
      [55, 19],
      [57, 21],
      [57, 36.6],
      [55, 38.6],
      [16, 38.6],
      [14.2, 40],
    ],
    0.06,
    0xa3a9b2,
    M.ASPHALT,
  );
  slab(
    [
      [7.5, 18.6],
      [7.5, 5.5],
      [10.4, 3.2],
      [13.8, 5.6],
      [17.6, 6.6],
      [21.5, 7],
      [29.5, 6.8],
      [30, 18.6],
    ],
    0.12,
    0xe6dfcf,
    M.PAVING,
  ); // forecourt of the main dome
  slab(rrect(-28, -14, 7, 9, 3, n), 0.12, PAVE, M.PAVING);
  slab(rrect(-58, 24, -39.5, 38, 3, n), 0.3, 0xe2dccd, M.PAVING);
  // glazed corridor that links the domes in winter
  mb.facadeBox(
    -22.5,
    -12.6,
    9.5,
    -9.8,
    0.12,
    3.1,
    { f: M.STORE_GLASS, b: M.STORE_GLASS, l: M.STORE_GLASS },
    2,
    3,
    0xe9d9bd,
  );
  mb.use(0x6f7f92, M.ROOF_METAL).box(-22.9, 3.1, -13, 9.4, 3.4, -9.4, 'xyYzZ');
  mb.use(0x8aa3b5, M.METAL_PANEL).cyl(55, 0, -33, 2.4, 4.2, lod ? 8 : 24);
  mb.use(0xe6e0d2, M.PLASTER).cbox(47.5, 0, -34, 5.4, 3, 4.6);
  mb.use(0x6f7f92, M.ROOF_METAL).cbox(47.5, 3, -34, 6, 0.3, 5.2, 'xXyYzZ');
  const T = (x, z, h, k) => tree(out, x, 0, z, h, k, rng, lod);
  for (const [x, z, h, k] of [
    [-56, -34, 7, 'pine'],
    [-50, -30, 6, 'pine'],
    [-28, -34, 8, 'cedar'],
    [-22, -36, 7, 'pine'],
    [2, -36, 6.4, 'pine'],
    [8, -33, 8.5, 'cedar'],
    [38, -35, 7, 'pine'],
    [-57, 18, 6, 'pine'],
    [-34, 34, 5.6, 'pine'],
    [-2, 35, 6, 'sakura'],
    [2, 28, 5, 'sakura'],
    [57, 18, 6, 'pine'],
    [-56, -8, 6.4, 'pine'],
    [-27, 8, 5, 'round_s'],
    [-33, 14, 5, 'round_s'],
  ])
    if (!lod || h > 6) T(x, z, h, k);
  if (lod) return;
  mb.use(0xf8f8f4, M.PLAIN);
  for (let i = 0; i < 12; i++) mb.box(20 + i * 2.8, 0.06, 32.6, 20.12 + i * 2.8, 0.09, 37.6, 'xXYzZ');
  for (let i = 0; i < 5; i++) mb.box(18 + i * 6, 0.06, 28.4, 21 + i * 6, 0.09, 28.55, 'xXYzZ');
  [
    ['car_wagon', 0],
    ['car_kei', 2],
    ['car_suv', 3],
    ['van_delivery', 7],
    ['car_compact', 9],
  ].forEach(([id, i]) => out.inst(id, 21.46 + i * 2.8, 0.06, 35.1, i % 2 ? 0 : PI, 1, i * 3 + 2));
  out.inst('bus_city', 42, 0.06, 21.6, PI / 2, 1, 4);
  for (const [x, z] of [
    [14, 15],
    [28, 15],
  ])
    planterBox(mb, x, 0.12, z, 5, 0, rng, 0, 1.1);
  for (const x of [14, 28]) bench(mb, x, 0.12, 13.3, PI);
  letters(mb, 'SEIKAI', 23, 0.12, 11.4, 1.1, 0.3, RED);
  mb.use(0xd2cdbf, M.STONE);
  const way = (pts) => {
    for (let k = 1; k < pts.length; k++) {
      const [a, b] = [pts[k - 1], pts[k]],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]),
        m = Math.round(L / 1.05);
      for (let i = 0; i < m; i++) {
        const t = (i + 0.5) / m;
        mb.push()
          .translate(a[0] + (b[0] - a[0]) * t, 0, a[1] + (b[1] - a[1]) * t)
          .rotateY(Math.atan2(b[0] - a[0], b[1] - a[1]) + rng.f(-0.12, 0.12))
          .cbox(0, 0, 0, rng.f(1.2, 1.5), 0.07, 0.78)
          .pop();
      }
    }
  };
  way([
    [33, 18.4],
    [37, 11],
    [41, 5],
    [45.5, -2],
    [45, -8],
    [47, -13],
  ]);
  way([
    [-29, 1],
    [-35, 6],
  ]);
  way([
    [-39, 9.6],
    [-42, 14],
    [-46, 23.4],
  ]);
  way([
    [-3, 14],
    [-3, 9.6],
  ]);
  way([
    [-7, -14.6],
    [-6.4, -17.4],
  ]);
  way([
    [4, 31],
    [-2, 30.6],
  ]);
  // natural stone rim wall with a railing, open at the road
  const R = (a, b) => rail(mb, [a, b], { kerb: 0.5, kerbHex: 0xbdb8ad, step: 2.2, hex: 0x8fa3b5, bars: 2 });
  R([-59.7, 0, -39.7], [59.7, 0, -39.7]);
  R([-59.7, 0, 39.7], [5, 0, 39.7]);
  R([15, 0, 39.7], [59.7, 0, 39.7]);
  R([-59.7, 0, -39.4], [-59.7, 0, 39.4]);
  R([59.7, 0, -39.4], [59.7, 0, 39.4]);
  for (const x of [5, 15]) {
    mb.use(0xbdb8ad, M.TATAMI_STONE).cbox(x, 0, 38.6, 1.1, 1.8, 1.1);
    mb.use(0xe2dccd, M.STONE).cbox(x, 1.8, 38.6, 1.35, 0.2, 1.35, 'xXyYzZ');
  }
  mb.use(0xe2dccd, M.STONE).box(-9, 0, 36.4, 3.2, 0.7, 37.4);
  letters(mb, 'SOGAKU', -2.9, 0.7, 36.9, 1.2, 0.3, BLUE);
  // lookout: compass table, coin telescopes, benches
  mb.push().translate(-49, 0.3, 31);
  mb.use(STONE, M.STONE).cyl(0, 0, 0, 0.9, 0.95, 16, { r1: 0.7 });
  mb.use(0xd9b069, M.PLAIN).cyl(0, 0.95, 0, 1.0, 0.1, 24, { capBottom: true });
  mb.use(0xcfc6b4, M.PAVING);
  for (let i = 0; i < 8; i++) {
    mb.push()
      .rotateY((i * TAU) / 8)
      .box(-0.12, 0, 2, 0.12, 0.03, i % 2 ? 4 : 5.6, 'xXYzZ')
      .pop();
  }
  mb.pop();
  for (const [x, a] of [
    [-55, -0.3],
    [-49, 0],
    [-43, 0.3],
  ]) {
    mb.push().translate(x, 0.3, 37).rotateY(a);
    mb.use(0x7d8fa0, M.PLAIN)
      .cyl(0, 0, 0, 0.18, 0.3, 8)
      .cyl(0, 0.3, 0, 0.08, 0.95, 6, { cap: false })
      .cbox(0, 1.25, 0, 0.5, 0.32, 0.6, 'xXyYzZ');
    mb.use(BLUE, M.PLAIN);
    for (const s of [-0.13, 0.13])
      mb.push()
        .translate(s, 1.42, 0.3)
        .rotateX(PI / 2)
        .cyl(0, 0, 0, 0.1, 0.25, 8)
        .pop();
    mb.pop();
  }
  for (const [x, y, z, a] of [
    [-56.5, 0.3, 30, PI / 2],
    [-49, 0.3, 26, 0],
    [-14, 0.12, 8, PI],
    [-6, 0.12, 8, PI],
    [4, 0.12, -4, -PI / 2],
  ])
    bench(mb, x, y, z, a);
  bin(mb, -41, 0.3, 26);
  bin(mb, 5.8, 0.12, 5);
  // courtyard: sundial, planters, board. Lamps are low and warm so that the sky stays dark
  mb.push().translate(-12, 0.12, -1);
  mb.use(0xe2dccd, M.STONE).cyl(0, 0, 0, 3.2, 0.25, 32);
  mb.use(BLUE, M.PLAIN);
  for (let i = 0; i < 12; i++)
    mb.push()
      .rotateY((i * TAU) / 12)
      .cbox(0, 0.25, 2.7, 0.18, 0.06, 0.6)
      .pop();
  mb.use(0xd9b069, M.PLAIN);
  bar(mb, [0, 0.25, 1.2], [0, 2.6, -1.8], 0.16, 0.3);
  mb.pop();
  for (const [x, z] of [
    [-24, 6],
    [-24, -6],
    [1, 7],
  ])
    planterBox(mb, x, 0.12, z, 4, x < 0 ? PI / 2 : 0, rng, 0, 1.1);
  infoBoard(mb, 5, 0.12, 3, 0.4, 5);
  infoBoard(mb, -40.6, 0.3, 33, -PI / 2, 2);
  for (const [x, y, z] of [
    [-26, 0.12, 9.5],
    [-26, 0.12, -9],
    [5.6, 0.12, 7.4],
    [5, 0, 26],
    [31, 0, 17.6],
    [40, 0, 17.6],
    [57.8, 0, 26],
    [-39, 0.3, 37],
    [-57.4, 0.3, 24.8],
    [-33.5, 0, 12],
  ]) {
    mb.use(0x6b7c8c, M.PLAIN).cyl(x, y, z, 0.11, 0.8, 8);
    mb.use(0xff9a6a, M.EMISSIVE, 60).cyl(x, y + 0.8, z, 0.09, 0.14, 8);
    mb.use(0x6b7c8c, M.PLAIN).cyl(x, y + 0.94, z, 0.16, 0.06, 8, { capBottom: true });
  }
  // weather mast, all-sky camera, rocks, meadow shrubs
  mb.push().translate(-54, 0, -20);
  mb.use(0xd5d2c8, M.CONCRETE).cbox(0, 0, 0, 1.6, 0.3, 1.6);
  for (let i = 0; i < 3; i++) {
    const a = (i * TAU) / 3;
    mb.use(RED, M.PLAIN).cyl(Math.cos(a) * 0.45, 0.3, Math.sin(a) * 0.45, 0.05, 11, 5);
    for (let k = 0; k < 10; k++) {
      const b = a + TAU / 3,
        y = 0.5 + k * 1.05;
      mb.use(k % 2 ? 0xfafaf5 : RED, M.PLAIN);
      bar(mb, [Math.cos(a) * 0.45, y, Math.sin(a) * 0.45], [Math.cos(b) * 0.45, y + 1, Math.sin(b) * 0.45], 0.05);
    }
  }
  mb.use(0x6f8194, M.PLAIN)
    .cbox(0, 11.3, 0, 2.6, 0.08, 0.08, 'xXyYzZ')
    .cyl(-1.2, 11.38, 0, 0.14, 0.3, 8)
    .cyl(1.2, 11.38, 0, 0.05, 0.6, 5);
  mb.use(SILVER, M.PLAIN).sphere(0, 11.6, 0, 0.3, 10, 6);
  mb.pop();
  for (let i = 0; i < 40; i++) {
    const e = i % 4,
      t = rng.f(-1, 1),
      x = e < 2 ? t * 56 : (e === 2 ? -1 : 1) * rng.f(55, 58),
      z = e < 2 ? (e ? -1 : -1) * rng.f(35, 38.4) : t * 34,
      r = rng.f(0.3, 0.95);
    if (e === 2 && z > 20) continue;
    if (e === 3 && z > 18) continue;
    if (Math.hypot(x - 55, z + 33) < 4 || (Math.abs(x - 47.5) < 4 && z < -30)) continue;
    mb.use(rng.pick([0xb7bcc0, 0xa9b0b6, 0xc6c6c0]), M.STONE)
      .push()
      .translate(x, r * 0.15, z)
      .rotateY(rng.f(0, 6))
      .scale(1, 0.62, rng.f(0.7, 1.2))
      .sphere(0, 0, 0, r, 6, 4)
      .pop();
  }
  for (let i = 0; i < 46; i++) {
    const x = rng.f(-57, 57),
      z = rng.f(-38, 38);
    if (z > 12 && x > -38) continue;
    if (
      Math.hypot(x - 24, z + 11) < 18 ||
      Math.hypot(x + 38, z + 20) < 8 ||
      (Math.abs(x + 38) < 7 && z > -20 && z < 6) ||
      (x > -30 && x < 10 && z > -16) ||
      (x < -37 && z > 22) ||
      Math.hypot(x + 9, z + 25) < 7 ||
      Math.hypot(x - 49, z + 20) < 6 ||
      (x > 38 && z > -10) ||
      (x > 42 && z < -28) ||
      Math.hypot(x + 50, z - 10) < 5
    )
      continue;
    out.inst(i % 3 ? 'bush_a' : 'bush_b', x, 0, z, i, rng.f(0.6, 1), i);
  }
}
export default {
  build(mb, lod, rng, { out }) {
    mb.setSeed(63);
    mb.use(0xa6cf82, M.GRASS).box(-60, 0, -40, 60, 0, 40, 'Y');
    mb.use(0xb7b2a6, M.TATAMI_STONE).box(-60, -2, -40, 60, 0, 40, 'xXzZ');
    mainDome(mb, lod);
    smallDome(mb, -9, -25, 4.8, 8.2, -0.4, lod, { rim: RED });
    smallDome(mb, 49, -20, 3.7, 6, 0.9, lod);
    smallDome(mb, 51, -3, 2.7, 4.2, 0.2, lod, { hex: 0xf4e9d6, wall: WARM });
    smallDome(mb, 53, 7.6, 2.3, 3.6, -0.5, lod, { wall: 0xdfe8ee, rim: RED });
    solarTower(mb, lod);
    dish(mb, -50, 9, lod);
    dormitory(mb, lod, new Rng(5));
    surveyHut(mb, 44.6, 14.8, lod);
    site(mb, lod, rng, out);
    if (!lod) walkMap(out);
  },
};
