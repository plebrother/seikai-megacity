// Narrow shop houses, pencil buildings and bar streets: lots 4 to 14 m wide, 10 to 26 m deep, 1 to 9 storeys.
// How it works: plan() and the plan of an archetype decide everything from private random streams (P.S(tag)), so all levels of detail and far() agree.
// P.boxes / P.roofs describe the volume; lod 2 and far() are made from them alone. Fronts are built in wall frames (kit: onSide), outside = +z.
//   general      market house kanban showa brick pencil flats stair step clinic boutique piloti twin corner
//   style akiba  media parts maid figure arcade        style kabuki  bars alley show host izakaya
import { lotLife } from './houses_walls.js';
import { fitHouse } from './farhouse.js';
import { M, FAR } from '../../core/matids.js';
import { BFLAG } from '../../core/constants.js';
import { triangulate } from '../../core/geo.js';
import { mixHex } from '../../core/plantkit.js';
import {
  lotBase,
  onSide,
  at,
  hollow,
  disc,
  beam,
  sweep,
  strip,
  wallColors,
  roofColors,
  vary,
  trashCorner,
  plantBed,
  yardTree,
  prop,
  windowGeo,
  bayWindow,
  door,
  shutterBox,
  sash,
  awning,
  shopFront,
  goods,
  cafeTables,
  noren,
  planterPot,
  balconyStack,
  balcony,
  railing,
  laundry,
  exteriorStair,
  spiralStair,
  galleryCorridor,
  ladder,
  acUnit,
  acColumn,
  meterBoxes,
  pipeRun,
  ductRiser,
  cableBox,
  vent,
  lampWall,
  ivy,
  parapet,
  gableRoof,
  hipRoof,
  waterTank,
  antenna,
  roofClutter,
  fasciaSign,
  billboardFrame,
  signTower,
  lantern,
  neonOutline,
  chamferedCorner,
  roundedCorner,
} from '../../core/buildkit.js';

export const family = 'shopstreet';
const TAU = Math.PI * 2,
  lerp = (a, b, t) => a + (b - a) * t,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  range = (n) => Array.from({ length: Math.max(0, n) }, (_, i) => i);
const NAVY = 0x46547a,
  CREAM = 0xf8f4ea,
  WARM = 0xfff0cc,
  GOLD = 0xe2b64c,
  STEEL = 0x8b99a8;

// ================================================================================================ trades: what a shop sells decides its front, signs and goods
// k = front of the kit (shopFront), g = sign group, h / s / v = slots of the sign atlas (boards 4:1, plates 1:1, blades 1:4), ac = accent, aw = [share, awning], goods, x = extra on the pavement
const TR = {
  ramen: { k: 'restaurant', g: 'food', h: [40, 48], s: [10], v: [0, 9], ac: 0xe5522f, x: 'flags', top: 'bowl' },
  izakaya: { k: 'restaurant', g: 'food', h: [42, 47, 55], s: [11], v: [8, 16, 31], ac: 0xd8453a, x: 'lanterns' },
  sushi: { k: 'restaurant', g: 'food', h: [41, 53, 45], s: [11], v: [26, 7], ac: 0x4a5a94, x: 'board' },
  diner: { k: 'restaurant', g: 'food', h: [43, 46, 52, 48], s: [10], v: [4, 29], ac: 0xef8a4a, x: 'flags' },
  cafe: {
    k: 'cafe',
    g: 'shop',
    h: [3, 9, 34],
    s: [7, 8],
    v: [6],
    ac: 0x5f8a78,
    aw: [0.8, 'slope'],
    goods: 'tables',
    x: 'board',
  },
  bakery: { k: 'cafe', g: 'shop', h: [2, 17, 28], s: [9], v: [6], ac: 0xd98b4a, aw: [0.9, 'barrel'], x: 'board' },
  flower: {
    k: 'glass',
    g: 'shop',
    h: [8],
    s: [19],
    v: [6, 25],
    ac: 0x3f9a78,
    aw: [0.8, 'slope'],
    goods: 'flowers',
    x: 'plants',
  },
  grocer: { k: 'open', g: 'shop', h: [11, 19], s: [29], v: [22], ac: 0x4fa85a, aw: [0.9, 'slope'], goods: 'fruit' },
  fish: { k: 'open', g: 'shop', h: [27, 45], s: [11], v: [7], ac: 0x2f7fc9, aw: [0.9, 'slope'], goods: 'boxes' },
  pharmacy: { k: 'glass', g: 'shop', h: [10, 31], s: [2, 3], v: [57], ac: 0x3f9a78, goods: 'boxes', x: 'board' },
  konbini: { k: 'konbini', g: 'shop', h: [20, 36], s: [4, 5, 6], v: [6], ac: 0x2f7fc9, goods: false, x: 'bikes' },
  barber: { k: 'glass', g: 'shop', h: [14], s: [18], v: [6], ac: 0x4f78c0, aw: [0.3, 'slope'], x: 'pole' },
  books: { k: 'glass', g: 'shop', h: [1, 12], s: [13], v: [21], ac: 0x7a6ab0, aw: [0.6, 'slope'], goods: 'books' },
  clothes: { k: 'glass', g: 'shop', h: [13, 25, 33], s: [30], v: [6], ac: 0xd8688a, aw: [0.4, 'barrel'], x: 'plants' },
  bikes: { k: 'open', g: 'shop', h: [16], s: [16], v: [6], ac: 0x3f9a78, goods: 'boxes', x: 'bikes' },
  laundry: { k: 'konbini', g: 'shop', h: [35], s: [26], v: [6], ac: 0x35a3a8, goods: false },
  zakka: {
    k: 'glass',
    g: 'shop',
    h: [0, 23, 24, 37, 15],
    s: [27, 23],
    v: [15],
    ac: 0xf2b33c,
    aw: [0.5, 'slope'],
    goods: 'books',
  },
  optic: { k: 'glass', g: 'shop', h: [18, 38, 39], s: [30], v: [61], ac: 0x35a3a8 },
  sweets: {
    k: 'cafe',
    g: 'shop',
    h: [5, 22, 57],
    s: [8],
    v: [19, 20],
    ac: 0xf08fb0,
    aw: [0.8, 'barrel'],
    x: 'flags',
    top: 'cone',
  },
  music: { k: 'glass', g: 'shop', h: [30, 90], s: [22], v: [1], ac: 0x7a6ab0 },
  realty: { k: 'glass', g: 'office', h: [65, 63, 79], s: [27], v: [65], ac: 0xef8a4a, x: 'flags' },
  wagashi: { k: 'old', g: 'old', h: [96, 97, 102, 110], s: [29], v: [83, 76], ac: 0x4a5a94, x: 'board' },
  tea: { k: 'old', g: 'old', h: [98, 4], s: [29], v: [77], ac: 0x5f8a58, x: 'plants' },
  sake: { k: 'old', g: 'old', h: [102, 47], s: [11], v: [79, 8], ac: 0x7d5f45, goods: 'boxes' },
  soba: { k: 'restaurant', g: 'old', h: [105, 111], s: [20], v: [81, 9], ac: 0x4a5a94, x: 'board' },
  craft: { k: 'old', g: 'old', h: [99, 101, 107], s: [25], v: [87], ac: 0x8f6a4a },
  parts: { k: 'open', g: 'shop', h: [21, 7, 78], s: [28], v: [18], ac: 0x5b6fb5, goods: 'boxes' },
  shut: { k: 'closed', g: 'poor', h: [0, 24, 32, 12], s: [27], v: [6], ac: 0x8b99a8 },
  bar: { k: 'restaurant', g: 'fun', h: [59, 86, 92], s: [11], v: [3, 11, 49], ac: 0x7a5a9a },
};
const FOOD = /ramen|izakaya|sushi|diner|soba|bar/;
const MIX = {
  // trades by quarter; the weights follow the position in the list
  modern: [
    'ramen',
    'cafe',
    'konbini',
    'pharmacy',
    'izakaya',
    'clothes',
    'optic',
    'diner',
    'zakka',
    'sweets',
    'books',
    'realty',
    'sushi',
    'music',
  ],
  local: [
    'cafe',
    'barber',
    'laundry',
    'flower',
    'bakery',
    'diner',
    'konbini',
    'pharmacy',
    'realty',
    'books',
    'bikes',
    'zakka',
    'clothes',
    'izakaya',
  ],
  old: [
    'wagashi',
    'soba',
    'tea',
    'izakaya',
    'barber',
    'sake',
    'craft',
    'bakery',
    'flower',
    'books',
    'ramen',
    'zakka',
    'shut',
  ],
  market: ['grocer', 'fish', 'grocer', 'flower', 'tea', 'bakery', 'zakka'],
  fun: ['ramen', 'izakaya', 'bar', 'diner', 'sushi', 'konbini', 'music', 'sweets'],
  chic: ['cafe', 'clothes', 'flower', 'bakery', 'optic', 'books', 'sweets', 'music'],
};
const tradeOf = (r, mix, int = 0.5) =>
  int < 0.35 && r.chance(0.3 - int * 0.6) ? 'shut' : MIX[mix][Math.floor(r.next() ** 1.1 * MIX[mix].length)];
/** Tenants of the upper storeys: [board, blade, plate]; the same firm signs on the wall, on the sign ladder and in the window. */
const TEN = {
  office: [
    [64, 56, 27],
    [66, 58, 28],
    [68, 58, 31],
    [70, 67, 13],
    [74, 60, 17],
    [65, 65, 27],
    [72, 63, 31],
    [78, 63, 28],
  ],
  clinic: [
    [60, 57, 2],
    [61, 59, 14],
    [67, 61, 3],
    [73, 57, 2],
    [77, 57, 3],
    [60, 66, 15],
  ],
  study: [
    [62, 64, 13],
    [69, 64, 13],
    [75, 60, 17],
    [30, 1, 22],
    [94, 21, 17],
  ],
  fun: [
    [80, 1, 22],
    [87, 24, 23],
    [95, 23, 30],
    [85, 15, 23],
    [82, 5, 23],
    [90, 1, 22],
    [88, 30, 22],
    [59, 3, 11],
  ],
  food: [
    [42, 8, 11],
    [55, 16, 11],
    [44, 17, 10],
    [41, 26, 29],
    [49, 11, 7],
    [54, 4, 10],
    [56, 14, 10],
    [3, 6, 7],
    [58, 31, 29],
  ],
  night: [
    [86, 35, 11],
    [59, 3, 11],
    [92, 37, 30],
    [47, 40, 11],
    [80, 48, 22],
    [88, 43, 22],
    [84, 33, 30],
    [57, 45, 7],
    [95, 47, 30],
  ],
};
const tenants = (r, n, mix) => {
  const L = mix.flatMap((m) => TEN[m]);
  r.shuffle(L);
  return range(n).map((i) => L[i % L.length]);
};

// ================================================================================================ plan of a lot
const access = (b) => ({ x0: -b.w / 2 + 0.35, x1: b.w / 2 - 0.35, maxDepth: 1.3 });
/** Lot, set-backs, colours and heights. o: pal (wallColors group), front / back [min, max] m, gap [min, max] at the sides, alley [chance, min lot width], f0 [min, max] ground floor height, mix (trades), ten (tenants). */
function plan(b, rng, o = {}) {
  const S = (t) => rng.fork(t),
    r = S('plan'),
    c = { ...wallColors(r, o.pal || 'shop'), ...roofColors(r) },
    X = b.w / 2,
    Z = b.d / 2,
    acc = lotBase(b, null, 2, { front: access(b) }),
    flat = (b.front || 0) > -0.3,
    st = b.flags & BFLAG.SIDE_L ? 'l' : b.flags & BFLAG.SIDE_R ? 'r' : null;
  let F = r.f(...(o.front || [0.6, 1.15]));
  if (!flat) F = Math.max(F, acc.depth + (acc.stairs.some((s) => s.kind === 'side') ? 1.05 : 0.35));
  F = Math.min(F, b.d * 0.34);
  const B = Math.min(r.f(...(o.back || [0.7, 1.7])), b.d * 0.16),
    g = o.gap || [0.08, 0.26],
    G = { l: r.f(...g), r: r.f(...g) },
    k = [r.next(), r.next(), r.next()];
  let al = null;
  if (o.alley && b.w > (o.alley[1] || 6.4) && k[0] < o.alley[0]) {
    al = st === 'l' ? 'r' : st === 'r' ? 'l' : k[1] < 0.5 ? 'l' : 'r';
    G[al] = 0.95 + k[2] * 0.25;
  }
  if (st) G[st] = 0.45;
  const q = { x0: -X + G.l, x1: X - G.r, z0: -Z + B, z1: Z - F },
    f0 = r.f(...(o.f0 || [3.3, 3.8])),
    fh = b.floorH,
    n = b.floors - 1,
    int = b.int ?? 0.5,
    worn = int < 0.32,
    H = f0 + n * fh;
  const sm =
    st || al || b.floors > 4 || r.chance(0.35)
      ? M.WIN_SMALL
      : worn && r.chance(0.5)
        ? M.CORRUGATED
        : r.pick([M.PLASTER, M.PLASTER, M.TILE_SMALL]);
  const P = {
    b,
    S,
    c,
    X,
    Z,
    F,
    B,
    G,
    al,
    st,
    q,
    f0,
    fh,
    n,
    H,
    int,
    worn,
    flat,
    sm,
    smHex: r.chance(0.5) ? c.wall : c.wall2,
    fm: M.WIN_PUNCHED,
    fac: FAR.PUNCHED,
    pave: r.pick(['paving', 'stone', 'brick', 'tile', 'setts', 'concrete', 'plaza']),
    roofs: [],
    trade: tradeOf(r, o.mix || 'modern', int),
    trade2: tradeOf(r, o.mix || 'modern', int),
    ten: tenants(S('ten'), n, o.ten || ['office', 'clinic', 'study']),
    par: r.f(0.6, 1.15),
  };
  P.boxes = [{ ...q, y0: 0, y1: H }];
  return P;
}
/** Paving, back yard and foundation. holes: footprint boxes on the ground (default: the main volume). */
function ground(mb, P, lod, holes = [P.q], yards = []) {
  if (lod > 1) {
    for (const k of P.boxes) if (!k.y0) for (const s of 'frbl') skin(mb, k, s, -P.b.drop, 0, M.PLASTER, P.c.base);
    return;
  }
  const { X, Z, q } = P;
  lotLife(P.b, mb, lod, {
    kind: P.pave,
    footprint: holes,
    front: access(P.b),
    rim: false,
    yards: [
      { x0: -X, z0: -Z, x1: X, z1: q.z0, kind: 'concrete' },
      ...(P.al
        ? [{ x0: P.al === 'l' ? -X : q.x1, z0: q.z0, x1: P.al === 'l' ? q.x0 : X, z1: q.z1, kind: 'concrete' }]
        : []),
      ...yards,
    ],
  });
}
const farOf = (P) => ({
  color: P.c.wall,
  roof: P.roofs[0]?.hex ?? P.c.flat,
  fac: P.fac,
  boxes: P.boxes
    .slice(0, 3)
    .map((k) => [
      (k.x0 + k.x1) / 2,
      (k.z0 + k.z1) / 2,
      k.x1 - k.x0,
      k.z1 - k.z0,
      k.y0,
      k.y1 + (k.top === false ? P.roofs[0].rise * 0.55 : P.par),
    ]),
});
function drawRoofs(mb, P, lod) {
  for (const k of P.roofs)
    (k.kind === 'hip' ? hipRoof : gableRoof)(
      mb,
      k.x0,
      k.z0,
      k.x1,
      k.z1,
      k.y,
      k.rise,
      {
        axis: k.axis,
        over: k.over ?? 0.3,
        hex: k.hex,
        mat: k.mat ?? M.ROOF_TILE,
        gable: k.gable ?? P.c.wall,
        gableMat: k.gm ?? M.PLASTER,
        rafters: k.rafters,
        ornament: k.ornament,
      },
      lod,
    );
}

// ================================================================================================ walls   (wall frame: x along the wall, z = 0, outside +z)
const Q = (mb, x0, y0, x1, y1, z = 0) => (x1 - x0 > 0.01 && y1 - y0 > 0.01 ? mb.box(x0, y0, z, x1, y1, z, 'Z') : mb);
const Bx = (mb, hex, mat, ...a) => mb.use(hex, mat).box(...a);
const frontOf = (mb, k, fn) => onSide(mb, k, 'f', fn);
/** One whole side of a box; surface materials keep their uv in metres. */
function skin(mb, k, side, y0, y1, mat, hex, bay = 2.8, fh = 3.1) {
  if (y1 - y0 < 0.05) return;
  onSide(mb, k, side, (L) => {
    if (mat >= 40) mb.facade(0, 0, L, 0, y0, y1, mat, bay, fh, hex);
    else Q(mb.use(hex, mat), 0, y0, L, y1);
  });
}
/** Side and back walls of the whole building; a side that lies on a street gets windows and shop glazing. */
/** Life on a closed side wall, which shows wherever the neighbour is lower or set back: belt courses, a column of small bathroom windows, vents with streaks, a patch of new plaster. */
function flank(mb, P, k, s, hex) {
  const r = P.S('flank' + s),
    L = k.z1 - k.z0,
    H = k.y1 - k.y0;
  if (L < 4 || H < 4) return;
  const fh = P.fh || 3,
    g = k.y0 ? k.y0 : Math.min(P.f0, k.y1),
    n = Math.max(0, Math.floor((k.y1 - g - 0.4) / fh)),
    u = L * r.f(0.24, 0.42),
    v = L * r.f(0.62, 0.8),
    ww = r.pick([0.6, 0.75, 0.9]),
    wh = r.pick([0.55, 0.8, 0.9]);
  onSide(mb, k, s, () => {
    mb.use(mixHex(hex, 0x6f7c95, 0.16), M.PLAIN);
    for (let i = 0; i <= n; i++)
      if (g + i * fh < k.y1 - 0.3) Q(mb, 0.02, g + i * fh - 0.03, L - 0.02, g + i * fh + 0.03, 0.024);
    if (r.chance(0.8))
      for (let i = 0; i < Math.min(n, 5); i++)
        windowGeo(mb, u, g + i * fh + 1.25, 0, ww, wh, {
          hex: 0xdfe4e6,
          hood: r.chance(0.3) ? 'flat' : undefined,
          grille: i === 0 && r.chance(0.5) ? STEEL : undefined,
        });
    for (let i = 0; i < Math.min(n, 5); i++)
      if (r.chance(0.6)) {
        const y = g + i * fh + 2.05,
          x = v + r.f(-0.5, 0.5);
        vent(mb, x, y, 0, { w: 0.28 });
        mb.use(mixHex(hex, 0x76839a, 0.3), M.PLAIN);
        Q(mb, x - 0.07, y - 0.75, x + 0.07, y - 0.22, 0.024);
      }
    if (H > 6 && r.chance(0.4)) {
      const x = r.f(0.3, 0.6) * L,
        w = r.f(0.9, 1.7),
        y = 0.5 + r.f(0, 0.5);
      mb.use(mixHex(hex, 0xffffff, 0.35), M.PLASTER);
      Q(mb, x, y, Math.min(L - 0.2, x + w), y + r.f(0.8, 1.4), 0.026);
    }
  });
}
function sides(mb, P, k = P.boxes[0], lod = 0, { rear = M.WIN_SMALL, which = 'lrb' } = {}) {
  for (const s of which) {
    const g = k.y0 ? k.y0 : Math.min(P.f0, k.y1),
      m = s === 'b' ? rear : P.sm,
      hex = s === P.st ? (k.hex ?? P.c.wall) : P.smHex;
    if (s === P.st && !k.y0) {
      onSide(mb, k, s, (L) => {
        const a = L * 0.55,
          u = s === 'l' ? L - a : 0;
        mb.facade(u, 0, u + a, 0, 0, g, M.SHOPFRONT, 3.6, g, hex);
        Q(mb.use(P.c.base, M.TILE_SMALL), s === 'l' ? 0 : a, 0, s === 'l' ? u : L, g);
      });
      skin(mb, k, s, g, k.y1, P.fm, hex, P.bay, P.fh);
      continue;
    }
    if (m < 40) {
      skin(mb, k, s, k.y0, k.y1, m, hex);
      if (!lod && s !== 'b') flank(mb, P, k, s, hex);
      continue;
    }
    if (!k.y0) skin(mb, k, s, 0, g, s === 'b' || !P.worn ? M.PLASTER : M.WALL_STAIN, hex);
    skin(mb, k, s, g, k.y1, m, hex, 3, P.fh);
  }
}
/** Openings [a, b, sill, head, nx, ny, o] of one storey as real holes with reveals, repeated over n storeys from y0. */
function windows(mb, L, y0, n, fh, ops, { hex, mat = M.PLASTER, frame = 0xf4f4f0, rec = 0.14, sill, top = 0 } = {}) {
  let x = 0;
  const Y1 = y0 + n * fh + top;
  Q(mb.use(hex, mat), 0, y0, L, Y1, -0.6);
  for (const [a, b, c, d] of ops) {
    Q(mb.use(hex, mat), x, y0, a, Y1);
    for (let i = 0; i < n; i++) Q(mb, a, i ? y0 + (i - 1) * fh + d : y0, b, y0 + i * fh + c);
    Q(mb, a, y0 + (n - 1) * fh + d, b, Y1);
    x = b;
  }
  Q(mb.use(hex, mat), x, y0, L, Y1);
  for (const [a, b, c, d, nx, ny, o = {}] of ops)
    for (let i = 0; i < n; i++) {
      const y = y0 + i * fh,
        g = o.glass?.[i % o.glass.length];
      hollow(mb.use(mixHex(hex, 0xffffff, 0.25), M.PLAIN), a, y + c, 0.05 - rec, b, y + d, 0, 'xXyY');
      sash(mb, a, y + c, b, y + d, 0.05 - rec, { t: 0.055, rec: 0.045, nx, ny, hex: frame, glass: g });
      if (sill !== undefined && o.sill !== false)
        Bx(mb, sill, M.CONCRETE, a - 0.07, y + c - 0.08, 0, b + 0.07, y + c, 0.12, 'xXyYZ');
    }
}
/** Window layouts: { ops, mat of the far pattern, bay, far class, rec }. k: band full punch tall loft asym core. */
function winStyle(k, L, fh, r) {
  const m = clamp(L * 0.06, 0.22, 0.5),
    hd = fh - 0.45,
    side = r.chance(0.5),
    row = (n, w, c, d, nx, ny) =>
      range(n).map((i) => {
        const x = m + ((L - 2 * m) * (i + 0.5)) / n;
        return [x - w / 2, x + w / 2, c, d, nx, ny];
      }),
    N = (s) => Math.max(1, Math.round((L - 2 * m) / s)),
    flip = (o) => (side ? o : o.map(([a, b, ...t]) => [L - b, L - a, ...t]).reverse());
  switch (k) {
    case 'band':
      return {
        ops: [[m, L - m, 0.95, hd, Math.max(2, Math.round(L / 1.3)), 1]],
        mat: M.WIN_RIBBON,
        bay: 3,
        far: FAR.RIBBON,
      };
    case 'full':
      return {
        ops: [[m, L - m, 0.3, fh - 0.3, Math.max(2, Math.round(L / 1.15)), 1]],
        mat: M.CURTAIN_GRID,
        bay: 2.4,
        far: FAR.CURTAIN,
      };
    case 'tall': {
      const n = Math.max(2, N(1.35));
      return {
        ops: row(n, Math.min(0.8, ((L - 2 * m) / n) * 0.62), 0.35, hd + 0.05, 1, 2),
        mat: M.WIN_HOTEL,
        bay: 1.4,
        far: FAR.PUNCHED,
      };
    }
    case 'loft': {
      const n = N(3),
        w = (L - 2 * m) / n - 0.4;
      return {
        ops: row(n, w, 0.7, fh - 0.38, Math.max(2, Math.round(w / 0.62)), 3),
        mat: M.WIN_LOFT,
        bay: 3,
        far: FAR.PUNCHED,
      };
    }
    case 'asym': {
      const a = m + 0.62;
      return {
        ops: flip([
          [m, a, 1.35, hd, 1, 1],
          [a + 0.55, L - m, 0.75, hd, Math.max(2, Math.round((L - a) / 1.4)), 1],
        ]),
        mat: M.WIN_DOUBLE,
        bay: 2.6,
        far: FAR.PUNCHED,
      };
    }
    case 'core': {
      const a = Math.min(1.75, L * 0.3);
      return {
        ops: flip([
          [a * 0.34, a * 0.34 + 0.55, 1.2, hd, 1, 1],
          [a, L - m, 0.3, fh - 0.28, Math.max(2, Math.round((L - a) / 1.15)), 1],
        ]),
        mat: M.CURTAIN_GRID,
        bay: 2.2,
        far: FAR.CURTAIN,
        core: side ? [0, a] : [L - a, L],
      };
    }
    default: {
      const n = N(2.7);
      return {
        ops: row(n, Math.min(1.8, ((L - 2 * m) / n) * 0.64), 0.9, hd, 2, 1),
        mat: M.WIN_PUNCHED,
        bay: 2.7,
        far: FAR.PUNCHED,
      };
    }
  }
}
/** Sets the pattern of the front that the coarse levels use. */
const useStyle = (P, k, L = P.q.x1 - P.q.x0) => {
  const w = winStyle(k, L, P.fh, P.S('win'));
  P.w = w;
  P.fm = w.mat;
  P.bay = w.bay;
  P.fac = w.far;
  return w;
};
/** Upper front of a box: real windows on lod 0, the pattern on lod 1. */
function upper(
  mb,
  P,
  k,
  lod,
  { y0 = P.f0, n = P.n, hex = P.c.wall, mat = M.PLASTER, sill, bands, rec, ops = P.w.ops, top = 0 } = {},
) {
  if (n < 1) return;
  if (lod) {
    skin(mb, k, 'f', y0, y0 + n * P.fh + top, P.fm, hex, P.bay, P.fh);
    return;
  }
  frontOf(mb, k, (L) => {
    windows(mb, L, y0, n, P.fh, ops, { hex, mat, frame: P.c.frame, sill, rec, top });
    if (bands !== undefined)
      for (const i of range(n))
        Bx(mb, bands, M.PLASTER, 0.02, y0 + i * P.fh - 0.09, 0, L - 0.02, y0 + i * P.fh + 0.09, 0.07, 'xXyYZ');
  });
}
let LOD = 0;
/** Flat polygon facing +z, and the same as a board from z0 to z1 (lod 2: its front only). Points [x, y]. */
function face(mb, p, z) {
  if (LOD > 1 && p.length > 8) p = p.filter((_, i) => i % 2 === 0);
  const k = mb.nv;
  for (const [x, y] of p) mb.v(x, y, z, 0, 0, 1, x, y);
  for (const [a, b, c] of triangulate(p)) {
    const s = (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]);
    if (Math.abs(s) > 1e-7) s > 0 ? mb.i3(k + a, k + b, k + c) : mb.i3(k + a, k + c, k + b);
  }
  return mb;
}
function board(mb, p, z0, z1, { back = false } = {}) {
  let A = 0;
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length];
    A += a[0] * b[1] - b[0] * a[1];
  });
  if (A < 0) p = p.slice().reverse();
  face(mb, p, z1);
  if (LOD < 2)
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length];
      mb.quad([...a, z1], [...a, z0], [...b, z0], [...b, z1]);
    });
  if (back && LOD < 2)
    at(mb, 0, 0, z0, Math.PI, () =>
      face(
        mb,
        p.map(([x, y]) => [-x, y]),
        0,
      ),
    );
  return mb;
}
const oval = (cx, cy, rx, ry = rx, n = 10, a0 = 0) =>
  range(n).map((i) => [cx + Math.cos(a0 + (i / n) * TAU) * rx, cy + Math.sin(a0 + (i / n) * TAU) * ry]);
const heart = (cx, cy, s) =>
  [
    [0, -0.95],
    [0.55, -0.4],
    [0.95, 0.1],
    [0.98, 0.5],
    [0.72, 0.8],
    [0.36, 0.78],
    [0, 0.42],
    [-0.36, 0.78],
    [-0.72, 0.8],
    [-0.98, 0.5],
    [-0.95, 0.1],
    [-0.55, -0.4],
  ].map(([x, y]) => [cx + x * s, cy + y * s]);
const star = (cx, cy, r, k = 0.45, n = 5) =>
  range(n * 2).map((i) => {
    const a = Math.PI / 2 + (i * Math.PI) / n,
      q = i % 2 ? r * k : r;
    return [cx + Math.cos(a) * q, cy + Math.sin(a) * q];
  });
/** Cuts a polygon at a rectangle. */
function clip(p, x0, y0, x1, y1) {
  for (const [i, v, s] of [
    [0, x0, 1],
    [0, x1, -1],
    [1, y0, 1],
    [1, y1, -1],
  ]) {
    const o = [];
    p.forEach((a, j) => {
      const b = p[(j + 1) % p.length],
        da = (a[i] - v) * s,
        db = (b[i] - v) * s;
      if (da >= 0) o.push(a);
      if (da >= 0 !== db >= 0) {
        const t = da / (da - db);
        o.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]);
      }
    });
    p = o;
    if (p.length < 3) return [];
  }
  return p.filter((a, j) => {
    const b = p[(j + 1) % p.length];
    return Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-4;
  });
}

