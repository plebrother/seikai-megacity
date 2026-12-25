// 苍岳寺: a mountain temple. A main hall on a tall timber stage, a three storey pagoda on its own mound, a gate and long stairs at the
// front right, a bell tower and a sub-hall in the back, a rock wall with a waterfall, a brook and a pond on the left.
// Local frame: y = 0 is the lower court, y = L (10) the temple terrace; +z is the valley side.
import { M } from '../../core/matids.js';
import { prepare, letters } from './power_station.js';
import { gardenTree, shrub } from '../../core/plantkit.js';
import {
  HC,
  patch,
  bar,
  steps,
  curvedRoof,
  gableDormer,
  plasterWall,
  post,
  bracket,
  railing,
  latticeWindow,
  paperScreen,
  doorLeaf,
  stoneLantern,
  paperLantern,
  postLantern,
  finial,
  guardian,
  cloudPine,
  basin,
  vermilionBridge,
  lathe,
} from './heritage-kit.js';

const { max, min, abs, hypot, round, cos, sin, PI } = Math,
  TAU = PI * 2,
  clamp = (v, a, b) => max(a, min(b, v)),
  lerp = (a, b, t) => a + (b - a) * t;
const L = 10,
  F = 11,
  BARK = 0x9c7b66,
  BARKR = 0x77594c,
  COP = 0x8fb8a6,
  COPR = 0x6c9686,
  TIMBER = 0xa97e5c,
  TIMBERD = 0x8a6248,
  ROCK = [0xb0b7ba, 0xb6bcbd, 0xabb3b7, 0xbabfbd];

// ------------------------------------------------------------------------------------------------ ground
const away = (x, z, r) => hypot(max(r[0] - x, 0, x - r[2]), max(r[1] - z, 0, z - r[3]));
const TERR = [-40, -52, 34, 40],
  MOUND = [11, -47, 33, -23],
  POOL = [-60, 6, -46, 20],
  POND = [-62, 43, -37, 66];
/** Terrain height of the pad. */
export function hill(x, z) {
  let h = z <= 40 ? L - away(x, z, TERR) * 0.75 : 6.4 - (z - 40) * 0.5 - away(x, 40, TERR) * 0.75;
  h = max(
    h,
    12 - away(x, z, MOUND) * 0.8,
    4.3 - away(x, z, [-61, 4, -45, 22]) * 1.05,
    x < -40 ? 10 - away(x, z, [-58, -24, -46, 0]) * 1.1 : 0,
  );
  h = min(h, 4.3 + away(x, z, POOL) * 1.2, 0.05 + away(x, z, POND) * 1.1);
  if (z > 20 && z < 43) h = max(h, brook(z) - 0.2 - max(0, abs(x + 55) - 3.4) * 0.8);
  return max(0, h);
}
const brook = (z) => 4.35 - clamp((z - 20) / 23, 0, 1) * 4.05;

