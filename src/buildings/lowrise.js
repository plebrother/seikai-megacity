// LARGE LOW BUILDINGS on lots 22 to 75 m wide and 20 to 70 m deep in every kind of dense district: shopping court, supermarket with a car park on its roof, food market under a folded roof,
// stepped food hall, bowling and arcade hall, swimming hall / racket hall, furniture or car showroom, wedding hall, live house and studios, day-care centre, residents' club, pavilions in a garden,
// exhibition hall with sawtooth roof, green parking deck, bath house.
//
// How one is made: plan(b, rng) decides colours, site plan and volumes (all random numbers that shape the outline); draw(S, P) dresses walls, roofs and yard. All lods and far() start from the same plan.
//  - place() puts the building on the lot: forecourt F deep in front, on one side perhaps a lane (delivery, or a row of bays). grounds() draws that yard.
//  - Site and Face are the tools of suburb.js: every thing on the ground claims a rectangle, every thing on a wall claims a place there and must fit into the gap to the border of the lot.
//  - Colours follow the district (b.zone): cool and light in TECH, RES_HIGH, CIVIC, CBD; warm in COMMERCIAL, VERTICAL; white and turquoise in RESORT; brick and timber in WATERFRONT.
import { lotLife } from './houses_walls.js';
import { fitFar } from './farfit.js';
import { M, FAR } from '../../core/matids.js';
import { BFLAG, LAYER } from '../../core/constants.js';
import { Rng, hashN } from '../../core/rng.js';
import { mixHex, planter, lump } from '../../core/plantkit.js';
import {
  onSide,
  at,
  beam,
  disc,
  hollow,
  fence,
  fenceLot,
  plantBed,
  yardTree,
  prop,
  windowGeo,
  door,
  awning,
  sash,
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
  sawtooth,
  roofClutter,
  roofGarden,
  solarArray,
  cafeTables,
  goods,
  planterPot,
  noren,
  lantern,
  trashCorner,
  bikeShed,
  massing,
  drawMass,
  fasciaSign,
  neonOutline,
  shopFront,
  parkedCars,
  hvacRow,
  vary,
  railing,
  straightStair,
  exteriorStair,
  spiralStair,
  strip,
  sheet,
  billboardFrame,
  roofSign,
  bladeSigns,
  standSign,
  nobori,
  ivy,
  skylight,
  chimney,
  antenna,
  stairHouse,
  outline,
} from '../../core/buildkit.js';
export const family = 'lowrise';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t,
  TAU = Math.PI * 2,
  HALF = Math.PI / 2,
  MARK = LAYER.MARKING;
const RETAIL = [
    ['car_kei', 'car_compact', 'car_wagon', 'car_sedan', 'car_suv', 'car_minivan', 'van_delivery'],
    [5, 4, 3, 2.5, 3, 3, 0.4],
  ],
  NEW = [
    ['car_kei', 'car_compact', 'car_sedan', 'car_suv', 'car_sport', 'car_wagon', 'car_open'],
    [2, 3, 3, 4, 1.4, 2, 2],
  ];
const banners = (S, x, z, n, gap) => nobori(S.mb, x, 0, z, { n, gap }, S.r, S.lod);
/** Weight of the whole family per zone: the numbers in the archetypes are shares inside the family. */
const WEIGHT = {
  COMMERCIAL: 0.06,
  MIXED: 0.04,
  CBD: 0.05,
  VERTICAL: 0.4,
  WATERFRONT: 0.08,
  RESORT: 0.11,
  TECH: 0.11,
  RES_HIGH: 0.17,
  DANCHI: 0.32,
  CIVIC: 0.07,
  SUBURB: 0.06,
};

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

// ------------------------------------------------------------------------------------------------ one wall, the lot (the same tools as in suburb.js)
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
      else if (k === 2) this.put(x, Y + 0.6, 0.5, 2, 0.21, (mb, lod) => cableBox(mb, x, Y + 0.6, 0, { up: 1.3 }, lod));
      else if (k === 3)
        this.put(x, Y + 2.5, 0.5, 0.5, 0.25, (mb, lod) =>
          vent(mb, x, Y + 2.55, 0, { kind: q.pick(['hood', 'grille', 'round']) }, lod),
        );
      else if (k === 4)
        this.put(x, Y + 2.45, 0.3, 0.35, 0.16, (mb, lod) => lampWall(mb, x, Y + 2.5, 0, 'box', {}, lod));
      else if (k === 5 && h > 2.4)
        (Y > 0.3 ||
          (this.S.free(...before(this, x - 0.4, x + 0.4, 0.95), 0) &&
            this.S.claim(...before(this, x - 0.4, x + 0.4, 0.95)))) &&
          this.put(x, Y + 0.4, 0.7, h - 0.9, 0.86, (mb, lod) =>
            ductRiser(mb, x, 0.03, Y + 0.5, this.y1 - 0.75, { w: 0.45, d: 0.36 }, lod),
          );
      else if (k === 6) this.put(x, Y + 2.4, 0.95, 0.75, 0.45, (mb, lod) => acUnit(mb, x, Y + 2.5, 0, {}, lod));
      else if (h < 6.5)
        this.put(x, Y + 0.3, 0.6, h - 0.4, 0.25, (mb, lod) => ladder(mb, x, Y + 0.4, this.y1 - 0.1, 0, {}, lod));
    }
    return this;
  }
}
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
      } else if (v.open) v.gates.push(...v.open); // lod 2: walls end at half the parapet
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
    /* the lantern hangs over a roof that reaches below it */ return this.put(x, z, s[0], s[1], () =>
      pylon(this, x, z, p),
    );
  }
}
function topOf(mb, v, lod) {
  const { k, ...o } = v.top,
    q = [v.x0, v.z0, v.x1, v.z1, v.y1];
  if (k === 'gable') gableRoof(mb, ...q, o.rise, { gable: v.hex, ...o }, lod);
  else if (k === 'saw') sawtooth(mb, ...q, { wall: v.hex, ...o }, lod);
  else if (k === 'fold') foldRoof(mb, v, o, lod);
  else if (k === 'hip') hipRoof(mb, ...q, o.rise, o, lod);
  else if (k === 'barrel' && o.gut) {
    const g = 0.12,
      z = o.axis === 'z',
      c = z ? cut(v, g, g) : cut(v, 0, 0, g, g);
    barrelRoof(mb, c.x0, c.z0, c.x1, c.z1, v.y1, { wall: v.hex, ...o }, lod);
    mb.use(0xb9c4cc, M.ROOF_METAL);
    if (lod < 2)
      for (const e of [0, 1])
        z
          ? mb.box(e ? v.x1 - g : v.x0, v.y1, v.z0, e ? v.x1 : v.x0 + g, v.y1, v.z1, 'Y')
          : mb.box(v.x0, v.y1, e ? v.z1 - g : v.z0, v.x1, v.y1, e ? v.z1 : v.z0 + g, 'Y');
  } else if (k === 'barrel') barrelRoof(mb, ...q, { wall: v.hex, ...o }, lod);
  else if (k === 'shed') leanTo(mb, ...q, { wall: v.hex, ...o }, lod);
  else if (k === 'mansard') mansard(mb, ...q, { h: o.rise, wall: v.hex, ...o }, lod);
}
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
    mb.box(x0, h - 0.08, -0.11, x1, h, 0.06, 'yzZ');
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
        inset: border === 'hedge' ? 0.36 : 0.27,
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
const mast = (S, x, z, h = 6.5) =>
  S.put(x, z, 0.4, 0.4, () => {
    const { mb, lod } = S;
    if (lod) return;
    mb.use(0xb9c4cc, M.PLAIN).cyl(x, 0, z, 0.08, h, 6, { r1: 0.05 });
    mb.cbox(x, 0, z, 0.3, 0.12, 0.3);
    mb.use(0xc9d2d8, M.PLAIN).cbox(x, h - 0.12, z - 0.5, 0.3, 0.1, 1.1, 'xXYzZ');
    mb.use(0xfff0cc, M.EMISSIVE, 120).cbox(x, h - 0.12, z - 0.65, 0.26, 0, 0.7, 'y');
  });