// ================================================================================================ signs
/** Plate sign on an arm, printed on both sides. */
function plate(mb, x, y, z, slot, w = 0.7, lod = 0, out = 0.12) {
  if (lod) return;
  mb.bladeSign('s', slot, x, y + w / 2, z + out + w / 2, w, w, 0.14, 0xe9ecee);
  Bx(mb, 0x7d8894, M.PLAIN, x - 0.03, y + w * 0.7, z, x + 0.03, y + w * 0.78, z + out, 'xXyY');
}
/** Sign ladder: one box per storey on a common pair of rails, printed on both sides. list = tenants. */
function signLadder(mb, x, y0, fh, list, z, w = 0.7, lod = 0, { rim = 0xe9ecee, out = 0.14, mode = 0 } = {}) {
  if (lod > 1) return;
  list.forEach((t, i) => {
    const v = mode !== 1 && (mode === 2 || i % 2 === 0) && fh > 2.7,
      h = v ? Math.min(w * 4, fh - 0.2) : Math.min(w, fh - 0.2);
    if (lod && !v) return;
    mb.bladeSign(v ? 'v' : 's', v ? t[1] : t[2], x, y0 + i * fh + fh / 2, z + out + w / 2, w, h, lod ? 0.3 : 0.2, rim);
  });
  if (!lod)
    for (const k of [0.12, w - 0.12])
      Bx(
        mb,
        0x7d8894,
        M.PLAIN,
        x - 0.03,
        y0,
        z + out + k - 0.03,
        x + 0.03,
        y0 + list.length * fh,
        z + out + k + 0.03,
        'xXzZY',
      );
  if (!lod)
    for (const i of range(list.length))
      beam(
        mb.use(0x7d8894, M.PLAIN),
        [x, y0 + i * fh + 0.02, z - 0.02],
        [x, y0 + i * fh + 0.14, z + out + 0.1],
        0.05,
        0.05,
        false,
      );
}
/** Tenant boards on the spandrels (mode 0) or lettering in the windows (mode 1). */
function tenantBoards(mb, x0, x1, y0, fh, list, z, lod, { mode = 0, skip = () => false, under = 9 } = {}) {
  if (lod > 1) return;
  const w = Math.min(x1 - x0, 3),
    m = (x0 + x1) / 2;
  list.forEach((t, i) => {
    if (skip(i)) return;
    const y = y0 + i * fh;
    if (mode) {
      mb.sign('h', t[0], m, y + 1.15, z + (lod ? 0.1 : 0.03), w * 0.86);
      return;
    }
    const h = Math.min(0.72, w / 4 + 0.06, under > 0.5 ? under - 0.2 : 9);
    fasciaSign(mb, m, y + 0.08, z, w, h, { slot: t[0], d: 0.13 }, null, lod);
  });
}
/** Folding board, light box or flags on the pavement. */
function aboard(mb, x, y, z, slot, yaw = 0, hex = 0xb98a5e) {
  at(mb, x, y, z, yaw, () => {
    for (const e of [0, Math.PI])
      at(mb, 0, 0, 0, e, () => {
        mb.push().translate(0, 0, 0.24).rotateX(-0.22);
        Bx(mb, hex, M.WOOD, -0.29, 0, -0.03, 0.29, 0.96, 0, 'xXYZz');
        mb.sign('s', slot, 0, 0.62, 0.022, 0.5, 0.5);
        mb.pop();
      });
  });
}
function lightBox(mb, x, y, z, slot, w = 0.42) {
  const t = w * 4;
  Bx(mb, 0x7d8894, M.PLAIN, x - w / 2 - 0.05, y, z - 0.18, x + w / 2 + 0.05, y + 0.1, z + 0.18);
  Bx(mb, 0xf4f4f0, M.PLAIN, x - w / 2 - 0.03, y + 0.1, z - 0.1, x + w / 2 + 0.03, y + t + 0.16, z + 0.1, 'xXyYzZ');
  mb.sign('v', slot, x, y + 0.13 + t / 2, z + 0.122, w, t);
  mb.sign('v', slot, x, y + 0.13 + t / 2, z - 0.122, w, t, Math.PI);
}
function flags(mb, x0, x1, y, z, slot, n = 2) {
  for (const i of range(n))
    at(mb, lerp(x0, x1, n > 1 ? i / (n - 1) : 0.5), y, z, i % 2 ? 0.25 : -0.2, () => {
      mb.use(0xe9ecee, M.PLAIN).cyl(0, 0, 0, 0.02, 2.4, 4);
      mb.cbox(0, 0, 0, 0.3, 0.1, 0.3);
      mb.box(0, 2.3, -0.012, 0.5, 2.325, 0.012, 'xXyYzZ');
      for (const e of [0, Math.PI]) mb.sign('v', slot, 0.25, 1.38, 0, 0.45, 1.8, e);
    });
}
/** Row of paper lanterns under an eave. */
const lanterns = (mb, x0, x1, y, z, n, hexes = [0xe5482f], r = 0.17) => {
  mb.use(0x7d5f45, M.PLAIN).box(x0, y, z - 0.02, x1, y + 0.04, z + 0.02, 'xXyYzZ');
  for (const x of [x0 + 0.06, x1 - 0.1]) mb.box(x, y + 0.045, 0, x + 0.04, y + 0.075, z, 'xXyYZ');
  for (const i of range(n))
    lantern(mb, lerp(x0 + r, x1 - r, n > 1 ? i / (n - 1) : 0.5), y, z, r, { hex: hexes[i % hexes.length] });
};
/** Turning barber's pole. */
function barberPole(mb, x, y, z) {
  Bx(mb, 0xd3dade, M.PLAIN, x - 0.1, y + 0.3, z, x + 0.1, y + 0.4, z + 0.1, 'xXyY');
  [0xe5522f, CREAM, 0x3f7fd0, CREAM, 0xe5522f, CREAM, 0x3f7fd0].forEach((c, i) =>
    mb.use(c, M.EMISSIVE, 40).cyl(x, y + i * 0.1, z + 0.2, 0.085, 0.1, 9, { cap: false }),
  );
  for (const Y of [y - 0.08, y + 0.7]) mb.use(0xc9d2d8, M.PLAIN).cyl(x, Y, z + 0.2, 0.11, 0.08, 9, { capBottom: true });
}
/** Big three-dimensional trade signs that stand on a ledge, about s wide. */
const THINGS = {
  bowl(mb, s, hex = 0xe5522f) {
    const r = s / 2;
    mb.use(hex, M.PLAIN).cyl(0, 0, 0, r * 0.45, r * 0.12, 10);
    mb.cyl(0, r * 0.12, 0, r * 0.55, r * 0.75, 12, { r1: r, cap: false });
    mb.use(CREAM, M.PLAIN).cyl(0, r * 0.62, 0, r * 0.955, r * 0.12, 12, { r1: r + 0.02, cap: false });
    mb.use(0xf2c46a, M.PLAIN).cyl(0, r * 0.8, 0, r * 0.95, r * 0.02, 12);
    for (const i of range(3))
      mb.use([0xf4e2b0, 0xffffff, 0x6fb45c][i], M.PLAIN).sphere(
        Math.cos(i * 2.1) * r * 0.45,
        r * 0.82,
        Math.sin(i * 2.1) * r * 0.45,
        r * 0.27,
        7,
        3,
        { half: true, sy: 0.6 },
      );
    for (const k of [-0.08, 0.1])
      beam(mb.use(0x8f6a4a, M.PLAIN), [k * r, r * 0.85, 0], [r * (0.75 + k), r * 2.1, r * 0.1], 0.07 * s, 0.05 * s);
  },
  cone(mb, s, hex = 0xf6a8c4) {
    const r = s * 0.32;
    mb.use(0xe2a95e, M.PLAIN).cyl(0, 0, 0, r * 0.25, r * 2.5, 9, { r1: r, cap: false });
    [
      [1.25, 0],
      [1.0, 0.75],
      [0.62, 1.4],
    ].forEach(([k, y], i) =>
      mb
        .use(i % 2 ? CREAM : hex, M.PLAIN)
        .cyl(0, r * (2.4 + y), 0, r * k, r * 0.78, 10, { r1: r * k * 0.62, capBottom: true }),
    );
    mb.use(hex, M.PLAIN).cyl(0, r * 4.56, 0, r * 0.38, r * 0.6, 8, { r1: 0.02, cap: false });
  },
  crab(mb, s, hex = 0xe5522f) {
    const r = s * 0.24,
      dk = mixHex(hex, 0xffffff, 0.25);
    mb.push().scale(1.35, 0.85, 0.7);
    mb.use(hex, M.PLAIN).sphere(0, r * 1.7, 0, r, 11, 6);
    mb.pop();
    mb.use(dk, M.PLAIN).sphere(0, r * 1.1, r * 0.35, r * 0.62, 8, 4);
    for (const e of [-1, 1]) {
      mb.use(hex, M.PLAIN).cyl(e * r * 0.42, r * 2.1, r * 0.3, r * 0.08, r * 0.5, 5);
      mb.use(0xffffff, M.PLAIN).sphere(e * r * 0.42, r * 2.7, r * 0.34, r * 0.2, 7, 5);
      mb.use(0x3f4a66, M.PLAIN).sphere(e * r * 0.42, r * 2.72, r * 0.5, r * 0.1, 5, 3);
      beam(mb.use(hex, M.PLAIN), [e * r * 1.15, r * 1.7, 0], [e * r * 1.75, r * 2.3, r * 0.2], r * 0.3, r * 0.3);
      mb.sphere(e * r * 1.8, r * 2.75, r * 0.2, r * 0.42, 8, 5);
      for (const [a, c] of [
        [0.24, 1],
        [-0.2, 0.8],
      ])
        mb.cyl(e * r * (1.8 + a * e * -1), r * 3, r * 0.2, r * 0.19, r * 0.72 * c, 6, { r1: 0.02, cap: false });
      for (const i of range(3)) {
        const k = [e * r * (1.75 + i * 0.05), r * (1.35 - i * 0.3), r * 0.1];
        beam(mb.use(dk, M.PLAIN), [e * r * 1.05, r * (1.5 - i * 0.2), 0], k, r * 0.15);
        beam(mb, k, [e * r * (2.05 - i * 0.12), r * (0.75 - i * 0.32), r * 0.12], r * 0.12);
      }
    }
  },
  octopus(mb, s, hex = 0xe8685a) {
    const r = s * 0.26;
    mb.use(hex, M.PLAIN).sphere(0, r * 1.75, 0, r * 1.05, 11, 7, { sy: 1.1 });
    for (const e of [-1, 1]) {
      mb.use(0xffffff, M.PLAIN).sphere(e * r * 0.42, r * 1.75, r * 0.86, r * 0.26, 7, 5);
      mb.use(0x3f4a66, M.PLAIN).sphere(e * r * 0.42, r * 1.75, r * 1.08, r * 0.12, 5, 3);
    }
    mb.use(0xf6c8a8, M.PLAIN).cyl(0, r * 1.25, r * 0.85, r * 0.16, r * 0.24, 7, { r1: r * 0.2 });
    mb.use(CREAM, M.PLAIN).cyl(0, r * 2.42, 0, r * 0.8, r * 0.16, 10, { cap: false });
    for (const i of range(7)) {
      const a = (i / 7) * TAU + 0.3,
        c = Math.cos(a),
        d = Math.sin(a) * 0.75;
      mb.use(i % 2 ? hex : mixHex(hex, 0xffffff, 0.18), M.PLAIN).tube(
        [
          [c * r * 0.4, r, d * r * 0.4],
          [c * r * 1.05, r * 0.42, d * r * 1.05],
          [c * r * 1.6, r * 0.2, d * r * 1.5],
          [c * r * 1.85, r * 0.62, d * r * 1.7],
        ],
        r * 0.17,
        5,
      );
    }
  },
  puffer(mb, s, hex = 0xf2c25a) {
    const r = s * 0.36;
    mb.use(hex, M.EMISSIVE, 30).sphere(0, r * 1.1, 0, r, 12, 7, { sy: 0.92 });
    mb.use(CREAM, M.PLAIN).sphere(0, r * 0.86, r * 0.13, r * 0.9, 10, 5, { sy: 0.8 });
    for (const e of [-1, 1]) {
      mb.use(0xffffff, M.PLAIN).sphere(e * r * 0.5, r * 1.45, r * 0.72, r * 0.24, 7, 5);
      mb.use(0x3f4a66, M.PLAIN).sphere(e * r * 0.52, r * 1.45, r * 0.9, r * 0.12, 5, 3);
      mb.use(0xef8a4a, M.PLAIN).cyl(e * r * 0.95, r * 0.95, 0, r * 0.3, r * 0.5, 5, { r1: r * 0.08 });
    }
    mb.use(0xef8a4a, M.PLAIN).cyl(0, r * 1.0, r * 0.92, r * 0.18, r * 0.12, 8, { r1: r * 0.14 });
    for (const i of range(9)) {
      const a = i * 0.7 + 0.2,
        y = 0.75 + (i % 3) * 0.2;
      mb.push()
        .translate(0, r * 1.1, 0)
        .rotateY(a)
        .rotateX(y);
      mb.cyl(0, r * 0.9, 0, r * 0.07, r * 0.26, 4, { r1: 0.01, cap: false });
      mb.pop();
    }
  },
  robot(mb, s, hex = 0x5b8fd0) {
    const u = s / 4,
      ac = GOLD,
      dk = NAVY,
      box = (h, ...a) => Bx(mb, h, M.PLAIN, ...a.map((v) => v * u), 'xXyYzZ');
    box(hex, -1.05, 0, -0.55, 1.05, 1.5, 0.6);
    box(ac, -0.6, 0.7, 0.62, 0.6, 1.2, 0.78);
    box(CREAM, -0.35, 0.1, 0.62, 0.35, 0.55, 0.72);
    box(dk, -0.3, 1.5, -0.25, 0.3, 1.75, 0.3);
    box(CREAM, -0.7, 1.75, -0.55, 0.7, 2.75, 0.55);
    box(hex, -0.86, 2.0, -0.35, -0.7, 2.5, 0.35);
    box(hex, 0.7, 2.0, -0.35, 0.86, 2.5, 0.35);
    mb.use(0x7fe8f2, M.EMISSIVE, 160).box(-0.55 * u, 2.22 * u, 0.57 * u, 0.55 * u, 2.47 * u, 0.63 * u, 'xXyYZ');
    box(dk, -0.28, 1.88, 0.57, 0.28, 2.02, 0.62);
    for (const e of [-1, 1]) {
      beam(mb.use(ac, M.PLAIN), [e * 0.1 * u, 2.7 * u, 0.4 * u], [e * 0.95 * u, 3.35 * u, 0.3 * u], 0.14 * u, 0.16 * u);
      box(ac, e < 0 ? -1.75 : 1.08, 0.95, -0.5, e < 0 ? -1.08 : 1.75, 1.6, 0.5);
      beam(mb.use(CREAM, M.PLAIN), [e * 1.42 * u, 1.05 * u, 0], [e * 1.7 * u, 0.25 * u, 0.5 * u], 0.36 * u, 0.36 * u);
      beam(
        mb.use(hex, M.PLAIN),
        [e * 1.7 * u, 0.3 * u, 0.45 * u],
        [e * 1.5 * u, 1.0 * u, 1.05 * u],
        0.44 * u,
        0.44 * u,
      );
      box(dk, e < 0 ? -1.78 : 1.22, 0.92, 0.85, e < 0 ? -1.22 : 1.78, 1.45, 1.4);
    }
  },
};
const thing = (mb, id, x, y, z, s, lod, hex) => {
  if (lod === 1)
    mb.use(
      hex ??
        { bowl: 0xe5522f, cone: 0xf6a8c4, crab: 0xe5522f, octopus: 0xe8685a, puffer: 0xf2c25a, robot: 0x5b8fd0 }[id],
      M.PLAIN,
    ).cbox(x, y, z, s * 0.6, s * 0.65, s * 0.35, 'xXyYzZ');
  if (!lod) at(mb, x, y, z, 0, () => THINGS[id](mb, s, hex));
};

// ================================================================================================ original cartoon artwork, built from flat shapes in thin layers
const HAIR = [0xf29bb8, 0x7fd0e0, 0xf2cf6a, 0xa98bd8, 0x5a6aa8, 0xd9605a, 0x8fd6b4, 0x9a6a50, 0xd5ddeb, 0xf2a35a],
  EYES = [0x3f7fd0, 0x3f9a78, 0xb0508a, 0x7a5ac0, 0xc8703a, 0xc23f50],
  SKIN = [0xfbe3d2, 0xf8d9c2, 0xf2cbab],
  BACK = [
    [0x6fc3ee, 0xa9dcf6],
    [0xf6b0c8, 0xfbd6e2],
    [0xf7d86a, 0xfbeaa8],
    [0x9f8fdc, 0xc9bff0],
    [0x74cfb8, 0xb4e8d8],
    [0xf08a6a, 0xf8b89c],
    [0x5b7fd0, 0x8fb0ea],
  ];
/** Lower edge of the fringe from left to right: zigzag, parted to one side, long in the middle, straight. */
const FRINGE = [
  [
    [-0.78, 0.3],
    [-0.56, 0.12],
    [-0.4, 0.46],
    [-0.14, 0.14],
    [0.08, 0.5],
    [0.36, 0.14],
    [0.54, 0.46],
    [0.76, 0.18],
  ],
  [
    [-0.72, 0.1],
    [-0.3, 0.62],
    [0.02, 0.92],
    [0.34, 0.5],
    [0.74, 0.02],
  ],
  [
    [-0.74, 0.34],
    [-0.5, 0.5],
    [-0.3, 0.3],
    [-0.02, -0.32],
    [0.14, 0.3],
    [0.36, 0.52],
    [0.6, 0.26],
    [0.76, 0.36],
  ],
  [
    [-0.8, 0.24],
    [-0.4, 0.2],
    [-0.36, 0.34],
    [-0.3, 0.2],
    [0.3, 0.2],
    [0.36, 0.34],
    [0.42, 0.2],
    [0.8, 0.24],
  ],
];
const mir = (p) => [...p, ...p.map(([x, y]) => [-x, y]).reverse()];
/** A character on a poster w x h, lower left corner (x, y), first layer at z. who: 'girl' | 'boy' | 'mecha' | 'cat'. No two look the same: hair, eyes, clothes, pose and background come from r. */
function artwork(mb, x, y, w, h, z, r, lod = 0, who = 'girl') {
  const [c0, c1] = r.pick(BACK),
    hair = r.pick(HAIR),
    eye = r.pick(EYES),
    skin = r.pick(SKIN),
    cloth = r.pick([0xf8f4ea, 0x5b7fd0, 0xe5627a, 0x6b5a9a, 0x3f9a8a, 0xf2b33c, 0x55657e]),
    acc = r.pick([0xe5522f, 0xf2cf3c, 0x3fa8d8, 0xe06aa0, 0x57b87a]),
    style = r.i(0, 3),
    deco = r.i(0, 4),
    hat = r.i(0, 5),
    lean = r.f(-0.16, 0.16),
    smile = r.chance(0.5),
    fr = r.i(0, 3),
    glasses = r.chance(0.14);
  const R = Math.min(w * 0.3, h * 0.2),
    cx = x + w * (0.5 + r.f(-0.06, 0.06)),
    cy = y + h * (h > w * 1.25 ? 0.6 : 0.56),
    s = lod ? 0.1 : w > 2 ? 0.03 : 0.021,
    dk = mixHex(hair, 0x4a4a8a, 0.32),
    cs = Math.cos(lean),
    sn = Math.sin(lean),
    T = ([a, b]) => [cx + (a * cs - b * sn) * R, cy + (a * sn + b * cs) * R];
  const L = (k, hex, p, turn = true) => {
    const q = clip(turn ? p.map(T) : p, x, y, x + w, y + h);
    if (q.length > 2) face(mb.use(hex, M.EMISSIVE, 72), q, z + k * s);
  };
  Q(mb.use(c0, M.EMISSIVE, 72), x, y, x + w, y + h, z);
  if (lod) {
    if (who === 'mecha') {
      L(1, CREAM, [
        [-1.3, -2.6],
        [1.3, -2.6],
        [0.9, 1.1],
        [-0.9, 1.1],
      ]);
      L(2, acc, [
        [-0.8, -0.2],
        [0.8, -0.2],
        [0.7, 0.3],
        [-0.7, 0.3],
      ]);
    } else {
      L(1, who === 'cat' ? CREAM : hair, oval(0, -0.15, 1.25, 1.4, 7, 0.3));
      L(1, cloth, [
        [-1.5, -3.4],
        [1.5, -3.4],
        [1.1, -1.75],
        [-1.1, -1.75],
      ]);
      if (who !== 'cat') L(2, skin, oval(0, -0.3, 0.85, 0.8, 6));
    }
    return;
  }
  if (deco === 0)
    for (const i of range(9)) {
      const a = (i / 9) * TAU,
        q = Math.hypot(w, h);
      L(
        1,
        c1,
        [
          [cx, cy],
          [cx + Math.cos(a) * q, cy + Math.sin(a) * q],
          [cx + Math.cos(a + 0.34) * q, cy + Math.sin(a + 0.34) * q],
        ],
        false,
      );
    }
  else if (deco === 1) L(1, c1, oval(cx, cy, R * 1.75, R * 1.75, 18), false);
  else if (deco === 2)
    for (const i of range(6))
      L(
        1,
        c1,
        [
          [x + (i * 0.36 - 0.5) * w, y],
          [x + (i * 0.36 - 0.34) * w, y],
          [x + (i * 0.36 + 0.16) * w, y + h],
          [x + i * 0.36 * w, y + h],
        ],
        false,
      );
  else
    for (const i of range(9))
      L(
        1,
        i % 3 ? c1 : 0xffffff,
        deco === 3
          ? star(x + r.f(0.05, 0.95) * w, y + ((i + 0.5) / 9) * h, R * r.f(0.16, 0.34))
          : oval(x + (((i * 0.37) % 1) * 0.9 + 0.05) * w, y + ((i + 0.5) / 9) * h, R * 0.2, R * 0.2, 9),
        false,
      );
  if (who === 'mecha') {
    L(
      2,
      dk,
      mir([
        [1.6, -3.2],
        [1.75, -1.5],
        [0.75, -1.1],
      ]),
    );
    L(
      3,
      CREAM,
      mir([
        [0.35, -1.25],
        [0.75, -0.95],
        [0.98, -0.2],
        [0.98, 0.6],
        [0.55, 1.05],
      ]),
    );
    L(
      4,
      hair,
      mir([
        [0.95, -1.7],
        [1.5, -1.85],
        [1.4, -2.7],
        [0.7, -2.9],
      ]),
    );
    L(
      4,
      acc,
      mir([
        [0.14, 0.62],
        [0.22, 0.88],
        [1.35, 1.75],
        [1.15, 1.35],
      ]),
    );
    L(
      4,
      hair,
      mir([
        [0.42, -1.18],
        [0.55, -0.72],
        [0.14, -0.5],
      ]),
    );
    L(4, NAVY, [
      [-0.86, -0.12],
      [0, -0.2],
      [0.86, -0.12],
      [0.8, 0.34],
      [0, 0.18],
      [-0.8, 0.34],
    ]);
    L(5, 0x7fe8f2, [
      [-0.72, 0],
      [-0.68, 0.22],
      [-0.16, 0.12],
      [-0.2, -0.04],
    ]);
    L(5, 0x7fe8f2, [
      [0.72, 0],
      [0.68, 0.22],
      [0.16, 0.12],
      [0.2, -0.04],
    ]);
    L(5, acc, oval(0, 0.82, 0.16, 0.16, 8));
    for (const e of [-1, 1])
      L(5, acc, [
        [e * 0.98, -2.0],
        [e * 1.36, -2.1],
        [e * 1.3, -2.45],
        [e * 0.94, -2.35],
      ]);
    return;
  }
  if (who === 'cat') {
    L(
      2,
      CREAM,
      mir([
        [1.1, -0.9],
        [1.35, -0.1],
        [1.2, 0.5],
        [1.25, 1.45],
        [0.6, 0.98],
      ]),
    );
    for (const e of [-1, 1]) {
      L(3, 0xf6b0c0, [
        [e * 0.8, 0.86],
        [e * 1.12, 1.2],
        [e * 1.08, 0.66],
      ]);
      L(3, NAVY, oval(e * 0.5, 0.05, 0.13, 0.24, 9));
      L(4, 0xffffff, oval(e * 0.5 + 0.04, 0.15, 0.05, 0.07, 6));
      L(3, 0xf6a8b8, oval(e * 0.88, -0.3, 0.2, 0.13, 8));
    }
    L(3, acc, [
      [-0.12, -0.18],
      [0.12, -0.18],
      [0, -0.34],
    ]);
    L(3, NAVY, [
      [-0.3, -0.5],
      [0, -0.4],
      [0.3, -0.5],
      [0, -0.48],
    ]);
    L(
      2,
      CREAM,
      mir([
        [1.0, -3],
        [0.95, -1.6],
        [0.6, -1.05],
      ]),
    );
    L(
      4,
      acc,
      mir([
        [0.72, -1.2],
        [0.66, -0.98],
      ]),
    );
    L(5, GOLD, oval(0, -1.22, 0.2, 0.2, 9));
    return;
  }
  const boy = who === 'boy',
    back = boy
      ? [
          [-1.15, -0.4],
          [-1.38, 0.25],
          [-1.08, 0.55],
          [-1.18, 1.05],
          [-0.62, 1.12],
          [-0.32, 1.5],
          [0.14, 1.24],
          [0.6, 1.42],
          [0.8, 1.02],
          [1.28, 0.92],
          [1.1, 0.42],
          [1.2, -0.4],
        ]
      : [
          mir([
            [1.2, -3.4],
            [1.42, -1.7],
            [1.2, 0.3],
            [0.82, 1.04],
            [0.3, 1.27],
          ]),
          mir([
            [0.75, -1.2],
            [1.24, -0.95],
            [1.2, 0.3],
            [0.82, 1.04],
            [0.3, 1.27],
          ]),
          mir([
            [0.75, -1.2],
            [1.24, -0.95],
            [1.2, 0.3],
            [0.82, 1.04],
            [0.3, 1.27],
          ]),
          mir([
            [0.5, -0.95],
            [1.12, -0.6],
            [1.18, 0.3],
            [0.82, 1.04],
            [0.3, 1.27],
          ]),
        ][style];
  L(2, dk, back);
  if (!boy && style === 1)
    for (const e of [-1, 1]) {
      L(3, hair, [
        [e * 0.98, 0.62],
        [e * 1.85, 0.72],
        [e * 2.35, -0.5],
        [e * 2.05, -2.5],
        [e * 1.62, -1.1],
        [e * 1.3, 0.0],
      ]);
      L(4, acc, [
        [e * 0.92, 0.84],
        [e * 1.3, 0.92],
        [e * 1.24, 0.4],
        [e * 0.95, 0.46],
      ]);
    }
  L(
    3,
    cloth,
    mir([
      [1.75, -3.6],
      [1.5, -2.1],
      [0.52, -1.5],
    ]),
  );
  L(4, skin, [
    [-0.34, -1.5],
    [-0.3, -0.8],
    [0.3, -0.8],
    [0.34, -1.5],
    [0, -1.95],
  ]);
  L(5, cloth === 0xf8f4ea ? 0x5b7fd0 : CREAM, [
    [-0.72, -1.52],
    [-0.34, -1.42],
    [0, -1.98],
    [0.34, -1.42],
    [0.72, -1.52],
    [0, -2.5],
  ]);
  L(
    6,
    acc,
    boy
      ? [
          [-0.12, -2.2],
          [0.12, -2.2],
          [0.2, -3.3],
          [-0.2, -3.3],
        ]
      : [
          [-0.5, -2.1],
          [0, -2.32],
          [0.5, -2.1],
          [0.45, -2.75],
          [0, -2.5],
          [-0.45, -2.75],
        ],
  );
  L(
    5,
    skin,
    mir([
      [0.16, -1.06],
      [0.62, -0.72],
      [0.93, -0.1],
      [0.95, 0.5],
      [0.5, 0.95],
    ]),
  );
  if (!smile)
    L(6, 0xc8505a, [
      [-0.14, -0.66],
      [0.14, -0.66],
      [0.02, -0.76],
    ]);
  else
    L(6, 0xc8505a, [
      [-0.2, -0.6],
      [0.2, -0.6],
      [0.1, -0.82],
      [-0.1, -0.82],
    ]);
  for (const e of [-1, 1]) {
    const k = e * 0.44,
      eh = boy ? 0.2 : 0.29;
    L(6, 0xffffff, oval(k, -0.14, 0.24, eh, 9));
    L(7, mixHex(eye, 0x2f3a66, 0.45), oval(k, -0.14, 0.18, eh * 0.95, 9));
    L(8, mixHex(eye, 0xffffff, 0.25), oval(k, -0.14 - eh * 0.4, 0.12, eh * 0.42, 7));
    L(9, 0xffffff, oval(k + 0.06, -0.14 + eh * 0.42, 0.065, 0.085, 6));
    L(8, NAVY, [
      [k - 0.28, -0.14 + eh * 0.62],
      [k - 0.12, -0.14 + eh * 1.08],
      [k + 0.12, -0.14 + eh * 1.08],
      [k + 0.28, -0.14 + eh * 0.62],
      [k + 0.12, -0.14 + eh * 0.86],
      [k - 0.12, -0.14 + eh * 0.86],
    ]);
    if (!boy) L(6, 0xf6b0ae, oval(e * 0.7, -0.5, 0.15, 0.08, 7));
  }
  L(10, hair, [
    [1.04, boy ? -0.2 : -0.85],
    [1.16, 0.3],
    [0.86, 0.92],
    [0.42, 1.2],
    [0, 1.26],
    [-0.42, 1.2],
    [-0.86, 0.92],
    [-1.16, 0.3],
    [-1.04, boy ? -0.2 : -0.85],
    [-0.86, -0.2],
    ...FRINGE[fr],
    [0.86, -0.2],
  ]);
  L(11, mixHex(hair, 0xffffff, 0.45), [
    [-0.72, 0.68],
    [-0.3, 0.86],
    [0.12, 0.8],
    [0.1, 0.7],
    [-0.3, 0.75],
    [-0.66, 0.58],
  ]);
  if (glasses)
    for (const e of [-1, 1])
      L(
        12,
        acc,
        range(10)
          .map((i) => [e * 0.44 + Math.cos((i / 9) * TAU) * 0.34, -0.14 + Math.sin((i / 9) * TAU) * 0.34])
          .concat(
            range(10).map((i) => [
              e * 0.44 + Math.cos((1 - i / 9) * TAU) * 0.27,
              -0.14 + Math.sin((1 - i / 9) * TAU) * 0.27,
            ]),
          ),
      );
  if (boy) {
    if (hat === 0) L(11, 0xf2d06a, star(-0.98, -0.62, 0.13));
    return;
  }
  if (hat === 0)
    for (const e of [-1, 1]) {
      L(11, hair, [
        [e * 0.4, 1.12],
        [e * 1.02, 1.9],
        [e * 1.08, 0.7],
      ]);
      L(12, 0xfbd0d8, [
        [e * 0.6, 1.12],
        [e * 0.96, 1.58],
        [e * 0.98, 0.9],
      ]);
    }
  else if (hat === 1) {
    L(
      12,
      0xf8f4ea,
      range(7)
        .flatMap((i) => {
          const a = Math.PI * (0.86 - i * 0.12);
          return [
            [Math.cos(a) * 1.16, Math.sin(a) * 1.14],
            [Math.cos(a - 0.06) * 1.42, Math.sin(a - 0.06) * 1.4],
          ];
        })
        .concat(
          range(6).map((i) => {
            const a = Math.PI * (0.14 + i * 0.144);
            return [Math.cos(a) * 1.0, Math.sin(a) * 1.0];
          }),
        ),
    );
  } else if (hat === 2)
    for (const e of [-1, 1]) {
      L(12, NAVY, oval(e * 1.1, -0.1, 0.24, 0.36, 9));
      L(13, acc, oval(e * 1.1, -0.1, 0.13, 0.22, 8));
    }
  else if (hat === 3) L(12, acc, star(0.72, 0.78, 0.32));
  else if (hat === 4) {
    L(12, acc, [
      [-1.0, 0.98],
      [-0.42, 0.98],
      [-0.42, 0.6],
    ]);
    L(12, acc, [
      [-0.42, 0.98],
      [0.1, 1.2],
      [0.02, 0.74],
    ]);
  }
}
/** Invented pixel creature: symmetric random bitmap, cells merged to runs. */
function pixels(mb, x, y, w, z, r, hexes, lod = 0) {
  const n = 11,
    m = 8,
    c = w / n,
    half = range(m).map((j) => range(6).map((i) => r.next() < (j === 0 || j === m - 1 ? 0.42 : i < 1 ? 0.35 : 0.78)));
  for (const j of range(m)) half[j][5] = j > 0 && j < m - 1 ? true : half[j][5];
  half[3][3] = false;
  const hex = hexes[0];
  if (lod) {
    Q(mb.use(hex, M.EMISSIVE, 50), x + c * 1.5, y + c, x + w - c * 1.5, y + c * (m - 1), z);
    return;
  }
  for (const j of range(m)) {
    let a = -1;
    for (const i of range(n + 1)) {
      const on = i < n && half[j][i < 6 ? i : 10 - i];
      if (on && a < 0) a = i;
      if (!on && a >= 0) {
        mb.use(j < 2 ? (hexes[1] ?? hex) : hex, M.EMISSIVE, 50).box(
          x + a * c,
          y + (m - 1 - j) * c,
          z,
          x + i * c,
          y + (m - j) * c,
          z + 0.1,
          'xXyYZ',
        );
        a = -1;
      }
    }
  }
}
/** Poster in a frame on a wall. */
function poster(mb, x, y, w, h, z, r, lod, who, slot) {
  const f = lod ? 0.1 : 0.12;
  if (!lod) {
    Bx(mb, 0xe9ecee, M.PLAIN, x - 0.08, y - 0.08, z, x + w + 0.08, y, z + f + 0.06, 'xXyYZ');
    Bx(mb, 0xe9ecee, M.PLAIN, x - 0.08, y + h, z, x + w + 0.08, y + h + 0.08, z + f + 0.06, 'xXyYZ');
    for (const [a, b] of [
      [x - 0.08, x],
      [x + w, x + w + 0.08],
    ])
      Bx(mb, 0xe9ecee, M.PLAIN, a, y, z, b, y + h, z + f + 0.06, 'xXZ');
  }
  artwork(mb, x, y, w, h, z + f, r, lod, who);
  if (slot !== undefined) {
    const s = Math.min(w * 0.92, h * 1.1);
    mb.sign('h', slot, x + w / 2, y + s * 0.14 + 0.05, z + f + (lod ? 0.3 : w > 2 ? 0.5 : 0.34), s);
  }
}

