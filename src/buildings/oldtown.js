// The low city: wooden townhouses, signboard shops, row houses, bath house, workshops and small flats of 下町, plus two character quarters:
// style 'monzen' (云见, streets in front of the temple) and style 'kura' (仓里, clay-walled merchant town).
// How a type works: plan(c) runs once per lod and once for far() (lod 3, no mesh). It takes its decisions from c.r in the same order every time, puts up the masses with
// c.vol() and the roofs with c.gab() / c.iri() / c.flat(), which draw what the lod needs, and adds detail only where c.lod is 0, with private streams c.sub(tag).
//  - Ground floor fronts are made of "items" (door, lattice, stall, glass, shutter ...): fit() chooses the widths, c.row() builds them. A row IS the wall between two heights.
//  - Wall parts work in a wall frame: wall in the plane z, looking towards +z, x to the right.
import { fitHouse } from './farhouse.js';
import { lotLife } from './houses_walls.js';
import { M, FAR } from '../../core/matids.js';
import { BFLAG } from '../../core/constants.js';
import { triangulate } from '../../core/geo.js';
import { Rng, hashN, hashStr } from '../../core/rng.js';
import { mixHex } from '../../core/plantkit.js';
import * as K from '../../core/buildkit.js';
export const family = 'oldtown';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t,
  dark = (h, k = 0.3) => mixHex(h, 0x3f4a63, k),
  light = (h, k = 0.3) => mixHex(h, 0xf8f4ea, k);
const TAGS = new Map(),
  tagHash = (t) => {
    let h = TAGS.get(t);
    if (h === undefined) TAGS.set(t, (h = hashStr(t)));
    return h;
  };

// ------------------------------------------------------------------------------------------------ colours and trades
const WOOD = [0x8f6a4a, 0x7d5f45, 0x9f7a56, 0xa87f58, 0x86644c, 0xb98a5e, 0x75594a],
  CHAR = [0x6b5a50, 0x64584f, 0x70604f, 0x5c5560],
  PLASTER = [0xf4f1ea, 0xf0e6d2, 0xe8dccb, 0xe6d6ba, 0xdcc79e, 0xd9b98c, 0xe4d9cf, 0xd6c3b0];
const TILE = [0x5f6f88, 0x5a6a7e, 0x4f6a72, 0x6b7484, 0x56667c, 0x67788e, 0x7a6a78, 0x8c5f4e, 0x5e7a78],
  TIN = [0x7f93a8, 0x6f9a94, 0xb0705a, 0x9a7f6a, 0x8fa6c2, 0x7a8a7c, 0xa9b4ba],
  COPPER = [0x7fb3a0, 0x8fbfa8, 0x6fa595, 0x9ab8a0, 0xa88a68, 0x86a88e];
const MORTAR = [0xe9d9c3, 0xd9cfc0, 0xcfd6d2, 0xe3d3bd, 0xd3c0a8, 0xc9cfcf, 0xe6ddc8, 0xcbb9a2],
  TILES_WALL = [0xc9d8cc, 0xe6d3b8, 0xb9c9d6, 0xd9b9a4, 0xe9e2d0, 0xc3a68e, 0xa9bdb0],
  GLOW = 0xf6e6c0;
const CLOTH = [0x4a5a94, 0x3f6a8a, 0x8a4a5a, 0x4f7a62, 0xc9553f, 0xe9dfc8, 0x6a5a8a, 0xd98a4a];
/** Trades: h / v / s = slots of the sign atlas, pal = colours of the goods, look = items of the shop front in the order of preference. */
const TR = {
  sweets: {
    h: [96, 103, 110, 96],
    v: [84],
    pal: [0xf2a9c0, 0x9fcf7a, 0xf8f1e0, 0xb9795a, 0xe5836a, 0xf2d58a],
    look: ['stall', 'counter', 'glass'],
  },
  tea: {
    h: [98, 4],
    v: [77, 94],
    s: 29,
    pal: [0x5f9a5a, 0x3f7a5e, 0xe9dfc8, 0xb98a5e, 0xc9a24a],
    look: ['stall', 'glass', 'display'],
  },
  sake: {
    h: [102, 47],
    v: [91],
    s: 11,
    pal: [0x5f8a62, 0x8a5f42, 0xe9e4d8, 0x4f7a8a, 0xc9d8c0, 0xb94a3a],
    look: ['stall', 'glass', 'lattice'],
  },
  soba: { h: [97, 105], v: [82], pal: [0xe6d6ba, 0xb98a5e, 0xc9553f], look: ['display', 'lattice', 'plast'], eat: 1 },
  senbei: { h: [109], v: [85], pal: [0xc98a4a, 0xa8683a, 0xe9c98a, 0x5a5a50, 0xf2e2bc], look: ['counter', 'stall'] },
  dagashi: {
    h: [5, 23, 37],
    v: [83],
    pal: [0xe5522f, 0xf2c33c, 0x4fa8d8, 0x6fc07a, 0xf28ab0, 0xf7f0dc],
    look: ['stall', 'glass'],
  },
  kimono: {
    h: [106, 13],
    v: [89],
    pal: [0xd8688a, 0x6a5fa8, 0xf2b8c8, 0x3f8a9a, 0xe9c36a, 0xc9483f],
    look: ['display', 'glass', 'stall'],
  },
  bamboo: { h: [107, 32], v: [88], pal: [0xd3b078, 0xb98a5e, 0xe6cf9a, 0x9f7a4a], look: ['stall', 'glass'] },
  medicine: {
    h: [108, 10],
    v: [92],
    s: 2,
    pal: [0xf4f1ea, 0x6fb48c, 0xc9553f, 0xd9b45a, 0x9fc4d8],
    look: ['glass', 'display'],
  },
  brush: {
    h: [101, 12],
    v: [93],
    s: 13,
    pal: [0xc98468, 0x5b7fa8, 0xe6dac0, 0x7a9a72, 0x8a5a6a],
    look: ['stall', 'glass'],
  },
  pawn: { h: [104], v: [79], s: 25, pal: [0xc9a24a, 0x8a9ab0], look: ['lattice', 'plast'] },
  eel: { h: [111], v: [85], pal: [0x8a5a3a, 0xc9553f, 0xe6cf9a], look: ['counter', 'lattice', 'display'], eat: 1 },
  fish: { h: [27], v: [7], pal: [0x9fc4d8, 0xe5836a, 0xc9d8e0, 0xf2c8b8, 0x7fa8c8], look: ['stall'], food: 1 },
  veg: {
    h: [11, 19],
    v: [83],
    pal: [0x7fbf63, 0xe5522f, 0xf2b33c, 0x8a6aa8, 0xf4efdc, 0xef8a4a],
    look: ['stall'],
    food: 1,
  },
  books: {
    h: [12, 1],
    v: [93],
    s: 13,
    pal: [0xc98468, 0x5b7fa8, 0xe6dac0, 0x7a9a72, 0xd9a24a],
    look: ['stall', 'glass'],
  },
  izakaya: { h: [42, 47, 55], v: [8, 16], pal: [0xb94a3a, 0xe9dfc8], look: ['lattice', 'glass', 'plast'], eat: 1 },
  diner: {
    h: [43, 48, 52, 40],
    v: [0, 9],
    s: 10,
    pal: [0xf2c33c, 0xc9553f, 0xe9dfc8],
    look: ['display', 'glass', 'counter'],
    eat: 1,
  },
  barber: { h: [14], v: [6], s: 18, pal: [0xe5522f, 0x3f8fd0, 0xf4f1ea], look: ['glass'] },
  bike: { h: [16], v: [12], s: 16, pal: [0x5b8fd0, 0xe5522f, 0x6fb48c, 0x9fa8b2], look: ['stall', 'shutter'] },
  laundry: { h: [35], v: [6], s: 26, pal: [0xf4f4f0, 0x9fd0e0], look: ['glass'] },
  tailor: { h: [33, 25, 13], v: [89], pal: [0x7f93c4, 0xd8a8b8, 0xe6dac0, 0x6a8a7a], look: ['glass', 'display'] },
  clock: { h: [38], v: [77], pal: [0xd9b45a, 0xb98a5e, 0xf4f1ea], look: ['display', 'glass'] },
  flower: { h: [8], v: [83], s: 19, pal: [0xf2a9c0, 0xf7e07a, 0xe5627a, 0xffffff, 0xc9a0e0], look: ['stall'] },
  cafe: { h: [34, 9, 3], v: [6], s: 7, pal: [0xf4f1ea, 0xb98a5e], look: ['glass', 'plast'], eat: 1 },
  bread: { h: [2, 17], v: [6], s: 9, pal: [0xd9a25a, 0xc98a4a, 0xf2d9a8, 0xb9703a], look: ['glass', 'counter'] },
  tofu: { h: [58], v: [85], pal: [0xf8f6ee, 0xf0e6c8, 0x9fcfd8], look: ['counter', 'stall'], food: 1 },
  house: { h: [], v: [], pal: [0xb98a5e], look: ['lattice', 'board', 'plast'] },
};
const EVERYDAY = [
  [
    'sweets',
    'tea',
    'sake',
    'soba',
    'senbei',
    'dagashi',
    'medicine',
    'brush',
    'pawn',
    'fish',
    'veg',
    'books',
    'izakaya',
    'diner',
    'barber',
    'bike',
    'tailor',
    'clock',
    'flower',
    'cafe',
    'bread',
    'tofu',
    'bamboo',
    'kimono',
    'eel',
  ],
  [3, 2, 2, 2, 2, 3, 1.5, 1, 1, 2, 3, 2, 3, 3, 2, 1.5, 1.5, 1, 1.5, 2, 2, 2, 1, 1, 1],
];

// ------------------------------------------------------------------------------------------------ small geometry
const Q = (mb, x0, y0, x1, y1, z) => mb.box(x0, y0, z, x1, y1, z, 'Z');
/** Tilted roof panel A B C D (top points, counter-clockwise from outside, AB = eave) with thickness th: tiles above, light edge, soffit. */
function pan(
  mb,
  A,
  B,
  C,
  D,
  th,
  hex,
  mat,
  { f = true, l = true, r = true, under = true, edge = light(hex, 0.22) } = {},
) {
  mb.use(hex, mat)._roofPoly([A, B, C, D]);
  if (!th) return;
  const o = (p) => [p[0], p[1] - th, p[2]],
    a = o(A),
    b = o(B),
    c = o(C),
    d = o(D);
  mb.use(edge, M.PLAIN);
  if (f) mb.quad(a, b, B, A);
  if (l) mb.quad(d, a, A, D);
  if (r) mb.quad(b, c, C, B);
  if (under) mb.use(dark(edge, 0.25), M.PLAIN).quad(a, d, c, b);
}
/** Vertical polygon [[x,y],...] in the plane z facing +z. */
function vpoly(mb, p, z) {
  const k = mb.nv;
  let s = 0;
  p.forEach((q, i) => {
    const r = p[(i + 1) % p.length];
    s += q[0] * r[1] - r[0] * q[1];
  });
  for (const q of p) mb.v(q[0], q[1], z, 0, 0, 1, q[0], q[1]);
  for (const [a, b, c] of triangulate(p)) {
    const w = (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]);
    w > 0 ? mb.i3(k + a, k + b, k + c) : mb.i3(k + a, k + c, k + b);
  }
  void s;
}
/** Rim along an outline [[x,y],...] running left to right, from z0 to z1 (top faces of a board). */
function rim(mb, p, z0, z1) {
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i],
      b = p[i + 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-3)
      mb.quad([a[0], a[1], z1], [b[0], b[1], z1], [b[0], b[1], z0], [a[0], a[1], z0]);
  }
}
/** Ridge along local x from xa to xb on height y: 'tile' | 'heavy' (merchant houses: courses of tiles, white joint, end tiles with horns) | 'metal'. */
function ridge(mb, xa, xb, y, z, hex, style) {
  const p = [
      [xa, z],
      [xb, z],
    ],
    d = dark(hex, 0.22);
  if (style === 'metal') {
    mb.use(d, M.PLAIN);
    K.sweep(
      mb,
      p,
      [
        [-0.16, -0.08],
        [-0.03, 0.05],
        [0.03, 0.05],
        [0.16, -0.08],
      ],
      { y },
    );
    return;
  }
  if (style === 'tile') {
    mb.use(d, M.PLAIN);
    K.sweep(
      mb,
      p,
      [
        [-0.18, -0.12],
        [-0.13, 0.12],
        [-0.05, 0.2],
        [0.05, 0.2],
        [0.13, 0.12],
        [0.18, -0.12],
      ],
      { y },
    );
    return;
  }
  mb.use(d, M.PLAIN);
  K.sweep(
    mb,
    p,
    [
      [-0.24, -0.16],
      [-0.24, 0.16],
      [0.24, 0.16],
      [0.24, -0.16],
    ],
    { y },
  );
  mb.use(0xe9e6de, M.PLAIN);
  K.sweep(
    mb,
    p,
    [
      [-0.19, 0.16],
      [-0.19, 0.3],
      [0.19, 0.3],
      [0.19, 0.16],
    ],
    { y },
  );
  mb.use(d, M.PLAIN);
  K.sweep(
    mb,
    p,
    [
      [-0.25, 0.3],
      [-0.2, 0.46],
      [0, 0.56],
      [0.2, 0.46],
      [0.25, 0.3],
      [-0.25, 0.3],
    ],
    { y },
  );
  for (const s of [-1, 1]) {
    const x = s < 0 ? xa : xb,
      w = 0.16;
    K.at(mb, x + s * 0.02, y, z, (s * Math.PI) / 2, () => {
      const o = [
        [-0.44, -0.22],
        [0.44, -0.22],
        [0.36, 0.34],
        [0.46, 0.66],
        [0.18, 0.6],
        [0, 0.94],
        [-0.18, 0.6],
        [-0.46, 0.66],
        [-0.36, 0.34],
      ];
      mb.use(d, M.PLAIN);
      vpoly(mb, o, w);
      K.at(mb, 0, 0, 0, Math.PI, () =>
        vpoly(
          mb,
          o.map(([a, b]) => [-a, b]),
          0,
        ),
      );
      rim(mb, [o[8], o[7], o[6], o[5], o[4], o[3], o[2]], 0, w);
      rim(mb, [o[0], o[8]], 0, w);
      rim(mb, [o[2], o[1]], 0, w);
      mb.use(light(hex, 0.3), M.PLAIN);
      K.disc(mb, 0, 0.16, w + 0.022, 0.17, 8);
    });
  }
}
const leaf = (mb, x, y, z, r, hex, sy = 1) => mb.use(hex, M.LEAVES).sphere(x, y, z, r, 6, 3, { sy });
/** Pots, boxes and buckets with plants along x, back against z (depth d). */
function pots(mb, x0, x1, y, z, r, { d = 0.34, dense = 1 } = {}) {
  const G = [0x6fb45c, 0x5ba35a, 0x8cc66e, 0x7fbf63, 0x4f9a5f],
    P = [0xc98468, 0xb9694e, 0x5f86a8, 0xe6dfd2, 0x9f8a78, 0x7f93a8],
    F = [0xf2a9c0, 0xf6d25a, 0xffffff, 0xb79ae0, 0xe5627a, 0x7f8fe0];
  let x = x0;
  while (x < x1 - 0.2) {
    const k = r.next(),
      s = r.f(0.1, 0.17),
      g = r.pick(G),
      c = r.pick(P),
      f = r.pick(F),
      zz = z + 0.05 + s + r.f(0, Math.max(0, d - 2 * s)),
      n = r.next();
    let w = 2 * s + r.f(0.03, 0.12) / dense;
    if (k < 0.2 && x1 - x > 0.6) {
      w = 0.6;
      mb.use(0xe9ecec, M.PLAIN).box(x, y, z + 0.05, x + 0.5, y + 0.2, z + 0.33);
      for (let i = 0; i < 3; i++) leaf(mb, x + 0.1 + i * 0.15, y + 0.24, z + 0.19, 0.1, i % 2 ? g : light(g, 0.15));
    } else {
      const h = s * 1.7;
      mb.use(c, M.PLAIN).cyl(x + s, y, zz, s * 0.76, h, 6, { r1: s });
      if (k < 0.38) {
        mb.use(g, M.LEAVES).cyl(x + s, y + h, zz, s * 1.05, s * 5, 5, { r1: 0.02, cap: false, capBottom: true });
      } else if (k < 0.52) {
        mb.use(0xb98a5e, M.PLAIN);
        for (const q of [-1, 1])
          mb.box(x + s + q * s * 0.7 - 0.01, y + h, zz, x + s + q * s * 0.7 + 0.01, y + 1.15, zz, 'zZ');
        leaf(mb, x + s, y + 0.75, zz, s * 1.05, g, 2.6);
        leaf(mb, x + s + 0.05, y + 0.85, zz + s * 0.8, 0.06, f);
        leaf(mb, x + s - 0.06, y + 0.55, zz + s * 0.85, 0.06, f);
      } else {
        leaf(mb, x + s, y + h + s * 0.8, zz, s * 1.3, g, r.f(0.8, 1.25));
        if (n < 0.45) {
          leaf(mb, x + s + s * 0.7, y + h + s * 1.35, zz + s * 0.6, 0.055, f);
          leaf(mb, x + s - s * 0.6, y + h + s * 1.1, zz + s * 0.9, 0.055, f);
        }
      }
    }
    x += w;
  }
}
/** Three step shelf full of small pots. */
function potShelf(mb, x, y, z, w, r) {
  mb.use(0x9f7a56, M.WOOD);
  for (let i = 0; i < 3; i++) {
    mb.box(x, y + 0.2 + i * 0.26, z + 0.6 - (i + 1) * 0.2, x + w, y + 0.24 + i * 0.26, z + 0.6 - i * 0.2, 'xXyYZz');
  }
  for (const X of [x, x + w - 0.04])
    mb.box(X, y, z + 0.02, X + 0.04, y + 0.72, z + 0.06, 'xXZz').box(
      X,
      y,
      z + 0.52,
      X + 0.04,
      y + 0.2,
      z + 0.56,
      'xXZz',
    );
  const n = Math.floor(w / 0.24);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < n; j++)
      if (r.chance(0.8)) {
        const X = x + 0.12 + j * 0.24,
          Y = y + 0.24 + i * 0.26,
          Z = z + 0.5 - i * 0.2;
        mb.use(r.pick([0xc98468, 0xe6dfd2, 0x5f86a8]), M.PLAIN).cyl(X, Y, Z, 0.055, 0.1, 5, { r1: 0.075, cap: false });
        leaf(mb, X, Y + 0.16, Z, 0.09, r.pick([0x6fb45c, 0x8cc66e, 0xf2a9c0, 0x5ba35a]));
      }
}
/** Bamboo blind hanging at z + 0.16, top edge y1. */
function sudare(mb, x0, x1, y0, y1, z, hex = 0xd9bf86) {
  const Z = z + 0.16,
    uv = [
      [y0 * 3, 0],
      [y0 * 3, x1 - x0],
      [y1 * 3, x1 - x0],
      [y1 * 3, 0],
    ];
  mb.use(hex, M.WOOD).quad([x0, y0, Z], [x1, y0, Z], [x1, y1, Z], [x0, y1, Z], uv);
  mb.quad([x1, y0, Z], [x0, y0, Z], [x0, y1, Z], [x1, y1, Z], uv);
  mb.use(dark(hex, 0.45), M.PLAIN);
  for (const t of [0.22, 0.78]) {
    const X = lerp(x0, x1, t);
    Q(mb, X - 0.012, y0, X + 0.012, y1, Z + 0.022);
  }
  mb.box(x0 - 0.02, y0 - 0.03, Z - 0.012, x1 + 0.02, y0, Z + 0.024, 'xXyYzZ').box(
    x0 - 0.02,
    y1,
    Z - 0.012,
    x1 + 0.02,
    y1 + 0.03,
    Z + 0.024,
    'xXyYzZ',
  );
}
/** Reed screen leaning against the eaves. */
function yoshizu(mb, x0, x1, y, z, h, lean = 0.55) {
  const uv = [
      [0, 0],
      [x1 - x0, 0],
      [x1 - x0, h],
      [0, h],
    ],
    a = [x0, y, z + lean],
    b = [x1, y, z + lean],
    c = [x1, y + h, z + 0.06],
    d = [x0, y + h, z + 0.06];
  mb.use(0xd3b078, M.WOOD).quad(a, b, c, d, uv);
  mb.quad(b, a, d, c, uv);
  mb.use(0x8f6a4a, M.PLAIN);
  for (const t of [0.2, 0.55, 0.88]) {
    const Y = y + h * t,
      Z = lerp(z + lean, z + 0.06, t) + 0.022;
    mb.quad([x0, Y, Z], [x1, Y, Z], [x1, Y + 0.03, Z - (0.03 * lean) / h], [x0, Y + 0.03, Z - (0.03 * lean) / h]);
  }
}
/** Curved bamboo skirt at the foot of a wall. */
function inuyarai(mb, x0, x1, y, z, hex = 0xc79f62) {
  const d = 0.42,
    h = 0.78,
    n = 4,
    P = (i) => {
      const a = (i / n) * Math.PI * 0.5;
      return [z + d * Math.cos(a), y + h * Math.sin(a)];
    };
  mb.use(hex, M.WOOD);
  for (let i = 0; i < n; i++) {
    const a = P(i),
      b = P(i + 1);
    mb.quad(
      [x0, a[1], a[0]],
      [x1, a[1], a[0]],
      [x1, b[1], b[0]],
      [x0, b[1], b[0]],
      [
        [0, i * 0.3],
        [x1 - x0, i * 0.3],
        [x1 - x0, i * 0.3 + 0.3],
        [0, i * 0.3 + 0.3],
      ],
    );
  }
  mb.use(dark(hex, 0.25), M.PLAIN);
  for (const s of [-1, 1])
    for (let i = 0; i < n; i++) {
      const a = P(i),
        b = P(i + 1),
        X = s < 0 ? x0 : x1,
        q = [
          [X, y, z],
          [X, a[1], a[0]],
          [X, b[1], b[0]],
        ];
      if (s > 0) q.reverse();
      mb.tri(...q);
    }
  const a = P(2),
    b = P(2.2);
  mb.quad(
    [x0, a[1] - 0.03, a[0] + 0.035],
    [x1, a[1] - 0.03, a[0] + 0.035],
    [x1, b[1], b[0] + 0.035],
    [x0, b[1], b[0] + 0.035],
  );
}
/** Wooden rain barrel with a pyramid of fire buckets. */
function rainBarrel(mb, x, y, z) {
  const w = 0xa87f58;
  mb.use(w, M.WOOD).cyl(x, y, z, 0.3, 0.74, 9, { r1: 0.33 });
  mb.use(0x6f7d92, M.PLAIN);
  for (const h of [0.12, 0.54]) mb.cyl(x, y + h, z, 0.335, 0.05, 9, { r1: 0.34, cap: false });
  mb.use(light(w, 0.25), M.WOOD);
  for (const [a, b] of [
    [-0.17, 0],
    [0.17, 0],
    [0, 1],
  ])
    mb.cyl(x + a, y + 0.76 + b * 0.25, z, 0.13, 0.22, 7, { r1: 0.15 });
}
/** Small cat. */
function cat(mb, x, y, z, yaw, hex) {
  K.at(mb, x, y, z, yaw, () => {
    mb.use(hex, M.PLAIN).sphere(0, 0.12, 0, 0.12, 6, 4, { sy: 1 });
    mb.sphere(0, 0.28, 0.08, 0.085, 6, 4);
    for (const s of [-1, 1]) mb.cyl(s * 0.045, 0.34, 0.07, 0.03, 0.06, 3, { r1: 0.003, cap: false });
    K.beam(mb, [0, 0.03, -0.08], [0.16, 0.04, -0.2], 0.035, 0.035);
  });
}
const bench = (mb, x, y, z, w, hex) => {
  mb.use(0x9f7a56, M.WOOD);
  for (const s of [-1, 1]) mb.cbox(x + s * (w / 2 - 0.15), y, z, 0.07, 0.36, 0.4, 'xXzZ');
  mb.use(hex ?? 0xb98a5e, hex ? M.PLAIN : M.WOOD).cbox(x, y + 0.36, z, w, 0.07, 0.5, 'xXyYzZ');
};
/** Big oiled paper parasol. */
const parasol = (mb, x, y, z, r, hex) => {
  mb.use(0x8f6a4a, M.PLAIN).cyl(x, y, z, 0.03, 2.6, 5, { cap: false });
  mb.use(hex, M.PLAIN).cyl(x, y + 2.15, z, r, 0.5, 14, { r1: 0.03, cap: false });
  mb.use(light(hex, 0.35), M.PLAIN).cyl(x, y + 2.13, z, r, 0.02, 14, { cap: false, capBottom: true });
  mb.use(0xf4efe0, M.PLAIN).cyl(x, y + 2.15 + 0.25, z, r * 0.52, 0.035, 14, { r1: r * 0.47, cap: false });
};
/** Straw wrapped sake barrel. */
const cask = (mb, x, y, z, i = 0) => {
  mb.use(0xf0e4c4, M.PLAIN).cyl(x, y, z, 0.27, 0.56, 10);
  mb.use([0xc9483f, 0x3f6a9a, 0x4f8a5f][i % 3], M.PLAIN);
  Q(mb, x - 0.13, y + 0.14, x + 0.13, y + 0.42, z + 0.285);
  mb.use(0xa87f42, M.PLAIN);
  for (const h of [0.05, 0.47]) mb.cyl(x, y + h, z, 0.283, 0.04, 10, { cap: false });
};
/** Things on a board from x0 to x1: rows of small boxes, bottles or bowls in the colours of the trade. */
function wares(mb, x0, x1, y, z0, z1, pal, r, { h = [0.07, 0.2], w = [0.12, 0.3], round = 0 } = {}) {
  let x = x0;
  while (x < x1 - 0.08) {
    const a = Math.min(r.f(...w), x1 - x),
      k = r.f(...h),
      c = r.pick(pal);
    mb.use(c, M.PLAIN);
    if (r.chance(round)) mb.cyl(x + a / 2, y, (z0 + z1) / 2, Math.min(a, z1 - z0) * 0.42, k, 6);
    else mb.box(x + 0.01, y, z0, x + a - 0.01, y + k, z1);
    x += a + r.f(0.01, 0.05);
  }
}

