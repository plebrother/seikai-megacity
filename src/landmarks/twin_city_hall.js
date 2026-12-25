// 都厅双塔 (243 m): seat of the metropolitan government. Two granite towers on a common base, tied at two levels by beams that
// make the pair read as a gate (the upper one bows like the lintel of a torii). In front an oval court lies five metres below
// the civic terrace, with seating steps on the side of the towers and an arcade on the other; assembly hall with a copper
// dome to one side, citizens' library to the other, all linked by bridges. Local +z is the street front.
import { M } from '../../core/matids.js';
import { gardenTree, hedge } from '../../core/plantkit.js';
import {
  TAU,
  lerp,
  circle,
  rect,
  inset,
  side,
  ring,
  hoop,
  blade,
  stairs,
  rail,
  doors,
  mast,
  bollardLight,
  seat,
  bed,
  bush,
  leaf,
  pad,
  bigTree,
  letters,
  nameWall,
  beacon,
  rock,
  parasol,
  kiosk,
  totem,
  banner,
  strips,
} from './global_center.js';

const ST = 0xf1ede4,
  ST2 = 0xdfd8ca,
  GLA = 0x8dbce8,
  COP = 0x86c0ac,
  WH = 0xf4f1ea,
  T = 4.8; // granite, darker granite, glass, copper green; T terrace height
const TX = 41,
  TZ = -50,
  PL = [0, 22]; // tower centres at +-TX, TZ; court centre
const STAGES = [
  [52, 148, 20, 8.5],
  [148, 204, 16, 6.6],
];
/** Square with corner turrets standing 1.4 m proud of the middle bays. 5 points a side, turret wall = segments 0 and 4. */
function plan(a, t) {
  const S = [
      [-a, a],
      [-a + t, a],
      [-a + t, a - 1.4],
      [a - t, a - 1.4],
      [a - t, a],
    ],
    P = [];
  for (let k = 0; k < 4; k++)
    for (const [x, z] of S) P.push(k === 0 ? [x, z] : k === 1 ? [z, -x] : k === 2 ? [-x, -z] : [-z, x]);
  return P;
}
const oct = (r) => circle(r / Math.cos(Math.PI / 8), 8, 0, 0, Math.PI / 8);