// ================================================================================================ ground floors
const shopLine = (h) => h - clamp(h * 0.24, 0.55, 1); // under the sign band of shopFront
/** One shop with its trade: front of the kit, plate sign, things on the pavement. Wall frame of the front. */
function shop(mb, P, x0, x1, h, tr, lod, o = {}) {
  const t = TR[tr],
    r = P.S('shop' + Math.round(x0 * 10)),
    w = x1 - x0,
    F = P.flat ? (o.F ?? P.F) : 0,
    slot = r.pick(t.h),
    sp = r.pick(t.s),
    sv = r.pick(t.v),
    k = [r.next(), r.next(), r.next(), r.next()],
    gd =
      P.flat && F >= 0.6 && o.goods !== false ? (t.goods === 'tables' && F < 1.25 ? false : (t.goods ?? false)) : false,
    aw = o.awning ?? (t.aw && F >= 0.5 && k[0] < t.aw[0] ? t.aw[1] : false);
  shopFront(
    mb,
    x0,
    x1,
    0,
    0,
    h,
    {
      kind: o.k ?? t.k,
      group: t.g,
      slot,
      accent: k[1] < 0.75 ? t.ac : P.c.accent,
      hex: o.hex ?? (k[2] < 0.5 ? P.c.base : mixHex(P.c.wall, CREAM, 0.4)),
      awning: aw,
      goods: gd,
      front: F,
    },
    r,
    lod,
  );
  if (lod) return;
  const e = k[3] < 0.5 ? x0 + 0.16 : x1 - 0.16,
    yl = shopLine(h);
  if (o.plate !== false && aw !== 'flat' && h > 2.9 && k[1] < 0.7)
    plate(mb, e, Math.max(2.33, yl - 0.07), 0, sp, Math.min(0.62, F + 0.35));
  if (F < 0.45 || w < 2) return;
  const zc = F - 0.36,
    m = lerp(x0, x1, 0.35 + k[2] * 0.3);
  if (t.x === 'pole') barberPole(mb, e, 1.0, 0);
  else if (t.x === 'board') aboard(mb, m, 0, zc, sp, r.f(-0.4, 0.4));
  else if (t.x === 'lanterns' && !aw && !o.lanterns)
    lanterns(mb, x0 + 0.3, x1 - 0.3, yl - 0.05, Math.min(0.34, F - 0.2), clamp(Math.round(w / 0.8), 3, 6), [
      0xe5482f,
      0xe5482f,
      CREAM,
    ]);
  else if (t.x === 'flags') flags(mb, x0 + 0.4, x1 - 0.8, 0, zc + 0.1, sv, w > 4 ? 3 : 2);
  else if (t.x === 'plants' && t.goods !== 'flowers')
    for (const i of range(w > 4 ? 4 : 2))
      planterPot(mb, lerp(x0 + 0.3, x1 - 0.3, i / (w > 4 ? 3 : 1)), 0, zc, r.f(0.14, 0.22), r);
  else if (t.x === 'bikes')
    for (const i of range(clamp(Math.floor(w / 1.4), 1, 3)))
      prop(
        mb,
        'bicycle_parked',
        x0 + 0.5 + i * 0.6,
        0,
        Math.max(0.35, F - 1),
        r.f(-0.3, 0.3) + (F > 1.7 ? 0 : 1.2),
        1,
        r.i(1, 999),
      );
}
/** Entrance to the upper storeys: deep porch with stairs or a lift, letter boxes, directory of the tenants. Fills x0..x1, 0..h. kind 'stair' | 'lift' | 'glass'. */
function hall(
  mb,
  P,
  x0,
  x1,
  h,
  lod,
  { kind = 'stair', hex = P.c.wall2, mat = M.TILE_SMALL, dir, slot, accent = P.c.accent } = {},
) {
  const w = x1 - x0,
    O = w > 1.75,
    a = x0 + 0.13,
    b = x1 - (O ? 0.62 : 0.13),
    t = 2.35,
    D = kind === 'glass' ? 0.5 : 1.7,
    v = dir ?? P.S('dir').pick([56, 62, 69]);
  mb.use(hex, mat);
  if (lod) {
    Q(mb, x0, 0, x1, h);
    Q(mb.use(0x7d8fb0, M.PLAIN), a, 0, b, t, 0.1);
    return;
  }
  Q(mb, x0, 0, a, t);
  Q(mb, b, 0, x1, t);
  Q(mb, x0, t, x1, h);
  mb.use(mixHex(hex, 0xffffff, 0.3), M.PLASTER);
  hollow(mb, a, 0, -D, b, t, 0, 'xXYz');
  mb.use(0xcfd4d6, M.TILE_SMALL).box(a, 0, -D, b, 0.04, 0, 'YZ');
  mb.use(WARM, M.EMISSIVE, 170).box(a + 0.15, t - 0.03, -D * 0.6, b - 0.15, t - 0.03, -D * 0.6 + 0.12, 'y');
  if (kind === 'glass') sash(mb, a, 0.04, b, t, -0.38, { t: 0.08, rec: 0.045, nx: w > 1.6 ? 2 : 1, hex: STEEL });
  else if (kind === 'lift') {
    Bx(mb, 0xb9c4cc, M.METAL_PANEL, a + 0.12, 0.04, -D, b - 0.12, 2.12, -D + 0.05, 'xXYZ');
    Bx(mb, NAVY, M.PLAIN, (a + b) / 2 - 0.01, 0.04, -D + 0.072, (a + b) / 2 + 0.01, 2.1, -D + 0.072, 'Z');
    mb.use(0xf2b33c, M.EMISSIVE, 160).box(b - 0.02, 1.0, -D * 0.8, b - 0.02, 1.25, -D * 0.8 + 0.12, 'x');
  } else {
    const n = 5;
    for (const i of range(n)) {
      const zz = -0.35 - i * 0.26;
      Bx(mb, 0xb9c0c6, M.CONCRETE, a, 0.04 + i * 0.18, zz - 0.26, b, 0.22 + i * 0.18, zz, 'YZ');
    }
    beam(mb.use(STEEL, M.PLAIN), [b - 0.07, 0.95, -0.3], [b - 0.07, 1.85, -1.62], 0.04, 0.04);
  }
  if (O) {
    Bx(mb, 0xe9ecee, M.PLAIN, b + 0.06, 0.64, 0, x1 - 0.06, 2.46, 0.1, 'xXyYZ');
    mb.sign('v', v, (b + x1) / 2, 1.55, 0.122, 0.44, 1.76);
  }
  for (const i of range(Math.min(4, P.n))) {
    Bx(mb, i % 2 ? 0xc3ccd2 : 0xb5c0c8, M.PLAIN, a, 1.05 + i * 0.17, -0.3, a + 0.09, 1.2 + i * 0.17, -0.04, 'XyYzZ');
  }
  if (h - t > 0.55) {
    const s = Math.min(w - 0.16, (h - t - 0.25) * 4);
    fasciaSign(
      mb,
      (x0 + x1) / 2,
      t + 0.16,
      0,
      s,
      s / 4 + 0.04,
      { slot: slot ?? P.ten[0]?.[0] ?? 64, d: 0.1, hex: mixHex(accent, 0xffffff, 0.6) },
      null,
      lod,
    );
  }
  lampWall(mb, (a + b) / 2, t + 0.02, 0, 'tube', { w: Math.min(0.7, w * 0.5) }, lod);
}
/** Ground floor of a building with tenants above: shop or shops next to the entrance hall. o.hall: width of the hall, 0 = none. */
function street(mb, P, k, lod, o = {}) {
  frontOf(mb, k, (L) => {
    const h = o.top ?? P.f0,
      r = P.S('street'),
      hw = o.hall ?? (P.n > 1 ? clamp(L * 0.27, 1.3, 2.3) : 0),
      left = r.chance(0.5),
      a = left ? hw : 0,
      b = left ? L : L - hw;
    if (hw)
      hall(mb, P, left ? 0 : L - hw, left ? hw : L, h, lod, {
        kind: o.kind ?? (P.n > 3 ? 'lift' : r.pick(['stair', 'stair', 'glass'])),
        ...o.h,
      });
    if (b - a > 7.4) {
      const m = lerp(a, b, r.f(0.42, 0.58));
      shop(mb, P, a, m, h, o.trade ?? P.trade, lod, o);
      shop(mb, P, m, b, h, P.trade2, lod, o);
    } else shop(mb, P, a, b, h, o.trade ?? P.trade, lod, o);
    if (!lod && P.flat && P.F > 0.95 && hw > 1.4 && r.chance(0.45))
      prop(
        mb,
        r.pick(['vending_machine', 'vending_blue', 'vending_old']),
        left ? hw + 0.55 : L - hw - 0.55,
        0,
        0.42,
        0,
        1,
        r.i(1, 99),
      );
  });
}

// ================================================================================================ life at the back, on the sides and on the roof
/** Back wall and back yard: air conditioners, pipes, kitchen duct, door, bins, gas bottles. The alley beside the house gets the same. */
function rear(mb, P, lod, k = P.boxes[0], { floors = P.n, life = 1 } = {}) {
  const r = P.S('rear'),
    food = FOOD.test(P.trade),
    H = k.y1;
  if (lod > 1) return;
  const q = [r.next(), r.next(), r.next()];
  onSide(mb, k, 'b', (L) => {
    if (food) ductRiser(mb, L * 0.18, 0, 2.6, k.top === false ? H - 0.7 : H + 0.3, { w: 0.42, d: 0.34 }, lod);
    if (lod) return;
    door(mb, L * (0.46 + q[0] * 0.1), 0, 0, 0.8, 2, { kind: 'metal', hex: 0x9fb4c4, canopy: P.B > 0.8 ? 0.5 : 0 });
    if (floors) acColumn(mb, L * 0.38, 0, P.f0 + 0.35, Math.min(floors, 6), P.fh, { skip: 0.25 }, r);
    pipeRun(mb, L - 0.3, 0.05, H - 0.1, 0, { n: 2, shoe: true });
    if (L > 6.2) meterBoxes(mb, L * 0.86 - 0.3, 1.1, 0, clamp(P.n + 1, 1, 3));
    vent(mb, L * 0.3, 2.3, 0, { kind: 'round', w: 0.36 });
  });
  if (lod) return;
  if (food && P.B > 0.6)
    for (const i of [0, 1])
      mb.use(0xb9c4cc, M.PLAIN).cyl(k.x1 - 0.9 - i * 0.36, 0, k.z0 - 0.3, 0.15, 1.15, 8, { r1: 0.13 });
  if (P.B > 1)
    trashCorner(mb, k.x0 + 0.62, -P.Z + 0.12, Math.min(1.8, L2(k) * 0.4), Math.min(0.9, P.B - 0.25), 0, {}, r);
  if (P.al)
    onSide(mb, k, P.al, (L) => {
      const f = (u) => (P.al === 'l' ? L - u : u),
        n = Math.min(floors, 5);
      if (n) acColumn(mb, f(L * 0.45), 0, P.f0 + 0.4, n, P.fh, { skip: 0.2 }, r);
      pipeRun(mb, f(L * 0.2), 0.05, H - 0.1, 0, { shoe: true });
      cableBox(mb, f(1), 1.2, 0, { up: 2 });
      lampWall(mb, f(1.6), 2.4, 0, 'arm');
      vent(mb, f(L * 0.65), 2.2, 0, { kind: q[1] < 0.5 ? 'hood' : 'grille' });
      if (life && P.flat) {
        mb.use(0x6f8fb0, M.PLAIN).cyl(f(L * 0.33), 0, 0.42, 0.24, 0.72, 8, { r1: 0.27 });
        mb.use(0xd98b4a, M.PLAIN).cbox(f(L * 0.55), 0, 0.4, 0.5, 0.32, 0.4);
        mb.use(0x4fa87a, M.PLAIN).cbox(f(L * 0.55), 0.32, 0.4, 0.46, 0.3, 0.36);
      }
    });
}
const L2 = (k) => k.x1 - k.x0;
/** Painted or printed advertisement high on a blind side wall. */
function mural(mb, P, k, lod, y0 = 0) {
  const r = P.S('mural'),
    s = r.chance(0.5) ? 'l' : 'r',
    v = r.i(0, 31),
    on = r.chance(0.55),
    H = k.y1 - y0;
  if (lod > 1 || !on || P.n < 3 || P.G[s] < 0.15 || P.st === s || P.al === s) return;
  onSide(mb, k, s, (L) => {
    const w = Math.min(1.9, L * 0.2, (H * 0.6) / 4),
      u = s === 'l' ? L - w - 0.9 : w + 0.9;
    mb.sign('v', v, u, k.y1 - w * 2 - 0.5, lod ? 0.1 : 0.035, w);
  });
}
/** Flat roof with edge and equipment. o.edge parapet kind, o.density, o.sign: board on the roof edge. */
function top(mb, P, lod, k = P.boxes[P.boxes.length - 1], o = {}) {
  const r = P.S('roof' + Math.round(k.y1 * 10)),
    edge = r.weighted(['plain', 'coping', 'rail', 'curb'], [3, 4, 2, 1]),
    rail = r.pick(['bars', 'pipe', 'mesh']),
    dens = o.density ?? r.f(0.2, 0.5),
    sg = o.sign ?? (P.n >= 3 && r.chance(0.3)),
    kind = o.edge === 'crown' && sg ? 'plain' : (o.edge ?? edge),
    W = k.x1 - k.x0,
    D = k.z1 - k.z0,
    avoid = [...(o.avoid || [])],
    sw = Math.min(W - 0.8, 6),
    rs = P.S('roofsign'),
    slot = rs.pick(o.slots ?? TR[P.trade].h);
  parapet(mb, k, k.y1, { kind, h: P.par, hex: o.hex ?? k.hex ?? P.c.wall, roof: P.c.flat, rail, gates: k.gates }, lod);
  if (sg && W > 3.4 && D > 5) {
    avoid.push({ x0: k.x0, x1: k.x1, z0: k.z1 - 2.3, z1: k.z1 });
    billboardFrame(mb, (k.x0 + k.x1) / 2, k.z1 - 0.55, k.y1, sw, sw / 4 + 0.2, { slot, legs: P.par + 0.35 }, null, lod);
  }
  if (W > 2.4 && D > 2.4)
    roofClutter(
      mb,
      k.x0,
      k.z0,
      k.x1,
      k.z1,
      k.y1,
      r,
      { density: dens, max: 5, avoid, home: P.n < 5, hex: k.hex ?? P.c.wall, margin: 0.45, house: W * D > 60 },
      lod,
    );
}
/** Sloping tiled or metal skirt roof on a wall between x0 and x1, upper edge at y. */
function skirt(mb, x0, x1, y, z, dep, drop, hex, mat = M.ROOF_TILE, lod = 0) {
  const a = z + dep,
    t = 0.1,
    s = Math.hypot(dep, drop),
    w = x1 - x0;
  mb.use(hex, mat).quad(
    [x0, y - drop, a],
    [x1, y - drop, a],
    [x1, y, z],
    [x0, y, z],
    [
      [0, 0],
      [w, 0],
      [w, s],
      [0, s],
    ],
  );
  if (lod > 1) return;
  mb.use(mixHex(hex, 0x3a4660, 0.15), M.PLAIN).box(x0, y - drop - t, a, x1, y - drop, a, 'Z');
  mb.use(0xb98a5e, M.WOOD).quad([x0, y - t, z], [x1, y - t, z], [x1, y - drop - t, a], [x0, y - drop - t, a]);
  mb.use(mixHex(hex, 0x3a4660, 0.15), M.PLAIN);
  mb.quad([x1, y - drop - t, a], [x1, y - t, z], [x1, y, z], [x1, y - drop, a]);
  mb.quad([x0, y - t, z], [x0, y - drop - t, a], [x0, y - drop, a], [x0, y, z]);
}

// ================================================================================================ archetypes
/** mk(b, rng) = plan with the volume; build = all levels, small parts drop out by themselves (LOD: level being drawn, for the shapes below that get no lod). */
const A = (id, zh, spec, mk, build) => ({
  id: 'shop_' + id,
  zh,
  floorH: 3.1,
  int: [0, 1],
  ...spec,
  build(b, mb, lod, rng) {
    const P = mk(b, rng);
    LOD = lod;
    build(mb, P, lod);
  },
  far(b, rng) {
    return farOf(mk(b, rng));
  },
});
const gableOn = (P, k, o) => {
  const W = k.x1 - k.x0,
    D = k.z1 - k.z0,
    ax = o.axis ?? 'z';
  P.roofs.push({
    kind: 'gable',
    x0: k.x0,
    z0: k.z0,
    x1: k.x1,
    z1: k.z1,
    y: k.y1,
    axis: ax,
    rise: (ax === 'z' ? W : D) * (o.pitch ?? 0.24),
    hex: P.c.tile,
    ...o,
  });
  k.top = false;
};
const zones = (C, X, O, R) =>
  Object.fromEntries(Object.entries({ COMMERCIAL: C, MIXED: X, OLDTOWN: O, RES_MID: R }).filter((e) => e[1]));

const market = A(
  'market',
  '鲜市铺',
  { zones: zones(0.35, 0.7, 0.9, 0.3), w: [4, 12], d: [10, 24], floors: [1, 3], floorH: 2.9, int: [0, 0.95] },
  (b, rng) => {
    const P = plan(b, rng, {
        pal: (b.int ?? 0.5) < 0.35 ? 'poor' : 'shop',
        front: [1.35, 2.2],
        f0: [3.1, 3.5],
        mix: 'market',
        alley: [0.25, 7.5],
      }),
      r = P.S('m'),
      k = P.boxes[0];
    if (P.trade === 'shut') P.trade = 'grocer';
    if (TR[P.trade2].k !== 'open') P.trade2 = P.trade === 'fish' ? 'grocer' : 'fish';
    P.wm = r.pick([M.CORRUGATED, M.PLASTER, M.WOOD, M.PLASTER]);
    P.bal = r.chance(0.5) && P.n > 0;
    P.str = r.chance(0.7);
    useStyle(P, 'punch');
    P.fac = FAR.HOUSE;
    if (r.chance(0.6))
      gableOn(P, k, {
        axis: L2(k) > k.z1 - k.z0 ? 'x' : 'z',
        pitch: r.f(0.18, 0.28),
        hex: r.chance(0.5) ? P.c.metal : P.c.tile,
        mat: r.chance(0.5) ? M.ROOF_METAL : M.ROOF_TILE,
        over: 0.1,
      });
    return P;
  },
  (mb, P, lod) => {
    const k = P.boxes[0],
      h = P.f0,
      y = shopLine(h),
      dep = Math.max(0.5, P.F - 0.14),
      r = P.S('b');
    ground(mb, P, lod);
    sides(mb, P, k, lod);
    rear(mb, P, lod);
    frontOf(mb, k, (L) => {
      const two = L > 7,
        m = L * 0.52,
        S = two
          ? [
              [0, m, P.trade],
              [m, L, P.trade2],
            ]
          : [[0, L, P.trade]];
      for (const [a, c, t] of S) {
        shop(mb, P, a, c, h, t, lod, { awning: false, plate: false, goods: !(P.flat && P.F > 1.1) });
        const col = TR[t].ac;
        awning(
          mb,
          a + 0.06,
          c - 0.06,
          y - 0.02,
          0,
          { depth: dep, drop: Math.min(0.62, y - 2.05), hex: col, stripes: P.str },
          lod,
        );
        if (lod) continue;
        for (const i of range(clamp(Math.round((c - a) / 1.5), 1, 4))) {
          const X = a + (c - a) * ((i + 0.5) / clamp(Math.round((c - a) / 1.5), 1, 4));
          mb.use(0x55657e, M.PLAIN).box(X - 0.01, y - 0.62, 0.45, X + 0.01, y - 0.25, 0.47, 'xXzZ');
          mb.use(WARM, M.EMISSIVE, 150).sphere(X, y - 0.68, 0.46, 0.09, 6, 4);
        }
        if (P.flat && P.F > 1.1) {
          const g = (c - a) * 0.36,
            gk = TR[t].goods || 'fruit';
          goods(mb, a + 0.12, a + g, 0, 0.12, { kind: gk }, r);
          goods(mb, c - g, c - 0.12, 0, 0.12, { kind: r.pick([gk, 'fruit', 'boxes', 'flowers']) }, r);
          flags(mb, c - 0.75, c - 0.75, 0, P.F - 0.24, TR[t].v[0], 1);
        }
      }
      if (P.F > 1.7 && !lod)
        for (const X of [0.12, L - 0.12])
          mb.use(0xb9c4cc, M.PLAIN).cyl(X, 0, dep - 0.08, 0.035, y - 0.5, 6, { cap: false });
    });
    upper(mb, P, k, lod, { mat: P.wm, sill: 0xe3e6e6 });
    if (P.bal)
      frontOf(mb, k, (L) => {
        balcony(
          mb,
          0.3,
          L - 0.3,
          0,
          h + 0.32,
          { depth: 0.75, rail: r.pick(['bars', 'pipe', 'panel']), h: 0.95, far: true },
          lod,
        );
        laundry(mb, 0.6, Math.min(L - 0.6, 3.6), h + 2.15, 0.45, r, lod);
      });
    drawRoofs(mb, P, lod);
    if (k.top !== false) top(mb, P, lod, k, { density: 0.35, sign: false });
    else if (!lod) antenna(mb, 0, k.z0 + 1.5, k.y1 + P.roofs[0].rise * 0.6, { h: 2.4, yaw: 0.5 });
  },
);

const house = A(
  'house',
  '木造店铺住宅',
  { zones: zones(0.12, 0.7, 1, 0.8), w: [4, 12], d: [10, 22], floors: [2, 3], floorH: 2.8, int: [0, 0.85] },
  (b, rng) => {
    const P = plan(b, rng, {
        pal: 'old',
        front: [0.75, 1.5],
        back: [1, 3],
        gap: [0.3, 0.45],
        f0: [3, 3.4],
        mix: 'old',
        alley: [0.35, 7],
      }),
      r = P.S('m'),
      k = P.boxes[0];
    P.wm = r.pick([M.WOOD, M.PLASTER, M.PLASTER, M.TILE_SMALL]);
    if (P.wm !== M.WOOD) P.c.wall = vary(r, r.pick([0xf4f1ea, 0xf0e6d2, 0xe9d9c3, 0xdce6e2]));
    P.sm = r.pick([M.WIN_SMALL, M.WOOD, M.PLASTER, M.CORRUGATED]);
    useStyle(P, r.pick(['punch', 'punch', 'tall']));
    P.fm = M.WIN_DOUBLE;
    P.fac = FAR.HOUSE;
    P.jetty = r.chance(0.4) ? r.f(0.25, 0.45) : 0;
    const W = L2(k),
      ax = r.pick(['x', 'z', 'z']);
    gableOn(P, k, {
      kind: r.chance(0.3) ? 'hip' : 'gable',
      axis: ax,
      pitch: ax === 'x' ? r.f(0.2, 0.28) * Math.min(1, (W * 1.6) / (k.z1 - k.z0)) : r.f(0.22, 0.34),
      over: 0.28,
      rafters: true,
      ornament: r.chance(0.3),
      gm: P.wm,
    });
    return P;
  },
  (mb, P, lod) => {
    const k = P.boxes[0],
      h = P.f0,
      r = P.S('b'),
      sk = r.chance(0.75),
      rl = r.pick(['wood', 'bars', 'none', 'balcony']),
      sh = r.chance(0.6),
      wood = r.pick([0x8f6a4a, 0xb98a5e, 0x7d5f45]);
    ground(mb, P, lod);
    sides(mb, P, k, lod, { rear: M.WIN_DOUBLE });
    street(mb, P, k, lod, { hall: P.trade === 'shut' || L2(k) < 5.2 ? 0 : 1.35, kind: 'glass', awning: false });
    upper(mb, P, k, lod, { mat: P.wm, sill: wood });
    rear(mb, P, lod, k, { floors: 1 });
    frontOf(mb, k, (L) => {
      if (sk) skirt(mb, -0.12, L + 0.12, h + 0.42, 0, Math.min(P.F + 0.1, 1.05), 0.46, P.c.tile, M.ROOF_TILE, lod);
      if (lod) return;
      for (const i of range(P.n))
        for (const [a, c, s, t] of P.w.ops) {
          const y = h + i * P.fh;
          if (rl === 'balcony') continue;
          if (sh && a > 0.62 && c - a > 1)
            shutterBox(mb, a - 0.56, y + s, 0, 0.5, t - s, { hex: P.wm === M.WOOD ? wood : 0xd9d5cb });
          if (rl !== 'none') {
            mb.use(rl === 'wood' ? wood : 0x8b99a8, M.PLAIN);
            mb.box(a - 0.05, y + s + 0.42, 0.2, c + 0.05, y + s + 0.48, 0.25, 'xXyYzZ');
            mb.box(a - 0.05, y + s + 0.02, 0.2, c + 0.05, y + s + 0.07, 0.25, 'xXyYzZ');
            const n = Math.round((c - a) / 0.16);
            for (const j of range(n + 1)) {
              const X = lerp(a, c, j / n);
              mb.box(X - 0.012, y + s + 0.07, 0.215, X + 0.012, y + s + 0.42, 0.235, 'xXzZ');
            }
            for (const X of [a, c]) mb.box(X - 0.02, y + s + 0.42, 0, X + 0.02, y + s + 0.47, 0.2, 'xXyY');
          }
        }
      if (rl === 'balcony') {
        const off = (x, s) =>
          (P.w.ops.some(([a, c]) => Math.min(Math.abs(a - x), Math.abs(c - x)) < 0.09) ? x - s * 0.2 : x) - s * 0.07;
        /* end posts beside the window reveals */ balcony(
          mb,
          off(L * 0.08 + 0.07, 1),
          off(L * 0.92 - 0.07, -1),
          0,
          h + (sk ? 0.62 : 0.2),
          { depth: Math.min(0.85, P.F), rail: 'wood', hex: wood, slab: wood, h: 0.95 },
        );
        laundry(mb, L * 0.15, L * 0.8, h + 2.25, 0.5, r);
      }
      if (r.chance(0.5) && !sh && rl !== 'balcony') acUnit(mb, r.chance(0.5) ? 0.55 : L - 0.55, h + 0.75, 0, {});
    });
    drawRoofs(mb, P, lod);
    if (!lod) {
      if (P.B > 1.7 && r.chance(0.7))
        yardTree(mb, k.x0 + 1.2, 0, -P.Z + 0.85, r.f(2.4, 3.2), { kind: r.pick(['round', 'pine', 'sakura']) }, r);
      antenna(mb, k.x0 + 0.9, k.z0 + 1.6, k.y1 + 0.35, { h: 2.8, yaw: r.f(0, 1) });
    }
  },
);

