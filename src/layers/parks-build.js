// Buildings, bridges and stairs of the parks. Every building stands on a plinth that reaches below the lowest corner of its ground; +z is the front.
import { M } from '../../core/matids.js';
import { Rng, hash01, hashN } from '../../core/rng.js';
import { lotCorners } from '../../core/geo.js';
import { mixHex, lump } from '../../core/plantkit.js';
import {
  at,
  strip,
  railing,
  straightStair,
  gableRoof,
  hipRoof,
  barrelRoof,
  lantern,
  noren,
  standSign,
  cafeTables,
  fasciaSign,
  awning,
  prop,
} from '../../core/buildkit.js';
import { KINDS, LIFT } from './parks-kinds.js';
const TAU = Math.PI * 2,
  WOOD = 0xa9805c,
  DARKW = 0x7a5a44,
  RED = 0xd9543c,
  TILE = 0x5f6f88,
  WHITE = 0xf6f2e8,
  STONE = 0xd2cfc6,
  STEEL = 0x8b99a8,
  GLASS = 0xcfe6f2;
const post = (mb, x, z, y0, y1, w, round) =>
  round
    ? mb.cyl(x, y0, z, w / 2, y1 - y0, 8, { cap: false })
    : mb.box(x - w / 2, y0, z - w / 2, x + w / 2, y1, z + w / 2, 'xXzZ');
/** Stone or concrete base of a building, top at height h above the ground. */
/** Stair towards -z that ends exactly at z: the top step never lies on the floor it leads to. */
const stairTo = (mb, x, z, y0, y1, o, lod) =>
  straightStair(mb, x, z + Math.max(1, Math.ceil((y1 - y0) / 0.175)) * (o.tread ?? 0.29), y0, y1, o, lod);
const plinth = (mb, x0, z0, x1, z1, lo, h, hex = STONE, mat = M.STONE) =>
  mb.use(hex, mat).box(x0, lo, z0, x1, h, z1, 'xXYzZ');
/** Wooden hall with paper screens or windows under a tiled roof. */
function hall(
  mb,
  lod,
  w,
  d,
  h,
  {
    wall = WHITE,
    mat = M.WOOD_LATTICE,
    back = M.WIN_SMALL,
    roof = TILE,
    kind = 'hip',
    rise = d * 0.3,
    over = 1.1,
    lo = -0.5,
    base = 0.45,
    rail = false,
    posts = 0,
  } = {},
) {
  const X = w / 2,
    Zz = d / 2;
  plinth(mb, -X - 0.5, -Zz - 0.5, X + 0.5, Zz + (posts ? posts + 0.5 : 0.5), lo, base);
  if (lod === 2) mb.use(wall, M.PLASTER).box(-X, base, -Zz, X, base + h, Zz, 'xXzZ');
  else mb.use(wall).facadeBox(-X, -Zz, X, Zz, base, base + h, { f: mat, b: back, l: back, r: back }, 1.9, h, wall);
  if (posts && lod < 2) {
    mb.use(DARKW, M.WOOD);
    const n = Math.max(2, Math.round(w / 2.8));
    for (let i = 0; i <= n; i++)
      post(mb, -X + 0.1 + ((w - 0.2) * i) / n, Zz + posts, base, base + h - 0.1, 0.22, lod === 0);
    mb.box(-X - 0.1, base + h - 0.3, Zz + posts - 0.12, X + 0.1, base + h, Zz + posts + 0.12, 'xXyzZ');
  }
  if (kind === 'hip') hipRoof(mb, -X, -Zz, X, Zz + posts, base + h, rise, { over, hex: roof }, lod);
  else gableRoof(mb, -X, -Zz, X, Zz + posts, base + h, rise, { over, hex: roof, gable: wall }, lod);
  if (rail && lod === 0)
    railing(
      mb,
      [
        [-X - 0.4, Zz + 0.3],
        [-X - 0.4, Zz + posts + 0.3],
        [-1.2, Zz + posts + 0.3],
      ],
      base,
      { kind: 'wood', h: 0.8 },
      lod,
    );
  if (lod === 0) mb.use(0xbcb8ae, M.STONE).cbox(0, lo, Zz + posts + 0.95, 2.4, base * 0.5 - lo, 0.9);
}
/** Curved shrine roof ridge ornaments. */
const chigi = (mb, w, y) => {
  mb.use(0xc79a5a, M.WOOD);
  for (const s of [-1, 1])
    for (const e of [-1, 1]) mb.beam([(s * w) / 2, y - 0.5, -e * 0.7], [(s * w) / 2, y + 1.5, e * 0.8], 0.18, 0.26);
  for (let i = -2; i < 3; i++) mb.beam([(i * w) / 6, y + 0.22, -0.85], [(i * w) / 6, y + 0.22, 0.85], 0.3, 0.3);
};
function torii(mb, lod, w, hex = RED) {
  const h = w * 0.86,
    r = w * 0.034,
    n = lod ? 5 : 12;
  mb.use(hex, M.PLAIN);
  for (const s of [-1, 1]) {
    mb.cyl((s * w) / 2, -0.5, 0, r * 1.15, h + 0.5, n, { r1: r, cap: false });
    if (lod < 2)
      mb.use(0x4a4f5c)
        .cyl((s * w) / 2, -0.4, 0, r * 1.5, 0.95, n)
        .use(hex, M.PLAIN);
  }
  mb.cbox(0, h * 0.72, 0, w * 1.18, h * 0.07, r * 1.5, 'xXyYzZ');
  const y = h,
    T = w * 0.72,
    k = h * 0.05;
  for (const s of [-1, 1]) {
    mb.beam([0, y + k, 0], [s * T, y + k * 2.1, 0], r * 2.1, h * 0.085);
    mb.use(0x4a4f5c)
      .beam([0, y + k * 2.15, 0], [s * T * 1.03, y + k * 3.3, 0], r * 2.6, h * 0.035)
      .use(hex, M.PLAIN);
  }
  if (lod < 2) {
    mb.cbox(0, h * 0.79, 0, w * 0.075, h * 0.21, r, 'xXzZ');
    mb.use(0x3f5a8a).cbox(0, h * 0.8, 0, w * 0.1, h * 0.16, r * 1.7, 'xXyYzZ');
  }
}

