// 国立竞技场 National Stadium: athletics oval for about 50 000 people (type: timber-and-steel roofed Japanese stadium). Five eaves of cedar
// battens grow outwards with every storey and carry planted walks; the whole crown is a saddle, high on the long sides, low at the ends.
// Load path: 72 radial timber/steel trusses cantilever over the stands, propped by a front column behind the upper tier and tied down at the rim.
import { M } from '../../core/matids.js';
import { shrub, hedge } from '../../core/plantkit.js';
import { kit } from './dome_stadium.js';
const {
  tree,
  TAU,
  mix,
  mixHex,
  oval,
  strip,
  loft,
  plate,
  railing,
  person,
  lamp,
  flag,
  bench,
  bed,
  rect,
  patch,
  pad,
  text,
  stall,
  veil,
  halo,
} = kit;
const { sin, cos, abs, min, max, hypot, atan2, PI } = Math;

const O = oval(110, 131, 2.25),
  I = oval(52, 93.5, 2.7),
  OP = oval(55, 83, 2.35); // facade line, front row, roof opening
const WALL = [0, 1.2, 2.6, 4, 5.4],
  TIP = [6.5, 8.6, 10.8, 13.2, 16],
  BASE = [5.0, 13.2, 21.4, 29.6, 37.6],
  AMP = [0, 0.9, 1.8, 2.7, 3.6],
  TILT = [0.5, 0.75, 1.0, 1.25, 1.5];
const WOOD = 0xd3ae82,
  WOOD2 = 0xb98a5e,
  CONC = 0xdde2e5,
  WHITE = 0xf4f5f2,
  SEATS = [0x4f9a78, 0x7fbf7a, 0xb8d98a, 0xf1ead6, 0xdcb98a, 0xf7f4ea];
const eave =
  (k, dy = 0) =>
  (a) =>
    BASE[k] + AMP[k] * cos(2 * a) + dy;
const at = (a, t) => {
  const p = I.p(a),
    q = O.p(a, 4);
  return [mix(p[0], q[0], t), mix(p[1], q[1], t)];
}; // seating bowl, t 0 field .. 1 facade
const roofY = (a, t) =>
  mix(BASE[4] + AMP[4] * cos(2 * a) + TILT[4] + 0.55, 47.4 + 1.1 * cos(2 * a), t) + 1.3 * sin(t * PI);
const roof = (a, t, dy = 0) => {
  const p = O.p(a, TIP[4]),
    q = OP.p(a);
  return [mix(p[0], q[0], t), roofY(a, t) + dy, mix(p[1], q[1], t)];
};
const track = (r, n = 24, hl = 42.195) => {
  const L = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * PI;
    L.push([cos(a) * r, -hl - sin(a) * r]);
  }
  for (let i = 0; i <= n; i++) {
    const a = PI + (i / n) * PI;
    L.push([cos(a) * r, hl - sin(a) * r]);
  }
  return L;
}; // counter-clockwise from above, starts east