/** Outline of a signboard front above the eaves: L wide, base y, height e. */
const CREST = [
  (L, e) => [
    [0, 0],
    [L, 0],
    [L, e * 0.45],
    [L * 0.78, e * 0.45],
    [L * 0.78, e * 0.75],
    [L * 0.62, e * 0.75],
    [L * 0.62, e],
    [L * 0.38, e],
    [L * 0.38, e * 0.75],
    [L * 0.22, e * 0.75],
    [L * 0.22, e * 0.45],
    [0, e * 0.45],
  ],
  (L, e) => [
    [0, 0],
    [L, 0],
    [L, e * 0.5],
    ...range(9).map((i) => {
      const a = (i / 8) * Math.PI;
      return [L / 2 + Math.cos(a) * L * 0.4, e * 0.5 + Math.sin(a) * e * 0.5];
    }),
    [0, e * 0.5],
  ],
  (L, e) => [
    [0, 0],
    [L, 0],
    [L, e * 0.45],
    [L * 0.5, e],
    [0, e * 0.45],
  ],
  (L, e) => [
    [0, 0],
    [L, 0],
    [L, e * 0.8],
    [L - 0.35, e],
    [0.35, e],
    [0, e * 0.8],
  ],
  (L, e) => [
    [0, 0],
    [L, 0],
    [L, e],
    [L * 0.72, e],
    [L * 0.66, e * 0.6],
    [L * 0.34, e * 0.6],
    [L * 0.28, e],
    [0, e],
  ],
];
const kanban = A(
  'kanban',
  '看板建筑',
  { zones: zones(0.2, 0.55, 1.1, 0.25), w: [4, 10], d: [10, 22], floors: [2, 3], floorH: 2.9, int: [0, 1] },
  (b, rng) => {
    const P = plan(b, rng, {
        pal: 'shop',
        front: [0.55, 1.1],
        back: [0.8, 2.4],
        gap: [0.1, 0.3],
        f0: [3.1, 3.6],
        mix: 'old',
      }),
      r = P.S('m'),
      k = P.boxes[0];
    [P.c.wall, P.wm] = r.pick([
      [0x8fb8a4, M.TILE_SMALL],
      [0x7fa89c, M.METAL_PANEL],
      [0xe9dcc4, M.PLASTER],
      [0xd6c2a4, M.TILE_SMALL],
      [0xc98a6c, M.BRICK],
      [0xcfd8dc, M.PLASTER],
      [0xe8c9a8, M.PLASTER],
      [0xa8c4c8, M.TILE_SMALL],
    ]);
    P.c.wall = vary(r, P.c.wall);
    P.sm = r.pick([M.CORRUGATED, M.WOOD, M.PLASTER, M.WIN_SMALL]);
    P.smHex = r.pick([0xb9a48c, 0xd9d2c4, 0xc4ccc8, P.c.wall2]);
    useStyle(P, r.pick(['tall', 'punch', 'loft', 'tall']));
    P.crest = [r.i(0, 4), r.f(0.9, 1.7)];
    P.fac = FAR.HOUSE;
    gableOn(
      P,
      { ...k, z1: k.z1 - 0.3 },
      {
        axis: 'z',
        pitch: r.f(0.2, 0.27),
        over: 0.08,
        mat: r.pick([M.ROOF_TILE, M.ROOF_METAL, M.ROOF_TILE]),
        gable: P.smHex,
      },
    );
    k.top = false;
    return P;
  },
  (mb, P, lod) => {
    const k = P.boxes[0],
      h = P.f0,
      H = P.H,
      r = P.S('b'),
      trim = P.c.trim,
      pil = r.chance(0.6),
      bal = r.chance(0.3);
    ground(mb, P, lod);
    sides(mb, P, k, lod);
    street(mb, P, k, lod, { hall: L2(k) > 5.4 ? 1.35 : 0, kind: 'glass' });
    rear(mb, P, lod, k, { floors: 1 });
    upper(mb, P, k, lod, { mat: P.wm, sill: trim, bands: r.chance(0.5) ? trim : undefined });
    drawRoofs(mb, P, lod);
    frontOf(mb, k, (L) => {
      const [i, e] = P.crest,
        c = CREST[i](L, e).map(([x, y]) => [x, y + H]);
      board(mb.use(P.c.wall, P.wm), c, -0.18, 0, { back: true });
      if (lod) return;
      const cap = c.slice(2);
      mb.use(trim, M.PLASTER);
      cap.push(c[0]);
      for (const j of range(cap.length - 1)) {
        const [a, d] = [cap[j], cap[j + 1]];
        const e = d[0] < a[0] ? 0.03 : -0.03;
        if (Math.abs(a[0] - d[0]) > 0.05)
          beam(mb, [a[0] + e, a[1] + 0.05, -0.07], [d[0] - e, d[1] + 0.05, -0.07], 0.42, 0.1 + (j % 3) * 0.012);
      }
      Bx(mb, trim, M.PLASTER, 0.015, H - 0.12, 0, L - 0.015, H + 0.08, 0.16, 'xXyYZ');
      if (pil)
        for (const x of [0.05, L - 0.31])
          Bx(
            mb,
            mixHex(P.c.wall, 0xffffff, 0.25),
            P.wm < 40 ? P.wm : M.PLASTER,
            x,
            h + 0.1,
            0,
            x + 0.26,
            H - 0.14,
            0.12,
            'xXyYZ',
          );
      const t = TR[P.trade],
        y = H + e * 0.42;
      if (r.chance(0.5)) {
        mb.use(trim, M.PLAIN);
        disc(mb, L / 2, y, 0.045, 0.42, 14);
        mb.sign('s', t.s[0], L / 2, y, 0.075, 0.56, 0.56);
      } else mb.sign('h', r.pick(t.h), L / 2, y, 0.04, Math.min(L * 0.56, e * 1.6));
      if (bal) balcony(mb, L * 0.3, L * 0.7, 0, h + 0.16, { depth: 0.45, rail: 'bars', hex: 0x55657e, h: 0.9 });
      if (r.chance(0.6)) lampWall(mb, L * 0.12, h + 0.5, 0.13, 'arm');
    });
  },
);

const showa = A(
  'showa',
  '圆角瓷砖楼',
  { zones: zones(0.6, 0.8, 0.25, 0.4), w: [4.6, 12], d: [11, 24], floors: [3, 6], floorH: 3.1, int: [0.1, 0.9] },
  (b, rng) => {
    const P = plan(b, rng, {
        front: [0.7, 1.2],
        f0: [3.3, 3.8],
        mix: 'local',
        ten: ['clinic', 'study', 'office'],
        alley: [0.4, 6.6],
      }),
      r = P.S('m'),
      L = L2(P.q);
    P.c.wall = vary(r, r.pick([0xe9dcc0, 0xbcd6c8, 0xa9c6d0, 0xd9b08c, 0xe6c4b8, 0xc9d3b4, 0xf0e8d8, 0xb98f7c]));
    P.smHex = r.chance(0.4) ? P.c.wall : 0xe6e0d4;
    P.w = winStyle('band', L, P.fh, r);
    P.fm = P.w.mat;
    P.bay = 1.6;
    P.fac = FAR.RIBBON;
    P.R = Math.min(r.f(0.8, 1.5), L * 0.22);
    P.cor = P.st === 'l' || (P.st !== 'r' && r.chance(0.35)) ? ['fl'] : r.chance(0.5) ? ['fr'] : ['fl', 'fr'];
    return P;
  },
  (mb, P, lod) => {
    const k = P.boxes[0],
      { q, f0: h, H, n, fh } = P,
      poly = roundedCorner(q, P.R, P.cor, lod ? 2 : 5),
      r = P.S('b'),
      stripe = r.chance(0.6) ? r.pick([CREAM, P.c.accent, P.c.trim]) : null,
      np = (P.cor.includes('fl') ? (lod ? 3 : 6) : 1) + (P.cor.includes('fr') ? (lod ? 3 : 6) : 1),
      fp = poly.slice(0, np),
      lad = r.chance(0.6),
      side = P.cor.length === 2 || P.cor[0] === 'fr' ? 0 : 1;
    ground(mb, P, lod, [{ ...q, z1: q.z1 - P.R }]);
    const xa = P.cor.includes('fl') ? q.x0 + P.R : q.x0,
      xb = P.cor.includes('fr') ? q.x1 - P.R : q.x1,
      back = { ...q, y0: 0, y1: H, z1: q.z1 - P.R };
    for (const s of 'lr')
      if (!P.cor.includes('f' + s)) {
        sides(mb, P, k, lod, { which: s });
      } else sides(mb, P, back, lod, { which: s });
    sides(mb, P, k, lod, { which: 'b' });
    rear(mb, P, lod, k);
    for (const i of range(fp.length - 1)) {
      const a = fp[i],
        c = fp[i + 1],
        arc =
          Math.hypot(a[0] - c[0], a[1] - c[1]) < P.R * 1.2 &&
          !(Math.abs(a[1] - q.z1) < 1e-6 && Math.abs(c[1] - q.z1) < 1e-6);
      if (arc) {
        mb.use(P.c.wall, M.TILE_SMALL);
        onSeg(mb, a, c, (L) => Q(mb, 0, 0, L, h));
      }
      mb.facade(a[0], a[1], c[0], c[1], h, H, M.WIN_RIBBON, 1.6, fh, P.c.wall);
    }
    const kk = { ...q, x0: xa, x1: xb, y0: 0, y1: H };
    street(mb, P, kk, lod);
    if (!lod) {
      for (const i of range(n)) {
        const y = h + i * fh;
        mb.use(stripe ? stripe : mixHex(P.c.wall, 0xffffff, 0.35), M.PLASTER);
        sweep(
          mb,
          fp,
          [
            [0, 0.16],
            [0.09, 0.16],
            [0.09, 0],
            [0, 0],
          ],
          { y: y - 0.05 },
        );
        if (i === 0)
          sweep(
            mb,
            fp,
            [
              [0, 0.1],
              [0.5, 0.06],
              [0.5, -0.04],
              [0, -0.04],
            ],
            { y: y - 0.12 - 0.04 },
          );
      }
    }
    frontOf(mb, k, (L) => {
      const x = side ? L - 0.45 - (P.cor.includes('fr') ? P.R : 0) : 0.45 + (P.cor.includes('fl') ? P.R : 0);
      if (lad) signLadder(mb, x, h + 0.35, fh, P.ten, 0.1, 0.62, lod);
      else tenantBoards(mb, L * 0.3, L * 0.7, h, fh, P.ten, 0.1, lod, { skip: (i) => i % 2 });
      if (!lod && r.chance(0.5)) {
        mb.use(CREAM, M.PLAIN).cyl(lerp(0.6, L - 0.6, r.next()), H + 0.1, 0.35, 0.03, 2.2, 5);
      }
    });
    parapet(
      mb,
      poly,
      H,
      {
        kind: r.pick(['plain', 'coping', 'curb', 'rail']),
        h: P.par,
        hex: P.c.wall,
        mat: M.TILE_SMALL,
        roof: P.c.flat,
        rail: 'pipe',
      },
      lod,
    );
    roofClutter(
      mb,
      q.x0 + 0.2,
      q.z0 + 0.2,
      q.x1 - 0.2,
      q.z1 - P.R,
      H,
      P.S('roof'),
      { density: 0.4, max: 5, margin: 0.5, hex: P.c.wall, house: L2(q) > 5.5 },
      lod,
    );
  },
);
const onSeg = (mb, a, c, fn) =>
  onSide(mb, { x0: 0, x1: 0, z0: 0, z1: 0 }, 'f', () => {
    mb.push()
      .translate(a[0], 0, a[1])
      .rotateY(Math.atan2(a[1] - c[1], c[0] - a[0]));
    fn(Math.hypot(c[0] - a[0], c[1] - a[1]));
    mb.pop();
  });

const brick = A(
  'brick',
  '砖砌咖啡馆',
  { zones: zones(0.3, 0.8, 0.2, 0.6), w: [5, 12], d: [12, 24], floors: [2, 4], floorH: 3.2, int: [0.35, 1] },
  (b, rng) => {
    const P = plan(b, rng, {
        pal: 'brick',
        front: [2.1, 4.2],
        back: [0.8, 1.6],
        gap: [0.2, 0.45],
        f0: [3.5, 4],
        mix: 'chic',
        ten: ['study', 'food'],
      }),
      r = P.S('m'),
      k = P.boxes[0];
    if (P.F > 4) P.F = 4;
    P.wm = M.BRICK;
    P.c.wall = vary(r, r.pick([0xc8705a, 0xd98b66, 0xb9695a, 0xe2a77a, 0xe9dcc8, 0xa87868]));
    P.smHex = r.chance(0.6) ? P.c.wall : P.c.wall2;
    P.sm = P.sm === M.WIN_SMALL ? P.sm : M.BRICK;
    P.arch = r.chance(0.5);
    useStyle(P, P.arch ? 'punch' : r.pick(['loft', 'loft', 'tall']));
    P.fm = P.arch ? M.WIN_ARCH : M.WIN_LOFT;
    P.trade = r.pick(['cafe', 'bakery', 'flower', 'cafe', 'sweets', 'books', 'clothes']);
    P.pave = r.pick(['brick', 'setts', 'plaza']);
    if (r.chance(0.5))
      gableOn(P, k, {
        axis: 'z',
        pitch: r.f(0.3, 0.45),
        over: 0.15,
        gable: P.c.wall,
        gm: M.BRICK,
        mat: r.pick([M.ROOF_SHINGLE, M.ROOF_METAL]),
      });
    return P;
  },
  (mb, P, lod) => {
    const k = P.boxes[0],
      r = P.S('b'),
      h = P.f0,
      Z = P.Z,
      tree = r.chance(0.6) && P.flat && P.F > 2.4,
      L = L2(k);
    ground(mb, P, lod);
    sides(mb, P, k, lod);
    rear(mb, P, lod, k, { floors: P.n - 1 });
    street(mb, P, k, lod, { hall: L > 6.2 ? 1.5 : 0, kind: 'glass', trade: P.trade, F: 1.2, hex: P.c.wall });
    if (lod || !P.arch) upper(mb, P, k, lod, { mat: M.BRICK, sill: P.c.trim });
    else
      frontOf(mb, k, (W) => {
        Q(mb.use(P.c.wall, M.BRICK), 0, h, W, P.H);
        for (const i of range(P.n))
          for (const [a, c] of P.w.ops)
            windowGeo(mb, (a + c) / 2, h + i * P.fh + 0.75, 0, Math.min(c - a, 1.3), 2, {
              kind: 'arch',
              hex: P.c.frame,
              trim: P.c.trim,
              flowers: i === 0 && r.chance(0.5),
            });
      });
    frontOf(mb, k, (W) => {
      if (lod) return;
      Bx(mb, P.c.trim, M.PLASTER, 0.02, h - 0.02, 0, W - 0.02, h + 0.16, 0.12, 'xXyYZ');
      if (k.top === false) {
        const y = P.H + P.roofs[0].rise * 0.32;
        windowGeo(mb, W / 2, y, 0, 0.95, 0.95, { kind: 'round', hex: P.c.frame, trim: P.c.trim });
      }
      if (r.chance(0.55)) {
        const s = r.chance(0.5);
        ivy(mb, s ? 0.05 : W * 0.62, s ? W * 0.38 : W - 0.05, h * 0.85, h + P.fh * r.f(0.8, 1.6), 0.115, {}, r);
      }
    });
    if (P.flat) {
      const z0 = k.z1 + 1.3,
        z1 = Z - 0.35;
      if (tree)
        plantBed(
          mb,
          k.x1 - 1.5,
          Z - 1.6,
          k.x1 - 0.1,
          Z - 0.2,
          0,
          { trees: 1, kind: r.pick(['round', 'sakura', 'round']), h: [3, 3.8] },
          r,
          lod,
        );
      if (z1 - z0 > 1.3) cafeTables(mb, k.x0 + 0.1, z0, tree ? k.x1 - 1.7 : k.x1 - 0.1, z1, 0, {}, r, lod);
      if (!lod) {
        aboard(mb, k.x0 + 0.5, 0, Z - 0.45, TR[P.trade].s[0], 0.3, 0x7d5f45);
        if (r.chance(0.6)) {
          const n = 7,
            a = [k.x0 + 0.2, h - 0.2, k.z1 + 0.1],
            e = [k.x1 - 0.8, 3.1, Z - 0.9];
          if (tree)
            for (const i of range(n)) {
              const t = (i + 0.5) / n;
              mb.use(WARM, M.EMISSIVE, 120).cbox(
                lerp(a[0], e[0], t),
                lerp(a[1], e[1], t) - Math.sin(t * Math.PI) * 0.45,
                lerp(a[2], e[2], t),
                0.09,
                0.12,
                0.09,
                'xXyYzZ',
              );
            }
        }
      }
    }
    drawRoofs(mb, P, lod);
    if (k.top !== false)
      top(mb, P, lod, k, { edge: r.pick(['crenel', 'coping', 'crown', 'coping']), sign: false, density: 0.35 });
    else if (!lod && r.chance(0.7)) {
      mb.use(P.c.wall, M.BRICK).cbox(k.x0 + 0.8, k.y1, k.z0 + 2, 0.7, P.roofs[0].rise + 0.7, 0.6, 'xXzZ');
      mb.use(P.c.trim, M.CONCRETE).cbox(k.x0 + 0.8, k.y1 + P.roofs[0].rise + 0.7, k.z0 + 2, 0.84, 0.12, 0.74, 'xXyYzZ');
    }
  },
);

const pencil = A(
  'pencil',
  '铅笔楼',
  { zones: zones(1.25, 0.7, 0.12, 0.1), w: [4, 9.5], d: [11, 24], floors: [5, 9], floorH: 3.2, int: [0.25, 1] },
  (b, rng) => {
    const P = plan(b, rng, {
        pal: 'shop',
        front: [0.7, 1.1],
        f0: [3.5, 4.2],
        mix: 'modern',
        ten: ['food', 'office', 'clinic', 'fun', 'study'],
      }),
      r = P.S('m'),
      k = P.boxes[0],
      v = r.i(0, 5);
    P.v = v;
    useStyle(P, ['core', 'core', 'full', 'asym', 'tall', 'core'][v]);
    if (v === 5) {
      P.w.ops = P.w.ops.filter((o) => o[1] - o[0] < 0.8);
      P.fm = M.CURTAIN_GRID;
    }
    P.wm = r.pick([M.TILE_SMALL, M.TILE_SMALL, M.PLASTER, M.METAL_PANEL, M.CONCRETE]);
    if (r.chance(0.25)) P.c.wall = vary(r, r.pick([0x7f93a8, 0x9aa7b8, 0xb98f7c, 0x8fa89c]));
    if (r.chance(0.4) && P.n > 4) {
      k.y1 -= P.fh;
      k.par = 0;
      P.boxes.push({
        ...P.q,
        z1: P.q.z1 - r.f(1.2, 2),
        z0: P.q.z0 + 0.6,
        y0: k.y1,
        y1: P.H,
        x0: P.q.x0 + 0.02,
        x1: P.q.x1 - 0.02,
      });
    }
    return P;
  },
  (mb, P, lod) => {
    const k = P.boxes[0],
      t = P.boxes[1],
      { f0: h, fh, v } = P,
      r = P.S('b'),
      n = t ? P.n - 1 : P.n,
      Y = k.y1,
      tr = r.pick([P.c.trim, P.c.trim, P.c.accent, P.c.dark]),
      mode = r.i(0, 2),
      lad = r.chance(0.75),
      lx = r.chance(0.5);
    ground(mb, P, lod);
    sides(mb, P, k, lod);
    street(mb, P, k, lod, { hall: clamp(L2(k) * 0.3, 1.25, 2.3) });
    rear(mb, P, lod, k);
    mural(mb, P, k, lod, h);
    upper(mb, P, k, lod, { n, mat: P.wm, bands: v === 4 || v === 3 ? tr : undefined, sill: v > 2 ? tr : undefined });
    frontOf(mb, k, (L) => {
      const core = P.w.core;
      if (v === 5) {
        const w = L * 0.58,
          c = core && core[0] === 0 ? L - w / 2 - 0.25 : w / 2 + 0.25;
        bayWindow(
          mb,
          c,
          h + 0.3,
          0,
          w,
          n * fh - 0.45,
          {
            floors: n,
            d: 0.5,
            wall: P.c.wall,
            mat: P.wm,
            hex: P.c.frame,
            kind: r.pick(['canted', 'box']),
            roof: false,
            sill: 0.75,
            ny: 1,
          },
          lod,
        );
      }
      if (!lod) {
        if (v === 0) {
          for (const x of [0.02, L - 0.24]) Bx(mb, tr, M.PLASTER, x, h, 0, x + 0.22, Y, 0.34, 'xXyYZ');
          for (const i of range(n + 1))
            Bx(
              mb,
              tr,
              M.PLASTER,
              0.24,
              h + i * fh - (i === n ? 0.2 : 0.1),
              0,
              L - 0.24,
              h + i * fh + (i === n ? 0 : i ? 0.1 : 0.17),
              0.3,
              'yYZ',
            );
        }
        if (v === 1 || v === 2) {
          const o = P.w.ops[P.w.ops.length - 1],
            q = P.w.ops.reduce((a, c) => (c[1] - c[0] > a[1] - a[0] ? c : a), o),
            m = clamp(Math.round((q[1] - q[0]) / 0.55), 3, 12);
          if (v === 1)
            for (const i of range(m + 1)) {
              const x = lerp(q[0], q[1], i / m);
              Bx(mb, tr, M.PLAIN, x - 0.03, h + 0.12, 0.03, x + 0.03, Y - 0.05, 0.28, 'xXyYzZ');
            }
          else
            for (const i of range(n))
              Bx(mb, tr, M.METAL_PANEL, 0.06, h + i * fh - 0.06, 0, L - 0.06, h + i * fh + 0.06, 0.45, 'xXyYZ');
        }
      }
      const big = P.w.ops.reduce((a, c) => (c[1] - c[0] > a[1] - a[0] ? c : a), P.w.ops[0] ?? [0.3, L - 0.3]);
      if (mode === 1 && v !== 5 && v !== 0)
        tenantBoards(
          mb,
          Math.max(big[0], 0.15) + 0.1,
          big[1] - 0.1,
          h,
          fh,
          P.ten.slice(0, n),
          v === 1 ? 0.3 : v === 2 ? 0.02 : 0,
          lod,
          { mode: v === 2 ? 1 : 0, under: big[2], skip: (i) => (i * 7 + P.b.seed) % 4 === 0 },
        );
      if (lad)
        signLadder(
          mb,
          lx ? 0.42 : L - 0.42,
          h + 0.25,
          fh,
          P.ten.slice(0, Math.min(n, 7)),
          v === 1 ? 0.18 : v === 0 ? 0.02 : 0,
          Math.min(0.78, P.F + 0.2),
          lod,
          { mode },
        );
    });
    if (t) {
      sides(mb, P, t, lod);
      upper(mb, P, t, lod, {
        y0: Y,
        n: 1,
        mat: P.wm,
        ops: [[0.4, L2(t) - 0.4, 0.15, 2.5, Math.max(2, Math.round(L2(t) / 1.2)), 1]],
      });
      mb.use(P.c.flat, M.ROOF_FLAT).box(k.x0, Y, t.z1, k.x1, Y, k.z1, 'Y');
      mb.box(k.x0, Y, k.z0, k.x1, Y, t.z0, 'Y');
      railing(
        mb,
        [
          [k.x0 + 0.08, t.z1],
          [k.x0 + 0.08, k.z1 - 0.08],
          [k.x1 - 0.08, k.z1 - 0.08],
          [k.x1 - 0.08, t.z1],
        ],
        Y,
        { kind: r.pick(['glass', 'bars', 'wall', 'panel']), hex: undefined },
        lod,
      );
      if (!lod && r.chance(0.6)) for (const x of [k.x0 + 0.5, k.x1 - 0.5]) planterPot(mb, x, Y, k.z1 - 0.5, 0.26, r);
    }
    top(mb, P, lod);
  },
);

const flats = A(
  'flats',
  '下店上宅',
  { zones: zones(0.4, 1, 0.16, 1), w: [5, 12], d: [11, 24], floors: [3, 7], floorH: 2.95, int: [0.05, 1] },
  (b, rng) => {
    const P = plan(b, rng, { pal: 'apartment', front: [0.8, 1.4], f0: [3.3, 3.7], mix: 'local', alley: [0.45, 6.8] }),
      r = P.S('m');
    P.dep = r.f(1.05, 1.35);
    P.rail = r.pick(['wall', 'glass', 'bars', 'panel', 'slats', 'wall']);
    P.fm = P.rail === 'glass' ? M.BALCONY_GLASS : M.BALCONY_RAIL;
    P.bay = 3.2;
    P.fac = FAR.BALCONY;
    P.wm = r.pick([M.TILE_SMALL, M.PLASTER, M.TILE_SMALL, M.BRICK]);
    P.cut = r.chance(0.35) && P.n > 3;
    return P;
  },
  (mb, P, lod) => {
    const { q, f0: h, fh, n, H } = P,
      k = { ...q, y0: 0, y1: h },
      u = { ...q, z1: q.z1 - P.dep, y0: h, y1: H },
      r = P.S('b'),
      side = r.i(0, 2),
      hex2 = r.chance(0.5) ? P.c.wall2 : P.c.wall,
      L = L2(q),
      rl = r.next(),
      pw = r.f(1.3, 1.9);
    ground(mb, P, lod);
    sides(mb, P, k, lod);
    sides(mb, P, u, lod, { rear: M.GALLERY });
    street(mb, P, k, lod, { kind: r.pick(['glass', 'lift', 'glass']) });
    rear(mb, P, lod, { ...q, y0: 0, y1: H }, { floors: 0 });
    mb.use(P.c.flat, M.ROOF_FLAT).box(q.x0, h, u.z1, q.x1, h, q.z1, 'Y');
    const units = L > 8.4 ? 2 : 1,
      stairSide = side === 2 && L > 6.4;
    frontOf(mb, u, (W) => {
      Q(mb.use(P.c.wall, P.wm), 0, h, W, H);
      const a = stairSide ? pw : 0.06,
        b = W - 0.06;
      if (stairSide) {
        if (lod) mb.facade(0, 0.1, pw, 0.1, h, H, M.WIN_SMALL, 1.8, fh, hex2);
        else for (const i of range(n)) windowGeo(mb, pw / 2, h + i * fh + 1.1, 0, 0.7, 0.9, { hex: P.c.frame });
      }
      balconyStack(
        mb,
        a,
        b,
        0,
        h + 0.1,
        n - (P.cut ? 1 : 0),
        fh,
        {
          depth: P.dep - 0.06,
          units,
          rail: P.rail,
          hex: P.rail === 'wall' ? hex2 : undefined,
          life: P.int < 0.5 ? 0.9 : 0.6,
          fine: 4,
          frame: P.c.frame,
          gap: rl < 0.3 ? 0.35 : 0,
        },
        r,
        lod,
      );
      if (P.cut) {
        const y = h + (n - 1) * fh;
        if (!lod)
          for (const i of range(units))
            windowGeo(mb, lerp(a, b, (i + 0.5) / units), y + 0.12, 0, 2.2, 2.1, { sill: false, hex: P.c.frame });
      }
      if (!P.cut && !lod) Bx(mb, P.c.trim, M.CONCRETE, 0.04, H - 0.14, 0, W - 0.04, H, P.dep - 0.12, 'xXyYZ');
    });
    top(mb, P, lod, { ...u, x0: q.x0, x1: q.x1 }, { density: 0.45 });
  },
);

const stair = A(
  'stair',
  '外梯杂居楼',
  { zones: zones(1.1, 0.9, 0.3, 0.2), w: [5.2, 12], d: [11, 24], floors: [3, 6], floorH: 3.2, int: [0, 0.85] },
  (b, rng) => {
    const P = plan(b, rng, {
        pal: (b.int ?? 0.5) < 0.35 ? 'poor' : 'shop',
        front: [0.6, 1],
        back: [0.7, 1.3],
        f0: [3.2, 3.2],
        mix: 'fun',
        ten: ['food', 'fun', 'clinic', 'night'],
      }),
      r = P.S('m'),
      k = P.boxes[0];
    P.zig = b.w > 7.2 && b.d > 11.5;
    if (P.zig) {
      k.x1 = P.q.x1 = P.X - 2.55;
    } else {
      P.nl = r.chance(0.5);
      P.nw = 2.15;
    }
    useStyle(P, r.pick(['punch', 'band', 'asym', 'full']));
    P.wm = r.pick([M.TILE_SMALL, M.PLASTER, M.CONCRETE, M.CORRUGATED]);
    P.met = r.pick([0x8b99a8, 0xb5614c, 0x5f8a78, 0x6f8aa6, 0xc9d2d8, 0xd8a24a]);
    return P;
  },
  (mb, P, lod) => {
    const k = P.boxes[0],
      { q, f0: h, fh, n, H, X, Z } = P,
      r = P.S('b'),
      lad = r.chance(0.6),
      rail = r.pick(['bars', 'panel', 'mesh', 'pipe']);
    if (P.zig) {
      ground(mb, P, lod, [q], [{ x0: q.x1, z0: q.z0, x1: X, z1: q.z1, kind: 'concrete' }]);
      sides(mb, P, k, lod);
      shop1(mb, P, k, lod);
      upper(mb, P, k, lod, { mat: P.wm, sill: P.c.trim });
      rear(mb, P, lod);
      mural(mb, P, k, lod, h);
      onSide(mb, k, 'r', (L) => {
        exteriorStair(mb, 0.35, 0, 0, n, fh, { hex: P.met, rail, fine: 2, roof: r.chance(0.4) }, lod);
        if (lod) return;
        for (const i of range(n)) {
          const y = (i + 1) * fh;
          door(mb, 0.92, y + 0.02, 0, 0.78, 2, { kind: 'flat', hex: r.pick([0x6f8aa6, 0xb5745c, 0x5f8a78, 0xd9d5cb]) });
          mb.sign('s', P.ten[i][2], 0.2 + 0.16, y + 1.5, 0.03, 0.26, 0.26);
        }
        door(mb, 6, 0, 0, 0.85, 2, { kind: 'metal' });
      });
      if (!lod) {
        const a = q.x1 + 0.04,
          b2 = X - 0.12,
          zf = q.z1 - 0.1,
          sw = Math.min(b2 - a - 0.1, 2.2);
        mb.use(P.met, M.PLAIN).cbox(b2 - 0.04, 0, zf, 0.1, 3.5, 0.1);
        mb.box(a, 3.3, zf - 0.04, b2 - 0.1, 3.4, zf + 0.04, 'yYzZ');
        Bx(mb, 0xf4f1ea, M.PLAIN, a + 0.05, 2.7, zf - 0.06, a + 0.05 + sw, 3.26, zf + 0.06, 'xXyYzZ');
        mb.sign('h', P.ten[0][0], a + 0.05 + sw / 2, 2.98, zf + 0.085, sw - 0.06, 0.52);
        lightBox(mb, a + 0.32, 0, zf - 0.05, 56 + (P.b.seed % 2) * 6, 0.36);
      }
    } else {
      const w = P.nw,
        nl = P.nl,
        c = nl ? q.x0 + w / 2 : q.x1 - w / 2,
        z = q.z1 - w / 2,
        f = nl ? { ...q, x0: q.x0 + w, y0: 0, y1: H } : { ...q, x1: q.x1 - w, y0: 0, y1: H },
        bk = { ...q, z1: q.z1 - w, y0: 0, y1: H },
        a = nl ? q.x0 : q.x1 - w; // a corner notch holds the spiral stair
      ground(mb, P, lod, [f, bk]);
      sides(mb, P, bk, lod);
      for (const s of 'lr') {
        const inner = (s === 'l') === nl;
        if (inner) skin(mb, { ...f, z0: bk.z1 }, s, 0, H, P.wm, P.c.wall);
        else sides(mb, P, { ...f, z0: bk.z1 }, lod, { which: s });
      }
      onSide(mb, { ...bk, x0: a, x1: a + w }, 'f', () => Q(mb.use(P.c.wall, P.wm), 0, 0, w, H));
      shop1(mb, P, f, lod);
      P.w = winStyle('band', L2(f), fh, P.S('win'));
      upper(mb, P, f, lod, { mat: P.wm, sill: P.c.trim });
      rear(mb, P, lod);
      mb.use(P.c.trim, M.PLASTER).box(a, H, bk.z1, a + w, H, q.z1, 'y');
      if (!lod) mb.use(P.met, M.PLAIN).cbox(nl ? a + 0.1 : a + w - 0.1, 0, q.z1 - 0.1, 0.14, H, 0.14, 'xXzZ');
      spiralStair(
        mb,
        c,
        z,
        0,
        n * fh,
        { r: 0.92, turns: n * 1.0, a0: Math.PI / 2, hex: lod ? mixHex(P.met, P.c.wall, 0.65) : P.met },
        lod,
      );
      if (!lod)
        for (const i of range(n)) {
          const y = (i + 1) * fh;
          Bx(
            mb,
            mixHex(P.met, 0xffffff, 0.3),
            M.METAL_PANEL,
            a + 0.04,
            y - 0.08,
            bk.z1,
            a + w - 0.04,
            y,
            bk.z1 + 0.42,
            'xXyYZ',
          );
          onSide(mb, { ...bk, x0: a, x1: a + w }, 'f', (L) => {
            door(mb, L / 2, y, 0, 0.78, 2, { kind: 'flat', hex: [0x6f8aa6, 0xb5745c, 0x5f8a78][i % 3] });
            mb.sign('s', P.ten[i][2], 0.32, y + 1.5, 0.03, 0.3, 0.3);
          });
        }
    }
    frontOf(mb, P.zig ? k : P.nl ? { ...q, x0: q.x0 + P.nw } : { ...q, x1: q.x1 - P.nw }, (L) => {
      if (lad) signLadder(mb, P.zig || P.nl ? L - 0.4 : 0.4, h + 0.2, fh, P.ten, 0, 0.7, lod, { mode: r.i(0, 2) });
      const tb = !lad || r.chance(0.5);
      if (tb) tenantBoards(mb, L * 0.12, L * 0.8, h, fh, P.ten, 0, lod);
      if (!lod && !tb)
        for (const i of range(n)) if (r.chance(0.5)) acUnit(mb, lerp(0.7, L - 1.2, r.next()), h + i * fh + 0.12, 0);
    });
    top(mb, P, lod, { ...k, x0: q.x0, x1: q.x1 }, { ...(P.zig ? {} : { density: 0.25, sign: false }) });
  },
);
/** Shops over the whole width, no entrance hall. */
const shop1 = (mb, P, k, lod, o = {}) => street(mb, P, k, lod, { hall: 0, ...o });

