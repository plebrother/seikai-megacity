// Waterfront renewal (WATERFRONT, a few on PORT and RESORT lots): brick warehouses turned into cafes and galleries, loft offices, glass pavilions on decks, boat houses, a brewery, a design hotel,
// flats and narrow houses on the canal, container market, theatre, aquarium, rowing club, silos, food hall. Style 'fishing': the village below the cliff (boat garages, nets, drying frames, ice factory, shrine).
//
// How a building is made. plan(b, rng) decides size, massing and colours and returns { vols, hex, roof, fac, ... }; far() and all lods start from it.
//  - vols are boxes for massing() of the kit. mats = walls on lod 0 (real windows are put on them), far = facade patterns for lod 1 and 2. top = pitched roof, see topOf(). own = drawn by the archetype itself on lod 0 and 1 (2 = on all).
//  - Lot keeps the claimed rectangles of the ground, Face the claimed rectangles of one wall: nothing stands or hangs in the same place, nothing sticks out further than the gap to the border.
//  - S.r is drawn alike on every lod, S.q is a stream for small things of lod 0.
import { fitFar } from './farfit.js';
import { lotLife } from './houses_walls.js';
import { M, FAR } from '../../core/matids.js';
import { BFLAG } from '../../core/constants.js';
import { Rng } from '../../core/rng.js';
import { mixHex } from '../../core/plantkit.js';
import {
  onSide,
  at,
  beam,
  disc,
  hollow,
  sweep,
  strip,
  fence,
  fenceLot,
  plantBed,
  yardTree,
  prop,
  windowGeo,
  door,
  awning,
  sash,
  balcony,
  balconyStack,
  railing,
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
  sawtooth,
  chimney,
  solarArray,
  roofClutter,
  cafeTables,
  planterPot,
  noren,
  waterTank,
  lantern,
  trashCorner,
  massing,
  drawMass,
  fasciaSign,
  standSign,
  nobori,
  bladeSigns,
  neonOutline,
  parkedCars,
  hvacRow,
  antenna,
  vary,
  straightStair,
  exteriorStair,
  fireEscape,
  spiralStair,
  chamferedCorner,
  roundedCorner,
  parapet,
  roofSign,
  laundry,
} from '../../core/buildkit.js';
import { canWrite } from '../../core/roadsignatlas.js';
import { letters } from '../props/signs3d.js';
export const family = 'waterfront';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t,
  TAU = Math.PI * 2,
  HALF = Math.PI / 2,
  mid = (q) => (q.x0 + q.x1) / 2,
  wx = (q) => q.x1 - q.x0,
  dz = (q) => q.z1 - q.z0;
const BRICK = [0xb9695a, 0xc8705a, 0xd98b66, 0xa9604f, 0xc98468, 0xb87a5c],
  LIGHT = [0xf4f1ea, 0xede7db, 0xe3e8ec, 0xf2e4d0, 0xe9d9c3, 0xdce6e2, 0xd8e2ea],
  ROOFS = [0xc3ccd2, 0xb5c0c8, 0xd3d8d8, 0xa9c4d8, 0x9dbfa2],
  SLATE = [0x5f6f88, 0x7a6a78, 0x4f6a72, 0x6e8a78, 0x7f93a8],
  METAL = [0x7f93a8, 0x9fb4c4, 0x6f9a94, 0xcdd6dc, 0x8fa6c2];
const WOOD = [0xb98a5e, 0xc79a6c, 0xa87650, 0xd3ae82, 0x8f6a4a],
  SEA = [0x4f8fc4, 0x3f9a98, 0xe0684e, 0xf2b33c, 0x5b7fb0, 0x6fb49a, 0xe58a6a, 0xf4f1ea],
  ACC = [0xe5522f, 0x2f7fc9, 0x3f9a78, 0xf2b33c, 0x35a3a8, 0xd8688a],
  INK = 0x55657e,
  STEEL = 0x8b99a8,
  STONE = 0xe6e2d8;
const PEOPLE = [
  'person_shopper',
  'person_housewife',
  'person_casual_f',
  'person_polo',
  'person_youth',
  'person_oldman',
  'person_stroller',
  'person_child_red',
];
/** Slots of the sign atlas that suit the quarter: h boards, s plates. */
const SIGN = {
  cafe: [3, 9, 22, 34],
  shop: [23, 1, 90, 25, 24],
  dine: [49, 53, 45, 59, 58, 56],
  office: [70, 74, 72, 78, 65],
  art: [75, 74, 1, 94],
  play: [84, 83, 81],
  beer: [47, 102, 59],
  hotel: [76],
  boat: [117, 72, 23],
  ice: [116],
  fish: [27, 125, 45],
  eat: [43, 27, 53, 45],
  ware: [114, 112, 120],
};

// ------------------------------------------------------------------------------------------------ plan of the lot
/** Half sizes, height of the lot above the street and the depth the steps from the street need. */
const geo = (b) => {
  const H = Math.max(0, -(b.front || 0)),
    up = H > 0.3,
    n = Math.max(2, Math.ceil(H / 0.175));
  return {
    X: b.w / 2,
    Z: b.d / 2,
    H,
    up,
    sd: up ? clamp((n - 1) * 0.27, 0.6, Math.max((n - 1) * 0.2, Math.min(3.4, b.d * 0.3))) : 0,
  };
};
/** Footprint on a lot: side, front, back = gaps [on the smallest lots, on lots of 45 m], W and D = largest size. What is left over becomes terrace in front (k of it) and yard behind. */
function seat(b, r, { side = [0.75, 2.4], front = [1.5, 5], back = [1, 3], W = 99, D = 99, k = 0.7, step = 1 } = {}) {
  const g = geo(b),
    t = clamp((b.w - 11) / 34, 0, 1),
    u = clamp((b.d - 13) / 34, 0, 1),
    sl = lerp(...side, t) * r.f(0.85, 1.25),
    sr = lerp(...side, t) * r.f(0.85, 1.25),
    f = Math.max(lerp(...front, u) * r.f(0.75, 1.3), g.up && step ? g.sd + 0.5 : 0),
    bk = lerp(...back, u) * r.f(0.8, 1.2),
    al = r.next(),
    w0 = b.w - sl - sr,
    d0 = b.d - f - bk,
    w = Math.min(w0, W),
    d = Math.min(d0, D),
    x0 = -g.X + sl + (w0 - w) * (al < 0.35 ? 0 : al > 0.65 ? 1 : 0.5),
    z1 = g.Z - f - (d0 - d) * k;
  return { x0, x1: x0 + w, z0: z1 - d, z1 };
}
const V = (q, y0, y1, o) => ({ x0: q.x0, z0: q.z0, x1: q.x1, z1: q.z1, y0, y1, ...o });
const cut = (q, l = 0, r = 0, b = 0, f = 0) => ({ x0: q.x0 + l, x1: q.x1 - r, z0: q.z0 + b, z1: q.z1 - f });
/** n parts of a box along x, widths differ by k. */
const split = (q, n, r, k = 0) => {
  const s = Array.from({ length: n }, () => 1 + r.f(-k, k)),
    t = s.reduce((a, c) => a + c, 0);
  let x = q.x0;
  return s.map((c, i) => {
    const e = i === n - 1 ? q.x1 : x + (wx(q) * c) / t,
      o = { x0: x, x1: e, z0: q.z0, z1: q.z1 };
    x = e;
    return o;
  });
};

// ------------------------------------------------------------------------------------------------ one wall
class Face {
  constructor(S, v, side) {
    const X = side === 'f' || side === 'b',
      out = side === 'f' || side === 'r',
      p = v[{ f: 'z1', r: 'x1', b: 'z0', l: 'x0' }[side]],
      o = v[{ f: 'x0', r: 'z1', b: 'x1', l: 'z0' }[side]],
      inv = side === 'r' || side === 'b',
      c = (a) => (inv ? o - a : a - o),
      e = S.edge;
    Object.assign(this, {
      S,
      v,
      side,
      mb: S.mb,
      lod: S.lod,
      L: X ? wx(v) : dz(v),
      y0: v.y0,
      y1: v.y1,
      used: [],
      room: { f: S.Z - p + 0.7, b: p + S.Z - e, r: S.X - p - e, l: p + S.X - e }[side],
      c,
      far: S.lod > 0 && v.far !== undefined,
    });
    for (const w of S.vols)
      if (
        w !== v &&
        (out
          ? w[X ? 'z0' : 'x0'] < p + 0.7 && w[X ? 'z1' : 'x1'] > p + 0.02
          : w[X ? 'z1' : 'x1'] > p - 0.7 && w[X ? 'z0' : 'x0'] < p - 0.02)
      ) {
        const a = c(w[X ? 'x0' : 'z0']),
          d = c(w[X ? 'x1' : 'z1']);
        this.used.push([Math.min(a, d), Math.max(a, d), w.y0, w.y1 + (w.top?.rise || 0.9)]);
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
  /** Real window on lod 0; walls with a far pattern need none on the other levels. */
  win(x, y, w, h, o = {}) {
    const s = o.shutters !== undefined ? w * 0.42 + 0.05 : 0,
      t = o.trim !== undefined ? 0.14 : 0,
      lo = o.sill === false ? 0.02 : 0.1 + t + (o.flowers ? 0.22 : 0),
      hi = t + (o.hood ? 0.2 : 0.02),
      y0 = Math.max(this.y0, y - lo);
    return this.put(
      x,
      y0,
      w + 2 * (s + t) + 0.24,
      y + h + hi - y0,
      o.hood === 'flat' ? 0.43 : o.flowers ? 0.26 : 0.17,
      (mb, lod) => {
        if (this.far) return;
        const k = lod ? 0 : (this.S.panes = (this.S.panes || 0) + 1),
          b = this.side !== 'f';
        const A = o.kind === 'arch';
        windowGeo(
          mb,
          x,
          y,
          0,
          w,
          h,
          k > (b ? (A ? 12 : 36) : A ? 40 : 64)
            ? {
                ...o,
                nx: b && k > 70 ? 1 : Math.min(o.nx ?? 2, 2),
                ny: 1,
                kind: A ? 'grid' : o.kind,
                trim: undefined,
                shutters: undefined,
                flowers: undefined,
              }
            : o,
          lod,
        );
      },
    );
  }
  row(n, y, w, h, o = {}, a = 0.2, e = this.L - 0.2) {
    for (let i = 0; i < n; i++) this.win(lerp(a, e, (i + 0.5) / n), y, w, h, o);
    return this;
  }
  /** Rows of equal windows on all storeys: bay = wished distance, y = sill above each floor. */
  grid(
    fh,
    bay,
    y,
    w,
    h,
    o = {},
    { from = 0, floors = Math.round((this.y1 - this.y0) / fh), a = 0.3, e = this.L - 0.3 } = {},
  ) {
    const n = Math.max(1, Math.round((e - a) / bay));
    for (let i = from; i < floors; i++) this.row(n, this.y0 + i * fh + y, Math.min(w, (e - a) / n - 0.5), h, o, a, e);
    return this;
  }
  /** Glazing in a frame 0.1 in front of the wall, from x0 to x1. n panes, glass as in sash(). */
  glass(x0, x1, y0, y1, { n, ny = 1, hex = STEEL, glass = 'store', dado, near = false } = {}) {
    if (x1 - x0 < 0.4 || !this.free(x0, x1, y0, y1, 0.02)) return false;
    this.claim(x0, x1, y0, y1);
    this.run((mb, lod) => {
      if (lod > 1 && near) return;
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
      const m = n ?? Math.max(1, Math.round((x1 - x0) / 2.2));
      for (let i = 0; i < m; i++)
        sash(mb, lerp(x0, x1, i / m), y, lerp(x0, x1, (i + 1) / m), y1, 0.1, { t: 0.05, rec: 0.045, ny, hex, glass });
    });
    return true;
  }
  /** Double glass door with frame, mat and (canopy = depth) a flat canopy. */
  entry(x, w = 2, h = 2.3, { hex = STEEL, canopy = 0, canopyHex = 0xe9ecee, over = 0.5, y = this.y0 } = {}) {
    const cw = w + 2 * over,
      c = canopy > this.room ? 0 : canopy;
    if (!this.free(x - w / 2 - 0.12, x + w / 2 + 0.12, y, y + h + 0.14)) return false;
    const roof = c && this.free(x - cw / 2, x + cw / 2, y + h + 0.2, y + h + 0.52);
    this.claim(x - w / 2 - 0.12, x + w / 2 + 0.12, y, y + h + 0.14);
    if (roof) this.claim(x - cw / 2, x + cw / 2, y + h + 0.2, y + h + 0.52);
    this.way(x, w, y);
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
        if (y < 0.05) mb.use(0x7f8c98, M.PLAIN).box(x - w * 0.4, y, 0.35, x + w * 0.4, y + 0.055, 1.1, 'xXYzZ');
      }
      if (roof) {
        mb.use(canopyHex, M.METAL_PANEL).box(x - cw / 2, y + h + 0.24, 0, x + cw / 2, y + h + 0.48, c, 'xXyYZ');
        if (!lod)
          mb.use(0xfff0cc, M.EMISSIVE, 120).box(
            x - 0.5,
            y + h + 0.215,
            c * 0.4,
            x + 0.5,
            y + h + 0.215,
            c * 0.4 + 0.16,
            'y',
          );
      }
    });
    return true;
  }
  /** Keeps the ground in front of a door free. */
  way(x, w, y = 0, l = 1.4) {
    if (y > 0.3) return this;
    if (this.side === 'f')
      this.S.claim(this.v.x0 + x - w / 2 - 0.1, this.v.z1, this.v.x0 + x + w / 2 + 0.1, this.v.z1 + l);
    else if (this.side === 'b')
      this.S.claim(this.v.x1 - x - w / 2 - 0.1, this.v.z0 - l, this.v.x1 - x + w / 2 + 0.1, this.v.z0);
    return this;
  }
  door(x, w = 0.95, h = 2.1, o = {}, y = this.y0) {
    if (
      !this.put(x, y, w + 0.4, h + 0.3 + (o.canopy ? 0.35 : 0), o.canopy ? 0.75 : 0.18, (mb, lod) => {
        if (!lod) door(mb, x, y, 0, w, h, o, lod);
        else if (lod === 1) mb.use(o.hex ?? 0x8f6a4a, M.PLAIN).box(x - w / 2, y, 0.1, x + w / 2, y + h, 0.1, 'Z');
      })
    )
      return false;
    this.way(x, w, y);
    return true;
  }
  /** Large timber or steel leaves: 'barn' (sliding on a rail), 'x' (braced double door), 'roller'. */
  gateDoor(x, y, w, h, { kind = 'x', hex = 0x8f6a4a } = {}) {
    if (
      !this.put(x, y, w + 0.3, h + 0.35, 0.2, (mb, lod) => {
        const a = x - w / 2,
          e = x + w / 2;
        if (lod) {
          mb.use(hex, M.WOOD).box(a, y, lod > 1 ? 0.3 : 0.1, e, y + h, lod > 1 ? 0.3 : 0.1, 'Z');
          return;
        }
        if (kind === 'roller') {
          rollerDoor(mb, a, e, y, 0, h, { hex });
          return;
        }
        mb.use(hex, M.WOOD).box(a, y + 0.04, 0, e, y + h, 0.06, 'xXyYZ');
        mb.use(mixHex(hex, 0xffffff, 0.35), M.PLAIN);
        for (const i of [0, 1]) {
          const p = a + (i * w) / 2 + 0.03,
            q = p + w / 2 - 0.06;
          for (const [k, l] of [
            [y + 0.05, 0.16],
            [y + h - 0.18, 0.16],
            [y + h * 0.5, 0.12],
          ])
            mb.box(p, k, 0.06, q, k + l, 0.105, 'xXyYZ');
          beam(
            mb,
            [i ? p + 0.1 : q - 0.1, y + 0.22, 0.082],
            [i ? q - 0.1 : p + 0.1, y + h * 0.5 - 0.02, 0.082],
            0.02,
            0.12,
            false,
          );
        }
        mb.use(INK, M.PLAIN);
        if (kind === 'barn') mb.box(a - 0.1, y + h + 0.06, 0, e + 0.1, y + h + 0.14, 0.14, 'xXyYZ');
        mb.box(x - 0.13, y + 1.05, 0.06, x - 0.09, y + 1.35, 0.15, 'xXyYZ');
      })
    )
      return false;
    if (y < 0.3) this.way(x, w, y);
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
  /** Flat bar on the wall, broken by everything that already hangs there (call it last). */
  bar(y0, y1, hex, d = 0.05, mat = M.PLAIN, x0 = 0, x1 = this.L) {
    const c = this.used
      .filter((q) => q[2] < y1 + 0.02 && q[3] > y0 - 0.02)
      .map((q) => [q[0], q[1]])
      .sort((a, b) => a[0] - b[0]);
    let s = x0;
    const put = (a, b) => {
      if (b - a > 0.15)
        this.claim(a, b, y0, y1).run((mb, lod) => {
          if (!lod || (lod < 2 && y1 - y0 > 0.3))
            mb.use(hex, mat).box(a, y0, 0, b, y1, lod ? Math.max(0.1, d) : d, lod ? 'YZ' : 'xXyYZ');
        });
    };
    for (const [a, b] of c) {
      if (a > s) put(s, Math.min(a - 0.02, x1));
      s = Math.max(s, b + 0.02);
    }
    if (s < x1) put(s, x1);
    return this;
  }
  /** Upright strips between bays, from the foot to the top (claims them, so call it before the windows). */
  piers(n, w, d, hex, mat = M.BRICK, y0 = this.y0, y1 = this.y1 - 0.05) {
    for (let i = 0; i <= n; i++) {
      const x = clamp((this.L * i) / n, w / 2 + 0.06, this.L - w / 2 - 0.06);
      this.put(x, y0, w, y1 - y0 - 0.02, d, (mb, lod) => {
        if (lod < 2)
          mb.use(hex, mat).box(
            x - w / 2,
            y0,
            0,
            x + w / 2,
            y1 - 0.04,
            lod ? Math.max(d, 0.1) : d,
            lod ? 'xXZ' : 'xXYZ',
          );
      });
    }
    return this;
  }
  /** Blue enamel letters. */
  text(s, x, y, size, vertical = false) {
    const n = [...s].length,
      w = vertical ? size : size * n * 1.02,
      h = vertical ? size * n * 1.02 : size;
    return (
      canWrite(s) &&
      this.put(x, y, w + 0.1, h + 0.06, 0.1, (mb, lod) => {
        if (lod) return;
        mb.use(0xf4f4f0, M.PLAIN).box(x - w / 2 - 0.04, y, 0, x + w / 2 + 0.04, y + h + 0.05, 0.05, 'xXyYZ');
        letters(mb, s, x, y + h / 2 + 0.025, size, 0.075, vertical);
      })
    );
  }
  /** Service things on a back or side wall. */
  life(n = 6, { doors = 1, win = 0 } = {}) {
    const q = this.S.q,
      L = this.L,
      Y = this.y0,
      h = this.y1 - Y;
    if (L < 1.6) return this;
    for (let i = 0; i < doors; i++) {
      const x = q.f(0.9, L - 0.9);
      if (Y < 1.6 && (this.side !== 'b' || this.v.z0 + this.S.Z > 1.3))
        this.way(x, 1.2, Y, 1.5).put(x, Y, 1.3, 2.35, 0.14, (mb, lod) =>
          door(mb, x, Y, 0, 0.95, 2.05, { kind: 'metal', hex: q.pick([0x9fb4c4, 0xc3ccd2, 0x7f93a8]) }, lod),
        );
    }
    for (let i = 0; i < win; i++)
      this.win(q.f(1, L - 1), Y + 1.5 + (h > 6 ? q.i(0, Math.floor(h / 3) - 1) * 3 : 0), q.f(0.8, 1.6), 0.9, {
        sill: false,
      });
    for (let i = 0; i < n; i++) {
      const x = q.f(0.5, L - 0.5),
        k = q.i(0, 7);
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
          this.put(x, Y + 0.4, 0.7, h - 0.9, 0.86, (mb, lod) =>
            ductRiser(mb, x, 0, Y + 0.5, this.y1 - 0.75, { w: 0.45, d: 0.36 }, lod),
          )
        )
          this.way(x, 0.6, Y, 0.6); /* nothing on the ground stands in the duct */
      } else if (k === 6) this.put(x, Y + 2.4, 0.95, 0.75, 0.45, (mb, lod) => acUnit(mb, x, Y + 2.5, 0, {}, lod));
      else if (h < 6.5 && h > 2.6)
        this.put(x, Y + 0.3, 0.6, h - 0.4, 0.25, (mb, lod) => ladder(mb, x, Y + 0.4, this.y1 - 0.1, 0, {}, lod));
    }
    return this;
  }
}

// ------------------------------------------------------------------------------------------------ the lot
class Lot {
  constructor(b, mb, lod, rng, P) {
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
      vols: P.vols,
      foot: [],
      edge: P.edge ?? 0.35,
      P,
    });
    for (const v of P.vols)
      if (v.y0 < 0.01) {
        this.claim(v.x0 - 0.05, v.z0 - 0.05, v.x1 + 0.05, v.z1 + 0.05);
        if (!v.own) this.foot.push(v);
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
  /** Parts of a rectangle along x that nothing claims yet, at least w wide. */
  gaps(R, w = 1.5) {
    const c = this.used
        .filter((q) => q[1] < R.z1 && q[3] > R.z0 && q[2] > R.x0 && q[0] < R.x1)
        .map((q) => [q[0], q[2]])
        .sort((a, d) => a[0] - d[0]),
      L = [];
    let s = R.x0;
    c.push([R.x1 + 0.12, R.x1 + 0.12]);
    for (const [a, e] of c) {
      if (a - 0.12 - s >= w) L.push({ ...R, x0: s, x1: a - 0.12 });
      s = Math.max(s, e + 0.12);
    }
    return L;
  }
  /** Steps up from the street at x (only on raised lots) and a free way behind them to depth l. */
  steps(x, w = 2, l = 0) {
    w = Math.min(w, this.b.w * 0.5);
    x = clamp(x, -this.X + w / 2 + 0.3, this.X - w / 2 - 0.3);
    if (this.up)
      this.gates.push({
        kind: 'steps',
        x0: x - w / 2,
        x1: x + w / 2,
        maxDepth: this.sd,
        room:
          this.Z -
          Math.max(
            -this.Z,
            ...this.vols.filter((v) => v.y0 < 0.01 && v.x0 < x + w / 2 && v.x1 > x - w / 2).map((v) => v.z1),
          ) -
          0.95,
      });
    this.claim(x - w / 2 - 0.12, this.Z - Math.max(this.sd, l, 0.4) - 0.15, x + w / 2 + 0.12, this.Z);
    return x;
  }
  /** Drive from the street; a ramp on raised lots. */
  drive(x, w = 3.4) {
    if (this.up && this.H / 0.3 > this.b.d * 0.4) return this.steps(x, Math.min(w, 2.4));
    /* no room for a ramp of 30 %: goods are carried up */ x = clamp(x, -this.X + w / 2 + 0.4, this.X - w / 2 - 0.4);
    const l = this.up
      ? clamp(this.H / 0.16, this.H / 0.3, Math.max(Math.min(4.5, this.b.d * 0.45), this.H / 0.3))
      : 1.2;
    if (this.up) this.gates.push({ kind: 'ramp', x0: x - w / 2, x1: x + w / 2, depth: l, maxDepth: 4.5 });
    this.claim(x - w / 2 - 0.15, this.Z - l - 0.1, x + w / 2 + 0.15, this.Z);
    return x;
  }
  face(v, s) {
    const k = this.vols.indexOf(v) + s;
    return (this.walls ||= {})[k] || (this.walls[k] = new Face(this, v, s));
  }
  /** Walls and roofs of all volumes. */
  build() {
    const { mb, lod, b } = this,
      V = massing(
        this.vols
          .filter((v) => v.own !== 2 && (!v.own || lod > 1))
          .map((v) => ({ ...v, mats: lod ? (v.far ?? v.mats) : v.mats, y0: lod > 1 && v.y0 === 0 ? -b.drop : v.y0 })),
      );
    if (!V.length) return this;
    for (const v of V)
      if (v.top) {
        v.roofs = [];
        v.edge = false;
      }
    drawMass(mb, V, { mats: M.PLASTER, edge: { kind: 'coping', h: 0.6 } }, lod);
    for (const v of V) {
      if (v.top) topOf(mb, v, lod);
      if (v.y0 > 0.5 && !v.on && lod < 2)
        mb.use(mixHex(v.hex, 0xffffff, 0.2), M.PLASTER).box(v.x0, v.y0, v.z0, v.x1, v.y0, v.z1, 'y');
    }
    return this;
  }
  /** Trees in beds on a regular grid, benches between them: fills the open ground of large lots. */
  square() {
    const { r, mb, lod } = this,
      sp = r.f(5.6, 7.6),
      kind = r.pick(['round', 'round', 'column', 'sakura', 'pine']),
      nx = Math.floor((2 * this.X - 3.8) / sp),
      nz = Math.floor((2 * this.Z - 3.8) / sp),
      bed = r.pick([0xb98a5e, 0xc3c8ca, 0x7f93a8, 0xc98468]);
    let n = 0;
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        const s = r.uint();
        if (n > 11 || s % 9 === 0) continue;
        const x = (i - nx / 2) * sp,
          z = (j - nz / 2) * sp;
        if (s % 5 === 1)
          this.put(x, z, 2.2, 2.2, () => {
            if (lod) return;
            const q = new Rng(s);
            mb.use(bed, M.WOOD).cbox(x, 0, z, 1.9, 0.44, 0.5);
            if (q.chance(0.6)) prop(mb, q.pick(PEOPLE), x + 0.4, 0, z + 0.8, q.f(0, 6));
          });
        else if (
          this.put(x, z, 1.7, 1.7, () => {
            const q = new Rng(s);
            if (lod < 2) {
              mb.use(bed, M.PLAIN).cbox(x, 0, z, 1.5, 0.42, 1.5, 'xXzZ');
              mb.use(0x8cc66e, M.GRASS).box(x - 0.75, 0.42, z - 0.75, x + 0.75, 0.42, z + 0.75, 'Y');
            }
            tree(this, x, 0.4, z, q.f(3, 4.4), { kind }, q, lod);
          })
        )
          n++;
      }
  }
  /** Fence at the sides, slab, foundation. fence: kind or false; ground: YARD kind. */
  finish({ ground = 'paving', hex, fence: k = false, h = 1.2, fhex, rim } = {}) {
    if (k === 'mesh' || k === 'picket') rim = false;
    if (!this.edge && this.b.w * this.b.d > 520) this.square();
    const { mb, lod, b } = this,
      L = b.flags & BFLAG.SIDE_L,
      R = b.flags & BFLAG.SIDE_R;
    if (k)
      fenceLot(
        mb,
        b,
        { kind: k, h, hex: fhex, sides: L && R ? 'b' : L ? 'rb' : R ? 'bl' : 'rbl', inset: k === 'hedge' ? 0.36 : 0.2 },
        lod,
      );
    if (!this.gates.length && this.up) this.gates.push({ kind: 'steps', x0: -0.8, x1: 0.8, maxDepth: this.sd });
    lotLife(b, mb, lod, {
      kind: ground,
      hex,
      yards: this.areas,
      footprint: this.foot,
      front: this.gates.length ? this.gates : { kind: 'none' },
      rim,
    });
    return this.build();
  }
}
/** Roof on a volume. k: gable | hip | barrel | shed | saw | coped (gable between raised brick gables) | fold (any profile along x: prof [[0..1, height], ...]). */
function topOf(mb, v, lod) {
  const { k, ...o } = v.top,
    q = [v.x0, v.z0, v.x1, v.z1, v.y1];
  if (k === 'gable') gableRoof(mb, ...q, o.rise, { gable: v.hex, ...o }, lod);
  else if (k === 'hip') hipRoof(mb, ...q, o.rise, o, lod);
  else if (k === 'barrel') barrelRoof(mb, ...q, { wall: v.hex, ...o }, lod);
  else if (k === 'shed') leanTo(mb, ...q, { wall: v.hex, ...o }, lod);
  else if (k === 'saw') sawtooth(mb, ...q, { wall: v.hex, ...o }, lod);
  else if (k === 'coped') {
    const X = o.axis === 'x';
    mb.use(o.hex, o.mat ?? M.ROOF_TILE).gable(...q, o.rise, {
      axis: o.axis,
      over: 0,
      th: 0.16,
      gableHex: v.hex,
      gableMat: v.gableMat ?? M.BRICK,
    });
    if (lod > 1) return;
    const [a0, a1, c0, c1] = X ? [v.z0, v.z1, v.x0, v.x1] : [v.x0, v.x1, v.z0, v.z1],
      e = lod ? 0.12 : 0.08;
    mb.use(o.cope ?? STONE, M.CONCRETE);
    for (const s of [0, 1]) {
      const u = s ? c1 - 0.28 : c0 - e,
        w = s ? c1 + e : c0 + 0.28;
      coping(
        mb,
        a0 + (o.pad ?? (lod ? -0.1 : -0.03)),
        a1 - (o.pad ?? (lod ? -0.1 : -0.03)),
        v.y1 - 0.1,
        v.y1 + o.rise + 0.12,
        u,
        w,
        0.34,
        X,
        lod,
      );
    }
  } else if (k === 'fold') foldRoof(mb, v, o, lod);
}
/** Raked coping stones of a gable: band along both slopes, between u and w across the wall. X: the gable looks along x. */
function coping(mb, a0, a1, yE, yR, u, w, t, X, lod) {
  const m = (a0 + a1) / 2,
    P = (a, y, c) => (X ? [c, y, a] : [a, y, c]),
    Q = (a, b, c, d) => (X ? mb.quad(b, a, d, c) : mb.quad(a, b, c, d));
  for (const [p, py, q, qy] of [
    [a0, yE, m, yR],
    [m, yR, a1, yE],
  ]) {
    Q(P(p, py, w), P(q, qy, w), P(q, qy + t, w), P(p, py + t, w));
    Q(P(q, qy, u), P(p, py, u), P(p, py + t, u), P(q, qy + t, u));
    Q(P(p, py + t, w), P(q, qy + t, w), P(q, qy + t, u), P(p, py + t, u));
    if (!lod) Q(P(p, py, u), P(q, qy, u), P(q, qy, w), P(p, py, w));
  }
  for (const s of [0, 1]) {
    const a = s ? a1 : a0,
      l = [P(a, yE, s ? w : u), P(a, yE, s ? u : w), P(a, yE + t, s ? u : w), P(a, yE + t, s ? w : u)];
    Q(...l);
  }
}
const profile = (prof, x0, x1) => {
  const p = prof.map(([u, h]) => [lerp(x0, x1, u), h]),
    f = (x) => {
      for (let i = 1; i < p.length; i++)
        if (x <= p[i][0] + 1e-6)
          return lerp(p[i - 1][1], p[i][1], clamp((x - p[i - 1][0]) / (p[i][0] - p[i - 1][0]), 0, 1));
      return p[p.length - 1][1];
    };
  return { p, f };
};
/** Folded slab over a volume: prof [[0..1 along x, height above the walls], ...], over = overhang [front, side, back], th, hex, soffit; the gap between walls and slab is glazed (wall: M id). */
function foldRoof(
  mb,
  v,
  {
    prof,
    over = [1, 0.8, 0.5],
    th = 0.22,
    hex = 0xf4f1ea,
    soffit = 0xd3ae82,
    mat = M.ROOF_METAL,
    wall = M.GLASS,
    wallHex = 0xb5d8f2,
  },
  lod,
) {
  const [of, os, ob] = lod > 1 ? [0, 0, 0] : over,
    { p, f } = profile(prof, v.x0, v.x1),
    n = p.length - 1,
    sl = (a, b) => (b[1] - a[1]) / (b[0] - a[0]),
    P = [
      [v.x0 - os, p[0][1] - sl(p[0], p[1]) * os],
      ...p.slice(1, -1),
      [v.x1 + os, p[n][1] + sl(p[n - 1], p[n]) * os],
    ].map(([x, h]) => [x, v.y1 + h]),
    z1 = v.z1 + of,
    z0 = v.z0 - ob;
  for (let i = 0; i < n; i++) {
    const [a, c] = P[i],
      [e, g] = P[i + 1];
    mb.use(hex, mat).quad([a, c + th, z1], [e, g + th, z1], [e, g + th, z0], [a, c + th, z0]);
    mb.use(mixHex(hex, 0xffffff, 0.3), M.PLAIN);
    mb.quad([a, c, z1], [e, g, z1], [e, g + th, z1], [a, c + th, z1]);
    mb.quad([e, g, z0], [a, c, z0], [a, c + th, z0], [e, g + th, z0]);
    if (lod < 2) mb.use(soffit, M.WOOD).quad([a, c, z0], [e, g, z0], [e, g, z1], [a, c, z1]);
  }
  mb.use(mixHex(hex, 0xffffff, 0.3), M.PLAIN);
  {
    const [a, c] = P[0],
      [e, g] = P[n];
    mb.quad([a, c, z0], [a, c, z1], [a, c + th, z1], [a, c + th, z0]);
    mb.quad([e, g, z1], [e, g, z0], [e, g + th, z0], [e, g + th, z1]);
  }
  mb.use(wallHex, wall);
  for (let i = 0; i < n; i++) {
    const a = p[i][0],
      e = p[i + 1][0],
      c = v.y1 + p[i][1],
      g = v.y1 + p[i + 1][1],
      y = v.y1;
    if (c - y < 0.02 && g - y < 0.02) continue;
    const F = (z, s) => {
      const q = [
        [a, y, z],
        [e, y, z],
        [e, g, z],
        [a, c, z],
      ];
      if (s < 0) q.reverse();
      const u = q.filter((t, j) => {
        const k = q[(j + 1) % 4];
        return Math.hypot(t[0] - k[0], t[1] - k[1]) > 0.01;
      });
      if (u.length === 3) mb.tri(...u);
      else mb.quad(...u);
    };
    F(v.z1, 1);
    F(v.z0, -1);
  }
  for (const [x, h, s] of [
    [v.x0, p[0][1], -1],
    [v.x1, p[n][1], 1],
  ])
    if (h > 0.02) mb.box(x, v.y1, v.z0, x, v.y1 + h, v.z1, s < 0 ? 'x' : 'X');
}

/** Painted advertisement on a blank wall, centre x, y, up to 5.4 m wide. */
function mural(f, x, y, r) {
  const w = Math.min(5.4, f.L * 0.62),
    h = w * 0.62,
    c = r.pick(ACC),
    d = r.pick([0xf4f1ea, 0xe9dcc0]),
    t = r.pick(['港湾仓库', '海风冰水', '运河酒屋', '一号酒屋', '东海酒水']),
    k = r.i(0, 1);
  f.put(x, y - h / 2, w, h, 0.05, (mb, lod) => {
    if (lod > 1) return;
    const x0 = x - w / 2,
      y0 = y - h / 2;
    mb.use(d, M.EMISSIVE, 0, 255).box(x0, y0, 0, x0 + w, y0 + h, lod ? 0.1 : 0.03, lod ? 'Z' : 'xXyYZ');
    if (lod) return;
    /* painted wall lit by lamps after dark (EMISSIVE, p1 = 255) */ for (const u of w > 4
      ? [0.2, 0.5, 0.8]
      : [0.28, 0.72]) {
      const q = x0 + u * w,
        y1 = y0 + h;
      mb.use(INK, M.PLAIN)
        .box(q - 0.03, y1 + 0.2, 0, q + 0.03, y1 + 0.26, 0.55, 'xXyY')
        .box(q - 0.16, y1 + 0.12, 0.55, q + 0.16, y1 + 0.28, 0.75, 'xXYzZ')
        .use(0xffe7bf, M.EMISSIVE, 90)
        .box(q - 0.13, y1 + 0.12, 0.58, q + 0.13, y1 + 0.12, 0.72, 'y');
    }
    mb.use(0x2f5fa8, M.EMISSIVE, 0, 255).box(x0 + 0.12, y0 + 0.12, 0.05, x0 + w - 0.12, y0 + h * 0.34, 0.05, 'Z');
    if (k) {
      mb.use(c, M.EMISSIVE, 0, 255);
      disc(mb, x - w * 0.24, y0 + h * 0.68, 0.05, h * 0.22, 18);
      mb.use(d, M.EMISSIVE, 0, 255);
      disc(mb, x - w * 0.24 + h * 0.07, y0 + h * 0.73, 0.075, h * 0.17, 16);
    } else
      for (let i = 0; i < 3; i++) {
        const u = x0 + w * (0.17 + i * 0.13);
        mb.use(i % 2 ? 0x5fa8dc : c, M.EMISSIVE, 0, 255).tri(
          [u - w * 0.05, y0 + h * 0.46, 0.05],
          [u + w * 0.06, y0 + h * 0.46, 0.05],
          [u + w * 0.01, y0 + h * 0.9, 0.05],
        );
      }
    if (canWrite(t)) {
      letters(mb, t, x, y0 + h * 0.22, w * 0.11, 0.08);
    }
  });
}