function field(mb, lod, rng) {
  mb.setSeed(1);
  const An = I.angles(lod ? 36 : 96),
    R3 = (r, y) => {
      const L = track(r, lod ? 10 : 24).map(([x, z]) => [x, y, z]);
      L.push(L[0]);
      return L;
    };
  patch(
    mb,
    An.slice(0, -1).map((a) => I.p(a, -0.02)),
    0.03,
    0x86c9b4,
    M.COURT,
  );
  mb.use(0x49a58f, M.COURT);
  strip(mb, R3(46.3, 0.06), R3(36.5, 0.06));
  patch(mb, track(36.5, lod ? 10 : 24), 0.06, 0x7cc47a, M.COURT); // green track, inner D areas
  const n = lod ? 7 : 14,
    w = 105 / n;
  for (let i = 0; i < n; i++)
    patch(mb, rect(-34, -52.5 + i * w, 34, -52.5 + (i + 1) * w), 0.09, i & 1 ? 0x9ad477 : 0x84c566, M.GRASS);
  if (lod) return;
  mb.use(0x93d2c2, M.PLAIN);
  for (let i = 0; i <= 8; i++) {
    const r = 36.7 + i * 1.18;
    strip(mb, R3(r + 0.11, 0.085), R3(r - 0.11, 0.085));
  } // lane lines: broad and soft, or the far bend breaks up into dots
  for (const [x0, z0, x1, z1] of [
    [-46.1, 42, -36.7, 42.25],
    [-46.1, -42.3, -36.7, -42.05],
    [36.7, -42.3, 46.1, -42.05],
    [36.7, 20, 46.1, 20.12],
  ])
    patch(mb, rect(x0, z0, x1, z1), 0.11, 0xf8f8f4, M.PLAIN);
  const Y = 0.115,
    line = (x0, z0, x1, z1) => patch(mb, rect(x0 - 0.12, z0 - 0.12, x1 + 0.12, z1 + 0.12), Y, 0xe6f1dc, M.PLAIN); // twice the real width and not pure white: thinner lines shimmer across the bowl
  for (const z of [-52.4, 0, 52.4]) line(-33.9, z, 33.9, z);
  for (const x of [-33.9, 33.9]) {
    line(x, -52.1, x, -0.3);
    line(x, 0.3, x, 52.1);
  }
  const circ = (cx, cz, r, a0, a1, k) => {
    const A = [],
      B = [];
    for (let i = 0; i <= k; i++) {
      const a = mix(a0, a1, i / k);
      A.push([cx + cos(a) * (r + 0.12), Y, cz - sin(a) * (r + 0.12)]);
      B.push([cx + cos(a) * (r - 0.12), Y, cz - sin(a) * (r - 0.12)]);
    }
    mb.use(0xe6f1dc, M.PLAIN);
    strip(mb, A, B);
  };
  circ(0, 0, 9.15, 0.02, PI - 0.02, 24);
  circ(0, 0, 9.15, PI + 0.02, TAU - 0.02, 24);
  for (const s of [-1, 1]) {
    const z = 52.4 * s,
      q = (d) => z - d * s,
      L = (x0, a, x1, b) => line(x0, min(a, b), x1, max(a, b));
    for (const [hw, dp] of [
      [20.16, 16.5],
      [9.16, 5.5],
    ]) {
      L(-hw, q(dp), hw, q(dp));
      for (const x of [-hw, hw]) L(x, q(0.3), x, q(dp - 0.3));
    }
    circ(0, q(11), 9.15, s > 0 ? 0.65 : PI + 0.65, s > 0 ? PI - 0.65 : TAU - 0.65, 14);
    mb.use(0xfafaf5).tube(
      [
        [-3.66, 0.09, z],
        [-3.66, 2.44, z],
        [3.66, 2.44, z],
        [3.66, 0.09, z],
      ],
      0.07,
      6,
    );
    mb.beam([-3.66, 2.4, z], [-3.66, 0.12, z + 2 * s], 0.05).beam([3.66, 2.4, z], [3.66, 0.12, z + 2 * s], 0.05);
    mb.use(0xffffff, M.MESH)
      .quad([-3.6, 0.1, z + 2 * s], [3.6, 0.1, z + 2 * s], [3.6, 2.4, z + 0.08 * s], [-3.6, 2.4, z + 0.08 * s])
      .quad([3.6, 0.1, z + 2 * s], [-3.6, 0.1, z + 2 * s], [-3.6, 2.4, z + 0.08 * s], [3.6, 2.4, z + 0.08 * s]);
    // field events: shot circle and mats in the D, long jump beside the straight, high jump bow
    mb.use(0xe8ecef, M.CONCRETE).cyl(-14 * s, 0.085, 62 * s, 1.1, 0.05, 18);
    patch(
      mb,
      [
        [-14 * s, 63.5 * s],
        [-20 * s, 72 * s],
        [-8 * s, 72 * s],
      ],
      0.09,
      0xf3dfae,
      M.SAND,
    );
    patch(mb, rect(48 * s - 0.65, -34, 48 * s + 0.65, 18), 0.06, 0x3f8f9c, M.COURT);
    patch(mb, rect(48 * s - 1.5, 19, 48 * s + 1.5, 28), 0.06, 0xf3dfae, M.SAND);
    mb.use(0x6d9fd8).box(12 * s - 2.6, 0.085, 60 * s - 1.8, 12 * s + 2.6, 0.75, 60 * s + 1.8);
    mb.use(0xe58a7a)
      .cbox(12 * s - 3, 0.085, 58 * s, 0.08, 1.9, 0.08)
      .cbox(12 * s + 3, 0.085, 58 * s, 0.08, 1.9, 0.08)
      .cbox(12 * s, 1.8, 58 * s, 5.9, 0.05, 0.05, 'xXyYzZ');
  }
  for (let l = 0; l < 8; l++)
    for (let h = 0; h < 10; h++) {
      const x = 37.25 + l * 1.19,
        z = -36 + h * 8.5;
      mb.use(h & 1 ? 0xf4f1ea : 0xf6c95a)
        .box(x - 0.5, 0.86, z - 0.03, x + 0.5, 1.02, z + 0.03, 'xXYyzZ')
        .use(0x8b98a8)
        .box(x - 0.48, 0.09, z - 0.04, x - 0.42, 0.86, z + 0.3, 'xXzZ')
        .box(x + 0.42, 0.09, z - 0.04, x + 0.48, 0.86, z + 0.3, 'xXzZ');
    }
  for (let i = 0; i < 9; i++) person(mb, -(37.2 + (i % 8) * 1.19), 0.085, 8 + i * 2.1, 0, rng);
  for (let i = 0; i < 22; i++) person(mb, rng.gauss(0, 15), 0.115, rng.gauss(0, 21), rng.f(0, 6), rng);
  for (let i = 0; i < 14; i++) person(mb, rng.f(-22, 22), 0.085, rng.sign() * rng.f(55, 66), rng.f(0, 6), rng);
}

