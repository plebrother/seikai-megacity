// Suburban main roads and new towns (zone SUBURB and the road band through it): roadside stores with car parks and pylon signs, and catalogue houses in rows.
//
// How a store is made. plan(b, rng) decides size, massing and colours: { q, mode, side, vols, hex, roof, fac, ... }. far() and all lods start from it.
//  - layout() places the building: 'front' = car park between street and shop, 'side' = shop on one side, cars beside it, 'direct' = bays entered straight from the street, 'tight' = shop near the street.
//  - Site keeps the claimed rectangles of the ground, so that cars, pylons, sheds, plants and carts never stand in each other. S.r is drawn alike on every lod (cars, signs), S.q is a stream for small things.
//  - vols are boxes for massing() of the kit, top = pitched roof. S.face(vol, side) works on one wall and keeps a list of what hangs there: nothing overlaps, nothing sticks out further than the gap to the border.
//  - forecourt() draws drives, bays, pylon and pavement, finish() the planting along the street, the fence and the slab of the lot.
import { fitHouse } from './farhouse.js';
import { lotLife } from './houses_walls.js';
import { M, FAR } from '../../core/matids.js';
import { BFLAG, LAYER } from '../../core/constants.js';
import { Rng, hashN } from '../../core/rng.js';
import { mixHex } from '../../core/plantkit.js';
import {
  onSide,
  at,
  beam,
  disc,
  hollow,
  lotBase,
  fence,
  fenceLot,
  carport,
  plantBed,
  yardTree,
  prop,
  windowGeo,
  door,
  awning,
  sash,
  balcony,
  laundryFrame,
  acUnit,
  meterBoxes,
  pipeRun,
  cableBox,
  vent,
  lampWall,
  ductRiser,
  ladder,
  rollerDoor,
  gableRoof,
  hipRoof,
  barrelRoof,
  leanTo,
  mansard,
  chimney,
  dormer,
  solarArray,
  roofClutter,
  cafeTables,
  goods,
  planterPot,
  noren,
  lantern,
  gardenShed,
  trashCorner,
  bikeShed,
  massing,
  drawMass,
  fasciaSign,
  standSign,
  neonOutline,
  shopFront,
  parkedCars,
  hvacRow,
  antenna,
  vary,
} from '../../core/buildkit.js';
export const family = 'suburb';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t,
  TAU = Math.PI * 2,
  HALF = Math.PI / 2,
  MARK = LAYER.MARKING;
/** Slots of the sign atlas that fit a trade: h boards, s plates, v blades (texts in src/materials/signs-names.js). */
const TRADE = {
  dine: { h: [43, 49, 51, 52, 54, 48, 44, 45, 46], s: [7, 8, 10], v: [4, 10, 14, 17, 11] },
  sushi: { h: [41, 53, 41, 53, 45], s: [31, 11], v: [26, 7, 26] },
  electro: { h: [7, 21, 39, 7], s: [27, 28], v: [15, 24] },
  home: { h: [24, 23, 32, 37, 118], s: [27, 0], v: [7, 25] },
  food: { h: [19, 11, 19, 27], s: [5, 6, 4], v: [7, 13] },
  gas: { h: [121], s: [28, 24], v: [18] },
  car: { h: [115, 123, 115], s: [24, 28], v: [18, 5] },
  bread: { h: [2, 17, 28, 3, 9, 34], s: [9, 7, 8], v: [6, 19, 20] },
  play: { h: [82, 91, 85, 91], s: [23], v: [18, 24, 5, 15] },
  bowl: { h: [89], s: [23], v: [12, 12] },
  out: { h: [23, 16, 15, 118], s: [16, 31], v: [2, 7] },
  clinic: { h: [60, 61, 67, 73, 77], s: [2, 14, 15], v: [57, 59, 60, 66, 69] },
  drug: { h: [10, 31], s: [2, 3], v: [57] },
  garden: { h: [8], s: [19], v: [80] },
  wash: { h: [35], s: [26], v: [20] },
};
const FLAGS = {
  dine: [10, 9, 14, 22],
  sushi: [26, 26, 7],
  bread: [6, 19, 20, 22],
  play: [18, 24, 5, 15],
  bowl: [12],
  food: [7, 22, 20],
  garden: [25],
};
const BRAND = [
  [0xe5522f, 0xf8f4ea],
  [0x2f7fc9, 0xf2c33c],
  [0x3f9a78, 0xf8f4ea],
  [0xf2b33c, 0xc8505a],
  [0xd8688a, 0xf8f4ea],
  [0x5b6fb5, 0xf2d95c],
  [0xef8a4a, 0x55657e],
  [0x35a3a8, 0xf8f4ea],
  [0x8c5f4e, 0xf2e4d0],
  [0x4f86c6, 0xe5522f],
];
const LIGHT = [0xf4f1ea, 0xede7db, 0xe3e8ec, 0xf2e4d0, 0xe9d9c3, 0xdce6e2, 0xe9ecee, 0xf6ecd8],
  ROOFS = [0xc3ccd2, 0xb5c0c8, 0xd3d8d8, 0xa9c4d8, 0x9dbfa2],
  TILES = [0x5f6f88, 0xb5614c, 0x7a6a78, 0x4f6a72, 0x8c5f4e, 0x6e8a78],
  WOOD = [0xb98a5e, 0xc79a6c, 0xa87650, 0xd3ae82],
  METAL = [0x7f93a8, 0x9fb4c4, 0x6f9a94, 0xcdd6dc, 0x8fa6c2];
const RETAIL = [
    ['car_kei', 'car_compact', 'car_wagon', 'car_sedan', 'car_suv', 'car_minivan', 'truck_kei', 'van_delivery'],
    [5, 4, 3, 2.5, 3, 3, 0.7, 0.4],
  ],
  NEW = [
    ['car_kei', 'car_compact', 'car_sedan', 'car_suv', 'car_sport', 'car_wagon', 'car_minivan', 'car_open'],
    [2, 3, 3, 4, 1.2, 2, 2, 0.5],
  ];

// ------------------------------------------------------------------------------------------------ plan of the lot
const geo = (b) => {
  const H = Math.max(0, -(b.front || 0)),
    up = H > 0.3;
  return {
    X: b.w / 2,
    Z: b.d / 2,
    H,
    up,
    rd: up ? clamp(H / 0.16, Math.min(H / 0.3, b.d * 0.7), Math.max(Math.min(6, b.d * 0.45), H / 0.3)) : 0,
  };
};
/**
 * Chooses where the shop stands. W, D = [min, max] of the building, k = [share of the lot width, share of the depth], modes = weights { front, side, direct, tight }.
 * Returns { q, mode, s, ap }: q box of the building, s = side of the building (-1 left, 1 right) in 'side' mode or the end where the pylon stands, ap = depth of the pavement in front of the shop.
 */
function layout(b, r, { W, D, k = [0.5, 0.45], modes = {} }) {
  const { X, Z } = geo(b),
    gap = b.w < 16 ? 0.85 : r.f(1, 1.7),
    back = b.d < 22 ? 1.1 : r.f(1.3, 2.8),
    m = { front: 1, side: 1, direct: 0.7, tight: 0.03, ...modes },
    ap = r.f(1.7, 2.6),
    kw = r.f(0.88, 1.12),
    kd = r.f(0.88, 1.12),
    s = r.chance(0.5) ? 1 : -1,
    al = r.next();
  const F = b.d - back - ap - 1.2,
    ok = {
      front: F - D[0] >= 10.7 && b.w >= 17,
      side: b.w - gap - ap - 0.5 - W[0] >= 10.7 && b.d - back - D[0] >= 3.2,
      direct: b.d - back - ap - 5.25 >= D[0] * 0.92 && b.w >= 7,
      tight: true,
    },
    K = Object.keys(ok).filter((i) => ok[i]),
    mode = r.weighted(
      K,
      K.map((i) => m[i]),
    );
  let w = clamp((b.w - 2 * gap) * (mode === 'side' ? 1 : r.f(0.86, 1)), Math.min(W[0], b.w - 2 * gap), W[1]),
    d,
    z1,
    x0;
  if (mode === 'front') {
    d = clamp(b.d * k[1] * kd, D[0], Math.min(D[1], F - 10.7));
    z1 = Z - 1.2 - (F - d) - ap;
    if (F - d > 27) z1 = lerp(z1, Z - 28, 0.5);
  } else if (mode === 'side') {
    w = clamp(b.w * k[0] * kw, W[0], Math.min(W[1], b.w - gap - ap - 0.5 - 10.7));
    d = clamp(b.d - back - r.f(3, 5), D[0], D[1]);
    d = Math.min(d, b.d - back - 3);
    z1 = lerp(-Z + back + d, Z - 3.4, b.w > 40 ? 0.6 : 0);
  } else if (mode === 'direct') {
    d = clamp(b.d - back - ap - 5.25, D[0] * 0.92, D[1]);
    z1 = Z - 5.25 - ap;
  } else {
    const f = Math.min(3.4, b.d * 0.16);
    d = clamp(b.d - back - f, 5, D[1]);
    z1 = Z - f;
  }
  const left = b.w - 2 * gap - w;
  x0 =
    mode === 'side'
      ? s < 0
        ? -X + gap
        : X - gap - w
      : -X + gap + left * (left < 3 ? 0.5 : al < 0.35 ? 0 : al > 0.65 ? 1 : 0.5);
  return {
    q: { x0, x1: x0 + w, z0: z1 - d, z1 },
    mode,
    s,
    ap: mode === 'tight' ? Math.min(2, Z - z1 - 0.3) : ap,
    w,
    d,
  };
}
/** Rows of bays and lanes across a depth L: rows [start, direction], lanes [from, to]. */
function bands(L) {
  const rows = [],
    lanes = [];
  if (L < 5) return { rows, lanes };
  if (L < 10.6) {
    rows.push([0, 1]);
    if (L > 8) lanes.push([5.1, L]);
    return { rows, lanes };
  }
  const n = Math.floor((L + 0.4) / 16.2),
    one = L - n * 16.2 >= 10.8 || !n ? 1 : 0,
    na = n + one,
    A = clamp((L - n * 10 - one * 5 - (na - 1) * 0.4) / na, 5.2, 8);
  let v = 0;
  for (let i = 0; i < n; i++) {
    rows.push([v, 1]);
    lanes.push([v + 5.1, v + 4.9 + A]);
    v += 10 + A;
    rows.push([v, -1]);
    v += 0.4;
  }
  if (one) {
    rows.push([v, 1]);
    lanes.push([v + 5.1, v + 5 + A]);
  }
  return { rows, lanes };
}
const vol = (q, y0, y1, o) => ({ x0: q.x0, z0: q.z0, x1: q.x1, z1: q.z1, y0, y1, ...o });
const cut = (q, l = 0, r = 0, b = 0, f = 0) => ({ x0: q.x0 + l, x1: q.x1 - r, z0: q.z0 + b, z1: q.z1 - f });

// ------------------------------------------------------------------------------------------------ one wall
class Face {
  constructor(S, v, side) {
    const X = side === 'f' || side === 'b',
      out = side === 'f' || side === 'r',
      p = v[{ f: 'z1', r: 'x1', b: 'z0', l: 'x0' }[side]],
      o = v[{ f: 'x0', r: 'z1', b: 'x1', l: 'z0' }[side]],
      inv = side === 'r' || side === 'b',
      c = (a) => (inv ? o - a : a - o);
    Object.assign(this, {
      S,
      v,
      side,
      mb: S.mb,
      lod: S.lod,
      L: X ? v.x1 - v.x0 : v.z1 - v.z0,
      y0: v.y0,
      y1: v.y1,
      used: [],
      room: { f: S.Z - p + 0.7, b: p + S.Z - 0.4, r: S.X - p - 0.4, l: p + S.X - 0.4 }[side],
      c,
    });
    for (const w of S.vols)
      if (
        w !== v &&
        (out
          ? w[X ? 'z0' : 'x0'] < p + 0.7 && w[X ? 'z1' : 'x1'] > p + 0.02
          : w[X ? 'z1' : 'x1'] > p - 0.7 && w[X ? 'z0' : 'x0'] < p - 0.02)
      ) {
        const a = c(w[X ? 'x0' : 'z0']),
          e = c(w[X ? 'x1' : 'z1']);
        this.used.push([Math.min(a, e), Math.max(a, e), w.y0, w.y1 + (w.top?.rise || 0.9)]);
      }
  }
  free(x0, x1, y0, y1, e = 0.06) {
    return (
      x0 > 0.05 &&
      x1 < this.L - 0.05 &&
      y0 >= this.y0 - 1e-6 &&
      y1 <= this.y1 - 0.03 &&
      !this.used.some((q) => q[0] < x1 + e && q[1] > x0 - e && q[2] < y1 + e && q[3] > y0 - e)
    );
  }
  claim(x0, x1, y0, y1) {
    this.used.push([x0, x1, y0, y1]);
    return this;
  }
  run(fn) {
    onSide(this.mb, this.v, this.side, () => fn(this.mb, this.lod));
    return this;
  }
  /** Takes the place x +- w / 2, y .. y + h if it is free and the thing (d metres deep) has room, then draws it in the wall frame. */
  put(x, y, w, h, d, fn) {
    if (d > this.room || !this.free(x - w / 2, x + w / 2, y, y + h)) return false;
    this.claim(x - w / 2, x + w / 2, y, y + h);
    this.run(fn);
    return true;
  }
  win(x, y, w, h, o = {}) {
    const s = o.shutters !== undefined ? w * 0.42 + 0.05 : 0,
      t = o.trim !== undefined ? 0.14 : 0,
      lo = o.sill === false ? 0.02 : 0.1 + t + (o.flowers ? 0.22 : 0),
      hi = t + (o.hood ? 0.2 : 0.02);
    const y0 = Math.max(this.y0, y - lo);
    return this.put(
      x,
      y0,
      w + 2 * (s + t) + 0.16,
      y + h + hi - y0,
      o.hood === 'flat' ? 0.43 : o.flowers ? 0.26 : 0.17,
      (mb, lod) => windowGeo(mb, x, y, 0, w, h, o, lod),
    );
  }
  row(n, y, w, h, o = {}, a = 0.2, e = this.L - 0.2) {
    for (let i = 0; i < n; i++) this.win(lerp(a, e, (i + 0.5) / n), y, w, h, o);
    return this;
  }
  /** Shop glazing in a frame 0.1 in front of the wall, from x0 to x1. n panes, glass as in sash(). */
  glass(x0, x1, y0, y1, { n, ny = 1, hex = 0x8b99a8, glass = 'store', dado } = {}) {
    if (x1 - x0 < 0.4 || !this.free(x0, x1, y0, y1, 0.02)) return false;
    this.claim(x0, x1, y0, y1);
    this.run((mb, lod) => {
      if (lod > 1 && y0 < 0.1 && mb.lot.drop > 0.6)
        mb.use(0xcfd5d8, M.CONCRETE).box(x0, -mb.lot.drop, 0.3, x1, y0, 0.3, 'Z');
      if (lod) {
        mb.facade(x0, lod > 1 ? 0.3 : 0.12, x1, lod > 1 ? 0.3 : 0.12, y0, y1, M.SHOPFRONT, 3.6, y1 - y0, 0xeef1f0);
        return;
      }
      mb.use(hex, M.PLAIN).box(x0, y0, 0, x1, y1, 0.1, y0 > this.y0 + 0.02 ? 'xXyY' : 'xXY');
      let y = y0;
      if (dado) {
        mb.use(dado, M.TILE_SMALL).box(x0, y0, 0.1, x1, y0 + 0.6, 0.1, 'Z');
        y += 0.6;
      }
      const m = n ?? Math.max(1, Math.round((x1 - x0) / 2.4));
      for (let i = 0; i < m; i++)
        sash(mb, lerp(x0, x1, i / m), y, lerp(x0, x1, (i + 1) / m), y1, 0.1, { t: 0.05, rec: 0.045, ny, hex, glass });
    });
    return true;
  }
  /** Automatic door, w wide, with frame, mat and (canopy = depth) a flat canopy. */
  entry(
    x,
    w = 2.4,
    h = 2.4,
    { hex = 0x8b99a8, canopy = 0, canopyHex = 0xe9ecee, over = 0.5, mat = 0x7f8c98, y = this.y0 } = {},
  ) {
    const cw = w + 2 * over;
    if (!this.free(x - w / 2 - 0.12, x + w / 2 + 0.12, y, y + h + (canopy ? 0.5 : 0.14))) return false;
    this.claim(x - w / 2 - 0.12, x + w / 2 + 0.12, y, y + h + 0.14);
    if (this.side === 'f' && y < 0.05)
      this.S.claim(this.v.x0 + x - w / 2, this.v.z1, this.v.x0 + x + w / 2, this.v.z1 + 1.4);
    if (canopy) this.claim(x - cw / 2, x + cw / 2, y + h + 0.2, y + h + 0.52);
    this.run((mb, lod) => {
      if (lod > 1) return;
      if (lod) {
        mb.facade(x - w / 2, 0.14, x + w / 2, 0.14, y, y + h, M.SHOPFRONT, 2, h, 0xeef1f0);
      } else {
        mb.use(hex, M.PLAIN);
        for (const e of [-1, 1])
          mb.box(x + e * (w / 2 + 0.05) - 0.05, y, 0, x + e * (w / 2 + 0.05) + 0.05, y + h, 0.16, 'xXZ');
        mb.box(x - w / 2 - 0.1, y + h, 0, x + w / 2 + 0.1, y + h + 0.12, 0.16, 'xXyYZ');
        for (const e of [0, 1])
          sash(mb, x + (e - 1) * (w / 2), y, x + e * (w / 2), y + h, 0.13, { t: 0.07, rec: 0.05, hex, glass: 'store' });
        if (y < 0.05) mb.use(mat, M.PLAIN).box(x - w * 0.4, y, 0.35, x + w * 0.4, y + 0.055, 1.1, 'xXYzZ');
      }
      if (canopy) {
        mb.use(canopyHex, M.METAL_PANEL).box(x - cw / 2, y + h + 0.24, 0, x + cw / 2, y + h + 0.48, canopy, 'xXyYZ');
        if (!lod)
          mb.use(0xfff0cc, M.EMISSIVE, 120).box(
            x - 0.5,
            y + h + 0.215,
            canopy * 0.4,
            x + 0.5,
            y + h + 0.215,
            canopy * 0.4 + 0.16,
            'y',
          );
      }
    });
    return true;
  }
  /** Board with a name: print 4:1 on a coloured box. On lod 2 one coloured quad. */
  board(x, y, w, h, slot, { hex = 0xf4f1ea, d = 0.2, lamps = false } = {}) {
    return this.put(x, y, w + 0.04, h + 0.02, lamps ? 0.65 : d + 0.03, (mb, lod) => {
      if (lod > 1) {
        mb.use(mixHex(hex, 0x7f93a8, 0.15), M.PLAIN).box(x - w / 2, y, 0.3, x + w / 2, y + h, 0.3, 'Z');
        return;
      }
      if (lod) mb.use(hex, M.PLAIN).box(x - w / 2, y, 0, x + w / 2, y + h, 0.1, 'xXyYZ');
      at(mb, 0, 0, lod ? 0.1 : 0, 0, () => fasciaSign(mb, x, y, 0, w, h, { slot, hex, d, lamps }, null, lod));
    });
  }
  /** Square plate. */
  plate(x, y, s, slot, d = 0.14) {
    return this.put(x, y, s + 0.06, s + 0.06, d + 0.03, (mb, lod) => {
      if (lod > 1) return;
      const f = lod ? 0.1 : d;
      mb.use(0xf4f4f0, M.PLAIN).box(x - s / 2, y, 0, x + s / 2, y + s, f, lod ? 'Z' : 'xXyYZ');
      mb.sign('s', slot, x, y + s / 2, f + (lod ? 0.1 : 0.025), s - 0.08, s - 0.08);
    });
  }
  /** Flat bar on the wall, broken by everything that already hangs there (call it last). */
  bar(y0, y1, hex, d = 0.05, mat = M.PLAIN, x0 = 0, x1 = this.L) {
    if (y1 - y0 > 0.2) y1 -= 0.03 * this.S.vols.indexOf(this.v);
    const c = this.used
      .filter((q) => q[2] < y1 + 0.02 && q[3] > y0 - 0.02)
      .map((q) => [q[0], q[1]])
      .sort((a, b) => a[0] - b[0]);
    let s = x0;
    const put = (a, b) => {
      if (b - a > 0.15)
        this.claim(a, b, y0, y1).run((mb, lod) => {
          if (!lod || y1 - y0 > (lod > 1 ? 0.7 : 0.3))
            mb.use(hex, mat).box(
              a,
              lod > 1 && y0 < 0.1 ? -mb.lot.drop : y0,
              0,
              b,
              y1,
              lod > 1 ? 0.3 : lod ? Math.max(0.1, d) : d,
              lod ? 'YZ' : 'xXyYZ',
            );
        });
    };
    for (const [a, b] of c) {
      if (a > s) put(s, Math.min(a - 0.02, x1));
      s = Math.max(s, b + 0.02);
    }
    if (s < x1) put(s, x1);
    return this;
  }
  /** Is the ground before the wall free round x, d deep (a way to a door)? take: claims it. */
  yard(x, d, take) {
    const v = this.v,
      a = x - 0.55,
      e = x + 0.55,
      s = this.side,
      R =
        s === 'f'
          ? [v.x0 + a, v.z1 + 0.06, v.x0 + e, v.z1 + d]
          : s === 'b'
            ? [v.x1 - e, v.z0 - d, v.x1 - a, v.z0 - 0.06]
            : s === 'r'
              ? [v.x1 + 0.06, v.z1 - e, v.x1 + d, v.z1 - a]
              : [v.x0 - d, v.z0 + a, v.x0 - 0.06, v.z0 + e];
    if (!this.S.free(...R, 0)) return false;
    if (take) this.S.claim(...R);
    return true;
  }
  /** Service things on a back or side wall. */
  life(n = 6, { doors = 1, win = 0 } = {}) {
    const q = this.S.q,
      L = this.L,
      Y = this.y0;
    if (L < 1.6) return this;
    for (let i = 0; i < doors; i++) {
      let x = q.f(0.9, L - 0.9);
      if (Y < 0.3) {
        for (let t = 0; t < 5 && !this.yard(x, 0.65); t++) x = q.f(0.9, L - 0.9);
        if (!this.yard(x, 0.65, true)) continue;
      }
      this.put(x, Y, 1.3, 2.35, 0.14, (mb, lod) =>
        door(mb, x, Y, 0, 0.95, 2.05, { kind: 'metal', hex: q.pick([0x9fb4c4, 0xc3ccd2, 0x7f93a8]) }, lod),
      );
    }
    for (let i = 0; i < win; i++) this.win(q.f(1, L - 1), Y + 1.5, q.f(0.8, 1.6), 0.8, { sill: false });
    for (let i = 0; i < n; i++) {
      const x = q.f(0.5, L - 0.5),
        k = q.i(0, 7),
        h = this.y1 - Y;
      if (k === 0)
        this.put(x, Y + 0.02, 0.3, h - 0.35, 0.2, (mb, lod) =>
          pipeRun(mb, x, Y + 0.05, this.y1 - 0.4, 0, { shoe: true }, lod),
        );
      else if (k === 1) this.put(x, Y + 1.1, 1, 0.7, 0.15, (mb, lod) => meterBoxes(mb, x, Y + 1.25, 0, 2, {}, lod));
      else if (k === 2)
        this.put(x, Y + 0.6, 0.5, 2, this.side === 'f' ? 0.21 : 0.36 /* clear of the fence */, (mb, lod) =>
          cableBox(mb, x, Y + 0.6, 0, { up: 1.3 }, lod),
        );
      else if (k === 3)
        this.put(x, Y + 2.5, 0.5, 0.5, 0.25, (mb, lod) =>
          vent(mb, x, Y + 2.55, 0, { kind: q.pick(['hood', 'grille', 'round']) }, lod),
        );
      else if (k === 4)
        this.put(x, Y + 2.45, 0.3, 0.35, 0.16, (mb, lod) => lampWall(mb, x, Y + 2.5, 0, 'box', {}, lod));
      else if (k === 5 && h > 2.4) {
        if (
          (Y > 2.2 || this.yard(x, 0.6)) &&
          this.put(x, Y + 0.4, 0.7, h - 0.9, 0.86, (mb, lod) =>
            ductRiser(mb, x, 0, Y + 0.5, this.y1 - 0.75, { w: 0.45, d: 0.36 }, lod),
          ) &&
          Y <= 2.2
        )
          this.yard(x, 0.6, true); /* no shed on top of the duct */
      } else if (k === 6) this.put(x, Y + 2.4, 0.95, 0.75, 0.45, (mb, lod) => acUnit(mb, x, Y + 2.5, 0, {}, lod));
      else if (h < 6.5)
        this.put(x, Y + 0.3, 0.6, h - 0.4, 0.25, (mb, lod) => ladder(mb, x, Y + 0.4, this.y1 - 0.1, 0, {}, lod));
    }
    return this;
  }
}

// ------------------------------------------------------------------------------------------------ the lot
class Site {
  constructor(b, mb, lod, rng, vols = []) {
    Object.assign(this, {
      b,
      mb,
      lod,
      ...geo(b),
      r: new Rng(rng.uint()),
      q: new Rng(rng.uint()),
      used: [],
      areas: [],
      gates: [],
      vols,
      foot: [],
    });
    for (const v of vols)
      if (v.y0 < 0.01) {
        const e = 0.05 + (v.top && v.y1 < 2.6 ? v.top.over || 0 : 0);
        /* eaves that come down to the ground */ this.claim(v.x0 - e, v.z0 - e, v.x1 + e, v.z1 + e);
        this.foot.push(v);
      }
  }
  claim(x0, z0, x1, z1) {
    this.used.push([x0, z0, x1, z1]);
    return this;
  }
  free(x0, z0, x1, z1, e = 0.05) {
    return (
      x0 > -this.X + 0.08 &&
      x1 < this.X - 0.08 &&
      z0 > -this.Z + 0.08 &&
      z1 < this.Z - 0.04 &&
      !this.used.some((q) => q[0] < x1 + e && q[2] > x0 - e && q[1] < z1 + e && q[3] > z0 - e)
    );
  }
  /** Claims the rectangle round (x, z) and draws there. */
  put(x, z, w, d, fn) {
    if (!this.free(x - w / 2, z - d / 2, x + w / 2, z + d / 2)) return false;
    this.claim(x - w / 2, z - d / 2, x + w / 2, z + d / 2);
    fn(x, z);
    return true;
  }
  /** Tries n random places in a box. */
  some(q, n, w, d, fn, r = this.q) {
    let k = 0;
    for (let i = 0; i < n * 3 && k < n; i++) {
      const x = r.f(q.x0 + w / 2, Math.max(q.x0 + w / 2, q.x1 - w / 2)),
        z = r.f(q.z0 + d / 2, Math.max(q.z0 + d / 2, q.z1 - d / 2));
      if (this.put(x, z, w, d, fn)) k++;
    }
    return k;
  }
  area(x0, z0, x1, z1, kind, hex) {
    if (x1 - x0 > 0.05 && z1 - z0 > 0.05)
      this.areas.push({
        x0: Math.max(x0, -this.X),
        z0: Math.max(z0, -this.Z),
        x1: Math.min(x1, this.X),
        z1: Math.min(z1, this.Z),
        kind,
        hex,
      });
    return this;
  }
  drive(x, w = 6) {
    const x0 = clamp(x - w / 2, -this.X + 0.6, this.X - 0.6 - w),
      x1 = x0 + w,
      g = this.up ? this.rd : 1.3;
    this.gates.push({ kind: this.up ? 'ramp' : 'none', x0, x1, depth: this.rd, maxDepth: 6 });
    this.claim(x0 - 0.25, this.Z - g - 0.1, x1 + 0.25, this.Z);
    return (x0 + x1) / 2;
  }
  steps(x, w = 1.6) {
    if (!this.up) return this;
    const n = Math.max(2, Math.ceil(this.H / 0.175)),
      D = Math.min((n - 1) * 0.31, Math.min(3.2, this.b.d * 0.45));
    for (const e of [0, 0.6, -0.6, 1.2, -1.2, 2, -2, 3, -3, 4.5, -4.5, 6, -6])
      if (this.free(x + e - w / 2, this.Z - D - 0.2, x + e + w / 2, this.Z - 0.1)) {
        x += e;
        this.gates.push({ kind: 'steps', x0: x - w / 2, x1: x + w / 2, maxDepth: 3.2 });
        this.claim(x - w / 2 - 0.15, this.Z - D - 0.3, x + w / 2 + 0.15, this.Z);
      }
    return this;
  }
  /** Bays in a rectangle; outer = side the first row stands against ('f' | 'l' | 'r'). through: x ranges cut out of all rows but the last. */
  park(R, outer, { fill = 0.65, cars = RETAIL, through = [], arrows = true } = {}) {
    const X = outer === 'f',
      cx = (R.x0 + R.x1) / 2,
      cz = (R.z0 + R.z1) / 2,
      U = (X ? R.x1 - R.x0 : R.z1 - R.z0) / 2,
      B = bands(X ? R.z1 - R.z0 : R.x1 - R.x0),
      [ox, oz, yaw] = X ? [cx, R.z1, Math.PI] : outer === 'r' ? [R.x1, cz, -HALF] : [R.x0, cz, HALF];
    const uv = X
        ? (x, z) => [cx - x, R.z1 - z]
        : outer === 'r'
          ? (x, z) => [z - cz, R.x1 - x]
          : (x, z) => [cz - z, x - R.x0],
      block = this.used.map(([a, b, c, d]) => {
        const p = uv(a, b),
          q = uv(c, d);
        return [Math.min(p[0], q[0]), Math.max(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[1], q[1])];
      }),
      world = (u0, u1, v0, v1) => {
        const c = Math.cos(yaw),
          s = Math.sin(yaw),
          P = [
            [u0, v0],
            [u1, v1],
          ].map(([u, v]) => [ox + u * c + v * s, oz - u * s + v * c]);
        this.claim(
          Math.min(P[0][0], P[1][0]),
          Math.min(P[0][1], P[1][1]),
          Math.max(P[0][0], P[1][0]),
          Math.max(P[0][1], P[1][1]),
        );
      };
    let bays = 0;
    B.rows.forEach(([v, dir], i) => {
      const v0 = Math.min(v, v + dir * 5),
        v1 = v0 + 5,
        mid = i > 0 && i < B.rows.length - 1,
        c = block.filter((q) => q[2] < v1 && q[3] > v0).map((q) => [q[0], q[1]]);
      if (i < B.rows.length - 1 || B.rows.length === 1)
        for (const [a, e] of through) c.push(X ? [cx - e, cx - a] : [a, e]);
      let s = -U + (mid ? 5 : 0);
      const e = U - (mid ? 5 : 0);
      c.sort((a, d) => a[0] - d[0]).push([e, e]);
      for (const [a, d] of c) {
        const t = Math.min(a, e);
        if (t - s > 2.45) {
          const n = Math.floor((t - s) / 2.5 + 0.02),
            w = Math.min(2.7, (t - s) / n);
          at(this.mb, ox, 0, oz, yaw, () =>
            parkedCars(
              this.mb,
              s,
              s + n * w,
              v,
              0,
              { w, dir, fill, cars, hex: this.b.int < 0.3 ? 0xe3e3dc : 0xf8f8f4 },
              this.r,
              this.lod,
            ),
          );
          world(s, s + n * w, v0, v1);
          bays += n;
        }
        s = Math.max(s, d);
      }
    });
    for (const [a, e] of B.lanes) {
      world(-U, U, a, e);
      if (arrows && !this.lod)
        for (let u = -U + 5; u < U - 3; u += 13)
          at(this.mb, ox, MARK, oz, yaw, () => {
            this.mb.use(0xf8f8f4, M.PLAIN);
            const c = (a + e) / 2;
            if (block.some((q) => q[0] < u + 2 && q[1] > u - 1 && q[2] < c + 0.4 && q[3] > c - 0.4)) return;
            this.mb.box(u - 1, 0, c - 0.08, u + 0.6, 0, c + 0.08, 'Y');
            this.mb.tri([u + 0.6, 0, c + 0.32], [u + 1.5, 0, c], [u + 0.6, 0, c - 0.32]);
          });
    }
    return bays;
  }
  /** Bays entered straight from the street between x0 and x1; on raised lots the bays lie at street level. */
  direct(x0, x1, o = {}) {
    const n = Math.floor((x1 - x0) / 2.5 + 0.02);
    if (n < 1) return 0;
    const w = Math.min(2.75, (x1 - x0) / n),
      a = (x0 + x1 - n * w) / 2,
      D = 5.15,
      e = a + n * w;
    if (this.up) this.gates.push({ kind: 'sunk', x0: a - 0.1, x1: e + 0.1, depth: D });
    parkedCars(
      this.mb,
      a,
      e,
      this.Z - D,
      this.up ? -this.H : 0,
      { w, depth: 5, fill: 0.65, cars: RETAIL, ...o },
      this.r,
      this.lod,
    );
    this.claim(a - 0.12, this.Z - D - 0.05, e + 0.12, this.Z);
    return n;
  }
  face(v, s) {
    const k = this.vols.indexOf(v) + s;
    return (this.walls ||= {})[k] || (this.walls[k] = new Face(this, v, s));
  }
  /** Walls and roofs of all volumes. */
  build() {
    const { mb, lod, b } = this,
      up = (v) => (lod > 1 && !v.top && v.edge !== false ? 0.3 : 0),
      foot = (v) => v.y0 + (lod > 1 && this.vols.some((w) => up(w) && Math.abs(w.y1 - v.y0) < 0.01) ? 0.3 : 0),
      V = massing(this.vols.map((v) => ({ ...v, y0: lod > 1 && v.y0 === 0 ? -b.drop : foot(v), y1: v.y1 + up(v) })));
    for (const v of V)
      if (v.top) {
        v.roofs = [];
        v.edge = false;
      } // lod 2: walls end at half the parapet
    drawMass(mb, V, { mats: M.PLASTER, edge: { kind: 'coping', h: 0.6 } }, lod);
    for (const v of V) {
      if (v.top) topOf(mb, v, lod);
      if (v.y0 > 0.5 && !v.on && lod < 2)
        mb.use(mixHex(v.hex, 0xffffff, 0.2), M.PLASTER).box(v.x0, v.y0, v.z0, v.x1, v.y0, v.z1, 'y');
    }
    return this;
  }
  /** Standing sign: see pylon(). Keeps it inside the lot. */
  sign(x, z, p) {
    const w = p.kind === 'cube' ? p.w * 1.25 : p.kind === 'totem' ? p.w + 0.3 : p.w,
      T = p.kind === 'cube' ? p.w + 0.16 : 0.64,
      C = Math.abs(Math.cos(p.yaw)),
      s0 = Math.abs(Math.sin(p.yaw)),
      W = Math.max(C * w + s0 * T, p.kind === 'cube' ? C * T + s0 * T : 0) + 0.7,
      y = Math.max(s0 * w + C * T, p.kind === 'cube' ? (C + s0) * T : 0);
    x = clamp(x, -this.X + W / 2, this.X - W / 2);
    z = Math.min(z, this.Z - Math.max(0.65, y / 2 - 0.6));
    const s = p.kind === 'gate' ? [W, 0.6] : [Math.min(1.5, w + 0.2), 1.2];
    if (p.kind === 'cube' || p.kind === 'pole') {
      const cu = p.kind === 'cube',
        e = cu ? ((C + s0) * p.w * 1.25) / 2 + 0.1 : (C * w + s0 * T) / 2 + 0.1,
        f = cu ? e : (s0 * w + C * T) / 2 + 0.1;
      for (const v of this.vols)
        if (v.x0 < x + e && v.x1 > x - e && v.z0 < z + f && v.z1 > z - f)
          p = { ...p, h: Math.max(p.h, v.y1 + (v.top?.rise || 0) + 0.9 + p.w * (cu ? 1.3 : 1.9) + 0.6) };
      if (p.h > 21) return false;
    }
    /* the lantern hangs over a roof that reaches below it */ const hx = (C * w + s0 * T) / 2,
      hz = (s0 * w + C * T) / 2;
    if (p.kind === 'totem')
      x +=
        [0, 0.4, -0.4, 0.8, -0.8].find(
          (d) =>
            Math.abs(x + d) + hx < this.X - 0.08 &&
            !this.used.some(
              (q) => q[0] < x + d + hx + 0.05 && q[2] > x + d - hx - 0.05 && q[1] < z + hz && q[3] > z - hz,
            ),
        ) ?? 0;
    /* the whole width clear of posts */ const ok = this.put(x, z, s[0], s[1], () => pylon(this, x, z, p));
    if (ok && p.kind !== 'cube') this.claim(x - hx, z - hz, x + hx, z + hz);
    return ok;
  }
}
function topOf(mb, v, lod) {
  const { k, ...o } = v.top,
    q = [v.x0, v.z0, v.x1, v.z1, v.y1];
  if (k === 'gable') gableRoof(mb, ...q, o.rise, { gable: v.hex, ...o }, lod);
  else if (k === 'hip') hipRoof(mb, ...q, o.rise, o, lod);
  else if (k === 'barrel') barrelRoof(mb, ...q, { wall: v.hex, ...o }, lod);
  else if (k === 'shed') leanTo(mb, ...q, { wall: v.hex, ...o }, lod);
  else if (k === 'mansard') mansard(mb, ...q, { h: o.rise, wall: v.hex, ...o }, lod);
}