const step = A(
  'step',
  '退台斜线楼',
  { zones: zones(0.75, 0.8, 0.12, 0.45), w: [5, 12], d: [12, 24], floors: [4, 8], floorH: 3.15, int: [0.25, 1] },
  (b, rng) => {
    const P = plan(b, rng, {
        pal: 'apartment',
        front: [0.6, 1.1],
        f0: [3.4, 3.9],
        mix: 'modern',
        ten: ['food', 'office', 'study', 'clinic'],
        alley: [0.3, 7],
      }),
      r = P.S('m'),
      k = P.boxes[0],
      m = clamp(r.i(1, 3), 1, P.n - 1);
    useStyle(P, r.pick(['punch', 'band', 'full', 'asym', 'loft']));
    P.wm = r.pick([M.TILE_SMALL, M.PLASTER, M.CONCRETE, M.METAL_PANEL]);
    P.slope = r.chance(0.4) && P.n > 2;
    P.sb = r.f(1.15, 1.7);
    if (P.slope) {
      k.y1 = P.H - 2 * P.fh;
      k.par = 0;
      P.boxes.push({ ...P.q, z1: P.q.z1 - P.sb, y0: k.y1, y1: P.H });
    } else {
      k.y1 = P.H - m * P.fh;
      k.par = 0;
      for (const i of range(m))
        P.boxes.push({
          ...P.q,
          z1: P.q.z1 - P.sb * (i + 1),
          y0: k.y1 + i * P.fh,
          y1: k.y1 + (i + 1) * P.fh,
          par: i < m - 1 ? 0 : P.par,
        });
    }
    return P;
  },
  (mb, P, lod) => {
    const { boxes: B, f0: h, fh } = P,
      k = B[0],
      r = P.S('b'),
      n = Math.round((k.y1 - h) / fh),
      rail = r.pick(['glass', 'bars', 'wall', 'slats']),
      T = r.pick(['garden', 'cafe', 'laundry']),
      lad = r.chance(0.55);
    ground(mb, P, lod);
    street(mb, P, k, lod);
    rear(mb, P, lod, { ...k, y1: P.H });
    upper(mb, P, k, lod, { n, mat: P.wm, sill: P.c.trim, bands: r.chance(0.4) ? P.c.trim : undefined });
    for (const b of B) sides(mb, P, b, lod);
    frontOf(mb, k, (L) => {
      if (lad) signLadder(mb, r.chance(0.5) ? 0.4 : L - 0.4, h + 0.2, fh, P.ten.slice(0, n), 0, 0.7, lod);
      else tenantBoards(mb, L * 0.15, L * 0.8, h, fh, P.ten.slice(0, n), 0, lod, { skip: (i) => i % 3 === 2 });
    });
    if (P.slope) {
      const u = B[1],
        a = k.z1,
        c = u.z1,
        y0 = k.y1,
        y1 = P.H,
        run = a - c,
        sl = Math.hypot(run, y1 - y0);
      mb.push()
        .translate(0, y0, a)
        .rotateX(-Math.atan2(run, y1 - y0));
      mb.facade(u.x0, 0, u.x1, 0, 0, sl, M.CURTAIN_GRID, 1.6, sl / 2, mixHex(P.c.wall, 0x9cc7ea, 0.5));
      if (!lod) {
        mb.use(P.c.trim, M.PLAIN);
        for (const x of [u.x0 + 0.03, (u.x0 + u.x1) / 2, u.x1 - 0.17])
          mb.box(x, 0.02, 0, x + 0.14, sl - 0.02, 0.09, 'xXyYZ');
      }
      mb.pop();
      mb.use(P.smHex, P.sm < 40 ? P.sm : M.PLASTER);
      mb.tri([u.x0, y0, c], [u.x0, y0, a], [u.x0, y1, c]);
      mb.tri([u.x1, y0, a], [u.x1, y0, c], [u.x1, y1, c]);
    } else
      for (const [i, u] of B.entries()) {
        if (!i) continue;
        const p = B[i - 1];
        upper(mb, P, u, lod, {
          y0: u.y0,
          n: 1,
          mat: P.wm,
          ops: [[0.5, L2(u) - 0.5, 0.12, 2.45, Math.max(2, Math.round(L2(u) / 1.3)), 1]],
        });
        mb.use(r.chance(0.4) ? 0xc79a6c : P.c.flat, r.chance(0.4) ? M.WOOD : M.ROOF_FLAT).box(
          u.x0,
          u.y0,
          u.z1,
          u.x1,
          u.y0,
          p.z1,
          'Y',
        );
        railing(
          mb,
          [
            [u.x0 + 0.08, u.z1],
            [u.x0 + 0.08, p.z1 - 0.08],
            [u.x1 - 0.08, p.z1 - 0.08],
            [u.x1 - 0.08, u.z1],
          ],
          u.y0,
          { kind: rail },
          lod,
        );
        if (!lod) {
          const z = p.z1 - 0.45;
          if (T === 'garden')
            for (const j of range(4)) planterPot(mb, lerp(u.x0 + 0.5, u.x1 - 0.5, j / 3), u.y0, z, r.f(0.18, 0.28), r);
          else if (T === 'laundry') laundry(mb, u.x0 + 0.5, Math.min(u.x1 - 0.5, u.x0 + 3.5), u.y0 + 1.9, z, r);
          else {
            planterPot(mb, u.x0 + 0.45, u.y0, z, 0.26, r);
            acUnit(mb, u.x1 - 0.7, u.y0, u.z1 + 0.05, { foot: true });
          }
        }
      }
    top(mb, P, lod);
  },
);

const clinic = A(
  'clinic',
  '诊所药局楼',
  { zones: zones(0.4, 0.8, 0.15, 0.6), w: [6, 12], d: [11, 24], floors: [2, 5], floorH: 3.3, int: [0.4, 1] },
  (b, rng) => {
    const P = plan(b, rng, {
        pal: 'civic',
        front: [1.3, 2.4],
        f0: [3.6, 4],
        mix: 'local',
        ten: ['clinic'],
        alley: [0.35, 7.4],
      }),
      r = P.S('m');
    P.c.wall = vary(r, r.pick([0xf6f4ee, 0xf4f1ea, 0xe3e8ec, 0xe6efe8, 0xf5e6df]), 0.02);
    P.ac2 = r.pick([0x4fa88a, 0x5b9fd8, 0xef9a6a, 0xe58aa0, 0x35a3a8]);
    useStyle(P, r.pick(['band', 'band', 'full', 'punch']));
    P.wm = r.pick([M.TILE_SMALL, M.PLASTER, M.METAL_PANEL]);
    P.trade = r.pick(['pharmacy', 'pharmacy', 'optic']);
    P.por = r.chance(0.6);
    P.hf = r.chance(0.45);
    return P;
  },
  (mb, P, lod) => {
    const k = P.boxes[0],
      { f0: h, fh, n, H, Z } = P,
      r = P.S('b'),
      cs = r.chance(0.5);
    ground(mb, P, lod);
    sides(mb, P, k, lod);
    street(mb, P, k, lod, {
      hall: 1.9,
      kind: 'glass',
      trade: P.trade,
      F: Math.min(P.F, 1.1),
      awning: false,
      h: { hex: P.c.wall, accent: P.ac2 },
    });
    rear(mb, P, lod);
    upper(mb, P, k, lod, { mat: P.wm, sill: P.c.trim });
    frontOf(mb, k, (L) => {
      Bx(mb, P.ac2, M.METAL_PANEL, 0.03, h - 0.06, 0, L - 0.03, h + 0.12, Math.min(P.F - 0.2, 1.1), 'xXyYZ');
      if (P.por) {
        Bx(
          mb,
          P.ac2,
          M.PLASTER,
          cs ? 0.03 : L - 0.33,
          h + 0.12,
          0,
          cs ? 0.33 : L - 0.03,
          H - 0.02,
          lod ? 0.2 : 0.4,
          'xXYZ',
        );
        Bx(
          mb,
          P.ac2,
          M.PLASTER,
          cs ? 0.33 : 0.03,
          H - 0.3,
          0,
          cs ? L - 0.03 : L - 0.33,
          H - 0.02,
          lod ? 0.2 : 0.4,
          (cs ? 'X' : 'x') + 'yYZ',
        );
      }
      if (P.hf && !lod)
        for (const i of range(n))
          for (const j of [0, 1]) {
            const y = h + (i + 1) * fh - 0.62 - j * 0.3;
            Bx(mb, P.c.trim, M.PLAIN, 0.5, y, 0.03, L - 0.5, y + 0.05, 0.35, 'xXyYZz');
          }
      tenantBoards(mb, L * 0.2, L * 0.8, h + 0.02, fh, P.ten, 0, lod);
      const x = cs ? L - 0.42 : 0.42;
      if (n > 1 && lod < 2) {
        mb.bladeSign('s', P.ten[0][2], x, h + fh + 0.5, 0.75, 1.1, 1.1, 0.3);
        if (!lod) Bx(mb, STEEL, M.PLAIN, x - 0.04, h + fh + 0.45, 0, x + 0.04, h + fh + 0.55, 0.2, 'xXyY');
      }
      if (n > 1) mb.bladeSign('v', P.ten[1 % n][1], x, h + 1.45, 0.62, 0.66, 2.64, 0.22);
      if (P.flat && !lod) {
        if (P.F > 1.6) {
          plantBed(
            mb,
            L * 0.42,
            P.F - 0.75,
            L * 0.42 + Math.min(2.4, L * 0.3),
            P.F - 0.12,
            0,
            { hedge: r.chance(0.5) },
            r,
          );
          for (const i of range(3))
            prop(mb, 'bicycle_parked', cs ? L - 0.5 - i * 0.55 : 0.5 + i * 0.55, 0, P.F - 1.0, 0.1, 1, r.i(1, 99));
        }
        aboard(mb, L * 0.38, 0, 0.9, P.ten[0][2], 0.2, 0xe6e8e6);
      }
    });
    top(mb, P, lod, k, { edge: r.pick(['curb', 'coping', 'plain', 'rail']), density: 0.35 });
  },
);

const boutique = A(
  'boutique',
  '精品方盒店',
  { zones: zones(0.6, 0.55, 0.1, 0.25), w: [5, 12], d: [11, 24], floors: [2, 5], floorH: 3.5, int: [0.5, 1] },
  (b, rng) => {
    const P = plan(b, rng, {
        pal: 'office',
        front: [0.55, 0.9],
        f0: [3.7, 4.3],
        mix: 'chic',
        ten: ['food', 'study', 'office'],
      }),
      r = P.S('m'),
      L = L2(P.q);
    P.c.wall = vary(r, r.pick([0xe6e4de, 0xf4f1ea, 0x9aa7b8, 0xd3c6b4, 0xb98f7c, 0xc9ced2, 0x8fa8a4, 0xe9d2c0]), 0.03);
    P.wm = r.pick([M.CONCRETE, M.METAL_PANEL, M.PLASTER, M.WOOD, M.BRICK]);
    P.v = r.i(0, 2);
    P.ov = r.f(0.7, 1.3);
    useStyle(P, ['full', 'loft', 'core'][P.v]);
    P.trade = r.pick(MIX.chic);
    return P;
  },
  (mb, P, lod) => {
    const { q, f0: h, fh, n, H } = P,
      g = { ...q, z1: q.z1 - P.ov, y0: 0, y1: h },
      u = { ...q, y0: h, y1: H },
      r = P.S('b'),
      tr = P.c.trim,
      L = L2(q);
    ground(mb, P, lod, [g]);
    sides(mb, P, g, lod);
    sides(mb, P, u, lod);
    street(mb, P, g, lod, {
      F: P.F + P.ov - 0.1,
      hall: L > 5.6 ? 1.5 : 0,
      kind: 'glass',
      awning: false,
      plate: false,
      k: r.pick(['glass', 'glass', 'cafe']),
      top: h - 0.42,
    });
    if (lod < 2) frontOf(mb, g, (W) => Q(mb.use(P.c.base, M.PLASTER), 0, h - 0.42, W, h));
    rear(mb, P, lod, { ...q, y0: 0, y1: H });
    mb.use(mixHex(P.c.wall, 0xffffff, 0.3), M.PLASTER).box(q.x0, h, g.z1, q.x1, h, q.z1, 'y');
    if (!lod) {
      mb.use(WARM, M.EMISSIVE, 150);
      for (const i of range(3))
        mb.cbox(lerp(q.x0 + 0.8, q.x1 - 0.8, i / 2), h - 0.03, (g.z1 + q.z1) / 2, 0.22, 0.03, 0.22, 'yxXzZ');
      const pz = q.z1 - 0.06 - (Math.abs(P.ov - 0.75) < 0.03 ? 0.07 : 0);
      /* never in the plane of the boxes with goods, 0.69 in front of the glass */ if (r.chance(0.6))
        for (const x of [q.x0 + 0.16, q.x1 - 0.16])
          Bx(mb, tr, M.PLAIN, x - 0.09, 0, pz - 0.18, x + 0.09, h, pz, 'xXzZ');
    }
    if (lod) skin(mb, u, 'f', h, H, P.fm, P.c.wall, P.bay, fh);
    else
      frontOf(mb, u, (W) => {
        // picture windows of different sizes, one storey after the other
        for (const i of range(n)) {
          const y = h + i * fh,
            w = W * r.f(0.38, 0.78),
            a = r.f(0.3, W - w - 0.3),
            full = P.v === 0;
          windows(
            mb,
            W,
            y,
            1,
            fh,
            full
              ? [[0.3, W - 0.3, 0.35, fh - 0.4, Math.max(2, Math.round(W / 1.5)), 1]]
              : P.v === 1
                ? [[a, a + w, 0.6, fh - 0.55, Math.max(1, Math.round(w / 1.8)), 1]]
                : P.w.ops,
            { hex: P.c.wall, mat: P.wm, frame: r.chance(0.5) ? NAVY : P.c.frame, rec: 0.3 },
          );
          if (full && i) Bx(mb, tr, M.PLASTER, 0.02, y - 0.12, 0, W - 0.02, y + 0.12, 0.25, 'xXyYZ');
          if (P.v === 1) {
            const o = 0.14;
            mb.use(tr, M.METAL_PANEL);
            for (const s of [
              ['xXyYZ', a - o, y + 0.6 - o, a + w + o, y + 0.6],
              ['xXyYZ', a - o, y + fh - 0.55, a + w + o, y + fh - 0.55 + o],
              ['xXZ', a - o, y + 0.6, a, y + fh - 0.55],
              ['xXZ', a + w, y + 0.6, a + w + o, y + fh - 0.55],
            ])
              mb.box(s[1], s[2], 0, s[3], s[4], 0.32, s[0]);
          }
        }
        const t = TR[P.trade],
          s = Math.min(1.5, W * 0.3);
        if (r.chance(0.6)) {
          mb.bladeSign('s', t.s[0], r.chance(0.5) ? 0.35 : W - 0.35, h + 0.9, P.v === 1 ? 0.78 : 0.55, 0.8, 0.8, 0.12);
        } else mb.sign('h', t.h[0], W / 2, H - 0.22 + 0.02, 0.04, Math.min(s * 1.2, 1.5), 0.36);
      });
    top(mb, P, lod, u, { edge: r.pick(['curb', 'plain', 'rail']), density: 0.3, sign: false });
  },
);

const piloti = A(
  'piloti',
  '车位底层小楼',
  { zones: zones(0.15, 0.7, 0.3, 0.9), w: [6, 12], d: [11, 22], floors: [2, 5], floorH: 2.95, int: [0.05, 0.9] },
  (b, rng) => {
    const P = plan(b, rng, { pal: 'apartment', front: [0.5, 1], f0: [3, 3.4], mix: 'local', gap: [0.15, 0.4] }),
      r = P.S('m');
    P.left = r.chance(0.5);
    P.pw = clamp(L2(P.q) * 0.5, 2.7, 3.2);
    if (L2(P.q) > 10 && r.chance(0.5)) P.pw = 5.4;
    P.wm = r.pick([M.CORRUGATED, M.TILE_SMALL, M.PLASTER, M.PLASTER]);
    P.sm = r.pick([P.wm, M.WIN_SMALL]);
    P.smHex = P.c.wall;
    useStyle(P, r.pick(['punch', 'punch', 'asym', 'band']));
    P.trade = r.pick(['laundry', 'bikes', 'barber', 'realty', 'cafe', 'flower', 'zakka', 'diner']);
    if (r.chance(0.3) && P.n < 4)
      gableOn(P, P.boxes[0], { axis: r.pick(['x', 'z']), pitch: 0.18, mat: M.ROOF_METAL, hex: P.c.metal, over: 0.12 });
    return P;
  },
  (mb, P, lod) => {
    const k = P.boxes[0],
      { q, f0: h, fh, n } = P,
      r = P.S('b'),
      D = Math.min(5.7, q.z1 - q.z0 - 1.5),
      L = L2(q),
      a = P.left ? 0 : L - P.pw,
      c = a + P.pw,
      cars = P.pw > 5 ? 2 : 1,
      kind = r.i(0, 2),
      shopW = L - P.pw;
    ground(mb, P, lod, [
      { ...q, z1: q.z1 - D },
      P.left ? { ...q, z0: q.z1 - D, x0: q.x0 + P.pw } : { ...q, z0: q.z1 - D, x1: q.x1 - P.pw },
    ]);
    sides(mb, P, k, lod);
    rear(mb, P, lod);
    frontOf(mb, k, (W) => {
      mb.use(0xe3e6e6, M.CONCRETE);
      hollow(mb, a, 0, -D, c, h - 0.35, 0, 'xXYz');
      Q(mb.use(P.c.wall, P.wm), a, h - 0.35, c, h);
      if (cars > 1) mb.use(P.c.trim, M.CONCRETE).cbox((a + c) / 2, 0, -0.35, 0.24, h - 0.35, 0.3, 'xXzZ');
      if (!lod)
        for (const i of range(cars)) {
          const x = a + (P.pw / cars) * (i + 0.5);
          if (r.chance(0.75))
            prop(
              mb,
              r.pick(['car_kei', 'car_compact', 'van_delivery', 'car_kei', 'scooter_delivery']),
              x,
              0,
              -D / 2 + 0.35,
              r.chance(0.7) ? 0 : Math.PI,
              1,
              r.i(1, 999),
            );
          lampWall(mb, x, h - 0.75, -D, 'tube');
          Bx(mb, 0xdde2e5, M.CONCRETE, x - 0.8, 0, -D + 0.6, x + 0.8, 0.1, -D + 0.74);
        }
      if (shopW > 2.1)
        shop(mb, P, P.left ? c : 0, P.left ? W : a, h, P.trade, lod, { awning: kind === 0 ? 'flat' : undefined });
      else hall(mb, P, P.left ? c : 0, P.left ? W : a, h, lod, { kind: 'glass' });
      if (!lod) {
        mb.sign('s', 1 - (P.b.seed & 1), P.left ? a + 0.55 : c - 0.55, h - 0.8, 0.03, 0.55, 0.55);
        meterBoxes(mb, P.left ? c - 0.0 - 0.5 : a + 0.5, 1.2, -D, 2);
      }
    });
    upper(mb, P, k, lod, { mat: P.wm, sill: kind === 1 ? undefined : P.c.trim });
    if (kind === 1 && n > 0)
      frontOf(mb, k, (W) => {
        for (const i of range(lod ? 1 : n)) {
          balcony(
            mb,
            W * 0.12,
            W * 0.88,
            0,
            h + i * fh + 0.12,
            {
              depth: Math.min(
                0.8,
                P.F + (P.b.flags & 64 ? 0.1 : 0.3),
              ) /* no overhang where a neighbour's fence follows instead of a street */,
              rail: r.pick(['bars', 'panel']),
              far: true,
            },
            lod,
          );
          if (!lod && r.chance(0.6)) laundry(mb, W * 0.2, W * 0.6, h + i * fh + 2, 0.5, r);
        }
      });
    else if (!lod)
      frontOf(mb, k, (W) => {
        for (const i of range(n)) if (r.chance(0.5)) acUnit(mb, W / 2 + r.f(-0.3, 0.3), h + i * fh + 0.2, 0);
      });
    drawRoofs(mb, P, lod);
    if (k.top !== false) top(mb, P, lod, k, { density: 0.45 });
  },
);

/** One tiny house of a row: own height, colour, roof and front. o: { x0, x1, z0, z1, h, n, fh, hex, mat, roof, bar } */
function mini(mb, P, o, lod, i) {
  const r = P.S('mini' + i),
    k = { ...o, y0: 0, y1: o.h + o.n * o.fh },
    ops = winStyle(r.pick(['punch', 'tall', 'punch', 'asym']), L2(k), o.fh, r).ops,
    kind = r.i(0, 3);
  for (const s of 'lrb') skin(mb, k, s, 0, k.y1, s === 'b' ? M.PLASTER : o.sm, o.hex2);
  if (o.bar) barFront(mb, P, k, o, lod, r);
  else frontOf(mb, k, (L) => shop(mb, P, 0, L, o.h, o.trade, lod, { hex: o.hex }));
  if (!o.n) {
    if (!o.g) parapet(mb, k, k.y1, { kind: 'curb', hex: o.hex, roof: o.roof }, lod);
    return;
  }
  if (lod) skin(mb, k, 'f', o.h, k.y1, M.WIN_DOUBLE, o.hex, 1.8, o.fh);
  else
    frontOf(mb, k, (L) => {
      windows(mb, L, o.h, o.n, o.fh, ops, {
        hex: o.hex,
        mat: o.mat,
        frame: r.pick([0xf4f4f0, 0x8f6a4a, 0xc3ccd4]),
        sill: 0xd3dade,
      });
      if (kind === 0) skirt(mb, 0.02, L - 0.02, o.h + 0.3, 0, 0.55, 0.26, o.roof, M.ROOF_METAL);
      if (kind === 1) acUnit(mb, L * r.f(0.3, 0.7), o.h + 0.12, 0);
      if (kind === 2) laundry(mb, 0.35, L - 0.35, o.h + 2.0, 0.42, r);
      if (kind === 3 || o.bar) {
        const t = o.bar ? r.pick(TEN.night) : r.pick(TEN.food),
          x = r.chance(0.5) ? 0.22 : L - 0.22;
        mb.bladeSign('v', t[1], x, o.h + 0.95, 0.42, 0.48, 1.92, 0.16);
        Bx(mb, STEEL, M.PLAIN, x - 0.03, o.h + 0.9, 0, x + 0.03, o.h + 0.96, 0.18, 'xXyY');
      }
    });
  if (!o.g) {
    parapet(mb, k, k.y1, { kind: r.pick(['curb', 'plain', 'curb']), h: 0.5, hex: o.hex, roof: o.roof }, lod);
    if (!lod) {
      acUnit(mb, (k.x0 + k.x1) / 2, k.y1, k.z1 - 1.6, { foot: true });
      if (r.chance(0.5)) waterTank(mb, (k.x0 + k.x1) / 2, k.z1 - 3.4, k.y1, { w: 1.1, h: 1, legs: 0.6, kind: 'round' });
    }
  }
}
/** Front of a tiny bar: one narrow door, a small lit window, lamp, sign box; no two alike. */
function barFront(mb, P, k, o, lod, r) {
  const h = o.h,
    t = r.pick(TEN.night),
    left = r.chance(0.5),
    dk = r.pick(['panel', 'lattice', 'flat', 'panel']),
    dh = r.pick([0xb5614c, 0x5f8a78, 0x4f6fa8, 0x8f6a4a, 0x7a5a9a, 0xd8a24a]),
    aw = r.i(0, 3),
    v = r.next();
  frontOf(mb, k, (L) => {
    if (lod) {
      mb.facade(0, 0, L, 0, 0, h, M.SHOPFRONT, 2.6, h, o.hex);
      return;
    }
    const x = left ? 0.72 : L - 0.72,
      u = left ? lerp(1.3, L, 0.5) : lerp(0, L - 1.3, 0.5),
      w = Math.min(1.25, L - 1.75);
    Q(mb.use(o.hex, o.mat), 0, 0, L, h);
    Q(mb.use(mixHex(o.hex, NAVY, 0.3), r.pick([M.WOOD, M.TILE_SMALL, M.BRICK])), 0.03, 0, x - 0.55, 0.95, 0.025);
    Q(mb, x + 0.55, 0, L - 0.03, 0.95, 0.025);
    door(mb, x, 0.02, 0, 0.82, 2, { kind: dk, hex: dh, glass: 0xf2e2bc });
    if (w > 0.5)
      windowGeo(mb, u, 1.15, 0, w, 0.85, {
        kind: v < 0.3 ? 'grid' : v < 0.45 ? 'arch' : 'fixed',
        glass: 0xf6e2b0,
        hex: r.pick([0x8f6a4a, 0xf4f4f0, NAVY]),
      });
    if (aw === 0)
      awning(mb, 0.1, L - 0.1, 2.62, 0, {
        depth: Math.min(0.6, P.F),
        drop: 0.25,
        hex: dh,
        valance: 0.14,
        stripes: v < 0.5,
      });
    else if (aw === 1) skirt(mb, 0.05, L - 0.05, 2.62, 0, 0.5, 0.2, o.roof, M.ROOF_METAL);
    else if (aw === 2) noren(mb, x - 0.45, x + 0.45, 2.16, 0.14, { hex: dh, h: 0.5 });
    if (h > 2.75) {
      const s = Math.min(L - 0.3, (h - 2.68) * 4, 2.6);
      if (s > 0.8) fasciaSign(mb, L / 2, 2.66, 0, s, s / 4, { slot: t[0], d: 0.12 });
    }
    if (aw !== 0) {
      if (v < 0.5)
        lantern(mb, left ? x + 0.72 : x - 0.72, 2.42, 0.3, 0.17, { arm: 0, hex: r.pick([0xe5482f, CREAM, 0xf2b33c]) });
      else lampWall(mb, left ? x + 0.68 : x - 0.68, 2.2, 0.03, r.pick(['arm', 'globe', 'box']));
    }
    if (P.F > 0.55 && P.flat) {
      if (v < 0.35) lightBox(mb, u, 0, 0.34, t[1], 0.34);
      else if (v < 0.7) planterPot(mb, u, 0, 0.32, 0.18, r);
      else {
        mb.use(0xd8a24a, M.PLAIN).cbox(u, 0, 0.36, 0.46, 0.3, 0.36);
        mb.use(0x5b8fd0, M.PLAIN).cbox(u, 0.3, 0.36, 0.42, 0.28, 0.33);
      }
    }
  });
}
/** Splits the lot into tiny houses with different heights and roofs; volume boxes for the coarse levels. */
function rowOf(P, r, o) {
  const L = P.X * 2 - 0.16,
    n = clamp(Math.round(L / r.f(...o.w)), 1, 5),
    cut = range(n).map(() => r.f(0.8, 1.25)),
    sum = cut.reduce((a, c) => a + c, 0);
  let x = -P.X + 0.08;
  P.unit = [];
  P.boxes = [];
  for (const i of range(n)) {
    const w = (L * cut[i]) / sum,
      up = clamp(P.b.floors - 1 - (r.chance(0.35) ? 1 : 0), 0, 3),
      c = wallColors(r, o.pal),
      g = r.chance(o.gable),
      z1 = P.q.z1 - r.f(0, 0.3),
      h = r.f(2.75, 3.05),
      u = {
        x0: x,
        x1: x + w - 0.07,
        z0: P.q.z0 + r.f(0, 0.5),
        z1,
        h,
        n: up,
        fh: 2.55,
        hex: c.wall,
        hex2: r.chance(0.5) ? c.wall2 : r.pick([0xc9cbc6, 0xd9d2c4, 0xb9a48c]),
        mat: r.pick([M.PLASTER, M.WOOD, M.TILE_SMALL, M.CORRUGATED, M.PLASTER]),
        sm: r.pick([M.CORRUGATED, M.PLASTER, M.WALL_STAIN]),
        roof: r.pick([0x5f6f88, 0x9fb4c4, 0x8c5f4e, 0x6f9a94, 0x7a6a78]),
        g,
        bar: o.bar,
        trade: tradeOf(r, o.mix ?? 'old', P.int + 0.1),
      };
    x += w;
    P.unit.push(u);
    const k = { x0: u.x0, x1: u.x1, z0: u.z0, z1: u.z1, y0: 0, y1: h + up * u.fh, hex: u.hex, par: 0.3 };
    if (g)
      gableOn(P, k, {
        axis: 'z',
        pitch: r.f(0.2, 0.3),
        hex: u.roof,
        mat: r.chance(0.5) ? M.ROOF_METAL : M.ROOF_TILE,
        over: 0.02,
        gable: u.hex,
      });
    P.boxes.push(k);
  }
  P.f0 = 2.9;
  P.fm = M.WIN_DOUBLE;
  P.bay = 1.8;
  P.fac = FAR.HOUSE;
  return P;
}
const twin = A(
  'twin',
  '横丁小店排',
  { zones: zones(0.15, 0.4, 0.95, 0.2), w: [5, 12], d: [10, 22], floors: [1, 3], floorH: 2.7, int: [0, 0.7] },
  (b, rng) => {
    const P = plan(b, rng, { front: [0.7, 1.2], back: [0.9, 2.4], f0: [2.9, 2.9] }),
      r = P.S('m');
    return rowOf(P, r, { w: [2.7, 4], pal: P.worn ? 'poor' : 'old', gable: 0.6, mix: 'old' });
  },
  (mb, P, lod) => {
    const r = P.S('b');
    ground(mb, P, lod, P.unit);
    P.unit.forEach((u, i) => mini(mb, P, u, lod, i));
    drawRoofs(mb, P, lod);
    if (lod) return;
    for (const u of P.unit) {
      onSide(mb, u, 'b', (L) => {
        acUnit(mb, L * 0.5, 0, 0.02, { foot: true });
        pipeRun(mb, L - 0.25, 0.05, u.h + u.n * u.fh - 0.1, 0, { shoe: true });
      });
    }
    if (P.flat && P.F > 0.9 && r.chance(0.5)) prop(mb, 'bicycle_parked', r.f(-1, 1), 0, P.Z - 0.35, 1.5, 1, r.i(1, 99));
  },
);