function bowl(mb, lod, rng) {
  const N = lod ? 32 : 96,
    An = I.angles(N),
    ring = (t, y) =>
      An.map((a) => {
        const p = at(a, t);
        return [p[0], y, p[1]];
      });
  const T = [
    [0.02, 0.36, 1.7, 0.36, 22],
    [0.4, 0.615, 12.2, 0.47, 14],
    [0.64, 0.92, 22.9, 0.56, 18],
  ]; // t0, t1, y0, rise, rows
  const inn = (A, B, o = {}) =>
    strip(mb, A.slice().reverse(), B.slice().reverse(), { ...o, col: o.col && ((i) => o.col(N - 1 - i)) }); // same rule, but the surface faces the field
  const ridge = (a, f, k) => 0.42 * k + 0.2 * sin(a * 3 + k * 1.9) + 0.09 * sin(a * 7 + k * 4) - f,
    tone = (a, f, r) => {
      let c = 0;
      if (ridge(a, f, 1) < 0) c = 1;
      if (ridge(a, f, 1.55) < 0) c = 2;
      if (ridge(a, f, 2.05) < 0) c = 3;
      return r < 0.17 ? 4 : r < 0.3 ? 5 : r < 0.42 ? min(3, c + 1) : c;
    }; // seats: hills in green under a cream sky
  mb.setSeed(2).use(0xcfd8de, M.CONCRETE);
  strip(mb, ring(0.02, 1.7), ring(0.02, 0.03)); // front wall, facing the field
  T.forEach(([t0, t1, y0, rise, rows], k) => {
    const f0 = [0, 0.4, 0.68][k],
      f1 = [0.4, 0.66, 1][k],
      dt = (t1 - t0) / rows,
      yT = y0 + rise * rows;
    mb.setSeed(3 + k);
    if (lod) {
      mb.use(0xffffff, M.PLAIN);
      for (let j = 0; j < 2; j++) {
        const a = j / 2,
          b = (j + 1) / 2,
          f = mix(f0, f1, a + 0.25);
        inn(ring(mix(t0, t1, a), mix(y0, yT + 0.3, a)), ring(mix(t0, t1, b), mix(y0, yT + 0.3, b)), {
          col: (i) => mixHex(SEATS[tone(An[i], f, 0.9)], 0xdfd9c4, 0.4),
        });
      }
      return;
    }
    mb.use(0xcfd8de, M.CONCRETE);
    inn(ring(t0, y0), ring(t1, y0 + rise * rows));
    for (let r = 0; r < rows; r++) {
      const t = t0 + dt * r,
        y = y0 + rise * r,
        f = mix(f0, f1, r / rows);
      const m = 3,
        C = ring(t + dt * 0.5, y + 0.42),
        D = ring(t + dt * 0.78, y + 0.42),
        E = ring(t + dt * 0.86, y + 0.86),
        P = (R, i, u) => [mix(R[i][0], R[i + 1][0], u), R[i][1], mix(R[i][2], R[i + 1][2], u)];
      mb.mat(M.PLAIN);
      for (let i = 0; i < N; i++)
        for (let j = 0; j < m; j++) {
          if (i % 4 === 0 && j === 0) continue;
          const u0 = j / m + 0.012,
            u1 = (j + 1) / m - 0.012;
          mb.color(SEATS[tone((An[i] + An[i + 1]) / 2 + j * 0.02, f, rng.next())]);
          const p0 = P(D, i, u0),
            p1 = P(D, i, u1);
          mb.quad(P(C, i, u1), P(C, i, u0), p0, p1).quad(p1, p0, P(E, i, u0), P(E, i, u1));
        }
      const F = ring(t + dt * 0.02, y + rise * 0.55),
        H = ring(t + dt * 0.98, y + rise * 0.55),
        F0 = ring(t + dt * 0.02, y); // aisle steps
      for (let i = 0; i < N; i += 4) {
        mb.use(0xf3e7c4, M.PLAIN).quad(P(F, i, 0.3), P(F, i, 0.03), P(H, i, 0.03), P(H, i, 0.3));
        mb.use(0xc9b48c).quad(P(F0, i, 0.3), P(F0, i, 0.03), P(F, i, 0.03), P(F, i, 0.3));
      }
    }
  });
  const y1 = 1.7 + 0.36 * 22,
    y2 = 12.2 + 0.47 * 14,
    y3 = 22.9 + 0.56 * 18;
  mb.setSeed(7);
  mb.use(0xe2d8c8, M.PAVING);
  inn(ring(0.36, y1), ring(0.415, y1));
  mb.use(0xeaf0f2, M.STORE_GLASS);
  inn(ring(0.415, y1), ring(0.415, 11.6), { bays: 96 });
  mb.use(WHITE, M.CONCRETE);
  inn(ring(0.4, 11.6), ring(0.4, 13.1));
  inn(ring(0.415, 11.6), ring(0.4, 11.6));
  if (!lod) (inn(ring(0.4, 13.1), ring(0.403, 13.1)), inn(ring(0.403, 13.1), ring(0.403, 12.2)));
  mb.use(0xe2d8c8, M.PAVING);
  inn(ring(0.615, y2), ring(0.65, y2));
  mb.use(0xe3edf3, M.CURTAIN_WARM);
  inn(ring(0.65, y2), ring(0.65, 22.4), { bays: 144 });
  mb.use(WHITE, M.CONCRETE);
  inn(ring(0.64, 22.4), ring(0.64, 24.1));
  inn(ring(0.65, 22.4), ring(0.64, 22.4));
  if (!lod) (inn(ring(0.64, 24.1), ring(0.643, 24.1)), inn(ring(0.643, 24.1), ring(0.643, 23.2)));
  mb.use(0xe2d8c8, M.PAVING);
  inn(ring(0.92, y3), ring(0.97, y3));
  mb.use(0xd9c7a8, M.WOOD_LATTICE);
  inn(
    An.map((a) => {
      const p = at(a, 0.97);
      return [p[0], y3, p[1]];
    }),
    An.map((a) => {
      const p = at(a, 0.97);
      return [p[0], eave(4)(a) + 1.4, p[1]];
    }),
    { bays: 120, floors: 1 },
  );
  if (!lod) {
    mb.setSeed(8);
    const F = (i) =>
      An.map((a) => {
        const p = at(a, 0.0165);
        return [p[0], i, p[1]];
      });
    mb.use(0x3f6fb4, M.EMISSIVE, 70);
    inn(F(0.5), F(1.35), {
      col: (i) => [0x4c86d0, 0x58b0a8, 0x7cc47a, 0x4c86d0, 0xf0c65a, 0xe58a7a][Math.floor(i / 4) % 6],
    }); // LED boards at the front wall
    for (const [t, y] of [
      [0.0215, 1.7],
      [0.4015, 13.1],
      [0.6415, 24.1],
    ]) {
      const R = ring(t, y);
      mb.use(WHITE, M.PLAIN);
      for (let i = 0; i < N; i++)
        mb.beam([R[i][0], y + 0.42, R[i][2]], [R[i + 1][0], y + 0.42, R[i + 1][2]], 0.05, 0.05, false).cbox(
          R[i][0],
          y,
          R[i][2],
          0.05,
          0.4,
          0.05,
          'xXzZ',
        );
    }
  }
}