const FLAT = [
  // paving on level ground: x0, z0, x1, z1, colour, material
  [-40, -52, 34, 40, HC.gravel, M.GRAVEL],
  [11, -47, 33, -23, HC.gravel, M.GRAVEL],
  [23, -18, 27, 40, HC.granite, M.PAVING],
  [12, 22, 23, 27, HC.granite, M.PAVING],
  [-32, -6, 23, -2, HC.granite, M.PAVING],
  [-22, -26, -18, -6, HC.granite, M.PAVING],
  [-38, -48, 6, -45, 0x9fd07a, M.GRASS],
  [-38, 10, -31, 34, 0x9fd07a, M.GRASS],
  [-2, -22, 9, -10, 0x9fd07a, M.GRASS],
  [-12, -20, -4, -12, HC.sand, M.SAND],
  [21, 62, 33, 75, HC.granite, M.PAVING],
  [-61, 69, 21, 72, HC.granite, M.PAVING],
  [33, 69, 61, 72, HC.granite, M.PAVING],
  [42, 46, 61, 69, HC.gravel, M.GRAVEL],
];
function terrain(mb, lod) {
  const st = lod ? 11 : 2.6,
    axis = (a, b, k) => {
      const c = [
          a,
          b,
          ...(k ? [40, 43] : [-40, 34]),
          ...(lod ? (k ? [62, 69, 72] : [21, 33, 42]) : []),
          ...FLAT.slice(0, lod ? 3 : 99).flatMap((r) => [r[k], r[k + 2]]),
        ].filter((v) => v >= a && v <= b),
        s = [...new Set(c)].sort((p, q) => p - q),
        o = [];
      for (let i = 0; i < s.length - 1; i++) {
        const n = max(1, round((s[i + 1] - s[i]) / st));
        for (let j = 0; j < n; j++) o.push(lerp(s[i], s[i + 1], j / n));
      }
      return [...o, b];
    };
  const X = axis(-65, 65, 0),
    Z = axis(-75, 75, 1),
    e = 0.002,
    lo = (v) => (abs(v - 40) < 1e-6 ? v + e : v),
    hi = (v) => (abs(v - 40) < 1e-6 ? v - e : v),
    G = [0x84c168, 0x88c46b, 0x8cc76f, 0x90ca73];
  for (let j = 0; j < Z.length - 1; j++)
    for (let i = 0; i < X.length - 1; i++) {
      const a = X[i],
        b = X[i + 1],
        c = Z[j],
        d = Z[j + 1],
        P = [
          [a, d],
          [b, d],
          [b, c],
          [a, c],
        ].map(([x, z]) => [x, hill(x, z === c ? lo(z) : hi(z)), z]),
        h = P.map((p) => p[1]),
        sl = hypot((h[1] - h[0] + h[2] - h[3]) / 2 / (b - a), (h[3] - h[0] + h[2] - h[1]) / 2 / (d - c)),
        mx = (a + b) / 2,
        mz = (c + d) / 2;
      let hex = G[clamp(round(1.5 + sin(mx * 0.13 + 1.3 * sin(mz * 0.09)) + sin(mz * 0.17)), 0, 3)],
        mat = M.GRASS;
      if (sl > 1.6) {
        hex = ROCK[1];
        mat = M.STONE;
      } else if (sl > 0.78) hex = 0x74b45c;
      else if (sl < 0.01)
        for (const r of FLAT)
          if (mx > r[0] && mx < r[2] && mz > r[1] && mz < r[3] && (!lod || (r[2] - r[0] > 9 && r[3] - r[1] > 3))) {
            hex = r[4];
            mat = r[5];
          }
      mb.use(hex, mat).quad(
        ...P,
        P.map((p) => [p[0], p[2]]),
      );
    }
  mb.use(HC.stoneDark, M.STONE);
  const n = lod ? 5 : 26,
    R = [
      [-65, 75],
      [65, 75],
      [65, -75],
      [-65, -75],
    ];
  for (let s = 0; s < 4; s++)
    for (let i = 0; i < n; i++) {
      const [p, q] = [R[s], R[(s + 1) % 4]],
        A = [lerp(p[0], q[0], i / n), lerp(p[1], q[1], i / n)],
        B = [lerp(p[0], q[0], (i + 1) / n), lerp(p[1], q[1], (i + 1) / n)],
        o = (v) => hill(v[0], v[1]);
      const u = (v) => (v[1] > 74.9 ? -12 : -2 - 10 * clamp((v[1] + 20) / 95, 0, 1));
      mb.quad([A[0], u(A), A[1]], [B[0], u(B), B[1]], [B[0], o(B), B[1]], [A[0], o(A), A[1]]);
    }
}
/** Faceted rock: rings of an irregular polygon with ledges, moss on the top. */
function crag(mb, x, z, rx, rz, y0, y1, rng, lod = 0, moss = true) {
  const n = lod ? 5 : 8,
    m = lod ? 2 : max(2, round((y1 - y0) / 3)),
    a0 = rng.f(0, 6),
    J = Array.from({ length: n }, () => rng.f(0.86, 1.14)),
    P = [];
  let k = 1;
  for (let j = 0; j <= m; j++) {
    P.push(
      J.map((q, i) => {
        const a = a0 + (i / n) * TAU,
          r = k * q * rng.f(0.93, 1.07);
        return [x + cos(a) * rx * r, lerp(y0, y1, j / m) + (j === m || !j ? 0 : rng.f(-0.4, 0.4)), z - sin(a) * rz * r];
      }),
    );
    k *= rng.f(0.8, 0.97);
  }
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++) {
      const l = (i + 1) % n;
      mb.use(ROCK[(i * 3 + j) % 4], M.STONE).quad(P[j][i], P[j][l], P[j + 1][l], P[j + 1][i]);
    }
  mb.use(moss ? 0x86c26a : ROCK[1], moss ? M.GRASS : M.STONE);
  const c = [x, y1 + (moss ? 0.5 : 0.15), z];
  for (let i = 0; i < n; i++) mb.tri(P[m][i], P[m][(i + 1) % n], c);
}
/** Rock wall, the falls in two leaps, pool, brook and pond. */
function falls(mb, lod, rng) {
  for (const [x, z, a, b, h] of [
    [-60, -3, 4.5, 6, 17],
    [-46.5, -3, 5, 6, 18.5],
    [-53, -8, 6.5, 7, 21],
    [-58, -15, 6, 8, 18],
    [-48, -15, 6.5, 8, 19.5],
    [-53, -23, 7.5, 6, 15],
    [-43.5, 4.5, 3, 3.6, 11],
    [-61, 5, 2.6, 4, 9],
  ])
    crag(mb, x, z, a, b, 0, h, rng, lod);
  if (!lod)
    for (const [x, z, r, h] of [
      [-46, 9, 1.8, 6.4],
      [-45.8, 14, 1.4, 5.6],
      [-60.4, 11, 1.7, 6.2],
      [-60.8, 17, 1.4, 5.6],
      [-49, 21, 1.5, 5.5],
      [-58.6, 22, 1.6, 5.4],
      [-56.4, 3.4, 1.5, 6.4],
      [-49.4, 3.2, 1.6, 6.8],
    ])
      crag(mb, x, z, r, r, 2.5, h, rng, 0, false);
  const W = 0xdff3fb,
    sheet = (x0, x1, z, y1, y0, hex, bow) => {
      mb.use(hex);
      patch(mb, lod ? 1 : 6, lod ? 2 : 8, (i, j) => {
        const u = i / (lod ? 1 : 6),
          v = j / (lod ? 2 : 8);
        return [lerp(x0, x1, u) + (0.5 - u) * v * 0.7, lerp(y0, y1, v), z + bow * (1 - v * v) + 0.25 * sin(u * PI)];
      });
    };
  mb.use(ROCK[2], M.STONE).box(-56.5, 3, -3, -49.5, 11, 3.2);
  mb.use(0x9bd6ee, M.WATER_STILL).box(-55.6, 11.05, -3, -50.4, 11.12, 3.1, 'YZ');
  sheet(-54.9, -51.1, -1.2, 19.2, 11, W, 1.6);
  sheet(-55.4, -50.6, 3.3, 11.1, 4, W, 1.7);
  mb.use(0x9bd6ee).box(-54.6, 18.6, -4, -51.4, 19.25, -1.1, 'YZxX');
  if (!lod) {
    for (let k = 0; k < 9; k++) {
      const x = -54.4 + k * 0.36,
        w = rng.f(0.08, 0.2);
      sheet(x, x + w, -1.12, 19.1 - rng.f(0, 2), 11 + rng.f(0, 3), 0xb5dff2, 1.68);
    }
    for (let k = 0; k < 12; k++) {
      const x = -55 + k * 0.36,
        w = rng.f(0.08, 0.22);
      sheet(x, x + w, 3.4, 11 - rng.f(0, 2), 4 + rng.f(0, 2.5), 0xb5dff2, 1.78);
    }
    mb.use(0xf7fcfe);
    for (let k = 0; k < 11; k++)
      mb.sphere(-55.4 + k * 0.5, 4.3, 5.1 + rng.f(-0.3, 0.6), rng.f(0.35, 0.7), 7, 4, { sy: 0.6 });
    for (let k = 0; k < 6; k++)
      mb.sphere(-54.6 + k * 0.65, 11.15, 0.7 + rng.f(-0.2, 0.2), rng.f(0.25, 0.45), 6, 4, { sy: 0.6 });
  }
  mb.use(0x7cc8e8, M.WATER_STILL).box(-60, 4, 5.6, -46, 4.42, 20.4, 'Y');
  mb.use(0x8fd2ec, M.WATER_STILL);
  const n = lod ? 2 : 14,
    Y = (z) => brook(z) + 0.09,
    xc = (z) => -55 + sin((z - 20) * 0.28) * 0.7;
  patch(mb, 1, n, (i, j) => {
    const z = lerp(43.6, 20.2, j / n);
    return [xc(z) + (i ? 1.9 : -1.9), Y(z), z, i * 3.8, z];
  });
  if (!lod)
    for (let k = 0; k < 24; k++) {
      const z = 21 + k * 0.94,
        s = k % 2 ? 1 : -1,
        r = rng.f(0.5, 1);
      crag(mb, xc(z) + s * rng.f(2.3, 2.9), z, r, r, hill(-55, z) - 0.6, Y(z) + rng.f(0.2, 0.8), rng, 0, false);
      if (k % 5 === 2) {
        mb.use(0xf7fcfe);
        for (let q = 0; q < 4; q++) mb.sphere(xc(z) - 1.2 + q * 0.8, Y(z) + 0.02, z + 0.5, 0.36, 6, 4, { sy: 0.4 });
      }
    }
  // pond
  const P = Array.from({ length: lod ? 9 : 22 }, (_, i, A) => {
    const a = (i / (lod ? 9 : 22)) * TAU,
      r = 1 + 0.07 * sin(a * 3 + 1);
    return [-49.5 + cos(a) * 11.4 * r, 54.6 - sin(a) * 10.4 * r];
  });
  mb.use(0x5db4e2, M.WATER_STILL).poly(P, 0.24, true);
  if (lod) return;
  P.forEach(([x, z], i) => {
    if (abs(x + 44) < 3.4 && (z > 62 || z < 47)) return;
    const r = rng.f(0.7, 1.25);
    crag(mb, x, z, r, r * 0.9, -0.3, rng.f(0.5, 1.1), rng, 0, i % 4 === 0);
  });
  for (let i = 0; i < 16; i++) {
    const a = rng.f(0, 6.28),
      r = rng.f(2, 8),
      x = -51.5 + cos(a) * r * 0.8,
      z = 54.6 + sin(a) * r * 0.9;
    mb.use(rng.pick([0x5ba35a, 0x6fb45c])).cyl(x, 0.24, z, rng.f(0.3, 0.55), 0.05 + i * 0.002, 9, { a0: 0.4, a1: 6.1 });
    if (i % 3 === 0) mb.use(0xf2a9c0).cyl(x, 0.3, z, 0.05, 0.22, 6, { r1: 0.2, cap: true });
  }
  crag(mb, -56, 57, 2.4, 1.9, -0.2, 1.1, rng);
  cloudPine(mb, -56, 1.3, 57, 4.4, rng);
  for (const [x, z, a, c] of [
    [-49, 50, 0.4, 0xf26a45],
    [-47.6, 58, 2, 0xf8f4ee],
    [-52, 61, 3.6, 0xf26a45],
    [-48.6, 53, 5, 0xf0b440],
  ]) {
    mb.push().translate(x, 0.27, z).rotateY(a).use(c);
    mb.quad([-0.45, 0, 0], [0, 0, 0.13], [0.45, 0, 0], [0, 0, -0.13]);
    mb.tri([-0.42, 0, 0], [-0.7, 0, 0.16], [-0.7, 0, -0.16]);
    mb.pop();
  }
}
/** Stone retaining wall below the terrace edge, coping on top. */
function frontWall(mb, lod) {
  const X = lod ? [-51, -40, 34, 47] : [-52, -46, -40, -30, -20, -10, 0, 10, 23, 34, 40, 47],
    a = (x) => hill(x, 39.99) + 0.06,
    b = (x) => max(-0.2, hill(x, 40.05) - 0.5);
  mb.use(HC.stone, M.TATAMI_STONE);
  for (let i = 0; i < X.length - 1; i++) {
    const p = X[i],
      q = X[i + 1];
    mb.quad(
      [p, b(p), 41.1],
      [q, b(q), 41.1],
      [q, a(q), 40.25],
      [p, a(p), 40.25],
      [
        [p, b(p)],
        [q, b(q)],
        [q, a(q)],
        [p, a(p)],
      ],
    );
    mb.quad([p, a(p), 40.25], [q, a(q), 40.25], [q, a(q), 39.7], [p, a(p), 39.7]);
  }
  if (!lod)
    for (const [p, q] of [
      [-40, -30.4],
      [31.6, 34],
    ]) {
      mb.use(HC.stoneWarm, M.STONE).box(p, L, 39.72, q, L + 0.35, 40.3, 'xXYzZ');
      railing(
        mb,
        [
          [p + 0.3, L + 0.35, 40],
          [q - 0.2, L + 0.35, 40],
        ],
        { h: 1, hex: HC.red, cap: HC.gold },
      );
    }
}