// ------------------------------------------------------------------------------------------------ signs, canopies, small things
/** A tall sign for drivers. p: kind 'pole' (boards on one or two posts) | 'cube' (four sided lantern on a mast) | 'totem' (slab from the ground) | 'gate' (wide board on two legs), h, w, hex, hex2, h1 / h2 (h slots), s (plate), yaw. */
function pylon(S, x, z, p) {
  const { mb, lod } = S,
    { h, w, hex, hex2 } = p,
    box = (y0, y1, W, D, c, id = M.PLAIN) => mb.use(c, id).box(-W / 2, y0, -D / 2, W / 2, y1, D / 2, 'xXyYzZ'),
    both = (fn, n = 2) => {
      for (let i = 0; i < n; i++) at(mb, 0, 0, 0, (i * TAU) / n, fn);
    },
    o = lod ? 0.1 : 0.03;
  const T = 0.34;
  at(mb, x, 0, z, p.yaw, () => {
    if (lod > 1) {
      const g = S.b.drop;
      if (p.kind === 'totem') mb.use(hex, M.PLAIN).cbox(0, -g, 0, w, h + g, 0.4, 'xXzZ');
      else {
        mb.use(hex, M.PLAIN).cbox(0, h - w * 0.9, 0, w, w * 0.9, p.kind === 'cube' ? w : 0.4, 'xXzZY');
        mb.use(0xc3ccd2, M.PLAIN).cbox(0, -g, 0, 0.35, h - w * 0.9 + g, 0.35, 'xXzZ');
      }
      return;
    }
    if (p.kind === 'totem') {
      mb.use(0xcfd5d8, M.CONCRETE).cbox(0, 0, 0, w + 0.3, 0.25, T + 0.3);
      mb.use(hex, M.METAL_PANEL).box(-w / 2, 0.25, -T / 2, w / 2, h, T / 2, 'xXYzZ');
      both(() => {
        const a = w * 0.84;
        let y = h - w * 0.08 - a;
        mb.sign('s', p.s, 0, y + a / 2, T / 2 + o, a, a);
        y -= 0.15;
        const k = a / 4;
        if (y - k > 0.6) {
          mb.sign('h', p.h1, 0, y - k / 2, T / 2 + o, a, k);
          y -= k + 0.15;
        }
        if (!lod && y > 1.2) {
          mb.use(hex2, M.PLAIN).box(-a / 2, 0.6, T / 2 + 0.022, a / 2, Math.min(y, 1.6), T / 2 + 0.022, 'Z');
        }
      });
      return;
    }
    if (p.kind === 'gate') {
      const H = w / 4 + 0.3;
      for (const e of [-1, 1])
        mb.use(0xc3ccd2, M.PLAIN).cyl(e * w * 0.36, 0, 0, 0.13, h - H, lod ? 5 : 8, { cap: false });
      box(h - H, h, w, T, hex);
      both(() => mb.sign('h', p.h1, 0, h - H / 2, T / 2 + o, w - 0.3, (w - 0.3) / 4));
      if (!lod) {
        box(h - H - 0.75, h - H - 0.15, w * 0.62, 0.2, hex2);
        both(() => mb.sign('h', p.h2, 0, h - H - 0.45, 0.13, 2 * 1.05, 0.52));
      }
      return;
    }
    if (p.kind === 'cube') {
      const H = w * 1.02;
      mb.use(p.mast ?? 0xe9ecee, M.PLAIN).cyl(0, 0, 0, 0.2, h - H - 0.2, lod ? 6 : 10, { cap: false, r1: 0.15 });
      box(h - H, h, w, w, hex);
      if (!lod) {
        box(h - H - 0.2, h - H, w * 0.7, w * 0.7, hex2);
        box(h, h + 0.12, w + 0.16, w + 0.16, hex2);
      }
      both(() => mb.sign('s', p.s, 0, h - H / 2, w / 2 + o, w * 0.9, w * 0.9), 4);
      const y = h - H - 0.55 - w / 4;
      if (y > 3.2) {
        box(y, y + w / 4 + 0.08, w * 1.25, 0.5, 0xf4f4f0);
        both(() => mb.sign('h', p.h1, 0, y + w / 8 + 0.04, 0.25 + o, w * 1.16, w * 0.27));
      }
      return;
    }
    const B = [
      ['s', p.s, w, w],
      ['h', p.h1, w, w / 4 + 0.06],
      ['h', p.h2, w * 0.94, w / 4],
      ['p', 0, w * 0.6, w * 0.3],
    ].slice(0, p.n ?? 3);
    if (p.wide) B[0] = ['h', p.h1, w, w * 0.3];
    let y = h;
    const two = w > 1.9;
    for (const [k, s, a, c] of B) {
      if (y - c < 2.8) break;
      y -= c;
      box(y, y + c, a, T, k === 'p' ? 0x2f7fc9 : k === 's' ? hex : 0xf4f4f0);
      both(() =>
        mb.sign(
          k === 'p' ? 's' : k,
          k === 'p' ? 0 : s,
          0,
          y + c / 2,
          T / 2 + o,
          k === 'h' ? Math.min(a - 0.08, c * 4.6) : k === 'p' ? c * 0.94 : a * 0.93,
          k === 'h' ? c - 0.08 : k === 'p' ? c * 0.94 : a * 0.93,
        ),
      );
      y -= 0.1;
    }
    mb.use(p.mast ?? 0xc3ccd2, M.PLAIN);
    for (const e of two ? [-1, 1] : [0])
      mb.cyl(e * w * 0.24, 0, 0, two ? 0.11 : 0.14, h - 0.3, lod ? 5 : 8, { cap: false });
    if (!lod) mb.use(0xcfd5d8, M.CONCRETE).cbox(0, 0, 0, Math.min(1.2, w), 0.3, 0.7);
  });
}
/** Pylon data for a trade. */
const pyl = (r, t, brand, o = {}) => {
  const T = TRADE[t],
    h = r.f(...(o.hs || [7, 11])),
    a = {
      kind: r.weighted(['pole', 'cube', 'totem', 'gate'], o.kinds || [4, 2, 1.2, 0.8]),
      hex: brand[0],
      hex2: brand[1],
      h1: o.h1 ?? r.pick(T.h),
      h2: r.pick(T.h),
      s: r.pick(T.s),
      yaw: r.pick([HALF, HALF, HALF * 0.75, 0.35, 0]),
      n: r.i(2, 4),
      wide: r.chance(0.25),
    };
  let w = r.f(1.7, 2.7);
  if (a.kind === 'totem') return { ...a, w: r.f(1.1, 1.7), h: h * 0.62 };
  if (a.kind === 'gate') return { ...a, w: r.f(3, 4.4), h: h * 0.75, yaw: r.pick([0, 0, 0.3]) };
  if (a.kind === 'cube') {
    w = r.f(1.6, 2.4);
    a.yaw = r.pick([0, HALF / 2]);
  }
  return { ...a, w, h };
};
/** Flat canopy on posts, lights below; the posts are claimed. back: leans on a wall behind (no back face). */
function canopy(
  S,
  x0,
  z0,
  x1,
  z1,
  y,
  { th = 0.4, hex = 0xe9ecee, col = 0xe3e6e6, back = true, n, fascia, posts = 'round' } = {},
) {
  const { mb, lod } = S;
  mb.use(hex, M.METAL_PANEL).box(x0, y, z0, x1, y + th, z1, lod > 1 ? 'YZ' : back ? 'xXyYZ' : 'xXyYZz');
  if (fascia && lod < 2) {
    const e = lod ? 0.1 : 0.04;
    mb.use(fascia, M.EMISSIVE, 40).box(x0 + 0.3, y + th * 0.25, z1 + e, x1 - 0.3, y + th * 0.6, z1 + e, 'Z');
  }
  const k = n ?? Math.max(2, Math.round((x1 - x0) / 5.5) + 1),
    rows = back ? [z1 - 0.4] : [z0 + 0.5, z1 - 0.5];
  for (const z of rows)
    for (let i = 0; i < k; i++) {
      const x = lerp(x0 + 0.4, x1 - 0.4, k > 1 ? i / (k - 1) : 0.5);
      if (S.used.some((q) => q[0] < x + 0.15 && q[2] > x - 0.15 && q[1] < z + 0.15 && q[3] > z - 0.15)) continue;
      S.claim(x - 0.2, z - 0.2, x + 0.2, z + 0.2);
      if (lod) continue;
      mb.use(col, posts === 'wood' ? M.WOOD : M.PLAIN);
      if (posts === 'round') mb.cyl(x, 0, z, 0.11, y, 8, { cap: false });
      else mb.cbox(x, 0, z, 0.2, y, 0.2, 'xXzZ');
    }
  if (!lod) {
    mb.use(0xfff0cc, M.EMISSIVE, 110);
    const m = clamp(Math.round((x1 - x0) / 3), 1, 12);
    for (let i = 0; i < m; i++) {
      const x = lerp(x0, x1, (i + 0.5) / m);
      mb.box(x - 0.45, y - 0.025, (z0 + z1) / 2 - 0.08, x + 0.45, y - 0.025, (z0 + z1) / 2 + 0.08, 'y');
    }
  }
}
/** Room behind an open front (x0..x1 at z of face f, d deep): show room without glass in its frame. inside(mb) draws in the wall frame, floor at y = 0.12, back wall at z = -d. lod 1, 2: pattern. */
function showroom(S, f, x0, x1, h, d, { hex = 0x8b99a8, wall = 0xf6f3ec, floor = 0xe2ded6, step = 2.8, inside } = {}) {
  f.claim(x0, x1, 0, h);
  f.run((mb, lod) => {
    mb.use(f.v.hex, f.v.mats?.f0 ?? M.PLASTER);
    if (lod) {
      mb.facade(x0, 0, x1, 0, lod > 1 ? -S.b.drop : 0, h, M.STORE_GLASS, 4, h, 0xe9eef2);
      return;
    }
    const y = 0.12;
    mb.use(floor, M.TILE_SMALL).box(x0, 0, -d, x1, y, 0, 'YZ');
    mb.use(wall, M.EMISSIVE, 30);
    hollow(mb, x0, y, -d, x1, h, 0, 'xXz');
    mb.use(0xe9ecee, M.PLAIN);
    hollow(mb, x0, y, -d, x1, h, 0, 'Y');
    mb.use(0xfff2d8, M.EMISSIVE, 150);
    const m = Math.max(1, Math.round((x1 - x0) / 3));
    for (let i = 0; i < m; i++) {
      const x = lerp(x0, x1, (i + 0.5) / m);
      mb.box(x - 0.1, h - 0.03, -d * 0.8, x + 0.1, h - 0.03, -0.6, 'y');
    }
    mb.use(hex, M.PLAIN);
    const n = Math.max(1, Math.round((x1 - x0) / step));
    for (let i = 0; i <= n; i++) {
      const x = clamp(lerp(x0, x1, i / n), x0 + 0.05, x1 - 0.05);
      mb.box(x - 0.05, y, -0.12, x + 0.05, h - 0.08, 0.05, 'xXzZ');
    }
    mb.box(x0, h - 0.08, -0.11, x1, h, 0.06, 'yYzZ');
    mb.box(x0, 2.45, -0.08, x1, 2.52, 0.02, 'yYzZ');
    inside?.(mb, y);
  });
}
/** Solid of revolution, profile [[r, y], ...] from below. */
function lathe(mb, x, y, z, P, seg = 10) {
  for (let i = 0; i < P.length - 1; i++)
    if (P[i + 1][1] > P[i][1] + 1e-4)
      mb.cyl(x, y + P[i][1], z, P[i][0], P[i + 1][1] - P[i][1], seg, { r1: P[i + 1][0], cap: i === P.length - 2 });
}
const mast = (S, x, z, h = 6.5) =>
  S.put(x, z, 0.4, 0.4, () => {
    const { mb, lod } = S;
    if (lod) return;
    mb.use(0xb9c4cc, M.PLAIN).cyl(x, 0, z, 0.08, h, 6, { r1: 0.05 });
    mb.cbox(x, 0, z, 0.3, 0.12, 0.3);
    mb.use(0xc9d2d8, M.PLAIN).cbox(x, h - 0.12, z - 0.5, 0.3, 0.1, 1.1, 'xXYzZ');
    mb.use(0xfff0cc, M.EMISSIVE, 120).cbox(x, h - 0.12, z - 0.65, 0.26, 0, 0.7, 'y');
  });
/** Row of nested shopping carts along z, handles towards +z. */
function carts(S, x, z, n = 5) {
  const w = 0.7,
    d = 1.1 + n * 0.28;
  return S.put(x, z, w + 0.5, d, () => {
    const { mb, lod } = S;
    if (lod) return;
    mb.use(0x8b99a8, M.PLAIN);
    for (const e of [-1, 1]) {
      beam(mb, [x + e * 0.52, 0.55, z - d / 2 + 0.1], [x + e * 0.52, 0.55, z + d / 2 - 0.1], 0.05, 0.05);
      for (const t of [-1, 1]) mb.cbox(x + e * 0.52, 0, z + t * (d / 2 - 0.15), 0.05, 0.53, 0.05, 'xXzZ');
    }
    for (let i = 0; i < n; i++) {
      const a = z - d / 2 + 0.25 + i * 0.28;
      mb.use(0xc9d2d8, M.PLAIN);
      mb.quad([x - 0.22, 0.42, a], [x + 0.22, 0.42, a], [x + 0.28, 0.92, a + 0.08], [x - 0.28, 0.92, a + 0.08]);
      if (i === n - 1) {
        mb.use(0xc9d2d8, M.MESH).box(x - 0.26, 0.42, a, x + 0.26, 0.88, a + 0.72, 'xXZ');
      }
      mb.use(0xe5522f, M.PLAIN).box(x - 0.29, 0.94, a + 0.72, x + 0.29, 0.99, a + 0.76, 'xXyYzZ');
    }
  });
}
/** Transformer cubicle, propane bottles, bins and air conditioners in the strips behind and beside the shop. */
function service(S, q, { n = 4, big = false } = {}) {
  const Z = -S.Z,
    r = S.q,
    back = { x0: q.x0, x1: q.x1, z0: Z + 0.45, z1: q.z0 - 0.3 },
    sl = { x0: -S.X + 0.45, x1: q.x0 - 0.3, z0: q.z0, z1: q.z1 - 1 },
    sr = { x0: q.x1 + 0.3, x1: S.X - 0.45, z0: q.z0, z1: q.z1 - 1 },
    L = [back, sl, sr].filter((a) => a.x1 - a.x0 > 0.7 && a.z1 - a.z0 > 0.7),
    { mb, lod } = S;
  if (!L.length) return;
  for (let i = 0; i < n; i++) {
    const a = L[i % L.length],
      t = a.x1 - a.x0 >= a.z1 - a.z0,
      k = r.i(0, 4),
      W = t ? a.x1 - a.x0 : a.z1 - a.z0,
      D = t ? a.z1 - a.z0 : a.x1 - a.x0,
      go = (w, d, fn) =>
        D >= d && W > w && S.some(a, 1, t ? w : d, t ? d : w, (x, z) => at(mb, x, 0, z, t ? 0 : HALF, fn));
    if (k === 0)
      go(big ? 3.4 : 1.9, 1.25, () => {
        if (lod > 1) return;
        const w = big ? 3.2 : 1.7;
        mb.use(0xe3e4da, M.METAL_PANEL).cbox(0, 0.15, 0, w, 2, 1);
        if (lod) return;
        mb.use(0xcfd5d8, M.CONCRETE).cbox(0, 0, 0, w + 0.2, 0.15, 1.2);
        mb.use(0xf2c33c, M.PLAIN).box(-0.2, 1.4, 0.522, 0.2, 1.65, 0.522, 'Z');
        mb.use(0x7f8c98, M.PLAIN).box(-0.012, 0.2, 0.522, 0.012, 1.3, 0.522, 'Z');
      });
    else if (k === 1)
      go(2, 0.7, () => {
        if (lod) return;
        mb.use(0xc9ced2, M.PLAIN);
        for (let j = 0; j < 4; j++) {
          mb.cyl(-0.72 + j * 0.48, 0, 0, 0.19, 1.15, 8);
          mb.cyl(-0.72 + j * 0.48, 1.15, 0, 0.09, 0.13, 6);
        }
      });
    else if (k === 2)
      go(2.2, 1.6, () => {
        if (!lod) trashCorner(mb, -1.05, -0.75, 2.1, 1.5, 0, {}, r);
        else r.uint();
      });
    else if (k === 3) go(big ? 4.4 : 2.3, 0.85, () => hvacRow(mb, 0, 0, 0, { n: big ? 4 : 2 }, lod));
    else go(1.2, 0.65, () => acUnit(mb, 0, 0, -0.2, { foot: true, w: 0.9, h: 0.9 }, lod));
  }
}
/** Drives, bays, pylon, light masts and pavement round the shop of plan P. o: sign (pylon data), fill, cars, walk (paving), mastN. */
function forecourt(S, P, { sign, fill = 0.4 + 0.35 * S.b.int, cars = RETAIL, walk = 'paving', wide = 6 } = {}) {
  const { X, Z, b } = S,
    { q, mode, s, ap } = P,
    r = S.r,
    e = r.chance(0.5) ? 1 : -1;
  S.area(q.x0 - 0.6, q.z1, q.x1 + 0.6, q.z1 + ap, walk);
  if (mode === 'front') {
    const two = b.w > 40,
      g = S.drive(e * (X - wide / 2 - 0.7), wide),
      G = [g];
    if (two) G.push(S.drive(-e * (X - wide / 2 - 0.7), wide));
    if (sign) S.sign(g - e * (wide / 2 + 1.1), Z - 1.4, sign);
    S.steps(-e * (two ? 2 : X - 1.4));
    P.doorX = clamp(P.doorX ?? 0, q.x0 + 2, q.x1 - 2);
    const top = Z - (S.up ? Math.max(1.2, S.rd - 5) : 1.2);
    P.bays = S.park({ x0: -X + 0.55, x1: X - 0.55, z0: q.z1 + ap, z1: Math.min(top, Z - 1.2) }, 'f', {
      fill,
      cars,
      through: G.map((x) => [x - wide / 2, x + wide / 2]),
    });
    mast(S, -e * (X - 0.45), Z - 0.7);
  } else if (mode === 'side') {
    const R = s < 0 ? { x0: q.x1 + ap, x1: X - 0.55 } : { x0: -X + 0.55, x1: q.x0 - ap },
      L = R.x1 - R.x0,
      ln = bands(L).lanes[0];
    S.drive(s < 0 ? R.x1 - (ln[0] + ln[1]) / 2 : R.x0 + (ln[0] + ln[1]) / 2, Math.min(wide, 6));
    const ex = s < 0 ? q.x1 : q.x0;
    if (s < 0) S.area(q.x1, q.z0 - 0.4, q.x1 + ap, q.z1 + ap, walk);
    else S.area(q.x0 - ap, q.z0 - 0.4, q.x0, q.z1 + ap, walk);
    const fx = s < 0 ? [-X, q.x1 + ap] : [q.x0 - ap, X],
      fz = q.z1 + ap;
    if (Z - fz > 2.6 && b.w > 26) {
      S.area(fx[0], q.z1, fx[1], fz, walk);
      S.area(fx[0], fz, fx[1], Z, 'grass');
      P.lawn = { x0: fx[0] + 0.5, x1: fx[1] - 0.6, z0: fz + 0.2, z1: Z - 1.2 };
    } else S.area(fx[0], q.z1, fx[1], Z, walk);
    if (sign) S.sign(ex + s * 1.2, Z - 1.3, sign);
    S.steps(s * (X - 2.4));
    P.bays = S.park({ ...R, z0: -Z + 0.6, z1: Z - (S.up ? Math.max(1.3, S.rd) : 1.3) }, s < 0 ? 'r' : 'l', {
      fill,
      cars,
    });
    mast(S, s < 0 ? X - 0.45 : -X + 0.45, Z - 0.7);
    S.lawn = P.lawn;
  } else if (mode === 'direct') {
    const k = b.w > 9 ? 2.1 : 0;
    S.steps(s * (X - 1 - (k ? 0 : 0.2)), 1.3);
    if (sign && k) S.sign(s * (X - 0.95), Z - 1.1 - (S.up ? 1.6 : 0), sign);
    const a = -X + 0.5 + (s < 0 ? k : 0),
      c = X - 0.5 - (s > 0 ? k : 0);
    P.bays = S.direct(a, c, { fill, cars });
    if (S.up) S.claim(a, Z - 6.2, c, Z - 5.2);
  } else {
    if (sign) S.sign(s * (X - 0.9), Z - 1, { ...sign, w: Math.min(sign.w, 1.7) });
    S.steps(0);
  }
}
/** Row of n banners on poles, prints of the trade of the shop (FLAGS) or plain in its colours with a plate. */
function banners(S, x, z, n, gap) {
  const { mb, lod, r } = S,
    F = FLAGS[S.trade],
    v = r.pick(F || [0]),
    s = r.pick(TRADE[S.trade]?.s || [0]),
    c = S.brand || [0x3f9a78, 0xf8f4ea],
    h = 2.6,
    w = 0.46;
  if (lod) return;
  for (let i = 0; i < n; i++)
    at(mb, x + (i - (n - 1) / 2) * gap, 0, z, ((i * 7 + v + s) % 5) * 0.1 - 0.2, () => {
      mb.use(0xe9ecee, M.PLAIN).cyl(0, 0, 0, 0.02, h, 4);
      mb.cbox(0, 0, 0, 0.3, 0.1, 0.3);
      mb.box(0, h - 0.06, -0.012, w + 0.04, h - 0.035, 0.012, 'xXyYzZ');
      for (const e of [0, 1])
        at(mb, w / 2 + 0.025, 0, 0, e * Math.PI, () => {
          if (F) {
            mb.sign('v', v, 0, h - 0.07 - w * 2, 0, w, w * 4);
            return;
          }
          mb.use(c[i % 2 && c[1] !== 0xf8f4ea ? 1 : 0], M.PLAIN).box(
            -w / 2,
            h - 0.07 - w * 4,
            0,
            w / 2,
            h - 0.07,
            0,
            'Z',
          );
          mb.use(0xf8f6f0, M.PLAIN).box(-w * 0.32, h - w * 3.7, 0.022, w * 0.32, h - w * 1.35, 0.022, 'Z');
          mb.sign('s', s, 0, h - 0.07 - w * 0.62, 0.03, w * 0.8, w * 0.8);
        });
    });
}
/** Planting or railing along the street where nothing else stands, fence at the other sides, slab. */
function finish(S, { edge = 'bed', border = 'mesh', h, ground = 'asphalt', hex, trees = 0.5, kind = 'round' } = {}) {
  const { X, Z, mb, lod, b, r } = S,
    c = S.used
      .filter((q) => q[3] > Z - 1.12 && q[1] < Z)
      .map((q) => [q[0], q[2]])
      .sort((a, d) => a[0] - d[0]);
  let s = -X + 0.42;
  c.push([X - 0.3, X]);
  for (const [a, d] of c) {
    const e = a - 0.12;
    if (e - s > 1.3) {
      const L = e - s,
        n = Math.round((L / 6) * trees);
      if (edge === 'bed') plantBed(mb, s, Z - 1.02, e, Z - 0.14, 0, { trees: n, kind, h: [2, 2.75] }, r, lod);
      else if (edge === 'hedge')
        fence(
          mb,
          [
            [s + 0.35, Z - 0.52],
            [e - 0.35, Z - 0.52],
          ],
          0,
          { kind: 'hedge', h: 0.85 },
          lod,
        );
      else if (edge === 'pipe')
        fence(
          mb,
          [
            [s + 0.05, Z - 0.3],
            [e - 0.05, Z - 0.3],
          ],
          0,
          { kind: 'pipe', h: 0.8, hex: 0xf2f2ee },
          lod,
        );
      else if (edge === 'flags') {
        const m = Math.min(6, Math.floor(L / 1.2));
        banners(S, (s + e) / 2 - 0.2, Z - 0.76, m, clamp(L / (m + 0.6), 1, 3));
      }
      S.claim(s, Z - 1.02, e, Z - 0.1);
    }
    s = Math.max(s, d + 0.12);
  }
  if (S.lawn) {
    S.some(S.lawn, 5, 1.6, 1.6, (x, z) => yardTree(mb, x, 0, z, r.f(2.8, 4.6), { kind }, r, lod), r);
    S.some(S.lawn, 4, 1.8, 0.8, (x, z) => prop(mb, 'flowerbed', x, 0, z));
  }
  if (ground === 'asphalt' || ground === 'gravel') {
    const n = clamp(Math.round((b.w * b.d) / 260), 1, 9);
    for (let i = 0; i < n; i++) {
      const e = r.chance(0.5) ? 1 : -1,
        z = r.f(-Z + 1.6, Z - 2.6),
        x = e * (X - r.pick([1.5, 1.5, 1.5, r.f(1.5, X)])),
        t = r.f(2.8, 4.2);
      S.put(x, z, 1.5, 1.5, () => {
        plantBed(mb, x - 0.65, z - 0.65, x + 0.65, z + 0.65, 0, { trees: 0 }, r, lod ? 2 : 0);
        yardTree(mb, x, 0.2, z, t, { kind }, r, lod === 1 && i % 3 ? 2 : lod);
      });
    }
  }
  const L = b.flags & BFLAG.SIDE_L,
    R = b.flags & BFLAG.SIDE_R;
  if (border !== 'none')
    fenceLot(
      mb,
      b,
      {
        kind: border,
        h: h ?? (border === 'mesh' ? 1.5 : 1.2),
        sides: L && R ? 'b' : L ? 'rb' : R ? 'bl' : 'rbl',
        inset: border === 'hedge' ? 0.36 : 0.2,
      },
      lod,
    );
  lotLife(b, mb, lod, {
    kind: ground,
    hex: hex ?? (ground === 'asphalt' ? mixHex(0x9aa1ab, 0xb9b8b4, (hashN(b.seed, 7) % 100) / 160) : undefined),
    yards: S.areas,
    footprint: S.foot,
    front: S.gates.length
      ? S.gates
      : { kind: 'steps', x0: -0.8, x1: 0.8, maxDepth: Math.max(1, Z - (S.vols[0]?.z1 ?? 0) - 0.6) },
    rim: false,
  });
}
/** People, bicycles and machines on the pavement in front of the shop. */
function street(S, q, ap, { bikes = 0.6, vend = 0.6, people = 2 } = {}) {
  const r = S.r,
    z = q.z1 + 0.6;
  for (let i = 0; i < 2; i++) {
    const v = r.chance(vend),
      x = r.f(q.x0 + 1, q.x1 - 1),
      k = r.pick(['vending_machine', 'vending_blue', 'vending_pair']);
    if (v && i === 0)
      S.put(x, q.z1 + 0.62, k === 'vending_pair' ? 2.4 : 1.3, 0.95, () => prop(S.mb, k, x, 0, q.z1 + 0.6));
    const w = r.chance(bikes),
      n = r.i(2, 6),
      y = r.f(q.x0 + 2, q.x1 - 2);
    if (w && i)
      S.put(y, q.z1 + 1.05, n * 0.6 + 0.2, 1.9, () =>
        bikeShed(S.mb, y - n * 0.3 - 0.1, y + n * 0.3 + 0.1, q.z1 + 0.1, 0, { roofed: false }, r, S.lod),
      );
  }
  for (let i = 0; i < people; i++) {
    const x = r.f(q.x0, q.x1),
      k = r.pick([
        'person_shopper',
        'person_housewife',
        'person_casual_f',
        'person_polo',
        'person_youth',
        'person_oldman',
        'person_stroller',
        'person_child_red',
      ]),
      a = r.f(0, TAU);
    if (S.free(x - 0.35, z + ap - 1.4, x + 0.35, z + ap - 0.7)) prop(S.mb, k, x, 0, z + ap - 1.05, a);
  }
}
/** Far record from the volumes of a plan. */
const farOf = (P) => ({
  color: P.hex,
  roof: P.roof,
  fac: P.fac ?? FAR.PLAIN,
  boxes: P.vols
    .map((v) => [
      (v.x0 + v.x1) / 2,
      (v.z0 + v.z1) / 2,
      v.x1 - v.x0,
      v.z1 - v.z0,
      v.y0 > 0.5 && !v.on ? 0 : v.y0,
      v.y1 + (v.top ? v.top.rise * 0.55 : 0),
    ])
    .sort((a, b) => b[2] * b[3] * (b[5] - b[4]) - a[2] * a[3] * (a[5] - a[4]))
    .slice(0, 3),
});
/** One archetype: plan(b, rng) and draw(S, P). */
const make = (o, plan, draw) => ({
  ...o,
  build(b, mb, lod, rng) {
    const P = plan(b, rng),
      S = new Site(b, mb, lod, rng, P.vols);
    S.trade = o.trade;
    S.brand = P.brand;
    draw(S, P, mb, lod);
    S.build();
  },
  far(b, rng) {
    return farOf(plan(b, rng));
  },
});
const flat = (S, v, o = {}) =>
  roofClutter(
    S.mb,
    v.x0,
    v.z0,
    v.x1,
    v.z1,
    v.y1,
    S.r,
    { density: 0.35, house: false, home: false, solar: S.r.chance(0.3), hex: v.hex, ...o },
    S.lod,
  );

