// DANCHI: public housing estates (団地). Lots 45..110 x 22..36 m for slabs, 28..42 m square for point blocks.
//
// Types: walk-up slab with staircase entrances | rows of slabs with their numbered gables to the street | long gallery slab | twin corridor slab with an open light well |
// renovated colourful slab with lift towers | stepped terraces | staggered slab | courtyard block | star house | point block | little box houses | shop row with flats | community centre | water tower park.
//
// How it is built: `style` draws colours and habits of the estate from int (worn and patched at 0.1, freshly painted at 0.9), a plan function decides the massing (shared by build and far),
// `slab` draws any slab in its own frame (entrance side +z, balconies -z, gables with the block number), a yard planner fills the rest of the lot with paths, lawns, trees, playgrounds, bikes and cars.
// Parts take their random numbers from streams of their own (S.r(tag)), so every lod sees the same decisions.
import { lotLife } from './houses_walls.js';
import { fitHouse } from './farhouse.js';
import { M, FAR } from '../../core/matids.js';
import { LAYER } from '../../core/constants.js';
import { Rng, hashN, hashStr } from '../../core/rng.js';
import { mixHex } from '../../core/plantkit.js';
import * as K from '../../core/buildkit.js';
export const family = 'danchi';

const TAU = Math.PI * 2,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t;
const OLD = [0xf0e8d8, 0xe9e3d6, 0xe0e4e2, 0xecdcc4, 0xe6e0cc, 0xdce1de, 0xf0dcc8, 0xd9e0e6],
  NEW = [0xf5f1e8, 0xf3e6d2, 0xe6ecf0, 0xe0eae4, 0xf5ddc8, 0xeceff0, 0xf6e9c9, 0xdbe6f0, 0xf4e0dc];
const ACCENT = [0x5fa8a0, 0xd98b66, 0x7fb2e0, 0xe8be5a, 0xe58f7a, 0x8cbf7a, 0x5f7fb0, 0xc8705a, 0xb58fc0, 0x6fb0c8],
  DOORS = [0x6f9a94, 0x6f8aa6, 0xb5745c, 0x8fae84, 0xc9b48a, 0x7f93b4];
const SHADE = 0x9fadbf,
  CONC = 0xcfd5d8,
  LAMP = 0xfff0cc,
  STEEL = 0x8b99a8;

/** Colours and habits of one estate. The first draws are wall and roof colour, as far() needs them. */
function style(b, rng) {
  const worn = clamp(0.92 - b.int * 1.35 + rng.f(-0.1, 0.1), 0, 1),
    fresh = b.int > 0.48;
  const wall = mixHex(K.vary(rng, rng.pick(fresh ? NEW : OLD), 0.035), 0xb3aca0, worn * 0.26),
    roof = K.vary(
      rng,
      rng.pick(worn > 0.5 ? [0xb5bcbf, 0xaeb8b4, 0xc0c4c2] : [0xc3ccd2, 0x9dbfa2, 0xa9c4d8, 0xd3d8d8]),
      0.04,
    );
  const acc = rng.pick(ACCENT),
    acc2 = rng.pick(ACCENT.filter((c) => c !== acc)),
    seed = rng.uint(),
    rail = rng.weighted(
      ['wall', 'panel', 'bars', 'half', 'glass'],
      fresh ? [4, 4, 2, 2, b.int > 0.7 ? 2.5 : 0.4] : [4, 2, 4, 2, 0],
    );
  return {
    worn,
    fresh,
    wall,
    roof,
    acc,
    acc2,
    seed,
    rail,
    r: (tag) => new Rng(hashN(seed, hashStr(String(tag)))),
    mat: worn > 0.52 ? M.WALL_STAIN : rng.pick([M.PLASTER, M.PLASTER, M.CONCRETE]),
    wall2: mixHex(wall, rng.pick([acc, 0xffffff, 0xb98a6a, 0x8fa6ba]), rng.f(0.12, 0.3)),
    base: mixHex(wall, 0x8f9aa6, 0.42),
    railHex:
      rail === 'bars'
        ? rng.pick([0x7d8b9c, 0x6f8f98, 0x8a7566, 0xe9ecec])
        : rail === 'panel'
          ? mixHex(rng.pick([acc, 0xdfe5e6, 0xb9cdd6, 0xd8cdb4]), 0xb3aca0, worn * 0.3)
          : mixHex(wall, rng.pick([0xffffff, 0xffffff, acc]), 0.35),
    door: rng.pick(DOORS),
    frame: rng.pick(fresh ? [0xf4f4f0, 0x7d6e60, 0x55657e] : [0xf4f4f0, 0xc3ccd4, 0xc3ccd4]),
    win: rng.pick([M.WIN_DOUBLE, M.WIN_DOUBLE, M.WIN_PUNCHED]),
    bay: rng.pick(fresh ? ['open', 'glass', 'window', 'open'] : ['open', 'open', 'window']),
    roofKind: rng.weighted(['slab', 'plain', 'rail', 'gable'], [4, 3, 2, fresh ? 1.6 : 0.5]),
    gable: rng.weighted(
      ['plain', 'stripe', 'low', 'full', 'stripes', 'disc'],
      fresh ? [1, 2, 1.2, 1.5, 1.5, 1.5] : [4, 1, 1, 0.3, 0.6, 0.3],
    ),
    num: rng.i(1, 46),
    numHex: rng.pick([0x4a5f86, 0x5a6a78, 0x7a5648, mixHex(acc, 0x3a4660, 0.45)]),
    tree: rng.pick(TREES),
    life: rng.f(0.35, 0.8),
  };
}
const TREES = [
  ['tree_zelkova', 'tree_sakura', 'tree_round_s'],
  ['tree_sakura', 'tree_sakura', 'tree_camphor'],
  ['tree_ginkgo', 'tree_zelkova', 'tree_round_s'],
  ['tree_camphor', 'tree_zelkova', 'tree_pine'],
  ['tree_cedar', 'tree_sakura', 'tree_zelkova'],
];
const CROWN = {
  tree_zelkova: 5.4,
  tree_ginkgo: 3.1,
  tree_sakura: 4.8,
  tree_camphor: 6.9,
  tree_round_s: 1.8,
  tree_pine: 3.4,
  tree_cedar: 2.9,
};

// ================================================================================================ block numbers
/** Flat ribbon of width w along points [x,y] in the plane z, facing +z, mitred corners. */
function ribbon(mb, p, w, z, closed = false) {
  const n = p.length,
    N = closed ? n : n - 1,
    D = [];
  for (let i = 0; i < N; i++) {
    const a = p[i],
      b = p[(i + 1) % n],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    D.push([(b[0] - a[0]) / l, (b[1] - a[1]) / l]);
  }
  const L = [],
    R = [];
  for (let i = 0; i < n; i++) {
    const a = D[closed ? (i + N - 1) % N : Math.max(0, i - 1)],
      b = D[Math.min(i, N - 1)],
      x = -a[1] - b[1],
      y = a[0] + b[0],
      q = x * x + y * y,
      k = w / Math.max(q, 0.8);
    L.push([p[i][0] + x * k, p[i][1] + y * k, z]);
    R.push([p[i][0] - x * k, p[i][1] - y * k, z]);
  }
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % n;
    mb.quad(R[i], R[j], L[j], L[i]);
  }
}
const arc = (x, y, rx, ry, a0, a1, n) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
      return [x + Math.cos(a) * rx, y + Math.sin(a) * ry];
    }),
  ring = (x, y, rx, ry, n) => arc(x, y, rx, ry, 0, 360, n).slice(0, n);
/** Strokes of a digit in a box 0.6 wide and 1 high: [points, closed]. c = 1 fine, 0 coarse. */
const glyph = (d, c) => {
  const s = c ? 12 : 6,
    h = s / 2 + 1;
  switch (d) {
    case '0':
      return [[ring(0.3, 0.5, 0.22, 0.42, s + 2), 1]];
    case '1':
      return [
        [
          [
            [0.1, 0.74],
            [0.34, 0.92],
            [0.34, 0],
          ],
          0,
        ],
      ];
    case '2':
      return [[[...arc(0.3, 0.69, 0.22, 0.23, 165, -35, h), [0.09, 0.08], [0.55, 0.08]], 0]];
    case '3':
      return [
        [arc(0.28, 0.715, 0.2, 0.205, 150, -90, h), 0],
        [arc(0.28, 0.295, 0.23, 0.215, 90, -150, h), 0],
      ];
    case '4':
      return [
        [
          [
            [0.38, 0.95],
            [0.08, 0.27],
            [0.6, 0.27],
          ],
          0,
        ],
        [
          [
            [0.42, 0],
            [0.42, 0.62],
          ],
          0,
        ],
      ];
    case '5':
      return [[[[0.5, 0.92], [0.15, 0.92], [0.12, 0.52], ...arc(0.29, 0.31, 0.22, 0.23, 105, -145, h)], 0]];
    case '6':
      return [
        [
          [
            [0.45, 0.94],
            [0.25, 0.8],
            [0.12, 0.56],
            [0.08, 0.32],
          ],
          0,
        ],
        [ring(0.3, 0.29, 0.22, 0.21, s), 1],
      ];
    case '7':
      return [
        [
          [
            [0.06, 0.92],
            [0.52, 0.92],
            [0.24, 0],
          ],
          0,
        ],
      ];
    case '8':
      return [
        [ring(0.3, 0.71, 0.18, 0.2, s), 1],
        [ring(0.3, 0.29, 0.22, 0.21, s), 1],
      ];
    case '9':
      return glyph('6', c).map(([p, q]) => [p.map(([x, y]) => [0.6 - x, 1 - y]), q]);
    default:
      return [
        [
          [
            [0.12, 0.45],
            [0.48, 0.45],
          ],
          0,
        ],
      ];
  }
};
/** Number painted on a wall (wall frame), centre x, lower edge y, height h. */
function number(mb, text, x, y, z, h, hex, lod) {
  const s = String(text),
    w = h * 0.74;
  mb.use(hex, M.PLAIN);
  [...s].forEach((c, i) => {
    const X = x + (i - s.length / 2) * w + h * 0.07;
    for (const [p, cl] of glyph(c, lod ? 0 : 1))
      ribbon(
        mb,
        p.map(([a, b]) => [X + a * h, y + b * h]),
        h * 0.15,
        z,
        !!cl,
      );
  });
}

// ================================================================================================ slabs with railings: balconies and access galleries (wall frame)
/** Railing on a path. P(e) = the path moved inwards by e, y = floor. fine: real bars, otherwise a few rails. */
function rail(mb, P, y, kind, hex, fine, h = 1.1) {
  if (kind === 'wall') {
    mb.use(hex, M.PLASTER);
    K.strip(mb, P(0.06), 0.12, y - 0.2, y + h, { bottom: true });
    return;
  }
  if (kind === 'half') {
    mb.use(hex, M.PLASTER);
    K.strip(mb, P(0.06), 0.12, y - 0.2, y + h * 0.58, { bottom: true });
    mb.use(STEEL, M.PLAIN);
    K.strip(mb, P(0.06), 0.05, y + h - 0.06, y + h);
    if (fine) K.strip(mb, P(0.06), 0.035, y + h * 0.76, y + h * 0.76 + 0.035);
    return;
  }
  if (kind === 'panel' || kind === 'glass') {
    mb.use(mixHex(hex, 0xffffff, 0.3), M.PLAIN);
    K.strip(mb, P(0.06), 0.07, y + h - 0.05, y + h, { bottom: fine });
    mb.use(kind === 'glass' ? mixHex(hex, 0xb5dcf0, 0.75) : hex, kind === 'glass' ? M.GLASS : M.METAL_PANEL);
    K.sheet(mb, P(0.06), y + (fine ? 0.1 : 0.02), y + h - 0.06);
    return;
  }
  mb.use(hex, M.PLAIN);
  K.strip(mb, P(0.06), 0.06, y + h - 0.05, y + h, { bottom: fine });
  if (!fine) {
    for (const k of [0.12, 0.4, 0.68]) K.strip(mb, P(0.06), 0.03, y + h * k, y + h * k + 0.07);
    return;
  }
  K.strip(mb, P(0.06), 0.03, y + 0.08, y + 0.12);
  const p = P(0.06);
  for (let i = 1; i < p.length; i++)
    K.onWall(mb, ...p[i - 1], ...p[i], (L) => {
      const n = Math.max(2, Math.round(L / 0.22));
      for (let j = 1; j < n; j++) mb.box((L * j) / n - 0.014, y + 0.12, 0, (L * j) / n + 0.014, y + h - 0.05, 0, 'Z');
    });
}
const uPath = (x0, x1, dep) => (e) => [
  [x0 + e, 0],
  [x0 + e, dep - e],
  [x1 - e, dep - e],
  [x1 - e, 0],
];
/** Floor slab plus railing between x0 and x1. */
function deck(mb, x0, x1, dep, y, kind, hex, fine) {
  const solid = kind === 'wall' || kind === 'half',
    e = solid ? 0.12 : 0;
  mb.use(0xe0e4e4, M.CONCRETE).box(x0 + e, y - 0.16, 0, x1 - e, y, dep - e, solid ? 'yY' : 'xXyYZ');
  rail(mb, uPath(x0, x1, dep), y, kind, hex, fine);
}
/** Futon or blanket hung over a solid railing. */
const FUTON = [0xf7f4ee, 0xf2b8c4, 0x9cc7ea, 0xf3dc8e, 0xa8d0b0, 0xe89a80, 0xb9b0dc];
function futon(mb, x, y, dep, w, hex) {
  mb.use(hex, M.PLAIN).box(x, y + 0.42, dep - 0.16, x + w, y + 1.17, dep + 0.06, 'xXYZz');
}
/** Glass door or window seen behind a balcony: frame and pane, 4 triangles. */
function opening(mb, x, y, w, h, frame) {
  mb.use(frame, M.PLAIN).box(x - w / 2, y, 0.03, x + w / 2, y + h, 0.03, 'Z');
  K.pane(mb, x - w / 2 + 0.07, y + 0.07, x + w / 2 - 0.07, y + h - 0.07, 0.06);
  if (w > 0.9) mb.use(frame, M.PLAIN).box(x - 0.03, y + 0.07, 0.085, x + 0.03, y + h - 0.07, 0.085, 'Z');
}

/**
 * Runs draw() with a facade seed near the building's own one whose shader variant keeps the parapet colour it is given
 * (hb.y of facades.glsl.js) and has bars or a solid parapet as asked: lod 1 and 2 then show the balconies of lod 0.
 */
function variant(mb, id, bars, draw) {
  const own = mb.seed,
    fr = (v) => v - Math.floor(v),
    ok = (s) => {
      const x = s * 1.37 + id,
        y = s + 0.5,
        q = [fr(x * 0.1031), fr(y * 0.103), fr(x * 0.0973), fr(y * 0.1099)],
        d = q[0] * (q[3] + 33.33) + q[1] * (q[2] + 33.33) + q[2] * (q[0] + 33.33) + q[3] * (q[1] + 33.33),
        [a, b, c, e] = q.map((v) => v + d),
        hx = fr((a + b) * e),
        hy = fr((a + c) * b);
      return hy > 0.04 && hy < 0.51 && (bars ? hx > 0.04 && hx < 0.38 : hx > 0.46 && hx < 0.96);
    };
  let s = own;
  for (let i = 0; i < 256 && !ok(s); i++) s = (s + 1) & 255;
  mb.setSeed(s);
  draw();
  mb.setSeed(own);
}
/** Barred kitchen or staircase window, 16 triangles. */
function barred(mb, x, y, w, h, frame) {
  opening(mb, x, y, w, h, frame);
  mb.use(0xe9ecec, M.PLAIN);
  for (let i = 0; i < 6; i++) {
    const a = x - w / 2 + 0.06 + ((w - 0.12) * i) / 5;
    mb.box(a - 0.014, y + 0.04, 0.14, a + 0.014, y + h - 0.04, 0.14, 'Z');
  }
  for (const k of [0.1, h - 0.14]) mb.box(x - w / 2 - 0.02, y + k, 0, x + w / 2 + 0.02, y + k + 0.04, 0.165, 'yYZ');
}
/** Air conditioner seen from some distance: case, grille, fan. */
function unit(mb, x, y, z) {
  mb.use(0xe9ecec, M.PLAIN).box(x - 0.39, y + 0.05, z, x + 0.39, y + 0.61, z + 0.29, 'xXyYZ');
  mb.use(0x8b99a8, M.PLAIN);
  K.disc(mb, x - 0.1, y + 0.33, z + 0.315, 0.2, 8);
}
/** Rain pipe: three faces and a shoe. */
function pipe(mb, x, y0, y1, hex) {
  mb.use(hex, M.PLAIN)
    .box(x - 0.05, y0 + 0.14, 0.05, x + 0.05, y1, 0.15, 'xXZ')
    .box(x - 0.055, y0 + 0.04, 0.05, x + 0.055, y0 + 0.14, 0.34, 'xXYZ');
}

/**
 * Balcony side of a slab: V.n pairs of flats, two flats each. Colours of the railings come from V.paint(floor, column) when given (scheme 'floor' or 'col', so that the far levels need few pieces).
 * On lod 1 and 2 the wall moves to the front edge of the balconies and the pattern draws them.
 */
function balcSide(mb, L, y0, V, S, lod, tag, o = {}) {
  const { fl, fh, base } = V,
    dep = V.depB,
    Y = y0 + base,
    H = Y + fl * fh,
    n = o.n ?? V.n,
    u = L / n,
    r = S.r('balc' + tag),
    kind = V.rail ?? S.rail,
    col = (f, c) => (V.paint ? V.paint(f, c) : (V.railHex ?? S.railHex)),
    join = V.join ?? r.chance(0.4),
    bot = lod === 2 ? V.bot : y0;
  if (lod) {
    const e = 0.1,
      id = kind === 'glass' ? M.BALCONY_GLASS : M.BALCONY_RAIL,
      wd = Math.max(2.6, u / Math.max(2, Math.round(u / 3.4)));
    mb.use(S.wall, S.mat).box(e, bot, 0, L - e, H, dep, lod === 2 && !V.poly ? 'xX' : 'xXY');
    mb.use(S.base, M.CONCRETE).box(e, bot, dep, L - e, Y, dep, 'Z');
    const bars = kind === 'bars',
      hex = (f, c) => mixHex(col(f, c), S.wall, bars ? 0.5 : 0.08);
    variant(mb, id, bars, () => {
      if (V.scheme === 'floor')
        for (let f = 0; f < fl; f++)
          mb.facade(e, dep, L - e, dep, Y + f * fh, Y + (f + 1) * fh, id, wd, fh, hex(f, 0), f);
      else if (V.scheme === 'col')
        for (let c = 0; c < n; c++)
          mb.facade(Math.max(e, c * u), dep, Math.min(L - e, (c + 1) * u), dep, Y, H, id, wd, fh, hex(0, c));
      else mb.facade(e, dep, L - e, dep, Y, H, id, wd, fh, hex(0, 0));
    });
    return;
  }
  mb.use(S.base, M.CONCRETE).box(0, y0, 0, L, Y, 0, 'Z');
  mb.use(S.wall, S.mat).box(0, Y, 0, L, H, 0, 'Z');
  const g = join ? 0 : 0.28,
    hot = r.pick([0x8fc6a8, 0xe5a07a, 0x9cc7ea, 0xf2d9a0]);
  for (let f = 0; f < fl; f++) {
    const y = Y + f * fh,
      fine = f < (V.eco ? 1 : 2),
      open = f === 0 && base < 0.5 && V.garden;
    const runs =
      join && V.scheme !== 'col'
        ? [[0.1, L - 0.1, 0]]
        : Array.from({ length: n }, (_, c) => [
            c ? c * u + (join ? 0.03 : g) : 0.1,
            c < n - 1 ? (c + 1) * u - (join ? 0.03 : g) : L - 0.1,
            c,
          ]);
    if (!open) for (const [a, b, c] of runs) deck(mb, a, b, dep, y, kind, col(f, c), fine);
    for (let i = 0; i < 2 * n; i++) {
      const a = (i * u) / 2 + 0.47,
        b = ((i + 1) * u) / 2 - 0.47,
        w = b - a,
        k = [r.next(), r.next(), r.next(), r.next(), r.next(), r.next()],
        m = i % 2 ? 1 : -1,
        big = Math.min(2.5, w * 0.5),
        sm = Math.min(1.6, w * 0.28),
        cb = m < 0 ? a + big / 2 : b - big / 2,
        cs = m < 0 ? a + big + 0.6 + sm / 2 : b - big - 0.6 - sm / 2;
      if (i < 2 * n - 1 && (join || !(i % 2)))
        mb.use(0xe6e9e9, M.PLAIN).box(
          ((i + 1) * u) / 2 - 0.02,
          y,
          0,
          ((i + 1) * u) / 2 + 0.02,
          y + 1.85,
          dep - 0.2,
          'xXZ',
        );
      if (fine) K.windowGeo(mb, cb, y + 0.04, 0, big, Math.min(2.05, fh - 0.5), { sill: false, hex: S.frame });
      else opening(mb, cb, y + 0.05, big, Math.min(2.05, fh - 0.5), S.frame);
      if (w > 4) opening(mb, cs, y + 0.85, sm, 1.2, S.frame);
      if (f < (V.eco ? 4 : 6) && k[0] < S.life) unit(mb, m < 0 ? a + big + 0.42 : b - big - 0.42, y, 0.1);
      if (k[1] < S.life * 0.55 && (kind === 'wall' || kind === 'panel') && !open && (f < 6 || i % 2)) {
        futon(mb, lerp(a, b - 1.4, k[2]), y, dep, 1.3, FUTON[Math.floor(k[3] * 7)]);
        if (k[3] < 0.5 && w > 4.5)
          futon(mb, lerp(a, b - 1.4, (k[2] + 0.5) % 1), y, dep, 1.2, FUTON[Math.floor(k[4] * 7)]);
      } else if (k[1] < S.life && f < (V.eco ? 4 : 5))
        K.laundry(
          mb,
          a + 0.1,
          Math.min(b - 0.1, a + 2.4 + k[2]),
          y + Math.min(1.95, fh - 0.55),
          dep - 0.35,
          new Rng(Math.floor(k[4] * 1e9)),
        );
      if (k[5] < 0.09 && f && f < 7)
        K.awning(mb, a - 0.06, b + 0.06, y + fh - 0.28, 0, {
          depth: dep * 0.9,
          drop: 0.4,
          hex: hot,
          stripes: k[2] < 0.5,
          valance: 0.14,
          rods: false,
        });
    }
  }
  if (V.cover) mb.use(0xdfe3e4, M.CONCRETE).box(0.08, H - 0.2, 0, L - 0.08, H - 0.03, dep + 0.06, 'xXyYZ');
  for (let c = 1; c < n && !join; c++) pipe(mb, c * u, y0, H - 0.25, mixHex(S.wall, STEEL, 0.4));
}