function roofs(mb, lod) {
  const N = lod ? 36 : 144,
    An = O.angles(N),
    R = (t, dy) => An.map((a) => roof(a, t, dy));
  mb.setSeed(10);
  const cut = 0.64;
  mb.use(0xf2f5f4, M.ROOF_METAL);
  const K = lod ? 3 : 6;
  for (let k = 0; k < K; k++) strip(mb, R((cut * k) / K, 0), R((cut * (k + 1)) / K, 0));
  mb.setSeed(11).use(0xb9dcf2, M.GLASS_ROOF);
  for (let k = 0; k < 2; k++) strip(mb, R(mix(cut, 1, k / 2), 0), R(mix(cut, 1, (k + 1) / 2), 0));
  mb.setSeed(12).use(WHITE, M.METAL_PANEL);
  strip(mb, R(0, -0.55), R(0, 0));
  strip(mb, R(1, 0), R(1, -1.3)); // rim fascia, inner lip
  mb.setSeed(13).use(0xb08d64, M.EMISSIVE);
  const U = lod ? [0.2, 1] : [0.2, 0.4, cut, 0.82, 1];
  for (let k = 0; k < U.length - 1; k++) {
    if (U[k] >= cut) mb.use(0xd5e8f3, M.GLASS_ROOF);
    strip(mb, R(U[k + 1], -0.5), R(U[k], -0.5));
  }
  if (lod) {
    mb.setSeed(15).use(0x5e8fc2, M.SOLAR);
    for (let g = 0; g < 8; g++)
      for (let j = 0; j < 2; j++) {
        const a = (g + 0.22 + j * 0.39) / 8,
          b = a + 0.39 / 8,
          q = (u, t) => roof(u * TAU, t, 0.5);
        mb.quad(q(a, 0.4), q(b, 0.4), q(b, 0.6), q(a, 0.6));
      }
    for (const e of [-1, 1]) {
      const y = roofY(PI / 2, 1),
        z = e * 86,
        w = e * 14;
      mb.use(0xffffff, M.SCREEN).quad(
        [w, y - 10.5, z],
        [-w, y - 10.5, z],
        [-w, y - 2.5, z],
        [w, y - 2.5, z],
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
      );
    }
    return;
  }
  const nt = 72,
    At = O.angles(nt, 0.5);
  for (let i = 0; i < nt; i++) {
    const a = At[i];
    mb.setSeed(14 + (i & 1)).use(0xdfe6ea, M.PLAIN);
    for (let k = 0; k < 6; k++)
      mb.beam(roof(a, 0.01 + k * 0.163, 0.1), roof(a, 0.01 + (k + 1) * 0.163, 0.1), 0.28, 0.3, false);
    const T = [0.24, 0.34, 0.45, 0.56, 0.67, 0.78, 0.89, 0.985],
      dp = (t) => (t < 0.34 ? mix(1.6, 4.4, (t - 0.24) / 0.1) : mix(4.4, 1.1, (t - 0.34) / 0.65));
    mb.use(WOOD2, M.WOOD);
    for (let k = 0; k < T.length - 1; k++) {
      const p = roof(a, T[k], -0.75),
        q = roof(a, T[k + 1], -0.75),
        r = roof(a, T[k], -0.75 - dp(T[k])),
        s = roof(a, T[k + 1], -0.75 - dp(T[k + 1]));
      mb.use(0xc79a68, M.WOOD)
        .beam(p, q, 0.34, 0.4, false)
        .beam(r, s, 0.38, 0.44, k === T.length - 2);
      mb.use(WHITE, M.PLAIN)
        .beam(k & 1 ? p : r, k & 1 ? s : q, 0.16, 0.16, false)
        .beam(q, s, 0.13, 0.13, false);
    }
    const c = roof(a, 0.34, -5.1),
      b = at(a, 0.945);
    mb.use(WHITE, M.PLAIN).beam([b[0], 33.8, b[1]], c, 0.6, 0.6, false);
  }
  for (const t of [0.34, 0.67]) {
    const L = At.map((a) => roof(a, t, -0.75 - (t < 0.4 ? 4.4 : 2.7)));
    mb.use(0xc79a68, M.WOOD);
    for (let i = 0; i < nt; i++) mb.beam(L[i], L[i + 1], 0.24, 0.3, false);
  }
  mb.setSeed(15).use(0x5e8fc2, M.SOLAR);
  for (let i = 0; i < nt; i++)
    if (i % 9 > 1) {
      const Q = (u, t) => {
        const a = mix(At[i], At[i + 1], u);
        return roof(a, t, 0.16);
      };
      for (const [t0, t1] of [
        [0.4, 0.49],
        [0.51, 0.6],
      ])
        mb.quad(Q(0.09, t0), Q(0.91, t0), Q(0.91, t1), Q(0.09, t1), [
          [0, 0],
          [8, 0],
          [8, 6],
          [0, 6],
        ]);
    }
  mb.setSeed(15).use(0xc79a68, M.WOOD);
  for (const [t, h] of [
    [0.02, 0.5],
    [0.625, 0.5],
  ]) {
    strip(mb, R(t, 0), R(t, h));
    strip(mb, R(t, h), R(t + 0.012, h));
    strip(mb, R(t + 0.012, h), R(t + 0.012, 0));
  }
  // inner lip: walkway with floodlight banks
  mb.setSeed(16).use(0xc3ced8, M.PLAIN);
  strip(mb, R(1.012, -1.35), R(0.985, -1.35));
  for (let i = 0; i < nt; i += 2) {
    const a = At[i],
      p = roof(a, 1.018, -1.2),
      n = OP.nrm(a);
    mb.push().translate(p[0], p[1], p[2]).rotateY(atan2(-n[0], -n[1]));
    mb.use(0x8b98a8).box(-2, -0.9, -0.1, 2, 0.1, 0.18, 'xXYyzZ');
    mb.use(0xfffbe8, M.EMISSIVE, 90);
    for (let k = 0; k < 4; k++) mb.box(-1.85 + k * 0.95, -0.75, 0.22, -1 + k * 0.95, -0.05, 0.23, 'Z');
    mb.pop();
    if (i % 4 === 0) halo(mb.light, p[0] - n[0] * 0.7, p[1] - 0.4, p[2] - n[1] * 0.7, 4.5, 0xf2f6ff, 0.5);
  }
  for (const s of [-1, 1]) {
    const a = s > 0 ? -PI / 2 : PI / 2,
      y = roofY(a, 1),
      z = s * 86.5;
    mb.setSeed(17)
      .use(0x55698c, M.PLAIN)
      .box(-15, y - 11, z - 0.6, 15, y - 2, z + 0.6, 'xXYyzZ');
    mb.use(0xffffff, M.SCREEN).setSeed(18 + s);
    const Z = z - s * 0.64,
      e = s > 0 ? 1 : -1;
    mb.quad(
      [14.4 * e, y - 10.5, Z],
      [-14.4 * e, y - 10.5, Z],
      [-14.4 * e, y - 2.5, Z],
      [14.4 * e, y - 2.5, Z],
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    );
    mb.use(0xb9c6d1, M.PLAIN);
    for (const x of [-12, -4, 4, 12]) mb.cbox(x, y - 2, z, 0.3, 1.6, 0.3, 'xXzZ');
  }
}