// ------------------------------------------------------------------------------------------------ halls
const four = (x0, z0, x1, z1, fn) => {
  fn(x0, z1, x1, z1, 0);
  fn(x1, z1, x1, z0, 1);
  fn(x1, z0, x0, z0, 2);
  fn(x0, z0, x0, z1, 3);
};
/** Bays between a and b: fn(xa, za, xb, zb, index, count). */
const bays = (xa, za, xb, zb, n, fn, g = 0.3) => {
  const l = hypot(xb - xa, zb - za),
    ux = (xb - xa) / l,
    uz = (zb - za) / l,
    s = l / n;
  for (let i = 0; i < n; i++)
    fn(xa + ux * (i * s + g), za + uz * (i * s + g), xa + ux * ((i + 1) * s - g), za + uz * ((i + 1) * s - g), i, n);
};
/** Timber body: posts, white panels, ties, screens and doors on a floor at y, wall height h. n = bays per side [x, z]. */
function body(
  mb,
  x0,
  z0,
  x1,
  z1,
  y,
  h,
  n,
  { hex = TIMBERD, r = 0.24, wall = HC.white, doors = [0, 2], low = min(3, h * 0.62), metal = HC.gold } = {},
  lod,
) {
  mb.use(lod ? 0xe6dccd : wall, M.PLASTER).box(x0, y, z0, x1, y + h, z1, 'xXzZ');
  if (lod) {
    mb.use(hex).box(x0 - 0.12, y + low + 0.25, z0 - 0.12, x1 + 0.12, y + min(h - 0.1, low + 1.05), z1 + 0.12, 'xXzZ');
    four(x0, z0, x1, z1, (a, b, c, d) =>
      paperScreen(mb, lerp(a, c, 0.06), lerp(b, d, 0.06), lerp(a, c, 0.94), lerp(b, d, 0.94), y + 0.5, y + low, {}, 1),
    );
    return;
  }
  four(x0, z0, x1, z1, (a, b, c, d, s) => {
    const m = n[s & 1],
      ln = hypot(c - a, d - b);
    for (let i = 0; i < m; i++) post(mb, lerp(a, c, i / m), y, lerp(b, d, i / m), r, h, hex, 0, false);
    bays(
      a,
      b,
      c,
      d,
      m,
      (p, q, u, v, i) => {
        const mid = i === (m - 1) / 2;
        if (mid && doors.includes(s)) doorLeaf(mb, p, q, u, v, y + 0.12, y + low, { hex: 0x9a6a4c, metal, frame: hex });
        else if (abs(i - (m - 1) / 2) <= 1.2 || i % 2)
          paperScreen(mb, p, q, u, v, y + 0.55, y + low, { frame: hex, panel: 1.4 });
        else
          latticeWindow(
            mb,
            p + (u - p) * 0.12,
            q + (v - q) * 0.12,
            u - (u - p) * 0.12,
            v - (v - q) * 0.12,
            y + 0.95,
            y + low - 0.25,
            { frame: hex, bars: 0x7fa58a, pane: 0xd8c59a },
          );
      },
      r + 0.14,
    );
    mb.push()
      .translate(a, y, b)
      .rotateY(Math.atan2(-(d - b), c - a))
      .use(hex);
    for (const [p, q] of [
      [0.02, 0.3],
      [low + 0.24, 0.26],
      [h - 0.5, 0.36],
    ])
      mb.box(-r - 0.23, p, 0, ln + r + 0.23, p + q, r + 0.1, 'xXYyZ');
    mb.pop();
  });
}
/** Stone podium with steps on the listed sides: [side, half width]. */
function podium(mb, x0, z0, x1, z1, y0, y1, st, lod) {
  mb.use(HC.granite, M.STONE).box(x0, y0 - 0.3, z0, x1, y1, z1, 'xXzZ');
  mb.use(HC.stoneWarm, M.PAVING).box(x0, y0, z0, x1, y1, z1, 'Y');
  if (lod) return;
  four(x0, z0, x1, z1, (a, b, c, d, s) => {
    const w = st.find((q) => q[0] === s);
    if (!w) return;
    mb.push()
      .translate((a + c) / 2, 0, (b + d) / 2)
      .rotateY((s * PI) / 2);
    steps(mb, -w[1], w[1], 0.02, 0.02 + (y1 - y0) * 1.7, y1 - 0.02, y0);
    for (const q of [1, -1])
      mb.use(HC.stoneWarm, M.STONE).box(
        min(q * w[1], q * (w[1] + 0.35)),
        y0 - 0.1,
        0.02,
        max(q * w[1], q * (w[1] + 0.35)),
        y1 + 0.1,
        0.1 + (y1 - y0) * 1.75,
      );
    mb.pop();
  });
}