// ------------------------------------------------------------------------------------------------ terraces and things of the quay
/** Cafe tables, at most nine or so, the rest of a large area stays empty. */
function seats(mb, x0, z0, x1, z1, y, o, q, lod = 0) {
  const nz = Math.max(1, Math.min(4, Math.floor((z1 - z0) / 1.9))),
    w = Math.min(x1 - x0, Math.max(2, Math.floor(9 / nz)) * 2.1),
    d = Math.min(z1 - z0, nz * 2.3),
    a = x0 + (x1 - x0 - w) * q.next();
  cafeTables(mb, a, z0, a + w, z0 + d, y, o, q, lod);
}
/** String lights between two points at height h on thin posts, bulbs glow. */
function strings(S, a, c, h, { posts = true, y = 0 } = {}) {
  const { mb, lod } = S;
  if (lod) return;
  const L = Math.hypot(c[0] - a[0], c[1] - a[1]),
    n = clamp(Math.round(L / 1.25), 3, 14),
    P = Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n;
      return [lerp(a[0], c[0], t), y + h - 1.6 * t * (1 - t) * Math.min(1.1, L * 0.09) * 2, lerp(a[1], c[1], t)];
    });
  mb.use(INK, M.PLAIN).tube(P, 0.011, 3);
  mb.use(0xffe6a8, M.EMISSIVE, 160);
  for (let i = 1; i < n; i++) mb.cyl(P[i][0], P[i][1] - 0.13, P[i][2], 0.06, 0.13, 4, { cap: false, capBottom: true });
  if (posts) for (const p of [a, c]) S.mast(p[0], p[1], h + 0.1, y);
}
Lot.prototype.mast = function (x, z, h, y = 0) {
  if (this.lod) return;
  const k = `${x.toFixed(2)} ${z.toFixed(2)}`;
  if ((this.masts ||= new Set()).has(k)) return;
  this.masts.add(k);
  this.mb.use(INK, M.PLAIN).cyl(x, y, z, 0.045, h, 6, { r1: 0.035 });
};
/** Deck in front of a building in all free parts of R: boards, tables, planters, railing towards the street, string lights. */
function terrace(
  S,
  R,
  {
    y = 0.15,
    hex,
    rail = false,
    tables = true,
    lights = false,
    umbrella = true,
    plants = true,
    bench = false,
    min = 2.2,
    thex,
  } = {},
) {
  const { mb, lod, r } = S,
    c = hex ?? r.pick(WOOD),
    D = dz(R);
  if (D < 1.5) return [];
  const L = S.gaps({ ...R, x0: Math.max(R.x0, -S.X + 0.5), x1: Math.min(R.x1, S.X - 0.5) }, min);
  for (const g of L) {
    S.claim(g.x0, g.z0, g.x1, g.z1);
    const s = r.uint(),
      q = new Rng(s);
    if (lod > 1) continue;
    if (y > 0.02) mb.use(c, M.WOOD).box(g.x0, 0, g.z0, g.x1, y, g.z1, 'xXYzZ');
    const pl = plants && D > 2.2 && q.chance(0.8),
      e = pl ? 0.75 : 0.15,
      zf = g.z1 - (rail ? 0.31 : 0.1);
    if (tables)
      seats(
        mb,
        g.x0 + e,
        g.z0 + 0.25,
        g.x1 - (wx(g) > 4 ? e : 0.15),
        zf,
        y,
        { umbrella, hex: thex },
        new Rng(s ^ 0x5bd1),
        lod,
      );
    if (lod) continue;
    if (pl)
      for (const x of wx(g) > 4 ? [g.x0 + 0.4, g.x1 - 0.4] : [g.x0 + 0.4])
        for (const z of D > 5 ? [g.z0 + 1.2, g.z1 - 0.62 - (rail ? 0.32 : 0)] : [g.z1 - 0.62 - (rail ? 0.32 : 0)]) {
          if (q.chance(0.5)) planterPot(mb, x, y, z, 0.24, q);
          else {
            mb.use(q.pick([0xa87650, 0x7f93a8, 0xe6dfd2]), M.PLAIN).cbox(x, y, z, 0.5, 0.5, 0.9);
            mb.use(q.pick([0x6fb45c, 0x8cc66e, 0x5ba35a]), M.LEAVES).cbox(x, y + 0.5, z, 0.42, q.f(0.35, 0.8), 0.8);
          }
        }
    if (rail)
      railing(
        mb,
        [
          [g.x0 + 0.08, zf + 0.1],
          [g.x1 - 0.08, zf + 0.1],
        ],
        y,
        { kind: rail, h: 1, hex: q.pick([STEEL, 0xf2f2ee, INK]) },
      );
    if (bench)
      for (let i = 0, n = Math.max(1, Math.floor(wx(g) / 3.2)); i < n; i++)
        picnic(mb, lerp(g.x0, g.x1, (i + 0.5) / n), y, (g.z0 + g.z1) / 2, q.f(-0.12, 0.12));
    if (lights && wx(g) > 3) {
      const ze = g.z1 - (rail ? 0.3 : 0.12),
        zs = D > 3.4 && wx(g) < 22 ? [g.z0 + 0.5, ze] : [ze];
      for (const z of zs) strings(S, [g.x0 + 0.1, z], [g.x1 - 0.1, z], 3, { y });
      if (zs.length > 1) strings(S, [g.x0 + 0.1, zs[0]], [g.x1 - 0.1, zs[1]], 3, { y });
    }
  }
  return L;
}
/** Beer garden table with two benches, 1.9 x 1.6 m. */
function picnic(mb, x, y, z, yaw = 0, hex = 0xc79a6c) {
  at(mb, x, y, z, yaw, () => {
    mb.use(hex, M.WOOD).cbox(0, 0.7, 0, 1.9, 0.06, 0.72, 'xXyYzZ');
    for (const e of [-1, 1]) {
      mb.cbox(0, 0.42, e * 0.66, 1.9, 0.05, 0.26, 'xXyYzZ');
      mb.cbox(e * 0.65, 0, 0, 0.07, 0.42, 1.5, 'xXzZ');
      mb.cbox(e * 0.65, 0.42, 0, 0.069, 0.28, 0.5, 'xXzZ');
    }
  });
}
/** Closed hull lying at y (keel down), length L along x, beam W, height H; up: keel up. */
function hull(mb, x, y, z, L, W, H, hex, { up = false, yaw = 0, deck = 0xf2e4d0, seg = 6 } = {}) {
  at(mb, x, y, z, yaw, () => {
    const S = Array.from({ length: seg + 1 }, (_, i) => {
        const t = (i / seg) * 2 - 1,
          k = Math.sqrt(Math.max(0, 1 - Math.abs(t) ** 2.4));
        return [(t * L) / 2, (W / 2) * k, H * (0.22 * (1 - k))];
      }),
      n = up ? -1 : 1,
      Y = (h) => (up ? H - h : h),
      P = (i, j) => {
        const [a, w, l] = S[i];
        return j === 0
          ? [a, Y(H), w]
          : j === 1
            ? [a, Y(l + (H - l) * 0.35), w * 0.8]
            : j === 2
              ? [a, Y(l), 0]
              : j === 3
                ? [a, Y(l + (H - l) * 0.35), -w * 0.8]
                : [a, Y(H), -w];
      },
      q = (a, b, c, d) => (n > 0 ? mb.quad(a, b, c, d) : mb.quad(d, c, b, a));
    for (let i = 0; i < seg; i++) {
      mb.use(hex, M.PLAIN);
      for (let j = 0; j < 4; j++) q(P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), P(i, j));
      mb.use(deck, M.PLAIN);
      q(P(i, 0), P(i + 1, 0), P(i + 1, 4), P(i, 4));
    }
  });
}
/** Boat on two trestles; kind 'dinghy' | 'shell' (rowing boat, long and narrow) | 'over' (keel up). Length L along x before turning. */
function boatOn(mb, x, z, L, yaw, q, kind = 'dinghy') {
  const c = q.pick(SEA),
    W = kind === 'shell' ? 0.6 : clamp(L * 0.34, 1, 2),
    H = kind === 'shell' ? 0.3 : 0.6,
    y = kind === 'over' ? 0.42 : 0.5;
  at(mb, x, 0, z, yaw, () => {
    mb.use(0xb98a5e, M.WOOD);
    for (const e of [-0.27, 0.27]) {
      mb.cbox(e * L, y - 0.1, 0, 0.09, 0.09, W * 0.9, 'xXyYzZ');
      for (const s of [-1, 1]) mb.cbox(e * L, 0, s * W * 0.36, 0.08, y - 0.1, 0.08, 'xXzZ');
    }
    hull(mb, 0, y, 0, L, W, H, c, {
      up: kind === 'over',
      deck: kind === 'shell' ? 0xf2e4d0 : mixHex(c, 0xffffff, 0.6),
    });
    if (kind === 'dinghy') {
      mb.use(0xb98a5e, M.WOOD);
      for (const e of [-0.2, 0.12]) mb.cbox(e * L, y + H + 0.02, 0, 0.22, 0.04, W * 0.8, 'xXYzZ');
    }
  });
}
/** Small things of a harbour, footprint 1.1 x 0.9. */
const QUAY = ['buoys', 'crates', 'rope', 'bollard', 'pots', 'barrels', 'ring', 'crates'];
function quay(S, x, z, k = S.q.pick(QUAY)) {
  const { mb, lod, q } = S;
  if (lod) return;
  if (k === 'buoys') {
    const c = q.pick([0xef8a4a, 0xf2c33c, 0xe5522f]);
    for (const [a, e, y, t] of [
      [-0.26, 0.1, 0, 0.24],
      [0.24, 0.14, 0, 0.21],
      [0, -0.2, 0, 0.23],
      [0, 0.06, 0.32, 0.2],
    ]) {
      mb.use(c, M.PLAIN).sphere(x + a, y + t, z + e, t, 7, 5);
    }
  } else if (k === 'crates') {
    const c = q.pick([
        [0x4f8fc4, 0x6fa8d8],
        [0xf2c33c, 0xf2d95c],
        [0xe58a6a, 0xe5a080],
      ]),
      n = q.i(2, 5);
    for (let i = 0; i < n; i++)
      mb.use(c[i % 2], M.PLAIN).cbox(
        x - 0.24,
        i * 0.26,
        z,
        0.52 + (i % 2) * 0.05,
        0.26,
        0.72 + (i % 2) * 0.05,
        i === n - 1 ? 'xXzZY' : 'xXzZ',
      );
    mb.use(c[1], M.PLAIN).cbox(x + 0.32, 0, z + 0.06, 0.42, 0.26, 0.6);
  } else if (k === 'rope') {
    mb.use(0xd3ae82, M.PLAIN);
    for (let i = 0; i < 3; i++) mb.cyl(x, i * 0.1, z, 0.38 - i * 0.05, 0.1, 9);
  } else if (k === 'bollard') {
    mb.use(0x5b6884, M.PLAIN).cyl(x, 0, z, 0.2, 0.42, 8, { cap: false });
    mb.cyl(x, 0.42, z, 0.3, 0.16, 8, { r1: 0.24, capBottom: true });
  } else if (k === 'pots')
    for (let i = 0; i < 5; i++)
      mb.use(0xb9795a, M.PLAIN).cyl(x - 0.32 + (i % 3) * 0.32, 0, z - 0.18 + Math.floor(i / 3) * 0.36, 0.1, 0.36, 7, {
        r1: 0.14,
      });
  else if (k === 'barrels')
    for (const a of [-0.3, 0.3]) {
      mb.use(0xa87650, M.WOOD).cyl(x + a, 0, z, 0.22, 0.4, 8, { r1: 0.27, cap: false });
      mb.cyl(x + a, 0.4, z, 0.27, 0.4, 8, { r1: 0.22 });
    }
  else {
    mb.use(0xf4f4f0, M.PLAIN).cbox(x, 0, z, 0.1, 1.5, 0.1);
    mb.cbox(x, 0.7, z + 0.07, 0.76, 0.76, 0.04, 'xXyYzZ');
    mb.use(0xe5522f, M.PLAIN);
    disc(mb, x, 1.08, z + 0.115, 0.32, 10);
    mb.use(0xf4f4f0, M.PLAIN);
    disc(mb, x, 1.08, z + 0.14, 0.17, 10);
  }
}
/** Bollards, crates, bicycles, people and trees wherever R has room. */
function litter(S, R, n, { people = 1, kinds, bikes = 0 } = {}) {
  const { mb, r } = S;
  for (let i = 0; i < bikes; i++)
    S.some(
      R,
      1,
      1.2,
      1.9,
      (x, z) => {
        for (const e of [-0.28, 0.28]) prop(mb, 'bicycle_parked', x + e, 0, z, 0);
      },
      r,
    );
  S.some(R, n, 1.15, 0.95, (x, z) => quay(S, x, z, kinds && S.q.pick(kinds)));
  for (let i = 0; i < people; i++) {
    const id = r.pick(PEOPLE),
      a = r.f(0, TAU);
    S.some(R, 1, 0.7, 0.7, (x, z) => prop(mb, id, x, 0, z, a), r);
  }
}
/** Garden tree that keeps its crown on the lot: the crown reaches 0.42 h from the trunk. */
const treeH = (S, x, z) => Math.max(1.8, (Math.min(S.X - Math.abs(x), S.Z - Math.abs(z)) + 0.3) / 0.44),
  tree = (S, x, y, z, h, o, r, lod) => yardTree(S.mb, x, y, z, Math.min(h, treeH(S, x, z)), o, r, lod);