const farOf = (P) => ({
  color: P.hex,
  roof: P.roof,
  fac: P.fac ?? FAR.PLAIN,
  boxes:
    P.boxes ||
    P.vols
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
const mid = (q) => (q.x0 + q.x1) / 2;
// ------------------------------------------------------------------------------------------------ colours and site plan
const STYLE = {
  cool: {
    wall: [0xf4f1ea, 0xe3e8ec, 0xdce6e2, 0xe9ecee, 0xd8e2ea, 0xf0eee6],
    two: [0xcfdce8, 0xc9d8dc, 0xd3ae82, 0xe2ded6, 0xb5cfe0],
    roof: [0xc3ccd2, 0xd3d8d8, 0x9dbfa2, 0xa9c4d8, 0xcdd6dc],
    brand: [
      [0x2f7fc9, 0xf2c33c],
      [0x35a3a8, 0xf8f4ea],
      [0x3f9a78, 0xf2d95c],
      [0x5b8fc0, 0xef8a4a],
      [0x7fb069, 0xf8f4ea],
      [0xef8a4a, 0x4f86c6],
    ],
    mat: [M.PLASTER, M.TILE_SMALL, M.METAL_PANEL, M.PLASTER],
    tree: ['tree_zelkova', 'tree_ginkgo', 'tree_round_s', 'tree_sakura'],
    walk: ['paving', 'stone', 'plaza', 'tile'],
    green: 0.6,
  },
  warm: {
    wall: [0xf6ecd8, 0xf2e4d0, 0xf4f1ea, 0xf3cfae, 0xe9d9c3, 0xf6d9d2, 0xf7e6b8, 0xe2a77a],
    two: [0xd98b66, 0xe9d9c3, 0xcfe6d6, 0xf4f1ea, 0xc8705a, 0xcfe0f2],
    roof: [0xc3ccd2, 0xb5c0c8, 0xd3d8d8, 0xa9c4d8, 0x9dbfa2],
    brand: [
      [0xe5522f, 0xf2d95c],
      [0xef8a4a, 0xf8f4ea],
      [0xd8688a, 0xf8f4ea],
      [0xf2b33c, 0xc8505a],
      [0x3f9a78, 0xf2d95c],
      [0x5b6fb5, 0xf2d95c],
      [0x35a3a8, 0xf28ab0],
    ],
    mat: [M.PLASTER, M.TILE_SMALL, M.PLASTER, M.METAL_PANEL, M.BRICK],
    tree: ['tree_round_s', 'tree_ginkgo', 'tree_sakura'],
    walk: ['plaza', 'brick', 'setts', 'paving'],
    green: 0.12,
  },
  mix: {
    wall: [0xf4f1ea, 0xede7db, 0xe3e8ec, 0xf2e4d0, 0xe9d9c3, 0xdce6e2, 0xebc49a],
    two: [0xd98b66, 0xcfdce8, 0xd3ae82, 0xcfe6d6, 0xf4f1ea],
    roof: [0xc3ccd2, 0xb5c0c8, 0xd3d8d8, 0x9dbfa2, 0xa9c4d8],
    brand: [
      [0x2f7fc9, 0xf2c33c],
      [0xe5522f, 0xf8f4ea],
      [0x3f9a78, 0xf8f4ea],
      [0xef8a4a, 0x55657e],
      [0xd8688a, 0xf8f4ea],
      [0x5b6fb5, 0xf2d95c],
      [0x35a3a8, 0xf8f4ea],
    ],
    mat: [M.PLASTER, M.PLASTER, M.TILE_SMALL, M.METAL_PANEL, M.BRICK],
    tree: ['tree_sakura', 'tree_round_s', 'tree_zelkova', 'tree_ginkgo'],
    walk: ['paving', 'plaza', 'brick', 'concrete'],
    green: 0.35,
  },
  sea: {
    wall: [0xf6f4ee, 0xf4f1ea, 0xeaf3f1, 0xf6eede],
    two: [0xbfe0e2, 0x9fd3d6, 0xf3cfae, 0xe9d9c3, 0xcfe0f2],
    roof: [0xd3d8d8, 0xe6ddd0, 0xa9d0d4, 0xc3d4da],
    brand: [
      [0x35a3a8, 0xf8f4ea],
      [0x3fb0c0, 0xf2c33c],
      [0x4fa8c8, 0xf8f4ea],
      [0xef8a4a, 0x35a3a8],
    ],
    mat: [M.PLASTER, M.PLASTER, M.TILE_SMALL],
    tree: ['tree_palm', 'tree_palm', 'tree_round_s', 'tree_pine'],
    walk: ['stone', 'plaza', 'tile', 'wood'],
    green: 0.55,
  },
  brick: {
    wall: [0xc8705a, 0xd98b66, 0xb9695a, 0xe2a77a, 0xcf8f70, 0xebc49a],
    two: [0xf4f1ea, 0xb98a5e, 0xe9d9c3, 0xd3ae82, 0x9fb4c4],
    roof: [0xb5c0c8, 0xc3ccd2, 0x9dbfa2, 0xa9b8c4],
    brand: [
      [0x4a6a8a, 0xf2d95c],
      [0x3f7f78, 0xf8f4ea],
      [0xe5522f, 0xf8f4ea],
      [0xf2b33c, 0x55657e],
    ],
    mat: [M.BRICK],
    tree: ['tree_zelkova', 'tree_round_s', 'tree_ginkgo'],
    walk: ['setts', 'brick', 'wood', 'plaza'],
    green: 0.2,
  },
};
const ZSTYLE = {
    TECH: 'cool',
    RES_HIGH: 'cool',
    CIVIC: 'cool',
    CBD: 'cool',
    COMMERCIAL: 'warm',
    VERTICAL: 'warm',
    RESORT: 'sea',
    WATERFRONT: 'brick',
  },
  TIMBER = [0xb98a5e, 0xc79a6c, 0xd3ae82, 0xa87650],
  STEEL = 0x8b99a8,
  PALE = 0xe9ecee,
  TILES = [0x5f6f88, 0x4f6a72, 0x6e8a78, 0x7a6a78, 0x8c5f4e];
/** Colours of a building; the first draws are the wall and the roof. */
const paint = (b, r) => {
  const st = STYLE[ZSTYLE[b.zone] || 'mix'],
    hex = vary(r, r.pick(st.wall), 0.04),
    roof = vary(r, r.pick(st.roof), 0.04);
  return {
    st,
    hex,
    roof,
    hex2: vary(r, r.pick(st.two), 0.04),
    brand: r.pick(st.brand),
    mat: r.pick(st.mat),
    wood: r.pick(TIMBER),
    tree: r.pick(st.tree),
    walk: r.pick(st.walk),
    green: r.chance(st.green),
  };
};
/** Site plan: q = box for the building, F = depth of the forecourt, L = width of the lane on side s (0 | about 5 for deliveries | about 11 with a row of bays). */
function place(
  b,
  r,
  { F = [0.14, 0.26], fmin = 2.8, fmax = 13, lane = 0.55, W = [12, 64], D = [9, 50], gap = [1, 1.7] } = {},
) {
  const { X, Z } = geo(b),
    s = r.chance(0.5) ? 1 : -1,
    u = r.next(),
    v = r.next(),
    g = r.f(...gap),
    bk = b.d < 26 ? 1.25 : r.f(1.4, 3),
    k = r.f(...F),
    al = r.next(),
    L = u < lane ? (b.w > 46 && v < 0.6 ? 11.6 : b.w > 30 ? 5 : 0) : 0,
    sq = r.f(0.9, 1);
  const f0 = clamp(b.d * k, fmin, fmax),
    d = Math.min((b.d - bk - f0) * (b.d > 34 ? sq : 1), D[1]),
    left = b.d - bk - f0 - d,
    F1 = f0 + left * 0.6,
    w = Math.min(b.w - 2 * g - L, W[1]),
    sp = b.w - 2 * g - L - w,
    x0 = (s < 0 ? -X + g + L : -X + g) + sp * (sp > 3 ? al : 0.5);
  return { q: { x0, x1: x0 + w, z0: Z - F1 - d, z1: Z - F1 }, F: F1, L, s, w, d };
}
const make = (o, plan, draw) => ({
  slope: false,
  int: [0, 1],
  ...o,
  build(b, mb, lod, rng) {
    const P = plan(b, rng),
      S = new Site(b, mb, lod, rng, P.vols);
    S.P = P;
    draw(S, P, mb, lod);
    S.build();
  },
  far(b, rng) {
    return farOf(plan(b, rng));
  },
});
/** One storey for shops below, the rest above it, both on the same outline. */
const pile = (q, h, H, lo, up) =>
  H > h + 1
    ? [vol(q, 0, h, lo), vol(q, h, H, { on: 1, ...up })]
    : [vol(q, 0, h, { ...lo, ...(lo.edge ? {} : { edge: up?.edge }) })];
const skin = (v) =>
  (v.mats =
    typeof v.mats === 'object'
      ? { ...v.mats }
      : { f: v.mats ?? M.PLASTER, b: v.mats ?? M.PLASTER, l: v.mats ?? M.PLASTER, r: v.mats ?? M.PLASTER });
/** Ranges of [a, b] that no entry of cuts covers. */
const gapsOf = (cuts, a, b) => {
  const o = [];
  let s = a;
  for (const [p, q] of cuts.slice().sort((m, n) => m[0] - n[0])) {
    if (p > s + 0.02) o.push([s, Math.min(p, b)]);
    s = Math.max(s, q);
    if (s >= b) break;
  }
  if (s < b - 0.02) o.push([s, b]);
  return o;
};
/** Rectangle on the ground in front of a wall. */
const before = (f, a, e, d) => {
  const v = f.v,
    s = f.side;
  return s === 'f'
    ? [v.x0 + a, v.z1 + 0.06, v.x0 + e, v.z1 + d]
    : s === 'b'
      ? [v.x1 - e, v.z0 - d, v.x1 - a, v.z0 - 0.06]
      : s === 'r'
        ? [v.x1 + 0.06, v.z1 - e, v.x1 + d, v.z1 - a]
        : [v.x0 - d, v.z0 + a, v.x0 - 0.06, v.z0 + e];
};
/** Opens a wall of volume v (as high as v): the ranges open(L) stay free for shop fronts or rooms, the rest of what can be seen is plain wall. Returns [face, ranges]. */
function openWall(S, v, side, open, mat) {
  const f = S.face(v, side),
    m = skin(v)[side],
    hid = f.used.filter((u) => u[2] < v.y1 - 0.02 && u[3] > v.y0 + 0.02).map((u) => [u[0], u[1]]),
    see = gapsOf(hid, 0, f.L),
    R = [];
  v.mats[side] = -1;
  for (const [a, e] of see) for (const [p, q] of open(a, e)) R.push([Math.max(a, p), Math.min(e, q)]);
  f.run((mb, lod) => {
    mb.use(v.hex, mat ?? (m >= 0 && m < 40 ? m : M.PLASTER));
    for (const [a, e] of gapsOf([...hid, ...R], 0, f.L))
      mb.box(a, lod > 1 && v.y0 < 0.01 ? -mb.lot.drop : v.y0, 0, e, v.y1, 0, 'Z');
  });
  return [f, R];
}
/** Row of shop fronts over a whole wall of a ground floor volume. */
function shops(
  S,
  v,
  side,
  { group = 'shop', step = 6.2, keep = [], front = 1.2, min = 2.8, hexes, closed = 0.08, kind, goods: gd = true } = {},
) {
  const { r, mb, lod, b } = S,
    h = v.y1,
    E = side === 'l' ? [0.12, 1.35] : side === 'r' ? [1.35, 0.12] : [0.12, 0.12],
    [f, R] = openWall(S, v, side, (a, e) =>
      gapsOf([...keep, [-1, a + E[0]], [e - E[1], 999]], a, e).filter(([p, q]) => q - p >= min),
    ),
    H = hexes || [v.hex, v.hex, mixHex(v.hex, 0xffffff, 0.4), S.P.hex2];
  for (const [a, e] of R) {
    const n = Math.max(1, Math.round((e - a) / step));
    f.claim(a, e, 0, h);
    for (let i = 0; i < n; i++) {
      const x0 = lerp(a, e, i / n),
        x1 = lerp(a, e, (i + 1) / n),
        g = r.pick(typeof group === 'string' ? [group] : group),
        hex = r.pick(H),
        shut = r.chance(closed),
        G = before(f, x0, x1, front),
        free = S.free(...G, 0);
      if (free) S.claim(...G);
      f.run(() =>
        shopFront(
          mb,
          x0,
          x1,
          0,
          0,
          h,
          {
            group: g,
            hex,
            front: free ? front : 0.4,
            goods: free && gd ? undefined : false,
            awning: free ? undefined : false,
            accent: r.chance(0.4) ? S.P.brand[0] : undefined,
            ...(shut ? { kind: 'closed' } : kind ? { kind } : {}),
          },
          r,
          lod,
        ),
      );
    }
    if (lod > 1) f.run(() => mb.facade(a, 0, e, 0, -b.drop, h, M.SHOPFRONT, 4, h, v.hex));
  }
  return f;
}

// ------------------------------------------------------------------------------------------------ things for yards and roofs
/** Slab of decking or paving on a roof. */
const deck = (S, a, y, hex, mat = M.WOOD) => {
  if (S.lod < 2) S.mb.use(hex, mat).box(a.x0, y, a.z0, a.x1, y + (S.lod ? 0.13 : 0.07), a.z1, 'xXzZY');
};
/** Pergola: posts, two beams, slats across. */
function pergola(S, x0, z0, x1, z1, y, { h = 2.6, hex = 0xb98a5e, vine = false } = {}) {
  const { mb, lod } = S;
  if (lod > 1) return;
  const w = x1 - x0,
    d = z1 - z0;
  mb.use(hex, M.WOOD);
  if (lod) {
    for (const z of [z0 + 0.1, z1 - 0.1]) mb.box(x0, y + h, z - 0.1, x1, y + h + 0.25, z + 0.1, 'xXyYzZ');
    return;
  }
  const n = Math.max(1, Math.round(w / 3.4));
  for (let i = 0; i <= n; i++)
    for (const z of [z0 + 0.1, z1 - 0.1]) mb.cbox(lerp(x0 + 0.15, x1 - 0.15, i / n), y, z, 0.14, h, 0.14, 'xXzZ');
  for (const z of [z0 + 0.1, z1 - 0.1]) mb.box(x0, y + h, z - 0.06, x1, y + h + 0.18, z + 0.06, 'xXyYzZ');
  const k = clamp(Math.round(w / 0.8), 3, 16);
  for (let i = 0; i < k; i++) {
    const x = lerp(x0 + 0.1, x1 - 0.1, i / (k - 1));
    mb.box(x - 0.04, y + h + 0.18, z0 - 0.25, x + 0.04, y + h + 0.3, z1 + 0.25, 'xXyYzZ');
  }
  if (vine) {
    const q = S.q;
    const n = Math.floor(w / 2.3);
    for (let i = 0; i < n; i++)
      lump(
        mb,
        x0 + ((i + 0.5) * w) / n + q.f(-0.08, 0.08),
        y + h + 0.42,
        q.f(z0 + 0.5, z1 - 0.5),
        q.f(0.5, 0.74),
        0.28,
        q.f(0.4, 0.7),
        { low: 0x4f9a6a, top: q.pick([0x8cc66e, 0x7fbf63, 0xc9a0e0]), seg: 6, rings: 3 },
      );
  }
  void d;
}
/** String of little lamps between two points. */
function lights(S, a, e) {
  const { mb, lod } = S;
  if (lod) return;
  const L = Math.hypot(e[0] - a[0], e[2] - a[2]),
    n = clamp(Math.round(L / 1.1), 3, 14),
    p = (t) => [lerp(a[0], e[0], t), lerp(a[1], e[1], t) - Math.sin(Math.PI * t) * L * 0.05, lerp(a[2], e[2], t)];
  mb.use(0x55657e, M.PLAIN);
  for (let i = 0; i < 4; i++) beam(mb, p(i / 4), p((i + 1) / 4), 0.02, 0.02, false);
  mb.use(0xffe9a8, M.EMISSIVE, 160);
  for (let i = 1; i < n; i++) {
    const c = p(i / n);
    mb.cbox(c[0], c[1] - 0.16, c[2], 0.11, 0.13, 0.11, 'xXyzZ');
  }
}
/** Terrace on a roof: decking, tables, planters along the edge, lamps. */
function terrace(S, a, y, { hex = S.P.wood, tables = true, cover = false, group } = {}) {
  const { mb, lod, r } = S,
    W = a.x1 - a.x0,
    D = a.z1 - a.z0,
    k = r.uint(),
    t = r.chance(0.5);
  void group;
  if (W < 2 || D < 1.6) return;
  deck(S, a, y, hex);
  const Y = y + 0.07,
    q = new Rng(k),
    n = clamp(Math.floor(W / 3.6), 1, 5);
  if (!lod)
    for (let i = 0; i < n; i++)
      if (q.chance(0.65))
        planter(mb, lerp(a.x0, a.x1, (i + 0.5) / n), Y, a.z1 - 0.42, Math.min(2.2, W / n - 0.5), q, 0);
  const e = { x0: a.x0 + 0.5, x1: a.x1 - 0.5, z0: a.z0 + 0.5, z1: a.z1 - 0.95 },
    zd = clamp(e.z1 - e.z0, 1, 3.9),
    far = clamp((4 / Math.max(1, Math.floor(zd / 1.9))) * 1.95, 5, 16),
    sh = q.next();
  if (e.z1 - e.z0 < 1.1) return;
  if (e.x1 - e.x0 > far) {
    e.x0 += (e.x1 - e.x0 - far) * sh;
    e.x1 = e.x0 + far;
  }
  if (e.z1 - e.z0 > 4.2) e.z0 = e.z1 - 4.2;
  if (cover) {
    const m = t ? lerp(e.x0, e.x1, 0.45) : e.x1;
    pergola(S, e.x0, e.z0, m, e.z1, Y, { hex: mixHex(hex, 0x8f6a4a, 0.4), vine: true });
    if (tables) cafeTables(mb, e.x0 + 0.4, e.z0 + 0.2, m - 0.4, e.z1 - 0.2, Y, { umbrella: false }, q, lod);
    if (t && tables) cafeTables(mb, m + 0.6, e.z0, e.x1, e.z1, Y, { hex: S.P.brand[0] }, q, lod);
  } else if (tables)
    cafeTables(mb, e.x0, e.z0, e.x1, e.z1, Y, { hex: q.pick([S.P.brand[0], 0xf6f3ea, S.P.brand[1]]) }, q, lod);
  if (!lod && W > 5 && t) {
    const z = a.z1 - 0.35;
    mb.use(STEEL, M.PLAIN);
    for (const x of [a.x0 + 0.3, a.x1 - 0.3]) mb.cbox(x, Y, z, 0.06, 2.9, 0.06, 'xXzZY');
    lights(S, [a.x0 + 0.3, Y + 2.85, z], [a.x1 - 0.3, Y + 2.85, z]);
  }
}
/** Water basin with rim, y = surface it lies on. */
function pool(S, x0, z0, x1, z1, y, { rim = 0xf2efe6, lanes = 0, hex = 0x8ad2ee } = {}) {
  const { mb, lod } = S;
  if (lod > 1) return;
  const h = lod ? 0.22 : 0.16;
  mb.use(rim, M.STONE);
  strip(mb, outline({ x0, z0, x1, z1 }), 0.5, y, y + h, { closed: true });
  mb.use(hex, M.WATER_STILL).box(x0 + 0.25, y + 0.06, z0 + 0.25, x1 - 0.25, y + 0.1, z1 - 0.25, 'Y');
  if (!lod && lanes)
    for (let i = 1; i < lanes; i++) {
      const z = lerp(z0, z1, i / lanes);
      mb.use(i % 2 ? 0xe5522f : 0xf8f4ea, M.PLAIN).box(
        x0 + 0.3,
        y + 0.1,
        z - 0.04,
        x1 - 0.3,
        y + 0.15,
        z + 0.04,
        'zZY',
      );
    }
  if (!lod) {
    mb.use(0xc9d2d8, M.PLAIN);
    for (const e of [-0.25, 0.25])
      mb.tube(
        [
          [x1 - 0.7, y + 0.1, (z0 + z1) / 2 + e],
          [x1 - 0.7, y + 1, (z0 + z1) / 2 + e],
          [x1 - 0.1, y + 1, (z0 + z1) / 2 + e],
          [x1 + 0.1, y + h, (z0 + z1) / 2 + e],
        ],
        0.03,
        4,
      );
  }
}
const lounger = (S, x, z, y, yaw, hex) => {
  if (S.lod) return;
  at(S.mb, x, y, z, yaw, () => {
    S.mb.use(0xf6f4ee, M.PLAIN).cbox(0, 0.05, 0.25, 0.62, 0.25, 1.3);
    S.mb
      .use(hex, M.PLAIN)
      .quad([-0.31, 0.3, -0.4], [0.31, 0.3, -0.4], [0.31, 0.75, -0.95], [-0.31, 0.75, -0.95])
      .quad([0.31, 0.27, -0.4], [-0.31, 0.27, -0.4], [-0.31, 0.72, -0.95], [0.31, 0.72, -0.95]);
  });
};
/** White puffs over a chimney or an open bath. */
const steam = (S, x, y, z, k = 1) => {
  const { mb, lod, b } = S;
  if (lod && k < 1) return;
  for (let i = 0; i < 4; i++) {
    if (lod > 1 && i !== 1 && i !== 3) continue;
    const t = ((b.seed >> i) & 3) / 3;
    mb.use([0xf6f8f8, 0xeaf1f6, 0xf6f8f8, 0xe3ecf4][i], M.PLAIN).sphere(
      x + (i * 0.55 + t * 0.4) * k,
      y + (0.5 + i * 0.95) * k,
      z + (t - 0.5) * 0.7 * k,
      (0.42 + i * 0.2) * k,
      lod ? 4 : 8,
      lod ? 2 : 5,
      { sy: 0.8 },
    );
  }
};
/** Painted wall: big flat shapes in layers of 25 mm. kind 0 sea and sun, 1 stripes, 2 dots, 3 city. */
function mural(f, x0, x1, y0, y1, kind, C) {
  const W = x1 - x0,
    H = y1 - y0;
  if (W < 2 || H < 1.5) return false;
  return f.put((x0 + x1) / 2, y0, W, H, 0.18, (mb, lod) => {
    const z = lod > 1 ? 0.3 : lod ? 0.1 : 0.03,
      L = (i) => z + 0.025 * i,
      P = (pts, i, c) => {
        mb.use(c, M.EMISSIVE, 0, 255);
        const k = mb.nv;
        for (const [u, v] of pts) mb.v(x0 + u * W, y0 + v * H, L(i), 0, 0, 1, u, v);
        for (let j = 1; j < pts.length - 1; j++) mb.i3(k, k + j, k + j + 1);
      },
      R = (a, b, c, d, i, h) =>
        P(
          [
            [a, b],
            [c, b],
            [c, d],
            [a, d],
          ],
          i,
          h,
        );
    R(0, 0, 1, 1, 0, C[0]);
    if (lod > 1) return;
    if (!lod)
      for (const u of W > 5 ? [0.2, 0.5, 0.8] : [0.28, 0.72]) {
        const x = x0 + u * W;
        mb.use(0x46546e, M.PLAIN)
          .box(x - 0.03, y1 + 0.2, 0, x + 0.03, y1 + 0.26, 0.55, 'xXyY')
          .box(x - 0.16, y1 + 0.12, 0.55, x + 0.16, y1 + 0.28, 0.75, 'xXYzZ')
          .use(0xffe7bf, M.EMISSIVE, 90)
          .box(x - 0.13, y1 + 0.12, 0.58, x + 0.13, y1 + 0.12, 0.72, 'y');
      }
    /* painted wall lit by lamps after dark (EMISSIVE, p1 = 255) */ const seg = lod ? 6 : 16,
      cir = (u, v, q, i, h) =>
        P(
          Array.from({ length: seg }, (_, j) => {
            const a = (j / seg) * TAU;
            return [clamp(u + (Math.cos(a) * q * H) / W, 0, 1), clamp(v + Math.sin(a) * q, 0, 1)];
          }),
          i,
          h,
        ),
      hill = (a, e, v0, v1, i, h) =>
        P(
          [
            [e, v0],
            ...Array.from({ length: 9 }, (_, j) => {
              const t = 1 - j / 8;
              return [lerp(a, e, t), v0 + Math.sin(t * Math.PI) * (v1 - v0) + 0.001];
            }),
            [a, v0],
          ].slice(0, 10),
          i,
          h,
        );
    if (kind === 0) {
      cir(0.7, 0.62, 0.24, 1, C[1]);
      hill(0.05, 0.62, 0.3, 0.86, 2, mixHex(C[2], 0xffffff, 0.35));
      hill(0.4, 1, 0.3, 0.7, 3, C[2]);
      R(0, 0, 1, 0.32, 4, C[3]);
      if (!lod)
        for (let i = 0; i < 4; i++)
          R(0.06 + i * 0.23, 0.08 + (i % 2) * 0.1, 0.2 + i * 0.23, 0.115 + (i % 2) * 0.1, 5, 0xf8f6f0);
    } else if (kind === 1)
      for (let i = 0; i < 5; i++) {
        const a = i * 0.18;
        P(
          [
            [a, 0],
            [a + 0.1, 0],
            [a + 0.28, 1],
            [a + 0.18, 1],
          ],
          1,
          C[1 + (i % 3)],
        );
      }
    else if (kind === 2) {
      const k = Math.max(3, Math.round((W / H) * 2));
      for (let i = 0; i < k; i++)
        cir((i + 0.5) / k, i % 2 ? 0.3 : 0.7, 0.16 + 0.05 * (i % 3), 1 + (i % 4), C[1 + (i % 3)]);
    } else {
      for (let i = 0; i < 9; i++)
        R(i / 9 + 0.012, 0, (i + 1) / 9 - 0.012, 0.25 + ((i * 5) % 7) * 0.09, 1, C[1 + (i % 3)]);
      cir(0.85, 0.82, 0.12, 2, C[1]);
    }
  });
}
/** Glass roof between two walls: two slopes seen from both sides, with a steel ridge. axis = direction of the ridge. */
function glassRoof(S, x0, z0, x1, z1, y, rise, axis = 'z') {
  const { mb, lod } = S;
  if (lod > 1) return;
  at(mb, (x0 + x1) / 2, 0, (z0 + z1) / 2, axis === 'x' ? HALF : 0, () => {
    const w = (axis === 'x' ? z1 - z0 : x1 - x0) / 2,
      l = (axis === 'x' ? x1 - x0 : z1 - z0) / 2;
    mb.use(0xbfdcee, M.GLASS_ROOF);
    for (const s of [-1, 1]) {
      const q = [
        [s * w, y, s * l],
        [s * w, y, -s * l],
        [0, y + rise, -s * l],
        [0, y + rise, s * l],
      ];
      mb.quad(...q);
      mb.quad(...q.slice().reverse());
    }
    if (lod) return;
    mb.use(0xf4f4f0, M.PLAIN).box(-0.08, y + rise - 0.06, -l, 0.08, y + rise + 0.1, l, 'xXyYzZ');
    const n = Math.max(1, Math.round(l / 1.6));
    for (let i = 0; i <= n; i++) {
      const z = lerp(-l + 0.06, l - 0.06, i / n);
      beam(mb, [-w + 0.02, y - 0.1, z], [w - 0.02, y - 0.1, z], 0.08, 0.1, false);
    }
  });
}
/** Folded roof: n ridges running from front to back, higher in front; glazed triangles over the walls. */
function foldRoof(mb, v, { n, rise = 2.6, back = 0.45, over = 1.6, hex, glass = 0xcfe3ee }, lod) {
  const w = (v.x1 - v.x0) / n,
    zf = v.z1 + over,
    zb = v.z0,
    y = v.y1,
    k = (rise * (1 - back)) / (v.z1 - v.z0),
    yf = rise + (zf - v.z1) * k,
    th = lod ? 0.2 : 0.16;
  for (let i = 0; i < n; i++) {
    const a = v.x0 + i * w,
      e = a + w,
      m = a + w * (i % 2 ? 0.42 : 0.58),
      F = [m, y + yf + th, zf],
      B = [m, y + rise * back + th, zb],
      c = i % 2 ? mixHex(hex, 0xffffff, 0.12) : hex;
    mb.use(c, M.ROOF_METAL)
      .tri([a, y + th, zf], F, [a, y + th, zb])
      .tri(F, B, [a, y + th, zb])
      .tri([e, y + th, zf], [e, y + th, zb], F)
      .tri([e, y + th, zb], B, F);
    mb.use(glass, M.GLASS_ROOF).tri([a, y, v.z1], [e, y, v.z1], [m, y + rise, v.z1]);
    mb.use(v.hex, M.PLASTER).tri([e, y, zb], [a, y, zb], [m, y + rise * back + th, zb]);
    if (lod > 1) continue;
    const lo = (p) => [p[0], p[1] - th, p[2]];
    mb.use(0xf4f1ea, M.PLAIN)
      .quad([a, y, zf], lo(F), F, [a, y + th, zf])
      .quad(lo(F), [e, y, zf], [e, y + th, zf], F);
    mb.tri([a, y, zf], [a, y, v.z1], lo(F))
      .tri([a, y, v.z1], [m, y + rise, v.z1], lo(F))
      .tri([e, y, zf], lo(F), [e, y, v.z1])
      .tri([e, y, v.z1], lo(F), [m, y + rise, v.z1]);
  }
}
/** Equipment, solar panels, skylights and planting for a flat roof. */
const roofs = (S, v, o = {}) => {
  const u = S.r.next(),
    t = S.r.next();
  return roofClutter(
    S.mb,
    v.x0,
    v.z0,
    v.x1,
    v.z1,
    v.y1,
    S.r,
    {
      density: 0.34,
      home: false,
      house: v.x1 - v.x0 > 9 && t < 0.6,
      solar: u < 0.45,
      garden: u > 0.6,
      big: (v.x1 - v.x0) * (v.z1 - v.z0) > 420,
      rig: false,
      hex: v.hex,
      max: 12,
      ...o,
    },
    S.lod,
  );
};
/** Grid of skylights on a flat roof; returns their rectangles for `avoid`. */
function skylights(S, v, nx, nz, { w = 1.8, d = 1.8, kind = 'pyramid', area } = {}) {
  const a = area || cut(v, 1.4, 1.4, 1.4, 1.4),
    R = [];
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const x = lerp(a.x0, a.x1, (i + 0.5) / nx),
        z = lerp(a.z0, a.z1, (j + 0.5) / nz);
      if ((a.x1 - a.x0) / nx < w + 0.5 || (a.z1 - a.z0) / nz < d + 0.5) continue;
      skylight(S.mb, x, z, v.y1, { w, d, h: 0.6, kind }, S.lod);
      R.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
    }
  return R;
}
/** Name on a roof edge; from afar a plain board, so that the outline stays. */
const nameBoard = (S, x, z, y, w, o, r, lod) => {
  roofSign(S.mb, x, z, y, w, o, r, lod);
  if (lod > 1) S.mb.use(0xe3e6e2, M.PLAIN).box(x - w / 2, y + 0.9, z - 0.3, x + w / 2, y + 1.05 + w / 4, z, 'zZY');
};
/** Slab sign or mast sign beside the entrance. */
const totem = (S, P, x, z, h1, sq, kind) => {
  const r = S.r,
    k = kind || r.weighted(['totem', 'pole', 'gate', 'none'], [4, 1.4, 0.7, 1.5]),
    h = r.f(4.2, 6.4),
    w = r.f(1.1, 1.6),
    y = r.pick([0, 0.35, HALF, HALF * 0.7]),
    n = r.i(2, 3);
  if (k !== 'none')
    S.sign(x, z, {
      kind: k,
      h: k === 'pole' ? h + 2 : h,
      w: k === 'gate' ? 3.2 : w,
      hex: P.brand[0],
      hex2: P.brand[1],
      h1,
      h2: h1,
      s: sq,
      yaw: k === 'gate' ? 0 : y,
      n,
    });
};
/** The yard: way to the door, lane, bays, trees, bicycles, benches, people, service things, fence and slab. o.door = x of the main entrance. */
function grounds(
  S,
  P,
  {
    door: dx = mid(P.q),
    h1 = 24,
    sq = 27,
    sign,
    bays = 0.4,
    bikes = 0.85,
    seats = 2,
    people = 3,
    border,
    wide = 2.6,
    trees = 1,
    life = 5,
    extra,
  } = {},
) {
  const { X, Z, b, r, mb, lod } = S,
    { q, L, s, F } = P,
    z1 = q.z1,
    kb = r.chance(bays),
    kk = r.pick(['round', 'sakura']),
    bd = border || r.pick(P.green ? ['hedge', 'hedge', 'bars'] : ['mesh', 'metal', 'block', 'hedge', 'brick']),
    sg = r.next(),
    kt = r.f(0.62, 0.85),
    nb = r.i(3, 7),
    vb = r.next();
  S.steps(dx, wide);
  if (L) {
    const R = s > 0 ? { x0: q.x1 + 0.4, x1: X - 0.5 } : { x0: -X + 0.5, x1: q.x0 - 0.4 };
    if (L > 9) {
      const ln = bands(R.x1 - R.x0).lanes[0];
      if (ln) S.drive(s > 0 ? R.x1 - (ln[0] + ln[1]) / 2 : R.x0 + (ln[0] + ln[1]) / 2, 5.4);
      S.park({ ...R, z0: -Z + 0.6, z1: Z - (S.up ? Math.max(1.3, S.rd) : 1.3) }, s > 0 ? 'r' : 'l', {
        fill: 0.4 + 0.35 * b.int,
      });
    } else {
      const c = (R.x0 + R.x1) / 2;
      S.drive(c, 3.9);
      const vz = q.z0 + 5;
      if (S.free(c - 1.3, vz - 3.6, c + 1.3, vz + 3.6)) {
        S.claim(c - 1.3, vz - 3.6, c + 1.3, vz + 3.6);
        prop(mb, r.pick(['truck_kei', 'van_delivery', 'truck_box', 'van_delivery']), c, 0, vz, s > 0 ? 0 : Math.PI);
      }
      S.claim(R.x0, q.z0 + 9, R.x1, Z - 1);
    }
    S.area(s > 0 ? q.x1 : -X, -Z, s > 0 ? X : q.x0, Z, 'asphalt');
  }
  S.claim(dx - wide / 2, z1, dx + wide / 2, Z);
  if (P.green) {
    S.area(q.x0 - 0.8, z1, q.x1 + 0.8, z1 + Math.min(2.4, F * 0.45), P.walk);
    S.area(dx - wide / 2 - 0.4, z1, dx + wide / 2 + 0.4, Z, P.walk);
  }
  extra?.();
  if (sign !== 'none') totem(S, P, dx + (sg < 0.5 ? -1 : 1) * (wide / 2 + 1.3), Z - 1.1, h1, sq, sign);
  if (kb && F > 7 && b.w > 26) {
    const e = s > 0 || !L ? -1 : 1,
      a = e < 0 ? -X + 0.9 : dx + wide / 2 + 0.7,
      c = e < 0 ? dx - wide / 2 - 0.7 : X - 0.9,
      m = Math.min(c - a, 13),
      x0 = e < 0 ? a : c - m;
    if (m > 5 && S.free(x0 - 0.1, Z - 5.4, x0 + m + 0.1, Z - 0.1)) S.direct(x0, x0 + m);
  }
  const T = Math.max(1, Math.floor((b.w - 3) / 8.6));
  for (let i = 0; i < T; i++) {
    const x = -X + 1.5 + ((i + 0.5) * (b.w - 3)) / T + r.f(-0.7, 0.7),
      on = r.chance(0.75 * trees),
      k = r.f(0.88, 1.12),
      z = Z - r.f(1.5, 1.9);
    if (!on || F < 3.4) continue;
    S.put(x, z, 1.5, 1.5, () => {
      plantBed(mb, x - 0.65, z - 0.65, x + 0.65, z + 0.65, 0, { trees: 0 }, r, lod ? 2 : 0);
      if (F > 5.2) prop(mb, P.tree, x, 0.12, z, k * 6, clamp(F / 9, 0.55, kt + 0.2) * k);
      else yardTree(mb, x, 0.14, z, 3 * k, { kind: kk }, r, lod);
    });
  }
  if (r.chance(bikes))
    S.some(
      { x0: q.x0, x1: q.x1, z0: z1 + 0.1, z1: Z - 0.2 },
      1,
      nb * 0.55 + 0.3,
      2,
      (x, z) =>
        bikeShed(mb, x - nb * 0.27, x + nb * 0.27, z - 0.95, 0, { roofed: vb < 0.35 && F > 5, fill: 0.7 }, r, lod),
      r,
    );
  S.some(
    { x0: -X + 0.6, x1: X - 0.6, z0: z1 + 0.8, z1: Z - 0.4 },
    seats,
    2,
    0.9,
    (x, z) => prop(mb, r.pick(['bench', 'bench', 'bench_stone', 'planter_box', 'planter_tub']), x, 0, z, 0),
    r,
  );
  S.some(
    { x0: -X + 0.6, x1: X - 0.6, z0: z1 + 0.6, z1: Z - 0.3 },
    1,
    0.8,
    0.8,
    (x, z) => prop(mb, r.pick(['lamp_globe', 'lamp_slim', 'park_sign']), x, 0, z, 0),
    r,
  );
  if (vb > 0.45)
    S.some(
      { x0: q.x0 + 0.5, x1: q.x1 - 0.5, z0: z1 + 0.14, z1: z1 + 1.16 },
      1,
      2.4,
      0.95,
      (x, z) => prop(mb, 'vending_pair', x, 0, z),
      r,
    );
  S.some(
    { x0: q.x0, x1: q.x1, z0: z1 + 0.8, z1: Z - 0.3 },
    people,
    0.8,
    0.8,
    (x, z) =>
      prop(
        mb,
        r.pick([
          'person_shopper',
          'person_housewife',
          'person_casual_f',
          'person_polo',
          'person_youth',
          'person_oldman',
          'person_stroller',
          'person_child_red',
        ]),
        x,
        0,
        z,
        r.f(0, TAU),
      ),
    r,
  );
  if (P.green) {
    S.some(
      { x0: -X + 0.6, x1: X - 0.6, z0: z1 + 1, z1: Z - 0.4 },
      4,
      1.4,
      1,
      (x, z) => prop(mb, r.pick(['bush_a', 'bush_b', 'flowerbed']), x, 0, z, x),
      r,
    );
    for (const e of [-1, 1])
      for (let i = 0; i < b.d / 9; i++) {
        const x = e * (X - 0.8),
          z = r.f(-Z + 1, Z - 2),
          k = r.next();
        S.put(x, z, 1.2, 1.6, () => prop(mb, k < 0.6 ? 'bush_a' : 'bush_b', x, 0, z, z));
      }
  }
  if (bd === 'hedge')
    S.claim(-X, -Z, X, -Z + 0.76)
      .claim(-X, -Z, -X + 0.76, Z - 1)
      .claim(X - 0.76, -Z, X, Z - 1);
  service(S, q, { n: life, big: P.w > 26 });
  finish(S, {
    edge: P.green && F > 4 ? 'hedge' : 'open',
    border: bd,
    h: bd === 'hedge' ? 1.17 : undefined,
    ground: P.green ? 'grass' : P.walk,
    trees: 0,
    hex: P.green || P.walk === 'wood' ? undefined : vary(new Rng(b.seed ^ 77), YARDHEX[P.walk] ?? 0xd9d7d0, 0.04),
  });
}
const YARDHEX = {
  paving: 0xd9d7d0,
  stone: 0xcfd3d6,
  brick: 0xd8a88c,
  plaza: 0xe2d8c8,
  setts: 0xc9ccce,
  concrete: 0xd3d6d6,
  tile: 0xe6ddd0,
};
/** Service things on the back and the sides, low boards on the sides. */
const sides = (S, v, h1, { n = 3, back = 6, win = 0, board = true, cl } = {}) => {
  for (const e of 'lr') {
    const f = S.face(v, e);
    if (board && f.y1 - f.y0 > 4.4 && f.L > 9)
      f.board(f.L * 0.5, f.y1 - 1.7, Math.min(4.6, f.L * 0.4), 1.1, h1, { hex: S.P.brand[0] });
    f.life(n, { doors: 1, win });
    if (cl) clad(f, cl, S.P.hex2);
  }
  S.face(v, 'b').life(back, { doors: 2, win });
};

// ------------------------------------------------------------------------------------------------ 1 shopping court
const court = make(
  {
    id: 'lr_court',
    zh: '庭院小商场',
    zones: {
      COMMERCIAL: 1,
      MIXED: 1,
      VERTICAL: 1,
      RES_HIGH: 1,
      DANCHI: 1,
      SUBURB: 0.3,
      CBD: 0.5,
      WATERFRONT: 0.6,
      RESORT: 0.7,
    },
    w: [24, 76],
    d: [22, 71],
    floors: [1, 3],
    floorH: 4.1,
  },
  (b, r) => {
    const P = { ...paint(b, r), ...place(b, r, { F: [0.1, 0.17], fmin: 2.4, fmax: 7, lane: 0.45 }) },
      { q, w: W, d: D } = P,
      t = clamp(Math.min(W, D) * r.f(0.24, 0.3), 5.6, 12),
      kd = W - 2 * t < 8.4 || D - 2 * t < 7 ? 'U' : r.pick(['O', 'O', 'U', 'L']),
      gw = clamp(W * r.f(0.12, 0.19), 3.6, 7.5),
      gx =
        kd === 'O'
          ? lerp(q.x0 + t + gw / 2, q.x1 - t - gw / 2, r.f(0.12, 0.88))
          : kd === 'L'
            ? q.x1 - (W - t) / 2
            : mid(q),
      h = 4.2,
      n = b.floors,
      e = r.chance(0.5) ? 1 : -1,
      H = (k) => h + Math.max(0, k - 1) * 3.8 + (k > 1 ? 0.2 : 0);
    const nb = n,
      nl = r.chance(0.5) ? n : Math.max(1, n - 1),
      nr = r.chance(0.5) ? n : Math.max(1, n - 1),
      nf = r.chance(0.6) ? Math.max(1, n - 1) : n,
      up = {
        hex: P.hex,
        roof: P.roof,
        mats: r.pick([M.WIN_RIBBON, M.WIN_PUNCHED, M.CURTAIN_WARM, M.STORE_GLASS, M.WIN_BAND_BRICK]),
        bay: r.f(2.8, 3.8),
        floorH: 3.8,
        edge: { kind: r.pick(['coping', 'rail', 'cornice', 'plain']), h: 0.7 },
      },
      lo = { hex: P.hex2, roof: P.roof, mats: P.mat };
    const A = [],
      add = (a, k, tag, alt) => {
        const L = pile(
          a,
          h,
          H(k),
          { ...lo, tag },
          { ...up, edge: { ...up.edge, h: 0.7 - 0.07 * A.length }, hex: alt ? mixHex(P.hex, P.hex2, 0.6) : P.hex },
        );
        if (L.length < 2) L[0].edge = { ...up.edge, h: 0.7 - 0.07 * A.length };
        A.push(...L);
      };
    add({ ...q, z1: q.z0 + t }, nb, 'b');
    const s0 = { z0: q.z0 + t, z1: kd === 'U' ? q.z1 - r.f(0, 0.12) * D : q.z1 };
    add({ x0: q.x0, x1: q.x0 + t, ...s0 }, nl, 'l', true);
    if (kd !== 'L')
      add({ x0: q.x1 - t, x1: q.x1, z0: s0.z0, z1: kd === 'U' ? q.z1 - r.f(0, 0.12) * D : q.z1 }, nr, 'r');
    if (kd === 'O') {
      const f = Math.min(t, 8),
        a = { x0: q.x0 + t, x1: gx - gw / 2, z0: q.z1 - f, z1: q.z1 },
        c = { ...a, x0: gx + gw / 2, x1: q.x1 - t };
      if (a.x1 - a.x0 > 2.4) add(a, nf, 'f');
      if (c.x1 - c.x0 > 2.4) add(c, nf, 'f');
    } else if (kd === 'L' && W - t > 13 && D - t > 11) {
      const x = q.x1 - 6.4;
      A.push(
        vol({ x0: x, x1: x + 5.4, z0: q.z1 - 6, z1: q.z1 - 0.6 }, 0, 3.4, {
          hex: P.wood,
          roof: P.roof,
          tag: 'k',
          top: { k: 'hip', rise: 1.7, over: 0.9, hex: P.brand[0], mat: M.ROOF_METAL },
        }),
      );
    }
    P.boxes = 'blr'
      .split('')
      .map((g) => A.find((v) => v.tag === g))
      .filter(Boolean)
      .map((v) => {
        const u = A.find((o) => !o.tag && o.x0 === v.x0 && o.z0 === v.z0) || v;
        return [(v.x0 + v.x1) / 2, (v.z0 + v.z1) / 2, v.x1 - v.x0, v.z1 - v.z0, 0, u.y1];
      });
    return Object.assign(P, {
      vols: A,
      kd,
      t,
      gw,
      gx,
      h,
      e,
      fac: n > 1 ? FAR.RIBBON : FAR.PLAIN,
      ct: {
        x0: q.x0 + t,
        x1: kd === 'L' ? q.x1 : q.x1 - t,
        z0: q.z0 + t,
        z1: kd === 'O' ? q.z1 - Math.min(t, 8) : q.z1,
      },
    });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      { vols: V, ct, kd, h, gx, gw } = P,
      G = V.filter((v) => v.tag),
      g = ['shop', 'food', 'shop', 'food', 'clinic'],
      cw = ct.x1 - ct.x0,
      cd = ct.z1 - ct.z0,
      up = V.filter((v) => !v.tag),
      n = S.b.floors,
      run = Math.ceil((h + 0.2) / 0.175) * 0.29;
    // gallery and stair in the court
    const gal = n > 1 && cw > run + 3.4 && cd > 7,
      sx = P.e > 0 ? ct.x1 - 0.7 : ct.x0 + 0.7,
      gz = ct.z0 + 1.6;
    if (gal) {
      const x0 = ct.x0 + 0.04,
        x1 = ct.x1 - 0.04,
        zs = gz + 0.8,
        top = sx - P.e * run;
      S.claim(Math.min(sx, top) - 0.3, gz - 1.6, Math.max(sx, top) + 0.3, gz + 1.7);
      if (lod < 2) {
        mb.use(0xe3e6e6, M.CONCRETE).box(x0, h + 0.03, ct.z0 + 0.02, x1, h + 0.2, gz, 'xXyYZ');
        mb.box(top - P.e * 1.5, h + 0.03, gz, top, h + 0.2, gz + 1.55, 'xXyYZ');
        at(mb, sx, 0, zs, P.e * HALF, () => straightStair(mb, 0, 0, 0, h + 0.2, { w: 1.4, rail: 'both' }, lod));
        const a = Math.min(top - P.e * 1.5, top),
          c = Math.max(top - P.e * 1.5, top);
        for (const [p, q] of [
          [x0, a],
          [c, x1],
        ])
          if (q - p > 0.5)
            railing(
              mb,
              [
                [p + 0.05, gz - 0.06],
                [q - 0.05, gz - 0.06],
              ],
              h + 0.2,
              { kind: 'glass', hex: P.brand[0] },
              lod,
            );
      }
    }
    // garden of the court: a tree in a round seat, tables, benches, lamps
    S.area(ct.x0, ct.z0, ct.x1, ct.z1, r.pick(['brick', 'stone', 'wood', 'plaza']), undefined);
    const cx = lerp(ct.x0, ct.x1, r.f(0.4, 0.6)),
      cz = lerp(gal ? gz + 1.8 : ct.z0, ct.z1, r.f(0.48, 0.62)),
      R = clamp(Math.min(cw, cd) * 0.12, 0.9, 1.9);
    for (const v of G) {
      const kiosk = v.tag === 'k';
      for (const sd of { b: 'f', l: 'fr', r: 'fl', f: 'fb', k: 'fl' }[v.tag])
        if (kiosk) {
          const f = S.face(v, sd);
          f.glass(0.5, f.L - 0.5, 0.9, 2.7, { glass: 'store', hex: 0xf4f4f0 });
        } else
          shops(S, v, sd, {
            group: g,
            front: 1.1,
            step: sd === 'f' && v.z1 > ct.z1 - 1 ? 6.6 : 9,
            goods: v.tag === 'f' ? sd === 'f' : (v.tag === 'l' || v.tag === 'r') && sd === 'f',
            hexes: [P.hex2, mixHex(P.hex2, 0xffffff, 0.5), P.hex],
            min: 2.6,
          });
      for (const sd of { b: 'lrb', l: 'lb', r: 'rb', f: 'lr', k: '' }[v.tag]) {
        const f = S.face(v, sd);
        f.life(v.tag === 'f' ? 1 : 3, { doors: v.tag === 'b' ? 2 : 0 });
      }
    }
    S.put(cx, cz, 2 * R + 0.4, 2 * R + 0.4, () => {
      if (lod < 2) {
        mb.use(P.wood, M.WOOD).cyl(cx, 0, cz, R + 0.12, 0.45, lod ? 8 : 18);
        mb.use(0x8cc66e, M.GRASS).cyl(cx, 0.45, cz, R * 0.72, 0.14, lod ? 6 : 14);
      }
      prop(
        mb,
        P.tree === 'tree_palm' ? 'tree_palm' : r.pick(['tree_sakura', 'tree_round_s', P.tree]),
        cx,
        0.5,
        cz,
        1,
        clamp(Math.min(cw, cd) / 17, 0.45, 0.95),
      );
    });
    const seat = { x0: ct.x0 + 1.4, x1: ct.x1 - 1.4, z0: gal ? gz + 1.8 : ct.z0 + 1.2, z1: ct.z1 - 1.2 };
    S.some(
      seat,
      clamp(Math.round((cw * cd) / 60), 1, 4),
      3.8,
      3.8,
      (x, z) => cafeTables(mb, x - 1.8, z - 1.8, x + 1.8, z + 1.8, 0, { hex: P.brand[0] }, r, lod),
      r,
    );
    S.some(seat, 3, 2, 0.9, (x, z) => prop(mb, r.pick(['bench', 'planter_box', 'ss_menu', 'planter_tub']), x, 0, z), r);
    S.some(
      seat,
      4,
      0.8,
      0.8,
      (x, z) =>
        prop(
          mb,
          r.pick(['person_shopper', 'person_youth', 'person_child_red', 'person_casual_f', 'lamp_globe']),
          x,
          0,
          z,
          r.f(0, 6),
        ),
      r,
    );
    if (cd > 6)
      for (let i = 0; i < 3; i++) {
        const z = lerp(ct.z0 + 1.9, ct.z1 - 1, (i + 0.5) / 3);
        if (kd !== 'L') lights(S, [ct.x0 + 0.05, h + 0.6, z], [ct.x1 - 0.05, h + 0.5, z + 0.8]);
      }
    if (kd === 'O') {
      const f0 = ct.z1,
        y = h + 0.02,
        low = V.filter((v) => v.tag === 'f').length ? h : 0;
      if (low && lod < 2) {
        glassRoof(S, gx - gw / 2 + 0.03, f0 + 0.1, gx + gw / 2 - 0.03, P.q.z1 + 0.7, y - 0.35, gw * 0.22);
        if (!lod) lantern(mb, gx, h - 0.4, f0 + 3, 0.3, { hex: P.brand[0] });
      }
      S.area(gx - gw / 2, f0, gx + gw / 2, S.Z, 'wood');
    }
    for (const v of up) {
      for (const sd of 'fblr') {
        const f = S.face(v, sd);
        if (f.L > 7 && sd === 'f' && v.z1 > P.q.z1 - 3)
          f.board(f.L * 0.5, v.y1 - 1.25, Math.min(f.L * 0.6, 4.4), 1.05, r.pick([24, 27, 34, 15, 23]), {
            hex: P.brand[0],
            lamps: true,
          });
        if (sd !== 'f') f.life(2, { doors: 0 });
      }
    }
    for (const v of V)
      if (!v.top && !(v.tag && up.some((u) => u.x0 === v.x0 && u.z0 === v.z0)))
        roofs(S, v, { max: 2, density: 0.15, garden: false });
    grounds(S, P, {
      door: clamp(gx, P.q.x0 + 2, P.q.x1 - 2),
      wide: clamp(gw, 2.6, 4),
      h1: r.pick([24, 27, 34, 15]),
      sq: 27,
      bays: 0.25,
      life: 3,
      border: r.pick(['mesh', 'metal', 'block', 'hedge']),
    });
  },
);

// ------------------------------------------------------------------------------------------------ 2 supermarket with cars on the roof
/** Round ramp from the ground to height H: drum at (cx, cz), radii ri < ro, built to the right (s = 1) or mirrored. Ends at the back of the circle, heading for the building. */
function helix(S, D, H, hex) {
  const { mb, lod, b } = S,
    { cx, cz, ro, ri, s } = D;
  if (lod > 1) {
    mb.use(hex, M.CONCRETE).cyl(cx, -b.drop, cz, ro, H + 0.6 + b.drop, 9);
    return;
  }
  const k = Math.max(1, Math.round(H / 4.8)),
    A = HALF + TAU * k,
    n = Math.round((lod ? 9 : 24) * (k + 0.25)),
    P = (a, R, y) => [cx + s * Math.cos(a) * R, y, cz - Math.sin(a) * R],
    Y = (a) => (H * a) / A,
    Q = (p, q, u, v) => (s > 0 ? mb.quad(p, q, u, v) : mb.quad(v, u, q, p)),
    rail = 0.95,
    lo = (y) => Math.max(0, y - 0.32);
  for (let i = 0; i < n; i++) {
    const a = (A * i) / n,
      e = (A * (i + 1)) / n,
      y = Y(a),
      z = Y(e);
    mb.use(0xb9c0c6, M.CONCRETE);
    Q(P(a, ro - 0.2, y), P(e, ro - 0.2, z), P(e, ri + 0.2, z), P(a, ri + 0.2, y));
    mb.use(hex, M.CONCRETE);
    Q(P(a, ro, lo(y)), P(e, ro, lo(z)), P(e, ro, z + rail), P(a, ro, y + rail));
    Q(P(e, ro - 0.2, z), P(a, ro - 0.2, y), P(a, ro - 0.2, y + rail), P(e, ro - 0.2, z + rail));
    Q(P(a, ro, y + rail), P(e, ro, z + rail), P(e, ro - 0.2, z + rail), P(a, ro - 0.2, y + rail));
    Q(P(e, ri, lo(z)), P(a, ri, lo(y)), P(a, ri, y + rail), P(e, ri, z + rail));
    if (z > 0.4) Q(P(a, ri, lo(y)), P(e, ri, lo(z)), P(e, ro, lo(z)), P(a, ro, lo(y)));
    if (lod) continue;
    Q(P(a, ri + 0.2, y), P(e, ri + 0.2, z), P(e, ri + 0.2, z + rail), P(a, ri + 0.2, y + rail));
    Q(P(a, ri + 0.2, y + rail), P(e, ri + 0.2, z + rail), P(e, ri, z + rail), P(a, ri, y + rail));
  }
  if (!lod) {
    mb.use(0xdde2e5, M.CONCRETE);
    for (let i = 0; i < 6; i++) {
      const p = P((i / 6) * TAU + 0.3, ri - 0.28, 0);
      mb.cyl(p[0], 0, p[2], 0.2, H, 8);
    }
  }
}
/** Marked bays with cars, lamps and the stair house on a roof. ox: side where the ramp arrives. */
function carRoof(S, v, ox, y = v.y1) {
  const { mb, lod, r } = S,
    x0 = v.x0 + (ox < 0 ? 6 : 0.7),
    x1 = v.x1 - (ox > 0 ? 6 : 0.7),
    d = v.z1 - v.z0 - 1.6,
    B = bands(d),
    k = B.rows.map(() => r.uint()),
    hx = ox > 0 ? v.x0 + 2.4 : v.x1 - 2.4;
  if (d < 8 || x1 - x0 < 8) return;
  stairHouse(mb, hx, v.z0 + 2.6, y, { w: 3, d: 3.4, h: 2.7, hex: S.P.hex2 }, lod);
  if (!lod) mb.sign('s', 0, hx, y + 2.1, v.z0 + 4.36, 0.7, 0.7);
  if (lod < 2)
    B.rows.forEach(([a, dir], i) => {
      const z = v.z1 - 0.8 - a,
        back = Math.min(z, z - dir * 5) < v.z0 + 4.9;
      parkedCars(
        mb,
        ox > 0 && back ? x0 + 4.2 : x0,
        ox < 0 && back ? x1 - 4.2 : x1,
        z,
        y,
        { dir: -dir, fill: 0.25 + S.b.int * 0.35, stops: false, cars: RETAIL },
        new Rng(k[i]),
        lod,
      );
    });
  if (!lod)
    for (const e of [0.3, 0.75]) {
      const x = lerp(x0, x1, e),
        z = v.z1 - 0.4;
      mb.use(0xc3ccd2, M.PLAIN).cyl(x, y, z, 0.06, 4.6, 5);
      mb.cbox(x, y + 4.5, z - 0.5, 0.16, 0.08, 1.1, 'xXyYzZ');
      mb.use(0xfff0cc, M.EMISSIVE, 120).box(x - 0.07, y + 4.475, z - 1, x + 0.07, y + 4.475, z - 0.3, 'y');
    }
}
const roofpark = make(
  {
    id: 'lr_roofpark',
    zh: '屋顶停车超市',
    zones: { COMMERCIAL: 0.9, MIXED: 1, VERTICAL: 0.8, RES_HIGH: 0.8, DANCHI: 0.7, SUBURB: 0.3, CBD: 0.3, RESORT: 0.3 },
    w: [23, 76],
    d: [24, 71],
    floors: [1, 3],
    floorH: 5,
  },
  (b, r) => {
    const P = { ...paint(b, r) },
      H = b.floors * 5 + 0.2,
      ro = clamp(Math.min(b.w * 0.17, b.d * 0.21), 6.6, 8.6),
      u = r.next(),
      can = b.w >= 42 && b.d >= 30,
      st = H / 0.17 < b.d - 6 && b.w > 27,
      kd = can && (u < 0.6 || !st) ? 'helix' : st ? 'straight' : 'lift',
      need = kd === 'helix' ? 2 * ro + 0.6 : kd === 'straight' ? 4.9 : 0;
    Object.assign(P, place(b, r, { F: [0.13, 0.22], fmin: 2.9, fmax: 11, lane: 0, D: [9, 52] }));
    const { q, s } = P;
    if (need) {
      if (s > 0) q.x1 -= need;
      else q.x0 += need;
      P.w -= need;
    }
    const xb = s > 0 ? q.x1 : q.x0,
      a = { ...q, z1: q.z1 - 1.5 },
      V = [
        vol(a, 0, H, {
          hex: P.hex,
          roof: 0xb9c0c6,
          mats: P.mat,
          edge: { kind: r.pick(['plain', 'coping', 'rail']), h: 1.1 },
        }),
      ],
      ew = clamp(P.w * 0.3, 5.5, 11),
      ex = lerp(q.x0 + ew / 2 + 0.6, q.x1 - ew / 2 - 0.6, r.pick([0.12, 0.5, 0.88]));
    V.push(
      vol({ x0: ex - ew / 2, x1: ex + ew / 2, z0: a.z1, z1: q.z1 }, 0, H + r.f(1.4, 2.6), {
        hex: P.brand[0],
        roof: P.roof,
      }),
    );
    if (kd === 'lift') {
      const x = s > 0 ? q.x1 - 5.4 : q.x0 + 0.6;
      V.push(
        vol({ x0: x, x1: x + 4.8, z0: q.z0 + 1.2, z1: q.z0 + 7.8 }, H, H + 3.4, { on: 1, hex: P.hex2, roof: P.roof }),
      );
    }
    P.can = r.chance(0.7);
    const D =
      kd === 'helix'
        ? {
            cx: xb + s * (ro + 0.5),
            cz: clamp(q.z1 - ro - 0.5, a.z0 + ro + 0.4, b.d / 2 - ro - 1.4),
            ro,
            ri: ro - 4.3,
            s,
          }
        : null;
    return Object.assign(P, { vols: V, kd, H, xb, D, ex, ew, need });
  },
  (S, P, mb, lod) => {
    const { r, b } = S,
      { q, kd, H, xb, D, s, brand, ex, ew } = P,
      [a, e] = P.vols,
      pr = r.pick([
        [19, 5],
        [27, 4],
        [11, 6],
      ]),
      f = S.face(a, 'f'),
      g = S.face(e, 'f'),
      u = ex - ew / 2 - a.x0,
      sd = s > 0 ? 'r' : 'l',
      gate = (z0, z1) => {
        const W = a.x1 - a.x0,
          Z = a.z1 - a.z0;
        a.open = s > 0 ? [[W + a.z1 - z1, W + a.z1 - z0]] : [[2 * W + Z + z0 - a.z0, 2 * W + Z + z1 - a.z0]];
      };
    if (kd === 'helix') {
      const { cx, cz, ro, ri } = D,
        z0 = cz - ro,
        z1 = cz - ri;
      helix(S, D, H, mixHex(P.hex2, 0xffffff, 0.3));
      S.claim(cx - ro - 0.2, z0 - 0.2, cx + ro + 0.2, cz + ro + 0.2);
      if (lod < 2) {
        mb.use(0xb9c0c6, M.CONCRETE).box(cx, H - 0.32, z0 + 0.2, xb, H, z1 - 0.2, 'yY');
        mb.use(mixHex(P.hex2, 0xffffff, 0.3), M.CONCRETE)
          .box(cx, H - 0.32, z0, xb, H + 0.95, z0 + 0.2, 'yYzZ')
          .box(cx, H - 0.32, z1 - 0.2, xb, H + 0.95, z1, 'yYzZ');
        prop(mb, 'bush_a', cx, 0, cz);
      }
      gate(z0, z1);
      S.drive(cx + (s * (ro + ri)) / 2, 4);
      S.area(s > 0 ? q.x1 : -S.X, -S.Z, s > 0 ? S.X : q.x0, S.Z, 'asphalt');
      const w = S.face(a, sd);
      w.claim(...[z1, z0].map((z) => w.c(z)).sort((m, n) => m - n), H - 0.4, H);
    } else if (kd === 'straight') {
      const x0 = xb,
        x1 = xb + s * 4.5,
        L = Math.min(H / 0.14, b.d - 6),
        zt = Math.max(a.z0 + 5.4, a.z1 - 1 - L),
        zb = zt + L,
        X = [Math.min(x0, x1), Math.max(x0, x1)],
        yb = lod > 1 ? -b.drop : 0,
        zz = Math.min(zb, S.Z - 1.2),
        slope = (z) => (H * (zz - z)) / (zz - zt),
        c = mixHex(P.hex2, 0xffffff, 0.35);
      S.claim(X[0] - 0.1, zt - 5.1, X[1] + 0.1, zz);
      S.drive((x0 + x1) / 2, 4.1);
      S.area(X[0], -S.Z, X[1], S.Z, 'asphalt');
      mb.use(0xb9c0c6, M.CONCRETE)
        .quad([X[0], 0, zz], [X[1], 0, zz], [X[1], H, zt], [X[0], H, zt])
        .box(X[0], H, zt - 5, X[1], H, zt, 'Y');
      mb.use(c, M.CONCRETE).box(X[0], yb, zt - 5, X[1], H, zt - 5, 'z');
      const o = s > 0 ? X[1] : X[0],
        W = [
          [o, yb, zz],
          [o, yb, zt - 5],
          [o, H, zt - 5],
          [o, H, zt],
          [o, 0, zz],
        ];
      for (const t of [
        [0, 1, 2],
        [0, 2, 3],
        [0, 3, 4],
      ]) {
        const p = t.map((i) => W[i]);
        if (Math.abs(p[0][1] - p[2][1]) + Math.abs(p[0][1] - p[1][1]) < 0.01) continue;
        if (s > 0) mb.tri(...p);
        else mb.tri(p[2], p[1], p[0]);
      }
      if (lod < 2) {
        const i = o - s * 0.2;
        for (const [x, m] of [
          [o, s],
          [i, -s],
        ]) {
          const p = [
            [x, slope(zz), zz],
            [x, H, zt],
            [x, H + 1, zt],
            [x, 1, zz],
          ];
          if (m > 0) mb.quad(...p);
          else mb.quad(...p.reverse());
          mb.box(x, H, zt - 5, x, H + 1, zt, m > 0 ? 'X' : 'x');
        }
        const tp = [
          [Math.min(o, i), 1, zz],
          [Math.max(o, i), 1, zz],
          [Math.max(o, i), H + 1, zt],
          [Math.min(o, i), H + 1, zt],
        ];
        mb.quad(...tp)
          .box(o, H + 1, zt - 5, i, H + 1, zt, 'Y')
          .box(o, 0, zz, i, 1, zz, 'Z')
          .box(X[0], H, zt - 5, X[1], H + 0.94, zt - 4.8, 'zZY');
      }
      gate(zt - 4.8, zt);
      S.face(a, sd).claim(0, a.z1 - a.z0, 0, H - 0.02);
    } else {
      const w = S.face(a, 'b'),
        x = s > 0 ? 3 : w.L - 3;
      w.put(x, 0, 4.4, 3.4, 0.35, (m, l) => rollerDoor(m, x - 2.1, x + 2.1, 0, 0, 3.2, { open: 0.3 }, l));
    }
    const c = g.L / 2;
    g.entry(c, 2.6, 2.5, { hex: 0xf4f4f0, canopy: 0 });
    if (g.L > 6) {
      g.glass(0.4, c - 1.6, 0.05, 2.6, { hex: 0xf4f4f0 });
      g.glass(c + 1.6, g.L - 0.4, 0.05, 2.6, { hex: 0xf4f4f0 });
    }
    const bh = clamp((g.L - 0.8) / 4, 1, 2.1);
    g.board(c, e.y1 - bh - 0.5, bh * 4, bh, pr[0], { hex: 0xf8f4ea, d: 0.16 });
    if (e.y1 - bh > 7.4) g.plate(c, 3.4, Math.min(2.4, e.y1 - bh - 4.4), pr[1]);
    for (const [p, m] of [
      [0.5, u - 0.4],
      [u + ew + 0.4, f.L - 0.5],
    ]) {
      if (m - p < 2) continue;
      if (P.can)
        (canopy(S, a.x0 + p, a.z1 + 0.02, a.x0 + m, q.z1 + 0.35, 3.1, { th: 0.32, hex: PALE, fascia: brand[0] }),
          f.claim(p, m, 3.05, 3.45));
      f.glass(p, m, 0.05, 2.75, { hex: 0x8b99a8, dado: r.chance(0.5) ? brand[0] : undefined });
      for (let k = 1; k < b.floors; k++)
        f.glass(p + 0.4, m - 0.4, k * 5 + 0.9, k * 5 + 3, { hex: 0x8b99a8, glass: 'store' });
      const w = Math.min(m - p - 1, 7);
      if (w > 3) f.board((p + m) / 2, 3.6, Math.min(w, 4.2), 1, pr[0], { hex: brand[0] });
      const n = Math.floor((m - p - 1) / 2);
      for (let i = 0; i < n; i++) {
        const x = a.x0 + p + 1 + i * 2,
          t = r.i(0, 3);
        if (t < 2)
          S.put(x, a.z1 + 0.5, 1.7, 0.8, () =>
            goods(
              mb,
              x - 0.8,
              x + 0.8,
              0,
              a.z1 + 0.14,
              { kind: ['fruit', 'flowers', 'boxes', 'drinks'][(i + b.seed) % 4], d: 0.65 },
              S.q,
              lod,
            ),
          );
        else if (t === 2) carts(S, x, q.z1 + 0.9, 4);
      }
    }
    sides(S, a, pr[0], { cl: 'bands' });
    clad(f, 'bands', brand[0]);
    carRoof(S, a, kd === 'lift' ? s : kd === 'helix' ? s : s);
    if (P.vols[2]) {
      const w = S.face(P.vols[2], 'f');
      w.put(2.4, H + 0.05, 3.6, 2.6, 0.35, (m, l) => rollerDoor(m, 0.7, 4.1, H + 0.05, 0, 2.5, {}, l));
    }
    grounds(S, P, {
      door: ex,
      wide: 3,
      h1: pr[0],
      sq: pr[1],
      bays: 0.8,
      bikes: 1,
      people: 4,
      border: r.pick(['mesh', 'metal', 'block']),
    });
  },
);

// ------------------------------------------------------------------------------------------------ 3 food market under a folded roof
const market = make(
  {
    id: 'lr_market',
    zh: '折板屋顶菜市场',
    zones: {
      COMMERCIAL: 0.8,
      MIXED: 1,
      VERTICAL: 0.8,
      WATERFRONT: 1,
      DANCHI: 0.9,
      SUBURB: 0.3,
      RES_HIGH: 0.6,
      CIVIC: 0.2,
    },
    w: [22, 76],
    d: [20, 71],
    floors: [1, 2],
    floorH: 5,
  },
  (b, r) => {
    const P = { ...paint(b, r), ...place(b, r, { F: [0.16, 0.26], fmin: 3.4, fmax: 13, lane: 0.6 }) },
      { q, w: W, d: D } = P,
      h = 3.7,
      H = b.floors > 1 ? 7.4 : r.f(4.9, 5.8),
      n = clamp(Math.round(W / r.f(5.5, 9)), 2, 8),
      rise = r.f(2, 3.4),
      kd = r.pick(['fold', 'fold', 'fold', 'saw']);
    P.roof = r.pick([0xe9ecee, 0xc98468, 0x9dbfa2, 0x9fb4c4, 0xf2d9a0, 0x7fb0b4]);
    const bk = D > 24 && r.chance(0.6) ? clamp(D * 0.22, 5, 9) : 0,
      a = { ...q, z0: q.z0 + bk },
      V = [
        vol(a, 0, h, { hex: P.hex2, roof: P.roof, mats: P.mat }),
        vol(a, h, H, {
          on: 1,
          hex: P.hex,
          roof: P.roof,
          mats: { f: M.CURTAIN_GRID, b: M.PLASTER, l: M.WIN_INDUSTRIAL, r: M.WIN_INDUSTRIAL },
          bay: 2.6,
          floorH: H - h,
          top:
            kd === 'saw'
              ? { k: 'saw', rise: rise * 0.9, n, hex: P.roof }
              : { k: 'fold', rise, n, hex: P.roof, back: r.f(0.35, 0.9) },
        }),
      ];
    if (bk) V.push(vol({ ...q, z1: q.z0 + bk }, 0, 4.4, { hex: P.hex2, roof: 0xc3ccd2, mats: P.mat }));
    return Object.assign(P, { vols: V, h, H, n, bk, dx: lerp(q.x0 + 4, q.x1 - 4, r.f(0.25, 0.75)), fac: FAR.RIBBON });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      { q, h, dx, brand } = P,
      [a, u, k] = P.vols,
      m = dx - a.x0;
    if (u.top.k === 'fold') {
      a.z1 -= 0;
    }
    const f = shops(S, a, 'f', {
      group: 'food',
      step: 4.2,
      front: 1.5,
      keep: [[m - 2.1, m + 2.1]],
      kind: 'open',
      closed: 0.05,
    });
    f.entry(m, 3, 2.6, { hex: P.wood });
    f.board(m, 2.82, 3.2, 0.78, r.pick([11, 19]), { hex: brand[0] });
    for (const e of 'lr') {
      const w = S.face(a, e);
      if (S.b.flags & (e === 'l' ? BFLAG.SIDE_L : BFLAG.SIDE_R))
        shops(S, a, e, { group: 'food', step: 4.4, front: 0.7, kind: 'glass' });
      else {
        w.put(w.L * 0.5, 0, 3.6, 3.3, 0.35, (o, l) =>
          rollerDoor(o, w.L * 0.5 - 1.7, w.L * 0.5 + 1.7, 0, 0, 3, { open: 0.5 }, l),
        );
        w.life(4);
      }
    }
    const B = S.face(k || a, 'b');
    B.life(8, { doors: 2 });
    if (k) {
      roofs(S, k, { solar: true, max: 7 });
      for (const e of 'lr') S.face(k, e).life(2, { doors: 0 });
    }
    if (!lod && u.top.k === 'fold') {
      const w = (a.x1 - a.x0) / P.n;
      for (let i = 0; i <= P.n; i++) {
        const x = clamp(a.x0 + i * w, a.x0 + 0.3, a.x1 - 0.3),
          z = q.z1 + 1.35;
        if (Math.abs(x - dx) > 1.8 && S.put(x, z, 0.4, 0.4, () => {})) {
          mb.use(P.wood, M.WOOD).cbox(x, 0, z, 0.22, u.y1 - 0.12, 0.22, 'xXzZ');
        }
      }
    }
    grounds(S, P, {
      door: dx,
      wide: 3.2,
      h1: r.pick([11, 19, 27]),
      sq: r.pick([5, 6]),
      bays: 0.3,
      bikes: 1,
      people: 5,
      border: 'metal',
      extra: () => {
        const z0 = q.z1 + 2.1,
          z1 = S.Z - 0.4;
        if (z1 - z0 > 2.3)
          S.some(
            { x0: q.x0, x1: q.x1, z0, z1 },
            clamp(Math.round(P.w / 9), 1, 5),
            3,
            2.3,
            (x, z) =>
              prop(
                mb,
                r.pick(['ss_stall_fruit', 'ss_stall_veg', 'ss_stall_flower', 'ss_stall_fish', 'ss_stall_house']),
                x,
                0,
                z,
              ),
            r,
          );
        S.some(
          { x0: q.x0, x1: q.x1, z0: q.z1 + 0.2, z1: S.Z - 0.3 },
          3,
          1.4,
          1,
          (x, z) => prop(mb, r.pick(['crates', 'crates_b', 'ss_crates', 'ss_trolley']), x, 0, z),
          r,
        );
      },
    });
  },
);

// ------------------------------------------------------------------------------------------------ 4 food hall in terraces
const terraces = make(
  {
    id: 'lr_terraces',
    zh: '退台美食馆',
    zones: { COMMERCIAL: 1, VERTICAL: 1, CBD: 0.8, MIXED: 0.7, WATERFRONT: 0.9, RESORT: 1, RES_HIGH: 0.6, TECH: 0.4 },
    w: [22, 72],
    d: [22, 70],
    floors: [2, 4],
    floorH: 4.1,
  },
  (b, r) => {
    const P = { ...paint(b, r), ...place(b, r, { F: [0.12, 0.2], fmin: 2.6, fmax: 9, lane: 0.4, D: [10, 44] }) },
      { q, w: W, d: D } = P,
      n = b.floors,
      e = r.chance(0.5) ? 1 : -1,
      sf = clamp((D - 7) / n, 1.8, 6) * r.f(0.75, 1),
      sx = clamp((W - 9) / n, 0, 7) * r.pick([0, 0.6, 1]),
      zig = r.chance(0.35),
      V = [],
      g = r.pick([M.CURTAIN_WARM, M.STORE_GLASS, M.WIN_RIBBON, M.CURTAIN_GRID]),
      rail = r.pick(['glass', 'glass', 'wall']);
    let c = { ...q };
    for (let i = 0; i < n; i++) {
      V.push(
        vol(c, i ? 4.2 + (i - 1) * 4 : 0, 4.2 + i * 4, {
          on: i ? 1 : 0,
          hex: i % 2 ? mixHex(P.hex, P.hex2, 0.35) : P.hex,
          roof: P.roof,
          mats: i ? { f: g, b: M.WIN_SMALL, l: zig ? g : M.WIN_SMALL, r: zig ? g : M.WIN_SMALL } : P.mat,
          bay: 3.2,
          floorH: 4,
          edge: i < n - 1 ? { kind: 'rail', rail, h: 1.1 } : { kind: 'coping', h: 0.6 },
        }),
      );
      const d = zig && i % 2 ? -e : e;
      c = cut(c, d > 0 ? sx : 0.3, d > 0 ? 0.3 : sx, 0.3, sf);
      if (c.x1 - c.x0 < 7) c.x1 = c.x0 + 7;
    }
    return Object.assign(P, { vols: V, sf, sx, e, zig, dx: lerp(q.x0 + 4, q.x1 - 4, r.f(0.3, 0.7)), fac: FAR.RIBBON });
  },
  (S, P, mb, lod) => {
    const { r, b } = S,
      { vols: V, q, dx, brand } = P,
      a = V[0],
      m = dx - a.x0,
      f = shops(S, a, 'f', { group: 'food', step: 9.5, keep: [[m - 1.8, m + 1.8]], front: 1.2, kind: undefined });
    f.entry(m, 2.6, 2.6, { hex: 0x55657e });
    f.board(m, 2.95, 3.3, 0.85, r.pick([57, 52, 49, 45]), { hex: brand[0] });
    for (const s of 'lr') {
      const L = b.flags & (s === 'l' ? BFLAG.SIDE_L : BFLAG.SIDE_R);
      if (L) shops(S, a, s, { group: 'food', front: 0.6, step: 9, goods: false });
      else S.face(a, s).life(4);
    }
    S.face(a, 'b').life(7, { doors: 2 });
    for (let i = 0; i < V.length - 1; i++) {
      const v = V[i],
        w = V[i + 1],
        y = v.y1,
        z0 = w.z1 + 0.15;
      terrace(S, { x0: v.x0 + 0.4, x1: v.x1 - 0.4, z0, z1: v.z1 - 0.35 }, y, { cover: r.chance(0.4) });
      const l = w.x0 - v.x0,
        h = v.x1 - w.x1,
        R = l > h ? { x0: v.x0 + 0.4, x1: w.x0 - 0.15 } : { x0: w.x1 + 0.15, x1: v.x1 - 0.4 };
      if (R.x1 - R.x0 > 1.8 && w.z1 - v.z0 > 5) {
        if (r.chance(0.6)) terrace(S, { ...R, z0: v.z0 + 0.4, z1: z0 - 0.3 }, y, {});
        else roofGarden(mb, R.x0, v.z0 + 0.5, R.x1, z0 - 0.4, y, r, lod);
      }
      const g = S.face(w, 'f');
      if (g.L > 6) {
        const c = lerp(3, g.L - 3, r.next());
        g.board(c, w.y0 + 2.9, 3.6, 0.8, 40 + r.i(0, 17), { hex: r.pick([brand[0], 0xf8f4ea, brand[1]]), lamps: true });
        g.bar(w.y1 - 0.24, w.y1 - 0.04, P.wood, 0.12);
      }
      for (const s of 'lrb') S.face(w, s).life(1, { doors: 0 });
    }
    const t = V[V.length - 1];
    roofs(S, t, {
      density: 0.3,
      solar: false,
      garden: false,
      max: 3,
      avoid: [{ x0: t.x0, x1: t.x1, z0: t.z1 - 2.9, z1: t.z1 }],
    });
    if (r.chance(0.6))
      nameBoard(S, mid(t), t.z1 - 0.9, t.y1, Math.min(t.x1 - t.x0 - 1, 8), { slot: r.pick([57, 59, 52, 45]) }, r, lod);
    grounds(S, P, {
      door: dx,
      h1: r.pick([57, 52, 49]),
      sq: r.pick([7, 8, 10]),
      bays: 0.15,
      people: 5,
      extra: () =>
        S.some(
          { x0: q.x0, x1: q.x1, z0: q.z1 + 1.4, z1: S.Z - 0.4 },
          1,
          3.8,
          Math.min(3.6, P.F - 1.9),
          (x, z) => {
            const d = Math.min(3.6, P.F - 1.9) / 2 - 0.1;
            if (d > 0.8) cafeTables(mb, x - 1.8, z - d, x + 1.8, z + d, 0, { hex: brand[0] }, r, lod);
          },
          r,
        ),
    });
  },
);

// ------------------------------------------------------------------------------------------------ 5 bowling and arcade hall
/** Bowling pin of height h standing at y. */
const pin = (S, x, y, z, h) => {
  const { mb, lod } = S,
    k = h / 10,
    P = [
      [1.02, 0],
      [1.6, 2.2],
      [1.72, 3.6],
      [1.45, 5],
      [0.9, 6.5],
      [0.72, 7.2],
      [0.76, 7.7],
      [0.98, 8.7],
      [0.8, 9.6],
      [0.3, 10],
    ].map(([a, c]) => [a * k, c * k]),
    n = lod > 1 ? 5 : lod ? 7 : 16;
  mb.use(0xf8f4ea, M.PLAIN);
  if (lod > 1) {
    lathe(mb, x, y, z, [P[0], P[2], P[5], P[7], P[9]], n);
    return;
  }
  lathe(mb, x, y, z, P, n);
  if (!lod) {
    mb.use(0xe5402f, M.PLAIN);
    for (const [a, c, u, v] of [
      [0.9, 0.79, 6.5, 6.85],
      [0.73, 0.75, 7.25, 7.6],
    ])
      mb.cyl(x, y + u * k, z, (a + 0.05) * k, (v - u) * k, n, { r1: (c + 0.05) * k, cap: false });
  }
};
const bowl = make(
  {
    id: 'lr_bowl',
    zh: '保龄球与电玩馆',
    zones: { COMMERCIAL: 0.8, VERTICAL: 0.8, MIXED: 0.6, RESORT: 0.6, WATERFRONT: 0.3, SUBURB: 0.15 },
    w: [24, 70],
    d: [22, 66],
    floors: [1, 3],
    floorH: 5,
  },
  (b, r) => {
    const P = { ...paint(b, r), ...place(b, r, { F: [0.13, 0.22], fmin: 2.8, fmax: 10, lane: 0.6 }) },
      { q, w: W, d: D } = P,
      H = 2 + b.floors * 4.4,
      e = r.chance(0.5) ? 1 : -1,
      tw = clamp(W * 0.26, 5, 9),
      kd = r.pick(['tower', 'front', 'corner']),
      z = q.z1 - 1.8;
    P.brand = r.pick([
      [0xe5522f, 0xf2d95c],
      [0x3f7fc9, 0xf2c33c],
      [0xd8688a, 0x6fc4d8],
      [0x35a3a8, 0xf2b33c],
      [0x6f62b8, 0xf2d95c],
    ]);
    const a = { ...q, z1: z },
      V = [vol(a, 0, H, { hex: P.hex, roof: P.roof, mats: r.pick([M.PLASTER, M.METAL_PANEL, M.CORRUGATED]) })],
      tx = kd === 'front' ? mid(q) + e * W * 0.12 : e > 0 ? q.x1 - tw / 2 - 0.4 : q.x0 + tw / 2 + 0.4;
    V.push(
      vol(
        { x0: tx - tw / 2, x1: tx + tw / 2, z0: kd === 'corner' ? q.z1 - tw : z, z1: q.z1 },
        0,
        H + (kd === 'tower' ? 4.6 : 1.8),
        { hex: P.brand[0], roof: P.roof },
      ),
    );
    if (kd === 'corner') V[1].z0 = z;
    return Object.assign(P, { vols: V, kd, H, tx, tw, e, z });
  },
  (S, P, mb, lod) => {
    const { r, b } = S,
      { q, H, tx, tw, e, brand, z } = P,
      [a, t] = P.vols,
      f = S.face(a, 'f'),
      g = S.face(t, 'f'),
      c = g.L / 2,
      u0 = t.x0 - a.x0,
      C = [P.hex2, brand[1], brand[0], 0x4fa3d8],
      neon = [0xff6fae, 0x6fd8ff, 0xffd86f];
    g.entry(c, 2.8, 2.6, { hex: brand[1], canopy: 1.5, canopyHex: brand[1] });
    const sh = Math.min(1.9, (g.L - 0.8) / 4);
    g.board(c, t.y1 - sh - 0.7, sh * 4, sh, r.pick([89, 82, 91]), { hex: 0xf8f4ea, d: 0.3 });
    if (t.y1 - sh - 0.7 - 3.6 > 2.6) g.plate(c, 3.75, Math.min(3, t.y1 - sh - 4.9, g.L - 1.4), 23, 0.2);
    if (!lod)
      g.run(() =>
        neonOutline(
          mb,
          [
            [0.25, 0.1, 0.06],
            [0.25, t.y1 - 0.25, 0.06],
            [g.L - 0.25, t.y1 - 0.25, 0.06],
            [g.L - 0.25, 0.1, 0.06],
          ],
          { hex: neon[b.seed % 3], r: 0.05 },
        ),
      );
    for (const [p, m, i] of [
      [0.5, u0 - 0.5, 0],
      [u0 + tw + 0.5, f.L - 0.5, 1],
    ]) {
      if (m - p < 2.4) continue;
      f.glass(p, m, 0.05, 3, { hex: brand[i], glass: 'display' });
      canopy(S, a.x0 + p, a.z1 + 0.02, a.x0 + m, a.z1 + 1.6, 3.3, {
        th: 0.4,
        hex: brand[1],
        fascia: brand[0],
        n: 1 + Math.round((m - p) / 7),
      });
      f.claim(p, m, 3.25, 3.75);
      mural(f, p + 0.1, m - 0.1, 4.2, H - 0.7, (b.seed + i) % 4, i ? [C[1], C[2], C[0], C[3]] : C);
    }
    for (const s of 'lr') {
      const w = S.face(a, s),
        L = w.L;
      if (r.chance(0.6)) mural(w, L * 0.2, L * 0.8, 2.2, H - 0.8, r.i(0, 3), C);
      w.life(3);
    }
    S.face(a, 'b').life(8, { doors: 2 });
    clad(f, 'bands', brand[0]);
    const ph = clamp(H * 0.85, 5.5, 9),
      px = clamp(tx - e * (tw / 2 + ph * 0.3 + 0.6), a.x0 + ph * 0.2 + 0.6, a.x1 - ph * 0.2 - 0.6),
      pz = z - ph * 0.2 - 0.8;
    mb.use(brand[1], M.PLAIN);
    if (lod < 2) mb.cyl(px, H, pz, ph * 0.17 + 0.3, 0.5, lod ? 7 : 16);
    pin(S, px, H + (lod > 1 ? 0 : 0.5), pz, ph);
    if (!lod) {
      mb.use(0x3f5a9a, M.PLAIN).sphere(px - e * ph * 0.34, H + ph * 0.13, pz + 0.1, ph * 0.13, 14, 9);
    }
    roofs(S, a, { avoid: [{ x0: px - ph * 0.52, x1: px + ph * 0.52, z0: pz - ph * 0.22, z1: z }], garden: false });
    grounds(S, P, {
      door: tx,
      wide: 3,
      h1: r.pick([89, 82]),
      sq: 23,
      sign: r.pick(['pole', 'totem', 'none']),
      bays: 0.4,
      bikes: 1,
      people: 4,
    });
  },
);

// ------------------------------------------------------------------------------------------------ 6 swimming and fitness, 7 racket hall
const swim = make(
  {
    id: 'lr_swim',
    zh: '玻璃游泳健身馆',
    zones: {
      RES_HIGH: 1.2,
      DANCHI: 1,
      MIXED: 0.6,
      CIVIC: 1,
      RESORT: 0.8,
      TECH: 1,
      COMMERCIAL: 0.3,
      CBD: 0.4,
      WATERFRONT: 0.4,
    },
    w: [24, 76],
    d: [22, 71],
    floors: [2, 3],
    floorH: 4.2,
  },
  (b, r) => {
    const P = { ...paint(b, r), ...place(b, r, { F: [0.16, 0.28], fmin: 3, fmax: 14, lane: 0.55, D: [10, 40] }) },
      { q, w: W, d: D } = P,
      e = r.chance(0.5) ? 1 : -1,
      H = b.floors * 3.6 + 0.6,
      aw = clamp(W * r.f(0.26, 0.38), 6, 18),
      kd = r.pick(['shed', 'wave', 'barrel', 'flat']),
      hall = e > 0 ? { ...q, x1: q.x1 - aw } : { ...q, x0: q.x0 + aw },
      wing =
        e > 0
          ? { ...q, x0: q.x1 - aw, z1: q.z1 - 1.6, z0: q.z0 + 0.6 }
          : { ...q, x1: q.x0 + aw, z1: q.z1 - 1.6, z0: q.z0 + 0.6 },
      hw = W - aw;
    const top = {
        shed: { k: 'shed', high: 'f', rise: clamp(D * 0.13, 1.4, 3.6), hex: P.roof, over: 0.7 },
        wave: { k: 'barrel', rise: clamp(D * 0.12, 1.5, 4), axis: 'x', hex: P.roof, wall: P.hex2, over: 0.6 },
        barrel: { k: 'barrel', rise: clamp(hw * 0.12, 1.5, 4), axis: 'z', hex: P.roof, wall: P.hex2, over: 0.7 },
      }[kd],
      fr = r.pick([M.CURTAIN_GRID, M.CURTAIN_BLUE, M.CURTAIN_FINS]);
    P.vols = [
      vol(hall, 0, H - (top ? 0.6 : -0.6), {
        hex: 0xb5d8f2,
        roof: P.roof,
        mats: { f: fr, b: M.WIN_BAND_BRICK, l: e > 0 ? fr : M.PLASTER, r: e > 0 ? M.PLASTER : fr },
        bay: 2.4,
        floorH: 3.4,
        ...(top ? { top } : {}),
      }),
      vol(wing, 0, H * 0.72 + r.f(0, 0.3) * H, {
        hex: P.hex,
        roof: P.roof,
        mats: { f: M.WIN_RIBBON, b: M.WIN_SMALL, l: M.WIN_RIBBON, r: M.WIN_RIBBON },
        bay: 3.2,
        floorH: 3.6,
      }),
    ];
    return Object.assign(P, { e, H, kd, hall: P.vols[0], wing: P.vols[1], fac: FAR.CURTAIN, hex: 0xb5d8f2 });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      { hall: a, wing: w, H, e, q, brand, kd } = P,
      f = S.face(a, 'f'),
      g = S.face(w, 'f'),
      L = f.L,
      n = Math.max(2, Math.round(L / 5)),
      m = g.L / 2,
      dx = w.x0 + m;
    // glass hall: base, posts or fins, a blue band with the name
    f.bar(0, 0.6, P.hex2, 0.1, M.TILE_SMALL);
    if (!lod)
      f.run(() => {
        for (let i = 0; i <= n; i++) {
          const x = clamp((L * i) / n, 0.2, L - 0.2);
          mb.use(P.kd === 'wave' ? P.wood : 0xf4f4f0, P.kd === 'wave' ? M.WOOD : M.PLAIN).box(
            x - 0.13,
            0.62,
            0,
            x + 0.13,
            a.y1 - 0.05,
            0.42,
            'xXyYZ',
          );
        }
      });
    f.claim(0, L, 0.6, a.y1);
    const sd = e > 0 ? 'l' : 'r',
      o = S.face(a, sd);
    o.bar(0, 0.6, P.hex2, 0.1, M.TILE_SMALL);
    o.life(2, { doors: 1 });
    g.entry(m, 2.6, 2.5, { hex: 0xf4f4f0, canopy: 1.5, canopyHex: brand[0] });
    g.board(m, Math.min(w.y1 - 1.5, 5.2), Math.min(4.4, g.L - 1), 1.05, r.pick([68, 78, 26]), { hex: brand[0] });
    for (const s of 'lr') if (s !== sd) S.face(w, s).life(3);
    for (const v of [a, w]) S.face(v, 'b').life(5, { doors: 1 });
    // slide: a tube that leaves the hall, turns over the wing and comes back
    if (r.chance(0.65) && a.y1 > w.y1 - 1 && w.x1 - w.x0 > 7.5) {
      const x = e > 0 ? a.x1 : a.x0,
        R = 2.1,
        zc = lerp(w.z0, w.z1, 0.35),
        top = w.y1 + 3.6;
      if (lod < 2) {
        const T = [];
        for (let i = 0; i <= (lod ? 10 : 26); i++) {
          const t = i / (lod ? 10 : 26),
            A = -HALF + t * TAU * 1.25;
          T.push([x + e * (2.9 + Math.cos(A) * R), top - t * 2.6, zc + Math.sin(A) * R]);
        }
        mb.use(brand[1] === 0xf8f4ea ? 0xf2b33c : brand[1], M.PLAIN).tube(T, 0.55, lod ? 5 : 10);
        mb.use(0xf4f4f0, M.PLAIN).cyl(x + e * 2.9, w.y1, zc, 0.16, 3.9, 7);
        if (!lod) spiralStair(mb, x + e * 2.9, zc, w.y1, 3.2, { r: 1.2 });
      }
      P.av = [{ x0: Math.min(x, x + e * 6), x1: Math.max(x, x + e * 6), z0: zc - 3, z1: zc + 3 }];
    }
    if (kd === 'flat') {
      const R = skylights(S, a, Math.max(2, Math.round(L / 6)), Math.max(2, Math.round((a.z1 - a.z0) / 6)), {
        w: 2.6,
        d: 2.6,
      });
      roofs(S, a, { avoid: R, max: 5, house: false, garden: false });
    }
    roofs(S, w, { avoid: P.av || [], house: !P.av, max: 6, garden: r.chance(0.5) });
    grounds(S, P, {
      door: dx,
      h1: 68,
      sq: 14,
      bays: 0.4,
      bikes: 1,
      people: 3,
      extra: () => {
        const z0 = q.z1 + 0.9,
          z1 = S.Z - 2.4,
          c = mid(a);
        if (P.F > 8 && r.chance(0.6))
          S.put(c, (z0 + z1) / 2, Math.min(L - 1, 14), z1 - z0, (x, z) => {
            const h = Math.min(L - 1, 14) / 2;
            S.area(x - h, z0, x + h, z1, 'wood');
            pool(S, x - h + 0.9, z0 + 0.7, x + h - 0.9, z1 - 0.7, 0, { hex: 0x7fd0ea });
          });
      },
    });
  },
);
const racket = make(
  {
    id: 'lr_racket',
    zh: '拱顶羽毛球乒乓馆',
    zones: {
      DANCHI: 1,
      MIXED: 0.7,
      CIVIC: 0.9,
      TECH: 0.8,
      RES_HIGH: 0.7,
      SUBURB: 0.3,
      COMMERCIAL: 0.25,
      WATERFRONT: 0.3,
    },
    w: [22, 76],
    d: [22, 71],
    floors: [1, 2],
    floorH: 5.4,
  },
  (b, r) => {
    const P = { ...paint(b, r), ...place(b, r, { F: [0.14, 0.26], fmin: 3, fmax: 14, lane: 0.55, D: [12, 46] }) },
      { q, w: W, d: D } = P,
      z = r.chance(0.55),
      fd = clamp(D * 0.18, 3.6, 7),
      H = 5 + b.floors * 1.1,
      a = { ...q, z1: q.z1 - fd },
      sp = z ? W : D - fd,
      n = clamp(Math.round(sp / r.f(9, 15)), 1, 5),
      V = [],
      rise = clamp((sp / n) * r.f(0.2, 0.3), 1.6, 4.6),
      c2 = r.chance(0.5) ? P.brand[0] : P.roof;
    P.roof = r.pick([0xa9c4d8, 0x9dbfa2, 0xc3ccd2, 0x8fb8c8, 0xd98b66, 0x7fb0a4]);
    for (let i = 0; i < n; i++) {
      const p = z
        ? { ...a, x0: lerp(a.x0, a.x1, i / n), x1: lerp(a.x0, a.x1, (i + 1) / n) }
        : { ...a, z0: lerp(a.z0, a.z1, i / n), z1: lerp(a.z0, a.z1, (i + 1) / n) };
      V.push(
        vol(p, 0, H, {
          hex: P.hex,
          roof: P.roof,
          mats: P.mat,
          top: {
            k: 'barrel',
            axis: z ? 'z' : 'x',
            rise,
            hex: i % 2 ? mixHex(P.roof, c2, 0.4) : P.roof,
            wall: mixHex(P.hex, 0xffffff, 0.4),
            over: 0.35,
            ribs: 3,
            gut: 1,
          },
        }),
      );
    }
    const fw = r.chance(0.6) ? W : W * 0.66,
      fx = r.chance(0.5) ? q.x0 : q.x1 - fw;
    V.push(vol({ x0: fx, x1: fx + fw, z0: a.z1, z1: q.z1 }, 0, 3.8, { hex: P.hex2, roof: 0xc3ccd2, mats: P.mat }));
    return Object.assign(P, { vols: V, n, z, H, front: V[n], rise, fac: FAR.PLAIN });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      { vols: V, n, z, H, front: f0, q, brand, rise } = P,
      f = S.face(f0, 'f'),
      m = clamp(f.L * r.pick([0.25, 0.5, 0.75]), 2.4, f.L - 2.4),
      dx = f0.x0 + m;
    f.entry(m, 2.6, 2.4, { hex: brand[0], canopy: 1.6, canopyHex: P.wood });
    f.glass(0.5, m - 2, 0.05, 2.7, { hex: 0xf4f4f0 });
    f.glass(m + 2, f.L - 0.5, 0.05, 2.7, { hex: 0xf4f4f0 });
    f.bar(3.0, 3.3, brand[0], 0.08);
    for (const s of 'lr') S.face(f0, s).life(1, { doors: 0 });
    for (let i = 0; i < n; i++) {
      const v = V[i],
        w = S.face(v, 'f');
      if (z && !lod)
        w.run(() => {
          mb.use(brand[i % 2], M.PLAIN);
          void rise;
          disc(mb, w.L / 2, H + rise * 0.42, 0.03, rise * 0.26, 18);
          mb.use(0xf8f6f0, M.PLAIN);
          disc(mb, w.L / 2, H + rise * 0.42, 0.055, rise * 0.17, 18);
        });
      if (w.L > 4 && H > 4.6) {
        const y = Math.max(f0.y1 + 0.95, H - 1.2);
        if (H - y > 0.6) w.glass(0.8, w.L - 0.8, y, H - 0.12, { hex: 0xf4f4f0, glass: 0xcfe3ee });
      }
      for (const s of 'lr') {
        const u = S.face(v, s);
        if (u.L > 4) {
          const k = Math.max(1, Math.round(u.L / 4.5));
          u.row(k, H - 1.5, Math.min(2.8, u.L / k - 1), 1.05, { kind: 'fixed', nx: 2, sill: false });
          u.life(2, { doors: i % 2 ? 0 : 1 });
        }
      }
      const B = S.face(v, 'b');
      B.row(Math.max(1, Math.round(B.L / 5)), H - 1.5, 2.4, 1.05, { kind: 'fixed', nx: 2, sill: false });
      B.life(3, { doors: i ? 0 : 1 });
    }
    if (r.chance(0.5)) terrace(S, cut(f0, 0.4, 0.4, 0.3, 0.35), f0.y1, { cover: true });
    else roofs(S, f0, { density: 0.5, house: false, big: false, max: 6 });
    grounds(S, P, { door: dx, h1: 68, sq: 23, bays: 0.6, bikes: 1, people: 3 });
    void q;
  },
);

// ------------------------------------------------------------------------------------------------ 8 furniture or car showroom
/** Furniture on a show room floor. */
const rooms = (S, x0, x1, d) => (mb, y) => {
  const q = S.q;
  for (let x = x0 + 1.4; x < x1 - 1.4; x += q.f(2.6, 3.6)) {
    const c = q.pick([0xe07850, 0x5f9fb8, 0xf2c36a, 0x8fb07a, 0xd8a0a8, 0xf4f1ea]),
      z = -q.f(1.2, Math.max(1.4, d - 1.4));
    if (q.chance(0.6)) {
      mb.use(c, M.PLAIN)
        .cbox(x, y, z, 1.9, 0.42, 0.8)
        .cbox(x, y + 0.42, z - 0.32, 1.9, 0.4, 0.16);
      mb.use(0xf2ead8, M.PLAIN).cbox(x, y + 0.02, z + 0.95, 2.1, 0.03, 0.9, 'Y');
    } else {
      mb.use(S.P.wood, M.WOOD).cbox(x, y + 0.7, z, 1.6, 0.06, 0.8, 'xXyYzZ');
      for (const e of [-0.7, 0.7]) mb.cbox(x + e, y, z, 0.06, 0.7, 0.6, 'xXzZ');
    }
    mb.use(0xffe9b8, M.EMISSIVE, 150).cbox(x + 0.2, y + 2.3, z, 0.42, 0.22, 0.42, 'xXyYzZ');
  }
};
const showrooms = make(
  {
    id: 'lr_showroom',
    zh: '家具与汽车展厅',
    zones: { MIXED: 1, COMMERCIAL: 0.8, CBD: 0.7, SUBURB: 0.35, VERTICAL: 0.4, TECH: 0.3, WATERFRONT: 0.4 },
    w: [22, 74],
    d: [20, 68],
    floors: [2, 4],
    floorH: 4.6,
  },
  (b, r) => {
    const P = { ...paint(b, r), ...place(b, r, { F: [0.13, 0.24], fmin: 2.8, fmax: 11, lane: 0.55, D: [10, 42] }) },
      { q, w: W, d: D } = P,
      cars = r.chance(0.45),
      n = b.floors,
      H = 4.6 + (n - 1) * 4.4,
      inn = 1.1,
      kd = r.pick(['frame', 'frame', 'step', 'band']),
      V = [],
      h = 4.6,
      e = r.chance(0.5) ? 1 : -1,
      bd = D > 22 ? D * 0.3 : 0,
      a = { ...q, z0: q.z0 + bd, z1: q.z1 - (kd === 'frame' ? inn : 0) },
      up = kd === 'step' && W > 17 ? (e > 0 ? { ...a, x1: a.x1 - W * 0.32 } : { ...a, x0: a.x0 + W * 0.32 }) : a;
    V.push(
      vol(a, 0, h, { hex: P.hex2, roof: P.roof, mats: P.mat, edge: { kind: 'rail', rail: 'glass', h: 1.1 } }),
      vol(up, h, H, {
        on: 1,
        hex: P.hex,
        roof: P.roof,
        mats: {
          f: M.STORE_GLASS,
          b: M.PLASTER,
          l: e > 0 ? M.PLASTER : M.WIN_RIBBON,
          r: e > 0 ? M.WIN_RIBBON : M.PLASTER,
        },
        bay: 3.4,
        floorH: 4.4,
      }),
    );
    if (kd === 'frame') {
      const t = 0.7;
      V.push(
        vol({ x0: a.x0, x1: a.x0 + t, z0: a.z1, z1: q.z1 }, 0, H, {
          hex: P.brand[0],
          roof: P.roof,
          edge: false,
          fr: 1,
        }),
        vol({ x0: a.x1 - t, x1: a.x1, z0: a.z1, z1: q.z1 }, 0, H, {
          hex: P.brand[0],
          roof: P.roof,
          edge: false,
          fr: 1,
        }),
        vol({ ...a, z0: a.z1, z1: q.z1 }, H, H + 1.5, { on: 1, hex: P.brand[0], roof: P.roof, edge: false, fr: 1 }),
      );
      V[1].edge = { kind: 'plain', h: 0.9 };
    }
    if (bd)
      V.push(
        vol({ ...q, z1: q.z0 + bd, x0: q.x0 + 0.5, x1: q.x1 - 0.5 }, 0, h + 1.2, {
          hex: P.hex2,
          roof: 0xc3ccd2,
          mats: M.METAL_PANEL,
          bk: 1,
        }),
      );
    return Object.assign(P, { vols: V, cars, kd, h, H, e, a: V[0], up: V[1], fac: FAR.RIBBON });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      { a, up, q, h, H, kd, cars, brand } = P,
      W = a.x1 - a.x0,
      m = lerp(0.3, 0.7, r.next()) * W,
      dx = a.x0 + m,
      ed = kd === 'frame' ? 0.9 : 0.4,
      [f, R] = openWall(S, a, 'f', (s, t) =>
        gapsOf(
          [
            [-1, s + ed],
            [m - 1.7, m + 1.7],
            [t - ed, 99],
          ],
          s,
          t,
        ),
      ),
      d = clamp((a.z1 - a.z0) * 0.5, 3, 7);
    f.entry(m, 2.6, 2.6, { hex: 0x55657e, canopy: kd === 'frame' ? 0 : 1.4, over: 0.3 });
    f.board(m, 3.35, 3.1, 0.75, cars ? r.pick([115, 123]) : 32, { hex: brand[0] });
    for (const [s, t] of R)
      showroom(S, f, s, t, h, d, { floor: cars ? 0xe9ecee : 0xd9b88c, inside: cars ? undefined : rooms(S, s, t, d) });
    if (cars)
      for (const [s, t] of R) {
        const n = Math.floor((t - s - 0.6) / 3.1),
          y = 0.12;
        for (let i = 0; i < n; i++)
          prop(
            mb,
            r.weighted(...NEW),
            a.x0 + s + 0.3 + ((i + 0.5) * (t - s - 0.6)) / n,
            y,
            a.z1 - 3,
            r.f(0.3, 0.7),
            1,
            r.i(1, 999),
          );
      }
    const g = S.face(up, 'f'),
      N = Math.max(2, Math.round(g.L / 3.4));
    for (let k = 0; k < S.b.floors - 1; k++) g.bar(h + k * 4.4 + (k ? -0.25 : 0.02), h + k * 4.4 + 0.3, P.hex, 0.14);
    if (!lod)
      g.run(() => {
        for (let i = 1; i < N; i++) {
          const x = (g.L * i) / N;
          mb.use(i % 3 ? 0xf4f4f0 : P.wood, M.PLAIN).box(
            x - 0.07,
            h + 0.35,
            0,
            x + 0.07,
            H - 0.1,
            kd === 'band' ? 0.7 : 0.32,
            'xXyYZ',
          );
        }
      });
    if (kd === 'frame') {
      const t = P.vols.find((v) => v.fr && v.y0 > 1),
        w = S.face(t, 'f');
      w.board(w.L * 0.5, t.y0 + 0.18, 4.6, 1.12, cars ? 123 : 32, { hex: 0xf8f4ea, d: 0.12 });
    } else {
      nameBoard(S, mid(up), up.z1 - 0.8, H, Math.min(up.x1 - up.x0 - 2, 8), { slot: cars ? 115 : 32 }, r, lod);
    }
    if (kd === 'step') {
      const x0 = up.x0 > a.x0 + 1 ? a.x0 + 0.5 : up.x1 + 0.4,
        x1 = up.x0 > a.x0 + 1 ? up.x0 - 0.4 : a.x1 - 0.5;
      if (cars) {
        deck(S, { x0, x1, z0: a.z0 + 0.5, z1: a.z1 - 0.5 }, h, 0xd9dee2, M.CONCRETE);
        const n = Math.floor((x1 - x0) / 3);
        for (let i = 0; i < n; i++)
          prop(mb, r.weighted(...NEW), x0 + ((i + 0.5) * (x1 - x0)) / n, h + 0.08, a.z1 - 3.4, 0.35);
      } else terrace(S, { x0, x1, z0: Math.max(a.z0 + 0.5, a.z1 - 9), z1: a.z1 - 0.4 }, h, { cover: true });
    }
    for (const v of [a, up])
      for (const s of 'lr') {
        const w = S.face(v, s);
        w.life(2, { doors: v === a ? 1 : 0 });
        if (v === up && w.L > 8) w.board(w.L / 2, H - 1.8, 4.4, 1.1, cars ? 115 : 32, { hex: brand[0] });
      }
    const k = P.vols.find((v) => v.bk);
    if (k) {
      const w = S.face(k, 'b');
      w.put(w.L * 0.3, 0, 4, 3.7, 0.35, (o, l) =>
        rollerDoor(o, w.L * 0.3 - 1.8, w.L * 0.3 + 1.8, 0, 0, 3.5, { open: 0.6 }, l),
      );
      w.life(5);
      for (const s of 'lr') S.face(k, s).life(2);
      roofs(S, k, { house: false, max: 6 });
    } else S.face(a, 'b').life(6, { doors: 2 });
    roofs(S, up, { avoid: [{ x0: up.x0, x1: up.x1, z0: up.z1 - 2.9, z1: up.z1 }] });
    grounds(S, P, {
      door: dx,
      wide: 3,
      h1: cars ? 115 : 32,
      sq: cars ? 24 : 27,
      bays: cars ? 0 : 0.6,
      bikes: cars ? 0.2 : 0.8,
      seats: cars ? 0 : 2,
      trees: cars ? 0.5 : 1,
      extra: () => {
        if (cars && P.F > 5.6)
          S.some(
            { x0: q.x0, x1: q.x1, z0: q.z1 + 0.5, z1: S.Z - 0.4 },
            clamp(Math.floor(P.w / 7), 1, 5),
            2.6,
            4.8,
            (x, z) => {
              prop(mb, r.weighted(...NEW), x, 0, z, 0.06);
            },
            r,
          );
      },
    });
  },
);

// ------------------------------------------------------------------------------------------------ 9 wedding and banquet hall
const wedding = make(
  {
    id: 'lr_wedding',
    zh: '婚礼宴会花园',
    zones: {
      RESORT: 1.3,
      COMMERCIAL: 0.5,
      MIXED: 0.6,
      WATERFRONT: 0.5,
      SUBURB: 0.3,
      CBD: 0.3,
      VERTICAL: 0.2,
      CIVIC: 0.2,
    },
    w: [28, 76],
    d: [26, 71],
    floors: [1, 3],
    floorH: 4.4,
    int: [0.25, 1],
  },
  (b, r) => {
    const P = { ...paint(b, r) };
    P.hex = vary(r, r.pick([0xf6f4ee, 0xf6ecd8, 0xf4e6e0, 0xeaf0f2, 0xf2e4d0]), 0.03);
    P.green = true;
    P.brand = r.pick([
      [0xd8a0a8, 0xf8f4ea],
      [0x8fb0c8, 0xf2e0b0],
      [0xc9a868, 0xf8f4ea],
      [0x7fa890, 0xf8f4ea],
    ]);
    Object.assign(P, place(b, r, { F: [0.12, 0.2], fmin: 3.2, fmax: 11, lane: 0.4 }));
    const { q, w: W, d: D } = P,
      e = r.chance(0.5) ? 1 : -1,
      hd = clamp(D * 0.46, 9, 20),
      H = 1 + b.floors * 3.9,
      tile = r.pick(TILES),
      cw = clamp(W * 0.24, 6.5, 10.5),
      cl = clamp(D * 0.62, 11, 22),
      ck = r.pick(['steep', 'steep', 'round', 'hip']),
      kd = r.pick(['mansard', 'hip', 'flat']);
    const h = { x0: q.x0, x1: q.x1, z0: q.z0, z1: q.z0 + hd };
    const ch = e > 0 ? { x0: q.x1 - cw, x1: q.x1 } : { x0: q.x0, x1: q.x0 + cw },
      big = D - hd > 9.5;
    const hall = big ? h : e > 0 ? { ...h, x1: q.x1 - cw - 1.5 } : { ...h, x0: q.x0 + cw + 1.5 },
      c0 = big ? q.z0 + hd : q.z0;
    P.roof = kd === 'flat' ? P.roof : tile;
    const V = [
      vol(hall, 0, H, {
        hex: P.hex,
        roof: P.roof,
        mats: { f: M.WIN_ARCH, b: M.WIN_SMALL, l: M.WIN_PUNCHED, r: M.WIN_PUNCHED },
        bay: 3.4,
        floorH: 3.9,
        ...(kd === 'mansard'
          ? { top: { k: 'mansard', rise: 2.6, inset: 1.3, hex: tile, dormers: 'f' } }
          : kd === 'hip'
            ? { top: { k: 'hip', rise: clamp(hd * 0.24, 2.4, 4.4), over: 0.7, hex: tile } }
            : { edge: { kind: 'cornice', h: 0.9 } }),
      }),
    ];
    const cz1 = Math.min(q.z1, c0 + cl),
      H2 = 5.4;
    V.push(
      vol({ ...ch, z0: c0, z1: cz1 }, 0, H2, {
        hex: mixHex(P.hex, 0xffffff, 0.4),
        roof: tile,
        mats: M.PLASTER,
        top:
          ck === 'round'
            ? { k: 'barrel', axis: 'z', rise: cw * 0.42, hex: tile, over: 0.4 }
            : ck === 'hip'
              ? { k: 'hip', rise: cw * 0.55, over: 0.5, hex: tile }
              : { k: 'gable', axis: 'z', rise: cw * r.f(0.75, 1), over: 0.45, hex: tile, mat: M.ROOF_SHINGLE },
      }),
    );
    const gd = {
      x0: big && e < 0 ? q.x0 + cw : hall.x0,
      x1: big && e > 0 ? q.x1 - cw : hall.x1,
      z0: q.z0 + hd,
      z1: q.z1,
    };
    return Object.assign(P, { vols: V, kd, ck, e, H, gd, cw, tile, fac: FAR.PUNCHED, dx: mid(gd), wed: 1 });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      { gd, H, e, brand, ck, cw, tile, dx, q } = P,
      [a, c] = P.vols,
      f = S.face(a, 'f'),
      g = S.face(c, 'f'),
      m = clamp(dx - a.x0, 2.5, f.L - 2.5),
      k = cw / 2;
    // colonnade in front of the hall
    const w0 = gd.x0 - a.x0 + 0.6,
      w1 = gd.x1 - a.x0 - 0.6,
      y = 3.7;
    f.entry(m, 2.8, 2.7, { hex: 0xf4f0e6 });
    for (const [p, t] of [
      [w0, m - 2],
      [m + 2, w1],
    ])
      if (t - p > 1.4) f.glass(p, t, 0.3, 3, { hex: 0xf6f2e8, glass: 0xf2e6cc });
    if (gd.z1 - gd.z0 > 5) {
      canopy(S, gd.x0 + 0.4, a.z1 + 0.02, gd.x1 - 0.4, a.z1 + 2.6, y, {
        th: 0.45,
        hex: 0xf6f2e8,
        col: 0xf8f4ea,
        n: clamp(Math.round((gd.x1 - gd.x0) / 3), 3, 12),
      });
      f.claim(w0 - 0.4, w1 + 0.4, y - 0.05, y + 0.5);
    }
    f.board(m, y + 0.9, 4, 0.95, 76, { hex: brand[0], d: 0.12 });
    for (const s of 'lr') {
      S.face(a, s).life(2);
    }
    S.face(a, 'b').life(6, { doors: 2 });
    // chapel: doors, tall window, spire or cross-free finial, side windows
    g.put(k, 0, 2.6, 3.3, 0.3, (o, l) => {
      if (l > 1) return;
      windowGeo(o, k, 0.02, 0, 2.2, 3, { kind: 'arch', trim: brand[0], sill: false, glass: 0xf2e6cc, nx: 2, ny: 3 }, l);
    });
    if (!lod && ck !== 'hip')
      g.run(() => {
        const y0 = 4.1,
          h = ck === 'steep' ? c.top.rise * 0.55 + 1 : 2.2;
        mb.use(0xf4f4f0, M.PLAIN).box(k - 0.75, y0, 0, k + 0.75, y0 + h, 0.12, 'xXyY');
        sashes(mb, k - 0.75, y0, k + 0.75, y0 + h);
      });
    g.claim(k - 1, k + 1, 3.6, 5.4);
    for (const s of 'lr') {
      const w = S.face(c, s),
        n = Math.max(1, Math.round(w.L / 2.8));
      w.row(n, 1.2, 0.95, 2.9, { kind: 'arch', trim: brand[1], sill: false });
      if (r.chance(0.5)) w.life(1, { doors: 0 });
    }
    const top = c.y1 + c.top.rise;
    if (lod < 2) {
      const z = ck === 'steep' ? c.z1 - 1.6 : (c.z0 + c.z1) / 2;
      mb.use(0xf8f4ea, M.PLASTER).cbox(mid(c), top - 1.1, z, 1.5, 2.9, 1.5, 'xXzZ');
      mb.use(tile, M.ROOF_SHINGLE).cyl(mid(c), top + 1.8, z, 1.3, 3.4, lod ? 4 : 8, {
        r1: 0.02,
        capBottom: true,
        cap: false,
        a0: Math.PI / 4,
        a1: Math.PI / 4 + TAU,
      });
      if (!lod) mb.use(0xe8c86a, M.PLAIN).sphere(mid(c), top + 5.3, z, 0.16, 8, 6);
    }
    if (P.kd === 'flat') {
      terrace(S, { x0: a.x0 + 0.6, x1: a.x1 - 0.6, z0: Math.max(a.z0 + 1, a.z1 - 7), z1: a.z1 - 0.5 }, a.y1, {
        hex: 0xd9c8a8,
        cover: true,
      });
      roofs(S, { ...a, z1: Math.max(a.z0 + 2, a.z1 - 7.3) }, { max: 5 });
    }
    // garden: path, basin with a jet, rose arch, white chairs, topiary
    const gw = gd.x1 - gd.x0,
      gl = gd.z1 - gd.z0 - 3,
      cz = gd.z0 + 3 + gl / 2;
    if (gl > 3) {
      S.area(gd.x0, gd.z0, gd.x1, S.Z, 'grass', 0xa6d27c);
      S.area(dx - 1.8, gd.z0, dx + 1.8, S.Z, 'stone');
      const side = -e,
        px = dx + side * (gw * 0.25 + 0.9),
        pw = Math.min(gw / 2 - 2.8, 8),
        pl = Math.min(gl - 0.8, 7);
      S.claim(dx - 1.7, gd.z0, dx + 1.7, S.Z);
      if (pw > 2.4 && pl > 2)
        S.put(px, cz, pw + 0.6, pl + 0.6, (x, z) => {
          pool(S, x - pw / 2, z - pl / 2, x + pw / 2, z + pl / 2, 0, { hex: 0x8fd0e6 });
          if (lod < 2 && pw > 3.4 && pl > 3.4) prop(mb, 'park_jet', x, 0.05, z);
        });
      const ax = dx - side * (gw * 0.25 + 0.9),
        n = Math.min(4, Math.floor(gl / 1.4));
      if (gw / 2 > 4.4)
        S.put(ax, cz, 4, Math.min(gl - 0.4, 8), (x, z) => {
          const z0 = z - Math.min(gl - 0.4, 8) / 2 + 0.6;
          S.area(x - 2, z - 4, x + 2, z + 4, 'wood', 0xe6d6ba);
          if (lod < 2) {
            mb.use(0xf8f4ea, M.PLAIN);
            const T = Array.from({ length: lod ? 5 : 11 }, (_, i) => {
              const A = (Math.PI * i) / (lod ? 4 : 10);
              return [x + Math.cos(A) * 1.3, 0.05 + 1.5 * (i % (lod ? 4 : 10) ? 1 : 0) + Math.sin(A) * 1.3, z0];
            });
            mb.tube(T, 0.07, 5);
          }
          if (!lod) {
            const q2 = S.q;
            for (let i = 0; i < 9; i++) {
              const A = (Math.PI * i) / 8;
              lump(mb, x + Math.cos(A) * 1.32, 1.6 + Math.sin(A) * 1.3, z0, 0.32, 0.3, 0.3, {
                low: 0x7fb870,
                top: q2.pick([0xf7c6d6, 0xf2a9c0, 0xf8f4ea]),
                seg: 6,
                rings: 3,
              });
            }
            mb.use(0xf8f6f0, M.PLAIN);
            for (let i = 0; i < n; i++)
              for (const u of [-1.4, -0.8, 0.8, 1.4]) {
                const Z = z0 + 1.4 + i * 1.1;
                mb.cbox(x + u, 0, Z, 0.4, 0.45, 0.4).box(x + u - 0.2, 0.45, Z + 0.15, x + u + 0.2, 0.9, Z + 0.2);
              }
          }
        });
      S.some(
        { x0: gd.x0 + 0.5, x1: gd.x1 - 0.5, z0: gd.z0 + 3, z1: S.Z - 0.5 },
        6,
        1.3,
        1.3,
        (x, z) => prop(mb, r.pick(['park_topiary', 'flowerbed', 'bush_a', 'park_sculpt']), x, 0, z, 0, r.f(0.6, 0.9)),
        r,
      );
    }
    grounds(S, P, {
      door: dx,
      h1: 76,
      sq: 9,
      sign: r.pick(['none', 'totem']),
      bays: 0.2,
      bikes: 0.2,
      people: 2,
      border: r.pick(['hedge', 'plaster', 'bars', 'hedge']),
    });
    void q;
    void H;
  },
);
const sashes = (mb, x0, y0, x1, y1) =>
  sash(mb, x0, y0, x1, y1, 0.12, {
    t: 0.07,
    rec: 0.05,
    nx: 2,
    ny: Math.max(2, Math.round((y1 - y0) / 0.9)),
    hex: 0xf4f4f0,
    glass: 0xf2dcb8,
  });

// ------------------------------------------------------------------------------------------------ 10 live house and studios
const studio = make(
  {
    id: 'lr_studio',
    zh: '现场音乐与录音棚',
    zones: { VERTICAL: 0.9, COMMERCIAL: 0.8, MIXED: 0.7, WATERFRONT: 0.6, TECH: 0.3, CBD: 0.3 },
    w: [22, 60],
    d: [20, 56],
    floors: [2, 4],
    floorH: 3.8,
  },
  (b, r) => {
    const P = {
        ...paint(b, r),
        ...place(b, r, { F: [0.14, 0.24], fmin: 3, fmax: 10, lane: 0.6, W: [12, 54], D: [9, 38] }),
      },
      { q, w: W, d: D } = P,
      n = b.floors,
      e = r.chance(0.5) ? 1 : -1,
      dk = r.pick([0x6f7f98, 0x7a7f98, 0x6a8a94, 0x8a7288, 0x75839a]),
      V = [];
    P.brand = r.pick([
      [0xe5522f, 0xf2d95c],
      [0x5b6fb5, 0xff9ac0],
      [0x35a3a8, 0xf2d95c],
      [0xd8688a, 0x9fe0e6],
    ]);
    P.hex = vary(r, dk, 0.04);
    const C = [P.hex, P.hex2, P.brand[0], mixHex(P.hex2, 0xffffff, 0.4), P.brand[1] === 0xf2d95c ? 0xe9d9a0 : P.hex2],
      T = [M.CORRUGATED, M.METAL_PANEL, M.PLASTER, M.BRICK, M.WOOD];
    V.push(
      vol({ ...q, z1: q.z1 - 1.4 }, 0, 4.6, {
        hex: P.hex,
        roof: P.roof,
        mats: M.METAL_PANEL,
        edge: { kind: 'rail', rail: 'bars', h: 1.1 },
      }),
    );
    let y = 4.6;
    const s = V[0];
    for (let i = 1; i < n; i++) {
      const w = W * r.f(0.5, 0.72),
        d = (D - 1.4) * r.f(0.58, 0.82),
        l = (i % 2 ? e : -e) > 0,
        x0 = l ? q.x0 + r.f(0.1, 0.1 + W * 0.06) : q.x1 - w - r.f(0.1, 0.1 + W * 0.06),
        z1 = i === 1 ? q.z1 - r.f(0.1, 0.7) : s.z1 - r.f(0.4, 2.4),
        p = V[i - 1],
        h = i === 1 ? 3.7 : 3.6;
      V.push(
        vol({ x0, x1: x0 + w, z0: z1 - d, z1 }, y, y + h, {
          hex: C[i % 5],
          roof: P.roof,
          mats: T[(i + b.seed) % 5],
          edge: { kind: i === n - 1 ? 'coping' : 'plain', h: 0.7 },
        }),
      );
      y += h;
      void p;
    }
    return Object.assign(P, { vols: V, e, dx: lerp(q.x0 + 3.4, q.x1 - 3.4, r.pick([0.2, 0.5, 0.8])) });
  },
  (S, P, mb, lod) => {
    const { r, b } = S,
      { vols: V, q, dx, brand, e } = P,
      a = V[0],
      f = S.face(a, 'f'),
      m = dx - a.x0,
      fr = V[1] && V[1].z1 > a.z1;
    f.entry(m, 2.2, 2.5, { hex: brand[0] });
    f.board(m, 2.85, Math.min(5, f.L * 0.4), 1.15, r.pick([80, 88, 84, 86]), { hex: 0xf8f4ea, d: 0.2 });
    if (!lod)
      f.run(() =>
        neonOutline(
          mb,
          [
            [m - 1.5, 0.1, 0.22],
            [m - 1.5, 2.75, 0.22],
            [m + 1.5, 2.75, 0.22],
            [m + 1.5, 0.1, 0.22],
          ],
          { hex: 0xff6fae },
        ),
      ); // posters, café window
    const PO = (x, y, i) =>
      f.put(x, y, 1.02, 1.42, 0.06, (o, l) => {
        if (l) return;
        o.use([0xf2d95c, 0xf28ab0, 0x7fd0e0, 0xf4f1ea, 0xef8a4a][i % 5], M.PLAIN).box(
          x - 0.48,
          y,
          0,
          x + 0.48,
          y + 1.36,
          0.03,
          'xXyYZ',
        );
        o.sign('s', (b.seed + i * 5) % 32, x, y + 0.82, 0.055, 0.86, 0.86);
      });
    f.glass(...(m > f.L / 2 ? [0.6, Math.min(m - 2.2, 6.6)] : [Math.max(m + 2.2, f.L - 6.6), f.L - 0.6]), 0.5, 2.9, {
      hex: P.wood,
      glass: 'store',
    });
    for (let i = 0; i < 14; i++) PO(0.9 + i * 1.12 + (f.L > 20 ? 1.6 : 0), 0.7, i);
    f.bar(4.1, 4.4, brand[1], 0.1);
    if (fr && lod < 2)
      for (const x of [V[1].x0 + 0.3, V[1].x1 - 0.3])
        S.put(x, q.z1 - 0.35 - 0.3, 0.5, 0.5, () => {
          if (!lod) mb.use(brand[0], M.PLAIN).cyl(x, 0, q.z1 - 0.65, 0.14, 4.6, 8, { cap: false });
        });
    V.slice(1).forEach((v, i) => {
      const g = S.face(v, 'f'),
        k = (i + b.seed) % 4,
        y = v.y0;
      if (k === 0) {
        g.glass(0.7, g.L - 0.7, y + 0.6, y + 2.9, { hex: 0xf4f4f0, glass: 0xf2e6cc });
      } else if (k === 1) {
        for (let j = 0; j < 4; j++)
          g.win(1.5 + (j * (g.L - 3)) / 3, y + 0.9 + (j % 2) * 0.6, 1.3, 1.3, {
            kind: 'round',
            trim: brand[1],
            sill: false,
          });
      } else if (k === 2) {
        g.board(g.L * 0.5, y + 1.3, Math.min(7, g.L - 1.4), 1.6, r.pick([80, 88, 84]), { hex: brand[0], d: 0.2 });
      } else mural(g, 0.6, g.L - 0.6, y + 0.5, v.y1 - 0.4, 1 + (b.seed % 3), [0xf4f1ea, brand[0], brand[1], 0x5fa8c8]);
      for (const s of 'lr') {
        const w = S.face(v, s);
        w.row(Math.max(1, Math.round(w.L / 4.5)), y + 1, 1.6, 1.3, { kind: 'fixed', sill: false });
        w.life(1, { doors: 0 });
      }
      S.face(v, 'b').life(4, { doors: 0, win: 2 });
    });
    for (const s of 'lr') {
      const w = S.face(a, s);
      if (r.chance(0.5))
        mural(w, 1, w.L * 0.6, 0.6, 4, r.i(0, 3), [mixHex(P.hex, 0xffffff, 0.5), brand[0], brand[1], 0x5fa8c8]);
      w.life(3);
    }
    S.face(a, 'b').life(6, { doors: 2 });
    if (V.length > 1) {
      const v = V[1],
        R = v.x0 - a.x0 > a.x1 - v.x1 ? { x0: a.x0 + 0.5, x1: v.x0 - 0.3 } : { x0: v.x1 + 0.3, x1: a.x1 - 0.5 };
      terrace(S, { ...R, z0: a.z0 + 1.5, z1: a.z1 - 0.4 }, a.y1, { cover: r.chance(0.4) });
    }
    const t = V[V.length - 1];
    roofs(S, t, { density: 0.6, max: 8, garden: false, avoid: [{ x0: t.x0, x1: t.x1, z0: t.z1 - 2.8, z1: t.z1 }] });
    if (r.chance(0.6)) nameBoard(S, mid(t), t.z1 - 0.8, t.y1, Math.min(7, t.x1 - t.x0 - 1), { slot: 80 }, r, lod);
    void e;
    grounds(S, P, {
      door: dx,
      h1: 88,
      sq: 21,
      bays: 0.1,
      bikes: 1,
      people: 5,
      border: r.pick(['mesh', 'metal', 'block']),
    });
  },
);

// ------------------------------------------------------------------------------------------------ 11 day-care and senior centre with roof garden
const care = make(
  {
    id: 'lr_care',
    zh: '日托与长者中心',
    zones: { DANCHI: 1.1, RES_HIGH: 0.9, CIVIC: 0.8, MIXED: 0.6, SUBURB: 0.4, TECH: 0.2, RESORT: 0.2, VERTICAL: 0.3 },
    w: [24, 74],
    d: [22, 70],
    floors: [1, 3],
    floorH: 3.7,
  },
  (b, r) => {
    const P = { ...paint(b, r) };
    P.green = true;
    Object.assign(P, place(b, r, { F: [0.13, 0.22], fmin: 3, fmax: 12, lane: 0.5 }));
    const { q, w: W, d: D } = P,
      e = r.chance(0.5) ? 1 : -1,
      n = b.floors,
      t = clamp(Math.min(W * 0.36, D * 0.42), 6, 12),
      H = (k) => 0.2 + k * 3.7,
      m = { bay: 3.2, floorH: 3.7, roof: P.roof },
      n2 = Math.max(1, n - 1),
      shape = W > 24 && D > 24 ? r.pick(['L', 'U', 'L']) : 'L',
      V = [
        vol({ ...q, z1: q.z0 + t }, 0, H(n), {
          ...m,
          hex: P.hex,
          mats: { f: M.WIN_BAND_BRICK, b: M.WIN_PUNCHED, l: M.WIN_SMALL, r: M.WIN_SMALL },
        }),
      ];
    const wing = (s, z1, k, hex) =>
      V.push(
        vol({ ...(s > 0 ? { x0: q.x1 - t, x1: q.x1 } : { x0: q.x0, x1: q.x0 + t }), z0: q.z0 + t, z1 }, 0, H(k), {
          ...m,
          hex,
          mats: M.WIN_PUNCHED,
          edge: { kind: 'rail', rail: 'wood', h: 1.1 },
          w: 1,
        }),
      );
    wing(e, q.z1, n2, P.hex2);
    if (shape === 'U') wing(-e, q.z1 - r.f(0, 0.25) * D, 1, mixHex(P.hex, P.wood, 0.35));
    const g = {
      x0: e < 0 || shape === 'U' ? q.x0 + t : q.x0,
      x1: e > 0 || shape === 'U' ? q.x1 - t : q.x1,
      z0: q.z0 + t,
      z1: q.z1,
    };
    return Object.assign(P, {
      vols: V,
      e,
      t,
      g,
      shape,
      dx: clamp(e > 0 ? g.x1 - 2.4 : g.x0 + 2.4, g.x0 + 2, g.x1 - 2),
      fac: FAR.PUNCHED,
    });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      { vols: V, g, dx, e, brand, wood, q } = P,
      [a, w] = V,
      f = S.face(a, 'f'),
      m = dx - a.x0,
      gw = g.x1 - g.x0,
      gd = g.z1 - g.z0,
      zd = Math.min(5, gd * 0.35);
    f.entry(m, 2.2, 2.4, { hex: wood });
    f.board(m, 2.75, 2.7, 0.62, r.pick([61, 67, 73]), { hex: brand[0] });
    canopy(S, g.x0 + 0.05, a.z1 + 0.02, g.x1 - 0.05, a.z1 + 1.9, 3.45, {
      th: 0.24,
      hex: mixHex(wood, 0xffffff, 0.35),
      posts: 'wood',
      col: wood,
    });
    f.claim(0, f.L, 3.4, 3.72);
    // timber screens and coloured frames round some windows
    for (const v of V)
      for (const s of 'flr') {
        const u = S.face(v, s),
          k = Math.floor(u.L / 3.2),
          fl = Math.round(v.y1 / 3.7);
        for (let i = 0; i < k; i++)
          for (let j = 0; j < fl; j++) {
            const t = r.next(),
              y = 0.2 + j * 3.7,
              x = (i + 0.5) * (u.L / k);
            if (t < 0.22)
              u.put(x, y + 0.5, 1.5, 2.4, 0.16, (o, l) => {
                if (l > 1) return;
                o.use(wood, M.WOOD);
                if (l) o.box(x - 0.7, y + 0.55, 0.1, x + 0.7, y + 2.85, 0.1, 'Z');
                else
                  for (let c = 0; c < 6; c++)
                    o.box(x - 0.7 + c * 0.25, y + 0.55, 0.02, x - 0.58 + c * 0.25, y + 2.85, 0.12, 'xXyYZ');
              });
            else if (t < 0.4)
              u.win(x, y + 0.95, 1.7, 1.5, {
                kind: 'fixed',
                trim: r.pick([brand[0], brand[1], 0xf2c33c, 0x7fc4c8]),
                sill: false,
              });
          }
      }
    for (const v of V) S.face(v, 'b').life(3, { doors: v === a ? 2 : 0 });
    for (const s of 'lr') S.face(a, s).life(2);
    // roof garden on the wings: beds, path, pergola, railing
    for (const v of V.slice(1)) {
      const z0 = v.z0 + 0.6,
        z1 = v.z1 - 0.5,
        y = v.y1,
        n = Math.max(1, Math.round((z1 - z0) / 6));
      for (let i = 0; i < n; i++) {
        const u0 = lerp(z0, z1, i / n) + 0.2,
          u1 = lerp(z0, z1, (i + 1) / n) - 0.4;
        if (u1 - u0 < 2) continue;
        if (i % 2) {
          deck(S, { x0: v.x0 + 0.6, x1: v.x1 - 0.6, z0: u0, z1: u1 }, y, wood);
          pergola(S, v.x0 + 1, u0 + 0.4, v.x1 - 1, u1 - 0.4, y + 0.07, { h: 2.4, hex: wood, vine: true });
          if (!lod) prop(mb, 'bench', mid(v), y + 0.07, u0 + 1, 0);
        } else roofGarden(mb, v.x0 + 0.6, u0, v.x1 - 0.6, u1, y, r, lod);
      }
    }
    const R = r.chance(0.6)
      ? skylights(S, a, Math.max(2, Math.round(P.w / 7)), 1, {
          w: 1.6,
          d: 1.6,
          area: { x0: a.x0 + 2, x1: a.x1 - 2, z0: a.z1 - 4, z1: a.z1 - 1 },
        })
      : [];
    roofs(S, a, { avoid: R, solar: true, garden: false, max: 6 });
    // garden: lawn, winding path, play things or raised beds for the old people
    S.area(g.x0, g.z0, g.x1, S.Z, 'grass');
    S.area(g.x0, g.z0, g.x1, g.z0 + 2, 'wood');
    S.area(dx - 1.7, g.z0 + 2, dx + 1.7, S.Z, P.walk);
    S.claim(dx - 1.7, g.z0, dx + 1.7, S.Z);
    const c = { x0: g.x0 + 0.5, x1: g.x1 - 0.5, z0: g.z0 + 2.4, z1: S.Z - 2.6 };
    void zd;
    void gw;
    void gd;
    if (r.chance(0.5))
      S.some(
        c,
        1,
        5,
        4.4,
        (x, z) => {
          S.area(x - 2.4, z - 2.1, x + 2.4, z + 2.1, 'sand');
          prop(mb, r.pick(['park_combo', 'park_slide', 'park_octopus', 'park_dome']), x, 0, z, r.f(0, 6), 0.85);
        },
        r,
      );
    S.some(
      c,
      4,
      2.6,
      1.3,
      (x, z) => {
        if (lod > 1) return;
        mb.use(wood, M.WOOD).cbox(x, 0, z, 2.2, 0.55, 0.9, 'xXzZ');
        mb.use(0x9a7a5a, M.SOIL).cbox(x, 0.5, z, 2.1, 0.05, 0.8, 'Y');
        if (!lod)
          for (let i = 0; i < 4; i++)
            lump(mb, x - 0.75 + i * 0.5, 0.62, z, 0.24, 0.2, 0.28, {
              low: 0x5ba35a,
              top: [0x8cc66e, 0xf2a9c0, 0xf2d95c, 0xe5836a][i],
              seg: 5,
              rings: 3,
            });
      },
      r,
    );
    S.some(
      c,
      3,
      3,
      3,
      (x, z) => prop(mb, r.pick(['tree_sakura', 'tree_round_s', 'tree_zelkova']), x, 0, z, 1, r.f(0.45, 0.65)),
      r,
    );
    S.some(c, 3, 2, 1, (x, z) => prop(mb, r.pick(['bench', 'park_table', 'flowerbed', 'park_spring']), x, 0, z), r);
    S.some(
      c,
      3,
      0.8,
      0.8,
      (x, z) =>
        prop(
          mb,
          r.pick(['person_oldman', 'person_oldlady', 'person_child_red', 'person_kid_play']),
          x,
          0,
          z,
          r.f(0, 6),
        ),
      r,
    );
    // porch towards the street with a minibus
    const F = S.face(w, 'f');
    F.glass(0.6, F.L - 0.6, 0.5, 2.9, { hex: wood, glass: 0xf2e6cc });
    F.bar(0, 0.45, P.hex, 0.06, M.TILE_SMALL);
    grounds(S, P, {
      door: dx,
      h1: 67,
      sq: 15,
      sign: r.pick(['none', 'totem', 'gate']),
      bays: 0.2,
      people: 1,
      extra: () => {
        const x = mid(w);
        if (P.F > 6 && w.x1 - w.x0 > 6 && !S.up)
          S.put(x, S.Z - 1.9, 5.4, 2.5, (u, z) => {
            S.area(u - 3.2, S.Z - 3.4, u + 3.2, S.Z, 'asphalt');
            prop(mb, 'van_passenger', u, 0, z, HALF);
          });
      },
    });
    void q;
    void e;
  },
);

// ------------------------------------------------------------------------------------------------ 12 residents' club with pool deck
const club = make(
  {
    id: 'lr_club',
    zh: '住户会所与泳池',
    zones: {
      RES_HIGH: 1.5,
      RESORT: 1.3,
      DANCHI: 0.3,
      VERTICAL: 0.4,
      WATERFRONT: 0.4,
      CBD: 0.3,
      TECH: 0.3,
      COMMERCIAL: 0.15,
    },
    w: [26, 76],
    d: [24, 70],
    floors: [1, 3],
    floorH: 4,
    int: [0.3, 1],
  },
  (b, r) => {
    const P = { ...paint(b, r) };
    P.green = true;
    Object.assign(P, place(b, r, { F: [0.07, 0.11], fmin: 2.6, fmax: 5, lane: 0.25 }));
    const { q, w: W, d: D } = P,
      e = r.chance(0.5) ? 1 : -1,
      side = W > 34 && r.chance(0.55),
      H = 0.4 + b.floors * 3.9,
      m = { bay: 2.6, floorH: 3.9, roof: P.roof },
      V = [];
    let h, y;
    if (side) {
      const w = clamp(W * 0.4, 9, 20);
      h = e > 0 ? { ...q, x0: q.x1 - w } : { ...q, x1: q.x0 + w };
      y = e > 0 ? { ...q, x1: q.x1 - w } : { ...q, x0: q.x0 + w };
    } else {
      const d = clamp(D * 0.4, 7.5, 18);
      h = { ...q, z1: q.z0 + d };
      y = { ...q, z0: q.z0 + d };
    }
    const lo = b.floors > 1 ? 4.3 : H,
      sets = clamp(Math.min(h.x1 - h.x0, h.z1 - h.z0) * 0.24, 1.6, 4);
    V.push(
      vol(h, 0, lo, {
        ...m,
        hex: P.hex,
        mats: {
          f: M.CURTAIN_WARM,
          b: M.PLASTER,
          l: side && e > 0 ? M.CURTAIN_WARM : M.WIN_RIBBON,
          r: side && e < 0 ? M.CURTAIN_WARM : M.WIN_RIBBON,
        },
        floorH: lo,
        edge: { kind: b.floors > 1 ? 'rail' : 'plain', rail: 'glass', h: 1 },
      }),
    );
    if (b.floors > 1)
      V.push(
        vol(
          side
            ? e > 0
              ? { ...h, x0: h.x0 + sets, z1: h.z1 - 1.4 }
              : { ...h, x1: h.x1 - sets, z1: h.z1 - 1.4 }
            : { ...h, z1: h.z1 - sets, x0: h.x0 + (e > 0 ? W * 0.2 : 0.4), x1: h.x1 - (e > 0 ? 0.4 : W * 0.2) },
          lo,
          H,
          { ...m, on: 1, hex: P.hex2, mats: { f: M.CURTAIN_GRID, b: M.WIN_SMALL, l: M.WIN_RIBBON, r: M.WIN_RIBBON } },
        ),
      );
    const cb = r.chance(0.7) && (side ? y.z1 - y.z0 : y.x1 - y.x0) > 15 ? 1 : 0;
    if (cb) {
      const x = side ? (e > 0 ? y.x0 : y.x1 - 5) : e > 0 ? y.x0 : y.x1 - 5;
      V.push(
        vol({ x0: x, x1: x + 5, z0: side ? y.z0 : y.z1 - 4.2, z1: side ? y.z0 + 4 : y.z1 }, 0, 3, {
          hex: P.wood,
          roof: P.roof,
          mats: M.WOOD,
          edge: false,
          cab: 1,
        }),
      );
    }
    return Object.assign(P, {
      vols: V,
      h,
      y,
      e,
      side,
      H,
      lo,
      fac: FAR.CURTAIN,
      dx: side ? clamp(mid(h), h.x0 + 2, h.x1 - 2) : e > 0 ? q.x1 - 3 : q.x0 + 3,
    });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      { vols: V, h, y, e, side, lo, H, brand, wood, dx, q } = P,
      a = V[0],
      u = V.find((v) => v.on),
      cab = V.find((v) => v.cab),
      f = S.face(a, 'f'),
      pf = side ? S.face(a, e > 0 ? 'l' : 'r') : f;
    f.entry(dx - a.x0, 2.4, 2.6, { hex: 0xf4f4f0, canopy: 1.4, canopyHex: wood });
    f.board(dx - a.x0 + (dx - a.x0 > f.L / 2 ? -3.6 : 3.6), 2.9, 3.2, 0.72, 57, { hex: brand[0], d: 0.1 });
    if (!lod)
      pf.run(() => {
        const L = pf.L,
          n = Math.max(2, Math.round(L / 4));
        for (let i = 0; i <= n; i++) {
          const x = clamp((L * i) / n, 0.2, L - 0.2),
            X = side ? 0 : a.x0 + x;
          if (side || Math.abs(X - dx) > 1.9)
            mb.use(0xf6f4ee, M.PLASTER).box(x - 0.14, 0, 0, x + 0.14, lo - 0.32, 0.3, 'xXZ');
        }
      });
    pf.run(() =>
      mb.use(0xf6f4ee, M.PLASTER).box(0.02, lo - 0.32, 0, pf.L - 0.02, lo - 0.04, 1.3, lod > 1 ? 'YZ' : 'xXyYZ'),
    );
    pf.claim(0, pf.L, lo - 0.34, lo);
    for (const s of 'lr') {
      if (!(side && S.face(a, s) === pf)) S.face(a, s).life(2);
      if (u) S.face(u, s).life(1, { doors: 0 });
    }
    S.face(a, 'b').life(5, { doors: 1 });
    if (u) {
      const l = side
        ? e > 0
          ? { x0: a.x0 + 0.4, x1: u.x0 - 0.15, z0: a.z0 + 0.6, z1: a.z1 - 0.4 }
          : { x0: u.x1 + 0.15, x1: a.x1 - 0.4, z0: a.z0 + 0.6, z1: a.z1 - 0.4 }
        : { x0: a.x0 + 0.5, x1: a.x1 - 0.5, z0: u.z1 + 0.15, z1: a.z1 - 0.35 };
      terrace(S, l, a.y1, { cover: r.chance(0.5) });
      roofs(S, u, { solar: true, max: 6 });
    } else roofs(S, a, { garden: true, max: 6, house: false });
    if (cab) {
      deck(S, cut(cab, -0.3, -0.3, -0.3, -0.3), 3, mixHex(wood, 0xffffff, 0.35));
      const c = S.face(cab, side ? 'f' : 'b');
      c.glass(0.6, c.L - 0.6, 1, 2.3, { hex: 0xf4f4f0, glass: 'store' });
    }
    // pool deck: basin, children's pool, loungers under parasols, pergola, palms
    S.area(y.x0, y.z0, y.x1, y.z1, r.pick(['wood', 'tile', 'stone', 'wood']));
    const w = y.x1 - y.x0,
      d = y.z1 - y.z0,
      X = w >= d,
      pw = clamp((X ? w : d) * r.f(0.5, 0.62), 6, 25),
      pd = clamp((X ? d : w) * 0.36, 3, 9),
      cx = (y.x0 + y.x1) / 2 + (cab && X ? e * 1.8 : 0),
      cz = (y.z0 + y.z1) / 2 + (cab && !X ? 1.6 : 0) + (side ? 0 : 0.8),
      [sx, sz] = X ? [pw, pd] : [pd, pw];
    S.claim(dx - 1.4, a.z1, dx + 1.4, S.Z);
    S.put(
      cx - (Math.abs(cx - dx) < sx / 2 + 1.7 && !side ? e * (sx / 2 + 1.9 - Math.abs(cx - dx)) : 0),
      cz,
      sx + 0.7,
      sz + 0.7,
      (x, z) => {
        pool(S, x - sx / 2, z - sz / 2, x + sx / 2, z + sz / 2, 0, { hex: 0x74cdea });
      },
    );
    const Y = { x0: y.x0 + 0.4, x1: y.x1 - 0.4, z0: y.z0 + 1.5, z1: y.z1 - 0.4 };
    S.some(
      Y,
      1,
      3.4,
      3.4,
      (x, z) => {
        if (lod < 2) {
          mb.use(0xf2efe6, M.STONE).cyl(x, 0, z, 1.6, lod ? 0.2 : 0.16, lod ? 8 : 18, { cap: false });
          mb.use(0x8adff0, M.WATER_STILL).cyl(x, 0, z, 1.58, 0.12, lod ? 8 : 18);
        }
      },
      r,
    );
    S.some(
      Y,
      1,
      clamp(w * 0.3, 3.4, 7),
      3,
      (x, z) => {
        const l = clamp(w * 0.3, 3.4, 7) / 2 - 0.1;
        pergola(S, x - l, z - 1.3, x + l, z + 1.3, 0, { hex: r.chance(0.5) ? 0xf4f1ea : wood, vine: true });
        if (!lod) mb.use(0xe9d9c3, M.PLAIN).cbox(x, 0, z - 0.8, l * 1.6, 0.42, 0.8);
      },
      r,
    );
    const col = r.pick([brand[0], 0xf2c33c, 0xef8a4a, 0x4fb0c0]);
    S.some(
      Y,
      clamp(Math.round((w * d) / 34), 2, 9),
      2.5,
      2.4,
      (x, z) => {
        prop(mb, `wf_parasol_${r.i(0, 4)}`, x, 0, z - 0.6);
        lounger(S, x - 0.75, z + 0.2, 0, 0, col);
        lounger(S, x + 0.75, z + 0.2, 0, 0, col);
      },
      r,
    );
    S.some(
      Y,
      5,
      1.3,
      1.3,
      (x, z) => {
        if (lod < 2) mb.use(0xe6dfd2, M.STONE).cbox(x, 0, z, 1.1, 0.4, 1.1);
        prop(mb, S.b.zone === 'RESORT' || r.chance(0.5) ? 'tree_palm' : 'tree_round_s', x, 0.4, z, x, 0.6);
      },
      r,
    );
    S.some(
      Y,
      3,
      0.8,
      0.8,
      (x, z) =>
        prop(
          mb,
          r.pick(['person_summergirl', 'person_kid_play', 'person_casual_f', 'planter_tub']),
          x,
          0,
          z,
          r.f(0, 6),
        ),
      r,
    );
    grounds(S, P, {
      door: dx,
      h1: 57,
      sq: 14,
      sign: r.pick(['none', 'totem']),
      bays: 0,
      bikes: 0.3,
      seats: 0,
      people: 0,
      life: 3,
      border: r.pick(['hedge', 'bars', 'hedge', 'plaster']),
    });
    void h;
    void H;
    void q;
  },
);

// ------------------------------------------------------------------------------------------------ 13 pavilions in a garden (offices or restaurants)
const pavilions = make(
  {
    id: 'lr_pavilions',
    zh: '花园小馆群',
    zones: {
      TECH: 1.2,
      CIVIC: 0.7,
      WATERFRONT: 0.7,
      RES_HIGH: 0.7,
      SUBURB: 0.35,
      RESORT: 1,
      MIXED: 0.6,
      VERTICAL: 0.3,
      DANCHI: 0.5,
      COMMERCIAL: 0.25,
    },
    w: [24, 76],
    d: [22, 71],
    floors: [1, 2],
    floorH: 3.9,
  },
  (b, r) => {
    const P = { ...paint(b, r) };
    P.green = true;
    P.dine = r.chance(
      { TECH: 0.1, CIVIC: 0.25, RES_HIGH: 0.4, RESORT: 0.9, VERTICAL: 0.85, COMMERCIAL: 0.9 }[b.zone] ?? 0.55,
    );
    if (P.dine) P.roof = r.pick(TILES);
    Object.assign(P, place(b, r, { F: [0.08, 0.14], fmin: 2.8, fmax: 7, lane: 0.35 }));
    const { q, w: W, d: D } = P,
      nx = clamp(Math.round(W / r.f(12, 17)), 2, 4),
      nz = clamp(Math.round(D / r.f(12, 17)), 1, nx > 3 ? 2 : 3),
      gx = W / nx,
      gz = D / nz,
      V = [],
      kinds = P.dine ? ['hip', 'gable', 'hip', 'gable'] : ['flat', 'gable', 'shed', 'flat'];
    const skip = nx * nz > 3 ? r.i(0, nx * nz - 1) : -1;
    P.pond = null;
    for (let i = 0; i < nx * nz; i++) {
      const c = i % nx,
        l = Math.floor(i / nx),
        w = gx * r.f(0.62, 0.78),
        d = gz * r.f(0.6, 0.76),
        u = r.next(),
        v = r.next(),
        k = r.pick(kinds),
        two = b.floors > 1 && r.chance(0.55),
        al = r.chance(0.3),
        ax = r.chance(0.5),
        wd = r.chance(0.4),
        x0 = q.x0 + c * gx + (gx - w) * (c === 0 ? u * 0.3 : c === nx - 1 ? 1 - u * 0.3 : u),
        z0 = q.z0 + l * gz + (gz - d) * (l === 0 ? v * 0.3 : v);
      if (i === skip) {
        P.pond = {
          x0: q.x0 + c * gx + 0.7,
          x1: q.x0 + (c + 1) * gx - 0.7,
          z0: q.z0 + l * gz + 0.7,
          z1: q.z0 + (l + 1) * gz - 0.7,
        };
        continue;
      }
      const H = two ? 7 : r.f(3.4, 3.9),
        s = Math.min(w, d),
        hex = wd ? P.wood : i % 2 ? P.hex : P.hex2,
        top = {
          hip: { k: 'hip', rise: clamp(s * 0.28, 1.4, 3), over: 0.8, hex: P.roof },
          gable: {
            k: 'gable',
            axis: ax ? 'x' : 'z',
            rise: clamp((ax ? d : w) * 0.32, 1.6, 3.6),
            over: P.dine ? 0.7 : 0.25,
            hex: P.dine ? P.roof : mixHex(P.roof, P.brand[0], al ? 0.6 : 0),
            mat: P.dine ? M.ROOF_TILE : M.ROOF_METAL,
          },
          shed: { k: 'shed', rise: clamp(d * 0.17, 1, 2.4), high: ax ? 'f' : 'b', over: 0.6, hex: P.roof },
        }[k];
      V.push(
        vol({ x0, x1: x0 + w, z0, z1: z0 + d }, 0, H, {
          hex,
          roof: P.roof,
          mats: wd ? M.WOOD : P.mat,
          two,
          ...(top ? { top } : { edge: { kind: r.pick(['plain', 'rail', 'coping']), h: 0.6 } }),
        }),
      );
    }
    return Object.assign(P, { vols: V, nx, nz, fac: FAR.HOUSE });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      { vols: V, q, wood, brand, dine } = P,
      dx = clamp(mid(V[V.length - 1]), q.x0 + 2, q.x1 - 2);
    // decks that join the pavilions
    for (const v of V)
      if (lod) {
        if (V.length < 5 && v.x1 - v.x0 > 6) S.area(v.x0, v.z1, v.x1, v.z1 + 1.9, dine ? 'stone' : 'wood');
      } else S.area(v.x0 - 1.3, v.z0 - 1, v.x1 + 1.3, v.z1 + 1.9, dine ? 'stone' : 'wood');
    if (P.pond) {
      const p = P.pond,
        w = p.x1 - p.x0,
        d = p.z1 - p.z0;
      if (S.free(p.x0, p.z0, p.x1, p.z1, 0))
        S.put(mid(p), (p.z0 + p.z1) / 2, w, d, () => {
          if (!lod) S.area(p.x0 - 0.6, p.z0 - 0.6, p.x1 + 0.6, p.z1 + 0.6, 'gravel');
          pool(S, p.x0 + 0.6, p.z0 + 0.6, p.x1 - 0.6, p.z1 - 0.6, 0, { rim: 0xc9ced0, hex: 0x7cc4d8 });
          if (lod < 2) {
            const z = (p.z0 + p.z1) / 2,
              x0 = p.x0 + 0.2,
              x1 = p.x1 - 0.2;
            mb.use(dine ? 0xc8503c : wood, M.WOOD).box(x0, 0.32, z - 0.7, x1, 0.45, z + 0.7, 'xXyYzZ');
            if (!lod) {
              for (const e of [-0.65, 0.65]) {
                mb.box(x0, 0.45, z + e - 0.04, x1, 0.5, z + e + 0.04, 'xXzZY');
                const n = Math.round((x1 - x0) / 1.5);
                for (let i = 0; i <= n; i++)
                  mb.cbox(lerp(x0 + 0.06, x1 - 0.06, i / n), 0.5, z + e, 0.09, 0.62, 0.09, 'xXzZ');
                mb.box(x0, 1.12, z + e - 0.06, x1, 1.2, z + e + 0.06, 'xXyYzZ');
              }
              for (let i = 0; i < 6; i++) {
                const X = S.q.f(p.x0 + 1.2, p.x1 - 1.2),
                  Z =
                    i % 2
                      ? S.q.f(p.z0 + 1.2, Math.max(p.z0 + 1.3, z - 1.2))
                      : S.q.f(Math.min(p.z1 - 1.3, z + 1.2), p.z1 - 1.2);
                mb.use(0x6fb45c, M.PLAIN).cyl(X, 0.1, Z, 0.3 + (i % 3) * 0.1, 0.03, 8);
              }
            }
          }
        });
    }
    V.forEach((v, i) => {
      const wd = v.mats === M.WOOD;
      for (const s of 'frbl') {
        if (lod > 1 && s !== 'f') continue;
        const f = S.face(v, s),
          L = f.L,
          main = s === 'f',
          gl = dine ? 0xf2e2bc : 'store';
        if (main) {
          const m = L * r.pick([0.3, 0.5, 0.7]);
          f.entry(m, 1.7, 2.3, { hex: wood, canopy: dine ? 0 : 0.9 });
          if (dine) {
            const k = r.pick([0xb5483c, 0x4a5a94, 0x3f7f78]);
            f.put(m + 1.45, 1.7, 0.5, 0.75, 0.6, (o, l) =>
              lantern(o, m + 1.45, 2.4, 0.3, 0.2, { hex: 0xe5482f, arm: 0 }, l),
            );
            void k;
          }
          f.glass(0.5, m - (dine ? 1.05 : 1.1), 0.35, 2.75, { hex: wd ? 0x55657e : wood, glass: gl });
          f.glass(m + (dine ? 1.85 : 1.1), L - 0.5, 0.35, 2.75, { hex: wd ? 0x55657e : wood, glass: gl });
          if (v.y1 > 6) f.glass(0.6, L - 0.6, 4.3, 6.4, { hex: wood, glass: gl });
          if (i === V.length - 1)
            f.board(m, 2.8, 2.2, 0.55, dine ? r.pick([56, 53, 42, 97]) : r.pick([72, 65]), { hex: brand[0], d: 0.1 });
        } else if (s !== 'b') {
          f.glass(L * 0.2, L * 0.8, 0.9, 2.6, { hex: wd ? 0x55657e : wood, glass: gl });
          if (v.y1 > 6) f.row(Math.max(1, Math.round(L / 3)), 4.5, 1.4, 1.3, { kind: 'fixed' });
        } else {
          f.row(Math.max(1, Math.round(L / 4)), 1.3, 1.5, 1.1, { kind: 'sliding' });
          f.life(2, { doors: 1 });
        }
      }
      if (!v.top)
        r.chance(0.5)
          ? roofGarden(mb, v.x0 + 0.6, v.z0 + 0.6, v.x1 - 0.6, v.z1 - 0.6, v.y1, r, lod)
          : roofs(S, v, { max: 4, house: false });
    });
    const Y = { x0: q.x0, x1: q.x1, z0: q.z0, z1: q.z1 };
    S.some(
      Y,
      4,
      3.4,
      3.4,
      (x, z) => {
        if (!lod) S.area(x - 1.7, z - 1.7, x + 1.7, z + 1.7, 'wood');
        cafeTables(mb, x - 1.6, z - 1.6, x + 1.6, z + 1.6, 0, { hex: dine ? 0xc8503c : brand[0] }, r, lod);
      },
      r,
    );
    S.some(
      Y,
      6,
      2,
      2,
      (x, z) =>
        prop(
          mb,
          dine
            ? r.pick(['tree_pine', 'tree_sakura', 'tree_bamboo', 'tree_round_s'])
            : r.pick([P.tree, 'tree_round_s', 'tree_sakura']),
          x,
          0,
          z,
          x,
          r.f(0.45, 0.65),
        ),
      r,
    );
    S.some(
      Y,
      8,
      1.3,
      1,
      (x, z) =>
        prop(
          mb,
          dine
            ? r.pick(['park_rock', 'park_lantern', 'bush_a', 'bush_b', 'ss_hydrangea_a'])
            : r.pick(['bush_a', 'bush_b', 'bench', 'flowerbed', 'lamp_globe']),
          x,
          0,
          z,
          z,
        ),
      r,
    );
    if (!lod)
      for (let i = 1; i < V.length; i++) {
        const a = V[i - 1],
          c = V[i];
        if (Math.abs(a.z1 - c.z1) < 5 && c.x0 > a.x1 + 0.6)
          lights(S, [a.x1 + 0.02, 3.1, a.z1 - 0.6], [c.x0 - 0.02, 3.1, c.z1 - 0.6]);
      }
    grounds(S, P, {
      door: dx,
      h1: dine ? 56 : 72,
      sq: dine ? 11 : 27,
      sign: r.pick(['totem', 'none', 'gate']),
      bays: 0,
      people: 3,
      life: 2,
      border: dine ? r.pick(['bamboo', 'plaster', 'hedge', 'wood']) : r.pick(['hedge', 'metal', 'bars']),
    });
  },
);

// ------------------------------------------------------------------------------------------------ 14 exhibition hall with a sawtooth roof
const exhibit = make(
  {
    id: 'lr_sawtooth',
    zh: '锯齿顶展览馆',
    zones: {
      WATERFRONT: 1.1,
      CIVIC: 0.9,
      TECH: 0.8,
      MIXED: 0.5,
      RESORT: 0.3,
      CBD: 0.4,
      COMMERCIAL: 0.3,
      DANCHI: 0.2,
      VERTICAL: 0.3,
    },
    w: [22, 76],
    d: [22, 71],
    floors: [1, 2],
    floorH: 5,
  },
  (b, r) => {
    const P = { ...paint(b, r), ...place(b, r, { F: [0.16, 0.28], fmin: 3, fmax: 15, lane: 0.5, D: [12, 48] }) },
      { q, w: W, d: D } = P,
      e = r.chance(0.5) ? 1 : -1,
      ax = r.chance(0.5) ? 'x' : 'z',
      H = 4.2 + b.floors * 1.6,
      z = q.z1 - r.f(1.4, 2.6),
      a = { ...q, z1: z },
      n = clamp(Math.round((ax === 'x' ? W : z - q.z0) / r.f(5, 7.5)), 2, 9),
      bw = clamp(W * r.f(0.24, 0.34), 6, 14),
      bx =
        e > 0 ? { x0: q.x1 - bw - W * 0.06, x1: q.x1 - W * 0.06 } : { x0: q.x0 + W * 0.06, x1: q.x0 + W * 0.06 + bw };
    P.roof = r.pick([0x9fb4c4, 0xb9c8d0, 0x9dbfa2, 0xc9a58c, 0xd3d8d8]);
    return Object.assign(P, {
      vols: [
        vol(a, 0, H, {
          hex: P.hex,
          roof: P.roof,
          mats: P.mat,
          top: { k: 'saw', n, axis: ax, rise: r.f(1.9, 2.9), hex: P.roof },
        }),
        vol({ ...bx, z0: z, z1: q.z1 }, 0, H + r.f(2.6, 3.6), {
          hex: P.hex2,
          roof: 0xc3ccd2,
          mats: r.pick([M.PLASTER, M.METAL_PANEL, M.RUST, M.WOOD]),
        }),
      ],
      H,
      e,
      dx: mid(bx),
    });
  },
  (S, P, mb, lod) => {
    const { r } = S,
      {
        vols: [a, t],
        H,
        q,
        brand,
        dx,
        e,
      } = P,
      f = S.face(a, 'f'),
      g = S.face(t, 'f'),
      m = g.L / 2,
      slot = r.pick([72, 74, 12]);
    g.glass(0.9, m - 1.5, 0.05, H - 1, { ny: 2, hex: 0x55657e, glass: 0xcfe3ee });
    g.glass(m + 1.5, g.L - 0.9, 0.05, H - 1, { ny: 2, hex: 0x55657e, glass: 0xcfe3ee });
    g.entry(m, 2.6, 2.7, { hex: 0x55657e, canopy: 1.3, canopyHex: brand[0] });
    g.board(m, H + 0.5, Math.min(g.L - 1, 6), Math.min(g.L - 1, 6) / 4, slot, { hex: 0xf8f4ea, d: 0.12 });
    // long wall to the street: pilasters, one big window, hanging banners
    const u0 = t.x0 - a.x0,
      u1 = t.x1 - a.x0,
      [p, k] = e > 0 ? [0.4, u0 - 0.5] : [u1 + 0.5, f.L - 0.4],
      L = k - p;
    if (L > 5) {
      const c = lerp(p, k, r.f(0.35, 0.65)),
        w = Math.min(L * 0.4, 7);
      if (r.chance(0.7)) f.glass(c - w / 2, c + w / 2, 0.6, 3.8, { hex: 0xf4f4f0, glass: 'display', nx: 1 });
      const n = Math.round(L / 3.4);
      for (let i = 0; i <= n; i++) {
        const x = lerp(p + 0.3, k - 0.3, i / n);
        f.put(x, 0, 0.5, H - 0.05, 0.22, (o, l) => {
          if (l < 2)
            o.use(mixHex(a.hex, 0xffffff, 0.18), P.mat).box(x - 0.22, 0, 0, x + 0.22, H - 0.06, l ? 0.1 : 0.2, 'xXYZ');
        });
        if (i < n && i % 2 === (S.b.seed & 1)) {
          const y = lerp(p + 0.3, k - 0.3, (i + 0.5) / n);
          f.put(y, H - 4.05, 1.06, 3.9, 0.12, (o, l) => {
            if (l > 1) return;
            o.use(i % 4 < 2 ? brand[0] : brand[1], M.PLAIN).box(
              y - 0.5,
              H - 4,
              0,
              y + 0.5,
              H - 0.25,
              l ? 0.1 : 0.06,
              'xXyYZ',
            );
            o.sign('v', 57 + ((S.b.seed + i) % 18), y, H - 2.1, l ? 0.2 : 0.085, 0.86, 3.44);
          });
        }
      }
    }
    for (const s of 'lr') {
      const w = S.face(a, s),
        n = Math.max(2, Math.round(w.L / 5));
      w.row(n, H - 2, 1.8, 1.2, { kind: 'grid', nx: 3, ny: 2 });
      w.put(w.L * 0.5 + 2, 0, 3.6, 3.5, 0.35, (o, l) =>
        rollerDoor(o, w.L * 0.5 + 0.3, w.L * 0.5 + 3.7, 0, 0, 3.4, { hex: brand[0] }, l),
      );
      w.life(3, { doors: 1 });
      clad(w, 'ribs', mixHex(a.hex, 0xffffff, 0.15));
    }
    S.face(a, 'b').row(3, H - 2, 1.8, 1.2, { kind: 'grid', nx: 3, ny: 2 });
    S.face(a, 'b').life(5, { doors: 2 });
    roofs(S, t, { max: 2, density: 0.2, house: false, solar: false, garden: false });
    grounds(S, P, {
      door: dx,
      wide: 3,
      h1: slot,
      sq: 27,
      sign: r.pick(['none', 'totem', 'totem']),
      bays: 0.15,
      bikes: 0.9,
      seats: 3,
      people: 3,
      extra: () => {
        if (P.F > 8.5 && r.chance(0.5))
          S.some(
            { x0: q.x0, x1: q.x1, z0: q.z1 + 0.8, z1: S.Z - 0.5 },
            1,
            6.2,
            6.2,
            (x, z) => prop(mb, 'park_fountain', x, 0, z, 0, 0.42),
            r,
          );
        S.some(
          { x0: q.x0, x1: q.x1, z0: q.z1 + 0.8, z1: S.Z - 0.6 },
          2,
          2.6,
          Math.min(2.6, P.F - 1.8),
          (x, z) => prop(mb, r.pick(['ss_sculpt_ring', 'ss_sculpt_bird', 'park_sculpt']), x, 0, z, r.f(-0.5, 0.5)),
          r,
        );
        if (lod < 2 && P.F > 5.5)
          S.put(clamp(dx - e * 8, -S.X + 3.4, S.X - 3.4), S.Z - 1.3, 5.6, 1, (x, z) => {
            const C = [brand[0], brand[1], 0x5b8fc0, 0xef8a4a, 0x7fb069];
            for (let i = 0; i < 5; i++)
              mb.use(C[i], M.PLAIN).cbox(
                x - 2.2 + i * 1.1,
                0,
                z,
                0.62 + 0.1 * (i % 2),
                1 + ((i * 3) % 4) * 0.28,
                0.4 + 0.05 * (i % 3),
                'xXzZY',
              );
          });
      },
    });
  },
);

// ------------------------------------------------------------------------------------------------ 15 low parking deck with a green front
const green = make(
  {
    id: 'lr_greendeck',
    zh: '绿墙低层停车楼',
    zones: {
      MIXED: 0.45,
      COMMERCIAL: 0.4,
      CBD: 0.5,
      RES_HIGH: 0.5,
      CIVIC: 0.4,
      TECH: 0.6,
      VERTICAL: 0.3,
      DANCHI: 0.5,
      WATERFRONT: 0.3,
      RESORT: 0.3,
    },
    w: [26, 74],
    d: [24, 68],
    floors: [2, 4],
    floorH: 3.1,
  },
  (b, r) => {
    const P = { ...paint(b, r), ...place(b, r, { F: [0.08, 0.14], fmin: 2.8, fmax: 6, lane: 0, D: [16, 60] }) },
      { q, w: W } = P,
      n = b.floors,
      H = 0.3 + n * 3.1,
      e = r.chance(0.5) ? 1 : -1,
      tw = clamp(W * 0.14, 4, 5.6),
      g = { kind: 'plain', h: 1.05 },
      a = e > 0 ? { ...q, x1: q.x1 - tw } : { ...q, x0: q.x0 + tw },
      t = e > 0 ? { ...q, x0: q.x1 - tw, z0: q.z1 - 7 } : { ...q, x1: q.x0 + tw, z0: q.z1 - 7 };
    P.hex = vary(r, r.pick([0xdde2e5, 0xe9e6dc, 0xd3dade, 0xe6ddd0]), 0.03);
    P.roof = 0xb5bcc4;
    return Object.assign(P, {
      vols: [
        vol(a, 0, H, { hex: P.hex, roof: P.roof, mats: M.PARKING_DECK, bay: 5, floorH: 3.1, edge: g }),
        vol(t, 0, H + 3, {
          hex: P.hex2,
          roof: 0xc3ccd2,
          mats: {
            f: M.CURTAIN_GRID,
            b: M.PLASTER,
            l: e > 0 ? M.PLASTER : M.CURTAIN_GRID,
            r: e > 0 ? M.CURTAIN_GRID : M.PLASTER,
          },
          bay: 1.8,
          floorH: 3.1,
        }),
      ],
      H,
      n,
      e,
      tw,
      dx: mid(t),
      fac: FAR.RIBBON,
    });
  },
  (S, P, mb, lod) => {
    const { r, b } = S,
      {
        vols: [a, t],
        H,
        n,
        e,
        q,
        brand,
        dx,
      } = P,
      f = S.face(a, 'f'),
      g = S.face(t, 'f'),
      kd = r.pick(['wall', 'boxes', 'fins', 'boxes']),
      gx = e > 0 ? 3.4 : f.L - 3.4,
      C = [0x7fbf63, 0x8cc66e, 0x6fb45c, 0x5ba35a];
    f.put(gx, 0.02, 5.4, 2.75, 0.4, (o, l) => {
      if (l > 1) return;
      const z = l ? 0.1 : 0.03;
      o.use(0x55657e, M.PLAIN).box(gx - 2.6, 0.02, z, gx + 2.6, 2.4, z, 'Z');
      o.use(0xf2c33c, M.PLAIN).box(gx - 2.7, 2.42, 0, gx + 2.7, 2.72, 0.3, 'xXyYZ');
      if (!l) {
        o.sign('s', 0, gx, 2.57, 0.325, 0.26, 0.26);
        for (const x of [-1.2, 1.2])
          o.use(0x8b99a8, M.PLAIN).box(gx + x - 1.1, 0.95, 0.09, gx + x + 1.1, 1.03, 0.14, 'xXyYZ');
      }
    });
    g.entry(g.L / 2, 1.7, 2.3, { hex: 0xf4f4f0 });
    g.plate(g.L / 2, H - 0.6, Math.min(2.4, g.L - 1), 0, 0.2);
    g.board(g.L / 2, 2.75, Math.min(3, g.L - 0.7), 0.62, r.pick([24, 27, 115]), { hex: brand[0] });
    for (const s of 'flr') {
      const w = S.face(a, s);
      if (s !== 'f' && w.room < 0.55) {
        w.life(2, { doors: 0 });
        continue;
      }
      const k = Math.max(2, Math.round(w.L / 5));
      for (let i = 0; i < k; i++)
        for (let j = 0; j < n; j++) {
          const x0 = (w.L * i) / k + 0.35,
            x1 = (w.L * (i + 1)) / k - 0.35,
            y = 0.3 + j * 3.1,
            c = C[(i * 3 + j) % 4];
          const far = S.lod && (j || s !== 'f');
          if (kd === 'boxes')
            w.put((x0 + x1) / 2, y - 0.02 + (j ? 0 : 0.75), x1 - x0, 1.05, 0.55, (o, l) => {
              const Y = y + (j ? 0 : 0.75);
              if (far) {
                if (i) return;
                const e = w.L - 0.35,
                  z = l > 1 ? 0.3 : 0.4;
                o.use(mixHex(c, P.hex2, 0.45), M.PLAIN).box(x0, Y, l > 1 ? z : 0, e, Y + 0.9, z, l > 1 ? 'Z' : 'YZ');
                return;
              }
              if (l > 1) {
                o.use(c, M.LEAVES).box(x0, Y, 0.3, x1, Y + 0.95, 0.3, 'Z');
                return;
              }
              o.use(P.hex2, M.CONCRETE).box(x0, Y, 0, x1, Y + 0.4, 0.45, 'xXyYZ');
              if (l) o.use(c, M.LEAVES).box(x0 + 0.1, Y + 0.4, 0, x1 - 0.1, Y + 0.9, 0.35, 'YZ');
              else
                for (let m = 0; m < 4; m++)
                  lump(o, lerp(x0, x1, (m + 0.5) / 4), Y + 0.45, 0.25, (x1 - x0) / 7.4, 0.45, 0.26, {
                    low: 0x5b9a5a,
                    top: m % 3 ? c : 0xb5d98a,
                    seg: 6,
                    rings: 3,
                  });
            });
          else if (kd === 'wall' && (i + j + b.seed) % 5)
            w.put((x0 + x1) / 2, y + 0.1, x1 - x0, 2.85, 0.2, (o, l) => {
              const z = l > 1 ? 0.3 : l ? 0.12 : 0.1;
              o.use(mixHex(c, 0xffffff, 0.08 * (i % 2)), M.LEAVES).box(
                x0,
                y + 0.12,
                0,
                x1,
                y + 2.9,
                z,
                l ? 'Z' : 'xXyYZ',
              );
              if (!l)
                for (let m = 0; m < 5; m++) {
                  o.use(C[(m + j) % 4], M.LEAVES);
                  const X = lerp(x0 + 0.5, x1 - 0.5, ((m * 7) % 5) / 4),
                    Y = y + 0.6 + ((m * 3) % 5) * 0.45;
                  disc(o, X, Y, z + 0.022 + (m % 2) * 0.022, 0.42, 7);
                }
            });
          else if (kd === 'fins' && j === 0)
            w.put((x0 + x1) / 2, 3.3, x1 - x0, H - 3.4, 0.42, (o, l) => {
              if (l > 1) return;
              for (let m = 0; m < (l ? 2 : 5); m++) {
                const X = lerp(x0 + 0.2, x1 - 0.2, m / (l ? 1 : 4));
                o.use(m % 2 ? c : P.wood, m % 2 ? M.LEAVES : M.WOOD).box(
                  X - 0.06,
                  3.32,
                  0,
                  X + 0.06,
                  H - 0.12,
                  l ? 0.3 : 0.36,
                  'xXyYZ',
                );
              }
            });
        }
    }
    S.face(a, 'b').life(4, { doors: 1 });
    carRoof(S, a, -e);
    if (n > 1 && r.chance(0.7) && lod < 2) {
      const x0 = a.x0 + (a.x1 - a.x0) * 0.35,
        x1 = x0 + Math.min(12, (a.x1 - a.x0) * 0.4),
        z = a.z1 - 3.6;
      mb.use(0xf4f4f0, M.PLAIN);
      if (!lod)
        for (const x of [x0 + 0.4, x1 - 0.4])
          for (const u of [z - 1.5, z + 2.2]) mb.cbox(x, H, u, 0.12, 2.5 + (u < z ? 0.35 : 0), 0.12, 'xXzZ');
      mb.use(0x4a6fa5, M.SOLAR).quad(
        [x0, H + 2.5, z + 2.5],
        [x1, H + 2.5, z + 2.5],
        [x1, H + 3, z - 2],
        [x0, H + 3, z - 2],
      );
      mb.use(0xdde2e5, M.PLAIN)
        .quad([x0, H + 2.9, z - 2], [x1, H + 2.9, z - 2], [x1, H + 2.4, z + 2.5], [x0, H + 2.4, z + 2.5])
        .box(x0, H + 2.4, z + 2.5, x1, H + 2.5, z + 2.5, 'Z');
    }
    const x = a.x0 + gx;
    if (P.F > 0) {
      S.drive(x, 5);
      S.area(x - 3, a.z1, x + 3, S.Z, 'asphalt');
      S.claim(x - 2.6, a.z1, x + 2.6, S.Z);
    }
    grounds(S, P, {
      door: dx,
      wide: 2,
      h1: 24,
      sq: 0,
      sign: r.pick(['totem', 'none']),
      bays: 0,
      bikes: 1,
      seats: 1,
      people: 2,
      life: 2,
    });
    void q;
  },
);

// ------------------------------------------------------------------------------------------------ 16 bath house
const bath = make(
  {
    id: 'lr_bath',
    zh: '汤屋（烟囱与露天风吕）',
    zones: {
      MIXED: 0.6,
      RESORT: 1,
      VERTICAL: 0.4,
      COMMERCIAL: 0.35,
      WATERFRONT: 0.5,
      SUBURB: 0.3,
      DANCHI: 0.5,
      RES_HIGH: 0.2,
    },
    w: [22, 70],
    d: [22, 68],
    floors: [1, 3],
    floorH: 4.2,
  },
  (b, r) => {
    const P = { ...paint(b, r) },
      old = r.chance(0.6);
    if (old) {
      P.hex = vary(r, r.pick([0xf0e6d2, 0xe6d6ba, 0xf4f1ea, 0xd3ae82]), 0.03);
      P.roof = r.pick(TILES);
    }
    P.brand = r.pick([
      [0x3f5f94, 0xf8f4ea],
      [0xb5483c, 0xf2e4d0],
      [0x3f7f78, 0xf8f4ea],
    ]);
    Object.assign(P, place(b, r, { F: [0.14, 0.22], fmin: 3.2, fmax: 10, lane: 0.5, W: [14, 46] }));
    const { q, w: W, d: D } = P,
      e = r.chance(0.5) ? 1 : -1,
      H = 0.6 + b.floors * 3.6,
      fd = clamp(D * 0.2, 3.4, 6),
      pw = clamp(W * 0.36, 6.4, 11),
      md = clamp(D * 0.5, 7, 17),
      z1 = q.z1 - 1.9,
      by = { ...q, z1: z1 - fd - md },
      bd = by.z1 - by.z0,
      V = [];
    const fr = { ...q, z0: z1 - fd, z1 },
      mn = { x0: q.x0 + 0.4, x1: q.x1 - 0.4, z0: z1 - fd - md, z1: z1 - fd };
    V.push(
      vol(fr, 0, 3.9, {
        hex: P.hex2,
        roof: P.roof,
        mats: old ? M.WOOD : P.mat,
        ...(old ? {} : { edge: { kind: 'coping', h: 0.6 } }),
      }),
      vol(mn, 0, H + 1, {
        hex: P.hex,
        roof: P.roof,
        mats: { f: M.WIN_BAND_BRICK, b: M.WIN_SMALL, l: M.WIN_PUNCHED, r: M.WIN_PUNCHED },
        bay: 3.4,
        floorH: 3.8,
        ...(old
          ? { top: { k: r.pick(['hip', 'gable']), axis: 'x', rise: clamp(md * 0.27, 2, 4.6), over: 0.7, hex: P.roof } }
          : { edge: { kind: 'plain', h: 1.5 } }),
      }),
    );
    const px = clamp(mid(q) + e * W * r.f(0, 0.16), q.x0 + pw / 2 + 0.3, q.x1 - pw / 2 - 0.3);
    V.push(
      vol({ x0: px - pw / 2, x1: px + pw / 2, z0: z1, z1: q.z1 }, 0, 3.7, {
        hex: P.hex,
        roof: P.roof,
        mats: M.PLASTER,
        top: old
          ? { k: 'gable', axis: 'z', rise: pw * 0.24, over: 0.8, hex: P.roof }
          : { k: 'barrel', axis: 'z', rise: 1.3, over: 0.6, hex: P.brand[0], wall: 0xf4f1ea },
      }),
    );
    const bw = bd > 3.6 ? clamp(W * 0.36, 5, 9) : 0;
    if (bw)
      V.push(
        vol({ x0: e > 0 ? q.x1 - bw : q.x0, x1: e > 0 ? q.x1 : q.x0 + bw, z0: by.z0, z1: by.z1 - 0.8 }, 0, 4.2, {
          hex: 0xb9695a,
          roof: 0xb5c0c8,
          mats: M.BRICK,
          boil: 1,
        }),
      );
    return Object.assign(P, { vols: V, old, H, e, px, pw, by, bd, bw, fr, mn, ch: r.f(13, 19), fac: FAR.HOUSE });
  },
  (S, P, mb, lod) => {
    const { r, b } = S,
      { vols: V, old, H, e, px, pw, by, bd, bw, brand, wood, ch, q } = P,
      [a, m, p] = V,
      f = S.face(p, 'f'),
      c = pw / 2,
      bl = V.find((v) => v.boil);
    f.put(c, 0, 3.1, 3.2, 0.6, (o, l) => {
      if (l > 1) return;
      door(o, c, 0.1, 0, 2.6, 2.3, { kind: 'lattice', hex: wood }, l);
      noren(o, c - 1.3, c + 1.3, 2.95, 0.3, { hex: brand[0], h: 0.75, n: 4 }, l);
      if (!l) for (const s of [-1.75, 1.75]) lantern(o, c + s, 2.7, 0.35, 0.24, { arm: 0 });
    });
    f.claim(c - 2.1, c + 2.1, 1.6, 3.3);
    f.glass(0.4, c - 2.15, 0.7, 2.6, { hex: wood, glass: 0xf2e2bc });
    f.glass(c + 2.15, f.L - 0.4, 0.7, 2.6, { hex: wood, glass: 0xf2e2bc });
    if (!lod)
      f.run(() => {
        mb.sign('h', 100, c, 3.7 + (old ? pw * 0.09 : 0.45), 0.03, Math.min(pw * 0.34, 3));
      });
    const g = S.face(a, 'f');
    g.row(Math.max(2, Math.round(g.L / 3.2)), 1.2, 1.9, 1.4, {
      kind: 'grid',
      hex: wood,
      nx: 4,
      ny: 2,
      glass: 0xf2e6cc,
      sill: false,
    });
    g.bar(0, 0.7, 0xb9c0c2, 0.07, M.STONE);
    if (a.x1 - a.x0 > 4 && !old) roofs(S, a, { max: 3, house: false, big: false });
    else if (lod < 2) {
      mb.use(P.roof, M.ROOF_TILE);
    }
    for (const v of [a, m]) for (const s of 'lr') S.face(v, s).life(2, { doors: 0 });
    const h = S.face(m, 'f');
    if (h.L > 8) for (const x of [0.25, 0.75]) h.plate(h.L * x, H - 0.9, 1.5, r.i(26, 30));
    // chimney of the boiler house, its name painted down the shaft; steam
    const cx = bl ? mid(bl) : e > 0 ? q.x1 - 1.6 : q.x0 + 1.6,
      cz = bl ? (bl.z0 + bl.z1) / 2 : m.z0 + 1.6,
      y0 = bl ? bl.y1 : m.y1 + (old ? 0 : 0);
    const cc = r.pick([0xf0ece2, 0xb9695a, 0xd9dee0]),
      cy = old && !bl ? y0 - 0.4 : y0;
    mb.use(cc, cc === 0xb9695a ? M.BRICK : M.CONCRETE).cyl(
      cx,
      cy,
      cz,
      0.78,
      y0 + ch - H * 0.3 - cy,
      lod > 1 ? 5 : lod ? 7 : 14,
      { r1: 0.52, cap: lod > 0 },
    );
    const T = y0 + ch - H * 0.3;
    if (!lod) {
      mb.use(mixHex(cc, 0x55657e, 0.35), M.CONCRETE).cyl(cx, T, cz, 0.62, 0.35, 14, { capBottom: true });
      for (const y of [0.35, 0.7])
        mb.use(0x7f8c98, M.PLAIN).cyl(cx, lerp(y0, T, y), cz, lerp(0.78, 0.52, y) + 0.05, 0.12, 14, {
          cap: true,
          capBottom: true,
        });
      mb.sign('v', 76 + (b.seed % 20), cx, lerp(y0, T, 0.53), cz + 0.72, 0.62, 2.48);
    }
    steam(S, cx, T + 0.4, cz, 1.1);
    const av = [{ x0: cx - 1.2, x1: cx + 1.2, z0: cz - 1.2, z1: cz + 1.2 }];
    if (bl) {
      roofs(S, bl, { avoid: av, max: 4, house: false, big: false, garden: false, solar: false });
      for (const s of 'lrb') S.face(bl, s).life(2, { doors: s === 'b' ? 1 : 0 });
      if (!lod)
        S.some({ x0: bl.x0, x1: bl.x1, z0: bl.z1, z1: by.z1 }, 1, 2, 0.7, (x, z) => {
          for (let i = 0; i < 9; i++)
            mb.use(i % 2 ? 0xb98a5e : 0xa87650, M.WOOD).cbox(
              x - 0.8 + (i % 5) * 0.38,
              i > 4 ? 0.32 : 0,
              z,
              0.32,
              0.32,
              0.6,
            );
        });
    }
    // open-air bath behind a bamboo screen: on the roof of the new house, in the garden of the old one
    if (!old) {
      const w = Math.min(7, (m.x1 - m.x0) * 0.4),
        d = Math.min(4, (m.z1 - m.z0) * 0.4),
        x = e > 0 ? m.x0 + 1.2 : m.x1 - 1.2 - w,
        z = m.z1 - d - 1.4,
        y = m.y1;
      deck(S, { x0: x - 0.6, x1: x + w + 0.6, z0: z - 0.6, z1: z + d + 0.6 }, y, wood);
      pool(S, x, z, x + w, z + d, y + 0.07, { rim: 0x8f9aa0, hex: 0x8fd8dc });
      steam(S, x + w / 2, y + 0.5, z + d / 2, 0.55);
      pergola(S, x - 0.4, z - 0.5, x + w * 0.45, z + d + 0.5, y + 0.07, { hex: wood });
      roofs(S, m, { avoid: [...av, { x0: x - 1, x1: x + w + 1, z0: z - 1, z1: z + d + 1.2 }], max: 7, garden: false });
    } else if (bd > 4) {
      const x0 = e > 0 ? by.x0 : by.x0 + bw + 0.6,
        x1 = e > 0 ? by.x1 - bw - 0.6 : by.x1,
        w = x1 - x0;
      S.area(x0, by.z0, x1, by.z1, 'gravel');
      if (w > 5)
        S.put((x0 + x1) / 2, (by.z0 + by.z1) / 2, w - 1.4, Math.min(bd - 0.8, 6), (x, z) => {
          const l = w / 2 - 1.2,
            d = Math.min(bd - 0.8, 6) / 2 - 0.5;
          pool(S, x - l, z - d, x + l, z + d, 0, { rim: 0x8f9aa0, hex: 0x8fd8dc });
          steam(S, x, 0.4, z, 0.6);
          if (!lod)
            for (let i = 0; i < 7; i++)
              lump(mb, x + Math.cos(i * 0.9) * (l + 0.12), 0.1, z + Math.sin(i * 0.9) * (d + 0.12), 0.42, 0.32, 0.4, {
                low: 0x8a949c,
                top: 0xb5bdc2,
                seg: 5,
                rings: 3,
              });
          if (d > 1.6) pergola(S, x - l * 0.9, z - d + 0.2, x - l * 0.2, z + d - 0.2, 0.25, { hex: wood, h: 2.3 });
        });
    }
    S.face(m, 'b').life(5, { doors: 1 });
    grounds(S, P, {
      door: px,
      h1: 100,
      sq: 26,
      sign: r.pick(['totem', 'none']),
      bays: 0.4,
      bikes: 1,
      people: 3,
      border: old ? r.pick(['bamboo', 'wood', 'plaster', 'block']) : r.pick(['bamboo', 'metal', 'hedge']),
      extra: () => {
        if (P.F > 4)
          S.put(clamp(px - e * (pw / 2 + 2.6), -S.X + 2.2, S.X - 2.2), q.z1 + 0.9, 3.4, 1.7, (x, z) => {
            pool(S, x - 1.5, z - 0.65, x + 1.5, z + 0.65, 0, { rim: 0xb98a5e, hex: 0x8fd8dc });
            steam(S, x, 0.3, z, 0.3);
          });
        S.some(
          { x0: q.x0, x1: q.x1, z0: q.z1 + 0.3, z1: S.Z - 0.4 },
          2,
          1.3,
          1.1,
          (x, z) => prop(mb, r.pick(['park_lantern', 'park_rock', 'tree_pine', 'ss_menu']), x, 0, z, 0, 0.6),
          r,
        );
      },
    });
  },
);

export const archetypes = [
  court,
  roofpark,
  market,
  terraces,
  bowl,
  swim,
  racket,
  showrooms,
  wedding,
  studio,
  care,
  club,
  pavilions,
  exhibit,
  green,
  bath,
];
for (const a of archetypes)
  for (const z in a.zones) a.zones[z] = Math.round(a.zones[z] * (WEIGHT[z] ?? 0.05) * 1e4) / 1e4;
archetypes.forEach(fitFar); // far boxes follow the mesh of lod 2