function mainHall(mb, lod) {
  const x0 = -28,
    x1 = 12,
    xc = -8,
    z0 = 14,
    z1 = 34,
    H = 8.15;
  mb.use(HC.stoneWarm, M.STONE).box(x0 - 1.6, L - 0.3, z0 - 1.6, x1 + 1.6, L + 0.4, 40, 'xXYz');
  mb.use(TIMBERD, M.WOOD).box(x0 - 1.4, F - 0.4, z0 - 1.4, x1 + 1.4, F - 0.02, 38.2, 'xXyz');
  mb.use(0xc39a72, M.WOOD).box(x0 - 1.4, F - 0.4, z0 - 1.4, x1 + 1.4, F, 38.2, 'Y');
  body(mb, x0, z0, x1, z1, F, H, [9, 5], { r: 0.34, hex: TIMBERD, low: 4.2, doors: [0, 1, 2] }, lod);
  for (let i = 0; i <= 9; i++) {
    const x = x0 + (i * 40) / 9;
    post(mb, x, F, 37.6, 0.36, H - (lod ? 0 : 0.86), TIMBER, lod, false);
    if (lod) continue;
    bracket(mb, x, F + H - 0.88, 37.6, 0, 0.62, 1, TIMBER, HC.white);
    mb.use(TIMBER).box(x - 0.16, F + H - 1.4, 34.3, x + 0.16, F + H - 0.95, 37.4, 'xXYy');
  }
  if (!lod) {
    mb.use(TIMBER)
      .box(x0 - 0.8, F + H - 1.45, 37.4, x1 + 0.8, F + H - 0.95, 37.8, 'xXYyzZ')
      .box(x0 - 0.6, F + H - 2.35, 37.46, x1 + 0.6, F + H - 2, 37.74, 'xXYyzZ');
    four(x0, z0, x1, z1, (a, b, c, d, s) => {
      if (!s) return;
      const m = s & 1 ? 5 : 9;
      for (let i = 0; i < m; i++)
        bracket(mb, lerp(a, c, i / m), F + H - 0.88, lerp(b, d, i / m), (s * PI) / 2, 0.6, 1, TIMBER, HC.white);
    });
    for (let i = 0; i < 9; i++) {
      const x = x0 + ((i + 0.5) * 40) / 9;
      if (abs(x - xc) < 4.5) continue;
      paperLantern(mb, x, F + H - 3.15, 37.6, 0.42, 1.15, { hex: i & 1 ? 0xfbeecb : 0xe2483a, day: 30 });
      mb.use(HC.ink).box(x - 0.02, F + H - 2.6, 37.58, x + 0.02, F + H - 2.35, 37.62, 'xXzZ');
    }
    paperLantern(mb, xc, F + H - 3.9, 37.2, 1.25, 2.9, { hex: 0xe2483a, day: 30, gold: HC.gold });
    mb.push()
      .translate(xc, F + H - 3.9, 38.42)
      .rotateX(PI / 2);
    mb.use(HC.ink).cyl(0, 0, 0, 0.92, 0.06, 24);
    mb.use(0xfbf6ea, M.EMISSIVE, 40).cyl(0, 0.05, 0, 0.84, 0.05, 24);
    mb.pop();
    letters(mb, '寺', xc, F + H - 4.45, 38.55, 1.1, 0, HC.ink);
    mb.use(HC.ink).box(xc - 0.05, F + H - 2.45, 37.15, xc + 0.05, F + H - 1.4, 37.25, 'xXzZ');
    // offering box, bell rope, banners
    mb.use(0x9a6a4c, M.WOOD).cbox(xc, F, 35.6, 3, 1, 1.2, 'xXzZ');
    mb.use(HC.ink).cbox(xc, F + 0.86, 35.6, 2.8, 0.03, 1, 'Y');
    mb.use(0x9a6a4c);
    for (let i = 0; i < 9; i++) mb.cbox(xc - 1.3 + i * 0.325, F + 0.9, 35.6, 0.12, 0.12, 1.1, 'xXY');
    mb.use(HC.gold).cbox(xc, F + 0.35, 36.21, 0.5, 0.4, 0.04, 'xXYyZ');
    for (const s of [1, -1]) {
      mb.use([0x5f9c7a, 0x6d5fa8][s > 0 ? 1 : 0]).box(
        xc + s * 3.4 - 0.5,
        F + 2,
        34.9,
        xc + s * 3.4 + 0.5,
        F + 5.8,
        34.95,
        'xXyzZ',
      );
    }
    for (const z of [18.2, 25.8]) for (const s of [1, -1]) postLantern(mb, s > 0 ? x1 + 1 : x0 - 1, F, z);
  }
  const rf = curvedRoof(
    mb,
    {
      x: xc,
      z: 25.8,
      y: 18.1,
      a: 23.4,
      b: 15.2,
      type: 'irimoya',
      inset: 6.6,
      rise: 10.4,
      over: 3.35,
      curve: 0.5,
      lift: 1,
      th: 0.55,
      hex: BARK,
      ridge: BARKR,
      mat: M.ROOF_SHINGLE,
      soffit: 0xc9a27c,
      fascia: 0xb98f68,
      gable: HC.white,
      board: TIMBERD,
      rib: 0,
      rafter: 0.8,
      rafterHex: TIMBERD,
      rw: 1.1,
      rh: 1.3,
      hipW: 0.6,
      hipH: 0.5,
      latticeHex: TIMBERD,
    },
    lod,
  );
  gableDormer(
    mb,
    {
      x: xc,
      z: 41.4,
      y: 18.7,
      hw: 6.2,
      rise: 2.7,
      depth: 8.5,
      kind: 'kara',
      hex: BARK,
      mat: M.ROOF_SHINGLE,
      ridge: BARKR,
      gable: HC.white,
      board: TIMBERD,
      soffit: 0xc9a27c,
      th: 0.35,
      wallDrop: 0.2,
    },
    lod,
  );
  mb.push().translate(xc, F + H - 0.35, 41.75);
  mb.use(HC.gold).cbox(0, -0.75, 0, 4.6, 1.9, 0.12, 'xXyYzZ');
  mb.use(0x2f4a78).cbox(0, -0.6, 0.02, 4.3, 1.6, 0.16, 'xXyYZ');
  mb.pop();
  if (!lod) letters(mb, '苍岳寺', xc, F + H - 0.75, 41.95, 1.15, 0, HC.gold);
  if (!lod)
    for (const x of [-11, -5.5, 0, 5.5, 11])
      for (const q of [1, -1]) {
        mb.push()
          .translate(xc + x, rf.ridgeY + 0.38, 25.8 + q * 0.5)
          .rotateX((q * PI) / 2);
        mb.use(HC.gold).cyl(0, 0, 0, 0.36, 0.14, 14);
        mb.use(BARKR).cyl(0, 0.13, 0, 0.2, 0.05, 12);
        mb.pop();
      }
  if (lod) return; // steps on the east side and at the back
  mb.push()
    .translate(x1 + 1.4, 0, 24.5)
    .rotateY(PI / 2);
  steps(mb, -2.6, 2.6, 0.02, 1.9, F - 0.03, L, { hex: 0xc39a72, mat: M.WOOD });
  mb.pop();
  mb.push()
    .translate(xc, 0, z0 - 1.4)
    .rotateY(PI);
  steps(mb, -2.6, 2.6, 0.02, 1.9, F - 0.03, L, { hex: 0xc39a72, mat: M.WOOD });
  mb.pop();
  const R = (p) =>
    railing(
      mb,
      p.map(([x, z]) => [x, F, z]),
      { h: 1, hex: HC.red, cap: HC.gold },
    );
  R([
    [x1 + 1.2, 38],
    [x1 + 1.2, 27.4],
  ]);
  R([
    [x1 + 1.2, 21.6],
    [x1 + 1.2, z0 - 1.2],
    [xc + 2.9, z0 - 1.2],
  ]);
  R([
    [xc - 2.9, z0 - 1.2],
    [x0 - 1.2, z0 - 1.2],
    [x0 - 1.2, 38],
  ]);
}