/** Planted beds or single trees in the free parts of the strip R. */
function green(S, R, { trees = 0.5, kind = 'round', hedge = false, h = [2.6, 4.2] } = {}) {
  R = { ...R, x0: Math.max(R.x0, -S.X + 0.5), x1: Math.min(R.x1, S.X - 0.5), z1: Math.min(R.z1, S.Z - 0.65) };
  if (R.z1 - R.z0 < 0.6) return;
  for (const g of S.gaps(R, 1.4)) {
    S.claim(g.x0, g.z0, g.x1, g.z1);
    const m = Math.min(
        S.Z - Math.abs((g.z0 + g.z1) / 2) - dz(g) * 0.1,
        ...(dz(g) > wx(g) ? [S.X - Math.abs((g.x0 + g.x1) / 2) - wx(g) * 0.1] : []),
      ),
      top = Math.max(1.8, (m + 0.3) / 0.44);
    plantBed(
      S.mb,
      g.x0,
      g.z0,
      g.x1,
      g.z1,
      0,
      { trees: Math.round((wx(g) / 5) * trees), kind, hedge, h: h.map((v) => Math.min(v, top)) },
      S.r,
      S.lod,
    );
  }
}
/** Solid of revolution, profile [[r, y], ...] from below. */
function lathe(mb, x, y, z, P, seg = 10) {
  for (let i = 0; i < P.length - 1; i++)
    if (P[i + 1][1] > P[i][1] + 1e-4)
      mb.cyl(x, y + P[i][1], z, P[i][0], P[i + 1][1] - P[i][1], seg, { r1: P[i + 1][0], cap: i === P.length - 2 });
}
/** Bins, condensers and gas bottles in the yard behind q. */
function service(S, q, n = 3) {
  const { mb, lod, r } = S,
    R = { x0: q.x0, x1: q.x1, z0: -S.Z + 0.4, z1: q.z0 - 0.35 };
  if (dz(R) < 0.8) return;
  for (let i = 0; i < n; i++) {
    const k = r.i(0, 3);
    if (k === 0)
      S.some(
        R,
        1,
        2.2,
        1.6,
        (x, z) => {
          if (!lod) trashCorner(mb, x - 1.05, z - 0.75, 2.1, 1.5, 0, { h: 1.03 }, S.q);
        },
        r,
      );
    else if (k === 1) S.some(R, 1, 2.3, 0.85, (x, z) => hvacRow(mb, x, z, 0, { n: 2 }, lod), r);
    else if (k === 2)
      S.some(R, 1, 1.3, 0.7, (x, z) => acUnit(mb, x, 0, z - 0.2, { foot: true, w: 0.9, h: 0.9 }, lod), r);
    else S.some(R, 1, 1.15, 0.95, (x, z) => quay(S, x, z, 'crates'), r);
  }
}
/** Room behind an open front (x0..x1 at the plane of face f, d deep). inside(mb, y) draws in the wall frame, back wall at z = -d. lod 1 and 2: pattern pat. The wall of the volume must be missing there. */
function bay(
  S,
  f,
  x0,
  x1,
  h,
  d,
  { wall = 0xe9dcc4, floor = 0xcfd4d6, pat = M.STORE_GLASS, frame = 0x8f6a4a, lit = h > 5.5 ? 5 : 14, inside } = {},
) {
  f.claim(x0 - 0.12, x1 + 0.12, 0, h + 0.15);
  f.run((mb, lod) => {
    if (lod) {
      mb.facade(x0, 0, x1, 0, lod > 1 ? -S.b.drop : 0, h, pat, 4, h, 0xe3e6e2);
      return;
    }
    const y = 0.06;
    mb.use(floor, M.CONCRETE).box(x0, 0, -d, x1, y, 0, 'YZ');
    mb.use(wall, M.EMISSIVE, lit);
    hollow(mb, x0, y, -d, x1, h, 0, 'xXz');
    mb.use(mixHex(wall, 0x8b99a8, 0.25), M.PLAIN);
    hollow(mb, x0, y, -d, x1, h, 0, 'Y');
    mb.use(0xfff2d8, M.EMISSIVE, 130).box(
      mid({ x0, x1 }) - 0.6,
      h - 0.03,
      -d * 0.5 - 0.08,
      mid({ x0, x1 }) + 0.6,
      h - 0.03,
      -d * 0.5 + 0.08,
      'y',
    );
    if (frame) {
      mb.use(frame, M.WOOD);
      for (const [a, e] of [
        [x0 - 0.12, x0 + 0.03],
        [x1 - 0.03, x1 + 0.12],
      ])
        mb.box(a, 0, -0.05, e, h, 0.05, 'xXZ');
      mb.box(x0 - 0.12, h - 0.03, -0.05, x1 + 0.12, h + 0.14, 0.065, 'xXyYZ');
    }
    inside?.(mb, y);
  });
}
/** Wall of face f in material mat with one opening [x0, x1, h] from the floor (goes with bay(); lod 0 only, the volume has no front wall there). */
function pierced(f, x0, x1, h, hex, mat) {
  f.run((mb, lod) => {
    mb.use(hex, mat);
    const Z = (a, c, e, g) => {
      if (e - a > 0.02 && g - c > 0.02) mb.box(a, c, 0, e, g, 0, 'Z');
    };
    const y = lod > 1 ? -f.S.b.drop : f.y0;
    Z(0, y, x0, f.y1);
    Z(x1, y, f.L, f.y1);
    Z(x0, h, x1, f.y1);
  });
}
/** Far record from the volumes of a plan. */
const farOf = (P) => ({
  color: P.hex,
  roof: P.roof,
  fac: P.fac ?? FAR.PLAIN,
  boxes: P.vols
    .map((v) => [
      mid(v),
      (v.z0 + v.z1) / 2,
      wx(v),
      dz(v),
      v.y0 > 0.5 && !v.on && !v.hang ? 0 : v.y0,
      v.y1 + (v.top ? (v.top.rise ?? 1) * 0.55 : 0),
    ])
    .sort((a, b) => b[2] * b[3] * (b[5] - b[4]) - a[2] * a[3] * (a[5] - a[4]))
    .slice(0, 3),
});
/** One archetype: plan(b, rng) and draw(S, P, mb, lod). */
const make = (o, plan, draw) => ({
  int: [0, 1],
  ...o,
  build(b, mb, lod, rng) {
    mb.setSeed(b.seed);
    const P = plan(b, rng),
      S = new Lot(b, mb, lod, rng, P);
    draw(S, P, mb, lod);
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
    { density: 0.4, house: false, home: false, solar: S.r.chance(0.3), hex: v.hex, ...o },
    S.lod,
  );
const front = (S, z) => ({
  x0: -S.X + 0.3,
  x1: S.X - 0.3,
  z0: z + 0.12,
  z1: S.Z - Math.max(0.15, S.sd ? S.sd * 0.02 + 0.15 : 0),
});

// ------------------------------------------------------------------------------------------------ 1 brick warehouse with cafes and galleries
/** Glass panels lying on both slopes of a pitched roof (axis = ridge). */
function roofLights(S, v, n, w = 1, l = 1.6) {
  if (S.lod || n < 1) return;
  const { axis = 'x', rise } = v.top,
    X = axis === 'x',
    A = X ? wx(v) : dz(v),
    B = (X ? dz(v) : wx(v)) / 2,
    k = Math.atan2(rise, B),
    sl = Math.hypot(rise, B);
  if (sl < l + 1.4) return;
  for (const s of [0, Math.PI])
    at(S.mb, mid(v), v.y1 + 0.16, (v.z0 + v.z1) / 2, (X ? 0 : HALF) + s, () => {
      S.mb
        .push()
        .translate(0, 0, B)
        .rotateX(-(HALF - k));
      for (let i = 0; i < n; i++) {
        const x = -A / 2 + (A * (i + 0.5)) / n;
        S.mb.use(INK, M.PLAIN).box(x - w / 2, sl * 0.36, 0, x + w / 2, sl * 0.36 + l, 0.1, 'xXyY');
        sash(S.mb, x - w / 2, sl * 0.36, x + w / 2, sl * 0.36 + l, 0.1, {
          t: 0.07,
          rec: 0.04,
          ny: 2,
          hex: INK,
          glass: 0xc9e4f4,
        });
      }
      S.mb.pop();
    });
}
/** Turning ventilators or a lantern on the ridge. */
function ridgeThings(S, v, kind) {
  const { mb, lod } = S,
    { axis = 'x', rise } = v.top,
    X = axis === 'x',
    A = X ? wx(v) : dz(v),
    y = v.y1 + rise;
  if (lod > 1 || kind === 'none' || A < 7) return;
  at(mb, mid(v), 0, (v.z0 + v.z1) / 2, X ? 0 : HALF, () => {
    if (kind === 'vents') {
      if (lod) return;
      for (let i = 0, n = clamp(Math.round(A / 6), 1, 5); i < n; i++)
        lathe(
          mb,
          -A / 2 + (A * (i + 0.5)) / n,
          y - 0.1,
          0,
          [
            [0.28, 0],
            [0.28, 0.7],
            [0.42, 0.8],
            [0.42, 1.15],
            [0.05, 1.4],
          ],
          8,
        );
    } else {
      const l = A * 0.6,
        h = 1.1;
      mb.use(lod ? 0x9fb4c4 : 0x8b99a8, M.PLAIN);
      if (lod) mb.box(-l / 2, y - 0.4, -0.8, l / 2, y + h, 0.8, 'xXzZ');
      else {
        mb.box(-l / 2, y - 0.5, -0.8, l / 2, y + h, 0.8, 'xXzZ');
        for (const s of [0, Math.PI])
          at(mb, 0, 0, 0, s, () => {
            const n = Math.max(2, Math.round(l / 1.6));
            for (let i = 0; i < n; i++)
              sash(mb, -l / 2 + (l * i) / n + 0.05, y + 0.25, -l / 2 + (l * (i + 1)) / n - 0.05, y + h - 0.1, 0.84, {
                t: 0.05,
                rec: 0.03,
                hex: INK,
              });
          });
      }
      mb.use(mixHex(v.top.hex, 0x3a4660, 0.12), M.ROOF_METAL).gable(-l / 2, -0.8, l / 2, 0.8, y + h, 0.5, {
        axis: 'x',
        over: lod ? 0 : 0.2,
        th: 0.08,
        gableHex: 0x8b99a8,
        gableMat: M.PLAIN,
      });
    }
  });
}
const hoist = (f, x, y, l = 1.3) =>
  f.run((mb, lod) => {
    if (lod || l > f.room) return;
    mb.use(INK, M.PLAIN).box(x - 0.09, y, 0, x + 0.09, y + 0.24, l, 'xXyYZ');
    mb.cyl(x, y - 0.3, l - 0.25, 0.13, 0.3, 7, { capBottom: true });
    mb.box(x - 0.012, y - 1.1, l - 0.262, x + 0.012, y - 0.3, l - 0.238, 'xXzZ');
    mb.box(x - 0.08, y - 1.3, l - 0.3, x + 0.08, y - 1.1, l - 0.2, 'xXyYzZ');
  });

const brick = make(
  {
    id: 'wf_brick',
    zh: '红砖仓库改造的咖啡馆与画廊',
    zones: { WATERFRONT: 1.2, RESORT: 0.3, PORT: 0.3 },
    w: [12, 62],
    d: [14, 54],
    floors: [1, 4],
    floorH: 3.9,
  },
  (b, r) => {
    const hex = vary(r, r.pick(BRICK), 0.04),
      roof = vary(r, r.pick([...SLATE, 0xb5614c, 0x8c5f4e]), 0.04),
      q = seat(b, r, { side: [0.85, 2.6], front: [2.4, 7], back: [1, 3] }),
      along = dz(q) < 22 && wx(q) > 14 && r.chance(0.6),
      fh = 3.9,
      H = b.floors * fh + 0.45,
      L = along ? dz(q) : wx(q),
      n = clamp(Math.round(L / r.f(9.2, 13)), 1, 7),
      kr = r.f(0.42, 0.62),
      low = b.floors > 1 && n > 1 && r.chance(0.5) ? r.i(0, n - 1) : -1,
      court = !along && n > 2 && r.chance(0.45) ? r.i(1, n - 2) : -1,
      cope = r.chance(0.65),
      pat = r.pick([M.WIN_ARCH, M.WIN_ARCH, M.WIN_INDUSTRIAL]);
    const parts = along
        ? split({ x0: q.z0, x1: q.z1, z0: 0, z1: 0 }, n, r).map((s) => ({ ...q, z0: s.x0, z1: s.x1 }))
        : split(q, n, r, 0.12),
      rise = ((along ? dz(parts[0]) : Math.min(...parts.map(wx))) / 2) * kr;
    const vols = parts.map((p, i) =>
      V({ ...p, z1: i === court ? lerp(p.z0, p.z1, 0.55) : p.z1 }, 0, i === low ? H - fh : H, {
        hex,
        roof,
        mats: M.BRICK,
        far: pat,
        bay: 3.4,
        floorH: fh,
        top: cope
          ? { k: 'coped', rise, axis: along ? 'x' : 'z', hex: roof, cope: 0xe6e2d8 }
          : {
              k: 'gable',
              rise,
              axis: along ? 'x' : 'z',
              hex: roof,
              over: n > 1 ? 0 : 0.3,
              gable: hex,
              gableMat: M.BRICK,
              ridge: n === 1,
            },
      }),
    );
    return {
      hex,
      roof,
      fac: FAR.PUNCHED,
      vols,
      q,
      along,
      court,
      arch: pat === M.WIN_ARCH,
      trim: r.pick([undefined, 0xe6e2d8, mixHex(hex, 0x3a4660, 0.25)]),
      frame: r.pick([INK, 0x3f7f6f, 0xf4f1ea, 0x6f4f45]),
      ridge: r.pick(['none', 'vents', 'lantern', 'none']),
      door: r.pick([0x3f7f8f, 0x8f6a4a, 0x3f7f6f, 0xb5614c]),
    };
  },
  (S, P, mb, lod) => {
    const { r, b } = S,
      fh = 3.9,
      o = { kind: P.arch ? 'arch' : 'grid', hex: P.frame, trim: P.trim, nx: 2, ny: 2 },
      slot = r.pick([...SIGN.cafe, ...SIGN.art, ...SIGN.dine, 23]),
      no = r.pick('一二三五七八九'),
      mainV = P.along ? P.vols[P.vols.length - 1] : P.vols[Math.floor(P.vols.length / 2)],
      cn = r.f(1.6, 2.2),
      canopy = r.chance(0.5);
    for (const v of P.vols) {
      const f = S.face(v, 'f'),
        L = f.L,
        nb = Math.max(2, Math.round(L / 3.6)),
        wide = v === mainV,
        fl = Math.round((v.y1 - 0.45) / fh),
        dx = P.along ? L * r.pick([0.5, 0.3, 0.7]) : L / 2;
      if (!P.along || v === mainV) {
        S.steps(v.x0 + dx, 2.2, S.Z - v.z1);
        f.entry(dx, 2, 2.35, { hex: P.frame, canopy: canopy ? cn : 0, canopyHex: P.frame });
        if (wide)
          f.board(dx, 3.1, Math.min(L * 0.5, 4), Math.min(L * 0.5, 4) / 4, slot, {
            lamps: true,
            hex: r.pick([0xf4f1ea, 0x55657e]),
          });
      }
      if (canopy)
        f.put(
          dx > L / 2 ? dx / 2 - 0.6 : (dx + 1.6 + L) / 2,
          2.98,
          Math.max(1, (dx > L / 2 ? dx : L - dx) - 2.4),
          0.2,
          1.4,
          (m, l) => {
            const w = Math.max(1, (dx > L / 2 ? dx : L - dx) - 2.4),
              x = dx > L / 2 ? dx / 2 - 0.6 : (dx + 1.6 + L) / 2;
            awning(
              m,
              x - w / 2 + 0.05,
              x + w / 2 - 0.05,
              3.12,
              0,
              { kind: 'flat', depth: 1.35, hex: P.frame, rods: false },
              l,
            );
          },
        );
      if (!P.along || v === mainV)
        for (let i = 0; i < nb; i++)
          f.win((L * (i + 0.5)) / nb, 0.55, Math.min(2.1, L / nb - 0.9), 2.2, { ...o, nx: 3, ny: 2, sill: false });
      if (!P.along) {
        for (let i = 1; i < fl; i++) if (i < fl || fl > 1) f.gateDoor(L / 2, i * fh + 0.12, 1.5, 2.3, { hex: P.door });
        if (fl > 1) hoist(f, L / 2, v.y1 + 0.25, 1.4);
        f.run((m, l) => {
          if (!l && v.top.rise > 2)
            windowGeo(m, L / 2, v.y1 + v.top.rise * (fl > 1 ? 0.36 : 0.2), 0, 1.1, 1.1, {
              kind: 'round',
              hex: P.frame,
              trim: 0xe6e2d8,
            });
        });
      }
      f.text(`${no}号仓库`, L / 2, fl > 1 ? fh * 2 - 0.62 : 3.95, 0.5);
      if (!P.along || v === mainV) for (let i = 1; i < fl; i++) f.row(nb, i * fh + 0.75, 1.25, 1.9, o);
      if (S.lod === 0 && fl > 1)
        for (const x of [0.28, 0.72])
          f.put(L * x, fh + 0.05, 0.5, 0.5, 0.06, (m) => {
            m.use(INK, M.PLAIN);
            beam(m, [L * x - 0.2, fh + 0.1, 0.03], [L * x + 0.2, fh + 0.5, 0.03], 0.03, 0.07, false);
          });
      for (const s of 'lr') {
        const g = S.face(v, s);
        if (g.room > 0.25) {
          g.grid(fh, 4.9, 0.9, 1.5, 1.95, o, { a: 0.5, e: g.L - 0.5 });
          g.life(3, { doors: 0 });
        }
        g.bar(0.02, 0.55, 0xcfc9be, 0.06, M.STONE);
      }
      const k = S.face(v, 'b');
      if (k.room > 0.2 && v.z0 < P.q.z0 + 0.1) {
        k.life(5);
        k.grid(fh, 4.9, 0.9, 1.4, 1.8, { ...o, trim: undefined });
      }
      f.bar(0.02, 0.45, 0xcfc9be, 0.06, M.STONE);
      if (!P.along || v === mainV) f.bar(v.y1 - 0.62, v.y1 - 0.4, 0xe6e2d8, 0.07);
      roofLights(S, v, r.pick([0, 2, 3, 4]));
      ridgeThings(S, v, P.ridge);
    }
    const R = front(
        S,
        P.vols.reduce((m, v) => Math.max(m, v.z1), -99),
      ),
      D = dz(R),
      kind = r.pick(['table', 'table', 'park', 'green']);
    if (P.court >= 0) {
      const v = P.vols[P.court];
      terrace(
        S,
        { x0: v.x0 + 0.2, x1: v.x1 - 0.2, z0: v.z1 + 1.6, z1: R.z0 - 0.3 },
        { y: 0, lights: true, hex: 0xc79a6c },
      );
    }
    if (D > 5.6 && kind !== 'table')
      green(S, { ...R, z0: R.z1 - 1.5 }, { trees: 0.8, kind: r.pick(['round', 'sakura']) });
    terrace(
      S,
      { ...R, z1: D > 5.6 ? Math.min(R.z1 - 1.7, R.z0 + 4) : R.z1 },
      { lights: r.chance(0.7), rail: D < 4 && r.chance(0.4) ? 'pipe' : false },
    );
    litter(S, R, 3, { bikes: 1, people: 2 });
    service(S, P.q);
    S.finish({ ground: r.pick(['setts', 'brick', 'setts', 'stone']) });
  },
);

// ------------------------------------------------------------------------------------------------ 2 loft offices in a frame of brick or concrete
const loft = make(
  {
    id: 'wf_loft',
    zh: '阁楼办公楼',
    zones: { WATERFRONT: 1.2, TECH: 0.15, PORT: 0.1 },
    w: [12, 60],
    d: [14, 60],
    floors: [3, 10],
    floorH: 3.6,
  },
  (b, r) => {
    const isB = r.chance(0.6),
      hex = vary(r, r.pick(isB ? BRICK : [0xd9d4cc, 0xe3e6e6, 0xcfd3d4, 0xe9d9c3]), 0.04),
      roof = vary(r, r.pick(ROOFS), 0.03),
      q = seat(b, r, { side: [0.8, 2.4], front: [1.6, 5], back: [1.2, 4], W: 58, D: 44 }),
      g = 4.4,
      fh = 3.6,
      H = g + (b.floors - 1) * fh,
      pat = r.pick([M.WIN_LOFT, M.WIN_LOFT, M.WIN_INDUSTRIAL]),
      mats = pat,
      vols = [],
      up = (p, y0, y1, o = {}) => {
        vols.push(V(p, y0, y1, { hex, roof, mats, bay: 3.6, floorH: fh, on: y0 > 0, ...o }));
      },
      base = (p, o) =>
        vols.push(
          V(p, 0, g, {
            hex: P0,
            roof,
            mats: isB ? M.BRICK : M.CONCRETE,
            far: { f: M.STORE_GLASS, b: M.WIN_INDUSTRIAL, l: M.WIN_INDUSTRIAL, r: M.WIN_INDUSTRIAL },
            bay: 3.6,
            floorH: g,
            ...o,
          }),
        ),
      P0 = isB ? mixHex(hex, 0x8b8f98, 0.25) : hex;
    const form = r.weighted(
        ['slab', 'L', 'step', 'twin'],
        [2, wx(q) > 20 && dz(q) > 20 ? 2 : 0, b.floors > 4 ? 1.6 : 0, wx(q) > 24 ? 1.8 : 0],
      ),
      s = r.chance(0.5) ? 1 : -1,
      pent = r.chance(0.55) && b.floors > 3 && wx(q) > 11;
    let topV = q,
      yT = H;
    if (form === 'slab') {
      base(q);
      up(q, g, H);
    } else if (form === 'step') {
      const y = g + Math.round((b.floors - 1) * r.f(0.45, 0.7)) * fh,
        t = cut(q, s > 0 ? wx(q) * r.f(0.15, 0.35) : 0, s < 0 ? wx(q) * r.f(0.15, 0.35) : 0, 0, r.pick([0, 2.4]));
      base(q);
      up(q, g, y);
      up(t, y, H);
      topV = t;
    } else if (form === 'L') {
      const w = wx(q) * r.f(0.36, 0.46),
        d = dz(q) * r.f(0.45, 0.6),
        a = { ...q, z1: q.z0 + d },
        c = s > 0 ? { ...q, x0: q.x1 - w, z0: a.z1 } : { ...q, x1: q.x0 + w, z0: a.z1 },
        h2 = g + Math.max(1, b.floors - 1 - r.i(0, Math.min(3, b.floors - 2))) * fh;
      base(a);
      base(c);
      up(a, g, H);
      up(c, g, h2);
      topV = a;
    } else {
      const m = lerp(q.x0, q.x1, r.f(0.4, 0.6)),
        t = r.f(2.6, 4),
        a = { ...q, x1: m - t / 2 },
        c = { ...q, x0: m + t / 2, z1: q.z1 - r.pick([0, 1.5, 3]) },
        l = { x0: m - t / 2, x1: m + t / 2, z0: q.z0 + 1.5, z1: q.z1 - 4.4 },
        h2 = g + Math.max(1, b.floors - 1 - r.i(1, 2)) * fh,
        hx2 = r.chance(0.5) ? hex : vary(r, r.pick(isB ? LIGHT : BRICK), 0.04);
      base(a);
      base(c, { hex: hx2 });
      up(a, g, H);
      up(c, g, h2, { hex: hx2 });
      vols.push(V(l, 0, h2 - fh * 0.5, { hex: 0xc9e4f4, roof, mats: M.CURTAIN_GRID, bay: 2, floorH: fh }));
      topV = a;
    }
    let pv;
    if (pent) {
      const i = clamp(wx(topV) * 0.12, 1.2, 3);
      pv = V(cut(topV, i, i, i, i * 1.3), yT, yT + 3.3, {
        hex: 0xc9e4f4,
        roof,
        mats: M.CURTAIN_GRID,
        bay: 2.4,
        floorH: 3.3,
        on: true,
        edge: { kind: 'plain', h: 0.25 },
      });
      if (wx(pv) > 5 && dz(pv) > 4) vols.push(pv);
      else pv = null;
    }
    return {
      hex,
      roof,
      fac: FAR.RIBBON,
      vols,
      q,
      g,
      fh,
      isB,
      form,
      topV,
      yT,
      pv,
      frame: r.pick([INK, 0x3f7f6f, 0x7f93a8, 0xe5836a]),
      tank: r.chance(0.5),
      fire: r.chance(0.6),
      pier: r.chance(0.7),
      sign: r.weighted(['roof', 'blade', 'none'], [1.4, 1, 1]),
    };
  },
  (S, P, mb, lod) => {
    const { r, b } = S,
      { g, fh, frame } = P,
      slot = r.pick(SIGN.office),
      acc = r.pick(ACC),
      G = P.vols.filter((v) => v.y0 === 0 && v.mats !== M.CURTAIN_GRID),
      main = G[0];
    G.forEach((v, i) => {
      const f = S.face(v, 'f'),
        L = f.L,
        n = Math.max(2, Math.round(L / 3.6)),
        k = r.i(0, n - 1),
        vis = L > 3;
      if (!vis) return;
      if (v.z1 > P.q.z0 + dz(P.q) * 0.5 || i === 0) {
        S.steps(v.x0 + (L * (k + 0.5)) / n, 2, S.Z - v.z1);
        f.entry((L * (k + 0.5)) / n, 2, 2.5, { hex: frame, canopy: 1.6, canopyHex: acc, over: 0.35 });
        f.board((L * (k + 0.5)) / n, 3.25, 2.6, 0.65, r.pick(SIGN.office));
      }
      f.piers(n, 0.5, 0.16, v.hex, P.isB ? M.BRICK : M.CONCRETE, 0.0);
      const shop = r.pick([...SIGN.cafe, ...SIGN.shop, ...SIGN.dine]);
      for (let j = 0; j < n; j++) {
        const a = (L * j) / n + 0.45,
          e = (L * (j + 1)) / n - 0.45;
        f.glass(a, e, j % 3 ? 0.35 : 0.02, 3.0, { hex: frame, n: 2 });
        if (j % 2 === (k + 1) % 2)
          f.board((a + e) / 2, 3.14, Math.min(2.6, e - a - 0.1), Math.min(2.6, e - a - 0.1) / 4, shop, {
            d: 0.16,
            hex: frame,
          });
      }
      for (const s of 'lr') {
        const w = S.face(v, s);
        if (w.room > 0.2) {
          w.life(4, { doors: 1 });
          w.row(Math.round(w.L / 3.6), 1.1, 2, 2.1, { kind: 'grid', hex: frame, sill: false }, 0.4, w.L - 0.4);
        }
      }
      const k2 = S.face(v, 'b');
      if (k2.room > 0.2) {
        if (k2.L > 9) k2.gateDoor(k2.L * 0.3, 0, 3, 3, { kind: 'roller', hex: 0xc3ccd2 });
        k2.life(5);
        k2.row(Math.round(k2.L / 3.6), 1.3, 1.8, 1.6, { kind: 'grid', hex: frame, sill: false });
      }
    });
    for (const v of P.vols)
      if (v.mats !== M.CURTAIN_GRID && v.y0 > 0) {
        const f = S.face(v, 'f'),
          n = Math.max(1, Math.round(f.L / 3.6));
        if (P.sign === 'blade' && v.y0 === g && f.L > 6) {
          f.claim(f.L - 0.75, f.L - 0.05, g, v.y1);
          f.run((m, l) =>
            bladeSigns(m, f.L - 0.42, g + 0.4, Math.min(v.y1 - 0.6, 15), 0.02, { group: 'office', w: 0.8 }, r, l),
          );
        }
        if (P.pier) f.piers(n, 0.42, 0.14, v.hex, P.isB ? M.BRICK : M.CONCRETE, v.y0, v.y1 - 0.05);
        f.bar(v.y1 - 0.3, v.y1 - 0.08, mixHex(v.hex, 0xffffff, 0.4), 0.2);
        for (const s of 'lr') {
          const w = S.face(v, s);
          if (P.fire && w.room > 1.35 && w.L > 7 && v.y1 - v.y0 > fh * 1.5) {
            P.fire = false;
            w.claim(1, 5.6, v.y0, v.y1);
            w.run((m, l) => fireEscape(m, 1.1, 0, v.y0 + fh, Math.round((v.y1 - v.y0) / fh) - 1, fh, { hex: INK }, l));
          }
        }
      }
    const t = P.topV,
      avoid = P.pv ? [P.pv] : [];
    if (P.tank && !P.pv && wx(t) > 8) {
      const x = t.x0 + 3,
        z = t.z0 + 3;
      avoid.push({ x0: x - 2, x1: x + 2, z0: z - 2, z1: z + 2 });
      waterTank(mb, x, z, P.yT, { kind: 'wood', w: 2.6, h: 2.8, legs: 2.4 }, lod);
    }
    if (P.sign === 'roof' && !P.pv) {
      const w = Math.min(wx(t) * 0.6, 8);
      avoid.push({ x0: t.x0, x1: t.x1, z0: t.z1 - 2.6, z1: t.z1 });
      roofSign(mb, mid(t), t.z1 - 1.4, P.yT, w, { group: 'office', slot, hex: 0xf4f1ea }, r, lod);
    }
    for (const v of P.vols)
      if (v !== P.pv && v.y1 >= P.yT - 0.01)
        roofClutter(
          mb,
          v.x0,
          v.z0,
          v.x1,
          v.z1,
          v.y1,
          r,
          { density: 0.6, hex: v.hex, avoid, garden: r.chance(0.3) },
          lod,
        );
    const R = front(S, P.q.z1);
    terrace(S, { ...R, z1: Math.min(R.z1, R.z0 + 3.2) }, { y: 0, min: 3, lights: r.chance(0.3) });
    if (P.form === 'L') {
      const c = P.vols[1],
        C = mid(c) > mid(P.q) ? { x0: P.q.x0, x1: c.x0 - 0.3 } : { x0: c.x1 + 0.3, x1: P.q.x1 };
      S.some(
        { ...C, z0: main.z1 + 2.5, z1: P.q.z1 },
        3,
        1.9,
        1.9,
        (x, z) => {
          plantBed(mb, x - 0.8, z - 0.8, x + 0.8, z + 0.8, 0, { trees: 0 }, r, lod ? 2 : 0);
          tree(S, x, 0.2, z, 4.5, {}, r, lod);
        },
        r,
      );
    }
    green(S, { ...R, z0: R.z1 - 1.1 }, { hedge: r.chance(0.4) });
    litter(S, R, 1, { bikes: 2, people: 2 });
    service(S, P.q);
    S.finish({ ground: r.pick(['paving', 'stone', 'setts']) });
  },
);

// ------------------------------------------------------------------------------------------------ 3 glass pavilion restaurant on a deck
const pavilion = make(
  {
    id: 'wf_pavilion',
    zh: '临水玻璃餐厅',
    zones: { WATERFRONT: 0.9, RESORT: 0.9 },
    w: [12, 60],
    d: [14, 56],
    floors: [1, 2],
    floorH: 4,
  },
  (b, r) => {
    const hex = vary(r, 0xf4f1ea, 0.02),
      roof = vary(r, r.pick([0xf4f1ea, 0xc3ccd2, 0x7f93a8, 0xa9c4d8, 0xc98468, 0x9dbfa2]), 0.03),
      q = seat(b, r, { side: [1.5, 5], front: [4, 12], back: [1.6, 5], W: 34, D: 22, k: 0.75 }),
      form = r.weighted(['slab', 'butterfly', 'fold', 'wave', 'shed', 'round'], [1, 1, 1, 1, 0.8, 1.2]),
      g = 3.9,
      H = b.floors * g,
      n = clamp(Math.round(wx(q) / 6), 2, 5),
      k = Math.min(1.8, wx(q) * 0.09);
    const prof = {
      slab: [
        [0, 0.02],
        [1, 0.02],
      ],
      butterfly: [
        [0, k * 1.2],
        [0.5 + r.f(-0.15, 0.15), 0.05],
        [1, k],
      ],
      fold: Array.from({ length: n * 2 + 1 }, (_, i) => [i / (n * 2), i % 2 ? k * 0.8 : 0.05]),
      wave: Array.from({ length: 13 }, (_, i) => [
        i / 12,
        k * 0.5 * (1 - Math.cos((i / 12) * Math.PI * (n > 3 ? 4 : 3))) + 0.05,
      ]),
      shed: [
        [0, r.chance(0.5) ? k * 1.6 : 0.05],
        [1, 0],
      ],
    }[form];
    if (form === 'shed') prof[1][1] = prof[0][1] > 0.1 ? 0.05 : k * 1.6;
    const gl = { hex, roof, mats: M.PLASTER, far: M.STORE_GLASS, bay: 3, floorH: g },
      core = r.pick([0xb98a5e, 0xc98468, 0x7f93a8, 0xe9d9c3]),
      s = r.chance(0.5) ? 1 : -1;
    let vols;
    const two = b.floors > 1,
      up = cut(q, s > 0 ? wx(q) * 0.38 : 0, s < 0 ? wx(q) * 0.38 : 0, 0, dz(q) * 0.2);
    if (form === 'round') {
      const R = Math.min(wx(q), dz(q)) / 2,
        cx = clamp(mid(q) + r.f(-3, 3), -b.w / 2 + R + 1.3, b.w / 2 - R - 1.3),
        c = { x0: cx - R, x1: cx + R, z0: q.z1 - 2 * R, z1: q.z1 };
      vols = [V(c, 0, H, { ...gl, mats: M.STORE_GLASS, own: true })];
      return { hex, roof, vols, q: c, form, g, R, cx, cz: q.z1 - R, core, fac: FAR.CURTAIN };
    }
    vols = two
      ? [
          V(q, 0, g, { ...gl, edge: { kind: 'rail', rail: 'glass', h: 1.1 }, on: true }),
          V(up, g, H, { ...gl, on: true, top: { k: 'fold', prof, over: [1.8, 1.2, 0.6], hex: roof } }),
        ]
      : [
          V(q, 0, g, {
            ...gl,
            top: { k: 'fold', prof, over: [2.2, Math.min(1.4, (b.w - wx(q)) / 2 - 0.3), 0.7], hex: roof },
          }),
        ];
    return { hex, roof, vols, q, form, g, up: two ? up : null, core, fac: FAR.CURTAIN };
  },
  (S, P, mb, lod) => {
    const { r, b } = S,
      { q, g } = P,
      fr = r.pick([INK, 0xf4f4f0, 0xb98a5e]),
      slot = r.pick(SIGN.dine),
      dk = r.pick(WOOD);
    if (P.form === 'round') {
      const { R, cx, cz } = P,
        n = lod ? 12 : 24,
        ring = (x, k = n) =>
          Array.from({ length: k }, (_, i) => {
            const a = ((i + 0.5) / k) * TAU;
            return [cx + Math.cos(a) * x, cz + Math.sin(a) * x];
          });
      S.steps(cx, 2.4, S.Z - P.q.z1);
      if (lod < 2)
        for (let i = 0; i < b.floors; i++) {
          const y = i * g,
            ov = i === b.floors - 1 ? 1.1 : 1.05;
          mb.setSeed(b.seed + i);
          mb.prism(ring(R), y + (i ? 0.3 : 0), y + g - 0.1, {
            top: false,
            sideMat: M.STORE_GLASS,
            sideHex: 0xeef1f0,
            bay: 9,
            floorH: g,
          });
          if (!lod) {
            mb.use(fr, M.PLAIN);
            for (const [x, z] of ring(R + 0.03))
              mb.cbox(x, y + (i ? 0.3 : 0.03), z, 0.09, g - (i ? 0.4 : 0.13), 0.09, 'xXzZ');
          }
          mb.use(P.roof, M.METAL_PANEL).prism(ring(R + ov, lod ? 12 : 32), y + g - 0.1, y + g + 0.28, {
            bottom: true,
            topMat: M.ROOF_FLAT,
          });
          if (!lod && i < b.floors - 1)
            railing(mb, ring(R + ov - 0.1, 24).reverse(), y + g + 0.28, { kind: 'glass', h: 1, closed: true });
        }
      if (lod < 2) {
        mb.use(P.core, M.WOOD).cyl(cx, b.floors * g + 0.28, cz, R * 0.42, 1.5, lod ? 10 : 20);
        if (!lod) mb.sign('h', slot, cx, b.floors * g + 1.05, cz + R * 0.42 + 0.06, Math.min(4, R * 0.7));
        if (!lod)
          for (let i = 0; i < 10; i++)
            mb.use(0xfff0cc, M.EMISSIVE, 120).box(
              cx + Math.cos((i * TAU) / 10) * (R + 0.55) - 0.12,
              g - 0.13,
              cz + Math.sin((i * TAU) / 10) * (R + 0.55) - 0.12,
              cx + Math.cos((i * TAU) / 10) * (R + 0.55) + 0.12,
              g - 0.13,
              cz + Math.sin((i * TAU) / 10) * (R + 0.55) + 0.12,
              'y',
            );
      }
      S.claim(cx - R - 0.4, cz - R - 0.4, cx + R + 0.4, cz + R + 0.4);
    } else
      for (const v of P.vols) {
        const f = S.face(v, 'f'),
          L = f.L,
          dx = L * r.pick([0.3, 0.5, 0.7]),
          y = v.y0;
        if (!y) {
          S.steps(v.x0 + dx, 2.4, S.Z - v.z1);
          f.entry(dx, 2, 2.5, { hex: fr });
        }
        const sB = y ? 0.02 : 2.85;
        if (!y || P.vols.length === 1) f.board(dx, sB, 2.8, 0.7, slot, { hex: fr });
        const c0 = r.chance(0.5) ? 0.1 : L - 3.1;
        f.put(c0 + 1.5, y, 3, g - 0.5, 0.17, (m, l) => {
          if (l < 2) m.use(P.core, M.WOOD).box(c0 + 0.05, y, 0, c0 + 2.95, v.y1 - 0.55, 0.16, l ? 'xXZ' : 'xXYZ');
        });
        const seg = (F, a, e) => {
          const n = Math.max(1, Math.round((e - a) / 2));
          for (let i = 0; i < n; i++)
            F.glass(lerp(a, e, i / n) + 0.01, lerp(a, e, (i + 1) / n) - 0.01, y + 0.06, v.y1 - 0.16, {
              n: 1,
              ny: 1,
              hex: fr,
            });
        };
        for (const F of [f, S.face(v, 'l'), S.face(v, 'r')]) if (F.room > 0.12) seg(F, 0.08, F.L - 0.08);
        const k = S.face(v, 'b');
        if (k.room > 0.2) {
          k.life(5, { win: 2 });
        }
      }
    const R = front(S, q.z1 + (P.form === 'round' ? 0.2 : 0)),
      side = r.pick(['wood', 'gravel', 'grass']),
      D = dz(R),
      t = Math.min(D, r.f(5, 9));
    terrace(
      S,
      { ...R, z1: R.z0 + t - 0.1 },
      { hex: dk, rail: D - t < 1.4 ? r.pick(['glass', 'pipe', 'wood']) : false, lights: true, thex: 0xf6f3ea },
    );
    if (P.up) {
      const u = P.up,
        z = {
          x0: u.x0 > q.x0 + 1 ? q.x0 + 0.5 : u.x1 + 1.3,
          x1: u.x0 > q.x0 + 1 ? u.x0 - 1.3 : q.x1 - 0.5,
          z0: q.z0 + 1,
          z1: q.z1 - 0.6,
        };
      if (!lod && wx(z) > 2) seats(mb, z.x0, z.z0, z.x1, z.z1, g, { hex: 0xf6f3ea }, r);
    }
    if (!lod && P.form !== 'round' && D > 3)
      for (const e of [-1, 1]) {
        const x = e * (S.X - 0.8);
        S.put(x, R.z1 - 0.9, 0.9, 0.9, () => {
          mb.use(INK, M.PLAIN).cyl(x, 0, R.z1 - 0.9, 0.12, 0.8, 6);
          mb.use(0xffc060, M.EMISSIVE, 150).cyl(x, 0.8, R.z1 - 0.9, 0.16, 0.4, 6, { r1: 0.02 });
        });
      }
    if (D - t > 1.2) green(S, { ...R, z0: R.z0 + t + 0.2 }, { trees: 0.7, kind: r.pick(['round', 'pine', 'sakura']) });
    green(S, { x0: -S.X + 0.75, x1: S.X - 0.75, z0: -S.Z + 0.75, z1: q.z0 - 0.6 }, { hedge: true });
    litter(S, R, 2, { people: 2, kinds: ['bollard', 'ring', 'barrels'] });
    for (const e of [-1, 1]) {
      const A = e < 0 ? { x0: -S.X + 0.6, x1: q.x0 - 0.9 } : { x0: q.x1 + 0.9, x1: S.X - 0.6 };
      if (wx(A) > 1.6)
        S.some(
          { ...A, z0: -S.Z + 1, z1: q.z1 },
          3,
          1.5,
          1.5,
          (x, z) => tree(S, x, 0, z, r.f(3, 4.6), { kind: 'round' }, r, lod),
          r,
        );
    }
    S.finish({ ground: side === 'wood' ? 'stone' : side, fence: r.chance(0.4) && b.w > 18 ? 'hedge' : false, h: 0.9 });
  },
);

// ------------------------------------------------------------------------------------------------ 4 boat house: timber sheds side by side, boats in the yard
const boathouse = make(
  {
    id: 'wf_boathouse',
    zh: '木造艇库',
    zones: { WATERFRONT: 0.9, RESORT: 0.35, PORT: 0.15 },
    w: [12, 48],
    d: [14, 46],
    floors: [1, 3],
    floorH: 3.7,
  },
  (b, r) => {
    const q = seat(b, r, { side: [0.7, 1.6], front: [4, 9], back: [0.9, 2.4], W: 46, D: 26, k: 0.95 }),
      n = clamp(Math.round(wx(q) / r.f(5.6, 8.4)), 1, 6),
      steel = r.chance(0.3),
      pal = r.pick([
        [0xb5614c, 0xf4f1ea, 0x5b7fb0, 0xf2c98a],
        [0xb98a5e, 0xa87650, 0xc79a6c, 0xd3ae82],
        [0x9fb4c4, 0xe3e8ec, 0x7f93a8, 0xc9d8d4],
        [0x4f8f8a, 0xe9d9c3, 0xc8705a, 0xf4f1ea],
      ]),
      roof = vary(r, r.pick([...SLATE, 0xb5614c]), 0.04),
      parts = split(q, n, r, 0.1),
      k = r.f(0.55, 0.95),
      hex0 = pal[r.i(0, 3)];
    const vols = parts.map((p, i) => {
      const fl = clamp(b.floors - (n > 1 && r.chance(0.4) ? 1 : 0), 1, 3),
        hex = vary(r, n === 1 ? hex0 : pal[(i + (b.seed & 3)) % 4], 0.03),
        back = r.chance(0.3) ? r.f(0, 2) : 0;
      return V(
        { ...p, x0: p.x0 + (i ? 0.3 : 0), x1: p.x1 - (i < n - 1 ? 0.3 : 0), z1: p.z1 - back },
        0,
        fl * 3.7 - 0.2 + i * 0.03,
        {
          hex,
          roof,
          mats: steel ? M.CORRUGATED : M.WOOD,
          far: { f: fl > 1 ? M.WIN_DOUBLE : M.SHUTTER, b: M.WIN_SMALL, l: M.WIN_SMALL, r: M.WIN_SMALL },
          bay: 3,
          floorH: 3.7,
          fl,
          top: {
            k: 'gable',
            rise: (wx(p) / 2) * k,
            axis: 'z',
            over: 0.14,
            hex: roof,
            mat: steel ? M.ROOF_METAL : M.ROOF_SHINGLE,
            gable: hex,
            gableMat: steel ? M.CORRUGATED : M.WOOD,
          },
        },
      );
    });
    const open = r.i(0, n - 1);
    vols[open].mats = { f: -1, b: vols[open].mats, l: vols[open].mats, r: vols[open].mats };
    vols[open].far = { ...vols[open].far, f: -1 };
    return { hex: vols[0].hex, roof, fac: FAR.HOUSE, vols, q, open, m: steel ? M.CORRUGATED : M.WOOD, n };
  },
  (S, P, mb, lod) => {
    const { r, q: Q } = S,
      doorHex = r.pick([0xf4f1ea, 0x3f7f8f, 0x8f6a4a, 0xe0684e]),
      wh = 0xf6f4ee,
      slip = P.vols[P.open],
      sx = mid(slip),
      gw = Math.min(3.6, wx(slip) - 1.2);
    S.drive(sx, Math.min(3.2, gw));
    S.claim(sx - gw / 2 - 0.3, slip.z1, sx + gw / 2 + 0.3, S.Z);
    let sgn = 0;
    P.vols.forEach((v, i) => {
      const f = S.face(v, 'f'),
        L = f.L,
        w = Math.min(3.8, L - 1.4),
        h = 3,
        up = v.fl > 1;
      if (i === P.open) {
        const x0 = L / 2 - gw / 2,
          x1 = L / 2 + gw / 2;
        pierced(f, x0, x1, h, v.hex, P.m);
        bay(S, f, x0, x1, h, Math.min(9, dz(v) - 1), {
          frame: wh,
          pat: M.SHUTTER,
          inside: (m, y) => {
            for (const t of [-0.45, 0.45])
              m.use(INK, M.PLAIN).box(L / 2 + t - 0.05, y, -7.5, L / 2 + t + 0.05, y + 0.09, 0, 'xXYZ');
            at(m, L / 2, y, -4, 0, () => boatOn(m, 0, 0, 5.4, HALF, Q));
            for (const e of [-1, 1])
              for (let j = 0; j < 3; j++)
                hull(m, L / 2 + e * (gw / 2 - 0.35), 0.9 + j * 0.65, -4, 5.5, 0.42, 0.24, Q.pick(SEA), {
                  yaw: HALF,
                  seg: 4,
                });
          },
        });
      } else if (r.chance(0.7))
        f.gateDoor(L / 2, 0, w, 2.9, { kind: r.pick(['x', 'x', 'barn', 'roller']), hex: doorHex });
      else {
        f.entry(L * 0.3, 1.5, 2.3, { hex: wh });
        f.glass(L * 0.3 + 1.1, L - 0.35, 0.5, 2.7, { hex: wh, n: 2 });
      }
      if (!sgn && i !== P.open)
        sgn = f.board(L / 2, 3.12 + (up ? 0.1 : 0), Math.min(L - 1, 2.4), Math.min(L - 1, 2.4) / 4, r.pick(SIGN.boat))
          ? 1
          : 0;
      if (up)
        for (let j = 1; j < v.fl; j++) {
          if (r.chance(0.35) && f.room > 1.3)
            f.put(L / 2, j * 3.7 + 0.05, Math.min(3.4, L - 0.8), 2.6, 1.15, (m, l) => {
              balcony(
                m,
                L / 2 - Math.min(3.2, L - 1) / 2,
                L / 2 + Math.min(3.2, L - 1) / 2,
                0,
                j * 3.7 + 0.25,
                { depth: 1.05, rail: 'wood', hex: wh, slab: wh },
                l,
              );
              if (!l) windowGeo(m, L / 2, j * 3.7 + 0.27, 0, 1.8, 2.1, { sill: false, hex: wh });
            });
          f.row(Math.max(1, Math.round(L / 2.4)), j * 3.7 + 0.9, 1.1, 1.4, { hex: wh, kind: 'casement', trim: wh });
        }
      f.run((m, l) => {
        if (l || v.top.rise < 1.7) return;
        windowGeo(m, L / 2, v.y1 + v.top.rise * 0.22, 0, 0.9, 0.9, {
          kind: Q.chance(0.5) ? 'round' : 'fixed',
          hex: wh,
          trim: wh,
          sill: false,
        });
      });
      for (const s of 'lr') {
        const g = S.face(v, s);
        if (g.room > 0.2)
          for (let j = 0; j < Math.max(1, Math.round((v.y1 - 1.6) / 2.9)); j++)
            g.row(Math.round(g.L / (j ? 4.6 : 3.4)), 1.2 + j * 2.95, 0.9, 1.1, { hex: wh, trim: wh }).life(2, {
              doors: 0,
            });
      }
      S.face(v, 'b').life(4, { win: 2 });
      for (const x of [0.12, L - 0.12])
        f.put(x, 0.02, 0.1, v.y1 - 0.12, 0.05, (m, l) => {
          if (!l) m.use(wh, M.PLAIN).box(x - 0.045, 0.02, 0, x + 0.045, v.y1 - 0.12, 0.04, 'xXYZ');
        });
      if (r.chance(0.3)) roofLights(S, v, 2, 0.9, 1.3);
    });
    if (!lod) {
      const c = 0x9aa3ac;
      for (const t of [-0.45, 0.45])
        mb.use(c, M.PLAIN).box(
          sx + t - 0.065,
          0,
          slip.z1 + 0.1,
          sx + t + 0.065,
          0.075,
          S.Z - (S.up ? 4.6 : 0.1),
          'xXYzZ',
        );
    }
    const R = front(S, P.q.z1);
    S.steps(sx > 0 ? -S.X + 1.6 : S.X - 1.6, 1.4);
    const k = r.i(2, 5);
    for (let i = 0; i < k; i++) {
      const L = r.f(3.8, 5.6),
        t = r.chance(0.5),
        kind = r.pick(['dinghy', 'over', 'dinghy']);
      S.some(
        R,
        1,
        t ? L + 0.3 : 2,
        t ? 2 : L + 0.3,
        (x, z) => {
          if (!lod) boatOn(mb, x, z, L, t ? 0 : HALF, Q, kind);
          else if (lod === 1) mb.use(0xf4f1ea, M.PLAIN).cbox(x, 0.4, z, t ? L * 0.8 : 1.4, 0.7, t ? 1.4 : L * 0.8);
        },
        r,
      );
    }
    S.some(
      R,
      1,
      2.7,
      1.1,
      (x, z) => {
        if (lod) return;
        mb.use(0xb98a5e, M.WOOD);
        for (const e of [-1.2, 1.2]) mb.cbox(x + e, 0, z, 0.1, 2, 0.1);
        for (let i = 0; i < 6; i++)
          mb.use(0xf4f1ea, M.PLAIN).cyl(x - 1.1 + i * 0.4, 0.06, z + 0.12, 0.03, 2.6 + (i % 3) * 0.4, 5);
        mb.use(0xb98a5e, M.WOOD).cbox(x, 1.7, z, 2.6, 0.09, 0.08);
      },
      r,
    );
    litter(S, R, 5, { people: 2 });
    S.finish({ ground: r.pick(['concrete', 'setts', 'gravel']), fence: r.chance(0.4) ? 'pipe' : false });
  },
);

// ------------------------------------------------------------------------------------------------ 5 brewery: brick hall, copper kettles behind glass, tank yard, beer garden
function tank(mb, lod, x, z, R, h, hex) {
  const n = lod ? 7 : 14;
  if (!lod) {
    mb.use(STEEL, M.PLAIN);
    for (let i = 0; i < 4; i++) {
      const a = HALF * i + 0.78;
      mb.cbox(x + Math.cos(a) * R * 0.75, 0, z + Math.sin(a) * R * 0.75, 0.16, 1.3, 0.16, 'xXzZ');
    }
  }
  mb.use(hex, M.METAL_PANEL);
  if (lod) {
    mb.cyl(x, 0, z, R, h, n);
    return;
  }
  mb.cyl(x, 0.5, z, 0.15, 0.7, 8, { r1: R, cap: false, capBottom: true });
  mb.cyl(x, 1.2, z, R, h - 1.6, n, { cap: false });
  mb.cyl(x, h - 0.4, z, R, 0.4, n, { r1: R * 0.45 });
  mb.use(0xf4f4f0, M.PLAIN);
  for (const y of [1.6, h - 0.9]) mb.cyl(x, y, z, R + 0.03, 0.08, n, { cap: false });
  mb.use(STEEL, M.PLAIN).cyl(x, h, z, 0.2, 0.3, 7);
}
const brewery = make(
  {
    id: 'wf_brewery',
    zh: '精酿啤酒厂',
    zones: { WATERFRONT: 0.7, RESORT: 0.3, PORT: 0.25 },
    w: [16, 66],
    d: [17, 60],
    floors: [1, 4],
    floorH: 4,
  },
  (b, r) => {
    const hex = vary(r, r.pick([...BRICK, 0xe9d9c3]), 0.04),
      roof = vary(r, r.pick([0x7f93a8, 0x9fb4c4, 0x6f9a94, 0x5f6f88]), 0.04),
      q0 = seat(b, r, { side: [0.8, 2], front: [4, 11], back: [1, 3], W: 56, D: 34, k: 1 }),
      t = clamp(wx(q0) * 0.27, 3.6, 12),
      s = r.chance(0.5) ? 1 : -1,
      q = s > 0 ? { ...q0, x1: q0.x1 - t } : { ...q0, x0: q0.x0 + t },
      Y = s > 0 ? { ...q0, x0: q.x1 + 0.3 } : { ...q0, x1: q.x0 - 0.3 },
      H = 4.4 + Math.max(0, b.floors - 1) * 3.6 + 1,
      top = r.pick(['saw', 'saw', 'coped', 'barrel']),
      wB = clamp(wx(q) * r.f(0.38, 0.5), 5, 14),
      hB = b.floors > 2 ? H + 2.2 : Math.max(H + 1.4, 7);
    const B =
        s > 0
          ? { ...q, x0: q.x1 - wB, z0: q.z1 - Math.min(dz(q) * 0.6, 10), z1: q.z1 + 1.2 }
          : { ...q, x1: q.x0 + wB, z0: q.z1 - Math.min(dz(q) * 0.6, 10), z1: q.z1 + 1.2 },
      hall = s > 0 ? { ...q, x1: B.x0 } : { ...q, x0: B.x1 },
      rear = { x0: B.x0, x1: B.x1, z0: q.z0, z1: B.z0 },
      pat = r.pick([M.WIN_ARCH, M.WIN_INDUSTRIAL]),
      n = Math.max(1, Math.round(wx(hall) / 8)),
      acc = r.pick(ACC);
    const T = {
        saw: { k: 'saw', rise: 1.9, axis: 'x', n, hex: roof },
        coped: { k: 'coped', rise: Math.min(4, wx(hall) * 0.26), axis: 'z', hex: roof, mat: M.ROOF_METAL },
        barrel: { k: 'barrel', rise: Math.min(3.4, wx(hall) * 0.2), axis: 'z', hex: roof, over: 0.12 },
      }[top],
      o = { hex, roof, mats: M.BRICK, far: pat, bay: 3.6, floorH: 4 };
    return {
      hex,
      roof,
      fac: FAR.INDUSTRIAL,
      vols: [
        V(hall, 0, H, { ...o, top: T }),
        V(B, 0, hB, {
          ...o,
          hex: mixHex(hex, 0x7f8c98, 0.2),
          mats: { f: -1, b: M.BRICK, l: M.BRICK, r: M.BRICK },
          far: { f: -1, b: M.BRICK, l: M.WIN_INDUSTRIAL, r: M.WIN_INDUSTRIAL },
          edge: { kind: 'coping', h: 0.7 },
        }),
        V(rear, 0, H - 0.8, { ...o, far: M.WIN_INDUSTRIAL }),
      ],
      q,
      q0,
      Y,
      s,
      top,
      arch: pat === M.WIN_ARCH,
      acc,
      chim: r.chance(0.65),
      hB,
    };
  },
  (S, P, mb, lod) => {
    const { r, b } = S,
      [hall, B, rear] = P.vols,
      slot = r.pick(SIGN.beer),
      fr = r.pick([INK, 0x3f7f6f, 0x6f4f45]),
      f = S.face(hall, 'f'),
      g = S.face(B, 'f'),
      o = { kind: P.arch ? 'arch' : 'grid', nx: 3, ny: 3, hex: fr, trim: 0xe6e2d8 },
      fl = Math.max(1, Math.round((hall.y1 - 1.4) / 3.8));
    const x0 = 0.7,
      x1 = g.L - 0.7,
      h = P.hB - 1.7;
    pierced(g, x0, x1, h, B.hex, M.BRICK);
    bay(S, g, x0, x1, h, 5.5, {
      wall: 0xecd6ae,
      floor: 0xd8c8b0,
      frame: null,
      pat: M.STORE_GLASS,
      inside: (m, y) => {
        const n = clamp(Math.floor((x1 - x0) / 2.6), 1, 4),
          c = 0xd98b56;
        for (let i = 0; i < n; i++) {
          const x = lerp(x0, x1, (i + 0.5) / n),
            R = Math.min(1.15, (x1 - x0) / n / 2 - 0.12),
            k = Math.min(1, h / 5.5);
          m.use(0xe3e6e6, M.TILE_SMALL).cyl(x, y, -2.6, R * 0.9, 0.6, 12, { cap: false });
          m.use(c, M.METAL_PANEL);
          lathe(
            m,
            x,
            y + 0.6,
            -2.6,
            [
              [R, 0],
              [R, 1.5 * k],
              [R * 0.75, 2 * k],
              [R * 0.3, 2.4 * k],
              [0.16, 2.6 * k],
              [0.16, h - y - 0.75],
            ],
            14,
          );
          m.use(0xf2c98a, M.PLAIN).cyl(x, y + 1.0, -2.6, R + 0.02, 0.08, 14, { cap: false });
        }
        const p = Math.max(2, Math.round((x1 - x0) / 1.7)),
          rows = Math.max(2, Math.round(h / 1.6));
        m.use(fr, M.PLAIN);
        for (let i = 0; i <= p; i++) {
          const x = clamp(lerp(x0, x1, i / p), x0 + 0.05, x1 - 0.05);
          m.box(x - 0.05, y, -0.12, x + 0.05, h - 0.02, 0.05, 'xXzZ');
        }
        for (let j = 1; j < rows; j++) {
          const u = lerp(y, h, j / rows);
          m.box(x0 + 0.1, u - 0.03, -0.09, x1 - 0.1, u + 0.03, 0.02, 'yYzZ');
        }
      },
    });
    const sw = Math.min(g.L - 1.6, 5);
    g.board(g.L / 2, P.hB - 1.45, Math.min(sw, 4.8), Math.min(sw, 4.8) / 4, slot, { hex: 0xf4f1ea, lamps: true });
    const n = Math.max(1, Math.round(f.L / 3.8)),
      k = r.i(0, n - 1),
      dx = (f.L * (k + 0.5)) / n;
    if (f.L > 3) {
      S.steps(hall.x0 + dx, 2.2, S.Z - hall.z1);
      f.entry(dx, 1.9, 2.4, { hex: fr, canopy: 1.4, canopyHex: P.acc, over: 0.4 });
      f.row(n, 0.7, 2, 2.5, { ...o, sill: false });
      for (let i = 1; i < fl; i++) f.row(n, 4.5 + (i - 1) * 3.6, 1.6, 2, o);
    } else S.steps(-P.s * 2, 1.8);
    for (const v of [hall, rear, B])
      for (const s of 'lr') {
        const w = S.face(v, s);
        if (w.L > 2 && w.room > 0.25) {
          w.row(Math.round(w.L / 4), 1.2, 1.5, 2, o, 0.4, w.L - 0.4);
          w.life(3, { doors: 0 });
        }
      }
    for (const v of [hall, rear]) {
      const w = S.face(v, 'b');
      if (w.L > 4) w.gateDoor(w.L * 0.35, 0, 2.6, 2.8, { kind: 'roller', hex: 0xc3ccd2 });
      w.life(5);
    }
    f.bar(0.02, 0.5, 0xcfc9be, 0.06, M.STONE);
    f.bar(hall.y1 - 0.75, hall.y1 - 0.5, 0xe6e2d8, 0.07);
    if (P.top === 'coped') roofLights(S, hall, 3);
    S.area(P.Y.x0, P.Y.z0, P.Y.x1, P.Y.z1, 'concrete');
    {
      const w = wx(P.Y),
        nx = w > 6 ? 2 : 1,
        R = clamp(w / nx / 2 - 0.35, 0.7, 1.5),
        m = clamp(Math.floor((dz(P.Y) - 1) / (2 * R + 0.5)), 1, 5),
        h0 = r.f(5, 9),
        hx = r.pick([0xd3dade, 0xdfe3e6, 0xe9ecec]),
        cx = (i) => P.Y.x0 + (w * (i + 0.5)) / nx,
        cz = (j) => P.Y.z1 - 0.8 - R - j * (2 * R + 0.5);
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < m; j++)
          if (cz(j) - R > P.Y.z0)
            S.put(cx(i), cz(j), 2 * R + 0.1, 2 * R + 0.1, (x, z) => {
              if (lod < 2) tank(mb, lod, x, z, R, h0 * (i ? 0.85 : 1), hx);
              else if (!i && !j)
                mb.use(hx, M.PLAIN).box(
                  x - R,
                  -b.drop,
                  cz(m - 1) - R * 0.7,
                  cx(nx - 1) + R,
                  h0,
                  cz(0) + R * 0.7,
                  'xXzZY',
                );
            });
      if (!lod && m > 1)
        for (let i = 0; i < nx; i++) {
          const y = h0 * (i ? 0.85 : 1) + 0.24;
          mb.use(STEEL, M.PLAIN).tube(
            [
              [cx(i), y, cz(0)],
              [cx(i), y, cz(m - 1)],
            ],
            0.07,
            5,
          );
        }
    }
    if (P.chim && dz(rear) > 2.4) {
      const x = mid(rear),
        z = rear.z0 + 1.3,
        y = rear.y1,
        h1 = P.hB + r.f(6, 11);
      if (lod < 2) {
        mb.use(P.hex, M.BRICK).cyl(x, y, z, 0.85, h1 - y, lod ? 6 : 12, { r1: 0.6 });
        if (!lod) {
          mb.use(0xe6e2d8, M.PLAIN);
          for (const e of [0.35, 0.97])
            mb.cyl(x, e > 0.9 ? h1 - 0.22 : lerp(y, h1, e), z, 0.86 - 0.2 * e, 0.3, 12, { capBottom: true });
        }
      } else mb.use(P.hex, M.BRICK).cbox(x, y, z, 1.3, h1 - y, 1.3);
    }
    roofClutter(mb, B.x0, B.z0, B.x1, B.z1, B.y1, r, { density: 0.4, big: false, home: false, house: false }, lod);
    for (let i = 0; i < 3; i++)
      S.put(P.s > 0 ? P.Y.x0 + 0.7 : P.Y.x1 - 0.7, P.Y.z1 + 1 + i * 1.05, 1.15, 0.95, (x, z) =>
        quay(S, x, z, 'barrels'),
      );
    const R = front(S, B.z1),
      D = dz(R);
    if (D > 4.5) {
      S.some(
        { x0: -S.X + 0.9, x1: S.X - 0.9, z0: R.z1 - 2.6, z1: R.z1 - 0.6 },
        2,
        1.7,
        1.7,
        (x, z) => {
          plantBed(mb, x - 0.75, z - 0.75, x + 0.75, z + 0.75, 0, { trees: 0 }, r, lod ? 2 : 0);
          tree(S, x, 0.2, z, r.f(3.4, 4.6), {}, r, lod);
        },
        r,
      );
    }
    terrace(
      S,
      { ...R, z1: Math.min(R.z1, R.z0 + 5) },
      { y: 0, tables: false, bench: true, lights: true, plants: false },
    );
    terrace(S, { ...front(S, hall.z1), x0: hall.x0, x1: hall.x1, z1: B.z1 - 0.1 }, { y: 0 });
    litter(S, R, 3, { kinds: ['barrels', 'crates', 'barrels'], people: 3, bikes: 1 });
    S.some(R, 1, 2.8, 0.7, (x, z) => nobori(mb, x, 0, z, { n: 3, group: 'food' }, r, lod), r);
    service(S, P.q0);
    S.finish({ ground: r.pick(['gravel', 'setts', 'brick']) });
  },
);

// ------------------------------------------------------------------------------------------------ 6 design hotel: shifted boxes on a glazed lobby
const hotel = make(
  {
    id: 'wf_hotel',
    zh: '设计酒店',
    zones: { WATERFRONT: 0.8, RESORT: 1 },
    w: [16, 72],
    d: [17, 62],
    floors: [4, 15],
    floorH: 3.3,
    int: [0.3, 1],
  },
  (b, r) => {
    const hex = vary(r, r.pick(LIGHT), 0.03),
      roof = vary(r, r.pick(ROOFS), 0.03),
      q = seat(b, r, { side: [1.4, 5], front: [3.4, 9], back: [2, 5], W: 46, D: 26, k: 0.6 }),
      fh = 3.3,
      g = 4.8,
      L = [],
      lo = {
        x0: -b.w / 2 + 0.7,
        x1: b.w / 2 - 0.7,
        z0: -b.d / 2 + 0.8,
        z1: b.d / 2 - (geo(b).up ? geo(b).sd + 0.2 : 0.4),
      },
      pal = r.pick([
        [hex, 0xb98a5e, 0x7f93a8],
        [hex, 0xc98468, 0xe9d9c3],
        [hex, 0x9cc7ea, 0xf4f1ea],
        [0x5b6884, hex, 0xd3ae82],
        [hex, 0x6fa8a0, 0xf2c98a],
      ]),
      kinds = [M.WIN_HOTEL, M.CURTAIN_FINS, M.WIN_PUNCHED, M.CURTAIN_WARM, M.BALCONY_GLASS, M.WIN_BAND_BRICK],
      n = Math.max(1, b.floors - 1),
      parts = clamp(Math.round(n / r.f(2.4, 4.2)), 1, 4),
      sh = r.f(1.2, 3),
      rot = r.i(0, 5);
    const pod = r.chance(0.5) || n < 4,
      base = pod
        ? { x0: lerp(q.x0, lo.x0, 0.6), x1: lerp(q.x1, lo.x1, 0.6), z0: q.z0, z1: q.z1 + 0.4 }
        : cut(q, 1.5, 1.5, 1, 1.8);
    L.push(
      V(base, 0, g, {
        hex: 0xdfe6ea,
        roof,
        mats: { f: M.CONCRETE, b: M.WIN_SMALL, l: M.STORE_GLASS, r: M.STORE_GLASS },
        far: { f: M.STORE_GLASS, b: M.WIN_SMALL, l: M.STORE_GLASS, r: M.STORE_GLASS },
        bay: 4,
        floorH: g,
        on: true,
        edge: { kind: 'rail', rail: 'glass', h: 1.1 },
      }),
    );
    let y = g,
      k = 0,
      rest = n;
    for (let i = 0; i < parts; i++) {
      const m = i === parts - 1 ? rest : Math.max(1, Math.round((n / parts) * r.f(0.7, 1.3))),
        c = clamp(m, 1, rest - (parts - 1 - i));
      rest -= c;
      const dx = (i % 2 ? 1 : -1) * r.f(0.3, 1) * sh,
        dzz = r.f(-1, 1) * sh * 0.6,
        w = i === parts - 1 && parts > 1 ? r.f(0, wx(q) * 0.25) : 0,
        e = 0.05 * i,
        box = {
          x0: clamp(q.x0 + dx + (dx > 0 ? w : 0), lo.x0 + e, lo.x1 - 9),
          x1: clamp(q.x1 + dx - (dx > 0 ? 0 : w), lo.x0 + 9, lo.x1 - e),
          z0: clamp(q.z0 + dzz, lo.z0 + e, lo.z1 - 9),
          z1: clamp(q.z1 + dzz, lo.z0 + 8, lo.z1 - e),
        };
      k = kinds[(rot + i * (b.seed % 2 ? 1 : 2)) % 6];
      L.push(
        V(box, y, y + c * fh, {
          hex: k === M.CURTAIN_WARM || k === M.CURTAIN_FINS ? mixHex(pal[i % 3], 0xd8ecf6, 0.35) : pal[i % 3],
          roof,
          mats: k,
          bay: k === M.CURTAIN_FINS ? 1.6 : 3.4,
          floorH: fh,
          hang: true,
          edge: r.chance(0.5) ? { kind: 'rail', rail: 'glass', h: 1.1 } : { kind: 'plain', h: 0.9 },
        }),
      );
      y += c * fh;
    }
    return { hex: L[1].hex, roof, fac: FAR.PUNCHED, vols: L, q, base, g, fh, acc: r.pick(ACC), pool: r.chance(0.5) };
  },
  (S, P, mb, lod) => {
    const { r, b, q: Q } = S,
      [base, ...B] = P.vols,
      top = B[B.length - 1],
      f = S.face(base, 'f'),
      L = f.L,
      fr = r.pick([INK, 0xb98a5e, 0xf4f4f0]),
      dx = L * r.pick([0.35, 0.5, 0.65]);
    S.steps(base.x0 + dx, 3, S.Z - base.z1);
    f.entry(dx, 2.6, 2.9, { hex: fr, canopy: 2.2, canopyHex: P.acc, over: 1 });
    f.board(dx, 3.55, 3.2, 0.8, SIGN.hotel[0], { hex: 0xf4f1ea });
    {
      const n = Math.max(2, Math.round(L / 2.4));
      for (let i = 0; i < n; i++)
        f.glass((L * i) / n + 0.12, (L * (i + 1)) / n - 0.12, 0.05, base.y1 - 0.5, {
          n: 1,
          ny: 2,
          hex: fr,
          glass: 'display',
        });
    }
    S.face(base, 'b').life(6, { doors: 2 });
    for (const s of 'lr') S.face(base, s).life(1, { doors: 0 });
    for (const v of B) {
      if (v.mats !== M.WIN_PUNCHED && v.mats !== M.WIN_HOTEL) continue;
      const g = S.face(v, 'f'),
        n = Math.round((v.y1 - v.y0) / P.fh),
        k = Math.max(1, Math.round(g.L / 6));
      for (let i = 0; i < k; i++) {
        const u = r.i(0, n - 1),
          x = (g.L * (i + 0.5)) / k + r.f(-0.6, 0.6),
          w = r.f(2.4, 3.4),
          c = r.pick([P.acc, 0xf4f1ea, 0xb98a5e]);
        g.put(x, v.y0 + u * P.fh + 0.4, w + 0.3, 2.6, 0.55, (m, l) => {
          if (l > 1) return;
          const y = v.y0 + u * P.fh + 0.45;
          m.use(c, M.PLAIN).box(x - w / 2, y, 0, x + w / 2, y + 2.45, l ? 0.4 : 0.5, 'xXyY');
          sash(m, x - w / 2, y, x + w / 2, y + 2.45, 0.5, { t: 0.14, rec: 0.12, hex: c, glass: 0xc9e4f4 });
        });
      }
    }
    const sg = S.face(B[0], 'f');
    if (sg.L > 6) {
      sg.claim(sg.L - 0.95, sg.L - 0.05, B[0].y0, B[0].y1);
      if (sg.room > 0.5)
        sg.run((m, l) =>
          bladeSigns(m, sg.L - 0.52, B[0].y0 + 0.3, B[0].y1 - 0.2, 0.02, { group: 'office', w: 0.85, one: true }, r, l),
        );
      else r.uint();
    }
    if (P.pool && wx(top) > 12 && dz(top) > 11) {
      const y = top.y1,
        x0 = top.x0 + 1.6,
        x1 = Math.min(x0 + 9, top.x1 - 5.5),
        z1 = top.z1 - 1.4,
        z0 = z1 - 3.6;
      if (lod < 2) {
        mb.use(0xd3ae82, M.WOOD).box(x0 - 0.7, y, z0 - 0.7, x1 + 0.7, y + 0.35, z1 + 0.7, 'xXzZY');
        mb.use(0xf4f4f0, M.PLAIN);
        strip(
          mb,
          [
            [x0, z1],
            [x1, z1],
            [x1, z0],
            [x0, z0],
          ],
          0.25,
          y + 0.35,
          y + 0.47,
          { closed: true },
        );
        mb.use(0x6fc4ec, M.WATER_STILL).box(x0 + 0.12, y + 0.41, z0 + 0.12, x1 - 0.12, y + 0.41, z1 - 0.12, 'Y');
      }
      if (!lod) seats(mb, x0 - 0.6, z0 - 3.4, x1 + 0.6, z0 - 0.9, y, { hex: 0xf6f3ea }, Q);
      roofClutter(
        mb,
        top.x0,
        top.z0,
        top.x1,
        top.z1,
        y,
        r,
        { density: 0.5, big: false, avoid: [{ x0: x0 - 0.9, x1: x1 + 0.9, z0: z0 - 3.6, z1: z1 + 0.9 }], hex: top.hex },
        lod,
      );
    } else
      roofClutter(
        mb,
        top.x0,
        top.z0,
        top.x1,
        top.z1,
        top.y1,
        r,
        { density: 0.6, garden: r.chance(0.5), hex: top.hex },
        lod,
      );
    const R = front(S, base.z1);
    if (wx(R) > 24 && dz(R) > 6.4 && !S.up) {
      const x = base.x0 + dx < 0 ? S.X - 7 : -S.X + 7;
      S.put(x, R.z1 - 2.6, 9, 4.6, () => {
        mb.use(0x8f97a3, M.PLAIN);
        prop(mb, 'taxi', x - 1.6, 0, R.z1 - 2.2, HALF);
        if (r.chance(0.6)) prop(mb, 'car_sport', x + 2.6, 0, R.z1 - 3.4, HALF);
      });
    }
    terrace(S, { ...R, z1: Math.min(R.z1, R.z0 + 4) }, { thex: 0xf6f3ea, lights: r.chance(0.5) });
    green(S, { ...R, z0: R.z1 - 1.3 }, { kind: r.pick(['round', 'pine', 'column']), trees: 1.1, h: [2.8, 4] });
    for (const e of [-1, 1]) {
      const A = e < 0 ? { x0: -S.X + 0.4, x1: base.x0 - 0.5 } : { x0: base.x1 + 0.5, x1: S.X - 0.4 };
      if (wx(A) > 1.2)
        S.some(
          { ...A, z0: -S.Z + 0.8, z1: base.z1 },
          3,
          1.1,
          1.1,
          (x, z) => {
            planterPot(mb, x, 0, z, 0.4, r, lod);
          },
          r,
        );
    }
    litter(S, R, 0, { people: 3 });
    service(S, P.q);
    S.finish({ ground: r.pick(['stone', 'paving', 'plaza']) });
  },
);

// ------------------------------------------------------------------------------------------------ 7 flats on the canal
const flats = make(
  {
    id: 'wf_flats',
    zh: '运河公寓',
    zones: { WATERFRONT: 1.5, RES_HIGH: 0.25, RES_MID: 0.12 },
    w: [12, 70],
    d: [14, 60],
    floors: [3, 10],
    floorH: 3.05,
  },
  (b, r) => {
    const hex = vary(r, r.pick([...LIGHT, 0xd98b66, 0xe2a77a, 0xc98468]), 0.03),
      hex2 = vary(r, r.pick([0xb98a5e, 0xc8705a, 0x7f93a8, 0xf4f1ea, 0xd3ae82]), 0.03),
      roof = vary(r, r.pick(ROOFS), 0.03),
      q = seat(b, r, { side: [0.9, 3], front: [2.8, 6], back: [2.6, 6], W: 58, D: 17, k: 0.35 }),
      fh = 3.05,
      g = 3.5,
      H = g + (b.floors - 1) * fh,
      gab = b.floors < 8 && r.chance(0.45),
      n = clamp(Math.round(wx(q) / r.f(7, 9.5)), 1, 7),
      deep = b.d > 38 && wx(q) > 26 && r.chance(0.7),
      pitch = vary(r, r.pick(SLATE), 0.03),
      vols = [],
      bm = r.chance(0.35) ? M.BRICK : M.PLASTER;
    const main = { ...q },
      P = split(main, n, r, 0.1);
    P.forEach((p, i) => {
      const z = (i % 2) * 0.9,
        tall = H - (gab ? 0 : i === b.seed % n && n > 2 ? fh * 1 : 0),
        o = {
          roof,
          mats: { f: bm, b: bm, l: M.WIN_SMALL, r: M.WIN_SMALL },
          far: { f: M.BALCONY_GLASS, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL },
          bay: 3.4,
          floorH: fh,
          hex: i % 2 ? hex2 : hex,
          part: i,
        },
        box = { ...p, z1: p.z1 - z };
      const top = gab
        ? {
            k: 'gable',
            rise: Math.min(3.6, wx(p) * 0.4),
            axis: 'z',
            over: n > 1 ? 0 : 0.2,
            hex: pitch,
            mat: r.chance(0.5) ? M.ROOF_METAL : M.ROOF_TILE,
            gable: o.hex,
            gableMat: bm,
            ridge: false,
          }
        : undefined;
      vols.push(
        V(box, 0, g, {
          ...o,
          mats: { f: M.TILE_SMALL, b: bm, l: bm, r: bm },
          far: { f: M.SHOPFRONT, b: M.WIN_SMALL, l: M.PLASTER, r: M.PLASTER },
          hex: mixHex(o.hex, 0x8b99a8, 0.22),
          floorH: g,
        }),
      );
      vols.push(
        V(box, g, tall, { ...o, on: true, top, up: true, edge: { kind: r.pick(['coping', 'rail', 'plain']), h: 0.8 } }),
      );
    });
    if (deep) {
      const s = r.chance(0.5) ? 1 : -1,
        w = clamp(wx(q) * 0.3, 9, 14),
        z1 = q.z0,
        z0 = -b.d / 2 + 1.6;
      if (z1 - z0 > 8) {
        const c =
            s > 0 ? { x0: q.x1 - w - 0.4, x1: q.x1 - 0.4, z0, z1 } : { x0: q.x0 + 0.4, x1: q.x0 + w + 0.4, z0, z1 },
          h2 = H - fh * r.i(1, 2);
        if (h2 > g)
          vols.push(
            V(c, 0, h2, {
              hex,
              roof,
              mats: { f: bm, b: M.WIN_DOUBLE, l: M.WIN_DOUBLE, r: M.WIN_DOUBLE },
              bay: 3.2,
              floorH: fh,
              wing: true,
            }),
          );
      }
    }
    return {
      hex,
      roof,
      fac: FAR.BALCONY,
      vols,
      q,
      g,
      fh,
      H,
      gab,
      bm,
      rail: r.pick(['glass', 'bars', 'wall', 'glass', 'panel']),
      mode: r.pick(['units', 'full', 'check', 'units']),
      shops: r.chance(0.45 + 0.3 * b.int),
      frame: r.pick([INK, 0xf4f4f0, STEEL]),
      dep: r.f(1.25, 1.7),
    };
  },
  (S, P, mb, lod) => {
    const { r, b } = S,
      { g, fh, frame } = P,
      ups = P.vols.filter((v) => v.up),
      en = r.i(0, ups.length - 1),
      shop = r.pick([SIGN.cafe, SIGN.dine, SIGN.shop, SIGN.eat]);
    let k = 0;
    P.vols.forEach((v) => {
      if (v.up || v.wing) return;
      const f = S.face(v, 'f'),
        L = f.L,
        i = v.part;
      if (i === en) {
        S.steps(v.x0 + 1.7, 2, S.Z - v.z1);
        f.entry(1.7, 1.8, 2.4, { hex: frame, canopy: 1.2, canopyHex: P.hex, over: 0.3 });
      }
      const a = i === en ? 3.3 : 0.4;
      if (P.shops) {
        const m = Math.max(1, Math.round((L - a) / 4));
        for (let j = 0; j < m; j++) {
          const x0 = lerp(a, L - 0.3, j / m) + 0.1,
            x1 = lerp(a, L - 0.3, (j + 1) / m) - 0.1;
          if (x1 - x0 > 1.6) {
            f.glass(x0, x1, 0.03, 2.55, { hex: frame });
            f.board(
              (x0 + x1) / 2,
              2.68,
              Math.min(2.7, x1 - x0 - 0.1),
              Math.min(2.7, x1 - x0 - 0.1) / 4,
              shop[(k++ + (b.seed & 3)) % shop.length],
              { d: 0.14 },
            );
            f.S.claim(v.x0 + x0, v.z1, v.x0 + x0 + 1.2, v.z1 + 0.9);
          }
        }
      } else {
        f.row(Math.max(1, Math.round((L - a) / 3.2)), 0.35, 2, 2, { hex: frame, sill: false }, a, L - 0.3);
      }
      for (const s of 'lr') {
        const w = S.face(v, s);
        if (w.room > 0.25) w.life(3, { doors: 0, win: 1 });
      }
      const w = S.face(v, 'b');
      w.life(3, { doors: 1, win: 1 });
    });
    for (const v of ups) {
      const f = S.face(v, 'f'),
        L = f.L,
        n = Math.round((v.y1 - v.y0) / fh),
        rm = S.Z - v.z1 - 0.35,
        dep = Math.min(P.dep, rm),
        full = P.mode === 'full',
        w = full ? L - 0.5 : Math.min(4.4, L * 0.62),
        x0 = full ? 0.25 : v.part % 2 ? L - w - 0.3 : 0.3;
      if (dep > 0.75) {
        f.claim(x0 - 0.1, x0 + w + 0.1, v.y0, v.y1 - 0.1);
        f.run((m, l) => {
          if (l < 2)
            balconyStack(
              m,
              x0,
              x0 + w,
              0,
              v.y0 + 0.16,
              n,
              fh,
              {
                depth: dep,
                units: full ? Math.max(1, Math.round(w / 4)) : 1,
                rail: P.rail,
                life: 0.7,
                frame,
                fine: 3,
                gap: full ? 0.12 : 0,
                skip: P.mode === 'check' ? (i, u) => (i + v.part) % 3 === 2 : undefined,
              },
              r,
              l,
            );
        });
      }
      for (let i = 0; i < n; i++)
        f.row(
          Math.max(1, Math.round((full ? L : L - w) / 2.4)),
          v.y0 + i * fh + 0.75,
          1.3,
          1.5,
          { hex: frame, sill: false, nx: 2 },
          full ? 0.2 : v.part % 2 ? 0.2 : x0 + w + 0.15,
          full ? L - 0.2 : v.part % 2 ? x0 - 0.1 : L - 0.15,
        );
      if (P.gab && !lod && v.top.rise > 2)
        f.run((m) =>
          windowGeo(m, L / 2, v.y1 + 0.5, 0, 1.2, 1.2, { hex: frame, kind: 'grid', nx: 2, ny: 2, sill: false }),
        );
      const h = S.face(v, 'b');
      for (let i = 0; i < n; i++)
        h.row(Math.max(1, Math.round(h.L / 3)), v.y0 + i * fh + 0.85, 1.4, 1.35, { hex: frame, sill: false });
      h.run((m, l) => pipeRun(m, 0.14, v.y0, v.y1 - 0.5, 0, {}, l));
      if (!P.gab)
        roofClutter(mb, v.x0, v.z0, v.x1, v.z1, v.y1, r, { density: 0.35, garden: r.chance(0.25), hex: v.hex }, lod);
    }
    const wing = P.vols.find((v) => v.wing);
    if (wing) roofClutter(mb, wing.x0, wing.z0, wing.x1, wing.z1, wing.y1, r, { density: 0.4, hex: wing.hex }, lod);
    const R = front(S, P.q.z1);
    if (P.shops) terrace(S, { ...R, z0: R.z0 + 0.6, z1: Math.min(R.z1, R.z0 + 3) }, { y: 0, min: 2.4 });
    else
      green(
        S,
        { ...R, z0: R.z0 + 0.3, z1: Math.min(R.z1 - 1.2, R.z0 + 2) },
        { hedge: r.chance(0.3), trees: 0.4, h: [2.2, 2.8] },
      );
    green(S, { ...R, z0: R.z1 - 1 }, { trees: 0.6, h: [2.2, 3] });
    litter(S, R, 0, { people: 2, bikes: 2 });
    const B = { x0: -S.X + 0.5, x1: S.X - 0.5, z0: -S.Z + 0.5, z1: P.q.z0 - 0.6 };
    if (dz(B) > 6.4 && !S.up && !wing) {
      const n = Math.floor((wx(B) - 1) / 2.5);
      if (n > 1)
        S.put(0, B.z0 + 2.8, n * 2.5 + 0.1, 5.3, () =>
          parkedCars(mb, -n * 1.25, n * 1.25, B.z0 + 0.2, 0, { fill: 0.6 }, r, lod),
        );
    }
    S.some(
      B,
      4,
      1.7,
      1.7,
      (x, z) => {
        plantBed(mb, x - 0.75, z - 0.75, x + 0.75, z + 0.75, 0, { trees: 0 }, r, lod ? 2 : 0);
        tree(S, x, 0.2, z, r.f(3, 5), {}, r, lod);
      },
      r,
    );
    service(S, P.q, 2);
    S.finish({ ground: r.pick(['paving', 'plaza', 'stone']), fence: r.pick(['hedge', 'bars', false]), h: 1.1 });
  },
);

// ------------------------------------------------------------------------------------------------ 8 narrow houses on the canal, every one with its own gable
const canal = make(
  {
    id: 'wf_canalhouse',
    zh: '运河窄屋联排',
    zones: { WATERFRONT: 1.1, RESORT: 0.25 },
    w: [12, 46],
    d: [14, 38],
    floors: [2, 6],
    floorH: 3.1,
  },
  (b, r) => {
    const q = seat(b, r, { side: [0.7, 1.4], front: [1.6, 4], back: [2.5, 7], W: 44, D: 15, k: 0.25 }),
      n = clamp(Math.round(wx(q) / r.f(5, 6.2)), 2, 8),
      pal = [
        0xb9695a, 0xf2e4d0, 0x7f93a8, 0xe2a77a, 0x8fb0a4, 0xf4f1ea, 0xc8705a, 0xe9c98a, 0x9cb8d0, 0xa9604f, 0xd8b8a8,
      ],
      u = r.i(0, 10),
      T = ['step', 'coped', 'flat', 'modern', 'neck', 'hip'],
      t0 = r.i(0, 5),
      roofs = [0x5f6f88, 0xb5614c, 0x7a6a78, 0x4f6a72, 0x8c5f4e];
    let pb = -1;
    const vols = split(q, n, r, 0.12).map((p, i) => {
      const kind = T[(t0 + i * 5 + (i > 2 ? 1 : 0)) % 6],
        hex = vary(r, pal[(u + i * 4) % 11], 0.03),
        fl =
          clamp(b.floors + r.pick([0, 0, -1, 0, 1]), 2, b.floors < 6 ? b.floors + 1 : 6) -
          (b.floors > 2 ? (i % 3 === 1 ? 1 : 0) : 0),
        y = fl * 3.1 + 0.35 + (i % 4) * 0.11,
        bk = r.chance(0.5),
        w = wx(p),
        m = bk || kind === 'step' ? M.BRICK : M.PLASTER,
        roof = vary(r, r.pick(roofs), 0.03),
        rise = w * r.f(0.42, 0.6);
      const top =
        kind === 'flat'
          ? undefined
          : kind === 'hip'
            ? {
                k: 'gable',
                rise: Math.min(2.6, dz(p) * 0.2),
                axis: 'x',
                over: 0,
                hex: roof,
                gable: hex,
                gableMat: m,
                ridge: true,
              }
            : {
                k: kind === 'coped' ? 'coped' : 'gable',
                rise,
                axis: 'z',
                over: 0,
                hex: roof,
                mat: kind === 'modern' ? M.ROOF_METAL : M.ROOF_TILE,
                gable: hex,
                gableMat: m,
                ridge: kind !== 'modern',
              };
      return V(
        {
          ...p,
          z1: p.z1 - (i % 3) * 0.28,
          z0:
            p.z0 +
            (pb = ((k) => (k === pb ? (k + 1) % 10 : k))(Math.round(r.f(0, 9)))) *
              0.16 /* never flush with the house before */,
        },
        0,
        y,
        {
          hex,
          roof,
          mats: m,
          gableMat: m,
          far: { f: m === M.BRICK ? M.WIN_BAND_BRICK : M.WIN_PUNCHED, b: M.WIN_DOUBLE, l: m, r: m },
          bay: 1.9,
          floorH: 3.1,
          kind,
          fl,
          top,
          edge: { kind: 'cornice', h: 0.9 },
          trim: r.pick([0xf4f1ea, undefined, 0xf4f1ea]),
          win: r.pick(['sash', 'casement', 'grid', 'sash']),
          frame: r.pick([0xf4f4f0, 0xf4f4f0, 0x3f7f6f, INK]),
          shop: r.chance(0.4),
          side: r.chance(0.5),
          door: r.pick([0x3f7f6f, 0xb5614c, 0x4a6f9f, 0xe0a040, 0x55657e]),
          hoist: r.chance(0.55),
          shut: r.chance(0.25) ? r.pick([0x3f7f6f, 0x6f8fb0, 0xb5614c]) : undefined,
        },
      );
    });
    return { hex: vols[0].hex, roof: vols[0].roof, fac: FAR.HOUSE, vols, q };
  },
  (S, P, mb, lod) => {
    const { r, q: Q } = S,
      fh = 3.1;
    let gate = 0;
    P.vols.forEach((v, i) => {
      const f = S.face(v, 'f'),
        L = f.L,
        dx = v.side ? 0.95 : L - 0.95,
        o = { kind: v.win, hex: v.frame, trim: v.trim, shutters: v.shut },
        n = L > 6 && v.shut === undefined ? 3 : 2,
        slot = r.pick([...SIGN.cafe, ...SIGN.shop, ...SIGN.art]);
      if (!gate || i === P.vols.length - 1 || !S.up) {
        S.steps(v.x0 + dx, 1.3, S.up ? S.Z - v.z1 : 0);
        gate = 1;
      }
      f.put(dx, 0, 1.3, 2.75, 1.05, (m, l) => {
        if (l) return;
        const y = S.up ? 0.16 : 0.32;
        m.use(0xcfd3d6, M.STONE).box(dx - 0.62, 0, 0, dx + 0.62, y, 0.6, 'xXYZ');
        if (!S.up) m.box(dx - 0.62, 0, 0.6, dx + 0.62, 0.16, 0.95, 'xXYZ');
        door(m, dx, y, 0, 0.95, 2.05, { kind: 'panel', hex: v.door }, l);
      });
      f.way(dx, 1.2, 0, 1.1);
      const a = v.side ? 1.75 : 0.35,
        e = v.side ? L - 0.35 : L - 1.75;
      if (v.shop) {
        f.glass(a, e, 0.03, 2.5, { hex: v.door, dado: v.door, near: true });
        f.board((a + e) / 2, 2.62, Math.min(e - a - 0.05, 2.4), Math.min(e - a - 0.05, 2.4) / 4, slot, { d: 0.12 });
      } else f.row(e - a > 3.4 ? 2 : 1, 0.8, 1.25, 1.75, { ...o, shutters: undefined, flowers: Q.chance(0.5) }, a, e);
      for (let j = 1; j < v.fl; j++)
        f.row(n, j * fh + 0.85, 0.92, 1.65 - (j === v.fl - 1 ? 0.35 : 0), { ...o, flowers: j < 3 && Q.chance(0.35) });
      if (!lod && v.top?.axis === 'z' && v.top.rise > 1.8) {
        f.run((m) =>
          windowGeo(m, L / 2, v.y1 + 0.35, /step|neck/.test(v.kind) ? 0.125 : 0, 0.85, 1.15, {
            ...o,
            shutters: undefined,
            sill: false,
          }),
        );
        if (v.hoist) hoist(f, L / 2, v.y1 + v.top.rise * 0.72, 0.9);
      }
      if (lod < 2) {
        const c = 0xe6e2d8,
          z = v.z1,
          W = wx(v),
          R = v.top?.rise,
          st = (x0, x1, y0, y1) => {
            mb.use(v.hex, v.mats).box(x0, y0, z - 0.3, x1, y1, z + 0.06, lod ? 'xXzZY' : 'xXzZ');
            if (!lod) mb.use(c, M.CONCRETE).box(x0 - 0.05, y1, z - 0.34, x1 + 0.05, y1 + 0.1, z + 0.11, 'xXyYzZ');
          };
        if (v.kind === 'step') {
          const k = 4;
          for (let j = 0; j < k; j++) {
            const y = v.y1 + 0.02 + (R * j) / k,
              w = W * (1 - j / k) - 0.12;
            if (!lod) mb.use(v.hex, v.mats);
            const y1 = v.y1 + (R * (j + 1)) / k + 0.38;
            if (!j) st(mid(v) - w / 2, mid(v) + w / 2, y, y1);
            else st(mid(v) - w / 2, mid(v) + w / 2, v.y1 + (R * j) / k + (lod ? 0.38 : 0.48), y1);
          }
        } else if (v.kind === 'neck') {
          const w = W * 0.44,
            y1 = v.y1 + R + 0.35;
          st(mid(v) - w / 2, mid(v) + w / 2, v.y1 + 0.02, y1);
          if (!lod) {
            mb.use(c, M.PLASTER);
            mb.box(mid(v) - w / 2 - 0.02, y1 + 0.1, z - 0.3, mid(v) + w / 2 + 0.02, y1 + 0.32, z + 0.16, 'xXyzZ');
            mb.tri(
              [mid(v) - w / 2 - 0.02, y1 + 0.32, z + 0.16],
              [mid(v) + w / 2 + 0.02, y1 + 0.32, z + 0.16],
              [mid(v), y1 + 0.85, z + 0.16],
            );
            mb.tri(
              [mid(v) + w / 2 + 0.02, y1 + 0.32, z - 0.3],
              [mid(v) - w / 2 - 0.02, y1 + 0.32, z - 0.3],
              [mid(v), y1 + 0.85, z - 0.3],
            );
            for (const s of [-1, 1]) {
              const A = [mid(v) + s * (w / 2 + 0.02), y1 + 0.32],
                q = [
                  [A[0], A[1], z + 0.16],
                  [A[0], A[1], z - 0.3],
                  [mid(v), y1 + 0.85, z - 0.3],
                  [mid(v), y1 + 0.85, z + 0.16],
                ];
              if (s < 0) q.reverse();
              mb.quad(...q);
            }
          }
        }
      }
      f.bar(0.02, 0.4, 0xb9c0c2, 0.05, M.STONE);
      if (v.kind === 'hip') f.bar(v.y1 - 0.4, v.y1 - 0.1, 0xf4f1ea, 0.16, M.PLASTER);
      const k = S.face(v, 'b');
      k.door(L * 0.3, 0.9, 2.05, { kind: 'glass', hex: v.door });
      for (let j = 0; j < v.fl; j++) k.row(2, j * fh + 0.9, 1.1, 1.3, { hex: v.frame, sill: false });
      k.run((m, l) => pipeRun(m, 0.14, 0.05, v.y1 - 0.5, 0, { shoe: true }, l));
      for (const s of 'lr') {
        const w = S.face(v, s);
        if (w.room > 0.3 && w.room < 20 && w.used.length < 1) {
          if (v.fl > 2 && r.chance(0.55)) mural(w, w.L * r.f(0.42, 0.58), v.fl * fh - 2.2, r);
          for (let j = 1; j < v.fl; j++) w.row(w.L > 11 ? 3 : 2, j * fh + 1, 0.8, 1.2, { hex: v.frame });
          w.life(2, { doors: 0 });
        }
      }
      if (!lod && v.top)
        chimney(
          mb,
          v.x0 + 0.5,
          v.z0 + dz(v) * 0.35,
          v.y1 - 0.2,
          (v.top.axis === 'z' ? 0 : v.top.rise) + 2 + (i % 3) * 0.3,
          { w: 0.55, d: 0.8, hex: 0xb9695a },
          lod,
        );
      else if (!v.top)
        roofClutter(mb, v.x0, v.z0, v.x1, v.z1, v.y1, r, { density: 0.5, garden: true, hex: v.hex }, lod);
    });
    const R = front(S, P.q.z1);
    green(S, { ...R, z0: R.z1 - 0.95 }, { trees: 0.5, kind: r.pick(['round', 'sakura', 'column']), h: [2.4, 3.2] });
    S.some(
      R,
      3,
      1.6,
      0.6,
      (x, z) => {
        if (!lod) {
          mb.use(0x8f6a4a, M.WOOD).cbox(x, 0.42, z, 1.5, 0.06, 0.42, 'xXyYzZ');
          for (const e of [-0.6, 0.6]) mb.use(INK, M.PLAIN).cbox(x + e, 0, z, 0.06, 0.42, 0.36, 'xXzZ');
        }
      },
      r,
    );
    litter(S, R, 1, { people: 2, bikes: 3 });
    P.vols.forEach((v, i) => {
      const z0 = -S.Z + 0.4,
        z1 = v.z0 - 1;
      if (z1 - z0 > 1.5) {
        S.area(v.x0, -S.Z, v.x1, v.z0, ['grass', 'paving', 'wood', 'gravel'][(i + r.i(0, 1)) % 4]);
        S.some(
          { x0: v.x0 + 0.3, x1: v.x1 - 0.3, z0, z1 },
          1,
          1.3,
          1.3,
          (x, z) => tree(S, x, 0, z, r.f(2.4, 4), {}, r, lod),
          r,
        );
        if (!lod && i)
          fence(
            mb,
            [
              [v.x0, Math.min(v.z0, P.vols[i - 1].z0) - 0.25],
              [v.x0, -S.Z + 0.35],
            ],
            0,
            { kind: 'wood', h: 1.5 },
            lod,
          );
      }
    });
    S.finish({ ground: r.pick(['brick', 'setts', 'stone']), fence: false });
  },
);

// ------------------------------------------------------------------------------------------------ 9 market of stacked containers
const BOX = [0xe5683f, 0x3f8fc0, 0xf2b33c, 0x4fa08a, 0xf4f1ea, 0x5b7fb0, 0xd8688a, 0x8cb86a, 0x7f93a8];
/** Container x0..x1, z0..z1 at y. open: side with a shop front ('f' | 'l' | 'r') or ''. */
function container(S, q, y, hex, open, slot) {
  const { mb, lod } = S,
    h = 2.59,
    y1 = y + h;
  mb.use(hex, M.CORRUGATED).box(
    q.x0,
    y,
    q.z0,
    q.x1,
    y1,
    q.z1,
    (open === 'f' ? 'xXz' : open === 'l' ? 'XzZ' : open === 'r' ? 'xzZ' : 'xXzZ') + 'Y',
  );
  if (y > 1) mb.box(q.x0, y, q.z0, q.x1, y, q.z1, 'y');
  if (open)
    onSide(mb, q, open, (L) => {
      if (lod) {
        mb.facade(0, 0, L, 0, y, y1, M.SHOPFRONT, 3, h, mixHex(hex, 0xffffff, 0.3));
        return;
      }
      const n = Math.max(1, Math.round(L / 2.1));
      mb.use(hex, M.PLAIN);
      mb.box(0, y + h - 0.32, 0, L, y1, 0, 'Z');
      mb.box(0, y, 0, 0.16, y + h - 0.32, 0, 'Z');
      mb.box(L - 0.16, y, 0, L, y + h - 0.32, 0, 'Z');
      for (let i = 0; i < n; i++)
        sash(mb, lerp(0.16, L - 0.16, i / n), y, lerp(0.16, L - 0.16, (i + 1) / n), y + h - 0.32, 0, {
          t: 0.07,
          rec: 0.06,
          hex: INK,
          glass: 'store',
        });
      if (slot !== undefined) {
        const w = Math.min(L - 0.5, 3);
        fasciaSign(mb, L / 2, y + h - 0.3 + 0.02, 0.02, w, w / 4, { slot, hex: 0xf4f1ea, d: 0.1 }, null, lod);
      }
    });
  if (!lod) {
    mb.use(mixHex(hex, 0x3a4660, 0.2), M.PLAIN);
    for (const x of [q.x0, q.x1])
      for (const z of [q.z0, q.z1]) mb.box(x - 0.045, y, z - 0.045, x + 0.045, y1 + 0.03, z + 0.045, 'xXzZY');
  }
}
const market = make(
  {
    id: 'wf_containers',
    zh: '集装箱市集',
    zones: { WATERFRONT: 0.7, RESORT: 0.5, PORT: 0.2 },
    w: [12, 60],
    d: [14, 56],
    floors: [1, 4],
    floorH: 2.65,
  },
  (b, r) => {
    const g = geo(b),
      X = b.w / 2 - 0.8,
      Z0 = -b.d / 2 + 0.9,
      Z1 = b.d / 2 - Math.max(1.3, g.up ? g.sd + 0.5 : 0),
      W = 2.44,
      lv = clamp(b.floors, 1, 3),
      u = r.i(0, 8),
      arms = X > 10.5 ? 2 : X > 6.6 ? 1 : 0,
      s = r.chance(0.5) ? 1 : -1,
      C = [],
      vols = [],
      hexs = (k) => vary(r, BOX[(u + k * 2) % 9], 0.03),
      G = 0.14;
    let k = 0;
    const row = (x0, x1) => {
      const L = x1 - x0,
        m = Math.max(1, Math.floor((L + G) / (6.06 + G))),
        len = Math.min(m === 1 ? 12.2 : 6.6, (L - (m - 1) * G) / m);
      return Array.from({ length: m }, (_, i) => ({ x0: x0 + i * (len + G), x1: x0 + i * (len + G) + len }));
    };
    const back = row(-X, X),
      zb = Z0 + W;
    for (let l = 0; l < lv; l++)
      back.forEach((q, i) => {
        if (l && r.chance(0.22 * l)) return;
        if (l && !C.some((c) => c.l === l - 1 && c.i === i && c.a === 'b')) return;
        C.push({
          ...q,
          z0: Z0 + (l % 2 ? 0.35 : 0),
          z1: zb + (l % 2 ? 0.35 : 0),
          l,
          i,
          a: 'b',
          open: 'f',
          hex: hexs(k++),
        });
      });
    const zs = row(zb + 1.6, Z1);
    for (const e of arms === 2 ? [-1, 1] : arms ? [s] : [])
      for (let l = 0; l < Math.max(1, lv - (e === s ? 0 : 1)); l++)
        zs.forEach((q, i) => {
          if (l && (r.chance(0.35) || !C.some((c) => c.l === l - 1 && c.i === i && c.a === e))) return;
          const x = e < 0 ? -X : X - W;
          C.push({
            x0: x + (l % 2 ? -e * 0.3 : 0),
            x1: x + W + (l % 2 ? -e * 0.3 : 0),
            z0: q.x0,
            z1: q.x1,
            l,
            i,
            a: e,
            open: e < 0 ? 'r' : 'l',
            hex: hexs(k++),
          });
        });
    vols.push(
      V(
        { x0: -X, x1: back[back.length - 1].x1, z0: Z0, z1: zb },
        0,
        2.6 * Math.max(...C.filter((c) => c.a === 'b').map((c) => c.l + 1)),
        { hex: C[0].hex, mats: M.CONTAINER, bay: 6, floorH: 2.6, own: 2 },
      ),
    );
    for (const e of [-1, 1]) {
      const A = C.filter((c) => c.a === e);
      if (A.length)
        vols.push(
          V(
            { x0: e < 0 ? -X : X - W, x1: e < 0 ? -X + W : X, z0: zb + 1.6, z1: Math.max(...A.map((c) => c.z1)) },
            0,
            2.6 * Math.max(...A.map((c) => c.l + 1)),
            { hex: A[0].hex, mats: M.CONTAINER, bay: 6, floorH: 2.6, own: 2 },
          ),
        );
    }
    for (const v of vols) v.roof = mixHex(v.hex, 0xffffff, 0.2);
    return { hex: C[0].hex, roof: vols[0].roof, fac: FAR.PLAIN, vols, C, X, zb, Z1, arms, s, W };
  },
  (S, P, mb, lod) => {
    const { r, q: Q } = S,
      { X, zb, Z1, W, C } = P,
      shops = [...SIGN.cafe, ...SIGN.eat, ...SIGN.shop, 59, 90];
    let u = r.i(0, 9);
    const inner = {
      x0: C.some((c) => c.a === -1) ? -X + W + 0.2 : -X,
      x1: C.some((c) => c.a === 1) ? X - W - 0.2 : X,
      z0: zb,
      z1: Z1,
    };
    if (lod > 1) {
      const top = (a, i) => Math.max(0, ...C.filter((c) => c.a === a && c.i === i).map((c) => c.l + 1));
      for (const c of C) {
        const n = top(c.a, c.i),
          end = (e) => top(c.a, c.i + e) <= c.l,
          yb = c.l ? c.l * 2.62 + 0.1 : -S.b.drop;
        mb.use(c.hex, M.CONTAINER).box(
          c.x0,
          yb,
          c.z0,
          c.x1,
          c.l * 2.62 + 2.69,
          c.z1,
          (c.a === 'b'
            ? 'zZ' + (end(-1) ? 'x' : '') + (end(1) ? 'X' : '')
            : 'xX' + (end(-1) ? 'z' : '') + (end(1) ? 'Z' : '')) + (c.l === n - 1 ? 'Y' : ''),
        );
      }
    } /* the same stacks as closer by, without the sides that touch */
    if (lod < 2)
      for (const c of C) {
        container(S, c, c.l * 2.62 + 0.1, c.hex, c.open, shops[u++ % shops.length]);
        if (!lod && !c.l) {
          mb.use(0xb9c0c6, M.CONCRETE).box(c.x0 + 0.1, 0, c.z0 + 0.1, c.x1 - 0.1, 0.1, c.z1 - 0.1, 'xXzZ');
        }
      }
    const upper = C.filter((c) => c.a === 'b' && c.l === 1);
    S.steps(0, 3);
    if (!lod) {
      for (const c of C.filter((c) => !C.some((e) => e.a === c.a && e.i === c.i && e.l === c.l + 1))) {
        const y = c.l * 2.62 + 0.1 + 2.59,
          w = c.x1 - c.x0,
          d = c.z1 - c.z0;
        if (c.l >= 0 && Q.chance(0.55)) {
          const q = { x0: c.x0 + 0.25, x1: c.x1 - 0.25, z0: c.z0 + 0.25, z1: c.z1 - 0.25 };
          mb.use(0xc79a6c, M.WOOD).box(q.x0, y, q.z0, q.x1, y + 0.1, q.z1, 'xXzZY');
          railing(
            mb,
            [
              [q.x0 + 0.08, q.z1 - 0.08],
              [q.x1 - 0.08, q.z1 - 0.08],
              [q.x1 - 0.08, q.z0 + 0.08],
              [q.x0 + 0.08, q.z0 + 0.08],
            ],
            y + 0.1,
            { kind: Q.pick(['pipe', 'bars', 'glass']), h: 1, hex: INK, closed: true },
          );
          seats(mb, q.x0 + 0.3, q.z0 + 0.25, q.x1 - 0.3, q.z1 - 0.25, y + 0.1, {}, Q);
        } else if (Q.chance(0.5))
          hvacRow(mb, (c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2, y, { n: 2, yaw: w > d ? 0 : HALF }, lod);
      }
    }
    if (upper.length) {
      const x0 = Math.min(...upper.map((c) => c.x0)),
        x1 = Math.max(...upper.map((c) => c.x1)),
        z = zb + 0.38,
        D = Math.min(1.5, inner.z1 - z - 5.6);
      if (D > 1) {
        const xa = Math.max(x0, inner.x0 + 0.1),
          xb = Math.min(x1, inner.x1 - 0.1),
          y = 2.72;
        mb.use(INK, M.METAL_PANEL).box(xa, y - (lod > 1 ? 0.3 : 0.14), z, xb, y, z + D, lod > 1 ? 'YZ' : 'xXyYzZ');
        const left = r.chance(0.5),
          sx = left ? xa + 0.8 : xb - 0.8;
        if (!lod) {
          railing(
            mb,
            left
              ? [
                  [xa + 1.6, z + D - 0.08],
                  [xb - 0.08, z + D - 0.08],
                ]
              : [
                  [xa + 0.08, z + D - 0.08],
                  [xb - 1.6, z + D - 0.08],
                ],
            y,
            { kind: 'bars', hex: INK },
          );
          for (let x = xa + 0.2; x <= xb; x += Math.max(3, (xb - xa - 0.4) / Math.max(1, Math.round((xb - xa) / 5))))
            mb.use(INK, M.PLAIN).cbox(x, 0, z + D - 0.35, 0.1, y - 0.14, 0.1, 'xXzZ');
          straightStair(
            mb,
            sx,
            z + D + 0.29 * 15 + 0.04,
            0,
            y,
            { w: 1.3, n: 15, hex: STEEL, mat: M.METAL_PANEL, railHex: INK, back: true },
            lod,
          );
        }
        S.claim(sx - 0.8, z + D - 0.4, sx + 0.8, z + D + 4.6);
        S.claim(xa, z, xb, z + D);
      }
    }
    const R = { ...inner, z0: zb + 0.4, z1: S.Z - 0.4 },
      D = dz(R);
    S.some(
      R,
      clamp(Math.round((wx(R) * D) / 110), 1, 6),
      3.3,
      2.6,
      (x, z) => {
        if (lod) return;
        const h = Q.pick(ACC);
        mb.use(h, M.PLAIN).box(x - 1.2, 0, z - 0.7, x + 1.2, 1.05, z + 0.7, 'xXzZY');
        mb.use(0xb98a5e, M.WOOD);
        for (const e of [-1.35, 1.35]) for (const t of [-0.9, 0.9]) mb.cbox(x + e, 0, z + t, 0.08, 2.3, 0.08, 'xXzZ');
        awning(mb, x - 1.6, x + 1.6, 2.75, z - 1.15, { depth: 2.3, drop: 0.45, hex: h, rods: false });
      },
      r,
    );
    S.some(
      R,
      clamp(Math.round((wx(R) * D) / 45), 2, 12),
      2.2,
      2,
      (x, z) => {
        if (!lod) picnic(mb, x, 0, z, Q.f(-0.2, 0.2));
      },
      r,
    );
    S.some(
      R,
      1,
      1.9,
      1.9,
      (x, z) => {
        plantBed(mb, x - 0.8, z - 0.8, x + 0.8, z + 0.8, 0, { trees: 0 }, r, lod ? 2 : 0);
        tree(S, x, 0.2, z, 4.2, {}, r, lod);
      },
      r,
    );
    if (!lod && wx(inner) > 5) {
      const m = clamp(Math.round(D / 4), 2, 4);
      for (let i = 0; i < m; i++) {
        const z = lerp(R.z0 + 1.7, R.z1 - 0.4, i / (m - 1));
        if (
          S.free(inner.x0 + 0.02, z - 0.1, inner.x0 + 0.3, z + 0.1, 0) &&
          S.free(inner.x1 - 0.3, z - 0.1, inner.x1 - 0.02, z + 0.1, 0)
        )
          strings(S, [inner.x0 + 0.15, z], [inner.x1 - 0.15, z], 3.6);
      }
    }
    if (wx(inner) > 6 && !S.up) {
      const w = Math.min(wx(inner) - 1, 9);
      S.claim(mid(inner) - w / 2 - 0.2, S.Z - 0.75, mid(inner) + w / 2 + 0.2, S.Z - 0.2);
      {
        mb.use(P.hex, M.PLAIN);
        for (const e of [-1, 1])
          mb.cbox(
            mid(inner) + (e * w) / 2,
            lod > 1 ? -S.b.drop : 0,
            S.Z - 0.48,
            0.24,
            lod > 1 ? 4.4 + S.b.drop : 4.4,
            0.24,
            lod > 1 ? 'Z' : 'xXzZ',
          );
        mb.box(
          mid(inner) - w / 2 - 0.12,
          4.4,
          S.Z - 0.66,
          mid(inner) + w / 2 + 0.12,
          5.3,
          S.Z - 0.3,
          lod > 1 ? 'zZ' : 'xXyYzZ',
        );
        if (!lod) mb.sign('h', shops[u % 10], mid(inner), 4.85, S.Z - 0.27, 3.2);
      }
    }
    litter(S, R, 3, { people: 4, bikes: 1, kinds: ['barrels', 'crates', 'bollard'] });
    S.finish({ ground: r.pick(['concrete', 'asphalt', 'gravel']) });
  },
);

// ------------------------------------------------------------------------------------------------ 10 small theatre: glass foyer, folded hall, fly tower
const theatre = make(
  {
    id: 'wf_theatre',
    zh: '水岸小剧场',
    zones: { WATERFRONT: 0.5, RESORT: 0.4 },
    w: [16, 66],
    d: [20, 62],
    floors: [2, 5],
    floorH: 4,
    int: [0.2, 1],
  },
  (b, r) => {
    const hex = vary(r, r.pick([0xc8705a, 0x5f7f9f, 0xd3ae82, 0xe9d9c3, 0x7f6f8f, 0x4f8f8f, 0xb9695a]), 0.04),
      roof = vary(r, r.pick(ROOFS), 0.03),
      q = seat(b, r, { side: [1, 4], front: [3, 8], back: [1.2, 4], W: 46, D: 44 }),
      H = b.floors * 4,
      fz = clamp(dz(q) * 0.24, 4, 10),
      tz = clamp(dz(q) * 0.26, 4.5, 11),
      i = Math.min(1.6, wx(q) * 0.06),
      s = r.pick([-1, 0, 1]),
      foyer = { ...q, z0: q.z1 - fz },
      hall = { x0: q.x0 + i, x1: q.x1 - i, z0: q.z0 + tz, z1: foyer.z0 },
      tw = clamp(wx(q) * r.f(0.5, 0.75), 8, 26),
      tx = mid(q) + s * (wx(q) - tw) * 0.35,
      tower = { x0: tx - tw / 2, x1: tx + tw / 2, z0: q.z0, z1: hall.z0 },
      h = Math.max(6, H * 0.62),
      g = Math.min(h - 0.9, r.f(5, 7.5));
    return {
      hex,
      roof,
      fac: FAR.PLAIN,
      vols: [
        V(foyer, 0, g, {
          hex: 0xe3e8ec,
          roof,
          mats: { f: M.CONCRETE, b: M.CONCRETE, l: M.CONCRETE, r: M.CONCRETE },
          far: { f: M.STORE_GLASS, b: M.PLASTER, l: M.STORE_GLASS, r: M.STORE_GLASS },
          bay: 4,
          floorH: g,
          edge: false,
          top: r.chance(0.5) ? { k: 'shed', rise: 1.3, high: 'f', over: 0.7, hex: roof } : undefined,
        }),
        V(hall, 0, h, { hex, roof, mats: M.METAL_PANEL, edge: { kind: 'plain', h: 0.5 } }),
        V(tower, 0, Math.max(H + 1, h + 3), {
          hex: mixHex(hex, 0xffffff, 0.25),
          roof,
          mats: r.pick([M.METAL_PANEL, M.CONCRETE, M.CORRUGATED]),
          edge: { kind: 'plain', h: 0.6 },
        }),
      ],
      q,
      g,
      acc: r.pick(ACC),
      folds: r.pick(['v', 'v', 'slab']),
    };
  },
  (S, P, mb, lod) => {
    const { r, b, q: Q } = S,
      [F, H, T] = P.vols,
      f = S.face(F, 'f'),
      L = f.L,
      fr = r.pick([INK, 0xf4f4f0]),
      play = r.pick(SIGN.play),
      dx = L / 2;
    S.steps(mid(F), 3.2, S.Z - F.z1);
    f.entry(dx - 1.35, 2, 2.5, { hex: fr });
    f.entry(dx + 1.35, 2, 2.5, { hex: fr });
    const mw = Math.min(L * 0.6, 9);
    f.put(dx, 2.95, mw, 1.35, 0.4, (m, l) => {
      if (l > 1) return;
      const d = Math.min(1.9, S.Z - F.z1 + 0.6);
      m.use(0xf4f1ea, M.EMISSIVE, 40).box(dx - mw / 2, 3, 0, dx + mw / 2, 4.2, d, 'xXyYZ');
      m.use(P.acc, M.PLAIN).box(dx - mw / 2 - 0.1, 4.2, 0, dx + mw / 2 + 0.1, 4.4, d + 0.1, 'xXyYZ');
      if (l) return;
      m.sign('h', play, dx, 3.6, d + 0.03, Math.min(mw - 0.4, 4.4));
      m.use(0xffe6a8, M.EMISSIVE, 170);
      const n = Math.round(mw / 0.7);
      for (let i = 0; i < n; i++) m.cbox(dx - mw / 2 + (mw * (i + 0.5)) / n, 2.95, d * 0.55, 0.16, 0.05, 0.16, 'xXyzZ');
    });
    {
      const n = Math.max(2, Math.round(L / 2));
      for (let i = 0; i < n; i++) {
        const a = (L * i) / n + 0.08,
          e = (L * (i + 1)) / n - 0.08;
        if (!f.glass(a, e, 0.05, P.g - 0.35, { n: 1, ny: 2, hex: fr, glass: 'display' }) && P.g > 5.2)
          f.glass(a, e, 4.6, P.g - 0.35, { n: 1, hex: fr });
      }
    }
    for (const s of 'lr') {
      const w = S.face(F, s),
        n = Math.max(1, Math.round(w.L / 2));
      if (w.room > 0.2)
        for (let i = 0; i < n; i++)
          w.glass((w.L * i) / n + 0.08, (w.L * (i + 1)) / n - 0.08, 0.05, P.g - 0.35, {
            n: 1,
            ny: 2,
            hex: fr,
            glass: 'display',
          });
    }
    if (!lod && P.folds === 'v')
      for (const s of 'lr') {
        const w = S.face(H, s);
        if (w.room < 0.45) continue;
        const n = Math.max(3, Math.round(w.L / 1.3));
        w.claim(0, w.L, 3, H.y1);
        w.run((m) => {
          for (let i = 0; i < n; i++) {
            const a = (w.L * i) / n,
              e = (w.L * (i + 1)) / n,
              c = (a + e) / 2,
              d = 0.28 + 0.1 * (i % 2);
            m.use(i % 3 ? P.hex : mixHex(P.hex, 0xffffff, 0.22), M.METAL_PANEL);
            m.quad([a, 3, 0], [c, 3, d], [c, H.y1 - 0.06, d], [a, H.y1 - 0.06, 0]);
            m.quad([c, 3, d], [e, 3, 0], [e, H.y1 - 0.06, 0], [c, H.y1 - 0.06, d]);
            m.tri([a, 3, 0], [e, 3, 0], [c, 3, d]);
            m.tri([c, H.y1 - 0.06, d], [e, H.y1 - 0.06, 0], [a, H.y1 - 0.06, 0]);
          }
        });
      }
    for (const v of [H, T]) {
      for (const s of 'lr') {
        const w = S.face(v, s);
        w.life(3, { doors: 1 });
      }
      S.face(v, 'b').life(5, { doors: 2 });
    }
    {
      const k = S.face(T, 'b');
      if (k.L > 8) k.gateDoor(k.L * 0.65, 0, 3.4, 4.2, { kind: 'roller', hex: 0xc3ccd2 });
      const t = S.face(T, 'f'),
        z = Math.max(H.y1 + 0.9, T.y1 - 3.4),
        bw = Math.min(T.x1 - T.x0 - 1.6, 9);
      t.used.length = 0;
      t.board((T.x1 - T.x0) / 2, z, bw, Math.min(bw / 4, T.y1 - z - 0.2), play, { hex: P.acc, d: 0.25 });
    }
    roofClutter(mb, H.x0, H.z0, H.x1, H.z1, H.y1, r, { density: 0.3, big: false, house: false, home: false }, lod);
    roofClutter(mb, T.x0, T.z0, T.x1, T.z1, T.y1, r, { density: 0.3, home: false, house: false }, lod);
    if (lod < 2) {
      const c = [P.acc, 0xf4f1ea];
      S.some(
        front(S, F.z1),
        1,
        1.4,
        1.2,
        (x, z) => {
          if (lod) return;
          mb.use(0xd3d8da, M.STONE).cbox(x, 0, z, 1.1, 0.5, 0.9);
          mb.use(c[0], M.PLAIN);
          mb.sphere(x, 1.25, z, 0.52, 10, 7, { sy: 1.4 });
          mb.use(c[1], M.PLAIN).box(x - 0.24, 1.4, z + 0.5, x - 0.08, 1.52, z + 0.55, 'xXyYZ');
          mb.box(x + 0.08, 1.4, z + 0.5, x + 0.24, 1.52, z + 0.55, 'xXyYZ');
          mb.box(x - 0.2, 0.95, z + 0.46, x + 0.2, 1.05, z + 0.52, 'xXyYZ');
        },
        r,
      );
    }
    const R = front(S, F.z1);
    S.some(
      R,
      3,
      1.5,
      0.5,
      (x, z) => {
        if (lod) return;
        mb.use(INK, M.PLAIN).cbox(x, 0, z, 1.3, 2.3, 0.18);
        mb.sign('v', Q.pick([25, 13, 3, 15]), x, 1.2, z + 0.12, 0.5);
      },
      r,
    );
    terrace(S, { ...R, z1: Math.min(R.z1, R.z0 + 3) }, { y: 0, min: 3 });
    green(S, { ...R, z0: R.z1 - 1.2 }, { trees: 0.9, kind: r.pick(['round', 'column']) });
    litter(S, R, 0, { people: 4, bikes: 1 });
    service(S, P.q, 2);
    S.finish({ ground: r.pick(['plaza', 'stone', 'brick']) });
    void b;
  },
);

// ------------------------------------------------------------------------------------------------ 11 aquarium: a cube with a wave of blades
const aqua = make(
  {
    id: 'wf_aquarium',
    zh: '水族馆立方',
    zones: { WATERFRONT: 0.4, RESORT: 0.7 },
    w: [20, 80],
    d: [20, 70],
    floors: [2, 5],
    floorH: 5,
    int: [0.3, 1],
  },
  (b, r) => {
    const pal = r.pick([
        [0x5fa8dc, 0x9fd0ee, 0xe3f1f8],
        [0x4f8fc4, 0x7fc4d8, 0xd8eef0],
        [0x6fb8b4, 0xa8dcd4, 0xf4f6ee],
        [0xf4f1ea, 0xb5d8f2, 0x7fb2e0],
      ]),
      hex = vary(r, pal[0], 0.03),
      roof = vary(r, 0xd3d8d8, 0.03),
      q = seat(b, r, { side: [1.5, 6], front: [4, 11], back: [1.8, 5], W: 52, D: 46 }),
      H = b.floors * 5,
      g = 4.4,
      i = Math.min(2.6, wx(q) * 0.08),
      low = r.chance(0.5) && b.floors > 2,
      s = r.chance(0.5) ? 1 : -1,
      w = wx(q) * r.f(0.55, 0.68),
      up = low ? (s > 0 ? { ...q, x0: q.x1 - w } : { ...q, x1: q.x0 + w }) : q,
      vols = [
        V(cut(q, i, i, 0.6, i), 0, g, {
          hex: 0xdfe8ee,
          roof,
          mats: { f: M.CONCRETE, b: M.WIN_SMALL, l: M.STORE_GLASS, r: M.STORE_GLASS },
          far: { f: M.STORE_GLASS, b: M.WIN_SMALL, l: M.STORE_GLASS, r: M.STORE_GLASS },
          bay: 4,
          floorH: g,
          on: true,
        }),
      ];
    vols.push(
      V(low ? { ...q } : up, g, low ? g + Math.round((H - g) * 0.45) : H, {
        hex,
        roof,
        mats: M.METAL_PANEL,
        hang: true,
        edge: low ? { kind: 'rail', rail: 'glass', h: 1.1 } : { kind: 'plain', h: 0.6 },
        wave: true,
      }),
    );
    if (low)
      vols.push(
        V(up, vols[1].y1, H, {
          hex: vary(r, pal[1], 0.02),
          roof,
          mats: M.METAL_PANEL,
          on: true,
          edge: { kind: 'plain', h: 0.6 },
          wave: true,
        }),
      );
    return { hex, roof, fac: FAR.FINS, vols, q, pal, ph: r.f(0, 6), freq: r.f(0.16, 0.3), dome: r.chance(0.5) };
  },
  (S, P, mb, lod) => {
    const { r, q: Q } = S,
      [base, ...B] = P.vols,
      f = S.face(base, 'f'),
      L = f.L,
      dx = L * r.pick([0.3, 0.5, 0.7]);
    S.steps(base.x0 + dx, 4, S.Z - base.z1);
    f.entry(dx, 3, 2.9, { hex: 0xf4f4f0 });
    f.board(dx, 3.25, 3, 0.75, 23, { hex: 0xf4f1ea });
    {
      const n = Math.max(2, Math.round(L / 2.6));
      for (let i = 0; i < n; i++)
        f.glass((L * i) / n + 0.1, (L * (i + 1)) / n - 0.1, 0.05, base.y1 - 0.3, {
          n: 1,
          ny: 1,
          hex: 0xf4f4f0,
          glass: 'display',
        });
    }
    const win = { x: r.f(0.32, 0.68), w: Math.max(r.f(4.5, 8), Math.min(17, (P.q.x1 - P.q.x0) * r.f(0.26, 0.42))) };
    B.forEach((v, k) => {
      for (const s of 'flrb') {
        const w = S.face(v, s),
          l = w.L,
          y0 = v.y0 + 0.1,
          y1 = v.y1 - 0.12,
          h = y1 - y0;
        if (w.room < 0.34) continue;
        const wv = (x) =>
          0.5 +
          0.28 * Math.sin(x * P.freq + P.ph + 'frbl'.indexOf(s) * 1.7) +
          0.12 * Math.sin(x * P.freq * 2.3 + P.ph * 2);
        let hole = null;
        if (s === 'f' && !k && h > 3.6) {
          const W = Math.min(win.w, l * 0.5),
            x = clamp(l * win.x, W / 2 + 0.5, l - W / 2 - 0.5),
            a = y0 + 0.35,
            e = Math.min(y1 - 0.3, a + W * 0.5);
          hole = [x - W / 2 - 0.2, x + W / 2 + 0.2];
          w.claim(hole[0], hole[1], y0, y1);
          w.run((m, q) => {
            if (q > 1) return;
            m.use(0xf4f4f0, M.PLAIN).box(x - W / 2, a, 0, x + W / 2, e, q ? 0.3 : 0.45, 'xXyY');
            if (q) {
              m.use(0x3f9fdc, M.EMISSIVE, 60).box(x - W / 2, a, 0.3, x + W / 2, e, 0.3, 'Z');
              return;
            }
            sweepRing(m, x - W / 2, a, x + W / 2, e, 0.45, 0.2, 0xf4f4f0);
            m.use(0x49a8e0, M.EMISSIVE, 70).box(x - W / 2 + 0.2, a + 0.2, 0.3, x + W / 2 - 0.2, e - 0.2, 0.3, 'Z');
            for (let i = 0; i < 9; i++)
              fish(
                m,
                x + Q.f(-0.42, 0.36) * (W - 1),
                Q.f(a + 0.55, e - 0.5),
                0.32 + i * 0.014,
                Q.f(0.04, 0.12) * W,
                Q.pick([0xf2b33c, 0xf4f1ea, 0xef8a4a, 0x2f6fb0, 0xf2d95c]),
                Q.chance(0.5),
              );
          });
          if (e < y1 - 1) hole.top = e + 0.25;
        }
        if (lod > 1) {
          w.run((m) => {
            const c = lerp(y0, y1, 0.55);
            m.use(P.pal[1], M.PLAIN);
            if (!(s === 'f' && !k)) m.box(0.1, y0, 0.32, l - 0.1, c, 0.32, 'Z');
            m.use(P.pal[2], M.PLAIN).box(0.1, c, 0.32, l - 0.1, y1, 0.32, 'Z');
          });
          continue;
        }
        const n = Math.max(4, Math.round(l / (lod ? 5.2 : 0.8)));
        w.run((m) => {
          for (let i = 0; i < n; i++) {
            const x = (l * (i + 0.5)) / n,
              t = (l / n) * 0.55,
              u = wv(x),
              m0 = hole && x + t > hole[0] && x - t < hole[1] ? hole.top : y0;
            if (!m0) continue;
            const c = lerp(y0, y1, clamp(u, 0.12, 0.92));
            if (lod) {
              m.use(P.pal[1], M.PLAIN).box(x - l / n / 2, m0, 0, x + l / n / 2, Math.max(m0 + 0.1, c), 0.12, 'YZ');
              m.use(P.pal[2], M.PLAIN);
              if (y1 > c + 0.3) m.box(x - l / n / 2, Math.max(m0 + 0.1, c), 0.12, x + l / n / 2, y1, 0.12, 'Z');
              continue;
            }
            const d = 0.1 + 0.22 * u;
            m.use(P.pal[1], M.PLAIN);
            if (c > m0 + 0.2) m.box(x - t / 2, m0, 0, x + t / 2, c, d, 'xXyZ');
            m.use(P.pal[2], M.PLAIN);
            if (y1 > Math.max(c, m0) + 0.3)
              m.box(x - t / 2 + 0.03, Math.max(c, m0) + 0.02, 0, x + t / 2 - 0.03, y1, d * 0.62 + 0.03, 'xXZ');
          }
        });
      }
    });
    for (const v of B) {
      const top = v === B[B.length - 1];
      if (top && P.dome && wx(v) > 13 && dz(v) > 13) {
        const R = Math.min(wx(v), dz(v)) * 0.22,
          z = v.z1 - R - 2.4;
        if (lod < 2) {
          mb.use(0xf4f4f0, M.PLAIN).cyl(mid(v), v.y1, z, R + 0.3, 0.7, lod ? 10 : 20);
          mb.use(0xb5d8f2, M.GLASS).sphere(mid(v), v.y1 + 0.7, z, R, lod ? 8 : 16, lod ? 3 : 6, {
            half: true,
            sy: 0.75,
          });
        }
        roofClutter(
          mb,
          v.x0,
          v.z0,
          v.x1,
          v.z1,
          v.y1,
          r,
          {
            density: 0.4,
            home: false,
            avoid: [{ x0: mid(v) - R - 0.8, x1: mid(v) + R + 0.8, z0: z - R - 0.8, z1: z + R + 0.8 }],
          },
          lod,
        );
      } else
        roofClutter(
          mb,
          v.x0,
          v.z0,
          v.x1,
          v.z1,
          v.y1,
          r,
          { density: 0.3, home: false, solar: r.chance(0.5), avoid: top || B.length < 2 ? [] : [B[1]] },
          lod,
        );
    }
    const R = front(S, P.q.z1);
    S.some(
      { ...R, z0: R.z0 + 0.2 },
      1,
      4.4,
      3.6,
      (x, z) => {
        if (lod > 1) return;
        mb.use(0xb5dcf0, M.WATER_STILL).cyl(x, 0, z, 1.45, 0.3, lod ? 8 : 18);
        if (lod) return;
        mb.use(0xe3e8ec, M.STONE).cyl(x, 0, z, 1.6, 0.42, 18, { cap: false });
        whaleTail(mb, x, 0.3, z, P.pal[0]);
      },
      r,
    );
    terrace(S, { ...R, z1: Math.min(R.z1, R.z0 + 4) }, { y: 0, min: 3.5 });
    green(S, { ...R, z0: R.z1 - 1.3 }, { trees: 0.8, kind: r.pick(['pine', 'round']) });
    litter(S, R, 1, { people: 5, bikes: 1, kinds: ['ring'] });
    service(S, P.q);
    S.finish({ ground: r.pick(['plaza', 'stone', 'paving']) });
  },
);
/** Frame of width t round a rectangle in the plane z. */
function sweepRing(mb, x0, y0, x1, y1, z, t, hex) {
  mb.use(hex, M.PLAIN);
  mb.box(x0, y0, z, x1, y0 + t, z, 'Z');
  mb.box(x0, y1 - t, z, x1, y1, z, 'Z');
  mb.box(x0, y0 + t, z, x0 + t, y1 - t, z, 'Z');
  mb.box(x1 - t, y0 + t, z, x1, y1 - t, z, 'Z');
  hollow(mb, x0 + t, y0 + t, z - 0.15, x1 - t, y1 - t, z, 'xXyY');
}
function fish(mb, x, y, z, l, hex, left) {
  const s = left ? -1 : 1,
    P = [
      [x + (s * l) / 2, y, z],
      [x, y + l * 0.24, z],
      [x - s * l * 0.35, y, z],
      [x, y - l * 0.24, z],
    ],
    T = [
      [x - s * l * 0.35, y, z],
      [x - s * l * 0.6, y + l * 0.2, z],
      [x - s * l * 0.6, y - l * 0.2, z],
    ];
  mb.use(hex, M.EMISSIVE, 30);
  if (left) {
    mb.quad(P[3], P[2], P[1], P[0]);
    mb.tri(T[0], T[2], T[1]);
  } else {
    mb.quad(...P);
    mb.tri(...T);
  }
}
function whaleTail(mb, x, y, z, hex) {
  mb.use(hex, M.PLAIN);
  lathe(
    mb,
    x,
    y,
    z,
    [
      [0.55, 0],
      [0.36, 0.9],
      [0.2, 1.7],
    ],
    10,
  );
  for (const s of [-1, 1]) {
    const A = [x, y + 1.6, z],
      P = [
        [x + s * 0.15, y + 2.0, z + 0.05],
        [x + s * 1.5, y + 2.7, z + 0.02],
        [x + s * 1.75, y + 2.45, z],
        [x + s * 0.9, y + 1.85, z],
      ];
    for (const d of [0.14, -0.14]) {
      const q = [[A[0], A[1], A[2] + d], ...[...P].reverse().map((p) => [p[0], p[1], p[2] + (p === P[0] ? d : 0)])];
      const ccw = s > 0 === d > 0;
      const o = ccw ? q : q.reverse();
      mb.tri(o[0], o[1], o[2]);
      mb.tri(o[0], o[2], o[3]);
      mb.tri(o[0], o[3], o[4]);
    }
  }
}

// ------------------------------------------------------------------------------------------------ 12 rowing club: boats below, club room with a veranda above
const rowing = make(
  {
    id: 'wf_rowing',
    zh: '赛艇俱乐部',
    zones: { WATERFRONT: 0.7, RESORT: 0.3 },
    w: [12, 42],
    d: [14, 44],
    floors: [2, 3],
    floorH: 3.5,
  },
  (b, r) => {
    const hex = vary(r, r.pick([0xf4f1ea, 0xdce6e2, 0xf2e4d0, 0xe3e8ec, 0x9cb8c8, 0xc9d8c4]), 0.03),
      roof = vary(r, r.pick([0x5f6f88, 0xb5614c, 0x4f6a72, 0x6e8a78]), 0.04),
      q = seat(b, r, { side: [0.9, 2.6], front: [4, 9], back: [1, 3], W: 32, D: 20, k: 0.9 }),
      g = 3.4,
      H = g + (b.floors - 1) * 3.2,
      form = r.pick(['hip', 'gable', 'cross', 'hip']),
      ground = r.pick([M.BRICK, M.TILE_SMALL, M.WOOD]),
      gh = vary(r, ground === M.BRICK ? r.pick(BRICK) : ground === M.WOOD ? r.pick(WOOD) : 0xc3ccd2, 0.03),
      v = Math.min(2.2, dz(q) * 0.2),
      up = cut(q, 0, 0, 0, v),
      th = Math.min(wx(up), dz(up)),
      top =
        form === 'gable'
          ? {
              k: 'gable',
              rise: Math.min(dz(up) * 0.3, 4.2),
              axis: 'x',
              over: 0.45,
              hex: roof,
              gable: hex,
              gableMat: M.WOOD,
            }
          : { k: 'hip', rise: th * 0.27, over: 0.45, hex: roof };
    const vols = [
      V(q, 0, g, {
        hex: gh,
        roof: 0xc79a6c,
        mats: ground,
        far: { f: M.SHUTTER, b: M.WIN_SMALL, l: ground, r: ground },
        bay: 4,
        floorH: g,
        edge: false,
        on: true,
      }),
      V(up, g, H, { hex, roof, mats: M.WOOD, far: M.WIN_DOUBLE, bay: 2.6, floorH: 3.2, on: true, top }),
    ];
    return {
      hex,
      roof,
      fac: FAR.HOUSE,
      vols,
      q,
      g,
      v,
      form,
      up,
      tower: r.chance(0.4),
      trim: r.pick([0xf4f4f0, 0x3f7f8f, 0xb5614c]),
      acc: r.pick(ACC),
    };
  },
  (S, P, mb, lod) => {
    const { r, q: Q } = S,
      [G, U] = P.vols,
      f = S.face(G, 'f'),
      u = S.face(U, 'f'),
      L = f.L,
      { g, trim } = P,
      n = Math.max(2, Math.round((L - 2.6) / 4)),
      e = r.chance(0.5),
      a = e ? 2.6 : 0.4,
      c = e ? L - 0.4 : L - 2.6,
      wh = 0xf6f4ee,
      dx = e ? 1.4 : L - 1.4;
    S.steps(G.x0 + dx, 1.6, S.up ? S.Z - G.z1 : 0);
    f.entry(dx, 1.5, 2.2, { hex: trim });
    f.board(dx, 2.5, 2, 0.5, r.pick(SIGN.boat), { d: 0.12 });
    const op = r.i(0, n - 1);
    for (let i = 0; i < n; i++) {
      const x = lerp(a, c, (i + 0.5) / n),
        w = Math.min(3.3, (c - a) / n - 0.5);
      if (i === op) {
        f.put(x, 0, w + 0.1, 2.7, 0.3, (m, l) => {
          if (l) {
            m.use(0x55657e, M.PLAIN).box(x - w / 2, 0, l > 1 ? 0.3 : 0.1, x + w / 2, 2.6, l > 1 ? 0.3 : 0.1, 'Z');
            return;
          }
          m.use(trim, M.PLAIN).box(x - w / 2 - 0.05, 0, 0, x + w / 2 + 0.05, 2.65, 0.1, 'xXY');
          rackView(m, x - w / 2, x + w / 2, 2.6, Q, trim);
        });
      } else f.gateDoor(x, 0, w, 2.6, { kind: 'x', hex: trim });
    }
    if (lod < 2) {
      const y = g,
        zf = G.z1,
        p = [
          [G.x0 + 0.1, U.z1],
          [G.x0 + 0.1, zf - 0.1],
          [G.x1 - 0.1, zf - 0.1],
          [G.x1 - 0.1, U.z1],
        ];
      if (lod) mb.use(wh, M.PLAIN).box(G.x0, y - 0.05, zf, G.x1, y + 1, zf + 0.1, 'Z');
      else {
        railing(mb, p, y, { kind: r.pick(['wood', 'bars']), hex: wh, h: 1 });
        const k = Math.max(2, Math.round(L / 3.6));
        mb.use(wh, M.PLAIN);
        for (let i = 0; i <= k; i++)
          mb.cbox(lerp(G.x0 + 0.2, G.x1 - 0.2, i / k), y, zf - 0.22, 0.14, U.y1 - y - 0.36, 0.14, 'xXzZ');
        seats(mb, G.x0 + 1, U.z1 + 0.15, G.x1 - 1, zf - 0.4, y, { umbrella: false, hex: 0xf6f3ea }, Q);
      }
      const ze = zf + 0.35;
      mb.use(P.roof, M.ROOF_SHINGLE).quad(
        [G.x0 - 0.3, U.y1 - 0.4, ze],
        [G.x1 + 0.3, U.y1 - 0.4, ze],
        [G.x1 + 0.3, U.y1 - 0.12, U.z1],
        [G.x0 - 0.3, U.y1 - 0.12, U.z1],
      );
      mb.use(wh, M.PLAIN).quad(
        [G.x1 + 0.3, U.y1 - 0.5, ze],
        [G.x0 - 0.3, U.y1 - 0.5, ze],
        [G.x0 - 0.3, U.y1 - 0.26, U.z1],
        [G.x1 + 0.3, U.y1 - 0.26, U.z1],
      );
      mb.box(G.x0 - 0.3, U.y1 - 0.5, ze, G.x1 + 0.3, U.y1 - 0.4, ze, 'Z');
      u.claim(0, u.L, U.y1 - 0.6, U.y1);
      for (const s of [-1, 1]) {
        const x = s < 0 ? G.x0 - 0.3 : G.x1 + 0.3,
          q = [
            [x, U.y1 - 0.5, ze],
            [x, U.y1 - 0.26, U.z1],
            [x, U.y1 - 0.12, U.z1],
            [x, U.y1 - 0.4, ze],
          ];
        if (s < 0) q.reverse();
        mb.quad(...q);
      }
    }
    {
      const fl = Math.round((U.y1 - g) / 3.2),
        k = Math.max(2, Math.round(u.L / 2.6));
      for (let j = 0; j < fl; j++)
        for (let i = 0; i < k; i++)
          u.win((u.L * (i + 0.5)) / k, g + j * 3.2 + (j ? 0.8 : 0.08), 1.5, j ? 1.4 : 2.15, {
            hex: trim,
            trim: wh,
            sill: false,
          });
      for (const s of 'lrb') {
        const w = S.face(U, s),
          v = S.face(G, s);
        if (w.room > 0.3)
          for (let j = 0; j < fl; j++)
            w.row(Math.max(1, Math.round(w.L / 3.2)), g + j * 3.2 + 0.9, 1.1, 1.3, { hex: trim, trim: wh });
        v.life(4, { doors: s === 'b' ? 1 : 0, win: 1 });
      }
    }
    if (P.tower && lod < 2) {
      const T = P.vols[1].top,
        x = mid(U),
        z = (U.z0 + U.z1) / 2,
        y = U.y1 + T.rise - 0.7;
      mb.use(P.hex, M.WOOD).cbox(x, y, z, 1.7, 2.2, 1.7, 'xXzZ');
      if (!lod)
        for (let i = 0; i < 4; i++)
          at(mb, x, 0, z, i * HALF, () => {
            disc(mb.use(0xf8f6f0, M.EMISSIVE, 60), 0, y + 1.5, 0.88, 0.5, 12);
            beam(mb.use(INK, M.PLAIN), [0, y + 1.5, 0.91], [0.02, y + 1.85, 0.91], 0.02, 0.05);
            beam(mb, [0, y + 1.5, 0.935], [0.24, y + 1.42, 0.935], 0.02, 0.05);
          });
      mb.use(P.roof, M.ROOF_SHINGLE).hip(x - 0.85, z - 0.85, x + 0.85, z + 0.85, y + 2.2, 1, { over: 0.2, th: 0.08 });
    }
    const R = front(S, G.z1);
    S.some(
      { ...R, z0: R.z1 - 1.2 },
      1,
      0.6,
      0.6,
      (x, z) => {
        if (lod) return;
        mb.use(0xf4f4f0, M.PLAIN).cyl(x, 0, z, 0.07, 9, 6, { r1: 0.04 });
        beam(mb, [x - 1.1, 6.4, z], [x + 1.1, 6.4, z], 0.06, 0.06);
        mb.use(P.acc, M.PLAIN);
        mb.quad([x + 0.06, 7.7, z], [x + 1.5, 7.62, z + 0.12], [x + 1.5, 8.6, z + 0.12], [x + 0.06, 8.75, z]);
        mb.quad([x + 1.5, 7.62, z + 0.12], [x + 0.06, 7.7, z], [x + 0.06, 8.75, z], [x + 1.5, 8.6, z + 0.12]);
      },
      r,
    );
    for (let i = 0, k = r.i(1, 3); i < k; i++) {
      const l = Math.min(r.pick([6.2, 8.2]), Math.max(4.5, wx(R) - 2));
      S.some(
        R,
        1,
        l + 0.2,
        1.1,
        (x, z) => {
          if (!lod) boatOn(mb, x, z, l, 0, Q, 'shell');
        },
        r,
      );
    }
    terrace(S, { ...R, z1: R.z0 + Math.min(3, dz(R)) }, { lights: true, min: 3 });
    litter(S, R, 2, { people: 3, bikes: 1, kinds: ['ring', 'rope', 'bollard'] });
    green(S, { ...R, z0: R.z1 - 0.9 }, { hedge: true, trees: 0 });
    service(S, P.q, 2);
    S.finish({
      ground: r.pick(['gravel', 'grass', 'stone']),
      fence: r.pick(['picket', 'hedge', false]),
      h: 0.9,
      rim: false,
    });
  },
);
/** Boats in their rack, seen through an open door (wall frame, drawn 0.04 to 0.1 in front of the wall). */
function rackView(mb, x0, x1, h, q, post) {
  mb.use(0xd8c3a0, M.EMISSIVE, 25).box(x0, 0, 0.03, x1, h, 0.03, 'Z');
  mb.use(mixHex(post, 0x3a4660, 0.2), M.PLAIN);
  for (const t of [0.04, 0.5, 0.96]) mb.cbox(lerp(x0, x1, t), 0, 0.055, 0.07, h, 0.05, 'xXZ');
  for (let j = 0; j < 4; j++)
    for (const [a, c] of [
      [0.1, 0.46],
      [0.54, 0.9],
    ]) {
      const u = lerp(x0, x1, a),
        w = lerp(x0, x1, c),
        y = 0.35 + j * 0.58;
      mb.use(q.pick(SEA), M.PLAIN);
      const m = (u + w) / 2,
        k = (w - u) / 2;
      mb.quad([m - k * 0.55, y, 0.1], [m + k * 0.55, y, 0.1], [m + k, y + 0.26, 0.1], [m - k, y + 0.26, 0.1]);
      mb.use(0xb98a5e, M.PLAIN).box(u, y - 0.07, 0.03, w, y - 0.02, 0.12, 'yYZ');
    }
}

// ------------------------------------------------------------------------------------------------ 13 gallery: plain volumes with north light, sculpture yard
const gallery = make(
  {
    id: 'wf_gallery',
    zh: '美术馆',
    zones: { WATERFRONT: 0.7, RESORT: 0.4, TECH: 0.1 },
    w: [14, 72],
    d: [16, 62],
    floors: [1, 3],
    floorH: 4.6,
  },
  (b, r) => {
    const conc = r.chance(0.4),
      hex = vary(r, conc ? 0xd3d6d6 : r.pick([0xf4f1ea, 0xf4f1ea, 0xe3e8ec]), 0.02),
      hex2 = vary(r, r.pick([0xb9704a, 0xb9704a, 0x55657e, 0xd3ae82, 0xc3ccd2]), 0.03),
      roof = vary(r, 0xc3ccd2, 0.03),
      q = seat(b, r, { side: [1, 4], front: [2.5, 9], back: [1.2, 4], W: 54, D: 44 }),
      H = Math.max(5, b.floors * 4.6),
      m = conc ? M.CONCRETE : M.PLASTER,
      n = wx(q) < 15 ? 2 : wx(q) < 30 ? 3 : 4,
      saw = r.i(0, n - 1),
      port = r.i(0, n - 1),
      o = { roof, far: { f: M.PLASTER, b: M.PLASTER, l: M.PLASTER, r: M.PLASTER }, edge: { kind: 'plain', h: 0.5 } };
    const vols = split(q, n, r, 0.3).map((p, i) => {
      const h = Math.max(4.2, H * (i === port ? 0.62 : [1, 0.78, 0.9, 0.7][(i + (b.seed & 3)) % 4])) + i * 0.07,
        sb = i === port ? -0.6 : (i & 1 ? r.f(0.15, 0.28) : r.f(0, 0.13)) * dz(q),
        c = i === port ? hex2 : hex,
        mat = i === port && hex2 !== 0xc3ccd2 ? M.METAL_PANEL : m;
      return V({ ...p, z1: p.z1 - sb, z0: p.z0 + (i & 1 ? r.f(0.08, 0.15) : r.f(0, 0.07)) * dz(q) }, 0, h, {
        ...o,
        hex: c,
        mats: mat,
        port: i === port,
        ...((i === saw || (n > 2 && i === (saw + 2) % n)) && i !== port
          ? { top: { k: 'saw', rise: 1.8, axis: r.chance(0.5) ? 'x' : 'z', hex: roof } }
          : {}),
      });
    });
    return { hex, roof, fac: FAR.PLAIN, vols, q, hex2, m };
  },
  (S, P, mb, lod) => {
    const { r, q: Q } = S,
      slot = r.pick(SIGN.art),
      fr = r.pick([INK, INK, 0xf4f4f0]),
      pv = P.vols.find((v) => v.port),
      f = S.face(pv, 'f');
    S.steps(mid(pv), 2.6, S.Z - pv.z1);
    f.entry(f.L / 2, 2, 2.6, { hex: fr });
    f.board(f.L / 2, 2.95, Math.min(3, f.L - 0.8), Math.min(3, f.L - 0.8) / 4, slot, { hex: 0xf4f1ea, d: 0.1 });
    if (f.L > 5.5)
      for (const e of [0, 1])
        f.glass(e ? f.L / 2 + 1.3 : 0.4, e ? f.L - 0.4 : f.L / 2 - 1.3, 0.05, 2.7, { n: 1, hex: fr, glass: 'display' });
    for (const v of P.vols) {
      const w = S.face(v, 'f'),
        L = w.L;
      if (v !== pv) {
        const k = r.i(0, 3),
          bw = Math.min(L - 1.6, r.f(3, 6));
        if (k === 0 && bw > 1.5)
          w.glass(L / 2 - bw / 2, L / 2 + bw / 2, 0.4, Math.min(v.y1 - 0.8, 3.8), {
            n: Math.round(bw / 2) || 1,
            hex: fr,
            glass: 'display',
          });
        else if (k === 1)
          w.glass(L * 0.25, Math.min(L * 0.25 + 1.4, L - 0.4), 0.3, v.y1 - 0.9, {
            n: 1,
            ny: 3,
            hex: fr,
            glass: 0xb5d8f2,
          });
        else if (k === 2) {
          const c = r.pick(ACC);
          w.put(L * 0.6, 1.2, 1.7, Math.min(5.6, v.y1 - 2), 0.12, (m, l) => {
            if (l > 1) return;
            const h = Math.min(5.5, v.y1 - 2.1);
            m.use(c, M.PLAIN).box(L * 0.6 - 0.8, 1.25, l ? 0.1 : 0.06, L * 0.6 + 0.8, 1.25 + h, l ? 0.1 : 0.06, 'Z');
            if (l) return;
            m.use(0xf8f6f0, M.PLAIN);
            disc(m, L * 0.6, 1.25 + h * 0.66, 0.085, 0.55, 14);
            m.box(L * 0.6 - 0.6, 1.25 + h * 0.2, 0.085, L * 0.6 + 0.6, 1.25 + h * 0.24, 0.085, 'Z');
            m.box(L * 0.6 - 0.6, 1.25 + h * 0.12, 0.085, L * 0.6 + 0.2, 1.25 + h * 0.15, 0.085, 'Z');
          });
        } else
          w.glass(L * 0.2, L * 0.8, v.y1 - 1.7, v.y1 - 0.6, {
            n: Math.max(1, Math.round(L * 0.3)),
            hex: fr,
            glass: 0xb5d8f2,
          });
      }
      if (!lod && P.m === M.CONCRETE && v !== pv)
        w.run((m) => {
          m.use(mixHex(P.hex, 0x3a4660, 0.1), M.PLAIN);
          for (let y = 1.4; y < v.y1 - 0.5; y += 1.4)
            if (!w.used.some((q) => q[2] < y + 0.1 && q[3] > y - 0.1))
              m.box(0.05, y, 0.022, L - 0.05, y + 0.025, 0.022, 'Z');
        });
      for (const s of 'lr') {
        const g = S.face(v, s);
        if (g.L > 3 && g.room > 0.3) {
          if (r.chance(0.5))
            g.glass(g.L * 0.3, g.L * 0.3 + 1.2, 0.4, v.y1 - 0.9, { n: 1, ny: 3, hex: fr, glass: 0xb5d8f2 });
          g.life(2, { doors: 0 });
        }
      }
      const k = S.face(v, 'b');
      if (v === P.vols[0] && k.L > 5) k.gateDoor(k.L / 2, 0, 3, 3.3, { kind: 'roller', hex: 0xc3ccd2 });
      k.life(3, { doors: 1 });
      if (!v.top)
        roofClutter(
          mb,
          v.x0,
          v.z0,
          v.x1,
          v.z1,
          v.y1,
          r,
          { density: 0.3, home: false, house: false, solar: r.chance(0.3) },
          lod,
        );
    }
    const zf = Math.max(...P.vols.map((v) => v.z1)),
      R = { ...front(S, P.q.z0 + dz(P.q) * 0.6) },
      pal = [P.hex2, r.pick(ACC), 0xf4f1ea];
    S.some(
      R,
      2,
      2.6,
      2.4,
      (x, z) => {
        const k = Q.i(0, 4),
          c = Q.pick(pal);
        if (lod) return;
        mb.use(0xd3d8da, M.CONCRETE).cbox(x, 0, z, 2, 0.18, 2);
        mb.use(c, M.PLAIN);
        if (k === 0) {
          const T = Array.from({ length: 17 }, (_, i) => {
            const a = (i / 16) * TAU;
            return [x + Math.cos(a) * 0.85, 1.25 + Math.sin(a) * 0.9, z + Math.sin(a * 2) * 0.25];
          });
          mb.tube(T, 0.16, 7);
        } else if (k === 1) {
          mb.cbox(x, 0.18, z, 0.7, 0.9, 0.7);
          mb.use(pal[1], M.PLAIN).cbox(x + 0.15, 1.08, z, 1.3, 0.35, 0.5, 'xXyYzZ');
          mb.use(pal[2], M.PLAIN).cbox(x - 0.1, 1.43, z + 0.05, 0.4, 1.2, 0.4);
        } else if (k === 2)
          lathe(
            mb,
            x,
            0.18,
            z,
            [
              [0.3, 0],
              [0.75, 0.6],
              [0.6, 1.2],
              [0.2, 1.7],
              [0.35, 2],
              [0.1, 2.4],
            ],
            12,
          );
        else if (k === 3)
          for (let i = 0; i < 5; i++)
            mb.cbox(x - 0.7 + i * 0.35, 0.18, z, 0.12, 1 + Math.sin(i * 1.1) * 0.5 + i * 0.25, 1.1 - i * 0.12);
        else {
          mb.sphere(x, 0.95, z, 0.78, 14, 10);
        }
      },
      r,
    );
    if (!lod)
      for (const v of P.vols)
        if (v.z1 < zf - 2.5 && r.uint() >= 0)
          S.some({ x0: v.x0 + 0.3, x1: v.x1 - 0.3, z0: v.z1 + 0.5, z1: zf }, 1, 1.8, 1.8, (x, z) =>
            tree(S, x, 0, z, 3.6, { kind: 'pine' }, Q, lod),
          );
    for (const v of P.vols) if (v.z1 < zf - 2.5) S.area(v.x0, v.z1, v.x1, zf, 'gravel');
    const Fz = front(S, zf);
    terrace(S, { ...Fz, z1: Math.min(Fz.z1, Fz.z0 + 3) }, { y: 0, min: 4, thex: 0xf6f3ea });
    green(S, { ...Fz, z0: Fz.z1 - 1.2 }, { trees: 0.7, kind: r.pick(['pine', 'round', 'column']) });
    litter(S, Fz, 0, { people: 3, bikes: 1 });
    service(S, P.q, 2);
    S.finish({
      ground: r.pick(['stone', 'concrete', 'gravel', 'grass']),
      fence: r.chance(0.3) ? 'plaster' : false,
      h: 1.4,
    });
  },
);

// ------------------------------------------------------------------------------------------------ 14 grain silos turned into flats and a lookout cafe
const silo = make(
  {
    id: 'wf_silo',
    zh: '筒仓改造',
    zones: { WATERFRONT: 0.5, PORT: 0.4, RESORT: 0.2 },
    w: [15, 56],
    d: [15, 52],
    floors: [5, 15],
    floorH: 3.1,
  },
  (b, r) => {
    const hex = vary(r, r.pick([0xe3e6e6, 0xede7db, 0xd9d4cc, 0xe9d9c3]), 0.03),
      roof = 0xc3ccd2,
      q = seat(b, r, { side: [1.4, 4], front: [2.8, 7], back: [1.4, 4], W: 42, D: 28, k: 0.6 }),
      R0 = r.f(4, 5.6),
      nx = clamp(Math.round(wx(q) / (R0 * 2)), 1, 5),
      nz = clamp(Math.round(dz(q) / (R0 * 2)), 1, 2),
      R = Math.min(wx(q) / nx / 2, dz(q) / nz / 2, 6),
      g = 4.2,
      H = g + (b.floors - 1) * 3.1,
      cx = mid(q),
      z1 = q.z1 - 0.8,
      L = nx * 2 * R,
      D = nz * 2 * R,
      bx = { x0: cx - L / 2, x1: cx + L / 2, z0: z1 - D, z1 },
      head = b.floors > 5,
      k = head ? 3.6 : 0;
    const vols = [
      V({ x0: bx.x0 - 0.4, x1: bx.x1 + 0.4, z0: bx.z0 - 0.3, z1: bx.z1 + 0.8 }, 0, g, {
        hex: 0xcfd6da,
        roof,
        mats: { f: M.CONCRETE, b: M.WIN_SMALL, l: M.STORE_GLASS, r: M.STORE_GLASS },
        far: { f: M.STORE_GLASS, b: M.WIN_SMALL, l: M.STORE_GLASS, r: M.STORE_GLASS },
        bay: 4,
        floorH: g,
        on: true,
        edge: { kind: 'plain', h: 0.5 },
      }),
      V(bx, g, H, { hex, roof, own: 2, on: true, mats: M.CONCRETE }),
    ];
    if (head)
      vols.push(
        V({ x0: bx.x0 + R * 0.5, x1: bx.x1 - R * 0.5, z0: bx.z0 + R * 0.45, z1: bx.z1 - R * 0.45 }, H, H + k, {
          hex: 0xd3e6f2,
          roof,
          mats: M.CURTAIN_GRID,
          bay: 2.2,
          floorH: k,
          on: true,
          edge: { kind: 'plain', h: 0.35 },
        }),
      );
    const c2 = r.pick([0x5f9fd0, 0xe5836a, 0x4fa08a, 0xf2b33c, 0x7f93c4]);
    return {
      hex,
      roof,
      fac: FAR.PUNCHED,
      vols,
      R,
      nx,
      nz,
      bx,
      g,
      H,
      c2,
      c3: mixHex(c2, 0xffffff, 0.5),
      paint: r.pick(['wave', 'wave', 'band', 'none']),
      ph: r.f(0, 6),
      head: head ? vols[2] : null,
    };
  },
  (S, P, mb, lod) => {
    const { r, b } = S,
      { R, nx, nz, bx, g, H } = P,
      seg = [16, 10, 8][lod],
      base = P.vols[0],
      fr = r.pick([INK, 0xe5836a, 0x3f7f8f]);
    let acc = 0;
    const lit = r.i(0, 1);
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const x = bx.x0 + R + i * 2 * R,
          z = bx.z0 + R + j * 2 * R,
          h = H + ((i * 3 + j * 5 + (b.seed & 7)) % 3) * 0.18 * (P.head ? 0 : 6);
        mb.setSeed(b.seed + i * 5 + j);
        for (let k = 0; k < seg; k++) {
          const a0 = (k / seg) * TAU,
            a1 = ((k + 1) / seg) * TAU,
            am = (a0 + a1) / 2,
            ux = Math.cos(am),
            uz = Math.sin(am),
            hid =
              (ux > 0.72 && i < nx - 1) || (ux < -0.72 && i > 0) || (uz > 0.72 && j < nz - 1) || (uz < -0.72 && j > 0);
          if (hid) continue;
          const p = [x + Math.cos(a1) * R, z + Math.sin(a1) * R],
            q = [x + Math.cos(a0) * R, z + Math.sin(a0) * R],
            u = acc + k,
            W = (k + lit) % 2 === 0;
          const cutY =
              P.paint === 'none'
                ? g
                : P.paint === 'band'
                  ? g + (H - g) * 0.35
                  : g +
                    Math.round(((H - g) * (0.36 + 0.2 * Math.sin(u * 0.55 + P.ph) + 0.08 * Math.sin(u * 1.3))) / 3.1) *
                      3.1,
            Y = clamp(cutY, g, H - 3.1);
          for (const [y0, y1, c] of [
            [g, Y, u % 5 === 2 ? P.c3 : P.c2],
            [Y, h, P.hex],
          ]) {
            if (y1 - y0 < 0.2) continue;
            if (W && lod < 2) mb.facade(...p, ...q, y0, y1, M.WIN_PUNCHED, 2, 3.1, c);
            else if (lod > 1) mb.facade(...p, ...q, y0, y1, M.WIN_PUNCHED, 3, 3.1, c);
            else mb.use(c, M.CONCRETE).quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]);
          }
        }
        const ring = Array.from({ length: seg }, (_, k) => [
          x + Math.cos((k / seg) * TAU) * R,
          z + Math.sin((k / seg) * TAU) * R,
        ]);
        mb.use(P.roof, M.ROOF_FLAT).poly(ring, h);
        if (!lod) {
          mb.use(mixHex(P.hex, 0xffffff, 0.4), M.CONCRETE);
          sweep(
            mb,
            [...ring].reverse(),
            [
              [-0.25, 0],
              [-0.25, 0.4],
              [-0.02 - (i % 2) * 0.03 - j * 0.015, 0.4],
              [-0.02 - (i % 2) * 0.03 - j * 0.015, 0],
            ],
            { closed: true, y: h },
          );
        }
        acc += seg;
        if (!lod && i < nx - 1 && j === nz - 1) {
          const X = x + R,
            Z = z + R * 0.62;
          for (let y = g; y < H - 3; y += 6.2)
            balcony(
              mb,
              X - R * 0.42,
              X + R * 0.42,
              Z,
              y + 0.3,
              { depth: Math.min(R * 0.42, 1.6), rail: 'bars', hex: fr },
              lod,
            );
        }
      }
    if (P.head && lod < 2) {
      const v = P.head;
      if (!lod) {
        mb.use(fr, M.PLAIN);
        for (const y of [v.y0 + 0.02, v.y1 - 0.4])
          for (const s of 'frbl')
            onSide(mb, v, s, (L) =>
              mb.box(0.02, y, 0, L - 0.02, y + 0.3, s === 'f' || s === 'b' ? 0.16 : 0.13, 'xXyYZ'),
            );
      }
      roofClutter(
        mb,
        v.x0,
        v.z0,
        v.x1,
        v.z1 - (dz(v) > 3.2 ? 2.1 : 0),
        v.y1,
        r,
        { density: 0.4, home: false, house: false },
        lod,
      );
      /* the strip in front carries the sign */ if (!lod) {
        const w = Math.min(wx(v) * 0.8, 6);
        roofSign(mb, mid(v), v.z1 - 0.8, v.y1, w, { slot: r.pick([59, 56, 74]), hex: 0xf4f1ea, legs: 0.5 }, r, lod);
      }
    }
    const f = S.face(base, 'f'),
      L = f.L,
      n = Math.max(2, Math.round(L / 2.4)),
      dx = L * r.pick([0.3, 0.5, 0.7]);
    S.steps(base.x0 + dx, 2.4, S.Z - base.z1);
    f.entry(dx, 2, 2.5, { hex: fr, canopy: 1.5, canopyHex: fr });
    f.board(dx, 3.16, 2.6, 0.62, r.pick([...SIGN.cafe, ...SIGN.office]), { hex: 0xf4f1ea });
    for (let i = 0; i < n; i++)
      f.glass((L * i) / n + 0.1, (L * (i + 1)) / n - 0.1, 0.05, 3.5, {
        n: 1,
        ny: 1,
        hex: fr,
        glass: i % 3 ? 'store' : 'display',
      });
    S.face(base, 'b').life(5, { doors: 2 });
    const F = front(S, base.z1);
    terrace(S, { ...F, z1: Math.min(F.z1, F.z0 + 4) }, { lights: true });
    S.some(
      { x0: -S.X + 0.5, x1: S.X - 0.5, z0: base.z1 + 0.5, z1: S.Z - 0.5 },
      1,
      2,
      2,
      (x, z) => {
        if (lod) return;
        mb.use(0xd3d8da, M.CONCRETE).cbox(x, 0, z, 1.6, 0.3, 1.6);
        mb.use(P.c2, M.PLAIN).cyl(x, 0.3, z, 0.12, 1.1, 8);
        mb.cyl(x, 1.4, z, 0.15, 0.9, 10, { r1: 0.85, cap: false });
        mb.cyl(x, 2.3, z, 0.85, 0.35, 10, { cap: false });
        mb.use(mixHex(P.c2, 0x3a4660, 0.3), M.PLAIN).cyl(x, 2.0, z, 0.5, 0.001, 10);
      },
      r,
    );
    green(S, { ...F, z0: F.z1 - 1.2 }, { trees: 0.8 });
    litter(S, F, 3, { people: 3, bikes: 1 });
    service(S, base);
    S.finish({ ground: r.pick(['concrete', 'setts', 'gravel']) });
  },
);