// ------------------------------------------------------------------------------------------------ ground floor items: fill a..b, 0..h; z = outer plane, panel 0.09 behind
/** Vertical bars between y0 and y1 from the panel plane to just behind the posts. rhythm: 1 even, 2 every third one thicker. */
function bars(mb, a, b, y0, y1, z0, z1, hex, step, w, rhythm = 1) {
  const n = clamp(Math.round((b - a) / step), 2, 26);
  mb.use(hex, M.PLAIN);
  for (let i = 0; i < n; i++) {
    const x = a + ((b - a) * (i + 0.5)) / n,
      e = (rhythm > 1 && i % 3 === 0 ? w * 1.9 : w) / 2;
    mb.box(x - e, y0, z0, x + e, y1, z1, 'xXZ');
  }
}
const ITEM = {
  door(mb, a, b, h, z, s, r) {
    // pair of sliding lattice doors with a glazed transom
    const P = z - 0.09,
      hd = 2.02,
      m = (a + b) / 2,
      w = s.door;
    mb.use(0xc9ced0, M.STONE).box(a, 0, P, b, 0.06, z + 0.12, 'xXYZ');
    for (const i of [0, 1]) {
      const x0 = i ? m : a,
        x1 = i ? b : m,
        e = P + 0.05 - i * 0.02;
      K.sash(mb, x0, 0.46, x1, hd, e, { t: 0.055, rec: 0.03, hex: w, glass: { lattice: w } });
      mb.use(w, M.WOOD);
      Q(mb, x0, 0.06, x1, 0.46, e);
    }
    mb.use(w, M.PLAIN);
    mb.box(a, hd, P, b, hd + 0.07, z - 0.02, 'yYZ');
    if (h - hd > 0.2) K.sash(mb, a, hd + 0.07, b, h, P, { t: 0.05, rec: 0.03, nx: 3, hex: w, glass: GLOW });
    else {
      mb.use(w, M.WOOD);
      Q(mb, a, hd + 0.07, b, h, P);
    }
    if (s.noLamp) return;
    if (r.chance(0.6)) {
      mb.use(0xf4efe2, M.PLAIN).box(b + 0.0, 1.5, z + 0.03, b + 0.09, 1.72, z + 0.055, 'xXyYZ');
    }
    if (r.chance(0.7)) K.lampWall(mb, a - 0.06, 1.95, z + 0.03, r.pick(['globe', 'box']));
  },
  porch(mb, a, b, h, z, s, r) {
    // recessed entrance
    const d = 1.05;
    mb.use(s.wall2, M.PLASTER);
    K.hollow(mb, a, 0.0, z - d, b, h, z, 'xX');
    mb.use(s.wood, M.WOOD);
    K.hollow(mb, a, 0, z - d, b, h, z, 'Y');
    mb.use(0xbfc6c8, M.STONE).box(a - 0.02, 0, z - d, b + 0.02, 0.035, z + 0.1, 'YZxX');
    ITEM.door(mb, a, b, h, z - d + 0.09, { ...s, noLamp: 1 }, new Rng(7));
    mb.use(0xfff0cc, M.EMISSIVE, 90).cbox((a + b) / 2, h - 0.22, z - 0.5, 0.2, 0.22, 0.2, 'xXyzZ');
    void r;
  },
  lattice(mb, a, b, h, z, s, r) {
    const P = z - 0.09,
      sill = r.pick([0.32, 0.5, 0.72, 0.5]),
      stone = r.chance(0.35),
      k = r.i(0, 3);
    mb.use(stone ? 0xbcc3c4 : s.wood, stone ? M.STONE : M.WOOD);
    Q(mb, a, 0, b, sill, stone ? P + 0.03 : P);
    mb.use(s.wood, M.PLAIN);
    mb.box(a, sill, P, b, sill + 0.07, z - 0.012, 'YZ' + (stone ? '' : 'y'));
    K.pane(mb, a, sill + 0.07, b, h, P, GLOW);
    bars(
      mb,
      a,
      b,
      sill + 0.07,
      h,
      P,
      z - 0.02,
      s.lat,
      [0.13, 0.15, 0.17, 0.22][k],
      [0.045, 0.048, 0.065, 0.1][k],
      k === 1 ? 2 : 1,
    );
    mb.use(s.lat, M.PLAIN);
    for (const t of [0.35, 0.7]) {
      const y = lerp(sill, h, t);
      mb.box(a, y, P, b, y + 0.035, z - 0.045, 'yYZ');
    }
  },
  bay(mb, a, b, h, z, s, r) {
    // lattice standing out from the wall on stone feet
    const d = 0.3,
      y0 = r.pick([0.3, 0.42, 0.55]),
      y1 = h - 0.12,
      P = z - 0.09,
      F = z + d;
    mb.use(s.wood, M.WOOD);
    Q(mb, a, 0, b, h, P);
    mb.use(s.wood, M.WOOD)
      .box(a, y0, P, b, y0 + 0.12, F, 'xXyYZ')
      .box(a - 0.03, y1, P, b + 0.03, y1 + 0.06, F + 0.05, 'xXyYZ');
    mb.use(0xb9c0c2, M.STONE);
    for (const x of [a + 0.1, b - 0.2]) mb.box(x, 0, z - 0.02, x + 0.12, y0, F - 0.04, 'xXZ');
    K.pane(mb, a, y0 + 0.12, b, y1, F - 0.09, GLOW);
    mb.use(s.lat, M.PLAIN);
    for (const x of [a, b]) mb.box(x, y0 + 0.12, P, x, y1, F - 0.02, x === a ? 'x' : 'X');
    bars(
      mb,
      a,
      b,
      y0 + 0.12,
      y1,
      F - 0.09,
      F - 0.02,
      s.lat,
      r.pick([0.13, 0.15, 0.18]),
      r.pick([0.045, 0.055]),
      r.i(1, 2),
    );
    mb.use(s.lat, M.PLAIN);
    const ym = lerp(y0, y1, 0.6);
    mb.box(a, ym, F - 0.09, b, ym + 0.035, F - 0.045, 'yYZ');
  },
  glass(mb, a, b, h, z, s, r) {
    // sliding glass doors of an old shop
    const P = z - 0.09,
      n = Math.max(1, Math.round((b - a) / 0.92)),
      hd = Math.min(h - 0.05, r.pick([2.05, 2.2])),
      kick = r.pick([0.3, 0.45, 0.62]),
      w = s.sash,
      store = !s.t.eat && s.t !== TR.house;
    mb.use(0xbfc6c8, M.CONCRETE).box(a, 0, P, b, 0.05, z + 0.04, 'YZxX');
    for (let i = 0; i < n; i++) {
      const x0 = lerp(a, b, i / n),
        x1 = lerp(a, b, (i + 1) / n),
        e = P + 0.05 - (i % 2) * 0.02;
      K.sash(mb, x0, 0.05 + kick, x1, hd, e, {
        t: 0.05,
        rec: 0.05,
        ny: r.i(1, 3),
        hex: w,
        glass: store ? 'store' : GLOW,
      });
      mb.use(w, M.WOOD);
      Q(mb, x0, 0.05, x1, 0.05 + kick, e);
    }
    mb.use(w, M.PLAIN);
    mb.box(a, hd, P, b, hd + 0.06, z - 0.02, 'yYZ');
    if (h - hd > 0.18) K.sash(mb, a, hd + 0.06, b, h, P, { t: 0.04, rec: 0.03, nx: n * 2, hex: w, glass: GLOW });
  },
  stall(mb, a, b, h, z, s, r) {
    // open shop: lit room with shelves, goods on a stepped stand in front
    const d = s.deep,
      W = b - a,
      zb = z - d,
      pal = s.t.pal,
      Y = 0.1;
    mb.use(0xefdfc0, M.EMISSIVE, 45);
    K.hollow(mb, a, Y, zb, b, h + 0.012, z, 'z');
    mb.use(light(s.wood, 0.35), M.WOOD);
    K.hollow(mb, a, 0, zb, b, h + 0.012, z, 'xXY');
    mb.use(0xc3bcae, M.CONCRETE).box(a, 0, zb, b, Y, z - 0.03, 'YZ');
    mb.use(0xfff2d0, M.EMISSIVE, 170);
    const nl = Math.max(1, Math.round(W / 1.6));
    for (let i = 0; i < nl; i++) mb.cbox(a + (W * (i + 0.5)) / nl, h - 0.32, z - d * 0.45, 0.17, 0.2, 0.17, 'xXyYzZ');
    for (const y of [0.95, 1.4, 1.85])
      if (Y + y + 0.3 < h) {
        mb.use(s.wood, M.WOOD).box(a + 0.06, Y + y, zb, b - 0.06, Y + y + 0.04, zb + 0.3, 'yYZxX');
        wares(mb, a + 0.1, b - 0.1, Y + y + 0.04, zb + 0.03, zb + 0.25, pal, r, { h: [0.12, 0.3], w: [0.16, 0.42] });
      }
    const gap = W > 2.4 ? 0.85 : W > 1.7 ? 0.6 : 0,
      right = r.chance(0.5),
      x0 = right ? a + 0.08 : a + gap + 0.08,
      x1 = right ? b - gap - 0.08 : b - 0.08,
      zf = z - 0.1 + Math.min(0.5, s.front - 0.25) * (s.t.food ? 1 : 0.4),
      st = 3,
      D = 0.27;
    for (let i = 0; i < st; i++) {
      const y = Y + 0.32 + i * 0.2,
        zc = zf - i * D;
      mb.use(s.wood, M.WOOD).box(x0, i ? y - 0.2 : 0, zc - D, x1, y, zc, 'xXYZ' + (i === st - 1 ? 'z' : ''));
      wares(mb, x0 + 0.03, x1 - 0.03, y, zc - D + 0.03, zc - 0.03, pal, r, {
        h: s.t.food ? [0.08, 0.16] : [0.05, 0.17],
        w: [0.2, 0.44],
        round: s.t.food ? 0.5 : 0.2,
      });
    }
    if (gap) {
      mb.use(dark(s.wood, 0.15), M.WOOD);
      const X = right ? b - gap * 0.5 : a + gap * 0.5;
      mb.cbox(X, Y, zb + 0.75, gap * 0.8, 0.8, 0.4);
    }
  },
  counter(mb, a, b, h, z, s, r) {
    // take-away window
    const P = z - 0.09,
      y0 = 0.96,
      y1 = Math.min(h - 0.05, 2.12),
      d = 0.75,
      tile = r.chance(0.5);
    mb.use(tile ? r.pick(TILES_WALL) : s.wood, tile ? M.TILE_SMALL : M.WOOD);
    Q(mb, a, 0, b, y0, P);
    mb.use(s.wood, M.WOOD);
    Q(mb, a, y1, b, h, P);
    mb.use(0xf6e6c4, M.EMISSIVE, 60);
    K.hollow(mb, a, y0, P - d, b, y1, P, 'z');
    mb.use(light(s.wood, 0.4), M.PLAIN);
    K.hollow(mb, a, y0, P - d, b, y1, P, 'xXY');
    mb.use(light(s.wood, 0.2), M.WOOD).box(a, y0, P - d, b, y0 + 0.05, z + 0.24, 'YZyxX');
    wares(mb, a + 0.08, b - 0.08, y0 + 0.05, z - 0.08, z + 0.16, s.t.pal, r, { round: 0.3 });
    wares(mb, a + 0.08, b - 0.08, y0 + 0.05, P - 0.6, P - 0.35, s.t.pal, r, { h: [0.15, 0.4], round: 0.4 });
    const n = Math.floor((b - a) / 0.24);
    for (let i = 0; i < n; i++)
      if (r.chance(0.8)) {
        mb.use(r.pick([0xf8f4e8, 0xf8f4e8, 0xe5836a, 0xf2d58a]), M.PLAIN);
        Q(mb, a + 0.05 + i * 0.24, y1 + 0.02, a + 0.21 + i * 0.24, Math.min(h - 0.02, y1 + 0.36), P + 0.022);
      }
    mb.use(0xfff2d0, M.EMISSIVE, 170).cbox((a + b) / 2, y1 - 0.24, P - d * 0.5, 0.16, 0.2, 0.16, 'xXyYzZ');
  },
  display(mb, a, b, h, z, s, r) {
    // show case beside the door
    const P = z - 0.09,
      y0 = r.pick([0.45, 0.62, 0.75]),
      y1 = Math.min(h, r.f(1.85, 2.15)),
      d = 0.5;
    mb.use(s.wood, M.WOOD);
    Q(mb, a, 0, b, y0, P);
    if (h - y1 > 0.02) Q(mb, a, y1, b, h, P);
    mb.use(0xf8ead0, M.EMISSIVE, 70);
    K.hollow(mb, a, y0, P - d, b, y1, P, 'xXz');
    mb.use(0xe9dcc4, M.PLAIN);
    K.hollow(mb, a, y0, P - d, b, y1, P, 'yY');
    const ym = (y0 + y1) / 2 + 0.05;
    mb.use(0xe9e2d2, M.PLAIN).box(a, ym, P - d, b, ym + 0.03, P - 0.16, 'yYZ');
    if (s.t === TR.kimono)
      for (let x = a + 0.45; x < b - 0.3; x += 0.95) {
        const c = r.pick(s.t.pal);
        mb.use(c, M.PLAIN)
          .box(x - 0.42, y0 + 0.75, P - 0.4, x + 0.42, y0 + 1.15, P - 0.36, 'xXyYZ')
          .box(x - 0.24, y0 + 0.05, P - 0.36, x + 0.24, y0 + 1.15, P - 0.3, 'xXYZ');
        mb.use(r.pick(s.t.pal), M.PLAIN).box(x - 0.25, y0 + 0.55, P - 0.3, x + 0.25, y0 + 0.75, P - 0.27, 'xXyYZ');
      }
    else
      for (const [y, z0, z1] of [
        [y0, P - 0.42, P - 0.1],
        [ym + 0.03, P - 0.42, P - 0.2],
      ])
        wares(mb, a + 0.06, b - 0.06, y, z0, z1, s.t.pal, r, { round: 0.6, h: [0.06, 0.24] });
    mb.use(s.sash, M.PLAIN);
    const n = Math.max(1, Math.round((b - a) / 1.1));
    for (let i = 1; i < n; i++) {
      const x = lerp(a, b, i / n);
      mb.box(x - 0.025, y0, P - 0.05, x + 0.025, y1, P, 'xXZ');
    }
    mb.box(a, y0, P, b, y0 + 0.06, z - 0.02, 'YZ');
  },
  board(mb, a, b, h, z, s, r) {
    const P = z - 0.09,
      w = Math.min(1.5, b - a - 0.35);
    mb.use(s.wood, M.WOOD);
    Q(mb, a, 0, b, h, P);
    if (w > 0.45)
      K.windowGeo(mb, (a + b) / 2, 1.05, P, w, r.f(0.75, 0.95), {
        hex: s.sash,
        sillHex: s.wood,
        glass: r.chance(0.5) ? GLOW : undefined,
        grille: r.chance(0.7) ? s.lat : undefined,
      });
  },
  plast(mb, a, b, h, z, s, r) {
    // plaster wall on a boarded skirt, round or low lattice window
    const P = z - 0.09,
      k = r.f(0.55, 0.95),
      m = (a + b) / 2;
    mb.use(s.wood, M.WOOD);
    Q(mb, a, 0, b, k, P);
    mb.use(s.wood, M.PLAIN).box(a, k, P, b, k + 0.05, P + 0.05, 'YZ');
    mb.use(s.wall2, M.PLASTER);
    Q(mb, a, k + 0.0, b, h, P);
    if (b - a > 1.3 && r.chance(0.6)) {
      const w = Math.min(1.0, b - a - 0.4, h - k - 0.3);
      K.windowGeo(mb, m, k + 0.15, P, w, w, { kind: 'round', hex: s.lat, trim: dark(s.wood, 0.1), glass: GLOW });
    } else if (b - a > 0.8) {
      const w = Math.min(1.6, b - a - 0.4);
      K.windowGeo(mb, m, k + 0.14, P, w, Math.min(0.85, h - k - 0.3), {
        hex: s.lat,
        glass: GLOW,
        sill: false,
        grille: s.lat,
      });
    }
  },
  shutter(mb, a, b, h, z, s, r) {
    const P = z - 0.09;
    mb.use(0x9fa8b2, M.PLAIN);
    Q(mb, a, 0, b, h, P);
    K.rollerDoor(mb, a, b, 0, P, h, {
      hex: r.pick([0xc3ccd2, 0xb9c8c0, 0xd6cdb8, 0x9fb4c4, 0xa9bcae]),
      graffiti: r.chance(0.25),
      open: s.shop && r.chance(0.4) ? r.f(0.3, 0.75) : 0,
    });
  },
  amado(mb, a, b, h, z, s) {
    const P = z - 0.09,
      n = Math.max(1, Math.round((b - a) / 0.9));
    for (let i = 0; i < n; i++) {
      const x0 = lerp(a, b, i / n),
        x1 = lerp(a, b, (i + 1) / n),
        e = P + (i % 2) * 0.03;
      mb.use(s.wood, M.WOOD);
      mb.box(x0, 0, P, x1, h, e, i % 2 ? 'xXZ' : 'Z');
      mb.use(dark(s.wood, 0.2), M.PLAIN);
      for (const y of [0.12, 1.05, h - 0.16]) Q(mb, x0 + 0.02, y, x1 - 0.02, y + 0.06, e + 0.022);
    }
  },
  garage(mb, a, b, h, z, s, r) {
    // room for a small van or the workshop yard
    const d = Math.min(s.inner, 4.6),
      zb = z - d;
    mb.use(0xb9b3a8, M.CORRUGATED);
    K.hollow(mb, a, 0, zb, b, h, z, 'xXz');
    mb.use(0xa39c90, M.WOOD);
    K.hollow(mb, a, 0, zb, b, h, z, 'Y');
    mb.use(0xb4b9bc, M.CONCRETE).box(a, 0, zb, b, 0.04, z + 0.05, 'YZxX');
    mb.use(0xfff2d0, M.EMISSIVE, 150).cbox((a + b) / 2, h - 0.1, z - d * 0.45, 0.12, 0.06, 1.1, 'xXyzZ');
    if (d > 3.9 && b - a > 1.95 && r.chance(0.7))
      K.prop(mb, 'truck_kei', (a + b) / 2, 0.04, z - 2.1, r.chance(0.5) ? 0 : Math.PI, 1, r.i(1, 99));
    else {
      wares(mb, a + 0.1, b - 0.1, 0.04, zb + 0.1, zb + 0.6, [0xc79a6c, 0xd3ae82, 0x9fb4c4, 0xe6d2ae], r, {
        h: [0.4, 1.3],
        w: [0.35, 0.8],
      });
      K.prop(mb, 'crates', (a + b) / 2, 0.04, z - 0.8, 0.2);
    }
  },
  work(mb, a, b, h, z, s, r) {
    // tatami maker or joiner: raised floor, bench, stacks of mats or boards
    const d = Math.min(2.1, s.inner),
      zb = z - d,
      tat = s.job === 'tatami',
      W = b - a;
    mb.use(0xe6d6ba, M.EMISSIVE, 40);
    K.hollow(mb, a, 0.0, zb, b, h, z, 'z');
    mb.use(light(s.wood, 0.3), M.WOOD);
    K.hollow(mb, a, 0, zb, b, h, z, 'xXY');
    mb.use(0xc79a6c, M.WOOD).box(a, 0, zb, b, 0.42, z - 0.55, 'YZ');
    mb.use(0xb9b9b4, M.CONCRETE).box(a, 0, z - 0.55, b, 0.03, z + 0.03, 'YZxX');
    mb.use(0xfff2d0, M.EMISSIVE, 170).cbox((a + b) / 2, h - 0.12, z - d * 0.5, 0.9, 0.07, 0.12, 'xXyzZ');
    if (tat) {
      const n = Math.floor(clamp((W * 0.7 - Math.min(1.8, W * 0.52) / 2 - 0.2) / 0.12, 1, 9));
      for (let i = 0; i < n; i++) {
        mb.use(i % 3 ? 0xb9c47a : 0xc9cc8a, M.PLAIN).box(
          a + 0.12 + i * 0.12,
          0.42,
          zb + 0.06,
          a + 0.2 + i * 0.12,
          2.2,
          zb + 0.95,
          'xXYZ',
        );
      }
      mb.use(0xa87f58, M.WOOD).cbox(b - W * 0.3, 0.42, z - 1.15, Math.min(1.7, W * 0.5), 0.32, 0.7);
      mb.use(0xbfc97e, M.PLAIN).cbox(b - W * 0.3, 0.74, z - 1.15, Math.min(1.8, W * 0.52), 0.07, 0.8);
      mb.use(0x5f7a5f, M.PLAIN).cbox(b - W * 0.3, 0.74, z - 0.76, Math.min(1.8, W * 0.52), 0.08, 0.05);
    } else {
      for (let i = 0; i < 7; i++)
        mb.use(i % 2 ? 0xd3ae82 : 0xc79a6c, M.WOOD).box(
          a + 0.1 + i * 0.13,
          0.42,
          zb + 0.05,
          a + 0.2 + i * 0.13,
          1.5 + r.f(0, 0.8),
          zb + 0.12 + r.f(0, 0.3),
          'xXYZ',
        );
      mb.use(0x9f7a56, M.WOOD).cbox(b - W * 0.32, 0.42, z - 1.2, Math.min(1.8, W * 0.5), 0.5, 0.6);
      wares(mb, b - W * 0.55, b - 0.15, 0.92, z - 1.4, z - 1.0, [0x8b99a8, 0xc9553f, 0xd3ae82], r);
      for (let i = 0; i < 5; i++) {
        mb.use(0x8b99a8, M.PLAIN);
        Q(mb, b - 0.3 - i * 0.22, 1.5, b - 0.22 - i * 0.22, 1.75 + (i % 3) * 0.1, zb + 0.03);
      }
    }
  },
};
/** Widths of a row of items: L = [[kind, wish, min, optional?], ...]. Optional ones are dropped until the rest fits, then everything stretches to W. */
function fit(W, L) {
  let l = L.slice();
  while (l.reduce((s, q) => s + q[2], 0) > W) {
    let i = l.length - 1;
    while (i >= 0 && !l[i][3]) i--;
    if (i < 0) {
      if (l.length === 1) break;
      i = l.length - 1;
    }
    l.splice(i, 1);
  }
  const m = l.reduce((s, q) => s + q[2], 0),
    e = l.reduce((s, q) => s + Math.max(0.01, q[1] - q[2]), 0);
  let x = 0;
  return l.map((q) => {
    const w = m > W ? W / l.length : q[2] + ((W - m) * Math.max(0.01, q[1] - q[2])) / e,
      a = x;
    x += w;
    return { k: q[0], a, b: x };
  });
}
const HOLLOW = { porch: 1, stall: 1, garage: 1, work: 1 };

