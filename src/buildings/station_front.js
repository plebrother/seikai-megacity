// Buildings around stations (lots with use station_front, and rarely ordinary lots of busy zones) and the market places of the city (use market).
//
// How a building is made. plan(b, rng) decides size, massing and colours: { q, vols, hex, roof, fac, ... }; far() and all lods start from it, draw(S, P) adds everything else.
//  - vols are boxes for massing() of the kit. `gf` lists the sides whose ground floor is built from units (front()): shops, display windows, portals, lobbies, passages, garages.
//    `poly` volumes (chamfered, round) are drawn as prisms on their own. `top` = pitched or vaulted roof.
//  - Wall keeps a list of what hangs on one wall of a volume, so nothing overlaps and nothing sticks out further than the room up to the lot border.
//  - Site keeps the claimed rectangles of the ground (cars, trees, stalls, benches, people), collects paving and gates, and draws walls, roofs and the slab at the end.
//  - Random numbers: S.r is drawn alike on every lod, every part gets a private stream from sub().
import { posterWall } from './cbd_blindwalls.js';
import { fitFar } from './farfit.js';
import { M, FAR } from '../../core/matids.js';
import { BFLAG, LAYER } from '../../core/constants.js';
import { Rng } from '../../core/rng.js';
import { mixHex } from '../../core/plantkit.js';
import {
  onSide,
  onWall,
  at,
  beam,
  disc,
  hollow,
  sweep,
  strip,
  sheet,
  outline,
  lotBase,
  fence,
  fenceLot,
  plantBed,
  prop,
  sash,
  door,
  awning,
  acColumn,
  meterBoxes,
  pipeRun,
  cableBox,
  vent,
  lampWall,
  ductRiser,
  rollerDoor,
  fireEscape,
  gableRoof,
  hipRoof,
  barrelRoof,
  leanTo,
  sawtooth,
  skylight,
  solarArray,
  roofClutter,
  roofGarden,
  cafeTables,
  goods,
  planterPot,
  noren,
  lantern,
  trashCorner,
  bikeShed,
  massing,
  drawMass,
  parapet,
  bladeSigns,
  billboardFrame,
  standSign,
  nobori,
  neonOutline,
  shopFront,
  parkedCars,
  hvacRow,
  railing,
  straightStair,
  chamferedCorner,
  roundedCorner,
  loadingDock,
  laundryFrame,
  vary,
} from '../../core/buildkit.js';
export const family = 'station_front';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t,
  TAU = Math.PI * 2,
  HALF = Math.PI / 2,
  sub = (r) => new Rng(r.uint()),
  range = (n) => Array.from({ length: Math.max(0, n) }, (_, i) => i);
const qz = (mb, x0, y0, x1, y1, z) => mb.box(x0, y0, z, x1, y1, z, 'Z'),
  mid = (q) => (q.x0 + q.x1) / 2;
const WHITE = [0xf4f1ea, 0xeef1f2, 0xf2ede4, 0xe6edf2, 0xf3ece2, 0xe3e8ec],
  STONE = [0xf1eadb, 0xe9dfcc, 0xe6d8c2, 0xefe2cd, 0xdfe3e2, 0xead2bd],
  WARM = [0xd98b66, 0xc8705a, 0xe2a77a, 0xb9695a, 0xebc49a],
  PASTEL = [0xf6d9d2, 0xf7e6b8, 0xcfe6d6, 0xcfe0f2, 0xe4d8ee, 0xf3cfae, 0xbfe0e2],
  GLASS = [0x9cc7ea, 0xb5d8f2, 0x8fc0e8, 0xa9d3e8, 0xc9e4f4];
const POP = [0xf2b33c, 0xe8604c, 0x4f9fd8, 0x5fb89a, 0xe0789a, 0xef8a4a, 0x35a3a8, 0x5b6fb5],
  ROOFS = [0xc3ccd2, 0xb5c0c8, 0xd3d8d8, 0x9dbfa2, 0xa9c4d8],
  STEEL = 0x8b99a8,
  LIT = 0xfff0cc,
  MARK = LAYER.MARKING;
/** Atlas slots by trade: h boards 4:1, v blades 1:4, s plates 1:1 (texts in src/materials/signs-names.js). */
const SLOT = {
  dept: { h: [6, 6, 24, 13], v: [25, 25, 11], s: [30, 31, 19] },
  food: {
    h: [40, 41, 43, 44, 45, 46, 48, 49, 50, 51, 52, 53, 54, 56, 57, 58],
    v: [0, 2, 4, 5, 7, 9, 10, 14, 16, 17, 19, 20, 22, 26, 28],
    s: [7, 8, 9, 10, 11, 12, 29],
  },
  shop: {
    h: [0, 1, 2, 3, 4, 5, 8, 9, 10, 12, 13, 14, 15, 17, 18, 22, 25, 26, 28, 30, 31, 33, 34, 37, 38],
    v: [6, 11, 21, 25, 57, 59],
    s: [2, 7, 8, 9, 13, 14, 17, 18, 19, 22, 29, 30],
  },
  office: {
    h: [60, 61, 64, 65, 66, 67, 70, 72, 73, 74, 77, 79],
    v: [57, 58, 59, 60, 61, 63, 65, 67, 70, 72, 73],
    s: [14, 15, 18, 2],
  },
  school: { h: [69, 69, 62, 75], v: [64, 64, 71, 62], s: [13, 31, 22] },
  bank: { h: [63, 71], v: [68, 68, 63], s: [31, 25] },
  hotel: { h: [76], v: [74, 74, 42], s: [21] },
  fun: { h: [80, 82, 88, 89, 91, 81], v: [1, 5, 12, 13, 18, 24, 31], s: [22, 23] },
  market: { h: [11, 19, 27, 11, 57, 37, 125], v: [7, 27, 32, 22, 20], s: [11, 9, 19, 29, 6] },
  super: { h: [19, 11, 19], v: [7, 27], s: [6, 4, 5] },
  info: { h: [29, 71], v: [25, 71], s: [31, 24, 16] },
  konbini: { h: [20, 36], v: [19], s: [4, 5, 6] },
};
const slot = (r, t, k = 'h') => r.pick(SLOT[t][k]);
const GROUP = { food: 'food', fun: 'fun', office: 'office', school: 'office', bank: 'office' };

// ================================================================================================ position in the lot
/** Half sizes, height of the street below the lot, depth of the steps that bridge it, sides with a street. */
const geo = (b) => {
  const H = Math.max(0, -(b.front || 0)),
    up = H > 0.3;
  return {
    X: b.w / 2,
    Z: b.d / 2,
    H,
    up,
    sd: up ? Math.min((Math.ceil(H / 0.175) - 1) * 0.29, b.d * 0.28) : 0,
    R: !!(b.flags & BFLAG.SIDE_R),
    L: !!(b.flags & BFLAG.SIDE_L),
  };
};
/** Footprint q: gaps to the borders, largest size W x D; what is left becomes yard at the side (al 0..1) and at the back. Always the same number of draws. */
function place(b, r, { front = [0.9, 1.8], back = [1.3, 2.8], side = [0.3, 0.5], W = 99, D = 99 } = {}) {
  const g = geo(b),
    fr = r.f(...front),
    bk = r.f(...back),
    sl = r.f(...side),
    sr = r.f(...side),
    st = r.f(0.85, 1.25),
    al = r.next(),
    gl = g.L ? st : sl,
    gr = g.R ? st : sr,
    free = b.w - gl - gr,
    w = Math.min(free, W),
    gap = Math.max(fr, g.up ? g.sd + 0.75 : 0),
    d = Math.min(b.d - bk - gap, D);
  const x0 = -g.X + gl + (free - w) * (free - w < 3 ? 0.5 : al < 0.35 ? 0 : al > 0.65 ? 1 : 0.5),
    z1 = g.Z - gap;
  return {
    ...g,
    q: { x0, x1: x0 + w, z0: z1 - d, z1 },
    w,
    d,
    gap,
    back: b.d - gap - d,
    open: ['f', ...(g.R ? ['r'] : []), ...(g.L ? ['l'] : [])],
    s: al < 0.5 ? -1 : 1,
  };
}
const vol = (q, y0, y1, o) => ({ x0: q.x0, z0: q.z0, x1: q.x1, z1: q.z1, y0, y1, ...o }),
  cut = (q, l = 0, r = 0, b = 0, f = 0) => ({ x0: q.x0 + l, x1: q.x1 - r, z0: q.z0 + b, z1: q.z1 - f });
/** Facade materials: f on the street sides, party on the walls towards neighbours, back behind. */
const sides = (P, f, party = M.PLASTER, back = M.WIN_SMALL) => ({ f, r: P.R ? f : party, l: P.L ? f : party, b: back });
/** Rounded rectangle as a polygon. */
const rr = (x0, z0, x1, z1, r, n = 5) =>
  [
    [x1 - r, z1 - r, 0],
    [x0 + r, z1 - r, 1],
    [x0 + r, z0 + r, 2],
    [x1 - r, z0 + r, 3],
  ].flatMap(([x, z, k]) =>
    range(n + 1).map((i) => {
      const a = (k + i / n) * HALF;
      return [x + Math.cos(a) * r, z + Math.sin(a) * r];
    }),
  );

// ================================================================================================ one wall
class Wall {
  constructor(S, v, side) {
    const X = side === 'f' || side === 'b',
      out = side === 'f' || side === 'r',
      p = v[{ f: 'z1', r: 'x1', b: 'z0', l: 'x0' }[side]],
      o = v[{ f: 'x0', r: 'z1', b: 'x1', l: 'z0' }[side]],
      inv = side === 'r' || side === 'b',
      c = (a) => (inv ? o - a : a - o),
      lim = X ? S.Z : S.X,
      lo = lim - Math.abs(out ? p : -p) * (Math.sign(out ? p : -p) || 1) - 0.03;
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
      c,
      lo,
      hi: S.P.open.includes(side) ? lo + 0.7 : lo,
    });
    for (const w of S.vols)
      if (
        w !== v &&
        !w.poly &&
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
      x0 > 0.03 &&
      x1 < this.L - 0.03 &&
      y0 >= this.y0 - 1e-6 &&
      y1 <= this.y1 - 0.02 &&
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
  /** Takes x +- w / 2, y .. y + h if it is free and the thing (d deep) has room, then draws it in the wall frame. */
  put(x, y, w, h, d, fn) {
    if (d > (y >= 2.6 ? this.hi : this.lo) || !this.free(x - w / 2, x + w / 2, y, y + h)) return false;
    this.claim(x - w / 2, x + w / 2, y, y + h);
    this.run(fn);
    return true;
  }
  /** Sign board (kind h, v, s) on a coloured box, y = lower edge. Boards over 7 m2 stay on lod 2. */
  board(k, s, x, y, w, h, { hex = 0xf4f1ea, d = 0.22, neon } = {}) {
    const e = neon ? 0.3 : 0.1;
    return this.put(x, y - e, w + 2 * e, h + 2 * e, d + 0.05, (mb, lod) => {
      const a = k === 'h' ? Math.min(w, h * 4.5) : k === 'v' ? Math.min(w, h / 3.4) : Math.min(w, h),
        c = k === 'h' ? Math.min(h, w / 3.4) : k === 'v' ? Math.min(h, w * 4.5) : a,
        Y = y + h / 2;
      if (lod > 1) {
        if (w * h > 7) mb.sign(k, s, x, Y, 0.31, a, c);
        return;
      }
      if (lod) {
        if (a < w * 0.9) {
          mb.use(hex, M.PLAIN);
          qz(mb, x - w / 2, y, x + w / 2, y + h, 0.1);
          mb.sign(k, s, x, Y, 0.21, a, c);
        } else mb.sign(k, s, x, Y, 0.12, a, c);
        return;
      }
      mb.use(hex, M.PLAIN).box(x - w / 2 - 0.08, y - 0.08, 0, x + w / 2 + 0.08, y + h + 0.08, d, 'xXyYZ');
      mb.sign(k, s, x, Y, d + 0.03, a, c);
      if (neon) {
        const m = w / 2 + 0.2,
          n = h / 2 + 0.2,
          Z = d * 0.6;
        neonOutline(
          mb,
          [
            [x - m, Y - n, Z],
            [x + m, Y - n, Z],
            [x + m, Y + n, Z],
            [x - m, Y + n, Z],
          ],
          { hex: neon, closed: true, r: 0.04 },
        );
      }
    });
  }
  /** Video wall. */
  screen(x, y, w, h) {
    return this.put(x, y, w, h, 0.45, (mb, lod) => {
      const o = lod > 1 ? 0.32 : lod ? 0.17 : 0.42,
        m = lod ? 0 : 0.2,
        a = x - w / 2,
        c = x + w / 2;
      if (!lod) mb.use(0x55657e, M.PLAIN).box(a, y, 0, c, y + h, 0.38, 'xXyYZ');
      mb.use(0xffffff, M.SCREEN).quad(
        [a + m, y + m, o],
        [c - m, y + m, o],
        [c - m, y + h - m, o],
        [a + m, y + h - m, o],
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
      );
    });
  }
  /** Hanging cloth with an emblem. */
  cloth(x, y1, w, h, hex, s) {
    return this.put(x, y1 - h - 0.1, w + 0.2, h + 0.2, 0.2, (mb, lod) => {
      const o = lod > 1 ? 0.3 : lod ? 0.11 : 0.12;
      mb.use(hex, M.PLAIN);
      qz(mb, x - w / 2, y1 - h, x + w / 2, y1, o);
      if (lod > 1) return;
      const a = w * 0.76;
      mb.sign('s', s, x, y1 - a * 0.75, o + (lod ? 0.1 : 0.03), a, a);
      if (lod) return;
      mb.use(mixHex(hex, 0xffffff, 0.5), M.PLAIN);
      qz(mb, x - w / 2 + 0.1, y1 - h + 0.3, x + w / 2 - 0.1, y1 - h + 0.5, o + 0.03);
      mb.use(0xb9c4cc, M.PLAIN);
      for (const e of [y1, y1 - h - 0.05])
        mb.box(x - w / 2 - 0.06, e, 0, x + w / 2 + 0.06, e + 0.05, o + 0.03, 'xXyYZ');
    });
  }
  /** Parts of x0..x1 where nothing hangs between y0 and y1. */
  gaps(y0, y1, x0 = 0, x1 = this.L, min = 0.2, e = 0.03) {
    const o = [];
    let s = x0;
    for (const [a, b] of this.used
      .filter((q) => q[2] < y1 + e && q[3] > y0 - e)
      .map((q) => [q[0], q[1]])
      .sort((a, b) => a[0] - b[0])) {
      if (Math.min(a - e, x1) - s > min) o.push([s, Math.min(a - e, x1)]);
      s = Math.max(s, b + e);
    }
    if (x1 - s > min) o.push([s, x1]);
    return o;
  }
  /** Horizontal bar, broken by everything that already hangs there. */
  bar(y0, y1, hex, d = 0.06, mat = M.PLAIN, x0 = 0, x1 = this.L) {
    if (y0 < this.y0 - 1e-6 || y1 > this.y1 + 1e-6 || d > this.hi) return this;
    for (const [a, c] of this.gaps(y0, y1, x0, x1)) {
      this.claim(a, c, y0, y1).run((mb, lod) => {
        if (lod > 1 ? y1 - y0 > 0.8 : !lod || y1 - y0 > 0.24)
          mb.use(hex, mat).box(
            a,
            y0,
            0,
            c,
            y1,
            lod > 1 ? 0.3 : lod ? Math.max(0.1, d) : d,
            lod > 1 ? 'Z' : lod ? 'yYZ' : 'xXyYZ',
          );
      });
    }
    return this;
  }
  /** Vertical ribs on the n + 1 lines between n bays; ribs that would hit something are left out. */
  ribs(n, y0, y1, hex, { w = 0.3, d = 0.2, mat = M.PLASTER, a = 0, e = this.L } = {}) {
    for (let i = 0; i <= n; i++) {
      const x = clamp(lerp(a, e, i / n), w / 2 + 0.04, this.L - w / 2 - 0.04);
      if (d <= this.hi && this.free(x - w / 2, x + w / 2, y0, y1, 0.02)) {
        this.claim(x - w / 2, x + w / 2, y0, y1);
        if (this.lod < 2 && !(this.lod && i % 2 && n > 6))
          this.run((mb, lod) =>
            mb.use(hex, mat).box(x - w / 2, y0, 0, x + w / 2, y1, lod ? Math.max(0.1, d) : d, lod ? 'xXZ' : 'xXyYZ'),
          );
      }
    }
    return this;
  }
  /** Stack of blade signs, x near an end of the wall. */
  blades(x, y0, y1, { w = 0.9, group = 'shop', one = false } = {}, r) {
    const m = Math.min(w, this.hi - 0.22),
      R = sub(r);
    if (m > 0.45 && this.free(x - 0.15, x + 0.15, y0, y1, 0.04)) {
      this.claim(x - 0.2, x + 0.2, y0, y1);
      this.run((mb, lod) => bladeSigns(mb, x, y0, y1, 0, { group, w: m, one }, R, lod));
    }
    return this;
  }
  /** Technical things and doors on a back or side wall. */
  life(r, n = 6, { doors = 1, ground = this.y0 < 0.01, roller = 0 } = {}) {
    const q = sub(r),
      L = this.L,
      Y = this.y0;
    if (L < 2) return this;
    if (ground) {
      for (let i = 0; i < roller; i++) {
        const w = q.f(2.6, 3.6),
          x = q.f(w / 2 + 0.3, Math.max(w / 2 + 0.31, L - w / 2 - 0.3));
        this.put(x, Y, w + 0.3, 3.1, 0.2, (mb, lod) => rollerDoor(mb, x - w / 2, x + w / 2, Y, 0, 2.7, {}, lod));
      }
      for (let i = 0; i < doors; i++) {
        const x = q.f(0.9, L - 0.9),
          c = q.pick([0x9fb4c4, 0xc3ccd2, 0x7f93a8]);
        this.put(x, Y, 1.4, 2.45, 0.14, (mb, lod) => door(mb, x, Y, 0, 0.95, 2.1, { kind: 'metal', hex: c }, lod));
      }
    }
    for (let i = 0; i < n; i++) {
      const x = q.f(0.5, L - 0.5),
        k = q.i(0, 5),
        h = this.y1 - Y,
        kind = q.pick(['hood', 'grille', 'round']);
      if (k === 0)
        this.put(x, Y + 0.02, 0.3, h - 0.3, 0.2, (mb, lod) =>
          pipeRun(mb, x, Y + 0.05, this.y1 - 0.35, 0, { shoe: ground }, lod),
        );
      else if (k === 1 && ground)
        this.put(x, Y + 1.1, 1.1, 0.7, 0.15, (mb, lod) => meterBoxes(mb, x, Y + 1.25, 0, 3, {}, lod));
      else if (k === 2 && ground)
        this.put(x, Y + 0.6, 0.5, 2, 0.21, (mb, lod) => cableBox(mb, x, Y + 0.6, 0, { up: 1.3 }, lod));
      else if (k === 3) this.put(x, Y + 2.4, 0.5, 0.5, 0.25, (mb, lod) => vent(mb, x, Y + 2.45, -0.012, { kind }, lod));
      else if (k === 4 && ground)
        this.put(x, Y + 2.45, 0.3, 0.4, 0.16, (mb, lod) => lampWall(mb, x, Y + 2.5, 0, 'box', {}, lod));
      else if (h > 3)
        this.put(x, Y + 0.4, 0.7, h - 0.9, 0.86, (mb, lod) =>
          ductRiser(mb, x, 0, Y + 0.5, this.y1 - 0.75, { w: 0.45, d: 0.36 }, lod),
        );
    }
    return this;
  }
  /** Column of air conditioners, one per storey. */
  acs(x, n, fh, r) {
    const R = sub(r);
    if (this.lo > 0.42 && this.free(x - 0.85, x + 0.85, this.y0 + 0.1, this.y0 + n * fh - 0.4)) {
      this.claim(x - 0.85, x + 0.85, this.y0, this.y0 + n * fh - 0.3);
      this.run((mb, lod) => acColumn(mb, x, 0, this.y0, n, fh, { skip: 0.5 }, R, lod));
    }
    return this;
  }
}

/** Windows of a shop on an upper floor (no door). */
function upperShop(...a) {
  return shopFront(...a);
}