// ------------------------------------------------------------------------------------------------ 15 block of flats by the water: rounded balconies above shops
const tower = make(
  {
    id: 'wf_tower',
    zh: '水岸塔楼',
    zones: { WATERFRONT: 1, RES_HIGH: 0.2 },
    w: [17, 72],
    d: [17, 62],
    floors: [9, 19],
    floorH: 3.15,
    int: [0.3, 1],
  },
  (b, r) => {
    const hex = vary(r, r.pick([0xf4f1ea, 0xe3e8ec, 0xf2e4d0, 0xd8e2ea]), 0.02),
      hex2 = vary(r, r.pick([0xb98a5e, 0x7f93a8, 0xc98468, 0x9cc7ea, 0x6fa8a0]), 0.03),
      roof = vary(r, r.pick(ROOFS), 0.02),
      q = seat(b, r, { side: [2, 6], front: [3, 8], back: [2, 6], W: 32, D: 22, k: 0.5 }),
      fh = 3.15,
      g = 4.3,
      pf = r.i(1, 2),
      pH = g + (pf - 1) * 3.6,
      H = pH + (b.floors - pf) * fh,
      bd = 1.35,
      X = b.w / 2 - 1,
      Z = b.d / 2,
      up = geo(b),
      pod = {
        x0: Math.max(-X, q.x0 - r.f(0.5, 9)),
        x1: Math.min(X, q.x1 + r.f(0.5, 9)),
        z0: Math.max(-Z + 1, q.z0 - r.f(0.2, 5)),
        z1: Math.min(Z - Math.max(1.4, up.up ? up.sd + 0.3 : 0), q.z1 + r.f(0.4, 2)),
      },
      t = {
        x0: Math.max(q.x0, pod.x0 + bd + 0.3),
        x1: Math.min(q.x1, pod.x1 - bd - 0.3),
        z0: Math.max(q.z0, pod.z0 + bd + 0.3),
        z1: Math.min(q.z1, pod.z1 - bd - 0.3),
      };
    const corners = r.pick([
        ['fl', 'fr', 'br', 'bl'],
        ['fr', 'bl'],
        ['fl', 'fr'],
        ['fl', 'br'],
      ]),
      rr = Math.min(wx(t), dz(t)) * r.f(0.22, 0.42),
      box = V(t, pH, H, {
        hex,
        roof,
        mats: { f: M.BALCONY_GLASS, b: M.BALCONY_GLASS, l: M.BALCONY_GLASS, r: M.BALCONY_GLASS },
        bay: 3.4,
        floorH: fh,
        own: true,
        on: true,
      });
    return {
      hex,
      hex2,
      roof,
      fac: FAR.BALCONY,
      vols: [
        V(pod, 0, pH, {
          hex: vary(r, r.pick([0xe9d9c3, 0xc98468, 0xdfe6ea, 0xd3d8d8]), 0.03),
          roof,
          mats: { f: r.pick([M.TILE_SMALL, M.STONE, M.BRICK]), b: M.WIN_SMALL, l: M.WIN_PUNCHED, r: M.WIN_PUNCHED },
          far: { f: M.STORE_GLASS, b: M.WIN_SMALL, l: M.WIN_PUNCHED, r: M.WIN_PUNCHED },
          bay: 4,
          floorH: pf > 1 ? pH / 2 : g,
          on: true,
          edge: { kind: 'rail', rail: 'glass', h: 1.1 },
        }),
        box,
      ],
      t,
      corners,
      rr,
      bd,
      fh,
      H,
      pH,
      pf,
      rail: r.pick(['glass', 'glass', 'solid']),
      rot: r.i(2, 5),
      wob: r.chance(0.45),
      crown: r.pick(['crown', 'pent', 'pent']),
    };
  },
  (S, P, mb, lod) => {
    const { r, b } = S,
      { t, H, pH, fh } = P,
      [pod] = P.vols,
      f = S.face(pod, 'f'),
      L = f.L,
      fr = r.pick([INK, 0xf4f4f0, STEEL]),
      n = Math.max(2, Math.round(L / 4.4)),
      en = Math.floor(n / 2),
      shop = [...SIGN.cafe, ...SIGN.dine, ...SIGN.shop],
      u = r.i(0, 9);
    for (let i = 0; i < n; i++) {
      const a = (L * i) / n + 0.25,
        e = (L * (i + 1)) / n - 0.25,
        m = (a + e) / 2;
      if (i === en) {
        S.steps(pod.x0 + m, 2.6, S.Z - pod.z1);
        f.entry(m, 2.2, 2.7, { hex: fr, canopy: 1.6, canopyHex: P.hex2, over: 0.5 });
      } else {
        f.glass(a, e, 0.03, 3.1, { hex: fr });
        f.board(m, 3.25, Math.min(3.2, e - a), Math.min(3.2, e - a) / 4, shop[(u + i) % shop.length], { d: 0.14 });
        S.claim(pod.x0 + a, pod.z1, pod.x0 + a + 1.2, pod.z1 + 0.9);
      }
      if (P.pf > 1) f.win(m, 4.8, Math.min(3.4, e - a - 0.2), 2, { kind: 'grid', nx: 3, ny: 1, hex: fr, sill: false });
    }
    S.face(pod, 'b').life(6, { doors: 2 });
    for (const s of 'lr') S.face(pod, s).life(2, { doors: 0 });
    if (lod > 1) {
      const n = clamp(Math.round((H - pH) / 9), 2, 5);
      for (let i = 1; i <= n; i++) {
        const y = lerp(pH, H, i / n) + (i === n ? 0.4 : 0);
        mb.use(i % 2 ? mixHex(P.hex, 0xffffff, 0.3) : P.hex2, M.PLASTER).box(
          t.x0 - 1.2,
          y - 1.5,
          t.z0 - 1.1,
          t.x1 + 1.2,
          y,
          t.z1 + 1.2,
          'xXyYzZ',
        );
      }
    }
    if (lod < 2) {
      const seg = lod ? 2 : 5,
        poly = roundedCorner(t, P.rr, P.corners, seg),
        N = Math.round((H - pH) / fh);
      mb.setSeed(b.seed);
      mb.prism(poly, pH, H, { top: false, sideMat: M.WIN_DOUBLE, sideHex: P.hex, bay: 3.2, floorH: fh });
      const ring = (i) => {
        const k = P.wob ? 0.25 * Math.sin(i * 0.8 + P.rot) + 0.05 : i % P.rot === 0 ? 0.18 : 0,
          o = P.bd + k;
        return roundedCorner(
          { x0: t.x0 - o, x1: t.x1 + o, z0: t.z0 - o * 0.9, z1: t.z1 + o },
          P.rr + o * 0.8,
          P.corners,
          seg,
        );
      };
      if (lod) {
        for (let i = 1; i <= N; i += 2)
          mb.use(i % 4 === 1 ? P.hex2 : mixHex(P.hex, 0xffffff, 0.3), M.PLASTER).prism(
            ring(i),
            pH + i * fh - 0.3,
            pH + i * fh,
            { bottom: true },
          );
      } else
        for (let i = 1; i <= N; i++) {
          const y = pH + i * fh,
            p = ring(i),
            c = i % P.rot === 0 && !P.wob ? P.hex2 : mixHex(P.hex, 0xffffff, 0.35);
          mb.use(c, M.PLASTER).prism(p, y - 0.24, y + 0.02, { bottom: i < 7 || i === N });
          if (i === N) continue;
          const C = p.reduce((a, q) => [a[0] + q[0] / p.length, a[1] + q[1] / p.length], [0, 0]),
            inn = p.map(([x, z]) => [C[0] + (x - C[0]) * 0.988, C[1] + (z - C[1]) * 0.988]);
          mb.use(P.rail === 'glass' ? 0xb9d9ea : c, P.rail === 'glass' ? M.GLASS : M.PLASTER).prism(
            inn,
            y + 0.02,
            y + (P.rail === 'glass' ? 1.05 : 0.85),
            { top: false },
          );
          if (P.rail !== 'glass' || i < 5) {
            mb.use(P.rail === 'glass' ? 0xc9d2d8 : mixHex(c, 0xffffff, 0.3), M.PLAIN);
            sweep(
              mb,
              [...inn].reverse(),
              [
                [0.03, 0],
                [-0.05, 0],
                [-0.05, 0.05],
                [0.03, 0.05],
                [0.03, 0],
              ],
              { closed: true, y: y + (P.rail === 'glass' ? 1.05 : 0.85) },
            );
          }
        }
      const y = H + 0.02,
        i = 2.6,
        c = { x0: t.x0 + i, x1: t.x1 - i, z0: t.z0 + i, z1: t.z1 - i };
      if (wx(c) > 5 && dz(c) > 4) {
        mb.use(P.hex, M.PLASTER);
        mb.facadeBox(
          c.x0,
          c.z0,
          c.x1,
          c.z1,
          y,
          y + 3.4,
          P.crown === 'pent' ? M.CURTAIN_GRID : M.LOUVER,
          2.6,
          3.4,
          P.crown === 'pent' ? 0xc9e4f4 : 0xd3dade,
        );
        parapet(mb, c, y + 3.4, { kind: 'plain', h: 0.4, hex: P.hex, roof: P.roof }, lod);
        roofClutter(mb, c.x0, c.z0, c.x1, c.z1, y + 3.4, r, { density: 0.7, home: false, big: false }, lod);
      } else roofClutter(mb, t.x0, t.z0, t.x1, t.z1, y, r, { density: 0.5 }, lod);
    }
    for (const q of [
      { x0: pod.x0, x1: t.x0 - P.bd - 0.4 },
      { x0: t.x1 + P.bd + 0.4, x1: pod.x1 },
    ])
      if (wx(q) > 2.6) {
        const z0 = pod.z0 + 0.6,
          z1 = pod.z1 - 0.6;
        if (r.chance(0.6)) {
          plantBed(mb, q.x0 + 0.6, z0, q.x1 - 0.4, z1, pH, { trees: Math.round((z1 - z0) / 4), h: [2.4, 3.4] }, r, lod);
        } else if (!lod) seats(mb, q.x0 + 0.5, z0, q.x1 - 0.4, z1, pH, {}, r);
        else r.uint();
      }
    const R = front(S, pod.z1);
    terrace(S, { ...R, z1: Math.min(R.z1, R.z0 + 2.8) }, { y: 0, min: 2.6 });
    green(S, { ...R, z0: R.z1 - 1.2 }, { trees: 0.8, h: [2.8, 4.2] });
    const B = { x0: -S.X + 0.5, x1: S.X - 0.5, z0: -S.Z + 0.4, z1: pod.z0 - 0.4 };
    S.some(B, 4, 1.7, 1.7, (x, z) => tree(S, x, 0, z, r.f(3.4, 5.4), {}, r, lod), r);
    litter(S, R, 0, { people: 4, bikes: 2 });
    service(S, pod, 2);
    S.finish({ ground: r.pick(['paving', 'plaza', 'stone']) });
  },
);