// ------------------------------------------------------------------------------------------------ cladding, shared store parts
/** Lines of the cladding of a big wall, drawn last: 'ribs' | 'bands' | 'panels' | 'none'. */
function clad(f, kind, hex, y0 = f.y0 + 0.02) {
  const L = f.L,
    H = f.y1 - y0;
  if (kind === 'ribs') {
    const n = Math.max(2, Math.round(L / 5));
    for (let i = 0; i <= n; i++) {
      const x = clamp((L * i) / n, 0.25, L - 0.25);
      f.put(x, y0, 0.3, H - 0.1, 0.14, (mb, lod) => {
        if (lod < 2) mb.use(hex, M.METAL_PANEL).box(x - 0.14, y0, 0, x + 0.14, f.y1 - 0.06, lod ? 0.1 : 0.13, 'xXYZ');
      });
    }
  } else if (kind === 'bands') {
    f.bar(f.y1 - 0.75, f.y1 - 0.25, hex, 0.06);
    f.bar(f.y1 - 1.1, f.y1 - 0.92, mixHex(hex, 0xffffff, 0.5), 0.06);
  } else if (kind === 'base') f.bar(y0, y0 + 0.9, hex, 0.06, M.TILE_SMALL);
  else if (kind === 'panels') {
    const n = Math.max(2, Math.round(L / 3.4));
    for (let i = 0; i < n; i++)
      if ((i * 7 + f.S.b.seed) % 3 === 0) {
        const a = (L * i) / n + 0.12,
          e = (L * (i + 1)) / n - 0.12,
          y = y0 + H * (0.35 + ((i * 5) % 4) * 0.08);
        f.put((a + e) / 2, y, e - a, H * 0.24, 0.05, (mb, lod) =>
          mb
            .use(i % 2 ? hex : mixHex(hex, 0xffffff, 0.45), M.METAL_PANEL)
            .box(a, y, 0, e, y + H * 0.24, lod > 1 ? 0.3 : lod ? 0.1 : 0.05, lod > 1 ? 'Z' : 'xXyYZ'),
        );
      }
  }
}
/** Cars on the roof between marked bays, with the house where the ramp comes up. */
function roofPark(S, v) {
  const { mb, lod, r } = S,
    y = v.y1,
    w = v.x1 - v.x0 - 3,
    d = v.z1 - v.z0 - 2,
    x0 = v.x0 + 1.5,
    hx = r.chance(0.5) ? v.x0 + 4 : v.x1 - 4,
    B = bands(d);
  const k = [r.uint(), r.uint(), r.uint(), r.uint(), r.uint(), r.uint()];
  if (d < 11 || w < 14) return;
  mb.use(mixHex(v.hex, 0xffffff, 0.3), M.PLASTER).box(hx - 2.6, y, v.z0 + 0.7, hx + 2.6, y + 2.7, v.z0 + 6.2, 'xXzZY');
  if (!lod) {
    mb.use(0x5b6884, M.PLAIN).box(hx - 2.1, y, v.z0 + 6.22, hx + 2.1, y + 2.2, v.z0 + 6.22, 'Z');
    mb.use(0xf2c33c, M.PLAIN).box(hx - 2.1, y + 2.24, v.z0 + 6.23, hx + 2.1, y + 2.45, v.z0 + 6.23, 'Z');
    mb.sign('s', 0, hx + 1.9, y + 3.3, v.z0 + 5, 1, 1);
    mb.use(0x8b99a8, M.PLAIN).cbox(hx + 1.9, y + 2.7, v.z0 + 4.95, 0.08, 1, 0.06, 'xXzZY');
  }
  if (lod < 2)
    B.rows.slice(0, 4).forEach(([a, dir], i) => {
      const z = v.z1 - 1 - a,
        last = v.z1 - 1 - a - 5 * dir < v.z0 + 6.8,
        hw = last ? 3 : 0,
        q = new Rng(k[i]);
      if (hx < (v.x0 + v.x1) / 2)
        parkedCars(
          mb,
          x0 + (hw ? 5.4 : 0),
          x0 + w,
          z,
          y,
          { dir: -dir, fill: 0.35, stops: false, cars: RETAIL },
          q,
          lod,
        );
      else
        parkedCars(
          mb,
          x0,
          x0 + w - (hw ? 5.4 : 0),
          z,
          y,
          { dir: -dir, fill: 0.35, stops: false, cars: RETAIL },
          q,
          lod,
        );
    });
}
/** Piles of soil bags, pots, planks or boxes on a pallet, footprint 1.2 x 1. */
function pallet(S, x, z, k) {
  const { mb, lod, q } = S;
  if (lod) return;
  mb.use(0xc79a6c, M.WOOD).cbox(x, 0, z, 1.15, 0.13, 0.95);
  const c = q.pick([
    [0xf2d95c, 0x8f6a4a],
    [0x8cc66e, 0xf4f1ea],
    [0xd98b66, 0xe9d9c3],
    [0x9cc7ea, 0xf4f1ea],
    [0xb39a7a, 0xe5836a],
  ]);
  if (k < 2) {
    const n = q.i(2, 6);
    for (let i = 0; i < n; i++)
      mb.use(c[i % 2], M.PLAIN).cbox(
        x,
        0.13 + i * 0.15,
        z,
        1.02 + (i % 2) * 0.07,
        0.15,
        0.82 + (i % 2) * 0.05,
        i === n - 1 ? 'xXzZY' : 'xXzZ',
      );
  } else if (k === 2) {
    for (let i = 0; i < 6; i++) {
      const X = x - 0.36 + (i % 3) * 0.36,
        Z = z - 0.2 + Math.floor(i / 3) * 0.42;
      mb.use(i % 2 ? 0xc98468 : 0xb9795a, M.PLAIN).cyl(X, 0.13, Z, 0.11, 0.32, 7, { r1: 0.16 });
    }
  } else
    for (let i = 0; i < 3; i++)
      mb.use(i % 2 ? 0xd3ae82 : c[1], M.PLAIN).box(
        x - 0.52 + i * 0.36,
        0.13,
        z - 0.4,
        x - 0.2 + i * 0.36,
        0.55 + 0.2 * ((i * 2) % 3),
        z + 0.38,
        'xXzZY',
      );
}
/** Table with rows of potted flowers, l long along x (or z when turned). */
function flowerTable(S, x, z, l, turn = false) {
  const { mb, lod, q } = S,
    C = [0xf2a9c0, 0xf7e07a, 0xe5627a, 0xfafaf5, 0xc9a0e0, 0xef8a4a, 0x8cc66e];
  if (lod) {
    if (lod < 2)
      at(mb, x, 0, z, turn ? HALF : 0, () => {
        mb.use(0x8cc66e, M.LEAVES).cbox(0, 0, 0, l, 0.8, 1.1);
      });
    return;
  }
  at(mb, x, 0, z, turn ? HALF : 0, () => {
    mb.use(0xb98a5e, M.WOOD).cbox(0, 0.5, 0, l, 0.07, 1.15, 'xXyYzZ');
    for (const e of [-1, 1]) mb.cbox(e * (l / 2 - 0.2), 0, 0, 0.1, 0.5, 0.9, 'xXzZ');
    const n = Math.max(2, Math.round(l / 0.55));
    for (let i = 0; i < n; i++) {
      const c = q.pick(C),
        X = -l / 2 + ((i + 0.5) * l) / n;
      for (const Z of [-0.28, 0.28]) {
        mb.use(0x5ba35a, M.LEAVES).cyl(X, 0.57, Z, 0.16, 0.14, 5, { r1: 0.24, cap: false });
        mb.use(c, M.LEAVES).sphere(X, 0.7, Z, 0.25, 5, 2, { half: true, sy: 0.7 });
      }
    }
  });
}
const lot = (b, r, o, col = {}) => {
  const hex = vary(r, r.pick(col.hex || LIGHT), 0.04),
    roof = vary(r, r.pick(col.roof || ROOFS), 0.04),
    brand = r.pick(BRAND);
  return { hex, roof, brand, ...layout(b, r, o) };
};
const mid = (q) => (q.x0 + q.x1) / 2;

// ------------------------------------------------------------------------------------------------ restaurants
const famires = make(
  {
    id: 'su_famires',
    trade: 'dine',
    zh: '家庭餐厅',
    zones: { SUBURB: 1, MIXED: 0.4 },
    w: [17, 46],
    d: [17, 46],
    floors: [1, 2],
    floorH: 4,
    int: [0.05, 0.9],
    slope: false,
  },
  (b, r) => {
    const P = lot(b, r, { W: [11, 25], D: [8, 15], k: [0.5, 0.42], modes: { side: 1.3 } }),
      { q } = P,
      kd =
        b.floors > 1
          ? q.z1 - q.z0 > 9 && r.chance(0.6)
            ? 'pile'
            : 'upper'
          : r.pick(['skirt', 'chalet', 'tower', 'skirt', 'shed']),
      W = q.x1 - q.x0,
      D = q.z1 - q.z0,
      e = r.chance(0.5) ? 1 : -1,
      tile = r.pick(TILES),
      dx = mid(q) + e * W * r.f(0.12, 0.32),
      H = r.f(3.4, 3.9);
    Object.assign(P, { kd, e, tile, dx, H, fac: FAR.RIBBON });
    if (kd !== 'pile' && kd !== 'upper') P.roof = tile;
    if (kd === 'pile') {
      const hx = e > 0 ? [q.x1 - 4, q.x1] : [q.x0, q.x0 + 4],
        h = { x0: hx[0], x1: hx[1], z0: q.z0, z1: q.z1 };
      P.vols = [
        vol(q, 3.1, 7.2, { hex: P.hex, roof: P.roof }),
        vol(cut(h, 0.25, 0.25, 0.25, 0.25), 0, 3.1, { hex: P.brand[0] }),
      ];
      P.hall = P.vols[1];
      P.ap = Math.min(P.ap, 1.4);
    } else if (kd === 'upper') {
      P.vols = [
        vol(q, 0, 7.4, { hex: P.hex, roof: P.roof }),
        { x0: dx - 2, x1: dx + 2, z0: q.z1, z1: q.z1 + 0.9, y0: 0, y1: 8.6, hex: P.brand[0], roof: P.roof },
      ];
    } else {
      const pr = Math.min(1.5, P.ap - 0.3),
        en = { x0: dx - 2, x1: dx + 2, z0: q.z1, z1: q.z1 + pr };
      if (kd === 'tower')
        P.vols = [
          vol(q, 0, H + 0.4, { hex: P.hex, roof: (P.roof = r.pick(ROOFS)) }),
          { ...en, x0: dx - 1.7, x1: dx + 1.7, y0: 0, y1: H + r.f(2.6, 4), hex: P.brand[0], roof: P.roof },
        ];
      else {
        const top =
          kd === 'skirt'
            ? { k: 'mansard', rise: 1.7, inset: 1.5, hex: tile, dormers: '' }
            : kd === 'chalet'
              ? { k: 'gable', rise: Math.min(3.6, D * r.f(0.25, 0.36)), axis: 'x', over: 0.6, hex: tile }
              : { k: 'shed', high: 'f', rise: 1.5, hex: tile, over: 0.5 };
        P.vols = [
          vol(q, 0, H, { hex: P.hex, top }),
          {
            ...en,
            y0: 0,
            y1: H + (kd === 'shed' ? -0.35 : -0.3),
            hex: P.hex,
            top: { k: 'gable', rise: 1.5, axis: 'z', over: 0.35, hex: tile },
          },
        ];
        if (kd !== 'skirt') P.vols[1].top.rise = 1.15;
      }
    }
    return P;
  },
  (S, P, mb, lod) => {
    const { r, q: s } = S,
      { q, brand, kd } = P,
      p = pyl(r, 'dine', brand, { hs: [7.5, 12] }),
      main = P.vols[0],
      en = P.vols[1],
      f = S.face(main, 'f'),
      trim = r.chance(0.5) ? brand[0] : undefined,
      awn = r.chance(0.4),
      full = r.chance(0.35);
    forecourt(S, P, { sign: p });
    const F2 = main.y0 > 1 ? main.y0 : main.y0;
    if (kd === 'pile') {
      const h = P.hall;
      f.board((main.x1 - main.x0) / 2, main.y1 - 1.35, 5, 1.15, p.h1, { hex: brand[0], lamps: true });
      f.glass(0.5, f.L - 0.5, F2 + 0.95, F2 + 2.5, { hex: 0x8b99a8, glass: 0xf0e4c8 });
      for (const e of 'lr') {
        const g = S.face(main, e);
        g.glass(0.6, g.L - 0.6 - (g.L > 9 ? 3 : 0), F2 + 0.95, F2 + 2.5, { glass: 0xf0e4c8 });
      }
      f.bar(F2 + 0.02, F2 + 0.6, brand[0], 0.07);
      S.face(main, 'b').life(5, { doors: 0 });
      S.face(h, 'f').entry(1.75, 1.8, 2.3, { hex: 0xf4f4f0 });
      S.face(h, P.e > 0 ? 'l' : 'r').life(3, { doors: 1 });
      const a = P.e > 0 ? q.x0 + 0.6 : h.x1 + 0.7,
        c = P.e > 0 ? h.x0 - 0.7 : q.x1 - 0.6,
        n = Math.floor((c - a) / 2.6);
      parkedCars(mb, a, a + n * 2.6, q.z0 + 0.7, 0, { fill: 0.6, cars: RETAIL }, r, lod);
      S.claim(q.x0, q.z0, q.x1, q.z1);
      if (lod < 2)
        for (let i = 0; i <= n; i += 2)
          for (const z of [q.z0 + 0.45, q.z1 - 0.45]) {
            mb.use(0xdde2e5, M.CONCRETE).cbox(a + i * 2.6, 0, z, 0.4, 3.1, 0.4, 'xXzZ');
            if (!lod) mb.use(0xf2c33c, M.PLAIN).cbox(a + i * 2.6, 0, z, 0.46, 0.9, 0.46);
          }
    } else {
      const g = S.face(en, 'f'),
        w = g.L / 2;
      g.entry(w, 1.9, 2.25, { hex: 0xf4f4f0 });
      if (kd === 'tower' || kd === 'upper') {
        g.plate(w, en.y1 - 2.35, 2, p.s);
        g.board(w, 2.75, 2.9, 0.75, p.h1, { hex: brand[1] });
      } else g.board(w, 2.55, 2.4, 0.55, p.h1, { hex: 0xf8f4ea, d: 0.1 });
      if (kd !== 'tower')
        f.board(
          P.dx > mid(q) ? f.L * 0.25 : f.L * 0.75,
          P.H - 0.78 + (kd === 'upper' ? 3.8 : 0),
          Math.min(4, f.L * 0.36),
          0.7,
          p.h1,
          { hex: brand[0], lamps: kd === 'upper' },
        );
      for (const e of ['f', 'l', 'r']) {
        const c = S.face(main, e),
          n = Math.max(1, Math.floor((c.L - 0.8) / 2.7)),
          L = e === 'f' ? c.L : c.L * 0.62,
          a = e === 'l' ? c.L - L : 0;
        if (full && e === 'f') {
          c.glass(0.5, P.dx - 2.3 - q.x0, 0.02, 2.45, { dado: brand[0], hex: 0xf4f4f0, glass: 0xf0e4c8 });
          c.glass(P.dx + 2.3 - q.x0, c.L - 0.5, 0.02, 2.45, { dado: brand[0], hex: 0xf4f4f0, glass: 0xf0e4c8 });
        } else
          c.row(
            e === 'f' ? n : Math.floor(n * 0.62),
            0.75,
            1.95,
            1.65,
            { kind: 'fixed', nx: 2, glass: 0xf6e6c8, trim },
            a + 0.4,
            a + L - 0.4,
          );
        if (kd === 'upper') c.glass(0.6, c.L - 0.6, 4.35, 6.1, { ny: 1, glass: 0xf0e4c8 });
      }
      if (awn && !full && !lod)
        for (let i = 0, c = S.face(main, 'f'), n = Math.max(1, Math.floor((c.L - 0.8) / 2.7)); i < n; i++) {
          const x = lerp(0.4, c.L - 0.4, (i + 0.5) / n);
          c.put(x, 2.72, 2.15, 0.4, 0.75, (m, l) =>
            awning(
              m,
              x - 1.05,
              x + 1.05,
              3.1,
              0,
              { depth: 0.7, drop: 0.32, hex: brand[0], stripes: i % 2 === 0, valance: 0.05 },
              l,
            ),
          );
        }
      f.bar(0.02, 0.5, mixHex(P.hex, 0xb9695a, 0.45), 0.05, M.BRICK);
      if (kd === 'chalet') {
        const x = P.e < 0 ? q.x1 - 1.6 : q.x0 + 1.6;
        chimney(mb, x, q.z0 + 1.6, P.H, 3.2, { hex: 0xb9795a }, lod);
      }
      if (kd === 'tower' || kd === 'upper') flat(S, main, { density: 0.5 });
      S.face(main, 'b').life(7);
      if (kd === 'upper')
        for (const c of 'flrb') {
          S.face(main, c).bar(3.45, 3.95, brand[0], 0.07);
          S.face(main, c).bar(main.y1 - 0.45, main.y1 - 0.2, brand[1] === 0xf8f4ea ? brand[0] : brand[1], 0.07);
        }
    }
    const m = kd === 'pile' ? P.hall : en;
    S.put(m.x1 + 0.9, m.z1 + 0.3, 1.2, 0.6, () => prop(mb, 'bench', m.x1 + 0.9, 0, m.z1 + 0.3));
    S.put(m.x0 - 0.7, m.z1 + 0.5, 0.7, 0.7, () => standSign(mb, m.x0 - 0.7, 0, m.z1 + 0.5, { yaw: 0.2 }, s, lod));
    street(S, q, P.ap, { vend: 0.2 });
    service(S, q, { n: 5 });
    finish(S, { edge: r.pick(['flags', 'bed', 'bed', 'hedge']), border: r.pick(['mesh', 'block', 'hedge']) });
  },
);

const sushi = make(
  {
    id: 'su_sushi',
    trade: 'sushi',
    zh: '回转寿司',
    zones: { SUBURB: 0.8, MIXED: 0.35 },
    w: [16, 44],
    d: [17, 46],
    floors: [1, 2],
    floorH: 4,
    int: [0.1, 0.95],
    slope: false,
  },
  (b, r) => {
    const P = lot(
        b,
        r,
        { W: [10, 21], D: [8.5, 15], k: [0.48, 0.42] },
        { hex: [0xf6f1e4, 0xf4f1ea, 0xefe6d4, 0xe9e2d2], roof: [0x5f6f88, 0x5a6a7e, 0x4f6a72, 0x6b7484] },
      ),
      { q } = P,
      W = q.x1 - q.x0,
      D = q.z1 - q.z0,
      e = r.chance(0.5) ? 1 : -1,
      kd = b.floors > 1 ? 'yagura' : r.pick(['hip', 'gable', 'skirt', 'skirt']),
      H = r.f(3.4, 3.8),
      dx = mid(q) + e * W * 0.27,
      dark = r.pick([0x6b5a50, 0x55657e, 0x7d5f45]);
    P.brand = r.pick([
      [0xd9452f, 0xf8f4ea],
      [0x3f6fb5, 0xf8f4ea],
      [0xf2b33c, 0xb5402f],
      [0x3f8f80, 0xf8f4ea],
    ]);
    const top = {
        hip: { k: 'hip', rise: D * 0.26, over: 0.8, hex: P.roof },
        gable: { k: 'gable', rise: D * 0.3, axis: 'x', over: 0.8, hex: P.roof, ornament: true, rafters: b.w < 26 },
        skirt: { k: 'mansard', rise: 1.4, inset: 1.7, hex: P.roof, mat: M.ROOF_TILE, dormers: '', cornice: false },
        yagura: { k: 'mansard', rise: 1.4, inset: 1.7, hex: P.roof, mat: M.ROOF_TILE, dormers: '', cornice: false },
      }[kd],
      v = [
        vol(q, 0, H, { hex: P.hex, top }),
        {
          x0: dx - 2.2,
          x1: dx + 2.2,
          z0: q.z1,
          z1: q.z1 + Math.min(1.5, P.ap - 0.3),
          y0: 0,
          y1: H - 0.35,
          hex: P.hex,
          top: { k: 'gable', rise: 1.15, axis: 'z', over: 0.45, verge: [0, 0.45], hex: P.roof, ornament: true },
        },
      ];
    if (kd === 'yagura') {
      const s = Math.min(6, W - 4.4, D - 4.2);
      v.push({
        x0: mid(q) - s / 2,
        x1: mid(q) + s / 2,
        z0: (q.z0 + q.z1) / 2 - s / 2,
        z1: (q.z0 + q.z1) / 2 + s / 2,
        y0: H + 1.4,
        y1: H + 3.7,
        on: 1,
        hex: P.hex,
        top: { k: 'hip', rise: s * 0.33, over: 0.8, hex: P.roof },
      });
    }
    return Object.assign(P, { vols: v, kd, H, dx, dark, fac: FAR.RIBBON });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      { q, brand, H, dark } = P,
      [main, en, tw] = P.vols,
      big = r.chance(0.55),
      p = pyl(r, 'sushi', brand, { hs: [10, 16], kinds: [3, 4, 0, 0.5], h1: r.pick([41, 53]) });
    if (big) p.w = Math.min(3.2, p.w * 1.3);
    forecourt(S, P, { sign: p, walk: 'stone' });
    const f = S.face(main, 'f'),
      g = S.face(en, 'f'),
      w = g.L / 2;
    g.entry(w, 2.2, 2.15, { hex: dark, over: 0.2 });
    if (!lod)
      g.run(() => {
        noren(mb, w - 1.05, w + 1.05, 2.12, 0.25, { hex: brand[0], n: 5 });
        for (const e of [-1, 1]) lantern(mb, w + e * 1.75, 2.35, 0.3, 0.24, { arm: 0.02 });
      });
    g.claim(0, g.L, 2.2, 2.5);
    f.board(P.dx > mid(q) ? f.L * 0.26 : f.L * 0.74, H - 1.02, Math.min(5.2, f.L * 0.42), 0.95, p.h1, {
      hex: 0xf8f4ea,
      lamps: true,
    });
    for (const e of 'flr') {
      const c = S.face(main, e),
        a = 0.5,
        L = e === 'f' ? c.L : c.L * 0.6,
        o = e === 'l' ? c.L - L : 0,
        n = Math.max(1, Math.floor((L - 1) / 2.3));
      for (let i = 0; i < n; i++) {
        const x = o + lerp(a, L - a, (i + 0.5) / n);
        c.win(x, 0.95, 1.7, 1.25, { kind: 'grid', ny: 2, hex: dark, glass: 0xf6e4bc, sill: false });
      }
    }
    for (const e of 'flr') {
      const c = S.face(main, e);
      c.bar(0.02, 0.75, dark, 0.05, M.WOOD);
      const n = Math.round(c.L / 2.4);
      for (let i = 0; i <= n; i++) {
        const x = clamp((c.L * i) / n, 0.1, c.L - 0.1);
        if (!lod && !c.used.some((u) => u[0] < x + 0.09 && u[1] > x - 0.09))
          c.run(() => mb.use(dark, M.WOOD).box(x - 0.08, 0.77, 0, x + 0.08, H - 0.05, 0.035, 'xXyZ'));
      }
    }
    if (tw)
      for (const e of 'fblr') {
        const c = S.face(tw, e);
        c.row(Math.max(1, Math.round(c.L / 2)), tw.y0 + 0.75, 1.3, 1, {
          kind: 'grid',
          hex: dark,
          glass: 0xf6e0b0,
          sill: false,
        });
        c.bar(tw.y0 + 0.02, tw.y0 + 0.4, dark, 0.05, M.WOOD);
      }
    S.face(main, 'b').life(7);
    S.some({ x0: q.x0, x1: q.x1, z0: q.z1 + 0.1, z1: q.z1 + P.ap }, 2, 1.7, 0.6, (x, z) => prop(mb, 'bench', x, 0, z));
    const kx = P.dx < mid(q) ? q.x1 - 1.1 : q.x0 + 1.1;
    S.put(kx, q.z1 + 0.75, 1.9, 1.2, () => {
      plantBed(mb, kx - 0.95, q.z1 + 0.2, kx + 0.95, q.z1 + 1.3, 0, { trees: 1, kind: 'pine', h: [2.2, 3] }, r, lod);
    });
    street(S, q, P.ap, { vend: 0.15 });
    service(S, q, { n: 5 });
    finish(S, {
      edge: r.pick(['flags', 'bed', 'hedge']),
      border: r.pick(['bamboo', 'block', 'plaster', 'mesh']),
      kind: 'pine',
    });
  },
);

const bakery = make(
  {
    id: 'su_bakery',
    trade: 'bread',
    zh: '郊外面包房',
    zones: { SUBURB: 0.8, MIXED: 0.35 },
    w: [13, 34],
    d: [16, 35],
    floors: [1, 2],
    floorH: 3.4,
    int: [0.15, 1],
    slope: false,
  },
  (b, r) => {
    const P = lot(
        b,
        r,
        { W: [8, 14], D: [6.5, 11], k: [0.46, 0.4], modes: { side: 1.4, direct: 1 } },
        {
          hex: [0xf6ead2, 0xf4f1ea, 0xf2e0c4, 0xd98b66, 0xc8705a, 0xe9d9c3],
          roof: [0xb5614c, 0x8c5f4e, 0x6e8a78, 0x5f6f88, 0xc0705a],
        },
      ),
      { q } = P,
      W = q.x1 - q.x0,
      D = q.z1 - q.z0,
      e = r.chance(0.5) ? 1 : -1,
      kd = r.pick(['mill', 'cottage', 'barn', 'twin', 'cottage']),
      H = b.floors > 1 ? 5.4 : r.f(2.9, 3.3),
      brick = r.chance(0.35),
      mat = brick ? M.BRICK : M.PLASTER;
    P.brand = r.pick([
      [0xb5614c, 0xf6ead2],
      [0x5f8a78, 0xf6ead2],
      [0x4f6f9a, 0xf8f4ea],
      [0xef8a4a, 0xf8f4ea],
      [0x8f6a4a, 0xf6ead2],
    ]);
    if (brick) P.hex = vary(r, r.pick([0xc8705a, 0xd98b66, 0xb9795a]));
    const V = [];
    if (kd === 'twin') {
      const m = q.x0 + W * (e > 0 ? 0.42 : 0.58),
        t = Math.min(1.1, P.ap - 0.4);
      V.push(
        vol({ ...q, x1: m, z1: q.z1 + (e > 0 ? 0 : t) }, 0, H, {
          hex: P.hex,
          mats: mat,
          top: { k: 'gable', rise: 2.6, axis: 'z', over: 0.35, hex: P.roof, mat: M.ROOF_SHINGLE },
        }),
        vol({ ...q, x0: m, z1: q.z1 + (e > 0 ? t : 0) }, 0, H + 0.45, {
          hex: mixHex(P.hex, 0xffffff, 0.35),
          mats: mat,
          top: { k: 'gable', rise: 2.9, axis: 'z', over: 0.35, hex: P.roof, mat: M.ROOF_SHINGLE },
        }),
      );
      V[1].z0 += 0.35;
      V[0].top.over = V[1].top.over = 0.12;
    } else
      V.push(
        vol(q, 0, H, {
          hex: P.hex,
          mats: mat,
          top: {
            k: 'gable',
            rise: D * (kd === 'barn' ? 0.42 : 0.36),
            axis: 'x',
            over: 0.45,
            hex: P.roof,
            mat: M.ROOF_SHINGLE,
          },
        }),
      );
    return Object.assign(P, {
      vols: V,
      kd,
      H,
      e,
      W,
      D,
      dx: kd === 'twin' ? (e > 0 ? (q.x0 + W * 0.42 + q.x1) / 2 : (q.x0 + q.x0 + W * 0.58) / 2) : mid(q) + e * W * 0.2,
      fac: FAR.HOUSE,
    });
  },
  (S, P, mb, lod) => {
    const { r, q: s } = S,
      { q, brand, kd, H, e } = P,
      tr = r.pick(['bread', 'bread', 'bread']),
      p = pyl(r, tr, brand, { hs: [4.5, 7.5], kinds: [3, 1, 2, 1] });
    p.w = Math.min(p.w, 2);
    const v = kd === 'twin' ? P.vols[e > 0 ? 1 : 0] : P.vols[0],
      f = S.face(v, 'f'),
      dx = P.dx - v.x0,
      sh = r.chance(0.5) ? brand[0] : undefined;
    if (kd === 'mill') {
      const x = e > 0 ? q.x0 + 1.6 : q.x1 - 1.6,
        z = q.z1 + 0.2;
      S.claim(x - 1.9, q.z1, x + 1.9, q.z1 + 2);
      f.claim(Math.max(0, x - 1.9 - v.x0), x + 1.9 - v.x0, 0, H);
      if (lod < 3) {
        const n = lod > 1 ? 6 : lod ? 8 : 14,
          y0 = lod > 1 ? -S.b.drop : 0;
        mb.use(mixHex(P.hex, 0xffffff, 0.5), M.PLASTER).cyl(x, y0, z, 1.75, 6.6 - y0, n, { r1: 1.3, cap: false });
        mb.use(P.roof, M.ROOF_SHINGLE).cyl(x, 6.6, z, 1.6, 1.7, n, { r1: 0.05, cap: false, capBottom: true });
        if (!lod) mb.use(0x8f6a4a, M.WOOD).push().translate(x, 6.1, z).rotateX(HALF).cyl(0, 0, 0, 0.12, 2, 7).pop();
        for (let i = 0; i < 4 && lod < 2; i++)
          at(mb, x, 6.1, z + 1.75, 0, () => {
            mb.rotateZ(0.35 + i * HALF);
            mb.use(0x8f6a4a, M.WOOD).box(-0.05, 0.1, -0.05, 0.05, 3.1, 0.05, 'xXYzZ');
            if (lod) {
              mb.use(0xf4ead2, M.PLAIN).box(0.07, 0.7, 0, 0.6, 3, 0, 'zZ');
              return;
            }
            mb.use(0xf4ead2, M.PLAIN).box(0.07, 0.7, -0.01, 0.58, 3, 0.01, 'xXyYzZ');
            mb.use(0xb98a5e, M.WOOD);
            for (let j = 0; j < 5; j++) mb.box(0.05, 0.75 + j * 0.53, 0.01, 0.62, 0.8 + j * 0.53, 0.04, 'xXyYZ');
          });
        if (!lod)
          at(mb, x, 0, z, 0, () => {
            windowGeo(mb, 0, 3.6, 1.42, 0.6, 0.8, { kind: 'arch', trim: brand[0], sill: false });
            door(mb, 0, 0, 1.68, 0.8, 1.9, { hex: brand[0] });
          });
      }
    }
    forecourt(S, P, { sign: p, walk: r.pick(['brick', 'setts', 'stone']) });
    f.entry(clamp(dx, 1.4, f.L - 1.4), 1.6, 2.15, { hex: 0x8f6a4a, over: 0.1 });
    f.board(clamp(dx, 1.8, f.L - 1.8), 2.38, Math.min(3, f.L * 0.5), 0.5, p.h1, {
      hex: brand[1],
      d: 0.08,
      lamps: true,
    });
    f.plate(clamp(dx + (e > 0 ? -2 : 2) * 1.2, 0.8, f.L - 0.8), H > 5 ? 3.3 : 2.3, 0.55, p.s, 0.1);
    for (const V of P.vols)
      for (const c of ['f', 'l', 'r']) {
        const g = S.face(V, c),
          n = Math.max(1, Math.floor((g.L - 0.6) / 2.4));
        g.row(n, 0.75, 1.5, 1.35, {
          kind: 'grid',
          nx: 3,
          ny: 2,
          hex: 0xf8f4ea,
          glass: 'store',
          shutters: g.L / n > 2.6 ? sh : undefined,
          flowers: c === 'f' && r.chance(0.5) ? r.pick([0xf2a9c0, 0xf7e07a, 0xe5836a]) : undefined,
        });
        if (H > 5) g.row(n, 3.55, 1.1, 1.2, { kind: 'casement', hex: 0xf8f4ea, trim: 0xf6f4ee });
      }
    if (kd !== 'twin') {
      chimney(
        mb,
        e > 0 ? q.x1 - 1.4 : q.x0 + 1.4,
        (q.z0 + q.z1) / 2 - 1.2,
        H,
        P.D * 0.36 + 1.1,
        { hex: 0xb9695a },
        lod,
      );
      if (kd === 'cottage') {
        const k = (P.D * 0.36) / (P.D / 2);
        for (const t of P.W > 10 ? [-0.24, 0.24] : [0])
          dormer(
            mb,
            mid(q) + t * P.W,
            H + 0.16 + 0.75 * k,
            q.z1 - 0.75,
            1.3,
            1.05,
            { k, wall: P.hex, roof: P.roof },
            lod,
          );
      }
    }
    S.face(P.vols[0], 'b').life(4, { win: 1 });
    const tx = e > 0 ? { x0: q.x0, x1: P.dx - 1.2 } : { x0: P.dx + 1.2, x1: q.x1 };
    if (kd !== 'mill' && tx.x1 - tx.x0 > 1.9 && P.ap > 1.8)
      S.put((tx.x0 + tx.x1) / 2, q.z1 + 1.2, tx.x1 - tx.x0, 1.1, () =>
        cafeTables(mb, tx.x0, q.z1 + 0.6, tx.x1, q.z1 + 1.75, 0, { hex: brand[0] }, r, lod),
      );
    S.put(P.dx + e * 1.3, q.z1 + 1.35, 0.7, 0.7, () =>
      standSign(mb, P.dx + e * 1.3, 0, q.z1 + 1.35, { yaw: 0.3 * e }, s, lod),
    );
    if (P.mode === 'side') {
      const Q = {
        x0: P.s < 0 ? -S.X + 0.4 : q.x0,
        x1: P.s < 0 ? q.x1 : S.X - 0.4,
        z0: q.z1 + P.ap + 0.2,
        z1: S.Z - 1.3,
      };
      if (Q.z1 - Q.z0 > 2) {
        S.area(Q.x0, Q.z0, Q.x1, Q.z1, 'grass');
        S.some(
          Q,
          2,
          1.6,
          1.6,
          (x, z) => yardTree(mb, x, 0, z, r.f(3, 4.4), { kind: r.pick(['round', 'sakura']) }, r, lod),
          r,
        );
      }
    }
    street(S, q, P.ap, { vend: 0.1 });
    service(S, q, { n: 3 });
    finish(S, {
      edge: r.pick(['bed', 'hedge', 'flags']),
      border: r.pick(['picket', 'hedge', 'wood', 'mesh']),
      trees: 0.7,
      kind: r.pick(['round', 'sakura', 'round']),
    });
  },
);