function eaves(mb, lod, rng) {
  const N = lod ? 36 : 144,
    An = O.angles(N);
  mb.setSeed(20).use(0xeee6d8, M.SHOPFRONT);
  loft(
    mb,
    O,
    An,
    [
      [WALL[0], 0],
      [WALL[0], eave(0)],
    ],
    { bays: 144 },
  );
  for (let k = 0; k < 5; k++) {
    const w = WALL[k],
      e = TIP[k],
      y = eave(k),
      t = TILT[k],
      F = 0.55,
      nx = WALL[k + 1];
    mb.setSeed(21 + k * 3).use(0x917049, M.EMISSIVE);
    loft(mb, O, An, [
      [w, y],
      [e, eave(k, t)],
    ]);
    if (k < 4) {
      mb.use(WHITE, M.PLAIN);
      loft(
        mb,
        O,
        An,
        lod
          ? [
              [e, eave(k, t)],
              [e, eave(k, t + F)],
            ]
          : [
              [e, eave(k, t)],
              [e, eave(k, t + F)],
              [e - 0.35, eave(k, t + F)],
            ],
      );
      mb.setSeed(22 + k * 3).use(0x7fbf63, M.LEAVES);
      loft(
        mb,
        O,
        An,
        lod
          ? [
              [e, eave(k, t + F)],
              [e - 0.2, eave(k, t + F + 0.6)],
              [e - 1.4, eave(k, t + F)],
            ]
          : [
              [e - 0.35, eave(k, t + F)],
              [e - 0.4, eave(k, t + F + 0.45)],
              [e - 1.35, eave(k, t + F + 0.5)],
              [e - 1.4, eave(k, t + F)],
            ],
      ); // hedge along the planted walk
      mb.use(0xe2cfae, M.PAVING);
      loft(mb, O, An, [
        [e - 1.4, eave(k, t + F)],
        [nx, eave(k, t + F)],
      ]);
      mb.setSeed(23 + k * 3).use(k & 1 ? 0xf0e6d4 : 0xdcb98c, k & 1 ? M.CURTAIN_WARM : M.WOOD_LATTICE);
      loft(
        mb,
        O,
        An,
        [
          [nx, eave(k, t + F)],
          [nx, eave(k + 1)],
        ],
        { bays: 168, floors: 2 },
      );
    }
    if (lod) continue;
    {
      const nv = 240,
        Av = O.angles(nv, 0.5);
      if (k < 4)
        for (let i = 0; i < nv; i++) {
          const a = Av[i];
          O.frame(mb, a, nx);
          mb.setSeed(23 + k * 3)
            .use(i % 3 ? 0xc79a68 : WOOD, M.WOOD)
            .box(-0.13, eave(k, t + F)(a), 0.04, 0.13, eave(k + 1)(a) + 0.03, 0.62, 'xXZ');
          mb.pop();
        }
    }
    const nb = 540,
      Ab = O.angles(nb, 0.5);
    mb.setSeed(22 + k * 3);
    for (let i = 0; i < nb; i++) {
      const a = Ab[i],
        p = O.p(a, w + 0.5),
        q = O.p(a, e - 0.3),
        d = 0.2,
        sl = t / (e - w);
      mb.use(i % 5 ? WOOD : 0xe4c79e, M.WOOD).beam(
        [p[0], y(a) + 0.5 * sl - d, p[1]],
        [q[0], y(a) + t - 0.3 * sl - d, q[1]],
        0.2,
        0.34,
        false,
      );
    }
    const np = 48,
      Ap = O.angles(np, 0.5),
      yb = k ? eave(k - 1, TILT[k - 1] + F) : () => 0,
      dp = k ? min(WALL[k] + 2.4, TIP[k - 1] - 1.9) : 4.4;
    for (let i = 0; i < np; i++) {
      const a = Ap[i],
        sl = (t * (dp - w)) / (e - w);
      O.frame(mb, a, dp);
      mb.use(k ? 0xf4f1ea : 0xe6d2b0, k ? M.PLAIN : M.WOOD).box(
        -0.22,
        yb(a),
        -0.22,
        0.22,
        y(a) + sl - 0.05,
        0.22,
        'xXzZ',
      );
      if (!k) mb.use(CONC, M.STONE).box(-0.45, 0, -0.45, 0.45, 0.5, 0.45);
      mb.pop();
    }
    if (k < 4) {
      for (let i = 0; i < 68; i++) {
        const a = ((i + rng.f(0.2, 0.8)) / 68) * TAU,
          p = O.p(a, e - 0.85);
        shrub(mb, p[0], y(a) + t + F + 0.25, p[1], rng.f(0.45, 0.75), rng);
      }
      for (let i = 0; i < 22; i++) {
        const a = rng.f(0, TAU),
          p = O.p(a, mix(nx + 0.5, e - 1.9, rng.next()));
        if (abs(((a / TAU) * np) % 1) < 0.02) continue;
        person(mb, p[0], y(a) + t + F, p[1], a + rng.f(0, 3), rng);
      }
    }
  }
}