// ================================================================================================ staircase bays and lifts (wall frame)
/** One staircase bay with entrance, centre cx. kind 'open' (piers and half landings) | 'glass' | 'window' (flush) | 'lift' (open, with a lift tower in front, reached over bridges). Replaces the wall behind it. */
function stairBay(mb, cx, y0, V, S, kind, i, lod, tag, o = {}) {
  const { fl, fh, base } = V,
    sw = o.sw ?? 2.5,
    a = cx - sw / 2,
    b = cx + sw / 2,
    t = 0.18,
    dp = o.dp ?? BAYD[kind],
    H = y0 + base + fl * fh,
    top = H + (kind === 'window' ? 0 : 0.65),
    r = S.r(`bay${tag}${i}`),
    c = V.bayHex ?? S.wall2,
    half = (k) => y0 + base + (k + 0.5) * fh;
  if (lod === 2) return;
  const glass = kind === 'glass';
  if (kind === 'window') {
    mb.use(c, S.mat).box(a, y0, 0, b, H, 0, 'Z');
    if (lod) return;
    for (let k = 0; k < fl - 1; k++) (k < 2 ? barred : opening)(mb, cx, half(k) + 0.95, 1.3, 0.85, S.frame);
    K.door(mb, cx, y0 + 0.1, 0, 1.5, 2.05, { kind: 'double', hex: S.door });
    mb.use(0xd3d8d8, M.CONCRETE).box(a + 0.1, y0, 0, b - 0.1, y0 + 0.1, 1.2, 'xXYZ');
    mb.use(S.acc, M.PLAIN).box(a - 0.25, y0 + 2.5, 0, b + 0.25, y0 + 2.66, 1.35, 'xXyYZ');
    mb.use(STEEL, M.PLAIN);
    for (const x of [a + 0.05, b - 0.05]) mb.cyl(x, y0 + 0.02, 1.2, 0.05, 2.48, 6, { cap: false });
    mb.use(LAMP, M.EMISSIVE, 120).box(cx - 0.35, y0 + 2.47, 0.6, cx + 0.35, y0 + 2.47, 0.75, 'y');
    return;
  }
  const cap = () => {
    mb.use(0xdfe3e4, M.CONCRETE).box(a - t - 0.1, top, -0.05, b + t + 0.1, top + 0.16, dp + 0.12, 'xXyYZz');
    mb.use(c, S.mat).box(a - t, H, 0, b + t, top, 0, 'z');
  };
  if (lod) {
    mb.use(c, S.mat).box(a - t, y0, 0, b + t, top, dp, 'xXY');
    const y = half(0) - 0.2;
    mb.use(kind === 'glass' ? c : SHADE, S.mat).box(a - t, y0, dp, b + t, y, dp, 'Z');
    mb.use(c, S.mat).box(a - t, H, 0, b + t, top, 0, 'z');
    mb.facade(
      a - t,
      dp,
      b + t,
      dp,
      y,
      top,
      glass ? M.CURTAIN_GRID : M.PARKING_DECK,
      sw + 2 * t,
      fh,
      glass ? mixHex(c, 0xb5d8f2, 0.6) : c,
    );
    if (kind === 'lift') lift(mb, cx, dp, y0, top, half, V, S, lod);
    return;
  }
  mb.use(c, S.mat)
    .box(a - t, y0, 0, a, top, dp, 'xXZ')
    .box(b, y0, 0, b + t, top, dp, 'xXZ');
  cap();
  if (!o.plain) mb.use(mixHex(c, SHADE, 0.55), M.PLASTER).box(a, y0, 0, b, H, 0, 'Z');
  const door = half(0) - 0.18,
    z1 = dp - 0.05,
    z0 = z1 - 0.12;
  if (glass) {
    mb.facade(a, z1, b, z1, door + 0.3, top - 0.3, M.CURTAIN_GRID, sw / 2, fh, mixHex(S.acc, 0xc9e4f4, 0.7));
    mb.use(c, S.mat).box(a, top - 0.3, z1, b, top, z1, 'Z');
    for (let k = 1; k < fl; k++)
      mb.use(mixHex(S.acc, 0xffffff, 0.2), M.PLAIN).box(
        a,
        y0 + base + k * fh,
        z1,
        b,
        y0 + base + k * fh + 0.16,
        z1 + 0.05,
        'yYZ',
      );
    mb.use(S.acc, M.PLAIN).box(a, door, z0, b, door + 0.3, z1, 'yZ');
    K.sash(mb, a, y0 + 0.02, b, door, z1 - 0.06, { t: 0.08, nx: 2, hex: STEEL });
  } else {
    for (let k = 0; k < fl - 1; k++) {
      const y = half(k);
      mb.use(k || !S.fresh ? c : S.acc, S.mat).box(a, y - 0.18, z0, b, y + 1.02, z1, 'yYzZ');
      mb.use(0xd3d8d8, M.CONCRETE).box(a, y - 0.18, 0, b, y, z0, 'yY');
      mb.use(LAMP, M.EMISSIVE, 90).box(cx - 0.3, y - 0.25, 0.25, cx + 0.3, y - 0.18, 0.4, 'xXyZ');
      mb.use(0xe3e6e6, M.CONCRETE).quad(
        [a, y - fh / 2 - 0.12, 0.2],
        [b, y - 0.3, 0.2],
        [b, y - 0.08, 0.2],
        [a, y - fh / 2 + 0.1, 0.2],
      );
    }
    const hi = Math.min(top - 0.75, half(fl - 2) + fh - 0.1),
      mid = (hi + top) / 2;
    mb.use(c, S.mat).box(a, hi, z0, b, top, z1, 'yzZ');
    if (top - hi > 1.5) {
      mb.use(mixHex(c, SHADE, 0.75), M.PLAIN);
      for (let q = 0; q < 4; q++)
        mb.box(
          cx + (q - 1.5) * 0.46 - 0.13,
          mid - 0.3,
          z1 + 0.025,
          cx + (q - 1.5) * 0.46 + 0.13,
          mid + 0.3,
          z1 + 0.025,
          'Z',
        );
    }
    if (base > 0.5)
      K.straightStair(mb, cx + sw * 0.25, dp - 0.25, y0, y0 + base, {
        w: sw * 0.5 - 0.06,
        tread: Math.min(0.2, (dp - 0.3) / 5),
        rail: false,
        back: false,
      });
    K.mailboxes(mb, a + 0.62, y0 + 0.75, 0, Math.min(fl * 2, 8), { cols: 3, hex: S.fresh ? 0xd9dee2 : 0xb9c4bc });
  }
  if (kind === 'lift') lift(mb, cx, dp, y0, top, half, V, S, 0);
  else {
    mb.use(S.fresh ? S.acc : 0xdde1e2, M.CONCRETE).box(
      a - 0.4,
      door - 0.02,
      dp,
      b + 0.4,
      door + 0.14,
      dp + 1.15,
      'xXyYZ',
    );
    mb.use(LAMP, M.EMISSIVE, 120).box(cx - 0.4, door - 0.05, dp + 0.5, cx + 0.4, door - 0.05, dp + 0.62, 'y');
  }
  if (!o.plain && kind === 'open') {
    const y = half(0) + 0.3;
    mb.use(0xf6f4ec, M.PLAIN).box(cx - 0.55, y - 0.05, z1, cx + 0.55, y + 0.6, z1 + 0.04, 'xXyYZ');
    number(mb, i + 1, cx, y + 0.03, z1 + 0.065, 0.48, S.numHex, 0);
  }
}
const BAYD = { open: 1.15, glass: 1.0, window: 0, lift: 1.15 },
  bayReach = (k) => ({ open: 2.4, glass: 2.3, window: 1.5, lift: 4.9 })[k];
/** Lift tower added in front of a staircase: glazed shaft, bridges to the half landings. */
function lift(mb, cx, dp, y0, top, half, V, S, lod) {
  const x0 = cx - 1.05,
    x1 = cx + 1.05,
    z0 = dp + 1.35,
    z1 = z0 + 2,
    T = top + 1.1,
    c = mixHex(S.acc, 0xffffff, 0.1),
    f = 'xXZz',
    g = 0.28;
  mb.use(c, M.METAL_PANEL);
  if (lod) {
    mb.box(x0, y0, z0, x1, T, z1, 'xXzY');
    mb.facade(x0, z1, x1, z1, y0, T, M.CURTAIN_GRID, 2.1, V.fh, 0xc9e4f4);
    for (let k = 0; k < V.fl - 1; k++)
      mb.use(CONC, M.CONCRETE).box(x0 + 0.2, half(k) - 0.18, dp, x1 - 0.2, half(k) + 1, z0, 'xX');
    return;
  }
  for (const [a, b] of [
    [x0, x0 + g],
    [x1 - g, x1],
  ])
    mb.box(a, y0, z0, b, T, z0 + g, f).box(a, y0, z1 - g, b, T, z1, f);
  K.at(mb, 0, 0, 0, 0, () => {
    const q = { x0: x0 + 0.06, x1: x1 - 0.06, z0: z0 + 0.06, z1: z1 - 0.06 },
      y = y0 + 2.5;
    K.onSide(mb, q, 'f', (L) => mb.facade(g, 0, L - g, 0, y, T, M.CURTAIN_GRID, L, V.fh, 0xc9e4f4));
    for (const s of 'rl')
      K.onSide(mb, q, s, (L) => mb.facade(g, 0, L - g, 0, y0, T, M.CURTAIN_GRID, L, V.fh, 0xc9e4f4));
  });
  mb.use(c, M.METAL_PANEL)
    .box(x0 - 0.12, T, z0 - 0.12, x1 + 0.12, T + 0.2, z1 + 0.12, 'xXyYZz')
    .box(x0 + g, y0 + 2.2, z1 - 0.2, x1 - g, y0 + 2.5, z1 - 0.03, 'yYZ');
  K.sash(mb, x0 + g, y0, x1 - g, y0 + 2.2, z1 - 0.12, { nx: 2, hex: STEEL });
  mb.use(mixHex(c, SHADE, 0.4), M.METAL_PANEL).box(x0 + g, y0, z0 + 0.05, x1 - g, T, z0 + 0.05, 'z');
  mb.use(0xf6f4ec, M.PLAIN).box(x0 - 0.4, y0 + 2.45, z1, x1 + 0.4, y0 + 2.58, z1 + 1, 'xXyYZ');
  for (let k = 0; k < V.fl - 1; k++) {
    const y = half(k);
    mb.use(CONC, M.CONCRETE).box(x0 + 0.2, y - 0.17, dp, x1 - 0.2, y - 0.01, z0, 'xXyY');
    mb.use(c, M.METAL_PANEL);
    for (const x of [x0 + 0.24, x1 - 0.24])
      K.sheet(
        mb,
        [
          [x, dp],
          [x, z0],
        ],
        y,
        y + 1.05,
      );
    mb.use(0xf0f2f2, M.ROOF_METAL).box(x0 + 0.1, y + 2.2, dp + 0.1, x1 - 0.1, y + 2.26, z0 - 0.13, 'xXyYZz');
  }
}
/** Entrance side of a walk-up slab: a staircase bay in the middle of every pair of flats, small windows of kitchens and baths between. */
/** Centre of staircase i along the entrance side; V.span = [from, to] keeps the staircases clear of an attached wing. */
const stairX = (V, L, i) => {
  const [a, b] = V.span || [0, L];
  return a + ((i + 0.5) * (b - a)) / V.n;
};
function stairSide(mb, L, y0, V, S, lod, tag) {
  const { fl, fh, base, n } = V,
    sw = 2.5,
    Y = y0 + base,
    H = Y + fl * fh,
    kind = V.bay ?? S.bay,
    r = S.r('stair' + tag);
  if (lod === 2) {
    mb.facade(0, 0, L, 0, V.bot, H, S.win, 2.9, fh, S.wall);
    return;
  }
  let x = 0;
  for (let i = 0; i <= n; i++) {
    const e = i < n ? stairX(V, L, i) - sw / 2 : L,
      w = e - x,
      m = Math.max(1, Math.round(w / 2.9));
    mb.use(S.base, M.CONCRETE).box(x, y0, 0, e, Y, 0, 'Z');
    mb.facade(x, 0, e, 0, Y, H, S.win, w / m, fh, S.wall);
    if (!lod)
      for (let j = 1; j < m; j++) {
        const X = x + (w * j) / m,
          k = [r.next(), r.next(), r.next(), r.next()];
        if (V.hush?.some(([p, q]) => X > p - 1 && X < q + 1)) continue;
        if (k[0] < 0.4) {
          pipe(mb, X, y0, H - 0.2, mixHex(S.wall, STEEL, 0.35));
          if (k[1] < 0.5) K.meterBoxes(mb, X + 0.5, y0 + 0.9, 0, 2);
        } else if (k[0] < 0.75)
          for (let f = 0; f < fl; f++) {
            if (r.next() < S.life * 0.75) (f < 2 ? K.acUnit : unit)(mb, X, Y + f * fh + 0.35 + r.f(-0.05, 0.05), 0);
            else r.next();
          }
        else
          for (let f = 0; f < fl; f++)
            mb.use(0xe9ecec, M.PLAIN).box(X - 0.2, Y + f * fh + 1.1, 0, X + 0.2, Y + f * fh + 1.75, 0.24, 'xXyYZ');
      }
    if (i < n) stairBay(mb, e + sw / 2, y0, V, S, kind, i, lod, tag);
    x = e + sw;
  }
}
/** Access gallery side: corridor on every floor, steel doors, barred kitchen windows, lift tower with entrance hall at V.core (x share). */
function gallerySide(mb, L, y0, V, S, lod, tag) {
  const { fl, fh, base } = V,
    dep = V.depF,
    Y = y0 + base,
    H = Y + fl * fh,
    n = V.n * 2,
    u = L / n,
    r = S.r('gal' + tag),
    kind = S.fresh ? r.pick(['wall', 'wall', 'panel']) : 'wall',
    hex = V.galHex ?? S.railHex;
  if (lod) {
    const e = 0.1;
    mb.use(S.wall, S.mat).box(e, lod === 2 ? V.bot : y0, 0, L - e, H, dep, lod === 2 ? 'xX' : 'xXY');
    variant(mb, M.GALLERY, false, () =>
      mb.facade(e, dep, L - e, dep, lod === 2 ? V.bot : y0, H, M.GALLERY, u, fh, mixHex(hex, S.wall, 0.08)),
    );
  } else {
    const lite = V.lite,
      fl = lite ? 1 : V.fl;
    mb.use(S.wall, S.mat).box(0, y0, 0, L, H, 0, 'Z');
    mb.use(0xd3d8d8, M.CONCRETE).box(0.1, y0, 0, L - 0.1, Y, dep, 'xXYZ');
    if (lite) {
      mb.use(S.wall, S.mat).box(0.1, Y + fh, 0, L - 0.1, H - 0.21, dep, 'xXy');
      variant(mb, M.GALLERY, false, () =>
        mb.facade(0.1, dep, L - 0.1, dep, Y + fh, H - 0.21, M.GALLERY, u, fh, mixHex(hex, S.wall, 0.08)),
      );
    }
    const flip = r.chance(0.5) ? 1 : -1;
    for (let f = 0; f < fl; f++) {
      const y = Y + f * fh;
      if (f) deck(mb, 0.1, L - 0.1, dep, y, kind, hex, f < 2);
      for (let i = 0; i < n; i++) {
        const c = (i + 0.5) * u,
          k = [r.next(), r.next(), r.next()],
          d = c - flip * u * 0.2,
          w = c + flip * u * 0.2,
          dc = k[0] < 0.1 ? S.acc2 : S.door;
        if (f < 1) K.door(mb, d, y, 0, 0.85, 2, { kind: 'flat', hex: dc });
        else mb.use(dc, M.PLAIN).box(d - 0.43, y, 0.03, d + 0.43, y + 2, 0.03, 'Z');
        if (f < 2) barred(mb, w, y + 1.05, 1.3, 0.9, S.frame);
        else opening(mb, w, y + 1.05, 1.3, 0.9, S.frame);
        mb.use(LAMP, M.EMISSIVE, 90).box(c - 0.3, y + fh - 0.3, 0.6, c + 0.3, y + fh - 0.22, 0.72, 'yZ');
        if (f < 2) {
          mb.use(0xd3dade, M.PLAIN).box(c - 0.16, y + 0.7, 0, c + 0.16, y + 1.5, 0.14, 'xXyYZ');
          if (k[1] < 0.2) K.planterPot(mb, c, y, 0.3, 0.13, new Rng(Math.floor(k[2] * 1e9)));
          if (f < 1 && k[1] > 0.75) prop(mb, 'bicycle_parked', d + 0.8, y, 0.75, Math.PI / 2 - 0.15);
        }
      }
    }
    mb.use(0xdfe3e4, M.CONCRETE).box(0.06, H - 0.2, 0, L - 0.06, H - 0.02, dep + 0.08, 'xXyYZ');
  }
  if (V.core === undefined) return;
  tower(mb, clamp(L * V.core, 3.2, L - 3.2), dep, y0, H, V, S, lod, tag);
}
/** Stair and lift tower in front of a gallery, entrance hall at its foot. */
function tower(mb, x, z, y0, H, V, S, lod, tag) {
  const w = 5.6,
    d = 3.4,
    a = x - w / 2,
    b = x + w / 2,
    z1 = z + d,
    T = H + 3.2,
    c = V.bayHex ?? S.wall2,
    bot = lod === 2 ? V.bot : y0,
    g0 = a + 1.9,
    g1 = a + 3.1,
    r = S.r('tow' + tag);
  mb.use(c, S.mat)
    .box(a, bot, z, b, T, z1, 'xX')
    .box(a, H - 0.02, z, b, T, z, 'z');
  if (lod === 2) {
    mb.box(a, bot, z1, b, T, z1, 'Z');
    mb.use(S.roof, M.ROOF_FLAT).box(a, T, z, b, T, z1, 'Y');
    return;
  }
  mb.box(a, y0, z1, g0, T, z1, 'Z')
    .box(g1, y0, z1, b, T, z1, 'Z')
    .box(g0, T - 1.2, z1, g1, T, z1, 'Z');
  mb.facade(g0, z1, g1, z1, y0, T - 1.2, M.CURTAIN_GRID, 1.2, V.fh, 0xbfdcee);
  mb.use(0xdfe3e4, M.CONCRETE).box(a - 0.12, T, z - 0.12, b + 0.12, T + 0.2, z1 + 0.12, lod ? 'xXYzZ' : 'xXyYzZ');
  K.entrance(mb, x + 0.75, y0, z1, { kind: 'apartment', w: 2.8, depth: 1.8, accent: S.acc, wall: S.wall2 }, r, lod);
  if (V.num !== undefined)
    number(
      mb,
      V.num,
      g1 + (b - g1) / 2,
      H - 1.2,
      z1 + (lod ? 0.1 : 0.03),
      String(V.num).length > 1 ? 1.45 : 2.1,
      S.numHex,
      lod,
    );
  if (!lod) {
    K.antenna(mb, x - 1.6, z + 1.4, T + 0.2, { kind: 'whip', h: 3 });
    K.onWall(mb, b, z1, b, z, (l) => {
      for (let f = 1; f < V.fl; f += 1) K.vent(mb, l / 2, y0 + V.base + f * V.fh + 1.2, 0, { kind: 'grille', w: 0.7 });
    });
  }
}
/** Gable wall with the paint scheme of the estate and the block number. */
function gableSide(mb, L, y0, V, S, lod, tag, plain = false) {
  const H = y0 + V.base + V.fl * V.fh,
    bot = lod === 2 ? V.bot : y0,
    r = S.r('gab' + tag),
    g = plain ? 'plain' : (V.gable ?? S.gable),
    w = V.gwin ?? S.r('gw').chance(0.35),
    P = [],
    a = mixHex(S.acc, S.wall, S.worn * 0.4),
    a2 = mixHex(S.acc2, S.wall, S.worn * 0.4);
  if (lod === 2) {
    mb.use(g === 'full' ? a : S.wall, S.mat).box(0, bot, 0, L, H, 0, 'Z');
    return;
  }
  const split = (list) => {
    let x = 0;
    for (const [e, c] of list) {
      P.push([x, L * e, c]);
      x = L * e;
    }
  };
  if (g === 'stripe')
    split([
      [0.12, S.wall],
      [0.3, a],
      [1, S.wall],
    ]);
  else if (g === 'stripes')
    split([
      [0.1, S.wall],
      [0.2, a],
      [0.24, S.wall],
      [0.31, a2],
      [0.35, S.wall],
      [0.39, a],
      [1, S.wall],
    ]);
  else split([[1, g === 'full' ? a : S.wall]]);
  const Y = g === 'low' ? y0 + V.base + V.fh : y0 + V.base;
  mb.use(g === 'low' ? a : S.base, g === 'low' ? S.mat : M.CONCRETE).box(0, y0, 0, L, Y, 0, 'Z');
  for (const [x0, x1, c] of P) {
    const last = x1 > L * 0.99,
      W = Math.min(2.6, (x1 - x0) * 0.4);
    if (last && w && x1 - x0 > 4) {
      mb.use(c, S.mat).box(x0, Y, 0, x1 - W, H, 0, 'Z');
      mb.facade(x1 - W, 0, x1, 0, Y, H, M.WIN_SMALL, W, V.fh, c);
    } else mb.use(c, S.mat).box(x0, Y, 0, x1, H, 0, 'Z');
  }
  if (plain || V.num === undefined) return;
  const f = P[P.length - 1],
    win = w && f[1] - f[0] > 4 ? Math.min(2.6, (f[1] - f[0]) * 0.4) : 0,
    cx = (f[0] + f[1] - win) / 2,
    s = Math.min(3.1, (f[1] - f[0] - win) / (String(V.num).length * 0.8 + 0.2), (H - y0) * 0.24),
    y = H - 1.2 - s,
    z = lod ? 0.1 : 0.03,
    light = g === 'full' ? 0xf8f6f0 : S.numHex;
  if (g === 'disc' && !win) {
    mb.use(a, M.PLAIN);
    K.disc(mb, cx, y + s / 2, z, Math.min(s * 0.95, L * 0.4), lod ? 10 : 24);
    number(mb, V.num, cx, y + s * 0.15, z * 2, s * 0.7, 0xf8f6f0, lod);
  } else number(mb, V.num, cx, y, z, s, light, lod);
  if (lod) return;
  const vine = S.worn > 0.6 && r.chance(0.5) && !V.escape;
  if (vine) K.ivy(mb, 0.3, L * 0.5, y0 + 0.1, y0 + r.f(3, 7), 0.05, {}, r);
  pipe(mb, L - 0.35, y0, H - 0.2, mixHex(S.wall, STEEL, 0.35));
  if (r.chance(0.5) && !vine) K.cableBox(mb, 0.7, y0 + 1.3, 0, { up: 2 });
}