// ------------------------------------------------------------------------------------------------ outdoor shop, clinic, garden centre, laundry
/** Frames of glass that follow a gable: wall frame, gable over x0..x1 with foot at y0 and height rise, m panes, z in front of the wall. */
function gableGlass(mb, x0, x1, y0, rise, z, { m = 6, hex = 0x8f6a4a, k = 0.14 } = {}) {
  const c = (x0 + x1) / 2,
    h = (x1 - x0) / 2,
    top = (x) => y0 + rise * (1 - Math.abs(x - c) / h) - k * 2.2,
    a0 = x0 + k * (h / rise + 1) + 0.25,
    a1 = x1 - k * (h / rise + 1) - 0.25,
    W = a1 - a0,
    s = mb.seed;
  if (W < 1) return;
  const P = Array.from({ length: m + 1 }, (_, i) => a0 + (W * i) / m);
  if (m % 2) P.splice((m + 1) / 2, 0, c);
  mb.setSeed(s + 3);
  mb.use(0xeaf0f2, M.CURTAIN_GRID, 30, clamp(Math.round(rise * 10), 1, 255));
  for (let i = 0; i < P.length - 1; i++) {
    const [a, b] = [P[i], P[i + 1]],
      q = [
        [a, y0 + k, z],
        [b, y0 + k, z],
        [b, Math.max(y0 + k, top(b)), z],
        [a, Math.max(y0 + k, top(a)), z],
      ],
      uv = q.map(([x, y]) => [0.12 + (0.86 * (x - a)) / (b - a), 0.31 + (0.68 * (y - y0)) / rise]);
    if (q[2][1] - q[1][1] < 0.02) mb.tri(q[0], q[1], q[3], [uv[0], uv[1], uv[3]]);
    else if (q[3][1] - q[0][1] < 0.02) mb.tri(q[0], q[1], q[2], uv.slice(0, 3));
    else mb.quad(...q, uv);
  }
  mb.setSeed(s);
  mb.use(hex, M.WOOD);
  for (const x of P.slice(1, -1)) mb.box(x - 0.05, y0 + k, z, x + 0.05, top(x) + 0.02, z + 0.07, 'xXZ');
  mb.box(a0 - 0.1, y0 + 0.02, z - 0.04, a1 + 0.1, y0 + k, z + 0.1, 'xXyYZ');
  beam(mb, [a0 - 0.05, top(a0), z + 0.02], [c, top(c) + 0.05, z + 0.02], 0.09, 0.12);
  beam(mb, [c, top(c) + 0.05, z + 0.025], [a1 + 0.05, top(a1), z + 0.025], 0.09, 0.12);
}
function tent(mb, x, z, w, d, h, hex, yaw, lod) {
  at(mb, x, 0, z, yaw, () => {
    const f = [
        [-w / 2, 0.02, d / 2],
        [w / 2, 0.02, d / 2],
        [0, h, d / 2 - 0.15],
      ],
      b = f.map(([a, y, c]) => [a, y, -c]);
    mb.use(hex, M.PLAIN);
    mb.quad(f[1], b[1], b[2], f[2]);
    mb.quad(b[0], f[0], f[2], b[2]);
    mb.use(mixHex(hex, 0xffffff, 0.35), M.PLAIN).tri(...f);
    mb.tri(b[1], b[0], b[2]);
    if (lod) return;
    mb.use(0x55657e, M.PLAIN).tri(
      [-w * 0.16, 0.06, d / 2 + 0.03],
      [w * 0.16, 0.06, d / 2 + 0.03],
      [0, h * 0.72, d / 2 - 0.09],
    );
    beam(mb.use(0x8b99a8, M.PLAIN), [0, h, d / 2 - 0.15], [0, 0.02, d / 2 + 0.8], 0.02);
  });
}
const outdoor = make(
  {
    id: 'su_outdoor',
    trade: 'out',
    zh: '户外用品店',
    zones: { SUBURB: 0.6, MIXED: 0.2 },
    w: [17, 50],
    d: [17, 50],
    floors: [1, 2],
    floorH: 4,
    int: [0.15, 1],
    slope: false,
  },
  (b, r) => {
    const P = lot(
        b,
        r,
        { W: [9, 24], D: [8, 18], k: [0.44, 0.44], modes: { side: 1.5 } },
        {
          hex: [0xa87650, 0xb98a5e, 0x8f6a4a, 0x7d8f7a, 0xc79a6c, 0x6f7f86],
          roof: [0x5f6f88, 0x4f6a72, 0x6e8a78, 0x7a6a78],
        },
      ),
      { q } = P,
      W = q.x1 - q.x0,
      D = q.z1 - q.z0,
      kd = r.pick(W < 15 ? ['aframe', 'aframe', 'lodge'] : ['lodge', 'shed', 'wing', 'lodge']);
    P.brand = r.pick([
      [0x3f7a5a, 0xf2d95c],
      [0xef8a4a, 0xf8f4ea],
      [0x35798a, 0xf8f4ea],
      [0xc8503a, 0xf2e4d0],
    ]);
    let V;
    if (kd === 'aframe')
      V = [
        vol(cut(q, 0.5, 0.5, 0.3, 1.2), 0, 0.7, {
          hex: 0xb9c0c2,
          mats: M.TATAMI_STONE,
          top: {
            k: 'gable',
            rise: Math.min(10, W * 0.85),
            axis: 'z',
            over: 0.5,
            hex: P.roof,
            mat: M.ROOF_SHINGLE,
            gable: P.hex,
            gableMat: M.WOOD,
          },
        }),
      ];
    else if (kd === 'lodge') {
      const H = b.floors > 1 ? 6 : 3.6,
        w = Math.min(8, W * 0.45),
        c = q.x0 + W * r.pick([0.3, 0.7]);
      V = [
        vol(cut(q, 0, 0, 0, 1.6), 0, H, {
          hex: P.hex,
          mats: M.WOOD,
          top: { k: 'gable', rise: (D - 1.6) * 0.3, axis: 'x', over: 0.7, hex: P.roof, mat: M.ROOF_METAL },
        }),
        {
          x0: c - w / 2,
          x1: c + w / 2,
          z0: q.z1 - 1.6,
          z1: q.z1,
          y0: 0,
          y1: H - 0.4,
          hex: mixHex(P.hex, 0x6b4f3a, 0.2),
          mats: M.WOOD,
          top: {
            k: 'gable',
            rise: w * 0.42,
            axis: 'z',
            over: 0.6,
            hex: P.roof,
            mat: M.ROOF_METAL,
            gable: P.hex,
            gableMat: M.WOOD,
          },
        },
      ];
    } else if (kd === 'shed')
      V = [
        vol(q, 0, b.floors > 1 ? 6.2 : 4.4, {
          hex: P.hex,
          mats: M.WOOD,
          top: { k: 'shed', high: 'f', rise: 1.9, over: 0.9, hex: P.roof },
        }),
      ];
    else {
      const m = lerp(q.x0, q.x1, r.pick([0.38, 0.62]));
      V = [
        vol({ ...q, x1: m }, 0, m - q.x0 > W / 2 ? 4 : 6.6, {
          hex: m - q.x0 > W / 2 ? P.hex : 0x6b7787,
          mats: m - q.x0 > W / 2 ? M.WOOD : M.CORRUGATED,
        }),
        vol({ ...q, x0: m, z1: q.z1 - 1 }, 0, m - q.x0 > W / 2 ? 6.6 : 4, {
          hex: m - q.x0 > W / 2 ? 0x6b7787 : P.hex,
          mats: m - q.x0 > W / 2 ? M.CORRUGATED : M.WOOD,
        }),
      ];
    }
    for (const v of V) v.roof = P.roof;
    return Object.assign(P, { vols: V, kd, fac: FAR.PLAIN });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      { q, brand, kd, vols: V } = P,
      p = pyl(r, 'out', brand, { hs: [6, 9], kinds: [3, 1, 2, 2] });
    forecourt(S, P, {
      sign: p,
      walk: 'wood',
      cars: [
        ['car_suv', 'car_wagon', 'car_minivan', 'car_kei', 'truck_kei'],
        [5, 3, 3, 2, 0.6],
      ],
    });
    const v = kd === 'lodge' ? V[1] : V.slice().sort((a, b) => b.y1 - a.y1)[0],
      f = S.face(v, 'f');
    if (kd === 'aframe') {
      const t = v.top,
        z = (v.x1 - v.x0) / 2,
        gd = (2 * z - 2 * (0.14 * (z / (t.rise - 2.6) + 1) + 0.25)) / 6,
        bw = [1, 2].some((i) => Math.abs(Math.abs(gd * i - 1.6) - 0.05) < 0.03) ? 1.78 : 1.6;
      if (lod < 2)
        f.run(() => {
          if (lod)
            mb.use(0xbfe0f0, M.GLASS).tri([1.6, 0.9, 0.12], [f.L - 1.6, 0.9, 0.12], [z, 0.7 + t.rise * 0.8, 0.12]);
          else {
            gableGlass(mb, 0, f.L, 0.7 + 2.5, t.rise - 2.5 - 0.1, 0.05, { m: 6 });
            for (const s of [-1, 1])
              sash(
                mb,
                z + s * 1.3 - 0.85 + (s < 0 ? -0.35 : 0.35),
                0.72,
                z + s * 1.3 + 0.85 + (s < 0 ? -0.35 : 0.35),
                3,
                0.09,
                { hex: 0x8f6a4a, glass: 'store', nx: 2 },
              );
            mb.use(0x8f6a4a, M.WOOD).box(z - 0.8, 0, 0, z + 0.8, 0.72, 0.09, 'xXZ');
            door(mb, z, 0, 0.09, 1.3, 2.35, { kind: 'double', hex: 0x55657e, glass: 'store' });
            mb.use(brand[0], M.WOOD).box(z - bw, 3.08, 0, z + bw, 3.62, 0.24, 'xXyYZ');
            mb.sign('h', p.h1, z, 3.35, 0.265, 2.0, 0.5);
          }
        });
      for (const e of [-1, 1])
        S.put(mid(q) + e * (z - 0.6), q.z1 - 0.45, 0.9, 0.9, () => {
          if (lod) return;
          mb.use(0xb9c0c2, M.TATAMI_STONE).cbox(mid(q) + e * (z - 0.6), 0, q.z1 - 0.45, 0.7, 0.9, 0.7);
          mb.use(0xfff0cc, M.EMISSIVE, 90).cbox(mid(q) + e * (z - 0.6), 0.9, q.z1 - 0.45, 0.35, 0.4, 0.35);
        });
    } else {
      f.entry(f.L / 2, 2, 2.4, { hex: 0x55657e, canopy: kd === 'shed' ? 1.3 : 0, canopyHex: 0x8f6a4a });
      f.board(
        f.L / 2,
        v.y1 - (kd === 'shed' ? 0.95 : 0.85),
        Math.min(5, f.L * 0.6),
        kd === 'lodge' ? 0.62 : 0.8,
        p.h1,
        { hex: brand[0], lamps: true },
      );
      f.glass(0.4, f.L / 2 - 1.65, 0.05, 2.7, { hex: 0x55657e });
      f.glass(f.L / 2 + 1.65, f.L - 0.4, 0.05, 2.7, { hex: 0x55657e });
      if (kd === 'lodge' && !lod && v.y1 < 4) f.run(() => gableGlass(mb, 0, f.L, v.y1, v.top.rise, 0.05, { m: 4 }));
      for (const o of V) {
        for (const e of 'flr') {
          const g = S.face(o, e),
            n = Math.max(1, Math.floor(g.L / 3));
          if (o !== v || e !== 'f') g.row(n, 0.8, 1.7, 1.5, { hex: 0x55657e, glass: 'store', nx: 2 });
          if (o.y1 > 5.5) g.row(n, 3.9, 1.4, 1.2, { hex: 0x55657e });
        }
        if (!o.top) flat(S, o);
      }
      if (kd === 'lodge') {
        const o = V[0],
          z = q.z1 - 0.1;
        for (const [a, c] of [
          [o.x0, v.x0],
          [v.x1, o.x1],
        ])
          if (c - a > 2.6) {
            S.claim(a, o.z1, c, z);
            if (lod > 1) continue;
            mb.use(P.roof, M.ROOF_METAL).box(a + 0.2, 2.95, o.z1, c - 0.65, 3.05, z, lod ? 'xXYZ' : 'xXyYZ');
            if (!lod) {
              mb.use(0x8f6a4a, M.WOOD);
              for (const x of [a + 0.4, c - 0.85]) mb.cbox(x, 0, z - 0.25, 0.16, 2.95, 0.16, 'xXzZ');
              beam(mb, [a + 0.5, 0.9, z - 0.25], [c - 0.95, 0.9, z - 0.25], 0.08, 0.1, false);
            }
          }
        if (!lod)
          chimney(mb, v.x0 > mid(q) ? o.x0 + 1.6 : o.x1 - 1.6, o.z0 + 1.6, o.y1, 3.4, {
            hex: 0xb9c0c2,
            mat: M.TATAMI_STONE,
            w: 1.2,
            d: 0.9,
          });
      }
    }
    for (const o of V) S.face(o, 'b').life(4);
    const N =
        P.mode === 'side'
          ? {
              x0: P.s < 0 ? -S.X + 0.4 : q.x0 - P.ap,
              x1: P.s < 0 ? q.x1 + P.ap - 0.3 : S.X - 0.4,
              z0: q.z1 + P.ap,
              z1: S.Z - 1.3,
            }
          : null,
      C = [0xef8a4a, 0x8cc66e, 0x9cc7ea, 0xf2d95c, 0xe5836a, 0x7fa89a];
    if (N && N.z1 - N.z0 > 2.6 && N.x1 - N.x0 > 4) {
      S.area(N.x0, N.z0, N.x1, N.z1, 'grass');
      S.some(
        N,
        Math.min(4, Math.floor((N.x1 - N.x0) / 3.4)),
        2.6,
        2.5,
        (x, z) => {
          if (lod < 2) tent(mb, x, z, 2, 1.7, r.f(1.25, 1.7), r.pick(C), r.f(-0.4, 0.4), lod);
          else {
            r.next();
            r.pick(C);
            r.next();
          }
        },
        r,
      );
      S.some(
        N,
        2,
        1.4,
        1.4,
        (x, z) => {
          const h = r.f(3, 5);
          yardTree(mb, x, 0, z, h, { kind: 'pine' }, r, lod);
        },
        r,
      );
    }
    S.some({ x0: q.x0, x1: q.x1, z0: q.z1, z1: q.z1 + P.ap }, 2, 2.9, 0.9, (x, z) => {
      if (lod) return;
      mb.use(0x8f6a4a, M.WOOD);
      for (const e of [-1, 1]) mb.cbox(x + e * 0.9, 0, z, 0.08, 1.7, 0.6, 'xXzZY');
      for (let i = 0; i < 3; i++) {
        mb.use(C[(i + S.b.seed) % 6], M.PLAIN)
          .push()
          .translate(x, 0.45 + i * 0.52, z)
          .scale(1.4, 0.16, 0.26)
          .sphere(0, 0, 0, 1, 8, 4)
          .pop();
      }
    });
    street(S, q, P.ap, { vend: 0.2 });
    service(S, q, { n: 3 });
    finish(S, {
      edge: r.pick(['bed', 'hedge', 'bed']),
      border: r.pick(['wood', 'hedge', 'mesh']),
      kind: 'pine',
      ground: r.chance(0.35) ? 'gravel' : 'asphalt',
    });
  },
);

const clinic = make(
  {
    id: 'su_clinic',
    trade: 'clinic',
    zh: '新市镇诊所',
    zones: { SUBURB: 0.55, MIXED: 0.25 },
    w: [13, 36],
    d: [15, 36],
    floors: [1, 2],
    floorH: 3.5,
    int: [0.2, 1],
    slope: false,
  },
  (b, r) => {
    const P = lot(
        b,
        r,
        { W: [8, 19], D: [7, 14], k: [0.5, 0.44] },
        { hex: [0xf6f3ec, 0xf4f1ea, 0xf2e8d8, 0xeef1f2, 0xf4e6da, 0xe6eee8] },
      ),
      { q } = P,
      W = q.x1 - q.x0,
      D = q.z1 - q.z0,
      e = r.chance(0.5) ? 1 : -1,
      H = b.floors > 1 ? r.f(6.4, 7) : r.f(3.4, 4),
      kd = r.pick(W > 11 ? ['wing', 'shed', 'porch', 'hip'] : ['shed', 'porch', 'hip']);
    P.brand = r.pick([
      [0x6fb4a8, 0xf8f4ea],
      [0x7fa8d0, 0xf8f4ea],
      [0xe59a78, 0xf8f4ea],
      [0x8cc08a, 0xf8f4ea],
      [0xe0a0b0, 0xf8f4ea],
      [0xb98a5e, 0xf8f4ea],
    ]);
    let V,
      dx = mid(q) + e * W * 0.18;
    if (kd === 'wing') {
      const m = e > 0 ? q.x0 + W * 0.4 : q.x1 - W * 0.4,
        a = { ...q, x1: m },
        c = { ...q, x0: m },
        [hi, lo] = e > 0 ? [a, c] : [c, a];
      V = [vol(cut(hi, 0, 0, 0, 0.9), 0, H + 0.9, { hex: P.brand[0] }), vol(lo, 0, Math.min(H, 3.7), { hex: P.hex })];
      dx = mid(lo) - e * (lo.x1 - lo.x0) * 0.22;
      if (b.floors > 1) V[0].y1 = 7.2;
    } else if (kd === 'shed') {
      P.roof = r.pick(METAL);
      V = [
        vol(q, 0, H - 0.5, {
          hex: P.hex,
          top: { k: 'shed', high: r.pick(['l', 'r', 'f']), rise: 1.7, over: 0.45, hex: P.roof },
        }),
      ];
    } else if (kd === 'hip') {
      P.roof = r.pick(TILES);
      V = [
        vol(q, 0, H - 0.3, {
          hex: P.hex,
          top: { k: 'hip', rise: Math.min(W, D) * 0.2, over: 0.6, hex: P.roof, mat: M.ROOF_SHINGLE },
        }),
      ];
    } else V = [vol(q, 0, H, { hex: P.hex })];
    return Object.assign(P, { vols: V, kd, e, H, dx, fac: FAR.PUNCHED });
  },
  (S, P, mb, lod) => {
    const { r, q: s } = S,
      { q, brand, vols: V, kd, H } = P,
      p = pyl(r, 'clinic', [0xf4f6f4, brand[0]], { hs: [4.5, 7], kinds: [2, 0, 4, 1] });
    p.w = Math.min(p.w, 1.9);
    forecourt(S, P, { sign: p, walk: 'tile', fill: 0.5 });
    const v = kd === 'wing' ? V[1] : V[0],
      f = S.face(v, 'f'),
      dx = clamp(P.dx - v.x0, 1.5, f.L - 1.5),
      wood = r.chance(0.5),
      c = r.chance(0.5);
    const cd = Math.min(P.ap + (S.up ? 0 : 0.5), 2.4);
    f.entry(dx, 2, 2.3, { hex: wood ? 0xb98a5e : 0xf4f4f0 });
    const cols = [-1.6, 1.6].map(
      (o) =>
        [0, 0.3, 0.55]
          .map((k) => o - Math.sign(o) * k)
          .find((u) => S.free(v.x0 + dx + u - 0.1, q.z1 + cd - 0.35, v.x0 + dx + u + 0.1, q.z1 + cd - 0.15)) ??
        o - Math.sign(o) * 0.1,
    );
    /* beside a sign that stands there, or well inside it */ for (const x of cols)
      S.claim(v.x0 + dx + x - 0.1, q.z1 + cd - 0.35, v.x0 + dx + x + 0.1, q.z1 + cd - 0.15);
    if (lod < 3) {
      f.claim(dx - 1.9, dx + 1.9, 2.6, 2.95);
      const x0 = v.x0 + dx - 1.8,
        x1 = v.x0 + dx + 1.8,
        z = q.z1;
      mb.use(wood ? 0xb98a5e : brand[0], wood ? M.WOOD : M.METAL_PANEL).box(
        x0,
        2.65,
        z,
        x1,
        2.88,
        z + cd,
        lod ? 'xXYZ' : 'xXyYZ',
      );
      if (!lod)
        for (const x of cols.map((u) => v.x0 + dx + u)) {
          mb.use(0xe9ecee, M.PLAIN).cyl(x, 0, z + cd - 0.25, 0.06, 2.65, 7, { cap: false });
        }
    }
    const hi = V[0],
      g = S.face(hi, 'f');
    if (kd === 'wing') {
      g.plate(g.L / 2, hi.y1 - 1.8, 1.3, p.s, 0.08);
      g.board(g.L / 2, hi.y1 - 2.65, Math.min(3, g.L * 0.8), 0.7, p.h1, { hex: 0xf8f6f0, d: 0.06 });
      g.row(Math.max(1, Math.round(g.L / 2.2)), 0.9, 0.7, 2.2, { kind: 'fixed', sill: false });
    } else {
      f.board(
        dx + (dx > f.L / 2 ? -1 : 1) * Math.min(3.6, f.L * 0.32),
        Math.min(H, 3.9) - 0.95,
        Math.min(3, f.L * 0.34),
        0.62,
        p.h1,
        { hex: 0xf8f6f0, d: 0.06 },
      );
    }
    for (const o of V)
      for (const e of 'flr') {
        const w = S.face(o, e),
          n = Math.max(1, Math.round((w.L - 0.6) / 2.5));
        if (o === v && c && e === 'f') {
          w.glass(0.4, dx - 1.3, 0.05, 2.45, { hex: 0xf4f4f0, glass: 0xe9f0ee });
          w.glass(dx + 1.3, w.L - 0.4, 0.05, 2.45, { hex: 0xf4f4f0, glass: 0xe9f0ee });
        } else w.row(n, 1, e === 'f' ? 1.7 : 1.2, 1.2, { kind: 'fixed', nx: 1 });
        if (o.y1 > 5.6) w.row(n, 4.35, 1.5, 1.2, { kind: 'sliding' });
        w.bar(0.02, 0.55, wood ? 0xb98a5e : mixHex(o.hex, 0x9fa8b2, 0.4), 0.05, wood ? M.WOOD : M.TILE_SMALL);
        if (kd === 'porch') {
          w.bar(o.y1 - 0.5, o.y1 - 0.2, brand[0], 0.06);
        }
      }
    if (wood && !lod) {
      const x0 = dx > f.L / 2 ? 0.3 : dx + 1.5,
        x1 = dx > f.L / 2 ? dx - 1.5 : f.L - 0.3;
      if (x1 - x0 > 1)
        f.run(() => {
          mb.use(0xc79a6c, M.WOOD);
          for (let x = x0; x < x1; x += 0.24) mb.box(x, 0.1, 0.16, x + 0.06, 2.5, 0.28, 'xXzZY');
          mb.box(x0 - 0.05, 2.5, 0.14, x1, 2.6, 0.3, 'xXyYzZ');
        });
    }
    for (const o of V) {
      S.face(o, 'b').life(5, { win: 2 });
      if (!o.top) flat(S, o, { density: 0.4 });
    }
    S.put(v.x0 + dx + 1.7, q.z1 + 0.42, 0.5, 0.6, () => planterPot(mb, v.x0 + dx + 1.7, 0, q.z1 + 0.42, 0.2, s, lod));
    S.some({ x0: q.x0, x1: q.x1, z0: q.z1, z1: q.z1 + 1.1 }, 1, 1.7, 0.6, (x, z) => prop(mb, 'bench', x, 0, z));
    if (P.mode === 'side') {
      const z0 = q.z1 + P.ap,
        a = P.s < 0 ? -S.X + 0.4 : q.x0 + 0.5,
        e = P.s < 0 ? q.x1 - 0.5 : S.X - 0.4;
      if (S.Z - 1.3 - z0 > 1.2 && S.free(a, z0, e, S.Z - 1.3)) {
        S.claim(a, z0, e, S.Z - 1.3);
        plantBed(mb, a, z0, e, S.Z - 1.35, 0, { trees: 3, h: [2.6, 4] }, r, lod);
      }
    }
    street(S, q, P.ap, { vend: 0, people: 1 });
    service(S, q, { n: 3 });
    finish(S, {
      edge: r.pick(['bed', 'hedge', 'bed']),
      border: r.pick(['hedge', 'metal', 'block', 'mesh']),
      trees: 0.8,
      kind: r.pick(['round', 'column', 'sakura']),
    });
  },
);