export const BUILD = {
  /** Artificial hill: cone with a flat top, steps on both sides, lookout deck. */
  hill(mb, b, lod, C) {
    const r = b.w / 2,
      rp = Math.max(4, r * 0.24),
      h = b.h || 5,
      n = lod === 2 ? 12 : lod ? 20 : 32,
      H = C.H,
      base = (x, z) => H(x, z),
      top = h,
      rings = lod === 2 ? [0, 1] : [0, 0.35, 0.7, 1],
      hw = 1.25;
    const Y = (x, z, k) => {
      const g = base(x, z);
      return k >= 1 ? top : g * (1 - k) + top * k - (k === 0 ? 0.3 : 0);
    };
    mb.use(0xa3d47a, M.GRASS);
    const id = rings.map((k) =>
      Array.from({ length: n }, (_, i) => {
        const a = (i / n) * TAU,
          q = r + (rp - r) * k,
          wob = k > 0 && k < 1 ? 1 + 0.05 * Math.sin(i * 2.3 + b.seed) : 1,
          x = Math.sin(a) * q * wob,
          z = Math.cos(a) * q * wob,
          y = Y(x, z, k);
        return mb.v(x, y, z, Math.sin(a) * 0.35, 1, Math.cos(a) * 0.35, x, z);
      }),
    );
    for (let k = 0; k + 1 < rings.length; k++)
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        mb.i3(id[k][i], id[k][j], id[k + 1][j]);
        mb.i3(id[k][i], id[k + 1][j], id[k + 1][i]);
      }
    const c = mb.v(0, top, 0, 0, 1, 0, 0, 0);
    for (let i = 0; i < n; i++) mb.i3(id[rings.length - 1][i], id[rings.length - 1][(i + 1) % n], c);
    if (lod === 2) return;
    mb.use(0xe3d6b4, M.PAVING).cyl(0, top - 0.3, 0, rp * 0.86, 0.36, lod ? 10 : 20);
    for (const s of [1, -1]) {
      const lo = Math.min(base(0, s * r), base(1, s * r)),
        m = lod ? 1 : Math.max(4, Math.round((top - lo) / 0.16)),
        run = r - rp * 0.8;
      if (lod) {
        mb.use(0xd5cfbf, M.STONE);
        const a = [hw * s, lo + 0.3, s * r],
          q = [-hw * s, lo + 0.3, s * r],
          e = [-hw * s, top + 0.25, s * rp * 0.8],
          f = [hw * s, top + 0.25, s * rp * 0.8];
        mb.quad(q, a, f, e);
        mb.quad([hw * s, lo - 1, s * r], [hw * s, top - 1, s * rp * 0.8], f, a);
        mb.quad([-hw * s, top - 1, s * rp * 0.8], [-hw * s, lo - 1, s * r], q, e);
        continue;
      }
      at(mb, 0, 0, 0, s > 0 ? 0 : Math.PI, () => {
        mb.use(0xd5cfbf, M.STONE);
        for (let i = 0; i < m; i++) {
          const z1 = r - (run * i) / m,
            z0 = r - (run * (i + 1)) / m,
            y = lo + ((top + 0.02 - lo) * (i + 1)) / m;
          mb.box(-hw, y - 0.75, z0, hw, y, z1, 'xXYZ');
        }
        for (const x of [-hw, hw])
          for (let i = 0; i < 6; i++) {
            const f = i / 6,
              g = (i + 1) / 6,
              P = (k) => [x, lo + 0.2 + (top - lo) * k + 0.85, r - run * k];
            mb.use(DARKW, M.WOOD).beam(P(f), P(g), 0.07, 0.07, false);
            const q = P(f);
            mb.box(x - 0.05, q[1] - 1.2, q[2] - 0.05, x + 0.05, q[1], q[2] + 0.05, 'xXzZ');
          }
      });
      const p = (x, z, y) => C.world(x, y, z),
        q = [
          p(-hw * s, s * r, lo + 0.1),
          p(hw * s, s * r, lo + 0.1),
          p(hw * s, s * rp * 0.8, top + 0.06),
          p(-hw * s, s * rp * 0.8, top + 0.06),
        ];
      for (let i = 0; i < 4; i++) {
        const L = (u, v, k) => u.map((e, j) => e + (v[j] - e) * k);
        C.out.walk([
          L(q[0], q[3], i / 4),
          L(q[1], q[2], i / 4),
          L(q[1], q[2], (i + 1) / 4),
          L(q[0], q[3], (i + 1) / 4),
        ]);
      }
    }
    if (lod) return;
    C.out.walk(
      Array.from({ length: 10 }, (_, i) =>
        C.world(Math.sin((i / 10) * TAU) * rp * 0.86, top + 0.06, Math.cos((i / 10) * TAU) * rp * 0.86),
      ),
    );
    for (let i = 0; i < 16; i++) {
      const f = (e) => {
          const a = (e / 16) * TAU,
            q = [Math.sin(a) * rp * 0.95, Math.cos(a) * rp * 0.95];
          return C.world(q[0], top, q[1]);
        },
        g = (e) => {
          const a = (e / 16) * TAU,
            x = Math.sin(a) * r,
            z = Math.cos(a) * r;
          return C.world(x, base(x, z), z);
        };
      C.out.walk([g(i), g(i + 1), f(i + 1), f(i)]);
    }
    const pts = Array.from({ length: 6 }, (_, i) => {
      const a = 0.5 + (i / 5) * 2.1;
      return [Math.sin(a) * rp * 0.8, Math.cos(a) * rp * 0.8];
    });
    railing(mb, pts, top + 0.06, { kind: 'wood', h: 1.05 }, lod);
    const s = pts.map((q) => [-q[0], -q[1]]);
    railing(mb, s, top + 0.06, { kind: 'wood', h: 1.05 }, lod);
    for (const a of [1, -2]) C.prop('bench', Math.sin(a) * rp * 0.4, top + 0.06, Math.cos(a) * rp * 0.4, a);
    C.prop('park_scope', Math.sin(1.55) * rp * 0.66, top + 0.06, Math.cos(1.55) * rp * 0.66, 1.55);
  },
  hillTrees(b, lod, C) {
    const r = b.w / 2,
      rp = Math.max(4, r * 0.24);
    for (let i = 0; i < 22; i++) {
      const a = i * 2.4 + b.seed,
        k = 0.12 + 0.62 * hash01(i, b.seed, 2),
        q = r + (rp - r) * k,
        x = Math.sin(a) * q,
        z = Math.cos(a) * q;
      if (Math.abs(x) < 4.4 || q < rp + 2.6) continue;
      const g = C.H(x, z),
        w = C.world(x, g * (1 - k) + b.h * k - 0.35, z);
      C.grove.add('tree_sakura', w[0], w[1], w[2], 0.7 + 0.3 * hash01(i, 7));
    }
  },
  teahouse(mb, b, lod, C) {
    const w = b.w - 3,
      d = b.d - 3.4;
    hall(mb, lod, w, d, 2.7, {
      lo: C.lo,
      wall: 0xf2e6cb,
      posts: 1.6,
      rise: 2.4,
      roof: 0x6d6a62,
      rail: true,
      kind: b.seed % 2 ? 'hip' : 'gable',
    });
    if (lod) return;
    noren(mb, -1.4, 1.4, 2.9, d / 2 + 1.72, { hex: 0x4a6a5a });
    mb.use(0xd9443a, M.PLAIN)
      .cbox(-w * 0.28, 0.45, d / 2 + 0.7, 1.7, 0.4, 0.8)
      .cbox(w * 0.28, 0.45, d / 2 + 0.7, 1.7, 0.4, 0.8);
    for (const s of [-1, 1]) lantern(mb, s * w * 0.42, 2.7, d / 2 + 1.55, 0.18, { hex: 0xfff0d2 });
  },
  hall(mb, b, lod, C) {
    hall(mb, lod, b.w - 2.4, b.d - 4.6, 3.6, {
      lo: C.lo,
      posts: 2,
      rise: 2.8,
      mat: M.STORE_GLASS,
      back: M.WIN_PUNCHED,
      kind: 'gable',
      roof: b.seed % 2 ? 0x6a7f6e : TILE,
      wall: 0xf3ead7,
    });
    if (lod === 0) fasciaSign(mb, 0, 3.5, b.d / 2 - 2.3, 4.6, 0.7, { group: 'old' }, C.rng, lod);
  },
  office(mb, b, lod, C) {
    BUILD.hall(mb, b, lod, C);
  },
  cafe(mb, b, lod, C) {
    const w = b.w - 3,
      d = b.d - 5.4,
      X = w / 2,
      z0 = -b.d / 2 + 0.6,
      z1 = z0 + d;
    plinth(mb, -X - 0.3, z0 - 0.3, X + 0.3, b.d / 2 - 0.3, C.lo, 0.16, 0xe3d9c6, M.PAVING);
    mb.use(0xf5efe2).facadeBox(
      -X,
      z0,
      X,
      z1,
      0.16,
      3.8,
      lod === 2 ? M.PLASTER : { f: M.STORE_GLASS, l: M.STORE_GLASS, r: M.WIN_PUNCHED, b: M.WIN_SMALL },
      2.6,
      3.64,
      0xf5efe2,
    );
    gableRoof(mb, -X, z0, X, z1, 3.8, 2.2, { over: 0.9, hex: [0xc0705a, 0x6a7f6e, 0x5f6f88][b.seed % 3] }, lod);
    if (lod) return;
    awning(mb, -X + 0.4, X - 0.4, 3.1, z1, { depth: 1.7, hex: [0x4f9a72, 0xe5522f, 0x4a7fb5][b.seed % 3] }, lod);
    cafeTables(mb, -X + 0.4, z1 + 1.6, X - 0.4, b.d / 2 - 0.7, 0.16, {}, C.rng, lod);
    standSign(mb, X - 0.2, 0.16, b.d / 2 - 0.7, { yaw: 0.4 }, C.rng, lod);
    fasciaSign(mb, 0, 3.3, z1, 3.4, 0.55, { group: 'food' }, C.rng, lod);
  },
  wc(mb, b, lod, C) {
    const X = b.w / 2 - 0.6,
      Zz = b.d / 2 - 0.7;
    plinth(mb, -X - 0.3, -Zz - 0.3, X + 0.3, Zz + 0.6, C.lo, 0.1, 0xd9d6cc, M.CONCRETE);
    mb.use([0xe9dcc2, 0xdfe6e2, 0xe6d3c0][b.seed % 3], b.seed % 2 ? M.WOOD : M.TILE_SMALL).box(
      -X,
      0.1,
      -Zz,
      X,
      2.7,
      Zz,
      'xXzZ',
    );
    if (b.seed % 2) gableRoof(mb, -X, -Zz, X, Zz, 2.7, 1.2, { over: 0.6, hex: 0x6a7f6e }, lod);
    else mb.use(0xb9c2c6, M.ROOF_FLAT).box(-X - 0.5, 2.7, -Zz - 0.5, X + 0.5, 2.92, Zz + 0.7, 'xXyYzZ');
    if (lod) return;
    for (const [x, c] of [
      [-X * 0.55, 0x4a7fc4],
      [X * 0.55, 0xe0607a],
    ]) {
      mb.use(0x55606e, M.PLAIN).box(x - 0.55, 0.1, Zz, x + 0.55, 2.2, Zz + 0.03, 'xXYZ');
      mb.use(c, M.PLAIN).box(x - 0.17, 1.55, Zz + 0.05, x + 0.17, 2.0, Zz + 0.07, 'xXYyZ');
      mb.use(0xf0ece2, M.PLASTER).box(x - 0.75, 0.1, Zz + 0.45, x + 0.1, 1.9, Zz + 0.57, 'xXYzZ');
    }
    mb.use(0xf6f8f8, M.PLAIN).cbox(0, 0.1, Zz + 0.25, 0.8, 0.8, 0.5);
  },
  kiosk(mb, b, lod, C) {
    const X = b.w / 2 - 0.6,
      Zz = b.d / 2 - 0.6;
    plinth(mb, -X - 0.2, -Zz - 0.2, X + 0.2, Zz + 0.2, C.lo, 0.1);
    mb.use(0xf4ead6, M.WOOD).box(-X, 0.1, -Zz, X, 2.6, Zz, 'xXzZ');
    hipRoof(mb, -X, -Zz, X, Zz, 2.6, 1.1, { over: 0.7, hex: [0xc0705a, 0x4f8a7a, 0x4a6a9a][b.seed % 3] }, lod);
    if (lod) return;
    mb.use(0x3f4a5c, M.PLAIN).box(-X * 0.8, 1.05, Zz, X * 0.8, 2.1, Zz + 0.03, 'xXYyZ');
    mb.use(0xd9b98a, M.WOOD).cbox(0, 0.95, Zz + 0.2, X * 1.8, 0.09, 0.42, 'xXyYZ');
    awning(mb, -X * 0.9, X * 0.9, 2.45, Zz, { depth: 0.95, hex: 0xe5522f }, lod);
  },
  azumaya(mb, b, lod, C) {
    const s = b.w / 2 - 0.9;
    plinth(mb, -s - 0.5, -s - 0.5, s + 0.5, s + 0.5, C.lo, 0.14, 0xd9d4c8, M.PAVING);
    mb.use(DARKW, M.WOOD);
    for (const [x, z] of [
      [-s, -s],
      [s, -s],
      [s, s],
      [-s, s],
    ])
      post(mb, x, z, 0.14, 2.6, 0.2);
    mb.box(-s - 0.1, 2.36, -s - 0.1, s + 0.1, 2.6, -s + 0.1, 'xXyzZ').box(
      -s - 0.1,
      2.36,
      s - 0.1,
      s + 0.1,
      2.6,
      s + 0.1,
      'xXyzZ',
    );
    hipRoof(mb, -s, -s, s, s, 2.6, 1.5, { over: 0.9, hex: 0x6f665c, mat: M.ROOF_SHINGLE }, lod);
    if (lod) return;
    mb.use(WOOD, M.WOOD)
      .box(-s + 0.15, 0.5, -s + 0.12, s - 0.15, 0.58, -s + 0.55, 'xXyYzZ')
      .box(-s + 0.12, 0.5, -s + 0.6, -s + 0.55, 0.58, s - 0.3, 'xXyYzZ')
      .cbox(0.4, 0.78, 0.3, 1.5, 0.07, 0.9, 'xXyYzZ');
    mb.cbox(0.4, 0.14, 0.3, 0.3, 0.64, 0.3, 'xXzZ');
    for (const x of [-s + 0.4, 0, s - 0.4]) mb.cbox(x, 0.14, -s + 0.33, 0.1, 0.36, 0.3, 'xXzZ');
    C.walk(-s - 0.5, -s - 0.5, s + 0.5, s + 0.5, 0.14);
  },
  pergola(mb, b, lod, C) {
    wisteria(mb, b.w - 1, b.d - 1.2, lod, C.lo, b.seed);
    if (lod === 0) C.walk(-b.w / 2 + 0.3, -b.d / 2 + 0.3, b.w / 2 - 0.3, b.d / 2 - 0.3, 0.1);
  },
  boathouse(mb, b, lod, C) {
    hall(mb, lod, b.w - 3, b.d - 4.2, 2.9, {
      lo: C.lo,
      posts: 1.8,
      wall: 0xf6f8f8,
      mat: M.WIN_PUNCHED,
      roof: 0x4a7fa8,
      kind: 'gable',
      rise: 1.9,
    });
    if (lod) return;
    fasciaSign(mb, 0, 3, b.d / 2 - 2.1, 3.4, 0.6, { group: 'fun' }, C.rng, lod);
    for (let i = 0; i < 4; i++)
      mb.use(i % 2 ? 0xf6b13c : 0x4a8fd0, M.PLAIN).cyl(
        -b.w / 2 + 1 + i * 0.05,
        0.45 + i * 0.16,
        b.d / 2 - 1.2,
        0.36,
        0.14,
        10,
        { cap: true },
      );
  },
  hokora(mb, b, lod, C) {
    mb.use(STONE, M.STONE).box(-1.2, C.lo, -1.2, 1.2, 0.5, 1, 'xXYzZ');
    mb.use(RED, M.WOOD).box(-0.7, 0.5, -0.8, 0.7, 2, 0.4, 'xXzZ');
    gableRoof(mb, -0.7, -0.8, 0.7, 0.4, 2, 0.8, { over: 0.45, hex: 0x4f7a68, gable: RED }, lod);
    if (lod < 2) at(mb, 0, 0, 2.6, 0, () => torii(mb, lod, 2.3));
    if (lod === 0) {
      mb.use(WHITE, M.PLAIN).box(-0.35, 0.8, 0.4, 0.35, 1.7, 0.42, 'xXYyZ');
      mb.use(0xd8b85a, M.WOOD).cbox(0, 0.5, 0.75, 0.7, 0.35, 0.35);
    }
  },
  torii(mb, b, lod) {
    torii(mb, lod, b.w, b.seed % 3 ? 0xb08a62 : RED);
  },
  kabuki(mb, b, lod) {
    const w = b.w,
      X = w / 2;
    mb.use(DARKW, M.WOOD);
    for (const s of [-1, 1]) mb.box(s * X - 0.2, -0.5, -0.2, s * X + 0.2, 3.5, 0.2, 'xXzZ');
    mb.box(-X - 0.8, 3.1, -0.14, X + 0.8, 3.45, 0.14, 'xXyzZ');
    gableRoof(
      mb,
      -X - 0.5,
      -0.5,
      X + 0.5,
      0.5,
      3.55,
      0.7,
      { over: 0.5, hex: TILE, gable: DARKW, gableMat: M.WOOD },
      lod,
    );
    if (lod) return;
    for (const s of [-1, 1]) {
      at(mb, s * (X - 0.2), 0, -0.1, s * 1.45, () =>
        mb.use(WOOD, M.WOOD).box(s > 0 ? -w * 0.44 : 0, 0.25, -0.05, s > 0 ? 0 : w * 0.44, 2.9, 0.05, 'xXYyzZ'),
      );
    }
  },
  monument(mb, b, lod, C) {
    mb.use(STONE, M.STONE).box(-2, C.lo, -2, 2, 0.35, 2, 'xXYzZ').box(-1.3, 0.35, -1.3, 1.3, 0.8, 1.3, 'xXYzZ');
    mb.use(0xa9aeb2, M.STONE).cyl(0, 0.8, 0, 0.75, 3.4, 4, { r1: 0.55, a0: Math.PI / 4, a1: Math.PI / 4 + TAU });
    if (lod === 0) mb.use(0xd9c27a, M.PLAIN).box(-0.32, 1.4, 0.5, 0.32, 3.2, 0.56, 'xXYyZ');
  },
  /** Shrine on a low terrace: prayer hall, main hall behind a fence, side buildings, lanterns. */
  shrine(mb, b, lod, C) {
    const X = b.w / 2,
      Zz = b.d / 2,
      top = 0.4,
      nx = 6.5,
      nd = 3.4;
    const poly = [
      [-X, -Zz],
      [X, -Zz],
      [X, Zz],
      [nx, Zz],
      [nx, Zz - nd],
      [-nx, Zz - nd],
      [-nx, Zz],
      [-X, Zz],
    ];
    mb.use(0xe2dccb, M.GRAVEL).prism(poly, C.lo, top, { sideHex: 0xb9b7ad, sideMat: M.TATAMI_STONE });
    const low = C.H(0, Zz) - 0.02;
    if (lod === 2) mb.use(STONE, M.STONE).quad([-nx, low, Zz], [nx, low, Zz], [nx, top, Zz - nd], [-nx, top, Zz - nd]);
    else
      straightStair(
        mb,
        0,
        Zz,
        low,
        top,
        {
          w: nx * 2,
          tread: nd / Math.max(1, Math.ceil((top - low) / 0.175)),
          hex: STONE,
          mat: M.STONE,
          rail: false,
          back: false,
        },
        lod,
      );
    at(mb, 0, top, -2, 0, () => {
      hall(mb, lod, 24, 13, 5, {
        lo: -0.3,
        base: 1,
        posts: 3,
        rise: 5.2,
        over: 2,
        roof: 0x5c8f80,
        wall: 0xf2e0c4,
        kind: 'gable',
      });
      if (lod < 2) {
        hipRoof(mb, -4, 7, 4, 11.6, 5.4, 2.2, { over: 1, hex: 0x5c8f80 }, lod);
        mb.use(DARKW, M.WOOD);
        for (const s of [-1, 1]) post(mb, s * 3.6, 11.2, 0, 5.4, 0.42, true);
      }
      if (lod === 0) {
        straightStair(mb, 0, 12.2, 0, 1, { w: 7, rail: false, hex: 0xb98a5e, mat: M.WOOD }, lod);
        mb.use(0x9a7a52, M.WOOD).cbox(0, 1, 9.6, 2.6, 0.8, 0.9);
        mb.use(0xd9b95a, M.PLAIN).sphere(0, 5, 10.4, 0.42, 10, 6);
        mb.use(0xe8e0cc, M.PLAIN).beam([0, 4.7, 10.4], [0, 1.9, 10.2], 0.12, 0.12, false);
        mb.use(0xe6d9b0, M.PLAIN).tube(
          [
            [-3.4, 4.9, 11.5],
            [-1.7, 4.45, 11.5],
            [0, 4.3, 11.5],
            [1.7, 4.45, 11.5],
            [3.4, 4.9, 11.5],
          ],
          0.22,
          7,
        );
      }
    });
    at(mb, 0, top, -30, 0, () => {
      hall(mb, lod, 13, 8.5, 5.4, {
        lo: -0.3,
        base: 1.8,
        posts: 1.6,
        rise: 4.6,
        over: 1.7,
        roof: 0x5c8f80,
        kind: 'gable',
        wall: 0xf0dcbc,
      });
      if (lod < 2) chigi(mb, 12, 12.1);
    });
    if (lod < 2) {
      mb.use(RED, M.WOOD);
      strip(
        mb,
        [
          [-14, -17],
          [-14, -40],
          [14, -40],
          [14, -17],
        ],
        0.3,
        top - 0.1,
        top + 2.1,
      );
    }
    for (const [x, z, w, d, a] of [
      [-27, 8, 13, 7, Math.PI / 2],
      [27, 6, 16, 7, -Math.PI / 2],
      [-27, -20, 9, 6, Math.PI / 2],
    ])
      at(mb, x, top, z, a, () =>
        hall(mb, lod, w, d, 3.4, { lo: -0.3, base: 0.4, posts: 1.2, rise: 2.6, roof: 0x5c8f80, mat: M.WOOD_LATTICE }),
      );
    at(mb, 14, top, 24, -0.5, () => {
      mb.use(0xb9bdb8, M.STONE).cbox(0, -0.1, 0, 3, 0.85, 1.4);
      mb.use(0x8fc7e6, M.WATER_STILL).box(-1.35, 0.8, -0.55, 1.35, 0.8, 0.55, 'Y');
      mb.use(DARKW, M.WOOD);
      for (const [x, z] of [
        [-1.8, -1],
        [1.8, -1],
        [1.8, 1],
        [-1.8, 1],
      ])
        post(mb, x, z, 0, 2.7, 0.18);
      gableRoof(mb, -1.8, -1, 1.8, 1, 2.7, 1, { over: 0.7, hex: 0x5c8f80, gable: DARKW }, lod);
    });
    if (lod === 0) {
      for (const s of [-1, 1])
        for (let i = 0; i < 5; i++)
          C.prop('park_lantern', s * 8.4, top, 14 + i * 6.4, s > 0 ? -Math.PI / 2 : Math.PI / 2, 1.3);
      C.walk(-X, -Zz, X, Zz - nd, top);
      const w = [
        [-nx, low, Zz],
        [nx, low, Zz],
        [nx, top, Zz - nd],
        [-nx, top, Zz - nd],
      ];
      C.out.walk(w.map((q) => C.world(...q)));
    }
    for (const [x, z] of [
      [-24, 34],
      [24, 34],
      [-32, -38],
      [32, -38],
      [32, 26],
      [-33, 24],
      [-20, -44],
      [20, -44],
    ]) {
      const w = C.world(x, top - 0.1, z);
      C.grove.add('tree_camphor', w[0], w[1], w[2], 1.05);
    }
  },
  yagura(mb, b, lod, C) {
    const X = b.w / 2 - 1.4,
      Zz = b.d / 2 - 1.4;
    mb.use(0xc2c0b6, M.TATAMI_STONE);
    frustum(mb, b.w / 2, b.d / 2, X + 0.3, Zz + 0.3, C.lo, 3);
    mb.use(WHITE).facadeBox(-X, -Zz, X, Zz, 3, 6.2, lod === 2 ? M.PLASTER : M.WIN_SMALL, 3, 3.2, WHITE);
    hipRoof(mb, -X, -Zz, X, Zz, 6.2, 1.4, { over: 1, hex: 0x56657c }, lod);
    const x = X - 1.5,
      z = Zz - 1.3;
    mb.use(WHITE).facadeBox(-x, -z, x, z, 6.9, 9.6, lod === 2 ? M.PLASTER : M.WIN_SMALL, 3, 2.7, WHITE);
    gableRoof(mb, -x, -z, x, z, 9.6, 2.2, { over: 1, hex: 0x56657c }, lod);
  },
  /** Stone base of a lost keep: open platform with a view. */
  keepbase(mb, b, lod, C) {
    const X = b.w / 2,
      Zz = b.d / 2,
      h = 6.6;
    mb.use(0xbdbbb0, M.TATAMI_STONE);
    frustum(mb, X, Zz, X - 2.6, Zz - 2.6, C.lo, h, 0xd9cfb0);
    if (lod === 2) return;
    const x = X - 3.1,
      z = Zz - 3.1;
    mb.use(0xc9c7bc, M.TATAMI_STONE).box(-3, C.lo, Zz - 3, 3, 0.05, Zz + 0.02, 'xXZ');
    if (!lod) {
      straightStair(
        mb,
        0,
        Zz + 3.4,
        C.lo * 0.4,
        h + 0.014 /* the last step lies on the gravel */,
        { w: 3.4, tread: 0.26, hex: 0xc9c7bc, mat: M.STONE },
        lod,
      );
      const n = 5,
        y0 = C.lo * 0.4,
        run = Math.ceil((h - y0) / 0.175) * 0.26;
      for (let i = 0; i < n; i++) {
        const f = i / n,
          g = (i + 1) / n;
        C.out.walk(
          [
            [-1.7, f],
            [1.7, f],
            [1.7, g],
            [-1.7, g],
          ].map(([u, k]) => C.world(u, y0 + (h - y0) * k, Zz + 3.4 - run * k)),
        );
      }
      C.walk(-x, -z, x, z, h);
      railing(
        mb,
        [
          [2, z],
          [x, z],
          [x, -z],
          [-x, -z],
          [-x, z],
          [-2, z],
        ],
        h,
        { kind: 'wood', h: 1.1 },
        lod,
      );
      for (const [u, v] of [
        [-8, -6],
        [8, -6],
      ])
        C.prop('bench', u, h, v, 0);
      C.prop('park_scope', 0, h, -z + 0.8, Math.PI);
    }
    const w = C.world(x - 4, h - 0.1, -z + 4);
    C.grove.add('tree_sakura', w[0], w[1], w[2], 1.1);
    const q = C.world(-x + 4, h - 0.1, -z + 4);
    C.grove.add('tree_pine', q[0], q[1], q[2], 1.1);
  },
  /** Palm house: high middle hall with a dome, two wings. */
  glasshouse(mb, b, lod, C) {
    const L = b.w / 2 - 1,
      D = b.d / 2 - 1.5,
      m = Math.min(D, L * 0.34),
      hw = Math.min(5, D * 0.42),
      H = Math.min(9, D * 0.75);
    plinth(mb, -L - 0.3, -D - 0.3, L + 0.3, D + 0.3, C.lo, 0.35);
    const G = (x0, z0, x1, z1, y, r, axis) => {
      mb.use(WHITE, M.PLASTER).box(x0, 0.35, z0, x1, 1.1, z1, 'xXzZ');
      mb.use(GLASS).facadeBox(x0, z0, x1, z1, 1.1, y, lod === 2 ? M.GLASS : M.CURTAIN_GRID, 2, 2.4, 0xeaf4f6);
      barrelRoof(
        mb,
        x0,
        z0,
        x1,
        z1,
        y,
        { rise: r, axis, hex: GLASS, mat: M.GLASS_ROOF, wall: 0xdcecf2, over: 0.15 },
        lod,
      );
    };
    G(-L, -D * 0.72, -m, D * 0.72, hw, D * 0.6, 'x');
    G(m, -D * 0.72, L, D * 0.72, hw, D * 0.6, 'x');
    G(-m, -D, m, D, H, m * 0.75, 'z');
    mb.use(WHITE, M.PLAIN).cyl(0, H + m * 0.75 - 0.4, 0, m * 0.3, 1.8, lod ? 6 : 12, { cap: false });
    mb.use(GLASS, M.GLASS_ROOF).sphere(0, H + m * 0.75 + 1.4, 0, m * 0.3, lod ? 6 : 12, lod ? 3 : 5, { half: true });
    if (lod) return;
    mb.use(WHITE, M.PLAIN).cbox(0, 0.35, D + 0.9, 4.4, 3.3, 1.8, 'xXYZ');
    mb.use(0x8fb7c8, M.GLASS).box(-1.4, 0.35, D + 1.8, 1.4, 2.9, D + 1.83, 'xXYZ');
  },
  greenhouse(mb, b, lod, C) {
    const X = b.w / 2 - 0.6,
      Zz = b.d / 2 - 0.6;
    plinth(mb, -X - 0.1, -Zz - 0.1, X + 0.1, Zz + 0.1, C.lo, 0.3);
    mb.use(GLASS).facadeBox(-X, -Zz, X, Zz, 0.3, 2.6, lod === 2 ? M.GLASS : M.CURTAIN_GRID, 2, 2.3, 0xeaf4f6);
    mb.use(0xd6eaf2, M.GLASS_ROOF).gable(-X, -Zz, X, Zz, 2.6, 1.9, {
      axis: 'z',
      over: 0.1,
      th: 0.08,
      gableHex: 0xdcecf2,
      gableMat: M.GLASS_ROOF,
    });
  },
  gymhall(mb, b, lod, C) {
    const X = b.w / 2 - 1,
      Zz = b.d / 2 - 1;
    plinth(mb, -X - 0.6, -Zz - 0.6, X + 0.6, Zz + 0.6, C.lo, 0.2, 0xd3d0c8, M.PAVING);
    mb.use(0xf2efe6).facadeBox(
      -X,
      -Zz,
      X,
      Zz,
      0.2,
      9.6,
      lod === 2 ? M.PLASTER : { f: M.STORE_GLASS, b: M.WIN_BAND_BRICK, l: M.WIN_BAND_BRICK, r: M.WIN_BAND_BRICK },
      4.4,
      4.7,
      0xf2efe6,
    );
    barrelRoof(
      mb,
      -X,
      -Zz,
      X,
      Zz,
      9.6,
      { rise: 6, axis: 'x', hex: [0x6fa8d6, 0x7fb58a, 0xd99a6a][b.seed % 3], over: 1.2, seg: 14 },
      lod,
    );
    mb.use(0xf6f8f8, M.METAL_PANEL).box(-9, 3.9, Zz, 9, 4.3, Zz + 0.9, 'xXyYZ');
    if (lod === 0) fasciaSign(mb, 0, 7, Zz, 10, 1.4, { group: 'fun' }, C.rng, lod);
  },
  grandstand(mb, b, lod, C) {
    const X = b.w / 2 - 0.5,
      n = lod === 2 ? 1 : lod ? 3 : 9,
      D = b.d - 2;
    if (lod === 2) mb.use(0x8fb7dc, M.PLAIN).box(-X, C.lo, -b.d / 2 + 1, X, 3.4, b.d / 2 - 1.6, 'xXYzZ');
    else
      for (let i = 0; i < n; i++) {
        const z1 = b.d / 2 - 0.6 - (i * (D * 0.78)) / n,
          y = 0.5 + ((i + 1) * 4) / n;
        mb.use(0xcfd3d6, M.CONCRETE).box(-X, C.lo, z1 - (D * 0.78) / n, X, y, z1, i === n - 1 ? 'xXYzZ' : 'xXYZ');
        if (lod === 0)
          mb.use(i % 2 ? 0x4a8fd0 : 0x5a9ddb, M.PLAIN).box(
            -X + 0.4,
            y,
            z1 - 0.62,
            X - 0.4,
            y + 0.3,
            z1 - 0.32,
            'xXYZz',
          );
      }
    const zb = -b.d / 2 + 1.2;
    mb.use(STEEL, M.PLAIN);
    for (let i = 0; i <= (lod ? 4 : 8); i++) {
      const x = -X + 0.4 + ((2 * X - 0.8) * i) / (lod ? 4 : 8);
      mb.box(x - 0.16, C.lo, zb - 0.16, x + 0.16, 8, zb + 0.16, 'xXzZ');
      if (lod < 2) mb.beam([x, 7.9, zb], [x, 9.4, b.d / 2 - 1.4], 0.16, 0.3, false);
    }
    mb.use(0xf4f6f6, M.ROOF_METAL).quad(
      [-X - 0.6, 8.1, zb - 0.8],
      [-X - 0.6, 9.7, b.d / 2 - 1],
      [X + 0.6, 9.7, b.d / 2 - 1],
      [X + 0.6, 8.1, zb - 0.8],
    );
    mb.quad(
      [-X - 0.6, 7.95, zb - 0.8],
      [X + 0.6, 7.95, zb - 0.8],
      [X + 0.6, 9.55, b.d / 2 - 1],
      [-X - 0.6, 9.55, b.d / 2 - 1],
    );
  },
  columbarium(mb, b, lod, C) {
    const s = b.w / 2 - 1.6;
    for (const [k, y0, h] of [
      [1, 0.9, 5],
      [0.72, 7.8, 3.6],
    ]) {
      if (y0 < 1) {
        mb.use(STONE, M.STONE).cyl(0, C.lo, 0, s * 1.12, 0.9 - C.lo, 8);
      }
      mb.use(WHITE, M.PLASTER).cyl(0, y0, 0, s * k * 0.86, h, 8, { cap: false });
      mb.use(0x5c8f80, M.ROOF_METAL).cyl(0, y0 + h - 0.1, 0, s * k * 1.16, 2.3, 8, {
        r1: s * k * 0.5,
        cap: true,
        capBottom: lod === 0,
      });
      if (lod === 0)
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          mb.use(RED, M.WOOD).cyl(Math.cos(a) * s * k * 0.98, y0, Math.sin(a) * s * k * 0.98, 0.18, h, 7, {
            cap: false,
          });
        }
    }
    mb.use(0xd9b95a, M.PLAIN).cyl(0, 13.4, 0, 0.35, 5, 8, { r1: 0.04 });
    if (lod === 0)
      stairTo(mb, 0, s * 1.12 - 0.85, C.lo * 0.3, 0.86, { w: 4, rail: false, hex: STONE, mat: M.STONE }, lod);
  },
  /** Big wheel, 44 m. */
  wheel(mb, b, lod, C) {
    const R = 19,
      cy = 23.5,
      n = lod === 2 ? 14 : lod ? 20 : 32,
      cab = lod === 2 ? 0 : 20,
      P = (a, r, z) => [Math.sin(a) * r, cy + Math.cos(a) * r, z];
    plinth(mb, -11, -5.6, 11, 5.6, C.lo, 0.6, 0xe6e1d6, M.PAVING);
    mb.use(0xf6f8f8, M.PLAIN);
    for (const s of [-1, 1]) {
      for (const x of [-9.5, 9.5]) mb.beam([x, 0.4, s * 4.6], [0, cy, s * 2.1], 0.7, 0.7, false);
      if (lod < 2) mb.beam([-5, 11.4, s * 3.4], [5, 11.4, s * 3.4], 0.35, 0.35, false);
      for (const [r, w] of lod === 2
        ? [[R, 0.6]]
        : [
            [R, 0.32],
            [R * 0.86, 0.2],
          ]) {
        mb.use(s > 0 ? 0xf28fb2 : 0x7fc4e8, M.PLAIN);
        for (let i = 0; i < n; i++)
          mb.beam(P((i / n) * TAU, r, s * 1.3), P(((i + 1) / n) * TAU, r, s * 1.3), w, w, false);
      }
      if (lod < 2) {
        mb.use(0xf6f8f8, M.PLAIN);
        for (let i = 0; i < n / 2; i++) {
          const a = (i / (n / 2)) * TAU;
          mb.beam(P(a, 1, s * 1.3), P(a, R, s * 1.3), 0.12, 0.12, false);
        }
      } else {
        mb.use(0xe6edf2, M.PLAIN);
        for (let i = 0; i < 5; i++)
          mb.beam(P((i / 5) * Math.PI, -R, s * 1.3), P((i / 5) * Math.PI, R, s * 1.3), 0.3, 0.3, false);
      }
    }
    mb.use(0xf6b13c, M.PLAIN);
    at(mb, 0, cy, -2.6, 0, () =>
      mb
        .push()
        .rotateX(Math.PI / 2)
        .cyl(0, 0, 0, 1.4, 5.2, lod ? 7 : 14, { capBottom: true })
        .pop(),
    );
    for (let i = 0; i < cab; i++) {
      const q = P((i / cab) * TAU, R + 0.2, 0),
        c = [0xf28fb2, 0xfbd25a, 0x7fc4e8, 0x8ccb6c, 0xb59ae0][i % 5];
      if (lod) mb.use(c, M.PLAIN).cbox(q[0], q[1] - 2.3, 0, 1.6, 2, 1.7, 'xXyYzZ');
      else {
        mb.use(STEEL, M.PLAIN).beam([q[0], q[1], -1.3], [q[0], q[1], 1.3], 0.14, 0.14, false);
        mb.use(c, M.PLAIN)
          .cyl(q[0], q[1] - 2.5, 0, 0.85, 0.85, 10, { r1: 1.05, capBottom: true, cap: false })
          .cyl(q[0], q[1] - 0.75, 0, 1.08, 0.6, 10, { r1: 0.15 });
        mb.use(0xd6ecf6, M.GLASS).cyl(q[0], q[1] - 1.65, 0, 1.0, 0.9, 10, { cap: false });
      }
    }
    if (lod === 0) {
      mb.use(0xf6f2e8, M.PLASTER).cbox(8, 0.6, 3.6, 3, 2.6, 2.4);
      railing(
        mb,
        [
          [-10.6, 5.2],
          [-2.5, 5.2],
        ],
        0.6,
        { kind: 'pipe' },
        lod,
      );
      railing(
        mb,
        [
          [2.5, 5.2],
          [10.6, 5.2],
        ],
        0.6,
        { kind: 'pipe' },
        lod,
      );
      stairTo(mb, 0, 5.6, C.lo * 0.5, 0.6, { w: 4, rail: false }, lod);
    }
  },
  carousel(mb, b, lod, C) {
    const r = b.w / 2 - 1,
      n = lod === 2 ? 8 : lod ? 10 : 18;
    mb.use(0xf2d9b0, M.WOOD).cyl(0, C.lo, 0, r, 0.45 - C.lo, n);
    mb.use(0xf6f2e8, M.PLAIN).cyl(0, 0.45, 0, 1.5, 4.2, 10, { cap: false });
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TAU,
        a1 = ((i + 1) / n) * TAU,
        P = (a, q, y) => [Math.cos(a) * q, y, -Math.sin(a) * q];
      mb.use(i % 2 ? 0xf28fb2 : 0xfdf6ea, M.PLAIN).tri(P(a0, r + 0.5, 4.6), P(a1, r + 0.5, 4.6), [0, 7.4, 0]);
      mb.use(i % 2 ? 0xfbd25a : 0x7fc4e8, M.PLAIN).quad(
        P(a0, r + 0.5, 3.9),
        P(a1, r + 0.5, 3.9),
        P(a1, r + 0.5, 4.6),
        P(a0, r + 0.5, 4.6),
      );
      if (lod === 0) mb.tri([0, 4.4, 0], P(a1, r + 0.5, 4.5), P(a0, r + 0.5, 4.5));
    }
    mb.use(0xd9b95a, M.PLAIN).sphere(0, 7.6, 0, 0.35, 8, 5);
    if (lod) return;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU,
        q = i % 2 ? r * 0.8 : r * 0.56,
        x = Math.cos(a) * q,
        z = -Math.sin(a) * q,
        y = 1.1 + 0.3 * Math.sin(i * 2.1);
      mb.use(0xd9b95a, M.PLAIN).cyl(x, 0.45, z, 0.03, 4, 5, { cap: false });
      at(mb, x, y, z, a + Math.PI, () => {
        mb.use([0xfdf6ea, 0xf6e0c8, 0xe6d3c0][i % 3], M.PLAIN)
          .cbox(0, 0, 0, 0.36, 0.42, 1.15)
          .beam([0, 0.35, 0.45], [0, 0.95, 0.75], 0.2, 0.26)
          .cbox(0, 0.85, 0.85, 0.17, 0.22, 0.42);
        for (const u of [-1, 1])
          for (const v of [-1, 1]) mb.beam([u * 0.12, 0.05, v * 0.4], [u * 0.12, -0.5, v * 0.4 + 0.2], 0.09, 0.09);
        mb.use([0xe5522f, 0x4a8fd0, 0x8ccb6c][i % 3], M.PLAIN).cbox(0, 0.4, 0, 0.4, 0.1, 0.5);
      });
    }
  },
  /** Walk-in aviary: net over arched ribs. */
  aviary(mb, b, lod, C) {
    const X = b.w / 2 - 0.8,
      Zz = b.d / 2 - 0.8,
      h = 11,
      n = lod === 2 ? 5 : 9,
      m = lod ? 6 : 10;
    const P = (i, k) => {
      const u = -1 + (2 * i) / n,
        s = Math.sqrt(Math.max(0.06, 1 - u * u * 0.94)),
        a = (k / m) * Math.PI;
      return [u * X, Math.sin(a) * h * s, Math.cos(a) * Zz * s];
    };
    for (let i = 0; i < n; i++)
      for (let k = 0; k < m; k++) {
        const q = [P(i, k), P(i + 1, k), P(i + 1, k + 1), P(i, k + 1)],
          U = [
            [i * 3, k * 2],
            [i * 3 + 3, k * 2],
            [i * 3 + 3, k * 2 + 2],
            [i * 3, k * 2 + 2],
          ];
        mb.use(0x9fb5ad, M.MESH).quad(q[0], q[1], q[2], q[3], U);
        mb.quad(q[1], q[0], q[3], q[2], [U[1], U[0], U[3], U[2]]);
      }
    if (lod < 2) {
      mb.use(0x5f8a7a, M.PLAIN);
      for (let i = 0; i <= n; i++) for (let k = 0; k < m; k++) mb.beam(P(i, k), P(i, k + 1), 0.16, 0.16, false);
      mb.use(STONE, M.STONE);
      for (let i = 0; i < n; i++)
        for (const k of [0, m]) {
          const a = P(i, k),
            q = P(i + 1, k);
          mb.beam([a[0], (C.lo + 0.5) / 2, a[2]], [q[0], (C.lo + 0.5) / 2, q[2]], 0.3, 0.5 - C.lo);
        }
      mb.use(WHITE, M.PLASTER).cbox(0, C.lo, b.d / 2 - 1.2, 3, 2.9 - C.lo, 2.2);
      if (!lod) {
        mb.use(0x55606e, M.PLAIN).box(-0.6, 0, b.d / 2 - 0.1, 0.6, 2.2, b.d / 2 - 0.07, 'xXYZ');
        C.prop('park_flamingo', -5, 0, 2, 1);
        C.prop('park_flamingo', -4, 0, 3, 2);
      }
    }
    for (const x of [-8, 7]) {
      const w = C.world(x, -0.1, -1);
      C.grove.add('tree_round_s', w[0], w[1], w[2], 1.2);
    }
  },
  den(mb, b, lod, C) {
    const X = b.w / 2,
      Zz = b.d / 2;
    mb.use(0xc9b391, M.TATAMI_STONE).box(-X, C.lo, -Zz, X, 3, Zz, 'xXzZ');
    mb.use(0x9ecb78, M.GRASS).box(-X - 0.3, 3, -Zz - 0.3, X + 0.3, 3.3, Zz + 0.5, 'xXyYzZ');
    if (lod === 0)
      for (const x of [-X * 0.45, X * 0.45])
        mb.use(0x4a4f5c, M.PLAIN).box(x - 0.8, 0, Zz, x + 0.8, 1.9, Zz + 0.03, 'xXYZ');
  },
  hide(mb, b, lod, C) {
    const X = b.w / 2 - 0.4,
      Zz = b.d / 2 - 0.4;
    plinth(mb, -X, -Zz, X, Zz, C.lo, 0.1, 0xb98a5e, M.WOOD);
    mb.use(0x9a7658, M.WOOD)
      .box(-X, 0.1, -Zz, X, 1.15, -Zz + 0.12, 'xXYzZ')
      .box(-X, 1.55, -Zz, X, 2.6, -Zz + 0.12, 'xXyzZ')
      .box(-X, 0.1, -Zz + 0.12, -X + 0.12, 2.6, Zz * 0.4, 'xXzZ')
      .box(X - 0.12, 0.1, -Zz + 0.12, X, 2.6, Zz * 0.4, 'xXzZ');
    mb.use(0x6f665c, M.ROOF_SHINGLE).box(-X - 0.4, 2.6, -Zz - 0.4, X + 0.4, 2.75, Zz + 0.2, 'xXyYzZ');
    if (lod === 0) mb.use(WOOD, M.WOOD).cbox(0, 0.5, -Zz + 0.8, X * 1.7, 0.08, 0.4, 'xXyYzZ');
  },
  cabin(mb, b, lod, C) {
    const X = b.w / 2 - 0.7,
      Zz = b.d / 2 - 0.6;
    plinth(mb, -X, -Zz, X, Zz, C.lo, 0.3);
    mb.use(0xb98a5e, M.WOOD).box(-X, 0.3, -Zz, X, 2.5, Zz, 'xXzZ');
    gableRoof(
      mb,
      -X,
      -Zz,
      X,
      Zz,
      2.5,
      1.9,
      {
        over: 0.6,
        axis: 'z',
        hex: [0xb5614c, 0x5f7a68, 0x5f6f88][b.seed % 3],
        mat: M.ROOF_SHINGLE,
        gable: 0xb98a5e,
        gableMat: M.WOOD,
      },
      lod,
    );
    if (lod === 0) {
      mb.use(0x6f4f3a, M.PLAIN).box(-0.45, 0.3, Zz, 0.45, 2.2, Zz + 0.04, 'xXYZ');
      mb.use(0xfff0cc, M.EMISSIVE, 70).box(0.8, 1.2, Zz, 1.6, 2, Zz + 0.04, 'xXYyZ');
    }
  },
  watchtower(mb, b, lod, C) {
    const s = b.w / 2 - 0.6,
      H = 17;
    mb.use(DARKW, M.WOOD);
    for (const x of [-s, s]) for (const z of [-s, s]) mb.box(x - 0.18, C.lo, z - 0.18, x + 0.18, H, z + 0.18, 'xXzZ');
    const n = 5,
      dy = H / n;
    for (let i = 0; i < n; i++) {
      const y = (i + 1) * dy;
      if (lod < 2)
        for (const [a, c] of [
          [
            [-s, -s],
            [s, -s],
          ],
          [
            [s, -s],
            [s, s],
          ],
          [
            [s, s],
            [-s, s],
          ],
          [
            [-s, s],
            [-s, -s],
          ],
        ])
          mb.beam([a[0], y - dy + 0.2, a[1]], [c[0], y - 0.2, c[1]], 0.12, 0.12, false);
      if (lod === 0) {
        mb.use(WOOD, M.WOOD).box(-s, y - 0.12, i % 2 ? -s : s - 1.2, s, y, i % 2 ? -s + 1.2 : s, 'xXyYzZ');
        const z0 = i % 2 ? s - 1.2 : -s + 1.2,
          z1 = i % 2 ? -s + 1.2 : s - 1.2;
        for (let k = 0; k < 14; k++) {
          const f = (k + 0.5) / 14,
            y0 = y - dy + (dy * (k + 1)) / 14;
          mb.box(
            i % 2 ? 0.1 : -1.2,
            y0 - 0.06,
            z0 + (z1 - z0) * f - 0.16,
            i % 2 ? 1.2 : -0.1,
            y0,
            z0 + (z1 - z0) * f + 0.16,
            'xXyYzZ',
          );
        }
        mb.use(DARKW, M.WOOD);
      }
    }
    mb.use(WOOD, M.WOOD).box(-s - 0.6, H, -s - 0.6, s + 0.6, H + 0.2, s + 0.6, 'xXyYzZ');
    if (lod < 2)
      railing(
        mb,
        [
          [-s - 0.5, -s - 0.5],
          [s + 0.5, -s - 0.5],
          [s + 0.5, s + 0.5],
          [-s - 0.5, s + 0.5],
        ],
        H + 0.2,
        { kind: lod ? 'wall' : 'wood', closed: true, hex: WOOD },
        lod,
      );
    mb.use(DARKW, M.WOOD);
    for (const x of [-s, s]) for (const z of [-s, s]) post(mb, x, z, H + 0.2, H + 2.8, 0.2);
    hipRoof(mb, -s, -s, s, s, H + 2.8, 1.8, { over: 0.8, hex: 0x5f7a68, mat: M.ROOF_SHINGLE }, lod);
  },
  clubhouse(mb, b, lod, C) {
    const X = b.w / 2 - 1.5,
      Zz = b.d / 2 - 2.5;
    plinth(mb, -X - 1, -Zz - 1, X + 1, Zz + 2, C.lo, 0.35, 0xe0d8c8, M.PAVING);
    mb.use(0xf4ead8).facadeBox(
      -X,
      -Zz,
      X,
      Zz,
      0.35,
      7.2,
      lod === 2 ? M.PLASTER : { f: M.STORE_GLASS, b: M.WIN_DOUBLE, l: M.WIN_DOUBLE, r: M.WIN_DOUBLE },
      3.2,
      3.4,
      0xf4ead8,
    );
    hipRoof(mb, -X, -Zz, X, Zz, 7.2, 4.4, { over: 1.4, hex: 0x8c5f4e }, lod);
    at(mb, 0, 0, Zz + 2.6, 0, () => {
      mb.use(0xf6f2e8, M.PLASTER);
      for (const x of [-4.6, 4.6]) for (const z of [-2, 2]) if (lod < 2) post(mb, x, z, C.lo, 3.9, 0.5);
      gableRoof(mb, -5, -2.4, 5, 2.4, 3.9, 1.8, { axis: 'z', over: 0.6, hex: 0x8c5f4e }, lod);
    });
  },
  /** Tee line of a driving range, two storeys, open to the front. */
  range(mb, b, lod, C) {
    const X = b.w / 2 - 0.5,
      Zz = b.d / 2 - 0.5;
    for (let f = 0; f < 2; f++) {
      const y = 0.1 + f * 3.1;
      mb.use(0xd9dcd9, M.CONCRETE).box(-X, f ? y - 0.25 : C.lo, -Zz, X, y, Zz, f ? 'xXyYzZ' : 'xXYzZ');
      mb.use(0xf0ece2, M.PLASTER).box(-X, y, -Zz, X, y + 2.85, -Zz + 0.2, 'xXzZ');
      if (lod < 2) {
        const n = lod ? 6 : 18;
        for (let i = 0; i <= n; i++) {
          const x = -X + 0.15 + ((2 * X - 0.3) * i) / n;
          mb.use(0xf6f8f8, M.PLAIN).box(x - 0.09, y, Zz - 0.3, x + 0.09, y + 2.85, Zz - 0.12, 'xXzZ');
          if (!lod && i < n) {
            mb.use(0x7ccf86, M.COURT).box(x + 0.9, y, Zz - 2.6, x + 2.6, y + 0.03, Zz - 0.7, 'xXYzZ');
            mb.use(0x4a8fd0, M.PLAIN).cbox(x + 1.7, y, -Zz + 1.2, 1.2, 0.5, 0.6);
          }
        }
      }
    }
    mb.use(0x6fa8d6, M.ROOF_METAL).box(-X - 0.4, 6.05, -Zz - 0.4, X + 0.4, 6.35, Zz + 1, 'xXyYzZ');
  },
};
/** Truncated pyramid between two rectangles (half sizes). */
function frustum(mb, X, Zz, x, z, y0, y1, topHex) {
  const a = [
      [-X, Zz],
      [X, Zz],
      [X, -Zz],
      [-X, -Zz],
    ],
    b = [
      [-x, z],
      [x, z],
      [x, -z],
      [-x, -z],
    ];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    mb.quad([a[i][0], y0, a[i][1]], [a[j][0], y0, a[j][1]], [b[j][0], y1, b[j][1]], [b[i][0], y1, b[i][1]]);
  }
  if (topHex !== undefined) mb.use(topHex, M.GRAVEL);
  mb.box(-x, y1, -z, x, y1, z, 'Y');
}
/** Trellis with hanging blossoms, w along x. */
export function wisteria(mb, w, d, lod, lo = -0.3, seed = 1) {
  const X = w / 2,
    Zz = d / 2;
  mb.use(0xd9d4c8, M.PAVING).box(-X, lo, -Zz, X, 0.1, Zz, 'xXYzZ');
  if (lod === 2) {
    mb.use(0xb7a2dc, M.LEAVES).box(-X, 2.4, -Zz, X, 3, Zz, 'xXyYzZ');
    return;
  }
  mb.use(DARKW, M.WOOD);
  const n = Math.max(2, Math.round(w / 2.8));
  for (let i = 0; i <= n; i++)
    for (const z of [-Zz + 0.25, Zz - 0.25]) post(mb, -X + 0.25 + ((w - 0.5) * i) / n, z, 0.1, 2.5, 0.16);
  if (lod) {
    mb.use(0x8cbf6d, M.LEAVES).box(-X, 2.62, -Zz, X, 2.95, Zz, 'xXYzZ');
    mb.use(0xb7a2dc, M.LEAVES).box(-X, 2.1, -Zz, X, 2.62, Zz, 'xXyzZ');
    return;
  }
  for (const z of [-Zz + 0.25, Zz - 0.25]) mb.box(-X - 0.2, 2.5, z - 0.07, X + 0.2, 2.68, z + 0.07, 'xXyYzZ');
  for (let i = 0; i <= n * 2; i++) {
    const x = -X + (w * i) / (n * 2);
    mb.box(x - 0.05, 2.68, -Zz - 0.25, x + 0.05, 2.8, Zz + 0.25, 'xXyYzZ');
  }
  const rng = new Rng(seed + 7);
  for (let i = 0; i < Math.round(w * 1.1); i++)
    lump(mb, rng.f(-X, X), 2.9, rng.f(-Zz, Zz), rng.f(0.6, 1.1), 0.26, rng.f(0.5, 0.9), {
      low: 0x6faa5c,
      top: 0xa9d880,
      seg: 6,
      rings: 3,
      rng,
    });
  mb.use(0xb59ae0, M.LEAVES);
  for (let i = 0; i < Math.round(w * d * 1.1); i++) {
    const x = rng.f(-X, X),
      z = rng.f(-Zz, Zz),
      h = rng.f(0.35, 0.75);
    mb.color(rng.pick([0xb59ae0, 0xc6b0ea, 0xa88ad8, 0xd9c8f2])).cyl(x, 2.72 - h, z, 0.03, h, 5, {
      r1: 0.13,
      cap: false,
    });
  }
  mb.use(WOOD, M.WOOD)
    .cbox(0, 0.5, -Zz + 0.7, w * 0.6, 0.08, 0.42, 'xXyYzZ')
    .cbox(-w * 0.2, 0.1, -Zz + 0.7, 0.12, 0.4, 0.36, 'xXzZ')
    .cbox(w * 0.2, 0.1, -Zz + 0.7, 0.12, 0.4, 0.36, 'xXzZ');
}