// ------------------------------------------------------------------------------------------------ one building
class Town {
  later = [];
  constructor(b, mb, lod, rng) {
    Object.assign(this, {
      b,
      mb,
      lod,
      r: rng,
      X: b.w / 2,
      Z: b.d / 2,
      vols: [],
      int: b.int ?? 0.5,
      F: Math.min(0, b.front || 0),
      fac: FAR.HOUSE,
    });
    const r = rng,
      V = (l, k = 0.05) => K.vary(r, r.pick(l), k);
    this.old = this.int < 0.35;
    this.m = r.chance(0.5) ? 1 : -1;
    this.roof = V(r.chance(0.86) ? TILE.slice(0, 6) : TILE);
    this.wall = V(PLASTER, 0.04);
    const wood = V(r.chance(0.28) ? CHAR : WOOD, 0.06),
      tin = V(TIN),
      t = r.weighted(...EVERYDAY);
    if (this.old) this.wall = mixHex(this.wall, 0xb9b0a0, 0.14);
    this.s = {
      wood,
      lat: r.pick([wood, dark(wood, 0.14), light(wood, 0.16)]),
      door: r.pick([wood, light(wood, 0.2), 0x9f7a56]),
      sash: r.pick([wood, light(wood, 0.12), 0xc3ccd4, 0x7d6e60]),
      wall2: V(PLASTER, 0.04),
      t: TR[t],
      tin,
      deep: r.f(1.1, 1.7),
      front: 0.6,
      inner: 3,
      shop: 1,
      job: r.pick(['tatami', 'wood', 'tatami']),
    };
    this.side = r.pick([
      [wood, M.WOOD],
      [wood, M.WOOD],
      [tin, M.CORRUGATED],
      [this.wall, M.PLASTER],
    ]);
    this.cloth = r.pick(CLOTH);
    this.gap = [r.f(0.08, 0.26), r.f(0.08, 0.26)];
  }
  sub(tag) {
    return new Rng(hashN(this.b.seed, tagHash(tag)));
  }
  trade(...ids) {
    this.s.t = TR[this.r.pick(ids)];
    return this;
  }
  /** Slab, steps from the street to a door at x = dx, ground surfaces. Returns the z of the building front. set = free depth in front. */
  open(dx, set, { w = 1.7, front = 'stone', rear = 'concrete', split, areas = [] } = {}) {
    const { b, mb, lod, X, Z } = this,
      x = clamp(dx, -X + w / 2 + 0.1, X - w / 2 - 0.1),
      o = { kind: rear, front: { kind: 'auto', x0: x - w / 2, x1: x + w / 2, maxDepth: 1.7 } },
      q0 = K.lotBase(b, null, 2, o),
      d = q0.depth,
      side = q0.stairs.find((g) => g.kind === 'side'),
      z1 = Z - Math.max(set, d ? d + (side ? Math.min(1.25, b.d * 0.09) : 0.4) : 0);
    /* a flight along the street lies before the door: a landing behind it, with a railing over the well */ this.z1 =
      z1;
    this.s.front = Z - z1;
    this.gate = [x - w / 2, x + w / 2];
    this.steps = d;
    if (lod < 2) {
      lotLife(b, mb, lod, {
        ...o,
        yards: [{ x0: -X, x1: X, z0: split ?? z1, z1: Z, kind: front }, ...areas],
        rim: false,
      });
      if (!lod && this.F < -0.7)
        for (const p of [
          [
            [-X + 0.08, Z - 0.1],
            [this.gate[0] - 0.08, Z - 0.1],
          ],
          [
            [this.gate[1] + 0.08, Z - 0.1],
            [X - 0.08, Z - 0.1],
          ],
        ])
          if (p[1][0] - p[0][0] > 0.4) K.railing(mb, p, 0, { kind: 'pipe', h: 0.9, hex: 0x8b99a8 });
      if (!lod && side) {
        const L = side.x1 - side.x0,
          k = L - 1.3,
          a = side.dir > 0 ? side.x0 + 0.05 : side.x1 - k;
        K.railing(
          mb,
          [
            [a, Z - d - 0.06],
            [a + k - 0.05, Z - d - 0.06],
          ],
          0,
          { kind: 'pipe', h: 0.9, hex: 0x8b99a8 },
        );
      }
    }
    return z1;
  }
  /** Volume. o: hex, mat; low = [height, hex, mat] skirt; cut = height below which the lod 0 front is left to a row; no = sides left out; f b l r = bands [[top, facade, hex, bay], ...] for lod 1 and 2. */
  vol(x0, z0, x1, z1, y0, y1, o = {}) {
    const { mb, lod, b } = this,
      q = { x0, z0, x1, z1, y0, y1, hex: o.far ?? o.hex ?? this.wall };
    this.vols.push(q);
    if (lod > 2) return q;
    const hex = o.hex ?? this.wall,
      mat = o.mat ?? M.PLASTER,
      low = o.low,
      g = lod === 2 && y0 < 0.01 ? -b.drop : y0;
    for (const s of 'frbl') {
      if (o.no?.includes(s)) continue;
      const S = o.sideMat && s !== 'f' ? o.sideMat : [hex, mat];
      K.onSide(mb, q, s, (L) => {
        if (lod && o[s]) {
          let y = g;
          for (const [t, m, c, bay] of o[s]) {
            mb.facade(0, 0, L, 0, y, t, m, bay ?? 1.8, t - y, c ?? hex);
            y = t;
          }
          return;
        }
        let y = !lod && s === 'f' && o.cut ? o.cut : g;
        if (low && y < low[0]) {
          mb.use(low[1], low[2]).box(0, y, 0, L, low[0], 0, 'Z');
          y = low[0];
        }
        mb.use(S[0], S[1]).box(0, y, 0, L, y1, 0, 'Z');
      });
    }
    return q;
  }
  tall(q, h) {
    q.top = Math.max(q.top ?? 0, h);
  }
  /** Gable roof on a volume. axis = direction of the ridge, eo / vo eaves and verge overhang, rp position of the ridge, wall = [hex, mat] of the gable triangles, ridge style. Returns the height of the ridge. */
  gab(
    q,
    y,
    k,
    {
      axis = 'x',
      eo = 0.55,
      vo = 0.25,
      th = 0.13,
      hex = this.roof,
      mat = M.ROOF_TILE,
      wall,
      style = mat === M.ROOF_TILE ? 'tile' : 'metal',
      rp = 0.5,
      raft = false,
    } = {},
  ) {
    const { mb, lod } = this,
      X = axis === 'x',
      w = X ? q.x1 - q.x0 : q.z1 - q.z0,
      d = X ? q.z1 - q.z0 : q.x1 - q.x0,
      R = (k * d) / 2;
    this.tall(q, y + R * 0.55);
    if (lod > 2) return y + R;
    if (lod === 2) th = 0.05;
    const E = style === 'heavy' ? 0.24 : 0.05,
      room = (v, m) => (X ? clamp(m - E, 0, v) : v),
      V = Array.isArray(vo) ? vo : [vo, vo],
      v0 = room(V[0], q.x0 + this.X),
      v1 = room(V[1], this.X - q.x1),
      zr = (rp - 0.5) * d,
      kf = R / (d / 2 - zr),
      kb = R / (d / 2 + zr),
      W = w / 2,
      D = d / 2,
      T = y + R + th;
    K.at(mb, (q.x0 + q.x1) / 2, 0, (q.z0 + q.z1) / 2, X ? 0 : Math.PI / 2, () => {
      const e = { l: lod < 2, r: lod < 2, under: !lod, f: lod < 2 };
      pan(
        mb,
        [-W - v0, y - kf * eo + th, D + eo],
        [W + v1, y - kf * eo + th, D + eo],
        [W + v1, T, zr],
        [-W - v0, T, zr],
        th,
        hex,
        mat,
        e,
      );
      pan(
        mb,
        [W + v1, y - kb * eo + th, -D - eo],
        [-W - v0, y - kb * eo + th, -D - eo],
        [-W - v0, T, zr],
        [W + v1, T, zr],
        th,
        hex,
        mat,
        e,
      );
      mb.use(wall?.[0] ?? this.wall, wall?.[1] ?? M.PLASTER);
      mb.tri([W, y, D], [W, y, -D], [W, y + R, zr]);
      mb.tri([-W, y, -D], [-W, y, D], [-W, y + R, zr]);
      if (lod) return;
      ridge(mb, -W - v0 - (v0 > 0.02 ? 0.03 : -0.014), W + v1 + (v1 > 0.02 ? 0.03 : -0.014), T - 0.02, zr, hex, style);
      if (raft) {
        K.eaveRafters(mb, -W, W, y, D, eo, kf, { hex: light(this.s.wood, 0.25), step: 0.42 });
      }
    });
    return y + R;
  }
  /** Hip-and-gable roof (temples, bath houses, inns): g = distance of the gable wall from the eaves edge. */
  iri(
    q,
    y,
    k,
    {
      axis = 'x',
      eo = 0.7,
      g = eo + 0.8,
      vo = 0.3,
      th = 0.16,
      hex = this.roof,
      wall = [this.wall, M.PLASTER],
      style = 'heavy',
    } = {},
  ) {
    const { mb, lod } = this,
      X = axis === 'x',
      w = X ? q.x1 - q.x0 : q.z1 - q.z0,
      d = X ? q.z1 - q.z0 : q.x1 - q.x0;
    this.tall(q, y + k * d * 0.3);
    if (lod > 2) return y + (k * d) / 2;
    if (lod === 2) th = 0.05;
    const L = w / 2 + eo,
      D = d / 2 + eo,
      e = y - k * eo + th,
      h = e + k * g,
      T = y + (k * d) / 2 + th,
      G = L - g,
      I = D - g;
    K.at(mb, (q.x0 + q.x1) / 2, 0, (q.z0 + q.z1) / 2, X ? 0 : Math.PI / 2, () => {
      for (const s of [0, Math.PI])
        K.at(mb, 0, 0, 0, s, () => {
          mb.use(hex, M.ROOF_TILE);
          mb._roofPoly([
            [-L, e, D],
            [L, e, D],
            [G, h, I],
            [-G, h, I],
          ]);
          pan(
            mb,
            [-G - vo, h, I],
            [G + vo, h, I],
            [G + vo, T, 0],
            [-G - vo, T, 0],
            lod < 2 ? th : 0,
            hex,
            M.ROOF_TILE,
            { f: false, under: !lod },
          );
          mb.use(hex, M.ROOF_TILE)._roofPoly([
            [L, e, D],
            [L, e, -D],
            [G, h, -I],
            [G, h, I],
          ]);
          mb.use(...wall);
          mb.tri([G, h, I], [G, h, -I], [G, T - th, 0]);
          if (lod > 1) return;
          const c = light(hex, 0.22);
          mb.use(c, M.PLAIN).quad([-L, e - th, D], [L, e - th, D], [L, e, D], [-L, e, D]);
          mb.quad([L, e - th, D], [L, e - th, -D], [L, e, -D], [L, e, D]);
          if (lod) return;
          const W = w / 2,
            V = d / 2;
          mb.use(dark(this.s.wood, 0.05), M.PLAIN);
          mb.quad([-L, e - th, D], [-W, y, V], [W, y, V], [L, e - th, D]);
          mb.quad([L, e - th, D], [W, y, V], [W, y, -V], [L, e - th, -D]);
          mb.use(dark(hex, 0.22), M.PLAIN);
          for (const z of [1, -1]) K.beam(mb, [L - 0.08, e + 0.06, z * (D - 0.08)], [G, h + 0.06, z * I], 0.2, 0.18);
          for (const z of [1, -1])
            K.beam(mb, [G + vo * 0.55, h + 0.07, z * (I + 0.05)], [G + vo * 0.55, T, z * 0.12], 0.18, 0.16); // hip and verge ridges
          mb.use(0xf0ece2, M.PLAIN);
          for (const z of [1, -1]) {
            const x = G + vo + 0.024,
              a = [x, h - th, z * I],
              b2 = [x, T - th, 0],
              c2 = [x, T - th - 0.24, 0],
              d2 = [x, h - th - 0.0, z * (I - 0.24 / k)];
            z > 0 ? mb.quad(a, d2, c2, b2) : mb.quad(a, b2, c2, d2);
          }
          mb.use(0xc9a24a, M.PLAIN).box(G + vo + 0.02, T - th - 0.62, -0.13, G + vo + 0.09, T - th - 0.2, 0.13, 'XyzZ');
        });
      if (!lod) ridge(mb, -G - vo - 0.05, G + vo + 0.05, T - 0.02, 0, hex, style);
    });
    return T;
  }
  hip(q, y, k, o = {}) {
    const { mb, lod } = this,
      w = Math.min(q.x1 - q.x0, q.z1 - q.z0),
      R = (k * w) / 2;
    this.tall(q, y + R * 0.5);
    if (lod < 3) K.hipRoof(mb, q.x0, q.z0, q.x1, q.z1, y, R, { over: 0.5, hex: this.roof, ...o }, lod);
    return y + R;
  }
  /** Flat roof with parapet. */
  flat(q, y, o = {}) {
    this.tall(q, y + (o.h ?? 0.7) * 0.9);
    if (this.lod < 3) K.parapet(this.mb, q, y, { h: 0.7, hex: q.hex, roof: 0xb9c2c6, ...o }, this.lod);
  }
  /** Mono-pitch roof rising towards side high. */
  shed(q, y, k, high, o = {}) {
    const run = 'lr'.includes(high) ? q.x1 - q.x0 : q.z1 - q.z0;
    this.tall(q, y + run * k * 0.6);
    if (this.lod < 3)
      K.leanTo(
        this.mb,
        q.x0,
        q.z0,
        q.x1,
        q.z1,
        y,
        { rise: run * k, high, over: 0.22, hex: this.s.tin, wall: q.hex, ...o },
        this.lod,
      );
  }
  /** Tiled or metal eaves on a wall: from x0 to x1 (wall coordinates), joint at y, depth d, slope k. e0 / e1: the eave reaches round a corner by that much. */
  pent(
    q,
    side,
    x0,
    x1,
    y,
    d,
    k,
    { th = 0.1, hex = this.roof, mat = M.ROOF_TILE, e0 = 0, e1 = 0, raft = true, brackets = false, top = true } = {},
  ) {
    const { mb, lod } = this;
    if (!mb || (lod > 1 && d < 0.5)) return;
    K.onSide(mb, q, side, () => {
      pan(
        mb,
        [x0 - e0, y - k * d + th, d],
        [x1 + e1, y - k * d + th, d],
        [x1, y + th, 0],
        [x0, y + th, 0],
        lod > 1 ? 0 : th,
        hex,
        mat,
        { l: !e0, r: !e1, under: !lod },
      );
      if (lod) return;
      if (top) mb.use(dark(hex, 0.12), M.PLAIN).box(x0 + 0.01, y + th - 0.02, 0, x1 - 0.01, y + th + 0.13, 0.1, 'xXYZ');
      if (raft) K.eaveRafters(mb, x0, x1, y, 0, d, k, { hex: light(this.s.wood, 0.2), step: 0.45 });
      if (brackets) {
        const n = Math.max(2, Math.round((x1 - x0) / 1.8) + 1);
        for (let i = 0; i < n; i++) {
          const x = lerp(x0 + 0.12, x1 - 0.12, i / (n - 1));
          K.beam(mb.use(this.s.wood, M.PLAIN), [x, y - 0.75, 0], [x, y - k * d * 0.8 - 0.1, d * 0.8], 0.08, 0.1, false);
        }
      }
    });
  }
  /** Ground floor front between x0 and x1 on a side of q: items up to h, header up to y1. */
  row(q, side, x0, x1, h, y1, items, { head } = {}) {
    if (this.lod) return;
    const { mb, s } = this,
      r = this.sub('row' + side + Math.round(x0 * 10)),
      pw = 0.055;
    K.onSide(mb, q, side, (L) => {
      for (const it of items) {
        const a0 = x0 + it.a,
          b0 = x0 + it.b,
          a = a0 + (a0 < 0.02 ? 0.1 : pw),
          b = b0 - (b0 > L - 0.02 ? 0.1 : pw);
        ITEM[it.k](mb, a, b, h, 0, it.s ? { ...s, ...it.s } : s, new Rng(r.uint()));
        mb.use(s.wood, M.WOOD);
        Q(mb, a0, 0, a, h, 0);
        Q(mb, b, 0, b0, h, 0);
        if (!HOLLOW[it.k]) {
          mb.box(a, 0, -0.09, a, h, 0, 'X').box(b, 0, -0.09, b, h, 0, 'x').box(a, h, -0.09, b, h, 0, 'y');
        }
      }
      if (y1 - h > 0.02) {
        mb.use(head?.[0] ?? s.wood, head?.[1] ?? M.WOOD);
        Q(mb, x0, h, x1, y1, 0);
        mb.use(dark(s.wood, 0.1), M.WOOD).box(x0, h + 0.02, 0, x1, h + 0.16, 0.035, 'yYZ');
      }
    });
  }
  /** Windows of an upper storey between x0 and x1; floor at y0, wall top y1. */
  upper(q, side, x0, x1, y0, y1, kind, tag = '') {
    if (this.lod) return;
    const { mb, s } = this,
      r = this.sub('up' + side + tag + Math.round(y0)),
      W = x1 - x0,
      H = y1 - y0;
    if (W < 0.7) return;
    K.onSide(mb, q, side, () => {
      if (kind === 'mushi') {
        const n = Math.max(1, Math.round(W / 2.1)),
          w = Math.min(1.45, W / n - 0.4),
          h = clamp(H * 0.36, 0.36, 0.7);
        for (let i = 0; i < n; i++) {
          const x = x0 + (W * (i + 0.5)) / n;
          K.windowGeo(mb, x, y0 + (H - h) * 0.52, 0, w, h, {
            kind: 'grid',
            nx: Math.round(w / 0.13),
            ny: 1,
            hex: light(q.hex, 0.25),
            glass: 0x9a8f86,
            sill: false,
          });
        }
        return;
      }
      if (kind === 'koshi') {
        const n = Math.max(1, Math.round(W / 2.4)),
          w = Math.min(2, W / n - 0.35),
          h = Math.min(1.25, H - 0.95),
          y = y0 + 0.55;
        for (let i = 0; i < n; i++) {
          const x = x0 + (W * (i + 0.5)) / n,
            a = x - w / 2,
            b = x + w / 2;
          K.pane(mb, a + 0.05, y + 0.05, b - 0.05, y + h - 0.05, 0.025, GLOW);
          mb.use(s.lat, M.PLAIN);
          for (const [p, o, e, t] of [
            [a, y, b, y + 0.06],
            [a, y + h - 0.06, b, y + h],
          ])
            mb.box(p, o, 0, e, t, 0.16, 'xXyYZ');
          for (const X of [a, b - 0.06]) mb.box(X, y + 0.06, 0, X + 0.06, y + h - 0.06, 0.15, 'xXZ');
          bars(mb, a + 0.06, b - 0.06, y + 0.06, y + h - 0.06, 0.025, 0.12, s.lat, 0.13, 0.035);
          if (r.chance(0.35)) sudare(mb, a, b, y + h * r.f(0.1, 0.4), y + h + 0.12, 0.05);
        }
        return;
      }
      if (kind === 'rail') {
        const box = W > 3 ? 0.7 : 0,
          left = r.chance(0.5),
          a = x0 + 0.12 + (left ? box : 0),
          b = x1 - 0.12 - (left ? 0 : box),
          n = Math.max(1, Math.round((b - a) / 1.75)),
          h = Math.min(1.45, H - 0.7),
          y = y0 + 0.42,
          sud = r.chance(0.55);
        for (let i = 0; i < n; i++) {
          const x = a + ((b - a) * (i + 0.5)) / n,
            w = (b - a) / n - 0.1;
          K.windowGeo(mb, x, y, 0, w, h, {
            hex: s.sash,
            sill: false,
            nx: 2,
            ny: r.i(1, 2),
            glass: r.chance(0.3) ? GLOW : undefined,
          });
          if (sud && r.chance(0.7)) {
            const t = y + h * r.f(0.05, 0.5);
            (this.sud ||= []).push(t);
            sudare(mb, x - w / 2, x + w / 2, t, y + h + 0.1, 0.02);
          }
        }
        if (box) K.shutterBox(mb, left ? x0 + 0.1 : x1 - 0.1 - box + 0.06, y, 0, box - 0.06, h, { hex: s.wood });
        const Z = 0.36;
        mb.use(s.wood, M.PLAIN);
        mb.box(x0 + 0.05, y + 0.42, Z - 0.03, x1 - 0.05, y + 0.48, Z + 0.03, 'xXyYzZ').box(
          x0 + 0.05,
          y + 0.02,
          Z - 0.02,
          x1 - 0.05,
          y + 0.06,
          Z + 0.02,
          'xXyYzZ',
        );
        for (const X of [x0 + 0.1, (x0 + x1) / 2, x1 - 0.1])
          mb.box(X - 0.025, y - 0.02, 0, X + 0.025, y + 0.02, Z - 0.02, 'xXyY');
        bars(mb, x0 + 0.05, x1 - 0.05, y + 0.06, y + 0.42, Z - 0.01, Z + 0.01, s.wood, 0.2, 0.03);
        if (r.chance(0.25)) K.laundry(mb, x0 + W * 0.2, x0 + W * 0.75, y + 1.5, 0.45, r);
        return;
      }
      if (kind === 'balc') {
        const d =
            side === 'f' && this.b.flags & 64
              ? clamp(this.Z - q.z1 - 0.04, 0.42, 0.78)
              : 0.78 /* INNER: stays off the fence of the neighbour */,
          w = W - 0.3,
          a = x0 + 0.15;
        K.balcony(mb, a, a + w, 0, y0 + 0.05, {
          depth: d,
          rail: r.pick(['bars', 'panel', 'wood', 'bars']),
          hex: r.pick([s.tin, 0x8b99a8, s.wood, 0xe3e6e6]),
          slab: 0xd3d8d8,
          th: 0.12,
        });
        const dw = Math.min(1.75, w - 0.3),
          x = r.chance(0.5) ? a + 0.12 + dw / 2 : a + w - 0.12 - dw / 2;
        K.windowGeo(mb, x, y0 + 0.14, 0, dw, Math.min(1.95, H - 0.3), { hex: s.sash, sill: false });
        if (r.chance(0.8)) K.laundry(mb, a + 0.15, a + w - 0.15, y0 + 1.95, d * 0.6, r);
        if (w - dw > 1.3) K.acUnit(mb, x < a + w / 2 ? a + w - 0.55 : a + 0.55, y0 + 0.05, 0, { foot: true });
        return;
      }
      const n = Math.max(1, Math.round(W / r.f(1.9, 2.7))),
        w = Math.min(kind === 'sq' ? 0.95 : 1.65, W / n - 0.3),
        h = kind === 'sq' ? 1.1 : Math.min(1.15, H - 1.1),
        y = y0 + 0.75;
      let ac = r.chance(0.6); // 'alu' or 'sq': ordinary renewed windows
      for (let i = 0; i < n; i++) {
        const x = x0 + (W * (i + 0.5)) / n;
        K.windowGeo(mb, x, y, 0, w, h, {
          hex: s.sash,
          kind: kind === 'sq' ? 'sash' : 'sliding',
          hood: r.chance(0.4) ? (this.brow ? 'eyebrow' : 'flat') : undefined,
          hoodHex: s.tin,
          grille: r.chance(0.3) ? 0xc3ccd2 : undefined,
          grilleH: 0.45,
          flowers: r.chance(0.12),
        });
        if (kind === 'alu' && r.chance(0.35))
          sudare(mb, x - w / 2, x + w / 2, y + h * r.f(0.1, 0.5), y + h + 0.03, 0.14);
        else if (kind === 'alu' && r.chance(0.4)) {
          mb.use(0xb9c4cc, M.PLAIN);
          for (const e of [-1, 1])
            mb.box(x + e * w * 0.45 - 0.015, y + h + 0.1, 0, x + e * w * 0.45 + 0.015, y + h + 0.13, 0.56, 'xXyYZ');
          K.laundry(mb, x - w * 0.5, x + w * 0.5, y + h + 0.1, 0.5, r);
        }
        if (ac && i < n - 1 && W / n - w > 0.9) {
          K.acUnit(mb, x + W / n / 2, y - 0.1, 0, { pipe: 0.5 });
          ac = 0;
          if (side === 'l' || side === 'r')
            (this.acs ||= []).push(side === 'r' ? q.z1 - x - W / n / 2 : q.z0 + x + W / n / 2);
        }
      }
    });
  }
  /** Side and back walls: a few small windows, pipes, machines. hs = storey floors. */
  walls(q, hs, sides = 'lrb') {
    this.later.push(() => this.wallPlan(q, hs, sides));
  }
  wallPlan(q, hs, sides) {
    const hid = (a, e, y0, y1) =>
      this.vols.some(
        (v) =>
          v !== q &&
          Math.abs(v.z1 - q.z0) < 0.06 &&
          v.y0 < y1 &&
          Math.max(v.y1, v.top ?? 0) + 0.3 > y0 &&
          q.x1 - v.x1 < e &&
          q.x1 - v.x0 > a,
      );
    if (this.lod) return;
    const { mb, s } = this,
      r = this.sub('walls' + Math.round(q.z0 * 7));
    for (const sd of sides)
      K.onSide(mb, q, sd, (L) => {
        const back = sd === 'b',
          room = sd === 'l' ? q.x0 + this.X : sd === 'r' ? this.X - q.x1 : q.z0 + this.Z,
          n = Math.max(1, Math.floor(L / 2.6)),
          op = [];
        hs.forEach((y, f) => {
          for (let i = 0; i < n; i++) {
            const p = r.next(),
              x = (L * (i + 0.5)) / n + r.f(-0.3, 0.3),
              k = r.next(),
              w = back ? r.f(1, 1.6) : r.f(0.55, 0.9);
            if (
              p > (back ? 0.85 : f ? 0.5 : 0.3) ||
              L < 1.6 ||
              (back && hid(x - w / 2 - 0.35, x + w / 2 + 0.35, y + 0.2, y + 2.3))
            )
              continue;
            if (back && !f) op.push([x - 0.95, x + 0.95]);
            if (back && !f && k < 0.35)
              K.door(mb, clamp(x, L > 3 ? 1.6 : 0.6, Math.max(L > 3 ? 1.6 : 0.6, L - 1.3)), 0.02, 0, 0.8, 2, {
                kind: 'flat',
                hex: r.pick([0x9fb4c4, 0xa87f58, 0x8fa89c]),
                canopy: 0.5,
              });
            else
              K.windowGeo(
                mb,
                clamp(x, w / 2 + 0.2, Math.max(w / 2 + 0.2, L - w / 2 - (back ? 0.84 : 0.24))),
                y + 1.05,
                0,
                w,
                k < 0.5 ? 0.6 : 0.95,
                {
                  hex: s.sash,
                  kind: back ? 'sliding' : r.pick(['sliding', 'fixed']),
                  grille: !f && k < 0.6 && room > 0.26 ? 0xc3ccd2 : undefined,
                  hood: k > 0.75 && room > 0.45 ? 'flat' : undefined,
                  hoodHex: s.tin,
                  sill: room > 0.17 ? undefined : false,
                },
              );
          }
        });
        const top = q.y1;
        if (!back || !hid(L - 0.35, L, 0, 9))
          K.pipeRun(mb, L - 0.195, 0.1, top - 0.15, 0, {
            shoe: true,
            r: 0.04,
            hex: r.pick([0xb9c4cc, 0x9a8f86, 0xe3e6e6]),
          });
        if (back) {
          if (L > 2.4) {
            if (L > 3 && q.z0 + this.Z > 1 && !hid(0.15, 1.15, 0, 1))
              K.acUnit(mb, 0.65, 0.02, 0, { foot: true, pipe: 0 });
            if (hs.length > 1 && r.chance(0.6) && !hid(L * 0.5 - 0.5, L * 0.5 + 0.5, hs[1], hs[1] + 1))
              K.acUnit(mb, L * 0.5, hs[1] + 0.16, 0, {
                pipe: op.some(([a, b]) => a < L * 0.5 + 0.6 && b > L * 0.5 + 0.36) ? 0 : 1.2,
              });
          }
          if (!hid(L - 0.85, L - 0.25, 1, 1.8)) K.meterBoxes(mb, L - 0.55, 1.3, 0, 1);
        } else if (r.chance(0.6)) K.vent(mb, L * r.f(0.55, 0.8), 1.9, 0, { kind: r.pick(['hood', 'round']) });
      });
  }
  /** Fills the lot behind the front building (z < zb): yard, outbuildings, rear wing, storehouse, according to the depth left. Volumes keep clear of the side borders. */
  rear(q, h1, { kind } = {}) {
    const { r, X, Z, mb, lod } = this,
      zb = q.z0,
      D = zb + Z,
      W = 2 * X,
      k = r.next(),
      m = this.m,
      wing = r.f(0.4, 0.55),
      a = [r.next(), r.next(), r.next()],
      wh = r.pick([
        [this.s.wood, M.WOOD],
        [this.s.tin, M.CORRUGATED],
        [this.wall, M.PLASTER],
      ]);
    let free = [-X + 0.12, zb - 0.1, X - 0.12, -Z + 0.12],
      extra = null;
    if (D > 3.4) {
      const ww = W < 5.4 ? W * 0.62 : Math.min(W * wing, 4.2),
        wd = Math.min(D - 1.4, D > 9 ? r.f(4, 5.5) : r.f(2.4, 6)),
        x0 = m > 0 ? -X + this.gap[0] + 0.1 : X - this.gap[1] - 0.1 - ww,
        /* clear of the posts of the fence */ two = h1 > 2.6 && a[0] < 0.35 && kind !== 'low',
        H = two ? h1 + 2.5 : Math.min(2.75, h1),
        V = this.vol(x0, zb - wd, x0 + ww, zb, 0, H, {
          hex: wh[0],
          mat: wh[1],
          no: 'f',
          b: [[H, M.WIN_SMALL, wh[0], 2.4]],
          [m > 0 ? 'r' : 'l']: [[H, M.WIN_SMALL, wh[0], 2.4]],
        });
      if (a[1] < 0.6)
        this.shed(V, H, 0.24, m > 0 ? 'l' : 'r', {
          hex: a[2] < 0.5 ? this.s.tin : this.roof,
          mat: a[2] < 0.5 ? M.ROOF_METAL : M.ROOF_TILE,
          wall: wh[0],
          wallMat: wh[1],
          over: 0.13 /* its edge never in that of the main roof */,
        });
      else this.gab(V, H, 0.42, { axis: 'z', eo: 0.25, vo: [0.25, 0], wall: wh });
      this.walls(V, two ? [0, h1] : [0], (m > 0 ? 'r' : 'l') + 'b');
      free = [m > 0 ? x0 + ww + 0.15 : -X + 0.12, zb - 0.1, m > 0 ? X - 0.12 : x0 - 0.15, zb - wd];
      extra = V;
      const left = V.z0 + Z;
      if (left > 5.6) {
        const kd = Math.min(left - 2, r.f(3.6, 5.5)),
          kw = Math.min(W - 0.7, r.f(4, 6)),
          kx = clamp(-m * X * 0.4 * a[1], -X + kw / 2 + 0.3, X - kw / 2 - 0.3),
          kh = r.f(4.2, 5.2),
          storehouse = a[2] < 0.55 || this.int > 0.6,
          c = storehouse ? this.sub('kura').pick([0xf2efe6, 0xe9e2d2, 0xf4f1ea]) : this.wall,
          S = this.vol(kx - kw / 2, -Z + 0.35, kx + kw / 2, -Z + 0.35 + kd, 0, kh, {
            hex: c,
            low: storehouse ? [1.2, 0x7d8494, M.TILE_SMALL] : [1.1, this.s.wood, M.WOOD],
            f: [[kh, M.WIN_SMALL, c, 2.6]],
          });
        this.gab(S, kh, 0.5, {
          axis: r.chance(0.5) ? 'x' : 'z',
          eo: 0.35,
          vo: 0.25,
          wall: [c, M.PLASTER],
          style: storehouse ? 'heavy' : 'tile',
        });
        if (storehouse) this.kuraDoor(S, 'f', kw / 2, 0, 1.2, 2.1);
        if (!storehouse) this.walls(S, [0, 2.5], 'f');
      }
    }
    this.yard(...free, D);
    if (lod < 2 && D > 0.9)
      K.fence(
        mb,
        [
          [X - 0.08, zb - 0.15],
          [X - 0.08, -Z + 0.08],
          [-X + 0.08, -Z + 0.08],
          [-X + 0.08, zb - 0.15],
        ],
        0,
        { kind: a[1] < 0.35 ? 'block' : a[1] < 0.7 ? 'wood' : a[1] < 0.85 ? 'bamboo' : 'metal', h: 1.5 + a[2] * 0.25 },
        lod,
      );
    void k;
    return extra;
  }
  /** Plants, laundry, shed and gas bottles in a rectangle of yard. */
  yard(x0, zt, x1, z0, D) {
    if (this.lod > 1) return;
    const { mb, lod } = this,
      r = this.sub('yard'),
      w = x1 - x0,
      d = zt - z0;
    if (w < 0.7 || d < 0.8) return;
    const t = r.next(),
      tx = lerp(x0, x1, r.f(0.35, 0.65)),
      tz = lerp(z0, zt, r.f(0.3, 0.55)),
      th = r.f(2.6, 4.6),
      kind = r.pick(['round', 'round', 'pine', 'sakura', 'column']),
      sd = r.uint();
    if (w > 1.7 && d > 1.8 && t < 0.75)
      K.yardTree(mb, tx, 0, tz, Math.min(th, w * 1.3 + 0.8), { kind }, new Rng(sd), lod);
    if (lod) return;
    const shed = d > 2.4 && w > 2.6 && r.chance(0.3) && t >= 0.75;
    pots(mb, x0 + 0.3, Math.min(x1 - (shed ? 1.5 : 0.25), x0 + 2.6), 0, z0 + 0.1, r, { dense: 0.6 });
    if (d > 2.4 && w > 1.6) {
      if (r.chance(0.55) && (t >= 0.75 || w <= 1.7)) {
        const z = zt - 1.1;
        mb.use(0x9fa8b2, M.PLAIN);
        for (const x of [x0 + 0.15, x1 - 0.15]) mb.cyl(x, 0, z, 0.03, 1.9, 5);
        K.laundry(mb, x0 + 0.15, x1 - 0.15, 1.85, z, r);
      }
      if (shed) K.gardenShed(mb, x1 - 1.3, z0 + 0.15, 1.2, 0.85, 0, { wood: r.chance(0.5) });
    }
    mb.use(r.pick([0xdfe3e2, 0xb9c4cc]), M.PLAIN);
    if (w > 1.2) for (let i = 0; i < 2; i++) mb.cyl(x1 - 0.25 - i * 0.36, 0, zt - 0.28, 0.15, 1.05, 7, { r1: 0.13 });
    if (D > 2 && w > 2) K.prop(mb, 'bicycle_parked', x0 + 0.5, 0, zt - 1.1, r.f(-0.2, 0.2), 1, r.i(1, 99));
  }
  /** Heavy plastered double door with stepped edges, opened against the wall. (x, y) = centre and foot in wall coordinates. */
  kuraDoor(q, side, x, y, w, h, { hex = 0xf2efe6, inner = 0x9f7a56, closed = false, window = false } = {}) {
    const { mb, lod } = this;
    if (lod > 1) return;
    K.onSide(mb, q, side, (L) => {
      if (lod) {
        mb.use(window ? 0x6b6a72 : dark(inner, 0.1), M.PLAIN);
        Q(mb, x - w / 2, y, x + w / 2, y + h, 0.1);
        return;
      }
      const fr = (e, d) => {
        mb.box(x - w / 2 - e, y + h, 0, x + w / 2 + e, y + h + e, d, 'xXyYZ');
        for (const s of [-1, 1]) mb.box(x + s * (w / 2 + e), y, 0, x + s * (w / 2), y + h, d, 'xXZ');
        if (window) mb.box(x - w / 2 - e, y - e, 0, x + w / 2 + e, y, d, 'xXyYZ');
      };
      mb.use(hex, M.PLASTER);
      fr(0.24, 0.1);
      fr(0.13, 0.2);
      if (window) {
        K.pane(mb, x - w / 2, y, x + w / 2, y + h, 0.03, 0xc9b48a);
        bars(mb, x - w / 2, x + w / 2, y, y + h, 0.03, 0.09, 0x5f6472, 0.16, 0.035);
      } else {
        mb.use(inner, M.WOOD);
        Q(mb, x - w / 2, y, x + w / 2, y + h, 0.03);
        mb.use(dark(inner, 0.25), M.PLAIN);
        for (const t of [0.2, 0.55, 0.88]) Q(mb, x - w / 2, y + h * t, x + w / 2, y + h * t + 0.05, 0.052);
        mb.box(x - 0.02, y, 0.03, x + 0.02, y + h, 0.075, 'xXZ');
      }
      if (closed) return;
      for (const s of [-1, 1]) {
        const a = x + s * (w / 2 + 0.27),
          b = clamp(a + s * (w / 2 + 0.05), 0.34, L - 0.34);
        if ((b - a) * s < 0.36) continue;
        /* clear of the yard wall at the corner */ mb.use(hex, M.PLASTER)
          .box(a, y - (window ? 0.05 : 0), 0.02, b, y + h + 0.05, 0.16, 'xXyYZ')
          .box(a + s * 0.07, y + 0.07, 0.16, b - s * 0.07, y + h - 0.02, 0.21, 'xXyYZ')
          .box(a + s * 0.14, y + 0.14, 0.21, b - s * 0.14, y + h - 0.09, 0.26, 'xXyYZ');
      }
    });
  }
  /** Carved board on the eaves or a wall: centre x, foot y, z in front of the wall. */
  kanban(q, side, x, y, z, w, o = {}) {
    if (this.lod > 1) return;
    const { mb, lod } = this,
      r = this.sub('kan' + side),
      t = o.t || this.s.t;
    if (!t.h.length) return;
    const slot = r.pick(t.h),
      h = w / 4;
    K.onSide(mb, q, side, () => {
      if (lod) {
        mb.sign('h', slot, x, y + h / 2, z + 0.12, w, h);
        return;
      }
      z = Math.max(z, 0.045);
      const f = r.pick([0x8f6a4a, 0x6b5a50, 0xb98a5e, 0xc9a24a]);
      const e = this.sud?.some((t) => Math.abs(t - y - h - 0.07) < 0.022) ? 0.1 : 0.07;
      /* not level with the foot of a blind above */ mb.use(f, M.PLAIN).box(
        x - w / 2 - 0.07,
        y - 0.07,
        z,
        x + w / 2 + 0.07,
        y + h + e,
        z + 0.1,
        'xXyYZz',
      );
      mb.sign('h', slot, x, y + h / 2, z + 0.125, w, h);
      if (!o.wall) {
        mb.use(f, M.PLAIN);
        for (const s of [-1, 1])
          K.beam(mb, [x + s * w * 0.35, y + h * 0.8, z], [x + s * w * 0.35, y + h * 0.88, 0.01], 0.04, 0.04, false);
      }
    });
  }
  /** Blade sign standing out from the wall; foot at y. */
  blade(q, side, x, y, w, kind = 'v') {
    if (this.lod > 1) return;
    const { mb, lod } = this,
      t = this.s.t,
      r = this.sub('blade' + side),
      slot = kind === 's' ? t.s : r.pick(t.v);
    if (slot === undefined) return;
    const h = kind === 's' ? w : w * 4;
    K.onSide(mb, q, side, () => {
      mb.bladeSign(kind, slot, x, y + h / 2, 0.14 + w / 2, w, h, 0.12, r.pick([0x8f6a4a, 0xe9ecee, 0x6b5a50]));
      if (!lod) {
        mb.use(0x6b6a72, M.PLAIN);
        for (const e of [0.12, 0.88]) mb.box(x - 0.025, y + h * e, 0, x + 0.025, y + h * e + 0.04, 0.14, 'xXyY');
      }
    });
  }
  /** Curtain, lanterns, blinds in front of an item of a row (wall coordinates). */
  cloths(q, side, x0, items, h, y1) {
    if (this.lod) return;
    const { mb, s } = this,
      r = this.sub('cloth' + side);
    K.onSide(mb, q, side, () => {
      for (const it of items) {
        const a = x0 + it.a + 0.08,
          b = x0 + it.b - 0.08;
        if (s.shop && it.k === 'door' && r.chance(0.75)) K.noren(mb, a, b, 2.06, 0.07, { hex: this.cloth, h: 0.55 });
        else if (it.k === 'stall' && r.chance(0.6))
          K.noren(mb, a, b, h - 0.03, 0.06, {
            hex: this.cloth,
            h: r.pick([0.4, 0.55]),
            n: Math.max(2, Math.round((b - a) / 0.55)),
          });
        else if ((it.k === 'glass' || it.k === 'counter') && s.shop && r.chance(0.45))
          K.noren(mb, a, b, h - 0.05, 0.05, { hex: this.cloth, h: 0.42 });
        else if (it.k === 'lattice' && r.chance(0.25)) sudare(mb, a, b, 0.9 + r.f(0, 0.5), h + 0.1, 0);
        if (s.t.eat && it.k === 'door')
          K.lantern(mb, r.chance(0.5) ? a - 0.18 : b + 0.18, Math.min(y1 - 0.25, 2.45), 0.32, 0.2, {
            arm: 0,
            hex: r.pick([0xe5482f, 0xe5482f, 0xf4ecd8]),
          });
      }
    });
  }
  /** What stands on the strip between the front wall and the street, away from the doors. */
  street(q, items, { green = 1, extra } = {}) {
    if (this.lod) return;
    const { mb, X, Z, z1, s, gate } = this,
      r = this.sub('street'),
      d = Z - z1 - 0.05,
      bays = items.filter((i) => i.k === 'bay').map((i) => [q.x0 + i.a, q.x0 + i.b]),
      off = (u, w) => (bays.some(([a, b]) => u < b && u + w > a) ? 0.33 : 0.02);
    if (d < 0.32) return;
    const busy = [
        [gate[0] - 0.05, gate[1] + 0.05],
        ...items
          .filter((i) => 'door porch garage work'.includes(i.k) || (i.k === 'stall' && s.t.food))
          .map((i) => [q.x0 + i.a - 0.08, q.x0 + i.b + 0.08]),
      ].sort((a, b) => a[0] - b[0]),
      S = [];
    let x = -X + 0.1;
    for (const [a, b] of busy) {
      if (a - x > 0.35) S.push([x, a]);
      x = Math.max(x, b);
    }
    if (X - 0.1 - x > 0.35) S.push([x, X - 0.1]);
    for (const [a, b] of S) {
      let u = a,
        n = 0;
      while (b - u > 0.35 && n++ < 6) {
        const L = b - u,
          k = r.next(),
          g = green * (this.old ? 1.2 : 1);
        let w = 0.4;
        if (k < 0.42 * g) {
          w = Math.min(L, r.f(0.8, 2.4));
          const o = off(u, w);
          if (d - o > 0.2) pots(mb, u, u + w, 0, z1 + o, r, { d: Math.min(0.5, d - o) });
        } else if (k < 0.5 * g && L > 1 && d > 0.66) {
          w = Math.min(L, r.f(1, 1.5));
          if (d - off(u, w) > 0.6) potShelf(mb, u, 0, z1 + off(u, w), w, r);
        } else if (k < 0.58 && L > 1.9 && d > 0.62) {
          w = 1.9;
          K.prop(mb, 'bicycle_parked', u + 0.95, 0, z1 + Math.min(d - 0.28, 0.4), Math.PI / 2, 1, r.i(1, 99));
        } else if (k < 0.64 && L > 1.3 && d > 0.6) {
          w = 1.35;
          const o = off(u, w) - 0.02;
          if (o > 0 && d < 0.95) {
            u += w;
            continue;
          }
          bench(mb, u + 0.65, 0, z1 + 0.32 + o, 1.25);
          if (r.chance(0.3))
            cat(mb, u + 0.4, 0.43, z1 + 0.3 + o, r.f(-0.8, 0.8), r.pick([0xf0e6d6, 0xe09a55, 0x6b6470, 0xb9b0a8]));
        } else if (k < 0.71 && L > 1.1 && d > 0.75 && s.shop) {
          w = 1.15;
          K.prop(
            mb,
            r.pick(['vending_machine', 'vending_blue', 'vending_old', 'vending_machine']),
            u + 0.57,
            0,
            z1 + 0.42,
            0,
            1,
            r.i(1, 99),
          );
        } else if (k < 0.78 && s.shop && L > 0.7 && d > 0.6) {
          w = 0.75;
          K.standSign(mb, u + 0.36, 0, z1 + Math.min(d - 0.3, 0.55), { kind: 'aboard', yaw: r.f(-0.3, 0.3) }, r);
        } else if (k < 0.84 && L > 0.75) {
          w = 0.75;
          if (d > 0.7) rainBarrel(mb, u + 0.38, 0, z1 + 0.37);
        } else if (k < 0.89 && L > 1.2 && d > 0.45) {
          w = 1.2;
          if (off(u, w) > 0.1) {
            u += w;
            continue;
          }
          for (let i = 0; i < 3; i++)
            for (let j = 0; j < 1 + (i % 2); j++)
              mb.use([0xe2694a, 0xf0b43c, 0x4f86c0][(i + n) % 3], M.PLAIN).box(
                u + i * 0.38 + 0.02,
                j * 0.3,
                z1 + 0.06,
                u + i * 0.38 + 0.36,
                j * 0.3 + 0.28,
                z1 + 0.4,
              );
        } else if (k < 0.93 && L > 0.7 && d > 0.7) {
          w = 0.7;
          K.prop(mb, r.pick(['postbox_old', 'hydrant', 'bin']), u + 0.35, 0, z1 + 0.4, 0);
        } else if (r.chance(0.3) && d > 0.55 && L > 0.8) {
          w = Math.min(L, 1.5);
          yoshizu(mb, u, u + w, 0, z1 + 0.02, 2.05, Math.min(0.5, d - 0.1));
        }
        u += w + r.f(0.05, 0.5);
      }
    }
    void extra;
  }
  /** Small things on a gable roof of the volume q with its ridge at yr (ridge along x unless z). */
  roofLife(q, y, yr, k, axis = 'x', { deck = 0.18, mon = 0.1 } = {}) {
    if (this.lod) return;
    const { mb, s } = this,
      r = this.sub('roof'),
      cx = (q.x0 + q.x1) / 2,
      cz = (q.z0 + q.z1) / 2,
      w = q.x1 - q.x0,
      d = q.z1 - q.z0,
      t = r.next(),
      X = axis === 'x';
    const at = (u, v) => (X ? [lerp(q.x0, q.x1, u), cz + (v * d) / 2] : [cx + (v * w) / 2, lerp(q.z0, q.z1, u)]),
      h = (v) => yr - (Math.abs(v) * k * (X ? d : w)) / 2 + 0.1;
    if (r.chance(0.55)) {
      const [x, z] = at(r.f(0.15, 0.85), 0);
      K.antenna(mb, x, z, yr + 0.2, { kind: 'tv', h: r.f(1.4, 2.2), yaw: r.f(-0.5, 0.5) });
    }
    if (t < deck && w > 3.4 && d > 4) {
      const W = Math.min(w - 0.8, 3),
        Y = yr + 0.12,
        z0 = X ? cz - d / 2 + 0.3 : cz - 1,
        z1 = z0 + Math.min(2, d * 0.4),
        a = cx - W / 2,
        b = cx + W / 2;
      mb.use(0xa87f58, M.WOOD).box(a, Y, z0, b, Y + 0.08, z1, 'xXyYzZ');
      for (const x of [a + 0.08, b - 0.08])
        for (const z of [z0 + 0.08, z1 - 0.08]) mb.box(x - 0.05, y - 0.2, z - 0.05, x + 0.05, Y + 1, z + 0.05, 'xXzZY');
      K.railing(
        mb,
        [
          [a + 0.08, z0 + 0.08],
          [b - 0.08, z0 + 0.08],
          [b - 0.08, z1 - 0.08],
          [a + 0.08, z1 - 0.08],
        ],
        Y + 0.08,
        { kind: 'pipe', h: 0.9, hex: 0xa87f58, closed: true },
      );
      mb.use(0xa87f58, M.PLAIN);
      for (const x of [a + 0.08, b - 0.08])
        mb.box(x - 0.04, Y + 1, (z0 + z1) / 2 - 0.04, x + 0.04, Y + 2, (z0 + z1) / 2 + 0.04, 'xXzZY');
      K.laundry(mb, a + 0.1, b - 0.1, Y + 1.92, (z0 + z1) / 2, r);
    } else if (t < deck + mon && (X ? w : d) > 4) {
      const g = 0.9,
        l = 1.3,
        [x, z] = at(0.5, 0),
        hw = X ? l : g,
        hd = X ? g : l,
        Y = yr - 0.25;
      mb.use(s.wood, M.WOOD).box(x - hw / 2, Y, z - hd / 2, x + hw / 2, Y + 0.85, z + hd / 2, 'xXzZ');
      const c = { x0: x - hw / 2, x1: x + hw / 2, z0: z - hd / 2, z1: z + hd / 2 };
      for (const e of X ? 'fb' : 'lr')
        K.onSide(mb, c, e, (L) => {
          mb.use(dark(s.wood, 0.35), M.PLAIN);
          for (let i = 0; i < 3; i++) Q(mb, 0.1, Y + 0.42 + i * 0.13, L - 0.1, Y + 0.49 + i * 0.13, 0.022);
        });
      this.gab(c, Y + 0.85, 0.5, { axis, eo: 0.25, vo: 0.18, wall: [s.wood, M.WOOD] });
    } else if (t < 0.55) {
      const v = X ? -0.45 : r.pick([-0.45, 0.45]),
        [x, z] = at(r.f(0.25, 0.75), v),
        Y = h(v);
      mb.use(0xb9c4cc, M.PLAIN)
        .cyl(x, Y - 0.3, z, 0.08, 1.3, 7)
        .cyl(x, Y + 1, z, 0.17, 0.12, 7, { r1: 0.03, capBottom: true });
    }
    if (r.chance(0.07)) {
      const [x, z] = at(r.f(0.3, 0.7), 0);
      cat(mb, x, yr + 0.22, z, r.f(0, 6), r.pick([0xf0e6d6, 0xe09a55, 0x6b6470]));
    }
  }
  farRec() {
    const L = this.vols
      .map((q) => ({ q, v: (q.x1 - q.x0) * (q.z1 - q.z0) * (q.y1 - q.y0) }))
      .sort((a, b) => b.v - a.v)
      .slice(0, 3)
      .map(({ q }) => q);
    return {
      color: this.col ?? L[0].hex,
      roof: this.roof,
      fac: this.fac,
      boxes: L.map((q) => [
        (q.x0 + q.x1) / 2,
        (q.z0 + q.z1) / 2,
        q.x1 - q.x0,
        q.z1 - q.z0,
        q.y0,
        Math.max(q.top ?? 0, q.y1),
      ]),
    };
  }
}