const garden = make(
  {
    id: 'su_garden',
    trade: 'garden',
    zh: '园艺中心',
    zones: { SUBURB: 0.45, MIXED: 0.15, FARM: 0.12 },
    w: [13, 46],
    d: [16, 50],
    floors: [1, 1],
    floorH: 4,
    int: [0, 0.85],
    slope: false,
  },
  (b, r) => {
    const P = lot(
        b,
        r,
        { W: [6.5, 27], D: [6, 19], k: [0.52, 0.42], modes: { side: 1.8, tight: 0.1 } },
        { hex: [0xdcebf0, 0xd3e6ee, 0xe3eeea], roof: [0xb7d2e6, 0xc9e0ea, 0xbfe0e2] },
      ),
      { q } = P,
      W = q.x1 - q.x0,
      D = q.z1 - q.z0,
      e = r.chance(0.5) ? 1 : -1,
      kd = r.pick(['twin', 'vault', 'vinery', 'twin']),
      of = Math.min(5, W * 0.42),
      w1 = e > 0 ? { ...q, x1: q.x0 + of } : { ...q, x0: q.x1 - of },
      w2 = e > 0 ? { ...q, x0: q.x0 + of } : { ...q, x1: q.x1 - of };
    P.brand = [r.pick([0x5f9a5a, 0x4f8f78, 0x8f6a4a]), 0xf8f4ea];
    const wood = vary(r, r.pick(WOOD)),
      V = [
        vol(cut(w1, 0, 0, D * 0.25, 0.4), 0, 2.9, {
          hex: wood,
          mats: M.WOOD,
          top: { k: 'gable', rise: 1.4, axis: 'x', over: 0.25, hex: r.pick(TILES) },
        }),
      ],
      W2 = w2.x1 - w2.x0;
    if (kd === 'twin' && W2 > 6.5) {
      const m = mid(w2);
      V.push(
        vol({ ...w2, x1: m }, 0, 2.9, {
          hex: P.hex,
          mats: M.GLASS_ROOF,
          top: {
            k: 'gable',
            rise: 1.3,
            axis: 'z',
            over: 0.03,
            hex: P.roof,
            mat: M.GLASS_ROOF,
            gable: P.hex,
            gableMat: M.GLASS_ROOF,
            ridge: false,
          },
        }),
        vol({ ...w2, x0: m, z0: w2.z0 + 0.5, z1: w2.z1 - 0.7 }, 0, 2.6, {
          hex: P.hex,
          mats: M.GLASS_ROOF,
          top: {
            k: 'gable',
            rise: 1.2,
            axis: 'z',
            over: 0.03,
            hex: P.roof,
            mat: M.GLASS_ROOF,
            gable: P.hex,
            gableMat: M.GLASS_ROOF,
            ridge: false,
          },
        }),
      );
    } else
      V.push(
        vol(w2, 0, kd === 'vinery' ? 3.6 : 2.6, {
          hex: P.hex,
          mats: M.GLASS_ROOF,
          top:
            kd === 'vault'
              ? {
                  k: 'barrel',
                  rise: Math.min(2.4, W2 * 0.3),
                  axis: 'z',
                  over: 0.05,
                  hex: P.roof,
                  mat: M.GLASS_ROOF,
                  wall: P.hex,
                }
              : {
                  k: 'gable',
                  rise: W2 * 0.3,
                  axis: 'z',
                  over: 0.03,
                  hex: P.roof,
                  mat: M.GLASS_ROOF,
                  gable: P.hex,
                  gableMat: M.GLASS_ROOF,
                  ridge: false,
                },
        }),
      );
    return Object.assign(P, { vols: V, kd, e });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      { q, brand, vols: V } = P,
      p = pyl(r, 'garden', brand, { hs: [4, 6.5], kinds: [2, 0.5, 2, 2] });
    p.w = Math.min(p.w, 2.4);
    forecourt(S, P, {
      sign: p,
      walk: 'gravel',
      cars: [
        ['truck_kei', 'car_kei', 'car_wagon', 'car_compact'],
        [3, 3, 2, 2],
      ],
    });
    const f = S.face(V[0], 'f');
    f.entry(f.L * 0.5, 1.3, 2.1, { hex: 0xf4f1ea });
    f.board(f.L / 2, 2.3, Math.min(2.2, f.L * 0.8), 0.48, p.h1, { hex: brand[0], d: 0.08 });
    S.face(V[0], 'b').life(3);
    for (const e of 'lr') S.face(V[0], e).row(2, 1, 0.9, 0.9, { kind: 'grid', hex: 0xf4f1ea });
    for (const v of V.slice(1)) {
      const g = S.face(v, 'f');
      g.put(g.L / 2, 0, 2.1, 2.35, 0.15, (m, l) =>
        door(m, g.L / 2, 0, 0, 1.8, 2.15, { kind: 'double', hex: 0xf4f4f0 }, l),
      );
      for (const s of 'flrb') {
        const c = S.face(v, s);
        c.bar(0.02, 0.5, 0xc9cdcb, 0.05, M.BRICK);
        if (!lod) {
          const n = Math.max(1, Math.round(c.L / 2.2));
          for (let i = 0; i <= n; i++) {
            const x = clamp((c.L * i) / n, 0.08, c.L - 0.08);
            c.put(x, 0.55, 0.08, v.y1 - 0.62, 0.06, () =>
              mb.use(0xf4f6f4, M.PLAIN).box(x - 0.04, 0.55, 0, x + 0.04, v.y1 - 0.1, 0.06, 'xXyYZ'),
            );
          }
        }
      }
    }
    const Q =
      P.mode === 'side'
        ? {
            x0: P.s < 0 ? -S.X + 0.5 : q.x0 - P.ap + 0.2,
            x1: P.s < 0 ? q.x1 + P.ap - 0.2 : S.X - 0.5,
            z0: q.z1 + P.ap * 0.6,
            z1: S.Z - 1.4,
          }
        : { x0: q.x0, x1: q.x1, z0: q.z1 + 0.5, z1: q.z1 + P.ap };
    S.area(Q.x0, q.z1, Q.x1, Q.z1, 'gravel');
    for (const v of V.slice(1)) {
      const m = (v.x0 + v.x1) / 2;
      S.claim(m - 1.2, v.z1, m + 1.2, Math.min(v.z1 + 1.5, S.Z));
    }
    const back = { x0: -S.X + 0.6, x1: S.X - 0.6, z0: -S.Z + 0.6, z1: q.z0 - 0.4 },
      kinds = ['round', 'sakura', 'pine', 'column'];
    let tables = 0;
    for (const A of [Q, back]) {
      const w = A.x1 - A.x0,
        d = A.z1 - A.z0;
      if (w < 2 || d < 1.2) continue;
      for (let z = A.z0 + 0.65, i = 0; z < A.z1 - 0.5 && i < 4; z += 2.4, i++) {
        const l = Math.min(4.2, w - 0.4);
        for (let x = A.x0 + l / 2; x < A.x1 - l / 2 + 0.05; x += l + 1.2)
          if (tables < 10 && S.put(x, z, l, 1.25, () => flowerTable(S, x, z, l - 0.1))) tables++;
      }
      S.some(
        A,
        4,
        1.1,
        1.1,
        (x, z) => {
          const h = r.f(1.6, 2.8),
            k = r.pick(kinds);
          if (lod < 2) mb.use(0x4f5b6a, M.PLAIN).cyl(x, 0, z, 0.22, 0.4, lod ? 5 : 8, { r1: 0.3 });
          yardTree(mb, x, 0.38, z, h, { kind: k }, r, lod);
        },
        r,
      );
      S.some(A, 3, 1.3, 1.1, (x, z) => pallet(S, x, z, S.q.i(0, 2)));
    }
    street(S, q, P.ap, { vend: 0.3, bikes: 0.2, people: 1 });
    finish(S, {
      edge: r.pick(['flags', 'bed', 'none']),
      border: r.pick(['hedge', 'mesh', 'wood', 'picket']),
      ground: r.chance(0.5) ? 'gravel' : 'asphalt',
    });
  },
);

const laundry = make(
  {
    id: 'su_laundry',
    trade: 'wash',
    zh: '投币洗衣店',
    zones: { SUBURB: 0.55, MIXED: 0.35 },
    w: [10, 27],
    d: [13, 30],
    floors: [1, 1],
    floorH: 4,
    int: [0, 0.9],
    slope: false,
  },
  (b, r) => {
    const P = lot(
        b,
        r,
        { W: [6.5, 14], D: [5.5, 10], k: [0.5, 0.42], modes: { direct: 2 } },
        { hex: [0xf4f1ea, 0xeef1f2, 0xe3eef2, 0xf6e8c8, 0xdcebe4, 0xf2dcd4] },
      ),
      { q } = P,
      W = q.x1 - q.x0,
      e = r.chance(0.5) ? 1 : -1,
      kd = r.pick(['box', 'gable', 'shed', 'tower', 'round']),
      H = r.f(3.3, 3.9);
    P.brand = r.pick([
      [0x35a3a8, 0xf8f4ea],
      [0x4f86c6, 0xf2d95c],
      [0xef8a4a, 0xf8f4ea],
      [0xe58fa6, 0xf8f4ea],
      [0x8cc08a, 0xf8f4ea],
    ]);
    const V = [vol(q, 0, H, { hex: P.hex, roof: P.roof })];
    if (kd === 'gable')
      V[0].top = {
        k: 'gable',
        rise: Math.min(3.4, W * 0.24),
        axis: 'z',
        over: 0.4,
        hex: (P.roof = r.pick([0x5f6f88, 0x6f9a94, P.brand[0]])),
        mat: M.ROOF_METAL,
      };
    else if (kd === 'shed') V[0].top = { k: 'shed', high: 'f', rise: 1.2, over: 0.6, hex: (P.roof = r.pick(METAL)) };
    else if (kd === 'round')
      V[0].top = {
        k: 'barrel',
        rise: Math.min(2.2, W * 0.2),
        axis: 'z',
        over: 0.35,
        hex: (P.roof = r.pick(METAL)),
        wall: P.hex,
      };
    else if (kd === 'tower') {
      const w = 2.4,
        x = e > 0 ? q.x1 - w - 0.4 : q.x0 + 0.4;
      V.push({
        x0: x,
        x1: x + w,
        z0: q.z1 - 0.9,
        z1: q.z1 + 0.5,
        y0: 0,
        y1: H + r.f(1.6, 3),
        hex: P.brand[0],
        roof: P.roof,
      });
    }
    return Object.assign(P, { vols: V, kd, e, H });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      { q, brand, kd, e, H, vols: V } = P,
      p = pyl(r, 'wash', brand, { hs: [4.5, 7], kinds: [3, 2, 2, 0.6] }),
      f = S.face(V[0], 'f'),
      x0 = kd === 'tower' && e < 0 ? 3.1 : 0.45,
      x1 = f.L - (kd === 'tower' && e > 0 ? 3.1 : 0.45),
      h = 2.55,
      D = 2.6,
      C = r.pick([
        [0xeef1f2, 0x4f6f8a],
        [0xf2e4c8, 0x8f6a4a],
        [0xdfe9ee, 0x35798a],
      ]);
    p.w = Math.min(p.w, 2);
    V[0].mats = { f: -1, b: M.PLASTER, l: M.PLASTER, r: M.PLASTER };
    const yb = lod > 1 ? -S.b.drop : 0;
    f.run(() => {
      mb.use(P.hex, M.PLASTER).box(0, h, 0, f.L, H, 0, 'Z');
      mb.box(0, yb, 0, x0, h, 0, 'Z');
      mb.box(x1, yb, 0, f.L, h, 0, 'Z');
    });
    showroom(S, f, x0, x1, h, D, {
      hex: 0xf4f4f0,
      wall: 0xf8f0dc,
      step: 1.8,
      inside: (m, y) => {
        const n = Math.floor((x1 - x0 - 0.3) / 0.86),
          a = (x0 + x1 - n * 0.86) / 2;
        m.use(C[0], M.PLAIN).box(a, y, -D, a + n * 0.86, y + 2.05, -D + 0.85, 'xXYZ');
        for (let i = 0; i < n; i++)
          for (const Y of [0.52, 1.45]) {
            const X = a + (i + 0.5) * 0.86;
            m.use(0xc9d2d8, M.PLAIN);
            disc(m, X, y + Y, -D + 0.873, 0.33, 12);
            m.use(C[1], M.PLAIN);
            disc(m, X, y + Y, -D + 0.896, 0.25, 10);
            m.use(0xf2b33c, M.PLAIN).box(X + 0.12, y + Y + 0.36, -D + 0.873, X + 0.34, y + Y + 0.43, -D + 0.873, 'Z');
          }
        m.use(0xb98a5e, M.WOOD).box(lerp(x0, x1, 0.35), y + 0.7, -1.15, lerp(x0, x1, 0.65), y + 0.78, -0.65, 'xXyYzZ');
        for (const t of [0.38, 0.62]) m.cbox(lerp(x0, x1, t), y, -0.9, 0.08, 0.7, 0.35, 'xXzZ');
      },
    });
    forecourt(S, P, { sign: p, walk: r.pick(['paving', 'brick', 'tile']) });
    f.board(
      clamp((x0 + x1) / 2, 2, f.L - 2),
      h + 0.12,
      Math.min(4.6, (x1 - x0) * 0.8),
      Math.min(0.85, H - h - 0.25),
      p.h1,
      { hex: brand[0], lamps: r.chance(0.5) },
    );
    f.bar(h + 0.1, h + 0.28, brand[0], 0.06);
    if (V[1]) {
      const g = S.face(V[1], 'f');
      g.plate(g.L / 2, V[1].y1 - 2.1, 1.8, 26);
      g.put(g.L / 2, 0.3, 0.9, 3, 0.05, (m, l) => {
        if (l < 2) m.use(brand[1], M.PLAIN).box(g.L / 2 - 0.4, 0.3, 0, g.L / 2 + 0.4, 3.2, l ? 0.1 : 0.04, 'xXyYZ');
      });
    } else if (kd === 'gable' && lod < 2)
      f.run(() => {
        const c = f.L / 2,
          z = lod ? 0.1 : 0.05;
        mb.use(0xf4f4f0, M.PLAIN).box(c - 0.62, H + 0.35, 0, c + 0.62, H + 1.59, z, 'xXyYZ');
        mb.sign('s', 26, c, H + 0.97, z + (lod ? 0.1 : 0.025), 1.12, 1.12);
      });
    for (const w of 'lr') {
      const g = S.face(V[0], w);
      g.row(Math.max(1, Math.round(g.L / 3)), 1.1, 1.3, 1, { kind: 'fixed' });
      g.life(2, { doors: 0 });
      g.bar(0.02, 0.6, brand[0], 0.05, M.TILE_SMALL);
    }
    S.face(V[0], 'b').life(7);
    if (!V[0].top) flat(S, V[0], { density: 0.6 });
    S.put(q.x0 + (e > 0 ? 1.2 : P.w - 1.2), q.z1 + 0.6, 1.3, 0.95, () =>
      prop(mb, 'vending_blue', q.x0 + (e > 0 ? 1.2 : P.w - 1.2), 0, q.z1 + 0.58),
    );
    street(S, q, P.ap, { vend: 0, bikes: 0.5, people: 1 });
    service(S, q, { n: 3 });
    finish(S, { edge: r.pick(['bed', 'pipe', 'flags', 'hedge']), border: r.pick(['mesh', 'block', 'metal']) });
  },
);

// ------------------------------------------------------------------------------------------------ petrol station, car dealer
/** Seven segment number, digits of height h, centre x, foot y, on the plane z. */
function digits(mb, text, x, y, z, h) {
  const w = h * 0.5,
    t = h * 0.13,
    p = w * 1.45,
    G = {
      0: 'abcdef',
      1: 'bc',
      2: 'abged',
      3: 'abgcd',
      4: 'fgbc',
      5: 'afgcd',
      6: 'afgedc',
      7: 'abc',
      8: 'abcdefg',
      9: 'abfgcd',
    };
  [...text].forEach((c, i) => {
    const a = x + (i - (text.length - 1) / 2) * p - w / 2,
      B = {
        a: [0, h - t, w, h],
        g: [t, h / 2 - t / 2, w - t, h / 2 + t / 2],
        d: [0, 0, w, t],
        f: [0, h / 2 + 0.01, t, h - t],
        b: [w - t, h / 2 + 0.01, w, h - t],
        e: [0, t, t, h / 2 - 0.01],
        c: [w - t, t, w, h / 2 - 0.01],
      };
    for (const k of G[c]) {
      const q = B[k];
      mb.box(a + q[0], y + q[1], z, a + q[2], y + q[3], z, 'Z');
    }
  });
}
function pump(mb, x, z, hex, lod) {
  mb.use(hex, M.PLAIN).cbox(x, 0.18, z, 0.7, 1.75, 0.5, 'xXYzZ');
  if (lod) return;
  for (const e of [0, Math.PI])
    at(mb, x, 0.18, z, e, () => {
      mb.use(0xf4f4f0, M.PLAIN).box(-0.3, 0.55, 0.272, 0.3, 1.1, 0.272, 'Z');
      mb.use(0x55657e, M.PLAIN).box(-0.24, 1.2, 0.272, 0.24, 1.6, 0.272, 'Z');
      for (const [i, c] of [0xe5522f, 0xf2c33c, 0x3f9a78].entries())
        mb.use(c, M.PLAIN).box(-0.22 + i * 0.17, 0.62, 0.27, -0.12 + i * 0.17, 0.98, 0.34, 'xXyYZ');
      mb.use(0x4a5568, M.PLAIN);
      mb.tube(
        [
          [0.18, 0.9, 0.3],
          [0.4, 0.35, 0.36],
          [0.42, 1.1, 0.2],
        ],
        0.02,
        4,
      );
    });
}
const gas = make(
  {
    id: 'su_gas',
    trade: 'gas',
    zh: '加油站',
    zones: { SUBURB: 0.25, MIXED: 0.12 },
    w: [18, 42],
    d: [18, 40],
    floors: [1, 1],
    floorH: 5,
    int: [0, 0.95],
    slope: false,
  },
  (b, r) => {
    const { X, Z, up, rd } = geo(b),
      hex = vary(r, r.pick([0xf4f1ea, 0xeef1f2, 0xe9ecee]), 0.03),
      roof = vary(r, r.pick(ROOFS), 0.04),
      brand = r.pick([
        [0xe5522f, 0xf8f4ea],
        [0x2f7fc9, 0xf2c33c],
        [0xf2b33c, 0xc8505a],
        [0x3f9a78, 0xf8f4ea],
        [0xef8a4a, 0x2f7fc9],
      ]),
      e = r.chance(0.5) ? 1 : -1,
      wash = b.w > 27 && r.chance(0.75),
      w = clamp(b.w * r.f(0.42, 0.55), 8, 16),
      d = clamp(b.d * 0.23, 4.4, 7.5),
      y = r.f(4.6, 5.2),
      kd = r.pick(['slab', 'slab', 'wing', 'vault']),
      kx = wash ? -e * (X - 1 - w / 2) * 0.72 : e * (b.w - w - 3) * r.f(0, 0.4),
      z0 = -Z + 1.3;
    const cw = clamp(b.w * 0.72, 12, 24),
      front = Z - Math.max(3, up ? rd - 1 : 3),
      cz1 = Math.max(front, z0 + d + 8.5) > Z - 1 ? Z - 1.2 : Math.max(front, z0 + d + 8.5),
      cz0 = Math.max(z0 + d + 1, cz1 - 12.5),
      V = [{ x0: kx - w / 2, x1: kx + w / 2, z0, z1: z0 + d, y0: 0, y1: 3.8, hex, roof }];
    if (wash)
      V.push({
        x0: e * (X - 3.2) - 2.3,
        x1: e * (X - 3.2) + 2.3,
        z0,
        z1: z0 + Math.min(10, d + 3),
        y0: 0,
        y1: 3.9,
        hex: brand[0],
        roof,
      });
    const can = {
      x0: -cw / 2,
      x1: cw / 2,
      z0: cz0,
      z1: cz1,
      y0: y,
      y1: y + (kd === 'vault' ? 0.5 : 0.85),
      hex: brand[0],
      roof: 0xe3e6e6,
    };
    return { hex, roof, brand, q: V[0], vols: V, can, e, kd, wash, mode: 'gas', ap: 1.2 };
  },
  (S, P, mb, lod) => {
    const { r, X, Z } = S,
      { can: c, brand, e, kd, vols: V } = P,
      w = S.b.w,
      f = S.face(V[0], 'f'),
      T = TRADE.gas;
    const y = c.y0,
      z = (c.z0 + c.z1) / 2,
      W = c.x1 - c.x0;
    if (lod > 1) {
      mb.use(brand[0], M.PLAIN).box(c.x0, y, c.z0, c.x1, c.y1, c.z1, 'xXzZ');
      mb.use(0xe3e6e6, M.ROOF_FLAT).box(c.x0, c.y1, c.z0, c.x1, c.y1, c.z1, 'Y');
    } else {
      if (kd === 'vault') {
        mb.use(brand[0], M.PLAIN).box(c.x0, y, c.z0, c.x1, c.y1, c.z1, 'xXyzZ');
        barrelRoof(
          mb,
          c.x0,
          c.z0,
          c.x1,
          c.z1,
          c.y1,
          { rise: 1.2, axis: 'x', hex: 0xe9ecee, wall: brand[1], over: 0 },
          lod,
        );
      } else {
        mb.use(0xf4f6f4, M.METAL_PANEL).box(c.x0 + 0.02, y, c.z0 + 0.02, c.x1 - 0.02, y + 0.02, c.z1 - 0.02, 'y');
        const s = kd === 'wing' ? 0.5 : 0;
        mb.use(brand[0], M.EMISSIVE, 30);
        if (s) {
          mb.quad(
            [c.x0, y + 0.02, c.z1],
            [c.x1, y + 0.02, c.z1],
            [c.x1, c.y1 + s, c.z1 + 0.35],
            [c.x0, c.y1 + s, c.z1 + 0.35],
          );
          mb.box(c.x0, y + 0.02, c.z0, c.x0, c.y1, c.z1, 'x');
          mb.box(c.x1, y + 0.02, c.z0, c.x1, c.y1, c.z1, 'X');
          mb.box(c.x0, y + 0.02, c.z0, c.x1, c.y1, c.z0, 'z');
          mb.use(0xe3e6e6, M.ROOF_FLAT).quad(
            [c.x0, c.y1 + s, c.z1 + 0.35],
            [c.x1, c.y1 + s, c.z1 + 0.35],
            [c.x1, c.y1, c.z0],
            [c.x0, c.y1, c.z0],
          );
          for (const [x, k] of [
            [c.x0, 1],
            [c.x1, 0],
          ]) {
            const t = [
              [x, c.y1, c.z0],
              [x, c.y1, c.z1],
              [x, c.y1 + s, c.z1 + 0.35],
            ];
            mb.use(brand[0], M.PLAIN);
            if (k) mb.tri(...t);
            else mb.tri(t[1], t[0], t[2]);
          }
        } else {
          mb.box(c.x0, y + 0.02, c.z0, c.x1, c.y1, c.z1, 'xXzZ');
          mb.use(0xd3d8d8, M.ROOF_FLAT).box(c.x0, c.y1, c.z0, c.x1, c.y1, c.z1, 'Y');
        }
        if (!s) {
          const o = lod ? 0.1 : 0.03;
          mb.use(brand[1], M.EMISSIVE, 40);
          for (const k of [0, 1])
            at(mb, 0, 0, k ? c.z0 : c.z1, k * Math.PI, () =>
              mb.box(-W / 2 + 0.1, y + 0.12, o, W / 2 - 0.1, y + 0.3, o, 'Z'),
            );
        }
      }
      if (kd !== 'wing') {
        const o = lod ? 0.1 : 0.03,
          k = Math.min(0.42, (c.y1 - y) * 0.5);
        mb.sign('h', T.h[0], e * W * 0.28, c.y1 - k / 2 - 0.05, c.z1 + o, k * 4, k);
      }
    }
    S.area(-X, -Z, X, Z, 'concrete');
    const two = w > 23,
      dw = Math.min(8, w * 0.32);
    if (two) {
      S.drive(-X + 1 + dw / 2, dw);
      S.drive(X - 1 - dw / 2, dw);
    } else S.drive(e * 2.3, Math.min(9, w - 6));
    const px = two ? -e * (X - dw - 2.6) : -e * (X - 1.3);
    S.put(px, Z - 1.35, 1.9, 0.9, () => {
      if (lod > 1) {
        mb.use(brand[0], M.PLAIN).cbox(px, -mb.lot.drop, Z - 1.35, 1.7, 6.6 + mb.lot.drop, 0.4, 'xXzZY');
        return;
      }
      at(mb, px, 0, Z - 1.35, HALF * 0.55 * (px > 0 ? -1 : 1), () => {
        mb.use(0xe9ecee, M.METAL_PANEL).cbox(0, 0, 0, 1.75, 6.6, 0.36);
        for (const k of [0, 1])
          at(mb, 0, 0, 0, k * Math.PI, () => {
            const o = 0.18 + (lod ? 0.1 : 0.025);
            mb.use(brand[0], M.EMISSIVE, 40).box(-0.8, 4.75, o, 0.8, 6.5, o, 'Z');
            mb.sign('s', 28, 0, 5.62, o + (lod ? 0.1 : 0.03), 1.35, 1.35);
            if (lod) return;
            for (const [i, t] of ['165', '176', '143'].entries()) {
              const Y = 3.75 - i * 0.95;
              mb.use([0xe5522f, 0xf2b33c, 0x3f9a78][i], M.PLAIN).box(-0.78, Y, o, -0.4, Y + 0.8, o, 'Z');
              mb.use(0x46546e, M.PLAIN).box(-0.36, Y, o, 0.78, Y + 0.8, o, 'Z');
              mb.use(0xfff2c0, M.EMISSIVE, 160);
              digits(mb, t.replace(/.$/, String((S.b.seed >>> i) % 10)), 0.21, Y + 0.13, o + 0.025, 0.54);
            }
          });
      });
    });
    const nI = W > 20 ? 3 : 2,
      nz = c.z1 - c.z0 > 10 ? 2 : 1;
    for (let i = 0; i < nI; i++)
      for (let j = 0; j < nz; j++) {
        const x = lerp(c.x0, c.x1, (i + 0.5) / nI),
          zz = nz > 1 ? lerp(c.z0, c.z1, j ? 0.76 : 0.24) : z,
          L = nz > 1 ? 4.4 : Math.min(6, c.z1 - c.z0 - 2);
        S.put(x, zz, 1.1, L, () => {
          if (lod > 1) return;
          if (!lod) mb.use(0xe3e6e6, M.CONCRETE).cbox(x, 0, zz, 1, 0.18, L);
          mb.use(0xf4f4f0, M.PLAIN);
          const s = lod ? 'xXzZ' : 'xXzZ';
          mb.cbox(x, 0.18, zz - (nz > 1 ? 0 : 0.0), 0.34, y - 0.18, 0.5, s);
          for (const t of [-1, 1]) pump(mb, x, zz + t * L * 0.3, t > 0 ? brand[0] : 0xe9ecee, lod);
          if (!lod) {
            mb.use(0xf2c33c, M.PLAIN);
            for (const t of [-1, 1]) mb.cyl(x, 0.18, zz + t * (L / 2 - 0.2), 0.09, 0.8, 7);
          }
        });
        for (const s of [-1, 1]) {
          const on = r.chance(0.3),
            X1 = x + s * 1.95,
            id = r.pick(['car_compact', 'car_suv', 'car_kei', 'car_wagon', 'truck_kei', 'car_sedan']);
          if (on) S.put(X1, zz, 1.95, 4.8, () => prop(mb, id, X1, 0, zz, s > 0 ? 0 : Math.PI));
        }
      }
    if (!lod) {
      mb.use(0xfff0cc, M.EMISSIVE, 130);
      for (let i = 0; i < nI * 2; i++)
        for (const t of [0.25, 0.75]) {
          const x = lerp(c.x0, c.x1, (i + 0.5) / (nI * 2)),
            zz = lerp(c.z0, c.z1, t);
          mb.cbox(x, y - 0.025, zz, 0.7, 0, 0.5, 'y');
        }
    }
    f.glass(0.4, f.L * 0.62, 0.05, 2.7, { hex: 0xf4f4f0 });
    f.entry(f.L * 0.62 + 0.95, 1.4, 2.3, { hex: 0xf4f4f0 });
    f.bar(3.05, 3.6, brand[0], 0.08);
    if (f.L > 9.5)
      f.put(f.L - 1.4, 0, 2.3, 2.8, 0.35, (m, l) => rollerDoor(m, f.L - 2.5, f.L - 0.3, 0, 0, 2.75, { open: 0.5 }, l));
    f.plate(f.L * 0.3, 2.78, 0.01, 0);
    if (V[1]) {
      const v = V[1],
        L = v.x1 - v.x0;
      S.face(v, 'f').put(L / 2, 0, 3.5, 3, 0.1, (m, l) => {
        if (l > 1) return;
        const o = l ? 0.1 : 0.03;
        m.use(0x5b6884, M.PLAIN).box(L / 2 - 1.7, 0, o, L / 2 + 1.7, 2.9, o, 'Z');
        if (l) return;
        for (const [i, k] of [-1.35, -1, 1, 1.35].entries())
          m.use(i % 2 ? 0x4f86c6 : 0xf8f4ea, M.PLAIN).cyl(L / 2 + k, 0.1, 0.24, 0.17, 2.7, 7);
        m.use(0xf2c33c, M.PLAIN).box(L / 2 - 1.8, 2.92, 0, L / 2 + 1.8, 2.99, 0.12, 'xXyYZ');
      });
      S.face(v, 'f').board(L / 2, 3.1, 2.6, 0.62, 35, { hex: 0xf8f4ea, d: 0.1 });
      for (const s of 'lr') {
        const g = S.face(v, s);
        g.row(3, 1.2, 1.6, 1.4, { kind: 'fixed', sill: false });
      }
      S.face(v, 'b').life(2);
      flat(S, v, { density: 0.2 });
    }
    S.face(V[0], 'b').life(5);
    flat(S, V[0], { density: 0.5 });
    for (const s of 'lr') S.face(V[0], s).life(2);
    S.some({ x0: P.q.x0, x1: P.q.x1, z0: P.q.z1 + 0.1, z1: P.q.z1 + 1 }, 3, 0.9, 0.8, (x, zz) => {
      if (!lod)
        for (let i = 0; i < 4; i++) mb.use(i % 2 ? 0x5b6880 : 0x4a5568, M.PLAIN).cyl(x, i * 0.2, zz, 0.32, 0.19, 9);
    });
    S.put(P.q.x1 + 0.9, P.q.z1 - 1, 1.3, 1, () => prop(mb, 'vending_machine', P.q.x1 + 0.9, 0, P.q.z1 - 1));
    if (P.wash)
      S.some(
        { x0: -e * X + (e > 0 ? 1 : -3), x1: -e * X + (e > 0 ? 3 : -1), z0: -Z + 1.5, z1: P.q.z1 },
        1,
        1.4,
        1.4,
        (x, zz) => prop(mb, 'crates', x, 0, zz),
      );
    finish(S, { edge: r.pick(['bed', 'hedge', 'flags', 'pipe']), border: 'block', h: 1.6, ground: 'concrete' });
  },
);

const dealer = make(
  {
    id: 'su_dealer',
    trade: 'car',
    zh: '汽车展厅',
    zones: { SUBURB: 0.7, MIXED: 0.3 },
    w: [20, 66],
    d: [18, 54],
    floors: [1, 2],
    floorH: 4.4,
    int: [0.1, 1],
    slope: false,
  },
  (b, r) => {
    const P = lot(b, r, { W: [12, 42], D: [8.5, 22], k: [0.55, 0.45], modes: { direct: 0.5 } }),
      { q } = P,
      W = q.x1 - q.x0,
      D = q.z1 - q.z0,
      e = r.chance(0.5) ? 1 : -1,
      H = b.floors > 1 ? 7.6 : r.f(4.4, 5),
      m = lerp(q.x0, q.x1, e > 0 ? r.f(0.58, 0.7) : r.f(0.3, 0.42)),
      a = e > 0 ? { ...q, x1: m } : { ...q, x0: m },
      c = e > 0 ? { ...q, x0: m } : { ...q, x1: m },
      kd = r.pick(['slab', 'frame', 'slant']);
    P.brand = r.pick([
      [0x2f6fb5, 0xe9ecee],
      [0xd9452f, 0xe9ecee],
      [0x55657e, 0xe9ecee],
      [0x3f8f80, 0xf8f4ea],
      [0xe9ecee, 0xd9452f],
      [0xef8a4a, 0xe9ecee],
    ]);
    const V = [
      vol(a, 0, H, { hex: kd === 'frame' ? P.brand[0] : P.hex, roof: P.roof }),
      vol(cut(c, 0, 0, 0, Math.min(3, D * 0.22)), 0, b.floors > 1 ? 5.4 : H - 0.8, {
        hex: r.pick([0xe3e8ec, 0xd8dfe4, 0xe9e4d8]),
        mats: M.METAL_PANEL,
        roof: P.roof,
      }),
    ];
    return Object.assign(P, { vols: V, kd, e, H, used: r.chance(0.35), fac: FAR.CURTAIN });
  },
  (S, P, mb, lod) => {
    const { r, q: s, X, Z } = S,
      {
        q,
        brand,
        kd,
        H,
        vols: [a, c],
      } = P,
      p = pyl(r, 'car', brand, { hs: [7, 11], kinds: [2, 1, 3, 1] }),
      f = S.face(a, 'f'),
      sh = 3.5,
      dep = Math.min(6.4, a.z1 - a.z0 - 1.5),
      L = f.L;
    a.mats = { f: -1, b: M.PLASTER, l: M.PLASTER, r: M.PLASTER };
    const yb = lod > 1 ? -S.b.drop : 0;
    f.run(() => {
      mb.use(a.hex, M.METAL_PANEL).box(0, sh, 0, L, H, 0, 'Z');
      mb.box(0, yb, 0, 0.5, sh, 0, 'Z');
      mb.box(L - 0.5, yb, 0, L, sh, 0, 'Z');
    });
    showroom(S, f, 0.5, L - 0.5, sh, dep, {
      hex: 0xb9c4cc,
      step: 3,
      inside: (m, y) => {
        const n = Math.max(1, Math.floor((L - 3) / 3.6));
        for (let i = 0; i < n; i++)
          prop(
            m,
            s.weighted(...NEW),
            lerp(2, L - 2, (i + 0.5) / n),
            y,
            -dep * 0.52,
            s.f(-0.5, 0.5) + 0.35,
            1,
            s.i(1, 999),
          );
        m.use(brand[0], M.PLAIN).box(L * 0.3, 1.2, -dep + 0.04, L * 0.7, 2.9, -dep + 0.04, 'Z');
        m.sign('h', p.h1, L / 2, 2.2, -dep + 0.08, Math.min(4, L * 0.32));
      },
    });
    f.board(
      L * r.pick([0.3, 0.5]),
      H > 6 ? H - 1.55 : sh + 0.12,
      Math.min(5.6, L * 0.5),
      H > 6 ? 1.2 : Math.min(0.95, H - sh - 0.25),
      p.h1,
      { hex: brand[0], lamps: false },
    );
    if (H > 6) f.glass(0.6, L - 0.6, sh + 0.55, sh + 2.2, { hex: 0xb9c4cc, glass: 0xe3eef2 });
    if (kd !== 'frame') f.bar(H - 0.35, H - 0.08, brand[0], 0.12);
    if (kd === 'slant') {
      const w = Math.min(1.6, P.ap - 0.2);
      mb.use(brand[0], M.METAL_PANEL);
      const x0 = a.x0 - 0.02,
        x1 = a.x1 + 0.02,
        z = a.z1;
      canopy(S, x0 + 0.1, z, x1 - 0.1, z + w, sh + 0.02 - 0.0, { th: 0.09, hex: brand[0], n: 2 });
    }
    const g = S.face(c, 'f'),
      n = Math.max(1, Math.floor((g.L - 0.4) / 4));
    for (let i = 0; i < n; i++) {
      const x = lerp(0.2, g.L - 0.2, (i + 0.5) / n),
        op = r.pick([0, 0, 0.9]);
      g.put(x, 0, 3.4, 3.35, 0.34, (m, l) =>
        rollerDoor(m, x - 1.65, x + 1.65, 0, 0, 3.3, { hex: 0xdfe5e8, open: op }, l),
      );
    }
    g.board(g.L / 2, 3.42, Math.min(3.6, g.L * 0.8), 0.6, r.pick([115, 123]), { hex: 0xf4f1ea, d: 0.1 });
    for (const v of [a, c]) {
      for (const e of 'lr') {
        const w = S.face(v, e);
        w.row(Math.max(1, Math.round(w.L / 3.4)), 1, 2, 1.7, { kind: 'fixed', nx: 1, sill: false });
        if (v.y1 > 6) w.row(Math.max(1, Math.round(w.L / 3.4)), 4.4, 1.8, 1.2, {});
      }
      S.face(v, 'b').life(5, { win: 1 });
      flat(S, v, { density: 0.4 });
    }
    S.area(c.x0, c.z1, c.x1, c.z1 + 4, 'concrete');
    if (P.mode === 'side') {
      const x0 = P.s < 0 ? -X + 0.6 : q.x0,
        x1 = P.s < 0 ? q.x1 : X - 0.6,
        z0 = q.z1 + P.ap;
      if (Z - 1.2 - z0 > 4.4 || S.up === false)
        for (let x = x0 + 1.8; x < x1 - 2.6; x += 3.2)
          S.put(x, Math.min(Z - 3.2, z0 + 2.7), 3, 4.7, () =>
            prop(mb, r.weighted(...NEW), x, 0, Math.min(Z - 3.2, z0 + 2.7), 0.4, 1, 1 + ((x * 7) | 0)),
          );
    }
    forecourt(S, P, { sign: p, walk: 'tile', cars: P.used ? RETAIL : NEW, fill: P.used ? 0.9 : 0.7 });
    {
      const y = 4.6,
        xs = [-X + 0.35, 0, X - 0.35],
        z = Z - 0.35;
      let ok = !S.up && r.chance(0.7);
      for (const x of xs) if (!S.free(x - 0.12, z - 0.12, x + 0.12, z + 0.12)) ok = ok && x !== 0;
      if (ok) {
        for (const x of [xs[0], xs[2]])
          if (S.put(x, z, 0.2, 0.2, () => {}) && !lod) mb.use(0xe9ecee, M.PLAIN).cyl(x, 0, z, 0.05, y + 0.1, 6);
        const n = Math.round(S.b.w / 1.1),
          at2 = (i) => [lerp(xs[0], xs[2], i / n), y - Math.sin((i / n) * Math.PI) * 1.1, z];
        for (let i = 0; i < n && !lod; i++) {
          const A = at2(i),
            B = at2(i + 1),
            m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2 - 0.55, z],
            k = [0xe5522f, 0xf2c33c, 0x2f7fc9, 0x3f9a78, 0xf8f4ea][i % 5];
          mb.use(k, M.PLAIN).tri(m, B, A);
          mb.tri(B, m, A);
        }
      }
    }
    street(S, q, P.ap, { vend: 0.3, bikes: 0.1, people: 1 });
    service(S, q, { n: 3 });
    finish(S, { edge: r.pick(['flags', 'flags', 'bed', 'pipe']), border: r.pick(['mesh', 'block', 'metal']) });
  },
);