/** The timber stage: a forest of posts tied by through beams, plank deck, railing, two side pavilions. */
function stage(mb, lod) {
  const X0 = -30,
    X1 = 14,
    Z0 = 38.2,
    Z1 = 62.4,
    nx = lod ? 8 : 10,
    nz = lod ? 3 : 5,
    xs = Array.from({ length: nx + 1 }, (_, i) => X0 + 1 + (i * (X1 - X0 - 2)) / nx),
    zs = Array.from({ length: nz + 1 }, (_, i) => 42.4 + (i * 19) / nz),
    Y = [1.6, 3.7, 5.8, 7.9];
  mb.use(0xcda67c, M.WOOD).box(X0, F - 0.35, Z0, X1, F, Z1, 'Y');
  mb.use(TIMBER, M.WOOD).box(X0, F - 0.35, Z0, X1, F, Z1, 'xXyZ');
  zs.forEach((z, k) =>
    xs.forEach((x) => {
      const front = k === nz,
        g = front ? -12 : hill(x, z) - 0.4;
      mb.use(TIMBER, M.WOOD).cyl(x, g, z, 0.42, F - 0.95 - g, lod ? 4 : 10, { r1: 0.38, cap: false });
      if (!lod) mb.use(HC.stoneWarm, M.STONE).cyl(x, hill(x, z) - 0.5, z, 0.95, 0.75, 8, { r1: 0.7 });
    }),
  );
  const tie = (a, b, y, h, w, axis, c) =>
    axis === 'x' ? mb.box(a, y, c - w, b, y + h, c + w, 'xXyYzZ') : mb.box(c - w, y, a, c + w, y + h, b, 'xXyYzZ');
  mb.use(TIMBERD);
  for (const z of zs) {
    tie(X0 + 0.2, X1 - 0.2, F - 0.95, 0.42, lod ? 0.1 : 0.22, 'x', z);
    for (const y of Y)
      if (hill(-8, z) + 0.5 < y && (!lod || z !== zs[0])) tie(X0 + 0.3, X1 - 0.3, y, 0.36, 0.13, 'x', z);
  }
  if (lod) for (const x of [xs[0], xs[nx]]) for (const y of Y.slice(1)) tie(44, 61.9, y, 0.36, 0.13, 'z', x);
  else {
    for (const x of xs) {
      tie(40.6, Z1 - 0.15, F - 0.52, 0.15, 0.2, 'z', x);
      for (const y of Y) {
        const z = zs.find((q) => hill(-8, q) + 0.5 < y);
        if (z !== undefined) tie(z - 0.9, 62.1, y + 0.4, 0.34, 0.12, 'z', x);
      }
    }
    mb.use(0xe8dcc4);
    for (const x of xs) for (const y of Y) mb.box(x - 0.13, y + 0.39, 62.11, x + 0.13, y + 0.75, 62.16, 'xXyYZ');
    mb.use(TIMBERD);
    for (let z = 41.4; z < 62; z += 1.6)
      mb.box(X0 + 0.15, F - 0.36 - 0.14, z - 0.07, X1 - 0.15, F - 0.36, z + 0.07, 'yzZ');
    for (let i = 0; i < nx; i++)
      paperLantern(mb, (xs[i] + xs[i + 1]) / 2, F - 1.75, 61.4, 0.36, 0.95, {
        hex: i % 2 ? 0xfbeecb : 0xe2483a,
        day: 30,
      });
    for (const [x, z] of [
      [-25.6, 57.2],
      [-12.4, 57.2],
      [0.8, 57.2],
      [-19, 50],
      [-5.8, 50],
      [7.4, 50],
    ]) {
      mb.use(0x6f7f92).cbox(x + 1.6, hill(x, z) - 0.2, z, 0.5, 0.5, 0.4);
      mb.use(0xffe2a4, M.EMISSIVE, 40).cbox(x + 1.6, hill(x, z) + 0.31, z, 0.4, 0.06, 0.3, 'xXYzZ');
    }
    const u = F - 0.12;
    mb.use(TIMBERD)
      .box(X0 - 0.12, u - 0.45, Z0, X0 - 0.02, u, Z1 + 0.1, 'xyYzZ')
      .box(X1 + 0.02, u - 0.45, Z0, X1 + 0.12, u, Z1 + 0.1, 'XyYzZ')
      .box(X0 - 0.02, u - 0.45, Z1 + 0.02, X1 + 0.02, u, Z1 + 0.12, 'yYZ');
    railing(
      mb,
      [
        [X0 + 0.25, F, 39],
        [X0 + 0.25, F, Z1 - 0.25],
        [X1 - 0.25, F, Z1 - 0.25],
        [X1 - 0.25, F, 39],
      ],
      { h: 1.1, hex: HC.red, cap: HC.gold, r: 0.075, every: 2 },
    );
  }
  for (const x of [X0 + 5, X1 - 5]) {
    // pavilions
    if (!lod)
      for (const i of [-3, 3])
        for (const z of [44, 47.5, 51]) {
          post(mb, x + i, F, z, 0.2, 3.9, HC.red, 0, false);
          mb.use(HC.gold).cyl(x + i, F + 0.01, z, 0.23, 0.3, 10);
        }
    else for (const i of [-3, 3]) for (const z of [44, 51]) post(mb, x + i, F, z, 0.2, 3.9, HC.red, 1, false);
    const w = curvedRoof(
      mb,
      {
        x,
        z: 47.5,
        y: 14.45,
        a: 4.6,
        b: 5.1,
        axis: 'z',
        type: 'irimoya',
        inset: 2.1,
        rise: 2.7,
        over: 1.55,
        lift: 0.4,
        th: 0.28,
        hex: BARK,
        ridge: BARKR,
        mat: M.ROOF_SHINGLE,
        soffit: 0xc9a27c,
        board: HC.red,
        rib: 0,
        rafter: 0.5,
        rafterHex: HC.redDark,
        rw: 0.5,
        rh: 0.5,
        hipW: 0.3,
        hipH: 0.26,
      },
      lod,
    );
    if (lod) continue;
    mb.use(HC.red)
      .box(x - 3.2, w.wallTop - 0.75, 43.85, x + 3.2, w.wallTop - 0.4, 44.15, 'xXyYzZ')
      .box(x - 3.2, w.wallTop - 0.75, 50.85, x + 3.2, w.wallTop - 0.4, 51.15, 'xXyYzZ')
      .box(x - 3.14, w.wallTop - 0.73, 44.16, x - 2.86, w.wallTop - 0.42, 50.84, 'xXyY')
      .box(x + 2.86, w.wallTop - 0.73, 44.16, x + 3.14, w.wallTop - 0.42, 50.84, 'xXyY');
    for (const z of [44, 51])
      for (const i of [-1.5, 1.5]) paperLantern(mb, x + i, w.wallTop - 1.35, z, 0.3, 0.8, { hex: 0xfbeecb, day: 30 });
    mb.use(HC.red, M.WOOD)
      .cbox(x, F, 47.5, 4.4, 0.42, 1.5, 'xXYzZ')
      .cbox(x, F, 45.2, 4.4, 0.42, 0.6, 'xXYzZ')
      .cbox(x, F, 49.8, 4.4, 0.42, 0.6, 'xXYzZ');
  }
  if (lod) return;
  for (const x of [-20, -14, -8, -2, 4]) {
    mb.use(0xa97e5c, M.WOOD).cbox(x, F, 57.6, 2.2, 0.44, 0.55, 'xXYzZ');
    postLantern(mb, x + 3, F, 61.6, { h: 2.1, hex: HC.redDark, s: 0.85 });
  }
  for (const x of [-15, -1]) {
    mb.use(0x7a8790)
      .cbox(x, F, 61.2, 0.3, 1.2, 0.3)
      .push()
      .translate(x, F + 1.4, 61.25)
      .rotateX(-0.15)
      .cbox(0, 0, 0, 0.42, 0.3, 0.7, 'xXyYzZ')
      .pop();
  }
}

/** Three storey pagoda, 24 m to the tip. */
function pagoda(mb, x, z, y, lod) {
  mb.push().translate(x, 0, z);
  podium(
    mb,
    -5.6,
    -5.6,
    5.6,
    5.6,
    y,
    y + 1.1,
    [
      [0, 1.5],
      [1, 1.5],
      [2, 1.5],
      [3, 1.5],
    ],
    lod,
  );
  const S = [
    [3.6, 4.4, 7.1],
    [3.1, 3.3, 6.5],
    [2.6, 3.2, 5.9],
  ];
  let b = y + 1.1;
  S.forEach(([w, h, e], k) => {
    const last = k === 2,
      over = e - w,
      run = last ? e : e - S[k + 1][0] + 0.35,
      rise = last ? 3.5 : 1.75,
      T = b + h;
    body(
      mb,
      -w,
      -w,
      w,
      w,
      b,
      h,
      [3, 3],
      { hex: HC.red, r: 0.17, low: k ? 2.05 : 2.9, doors: k ? [] : [0, 1, 2, 3] },
      lod,
    );
    const q = over / run,
      wt = rise * ((1 - 0.42) * q + 0.42 * q * q) - 0.25,
      ey = T - wt;
    if (!lod)
      four(-w, -w, w, w, (a, c, d, f, s) => {
        for (let i = 0; i < 3; i++) {
          const px = lerp(a, d, i / 3),
            pz = lerp(c, f, i / 3);
          bracket(mb, px, T - 1.64, pz, (s * PI) / 2 - (i ? 0 : PI / 4), 0.72, 2, HC.red, HC.gold, !i);
        }
      });
    curvedRoof(
      mb,
      {
        y: ey,
        a: e,
        b: e,
        type: last ? 'pyramid' : 'skirt',
        run,
        rise,
        over,
        lift: 0.55,
        th: 0.3,
        hex: 0x6f88a4,
        ridge: 0x5b718c,
        soffit: HC.white,
        fascia: HC.red,
        rafterHex: HC.red,
        rafter: 0.42,
        rib: 0.42,
        disc: 0x5b718c,
        hipW: 0.3,
        hipH: 0.28,
        rw: 0.5,
        rh: 0.4,
      },
      lod,
    );
    if (!lod)
      for (const i of [1, -1])
        for (const j of [1, -1]) {
          const u = i * (e - 0.35),
            v = j * (e - 0.35),
            yy = ey + 0.1;
          mb.use(HC.gold);
          lathe(
            mb,
            u,
            v,
            [
              [0.02, yy - 0.72],
              [0.14, yy - 0.68],
              [0.11, yy - 0.4],
              [0.03, yy - 0.3],
              [0.03, yy],
            ],
            7,
          );
        }
    const n = S[k + 1];
    if (n) {
      const by = ey + rise - 0.12;
      b = by + 0.35;
      const g = n[0] + 0.95;
      mb.use(HC.red).box(-g, by, -g, g, b, g, 'xXyYzZ');
      if (!lod)
        railing(
          mb,
          [
            [-g + 0.1, b, g - 0.1],
            [g - 0.1, b, g - 0.1],
            [g - 0.1, b, -g + 0.1],
            [-g + 0.1, b, -g + 0.1],
            [-g + 0.1, b, g - 0.1],
          ],
          { h: 0.75, hex: HC.red, cap: HC.gold, every: 1.3, r: 0.045 },
        );
    } else finial(mb, 0, ey + rise + 0.25, 0, 6, lod);
  });
  mb.pop();
}