// ------------------------------------------------------------------------------------------------ 16 food hall under glazed vaults
const hall = make(
  {
    id: 'wf_foodhall',
    zh: '码头美食厅',
    zones: { WATERFRONT: 0.6, RESORT: 0.6, PORT: 0.35 },
    w: [15, 74],
    d: [16, 64],
    floors: [1, 2],
    floorH: 6,
  },
  (b, r) => {
    const hex = vary(r, r.pick([...BRICK, 0xf4f1ea, 0x5f8f8a]), 0.03),
      steel = r.pick([0x3f7f6f, INK, 0xf4f4f0, 0x5b7fb0]),
      roof = vary(r, r.pick([0x9fb4c4, 0x7f93a8, 0x9dbfa2, 0xb5c0c8]), 0.03),
      q = seat(b, r, { side: [1, 3.4], front: [3.4, 10], back: [1.4, 4], W: 64, D: 54 }),
      n = clamp(Math.round(wx(q) / r.f(9, 13)), 1, 5),
      y = 4.6 + (b.floors > 1 ? 2.2 : 0),
      P = split(q, n, r, 0),
      big = n !== 2 ? Math.floor(n / 2) : -1,
      form = r.pick(['vault', 'vault', 'gable']);
    const vols = P.map((p, i) => {
      const h = y + (i === big && n > 1 ? 1.6 : 0) + i * 0.02,
        rise = (wx(p) / 2) * (form === 'vault' ? 0.62 : 0.55);
      return V({ ...p, z0: p.z0 + (i % 2) * 0.16, z1: p.z1 - (i % 2) * 0.34 }, 0, h, {
        hex,
        roof,
        mats: { f: -1, b: M.BRICK, l: M.BRICK, r: M.BRICK },
        far: { f: -1, b: M.WIN_INDUSTRIAL, l: M.WIN_ARCH, r: M.WIN_ARCH },
        bay: 4,
        floorH: h,
        top:
          form === 'vault'
            ? {
                k: 'barrel',
                rise,
                axis: 'z',
                hex: i % 2 === (n > 1 ? 1 : 0) ? 0xb9dcec : roof,
                mat: i % 2 === (n > 1 ? 1 : 0) ? M.GLASS_ROOF : M.ROOF_METAL,
                over: 0,
                wall: 0xb5d8f2,
              }
            : { k: 'coped', rise, axis: 'z', hex: roof, mat: M.ROOF_METAL },
      });
    });
    return { hex, roof, fac: FAR.PLAIN, vols, q, steel, form, big };
  },
  (S, P, mb, lod) => {
    const { r, q: Q } = S,
      { steel } = P,
      eat = [...SIGN.eat, ...SIGN.dine, ...SIGN.cafe],
      u = r.i(0, 9);
    const en = Math.max(0, P.big);
    P.vols.forEach((v, i) => {
      const f = S.face(v, 'f'),
        L = f.L,
        x0 = 0.9,
        x1 = L - 0.9,
        h = v.y1 - 1;
      pierced(f, x0, x1, h, v.hex, M.BRICK);
      bay(S, f, x0, x1, h, 6, {
        wall: 0xf2e6d0,
        floor: 0xd8d2c6,
        frame: null,
        pat: M.STORE_GLASS,
        inside: (m, y) => {
          const C = [0xe5522f, 0xf2b33c, 0x3f9a78, 0x5b8fd0, 0xd8688a, 0xf4f1ea],
            k = Math.max(1, Math.floor((x1 - x0) / 2.6)),
            w = (x1 - x0) / k;
          for (let j = 0; j < k; j++) {
            const a = x0 + j * w + 0.12,
              e = a + w - 0.24,
              c = Q.pick(C);
            m.use(c, M.PLAIN).box(a, y, -5.2, e, y + 1.05, -4.4, 'xXYZ');
            m.use(0xf4f1ea, M.EMISSIVE, 60).box(a, y + 2.4, -5.3, e, y + 3.0, -4.6, 'xXyYZ');
            m.sign('h', eat[(u + j + i * 3) % eat.length], (a + e) / 2, y + 2.7, -4.57, Math.min(2.2, e - a - 0.1));
          }
          for (let j = 0; j < k; j++) {
            if (w > 2.1) picnic(m, x0 + (j + 0.5) * w, y, -2.2);
          }
          const p = Math.max(2, Math.round((x1 - x0) / 2.2));
          m.use(steel, M.PLAIN);
          for (let j = 0; j <= p; j++) {
            const x = clamp(lerp(x0, x1, j / p), x0 + 0.07, x1 - 0.07);
            m.box(x - 0.07, y, -0.16, x + 0.07, h - 0.02, 0.06, 'xXzZ');
          }
          m.box(x0 + 0.02, 2.95, -0.12, x1 - 0.02, 3.09, 0.03, 'yYzZ');
          for (let j = 0; j < p; j++) {
            const a = lerp(x0, x1, j / p) + 0.09,
              e = lerp(x0, x1, (j + 1) / p) - 0.09;
            if (h > 3.6) pane2(m, a, 3.1, e, h - 0.02, -0.05);
          }
        },
      });
      S.claim(v.x0 + L / 2 - 1.3, v.z1, v.x0 + L / 2 + 1.3, v.z1 + 1.5);
      if (i === en) S.steps(mid(v), 3, S.Z - v.z1);
      f.board(L / 2, h + 0.12, Math.min(L - 1.6, 3), 0.75, eat[(u + i * 5) % eat.length], { hex: 0xf4f1ea, d: 0.14 });
      if (P.form === 'vault' && !lod)
        f.run((m) => {
          const R = v.top.rise,
            W = L / 2;
          m.use(steel, M.PLAIN);
          for (let j = 1; j < 6; j++) {
            const x = -W + (j * L) / 6,
              hh = R * Math.sqrt(Math.max(0, 1 - (x / W) ** 2));
            m.box(W + x - 0.05, v.y1, 0, W + x + 0.05, v.y1 + hh - 0.05, 0.08, 'xXZ');
          }
          m.box(W - W * 0.88, v.y1 + R * 0.4, 0, W + W * 0.88, v.y1 + R * 0.4 + 0.1, 0.05, 'yYZ');
          const A = Array.from({ length: 15 }, (_, j) => {
            const a = (Math.PI * j) / 14;
            return [W - Math.cos(a) * (W - 0.1), v.y1 + 0.02 + Math.sin(a) * (R - 0.08), 0.06];
          });
          m.tube(A, 0.13, 5);
          if (i === en) {
            m.use(0xf4f4f0, M.PLAIN);
            m.box(W - 0.75, v.y1 + R * 0.4 - 0.6, 0.09, W + 0.75, v.y1 + R * 0.4 + 0.9, 0.24, 'xXyYZ');
            disc(m.use(0xfbf6e4, M.EMISSIVE, 70), W, v.y1 + R * 0.4 + 0.15, 0.27, 0.62, 16);
            m.use(INK, M.PLAIN);
            m.box(W - 0.03, v.y1 + R * 0.4 + 0.15, 0.3, W + 0.03, v.y1 + R * 0.4 + 0.65, 0.3, 'Z');
            m.box(W, v.y1 + R * 0.4 + 0.12, 0.33, W + 0.36, v.y1 + R * 0.4 + 0.18, 0.33, 'Z');
          }
        });
      for (const s of 'lr') {
        const w = S.face(v, s),
          k = Math.max(1, Math.round(w.L / 4));
        if (w.room > 0.25) {
          w.row(k, 0.9, 1.9, Math.min(3, v.y1 - 1.6), { kind: 'arch', hex: steel, nx: 3 });
          w.life(2, { doors: 1 });
        }
        w.bar(0.02, 0.5, 0xcfc9be, 0.06, M.STONE);
      }
      const k = S.face(v, 'b');
      k.gateDoor(L * 0.3, 0, 2.4, 2.8, { kind: 'roller', hex: 0xc3ccd2 });
      k.life(5);
      if (!lod && P.form !== 'vault') {
        roofLights(S, v, 4);
        ridgeThings(S, v, 'vents');
      }
    });
    const R = front(S, P.q.z1),
      D = dz(R);
    if (D > 6)
      S.some(
        { ...R, z0: R.z1 - 2.6 },
        3,
        2.6,
        2.2,
        (x, z) => {
          if (lod) return;
          const c = Q.pick(ACC);
          mb.use(0xb98a5e, M.WOOD).box(x - 1, 0, z - 0.5, x + 1, 0.95, z + 0.5, 'xXzZY');
          for (const e of [-1.05, 1.05]) for (const t of [-0.7, 0.7]) mb.cbox(x + e, 0, z + t, 0.07, 2.2, 0.07, 'xXzZ');
          awning(mb, x - 1.2, x + 1.2, 2.6, z - 0.95, { depth: 1.9, drop: 0.4, hex: c, rods: false });
        },
        r,
      );
    terrace(
      S,
      { ...R, z1: Math.min(R.z1, R.z0 + 5) },
      { lights: true, y: 0, ...(r.chance(0.5) ? { bench: true, tables: false } : {}) },
    );
    green(S, { ...R, z0: R.z1 - 1.1 }, { trees: 0.7 });
    litter(S, R, 3, { people: 5, bikes: 2, kinds: ['barrels', 'crates', 'bollard'] });
    service(S, P.q);
    S.finish({ ground: r.pick(['setts', 'brick', 'stone']) });
  },
);
function pane2(mb, x0, y0, x1, y1, z) {
  mb.use(0xb5d8f2, M.GLASS).box(x0, y0, z, x1, y1, z, 'Z');
}