/**
 * A slab in its own frame: centre (x,z), turned by yaw; entrance side +z, balconies -z, gables with the number on both ends.
 * V: { id, x, z, yaw, L, D, fl, fh, base, n (pairs of flats), front 'stair' | 'gallery' | 'win', depF, depB, num, y0, bot (foot on lod 2), core, bay, roof, inner: ends that touch another part, paint + scheme }.
 */
function slab(mb, V, S, lod) {
  mb.setSeed(S.seed + V.id * 37);
  const { L, D, fl, fh, base } = V,
    y0 = V.y0 || 0,
    H = y0 + base + fl * fh,
    q = { x0: -L / 2, x1: L / 2, z0: -D / 2, z1: D / 2 },
    z0 = q.z0 - V.depB,
    z1 = q.z1 + (V.front === 'gallery' ? V.depF : 0),
    kind = V.roof ?? S.roofKind,
    tag = V.id,
    I = V.inner || '';
  K.at(mb, V.x, 0, V.z, V.yaw, () => {
    K.onSide(mb, q, 'f', (l) =>
      (V.front === 'stair' ? stairSide : V.front === 'gallery' ? gallerySide : winSide)(mb, l, y0, V, S, lod, tag),
    );
    if (V.depB) K.onSide(mb, q, 'b', (l) => balcSide(mb, l, y0, { ...V, cover: kind !== 'slab' }, S, lod, tag));
    else K.onSide(mb, q, 'b', (l) => winSide(mb, l, y0, V, S, lod, tag));
    for (const s of 'lr') K.onSide(mb, q, s, (l) => gableSide(mb, l, y0, V, S, lod, tag + s, I.includes(s)));
    roofOf(mb, q, z0, z1, H, kind, V, S, lod);
    if (V.escape && lod < 2)
      K.onSide(mb, q, V.escape, (l) =>
        stairBay(mb, V.escape === 'r' ? 1.7 : l - 1.7, y0, { ...V, bayHex: S.wall }, S, 'open', 0, lod, tag + 'e', {
          dp: 2.3,
          plain: true,
        }),
      );
  });
  mb.setSeed(S.seed);
}
/** Plain window side. */
function winSide(mb, L, y0, V, S, lod, tag) {
  const H = y0 + V.base + V.fl * V.fh,
    Y = y0 + V.base;
  if (lod < 2) mb.use(S.base, M.CONCRETE).box(0, y0, 0, L, Y, 0, 'Z');
  mb.facade(0, 0, L, 0, lod === 2 ? V.bot : Y, H, V.win ?? S.win, 3, V.fh, S.wall);
  if (!lod) {
    const r = S.r('win' + tag),
      n = Math.max(1, Math.round(L / 3));
    for (let i = 1; i < n; i++)
      K.acColumn(mb, (L * i) / n, 0, Y + 0.4, V.fl, V.fh, { skip: 1 - S.life * 0.7, side: r.sign() }, r, 0);
  }
}
/** Roof over core and balconies. Eaves of a slab roof reach over the balconies, the other kinds stand on the walls. */
function roofOf(mb, q, z0, z1, H, kind, V, S, lod) {
  const r = S.r('roof' + V.id),
    solar = S.fresh && r.chance(0.4);
  let y = H;
  if (lod === 2) {
    if (kind === 'gable')
      mb.use(V.roofHex ?? S.roof, M.ROOF_METAL).gable(q.x0, z0, q.x1, z1, H, V.rise ?? 1.7, {
        over: 0,
        gableHex: S.wall,
        gableMat: M.PLASTER,
      });
    else mb.use(S.roof, M.ROOF_FLAT).box(q.x0, H + 0.3, z0, q.x1, H + 0.3, z1, 'Y');
    if (kind !== 'gable')
      mb.use(mixHex(S.wall, 0xffffff, 0.3), M.PLASTER).box(
        q.x0,
        H,
        z0,
        q.x1,
        H + 0.3,
        z1,
        V.inner?.length > 1 ? 'zZ' : 'xXzZ',
      );
    return;
  }
  if (kind === 'slab') {
    const e = V.eave ?? 0.4;
    y = H + 0.3;
    mb.use(mixHex(S.wall, 0xffffff, 0.35), M.CONCRETE).box(q.x0 - e, H, z0 - 0.25, q.x1 + e, y, z1 + e, 'xXyzZ');
    mb.use(S.roof, M.ROOF_FLAT).box(q.x0 - e, y, z0 - 0.25, q.x1 + e, y, z1 + e, 'Y');
  } else if (kind === 'gable') {
    K.gableRoof(
      mb,
      q.x0,
      z0,
      q.x1,
      z1,
      H,
      V.rise ?? 1.7,
      { over: V.eave ?? 0.5, hex: V.roofHex ?? S.roof, mat: M.ROOF_METAL, gable: S.wall },
      lod,
    );
    return;
  } else {
    K.parapet(
      mb,
      q,
      H,
      { kind: kind === 'rail' ? 'curb' : 'coping', h: V.parapet ?? 0.55, hex: S.wall, mat: S.mat, roof: S.roof },
      lod,
    );
    if (kind === 'rail' && !lod) {
      mb.use(0xe9ecec, M.PLAIN);
      const e = 0.11,
        p = [
          [q.x0 + e, q.z1 - e],
          [q.x1 - e, q.z1 - e],
          [q.x1 - e, q.z0 + e],
          [q.x0 + e, q.z0 + e],
        ];
      for (const k of [0.66, 1.1]) K.strip(mb, p, 0.05, H + k, H + k + 0.05, { closed: true, bottom: true });
      p.forEach((a, i) => {
        const c = p[(i + 1) % 4];
        K.onWall(mb, ...a, ...c, (l) => {
          const n = Math.max(1, Math.round(l / 2.4));
          for (let j = 0; j < n; j++)
            mb.box((l * j) / n - 0.02, H + 0.28, -0.02, (l * j) / n + 0.02, H + 1.1, 0.02, 'xXzZ');
        });
      });
    }
  }
  const z = { a: q.z0 + 0.6, b: q.z1 - 0.6 },
    W = q.x1 - q.x0,
    used = [],
    room = (x, w, d) => {
      const e = { x0: x - w / 2, x1: x + w / 2, z0: -d / 2, z1: d / 2 };
      used.push(e);
      return e;
    };
  if (V.front === 'gallery' || V.tank) {
    const x = lerp(q.x0 + 4, q.x1 - 4, r.f(0.1, 0.9)),
      w = Math.min(2.6, W * 0.2),
      n = W > 40 ? 2 : 1;
    room(x, w * n + 2.4, w + 1.4);
    for (let i = 0; i < n; i++)
      K.waterTank(
        mb,
        x + (i - (n - 1) / 2) * (w + 0.9),
        0,
        y,
        { kind: S.fresh ? 'panel' : r.pick(['panel', 'round']), w, h: 2, legs: 0.7 },
        lod,
      );
  }
  if (solar && W > 18) {
    const w = W * r.f(0.25, 0.5),
      x = lerp(q.x0 + w / 2 + 1, q.x1 - w / 2 - 1, r.f(0.05, 0.95)),
      e = { x0: x - w / 2, x1: x + w / 2 };
    if (used.every((p) => e.x0 > p.x1 + 0.4 || e.x1 < p.x0 - 0.4)) {
      used.push({ ...e, z0: z.a, z1: z.b });
      K.solarArray(mb, e.x0, z.a + 0.8, e.x1, z.b - 0.8, y, {}, lod);
    }
  }
  if (V.front === 'stair')
    for (let i = 0; i < V.n; i++) {
      const x = q.x0 + stairX(V, W, i),
        e = { x0: x - 1, x1: x + 1, z0: q.z1 - 2.9, z1: q.z1 - 1.4 };
      if (used.some((p) => e.x0 < p.x1 && e.x1 > p.x0)) continue;
      used.push(e);
      if (!lod) {
        mb.use(0xb9c4cc, M.METAL_PANEL).cbox(x, y, q.z1 - 2.1, 0.9, 0.35, 0.9);
        K.ventPipes(mb, x + 0.1, q.z1 - 2.7, y, { n: 2 }, r, 0);
      }
    }
  K.roofClutter(
    mb,
    q.x0 + 0.3,
    q.z0 + 0.2,
    q.x1 - 0.3,
    q.z1 - 0.2,
    y,
    r,
    { density: S.fresh ? 0.12 : 0.18, house: false, avoid: used, hex: S.wall, max: 7, margin: 0.6 },
    lod,
  );
}
const prop = K.prop;

// ================================================================================================ yard: planned first (areas in one plane), drawn afterwards
/** b, areas for lotBase, drawing jobs, front openings [[x0,x1]] of paths (gates) and of parking bays. */
const yard = (b) => ({ b, A: [], D: [], gates: [], open: [], seen: {}, drive: (b.front || 0) > -0.3 });
const area = (Y, x0, z0, x1, z1, kind, o) => {
  const X = Y.b.w / 2,
    Z = Y.b.d / 2;
  x0 = Math.max(x0, -X);
  x1 = Math.min(x1, X);
  z0 = Math.max(z0, -Z);
  z1 = Math.min(z1, Z);
  if (x1 - x0 > 0.05 && z1 - z0 > 0.05) Y.A.push({ x0, z0, x1, z1, kind, ...o });
};
const job = (Y, r, fn) => {
  const s = r.uint();
  Y.D.push((mb, lod) => fn(mb, lod, new Rng(s)));
};
const PATH = [
  ['paving', 0xdcd6ca],
  ['concrete', 0xd6d8d6],
  ['brick', 0xd8a88c],
  ['plaza', 0xe2d8c8],
  ['asphalt', 0xb4b8bd],
];

/** Trees, shrubs, benches and flower beds on a lawn. */
function lawn(Y, q, S, r, { bench = true, dense = 0.8 } = {}) {
  job(Y, r, (mb, lod, r) => {
    const w = q.x1 - q.x0,
      d = q.z1 - q.z0,
      m = Math.min(w, d);
    if (m < 1.1 || Math.max(w, d) < 2) return;
    if (m < 3) {
      const X = w >= d,
        L = Math.max(w, d),
        c = X ? (q.z0 + q.z1) / 2 : (q.x0 + q.x1) / 2,
        P = (t) => (X ? [q.x0 + t, c] : [c, q.z0 + t]),
        k = r.i(0, 3);
      if (k === 0 && L > 3) {
        mb.use(r.pick([0x5ba35a, 0x6fb45c]), M.LEAVES);
        K.strip(mb, [P(0.8), P(L - 0.8)], 0.7, 0, X ? 0.8 : 0.72);
        return;
      } // hedges that meet at a corner differ in height
      const n = clamp(Math.round(L / (k === 1 ? 3.2 : 2)), 1, 14);
      for (let i = 0; i < n; i++) {
        const p = P((L * (i + 0.5)) / n + r.f(-0.3, 0.3)),
          sm = r.next(),
          sc = r.f(0.75, 1.1);
        if (k === 1) prop(mb, sm < 0.8 ? 'tree_round_s' : 'bush_a', p[0], 0, p[1], sc * 9, sc * Math.min(1, m / 2.4));
        else if (!lod) prop(mb, sm < 0.5 ? 'bush_a' : 'bush_b', p[0], 0, p[1], sc * 9, sc);
      }
      return;
    }
    const nx = Math.max(1, Math.round(w / 7.5)),
      nz = Math.max(1, Math.round(d / 8));
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const k = [r.next(), r.next(), r.next(), r.next(), r.next()];
        if (k[0] > dense) {
          if (!lod && k[1] < 0.6)
            prop(mb, 'bush_a', lerp(q.x0, q.x1, (i + k[2]) / nx), 0, lerp(q.z0 + 0.8, q.z1 - 0.8, k[3]), k[4] * 6);
          continue;
        }
        const id = S.tree[Math.floor(k[1] * 2.999)],
          x = lerp(q.x0, q.x1, (i + 0.3 + 0.4 * k[2]) / nx),
          z = lerp(q.z0, q.z1, (j + 0.38 + 0.24 * k[3]) / nz),
          sc = Math.min(0.62 + 0.36 * k[4], (Math.min(x - q.x0, q.x1 - x, z - q.z0, q.z1 - z) + 0.8) / CROWN[id]);
        if (sc > 0.42) prop(mb, id, x, 0, z, k[4] * 6.28, sc);
        else prop(mb, 'tree_round_s', x, 0, z, k[4] * 6.28, 0.8 + k[3] * 0.4);
      }
    if (lod || !bench || w < 5) return;
    const n = clamp(Math.round(w / 14), 1, 3);
    for (let i = 0; i < n; i++) {
      const x = lerp(q.x0, q.x1, (i + 0.5) / n),
        k = r.next();
      if (k < 0.45) prop(mb, 'bench', x, 0, q.z1 - 0.7, 0);
      else if (k < 0.75) K.plantBed(mb, x - 1.6, q.z1 - 1.5, x + 1.6, q.z1 - 0.5, 0, {}, r);
    }
  });
}
/** Allotment garden: beds with crops, bean poles, a water butt. */
function plots(Y, q, S, r) {
  const n = Math.max(1, Math.floor((q.x1 - q.x0 - 0.6) / 3.2));
  for (let i = 0; i < n; i++) area(Y, q.x0 + 0.5 + i * 3.2, q.z0 + 0.6, q.x0 + 3 + i * 3.2, q.z1 - 0.6, 'soil');
  job(Y, r, (mb, lod, r) => {
    for (let i = 0; i < n; i++) {
      const x = q.x0 + 0.5 + i * 3.2,
        k = r.i(0, 3),
        c = r.pick([0x7fbf63, 0x5ba35a, 0x9ccc6a, 0x6fae72]);
      if (k === 3 && !lod) {
        mb.use(0xb98a5e, M.WOOD);
        const m = Math.max(2, Math.round((q.z1 - q.z0 - 1.6) / 0.9));
        for (let j = 0; j <= m; j++) {
          const z = lerp(q.z0 + 0.9, q.z1 - 0.9, j / m);
          K.beam(mb, [x + 0.7, 0, z], [x + 1.25, 1.75, z], 0.03, 0.03, false);
          K.beam(mb, [x + 1.8, 0, z], [x + 1.25, 1.75, z], 0.03, 0.03, false);
        }
        mb.use(c, M.LEAVES).box(x + 0.95, 0.5, q.z0 + 1, x + 1.55, 1.55, q.z1 - 1, 'xXYzZ');
        continue;
      }
      mb.use(c, M.LEAVES);
      for (let j = 0; j < 3; j++)
        if (r.next() < 0.85)
          mb.box(x + 0.25 + j * 0.75, 0, q.z0 + 0.9, x + 0.65 + j * 0.75, 0.16 + 0.3 * r.next(), q.z1 - 0.9, 'xXYzZ');
        else r.next();
    }
    if (!lod) mb.use(0x6f8aa6, M.PLAIN).cyl(q.x1 - 0.6, 0, q.z0 + 0.6, 0.32, 0.85, 9);
  });
}
/** Parking bays along the street, open towards it. */
function parking(Y, x0, x1, z1, S, r, o = {}) {
  area(Y, x0, z1 - 5.4, x1, z1, 'asphalt', { hex: S.worn > 0.5 ? 0xa3a8ae : 0x959ca7 });
  Y.open.push([x0, x1]);
  job(Y, r, (mb, lod, r) => {
    K.parkedCars(mb, x0 + 0.15, x1 - 0.15, z1 - 5.3, 0, { dir: 1, fill: o.fill ?? 0.72 }, r, lod);
  });
}
/** Roofed bicycle stand, open towards +z (yaw turns it). */
function bikes(Y, x0, x1, z, S, r) {
  area(Y, x0 - 0.2, z - 0.1, x1 + 0.2, z + 2.4, 'concrete');
  job(Y, r, (mb, lod, r) =>
    K.bikeShed(
      mb,
      x0,
      x1,
      z,
      0,
      { fill: 0.45, roof: S.fresh ? mixHex(S.acc, 0xffffff, 0.35) : 0xb4bfc2, roofed: true },
      r,
      lod,
    ),
  );
}
/** Wisteria pergola with benches: the resting place of every estate. */
function pergola(mb, x, z, w, d, lod, hex = 0xd9d5cb) {
  mb.use(hex, M.CONCRETE);
  if (!lod)
    for (const a of [-1, 1])
      for (const b of [-1, 0, 1])
        mb.cbox(x + (b * (w - 0.5)) / 2, 0, z + (a * (d - 0.6)) / 2, 0.18, 2.25, 0.18, 'xXzZ');
  if (!lod) {
    for (const a of [-1, 1]) mb.cbox(x, 2.25, z + (a * (d - 0.6)) / 2, w, 0.16, 0.16, 'xXyYzZ');
    const n = Math.round(w / 0.7);
    mb.use(0xb98a5e, M.WOOD);
    for (let i = 0; i <= n; i++) mb.cbox(x - w / 2 + 0.1 + ((w - 0.2) * i) / n, 2.41, z, 0.08, 0.12, d, 'xXyzZ');
    prop(mb, 'bench', x - w * 0.22, 0, z, 0);
    prop(mb, 'bench', x + w * 0.22, 0, z, Math.PI);
  }
  mb.use(0x7fbf63, M.LEAVES).cbox(x, 2.53, z, w * 0.92, 0.3, d * 0.86, 'xXyYzZ');
  if (!lod) {
    mb.use(0xb9a3d8, M.LEAVES);
    for (let i = 0; i < 9; i++)
      mb.cyl(
        x - w * 0.4 + (i * w) / 10,
        2.0 + (i % 3) * 0.08,
        z + ((i % 4) - 1.5) * d * 0.2,
        0.03,
        0.53 - (i % 3) * 0.08,
        5,
        { r1: 0.13, cap: false },
      );
  }
}