/** Two storey gate at the foot of the stairs. */
function gate(mb, x, z, lod) {
  mb.push().translate(x, 0, z);
  podium(
    mb,
    -7,
    -3.4,
    7,
    3.4,
    0,
    0.5,
    [
      [0, 3],
      [2, 3],
    ],
    lod,
  );
  const y = 0.5,
    w = 5.4,
    d = 2.2,
    h = 4.6;
  for (const s of [1, -1]) {
    const a = min(s * 2, s * w),
      b = max(s * 2, s * w);
    mb.use(HC.white, M.PLASTER).box(a, y, -d, b, y + h, d, 'xXzZ');
    if (lod) continue;
    mb.use(HC.red);
    for (const q of [1, -1]) {
      const zz = q * d;
      mb.box(
        a - 0.05,
        y + 0.05,
        min(zz, zz + q * 0.12),
        b + 0.05,
        y + 0.9,
        max(zz, zz + q * 0.12),
        q > 0 ? 'xXYZ' : 'xXYz',
      ).box(
        a - 0.05,
        y + 3.5,
        min(zz, zz + q * 0.12),
        b + 0.05,
        y + 3.9,
        max(zz, zz + q * 0.12),
        q > 0 ? 'xXyYZ' : 'xXyYz',
      );
      mb.use(HC.ink);
      q > 0
        ? mb.quad(
            [a + 0.3, y + 0.95, zz + 0.04],
            [b - 0.3, y + 0.95, zz + 0.04],
            [b - 0.3, y + 3.45, zz + 0.04],
            [a + 0.3, y + 3.45, zz + 0.04],
          )
        : mb.quad(
            [b - 0.3, y + 0.95, zz - 0.04],
            [a + 0.3, y + 0.95, zz - 0.04],
            [a + 0.3, y + 3.45, zz - 0.04],
            [b - 0.3, y + 3.45, zz - 0.04],
          );
      mb.use(HC.red);
      for (let i = 1; i < 9; i++) mb.cbox(lerp(a, b, i / 9), y + 0.9, zz + q * 0.09, 0.1, 2.6, 0.08, 'xXzZ');
    }
  }
  for (const px of [-w, -2, 2, w]) for (const pz of lod ? [d] : [-d, 0, d]) post(mb, px, y, pz, 0.27, h, HC.red, lod);
  mb.use(HC.red)
    .box(-2, y + 3.75, -d - 0.05, 2, y + 4.3, d + 0.05, 'yzZ')
    .box(-w - 0.9, y + h, -d - 0.9, w + 0.9, y + h + 0.4, d + 0.9, 'xXyYzZ');
  const u = y + h + 0.4;
  if (!lod) {
    for (const px of [-w, -2, 2, w])
      for (const s of [1, -1]) bracket(mb, px, u - 1.25, s * d, s > 0 ? 0 : PI, 0.62, 1, HC.red, HC.gold);
    railing(
      mb,
      [
        [-w - 0.75, u, d + 0.75],
        [w + 0.75, u, d + 0.75],
        [w + 0.75, u, -d - 0.75],
        [-w - 0.75, u, -d - 0.75],
        [-w - 0.75, u, d + 0.75],
      ],
      { h: 0.8, hex: HC.red, cap: HC.gold, r: 0.05, every: 1.4 },
    );
  }
  body(mb, -w + 0.3, -d + 0.2, w - 0.3, d - 0.2, u, 3, [5, 2], { hex: HC.red, r: 0.16, low: 1.9, doors: [] }, lod);
  curvedRoof(
    mb,
    {
      y: u + 2.42,
      a: w + 1.9,
      b: d + 2,
      type: 'irimoya',
      inset: 2,
      rise: 3,
      over: 2.2,
      lift: 0.5,
      hex: 0x6f88a4,
      ridge: 0x5b718c,
      soffit: HC.white,
      fascia: HC.white,
      board: HC.red,
      rafterHex: HC.red,
      disc: 0x5b718c,
      rib: 0.45,
      rafter: 0.45,
      rw: 0.55,
      rh: 0.6,
    },
    lod,
  );
  if (!lod) {
    mb.use(HC.gold).box(-1.75, u + 0.5, d + 0.84, 1.75, u + 1.75, d + 0.9, 'xXyYzZ');
    mb.use(0x2f4a78).box(-1.62, u + 0.62, d + 0.88, 1.62, u + 1.63, d + 0.94, 'xXyYZ');
    letters(mb, '苍岳寺', 0, u + 0.75, d + 0.97, 0.75, 0, HC.gold);
    paperLantern(mb, 0, y + 2.65, 0, 0.75, 1.7, { hex: 0xe2483a, day: 30, ch: '寺', gold: HC.gold });
    mb.use(HC.ink).box(-0.03, y + 3.4, -0.03, 0.03, y + 3.75, 0.03, 'xXzZ');
  }
  mb.pop();
}

function bellTower(mb, x, z, lod) {
  mb.push().translate(x, 0, z);
  podium(mb, -3.6, -3.6, 3.6, 3.6, L, L + 1.2, [[0, 1.1]], lod);
  const y = L + 1.2;
  for (const i of [1, -1]) for (const j of [1, -1]) post(mb, i * 2.3, y, j * 2.3, 0.24, 4.6, HC.red, lod);
  if (!lod) {
    mb.use(HC.red);
    for (const h of [0.5, 3.7])
      for (const s of [2.3, -2.3]) {
        mb.box(-2.9, y + h, s - 0.12, 2.9, y + h + 0.3, s + 0.12, 'xXyYzZ');
        mb.box(s - 0.1, y + h + 0.03, -2.17, s + 0.1, y + h + 0.27, 2.17, 'xXyY');
      }
    mb.use(TIMBERD).box(-2.3, y + 4.02, -0.2, 2.3, y + 4.4, 0.2, 'xXyYzZ');
    mb.use(0x5f8f80);
    lathe(
      mb,
      0,
      0,
      [
        [0.75, y + 1.4],
        [0.86, y + 1.4],
        [0.84, y + 1.65],
        [0.74, y + 1.75],
        [0.68, y + 2.7],
        [0.72, y + 2.76],
        [0.6, y + 3.2],
        [0.2, y + 3.42],
        [0.12, y + 3.5],
        [0.12, y + 4.03],
      ],
      16,
    );
    lathe(
      mb,
      0,
      0,
      [
        [0.6, y + 3],
        [0.75, y + 1.4],
      ],
      16,
    );
    mb.use(HC.woodPale, M.WOOD)
      .push()
      .translate(0, y + 1.95, 1)
      .rotateX(PI / 2)
      .cyl(0, 0, 0, 0.13, 2, 8, { capBottom: true })
      .pop();
    mb.use(0xe3cf94);
    for (const q of [1.4, 2.6]) mb.box(-0.02, y + 2.05, q - 0.02, 0.02, y + 3.72, q + 0.02, 'xXzZ');
  }
  curvedRoof(
    mb,
    {
      y: y + 4.15,
      a: 4.5,
      b: 4.3,
      type: 'irimoya',
      inset: 1.9,
      rise: 3,
      over: 2,
      lift: 0.45,
      hex: COP,
      ridge: COPR,
      mat: M.ROOF_METAL,
      disc: COPR,
      soffit: HC.white,
      board: HC.red,
      rafterHex: HC.red,
      rib: 0.6,
      rafter: 0.45,
      rw: 0.5,
      rh: 0.5,
    },
    lod,
  );
  mb.pop();
}
/** Smaller hall with a verandah: sub-hall and tea house. */
function smallHall(
  mb,
  x,
  z,
  y,
  a,
  b,
  yaw,
  { hex = TIMBERD, tile = 0x6f88a4, ridge = 0x5b718c, type = 'irimoya', h = 4, n = [5, 3] },
  lod,
) {
  mb.push().translate(x, 0, z).rotateY(yaw);
  podium(mb, -a - 1.8, -b - 1.8, a + 1.8, b + 1.8, y, y + 0.8, [[0, 1.6]], lod);
  body(mb, -a, -b, a, b, y + 0.8, h, n, { hex, r: 0.18 }, lod);
  if (!lod) for (let i = 0; i <= n[0]; i++) post(mb, lerp(-a, a, i / n[0]), y + 0.8, b + 1.5, 0.13, h - 0.78, hex, 0);
  curvedRoof(
    mb,
    {
      y: y + h - 0.05,
      a: a + 2.6,
      b: b + 2.6,
      type,
      inset: 2.95,
      rise: (b + 2.6) * 0.68,
      over: 2.55,
      lift: 0.45,
      hex: tile,
      ridge,
      soffit: 0xd9b792,
      fascia: hex,
      board: hex,
      rafterHex: hex,
      rib: 0.48,
      disc: ridge,
      rafter: 0.56,
      rw: 0.6,
      rh: 0.65,
    },
    lod,
  );
  mb.pop();
}