// ================================================================================================ the fishing village below the cliff (style 'fishing')
const FISH = { style: 'fishing', zones: { POOR: 1, MIXED: 0.5, RES_LOW: 0.4, WATERFRONT: 0.3 } },
  WASH = [0x9cb8c8, 0xc9b79a, 0xd9cdb8, 0x8fb0a4, 0xe2c9a0, 0xb8c4c8, 0xd8a88c, 0xf0ece0, 0x86a6c0],
  TIN = [0x6f9fb8, 0xb5614c, 0x8fa88f, 0x9fb4c4, 0x7a8798, 0xc08a5a],
  TILE = [0x5f6f88, 0x4f6a72, 0x6b7484, 0x5a6a7e, 0xa0604f];
const hut = (b, r, o = {}) => seat(b, r, { side: [0.38, 1.2], front: [0.9, 3], back: [0.5, 2], ...o });
/** Net hung over a pole frame, x0..x1 at z, two sided. */
function netRack(mb, x0, x1, z, h, hex, q) {
  mb.use(0xa87650, M.WOOD);
  const n = Math.max(1, Math.round((x1 - x0) / 2.2));
  for (let i = 0; i <= n; i++) {
    const x = lerp(x0, x1, i / n);
    beam(mb, [x, 0, z - 0.45], [x, h + 0.12, z + 0.02], 0.08, 0.08, false);
    beam(mb, [x, 0, z + 0.45], [x, h + 0.12, z - 0.02], 0.075, 0.075, false);
  }
  beam(mb, [x0 - 0.2, h, z], [x1 + 0.2, h, z], 0.08, 0.08);
  const m = Math.max(3, Math.round((x1 - x0) / 0.8));
  for (const s of [-1, 1]) {
    for (let i = 0; i < m; i++) {
      if ((i * 7 + (z | 0)) % 6 === 5) continue;
      mb.use(mixHex(hex, i % 2 ? 0xffffff : 0x3a4660, 0.14), M.PLAIN);
      const f = (j) => 0.35 + 0.28 * Math.abs(Math.sin(j * 1.9 + z)),
        o = (y) => s * (0.09 + 0.45 * (1 - y / (h + 0.12))),
        a = lerp(x0, x1, i / m),
        e = lerp(x0, x1, (i + 1) / m),
        A = [
          [a, f(i), z + o(f(i))],
          [e, f(i + 1), z + o(f(i + 1))],
          [e, h + 0.05, z + o(h + 0.05)],
          [a, h + 0.05, z + o(h + 0.05)],
        ];
      mb.quad(...A);
      mb.quad(...[...A].reverse());
    }
  }
  mb.use(0xef8a4a, M.PLAIN);
  for (let i = 0; i < m; i += 2) mb.sphere(lerp(x0, x1, (i + 0.5) / m), 0.36, z + 0.5, 0.09, 5, 3);
}
/** Frame with split fish hanging in rows, x0..x1 at z. */
function fishRack(mb, x0, x1, z, q, h = 1.8) {
  mb.use(0xb98a5e, M.WOOD);
  const n = Math.max(1, Math.round((x1 - x0) / 2));
  for (let i = 0; i <= n; i++) for (const e of [-0.4, 0.4]) mb.cbox(lerp(x0, x1, i / n), 0, z + e, 0.07, h + 0.1, 0.07);
  for (const [y, e] of [
    [h - 0.08, -0.4],
    [h - 0.08, 0.4],
    [h - 0.75, -0.4],
    [h - 0.75, 0.4],
  ]) {
    mb.use(0xb98a5e, M.WOOD).box(x0, y - 0.025, z + e - 0.055, x1, y + 0.025, z + e - 0.045 + 0.02, 'yYzZ');
    const m = Math.floor((x1 - x0 - 0.3) / 0.27);
    for (let i = 0; i < m; i++) {
      if (q.chance(0.12)) continue;
      const x = x0 + 0.2 + i * 0.27,
        l = q.f(0.3, 0.42),
        c = q.pick([0xd8c0a0, 0xc9b8a8, 0xb9c4cc, 0xe2b48c]),
        Z = z + e + 0.06;
      mb.use(c, M.PLAIN);
      const P = [
        [x, y - 0.03, Z],
        [x - 0.07, y - l * 0.45, Z],
        [x, y - l, Z],
        [x + 0.07, y - l * 0.45, Z],
      ];
      mb.quad(...P);
      mb.quad(...[...P].reverse());
    }
  }
}
/** Trays of small fish on trestles. */
function trays(mb, x, z, w, d, q) {
  mb.use(0xb98a5e, M.WOOD);
  for (const e of [-1, 1]) mb.cbox(x + e * (w / 2 - 0.1), 0, z, 0.08, 0.7, d - 0.1, 'xXzZ');
  mb.cbox(x, 0.7, z, w, 0.07, d, 'xXyYzZ');
  const n = Math.max(1, Math.round(w / 0.7));
  for (let i = 0; i < n; i++)
    mb.use(q.pick([0xd9d8d0, 0xe2c9a0, 0xc9ced2, 0xe5b090]), M.GRAVEL).cbox(
      x - w / 2 + (w * (i + 0.5)) / n,
      0.77,
      z,
      w / n - 0.08,
      0.035,
      d - 0.12,
    );
}
/** Pole mast with a line of coloured flags or squid drying. */
const flags = (S, a, c, h) => {
  const { mb, lod, q } = S;
  if (lod) return;
  mb.use(0xe9ecee, M.PLAIN).tube(
    [
      [a[0], h, a[1]],
      [lerp(a[0], c[0], 0.5), h - 0.35, lerp(a[1], c[1], 0.5)],
      [c[0], h, c[1]],
    ],
    0.012,
    3,
  );
  const L = Math.hypot(c[0] - a[0], c[1] - a[1]),
    n = Math.floor(L / 0.5),
    dx = (c[0] - a[0]) / L,
    dzz = (c[1] - a[1]) / L;
  for (let i = 1; i < n; i++) {
    const t = i / n,
      x = lerp(a[0], c[0], t),
      z = lerp(a[1], c[1], t),
      y = h - 1.4 * t * (1 - t),
      P = [
        [x - dx * 0.15, y - 0.03, z - dzz * 0.15],
        [x, y - 0.42, z],
        [x + dx * 0.15, y - 0.03, z + dzz * 0.15],
      ];
    mb.use(q.pick(SEA), M.PLAIN).tri(...P);
    mb.tri(P[2], P[1], P[0]);
  }
  S.mast(a[0], a[1], h + 0.1);
  S.mast(c[0], c[1], h + 0.1);
};
const KIT = ['buoys', 'crates', 'rope', 'pots', 'crates', 'buoys'];
/** Walls of old timber houses: worn windows, pipes, condensers. */
function oldWalls(S, v, { fh = 2.8, bays = 2.3, from = 0, doors = 1 } = {}) {
  const q = S.r,
    fr = q.pick([0xc9d2d8, 0x8f6a4a, 0x9fa8b2]);
  for (const s of 'lr') {
    const g = S.face(v, s);
    if (g.room < 0.12 || g.L < 2) continue;
    for (let i = from; i < Math.round((v.y1 - v.y0) / fh); i++)
      if (g.room > 0.2) g.row(Math.max(1, Math.round(g.L / 4)), v.y0 + i * fh + 1, 1, 1, { hex: fr });
    g.life(4, { doors: 0 });
  }
  const k = S.face(v, 'b');
  if (k.room > 0.2 && k.L > 2) {
    k.life(3, { doors });
    for (let i = from; i < Math.round((v.y1 - v.y0) / fh); i++)
      k.row(Math.max(1, Math.round(k.L / bays / 1.3)), v.y0 + i * fh + 1, 1.2, 1, { hex: fr });
  }
  return fr;
}