// ------------------------------------------------------------------------------------------------ shared compositions
const SHOPPY = 'stall glass counter display work garage shutter';
/** Main house on the building line: chooses item widths, opens the lot, puts up the volume with its front row. L = items (see fit), order turned round when c.m < 0. */
function body(
  c,
  L,
  {
    x0 = -c.X + c.gap[0],
    x1 = c.X - c.gap[1],
    set = 0.9,
    depth = 8,
    h1 = 3,
    h = 2.3,
    H = h1,
    up = M.WIN_DOUBLE,
    upHex = c.wall,
    keep = false,
    vol = {},
    open = {},
    head,
  } = {},
) {
  const w = x1 - x0,
    it = fit(w, c.m > 0 || keep ? L : L.slice().reverse()),
    di = it.find((q) => q.k === 'door' || q.k === 'porch') || it[0],
    z1 = c.open(x0 + (di.a + di.b) / 2, set, { w: clamp(di.b - di.a + 0.1, 1.2, 2), ...open }),
    D = Math.min(depth, z1 + c.Z - 0.9),
    shop = it.some((q) => SHOPPY.includes(q.k));
  c.s.inner = D - 0.6;
  const A = c.vol(x0, z1 - D, x1, z1, 0, H, {
    cut: h1,
    sideMat: c.side,
    f: [
      [h1, shop ? M.SHOPFRONT : M.WOOD_LATTICE, shop ? light(c.s.wood, 0.12) : c.s.wood, 2],
      ...(H > h1 + 0.5 ? [[H, up, upHex, 2]] : []),
    ],
    ...vol,
  });
  c.row(A, 'f', 0, w, h, h1, it, { head });
  c.cloths(A, 'f', 0, it, h, h1);
  return { A, it, w, z1, D, h1, h, H, x0, x1 };
}
/** Row of items for a trade: door plus one or two things from its list. */
function shopItems(c, W) {
  const t = c.s.t,
    a = c.r.pick(t.look),
    k = c.r.pick(t.look),
    z = c.r.next();
  return [
    ['door', 1.5, 0.95, a === 'stall' || a === 'glass'],
    [a, W * 0.45, 1.1],
    [k === a ? 'plast' : k, W * 0.3, 1.0, 1],
    [z < 0.3 ? 'board' : z < 0.55 ? 'amado' : z < 0.8 ? 'bay' : 'plast', 1.4, 0.8, 1],
  ];
}
const homeItems = (c, W) => {
  const r = c.r,
    a = r.pick(['bay', 'lattice', 'bay', 'lattice', 'plast']),
    k = r.pick(['lattice', 'board', 'amado', 'garage', 'bay']);
  return [
    [r.chance(0.3) ? 'porch' : 'door', 1.6, 0.95],
    [a, W * 0.5, 1.1],
    [k, k === 'garage' ? 2.5 : W * 0.3, k === 'garage' ? 2.3 : 1, 1],
  ];
};
/** Gate of boards with a small tiled roof between two posts, opening at x0..x1 on z. */
function roofGate(c, x0, x1, z, { h = 2.2, wood = c.s.wood, open = 0.5 } = {}) {
  if (c.lod > 1) return;
  const { mb, lod } = c,
    d = 0.62;
  const q = { x0: x0 - 0.18, x1: x1 + 0.18, z0: z - d, z1: z + 0.05 },
    y = h + 0.12;
  mb.use(wood, M.WOOD);
  for (const x of [x0, x1 - 0.14]) mb.box(x, 0, z - 0.4, x + 0.14, h, z - 0.24, 'xXzZ');
  mb.box(q.x0, h, q.z0 + 0.1, q.x1, y, q.z1 - 0.1, 'xXyzZ');
  const keep = c.vols.length;
  c.gab(q, y, 0.62, { eo: 0.22, vo: 0.16, wall: [wood, M.WOOD], th: 0.09 });
  c.vols.length = keep;
  if (lod) return;
  const m = (x0 + x1) / 2;
  for (const s of [-1, 1]) {
    const w = (x1 - x0) / 2 - 0.16;
    K.at(mb, s < 0 ? x0 + 0.14 : x1 - 0.14, 0, z - 0.3, -s * -open, () => {
      const a = s < 0 ? 0 : -w,
        b = s < 0 ? w : 0;
      mb.use(dark(wood, 0.08), M.WOOD).box(a, 0.05, -0.025, b, h - 0.12, 0.025, 'xXYyzZ');
      mb.use(dark(wood, 0.3), M.PLAIN);
      for (const Y of [0.4, h * 0.6]) Q(mb, a + 0.03, Y, b - 0.03, Y + 0.08, 0.047);
    });
  }
  void m;
}
/** Small red shrine of the lane with a torii. (x, z) = centre, front towards yaw. */
function inari(mb, x, y, z, yaw) {
  K.at(mb, x, y, z, yaw, () => {
    mb.use(0xb9c0c2, M.STONE).cbox(0, 0, -0.2, 0.9, 0.35, 0.8);
    mb.use(0xd8543a, M.PLAIN).cbox(0, 0.35, -0.25, 0.56, 0.6, 0.5);
    mb.use(0xf4ecd8, M.PLAIN);
    Q(mb, -0.18, 0.42, 0.18, 0.84, 0.024);
    pan(mb, [-0.45, 0.93, 0.2], [0.45, 0.93, 0.2], [0.45, 1.26, -0.25], [-0.45, 1.26, -0.25], 0.05, 0x5f8a7a, M.PLAIN);
    pan(
      mb,
      [0.45, 0.93, -0.7],
      [-0.45, 0.93, -0.7],
      [-0.45, 1.26, -0.25],
      [0.45, 1.26, -0.25],
      0.05,
      0x5f8a7a,
      M.PLAIN,
    );
    mb.use(0xd8543a, M.PLAIN);
    for (const s of [-1, 1]) mb.cyl(s * 0.5, 0, 0.62, 0.06, 1.75, 7, { cap: false });
    mb.box(-0.72, 1.75, 0.55, 0.72, 1.86, 0.69, 'xXyYzZ').box(-0.6, 1.42, 0.58, 0.6, 1.5, 0.66, 'xXyYzZ');
    mb.use(0xf4f1ea, M.PLAIN);
    for (const s of [-1, 1]) mb.cyl(s * 0.3, 0.35, 0.1, 0.07, 0.28, 5, { r1: 0.01, cap: false });
  });
}
/** Hand pump over a well. */
function pump(mb, x, y, z) {
  mb.use(0xb9c0c2, M.STONE).cyl(x, y, z, 0.42, 0.55, 10);
  mb.use(0x5f8a7a, M.PLAIN)
    .cyl(x, y + 0.55, z, 0.09, 0.62, 8, { r1: 0.075 })
    .sphere(x, y + 1.17, z, 0.1, 8, 4);
  K.beam(mb, [x, y + 0.92, z], [x, y + 0.86, z + 0.34], 0.06, 0.06);
  K.beam(mb, [x, y + 1.22, z], [x, y + 1.42, z - 0.62], 0.035, 0.05);
  mb.use(0x9fc4d8, M.PLAIN).cyl(x, y + 0.55, z + 0.3, 0.1, 0.16, 7, { r1: 0.13 });
}
/** Undulating gable of a bath house or inn porch on a wall: centre x, eave height y, width w, height h, depth d. */
function karahafu(c, q, x, y, w, h, d, { wood = c.s.wood, sign, posts = true } = {}) {
  if (c.lod > 2) return;
  const { mb, lod } = c,
    n = lod > 1 ? 2 : lod ? 6 : 16,
    T = 0.2,
    f = (t) => {
      const a = Math.abs(t);
      return (
        h *
        (a < 0.62
          ? 1 - 0.78 * (a / 0.62) ** 2 * (1.6 - 0.6 * (a / 0.62))
          : 0.22 * (1 - Math.sin(((a - 0.62) / 0.38) * Math.PI) * 0.62))
      );
    },
    P = Array.from({ length: n + 1 }, (_, i) => {
      const t = (i / n) * 2 - 1;
      return [x + (t * w) / 2, y + f(t)];
    });
  K.onSide(mb, q, 'f', () => {
    let s = 0;
    for (let i = 0; i < n; i++) {
      const a = P[i],
        b = P[i + 1],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      mb.use(c.roof, M.ROOF_TILE).quad(
        [a[0], a[1] + T, d],
        [b[0], b[1] + T, d],
        [b[0], b[1] + T, 0],
        [a[0], a[1] + T, 0],
        [
          [s, 0],
          [s + l, 0],
          [s + l, d],
          [s, d],
        ],
      );
      s += l;
      mb.use(dark(c.roof, 0.18), M.PLAIN).quad(
        [a[0], a[1] + T * 0.45, d],
        [b[0], b[1] + T * 0.45, d],
        [b[0], b[1] + T, d],
        [a[0], a[1] + T, d],
      );
      mb.use(light(wood, 0.25), M.PLAIN).quad(
        [a[0], a[1] - 0.12, d - 0.05],
        [b[0], b[1] - 0.12, d - 0.05],
        [b[0], b[1] + T * 0.45, d - 0.05],
        [a[0], a[1] + T * 0.45, d - 0.05],
      );
      if (!lod)
        mb.use(wood, M.PLAIN).quad([a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], d - 0.05], [a[0], a[1], d - 0.05]);
    }
    for (const e of [0, n]) {
      const p = P[e],
        a = [p[0], p[1], 0],
        b = [p[0], p[1], d],
        g = [p[0], p[1] + T, d],
        k = [p[0], p[1] + T, 0];
      mb.use(dark(c.roof, 0.18), M.PLAIN);
      e ? mb.quad(b, a, k, g) : mb.quad(a, b, g, k);
    }
    if (lod > 1) {
      mb.use(light(c.wall, 0.4), M.PLASTER).tri(
        [P[0][0], P[0][1], d - 0.32],
        [P[2][0], P[2][1], d - 0.32],
        [P[1][0], P[1][1], d - 0.32],
      );
      return;
    }
    const I = P.filter((p) => Math.abs(p[0] - x) < w * 0.4),
      Y = y - 0.32,
      zt = d - 0.32;
    mb.use(light(c.wall, 0.4), M.PLASTER);
    vpoly(
      mb,
      [
        [I[0][0], y],
        [I[I.length - 1][0], y],
        ...I.slice()
          .reverse()
          .map((p) => [p[0], p[1] - 0.01]),
      ],
      zt,
    );
    mb.use(wood, M.WOOD).box(x - w * 0.43, Y, 0, x + w * 0.43, y, zt + 0.08, 'xXyZ');
    if (lod) return;
    mb.use(0xc9a24a, M.PLAIN);
    K.disc(mb, x, y + h * 0.5, zt + 0.03, h * 0.16, 10);
    mb.use(wood, M.PLAIN);
    vpoly(
      mb,
      [
        [x - 0.16, y + h - 0.12],
        [x - 0.3, y + h - 0.42],
        [x, y + h - 0.62],
        [x + 0.3, y + h - 0.42],
        [x + 0.16, y + h - 0.12],
      ],
      d - 0.02,
    );
    if (sign !== undefined) mb.sign('h', sign, x, y - 0.16, zt + 0.105, 1.24, 0.31);
    if (posts)
      for (const s of [-1, 1]) {
        mb.use(0xb9c0c2, M.STONE).cbox(x + s * w * 0.4, 0, zt - 0.02, 0.36, 0.16, 0.36);
        mb.use(wood, M.WOOD).cbox(x + s * w * 0.4, 0.16, zt - 0.02, 0.2, Y - 0.16, 0.2, 'xXzZ');
      }
    ridge2(mb, x, y + h + T, d, c.roof);
  });
}
/** Ridge running out of a wall over a curved gable, with its end tile. */
function ridge2(mb, x, y, d, hex) {
  mb.use(dark(hex, 0.22), M.PLAIN).box(x - 0.13, y - 0.05, 0, x + 0.13, y + 0.16, d - 0.02, 'xXY');
  mb.box(x - 0.24, y - 0.14, d - 0.02, x + 0.24, y + 0.34, d + 0.1, 'xXyYzZ');
  mb.use(light(hex, 0.3), M.PLAIN);
  K.disc(mb, x, y + 0.1, d + 0.122, 0.12, 8);
}
/** Cedar ball under its little roof: the sign of a sake dealer. Hangs from height y. */
function cedarBall(mb, x, y, z, r, hex) {
  mb.use(0x8f6a4a, M.PLAIN);
  mb.box(x - 0.012, y - 0.2, z - 0.012, x + 0.012, y, z + 0.012, 'xXzZ');
  mb.use(hex, M.LEAVES).sphere(x, y - 0.24 - r, z, r, 12, 8);
  for (const s of [0, Math.PI])
    K.at(mb, x, 0, z, s, () =>
      pan(
        mb,
        [-r, y - 0.3, r * 1.05],
        [r, y - 0.3, r * 1.05],
        [r, y - 0.12, 0],
        [-r, y - 0.12, 0],
        0.03,
        0x9f7a56,
        M.WOOD,
      ),
    );
}
/** Pyramid of straw barrels, front at z. */
function casks(mb, x, y, z, n) {
  mb.use(0x8f6a4a, M.WOOD).cbox(x, y, z, n * 0.57 + 0.1, 0.14, 0.62);
  let k = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n - j; i++) cask(mb, x + (i - (n - j - 1) / 2) * 0.57, y + 0.14 + j * 0.57, z, k++);
}
const T = (id, zh, spec, plan) => ({
  id: 'old_' + id,
  zh,
  floorH: 2.8,
  ...spec,
  build(b, mb, lod, rng) {
    const c = new Town(b, mb, lod, rng);
    plan(c);
    for (const fn of c.later) fn();
  },
  far(b, rng) {
    const c = new Town(b, null, 3, rng);
    plan(c);
    return c.farRec();
  },
});
const Zs = (O, H, X, more = {}) =>
  Object.fromEntries(Object.entries({ OLDTOWN: O, HERITAGE: H, MIXED: X, ...more }).filter((e) => e[1]));