const corner = A(
  'corner',
  '街角店',
  {
    zones: zones(1.6, 1.6, 1.3, 1.2),
    corner: 'only',
    w: [5, 12],
    d: [10, 24],
    floors: [2, 7],
    floorH: 3.15,
    int: [0, 1],
  },
  (b, rng) => {
    const P = plan(b, rng, {
        pal: r0(b),
        front: [0.55, 0.95],
        f0: [3.4, 4],
        mix: b.zone === 'OLDTOWN' ? 'old' : 'modern',
        ten: ['food', 'clinic', 'study', 'office'],
      }),
      r = P.S('m');
    P.cs = P.st ?? 'r';
    if (!P.st) {
      P.st = 'r';
      P.q.x1 = P.boxes[0].x1 = P.X - 0.45;
    }
    P.rd = r.chance(0.45);
    P.cut = Math.min(r.f(1.5, 2.3), L2(P.q) * 0.4);
    P.wm = r.pick([M.TILE_SMALL, M.BRICK, M.PLASTER, M.TILE_SMALL]);
    if (P.wm === M.BRICK) P.c.wall = vary(r, r.pick([0xc8705a, 0xd98b66, 0xe2a77a]));
    useStyle(P, P.rd ? 'band' : r.pick(['punch', 'tall', 'band', 'loft']));
    if (P.trade === 'shut') P.trade = 'konbini';
    return P;
  },
  (mb, P, lod) => {
    const k = P.boxes[0],
      { q, f0: h, fh, n, H, cs, cut } = P,
      nm = cs === 'l' ? 'fl' : 'fr',
      r = P.S('b'),
      poly = P.rd ? roundedCorner(q, cut, [nm], lod ? 3 : 7) : chamferedCorner(q, cut, [nm]),
      s = cs === 'l' ? -1 : 1,
      tr = P.c.trim,
      t = TR[P.trade],
      m = P.rd ? (lod ? 3 : 7) : 1,
      first = cs === 'l' ? 0 : 1,
      tower = r.chance(0.5) && n > 1;
    ground(mb, P, lod, [{ ...q, z1: q.z1 - cut }]);
    sides(mb, P, k, lod, { which: cs === 'l' ? 'rb' : 'lb' });
    rear(mb, P, lod);
    const fr = cs === 'l' ? { ...k, x0: q.x0 + cut } : { ...k, x1: q.x1 - cut },
      sd = { ...k, z1: q.z1 - cut };
    const span = (seg, fn) => {
      if (seg === 'f') frontOf(mb, fr, fn);
      else onSide(mb, sd, cs, fn);
    };
    street(mb, P, fr, lod, { hall: 0 });
    onSide(mb, sd, cs, (L) => {
      const a = Math.min(L * 0.55, 6),
        x = cs === 'l' ? L - a : 0,
        b2 = cs === 'l' ? 0 : a,
        hw = 1.7;
      shop(mb, P, x, x + a, h, P.trade, lod, { F: 0.42, awning: false, plate: false });
      const e = cs === 'l' ? x - hw : a;
      hall(mb, P, e, e + hw, h, lod, { kind: 'stair' });
      Q(mb.use(P.c.base, M.TILE_SMALL), cs === 'l' ? 0 : a + hw, 0, cs === 'l' ? x - hw : L, h);
      if (!lod)
        mb.use(0xb9c4cc, M.PLAIN).cyl(cs === 'l' ? 0.3 : L - 0.3, 0.05, 0.17, 0.05, H - 0.15, 6, { cap: false });
    });
    for (const i of range(m)) {
      const a = poly[first + i],
        c = poly[first + i + 1];
      onSeg(mb, a, c, (L) => {
        if (P.rd || lod) {
          if (lod) mb.facade(0, 0, L, 0, 0, h, M.SHOPFRONT, 2.4, h, P.c.base);
          else if (Math.abs(i - (m - 1) / 2) < 1.6) {
            sash(mb, 0, 0.12, L, h - 0.9, 0, { t: 0.05, rec: 0.045, glass: 'store', hex: P.c.frame });
            Q(mb.use(P.c.base, M.TILE_SMALL), 0, 0, L, 0.12);
            Q(mb, 0, h - 0.9, L, h);
          } else Q(mb.use(P.c.base, M.TILE_SMALL), 0, 0, L, h);
          mb.facade(0, 0, L, 0, h, H, P.fm, P.rd ? L : 2.4, fh, P.c.wall);
          return;
        }
        Q(mb.use(P.c.base, P.wm), 0, 0, L, h);
        door(mb, L / 2, 0.02, 0, 1.5, 2.2, {
          kind: 'double',
          glass: 'store',
          hex: P.c.frame === 0xf4f4f0 ? STEEL : P.c.frame,
        });
        fasciaSign(mb, L / 2, 2.75, 0, Math.min(L - 0.1, 2.2), 0.5, { slot: r.pick(t.h) });
        windows(mb, L, h, n, fh, [[L * 0.22, L * 0.78, P.w.ops[0][2], P.w.ops[0][3], 2, P.w.ops[0][5]]], {
          hex: P.c.wall,
          mat: P.wm,
          frame: P.c.frame,
          sill: tr,
        });
      });
    }
    P.fm = P.w.mat;
    if (lod || P.rd) {
      for (const g of ['f', cs]) skin(mb, g === 'f' ? fr : sd, g, h, H, P.fm, P.c.wall, P.bay, fh);
    } else
      for (const g of ['f', cs])
        span(g, (L) =>
          windows(
            mb,
            L,
            h,
            n,
            fh,
            winStyle(
              P.w.mat === M.WIN_RIBBON
                ? 'band'
                : P.w.mat === M.WIN_LOFT
                  ? 'loft'
                  : P.w.mat === M.WIN_HOTEL
                    ? 'tall'
                    : 'punch',
              L,
              fh,
              P.S('w' + g),
            ).ops,
            { hex: P.c.wall, mat: P.wm, frame: P.c.frame, sill: tr },
          ),
        );
    const pth = cs === 'l' ? poly.slice(0, m + 2) : poly.slice(0, m + 3).slice(0, m + 2),
      full = cs === 'l' ? [[q.x0, q.z0], ...pth] : [...pth, [q.x1, q.z0]];
    if (!lod) {
      mb.use(tr, M.PLASTER);
      for (const y of [h - 0.06, H - 0.3])
        sweep(
          mb,
          full,
          [
            [0, 0.2],
            [0.105, 0.2],
            [0.105, 0.06],
            [0, 0],
          ],
          { y },
        );
    }
    const cx = s < 0 ? q.x0 + cut * 0.5 : q.x1 - cut * 0.5,
      cz = q.z1 - cut * 0.5;
    at(mb, cx, 0, cz, s * (Math.PI / 4), () => {
      if (n > 1 && lod < 2)
        mb.bladeSign('v', t.v[0], 0, h + 1.9, (P.rd ? cut * 0.21 : 0) + 0.55, 0.75, 3, lod ? 0.3 : 0.2);
    });
    parapet(
      mb,
      poly,
      H,
      { kind: r.pick(['coping', 'plain', 'rail', 'coping']), h: P.par, hex: P.c.wall, mat: P.wm, roof: P.c.flat },
      lod,
    );
    const tz = q.z1 - cut * 0.6 - 1.1,
      tx = s < 0 ? q.x0 + cut * 0.6 + 1.1 : q.x1 - cut * 0.6 - 1.1;
    if (tower) signTower(mb, tx, tz, H, { w: 1.3, h: 5, legs: P.par + 0.3, group: 'shop' }, P.S('tw'), lod);
    roofClutter(
      mb,
      q.x0 + 0.1,
      q.z0 + 0.1,
      q.x1 - 0.1,
      q.z1 - cut * 0.7,
      H,
      P.S('roof'),
      {
        density: 0.35,
        max: 5,
        margin: 0.5,
        avoid: tower ? [{ x0: tx - 0.9, x1: tx + 0.9, z0: tz - 0.9, z1: tz + 0.9 }] : [],
        house: L2(q) > 5.5,
      },
      lod,
    );
  },
);
function r0(b) {
  return b.zone === 'OLDTOWN' ? 'old' : 'shop';
}

// ================================================================================================ styled quarters: fronts covered with panels
/** Upper front with free wall for windows per storey: free(i) -> [a, b] | null (closed wall behind signs). */
function openFront(
  mb,
  P,
  k,
  lod,
  free,
  { hex = P.c.wall, mat = M.PLASTER, glass, sill = 0.55, step = 1.25, y0 = P.f0, n = P.n } = {},
) {
  frontOf(mb, k, (L) => {
    for (const i of range(n)) {
      const y = y0 + i * P.fh,
        g = free(i, L);
      if (!g || g[1] - g[0] < 0.9) {
        Q(mb.use(hex, mat), 0, y, L, y + P.fh);
        continue;
      }
      if (lod) {
        Q(mb.use(hex, mat), 0, y, g[0], y + P.fh);
        mb.facade(g[0], 0, g[1], 0, y, y + P.fh, P.fm, P.bay, P.fh, hex);
        Q(mb.use(hex, mat), g[1], y, L, y + P.fh);
      } else
        windows(
          mb,
          L,
          y,
          1,
          P.fh,
          [
            [
              g[0] + 0.12,
              g[1] - 0.12,
              sill,
              P.fh - 0.5,
              Math.max(1, Math.round((g[1] - g[0]) / step)),
              1,
              { glass: glass && [glass[i % glass.length]] },
            ],
          ],
          { hex, mat, frame: P.c.frame, rec: 0.12 },
        );
    }
  });
}
/** A row of n characters side by side on one big panel. */
function gallery(mb, x, y, w, h, z, r, lod, who, n = clamp(Math.round(w / (h * 0.72)), 1, 5)) {
  for (const i of range(n)) {
    const s = P2(r),
      c = w / n;
    artwork(mb, x + i * c, y, c - (i < n - 1 ? 0.05 : 0), h, z, s, lod, Array.isArray(who) ? who[i % who.length] : who);
  }
}
const P2 = (r) => r.fork('p' + r.uint());
/** Frame of light bulbs round a panel, as in front of a theatre. */
function bulbs(mb, x0, y0, x1, y1, z, hex = 0xffe9a8, step = 0.42) {
  mb.use(hex, M.EMISSIVE, 140);
  const W = x1 - x0,
    H = y1 - y0,
    a = Math.max(2, Math.round(W / step)),
    b = Math.max(2, Math.round(H / step)),
    dot = (x, y) => {
      const c = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map((p) => [x + p[0] * 0.06, y + p[1] * 0.06, z]);
      for (const i of range(4)) mb.tri(c[i], c[(i + 1) % 4], [x, y, z + 0.08]);
    };
  for (const i of range(a + 1)) {
    dot(x0 + (W * i) / a, y0);
    dot(x0 + (W * i) / a, y1);
  }
  for (const i of range(b - 1)) {
    dot(x0, y0 + (H * (i + 1)) / b);
    dot(x1, y0 + (H * (i + 1)) / b);
  }
}
/** Small signs of many tenants: n rows of flat boards on one light panel; upper edge y1. */
function directory(mb, x0, x1, y0, y1, z, r, lod, cols = 1, list = TEN.night, rim = 0x46547a) {
  const w = (x1 - x0 - 0.06 * (cols + 1)) / cols,
    h = w / 4,
    n = Math.floor((y1 - y0 - 0.08) / (h + 0.07));
  if (n < 1) return;
  const H = n * (h + 0.07) + 0.07,
    off = lod ? 0.12 : 0.1;
  Bx(mb, rim, M.PLAIN, x0, y1 - H, z, x1, y1, z + off, lod ? 'Z' : 'xXyYZ');
  if (lod) return;
  for (const i of range(n))
    for (const c of range(cols))
      mb.sign(
        'h',
        r.chance(0.72) ? r.pick(list)[0] : r.pick([...TEN.fun, ...TEN.food])[0],
        x0 + 0.06 + c * (w + 0.06) + w / 2,
        y1 - 0.07 - i * (h + 0.07) - h / 2,
        z + off + 0.024,
        w,
        h,
      );
}
/** Tall sign box at right angles to the wall, both sides filled with the plates of the tenants. */
function plateTower(mb, x, y0, y1, z, w, r, lod, { mix = 'night', rim = 0xe9ecee, th = 0.24, kinds = 'vsh' } = {}) {
  const c = z + 0.1 + w / 2;
  Bx(mb, rim, M.PLAIN, x - th / 2, y0, c - w / 2, x + th / 2, y1, c + w / 2, lod ? 'xXyYZ' : 'xXyYZz');
  if (!lod)
    for (const y of [y0 + 0.3, (y0 + y1) / 2, y1 - 0.3])
      Bx(mb, STEEL, M.PLAIN, x - 0.04, y - 0.04, z, x + 0.04, y + 0.04, z + 0.1, 'xXyY');
  const s = w - 0.1,
    o = lod ? 0.1 : 0.022;
  let y = y1 - 0.06,
    g = 0;
  if (lod < 2)
    while (y - y0 > s * 0.3 && g++ < 40) {
      const left = y - y0 - 0.06,
        k =
          left > s * 4 && kinds.includes('v') && r.chance(lod ? 1 : 0.4)
            ? 'v'
            : left > s && kinds.includes('s') && r.chance(0.5)
              ? 's'
              : 'h',
        h = k === 'v' ? s * 4 : k === 's' ? s : s / 4 + 0.02,
        t = r.pick(TEN[mix]);
      if (h > left) break;
      if (!lod || k === 'v') {
        const q = k === 'v' ? t[1] : k === 's' ? t[2] : t[0];
        mb.sign(k, q, x + th / 2 + o, y - h / 2, c, s, h - 0.02, Math.PI / 2);
        mb.sign(k, q, x - th / 2 - o, y - h / 2, c, s, h - 0.02, -Math.PI / 2);
      }
      y -= h + 0.05;
    }
}
const RAIN = [0xff6fae, 0x5fd8f2, 0xffd84a, 0x8f7bff, 0x6ff0a8, 0xff8a4a];
/** Claw machine with toys behind glass, 0.8 m wide, back at z. */
function claw(mb, x, z, hex, r) {
  const y1 = 1.85,
    a = x - 0.39,
    b = x + 0.39,
    f = z + 0.8;
  Bx(mb, hex, M.PLAIN, a, 0, z, b, 0.78, f);
  Bx(mb, 0xf8f4ea, M.PLAIN, a + 0.08, 0.36, f, b - 0.08, 0.66, f + 0.1, 'xXyYZ');
  mb.use(0xfbe3ee, M.EMISSIVE, 90).box(a, 0.78, z, b, y1 - 0.25, z + 0.02, 'Z');
  Bx(mb, hex, M.EMISSIVE, a, y1 - 0.25, z, b, y1, f, 'xXyYZ');
  for (const X of [a, b - 0.05]) Bx(mb, 0xf4f4f0, M.PLAIN, X, 0.78, f - 0.05, X + 0.05, y1 - 0.25, f, 'xXzZ');
  for (const i of range(4))
    mb.use(r.pick([0xf6a8c4, 0xf2cf6a, 0x8fd6f0, 0xf8f4ea, 0xa9d88a, 0xc9a8e8]), M.PLAIN).sphere(
      a + 0.14 + (i % 3) * 0.25,
      0.86,
      z + (i < 3 ? 0.22 : 0.52),
      0.14,
      5,
      3,
    );
  mb.use(0xb9c4cc, M.PLAIN).box(x - 0.015, 1.25, z + 0.4, x + 0.015, y1 - 0.25, z + 0.43, 'xXzZ');
  mb.cbox(x, 1.17, z + 0.415, 0.2, 0.08, 0.2, 'xXyYzZ');
}
/** Small figures on glass shelves in a lit case, set into the wall. The wall around must be left open there. */
function showcase(mb, x0, y0, x1, y1, r, { d = 0.5, rows = 3, frame = 0xf4f4f0 } = {}) {
  mb.use(0xfdf3e2, M.EMISSIVE, 60);
  hollow(mb, x0, y0, -d, x1, y1, 0, 'xXyz');
  mb.use(WARM, M.EMISSIVE, 170).box(x0, y1, -d, x1, y1, 0, 'y');
  const h = (y1 - y0) / rows,
    n = clamp(Math.floor((x1 - x0) / 0.5), 1, 5),
    s = Math.min(1, h / 0.62);
  for (const j of range(rows)) {
    if (j) Bx(mb, 0xc9e4f0, M.PLAIN, x0, y0 + j * h - 0.03, -d, x1, y0 + j * h, -0.08, 'yYZ');
    for (const i of range(n)) {
      if (r.chance(0.12)) continue;
      const x = lerp(x0, x1, (i + 0.5) / n),
        y = y0 + j * h,
        c = r.pick([0x5b7fd0, 0xe5627a, 0xf2b33c, 0x3f9a8a, 0x7a5ac0, 0xf4f4f0]),
        z = -d / 2;
      if (r.chance(0.05)) {
        mb.push().translate(x, y, z);
        THINGS.robot(mb, 0.34 * s, c);
        mb.pop();
        continue;
      }
      Bx(mb, NAVY, M.PLAIN, x - 0.12, y, z - 0.1, x + 0.12, y + 0.03, z + 0.1);
      mb.use(r.pick(SKIN), M.PLAIN).cbox(x, y + 0.03, z, 0.07, 0.14 * s, 0.06, 'xXzZ');
      mb.use(c, M.PLAIN).cyl(x, y + 0.03 + 0.12 * s, z, 0.1, 0.17 * s, 5, { r1: 0.045, cap: false });
      mb.use(r.pick(HAIR), M.PLAIN).cyl(x, y + 0.27 * s, z - 0.01, 0.09 * s, 0.17 * s, 6, { r1: 0.06 * s });
      mb.use(r.pick(SKIN), M.PLAIN).cbox(x, y + 0.29 * s, z + 0.05 * s, 0.1 * s, 0.09 * s, 0.05, 'xXyYZ');
    }
  }
  mb.use(frame, M.PLAIN);
  for (const [a, b, c, e] of [
    [x0 - 0.06, y0 - 0.06, x1 + 0.06, y0],
    [x0 - 0.06, y1, x1 + 0.06, y1 + 0.06],
  ])
    mb.box(a, b, 0, c, e, 0.08, 'xXyYZ');
  for (const [a, e] of [
    [x0 - 0.06, x0],
    [x1, x1 + 0.06],
  ])
    mb.box(a, y0, 0, e, y1, 0.08, 'xXZ');
}
/** Wall with rectangular holes [x0, y0, x1, y1] (left to right, not overlapping in x). */
function pierced(mb, x0, y0, x1, y1, H) {
  let x = x0;
  for (const [a, b, c, d] of H) {
    Q(mb, x, y0, a, y1);
    Q(mb, a, y0, c, b);
    Q(mb, a, d, c, y1);
    x = c;
  }
  Q(mb, x, y0, x1, y1);
}
/** Half circles in a row under a line: lace trim. */
function lace(mb, x0, x1, y, z, hex, s = 0.36) {
  const n = Math.max(2, Math.round((x1 - x0) / s)),
    w = (x1 - x0) / n;
  for (const i of range(n)) {
    const c = x0 + (i + 0.5) * w;
    face(
      mb.use(hex, M.PLAIN),
      [
        [c - w * 0.48, y],
        ...range(4).map((j) => {
          const a = Math.PI + ((j + 0.5) / 4) * Math.PI;
          return [c + Math.cos(a) * w * 0.46, y + Math.sin(a) * w * 0.55];
        }),
        [c + w * 0.48, y],
      ],
      z,
    );
  }
}
const SA = (id, zh, style, spec, mk, build) =>
  A(
    id,
    zh,
    {
      zones: {
        COMMERCIAL: spec.wt ?? 1,
        MIXED: spec.wt ?? 1,
        OLDTOWN: 0.5 * (spec.wt ?? 1),
        RES_MID: 0.5 * (spec.wt ?? 1),
      },
      style,
      ...spec,
    },
    mk,
    build,
  );

// ------------------------------------------------------------------------------------------------ akiba 电气町
const media = SA(
  'media',
  '动漫专门店',
  'akiba',
  { w: [4.6, 15], d: [11, 26], floors: [5, 9], floorH: 3.3, int: [0.2, 1], wt: 1.2 },
  (b, rng) => {
    const P = plan(b, rng, { front: [0.7, 1.1], f0: [3.8, 4.4], mix: 'modern', ten: ['fun', 'study'] }),
      r = P.S('m'),
      L = L2(P.q),
      v = r.i(0, 3),
      H0 = P.f0 + 0.3;
    P.v = v;
    [P.c.wall, P.hot] = r.pick([
      [0xf6f4ee, 0xe5442f],
      [0xf2cf3c, 0x3f5fb0],
      [0xe5533f, 0xf8f4ea],
      [0x4f86d8, 0xf6d84a],
      [0xf3f1ec, 0x3fa8d8],
      [0xf0935a, 0xf8f4ea],
      [0xe6eef2, 0xe06aa0],
    ]);
    P.smHex = r.pick([0xe3e8ec, 0xf0ece2, mixHex(P.c.wall, 0xf4f1ea, 0.72)]);
    useStyle(P, 'full');
    P.trade = r.pick(['zakka', 'books', 'music', 'books']);
    P.pan = [];
    const col = v === 0 || (v === 3 && L < 6.5) ? Math.min(L * 0.58, 5.4) : L - 0.5,
      left = r.chance(0.5),
      a = left ? 0.25 : L - 0.25 - col,
      add = (i, m, who, x = a, w = col) =>
        P.pan.push({ i, m, x, y: H0 + i * P.fh, w, h: m * P.fh - 0.55, who, bg: r.pick(BACK)[0] });
    const who = () => r.pick(['girl', 'girl', 'boy', 'mecha', 'girl', 'cat']);
    let i = v === 2 ? 0 : r.i(0, 1);
    while (i < P.n) {
      const m = Math.min(P.n - i, v === 0 ? r.i(1, 2) : v === 1 ? r.i(1, 2) : v === 2 ? 3 : 2);
      if (v === 3 && L >= 6.5) {
        const h = L / 2 - 0.35;
        add(i, m, who(), 0.25, h);
        add(i, m, who(), L / 2 + 0.1, h);
      } else add(i, m, who());
      i += m + (v === 0 ? (r.chance(0.3) ? 1 : 0) : v === 1 ? 1 : r.i(1, 2));
    }
    P.free = (j) => {
      const p = P.pan.find((q) => j >= q.i && j < q.i + q.m);
      return !p
        ? [0.2, L - 0.2]
        : v === 0 || (p.w < L * 0.7 && v !== 3)
          ? left
            ? [a + col + 0.15, L - 0.15]
            : [0.15, a - 0.15]
          : null;
    };
    return P;
  },
  (mb, P, lod) => {
    const k = P.boxes[0],
      { f0: h, fh, n } = P,
      r = P.S('b'),
      hot = P.hot,
      lad = r.chance(0.7),
      side = r.chance(0.5);
    ground(mb, P, lod);
    sides(mb, P, k, lod);
    street(mb, P, k, lod, {
      hex: hot,
      trade: P.trade,
      awning: false,
      k: r.pick(['open', 'konbini', 'glass']),
      h: { hex: P.c.wall },
    });
    rear(mb, P, lod);
    openFront(mb, P, k, lod, P.free, { glass: [0xe6eef2, 0xf2e4b8] });
    frontOf(mb, k, (L) => {
      for (const [j, p] of P.pan.entries()) {
        const s = P.S('pan' + j),
          w = p.w,
          H = p.h,
          m = clamp(Math.round(w / (H * 0.78)), 1, 4);
        if (m > 1) {
          if (!lod) {
            for (const [a, b] of [
              [p.x - 0.1, p.x],
              [p.x + w, p.x + w + 0.1],
            ])
              Bx(mb, 0xe9ecee, M.PLAIN, a, p.y - 0.1, 0, b, p.y + H + 0.1, 0.22, 'xXyYZ');
            for (const y of [p.y - 0.1, p.y + H]) Bx(mb, 0xe9ecee, M.PLAIN, p.x, y, 0, p.x + w, y + 0.1, 0.22, 'yYZ');
          }
          gallery(mb, p.x, p.y, w, H, 0.12, s, lod, p.who, m);
        } else
          poster(
            mb,
            p.x,
            p.y,
            w,
            H,
            0,
            s,
            lod,
            p.who,
            s.chance(0.6) ? s.pick([80, 82, 85, 87, 1, 5, 15, 91]) : undefined,
          );
      }
      for (const i of range(n)) {
        const g = P.free(i, L);
        if (!g || g[1] - g[0] < 1.5 || r.chance(0.25)) continue;
        fasciaSign(
          mb,
          (g[0] + g[1]) / 2,
          h + i * fh + (i ? -0.16 : 0.18),
          0,
          Math.min(g[1] - g[0] - 0.1, 2.5),
          0.62,
          { slot: P.ten[i][0], d: 0.12 },
          null,
          lod,
        );
      }
      Bx(mb, hot, M.METAL_PANEL, 0.02, h - 0.06, 0, L - 0.02, h + 0.14, Math.min(0.9, P.F), 'xXyYZ');
      if (lad)
        plateTower(mb, side ? 0.2 : L - 0.2, h + 0.4, P.H + 0.4, 0.48, Math.min(0.85, P.F), P.S('pt'), lod, {
          mix: 'fun',
          rim: hot,
        });
    });
    top(mb, P, lod, k, {
      sign: L2(k) > 4.6 && r.chance(0.8),
      slots: [80, 82, 85, 87, 91, 7, 21],
      edge: r.pick(['plain', 'coping', 'curb']),
      density: 0.3,
    });
  },
);

const parts = SA(
  'parts',
  '电子零件街',
  'akiba',
  { w: [4, 14], d: [10, 24], floors: [1, 4], floorH: 3, int: [0, 0.75] },
  (b, rng) => {
    const P = plan(b, rng, {
        pal: 'old',
        front: [0.9, 1.5],
        f0: [3.3, 3.7],
        mix: 'modern',
        ten: ['fun', 'office'],
        alley: [0.3, 7],
      }),
      r = P.S('m'),
      k = P.boxes[0];
    P.c.wall = vary(r, r.pick([0xe6dfd0, 0xcfd8dc, 0xd9cbb4, 0xb9ccd0, 0xe9d9c3]));
    P.trade = P.trade2 = 'parts';
    P.wm = r.pick([M.CORRUGATED, M.TILE_SMALL, M.PLASTER, M.CORRUGATED]);
    useStyle(P, r.pick(['punch', 'band', 'asym']));
    P.bh = P.n ? Math.max(0.5, Math.min(r.f(0.7, 1.3), ...P.w.ops.map((o) => o[2] - 0.08))) : r.f(1.1, 1.7);
    P.bc = r.pick([0xf2cf3c, 0xe5533f, 0x3f6fc0, 0xf4f1ea, 0x3f9a78]);
    if (P.n < 2 && r.chance(0.6)) {
      gableOn(
        P,
        { ...k, z1: k.z1 - 0.3 },
        { axis: 'z', pitch: 0.16, mat: M.ROOF_METAL, hex: r.pick([0x9fb4c4, 0x6f9a94, 0xb5745c]), over: 0.04 },
      );
      k.top = false;
    }
    const L = L2(k),
      y = P.f0 - 0.05;
    return P;
  },
  (mb, P, lod) => {
    const k = P.boxes[0],
      { f0: h, fh, n, bh } = P,
      r = P.S('b'),
      stairs = n > 0 && L2(k) > 5.6;
    ground(mb, P, lod);
    sides(mb, P, k, lod);
    rear(mb, P, lod);
    upper(mb, P, k, lod, { mat: P.wm, sill: 0xd3dade });
    drawRoofs(mb, P, lod);
    frontOf(mb, k, (L) => {
      const hw = stairs ? 1.35 : 0;
      if (hw) hall(mb, P, 0, hw, h, lod, { kind: 'stair' });
      const N = clamp(Math.round((L - hw) / 2.6), 1, 4),
        w = (L - hw) / N;
      for (const i of range(N)) {
        const a = hw + i * w;
        if (lod) {
          mb.facade(a, 0, a + w, 0, 0, h, M.SHOPFRONT, w, h, P.c.base);
          continue;
        }
        stall(mb, a, a + w, h, P.S('st' + i), P);
      }
      const c = P.bc,
        y = h - 0.05,
        d = lod ? 0.3 : 0.26;
      Bx(mb, c, M.EMISSIVE, 0.06, y, 0, L - 0.06, y + bh, d, n ? 'xXyYZ' : 'xXyYZz');
      const m = clamp(Math.floor((L - 0.3) / (bh * 3.4)), 1, 4),
        s = Math.min((L - 0.3) / m - 0.12, (bh - 0.16) * 4);
      for (const i of range(m))
        mb.sign(
          'h',
          r.pick([21, 7, 78, 21, 68]),
          0.15 + ((L - 0.3) * (i + 0.5)) / m,
          y + bh / 2,
          d + (lod ? 0.1 : 0.03),
          s,
        );
      if (!n && !lod)
        for (const x of [0.4, L - 0.4])
          beam(mb.use(STEEL, M.PLAIN), [x, y + bh * 0.8, 0], [x, y + 0.2, -1.1], 0.06, 0.06);
      if (lod) return;
      if (n) signLadder(mb, L - 0.35, h + bh + 0.15, fh * 0.9, P.ten.slice(0, Math.max(1, n - 1)), 0, 0.6, lod);
      for (const i of range(n))
        if (r.chance(0.7)) acUnit(mb, lerp(0.8, L - 1.6, r.next()), h + i * fh + (i ? 0.12 : bh + 0.06), 0, {});
      if (P.flat && P.F > 1.1) {
        prop(mb, 'bicycle_parked', L - 0.6, 0, P.F - 0.35, 1.5, 1, r.i(1, 99));
        if (r.chance(0.5)) aboard(mb, L * 0.5, 0, P.F - 0.3, 28, 0.2, 0xf2cf3c);
      }
    });
    if (k.top !== false) top(mb, P, lod, k, { density: 0.5, sign: n > 1 && r.chance(0.5), slots: [7, 21, 91] });
  },
);
/** Open stall for electronic parts: drawers up the back wall, sloping trays, coils of cable and price tags. */
function stall(mb, x0, x1, h, r, P) {
  const yt = h - 0.5,
    a = x0 + 0.08,
    b = x1 - 0.08,
    D = 1.25,
    C = [0xe5522f, 0xf2cf3c, 0x5b8fd0, 0x57b87a, 0xf4f4f0, 0xef8a4a, 0x7a6ab0];
  Q(mb.use(P.c.base, M.PLASTER), x0, 0, a, yt);
  Q(mb, b, 0, x1, yt);
  Q(mb, x0, yt, x1, h);
  mb.use(0xe6e0d0, M.PLASTER);
  hollow(mb, a, 0, -D, b, yt, 0, 'xXYz');
  mb.use(0xbfc6ca, M.TILE_SMALL).box(a, 0, -D, b, 0.03, 0, 'YZ');
  mb.use(0xfff6dc, M.EMISSIVE, 190).box(a + 0.1, yt - 0.03, -0.5, b - 0.1, yt - 0.03, -0.36, 'y');
  const nx = Math.max(3, Math.round((b - a) / 0.32)),
    cw = (b - a - 0.1) / nx;
  Bx(mb, 0xb9c4cc, M.PLAIN, a + 0.03, 1.1, -D, b - 0.03, yt - 0.25, -D + 0.22, 'xXyYZ');
  const rows = clamp(Math.floor((yt - 1.45) / 0.24), 2, 5);
  const kd = r.i(0, 2);
  if (kd === 1)
    for (const j of range(Math.min(rows, 4)))
      for (const i of range(Math.floor(nx / 1.6))) {
        const X = a + 0.1 + i * cw * 1.6,
          y = 1.14 + j * 0.31,
          e = r.chance(0.5);
        if (y + 0.26 > yt - 0.25) continue;
        mb.use(r.pick([0xd9d2c0, 0x6f7f9c, 0xc98468, 0xe9ecee, 0x8fa8a4]), M.PLAIN).box(
          X,
          y,
          -D + 0.22,
          X + cw * 1.35,
          y + 0.25,
          -D + 0.42,
          'xXYZ',
        );
        if (e) mb.use(r.pick([0x7fe8f2, 0xa9f0c8, 0xf6e2a0]), M.EMISSIVE, 90);
        else mb.use(0x46547a, M.PLAIN);
        Q(mb, X + 0.04, y + 0.05, X + cw * 0.85, y + 0.2, -D + 0.445);
      }
  else if (kd === 2)
    for (const j of range(rows * 2))
      for (const i of range(nx)) {
        if (r.chance(0.7))
          mb.use(r.pick([0xff8ab8, 0x7fe8f2, 0xffe08a, 0xa9f0a8, 0xff9a6a, 0xf8f4ea]), M.EMISSIVE, 120).box(
            a + 0.12 + i * cw,
            1.16 + j * 0.12,
            -D + 0.22,
            a + 0.2 + i * cw,
            1.23 + j * 0.12,
            -D + 0.28,
            'xXYZ',
          );
      }
  else
    for (const j of range(rows))
      for (const i of range(nx))
        if (r.chance(0.9))
          Q(
            mb.use(r.pick(C), M.PLAIN),
            a + 0.05 + i * cw + 0.03,
            1.15 + j * 0.24,
            a + 0.05 + (i + 1) * cw - 0.01,
            1.33 + j * 0.24,
            -D + 0.245,
          );
  const F = Math.min(0.55, P.F - 0.35),
    dep = 0.62 + (P.flat ? F : 0),
    z0 = -0.62;
  Bx(mb, 0x8b99a8, M.METAL_PANEL, a + 0.05, 0.03, z0 + 0.1, b - 0.05, 0.62, z0 + dep - 0.06, 'xXZz');
  mb.use(0xe9e4d8, M.PLAIN);
  mb.quad([a, 0.62, z0 + dep], [b, 0.62, z0 + dep], [b, 0.95, z0], [a, 0.95, z0]);
  Bx(mb, 0xe9e4d8, M.PLAIN, a, 0.56, z0 + dep - 0.001, b, 0.62, z0 + dep, 'Z');
  mb.use(0x8b99a8, M.PLAIN);
  for (const [x, s] of [
    [a, 1],
    [b, 0],
  ]) {
    const p = [
      [x, 0.62, z0],
      [x, 0.62, z0 + dep],
      [x, 0.95, z0],
    ];
    s ? mb.tri(...p) : mb.tri(p[1], p[0], p[2]);
  }
  const m = Math.max(3, Math.round((b - a) / 0.36)),
    w = (b - a) / m;
  for (const j of range(3))
    for (const i of range(m)) {
      const t0 = (j + 0.12) / 3,
        t1 = (j + 0.88) / 3,
        y = (t) => 0.95 - 0.33 * t + 0.05,
        z = (t) => z0 + dep * t,
        X0 = a + (i + 0.08) * w,
        X1 = a + (i + 0.92) * w;
      mb.use(r.pick([...C, 0xb9c4cc, 0xd98b4a, 0x46547a]), M.PLAIN).quad(
        [X0, y(t1), z(t1)],
        [X1, y(t1), z(t1)],
        [X1, y(t0), z(t0)],
        [X0, y(t0), z(t0)],
      );
    }
  for (const i of range(clamp(Math.round((b - a) / 0.6), 2, 5))) {
    const x = lerp(a + 0.25, b - 0.25, i / Math.max(1, clamp(Math.round((b - a) / 0.6), 2, 5) - 1));
    if (r.chance(0.55)) {
      at(mb, x, yt - 0.42, -0.16, 0, () => {
        mb.push().rotateX(Math.PI / 2);
        mb.use(r.pick(C), M.PLAIN).cyl(0, 0, 0, 0.15, 0.09, 9, { capBottom: true });
        mb.pop();
      });
      mb.use(STEEL, M.PLAIN).box(x - 0.01, yt - 0.3, -0.12, x + 0.01, yt, -0.1, 'xXzZ');
    } else Q(mb.use(r.pick([0xf2cf3c, 0xf8f4ea, 0xe5522f]), M.PLAIN), x - 0.17, yt - 0.42, x + 0.17, yt - 0.06, -0.1);
  }
}