const funaya = make(
  { id: 'wf_fish_funaya', zh: '舟屋', ...FISH, w: [4.4, 13], d: [7.8, 22], floors: [2, 4], floorH: 2.7 },
  (b, r) => {
    const hex = vary(r, r.pick([...WOOD, 0x9cb8c8, 0xc9b79a]), 0.05),
      roof = vary(r, r.pick(TILE), 0.04),
      q = hut(b, r, { front: [0.6, 2], D: 14, k: 0.6 }),
      g = 2.75,
      H = g + (b.floors - 1) * 2.6,
      two = wx(q) > 8.6,
      ov = Math.min(0.3, (b.w - wx(q)) / 2 - 0.05),
      parts = two ? split(q, 2, r, 0.15) : [q],
      vols = [];
    parts.forEach((p, i) => {
      const h = H - (i && b.floors > 2 ? 2.6 : 0) + i * 0.06,
        c = i ? vary(r, r.pick(WASH), 0.04) : hex,
        o = { hex: c, roof };
      const pz = { ...p, z1: p.z1 - i * 0.7 };
      vols.push(
        V(pz, 0, g, {
          ...o,
          mats: { f: -1, b: M.WOOD, l: M.WOOD, r: M.WOOD },
          far: { f: -1, b: M.WOOD, l: M.WOOD, r: M.WOOD },
          low: true,
        }),
      );
      vols.push(
        V(pz, g, h, {
          ...o,
          on: true,
          mats: M.WOOD,
          far: { f: M.WIN_DOUBLE, b: M.WIN_DOUBLE, l: M.WOOD, r: M.WOOD },
          bay: 2.2,
          floorH: 2.6,
          top: {
            k: 'gable',
            rise: Math.max(1, wx(p) * 0.27),
            axis: 'z',
            over: two ? 0.04 : Math.max(0.05, ov),
            hex: roof,
            gable: c,
            gableMat: M.WOOD,
            ridge: true,
          },
        }),
      );
    });
    return { hex, roof, fac: FAR.HOUSE, vols, q, g, edge: 0.05 };
  },
  (S, P, mb, lod) => {
    const { r, q: Q } = S,
      { g } = P,
      fr = r.pick([0xc9d2d8, 0x8f6a4a, 0xf4f4f0]);
    P.vols.forEach((v, i) => {
      const f = S.face(v, 'f'),
        L = f.L;
      if (v.low) {
        const w = clamp(L * r.f(0.55, 0.66), 2, 3.8),
          left = r.chance(0.5),
          x0 = left ? 0.3 : L - 0.3 - w,
          x1 = x0 + w,
          h = 2.4;
        pierced(f, x0, x1, h, v.hex, M.WOOD);
        bay(S, f, x0, x1, h, Math.min(6, dz(v) - 0.6), {
          wall: 0xbfa582,
          floor: 0x9fb0b8,
          frame: 0x7d5f45,
          lit: 12,
          pat: M.SHUTTER,
          inside: (m, y) => {
            const l = Math.min(5, dz(v) - 1.4);
            hull(m, (x0 + x1) / 2, y + 0.25, -l / 2 - 0.3, l, Math.min(1.6, w - 0.8), 0.62, Q.pick(SEA), { yaw: HALF });
            m.use(0x7d5f45, M.WOOD);
            for (const e of [0.3, 0.7]) m.cbox((x0 + x1) / 2, y, -l * e - 0.3, w - 0.6, 0.2, 0.12, 'xXYzZ');
            m.use(0x4fa08a, M.MESH).box(x0 + 0.03, 1.1, -3.4, x0 + 0.03, 2.2, -0.6, 'X');
            for (let k = 0; k < 3; k++)
              m.use(0xef8a4a, M.PLAIN).sphere(x1 - 0.22, 1.9 - k * 0.12, -0.8 - k * 0.5, 0.16, 6, 4);
          },
        });
        if (i === 0) S.drive(v.x0 + (x0 + x1) / 2, Math.min(w, 2.6));
        S.claim(v.x0 + x0, v.z1, v.x0 + x1, S.Z);
        const dx = left ? (x1 + L) / 2 + 0.05 : x0 / 2 - 0.05;
        if (L - w > 1.35) {
          f.door(dx, 0.85, 2.05, { kind: 'lattice', hex: 0x8f6a4a });
        }
        oldWalls(S, v, { from: 1 });
        return;
      }
      const n = Math.round((v.y1 - g) / 2.6);
      for (let j = 0; j < n; j++) {
        const y = g + j * 2.6;
        if (j === 0 && L > 3 && f.room > 0.9 && r.chance(0.6)) {
          const d = Math.min(0.86, f.room - 0.17),
            w = L - 0.7;
          f.put(L / 2, y + 0.1, w, 2.3, d, (m, l) => {
            balcony(
              m,
              L / 2 - w / 2 + 0.05,
              L / 2 + w / 2 - 0.05,
              0,
              y + 0.3,
              { depth: d - 0.05, rail: 'wood', h: 0.85, slab: 0xa87650 },
              l,
            );
            if (l) return;
            for (const e of w > 4 ? [-0.24, 0.24] : [0])
              windowGeo(m, L / 2 + e * w, y + 0.34, 0, Math.min(1.7, w * 0.7), 1.8, { hex: fr, sill: false });
            laundry(m, L / 2 - w / 2 + 0.3, L / 2 + w / 2 - 0.3, y + 2.1, d - 0.35, Q);
          });
        } else
          f.row(L > 4.6 ? 2 : 1, y + 0.8, Math.min(1.6, L * 0.4), 1.15, {
            hex: fr,
            grille: j === 0 && Q.chance(0.3) ? 0x8b99a8 : undefined,
          });
      }
      oldWalls(S, v, { fh: 2.6, doors: 0 });
      f.put(0.35, v.y1 - 1, 0.3, 0.6, 0.2, (m, l) => lampWall(m, 0.35, v.y1 - 0.8, 0, 'arm', {}, l));
    });
    if (!lod) {
      const v = P.vols[1];
      antenna(mb, v.x0 + 0.7, v.z0 + 0.8, v.y1 + 0.35, { kind: 'tv', h: 2.2 }, lod);
    }
    const R = { ...front(S, P.q.z1) };
    litter(S, R, 3, { kinds: KIT });
    const B = { x0: P.q.x0, x1: P.q.x1, z0: -S.Z + 0.3, z1: P.q.z0 - 0.2 };
    litter(S, B, 3, { kinds: KIT, people: 0 });
    S.finish({ ground: r.pick(['concrete', 'stone', 'concrete']) });
  },
);

const fisher = make(
  { id: 'wf_fish_house', zh: '渔民住宅', ...FISH, w: [4.4, 19], d: [7.8, 24], floors: [1, 4], floorH: 2.8 },
  (b, r) => {
    const hex = vary(r, r.pick(WASH), 0.05),
      hex2 = vary(r, r.pick(WASH), 0.05),
      t = r.weighted(['tile', 'tin', 'flat'], [2, 1.2, 1.4]),
      roof = vary(r, r.pick(t === 'tin' ? TIN : t === 'tile' ? TILE : ROOFS), 0.04),
      q = hut(b, r, { front: [1.3, 4], W: 10.5, D: 10.5, k: 0.7 }),
      m = r.pick([M.CORRUGATED, M.PLASTER, M.WOOD, M.PLASTER]),
      H = b.floors * 2.75 + 0.15,
      ax = r.pick(['x', 'z']),
      sp = ax === 'x' ? dz(q) : wx(q),
      ann = b.w - (q.x1 - q.x0) > 4.2,
      vols = [],
      ov = clamp(Math.min(q.x0 + b.w / 2, b.w / 2 - q.x1) - 0.06, 0.04, 0.45),
      far = { f: M.WIN_DOUBLE, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL };
    const top =
      t === 'flat'
        ? undefined
        : t === 'tin' && r.chance(0.5)
          ? { k: 'shed', rise: Math.min(1.1, sp * 0.16), high: r.pick(['b', 'f']), over: ov, hex: roof }
          : {
              k: 'gable',
              rise: sp * r.f(0.2, 0.3),
              axis: ax,
              over: ov,
              hex: roof,
              mat: t === 'tin' ? M.ROOF_METAL : M.ROOF_TILE,
              gable: hex,
              gableMat: m,
            };
    vols.push(
      V(q, 0, H, { hex, roof, mats: m, far, bay: 2.4, floorH: 2.75, top, edge: { kind: 'rail', rail: 'pipe', h: 1 } }),
    );
    if (ann) {
      const left = q.x0 + b.w / 2 > b.w / 2 - q.x1,
        w = Math.min((left ? q.x0 + b.w / 2 : b.w / 2 - q.x1) - 0.4, 3.4),
        a = left ? { x0: q.x0 - w, x1: q.x0 } : { x0: q.x1, x1: q.x1 + w };
      vols.push(
        V({ ...a, z0: q.z0 + 0.4, z1: q.z1 - 1.3 }, 0, 2.3, {
          hex: hex2,
          roof: 0x9fb4c4,
          mats: M.CORRUGATED,
          far: M.CORRUGATED,
          shed: true,
          top: { k: 'shed', rise: 0.5, high: 'b', over: 0.05, hex: r.pick(TIN) },
        }),
      );
    }
    return { hex, roof, fac: FAR.HOUSE, vols, q, flat: t === 'flat', edge: 0.08, stair: t === 'flat' && r.chance(0.5) };
  },
  (S, P, mb, lod) => {
    const { r, q: Q } = S,
      [v, a] = P.vols,
      f = S.face(v, 'f'),
      L = f.L,
      fr = r.pick([0xc9d2d8, 0x8f6a4a, 0xf4f4f0]),
      dx = r.chance(0.5) ? 1.1 : L - 1.1;
    S.steps(v.x0 + dx, 1.2, S.Z - v.z1);
    f.door(dx, 0.9, 2.05, {
      kind: r.pick(['lattice', 'panel', 'glass']),
      hex: r.pick([0x8f6a4a, 0x9fa8b2, 0x5b7fb0]),
      canopy: f.room > 1,
    });
    f.row(
      L > 6.5 ? 2 : 1,
      0.75,
      Math.min(1.8, L * 0.3),
      1.35,
      { hex: fr, grille: Q.chance(0.4) ? 0x8b99a8 : undefined },
      dx < L / 2 ? 2 : 0.3,
      dx < L / 2 ? L - 0.3 : L - 2,
    );
    for (let j = 1; j < b0(S); j++) {
      const y = j * 2.75;
      if (L > 4 && r.chance(0.5) && f.room > 1) {
        const w = L * 0.62,
          x = r.chance(0.5) ? L * 0.36 : L * 0.64;
        f.put(x, y + 0.02, w, 2.35, 0.95, (m, l) => {
          balcony(
            m,
            x - w / 2 + 0.06,
            x + w / 2 - 0.06,
            0,
            y + 0.22,
            { depth: 0.9, rail: r2(Q, ['bars', 'panel', 'slats']), h: 0.95 },
            l,
          );
          if (l) return;
          windowGeo(m, x, y + 0.26, 0, Math.min(1.8, w - 0.6), 1.85, { hex: fr, sill: false });
          laundry(m, x - w / 2 + 0.3, x + w / 2 - 0.3, y + 2.05, 0.5, Q);
        });
      }
      f.row(L > 5 ? 2 : 1, y + 0.85, Math.min(1.5, L * 0.34), 1.15, { hex: fr, sill: true });
    }
    oldWalls(S, v, { fh: 2.75 });
    if (a) {
      const g = S.face(a, 'f');
      if (g.L > 1.6) g.gateDoor(g.L / 2, 0, Math.min(2, g.L - 0.6), 1.85, { kind: 'x', hex: 0x9fb4c4 });
    }
    if (P.flat && !lod) {
      const y = v.y1,
        w = wx(v);
      if (w > 4) {
        fishRack2(S, v, y);
        laundryFrame(mb, v.x0 + 0.8, Math.min(v.x1 - 0.8, v.x0 + 4), v.z1 - 1.1, y, Q);
        waterTank(mb, v.x1 - 1.2, v.z0 + 1.2, y, { kind: 'round', w: 1.2, h: 1.3, legs: 0.5 }, lod);
      }
    } else if (!lod && v.top?.k === 'gable')
      antenna(mb, mid(v), (v.z0 + v.z1) / 2, v.y1 + v.top.rise * 0.98, { kind: 'tv', h: 1.8 }, lod);
    const R = front(S, v.z1);
    const side = { x0: -S.X + 0.35, x1: S.X - 0.35, z0: v.z0, z1: S.Z - 0.3 };
    S.some(
      side,
      1,
      2.8,
      1.2,
      (x, z) => {
        if (!lod) netRack(mb, x - 1.1, x + 1.1, z, 1.9, Q.pick([0x4fa08a, 0x4f8fc4, 0x5b8f6a]), Q);
      },
      r,
    );
    if (b0(S) < 3)
      S.some(
        side,
        1,
        1.9,
        4.6,
        (x, z) => {
          if (!lod) boatOn(mb, x, z, 4.2, HALF, Q, Q.pick(['dinghy', 'over']));
        },
        r,
      );
    litter(S, R, 4, { kinds: KIT });
    S.some(R, 2, 0.7, 0.7, (x, z) => planterPot(mb, x, 0, z, 0.2, r, lod), r);
    litter(S, { x0: -S.X + 0.3, x1: S.X - 0.3, z0: -S.Z + 0.3, z1: v.z0 - 0.2 }, 3, { kinds: KIT, people: 0 });
    if (wx(R) > 7 && r.chance(0.4) && !S.up) S.some(R, 1, 1.8, 3.8, (x, z) => prop(mb, 'truck_kei', x, 0, z), r);
    S.finish({
      ground: r.pick(['concrete', 'gravel', 'soil', 'stone']),
      fence: S.b.w > 8 && r.chance(0.5) ? r.pick(['block', 'wood', 'stone']) : false,
      h: 0.84,
    });
  },
);
const b0 = (S) => S.b.floors,
  r2 = (q, l) => q.pick(l),
  fishRack2 = (S, v, y) =>
    at(S.mb, 0, y, 0, 0, () =>
      fishRack(S.mb, v.x0 + 0.7, Math.min(v.x1 - 0.7, v.x0 + 3.4), v.z0 + dz(v) * 0.42, S.q, 1.5),
    );