// ---- playground sets. Each is [width, draw(mb, x, z, S, r, lod)], centre (x,z), about 4 m deep
const PLAY = {
  swing: [
    5.4,
    (mb, x, z, S, r, lod) => {
      const h = 2.4,
        w = 2.1,
        c = r.pick([0x3f7fc4, 0xe5522f, 0xf2b33c]);
      mb.use(c, M.PLAIN);
      if (lod) {
        mb.cbox(x, h - 0.1, z, 2 * w, 0.14, 0.14);
        return;
      }
      for (const s of [-1, 1])
        for (const e of [-1, 1]) K.beam(mb, [x + s * w, 0, z + e * 0.95], [x + s * w, h, z], 0.09, 0.09, false);
      K.beam(mb, [x - w - 0.15, h, z], [x + w + 0.15, h, z], 0.1, 0.1);
      for (const s of [-0.5, 0.5]) {
        const a = r.f(-0.25, 0.3);
        mb.use(0x8b99a8, M.PLAIN);
        for (const e of [-0.24, 0.24])
          K.beam(mb, [x + s * w + e, h - 0.05, z], [x + s * w + e, 0.5, z + a], 0.025, 0.025, false);
        mb.use(0xf2b33c, M.PLAIN).cbox(x + s * w, 0.44, z + a, 0.56, 0.06, 0.24, 'xXyYzZ');
      }
      mb.use(0xf2c94a, M.PLAIN);
      K.strip(
        mb,
        [
          [x - 1.7, z + 1.9],
          [x + 1.7, z + 1.9],
        ],
        0.06,
        0.52,
        0.58,
        { bottom: true },
      );
      for (const s of [-1.6, 0, 1.6]) mb.cbox(x + s, 0, z + 1.9, 0.06, 0.52, 0.06, 'xXzZ');
    },
  ],
  slide: [
    3.4,
    (mb, x, z, S, r, lod) => {
      const h = 1.7,
        c = r.pick([0xe5522f, 0xf2b33c, 0x3f9a78]);
      mb.use(c, M.PLAIN);
      if (lod) {
        mb.quad([x - 0.4, 0.2, z + 2], [x + 0.4, 0.2, z + 2], [x + 0.4, h, z - 0.6], [x - 0.4, h, z - 0.6]);
        mb.cbox(x, 0, z - 1.1, 0.9, h, 0.9);
        return;
      }
      K.beam(mb, [x, h + 0.02, z - 0.7], [x, 0.32, z + 1.75], 0.62, 0.05);
      K.beam(mb, [x, 0.33, z + 1.75], [x, 0.33, z + 2.2], 0.62, 0.05);
      for (const s of [-1, 1]) {
        K.beam(mb, [x + s * 0.35, h + 0.16, z - 0.7], [x + s * 0.35, 0.46, z + 1.75], 0.06, 0.3);
      }
      mb.use(0x3f7fc4, M.PLAIN).cbox(x, h - 0.08, z - 1.2, 0.95, 0.09, 1, 'xXyYzZ');
      for (const s of [-1, 1])
        for (const e of [-1.62, -0.78])
          mb.cbox(x + s * 0.42, 0, z + e, 0.08, h + 0.85 - (e < -1 ? 0 : 0.001), 0.08, 'xXzZY');
      for (const s of [-1, 1])
        K.beam(mb, [x + s * 0.42, h + 0.8, z - 1.58], [x + s * 0.42, h + 0.8, z - 0.82], 0.05, 0.05, false);
      K.at(mb, x, 0, z - 1.7, Math.PI, () => K.ladder(mb, 0, 0, h + 0.1, 0, { w: 0.6, hex: 0xf2c94a }));
      mb.use(0x8b99a8, M.PLAIN).cbox(x, 0, z + 1.5, 0.08, 0.36, 0.08, 'xXzZ');
    },
  ],
  gym: [
    3.2,
    (mb, x, z, S, r, lod) => {
      const C = [0xe5522f, 0xf2b33c, 0x3f7fc4, 0x3f9a78],
        s = 0.75,
        n = 3;
      if (lod) {
        mb.use(C[0], M.PLAIN).cbox(x, 1.45, z, 2.2, 0.06, 2.2, 'xXyYzZ');
        return;
      }
      for (let i = 0; i <= n; i++)
        for (let j = 0; j <= n; j++) {
          const mid = i > 0 && i < n && j > 0 && j < n;
          mb.use(C[(i + j) % 4], M.PLAIN).cbox(
            x + (i - n / 2) * s,
            0,
            z + (j - n / 2) * s,
            0.045,
            mid ? 2.2 : 1.5,
            0.045,
          );
        }
      for (let k = 1; k <= 3; k++)
        for (let i = 0; i <= n; i++) {
          const m = k === 3,
            a = m ? 0.5 * s : 1.5 * s;
          if (m && (i === 0 || i === n)) continue;
          mb.use(C[(k + i) % 4], M.PLAIN);
          const y = k * 0.72,
            o = (i - n / 2) * s;
          mb.box(x - a, y - 0.02, z + o - 0.015, x + a, y + 0.02, z + o + 0.015, 'yYzZ').box(
            x + o - 0.015,
            y - 0.045,
            z - a,
            x + o + 0.015,
            y - 0.005,
            z + a,
            'xXyY',
          );
        }
    },
  ],
  hill: [
    7,
    (mb, x, z, S, r, lod) => {
      const c = r.pick([0xe79aa8, 0x8fc6e0, 0xf0c667, 0xa8d08d, 0xe58f7a]),
        h = 2;
      mb.use(c, M.PLASTER).cyl(x, 0, z, 3.1, h, lod ? 8 : 18, { r1: 1.15 });
      if (lod) return;
      mb.use(0xf6f2e8, M.PLAIN);
      for (const a of [0.4, 2.2, 4.1]) {
        const u = [Math.sin(a), Math.cos(a)],
          P = (q, y, s) => [x + u[0] * q + u[1] * s, y, z + u[1] * q - u[0] * s];
        mb.quad(P(3.3, 0.06, -0.45), P(3.3, 0.06, 0.45), P(1.1, h + 0.1, 0.45), P(1.1, h + 0.1, -0.45));
        mb.quad(P(3.3, 0.06, 0.45), P(3.2, 0, 0.45), P(1.1, h, 0.45), P(1.1, h + 0.1, 0.45));
        mb.quad(P(3.2, 0, -0.45), P(3.3, 0.06, -0.45), P(1.1, h + 0.1, -0.45), P(1.1, h, -0.45));
      }
      mb.use(0x8f97a3, M.PLAIN);
      for (const a of [1.2, 1.5, 3.1, 5.2, 5.6])
        for (const k of [0.25, 0.5, 0.75])
          mb.sphere(x + Math.sin(a) * lerp(3.1, 1.15, k), h * k, z + Math.cos(a) * lerp(3.1, 1.15, k), 0.11, 5, 4);
    },
  ],
  sand: [
    3.6,
    (mb, x, z, S, r, lod) => {
      if (lod) return;
      mb.use(0xe3dfd4, M.CONCRETE);
      K.strip(
        mb,
        [
          [x - 1.5, z + 1.4],
          [x + 1.5, z + 1.4],
          [x + 1.5, z - 1.4],
          [x - 1.5, z - 1.4],
        ],
        0.24,
        0,
        0.26,
        { closed: true },
      );
      mb.use(0xf0e2bc, M.SAND).box(x - 1.38, 0.1, z - 1.28, x + 1.38, 0.1, z + 1.28, 'Y');
      mb.cyl(x + 0.4, 0.1, z - 0.3, 0.5, 0.3, 8, { r1: 0.12 });
      mb.use(0xe5522f, M.PLAIN).cyl(x - 0.6, 0.1, z + 0.5, 0.11, 0.2, 7, { r1: 0.14 });
    },
  ],
  animals: [
    3.4,
    (mb, x, z, S, r, lod) => {
      if (lod) return;
      for (const [i, c] of [
        [-1, 0x7fb2e0],
        [0, 0xf2a9c0],
        [1, 0xf2c94a],
      ]) {
        const a = x + i * 1.05,
          e = z + (i % 2) * 0.5;
        mb.use(0x8b99a8, M.PLAIN).cyl(a, 0, e, 0.1, 0.38, 6, { cap: false });
        mb.use(c, M.PLAIN)
          .box(a - 0.14, 0.38, e - 0.4, a + 0.14, 0.72, e + 0.34, 'xXyYzZ')
          .box(a - 0.13, 0.66, e + 0.2, a + 0.13, 1.06, e + 0.52, 'xXyYzZ');
        K.beam(mb, [a - 0.3, 0.9, e + 0.17], [a + 0.3, 0.9, e + 0.17], 0.045, 0.045);
      }
    },
  ],
  globe: [
    3.2,
    (mb, x, z, S, r, lod) => {
      const c = r.pick([0x3f7fc4, 0xe5522f, 0x3f9a78]),
        R = 1.15,
        y = 1.3;
      mb.use(c, M.PLAIN);
      if (lod) {
        mb.cyl(x, y - 0.05, z, R, 0.1, 8);
        return;
      }
      mb.cyl(x, 0, z, 0.05, y + R, 6);
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 4,
          n = 12;
        mb.tube(
          Array.from({ length: n + 1 }, (_, k) => {
            const t = (k / n) * TAU;
            return [x + Math.cos(t) * R * Math.cos(a), y + Math.sin(t) * R, z + Math.cos(t) * R * Math.sin(a)];
          }),
          0.022,
          3,
        );
      }
      for (const k of [-0.55, 0, 0.55])
        mb.tube(
          ring(0, 0, 1, 1, 12)
            .concat([[1, 0]])
            .map(([u, v]) => [x + u * Math.sqrt(1 - k * k) * R, y + k * R, z + v * Math.sqrt(1 - k * k) * R]),
          0.022,
          3,
        );
    },
  ],
  pergola: [6, (mb, x, z, S, r, lod) => pergola(mb, x, z, 5, 3.2, lod)],
};
/** Playground: sandy ground, a row of toys, a low rail, children. */
function playground(Y, q, S, r) {
  const L = q.x1 - q.x0 - 1,
    items = [],
    zc = (q.z0 + q.z1) / 2,
    d = q.z1 - q.z0;
  let x = 0;
  for (const k of r.shuffle(Object.keys(PLAY))) {
    const w = PLAY[k][0] + 0.7;
    if (x + w > L || (k === 'hill' && d < 7.4) || items.length > 5) continue;
    items.push([k, x + w / 2, r.f(-1, 1) * Math.max(0, (d - 5.4) / 2)]);
    x += w;
  }
  area(
    Y,
    q.x0 + 0.2,
    q.z0 + 0.3,
    q.x1 - 0.2,
    q.z1 - 0.3,
    S.fresh && r.chance(0.4) ? 'court' : 'sand',
    S.fresh ? {} : { hex: 0xdccfae },
  );
  const gap = (L - x) / (items.length + 1);
  job(Y, r, (mb, lod, r) => {
    items.forEach(([k, a, dz], i) =>
      PLAY[k][1](mb, q.x0 + 0.5 + a + gap * (i + 1), zc + (k === 'hill' ? 0 : dz), S, new Rng(r.uint()), lod),
    );
    if (lod) return;
    for (let i = 0; i < 3; i++)
      if (r.chance(0.6))
        prop(mb, 'person_kid_play', lerp(q.x0 + 1, q.x1 - 1, r.next()), 0, q.z1 - r.f(0.8, 1.4), r.f(0, 6.28));
    if (r.chance(0.7)) prop(mb, 'bench', q.x1 - 1.4, 0, q.z0 + 0.8, 0);
    mb.use(0xf2f2ee, M.PLAIN);
    for (const s of [
      [q.x0 + 0.2, q.x0 + (q.x1 - q.x0) * 0.42],
      [q.x0 + (q.x1 - q.x0) * 0.58, q.x1 - 0.2],
    ])
      for (const z of [q.z0 + 0.15]) {
        K.strip(
          mb,
          [
            [s[0], z],
            [s[1], z],
          ],
          0.05,
          0.6,
          0.65,
          { bottom: true },
        );
        const n = Math.max(1, Math.round((s[1] - s[0]) / 2));
        for (let i = 0; i <= n; i++) mb.cbox(lerp(s[0] + 0.03, s[1] - 0.03, i / n), 0, z, 0.05, 0.6, 0.05, 'xXzZ');
      }
  });
}
/** Sand court for gate ball or football with a net fence at both ends. */
function court(Y, q, S, r) {
  const x0 = q.x0 + 0.8,
    x1 = q.x1 - 0.8,
    z0 = q.z0 + 0.6,
    z1 = q.z1 - 0.6,
    k = r.chance(0.5);
  area(Y, x0, z0, x1, z1, k ? 'court' : 'sand', k ? { hex: r.pick([0x7fb39a, 0xd99a78, 0x86a9cc]) } : {});
  job(Y, r, (mb, lod) => {
    K.fence(
      mb,
      [
        [x0, z0],
        [x0, z1],
      ],
      0,
      { kind: 'mesh', h: 3 },
      lod,
    );
    K.fence(
      mb,
      [
        [x1, z1],
        [x1, z0],
      ],
      0,
      { kind: 'mesh', h: 3 },
      lod,
    );
    if (lod) return;
    mb.use(0xf8f8f4, M.PLAIN);
    const y = LAYER.MARKING,
      w = 0.08,
      a = x0 + 1,
      b = x1 - 1,
      c = z0 + 0.6,
      d = z1 - 0.6,
      m = (a + b) / 2;
    mb.box(a, y, c, b, y, c + w, 'Y')
      .box(a, y, d - w, b, y, d, 'Y')
      .box(a, y, c + w, a + w, y, d - w, 'Y')
      .box(b - w, y, c + w, b, y, d - w, 'Y')
      .box(m - w / 2, y, c + w, m + w / 2, y, d - w, 'Y');
    if (k)
      for (const s of [a + 0.3, b - 0.3]) {
        const e = s < m ? 1 : -1,
          z = (c + d) / 2;
        mb.use(0xe9ecec, M.PLAIN).cbox(s, 0, z, 0.12, 3.2, 0.12, 'xXzZY');
        mb.use(0xf6f4ec, M.PLAIN).cbox(s + e * 0.3, 2.5, z, 0.06, 0.9, 1.3, 'xXyYzZ');
        K.beam(mb.use(0xe5522f, M.PLAIN), [s + e * 0.34, 2.72, z], [s + e * 0.75, 2.72, z], 0.4, 0.04);
      }
  });
}
/** Drying yard with poles, as on old estates. */
function drying(Y, q, S, r) {
  area(Y, q.x0 + 0.5, q.z0 + 0.5, q.x1 - 0.5, q.z1 - 0.5, 'gravel');
  const n = Math.max(1, Math.floor((q.z1 - q.z0 - 1.4) / 1.8)),
    m = Math.max(1, Math.floor((q.x1 - q.x0 - 2) / 4));
  job(Y, r, (mb, lod, r) => {
    for (let i = 0; i < m; i++)
      for (let j = 0; j < n; j++)
        K.laundryFrame(mb, q.x0 + 1.4 + i * 4, q.x0 + 4.4 + i * 4, q.z0 + 1.6 + j * 1.8, 0, r, lod);
  });
}

/** Fills a rectangle of the yard with things that fit: lawn, play, cars, bikes, garden plots, courts. street: its +z edge is the street. */
function feats(Y, q, S, r, { street = false } = {}) {
  const d = q.z1 - q.z0;
  let x = q.x0;
  if (d < 1 || q.x1 - q.x0 < 1.5) return;
  if (street && !Y.seen.trash && !Y.quiet && d > 3 && q.x1 - x > 9 && Y.drive) {
    Y.seen.trash = 1;
    const a = x + 0.5,
      z = q.z1 - 2.5;
    area(Y, a - 0.2, z - 0.1, a + 2.8, q.z1, 'concrete');
    job(Y, r, (mb, lod, r) => K.trashCorner(mb, a, z, 2.6, 1.4, 0, {}, r, lod));
    lawn(Y, { x0: a, x1: a + 2.7, z0: q.z0 + 0.2, z1: z - 0.4 }, S, r, { bench: false });
    x += 3.6;
  }
  while (q.x1 - x > 1.5) {
    const left = q.x1 - x,
      K1 = { lawn: 3 };
    const s = Y.seen;
    if (left > 6 && d > 3) {
      if (street && Y.drive && d > 5.5 && left > 8) K1.park = (s.park || 0) > 1 ? 0.4 : 3;
      if (d > 5.6 && left > 9 && !s.play) K1.play = 2.4;
      if (d > 4 && left > 7 && !street && !s.plots) K1.plots = 1;
      if (left > 6 && (s.bikes || 0) < 2) K1.bikes = 1.6;
      if (d > 9.5 && left > 17 && !s.court) K1.court = 1.6;
      if (d > 4 && !s.rest) K1.rest = 0.9;
      if (d > 4 && !street && !s.dry && !S.fresh) K1.dry = 1;
    }
    const k = r.weighted(Object.keys(K1), Object.values(K1));
    s[k] = (s[k] || 0) + 1;
    let w = Math.min(
      left,
      {
        lawn: r.f(8, 18),
        park: Math.floor(r.f(3, 8.9)) * 2.5 + 0.3,
        play: r.f(11, 20),
        plots: r.f(7, 14),
        bikes: r.f(6, 11),
        court: r.f(17, 24),
        rest: 6.4,
        dry: r.f(6, 11),
      }[k],
    );
    if (left - w < 4) {
      if (k === 'park') w = Math.floor((left - 0.3) / 2.5) * 2.5 + 0.3;
      else w = left;
    }
    const e = { x0: x + 0.2, x1: x + w - 0.2, z0: q.z0 + 0.2, z1: q.z1 - (street ? 0.8 : 0.2) };
    x += w;
    if (k === 'lawn') lawn(Y, e, S, r);
    else if (k === 'play') playground(Y, e, S, r);
    else if (k === 'plots') plots(Y, e, S, r);
    else if (k === 'court') court(Y, e, S, r);
    else if (k === 'dry') drying(Y, e, S, r);
    else if (k === 'rest') {
      const c = (e.x0 + e.x1) / 2,
        m = (e.z0 + e.z1) / 2;
      area(Y, c - 2.8, m - 1.9, c + 2.8, m + 1.9, 'paving');
      job(Y, r, (mb, lod) => pergola(mb, c, m, 5, 3, lod));
    } else if (k === 'park') {
      parking(Y, e.x0 - 0.1, e.x1 + 0.1, q.z1, S, r);
      lawn(Y, { ...e, z1: q.z1 - 5.5 }, S, r, { bench: false });
    } else {
      const f = street ? e.z0 : lerp(e.z0, Math.max(e.z0, e.z1 - 2.4), 0.5);
      if (e.z1 - f < 2.3) {
        lawn(Y, e, S, r);
        continue;
      }
      bikes(Y, e.x0 + 0.3, e.x1 - 0.3, f, S, r);
      lawn(Y, { ...e, z0: f + 2.6 }, S, r, { bench: false });
      if (f - e.z0 > 1.4) lawn(Y, { ...e, z1: f - 0.3 }, S, r, { bench: false });
    }
  }
}
/**
 * Yard of a building with the envelope E inside the strip c = { x0, x1 } of the lot. xs = x of its entrances, s = 1 when they face the street, -1 when they look to the back; wall = z of the wall behind the entrances.
 * Path along the entrances, connections to the street, everything else goes to feats().
 */
function grounds(Y, c, E, xs, s, wall, S, r) {
  const Z = Y.b.d / 2,
    F = s > 0 ? Z - E.z1 : E.z0 + Z,
    p = (Y.path ||= r.pick(S.fresh ? PATH : [PATH[1], PATH[1], PATH[4], PATH[0]])),
    P = (x0, z0, x1, z1) => area(Y, x0, Math.min(z0, z1), x1, Math.max(z0, z1), p[0], { hex: p[1] }),
    e = s > 0 ? E.z1 : E.z0,
    pw = clamp(F * 0.42, 1.4, 2.6),
    g = F > 5.5 ? Math.min(1.8, (F - pw) * 0.3) : 0.15,
    a = e + s * g,
    z = e + s * (g + pw),
    lo = Math.min(...xs) - 1.4,
    hi = Math.max(...xs) + 1.4;
  const beds = (x0, x1) => {
    if (x1 - x0 > 2.5 && Math.abs(a - wall) > 1.3)
      job(Y, r, (mb, lod, r) => {
        if (lod) return;
        const n = Math.floor((x1 - x0) / 2.1);
        for (let i = 0; i < n; i++) {
          const k = r.next(),
            y = r.next();
          if (k < 0.7)
            prop(mb, k < 0.35 ? 'bush_a' : 'bush_b', x0 + 1 + i * 2.1, 0, wall + s * 1.0, y * 6, 0.8 + 0.3 * y);
        }
      });
  };
  const T = xs.slice().sort((m, n) => m - n);
  let q = lo;
  for (const x of T) {
    P(x - 1.3, wall, x + 1.3, a);
    beds(q, x - 1.6);
    q = x + 1.6;
  }
  if (s > 0) {
    P(lo, a, hi, z);
    const n = c.x1 - c.x0 > 52 ? 2 : 1,
      G = [];
    for (let i = 0; i < n; i++) {
      const x = n > 1 ? (i ? T[T.length - 1] : T[0]) : r.pick(T),
        w = r.pick([2.4, 2.8, 3.4]);
      if (G.some((m) => Math.abs(m[0] - x) < 6)) continue;
      G.push([x, w]);
      P(x - w / 2, z, x + w / 2, Z);
      Y.gates.push([x - w / 2, x + w / 2]);
    }
    G.sort((m, n) => m[0] - n[0]);
    let x = c.x0;
    for (const [m, w] of G) {
      feats(Y, { x0: x, x1: m - w / 2, z0: z, z1: Z }, S, r, { street: true });
      x = m + w / 2;
    }
    feats(Y, { x0: x, x1: c.x1, z0: z, z1: Z }, S, r, { street: true });
    feats(Y, { x0: c.x0, x1: c.x1, z0: -Z, z1: E.z0 - 0.3 }, S, r);
    for (const [m, n] of [
      [c.x0, lo],
      [hi, c.x1],
    ])
      lawn(Y, { x0: m + 0.3, x1: n - 0.3, z0: E.z1 + 0.4, z1: z - 0.2 }, S, r, { bench: false });
  } else {
    const L = E.x0 - c.x0,
      R = c.x1 - E.x1,
      right = R >= L,
      m = Math.max(L, R),
      w = clamp(m * 0.7, 1.4, 3),
      x = right ? E.x1 + (m - w) * 0.55 : E.x0 - (m - w) * 0.55 - w;
    P(Math.min(lo, x), z, Math.max(hi, x + w), a);
    P(x, a, x + w, Z);
    Y.gates.push([x, x + w]);
    feats(Y, { x0: right ? c.x0 : x + w, x1: right ? x : c.x1, z0: E.z1 + 0.3, z1: Z }, S, r, { street: true });
    if (right ? c.x1 - x - w > 1.2 : x - c.x0 > 1.2)
      lawn(Y, { x0: right ? x + w + 0.1 : c.x0, x1: right ? c.x1 : x - 0.1, z0: -Z + 0.3, z1: Z - 0.8 }, S, r, {
        bench: false,
      });
    feats(Y, { x0: c.x0, x1: c.x1, z0: -Z, z1: z }, S, r);
  }
  for (const [m, n] of [
    [c.x0, E.x0],
    [E.x1, c.x1],
  ])
    if (n - m > 3 && !(s < 0 && (n === c.x1) === c.x1 - E.x1 >= E.x0 - c.x0))
      lawn(Y, { x0: m + 0.3, x1: n - 0.6, z0: E.z0, z1: E.z1 }, S, r, { bench: false });
  job(Y, r, (mb, lod) => {
    for (const x of n2(lo, hi, 26)) prop(mb, 'lamp_slim', x, 0, z + s * 0.35, 0);
    if (lod) return;
    const x = hi + 1.95;
    if (x < c.x1 - 1.4) board(mb, x, a + s * pw * 0.5, S, s > 0 ? 0 : Math.PI);
  });
}
const n2 = (a, b, step) => {
  const n = Math.max(1, Math.round((b - a) / step));
  return Array.from({ length: n }, (_, i) => a + ((i + 0.72) * (b - a)) / n);
};
/** Notice board with a small roof. */
function board(mb, x, z, S, yaw) {
  K.at(mb, x, 0, z, yaw, () => {
    mb.use(0x8f6a4a, M.WOOD);
    for (const s of [-0.95, 0.95]) mb.cbox(s, 0, 0, 0.09, 2, 0.09, 'xXzZ');
    mb.cbox(0, 0.85, 0, 1.8, 1, 0.07, 'yYzZ');
    mb.use(mixHex(S.acc, 0x3a4660, 0.2), M.PLAIN).cbox(0, 2, 0, 2.3, 0.08, 0.5, 'xXyYzZ');
    [0xf8f6f0, 0xf7e07a, 0xbfe0f0, 0xf6d0d8, 0xf8f6f0].forEach((c, i) =>
      mb
        .use(c, M.PLAIN)
        .box(-0.78 + i * 0.32, 1 + (i % 2) * 0.14, 0.06, -0.54 + i * 0.32, 1.42 + (i % 3) * 0.1, 0.06, 'Z'),
    );
  });
}
/** Ground plate with all planned areas, edge along the street, then every job. */
function drawYard(mb, Y, S, lod, r) {
  const b = Y.b,
    X = b.w / 2,
    Z = b.d / 2,
    k = r.pick(['none', 'hedge', 'hedge', 'pipe', 'none']),
    base = r.chance(0.12) && !S.fresh ? { kind: 'soil', hex: 0xc9b892 } : { kind: 'grass' },
    sd = r.uint(),
    T = new Rng(sd);
  const lot = lotLife(b, mb, lod, {
    open: 'mix',
    ...base,
    yards: Y.A,
    front: Y.gates.length ? Y.gates.map(([x0, x1]) => ({ x0, x1, maxDepth: Y.maxDepth ?? 3 })) : false,
  });
  if (k !== 'none')
    K.fence(
      mb,
      [
        [-X + 0.4, Z - 0.42],
        [X - 0.4, Z - 0.42],
      ],
      0,
      {
        kind: k,
        h: k === 'hedge' ? 0.85 : 0.8,
        hex: k === 'hedge' ? T.pick([0x5ba35a, 0x6fb45c, 0x4f9a5f]) : 0xf2f2ee,
        gates: [...Y.gates, ...Y.open, ...lot.gates].map(([p, q]) => [p + X - 0.55, q + X - 0.25]),
      },
      lod,
    );
  if (b.drop > 1.4) K.fenceLot(mb, b, { kind: 'pipe', h: 1, sides: 'rbl', inset: 0.32, hex: 0xe3e8ea }, lod);
  for (const f of Y.D) f(mb, lod);
}