// ------------------------------------------------------------------------------------------------ big stores
/** Parking floor below a raised store: columns, cars, a hall with lifts. */
function under(S, q, hall, y, { r, hex = 0xdde2e5 } = {}) {
  const { mb, lod } = S,
    a = { x0: q.x0 + 0.7, x1: q.x1 - 0.7, z0: q.z0 + 0.7, z1: q.z1 - 0.7 },
    B = bands(a.z1 - a.z0),
    nx = Math.max(2, Math.round((a.x1 - a.x0) / 8));
  for (const [v, dir] of B.rows)
    for (const [x0, x1] of hall.x0 > a.x0 + 3
      ? [[a.x0, hall.x0 - 0.6]].concat(hall.x1 < a.x1 - 3 ? [[hall.x1 + 0.6, a.x1]] : [])
      : [[hall.x1 + 0.6, a.x1]])
      parkedCars(mb, x0 + 0.3, x1, a.z1 - v, 0, { dir: -dir, fill: 0.6, cars: RETAIL }, r, lod);
  if (lod > 1) return;
  const nz = Math.max(1, Math.round((a.z1 - a.z0) / 10));
  for (let i = 0; i <= nx; i++)
    for (let j = 0; j <= nz; j++) {
      const x = lerp(q.x0 + 0.4, q.x1 - 0.4, i / nx),
        z = lerp(q.z0 + 0.4, q.z1 - 0.4, j / nz);
      if (x > hall.x0 - 0.5 && x < hall.x1 + 0.5 && z > hall.z0 - 0.5 && z < hall.z1 + 0.5) continue;
      if (lod && j > 0 && j < nz) continue;
      mb.use(hex, M.CONCRETE).cbox(x, 0, z, 0.55, y, 0.55, 'xXzZ');
      if (!lod) mb.use(0xf2c33c, M.PLAIN).cbox(x, 0, z, 0.61, 1, 0.61);
    }
  mb.use(mixHex(hex, 0x55657e, 0.25), M.CONCRETE).box(q.x0 + 0.5, 0, q.z0 + 0.04, q.x1 - 0.5, y, q.z0 + 0.22, 'xXzZ');
}
const electro = make(
  {
    id: 'su_electro',
    trade: 'electro',
    zh: '家电量贩店',
    zones: { SUBURB: 0.8, MIXED: 0.75 },
    w: [32, 92],
    d: [27, 72],
    floors: [1, 3],
    floorH: 5,
    int: [0.05, 1],
    slope: false,
  },
  (b, r) => {
    const P = lot(
        b,
        r,
        { W: [20, 66], D: [15, 40], k: [0.58, 0.54], modes: { front: 1.4, tight: 0.35, direct: 0.15 } },
        { hex: [0xf4f1ea, 0xeef1f2, 0xe3e8ec, 0xf2e4d0, 0xf6e6b4, 0xdce9f2] },
      ),
      { q } = P,
      W = q.x1 - q.x0,
      D = q.z1 - q.z0,
      e = r.chance(0.5) ? 1 : -1,
      H = Math.max(1, b.floors) * 4.7 + 1.2,
      kd =
        b.floors > 1 && D < 32 ? r.pick(['pile', 'corner', 'portal', 'pile']) : r.pick(['corner', 'portal', 'stripe']);
    P.brand = r.pick([
      [0xe5522f, 0xf2c33c],
      [0x2f7fc9, 0xf2c33c],
      [0xf2b33c, 0xe5522f],
      [0xd8446a, 0xf8f4ea],
      [0x3f8fc0, 0xf8f4ea],
    ]);
    let V, ex;
    if (kd === 'pile') {
      const w = clamp(W * 0.24, 7, 13),
        x = e > 0 ? q.x1 - w - 0.5 : q.x0 + 0.5;
      ex = { x0: x, x1: x + w, z0: q.z1 - Math.min(9, D * 0.5), z1: q.z1 + Math.min(1.2, P.ap - 0.4) };
      V = [
        vol(q, 3.6, H + 1, { hex: P.hex, mats: M.METAL_PANEL, roof: P.roof }),
        vol(ex, 0, H + 2.6, { hex: P.brand[0], roof: P.roof }),
      ];
    } else if (kd === 'corner') {
      const w = clamp(W * 0.26, 7, 14);
      ex = { x0: e > 0 ? q.x1 - w : q.x0 - 0.35, x1: e > 0 ? q.x1 + 0.35 : q.x0 + w, z0: q.z1 - w * 0.8, z1: q.z1 };
      V = [
        vol({ ...q, z1: q.z1 - 1.2 }, 0, H, { hex: P.hex, mats: M.METAL_PANEL, roof: P.roof }),
        vol(ex, 0, H + 2.4, { hex: P.brand[0], roof: P.roof }),
      ];
    } else {
      const w = clamp(W * 0.3, 7, 16),
        x = mid(q) + e * W * r.f(0, 0.25);
      ex = { x0: x - w / 2, x1: x + w / 2, z0: q.z1 - 1.2, z1: q.z1 };
      V = [
        vol({ ...q, z1: q.z1 - 1.2 }, 0, H, { hex: P.hex, mats: M.METAL_PANEL, roof: P.roof }),
        vol(ex, 0, H + (kd === 'portal' ? 2 : 0.9), { hex: P.brand[0], roof: P.roof }),
      ];
    }
    return Object.assign(P, { vols: V, kd, e, H, ex });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      {
        q,
        brand,
        kd,
        H,
        vols: [a, t],
      } = P,
      p = pyl(r, 'electro', brand, { hs: [10, 17], kinds: [4, 2, 0, 1] });
    p.w = Math.min(3.6, p.w * 1.35);
    if (kd === 'pile') {
      under(S, q, t, 3.6, { r });
      S.claim(q.x0, q.z0, q.x1, q.z1);
    }
    forecourt(S, P, { sign: p, wide: 6.5 });
    const f = S.face(a, 'f'),
      g = S.face(t, 'f'),
      c = g.L / 2,
      up = kd === 'pile' ? 3.6 : 0;
    g.entry(c, 3, 2.5, { hex: 0xf4f4f0 });
    g.glass(0.4, c - 1.8, 0.05, 3, { hex: 0xf4f4f0, glass: 'display' });
    g.glass(c + 1.8, g.L - 0.4, 0.05, 3, { hex: 0xf4f4f0, glass: 'display' });
    const bh = clamp(g.L / 4 + 0.1, 1.5, 3);
    g.board(c, t.y1 - bh - 0.7, g.L - 0.8, bh, p.h1, { hex: brand[1], d: 0.3 });
    if (t.y1 - bh - 0.9 - 3.4 > 1.4)
      g.glass(0.8, g.L - 0.8, 3.35, t.y1 - bh - 1, {
        hex: 0xf4f4f0,
        glass: 0xdbeaf4,
        ny: Math.max(1, Math.round((t.y1 - bh - 4.4) / 2)),
      });
    const free = t.x0 - q.x0 > q.x1 - t.x1 ? [0, t.x0 - q.x0] : [t.x1 - q.x0, q.x1 - q.x0],
      fw = free[1] - free[0],
      fc = (free[0] + free[1]) / 2;
    if (fw > 6) {
      const w = Math.min(fw * 0.62, 11);
      f.board(fc - fw * 0.08, a.y1 - w / 4 - 1.3, w, w / 4, p.h1, { hex: brand[0], d: 0.25, lamps: true });
      const n = Math.min(4, Math.floor(fw / 6));
      for (let i = 0; i < n; i++)
        f.board(
          free[0] + ((i + 0.5) * fw) / n,
          up + (up ? 0.5 : 3.3),
          Math.min(3.6, fw / n - 0.8),
          0.95,
          r.pick(TRADE.electro.h.concat(24, 15, 32)),
          { hex: r.pick([0xf4f1ea, 0xf2d95c, 0xdcebf4]), d: 0.12 },
        );
    }
    if (!up) {
      f.glass(Math.max(0.6, free[0] + 0.6), Math.min(f.L - 0.6, free[1] - 0.6), 0.05, 2.7, { hex: 0x8b99a8 });
    }
    const st = r.pick(['ribs', 'bands', 'panels', 'bands']);
    for (const e of 'flrb') {
      const w = S.face(a, e);
      if (e === 'b') w.life(9, { doors: up ? 0 : 2 });
      else if (e !== 'f' && !up && w.L > 14)
        w.put(w.L * 0.5, 0, 3.8, 3.6, 0.35, (m, l) =>
          rollerDoor(m, w.L * 0.5 - 1.8, w.L * 0.5 + 1.8, 0, 0, 3.5, {}, l),
        );
      if (e !== 'b' && e !== 'f' && w.L > 9)
        w.board(w.L * (e === 'l' ? 0.7 : 0.3), a.y1 - 3, 7, 1.75, p.h1, { hex: brand[0] });
      clad(w, st, brand[0]);
    }
    for (const e of 'lrb') {
      const w = S.face(t, e);
      w.board(w.L / 2, t.y1 - 2.2, Math.min(5, w.L - 1), 1.2, p.h2, { hex: brand[1], d: 0.1 });
    }
    const rp = r.chance(0.55);
    if (rp) roofPark(S, { ...a, z1: Math.min(a.z1, t.z0) });
    else
      flat(
        S,
        { ...a, z1: Math.min(a.z1, t.z0 > a.z0 + 8 ? t.z0 - 0.35 : a.z1) },
        { big: true, density: 0.5, avoid: [{ x0: t.x0 - 0.35, x1: t.x1 + 0.35, z0: t.z0 - 0.35, z1: t.z1 + 0.35 }] },
      );
    flat(S, t, { density: 0.3 });
    street(S, q, P.ap, { people: 3 });
    service(S, q, { n: 6, big: true });
    finish(S, {
      edge: r.pick(['bed', 'flags', 'hedge', 'pipe']),
      border: r.pick(['mesh', 'mesh', 'block', 'hedge']),
      trees: 0.8,
    });
  },
);

const home = make(
  {
    id: 'su_home',
    trade: 'home',
    zh: '家居建材中心',
    zones: { SUBURB: 0.8, MIXED: 0.7 },
    w: [30, 92],
    d: [27, 74],
    floors: [1, 1],
    floorH: 6.5,
    int: [0, 0.9],
    slope: false,
  },
  (b, r) => {
    const P = lot(
        b,
        r,
        { W: [18, 62], D: [14, 38], k: [0.56, 0.5], modes: { front: 1.6, side: 0.7, tight: 0.12, direct: 0.1 } },
        { hex: [0xf4f1ea, 0xe9e4d2, 0xe3e8ec, 0xdce6e2, 0xf2e4d0] },
      ),
      { q } = P,
      W = q.x1 - q.x0,
      e = r.chance(0.5) ? 1 : -1,
      H = r.f(5.4, 6.8),
      kd = r.pick(['gables', 'gables', 'long', 'flat', 'vault']),
      yard = W > 26 ? clamp(W * 0.24, 7, 14) : 0,
      h = e > 0 ? { ...q, x1: q.x1 - yard } : { ...q, x0: q.x0 + yard };
    P.brand = r.pick([
      [0x3f8f5a, 0xf2d95c],
      [0x2f6fb5, 0xf2c33c],
      [0xe5622f, 0xf8f4ea],
      [0xd9452f, 0xf8f4ea],
      [0x8f5a3a, 0xf2d95c],
    ]);
    P.roof = vary(r, r.pick(METAL));
    const w = h.x1 - h.x0,
      V = [],
      z1 = h.z1 - 3;
    if (kd === 'gables') {
      const n = Math.max(1, Math.round(w / 14));
      for (let i = 0; i < n; i++)
        V.push({
          x0: h.x0 + (w * i) / n,
          x1: h.x0 + (w * (i + 1)) / n,
          z0: h.z0 + (i % 2) * 0.6,
          z1: z1 - (i % 2) * 0.6,
          y0: 0,
          y1: H - 0.5 + (i % 2) * 0.35,
          hex: P.hex,
          mats: M.CORRUGATED,
          top: {
            k: 'gable',
            rise: (w / n) * 0.16,
            axis: 'z',
            over: 0.06,
            hex: P.roof,
            mat: M.ROOF_METAL,
            gable: P.hex,
            gableMat: M.CORRUGATED,
            ridge: false,
          },
        });
    } else
      V.push(
        vol({ ...h, z1 }, 0, H, {
          hex: P.hex,
          mats: M.CORRUGATED,
          roof: P.roof,
          ...(kd === 'flat'
            ? {}
            : {
                top:
                  kd === 'long'
                    ? {
                        k: 'gable',
                        rise: (z1 - h.z0) * 0.13,
                        axis: 'x',
                        over: 0.4,
                        hex: P.roof,
                        mat: M.ROOF_METAL,
                        gable: P.hex,
                        gableMat: M.CORRUGATED,
                        ridge: false,
                      }
                    : { k: 'barrel', rise: (z1 - h.z0) * 0.14, axis: 'x', over: 0.3, hex: P.roof, wall: P.hex },
              }),
        }),
      );
    const gw = clamp(w * 0.36, 7, 15),
      gx = clamp(mid(h) + e * w * r.f(-0.25, 0.25), h.x0 + gw / 2 + 0.4, h.x1 - gw / 2 - 0.4);
    V.push({
      x0: gx - gw / 2,
      x1: gx + gw / 2,
      z0: z1,
      z1: h.z1 - 0.4,
      y0: 0,
      y1: H + r.f(1, 2.4),
      hex: P.brand[0],
      roof: P.roof,
    });
    return Object.assign(P, { vols: V, kd, e, H, h, yard, z1 });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      { q, h, brand, kd, H, e, yard, z1, vols: V } = P,
      t = V[V.length - 1],
      p = pyl(r, 'home', brand, { hs: [9, 15], kinds: [4, 1.2, 0, 1.4] });
    p.w = Math.min(3.6, p.w * 1.3);
    if (p.kind === 'gate') p.w = 4.6;
    forecourt(S, P, {
      sign: p,
      cars: [
        ['car_kei', 'car_wagon', 'car_minivan', 'truck_kei', 'car_suv', 'car_compact', 'van_delivery'],
        [4, 3, 3, 3, 2, 3, 1],
      ],
    });
    const g = S.face(t, 'f'),
      c = g.L / 2,
      bh = clamp(g.L / 4.2, 1.4, 2.8);
    g.entry(c, 2.8, 2.4, { hex: 0xf4f4f0 });
    g.glass(0.4, c - 1.7, 0.05, 2.6, { hex: 0xf4f4f0 });
    g.glass(c + 1.7, g.L - 0.4, 0.05, 2.6, { hex: 0xf4f4f0 });
    g.board(c, t.y1 - bh - 0.55, g.L - 0.9, bh, p.h1, { hex: brand[1], d: 0.25, lamps: true });
    for (const [a, b] of [
      [h.x0, t.x0],
      [t.x1, h.x1],
    ])
      if (b - a > 3) {
        const cx = r.pick([0xb7d2e6, 0xdfe5e4, 0xc9dcd0]);
        canopy(S, a + 0.1, z1 + 0.02, b - 0.1, h.z1 + 0.4, 3.1, { th: 0.16, hex: cx, fascia: brand[0] });
        const n = Math.floor((b - a - 0.6) / 1.5);
        for (let i = 0; i < n; i++) {
          const x = a + 0.9 + i * 1.5;
          if (i % 5 === 4) continue;
          S.put(x, z1 + 0.8, 1.25, 1.1, () => pallet(S, x, z1 + 0.75, S.q.i(0, 3)));
        }
        if (b - a > 6)
          S.put((a + b) / 2, h.z1 - 0.45, Math.min(5, b - a - 2.4), 1.2, () =>
            flowerTable(S, (a + b) / 2, h.z1 - 0.45, Math.min(5, b - a - 2.4) - 0.1),
          );
      }
    for (const v of V.slice(0, -1)) {
      const f = S.face(v, 'f');
      f.glass(1, f.L - 1, 0.05, 2.5, { hex: 0x8b99a8 });
      if (lod < 2 || kd !== 'gables') f.bar(3.5, 4.3, brand[0], 0.08);
      for (const s of 'lr') {
        const w = S.face(v, s);
        if (w.L > 10) {
          w.put(w.L * 0.5, 0, 3.8, 3.6, 0.35, (m, l) =>
            rollerDoor(m, w.L * 0.5 - 1.8, w.L * 0.5 + 1.8, 0, 0, 3.5, { open: 0.3 }, l),
          );
          w.board(w.L * 0.25, H - 2.6, Math.min(5.5, w.L * 0.34), 1.3, p.h1, { hex: brand[0] });
        }
        w.bar(3.8, 4.3, brand[0], 0.08);
      }
      const k = S.face(v, 'b');
      k.life(7, { doors: 1 });
      if (!v.top) flat(S, v, { density: 0.4 });
    }
    if (yard) {
      const x0 = e > 0 ? h.x1 + 0.3 : q.x0,
        x1 = e > 0 ? q.x1 : h.x0 - 0.3,
        z0 = q.z0,
        zz = h.z1 - 0.3;
      S.area(x0, z0, x1, zz, 'gravel');
      S.claim(x0, z0 - 0.12, x1, z0 + 0.12).claim(e > 0 ? x1 - 0.12 : x0 - 0.12, z0, e > 0 ? x1 + 0.12 : x0 + 0.12, zz);
      for (const x of [x0 + 0.7, (x0 + x1) / 2, x1 - 0.7])
        for (const z of [lerp(z0, zz, 0.55) + 0.3, zz - 0.7]) S.claim(x - 0.1, z - 0.1, x + 0.1, z + 0.1);
      if (lod < 3) {
        fence(
          mb,
          e > 0
            ? [
                [x1, zz],
                [x1, z0],
                [x0 + 0.2, z0],
              ]
            : [
                [x1 - 0.2, z0],
                [x0, z0],
                [x0, zz],
              ],
          0,
          { kind: 'mesh', h: 2, hex: brand[0] },
          lod,
        );
        mb.use(0xe3efe6, M.GLASS_ROOF);
        const y = 3.4,
          rz = lerp(z0, zz, 0.55);
        mb.box(x0 + 0.4, y, rz, x1 - 0.4, y + 0.08, zz - 0.4, 'xXyYzZ');
        if (!lod)
          for (const x of [x0 + 0.7, (x0 + x1) / 2, x1 - 0.7])
            for (const z of [rz + 0.3, zz - 0.7]) {
              mb.use(0xe9ecee, M.PLAIN).cbox(x, 0, z, 0.12, y, 0.12, 'xXzZ');
            }
      }
      const A = { x0: x0 + 0.5, x1: x1 - 0.5, z0: z0 + 0.5, z1: zz - 0.5 },
        n = Math.min(5, Math.floor((A.z1 - A.z0) / 2.7)),
        l = Math.min(5, A.x1 - A.x0 - 2.2);
      for (let i = 0; i < n; i++) {
        const z = A.z1 - 1 - i * 2.7,
          x = mid(A);
        if (l > 2)
          S.put(x, z, l, 1.25, () =>
            i < 3
              ? flowerTable(S, x, z, l - 0.1)
              : (() => {
                  if (lod) return;
                  for (let j = 0; j < 4; j++)
                    mb.use(j % 2 ? 0xd3ae82 : 0xc79a6c, M.WOOD).cbox(
                      x,
                      j * 0.26,
                      z,
                      l - 0.3 - (j % 2) * 0.1,
                      0.24,
                      1.05,
                    );
                })(),
          );
      }
      S.some(
        A,
        5,
        1,
        1,
        (x, z) => {
          const k = r.pick(['round', 'pine', 'column', 'sakura']),
            y = r.f(1.7, 2.8);
          yardTree(mb, x, 0, z, y, { kind: k }, r, lod);
        },
        r,
      );
    }
    carts(S, t.x0 - 0.8, h.z1 + 0.9, 3);
    carts(S, t.x1 + 0.8, h.z1 + 0.9, 4);
    street(S, { ...q, z1: q.z1 }, P.ap, { people: 3 });
    if (P.mode !== 'tight') {
      const x = e > 0 ? h.x0 + 1.4 : h.x1 - 1.4;
      S.put(x, q.z1 + 0.95, 1.6, 1.4, () => prop(mb, 'crates', x, 0, q.z1 + 0.95));
    }
    service(S, { ...h, z1 }, { n: 5, big: true });
    finish(S, {
      edge: r.pick(['bed', 'flags', 'hedge', 'pipe']),
      border: r.pick(['mesh', 'mesh', 'block']),
      trees: 0.8,
    });
  },
);

const market = make(
  {
    id: 'su_super',
    trade: 'food',
    zh: '郊外超市',
    zones: { SUBURB: 1, MIXED: 0.6 },
    w: [25, 84],
    d: [23, 66],
    floors: [1, 2],
    floorH: 5,
    int: [0, 1],
    slope: false,
  },
  (b, r) => {
    const P = lot(b, r, { W: [15, 54], D: [11, 34], k: [0.55, 0.47], modes: { front: 1.4 } }),
      { q } = P,
      W = q.x1 - q.x0,
      D = q.z1 - q.z0,
      e = r.chance(0.5) ? 1 : -1,
      H = b.floors > 1 ? 9 : r.f(4.8, 5.8),
      kd = r.pick(['canopy', 'gabled', 'wave', 'canopy', 'tower']),
      tn = W > 26 && r.chance(0.7) ? clamp(W * 0.27, 6, 13) : 0;
    P.brand = r.pick([
      [0x4f9f5a, 0xf2d95c],
      [0xe5522f, 0xf8f4ea],
      [0xef8a4a, 0x4f8f5a],
      [0x3f8fc0, 0xf8f4ea],
      [0xd8688a, 0xf8f4ea],
      [0x8cc06a, 0xf8f4ea],
    ]);
    const m = e > 0 ? { ...q, x1: q.x1 - tn } : { ...q, x0: q.x0 + tn },
      w = m.x1 - m.x0,
      V = [
        vol(cut(m, 0, 0, 0, 1.4), 0, H, {
          hex: P.hex,
          roof: P.roof,
          mats: r.pick([M.PLASTER, M.METAL_PANEL, M.TILE_SMALL]),
        }),
      ];
    const n = w > 24 && kd !== 'tower' ? 2 : 1,
      ew = clamp(w * 0.24, 5, 9),
      xs = n > 1 ? [m.x0 + w * 0.22, m.x0 + w * 0.78] : [m.x0 + w * r.pick([0.3, 0.5, 0.7])];
    for (const x of xs)
      V.push({
        x0: x - ew / 2,
        x1: x + ew / 2,
        z0: m.z1 - 1.4,
        z1: m.z1,
        y0: 0,
        y1: kd === 'tower' ? H + 3.6 : kd === 'canopy' ? H + 0.9 : Math.min(H - 0.4, 4.9),
        hex: kd === 'gabled' ? mixHex(P.hex, 0xffffff, 0.4) : P.brand[0],
        roof: P.roof,
        ...(kd === 'gabled'
          ? { top: { k: 'gable', rise: ew * 0.3, axis: 'z', over: 0.35, hex: P.brand[0], mat: M.ROOF_METAL } }
          : kd === 'wave'
            ? { top: { k: 'barrel', rise: ew * 0.25, axis: 'z', over: 0.3, hex: P.brand[0], wall: 0xf4f1ea } }
            : {}),
      });
    if (tn)
      V.push(
        vol(
          e > 0
            ? { x0: m.x1, x1: q.x1, z0: q.z1 - Math.min(D, 10), z1: q.z1 - 0.7 }
            : { x0: q.x0, x1: m.x0, z0: q.z1 - Math.min(D, 10), z1: q.z1 - 0.7 },
          0,
          4,
          { hex: mixHex(P.hex, 0xe9d9c3, 0.5), roof: P.roof, ten: 1 },
        ),
      );
    return Object.assign(P, { vols: V, kd, e, H, m, n, tn });
  },
  (S, P, mb, lod) => {
    const { r, q: s } = S,
      { q, brand, kd, H, m, n, vols: V } = P,
      a = V[0],
      E = V.slice(1, 1 + n),
      T = P.tn ? V[1 + n] : null,
      p = pyl(r, 'food', brand, { hs: [7.5, 13], kinds: [4, 1.6, 1, 1] });
    if (T) T.mats = { f: lod > 1 ? M.SHOPFRONT : -1, b: M.PLASTER, l: M.PLASTER, r: M.PLASTER };
    forecourt(S, P, { sign: p, wide: 6.3 });
    const f = S.face(a, 'f');
    for (const [i, t] of E.entries()) {
      const g = S.face(t, 'f'),
        c = g.L / 2,
        h = t.y1 - 2.95;
      g.entry(c, 2.5, 2.4, { hex: 0xf4f4f0 });
      if (g.L > 5.4) {
        g.glass(0.35, c - 1.55, 0.05, 2.5, { hex: 0xf4f4f0 });
        g.glass(c + 1.55, g.L - 0.35, 0.05, 2.5, { hex: 0xf4f4f0 });
      }
      const bh = clamp(Math.min(h - 0.2, (g.L - 0.6) / 4), 0.6, 2);
      g.board(
        c,
        2.72 + (kd === 'tower' ? h - bh - 0.5 : Math.max(0, (h - bh) * 0.4)),
        Math.min(g.L - 0.5, bh * 4.4),
        bh,
        i ? p.h2 : p.h1,
        { hex: 0xf8f4ea, d: 0.14 },
      );
      if (kd === 'tower') {
        g.plate(c, 3.1, Math.min(2.6, h - bh - 1), p.s);
      }
    }
    const cut2 = E.map((t) => [t.x0, t.x1]).sort((u, v) => u[0] - v[0]);
    let x = m.x0;
    const cy = Math.min(3.3, H - 1.2),
      cx = r.pick([0xe9ecee, brand[0], 0xdfe5e4]),
      can = kd !== 'tower' || r.chance(0.5);
    for (const [c0, c1] of [...cut2, [m.x1, m.x1]]) {
      if (c0 - x > 2.6) {
        if (can) {
          canopy(S, x + 0.05, a.z1 + 0.02, c0 - 0.05, m.z1 + 0.5, cy, { th: 0.35, hex: cx, fascia: brand[0] });
          f.claim(x - a.x0, c0 - a.x0, cy, cy + 0.4);
        }
        f.glass(x - a.x0 + 0.5, c0 - a.x0 - 0.5, 0.05, 2.7, {
          hex: 0x8b99a8,
          dado: r.chance(0.5) ? brand[0] : undefined,
        });
        const w = Math.min((c0 - x) * 0.6, 9),
          y = cy + 0.6;
        if (H - y > 1.1)
          f.board((x + c0) / 2 - a.x0, y, Math.min(w, (H - y - 0.25) * 4.4), Math.min(w / 4, H - y - 0.25), p.h1, {
            hex: brand[0],
            d: 0.18,
            lamps: true,
          });
        const k = Math.floor((c0 - x - 1) / 1.9);
        for (let i = 0; i < k; i++) {
          const u = x + 1 + i * 1.9,
            v = r.pick(['goods', 'goods', 'cart', 'pallet', 'none']);
          if (v === 'goods')
            S.put(u, a.z1 + 0.5, 1.7, 0.8, () =>
              goods(
                mb,
                u - 0.8,
                u + 0.8,
                0,
                a.z1 + 0.14,
                { kind: ['fruit', 'flowers', 'boxes', 'drinks'][i % 4], d: 0.7 },
                s,
                lod,
              ),
            );
          else if (v === 'cart') carts(S, u, m.z1 + 0.8, 4);
          else if (v === 'pallet') S.put(u, a.z1 + 0.7, 1.25, 1.1, () => pallet(S, u, a.z1 + 0.7, 1));
        }
      }
      x = Math.max(x, c1);
    }
    if (T) {
      const g = S.face(T, 'f'),
        k = Math.max(1, Math.round(g.L / 4.4));
      g.claim(0, g.L, 0, 4);
      const o0 = r.i(0, 6),
        st = r.i(1, 3);
      g.run(() => {
        for (let i = 0; i < k; i++)
          shop(
            mb,
            (g.L * i) / k,
            (g.L * (i + 1)) / k,
            [
              ['clean', 35],
              ['bread', 17],
              ['drug', 31],
              ['flower', 8],
              ['book', 1],
              ['hundred', 37],
              ['cake', 28],
            ][(o0 + i * st) % 7],
            r,
            lod,
          );
      });
      for (const e of 'lr') S.face(T, e).life(2, { doors: 0 });
      S.face(T, 'b').life(3);
      flat(S, T, { density: 0.4 });
    }
    if (H > 7) {
      f.row(Math.floor(f.L / 5), 6.2, 2.6, 1.3, { kind: 'fixed', nx: 2 });
    }
    for (const e of 'lr') {
      const w = S.face(a, e);
      w.board(w.L * 0.5, H - 1.9, Math.min(5, w.L * 0.5), 1.15, p.h1, { hex: brand[0] });
      if (w.L > 12)
        w.put(e === 'l' ? 3 : w.L - 3, 0, 3.5, 3.3, 0.35, (o, l) =>
          rollerDoor(
            o,
            (e === 'l' ? 3 : w.L - 3) - 1.65,
            (e === 'l' ? 3 : w.L - 3) + 1.65,
            0,
            0,
            3.2,
            { open: 0.4 },
            l,
          ),
        );
      w.life(3, { doors: 1 });
      clad(w, 'bands', brand[0]);
    }
    S.face(a, 'b').life(9, { doors: 2 });
    clad(f, 'bands', brand[0]);
    if (r.chance(H > 7 ? 0.7 : 0.3)) roofPark(S, a);
    else flat(S, a, { density: 0.45, solar: r.chance(0.5) });
    const cz = q.z1 + P.ap;
    if (P.mode === 'side')
      S.some(
        { x0: q.x0, x1: q.x1, z0: q.z1 + 0.4, z1: cz },
        1,
        4,
        2,
        (u, z) => bikeShed(mb, u - 2, u + 2, z - 1, 0, { fill: 0.7 }, r, lod),
        r,
      );
    street(S, { ...q, z1: q.z1 }, P.ap, { people: 4, bikes: 1 });
    service(S, { ...m, z1: a.z1 }, { n: 6, big: true });
    finish(S, {
      edge: r.pick(['bed', 'hedge', 'pipe', 'bed']),
      border: r.pick(['mesh', 'block', 'hedge']),
      trees: 0.9,
      kind: r.pick(['round', 'sakura']),
    });
  },
);
/** Small tenant shop in the front wall x0..x1 (closed on lod 1 by the wall itself). */
function shop(mb, x0, x1, [k, slot], r, lod) {
  const hex = r.pick([0xf4f1ea, 0xf2e4d0, 0xdcebe4, 0xe3e8ec, 0xf6e0d4]);
  shopFront(
    mb,
    x0,
    x1,
    0,
    0,
    4,
    {
      kind: k === 'bread' || k === 'cake' ? 'cafe' : 'glass',
      slot,
      hex,
      front: 0.6,
      goods: k === 'flower' ? 'flowers' : false,
    },
    r,
    lod,
  );
}