const nets = make(
  {
    id: 'wf_fish_nets',
    zh: '渔网晾晒场',
    ...FISH,
    zones: { ...FISH.zones, POOR: 0.7, MIXED: 0.25 },
    w: [6, 26],
    d: [7.8, 28],
    floors: [1, 2],
    floorH: 2.8,
  },
  (b, r) => {
    const hex = vary(r, r.pick([...WASH, ...WOOD]), 0.05),
      roof = vary(r, r.pick(TIN), 0.05),
      g = geo(b),
      w = clamp(b.w * r.f(0.4, 0.62), 3.4, 9),
      d = clamp(b.d * r.f(0.32, 0.42), 2.8, 7),
      s = r.chance(0.5) ? 1 : -1,
      x0 = s > 0 ? g.X - 0.5 - w : -g.X + 0.5,
      q = { x0, x1: x0 + w, z0: -g.Z + 0.6, z1: -g.Z + 0.6 + d },
      H = b.floors * 2.7,
      fl = r.pick(['shed', 'gable']);
    return {
      hex,
      roof,
      fac: FAR.PLAIN,
      vols: [
        V(q, 0, H, {
          hex,
          roof,
          mats: r.pick([M.CORRUGATED, M.WOOD]),
          far: { f: M.SHUTTER, b: M.CORRUGATED, l: M.CORRUGATED, r: M.CORRUGATED },
          bay: 3,
          floorH: 2.7,
          top:
            fl === 'shed'
              ? { k: 'shed', rise: 0.8, high: 'f', over: 0.3, hex: roof }
              : {
                  k: 'gable',
                  rise: d * 0.24,
                  axis: 'x',
                  over: 0.3,
                  hex: roof,
                  mat: M.ROOF_METAL,
                  gable: hex,
                  gableMat: M.CORRUGATED,
                },
        }),
      ],
      q,
      s,
      edge: 0.05,
    };
  },
  (S, P, mb, lod) => {
    const { r, q: Q } = S,
      [v] = P.vols,
      f = S.face(v, 'f'),
      L = f.L;
    f.gateDoor(L * 0.36, 0, Math.min(2.6, L * 0.55), 2.15, {
      kind: r.pick(['x', 'barn', 'roller']),
      hex: r.pick([0x8f6a4a, 0x6f9fb8, 0x9fb4c4]),
    });
    f.door(L - 0.8, 0.8, 2, { kind: 'flat', hex: 0x7f93a8 });
    if (S.b.floors > 1) f.row(Math.max(1, Math.round(L / 2.6)), 3.5, 1.3, 1.1, { hex: 0xc9d2d8 });
    oldWalls(S, v, { fh: 2.7, doors: 0 });
    S.steps(P.s * -1 * (S.X - 1.4), 1.4);
    const R = { x0: -S.X + 0.4, x1: S.X - 0.4, z0: v.z1 + 1.2, z1: S.Z - 0.3 },
      D = dz(R),
      n = clamp(Math.floor(D / 1.75), 1, 6),
      col = [r.pick([0x4fa08a, 0x4f8fc4]), r.pick([0x5b8f6a, 0xe58a6a, 0x3f8fc0])];
    S.claim(v.x0, v.z1, v.x1, v.z1 + 1.1);
    for (let i = 0; i < n; i++) {
      const z = R.z0 + 0.6 + (i * (D - 1.2)) / Math.max(1, n - 1 || 1);
      if (r.chance(0.28) && n > 2) continue;
      for (const g of S.gaps({ ...R, z0: z - 0.6, z1: z + 0.6 }, 2.2)) {
        const a = g.x0 + (i % 2 ? 0.9 : 0.25),
          e = g.x1 - (i % 2 ? 0.25 : 1.1);
        if (e - a < 1.6) continue;
        S.claim(a - 0.25, z - 0.58, e + 0.25, z + 0.58);
        if (!lod) netRack(mb, a, e, z, 2 + (i % 3) * 0.15, col[i % 2], Q);
        else if (lod === 1)
          mb.use(mixHex(col[i % 2], 0xffffff, 0.2), M.PLAIN).gable(a, z - 0.34, e, z + 0.34, 0.5, 1.5, {
            axis: 'x',
            over: 0,
            th: 0.05,
          });
      }
    }
    const B = { x0: -S.X + 0.3, x1: S.X - 0.3, z0: -S.Z + 0.4, z1: S.Z - 0.3 };
    S.some(
      B,
      1,
      1.9,
      4.8,
      (x, z) => {
        if (!lod) boatOn(mb, x, z, 4.4, HALF, Q, 'over');
      },
      r,
    );
    litter(S, B, 8, { kinds: KIT, people: 2 });
    S.finish({ ground: r.pick(['gravel', 'concrete', 'sand', 'soil']), fence: r.chance(0.4) ? 'wood' : false, h: 0.9 });
  },
);

const drying = make(
  {
    id: 'wf_fish_drying',
    zh: '晒鱼作坊',
    ...FISH,
    zones: { ...FISH.zones, POOR: 0.7, MIXED: 0.25 },
    w: [6, 26],
    d: [7.8, 28],
    floors: [1, 2],
    floorH: 2.9,
  },
  (b, r) => {
    const hex = vary(r, r.pick(WASH), 0.05),
      roof = vary(r, r.pick(TILE), 0.04),
      g = geo(b),
      D = clamp(b.d * 0.42, 3.2, 8),
      q = { x0: -g.X + 0.5, x1: g.X - 0.5, z0: -g.Z + 0.5, z1: -g.Z + 0.5 + D },
      w = wx(q) * r.f(0.55, 0.72),
      s = r.chance(0.5) ? 1 : -1,
      a = s > 0 ? { ...q, x1: q.x0 + w } : { ...q, x0: q.x1 - w },
      c = s > 0 ? { ...q, x0: a.x1, z1: q.z1 - 0.7 } : { ...q, x1: a.x0, z1: q.z1 - 0.7 },
      H = b.floors * 2.8;
    return {
      hex,
      roof,
      fac: FAR.HOUSE,
      edge: 0.05,
      s,
      q,
      vols: [
        V(a, 0, H, {
          hex,
          roof,
          mats: M.PLASTER,
          far: { f: M.WIN_DOUBLE, b: M.PLASTER, l: M.PLASTER, r: M.PLASTER },
          bay: 2.4,
          floorH: 2.8,
          top: { k: 'gable', rise: D * 0.26, axis: 'x', over: 0.32, hex: roof, gable: hex },
        }),
        V(c, 0, 2.5, {
          hex: 0xc3ccd2,
          roof: 0x9fb4c4,
          mats: { f: -1, b: M.CORRUGATED, l: M.CORRUGATED, r: M.CORRUGATED },
          far: { f: -1, b: M.CORRUGATED, l: M.CORRUGATED, r: M.CORRUGATED },
          top: { k: 'shed', rise: 0.25, high: 'b', over: 0.1, hex: r.pick(TIN) },
        }),
      ],
    };
  },
  (S, P, mb, lod) => {
    const { r, q: Q } = S,
      [v, c] = P.vols,
      f = S.face(v, 'f'),
      g = S.face(c, 'f'),
      L = f.L,
      x1 = g.L - 0.15;
    pierced(g, 0.15, x1, 2.2, c.hex, M.CORRUGATED);
    bay(S, g, 0.15, x1, 2.2, Math.min(3, dz(c) - 0.4), {
      wall: 0xd8d2c0,
      frame: 0x8f6a4a,
      pat: M.SHUTTER,
      inside: (m, y) => {
        const w = x1 - 0.6;
        if (w > 0.8) {
          m.use(0xc9d2d8, M.METAL_PANEL).box(0.4, y, -1.8, 0.4 + w * 0.9, y + 0.85, -1.1, 'xXYZ');
          for (let i = 0; i < 3; i++)
            m.use(Q.pick([0x4f8fc4, 0xf2c33c, 0xe58a6a]), M.PLAIN).box(
              0.45 + i * w * 0.28,
              y + 0.85,
              -1.7,
              0.45 + i * w * 0.28 + w * 0.22,
              y + 1.1,
              -1.25,
              'xXYZ',
            );
        }
      },
    });
    S.claim(c.x0, c.z1, c.x1, c.z1 + 0.6);
    f.door(L * 0.25, 0.9, 2.05, { kind: 'lattice', hex: 0x8f6a4a });
    f.row(1, 0.8, Math.min(1.8, L * 0.36), 1.25, { hex: 0xc9d2d8 }, L * 0.4, L - 0.2);
    if (S.b.floors > 1) f.row(Math.max(1, Math.round(L / 2.4)), 3.6, 1.3, 1.15, { hex: 0xc9d2d8 });
    f.board(L * 0.62, 2.35, Math.min(2.2, L * 0.5), Math.min(2.2, L * 0.5) / 4, 27, { d: 0.1 });
    oldWalls(S, v, { fh: 2.8, doors: 0 });
    S.steps(v.x0 + L * 0.25, 1.4, S.up ? 0 : 0.3);
    const R = { x0: -S.X + 0.4, x1: S.X - 0.4, z0: v.z1 + 1.1, z1: S.Z - 0.3 },
      D = dz(R),
      n = clamp(Math.floor(D / 1.6), 1, 7);
    for (let i = 0; i < n; i++) {
      const z = R.z0 + 0.55 + (n > 1 ? (i * (D - 1.1)) / (n - 1) : 0),
        k = r.chance(0.6),
        h0 = r.f(0, 0.5),
        h1 = r.f(0, 0.5);
      if (r.chance(0.25) && n > 2) continue;
      for (const q of S.gaps({ ...R, z0: z - 0.55, z1: z + 0.55 }, 1.9)) {
        const wd = Math.max(0, wx(q) - 3),
          a = q.x0 + 0.1 + (i % 2 ? 0.7 : 0) + (wd * h0) / 2,
          e = q.x1 - 0.1 - (i % 2 ? 0 : 0.7) - (wd * h1) / 2;
        if (e - a < 1.2) continue;
        S.claim(a - 0.08, z - 0.5, e + 0.08, z + 0.5);
        if (lod) {
          if (lod === 1) mb.use(0xcdb898, M.PLAIN).box(a, k ? 0.6 : 0.6, z - 0.4, e, k ? 1.7 : 0.78, z + 0.4, 'xXYzZ');
          continue;
        }
        if (k) fishRack(mb, a, e, z, Q);
        else trays(mb, (a + e) / 2, z, e - a, 0.95, Q);
      }
    }
    litter(S, { ...R, z0: v.z1 + 0.1 }, 4, { kinds: KIT, people: 2 });
    S.finish({
      ground: r.pick(['gravel', 'concrete', 'sand']),
      fence: r.chance(0.5) ? r.pick(['wood', 'bamboo', 'mesh']) : false,
      h: 1,
    });
  },
);

const icehouse = make(
  {
    id: 'wf_fish_ice',
    zh: '制冰厂',
    ...FISH,
    zones: { ...FISH.zones, POOR: 0.35, MIXED: 0.2, WATERFRONT: 0.1 },
    w: [8, 28],
    d: [9, 30],
    floors: [2, 5],
    floorH: 3.2,
  },
  (b, r) => {
    const hex = vary(r, r.pick([0xe3e8ea, 0xd8e2e6, 0xe9e4d8]), 0.03),
      blue = vary(r, r.pick([0x4f9fd0, 0x3f8fc0, 0x6fb0c8]), 0.04),
      roof = vary(r, r.pick(ROOFS), 0.03),
      q = hut(b, r, { side: [0.6, 1.4], front: [3, 6], back: [0.8, 2], W: 20, D: 15, k: 0.8 }),
      H = b.floors * 3.2,
      w = wx(q) * r.f(0.45, 0.6),
      s = r.chance(0.5) ? 1 : -1,
      t = s > 0 ? { ...q, x0: q.x1 - w } : { ...q, x1: q.x0 + w },
      a = s > 0 ? { ...q, x1: t.x0 } : { ...q, x0: t.x1 },
      h2 = Math.max(3.4, H * 0.42),
      stain = b.int < 0.4 ? M.WALL_STAIN : M.CONCRETE;
    a.z1 -= 0.8;
    t.z0 += 0.5;
    return {
      hex,
      blue,
      roof,
      fac: FAR.INDUSTRIAL,
      q,
      s,
      vols: [
        V(t, 0, H, { hex, roof, mats: stain, edge: { kind: 'plain', h: 0.7 } }),
        V(a, 0, h2, {
          hex: mixHex(hex, blue, 0.18),
          roof,
          mats: M.CORRUGATED,
          far: { f: M.WIN_INDUSTRIAL, b: M.CORRUGATED, l: M.CORRUGATED, r: M.CORRUGATED },
          bay: 3,
          floorH: 3.4,
          edge: { kind: 'curb' },
        }),
      ],
    };
  },
  (S, P, mb, lod) => {
    const { r, q: Q } = S,
      [t, a] = P.vols,
      f = S.face(t, 'f'),
      g = S.face(a, 'f'),
      L = f.L,
      y = Math.min(t.y1 - 2.2, 4.4);
    f.put(L / 2, t.y1 - 1.9, L - 0.3, 1.5, 0.12, (m, l) => {
      if (l > 1) {
        m.use(P.blue, M.PLAIN).box(0.2, t.y1 - 1.8, 0.3, L - 0.2, t.y1 - 0.5, 0.3, 'Z');
        return;
      }
      m.use(P.blue, M.PLAIN).box(0.2, t.y1 - 1.8, 0, L - 0.2, t.y1 - 0.5, l ? 0.1 : 0.05, 'xXyYZ');
      if (l) return;
      const z = Math.min(1.05, L / 5);
      if (canWrite('冰')) letters(m, '冰', L / 2, t.y1 - 1.15, z, 0.08);
      m.use(0xf4f4f0, M.PLAIN);
      for (const e of [-1, 1])
        for (let i = 0; i < 3; i++)
          at(m, L / 2 + e * L * 0.3, t.y1 - 1.15, 0.08, 0, () => {
            m.push().rotateZ((i * Math.PI) / 3);
            m.box(-0.36, -0.035, i * 0.022, 0.36, 0.035, i * 0.022, 'Z');
            m.pop();
          });
    });
    // chute with an opening over the loading place: ice slides into boxes on a truck
    const cx = L * 0.5;
    f.put(cx, y, 1.5, 1.4, 0.2, (m, l) => {
      if (l > 1) return;
      m.use(P.blue, M.METAL_PANEL);
      const d = Math.min(2.4, S.Z - t.z1 - 0.6);
      beam(m, [cx, y + 0.75, 0], [cx, y - 1.05, d], 0.95, 0.75);
      if (!l) {
        m.use(INK, M.PLAIN).box(cx - 0.62, y + 1.12, 0, cx + 0.62, y + 1.3, 0.6, 'xXyYZ');
        for (const e of [-0.4, 0.4]) beam(m, [cx + e, y - 0.9, d - 0.45], [cx + e, y - 2.3, 0.02], 0.07, 0.07, false);
      }
    });
    const D = S.Z - t.z1;
    S.drive(mid(t), 3);
    S.claim(t.x0, t.z1, t.x1, t.z1 + Math.min(4.6, D));
    if (D > 4.4) prop(mb, D > 6.4 ? 'truck_box' : 'truck_kei', mid(t) + 0.02, 0, t.z1 + (D > 6.4 ? 3.8 : 2.4), Math.PI);
    f.gateDoor(L / 2, 0, Math.min(2.6, L - 0.8), 2.3, { kind: 'roller', hex: 0xc3ccd2 });
    g.board(g.L / 2, 2.75, Math.min(g.L - 0.6, 3), Math.min(g.L - 0.6, 3) / 4, 116, { d: 0.12 });
    g.gateDoor(g.L * 0.4, 0, Math.min(2.4, g.L * 0.5), 2.4, { kind: 'x', hex: P.blue });
    g.door(g.L - 0.8, 0.85, 2, { kind: 'metal' });
    if (a.y1 > 5) g.row(Math.max(1, Math.round(g.L / 2.6)), 4.1, 1.6, 1, { kind: 'grid', hex: STEEL });
    for (const v of [t, a]) {
      for (const s of 'lr') S.face(v, s).life(6, { doors: 0, win: 1 });
      S.face(v, 'b').life(6, { doors: 1, win: 2 });
    }
    roofClutter(mb, t.x0, t.z0, t.x1, t.z1, t.y1, r, { density: 0.7, home: false, big: false, hex: t.hex }, lod);
    hvacRow(mb, mid(a), (a.z0 + a.z1) / 2, a.y1, { n: clamp(Math.floor(wx(a) / 1.3), 1, 4) }, lod);
    const R = front(S, P.q.z1);
    S.some(
      R,
      2,
      1.2,
      1,
      (x, z) => {
        if (lod) return;
        for (let i = 0; i < 2; i++)
          mb.use(0xd8eef6, M.PLAIN).cbox(x - 0.25 + i * 0.52, 0.12, z, 0.45, 0.4 + i * 0.2, 0.75);
        mb.use(0xb98a5e, M.WOOD).cbox(x, 0, z, 1.15, 0.12, 0.9);
      },
      r,
    );
    litter(S, R, 5, { kinds: ['crates', 'crates', 'buoys'], people: 2 });
    service(S, P.q);
    S.finish({ ground: r.pick(['concrete', 'concrete', 'asphalt']) });
  },
);

const shrine = make(
  {
    id: 'wf_fish_shrine',
    zh: '港口小祠',
    ...FISH,
    zones: { ...FISH.zones, POOR: 0.16, MIXED: 0.08, RES_LOW: 0.08, WATERFRONT: 0.04 },
    w: [4.4, 24],
    d: [7.8, 28],
    floors: [1, 1],
    floorH: 3,
  },
  (b, r) => {
    const hex = vary(r, r.pick([0xe2553f, 0xb98a5e, 0xa87650, 0xf0e8dc]), 0.03),
      roof = vary(r, r.pick([0x5f7f78, 0x5f6f88, 0x6f9a86]), 0.04),
      g = geo(b),
      w = clamp(b.w * 0.38, 1.8, 4.6),
      d = clamp(b.d * 0.2, 1.5, 3.8),
      z0 = -g.Z + Math.max(0.9, b.d * 0.08),
      ph = r.f(0.5, 0.9),
      q = { x0: -w / 2, x1: w / 2, z0: z0 + 0.4, z1: z0 + 0.4 + d },
      pl = { x0: q.x0 - 0.45, x1: q.x1 + 0.45, z0: q.z0 - 0.35, z1: q.z1 + 0.7 },
      H = ph + clamp(w * 0.62, 1.7, 2.5);
    return {
      hex,
      roof,
      fac: FAR.HOUSE,
      q,
      pl,
      ph,
      edge: 0.05,
      vols: [
        V(pl, 0, ph, { hex: 0xc3c8ca, roof: 0xd3d6d6, mats: M.TATAMI_STONE, edge: false, on: true }),
        V(q, ph, H, {
          hex,
          roof,
          on: true,
          mats: M.WOOD,
          far: M.WOOD,
          top: {
            k: r.pick(['gable', 'hip', 'gable']),
            rise: w * 0.36,
            axis: 'x',
            over: 0.42,
            hex: roof,
            gable: hex,
            gableMat: M.WOOD,
            ornament: true,
          },
        }),
      ],
    };
  },
  (S, P, mb, lod) => {
    const { r, q: Q } = S,
      [pl, v] = P.vols,
      { ph } = P,
      f = S.face(v, 'f'),
      L = f.L,
      red = r.pick([0xe2553f, 0xe2553f, 0xc3c8ca]);
    f.run((m, l) => {
      if (l) return;
      const w = Math.min(1.5, L * 0.6),
        wh = Math.min(1.5, v.y1 - ph - 0.5);
      sash(m, L / 2 - w / 2, ph + 0.12, L / 2, ph + wh, 0.04, { hex: 0x8f6a4a, nx: 3, ny: 4, glass: 0xf2e2bc });
      sash(m, L / 2, ph + 0.12, L / 2 + w / 2, ph + wh, 0.04, { hex: 0x8f6a4a, nx: 3, ny: 4, glass: 0xf2e2bc });
      m.use(0x8f6a4a, M.WOOD).box(L / 2 - w / 2, ph + 0.12, 0, L / 2 + w / 2, ph + wh, 0.04, 'xXyY');
      m.use(0xe9dcb4, M.PLAIN).tube(
        [
          [L * 0.12, v.y1 - 0.28, 0.34],
          [L / 2, v.y1 - 0.38, 0.4],
          [L * 0.88, v.y1 - 0.28, 0.34],
        ],
        0.07,
        6,
      );
      m.use(0xf8f6f0, M.PLAIN);
      for (const e of [0.3, 0.5, 0.7]) {
        m.quad(
          [L * e - 0.06, v.y1 - 0.72, 0.36],
          [L * e + 0.06, v.y1 - 0.72, 0.36],
          [L * e + 0.06, v.y1 - 0.36, 0.36],
          [L * e - 0.06, v.y1 - 0.36, 0.36],
        );
      }
    });
    if (lod < 2) {
      const n = Math.round(ph / 0.17);
      for (let i = 0; i < (lod ? 1 : n); i++)
        mb.use(0xd3d6d6, M.STONE).box(
          -0.7,
          0,
          pl.z1 + (lod ? 0 : i * 0.28),
          0.7,
          lod ? ph * 0.5 : ph - ((i + 1) * ph) / (n + 1),
          pl.z1 + (lod ? 0.5 : (i + 1) * 0.28),
          'xXYZ',
        );
      S.claim(-0.8, pl.z1, 0.8, pl.z1 + n * 0.28 + 0.1);
      mb.use(0xb98a5e, M.WOOD);
      if (!lod) {
        mb.box(-0.45, ph, v.z1 + 0.22, 0.45, ph + 0.5, v.z1 + 0.55, 'xXYzZ');
      }
    }
    S.steps(0, 1.8);
    const D = S.Z - pl.z1,
      W = Math.min(2.4, S.b.w * 0.34),
      torii = (z, k) => {
        const h = 2.9 * k,
          w = W * k;
        if (!S.free(-w - 0.2, z - 0.2, -w + 0.2, z + 0.2) || lod > 1) return;
        for (const e of [-1, 1]) {
          S.claim(e * w - 0.2, z - 0.2, e * w + 0.2, z + 0.2);
          if (!lod) mb.use(0x55657e, M.STONE).cyl(e * w, 0, z, 0.17, 0.3, 8);
          beam(mb.use(red, M.PLAIN), [e * w, lod ? 0 : 0.1, z], [e * w * 0.93, h, z], 0.2, 0.2, false);
        }
        mb.box(-w * 1.12, h * 0.78, z - 0.07, w * 1.12, h * 0.78 + 0.16, z + 0.07, 'xXyYzZ');
        mb.box(-w * 1.28, h - 0.02, z - 0.13, w * 1.28, h + 0.18, z + 0.13, 'xXyYzZ');
        mb.use(0x55657e, M.PLAIN).box(-w * 1.34, h + 0.18, z - 0.17, w * 1.34, h + 0.28, z + 0.17, 'xXyYzZ');
      };
    torii(S.Z - Math.max(0.7, S.sd + 0.5), 1);
    if (D > 7) torii(pl.z1 + D * 0.45, 0.86);
    S.area(-0.8, pl.z1, 0.8, S.Z, 'stone');
    for (const e of [-1, 1])
      S.put(e * Math.min(pl.x1 + 0.1, S.X - 0.6), pl.z1 + 0.6, 0.6, 0.6, (x, z) => {
        if (lod) return;
        mb.use(0xc3c8ca, M.STONE);
        mb.cbox(x, 0, z, 0.5, 0.2, 0.5);
        mb.cbox(x, 0.2, z, 0.2, 0.75, 0.2, 'xXzZ');
        mb.cbox(x, 0.95, z, 0.42, 0.1, 0.42, 'xXyYzZ');
        mb.use(0xffe2a0, M.EMISSIVE, 90).cbox(x, 1.05, z, 0.28, 0.3, 0.28, 'xXzZ');
        mb.use(0xc3c8ca, M.STONE).cyl(x, 1.35, z, 0.36, 0.26, 4, {
          r1: 0.04,
          a0: 0.785,
          a1: 0.785 + TAU,
          capBottom: true,
        });
      });
    const R = { x0: -S.X + 0.5, x1: S.X - 0.5, z0: -S.Z + 0.5, z1: S.Z - 0.4 };
    for (let i = 0; i < 3; i++)
      S.some(
        R,
        1,
        1.5,
        1.5,
        (x, z) => tree(S, x, 0, z, r.f(2.8, 4.8), { kind: i ? 'pine' : r2(r, ['pine', 'sakura']) }, r, lod),
        r,
      );
    if (S.b.w > 9)
      S.some(
        R,
        2,
        1.9,
        4.3,
        (x, z) => {
          if (!lod) boatOn(mb, x, z, 3.8, HALF, Q, 'dinghy');
        },
        r,
      );
    S.some(R, 1, 2.6, 0.7, (x, z) => nobori(mb, x, 0, z, { n: 3, group: 'oldtown' }, r, lod), r);
    litter(S, R, 2, { kinds: ['buoys', 'pots'], people: 1 });
    if (!lod && S.X > 3) flags(S, [-S.X + 0.45, pl.z1 + 1.6], [S.X - 0.45, pl.z1 + 1.6], 3.4);
    S.finish({ ground: r.pick(['gravel', 'gravel', 'sand']), fence: r.pick(['stone', 'wood', 'stone']), h: 0.9 });
  },
);

const coop = make(
  {
    id: 'wf_fish_coop',
    zh: '渔协食堂',
    ...FISH,
    zones: { ...FISH.zones, POOR: 0.5, MIXED: 0.6 },
    w: [8, 28],
    d: [9, 30],
    floors: [2, 4],
    floorH: 3,
  },
  (b, r) => {
    const hex = vary(r, r.pick([0xf0ece0, 0xd8e2e6, 0xe2c9a0, 0x9cc0d0, 0xe5b49a]), 0.04),
      acc = vary(r, r.pick([0x3f8fc0, 0xe0684e, 0x3f9a78]), 0.03),
      roof = vary(r, r.pick(ROOFS), 0.03),
      q = hut(b, r, { side: [0.5, 1.4], front: [2, 5], back: [0.8, 2.4], W: 22, D: 15 }),
      H = 3.4 + (b.floors - 1) * 3,
      up = r.chance(0.6) && b.floors > 2,
      top = up ? cut(q, r.pick([0, 2.4]), 0, 0, Math.min(3, dz(q) * 0.3)) : q,
      y = up ? H - 3 : H,
      far = { f: M.WIN_RIBBON, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL },
      vols = [
        V(q, 0, 3.4, {
          hex: mixHex(hex, acc, 0.15),
          roof,
          on: true,
          mats: M.PLASTER,
          far: { f: M.SHOPFRONT, b: M.WIN_SMALL, l: M.PLASTER, r: M.PLASTER },
          floorH: 3.4,
        }),
        V(q, 3.4, y, {
          hex,
          roof,
          on: true,
          mats: M.PLASTER,
          far,
          floorH: 3,
          edge: { kind: 'rail', rail: 'pipe', h: 1 },
        }),
      ];
    if (up)
      vols.push(
        V(top, y, H, {
          hex: mixHex(hex, 0xffffff, 0.3),
          roof,
          on: true,
          mats: M.PLASTER,
          far,
          floorH: 3,
          edge: { kind: 'coping', h: 0.5 },
        }),
      );
    return { hex, acc, roof, fac: FAR.RIBBON, vols, q, up, top, stair: r.chance(0.5) };
  },
  (S, P, mb, lod) => {
    const { r, q: Q } = S,
      [g, u, t] = P.vols,
      f = S.face(g, 'f'),
      L = f.L,
      mk = L * r.f(0.45, 0.58),
      s = r.chance(0.5),
      a = s ? 0.3 : L - mk - 0.3,
      dx = s ? (mk + L) / 2 + 0.1 : (L - mk) / 2 - 0.1,
      fr = 0xc9d2d8;
    S.steps(g.x0 + dx, 1.6, S.Z - g.z1);
    f.entry(dx, 1.4, 2.2, { hex: fr });
    f.put(a + mk / 2, 0, mk, 3.3, 1.05, (m, l) => {
      awning(m, a + 0.1, a + mk - 0.1, 2.95, 0.02, { depth: 1, drop: 0.35, hex: P.acc, stripes: true }, l);
      if (l) return;
      const n = Math.max(1, Math.round((mk - 0.5) / 1.6));
      for (let i = 0; i < n; i++)
        sash(m, lerp(a + 0.15, a + mk - 0.15, i / n), 0.05, lerp(a + 0.15, a + mk - 0.15, (i + 1) / n), 2.35, 0.06, {
          t: 0.06,
          rec: 0.04,
          hex: 0x8f6a4a,
          glass: 'store',
        });
      m.use(0x8f6a4a, M.WOOD).box(a + 0.15, 0.05, 0, a + mk - 0.15, 2.35, 0.06, 'xXyY');
      noren(m, a + mk * 0.35, a + mk * 0.65, 2.2, 0.14, { hex: 0x4a5a94 });
    });
    S.claim(g.x0 + a, g.z1, g.x0 + a + mk, g.z1 + 1);
    const F = S.face(u, 'f');
    F.board(L * (s ? 0.35 : 0.65), 3.5, Math.min(4, L * 0.5), Math.min(4, L * 0.5) / 4, 125, { lamps: true });
    for (const v of [u, t])
      if (v) {
        const w = S.face(v, 'f');
        for (let i = 0; i < Math.round((v.y1 - v.y0) / 3); i++)
          w.row(
            Math.max(1, Math.round(w.L / 2.5)),
            v.y0 + i * 3 + 1.05,
            Math.min(2, w.L / Math.max(1, Math.round(w.L / 2.5)) - 0.4),
            1.35,
            { hex: fr },
          );
        w.bar(v.y1 - 0.45, v.y1 - 0.22, P.acc, 0.05);
      }
    for (const v of P.vols) oldWalls(S, v, { fh: 3, doors: v === g ? 1 : 0 });
    if (P.up) {
      const y = u.y1,
        R = { x0: u.x0 + 0.5, x1: u.x1 - 0.5, z0: t.z1 + 0.4, z1: u.z1 - 0.5 };
      if (!lod && dz(R) > 1.3) {
        seats(mb, R.x0, R.z0, mid(R), R.z1, y, {}, Q);
        laundryFrame(mb, mid(R) + 0.5, Math.min(R.x1, mid(R) + 4), (R.z0 + R.z1) / 2, y, Q);
      }
      roofClutter(mb, t.x0, t.z0, t.x1, t.z1, t.y1, r, { density: 0.5 }, lod);
    } else roofClutter(mb, u.x0, u.z0, u.x1, u.z1, u.y1, r, { density: 0.6, solar: r.chance(0.4) }, lod);
    const R = front(S, g.z1);
    S.some(
      R,
      1,
      2.6,
      1.1,
      (x, z) => {
        if (!lod) trays(mb, x, z, 2.3, 0.9, Q);
      },
      r,
    );
    S.some(R, 1, 1.3, 0.95, (x, z) => prop(mb, 'vending_machine', x, 0, z), r);
    S.some(R, 1, 1.9, 3.8, (x, z) => prop(mb, 'truck_kei', x, 0, z), r);
    litter(S, R, 5, { kinds: KIT, people: 3, bikes: 1 });
    service(S, P.q, 2);
    S.finish({ ground: r.pick(['concrete', 'asphalt', 'stone']) });
  },
);

const stack = make(
  {
    id: 'wf_fish_stack',
    zh: '临崖叠屋',
    ...FISH,
    zones: { ...FISH.zones, POOR: 0.6 },
    w: [4.4, 19],
    d: [7.8, 24],
    floors: [3, 7],
    floorH: 2.75,
    step: true,
  },
  (b, r) => {
    const hex = vary(r, r.pick(WASH), 0.05),
      roof = vary(r, r.pick(ROOFS), 0.04),
      q = hut(b, r, { side: [0.36, 1], front: [0.9, 2], D: 13, W: 13 }),
      n = Math.min(b.floors, 6),
      vols = [];
    let c = q,
      y = 0;
    for (let k = 0; y < n; k++) {
      const f = Math.min(n - y, k === 0 ? r.i(1, 2) : r.i(1, 2)),
        last = y + f >= n,
        m = r.pick([M.PLASTER, M.CORRUGATED, M.PLASTER, M.WOOD, M.BRICK]),
        h = k ? vary(r, r.pick(m === M.BRICK ? BRICK : WASH), 0.05) : hex,
        tin = last && r.chance(0.6);
      vols.push(
        V(c, y * 2.75, (y + f) * 2.75, {
          hex: h,
          roof,
          mats: m,
          far: { f: M.WIN_DOUBLE, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL },
          bay: 2.3,
          floorH: 2.75,
          on: true,
          edge: { kind: 'rail', rail: r.pick(['pipe', 'bars', 'wood']), h: 1 },
          top: tin ? { k: 'shed', rise: 0.7, high: r.pick(['b', 'f']), over: 0.08, hex: r.pick(TIN) } : undefined,
        }),
      );
      y += f;
      const df = Math.min(r.f(0.9, 2), dz(c) * 0.28),
        ds = r.pick([0, 0, 1.3]);
      c = {
        x0: c.x0 + (wx(c) > 5.4 && k % 2 ? ds : 0),
        x1: c.x1 - (wx(c) > 5.4 && !(k % 2) ? ds : 0),
        z0: c.z0,
        z1: c.z1 - df,
      };
    }
    return { hex, roof, fac: FAR.HOUSE, vols, q, edge: 0.05 };
  },
  (S, P, mb, lod) => {
    const { r, q: Q } = S,
      A = P.vols,
      f0 = S.face(A[0], 'f'),
      dx = r.chance(0.5) ? 0.95 : f0.L - 0.95;
    S.steps(A[0].x0 + dx, 1.2, S.Z - A[0].z1);
    f0.door(dx, 0.85, 2.05, {
      kind: r.pick(['metal', 'lattice', 'flat']),
      hex: r.pick([0x7f93a8, 0x8f6a4a, 0x6f9a86]),
    });
    if (f0.L > 4.2)
      f0.gateDoor(dx < f0.L / 2 ? f0.L - 1.5 : 1.5, 0, Math.min(2.3, f0.L - 2.1), 2.2, {
        kind: 'roller',
        hex: r.pick([0x9fb4c4, 0xc3ccd2, 0x8fb0a4]),
      });
    A.forEach((v, i) => {
      const f = S.face(v, 'f'),
        L = f.L,
        fr = r.pick([0xc9d2d8, 0x8f6a4a, 0xf4f4f0]),
        n = Math.round((v.y1 - v.y0) / 2.75);
      if (i) f.door(L > 3 ? 0.9 : L / 2, 0.8, 2, { kind: 'glass', hex: fr });
      for (let j = 0; j < n; j++)
        f.row(
          L > 5 ? 2 : 1,
          v.y0 + j * 2.75 + 0.9,
          Math.min(1.5, L * 0.36),
          1.15,
          { hex: fr, grille: Q.chance(0.3) ? 0x8b99a8 : undefined, hood: Q.chance(0.3) ? 'flat' : undefined },
          L > 3 && (i || dx < L / 2) ? 1.5 : 0.2,
          L > 3 && !i && dx > L / 2 ? L - 1.5 : L - 0.2,
        );
      oldWalls(S, v, { fh: 2.75, doors: i ? 0 : 1 });
      const w = A[i + 1],
        y = v.y1;
      if (w && !lod) {
        const d = v.z1 - w.z1;
        if (d > 1) {
          const z = (v.z1 + w.z1) / 2 + 0.05,
            k = Q.i(0, 2),
            a = Math.max(v.x0 + 0.5, w.x0 + 1.7),
            e = v.x1 - 0.5,
            fits = d > 1.6;
          if (e - a > 1.2) {
            if (k === 0) laundry(mb, a, e, y + 1.75, v.z1 - 0.35, Q);
            else if (k === 1) for (let x = a; x < e; x += 0.55) planterPot(mb, x, y, z + 0.1, 0.16, Q);
            else if (fits) at(mb, 0, y, 0, 0, () => fishRack(mb, a, Math.min(e, a + 3), z, Q, 1.5));
            if (k === 0) for (const x of [a, e]) mb.use(0x9fa8b2, M.PLAIN).cyl(x, y, v.z1 - 0.35, 0.03, 1.8, 5);
          }
        }
      } else if (!w && !v.top) roofClutter(mb, v.x0, v.z0, v.x1, v.z1, y, r, { density: 0.8 }, lod);
      else if (!w && !lod)
        waterTank(mb, mid(v), v.z0 + dz(v) * 0.4, y + 0.5, { kind: 'round', w: 1.1, h: 1.2, legs: 0.6 }, lod);
    });
    litter(S, front(S, P.q.z1), 3, { kinds: KIT });
    litter(S, { x0: P.q.x0, x1: P.q.x1, z0: -S.Z + 0.3, z1: P.q.z0 - 0.2 }, 2, { kinds: KIT, people: 0 });
    S.finish({ ground: r.pick(['concrete', 'stone', 'soil']) });
  },
);

export const archetypes = [
  brick,
  loft,
  pavilion,
  boathouse,
  brewery,
  hotel,
  flats,
  canal,
  market,
  theatre,
  aqua,
  rowing,
  gallery,
  silo,
  tower,
  hall,
  funaya,
  fisher,
  nets,
  drying,
  icehouse,
  shrine,
  coop,
  stack,
];
archetypes.forEach(fitFar); // far boxes follow the mesh of lod 2