const maid = SA(
  'maid',
  '女仆咖啡楼',
  'akiba',
  { w: [4.2, 13], d: [11, 24], floors: [3, 8], floorH: 3.1, int: [0.15, 1] },
  (b, rng) => {
    const P = plan(b, rng, {
        pal: 'pastel',
        front: [0.7, 1.2],
        f0: [3.4, 4],
        mix: 'fun',
        ten: ['fun', 'food'],
        alley: [0.25, 7],
      }),
      r = P.S('m'),
      L = L2(P.q);
    [P.c.wall, P.pk] = r.pick([
      [0xfbdde6, 0xf08fb0],
      [0xf8f1e8, 0xf08fb0],
      [0xdff0ec, 0xf29bb8],
      [0xe6def4, 0xa98bd8],
      [0xfbeccd, 0xe5627a],
      [0xd8ecf6, 0x5b9fd8],
    ]);
    P.c.wall = vary(r, P.c.wall, 0.02);
    P.smHex = r.pick([P.c.wall, 0xf4f1ea]);
    useStyle(P, r.pick(['punch', 'tall', 'asym']));
    P.trade = r.pick(['ramen', 'sweets', 'cafe', 'zakka', 'music']);
    P.ph = Math.min(P.n, 2) * P.fh - 0.6;
    P.pw = Math.min(L * 0.42, P.ph * 0.78);
    P.pl = r.chance(0.5);
    P.pi = P.n > 3 ? r.i(1, P.n - 2) : 0;
    const x = P.q.x0 + (P.pl ? 0.3 : L - 0.3 - P.pw),
      y = P.f0 + P.pi * P.fh + 0.35;
    return P;
  },
  (mb, P, lod) => {
    const k = P.boxes[0],
      { f0: h, fh, n, H, pk } = P,
      r = P.S('b'),
      wh = 0xfffaf2,
      up = Math.min(n, 2);
    ground(mb, P, lod);
    sides(mb, P, k, lod);
    street(mb, P, k, lod, {
      kind: 'stair',
      hall: clamp(L2(k) * 0.34, 1.5, 2.3),
      h: { hex: pk, mat: M.PLASTER, accent: pk },
    });
    rear(mb, P, lod);
    openFront(
      mb,
      P,
      k,
      lod,
      (i, L) => (i >= P.pi && i < P.pi + up ? (P.pl ? [P.pw + 0.5, L - 0.2] : [0.2, L - P.pw - 0.5]) : [0.3, L - 0.3]),
      { glass: [0xfbe6c8, 0xf9dfe6, 0xe6eef2], sill: 0.8, step: 1.05 },
    );
    frontOf(mb, k, (L) => {
      const x = P.pl ? 0.3 : L - 0.3 - P.pw,
        y = h + P.pi * fh + 0.35,
        s = P.S('art'),
        fx = P.pl ? P.pw + 0.5 : 0.25,
        fw = L - P.pw - 0.75;
      poster(mb, x, y, P.pw, P.ph, 0, s, lod, 'girl', undefined);
      if (lod) return;
      for (const i of range(n + 1)) {
        const Y = h + i * fh,
          hide = i > P.pi && i < P.pi + up,
          a = hide ? fx : 0.04,
          w = hide ? fw : L - 0.08;
        if (w < 0.5) continue;
        Bx(mb, wh, M.PLASTER, a, Y - (i === n ? 0.2 : 0.08), 0, a + w, Y + (i === n ? 0 : 0.1), 0.12, 'xXyYZ');
        lace(mb, a + 0.04, a + w - 0.04, Y - (i === n ? 0.2 : 0.08), 0.1, i % 2 ? pk : wh, 0.34);
      }
      const hx = P.pl ? L - 0.55 : 0.55,
        hy = Math.min(H - 0.7, y + P.ph + 0.9);
      const hs = r.f(0.55, 0.8);
      if (hy > h + 0.8) {
        board(mb.use(pk, M.EMISSIVE, 60), heart(L / 2, hy, hs), 0.1, 0.34, { back: true });
        board(mb.use(wh, M.EMISSIVE, 60), heart(L / 2, hy, hs * 0.72), 0.34, 0.4);
        mb.use(pk, M.NEON);
        mb.tube(
          [...heart(L / 2, hy, hs * 1.12), heart(L / 2, hy, hs * 1.12)[0]].map(([a, c]) => [a, c, 0.3]),
          0.03,
          4,
        );
        if (hy > y + P.ph + 0.3) Bx(mb, STEEL, M.PLAIN, L / 2 - 0.05, hy, 0, L / 2 + 0.05, hy + 0.1, 0.1, 'xXyY');
        mb.sign('s', r.pick([7, 8, 14]), L / 2, hy + 0.08, 0.425, hs * 0.72, hs * 0.72);
      }
      signLadder(mb, hx, h + 0.4, fh, P.ten.slice(0, Math.min(n, 6)), 0.13, 0.66, lod, { rim: pk, mode: r.i(0, 2) });
      for (const i of range(3)) {
        const X = fx + (fw * (i + 0.5)) / 3;
        if (fw > 1.6 && r.chance(0.7))
          mb.use(r.pick([pk, 0xf2cf6a, 0x8fd6f0]), M.PLAIN).cbox(
            X,
            h + P.pi * fh + 0.62,
            0.08,
            0.24,
            0.16,
            0.16,
            'xXyYzZ',
          );
      }
      if (P.flat && P.F > 0.65)
        at(mb, r.f(0.5, L - 0.5), 0, P.F - 0.2, r.f(-0.25, 0.25), () => {
          Bx(mb, wh, M.PLAIN, -0.36, 0, -0.06, 0.36, 1.62, 0, 'xXYzZ');
          artwork(mb, -0.32, 0.1, 0.64, 1.46, 0.022, P.S('stand'), 0, 'girl');
        });
    });
    top(mb, P, lod, k, { density: 0.3, sign: r.chance(0.5), slots: [3, 22, 58, 34], hex: P.c.wall });
  },
);

const figure = SA(
  'figure',
  '模型手办馆',
  'akiba',
  { w: [5, 15], d: [11, 26], floors: [3, 7], floorH: 3.4, int: [0.3, 1] },
  (b, rng) => {
    const P = plan(b, rng, { pal: 'office', front: [0.8, 1.2], f0: [3.8, 4.4], mix: 'modern', ten: ['fun', 'study'] }),
      r = P.S('m');
    [P.c.wall, P.hot] = r.pick([
      [0x46587e, 0xf2b33c],
      [0xe9ecee, 0xe5442f],
      [0x5f7fb8, 0xf4f4f0],
      [0xd3dade, 0x3f6fc0],
      [0x6f5f98, 0x5fd8f2],
      [0xf4f1ea, 0xf0782f],
    ]);
    P.smHex = r.pick([0xe3e8ec, 0xf0ece2, mixHex(P.c.wall, 0xf4f1ea, 0.6)]);
    useStyle(P, 'full');
    P.c.frame = r.pick([0xf4f4f0, 0x55657e]);
    P.trade = 'zakka';
    P.wm = r.pick([M.METAL_PANEL, M.TILE_SMALL]);
    P.rb = r.pick(['roof', 'ledge', 'ledge']);
    return P;
  },
  (mb, P, lod) => {
    const k = P.boxes[0],
      { f0: h, fh, n, H, hot } = P,
      r = P.S('b'),
      L0 = L2(k),
      hw = L0 > 5.4 ? 1.7 : 0;
    ground(mb, P, lod);
    sides(mb, P, k, lod);
    rear(mb, P, lod);
    frontOf(mb, k, (L) => {
      const w0 = L - hw,
        dw = 1.5,
        sx = r.chance(0.5) ? 0 : 1;
      if (hw) hall(mb, P, w0, L, h, lod, { kind: 'lift', hex: P.c.wall, mat: P.wm, accent: hot });
      if (lod) {
        mb.facade(0, 0, w0, 0, 0, h, M.STORE_GLASS, 2, h, P.c.base);
      } else {
        const top0 = Math.min(3, h - 0.8),
          da = sx ? w0 - dw - 0.2 : 0.2,
          sa = sx ? 0.25 : dw + 0.45,
          sb = sx ? w0 - dw - 0.45 : w0 - 0.25,
          m = Math.max(1, Math.round((sb - sa) / 2.4)),
          holes = range(m).map((i) => [lerp(sa, sb, i / m) + 0.06, 0.55, lerp(sa, sb, (i + 1) / m) - 0.06, top0 - 0.1]);
        const dh = [da, 0, da + dw, 2.35];
        mb.use(hot, P.wm);
        pierced(mb, 0, 0, w0, h, sx ? [...holes, dh] : [dh, ...holes]);
        holes.forEach((q, i) => showcase(mb, ...q, P.S('sc' + i), { rows: 3 }));
        mb.use(0xe9ecee, M.PLASTER);
        hollow(mb, da, 0, -0.4, da + dw, 2.35, 0, 'xXYz');
        sash(mb, da, 0, da + dw, 2.35, -0.36, { t: 0.08, rec: 0.03, nx: 2, hex: 0xc3ccd4, glass: 'store' });
        if (h - top0 > 0.75)
          fasciaSign(
            mb,
            w0 / 2,
            top0 + 0.1,
            0,
            Math.min(w0 - 0.3, 3.4),
            Math.min(0.85, h - top0 - 0.2),
            { slot: r.pick([87, 5, 15, 85]), d: 0.16 },
            null,
            lod,
          );
      }
      const c = P.S('cap'),
        y = h - 0.02,
        dep = Math.min(1.15, P.F + 0.3);
      Bx(mb, P.c.wall, M.METAL_PANEL, 0.03, y, 0, L - 0.03, y + 0.24, dep, 'xXyYZ');
      const s = Math.min(L * 0.42, fh * 1.05, (P.F + 0.55) / 0.53),
        left = c.chance(0.5),
        X = left ? s * 0.52 + 0.15 : L - s * 0.52 - 0.15,
        hero = P.rb === 'ledge';
      if (hero)
        thing(
          mb,
          'robot',
          X,
          y + 0.24,
          P.F + 0.55 - s * 0.36,
          s,
          lod,
          c.pick([0x5b8fd0, 0xe5627a, 0xf4f4f0, 0x57a88a, 0xf0935a]),
        );
      if (!lod)
        for (const i of range(3))
          Bx(
            mb,
            WARM,
            M.EMISSIVE,
            0.4 + (i * (L - 0.8)) / 3,
            y - 0.02,
            0.4,
            0.4 + ((i + 0.55) * (L - 0.8)) / 3,
            y,
            0.5,
            'xXyzZ',
          );
    });
    openFront(mb, P, k, lod, (i, L) => [0.15, L - 0.15], {
      mat: P.wm,
      sill: 0.35,
      glass: [0xf6ecd2, 0xe6eef2, 0xe6eef2],
    });
    frontOf(mb, k, (L) => {
      const s = P.S('w'),
        bx = 0.2,
        w = L - 0.4;
      for (const i of range(n)) {
        const y = h + i * fh;
        if (i === n - 1) continue;
        Bx(
          mb,
          i % 2 ? hot : mixHex(hot, 0xffffff, 0.55),
          M.METAL_PANEL,
          0.04,
          y + fh - 0.34,
          0,
          L - 0.04,
          y + fh + 0.12,
          lod ? 0.2 : 0.16,
          'xXyYZ',
        );
        if (!lod && w > 2)
          mb.sign(
            'h',
            s.pick([5, 15, 85, 82, 91, 87]),
            bx + 0.1 + (w - 1.7) * s.next() + 0.75,
            y + fh - 0.11,
            0.185,
            1.5,
            0.36,
          );
        if (!lod && i > (P.rb === 'ledge' ? 0 : -1) && s.chance(0.55))
          poster(
            mb,
            lerp(0.3, L - 1.9, s.next()),
            y + 0.42,
            1.5,
            2.1,
            0,
            P.S('po' + i),
            0,
            s.pick(['mecha', 'girl', 'boy', 'mecha']),
          );
      }
      Bx(mb, hot, M.EMISSIVE, 0.04, H - 0.75, 0, L - 0.04, H + 0.02, lod ? 0.25 : 0.2, 'xXyYZ');
      mb.sign('h', s.pick([5, 15, 87, 91]), L / 2, H - 0.365, lod ? 0.35 : 0.23, Math.min(L - 0.4, 2.8), 0.68);
      plateTower(
        mb,
        s.chance(0.5) ? 0.2 : L - 0.2,
        h + (P.rb === 'ledge' ? fh : 0.6),
        H - 0.9,
        0.17,
        Math.min(0.8, P.F),
        P.S('pt'),
        lod,
        { mix: 'fun', rim: P.c.wall },
      );
    });
    const av = [];
    if (P.rb === 'roof') {
      const s = Math.min(L0 * 0.6, 3.6);
      av.push({ x0: k.x0, x1: k.x1, z0: k.z1 - s * 0.6 - 0.8, z1: k.z1 });
      if (lod < 2)
        Bx(
          mb,
          P.c.wall,
          M.METAL_PANEL,
          (k.x0 + k.x1) / 2 - s * 0.5,
          H,
          k.z1 - 0.4 - s * 0.5,
          (k.x0 + k.x1) / 2 + s * 0.5,
          H + 1,
          k.z1 - 0.4,
        );
      thing(
        mb,
        'robot',
        (k.x0 + k.x1) / 2,
        H + 1,
        k.z1 - 0.4 - s * 0.26,
        s,
        lod,
        r.pick([0x5b8fd0, 0xe5627a, 0xf4f4f0]),
      );
    }
    top(mb, P, lod, k, { avoid: av, sign: false, edge: 'curb', density: 0.35 });
  },
);

const arcade = SA(
  'arcade',
  '游戏中心',
  'akiba',
  { w: [5, 16], d: [11, 26], floors: [3, 7], floorH: 3.6, int: [0.25, 1] },
  (b, rng) => {
    const P = plan(b, rng, { front: [0.8, 1.2], f0: [4, 4.6], mix: 'fun', ten: ['fun'] }),
      r = P.S('m'),
      L = L2(P.q);
    [P.c.wall, P.a1, P.a2] = r.pick([
      [0xe5442f, 0xf8f4ea, 0xf6d84a],
      [0x3f6fd0, 0xf6d84a, 0xf8f4ea],
      [0x7f63c8, 0x5fd8f2, 0xff8ab8],
      [0xf4f1ea, 0xe5442f, 0x3f6fd0],
      [0xf2b33c, 0xe5442f, 0xf8f4ea],
      [0x3fa8b8, 0xf8f4ea, 0xff6fae],
    ]);
    P.smHex = r.pick([0xe3e8ec, 0xf0ece2, mixHex(P.c.wall, 0xf4f1ea, 0.7)]);
    P.v = r.i(0, 2);
    useStyle(P, 'band');
    P.fac = FAR.PLAIN;
    P.lit = range(P.n).map((i) => (P.v === 1 ? i % 2 === 0 : i % 3 === 0));
    return P;
  },
  (mb, P, lod) => {
    const k = P.boxes[0],
      { f0: h, fh, n, H, a1, a2, v } = P,
      r = P.S('b');
    ground(mb, P, lod);
    sides(mb, P, k, lod);
    rear(mb, P, lod);
    frontOf(mb, k, (L) => {
      const s = P.S('g'),
        yt = h - 0.95,
        D = 2.6;
      if (lod) mb.facade(0, 0, L, 0, 0, h, M.STORE_GLASS, 3, h, P.c.wall);
      else {
        mb.use(P.c.wall, M.METAL_PANEL);
        Q(mb, 0, 0, 0.3, yt);
        Q(mb, L - 0.3, 0, L, yt);
        Q(mb, 0, yt, L, h);
        mb.use(0xf6e8f0, M.EMISSIVE, 50);
        hollow(mb, 0.3, 0, -D, L - 0.3, yt, 0, 'xXz');
        mb.use(0xe9e6f2, M.EMISSIVE, 70).box(0.3, yt, -D, L - 0.3, yt, 0, 'y');
        mb.use(0xb9b4cc, M.TILE_SMALL).box(0.3, 0, -D, L - 0.3, 0.03, 0, 'YZ');
        const m = Math.floor((L - 0.9) / 0.92),
          gap = s.i(0, Math.max(0, m - 2));
        for (const i of range(m))
          if (i !== gap && i !== gap + 1)
            claw(
              mb,
              0.86 + i * 0.92,
              -1.15 + (P.flat ? 0.2 : 0),
              s.pick([0xf08fb0, 0x5fc8e8, 0xf2cf3c, 0xa98bd8, 0xf4f4f0]),
              s,
            );
        for (const i of range(3))
          mb.use(WARM, M.EMISSIVE, 200).box(
            0.6 + (i * (L - 1.2)) / 3,
            yt - 0.04,
            -1.6,
            0.6 + ((i + 0.7) * (L - 1.2)) / 3,
            yt - 0.04,
            -1.45,
            'y',
          );
        poster(mb, 0.55, 0.9, Math.min(1.5, L * 0.2), 2, -D, s, 0, 'girl');
      }
      Bx(mb, a1, M.EMISSIVE, 0.03, yt + 0.08, 0, L - 0.03, h - 0.06, 0.24, 'xXyYZ');
      mb.sign(
        'h',
        s.pick([82, 91, 85, 80]),
        L / 2,
        (yt + h) / 2 + 0.01,
        lod ? 0.35 : 0.27,
        Math.min(L - 0.5, 3),
        Math.min(0.74, (L - 0.5) / 4),
      );
      if (!lod) bulbs(mb, 0.16, yt + 0.16, L - 0.16, h - 0.14, 0.24);
    });
    openFront(mb, P, k, lod, (i, L) => (P.lit[i] ? [0.3, L - 0.3] : null), {
      mat: M.METAL_PANEL,
      glass: [0xe9d8f6, 0xf6ecd2],
      sill: 0.5,
      step: 1.3,
    });
    frontOf(mb, k, (L) => {
      const s = P.S('px'),
        blank = range(n).filter((i) => !P.lit[i]),
        runs = [];
      for (const i of blank) {
        const q = runs[runs.length - 1];
        if (q && q[1] === i && i - q[0] < 2) q[1]++;
        else runs.push([i, i + 1]);
      }
      if (v !== 2)
        for (const i of range(L > 7 ? 5 : 3)) {
          const N = L > 7 ? 5 : 3,
            c = L / N;
          if (i % 2)
            for (const [a, b] of runs)
              Q(
                mb.use(mixHex(a1, P.c.wall, 0.25), M.METAL_PANEL),
                i * c,
                h + a * fh + 0.02,
                (i + 1) * c,
                h + b * fh - 0.02,
                lod ? 0.1 : 0.04,
              );
        }
      for (const [j, [a, b]] of runs.entries()) {
        const y0 = h + a * fh,
          Hh = (b - a) * fh;
        if (Hh < 3) continue;
        if (j % 2) {
          const w = Math.min(L - 0.8, Hh * 2.2),
            hh = Hh - 0.7;
          gallery(mb, (L - w) / 2, y0 + 0.35, w, hh, 0.12, P.S('ga' + j), lod, ['girl', 'mecha', 'cat', 'boy']);
          if (!lod)
            neonOutline(
              mb,
              [
                [(L - w) / 2 - 0.12, y0 + 0.2, 0.09],
                [(L + w) / 2 + 0.12, y0 + 0.2, 0.09],
                [(L + w) / 2 + 0.12, y0 + Hh - 0.2, 0.09],
                [(L - w) / 2 - 0.12, y0 + Hh - 0.2, 0.09],
              ],
              { hex: RAIN[s.i(0, 5)], closed: true },
              lod,
            );
          continue;
        }
        const w = Math.min(L * 0.62, Hh * 1.1, 6),
          hh = (w / 11) * 8;
        if (v === 2 && !lod) {
          const m = 4;
          for (const j of range(m))
            for (const e of [0, 1]) {
              const q = Math.min(w, hh) * 0.62 + j * 0.24;
              neonOutline(
                mb,
                [
                  [L / 2 - Math.min(q, L / 2 - 0.15), y0 + Hh * (e ? 0.93 - j * 0.02 : 0.07 + j * 0.02), 0.1],
                  [L / 2 + Math.min(q, L / 2 - 0.15), y0 + Hh * (e ? 0.93 - j * 0.02 : 0.07 + j * 0.02), 0.1],
                ],
                { hex: RAIN[(j + e) % 6] },
                lod,
              );
            }
        }
        pixels(
          mb,
          L / 2 - w / 2,
          y0 + (Hh - hh) / 2 + 0.1,
          w,
          lod ? 0.25 : 0.12,
          s,
          [a2, a1 === 0xf8f4ea ? 0x5fd8f2 : a1],
          lod,
        );
        if (!lod && Hh > 6 && L > 6)
          for (const e of [0.12, 0.88]) pixels(mb, L * e - 0.55, y0 + Hh - 1.3, 1.1, 0.12, s, [RAIN[s.i(0, 5)]], lod);
      }
      if (!lod)
        for (const x of [0.12, L - 0.12])
          neonOutline(
            mb,
            [
              [x, h + 0.25, 0.12],
              [x, H - 0.2, 0.12],
            ],
            { hex: a2 === 0xf8f4ea ? 0x5fd8f2 : a2, r: 0.045 },
            lod,
          );
      mb.bladeSign(
        'v',
        s.pick([5, 24, 18, 15]),
        s.chance(0.5) ? 0.36 : L - 0.36,
        Math.min(h + 3.2, H - 2.6),
        0.75,
        1.1,
        4.4,
        0.3,
      );
    });
    top(mb, P, lod, k, { sign: L2(k) > 4.6, slots: [82, 91, 80], edge: 'plain', density: 0.3 });
  },
);

// ------------------------------------------------------------------------------------------------ kabuki 歌门
/** Doors along a corridor: [number, length used]. The kit needs 1.95 to 2.6 or more than 2.9 m for each. */
const flatsOn = (W) => {
  const n = Math.max(1, Math.ceil(W / 2.6));
  if (W / n >= 1.95) return W / n > 2.6 ? [n, n * 2.6] : [n, W];
  const m = n - 1;
  return W / m > 2.9 ? [m, W] : [m, m * 2.6];
};
const bars = SA(
  'bars',
  '酒吧杂居楼',
  'kabuki',
  { w: [4, 13], d: [11, 24], floors: [4, 9], floorH: 3, int: [0.1, 1], wt: 1.3 },
  (b, rng) => {
    const P = plan(b, rng, {
        pal: 'shop',
        front: [0.7, 1.1],
        f0: [3.3, 3.9],
        mix: 'fun',
        ten: ['night', 'night', 'fun', 'food'],
        alley: [0.35, 6.6],
      }),
      r = P.S('m');
    P.c.wall = vary(
      r,
      r.pick([0xb98f7c, 0xd9c2a8, 0x8f7f98, 0x6f7f9c, 0xe3dccf, 0xa86f6a, 0xc9a08a, 0x7f9aa0, 0xe9d2c0]),
    );
    P.smHex = r.pick([P.c.wall, 0xd3ccc0, 0xc3ccd2]);
    P.wm = r.pick([M.TILE_SMALL, M.TILE_SMALL, M.BRICK, M.PLASTER]);
    P.v = r.i(0, 2);
    useStyle(P, P.v === 1 ? 'tall' : 'asym');
    if (P.v === 2) {
      P.fm = M.GALLERY;
      P.bay = 2.8;
      P.fac = FAR.BALCONY;
    }
    P.nc = r.pick(RAIN);
    P.dl = r.chance(0.5);
    return P;
  },
  (mb, P, lod) => {
    const k = P.boxes[0],
      { q, f0: h, fh, n, H, v, nc, dl } = P,
      r = P.S('b'),
      L0 = L2(q),
      dw = Math.min(1.9, L0 * 0.36);
    ground(mb, P, lod);
    street(mb, P, k, lod, { hall: clamp(L0 * 0.36, 1.35, 2.6), kind: 'lift' });
    rear(mb, P, lod);
    mural(mb, P, k, lod, h);
    if (v === 2) {
      const dep = 1.3,
        u = { ...q, z1: q.z1 - dep, y0: h, y1: H };
      sides(mb, P, { ...k, y1: h }, lod);
      sides(mb, P, u, lod);
      mb.use(P.c.flat, M.ROOF_FLAT).box(q.x0, h, u.z1, q.x1, h, q.z1, 'Y');
      mb.use(0xdfe3e4, M.CONCRETE).box(q.x0, H, u.z1, q.x1, H, q.z1, 'y');
      if (lod) skin(mb, u, 'f', h, H, M.GALLERY, P.c.wall, 2.8, fh); // open corridors, one bar behind every door
      frontOf(mb, u, (L) => {
        if (!lod) Q(mb.use(P.c.wall, P.wm), 0, h, L, H);
        const [gn, gw] = flatsOn(L - 0.26);
        galleryCorridor(
          mb,
          (L - gw) / 2,
          (L + gw) / 2,
          0,
          h + 0.02,
          n,
          fh,
          { depth: dep - 0.16, units: gn, rail: r.pick(['bars', 'wall', 'panel']), hex: undefined, fine: 5 },
          r,
          lod,
        );
        if (lod) return;
        for (const i of range(n)) {
          const m = clamp(Math.floor((L - dw - 0.4) / 1.05), 1, 6),
            y = h + (i + 1) * fh - 0.98,
            a = dl ? dw + 0.35 : 0.2;
          for (const j of range(m))
            if (r.chance(0.75)) {
              const t = r.pick(TEN.night),
                X = a + (j + 0.5) * ((L - dw - 0.55) / m);
              Bx(mb, 0xf4f1ea, M.PLAIN, X - 0.4, y, dep - 0.3, X + 0.4, y + 0.56, dep - 0.14, 'xXyzZ');
              mb.sign(
                j % 2 ? 's' : 'h',
                j % 2 ? t[2] : t[0],
                X,
                y + 0.28,
                dep - 0.116,
                j % 2 ? 0.5 : 0.76,
                j % 2 ? 0.5 : 0.24,
              );
            }
        }
      });
    } else {
      sides(mb, P, k, lod);
      openFront(mb, P, k, lod, (i, L) => (v === 1 && i % 2 ? null : dl ? [dw + 0.4, L - 0.3] : [0.3, L - dw - 0.4]), {
        mat: P.wm,
        glass: [0xe6eef2, 0xf6e2b0, 0xe8c8e0],
        sill: 1,
        step: 0.95,
      });
    }
    frontOf(mb, k, (L) => {
      const a = dl ? 0.16 : L - dw - 0.16;
      directory(mb, a, a + dw, h + 0.45, H - 0.5, 0, P.S('dir2'), lod, dw > 1.5 && r.chance(0.5) ? 2 : 1);
      if (lod) {
        plateTower(mb, dl ? L - 0.2 : 0.2, h + 0.4, H + 0.3, 0, Math.min(0.95, P.F + 0.1), P.S('pt'), lod);
        return;
      }
      neonOutline(
        mb,
        [
          [a - 0.07, h + 0.4, 0.09],
          [a - 0.07, H - 0.42, 0.09],
          [a + dw + 0.07, H - 0.42, 0.09],
          [a + dw + 0.07, h + 0.4, 0.09],
        ],
        { hex: nc },
        lod,
      );
      plateTower(mb, dl ? L - 0.2 : 0.2, h + 0.4, H + 0.3, 0, Math.min(0.95, P.F + 0.1), P.S('pt'), lod, {
        rim: r.pick([0xe9ecee, 0x46547a, nc]),
      });
      if (n > 5)
        plateTower(
          mb,
          dl ? dw + 0.42 : L - dw - 0.42,
          h + 0.5,
          Math.min(H - 0.5, h + fh * 4),
          v === 2 ? 0.02 : 0,
          Math.min(0.62, P.F),
          P.S('pt2'),
          lod,
          { kinds: 'sh', rim: 0xf4f1ea },
        );
      if (v === 1)
        for (const i of range(n))
          if (i % 2) {
            const b0 = dl ? dw + 0.8 : 0.25,
              b1 = dl ? L - 0.45 : L - dw - 0.8,
              w = Math.min(b1 - b0, 3.2);
            if (w > 1.2) {
              const y = h + i * fh + 0.75,
                c = (b0 + b1) / 2;
              fasciaSign(mb, c, y + 0.25, 0, w, w / 4 + 0.06, { slot: P.ten[i][0] }, null, lod);
              bulbs(mb, c - w / 2 - 0.12, y + 0.12, c + w / 2 + 0.12, y + 0.44 + w / 4, 0, 0xffe9a8, 0.36);
            }
          }
    });
    top(mb, P, lod, k, { sign: r.chance(0.45), slots: [80, 84, 86, 92, 59, 95], density: 0.45 });
  },
);