const arcade = make(
  {
    id: 'su_arcade',
    trade: 'play',
    zh: '弹珠娱乐宫',
    zones: { SUBURB: 0.45, MIXED: 0.45 },
    w: [30, 92],
    d: [27, 72],
    floors: [1, 3],
    floorH: 5,
    int: [0, 0.95],
    slope: false,
  },
  (b, r) => {
    const P = lot(
        b,
        r,
        { W: [18, 56], D: [14, 40], k: [0.52, 0.52], modes: { front: 1.4, tight: 0.2, direct: 0.1 } },
        { hex: [0xf4ead8, 0xf6e6c8, 0xe9dff0, 0xdce8f4, 0xf4dcd4, 0xf4f1ea] },
      ),
      { q } = P,
      W = q.x1 - q.x0,
      H = 5.4 + b.floors * 2.6,
      kd = r.pick(['castle', 'dome', 'temple', 'rocket', 'dome']),
      t = clamp(W * 0.17, 3.6, 6.5),
      z = q.z1 - 1.6;
    P.brand = r.pick([
      [0xd8446a, 0xf2c33c],
      [0x7a5fc0, 0xf2d95c],
      [0xe5522f, 0xf2c33c],
      [0x2f8fc0, 0xf28ab0],
      [0x3f9a8a, 0xf2c33c],
    ]);
    const cw = clamp(W * 0.34, 8, 18),
      c = mid(q),
      V = [vol({ ...q, z1: z }, 0, H, { hex: P.hex, roof: P.roof })];
    if (kd === 'castle')
      V.push(
        { x0: q.x0 - 0.3, x1: q.x0 + t, z0: z - t + 1.6, z1: q.z1, y0: 0, y1: H + 3, hex: P.hex, roof: P.roof },
        { x0: q.x1 - t, x1: q.x1 + 0.3, z0: z - t + 1.6, z1: q.z1, y0: 0, y1: H + 3, hex: P.hex, roof: P.roof },
        { x0: c - cw / 2, x1: c + cw / 2, z0: z, z1: q.z1 - 0.3, y0: 0, y1: H + 1.4, hex: P.brand[0], roof: P.roof },
      );
    else if (kd === 'temple')
      V.push({
        x0: c - cw / 2,
        x1: c + cw / 2,
        z0: z,
        z1: q.z1,
        y0: 0,
        y1: H - 0.6,
        hex: P.brand[0],
        roof: P.roof,
        top: {
          k: 'gable',
          rise: cw * 0.17,
          axis: 'z',
          over: 0.4,
          hex: P.brand[1],
          mat: M.ROOF_METAL,
          gable: 0xf6f0e2,
          ridge: false,
        },
      });
    else V.push({ x0: c - cw / 2, x1: c + cw / 2, z0: z, z1: q.z1, y0: 0, y1: H + 1.8, hex: P.brand[0], roof: P.roof });
    return Object.assign(P, { vols: V, kd, H, t, cw, c, z });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      { q, brand, kd, H, c, cw, z, t, vols: V } = P,
      a = V[0],
      g = V[V.length - 1],
      p = pyl(r, 'play', brand, { hs: [11, 18], kinds: [3, 3, 0, 1] });
    p.w = Math.min(3.8, p.w * 1.4);
    forecourt(S, P, { sign: p, fill: 0.7 });
    const f = S.face(a, 'f'),
      e = S.face(g, 'f'),
      m = e.L / 2,
      neon = [0xff6fae, 0x6fd8ff, 0xffd86f, 0x9f8fff];
    e.entry(m, 3, 2.6, { hex: brand[1] });
    e.glass(0.5, m - 1.9, 0.05, 2.9, { hex: brand[1], glass: 'display' });
    e.glass(m + 1.9, e.L - 0.5, 0.05, 2.9, { hex: brand[1], glass: 'display' });
    const top = g.y1 - 0.55,
      sh = clamp((e.L - 1) / 4, 1.4, 3.2);
    if (kd !== 'temple' && g.y1 - 3.6 - sh > 2.2) {
      const w = Math.min(e.L - 1.6, (g.y1 - 4.6 - sh) * 1.8);
      e.put(m, 3.4, w, w * 0.56, 0.35, (o, l) => {
        if (l > 1) return;
        o.use(0x55657e, M.PLAIN).box(m - w / 2, 3.4, 0, m + w / 2, 3.4 + w * 0.56, l ? 0.1 : 0.25, 'xXyYZ');
        const k = l ? 0.2 : 0.28;
        o.use(0xffffff, M.SCREEN).quad(
          [m - w / 2 + 0.12, 3.52, k],
          [m + w / 2 - 0.12, 3.52, k],
          [m + w / 2 - 0.12, 3.28 + w * 0.56, k],
          [m - w / 2 + 0.12, 3.28 + w * 0.56, k],
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
        );
      });
    }
    e.board(m, top - sh, e.L - 0.9, sh, p.h1, { hex: brand[1], d: 0.35 });
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? q.x0 + (kd === 'castle' ? t : 0) : c + cw / 2,
        x1 = s < 0 ? c - cw / 2 : q.x1 - (kd === 'castle' ? t : 0),
        L = x1 - x0;
      if (L < 3) continue;
      const u0 = x0 - a.x0,
        u1 = x1 - a.x0;
      f.glass(u0 + 0.5, u1 - 0.5, 0.05, 2.6, { hex: brand[0], glass: 'display' });
      const n = Math.max(1, Math.round(L / 4));
      for (let i = 0; i < n; i++) {
        const x = lerp(u0, u1, (i + 0.5) / n),
          w = Math.min(2.4, L / n - 0.7),
          y = 3.2,
          h = H - 1.9 - y;
        if (w > 0.8 && h > 1)
          f.put(x, y, w, h, 0.2, (o, l) => {
            if (l > 1) return;
            const d = l ? 0.1 : 0.14,
              col = r2(i, brand);
            o.use(col, M.PLAIN).box(x - w / 2, y, 0, x + w / 2, y + h, d, l ? 'Z' : 'xXyYZ');
            const k = Math.min(w - 0.2, h / 4);
            if (h > 3.4 && k > 0.6)
              o.sign('v', TRADE.play.v[(i + S.b.seed) % 4], x, y + h / 2, d + (l ? 0.1 : 0.03), k, k * 4);
            else o.sign('s', 23, x, y + h / 2, d + (l ? 0.1 : 0.03), Math.min(w, h) - 0.2, Math.min(w, h) - 0.2);
          });
      }
      f.bar(H - 1.5, H - 0.9, brand[0], 0.1);
      f.bar(H - 0.75, H - 0.5, brand[1], 0.1);
      if (lod < 2 && !lod)
        f.run(() => {
          for (const [i, y] of [
            [0, H - 1.62],
            [1, H - 0.82],
            [2, 2.95],
          ])
            neonOutline(
              mb,
              [
                [u0 + 0.3, y, 0.2],
                [u1 - 0.3, y, 0.2],
              ],
              { hex: neon[(i + S.b.seed) % 4] },
            );
        });
    }
    if (!lod)
      e.run(() =>
        neonOutline(
          mb,
          [
            [0.2, 0.1, 0.06],
            [0.2, g.y1 - 0.2, 0.06],
            [e.L - 0.2, g.y1 - 0.2, 0.06],
            [e.L - 0.2, 0.1, 0.06],
          ],
          { hex: neon[S.b.seed % 4], r: 0.05 },
        ),
      );
    if (kd === 'castle')
      for (const v of V.slice(1, 3)) {
        const x = mid(v),
          zz = (v.z0 + v.z1) / 2;
        mb.use(brand[0], M.ROOF_SHINGLE).cyl(x, v.y1 + (lod > 1 ? 0 : 0.62), zz, t * 0.7, t * 1.1, lod ? 4 : 4, {
          r1: 0.02,
          cap: false,
          a0: Math.PI / 4,
          a1: Math.PI / 4 + TAU,
          capBottom: lod < 2,
        });
        for (const s of 'flr') {
          const w = S.face(v, s);
          for (const y of [3.6, H - 0.6]) w.win(w.L / 2, y, 0.9, 1.5, { kind: 'arch', trim: brand[1], sill: false });
          w.bar(H + 1.6, H + 2.2, brand[1], 0.12);
        }
        if (!lod) {
          mb.use(0xe9ecee, M.PLAIN).cyl(x, v.y1 + 0.5 + t * 1.1, zz, 0.03, 1.6, 5);
          mb.use(brand[1], M.PLAIN);
          const Y = v.y1 + 1.5 + t * 1.1;
          mb.tri([x, Y, zz], [x + 0.9, Y + 0.25, zz], [x, Y + 0.5, zz]);
          mb.tri([x + 0.9, Y + 0.25, zz], [x, Y, zz], [x, Y + 0.5, zz]);
        }
      }
    else if (kd === 'dome') {
      const R = cw * 0.36,
        zz = z - R - 0.4,
        y = H + (lod > 1 ? 0 : 0.02);
      mb.use(mixHex(brand[1], 0xffffff, 0.15), M.PLAIN).cyl(c, y, zz, R, 1.5, lod > 1 ? 6 : lod ? 10 : 20, {
        cap: false,
      });
      mb.use(brand[0], M.PLAIN).sphere(
        c,
        y + 1.5,
        zz,
        R * 1.02,
        lod > 1 ? 6 : lod ? 9 : 20,
        lod > 1 ? 2 : lod ? 2 : 7,
        { half: true },
      );
      if (!lod) {
        for (let i = 0; i < 5; i++) {
          const A = (i / 5) * Math.PI,
            P2 = Array.from({ length: 13 }, (_, j) => {
              const b = (j / 12) * Math.PI;
              return [
                c + Math.cos(b) * Math.cos(A) * R * 1.05,
                y + 1.5 + Math.sin(b) * R * 1.05,
                zz + Math.cos(b) * Math.sin(A) * R * 1.05,
              ];
            });
          neonOutline(mb, P2, { hex: neon[i % 4], r: 0.06 });
        }
        mb.use(brand[1], M.PLAIN).sphere(c, y + 1.5 + R * 1.02 + 0.5, zz, 0.6, 10, 6);
      }
      P.av = [{ x0: c - R - 0.6, x1: c + R + 0.6, z0: zz - R - 0.6, z1: zz + R + 0.6 }];
    } else if (kd === 'temple') {
      const n = Math.max(4, Math.round(cw / 2.6)),
        y = H - 1;
      for (let i = 0; i < n; i++) {
        const x = lerp(c - cw / 2 + 0.6, c + cw / 2 - 0.6, i / (n - 1));
        if (Math.abs(x - c) < 1.9) continue;
        const zz = q.z1 + 0.75;
        if (S.put(x, zz, 1, 1, () => {}) && P.ap > 1.5 && lod < 2) {
          mb.use(0xf6f0e2, M.STONE);
          lathe(
            mb,
            x,
            0,
            zz,
            lod
              ? [
                  [0.4, 0],
                  [0.34, y],
                ]
              : [
                  [0.5, 0],
                  [0.5, 0.25],
                  [0.4, 0.4],
                  [0.33, y - 0.5],
                  [0.5, y - 0.2],
                  [0.5, y],
                ],
            lod ? 4 : 10,
          );
        }
      }
      if (lod < 2)
        mb.use(0xf6f0e2, M.STONE).box(
          c - cw / 2 - 0.1,
          y,
          q.z1,
          c + cw / 2 + 0.1,
          y + 0.32,
          q.z1 + 1.35,
          lod ? 'xXYZ' : 'xXyYZ',
        );
    } else {
      const x = c + cw / 2 + 2.4 < q.x1 - 1.5 ? c + cw / 2 + 2.4 : c,
        zz = z - 3,
        y = H;
      mb.use(0xf4f1ea, M.METAL_PANEL);
      const Q = [
        [0.9, 0.6],
        [1.35, 2.2],
        [1.45, 4.2],
        [1.1, 6.4],
        [0.5, 8],
        [0.04, 8.9],
      ];
      lathe(
        mb,
        x,
        y,
        zz,
        lod > 1
          ? [
              [1.3, 0],
              [1.3, 5],
              [0.04, 8.9],
            ]
          : Q,
        lod > 1 ? 5 : lod ? 7 : 14,
      );
      if (lod < 2) {
        mb.use(brand[0], M.PLAIN);
        for (let i = 0; i < 4; i++)
          at(mb, x, y, zz, i * HALF + 0.4, () => {
            const k = [
              [1, 0.05, 0.06],
              [2.5, 0.05, 0.06],
              [2.3, 1.4, 0.06],
              [1.2, 3.2, 0.06],
            ];
            mb.quad(...k);
            mb.quad(...k.map(([u, v]) => [u, v, -0.06]).reverse());
            if (!lod)
              for (let j = 0; j < 4; j++) {
                const A = k[j],
                  B = k[(j + 1) % 4];
                mb.quad([A[0], A[1], -0.06], [B[0], B[1], -0.06], B, A);
              }
          });
        if (!lod) {
          mb.use(0x8b99a8, M.PLAIN).cyl(x, y, zz, 0.7, 0.62, 12);
          mb.use(brand[1], M.NEON).tube(
            Array.from({ length: 17 }, (_, i) => [
              x + Math.cos((i / 16) * TAU) * 1.5,
              y + 3.2,
              zz + Math.sin((i / 16) * TAU) * 1.5,
            ]),
            0.06,
            5,
          );
          at(mb, x, y + 4.9, zz, 0, () => {
            mb.use(0x7fc4ea, M.GLASS);
            disc(mb, 0, 0, 1.42, 0.5, 12);
          });
        }
      }
      P.av = [{ x0: x - 2.8, x1: x + 2.8, z0: zz - 2.8, z1: zz + 2.8 }];
    }
    for (const s of 'lr') {
      const w = S.face(a, s);
      w.board(w.L * 0.5, H - 3.4, Math.min(8, w.L * 0.6), 1.9, p.h1, { hex: brand[0] });
      w.life(3);
      clad(w, 'bands', brand[0]);
    }
    S.face(a, 'b').life(9, { doors: 2 });
    flat(S, { ...a, z1: Math.min(a.z1, V[1].z0) }, { big: H > 8, density: 0.4, avoid: P.av || [] });
    street(S, q, P.ap, { people: 3 });
    S.some(
      { x0: q.x0 + 1, x1: q.x1 - 1, z0: q.z1 + 0.05, z1: q.z1 + P.ap },
      3,
      2.9,
      0.8,
      (x, zz) => banners(S, x - 0.2, zz, 3, 0.85),
      r,
    );
    service(S, q, { n: 5, big: true });
    finish(S, { edge: r.pick(['flags', 'flags', 'bed', 'pipe']), border: r.pick(['mesh', 'block']), trees: 0.5 });
  },
);
const r2 = (i, brand) => [0xf8f4ea, brand[1], mixHex(brand[0], 0xffffff, 0.35)][i % 3];

const bowling = make(
  {
    id: 'su_bowling',
    trade: 'bowl',
    zh: '保龄球馆',
    zones: { SUBURB: 0.3, MIXED: 0.3 },
    w: [30, 90],
    d: [28, 74],
    floors: [1, 2],
    floorH: 6,
    int: [0, 0.9],
    slope: false,
  },
  (b, r) => {
    const P = lot(
        b,
        r,
        { W: [18, 52], D: [15, 42], k: [0.5, 0.52], modes: { front: 1.3, tight: 0.2, direct: 0.1 } },
        { hex: [0xeef1f2, 0xf4f1ea, 0xdce8f4, 0xf2e4d0, 0xdcebe4] },
      ),
      { q } = P,
      W = q.x1 - q.x0,
      D = q.z1 - q.z0,
      e = r.chance(0.5) ? 1 : -1,
      H = b.floors > 1 ? 9.4 : 6.4,
      lob = Math.min(6, D * 0.26),
      kd = r.pick(['vault', 'fold', 'box', 'vault']),
      a = { ...q, z1: q.z1 - lob };
    P.roof = vary(r, r.pick(METAL));
    const n = Math.max(3, Math.round(W / 7)),
      V =
        kd === 'fold'
          ? [vol(a, 0, H, { hex: P.hex, mats: M.METAL_PANEL, roof: P.roof })]
          : [
              vol(a, 0, H - (kd === 'vault' ? 1.2 : 0), {
                hex: P.hex,
                mats: M.METAL_PANEL,
                roof: P.roof,
                ...(kd === 'vault'
                  ? {
                      top: {
                        k: 'barrel',
                        rise: Math.min(6, (D - lob) * 0.17),
                        axis: 'x',
                        over: 0.4,
                        hex: P.roof,
                        wall: P.hex,
                        ribs: 6,
                      },
                    }
                  : {}),
              }),
            ];
    V.push(vol({ ...q, z0: q.z1 - lob }, 0, 4.2, { hex: mixHex(P.brand[0], 0xffffff, 0.1), roof: P.roof }));
    const tw = 3.6,
      x = e > 0 ? q.x1 - tw - W * 0.12 : q.x0 + W * 0.12;
    V.push({
      x0: x,
      x1: x + tw,
      z0: q.z1 - lob,
      z1: q.z1 - lob + 3.2,
      y0: 0,
      y1: H + 4.4,
      hex: P.brand[0],
      roof: P.roof,
    });
    return Object.assign(P, { vols: V, kd, e, H, n, lob });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      {
        q,
        brand,
        kd,
        H,
        e,
        n,
        vols: [a, l, t],
      } = P,
      p = pyl(r, 'bowl', brand, { hs: [10, 16], kinds: [3, 2, 0, 1.5], h1: 89 });
    p.w = Math.min(3.6, p.w * 1.3);
    forecourt(S, P, { sign: p });
    const f = S.face(a, 'f'),
      g = S.face(l, 'f'),
      dx = g.L * (e > 0 ? 0.35 : 0.65);
    g.entry(dx, 3, 2.5, { hex: 0xf4f4f0, canopy: Math.min(2, P.ap - 0.3), canopyHex: brand[1] });
    g.glass(0.6, dx - 2.15, 0.05, 2.9, { hex: 0xf4f4f0 });
    g.glass(dx + 2.15, g.L - 0.6, 0.05, 2.9, { hex: 0xf4f4f0 });
    g.bar(3.15, 3.35, 0xf8f4ea, 0.07);
    g.bar(3.5, 3.85, brand[1], 0.07);
    const mx = e > 0 ? (t.x0 - q.x0) / 2 : (t.x1 + q.x1) / 2 - q.x0,
      w = Math.min(12, (e > 0 ? t.x0 - q.x0 : q.x1 - t.x1) * 0.6),
      y0 = 4.2 + 0.9;
    f.board(
      mx,
      Math.max(y0, a.y1 - w / 4 - 0.5) - (a.y1 - w / 4 - 0.5 < y0 ? 0 : 0),
      Math.min(w, (a.y1 - y0 - 0.2) * 4.4),
      Math.min(w / 4, a.y1 - y0 - 0.2),
      89,
      { hex: brand[1], d: 0.25, lamps: true },
    );
    for (const s of 'fblr') {
      const v = S.face(t, s),
        h = Math.min(8, t.y1 - 5.4),
        o = Math.min(h / 4, v.L - 0.6);
      if (s !== 'b')
        v.put(v.L / 2, t.y1 - h - 0.5, o + 0.1, h + 0.06, 0.2, (m, i) => {
          if (i > 1) return;
          const d = i ? 0.1 : 0.12;
          m.use(0xf8f4ea, M.PLAIN).box(v.L / 2 - o / 2, t.y1 - h - 0.47, 0, v.L / 2 + o / 2, t.y1 - 0.47, d, 'xXyYZ');
          m.sign('v', 12, v.L / 2, t.y1 - h / 2 - 0.47, d + (i ? 0.1 : 0.03), o - 0.06, (o - 0.06) * 4);
        });
    }
    const R = [
        [0.36, 0],
        [0.42, 0.12],
        [0.62, 0.9],
        [0.7, 1.5],
        [0.6, 2.2],
        [0.34, 3],
        [0.27, 3.4],
        [0.33, 3.9],
        [0.36, 4.2],
        [0.26, 4.6],
        [0.02, 4.75],
      ],
      x = mid(t),
      z = (t.z0 + t.z1) / 2,
      sc = 1.25,
      pin = (X, Y, Z, c, seg) => {
        mb.use(0xf8f6f0, M.PLAIN);
        lathe(
          mb,
          X,
          Y,
          Z,
          (lod > 1 ? [R[0], R[3], R[6], R[8], R[10]] : R).map(([i, j]) => [i * c, j * c]),
          seg,
        );
        if (lod) return;
        mb.use(brand[0] === 0xe5522f ? 0xd9452f : brand[0], M.PLAIN);
        for (const h of [3.18, 3.5]) mb.cyl(X, Y + h * c, Z, 0.335 * c, 0.13 * c, seg, { cap: true, capBottom: true });
      };
    pin(x, t.y1 + (lod > 1 ? 0 : 0.02), z, sc, lod > 1 ? 5 : lod ? 7 : 16);
    if (!lod) {
      mb.use(brand[1], M.PLAIN).cyl(x + 1.1, t.y1 + 0.02, z + 0.7, 0.35, 0.1, 10);
      mb.use(0x3f6fb5, M.PLAIN).sphere(x + 1.05, t.y1 + 0.72, z + 0.6, 0.6, 12, 8);
    }
    const folds = lod > 1 ? Math.min(n, 3) : n;
    if (kd === 'fold')
      for (let i = 0; i < folds; i++) {
        const w2 = (a.x1 - a.x0) / folds,
          x0 = a.x0 + i * w2;
        mb.use(P.roof, M.ROOF_METAL);
        const A = a.y1 + 0.75,
          B = A + 1.5,
          zf = a.z1 + 0.2,
          zb = a.z0 - 0.1;
        mb.quad([x0, A, zf], [x0 + w2 / 2, B, zf], [x0 + w2 / 2, B, zb], [x0, A, zb]);
        mb.quad([x0 + w2 / 2, B, zf], [x0 + w2, A, zf], [x0 + w2, A, zb], [x0 + w2 / 2, B, zb]);
        mb.use(0xe9ecee, M.PLAIN);
        mb.tri([x0, A, zf], [x0 + w2, A, zf], [x0 + w2 / 2, B, zf]);
        mb.tri([x0 + w2, A, zb], [x0, A, zb], [x0 + w2 / 2, B, zb]);
        if (i === 0) mb.box(a.x0 + 0.4, a.y1 + 0.58, a.z0 + 0.4, a.x1 - 0.4, A, a.z1 - 0.4, 'xXzZ');
      }
    const st = r.pick(['ribs', 'bands', 'panels']);
    for (const s of 'lr') {
      const v = S.face(a, s);
      v.board(v.L * 0.5, a.y1 - 3, Math.min(9, v.L * 0.6), 1.9, 89, { hex: brand[1] });
      v.life(3);
      clad(v, st, brand[0]);
      S.face(l, s).row(1, 1, 2.4, 1.6, { kind: 'fixed' });
    }
    S.face(a, 'b').life(9, { doors: 2 });
    if (kd === 'box') flat(S, a, { big: true, density: 0.4, avoid: [{ x0: t.x0, x1: t.x1, z0: t.z0 - 1, z1: t.z1 }] });
    flat(S, l, { density: 0.25, avoid: [{ x0: t.x0 - 0.4, x1: t.x1 + 0.4, z0: t.z0, z1: t.z1 + 0.4 }], margin: 1.2 });
    street(S, q, P.ap, { people: 3, bikes: 1 });
    service(S, q, { n: 5, big: true });
    finish(S, { edge: r.pick(['bed', 'flags', 'hedge']), border: r.pick(['mesh', 'block', 'hedge']), trees: 0.8 });
  },
);

// ------------------------------------------------------------------------------------------------ catalogue houses
const HCARS = [
    ['car_kei', 'car_compact', 'car_minivan', 'car_wagon', 'car_suv', 'car_sedan'],
    [5, 4, 4, 2, 2, 1.5],
  ],
  PANEL = [0xf4f1ea, 0xede7db, 0xe3e8ec, 0xe9d9c3, 0xf2e4d0, 0xdce6e2, 0xf0dfc8, 0xe6ddd0],
  ACCENT = [0xb98a5e, 0x8c5f4e, 0x6f7f92, 0x9fb4c4, 0xc79a6c, 0xd98b66, 0x7d8f7a, 0x5f6f88];