function gates(mb, lod) {
  // four halls: stone portal, glass doors, canopy of battens; the south one carries the name
  for (const [a, main] of [
    [-PI / 2, 1],
    [PI / 2, 0],
    [0, 0],
    [PI, 0],
  ]) {
    O.frame(mb, a, 0);
    const w = main ? 17 : 11,
      z = 9.4;
    mb.setSeed(40);
    mb.use(0xf1ece0, M.STONE)
      .box(-w, 0, 0.6, -w + 1.6, 7.2, z, 'xXZ')
      .box(w - 1.6, 0, 0.6, w, 7.2, z, 'xXZ')
      .box(-w, 5.3, z - 0.02, w, main ? 9.3 : 7.2, z + 0.6, 'xXYyzZ');
    if (!lod) {
      mb.use(0x9cc7ea, M.GLASS).box(-w + 1.7, 0.02, 5.6, w - 1.7, 4.9, 5.7, 'Z');
      mb.use(WHITE, M.PLAIN);
      for (let x = -w + 2.8; x < w - 2; x += 2.2) mb.box(x - 0.07, 0.02, 5.74, x + 0.07, 4.9, 5.86, 'xXZ');
      mb.box(-w + 1.7, 2.5, 5.9, w - 1.7, 2.66, 5.98, 'yYZ');
      mb.use(WOOD, M.WOOD);
      for (let x = -w + 2.1; x < w - 1.8; x += 0.9) mb.box(x, 5.02, 5.9, x + 0.3, 5.26, z - 0.1, 'xXy');
      mb.use(0xfff0c8, M.EMISSIVE, 60).box(-w + 2, 4.95, 7.4, w - 2, 5.0, 7.6, 'yzZ');
    }
    if (main) {
      mb.setSeed(41).use(0x8a5a34, M.EMISSIVE);
      if (lod) mb.box(-8, 6.1, z + 0.7, 8, 8.5, z + 0.9, 'xXYyZ');
      else {
        text(mb, '国立竞技场', 0, 5.95, z + 0.61, 2.7, { depth: 0.3, th: 0.13 });
      }
    } else if (!lod) {
      mb.use(0x8a5a34, M.EMISSIVE);
      text(mb, a === 0 ? 'EAST GATE' : a > 3 ? 'WEST GATE' : 'NORTH GATE', 0, 5.7, z + 0.61, 1.1, {
        depth: 0.15,
        th: 0.16,
      });
    }
    mb.pop();
  }
}