// ================================================================================================ the lot
class Site {
  constructor(b, mb, lod, rng, P) {
    Object.assign(this, {
      b,
      mb,
      lod,
      P,
      ...geo(b),
      r: sub(rng),
      q: sub(rng),
      used: [],
      areas: [],
      gates: [],
      vols: P.vols || [],
      foot: [],
      walls: new Map(),
      after: [],
    });
    for (const v of this.vols)
      if (v.y0 < 0.01) {
        this.claim(v.x0 - 0.05, v.z0 - 0.05, v.x1 + 0.05, v.z1 + 0.05);
        if (!v.poly) this.foot.push(v);
      }
  }
  claim(x0, z0, x1, z1) {
    this.used.push([x0, z0, x1, z1]);
    return this;
  }
  free(x0, z0, x1, z1, e = 0.05) {
    return (
      x0 > -this.X + 0.06 &&
      x1 < this.X - 0.06 &&
      z0 > -this.Z + 0.06 &&
      z1 < this.Z - 0.04 &&
      !this.used.some((q) => q[0] < x1 + e && q[2] > x0 - e && q[1] < z1 + e && q[3] > z0 - e)
    );
  }
  /** Claims the rectangle round (x, z) and draws there. */
  put(x, z, w, d, fn) {
    if (!this.free(x - w / 2, z - d / 2, x + w / 2, z + d / 2)) return false;
    this.claim(x - w / 2, z - d / 2, x + w / 2, z + d / 2);
    fn?.(x, z);
    return true;
  }
  prop(id, x, z, yaw = 0, w = 1, d = w, y = 0, k = 1) {
    return this.put(x, z, w, d, () => {
      if (this.lod < 2) prop(this.mb, id, x, y, z, yaw, k, 1 + (Math.round(Math.abs(x * 7 + z * 13)) % 97));
    });
  }
  /** n things at random places of a box; fn(x, z, i). */
  some(q, n, w, d, fn, r = this.q) {
    let k = 0;
    if (q.x1 - q.x0 < w || q.z1 - q.z0 < d) return 0;
    for (let i = 0; i < n * 4 && k < n; i++) {
      const x = r.f(q.x0 + w / 2, q.x1 - w / 2),
        z = r.f(q.z0 + d / 2, q.z1 - d / 2);
      if (this.put(x, z, w, d, (a, c) => fn(a, c, k))) k++;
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
  /** Way in for vehicles: free strip at the front, a ramp when the street lies lower. */
  drive(x, w = 6) {
    const x0 = clamp(x - w / 2, -this.X + 0.3, this.X - 0.3 - w),
      x1 = x0 + w,
      D = this.up ? clamp(this.H / 0.16, this.H / 0.3, this.b.d * 0.6) : 1;
    this.gates.push({ kind: this.up ? 'ramp' : 'none', x0, x1, depth: D, maxDepth: 5 });
    this.claim(x0 - 0.1, this.Z - D, x1 + 0.1, this.Z);
    return (x0 + x1) / 2;
  }
  /** Steps over the whole width x0..x1 when the street lies lower. */
  steps(x0, x1) {
    if (this.up) {
      this.gates.push({ kind: 'steps', x0, x1, maxDepth: this.sd });
      this.claim(x0 - 0.15, this.Z - this.sd - 0.35, x1 + 0.15, this.Z);
    }
    return this;
  }
  wall(v, s) {
    const k = this.vols.indexOf(v) + s;
    let w = this.walls.get(k);
    if (!w) this.walls.set(k, (w = new Wall(this, v, s)));
    return w;
  }
  /** fn(wall, side) for the street sides of a volume. */
  street(v, fn) {
    for (const s of this.P.open) fn(this.wall(v, s), s);
    return this;
  }
  /** Undersides of a volume where nothing stands below. */
  under(v, hex = mixHex(v.hex, 0xffffff, 0.35), lights = 0) {
    if (this.lod > 1) return;
    let R = [{ x0: v.x0, z0: v.z0, x1: v.x1, z1: v.z1 }];
    for (const c of this.vols)
      if (c !== v && c.y0 < v.y0 - 0.01 && c.y1 > v.y0 - 0.01)
        R = R.flatMap((r) => {
          if (c.x0 >= r.x1 - 1e-6 || c.x1 <= r.x0 + 1e-6 || c.z0 >= r.z1 - 1e-6 || c.z1 <= r.z0 + 1e-6) return [r];
          const o = [],
            z0 = Math.max(r.z0, c.z0),
            z1 = Math.min(r.z1, c.z1);
          if (c.z0 > r.z0) o.push({ ...r, z1: c.z0 });
          if (c.z1 < r.z1) o.push({ ...r, z0: c.z1 });
          if (c.x0 > r.x0) o.push({ x0: r.x0, x1: c.x0, z0, z1 });
          if (c.x1 < r.x1) o.push({ x0: c.x1, x1: r.x1, z0, z1 });
          return o;
        });
    for (const r of R) {
      this.mb.use(hex, M.PLASTER).box(r.x0, v.y0, r.z0, r.x1, v.y0, r.z1, 'y');
      if (lights && !this.lod && r.z1 - r.z0 > 0.8 && r.x1 - r.x0 > 2) {
        const n = Math.max(1, Math.round((r.x1 - r.x0) / lights)),
          z = (r.z0 + r.z1) / 2;
        this.mb.use(LIT, M.EMISSIVE, 130);
        for (const i of range(n)) {
          const x = lerp(r.x0, r.x1, (i + 0.5) / n);
          this.mb.box(x - 0.5, v.y0 - 0.03, z - 0.1, x + 0.5, v.y0 - 0.03, z + 0.1, 'y');
        }
      }
    }
  }
  /** Walls and roofs of all volumes, then the slab. */
  build(o = {}) {
    this.party();
    const { mb, lod, b, P } = this,
      B = this.vols.filter((v) => !v.poly),
      V = massing(B.map((v) => ({ ...v, y0: lod > 1 && v.y0 === 0 ? -b.drop : v.y0, mats: this.mats(v) })));
    for (const v of V)
      if (v.top || v.bare) {
        v.roofs = v.bare ? v.roofs : [];
        v.edge = false;
      }
    if (V.length) drawMass(mb, V, { mats: M.PLASTER, edge: { kind: 'coping', h: 0.7 } }, lod);
    for (const v of V) if (v.top) topOf(mb, v, lod);
    for (const v of this.vols)
      if (v.poly) {
        const g = v.gf ? v.y0 + v.gf : v.y0,
          y = lod > 1 && v.y0 === 0 ? -b.drop : g;
        mb.use(v.hex, M.PLASTER).prism(v.poly, y, v.y1, {
          sideMat: v.mat,
          bay: v.bay,
          floorH: v.floorH,
          topHex: v.roof ?? 0xc3ccd2,
          topMat: M.ROOF_FLAT,
        });
        if (lod < 2) parapet(mb, v.poly, v.y1, { kind: 'coping', h: 0.8, hex: v.hex, ...v.edge, surface: false }, lod);
      }
    lotBase(b, mb, lod, {
      open: this.foot.reduce((a, f) => a + (f.x1 - f.x0) * (f.z1 - f.z0), 0) < b.w * b.d * 0.45,
      kind: P.pave ?? 'paving',
      ...o,
      yards: this.areas,
      footprint: this.foot,
      front: this.gates.length ? this.gates : { kind: 'steps', x0: -0.8, x1: 0.8, maxDepth: Math.max(0.8, this.sd) },
      rim: false,
    });
  }
  mats(v) {
    const m = v.mats ?? M.PLASTER;
    if (v.custom && this.lod < 2) return { f: -1, r: -1, b: -1, l: -1 };
    if (!v.gf) return m;
    const o = typeof m === 'number' ? { f: m, r: m, b: m, l: m } : { ...m };
    for (const s of v.gf) o[s] = this.lod > 1 ? M.STORE_GLASS : -1;
    return o;
  }
  /** High blind walls towards the neighbours: strips of stair and corridor windows, now and then a painted sign. */
  party() {
    const r = sub(this.r);
    for (const v of this.vols) {
      const R = sub(r),
        h = v.y1 - v.y0;
      if (v.poly || v.custom || v.bare || h < 5.5 || v.y1 < 8) continue;
      const m = v.mats ?? M.PLASTER;
      for (const s of ['l', 'r', 'b']) {
        const e = sub(R),
          id = typeof m === 'number' ? m : m[s],
          n = e.i(1, 3),
          k = e.chance(0.55),
          ad = slot(e, 'shop', 's'),
          x = e.f(0.3, 0.7),
          c = e.chance(0.5) ? 0 : 1;
        if (this.lod > 1 || this.P.open.includes(s) || (id !== M.PLASTER && id !== M.METAL_PANEL)) continue;
        const w = this.wall(v, s),
          L = w.L,
          fh = v.floorH > 2 ? v.floorH : 3.6,
          y0 = v.y0 + (v.y0 < 0.01 ? fh : 0.3),
          y1 = v.y1 - 0.5,
          q = Math.min(L * 0.5, (y1 - y0) * 0.45, 7);
        if (L < 4 || y1 - y0 < 2.4) continue;
        if (k && q > 3.4)
          w.put(L * x, y1 - q - 0.6, q, q, 0.02, (mb, l) =>
            mb.sign('s', ad, L * x, y1 - q / 2 - 0.6, l ? 0.1 : 0.03, q, q),
          );
        for (let i = 0; i < n; i++) {
          const X = n === 1 ? L * (c ? 0.82 : 0.18) : lerp(L * 0.14, L * 0.86, i / (n - 1)),
            W = i === c ? 2.6 : 1.3;
          w.put(X, y0, W + 0.1, y1 - y0 - 0.1, 0.05, (mb, l) =>
            mb.facade(
              X - W / 2,
              l ? 0.1 : 0.04,
              X + W / 2,
              l ? 0.1 : 0.04,
              y0 + 0.05,
              y1 - 0.05,
              M.WIN_SMALL,
              1.3,
              (y1 - y0 - 0.1) / Math.max(1, Math.round((y1 - y0) / fh)),
              v.hex,
            ),
          );
        }
      }
    }
  }
  /** Fence along the sides without a street. */
  border(kind = 'mesh', h = 1.5, o = {}) {
    const s = `${this.R ? '' : 'r'}b${this.L ? '' : 'l'}`;
    fenceLot(this.mb, this.b, { kind, h, sides: s, inset: kind === 'hedge' ? 0.4 : 0.2, ...o }, this.lod);
    return this;
  }
  roof(v, o = {}) {
    const r = sub(this.r),
      up = this.vols
        .filter(
          (u) =>
            u !== v && u.y1 > v.y1 + 0.3 && u.y0 < v.y1 + 3 && u.x0 < v.x1 && u.x1 > v.x0 && u.z0 < v.z1 && u.z1 > v.z0,
        )
        .map((u) => ({ x0: u.x0 - 0.2, x1: u.x1 + 0.2, z0: u.z0 - 0.2, z1: u.z1 + 0.2 })); // higher parts of the house that stand on this roof
    return roofClutter(
      this.mb,
      v.x0,
      v.z0,
      v.x1,
      v.z1,
      v.y1,
      r,
      { density: 0.5, home: false, hex: v.hex, ...o, avoid: [...(o.avoid || []), ...up] },
      this.lod,
    );
  }
}
function topOf(mb, v, lod) {
  const { k, ...o } = v.top,
    q = [v.x0, v.z0, v.x1, v.z1, v.y1];
  if (k === 'gable') gableRoof(mb, ...q, o.rise, { gable: v.hex, ...o }, lod);
  else if (k === 'hip') hipRoof(mb, ...q, o.rise, o, lod);
  else if (k === 'barrel') barrelRoof(mb, ...q, { wall: v.hex, ...o }, lod);
  else if (k === 'shed') leanTo(mb, ...q, { wall: v.hex, ...o }, lod);
  else if (k === 'saw') sawtooth(mb, ...q, { wall: v.hex, ...o }, lod);
}

// ================================================================================================ ground floor units: they ARE the wall x0..x1, 0..h (wall frame)
const FLOOR = 0.04; // floors of recesses lie this much above the slab
const U = {
  shop(mb, x0, x1, h, r, lod, o) {
    const t = o.trade ?? 'shop',
      R = sub(r),
      s = slot(r, t),
      a = r.next();
    (o.up ? upperShop : shopFront)(
      mb,
      x0,
      x1,
      0,
      0,
      h,
      {
        upper: o.up,
        group: GROUP[t] || 'shop',
        kind: o.kind,
        slot: s,
        front: o.front ?? 0.9,
        hex: a < 0.5 ? o.hex : undefined,
        ...(o.awning === false || h > 4.6 ? { awning: false } : {}),
        ...((o.front ?? 0.9) < 0.8 ? { goods: false } : {}),
        ...o.so,
      },
      R,
      lod,
    );
  },
  wall(mb, x0, x1, h, r, lod, o) {
    const k = r.i(0, 3),
      s = slot(r, 'shop', 's');
    mb.use(o.hex, o.mat);
    qz(mb, x0, 0, x1, h, 0);
    if (lod || x1 - x0 < 1.6) return;
    const x = (x0 + x1) / 2;
    if (k < 2) {
      mb.use(0xe9ecee, M.PLAIN).box(x - 0.55, 0.9, 0, x + 0.55, 2.4, 0.07, 'xXyYZ');
      mb.use(0xfffaea, M.EMISSIVE, 70);
      qz(mb, x - 0.48, 0.97, x + 0.48, 2.33, 0.095);
      mb.sign('s', s, x, 1.7, 0.125, 0.86, 0.86);
    } else if (k === 2) lampWall(mb, x, 2.5, 0, 'tube', {}, lod);
  },
  /** Display window. */
  vit(mb, x0, x1, h, r, lod, o) {
    const p = o.pier ?? 0.35,
      t = h - (o.head ?? 0.9),
      a = x0 + p,
      c = x1 - p,
      n = Math.max(1, Math.round((c - a) / 2.3));
    if (lod) {
      mb.facade(x0, 0, x1, 0, 0, h, M.STORE_GLASS, 3.4, h, o.hex);
      return;
    }
    mb.use(o.hex, o.mat);
    qz(mb, x0, 0, a, t, 0);
    qz(mb, c, 0, x1, t, 0);
    qz(mb, x0, t, x1, h, 0);
    qz(mb, a, 0, c, 0.42, 0);
    hollow(mb, a, 0.42, -0.35, c, t, 0, 'xXyY');
    sash(mb, a, 0.42, c, t, -0.35, { nx: n, ny: t > 4 ? 2 : 1, hex: o.frame, glass: 'display', t: 0.07 });
  },
  /** Recessed row of glass doors with a lit ceiling. */
  port(mb, x0, x1, h, r, lod, o) {
    const p = o.pier ?? 0.35,
      t = h - (o.head ?? 0.9),
      a = x0 + p,
      c = x1 - p,
      d = o.rec ?? 1.4,
      n = clamp(Math.round((c - a) / 1.7), 1, 8),
      hd = Math.min(2.5, t - 0.3);
    if (lod) {
      mb.facade(x0, 0, x1, 0, 0, h, M.STORE_GLASS, 3, h, o.hex);
      return;
    }
    mb.use(o.hex, o.mat);
    qz(mb, x0, 0, a, t, 0);
    qz(mb, c, 0, x1, t, 0);
    qz(mb, x0, t, x1, h, 0);
    hollow(mb, a, FLOOR, -d, c, t, 0, 'xXY');
    mb.use(0xd6cfc2, M.TILE_SMALL).box(a, 0, -d, c, FLOOR, 0, 'YZ');
    for (const i of range(n))
      sash(mb, lerp(a, c, i / n), FLOOR, lerp(a, c, (i + 1) / n), hd, -d, {
        t: 0.08,
        hex: o.frame,
        glass: 'display',
        nx: 2,
      });
    sash(mb, a, hd, c, t, -d, { t: 0.07, nx: n, hex: o.frame });
    mb.use(LIT, M.EMISSIVE, 150);
    const m = Math.max(1, n >> 1);
    for (const i of range(m)) {
      const x = lerp(a, c, (i + 0.5) / m);
      mb.box(x - 0.5, t - 0.03, -d * 0.6, x + 0.5, t - 0.03, -d * 0.4, 'y');
    }
  },
  /** Stair and lift lobby with the directory of the tenants. */
  lob(mb, x0, x1, h, r, lod, o) {
    const n = Math.min(o.floors ?? 5, 7),
      S = range(n).map(() => slot(r, r.pick(o.trades || ['food', 'office', 'fun']))),
      t = Math.min(2.8, h - 0.4),
      a = x0 + Math.min(0.85, (x1 - x0) * 0.34),
      c = x1 - 0.14,
      d = 1.3;
    if (lod) {
      mb.use(mixHex(o.hex, 0x3a4660, 0.25), M.PLAIN);
      qz(mb, x0, 0, x1, h, 0);
      return;
    }
    mb.use(o.hex, o.mat);
    qz(mb, x0, 0, a, h, 0);
    qz(mb, c, 0, x1, t, 0);
    qz(mb, a, t, x1, h, 0);
    hollow(mb, a, FLOOR, -d, c, t, 0, 'xXYz');
    mb.use(0xcfc8ba, M.TILE_SMALL).box(a, 0, -d, c, FLOOR, 0, 'YZ');
    const lx = (a + c) / 2,
      w = Math.min(1.15, (c - a) * 0.7),
      dw = a - x0 - 0.12;
    mb.use(0xc3ccd4, M.METAL_PANEL);
    qz(mb, lx - w / 2, FLOOR, lx + w / 2, 2.15, -d + 0.04);
    mb.use(0x7d8b9c, M.PLAIN);
    qz(mb, lx - 0.012, FLOOR, lx + 0.012, 2.15, -d + 0.07);
    mb.use(LIT, M.EMISSIVE, 170).box(lx - 0.35, t - 0.03, -0.8, lx + 0.35, t - 0.03, -0.55, 'y');
    if (dw > 0.4) {
      const X = (x0 + a) / 2;
      mb.use(0x55657e, M.PLAIN).box(X - dw / 2 - 0.03, 2.05 - n * 0.2, 0, X + dw / 2 + 0.03, 2.1, 0.06, 'xXyYZ');
      S.forEach((s, i) => mb.sign('h', s, X, 1.97 - i * 0.2, 0.085, dw, dw / 4));
    }
  },
  /** Lit passage through the building: shop windows on both sides, daylight at the far end. */
  pass(mb, x0, x1, h, r, lod, o) {
    const p = 0.4,
      t = h - (o.head ?? 0.9),
      a = x0 + p,
      c = x1 - p,
      d = o.deep ?? 9,
      s = slot(r, 'food', 's'),
      l = range(4).map(() => slot(r, r.pick(['food', 'shop'])));
    mb.use(o.hex, o.mat);
    qz(mb, x0, 0, a, t, 0);
    qz(mb, c, 0, x1, t, 0);
    qz(mb, x0, t, x1, h, 0);
    mb.use(0xeae2d2, M.EMISSIVE, 25);
    hollow(mb, a, FLOOR, -d, c, t, 0, 'xXY');
    mb.use(0xdcd3c4, M.PAVING, 2).box(a, 0, -d, c, FLOOR, 0, 'YZ');
    mb.use(0xdff0f8, M.EMISSIVE, 140);
    qz(mb, a, FLOOR, c, t, -d);
    if (lod) return;
    const m = Math.max(2, Math.round(d / 3.4));
    mb.use(LIT, M.EMISSIVE, 170);
    for (const i of range(m))
      mb.box(a + 0.5, t - 0.03, -d * ((i + 0.6) / m) - 0.12, c - 0.5, t - 0.03, -d * ((i + 0.6) / m) + 0.12, 'y');
    for (const e of [0, 1])
      onWall(
        mb,
        e ? c : a,
        e ? 0 : -d,
        e ? c : a,
        e ? -d : 0,
        (L) => {
          for (const i of range(m)) {
            const u = lerp(0.3, L - 0.3, i / m),
              w = (L - 0.6) / m - 0.3;
            sash(mb, u, FLOOR + 0.4, u + w, 2.5, 0.05, { nx: 2, hex: o.frame, glass: 'store' });
            mb.sign('h', l[(i + e * 2) % 4], u + w / 2, 2.85, 0.06, Math.min(w, 2.2));
          }
        },
        0,
      );
    mb.use(0xf4f1ea, M.PLAIN).box((a + c) / 2 - 0.5, t - 1, -0.9, (a + c) / 2 + 0.5, t, -0.75, 'xXyzZ');
    mb.sign('s', s, (a + c) / 2, t - 0.5, -0.72, 0.86, 0.86);
  },
  /** Garage ramp: dark opening with a striped height bar and the P plate. */
  ramp(mb, x0, x1, h, r, lod, o) {
    const t = Math.min(3, h - 0.5),
      a = x0 + 0.35,
      c = x1 - 0.35;
    mb.use(o.hex, o.mat);
    qz(mb, x0, 0, a, t, 0);
    qz(mb, c, 0, x1, t, 0);
    qz(mb, x0, t, x1, h, 0);
    mb.use(0xaab4be, M.CONCRETE);
    hollow(mb, a, 0, -3.5, c, t, 0, 'xX');
    mb.quad([a, FLOOR, 0], [c, FLOOR, 0], [c, -0.4, -3.5], [a, -0.4, -3.5]);
    mb.use(0xdfe3e4, M.CONCRETE);
    hollow(mb, a, 0, -3.5, c, t, 0, 'Y');
    mb.use(0x5b6884, M.PLAIN);
    qz(mb, a, -0.4, c, t, -3.5);
    if (lod) return;
    mb.use(0xf2c33c, M.PLAIN).box(a, t - 0.35, 0.02, c, t - 0.15, 0.1, 'xXyYZz');
    mb.sign('s', 0, (a + c) / 2, Math.min(h - 0.45, t + 0.75), 0.04, 0.8, 0.8);
  },
  /** Delivery door. */
  gar(mb, x0, x1, h, r, lod, o) {
    const g = r.chance(0.3);
    mb.use(o.hex, o.mat);
    qz(mb, x0, 0, x1, h, 0);
    rollerDoor(mb, x0 + 0.3, x1 - 0.3, 0, 0, Math.min(3.1, h - 0.6), { graffiti: g }, lod);
  },
  /** Open front of a market: lit stall with crates. */
  stall(mb, x0, x1, h, r, lod, o) {
    const s = slot(r, o.trade ?? 'market'),
      R = sub(r),
      g = r.pick(['fruit', 'fruit', 'boxes', 'flowers', 'drinks']);
    shopFront(
      mb,
      x0,
      x1,
      0,
      0,
      h,
      {
        kind: 'open',
        group: 'food',
        slot: s,
        hex: o.hex,
        front: o.front ?? 1,
        goods: g,
        awning: o.awning ?? 'slope',
        ...o.so,
      },
      R,
      lod,
    );
  },
};
/**
 * Ground floor of a street side. fix = units at given places [{ k, at 0..1, w, ... }], the rest is divided into units of about `unit` metres made by fill(r, i) -> { k, ... }.
 * On side streets the first 1.8 m from the corner are solid, so that recesses of two fronts never meet.
 */
function front(
  S,
  v,
  side,
  {
    fix = [],
    fill = () => ({ k: 'shop' }),
    unit = 5.5,
    h = v.y1 - v.y0,
    y = v.y0,
    hex = v.hex,
    mat = M.TILE_SMALL,
    frame = STEEL,
    gap = 0.95,
    ...rest
  } = {},
) {
  const w = S.wall(v, side),
    r = sub(S.r),
    L = w.L,
    e0 = side === 'r' ? Math.min(1.8, L) : 0,
    e1 = side === 'l' ? Math.max(0, L - 1.8) : L,
    T = [],
    opt = { hex, mat, frame, ...rest };
  if (e0) T.push({ k: 'wall', x0: 0, x1: e0 });
  if (e1 < L) T.push({ k: 'wall', x0: e1, x1: L });
  w.claim(0, L, y, y + h);
  const F = [];
  for (const f of fix) {
    const W = Math.min(f.w, e1 - e0),
      m = f.k === 'pass' || f.k === 'ramp' ? 2.3 : 0,
      x0 = clamp(e0 + (e1 - e0) * f.at - W / 2, e0 + m, e1 - m - W);
    if (e1 - e0 >= W + 2 * m - 1e-6 && !F.some((q) => q.x0 < x0 + W + 0.01 && q.x1 > x0 - 0.01))
      F.push({ ...f, x0, x1: x0 + W });
  }
  F.sort((a, c) => a.x0 - c.x0);
  let s = e0,
    i = 0;
  for (const f of [...F, { x0: e1, x1: e1, k: '' }]) {
    const g = f.x0 - s;
    if (g > 0.01) {
      const n = Math.max(1, Math.round(g / unit)),
        c = range(n).map(() => r.f(0.82, 1.18)),
        t = c.reduce((a, d) => a + d, 0);
      let x = s;
      for (const j of range(n)) {
        const W = (g * c[j]) / t;
        T.push({ ...(W < 1.5 ? { k: 'wall' } : fill(r, i++)), x0: x, x1: x + W });
        x += W;
      }
    }
    if (f.k) T.push(f);
    s = f.x1;
  }
  for (const f of T) {
    const R = sub(r);
    if (S.lod > 1) continue;
    w.run((mb, lod) => at(mb, 0, y, 0, 0, () => U[f.k](mb, f.x0, f.x1, h, R, lod, { ...opt, ...f, up: y > 1.6 })));
  }
  if (y < 0.01 && gap > 0) {
    const c = (a, d) =>
      side === 'f'
        ? S.claim(v.x0 + a, v.z1, v.x0 + d, v.z1 + gap)
        : side === 'r'
          ? S.claim(v.x1, v.z1 - d, v.x1 + gap, v.z1 - a)
          : S.claim(v.x0 - gap, v.z0 + a, v.x0, v.z0 + d);
    for (const f of T) if (f.k !== 'wall') c(f.x0, f.x1);
    for (const f of T)
      if (/port|pass|lob/.test(f.k) && side === 'f') S.claim(v.x0 + f.x0, v.z1, v.x0 + f.x1, Math.min(S.Z, v.z1 + 2.2));
  }
  return T;
}

// ================================================================================================ things on facades
/** Flat canopy on a wall: x0..x1, lower edge y, depth d; lights below, coloured edge. */
function canopy(w, x0, x1, y, d, { hex = 0xe9ecee, th = 0.35, edge, glass = false } = {}) {
  d = Math.min(d, w.hi - 0.09);
  if (!w.free(x0, x1, y, y + th, 0.02) || d < 0.3) return false;
  w.claim(x0, x1, y, y + th).run((mb, lod) => {
    mb.use(hex, glass ? M.GLASS : M.METAL_PANEL).box(x0, y, 0, x1, y + th, d, lod > 1 ? 'YZ' : 'xXyYZ');
    if (edge && lod < 2) {
      mb.use(edge, M.EMISSIVE, 50);
      qz(mb, x0 + 0.15, y + th * 0.25, x1 - 0.15, y + th * 0.7, d + (lod ? 0.1 : 0.03));
    }
    if (lod) return;
    mb.use(LIT, M.EMISSIVE, 130);
    const n = clamp(Math.round((x1 - x0) / 3), 1, 20);
    for (const i of range(n)) {
      const x = lerp(x0, x1, (i + 0.5) / n);
      mb.box(x - 0.4, y - 0.025, d * 0.45, x + 0.4, y - 0.025, d * 0.45 + 0.14, 'y');
    }
  });
  return true;
}
/** Relief of a big wall from y0 to y1, storeys fh, drawn last: 'fins' | 'bands' | 'grid' | 'panels' | 'lattice' | 'ribs' | 'none'. */
function skin(w, kind, y0, y1, fh, hex, acc, r, bay = 3.2) {
  const q = sub(r),
    L = w.L,
    nf = Math.max(1, Math.round((y1 - y0) / fh)),
    nb = Math.max(1, Math.round(L / bay)),
    Y = (i) => lerp(y0, y1, i / nf);
  if (L < 1.5) return;
  if (kind === 'fins') {
    const n = clamp(Math.round(L / 1.15), 3, 64);
    w.ribs(n, y0 + 0.3, y1 - 0.4, hex, { w: 0.12, d: 0.34, mat: M.PLAIN });
    w.bar(y1 - 0.35, y1 - 0.05, acc, 0.4);
  } else if (kind === 'ribs') {
    w.ribs(Math.max(1, nb >> 1), y0 + 0.02, y1 - 0.5, hex, { w: 0.5, d: 0.28 });
    w.bar(y1 - 0.45, y1 - 0.05, hex, 0.34);
  } else if (kind === 'bands')
    for (const i of range(nf + 1))
      w.bar(
        clamp(Y(i) - 0.22, y0 + 0.02, y1 - 0.5),
        clamp(Y(i) + 0.22, y0 + 0.46, y1 - 0.06),
        i % 2 ? hex : mixHex(hex, 0xffffff, 0.4),
        0.16,
      );
  else if (kind === 'grid') {
    for (const i of range(nf + 1))
      w.bar(clamp(Y(i) - 0.1, y0 + 0.02, y1 - 0.3), clamp(Y(i) + 0.1, y0 + 0.22, y1 - 0.08), hex, 0.2);
    for (const j of range(nf))
      for (const i of range(nb + 1)) {
        const x = clamp((L * i) / nb, 0.16, L - 0.16);
        if (w.free(x - 0.1, x + 0.1, Y(j) + 0.26, Y(j + 1) - 0.26, 0.01))
          w.claim(x - 0.1, x + 0.1, Y(j) + 0.26, Y(j + 1) - 0.26).run((mb, lod) => {
            if (!lod) mb.use(hex, M.PLASTER).box(x - 0.1, Y(j) + 0.12, 0, x + 0.1, Y(j + 1) - 0.12, 0.17, 'xXZ');
          });
      }
  } else if (kind === 'panels') {
    for (const j of range(nf))
      for (const i of range(nb)) {
        const k = q.next(),
          a = (L * i) / nb + 0.06,
          c = (L * (i + 1)) / nb - 0.06,
          lit = q.chance(0.35);
        if (k < 0.45 && w.free(a, c, Y(j) + 0.1, Y(j + 1) - 0.1, 0.02))
          w.claim(a, c, Y(j) + 0.1, Y(j + 1) - 0.1).run((mb, lod) => {
            if (lod > 1) return;
            mb.use(lit ? acc : k < 0.2 ? hex : mixHex(hex, 0xffffff, 0.5), lit ? M.GLASS : M.METAL_PANEL).box(
              a,
              Y(j) + 0.1,
              0,
              c,
              Y(j + 1) - 0.1,
              lod ? 0.1 : k < 0.2 ? 0.14 : 0.07,
              lod ? 'Z' : 'xXyYZ',
            );
          });
      }
  } else if (kind === 'lattice') {
    const s = Math.max(2.6, fh),
      n = Math.max(1, Math.round(L / s)),
      a = L / n;
    for (const j of range(nf))
      for (const i of range(n))
        if (w.free(i * a + 0.12, (i + 1) * a - 0.12, Y(j) + 0.12, Y(j + 1) - 0.12, 0.01))
          w.claim(i * a + 0.12, (i + 1) * a - 0.12, Y(j) + 0.12, Y(j + 1) - 0.12).run((mb, lod) => {
            if (lod) return;
            mb.use(hex, M.PLAIN);
            const x0 = i * a + 0.16,
              x1 = (i + 1) * a - 0.16,
              xm = (x0 + x1) / 2,
              yb = Y(j) + 0.16,
              yt = Y(j + 1) - 0.16,
              ym = (yb + yt) / 2;
            for (const [p, c] of [
              [
                [x0, ym],
                [xm, yt],
              ],
              [
                [xm, yt],
                [x1, ym],
              ],
              [
                [x1, ym],
                [xm, yb],
              ],
              [
                [xm, yb],
                [x0, ym],
              ],
            ])
              beam(mb, [...p, 0.1], [...c, 0.1], 0.16, 0.16, false);
          });
    w.bar(y1 - 0.13, y1 - 0.03, hex, 0.2);
  }
}
/** Party and back walls of the volumes of a building: doors and pipes below, air conditioners and a fire escape above. */
function backs(S, g, body, floors, fh, { esc = true, roller = 1 } = {}) {
  const r = sub(S.r),
    P = S.P,
    k = r.next(),
    Gb = S.wall(g, 'b'),
    Bb = S.wall(body, 'b'),
    e = r.i(1, 4);
  if (esc && P.back > 1.45 && Bb.L > 8 && k < 0.6) {
    const c = r.pick([0x55657e, 0xb9c4cc]),
      x = Bb.L - 5;
    if (Bb.free(x - 0.2, x + 4.4, body.y0, body.y1 - 0.3)) {
      Bb.claim(x - 0.55, x + 4.75, body.y0, body.y1 - 0.1);
      Bb.run((mb, lod) => fireEscape(mb, x, 0, body.y0, floors, fh, { w: 4.2, depth: 1.1, hex: c, fine: 1 }, lod));
    }
  }
  Gb.life(r, 5, { roller, doors: 2 });
  for (const i of range(e)) Bb.acs(lerp(1.2, Bb.L - 1.2, (i + 0.5) / e), floors, fh, r);
  Bb.life(r, 3);
  for (const s of ['l', 'r'])
    if (!P.open.includes(s)) {
      S.wall(g, s).life(r, 4, { doors: 0 });
      S.wall(body, s).life(r, 3);
    } else r.uint();
}
/** Big board on the roof edge, also on lod 2. */
function roofBoard(S, x, z, y, w, h, { yaw = 0, s = 0, kind = 'sign', legs = 1.4, hex = 0xf4f1ea } = {}) {
  const { mb, lod } = S,
    R = sub(S.r);
  if (lod < 2) {
    billboardFrame(mb, x, z, y, w, h, { yaw, slot: s, kind, legs, hex }, R, lod);
    return;
  }
  at(mb, x, y, z, yaw, () => {
    mb.use(kind === 'screen' ? 0x55657e : hex, M.PLAIN).box(-w / 2, 0.6, -0.4, w / 2, legs + h, 0, 'xXYzZ');
    if (kind === 'screen')
      mb.use(0xffffff, M.SCREEN).quad(
        [-w / 2, legs, 0.31],
        [w / 2, legs, 0.31],
        [w / 2, legs + h, 0.31],
        [-w / 2, legs + h, 0.31],
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
      );
    else mb.sign('h', s, 0, legs + h / 2, 0.31, Math.min(w, h * 4.4), h);
  });
}
/** Sign cube turning on a mast on a roof. */
function cube(S, x, z, y, a, s, hex, legs = 2) {
  const { mb, lod } = S;
  mb.use(0xb9c4cc, M.PLAIN);
  if (!lod) mb.cyl(x, y, z, 0.22, legs, 10, { cap: false });
  mb.use(hex, M.PLAIN).cbox(x, y + legs, z, a, a, a, lod > 1 ? 'xXzZY' : 'xXyYzZ');
  if (!lod) mb.cbox(x, y, z, 0.9, 0.18, 0.9);
  for (const i of range(4))
    at(mb, x, 0, z, i * HALF, () =>
      mb.sign('s', s, 0, y + legs + a / 2, a / 2 + (lod > 1 ? 0.31 : lod ? 0.1 : 0.03), a * 0.9, a * 0.9),
    );
}

// ================================================================================================ things on the ground
/** Clock face in the plane z looking at +z. */
function dial(mb, x, y, z, r, lod, o = lod > 1 ? 0.31 : lod ? 0.12 : 0.05) {
  if (!lod) {
    mb.use(0x7d6e60, M.PLAIN);
    disc(mb, x, y, z + o, r * 1.12, 20);
  }
  mb.use(0xfffaea, M.EMISSIVE, 60);
  disc(mb, x, y, z + o + (lod ? 0 : 0.03), r, lod ? 10 : 20);
  if (lod) return;
  mb.use(0x4a5670, M.PLAIN);
  for (const i of range(12)) {
    const a = (i / 12) * TAU,
      c = Math.cos(a) * r * 0.86,
      s = Math.sin(a) * r * 0.86,
      k = r * (i % 3 ? 0.035 : 0.06);
    qz(mb, x + c - k, y + s - k, x + c + k, y + s + k, z + o + 0.06);
  }
  const Z = z + o + 0.09;
  mb.use(0x3a4660, M.PLAIN);
  mb.quad(
    [x - r * 0.03, y - r * 0.1, Z],
    [x + r * 0.03, y - r * 0.1, Z],
    [x + r * 0.03, y + r * 0.7, Z],
    [x - r * 0.03, y + r * 0.7, Z],
  );
  mb.quad(
    [x - r * 0.42, y + r * 0.2, Z + 0.02],
    [x - r * 0.38, y + r * 0.27, Z + 0.02],
    [x + r * 0.08, y + r * 0.04, Z + 0.02],
    [x + r * 0.04, y - r * 0.03, Z + 0.02],
  );
}
/** Clock of the station square. kind 0 slim post, 1 clock tower, 2 arch, 3 glass prism. */
function clockTower(S, x, z, k, h, hex, acc, y = 0) {
  const { mb, lod } = S;
  at(mb, x, y, z, 0, () => {
    if (k === 0) {
      if (lod > 1) return;
      mb.use(hex, M.PLAIN).cyl(0, 0, 0, 0.16, h * 0.62, lod ? 6 : 10, { cap: false, r1: 0.11 });
      if (!lod) mb.cyl(0, 0, 0, 0.42, 0.3, 12);
      mb.use(acc, M.METAL_PANEL).cbox(0, h * 0.62, 0, 1.15, 1.15, 1.15, 'xXyYzZ');
      for (const i of range(4)) at(mb, 0, 0, 0, i * HALF, () => dial(mb, 0, h * 0.62 + 0.575, 0.575, 0.45, lod));
      if (!lod)
        mb.use(hex, M.PLAIN).cyl(0, h * 0.62 + 1.15, 0, 0.72, 0.5, 4, {
          r1: 0.02,
          a0: HALF / 2,
          a1: HALF / 2 + TAU,
          cap: false,
          capBottom: true,
        });
    } else if (k === 1) {
      mb.use(hex, M.STONE).cbox(0, 0, 0, 1.7, h, 1.7, 'xXzZ');
      if (lod < 2) {
        mb.use(mixHex(hex, 0xffffff, 0.3), M.STONE).cbox(0, 0, 0, 2, 0.5, 2, 'xXzZY');
        mb.cbox(0, h, 0, 2.1, 0.3, 2.1, 'xXyzZY');
      }
      mb.use(acc, M.ROOF_METAL).cyl(0, h + 0.3, 0, 1.45, 1.5, 4, {
        r1: 0.03,
        a0: HALF / 2,
        a1: HALF / 2 + TAU,
        cap: false,
      });
      for (const i of range(4))
        at(mb, 0, 0, 0, i * HALF, () => {
          dial(mb, 0, h - 1.1, 0.85, 0.62, lod);
          if (!lod) {
            mb.use(0x7f93a8, M.LOUVER);
            mb.facade(-0.4, 0.87, 0.4, 0.87, h - 4.6, h - 2.3, M.LOUVER, 0.8, 2.3, 0x9fb4c4);
          }
        });
    } else if (k === 2) {
      const n = lod ? 6 : 12,
        R = 2.2,
        P = range(n + 1).map((i) => {
          const a = (i / n) * Math.PI;
          return [Math.cos(a) * R, h - R + Math.sin(a) * R, 0];
        });
      mb.use(hex, M.PLAIN);
      if (lod < 2) mb.tube([[R, 0, 0], ...P, [-R, 0, 0]], 0.17, lod ? 4 : 8);
      mb.use(acc, M.METAL_PANEL).cbox(0, h - 1.6, 0, 1.5, 1.5, 0.5, 'xXyYzZ');
      for (const e of [0, 1]) at(mb, 0, 0, 0, e * Math.PI, () => dial(mb, 0, h - 0.85, 0.25, 0.6, lod));
      if (!lod) mb.use(0xf2c33c, M.PLAIN).cyl(0, h - 2.15, 0, 0.32, 0.5, 10, { r1: 0.12, capBottom: true });
    } else {
      mb.use(GLASS[1], M.GLASS).cyl(0, 0.4, 0, 0.95, h - 0.4, 3, { r1: 0.7, cap: true });
      if (lod < 2) mb.use(hex, M.STONE).cyl(0, 0, 0, 1.3, 0.4, lod ? 6 : 12);
      mb.use(acc, M.PLAIN).cbox(0, h + (lod ? 0 : 0.05), 0, 0.2, 0.5, 0.2, 'xXzZ');
      mb.use(acc, M.METAL_PANEL).cbox(0, h + 0.5, 0, 1.3, 1.3, 0.35, 'xXyYzZ');
      for (const e of [0, 1]) at(mb, 0, 0, 0, e * Math.PI, () => dial(mb, 0, h + 1.15, 0.175, 0.52, lod));
    }
  });
}
/** Fountain with radius R. kind 0 stepped bowls, 1 ring of jets, 2 boulder. */
function fountain(S, x, z, R, k, hex, y = 0) {
  const { mb, lod } = S,
    n = lod ? 10 : 24;
  if (lod > 1) return;
  mb.use(hex, M.STONE).cyl(x, y, z, R, 0.5, n, { cap: false });
  const ring = (r0, r1, Y) => {
    for (const i of range(n)) {
      const a = (i / n) * TAU,
        c = ((i + 1) / n) * TAU,
        p = (r, t) => [x + Math.cos(t) * r, Y, z - Math.sin(t) * r];
      mb.quad(p(r0, a), p(r1, a), p(r1, c), p(r0, c));
    }
  };
  ring(R - 0.35, R, y + 0.5);
  mb.use(0x7cc4e8, M.WATER_STILL);
  const W = y + 0.32;
  mb.poly(
    range(n).map((i) => [x + Math.cos((i / n) * TAU) * (R - 0.34), z + Math.sin((i / n) * TAU) * (R - 0.34)]),
    W,
  );
  const jet = (a, b, h, r) => mb.use(0xf3fbff, M.EMISSIVE, 50).cyl(a, W, b, r, h, lod ? 4 : 6, { r1: r * 0.2 });
  if (k === 0) {
    mb.use(hex, M.STONE).cyl(x, W, z, 0.28, 1.1, 8, { cap: false });
    mb.cyl(x, W + 1.1, z, 0.35, 0.3, lod ? 8 : 14, { r1: R * 0.42, cap: false });
    mb.use(0x9ad2ee, M.WATER_STILL).cyl(x, W + 1.4, z, R * 0.42, 0.02, lod ? 8 : 14);
    mb.use(0xf3fbff, M.EMISSIVE, 50).cyl(x, W + 1.42, z, 0.16, 1.1, 6, { r1: 0.03 });
    if (!lod)
      for (const i of range(7)) {
        const a = (i / 7) * TAU;
        beam(
          mb,
          [x + Math.cos(a) * R * 0.43, W + 1.36, z + Math.sin(a) * R * 0.43],
          [x + Math.cos(a) * R * 0.6, W, z + Math.sin(a) * R * 0.6],
          0.07,
          0.05,
          false,
        );
      }
  } else if (k === 1) {
    for (const i of range(lod ? 4 : 9)) {
      const a = (i / (lod ? 4 : 9)) * TAU;
      jet(x + Math.cos(a) * R * 0.6, z + Math.sin(a) * R * 0.6, 1.3, 0.09);
    }
    jet(x, z, 2.6, 0.16);
  } else {
    mb.use(0xa9b4ba, M.STONE).sphere(x, W + 0.3, z, R * 0.3, lod ? 6 : 10, lod ? 4 : 6, { sy: 0.95 });
    jet(x + R * 0.55, z, 0.8, 0.08);
    jet(x - R * 0.55, z, 0.8, 0.08);
  }
}
/** Sculpture on a plinth. */
function statue(S, x, z, k, hex, y = 0) {
  const { mb, lod } = S;
  if (lod > 1) return;
  const n = lod ? 5 : 12;
  mb.use(0xcfd3d2, M.STONE).cbox(x, y, z, 1.5, 0.7, 1.5);
  const Y = y + 0.7;
  if (k === 0) {
    mb.use(hex, M.METAL_PANEL);
    for (const i of range(3)) {
      const a = i * 0.9 + 0.3,
        r = 0.95 - i * 0.22;
      mb.tube(
        range(n + 1).map((j) => {
          const t = (j / n) * TAU;
          return [x + Math.cos(t) * r * Math.cos(a), Y + 1.25 + Math.sin(t) * r, z + Math.cos(t) * r * Math.sin(a)];
        }),
        0.1 - i * 0.013,
        lod ? 4 : 6,
      );
    }
    mb.cbox(x, Y, z, 0.2, 0.4, 0.2, 'xXzZ');
  } else if (k === 1) {
    mb.use(0x8c9c8a, M.PLAIN);
    mb.cyl(x, Y, z, 0.36, 0.55, 8, { r1: 0.24, cap: false });
    mb.sphere(x, Y + 0.72, z + 0.02, 0.32, 8, 5, { sy: 1.15 });
    mb.sphere(x, Y + 1.2, z + 0.12, 0.23, 8, 5);
    for (const s of [-1, 1]) {
      mb.cyl(x + s * 0.13, Y + 1.34, z + 0.08, 0.08, 0.2, 4, { r1: 0.01, cap: false });
      mb.cyl(x + s * 0.13, Y, z + 0.28, 0.08, 0.5, 6, { r1: 0.06 });
    }
  } // dog that waits for its master
  else if (k === 2) {
    mb.use(hex, M.PLAIN);
    for (const i of range(4))
      mb.cyl(x, Y + i * 0.62, z, 0.62 - i * 0.12, 0.62, 5, {
        r1: 0.34 - i * 0.07,
        a0: i * 0.5,
        a1: i * 0.5 + TAU,
        capBottom: true,
      });
  } else {
    mb.use(0xb7c2c8, M.METAL_PANEL);
    for (const s of [-1, 1])
      at(mb, x, Y, z, s * 0.4, () =>
        mb
          .quad([s * 0.1, 0, 0.1], [s * 0.5, 0, 0.1], [s * 1.1, 2.7, 0.1], [s * 0.2, 1.9, 0.1])
          .quad([s * 0.2, 1.9, 0.1], [s * 1.1, 2.7, 0.1], [s * 0.5, 0, 0.1], [s * 0.1, 0, 0.1]),
      );
    mb.use(hex, M.PLAIN).sphere(x, Y + 1.1, z, 0.36, 8, 5);
  }
}
/** Long shelter over a platform. kind 'flat' | 'gull' | 'arc' | 'glass', posts in the middle line. */
function shelter(
  S,
  x0,
  x1,
  z0,
  z1,
  y,
  { kind = 'flat', hex = 0xf4f4f0, post = 0x7f93a8, h = 2.75, bench = true, claim = true } = {},
) {
  const { mb, lod } = S,
    zc = (z0 + z1) / 2,
    D = z1 - z0,
    n = Math.max(2, Math.round((x1 - x0) / 5) + 1),
    Y = y + h,
    two = (a, b, c, d) => {
      mb.quad(a, b, c, d);
      mb.quad(d, c, b, a);
    };
  if (lod > 1) {
    mb.use(hex, M.METAL_PANEL).box(x0, Y, z0, x1, Y + 0.3, z1, 'xXYzZ');
    return;
  }
  if (kind === 'flat' || kind === 'glass')
    mb.use(kind === 'glass' ? 0xbfe0ee : hex, kind === 'glass' ? M.GLASS_ROOF : M.METAL_PANEL).box(
      x0,
      Y,
      z0,
      x1,
      Y + 0.18,
      z1,
      'xXyYzZ',
    );
  else {
    const m = kind === 'gull' ? 2 : lod ? 3 : 7,
      p = range(m + 1).map((i) => {
        const t = i / m;
        return [lerp(z1, z0, t), Y + (kind === 'gull' ? Math.abs(t - 0.5) * 1.1 : Math.sin(t * Math.PI) * 0.75)];
      });
    mb.use(kind === 'arc' ? 0xbfe0ee : hex, kind === 'arc' ? M.GLASS_ROOF : M.METAL_PANEL);
    for (const i of range(m))
      two(
        [x0, p[i][1], p[i][0]],
        [x1, p[i][1], p[i][0]],
        [x1, p[i + 1][1], p[i + 1][0]],
        [x0, p[i + 1][1], p[i + 1][0]],
      );
  }
  if (lod) return;
  const top = kind === 'arc' ? Y + 0.62 : kind === 'gull' ? Y - 0.02 : Y;
  for (const i of range(n)) {
    const x = lerp(x0 + 0.5, x1 - 0.5, i / (n - 1));
    mb.use(post, M.PLAIN).cyl(x, y, zc, 0.09, top - y, 8, { cap: false });
    if (kind !== 'arc') {
      for (const e of [-1, 1])
        beam(
          mb,
          [x, Y - 0.5, zc + e * 0.09],
          [x, Y + (kind === 'gull' ? 0.36 : -0.03), zc + e * D * 0.4],
          0.07,
          0.1,
          false,
        );
    } else beam(mb, [x, Y - 0.02, z0 + 0.05], [x, Y - 0.02, z1 - 0.05], 0.07, 0.09);
    if (claim) S.claim(x - 0.15, zc - 0.15, x + 0.15, zc + 0.15);
  }
  mb.use(LIT, M.EMISSIVE, 140);
  for (const i of range(n - 1)) {
    const x = lerp(x0 + 0.5, x1 - 0.5, (i + 0.5) / (n - 1));
    if (kind === 'flat' || kind === 'glass') mb.box(x - 0.7, Y - 0.03, zc - 0.08, x + 0.7, Y - 0.03, zc + 0.08, 'y');
    else mb.cbox(x, Y - (kind === 'gull' ? 0.25 : 0.12), zc, 1.4, 0.08, 0.12, 'xXyYzZ');
    if (bench && i % 2 === 0) {
      if (claim) S.claim(x - 0.85, zc - 0.35, x + 0.85, zc + 0.35);
      prop(mb, 'bench', x, y, zc, i % 4 ? 0 : Math.PI);
    }
    mb.use(LIT, M.EMISSIVE, 140);
  }
}
/** Tree with a round bench or a kerb. */
function plazaTree(S, x, z, id, k = 0.7, y = 0) {
  const { mb, lod } = S;
  if (lod > 1) {
    if ((S.far2 = (S.far2 || 0) + 1) > 7) return;
    const h = k * 9;
    mb.use(id === 'tree_sakura' ? 0xf2a9c4 : id === 'tree_ginkgo' ? 0x9ccc5a : 0x79b95a, M.LEAVES).cyl(
      x,
      y + h * 0.3,
      z,
      h * 0.32,
      h * 0.65,
      3,
      { r1: 0.05, cap: false },
    );
    return;
  }
  mb.use(0xb39a7a, M.SOIL).cyl(x, y, z, 0.8, 0.12, lod ? 6 : 12);
  if (!lod) {
    const n = 12,
      ring = (r0, r1, Y, h) => {
        for (const i of range(n)) {
          const a = (i / n) * TAU,
            c = ((i + 1) / n) * TAU,
            p = (r, t, q) => [x + Math.cos(t) * r, q, z - Math.sin(t) * r];
          mb.quad(p(r0, a, Y + h), p(r1, a, Y + h), p(r1, c, Y + h), p(r0, c, Y + h));
          mb.quad(p(r1, a, Y), p(r1, c, Y), p(r1, c, Y + h), p(r1, a, Y + h));
          mb.quad(p(r0, c, Y), p(r0, a, Y), p(r0, a, Y + h), p(r0, c, Y + h));
        }
      };
    mb.use(0xc79a6c, M.WOOD);
    ring(0.9, 1.35, y, 0.44);
  }
  prop(mb, id, x, y + 0.05, z, (x * 7 + z) % 6, k, 3);
}
/** People, benches, bicycles, machines in a rectangle; w = weights of [people, bench, pot, bin, kiosk things]. */
const FOLK = [
  'person_salaryman',
  'person_officelady',
  'person_sailor',
  'person_blazer',
  'person_shopper',
  'person_housewife',
  'person_casual_f',
  'person_polo',
  'person_youth',
  'person_oldman',
  'person_oldlady',
  'person_stroller',
  'person_traveler',
  'person_tourist',
  'person_child_red',
  'person_summergirl',
];
function folk(S, q, n) {
  const r = sub(S.r);
  S.some(
    q,
    n,
    0.7,
    0.7,
    (x, z) => {
      const id = r.pick(FOLK),
        a = r.f(0, TAU);
      prop(S.mb, id, x, S.fy || 0, z, a);
    },
    r,
  );
}
/** Street furniture on the strip z0..z1 (front of a building). bikes = share of the free length used by bicycle stands. */
function strip1(S, x0, x1, z0, z1, { bikes = 0.4, people = 3, plants = 0.4 } = {}) {
  const r = sub(S.r),
    { mb, lod } = S,
    D = z1 - z0,
    B = r.chance(bikes),
    V = r.next(),
    n = r.i(3, 9),
    bx = r.next(),
    pl = r.next(),
    zm = (z0 + z1) / 2;
  if (B && D > 1.85) {
    const w = n * 0.6 + 0.3,
      x = lerp(x0 + w / 2, x1 - w / 2, bx);
    if (x1 - x0 > w + 1)
      S.put(x, z0 + 0.98, w, 1.85, () => bikeShed(mb, x - w / 2, x + w / 2, z0 + 0.05, 0, { roofed: false }, r, lod));
  } else r.uint();
  if (V < 0.55 && D > 0.9) {
    const id = V < 0.2 ? 'vending_pair' : V < 0.4 ? 'vending_machine' : 'postbox',
      w = V < 0.2 ? 2.7 : V < 0.4 ? 1.1 : 0.6;
    S.prop(id, r.f(x0 + w / 2, x1 - w / 2), z0 + 0.5, 0, w, 0.85);
  } else r.uint();
  const k = Math.round(((x1 - x0) / 5) * plants * 2 * pl);
  for (const i of range(k)) {
    const x = r.f(x0 + 0.4, x1 - 0.4),
      R = sub(r);
    S.put(x, zm + D * 0.25, 0.6, 0.6, () => planterPot(mb, x, 0, zm + D * 0.25, 0.2, R, lod));
  }
  const st = r.chance(0.5),
    sx = r.f(x0 + 0.6, x1 - 0.6),
    R = sub(r);
  if (st) S.put(sx, zm, 0.7, 0.6, () => standSign(mb, sx, 0, zm, { kind: 'aboard', yaw: 0.2 }, R, lod));
  folk(S, { x0, x1, z0, z1 }, people);
}
/** Yard behind the building: bins, transformer, cooling units, van. */
function yard(S, q, { van = true } = {}) {
  const r = sub(S.r),
    { mb, lod } = S,
    Q = { x0: -S.X + 0.4, x1: S.X - 0.4, z0: -S.Z + 0.42, z1: q.z0 - 1.15 },
    R = sub(r);
  S.area(-S.X, -S.Z, S.X, q.z0, 'concrete');
  const D = Q.z1 - Q.z0;
  if (van && D > 2.2 && Q.x1 - Q.x0 > 14)
    S.some(
      { ...Q, x0: Q.x0 + 1 },
      1,
      5.6,
      2.1,
      (x, z) => prop(mb, r.pick(['van_delivery', 'truck_kei', 'truck_box']), x, 0, z, HALF),
      r,
    );
  if (D > 1.05) {
    S.some(
      Q,
      1,
      2.1,
      1.05,
      (x, z) => {
        trashCorner(mb, x - 1, z - 0.5, 2, 1, 0, {}, R, lod);
      },
      r,
    );
    S.some(Q, 1, 4.4, 0.95, (x, z) => hvacRow(mb, x, z, 0, { n: 4 }, lod), r);
    S.some(
      Q,
      2,
      0.9,
      1.1,
      (x, z) => {
        if (!lod) mb.use(0xe3e4da, M.METAL_PANEL).cbox(x, 0, z, 0.8, 1.7, 1);
      },
      r,
    );
  }
}
/** Archetype and its twin: id for ordinary lots of the zones, id + '_sq' for the lots reserved around stations. */
const L3 = (P, k = 3) => {
  const v = (q) => (q.x1 - q.x0) * (q.z1 - q.z0) * (q.y1 - q.y0);
  return (P.vols || [])
    .slice()
    .sort((a, c) => v(c) - v(a))
    .slice(0, k)
    .map((q) => [mid(q), (q.z0 + q.z1) / 2, q.x1 - q.x0, q.z1 - q.z0, q.y0, q.y1 + (q.top ? q.top.rise * 0.5 : 0)]);
};
const make = ({ id, zh, zones, use, uz, uw, ud, ...o }, plan, draw) => {
  const A = {
      ...o,
      zh,
      build(b, mb, lod, rng) {
        const P = plan(b, rng),
          S = new Site(b, mb, lod, rng, P);
        draw(S, P, mb, lod, b);
      },
      far(b, rng) {
        const P = plan(b, rng);
        return { color: P.far ?? P.hex, roof: P.roof, fac: P.fac ?? FAR.PUNCHED, boxes: P.boxes ?? L3(P) };
      },
    },
    out = [];
  if (zones) out.push({ ...A, id: 'sf_' + id, zones });
  if (use)
    out.push({
      ...A,
      id: 'sf_' + id + (zones ? '_sq' : ''),
      zones: uz ?? { COMMERCIAL: 0.5, MIXED: 0.5, CBD: 0.5, SUBURB: 0.5, RES_MID: 0.5 },
      use,
      w: uw ?? o.w,
      d: ud ?? o.d,
    });
  return out;
};
const Z5 = (c, m, b, s, r) => ({ COMMERCIAL: c, MIXED: m, CBD: b, SUBURB: s, RES_MID: r });

// ================================================================================================ 1 station department store
const dept = make(
  {
    id: 'dept',
    zh: '车站百货',
    zones: Z5(0.05, 0.04, 0.05, 0.02, 0.02),
    use: 'station_front',
    uz: Z5(1, 0.7, 0.9, 0.35, 0.3),
    uw: [24, 60],
    ud: [20, 45],
    w: [26, 90],
    d: [20, 60],
    floors: [4, 9],
    floorH: 4.5,
    int: [0.3, 1],
  },
  (b, r) => {
    const hex = vary(r, r.pick([...WHITE, ...STONE]), 0.03),
      roof = r.pick(ROOFS),
      P = place(b, r, { front: [1.5, 3], back: [1.8, 5], side: [0.36, 0.5] }),
      q = P.q,
      n = Math.max(3, b.floors),
      f0 = 5.2,
      fh = 4.4,
      H = f0 + (n - 1) * fh,
      acc = r.pick(POP),
      kind = r.pick(['fins', 'bands', 'lattice', 'panels', 'grid', 'ribs']),
      hall = P.w > 24 && r.chance(0.72),
      hw = clamp(P.w * r.f(0.16, 0.24), 5, 10),
      s = P.s,
      pd = r.f(0.35, 0.5),
      up = r.f(1.5, 4),
      glass = r.pick(GLASS),
      mat = r.pick([M.METAL_PANEL, M.TILE_SMALL, M.STONE]),
      lit = r.chance(0.4),
      hf = r.f(0.45, 0.62);
    const m = hall ? (s < 0 ? cut(q, hw) : cut(q, 0, hw)) : q,
      front = kind === 'grid' ? M.CURTAIN_GRID : kind === 'ribs' ? M.WIN_RIBBON : mat,
      vols = [
        vol(m, 0, f0, { hex, gf: P.open, mats: sides(P, 0, M.PLASTER, M.PLASTER) }),
        vol(m, f0, H, {
          hex,
          roof,
          mats: sides(P, front, M.PLASTER, M.PLASTER),
          bay: 3.6,
          floorH: fh,
          edge: { kind: 'rail', rail: 'glass', h: 1.4 },
        }),
        vol({ ...cut(m, 1.6, 1.6, 1.2), z1: m.z0 + (m.z1 - m.z0) * pd }, H, H + 4.6, {
          hex: mixHex(hex, 0xffffff, 0.3),
          roof,
          mats: { f: M.STORE_GLASS, b: M.PLASTER, l: M.WIN_RIBBON, r: M.WIN_RIBBON },
          bay: 3.2,
          floorH: 4.6,
        }),
      ];
    if (hall) {
      const g = { ...(s < 0 ? { ...q, x1: q.x0 + hw } : { ...q, x0: q.x1 - hw }), z1: q.z1 + 0.72 };
      vols.push(
        vol(g, 0, f0, {
          hex: mixHex(hex, 0xffffff, 0.4),
          gf: ['f'],
          mats: sides(P, M.CURTAIN_BLUE, M.PLASTER, M.PLASTER),
          bay: 1.8,
          floorH: 2.6,
        }),
        vol(g, f0, H + up, {
          hex: glass,
          roof,
          mats: sides(P, M.CURTAIN_BLUE, M.PLASTER, M.PLASTER),
          bay: 1.8,
          floorH: fh / 2,
          edge: { kind: 'coping', h: 0.6, hex: 0xf4f1ea },
        }),
      );
    }
    return {
      ...P,
      hex,
      roof,
      vols,
      acc,
      kind,
      m,
      H,
      f0,
      fh,
      n,
      hall,
      lit,
      hf,
      fac: kind === 'grid' ? FAR.CURTAIN : FAR.PLAIN,
    };
  },
  (S, P, mb, lod, b) => {
    const [g, body, pent, hg, ht] = P.vols,
      r = S.r,
      w = S.wall(body, 'f'),
      L = w.L,
      ds = slot(r, 'dept', 's'),
      so = r.i(0, 2),
      nb = r.i(1, 4),
      scr = r.chance(0.35),
      cols = [P.acc, r.pick(POP)],
      gx = r.f(0.35, 0.65);
    S.street(g, (_, s) =>
      front(S, g, s, {
        h: P.f0,
        mat: M.STONE,
        unit: 5,
        hex: mixHex(g.hex, 0xd8c8b0, 0.25),
        fill: (q, i) => ({ k: 'vit' }),
        fix:
          s === 'f'
            ? [
                { k: 'port', at: gx, w: 7 },
                ...(L > 34
                  ? [
                      {
                        k: 'pass',
                        at: gx < 0.5 ? 0.9 : 0.1,
                        w: 5.2,
                        deep: Math.min(12, S.vols[0].z1 - S.vols[0].z0 - 2),
                      },
                    ]
                  : []),
              ]
            : [
                { k: 'port', at: 0.6, w: 5 },
                { k: 'ramp', at: 0.95, w: 6 },
              ],
      }),
    );
    if (hg) {
      front(S, hg, 'f', { h: P.f0, unit: 9, fill: () => ({ k: 'port', rec: 1.6 }), hex: hg.hex });
      const t = S.wall(ht, 'f'),
        a = Math.min(1.5, t.L * 0.22);
      t.put(t.L / 2, ht.y1 - 2 * a - 1.5, 2 * a + 0.7, 2 * a + 0.7, 0.2, (m, l) =>
        dial(m, t.L / 2, ht.y1 - a - 1.15, 0, a, l),
      );
      t.board('v', 25, t.L / 2, ht.y0 + 1.6, Math.min(2.2, t.L * 0.4), Math.min(8.8, (ht.y1 - ht.y0) * 0.5), {
        hex: 0xffffff,
      });
      t.ribs(Math.max(2, Math.round(t.L / 3.6)), ht.y0 + 0.02, ht.y1 - 0.02, 0xf4f1ea, {
        w: 0.2,
        d: 0.26,
        mat: M.PLAIN,
      });
      canopy(t, 0.2, t.L - 0.2, P.f0 + 0.14, 2.4, { edge: P.acc });
    }
    S.street(body, (v, s) => {
      canopy(v, 0.25, v.L - 0.25, P.f0 + 0.14, 2.2, { edge: s === 'f' ? P.acc : undefined });
      const sw = Math.min(v.L * 0.42, 14);
      if (s === 'f') {
        if (scr && L > 20) v.screen(L * (so ? 0.28 : 0.72), P.f0 + 2, Math.min(9, L * 0.32), Math.min(5.4, L * 0.19));
        v.board('h', 6, [sw / 2 + 1, L / 2, L - sw / 2 - 1][so], body.y1 - sw / 4 - 1.1, sw, sw / 4, { hex: 0xf8f6f0 });
        for (const i of range(nb))
          v.cloth(
            lerp(2, L - 2, (i + 0.5) / nb),
            body.y1 - sw / 4 - 2.4,
            1.7,
            Math.min(9, (body.y1 - P.f0) * 0.5),
            cols[i % 2],
            ds,
          );
      } else {
        v.board('h', 6, v.L / 2, body.y1 - sw / 4 - 1.1, sw, sw / 4);
        v.cloth(v.L * 0.25, body.y1 - 2, 1.7, 8, P.acc, ds);
      }
      skin(
        v,
        P.kind === 'grid' || P.kind === 'ribs' ? 'ribs' : P.kind,
        P.f0 + 0.62,
        body.y1,
        P.fh,
        mixHex(P.hex, 0xffffff, 0.45),
        P.acc,
        r,
        3.6,
      );
    });
    backs(S, g, body, P.n - 1, P.fh); // roof garden in front of the restaurant floor
    const R = { x0: body.x0 + 1, x1: body.x1 - 1, z0: pent.z1 + 1.4, z1: body.z1 - 1 },
      W = R.x1 - R.x0,
      D = R.z1 - R.z0,
      q = sub(r),
      n = Math.max(1, Math.round(W / 9)),
      used = [],
      H = body.y1;
    if (D > 2.4)
      for (const i of range(n)) {
        const k = q.i(0, 4),
          a = lerp(R.x0, R.x1, i / n) + 0.5,
          c = lerp(R.x0, R.x1, (i + 1) / n) - 0.5,
          e = sub(q),
          sx = q.f(0.3, 0.7),
          dd = Math.min(D, 9);
        if (k < 3 || lod) {
          roofGarden(mb, a, R.z1 - dd, c, R.z1, H, e, lod);
          if (lod < 2 && dd > 4)
            prop(mb, k % 2 ? 'tree_sakura' : 'tree_round_s', lerp(a, c, sx), H + 0.15, R.z1 - dd * 0.55, sx * 9, 0.42);
        } else if (k === 3) {
          mb.use(0xc79a6c, M.WOOD).box(a, H, R.z1 - dd, c, H + 0.12, R.z1);
          cafeTables(mb, a + 0.4, R.z1 - dd + 0.4, c - 0.4, R.z1 - 0.4, H + 0.12, {}, e, lod);
        } else {
          mb.use(0xd3cfc4, M.GRAVEL).box(a, H, R.z1 - dd, c, H + 0.08, R.z1);
          const x = (a + c) / 2,
            z = R.z1 - dd * 0.45,
            y = H + 0.08;
          mb.use(0xd8503c, M.PLAIN);
          for (const s of [-1, 1]) mb.cyl(x + s * 0.75, y, z + 1, 0.09, 2.1, 8, { cap: false });
          mb.box(x - 1.05, y + 2.1, z + 0.9, x + 1.05, y + 2.3, z + 1.1, 'xXyYzZ').box(
            x - 0.85,
            y + 1.65,
            z + 0.94,
            x + 0.85,
            y + 1.78,
            z + 1.06,
            'xXyYzZ',
          );
          mb.use(0xb98a5e, M.WOOD).cbox(x, y, z - 0.7, 1.1, 1.2, 0.9);
          mb.gable(x - 0.6, z - 1.2, x + 0.6, z - 0.2, y + 1.2, 0.45, { axis: 'x', over: 0.2, th: 0.08 });
        }
      } // the little shrine every old store has on its roof
    const bw = Math.min(11, pent.x1 - pent.x0 - 2),
      bx = lerp(pent.x0 + 7, pent.x1 - 7, gx),
      ub = [];
    if (pent.x1 - pent.x0 > 12) {
      roofBoard(S, bx, pent.z1 - 1.5, pent.y1, bw, 2.9, { s: 6 });
      ub.push({ x0: bx - bw / 2, x1: bx + bw / 2, z0: pent.z1 - 3, z1: pent.z1 });
    } else r.uint();
    S.roof(pent, { big: true, house: false, density: 0.6, avoid: ub });
    yard(S, P.q);
    S.steps(-S.X + 0.4, S.X - 0.4);
    strip1(S, P.q.x0 + 0.4, P.q.x1 - 0.4, P.q.z1 + 1, Math.min(S.Z - 0.1, P.q.z1 + 3.4), { bikes: 0.1, people: 6 });
    S.build();
  },
);

// ================================================================================================ 2 station building of the boom years: shops below, a hundred tenants above
const block = make(
  {
    id: 'block',
    zh: '站前大楼',
    zones: Z5(0.05, 0.05, 0.03, 0.02, 0.05),
    use: 'station_front',
    uz: Z5(1, 1, 0.5, 0.5, 0.9),
    uw: [14, 60],
    ud: [14, 45],
    w: [24, 90],
    d: [20, 46],
    floors: [3, 9],
    floorH: 3.6,
    int: [0, 0.85],
  },
  (b, r) => {
    const old = b.int < 0.45,
      hex = vary(r, r.pick(r.chance(0.4) ? WARM : r.chance(0.5) ? PASTEL : [...WHITE, ...STONE]), 0.04),
      roof = r.pick(ROOFS),
      P = place(b, r, { front: [0.9, 1.7], back: [1.4, 3], D: 30 }),
      q = P.q,
      n = Math.max(2, b.floors),
      f0 = 4.1,
      fh = 3.5,
      H = f0 + (n - 1) * fh,
      form = r.pick(P.w > 30 ? ['two', 'two', 'tower', 'slab', 'arcade'] : ['slab', 'arcade', 'tower']),
      k = r.f(0.36, 0.6),
      dn = r.i(1, 3),
      win = r.pick([M.WIN_RIBBON, M.WIN_DOUBLE, M.WIN_PUNCHED, M.WIN_RIBBON, M.WIN_SCHOOL]),
      win2 = r.pick([M.WIN_PUNCHED, M.WIN_DOUBLE, M.CURTAIN_GRID]),
      hex2 = vary(r, r.pick([...WHITE, ...PASTEL]), 0.04),
      acc = r.pick(POP),
      rel = r.pick(['bands', 'ribs', 'none', 'bands', 'grid']),
      ad = clamp(P.d * 0.16, 2.2, 3.2),
      beer = r.chance(0.55),
      s = P.s,
      gm = r.pick([M.TILE_SMALL, M.PLASTER, M.STONE]);
    const cx = s < 0 ? lerp(q.x0, q.x1, k) : lerp(q.x1, q.x0, k),
      A = s < 0 ? { ...q, x1: cx } : { ...q, x0: cx },
      B = s < 0 ? { ...q, x0: cx } : { ...q, x1: cx },
      up = (x, h, c, w) =>
        vol(x, f0, h, {
          hex: c,
          roof,
          mats: sides(P, w, M.PLASTER, M.WIN_SMALL),
          bay: 3,
          floorH: fh,
          edge: { kind: r0, h: 1 },
        }),
      r0 = r.pick(['coping', 'rail', 'plain', 'cornice']),
      g = vol(form === 'arcade' ? cut(q, 0, 0, 0, ad) : q, 0, f0, {
        hex: mixHex(hex, 0xf4f1ea, 0.4),
        gf: form === 'arcade' ? ['f'] : P.open,
        mats: sides(P, M.PLASTER, M.PLASTER, M.PLASTER),
      }),
      low = Math.max(f0 + fh, H - dn * fh);
    const vols = form === 'two' ? [g, up(A, H, hex, win), up(B, low, hex2, win2)] : [g, up(q, H, hex, win)];
    if (form === 'tower') {
      const tw = clamp(P.w * 0.2, 3.2, 5.5),
        t = {
          ...(s < 0 ? { ...q, x0: q.x0 + 0.32, x1: q.x0 + tw } : { ...q, x0: q.x1 - tw, x1: q.x1 - 0.32 }),
          z0: q.z1 - Math.min(6, P.d * 0.4),
          z1: q.z1 + 0.6,
        };
      vols.push(
        vol(t, f0, H + 3.4, {
          hex: mixHex(acc, 0xf4f1ea, 0.35),
          roof,
          mats: sides(P, M.TILE_SMALL, M.PLASTER, M.PLASTER),
          edge: { kind: 'coping', h: 0.5 },
          tw: true,
        }),
      );
    }
    return {
      ...P,
      hex,
      roof,
      vols,
      acc,
      f0,
      fh,
      H,
      n,
      form,
      rel,
      beer: beer && form === 'two' && low > 8,
      old,
      gm,
      ad,
      low,
      fac: win === M.WIN_RIBBON ? FAR.RIBBON : FAR.PUNCHED,
    };
  },
  (S, P, mb, lod, b) => {
    const { q, f0, fh } = P,
      [g, A, B] = P.vols,
      r = S.r,
      T = ['food', 'food', 'shop', 'shop', 'konbini', 'fun', 'office'],
      arc = P.form === 'arcade',
      la = r.f(0.2, 0.8),
      ps = r.chance(0.4),
      bl = r.i(1, 2),
      hs = r.f(4.6, 6.6);
    S.street(g, (_, s) => {
      if (arc && s !== 'f') return;
      front(S, g, s, {
        h: f0,
        unit: hs,
        hex: g.hex,
        mat: P.gm,
        front: arc ? 0.7 : Math.min(1, P.gap - S.sd - 0.1),
        gap: 0.9,
        floors: P.n,
        fill: (o) => ({ k: 'shop', trade: o.pick(T), kind: P.old && o.chance(0.2) ? 'closed' : undefined }),
        fix:
          s === 'f'
            ? [
                { k: 'lob', at: la, w: 3 },
                ...(ps && P.w > 22 ? [{ k: 'pass', at: la < 0.5 ? 0.88 : 0.12, w: 4.4, deep: 8 }] : []),
              ]
            : [],
      });
    });
    if (arc) {
      S.under(A, 0xf4f1ea, 3.5);
      const n = Math.max(2, Math.round(P.w / 5));
      for (const i of range(n + 1)) {
        const x = lerp(q.x0 + 0.35, q.x1 - 0.35, i / n);
        mb.use(mixHex(P.hex, 0xffffff, 0.3), P.gm);
        if (lod < 2) mb.cbox(x, 0, q.z1 - 0.4, 0.55, f0, 0.55, 'xXzZ');
        S.claim(x - 0.4, q.z1 - 0.8, x + 0.4, q.z1);
      }
      S.area(q.x0, q.z1 - P.ad, q.x1, q.z1, 'tile');
      for (const s of ['l', 'r']) {
        const x = s === 'l' ? q.x0 : q.x1;
        void x;
      }
    }
    P.vols.slice(1).forEach((v, vi) =>
      S.street(v, (w, s) => {
        const L = w.L,
          nf = Math.round((v.y1 - f0) / fh);
        if (v.tw) {
          if (s !== 'f') return;
          const t = slot(r, r.pick(['fun', 'food', 'shop']), 'v'),
            a = Math.min(L * 0.6, 2.4),
            h = Math.min(4 * a, v.y1 - f0 - 4.5);
          w.put(L / 2, v.y1 - 2.7, 2.2, 2.4, 0.2, (m, l) => dial(m, L / 2, v.y1 - 1.5, 0, 0.95, l));
          w.board('v', t, L / 2, v.y1 - 3.4 - h, a, h, { hex: 0xf8f6f0, neon: P.acc });
          return;
        }
        const x = s === 'f' && vi === 0 && P.s < 0 ? 0.45 : L - 0.45;
        for (const i of range(bl))
          w.blades(
            i ? L - x : x,
            f0 + 0.7,
            Math.min(v.y1 - 0.4, f0 + 13),
            { w: 0.95, group: r.pick(['food', 'shop', 'fun']) },
            r,
          );
        canopy(w, 0.9, L - 0.9, f0 + 0.14, 1.1, { edge: P.acc, th: 0.3 });
        const nb = Math.round(L / 3);
        for (const j of range(nf))
          for (const i of range(Math.max(1, Math.round(L / 7)))) {
            const c = r.next(),
              t = r.pick(['food', 'office', 'office', 'fun', 'school', 'shop']),
              u = slot(r, t),
              x = r.f(2, Math.max(2.1, L - 2));
            if (c < (j ? 0.34 : 0.7)) w.board('h', u, x, f0 + j * fh + (j ? 0 : 0.5) + 0.02, 3, 0.62, { d: 0.12 });
          }
        if (P.rel === 'ribs')
          w.ribs(Math.max(1, Math.round(nb / 2)), f0 + 0.45, v.y1 - 0.1, mixHex(v.hex, 0xffffff, 0.4), {
            w: 0.4,
            d: 0.22,
          });
        else if (P.rel === 'bands')
          for (const j of range(nf))
            w.bar(f0 + (j + 1) * fh - 0.32, f0 + (j + 1) * fh - 0.1, mixHex(v.hex, 0xffffff, 0.4), 0.14);
        else if (P.rel === 'grid') skin(w, 'grid', f0 + 0.4, v.y1, fh, mixHex(v.hex, 0xffffff, 0.35), P.acc, r, 3);
      }),
    );
    for (const v of P.vols.slice(1))
      if (!v.tw) {
        if (v === A) backs(S, g, v, P.n - 1, fh);
        else S.wall(v, 'b').life(r, 4);
      } else r.uint();
    if (P.beer && B) {
      const y = B.y1,
        R = { x0: B.x0 + 1, x1: B.x1 - 1, z0: B.z1 - Math.min(8, P.d - 3), z1: B.z1 - 0.9 },
        e = sub(r),
        c = [0xe8604c, 0xf2b33c, 0xf8f4ea];
      if (lod < 2) {
        mb.use(0x8cc08a, M.COURT).box(R.x0, y, R.z0, R.x1, y + 0.1, R.z1);
        cafeTables(mb, R.x0 + 0.6, R.z0 + 0.6, R.x1 - 0.6, R.z1 - 0.6, y + 0.1, { umbrella: false }, e, lod);
        if (!lod) {
          for (const z of [R.z0 + 0.3, (R.z0 + R.z1) / 2, R.z1 - 0.3]) {
            mb.use(0x7f93a8, M.PLAIN);
            for (const x of [R.x0 + 0.2, R.x1 - 0.2]) mb.cyl(x, y + 0.1, z, 0.05, 2.9, 5, { cap: false });
            beam(mb, [R.x0 + 0.2, y + 2.95, z], [R.x1 - 0.2, y + 2.95, z], 0.03, 0.03, false);
            const n = Math.round((R.x1 - R.x0) / 1.3);
            for (const i of range(n))
              mb.use(c[i % 3], M.EMISSIVE, 60).sphere(
                lerp(R.x0 + 0.6, R.x1 - 0.6, i / Math.max(1, n - 1)),
                y + 2.68,
                z,
                0.2,
                6,
                4,
                { sy: 1.2 },
              );
          }
        }
      }
    } else r.uint(); // beer garden
    const top = A,
      W = top.x1 - top.x0,
      k = r.next(),
      used = [];
    if (k < 0.75 && W > 9) {
      const w = Math.min(W - 2, r.f(7, 12)),
        x = mid(top);
      roofBoard(S, x, top.z1 - 0.9, top.y1, w, w / r.f(3, 4), {
        s: slot(r, r.pick(['shop', 'food', 'office', 'fun'])),
        kind: r.chance(0.18) ? 'screen' : 'sign',
        legs: r.f(1.2, 2.4),
      });
      used.push({ x0: x - w / 2, x1: x + w / 2, z0: top.z1 - 2.6, z1: top.z1 });
    }
    S.roof(top, { density: 0.7, avoid: used, solar: r.chance(0.2) });
    if (B && !B.tw && !P.beer) S.roof(B, { density: 0.6, solar: r.chance(0.3) });
    yard(S, q);
    S.steps(-S.X + 0.4, S.X - 0.4);
    strip1(S, q.x0 + 0.3, q.x1 - 0.3, q.z1 + 0.1, S.Z - 0.08, { people: 3 });
    S.build();
  },
);

// ================================================================================================ 3 cram school
const juku = make(
  {
    id: 'juku',
    zh: '补习学校大楼',
    zones: Z5(0.05, 0.05, 0.02, 0.03, 0.05),
    use: 'station_front',
    uz: Z5(0.5, 0.8, 0.3, 0.8, 1),
    uw: [14, 38],
    ud: [14, 36],
    w: [14, 38],
    d: [16, 40],
    floors: [3, 10],
    floorH: 3.4,
    int: [0.1, 1],
  },
  (b, r) => {
    const hex = vary(r, r.pick([...WHITE, ...PASTEL, 0xf2d95c, 0xf6e7b0]), 0.03),
      roof = r.pick(ROOFS),
      acc = r.pick([0xe8604c, 0xf2b33c, 0x4f9fd8, 0x2f7fc9, 0xef8a4a, 0x5fb89a]),
      wing = b.w > 21 || r.chance(0.35),
      P = place(b, r, { front: [1, 2.4], back: [1.3, 2.6], D: 26 }),
      q = P.q,
      n = Math.max(3, b.floors),
      f0 = 3.9,
      fh = 3.35,
      H = f0 + (n - 1) * fh,
      tw = wing && P.w > 15 ? clamp(P.w * r.f(0.5, 0.62), 9.5, 17) : P.w,
      s = P.s,
      win = r.pick([M.WIN_RIBBON, M.WIN_RIBBON, M.WIN_SCHOOL, M.CURTAIN_GRID]),
      kind = r.pick(['spandrel', 'letters', 'frame', 'fins']),
      core = r.chance(0.6),
      cw = r.f(2.6, 3.4),
      wf = r.i(1, 2),
      saw = r.chance(0.4);
    const A = s < 0 ? { ...q, x1: q.x0 + tw } : { ...q, x0: q.x1 - tw },
      B = s < 0 ? cut(q, tw, 0, 0, 1.6) : cut(q, 0, tw, 0, 1.6),
      wingOn = P.w - tw > 3,
      C = core ? (s < 0 ? cut(A, 0, 0, 0, 0) : A) : null,
      cx = s < 0 ? [A.x0, A.x0 + cw] : [A.x1 - cw, A.x1];
    void C;
    const vols = [
      vol(A, 0, f0, {
        hex: 0xf4f1ea,
        gf: P.open.filter((o) => o === 'f' || (o === 'l') === s < 0 || !wingOn),
        mats: M.PLASTER,
      }),
      vol(core ? (s < 0 ? cut(A, cw) : cut(A, 0, cw)) : A, f0, H, {
        hex,
        roof,
        mats: sides(P, win, M.PLASTER, M.WIN_DOUBLE),
        bay: 3,
        floorH: fh,
        edge: { kind: 'coping', h: 1 },
      }),
    ];
    if (core)
      vols.push(
        vol({ ...A, x0: cx[0], x1: cx[1], z1: A.z1 + 0.5 }, f0, H + 2.8, {
          hex: acc,
          roof,
          mats: sides(P, M.METAL_PANEL, M.PLASTER, M.WIN_SMALL),
          edge: { kind: 'coping', h: 0.4 },
          core: true,
        }),
      );
    if (wingOn)
      vols.push(
        vol(B, 0, f0 + (wf - 1) * fh, {
          hex: mixHex(hex, 0xffffff, 0.35),
          roof,
          gf: undefined,
          mats: sides(P, M.WIN_LOFT, M.PLASTER, M.WIN_SMALL),
          bay: 3.2,
          floorH: wf > 1 ? fh : f0,
          wing: true,
          ...(saw && P.d > 9 ? { top: { k: 'shed', rise: 1.6, hex: roof } } : { edge: { kind: 'rail', h: 1.1 } }),
        }),
      );
    return { ...P, hex, roof, vols, acc, f0, fh, H, n, kind, s, fac: FAR.RIBBON };
  },
  (S, P, mb, lod) => {
    const { f0, fh, n, q } = P,
      [g, body] = P.vols,
      core = P.vols.find((v) => v.core),
      wing = P.vols.find((v) => v.wing),
      r = S.r,
      hs = [69, 69, 62, 75],
      main = r.pick(hs),
      ch = r.i(0, 2),
      plate = r.pick([13, 31, 22]),
      lx = P.s < 0 ? 0.08 : 0.92,
      tops = r.next();
    S.street(g, (_, s) => {
      if (g.gf.includes(s))
        front(S, g, s, {
          h: f0,
          unit: 5,
          hex: mixHex(P.hex, 0xffffff, 0.5),
          mat: M.TILE_SMALL,
          gap: 0.95,
          front: 0.8,
          trades: ['school', 'office'],
          fill: (o, i) =>
            i || o.chance(0.4)
              ? { k: 'shop', trade: o.pick(['konbini', 'food', 'shop']), kind: 'konbini' }
              : { k: 'vit' },
          fix:
            s === 'f'
              ? [
                  { k: 'port', at: P.s < 0 ? 0.3 : 0.7, w: 3.6, rec: 1.1 },
                  { k: 'lob', at: 1 - lx, w: 2.4 },
                ]
              : [],
        });
    });
    S.street(body, (w, s) => {
      const L = w.L;
      canopy(w, 0.3, L - 0.3, f0 + 0.14, 1, { edge: P.acc, th: 0.28 });
      for (const j of range(n - 1)) {
        const y = f0 + j * fh;
        if (P.kind === 'letters' && j) {
          const k = Math.max(1, Math.round(L / 5.5));
          for (const i of range(k))
            w.board(
              'h',
              (i + j) % 2 ? main : hs[(i + j) % 4],
              lerp(0, L, (i + 0.5) / k),
              y - 0.36,
              Math.min(4.2, L / k - 0.5),
              0.9,
              { d: 0.12, hex: 0xf8f6f0 },
            );
        }
        if (j) {
          if (P.kind === 'spandrel') {
            w.bar(y - 0.4, y + 0.42, j % 2 ? P.acc : mixHex(P.acc, 0xffffff, 0.35), 0.12);
          } else if (P.kind === 'frame') w.bar(y - 0.14, y + 0.14, 0xf8f6f0, 0.3);
        }
      }
      if (P.kind === 'letters' || P.kind === 'spandrel')
        w.board('h', main, L / 2, body.y1 - 0.92, Math.min(3.4, L * 0.6), 0.8, { hex: 0xf8f6f0, d: 0.2 });
      if (P.kind === 'fins')
        w.ribs(Math.round(L / 1.5), f0 + 0.5, body.y1 - 0.15, mixHex(P.acc, 0xffffff, 0.3), {
          w: 0.1,
          d: 0.4,
          mat: M.PLAIN,
        });
      else if (P.kind === 'frame')
        w.ribs(Math.max(1, Math.round(L / 6)), f0 + 0.5, body.y1 - 0.2, 0xf8f6f0, { w: 0.3, d: 0.32 });
      if (!core && s === 'f')
        w.blades(P.s < 0 ? 0.4 : L - 0.4, f0 + 0.6, f0 + 9, { w: 1, group: 'office', one: true }, r);
      else r.uint();
    });
    if (core) {
      const w = S.wall(core, 'f'),
        a = Math.min(1.9, w.L * 0.72),
        h = Math.min(a * 4, core.y1 - f0 - 3.4);
      w.board('s', plate, w.L / 2, core.y1 - a - 0.5, a, a, { hex: 0xf8f6f0 });
      w.board('v', r.pick([64, 64, 71]), w.L / 2, core.y1 - a - 1.2 - h, a, h, { hex: 0xf8f6f0 });
      const o = S.wall(core, P.s < 0 ? 'l' : 'r');
      if (o.L > 4) o.board('v', 64, Math.min(3, o.L / 2), core.y1 - 8.8, 2, 8, { hex: 0xf8f6f0 });
    }
    if (wing) {
      const w = S.wall(wing, 'f'),
        L = w.L;
      if (L > 3.4) {
        w.put(L / 2, 0, 1.9, 2.4, 0.15, (m, l) => door(m, L / 2, 0.02, 0, 1.7, 2.2, { kind: 'double', hex: P.acc }, l));
        w.board('h', 75, L / 2, 2.75, Math.min(3, L - 0.8), 0.7, { d: 0.14 });
      }
      S.wall(wing, 'b').life(r, 3);
      if (!wing.top) {
        const a = wing.x0 + 0.6,
          c = wing.x1 - 0.6,
          e = sub(r);
        if (c - a > 3) roofGarden(mb, a, wing.z0 + 1, c, wing.z1 - 0.8, wing.y1, e, lod);
      }
    }
    backs(S, g, body, n - 1, fh, { roller: 0 });
    if (tops < 0.5) {
      cube(
        S,
        mid(body),
        (body.z0 + body.z1) / 2 + 1,
        body.y1,
        Math.min(3.2, (body.x1 - body.x0) * 0.3),
        plate,
        P.acc,
        1.8,
      );
      S.roof(body, {
        density: 0.5,
        avoid: [
          { x0: mid(body) - 2, x1: mid(body) + 2, z0: (body.z0 + body.z1) / 2 - 1, z1: (body.z0 + body.z1) / 2 + 3 },
        ],
      });
    } else {
      const w = Math.min(9, body.x1 - body.x0 - 1.6);
      roofBoard(S, mid(body), body.z1 - 0.8, body.y1, w, w / 4 + 0.2, { s: main, legs: 1.35 });
      S.roof(body, {
        density: 0.5,
        avoid: [{ x0: mid(body) - w / 2, x1: mid(body) + w / 2, z0: body.z1 - 2.4, z1: body.z1 }],
      });
    }
    yard(S, q, { van: false });
    S.steps(-S.X + 0.3, S.X - 0.3);
    if (wing && P.gap + 1.6 - S.sd > 2.6) {
      const n = Math.max(2, Math.floor((wing.x1 - wing.x0 - 0.6) / 0.6)),
        w = n * 0.6 + 0.3,
        x = mid(wing),
        e = sub(r);
      S.put(x, wing.z1 + 1.55, w, 1.9, () =>
        bikeShed(mb, x - w / 2, x + w / 2, wing.z1 + 0.6, 0, { fill: 0.9 }, e, lod),
      );
    }
    strip1(S, q.x0 + 0.3, q.x1 - 0.3, q.z1 + 0.1, S.Z - 0.08, { bikes: 0.95, people: 4 });
    S.build();
  },
);

// ================================================================================================ 4 bank on the corner
const bank = make(
  {
    id: 'bank',
    zh: '街角银行',
    zones: Z5(0.05, 0.04, 0.05, 0.02, 0.03),
    use: 'station_front',
    uz: Z5(0.5, 0.5, 0.7, 0.35, 0.4),
    uw: [14, 38],
    ud: [14, 34],
    w: [14, 40],
    d: [16, 40],
    floors: [2, 8],
    floorH: 3.8,
    int: [0.3, 1],
  },
  (b, r) => {
    const style = r.pick(['classic', 'classic', 'tile', 'modern', 'frame']),
      hex = vary(r, r.pick(style === 'tile' ? WARM : style === 'modern' ? WHITE : STONE), 0.03),
      roof = r.pick(ROOFS),
      P = place(b, r, { front: [1.1, 2], back: [1.6, 3], D: 28, W: 34 }),
      q = P.q,
      n = Math.max(2, b.floors),
      f0 = style === 'classic' ? 6.6 : 5.4,
      fh = 3.7,
      H = f0 + (n - 1) * fh,
      c = clamp(Math.min(P.w, P.d) * 0.24, 2.6, 5),
      rnd = r.chance(0.5),
      cor = P.R && P.L ? ['fr', 'fl'] : P.R ? ['fr'] : P.L ? ['fl'] : r.chance(0.35) ? [P.s < 0 ? 'fl' : 'fr'] : [],
      win = { classic: M.WIN_ARCH, tile: M.WIN_PUNCHED, modern: M.CURTAIN_GRID, frame: M.WIN_LOFT }[style],
      acc = r.pick([0x3f8a7a, 0x2f7fc9, 0x5b6fb5, 0xb5614c, 0x4f86c6]),
      set = r.chance(0.5) && n > 4;
    const poly = cor.length ? (rnd ? roundedCorner(q, c, cor, 5) : chamferedCorner(q, c, cor)) : null,
      base = { hex, roof, gf: ['f', ...P.open.filter((o) => o !== 'f')] },
      vols = poly
        ? [
            vol(q, 0, H, {
              ...base,
              poly,
              mat: win,
              gf: f0,
              bay: 3,
              floorH: fh,
              edge: { kind: style === 'classic' ? 'cornice' : 'coping', h: 1 },
            }),
          ]
        : [
            vol(q, 0, f0, { ...base, mats: M.STONE, custom: true }),
            vol(q, f0, H, {
              hex,
              roof,
              mats: sides(P, win, M.PLASTER, M.WIN_DOUBLE),
              bay: 3,
              floorH: fh,
              edge: { kind: style === 'classic' ? 'cornice' : 'coping', h: 1 },
            }),
          ];
    if (set)
      vols.push(
        vol(cut(q, 1.8, 1.8, 1.8, Math.max(c, 3)), H, H + fh, {
          hex: mixHex(hex, 0xffffff, 0.3),
          roof,
          mats: M.WIN_RIBBON,
          bay: 3,
          floorH: fh,
        }),
      );
    return {
      ...P,
      hex,
      roof,
      vols,
      poly,
      style,
      f0,
      fh,
      H,
      n,
      acc,
      c,
      cor,
      fac: style === 'modern' ? FAR.CURTAIN : FAR.PUNCHED,
      set,
    };
  },
  (S, P, mb, lod, b) => {
    const { q, f0, fh, H, n, style, acc } = P,
      r = S.r,
      hb = r.pick([63, 71]),
      W = S.X,
      cream = mixHex(P.hex, 0xffffff, 0.35),
      top = P.vols[P.poly ? 0 : 1],
      cs = r.f(3, 3.8),
      nObj = r.f(0.6, 0.9);
    void W;
    void nObj;
    // walls of the ground floor: columns or piers with tall windows between them, the entrance in the corner or in the middle
    const run = P.poly
        ? P.poly.map((p, i, a) => [p, a[(i + a.length - 1) % a.length]]).map(([p0, p1]) => [p0, p1])
        : null,
      faces = [];
    if (P.poly) {
      const o = outline(P.poly);
      o.forEach((p, i) => {
        const e = o[(i + 1) % o.length];
        faces.push([p[0], p[1], e[0], e[1]]);
      });
    } else
      faces.push(
        [q.x0, q.z1, q.x1, q.z1],
        [q.x1, q.z1, q.x1, q.z0],
        [q.x1, q.z0, q.x0, q.z0],
        [q.x0, q.z0, q.x0, q.z1],
      );
    void run;
    const R = sub(r);
    for (const [x0, z0, x1, z1] of faces) {
      const L = Math.hypot(x1 - x0, z1 - z0),
        nx = (z0 - z1) / -L,
        nz = (x1 - x0) / L,
        side = nz > 0.98 ? 'f' : nz < -0.98 ? 'b' : nx > 0.98 ? 'r' : nx < -0.98 ? 'l' : 'c',
        pub = side === 'c' || P.open.includes(side),
        e = sub(R),
        room = side === 'f' || side === 'c' ? 1 : 0.6;
      if (L < 0.06 || lod > 1) continue;
      if (lod && pub) {
        onWall(mb, x0, z0, x1, z1, (l) =>
          mb.facade(0, 0, l, 0, 0, f0, style === 'classic' ? M.WIN_ARCH : M.STORE_GLASS, 3.4, f0, P.hex),
        );
        continue;
      }
      onWall(mb, x0, z0, x1, z1, (l) => {
        if (!pub) {
          mb.use(P.poly ? mixHex(P.hex, 0xeeeae2, 0.5) : P.hex, M.PLASTER);
          qz(mb, 0, 0, l, f0, 0);
          if (P.poly)
            posterWall(
              mb,
              {
                seed: b.seed + side.charCodeAt(0),
                L: l,
                h: f0,
                hex: P.hex,
                ...(side === 'b' ? { x0: 3.2, x1: l - 4.6 } : {}),
              },
              lod,
            );
          return;
        }
        const small = l < 2.4,
          k = small ? 1 : Math.max(1, Math.round(l / cs)),
          dr =
            side === 'c' ? k >> 1 : side === 'f' && !P.cor.length ? k >> 1 : side === 'f' ? (P.s < 0 ? k - 1 : 0) : -1,
          pw = small ? 0.02 : style === 'frame' ? 0.3 : 0.55,
          hd = f0 - 1.05,
          mat = style === 'tile' ? M.TILE_SMALL : M.STONE,
          atm = side === 'f' && k > 3 ? (dr > 1 ? 0 : k - 1) : -1;
        mb.use(P.hex, mat);
        qz(mb, 0, hd, l, f0, 0);
        for (const i of range(k)) {
          const a = (l * i) / k,
            c = (l * (i + 1)) / k,
            p = a + pw / 2,
            s = c - pw / 2;
          mb.use(P.hex, mat);
          if (pw > 0.1) {
            qz(mb, a, 0, p, hd, 0);
            qz(mb, s, 0, c, hd, 0);
          }
          const rec = small ? 0.02 : 0.3;
          mb.use(cream, mat);
          if (!small) hollow(mb, p, i === dr ? FLOOR : 0.7, -rec, s, hd, 0, 'xXY');
          if (i === dr) {
            mb.use(0xd6cfc2, M.STONE).box(p, 0, -rec, s, FLOOR, 0, 'YZ');
            sash(mb, p, FLOOR, s, 2.7, -rec, {
              nx: 2,
              t: 0.09,
              hex: style === 'classic' ? 0x8f7a4a : STEEL,
              glass: 'display',
            });
            sash(mb, p, 2.7, s, hd, -rec, { nx: 2, t: 0.07, hex: style === 'classic' ? 0x8f7a4a : STEEL });
          } else {
            mb.use(P.hex, mat);
            if (!small) mb.box(p, 0.7, -rec, s, 0.7, 0, 'Y');
            qz(mb, p, 0, s, 0.7, 0);
            if (i === atm) {
              mb.use(0xf4f4f0, M.PLAIN);
              qz(mb, p, 0.7, s, hd, -rec);
              mb.use(acc, M.EMISSIVE, 60);
              qz(mb, p, 2.7, s, 3.2, -rec + 0.03);
              mb.use(0xe9f3f8, M.EMISSIVE, 90);
              for (const j of [0.2, 0.5, 0.8]) qz(mb, lerp(p, s, j) - 0.32, 1, lerp(p, s, j) + 0.32, 2.2, -rec + 0.03);
            } else
              sash(mb, p, 0.7, s, hd, -rec, {
                nx: Math.max(1, Math.round((s - p) / 1.6)),
                ny: 2,
                t: 0.07,
                hex: style === 'classic' ? 0x8f9a94 : STEEL,
              });
          }
        }
        if (style === 'classic' && !small) {
          for (const i of range(k + 1)) {
            const x = clamp((l * i) / k, 0.35, l - 0.35);
            mb.use(cream, M.STONE);
            mb.box(x - 0.34, 0, 0, x + 0.34, 0.55, 0.5, 'xXYZ');
            mb.cyl(x, 0.55, 0.13, 0.26, hd - 0.95, 12, { r1: 0.22, cap: false });
            mb.box(x - 0.33, hd - 0.4, 0, x + 0.33, hd - 0.03, 0.42, 'xXyYZ');
          }
        } else if (style === 'frame' && !small)
          for (const i of range(k + 1)) {
            const x = clamp((l * i) / k, 0.17, l - 0.17);
            mb.use(cream, M.PLASTER).box(x - 0.1, 0, 0, x + 0.1, hd + 0.02, 0.35, 'xXZ');
          }
        const E = small ? 0 : 0.45;
        if (E) {
          mb.use(cream, M.STONE).box(0.04, hd, 0, l - 0.04, hd + 0.16, E, 'xXyYZ');
          const s = Math.min(l * 0.8, side === 'c' ? 3 : 3.3);
          mb.use(style === 'classic' ? cream : acc, M.PLAIN).box(
            l / 2 - s / 2 - 0.12,
            hd + 0.18,
            0,
            l / 2 + s / 2 + 0.12,
            f0 - 0.06,
            0.16,
            'xXyYZ',
          );
          mb.sign('h', hb, l / 2, (hd + 0.18 + f0 - 0.06) / 2, 0.2, s, s / 4.6);
        }
      });
    }
    if (!P.poly) {
      for (const s of 'frbl') S.wall(P.vols[0], s).claim(0, 99, 0, f0);
      S.street(top, (w) => {
        skin(
          w,
          style === 'modern' ? 'grid' : style === 'classic' ? 'ribs' : style === 'frame' ? 'grid' : 'bands',
          f0 + 0.05,
          H,
          fh,
          cream,
          acc,
          r,
          3,
        );
      });
      backs(S, P.vols[0], top, n - 1, fh, { roller: 0 });
    } else if (lod < 2) {
      const ys = range(n - 1).map((j) => f0 + j * fh);
      mb.use(cream, style === 'tile' ? M.TILE_SMALL : M.STONE);
      const o = outline(P.poly);
      for (const y of style === 'classic' ? [f0 - 0.04, H - fh] : ys)
        sweep(
          mb,
          o,
          [
            [0, y + 0.3],
            [0.16, y + 0.3],
            [0.16, y],
            [0, y],
          ],
          { closed: true },
        );
    }
    if (P.poly && lod < 2) {
      const X = P.cor[0] === 'fr' ? q.x1 : q.x0,
        d = P.cor[0] === 'fr' ? 1 : -1,
        y = H + 1,
        k = P.c * 0.62;
      at(mb, X - d * k, 0, q.z1 - k, (d * HALF) / 2, () => {
        mb.use(cream, M.STONE).cbox(0, y, -0.6, 2.6, 2.5, 1.2, 'xXzZY');
        if (!lod) mb.cbox(0, y + 2.5, -0.6, 2.9, 0.22, 1.5, 'xXyYzZ');
        dial(mb, 0, y + 1.25, 0, 0.88, lod);
      });
    } // clock over the corner
    const T = P.vols[P.vols.length - 1],
      used = P.set ? [{ ...cut(q, 1.2, 1.2, 1.2, 2) }] : [];
    if (P.poly)
      used.push({
        x0: P.cor[0] === 'fr' ? q.x1 - P.c - 2 : q.x0,
        x1: P.cor[0] === 'fr' ? q.x1 : q.x0 + P.c + 2,
        z0: q.z1 - P.c - 2,
        z1: q.z1,
      });
    S.roof(top, { density: 0.5, avoid: used, garden: r.chance(0.3) });
    if (P.set) S.roof(T, { density: 0.4, house: false });
    yard(S, q);
    S.steps(-S.X + 0.3, S.X - 0.3);
    strip1(S, q.x0 + 2, q.x1 - 2, q.z1 + 0.65, S.Z - 0.06, { bikes: 0.1, people: 3, plants: 0.8 });
    S.build();
  },
);

// ================================================================================================ 5 hotel over shops
const hotel = make(
  {
    id: 'hotel',
    zh: '站前酒店',
    zones: Z5(0.05, 0.04, 0.05, 0.01, 0.02),
    use: 'station_front',
    uz: Z5(0.8, 0.6, 0.9, 0.25, 0.3),
    uw: [16, 60],
    ud: [16, 45],
    w: [18, 64],
    d: [18, 50],
    floors: [7, 18],
    floorH: 3.2,
    int: [0.3, 1],
  },
  (b, r) => {
    const hex = vary(r, r.pick([...WHITE, ...STONE, 0xe2a77a, 0xc9d6e2, 0xd9a48c]), 0.03),
      roof = r.pick(ROOFS),
      P = place(b, r, { front: [1.4, 2.6], back: [1.8, 4], side: [0.4, 0.8] }),
      q = P.q,
      n = Math.max(6, b.floors),
      f0 = 4.6,
      f1 = 4,
      fh = 3.1,
      base = f0 + f1,
      H = base + (n - 2) * fh,
      form = r.pick(P.w > 26 && P.d > 24 ? ['slab', 'L', 'L', 'back', 'twin'] : ['slab', 'slab', 'back']),
      t = clamp(P.d * 0.55, 11, 17),
      s = P.s,
      sk = r.f(1.2, 3),
      win = r.pick([M.WIN_HOTEL, M.WIN_HOTEL, M.WIN_PUNCHED, M.WIN_DOUBLE]),
      acc = r.pick(POP),
      rel = r.pick(['stripe', 'frame', 'bands', 'plain']),
      hex2 = r.pick([acc, 0x8f9db0, 0xd9d2c4, 0xa9b8c8]),
      crown = r.pick(['lounge', 'sign', 'louver']);
    const E = 0.6,
      W0 = cut(q, E, E, 0, 0),
      front1 = { ...W0, z1: q.z1 - (form === 'back' ? Math.min(P.d - t - 1, sk + 3) : 0.8), z0: 0 };
    front1.z0 = Math.max(q.z0 + 0.4, front1.z1 - t);
    const bx = (o) =>
      vol(o, base, H, {
        hex,
        roof,
        mats: { f: win, b: win === M.WIN_HOTEL ? M.WIN_PUNCHED : win, l: M.PLASTER, r: M.PLASTER },
        bay: 3,
        floorH: fh,
        edge: { kind: crown === 'louver' ? 'louver' : 'coping', h: crown === 'louver' ? 2.6 : 1 },
      });
    const g = vol(q, 0, f0, { hex: mixHex(hex, 0xf4f1ea, 0.4), gf: P.open, mats: M.PLASTER }),
      p2 = vol(q, f0, base, {
        hex: mixHex(hex, 0xf4f1ea, 0.4),
        roof,
        mats: sides(P, M.CURTAIN_GRID, M.PLASTER, M.WIN_SMALL),
        bay: 2.6,
        floorH: f1,
        edge: { kind: 'rail', rail: 'glass', h: 1.2 },
      }),
      vols = [g, p2, bx(front1)];
    if (form === 'L') {
      const z = {
        ...front1,
        z0: q.z0 + 0.4,
        z1: front1.z0,
        ...(s < 0 ? { x1: Math.min(front1.x0 + 13, front1.x1 - 4) } : { x0: Math.max(front1.x1 - 13, front1.x0 + 4) }),
      };
      if (z.z1 - z.z0 > 4) vols.push({ ...bx(z), y1: H - fh, mats: { f: M.PLASTER, b: M.PLASTER, l: win, r: win } });
    } else if (form === 'twin') {
      const m = lerp(front1.x0, front1.x1, 0.5);
      vols[2] = { ...bx({ ...front1, ...(s < 0 ? { x1: m } : { x0: m }) }) };
      vols.push({
        ...bx({ ...front1, z1: front1.z1 - 1.4, ...(s < 0 ? { x0: m } : { x1: m }) }),
        y1: H - 2 * fh,
        hex: mixHex(hex, hex2, 0.5),
      });
    }
    if (crown === 'lounge')
      vols.push(
        vol(cut(vols[2], 1.4, 1.4, 1.4, 0.9), H, H + 4, {
          hex: GLASS[1],
          roof,
          mats: M.CURTAIN_BLUE,
          bay: 2,
          floorH: 4,
          lounge: true,
        }),
      );
    return { ...P, hex, roof, vols, f0, f1, base, fh, H, n, acc, hex2, rel, crown, form, fac: FAR.PUNCHED };
  },
  (S, P, mb, lod) => {
    const { q, f0, base, fh } = P,
      r = S.r,
      [g, p2, T] = P.vols,
      at0 = r.pick([0.25, 0.5, 0.75]),
      ew = r.f(5.4, 7.5),
      blade = r.chance(0.8),
      bh = r.f(9, 14);
    S.street(g, (_, s) =>
      front(S, g, s, {
        h: f0,
        unit: 5.6,
        mat: M.STONE,
        front: 0.8,
        floors: 3,
        fill: (o) => ({ k: 'shop', trade: o.pick(['food', 'food', 'shop', 'konbini']) }),
        fix:
          s === 'f'
            ? [{ k: 'port', at: at0, w: Math.min(ew, P.w * 0.45), rec: 1.8 }]
            : [{ k: 'ramp', at: 0.9, w: 5.5 }],
      }),
    );
    S.street(p2, (w, s) => {
      if (s === 'f') {
        const x = clamp(w.L * at0, 4.2, w.L - 4.2),
          cw = Math.min(8, w.L - 0.8);
        canopy(w, x - cw / 2, x + cw / 2, f0 + 0.14, 3, { hex: 0xf4f1ea, edge: P.acc, th: 0.45 });
        w.board('h', 76, x, f0 + 0.95, 5, 1.25, { hex: 0xf8f6f0 });
      }
      canopy(w, 0.25, w.L - 0.25, f0 + 0.14, 0.9, { th: 0.25 });
      for (const [a, c] of w.gaps(f0, f0 + 0.4, 0.3, w.L - 0.3, 2))
        canopy(w, a + 0.05, c - 0.05, f0 + 0.14, 0.9, { th: 0.25 });
      w.ribs(Math.round(w.L / 5.2), f0 + 0.4, base - 0.05, mixHex(P.hex, 0xffffff, 0.4), { w: 0.45, d: 0.2 });
    });
    for (const v of P.vols.slice(2)) {
      if (v.lounge) continue;
      const w = S.wall(v, 'f'),
        n = Math.round((v.y1 - base) / fh);
      if (v === T) {
        for (const s of ['l', 'r']) {
          const e = S.wall(v, s),
            pick = r.next(),
            h = Math.min(bh, (v.y1 - base) * 0.6);
          if (e.L > 6 && pick < 0.75) e.board('v', 74, e.L * 0.5, v.y1 - h - 1.6, h / 4, h, { hex: P.acc });
          e.life(r, 2);
        }
        if (blade)
          w.blades(
            P.s < 0 ? 0.35 : w.L - 0.35,
            Math.max(base + 1, v.y1 - 12),
            v.y1 - 0.8,
            { w: 1.1, group: 'office', one: true },
            r,
          );
        else r.uint();
      }
      const c = P.rel === 'stripe' ? P.hex2 : mixHex(P.hex, 0xffffff, 0.4);
      for (const u of [w, S.wall(v, 'b')]) {
        if (P.rel === 'stripe') u.ribs(Math.max(1, Math.round(u.L / 6)), base + 0.1, v.y1 - 0.05, c, { w: 1, d: 0.14 });
        else if (P.rel === 'frame') {
          u.bar(v.y1 - 0.5, v.y1 - 0.05, c, 0.4);
          u.ribs(1, base + 0.1, v.y1 - 0.55, c, { w: 0.5, d: 0.4 });
        } else if (P.rel === 'bands')
          for (const i of range(n)) u.bar(base + (i + 1) * fh - 0.3, base + (i + 1) * fh - 0.08, c, 0.12);
      }
    }
    const L = P.vols.find((v) => v.lounge);
    if (L) {
      if (lod < 2)
        mb.use(0xf4f1ea, M.METAL_PANEL).box(
          L.x0 - 0.5,
          L.y1 + 0.02,
          L.z0 - 0.5,
          L.x1 + 0.5,
          L.y1 + 0.25,
          L.z1 + 0.5,
          'xXyzZ',
        );
      S.roof(L, { density: 0.3, house: false });
    } else if (P.crown === 'sign') {
      const w = Math.min(10, T.x1 - T.x0 - 1.6);
      roofBoard(S, mid(T), T.z1 - 0.8, T.y1, w, w / 4 + 0.2, { s: 76, legs: 1.3 });
      S.roof(T, { big: true, avoid: [{ x0: mid(T) - w / 2, x1: mid(T) + w / 2, z0: T.z1 - 2.6, z1: T.z1 }] });
    } else S.roof(T, { big: true });
    const V = P.vols.filter((v) => v !== T && !v.lounge && v.y0 > base - 0.1)[0];
    if (V) S.roof(V, { density: 0.5 });
    else r.uint();
    if (P.form === 'back' && lod < 2) {
      const z0 = T.z1 + 1,
        z1 = q.z1 - 1;
      if (z1 - z0 > 2.2) {
        const e = sub(r);
        roofGarden(mb, q.x0 + 1, z0, q.x1 - 1, z1, base, e, lod);
      }
    }
    S.wall(g, 'b').life(r, 5, { roller: 1 });
    for (const s of ['l', 'r']) if (!P.open.includes(s)) S.wall(g, s).life(r, 3, { doors: 0 });
    yard(S, q);
    S.steps(-S.X + 0.4, S.X - 0.4);
    strip1(S, q.x0 + 0.3, q.x1 - 0.3, q.z1 + 0.95, S.Z - 0.06, { bikes: 0.05, people: 4, plants: 0.7 });
    S.build();
  },
);

// ================================================================================================ 6 commuter supermarket
const superm = make(
  {
    id: 'super',
    zh: '站前超市',
    zones: Z5(0.03, 0.05, 0.01, 0.05, 0.05),
    use: 'station_front',
    uz: Z5(0.4, 0.9, 0.1, 1.2, 1.1),
    uw: [18, 60],
    ud: [16, 45],
    w: [22, 90],
    d: [18, 60],
    floors: [1, 3],
    floorH: 4.8,
    int: [0, 0.95],
  },
  (b, r) => {
    const hex = vary(r, r.pick([...WHITE, ...PASTEL, 0xe9d9c3]), 0.04),
      roof = r.pick(ROOFS),
      acc = r.pick([0x3f9a78, 0xe8604c, 0xf2b33c, 0x5fb35a, 0x4f9fd8, 0xef8a4a]),
      P = place(b, r, {
        front: [3.4, Math.max(3.6, Math.min(6.5, b.d * 0.16))],
        back: [2, 5],
        side: [0.5, 1.4],
        D: 46,
      }),
      q = P.q,
      n = clamp(b.floors, 1, 3),
      f0 = 4.9,
      fh = 4.2,
      H = f0 + (n - 1) * fh,
      tw = clamp(P.w * 0.18, 4, 7),
      s = P.s,
      kind = r.pick(['box', 'gable', 'arc', 'tower']),
      park = P.w > 34 && P.d > 24 && r.chance(0.6),
      kind2 = r.pick(['bands', 'panels', 'none', 'ribs', 'lattice']),
      mat = r.pick([M.METAL_PANEL, M.PLASTER, M.TILE_SMALL, M.CORRUGATED]);
    const vols = [
      vol(q, 0, f0, {
        hex,
        roof,
        gf: P.open,
        mats: M.PLASTER,
        edge: { kind: 'coping', h: park ? 1.2 : 0.9, hex: acc },
      }),
    ];
    if (n > 1)
      vols.push(
        vol(q, f0, H, {
          hex,
          roof,
          mats: sides(P, mat, M.PLASTER, M.PLASTER),
          bay: 4,
          floorH: fh,
          edge: { kind: 'coping', h: 1.2 },
        }),
      );
    const t = { ...(s < 0 ? { ...q, x1: q.x0 + tw } : { ...q, x0: q.x1 - tw }), z0: q.z1 - tw, z1: q.z1 };
    if (kind === 'tower')
      vols.push(
        vol(t, H, H + 4.4, { hex: acc, roof, mats: M.METAL_PANEL, edge: { kind: 'coping', h: 0.4 }, sg: true }),
      );
    else if (kind === 'gable')
      vols.push(
        vol({ ...t, x1: t.x1 + (s < 0 ? 3 : 0), x0: t.x0 - (s < 0 ? 0 : 3) }, H, H + 1.6, {
          hex: mixHex(hex, 0xffffff, 0.3),
          roof,
          mats: M.PLASTER,
          sg: true,
          top: { k: 'gable', rise: 2.4, axis: 'z', hex: r.pick([0xb5614c, 0x5f6f88, acc]) },
        }),
      );
    else if (kind === 'arc')
      vols.push(
        vol({ ...t, x1: t.x1 + (s < 0 ? 5 : 0), x0: t.x0 - (s < 0 ? 0 : 5) }, H, H + 1.2, {
          hex: mixHex(acc, 0xffffff, 0.35),
          roof,
          mats: M.PLASTER,
          sg: true,
          top: { k: 'barrel', rise: 2.1, axis: 'z', hex: roof },
        }),
      );
    return { ...P, hex, roof, vols, acc, f0, fh, H, n, park, kind, kind2, fac: FAR.PLAIN };
  },
  (S, P, mb, lod, b) => {
    const { q, f0, H } = P,
      r = S.r,
      g = P.vols[0],
      body = P.n > 1 ? P.vols[1] : null,
      sg = P.vols.find((v) => v.sg),
      top = body || g,
      hb = r.pick([19, 11, 19]),
      pl = r.pick([6, 9, 11, 19]),
      ex = P.s < 0 ? 0.16 : 0.84,
      ap = Math.min(P.gap - S.sd, 6.5),
      e = [sub(r), sub(r), sub(r), sub(r)];
    S.street(g, (_, s) =>
      front(S, g, s, {
        h: f0,
        unit: 5.4,
        hex: mixHex(P.hex, 0xffffff, 0.4),
        mat: M.TILE_SMALL,
        gap: 0.6,
        front: 1,
        head: 1.35,
        fill: (o, i) => (o.chance(0.25) ? { k: 'stall', trade: 'market', awning: false } : { k: 'vit' }),
        fix:
          s === 'f'
            ? [
                { k: 'port', at: ex, w: 5.4, rec: 1.5 },
                ...(P.w > 44 ? [{ k: 'port', at: 1 - ex, w: 4.4, rec: 1.2 }] : []),
              ]
            : [{ k: 'gar', at: 0.9, w: 4.2 }],
      }),
    );
    if (body)
      S.street(body, (w, s) => {
        canopy(w, 0.2, w.L - 0.2, f0 + 0.14, 1.8, { edge: P.acc, hex: 0xf4f1ea });
        const W = Math.min(w.L * 0.5, 9);
        w.board('h', hb, s === 'f' ? w.L * (P.s < 0 ? 0.36 : 0.64) : w.L / 2, body.y1 - W / 4 - 0.7, W, W / 4, {
          hex: 0xf8f6f0,
        });
        w.board('s', pl, s === 'f' ? w.L * (1 - ex) : 3, body.y1 - 3.1, 2.4, 2.4);
        w.cloth(w.L * 0.5, body.y1 - 0.8, 1.4, 5, P.acc, pl);
        skin(w, P.kind2, f0 + 0.5, body.y1, P.fh, mixHex(P.acc, 0xffffff, 0.35), P.acc, r, 4);
      });
    else r.uint();
    if (!body && lod < 2)
      onSide(mb, g, 'f', (L) => {
        mb.use(P.acc, M.METAL_PANEL).box(
          0.1,
          f0 - 1.05,
          0.02,
          L - 0.1,
          f0 - 0.3,
          lod ? 0.12 : 0.1,
          lod ? 'YZ' : 'xXyYZ',
        );
        const W = Math.min(5.5, L * 0.4),
          x = L * (P.s < 0 ? 0.4 : 0.6);
        mb.use(0xf8f6f0, M.PLAIN).box(x - W / 2 - 0.2, f0 - 1.2, 0.13, x + W / 2 + 0.2, f0 - 0.02, 0.32, 'xXyYZ');
        mb.sign('h', hb, x, f0 - 0.61, lod ? 0.42 : 0.35, W * 0.84, 1.08);
      });
    if (sg) {
      const w = S.wall(sg, 'f'),
        a = sg.top ? Math.min(2.6, sg.y1 - sg.y0 + 0.5) : 3.2;
      if (P.kind === 'tower') {
        w.board('s', pl, w.L / 2, sg.y0 + 0.6, a, a, { hex: 0xf8f6f0 });
        S.wall(sg, P.s < 0 ? 'l' : 'r').board('s', pl, w.L / 2, sg.y0 + 0.6, a, a);
      } else w.board('h', hb, w.L / 2, sg.y0 + 0.1, Math.min(4.4, w.L * 0.7), 1, { d: 0.1 });
    }
    if (S.wall(g, 'b').lo > 3.6) S.claim(q.x1 - P.w * 0.35 - 4.2, q.z0 - 3.7, q.x1 - P.w * 0.35 + 4.2, q.z0);
    S.wall(g, 'b').put(S.wall(g, 'b').L * 0.35, 0, 8, 4.6, 3.6, (m, l) =>
      loadingDock(m, S.wall(g, 'b').L * 0.35 - 3.6, S.wall(g, 'b').L * 0.35 + 3.6, 0, 0, { n: 2 }, e[0], l),
    );
    if (S.wall(g, 'b').lo > 3.6)
      S.wall(g, 'b').claim(S.wall(g, 'b').L * 0.35 - 4, S.wall(g, 'b').L * 0.35 + 4, 4.5, 5.75);
    /* rods of the canopy */ if (body && S.wall(g, 'b').lo > 3.6) {
      const u = body.x1 - (g.x1 - S.wall(g, 'b').L * 0.35);
      S.wall(body, 'b').claim(u - 4, u + 4, 4.5, 5.75);
    }
    S.wall(g, 'b').life(r, 5);
    for (const s of ['l', 'r']) if (!P.open.includes(s)) S.wall(g, s).life(r, 5, { doors: 1 });
    if (body) S.wall(body, 'b').life(r, 4);
    if (P.park) {
      const y = top.y1,
        x0 = top.x0 + 1,
        x1 = top.x1 - 1,
        zf = sg ? sg.z0 - 1 : top.z1 - 1,
        hx = P.s < 0 ? x1 - 3 : x0 + 3;
      if (lod < 2) {
        mb.use(mixHex(P.hex, 0xffffff, 0.3), M.PLASTER).box(
          hx - 2.8,
          y,
          top.z0 + 1,
          hx + 2.8,
          y + 2.8,
          top.z0 + 7,
          'xXzZY',
        );
        if (!lod) {
          mb.use(0x5b6884, M.PLAIN);
          qz(mb, hx - 2.2, y, hx + 2.2, y + 2.2, top.z0 + 7.03);
          mb.sign('s', 0, hx, y + 2.5, top.z0 + 7.04, 0.5, 0.5);
        }
      }
      const R = [
        [zf, -1, x0, x1],
        [top.z0 + 1, 1, P.s < 0 ? x0 : hx + 3.4, P.s < 0 ? hx - 3.4 : x1],
      ];
      if (zf - top.z0 > 17.5)
        R.forEach(([z, d, a, c], i) => parkedCars(mb, a, c, z, y, { dir: d, fill: 0.5, stops: false }, e[1 + i], lod));
      else parkedCars(mb, x0, P.s < 0 ? hx - 3.4 : x1, zf, y, { dir: -1, fill: 0.5, stops: false }, e[1], lod);
    } // cars on the roof
    else S.roof(top, { density: 0.45, house: false, solar: r.chance(0.5), avoid: sg ? [sg] : [] });
    yard(S, q);
    S.steps(-S.X + 0.5, S.X - 0.5); // apron: rows of bicycles, carts, plants on sale
    const z = q.z1 + 0.65,
      z1 = S.Z - S.sd - 0.2,
      n = Math.floor((P.w * 0.55) / 0.6),
      w = n * 0.6 + 0.3,
      x = P.s < 0 ? q.x1 - w / 2 - 0.4 : q.x0 + w / 2 + 0.4,
      roofed = r.chance(0.6);
    if (z1 - z > 1.95)
      S.put(x, z + 1.75, w, 1.9, () =>
        bikeShed(mb, x - w / 2, x + w / 2, z + 0.8, 0, { fill: 0.75, roofed, roof: P.acc }, e[3], lod),
      );
    if (ap > 5.4)
      S.put(x, z1 - 0.95, w, 1.85, () =>
        bikeShed(mb, x - w / 2, x + w / 2, z1 - 1.85, 0, { fill: 0.6, roofed: false }, e[2], lod),
      );
    const cx = P.s < 0 ? q.x0 + P.w * 0.16 + 3.7 : q.x1 - P.w * 0.16 - 3.7;
    S.put(cx, z + 0.5, 1.6, 1, () => {
      if (lod) return;
      for (const i of range(5)) {
        mb.use(0xc9d2d8, M.PLAIN);
        const X = cx - 0.7 + i * 0.26;
        mb.box(X, 0.45, z + 0.2, X + 0.03, 0.95, z + 0.75, 'xX').box(
          X,
          0.1,
          z + 0.25,
          X + 0.4,
          0.14,
          z + 0.7,
          'xXyYzZ',
        );
        mb.use(P.acc, M.PLAIN).box(X - 0.02, 0.95, z + 0.18, X + 0.05, 1, z + 0.77, 'xXyYzZ');
      }
    });
    strip1(S, q.x0 + 0.4, q.x1 - 0.4, z, z1, { bikes: 0, people: 6, plants: 0.6 });
    if (r.chance(0.7))
      S.put(P.s < 0 ? -S.X + 0.9 : S.X - 0.9, S.Z - 0.75, 1.2, 1.1, (X, Z) =>
        standSign(mb, X, 0, Z - 0.1, { kind: 'pole', h: 5.4, w: 1.1, group: 'shop' }, e[3], lod),
      );
    S.build();
  },
);

// ================================================================================================ 7 station square: bus loop, taxi rank or a pocket square, by size
/** Raised island with a kerb, 0.15 high. */
const island = (S, poly, kind = 'paving') => {
  const c = {
    paving: [0xd9d7d0, M.PAVING, 0],
    plaza: [0xe2d8c8, M.PAVING, 2],
    brick: [0xcf9c80, M.PAVING, 1],
    setts: [0xc3c8cc, M.PAVING, 3],
  }[kind] || [0xd9d7d0, M.PAVING, 0];
  if (S.lod > 1) return;
  S.mb.use(0xdde2e5, M.CONCRETE).prism(poly, 0, 0.15, { top: false });
  S.mb.use(c[0], c[1], c[2]).poly(poly, 0.15);
};
const TREES = ['tree_zelkova', 'tree_ginkgo', 'tree_sakura', 'tree_camphor', 'tree_round_s'];
/** The middle of a square: fountain, sculpture or flower bed with the clock beside it, trees, benches, map, people. A = free rectangle at height y. */
function heart(S, A, y, P) {
  const r = sub(S.r),
    { mb, lod } = S,
    W = A.x1 - A.x0,
    D = A.z1 - A.z0,
    cx = lerp(A.x0, A.x1, P.fx),
    cz = (A.z0 + A.z1) / 2,
    R = clamp(Math.min(W, D) * 0.2, 1.3, 4),
    f = P.feat,
    e = range(8).map(() => sub(r)),
    t = r.pick(TREES),
    nt = r.f(0.6, 1.1),
    ck = r.i(0, 3),
    side = P.fx < 0.5 ? 1 : -1;
  S.fy = y;
  if (f === 0) S.put(cx, cz, 2 * R + 1, 2 * R + 1, () => fountain(S, cx, cz, R, r.i(0, 2), P.stone, y));
  else if (f === 1) S.put(cx, cz, 2.2, 2.2, () => statue(S, cx, cz, r.i(0, 3), P.acc, y));
  else
    S.put(cx, cz, 2 * R + 0.6, 2 * R + 0.6, () => {
      plantBed(mb, cx - R, cz - R, cx + R, cz + R, y, { trees: 0 }, e[0], lod);
      if (lod < 2) prop(mb, t, cx, y + 0.14, cz, 1, 0.95);
      if (!lod) for (const s of [-1, 1]) prop(mb, 'flowerbed', cx + s * (R - 1.3), y + 0.14, cz + R - 0.8);
    });
  S.put(cx + side * (R + 2.6), cz + D * 0.12, 2.4, 2.2, (x, z) =>
    clockTower(S, x, z, ck, r.f(5.2, 7.5), P.stone, P.acc, y),
  );
  const k0 = t === 'tree_camphor' || t === 'tree_zelkova' ? 0.46 : 0.58,
    m = P.trees === 0 ? 0 : clamp(Math.floor((D * nt) / 6), 1, 4),
    bk = P.trees === 0 ? 0 : clamp(Math.floor((W * nt) / 9), 0, 5); // trees along the sides and the back, the view from the street stays open
  for (const i of range(m))
    for (const s of [0, 1]) {
      const x = s ? A.x1 - 1.5 : A.x0 + 1.5,
        z = lerp(A.z0 + 1.6, A.z1 - 1.6, m > 1 ? i / (m - 1) : 0.5);
      S.put(x, z, 2.75, 2.75, () => plazaTree(S, x, z, t, k0 + (i % 3) * 0.05, y));
    }
  for (const i of range(bk)) {
    const x = lerp(A.x0 + 1.5, A.x1 - 1.5, (i + 1) / (bk + 1));
    S.put(x, A.z0 + 1.6, 2.75, 2.75, () => plazaTree(S, x, A.z0 + 1.6, t, k0 + (i % 2) * 0.05, y));
  }
  if (P.lawn)
    S.some(
      A,
      3,
      Math.min(6, W * 0.4),
      3,
      (x, z, i) => {
        const w = Math.min(5.6, W * 0.4 - 0.4),
          R = e[1 + i];
        plantBed(mb, x - w / 2, z - 1.3, x + w / 2, z + 1.3, y, { trees: i % 2 ? 0 : 1, h: [2.4, 3.4] }, R, lod);
      },
      r,
    );
  S.some(A, 1, 1.9, 0.5, (x, z) => prop(mb, 'map_board', x, y, z), r);
  S.some(
    A,
    Math.round(W / 9),
    1.7,
    0.8,
    (x, z, i) => prop(mb, i % 2 ? 'bench' : 'bench_stone', x, y, z, i % 3 ? 0 : Math.PI),
    r,
  );
  S.some(A, 2, 1, 1, (x, z, i) => prop(mb, i ? 'bin_round' : 'phone_booth', x, y, z), r);
  S.some(A, Math.round((W * D) / 90), 2.5, 1.2, (x, z, i) => prop(mb, i % 2 ? 'planter_box' : 'flowerbed', x, y, z), r);
  folk(S, A, clamp(Math.round((W * D) / 45), 3, 16));
  S.fy = 0;
}
/** Zebra crossing: stripes along u inside x0..x1, z0..z1; along = 'x' when vehicles drive along x. */
const zebra = (S, x0, x1, z0, z1, along = 'x') => {
  if (S.lod) return;
  const { mb } = S,
    L = along === 'x' ? z1 - z0 : x1 - x0,
    n = Math.floor(L / 0.9);
  mb.use(0xf8f8f4, M.PLAIN);
  for (const i of range(n)) {
    const a = (i + 0.25) * (L / n),
      c = a + 0.45;
    along === 'x' ? mb.box(x0, MARK, z0 + a, x1, MARK, z0 + c, 'Y') : mb.box(x0 + a, MARK, z0, x0 + c, MARK, z1, 'Y');
  }
};
const arrow = (S, x, z, yaw) => {
  if (!S.lod)
    at(S.mb, x, MARK, z, yaw, () => {
      S.mb.use(0xf8f8f4, M.PLAIN).box(-0.08, 0, -1.2, 0.08, 0, 0.5, 'Y');
      S.mb.tri([-0.34, 0, 0.5], [0, 0, 1.5], [0.34, 0, 0.5]);
    });
};
const square = make(
  {
    id: 'square',
    zh: '站前广场',
    zones: Z5(0.03, 0.04, 0.02, 0.05, 0.04),
    use: 'station_front',
    uz: Z5(1.6, 1.8, 1.4, 1.8, 1.6),
    uw: [14, 60],
    ud: [14, 45],
    w: [24, 90],
    d: [20, 60],
    floors: [1, 1],
    floorH: 4,
    int: [0, 1],
    slope: false,
  },
  (b, r) => {
    const hex = vary(r, r.pick([0xe2d8c8, 0xd9d7d0, 0xdccdb8, 0xcfd3d6]), 0.03),
      roof = r.pick([0xf4f4f0, 0xbfe0ee, 0x9dbfa2, 0xd98b66, 0x7f9fc0]),
      P = place(b, r, {}),
      up = P.up,
      mode = !up && b.w >= 35 && b.d >= 27 ? 'bus' : !up && b.w >= 25 && b.d >= 19 ? 'taxi' : 'pocket',
      kiosk = r.chance(mode === 'bus' ? 0.4 : 0.75),
      ks = r.chance(0.5) ? 1 : -1,
      kk = r.pick(['stall', 'police', 'info', 'cafe']),
      base = {
        hex,
        roof,
        acc: r.pick(POP),
        stone: r.pick(STONE),
        feat: r.i(0, 2),
        fx: r.f(0.3, 0.7),
        sk: r.pick(['flat', 'gull', 'arc', 'glass']),
        pave: r.pick(['plaza', 'brick', 'setts', 'paving']),
        mode,
        ks,
        kk,
      },
      pb = clamp(b.d * 0.17, 4.2, 6.4),
      X = P.X,
      Z = P.Z;
    const kw = kk === 'cafe' ? 6 : 4.2,
      vols = [];
    if (kiosk && b.w > 17) {
      const x = mode === 'bus' ? 0 : ks * (X - kw / 2 - 1.4),
        z = -Z + 1.1;
      vols.push(
        vol(
          { x0: x - kw / 2, x1: x + kw / 2, z0: z, z1: z + (mode === 'bus' ? 2.6 : 4) },
          0,
          kk === 'police' ? 3.6 : 3.1,
          {
            hex: kk === 'police' ? 0xe9d9c3 : r.pick([...WHITE, ...PASTEL]),
            roof,
            gf: ['f'],
            mats: M.TILE_SMALL,
            ...(kk === 'info' || kk === 'police'
              ? { top: { k: 'hip', rise: 1.3, over: 0.5, hex: r.pick([0x5f6f88, 0xb5614c, 0x6e8a78]) } }
              : { edge: { kind: 'coping', h: 0.3 } }),
          },
        ),
      );
    }
    return {
      ...P,
      open: ['f'],
      ...base,
      vols,
      pb,
      far: hex,
      fac: FAR.PLAIN,
      boxes:
        mode === 'pocket'
          ? [[0, -Z + 3, Math.min(8, b.w * 0.5), 2.4, 0, 3]]
          : [
              [0, -Z + pb / 2, b.w * 0.72, Math.min(3, pb * 0.6), 0, 3],
              [b.w * (base.fx - 0.5) * 0.4, 0, 2, 2, 0, 6],
            ],
    };
  },
  (S, P, mb, lod, b) => {
    const { X, Z, mode, pb } = P,
      r = S.r,
      k = P.vols[0];
    S.area(-X, -Z, X, Z, P.pave);
    if (k) {
      const t = { stall: 'market', police: 'info', info: 'info', cafe: 'food' }[P.kk];
      front(S, k, 'f', {
        h: k.y1,
        unit: 9,
        gap: 1.2,
        fill: () =>
          P.kk === 'stall'
            ? { k: 'stall', trade: 'shop' }
            : P.kk === 'cafe'
              ? { k: 'shop', kind: 'cafe', trade: 'food' }
              : { k: 'port', rec: 0.5, head: 0.75 },
      });
      const w = S.wall(k, 'f');
      void t;
      if (/info|police/.test(P.kk) && lod < 2)
        w.run((m, l) => {
          m.use(P.kk === 'police' ? 0xe8604c : P.acc, M.EMISSIVE, 70);
          if (P.kk === 'police') m.sphere(w.L / 2, k.y1 - 0.35, 0.3, 0.2, 8, 5);
          else m.box(0.5, k.y1 - 0.62, 0, w.L - 0.5, k.y1 - 0.12, l ? 0.12 : 0.08, 'xXyYZ');
        });
      if (!k.top) S.roof(k, { density: 0.3, house: false, max: 1 });
    } else {
      r.uint();
      r.uint();
    }
    if (mode === 'bus') {
      const sx = b.w > 46 ? 2.4 : 1.3,
        zb = -Z + pb,
        zi = zb + 6.8,
        LW = 6,
        xi = X - sx - LW,
        f = 4;
      S.areas = [];
      S.area(-X, -Z, X, Z, 'asphalt');
      S.drive(-(X - sx - LW / 2), LW);
      S.drive(X - sx - LW / 2, LW);
      const E = X - 0.06,
        F = -Z + 0.06,
        arcP = (s) =>
          range(7).map((i) => {
            const a = (-HALF * i) / 6;
            return [s * (X - sx - f + Math.cos(a) * f), zb + f + Math.sin(a) * f];
          });
      island(
        S,
        [
          [-E, F],
          [E, F],
          [E, Z - 0.3],
          [X - sx, Z - 0.3],
          ...arcP(1),
          ...arcP(-1).reverse(),
          [-(X - sx), Z - 0.3],
          [-E, Z - 0.3],
        ],
        P.pave === 'setts' ? 'paving' : P.pave,
      );
      const ir = Math.min(3.6, xi * 0.4);
      island(S, rr(-xi, zi, xi, Z - 0.35, ir), P.pave);
      S.claim(-X, zb, X, zi)
        .claim(-X + sx, zb, -xi, Z)
        .claim(xi, zb, X - sx, Z); // the lanes stay free of furniture
      const L = 2 * (X - sx - 2),
        n = Math.max(1, Math.round(L / 14)),
        gapX = k ? 3.6 : 0,
        zc = b.w > 50 ? 1 : 0;
      for (const i of range(n)) {
        const a = lerp(-L / 2, L / 2, i / n) + 0.5,
          c = lerp(-L / 2, L / 2, (i + 1) / n) - 0.5,
          hit = Math.max(a, -gapX) < Math.min(c, gapX),
          bus = r.chance(0.62),
          id = r.pick(['bus_city', 'bus_city', 'bus_coach', 'bus_mini']),
          m = (a + c) / 2,
          z1 = zb - 0.5,
          R = sub(r);
        if (!(k && hit) || pb > 5.6)
          shelter(S, a, c, z1 - (k && hit ? 1.6 : Math.min(2.7, pb - 1.2)), z1, 0.15, {
            kind: P.sk,
            hex: P.roof,
            bench: !(k && hit),
          });
        S.put(c - 0.7, zb - 0.27, 0.5, 0.4, (x, z) => {
          if (lod < 2) prop(mb, 'bus_pole', x, 0.15, z, 0);
        });
        if (lod < 2 && bus && !(zc && i === n >> 1)) prop(mb, id, m, 0, zb + 1.65, HALF, 1, 1 + i * 7);
        if (!lod) {
          mb.use(0xf2c33c, M.PLAIN);
          const u = [a + 0.4, c - 0.4];
          mb.box(u[0], MARK, zb + 3.1, u[1], MARK, zb + 3.22, 'Y');
          for (const x of u) mb.box(x - 0.06, MARK, zb + 0.35, x + 0.06, MARK, zb + 3.1, 'Y');
        }
        void R;
      }
      for (const s of [-1, 1])
        zebra(
          S,
          s * (X - sx) - (s > 0 ? LW - 0.3 : -0.3),
          s * (X - sx) + (s > 0 ? -0.3 : LW - 0.3),
          Z - 4.6,
          Z - 1.9,
          'z',
        );
      const cy = r.f(0.1, 0.3) * xi;
      if (!lod) {
        mb.use(0xf8f8f4, M.PLAIN);
        for (const i of range(6))
          mb.box(-1.2 + cy, MARK, zb + 3.5 + i * 0.52, 1.2 + cy, MARK, zb + 3.76 + i * 0.52, 'Y');
      }
      arrow(S, -(X - sx - LW / 2), Z - 7.5, Math.PI);
      arrow(S, X - sx - LW / 2, Z - 7.5, 0);
      const zt = zi + 1,
        nt = clamp(Math.floor((Z - 6 - zt) / 5.3), 0, 6),
        T = r.chance(0.6) ? 'taxi' : 'taxi_sedan',
        fill = r.f(0.55, 0.95);
      for (const i of range(nt)) {
        const on = r.chance(fill);
        if (on && lod < 2) prop(mb, i % 3 ? T : 'taxi', X - sx - 1.15, 0, Z - 7.2 - i * 5.3, 0, 1, 3 + i);
      }
      if (lod < 2) {
        prop(mb, 'taxi_stand', X - sx + 0.45, 0.15, Z - 6.5, -HALF);
        if (sx > 2)
          for (const i of range(3))
            prop(mb, FOLK[(i * 5 + (b.seed & 7)) % FOLK.length], X - 0.9, 0.15, Z - 7.5 - i * 1.1, 0);
        prop(mb, 'car_minivan', -(X - sx - 1.2), 0, zi + 5, Math.PI, 1, 5);
      }
      if (sx > 2)
        for (const s of [-1, 1])
          for (const i of range(Math.max(1, Math.floor((b.d - pb - 8) / 7)))) {
            const z = zb + 6 + i * 7;
            if (lod < 2) prop(mb, 'tree_round_s', s * (X - 0.95) * 1, 0.15, z, i, 0.5);
          }
      heart(S, { x0: -xi + ir * 0.35, x1: xi - ir * 0.35, z0: zi + ir * 0.35, z1: Z - 0.4 - ir * 0.35 }, 0.15, P);
      S.fy = 0.15;
      const q = { x0: -X + 0.6, x1: X - 0.6, z0: -Z + 0.4, z1: zb - 0.6 };
      folk(S, q, 9);
      S.some(q, 2, 2.8, 0.9, (x, z) => prop(mb, 'vending_pair', x, 0.15, z), sub(r));
      S.fy = 0;
    } else if (mode === 'taxi') {
      const zl = Z - 7.4,
        e = 3.6;
      S.areas = [];
      S.area(-X, -Z, X, zl, P.pave);
      S.area(-X, zl, X, Z, 'asphalt');
      S.drive(-X + e, 6);
      S.drive(X - e, 6);
      S.claim(-X, zl, X, Z);
      const xb = X - e - 3.6;
      if (xb > 1.5) {
        island(S, rr(-xb, Z - 1.75, xb, Z - 0.2, 0.7, 3));
        if (lod < 2) {
          const R = sub(r);
          plantBed(mb, -xb + 0.5, Z - 1.45, xb - 0.5, Z - 0.5, 0.15, { trees: 0 }, R, lod);
        } else r.uint();
      }
      if (!lod) {
        mb.use(0xdde2e5, M.CONCRETE).box(-X + 0.05, 0, zl - 0.18, X - 0.05, 0.12, zl, 'xXYzZ');
      }
      const n = clamp(Math.floor((b.w - 9) / 5.4), 1, 9),
        fl = r.f(0.6, 0.95),
        T = r.pick(['taxi', 'taxi_sedan']);
      S.claim(-X, zl - 0.3, X, zl);
      for (const i of range(n)) {
        const on = r.chance(fill1(fl, i));
        if (on && lod < 2)
          prop(
            mb,
            i === n - 1 && b.w > 34 ? 'bus_mini' : i % 3 === 1 ? 'taxi' : T,
            X - 4.6 - i * 5.4,
            0,
            zl + 1.15,
            HALF,
            1,
            2 + i,
          );
      }
      arrow(S, -X + e, zl + 3.6, HALF);
      arrow(S, X - e - 1, zl + 4.4, HALF);
      const sw = clamp(b.w * 0.4, 6, 16),
        sx = P.ks * -1 * (X - sw / 2 - 1);
      shelter(S, sx - sw / 2, sx + sw / 2, zl - 2.8, zl - 0.45, 0, { kind: P.sk, hex: P.roof });
      if (lod < 2) prop(mb, 'taxi_stand', sx + sw / 2 + 0.5, 0, zl - 0.8, 0);
      S.claim(sx + sw / 2 + 0.2, zl - 1.2, sx + sw / 2 + 0.8, zl - 0.4);
      heart(S, { x0: -X + 0.8, x1: X - 0.8, z0: -Z + (k ? 1 : 0.8), z1: zl - 0.6 }, 0, P);
    } else {
      S.steps(-X + 0.6, X - 0.6);
      heart(S, { x0: -X + 0.7, x1: X - 0.7, z0: -Z + 0.7, z1: Z - S.sd - 0.8 }, 0, P);
      const w = clamp(Math.floor((b.w - 3) / 0.6), 4, 12) * 0.6 + 0.3,
        R = sub(r),
        z = -Z + 1.35;
      S.put(0, z, w, 1.9, () => bikeShed(mb, -w / 2, w / 2, z - 0.93, 0, { roofed: true, roof: P.acc }, R, lod));
      S.prop('sign_taxi', X - 0.8, Z - S.sd - 0.6, 0, 0.6, 0.5);
      S.prop('street_clock', -X + 0.9, Z - S.sd - 0.7, 0, 0.8, 0.6);
    }
    if (mode !== 'bus') S.border(r.pick(['hedge', 'metal', 'hedge']), 0.9);
    S.build(mode === 'bus' ? { kind: 'asphalt' } : {});
  },
);
const fill1 = (f, i) => (i < 2 ? 0.97 : f);

// ================================================================================================ 8 bicycle parking building
const cycle = make(
  {
    id: 'cycle',
    zh: '自行车停车楼',
    zones: Z5(0.02, 0.04, 0.01, 0.04, 0.05),
    use: 'station_front',
    uz: Z5(0.4, 0.7, 0.3, 0.9, 1),
    uw: [14, 56],
    ud: [14, 40],
    w: [24, 56],
    d: [20, 40],
    floors: [2, 5],
    floorH: 2.9,
    int: [0, 1],
    slope: false,
  },
  (b, r) => {
    const acc = r.pick(POP),
      hex = vary(r, r.pick([0xe3e6e6, 0xf4f1ea, 0xdfe3e2, 0xe9e4da]), 0.03),
      roof = r.pick(ROOFS),
      P = place(b, r, { front: [2.4, 3.6], back: [1.2, 2.4], side: [0.6, 1.3], D: 26, W: 48 }),
      q = P.q,
      drum = P.d > 9 && r.chance(0.3),
      n = clamp(b.floors, 2, 5),
      fh = 2.9,
      H = n * fh,
      s = P.s,
      cw = clamp(P.w * 0.2, 3.4, 5),
      skinK = r.pick(['panel', 'mesh', 'fins', 'green', 'louver', 'wave']),
      topK = r.pick(['roof', 'open', 'sail']);
    if (drum) {
      const R = clamp(Math.min(P.d / 2 - 0.5, P.w / 2 - 0.7, 4.6), 3, 4.6),
        k = clamp(Math.floor((P.w - 5) / (2 * R + 1.4)), 1, 4),
        step = Math.min(2 * R + 2.4, (P.w - 4.6) / k),
        z = q.z1 - R - 0.6,
        x0 = s < 0 ? q.x0 + R + 0.2 : q.x1 - R - 0.2,
        hs = range(k).map((i) => 9.5 + ((i * 7 + b.floors) % 3) * 1.3),
        D = range(k).map((i) => ({ x: x0 - s * i * step, z, R, h: hs[i] })); // ring towers with a robot inside
      const box =
          s < 0
            ? { x0: q.x1 - 3.6, x1: q.x1, z0: q.z1 - 5, z1: q.z1 - 1 }
            : { x0: q.x0, x1: q.x0 + 3.6, z0: q.z1 - 5, z1: q.z1 - 1 },
        vols = [vol(box, 0, 3, { hex: acc, roof, gf: ['f'], mats: M.METAL_PANEL, edge: { kind: 'coping', h: 0.3 } })];
      return {
        ...P,
        hex,
        roof,
        acc,
        vols,
        D,
        drum,
        n,
        fh,
        fac: FAR.CURTAIN,
        boxes: D.slice(0, 2)
          .map((d) => [d.x, d.z, d.R * 1.8, d.R * 1.8, 0, d.h])
          .concat([[mid(box), (box.z0 + box.z1) / 2, 3.6, 4, 0, 3]]),
        far: 0xb5d8f2,
      };
    }
    const core = s < 0 ? { ...q, x1: q.x0 + cw } : { ...q, x0: q.x1 - cw },
      deck = s < 0 ? { ...q, x0: q.x0 + cw } : { ...q, x1: q.x1 - cw },
      vols = [
        vol(core, 0, H + 2.6, {
          hex: acc,
          roof,
          gf: ['f'],
          mats: sides(P, M.METAL_PANEL, M.METAL_PANEL, M.METAL_PANEL),
          edge: { kind: 'coping', h: 0.4 },
          core: true,
        }),
        vol(deck, 0, H, {
          hex,
          roof,
          mats: M.PARKING_DECK,
          bay: 5,
          floorH: fh,
          edge: { kind: 'coping', h: 0.9 },
          deck: true,
        }),
      ];
    vols[0].gh = 3.4;
    return { ...P, hex, roof, acc, vols, n, fh, H, skinK, topK, fac: FAR.INDUSTRIAL };
  },
  (S, P, mb, lod, b) => {
    const { q, acc, n, fh, H } = P,
      r = S.r,
      steel = r.pick([0x7f93a8, 0xf4f4f0, 0x55657e]),
      rows = r.next();
    if (P.drum) {
      for (const d of P.D) {
        S.claim(d.x - d.R - 0.3, d.z - d.R - 0.3, d.x + d.R + 0.3, d.z + d.R + 0.3);
        const seg = lod > 1 ? 8 : lod ? 14 : 28,
          c = r.pick(GLASS),
          pl = r.next();
        const poly = range(seg).map((i) => [
          d.x + Math.cos((i / seg) * TAU) * d.R,
          d.z + Math.sin((i / seg) * TAU) * d.R,
        ]);
        mb.use(c, M.CURTAIN_FINS).prism(poly, lod > 1 ? -b.drop : 0.5, d.h, {
          top: false,
          sideMat: M.CURTAIN_FINS,
          bay: 1,
          floorH: 2.4,
        });
        mb.use(acc, M.METAL_PANEL).prism(
          poly.map(([x, z]) => [d.x + (x - d.x) * 1.05, d.z + (z - d.z) * 1.05]),
          d.h,
          d.h + 0.9,
          { bottom: true },
        );
        if (lod < 2) {
          mb.use(0xdde2e5, M.CONCRETE).cyl(d.x, 0, d.z, d.R + 0.15, 0.5, seg);
          if (!lod)
            for (const y of [3.2, 5.8, 8.4])
              if (y < d.h - 0.6) {
                mb.use(0xf4f4f0, M.PLAIN);
                for (const i of range(seg)) {
                  const a = (i / seg) * TAU,
                    e = ((i + 1) / seg) * TAU,
                    p = (t, k, Y) => [d.x + Math.cos(t) * (d.R + k), Y, d.z - Math.sin(t) * (d.R + k)];
                  mb.quad(p(a, 0.09, y), p(e, 0.09, y), p(e, 0.09, y + 0.2), p(a, 0.09, y + 0.2));
                  mb.quad(p(a, 0, y + 0.2), p(a, 0.09, y + 0.2), p(e, 0.09, y + 0.2), p(e, 0, y + 0.2));
                }
              }
        }
        mb.use(steel, M.METAL_PANEL).box(d.x - 1.1, 0, d.z + d.R * 0.7, d.x + 1.1, 2.7, d.z + d.R + 0.55, 'xXYZ');
        if (!lod) {
          mb.use(0x5b6884, M.PLAIN);
          qz(mb, d.x - 0.6, 0.1, d.x + 0.6, 1.7, d.z + d.R + 0.575);
          mb.use(0xf2c33c, M.PLAIN);
          qz(mb, d.x - 0.6, 1.72, d.x + 0.6, 1.84, d.z + d.R + 0.575);
        }
        mb.sign('s', 16, d.x, d.h - 2.2, d.z + d.R + (lod > 1 ? 0.4 : 0.16), 2, 2);
        if (!lod) {
          mb.use(0xf8f6f0, M.PLAIN).box(
            d.x - 1.08,
            d.h - 3.28,
            d.z + d.R - 0.3,
            d.x + 1.08,
            d.h - 1.12,
            d.z + d.R + 0.12,
            'xXyYZ',
          );
          mb.use(LIT, M.EMISSIVE, 120).cbox(d.x, 2.55, d.z + d.R + 0.62, 1.4, 0.12, 0.12, 'xXyYZ');
        }
        void pl;
      }
      const k = P.vols[0];
      front(S, k, 'f', { h: 3, unit: 6, fill: () => ({ k: 'port', rec: 0.6, head: 0.7 }) });
      S.area(-S.X, -S.Z, S.X, S.Z, 'plaza');
      S.some(
        { x0: -S.X + 0.6, x1: S.X - 0.6, z0: -S.Z + 0.6, z1: S.Z - 1 },
        5,
        2.7,
        2.7,
        (x, z, i) => plazaTree(S, x, z, 'tree_round_s', 0.6),
        sub(r),
      );
      strip1(S, -S.X + 0.6, S.X - 0.6, q.z1 + 0.6, S.Z - 0.3, { bikes: 1, people: 4 });
      S.some(
        { x0: -S.X + 0.6, x1: S.X - 0.6, z0: -S.Z + 0.6, z1: S.Z - 0.6 },
        4,
        3.2,
        1.9,
        (x, z) => prop(mb, 'bicycle_row', x, 0, z),
        sub(r),
      );
      S.border('hedge', 0.8);
      S.steps(-S.X + 0.6, S.X - 0.6);
      S.build();
      return;
    }
    const [core, deck] = P.vols,
      W = deck.x1 - deck.x0,
      D = deck.z1 - deck.z0,
      s = P.s;
    front(S, core, 'f', { h: 3.4, unit: 6, hex: 0xf4f1ea, fill: () => ({ k: 'port', rec: 1, head: 0.8 }) });
    const cf = S.wall(core, 'f'),
      a = Math.min(2.4, cf.L * 0.72);
    cf.board('s', 16, cf.L / 2, core.y1 - a - 0.4, a, a, { hex: 0xf8f6f0 });
    cf.put(cf.L / 2, 3.6, 1.1, core.y1 - a - 4.7, 0.06, (m, l) => {
      if (l < 2)
        m.facade(
          cf.L / 2 - 0.5,
          l ? 0.1 : 0.04,
          cf.L / 2 + 0.5,
          l ? 0.1 : 0.04,
          3.7,
          core.y1 - a - 1.2,
          M.CURTAIN_BLUE,
          1,
          1.4,
          GLASS[1],
        );
    });
    S.wall(core, 'b').life(r, 3);
    const cols = Math.max(1, Math.round(W / 5.2)),
      dz = Math.max(1, Math.round(D / 6)),
      grid = [],
      e = range(6).map(() => sub(r));
    if (!lod) {
      deck.poly = [[0, 0]];
      const slab = mixHex(P.hex, 0xb9c4cc, 0.2),
        of = core.x0 > deck.x0 ? 'x' : 'X'; // open decks: slabs, columns, back row of racks, railing skin
      for (const i of range(n)) {
        const y = (i + 1) * fh;
        mb.use(slab, M.CONCRETE).box(
          deck.x0,
          y - 0.28,
          deck.z0,
          deck.x1,
          y,
          deck.z1,
          `yzZ${of}${i === n - 1 && P.topK !== 'open' ? 'Y' : 'Y'}`,
        );
        mb.use(LIT, M.EMISSIVE, 120);
        for (const k of range(cols))
          for (const z of [deck.z0 + D * 0.3, deck.z1 - 2.6]) {
            const x = lerp(deck.x0, deck.x1, (k + 0.5) / cols);
            mb.box(x - 0.7, y - 0.31, z - 0.06, x + 0.7, y - 0.31, z + 0.06, 'y');
          }
      }
      for (const i of range(cols + 1))
        for (const j of range(dz + 1)) {
          const x = clamp(lerp(deck.x0, deck.x1, i / cols), deck.x0 + 0.35, deck.x1 - 0.35),
            z = clamp(lerp(deck.z0, deck.z1, j / dz), deck.z0 + 0.35, deck.z1 - 0.35);
          grid.push([x, z]);
          mb.use(slab, M.CONCRETE);
          for (const f of range(n)) mb.cbox(x, f * fh, z, 0.36, fh - 0.28, 0.36, 'xXzZ');
        }
      const nr = Math.floor((W - 1.4) / 3.3);
      let cnt = 0;
      for (const f of range(Math.min(n + (P.topK === 'open' ? 1 : 0), 5)))
        for (const [z, yw] of [
          [deck.z1 - 1.35, 0],
          [deck.z0 + 1.35, Math.PI],
          [deck.z1 - 5, Math.PI],
        ])
          for (const i of range(nr)) {
            const x = lerp(deck.x0 + 0.7, deck.x1 - 0.7, (i + 0.5) / nr);
            if (
              (z > deck.z0 + 3.2 || yw) &&
              D > 7 - (z < deck.z1 - 4 ? 0 : 3) &&
              cnt < 34 &&
              e[0].chance(f ? 0.62 : 0.8)
            ) {
              cnt++;
              prop(mb, (i + f) % 2 ? 'bicycle_row' : 'bicycle_row_b', x, f * fh + (f ? 0 : 0.03), z, yw);
            }
          }
      const free =
        s < 0
          ? [
              [deck.x0, deck.z1],
              [deck.x1, deck.z1],
              [deck.x1, deck.z0],
              [deck.x0, deck.z0],
            ]
          : [
              [deck.x0, deck.z0],
              [deck.x0, deck.z1],
              [deck.x1, deck.z1],
              [deck.x1, deck.z0],
            ].map((p) => p);
      const walls =
        s < 0
          ? [
              [deck.x0, deck.z1, deck.x1, deck.z1, 1],
              [deck.x1, deck.z1, deck.x1, deck.z0, 0],
              [deck.x1, deck.z0, deck.x0, deck.z0, 0],
            ]
          : [
              [deck.x0, deck.z1, deck.x1, deck.z1, 1],
              [deck.x0, deck.z0, deck.x0, deck.z1, 0],
              [deck.x1, deck.z0, deck.x0, deck.z0, 0],
            ];
      void free;
      for (const [x0, z0, x1, z1, isF] of walls)
        onWall(mb, x0, z0, x1, z1, (L) => {
          const g0 = isF ? 1 : 0;
          for (const f of range(n + 1)) {
            const y = f * fh;
            if (f < g0) continue;
            if (f === 0 && !isF) {
              mb.use(steel, M.MESH);
              qz(mb, 0.1, 0.1, L - 0.1, fh - 0.4, -0.1);
              mb.box(0.1, 0.1, -0.12, L - 0.1, fh - 0.4, -0.12, 'z');
              continue;
            }
            const k = f === n ? 'panel' : P.skinK;
            if (k === 'panel' || k === 'wave') {
              const m = Math.max(1, Math.round(L / 2.6));
              for (const i of range(m)) {
                const u = (L * i) / m + 0.04,
                  v = (L * (i + 1)) / m - 0.04,
                  h = k === 'wave' ? 1 + 0.45 * Math.sin((i + f * 1.7) * 1.1) : 1.1;
                mb.use(
                  f === n ? P.hex : [acc, mixHex(acc, 0xffffff, 0.45), 0xf4f1ea][(i * 5 + f * 2) % 3],
                  M.METAL_PANEL,
                ).box(u, y - 0.2, -0.02, v, y + h, 0.05, 'xXyYzZ');
              }
            } else if (k === 'mesh') {
              mb.use(steel, M.MESH);
              mb.box(0.05, y - 0.1, 0, L - 0.05, y + fh - 0.45, 0.06, 'zZ');
              mb.use(steel, M.PLAIN).box(0.05, y + 1.05, 0.07, L - 0.05, y + 1.12, 0.13, 'xXyYzZ');
            } else if (k === 'louver') {
              for (const i of range(4))
                mb.use(i % 2 ? 0xf4f1ea : mixHex(acc, 0xffffff, 0.4), M.PLAIN).box(
                  0.05,
                  y + 0.05 + i * 0.34,
                  0,
                  L - 0.05,
                  y + 0.25 + i * 0.34,
                  0.07,
                  'xXyYzZ',
                );
            } else if (k === 'green') {
              mb.use(steel, M.MESH).box(0.05, y - 0.05, 0, L - 0.05, y + 1.2, 0.05, 'zZ');
              const m = Math.round(L / 1.6);
              for (const i of range(m)) {
                const c = e[1].chance(0.75),
                  h = e[1].f(0.8, 2.1),
                  u = (L * (i + 0.5)) / m;
                if (c)
                  mb.use([0x7fbf63, 0x5ba35a, 0x8cc66e][i % 3], M.LEAVES).box(
                    u - L / m / 2 + 0.05,
                    y - 0.35,
                    0.07,
                    u + L / m / 2 - 0.05,
                    y - 0.35 + h,
                    0.19 + (i % 2) * 0.05,
                    'xXyYzZ',
                  );
              }
            }
          }
          if (P.skinK === 'fins') {
            const m = Math.round(L / 0.62);
            for (const i of range(m + 1)) {
              const u = clamp((L * i) / m, 0.06, L - 0.06);
              mb.use(i % 5 ? 0xf4f1ea : acc, M.PLAIN).box(
                u - 0.04,
                fh - 0.35,
                0.02,
                u + 0.04,
                H - 0.28,
                0.24,
                'xXyYzZ',
              );
            }
          }
        });
    }
    // payment gates under the first deck, roof
    if (P.topK === 'sail' && lod < 2) {
      const y = H + 2.7,
        m = Math.max(1, Math.round(W / 9));
      for (const i of range(m)) {
        const x0 = lerp(deck.x0 + 0.6, deck.x1 - 0.6, i / m) + 0.2,
          x1 = lerp(deck.x0 + 0.6, deck.x1 - 0.6, (i + 1) / m) - 0.2;
        mb.use(i % 2 ? mixHex(acc, 0xffffff, 0.4) : 0xf8f6f0, M.METAL_PANEL);
        barrelRoof(
          mb,
          x0,
          deck.z0 + 0.8,
          x1,
          deck.z1 - 0.8,
          y,
          { rise: 0.9, axis: 'z', hex: i % 2 ? mixHex(acc, 0xffffff, 0.4) : 0xf4f1ea, wall: 0xf4f1ea, over: 0 },
          lod,
        );
        if (!lod)
          for (const x of [x0 + 0.15, x1 - 0.15])
            for (const z of [deck.z0 + 1, deck.z1 - 1]) mb.use(steel, M.PLAIN).cbox(x, H, z, 0.12, 2.7, 0.12, 'xXzZ');
      }
    } else if (P.topK === 'roof') S.roof(deck, { density: 0.35, solar: true, house: false });
    else r.uint();
    if (!lod)
      for (const i of range(Math.max(2, Math.round(W / 4)))) {
        const x = lerp(deck.x0 + 1.4, deck.x1 - 1.4, i / Math.max(1, Math.round(W / 4) - 1));
        mb.use(i % 2 ? acc : 0xf4f4f0, M.PLAIN).cbox(x, 0, deck.z1 + 0.35, 0.3, 1.1, 0.5, 'xXYzZ');
        S.claim(x - 0.2, deck.z1, x + 0.2, deck.z1 + 0.7);
      }
    else
      for (const i of range(Math.max(2, Math.round(W / 4)))) {
        const x = lerp(deck.x0 + 1.4, deck.x1 - 1.4, i / Math.max(1, Math.round(W / 4) - 1));
        S.claim(x - 0.2, deck.z1, x + 0.2, deck.z1 + 0.7);
      }
    yard(S, q, { van: false });
    S.steps(-S.X + 0.5, S.X - 0.5);
    strip1(S, q.x0 + 0.4, q.x1 - 0.4, q.z1 + 0.85, S.Z - 0.1, { bikes: 0.9, people: 4, plants: 0.5 });
    S.foot = S.foot.filter((f) => f !== deck);
    S.build({ kind: 'concrete' });
  },
);

// ================================================================================================ 9 redevelopment tower with a public deck
const tower = make(
  {
    id: 'tower',
    zh: '站前再开发塔楼',
    zones: Z5(0.05, 0.03, 0.06, 0.005, 0.02),
    use: 'station_front',
    uz: Z5(0.8, 0.5, 1.6, 0.05, 0.3),
    uw: [30, 60],
    ud: [26, 45],
    w: [30, 90],
    d: [28, 60],
    floors: [14, 38],
    floorH: 3.7,
    int: [0.4, 1],
  },
  (b, r) => {
    const kind = r.pick(['office', 'office', 'home', 'home', 'hotel']),
      hex = vary(r, r.pick(kind === 'office' ? GLASS : [...WHITE, ...STONE]), 0.03),
      roof = r.pick(ROOFS),
      P = place(b, r, { front: [0.7, 1.3], back: [2.4, 5], side: [0.9, 2] }),
      q = P.q,
      dk = clamp(P.d * 0.17, 5, 9),
      f0 = 5.6,
      fp = 4.8,
      np = r.i(2, 4),
      Hp = f0 + (np - 1) * fp,
      nt = Math.max(9, b.floors - np),
      ft = kind === 'office' ? 3.9 : 3.15,
      H = Hp + nt * ft,
      shape = r.pick(['box', 'round', 'chamfer', 'split', 'split', 'step']),
      s = P.s,
      acc = r.pick(POP),
      k = r.f(0.35, 0.65),
      phex = vary(r, r.pick([...WHITE, ...STONE]), 0.03);
    const pod = cut(q, 0, 0, 0, dk),
      pw = pod.x1 - pod.x0,
      pd = pod.z1 - pod.z0,
      tw = Math.min(pw - 5, kind === 'office' ? 44 : 38),
      td = Math.min(pd - 4, kind === 'home' ? 24 : 32),
      free = pw - tw,
      x0 = pod.x0 + 2.5 + (free - 5) * (s < 0 ? 0 : 1),
      T = { x0, x1: x0 + tw, z0: pod.z0 + 1.8, z1: pod.z0 + 1.8 + td },
      mat =
        kind === 'office'
          ? r.pick([M.CURTAIN_BLUE, M.CURTAIN_GRID, M.CURTAIN_FINS, M.CURTAIN_BLUE])
          : kind === 'home'
            ? r.pick([M.BALCONY_GLASS, M.BALCONY_RAIL])
            : M.WIN_HOTEL,
      bay = kind === 'office' ? 3 : 6,
      t = (o, y1, h) =>
        vol(o, Hp, y1, {
          hex: h ?? hex,
          roof,
          mats: M.PLASTER,
          mat,
          bay,
          floorH: ft,
          edge: { kind: kind === 'office' ? 'louver' : 'coping', h: kind === 'office' ? 3 : 1.4 },
          tower: true,
        });
    const g = vol(pod, 0, f0, { hex: phex, gf: P.open, mats: M.PLASTER }),
      p1 = vol(pod, f0, f0 + fp, {
        hex: phex,
        gf: ['f'],
        mats: sides(P, M.CURTAIN_GRID, M.PLASTER, M.WIN_SMALL),
        bay: 3,
        floorH: fp,
      }),
      p2 =
        np > 2
          ? vol(pod, f0 + fp, Hp, {
              hex: phex,
              roof,
              mats: sides(
                P,
                r.pick([M.CURTAIN_GRID, M.STORE_GLASS, M.CURTAIN_WARM, M.CURTAIN_FINS]),
                M.PLASTER,
                M.WIN_SMALL,
              ),
              bay: 3,
              floorH: fp,
              edge: { kind: 'rail', rail: 'glass', h: 1.3 },
            })
          : null;
    if (!p2) Object.assign(p1, { roof, edge: { kind: 'rail', rail: 'glass', h: 1.3 } });
    const vols = [g, p1, ...(p2 ? [p2] : [])],
      hz = p2 ? Hp : f0 + fp,
      m = lerp(T.x0, T.x1, k);
    if (shape === 'round' || shape === 'chamfer')
      vols.push({
        ...t(T, H),
        poly:
          shape === 'round'
            ? roundedCorner(T, Math.min(tw, td) * 0.3, ['fr', 'fl', 'br', 'bl'], 5)
            : chamferedCorner(T, Math.min(tw, td) * 0.22, ['fr', 'fl', 'br', 'bl']),
      });
    else if (shape === 'split') {
      const h2 = H - Math.max(2, Math.round(nt * 0.16)) * ft;
      vols.push(
        t({ ...T, x1: m }, s < 0 ? H : h2),
        t(
          { ...T, x0: m, z0: T.z0 + 1.2, z1: T.z1 - 1.4 },
          s < 0 ? h2 : H,
          mixHex(hex, kind === 'office' ? 0x7fb2e0 : phex, 0.5),
        ),
      );
    } else if (shape === 'step') {
      const h2 = Hp + Math.round(nt * 0.62) * ft;
      vols.push(t(T, h2), { ...t({ ...cut(T, 3, 3, 0, 3) }, H), y0: h2 });
    } else vols.push(t(T, H));
    for (const v of vols)
      if (v.tower && !v.poly) v.mats = kind === 'home' ? { f: mat, b: mat, l: M.WIN_PUNCHED, r: M.WIN_PUNCHED } : mat;
    void hz;
    return {
      ...P,
      hex,
      roof,
      vols,
      acc,
      kind,
      shape,
      dk,
      f0,
      fp,
      np,
      Hp,
      H,
      ft,
      T,
      pod,
      phex,
      fac: kind === 'office' ? FAR.CURTAIN : kind === 'home' ? FAR.BALCONY : FAR.PUNCHED,
    };
  },
  (S, P, mb, lod) => {
    const { q, f0, fp, Hp, H, pod, dk, acc, s } = P,
      r = S.r,
      g = P.vols[0],
      p1 = P.vols[1],
      p2 = P.vols[2].tower ? null : P.vols[2],
      TT = P.vols.filter((v) => v.tower),
      wv = r.pick(['ribs', 'grid', 'panels', 'fins']),
      sc = r.chance(0.6),
      trade = ['food', 'food', 'shop', 'dept', 'konbini'],
      xs = r.f(0.2, 0.5),
      white = 0xf4f1ea,
      e = range(8).map(() => sub(r));
    S.street(g, (_, k) =>
      front(S, g, k, {
        h: f0 - 0.5,
        unit: 6.4,
        mat: M.STONE,
        front: 0.9,
        fill: (o) => ({ k: 'shop', trade: o.pick(trade) }),
        fix:
          k === 'f'
            ? [
                { k: 'port', at: 0.5, w: 7.5 },
                { k: 'pass', at: s < 0 ? 0.86 : 0.14, w: 5, deep: 10 },
              ]
            : [
                { k: 'port', at: 0.45, w: 5 },
                { k: 'ramp', at: 0.95, w: 6.4 },
              ],
      }),
    );
    if (lod < 2)
      S.street(g, (w) =>
        w.run((m, l) => {
          m.use(P.phex, M.STONE);
          qz(m, 0, f0 - 0.5, w.L, f0, 0);
          void l;
        }),
      );
    front(S, p1, 'f', {
      h: fp,
      y: f0,
      unit: 6,
      mat: M.STONE,
      gap: 0,
      front: 0.6,
      fill: (o) => ({ k: 'shop', trade: o.pick(trade) }),
      fix: [{ k: 'port', at: 0.5, w: 8, rec: 1.2 }],
    });
    // the deck: x0..x1 on columns, stairs and an escalator lead down at one end
    const run = 31 * 0.29 + 0.35,
      a = s < 0 ? q.x0 + 0.1 : q.x0 + run,
      c = s < 0 ? q.x1 - run : q.x1 - 0.1,
      z0 = pod.z1,
      z1 = q.z1,
      y = f0;
    if (lod < 2) mb.use(mixHex(P.phex, 0xffffff, 0.4), M.METAL_PANEL).box(a, y - 0.52, z0, c, y, z1, 'xXyZ');
    if (lod > 1) mb.use(white, M.PLAIN).box(a, y - 0.6, z0, c, y + 0.6, z1, 'xXYyZ');
    else mb.use(0xe2d8c8, M.PAVING, 2).box(a, y, z0, c, y, z1, 'Y');
    const n = Math.max(2, Math.round((c - a) / 8));
    if (lod < 2)
      for (const i of range(n + 1)) {
        const x = lerp(a + 0.8, c - 0.8, i / n);
        mb.use(white, M.PLAIN).cyl(x, 0, z1 - 1, 0.32, y - 0.52, lod ? 6 : 14, { cap: false });
        S.claim(x - 0.4, z1 - 1.4, x + 0.4, z1 - 0.6);
        if (!lod && i < n) {
          mb.use(LIT, M.EMISSIVE, 140);
          for (const z of [z0 + 1.4, z1 - 1]) {
            const X = lerp(a + 0.8, c - 0.8, (i + 0.5) / n);
            mb.box(X - 1.2, y - 0.55, z - 0.08, X + 1.2, y - 0.55, z + 0.08, 'y');
          }
        }
      }
    else
      for (const i of range(n + 1)) {
        const x = lerp(a + 0.8, c - 0.8, i / n);
        S.claim(x - 0.4, z1 - 1.4, x + 0.4, z1 - 0.6);
      }
    const xe = s < 0 ? c : a,
      sw = 2.6,
      zs = z1 - 0.35 - sw / 2,
      zl = zs - sw / 2 - 1.15,
      dir = s < 0 ? 1 : -1,
      xf = xe + dir * 31 * 0.29;
    S.claim(Math.min(xe, xf) - 0.1, zl - 0.8, Math.max(xe, xf) + 0.1, z1 - 0.2);
    at(mb, xf, 0, zs, dir * HALF, () =>
      straightStair(mb, 0, 0, 0, y, { w: sw, n: 31, hex: 0xd9dcdd, railHex: STEEL }, lod),
    );
    if (lod < 2) {
      const p = (u, h, z) => [lerp(xf, xe, u), h, z],
        Z = [zl - 0.62, zl + 0.62],
        face = (q4, flip) => (flip ? mb.quad(q4[3], q4[2], q4[1], q4[0]) : mb.quad(...q4)),
        f = dir > 0;
      mb.use(0xb9c4cc, M.METAL_PANEL);
      const sideP = (z) => [p(0.02, 0, z), p(1, y - 0.9, z), p(1, y + 0.1, z), p(0.02, 0.25, z)];
      face(sideP(Z[1]), f);
      face(sideP(Z[0]), !f);
      mb.use(0x7f8c9e, M.CORRUGATED);
      face([p(0.02, 0.25, Z[1]), p(1, y + 0.1, Z[1]), p(1, y + 0.1, Z[0]), p(0.02, 0.25, Z[0])], f);
      mb.use(0xb9c4cc, M.METAL_PANEL);
      face([p(0.02, 0, Z[0]), p(1, y - 0.9, Z[0]), p(1, y - 0.9, Z[1]), p(0.02, 0, Z[1])], f);
      if (!lod)
        for (const z of Z) {
          mb.use(0xb9d9ea, M.GLASS);
          const gq = [p(0.02, 0.27, z), p(1, y + 0.12, z), p(1, y + 1, z), p(0.02, 1.15, z)];
          face(gq, false);
          face(gq, true);
          beam(mb.use(0x55657e, M.PLAIN), p(0.02, 1.18, z), p(1, y + 1.03, z), 0.09, 0.06);
        }
    }
    if (lod < 2) {
      const gz = [zs + sw / 2, zl - 0.62],
        R1 =
          s < 0
            ? [
                [a + 0.12, z0 + 0.1],
                [a + 0.12, z1 - 0.12],
                [c - 0.12, z1 - 0.12],
                [c - 0.12, gz[0]],
              ]
            : [
                [a + 0.12, gz[0]],
                [a + 0.12, z1 - 0.12],
                [c - 0.12, z1 - 0.12],
                [c - 0.12, z0 + 0.1],
              ];
      railing(mb, R1, y, { kind: 'glass', h: 1.2 }, lod);
      const x = s < 0 ? c - 0.12 : a + 0.12;
      if (gz[1] - z0 > 0.6)
        railing(
          mb,
          s < 0
            ? [
                [x, gz[1]],
                [x, z0 + 0.1],
              ]
            : [
                [x, z0 + 0.1],
                [x, gz[1]],
              ],
          y,
          { kind: 'glass', h: 1.2 },
          lod,
        );
    }
    if (lod < 2) {
      const D = dk,
        m = Math.max(1, Math.round((c - a) / 7));
      for (const i of range(m)) {
        const x = lerp(a + 1, c - 1, (i + 0.5) / m),
          k = i % 3,
          w = 3.4;
        if (k === 0)
          plantBed(
            mb,
            x - w / 2,
            z1 - 1.7,
            x + w / 2,
            z1 - 0.6,
            y,
            { trees: 1, h: [2.6, 3.8], kind: i % 2 ? 'sakura' : 'round' },
            e[i % 6],
            lod,
          );
        else if (k === 1) {
          prop(mb, 'bench', x, y, z1 - 1.2, Math.PI);
          prop(mb, FOLK[(i * 3) % FOLK.length], x + 1.4, y, z1 - 1.5, i);
        } else {
          prop(mb, FOLK[(i * 5 + 2) % FOLK.length], x, y, z1 - 2 - (D > 6 ? 0.6 : 0), i * 2);
          prop(mb, FOLK[(i * 7 + 1) % FOLK.length], x + 0.8, y, z1 - 2.2, i * 2 + 3);
        }
      }
    }
    S.street(p2 || p1, (w, k) => {
      if (!p2 && k === 'f') return;
      const v = p2 || p1,
        L = w.L,
        h = v.y1 - v.y0;
      if (k === 'f') {
        if (sc && h > 5) w.screen(L * xs, v.y0 + 0.7, Math.min(10, L * 0.32), Math.min(5.6, h - 1.4));
        const W = Math.min(8, L * 0.3);
        w.board('h', 6, L * (xs + 0.42), v.y1 - W / 4 - 0.9, W, W / 4, { hex: 0xf8f6f0 });
        w.board('s', 31, L * 0.94 - 1, v.y0 + 0.6, 2.2, 2.2);
      }
      skin(w, wv, v.y0 + 0.05, v.y1, fp, mixHex(P.phex, 0xffffff, 0.4), acc, r, 3);
    });
    S.wall(g, 'b').life(r, 6, { roller: 2, doors: 2 });
    S.wall(p1, 'b').life(r, 3);
    for (const k of ['l', 'r']) if (!P.open.includes(k)) S.wall(g, k).life(r, 3, { doors: 1 }); // podium garden in front of the tower
    const tz = Math.max(...TT.map((t) => t.z1)) + 1,
      gz = pod.z1 - 1;
    if (gz - tz > 2.5) {
      const m = Math.max(1, Math.round((pod.x1 - pod.x0) / 12));
      for (const i of range(m)) {
        const R = sub(r);
        roofGarden(
          mb,
          lerp(pod.x0 + 1, pod.x1 - 1, i / m) + 0.4,
          tz,
          lerp(pod.x0 + 1, pod.x1 - 1, (i + 1) / m) - 0.4,
          gz,
          Hp,
          R,
          lod,
        );
      }
    }
    for (const v of TT) {
      const B = v.poly ? null : [S.wall(v, 'f'), S.wall(v, 'b')],
        c2 = mixHex(P.hex, 0xffffff, 0.45);
      if (B)
        for (const w of B) {
          if (P.kind === 'home')
            w.ribs(Math.max(1, Math.round(w.L / 12)), v.y0 + 0.1, v.y1 - 0.1, c2, { w: 0.9, d: 0.5 });
          else if (P.kind === 'hotel') w.ribs(2, v.y0 + 0.1, v.y1 - 0.1, c2, { w: 1.2, d: 0.3 });
          else w.ribs(Math.max(1, Math.round(w.L / 9)), v.y0 + 0.1, v.y1 - 0.1, c2, { w: 0.35, d: 0.4, mat: M.PLAIN });
          if (P.kind === 'hotel' && w.side === 'f') w.board('h', 76, w.L / 2, v.y1 - 2.6, Math.min(8, w.L * 0.5), 1.9);
        }
      else if (lod < 2)
        for (const k of range(4)) {
          const Y = lerp(v.y0, v.y1, (k + 1) / 4.6);
          mb.use(c2, M.METAL_PANEL);
          sweep(
            mb,
            outline(v.poly),
            [
              [0, 0.7],
              [0.22, 0.7],
              [0.22, 0],
              [0, 0],
            ],
            { closed: true, y: Y },
          );
        }
      const box = v.poly
        ? cut(v, (v.x1 - v.x0) * 0.16, (v.x1 - v.x0) * 0.16, (v.z1 - v.z0) * 0.16, (v.z1 - v.z0) * 0.16)
        : v;
      if (P.shape !== 'step' || v.y1 > H - 1)
        S.roof({ ...v, ...box }, { big: true, helipad: v.y1 > 70 && P.kind !== 'home', density: 0.7 });
      else r.uint();
    }
    yard(S, q);
    S.steps(-S.X + 0.5, S.X - 0.5);
    S.area(q.x0, z0, q.x1, z1, 'plaza');
    const f = { x0: q.x0 + 0.6, x1: q.x1 - 0.6, z0: z0 + 2.4, z1: Math.min(S.Z - S.sd - 0.4, z1 + 0.6) };
    folk(S, f, 9);
    S.some(f, 2, 3.2, 1.9, (x, z) => prop(mb, 'bicycle_row', x, 0, z), e[6]);
    S.some(f, 4, 2.1, 0.8, (x, z) => prop(mb, 'planter_box', x, 0, z), e[7]);
    S.build();
  },
);

// ================================================================================================ 10 tourist information pavilion
const info = make(
  {
    id: 'info',
    zh: '观光案内所',
    zones: Z5(0.03, 0.03, 0.03, 0.04, 0.03),
    use: 'station_front',
    uz: Z5(0.45, 0.5, 0.45, 0.7, 0.6),
    uw: [14, 46],
    ud: [14, 40],
    w: [24, 46],
    d: [20, 42],
    floors: [1, 1],
    floorH: 5,
    int: [0.1, 1],
    slope: false,
  },
  (b, r) => {
    const kind = r.pick(['fold', 'round', 'leaf', 'glass', 'farm']),
      hex = vary(r, r.pick(kind === 'farm' ? [0xf2ece0, 0xe9dcc4] : [0xf4f1ea, 0xe9d9c3, 0xe3e8ec]), 0.03),
      roof = r.pick(
        kind === 'farm'
          ? [0x5f6f88, 0x6e8a78, 0x7a6a78]
          : kind === 'leaf'
            ? [0xb98a5e, 0xc79a6c, 0x9dbfa2]
            : [0xf4f1ea, 0xb98a5e, 0xe8604c, 0x4f9fd8],
      ),
      P = place(b, r, { front: [4, 6], back: [2, 5], side: [1.6, 3], W: 26, D: clamp(b.d * 0.36, 8, 13) }),
      q0 = P.q,
      W = Math.min(P.w, 6 + b.w * 0.34),
      q = { ...q0, x0: P.s < 0 ? q0.x0 + 0.4 : q0.x1 - W - 0.4, x1: P.s < 0 ? q0.x0 + W + 0.4 : q0.x1 - 0.4 },
      D = q.z1 - q.z0,
      acc = r.pick(POP),
      h = kind === 'farm' ? 3.2 : 3.6;
    const vols = [];
    if (kind !== 'round')
      vols.push(
        vol(q, 0, h, {
          hex,
          roof,
          gf: ['f', P.s < 0 ? 'r' : 'l'],
          mats: kind === 'farm' ? M.WOOD_LATTICE : M.WOOD,
          bay: 1.6,
          floorH: h,
          bare: kind === 'fold' || undefined,
          ...(kind === 'farm'
            ? { top: { k: 'gable', rise: D * 0.36, axis: 'x', over: 0.7, hex: roof } }
            : kind === 'leaf'
              ? { top: { k: 'barrel', rise: 1.5, axis: 'x', over: 0.6, hex: roof, mat: M.ROOF_METAL } }
              : kind === 'glass'
                ? { top: { k: 'gable', rise: D * 0.42, axis: 'z', over: 0.3, hex: 0xbfe0ee, mat: M.GLASS_ROOF } }
                : {}),
        }),
      );
    return {
      ...P,
      q,
      hex,
      roof,
      acc,
      kind,
      h,
      vols,
      open: ['f', P.s < 0 ? 'r' : 'l'],
      fac: FAR.PLAIN,
      boxes: [[mid(q), (q.z0 + q.z1) / 2, W * 0.95, D * 0.9, 0, h + 1]],
    };
  },
  (S, P, mb, lod, b) => {
    const { q, h, kind, acc, roof } = P,
      r = S.r,
      W = q.x1 - q.x0,
      D = q.z1 - q.z0,
      cx = mid(q),
      cz = (q.z0 + q.z1) / 2,
      v = P.vols[0],
      wood = 0xb98a5e,
      e = range(6).map(() => sub(r)),
      nf = r.i(3, 5);
    if (v)
      S.street(v, (_, s) =>
        front(S, v, s, {
          h,
          unit: 3.4,
          hex: P.hex,
          mat: M.PLASTER,
          frame: kind === 'farm' || kind === 'leaf' ? 0x8f6a4a : STEEL,
          head: 0.7,
          gap: 0.6,
          fill: () => ({ k: 'vit' }),
          fix: s === 'f' ? [{ k: 'port', at: 0.5, w: 3.2, rec: 0.8 }] : [],
        }),
      );
    else {
      const R = Math.min(W, D) / 2 - 0.2,
        n = lod > 1 ? 8 : lod ? 12 : 24,
        ring = (k) => range(n).map((i) => [cx + Math.cos((i / n) * TAU) * k, cz + Math.sin((i / n) * TAU) * k]);
      S.claim(cx - R - 0.9, cz - R - 0.9, cx + R + 0.9, cz + R + 0.9);
      mb.use(P.hex, M.STORE_GLASS).prism(ring(R), lod > 1 ? -b.drop : 0.1, h, {
        top: false,
        sideMat: lod > 1 ? M.CURTAIN_GRID : M.CURTAIN_WARM,
        bay: 1.3,
        floorH: h,
      });
      if (lod < 2) mb.use(0xe2ded6, M.STONE).cyl(cx, 0, cz, R + 0.5, 0.1, n);
      mb.use(roof, M.METAL_PANEL).prism(ring(R + 1), h, h + 0.35, { bottom: true, topMat: M.ROOF_FLAT, topHex: roof });
      if (lod < 2) {
        mb.use(0x8cc66e, M.GRASS).poly(ring(R * 0.92), h + 0.47);
        mb.use(0xdde2e5, M.CONCRETE).prism(ring(R * 0.92), h + 0.35, h + 0.47, { top: false });
      }
      if (!lod) {
        for (const i of range(8)) {
          const a = ((i + 0.5) / 8) * TAU;
          mb.use(0xf4f4f0, M.PLAIN).cyl(cx + Math.cos(a) * (R + 0.72), 0, cz + Math.sin(a) * (R + 0.72), 0.07, h, 8, {
            cap: false,
          });
        }
        at(mb, cx, 0, cz + R - 0.02, 0, () => {
          mb.use(STEEL, M.PLAIN).box(-1.1, 0.1, 0, 1.1, 2.6, 0.05, 'xXYZ');
          for (const s of [0, 1]) sash(mb, s - 1, 0.14, s, 2.5, 0.12, { t: 0.08, hex: 0x55657e, glass: 'display' });
        });
      }
    }
    if (kind === 'fold') {
      const n = clamp(Math.round(W / 2.6), 2, 7),
        O = 1,
        x0 = q.x0 - O,
        x1 = q.x1 + O,
        z0 = q.z0 - O * 0.7,
        z1 = q.z1 + O * 1.4,
        p = range(2 * n + 1).map((i) => [lerp(x0, x1, i / (2 * n)), h + 0.12 + (i % 2 ? 1.3 : 0.05)]);
      mb.use(roof, M.METAL_PANEL);
      for (const i of range(2 * n)) {
        const [a, ya] = p[i],
          [c, yc] = p[i + 1];
        mb.quad([a, ya + 0.14, z1], [c, yc + 0.14, z1], [c, yc + 0.14, z0], [a, ya + 0.14, z0]);
        if (lod < 2) {
          mb.quad([a, ya, z0], [c, yc, z0], [c, yc, z1], [a, ya, z1]);
          mb.quad([a, ya, z1], [c, yc, z1], [c, yc + 0.14, z1], [a, ya + 0.14, z1]);
          mb.quad([c, yc, z0], [a, ya, z0], [a, ya + 0.14, z0], [c, yc + 0.14, z0]);
        }
      }
      if (lod < 2) {
        mb.use(roof, M.METAL_PANEL);
        mb.box(x0, h + 0.17, z0, x0, h + 0.31, z1, 'x').box(x1, h + 0.17, z0, x1, h + 0.31, z1, 'X');
      }
      if (!lod)
        for (const x of [q.x0 - 0.5, q.x1 + 0.5]) {
          beam(mb.use(wood, M.WOOD), [x, 0, z1 - 0.7], [x, h + 0.35, z1 - 1.3], 0.16, 0.16);
          S.claim(x - 0.2, z1 - 1.5, x + 0.2, z1 - 0.5);
        }
    }
    if (kind === 'leaf' && lod < 2) {
      for (const s of [-1, 1]) {
        const x = cx + s * (W / 2 + 0.35);
        if (!lod) mb.use(wood, M.WOOD).cbox(x, 0, q.z1 + 0.35, 0.2, h - 0.05, 0.2, 'xXzZ');
        S.claim(x - 0.2, q.z1 + 0.1, x + 0.2, q.z1 + 0.6);
      }
    }
    if (v && kind === 'farm' && !lod) {
      lantern(mb, cx + 2.2, 2.7, q.z1 + 0.5, 0.3, {});
      noren(mb, cx - 1.2, cx + 1.2, 2.45, q.z1 + 0.05, { hex: acc });
    }
    if (v) S.wall(v, 'b').life(r, 3);
    else r.uint();
    const zg = Math.max(-S.Z + 1.6, q.z0 - 1.2);
    S.area(-S.X, zg, S.X, S.Z, 'plaza');
    S.area(-S.X, -S.Z, S.X, zg, 'grass');
    S.some(
      { x0: -S.X + 0.9, x1: S.X - 0.9, z0: -S.Z + 0.9, z1: zg - 0.2 },
      Math.round((b.w * (zg + S.Z)) / 45),
      2.4,
      2.4,
      (x, z, i) => {
        if (lod < 2)
          prop(
            mb,
            i % 3 === 2 ? 'bush_a' : TREES[(b.seed + (i % 2) * 2) % 5],
            x,
            0.05,
            z,
            i,
            i % 3 === 2 ? 1.2 : 0.42 + (i % 4) * 0.04,
          );
      },
      e[4],
    );
    const A = { x0: -S.X + 0.6, x1: S.X - 0.6, z0: -S.Z + 0.6, z1: S.Z - S.sd - 0.6 };
    S.steps(-S.X + 0.6, S.X - 0.6);
    const ox = P.s < 0 ? q.x1 + 3.2 : q.x0 - 3.2,
      far = P.s < 0 ? S.X - 0.8 : -S.X + 0.8,
      G = { x0: Math.min(ox, far), x1: Math.max(ox, far), z0: zg + 0.3, z1: S.Z - S.sd - 1.4 }; // info mast, map boards, flags, rental bicycles, garden
    S.put(P.s < 0 ? q.x1 + 1.4 : q.x0 - 1.4, q.z1 + 1.6, 1, 1, (x, z) => {
      if (lod < 2) mb.use(acc, M.METAL_PANEL).cbox(x, 0, z, 0.9, 5.2, 0.3);
      const o = lod ? 0.1 : 0.03;
      if (lod < 2)
        for (const s of [0, 1])
          at(mb, x, 0, z, s * Math.PI, () => {
            mb.sign('s', 31, 0, 4.6, 0.15 + o, 0.8, 0.8);
            if (!lod) {
              mb.use(0xf8f6f0, M.PLAIN);
              disc(mb, 0, 3.2, 0.18, 0.36, 16);
              mb.use(acc, M.PLAIN);
              disc(mb, 0, 3.42, 0.21, 0.07, 8);
              qz(mb, -0.06, 2.95, 0.06, 3.3, 0.21);
              mb.sign('h', 29, 0, 2.3, 0.18, 0.84, 0.21);
            }
          });
    });
    if (G.x1 - G.x0 > 4) heart(S, G, 0, { lawn: true, feat: b.seed % 3, fx: 0.5, stone: 0xe6d8c2, acc });
    else r.uint();
    S.some(A, 2, 1.9, 0.6, (x, z) => prop(mb, 'map_board', x, 0, z), e[0]);
    for (const i of range(nf)) {
      const x = lerp(q.x0, q.x1, (i + 0.5) / nf),
        z = S.Z - S.sd - 0.55;
      S.put(x, z, 0.8, 0.5, () => {
        if (lod) return;
        mb.use(0xe9ecee, M.PLAIN).cyl(x, 0, z, 0.04, 5.4, 6);
        const c = POP[(i * 3 + b.seed) % POP.length];
        const y = 4.1;
        for (const [k, m] of [
          [c, 0],
          [0xf8f6f0, 1],
        ]) {
          mb.use(k, M.PLAIN);
          const a = [x + 0.04 + m * 0.75, y, z + m * 0.12],
            d = [x + 0.79 + m * 0.7, y - 0.05, z + 0.12 - m * 0.2],
            u = [0, 1.05, 0],
            f = [a, d, [d[0], d[1] + 1.05, d[2]], [a[0], a[1] + 1.05, a[2]]];
          void u;
          mb.quad(...f);
          mb.quad(f[3], f[2], f[1], f[0]);
        }
      });
    }
    S.some(A, 1, 3.3, 1.95, (x, z) => prop(mb, 'bicycle_row_b', x, 0, z), e[1]);
    S.some(
      { ...A, z0: q.z1 + 1 },
      1,
      4,
      2.2,
      (x, z) => cafeTables(mb, x - 1.9, z - 1, x + 1.9, z + 1, 0, {}, e[2], lod),
      e[3],
    );
    folk(S, A, 7);
    S.border('hedge', 0.9);
    S.build();
  },
);

// ================================================================================================ 11 market hall in the arches of the old railway viaduct
const BRICK = [0xb9695a, 0xc8705a, 0xc07a62, 0xb5715c];
/** One bay of the viaduct x0..x1 in the wall frame: arch or frame opening with a shop set back in it. */
function bayOf(mb, x0, x1, H, o, r, lod) {
  const arch = o.kind === 'brick',
    pw = arch ? 1.2 : 0.9,
    a = x0 + pw / 2,
    c = x1 - pw / 2,
    w = c - a,
    hs = arch ? 3.3 : H - 1.4,
    ry = arch ? Math.min(w / 2, H - 1.35 - hs) : 0,
    m = lod ? 6 : 14,
    rec = 0.55,
    X = (a + c) / 2,
    P = range(m + 1).map((i) => {
      const t = Math.PI * (1 - i / m);
      return [X + Math.cos(t) * (w / 2), hs + Math.sin(t) * ry];
    }),
    k = r.next(),
    R = sub(r),
    sl = slot(r, r.pick(['food', 'food', 'market', 'shop'])),
    hot = r.chance(0.7),
    ac = r.pick(POP),
    kind = r.pick(['restaurant', 'restaurant', 'open', 'cafe', 'glass', 'old']);
  if (lod > 1) return;
  if (lod) {
    mb.use(o.hex, o.mat);
    qz(mb, x0, 0, x1, H, 0);
    mb.facade(a, 0.1, c, 0.1, 0, hs, M.SHOPFRONT, 4, hs, 0xeee4d2);
    if (arch) {
      mb.use(0xe9d9b0, M.EMISSIVE, 40);
      const b = mb.nv;
      mb.v(X, hs, 0.1, 0, 0, 1, X, hs);
      for (const p of P) mb.v(p[0], p[1], 0.1, 0, 0, 1, p[0], p[1]);
      for (const i of range(m)) mb.i3(b, b + 2 + i, b + 1 + i);
    }
    return;
  }
  mb.use(o.hex, o.mat);
  qz(mb, x0, 0, a, H, 0);
  qz(mb, c, 0, x1, H, 0);
  if (arch)
    for (const i of range(m)) {
      const p = P[i],
        q = P[i + 1];
      mb.quad([p[0], p[1], 0], [q[0], q[1], 0], [q[0], H, 0], [p[0], H, 0]);
      mb.quad([p[0], p[1], 0], [p[0], p[1], -rec], [q[0], q[1], -rec], [q[0], q[1], 0]);
    }
  else {
    qz(mb, a, hs, c, H, 0);
    mb.box(a, hs, -rec, c, hs, 0, 'y');
    for (const [u, s] of [
      [a, 1],
      [c, -1],
    ]) {
      const t = [
        [u, hs - 0.8, -0.05],
        [u + s * 0.8, hs, -0.05],
        [u, hs, -0.05],
      ];
      s > 0 ? mb.tri(...t) : mb.tri(t[1], t[0], t[2]);
    }
  }
  hollow(mb, a, 0, -rec, c, hs, 0, 'xX');
  if (arch) {
    mb.use(o.trim, M.STONE);
    for (const i of range(m)) {
      const e = (p, d) => {
          const dx = p[0] - X,
            dy = p[1] - hs,
            l = Math.hypot(dx, dy) || 1;
          return [p[0] + (dx / l) * d, p[1] + (dy / l) * d];
        },
        p = P[i],
        q = P[i + 1],
        u = e(p, 0.42),
        v = e(q, 0.42);
      mb.quad([p[0], p[1], 0.06], [q[0], q[1], 0.06], [v[0], v[1], 0.06], [u[0], u[1], 0.06]);
      mb.quad([u[0], u[1], 0.06], [v[0], v[1], 0.06], [v[0], v[1], 0], [u[0], u[1], 0]);
    }
    mb.box(X - 0.28, hs + ry - 0.1, 0, X + 0.28, hs + ry + 0.62, 0.14, 'xXyYZ');
  }
  shopFront(
    mb,
    a,
    c,
    0,
    -rec,
    arch ? hs : hs,
    {
      kind,
      group: 'food',
      slot: sl,
      front: 0.8,
      accent: ac,
      awning: k < 0.3 && kind !== 'restaurant' ? 'slope' : false,
    },
    R,
    lod,
  );
  if (arch) {
    mb.use(hot ? 0xf6dfa8 : 0xa9d3e8, hot ? M.EMISSIVE : M.GLASS, hot ? 60 : 0);
    const b = mb.nv;
    mb.v(X, hs, -rec, 0, 0, 1, X, hs);
    for (const p of P) mb.v(p[0], p[1], -rec, 0, 0, 1, p[0], p[1]);
    for (const i of range(m)) mb.i3(b, b + 2 + i, b + 1 + i);
    mb.use(0x55657e, M.PLAIN);
    for (const i of [2, 4, 7, 10, 12])
      beam(mb, [X, hs + 0.05, -rec + 0.05], [P[i][0], P[i][1], -rec + 0.05], 0.06, 0.06, false);
    mb.box(a, hs - 0.05, -rec, c, hs + 0.08, -rec + 0.15, 'yYZ');
  }
  if (o.lamp) {
    mb.use(0x55657e, M.PLAIN).box(x0 - 0.04, 3.3, 0, x0 + 0.04, 3.38, 0.42, 'xXyYZ');
    lantern(mb, x0, 3, 0.42, 0.24, {});
  }
}
const arches = make(
  {
    id: 'arches',
    zh: '高架下市场',
    zones: Z5(0.03, 0.04, 0.015, 0.02, 0.03),
    use: 'station_front',
    uz: Z5(0.7, 0.9, 0.4, 0.35, 0.6),
    uw: [20, 60],
    ud: [14, 45],
    w: [24, 90],
    d: [20, 46],
    floors: [1, 2],
    floorH: 6.6,
    int: [0, 0.95],
    slope: false,
  },
  (b, r) => {
    const kind = r.pick(['brick', 'brick', 'frame']),
      hex = vary(r, kind === 'brick' ? r.pick(BRICK) : r.pick([0xcbd3da, 0xd5d8d4, 0xc9cfc8]), 0.04),
      P = place(b, r, { front: [2.6, 3.8], back: [2.9, 3.6], D: 13.5, side: [0.32, 0.4] }),
      H = r.f(6.3, 7.4),
      topK = r.pick(['garden', 'garden', 'carriage', 'track']),
      bay = r.f(6.8, 8.6),
      sh = Math.max(0, P.back - 6),
      q = { ...P.q, z0: P.q.z0 - sh, z1: P.q.z1 - sh },
      acc = r.pick([0xe8604c, 0x3f9a78, 0x4f86c6, 0xf2b33c]); // a deep lot leaves a forecourt in front, not a yard behind
    return {
      ...P,
      q,
      gap: P.gap + sh,
      back: P.back - sh,
      hex,
      roof: topK === 'garden' ? 0x9dc78a : 0xc3ccd2,
      vols: [
        vol(q, 0, H, {
          hex,
          roof: 0xd3cfc4,
          mats: {
            f: M.WIN_ARCH,
            b: M.WIN_ARCH,
            l: kind === 'brick' ? M.BRICK : M.CONCRETE,
            r: kind === 'brick' ? M.BRICK : M.CONCRETE,
          },
          custom: true,
          bay,
          floorH: H,
          edge: false,
        }),
      ],
      kind,
      H,
      topK,
      bay,
      acc,
      trim: kind === 'brick' ? 0xe9dcc8 : 0xe3e6e6,
      fac: FAR.INDUSTRIAL,
    };
  },
  (S, P, mb, lod, b) => {
    const { q, H, hex, trim, acc } = P,
      v = P.vols[0],
      r = S.r,
      mat = P.kind === 'brick' ? M.BRICK : M.CONCRETE,
      L = q.x1 - q.x0,
      n = Math.max(2, Math.round(L / P.bay)),
      lamp = r.chance(0.7),
      g = P.gap,
      gy = r.f(0.25, 0.75),
      e = range(8).map(() => sub(r)),
      hb = slot(r, 'market'),
      zc = (q.z0 + q.z1) / 2;
    const rf = sub(r),
      stair = P.back > 2.6 && L > 16 && 0.29 * Math.ceil(H / 0.175) < L - 5;
    if (lod < 2) {
      onSide(mb, v, 'f', () => {
        for (const i of range(n))
          bayOf(
            mb,
            (L * i) / n,
            (L * (i + 1)) / n,
            H,
            { kind: P.kind, hex, mat, trim, lamp: lamp && i > 0 },
            sub(rf),
            lod,
          );
      });
      for (const s of ['l', 'r', 'b'])
        onSide(mb, v, s, (l) => {
          mb.use(hex, mat);
          qz(mb, 0, 0, l, H, 0);
          if (lod) return;
          const m = s === 'b' ? n : 1;
          for (const i of range(m)) {
            const X = (l * (i + 0.5)) / m,
              w = Math.min(l / m - 1.6, 5.6),
              k = (i * 3 + b.seed) % 4,
              p = range(11).map((j) => {
                const t = (j / 10) * Math.PI;
                return [X + (Math.cos(t) * w) / 2, 3.2 + Math.sin(t) * 1.7];
              });
            mb.use(mixHex(hex, k ? 0xf4f1ea : 0x5b6884, k ? 0.35 : 0.5), k ? M.PLASTER : M.CORRUGATED);
            const z = 0.03,
              c = mb.nv;
            for (const [x, y] of [[X - w / 2, 0], [X + w / 2, 0], ...p.slice(1, 10)]) mb.v(x, y, z, 0, 0, 1, x, y);
            for (const j of range(9)) mb.i3(c, c + 1 + j, c + 2 + j);
            if (s === 'b' && k && !(stair && l - X < 2.2 + 0.29 * Math.ceil(H / 0.175))) {
              door(mb, X, 0.02, 0.05, 1, 2.1, { kind: 'metal' }, lod);
              if (k === 2 && !stair) ductRiser(mb, X + w / 2 - 0.6, 0.06, 0.6, H - 0.3, {}, lod);
            }
          }
        });
    }
    S.claim(q.x0, q.z1, q.x1, q.z1 + 0.95);
    if (lod < 2) {
      const o = outline(v);
      mb.use(trim, M.STONE);
      sweep(
        mb,
        o,
        [
          [0, H - 0.05],
          [0.28, H - 0.05],
          [0.28, H - 0.3],
          [0.12, H - 0.5],
          [0, H - 0.5],
        ],
        { closed: true },
      );
      if (P.kind === 'brick') {
        mb.use(hex, M.BRICK);
        parapet(mb, v, H, { kind: 'plain', h: 1.05, t: 0.3, hex, mat: M.BRICK, surface: false }, lod);
      } else {
        mb.use(trim, M.CONCRETE).box(0, 0, 0, 0, 0, 0, '');
        railing(
          mb,
          [
            [q.x0 + 0.1, q.z0 + 0.1],
            [q.x0 + 0.1, q.z1 - 0.1],
            [q.x1 - 0.1, q.z1 - 0.1],
            [q.x1 - 0.1, q.z0 + 0.1],
            [q.x0 + 0.1, q.z0 + 0.1],
          ],
          H,
          { kind: 'bars', h: 1.1, hex: 0x55657e },
          lod,
        );
      }
    }
    // on top: the old line is a garden walk, sometimes with a retired carriage
    const y = H,
      x0 = q.x0 + 0.7,
      x1 = q.x1 - 0.7,
      z0 = q.z0 + 0.7,
      z1 = q.z1 - 0.7,
      D = z1 - z0;
    if (lod < 2) {
      const rail = (z) => {
        if (lod) return;
        mb.use(0xb9b4a6, M.GRAVEL).box(x0, y, z - 1.5, x1, y + 0.12, z + 1.5, 'xXzZY');
        mb.use(0x8c7a68, M.PLAIN);
        const m = Math.round((x1 - x0) / 1.1);
        for (const i of range(m)) mb.cbox(lerp(x0 + 0.4, x1 - 0.4, i / (m - 1)), y + 0.12, z, 0.24, 0.08, 2.2, 'xXzZY');
        mb.use(0x9aa5ae, M.PLAIN);
        for (const s of [-0.53, 0.53]) mb.box(x0, y + 0.2, z + s - 0.04, x1, y + 0.33, z + s + 0.04, 'xXYzZ');
      };
      const zr = P.topK === 'garden' ? z0 + 2 : zc;
      if (D > 6.5) rail(zr);
      if (P.topK !== 'track' || D < 6.5) {
        const m = Math.max(1, Math.round((x1 - x0) / 9));
        for (const i of range(m)) {
          const a = lerp(x0, x1, i / m) + 0.5,
            c = lerp(x0, x1, (i + 1) / m) - 0.5;
          if (i % 3 === 2 && !lod) {
            mb.use(0xc79a6c, M.WOOD).box(a, y, z1 - 2.2, c, y + 0.14, z1, 'xXzZY');
            prop(mb, 'bench', (a + c) / 2, y + 0.14, z1 - 1.5, Math.PI);
            prop(mb, FOLK[(i * 5) % FOLK.length], a + 1, y + 0.14, z1 - 1, 0);
          } else {
            plantBed(
              mb,
              a,
              z1 - 2,
              c,
              z1 - 0.3,
              y,
              { trees: P.topK === 'garden' ? 2 : 1, kind: i % 2 ? 'sakura' : 'round', h: [2.6, 4] },
              e[i % 4],
              lod,
            );
            if (P.topK === 'garden' && i % 2 === 0) prop(mb, 'tree_sakura', (a + c) / 2, y + 0.1, z1 - 1.2, i, 0.5);
          }
        }
      }
      if (P.topK === 'carriage' && D > 6.5 && x1 - x0 > 17) {
        const cl = 14.5,
          cx = lerp(x0 + cl / 2 + 1, x1 - cl / 2 - 1, gy),
          Y = y + 0.33;
        at(mb, cx, Y, zr, 0, () => {
          mb.use(acc, M.METAL_PANEL).box(-cl / 2, 0.75, -1.35, cl / 2, 1.65, 1.35, lod ? 'xXzZ' : 'xXyzZ');
          mb.use(0xf6ecd2, M.PLASTER).box(-cl / 2, 1.65, -1.35, cl / 2, 3, 1.35, 'xXzZ');
          barrelRoof(
            mb,
            -cl / 2,
            -1.35,
            cl / 2,
            1.35,
            3,
            { rise: 0.5, axis: 'x', hex: 0xb9c2c6, wall: 0xf6ecd2, over: 0.05 },
            lod,
          );
          if (lod) return;
          for (const s of [0, 1])
            at(mb, 0, 0, 0, s * Math.PI, () => {
              for (const i of range(9)) {
                const x = -cl / 2 + 1.7 + i * 1.4;
                mb.use(0xfff0cc, M.EMISSIVE, 60);
                qz(mb, x - 0.45, 1.8, x + 0.45, 2.7, 1.38);
                mb.use(0x7d6e60, M.PLAIN).box(x - 0.5, 1.72, 1.35, x + 0.5, 1.79, 1.42, 'xXyYZ');
              }
            });
          mb.use(0x55657e, M.PLAIN);
          for (const x of [-4.6, 4.6]) {
            mb.cbox(x, 0.28, 0, 2.6, 0.4, 1.9, 'xXyYzZ');
            for (const w of [-0.85, 0.85])
              for (const s of [-1, 1])
                at(mb, x + w, 0.38, s * 0.62, s > 0 ? 0 : Math.PI, () => {
                  mb.use(0x6b7889, M.PLAIN);
                  disc(mb, 0, 0, 0.42, 0.38, 12);
                  mb.use(0x55657e, M.PLAIN);
                });
          }
        });
      }
      if (P.topK === 'track' && !lod && D > 6.5) {
        const m = Math.max(1, Math.round((x1 - x0) / 16));
        for (const i of range(m + 1)) {
          const x = lerp(x0 + 0.8, x1 - 0.8, i / m);
          mb.use(0x7f93a8, M.PLAIN);
          for (const z of [z0 + 0.3, z1 - 0.3]) mb.cbox(x, y, z, 0.24, 5.6, 0.24, 'xXzZY');
          mb.box(x - 0.1, y + 5, z0 + 0.42, x + 0.1, y + 5.25, z1 - 0.42, 'xXyY');
        }
        S.roof({ ...v, z1: zr - 1.9, y1: y }, { density: 0.2, house: false, solar: true });
      } else r.uint();
    } else r.uint();
    if (stair) {
      const top = 0.29 * Math.ceil(H / 0.175);
      {
        at(mb, q.x0 + 1.2 + top, 0, q.z0 - 1.05, HALF, () =>
          straightStair(mb, 0, 0, 0, H, { w: 1.7, hex: 0xd5dadc }, lod),
        );
        if (lod < 2) mb.use(0xd5dadc, M.CONCRETE).box(q.x0 + 0.02, H - 0.3, q.z0 - 1.9, q.x0 + 1.2, H, q.z0, 'xzyY');
        S.claim(q.x0, q.z0 - 2, q.x0 + 1.4 + top, q.z0);
      }
    }
    S.steps(-S.X + 0.4, S.X - 0.4);
    S.area(-S.X, -S.Z, S.X, q.z0, 'concrete');
    S.area(-S.X, q.z1, S.X, S.Z, P.kind === 'brick' ? 'setts' : 'plaza');
    const F = { x0: q.x0 + 0.5, x1: q.x1 - 0.5, z0: q.z1 + 1, z1: S.Z - S.sd - 0.3 };
    if (F.z1 - F.z0 > 9)
      heart(S, { ...F, z0: F.z0 + 2.5 }, 0, {
        trees: F.z1 - F.z0 > 14 ? 1 : 0,
        feat: b.seed % 3,
        fx: gy,
        stone: trim,
        acc,
      });
    else r.uint();
    S.some(
      F,
      Math.round(L / 9),
      2.9,
      1.9,
      (x, z, i) =>
        i % 3 === 2
          ? prop(mb, 'crates', x, 0, z)
          : cafeTables(mb, x - 1.4, z - 0.9, x + 1.4, z + 0.9, 0, { umbrella: i % 2 === 0 }, e[4 + (i % 4)], lod),
      sub(r),
    );
    strip1(S, F.x0, F.x1, F.z0, F.z1, { bikes: 0.6, people: 8 });
    void hb;
    if (lod < 2) {
      const w = Math.min(7, L * 0.3),
        X = lerp(q.x0 + w / 2 + 1, q.x1 - w / 2 - 1, gy);
      at(mb, X, H + 1.15, q.z1 - 0.15, 0, () => {
        mb.use(0x55657e, M.PLAIN);
        if (!lod) for (const s of [-1, 1]) mb.cbox(s * w * 0.4, -1.05, -0.1, 0.12, 1.3, 0.12, 'xXzZ');
        mb.use(0xf8f6f0, M.PLAIN).box(-w / 2, 0.15, -0.15, w / 2, 0.3 + w / 4, 0.05, 'xXyYzZ');
        mb.sign('h', [11, 27, 57, 47][b.seed % 4], 0, 0.22 + w / 8, lod ? 0.15 : 0.08, w * 0.92, w * 0.23);
      });
    }
    S.build();
  },
);

// ================================================================================================ 12 market hall
/** Half ellipse of glass with spokes above a wall top, wall frame. */
function fan(mb, x, y, rx, ry, z, lod, hex = 0x9fd0ee, frame = 0xf4f1ea) {
  if (lod > 1) return;
  const n = lod ? 6 : 12,
    p = range(n + 1).map((i) => [x + Math.cos((i / n) * Math.PI) * rx, y + Math.sin((i / n) * Math.PI) * ry]),
    Z = z + (lod ? 0.1 : 0.03);
  mb.use(hex, M.EMISSIVE, 45);
  const b = mb.nv;
  mb.v(x, y, Z, 0, 0, 1, x, y);
  for (const q of p) mb.v(q[0], q[1], Z, 0, 0, 1, q[0], q[1]);
  for (const i of range(n)) mb.i3(b, b + 1 + i, b + 2 + i);
  if (lod) return;
  mb.use(frame, M.PLAIN);
  const nv = Math.max(3, Math.round(rx / 0.95)),
    t = clamp(rx * 0.022, 0.09, 0.2);
  for (const i of range(nv * 2 - 1)) {
    const u = ((i + 1) / nv - 1) * 0.999;
    mb.box(x + u * rx - t / 2, y, Z, x + u * rx + t / 2, y + ry * Math.sqrt(1 - u * u) - 0.04, Z + 0.07, 'xXZ');
  }
  for (const k of [0.36, 0.7]) {
    const u = Math.sqrt(1 - k * k) * rx - 0.1;
    mb.box(x - u, y + ry * k - t / 2, Z, x + u, y + ry * k + t / 2, Z + 0.1, 'xXyYZ');
  }
  for (const i of range(n)) beam(mb, [...p[i], Z + 0.05], [...p[i + 1], Z + 0.05], t * 2, 0.24, false);
  mb.box(x - rx, y - 0.08, z, x + rx, y + 0.06, Z + 0.12, 'xXyYZ');
}
const MZ = { OLDTOWN: 1, MIXED: 1, COMMERCIAL: 1, RES_MID: 1, VERTICAL: 0.8, POOR: 0.6, WATERFRONT: 1, HERITAGE: 0.8 };
const hall = make(
  {
    id: 'hall',
    zh: '市场大厅',
    use: 'market',
    uz: { ...MZ, POOR: 0.3, HERITAGE: 0.6 },
    w: [20, 80],
    d: [18, 60],
    floors: [1, 2],
    floorH: 5.5,
    int: [0, 1],
  },
  (b, r) => {
    const kind = r.pick(
        b.w > 32 ? ['vault', 'gable', 'multi', 'multi', 'saw', 'timber'] : ['vault', 'gable', 'timber', 'vault'],
      ),
      P = place(b, r, { front: [3, Math.max(3.2, Math.min(7, b.d * 0.16))], back: [2, 5], side: [0.55, 1.6], W: 74 }),
      q = P.q,
      wallK = r.pick(['brick', 'white', 'steel', 'tile']),
      hex = vary(
        r,
        r.pick(
          { brick: [...BRICK, 0xd98b66], white: WHITE, steel: [0x9fc4b4, 0xa9c4d8, 0xc9d6c2], tile: STONE }[wallK],
        ),
        0.04,
      ),
      roof = r.pick([0xa9c4d8, 0x9dbfa2, 0xc3ccd2, 0x7f9fb8, 0xb5614c, 0x6e8a78]),
      acc = r.pick(POP),
      f0 = 4.1,
      H = r.f(5.6, 6.8),
      wide = P.w,
      glass = r.chance(0.5),
      mat = { brick: M.BRICK, white: M.PLASTER, steel: M.CORRUGATED, tile: M.TILE_SMALL }[wallK];
    const n = kind === 'multi' ? clamp(Math.round(wide / r.f(9, 13)), 2, 6) : 1,
      z0 = q.z0,
      off = kind === 'vault' || kind === 'gable' ? Math.min(6, Math.max(0, (wide - 26) / 2)) : 0,
      m = cut(q, off, off),
      mats = sides(P, mat, mat, mat),
      bodies = [],
      base = { hex, roof, gf: P.open, mats, bay: 4, floorH: H }; // aisles beside a high nave when the hall is wide
    if (off > 1)
      for (const s of [-1, 1])
        bodies.push(
          vol({ ...q, z1: q.z1 - 1.2, ...(s < 0 ? { x1: m.x0 } : { x0: m.x1 }) }, 0, 4.4, {
            ...base,
            gf: ['f'],
            edge: { kind: 'coping', h: 0.6 },
            aisle: true,
          }),
        );
    for (const i of range(n)) {
      const u = { ...m, x0: lerp(m.x0, m.x1, i / n), x1: lerp(m.x0, m.x1, (i + 1) / n) },
        w = u.x1 - u.x0,
        top =
          kind === 'vault' || kind === 'multi'
            ? {
                k: 'barrel',
                rise: Math.min(w * 0.3, 6.5),
                axis: 'z',
                hex: glass ? 0xbfe0ee : roof,
                mat: glass ? M.GLASS_ROOF : M.ROOF_METAL,
                over: n > 1 ? 0 : 0.4,
                ribs: glass ? 0 : 5,
              }
            : kind === 'saw'
              ? { k: 'saw', rise: 2.4, axis: 'z', hex: roof, n: Math.max(2, Math.round((q.z1 - z0) / 8)) }
              : {
                  k: 'gable',
                  rise: Math.min(w * (kind === 'timber' ? 0.2 : 0.24), 6.5),
                  axis: 'z',
                  hex: roof,
                  over: 0.45,
                  mat: M.ROOF_METAL,
                };
      bodies.push(
        vol(u, 0, H, {
          ...base,
          gf: n > 1 ? ['f', ...(i === n - 1 && P.R ? ['r'] : []), ...(i === 0 && P.L ? ['l'] : [])] : P.open,
          top,
          nave: true,
        }),
      );
    }
    const N = bodies.filter((v) => v.nave),
      vols = [...bodies];
    if (kind === 'gable') {
      const v = N[0],
        rs = v.top.rise,
        lw = Math.min(4, (v.x1 - v.x0) * 0.24),
        cx = mid(v);
      vols.push(
        vol({ x0: cx - lw / 2, x1: cx + lw / 2, z0: v.z0 + 1.5, z1: v.z1 - 1.5 }, H + rs * 0.6, H + rs + 1.3, {
          hex: 0xf4f1ea,
          roof,
          mats: { f: M.PLASTER, b: M.PLASTER, l: M.WIN_LOFT, r: M.WIN_LOFT },
          bay: 2,
          floorH: 2,
          top: { k: 'gable', rise: 0.9, axis: 'z', hex: roof, over: 0.3, mat: M.ROOF_METAL },
        }),
      );
    }
    return { ...P, hex, roof, vols, N, f0, H, kind, acc, mat, wallK, glass, fac: FAR.INDUSTRIAL };
  },
  (S, P, mb, lod, b) => {
    const { q, f0, H, acc, N, kind } = P,
      r = S.r,
      trim = P.wallK === 'brick' ? 0xf0e4d0 : mixHex(P.hex, 0xffffff, 0.45),
      e = range(6).map(() => sub(r)),
      hb = r.pick([11, 27, 125, 19]),
      clock = r.chance(0.5),
      us = r.f(4.2, 5.4),
      fr = r.pick([0x3f8a7a, 0x8f6a4a, STEEL, 0xf4f4f0]),
      aw = r.pick(['slope', 'barrel', false]);
    P.vols
      .filter((v) => v.gf)
      .forEach((v, i) =>
        S.street(v, (w, s) => {
          if (!v.gf.includes(s)) return;
          const W = w.L;
          front(S, v, s, {
            h: v.aisle ? 3.6 : f0,
            unit: us,
            hex: P.hex,
            mat: P.mat,
            frame: fr,
            front: 1,
            awning: aw,
            head: 0.8,
            fill: (o) => ({ k: 'stall', trade: o.pick(['market', 'market', 'food']) }),
            fix:
              v.nave && s === 'f'
                ? [{ k: 'pass', at: 0.5, w: Math.min(6.4, W * 0.5), deep: Math.min(16, v.z1 - v.z0 - 3) }]
                : [],
          });
          void i;
        }),
      );
    const mk = P.vols.filter((v) => v.gf);
    if (lod < 2)
      for (const v of mk)
        for (const s of v.gf)
          S.wall(v, s).run((m) => {
            m.use(P.hex, P.mat);
            const w = S.wall(v, s);
            qz(m, 0, v.aisle ? 3.6 : f0, w.L, v.y1, 0);
          });
    else void 0;
    N.forEach((v, i) => {
      const w = S.wall(v, 'f'),
        L = w.L;
      w.used = [[0, L, 0, f0]];
      const sw = Math.min(L * 0.55, 6);
      if (i === N.length >> 1)
        w.board('h', hb, L / 2, f0 + 0.25, sw, Math.min(1.25, v.y1 - f0 - 0.45), { hex: 0xf8f6f0 });
      w.ribs(Math.max(1, Math.round(L / 6)), f0 + 0.05, v.y1 - 0.05, trim, { w: 0.45, d: 0.2, mat: P.mat });
      const rs = v.top.rise;
      w.run((m, l) => {
        if (v.top.k === 'barrel') fan(m, L / 2, v.y1 + 0.35, L * 0.38, rs * 0.68, 0, l, 0x9fd0ee, trim);
        else if (v.top.k === 'gable' && l < 2) {
          const k = clock && L > 9;
          if (k) dial(m, L / 2, v.y1 + rs * 0.42, 0, Math.min(1.1, rs * 0.26), l);
          else fan(m, L / 2, v.y1 + 0.25, L * 0.22, rs * 0.45, 0, l, 0x9fd0ee, trim);
        }
      });
    });
    for (const v of mk)
      for (const s of ['l', 'r', 'b'])
        if (!v.gf.includes(s) && lod < 2) {
          const w = S.wall(v, s),
            L = w.L,
            n = Math.max(1, Math.round(L / 6));
          if ((s === 'l' && v !== mk[0] && v.nave && N[0] !== v) || (s === 'r' && v.nave && N[N.length - 1] !== v))
            continue;
          if (s === 'b') {
            w.put(L / 2, 0, Math.min(4.4, L * 0.6), 3.7, 0.2, (m, l) =>
              rollerDoor(
                m,
                L / 2 - Math.min(1.9, L * 0.26),
                L / 2 + Math.min(1.9, L * 0.26),
                0,
                0,
                3.3,
                { open: 0.2 },
                l,
              ),
            );
            w.life(r, 3);
          }
          const hy = v.y1 - 1.7;
          for (const i of range(n))
            w.put((L * (i + 0.5)) / n, hy, 3.3, 1.2, 0.14, (m, l) =>
              m.facade(
                (L * (i + 0.5)) / n - 1.6,
                l ? 0.1 : 0.04,
                (L * (i + 0.5)) / n + 1.6,
                l ? 0.1 : 0.04,
                hy + 0.05,
                hy + 1.15,
                M.WIN_INDUSTRIAL,
                1.6,
                1.1,
                0xe3e8ec,
              ),
            );
          if (s !== 'b') w.life(r, 4, { doors: 1 });
        } else r.uint();
    for (const v of mk) if (v.aisle) S.roof(v, { density: 0.4, house: false });
    if (!P.glass && !lod && kind !== 'saw')
      for (const v of N) {
        const n = Math.max(1, Math.round((v.z1 - v.z0) / 9));
        for (const i of range(kind === 'gable' ? 0 : n)) {
          const z = lerp(v.z0, v.z1, (i + 0.5) / n),
            y = v.y1 + v.top.rise - 0.15;
          mb.use(0xc9d2d8, M.METAL_PANEL).cyl(mid(v), y, z, 0.32, 0.75, 10, { cap: false });
          mb.cyl(mid(v), y + 0.75, z, 0.6, 0.35, 10, { r1: 0.08, capBottom: true });
        }
      }
    yard(S, q);
    S.area(-S.X, q.z1, S.X, S.Z, 'setts');
    S.steps(-S.X + 0.5, S.X - 0.5);
    const F = { x0: q.x0 + 0.4, x1: q.x1 - 0.4, z0: q.z1 + 1.1, z1: S.Z - S.sd - 0.25 },
      D = F.z1 - F.z0;
    if (D > 2.4) {
      S.some(
        F,
        1 + Math.round(b.w / 34),
        3.9,
        2,
        (x, z, i) => prop(mb, i % 2 ? 'van_delivery' : 'truck_kei', x, 0, z, HALF),
        e[0],
      );
      S.some(F, Math.round(b.w / 16), 2.6, 2, (x, z) => tent(S, x, z, 2.5, 1.9, 0, 'slope', e[1], lod), e[2]);
    }
    S.some(F, Math.round(b.w / 12), 1.6, 0.7, (x, z, i) => prop(mb, i % 2 ? 'crates' : 'crates_b', x, 0, z), e[3]);
    strip1(S, F.x0, F.x1, F.z0, F.z1, { bikes: 0.7, people: 9 });
    S.build();
  },
);

/** Market tent on four poles with a table of goods; the customers stand at +z. */
function tent(S, x, z, w, d, yaw, kind, r, lod, { full = true, c } = {}) {
  const { mb } = S,
    C = c ?? r.pick([0xe8604c, 0xf2b33c, 0x5fb89a, 0x4f9fd8, 0xf8f4ea, 0xe0789a, 0xef8a4a]),
    g = r.pick(['fruit', 'fruit', 'flowers', 'boxes', 'drinks', 'books']),
    R = sub(r),
    id = r.pick(['person_oldlady', 'person_chef', 'person_worker', 'person_housewife', 'person_clerk']);
  if (lod > 1) {
    mb.use(C, M.PLAIN).cbox(x, 2, z, w, 0.5, d, 'Y');
    return;
  }
  at(mb, x, 0, z, yaw, () => {
    const X = w / 2,
      Z = d / 2,
      two = (...p) => {
        mb.quad(...p);
        if (!lod) mb.quad(p[3], p[2], p[1], p[0]);
      };
    mb.use(C, M.PLAIN);
    if (kind === 'slope') {
      two([-X, 2.15, Z], [X, 2.15, Z], [X, 2.7, -Z], [-X, 2.7, -Z]);
      if (!lod) {
        mb.use(mixHex(C, 0xffffff, 0.6), M.PLAIN);
        two([-X, 1.95, Z], [X, 1.95, Z], [X, 2.15, Z], [-X, 2.15, Z]);
      }
    } else {
      const t = [0, 3.05, 0],
        p = [
          [-X, 2.2, Z],
          [X, 2.2, Z],
          [X, 2.2, -Z],
          [-X, 2.2, -Z],
        ];
      for (const i of range(4)) {
        const a = p[i],
          b = p[(i + 1) % 4];
        mb.use(kind === 'mix' && i % 2 ? 0xf8f4ea : C, M.PLAIN);
        mb.tri(a, b, t);
        if (!lod) mb.tri(b, a, t);
      }
      if (!lod) {
        mb.use(mixHex(C, 0xffffff, 0.55), M.PLAIN);
        for (const i of range(4)) {
          const a = p[i],
            b = p[(i + 1) % 4];
          two([a[0], 2, a[2]], [b[0], 2, b[2]], b, a);
        }
      }
    }
    if (lod) return;
    mb.use(0xb9c4cc, M.PLAIN);
    for (const i of [-1, 1])
      for (const j of [-1, 1])
        mb.cyl(i * (X - 0.06), 0, j * (Z - 0.06), 0.03, kind === 'slope' ? (j > 0 ? 2.15 : 2.65) : 2.2, 3, {
          cap: false,
        });
    if (full) goods(mb, -X + 0.15, X - 0.15, 0, Z - 0.95, { kind: g }, R, 0);
    else {
      mb.use([0xe8d8b8, 0xf4f4f0, 0xcfe0f2][((x * 3) & 1) + 1] ?? 0xf4f4f0, M.PLAIN).box(
        -X + 0.15,
        0,
        Z - 0.85,
        X - 0.15,
        0.72,
        Z - 0.25,
        'xXYzZ',
      );
      for (const i of range(3))
        mb.use(POP[(i * 3 + Math.round(Math.abs(x + z))) % POP.length], M.PLAIN).box(
          -X + 0.25 + (i * (w - 0.5)) / 3,
          0.72,
          Z - 0.75,
          -X + 0.15 + ((i + 1) * (w - 0.5)) / 3,
          0.86,
          Z - 0.35,
          'xXYZ',
        );
    }
    prop(mb, id, 0.2, 0, -Z + 0.45, 0);
  });
}

// ================================================================================================ 13 covered lanes: rows of small shops under raised glass roofs
const lanes = make(
  {
    id: 'lanes',
    zh: '棚顶菜市街',
    use: 'market',
    uz: { ...MZ, OLDTOWN: 1.4, VERTICAL: 1.1, POOR: 1.2, HERITAGE: 1.3, WATERFRONT: 0.5 },
    w: [20, 80],
    d: [18, 60],
    floors: [2, 3],
    floorH: 3.2,
    int: [0, 0.95],
  },
  (b, r) => {
    const P = place(b, r, { front: [1.5, 2.2], back: [1.4, 3], side: [0.3, 0.45] }),
      q = P.q,
      n = clamp(Math.round((P.w - 4) / r.f(15, 19)), 1, 4),
      lw = r.f(3.7, 4.4),
      bw = (P.w - n * lw) / (n + 1),
      old = b.int < 0.4 || r.chance(0.3),
      pal = old ? [0xe9dcc4, 0xd9c8a8, 0xcfd6d2, 0xe2c9a6, 0xb9a48a, 0xd3ae82] : [...PASTEL, ...WHITE, ...WARM],
      roof = r.pick([0x5f6f88, 0x6e8a78, 0xb5614c, 0x9fb4c4]),
      D = P.d,
      vols = [],
      L = [],
      glass = r.pick([0xbfe0ee, 0xe6ecd2, 0xf0e2c4]),
      acc = r.pick(POP),
      hl = r.f(4.5, 5);
    for (const i of range(n + 1)) {
      const x0 = q.x0 + i * (bw + lw),
        m = Math.max(1, Math.round(D / r.f(7.5, 10.5))),
        c = range(m).map(() => r.f(0.8, 1.2)),
        t = c.reduce((a, d) => a + d, 0);
      let z = q.z1;
      for (const j of range(m)) {
        const dd = (D * c[j]) / t,
          H = 3.3 + 2.8 * (r.chance(0.22) ? 2 : 1) + ((i * 2 + j * 3) % 4) * 0.14,
          g = r.chance(0.8) && j % 2 === (i & 1),
          hex = vary(r, r.pick(pal), 0.05),
          win = r.pick([M.WIN_DOUBLE, M.WIN_PUNCHED, M.WIN_SMALL, M.WOOD_LATTICE]),
          rs = r.f(1.1, 1.7),
          rf = r.pick([roof, 0x7a6a78, 0x8c5f4e, 0x5f6f88]);
        vols.push(
          vol({ x0, x1: x0 + bw, z0: z - dd, z1: z }, 0, H, {
            hex,
            roof: r.pick(ROOFS),
            win,
            i,
            j,
            n: H > 7.5 ? 2 : 1,
            mats: M.PLASTER,
            ...(g && bw < 14
              ? { top: { k: 'gable', rise: rs, axis: 'z', hex: rf, over: 0, mat: M.ROOF_TILE } }
              : { edge: { kind: r.pick(['coping', 'plain']), h: 0.7 } }),
          }),
        );
        z -= dd;
      }
      if (i < n) L.push({ x0: x0 + bw, x1: x0 + bw + lw });
    }
    const mass2 = range(n + 1).map((i) => {
      const k = vols.filter((v) => v.i === i),
        H = k.reduce((a, v) => a + v.y1, 0) / k.length;
      return vol({ x0: k[0].x0, x1: k[0].x1, z0: q.z0, z1: q.z1 }, 0, H, {
        hex: k[0].hex,
        roof: k[0].roof,
        mats: { f: M.WIN_DOUBLE, b: M.WIN_SMALL, l: i ? M.PLASTER : M.WIN_SMALL, r: i < n ? M.PLASTER : M.WIN_SMALL },
        edge: false,
      });
    });
    return {
      ...P,
      hex: vols[0].hex,
      roof,
      vols,
      L,
      lw,
      glass,
      acc,
      hl,
      mass2,
      old,
      boxes: L3({ vols: mass2 }),
      fac: FAR.HOUSE,
    };
  },
  (S, P, mb, lod, b) => {
    const { q, L, hl, glass, acc } = P,
      r = S.r,
      e = range(8).map(() => sub(r)),
      sg = [11, 27, 57, 19, 55, 47],
      ln = r.pick([0xe8604c, 0xf2b33c, 0xf6dfa8]),
      kR = r.pick(['gable', 'arc', 'gable']),
      n = L.length,
      zE = q.z0;
    if (lod > 1) {
      S.vols = P.mass2;
      for (const l of L) mb.use(glass, M.GLASS_ROOF).box(l.x0 + 0.02, hl, zE, l.x1 - 0.02, hl + 0.7, q.z1, 'YZz');
      S.build();
      return;
    }
    const V = P.vols,
      H0 = 3.3,
      r1 = sub(r),
      r2 = sub(r),
      lane = (v, s) => (s === 'r' ? v.i < n : v.i > 0);
    for (const v of V) v.custom = true; // walls: shops towards street and lanes, windows above, plain party walls
    for (const v of V) {
      const a = sub(r1),
        up = v.y1 - H0,
        sidesOf = ['f', 'r', 'b', 'l'].filter((s) => (s === 'f' ? v.j === 0 : s === 'b' ? v.z0 < q.z0 + 0.01 : true));
      for (const s of ['f', 'r', 'b', 'l']) {
        const k = sub(a),
          on = sidesOf.includes(s),
          w = S.wall(v, s),
          la = (s === 'l' || s === 'r') && lane(v, s),
          pub = la || (P.open.includes(s) && (s === 'f' ? v.j === 0 : s === 'r' ? v.i === n : v.i === 0));
        if (!on) continue;
        if (lod || !pub || (la && (v.j > 1 || (n > 1 && v.j > 0)))) {
          w.run((m) => {
            if (pub) m.facade(0, 0, w.L, 0, 0, H0, M.SHOPFRONT, 4, H0, v.hex);
            else {
              m.use(mixHex(v.hex, 0xeeeae2, 0.4), M.PLASTER);
              qz(m, 0, 0, w.L, H0, 0);
            }
          });
          w.claim(0, w.L, 0, H0);
        } else {
          front(S, v, s, {
            h: H0,
            unit: n > 1 ? 6 : 4.2,
            hex: v.hex,
            gap: 0.6,
            front: s === 'f' ? 1 : 0.62,
            awning: la ? false : undefined,
            fill: (o) =>
              o.chance(P.old ? 0.75 : 0.55)
                ? { k: 'stall', trade: 'market', awning: la ? false : 'slope' }
                : { k: 'shop', trade: o.pick(['food', 'shop', 'market']) },
          });
        }
        const id = pub ? v.win : s === 'b' ? M.WIN_SMALL : M.PLASTER;
        w.run((m) => {
          if (id >= 40) m.facade(0, 0, w.L, 0, H0, v.y1, id, 3, up / v.n, v.hex);
          else {
            m.use(mixHex(v.hex, 0xeeeae2, 0.4), id);
            qz(m, 0, H0, w.L, v.y1, 0);
          }
        });
        if (lod) continue;
        if (s === 'f' && v.j === 0) {
          w.board('h', slot(k, 'food'), w.L / 2, v.y1 - 0.95, Math.min(3, w.L - 1.6), 0.7, { d: 0.12 });
          w.blades(k.chance(0.5) ? 1.3 : w.L - 1.3, H0 + 0.35, v.y1 - 0.2, { w: 0.62, group: 'food' }, k);
        }
        if (s === 'b') w.life(k, 4, { roller: 0 });
        if (!la && !pub && s !== 'b') w.life(k, 3, { doors: 0 });
        if (la && v.y1 > hl + 1.6) void 0;
      }
    }
    L.forEach((l, i) => {
      const x0 = l.x0 + 0.03,
        x1 = l.x1 - 0.03,
        m = lod ? 2 : kR === 'gable' ? 2 : 6,
        zf = q.z1 + 0.2,
        z0 = zE - 0.1,
        p = range(m + 1).map((k) => {
          const t = k / m;
          return [lerp(x0, x1, t), hl + (kR === 'gable' ? 1 - Math.abs(t - 0.5) * 2 : Math.sin(t * Math.PI)) * 0.95];
        });
      mb.use(glass, M.GLASS_ROOF);
      for (const k of range(m)) {
        const [a, ya] = p[k],
          [c, yc] = p[k + 1];
        mb.quad([a, ya, zf], [c, yc, zf], [c, yc, z0], [a, ya, z0]);
        if (!lod) mb.quad([a, ya, z0], [c, yc, z0], [c, yc, zf], [a, ya, zf]);
      }
      if (lod) return;
      const D = zf - z0,
        nf = Math.max(2, Math.round(D / 5)),
        xm = (x0 + x1) / 2;
      for (const k of range(nf + 1)) {
        const z = lerp(z0 + 0.1, zf - 0.1, k / nf);
        beam(mb.use(0x7f93a8, M.PLAIN), [x0, hl - 0.12, z], [x1, hl - 0.12, z], 0.08, 0.14, false);
        if (k < nf) {
          const Z = z + D / nf / 2,
            c = k % 2 ? ln : 0xf8f4ea;
          mb.use(c, M.EMISSIVE, 90);
          for (const s of [-0.9, 0, 0.9]) if (k < 3 && !s) mb.sphere(xm + s, hl - 0.75, Z, 0.2, 6, 4, { sy: 1.25 });
          if (k % 2) {
            const s = sg[(k + i * 2 + b.seed) % 6];
            mb.use(0xf4f1ea, M.PLAIN).box(xm - 1.1, hl - 1.5, Z + 0.6, xm + 1.1, hl - 0.92, Z + 0.7, 'xXyYzZ');
            mb.sign('h', s, xm, hl - 1.21, Z + 0.73, 2, 0.5);
          }
        }
      }
      const y = hl + 0.35,
        W = P.lw + 1.6,
        z = q.z1 + 0.32;
      mb.use(acc, M.METAL_PANEL).box(xm - W / 2, y, z, xm + W / 2, y + 1.35, z + 0.25, 'xXyYzZ');
      mb.sign('h', sg[(i + b.seed) % 6], xm, y + 0.67, z + 0.285, Math.min(W - 0.4, 4.6), 1.1);
      mb.use(0xfff0cc, M.EMISSIVE, 150);
      const nb = 9;
      for (const k of range(nb)) {
        const X = lerp(xm - W / 2 + 0.2, xm + W / 2 - 0.2, k / (nb - 1));
        mb.cbox(X, y + 1.35, z + 0.12, 0.12, 0.14, 0.12, 'xXYzZ');
      }
      for (const s of [-1, 1]) {
        const px = xm + s * (P.lw / 2 - 0.13);
        /* in the lane, the shops beside it put their goods out */ mb.use(0x55657e, M.PLAIN).cbox(
          px,
          0,
          z + 0.12,
          0.14,
          y,
          0.14,
          'xXzZ',
        );
        S.claim(px - 0.15, z, px + 0.15, z + 0.3);
      }
    });
    for (const v of V) {
      const k = sub(r2);
      if (v.top || (n > 1 && v.j % 2)) continue;
      if (!lod) {
        const w = v.x1 - v.x0,
          d = v.z1 - v.z0;
        roofClutter(
          mb,
          v.x0,
          v.z0,
          v.x1,
          v.z1,
          v.y1,
          k,
          { density: 0.3, house: false, home: true, hex: v.hex, max: n > 1 ? 1 : 3 },
          lod,
        );
        void w;
        void d;
      }
    }
    for (const l of L) S.area(l.x0, -S.Z, l.x1, S.Z, 'setts');
    S.area(-S.X, -S.Z, S.X, q.z0, 'concrete');
    for (const l of L) {
      const A = { x0: l.x0 + 1, x1: l.x1 - 1, z0: q.z1 - Math.min(24, P.d - 1), z1: q.z1 };
      folk(S, A, 7);
      S.some(A, 2, 1, 0.8, (x, z) => prop(mb, 'crates', x, 0, z), e[1]);
    }
    S.steps(-S.X + 0.3, S.X - 0.3);
    strip1(S, q.x0 + 0.3, q.x1 - 0.3, q.z1 + 0.75, S.Z - 0.05, { bikes: 0, people: 6 });
    const Q = { x0: -S.X + 0.4, x1: S.X - 0.4, z0: -S.Z + 0.35, z1: q.z0 - 0.95 };
    S.some(Q, 2, 2.1, 0.75, (x, z) => prop(mb, 'trash_pile', x, 0, z), e[2]);
    if (lod) for (const v of V) v.edge = false;
    S.build();
  },
);

// ================================================================================================ 14 morning market on an open yard
const morning = make(
  {
    id: 'morning',
    zh: '朝市',
    use: 'market',
    uz: { ...MZ, WATERFRONT: 1.5, VERTICAL: 0.4, COMMERCIAL: 0.4, POOR: 1, OLDTOWN: 0.8 },
    w: [20, 80],
    d: [18, 60],
    floors: [1, 2],
    floorH: 3.4,
    int: [0, 0.95],
    slope: false,
  },
  (b, r) => {
    const X = b.w / 2,
      Z = b.d / 2,
      hex = vary(r, r.pick([...WHITE, ...PASTEL, 0xd3ae82]), 0.04),
      roof = r.pick([0x5f6f88, 0xb5614c, 0x9fb4c4, 0x6e8a78]),
      P = place(b, r, {}),
      s = P.s,
      w = clamp(b.w * 0.24, 6, 13),
      d = clamp(b.d * 0.24, 5, 9),
      n = b.d > 26 && r.chance(0.6) ? 2 : 1,
      acc = r.pick(POP),
      top = r.pick(['gable', 'hip', 'flat']),
      q =
        s < 0
          ? { x0: -X + 1.2, x1: -X + 1.2 + w, z0: -Z + 1.6, z1: -Z + 1.6 + d }
          : { x0: X - 1.2 - w, x1: X - 1.2, z0: -Z + 1.6, z1: -Z + 1.6 + d },
      H = n * 3.3 + 0.2;
    const vols = [
      vol(q, 0, 3.4, {
        hex,
        roof,
        gf: ['f'],
        mats: { f: M.PLASTER, l: M.WIN_SMALL, r: M.WIN_SMALL, b: M.PLASTER },
        bay: 3,
        floorH: 3.4,
        ...(n > 1 ? {} : { edge: { kind: 'coping', h: 0.6 } }),
      }),
    ];
    if (n > 1)
      vols.push(
        vol(q, 3.4, H, {
          hex: mixHex(hex, 0xffffff, 0.3),
          roof,
          mats: { f: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL, b: M.WIN_SMALL },
          bay: 2.8,
          floorH: 3.2,
          edge: { kind: 'coping', h: 0.6 },
        }),
      );
    const T = vols[vols.length - 1];
    if (top !== 'flat') T.top = { k: top, rise: 1.7, axis: 'x', hex: roof, over: 0.45, mat: M.ROOF_TILE };
    const long = b.w - w > 14 && b.d > 24,
      sh = {
        x0: s < 0 ? q.x1 + 3 : -X + 2,
        x1: s < 0 ? X - 2 : q.x0 - 3,
        z0: -Z + 2.4,
        z1: -Z + 2.4 + clamp(b.d * 0.16, 4.5, 7),
      };
    return {
      ...P,
      open: ['f'],
      q,
      hex,
      roof,
      acc,
      vols,
      long,
      sh,
      fac: FAR.PLAIN,
      tk: r.pick(['peak', 'mix', 'slope', 'peak']),
      gate: r.pick(['arch', 'arch', 'flags', 'none']),
      one: r.chance(0.35),
      boxes: [
        [mid(q), (q.z0 + q.z1) / 2, w, d, 0, H + (T.top ? 0.9 : 0)],
        ...(long ? [[mid(sh), (sh.z0 + sh.z1) / 2, sh.x1 - sh.x0, sh.z1 - sh.z0, 0, 3.9]] : []),
        [0, b.d * 0.12, b.w * 0.5, b.d * 0.2, 0, 1.6],
      ],
    };
  },
  (S, P, mb, lod, b) => {
    const { q, acc, sh } = P,
      r = S.r,
      g = P.vols[0],
      T = P.vols[P.vols.length - 1],
      e = range(8).map(() => sub(r)),
      { X, Z } = S,
      gx = r.f(-0.25, 0.25) * b.w,
      ps = P.s < 0 ? 1 : -1,
      wd = r.f(2.8, 3.4),
      c1 = r.pick(POP);
    front(S, g, 'f', {
      h: 3.4,
      unit: 4,
      fill: (o) => ({ k: o.pick(['shop', 'vit']), trade: 'food', kind: 'restaurant' }),
      fix: [{ k: 'port', at: 0.5, w: 2.8, rec: 0.6 }],
    });
    if (T !== g) {
      const w = S.wall(T, 'f');
      w.board('h', 125, w.L / 2, T.y1 - 1, Math.min(3.4, w.L - 1), 0.75, { d: 0.12 });
      S.wall(T, 'b').life(r, 3);
    }
    S.wall(g, 'b').life(r, 4);
    if (P.long) {
      const L = sh.x1 - sh.x0;
      mb.use(P.roof, M.ROOF_METAL);
      const n = Math.max(2, Math.round(L / 6)),
        Y = 3.6;
      if (lod > 1) mb.box(sh.x0, Y, sh.z0, sh.x1, Y + 0.5, sh.z1, 'xXYzZ');
      else
        gableRoof(
          mb,
          sh.x0,
          sh.z0,
          sh.x1,
          sh.z1,
          Y,
          1.1,
          { axis: 'x', hex: P.roof, over: 0.5, mat: M.ROOF_METAL, gable: 0xe3e8ec },
          lod,
        );
      for (const i of range(n + 1))
        for (const z of [sh.z0 + 0.3, sh.z1 - 0.3]) {
          const x = lerp(sh.x0 + 0.3, sh.x1 - 0.3, i / n);
          if (!lod) mb.use(0xb9c4cc, M.PLAIN).cbox(x, 0, z, 0.18, Y, 0.18, 'xXzZ');
          S.claim(x - 0.15, z - 0.15, x + 0.15, z + 0.15);
        }
      if (!lod) {
        mb.use(LIT, M.EMISSIVE, 140);
        for (const i of range(n))
          mb.cbox(lerp(sh.x0, sh.x1, (i + 0.5) / n), Y - 0.35, (sh.z0 + sh.z1) / 2, 1.5, 0.1, 0.14, 'xXyYzZ');
      }
      S.some(
        { x0: sh.x0 + 0.5, x1: sh.x1 - 0.5, z0: sh.z0 + 0.5, z1: sh.z1 - 0.5 },
        clamp(Math.round(L / 2), 4, 16),
        1.5,
        1.3,
        (x, z, i) => {
          if (lod) return;
          const m = 1 + ((i * 5) % 4);
          for (const j of range(m))
            mb.use(j % 2 ? 0xf4f6f6 : [0xe6eef0, 0xd3ae82, 0x8fc0e8][i % 3], M.PLAIN).cbox(
              x + (j % 2) * 0.04,
              j * 0.32,
              z,
              1.25 - (j % 2) * 0.06,
              0.32,
              0.95 - (j % 2) * 0.05,
              j === m - 1 ? 'xXzZY' : 'xXzZ',
            );
        },
        e[0],
      );
    }
    // aisles: double rows of tents, back to back; larger yards keep a strip for the trucks of the sellers
    const zb = (P.long ? sh.z1 : q.z1) + 2.4,
      zf = Z - 1.7,
      park = b.d > 34 && b.w > 26,
      tz0 = zb + (park ? 11.4 : 0);
    if (park) {
      const n = parkedCars(
        mb,
        -X + 1.2,
        X - 1.2,
        zb + 0.4,
        0,
        {
          dir: 1,
          fill: 0.7,
          cars: [
            ['truck_kei', 'van_delivery', 'truck_box', 'car_kei', 'car_wagon'],
            [5, 3, 1, 1.4, 1],
          ],
        },
        e[1],
        lod,
      );
      void n;
      S.claim(-X, zb, X, zb + 10.4);
      S.area(-X, zb - 1, X, zb + 10.6, 'asphalt');
      S.drive(ps * (X - 3.4), 5);
      S.area(ps > 0 ? X - 6 : -X, zb, ps > 0 ? X : -X + 6, Z, 'asphalt');
      S.claim(ps > 0 ? X - 6 : -X, zb, ps > 0 ? X : -X + 6, Z);
    } else S.drive(ps * (X - 3), 4);
    const ax0 = -X + 1 + (park && ps < 0 ? 5.6 : 0),
      ax1 = X - 1 - (park && ps > 0 ? 5.6 : 0),
      dp = 2.5,
      rowsN = Math.max(1, Math.floor((zf - tz0 + 3) / 8.2)),
      nx = Math.max(1, Math.floor((ax1 - ax0) / (wd + 0.25))),
      every = Math.max(1, Math.ceil((rowsN * nx * 2) / 64));
    let cnt = 0;
    for (const j of range(rowsN))
      for (const s of [1, -1])
        for (const i of range(nx)) {
          const x = ax0 + ((ax1 - ax0) * (i + 0.5)) / nx,
            z = zf - 1.6 - j * ((zf - tz0 - 3) / Math.max(1, rowsN - 0)) - (s > 0 ? 0 : dp + 0.15),
            R = sub(r),
            skip = R.chance(0.12) || (every > 1 && (i + j) % every),
            kind = P.one ? P.tk : R.pick(['peak', 'mix', 'slope', P.tk]);
          if (skip || z - dp / 2 < tz0 - 1) continue;
          S.put(x, z, wd, dp, () =>
            tent(S, x, z, wd - 0.2, dp - 0.15, s > 0 ? 0 : Math.PI, kind, R, lod, {
              full: cnt++ < 26,
              c: P.one ? ((i + j) % 2 ? c1 : 0xf8f4ea) : undefined,
            }),
          );
        }
    if (P.gate === 'arch' && lod < 2) {
      const W = 6.4,
        x = clamp(gx, -X + W / 2 + 1, X - W / 2 - 1),
        z = Z - 0.55;
      for (const s of [-1, 1]) {
        mb.use(acc, M.PLAIN).cbox(x + (s * W) / 2, 0, z, 0.3, 4.4, 0.3, 'xXzZY');
        S.claim(x + (s * W) / 2 - 0.2, z - 0.2, x + (s * W) / 2 + 0.2, z + 0.2);
      }
      mb.use(0xf8f6f0, M.PLAIN).box(x - W / 2 + 0.15, 3.1, z - 0.12, x + W / 2 - 0.15, 4.5, z + 0.12, 'xXyYzZ');
      const o = lod ? 0.22 : 0.15;
      mb.sign('h', [11, 27, 125][b.seed % 3], x, 3.8, z + o, 5, 1.2);
      if (!lod)
        for (const i of range(7))
          mb.use(i % 2 ? 0xf2b33c : 0xe8604c, M.EMISSIVE, 80).sphere(
            lerp(x - W / 2 + 0.6, x + W / 2 - 0.6, i / 6),
            2.82,
            z,
            0.19,
            6,
            4,
            { sy: 1.2 },
          );
    }
    if (P.gate !== 'none')
      for (const i of range(5)) {
        const x = lerp(-X + 1.2, X - 1.2, (i + 0.5) / 5),
          R = sub(r);
        S.put(x, Z - 0.5, 0.7, 0.5, () => nobori(mb, x, 0, Z - 0.5, { n: 1, group: 'food' }, R, lod));
      }
    S.area(-X, zf, X, Z, 'paving');
    S.some(
      { x0: -X + 0.5, x1: X - 0.5, z0: -Z + 0.5, z1: Z - 0.5 },
      4,
      2.7,
      2.7,
      (x, z, i) => plazaTree(S, x, z, 'tree_zelkova', 0.6),
      e[2],
    );
    S.some(
      { x0: -X + 0.5, x1: X - 0.5, z0: -Z + 0.5, z1: Z - 0.5 },
      5,
      1.6,
      0.7,
      (x, z) => prop(mb, 'crates_b', x, 0, z),
      e[3],
    );
    folk(S, { x0: ax0, x1: ax1, z0: tz0 - 1, z1: Z - 0.4 }, clamp(Math.round((b.w * b.d) / 90), 6, 22));
    S.border(r.pick(['mesh', 'pipe', 'hedge']), 1.1);
    S.steps(-ps * (X - 1.4) - 1, -ps * (X - 1.4) + 1);
    S.build({ kind: b.int < 0.35 ? 'concrete' : 'paving' });
  },
);

export const archetypes = [
  dept,
  block,
  juku,
  bank,
  hotel,
  superm,
  square,
  cycle,
  tower,
  info,
  arches,
  hall,
  lanes,
  morning,
].flat();
archetypes.forEach(fitFar); // far boxes follow the mesh of lod 2