/** Solid parts for walk mode: whole footprint unless named here. */
const OPEN = new Set([
  'hill',
  'azumaya',
  'pergola',
  'torii',
  'kabuki',
  'shrine',
  'keepbase',
  'watchtower',
  'hokora',
  'grandstand',
]);
export function building(t, b, lod, out, grove) {
  const f = BUILD[b.t];
  if (
    !f ||
    (lod === 2 &&
      ['azumaya', 'wc', 'kiosk', 'hokora', 'kabuki', 'monument', 'hide', 'cabin', 'pergola', 'den', 'torii'].includes(
        b.t,
      ))
  )
    return;
  const H = t.h,
    C = lotCorners(b.x, b.z, b.yaw, b.w, b.d),
    h = [[b.x, b.z], ...C].map((q) => H.at(q[0], q[1])),
    hi = Math.max(...h),
    lo = Math.min(...h) - hi - 0.45,
    mb = out.mesh('city'),
    c = Math.cos(b.yaw),
    s = Math.sin(b.yaw),
    y = hi + (b.t === 'hill' ? 0 : lod ? 0.1 : 0.03),
    world = (u, v, w) => [b.x + u * c + w * s, y + v, b.z - u * s + w * c];
  const ctx = {
    lo,
    out,
    grove,
    rng: new Rng((b.seed >>> 0) + 1),
    world,
    H: (u, w) => {
      const q = world(u, 0, w);
      return H.at(q[0], q[2]) - y;
    },
    prop: (id, u, v, w, a = 0, k = 1) => {
      const q = world(u, v, w);
      out.inst(id, q[0], q[1], q[2], b.yaw + a, k, hashN(q[0] * 10, q[2] * 10) & 63);
    },
    walk: (x0, z0, x1, z1, v) => out.walk([world(x0, v, z0), world(x1, v, z0), world(x1, v, z1), world(x0, v, z1)]),
  };
  mb.setSeed(b.seed & 255);
  mb.io =
    lod === 0
      ? {
          inst: (id, x, v, z, a, k, sd) => {
            const m = mb.m;
            out.inst(
              id,
              m[0] * x + m[1] * v + m[2] * z + m[3] + out.ox,
              m[5] * v + m[7],
              m[8] * x + m[10] * z + m[11] + out.oz,
              a + Math.atan2(m[2], m[0]),
              k,
              sd,
            );
          },
        }
      : null;
  at(mb, b.x, y, b.z, b.yaw, () => f(mb, b, lod, ctx));
  mb.io = null;
  if (b.t === 'hill') BUILD.hillTrees(b, lod, ctx);
  if (lod === 0 && !OPEN.has(b.t))
    out.block({ x: b.x, z: b.z, yaw: b.yaw, w: b.w - 1.6, d: b.d - 1.6, y0: hi + lo, y1: hi + 6 });
  if (lod === 0) {
    const pin = (u, w, r, h2) => {
      const q = world(u, 0, w);
      out.block({ x: q[0], z: q[2], yaw: b.yaw, w: r, d: r, y0: hi - 0.5, y1: hi + h2 });
    };
    if (b.t === 'torii' || b.t === 'kabuki') for (const e of [-1, 1]) pin((e * b.w) / 2, 0, 0.6, 3);
    if (b.t === 'shrine') {
      const q = world(0, 0, -2);
      out.block({ x: q[0], z: q[2], yaw: b.yaw, w: 25, d: 14, y0: hi, y1: hi + 8 });
    }
    if (b.t === 'grandstand') {
      const q = world(0, 0, 0);
      out.block({ x: q[0], z: q[2], yaw: b.yaw, w: b.w - 1, d: b.d - 1.5, y0: hi - 0.5, y1: hi + 5 });
    }
  }
}