/** Plan of a house lot: q house, s side of the car (-1 | 1), cars beside ('side'), before ('front') or below the house ('in'), f = depth of the front garden. */
function plot(b, r, { W = [6.2, 11.5], D = [5.6, 9.4], garage = false } = {}) {
  const { X, Z, up } = geo(b),
    s = r.chance(0.5) ? 1 : -1,
    gap = r.f(0.85, 1.05),
    back = clamp(b.d * r.f(0.09, 0.17), 1.05, 3.6),
    k = [r.next(), r.next(), r.f(0.9, 1.05)],
    side = b.w - gap * 2 - 2.9 >= W[0] && k[0] < 0.7,
    mode = garage && !up && b.w >= 8.6 ? 'in' : side ? 'side' : 'front',
    w = clamp(b.w - 2 * gap - (mode === 'side' ? 2.9 : 0), Math.min(W[0], b.w - 2 * gap), W[1]),
    f = mode === 'front' || up ? 5.6 : lerp(1.9, 4.2, k[1]) + Math.max(0, b.d - 17) * 0.35,
    d = clamp((b.d - back - f) * k[2], 5, Math.min(D[1], b.d - back - f + (mode === 'front' ? 0 : 0.01))),
    z1 = Z - Math.max(f, (b.d - back - d) * 0.62),
    x0 = mode === 'side' ? (s > 0 ? -X + gap : X - gap - w) : s > 0 ? -X + gap : X - gap - w;
  return { q: { x0, x1: x0 + w, z0: z1 - d, z1 }, s, mode, w, d, up, ap: 1 };
}
/** Garden, parking, path, letterbox, shed, washing and fences of a house. dx = door in lot x, dz = its wall, terrace [x0, x1] before the living room. */
function plotGarden(S, P, { dx, dz, wood = false, path = 'stone', lawn = true } = {}) {
  const { X, Z, mb, lod, r, b } = S,
    { q, s, mode, up } = P,
    cx = s * (X - 1.55),
    front = Z - q.z1;
  let taken = null;
  if (mode === 'side' && !up) {
    const L = Math.min(b.d - 1.2, front + P.d * 0.75),
      n = L > 10.4 ? 2 : 1,
      a = cx - 1.35,
      e = cx + 1.35;
    S.gates.push({ kind: 'none', x0: a, x1: e });
    taken = [a, e];
    S.area(a, Z - Math.max(5.6, n * 5.2), e, Z, r.pick(['concrete', 'paving', 'gravel']));
    S.claim(a, Z - n * 5.1, e, Z);
    for (let i = 0; i < n; i++) {
      const on = r.chance(0.62),
        id = r.weighted(...HCARS);
      if (on) prop(mb, id, cx, 0, Z - 2.75 - i * 5.05, r.chance(0.6) ? 0 : Math.PI, 1, r.i(1, 999));
      else r.i(0, 3);
    }
    if (P.port && Z - 5.3 > -Z)
      carport(
        mb,
        a + 0.05,
        Z - 5.35,
        e - 0.02,
        Z - 0.35,
        0,
        { kind: P.port, posts: s > 0 ? 'both' : 'left', hex: 0x8b99a8 },
        lod,
      );
  } else if (mode === 'in') taken = [P.g[0], P.g[1]];
  else {
    const n = b.w > 12.5 && r.chance(0.5) ? 2 : 1,
      ab = [X - 0.45 - n * 2.7, -X + 0.45],
      own = ab[s > 0 ? 0 : 1],
      alt = ab[s > 0 ? 1 : 0],
      clear = (u) => dx + 0.8 < u || dx - 0.8 > u + n * 2.7,
      a = up && !clear(own) && clear(alt) ? alt : own /* sunk bays do not lie under the front door */,
      e = a + n * 2.7;
    if (up) S.direct(a, e, { lines: false, stops: false, fill: 0.62, cars: HCARS });
    else {
      S.gates.push({ kind: 'none', x0: a, x1: e });
      S.area(a, Z - 5.35, e, Z, 'concrete');
      S.claim(a, Z - 5.3, e, Z);
      parkedCars(mb, a, e, Z - 5.2, 0, { lines: false, stops: false, fill: 0.62, cars: HCARS, w: 2.7 }, r, lod);
    }
    taken = [a, e];
  }
  const w = 1.15;
  let px = dx;
  if (taken && px > taken[0] - w / 2 - 0.15 && px < taken[1] + w / 2 + 0.15)
    px = Math.abs(dx - taken[0]) < Math.abs(dx - taken[1]) || s > 0 ? taken[0] - w / 2 - 0.2 : taken[1] + w / 2 + 0.2;
  px = clamp(px, -X + 0.9, X - 0.9);
  const D = up ? Math.min(3.2, (Math.max(2, Math.ceil(S.H / 0.175)) - 1) * 0.31) : 0;
  S.gates.push({ kind: up ? 'steps' : 'none', x0: px - w / 2, x1: px + w / 2, maxDepth: 3.2 });
  if (dz + 0.9 < Z - D) {
    S.area(px - w / 2, dz + 0.02, px + w / 2, Z, path);
    if (Math.abs(px - dx) > 0.2) S.area(Math.min(px, dx) - w / 2, dz + 0.02, Math.max(px, dx) + w / 2, dz + 1.15, path);
  }
  S.claim(px - w / 2, dz, px + w / 2, Z);
  S.claim(Math.min(px, dx) - w / 2, dz, Math.max(px, dx) + w / 2, dz + 1.15);
  const e = px > (taken[0] + taken[1]) / 2 ? 1 : -1,
    bx = px + e * (w / 2 + 0.42),
    kind = r.pick(['post', 'wall', 'post']),
    hex = r.pick(ACCENT);
  S.put(bx, Z - 0.5, 0.75, 0.35, () => {
    if (lod) return;
    if (kind === 'wall') {
      mb.use(hex, M.TILE_SMALL).cbox(bx, 0, Z - 0.5, 0.7, 1.25, 0.18);
      mb.use(0xd9dee2, M.PLAIN).box(bx - 0.2, 0.85, Z - 0.41, bx + 0.2, 1.1, Z - 0.34, 'xXyYZ');
    } else {
      mb.use(wood ? 0xb98a5e : 0x6f7f92, M.WOOD).cbox(bx, 0, Z - 0.5, 0.14, 1.35, 0.14);
      mb.use(hex, M.PLAIN).cbox(bx, 0.95, Z - 0.44, 0.34, 0.3, 0.36);
    }
    mb.use(0xfff0cc, M.EMISSIVE, 90).cbox(bx, kind === 'wall' ? 1.25 : 1.35, Z - 0.5, 0.12, 0.14, 0.12);
  });
  if (front > 2.6) {
    S.some(
      { x0: -X + 0.4, x1: X - 0.4, z0: q.z1 + 0.3, z1: Z - 0.35 },
      1 + (front > 4 ? 1 : 0),
      1.3,
      1.3,
      (x, z) =>
        yardTree(mb, x, 0, z, r.f(2.3, 4), { kind: r.pick(['round', 'round', 'sakura', 'pine', 'column']) }, r, lod),
      r,
    );
    S.some({ x0: -X + 0.4, x1: X - 0.4, z0: q.z1 + 0.2, z1: Z - 0.3 }, 3, 1.1, 0.7, (x, z) =>
      prop(mb, S.q.pick(['bush_a', 'bush_b', 'flowerbed', 'flower_pots']), x, 0, z),
    );
  }
  const B = { x0: -X + 0.45, x1: X - 0.45, z0: -Z + 0.45, z1: q.z0 - 0.15 },
    deep = B.z1 - B.z0;
  if (deep > 1.5)
    S.some(B, 1, 1.9, 1.35, (x, z) =>
      gardenShed(mb, x - 0.85, z - 0.6, 1.7, 1.1, 0, { hex: S.q.pick([0xcfd9d2, 0xd9d4c6, 0xc3d0da]) }, lod),
    );
  if (deep > 1.7) S.some(B, 1, 3, 1.5, (x, z) => laundryFrame(mb, x - 1.4, x + 1.4, z, 0, S.q, lod));
  const strip2 =
    s > 0
      ? { x0: -X + 0.25, x1: q.x0 - 0.08, z0: q.z0, z1: q.z1 }
      : { x0: q.x1 + 0.08, x1: X - 0.25, z0: q.z0, z1: q.z1 };
  S.some(strip2, 1, 0.45, 0.95, (x, z) =>
    at(mb, x, 0, z, HALF * s * -1, () => acUnit(mb, 0, 0, -0.16, { foot: true }, lod)),
  );
  S.some({ ...B, z1: q.z0 - 0.1 }, 2, 1, 0.5, (x, z) => acUnit(mb, x, 0, z - 0.17, { foot: true }, lod));
  S.some({ x0: -X + 0.3, x1: X - 0.3, z0: q.z1 + 0.1, z1: Z - 0.2 }, 1, 0.7, 1.8, (x, z) =>
    prop(mb, 'bicycle_parked', x, 0, z),
  );
  finish(S, {
    edge: up ? 'none' : r.pick(['hedge', 'bed', 'none', 'bed']),
    border: r.pick(['block', 'mesh', 'metal', 'hedge', 'wood', 'block']),
    h: 1.1,
    ground: lawn ? 'grass' : 'gravel',
    trees: 0,
  });
}
/** Solar panels lying on a roof slope that faces +z or -z (dir), roof data as in gableRoof with axis 'x'. */
function slopePanels(mb, v, dir, lod) {
  if (lod > 1) return;
  const zc = (v.z0 + v.z1) / 2,
    h = (v.z1 - v.z0) / 2,
    w = v.x1 - v.x0,
    y = (t) => v.y1 + v.top.rise * (1 - t) + 0.36,
    a = 0.22,
    e = 0.86;
  const x0 = v.x0 + w * 0.14,
    x1 = v.x1 - w * 0.14,
    P =
      dir > 0
        ? [
            [x0, y(e), zc + e * h],
            [x1, y(e), zc + e * h],
            [x1, y(a), zc + a * h],
            [x0, y(a), zc + a * h],
          ]
        : [
            [x1, y(e), zc - e * h],
            [x0, y(e), zc - e * h],
            [x0, y(a), zc - a * h],
            [x1, y(a), zc - a * h],
          ];
  mb.use(0x4f78b0, M.SOLAR).quad(...P);
  if (lod) return;
  mb.use(0xc3ccd2, M.PLAIN);
  const U = P.map(([X, Y, Z]) => [X, Y - 0.1, Z]);
  for (let i = 0; i < 4; i++) mb.quad(U[i], U[(i + 1) % 4], P[(i + 1) % 4], P[i]);
}
/** Entrance door with canopy, lamp and number plate in a wall. */
function porch(f, x, o = {}) {
  const w = 1.1;
  f.put(x, 0, w + 0.35, 2.62, Math.min(1, f.room), (mb, lod) =>
    door(
      mb,
      x,
      0,
      0,
      w,
      2.15,
      { kind: 'panel', hex: o.hex ?? 0x8f6a4a, canopy: o.canopy ?? 0.85, canopyHex: o.roof ?? 0xe9ecee, step: 0 },
      lod,
    ),
  );
  f.put(x + 0.95, 1.65, 0.3, 0.4, 0.2, (mb, lod) => lampWall(mb, x + 0.95, 1.75, 0, 'box', {}, lod));
}
/** Balcony on a wall, y = floor; glass doors behind it. */
function loggia(f, x0, x1, y, { depth = 1.05, rail = 'panel', hex, frame }) {
  if (depth > f.room || !f.free(x0, x1, y - 0.2, y + 2.3)) return false;
  f.claim(x0, x1, y - 0.2, y + 2.3);
  f.run((mb, lod) => {
    balcony(mb, x0, x1, 0, y, { depth, rail, hex, far: true }, lod);
    windowGeo(
      mb,
      (x0 + x1) / 2,
      y + 0.06,
      0,
      Math.min(2.6, x1 - x0 - 0.5),
      2.05,
      { kind: 'sliding', sill: false, hex: frame },
      lod,
    );
  });
  return true;
}
const small = (f, y, n, r, o) => {
  for (let i = 0; i < n; i++)
    f.win(
      lerp(0.5, f.L - 0.5, (i + 0.5) / n) + r.f(-0.25, 0.25),
      y + r.pick([0, 0.35]),
      r.pick([0.7, 1.1, 1.5]),
      r.pick([0.7, 0.9]),
      o,
    );
};

const catHip = make(
  {
    id: 'su_cat_hip',
    zh: '厂牌住宅 两层坡顶',
    zones: { SUBURB: 1, RES_LOW: 0.15 },
    w: [8.5, 19],
    d: [11.5, 26],
    floors: [2, 2],
    floorH: 3,
    int: [0, 1],
  },
  (b, r) => {
    const P = plot(b, r),
      { q, s } = P,
      H = r.f(5.6, 5.95),
      hex = vary(r, r.pick(PANEL), 0.04),
      roof = vary(r, r.pick(TILES), 0.05),
      kd = r.pick(['hip', 'gable', 'cross', 'gable', 'hip']),
      top =
        kd === 'hip'
          ? { k: 'hip', rise: Math.min(P.w, P.d) * 0.23, over: 0.55, hex: roof, mat: M.ROOF_SHINGLE }
          : { k: 'gable', rise: P.d * r.f(0.2, 0.27), axis: 'x', over: 0.45, hex: roof, mat: M.ROOF_SHINGLE },
      V = [vol(q, 0, H, { hex, top })],
      two = r.chance(0.55),
      hex2 = vary(r, r.pick(two ? ACCENT : PANEL), 0.04);
    P.port = r.pick([null, 'arc', 'flat', 'arc']);
    if (kd === 'cross') {
      const w = P.w * 0.44,
        x0 = s > 0 ? q.x0 + 0.35 : q.x1 - 0.35 - w,
        d0 = Math.min(1.1, geo(b).Z - q.z1 - (P.mode === 'front' || P.up ? 5.45 : 0.9)),
        dp = Math.abs(d0 - 0.45) < 0.04 ? 0.5 : d0;
      /* not in the plane of the eaves */ if (dp > 0.4)
        V.push({
          x0,
          x1: x0 + w,
          z0: q.z1,
          z1: q.z1 + dp,
          y0: 0,
          y1: H - 0.35,
          hex: hex2,
          top: { k: 'gable', rise: w * 0.27, axis: 'z', over: 0.3, hex: roof, mat: M.ROOF_SHINGLE },
        });
    }
    return Object.assign(P, { vols: V, hex, hex2, roof, H, fac: FAR.HOUSE });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      { q, s, H, hex2, vols: V } = P,
      a = V[0],
      f = S.face(a, 'f'),
      frame = r.pick([0xf4f4f0, 0x6b5a50, 0x8b99a8]),
      trim = r.chance(0.35) ? 0xf6f4ee : undefined,
      rail = r.pick(['panel', 'bars', 'wall', 'slats', 'glass']),
      L = f.L,
      dx = s > 0 ? L - 1.35 : 1.35,
      o = { kind: 'sliding', hex: frame, trim },
      lv = s > 0 ? [0.3, L - 2.4] : [2.4, L - 0.3],
      lw = lv[1] - lv[0];
    plotGarden(S, P, { dx: q.x0 + dx, dz: q.z1, path: r.pick(['stone', 'brick', 'tile', 'paving']) });
    porch(f, dx, { hex: r.pick([0x8f6a4a, 0x5f6f88, 0x9f5a4a, 0x55657e, 0x4f7f6a]), roof: P.roof });
    if (V[1]) {
      const g = S.face(V[1], 'f');
      g.win(g.L / 2, 0.45, Math.min(2.4, g.L - 0.8), 1.75, o);
      g.win(g.L / 2, 3.65, Math.min(1.7, g.L - 0.9), 1.15, { ...o, flowers: r.chance(0.4) ? 0xf2a9c0 : undefined });
    } else {
      f.win((lv[0] + lv[1]) / 2, 0.12, Math.min(2.6, lw - 0.5), 2.05, { ...o, sill: false });
      if (r.chance(0.7))
        loggia(f, lv[0] + 0.1, lv[1] - 0.05, 2.95, { rail, hex: rail === 'wall' ? hex2 : undefined, frame });
      else f.win((lv[0] + lv[1]) / 2, 3.65, 1.7, 1.2, { ...o, shutters: r.chance(0.5) ? hex2 : undefined });
    }
    f.win(dx, 3.75, 1.1, 1, { ...o, hood: 'flat' });
    for (const e of 'lr') {
      const g = S.face(a, e);
      small(g, 1, 2, r, o);
      small(g, 3.8, 2, r, o);
      g.life(3, { doors: 0 });
    }
    const k = S.face(a, 'b');
    k.win(k.L * 0.35, 0.12, 1.7, 2.05, { ...o, sill: false });
    small(k, 3.8, 3, r, o);
    k.life(4, { doors: 1 });
    if (r.chance(0.6))
      for (const e of 'flrb') S.face(a, e).bar(0.02, H * 0.47, hex2, 0.05, r.pick([M.BRICK, M.TILE_SMALL, M.PLASTER]));
    else
      for (const e of 'flrb') {
        S.face(a, e).bar(2.78, 2.95, trim ?? 0xf6f4ee, 0.05);
        S.face(a, e).bar(0.02, 0.4, 0xb9bcb8, 0.04, M.CONCRETE);
      }
    const sun = r.chance(0.45),
      tv = r.chance(0.6);
    if (a.top.k === 'gable' && sun) slopePanels(mb, a, -1, lod);
    if (tv && !lod)
      antenna(mb, s > 0 ? q.x1 - 1 : q.x0 + 1, (q.z0 + q.z1) / 2 - 0.35, H + a.top.rise * 0.72, { kind: 'tv', h: 1.6 });
  },
);

const catBox = make(
  {
    id: 'su_cat_box',
    zh: '厂牌住宅 方盒车库',
    zones: { SUBURB: 1, RES_LOW: 0.12 },
    w: [8.5, 19],
    d: [11.5, 26],
    floors: [2, 3],
    floorH: 3,
    int: [0.1, 1],
  },
  (b, r) => {
    const P = plot(b, r, { W: [6.4, 10.5], garage: true }),
      { q, s, mode } = P,
      n = b.floors > 2 ? 3 : 2,
      H = n * 2.95 + r.f(0, 0.25),
      hex = vary(r, r.pick([0xf4f1ea, 0xe9ecee, 0xe3e8ec, 0xede7db, 0xf2e8d8]), 0.03),
      hex2 = vary(r, r.pick(ACCENT), 0.04),
      roof = vary(r, r.pick(ROOFS), 0.04),
      top = r.chance(0.4)
        ? { k: 'shed', high: r.pick(['l', 'r', 'f']), rise: r.f(0.8, 1.5), over: 0.35, hex: r.pick(METAL) }
        : undefined,
      V = [],
      y = 2.75;
    P.hex = hex;
    if (mode === 'in') {
      const g = s > 0 ? [q.x1 - 3.05, q.x1] : [q.x0, q.x0 + 3.05];
      P.g = g;
      V.push(
        vol(s > 0 ? { ...q, x1: g[0] } : { ...q, x0: g[1] }, 0, y, { hex: hex2 }),
        vol({ x0: g[0], x1: g[1], z0: q.z0, z1: Math.max(q.z0 + 0.6, q.z1 - 5.1) }, 0, y, { hex: hex2 }),
        vol(q, y, H, { hex, roof, top }),
      );
    } else {
      const m = lerp(q.x0, q.x1, s > 0 ? 0.6 : 0.4),
        A = { ...q, x1: m },
        B = { ...q, x0: m },
        [hi, lo] = s > 0 ? [A, B] : [B, A],
        pr = Math.min(0.9, P.d * 0.12);
      V.push(vol(hi, 0, H, { hex, roof, top }), vol(cut(lo, 0, 0, 0, pr), 0, H - 0.75, { hex: hex2, roof }));
    }
    return Object.assign(P, { vols: V, hex2, roof: top ? top.hex : roof, H, n, y, fac: FAR.HOUSE });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      { q, s, mode, H, n, y, hex2, vols: V } = P,
      frame = r.pick([0x55657e, 0xf4f4f0, 0x4a5a74]),
      o = { kind: 'fixed', hex: frame, sill: false },
      rail = r.pick(['glass', 'panel', 'slats']),
      wood = r.chance(0.5),
      T = mode === 'in' ? V[2] : V[0],
      D = mode === 'in' ? V[0] : V[1],
      f = S.face(T, 'f'),
      g = S.face(D, 'f'),
      dx = mode === 'in' ? (s > 0 ? g.L - 0.95 : 0.95) : g.L / 2;
    if (mode === 'in') {
      const [a, e] = P.g,
        c = (a + e) / 2;
      S.gates.push({ kind: 'none', x0: a + 0.15, x1: e - 0.15 });
      S.area(a, V[1].z1, e, S.Z, 'concrete');
      S.claim(a, V[1].z1 + 0.05, e, S.Z);
      const on = r.chance(0.65),
        id = r.weighted(...HCARS),
        sd = r.i(1, 999);
      if (on) prop(mb, id, c, 0, V[1].z1 + 2.75, 0, 1, sd);
      if (lod < 2)
        mb.use(hex2, M.PLASTER).box(s > 0 ? e - 0.2 : a, 0, q.z1 - 0.4, s > 0 ? e : a + 0.2, y, q.z1 - 0.02, 'xXzZ');
      if (!lod) mb.use(0xfff0cc, M.EMISSIVE, 110).cbox(c, y - 0.03, q.z1 - 1.5, 0.3, 0, 0.3, 'y');
    }
    plotGarden(S, P, {
      dx: D.x0 + dx,
      dz: D.z1,
      wood,
      path: r.pick(['stone', 'tile', 'concrete']),
      lawn: r.chance(0.8),
    });
    porch(g, dx, { hex: r.pick([0x8f6a4a, 0x55657e, 0xb98a5e]), canopy: 0.8, roof: frame });
    if (mode === 'in') {
      g.win(s > 0 ? (g.L - 1.9) / 2 : (g.L + 1.9) / 2, 0.12, Math.min(2.4, g.L - 2.5), 2, { ...o, kind: 'sliding' });
      const m = f.L * (s > 0 ? 0.32 : 0.68);
      if (r.chance(0.55))
        loggia(f, Math.max(0.2, m - 1.7), Math.min(f.L - 0.2, m + 1.7), y + 0.2, { rail, frame, depth: 1 });
      else f.win(m, y + 0.9, 2.5, 1.25, { ...o, nx: 2 });
      f.win(f.L - m, y + 0.75, 0.6, 1.6, o);
      if (n > 2) {
        f.win(m, y + 3.85, 1.7, 1.1, o);
        f.win(f.L - m, y + 3.85, 1.2, 1.1, o);
      }
    } else {
      f.win(f.L / 2, 0.12, Math.min(2.5, f.L - 0.8), 2.05, { ...o, kind: 'sliding' });
      for (let i = 1; i < n; i++) {
        if (i === 1 && r.chance(0.5)) loggia(f, 0.3, f.L - 0.3, 3.05, { rail, frame, depth: 1 });
        else f.win(f.L / 2, i * 2.95 + 0.85, Math.min(2, f.L - 1), 1.2, o);
        g.win(g.L / 2, i * 2.95 + (i === 1 ? 0.75 : 0.6), 0.6, 1.4, o);
      }
    }
    for (const v of V) {
      if (v.y1 - v.y0 < 2.3) continue;
      for (const e of 'lr') {
        const w = S.face(v, e);
        if (w.L < 2) continue;
        for (let u = v.y0; u < v.y1 - 2.2; u += 2.95)
          small(w, u + 1.1, Math.max(1, Math.round(w.L / 3.4)), r, { ...o, kind: 'sliding' });
        w.life(2, { doors: 0 });
      }
      const k = S.face(v, 'b');
      if (k.L > 2) {
        for (let u = v.y0; u < v.y1 - 2.2; u += 2.95)
          small(k, u + 1.1, Math.max(1, Math.round(k.L / 3)), r, { ...o, kind: 'sliding' });
        k.life(3, { doors: 0 });
      }
    }
    const Tk = r.pick(['slab', 'panel', 'none']),
      hx = wood ? r.pick(WOOD) : hex2;
    if (Tk === 'panel') {
      const w = f.L * 0.34,
        x = s > 0 ? f.L - w - 0.1 : 0.1;
      f.bar(T.y0 + 0.04, T.y1 - 0.3, hx, 0.06, wood ? M.WOOD : M.TILE_SMALL, x, x + w);
    } else if (Tk === 'slab') for (const e of 'flr') S.face(T, e).bar(T.y1 - 0.4, T.y1 - 0.12, frame, 0.06);
    for (const v of V) if (v.y0 < 0.1) for (const e of 'flrb') S.face(v, e).bar(0.02, 0.38, 0xb9bcb8, 0.04, M.CONCRETE);
    const sun = r.chance(0.5);
    if (!T.top && sun && T.x1 - T.x0 > 3 && T.z1 - T.z0 > 4)
      solarArray(mb, T.x0 + 0.7, T.z0 + 0.8, T.x1 - 0.7, T.z1 - 1.4, T.y1 + 0.02, {}, lod);
  },
);

const catLow = make(
  {
    id: 'su_cat_low',
    zh: '厂牌平屋',
    zones: { SUBURB: 0.7, RES_LOW: 0.08, FARM: 0.1 },
    w: [10, 24],
    d: [12, 28],
    floors: [1, 1],
    floorH: 3.2,
    int: [0, 0.95],
  },
  (b, r) => {
    const P = plot(b, r, { W: [6.8, 14], D: [6, 10.5] }),
      { q, s } = P,
      H = r.f(2.85, 3.1),
      hex = vary(r, r.pick(PANEL.concat(0xb98a5e, 0x7d8f7a, 0x6f7f92)), 0.04),
      roof = vary(r, r.pick(TILES.concat(METAL)), 0.05),
      kd = r.pick(['gable', 'shed', 'hip', 'ell', 'twin']),
      V = [];
    P.port = r.pick([null, 'wood', 'flat']);
    const mt = r.pick([M.ROOF_METAL, M.ROOF_SHINGLE]);
    if (kd === 'ell') {
      const w = Math.min(3.8, P.w * 0.42),
        dp = Math.min(1.9, geo(b).Z - q.z1 - (P.mode === 'front' || P.up ? 5.45 : 0.9));
      V.push(vol(q, 0, H, { hex, top: { k: 'gable', rise: P.d * 0.24, axis: 'x', over: 0.6, hex: roof, mat: mt } }));
      if (dp > 0.5)
        V.push({
          x0: s > 0 ? q.x0 + 0.3 : q.x1 - 0.3 - w,
          x1: s > 0 ? q.x0 + 0.3 + w : q.x1 - 0.3,
          z0: q.z1,
          z1: q.z1 + dp,
          y0: 0,
          y1: H - 0.25,
          hex: mixHex(hex, 0xffffff, 0.35),
          top: { k: 'gable', rise: w * 0.3, axis: 'z', over: 0.35, hex: roof, mat: mt },
        });
    } else if (kd === 'twin') {
      const m = lerp(q.x0, q.x1, s > 0 ? 0.62 : 0.38),
        [A, B] = [
          { ...q, x1: m },
          { ...q, x0: m },
        ],
        [hi, lo] = s > 0 ? [A, B] : [B, A];
      V.push(
        vol(hi, 0, H + 0.2, { hex, top: { k: 'shed', high: s > 0 ? 'l' : 'r', rise: 1.5, over: 0.1, hex: roof } }),
        vol(cut(lo, 0, 0, 0.4, 0.8), 0, H - 0.35, { hex: vary(r, r.pick(ACCENT)), roof }),
      );
    } else
      V.push(
        vol(q, 0, H, {
          hex,
          top:
            kd === 'gable'
              ? { k: 'gable', rise: P.w * 0.2, axis: 'z', over: 0.7, hex: roof, mat: mt }
              : kd === 'shed'
                ? { k: 'shed', high: 'f', rise: 1.5, over: 0.7, hex: roof }
                : { k: 'hip', rise: Math.min(P.w, P.d) * 0.22, over: 0.65, hex: roof, mat: M.ROOF_SHINGLE },
        }),
      );
    return Object.assign(P, { vols: V, hex, roof, kd, H, fac: FAR.HOUSE });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      { q, s, kd, H, vols: V } = P,
      a = V[0],
      D = kd === 'twin' ? V[1] : a,
      f = S.face(a, 'f'),
      g = S.face(D, 'f'),
      frame = r.pick([0x6b5a50, 0xf4f4f0, 0x55657e]),
      o = { kind: 'sliding', hex: frame },
      dx = kd === 'twin' ? g.L / 2 : s > 0 ? g.L - 1.3 : 1.3;
    plotGarden(S, P, { dx: D.x0 + dx, dz: D.z1, wood: true, path: r.pick(['stone', 'gravel', 'wood']) });
    porch(g, dx, { hex: r.pick([0x8f6a4a, 0xb98a5e, 0x55657e]), canopy: kd === 'twin' ? 0.7 : 0 });
    const E = kd === 'twin' ? [0.3, f.L - 0.3] : s > 0 ? [0.3, f.L - 2.3] : [2.3, f.L - 0.3],
      n = Math.max(1, Math.round((E[1] - E[0]) / 3));
    for (let i = 0; i < n; i++)
      f.win(lerp(E[0], E[1], (i + 0.5) / n), 0.32, Math.min(2.4, (E[1] - E[0]) / n - 0.4), 1.95, { ...o, sill: false });
    if (V[1] && kd === 'ell') {
      const h = S.face(V[1], 'f');
      h.win(h.L / 2, 0.8, Math.min(2, h.L - 0.8), 1.35, { ...o, flowers: r.chance(0.5) ? 0xf7e07a : undefined });
    }
    const dk = r.chance(0.7),
      z = q.z1,
      x0 = q.x0 + E[0],
      x1 = q.x0 + E[1];
    if (dk && kd !== 'ell')
      S.put((x0 + x1) / 2, z + 0.62, x1 - x0, 1.15, () => {
        if (lod > 1) return;
        mb.use(0xb98a5e, M.WOOD).box(x0, 0, z + 0.06, x1, 0.3, z + 1.18, lod ? 'xXYZ' : 'xXYZ');
        if (!lod) {
          mb.use(0xc9cdcb, M.CONCRETE).cbox((x0 + x1) / 2, 0, z + 1.38, 1, 0.15, 0.32);
        }
      });
    for (const v of V) {
      for (const e of 'lr') {
        const w = S.face(v, e);
        if (w.L > 2) {
          small(w, 0.95, Math.max(1, Math.round(w.L / 3)), r, o);
          w.life(3, { doors: 0 });
        }
      }
      S.face(v, 'b').life(4, { doors: kd === 'ell' && v !== a ? 0 : 1, win: 2 });
      for (const e of 'flrb') S.face(v, e).bar(0.02, 0.28, 0xb9bcb8, 0.04, M.CONCRETE);
    }
    if (kd === 'ell' && r.chance(0.6)) slopePanels(mb, a, -1, lod);
    if (r.chance(0.3) && kd === 'gable' && !lod)
      chimney(mb, (q.x0 + q.x1) / 2 + 1.2, q.z0 + 1.5, H, P.w * 0.2 + 0.7, { hex: 0xb9795a }, lod);
  },
);

const model = make(
  {
    id: 'su_model',
    zh: '样板房',
    zones: { SUBURB: 0.3, MIXED: 0.12 },
    w: [10.5, 28],
    d: [14, 32],
    floors: [2, 3],
    floorH: 3,
    int: [0.25, 1],
    slope: false,
  },
  (b, r) => {
    const P = plot(b, r, { W: [6.8, 13], D: [6.5, 11] }),
      { q, s } = P,
      n = b.floors > 2 ? 3 : 2,
      H = n * 3,
      hex = vary(r, r.pick([0xf6f3ec, 0xf4f1ea, 0xe9ecee, 0xf2e4d0]), 0.03),
      hex2 = vary(r, r.pick(ACCENT), 0.04),
      roof = vary(r, r.pick(TILES), 0.04),
      kd = r.pick(['brick', 'modern', 'nordic']),
      m = lerp(q.x0, q.x1, s > 0 ? 0.55 : 0.45),
      A = { ...q, x1: m },
      B = { ...q, x0: m },
      [hi, lo] = s > 0 ? [A, B] : [B, A];
    let V;
    if (kd === 'brick')
      V = [
        vol(q, 0, H - 0.4, {
          hex: vary(r, r.pick([0xc8705a, 0xd98b66, 0xd3ae82])),
          mats: M.BRICK,
          top: { k: 'hip', rise: Math.min(P.w, P.d) * 0.3, over: 0.45, hex: roof, mat: M.ROOF_SHINGLE },
        }),
      ];
    else if (kd === 'nordic')
      V = [
        vol(hi, 0, H - 0.6, {
          hex,
          top: { k: 'gable', rise: (hi.x1 - hi.x0) * 0.42, axis: 'z', over: 0.3, hex: roof, mat: M.ROOF_SHINGLE },
        }),
        vol(cut(lo, 0, 0, 0.6, 1), 0, H - 2.7, { hex: hex2, mats: M.WOOD, roof: 0xb5c0c8 }),
      ];
    else
      V = [
        vol(hi, 0, H + 0.3, { hex, roof: 0xc3ccd2 }),
        vol(cut(lo, 0, 0, 0.5, 1.2), 0, 3, { hex: hex2, roof: 0xd3d8d8 }),
        vol(cut(lo, 0, 0, 1.4, 0), 3, H - 0.3, { hex: mixHex(hex, 0xffffff, 0.4), roof: 0xc3ccd2 }),
      ];
    return Object.assign(P, { vols: V, hex: kd === 'brick' ? V[0].hex : hex, hex2, roof, kd, H, n, fac: FAR.HOUSE });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      { q, s, kd, n, H, vols: V, hex2 } = P,
      a = V[0],
      D = V[1] || a,
      f = S.face(a, 'f'),
      g = S.face(D, 'f'),
      o = {
        kind: kd === 'brick' ? 'grid' : 'fixed',
        nx: 2,
        ny: 2,
        hex: kd === 'brick' ? 0xf8f4ea : 0x55657e,
        trim: kd === 'brick' ? 0xf6f4ee : undefined,
      },
      dx = V[1] ? g.L / 2 : g.L / 2,
      fl = r.pick([0xe5522f, 0x2f7fc9, 0x3f9a78, 0xf2b33c]);
    plotGarden(S, P, { dx: D.x0 + dx, dz: D.z1, path: 'brick' });
    porch(g, dx, {
      hex: r.pick([0x9f5a4a, 0x4f7f6a, 0x8f6a4a, 0x55657e]),
      canopy: kd === 'modern' ? 0 : 0.9,
      roof: P.roof,
    });
    if (kd === 'brick')
      for (let i = 0; i < n; i++)
        for (const t of i ? [0.18, 0.5, 0.82] : [0.18, 0.82])
          f.win(f.L * t, i * 2.9 + 0.75, Math.min(1.7, f.L * 0.22), 1.4, { ...o, flowers: i ? 0xf2a9c0 : undefined });
    else {
      f.win(f.L / 2, 0.12, f.L - 0.9, 2.25, { ...o, sill: false, kind: 'sliding' });
      for (let i = 1; i < n; i++) {
        if (i === 1 && kd === 'modern') loggia(f, 0.2, f.L - 0.2, 3.1, { rail: 'glass', depth: 1.1, frame: 0x55657e });
        else f.win(f.L / 2, i * 2.95 + 0.6, Math.min(2, f.L - 1), 1.4, o);
      }
      if (V[2]) {
        const h = S.face(V[2], 'f');
        for (let i = 1; i < n; i++) h.win(h.L / 2, i * 3 + 0.9, Math.min(2.2, h.L - 0.8), 1.1, o);
      }
    }
    for (const v of V)
      for (const e of 'lrb') {
        const w = S.face(v, e);
        if (w.L > 2)
          for (let u = v.y0; u < v.y1 - 2.1; u += 2.95)
            small(w, u + 1, Math.max(1, Math.round(w.L / 3.2)), r, { ...o, trim: undefined, kind: 'sliding' });
        if (e === 'b') w.life(4, { doors: 0 });
      }
    if (V[1] && !V[1].top) flat(S, V[0].top ? V[1] : V[0], { density: 0.15 });
    if (kd === 'brick') chimney(mb, q.x0 + P.w * 0.25, q.z0 + 1.7, H - 0.4, 2.7, { hex: 0xb9695a }, lod);
    S.some({ x0: -S.X + 0.4, x1: S.X - 0.4, z0: q.z1 + 0.9, z1: S.Z - 0.3 }, 3, 1.2, 0.8, (x, z) => {
      if (lod) return;
      mb.use(0xe9ecee, M.PLAIN).cyl(x - 0.3, 0, z, 0.03, 3.4, 5);
      mb.cbox(x - 0.3, 0, z, 0.35, 0.1, 0.35);
      for (const e of [0, Math.PI])
        at(mb, x - 0.3, 0, z, 0, () => {
          const y0 = 1.1,
            y1 = 3.3,
            p = [
              [0.03, y0, 0.02],
              [0.62, y0 + 0.05, 0.05],
              [0.62, y1 - 0.03, 0.05],
              [0.03, y1, 0.02],
            ];
          mb.use(fl, M.PLAIN);
          if (e) mb.quad(p[3], p[2], p[1], p[0]);
          else mb.quad(...p);
        });
    });
    S.some({ x0: -S.X + 0.5, x1: S.X - 0.5, z0: q.z1 + 0.9, z1: S.Z - 0.3 }, 1, 0.8, 0.8, (x, z) =>
      standSign(mb, x, 0, z, { yaw: 0.2 }, S.q, lod),
    );
  },
);

export const archetypes = [
  famires,
  sushi,
  bakery,
  outdoor,
  clinic,
  garden,
  laundry,
  gas,
  dealer,
  electro,
  home,
  market,
  arcade,
  bowling,
  catHip,
  catBox,
  catLow,
  model,
];
archetypes.forEach(fitHouse); // far boxes and the colours of the simpler levels follow the mesh