function tower(mb, lod, rng, sx) {
  const L0 = lod === 0;
  mb.push().translate(sx * TX, 0, TZ);
  STAGES.forEach(([y0, y1, a, t], s) => {
    const P = plan(a, t),
      nf = (y1 - y0) / 4,
      u = sx > 0 ? 200 : 0,
      v = s * 40,
      f = (i) => i % 5;
    mb.setSeed(140);
    mb.color(ST);
    side(mb, P, y0, P, y1, { mat: M.WIN_PUNCHED, bay: 2.9, nf, u0: u, v0: v, skip: (i) => f(i) > 0 && f(i) < 4 });
    mb.color(L0 ? GLA : 0xb4cfec);
    side(mb, P, y0, P, y1, { mat: M.CURTAIN_BLUE, bay: 3.2, nf, u0: u + 100, v0: v, skip: (i) => f(i) !== 2 });
    mb.use(ST2, M.STONE);
    side(mb, P, y0, P, y1, { skip: (i) => f(i) !== 1 && f(i) !== 3 });
    // stone piers in the middle bays, stronger pair in the axis
    const c = a - t,
      n = L0 ? Math.round((2 * c) / 3.2) : 5;
    for (let k = 0; k < 4; k++) {
      mb.push().rotateY((k * Math.PI) / 2);
      mb.use(ST, M.STONE);
      for (let i = 1; i < n; i++)
        blade(
          mb,
          -c + (2 * c * i) / n,
          a - 1.4,
          y0,
          -c + (2 * c * i) / n,
          a - 1.4,
          y1 + 1.2,
          0,
          1,
          L0 ? 0.8 : 1.2,
          1.05,
          L0 ? 't' : '',
        );
      if (L0) {
        mb.use(0xd5e3ea, M.METAL_PANEL);
        for (let q = 1; q < nf; q++) mb.box(-c, y0 + q * 4 - 0.35, a - 1.4, c, y0 + q * 4 + 0.35, a - 1.15, 'yYZ');
        mb.use(ST2, M.STONE);
        for (const e of [-1, 1])
          for (let i = 0; i <= 3; i++)
            blade(
              mb,
              e * (c + 0.35 + ((t - 0.7) * i) / 3),
              a,
              y0,
              e * (c + 0.35 + ((t - 0.7) * i) / 3),
              a,
              y1 - 1,
              0,
              1,
              0.45,
              0.35,
              't',
            );
      }
      mb.pop();
    }
    // string courses every four floors, cornice, turret heads
    mb.use(ST, M.STONE);
    const O = inset(P, -0.6);
    if (L0)
      for (let y = y0 + 4; y < y1 - 3; y += 4) {
        const big = (y - y0) % 16 === 0,
          h = big ? 0.5 : 0.16;
        hoop(mb, big ? O : inset(P, -0.2), P, y - h, y + h, 'otb', { skip: (i) => f(i) > 0 && f(i) < 4 });
      }
    const C = inset(P, -0.9),
      I = inset(P, 0.5);
    hoop(mb, C, L0 ? I : P, y1 - 0.8, y1 + 1.5, 'o');
    ring(mb, C, I, y1 + 1.5);
    if (L0) {
      hoop(mb, I, I, y1, y1 + 1.5, 'i');
    }
    ring(mb, C, P, y1 - 0.8, false);
    mb.use(0xc3ccd2, M.ROOF_FLAT).poly(I, y1);
    for (let k = 0; k < 4; k++) {
      mb.push().rotateY((k * Math.PI) / 2);
      const q = a - t / 2,
        h = t * 0.36;
      mb.color(ST).facadeBox(q - h, q - h, q + h, q + h, y1, y1 + 6, M.LOUVER, 2.4, 3);
      mb.use(COP, M.ROOF_METAL).hip(q - h, q - h, q + h, q + h, y1 + 6, 3.4, { over: L0 ? 0.5 : 0, th: 0.3 });
      if (L0) mb.use(WH, M.METAL_PANEL).cyl(q, y1 + 9.4, q, 0.1, 2.4, 6);
      mb.pop();
    }
    if (L0 && !s) {
      const g = leaf(rng);
      for (let k = 0; k < 4; k++) {
        mb.push().rotateY((k * Math.PI) / 2);
        for (const x of [-7, 0, 7]) bush(mb, x, y1 - 0.05, a - 2.6, 0.9, g);
        mb.pop();
      }
    }
  });
  // belvedere: overhanging octagon with two public floors, lantern, copper roof
  const A = oct(13),
    B = oct(17.5),
    D = oct(12);
  mb.setSeed(143);
  mb.color(ST).use(ST, M.STONE);
  side(mb, A, 204, A, 207.2, {});
  side(mb, A, 207.2, B, 209.6, {});
  mb.color(0xb5d8f2);
  side(mb, B, 209.6, B, 218, { mat: M.CURTAIN_GRID, bay: 2.4, nf: 2, v0: 90 });
  const BO = oct(18.3);
  mb.use(WH, M.STONE);
  hoop(mb, BO, oct(16.9), 218, 219.6, 'ot');
  ring(mb, BO, B, 218, false);
  mb.use(0xc3ccd2, M.ROOF_FLAT).poly(oct(16.9), 218.4);
  if (L0) {
    side(mb, oct(16.9), 218.4, oct(16.9), 219.6, { flip: true });
    mb.use(WH, M.STONE);
    hoop(mb, oct(17.9), B, 213.4, 214.2, 'otb');
    hoop(mb, oct(17.9), B, 209.4, 210, 'ot');
    for (const p of oct(17.6)) mb.cbox(p[0], 210, p[1], 0.7, 8, 0.7, 'xXzZ');
  }
  mb.setSeed(144).use(0xffe9b8, M.EMISSIVE, 40);
  hoop(mb, oct(18.42), BO, 218.45, 219.25, 'o');
  mb.color(ST);
  side(mb, D, 218.4, D, 227, { mat: M.WIN_ARCH, bay: 3.3, nf: 1, v0: 94 });
  mb.use(COP, M.ROOF_METAL);
  const E = oct(13),
    F = oct(6.4),
    G = oct(5.6);
  hoop(mb, E, D, 226.4, 227.4, 'ob');
  side(mb, E, 227.4, F, 234.2, {});
  ring(mb, F, G, 234.2);
  mb.color(0xf6e7c2);
  side(mb, G, 234.2, G, 237.6, { mat: M.CURTAIN_WARM, bay: 2.3, nf: 1, v0: 98 });
  mb.use(COP, M.ROOF_METAL);
  hoop(mb, oct(6.1), G, 237.3, 237.8, 'ob');
  side(mb, oct(6.1), 237.8, oct(0.35), 241.4, {});
  mb.use(0xecd5a6, M.METAL_PANEL).cyl(0, 241.2, 0, 0.28, 1.3, 8);
  beacon(mb, 0, 242.4, 0, 0.26);
  if (L0) {
    mb.use(0x6fa995, M.ROOF_METAL);
    for (let i = 0; i < 8; i++) {
      const p = E[i],
        q = F[i];
      mb.beam([p[0], 227.5, p[1]], [q[0], 234.3, q[1]], 0.45, 0.4, false);
    }
    if (sx > 0) {
      mb.use(0xf2f4f5, M.METAL_PANEL);
      for (const [x, z, r] of [
        [-12, 13.2, 1.6],
        [12.6, -13, 2],
      ])
        mb.push()
          .translate(x, 205.2, z)
          .rotateY(2.2)
          .rotateX(0.9)
          .sphere(0, 0, 0, r, 12, 4, { half: true, sy: 0.4 })
          .pop();
    }
  }
  mb.pop();
}
/** Beams of the gate. */
function gate(mb, lod) {
  const L0 = lod === 0,
    X = 22.2,
    n = L0 ? 14 : 6;
  mb.setSeed(146);
  mb.color(0xb5d8f2);
  mb.facade(-X, TZ + 6, X, TZ + 6, 97, 105, M.CURTAIN_GRID, 3, 4, undefined, 24);
  mb.facade(X, TZ - 6, -X, TZ - 6, 97, 105, M.CURTAIN_GRID, 3, 4, undefined, 24);
  mb.use(ST, M.STONE)
    .box(-X, 95.6, TZ - 6.7, X, 97, TZ + 6.7, 'yYzZ')
    .box(-X, 105, TZ - 6.7, X, 106.4, TZ + 6.7, 'YyzZ');
  if (L0) {
    mb.use(WH, M.METAL_PANEL);
    for (let i = 0; i < 7; i++)
      for (const s of [-1, 1]) {
        const a = -X + (2 * X * i) / 7,
          b = -X + (2 * X * (i + 1)) / 7;
        mb.beam([i % 2 ? a : b, 97, TZ + s * 6.35], [i % 2 ? b : a, 105, TZ + s * 6.35], 0.35, 0.6, false);
      }
  }
  const top = (x) => 147.4 + 3.2 * Math.pow(x / X, 2),
    W = 7.4;
  for (let i = 0; i < n; i++) {
    const a = -X + (2 * X * i) / n,
      b = -X + (2 * X * (i + 1)) / n,
      k = 14 / n,
      uv = (v) => [
        [i * k, v],
        [(i + 1) * k, v],
        [(i + 1) * k, v + 2],
        [i * k, v + 2],
      ],
      ya = top(a),
      yb = top(b);
    mb.color(0xb5d8f2).mat(M.CURTAIN_GRID, 32, 42);
    mb.quad([a, ya - 9, TZ + W], [b, yb - 9, TZ + W], [b, yb, TZ + W], [a, ya, TZ + W], uv(30));
    mb.quad([b, yb - 9, TZ - W], [a, ya - 9, TZ - W], [a, ya, TZ - W], [b, yb, TZ - W], uv(34));
    mb.use(ST, M.STONE);
    const slab = (d0, d1, w, f) => {
      const q = (x, y, o, z) => [x, y + o, TZ + z];
      if (f.includes('t')) mb.quad(q(a, ya, d1, w), q(b, yb, d1, w), q(b, yb, d1, -w), q(a, ya, d1, -w));
      if (f.includes('b')) mb.quad(q(a, ya, d0, -w), q(b, yb, d0, -w), q(b, yb, d0, w), q(a, ya, d0, w));
      mb.quad(q(a, ya, d0, w), q(b, yb, d0, w), q(b, yb, d1, w), q(a, ya, d1, w));
      mb.quad(q(b, yb, d0, -w), q(a, ya, d0, -w), q(a, ya, d1, -w), q(b, yb, d1, -w));
    };
    slab(-10.6, -9, W + 0.5, 'tb');
    slab(0, 2, W + 1.3, 'tb');
    if (L0) slab(-4.8, -4.2, W + 0.35, 'tb');
    mb.use(0xffe9b8, M.EMISSIVE, 40);
    const z = TZ + W + 0.6;
    mb.quad([a, ya - 10.1, z], [b, yb - 10.1, z], [b, yb - 9.5, z], [a, ya - 9.5, z]);
  }
}
function base(mb, lod, rng) {
  const L0 = lod === 0;
  mb.setSeed(150);
  const x0 = -62,
    x1 = 62,
    z0 = -72,
    z1 = -28;
  // two wings under the towers and a recessed centre
  for (const s of [-1, 1]) {
    const a = s < 0 ? x0 : 20,
      b = s < 0 ? -20 : x1,
      P = rect(a, z0, b, z1);
    mb.color(ST2);
    side(mb, P, 0, P, T, { mat: M.STORE_GLASS, bay: 4.2, nf: 1, u0: s * 50 + 50 });
    mb.color(ST);
    side(mb, P, T, P, 52, { mat: M.WIN_PUNCHED, bay: 3.5, nf: 12, u0: s * 50 + 50, v0: 1 });
    const O = inset(P, -0.8),
      I = inset(P, 0.5);
    mb.use(ST, M.STONE);
    hoop(mb, O, P, 51, 53.4, 'ob');
    ring(mb, O, I, 53.4);
    if (L0) hoop(mb, I, I, 52, 53.4, 'i');
    hoop(mb, inset(P, -0.5), P, T - 0.7, T + 0.9, 'otb', { skip: (i) => i === 0 });
    mb.use(0xa9c79c, M.ROOF_FLAT).poly(I, 52);
    if (L0) {
      mb.use(ST2, M.STONE);
      const w = b - a;
      for (let i = 0; i <= 6; i++) {
        const x = a + 0.8 + ((w - 1.6) * i) / 6;
        blade(mb, x, z1, T + 0.9, x, z1, 51, 0, 1, 1, 0.75, '');
        blade(mb, x, z0, T + 0.9, x, z0, 51, 0, -1, 1, 0.75, '');
      }
      for (let i = 0; i <= 6; i++) {
        const z = z0 + 0.8 + ((z1 - z0 - 1.6) * i) / 6;
        blade(mb, s < 0 ? a : b, z, T + 0.9, s < 0 ? a : b, z, 51, s, 0, 1, 0.75, '');
      }
      mb.use(ST, M.STONE);
      for (let k = 1; k < 12; k++) {
        const y = lerp(T, 52, k / 12),
          big = k % 4 === 0,
          h = big ? 0.4 : 0.15;
        hoop(mb, inset(P, big ? -0.45 : -0.18), P, y - h, y + h, 'otb');
      }
      const g = leaf(rng);
      for (let i = 0; i < 12; i++) bush(mb, a + 2 + i * 3.4, 51.95, z1 - 1.8, rng.f(0.7, 1), g);
      for (let i = 0; i < 5; i++) gardenTree(mb, a + 4 + i * 8.4, 52, z0 + 1.6 + 0.4, 3.6, rng, 0, 'round');
    }
  }
  // centre: hall behind six tall columns
  mb.color(GLA);
  mb.facade(-20, -34, 20, -34, T, 30.8, M.CURTAIN_GRID, 3.2, 4.3, undefined, 60);
  mb.color(ST);
  mb.facade(-20, -34, 20, -34, 30.8, 62.8, M.WIN_PUNCHED, 3.5, 4, undefined, 66);
  mb.facade(20, z0 + 4, -20, z0 + 4, 0, 60, M.WIN_PUNCHED, 3.5, 4, undefined, 66);
  for (const s of [-1, 1]) mb.use(ST2, M.STONE).box(s * 20, 53.4, z0 + 4, s * 20.001, 62.8, -34, s < 0 ? 'x' : 'X');
  mb.use(COP, M.ROOF_METAL).gable(-20, z0 + 4, 20, -34, 62.8, 7, { axis: 'x', over: 0.8, th: 0.5, gableHex: ST });
  mb.use(ST, M.STONE).box(-20, 28, -34, 20, 30.8, -29.4, 'yYZ');
  for (let i = 0; i < 6; i++) {
    const x = -17.5 + i * 7;
    if (L0) {
      mb.use(ST, M.STONE).cyl(x, T + 0.8, -31, 1.05, 22.4, 18, { r1: 0.9, cap: false });
      mb.use(ST2, M.STONE).cbox(x, T, -31, 2.8, 0.8, 2.8).cbox(x, 27.2, -31, 2.5, 0.8, 2.5, 'xXyzZ');
    } else mb.cbox(x, T, -31, 1.9, 23.2, 1.9, 'xXzZ');
  }
  if (L0) {
    for (const x of [-10.5, 0, 10.5]) doors(mb, x, -34, 5, 4, 4, T);
    letters(mb, '霁海都厅', 0, 32.4, -34, 5.2, { hex: 0xb98a3e, depth: 0.45, glow: 50 });
    mb.use(0xffe9b8, M.EMISSIVE, 40).box(-19.6, 27.9, -33.2, 19.6, 27.96, -32.8, 'y');
    mb.use(0xe6ebee, M.METAL_PANEL);
    for (const y of [T + 8.6, T + 17.2]) mb.box(-20, y - 0.15, -34, 20, y + 0.15, -33.6, 'yYZ');
  }
}
const ell = (rx, rz, a) => [PL[0] + Math.cos(a) * rx, PL[1] - Math.sin(a) * rz];
const arcE = (rx, rz, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => ell(rx, rz, lerp(a0, a1, i / n)));
function court(mb, lod, rng, out) {
  const L0 = lod === 0,
    R1 = [52, 34],
    R2 = [62, 44],
    n = L0 ? 48 : 12,
    G = 1.08;
  mb.setSeed(160); // G: arcade ends this many radians past the long axis
  // terrace between the towers and the court
  mb.use(0xe4dfd4, M.PAVING).poly([[-62, 22], ...arcE(...R2, Math.PI, 0, n), [62, -28], [-62, -28]], T);
  const back = [arcE(...R2, 0, Math.PI, n), arcE(...R1, 0, Math.PI, n)];
  mb.use(0xcfd2d2, M.PAVING);
  ring(mb, ...back, T, true, null, true);
  mb.use(ST, M.STONE);
  for (const s of [-1, 1]) mb.box(s * 62, 0, -28, s * 62.001, T, 22, s < 0 ? 'x' : 'X');
  // seating steps
  const K = L0 ? 11 : 4;
  for (let k = 0; k < K; k++) {
    const t0 = k / K,
      t1 = (k + 1) / K,
      y1 = T * (1 - t0),
      y0 = T * (1 - t1),
      A = [lerp(52, 39, t0), lerp(34, 21, t0)],
      B = [lerp(52, 39, t1), lerp(34, 21, t1)],
      P = arcE(...A, 0, Math.PI, n),
      Q = arcE(...B, 0, Math.PI, n);
    mb.use(k % 2 ? 0xefebe2 : 0xe4dfd4, M.STONE);
    side(mb, P, y0, P, y1, { open: true, flip: true, soft: true });
    if (k < K - 1) ring(mb, P, Q, y0, true, null, true);
    for (const [p, q] of [
      [P[0], Q[0]],
      [Q[n], P[n]],
    ])
      if (k < K - 1)
        mb.quad(
          [Math.min(p[0], q[0]), 0, PL[1]],
          [Math.max(p[0], q[0]), 0, PL[1]],
          [Math.max(p[0], q[0]), y0, PL[1]],
          [Math.min(p[0], q[0]), y0, PL[1]],
        );
  }
  if (L0)
    for (const a of [0.62, 1.12, Math.PI / 2, Math.PI - 1.12, Math.PI - 0.62]) {
      const p = ell(52, 34, a),
        q = ell(40.6, 22.6, a);
      mb.use(0xe6ebee, M.METAL_PANEL);
      rail(
        mb,
        [
          [p[0], T, p[1]],
          [q[0], 0.55, q[1]],
        ],
        1,
        3,
      );
    }
  // arcade: two arms embracing the front half
  for (const [a0, a1] of [
    [-G, 0],
    [Math.PI, Math.PI + G],
  ]) {
    const m = L0 ? 18 : 6,
      I = arcE(...R1, a0, a1, m),
      O = arcE(...R2, a0, a1, m),
      W = arcE(56.5, 38.5, a0, a1, m);
    mb.setSeed(161);
    mb.use(0xe6dcc8, M.PAVING);
    ring(mb, O, I, T, true, null, true);
    mb.use(ST, M.STONE);
    ring(mb, W, I, T - 0.9, false, null, true);
    side(mb, I, T - 0.9, I, T + 0.5, { open: true, flip: true, soft: true });
    mb.color(0xf2e4d0);
    side(mb, W, 0, W, T - 0.9, { mat: M.SHOPFRONT, bay: 4, nf: 1, open: true, flip: true, u0: 300 });
    side(mb, O, 0, O, T, { mat: M.STONE, open: true, soft: true });
    const cap = (i, f) => {
      const p = I[i],
        w = W[i],
        q = O[i],
        F = (A, B, y0, y1) =>
          f
            ? mb.quad([A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]])
            : mb.quad([B[0], y0, B[1]], [A[0], y0, A[1]], [A[0], y1, A[1]], [B[0], y1, B[1]]);
      mb.use(ST, M.STONE);
      F(w, q, 0, T - 0.9);
      F(p, q, T - 0.9, T);
    };
    if (a0 < 0) cap(0, true);
    else cap(m, false);
    if (L0) {
      mb.use(ST, M.STONE);
      const N = 13;
      for (let i = 0; i <= N; i++) {
        const p = ell(52.9, 34.9, lerp(a0 + 0.015, a1 - 0.03, i / N));
        mb.cyl(p[0], 0.35, p[1], 0.42, T - 1.25, 12, { cap: false });
        mb.use(ST2, M.STONE).cbox(p[0], 0, p[1], 1.2, 0.35, 1.2);
        mb.use(ST, M.STONE);
      }
      const par = (A, h) =>
        rail(
          mb,
          A.map((p) => [p[0], T, p[1]]),
          h,
          2.4,
        );
      par(
        O.map((p) => [lerp(p[0], 0, 0.006), lerp(p[1], 22, 0.006)]),
        1.1,
      );
      const g = leaf(rng);
      for (let i = 1; i < m; i += 2) {
        const p = ell(58.6, 40.6, lerp(a0, a1, i / m));
        mb.use(0xd9d4cc, M.STONE).cyl(p[0], T, p[1], 1.2, 0.55, 14);
        mb.use(g, M.LEAVES);
        gardenTree(mb, p[0], T + 0.5, p[1], 3.8, rng, 0, i % 4 === 1 ? 'round' : 'sakura');
      }
      for (let i = 0; i < 8; i++) {
        const a = lerp(a0, a1, (i + 0.5) / 8),
          p = ell(56.3, 38.3, a),
          nx = -Math.cos(a) / 56,
          nz = Math.sin(a) / 38;
        mb.sign('h', 20 + i * 5 + (a0 < 0 ? 0 : 41), p[0], 3.45, p[1], 2.8, 0.7, Math.atan2(nx, nz));
      }
    }
  }
  // stairs from the ends of the arms down to the street, and arms' parapets
  mb.use(ST, M.STONE);
  for (const s of [-1, 1]) {
    const p = ell(57, 39, s > 0 ? -G : Math.PI + G);
    mb.push()
      .translate(p[0] - s * 0.6, 0, p[1] + 0.6)
      .rotateY(-s * 0.95);
    mb.use(0xe2d9c6, M.STONE);
    if (L0) {
      stairs(mb, -4, 4, 0.9, 11.4, 0, T);
      rail(
        mb,
        [
          [-3.9, T, 0.9],
          [-3.9, 0.1, 11.2],
        ],
        1,
        2.6,
      );
      rail(
        mb,
        [
          [3.9, T, 0.9],
          [3.9, 0.1, 11.2],
        ],
        1,
        2.6,
      );
    } else {
      mb.quad([-4, 0, 11.4], [4, 0, 11.4], [4, T, 0.9], [-4, T, 0.9]);
    }
    mb.box(-4, 0, -2.2, 4, T - 0.02, 0.9, 'xXzZY');
    mb.pop();
  }
  // floor of the court: rings, compass star, water jets
  mb.setSeed(162);
  const E = (rx, rz) => circle(rx, L0 ? 48 : 16, PL[0], PL[1], 0, rz);
  mb.use(0xc9b48e, M.PAVING);
  ring(mb, E(36, 18.5), E(34.6, 17.1), L0 ? 0.03 : 0.1);
  mb.use(0xb8c8d0, M.PAVING);
  ring(mb, E(22, 11), E(19, 8), L0 ? 0.03 : 0.1);
  mb.use(0xffe9b8, M.EMISSIVE, 60);
  ring(mb, E(22.5, 11.5), E(22.1, 11.1), L0 ? 0.03 : 0.1);
  if (L0) {
    mb.use(0xd3c8b2, M.PAVING);
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU + 0.05,
        w = 0.011,
        A = [ell(34.5, 17, a - w), ell(34.5, 17, a + w)],
        B = [ell(22.6, 11.6, a - w * 1.5), ell(22.6, 11.6, a + w * 1.5)];
      mb.quad([A[0][0], 0.03, A[0][1]], [A[1][0], 0.03, A[1][1]], [B[1][0], 0.03, B[1][1]], [B[0][0], 0.03, B[0][1]]);
    }
    mb.use(0xd98b66, M.PAVING);
    const S = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU,
        r = i % 2 ? 2.4 : i % 4 ? 5.2 : 7;
      S.push([PL[0] + Math.cos(a) * r, PL[1] - Math.sin(a) * r]);
    }
    mb.prism(S, 0, 0.03, { sides: false });
    mb.use(0xf4fbff, M.PLAIN);
    for (let i = 0; i < 24; i++) {
      const p = E(20.5, 9.5)[i * 2];
      mb.cyl(p[0], 0.03, p[1], 0.07, 0.8 + (i % 3) * 0.35, 5, { r1: 0.03 });
    }
    for (const s of [-1, 1])
      for (const [x, z] of [
        [29, 27],
        [29, 17],
      ]) {
        mb.use(0xe3ded4, M.STONE).cyl(s * x, 0, z, 1.7, 0.6, 16);
        bigTree(out, mb, 'tree_zelkova', s * x, z, 7, rng, 0, 0.55);
      }
    for (let i = 0; i < 12; i++) {
      const a = Math.PI + 0.35 + (i / 11) * (Math.PI - 0.7),
        p = ell(31, 14, a);
      if (Math.abs(p[0]) > 5) seat(mb, p[0], p[1], 2.2, Math.atan2(-Math.cos(a) / 31, Math.sin(a) / 14));
    }
    for (let i = 0; i < 16; i++) {
      const p = ell(37.6, 19.8, Math.PI + (Math.PI * (i + 0.5)) / 16);
      bollardLight(mb, p[0], p[1]);
    }
  }
}
/** Assembly hall: oval drum with pilasters, copper dome. */
function assembly(mb, lod) {
  const L0 = lod === 0,
    n = L0 ? 48 : 16,
    C = (d) => circle(23 + d, n, 87, 24, 0, 29 + d);
  mb.setSeed(170);
  mb.use(ST2, M.STONE);
  side(mb, C(0.8), 0, C(0.8), 1.4, { soft: true });
  ring(mb, C(0.8), C(0), 1.4);
  mb.color(ST);
  side(mb, C(0), 0, C(0), 20, { mat: M.WIN_ARCH, nb: L0 ? 1 : 3, nf: 3, soft: true, v0: 1 });
  mb.use(ST, M.STONE);
  hoop(mb, C(1.6), C(0), 20, 22.4, 'ob', { soft: true });
  ring(mb, C(1.6), C(-3), 22.4);
  mb.color(0xb5d8f2);
  side(mb, C(-3), 22.4, C(-3), 26, { mat: M.CURTAIN_GRID, nb: L0 ? 1 : 3, nf: 1, soft: true, v0: 5 });
  mb.use(ST, M.STONE);
  hoop(mb, C(-2.2), C(-3), 26, 27, 'otb', { soft: true });
  mb.use(COP, M.ROOF_METAL)
    .push()
    .translate(87, 26.6, 24)
    .scale(1, 1, 26 / 20)
    .sphere(0, 0, 0, 20, L0 ? 40 : 14, L0 ? 9 : 4, { half: true, sy: 0.55 });
  mb.pop();
  mb.color(0xf6e7c2);
  const LN = (d) => circle(4 + d, L0 ? 16 : 8, 87, 24);
  side(mb, LN(0), 36.6, LN(0), 40, { mat: M.CURTAIN_WARM, nb: 1, nf: 1, v0: 8 });
  mb.use(COP, M.ROOF_METAL);
  hoop(mb, LN(0.7), LN(0), 40, 40.5, 'ob');
  mb.cyl(87, 40.5, 24, 4.7, 2.2, L0 ? 16 : 8, { r1: 0.1, cap: false });
  mb.use(0xecd5a6, M.METAL_PANEL).cyl(87, 42.4, 24, 0.14, 3.4, 6);
  if (!L0) {
    mb.use(ST, M.STONE);
    for (let i = 0; i < 16; i += 2) {
      const a = (i / 16) * TAU;
      blade(
        mb,
        87 + Math.cos(a) * 23,
        24 - Math.sin(a) * 29,
        1.4,
        87 + Math.cos(a) * 23,
        24 - Math.sin(a) * 29,
        20,
        Math.cos(a),
        -Math.sin(a),
        1,
        0.8,
        '',
      );
    }
    mb.box(77.4, 13.4, 50, 96.6, 15.4, 57, 'xXyZ');
    for (let i = 0; i < 4; i++) mb.cbox(79 + i * 5.33, 0, 55.6, 1.2, 13.4, 1.2, 'xXzZ');
    mb.use(COP, M.ROOF_METAL).gable(77.4, 49.6, 96.6, 57, 15.4, 3.6, { axis: 'z', over: 0, th: 0.35, gableHex: ST });
    return;
  }
  mb.use(ST, M.STONE);
  for (let i = 0; i < 24; i++) {
    const a = ((i + 0.5) / 24) * TAU,
      c = Math.cos(a),
      s = Math.sin(a),
      x = 87 + c * 23,
      z = 24 - s * 29,
      l = Math.hypot(c / 23, s / 29);
    blade(mb, x, z, 1.4, x, z, 20, c / 23 / l, -s / 29 / l, 1.1, 0.9, '');
  }
  for (const y of [1.4 + 5.1, 6.667 + 6.3]) hoop(mb, C(0.4), C(0), y, y + 0.45, 'otb', { soft: true });
  mb.use(ST2, M.STONE);
  hoop(mb, C(0.75), C(0), 18.9, 20, 'ob', { soft: true });
  mb.use(COP, M.ROOF_METAL);
  for (let i = 0; i < 48; i++) {
    const a = ((i + 0.5) / 48) * TAU,
      x = 87 + Math.cos(a) * 24.62,
      z = 24 - Math.sin(a) * 30.62;
    mb.cbox(x, 22.4, z, 0.5, 0.7, 0.5);
  } // antefixes on the cornice
  for (const [i, hex] of [
    [15, 0x3f7fcf],
    [16, 0x3fa58f],
    [20, 0x3fa58f],
    [21, 0x3f7fcf],
  ]) {
    const a = (i / 24) * TAU,
      c = Math.cos(a),
      s = Math.sin(a),
      l = Math.hypot(c / 23, s / 29),
      nx = c / 23 / l,
      nz = -s / 29 / l;
    mb.use(hex, M.PLAIN);
    blade(
      mb,
      87 + c * 23 + nx * 0.6,
      24 - s * 29 + nz * 0.6,
      7.4,
      87 + c * 23 + nx * 0.6,
      24 - s * 29 + nz * 0.6,
      18.4,
      nx,
      nz,
      2.2,
      0.08,
      'tb',
    );
  }
  mb.use(0xecd5a6, M.METAL_PANEL);
  for (let i = 0; i < 5; i++) {
    const q = (i / 5) * TAU + Math.PI / 2;
    mb.push()
      .translate(87 + Math.cos(q) * 0.62, 17 + Math.sin(q) * 0.62, 57.02)
      .scale(1, 1, 0.4)
      .sphere(0, 0, 0, 0.42, 10, 6)
      .pop();
  }
  mb.use(0x6fa995, M.ROOF_METAL);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU,
      P = [];
    for (let k = 0; k <= 7; k++) {
      const v = lerp(0.04, 1.36, k / 7),
        r = 20.1 * Math.cos(v);
      P.push([87 + Math.cos(a) * r, 26.7 + Math.sin(v) * 11.05, 24 - Math.sin(a) * r * 1.3]);
    }
    mb.tube(P, 0.17, 4);
  }
  // portico to the street and door on the terrace
  mb.use(0xe2d9c6, M.STONE);
  stairs(mb, 78, 96, 56.6, 60, 0, 1.44);
  mb.box(78, 0, 50, 96, 1.44, 56.6, 'xXY');
  mb.use(ST, M.STONE).box(77.4, 13.4, 50, 96.6, 15.4, 57, 'xXyYZ');
  for (let i = 0; i < 6; i++) mb.cyl(79 + i * 3.2, 1.4, 55.6, 0.62, 12, 14, { r1: 0.54, cap: false });
  mb.use(COP, M.ROOF_METAL).gable(77.4, 49.6, 96.6, 57, 15.4, 3.6, { axis: 'z', over: 0.35, th: 0.35, gableHex: ST });
  doors(mb, 87, 53.1, 6, 4.2, 4, 1.44);
  mb.use(ST, M.STONE).box(62.02, T - 0.6, 19, 65, T, 25, 'yzZY');
  rail(
    mb,
    [
      [62.2, T, 25],
      [64.4, T, 25],
    ],
    1.1,
    2,
  );
  rail(
    mb,
    [
      [62.2, T, 19],
      [64.4, T, 19],
    ],
    1.1,
    2,
  );
}
/** Citizens' library with a roof garden. */
function library(mb, lod, rng) {
  const L0 = lod === 0;
  mb.setSeed(180);
  const wing = (P, h, nf, u) => {
    mb.color(ST2);
    side(mb, P, 0, P, 4.4, { mat: M.STORE_GLASS, bay: 4, nf: 1, u0: u });
    mb.color(L0 ? 0xead9be : 0xd9bf9c);
    side(mb, P, 4.4, P, h, { mat: M.WIN_RIBBON, bay: 3.4, nf, u0: u, v0: 1 });
    const I = inset(P, 0.45),
      O = inset(P, -0.5);
    mb.use(ST, M.STONE);
    hoop(mb, O, P, h - 0.6, h + 1.1, 'ob');
    ring(mb, O, I, h + 1.1);
    if (L0) {
      hoop(mb, I, I, h, h + 1.1, 'i');
      hoop(mb, inset(P, -0.4), P, 4, 4.8, 'otb');
      mb.use(0xc99a6a, M.WOOD);
      P.forEach((p, i) => {
        const q = P[(i + 1) % P.length],
          L = Math.hypot(q[0] - p[0], q[1] - p[1]),
          dx = (q[0] - p[0]) / L,
          dz = (q[1] - p[1]) / L,
          k = Math.round(L / 1.7);
        for (let j = 1; j < k; j++)
          blade(
            mb,
            p[0] + (dx * L * j) / k,
            p[1] + (dz * L * j) / k,
            5,
            p[0] + (dx * L * j) / k,
            p[1] + (dz * L * j) / k,
            h - 0.8,
            -dz,
            dx,
            0.16,
            0.45,
            'tb',
          );
      });
    }
    mb.use(0xa6d27c, M.GRASS).poly(I, h);
  };
  const A = rect(-112, -6, -66, 21),
    B = rect(-112, 21.02, -90, 58);
  wing(A, 24.4, 5, 0);
  wing(B, 16.4, 3, 60);
  if (!L0) {
    mb.use(0x6fb45c, M.LEAVES);
    for (let i = 0; i < 4; i++) mb.sphere(-106 + i * 11, 26.4, 8, 2.8, 5, 3);
    return;
  }
  for (let i = 0; i < 9; i++)
    gardenTree(mb, -108 + (i % 5) * 9, 24.4, i < 5 ? 1 : 15, rng.f(3.8, 5.2), rng, 0, i % 3 ? 'round' : 'sakura');
  for (let i = 0; i < 4; i++) {
    gardenTree(mb, -101 + (i % 2) * 5, 16.4, 27 + i * 8, rng.f(3.6, 4.8), rng, 0, 'round');
    seat(mb, -106, 28 + i * 7, 2.4, Math.PI / 2, 16.4);
  }
  mb.color(0xe3e8ec).facadeBox(-92, 4, -86, 11, 24.4, 28, M.WIN_SMALL, 3, 3.6);
  mb.use(0xc3ccd2, M.ROOF_FLAT).box(-92.4, 28, 3.6, -85.6, 28.4, 11.4, 'xXyYzZ');
  doors(mb, -78, 21, 5, 3.6, 4);
  mb.use(ST, M.STONE).box(-66, T - 0.6, 6, -62.02, T, 12, 'yYzZ');
  rail(
    mb,
    [
      [-65.6, T, 12],
      [-62, T, 12],
    ],
    1.1,
    2,
  );
  rail(
    mb,
    [
      [-65.6, T, 6],
      [-62, T, 6],
    ],
    1.1,
    2,
  );
  // reading garden
  bed(
    mb,
    [
      [-87, 26],
      [-87, 55],
      [-70, 55],
      [-70, 40],
      [-78, 34],
      [-78, 26],
    ].reverse(),
    0,
    0.5,
    rng,
    0,
    { n: 26 },
  );
  for (let i = 0; i < 4; i++) seat(mb, -74 + (i % 2) * 4, 27 + i * 2.6, 2.2, 0.6);
}
/** Glazed high level bridges. */
function skyway(mb, lod, a, b, y, w = 5) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    L = Math.hypot(dx, dz),
    h = 4.2,
    L0 = lod === 0;
  mb.setSeed(190).push().translate(a[0], y, a[1]).rotateY(Math.atan2(dx, dz));
  mb.use(WH, M.METAL_PANEL).box(-w / 2 - 0.3, -0.8, 0, w / 2 + 0.3, 0, L, 'xXyY');
  mb.color(0xb5d8f2);
  mb.facade(-w / 2, 0, -w / 2, L, 0, h, M.CURTAIN_GRID, 2.4, h);
  mb.facade(w / 2, L, w / 2, 0, 0, h, M.CURTAIN_GRID, 2.4, h);
  mb.use(WH, M.METAL_PANEL).box(-w / 2 - 0.4, h, 0, w / 2 + 0.4, h + 0.5, L, 'xXyY');
  if (L0) {
    const n = 8;
    for (const s of [-1, 1])
      for (let i = 0; i < n; i++) {
        const f = (t) => 0.2 + 5.2 * Math.sin(Math.PI * t);
        mb.beam(
          [s * (w / 2 + 0.75), f(i / n), (L * i) / n],
          [s * (w / 2 + 0.75), f((i + 1) / n), (L * (i + 1)) / n],
          0.35,
          0.5,
          false,
        );
      }
  }
  mb.use(ST, M.STONE).cbox(0, -y, L / 2, 1.4, y - 0.8, 2, 'xXzZ');
  mb.pop();
}
function grounds(mb, lod, rng, out) {
  const L0 = lod === 0;
  mb.setSeed(200);
  const bands = [4.5, 7.5, 16.6, 20].flatMap((x) => [-x, x].map((q) => [q - 0.4, 60, q + 0.4, 84]));
  pad(mb, 230, 170, 0xe2dfd7, lod, L0 ? bands : [], 0xc6cbcd);
  // rear service road and parking court on the assembly side
  mb.use(0x9aa1ab, M.ASPHALT)
    .box(-113, 0, -84, 113, lod ? 0.1 : 0.04, -77, lod ? 'Y' : 'xXzZY')
    .box(66, 0, -72, 112, lod ? 0.1 : 0.04, -14, lod ? 'Y' : 'xXzZY');
  mb.box(82, 0, -77, 92, lod ? 0.1 : 0.04, -72, 'Y');
  if (L0) {
    mb.use(0xf8f8f4, M.PLAIN);
    for (let x = -110; x < 108; x += 7) mb.box(x, 0.04, -80.6, x + 3.4, 0.075, -80.45, 'Y');
    for (const z of [-70, -45, -20])
      for (let i = 0; i <= 14; i++) mb.box(68 + i * 3, 0.04, z - 2.6, 68.12 + i * 3, 0.075, z + 2.6, 'Y');
    for (const z of [-70, -45, -20])
      for (let i = 0; i < 14; i++)
        if (rng.chance(0.62))
          out.inst(
            rng.pick(['car_sedan', 'car_compact', 'car_wagon', 'car_kei', 'taxi']),
            69.56 + i * 3,
            0.04,
            z,
            rng.chance(0.5) ? 0 : Math.PI,
            1,
            rng.i(0, 9999),
          );
    out.inst('bus_coach', 73, 0.04, -57.5, Math.PI / 2, 1, 4);
    out.inst('bus_coach', 101, 0.04, -32.4, -Math.PI / 2, 1, 9);
    out.inst('van_delivery', -30, 0.04, -79, Math.PI / 2, 1, 2);
    out.inst('police', 20, 0.04, -79, Math.PI / 2, 1, 2);
    hedge(mb, 113.4, -72, 113.4, -14, 0, 1.2, 0.9);
  }
  for (let i = 0; i < 6; i++) bigTree(out, mb, 'tree_zelkova', 64.2, -70 + i * 8.4, 7.5, rng, lod);
  // stroll garden on the library side: pond, pines, stones, little bridge
  const pond = [
    [-104, -24],
    [-92, -20],
    [-82, -27],
    [-74, -24],
    [-71, -36],
    [-80, -46],
    [-90, -44],
    [-100, -54],
    [-109, -46],
    [-108, -32],
  ];
  const pi = inset(pond.slice().reverse(), 0),
    po = inset(pi, 1);
  bed(mb, rect(-113, -73, -64.5, -13), 0, 0.3, rng, lod, { n: L0 ? 46 : 0, r: 0.7, avoid: inset(pi, -1.4) });
  mb.use(0xbfc5c6, M.STONE);
  hoop(mb, pi, po, 0.1, 0.5, 'ot');
  mb.use(0x5fb4e2, M.WATER_STILL).poly(po, lod ? 0.4 : 0.36);
  for (const [x, z, k] of [
    [-108, -66, 0],
    [-97, -64, 1],
    [-84, -60, 0],
    [-72, -66, 2],
    [-70, -52, 0],
    [-110, -18, 1],
    [-97, -16, 2],
    [-76, -17, 1],
    [-110, -56, 0],
    [-86, -70, 2],
  ])
    bigTree(out, mb, ['tree_pine', 'tree_sakura', 'tree_round_s'][k], x, z, rng.f(6, 9), rng, lod, 0.18);
  if (L0) {
    for (let i = 0; i < 14; i++) {
      const p = pi[i % 10],
        q = pi[(i + 1) % 10],
        t = rng.f(0.1, 0.9);
      rock(mb, lerp(p[0], q[0], t), 0.15, lerp(p[1], q[1], t), rng.f(0.6, 1.4));
    }
    const br = [];
    for (let i = 0; i < 8; i++) {
      const t = i / 8,
        u = (i + 1) / 8,
        f = (q) => 0.5 + 1.5 * Math.sin(Math.PI * q),
        x = (q) => -87.5 + 1.5 * q,
        z = (q) => lerp(-47.6, -21, q);
      mb.use(0xd8604a, M.WOOD);
      mb.quad([x(t) - 1.2, f(t), z(t)], [x(u) - 1.2, f(u), z(u)], [x(u) + 1.2, f(u), z(u)], [x(t) + 1.2, f(t), z(t)]);
      mb.beam([x(t) - 1.25, f(t) - 0.05, z(t)], [x(u) - 1.25, f(u) - 0.05, z(u)], 0.2, 0.4, false);
      mb.beam([x(t) + 1.25, f(t) - 0.05, z(t)], [x(u) + 1.25, f(u) - 0.05, z(u)], 0.2, 0.4, false);
      br.push([x(t), f(t), z(t)]);
      if (i === 7) br.push([x(1), f(1), z(1)]);
    }
    for (const s of [-1.25, 1.25])
      rail(
        mb,
        br.map((p) => [p[0] + s, p[1] + 0.12, p[2]]),
        0.95,
        1.7,
        0xd8604a,
      );
    mb.use(0xb7bec0, M.STONE);
    for (const [x, z] of [
      [-99, -22],
      [-73, -42],
    ]) {
      mb.cyl(x, 0.3, z, 0.5, 0.25, 8).cyl(x, 0.55, z, 0.16, 1, 8).cyl(x, 1.55, z, 0.45, 0.15, 6, { capBottom: true });
      mb.use(0xffe9b8, M.EMISSIVE, 60).cbox(x, 1.7, z, 0.42, 0.4, 0.42, 'xXzZ');
      mb.use(0xb7bec0, M.STONE).cyl(x, 2.1, z, 0.62, 0.38, 6, { r1: 0.08, capBottom: true });
    }
  }
  // street front: gate piers, trees, flags, name wall
  for (let i = 0; i < 9; i++)
    for (const s of [-1, 1])
      if (i > 0) {
        const x = s * (24 + i * 10.2);
        bed(mb, rect(x - 3.6, 74, x + 3.6, 78.6), 0, 0.45, rng, lod, { n: 5 });
        bigTree(out, mb, 'tree_ginkgo', x, 76.3, rng.f(8, 9.6), rng, lod, 0.33);
      }
  for (const s of [-1, 1]) {
    mb.use(ST, M.STONE).box(s * 25 - 1.6, 0, 66, s * 25 + 1.6, 9, 69.2);
    mb.use(COP, M.ROOF_METAL).hip(s * 25 - 1.6, 66, s * 25 + 1.6, 69.2, 9, 1.5, { over: 0.4, th: 0.3 });
    if (!L0) continue;
    mb.use(0xb7bec0, M.STONE).box(s * 25 - 2, 0, 65.6, s * 25 + 2, 0.8, 69.6, 'xXzZY');
    mb.use(0xffe9b8, M.EMISSIVE, 50).box(s * 25 - 0.3, 3, 69.2, s * 25 + 0.3, 8, 69.26, 'xXyYZ');
    for (let i = 0; i < 4; i++) {
      const x = s * (30 + i * 2.8);
      mb.use(0xe8eef2, M.METAL_PANEL).cyl(x, 0, 68, 0.08, 12, 6);
      mb.use([0x3f7fcf, 0xf4f1ea, 0xe5522f, 0x3fa58f][i], M.PLAIN).box(
        x + 0.08,
        9.8,
        67.97,
        x + 2.4,
        11.6,
        68.03,
        'XyYzZ',
      );
    }
  }
  if (!L0) return;
  // axis: two basins with jets, light line between them; cross joints between the bands; way-finding, stalls and tables under the trees
  for (const s of [-1, 1]) {
    const B = rect(s * 12 - 2.4, 63, s * 12 + 2.4, 80.4),
      I = inset(B, 0.45);
    mb.use(ST, M.STONE);
    hoop(mb, B, I, 0, 0.5, 'ot');
    hoop(mb, I, I, 0.32, 0.5, 'i');
    mb.use(0x6fbcec, M.WATER_STILL).poly(I, 0.32);
    mb.use(0xf4fbff, M.PLAIN);
    for (let i = 0; i < 6; i++) mb.cyl(s * 12, 0.32, 64.8 + i * 2.8, 0.09, 1.7, 6, { r1: 0.03 });
    mb.use(0x8b98a8, M.METAL_PANEL);
  }
  mb.use(0xc9b48e, M.PAVING).box(-2.2, 0, 57.4, -1.2, 0.03, 84, 'Y').box(1.2, 0, 57.4, 2.2, 0.03, 84, 'Y');
  mb.use(0xffe9b8, M.EMISSIVE, 60);
  for (let i = 0; i < 9; i++)
    for (const s of [-1, 1]) mb.box(s * 1.7 - 0.12, 0.03, 59 + i * 2.8, s * 1.7 + 0.12, 0.06, 60 + i * 2.8, 'Y');
  for (const s of [-1, 1])
    for (let k = 0; k < 3; k++) {
      const z = 60.6 + k * 3.8;
      strips(mb, s < 0 ? -109 : 33.5, s < 0 ? -33 : 112, 5.05, 0.5, z, z + 3.2, 0xcfc9bb);
      mb.box(s * 33, 0, z + 3.2, s * 113, 0.03, z + 3.8, 'Y');
    }
  kiosk(mb, -72, 61.6, 0, 0x3f8f7a, 17);
  for (const [x, z, k] of [
    [-67, 62.4, 0],
    [-63.4, 60.4, 1],
    [-77.4, 61.6, 1],
    [-81, 63.8, 0],
  ])
    parasol(mb, x, z, k ? 0xf4f1ea : 0x5fae96, 0, x);
  kiosk(mb, 50, 61.6, 0, 0x4f86c6, 33);
  for (const [x, z, k] of [
    [55, 62.6, 0],
    [45.4, 62, 1],
    [42, 64.4, 0],
  ])
    parasol(mb, x, z, k ? 0xf4f1ea : 0x7fb2e0, 0, x);
  totem(mb, -20, 74, 0.2, 0x6f7f5a, 5);
  totem(mb, 20, 74, -0.2, 0x6f7f5a, 5);
  for (let i = 0; i < 8; i++)
    for (const s of [-1, 1]) banner(mb, s * (29.1 + i * 10.2), 79.6, i % 2 ? 0x86c0ac : 0x3f7fcf, 0, 6);
  // staff entrance and porch at the back
  mb.push().translate(0, 0, -68).rotateY(Math.PI);
  doors(mb, 0, 0, 5, 3.4, 4);
  mb.use(WH, M.METAL_PANEL).box(-6, 4.4, 0, 6, 4.8, 5.4, 'xXyYZ');
  for (const x of [-5.4, 5.4]) mb.cyl(x, 0, 4.8, 0.2, 4.4, 10, { cap: false });
  mb.pop();
  for (const s of [-1, 1]) {
    mb.use(0xe3ded4, M.STONE).cbox(s * 13, 0, -70.6, 9, 0.6, 1.8);
    const g = leaf(rng);
    for (let i = 0; i < 6; i++) bush(mb, s * 13 - 3.6 + i * 1.44, 0.55, -70.6, 0.7, g);
  }
  nameWall(mb, -50, 68, 12, 3, '霁海都厅', 'METROPOLITAN GOVERNMENT', { ink: 0x8a6a34 });
  for (let i = 0; i < 24; i++) if (Math.abs(-112 + i * 9.75) > 20) mast(mb, -112 + i * 9.75, 82.4, 5.6);
  for (let i = 0; i < 9; i++) out.inst('bollard', -16 + i * 4, 0, 83.6);
  for (const x of [-60, -30, 30, 62, 100]) {
    seat(mb, x, 72, 2.6);
    out.inst('bin', x + 2.4, 0, 72);
  }
  for (let i = 0; i < 14; i++) out.inst('bicycle_parked', 66 + i * 0.75, 0, 66, 0, 1, i);
  // terrace furniture
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const x = s * (30 + i * 11);
      mb.use(0xe3ded4, M.STONE).cbox(x, T, -23.6, 6, 0.6, 2.4);
      const g = leaf(rng);
      for (let k = 0; k < 4; k++) bush(mb, x - 2.2 + k * 1.45, T + 0.5, -23.6, 0.75, g);
    }
    mast(mb, s * 24, -24, 5, T);
    mast(mb, s * 58, -20, 5, T);
    mast(mb, s * 58, 2, 5, T);
    rail(
      mb,
      [
        [s * 61.7, T, -27],
        [s * 61.7, T, s < 0 ? 5.6 : 18.6],
      ],
      1.1,
      2.4,
    );
    if (s < 0)
      rail(
        mb,
        [
          [-61.7, T, 12.4],
          [-61.7, T, 21],
        ],
        1.1,
        2.4,
      );
  }
}
export default {
  build(mb, lod, rng, { out }) {
    grounds(mb, lod, rng, out);
    base(mb, lod, rng);
    tower(mb, lod, rng, -1);
    tower(mb, lod, rng, 1);
    gate(mb, lod);
    court(mb, lod, rng, out);
    assembly(mb, lod);
    library(mb, lod, rng);
    skyway(mb, lod, [57, -29], [76, 3], 14);
    skyway(mb, lod, [-57, -29], [-75, -5], 14);
    for (const s of [-1, 1]) out.block({ x: s * TX, z: TZ, yaw: 0, w: 42, d: 44, y0: 0, y1: 200 });
    out.block({ x: 87, z: 24, yaw: 0, w: 40, d: 50, y0: 0, y1: 26 });
    out.block({ x: -89, z: 7.5, yaw: 0, w: 46, d: 27, y0: 0, y1: 24 });
    out.block({ x: -101, z: 40, yaw: 0, w: 22, d: 36, y0: 0, y1: 16 });
    for (const [x0, z0, x1, z1] of [[-62, -28, 62, -22]])
      out.walk([
        [x0, T, z1],
        [x1, T, z1],
        [x1, T, z0],
        [x0, T, z0],
      ]);
  },
};