export const archetypes = [
  // ================================================================================================ the everyday low city
  T('machiya', '格子町家', { zones: Zs(1, 1, 0.12), w: [4, 13], d: [10, 30], floors: [1, 2], int: [0, 1] }, (c) => {
    const { r, X, b } = c,
      shop = r.chance(0.45),
      W = 2 * X,
      sw = W > 8.6 ? clamp(W - r.f(6, 7.6), 1.9, 4) : 0,
      n = b.floors,
      low = r.chance(0.5),
      h1 = r.f(2.9, 3.15),
      H = n > 1 ? h1 + (low ? r.f(1.75, 2.1) : r.f(2.55, 2.75)) : h1;
    c.s.shop = shop;
    if (!shop) c.s.t = TR.house;
    if (!low || n < 2) c.wall = r.chance(0.3) ? c.s.wall2 : c.wall;
    const x0 = -X + c.gap[0] + (c.m < 0 ? sw : 0),
      x1 = X - c.gap[1] - (c.m > 0 ? sw : 0),
      w = x1 - x0;
    const B = body(c, shop ? shopItems(c, w) : homeItems(c, w), {
        x0,
        x1,
        set: r.f(0.75, 1.15),
        depth: r.f(6.6, 9.6),
        h1,
        h: r.f(2.15, 2.4),
        H,
        up: M.WOOD_LATTICE,
        vol: { low: [1.1, c.s.wood, M.WOOD] },
      }),
      { A, z1 } = B,
      k = r.f(0.42, 0.56),
      kind = low ? r.pick(['mushi', 'mushi', 'koshi']) : r.pick(['koshi', 'rail', 'rail', 'alu']),
      pd = Math.min(r.f(0.8, 1.05), c.s.front - 0.04),
      fin = r.chance(0.35),
      skirt = r.chance(0.4),
      ky = r.f(0.32, 0.42);
    if (n > 1) {
      c.pent(A, 'f', 0, w, h1, pd, ky, { brackets: r.chance(0.4) });
      c.upper(A, 'f', 0.1, w - 0.1, h1, H, kind);
      if (fin && c.lod < 2)
        for (const s of [0, 1])
          K.onSide(c.mb, A, 'f', () => {
            const a = s ? w - 0.16 : 0,
              y = h1 + 0.32;
            c.mb.use(light(c.wall, 0.3), M.PLASTER).box(a, y, 0, a + 0.16, H - 0.28, 0.5, 'xXyZ' + (c.lod ? '' : 'Y'));
          });
    }
    const yr = c.gab(A, H, k, { eo: n > 1 ? 0.5 : pd, vo: 0.05, raft: true, rp: r.f(0.44, 0.56) });
    if (shop && r.chance(0.75))
      c.kanban(A, 'f', w / 2, n > 1 ? h1 + 0.02 : h1 - 0.42, n > 1 ? 0.42 : pd + 0.0, Math.min(w * 0.55, 3), {});
    if (shop && n > 1 && r.chance(0.4)) c.blade(A, 'f', c.m > 0 ? w - 0.3 : 0.3, h1 + 0.35, 0.42);
    if (sw) {
      const a = c.m > 0 ? x1 : -X + 0.06,
        e = c.m > 0 ? X - 0.06 : x0,
        zg = z1 - 0.3;
      if (c.lod < 2) {
        const kf = r.pick(['wood', 'plaster', 'bamboo']),
          g = clamp(sw * 0.45, 0.95, 1.3),
          gx = c.m > 0 ? a + 0.15 : e - 0.15 - g;
        K.fence(
          c.mb,
          [
            [a + 0.02, zg],
            [gx - 0.02, zg],
          ].concat([]),
          0,
          { kind: kf, h: 1.9 },
          c.lod,
        );
        K.fence(
          c.mb,
          [
            [gx + g + 0.02, zg],
            [e - 0.02, zg],
          ],
          0,
          { kind: kf, h: 1.9 },
          c.lod,
        );
        roofGate(c, gx, gx + g, zg + 0.24);
        const t = c.sub('side');
        K.yardTree(
          c.mb,
          (a + e) / 2,
          0,
          zg - 2,
          t.f(3.4, 4.8),
          { kind: t.pick(['pine', 'round', 'sakura']) },
          t,
          c.lod,
        );
        if (!c.lod) K.plantBed(c.mb, a + 0.2, zg - 4.4, e - 0.2, zg - 1.2, 0.0, { kerb: false }, t, 0);
      }
    } else r.pick([1, 2, 3]);
    c.walls(A, n > 1 ? [0, h1 - 0.3] : [0]);
    c.rear(A, h1);
    c.roofLife(A, H, yr, k);
    const sk = !c.lod && skirt ? B.it.find((i) => 'board amado plast lattice'.includes(i.k) && i.b - i.a > 0.8) : null;
    if (sk) K.onSide(c.mb, A, 'f', () => inuyarai(c.mb, sk.a + 0.08, sk.b - 0.08, 0, 0.02));
    c.street(
      A,
      B.it.map((i) => (i === sk ? { ...i, k: 'work' } : i)),
      { green: shop ? 0.9 : 1.5 },
    );
  }),
  T('kanban', '看板建筑', { zones: Zs(1, 0.35, 0.3), w: [4, 11], d: [10, 24], floors: [2, 3], int: [0, 1] }, (c) => {
    const { r, b } = c,
      n = b.floors,
      h1 = r.f(3.1, 3.5),
      fh = r.f(2.65, 2.9),
      H = h1 + (n - 1) * fh,
      look = r.weighted(['copper', 'mortar', 'tile', 'stone', 'wood'], [4, 4, 2.5, 1.2, 1]),
      [hex, mat] = {
        copper: [K.vary(r, r.pick(COPPER), 0.06), M.ROOF_SHINGLE],
        mortar: [K.vary(r, r.pick(MORTAR), 0.05), M.PLASTER],
        tile: [K.vary(r, r.pick(TILES_WALL), 0.05), M.TILE_SMALL],
        stone: [K.vary(r, 0xd9d2c4, 0.05), M.STONE],
        wood: [K.vary(r, r.pick(WOOD), 0.05), M.WOOD],
      }[look],
      trim = look === 'copper' ? dark(hex, 0.16) : r.pick([0xf4efe2, light(hex, 0.5), dark(hex, 0.2)]),
      crest = r.pick(['step', 'arch', 'gable', 'flat', 'scroll', 'step', 'arch']),
      ch = r.f(1.1, 1.8),
      win = r.pick(['sash', 'arch', 'sash', 'grid', 'rail']),
      pil = r.chance(0.45),
      k = r.f(0.42, 0.52),
      sat = r.chance(0.5);
    c.wall = hex;
    if (r.chance(0.6)) c.side = [c.s.tin, M.CORRUGATED];
    const W = 2 * c.X - c.gap[0] - c.gap[1],
      B = body(c, shopItems(c, W), {
        set: r.f(0.6, 1),
        depth: r.f(7, 11),
        h1,
        h: r.f(2.3, 2.6),
        H,
        up: win === 'arch' ? M.WIN_ARCH : M.WIN_PUNCHED,
        upHex: hex,
        vol: { hex, mat },
        head: look === 'wood' ? undefined : [hex, mat],
      }),
      { A, w, z1 } = B,
      { mb, lod } = c,
      th = 0.26,
      R = { ...A, z1: z1 - th };
    const yr = c.gab(R, H, Math.min(k, (2 * ch) / w + 0.12), {
      axis: 'z',
      eo: 0.05,
      vo: [0, 0.3],
      wall: c.side,
      hex: sat ? c.s.tin : c.roof,
      mat: sat ? M.ROOF_METAL : M.ROOF_TILE,
    });
    A.top = H + ch * 0.8;
    const O = {
      flat: [
        [0, 0.8],
        [1, 0.8],
      ],
      step: [
        [0, 0.5],
        [0.24, 0.5],
        [0.24, 1],
        [0.76, 1],
        [0.76, 0.5],
        [1, 0.5],
      ],
      gable: [
        [0, 0.42],
        [0.5, 1.1],
        [1, 0.42],
      ],
      arch: [
        [0, 0.45],
        [0.18, 0.45],
        ...Array.from({ length: 9 }, (_, i) => {
          const a = Math.PI * (1 - i / 8);
          return [0.5 + 0.32 * Math.cos(a), 0.45 + 0.62 * Math.sin(a)];
        }),
        [0.82, 0.45],
        [1, 0.45],
      ],
      scroll: [
        [0, 0.4],
        [0.1, 0.42],
        [0.2, 0.55],
        [0.26, 0.8],
        [0.34, 0.98],
        [0.5, 1.06],
        [0.66, 0.98],
        [0.74, 0.8],
        [0.8, 0.55],
        [0.9, 0.42],
        [1, 0.4],
      ],
    }[crest]
      .filter((q, i, l) => !i || Math.hypot(q[0] - l[i - 1][0], q[1] - l[i - 1][1]) > 1e-3)
      .map(([x, y]) => [x * w, H + y * ch]);
    if (lod < 3)
      K.onSide(mb, A, 'f', () => {
        mb.use(hex, mat);
        if (lod > 1) {
          mb.box(0, H, -th, w, H + ch * 0.75, 0, 'xXYzZ');
          return;
        }
        vpoly(mb, [[0, H], [w, H], ...O.slice().reverse()], 0);
        K.at(mb, w, 0, -th, Math.PI, () =>
          vpoly(mb, [[0, H], [w, H], ...O.slice().reverse()].map(([x, y]) => [w - x, y]).reverse(), 0),
        );
        mb.box(0, H, -th, 0, O[0][1], 0, 'x').box(w, H, -th, w, O[O.length - 1][1], 0, 'X');
        mb.use(trim, M.PLAIN);
        rim(mb, O, -th, 0);
        if (lod) return;
        for (let i = 0; i < O.length - 1; i++) {
          const a = O[i],
            e = O[i + 1];
          if (Math.abs(e[0] - a[0]) > 0.02) {
            const t = 0.13;
            mb.quad([a[0], a[1] - t, 0.07], [e[0], e[1] - t, 0.07], [e[0], e[1], 0.07], [a[0], a[1], 0.07]);
            mb.quad([a[0], a[1] - t, 0], [e[0], e[1] - t, 0], [e[0], e[1] - t, 0.07], [a[0], a[1] - t, 0.07]);
            mb.quad([a[0], a[1], 0.07], [e[0], e[1], 0.07], [e[0], e[1], 0], [a[0], a[1], 0]);
          }
        } // moulding along the crest
        const band = (y, h, d) => mb.box(0.0, y, 0, w, y + h, d, 'xXyYZ');
        band(H - 0.16, 0.13, 0.2);
        band(H - 0.3, 0.12, 0.1);
        if (n > 2) band(h1 + fh - 0.06, 0.12, 0.09);
        if (pil)
          for (const x of w > 6 ? [0, w / 2 - 0.16, w - 0.32] : [0, w - 0.32])
            mb.box(x, h1 + 0.02, 0, x + 0.32, H - 0.32, 0.06, 'xXZ');
        if (crest !== 'flat') {
          mb.use(light(trim, 0.4), M.PLAIN);
          K.disc(mb, w / 2, H + ch * 0.6, 0.03, ch * 0.2, 12);
          mb.use(dark(hex, 0.3), M.PLAIN);
          K.disc(mb, w / 2, H + ch * 0.6, 0.055, ch * 0.12, 6);
        }
      });
    let m = Math.max(1, Math.round((w - 0.6) / r.f(1.35, 1.9)));
    const wr = r.next();
    if (pil && w > 6 && m % 2) m += (w - 0.7) / (m + 1) > 1.15 ? 1 : -1;
    if (!lod)
      for (let f = 1; f < n; f++) {
        const y = h1 + (f - 1) * fh;
        if (win === 'rail') c.upper(A, 'f', 0.35, w - 0.35, y, y + fh, 'rail', f);
        else
          K.onSide(mb, A, 'f', () => {
            for (let i = 0; i < m; i++) {
              const x = 0.35 + ((w - 0.7) * (i + 0.5)) / m;
              K.windowGeo(mb, x, y + 0.81, 0, Math.min(0.95, (w - 0.7) / m - 0.35), 1.2, {
                kind: win,
                hex: wr < 0.5 ? 0xf4efe2 : dark(c.s.wood, 0.05),
                trim: look === 'copper' ? undefined : trim,
                hood: look === 'copper' || win === 'arch' ? undefined : r.f(0, 0) + wr > 0.6 ? 'eyebrow' : undefined,
                flowers: wr > 0.85,
              });
            }
          });
      }
    if (lod < 3) {
      const wide = wr < 0.5;
      if (wide)
        c.pent(A, 'f', 0.02, w - 0.02, h1 + 0.02, Math.min(0.75, c.s.front - 0.04), 0.3, {
          hex: look === 'copper' ? dark(hex, 0.1) : c.s.tin,
          mat: M.ROOF_METAL,
          th: 0.06,
          raft: false,
        });
      else if (!lod)
        K.awning(mb, A.x0 + 0.08, A.x1 - 0.08, h1 - 0.12, z1 + 0.035, {
          depth: Math.min(0.9, c.s.front - 0.06),
          drop: 0.3,
          hex: r.pick([0xe5522f, 0x3f9a78, 0x2f7fc9, 0xf2b33c]),
          rods: false,
        });
      if (wr <= 0.85 || win === 'rail')
        c.kanban(A, 'f', w / 2, h1 + 0.11, wide ? 0.12 : 0.02, Math.min(w * 0.6, 1.4), { wall: true });
      c.blade(A, 'f', c.m > 0 ? w - 0.22 : 0.22, h1 + 0.65, 0.4);
    }
    c.walls(A, n > 2 ? [0, h1, h1 + fh] : [0, h1]);
    c.rear(A, h1);
    c.roofLife(R, H, yr, k * 0.6, 'z', { deck: 0.3, mon: 0 });
    c.street(A, B.it);
  }),
  T(
    'nagaya',
    '长屋',
    { zones: Zs(0.9, 0.12, 0.1, { POOR: 0.12 }), w: [8, 18], d: [10, 22], floors: [1, 2], int: [0, 0.8] },
    (c) => {
      const { r, X, b, mb, lod } = c,
        W = 2 * X - c.gap[0] - c.gap[1],
        n = Math.max(2, Math.round(W / r.f(3.1, 4.2))),
        u = W / n,
        F = b.floors,
        h1 = r.f(2.75, 2.95),
        H = F > 1 ? h1 + r.f(2.1, 2.55) : h1,
        x0 = -X + c.gap[0],
        z1 = c.open(x0 + u * (r.i(0, n - 1) + 0.3), r.f(0.95, 1.35), { front: r.pick(['setts', 'stone', 'concrete']) }),
        D = Math.min(r.f(6, 8.4), z1 + c.Z - 1.4),
        base = c.s,
        side = r.chance(0.6) ? [base.wood, M.WOOD] : [base.tin, M.CORRUGATED],
        A = c.vol(x0, z1 - D, x0 + W, z1, 0, H, {
          no: lod < 2 ? 'f' : '',
          sideMat: side,
          f: [[h1, M.WOOD_LATTICE, base.wood, 1.7], ...(F > 1 ? [[H, M.WIN_DOUBLE, c.wall, 1.9]] : [])],
        }),
        k = r.f(0.42, 0.54),
        pd = Math.min(r.f(0.7, 0.9), c.s.front - 0.05),
        all = [];
      c.s.inner = D - 1;
      for (let i = 0; i < n; i++) {
        const a = i * u,
          wall = K.vary(r, r.pick([c.wall, c.wall, ...PLASTER, 0xcfd6d2, 0xd3c0a8]), 0.04),
          wood = K.vary(r, r.chance(0.6) ? base.wood : r.pick(WOOD), 0.06),
          shop = r.chance(0.22),
          kind = r.pick(['alu', 'koshi', 'rail', 'balc', 'alu', 'sq']),
          mat = r.pick([M.PLASTER, M.PLASTER, M.WOOD, M.PLASTER, M.CORRUGATED]),
          hx = mat === M.WOOD ? wood : mat === M.CORRUGATED ? K.vary(r, r.pick(TIN)) : wall,
          t = r.weighted(...EVERYDAY),
          ph = r.chance(0.65) ? [c.roof, M.ROOF_TILE] : [K.vary(r, r.pick(TIN)), M.ROOF_METAL],
          L = shop
            ? [
                ['door', 1.2, 0.95],
                [r.pick(['glass', 'counter', 'stall']), u * 0.6, 1.3],
              ]
            : [
                ['door', 1.45, 0.95],
                [r.pick(['lattice', 'board', 'plast', 'bay', 'amado', 'lattice']), u * 0.55, 1.2],
              ],
          flip = i % 2 ? r.chance(0.7) : r.chance(0.3);
        const it = fit(u, flip ? L.reverse() : L).map((q) => ({
          ...q,
          s: {
            wood,
            lat: dark(wood, 0.08),
            wall2: wall,
            sash: r.pick([wood, 0xc3ccd4, 0x7d6e60]),
            t: shop ? TR[t] : TR.house,
            shop,
          },
        }));
        if (lod < 2) {
          K.onSide(mb, A, 'f', () => {
            if (lod) {
              mb.facade(a, 0, a + u, 0, 0, h1, shop ? M.SHOPFRONT : M.WOOD_LATTICE, 1.7, h1, wood);
              if (F > 1) mb.facade(a, 0, a + u, 0, h1, H, M.WIN_DOUBLE, 1.7, H - h1, wall);
            } else if (F > 1) {
              mb.use(hx, mat);
              Q(mb, a, h1, a + u, H, 0);
            }
          });
          c.row(A, 'f', a, a + u, 2.2, h1, it);
          c.cloths(A, 'f', a, it, 2.2, h1);
          all.push(...it.map((q) => ({ ...q, a: q.a + a, b: q.b + a })));
          if (F > 1) {
            const keep = A.hex;
            A.hex = wall;
            c.pent(A, 'f', a + 0.02, a + u - 0.02, h1 - (i % 2) * 0.05, pd, 0.36, {
              hex: ph[0],
              mat: ph[1],
              raft: ph[1] === M.ROOF_TILE,
            });
            c.upper(A, 'f', a + 0.08, a + u - 0.08, h1, H, kind, i);
            A.hex = keep;
          }
          if (!lod && i)
            K.onSide(mb, A, 'f', () => {
              mb.use(0xb9c4cc, M.PLAIN);
              if (F > 1) mb.box(a - 0.035, h1 + 0.3, 0.02, a + 0.035, H - 0.05, 0.09, 'xXZ');
            });
          if (!lod && shop) {
            const q = c.s.t;
            c.s.t = TR[t];
            K.onSide(mb, A, 'f', () => {
              if (TR[t].h.length) mb.sign('h', TR[t].h[0], a + u / 2, 2.5, 0.06, Math.min(1.7, u * 0.5));
            });
            c.s.t = q;
          }
        }
      }
      const yr = c.gab(A, H, k, { eo: F > 1 ? 0.45 : pd, vo: 0.05, rp: r.f(0.45, 0.55) });
      c.walls(A, F > 1 ? [0, h1] : [0]);
      if (lod < 2) {
        const zb = A.z0,
          r2 = c.sub('yards'),
          dd = zb + c.Z;
        for (let i = 0; i <= n; i++)
          if (dd > 1.2)
            K.fence(
              mb,
              [
                [x0 + i * u, zb - 0.32],
                [x0 + i * u, -c.Z + 0.24],
              ].map(([x, z]) => [clamp(x, -X + 0.08, X - 0.08), z]),
              0,
              { kind: 'wood', h: 1.5, hex: r2.pick(WOOD) },
              lod,
            );
        if (dd > 1.2)
          K.fence(
            mb,
            [
              [X - 0.02, -c.Z + 0.1],
              [-X + 0.02, -c.Z + 0.1],
            ],
            0,
            { kind: 'block', h: 1.6 },
            lod,
          );
        if (!lod && dd > 1.4)
          for (let i = 0; i < n; i++) {
            const a = x0 + i * u + 0.15,
              e = a + u - 0.3;
            if (r2.chance(0.6)) {
              K.laundry(mb, a, e, 1.85, zb - Math.min(1, dd * 0.4), r2);
            }
            pots(mb, a, e - 0.4, 0, -c.Z + 0.14, r2, { dense: 0.6 });
            if (dd > 3.6 && r2.chance(0.5)) K.yardTree(mb, (a + e) / 2, 0, -c.Z + dd * 0.35, r2.f(2.4, 3.6), {}, r2, 0);
          }
      }
      c.roofLife(A, H, yr, k, 'x', { deck: 0.35, mon: 0 });
      c.street(A, all, { green: 1.8 });
    },
  ),
  T(
    'sento',
    '宫造澡堂',
    {
      zones: Zs(0.3, 0.1, 0.04, { RES_MID: 0.03 }),
      w: [10.5, 20],
      d: [15, 26],
      floors: [1, 2],
      int: [0.1, 0.95],
      corner: undefined,
    },
    (c) => {
      const { r, X, Z, b, mb, lod } = c;
      c.s.t = TR.house;
      c.cloth = 0x3f8a8a;
      c.wall = K.vary(r, r.pick([0xf4f1ea, 0xf0e6d2, 0xe8dccb]), 0.03);
      const tall = b.floors > 1 ? 0.8 : 0,
        laundry = 2 * X > 13.5,
        lw = laundry ? r.f(3.2, 4) : 0,
        x0 = -X + 0.62 + (c.m < 0 ? lw : 0),
        x1 = X - 0.62 - (c.m > 0 ? lw : 0),
        w = x1 - x0,
        mx = (x0 + x1) / 2,
        h1 = 3.7 + tall,
        pw = Math.min(4.6, w * 0.5),
        pd = 1.7,
        kh = r.f(1.05, 1.35),
        kk = r.f(0.52, 0.64),
        stack = r.f(15, 21),
        brick = r.next(),
        boiler = Math.min(3.4, 2 * Z * 0.17);
      const z1 = c.open(mx, 2.6, { w: 2.6, front: r.pick(['stone', 'setts', 'plaza']) }),
        fd = Math.min(6.2, (z1 + Z) * 0.36),
        sd = (w - pw) / 2,
        A = c.vol(x0, z1 - fd, x1, z1, 0, h1, {
          cut: h1 - 0.3,
          low: [1.0, 0x9fa8b0, M.STONE],
          f: [[h1, M.WOOD_LATTICE, c.s.wood, 2.2]],
        }),
        it = [
          { k: r.pick(['plast', 'glass']), a: 0, b: sd },
          { k: 'door', a: sd, b: sd + pw / 2 - 0.6 },
          { k: 'display', a: sd + pw / 2 - 0.6, b: sd + pw / 2 + 0.6 },
          { k: 'door', a: sd + pw / 2 + 0.6, b: sd + pw },
          { k: r.pick(['lattice', 'board']), a: sd + pw, b: w },
        ];
      c.row(A, 'f', 0, w, 2.7, h1 - 0.3, it);
      if (!lod)
        K.onSide(mb, A, 'f', () => {
          mb.use(c.wall, M.PLASTER);
          for (const i of [it[1], it[3]])
            K.noren(mb, i.a + 0.1, i.b - 0.1, 2.2, 0.09, { hex: i === it[1] ? 0x4a5a94 : 0xc9553f, h: 0.75 });
          mb.sign('s', 20, sd + pw / 2, 2.22, 0.06, 0.8);
        });
      karahafu(c, A, w / 2, 3.35 + tall * 0.6, pw + 1.2, kh, pd, { sign: 100 });
      c.iri(A, h1, kk, { axis: 'z', eo: 0.6, g: 1.5, wall: [light(c.wall, 0.2), M.PLASTER] });
      const z2 = z1 - fd,
        z3 = -Z + 0.5 + boiler,
        h2 = 4.4 + tall,
        I = c.vol(x0 + 0.3, z3, x1 - 0.3, z2, 0, h2, {
          hex: light(c.wall, 0.2),
          low: [1.5, 0x9fb4c0, M.TILE_SMALL],
          l: [[h2, M.WIN_SMALL, c.wall, 2.8]],
          r: [[h2, M.WIN_SMALL, c.wall, 2.8]],
          no: 'f',
        }),
        hk = 0.42,
        yr = c.gab(I, h2, hk, { axis: 'z', eo: 0.4, vo: [0, 0.35], hex: c.s.tin, mat: M.ROOF_METAL });
      const mw = Math.min(3.4, w * 0.34),
        mz = [lerp(z3, z2, 0.2), lerp(z3, z2, 0.8)],
        G = { x0: mx - mw / 2, x1: mx + mw / 2, z0: mz[0], z1: mz[1], hex: c.wall },
        gy = yr - (mw / 2) * hk - 0.12;
      if (lod < 3) {
        mb.use(c.wall, M.PLASTER).box(G.x0, gy, G.z0, G.x1, gy + 0.5, G.z1, 'zZ');
        for (const s of 'lr')
          K.onSide(mb, G, s, (L) => {
            mb.facade(0, 0, L, 0, gy, yr + 0.55, M.WIN_RIBBON, 1.2, 9, light(c.wall, 0.2));
          });
        const g = { ...G };
        mb.use(c.wall, M.PLASTER).box(G.x0, gy + 0.5, G.z0, G.x1, yr + 0.55, G.z1, 'zZ');
        c.gab(g, yr + 0.55, hk, { axis: 'z', eo: 0.3, vo: 0.3, hex: c.s.tin, mat: M.ROOF_METAL });
      }
      const bw = Math.min(w * 0.62, 6),
        bx = c.m > 0 ? x0 + 0.3 : x1 - 0.3 - bw,
        V = c.vol(bx, -Z + 0.4, bx + bw, z3, 0, 3, { hex: c.s.tin, mat: M.CORRUGATED, no: 'f' });
      c.shed(V, 3, 0.25, 'f', { wallMat: M.CORRUGATED, wall: c.s.tin });
      const px = c.m > 0 ? bx + bw + 0.85 : bx - 0.85,
        pz = -Z + 1.25,
        ch = brick < 0.35 ? 0xb9695a : brick < 0.75 ? 0xcfd5d8 : 0xe9e4d8;
      c.vols.push({ x0: px - 0.5, x1: px + 0.5, z0: pz - 0.5, z1: pz + 0.5, y0: 0, y1: stack, hex: ch, chimney: 1 });
      if (lod < 3) {
        const N = [14, 8, 4][lod],
          g = lod > 1 ? -b.drop : 0;
        mb.use(ch, brick < 0.35 ? M.BRICK : M.CONCRETE).cyl(px, g, pz, 0.62, stack - g, N, { r1: 0.4, cap: lod > 1 });
        if (lod < 2) {
          const R = (y) => lerp(0.62, 0.4, y / stack);
          for (let i = 0; i < 3; i++)
            mb.use(i % 2 ? 0xf4f1ea : 0xd9694a, M.PLAIN).cyl(
              px,
              stack - 2.4 + i * 0.8,
              pz,
              R(stack - 2.4 + i * 0.8) + 0.05,
              0.8,
              N,
              { r1: R(stack - 1.6 + i * 0.8) + 0.05, cap: i === 2, capBottom: i === 0 },
            );
          for (const s of [0, Math.PI])
            K.at(mb, px, 0, pz, s, () => mb.sign('v', 80, 0, stack - 6.4, R(stack - 9) + 0.16, 1.15, 4.6));
          mb.use(0xf4f1ea, M.PLAIN).box(
            px - 0.6,
            stack - 8.75,
            pz - R(stack - 9) - 0.13,
            px + 0.6,
            stack - 4.05,
            pz + R(stack - 9) + 0.13,
            'xXyY',
          );
        }
        if (!lod) {
          K.at(mb, px, 0, pz, c.m > 0 ? Math.PI / 2 : -Math.PI / 2, () => K.ladder(mb, 0, 0.4, stack - 0.2, 0.5, {}));
          const t = c.sub('wood');
          const wx = c.m > 0 ? X - 0.3 : -X + 0.3;
          for (let i = 0; i < 5; i++)
            for (let j = 0; j < 4; j++)
              mb.use(t.pick([0xb98a5e, 0xd3ae82, 0x9f7a56]), M.WOOD).cbox(
                wx - c.m * 0.45,
                j * 0.24,
                z3 - 1.4 + i * 0.42 - (j % 2) * 0.05,
                0.8,
                0.23,
                0.38,
              );
        }
      }
      if (laundry) {
        const lx0 = c.m > 0 ? x1 + 0.25 : -X + 0.25,
          lx1 = c.m > 0 ? X - 0.25 : x0 - 0.25,
          lh = 2.8,
          ld = Math.min(7, z1 + Z - 1),
          U = c.vol(lx0, z1 - ld, lx1, z1, 0, lh, {
            hex: 0xe3ece8,
            mat: M.TILE_SMALL,
            cut: lh,
            f: [[lh, M.STORE_GLASS, 0xcfe6e0, 2]],
          });
        if (lod === 0)
          K.shopFront(
            mb,
            lx0,
            lx1,
            0,
            z1,
            lh,
            { kind: 'glass', slot: 35, hex: 0xe9f0ee, accent: 0x35a3a8, awning: false, goods: false, front: 1 },
            c.sub('coin'),
            0,
          );
        c.flat(U, lh, { kind: 'plain', h: 0.28 });
        if (!lod) K.hvacRow(mb, (lx0 + lx1) / 2, z1 - ld * 0.6, lh, { n: 2 });
      }
      c.walls(I, [0, 2], 'lr');
      if (!lod) {
        const t = c.sub('fore');
        for (let i = 0; i < 3; i++)
          K.prop(mb, 'bicycle_parked', x0 + 0.6 + i * 0.62, 0, z1 + 1.25, t.f(-0.1, 0.1), 1, i * 7 + 1);
        pots(mb, x1 - sd + 0.3, x1 - 0.1, 0, z1 + 0.05, t);
        K.prop(mb, 'vending_machine', x1 - 0.7, 0, z1 + 1.1, 0, 1, 3);
        bench(mb, mx - pw * 0.24, 0, z1 + 1.05, 1.1);
      }
      if (lod < 2)
        K.yardTree(mb, c.m > 0 ? x0 + 0.9 : x1 - 0.9, 0, z1 + 1.7, 5.2, { kind: 'pine' }, new Rng(b.seed), lod);
      if (lod < 2)
        K.fence(
          mb,
          [
            [X - 0.1, z1 - 0.5],
            [X - 0.1, -Z + 0.1],
            [-X + 0.1, -Z + 0.1],
            [-X + 0.1, z1 - 0.5],
          ],
          0,
          { kind: 'block', h: 1.9 },
          lod,
        );
    },
  ),
  T(
    'dashi',
    '出桁造老铺',
    { zones: Zs(0.9, 0.7, 0.12), w: [5, 13], d: [10, 26], floors: [1, 2], int: [0.1, 1] },
    (c) => {
      const { r, b, mb, lod } = c,
        n = b.floors;
      c.trade('sweets', 'tea', 'senbei', 'bamboo', 'medicine', 'brush', 'soba', 'tofu', 'veg', 'fish', 'dagashi');
      c.wall = K.vary(r, r.pick([0xf4f1ea, 0xe8dccb, 0xdcc79e, 0xd6c3b0]), 0.04);
      const h1 = r.f(3, 3.25),
        H = n > 1 ? h1 + r.f(2.1, 2.7) : h1,
        eo = r.f(1.0, 1.25),
        W = 2 * c.X - c.gap[0] - c.gap[1],
        style = r.pick(['tile', 'heavy', 'tile']);
      let hb = 0;
      const B = body(
          c,
          [
            [r.pick(c.s.t.look.concat('stall')), W * 0.6, 1.5],
            ['door', 1.5, 0.95, W < 4],
            [r.pick(['display', 'lattice', 'plast', 'counter', 'bay']), W * 0.25, 1.1, 1],
          ],
          {
            set: eo + 0.12,
            depth: r.f(7, 10),
            h1,
            h: (hb = r.f(2.4, 2.6)),
            H,
            up: M.WOOD_LATTICE,
            vol: { low: [0.9, c.s.wood, M.WOOD] },
          },
        ),
        { A, w, it, z1 } = B,
        k = r.f(0.46, 0.56),
        up = r.pick(['koshi', 'rail', 'mushi', 'rail']),
        wet = r.chance(0.45),
        beamHex = light(c.s.wood, 0.1),
        e = Math.min(eo, c.s.front - 0.05);
      const yr = c.gab(A, H + (n > 1 ? 0.0 : 0.1), k, {
        eo: n > 1 ? Math.min(eo, c.s.front + 0.3) : e,
        vo: 0.06,
        raft: true,
        style,
      });
      if (n > 1) {
        c.pent(A, 'f', 0, w, h1, e, 0.32, { raft: true });
        c.upper(A, 'f', 0.1, w - 0.1, h1 + 0.1, H - 0.25, up);
      }
      if (lod < 1)
        K.onSide(mb, A, 'f', () => {
          const E = n > 1 ? Math.min(eo, c.s.front + 0.3) : e,
            y0 = H - k * E * 0.62 - 0.2 + (n > 1 ? 0 : 0.1),
            y = Math.abs(y0 - 0.04 - hb) < 0.02 ? y0 + 0.04 : y0;
          /* brackets not level with the head of a bay window */ mb.use(beamHex, M.WOOD).box(
            -0.03,
            y,
            E * 0.62,
            w + 0.03,
            y + 0.17,
            E * 0.62 + 0.14,
            'xXyYzZ',
          );
          const m = Math.max(2, Math.round(w / 1.8) + 1);
          for (let i = 0; i < m; i++) {
            const x = lerp(0.12, w - 0.12, i / (m - 1));
            mb.box(x - 0.07, y - 0.16, 0.034, x + 0.07, y - 0.005, E * 0.62 + 0.16, 'xXyYZ');
          }
        });
      c.kanban(A, 'f', w / 2, n > 1 ? h1 : H - 0.62 - k * e, n > 1 ? 0.6 : e - 0.02, Math.min(w * 0.6, 3.4));
      if (!lod) {
        const s = it.find((q) => q.k === 'stall' || q.k === 'glass' || q.k === 'display') || it[0],
          t = c.sub('sun');
        if (wet)
          K.onSide(mb, A, 'f', () => {
            const a = s.a + 0.1,
              q = Math.min(s.b - 0.1, a + 2.6),
              y = h1 - 0.32 * e - 0.02,
              z = c.s.front - 0.12,
              m = Math.max(2, Math.round((q - a) / 0.9));
            for (let i = 0; i < m; i++) {
              const u = lerp(a, q, i / m) + 0.01,
                v = lerp(a, q, (i + 1) / m) - 0.01,
                p = [
                  [u, 0.12, z],
                  [v, 0.12, z],
                  [v, y, e - 0.1],
                  [u, y, e - 0.1],
                ];
              if (z < e) {
                p[0][2] = p[1][2] = e - 0.02;
              }
              mb.use(c.cloth, M.PLAIN).quad(...p);
              mb.quad(p[1], p[0], p[3], p[2]);
            }
            mb.use(0xf4efe0, M.PLAIN);
            const zz = Math.max(z, e - 0.02) + 0.03;
            K.disc(mb, (a + q) / 2, 1.2, zz, 0.3, 14);
            mb.use(c.cloth, M.PLAIN);
            K.disc(mb, (a + q) / 2, 1.2, zz + 0.022, 0.2, 6);
          });
        else if (t.chance(0.6))
          for (let i = 0; i < 2 + (w > 6); i++)
            K.lantern(mb, A.x0 + w * (0.2 + i * 0.3), h1 - 0.32 * e - 0.1, z1 + e - 0.25, 0.17, {
              hex: t.pick([0xf4ecd8, 0xe5482f]),
            });
      }
      c.blade(A, 'f', c.m > 0 ? w - 0.25 : 0.25, h1 + 0.52, 0.42);
      c.walls(A, n > 1 ? [0, h1] : [0]);
      c.rear(A, h1, {});
      c.roofLife(A, H, yr, k, 'x', { mon: 0.3 });
      c.street(A, it, { green: 0.7 });
    },
  ),
  T(
    'sakaya',
    '杉玉酒铺',
    { zones: Zs(0.4, 0.5, 0.05), w: [7.5, 18], d: [12, 30], floors: [2, 2], int: [0.1, 1] },
    (c) => {
      const { r, X, mb, lod } = c;
      c.s.t = TR.sake;
      c.wall = K.vary(r, r.pick([0xf4f1ea, 0xf2efe6, 0xf0e6d2]), 0.03);
      const W = 2 * X,
        sw = W > 11.5 ? clamp(W * 0.32, 3.2, 5.4) : 0,
        h1 = r.f(3.2, 3.5),
        H = h1 + r.f(2.1, 2.6),
        x0 = -X + c.gap[0] + (c.m < 0 ? sw : 0),
        x1 = X - c.gap[1] - (c.m > 0 ? sw : 0),
        w = x1 - x0,
        k = r.f(0.44, 0.54),
        nam = r.chance(0.55),
        green = r.chance(0.35);
      const B = body(
          c,
          [
            ['lattice', w * 0.3, 1.2, 1],
            ['door', 1.8, 1.1],
            ['stall', w * 0.4, 1.7],
            ['bay', w * 0.2, 1.1, 1],
          ],
          {
            x0,
            x1,
            set: 1.35,
            depth: r.f(7.5, 10),
            h1,
            h: 2.55,
            H,
            up: M.WOOD_LATTICE,
            vol: { low: [1.3, nam ? 0x7d8494 : c.s.wood, nam ? M.TILE_SMALL : M.WOOD] },
          },
        ),
        { A, z1, it } = B,
        e = Math.min(1.15, c.s.front - 0.05);
      c.pent(A, 'f', 0, w, h1, e, 0.34);
      const yr = c.gab(A, H, k, { eo: 0.75, vo: 0.18, style: 'heavy', raft: true });
      c.upper(A, 'f', 0.2, w - 0.2, h1, H, r.pick(['mushi', 'koshi', 'mushi']));
      c.kanban(A, 'f', w / 2, h1 + 0.0, 0.55, Math.min(w * 0.55, 4.2));
      c.blade(A, 'f', c.m > 0 ? 0.3 : w - 0.3, h1 + 0.35, 0.4);
      c.blade(A, 'f', c.m > 0 ? w - 0.35 : 0.35, h1 + 0.5, 0.75, 's');
      const d = it.find((q) => q.k === 'door');
      let pile = null;
      if (!lod) {
        cedarBall(
          mb,
          A.x0 + (d.a + d.b) / 2 + 0.55,
          h1 - e * 0.34 - 0.03,
          z1 + e * 0.72,
          0.33,
          green ? 0x7a9a5a : 0x9a7648,
        );
        const s = it.find((q) => q.k === 'bay' || q.k === 'lattice') || it[it.length - 1],
          bw = s.b - s.a,
          nb = bw > 1.9 ? 3 : 2;
        if (c.s.front > 0.95) {
          pile = s;
          casks(mb, A.x0 + (s.a + s.b) / 2, 0, z1 + (s.k === 'bay' ? 0.68 : 0.53), nb);
        }
      }
      if (sw) {
        const a = c.m > 0 ? x1 + 0.25 : -X + 0.25,
          q = c.m > 0 ? X - 0.25 : x0 - 0.25,
          zf = z1 - 2.6,
          kd = Math.min(7.5, zf + c.Z - 0.8),
          kh = r.f(4.8, 5.8),
          S = c.vol(a, zf - kd, q, zf, 0, kh, {
            hex: c.wall,
            low: [1.5, 0x6f7788, M.TILE_SMALL],
            f: [[kh, M.WIN_SMALL, c.wall, 3]],
          }),
          kr = c.gab(S, kh, 0.5, { axis: 'z', eo: 0.35, vo: 0.4, style: 'heavy' });
        void kr;
        c.kuraDoor(S, 'f', (q - a) / 2, 0, 1.3, 2.2, { hex: light(c.wall, 0.4) });
        c.kuraDoor(S, 'f', (q - a) / 2, kh - 0.75, 0.6, 0.75, { window: true, hex: light(c.wall, 0.4) });
        if (lod < 2) {
          const g = Math.min(2.4, q - a - 0.3),
            m = (a + q) / 2;
          if (m - g / 2 - a > 0.3) {
            K.fence(
              mb,
              [
                [a - 0.1, z1 - 0.35],
                [m - g / 2 - 0.1, z1 - 0.35],
              ],
              0,
              { kind: 'plaster', h: 2 },
              lod,
            );
            K.fence(
              mb,
              [
                [m + g / 2 + 0.1, z1 - 0.35],
                [q + 0.1, z1 - 0.35],
              ],
              0,
              { kind: 'plaster', h: 2 },
              lod,
            );
          }
          if (!lod) {
            const t = c.sub('y');
            for (let i = 0; i < 6; i++)
              mb.use(t.pick([0xf0b43c, 0x4f86c0, 0xe2694a]), M.PLAIN).cbox(
                a + 0.5 + (i % 3) * 0.48,
                Math.floor(i / 3) * 0.32,
                z1 - 0.8,
                0.44,
                0.3,
                0.34,
              );
            K.prop(mb, 'truck_kei', m + 0.2, 0, zf + 1.0 + 0.9, 0, 1, 5);
          }
        }
        if (W > 14 && zf - kd + c.Z > 2.2) {
          const p = c.m > 0 ? X - 1.25 : -X + 1.25;
          if (lod < 3) {
            mb.use(0xb9695a, M.BRICK).cbox(
              p,
              lod > 1 ? -c.b.drop : 0,
              zf - kd - 0.75,
              0.95,
              11.5 + (lod > 1 ? c.b.drop : 0),
              0.95,
              'xXzZY',
            );
            if (!lod) mb.use(0xd98b66, M.BRICK).cbox(p, 11.5, zf - kd - 0.75, 1.15, 0.3, 1.15, 'xXyYzZ');
          }
        }
      }
      c.walls(A, [0, h1], c.m > 0 ? 'lb' : 'rb');
      if (!sw) c.rear(A, h1);
      else if (lod < 2) {
        const g = c.m > 0 ? 1 : -1,
          E = X - 0.4,
          zb = -c.Z + 0.4,
          zk = z1 - 2.6,
          zr = zk - Math.min(7.5, zk + c.Z - 0.8),
          P = { kind: 'plaster', h: 1.8 };
        if (zk > -c.Z + 1.5)
          K.fence(
            mb,
            [
              [g * E, z1 - 0.7],
              [g * E, zk + 0.08],
            ],
            0,
            P,
            lod,
          );
        K.fence(
          mb,
          [
            ...(zr > zb + 0.9 ? [[g * E, zr - 0.08]] : []),
            [g * E, zb],
            [-g * E, zb],
            ...(A.z0 - 0.15 > zb + 0.5 ? [[-g * E, A.z0 - 0.15]] : []),
          ],
          0,
          P,
          lod,
        );
      }
      if (sw) c.yard(A.x0 + 0.1, A.z0 - 0.1, A.x1 - 0.4, -c.Z + 0.3, A.z0 + c.Z);
      c.roofLife(A, H, yr, k, 'x', { mon: 0.4, deck: 0 });
      c.street(
        A,
        it.map((q) => (q === pile ? { ...q, k: 'work' } : q)),
        { green: 0.6 },
      );
    },
  ),
  T(
    'koba',
    '町工场',
    {
      zones: Zs(0.75, 0.05, 0.25, { INDUSTRIAL: 0.04, POOR: 0.15, RES_MID: 0.05 }),
      w: [5, 17],
      d: [10, 24],
      floors: [1, 3],
      int: [0, 0.75],
    },
    (c) => {
      const { r, b, mb, lod } = c,
        n = b.floors,
        W = 2 * c.X - c.gap[0] - c.gap[1],
        h1 = r.f(3.3, 3.8),
        fh = 2.7,
        H = h1 + (n - 1) * fh,
        tinny = r.chance(0.65),
        skin = tinny ? [K.vary(r, r.pick(TIN), 0.07), M.CORRUGATED] : [K.vary(r, r.pick(MORTAR), 0.05), M.PLASTER],
        saw = n === 1 && W > 7 && r.chance(0.55),
        rk = r.pick(['x', 'z', 'shed']);
      c.s.t = TR.house;
      c.wall = skin[0];
      c.side = r.chance(0.7) ? skin : [c.s.tin, M.CORRUGATED];
      c.s.wood = r.chance(0.5) ? c.s.wood : r.pick([0x7d8b9c, 0x8a9a92, 0x9a8a7a]);
      const L = [
          [r.pick(['work', 'garage', 'garage', 'work']), W * 0.55, 2.2],
          [r.pick(['glass', 'door']), 1.7, 0.95],
          [r.pick(['shutter', 'garage', 'shutter', 'work']), W * 0.4, 2.1, 1],
          ['board', 1.6, 0.9, 1],
        ],
        B = body(c, L, {
          set: r.f(0.5, 1.3),
          depth: r.f(9, 15),
          h1,
          h: r.f(2.5, 2.8),
          H,
          up: M.WIN_DOUBLE,
          vol: {
            hex: skin[0],
            mat: skin[1],
            f: [[h1, M.SHUTTER, skin[0], 3], ...(n > 1 ? [[H, M.WIN_DOUBLE, skin[0], 2.2]] : [])],
          },
          open: { front: 'concrete' },
          head: skin,
        }),
        { A, w, it, z1 } = B;
      let yr = H;
      if (saw) {
        A.top = H + 1.4;
        if (lod < 3)
          K.sawtooth(
            mb,
            A.x0,
            A.z0,
            A.x1,
            A.z1,
            H,
            { rise: 1.7, axis: 'x', n: Math.max(2, Math.round(w / 3.6)), hex: c.s.tin, wall: skin[0] },
            lod,
          );
      } else if (rk === 'shed') c.shed(A, H, 0.16, 'b', { over: 0.2, wallMat: skin[1], wall: skin[0] });
      else
        yr = c.gab(A, H, r.f(0.3, 0.42), { axis: rk, eo: 0.3, vo: 0.1, hex: c.s.tin, mat: M.ROOF_METAL, wall: skin });
      if (lod < 2)
        c.pent(A, 'f', 0.05, w - 0.05, h1 - 0.02, Math.min(0.9, c.s.front - 0.05), 0.2, {
          hex: r.pick([c.s.tin, 0x7fa8b8, 0x9fb4a8]),
          mat: M.ROOF_METAL,
          th: 0.05,
          raft: false,
          top: false,
        });
      for (let f = 1; f < n; f++)
        c.upper(
          A,
          'f',
          0.15,
          w - 0.15,
          h1 + (f - 1) * fh,
          h1 + f * fh,
          f === 1 ? r.pick(['alu', 'balc', 'alu']) : 'balc',
          f,
        );
      if (!lod) {
        const t = c.sub('works');
        K.onSide(mb, A, 'f', () => {
          mb.sign('h', t.i(112, 127), w / 2, h1 - 0.4, 0.13, Math.min(2.2, w * 0.45));
        });
        if (c.X - A.x1 > 0.3 || b.flags & 32)
          K.onSide(mb, A, 'r', (l) => K.ductRiser(mb, l * 0.55, 0, 1.4, H + 0.3, { w: 0.36, d: 0.1 }));
        /* only where the slit is wide enough: else it stands in the eaves of the house next door */ if (
          yr > H &&
          rk === 'x'
        )
          for (let i = 0; i < 2; i++) {
            const x = lerp(A.x0, A.x1, 0.3 + i * 0.4);
            mb.use(0xc3ccd2, M.PLAIN)
              .cyl(x, yr + 0.05, (A.z0 + A.z1) / 2, 0.22, 0.45, 9)
              .sphere(x, yr + 0.62, (A.z0 + A.z1) / 2, 0.3, 9, 5, { sy: 0.8 });
          }
        if (c.s.front > 0.6) {
          K.prop(mb, 'crates', A.x0 + 0.9, 0, z1 + 0.35, 0);
        }
        mb.use(0x8b99a8, M.METAL_PANEL);
        if (c.s.front > 0.38)
          for (let i = 0; i < 5; i++)
            mb.box(A.x1 - 0.9 + i * 0.12, 0, z1 + 0.26, A.x1 - 0.84 + i * 0.12, 1.6 + t.f(0, 0.9), z1 + 0.34);
      }
      c.walls(
        A,
        Array.from({ length: n }, (_, i) => (i ? h1 + (i - 1) * fh : 0)),
        'lb',
      );
      c.rear(A, h1, { kind: 'low' });
      c.street(A, it, { green: 0.8 });
    },
  ),
  T(
    'apato',
    '楼上小公寓',
    {
      zones: Zs(0.8, 0.06, 0.35, { POOR: 0.15, RES_MID: 0.12 }),
      w: [6, 16],
      d: [12, 24],
      floors: [2, 3],
      int: [0, 0.8],
    },
    (c) => {
      const { r, b, X, Z, mb, lod } = c,
        n = b.floors,
        h1 = r.f(3, 3.3),
        fh = 2.7,
        H = h1 + (n - 1) * fh,
        al = 1.45,
        [hex, mat] = r.pick([
          [K.vary(r, r.pick(MORTAR), 0.06), M.PLASTER],
          [K.vary(r, r.pick(MORTAR), 0.06), M.PLASTER],
          [K.vary(r, r.pick(TILES_WALL), 0.05), M.TILE_SMALL],
          [K.vary(r, r.pick(TIN), 0.05), M.CORRUGATED],
        ]),
        units = 1,
        rail = r.pick(['bars', 'panel', 'bars', 'mesh']),
        steel = r.pick([0x8b99a8, 0xc97a5a, 0x6f9a94, 0xe3e6e6, 0x9a7f6a]),
        doorHex = r.pick([0x6f8aa6, 0x5f8a78, 0xb5745c, 0xd9d5cb]),
        hipd = r.chance(0.35),
        k = r.f(0.32, 0.42);
      c.wall = hex;
      c.side = [hex, mat];
      void units;
      const x0 = -X + c.gap[0] + (c.m < 0 ? al : 0),
        x1 = X - c.gap[1] - (c.m > 0 ? al : 0),
        w = x1 - x0,
        B = body(c, shopItems(c, w), {
          x0,
          x1,
          set: r.f(0.7, 1.2),
          depth: Math.max(9.2, Math.min(2 * Z - 2.5, r.f(10, 15))),
          h1,
          h: 2.4,
          H,
          up: M.WIN_DOUBLE,
          upHex: hex,
          vol: { hex, mat, [c.m > 0 ? 'r' : 'l']: [[H, M.WIN_DOUBLE, hex, 2.6]] },
          head: [hex, mat],
        }),
        { A, z1, D, it } = B;
      const oh = clamp(Math.min(...c.gap) + 0.05, 0.16, 0.3) /* eaves hardly over the neighbours */,
        wx = r.chance(0.6),
        yr = hipd
          ? c.hip(A, H, k, { over: oh, hex: c.roof })
          : c.gab(A, H, k, {
              axis: w > D ? 'x' : 'z',
              eo: w > D ? 0.4 : oh,
              vo: w > D ? oh : [0.35, 0.3],
              hex: wx ? c.roof : c.s.tin,
              mat: wx ? M.ROOF_TILE : M.ROOF_METAL,
              wall: [hex, mat],
            });
      for (let f = 1; f < n; f++)
        c.upper(A, 'f', 0.15, w - 0.15, h1 + (f - 1) * fh, h1 + f * fh, r.pick(['balc', 'alu', 'balc']), f);
      if (lod < 3) {
        const s = c.m > 0 ? 'r' : 'l',
          run = Math.ceil(h1 / 0.185) * 0.25;
        const u0 = c.m > 0 ? 0 : D;
        K.onSide(mb, A, s, (L) => {
          const a = c.m > 0 ? run + 0.55 : 0.31,
            e = c.m > 0 ? L - 0.31 : L - run - 0.55,
            g = c.m > 0 ? [a - 0.95, a] : [e, e + 0.95];
          for (let f = 1; f < n; f++)
            K.galleryCorridor(
              mb,
              a,
              e,
              0,
              h1 + (f - 1) * fh,
              1,
              fh,
              {
                depth: 1.1,
                units: Math.max(1, Math.round((e - a) / 3.4)),
                rail,
                hex: steel,
                first: 0,
                doorHex,
                roof: f === n - 1,
                far: true,
              },
              c.sub('gal' + f),
              lod,
            );
          if (lod) mb.use(steel, M.PLAIN).box(g[0], h1 - 0.1, 0.05, g[1], h1, 1.05, 'xXyYZ');
          else {
            mb.use(steel, M.METAL_PANEL).box(
              Math.min(g[0], g[1]),
              h1 - 0.12,
              0.05,
              Math.max(g[0], g[1]) - 0.03,
              h1 - 0.03,
              1.08,
              'xXyYZ',
            );
            mb.use(steel, M.PLAIN);
            for (const x of [a + 0.1, (a + e) / 2, e - 0.1])
              mb.box(x - 0.04, 0, 1.0, x + 0.04, h1 - 0.19, 1.08, 'xXzZ');
            K.meterBoxes(mb, (a + e) / 2, 1.3, 0, 3);
            K.mailboxes(mb, c.m > 0 ? e - 0.9 : a + 0.9, 1.1, 0, 4, {});
          }
        });
        void u0;
        const sx = c.m > 0 ? A.x1 + 0.56 : A.x0 - 0.56;
        K.straightStair(
          mb,
          sx,
          z1 - 0.35,
          0,
          h1 - 0.03,
          {
            w: 0.86,
            n: Math.ceil(h1 / 0.185),
            tread: 0.25,
            hex: steel,
            mat: M.METAL_PANEL,
            railHex: steel,
            rail: 'both',
          },
          lod,
        );
        if (n > 2 && !lod) K.at(mb, sx, 0, A.z0 + 0.45, 0, () => K.ladder(mb, 0, h1 + 0.02, h1 + fh, -0.3, {}));
        if (!lod) {
          K.prop(mb, 'bicycle_parked', sx, 0, A.z0 + 2.4, 0.1, 1, 4);
          K.prop(mb, 'bicycle_parked', sx, 0, A.z0 + 0.6, -0.1, 1, 6);
        }
      }
      c.kanban(A, 'f', w / 2, h1 - 0.52, 0.02, Math.min(w * 0.5, 1.9), { wall: true });
      c.blade(A, 'f', c.m > 0 ? 0.25 : w - 0.25, h1 + 0.3, 0.42);
      if (!lod && !it.some((q) => q.k === 'bay'))
        K.awning(mb, A.x0 + 0.1, A.x1 - 0.1, h1 - 0.6, z1 + 0.035, {
          depth: Math.min(0.9, c.s.front - 0.06),
          drop: 0.28,
          hex: c.sub('aw').pick([0x3f9a78, 0xe5522f, 0x5b7fb0, 0xb9745e]),
          rods: false,
        });
      c.walls(A, [0, h1], (c.m > 0 ? 'l' : 'r') + 'b');
      c.yard(-X + 0.3, A.z0 - 0.1, X - 0.3, -Z + 0.15, A.z0 + Z);
      if (lod < 2)
        K.fence(
          mb,
          [
            [X - 0.08, A.z0 - 0.1],
            [X - 0.08, -Z + 0.08],
            [-X + 0.08, -Z + 0.08],
            [-X + 0.08, A.z0 - 0.1],
          ],
          0,
          { kind: 'block', h: 1.4 },
          lod,
        );
      if (!hipd) c.roofLife(A, H, yr, k, w > D ? 'x' : 'z', { deck: 0, mon: 0 });
      c.street(A, it);
    },
  ),
  T(
    'corner',
    '街角老店',
    { zones: Zs(1.3, 0.8, 0.4), w: [5, 18], d: [10, 26], floors: [2, 3], int: [0, 1], corner: 'only' },
    (c) => {
      const { r, b, X, Z, mb, lod } = c,
        n = b.floors,
        f = b.flags || 0,
        sr = f & BFLAG.SIDE_R ? true : f & BFLAG.SIDE_L ? false : c.m > 0,
        sd = sr ? 'r' : 'l',
        h1 = r.f(3, 3.3),
        fh = 2.65,
        H = h1 + (n - 1) * fh,
        mat = r.pick([
          [c.wall, M.PLASTER],
          [c.wall, M.PLASTER],
          [c.s.wood, M.WOOD],
          [K.vary(r, r.pick(MORTAR), 0.05), M.PLASTER],
        ]),
        g = r.f(0.7, 0.95),
        set = r.f(0.75, 1),
        w0 = Math.min(2 * X - g - 0.25, 10),
        k = r.f(0.42, 0.52);
      c.m = sr ? 1 : -1;
      c.wall = mat[0];
      c.side = mat;
      c.trade(
        'dagashi',
        'veg',
        'tea',
        'sake',
        'books',
        'cafe',
        'bread',
        'medicine',
        'diner',
        'izakaya',
        'flower',
        'sweets',
      );
      c.s.deep = Math.min(c.s.deep, 0.9);
      const x1 = sr ? X - g : -X + 0.22 + w0,
        x0 = x1 - w0,
        tob = r.chance(0.6);
      const B = body(
          c,
          [
            [r.pick(['lattice', 'board', 'plast', 'shutter']), w0 * 0.3, 1.1, 1],
            ['door', 1.6, 0.95],
            [r.pick(c.s.t.look), w0 * 0.45, 1.3],
          ],
          {
            x0,
            x1,
            set,
            depth: r.f(8, 11),
            h1,
            h: 2.35,
            H,
            vol: {
              low: [0.9, c.s.wood, M.WOOD],
              hex: mat[0],
              mat: mat[1],
              no: lod === 0 ? sd : '',
              [sd]: [
                [h1, M.SHOPFRONT, light(c.s.wood, 0.12), 2],
                [H, M.WIN_DOUBLE, mat[0], 2.2],
              ],
            },
          },
        ),
        { A, w, D, z1, it } = B,
        e = Math.min(0.85, c.s.front - 0.05, g - 0.04),
        sw = r.pick(c.s.t.look),
        sk = r.pick(['lattice', 'board', 'amado', 'plast', 'garage']);
      const post = 1.02,
        S = fit(
          D - post,
          sr
            ? [
                [tob ? 'counter' : sw, 2, 1.2],
                [sw, D * 0.35, 1.4, 1],
                ['door', 1.4, 0.95],
                [sk, 2.4, 1.2, 1],
                ['board', 1.5, 0.9, 1],
              ]
            : [
                ['board', 1.5, 0.9, 1],
                [sk, 2.4, 1.2, 1],
                ['door', 1.4, 0.95],
                [sw, D * 0.35, 1.4, 1],
                [tob ? 'counter' : sw, 2, 1.2],
              ],
        ).map((q) => (sr ? { ...q, a: q.a + post, b: q.b + post } : q));
      S.push(sr ? { k: 'board', a: 0, b: post } : { k: 'board', a: D - post, b: D });
      if (lod === 0) {
        const keep = c.s.front;
        const room = c.s.inner;
        c.s.inner = w - 0.6;
        c.s.front = 0.6;
        c.s.deep = Math.min(c.s.deep, 1, w - 0.6);
        K.onSide(mb, A, sd, (L) => {
          mb.use(...mat).box(0, h1, 0, L, H, 0, 'Z');
        });
        c.row(A, sd, 0, D, 2.35, h1, S);
        c.cloths(A, sd, 0, S, 2.35, h1);
        c.s.front = keep;
        c.s.inner = room;
      }
      c.pent(A, 'f', 0, w, h1, e, 0.36, { [sr ? 'e1' : 'e0']: e, top: false });
      c.pent(A, sd, 0, D, h1, e, 0.36, { [sr ? 'e0' : 'e1']: e, top: false });
      for (let i = 1; i < n; i++) {
        const y = h1 + (i - 1) * fh,
          kd = r.pick(['rail', 'alu', 'koshi', 'sq']);
        c.upper(A, 'f', 0.12, w - 0.12, y, y + fh, kd, i);
        c.upper(A, sd, 0.12, D - 0.12, y, y + fh, kd === 'koshi' ? 'rail' : kd, 's' + i);
      }
      c.hip(A, H, k, { over: 0.55 });
      c.kanban(A, 'f', w / 2, h1 + 0.02, 0.38, Math.min(w * 0.55, 2.8));
      c.kanban(A, sd, sr ? 2 : D - 2, h1 + 0.02, 0.38, 2.4);
      c.blade(A, 'f', sr ? w - 0.25 : 0.25, h1 + 0.75, 0.42);
      c.walls(A, [0, h1], (sr ? 'l' : 'r') + 'b');
      if (!lod) {
        const s = sr ? 1 : -1,
          xs = sr ? A.x1 + 0.4 : A.x0 - 0.4,
          t = c.sub('cor');
        if (g > 0.62) {
          K.prop(mb, 'postbox_old', sr ? X - 0.32 : -X + 0.32, 0, z1 + 0.35, s * 0.8);
          K.at(mb, xs, 0, z1 - D * 0.62, (s * Math.PI) / 2, () => {
            pots(mb, -0.9, 0.9, 0, -0.38, t);
          });
        }
      }
      c.m = -c.m;
      c.rear(A, h1, { kind: 'low' });
      c.street(A, it);
    },
  ),
  T(
    'kuro',
    '黑板墙料亭',
    { zones: Zs(0.35, 0.7, 0.05), w: [8, 18], d: [13, 30], floors: [1, 2], int: [0.35, 1] },
    (c) => {
      const { r, b, X, Z, mb, lod } = c,
        n = b.floors,
        blk = r.pick([0x5c5560, 0x64584f, 0x5a5f6c, 0x6b5a50]),
        W = 2 * X - 0.9,
        w = Math.min(W, r.f(8, 12)),
        gd = r.f(2, 3.4),
        h1 = 2.95,
        H = n > 1 ? h1 + 2.65 : h1,
        k = r.f(0.46, 0.56),
        side = c.m;
      c.s.t = TR.house;
      c.s.shop = 0;
      c.s.wood = K.vary(r, r.pick([0x86644c, 0x75594a, 0x8f6a4a]), 0.05);
      c.s.lat = c.s.wood;
      c.wall = K.vary(r, r.pick([0xdcc79e, 0xe6d6ba, 0xf0e6d2, 0xc98f78, 0xd9b98c]), 0.04);
      c.side = [c.wall, M.PLASTER];
      const gx = clamp(side * X * r.f(0.2, 0.55), -X + 1.3, X - 1.3),
        iri = r.chance(0.6),
        pines = r.i(1, 2),
        lamp = r.chance(0.5);
      const z0 = c.open(gx, 0.35, { w: 1.8, rear: r.pick(['gravel', 'grass', 'gravel']), split: undefined }),
        zh = z0 - gd,
        cx = clamp(-side * (W - w) * 0.5, -X + 0.45 + w / 2, X - 0.45 - w / 2),
        dd = Math.min(r.f(6, 8), zh + Z - 1),
        A = c.vol(cx - w / 2, zh - dd, cx + w / 2, zh, 0, H, {
          cut: h1,
          low: [0.8, c.s.wood, M.WOOD],
          f: [[h1, M.WOOD_LATTICE, c.s.wood, 2], ...(n > 1 ? [[H, M.WOOD_LATTICE, c.wall, 2.2]] : [])],
          b: [[H, M.WIN_DOUBLE, c.wall, 2.6]],
        }),
        dx = clamp(gx - A.x0, 1, w - 1),
        L = [
          ['bay', dx - 0.8, 1],
          ['porch', 1.6, 1.4],
          ['glass', w - dx - 0.8, 1],
        ].filter((q) => q[1] > 0.95);
      const it = fit(w, L);
      c.row(A, 'f', 0, w, 2.25, h1, it);
      if (n > 1) {
        c.pent(A, 'f', 0, w, h1, 0.9, 0.38, {});
        c.upper(A, 'f', 0.12, w - 0.12, h1, H, 'rail');
      }
      iri ? c.iri(A, H, k, { eo: 0.75, g: 1.55, style: 'tile' }) : c.hip(A, H, k, { over: 0.7 });
      if (n > 1 && zh - dd + Z > 4) {
        const wd = Math.min(5, zh - dd + Z - 1.2),
          V = c.vol(side > 0 ? A.x0 : A.x1 - w * 0.5, zh - dd - wd, side > 0 ? A.x0 + w * 0.5 : A.x1, zh - dd, 0, h1, {
            no: 'f',
            low: [0.8, c.s.wood, M.WOOD],
          });
        c.gab(V, h1, 0.46, { axis: 'z', eo: 0.4, vo: [0, 0.3] });
        c.walls(V, [0], 'lrb');
      }
      if (lod < 2) {
        const g = 1.7,
          zf = z0 - 0.12,
          P = (a, e) => {
            if (e - a < 0.25) return;
            mb.use(blk, M.WOOD).box(a, 0, zf - 0.06, e, 1.85, zf + 0.06, lod ? 'xXzZY' : 'xXzZ');
            if (lod) return;
            for (const s of [0, Math.PI])
              K.at(mb, (a + e) / 2, 0, zf, s, () =>
                pan(
                  mb,
                  [-(e - a) / 2, 1.83, 0.28],
                  [(e - a) / 2, 1.83, 0.28],
                  [(e - a) / 2, 2.0, 0],
                  [-(e - a) / 2, 2.0, 0],
                  0.06,
                  c.roof,
                  M.ROOF_TILE,
                ),
              );
            mb.use(dark(c.roof, 0.2), M.PLAIN).box(a - 0.02, 1.96, zf - 0.07, e + 0.02, 2.08, zf + 0.07, 'xXYzZ');
            mb.use(dark(blk, 0.25), M.PLAIN);
            for (const y of [0.25, 1.05]) Q(mb, a, y, e, y + 0.07, zf + 0.082);
          };
        P(-X + 0.06, gx - g / 2 - 0.2);
        P(gx + g / 2 + 0.2, X - 0.06);
        roofGate(c, gx - g / 2, gx + g / 2, zf + 0.26, { wood: c.s.wood, h: 2.35 });
        if (!lod) {
          mb.use(0xc3cacc, M.STONE);
          for (let i = 0; i * 0.62 < gd - 1.2; i++)
            mb.cbox(gx + (i % 2 ? 0.08 : -0.08), 0, zf - 0.75 - i * 0.62, 0.62, 0.05, 0.46);
          K.lampWall(mb, gx - g / 2 - 0.55, 1.35, zf + 0.06, 'globe');
          if (lamp) K.prop(mb, 'lamp_andon', gx + g / 2 + 0.55, 0, zf - 0.6, 0);
          const t = c.sub('g');
          pots(mb, -X + 0.3, -X + 1.4, 0, zf + 0.08, t, { d: 0.2, dense: 0.6 });
          K.plantBed(mb, Math.max(-X + 0.3, gx + 0.7), zh + 0.4, X - 0.3, zf - 0.35, 0, { kerb: false }, t, 0);
        }
        const t2 = c.sub('p');
        for (let i = 0; i < pines; i++)
          K.yardTree(
            mb,
            i ? clamp(gx + side * -2.6, -X + 0.9, X - 0.9) : clamp(gx + side * 2.4, -X + 0.7, X - 0.7),
            0,
            z0 - gd * 0.42,
            t2.f(4, 5.6),
            { kind: i ? t2.pick(['pine', 'sakura', 'round']) : 'pine' },
            t2,
            lod,
          );
        K.fence(
          mb,
          [
            [X - 0.08, z0 - 0.4],
            [X - 0.08, -Z + 0.08],
            [-X + 0.08, -Z + 0.08],
            [-X + 0.08, z0 - 0.4],
          ],
          0,
          { kind: 'wood', hex: blk, h: 1.8 },
          lod,
        );
      }
      c.walls(A, n > 1 ? [0, h1] : [0], 'lr');
      if (n < 2) c.yard(A.x0, A.z0 - 0.3, A.x1, -Z + 0.3, A.z0 + Z);
    },
  ),
  T(
    'biru',
    '贴砖小楼',
    {
      zones: Zs(0.75, 0.04, 0.5, { RES_MID: 0.15, COMMERCIAL: 0.1 }),
      w: [4, 11],
      d: [10, 23],
      floors: [3, 4],
      int: [0, 1],
    },
    (c) => {
      c.brow = true;
      /* no level hoods beside the brackets of the signs */ const { r, b, mb, lod } = c,
        n = b.floors,
        h1 = r.f(3.2, 3.5),
        fh = 2.85,
        H = h1 + (n - 1) * fh,
        tile = r.chance(0.6),
        hex = K.vary(r, r.pick(tile ? TILES_WALL : MORTAR), 0.05),
        mat = tile ? M.TILE_SMALL : r.pick([M.PLASTER, M.CONCRETE, M.PLASTER]),
        x0 = -c.X + c.gap[0],
        x1 = c.X - c.gap[1],
        w = x1 - x0,
        kind = r.pick(['balc', 'ribbon', 'sq', 'balc', 'alu']),
        stair = r.f(1.05, 1.25),
        z1 = c.open(c.m > 0 ? x0 + stair / 2 : x1 - stair / 2, r.f(0.45, 0.8), { w: 1.4 }),
        D = Math.min(r.f(8.5, 13), z1 + c.Z - 0.9),
        sb = n > 3 && r.chance(0.55),
        top = sb ? H - fh : H,
        A = c.vol(x0, z1 - D, x1, z1, 0, top, {
          hex,
          mat,
          cut: h1,
          sideMat: [r.chance(0.5) ? hex : light(hex, 0.3), M.PLASTER],
          f: [
            [h1, M.SHOPFRONT, light(hex, 0.2), 2.4],
            [top, kind === 'balc' ? M.BALCONY_RAIL : M.WIN_PUNCHED, hex, 2.4],
          ],
          b: [[top, M.WIN_DOUBLE, hex, 2.8]],
        }),
        bay = r.chance(0.4),
        house = r.next(),
        ex = r.pick(['coping', 'plain', 'rail', 'coping']);
      c.fac = FAR.PUNCHED;
      c.roof = 0xb9c2c6;
      if (!lod) {
        const st = Math.max(stair, 1.9, 2 * (0.96 - c.gap[c.m > 0 ? 0 : 1])),
          a = c.m > 0 ? x0 : x1 - st;
        /* the porch is 1.85 m wide and stays on the lot */ const q = c.sub('shop'),
          s0 = c.m > 0 ? x0 + st : x0,
          s1 = c.m > 0 ? x1 : x1 - st;
        mb.use(hex, mat);
        Q(mb, a, 0, a + st, h1, z1);
        K.entrance(
          mb,
          a + st / 2,
          0,
          z1,
          { kind: 'house', w: 0.85, h: 2.09, depth: Math.min(0.5, c.s.front - 0.1), sign: false },
          q,
        );
        if (s1 - s0 > 1.6)
          K.shopFront(
            mb,
            s0,
            s1,
            0,
            z1,
            h1,
            {
              group: q.pick(['food', 'shop', 'old', 'shop', 'poor']),
              front: Math.min(0.85, c.s.front - 0.05),
              hex: light(hex, 0.25),
            },
            q,
            0,
          );
        else {
          mb.use(hex, mat);
          Q(mb, s0, 0, s1, h1, z1);
        }
      }
      for (let f = 1; f < n - (sb ? 1 : 0); f++) {
        const y = h1 + (f - 1) * fh;
        if (kind === 'ribbon') {
          if (!lod)
            K.onSide(mb, A, 'f', () => {
              mb.use(light(hex, 0.45), M.PLAIN)
                .box(0, y + 0.78, 0, w, y + 0.86, 0.08, 'xXyYZ')
                .box(0, y + 2.18, 0, w, y + 2.26, 0.08, 'xXyYZ');
              const m = Math.max(2, Math.round(w / 1.3));
              for (let i = 0; i < m; i++)
                K.windowGeo(mb, ((i + 0.5) * w) / m, y + 0.9, 0, w / m - 0.12, 1.24, { sill: false, hex: 0xc3ccd4 });
            });
        } else c.upper(A, 'f', 0.15, w - 0.15, y, y + fh, kind, f);
      }
      const Rf = sb ? { ...A, z0: A.z0, z1: A.z1 - 2.2 } : null;
      if (sb) {
        const pen = [c.s.tin, M.CORRUGATED],
          P = c.vol(x0 + 0.25, A.z0 + 0.25, x1 - 0.25, z1 - 2.6, top, H, {
            hex: pen[0],
            mat: pen[1],
            f: [[H, M.WIN_DOUBLE, pen[0], 2.4]],
          });
        void Rf;
        c.flat(A, top, { kind: 'plain', h: 0.95, hex: light(hex, 0.2) });
        c.shed(P, H - 0.0, 0.1, 'b', { hex: c.s.tin, wall: pen[0], wallMat: pen[1] });
        c.upper(P, 'f', 0.1, P.x1 - P.x0 - 0.1, top - 0.1, H, 'alu', 'pen');
        if (!lod) {
          const t = c.sub('ter');
          pots(mb, x0 + 0.4, x1 - 1, top, z1 - 0.75, t);
          K.laundryFrame(mb, x0 + 0.6, x1 - 0.6, z1 - 1.5, top, t);
        }
      } else {
        c.flat(A, H, { kind: ex, h: 0.95, hex: light(hex, 0.2) });
        if (lod < 3) {
          const q = c.sub('top'),
            hs = clamp(w * 0.5, 1.6, 2.6),
            hx = c.m > 0 ? x0 + 0.35 + hs / 2 : x1 - 0.35 - hs / 2;
          K.stairHouse(
            mb,
            hx,
            A.z0 + 1.9,
            H,
            { w: hs, d: 2.6, h: 2.35, hex: light(hex, 0.3), tank: house < 0.5 && hs > 2 },
            lod,
          );
          if (!lod) {
            if (w > 3.4) K.laundryFrame(mb, x0 + 0.6, x1 - 0.6, z1 - 1.7, H, q);
            pots(mb, x0 + 0.35, x1 - 0.5, H, z1 - 0.7, q);
            K.antenna(mb, c.m > 0 ? x1 - 0.6 : x0 + 0.6, A.z0 + 0.8, H, { kind: 'tv', h: 2.6 });
            K.acUnit(mb, c.m > 0 ? x1 - 1 : x0 + 1, H, A.z0 + 0.3, { foot: true });
          }
        }
      }
      if (lod < 2) {
        K.bladeSigns(
          mb,
          c.m > 0 ? x1 - 0.19 : x0 + 0.19,
          h1 + 0.35,
          Math.min(top - 0.4, h1 + 4.6),
          z1,
          { group: r.pick(['food', 'shop', 'clinic']), w: r.f(0.5, 0.68) },
          r,
          lod,
        );
      }
      c.walls(A, [0, h1, h1 + fh, h1 + 2 * fh].slice(0, sb ? n - 1 : n));
      c.yard(-c.X + 0.2, A.z0 - 0.1, c.X - 0.2, -c.Z + 0.12, A.z0 + c.Z);
      if (lod < 2)
        K.fence(
          mb,
          [
            [c.X - 0.08, A.z0 - 0.1],
            [c.X - 0.08, -c.Z + 0.08],
            [-c.X + 0.08, -c.Z + 0.08],
            [-c.X + 0.08, A.z0 - 0.1],
          ],
          0,
          { kind: 'block', h: 1.5 },
          lod,
        );
      void bay;
    },
  ),
  T(
    'roji',
    '路地小巷',
    { zones: Zs(0.8, 0.3, 0.05, { POOR: 0.1 }), w: [8.6, 18], d: [12, 24], floors: [1, 2], int: [0, 0.85] },
    (c) => {
      const { r, b, X, Z, mb, lod } = c,
        al = r.f(1.7, 2.3),
        sb = 0.9,
        z1 = c.open(0, sb, { w: al, front: 'setts', rear: r.pick(['setts', 'stone', 'concrete']) }),
        both = 2 * X > 10.8,
        off = both ? r.f(-0.1, 0.1) * X : c.m * (X - al / 2 - 0.25),
        L = [
          [-X + c.gap[0], off - al / 2, 'r'],
          [off + al / 2, X - c.gap[1], 'l'],
        ].filter((q) => q[1] - q[0] > 3),
        len = z1 + Z - (r.chance(0.7) ? 1.9 : 0.9),
        end = -Z + (z1 + Z - len);
      for (const [xa, xb, sd] of L) {
        const m = Math.max(2, Math.round(len / r.f(4.2, 5.6))),
          ld = len / m,
          w = xb - xa;
        for (let i = 0; i < m; i++) {
          const za = z1 - i * ld,
            n = b.floors > 1 ? (r.chance(0.8) ? 2 : 1) : r.chance(0.8) ? 1 : 2,
            h1 = r.f(2.7, 2.95),
            H = n > 1 ? h1 + r.f(2.1, 2.55) : h1 + 0.1,
            wall = K.vary(r, r.pick(PLASTER.concat([0xcfd6d2, 0xd3c0a8])), 0.04),
            wood = K.vary(r, r.pick(WOOD), 0.06),
            skin = r.pick([
              [wood, M.WOOD],
              [wall, M.PLASTER],
              [wall, M.PLASTER],
              [K.vary(r, r.pick(TIN)), M.CORRUGATED],
            ]),
            k = r.f(0.4, 0.54),
            tin = r.chance(0.3),
            t = r.weighted(...EVERYDAY),
            front = i === 0,
            shop = front && r.chance(0.6),
            kind = r.pick(['alu', 'rail', 'koshi', 'sq']);
          const st = {
              wood,
              lat: dark(wood, 0.08),
              wall2: wall,
              sash: r.pick([wood, 0xc3ccd4]),
              t: shop ? TR[t] : TR.house,
              shop,
              inner: w - 0.6,
              deep: 1.1,
              front: 0.4,
            },
            V = c.vol(xa, za - ld + (i < m - 1 ? 0.0 : 0), xb, za, 0, H, {
              hex: skin[0],
              mat: skin[1],
              no: lod === 0 ? sd + (i ? 'f' : '') : i ? 'f' : '',
              cut: front ? h1 : 0,
              f: front
                ? [[h1, shop ? M.SHOPFRONT : M.WOOD_LATTICE, wood, 2], ...(n > 1 ? [[H, M.WIN_DOUBLE, wall, 2]] : [])]
                : undefined,
              [sd]: [[h1, M.WOOD_LATTICE, wood, 1.8], ...(H > h1 + 0.3 ? [[H, M.WIN_DOUBLE, skin[0], 2]] : [])],
            });
          if (lod === 0) {
            K.onSide(mb, V, sd, (l) => {
              mb.use(...skin).box(0, h1, 0, l, H, 0, 'Z');
            });
            const I = fit(ld, [
              ['door', 1.4, 0.95],
              [r.pick(['lattice', 'board', 'plast', 'amado', 'bay']), ld * 0.5, 1.1],
              ['board', 1.2, 0.9, 1],
            ]).map((q) => ({ ...q, s: { ...st, t: TR.house, shop: 0 } }));
            c.row(V, sd, 0, ld, 2.2, h1, I);
            if (front) {
              const J = fit(
                w,
                shop
                  ? [
                      ['door', 1.3, 0.95],
                      [r.pick(TR[t].look), w * 0.6, 1.4],
                    ]
                  : [
                      ['lattice', w * 0.5, 1.1],
                      ['board', w * 0.4, 1, 1],
                    ],
              ).map((q) => ({ ...q, s: { ...st, front: 0.8 } }));
              c.row(V, 'f', 0, w, 2.2, h1, J);
              if (shop && TR[t].h.length)
                K.onSide(mb, V, 'f', () => mb.sign('h', TR[t].h[0], w / 2, 2.52, 0.06, Math.min(2.1, w * 0.5)));
            }
            const v = { ...st };
            const keep = c.s;
            c.s = { ...keep, ...v };
            if (n > 1) {
              c.upper(V, sd, 0.1, ld - 0.1, h1, H, kind === 'rail' ? 'alu' : kind, 'a' + i);
              if (front) c.upper(V, 'f', 0.1, w - 0.1, h1, H, kind, 'f');
            }
            c.s = keep;
          } else {
            r.pick([1]);
            r.next();
            if (front) r.next();
          }
          if (n > 1) {
            c.pent(V, sd, 0.05, ld - 0.05, h1, 0.45, 0.3, {
              hex: c.s.tin,
              mat: M.ROOF_METAL,
              th: 0.05,
              raft: false,
              top: false,
            });
            if (front) c.pent(V, 'f', 0.02, w - 0.02, h1, 0.75, 0.36, {});
          }
          const yr = c.gab(V, H, k, {
            axis: 'z',
            eo: n > 1 ? 0.3 : 0.4,
            vo: [i ? -0.02 : 0.4, i < m - 1 ? 0.0 : 0.25],
            hex: tin ? K.vary(r, r.pick(TIN)) : K.vary(r, r.pick(TILE.slice(0, 6))),
            mat: tin ? M.ROOF_METAL : M.ROOF_TILE,
            wall: skin,
          });
          if (!lod && i % 2 === 0) c.roofLife(V, H, yr, k, 'z', { deck: 0, mon: 0 });
        }
      }
      c.vols.sort((p, q) => q.y1 - p.y1);
      if (lod < 2)
        K.fence(
          mb,
          [
            [X - 0.08, end],
            [X - 0.08, -Z + 0.08],
            [-X + 0.08, -Z + 0.08],
            [-X + 0.08, end],
          ],
          0,
          { kind: 'block', h: 1.6 },
          lod,
        );
      if (!lod) {
        const t = c.sub('lane'),
          ed = off - (L[0]?.[2] === 'r' ? al / 2 : -al / 2);
        for (const [, , sd] of L) {
          const x = sd === 'r' ? off - al / 2 : off + al / 2,
            s = sd === 'r' ? 1 : -1;
          K.at(mb, x, 0, z1 - 0.5, (s * Math.PI) / 2, () => {
            for (let u = t.f(0.6, 1.6); u < len - 2.2; u += t.f(2.6, 4.2)) {
              const g = s > 0 ? u : -u - 1;
              if (t.chance(0.8)) pots(mb, g, g + t.f(0.6, 1.3), 0, 0.12, t, { d: 0.3 });
            }
          });
        }
        void ed;
        pump(mb, off + 0.35, 0, z1 - len * 0.55);
        if (z1 + Z - len > 1.5) inari(mb, off, 0, -Z + 1.0, 0);
        for (let i = 0; i < 2; i++)
          if (both) {
            let z = z1 - len * (0.3 + i * 0.4);
            for (let k = 0; k < 9 && c.acs?.some((a) => Math.abs(a - z) < 0.5); k++) z -= 0.14;
            /* washing beside the machines on the walls */ K.laundry(
              mb,
              off - al / 2 + 0.05,
              off + al / 2 - 0.05,
              4.4 + i * 0.3,
              z,
              t,
            );
          }
        mb.use(0x8f6a4a, M.WOOD);
        const zg = z1 + 0.25;
        for (const x of [off - al / 2 + 0.1, off + al / 2 - 0.1]) mb.cbox(x, 0, zg, 0.12, 2.9, 0.12, 'xXzZ');
        mb.box(off - al / 2 - 0.05, 2.9, zg - 0.07, off + al / 2 + 0.05, 3.02, zg + 0.07, 'xXyYzZ');
        K.lantern(mb, off, 2.88, zg, 0.2, { hex: 0xf4ecd8 });
        K.prop(mb, 'bicycle_parked', off - al * 0.28, 0, z1 - 2.4, 0.05, 1, 9);
      }
    },
  ),
  T(
    'hikeshi',
    '消防团小屋',
    { zones: Zs(0.06, 0.05, 0.02, { POOR: 0.02 }), w: [4.6, 10], d: [10, 22], floors: [2, 2], int: [0, 1] },
    (c) => {
      const { r, X, Z, mb, lod } = c,
        W = Math.min(2 * X - 0.4, 6.6),
        h1 = 3.4,
        H = h1 + 2.5,
        hex = K.vary(r, r.pick([0xf4f1ea, 0xe9d9c3, 0xd9e2e6]), 0.03),
        tw = r.f(10.5, 13),
        cx = c.m * (X - 0.2 - W / 2);
      c.wall = hex;
      c.side = [hex, M.PLASTER];
      const z1 = c.open(cx, 1.6, { w: Math.min(3, W - 1), front: 'concrete' }),
        D = Math.min(7, z1 + Z - 2.8),
        A = c.vol(cx - W / 2, z1 - D, cx + W / 2, z1, 0, H, {
          cut: h1,
          low: [0.9, 0xc9635a, M.TILE_SMALL],
          f: [
            [h1, M.SHUTTER, 0xd9583f, 3],
            [H, M.WIN_DOUBLE, hex, 2.2],
          ],
        }),
        it = fit(
          W,
          c.m > 0
            ? [
                ['shutter', 3, 2.4],
                ['door', 1.2, 0.95],
              ]
            : [
                ['door', 1.2, 0.95],
                ['shutter', 3, 2.4],
              ],
        );
      c.row(A, 'f', 0, W, 2.75, h1, it, { head: [hex, M.PLASTER] });
      const yr = c.gab(A, H, 0.42, { axis: 'z', eo: 0.35, vo: 0.4, hex: 0xb5614c, mat: M.ROOF_METAL });
      void yr;
      c.upper(A, 'f', 0.2, W - 0.2, h1, H, 'sq');
      if (!lod)
        K.onSide(mb, A, 'f', () => {
          mb.use(0xd9583f, M.PLAIN).box(0.2, h1 - 0.1, 0, W - 0.2, h1 + 0.12, 0.09, 'xXyYZ');
          mb.use(0xff6a4a, M.EMISSIVE, 160).sphere(W / 2, h1 + 0.42, 0.16, 0.14, 9, 6);
          mb.use(0xc9a24a, M.PLAIN);
          K.disc(mb, W / 2, H + 0.5, 0.03, 0.28, 16);
          mb.use(0xd9583f, M.PLAIN);
          K.disc(mb, W / 2, H + 0.5, 0.055, 0.16, 5);
        });
      const tx = -c.m * (X - 1.15) * (2 * X > W + 2.4 ? 1 : 0) + (2 * X > W + 2.4 ? 0 : cx),
        tz = 2 * X > W + 2.4 ? z1 - 1.6 : z1 - D - 1.3,
        s = 0.85,
        S = 0.42;
      c.vols.push({ x0: tx - 0.7, x1: tx + 0.7, z0: tz - 0.7, z1: tz + 0.7, y0: tw - 2.4, y1: tw, hex: 0xd9583f });
      if (lod < 3) {
        const P = (i, y) => {
          const q = lerp(s, S, y / tw),
            [a, e] = [
              [-1, -1],
              [1, -1],
              [1, 1],
              [-1, 1],
            ][i % 4];
          return [tx + a * q, y, tz + e * q];
        };
        mb.use(0xd9583f, M.PLAIN);
        for (let i = 0; i < 4; i++)
          K.beam(mb, P(i, lod > 1 ? -mb.lot.drop : 0), P(i, tw - 2.2), lod ? 0.14 : 0.09, lod ? 0.14 : 0.09, false);
        if (!lod)
          for (let j = 1; j < 6; j++)
            for (let i = 0; i < 4; i++) {
              const y = ((tw - 2.2) * j) / 6,
                y2 = ((tw - 2.2) * (j - 1)) / 6;
              K.beam(mb, P(i, y), P(i + 1, y), 0.05, 0.05, false);
              if ((i + j) % 2) K.beam(mb, P(i, y2 + 0.05), P(i + 1, y - 0.05), 0.035, 0.035, false);
            }
        mb.use(0x9fa8b2, M.METAL_PANEL).cbox(tx, tw - 2.2, tz, 1.5, 0.1, 1.5, 'xXyYzZ');
        const q = { x0: tx - 0.62, x1: tx + 0.62, z0: tz - 0.62, z1: tz + 0.62 };
        mb.use(0xd9583f, M.PLAIN);
        if (!lod) {
          K.railing(mb, K.outline(q), tw - 2.1, { kind: 'bars', h: 0.95, hex: 0xd9583f, closed: true });
          for (const a of [-0.6, 0.6])
            for (const e of [-0.6, 0.6])
              mb.use(0xd9583f, M.PLAIN).cbox(tx + a, tw - 2.1, tz + e, 0.07, 2.0, 0.07, 'xXzZ');
          mb.use(0xc9a24a, M.PLAIN).cyl(tx, tw - 0.75, tz, 0.17, 0.32, 9, { r1: 0.1, capBottom: true });
          K.at(mb, tx, 0, tz - 0.62, Math.PI, () => K.ladder(mb, 0, 0.2, tw - 2.2, 0.12, { hex: 0xd9583f }));
          for (let i = 0; i < 3; i++)
            mb.use(0xf0ece2, M.PLAIN).box(
              tx - 0.3 + i * 0.28,
              1.6,
              tz - 0.14,
              tx - 0.2 + i * 0.28,
              tw - 2.25,
              tz - 0.08,
              'xXzZ',
            );
        }
        mb.use(0xb5614c, M.ROOF_METAL).cyl(tx, tw - 0.1, tz, 1.15, 0.75, 4, {
          r1: 0.05,
          a0: Math.PI / 4,
          a1: Math.PI / 4 + Math.PI * 2,
          capBottom: !lod,
        });
      } else if (lod === 2) mb.use(0xd9583f, M.PLAIN).cbox(tx, -c.b.drop, tz, 0.9, tw + c.b.drop, 0.9);
      c.walls(A, [0, h1]);
      if (!lod) {
        K.prop(mb, 'hydrant_sign', cx - c.m * (W / 2 - 0.2), 0, Z - 0.35);
        K.prop(mb, 'hydrant', cx - c.m * (W / 2 - 0.75), 0, Z - 0.45);
        const u = c.m > 0 ? it.length && it[it.length - 1].b : it.length && it[0].a;
        if (c.m > 0 ? W - u > 0.75 : u > 0.75) rainBarrel(mb, c.m > 0 ? A.x1 - 0.4 : A.x0 + 0.4, 0, z1 + 0.4);
        else if (Z - z1 > 0.8 && A.x0 + X > 0.85) rainBarrel(mb, A.x0 - 0.45, 0, z1 - 0.5); /* never before the door */
      }
      if (lod < 2)
        K.fence(
          mb,
          [
            [X - 0.05, X - A.x1 > 0.7 ? z1 - 0.5 : A.z0 - 0.1],
            [X - 0.05, -Z + 0.05],
            [-X + 0.05, -Z + 0.05],
            [-X + 0.05, A.x0 + X > 0.7 ? z1 - 0.5 : A.z0 - 0.1],
          ],
          0,
          { kind: 'mesh', h: 1.8 },
          lod,
        );
    },
  ),
];
archetypes.forEach(fitHouse); // far boxes and the colours of the simpler levels follow the mesh