// ------------------------------------------------------------------------------------------------ paths and objects
function stairs(mb, lod) {
  const x0 = 22.6,
    x1 = 31.4,
    f = [
      [40.2, 50, L, 5],
      [52.4, 62.2, 5, 0],
    ];
  for (const [za, zb, a, b] of f) steps(mb, x0, x1, za, zb, a, b, { rise: 0.2 }, lod);
  mb.use(HC.granite, M.PAVING).box(x0, 0, 50, x1, 5, 52.4, 'Y');
  mb.use(HC.stone, M.STONE).box(x0, 0, 40.2, x1, 5, 52.4, 'xX');
  mb.use(HC.granite, M.STONE).box(x0, L - 1, 39.6, x1, L + 0.012, 40.2, 'Z');
  for (const s of [x0 - 0.3, x1 + 0.3]) {
    const P = [
      [s, L + 0.1, 39.6],
      [s, L + 0.1, 40.2],
      [s, 5.1, 50],
      [s, 5.1, 52.4],
      [s, 0.1, 62.2],
    ];
    if (lod) continue;
    bar(mb.use(HC.stoneWarm, M.STONE), P, 0.6, 0.3, { sink: 1.2 });
    railing(
      mb,
      P.map((p) => [p[0], p[1] + 0.25, p[2]]),
      { h: 0.95, hex: HC.red, cap: HC.gold, every: 2 },
    );
  }
  if (lod) return;
  mb.use(0x7f8c96);
  for (const [za, zb, a, b] of f) {
    mb.tube(
      [
        [27, a + 0.95, za + 0.1],
        [27, b + 0.95, zb],
      ],
      0.04,
      6,
    );
    for (let i = 0; i <= 5; i++) {
      const t = i / 5;
      mb.cyl(27, lerp(a, b, t) - 0.1, lerp(za + 0.15, zb - 0.1, t), 0.03, 1.05, 5, { cap: false });
    }
  }
  for (let i = 0; i < 6; i++)
    for (const s of [-1, 1]) {
      const z = 41.5 + i * 4,
        x = 27 + s * 6.3,
        y = hill(x, z);
      mb.use(0x9aa6ad).cyl(x, y - 0.1, z, 0.045, 5.3, 6);
      mb.beam([x, y + 5, z], [x + s * 1.1, y + 5, z], 0.04, 0.04);
      mb.use([0xe2483a, 0xfbf6ea, 0x4c8fc4][i % 3]).box(
        x + s * 0.1 - 0.45 + s * 0.5,
        y + 1.6,
        z - 0.012,
        x + s * 0.1 + 0.45 + s * 0.5,
        y + 4.9,
        z + 0.012,
        'xXyYzZ',
      );
      mb.use(i % 3 === 1 ? 0xe2483a : 0xfbf6ea);
      for (const q of [1, -1])
        for (let k = 0; k < 3; k++) {
          const X = x + s * 0.6,
            zz = z + q * 0.045,
            yy = y + 2.2 + k * 0.85;
          q > 0
            ? mb.quad([X - 0.25, yy, zz], [X + 0.25, yy, zz], [X + 0.25, yy + 0.5, zz], [X - 0.25, yy + 0.5, zz])
            : mb.quad([X + 0.25, yy, zz], [X - 0.25, yy, zz], [X - 0.25, yy + 0.5, zz], [X + 0.25, yy + 0.5, zz]);
        }
    }
}
function objects(mb, rng) {
  for (const z of [36, 31, 18, 12, 6, 0, -8, -14])
    for (const x of [21.9, 28.1])
      if (!(x < 23 && (z === 0 || (z > 20 && z < 29))) && !(x > 25 && z > 24 && z < 35))
        stoneLantern(mb, x, L, z, 1.05);
  for (const x of [-26, -14, 0, 10]) stoneLantern(mb, x, L, -7.2, 1.05);
  for (const x of [-56, -28, -16, -4, 8, 36, 44]) stoneLantern(mb, x, 0, 67.8, 1.05);
  for (const s of [1, -1]) guardian(mb, 27 + s * 4.9, 0, 73.2, 0, 0.9);
  // incense burner under a small roof, votive racks, fortune board
  mb.push().translate(17.4, L, 10);
  mb.use(HC.stoneWarm, M.STONE).cbox(0, -0.05, 0, 3.4, 0.3, 3.4, 'xXYzZ');
  mb.use(0x7f9a8c);
  lathe(
    mb,
    0,
    0,
    [
      [0.5, 0.25],
      [0.75, 0.6],
      [1.05, 0.9],
      [1, 1.25],
      [1.12, 1.3],
      [1.12, 1.42],
      [0.9, 1.42],
      [0.85, 1.3],
      [0, 1.3],
    ],
    14,
  );
  for (const i of [1, -1]) for (const j of [1, -1]) post(mb, i * 1.3, 0.25, j * 1.3, 0.1, 3, HC.red, 0);
  curvedRoof(mb, {
    y: 2.95,
    a: 2.1,
    b: 2.1,
    type: 'pyramid',
    rise: 1.5,
    over: 0.8,
    lift: 0.3,
    th: 0.18,
    hex: COP,
    ridge: COPR,
    mat: M.ROOF_METAL,
    disc: COPR,
    rafterHex: HC.red,
    rib: 0.4,
    rafter: 0.35,
    rw: 0.3,
    rh: 0.4,
    hipW: 0.2,
    hipH: 0.18,
  });
  mb.use(0xe8e2dc, M.EMISSIVE, 120).cyl(0, 1.42, 0, 0.05, 0.3, 5);
  mb.pop();
  for (const [x, z] of [
    [30.6, 6],
    [30.6, 0.5],
  ]) {
    mb.push()
      .translate(x, L, z)
      .rotateY(-PI / 2);
    mb.use(HC.red);
    for (const s of [-2, 2]) mb.cbox(s, 0, 0, 0.16, 2.3, 0.16);
    mb.gable(-2.4, -0.45, 2.4, 0.45, 2.3, 0.5, { over: 0.2, th: 0.1 });
    for (const h of [0.7, 1.3, 1.9]) mb.use(HC.red).box(-1.92, h, -0.04, 1.92, h + 0.07, 0.04, 'yYzZ');
    for (const h of [0.35, 0.95, 1.55])
      for (let i = 0; i < 11; i++)
        mb.use(rng.pick([0xe9cf9e, 0xe2c08a, 0xf0dcb4])).cbox(
          -1.7 + i * 0.34,
          h,
          0.09 + (i % 2) * 0.05,
          0.27,
          0.3,
          0.03,
          'xXyYzZ',
        );
    mb.pop();
  }
  // row of small stone figures with red bibs
  for (let i = 0; i < 9; i++) {
    const z = -34 + i * 1.5,
      x = -37.6;
    mb.use(HC.stoneWarm, M.STONE).cbox(x, L - 0.05, z, 0.7, 0.4, 0.7, 'xXYzZ');
    mb.use(0xc3c8c6, M.STONE);
    lathe(
      mb,
      x,
      z,
      [
        [0.24, L + 0.35],
        [0.26, L + 0.6],
        [0.16, L + 0.95],
      ],
      8,
    );
    mb.sphere(x, L + 1.08, z, 0.17, 8, 6);
    mb.use(0xe2483a);
    lathe(
      mb,
      x,
      z,
      [
        [0.28, L + 0.66],
        [0.19, L + 0.94],
      ],
      8,
    );
  }
  // sand garden with three rocks
  for (const [x, z, r, h] of [
    [-10, -17.5, 1, 1.2],
    [-6.4, -14.6, 0.8, 0.8],
    [-8.2, -13.4, 0.6, 0.6],
  ]) {
    crag(mb, x, z, r, r, L - 0.2, L + h, rng, 0, false);
    for (let k = 1; k < 4; k++) {
      mb.use(0xd8ccb2);
      lathe(
        mb,
        x,
        z,
        [
          [r * 1.15 + k * 0.24, L + 0.03],
          [r * 1.15 + k * 0.24 - 0.1, L + 0.03],
        ],
        18,
      );
    }
  }
  for (const z of [-26, -8]) {
    const x = 32.4;
    mb.use(0xa97e5c, M.WOOD).cbox(x, z < -20 ? 12 : L, z, 0.5, 0.44, 2.2, 'xXYzZ');
  }
  // tea house garden: red benches with parasols
  for (const [x, z] of [
    [44.5, 58],
    [44.5, 64],
    [51, 65],
  ]) {
    mb.use(0xe2483a).cbox(x, 0.36, z, 2.4, 0.09, 1.4, 'xXyYzZ');
    mb.use(TIMBERD);
    for (const i of [1, -1]) for (const j of [1, -1]) mb.cbox(x + i, 0, z + j * 0.55, 0.09, 0.36, 0.09, 'xXzZ');
    mb.use(HC.woodDark).cyl(x, 0, z - 1.1, 0.05, 3, 6);
    mb.use(0xe2483a);
    lathe(
      mb,
      x,
      z - 1.1,
      [
        [1.75, 2.4],
        [0, 3.05],
      ],
      14,
    );
    mb.use(0xb04334);
    lathe(
      mb,
      x,
      z - 1.1,
      [
        [0, 2.98],
        [1.75, 2.36],
      ],
      14,
    );
    mb.use(0xfbf6ea);
    lathe(
      mb,
      x,
      z - 1.1,
      [
        [1.3, 2.61],
        [1.1, 2.685],
      ],
      14,
    );
  }
  for (const [x, z] of [
    [-34, 67.8],
    [14, 67.8],
    [58, 67.8],
    [-22, 73.6],
    [4, 73.6],
  ])
    postLantern(mb, x, 0, z, { h: 2.6 });
  mb.push().translate(18, 0, 73.2);
  mb.use(TIMBERD).cbox(-1.3, 0, 0, 0.14, 2.5, 0.14).cbox(1.3, 0, 0, 0.14, 2.5, 0.14);
  mb.use(0xf3e8cf).cbox(0, 0.9, 0, 2.4, 1.3, 0.1, 'xXyYzZ');
  mb.use(0x8cc66e).box(-1, 1.05, 0.08, 0.4, 2, 0.09, 'xXyYZ');
  mb.use(0xe2483a).box(-0.4, 1.4, 0.115, -0.1, 1.65, 0.13, 'xXyYZ');
  mb.use(0x7f8c96);
  for (let i = 0; i < 4; i++) mb.box(0.55, 1.15 + i * 0.22, 0.08, 1.1, 1.24 + i * 0.22, 0.09, 'xXyYZ');
  mb.pop();
}
/** Forest on the banks, garden trees on the courts. */
function planting(mb, lod, rng) {
  const no = [
      [-34, 11, 17, 66],
      [20, 38, 34.5, 75],
      [-65, -30, -42, 24],
      [-64, 24, -33, 69],
      [18, -47, 34, -20],
      [-60, 68, 61, 73],
      [40, 42, 62, 68],
      [-40.8, -52.8, 34.8, 40.5],
    ],
    T = rng.fork('trees'),
    put = (x, z, h, k) => {
      const y = hill(x, z) - 0.05;
      k === 'cloud' ? cloudPine(mb, x, y, z, h, T, lod) : gardenTree(mb, x, y, z, h, T, lod, k);
    };
  for (let i = 0, n = 0; i < 1500 && n < 215; i++) {
    const x = T.f(-61, 61),
      z = T.f(-71, 71),
      h = T.f(5, 9.5),
      k = T.pick(['round', 'round', 'pine', 'pine', 'sakura', 'round']);
    if (no.some((r) => away(x, z, r) < 2)) continue;
    n++;
    if (!lod || n % 5 === 0) put(x, z, lod ? h * 1.4 : h, k);
  }
  for (const [x, z, h, k] of [
    [-36, 4, 8, 'sakura'],
    [-35, 28, 7, 'cloud'],
    [-34.5, 14, 6.5, 'sakura'],
    [4, -15, 7.5, 'sakura'],
    [7, -20, 6, 'cloud'],
    [-1, -11.6, 5, 'cloud'],
    [31, 14, 7, 'sakura'],
    [30.8, -13, 7, 'cloud'],
    [-34, -43, 7, 'sakura'],
    [-6, -47, 7, 'round'],
    [2, -46.5, 7.5, 'sakura'],
    [31, -44.5, 7, 'round'],
    [13.4, -44.5, 7, 'sakura'],
    [13.6, -25.5, 5.6, 'cloud'],
    [-34, 71.5 - 7, 6.5, 'cloud'],
    [-27, 65, 6, 'sakura'],
    [15.6, 65.4, 6.5, 'sakura'],
    [37.5, 73.6, 5, 'cloud'],
    [40, 62, 7, 'sakura'],
    [59, 44.6, 7.5, 'round'],
    [59.4, 64, 6, 'cloud'],
  ])
    put(x, z, h, k);
  if (lod) return;
  for (const [x, y, z, h] of [
    [-53, 21.3, -9, 5],
    [-47, 18.8, -4, 4],
    [-60, 17.3, -4, 4.4],
    [-57.5, 18.3, -15, 5],
    [-48, 19.8, -16, 5.4],
  ])
    cloudPine(mb, x, y, z, h, T);
  const A = [0xf08cb0, 0xf7b8cc, 0xe86a8e, 0x6fb45c, 0x5ba35a];
  for (let i = 0; i < 64; i++) {
    const x = -31 + (i >> 1) * 1.55 + T.f(-0.1, 0.1),
      z = 64.9 + (i & 1) * 1.7 + T.f(-0.15, 0.15) + ((i >> 1) & 1) * 0.5,
      r = T.f(0.45, 0.72);
    mb.use(A[T.i(0, 4)], M.LEAVES).sphere(x, r * 0.25, z, r, 7, 4, { sy: 0.8 });
  }
  for (let i = 0; i < 25; i++) shrub(mb, -37 + i * 1.75, L, -46.5 + T.f(-0.7, 0.7), T.f(0.45, 0.78), T);
  for (let i = 0; i < 12; i++) shrub(mb, -36.6 + (i % 3) * 1.9, L, 11.5 + i * 1.85, T.f(0.45, 0.8), T);
  for (let i = 0; i < 60; i++) {
    const x = -45 - (i % 4) * 1.6 + T.f(-0.45, 0.45) + (i >> 2) * 0.15,
      z = 21 + (i >> 2) * 1.32 + T.f(-0.35, 0.35) + (i & 1) * 0.6;
    if (x < -51 || away(x, z, POND) < 1.5) continue;
    mb.use(A[T.i(0, 4)], M.LEAVES).sphere(x, hill(x, z) + 0.15, z, T.f(0.4, 0.66), 7, 4, { sy: 0.8 });
  }
  for (let i = 0; i < 70; i++) {
    const x = T.f(-60, 60),
      z = T.f(-72, 64);
    if (no.some((r) => away(x, z, r) < 1.2)) continue;
    shrub(mb, x, hill(x, z) - 0.05, z, T.f(0.5, 1), T);
  }
}