function grounds(mb, lod, rng, out) {
  mb.setSeed(50);
  pad(mb, 290, 330, 0xe4ddcf);
  const seg = lod ? 48 : 96,
    An = O.angles(seg),
    ring = (d, y) => O.ring(An, d, y);
  const inPad = (x, z, m) => abs(x) < 145 - m && abs(z) < 165 - m,
    corner = (sx, sz, d, m) => {
      const L = [];
      for (let i = 0; i <= 14; i++) {
        const a = mix(0.5, 1.12, i / 14),
          p = O.p(a, d);
        L.push([min(145 - m, p[0]) * sx, min(165 - m, -p[1]) * sz]);
      }
      L.push(
        [22 * sx + (L[14][0] - 22 * sx) * 0.55, (165 - m) * sz],
        [(145 - m) * sx, (165 - m) * sz],
        [(145 - m) * sx, L[0][1]],
      );
      return L;
    };
  if (!lod) {
    mb.use(0xd6cdbb, M.PAVING);
    strip(mb, ring(8.6, 0.03), ring(7.6, 0.03));
    mb.use(0xcbb999);
    strip(mb, ring(12.6, 0.03), ring(12.1, 0.03));
  }
  const trees = [];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const poly = corner(sx, sz, 19, 3);
      if (lod) patch(mb, poly, 0.12, 0xa0cf78, M.GRASS);
      else bed(mb, poly);
      const flame = sx < 0 && sz > 0,
        pond = sx > 0 && sz > 0,
        clear = (x, z) =>
          (flame && hypot(x + 118, z - 138) < 15.5) ||
          (pond && hypot((x - 119) / 1.35, z - 140) < 12.5) ||
          (!flame && !pond && abs(abs(x) - 121) < 3.2 && abs(z) < 150);
      for (let t = 0, n = 0; t < 400 && n < 24; t++) {
        const x = sx * rng.f(70, 139),
          z = sz * rng.f(88, 159),
          a = atan2(-z, x),
          e = O.p(a),
          d = hypot(x, z) - hypot(e[0], e[1]);
        if (
          d < 23 ||
          clear(x, z) ||
          !inPad(x, z, 6) ||
          (abs(z) > 156 && abs(x) < 78) ||
          trees.some((q) => hypot(q[0] - x, q[1] - z) < 6.4)
        )
          continue;
        if (abs(x) < 84 && abs(z) < 140) continue;
        trees.push([x, z]);
        n++;
        const h = rng.f(8, 12.5);
        if (!lod || n % 2)
          tree(out, mb, x, lod ? 0.1 : 0.22, z, h, rng, lod, n % 5 === 0 ? 'sakura' : n % 7 === 0 ? 'pine' : 'round');
      }
    }
  for (const s of [-1, 1]) {
    const R = lod ? 25 : 8.2;
    for (let z = -78; z <= 78; z += R) {
      if (abs(z) < 15) continue;
      const x = s * 139.5;
      if (!lod) {
        bed(mb, rect(x - 1.1, z - 1.1, x + 1.1, z + 1.1), 0, 0.2, 0x8f6a4a, M.SOIL);
      }
      tree(out, mb, x, 0.18, z, rng.f(8, 10.5), rng, lod);
    }
  }
  if (lod) {
    mb.use(0x6fbcec, M.WATER_STILL).cyl(119, 0.12, 140, 12, 0.14, 12);
    mb.use(0xe8ecef, M.STONE)
      .cyl(-118, 0.1, 138, 13, 0.25, 14)
      .use(0xd98b66, M.PLAIN)
      .cyl(-118, 0.35, 138, 1.2, 8, 6, { r1: 2.8 })
      .use(0xffb060, M.EMISSIVE, 160)
      .cyl(-118, 8.4, 138, 1.8, 3, 6, { r1: 0.1 });
    return;
  }
  // flame court (south-west): seven bronze leaves around the bowl
  mb.setSeed(51)
    .use(0xe6dccb, M.STONE)
    .cyl(-118, 0.25, 138, 14, 0.22, 48)
    .use(0xcfd6db)
    .cyl(-118, 0.47, 138, 6, 0.3, 32)
    .cyl(-118, 0.77, 138, 4.6, 0.3, 32);
  mb.push().translate(-118, 1.07, 138);
  for (let i = 0; i < 7; i++) {
    mb.push().rotateY((i / 7) * TAU);
    mb.use(0xd39a5e, M.PLAIN);
    plate(
      mb,
      [
        [0.5, 0],
        [1.1, 0],
        [1.5, 2.6],
        [2.6, 5.4],
        [3.3, 8.4],
        [2.2, 6.6],
        [1.0, 3.4],
      ],
      0.4,
    );
    mb.pop();
  }
  mb.use(0xe2b176)
    .cyl(0, 4.8, 0, 0.7, 1.3, 14, { r1: 1.9, capBottom: true })
    .use(0xffb25a, M.EMISSIVE, 170)
    .cyl(0, 6.1, 0, 1.2, 1.1, 10, { r1: 1.0, cap: false })
    .cyl(0, 7.2, 0, 1.0, 2.4, 10, { r1: 0.05, cap: false });
  mb.pop();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.2;
    bench(mb, -118 + cos(a) * 11.5, 138 - sin(a) * 11.5, a - PI / 2, 0.47);
  }
  // pond garden (south-east): stone rim, water, arched bridge, pavilion
  const el = (k, n = 40) =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * TAU,
        r = 1 + 0.08 * sin(3 * a + 1) + 0.05 * sin(5 * a);
      return [119 + cos(a) * 15.5 * k * r, 140 + sin(a) * 11.4 * k * r];
    });
  mb.setSeed(52).use(0xcdd3d2, M.STONE).prism(el(1), 0.2, 0.42).use(0x5fb4e6, M.WATER_STILL).poly(el(0.93), 0.47);
  {
    const L = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      L.push([103 + 32 * t, 0.45 + 1.7 * sin(t * PI), 141]);
    }
    mb.use(WOOD2, M.WOOD);
    for (let i = 0; i < 10; i++) mb.beam(L[i], L[i + 1], 2.2, 0.2, false);
    for (const s of [-1.05, 1.05])
      railing(
        mb,
        L.map((p) => [p[0], p[1] + 0.09, p[2] + s]),
        { h: 0.95, hex: 0xc8705a, mid: 1, gap: 1.7 },
      );
  }
  for (let i = 0; i < 16; i++) {
    const a = ((i + rng.f(0.2, 0.8)) / 16) * TAU;
    mb.use(rng.pick([0xb9c2c4, 0xc9cfcd, 0xa9b4b8]), M.STONE).sphere(
      119 + cos(a) * 15.8,
      0.4,
      140 + sin(a) * 11.7,
      rng.f(0.4, 1.0),
      7,
      5,
      { sy: 0.7 },
    );
  }
  // north corners: stalls and seating lanes under the trees
  for (const s of [-1, 1]) {
    patch(mb, rect(s * 121 - 2.6, -161, s * 121 + 2.6, -104), 0.255, 0xe2cfae);
    for (const z of [-152, -138, -124])
      stall(mb, s * 125.6, z, (-s * PI) / 2, z === -138 ? 0xf2a65a : s > 0 ? 0x6fb4d8 : 0xe58a7a, rng);
    for (const z of [-145, -131, -117]) bench(mb, s * 117.6, z, (s * PI) / 2, 0.255);
    for (let i = 0; i < 9; i++) person(mb, s * 121 + rng.f(-2, 2), 0.255, rng.f(-156, -110), rng.f(0, 6), rng);
  }
  // forecourts on the axes: steps, flags, lamps, bollards, name stone
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++)
      flag(mb, s * (24 + i * 3.4), 161.4, 0, 9.5, [0xe58a7a, 0x6d9fd8, 0xf3cf6b, 0x8cc3a0, 0xb9a3dc][i % 5], 2.4, 0.3);
    for (const x of [14, 34, 54]) {
      lamp(mb, s * x, 157.5);
      lamp(mb, s * x, -157.5);
    }
    for (const z of [-90, -60, -30, 30, 60, 90]) lamp(mb, s * 135, z);
    hedge(mb, s * 144, -100, s * 144, -14, 0, 1.0, 0.9);
    hedge(mb, s * 144, 14, s * 144, 100, 0, 1.0, 0.9);
    for (let z = -66; z <= 66; z += 16.5) if (abs(z) > 14) bench(mb, s * 137.4, z, (-s * PI) / 2);
  }
  mb.setSeed(53).use(0x9fb0c0);
  for (const z of [-164, 164]) for (let x = -18; x <= 18; x += 2) mb.cyl(x, 0, z, 0.1, 0.8, 6);
  for (const x of [-144, 144]) for (let z = -12; z <= 12; z += 2) mb.cyl(x, 0, z, 0.1, 0.8, 6);
  for (let i = 0; i < 6; i++) patch(mb, rect(-13 + i * 4.5, 144, -10.8 + i * 4.5, 162), 0.03, 0xcfe0b8);
  for (let i = 0; i < 90; i++) {
    const a = rng.chance(0.45) ? -PI / 2 + rng.gauss(0, 0.16) : rng.f(0, TAU),
      p = O.p(a, rng.f(9.2, 17));
    if (!inPad(p[0], p[1], 1.5)) continue;
    person(mb, p[0], 0.03, p[1], rng.f(0, 6), rng);
  }
}