const alley = SA(
  'alley',
  '黄金街小酒馆',
  'kabuki',
  { w: [4, 14], d: [10, 22], floors: [2, 3], floorH: 2.6, int: [0, 0.8], wt: 1.1 },
  (b, rng) => {
    const P = plan(b, rng, { front: [0.6, 1.1], back: [0.8, 2], f0: [2.9, 2.9], mix: 'fun' }),
      r = P.S('m');
    return rowOf(P, r, { w: [2.3, 3.3], pal: r.pick(['old', 'poor', 'shop']), gable: 0.4, bar: true });
  },
  (mb, P, lod) => {
    const r = P.S('b');
    ground(mb, P, lod, P.unit);
    P.unit.forEach((u, i) => mini(mb, P, u, lod, i));
    drawRoofs(mb, P, lod);
    if (lod) return;
    for (const u of P.unit)
      onSide(mb, u, 'b', (L) => {
        acUnit(mb, L * 0.5, 0, 0.02, { foot: true });
        ductRiser(mb, L * 0.18, 0, 1.6, u.h + u.n * u.fh + 0.2, { w: 0.3, d: 0.26 }, lod);
        pipeRun(mb, L - 0.22, 0.05, u.h, 0, { shoe: true });
      });
    if (P.flat && P.F > 0.8 && r.chance(0.5)) prop(mb, 'bicycle_parked', r.f(-1, 1), 0, P.Z - 0.32, 1.5, 1, r.i(1, 99));
  },
);

const show = SA(
  'show',
  '霓虹秀场',
  'kabuki',
  { w: [5.6, 16], d: [12, 26], floors: [3, 5], floorH: 3.5, int: [0.3, 1], wt: 0.8 },
  (b, rng) => {
    const P = plan(b, rng, { front: [0.9, 1.4], f0: [4.4, 5], mix: 'fun', ten: ['fun', 'night'] }),
      r = P.S('m'),
      L = L2(P.q);
    [P.c.wall, P.a1] = r.pick([
      [0x7d6cb0, 0xff6fae],
      [0xc2586e, 0xffd84a],
      [0x5f7cba, 0x5fd8f2],
      [0x9a6aa8, 0xffd84a],
      [0xdcb95e, 0xe5442f],
      [0x55a0a8, 0xff8ab8],
      [0xf0e6da, 0xe5442f],
    ]);
    P.smHex = r.pick([0xd9d2c8, 0xc3ccd2, mixHex(P.c.wall, 0xf0ece2, 0.65)]);
    useStyle(P, 'punch');
    P.fm = P.wm ?? M.PLASTER;
    P.fac = FAR.PLAIN;
    P.v = r.i(0, 2);
    P.crest = r.i(0, 3);
    P.ce = r.f(1.4, 2.4);
    P.scr = r.chance(0.65);
    P.sc = [L * 0.14, P.f0 + 1.0, L * 0.72, Math.min((L * 0.72) / 1.6, P.n * P.fh - 2)];
    return P;
  },
  (mb, P, lod) => {
    const k = P.boxes[0],
      { f0: h, n, H, a1 } = P,
      r = P.S('b');
    ground(mb, P, lod);
    sides(mb, P, k, lod);
    rear(mb, P, lod);
    frontOf(mb, k, (L) => {
      const s = P.S('arch'),
        R = Math.min(L * 0.36, 2.6),
        cy = Math.min(h - 1.2, 2.35),
        ky = Math.min(1, (h + 0.6 - cy) / (R + 0.42)),
        arc = (q, m = 14) => [
          [L / 2 + q, 0],
          ...range(m + 1).map((i) => {
            const a = (i / m) * Math.PI;
            return [L / 2 + Math.cos(a) * q, cy + Math.sin(a) * q * ky];
          }),
          [L / 2 - q, 0],
        ];
      Q(mb.use(P.c.wall, M.METAL_PANEL), 0, h, L, H);
      if (lod) {
        Q(mb, 0, 0, L, h);
        if (P.v !== 2) face(mb.use(a1, M.EMISSIVE, 90), arc(R + 0.35, 6), 0.14);
        else
          mb.use(a1, M.EMISSIVE, 90).box(
            0.25,
            Math.min(2.6, cy) + 0.12,
            0,
            L - 0.25,
            h + 0.3,
            Math.min(1, P.F),
            'xXyYZ',
          );
        face(mb.use(0x46547a, M.PLAIN), arc(R * 0.72, 6), 0.26);
      } else {
        const D = 1.5,
          iw = R * 0.72,
          t = Math.min(2.6, cy);
        mb.use(P.c.wall, M.METAL_PANEL);
        pierced(mb, 0, 0, L, h, [[L / 2 - iw, 0, L / 2 + iw, t]]);
        mb.use(0xf6d8ea, M.EMISSIVE, 90);
        hollow(mb, L / 2 - iw, 0, -D, L / 2 + iw, t, 0, 'xXz');
        mb.use(0xfff0cc, M.EMISSIVE, 160).box(L / 2 - iw, t, -D, L / 2 + iw, t, 0, 'y');
        mb.use(0xc8506a, M.PLAIN).box(L / 2 - iw, 0, -D, L / 2 + iw, 0.06, 0, 'YZ');
        for (const e of [-1, 1]) door(mb, L / 2 + e * 0.52, 0.06, -D, 0.98, 2.15, { kind: 'panel', hex: 0xd8a24a });
        noren(mb, L / 2 - iw + 0.12, L / 2 + iw - 0.12, t - 0.08, -0.35, { hex: 0xc23f50, h: 0.45, n: 8 });
        if (P.v === 1) {
          const m = 15,
            y0 = t + 0.05,
            q = Math.min(R + 0.3, h + 0.55 - y0);
          for (const i of range(m)) {
            const p = Math.PI / m,
              u = [L / 2, y0],
              c = (z) => [L / 2 + Math.cos(z) * (R + 0.3), y0 + Math.sin(z) * q];
            face(mb.use(i % 2 ? 0xfff0b8 : RAIN[(i >> 1) % 6], M.EMISSIVE, 70), [u, c(i * p), c((i + 1) * p)], 0.1);
            if (i)
              neonOutline(
                mb,
                [
                  [u[0], u[1] + 0.12, 0.16],
                  [...c(i * p), 0.16],
                ],
                { hex: 0xffd84a, r: 0.025 },
                lod,
              );
          }
          neonOutline(
            mb,
            range(m + 1).map((i) => [
              L / 2 + Math.cos((i * Math.PI) / m) * (R + 0.36),
              y0 + Math.sin((i * Math.PI) / m) * (q + 0.05),
              0.17,
            ]),
            { hex: a1, r: 0.06 },
            lod,
          );
          board(mb.use(0xd8453a, M.EMISSIVE, 60), oval(L / 2, y0 + 0.2, 1, 0.42, 16), 0.14, 0.34);
          mb.sign('h', s.pick([84, 92, 80]), L / 2, y0 + 0.2, 0.37, 1.5, 0.375);
        } else if (P.v === 2) {
          const y0 = t + 0.12,
            y1 = h + 0.3,
            a = 0.25,
            b = L - 0.25,
            d = Math.min(1, P.F);
          mb.use(a1, M.EMISSIVE, 50).box(a, y0, 0, b, y1, d, 'xXyYZ');
          mb.sign(
            'h',
            s.pick([84, 80, 92, 94]),
            L / 2,
            (y0 + y1) / 2,
            d + 0.03,
            Math.min(b - a - 0.7, (y1 - y0 - 0.5) * 4),
          );
          bulbs(mb, a + 0.13, y0 + 0.13, b - 0.13, y1 - 0.13, d, 0xffe9a8, 0.3);
          for (const e of [-1, 1]) {
            const x = L / 2 + e * (iw + 0.22);
            for (const j of range(4))
              mb.use(RAIN[(j + (e > 0 ? 2 : 0)) % 6], M.EMISSIVE, 90).cyl(x, (j * y0) / 4, 0.24, 0.17, y0 / 4, 9, {
                cap: false,
              });
          }
        }
        const ring = P.v ? [] : [R + 0.42, R + 0.26, R + 0.1, R - 0.06, R - 0.22].filter((q) => q < L / 2 - 0.12);
        ring.forEach((q, i) => {
          const o = arc(q, 16),
            p = arc(q - 0.14, 16);
          mb.use(mixHex(RAIN[(i + s.i(0, 1)) % 6], 0xffffff, 0.15), M.PLAIN);
          for (const j of range(o.length - 1))
            mb.quad(
              [...p[j + 1], 0.1 + i * 0.05],
              [...p[j], 0.1 + i * 0.05],
              [...o[j], 0.1 + i * 0.05],
              [...o[j + 1], 0.1 + i * 0.05],
            );
          neonOutline(
            mb,
            o.map(([x, y]) => [x, y, 0.17 + i * 0.05]),
            { hex: RAIN[i % 6], r: 0.045 },
            lod,
          );
        });
        if (P.flat && P.F > 0.85)
          for (const e of [-1, 1]) {
            const x = L / 2 + e * (L / 2 - 0.62),
              id = s.pick(['robot', 'octopus', 'robot']);
            if (L / 2 - 1.15 < iw + 0.1) continue;
            Bx(mb, 0xd8a24a, M.PLAIN, x - 0.5, 0, 0, x + 0.5, 0.42, 0.95, 'xXYZ');
            thing(mb, id, x, 0.42, 0.52, 1.15, lod, s.pick([0x5b8fd0, 0xe5627a, 0xf2b33c]));
          }
      }
      const [x, y, w, H2] = P.sc;
      if (H2 > 1.2) {
        if (P.scr) {
          Bx(mb, 0x55657e, M.PLAIN, x - 0.12, y - 0.12, 0, x + w + 0.12, y + H2 + 0.12, 0.2, 'xXyYZ');
          mb.use(0xffffff, M.SCREEN).quad(
            [x, y, lod ? 0.32 : 0.23],
            [x + w, y, lod ? 0.32 : 0.23],
            [x + w, y + H2, lod ? 0.32 : 0.23],
            [x, y + H2, lod ? 0.32 : 0.23],
            [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 1],
            ],
          );
        } else gallery(mb, x, y, w, H2, 0.12, P.S('gal'), lod, ['girl', 'mecha', 'boy', 'cat']);
        if (!lod) bulbs(mb, x - 0.26, y - 0.26, x + w + 0.26, y + H2 + 0.26, 0);
      }
      const Y1 = y + H2 + 0.5;
      if (!lod) {
        for (const i of range(4))
          for (const e of [0, 1])
            neonOutline(
              mb,
              [
                [e ? L - 0.12 - i * 0.12 : 0.12 + i * 0.12, h + 0.7, 0.08],
                [e ? L - 0.12 - i * 0.12 : 0.12 + i * 0.12, H - 0.15 - i * 0.12, 0.08],
              ],
              { hex: RAIN[(i + 2) % 6], r: 0.03 },
              lod,
            );
        if (H - Y1 > 1) {
          const w2 = Math.min(L * 0.7, (H - Y1 - 0.3) * 4, 5);
          fasciaSign(mb, L / 2, Y1 + 0.1, 0, w2, w2 / 4 + 0.05, { slot: s.pick([84, 92, 94, 80]), d: 0.2 }, null, lod);
          const y2 = Y1 + w2 / 4 + 0.5;
          if (H - y2 > 2.6) {
            const g2 = Math.min(H - y2 - 0.7, 3.6),
              wg = Math.min(L - 1.6, g2 * 3);
            gallery(mb, (L - wg) / 2, y2 + 0.15, wg, g2, 0.12, P.S('g2'), 0, ['girl', 'cat', 'mecha', 'girl', 'boy']);
          }
        }
      }
      const c = CREST[[1, 2, 0, 3][P.crest]](L, P.ce).map(([a, b]) => [a, b + H]);
      board(mb.use(mixHex(a1, P.c.wall, 0.25), M.METAL_PANEL), c, -0.3, 0.05, { back: true });
      if (!lod) {
        neonOutline(
          mb,
          c
            .slice(2)
            .concat([c[0]])
            .map(([a, b]) => [a, b + 0.03, 0.02]),
          { hex: a1, r: 0.05 },
          lod,
        );
        board(mb.use(0xffe08a, M.EMISSIVE, 110), star(L / 2, H + P.ce * 0.42, Math.min(P.ce * 0.3, 0.7)), 0.09, 0.24);
        for (const e of [-1, 1])
          board(mb.use(CREAM, M.EMISSIVE, 90), star(L / 2 + e * L * 0.24, H + P.ce * 0.24, 0.3), 0.09, 0.2);
      }
      mb.bladeSign(
        'v',
        s.pick([11, 13, 28, 47]),
        s.chance(0.5) ? 0.3 : L - 0.3,
        h + 2.6 + (n > 3 ? 1.5 : 0),
        0.72,
        0.95,
        3.8,
        0.28,
      );
    });
    top(mb, P, lod, { ...k, z1: k.z1 - 0.32 }, { sign: false, edge: 'curb', density: 0.4 });
    if (lod < 2) mb.use(P.c.flat, M.ROOF_FLAT).box(k.x0, k.y1, k.z1 - 0.32, k.x1, k.y1, k.z1 - 0.3, 'Y');
  },
);

const host = SA(
  'host',
  '夜总会楼',
  'kabuki',
  { w: [4.6, 14], d: [11, 24], floors: [3, 8], floorH: 3.4, int: [0.3, 1] },
  (b, rng) => {
    const P = plan(b, rng, { pal: 'office', front: [0.9, 1.3], f0: [3.9, 4.5], mix: 'fun', ten: ['night'] }),
      r = P.S('m'),
      L = L2(P.q);
    [P.c.wall, P.a1] = r.pick([
      [0x5c6890, GOLD],
      [0x735c84, 0xe9b8d8],
      [0xf4f0ea, GOLD],
      [0x84586e, GOLD],
      [0x5f7c98, 0xc9d8e8],
      [0xe9dff0, 0x9a6ac0],
    ]);
    P.smHex = r.pick([0xd3ccc8, 0xc3ccd2, mixHex(P.c.wall, 0xf0ece2, 0.6)]);
    P.wm = r.pick([M.STONE, M.TILE_SMALL, M.METAL_PANEL]);
    useStyle(P, r.pick(['tall', 'core', 'tall']));
    P.rows = P.n > 4 && r.chance(0.5) ? 2 : 1;
    return P;
  },
  (mb, P, lod) => {
    const k = P.boxes[0],
      { f0: h, fh, n, H, a1 } = P,
      r = P.S('b'),
      L0 = L2(k),
      side = r.chance(0.5),
      nc = r.pick(RAIN);
    ground(mb, P, lod);
    sides(mb, P, k, lod);
    rear(mb, P, lod);
    const ph = fh * (n > 1 ? 1.25 : 0.8),
      hid = (i) => range(P.rows).some((j) => i === j * 2 || (n > 1 && i === j * 2 + 1));
    openFront(mb, P, k, lod, (i, L) => (hid(i) ? null : [0.45, L - 0.45]), {
      mat: P.wm,
      glass: [0xd9d2ee, 0xf6e2b0],
      sill: 0.35,
      step: 0.95,
    });
    frontOf(mb, k, (L) => {
      const s = P.S('h'),
        w = Math.min(2.6, L * 0.5),
        cx = side ? w / 2 + 0.5 : L - w / 2 - 0.5,
        t = 2.7,
        D = 1.9;
      if (lod) {
        Q(mb.use(P.c.wall, P.wm), 0, 0, L, h);
        Q(mb.use(0xf6e2b0, M.EMISSIVE, 60), cx - w / 2, 0, cx + w / 2, t, 0.1);
        Bx(
          mb,
          P.c.wall,
          M.METAL_PANEL,
          cx - w / 2 - 0.34,
          t,
          0,
          cx + w / 2 + 0.34,
          t + 0.5,
          Math.min(P.F + 0.25, 1.4),
          'xXyYZ',
        );
      } else {
        const rest = side ? [w + 0.95, L - 0.3] : [0.3, L - w - 0.95],
          hole = [cx - w / 2, 0, cx + w / 2, t];
        mb.use(P.c.wall, P.wm);
        pierced(mb, 0, 0, L, h, [hole]);
        mb.use(0xf2e2d0, M.EMISSIVE, 60);
        hollow(mb, cx - w / 2, 0, -D, cx + w / 2, t, 0, 'xXz');
        mb.use(WARM, M.EMISSIVE, 170).box(cx - w / 2, t, -D, cx + w / 2, t, 0, 'y');
        mb.use(0x8a4a6a, M.PLAIN).box(cx - w / 2, 0, -D, cx + w / 2, 0.05, 0, 'YZ');
        for (const i of range(3))
          Bx(
            mb,
            0xe9e4da,
            M.STONE,
            cx - w / 2,
            0.05 + i * 0.16,
            -0.7 - i * 0.3 - 0.3,
            cx + w / 2,
            0.21 + i * 0.16,
            -0.7 - i * 0.3,
            'YZ',
          );
        for (const e of [-1, 1]) {
          const dw2 = Math.min(0.95, w / 2 - 0.12);
          door(mb, cx + e * (dw2 / 2 + 0.01), 0.53, -D, dw2, 1.95, { kind: 'panel', hex: mixHex(a1, 0x8a4a6a, 0.35) });
        }
        for (const e of [-1, 1]) {
          const x = cx + e * (w / 2 + 0.16);
          mb.use(a1, M.PLAIN).cyl(x, 0.2, 0.2, 0.11, t - 0.35, 9, { cap: false });
          mb.cbox(x, 0, 0.2, 0.32, 0.2, 0.32);
          mb.cbox(x, t - 0.15, 0.2, 0.32, 0.15, 0.32, 'xXyzZ');
        }
        const d = Math.min(P.F + 0.25, 1.4);
        mb.use(P.c.wall, M.METAL_PANEL).box(cx - w / 2 - 0.34, t, 0, cx + w / 2 + 0.34, t + 0.5, d, 'xXyYZ');
        mb.use(a1, M.PLAIN);
        for (const y of [t + 0.03, t + 0.43])
          strip(
            mb,
            [
              [cx - w / 2 - 0.34, 0.02],
              [cx - w / 2 - 0.34, d],
              [cx + w / 2 + 0.34, d],
              [cx + w / 2 + 0.34, 0.02],
            ],
            0.05,
            y,
            y + 0.05,
            { bottom: true, off: 0.03 },
          );
        bulbs(mb, cx - w / 2 - 0.2, t + 0.16, cx + w / 2 + 0.2, t + 0.36, d, 0xffe9a8, 0.3);
        if (h - t > 1.1)
          fasciaSign(
            mb,
            cx,
            t + 0.55,
            0,
            Math.min(w, (h - t - 0.66) * 4),
            Math.min(w / 4, h - t - 0.62),
            { slot: s.pick([86, 92, 84]), d: 0.2 },
            null,
            lod,
          );
        if (rest[1] - rest[0] > 1) {
          const m = Math.max(1, Math.round((rest[1] - rest[0]) / 1.35)),
            c = (rest[1] - rest[0]) / m;
          for (const i of range(m)) {
            const X = rest[0] + i * c;
            poster(mb, X + 0.12, 0.75, c - 0.24, Math.min(2.1, h - 1.6), 0, P.S('lo' + i), 0, 'boy');
          }
        }
      }
      for (const j of range(P.rows)) {
        const y = h + 0.35 + j * fh * 2;
        if (!lod) for (const Y of [y - 0.12, y + ph]) Bx(mb, a1, M.PLAIN, 0.3, Y, 0, L - 0.3, Y + 0.12, 0.24, 'xXyYZ');
        if (!lod) for (const x of [0.3, L - 0.4]) Bx(mb, a1, M.PLAIN, x, y, 0, x + 0.1, y + ph, 0.24, 'xXZ');
        gallery(
          mb,
          0.4,
          y,
          L - 0.8,
          ph,
          0.12,
          P.S('ro' + j),
          lod,
          'boy',
          clamp(Math.round((L - 0.8) / (ph * 0.62)), 1, 6),
        );
        if (!lod)
          neonOutline(
            mb,
            [
              [0.2, y - 0.2, 0.08],
              [L - 0.2, y - 0.2, 0.08],
              [L - 0.2, y + ph + 0.2, 0.08],
              [0.2, y + ph + 0.2, 0.08],
            ],
            { hex: nc, closed: true },
            lod,
          );
      }
      if (!lod) {
        for (const x of [0.1, L - 0.1]) Bx(mb, a1, M.PLAIN, x - 0.06, h + 0.04, 0, x + 0.06, H - 0.04, 0.16, 'xXyYZ');
        Bx(mb, a1, M.PLAIN, 0.02, H - 0.02, 0, L - 0.02, H + 0.14, 0.3, 'xXyYZ');
        const y = h + ph + 0.62 + (P.rows - 1) * fh * 2;
        if (y + 0.8 < H)
          fasciaSign(
            mb,
            L / 2,
            y,
            0,
            Math.min(L - 1, 3),
            Math.min(L - 1, 3) / 4 + 0.04,
            { slot: s.pick([86, 92, 84, 59]), d: 0.16 },
            null,
            lod,
          );
      }
      plateTower(mb, side ? L - 0.24 : 0.24, h + 0.5, Math.min(H + 0.4, h + 9), 0.3, 0.85, P.S('pt'), lod, { rim: a1 });
    });
    top(mb, P, lod, k, {
      sign: r.chance(0.6),
      slots: [86, 92, 84, 95],
      edge: r.pick(['crown', 'cornice', 'plain']),
      density: 0.3,
    });
  },
);

const izakaya = SA(
  'izakaya',
  '大众酒场',
  'kabuki',
  { w: [4.2, 15], d: [10, 24], floors: [2, 6], floorH: 3.1, int: [0, 1], wt: 1.1 },
  (b, rng) => {
    const P = plan(b, rng, { pal: 'old', front: [0.9, 1.4], f0: [3.5, 4], mix: 'fun', ten: ['food', 'food', 'night'] }),
      r = P.S('m'),
      L = L2(P.q);
    [P.c.wall, P.wm] = r.pick([
      [0xa8705a, M.WOOD],
      [0xf4ecdc, M.PLASTER],
      [0x8f6a4a, M.WOOD],
      [0xc8503f, M.PLASTER],
      [0xe9c98a, M.PLASTER],
      [0x6a5f6e, M.WOOD],
      [0xd98b66, M.BRICK],
    ]);
    P.smHex = r.pick([0xd9d2c4, P.c.wall, 0xc4bca8]);
    P.trade = r.pick(['izakaya', 'sushi', 'diner', 'ramen', 'izakaya']);
    useStyle(P, r.pick(['punch', 'band', 'punch']));
    if (P.wm === M.WOOD) P.fm = r.chance(0.5) ? M.WOOD_LATTICE : P.fm;
    P.th = r.pick(['crab', 'octopus', 'puffer', 'bowl', 'crab', null]);
    P.ths = Math.min(L * 0.62, P.n > 1 ? 4.2 : 3);
    P.tx = r.pick([0.5, 0.36, 0.64]);
    const c = P.q.x0 + L * P.tx;
    return P;
  },
  (mb, P, lod) => {
    const k = P.boxes[0],
      { f0: h, fh, n, H } = P,
      r = P.S('b'),
      red = r.pick([0xd8453a, 0x46547a, 0x8f3f3a, 0x3f7a6a]),
      s = P.ths,
      m2 = P.th ? Math.min(n, Math.ceil((s * 0.72 + 0.7) / fh)) : 0,
      wood = r.pick([0x8f6a4a, 0xb98a5e, 0x7d5f45]);
    ground(mb, P, lod);
    sides(mb, P, k, lod);
    rear(mb, P, lod);
    street(mb, P, k, lod, {
      hall: n > 1 && L2(k) > 5 ? 1.45 : 0,
      awning: false,
      lanterns: true,
      hex: P.c.wall,
      k: r.pick(['restaurant', 'restaurant', 'open']),
    });
    openFront(
      mb,
      P,
      k,
      lod,
      (i, L) =>
        i < m2
          ? P.tx === 0.5
            ? null
            : P.tx < 0.5
              ? [L * P.tx + s * 0.52, L - 0.25]
              : [0.25, L * P.tx - s * 0.52]
          : [0.3, L - 0.3],
      { mat: P.wm, glass: [0xf6e2b0, 0xf2d8a0], sill: 0.75, step: 1 },
    );
    frontOf(mb, k, (L) => {
      const g = P.S('z'),
        d = Math.min(P.F + 0.15, 1.15);
      skirt(mb, 0.02, L - 0.02, h + 0.36, 0, d, 0.42, P.c.tile, M.ROOF_TILE, lod);
      const X = L * P.tx,
        ly = h + 0.42;
      if (P.th) {
        if (!lod) Bx(mb, wood, M.WOOD, X - s * 0.45, ly, 0, X + s * 0.45, ly + 0.14, 0.62, 'xXyYZ');
        if (!lod) {
          mb.use(g.pick([0xf6d88a, CREAM, 0x7fb8e0, 0xf2e2bc, 0x9fd0c8]), M.PLASTER);
          face(mb, oval(X, ly + 0.2 + s * 0.36, s * 0.5, Math.min(s * 0.42, m2 * fh * 0.5 - 0.2), 18), 0.05);
        }
        thing(
          mb,
          P.th,
          X,
          ly + 0.14,
          Math.min(0.42, P.F + 0.5 - s * 0.8 * { crab: 0.22, octopus: 0.42, puffer: 0.42, bowl: 0.52 }[P.th]),
          s * 0.8,
          lod,
        );
      }
      const nr = clamp(Math.round(L / g.pick([0.62, 0.8, 1])), 3, 16);
      if (!lod && P.flat)
        lanterns(
          mb,
          0.25,
          L - 0.25,
          Math.max(2.75, shopLine(h) - 0.03),
          Math.min(0.5, d - 0.2),
          nr,
          g.pick([[0xe5482f], [0xe5482f, CREAM], [CREAM, CREAM, 0xe5482f], [0xf2b33c, 0xe5482f]]),
          Math.min(0.17, (L / nr) * 0.3),
        );
      for (const i of range(n)) {
        const y = h + i * fh;
        if (i < m2) continue;
        if (!lod && i && g.chance(0.7)) {
          skirt(mb, 0.05, L - 0.05, y + 0.26, 0, 0.5, 0.2, P.c.tile, M.ROOF_TILE, lod);
          if (g.chance(0.6))
            lanterns(
              mb,
              0.4,
              L - 0.4,
              y - 0.02,
              0.36,
              clamp(Math.round(L / 1.1), 3, 9),
              [g.pick([0xe5482f, CREAM, 0xf2b33c])],
              0.14,
            );
        }
        if (!lod && P.wm === M.WOOD) {
          const a = 0.45,
            b = L - 0.45,
            c = Math.round((b - a) / 0.22);
          mb.use(wood, M.PLAIN);
          for (const j of range(c + 1)) {
            const x = lerp(a, b, j / c);
            mb.box(x - 0.022, y + 0.75, 0.02, x + 0.022, y + fh - 0.5, 0.07, 'xXZ');
          }
        }
      }
      const t = TR[P.trade],
        e = P.tx < 0.5 ? L - 0.34 : 0.34,
        y0 = h + 0.75,
        vh = Math.min(H - y0, 4);
      if (vh > 2.2) {
        const w = vh / 4;
        mb.bladeSign('v', g.pick([...t.v, 8, 16, 14, 31]), e, y0 + vh / 2, 0.16 + w / 2 + 0.05, w, vh, 0.26, red);
        if (!lod)
          for (const y of [y0 + 0.3, y0 + vh - 0.3])
            Bx(mb, STEEL, M.PLAIN, e - 0.04, y, 0, e + 0.04, y + 0.08, 0.21, 'xXyY');
      }
      if (lod) return;
      if (n > m2) {
        const w = Math.min(L * 0.7, 4),
          y = h + m2 * fh + (m2 ? -0.05 : 0.5);
        if (y + w / 4 < H)
          fasciaSign(
            mb,
            L / 2,
            y,
            0.08,
            w,
            w / 4,
            { slot: g.pick([42, 47, 54, 55, 45, 41]), hex: red, d: 0.16, lamps: g.chance(0.5) },
            null,
            lod,
          );
      }
      if (P.flat && P.F > 1)
        for (const i of range(2)) {
          const x = lerp(1.2, L - 1.2, L < 6 ? g.next() : i * 0.5 + g.next() * 0.28),
            z = P.F - 0.42;
          if (i && L < 6) break;
          mb.use(g.pick([0xf2b33c, 0xd8453a, 0x5b8fd0]), M.PLAIN);
          mb.cbox(x, 0, z, 0.44, 0.62, 0.34);
          mb.use(wood, M.WOOD).cbox(x, 0.62, z, 0.7, 0.05, 0.6, 'xXyYzZ');
        }
    });
    top(mb, P, lod, k, { sign: n > 2 && r.chance(0.5), slots: [42, 45, 47, 55, 41], density: 0.45 });
  },
);

export const archetypes = [
  market,
  house,
  kanban,
  showa,
  brick,
  pencil,
  flats,
  stair,
  step,
  clinic,
  boutique,
  piloti,
  twin,
  corner,
  media,
  parts,
  maid,
  figure,
  arcade,
  bars,
  alley,
  show,
  host,
  izakaya,
];
archetypes.forEach(fitHouse); // far boxes and the colours of the simpler levels follow the mesh