const LOOK = { arch: [0xe6e0d2, M.STONE, 0xf4f0e6], red: [0xc79a6c, M.WOOD, RED], plank: [0xb99468, M.WOOD, 0x9a7658] };
/** Bridge over a pond: arched deck between two banks. */
export function bridge(t, b, lod, out) {
  const H = t.h,
    L0 = LIFT[lod](KINDS.find((k) => k.id === 'side').lv),
    [ax, az] = b.a,
    [bx, bz] = b.b,
    L = Math.hypot(bx - ax, bz - az) || 1,
    ux = (bx - ax) / L,
    uz = (bz - az) / L,
    nx = -uz,
    nz = ux,
    r = b.w / 2,
    [deck, mat, rail] = LOOK[b.style] || LOOK.plank,
    n = lod === 2 ? 4 : lod ? 6 : Math.max(8, Math.round(L / 1.6)),
    rise = b.style === 'plank' ? Math.min(0.7, b.rise) : b.rise,
    ya = H.at(ax, az) + L0,
    yb = H.at(bx, bz) + L0,
    Y = (s) => ya + (yb - ya) * s + rise * 4 * s * (1 - s),
    P = (s, e, y) => [ax + (bx - ax) * s + nx * e, Y(s) + y, az + (bz - az) * s + nz * e],
    mb = out.mesh('city'),
    th = lod === 2 ? 0.9 : 0.32;
  for (let i = 0; i < n; i++) {
    const s = i / n,
      e = (i + 1) / n;
    mb.use(deck, mat).quad(P(s, -r, 0), P(s, r, 0), P(e, r, 0), P(e, -r, 0));
    mb.use(mixHex(rail, 0x55606e, 0.12), M.PLAIN).quad(P(s, r, -th), P(e, r, -th), P(e, r, 0), P(s, r, 0));
    mb.quad(P(e, -r, -th), P(s, -r, -th), P(s, -r, 0), P(e, -r, 0));
    if (lod === 0)
      mb.use(mixHex(deck, 0x55606e, 0.3), mat).quad(P(s, r, -th), P(s, -r, -th), P(e, -r, -th), P(e, r, -th));
  }
  if (lod === 2) return;
  const m = lod ? 2 : Math.max(3, Math.round(L / 2.2));
  for (const e of [-1, 1]) {
    const o = e * (r - 0.09);
    mb.use(rail, b.style === 'arch' ? M.STONE : M.WOOD);
    for (let i = 0; i < (lod ? 4 : n); i++) {
      const N = lod ? 4 : n;
      mb.beam(P(i / N, o, 0.98), P((i + 1) / N, o, 0.98), 0.12, 0.13, false);
      if (!lod) mb.beam(P(i / N, o, 0.5), P((i + 1) / N, o, 0.5), 0.07, 0.09, false);
    }
    for (let i = 0; i <= m; i++) {
      const q = P(i / m, o, 0),
        end = i === 0 || i === m;
      mb.box(q[0] - 0.08, q[1] - 0.05, q[2] - 0.08, q[0] + 0.08, q[1] + (end ? 1.25 : 0.95), q[2] + 0.08, 'xXYzZ');
      if (end && b.style === 'red' && !lod)
        mb.use(0xd9b95a, M.PLAIN)
          .sphere(q[0], q[1] + 1.34, q[2], 0.13, 7, 5)
          .use(rail, M.WOOD);
    }
  }
  const k = Math.floor(L / 7);
  mb.use(b.style === 'arch' ? 0xcfcabd : rail, b.style === 'arch' ? M.STONE : M.WOOD);
  for (let i = 1; i <= k; i++) {
    const s = i / (k + 1);
    for (const e of [-1, 1]) {
      const q = P(s, e * (r - 0.35), -0.3);
      mb.cyl(q[0], q[1] - 3.2, q[2], b.style === 'arch' ? 0.35 : 0.16, 3.2, lod ? 4 : 8, { cap: false });
    }
  }
  if (lod === 0) {
    const w = Math.max(2, Math.round(L / 6));
    for (let i = 0; i < w; i++)
      out.walk([
        P(i / w, -r + 0.15, 0),
        P(i / w, r - 0.15, 0),
        P((i + 1) / w, r - 0.15, 0),
        P((i + 1) / w, -r + 0.15, 0),
      ]);
    for (const e of [-1, 1])
      for (let i = 0; i < w; i++) {
        const q = P((i + 0.5) / w, e * (r - 0.09), 0);
        out.block({ x: q[0], z: q[2], yaw: Math.atan2(ux, uz), w: 0.15, d: L / w, y0: q[1] - 0.4, y1: q[1] + 1 });
      }
  }
}
/** Steps along a steep stretch of a way: level treads that follow the ground. */
export function stairs(t, c, [ki, w, P], lod, out) {
  const p = [];
  for (let i = 0; i < P.length; i += 2) p.push([c.x + P[i] / 100, c.z + P[i + 1] / 100]);
  if (p.length < 2) return;
  const H = t.h,
    k = KINDS[ki],
    r = w / 2,
    S = [0];
  for (let i = 1; i < p.length; i++) S.push(S[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const L = S[S.length - 1];
  if (L < 0.5) return;
  const nr = p.map((q, i) => {
      const a = p[Math.max(0, i - 1)],
        b = p[Math.min(p.length - 1, i + 1)],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(a[1] - b[1]) / l, (b[0] - a[0]) / l];
    }),
    at2 = (s, e) => {
      let i = 1;
      while (i < p.length - 1 && S[i] < s) i++;
      const f = Math.min(1, Math.max(0, (s - S[i - 1]) / (S[i] - S[i - 1] || 1))),
        x = p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f,
        z = p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f,
        nx = nr[i - 1][0] + (nr[i][0] - nr[i - 1][0]) * f,
        nz = nr[i - 1][1] + (nr[i][1] - nr[i - 1][1]) * f;
      return [x + nx * e, z + nz * e];
    },
    hi = (s) =>
      Math.max(
        ...[-r, 0, r].map((e) => {
          const q = at2(s, e);
          return H.at(q[0], q[1]);
        }),
      ),
    up = LIFT[lod](k.lv) - 0.01,
    mb = out.mesh('city'),
    N = Math.max(1, Math.round(L / (lod ? 3 : 0.36))),
    lv = [];
  for (let i = 0; i < N; i++) {
    const a = hi((i / N) * L),
      b = hi(((i + 1) / N) * L);
    lv.push(lod ? 0 : Math.ceil((Math.max(a, b) + 0.05) / 0.15) * 0.15);
  }
  if (lod) {
    mb.use(0xd5cfbf, M.STONE);
    for (let i = 0; i < N; i++) {
      const q = (s, e) => {
          const v = at2(s, e);
          return [v[0], hi(s) + up, v[1]];
        },
        a = (i / N) * L,
        b = ((i + 1) / N) * L;
      mb.quad(q(a, -r), q(a, r), q(b, r), q(b, -r));
    }
    return;
  }
  for (let i = 0; i < N;) {
    let j = i + 1;
    while (j < N && lv[j] === lv[i] && ((j - i) * L) / N < 4) j++;
    const a = (i / N) * L,
      b = (j / N) * L,
      y = lv[i],
      q = [
        [a, -r],
        [a, r],
        [b, r],
        [b, -r],
      ].map(([s, e]) => at2(s, e)),
      T = q.map((v) => [v[0], y, v[1]]),
      B = q.map((v) => [v[0], Math.min(H.at(v[0], v[1]), y) - 0.35, v[1]]);
    mb.use(k.id === 'trail' ? 0xb99468 : 0xd9d3c4, k.id === 'trail' ? M.WOOD : M.STONE).quad(T[0], T[1], T[2], T[3]);
    mb.color(k.id === 'trail' ? 0x9a7658 : 0xbdb7a8);
    mb.quad(B[1], B[2], T[2], T[1]);
    mb.quad(B[3], B[0], T[0], T[3]);
    mb.quad(B[0], B[1], T[1], T[0]);
    mb.quad(B[2], B[3], T[3], T[2]);
    i = j;
  }
  const m = Math.max(1, Math.round(L / 5)),
    y = (s) => hi(s) + 0.12;
  for (let i = 0; i < m; i++) {
    const a = (i / m) * L,
      b = ((i + 1) / m) * L,
      q = (s, e) => {
        const v = at2(s, e);
        return [v[0], y(s), v[1]];
      };
    out.walk([q(a, -r), q(a, r), q(b, r), q(b, -r)]);
  }
  if (r > 1) {
    mb.use(STEEL, M.PLAIN);
    const Q = (s) => {
        const v = at2(s, r - 0.12);
        return [v[0], y(s) + 0.85, v[1]];
      },
      n = Math.max(1, Math.round(L / 2.4));
    for (let i = 0; i <= n; i++) {
      const q = Q((i / n) * L);
      mb.box(q[0] - 0.03, q[1] - 1, q[2] - 0.03, q[0] + 0.03, q[1], q[2] + 0.03, 'xXzZ');
      if (i < n) mb.beam(q, Q(((i + 1) / n) * L), 0.06, 0.06, false);
    }
  }
}