/** Floodlight: additive sheets in the colours of what they light, over pitch, track and stands. */
function floodlight(gl, lod) {
  const An = I.angles(lod ? 24 : 72),
    inner = (f, y) =>
      An.map((a) => {
        const p = I.p(a, -0.6);
        return [p[0] * f, y, p[1] * f];
      });
  veil(
    gl,
    [0.004, 0.35, 0.7, 0.99].map((f) => inner(f, 0.4)),
    [1, 1, 0.9, 0.7],
    0xb9ea9c,
    0.4,
  );
  for (const [t0, t1, y0, y1, k] of [
    [0.03, 0.355, 3.3, 11.2, 0.3],
    [0.41, 0.61, 13.8, 20.4, 0.24],
    [0.65, 0.915, 24.5, 34.6, 0.17],
  ])
    veil(
      gl,
      [t0, t1].map((q, j) =>
        An.map((a) => {
          const p = at(a, q);
          return [p[0], j ? y1 : y0, p[1]];
        }),
      ),
      [1, 0.55],
      0xe6efc8,
      k,
    );
}

export default {
  build(mb, lod, rng, { out }) {
    mb.light = lod ? null : out.mesh('glow');
    floodlight(out.mesh('glow'), lod);
    grounds(mb, lod, rng, out);
    field(mb, lod, rng);
    bowl(mb, lod, rng.fork('bowl'));
    eaves(mb, lod, rng.fork('eaves'));
    gates(mb, lod);
    roofs(mb, lod);
  },
};