function build(mb, lod, rng) {
  prepare(mb);
  terrain(mb, lod);
  frontWall(mb, lod);
  falls(mb, lod, rng.fork('falls'));
  stairs(mb, lod);
  mainHall(mb, lod);
  stage(mb, lod);
  pagoda(mb, 22, -34, 12, lod);
  gate(mb, 27, 67.4, lod);
  bellTower(mb, -30, -14, lod);
  smallHall(mb, -20, -34.5, L, 8.06, 5.46, 0, {}, lod);
  smallHall(mb, 53, 51.4, 0, 5.4, 3.6, 0, { tile: BARK, ridge: BARKR, h: 3.3, n: [4, 3] }, lod);
  vermilionBridge(mb, -44, 67.4, 41.6, 0.1, 0.1, { w: 3.6, c: 2.2 }, lod);
  plasterWall(
    mb,
    [
      [34.8, 73.8],
      [62.6, 73.8],
      [62.6, 40],
    ],
    0,
    {},
    lod,
  );
  if (!lod) {
    bar(
      mb.use(HC.stoneWarm, M.STONE),
      [
        [-63.4, 0, 40],
        [-63.4, 0, 73.9],
        [19.2, 0, 73.9],
      ],
      0.6,
      0.75,
      { sink: 0.3 },
    );
    mb.use(0x5ba35a, M.LEAVES).box(-62.9, 0.4, 72.75, 15.8, 1.15, 73.35, 'xXYzZ');
  }
  basin(mb, 30.4, L, 29.6, -PI / 2, { hex: HC.red, tile: COP, ridge: COPR, mat: M.ROOF_METAL }, lod);
  plasterWall(
    mb,
    [
      [-39.2, 8],
      [-39.2, -51.2],
      [33.2, -51.2],
      [33.2, -47.6],
    ],
    L,
    {},
    lod,
  );
  if (!lod) {
    mb.push().translate(22, 0, -23);
    steps(mb, -3, 3, 0.02, 3, 11.98, L, { rise: 0.2 });
    mb.pop();
    objects(mb, rng.fork('objects'));
    railing(
      mb,
      [
        [33.6, L, 39.4],
        [33.6, L, -21],
      ],
      { hex: HC.red, cap: HC.gold, every: 2.4 },
    );
  }
  planting(mb, lod, rng);
}
export default { build };