// ================================================================================================ plans shared by build and far
/** Slab record with defaults. */
const vol = (b, S, o) => {
  const g = o.front === 'gallery';
  return {
    id: 0,
    x: 0,
    z: 0,
    yaw: 0,
    D: 8.6,
    fl: b.floors,
    fh: b.floorH,
    base: g ? 0.2 : 0.9,
    n: Math.max(1, Math.round(o.L / 13.5)),
    front: 'stair',
    depF: 1.5,
    depB: 1.3,
    num: S.num,
    bot: -b.drop,
    ...o,
  };
};
/** Reach of the entrance side in front of the core wall that the path has to respect. */
const reach = (V, S) =>
  V.front === 'gallery'
    ? V.depF + (V.core === undefined ? 0.2 : 3.4)
    : (V.bay ?? S.bay) === 'lift'
      ? 4.7
      : BAYD[V.bay ?? S.bay] + 0.1;
/** Puts a slab parallel to the street. s = 1 entrances to the street, -1 to the back. k = share of the free depth in front. Returns its yard entry { c, E, xs, s, wall }. */
function parallel(b, S, V, s, k, c = { x0: -b.w / 2, x1: b.w / 2 }) {
  const Z = b.d / 2,
    dF = reach(V, S),
    free = b.d - V.D - V.depB - dF,
    F = s > 0 ? clamp(free * k, 3.4, free - 1) : clamp(free * (1 - k), 2.8, free - 1.5);
  V.yaw = s > 0 ? 0 : Math.PI;
  V.z = s > 0 ? Z - F - dF - V.D / 2 : -Z + F + dF + V.D / 2;
  const L = V.L / 2,
    xs =
      V.front === 'gallery'
        ? [V.core === undefined ? -s * (L - 2) + V.x : V.x + s * (clamp(V.L * V.core, 3.2, V.L - 3.2) - L + 0.75)]
        : Array.from({ length: V.n }, (_, i) => V.x - L + ((i + 0.5) * V.L) / V.n);
  return {
    c,
    s,
    xs,
    wall: V.z + (s * V.D) / 2 + (V.front === 'gallery' ? s * dF : 0),
    E: {
      x0: V.x - L - (V.escape ? 2.6 : 0),
      x1: V.x + L + (V.escape ? 2.6 : 0),
      z0: V.z - V.D / 2 - (s > 0 ? V.depB : dF),
      z1: V.z + V.D / 2 + (s > 0 ? dF : V.depB),
    },
  };
}
/** Box of a slab for the far levels. */
function farBox(V) {
  const t = Math.abs(Math.sin(V.yaw)) > 0.5,
    a = V.D + V.depB + (V.front === 'gallery' ? V.depF : 0),
    o = (V.front === 'gallery' ? V.depF : 0) / 2 - V.depB / 2;
  return [
    V.x + Math.sin(V.yaw) * o,
    V.z + Math.cos(V.yaw) * o,
    t ? a : V.L,
    t ? V.L : a,
    V.y0 || 0,
    (V.y0 || 0) + V.base + V.fl * V.fh + 0.4,
  ];
}
/** Stair tower of a gallery slab as a far box. */
function farTower(V) {
  const x = clamp(V.L * V.core, 3.2, V.L - 3.2) - V.L / 2,
    z = V.D / 2 + V.depF + 1.7,
    s = Math.sin(V.yaw),
    c = Math.cos(V.yaw),
    t = Math.abs(s) > 0.5,
    y = V.y0 || 0;
  return [V.x + x * c + z * s, V.z - x * s + z * c, t ? 3.4 : 5.6, t ? 5.6 : 3.4, y, y + V.base + V.fl * V.fh + 3.2];
}
/** Archetype from a plan(b, S, r) -> { vols, yards (entries for grounds), lay(Y, r), extra(mb, lod), boxes, fac }. */
function type(o, plan) {
  const get = (b, rng) => {
    const S = style(b, rng),
      r = S.r('plan');
    return [S, plan(b, S, r)];
  };
  return {
    floorH: 2.7,
    int: [0, 1],
    ...o,
    build(b, mb, lod, rng) {
      const [S, p] = get(b, rng);
      mb.setSeed(S.seed);
      if (lod < 2) {
        const Y = yard(b),
          r = S.r('yard');
        Y.maxDepth = p.maxDepth;
        for (const y of p.yards || []) grounds(Y, y.c, y.E, y.xs, y.s, y.wall, S, r);
        p.lay?.(Y, r);
        drawYard(mb, Y, S, lod, S.r('edge'));
      } else if (!(p.vols || []).length) K.lotBase(b, mb, 2, { kind: 'grass', hex: 0xb4cf96, open: 'mix' });
      /* a park has no house: its lawn and paths in one colour */ for (const V of p.vols || []) slab(mb, V, S, lod);
      p.extra?.(mb, lod);
    },
    far(b, rng) {
      const [S, p] = get(b, rng),
        B = p.boxes || [
          ...p.vols.map(farBox),
          ...(p.vols.length < 3
            ? p.vols
                .filter((V) => V.front === 'gallery' && V.core !== undefined && V.fl > 5)
                .slice(0, 1)
                .map(farTower)
            : []),
        ];
      return { color: S.wall, roof: S.roof, fac: p.fac ?? FAR.BALCONY, boxes: B.length > 3 ? merge(B) : B };
    },
  };
}
/** At most three boxes: neighbours are joined. */
function merge(B) {
  const n = Math.ceil(B.length / 3),
    o = [];
  for (let i = 0; i < B.length; i += n) {
    const g = B.slice(i, i + n),
      x0 = Math.min(...g.map((q) => q[0] - q[2] / 2)),
      x1 = Math.max(...g.map((q) => q[0] + q[2] / 2)),
      z0 = Math.min(...g.map((q) => q[1] - q[3] / 2)),
      z1 = Math.max(...g.map((q) => q[1] + q[3] / 2));
    o.push([(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, 0, g.reduce((s, q) => s + q[5], 0) / g.length]);
  }
  return o;
}
const DZ = (w, o) => ({ DANCHI: w, ...o });

// ---- 1. walk-up slab, 2. rows of slabs across the street
const walkup = type(
  { id: 'danchi_walkup', zh: '五层阶梯式板楼', zones: DZ(1), w: [43, 112], d: [21, 40], floors: [4, 5] },
  (b, S, r) => {
    const s = r.chance(0.55) ? 1 : -1,
      k = r.f(0.35, 0.7),
      D = r.f(8, 9.4),
      two = b.w > 72 && r.chance(0.55),
      vols = [],
      yards = [];
    let x = -b.w / 2;
    const cut = two ? r.f(0.4, 0.6) : 1,
      bay = r.chance(0.7) ? S.bay : 'open';
    for (let i = 0; i < (two ? 2 : 1); i++) {
      const e = i || !two ? b.w / 2 : -b.w / 2 + b.w * cut,
        m = s > 0 ? r.f(3, 7) : r.f(4.4, 8),
        L = e - x - m,
        V = vol(b, S, {
          id: i,
          L,
          D,
          x: (x + e) / 2 + (s > 0 ? r.f(-0.3, 0.3) * m : -0.18 * m),
          num: S.num + i,
          bay,
          base: bay === 'window' ? 0.55 : 0.9,
          fl: b.floors,
        });
      yards.push(parallel(b, S, V, s, clamp(k + (i ? r.f(-0.25, 0.25) : 0), 0.3, 0.75), { x0: x, x1: e }));
      vols.push(V);
      x = e;
    }
    return { vols, yards, maxDepth: Math.min(...yards.map((y) => b.d / 2 - y.E.z1)) - 0.4 };
  },
);
const rows = type(
  { id: 'danchi_rows', zh: '山墙临街行列式住宅', zones: DZ(0.9), w: [43, 112], d: [24, 44], floors: [4, 6] },
  (b, S, r) => {
    const D = r.f(7.8, 8.8),
      dir = r.sign(),
      n = clamp(Math.floor((b.w + 6) / (D + r.f(14, 19))), 2, 5),
      step = b.w / n,
      bay = S.bay,
      vols = [],
      Z = b.d / 2,
      set = r.f(1.2, Math.max(1.3, Math.min(4, b.d - 24))),
      jag = r.f(0, Math.max(0, Math.min(3, b.d - 25))),
      y1 = bay === 'window' ? 0.55 : 0.9;
    for (let i = 0; i < n; i++) {
      const j = i % 2 ? jag : 0,
        L = b.d - set - 1.2 - jag;
      vols.push(
        vol(b, S, {
          id: i,
          L,
          D,
          x: -b.w / 2 + step * (i + 0.5) - dir * step * 0.16,
          z: Z - set - j - L / 2,
          yaw: (dir * Math.PI) / 2,
          num: S.num + i,
          bay,
          base: y1,
          n: Math.max(1, Math.round(L / 13)),
          fl: b.floors - (r.chance(0.2) ? 1 : 0),
        }),
      );
    }
    return {
      vols,
      maxDepth: set + 2,
      lay(Y, r) {
        const p = r.pick(S.fresh ? PATH : [PATH[1], PATH[4], PATH[0]]),
          dF = reach(vols[0], S),
          P = (x0, z0, x1, z1) => area(Y, Math.min(x0, x1), z0, Math.max(x0, x1), z1, p[0], { hex: p[1] });
        vols.forEach((V, i) => {
          const f = V.x + (dir * D) / 2,
            a = f + dir * (dF + 0.5),
            e = a + dir * 2.3,
            end =
              dir > 0
                ? i < n - 1
                  ? vols[i + 1].x - D / 2 - 1.5
                  : b.w / 2
                : i
                  ? vols[i - 1].x + D / 2 + 1.5
                  : -b.w / 2;
          P(a, -Z + 1, e, Z);
          Y.gates.push([Math.min(a, e), Math.max(a, e)]);
          for (let k = 0; k < V.n; k++) {
            const z = V.z - V.L / 2 + ((k + 0.5) * V.L) / V.n;
            P(f, z - 1.2, a, z + 1.2);
          }
          const q = { x0: Math.min(e, end) + 0.2, x1: Math.max(e, end) - 0.2 },
            w = q.x1 - q.x0,
            cut = r.f(-0.25, 0.25) * b.d;
          if (w > 5) {
            feats(Y, { ...q, z0: cut + 0.2, z1: Z }, S, r, { street: true });
            feats(Y, { ...q, z0: -Z, z1: cut - 0.2 }, S, r);
          } else if (w > 1.2) lawn(Y, { ...q, z0: -Z + 0.5, z1: Z - 0.8 }, S, r, { bench: false });
          job(Y, r, (mb, lod) => {
            prop(mb, 'lamp_slim', e + dir * 0.3, 0, Z - 3, 0);
            if (!lod && !i) board(mb, f + dir * 1.5, Z - 1.4, S, 0);
          });
        });
        const x0 = dir > 0 ? -b.w / 2 : vols[n - 1].x + D / 2 + 1.5,
          x1 = dir > 0 ? vols[0].x - D / 2 - 1.5 : b.w / 2;
        if (x1 - x0 > 1.3) lawn(Y, { x0: x0 + 0.2, x1: x1 - 0.2, z0: -Z + 0.5, z1: Z - 0.8 }, S, r, { bench: false });
      },
    };
  },
);

// ---- 3. long gallery slab, 4. twin corridor slab
const gallery = type(
  {
    id: 'danchi_gallery',
    zh: '外廊式长板高层',
    zones: DZ(0.9, { RES_HIGH: 0.08 }),
    w: [43, 112],
    d: [22, 48],
    floors: [8, 14],
    floorH: 2.75,
  },
  (b, S, r) => {
    const s = r.chance(0.5) ? 1 : -1,
      m = r.f(4.5, 9),
      L = b.w - m - 2.6,
      D = r.f(8.4, 9.8),
      step = b.w > 60 && r.chance(0.5),
      core = r.pick([0.12, 0.3, 0.5, 0.7, 0.88]),
      kinds = { roof: r.pick(['plain', 'rail', 'slab']), gable: S.gable, core, front: 'gallery', escape: undefined },
      vols = [],
      k = r.f(0.35, 0.65);
    const V = vol(b, S, {
      ...kinds,
      L,
      D,
      x: s > 0 ? r.f(-0.2, 0.2) * m : -0.12 * m,
      n: Math.max(3, Math.round(L / 12.4)),
    });
    if (r.chance(0.55)) {
      V.paint = (f) => mixHex(S.railHex, S.acc, f % 5 === 4 || f === 0 ? 0.55 : 0);
      V.scheme = 'floor';
    }
    const y = parallel(b, S, V, s, k);
    if (step) {
      const cut = r.f(0.55, 0.72),
        A = {
          ...V,
          L: L * cut - 0.04,
          x: V.x - (L * (1 - cut)) / 2 - 0.02,
          inner: s > 0 ? 'r' : 'l',
          escape: s > 0 ? 'l' : 'r',
        },
        B = {
          ...V,
          id: 1,
          L: L * (1 - cut) - 0.04,
          x: V.x + (L * cut) / 2 + 0.02,
          fl: Math.max(5, V.fl - r.i(2, 4)),
          core: undefined,
          inner: s > 0 ? 'l' : 'r',
        };
      for (const q of [A, B]) q.n = Math.max(1, Math.round(q.L / 12.4));
      A.core = core < 0.5 ? 0.35 : 0.7;
      vols.push(A, B);
      y.xs = [A.x + s * (A.L * A.core - A.L / 2 + 0.75)];
      for (const q of vols) if (q.roof === 'slab') q.roof = 'plain';
      y.E.x0 -= 2.6;
    } else {
      V.escape = r.pick(['l', 'r']);
      y.E.x0 -= (V.escape === 'l') === s > 0 ? 2.6 : 0;
      y.E.x1 += (V.escape === 'r') === s > 0 ? 2.6 : 0;
      vols.push(V);
    }
    return { vols, yards: [y], maxDepth: b.d / 2 - y.E.z1 - 0.4 };
  },
);
const twin = type(
  {
    id: 'danchi_twin',
    zh: '双廊井式高层',
    zones: DZ(0.7, { RES_HIGH: 0.12 }),
    w: [30, 112],
    d: [27, 50],
    floors: [9, 14],
    floorH: 2.75,
  },
  (b, S, r) => {
    const Z = b.d / 2,
      D = clamp((b.d - 15) / 2.6, 5.4, 8.4),
      gap = clamp(b.d - 2 * (D + 2.8) - 5.4, 2.6, 5),
      W = gap + 3,
      L = b.w - r.f(5, 9),
      T = 2 * (D + 1.3) + W,
      zc = Z - Math.min(4 + r.f(0, 3), b.d - T - 0.8) - T / 2,
      o = {
        L,
        D,
        front: 'gallery',
        lite: true,
        eco: true,
        roof: 'plain',
        n: Math.max(2, Math.round(L / 12)),
        galHex: mixHex(S.wall, 0xffffff, 0.3),
        parapet: 1,
      };
    if (r.chance(0.6)) {
      o.scheme = 'col';
      const a = r.i(2, 3);
      o.paint = (f, c) => (c % a === 0 ? mixHex(S.railHex, S.acc, 0.6) : S.railHex);
    }
    const drop = r.chance(0.4) ? 2 : 0,
      A = vol(b, S, { ...o, id: 0, z: zc + (W + D) / 2, yaw: Math.PI, fl: b.floors - drop }),
      B = vol(b, S, { ...o, id: 1, z: zc - (W + D) / 2, yaw: 0 }),
      cx = r.pick([-1, 0, 1]) * L * 0.18,
      H = B.base + B.fl * B.fh,
      X = L / 2,
      zf = A.z + D / 2 + 1.3;
    return {
      vols: [A, B],
      maxDepth: Z - zf - 0.4,
      boxes: [farBox(A), farBox(B), [cx, zc, 6.4, W - 3.2, 0, H + 3.4]],
      lay(Y, r) {
        const g = r.sign(),
          x = g * (b.w / 2 - 1.2),
          p = r.pick(PATH),
          a = zc - W / 2 + 0.5,
          e = zc + W / 2 - 0.5;
        area(Y, -X, a, X, e, 'concrete');
        area(Y, -b.w / 2 + 0.4, zf + 0.4, b.w / 2 - 0.4, zf + 2.4, p[0], { hex: p[1] });
        for (const t of [-1, 1])
          area(Y, t > 0 ? X : -b.w / 2 + 0.4, zc - 1.5, t > 0 ? b.w / 2 - 0.4 : -X, zf + 2.4, p[0], { hex: p[1] });
        const gx = clamp(x - g * 4, -b.w / 2 + 2, b.w / 2 - 2);
        area(Y, gx - 1.5, zf + 2.4, gx + 1.5, Z, p[0], { hex: p[1] });
        Y.gates.push([gx - 1.5, gx + 1.5]);
        feats(Y, { x0: -b.w / 2, x1: gx - 1.5, z0: zf + 2.4, z1: Z }, S, r, { street: true });
        feats(Y, { x0: gx + 1.5, x1: b.w / 2, z0: zf + 2.4, z1: Z }, S, r, { street: true });
        feats(Y, { x0: -b.w / 2, x1: b.w / 2, z0: -Z, z1: B.z - D / 2 - 1.6 }, S, r);
      },
      extra(mb, lod) {
        if (lod === 2) {
          mb.use(S.wall2, S.mat).box(cx - 3.2, -b.drop, zc - W / 2 + 1.6, cx + 3.2, H + 3.4, zc + W / 2 - 1.6, 'xXYzZ');
          return;
        }
        const q = { x0: cx - 3.2, x1: cx + 3.2, z0: zc - W / 2 + 1.5, z1: zc + W / 2 - 1.5 },
          c = mixHex(S.wall2, S.acc, 0.3); // lift core between the corridors, bridges, end frames
        mb.use(c, S.mat)
          .box(q.x0, 0, q.z0, q.x0, H + 3.4, q.z1, 'x')
          .box(q.x1, 0, q.z0, q.x1, H + 3.4, q.z1, 'X')
          .box(q.x0, H, q.z0, q.x1, H + 3.4, q.z0, 'z')
          .box(q.x0, H - drop * B.fh, q.z1, q.x1, H + 3.4, q.z1, 'Z');
        mb.use(0xdfe3e4, M.CONCRETE).box(
          q.x0 - 0.15,
          H + 3.4,
          q.z0 - 0.15,
          q.x1 + 0.15,
          H + 3.6,
          q.z1 + 0.15,
          'xXyYzZ',
        );
        for (const t of [-1, 1])
          for (let f = 2; f < B.fl - drop; f += 3) {
            const x = t * (X - 0.9),
              y = B.base + f * B.fh;
            mb.use(0xdfe3e4, M.CONCRETE).box(x - 0.7, y - 0.2, q.z0 + 0.06, x + 0.7, y - 0.02, q.z1 - 0.06, 'xXyY');
            if (!lod) {
              mb.use(S.railHex, M.METAL_PANEL);
              for (const e of [-0.64, 0.64])
                K.sheet(
                  mb,
                  [
                    [x + e, q.z0 + 0.06],
                    [x + e, q.z1 - 0.06],
                  ],
                  y,
                  y + 1.05,
                );
            }
          }
        if (!lod) {
          mb.use(S.acc, M.METAL_PANEL);
          for (const t of [-1, 1]) {
            const x = t * (X - 0.5);
            mb.box(x - 0.2, 3.0, zc - W / 2 + 0.2, x + 0.2, 3.5, zc + W / 2 - 0.2, 'xXyYzZ');
          }
          number(mb, S.num, cx, H + 0.9 - drop * B.fh, q.z1 + 0.03, 1.9, S.numHex, 0);
        }
      },
    };
  },
);

// ---- 5. renovated colourful slab
const renov = type(
  {
    id: 'danchi_renov',
    zh: '翻新彩色板楼',
    zones: DZ(1.1),
    w: [43, 112],
    d: [22, 42],
    floors: [5, 11],
    int: [0.45, 1],
  },
  (b, S, r) => {
    const s = r.chance(0.5) ? 1 : -1,
      m = r.f(4.4, 9),
      L = b.w - m,
      hi = b.floors > 6,
      D = r.f(8, 9),
      pal = r.pick([
        [0xf0b8a0, 0xf6dca0, 0xbfe0c8, 0xa9d0e8],
        [0x7fc0c4, 0xa8d8d0, 0xf4efe0, 0xf2c98a],
        [0xe58f7a, 0xf4efe6, 0xf0b98a, 0xf4efe6],
        [0x8fb8e0, 0xf4f1ea, 0xc9def0, 0xf4f1ea],
        [0xf2c94a, 0xf4f1ea, 0x9fd0b8, 0xf4f1ea],
        [0xc8a8d8, 0xf0d0dc, 0xf6e7c8, 0xb8cfe8],
      ]),
      sch = r.pick(['floor', 'col']);
    S.wall = r.chance(0.6) ? 0xf5f2ea : mixHex(pal[1], 0xf6f3ec, 0.6);
    S.mat = M.PLASTER;
    S.rail = r.pick(['panel', 'panel', 'glass', 'wall']);
    S.acc = pal[0];
    S.acc2 = pal[2];
    S.worn = 0;
    S.gable = r.pick(['stripes', 'full', 'disc', 'stripe']);
    S.fresh = true;
    const V = vol(b, S, {
      L,
      D,
      x: s > 0 ? 0 : -0.15 * m,
      scheme: sch,
      join: sch === 'floor',
      front: hi ? 'gallery' : 'stair',
      core: r.pick([0.2, 0.5, 0.8]),
      bay: r.pick(['lift', 'lift', 'glass']),
      roof: r.pick(['gable', 'plain', 'rail', 'plain']),
      roofHex: mixHex(pal[0], 0x7f93a8, 0.45),
      rise: 1.9,
      galHex: 0xf4f1ea,
      bayHex: mixHex(pal[3], 0xffffff, 0.25),
      n: Math.max(2, Math.round(L / (hi ? 12.4 : 14.5))),
    });
    const off = r.i(0, 3);
    V.paint =
      sch === 'floor' ? (f) => mixHex(pal[0], pal[2], clamp(f / (V.fl - 1), 0, 1)) : (f, c) => pal[(c + off) % 4];
    const y = parallel(b, S, V, s, r.f(0.4, 0.7));
    return {
      vols: [V],
      yards: [y],
      maxDepth: b.d / 2 - y.E.z1 - 0.4,
      extra(mb, lod) {
        if (lod || !V.depB) return;
        const H = V.base + V.fl * V.fh;
        K.at(mb, V.x, 0, V.z, V.yaw, () =>
          K.onSide(mb, { x0: -L / 2, x1: L / 2, z0: -D / 2, z1: D / 2 }, 'b', (l) => {
            const u = l / V.n,
              z = V.depB + 0.02;
            mb.use(0xf6f3ec, M.METAL_PANEL);
            for (let i = 0; i <= V.n; i++) {
              const x = clamp(i * u, 0.2, l - 0.2);
              mb.box(x - 0.16, 0, z, x + 0.16, H + 0.45, z + 0.3, 'xXzZY');
            }
            mb.box(0.36, H + 0.13, z + 0.02, l - 0.36, H + 0.4, z + 0.28, 'yYzZ');
          }),
        );
      },
    }; // steel frame in front of the balconies (earthquake reinforcement)
  },
);

/** Plant hanging over a planter edge: a pointed sheet with a rounded top, 6 triangles. */
function trail(mb, x, y, h, w, z) {
  const o = 0.13;
  mb.quad(
    [x - w, y - h * 0.55, z + o * 0.6],
    [x + w, y - h * 0.55, z + o * 0.6],
    [x + w * 0.85, y, z + o],
    [x - w * 0.85, y, z + o],
  );
  mb.tri([x - w * 0.3, y - h, z], [x + w, y - h * 0.55, z + o * 0.6], [x - w, y - h * 0.55, z + o * 0.6]);
  mb.quad(
    [x - w * 0.85, y, z + o],
    [x + w * 0.85, y, z + o],
    [x + w * 0.6, y + 0.05, z - 0.3],
    [x - w * 0.6, y + 0.05, z - 0.3],
  );
}
// ---- 6. stepped terraces
const terrace = type(
  { id: 'danchi_terrace', zh: '退台式住宅', zones: DZ(0.7), w: [40, 112], d: [22, 44], floors: [4, 8], floorH: 2.8 },
  (b, S, r) => {
    const Z = b.d / 2,
      fl = b.floors,
      fh = b.floorH,
      top = r.f(6.6, 8),
      front = Math.min(r.f(3.8, 6), b.d - 18 > 5 ? 6 : 4),
      st = clamp((b.d - 3 - front - top) / (fl - 1), 1.1, 2.7),
      base = 0.6,
      L = b.w - r.f(3.6, 8),
      u = L / Math.max(4, Math.round(L / 7.2)),
      nu = Math.round(L / u),
      Zf = Z - front,
      zb = Zf - st * (fl - 1) - top,
      F = [];
    let a = 0,
      e = nu,
      z = Zf;
    const side = r.chance(0.6),
      green = r.chance(0.7),
      tile = r.pick([M.TILE_SMALL, M.PLASTER, S.mat]),
      hex = S.fresh ? S.wall : mixHex(S.wall, 0xd8b898, 0.3),
      pots = r.uint(),
      rk = r.pick(['wall', 'half', 'glass']);
    for (let f = 0; f < fl; f++) {
      F.push({ x0: -L / 2 + a * u, x1: -L / 2 + e * u, z, y: base + f * fh, a, e });
      z -= st;
      if (side && e - a > 4 && f && r.chance(0.5)) {
        if (r.chance(0.5)) a++;
        else e--;
        if (e - a > 6 && r.chance(0.4)) a++;
      }
    }
    const H = base + fl * fh,
      back = r.chance(0.5) ? M.GALLERY : S.win,
      xe = -L / 2 + u * r.i(1, nu - 1),
      mid = F[Math.floor(fl / 2)];
    return {
      boxes: [
        [0, (zb + F[0].z) / 2, L, F[0].z - zb, 0, base + fh * Math.ceil(fl / 3)],
        [
          (mid.x0 + mid.x1) / 2,
          (zb + mid.z) / 2,
          mid.x1 - mid.x0,
          mid.z - zb,
          base + fh * Math.ceil(fl / 3),
          base + fh * Math.ceil((fl * 2) / 3),
        ],
        [
          (F[fl - 1].x0 + F[fl - 1].x1) / 2,
          (zb + F[fl - 1].z) / 2 + st / 2,
          F[fl - 1].x1 - F[fl - 1].x0,
          F[fl - 1].z - zb + st,
          base + fh * Math.ceil((fl * 2) / 3),
          H + 0.5,
        ],
      ],
      maxDepth: front - 1.6,
      lay(Y, r) {
        const p = r.pick(PATH),
          c = clamp(xe, -b.w / 2 + 3, b.w / 2 - 3);
        area(Y, -L / 2, Zf, L / 2, Zf + 1.4, p[0], { hex: p[1] });
        area(Y, c - 1.4, Zf, c + 1.4, Z, p[0], { hex: p[1] });
        Y.gates.push([c - 1.4, c + 1.4]);
        feats(Y, { x0: -b.w / 2, x1: c - 1.4, z0: Zf + 1.5, z1: Z }, S, r, { street: true });
        feats(Y, { x0: c + 1.4, x1: b.w / 2, z0: Zf + 1.5, z1: Z }, S, r, { street: true });
        if (zb + Z > 1.5) feats(Y, { x0: -b.w / 2, x1: b.w / 2, z0: -Z, z1: zb - 0.4 }, S, r);
      },
      extra(mb, lod) {
        const R = new Rng(pots),
          bot = lod === 2 ? -b.drop : 0;
        for (const [f, q] of F.entries()) {
          const y = q.y,
            n = F[f + 1],
            t = y + fh,
            g = f ? y : bot,
            nU = q.e - q.a,
            w2 = f === fl - 1;
          const hx = f % 2 && S.fresh ? S.wall2 : hex;
          mb.use(hx, tile).box(q.x0, g, zb, q.x0, t, q.z, 'x').box(q.x1, g, zb, q.x1, t, q.z, 'X');
          mb.facade(q.x1, zb, q.x0, zb, f ? y : bot, t, back, u, fh, hx);
          mb.use(w2 ? S.roof : lod === 2 && green ? 0x9cc67c : 0xd9cfc0, w2 ? M.ROOF_FLAT : M.PAVING);
          if (w2) {
            if (lod < 2)
              K.parapet(
                mb,
                { x0: q.x0, x1: q.x1, z0: zb, z1: q.z },
                t,
                { h: 0.5, kind: 'coping', hex: hx, roof: S.roof },
                lod,
              );
            else mb.box(q.x0, t, zb, q.x1, t, q.z, 'Y');
          } else {
            mb.box(q.x0, t, n.z, q.x1, t, q.z, 'Y');
            if (n.x0 > q.x0 + 0.1) mb.box(q.x0, t, zb, n.x0, t, n.z, 'Y');
            if (n.x1 < q.x1 - 0.1) mb.box(n.x1, t, zb, q.x1, t, n.z, 'Y');
          }
          if (lod) mb.facade(q.x0, q.z, q.x1, q.z, g, t, M.WIN_HOTEL, u / 2, fh, hx);
          else {
            mb.use(hx, tile).box(q.x0, g, q.z, q.x1, t, q.z, 'Z');
            for (let i = 0; i < nU; i++) {
              const c = q.x0 + (i + 0.5) * u,
                k = [R.next(), R.next(), R.next()],
                m = k[0] < 0.5 ? -1 : 1;
              if (!f && Math.abs(c - clamp(xe, q.x0 + 2.2, q.x1 - 2.2)) < u * 0.5 + 1.9) continue;
              if (f < 2) K.windowGeo(mb, c + m * u * 0.2, y + 0.06, q.z, 2.5, 2.05, { hex: S.frame, sill: false });
              else K.at(mb, c + m * u * 0.2, 0, q.z, 0, () => opening(mb, 0, y + 0.06, 2.5, 2.05, S.frame));
              K.at(mb, c - m * u * 0.26, 0, q.z, 0, () => opening(mb, 0, y + 0.95, 1.4, 1.1, S.frame));
              if (k[1] < S.life) unit(mb, c - m * u * 0.05, y, q.z + 0.1);
              if (k[2] < S.life * 0.5 && st > 1.6 && f) K.laundry(mb, c - 1.4, c + 1.2, y + 1.95, q.z + 0.7, R);
              else if (k[2] > 0.8 && f)
                K.awning(mb, c - u * 0.42, c + u * 0.42, y + fh - 0.3, q.z, {
                  depth: 1.1,
                  drop: 0.35,
                  hex: S.acc,
                  valance: 0.14,
                  rods: false,
                });
              if (k[1] > 0.7 && f && st > 1.4) K.planterPot(mb, c + 1.9, y, q.z + 0.5, 0.17, R);
            }
          }
          if (!w2) {
            const e = lod ? 0.1 : 0.06,
              zo = q.z - (lod === 2 ? 0.35 : e),
              zi = zo - (green ? 0.55 : 0.16);
            if (lod < 2) {
              mb.use(
                rk === 'glass' && !green ? mixHex(S.acc, 0xc9e4f4, 0.7) : hx,
                rk === 'glass' && !green ? M.GLASS : tile,
              ).box(q.x0 + e, t, zi, q.x1 - e, t + (green ? 0.6 : 1.05), zo, green ? 'xXzZ' : 'xXYzZ');
              if (green) {
                mb.use([0x7fbf63, 0x6fb45c, 0x8cc66e][f % 3], M.LEAVES).box(
                  q.x0 + e + 0.08,
                  t + 0.2,
                  zi + 0.08,
                  q.x1 - e - 0.08,
                  t + 0.95,
                  zo - 0.06,
                  'xXYzZ',
                );
                if (!lod)
                  for (let i = 0; i < nU; i++) {
                    const c = clamp(q.x0 + (i + R.f(0.2, 0.8)) * u, q.x0 + 1.5, q.x1 - 1.5),
                      n2 = R.i(3, 6),
                      hue = R.pick([0x8cc66e, 0x6fb45c, 0x7fbf63, 0xf2a9c0]);
                    mb.use(hue, M.LEAVES);
                    for (let j = 0; j < n2; j++) {
                      const X = c + (j - (n2 - 1) / 2) * 0.42,
                        h = R.f(0.25, 1.25) * (1 - Math.abs(j / (n2 - 1) - 0.5)),
                        w = R.f(0.24, 0.34);
                      trail(mb, X, t + 0.98 + 0.02 * (j % 2), h + 0.35, w, zo + 0.02 + 0.045 * (j % 3));
                    }
                  }
              }
            }
            if (!lod) {
              mb.use(mixHex(hx, 0xffffff, 0.3), tile);
              for (let i = Math.max(1, n.a - q.a); i < Math.min(nU, n.e - q.a + 1); i++) {
                const x = q.x0 + i * u;
                if (x > n.x0 + 0.2 && x < n.x1 - 0.2) mb.box(x - 0.08, t, n.z, x + 0.08, t + 1.9, zi - 0.02, 'xXYZ');
              }
            }
          }
        }
        if (lod === 2) return;
        const q = F[fl - 1];
        K.at(mb, 0, 0, F[0].z, 0, () => {
          const x = clamp(xe, F[0].x0 + 2.2, F[0].x1 - 2.2);
          K.entrance(
            mb,
            x,
            0,
            0.12,
            { kind: 'apartment', w: 2.4, h: 2.4, depth: 1.7, accent: S.acc, wall: S.wall2 },
            S.r('ent'),
            lod,
          );
        });
        mb.use(S.wall2, tile).box(xe - 1.8, H + 0.01, zb + 0.3, xe + 1.8, H + 3, zb + 3.6, 'xXYzZ');
        K.roofClutter(
          mb,
          q.x0 + 0.3,
          zb + 0.3,
          q.x1 - 0.3,
          q.z - 0.3,
          H,
          S.r('rc'),
          { density: 0.25, house: false, avoid: [{ x0: xe - 1.9, x1: xe + 1.9, z0: zb, z1: zb + 3.8 }], hex, max: 6 },
          lod,
        );
        for (const [s, w] of [
          ['l', 'x0'],
          ['r', 'x1'],
        ]) {
          const g = { x0: F[0].x0, x1: F[0].x1, z0: zb, z1: zb + top };
          void w;
          K.onSide(mb, g, s, (l) => {
            const hh = Math.min(
              ...F.filter((p) => (s === 'l' ? p.x0 === F[0].x0 : p.x1 === F[0].x1))
                .slice(-1)
                .map((p) => p.y + fh),
            );
            number(mb, S.num, l / 2, hh - 3.4, lod ? 0.1 : 0.03, 2.3, S.numHex, lod);
          });
        }
      },
    };
  },
);

// ---- 7. staggered slab, 8. courtyard block
const zigzag = type(
  { id: 'danchi_zigzag', zh: '雁行错动板楼', zones: DZ(0.8), w: [43, 112], d: [24, 44], floors: [3, 8] },
  (b, S, r) => {
    const s = r.chance(0.6) ? 1 : -1,
      n = clamp(Math.round((b.w - 6) / r.f(11, 14.5)), 3, 8),
      L = (b.w - 6.4) / n,
      D = r.f(8, 9),
      jog = clamp((b.d - D - 9.5) / 2, 1.2, 3),
      mode = r.i(0, 2),
      vols = [],
      Z = b.d / 2,
      bay = r.pick(['open', 'glass', 'window']),
      warm = r.chance(0.5);
    let zmin = 1e9,
      zmax = -1e9;
    if (warm) {
      S.wall = r.pick([0xe9cdb0, 0xe2b594, 0xf0dcc0, 0xd9b49c]);
      S.mat = M.TILE_SMALL;
      S.railHex = mixHex(S.wall, 0xffffff, 0.55);
      S.wall2 = mixHex(S.wall, 0xc8806a, 0.35);
    }
    const o = Array.from(
        { length: n },
        (_, i) =>
          (mode === 0 ? (i % 2) * 2 - 1 : mode === 1 ? (i / (n - 1)) * 2 - 1 : Math.cos((i / (n - 1)) * Math.PI * 2)) *
          jog *
          0.5,
      ),
      H = Array.from({ length: n }, () => clamp(b.floors - r.i(0, 2), 3, 8));
    for (let i = 1; i < n; i++) if (H[i] === H[i - 1] && r.chance(0.5)) H[i] = clamp(H[i] - 1, 3, 8);
    const dF = bay === 'window' ? 1.6 : 1.25,
      F = s > 0 ? 4.4 : Math.max(1.6 + jog, r.f(2.5, 4)),
      zc = s > 0 ? Z - F - dF - jog / 2 - D / 2 : Z - F - 1.3 - jog / 2 - D / 2;
    for (let i = 0; i < n; i++) {
      const V = vol(b, S, {
        id: i,
        L: L - 0.04,
        D,
        x: -b.w / 2 + 3.2 + L * (i + 0.5),
        z: zc + o[i],
        yaw: s > 0 ? 0 : Math.PI,
        fl: H[i],
        n: 1,
        bay,
        base: 0.6,
        num: i === 0 || i === n - 1 ? S.num : undefined,
        roof: r.chance(0.3) ? 'rail' : 'plain',
        parapet: 0.4 + 0.3 * (i % 2),
        inner: (i ? (s > 0 ? 'l' : 'r') : '') + (i < n - 1 ? (s > 0 ? 'r' : 'l') : ''),
        gable: 'plain',
        gwin: false,
        join: true,
      });
      vols.push(V);
      zmin = Math.min(zmin, V.z - D / 2 - (s > 0 ? 1.3 : dF));
      zmax = Math.max(zmax, V.z + D / 2 + (s > 0 ? dF : 1.3));
    }
    return {
      vols,
      maxDepth: Z - zmax - 0.4,
      yards: [
        {
          c: { x0: -b.w / 2, x1: b.w / 2 },
          E: { x0: -b.w / 2 + 3.2, x1: b.w / 2 - 3.2, z0: zmin, z1: zmax },
          xs: vols.map((V) => V.x),
          s,
          wall: zc + (s * (D + jog)) / 2 - s * jog,
        },
      ],
    };
  },
);
const courtyard = type(
  { id: 'danchi_court', zh: '围合庭院住宅', zones: DZ(0.8), w: [44, 112], d: [28, 48], floors: [4, 8] },
  (b, S, r) => {
    const Z = b.d / 2,
      D = r.f(8, 8.8),
      L = b.w - r.f(3.6, 6),
      zc = -Z + r.f(1.2, 2) + 1.3 + D / 2,
      zf = zc + D / 2,
      wl = Z - 1.4 - r.f(0, 1.5) - zf - 3.2,
      two = b.w > 58 && r.chance(0.65),
      g = r.sign(),
      bay = r.pick(['open', 'window']),
      base = bay === 'window' ? 0.6 : 0.9,
      vols = [
        vol(b, S, { L, D, z: zc, bay, base, eco: true, roof: r.pick(['plain', 'rail', 'slab']), gable: S.gable }),
      ],
      W = [];
    for (const s of two ? [-1, 1] : [g]) {
      const V = vol(b, S, {
        id: vols.length,
        L: wl,
        D: D - 0.6,
        x: s * (L / 2 - 1.3 - (D - 0.6) / 2),
        z: zf + 3.2 + wl / 2,
        yaw: (-s * Math.PI) / 2,
        n: wl > 19 ? 2 : 1,
        bay,
        base,
        num: S.num + vols.length,
        fl: clamp(b.floors + r.i(-2, 1), 4, 8),
        roof: 'plain',
        gwin: false,
        eco: true,
      });
      vols.push(V);
      W.push([s, V]);
    }
    const dF = BAYD[bay],
      x0 = two || g < 0 ? -L / 2 + 1.3 + D - 0.6 + dF : -b.w / 2,
      x1 = two || g > 0 ? L / 2 - 1.3 - D + 0.6 - dF : b.w / 2,
      z0 = zf + dF;
    const pass = r.chance(0.5);
    vols[0].hush = W.map(([, V]) => [V.x - V.D / 2 + L / 2, V.x + V.D / 2 + L / 2]);
    vols[0].span = [two || g < 0 ? x0 + L / 2 + 0.4 : 0, two || g > 0 ? x1 + L / 2 - 0.4 : L];
    vols[0].n = Math.max(1, Math.min(vols[0].n, Math.floor((vols[0].span[1] - vols[0].span[0]) / 7)));
    return {
      vols,
      maxDepth: 4,
      lay(Y, r) {
        const p = r.pick(PATH),
          P = (a, c, d, e) => area(Y, a, c, d, e, p[0], { hex: p[1] });
        P(x0, z0 + 0.2, x1, z0 + 2.4);
        const V = vols[0];
        for (let i = 0; i < V.n; i++) {
          const x = V.x - L / 2 + stairX(V, L, i);
          P(x - 1.2, zf, x + 1.2, z0 + 0.2);
        }
        for (const [s, V] of W) {
          const a = s < 0 ? x0 : x1;
          P(Math.min(a, a - s * 2.1), z0 + 2.4, Math.max(a, a - s * 2.1), Z);
          for (let i = 0; i < V.n; i++) {
            const z = V.z - wl / 2 + ((i + 0.5) * wl) / V.n,
              c = s * (Math.abs(V.x) - V.D / 2);
            P(Math.min(a, c), z - 1.2, Math.max(a, c), z + 1.2);
          }
          Y.gates.push([Math.min(a, a - s * 2.1), Math.max(a, a - s * 2.1)]);
        }
        const a = two || g < 0 ? x0 + 2.2 : -b.w / 2,
          e = two || g > 0 ? x1 - 2.2 : b.w / 2,
          zz = z0 + 2.5;
        feats(Y, { x0: a, x1: e, z0: zz, z1: Z }, S, r, { street: true });
        for (const s of [-1, 1]) {
          const o = s * (L / 2) + s * 0.2,
            w = b.w / 2 - Math.abs(o);
          if (w > 1.1)
            lawn(
              Y,
              {
                x0: s > 0 ? o : -b.w / 2 + 0.2,
                x1: s > 0 ? b.w / 2 - 0.2 : o,
                z0: -Z + 0.5,
                z1: two || s === g ? Z - 1 : z0,
              },
              S,
              r,
              { bench: false },
            );
        }
        job(Y, r, (mb, lod, r) => {
          if (!lod) board(mb, clamp((a + e) / 2, a + 2, e - 2), z0 + 0.8, S, 0);
          void r;
        });
      },
      extra(mb, lod) {
        for (const [s, V] of W) {
          const fl = Math.min(V.fl, b.floors),
            H = base + fl * V.fh - 0.56,
            xa = V.x - V.D / 2 + 0.8,
            xb = V.x + V.D / 2 - 0.8,
            z1 = zf + 3.19,
            y = pass ? base + V.fh : lod === 2 ? -b.drop : 0,
            c = mixHex(S.acc, 0xffffff, 0.35);
          if (lod === 2) {
            mb.facadeBox(xa, zf, xb, z1, y, H, { l: M.CURTAIN_GRID, r: M.CURTAIN_GRID }, 3.2, V.fh, c);
            mb.use(S.roof, M.ROOF_FLAT).box(xa, H, zf, xb, H, z1, 'Y');
            continue;
          } // glazed link between main block and wing, sometimes with a passage below
          mb.facadeBox(xa, zf, xb, z1, y, H, { l: M.CURTAIN_GRID, r: M.CURTAIN_GRID }, 1.6, V.fh, c);
          mb.use(S.roof, M.ROOF_FLAT).box(xa, H, zf, xb, H, z1, 'Y');
          if (pass) mb.use(0xe3e8ea, M.PLASTER).box(xa, y, zf, xb, y, z1, 'y');
          void s;
        }
      },
    };
  },
);

// ---- 9. star house, 10. point block, 11. little box houses
const star = type(
  { id: 'danchi_star', zh: '星形住宅', zones: DZ(1), w: [28, 112], d: [27, 48], floors: [4, 7] },
  (b, S, r) => {
    const n = Math.max(1, Math.floor(b.w / Math.max(28, Math.min(36, b.d * 1.05)))),
      cw = b.w / n,
      h = r.f(3.9, 4.5),
      Rm = Math.min((cw - 2.6 - h) / 1.732, (b.d - 5.4 - 0.866 * h) / 1.5, 16.5),
      Q = [],
      yards = [],
      base = 0.7,
      fh = b.floorH,
      rk = r.pick(['plain', 'slab', 'hip']);
    for (let i = 0; i < n; i++) {
      const up = n > 1 ? i % 2 === (S.seed & 1) : r.chance(0.6),
        R = Rm,
        dz = up ? b.d / 2 - 4.2 - 0.5 * R - 0.866 * h : b.d / 2 - 2.6 - R - 0.2,
        z = up ? Math.max(dz - r.f(0, 1), -b.d / 2 + R + 1) : dz,
        x = -b.w / 2 + cw * (i + 0.5),
        fl = clamp(b.floors - (n > 1 ? r.i(0, 1) : 0), 4, 7);
      Q.push({ x, z, R, up, fl, i });
      yards.push({
        c: { x0: -b.w / 2 + cw * i, x1: -b.w / 2 + cw * (i + 1) },
        E: {
          x0: x - 0.866 * R - h / 2 - 0.6,
          x1: x + 0.866 * R + h / 2 + 0.6,
          z0: up ? z - R : z - 0.5 * R - 0.866 * h - 0.4,
          z1: up ? z + 0.5 * R + 0.866 * h + 0.2 : z + R,
        },
        xs: [up ? x : x - h - 1.9],
        s: 1,
        wall: up ? z + h * 1.4 : z,
      });
    }
    const V0 = vol(b, S, { L: 1, poly: true, base, join: true, cover: rk !== 'slab' }),
      box = Q.map((q) => {
        const s = q.up ? -1 : 1,
          H = base + q.fl * fh + 0.5;
        return [
          [q.x, q.z + s * q.R * 0.5, 2 * h, q.R, 0, H],
          [q.x, q.z - s * (q.R * 0.32 + h * 0.3), 1.732 * q.R + h, h * 2, 0, H],
        ];
      }).flat();
    return {
      yards,
      maxDepth: 3,
      boxes: n > 1 ? merge(box) : box,
      extra(mb, lod) {
        for (const q of Q)
          K.at(mb, q.x, 0, q.z, 0, () => {
            mb.setSeed(S.seed + q.i * 53);
            const V = { ...V0, fl: q.fl, id: q.i, num: S.num + q.i },
              H = base + q.fl * fh,
              P = [],
              E = [],
              R = q.R;
            for (let k = 0; k < 3; k++) {
              const a = ((q.up ? -60 : 0) + k * 120) * (Math.PI / 180),
                D = [Math.sin(a), Math.cos(a)],
                p = [Math.cos(a), -Math.sin(a)],
                b0 = a - Math.PI / 3,
                m = h / Math.sin(Math.PI / 3);
              P.push(
                [Math.sin(b0) * m, Math.cos(b0) * m],
                [D[0] * R - p[0] * h, D[1] * R - p[1] * h],
                [D[0] * R + p[0] * h, D[1] * R + p[1] * h],
              );
            }
            for (let k = 0; k < 9; k++) E.push([P[k], P[(k + 1) % 9], k % 3, (k / 3) | 0]);
            const ent = q.up ? 0 : 0; // wing whose second side ends at the entrance corner
            for (const [p, e, t, w] of E)
              K.onWall(mb, ...p, ...e, (L) => {
                const tag = `s${q.i}${w}${t}`;
                if (lod === 2 && t !== 0) {
                  mb.facade(0, 0, L, 0, -b.drop, H, t === 1 ? M.WIN_SMALL : S.win, 3, fh, S.wall);
                  return;
                }
                if (t === 1) {
                  gableSide(mb, L, 0, { ...V, gwin: true }, S, lod, tag, w === 2 - (q.up ? 0 : 2) ? false : w === 1);
                } else if (t === 0) {
                  const s = 1.75;
                  if (lod === 2) mb.facade(0, 0, s, 0, -b.drop, H, M.PLASTER, s, fh, S.wall);
                  else {
                    mb.use(S.base, M.CONCRETE).box(0, 0, 0, s, base, 0, 'Z');
                    mb.use(S.wall, S.mat).box(0, base, 0, s, H, 0, 'Z');
                  }
                  K.at(mb, s, 0, 0, 0, () => {
                    balcSide(mb, L - s, 0, { ...V, n: 1 }, S, lod, tag, { n: 1 });
                  });
                } else {
                  const c = w === ent ? 2.9 : 0;
                  winSide(mb, L - c, 0, V, S, lod, tag);
                  if (c)
                    K.at(mb, L - c, 0, 0, 0, () =>
                      stairBay(mb, c / 2, 0, { ...V, base: 0.55 }, S, 'window', 0, lod, tag, { sw: c }),
                    );
                }
              });
            if (rk === 'slab' && lod < 2) {
              const C = 1 + 0.45 / h,
                O = P.map(([x, z], k) => {
                  const w = (k / 3) | 0,
                    a = ((q.up ? -60 : 0) + w * 120) * (Math.PI / 180),
                    D = [Math.sin(a), Math.cos(a)];
                  return k % 3
                    ? [x + D[0] * 0.45 + (x - D[0] * R) * (C - 1), z + D[1] * 0.45 + (z - D[1] * R) * (C - 1)]
                    : [x * C, z * C];
                });
              mb.use(mixHex(S.wall, 0xffffff, 0.4), M.CONCRETE).prism(O, H, H + 0.3, { top: false, bottom: true });
              mb.use(S.roof, M.ROOF_FLAT).poly(O, H + 0.3);
            } else K.parapet(mb, P, H, { kind: 'coping', h: 0.6, hex: S.wall, mat: S.mat, roof: S.roof }, lod);
            const y = H + (rk === 'slab' ? 0.3 : 0);
            mb.use(S.wall2, S.mat).cyl(0, y, 0, h * 0.72, 2.3, 6, { cap: false });
            mb.use(S.roof, M.ROOF_FLAT).cyl(0, y + 2.3, 0, h * 0.72 + 0.2, 0.18, 6, { capBottom: true });
            K.waterTank(mb, 0, 0, y + 2.48, { kind: rk === 'hip' ? 'round' : 'panel', w: 2.4, h: 1.8, legs: 0.5 }, lod);
            if (!lod)
              for (let k = 0; k < 3; k++) {
                const a = ((q.up ? -60 : 0) + k * 120) * (Math.PI / 180);
                K.at(mb, Math.sin(a) * R * 0.72, y, Math.cos(a) * R * 0.72, a, () => {
                  K.ventPipes(mb, 1.4, 0, 0, { n: 3 }, S.r('v' + k), 0);
                  if (k !== 1) K.antenna(mb, -1.8, 1, 0, { yaw: 0.5 });
                });
              }
          });
      },
    };
  },
);
const point = type(
  {
    id: 'danchi_point',
    zh: '点式高层',
    zones: DZ(1, { RES_HIGH: 0.1 }),
    w: [27, 60],
    d: [27, 60],
    floors: [8, 14],
    floorH: 2.75,
  },
  (b, S, r) => {
    const m = Math.min(b.w, b.d),
      kind = r.pick(['notch', 'belt', 'cross', 'notch']),
      a = clamp(m / 2 - r.f(3.6, 5.4) - (kind === 'belt' ? 1.4 : 0), 7.6, 12.5),
      ax = clamp(a * r.f(0.95, 1.12), 7.6, b.w / 2 - 2.4 - (kind === 'notch' ? 0 : 1.4)),
      az = clamp(a * r.f(0.92, 1.05), 7.6, b.d / 2 - 4.4 - (kind === 'notch' ? 0 : 1.4)),
      c = kind === 'cross' ? a * 0.5 : r.f(3, 3.9),
      fl = b.floors,
      fh = b.floorH,
      base = 0.3,
      H = base + fl * fh,
      z = b.d / 2 - az - (kind === 'notch' ? 3.8 : 5.2) - r.f(0, Math.max(0, b.d - 2 * az - 9)) * 0.5,
      x = r.f(-0.35, 0.35) * Math.max(0, b.w - 2 * ax - 7),
      x0 = x,
      V = vol(b, S, { poly: true, L: 2 * ax, D: 2 * az, base, n: 1, join: true, cover: true, num: S.num }),
      band = r.chance(0.5),
      strip = mixHex(S.acc, S.wall, r.f(0.1, 0.5)),
      rl = kind === 'belt' ? r.pick(['wall', 'panel', 'half']) : S.rail,
      out = kind === 'notch' ? 0.2 : 1.5,
      col = (f) => (band ? mixHex(S.railHex, S.acc, f % 3 === 0 ? 0.5 : 0) : S.railHex);
    return {
      yards: [
        {
          c: { x0: -b.w / 2, x1: b.w / 2 },
          E: { x0: x - ax - out, x1: x + ax + out, z0: z - az - out, z1: z + az + out + 0.6 },
          xs: [x],
          s: 1,
          wall: z + az,
        },
      ],
      maxDepth: 3,
      boxes: [
        kind === 'cross'
          ? [x, z, 2 * ax, 2 * (az - c), 0, H]
          : [x, z, 2 * (ax + (kind === 'belt' ? 1.3 : 0)), 2 * (az + (kind === 'belt' ? 1.3 : 0)), 0, H + 0.8],
        ...(kind === 'cross' ? [[x, z, 2 * (ax - c), 2 * az, 0, H]] : []),
        [x, z, 6, 7, H, H + 3.6],
      ],
      extra(mb, lod) {
        const q = { x0: -ax, x1: ax, z0: -az, z1: az },
          bot = lod === 2 ? -b.drop : 0,
          w = 2.6,
          R = S.r('pt');
        K.at(mb, x0, 0, z, 0, () => {
          for (const s of 'frbl')
            K.onSide(mb, q, s, (L) => {
              const f = s === 'f',
                i0 = kind === 'belt' ? 0 : c,
                i1 = L - i0,
                mid = L / 2,
                z0 = lod && kind === 'belt' ? 1.3 : 0,
                id = kind === 'belt' ? (lod ? M.BALCONY_RAIL : M.WIN_HOTEL) : S.win,
                wall = (u, v) => {
                  if (v - u < 0.1) return;
                  const n = Math.max(1, Math.round((v - u) / 3));
                  mb.use(S.base, M.CONCRETE);
                  if (!lod || z0 === 0) mb.box(u, bot, z0, v, base, z0, 'Z');
                  variant(mb, id, false, () =>
                    mb.facade(u, z0, v, z0, base, H, id, (v - u) / n, fh, z0 ? col(1) : S.wall),
                  );
                };
              if (kind === 'cross' && !f) {
                K.at(mb, i0, 0, 0, 0, () => {
                  balcSide(mb, i1 - i0, 0, { ...V, bot }, S, lod, 'pc' + s);
                });
              } else if (f && lod < 2) {
                wall(i0, mid - w / 2);
                wall(mid + w / 2, i1);
                mb.use(strip, S.mat)
                  .box(mid - w / 2, 0, z0, mid - 0.6, H, z0, 'Z')
                  .box(mid + 0.6, 0, z0, mid + w / 2, H, z0, 'Z');
                mb.facade(mid - 0.6, z0, mid + 0.6, z0, 0, H, M.CURTAIN_GRID, 1.2, fh, 0xc9e4f4);
                K.entrance(
                  mb,
                  mid,
                  0,
                  z0 + 0.02,
                  {
                    kind: 'apartment',
                    w: 3,
                    h: 2.5,
                    depth: 1.9 + (lod || kind !== 'belt' ? 0 : 1.4),
                    accent: S.acc,
                    wall: strip,
                  },
                  S.r('pe'),
                  lod,
                );
              } else wall(i0, i1);
              if (kind === 'belt') return;
              const nc = kind === 'cross'; // corners: notches with balconies, or the inner corners of the cross
              if (lod && !nc) {
                for (const [u, v] of [
                  [0, c],
                  [L - c, L],
                ]) {
                  const id = rl === 'glass' ? M.BALCONY_GLASS : M.BALCONY_RAIL;
                  variant(mb, id, rl === 'bars', () =>
                    mb.facade(u, 0, v, 0, bot, H, id, c, fh, mixHex(col(1), S.wall, rl === 'bars' ? 0.5 : 0.08)),
                  );
                }
                return;
              }
              mb.facade(L - c, -c, L, -c, bot, H, nc ? S.win : M.WIN_HOTEL, nc ? c / 2 : c, fh, S.wall);
              K.onWall(mb, L - c, 0, L - c, -c, (l) =>
                mb.facade(0, 0, l, 0, bot, H, nc ? S.win : M.WIN_HOTEL, nc ? c / 2 : c, fh, S.wall),
              );
              if (nc || lod) return;
              for (let k = 0; k < fl; k++) {
                const y = base + k * fh,
                  g = 0.12,
                  e = R.next(),
                  P = (o) => [
                    [L - c, -g - o],
                    [L - g - o, -g - o],
                    [L - g - o, -c],
                  ];
                if (k || base > 0.4) {
                  mb.use(0xe0e4e4, M.CONCRETE).box(L - c, y - 0.16, -c, L - g - 0.12, y, -g - 0.12, 'yY');
                  rail(mb, P, y, rl, col(k), k < 2);
                  if (e < S.life * 0.4 && k < 9) K.acUnit(mb, L - c + 0.6, y, -c + 0.05, { foot: true });
                  if (e > 0.75 && rl !== 'bars' && rl !== 'glass')
                    K.at(mb, L - c + 0.3 + (e - 0.75) * 2, 0, -g, 0, () =>
                      futon(mb, 0, y, 0, 1.3, FUTON[Math.floor(e * 70) % 7]),
                    );
                }
              }
              mb.use(S.wall2, S.mat).box(L - 0.42, 0, -0.42, L - 0.06, H, -0.06, 'xXzZ');
            });
          if (kind === 'belt' && !lod)
            for (let k = 1; k <= fl; k++) {
              const y = base + k * fh,
                e = 1.3,
                o = { x0: q.x0 - e, x1: q.x1 + e, z0: q.z0 - e, z1: q.z1 + e },
                lip = rl === 'wall' || rl === 'half' ? 0.12 : 0;
              mb.use(0xe0e4e4, M.CONCRETE);
              K.strip(
                mb,
                [
                  [q.x0, q.z1],
                  [q.x1, q.z1],
                  [q.x1, q.z0],
                  [q.x0, q.z0],
                ],
                e - lip,
                y - 0.16,
                y,
                { closed: true, bottom: true, off: (e - lip) / 2 },
              );
              if (k === fl) break;
              const p = [
                [o.x0, o.z1],
                [o.x1, o.z1],
                [o.x1, o.z0],
                [o.x0, o.z0],
              ];
              mb.use(col(k), rl === 'panel' ? M.METAL_PANEL : M.PLASTER);
              if (lip)
                K.strip(mb, p, 0.12, y - 0.2, y + (rl === 'half' ? 0.65 : 1.05), {
                  closed: true,
                  bottom: true,
                  off: -0.06,
                });
              else
                K.sheet(
                  mb,
                  p.map(([u, v]) => [u - Math.sign(u) * 0.08, v - Math.sign(v) * 0.08]),
                  y + 0.04,
                  y + 1.02,
                  true,
                );
              if (rl !== 'wall') {
                mb.use(STEEL, M.PLAIN);
                K.strip(mb, p, 0.06, y + 1.04, y + 1.1, { closed: true, off: -0.08, bottom: true });
              }
              for (const s of 'frbl')
                K.onSide(mb, q, s, (L) => {
                  for (let i = 0; i < 2; i++) {
                    const t = R.next(),
                      h2 = R.next(),
                      half = L / 2 - (s === 'f' ? 2.6 : 0.2),
                      X = (i ? L - half : 0.6) + Math.max(0, half - 3) * t;
                    if (half < 3) continue;
                    if (h2 < 0.3 && k < 9) K.acUnit(mb, X, y, 0.04, { foot: true });
                    else if (h2 < 0.5 && lip) futon(mb, X, y, e, 1.4, FUTON[Math.floor(t * 70) % 7]);
                    else if (h2 < 0.72 && k < 7) K.laundry(mb, X, X + 2.2, y + 1.9, 0.75, R);
                    else mb.use(0xe6e9e9, M.PLAIN).box(X, y, 0, X + 0.05, y + 1.85, e - 0.25, 'xXZ');
                  }
                });
            }
          const cp = [
              [-ax, az - c],
              [-ax + c, az - c],
              [-ax + c, az],
              [ax - c, az],
              [ax - c, az - c],
              [ax, az - c],
              [ax, -az + c],
              [ax - c, -az + c],
              [ax - c, -az],
              [-ax + c, -az],
              [-ax + c, -az + c],
              [-ax, -az + c],
            ],
            g =
              kind === 'cross'
                ? cp
                : lod && kind === 'belt'
                  ? { x0: q.x0 - 1.3, x1: q.x1 + 1.3, z0: q.z0 - 1.3, z1: q.z1 + 1.3 }
                  : q;
          if (kind === 'notch' && !lod)
            for (const u of [-1, 1])
              for (const v of [-1, 1])
                mb.use(0xe0e4e4, M.CONCRETE).box(
                  u * (ax - c),
                  H,
                  v * (az - c),
                  u * (ax - 0.23),
                  H,
                  v * (az - 0.23),
                  'y',
                );
          K.parapet(mb, g, H, { kind: 'coping', h: 0.8, hex: S.wall, mat: S.mat, roof: S.roof }, lod);
          const mh = 3.4,
            X = Math.min(3.1, ax - c),
            Z0 = -3.4,
            Z1 = 3;
          mb.use(S.wall2, S.mat).box(-X, H, Z0, X, H + mh, Z1, 'xXzZ');
          mb.use(0xdfe3e4, M.CONCRETE).box(
            -X - 0.15,
            H + mh,
            Z0 - 0.15,
            X + 0.15,
            H + mh + 0.2,
            Z1 + 0.15,
            lod === 2 ? 'Y' : 'xXyYzZ',
          );
          if (lod === 2) return;
          number(mb, S.num, 0, H + 1.1, Z1 + (lod ? 0.1 : 0.03), 1.9, S.numHex, lod);
          K.waterTank(mb, 0, 0.2, H + mh + 0.2, { w: 2.4, h: 1.7, legs: 0.5, kind: S.fresh ? 'panel' : 'round' }, lod);
          K.roofClutter(
            mb,
            -ax + (kind === 'cross' ? 0 : 0.5),
            -az + c,
            ax - (kind === 'cross' ? 0 : 0.5),
            az - c,
            H,
            S.r('rc'),
            {
              density: 0.25,
              house: false,
              avoid: [{ x0: -X - 0.6, x1: X + 0.6, z0: Z0 - 0.6, z1: Z1 + 1.2 }],
              hex: S.wall,
              max: 7,
            },
            lod,
          );
          if (!lod) K.lightningRod(mb, X - 0.6, Z0 + 0.7, H + mh + 0.2, 4);
        });
      },
    };
  },
);
const boxes = type(
  { id: 'danchi_box', zh: '单元式小点楼', zones: DZ(0.8), w: [27, 112], d: [22, 48], floors: [3, 5] },
  (b, S, r) => {
    const cw0 = r.f(17, 22),
      n = Math.max(1, Math.round(b.w / cw0)),
      cw = b.w / n,
      vols = [],
      yards = [],
      bay = r.pick(['window', 'open', 'glass']),
      roof = r.pick(['gable', 'plain', 'slab', 'gable']),
      red = r.pick([0xb5745c, 0x7a8fa8, 0x8fae9a, 0xc09068]);
    for (let i = 0; i < n; i++) {
      const L = Math.min(cw - r.f(4, 6.4), r.f(11, 14)),
        D = r.f(8.4, 10),
        V = vol(b, S, {
          id: i,
          L,
          D,
          x: -b.w / 2 + cw * (i + 0.5) + r.f(-0.5, 0.5),
          n: 1,
          bay,
          roof,
          roofHex: red,
          rise: r.f(1.8, 2.6),
          base: bay === 'window' ? 0.5 : 0.9,
          num: S.num + i,
          gwin: true,
          fl: clamp(b.floors - (r.chance(0.25) ? 1 : 0), 3, 5),
        });
      if (S.fresh && i % 2) V.railHex = mixHex(S.railHex, S.acc2, 0.5);
      yards.push(
        parallel(b, S, V, i % 2 && b.d > 27 && cw - L > 5.5 ? -1 : 1, (i + (S.seed & 1)) % 2 ? 0.3 : 0.75, {
          x0: -b.w / 2 + cw * i,
          x1: -b.w / 2 + cw * (i + 1),
        }),
      );
      vols.push(V);
    }
    return { vols, yards, maxDepth: 3, fac: FAR.PUNCHED };
  },
);

// ---- 12. shop row with flats above, 13. community centre, 14. water tower park
const shops = type(
  { id: 'danchi_shops', zh: '团地商店街', zones: DZ(0.35), w: [30, 112], d: [21, 48], floors: [3, 6] },
  (b, S, r) => {
    const Z = b.d / 2,
      L = b.w - r.f(3.4, 7),
      D = r.f(7.4, 8.4),
      hs = 4,
      plaza = clamp((b.d - D - 5) * r.f(0.45, 0.65), 4.6, 12),
      zf = Z - plaza,
      up = r.f(0.8, 1.8),
      zc = zf - up - 1.3 - D / 2,
      zb = zc - D / 2 - 1.7,
      n = Math.max(4, Math.round(L / r.f(5, 6.6))),
      u = L / n,
      hall = r.i(1, n - 2),
      short = r.chance(0.4) ? r.f(0.6, 0.8) : 1,
      g = r.sign(),
      group = S.worn > 0.6 ? 'old' : 'shop',
      lid = r.pick([0xe9ecee, 0xb7cfdc, mixHex(S.acc, 0xffffff, 0.4)]);
    const V = vol(b, S, {
      L: L * short - 0.8,
      D,
      x: (g * L * (1 - short)) / 2,
      z: zc,
      yaw: Math.PI,
      y0: hs,
      fl: b.floors - 1,
      base: 0.15,
      front: 'gallery',
      core: undefined,
      bot: hs,
      num: S.num,
      roof: r.pick(['plain', 'rail']),
    });
    return {
      vols: [V],
      maxDepth: plaza - 3.4,
      boxes: [[0, (zf + zb) / 2, L, zf - zb, 0, hs + 0.6], farBox(V)],
      lay(Y, r) {
        const p = r.pick([PATH[0], PATH[2], PATH[3]]),
          X = b.w / 2;
        area(Y, -X, zf, X, Z, p[0], { hex: p[1] });
        area(Y, -X, -Z, X, zb, 'concrete');
        const gx = r.f(-0.25, 0.25) * L;
        Y.gates.push([gx - 3, gx + 3]);
        Y.quiet = true;
        const free = plaza - 3;
        if (free > 3.4) {
          const k = Math.max(1, Math.round((b.w - 8) / 13));
          job(Y, r, (mb, lod, r) => {
            for (let i = 0; i < k; i++) {
              const x = lerp(-X + 5, X - 5, (i + 0.5) / k),
                z = Z - 2,
                t = r.next(),
                v = r.next();
              if (Math.abs(x - gx) < 5.7) continue;
              K.plantBed(mb, x - 2.2, z - 0.7, x + 2.2, z + 0.7, 0, { trees: 0 }, r, lod);
              prop(
                mb,
                S.tree[Math.floor(t * 2.99)] === 'tree_camphor' ? 'tree_zelkova' : S.tree[Math.floor(t * 2.99)],
                x,
                0.1,
                z,
                v * 6,
                Math.min(0.5, (plaza - 2.6) / 11),
              );
              if (!lod) {
                prop(mb, 'bench', x + 3.4, 0, z, 0);
                if (v < 0.5)
                  for (let j = 0; j < 5; j++) prop(mb, 'bicycle_parked', x - 5.4 + j * 0.6, 0, z, Math.PI, 1);
              }
            }
          });
        }
        job(Y, r, (mb, lod, r) => {
          K.parkedCars(
            mb,
            -X + 1,
            -X + 1 + Math.min(4, Math.floor((b.w - 8) / 5)) * 2.5,
            -Z + 0.3,
            0,
            { fill: zb + Z > 6 ? 0.6 : 0, lines: zb + Z > 6, stops: zb + Z > 6 },
            r,
            lod,
          );
          if (lod) return;
          if (zb + Z > 3) for (let i = 0; i < 3; i++) K.trashCorner(mb, X - 4 - i * 9, -Z + 0.4, 2.6, 1.3, 0, {}, r, 0);
        });
      },
      extra(mb, lod) {
        const X = L / 2,
          bot = lod === 2 ? -b.drop : 0,
          R = S.r('shops');
        if (lod === 2) {
          mb.facadeBox(-X, zb, X, zf, bot, hs, { f: M.SHOPFRONT, b: M.WIN_SMALL, l: S.mat, r: S.mat }, u, hs, S.wall2);
          mb.use(S.roof, M.ROOF_FLAT).box(-X, hs, zb, X, hs, zf, 'Y');
          mb.use(lid, M.METAL_PANEL).box(
            -X + 0.05,
            3.02,
            zf,
            X - 0.05,
            3.2,
            zf + Math.min(2.6, plaza - 1.6) + 0.6,
            'xXyYZ',
          );
          return;
        }
        mb.use(S.wall2, S.mat).box(-X, 0, zb, X, hs, zf, 'xX');
        for (let i = 0; i < n; i++) {
          const x = -X + i * u;
          if (i === hall) {
            mb.use(S.acc, M.TILE_SMALL).box(x, 0, zf, x + u, hs, zf, 'Z');
            K.entrance(
              mb,
              x + u / 2,
              0,
              zf,
              { kind: 'apartment', w: 2.6, depth: 1.4, accent: S.acc2, wall: S.wall2 },
              R,
              lod,
            );
          } else shopBay(mb, x, x + u, zf, hs, group, S, R, lod);
        }
        for (let i = 0; i < n; i++) {
          const x = X - i * u;
          mb.facade(x, zb, x - u, zb, 0, hs, M.PLASTER, u, hs, S.wall2);
          if (!lod)
            K.onWall(mb, x, zb, x - u, zb, (l) => {
              mb.use(0x9fb4c4, M.METAL_PANEL).box(l * 0.3 - 0.45, 0, 0, l * 0.3 + 0.45, 2.05, 0.06, 'xXYZ');
              barred(mb, l * 0.68, 1.4, 1.2, 0.8, S.frame);
              K.vent(mb, l * 0.68, 2.9, 0, { kind: 'hood', w: 0.6 });
              unit(mb, l * 0.9, 0, 0.1);
            });
        }
        K.parapet(
          mb,
          { x0: -X, x1: X, z0: zb, z1: zf },
          hs,
          { kind: 'coping', h: 0.5, hex: S.wall2, roof: S.roof },
          lod,
        );
        const d = Math.min(2.6, plaza - 1.6),
          y = 3.02;
        mb.use(lid, M.METAL_PANEL).box(
          -X + 0.05,
          y,
          zf + (lod ? 0 : 1.62),
          X - 0.05,
          y + 0.18,
          zf + d + 0.6,
          lod ? 'xXyYZ' : 'xXyYZz',
        );
        if (lod) return;
        mb.use(STEEL, M.PLAIN);
        for (let i = 0; i <= n; i++) {
          const x = clamp(-X + i * u, -X + 0.4, X - 0.4);
          mb.cyl(x, 0, zf + d + 0.2, 0.07, y, 7, { cap: false });
          K.beam(mb, [x, y + 0.24, zf + d + 0.2], [x, y + 0.24, zf + 0.01], 0.07, 0.1, false);
        }
        mb.use(mixHex(lid, 0xc9e4f4, 0.5), M.GLASS).box(
          -X + 0.05,
          y + 0.21,
          zf + 0.3,
          X - 0.05,
          y + 0.25,
          zf + 1.6,
          'yY',
        ); // arcade roof: metal in front, glass next to the shops
        prop(mb, 'vending_machine', -X + hall * u + 0.62, 0, zf + 0.5, 0);
        prop(mb, 'postbox', X - 0.7, 0, zf + d + 1.1, 0);
        K.nobori(mb, -X + u * 1.5, 0, zf + d + 1, { n: 3 }, R, 0);
        K.standSign(mb, X - u * 1.5, 0, zf + d - 0.4, {}, R, 0);
      },
    };
  },
);
function shopBay(mb, x0, x1, z, h, group, S, R, lod) {
  const t = R.next(),
    g = t < 0.35 ? 'food' : t < 0.5 ? 'old' : group;
  if (!lod) mb.use(S.wall2, S.mat);
  K.shopFront(mb, x0, x1, 0, z, h, { group: S.worn > 0.7 && t > 0.8 ? 'poor' : g, front: 1.1, awning: false }, R, lod);
}

const centre = type(
  { id: 'danchi_centre', zh: '团地集会所', zones: DZ(0.16), w: [27, 70], d: [21, 48], floors: [1, 6], floorH: 3.6 },
  (b, S, r) => {
    const Z = b.d / 2,
      kind = r.pick(['gable', 'butterfly', 'barrel', 'fold']),
      W = clamp(b.w * r.f(0.4, 0.55), 12, 24),
      D = clamp(b.d * r.f(0.38, 0.5), 8.5, 15),
      H = r.f(4.2, 5.2),
      side = r.sign(),
      wing = clamp(b.w - W - 6, 6, 13),
      x = -side * (b.w / 2 - W / 2 - r.f(1.6, 2.4)),
      zf = Z - clamp((b.d - D) * 0.5, 5, 11),
      z0 = zf - D,
      wx = x + side * (W / 2 + wing / 2),
      wD = D * 0.62,
      wh = 3.4,
      rise = kind === 'barrel' ? 2.6 : kind === 'gable' ? D * 0.24 : 1.7,
      roof = r.pick([0xb5614c, 0x6f9a94, 0x7f93a8, 0x9dbfa2]),
      wood = r.chance(0.5),
      clock = r.chance(0.6),
      T = H + rise + r.f(2.5, 5);
    S.roof = roof;
    const q = { x0: x - W / 2, x1: x + W / 2, z0, z1: zf },
      k = { x0: wx - wing / 2, x1: wx + wing / 2, z0: zf - 1.4 - wD, z1: zf - 1.4 },
      wall = wood ? 0xc79a6c : S.wall,
      wm = wood ? M.WOOD : S.mat,
      ex = x + side * (W / 2 + 2.6);
    return {
      maxDepth: Z - zf - 3,
      fac: FAR.PUNCHED,
      boxes: [
        [x, zf - D / 2, W, D, 0, H + rise * 0.6],
        [wx, (k.z0 + k.z1) / 2, wing, wD, 0, wh + 0.4],
      ],
      lay(Y, r) {
        const p = r.pick([PATH[0], PATH[2], PATH[3]]);
        area(Y, -b.w / 2, zf, b.w / 2, zf + 3, p[0], { hex: p[1] });
        area(Y, k.x0, k.z1, k.x1, zf, p[0], { hex: p[1] });
        area(Y, ex - 1.8, zf + 3, ex + 1.8, Z, p[0], { hex: p[1] });
        Y.gates.push([ex - 1.8, ex + 1.8]);
        feats(Y, { x0: -b.w / 2, x1: ex - 1.8, z0: zf + 3, z1: Z }, S, r, { street: true });
        feats(Y, { x0: ex + 1.8, x1: b.w / 2, z0: zf + 3, z1: Z }, S, r, { street: true });
        feats(Y, { x0: -b.w / 2, x1: b.w / 2, z0: -Z, z1: z0 - 0.8 }, S, r);
        const a = side > 0 ? k.x1 + 0.4 : -b.w / 2,
          e = side > 0 ? b.w / 2 : k.x0 - 0.4;
        if (e - a > 1.5) lawn(Y, { x0: a, x1: e, z0: z0, z1: zf - 0.4 }, S, r, { bench: false });
        job(Y, r, (mb, lod) => {
          if (!lod) board(mb, clamp(ex - side * 3.4, -b.w / 2 + 2, b.w / 2 - 2), zf + 2.3, S, 0);
        });
      },
      extra(mb, lod) {
        const bot = lod === 2 ? -b.drop : 0,
          R = S.r('hall'),
          n = Math.max(3, Math.round(W / 2.6)),
          pw = W / n;
        mb.use(wall, wm);
        const inner = side > 0 ? 'r' : 'l';
        if (lod) mb.facade(q.x0, zf, q.x1, zf, bot, H, M.STORE_GLASS, pw, H, wall);
        else {
          mb.box(q.x0, 0, zf, q.x1, 0.5, zf, 'Z').box(q.x0, H - 0.6, zf, q.x1, H, zf, 'Z');
          for (let i = 0; i < n; i++) {
            const a = q.x0 + i * pw;
            mb.use(wall, wm)
              .box(a, 0.5, zf, a + 0.35, H - 0.6, zf, 'Z')
              .box(a + pw - 0.35, 0.5, zf, a + pw, H - 0.6, zf, 'Z');
            K.sash(mb, a + 0.35, 0.5, a + pw - 0.35, H - 0.6, zf - 0.02, {
              nx: 2,
              ny: 2,
              hex: S.frame,
              glass: i % 3 === 1 ? 'store' : undefined,
            });
          }
        }
        for (const s of 'rbl')
          K.onSide(mb, q, s, (L) => {
            mb.facade(0, 0, L, 0, bot, H, s === 'b' ? M.WIN_SCHOOL : s === inner ? wm : M.WIN_SMALL, 3, H, wall);
          });
        if (kind === 'gable')
          lod === 2
            ? mb.use(roof, M.ROOF_METAL).gable(q.x0, z0, q.x1, zf, H, rise, { over: 0, gableHex: wall })
            : K.gableRoof(
                mb,
                q.x0,
                z0,
                q.x1,
                zf,
                H,
                rise,
                { over: 0.8, hex: roof, mat: M.ROOF_METAL, gable: wall },
                lod,
              );
        else if (kind === 'barrel') K.barrelRoof(mb, q.x0, z0, q.x1, zf, H, { rise, hex: roof, wall, ribs: 3 }, lod);
        else if (kind === 'fold')
          K.sawtooth(mb, q.x0, z0, q.x1, zf, H, { rise, n: Math.round(W / 4), hex: roof, wall }, lod);
        else {
          const m = z0 + D * 0.62;
          for (const [a, e, hi] of [
            [z0, m, 'b'],
            [m, zf, 'f'],
          ])
            K.leanTo(
              mb,
              q.x0,
              a,
              q.x1,
              e,
              H,
              { rise: hi === 'b' ? rise : rise * 0.62, high: hi, over: 0, hex: roof, wall },
              lod,
            );
        }
        if (lod === 2) {
          mb.facadeBox(
            k.x0,
            k.z0,
            k.x1,
            k.z1,
            bot,
            wh,
            { f: M.STORE_GLASS, b: M.WIN_PUNCHED, [side > 0 ? 'r' : 'l']: M.WIN_PUNCHED },
            3,
            wh,
            S.wall2,
          );
          mb.use(0xc3ccd2, M.ROOF_FLAT).box(k.x0, wh, k.z0, k.x1, wh, k.z1, 'Y');
          return;
        }
        mb.facadeBox(
          k.x0,
          k.z0,
          k.x1,
          k.z1,
          0,
          wh,
          { f: lod ? M.STORE_GLASS : S.mat, b: M.WIN_PUNCHED, [side > 0 ? 'r' : 'l']: M.WIN_PUNCHED },
          3,
          wh,
          S.wall2,
        );
        K.parapet(mb, k, wh, { kind: 'coping', h: 0.4, hex: S.wall2, roof: 0xc3ccd2 }, lod);
        K.entrance(
          mb,
          ex,
          0,
          k.z1,
          { kind: 'lobby', w: 4.2, h: 2.9, depth: 2.4, accent: S.acc, group: 'office' },
          R,
          lod,
        );
        if (wing > 7.5 && !lod) K.windowGeo(mb, ex + side * 3.9, 0.9, k.z1, 1.9, 1.4, { hex: S.frame });
        K.roofClutter(
          mb,
          k.x0 + 0.3,
          k.z0 + 0.3,
          k.x1 - 0.3,
          k.z1 - 0.3,
          wh,
          R,
          {
            density: 0.3,
            house: false,
            max: 3,
            hex: S.wall2,
            avoid: clock ? [{ x0: ex - 1.5, x1: ex + 1.5, z0: k.z0, z1: k.z0 + 2.9 }] : [],
          },
          lod,
        );
        if (clock) {
          const cx = ex,
            cz = k.z0 + 1.4;
          mb.use(S.wall, S.mat).cbox(cx, wh, cz, 1.7, T - wh, 1.7, 'xXzZ');
          mb.use(roof, M.ROOF_METAL).cyl(cx, T, cz, 1.45, 1.3, 4, {
            r1: 0.02,
            a0: Math.PI / 4,
            a1: Math.PI / 4 + TAU,
            capBottom: true,
          });
          K.onSide(mb, { x0: cx - 0.85, x1: cx + 0.85, z0: cz - 0.85, z1: cz + 0.85 }, 'f', (L) => {
            const o = lod ? 0.1 : 0.03;
            mb.use(0xf8f6f0, M.EMISSIVE, 60);
            K.disc(mb, L / 2, T - 1, o, 0.62, lod ? 8 : 18);
            if (!lod) {
              mb.use(0x4a5f86, M.PLAIN);
              ribbon(
                mb,
                [
                  [L / 2, T - 1],
                  [L / 2, T - 0.52],
                ],
                0.06,
                0.055,
              );
              ribbon(
                mb,
                [
                  [L / 2, T - 1],
                  [L / 2 + 0.3, T - 1.16],
                ],
                0.07,
                0.08,
              );
            }
          });
        }
      },
    };
  },
);

const park = type(
  { id: 'danchi_park', zh: '给水塔公园', zones: DZ(0.16), w: [27, 90], d: [21, 48], floors: [1, 7], floorH: 3 },
  (b, S, r) => {
    const Z = b.d / 2,
      kind = r.pick(['mushroom', 'frame', 'ball', 'box']),
      H = r.f(17, 26),
      side = r.sign(),
      x = side * (b.w / 2 - 6.6),
      z = -Z + 6.4,
      R0 = r.f(3.1, 4),
      c = r.pick([0xf2ede0, 0xe6edf0, mixHex(S.acc, 0xffffff, 0.6)]),
      hs = 5;
    S.wall = c;
    return {
      maxDepth: 3,
      fac: FAR.PLAIN,
      boxes: [
        [x, z, kind === 'ball' ? 1.6 : 3.4, kind === 'ball' ? 1.6 : 3.4, 0, H - 4],
        [x, z, R0 * 1.8, R0 * 1.8, H - 4.6, H + 0.6],
      ],
      lay(Y, r) {
        const p = r.pick(PATH),
          X = b.w / 2;
        area(Y, x - 5.6, z - 5.6, x + 5.6, z + 5.6, 'gravel');
        const a = side > 0 ? -X : x + 6,
          e = side > 0 ? x - 6 : X,
          zp = -Z + b.d * r.f(0.5, 0.62),
          gx = lerp(a + 3, e - 3, r.f(0.3, 0.7));
        area(Y, -X, zp - 1.2, X, zp + 1.2, p[0], { hex: p[1] });
        area(Y, gx - 1.5, zp + 1.2, gx + 1.5, Z, p[0], { hex: p[1] });
        Y.gates.push([gx - 1.5, gx + 1.5]);
        Y.seen.rest = 1;
        const q = { x0: a + 0.5, x1: e - 0.5, z0: -Z + 0.6, z1: zp - 1.4 };
        if (q.z1 - q.z0 > 5.4 && q.x1 - q.x0 > 9) {
          const m = Math.min(q.x1, q.x0 + 26);
          playground(Y, { ...q, x1: m }, S, r);
          Y.seen.play = 1;
          if (q.x1 - m > 3) lawn(Y, { ...q, x0: m + 0.3 }, S, r);
        } else lawn(Y, q, S, r);
        lawn(Y, { x0: x - 6, x1: x + 6, z0: z + 6, z1: zp - 1.4 }, S, r, { bench: false });
        Y.seen.bikes = 1;
        feats(Y, { x0: -X, x1: gx - 1.5, z0: zp + 1.2, z1: Z }, S, r, { street: true });
        feats(Y, { x0: gx + 1.5, x1: X, z0: zp + 1.2, z1: Z }, S, r, { street: true });
        job(Y, r, (mb, lod) => {
          prop(mb, 'lamp_slim', gx + 2, 0, zp + 1.5, 0);
          if (!lod) board(mb, gx - 3, zp + 1.7, S, 0);
        });
      },
      extra(mb, lod) {
        const seg = [20, 10, 6][lod],
          bot = lod === 2 ? -b.drop : 0,
          cc = 0xd3d8d8;
        K.at(mb, x, 0, z, 0, () => {
          const w = 1.45,
            y1 = H - hs,
            o = lod ? 0.1 : 0.03,
            num = (yy, d, s) => {
              if (lod < 2) number(mb, S.num, 0, yy, d + o, s, S.numHex, lod);
            };
          if (kind === 'mushroom') {
            mb.use(c, S.mat)
              .cyl(0, bot, 0, 1.6, y1 - 1.8 - bot, seg, { r1: 1.35, cap: false })
              .cyl(0, y1 - 1.8, 0, 1.35, 1.8, seg, { r1: R0, cap: false })
              .cyl(0, y1, 0, R0, 3.4, seg, { r1: R0 * 1.06, cap: false });
            mb.use(S.acc, M.PLASTER).cyl(0, y1 + 3.4, 0, R0 * 1.06, 1.2, seg, { r1: R0 * 0.5, cap: false });
            mb.use(cc, M.CONCRETE).cyl(0, y1 + 4.6, 0, R0 * 0.5, 0.8, seg);
          } else if (kind === 'frame') {
            mb.use(c, S.mat);
            if (lod === 2) mb.box(-2.4, bot, -2.4, 2.4, y1, 2.4, 'xXzZ');
            else {
              for (const a of [-1, 1]) for (const e of [-1, 1]) mb.cbox(a * 2.4, 0, e * 2.4, 0.6, y1, 0.6, 'xXzZ');
              for (let y = 4.4; y < y1 - 2; y += 4.4)
                for (const a of [-1, 1]) {
                  mb.cbox(0, y, a * 2.4, 4.2, 0.5, 0.4, 'yYzZ');
                  mb.cbox(a * 2.4, y, 0, 0.4, 0.5, 4.2, 'xXyY');
                }
              mb.use(0xb9c4cc, M.PLAIN).cyl(0, 0, 0, 0.35, y1, lod ? 5 : 9, { cap: false });
            }
            mb.use(cc, M.CONCRETE).cyl(0, y1, 0, R0 + 0.5, 0.35, seg, { capBottom: true });
            mb.use(c, S.mat).cyl(0, y1 + 0.35, 0, R0 - 0.2, 4.2, seg, { cap: false });
            mb.use(S.acc, M.PLASTER).cyl(0, y1 + 4.55, 0, R0, 1, seg, { r1: 0.3, capBottom: true });
            if (!lod)
              K.railing(mb, ring(0, 0, R0 + 0.35, R0 + 0.35, 14).reverse(), y1 + 0.35, {
                kind: 'pipe',
                h: 1,
                closed: true,
                hex: 0xe9ecec,
              });
          } else if (kind === 'ball') {
            mb.use(c, M.METAL_PANEL)
              .cyl(0, bot, 0, 1.15, y1 - 1 - bot, seg, { r1: 0.8, cap: false })
              .cyl(0, y1 - 1, 0, 0.8, 1.6, seg, { r1: 1.6, cap: false });
            mb.sphere(0, y1 + 2.6, 0, R0 * 0.92, lod ? 9 : 22, lod ? 6 : 14);
            if (lod < 2)
              mb.use(S.acc, M.PLAIN).cyl(0, y1 + 2.2, 0, R0 * 0.92 + 0.07, 0.8, lod ? 9 : 22, { cap: false });
            mb.use(0xe9ecee, M.PLAIN).cyl(0, y1 + 2.6 + R0 * 0.9, 0, 0.5, 0.5, 8);
          } else {
            mb.use(c, S.mat).box(-w, bot, -w, w, y1, w, 'xXzZ');
            if (lod < 2) {
              mb.use(S.acc, M.PLASTER);
              for (const a of [-1, 1])
                for (const e of [-1, 1]) mb.cbox(a * (w + 0.22), 0, e * (w + 0.22), 0.5, y1, 0.5, 'xXzZ');
            }
            mb.use(cc, M.CONCRETE).box(-3.1, y1, -3.1, 3.1, y1 + 0.4, 3.1, 'xXyzZY');
            mb.use(c, S.mat).box(-2.8, y1 + 0.4, -2.8, 2.8, y1 + 4.4, 2.8, 'xXzZ');
            mb.use(S.acc, M.METAL_PANEL).box(-3, y1 + 4.4, -3, 3, y1 + 4.9, 3, lod === 2 ? 'xXzZY' : 'xXyzZY');
            num(y1 + 1.1, 2.8, 2.6);
            if (!lod) for (let y = 3.4; y < y1 - 3; y += 3.6) K.windowGeo(mb, 0, y, w, 0.7, 1.1, { kind: 'fixed' });
          }
          if (lod) return;
          if (kind !== 'frame') {
            const z1 = { mushroom: 1.62, ball: 1.17, box: w }[kind];
            K.door(mb, 0, 0, z1, 0.95, 2.05, { kind: 'metal', hex: S.door });
          }
          K.lightningRod(
            mb,
            0,
            0,
            { mushroom: y1 + 5.4, frame: y1 + 5.5, ball: y1 + 3 + R0 * 0.92, box: y1 + 4.9 }[kind],
            2.6,
          );
          K.fence(
            mb,
            [
              [-5.4, 5.4],
              [5.4, 5.4],
              [5.4, -5.4],
              [-5.4, -5.4],
            ],
            0,
            { kind: 'mesh', h: 1.8, closed: true, gates: [[4.4, 6.4]] },
          );
          K.gardenShed(mb, -4.8, -4.6, 2.4, 3, 0, { h: 2.4, hex: 0xdde2da });
        });
      },
    };
  },
);

export const archetypes = [
  walkup,
  rows,
  gallery,
  twin,
  renov,
  terrace,
  zigzag,
  courtyard,
  star,
  point,
  boxes,
  shops,
  centre,
  park,
];
archetypes.forEach(fitHouse); // far boxes and the colours of the simpler levels follow the mesh
