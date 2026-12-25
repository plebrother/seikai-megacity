// Hotels and leisure: business and capsule hotels, grand hotels with forecourt, curved and terraced seaside hotels, castles, spas, cabins on the beach, surf shops, outlet streets, theme hall, concert hall.
//
// How a building is made. plan(b, rng) decides size, massing and colours and returns { hex, roof, fac, vols, boxes? }; far() and all lods start from it, so the levels agree.
//  - vols are boxes for massing() of the kit (top = pitched roof); curved bodies are polygons drawn with S.solid() and wallPath(), P.boxes describes them for far().
//  - Site keeps the claimed rectangles of the ground, so that cars, palms, pools and posts never stand in each other. S.r is drawn alike on every lod, S.q is a stream for small things of lod 0.
//  - S.face(vol, side) works on one wall and keeps a list of what hangs there: nothing overlaps, nothing sticks out further than the gap to the border.
//  - S.ground() is the last step: planting along the street, fence, slab with steps and ramps.
// Archetypes 'hu_*' stand on lots with the use 'hotel'. Style 'resort' (island of theme parks) shows castle and theme hall; everything else on the island comes from the zone RESORT.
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
  strip,
  sheet,
  lotBase,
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
  chimney,
  roofClutter,
  planterPot,
  noren,
  lantern,
  massing,
  drawMass,
  fasciaSign,
  shopFront,
  parkedCars,
  hvacRow,
  fireEscape,
  parapet,
  railing,
  straightStair,
  vary,
  outline,
} from '../../core/buildkit.js';
export const family = 'hotels';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t,
  TAU = Math.PI * 2,
  HALF = Math.PI / 2,
  MARK = LAYER.MARKING;
const CARS = [
  ['car_compact', 'car_sedan', 'car_wagon', 'car_suv', 'car_minivan', 'car_kei', 'car_open', 'taxi'],
  [3, 4, 3, 3, 2, 1.5, 0.6, 0.6],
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
            mb.use(hex, mat).box(a, y0, 0, b, y1, lod > 1 ? 0.3 : lod ? Math.max(0.1, d) : d, lod ? 'YZ' : 'xXyYZ');
        });
    };
    for (const [a, b] of c) {
      if (a > s) put(s, Math.min(a - 0.02, x1));
      s = Math.max(s, b + 0.02);
    }
    if (s < x1) put(s, x1);
    return this;
  }
  /** Service things on a back or side wall. */
  life(n = 6, { doors = 1, win = 0 } = {}) {
    const q = this.S.q,
      L = this.L,
      Y = this.y0;
    if (L < 1.6) return this;
    for (let i = 0; i < doors; i++) {
      const x = q.f(0.9, L - 0.9);
      if (Y < 1.6)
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
        this.put(x, Y + 0.4, 0.7, h - 0.9, 0.86, (mb, lod) =>
          ductRiser(mb, x, 0, Y + 0.5, this.y1 - 0.75, { w: 0.45, d: 0.36 }, lod),
        );
      else if (k === 6) this.put(x, Y + 2.4, 0.95, 0.75, 0.45, (mb, lod) => acUnit(mb, x, Y + 2.5, 0, {}, lod));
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
        this.claim(v.x0 - 0.05, v.z0 - 0.05, v.x1 + 0.05, v.z1 + 0.05);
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
    if (this.free(x - w / 2, this.Z - D - 0.2, x + w / 2, this.Z - 0.1)) {
      this.gates.push({ kind: 'steps', x0: x - w / 2, x1: x + w / 2, maxDepth: 3.2 });
      this.claim(x - w / 2 - 0.15, this.Z - D - 0.3, x + w / 2 + 0.15, this.Z);
    }
    return this;
  }
  /** Bays in a rectangle; outer = side the first row stands against ('f' | 'l' | 'r'). through: x ranges cut out of all rows but the last. */
  park(R, outer, { fill = 0.65, cars = CARS, through = [], arrows = true } = {}) {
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
      { w, depth: 5, fill: 0.65, cars: CARS, ...o },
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
      V = massing(this.vols.map((v) => ({ ...v, y0: lod > 1 && v.y0 === 0 ? -b.drop : v.y0 })));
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
/** Solid of revolution, profile [[r, y], ...] from below. */
function lathe(mb, x, y, z, P, seg = 10) {
  for (let i = 0; i < P.length - 1; i++)
    if (P[i + 1][1] > P[i][1] + 1e-4)
      mb.cyl(x, y + P[i][1], z, P[i][0], P[i + 1][1] - P[i][1], seg, { r1: P[i + 1][0], cap: i === P.length - 2 });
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
const mid = (q) => (q.x0 + q.x1) / 2;

// ------------------------------------------------------------------------------------------------ colours and names
/** The island is white, coral, turquoise and lemon, the town stone, cream and brick. */
const SEA = {
  hex: [0xf8f4ea, 0xf8f4ea, 0xfbeee2, 0xf9d8c8, 0xf7c9b8, 0xcdebe6, 0xd6eef6, 0xfbf0cf, 0xe6e2f4, 0xdff2e2],
  roof: [0xe88a72, 0x5fbdb8, 0x6fa8d8, 0xf0c46a, 0xd8e4e6],
  acc: [0xf0806a, 0x3fb5b0, 0xf2b84a, 0x4a9fe0, 0xf08fb0, 0x7fcaa0],
};
const TOWN = {
  hex: [0xf4f1ea, 0xede7db, 0xe9d9c3, 0xddd0bd, 0xe3e8ec, 0xd3dae0, 0xdfb9a0, 0xcf9a80, 0xc3cdd4, 0xe4dacb],
  roof: [0xc3ccd2, 0xb5c0c8, 0xd3d8d8, 0x9dbfa2],
  acc: [0x2f6fa8, 0xc8503e, 0x3f8a74, 0xd0a04a, 0x5f7390, 0x9c6a54, 0x4f86c6],
};
const tone = (b, r) => {
  const sea = b.zone === 'RESORT',
    T = sea ? SEA : TOWN,
    hex = vary(r, r.pick(T.hex), 0.03),
    roof = mixHex(vary(r, r.pick(T.roof), 0.04), 0xf0ebe0, sea ? 0.45 : 0),
    k = r.i(0, T.acc.length - 1);
  return {
    sea,
    hex,
    roof,
    acc: T.acc[k],
    acc2: T.acc[(k + 1 + r.i(0, T.acc.length - 2)) % T.acc.length],
    trim: mixHex(hex, 0xffffff, 0.55),
  };
};
const TILES = [0x5f6f88, 0x4f6a72, 0x7a6a78, 0x6e8a78, 0xb5614c],
  WOOD = [0xb98a5e, 0xa87650, 0xc79a6c, 0x8f6a4a],
  GLOW = 0xfff0cc;
const NAMES = {
  city: [
    'HOTEL MIO',
    'HOTEL ASANAGI',
    'HOTEL RIN',
    'BAY COURT',
    'STAY SORA',
    'HOTEL TSUBAME',
    'HOTEL AOI',
    'MINATO INN',
    'HOTEL KAEDE',
    'NAGI HOTEL',
    'HOTEL SUMIRE',
    'PORT STAY',
    'HOTEL AKARI',
    'SEIKAI INN',
  ],
  grand: [
    'SEIKAI GRAND',
    'GRAND ASAGI',
    'HOTEL CELESTE',
    'THE MINATO',
    'NAGI PALACE',
    'GRAND LUMIERE',
    'HOTEL AMBER',
    'THE SUMIKAWA',
  ],
  sea: [
    'NIJI RESORT',
    'CORAL BAY',
    'PALM COURT',
    'BLUE LAGOON',
    'SUNNY REEF',
    'HOTEL MARINA',
    'SORA BEACH',
    'UMI TERRACE',
    'HOTEL HIBISCUS',
  ],
};
/** Sans serif capitals as centre lines in a box 6 high (stroke 0.9): [width, closed?, line, line...]. No two strokes touch, so letters never overlap themselves. */
const GLYPH = (() => {
  const L = 0.45,
    R = 3.55,
    B = 0.45,
    T = 5.55,
    bar = [
      [0.92, 3],
      [3.2, 3],
    ],
    P = [
      [L, 0],
      [L, T],
      [2.7, T],
      [R, 4.7],
      [R, 3.6],
      [2.7, 2.7],
      [0.92, 2.7],
    ],
    arch = [
      [L, 0],
      [L, 4.4],
      [1.4, T],
      [2.6, T],
      [R, 4.4],
      [R, 0],
    ],
    o = (w, c, ...l) => ({ w, c, l });
  return {
    A: o(4, 0, arch, [
      [0.92, 2.4],
      [3.08, 2.4],
    ]),
    B: o(
      4,
      1,
      [
        [L, B],
        [L, T],
        [2.7, T],
        [R, 4.7],
        [R, 1.3],
        [2.7, B],
      ],
      [
        [0.92, 3],
        [3.08, 3],
      ],
    ),
    C: o(4, 0, [
      [R, 4],
      [R, 4.5],
      [2.6, T],
      [1.4, T],
      [L, 4.5],
      [L, 1.5],
      [1.4, B],
      [2.6, B],
      [R, 1.5],
      [R, 2],
    ]),
    D: o(4, 1, [
      [L, B],
      [L, T],
      [2.6, T],
      [R, 4.5],
      [R, 1.5],
      [2.6, B],
    ]),
    E: o(
      3.7,
      0,
      [
        [3.7, T],
        [L, T],
        [L, B],
        [3.7, B],
      ],
      bar,
    ),
    F: o(
      3.6,
      0,
      [
        [3.6, T],
        [L, T],
        [L, 0],
      ],
      bar,
    ),
    G: o(4, 0, [
      [R, 4],
      [R, 4.5],
      [2.6, T],
      [1.4, T],
      [L, 4.5],
      [L, 1.5],
      [1.4, B],
      [2.6, B],
      [R, 1.5],
      [R, 3],
      [2.1, 3],
    ]),
    H: o(
      4,
      0,
      [
        [L, 0],
        [L, 6],
      ],
      [
        [R, 0],
        [R, 6],
      ],
      [
        [0.92, 3],
        [3.08, 3],
      ],
    ),
    I: o(0.9, 0, [
      [L, 0],
      [L, 6],
    ]),
    J: o(4, 0, [
      [R, 6],
      [R, 1.5],
      [2.6, B],
      [1.4, B],
      [L, 1.5],
      [L, 2],
    ]),
    K: o(
      3.9,
      0,
      [
        [L, 0],
        [L, 6],
      ],
      [
        [3.6, 5.8],
        [1.6, 3],
        [3.6, 0.2],
      ],
    ),
    L: o(3.6, 0, [
      [L, 6],
      [L, B],
      [3.6, B],
    ]),
    M: o(
      5,
      0,
      [
        [L, 0],
        [L, 4.5],
        [1.4, T],
        [3.6, T],
        [4.55, 4.5],
        [4.55, 0],
      ],
      [
        [2.5, 1.2],
        [2.5, 5.08],
      ],
    ),
    N: o(4, 0, arch),
    O: o(4, 1, [
      [1.4, B],
      [L, 1.5],
      [L, 4.5],
      [1.4, T],
      [2.6, T],
      [R, 4.5],
      [R, 1.5],
      [2.6, B],
    ]),
    P: o(4, 0, P),
    R: o(4, 0, P, [
      [2.3, 1.9],
      [3.4, 0.2],
    ]),
    S: o(4, 0, [
      [R, 4.1],
      [R, 4.6],
      [2.6, T],
      [1.4, T],
      [L, 4.6],
      [L, 3.9],
      [1.35, 3],
      [2.65, 3],
      [R, 2.1],
      [R, 1.4],
      [2.6, B],
      [1.4, B],
      [L, 1.4],
      [L, 1.9],
    ]),
    T: o(
      4,
      0,
      [
        [0, T],
        [4, T],
      ],
      [
        [2, 0],
        [2, 5.08],
      ],
    ),
    U: o(4, 0, [
      [L, 6],
      [L, 1.5],
      [1.4, B],
      [2.6, B],
      [R, 1.5],
      [R, 6],
    ]),
    V: o(4, 0, [
      [L, 6],
      [L, 2.4],
      [2, 0.7],
      [R, 2.4],
      [R, 6],
    ]),
    W: o(
      5,
      0,
      [
        [L, 6],
        [L, 1.5],
        [1.4, B],
        [3.6, B],
        [4.55, 1.5],
        [4.55, 6],
      ],
      [
        [2.5, 0.92],
        [2.5, 4.6],
      ],
    ),
    Y: o(
      4,
      0,
      [
        [L, 6],
        [L, 4],
        [1.4, 3],
        [2.6, 3],
        [R, 4],
        [R, 6],
      ],
      [
        [2, 0],
        [2, 2.53],
      ],
    ),
  };
})();
const wordLen = (t, h) => {
  let w = -1.5;
  for (const c of t) w += c === ' ' ? 2.4 : GLYPH[c].w + 1.5;
  return (w * h) / 6;
};
/** Channel letters, h high, centred at x, foot at y, on the plane z facing +z. back: readable from behind as well (roof signs). vert: letters below each other from y downwards. */
function word(mb, text, x, y, z, h, { hex = GLOW, back = false, vert = false, mat = M.EMISSIVE, p = 90 } = {}) {
  const s = h / 6;
  let X = x - wordLen(text, h) / 2,
    Y = y;
  mb.use(hex, mat, mat === M.EMISSIVE ? p : 0);
  for (const c of text) {
    if (c === ' ') {
      vert ? (Y -= h * 0.5) : (X += 2.4 * s);
      continue;
    }
    const g = GLYPH[c];
    if (vert) {
      X = x - (g.w * s) / 2;
      Y -= h * 1.18;
    }
    g.l.forEach((l, k) => {
      const cl = g.c && !k,
        n = l.length,
        N = cl ? n : n - 1,
        D = Array.from({ length: N }, (_, i) => {
          const a = l[i],
            b = l[(i + 1) % n],
            q = Math.hypot(b[0] - a[0], b[1] - a[1]);
          return [-(b[1] - a[1]) / q, (b[0] - a[0]) / q];
        });
      const off = (i, e) => {
        const a = D[cl ? (i + N - 1) % N : Math.max(0, i - 1)],
          b = D[cl ? i % N : Math.min(i, N - 1)],
          q = 1 + a[0] * b[0] + a[1] * b[1],
          v = l[i % n];
        return [X + (v[0] + ((a[0] + b[0]) / q) * e * 0.45) * s, Y + (v[1] + ((a[1] + b[1]) / q) * e * 0.45) * s];
      };
      for (let i = 0; i < N; i++) {
        const j = cl ? (i + 1) % n : i + 1,
          a = off(i, -1),
          b = off(j, -1),
          d = off(j, 1),
          e = off(i, 1);
        mb.quad([...a, z], [...b, z], [...d, z], [...e, z]);
        if (back) mb.quad([...b, z - 0.12], [...a, z - 0.12], [...e, z - 0.12], [...d, z - 0.12]);
      }
    });
    X += (g.w + 1.5) * s;
  }
}

// ------------------------------------------------------------------------------------------------ additions to walls and lots
Object.assign(Face.prototype, {
  /** Name in letters of light; panel: colour of a board behind them. */
  word(t, x, y, h, { hex = 0xf8f4ea, panel, d = 0.12, ...o } = {}) {
    const w = wordLen(t, h) + (panel !== undefined ? h * 1.2 : 0.1),
      H = h * (panel !== undefined ? 1.7 : 1);
    return this.put(x, y, w, H, d + 0.06, (mb, lod) => {
      if (lod > 1) {
        if (panel !== undefined) mb.use(panel, M.PLAIN).box(x - w / 2, y, 0.3, x + w / 2, y + H, 0.3, 'Z');
        return;
      }
      const f = lod ? 0.1 : d;
      if (panel !== undefined) mb.use(panel, M.METAL_PANEL).box(x - w / 2, y, 0, x + w / 2, y + H, f, 'xXyYZ');
      if (lod && h < 0.7) return;
      word(mb, t, x, y + (H - h) / 2, panel !== undefined ? f + (lod ? 0.1 : 0.04) : lod ? 0.12 : 0.1, h, {
        hex,
        ...o,
      });
    });
  },
  /** Tall sign standing out from the wall, print of the atlas (v slot). */
  blade(x, y, w, slot, rim = 0xe9ecee) {
    return this.put(x, y, 0.4, w * 4, w + 0.2, (mb, lod) => {
      if (lod > 1) {
        mb.use(mixHex(rim, 0x7f93a8, 0.4), M.PLAIN).box(x - 0.15, y, 0, x + 0.15, y + w * 4, w + 0.15, 'xXZ');
        return;
      }
      mb.bladeSign('v', slot, x, y + w * 2, 0.16 + w / 2, w, w * 4, 0.24, rim);
      if (!lod) {
        mb.use(0x7d8894, M.PLAIN);
        for (const q of [0.2, 0.8]) mb.box(x - 0.04, y + w * 4 * q, 0, x + 0.04, y + w * 4 * q + 0.09, 0.16, 'xXyY');
      }
    });
  },
  /** Structure in front of a facade pattern: 'piers' | 'bands' | 'grid' | 'fins' | 'boxes' | 'none'; it follows the bays and floors of the volume. */
  relief(kind, hex, { d = 0.26 } = {}) {
    const { v, L, y0, y1, S } = this,
      n = Math.max(1, Math.round(L / (v.bay ?? 3.2))),
      m = Math.max(1, Math.round((y1 - y0) / (v.floorH ?? 3.2))),
      fh = (y1 - y0) / m,
      by = L / n,
      busy = (a, b, c, e) =>
        this.used.some((q) => q[0] < b + 0.03 && q[1] > a - 0.03 && q[2] < e + 0.03 && q[3] > c - 0.03);
    if (S.lod > 1 || kind === 'none') return this;
    if (d > this.room - 0.05) return this;
    if (kind === 'boxes') {
      if (!S.lod)
        this.run((mb) => {
          const s = (S.b.seed % 5) + 2;
          for (let i = 0; i < n; i++)
            for (let j = 0; j < m; j++)
              if ((i * 3 + j * 5 + s) % 7 < 2) {
                const x0 = by * i + by * 0.12,
                  x1 = by * (i + 1) - by * 0.12,
                  a = y0 + j * fh + fh * 0.14,
                  c = a + fh * 0.72,
                  e = Math.min(0.42, this.room - 0.05);
                if (busy(x0, x1, a, c)) continue;
                mb.use(hex, M.METAL_PANEL).box(x0, a, 0, x1, c, e, 'xXyY');
                sash(mb, x0, a, x1, c, e, { t: 0.09, rec: 0.05, hex });
              }
        });
      return this;
    }
    if (/piers|grid|fins/.test(kind)) {
      const k = kind === 'fins' ? 0.12 : 0.36,
        st = S.lod && n > 9 ? Math.ceil(n / 9) : 1;
      this.run((mb, lod) => {
        mb.use(hex, kind === 'fins' ? M.PLAIN : M.PLASTER);
        for (let i = 0; i <= n; i += st) {
          const x = clamp(by * i, k / 2 + 0.02, L - k / 2 - 0.02);
          let y = y0 + 0.28;
          const cut = this.used
            .filter((q) => q[0] < x + k / 2 + 0.03 && q[1] > x - k / 2 - 0.03)
            .map((q) => [q[2], q[3]])
            .sort((a, c) => a[0] - c[0]);
          for (const [a, c] of [...cut, [y1 - 0.04, y1]]) {
            if (a - 0.03 > y + 0.4) mb.box(x - k / 2, y, 0, x + k / 2, a - 0.03, d, lod ? 'xXZ' : 'xXyYZ');
            y = Math.max(y, c + 0.03);
          }
        }
      });
    }
    if (/bands|grid/.test(kind) && !S.lod) {
      const st = m > 14 ? 2 : 1,
        D = kind === 'grid' ? d * 0.55 : d * 0.7;
      this.run((mb) => {
        mb.use(hex, M.PLASTER);
        for (let j = 0; j < m; j += st) {
          const a = y0 + j * fh + (j ? -0.12 : 0.3),
            c = a + 0.26;
          if (!busy(0, L, a, c)) mb.box(0.02, a, 0, L - 0.02, c, D, 'xXyYZ');
        }
      });
    }
    return this;
  },
});
Object.assign(Site.prototype, {
  /** Body with any plan: walls (material o.mat, a facade pattern or a surface), roof and parapet. */
  solid(
    P,
    y0,
    y1,
    {
      hex,
      mat = M.PLASTER,
      bay = 3.2,
      fh = 3.2,
      roof = 0xc3ccd2,
      edge = { kind: 'coping', h: 0.7 },
      walls = true,
    } = {},
  ) {
    const { mb, lod, b } = this;
    if (walls)
      mb.use(hex, M.PLASTER).prism(P, y0 === 0 && lod > 1 ? -b.drop : y0, y1, {
        top: false,
        sideMat: mat,
        bay,
        floorH: fh,
      });
    if (edge) parapet(mb, P, y1, { hex, roof, ...edge }, lod);
    else {
      mb.use(roof, M.ROOF_FLAT);
      mb.poly(P, y1);
    }
    return this;
  },
  palm(x, z, s = 0.8) {
    return this.put(x, z, 1.5, 1.5, () => prop(this.mb, 'tree_palm', x, 0, z, this.r.f(0, TAU), s));
  },
  /** n palms or garden trees at free places of a box. */
  grove(q, n, { kind = 'palm', h = [3, 5] } = {}) {
    const { r, mb, lod } = this;
    return this.some(
      q,
      n,
      2,
      2,
      (x, z) => {
        const k = r.next(),
          a = r.f(0, TAU);
        if (kind === 'palm') prop(mb, 'tree_palm', x, 0, z, a, lerp(0.55, 0.95, k));
        else yardTree(mb, x, 0, z, lerp(h[0], h[1], k), { kind }, r, lod);
      },
      r,
    );
  },
  /** Free form basin with a stone rim; P = outline. */
  pool(P, { rim = 0xf4efe2, hex = 0x74d3ea, h = 0.18, w = 0.5 } = {}) {
    const { mb, lod } = this,
      a = P.map((q) => q[0]),
      c = P.map((q) => q[1]);
    this.claim(Math.min(...a) - 0.35, Math.min(...c) - 0.35, Math.max(...a) + 0.35, Math.max(...c) + 0.35);
    if (lod > 1) return this;
    mb.use(hex, M.WATER_STILL).poly(P, h * 0.6);
    strip(mb.use(rim, M.STONE), P, w, 0, h, { closed: true });
    return this;
  },
  /** Pairs of sun beds under a parasol (or straw roof). */
  beds(q, n, hex, straw = false) {
    const { r, mb, lod } = this;
    return this.some(
      q,
      n,
      2.5,
      2.2,
      (x, z) => {
        const c = r.chance(0.5) ? hex : 0xf8f4ea;
        umbrella(mb, x, 0, z, 1.15, straw ? 0xd9b878 : c, lod);
        if (lod) return;
        for (const e of [-1, 1]) {
          mb.use(0xf4f1ea, M.PLAIN).box(
            x + e * 0.72 - 0.32,
            0.2,
            z - 0.45,
            x + e * 0.72 + 0.32,
            0.3,
            z + 0.95,
            'xXyYzZ',
          );
          mb.use(hex, M.PLAIN);
          const a = x + e * 0.72 - 0.3,
            g = a + 0.6;
          mb.quad([a, 0.33, z - 0.4], [g, 0.33, z - 0.4], [g, 0.8, z - 0.95], [a, 0.8, z - 0.95]);
          mb.quad([g, 0.31, z - 0.42], [a, 0.31, z - 0.42], [a, 0.78, z - 0.97], [g, 0.78, z - 0.97]);
          mb.use(0xb9c4cc, M.PLAIN).cbox(x + e * 0.72, 0, z + 0.2, 0.5, 0.2, 0.9, 'xXzZ');
        }
      },
      r,
    );
  },
  people(
    q,
    n,
    ids = [
      'person_tourist',
      'person_traveler',
      'person_summergirl',
      'person_casual_f',
      'person_polo',
      'person_youth',
      'person_child_red',
    ],
  ) {
    const r = this.r;
    for (let i = 0; i < n; i++) {
      const x = r.f(q.x0, q.x1),
        z = r.f(q.z0, q.z1),
        k = r.pick(ids),
        a = r.f(0, TAU);
      this.put(x, z, 0.6, 0.6, () => prop(this.mb, k, x, 0, z, a));
    }
    return this;
  },
  /** Planting along the street where nothing else stands, fence at the other sides, slab of the lot with its steps and ramps. */
  ground({ edge = 'bed', border = 'hedge', h, kind = 'paving', hex, trees = 0.5, tree = 'round', steps = 1.8 } = {}) {
    const { X, Z, mb, lod, b, r } = this;
    for (let i = 0; this.up && !this.gates.some((g) => g.kind === 'steps') && i * 0.7 < X - 1.3; i++) {
      this.steps(i * 0.7, steps);
      if (!this.gates.some((g) => g.kind === 'steps')) this.steps(-i * 0.7, steps);
    }
    if (this.up && !this.gates.length) {
      this.gates.push({ kind: 'steps', x0: -0.9, x1: 0.9, maxDepth: 2.6 });
      this.claim(-1, Z - 2.7, 1, Z);
    }
    const c = this.used
      .filter((q) => q[3] > Z - 1.12 && q[1] < Z)
      .map((q) => [q[0], q[2]])
      .sort((a, d) => a[0] - d[0]);
    let s = -X + 0.42;
    c.push([X - 0.3, X]);
    if (edge !== 'none')
      for (const [a, d] of c) {
        let e = a - 0.12;
        while (e - s > 1.3) {
          const f = Math.min(e, s + (edge === 'bed' ? 9 : 40)),
            L = f - s,
            n = Math.round((L / 6) * trees),
            end = e - f < 1.8 ? e : f;
          if (edge === 'bed')
            plantBed(
              mb,
              s,
              Z - 1.02,
              end === e && e - f > 0 ? f : f,
              Z - 0.14,
              0,
              { trees: n, kind: tree, h: [2, 2.75] },
              r,
              lod,
            );
          else if (edge === 'hedge')
            fence(
              mb,
              [
                [s + 0.35, Z - 0.52],
                [f - 0.35, Z - 0.52],
              ],
              0,
              { kind: 'hedge', h: 0.85 },
              lod,
            );
          this.claim(s, Z - 1.02, f, Z - 0.1);
          s = f + (edge === 'bed' ? 1.7 : 0.12);
        }
        s = Math.max(s, d + 0.12);
      }
    const l = b.flags & BFLAG.SIDE_L,
      g = b.flags & BFLAG.SIDE_R;
    if (border !== 'none')
      fenceLot(
        mb,
        b,
        {
          kind: border,
          h: h ?? (border === 'hedge' ? 1.1 : border === 'plaster' ? 1.9 : 1.2),
          sides: l && g ? 'b' : l ? 'rb' : g ? 'bl' : 'rbl',
          inset: border === 'hedge' ? 0.36 : 0.24,
        },
        lod,
      );
    lotBase(b, mb, lod, {
      kind,
      hex,
      yards: this.areas,
      footprint: this.foot,
      front: this.gates.length ? this.gates : { kind: 'none', x0: -1, x1: 1 },
      rim: false,
    });
  },
});
function umbrella(mb, x, y, z, R, hex, lod) {
  if (lod > 1) return;
  mb.use(hex, M.PLAIN).cyl(x, y + 2.05, z, R, 0.5, lod ? 5 : 8, { r1: 0.03, cap: false, capBottom: !lod });
  if (!lod) mb.use(0xf4f1ea, M.PLAIN).cyl(x, y, z, 0.03, 2.05, 5, { cap: false });
}
const oval = (x, z, a, b, n = 16, k = 0, t = 0) =>
  Array.from({ length: n }, (_, i) => {
    const u = (i / n) * TAU,
      m = 1 + k * Math.sin(2 * u + t);
    return [x + Math.cos(u) * a * m, z + Math.sin(u) * b * m];
  });

/** Ground floor wall of v (its mats.f must be -1), cut into pieces from left to right: { w: metres (or 0 = share of the rest), k: 'lobby' | 'shop' | 'wall' | 'garage' | 'glass', ... }. */
function groundRow(S, v, segs, C, { ap = 1.2, wall = v.hex, mat = M.PLASTER, names } = {}) {
  const f = S.face(v, 'f'),
    h = v.y1 - v.y0,
    fix = segs.reduce((a, s) => a + (s.w || 0), 0),
    nf = segs.filter((s) => !s.w).length,
    k = nf ? 1 : f.L / fix,
    rest = nf ? (f.L - fix) / nf : 0;
  let x = 0;
  if (S.lod > 1) f.run((mb) => mb.facade(0, 0, f.L, 0, -S.b.drop, h, M.SHOPFRONT, 4, h + S.b.drop, wall));
  for (const s of segs) {
    const a = x,
      e = (x += s.w ? s.w * k : rest),
      c = (a + e) / 2,
      W = e - a,
      r = new Rng(S.r.uint());
    if (s.k === 'shop') {
      if (S.lod < 2)
        f.run((mb, lod) =>
          shopFront(
            mb,
            a,
            e,
            0,
            0,
            h,
            { group: 'food', hex: wall, ...s.o, front: Math.min(s.o?.front ?? ap, Math.max(0.45, S.Z - v.z1 - 1.2)) },
            r,
            lod,
          ),
        );
      f.claim(a, e, 0, h);
      S.claim(v.x0 + a, v.z1, v.x0 + e, v.z1 + Math.min(1.1, ap));
      continue;
    }
    if (S.lod < 2) f.run((mb) => mb.use(s.hex ?? wall, s.mat ?? mat).box(a, 0, 0, e, h, 0, 'Z'));
    if (s.k === 'garage') {
      const w = Math.min(W - 0.5, 5);
      f.put(c, 0, w + 0.2, 2.9, 0.2, (mb, lod) =>
        rollerDoor(mb, c - w / 2, c + w / 2, 0, 0, 2.6, { open: s.open ?? 0 }, lod),
      );
      S.claim(v.x0 + c - w / 2, v.z1, v.x0 + c + w / 2, S.Z);
      if (S.up) continue;
      f.put(c, 3, 0.6, 0.6, 0.2, (mb, lod) => {
        if (!lod) mb.sign('s', 0, c, 3.3, 0.03, 0.56, 0.56);
      });
    } else if (s.k === 'lobby') {
      const w = W > 4 ? 2.2 : 1.4,
        cd = Math.min(ap, 1.8),
        top = Math.min(h - 0.2, 2.62);
      f.entry(c, w, 2.45, {
        hex: s.frame ?? 0x7f8c98,
        canopy: cd,
        canopyHex: s.canopy ?? C.acc,
        over: W > 5 ? 0.9 : 0.35,
      });
      const g = w / 2 + 0.16;
      if (W / 2 - g > 0.9) {
        f.glass(a + 0.3, c - g, 0.03, top, { hex: s.frame, glass: 0xf6ead0 });
        f.glass(c + g, e - 0.3, 0.03, top, { hex: s.frame, glass: 0xf6ead0 });
      }
      const t = s.name;
      if (t) {
        const lh = Math.min(0.62, h - 3.45, (W - 0.6) / wordLen(t, 1));
        if (lh > 0.22) f.word(t, c, 3.12, lh, { hex: s.ink ?? 0x55657e, mat: M.EMISSIVE, p: 30 });
      }
      for (const i of [-1, 1])
        S.put(v.x0 + c + i * (w / 2 + 0.55), v.z1 + 0.5, 0.75, 0.75, (X, z) =>
          planterPot(S.mb, X, 0, z, 0.26, r, S.lod),
        );
    } else if (s.k === 'glass')
      f.glass(a + 0.3, e - 0.3, 0.05, Math.min(h - 0.5, s.h ?? 3.2), {
        hex: s.frame,
        ny: 2,
        glass: s.glass ?? 'store',
        dado: s.dado,
      });
    else f.row(Math.max(1, Math.round(W / 3)), 1.1, 1.2, 1.4, { kind: 'fixed' }, a + 0.3, e - 0.3);
  }
  return f;
}
/** Letters of light on a frame at the front edge of a flat roof. Returns the place they take. */
function roofWord(S, v, t, hex, { k = 0.8, max = 2.6, lift = 1.3, z = v.z1 - 0.9, x = mid(v) } = {}) {
  const W = v.x1 - v.x0,
    h = clamp((W * k) / wordLen(t, 1), 0.7, max),
    L = Math.min(wordLen(t, h), W),
    y = v.y1 + lift,
    { mb, lod } = S,
    a = { x0: x - L / 2 - 0.2, x1: x + L / 2 + 0.2, z0: z - 1.3, z1: v.z1 };
  if (lod > 1 || wordLen(t, h) > W - 0.4) return a;
  word(mb, t, x, y, z, h, { hex, back: true });
  if (lod) return a;
  mb.use(0x8b99a8, M.PLAIN);
  for (const q of [0.08, 0.92])
    mb.box(x - L / 2, y + h * q - 0.05, z - 0.09, x + L / 2, y + h * q + 0.05, z - 0.03, 'xXyYzZ');
  const n = Math.max(2, Math.round(L / 2.6));
  for (let i = 0; i <= n; i++) {
    const X = lerp(x - L / 2 + 0.1, x + L / 2 - 0.1, i / n);
    mb.box(X - 0.04, v.y1, z - 0.26, X + 0.04, y + h * 0.95, z - 0.18, 'xXYzZ');
    beam(mb, [X, v.y1 + 0.02, z - 1.1], [X, y + h * 0.7, z - 0.28], 0.06, 0.06, false);
  }
  return a;
}
/** Side and back walls: pipes, meters, air conditioners. */
const plainSides = (S, v, n = 5, o) => {
  for (const s of 'lr') S.face(v, s).life(n, { doors: 0, ...o });
  S.face(v, 'b').life(n + 2, { doors: 1, ...o });
};
/** Drive with two gates in front of an entrance: legs at x -+ w / 2, cross lane between z0 and z0 + 4.6. Returns the island { x0, x1, z0, z1 }. */
function driveLoop(S, x, z0, w, { kind = 'asphalt', hex, lane = 4.4 } = {}) {
  const Z = S.Z,
    a = S.drive(x - w / 2, lane),
    c = S.drive(x + w / 2, lane),
    g = (p) => S.claim(p - lane / 2 - 0.1, z0, p + lane / 2 + 0.1, Z);
  S.area(a - lane / 2, z0, c + lane / 2, z0 + 4.6, kind, hex);
  for (const p of [a, c]) {
    S.area(p - lane / 2, z0 + 4.6, p + lane / 2, Z, kind, hex);
    g(p);
  }
  S.claim(a - lane / 2, z0, c + lane / 2, z0 + 4.6);
  return { x0: a + lane / 2 + 0.25, x1: c - lane / 2 - 0.25, z0: z0 + 4.9, z1: Z - 1.2 };
}
/** Stepped fountain with jets. */
function fountain(S, x, z, R) {
  S.put(x, z, 2 * R, 2 * R, () => {
    const { mb, lod } = S,
      n = lod ? 8 : 16;
    if (lod > 1) return;
    const P = oval(x, z, R - 0.25, R - 0.25, n);
    mb.use(0x8ad8ee, M.WATER_STILL).poly(P, 0.3);
    strip(mb.use(0xe6dfd0, M.STONE), P, 0.4, 0, 0.42, { closed: true });
    mb.use(0xe6dfd0, M.STONE);
    lathe(
      mb,
      x,
      0.3,
      z,
      lod
        ? [
            [0.3, 0],
            [0.3, 1],
          ]
        : [
            [0.35, 0],
            [0.22, 0.4],
            [0.22, 0.8],
            [0.3, 0.9],
            [R * 0.4, 1.15],
            [R * 0.42, 1.28],
          ],
      n,
    );
    if (lod) return;
    mb.use(0xe4f6fc, M.PLAIN);
    lathe(
      mb,
      x,
      1.58,
      z,
      [
        [0.13, 0],
        [0.09, 0.7],
        [0.02, 1.2],
      ],
      6,
    );
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU,
        p = (t) => [x + Math.cos(a) * R * t, 0, z + Math.sin(a) * R * t],
        q = [
          [0.8, 0.32],
          [0.7, 1.05],
          [0.52, 1.25],
          [0.38, 1.6],
        ].map(([t, y]) => {
          const v = p(t);
          v[1] = y;
          return v;
        });
      mb.tube(q, 0.025, 4);
    }
  });
}
/** Row of flagpoles along x. */
function flags(S, x, z, n, C, h = 8) {
  const { mb, lod } = S;
  for (let i = 0; i < n; i++) {
    const X = x + (i - (n - 1) / 2) * 1.7;
    S.put(X, z, 0.5, 0.5, () => {
      if (lod > 1) return;
      mb.use(0xdfe5e8, M.PLAIN).cyl(X, 0, z, 0.06, h, lod ? 3 : 6, { r1: 0.035 });
      const c = [C.acc, 0xf8f4ea, C.acc2, 0x5fb8d8][i % 4],
        y = h - 0.15,
        p = (u, v) => [X + 0.06 + u * 1.5, y - v * 0.95 - u * 0.12, z + Math.sin(u * 5 + i) * 0.12 * u];
      mb.use(c, M.PLAIN);
      for (let k = 0; k < (lod ? 1 : 3); k++) {
        const m = lod ? 1 : 3,
          a = p(k / m, 1),
          b = p((k + 1) / m, 1),
          d = p((k + 1) / m, 0),
          e = p(k / m, 0);
        mb.quad(a, b, d, e);
        mb.quad(b, a, e, d);
      }
    });
  }
}
/** Wall of facade strips along a path (outside on the right). */
const wallPath = (mb, P, y0, y1, mat, bay, fh, hex) => {
  for (let i = 1; i < P.length; i++) mb.facade(P[i - 1][0], P[i - 1][1], P[i][0], P[i][1], y0, y1, mat, bay, fh, hex);
};
/** Balcony floor between the wall path A and the edge path B (street side on the right of the heading), with rail 'glass' | 'wall' | 'bars'. */
function deck(
  mb,
  A,
  B,
  y,
  {
    th = 0.18,
    slab = 0xf4f1ea,
    rail = 'glass',
    hex = 0xf8f6f0,
    glass = 0xb9dcea,
    h = 1.05,
    ends = true,
    fine = true,
  } = {},
) {
  const q = (p, Y) => [p[0], Y, p[1]],
    n = A.length;
  mb.use(slab, M.CONCRETE);
  for (let i = 1; i < n; i++) {
    const a = A[i - 1],
      b = A[i],
      c = B[i],
      d = B[i - 1];
    mb.quad(q(d, y), q(c, y), q(b, y), q(a, y));
    mb.quad(q(a, y - th), q(b, y - th), q(c, y - th), q(d, y - th));
    mb.quad(q(d, y - th), q(c, y - th), q(c, y), q(d, y));
  }
  if (ends) {
    const [a, d, b, c] = [A[0], B[0], A[n - 1], B[n - 1]];
    mb.quad(q(a, y - th), q(d, y - th), q(d, y), q(a, y));
    mb.quad(q(c, y - th), q(b, y - th), q(b, y), q(c, y));
  }
  const R = B.map((p, i) => {
    const l = Math.hypot(p[0] - A[i][0], p[1] - A[i][1]) || 1;
    return [p[0] + ((A[i][0] - p[0]) / l) * 0.1, p[1] + ((A[i][1] - p[1]) / l) * 0.1];
  });
  if (rail === 'wall') {
    strip(mb.use(hex, M.PLASTER), R, 0.12, y, y + h);
    return;
  }
  if (rail === 'bars') {
    mb.use(hex, M.PLAIN);
    strip(mb, R, 0.05, y + h - 0.05, y + h, { bottom: fine });
    strip(mb, R, 0.04, y + h * 0.55, y + h * 0.55 + 0.04, { bottom: fine });
    if (fine) strip(mb, R, 0.04, y + 0.18, y + 0.22, { bottom: true });
    return;
  }
  sheet(mb.use(glass, M.GLASS), R, y, y + h - 0.05);
  if (fine) strip(mb.use(hex, M.PLAIN), R, 0.06, y + h - 0.05, y + h, { bottom: true });
}
/** Round tower with a pointed roof. */
function turret(mb, x, y0, z, r, h, { hex, roof, rise = r * 2.6, flag, trim = 0xf8f4ea, win = 3 } = {}, lod) {
  const n = lod > 1 ? 4 : lod ? 6 : 14;
  mb.use(hex, M.PLASTER).cyl(x, y0, z, r, h, n, { cap: false });
  mb.use(trim, M.PLASTER);
  if (!lod)
    lathe(
      mb,
      x,
      y0 + h,
      z,
      [
        [r, -0.7],
        [r + 0.3, -0.35],
        [r + 0.3, 0.02],
      ],
      n,
    );
  mb.use(roof, M.ROOF_SHINGLE).cyl(x, y0 + h, z, r + (lod > 1 ? 0.2 : 0.42), rise, n, {
    r1: 0.03,
    cap: false,
    capBottom: lod < 2,
  });
  if (lod) return;
  mb.use(0xe8c060, M.PLAIN).sphere(x, y0 + h + rise + 0.1, z, 0.17, 7, 5);
  mb.cyl(x, y0 + h + rise, z, 0.03, 1.6, 4);
  if (flag !== undefined) {
    mb.use(flag, M.PLAIN);
    const Y = y0 + h + rise + 1.5;
    mb.tri([x + 0.04, Y - 0.6, z], [x + 1.1, Y - 0.35, z], [x + 0.04, Y, z]);
    mb.tri([x + 1.1, Y - 0.35, z], [x + 0.04, Y - 0.6, z], [x + 0.04, Y, z]);
  }
  for (let i = 0; i < win; i++)
    at(mb, x, 0, z, [0, 1.3, -1.3][i % 3], () => {
      const y = y0 + h * (0.42 + 0.17 * i);
      if (h > 5) windowGeo(mb, 0, y, r - 0.02, 0.6, 1.3, { kind: 'arch', trim: trim, sill: false }, 0);
    });
}
/** One archetype: plan(b, rng) and draw(S, P, mb, lod). */
const make = (o, plan, draw) => ({
  ...o,
  build(b, mb, lod, rng) {
    const P = plan(b, rng),
      S = new Site(b, mb, lod, rng, P.vols);
    draw(S, P, mb, lod, b);
    S.build();
  },
  far(b, rng) {
    const P = plan(b, rng);
    return P.boxes ? { color: P.hex, roof: P.roof, fac: P.fac ?? FAR.PLAIN, boxes: P.boxes } : farOf(P);
  },
});

// ------------------------------------------------------------------------------------------------ business hotel
const SKIN = [
  [M.WIN_HOTEL, 3, 'piers'],
  [M.WIN_HOTEL, 3, 'bands'],
  [M.WIN_PUNCHED, 2.7, 'none'],
  [M.WIN_DOUBLE, 3.2, 'grid'],
  [M.WIN_RIBBON, 3.2, 'fins'],
  [M.WIN_BAND_BRICK, 3, 'none'],
  [M.WIN_HOTEL, 3, 'boxes'],
  [M.WIN_PUNCHED, 2.8, 'grid'],
  [M.CURTAIN_FINS, 3, 'bands'],
];
const planBusiness = (b, r) => {
  const C = tone(b, r),
    { X, Z, up } = geo(b),
    gap = b.w < 16 ? 0.75 : r.f(1, 1.8),
    back = r.f(1.75, 2.6),
    set = up ? 3.4 : r.f(1.2, 2.5),
    e = r.chance(0.5) ? 1 : -1,
    fh = 3.05,
    gH = r.f(4, 4.8),
    n = Math.max(2, b.floors),
    H = gH + (n - 1) * fh,
    x0 = -X + gap,
    W = 2 * (X - gap);
  const yard = W > 25 && (W > 46 || r.chance(W > 31 ? 0.75 : 0.4)),
    w = yard ? clamp(W * r.f(0.5, 0.68), 13.5, Math.min(44, W - 9.4)) : W,
    q = { x0: e > 0 ? -x0 - w : x0, z0: -Z + back, z1: Z - set };
  q.x1 = q.x0 + w;
  const D = q.z1 - q.z0,
    slab = D < 21 ? D : r.f(14.5, 18.5),
    z = q.z1 - slab,
    S = r.pick(SKIN),
    name = r.pick(NAMES.city),
    core = w > 12 && r.chance(0.6),
    top = n > 5 && r.chance(0.6);
  const side = { l: M.WIN_SMALL, r: M.WIN_SMALL, b: M.WIN_PUNCHED },
    m = { x0: q.x0, x1: q.x1, z0: z, z1: q.z1 },
    g = vol(m, 0, gH, {
      hex: r.pick([C.hex, mixHex(C.hex, 0x8f7a68, 0.35), 0xd3cec4, 0xb9c0c4]),
      roof: C.roof,
      mats: { f: -1, l: M.TILE_SMALL, r: M.TILE_SMALL, b: M.PLASTER },
    }),
    body = vol(m, gH, H, {
      hex: C.hex,
      roof: C.roof,
      on: true,
      mats: { f: S[0], ...side },
      bay: S[1],
      floorH: fh,
      edge: { kind: r.pick(['coping', 'plain', 'cornice', 'louver']), h: 1 },
    }),
    vols = [g, body];
  if (D - slab > 3.6)
    vols.push({
      x0: q.x0 + w * r.f(0.06, 0.2),
      x1: q.x1 - w * r.f(0.06, 0.2),
      z0: q.z0,
      z1: z,
      y0: 0,
      y1: gH + Math.max(1, Math.round((n - 1) * r.f(0.3, 0.7))) * fh - 0.25,
      hex: C.hex,
      roof: C.roof,
      mats: { l: M.WIN_PUNCHED, r: M.WIN_PUNCHED, b: M.WIN_SMALL },
      floorH: fh,
    });
  const cw = clamp(w * 0.22, 2.6, 4.6),
    ce = r.chance(0.5) ? 1 : -1,
    cx = ce > 0 ? q.x1 - cw - 0.35 : q.x0 + 0.35;
  if (core)
    vols.push({
      x0: cx,
      x1: cx + cw,
      z0: q.z1,
      z1: q.z1 + 0.55,
      y0: gH,
      y1: H + r.f(1.4, 3.2),
      hex: r.chance(0.6) ? C.acc : mixHex(C.hex, 0x55657e, 0.35),
      roof: C.roof,
      mats: M.TILE_SMALL,
    });
  if (top)
    vols.push({
      x0: q.x0 + w * 0.14,
      x1: q.x1 - w * 0.14,
      z0: z + 2.2,
      z1: q.z1 - 2.4,
      y0: H,
      y1: H + 3.3,
      on: true,
      hex: mixHex(C.hex, 0xffffff, 0.3),
      roof: C.roof,
      mats: { f: M.WIN_RIBBON, l: M.LOUVER, r: M.LOUVER, b: M.LOUVER },
      floorH: 3.3,
    });
  return {
    ...C,
    q,
    m,
    e,
    w,
    yard,
    vols,
    g,
    body,
    wing: D - slab > 3.6 ? vols[2] : null,
    core: core ? vols.find((v) => v.y0 === gH && v.z0 === q.z1) : null,
    top: top ? vols[vols.length - 1] : null,
    H,
    gH,
    set,
    S,
    name,
    ce,
    n,
    fac: S[0] === M.WIN_RIBBON ? FAR.RIBBON : S[0] === M.CURTAIN_FINS ? FAR.FINS : FAR.PUNCHED,
  };
};
const drawBusiness = (S, P, mb, lod, b) => {
  const { r, X, Z } = S,
    { q, m, g, body, core, w, e, gH, H, C = P } = P,
    ap = Math.min(P.set - 0.25, 1.9),
    lob = clamp(w * 0.36, 4.4, 9),
    n = Math.floor((w - lob) / 5.2),
    food = r.pick(['food', 'shop', 'food']),
    segs = [{ k: 'lobby', w: lob, name: P.name, canopy: C.acc }];
  for (let i = 0; i < Math.max(1, n); i++)
    segs.push({ k: 'shop', o: { group: i ? 'shop' : food, kind: i === 0 && r.chance(0.4) ? 'konbini' : undefined } });
  if (!P.yard && w > 15 && !S.up && r.chance(0.5)) segs.push({ k: 'garage', w: 3.8, open: r.chance(0.4) ? 0.8 : 0 });
  if (r.chance(0.5)) segs.reverse();
  if (w < 9) segs.length = 1;
  groundRow(S, g, segs, C, { ap, mat: r.pick([M.TILE_SMALL, M.STONE, M.PLASTER]) });
  const f = S.face(body, 'f'),
    bl = r.pick([74, 43, 74]),
    bx = P.ce > 0 ? 0.35 : f.L - 0.35,
    bw = clamp((H - gH) * 0.14, 0.7, 1.15);
  if (r.chance(0.7)) f.blade(bx, gH + 0.7, bw, bl, C.acc);
  const pan = wordLen(P.name, 1),
    onWallName = !core && r.chance(0.5),
    hh = Math.min(1.5, (f.L - 2) / pan);
  if (onWallName && P.n > 3)
    f.word(P.name, f.L / 2, H - hh * 1.9 - 0.4, hh, { panel: r.pick([C.acc, 0x4a5a78, 0xf4f1ea]), hex: 0xfff4dc });
  f.relief(P.S[2], mixHex(C.hex, r.chance(0.5) ? 0xffffff : 0xb9a88f, 0.45));
  if (core) {
    const c = S.face(core, 'f'),
      lh = clamp(c.L * 0.36, 0.7, 1.25),
      t = P.name.replace('HOTEL ', '').replace(' HOTEL', ''),
      k = Math.min(lh, (core.y1 - gH - 1.6) / (t.length * 1.18));
    if (k > 0.45)
      c.put(c.L / 2, core.y1 - 0.8 - t.length * k * 1.18, k, t.length * k * 1.18, 0.2, (B, l) => {
        if (l < 2) word(B, t, c.L / 2, core.y1 - 0.8, l ? 0.12 : 0.08, k, { vert: true, hex: 0xfff4dc });
      });
  }
  const back = S.face(body, 'b'),
    esc = back.L > 9 && !P.wing,
    sx = r.f(0.8, Math.max(0.9, back.L - 5.6));
  if (esc)
    back.put(sx + 2.1, gH, 4.6, H - gH - 0.3, 1.3, () =>
      fireEscape(mb, sx, 0, gH, P.n - 1, 3.05, { hex: r.pick([0x7f8c98, 0x9fb4c4, 0xb9695a]) }, lod),
    );
  plainSides(S, g, 4);
  for (const s of 'lr') {
    S.face(body, s).put(2.2, gH, 0.5, H - gH - 0.4, 0.2, () => pipeRun(mb, 2.2, gH, H - 0.5, 0, { n: 2 }, lod));
    if (P.wing) S.face(P.wing, s).life(4, { doors: 1 });
  }
  if (P.wing) S.face(P.wing, 'b').life(6);
  const av = [
    ...(core ? [{ x0: core.x0 - 0.4, x1: core.x1 + 0.4, z0: q.z1 - 1, z1: q.z1 }] : []),
    ...(P.top ? [{ ...P.top, z1: P.top.z1 + 1.2 }] : []),
  ];
  if (!P.top && !onWallName && r.chance(0.65))
    av.push(
      roofWord(
        S,
        core ? { ...body, x0: P.ce > 0 ? body.x0 : core.x1, x1: P.ce > 0 ? core.x0 : body.x1 } : body,
        P.name,
        r.pick([0xfff0cc, C.acc, 0xf8f4ea]),
        { x: core ? (P.ce > 0 ? (body.x0 + core.x0) / 2 : (core.x1 + body.x1) / 2) : mid(body) },
      ),
    );
  flat(S, body, { density: 0.55, home: false, avoid: av, house: !P.top, big: w > 24 });
  if (P.top) {
    flat(S, P.top, {
      density: 0.4,
      avoid: [r.chance(0.6) ? roofWord(S, P.top, P.name, 0xfff0cc) : { x0: 0, x1: 0, z0: 0, z1: 0 }],
    });
  }
  if (P.wing) flat(S, P.wing, { density: 0.5 });
  if (P.yard) {
    const a = e > 0 ? { x0: -X + 0.55, x1: q.x0 - 0.7 } : { x0: q.x1 + 0.7, x1: X - 0.55 },
      L = a.x1 - a.x0,
      ln = bands(L).lanes[0] || [L - 3.4, L];
    let zb = -Z + 0.6;
    if (b.d > 27 && L > 7.4) {
      const h = clamp(H * r.f(0.45, 0.8), 11, 32),
        pw = Math.min(L - 1, 7.4),
        px = e > 0 ? a.x0 + 0.5 : a.x1 - 0.5 - pw,
        v = { x0: px, x1: px + pw, z0: zb + 0.6, z1: zb + 7.4 };
      S.solid(outline(v), 0, h, {
        hex: mixHex(C.hex, 0xc3ccd2, 0.5),
        mat: M.METAL_PANEL,
        roof: C.roof,
        edge: { kind: 'plain', h: 0.5 },
      });
      S.claim(v.x0 - 0.2, v.z0 - 0.4, v.x1 + 0.2, v.z1 + 0.3);
      onSide(mb, v, 'f', (k) => {
        if (lod > 1) return;
        rollerDoor(mb, k / 2 - 1.5, k / 2 + 1.5, 0, 0, 2.5, {}, lod);
        mb.use(C.acc, M.PLAIN).box(0.6, h - 3.6, 0, k - 0.6, h - 0.8, 0.1, lod ? 'Z' : 'xXyYZ');
        mb.sign('s', 0, k / 2, h - 2.2, lod ? 0.2 : 0.13, 2.5, 2.5);
      });
      zb += 8;
      S.area(px, zb, px + pw, zb + 5, 'concrete');
    }
    S.area(e > 0 ? -X : q.x1, -Z, e > 0 ? q.x0 : X, Z, 'asphalt');
    S.drive(e > 0 ? a.x1 - (ln[0] + ln[1]) / 2 : a.x0 + (ln[0] + ln[1]) / 2, 4.6);
    S.park({ ...a, z0: zb, z1: Z - (S.up ? Math.max(1.3, S.rd) : 1.3) }, e > 0 ? 'l' : 'r', { cars: CARS, fill: 0.6 });
  }
  S.people({ x0: q.x0 + 1, x1: q.x1 - 1, z0: q.z1 + 1, z1: Z - 0.5 }, 2, [
    'person_salaryman',
    'person_traveler',
    'person_tourist',
    'person_officelady',
  ]);
  S.ground({
    edge: P.set > 2.2 && !S.up ? 'bed' : 'none',
    border: b.w > 24 ? 'metal' : 'none',
    kind: r.pick(['paving', 'stone', 'plaza']),
  });
};
const business = make(
  {
    id: 'ho_business',
    zh: '商务酒店',
    zones: { COMMERCIAL: 0.55, CBD: 0.25, WATERFRONT: 0.3, RESORT: 0.35 },
    w: [11, 46],
    d: [14, 42],
    floors: [5, 17],
    floorH: 3.1,
  },
  planBusiness,
  drawBusiness,
);
const businessLot = make(
  {
    id: 'hu_business',
    zh: '站前商务酒店',
    use: 'hotel',
    zones: {
      CBD: 1,
      COMMERCIAL: 1.2,
      VERTICAL: 1,
      MIXED: 1,
      CIVIC: 0.8,
      WATERFRONT: 0.6,
      RES_MID: 1,
      RESORT: 0.2,
      HERITAGE: 0.1,
    },
    w: [20, 70],
    d: [20, 60],
    floors: [5, 20],
    floorH: 3.1,
  },
  planBusiness,
  drawBusiness,
);

// ------------------------------------------------------------------------------------------------ capsule hotel
const capsule = make(
  {
    id: 'ho_capsule',
    zh: '胶囊旅馆',
    zones: { COMMERCIAL: 0.3, CBD: 0.06, RESORT: 0.2, WATERFRONT: 0.08 },
    w: [9, 30],
    d: [12, 36],
    floors: [4, 11],
    floorH: 2.8,
  },
  (b, r) => {
    const C = tone(b, r),
      { X, Z, up } = geo(b),
      gap = r.f(0.75, 1.3),
      kd = r.pick(['pods', 'pods', 'port', 'cells']),
      pr = kd === 'port' ? 0 : 1.05,
      q = { x0: -X + gap, x1: X - gap, z0: -Z + r.f(1.7, 2.4), z1: Z - (up ? 3.4 : r.f(1.3, 2.4)) - pr * 0.6 },
      fh = 2.8,
      gH = r.f(3.7, 4.4),
      n = Math.max(3, b.floors),
      H = gH + (n - 1) * fh;
    if (kd !== 'port') C.hex = vary(r, r.pick([0xf4f4f0, 0xe3e8ec, 0xf4ecdc, 0xdfe6ea]), 0.02);
    const rear = q.z1 - q.z0 > 22 ? { ...q, z1: q.z1 - 16, x0: q.x0 + 1.4, x1: q.x1 - 1.4 } : null,
      m = rear ? { ...q, z0: q.z1 - 16 } : q,
      e = r.chance(0.5) ? 1 : -1,
      cw = 2.7,
      g = vol(m, 0, gH, {
        hex: r.pick([0x55657e, C.acc, 0xf4f4f0, 0x6f7f92]),
        roof: C.roof,
        mats: { f: -1, l: M.PLASTER, r: M.PLASTER, b: M.PLASTER },
      }),
      body = vol(m, gH, H, {
        hex: C.hex,
        roof: C.roof,
        on: true,
        mats: { f: M.PLASTER, l: M.WIN_SMALL, r: M.WIN_SMALL, b: M.WIN_SMALL },
        floorH: fh,
        bay: 2.6,
      });
    const vols = [
      g,
      body,
      {
        x0: e > 0 ? m.x1 - cw - 0.3 : m.x0 + 0.3,
        x1: e > 0 ? m.x1 - 0.3 : m.x0 + 0.3 + cw,
        z0: m.z1,
        z1: m.z1 + 0.5,
        y0: gH,
        y1: H + 2.6,
        hex: r.pick([C.acc, 0x55657e, C.acc2]),
        roof: C.roof,
        mats: M.METAL_PANEL,
      },
    ];
    if (rear)
      vols.push(
        vol(rear, 0, gH + Math.ceil((n - 1) * 0.6) * fh - 0.3, {
          hex: C.hex,
          roof: C.roof,
          mats: { l: M.WIN_SMALL, r: M.WIN_SMALL, b: M.WIN_SMALL },
          floorH: fh,
        }),
      );
    return {
      ...C,
      kd,
      q,
      m,
      e,
      cw,
      vols,
      g,
      body,
      core: vols[2],
      rear: vols[3],
      H,
      gH,
      n,
      fh,
      pr,
      name: r.pick(['NEMU', 'POD INN', 'CELL STAY', 'YUME', 'CAPSULE', 'KAPUSERU', 'HOSHI POD']),
      fac: FAR.PUNCHED,
    };
  },
  (S, P, mb, lod, b) => {
    const { r } = S,
      { m, g, body, core, e, gH, H, fh, kd } = P,
      W = m.x1 - m.x0,
      ap = Math.min(1.6, S.Z - m.z1 - 0.3),
      segs = [
        { k: 'lobby', w: Math.min(6, W * 0.5), name: P.name, canopy: P.acc, ink: 0xfff0cc },
        { k: 'shop', o: { kind: r.pick(['konbini', 'cafe', 'glass']), group: 'shop' } },
      ];
    if (W < 9) segs.length = 1;
    if (e < 0) segs.reverse();
    groundRow(S, g, segs, P, { ap });
    const f = S.face(body, 'f'),
      a = e > 0 ? 0.25 : P.cw + 0.6,
      L = f.L - P.cw - 0.85,
      bw = kd === 'cells' ? 2.9 : 2.45,
      nx = Math.max(1, Math.floor(L / bw)),
      w = L / nx,
      rows = P.n - 1,
      ramp = [P.acc, mixHex(P.acc, P.acc2, 0.5), P.acc2, 0xf8f4ea],
      glow = [0x6f9cc8, 0x86b4d8, 0xf6dfa8],
      sk = r.i(0, 6);
    f.run(() => {
      if (lod) {
        if (kd !== 'port') {
          const d = 0.8;
          mb.use(P.hex, M.PLASTER).box(a, gH + 0.15, 0, a + L, H - 0.15, d, 'xXY');
          mb.facade(a, d, a + L, d, gH + 0.15, H - 0.15, M.WIN_PUNCHED, w, fh, P.hex);
        } else mb.facade(a, 0.1 * lod, a + L, 0.1 * lod, gH, H, M.WIN_PUNCHED, w, fh, P.hex);
        return;
      }
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < rows; j++) {
          const x = a + (i + 0.5) * w,
            y = gH + j * fh,
            h = hashOf(i, j, b.seed),
            c = kd === 'port' ? ramp[(j + (h > 0.8 ? 1 : 0)) % 4] : h > 0.86 ? P.acc : h > 0.74 ? P.acc2 : P.hex;
          const G = glow[Math.floor(h * 97) % 3];
          if (kd === 'port') {
            mb.use(c, M.PLAIN);
            disc(mb, x, y + fh / 2, 0.035, 0.98, 14);
            mb.use(0xf8f6f0, M.PLAIN);
            disc(mb, x, y + fh / 2, 0.065, 0.82, 14);
            mb.use(G, G === 0xf6dfa8 ? M.EMISSIVE : M.GLASS, 60);
            disc(mb, x, y + fh / 2, 0.095, 0.68, 14);
            continue;
          }
          if (h < 0.07) {
            acUnit(mb, x, y + 0.5, 0, {}, 0);
            pane(mb, x, y, fh);
            continue;
          }
          const d = [0.62, 0.84, 1.05][(i * 2 + j + sk) % 3],
            hw = w / 2 - 0.13,
            y0 = y + 0.14,
            y1 = y + fh - 0.14;
          if (kd === 'pods') {
            mb.use(c, M.METAL_PANEL).box(x - hw, y0, 0, x + hw, y1, d, 'xXyYZ');
            mb.use(mixHex(c, 0x7f93a8, 0.35), M.PLAIN);
            disc(mb, x, (y0 + y1) / 2, d + 0.03, 0.83, 14);
            mb.use(G, G === 0xf6dfa8 ? M.EMISSIVE : M.GLASS, 60);
            disc(mb, x, (y0 + y1) / 2, d + 0.06, 0.7, 14);
          } else
            for (const t of [0, 1]) {
              const u = lerp(y0, y1, t / 2) + t * 0.05,
                v = u + (y1 - y0) / 2 - 0.05,
                k = 0.24,
                D = d - t * 0.18,
                Q = [
                  [x - hw + k, u],
                  [x + hw - k, u],
                  [x + hw, u + k],
                  [x + hw, v - k],
                  [x + hw - k, v],
                  [x - hw + k, v],
                  [x - hw, v - k],
                  [x - hw, u + k],
                ];
              mb.use(c, M.METAL_PANEL);
              for (let p = 0; p < 8; p++) {
                const A = Q[p],
                  B = Q[(p + 1) % 8];
                mb.quad([...B, D], [...A, D], [...A, 0], [...B, 0]);
              }
              const I = Q.map(([X, Y]) => [lerp(x, X, 0.86), lerp((u + v) / 2, Y, 0.78)]);
              for (let p = 0; p < 8; p++) {
                const n = (p + 1) % 8;
                mb.quad([...Q[p], D], [...Q[n], D], [...I[n], D], [...I[p], D]);
              }
              mb.use(G, G === 0xf6dfa8 ? M.EMISSIVE : M.GLASS, 70);
              for (let p = 1; p < 7; p++) mb.tri([...I[0], D - 0.06], [...I[p], D - 0.06], [...I[p + 1], D - 0.06]);
            }
        }
    });
    const c = S.face(core, 'f'),
      k = Math.min(1.35, (core.y1 - gH - 1.4) / (P.name.length * 1.18));
    f.run(() => {
      if (lod < 2)
        at(mb, c.v.x0 - m.x0 + c.L / 2, 0, 0.5, 0, () =>
          word(mb, P.name.replace(' ', ''), 0, core.y1 - 0.6, lod ? 0.12 : 0.07, k, {
            vert: true,
            hex: 0xfff4dc,
            mat: M.NEON,
          }),
        );
    });
    plainSides(S, body, 5);
    S.face(body, 'b').life(3);
    if (P.rear) plainSides(S, P.rear, 4);
    flat(S, body, { density: 0.8, avoid: [{ x0: core.x0 - 0.3, x1: core.x1 + 0.3, z0: m.z1 - 0.9, z1: m.z1 }] });
    if (P.rear) flat(S, P.rear);
    S.put(e > 0 ? m.x0 + 1 : m.x1 - 1, S.Z - 0.8, 1.2, 1, (x, z) => prop(mb, 'bicycle_parked', x, 0, z, HALF));
    S.ground({ edge: 'none', border: 'none', kind: r.pick(['paving', 'concrete', 'stone']) });
  },
);
const hashOf = (i, j, s) => {
  const v = Math.sin(i * 12.9898 + j * 78.233 + (s % 997) * 0.731) * 43758.5453;
  return v - Math.floor(v);
};
const pane = (mb, x, y, fh) => windowGeo(mb, x, y + 1.35, 0, 1.2, fh - 1.7, { sill: false }, 0);

// ------------------------------------------------------------------------------------------------ grand hotel
const planGrand = (b, r) => {
  const C = tone(b, r),
    { X, Z, up, rd } = geo(b),
    n = b.floors,
    sea = C.sea,
    F = clamp(b.d * r.f(0.26, 0.33), Math.max(10.2, up ? rd + 5.4 : 0), 25),
    q = { x0: -X + r.f(1.6, 3.2), x1: X - r.f(1.6, 3.2), z0: -Z + r.f(1.8, 3), z1: Z - F },
    W = q.x1 - q.x0,
    D = q.z1 - q.z0,
    k = n > 12 ? 3 : 2,
    gH = 5.2,
    pH = gH + (k - 1) * 4.4,
    fh = 3.4,
    H = pH + Math.max(1, n - k) * fh,
    style = r.pick(['classic', 'modern', 'modern', 'warm']);
  let kd = r.weighted(['slab', 'cross', 'twin', 'corner', 'palace'], [2, 2, W > 46 ? 2 : 0, 1.6, n <= 16 ? 2 : 0]);
  if (style === 'classic')
    C.hex = vary(r, r.pick(sea ? [0xf8f0e0, 0xf9d8c8, 0xf4f1ea] : [0xf2e8d6, 0xe9dcc4, 0xe6cdb4, 0xf4efe4]), 0.02);
  const mat =
      style === 'classic'
        ? r.pick([M.WIN_HOTEL, M.WIN_PUNCHED, M.WIN_ARCH])
        : style === 'warm'
          ? r.pick([M.CURTAIN_WARM, M.WIN_BAND_BRICK, M.WIN_DOUBLE])
          : r.pick([M.CURTAIN_GRID, M.CURTAIN_BLUE, M.WIN_RIBBON, M.CURTAIN_FINS]),
    base = style === 'classic' ? mixHex(C.hex, 0xc9b79c, 0.35) : r.pick([0xe6dfd2, 0xd3d6d4, C.hex]),
    copper = r.pick([0x7fb8a4, 0x6fa8a0, 0x8fbfae, 0x5f7f98]),
    edge = { kind: style === 'classic' ? 'cornice' : r.pick(['coping', 'crown', 'plain']), h: 1.3 },
    O = { hex: C.hex, roof: C.roof, mats: mat, bay: 3.4, floorH: fh, edge, on: true };
  const g = vol(q, 0, gH, { hex: base, roof: C.roof, mats: { f: M.STONE, l: M.STONE, r: M.STONE, b: M.PLASTER } }),
    p = vol(q, gH, pH, {
      hex: C.hex,
      roof: C.roof,
      on: true,
      mats: style === 'classic' ? M.WIN_ARCH : r.pick([M.WIN_RIBBON, M.CURTAIN_GRID, M.STORE_GLASS]),
      bay: 4,
      floorH: 4.4,
      edge: { kind: style === 'classic' ? 'cornice' : 'coping', h: 1 },
    }),
    vols = [g, p],
    t = [],
    c = mid(q),
    td = Math.min(D - 4.5, r.f(15, 20)),
    zb = q.z0 + 0.9,
    add = (x0, x1, z0, z1, y1, o = {}) => {
      const v = { x0, x1, z0, z1, y0: pH, y1, ...O, ...o };
      t.push(v);
      vols.push(v);
      return v;
    };
  if (kd === 'slab') {
    const w = Math.min(W * r.f(0.62, 0.86), 62),
      s = (r.f(-1, 1) * (W - w - 2)) / 2;
    add(c + s - w / 2, c + s + w / 2, zb, zb + td, H);
  } else if (kd === 'cross') {
    const w = clamp(W * 0.3, 11, 24),
      a = Math.min((W - w) / 2 - 1.2, 26),
      h = pH + Math.max(1, Math.round((n - k) * r.f(0.6, 0.85))) * fh;
    add(c - w / 2, c + w / 2, zb, zb + td, H);
    add(c - w / 2 - a, c - w / 2, zb + 1.1, zb + td - 2.2, h);
    add(c + w / 2, c + w / 2 + a, zb + 1.1, zb + td - 2.2, h);
  } else if (kd === 'twin') {
    const w = clamp(W * 0.34, 13, 26),
      h = pH + Math.max(1, Math.round((n - k) * r.f(0.7, 0.92))) * fh;
    add(q.x0 + 1.2, q.x0 + 1.2 + w, zb, zb + td, H);
    add(q.x1 - 1.2 - w, q.x1 - 1.2, zb, zb + td, h);
    add(q.x0 + 1.2 + w, q.x1 - 1.2 - w, zb + td * 0.25, zb + td * 0.7, pH + Math.round((n - k) * 0.45) * fh, {
      mats: M.CURTAIN_GRID,
    });
  } else if (kd === 'corner') {
    const w = clamp(W * 0.46, 15, 30),
      e = r.chance(0.5) ? 1 : -1,
      x = e > 0 ? q.x1 - 1.1 - w : q.x0 + 1.1,
      a = W - w - 2.4;
    add(x, x + w, zb, Math.min(q.z1 - 1.2, zb + td * 1.15), H);
    const h = pH + Math.max(1, Math.round((n - k) * 0.55)) * fh;
    if (e > 0) add(x - a, x, zb + 0.8, zb + td * 0.8, h);
    else add(x + w, x + w + a, zb + 0.8, zb + td * 0.8, h);
  } else {
    const h = pH + Math.max(1, Math.min(n - k, 9)) * fh,
      w = clamp(W * 0.24, 9, 17),
      R = { k: 'mansard', rise: 4.6, inset: 2.1, hex: copper, dormers: 'f', cornice: true };
    add(c - w / 2, c + w / 2, zb, zb + td + 1.6, h + fh, { top: { ...R, rise: 6 } });
    for (const s of [-1, 1])
      add(...(s < 0 ? [q.x0 + 1.2, c - w / 2] : [c + w / 2, q.x1 - 1.2]), zb + 0.7, zb + td, h, { top: R });
  }
  const main = t[0],
    cap =
      kd !== 'palace' && r.chance(0.75)
        ? r.pick(style === 'classic' ? ['hip', 'hip', 'drum'] : ['box', 'box', 'drum'])
        : null;
  if (cap === 'box')
    vols.push({
      x0: main.x0 + 1.8,
      x1: main.x1 - 1.8,
      z0: main.z0 + 1.8,
      z1: main.z1 - 2.6,
      y0: main.y1,
      y1: main.y1 + 4.6,
      on: true,
      hex: mixHex(C.hex, 0xffffff, 0.3),
      roof: C.roof,
      mats: { f: M.CURTAIN_GRID, l: M.LOUVER, r: M.LOUVER, b: M.LOUVER },
      floorH: 4.6,
      edge: { kind: 'coping', h: 0.6 },
    });
  else if (cap === 'hip')
    vols.push({
      x0: main.x0 + 1.2,
      x1: main.x1 - 1.2,
      z0: main.z0 + 1.2,
      z1: main.z1 - 1.2,
      y0: main.y1,
      y1: main.y1 + 3.2,
      on: true,
      hex: C.hex,
      mats: M.WIN_ARCH,
      bay: 3,
      floorH: 3.2,
      top: { k: 'hip', rise: clamp((main.z1 - main.z0) * 0.34, 3, 6.5), hex: copper, over: 0.7 },
    });
  return {
    ...C,
    q,
    F,
    W,
    vols,
    g,
    p,
    t,
    kd,
    cap,
    main,
    capV: cap && cap !== 'drum' ? vols[vols.length - 1] : null,
    style,
    copper,
    H,
    gH,
    pH,
    name: r.pick(sea ? NAMES.sea : NAMES.grand),
    fac: [M.CURTAIN_GRID, M.CURTAIN_BLUE, M.CURTAIN_FINS].includes(mat)
      ? FAR.CURTAIN
      : mat === M.WIN_RIBBON
        ? FAR.RIBBON
        : FAR.PUNCHED,
    base,
  };
};
const drawGrand = (S, P, mb, lod, b) => {
  const { r, X, Z } = S,
    { q, W, g, p, t, main, style, gH, pH } = P,
    f = S.face(g, 'f'),
    cx = 0,
    lx = cx - g.x0,
    loopW = clamp(b.w * r.f(0.4, 0.55), 11.5, 36),
    pw = clamp(W * 0.24, 7.5, 15),
    pd = Math.min(7.4, P.F - 2.6),
    z1 = q.z1,
    cl = style === 'classic',
    paveKind = r.pick(['setts', 'asphalt', 'brick', 'setts']);
  f.entry(lx, 3.4, 2.7, { hex: cl ? 0xb08a50 : 0x7f8c98, mat: P.acc });
  const gl = { hex: cl ? 0xb08a50 : 0x8b99a8, glass: 0xf6ead0, ny: 2 },
    m = Math.max(1, Math.round((f.L / 2 - 3.2) / 5));
  for (const s of [-1, 1])
    for (let i = 0; i < m; i++) {
      const u = lerp(2.4, f.L / 2 - 0.5, i / m) + 0.35,
        v = lerp(2.4, f.L / 2 - 0.5, (i + 1) / m) - 0.35;
      f.glass(...(s < 0 ? [lx - v, lx - u] : [lx + u, lx + v]), 0.5, 3.7, gl);
    }
  // porte-cochere: canopy over the lane in front of the door
  const y = 4.5,
    th = cl ? 0.75 : 0.5,
    zc = z1 + pd;
  S.claim(cx - 2.2, z1, cx + 2.2, z1 + 2);
  canopy(S, cx - pw / 2, z1, cx + pw / 2, zc, y, {
    th,
    hex: cl ? mixHex(P.hex, 0xffffff, 0.3) : r.pick([0xe9ecee, P.acc, 0xf4f1ea]),
    fascia: undefined,
    n: Math.max(2, Math.round(pw / 5) + 1),
    posts: cl ? 'round' : 'square',
    col: cl ? 0xf4efe4 : 0xc3ccd2,
  });
  f.claim(lx - pw / 2, lx + pw / 2, y - 0.05, y + th + 0.05);
  S.face(p, 'f').claim(lx - pw / 2, lx + pw / 2, gH, gH + 0.4);
  if (lod < 2) {
    const h = Math.min(0.62, (pw - 1.2) / wordLen(P.name, 1));
    if (!lod || h > 0.5) word(mb, P.name, cx, y + th + 0.12, zc - 0.25, h, { hex: 0xfff0cc, back: true });
    if (!lod) {
      mb.use(P.acc, M.PLAIN).box(cx - 1.3, 0.03, z1 + 0.4, cx + 1.3, 0.03, z1 + 2, 'Y');
      for (const s of [-1, 1]) planterPot(mb, cx + s * 2.5, 0, z1 + 0.75, 0.38, r, lod);
    }
  }
  const lane = z1 + 2.2,
    isl = driveLoop(S, cx, lane, loopW, {
      kind: paveKind,
      hex: paveKind === 'brick' ? 0xd8b09a : undefined,
      lane: 4.2,
    }),
    id = isl.z1 - isl.z0,
    iw = isl.x1 - isl.x0;
  if (lod < 2) {
    prop(mb, 'taxi', cx + 1.6, 0, z1 + 3.5, -HALF, 1, 3);
    if (iw > 16) {
      prop(mb, r.pick(['car_sedan', 'car_open', 'taxi_sedan']), cx + 7.6, 0, z1 + 3.5, -HALF, 1, 7);
      if (b.w > 64) prop(mb, 'bus_coach', cx - iw * 0.32 - 3, 0, z1 + 5.2, -HALF, 1, 5);
    }
  }
  if (iw > 3 && id > 1.6) {
    S.area(isl.x0 - 0.25, isl.z0 - 0.3, isl.x1 + 0.25, Z, 'grass');
    const R = Math.min(id / 2 - 0.3, 3.2, iw / 4),
      zi = (isl.z0 + isl.z1) / 2;
    if (R > 1.4) fountain(S, cx, zi, R);
    if (iw > 14)
      for (const s of [-1, 1]) {
        flags(S, cx + s * (iw / 2 - 2.6), isl.z0 + 0.7, 3, P);
      }
    S.grove(isl, Math.round((iw * id) / 28), {
      kind: P.sea ? 'palm' : r.pick(['column', 'round', 'pine']),
      h: [2.6, 4.5],
    });
    S.some(isl, 4, 2.4, 1.1, (x, z) => prop(mb, 'flowerbed', x, 0, z), r);
  }
  for (const s of [-1, 1]) {
    const a = s < 0 ? { x0: -X, x1: cx - loopW / 2 - 2.4 } : { x0: cx + loopW / 2 + 2.4, x1: X },
      k = { x0: a.x0 + 0.6, x1: a.x1 - 0.6, z0: z1 + 1.8, z1: Z - 1.3 };
    if (k.x1 - k.x0 < 2) continue;
    S.area(a.x0, z1 + 1.6, a.x1, Z, 'grass');
    S.grove(k, Math.round(((k.x1 - k.x0) * (k.z1 - k.z0)) / 40), { kind: P.sea ? 'palm' : 'round', h: [3.4, 6] });
    S.some(k, 3, 1.9, 1.3, (x, z) => prop(mb, 'bush_a', x, 0, z), r);
  }
  // walls
  const pf = S.face(p, 'f');
  pf.relief(cl ? 'piers' : r.pick(['bands', 'fins', 'none']), P.trim, { d: 0.3 });
  for (const s of 'lr') {
    const k = S.face(g, s);
    k.row(Math.max(1, Math.round(k.L / 6)), 1.2, 1.8, 2.2, { kind: 'fixed' });
    k.life(3, { doors: 1 });
  }
  const bk = S.face(g, 'b');
  bk.put(bk.L * 0.25, 0, 5, 3.2, 0.25, (B, l) => rollerDoor(B, bk.L * 0.25 - 2.2, bk.L * 0.25 + 2.2, 0, 0, 2.9, {}, l));
  bk.life(8, { doors: 2 });
  const rel = cl ? r.pick(['piers', 'bands', 'grid']) : r.pick(['none', 'fins', 'bands', 'piers']);
  for (const v of t) S.face(v, 'f').relief(rel, P.trim, { d: 0.32 });
  if (P.cap === 'drum') {
    const R = Math.min(main.x1 - main.x0, main.z1 - main.z0) * 0.36,
      x = mid(main),
      z = (main.z0 + main.z1) / 2,
      n = lod > 1 ? 8 : lod ? 12 : 24;
    mb.use(P.trim, M.PLASTER).prism(oval(x, z, R, R, n), main.y1, main.y1 + 4.4, {
      top: false,
      sideMat: M.STORE_GLASS,
      bay: 3,
      floorH: 4.4,
    });
    mb.use(0xf4f1ea, M.PLASTER).cyl(x, main.y1 + 4.4, z, R + 1, 0.6, n, { capBottom: lod < 2, cap: !cl });
    if (cl) mb.use(P.copper, M.ROOF_METAL).cyl(x, main.y1 + 5, z, R + 1, R * 0.55, n, { r1: 0.1, cap: false });
    if (!lod) roofRod(mb, x, main.y1 + 5 + (cl ? R * 0.53 : 0), z);
  }
  const big = P.capV && !P.capV.top ? P.capV : P.cap || P.kd === 'palace' ? null : main,
    av = big ? roofWord(S, big, P.name, 0xfff0cc, { max: 3.4, k: 0.7 }) : null;
  for (const v of t) {
    if (v.top || (v === main && P.cap)) continue;
    flat(S, v, {
      big: true,
      density: 0.5,
      house: true,
      avoid: av && v === big ? [av] : [],
      helipad: v === main && b.floors > 24 && !av,
    });
  }
  if (P.capV && !P.capV.top) flat(S, P.capV, { big: true, density: 0.6, avoid: av ? [av] : [] });
  const tz = Math.max(...t.map((v) => v.z1)),
    deckZ = { x0: p.x0 + 0.5, x1: p.x1 - 0.5, z0: tz + 0.6, z1: p.z1 - 0.8 };
  roofTerrace(S, deckZ, pH, P);
  S.ground({ edge: 'hedge', border: r.pick(['hedge', 'plaster', 'bars']), kind: r.pick(['paving', 'plaza', 'stone']) });
};
const roofRod = (mb, x, y, z) => {
  mb.use(0xe8c060, M.PLAIN).cyl(x, y, z, 0.05, 3.2, 5, { r1: 0.02 });
};
/** Sun deck on a podium: pool, wooden floor, beds, planters. y = roof. */
function roofTerrace(S, a, y, C) {
  const { mb, lod, r } = S,
    W = a.x1 - a.x0,
    D = a.z1 - a.z0,
    k = [r.next(), r.next(), r.next(), r.next()];
  if (W < 8 || D < 3 || lod > 1) return;
  const pw = Math.min(W * lerp(0.25, 0.45, k[0]), 18),
    pd = Math.min(D - 1.6, 6),
    px = lerp(a.x0 + 1, a.x1 - 1 - pw, k[1]),
    pz = a.z0 + (D - pd) / 2;
  mb.use(0xe6dfd0, M.STONE).box(px, y, pz, px + pw, y + 0.45, pz + pd, 'xXzZ');
  strip(
    mb,
    [
      [px + 0.2, pz + pd - 0.2],
      [px + pw - 0.2, pz + pd - 0.2],
      [px + pw - 0.2, pz + 0.2],
      [px + 0.2, pz + 0.2],
    ],
    0.4,
    y + 0.45,
    y + 0.5,
    { closed: true },
  );
  mb.use(0x74d3ea, M.WATER_STILL).box(px + 0.4, y + 0.4, pz + 0.4, px + pw - 0.4, y + 0.4, pz + pd - 0.4, 'Y');
  if (lod) return;
  for (const [u, v, e] of [
    [a.x0, px - 0.8, -1],
    [px + pw + 0.8, a.x1, 1],
  ]) {
    const n = Math.min(3, Math.floor((v - u) / 3.4));
    if (n < 1) continue;
    const p = e < 0 ? v - n * 3.4 : u,
      q = p + n * 3.4 - 0.2,
      zc = a.z0 + D * 0.45;
    mb.use(0xd9b792, M.WOOD).box(p, y, a.z0, q, y + 0.06, a.z1, 'xXzZY');
    for (let i = 0; i < n; i++) {
      const x = p + 1.6 + i * 3.4;
      umbrella(mb, x, y + 0.06, zc, 1.25, i % 2 ? 0xf8f4ea : C.acc, 0);
      mb.use(0xf4f1ea, M.PLAIN);
      for (const s of [-1, 1]) mb.cbox(x + s * 0.85, y + 0.06, zc, 0.6, 0.35, Math.min(1.7, D - 1.2), 'xXzZY');
    }
    const [c, d] = e < 0 ? [u, p - 0.6] : [q + 0.6, v],
      m = Math.floor((d - c) / 3);
    for (let i = 0; i < m; i++) {
      const x0 = c + ((d - c) * i) / m + 0.3,
        x1 = c + ((d - c) * (i + 1)) / m - 0.3,
        z0 = i % 2 ? a.z0 : a.z0 + D * 0.5,
        z1 = i % 2 ? a.z0 + D * 0.42 : a.z1;
      mb.use(0xe3ddd0, M.STONE).box(x0, y, z0, x1, y + 0.5, z1, 'xXzZY');
      mb.use(i % 3 ? 0x7fbf63 : 0x5ba35a, M.LEAVES).box(
        x0 + 0.12,
        y + 0.5,
        z0 + 0.12,
        x1 - 0.12,
        y + 0.95 + (i % 2) * 0.35,
        z1 - 0.12,
        'xXzZY',
      );
      if (i % 3 === 1)
        yardTree(mb, (x0 + x1) / 2, y + 0.5, (z0 + z1) / 2, 3, { kind: C.sea ? 'round' : 'column' }, r, 0);
    }
  }
}
const grand = make(
  {
    id: 'ho_grand',
    zh: '大饭店',
    zones: { CBD: 0.3, COMMERCIAL: 0.5, WATERFRONT: 0.35, RESORT: 0.55 },
    w: [36, 100],
    d: [34, 80],
    floors: [9, 40],
    floorH: 3.5,
    int: [0.35, 1],
  },
  planGrand,
  drawGrand,
);
const grandLot = make(
  {
    id: 'hu_grand',
    zh: '迎宾大酒店',
    use: 'hotel',
    zones: { CBD: 1.2, COMMERCIAL: 0.8, VERTICAL: 0.8, WATERFRONT: 1, CIVIC: 1, MIXED: 0.3, RESORT: 0.7 },
    w: [27, 70],
    d: [30, 60],
    floors: [8, 32],
    floorH: 3.5,
  },
  planGrand,
  drawGrand,
);

// ------------------------------------------------------------------------------------------------ curved resort hotel
/** Arc of a slab: at(u, rad) for u in -1..1, front(off) / back(off) = paths off metres outside the wall, left to right / right to left seen from the street. s = 1: bulges to the street, -1: embraces the garden. */
const arcOf = (cx, zc, Ro, t, a, s) => {
  const Ri = Ro - t,
    at = (u, R) => {
      const w = u * a;
      return [cx + Math.sin(w) * R, zc + s * Math.cos(w) * R];
    },
    path = (R, n, d, u0 = -1, u1 = 1) =>
      Array.from({ length: n + 1 }, (_, i) => at(d > 0 ? lerp(u0, u1, i / n) : lerp(u1, u0, i / n), R));
  return {
    at,
    F: s > 0 ? Ro : Ri,
    front: (off, n, u0, u1) => path(s > 0 ? Ro + off : Ri - off, n, 1, u0, u1),
    back: (off, n, u0, u1) => path(s > 0 ? Ri - off : Ro + off, n, -1, u0, u1),
    s,
    a,
    Ro,
    Ri,
  };
};
const curve = make(
  {
    id: 'ho_curve',
    zh: '弧形海滨度假酒店',
    zones: { RESORT: 1, WATERFRONT: 0.4, CBD: 0.04 },
    w: [44, 100],
    d: [36, 80],
    floors: [6, 15],
    floorH: 3.3,
    int: [0.2, 1],
    slope: false,
  },
  (b, r) => {
    const C = tone(b, r),
      { X, Z, up, rd } = geo(b),
      s = r.pick([1, -1, -1]),
      D = 1.75,
      m = 3,
      W = 2 * (X - 2.2),
      avail = b.d - m - Math.max(15, b.d * 0.34, up ? rd + 9 : 0);
    let a = r.f(0.5, 0.95),
      t = clamp(avail * 0.6, 8.5, 13),
      Ro,
      dep;
    for (let i = 0; i < 30; i++) {
      Ro = W / 2 / Math.sin(a) - (s > 0 ? D : 0.3);
      dep = Ro - (Ro - t) * Math.cos(a);
      if (dep <= avail) break;
      a *= 0.92;
    }
    const zb = -Z + m,
      zc = s > 0 ? zb - (Ro - t) * Math.cos(a) : zb + Ro,
      A = arcOf(0, zc, Ro, t, a, s),
      fh = 3.3,
      gH = 5.2,
      n = Math.max(4, b.floors),
      H = gH + (n - 1) * fh,
      e = r.chance(0.5) ? 1 : -1,
      zf = s > 0 ? zc + Ro : zc - (Ro - t),
      px = e * W * r.f(0.16, 0.24),
      pz = A.at(Math.asin(clamp(px / A.F, -0.95, 0.95)) / a, A.F)[1],
      pw = clamp(W * 0.24, 11, 20);
    const lob = {
        x0: px - pw / 2,
        x1: px + pw / 2,
        z0: pz - 3.5,
        z1: Math.min(pz + 5.5, Z - 9.5 - (up ? 2 : 0)),
        y0: 0,
        y1: 4.3,
        hex: mixHex(C.hex, 0xffffff, 0.4),
        roof: C.roof,
        mats: M.PLASTER,
        edge: { kind: 'curb', h: 0.3 },
      },
      cw = W / 3,
      ez = (A.at(1, A.Ri)[1] + A.at(1, A.Ro)[1]) / 2,
      mz = zc + s * (Ro - t / 2);
    return {
      ...C,
      A,
      D,
      H,
      gH,
      fh,
      n,
      e,
      W,
      t,
      zf,
      vols: [lob],
      lob,
      rail: r.pick(['glass', 'wall', 'glass', 'bars']),
      wave: r.pick(['none', 'phase', 'phase', 'stagger']),
      wa: r.f(0.35, 0.6),
      wn: r.i(2, 5),
      cap: r.pick(['pent', 'pent', 'sail', 'step']),
      straw: r.chance(0.4),
      name: r.pick(NAMES.sea),
      fac: FAR.BALCONY,
      boxes: [
        [0, mz - s * 0.5, cw * 1.15, t * 0.95 + dep * 0.05, 0, H],
        [-cw * 0.98, lerp(mz, ez, 0.62), cw * 0.95, t + dep * 0.12, 0, H],
        [cw * 0.98, lerp(mz, ez, 0.62), cw * 0.95, t + dep * 0.12, 0, H],
      ],
    };
  },
  (S, P, mb, lod, b) => {
    const { r, X, Z } = S,
      { A, D, H, gH, fh, n, e, W, t, lob } = P,
      N = lod > 1 ? 7 : 16,
      slab = mixHex(P.hex, 0xffffff, 0.5),
      y0 = lod > 1 ? -b.drop : 0,
      bay = 3.9,
      Ht = lod > 1 ? H : H - 0.4;
    for (let i = 0; i < 9; i++) {
      const p = A.at(lerp(-1, 1, i / 8), A.Ro - t / 2);
      S.claim(p[0] - W / 15, p[1] - t * 0.62 - (P.A.s < 0 ? 0 : D), p[0] + W / 15, p[1] + t * 0.62 + D);
    }
    const ends = (y, Y, off = 0) => {
      for (const u of [-1, 1]) {
        const f = A.at(u, A.F + A.s * off),
          k = A.at(u, A.s > 0 ? A.Ri : A.Ro),
          [p, q] = u < 0 ? [k, f] : [f, k];
        mb.use(u * e > 0 ? P.acc : P.hex, M.PLASTER);
        onWall(mb, ...p, ...q, (L) => mb.box(0, y, 0, L, Y, 0, 'Z'));
      }
    };
    wallPath(mb, A.back(0, N), y0, gH, M.WIN_SMALL, bay, gH, P.hex);
    wallPath(mb, A.back(0, N), gH, Ht, P.n > 8 ? M.GALLERY : M.WIN_PUNCHED, bay, fh, P.hex);
    wallPath(mb, A.front(0, N), y0, gH, M.STORE_GLASS, 4, gH, 0xeef4f4);
    if (lod) {
      wallPath(mb, A.front(D, N), gH, Ht, P.rail === 'glass' ? M.BALCONY_GLASS : M.BALCONY_RAIL, bay, fh, P.hex);
      ends(y0, Ht);
      if (lod < 2) {
        mb.use(slab, M.CONCRETE);
        const u = A.front(0, N),
          v = A.front(D, N);
        for (let i = 1; i <= N; i++)
          mb.quad(
            [u[i - 1][0], gH, u[i - 1][1]],
            [u[i][0], gH, u[i][1]],
            [v[i][0], gH, v[i][1]],
            [v[i - 1][0], gH, v[i - 1][1]],
          );
      }
      onEnds(mb, A, D, gH, Ht, P.hex);
    } else {
      wallPath(mb, A.front(0, N), gH, Ht, M.WIN_DOUBLE, bay, fh, mixHex(P.hex, 0xffffff, 0.25));
      ends(0, Ht);
      const K = 32,
        inn = A.front(0, K);
      for (let f = 0; f < n - 1; f++) {
        const y = gH + f * fh,
          out = inn.map((_, i) => {
            const u = lerp(-1, 1, i / K),
              w =
                P.wave === 'phase'
                  ? Math.sin(u * Math.PI * P.wn * 0.5 + f * P.wa) * 0.5
                  : P.wave === 'stagger'
                    ? (Math.floor(i / 4) + f) % 2
                      ? 0.35
                      : -0.35
                    : 0;
            return A.at(u, A.F + A.s * (D - 0.5 + w));
          });
        deck(mb, inn, out, y, { slab, rail: P.rail, hex: P.rail === 'bars' ? 0xf8f6f0 : P.hex, fine: f < 5 });
        mb.use(slab, M.PLASTER);
        for (let i = 2; i < K; i += 2) {
          const p = inn[i],
            q = out[i],
            g = [lerp(p[0], q[0], 0.78), lerp(p[1], q[1], 0.78)],
            Y = y + fh - 0.55;
          mb.quad([p[0], y, p[1]], [g[0], y, g[1]], [g[0], Y, g[1]], [p[0], Y, p[1]]);
          mb.quad([g[0], y, g[1]], [p[0], y, p[1]], [p[0], Y, p[1]], [g[0], Y, g[1]]);
        }
      }
      const c = A.front(D * 0.55, 8);
      mb.use(slab, M.CONCRETE);
      for (const [x, z] of c.slice(1, -1))
        if (!(x > lob.x0 - 0.6 && x < lob.x1 + 0.6)) mb.cyl(x, 0, z, 0.24, gH - 0.18, 10, { cap: false });
    }
    const over = lod ? D : 0.3,
      R = [...A.front(over, N), ...A.back(0, N)];
    S.solid(R, H - 0.4, H + 0.05, {
      hex: slab,
      walls: lod < 2,
      roof: P.roof,
      edge: { kind: P.rail === 'glass' ? 'rail' : 'coping', rail: 'glass', h: 1 },
    });
    if (lod < 2) {
      mb.use(slab, M.PLASTER);
      const u = A.front(0, N),
        v = A.front(over, N);
      for (let i = 1; i <= N; i++)
        mb.quad(
          [u[i - 1][0], H - 0.4, u[i - 1][1]],
          [u[i][0], H - 0.4, u[i][1]],
          [v[i][0], H - 0.4, v[i][1]],
          [v[i - 1][0], H - 0.4, v[i - 1][1]],
        );
    }
    // roof: curved penthouse, sail or steps at one end, letters
    const u0 = P.cap === 'step' ? (e > 0 ? -0.9 : 0.1) : -0.45,
      u1 = P.cap === 'step' ? (e > 0 ? -0.1 : 0.9) : 0.45,
      off = -Math.min(3, t * 0.26),
      k = lod > 1 ? 3 : 8,
      hP = 3.4,
      I = [...A.front(off, k, u0, u1), ...A.back(off * 0.8, k, u0, u1)];
    mb.use(P.acc2, M.PLASTER).prism(I, H + 0.05, H + hP, { top: false, sideMat: M.WIN_RIBBON, bay: 4, floorH: hP });
    S.solid(I, 0, H + hP, { walls: false, hex: slab, roof: P.roof, edge: { kind: 'plain', h: 0.5 } });
    if (P.cap === 'sail' && lod < 2) {
      const p = A.at(e * 0.93, A.Ro - t / 2),
        h = 9;
      at(mb, p[0], H + 0.05, p[1], 0, () => {
        const c = lod ? 4 : 9,
          Q = Array.from({ length: c + 1 }, (_, i) => {
            const v = i / c;
            return [e * (1.6 - 3.8 * v * v), v * h, 2.6 * (1 - v) + 0.2];
          });
        mb.use(0xf8f4ea, M.PLASTER);
        for (let i = 0; i < c; i++) {
          const [x, y, z] = Q[i],
            [X1, Y1, Z1] = Q[i + 1];
          for (const s of [1, -1]) {
            const q = [
              [x, y, z],
              [X1, Y1, Z1],
              [X1, Y1, -Z1],
              [x, y, -z],
            ];
            mb.quad(...(s > 0 ? q : q.reverse()));
          }
        }
      });
    }
    if (lod < 2) {
      const c = A.at(P.cap === 'step' ? (u0 + u1) / 2 : 0, A.F + A.s * (off - 0.25 * (A.s > 0 ? 1 : 1))),
        h = clamp((W * 0.26) / wordLen(P.name, 1), 0.9, 2.2),
        yaw = P.cap === 'step' ? A.s * ((u0 + u1) / 2) * A.a : 0;
      at(mb, c[0] - Math.sin(yaw) * 1.1, 0, c[1] - Math.cos(yaw) * 1.1, yaw, () => {
        word(mb, P.name, 0, H + hP + 1.1, 0, h, { hex: 0xfff4dc, back: true });
        if (!lod) {
          mb.use(0x8b99a8, M.PLAIN);
          const l = wordLen(P.name, h) / 2;
          for (let i = 0; i <= 5; i++) mb.cbox(lerp(-l, l, i / 5), H + hP, -0.24, 0.07, 1.1 + h * 0.8, 0.07, 'xXzZY');
        }
      });
    }
    if (!lod)
      for (const u of P.cap === 'step' ? [e * 0.3, e * 0.6] : [-0.72, 0.72, -0.86]) {
        const p = A.at(u, A.Ro - t * 0.55);
        hvacRow(mb, p[0], p[1], H + 0.05, { n: 3, yaw: A.s * u * A.a }, lod);
      }
    // lobby, drive, garden with pool
    const f = S.face(lob, 'f'),
      lx = f.L / 2;
    f.entry(lx, 3, 2.6, { hex: 0xf4f1ea });
    f.glass(0.5, lx - 1.9, 0.05, 3.5, { ny: 2, hex: 0xf4f1ea, glass: 0xf6ead0 });
    f.glass(lx + 1.9, f.L - 0.5, 0.05, 3.5, { ny: 2, hex: 0xf4f1ea, glass: 0xf6ead0 });
    const x = mid(lob),
      cw = Math.min(f.L - 2, 12),
      cz = Math.min(lob.z1 + 6.6, Z - 3);
    S.claim(x - 2, lob.z1, x + 2, lob.z1 + 2);
    canopy(S, x - cw / 2, lob.z1, x + cw / 2, cz, 3.72, { th: 0.4, hex: P.acc, fascia: 0xfff0cc, back: true, n: 3 });
    f.claim(0, f.L, 3.6, 4.3);
    const isl = driveLoop(S, clamp(x, -X + 11, X - 11), lob.z1 + 2, 15, {
      kind: r.pick(['brick', 'setts', 'plaza']),
      lane: 3.9,
    });
    if (lod < 2) prop(mb, 'taxi', x - 1, 0, lob.z1 + 3.4, -HALF, 1, 3);
    S.area(isl.x0 - 0.2, isl.z0 - 0.3, isl.x1 + 0.2, Z, 'grass');
    S.grove({ ...isl, z1: isl.z1 + 0.6 }, 3);
    const side =
      e > 0
        ? { x0: -X + 1.6, x1: Math.min(isl.x0 - 5, lob.x0 - 1.4) }
        : { x0: Math.max(isl.x1 + 5, lob.x1 + 1.4), x1: X - 1.6 };
    resortGarden(S, { ...side, z0: P.zf + (A.s > 0 ? D + 1.4 : D + 1.6), z1: Z - 1.5 }, P);
    S.area(e > 0 ? -X : side.x0 - 1, -Z, e > 0 ? side.x1 + 1 : X, Z, 'grass');
    S.areas.unshift(S.areas.pop());
    if (Z - lob.z1 > 12) {
      const o = e > 0 ? { x0: isl.x1 + 5.2, x1: X } : { x0: -X, x1: isl.x0 - 5.2 };
      S.area(o.x0, P.zf + 3, o.x1, Z, 'grass');
      S.some(
        { x0: Math.max(o.x0, -X + 1), x1: Math.min(o.x1, X - 1), z0: P.zf + 4, z1: Z - 1.4 },
        6,
        2.4,
        1.1,
        (x, z) => prop(mb, 'flowerbed', x, 0, z),
        r,
      );
    }
    S.grove({ x0: -X + 1, x1: X - 1, z0: -Z + 1, z1: Z - 1.4 }, 8);
    S.ground({ edge: 'bed', border: 'hedge', kind: 'paving', hex: 0xe9dfcc, trees: 0.3 });
  },
);
/** Closes the ends of the balcony zone on lod 1 and 2. */
function onEnds(mb, A, D, y0, y1, hex) {
  mb.use(hex, M.PLASTER);
  for (const u of [-1, 1]) {
    const a = A.at(u, A.F),
      c = A.at(u, A.F + A.s * D),
      [p, q] = u < 0 ? [a, c] : [c, a];
    onWall(mb, ...p, ...q, (L) => mb.box(0, y0, 0, L, y1, 0, 'Z'));
  }
}
/** Garden of a seaside hotel in the box a: free form pool with deck, beds, straw parasols, bar, palms. */
function resortGarden(S, a, C, { trees = 1 } = {}) {
  const { r, mb, lod } = S,
    W = a.x1 - a.x0,
    D = a.z1 - a.z0,
    k = [r.next(), r.next(), r.next(), r.next()],
    straw = C.straw ?? k[3] < 0.5;
  if (W < 5 || D < 4) {
    if (W > 2 && D > 2) S.grove(a, 3);
    return;
  }
  const rx = Math.min(W / 2 - 1.8, 13),
    rz = Math.min(D / 2 - 1.9, 7),
    x = lerp(a.x0 + rx + 1.4, a.x1 - rx - 1.4, k[0]),
    z = lerp(a.z0 + rz + 1.5, a.z1 - rz - 1.5, 0.35 + k[1] * 0.3);
  if (rx > 1.6 && rz > 1.2) {
    S.area(
      a.x0,
      a.z0,
      a.x1,
      a.z1,
      k[2] < 0.5 ? 'tile' : k[2] < 0.8 ? 'wood' : 'sand',
      k[2] < 0.5 ? 0xf0e4d0 : k[2] < 0.8 ? 0xe8d2b2 : undefined,
    );
    if (k[2] < 0.45)
      S.pool([
        [x - rx, z + rz],
        [x + rx, z + rz],
        [x + rx, z - rz],
        [x - rx, z - rz],
      ]);
    else {
      const P = oval(x, z, rx * 0.86, rz * 0.86, lod ? 14 : 22, 0.17, k[3] * 6);
      S.pool(P);
    }
  }
  if (rx > 7 && rz > 3) {
    if (lod < 2) {
      mb.use(0xe8dcb8, M.STONE).cyl(x + rx * 0.3, 0, z, 1.3, 0.55, lod ? 7 : 12, {});
      prop(mb, 'tree_palm', x + rx * 0.3, 0.5, z, k[1] * 6, 0.62);
    }
  }
  const n = clamp(Math.round((W * D) / 26), 2, 14);
  S.beds(a, n, C.acc, straw);
  S.grove(a, Math.round(n * 0.7 * trees));
  if (W * D > 160)
    S.some(
      a,
      1,
      4.2,
      3.4,
      (X, Z) => {
        if (lod > 1) return;
        mb.use(0xb98a5e, M.WOOD).cbox(X, 0, Z, 3, 1.1, 2);
        mb.use(0xe3c48f, M.ROOF_SHINGLE).cyl(X, 2.4, Z, 2.4, 1.5, lod ? 6 : 12, {
          r1: 0.05,
          cap: false,
          capBottom: true,
        });
        if (!lod) {
          mb.use(0x8f6a4a, M.WOOD);
          for (const [i, j] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ])
            mb.cyl(X + i * 1.62, 0, Z + j * 1.12, 0.07, 2.4, 5, { cap: false });
          mb.use(0xf4f1ea, M.PLAIN).cbox(X, 1.1, Z, 3.3, 0.07, 2.3, 'xXyYzZ');
        }
      },
      r,
    );
  S.people(a, 3, ['person_summergirl', 'person_tourist', 'person_child_red']);
}

// ------------------------------------------------------------------------------------------------ round tower hotel
const ring = make(
  {
    id: 'ho_ring',
    zh: '环廊塔楼酒店',
    zones: { RESORT: 0.7, WATERFRONT: 0.45, CBD: 0.12 },
    w: [24, 66],
    d: [26, 66],
    floors: [8, 26],
    floorH: 3.3,
    int: [0.3, 1],
  },
  (b, r) => {
    const C = tone(b, r),
      { X, Z, up, rd } = geo(b),
      F = Math.max(b.d * 0.2, up ? 5 : 4.5),
      m = 2,
      a = clamp(X - m - 2.4, 7, 17),
      c = clamp((b.d - F - m) / 2 - 2.6, 6.5, 14),
      rx = Math.min(Math.max(a, c * 0.8), Math.max(7, X - 2.6)),
      rz = c,
      gH = 5.4,
      n = Math.max(6, b.floors),
      fh = 3.3,
      H = gH + (n - 1) * fh,
      z = -Z + m + 2.4 + rz,
      free = X - rx - 2.4,
      x = free > 7 ? (r.chance(0.5) ? 1 : -1) * (free - 0.6) * r.f(0.4, 1) : 0,
      q = {
        x0: Math.max(-X + 1.2, x - rx - 6),
        x1: Math.min(X - 1.2, x + rx + 6),
        z0: -Z + 1.6,
        z1: Math.min(z + rz + 2.8, Z - F + 1),
      },
      ex = r.pick([2, 2, 2.6, 3.4]),
      kd = r.pick(['wave', 'plain', 'petal', 'shift']);
    const p = vol(q, 0, gH, {
      hex: mixHex(C.hex, 0xffffff, 0.3),
      roof: C.roof,
      mats: { f: M.PLASTER, l: M.WIN_RIBBON, r: M.WIN_RIBBON, b: M.PLASTER },
      floorH: gH,
      edge: { kind: 'coping', h: 0.8 },
    });
    return {
      ...C,
      rx,
      rz,
      x,
      z,
      H,
      gH,
      n,
      fh,
      p,
      ex,
      kd,
      vols: [p],
      F,
      lobes: r.i(3, 6),
      rail: r.pick(['glass', 'glass', 'wall', 'bars']),
      cap: r.pick(['disc', 'dome', 'crown', 'disc']),
      name: r.pick(C.sea ? NAMES.sea : NAMES.grand),
      fac: FAR.BALCONY,
      boxes: [
        [mid(q), (q.z0 + q.z1) / 2, q.x1 - q.x0, q.z1 - q.z0, 0, gH],
        [x, z, rx * 1.75, rz * 1.75, gH, H + 3.5],
      ],
    };
  },
  (S, P, mb, lod, b) => {
    const { r, X, Z } = S,
      { rx, rz, x, z, H, gH, n, fh, p, ex, kd } = P,
      N = lod > 1 ? 8 : lod ? 16 : 28,
      el = (off, i, k = N) => {
        const u = -Math.PI + (i / k) * TAU,
          s = Math.sin(u),
          c = Math.cos(u),
          g = (Math.abs(s) ** ex + Math.abs(c) ** ex) ** (-1 / ex);
        return [x + s * g * (rx + off), z + c * g * (rz + off)];
      },
      loop = (off) =>
        Array.from({ length: N + 1 }, (_, i) => el(typeof off === 'function' ? off((i / N) * TAU) : off, i)),
      slab = mixHex(P.hex, 0xffffff, 0.55),
      D = 1.7;
    wallPath(
      mb,
      loop(lod ? D : 0),
      gH,
      H,
      lod ? (P.rail === 'glass' ? M.BALCONY_GLASS : M.BALCONY_RAIL) : M.WIN_DOUBLE,
      3.8,
      fh,
      P.hex,
    );
    if (!lod)
      for (let f = 0; f < n; f++) {
        const y = gH + f * fh + (f ? 0 : 0.35),
          w = (u) =>
            kd === 'wave'
              ? D + Math.sin(u * P.lobes + f * 0.55) * 0.45
              : kd === 'petal'
                ? D - 0.35 + Math.abs(Math.sin((u * P.lobes) / 2)) * 0.9
                : kd === 'shift'
                  ? D + Math.sin(u + f * 0.5) * 0.55
                  : D;
        const in0 = f ? 99 : Math.max(0.6, Math.min(p.x1 - x - rx, x - rx - p.x0, p.z1 - z - rz, z - rz - p.z0) - 0.45);
        /* the lowest gallery stays inside the parapet of the podium */ if (f < n - 1)
          deck(
            mb,
            loop(0),
            loop((u) => Math.min(w(u), in0)),
            y,
            { slab, rail: P.rail, hex: P.rail === 'wall' ? P.hex : 0xf8f6f0, ends: false, fine: f < 4 },
          );
        if (f < n - 1 && f < 9) {
          mb.use(slab, M.PLASTER);
          for (let i = 0; i < N; i += 2) {
            const A = el(0, i),
              B = el(1, i),
              Y = y + fh - 0.6;
            mb.quad([A[0], y, A[1]], [B[0], y, B[1]], [B[0], Y, B[1]], [A[0], Y, A[1]]);
            mb.quad([B[0], y, B[1]], [A[0], y, A[1]], [A[0], Y, A[1]], [B[0], Y, B[1]]);
          }
        }
      }
    const top = loop(D + 0.35).slice(0, -1),
      hc = 3.6;
    if (lod < 2) {
      mb.use(slab, M.CONCRETE).prism(top, H - 0.3, H + 0.15, { top: false, bottom: true });
      parapet(mb, top, H + 0.15, { kind: 'coping', h: 0.9, hex: slab, roof: P.roof }, lod);
    } else {
      mb.use(P.roof, M.ROOF_FLAT);
      mb.poly(top, H);
      wallPath(mb, [...top, top[0]], H - 1, H, M.PLASTER, 4, 1, slab);
    }
    const in2 = loop(-Math.min(rx, rz) * 0.32).slice(0, -1);
    wallPath(
      mb,
      [...in2, in2[0]],
      H + (lod > 1 ? 0 : 0.15),
      H + hc,
      P.cap === 'crown' ? M.LOUVER : M.STORE_GLASS,
      3,
      hc,
      P.cap === 'crown' ? P.acc : 0xeef4f4,
    );
    if (P.cap === 'dome') {
      mb.use(P.acc, M.ROOF_METAL);
      const R = Math.min(rx, rz) * 0.74;
      at(mb, x, H + hc, z, 0, () => {
        mb.push().scale((rx * 0.76) / R, 0.6, (rz * 0.76) / R);
        mb.sphere(0, 0, 0, R, lod > 1 ? 8 : lod ? 12 : 24, lod ? 4 : 10, { half: true });
        mb.pop();
      });
      if (!lod) roofRod(mb, x, H + hc + R * 0.58, z);
      mb.use(slab, M.PLASTER);
      if (lod < 2) mb.poly(loop(-Math.min(rx, rz) * 0.1).slice(0, -1), H + hc - 0.02);
    } else {
      const o = loop(P.cap === 'disc' ? -0.6 : -Math.min(rx, rz) * 0.32).slice(0, -1);
      mb.use(P.cap === 'disc' ? slab : P.acc, M.PLASTER).prism(o, H + hc, H + hc + 0.5, {
        top: true,
        bottom: lod < 2 && P.cap === 'disc',
        topMat: M.ROOF_FLAT,
        topHex: P.roof,
      });
      if (lod < 2) {
        const h = clamp((rx * 1.1) / wordLen(P.name, 1), 0.8, 2.2);
        word(mb, P.name, x, H + hc + 1.1, z + rz * 0.35, h, { hex: 0xfff4dc, back: true });
        if (!lod) {
          mb.use(0x8b99a8, M.PLAIN);
          const l = wordLen(P.name, h) / 2;
          for (let i = 0; i <= 4; i++)
            mb.cbox(x + lerp(-l, l, i / 4), H + hc + 0.5, z + rz * 0.35 - 0.24, 0.08, 0.6 + h * 0.8, 0.08, 'xXzZY');
          hvacRow(mb, x, z - rz * 0.25, H + hc + 0.5, { n: 4 }, lod);
        }
      }
    }
    const f = S.face(p, 'f'),
      L = f.L,
      lx = clamp(x - p.x0, 4, L - 4),
      front = S.Z - p.z1;
    f.entry(lx, 3, 2.7, { hex: 0xf4f1ea, canopy: Math.min(2.4, front - 1), canopyHex: P.acc, over: 1.6 });
    const gl = { ny: 2, hex: 0xf4f1ea, glass: 0xf6ead0 };
    if (lx > 4) f.glass(0.5, lx - 1.85, 0.05, 2.6, gl);
    if (L - lx > 4) f.glass(lx + 1.85, L - 0.5, 0.05, 2.6, gl);
    const wh = Math.min(0.75, (L - 2) / wordLen(P.name, 1));
    f.word(P.name, L / 2, 3.75, wh, { panel: P.acc });
    S.face(p, 'b').life(7);
    for (const s of 'lr') S.face(p, s).life(2);
    if (lod < 2)
      for (let i = 0; i < 10; i++) {
        const px = lerp(p.x0 + 1, p.x1 - 1, r.next()),
          pz = lerp(p.z0 + 1, p.z1 - 1, r.next()),
          d = Math.hypot((px - x) / (rx + 2.9), (pz - z) / (rz + 2.9)),
          h = r.f(0.5, 0.9);
        if (d > 1 && !lod) {
          mb.use(0xe3ddd0, M.STONE).cyl(px, gH, pz, h, 0.5, 8);
          mb.use(0x7fbf63, M.LEAVES).sphere(px, gH + 0.7, pz, h * 0.95, 7, 5);
        }
      }
    const lawn = [
      { x0: -X + 0.8, x1: p.x0 - 1, z0: -Z + 1, z1: Z - 1.4 },
      { x0: p.x1 + 1, x1: X - 0.8, z0: -Z + 1, z1: Z - 1.4 },
    ];
    for (const a of lawn)
      if (a.x1 - a.x0 > 6) resortGarden(S, { ...a, z0: a.z0 + 1 }, P);
      else if (a.x1 - a.x0 > 2) S.grove(a, 5);
    if (front > 7 && !S.up) {
      S.drive(clamp(p.x0 + lx + 6, -X + 3, X - 3), 4);
      S.claim(p.x0 + lx - 3, p.z1, p.x0 + lx + 3, Z);
      S.grove({ x0: -X + 1, x1: X - 1, z0: p.z1 + 1.4, z1: Z - 1.4 }, 6);
      if (lod < 2) prop(mb, 'taxi', p.x0 + lx, 0, p.z1 + 4.2, -HALF, 1, 4);
    }
    S.people({ x0: p.x0, x1: p.x1, z0: p.z1 + 0.6, z1: Z - 0.6 }, 3);
    S.ground({ edge: 'bed', border: 'hedge', kind: 'plaza', trees: 0.4 });
  },
);

// ------------------------------------------------------------------------------------------------ terraced hotel, storey after storey stepping back from the garden
const terrace = make(
  {
    id: 'ho_terrace',
    zh: '阶梯露台酒店',
    zones: { RESORT: 1, WATERFRONT: 0.35, HILLSIDE: 0.03 },
    w: [24, 92],
    d: [26, 76],
    floors: [4, 11],
    floorH: 3.3,
    step: true,
  },
  (b, r) => {
    const C = tone(b, r),
      { X, Z, up } = geo(b),
      n = b.floors,
      K = Math.min(n, 7),
      per = n / K,
      F = Math.max(b.d * 0.24, up ? 5.5 : 4),
      q = { x0: -X + r.f(1.4, 2.6), x1: X - r.f(1.4, 2.6), z0: -Z + 2, z1: Z - F },
      D = q.z1 - q.z0,
      W = q.x1 - q.x0,
      kd = r.pick(['front', 'pyramid', 'side', 'front']),
      s = clamp((D - 9) / Math.max(1, K - 1), 1, 3.6),
      sx =
        kd === 'pyramid'
          ? clamp((W - 13) / 2 / (K - 1), 0.8, 4)
          : kd === 'side'
            ? clamp((W - 13) / (K - 1), 0.8, 6)
            : 0,
      e = r.chance(0.5) ? 1 : -1,
      vols = [];
    let y = 0;
    for (let i = 0; i < K; i++) {
      const f = Math.round((i + 1) * per) - Math.round(i * per),
        h = f * 3.3 + (i ? 0 : 1);
      vols.push({
        x0: q.x0 + (kd === 'pyramid' || (kd === 'side' && e > 0) ? sx * i : 0) + 0.06 * i,
        x1: q.x1 - (kd === 'pyramid' || (kd === 'side' && e < 0) ? sx * i : 0) - 0.06 * i,
        z0: q.z0 + (kd === 'pyramid' ? 0.5 : 0.08) * i,
        z1: q.z1 - s * i,
        y0: y,
        y1: y + h,
        on: i > 0,
        hex: i % 2 && r.chance(0.3) ? mixHex(C.hex, 0xffffff, 0.4) : C.hex,
        roof: r.pick([0xe3d6c0, 0xd9b792, 0xe6dfd2]),
        mats: {
          f: i ? M.WIN_DOUBLE : M.STORE_GLASS,
          b: M.WIN_PUNCHED,
          l: kd === 'front' ? M.WIN_SMALL : M.WIN_DOUBLE,
          r: kd === 'front' ? M.WIN_SMALL : M.WIN_DOUBLE,
        },
        bay: i ? 3.8 : 4.4,
        floorH: i ? 3.3 : h,
        edge: { kind: 'plain', h: 0.55, t: 0.3 },
      });
      y += h;
    }
    return {
      ...C,
      q,
      W,
      K,
      s,
      sx,
      kd,
      e,
      vols,
      H: y,
      name: r.pick(NAMES.sea),
      fins: r.chance(0.6),
      green: r.pick([0x7fbf63, 0x6fb45c, 0x8cc66e]),
      fac: FAR.BALCONY,
      boxes:
        K > 2
          ? [0, 1, 2].map((j) => {
              const v = vols[Math.floor((j * (K - 1)) / 2)],
                u = vols[Math.min(K - 1, Math.floor(((j + 1) * (K - 1)) / 2) - (j < 2 ? 1 : 0))];
              return [mid(v), (v.z0 + v.z1) / 2, v.x1 - v.x0, v.z1 - v.z0, v.y0, Math.max(v.y1, u.y1)];
            })
          : undefined,
    };
  },
  (S, P, mb, lod, b) => {
    const { r, X, Z } = S,
      { q, vols: V, K, W, s, kd } = P,
      last = V[K - 1],
      f0 = S.face(V[0], 'f'),
      lx = f0.L / 2 + (P.e * W) / 8;
    if (lod < 2)
      V.forEach((v, i) => {
        const L = v.x1 - v.x0,
          g = i % 2 ? P.green : mixHex(P.green, 0x3f8a5e, 0.35),
          y = v.y1 + 0.55,
          fl = r.pick([0xf2a9c0, 0xf0806a, 0xf8f4ea, 0xf2c84a]);
        onSide(mb, v, 'f', () => {
          mb.use(g, M.LEAVES).box(0.4, y, -0.62, L - 0.4, y + 0.42, 0.14, lod ? 'YZ' : 'xXyYzZ');
          if (lod) return;
          const m = Math.round(L / 1.9);
          for (let k = 0; k < m; k++) {
            const h = hashOf(k, i, b.seed),
              x = 0.6 + ((L - 1.2) * (k + 0.5)) / m;
            if (h < 0.4) {
              mb.use(h < 0.2 ? P.green : g, M.LEAVES).box(
                x - 0.55,
                y - 0.5 - h * 1.4,
                0.03,
                x + 0.45,
                y + 0.03,
                0.17 + h * 0.1,
                'xXyZ',
              );
            } else if (h > 0.72) {
              mb.use(fl, M.LEAVES).sphere(x, y + 0.42, -0.2, 0.32, 5, 4);
            }
          }
        });
      });
    if (P.fins && !lod)
      for (let i = 1; i < K; i++) {
        const v = V[i],
          L = v.x1 - v.x0,
          n = Math.max(1, Math.round(L / 3.8)),
          d = Math.min(s * 0.8, 1.8);
        onSide(mb, v, 'f', () => {
          mb.use(mixHex(P.hex, 0xffffff, 0.4), M.PLASTER);
          for (let k = 0; k <= n; k++) {
            const x = clamp((L * k) / n, 0.1, L - 0.1);
            mb.box(x - 0.08, v.y0, 0, x + 0.08, v.y1 - 0.62, d, 'xXYZ');
          }
        });
      }
    if (!lod && s > 1.9)
      for (let i = 1; i < K; i++) {
        const v = V[i],
          L = v.x1 - v.x0;
        const m = Math.max(1, Math.round(L / 3.8));
        for (let k = i % 2; k < m; k += 2) {
          const x = v.x0 + (L * (k + 0.5)) / m,
            z = v.z1 + s * 0.48;
          if (((k >> 1) + i) % 2) umbrella(mb, x, v.y0, z, Math.min(0.95, s * 0.36), k % 4 ? 0xf8f4ea : P.acc, 0);
          else {
            mb.use(0xd3ae82, M.WOOD).cbox(x, v.y0, z, 0.8, 0.45, 0.8);
          }
        }
      }
    f0.entry(lx, 3.2, 2.7, { hex: 0xf4f1ea, canopy: Math.min(2.6, S.Z - q.z1 - 1.2), canopyHex: P.acc, over: 1.5 });
    if (wordLen(P.name, 0.55) < f0.L - 2) f0.word(P.name, lx, 3.35, 0.55, { hex: P.acc, p: 40 });
    S.face(V[0], 'b').life(8);
    for (const k of 'lr') S.face(V[0], k).life(3);
    const v2 = V[Math.min(2, K - 1)];
    S.face(v2, 'b').life(4, { doors: 0 });
    const av = roofWord(S, last, P.name, 0xfff4dc, { max: 1.9, k: 0.62, z: last.z1 - 1.4 });
    flat(S, last, { density: 0.5, avoid: [av], house: true });
    const e = P.e;
    if (Z - q.z1 > 6.5) {
      const a = e > 0 ? { x0: -X + 1.4, x1: mid(q) - W * 0.06 } : { x0: mid(q) + W * 0.06, x1: X - 1.4 };
      S.claim(q.x0 + lx - 1.8, q.z1, q.x0 + lx + 1.8, Z);
      if (e > 0 ? a.x1 > q.x0 + lx - 2 : a.x0 < q.x0 + lx + 2)
        e > 0 ? (a.x1 = q.x0 + lx - 2.2) : (a.x0 = q.x0 + lx + 2.2);
      resortGarden(S, { ...a, z0: q.z1 + 1.4, z1: Z - 1.5 }, P);
    }
    S.grove({ x0: -X + 0.8, x1: X - 0.8, z0: q.z1 + 1, z1: Z - 1.4 }, Math.round(b.w / 9));
    S.people({ x0: q.x0 + 1, x1: q.x1 - 1, z0: q.z1 + 1, z1: Z - 1 }, 3);
    S.ground({ edge: 'bed', border: 'hedge', kind: 'plaza', hex: 0xeee3cf, trees: 0.4 });
  },
);

// ------------------------------------------------------------------------------------------------ castle hotel
const castle = make(
  {
    id: 'ho_castle',
    zh: '童话城堡酒店',
    style: 'resort',
    zones: { RESORT: 0.022 },
    w: [30, 100],
    d: [30, 80],
    floors: [4, 12],
    floorH: 3.4,
    slope: false,
  },
  (b, r) => {
    const C = tone(b, r),
      { X, Z, up, rd } = geo(b),
      hex = (C.hex = vary(r, r.pick([0xf8f4ea, 0xfbeee2, 0xf4eef8, 0xf9dcd2, 0xeef4f8]), 0.02)),
      roof = (C.roof = r.pick([0x5f7fc0, 0x6f9fd8, 0xd8708a, 0x5fa8a8, 0x8f7fc0, 0xd87a5a])),
      F = clamp(b.d * 0.27, up ? 6 : 7, 20),
      q = { x0: -X + 3.2, x1: X - 3.2, z0: -Z + 3.2, z1: Z - F },
      W = q.x1 - q.x0,
      D = q.z1 - q.z0,
      n = b.floors,
      fh = 3.4,
      h0 = 2 * fh + 1.2,
      c = mid(q),
      kw = clamp(W * r.f(0.26, 0.36), 9, 22),
      H = h0 + Math.max(1, n - 2) * fh,
      kd = clamp(D * 0.6, 9, 18),
      g = clamp(W * 0.16, 6, 9),
      o = { hex, roof: 0xd8d2c8, mats: M.WIN_ARCH, bay: 3.2, floorH: fh, on: true };
    const crenel = { kind: 'crenel', h: 1.3 },
      wing = vol(q, 0, h0, {
        hex,
        roof: 0xd8d2c8,
        mats: { f: M.WIN_ARCH, l: M.WIN_ARCH, r: M.WIN_ARCH, b: M.WIN_PUNCHED },
        bay: 3.4,
        floorH: h0 / 2,
        edge: crenel,
      }),
      keep = {
        x0: c - kw / 2,
        x1: c + kw / 2,
        z0: q.z0 + D * 0.12,
        z1: q.z0 + D * 0.12 + kd,
        y0: h0,
        y1: H,
        ...o,
        top: { k: 'hip', rise: clamp(kd * 0.55, 5, 10), hex: roof, over: 0.7, mat: M.ROOF_SHINGLE },
      },
      gate = {
        x0: c - g / 2,
        x1: c + g / 2,
        z0: q.z1,
        z1: q.z1 + 2.2,
        y0: 0,
        y1: h0 + 2.6,
        hex: mixHex(hex, 0xb9a88f, 0.18),
        roof: 0xd8d2c8,
        edge: crenel,
      },
      vols = [wing, keep, gate];
    if (W > 34) {
      const s = kw / 2 + 0.01,
        w = Math.min((W - kw) / 2 - 2.6, 17),
        h = h0 + Math.max(1, Math.round((n - 2) * r.f(0.45, 0.7))) * fh;
      for (const e of [-1, 1])
        vols.push({
          x0: e < 0 ? c - s - w : c + s,
          x1: e < 0 ? c - s : c + s + w,
          z0: keep.z0 + 1.3,
          z1: keep.z1 - 1.8,
          y0: h0,
          y1: e < 0 ? h : h + (r.chance(0.5) ? fh : 0),
          ...o,
          top: {
            k: r.pick(['gable', 'mansard']),
            axis: 'x',
            rise: r.f(3.4, 4.6),
            inset: 1.8,
            hex: roof,
            over: 0.5,
            gable: hex,
            mat: M.ROOF_SHINGLE,
            dormers: 'f',
          },
        });
    }
    const T = [],
      R = r.f(1.9, 2.8),
      R2 = r.f(1.3, 1.6);
    for (const [x, z, k] of [
      [q.x0, q.z1, 1.55],
      [q.x1, q.z1, 1.35],
      [q.x0, q.z0, 1.2],
      [q.x1, q.z0, 1.75],
    ])
      T.push([x, z, 0, R, h0 * k * r.f(0.95, 1.2)]);
    T.push(
      [gate.x0, gate.z1 - 0.15, 0, R2, h0 + 4.4 + r.f(0, 1.5)],
      [gate.x1, gate.z1 - 0.15, 0, R2, h0 + 4.4 + r.f(0, 1.5)],
    );
    const Hk = H + keep.top.rise * 0.5;
    for (const [x, z, k] of [
      [keep.x0, keep.z1, 1],
      [keep.x1, keep.z1, 1.12],
      [keep.x1, keep.z0, 1.28],
      [keep.x0, keep.z0, 0.96],
    ])
      T.push([x, z, h0, R * 0.8, (Hk - h0) * k]);
    T.push([c + kw * 0.12, keep.z0 + kd * 0.4, H, R * 1.15, keep.top.rise + r.f(5, 9)]);
    return {
      ...C,
      q,
      W,
      D,
      h0,
      H,
      g,
      gate,
      keep,
      wing,
      vols,
      T,
      F,
      fac: FAR.PUNCHED,
      name: r.pick(['PRINCESS INN', 'HOTEL CASTELLO', 'THE LUNA CASTLE', 'STARLIGHT', 'HOTEL FABLE']),
      boxes: [
        [c, (q.z0 + q.z1) / 2, W + 3, D + 3, 0, h0 + 2],
        [c, (keep.z0 + keep.z1) / 2, kw + 3, kd + 3, h0, H + 5],
        [c, keep.z0 + kd * 0.4, 5, 5, H, H + keep.top.rise + 11],
      ],
    };
  },
  (S, P, mb, lod, b) => {
    const { r, X, Z } = S,
      { q, gate, keep, wing, T, h0, g } = P,
      c = mid(gate);
    for (const [i, [x, z, y0, R, h]] of T.entries()) {
      if (lod < 2 || i < 4 || i > 5)
        turret(
          mb,
          x,
          y0 === 0 && lod > 1 ? -b.drop : y0,
          z,
          R,
          h + (y0 === 0 && lod > 1 ? b.drop : 0),
          {
            hex: P.hex,
            roof: P.roof,
            flag: [P.acc, P.acc2, 0xf2b84a][Math.floor(Math.abs(x * 7 + z)) % 3],
            win: y0 ? 2 : 3,
          },
          lod,
        );
      if (!y0) S.claim(x - R - 0.3, z - R - 0.3, x + R + 0.3, z + R + 0.3);
    }
    const f = S.face(gate, 'f'),
      G = g / 2,
      aw = g * 0.46,
      ah = 3.4;
    f.put(G, 0, aw + 0.9, ah + aw / 2 + 0.6, 0.25, () => {
      if (lod > 1) return;
      const n = lod ? 5 : 10,
        pts = [
          [G + aw / 2, 0],
          ...Array.from({ length: n + 1 }, (_, i) => [
            G + Math.cos((i / n) * Math.PI) * (aw / 2),
            ah + Math.sin((i / n) * Math.PI) * (aw / 2),
          ]),
          [G - aw / 2, 0],
        ];
      mb.use(0x8f6a4a, M.WOOD);
      for (let i = 1; i < pts.length - 1; i++)
        mb.tri([...pts[0], lod ? 0.1 : 0.04], [...pts[i], lod ? 0.1 : 0.04], [...pts[i + 1], lod ? 0.1 : 0.04]);
      if (lod) return;
      mb.use(0xe6dfd0, M.STONE);
      for (let i = 1; i < pts.length; i++) beam(mb, [...pts[i - 1], 0.1], [...pts[i], 0.1], 0.34, 0.34);
      mb.use(0x6b4f3a, M.PLAIN);
      for (const y of [1, 2.6]) mb.box(G - aw / 2 + 0.2, y, 0.04, G + aw / 2 - 0.2, y + 0.12, 0.09, 'xXyYZ');
      mb.use(0xe8c060, M.PLAIN);
      mb.box(G - 0.02, 0, 0.04, G + 0.02, ah, 0.07, 'xXZ');
    });
    const wh = Math.min(0.55, (g - 4.2) / wordLen(P.name, 1));
    if (wh > 0.2) f.word(P.name, G, h0 - 0.6, wh, { hex: P.acc, p: 50 });
    f.put(G, h0 + 0.4, 1.7, 1.7, 0.16, () => {
      if (lod) return;
      mb.use(0xf8f4ea, M.EMISSIVE, 60);
      disc(mb, G, h0 + 1.25, 0.05, 0.8, 18);
      mb.use(0x55657e, M.PLAIN);
      mb.box(G - 0.03, h0 + 1.2, 0.08, G + 0.03, h0 + 1.8, 0.08, 'Z');
      mb.box(G - 0.02, h0 + 1.13, 0.105, G + 0.42, h0 + 1.19, 0.105, 'Z');
    });
    if (lod < 2)
      for (const e of [-1, 1]) {
        const L = wing.x1 - wing.x0,
          x = L / 2 + e * (g / 2 + 4.4);
        if (Math.abs(x - L / 2) < L / 2 - 3.4)
          S.face(wing, 'f').put(x, 2, 1.3, h0 - 2.6, 0.15, () => {
            const y = h0 - 0.5,
              d = lod ? 0.1 : 0.06;
            mb.use(e < 0 ? P.acc : P.acc2, M.PLAIN);
            mb.quad([x - 0.6, y - 4, d], [x, y - 3.4, d], [x, y, d], [x - 0.6, y, d]);
            mb.quad([x, y - 3.4, d], [x + 0.6, y - 4, d], [x + 0.6, y, d], [x, y, d]);
            if (!lod) mb.sign('s', 23, x, y - 1, 0.09, 0.9, 0.9);
          });
      }
    S.face(wing, 'b').life(8);
    castleRoof(S, wing, keep, P);
    // moat, bridge, garden
    const z0 = q.z1 + 0.9,
      mz = Math.min(z0 + Math.min(4.6, P.F * 0.4), Z - 2.6),
      by = 3.6;
    for (const e of [-1, 1]) {
      const a = e < 0 ? { x0: q.x0 + 2.9, x1: c - g / 2 - 2.2 } : { x0: c + g / 2 + 2.2, x1: q.x1 - 2.9 };
      if (a.x1 - a.x0 > 3 && mz - z0 > 1.6) {
        S.pool(
          [
            [a.x0, mz],
            [a.x1, mz],
            [a.x1, z0 + 0.4],
            [a.x0, z0 + 0.4],
          ],
          { rim: 0xcfc8ba, hex: 0x62b8dc, h: 0.4 },
        );
      }
    }
    S.claim(c - by / 2, gate.z1, c + by / 2, Z);
    S.area(-X, -Z, X, Z, 'grass');
    S.area(c - by / 2, gate.z1 - 0.2, c + by / 2, Z, 'brick', 0xe3c4b0);
    S.area(-X, mz + 0.8, X, mz + 2.6, 'plaza');
    S.gates.push({ kind: 'steps', x0: c - by / 2, x1: c + by / 2, maxDepth: 2.8 });
    const a = { x0: -X + 1, x1: X - 1, z0: mz + 1, z1: Z - 1.3 };
    if (P.F > 13) for (const e of [-1, 1]) if (b.w > 40) fountain(S, c + e * (b.w * 0.22), (mz + 2.6 + Z) / 2, 2.3);
    if (lod < 2)
      for (const e of [-1, 1])
        for (let z = gate.z1 + 3; z < Z - 2; z += 4)
          S.put(c + e * (by / 2 + 0.6), z, 0.7, 0.7, (x, y) => prop(mb, 'lamp_iron', x, 0, y, e * HALF));
    S.grove(a, Math.round(b.w / 5), { kind: r.pick(['column', 'sakura', 'round']), h: [3, 5.4] });
    S.some(a, 8, 2.4, 1.1, (x, z) => prop(mb, 'flowerbed', x, 0, z), r);
    S.grove({ x0: -X + 0.6, x1: X - 0.6, z0: -Z + 0.6, z1: q.z0 - 0.4 }, 6, { kind: 'column' });
    S.people(a, 4);
    S.ground({ edge: 'hedge', border: r.pick(['stone', 'hedge', 'bars']), h: 1.1, kind: 'grass' });
  },
);

/** Garden on the roof of the castle's lower storeys: paths between hedged beds, trees, benches. */
function castleRoof(S, w, k, P) {
  const { mb, lod, r } = S,
    y = w.y1,
    z0 = k.z1 + 2,
    z1 = w.z1 - 2.2,
    D = z1 - z0;
  if (lod > 1 || D < 4) return;
  const n = Math.max(1, Math.round((w.x1 - w.x0 - 10) / 9)),
    m = D > 13 ? 2 : 1,
    c = r.pick(['sakura', 'round', 'column']);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const x0 = lerp(w.x0 + 4, w.x1 - 4, i / n) + 0.9,
        x1 = lerp(w.x0 + 4, w.x1 - 4, (i + 1) / n) - 0.9,
        a = lerp(z0, z1, j / m) + 0.7,
        e = lerp(z0, z1, (j + 1) / m) - 0.7,
        h = r.next();
      if (x1 - x0 < 1.5 || e - a < 1.2) continue;
      mb.use(0xe6dfd0, M.STONE).box(x0, y, a, x1, y + 0.45, e, 'xXzZ');
      strip(
        mb,
        [
          [x0 + 0.15, e - 0.15],
          [x1 - 0.15, e - 0.15],
          [x1 - 0.15, a + 0.15],
          [x0 + 0.15, a + 0.15],
        ],
        0.3,
        y + 0.45,
        y + 0.5,
        { closed: true },
      );
      mb.use(0x9dcf76, M.GRASS).box(x0 + 0.3, y + 0.42, a + 0.3, x1 - 0.3, y + 0.42, e - 0.3, 'Y');
      if (!lod || (i + j) % 3 === 0)
        yardTree(
          mb,
          mid({ x0, x1 }),
          y + 0.42,
          (a + e) / 2,
          3 + h * 2.2,
          { kind: c },
          new Rng(Math.floor(h * 1e9)),
          lod,
        );
      if (!lod)
        for (const s of [0.2, 0.8]) {
          mb.use([P.acc, 0xf7c6d6, 0xf2c84a][Math.floor(h * 9) % 3], M.LEAVES).box(
            lerp(x0, x1, s) - 0.6,
            y + 0.42,
            a + 0.6,
            lerp(x0, x1, s) + 0.6,
            y + 0.75,
            e - 0.6,
            'xXzZY',
          );
        }
    }
}

// ------------------------------------------------------------------------------------------------ hot spring bath and ryokan
const planOnsen = (b, r) => {
  const C = tone(b, r),
    { X, Z, up } = geo(b),
    n = b.floors,
    plaster = vary(r, r.pick([0xf4eee0, 0xf0e4cc, 0xf8f4ea, 0xe3c9a4]), 0.02),
    tile = vary(r, r.pick(TILES), 0.04),
    wood = r.pick([0x8f6a4a, 0xa87650, 0x7d5f45]),
    F = up ? 5.6 : clamp(b.d * r.f(0.16, 0.24), 3.8, 11),
    q = { x0: -X + r.f(1.6, 2.6), x1: X - r.f(1.6, 2.6), z0: -Z + r.f(1.8, 2.8), z1: Z - F },
    W = q.x1 - q.x0,
    D = q.z1 - q.z0,
    e = r.chance(0.5) ? 1 : -1,
    fh = 3.3,
    kd = n > 2 ? 'tier' : r.pick(['hall', 'tier', 'pair']);
  const w = clamp(W * r.f(0.55, 0.74), 12, 46),
    d = clamp(D * r.f(0.42, 0.56), 8, 17),
    m = { x0: e > 0 ? q.x0 : q.x1 - w, x1: e > 0 ? q.x0 + w : q.x1, z0: q.z1 - d, z1: q.z1 },
    vols = [],
    O = { hex: plaster, mats: { f: M.WOOD_LATTICE, l: M.PLASTER, r: M.PLASTER, b: M.WIN_SMALL }, bay: 3, floorH: fh };
  let y = 0;
  const up2 = { f: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL, b: M.WIN_DOUBLE };
  for (let i = 0; i < n; i++) {
    const k = i * 0.95,
      last = i === n - 1,
      v = {
        x0: m.x0 + k,
        x1: m.x1 - k,
        z0: m.z0 + k * 0.7,
        z1: m.z1 - k,
        y0: y,
        y1: y + (i ? fh : 3.7),
        on: i > 0,
        ...O,
        mats: i ? up2 : O.mats,
        top: {
          k: 'hip',
          rise: last ? clamp(d * 0.36, 2.6, 5) : 1.25,
          hex: tile,
          over: last ? 1 : 1.1,
          mat: M.ROOF_TILE,
        },
      };
    vols.push(v);
    y = v.y1 + (last ? 0 : 0.25);
    if (!last) v.skirt = true;
  }
  const wing = {
      x0: e > 0 ? m.x1 : q.x0 + 2,
      x1: e > 0 ? q.x1 - 2 : m.x0,
      z0: m.z0 - Math.min(3, D - d) + 0.6,
      z1: q.z1 - 2.6,
    },
    ww = wing.x1 - wing.x0;
  if (ww > 6)
    vols.push(
      vol(wing, 0, 3.3, {
        ...O,
        mats: { f: M.WIN_DOUBLE, l: M.PLASTER, r: M.PLASTER, b: M.WIN_SMALL },
        floorH: 3.3,
        wing: true,
        top: {
          k: 'gable',
          axis: 'x',
          rise: clamp((wing.z1 - wing.z0) * 0.3, 1.8, 3.6),
          hex: tile,
          over: 0.7,
          gable: plaster,
        },
      }),
    );
  const bz = m.z0 - 1.5,
    bath = { x0: m.x0 + w * 0.1, x1: m.x0 + w * 0.62, z0: q.z0, z1: bz - 0.6 };
  if (bath.z1 - bath.z0 > 6)
    vols.push(
      vol(bath, 0, 4.4, {
        ...O,
        hex: mixHex(plaster, wood, 0.2),
        mats: M.WIN_SMALL,
        floorH: 4.4,
        bath: true,
        top: { k: 'barrel', axis: 'x', rise: 2, hex: r.pick([0x8fb0b8, tile, 0xa9c4d8]), over: 0.4, wall: plaster },
      }),
    );
  const bt = vols.find((v) => v.bath),
    ch = r.f(12, 18),
    wv = vols.find((v) => v.wing),
    bx = (v, y0, y1) => [(v.x0 + v.x1) / 2, (v.z0 + v.z1) / 2, v.x1 - v.x0, v.z1 - v.z0, y0, y1],
    h2 = vols[n >> 1].y0,
    far =
      n > 2
        ? [bx(vols[0], 0, h2), bx(vols[n - 1], h2, vols[n - 1].y1 + 1.6), ...(wv ? [bx(wv, 0, 4.6)] : [])]
        : bt && n < 4
          ? farOf({ vols })
              .boxes.slice(0, 2)
              .concat([[e > 0 ? bt.x1 + 1.6 : bt.x0 - 1.2, bt.z0 + 1.4, 1.3, 1.3, 0, ch]])
          : undefined;
  return {
    ...C,
    boxes: far,
    ch,
    hex: plaster,
    roof: tile,
    wood,
    q,
    m,
    W,
    D,
    F,
    e,
    vols,
    n,
    d,
    w,
    fac: FAR.HOUSE,
    name: r.pick(['YUNOHANA', 'KAMOME YU', 'HOSHI NO YU', 'SHIOSAI', 'MINATO YU']),
    ink: r.pick([0x4a5a94, 0xb5483a, 0x3f7a68]),
  };
};
const drawOnsen = (S, P, mb, lod, b) => {
  const { r, X, Z } = S,
    { m, q, vols, n, e, w, wood, F } = P,
    v0 = vols[0],
    f = S.face(v0, 'f'),
    up = vols.slice(1, n),
    dx = w * r.f(0.38, 0.62);
  // karahafu porch over the entrance
  const pw = 5.4,
    pd = Math.min(3, F - 1),
    px = m.x0 + dx;
  S.claim(px - pw / 2 - 0.2, m.z1, px + pw / 2 + 0.2, m.z1 + pd + 0.4);
  if (lod < 2) {
    mb.use(wood, M.WOOD);
    for (const s of [-1, 1]) {
      mb.cbox(px + s * (pw / 2 - 0.3), 0, m.z1 + pd - 0.3, 0.26, 2.9, 0.26, 'xXzZ');
      if (!lod)
        (mb.use(0xcfc8ba, M.STONE).cbox(px + s * (pw / 2 - 0.3), 0, m.z1 + pd - 0.3, 0.5, 0.2, 0.5),
          mb.use(wood, M.WOOD));
    }
    mb.box(px - pw / 2, 2.62, m.z1 + pd - 0.42, px + pw / 2, 2.9, m.z1 + pd - 0.18, 'xXyYzZ');
    barrelRoof(
      mb,
      px - pw / 2,
      m.z1 + 0.02,
      px + pw / 2,
      m.z1 + pd,
      2.95,
      { axis: 'z', rise: 1.25, hex: P.roof, mat: M.ROOF_TILE, wall: P.hex, over: 0.35 },
      lod,
    );
    if (!lod) {
      mb.use(wood, M.WOOD).box(px - pw / 2 + 0.05, 2.9, m.z1 + 0.05, px + pw / 2 - 0.05, 2.9, m.z1 + pd - 0.05, 'y');
      at(mb, px, 0, m.z1 + pd + 0.02, 0, () => {
        mb.sign('h', 100, 0, 3.55, 0.03, 2.4, 0.6);
      });
      noren(mb, px - 1.5, px + 1.5, 2.55, m.z1 + pd - 0.05, { hex: P.ink, n: 5, h: 0.85 });
      for (const s of [-1, 1]) lantern(mb, px + s * (pw / 2 - 0.3), 2.5, m.z1 + pd + 0.12, 0.24, {});
    }
  }
  f.claim(dx - pw / 2 - 0.1, dx + pw / 2 + 0.1, 0, 3.7);
  f.claim(0, f.L, 3.25, 3.7);
  f.run(() => {
    if (!lod) door(mb, dx, 0.02, 0, 2.6, 2.3, { kind: 'lattice', hex: wood }, lod);
  });
  if (!lod) {
    for (const [v, s] of [[v0, 'f'], ...up.map((v) => [v, 'f'])]) {
      const k = S.face(v, s);
      mb.use(wood, M.WOOD);
      const c = Math.max(2, Math.round(k.L / 3));
      k.run(() => {
        mb.use(wood, M.WOOD);
        for (let i = 0; i <= c; i++) {
          const x = clamp((k.L * i) / c, 0.1, k.L - 0.1);
          if (Math.abs(x - dx) < 1.6 && v === v0) continue;
          mb.box(x - 0.09, v.y0, 0, x + 0.09, v.y1 - 0.42, 0.1, 'xXYZ');
        }
        if (v !== v0)
          railing(
            mb,
            [
              [0.1, 0.75],
              [k.L - 0.1, 0.75],
            ],
            v.y0 + 0.62,
            { kind: 'wood', h: 0.75, hex: wood },
            lod,
          );
      });
    }
  }
  for (const s of 'lr') {
    S.face(v0, s).row(Math.max(1, Math.round((m.z1 - m.z0) / 4)), 1, 1.1, 1.2, { trim: wood, sill: false });
    S.face(v0, s).life(2, { doors: 0 });
  }
  S.face(v0, 'b').life(5);
  const wg = vols.find((v) => v.wing),
    bt = vols.find((v) => v.bath);
  if (bt) {
    for (const s of 'lr') S.face(bt, s).life(2);
    if (!lod) {
      const c = mid(bt),
        z = (bt.z0 + bt.z1) / 2;
      mb.use(P.hex, M.PLASTER).cbox(c, 6, z, 4, 1.5, 1.6, 'xXzZ');
      mb.use(0x7f93a8, M.LOUVER);
      for (const s of [0, 1])
        at(mb, c, 0, z, s * Math.PI, () => mb.facade(-1.8, 0.84, 1.8, 0.84, 6.5, 7.3, M.LOUVER, 1.8, 0.8, 0x9fb0b8));
      gableRoof(mb, c - 2, z - 0.8, c + 2, z + 0.8, 7.5, 0.6, { hex: P.roof, gable: P.hex, over: 0.35 }, lod);
    }
  }
  // chimney with the mark of the bath
  if (bt && n < 4) {
    const cx = e > 0 ? bt.x1 + 1.6 : bt.x0 - 1.2,
      cz = bt.z0 + 1.4,
      h = P.ch,
      c = r.pick([0xcfd4d6, 0xd98b66, 0xe9ecee]);
    S.put(cx, cz, 1.7, 1.7, () => {
      mb.use(c, c === 0xd98b66 ? M.BRICK : M.CONCRETE).cyl(
        cx,
        lod > 1 ? -b.drop : 0,
        cz,
        0.75,
        h + (lod > 1 ? b.drop : 0),
        lod > 1 ? 4 : lod ? 6 : 14,
        { r1: 0.5 },
      );
      if (lod < 2)
        for (const s of [0, Math.PI])
          at(mb, cx, 0, cz, s, () => {
            mb.use(P.ink, M.PLAIN).box(
              -0.55,
              h * 0.45,
              lod ? 0.75 : 0.7,
              0.55,
              h * 0.45 + 3.9,
              lod ? 0.85 : 0.76,
              lod ? 'Z' : 'xXyYZ',
            );
            mb.sign('v', 80, 0, h * 0.45 + 1.95, lod ? 0.95 : 0.79, 0.94, 3.76);
          });
    });
  }
  // open air bath behind bamboo fence
  const g0 =
      e > 0
        ? { x0: (bt ? bt.x1 : m.x0) + (bt ? 3 : 1), x1: X - 1, z0: -Z + 1, z1: (wg ? wg.z0 : m.z0) - 1.6 }
        : { x0: -X + 1, x1: (bt ? bt.x0 : m.x1) - (bt ? 3 : 1), z0: -Z + 1, z1: (wg ? wg.z0 : m.z0) - 1.6 },
    gw = g0.x1 - g0.x0,
    gd = g0.z1 - g0.z0;
  if (gw > 7 && gd > 5) {
    S.area(g0.x0, g0.z0, g0.x1, g0.z1, 'gravel');
    const cx = mid(g0),
      cz = (g0.z0 + g0.z1) / 2,
      a = Math.min(gw / 2 - 1.6, 6),
      c = Math.min(gd / 2 - 1.5, 3.8),
      Q = oval(cx, cz, a, c, lod ? 10 : 18, 0.16, 1.2);
    S.pool(Q, { rim: 0xb9b4a8, hex: 0x9fdcd8, w: 0.4 });
    if (!lod)
      Q.forEach(([x, z], i) => {
        const h = hashOf(i, 3, b.seed);
        if (h > 0.25) {
          mb.use(h > 0.6 ? 0xa9aaa4 : 0xbdb8ac, M.STONE);
          at(mb, x, 0, z, h * 9, () => {
            mb.push().scale(1, 0.62 + h * 0.3, 0.8);
            mb.sphere(0, 0.12, 0, 0.4 + h * 0.28, 6, 4, { half: true });
            mb.pop();
          });
        }
      });
    S.grove(g0, 5, { kind: r.pick(['pine', 'round', 'pine']), h: [2.6, 4.4] });
    S.some(g0, 3, 0.9, 0.9, (x, z) => prop(mb, 'lamp_andon', x, 0, z), r);
    fence(
      mb,
      e > 0
        ? [
            [g0.x0 - 0.4, g0.z1 + 0.5],
            [g0.x1 + 0.35, g0.z1 + 0.5],
          ]
        : [
            [g0.x0 - 0.35, g0.z1 + 0.5],
            [g0.x1 + 0.4, g0.z1 + 0.5],
          ],
      0,
      { kind: 'bamboo', h: 2.1 },
      lod,
    );
  }
  // front: gravel garden, parking, lanterns
  const pk = b.w > 34 && F > 8 && !S.up;
  if (pk) {
    const a =
      e > 0
        ? { x0: Math.max(px + pw / 2 + 1.5, mid(m) + 2), x1: X - 0.8 }
        : { x0: -X + 0.8, x1: Math.min(px - pw / 2 - 1.5, mid(m) - 2) };
    S.area(a.x0, Z - 5.3, a.x1, Z, 'asphalt');
    S.direct(a.x0, a.x1, { fill: 0.6 });
  }
  S.area(px - 1.7, m.z1, px + 1.7, Z, 'stone');
  S.claim(px - 1.7, m.z1 + pd, px + 1.7, Z);
  S.steps(px, 3);
  const a = { x0: -X + 0.7, x1: X - 0.7, z0: q.z1 + 0.9, z1: Z - 0.5 };
  for (const s of [-1, 1]) S.put(px + s * 2.4, Z - 1, 0.9, 0.9, (x, z) => prop(mb, 'lamp_andon', x, 0, z));
  S.grove(a, Math.round(b.w / 6), { kind: r.pick(['pine', 'sakura', 'round']), h: [2.6, 4.6] });
  S.some(a, Math.round(b.w / 7), 1.9, 1.2, (x, z) => prop(mb, 'bush_a', x, 0, z), r);
  S.people(a, 3, ['person_yukata', 'person_kimono', 'person_yukata', 'person_tourist']);
  S.ground({ edge: 'none', border: r.pick(['plaster', 'bamboo', 'wood']), h: 1.9, kind: 'gravel', steps: 3 });
};
const spa = make(
  {
    id: 'ho_spa',
    zh: '海滨温泉汤屋',
    zones: { RESORT: 0.6, WATERFRONT: 0.12, COMMERCIAL: 0.06, HERITAGE: 0.03 },
    w: [20, 84],
    d: [22, 70],
    floors: [1, 3],
    floorH: 3.6,
  },
  planOnsen,
  drawOnsen,
);
const ryokan = make(
  {
    id: 'hu_ryokan',
    zh: '温泉旅馆',
    use: 'hotel',
    zones: {
      HERITAGE: 1.5,
      OLDTOWN: 1,
      RES_MID: 0.5,
      MIXED: 0.35,
      RESORT: 0.4,
      WATERFRONT: 0.25,
      COMMERCIAL: 0.12,
      CIVIC: 0.1,
    },
    w: [20, 70],
    d: [20, 60],
    floors: [2, 5],
    floorH: 3.5,
  },
  planOnsen,
  drawOnsen,
);

// ------------------------------------------------------------------------------------------------ cabins on the beach
const cabins = make(
  {
    id: 'ho_cabins',
    zh: '海滩小木屋',
    zones: { RESORT: 1, WATERFRONT: 0.03 },
    w: [18, 100],
    d: [18, 66],
    floors: [1, 2],
    floorH: 3.2,
    int: [0, 0.9],
  },
  (b, r) => {
    const C = tone(b, r),
      { X, Z, up } = geo(b),
      ku = Math.max(1, Math.sqrt((b.w * b.d) / 2600)),
      cx = Math.max(1, Math.floor((b.w - 1.5) / (r.f(9.2, 11.5) * ku))),
      F = up ? 4.6 : 2.4,
      cz = Math.max(1, Math.min(4, Math.floor((b.d - F) / (r.f(12.5, 15) * ku)))),
      sx = (b.w - 1.2) / cx,
      sz = (b.d - F - 0.6) / cz,
      kinds = r.pick([
        ['gable'],
        ['aframe'],
        ['hut'],
        ['shed', 'gable'],
        ['gable', 'gable', 'hut'],
        ['villa', 'shed'],
        ['gable', 'aframe'],
      ]),
      wood = r.pick([0xd3ae82, 0xe3cfae, 0xb98a5e]),
      cols = r.pick([
        [0xf8b8a8, 0xa8dcd6, 0xfbe3a0, 0xb8d4f2, 0xd6c4ea],
        [0xf8f4ea, 0xdff0f0],
        [0x8fd0c8, 0xf8f4ea, 0xf0a08a],
        [0xd3ae82, 0xe3cfae],
      ]),
      list = [],
      vols = [],
      path = cz > 1 || cx > 2;
    C.hex = cols[0];
    C.roof = r.pick([0xe3c48f, 0x7fb8c0, 0xe08a70, 0x9fb0c0, 0xc9a070]);
    for (let j = 0; j < cz; j++)
      for (let i = 0; i < cx; i++) {
        if (cx * cz > 3 && r.chance(0.1)) {
          r.next();
          r.next();
          r.next();
          r.next();
          r.next();
          continue;
        }
        const k = r.pick(kinds),
          w = clamp(sx - 3.6 - r.f(0, 1.6), 4.6, 8.4),
          d = clamp(sz - 7 - r.f(0, 1.4), 4.6, 9),
          x = -X + 0.6 + sx * (i + 0.5) + r.f(-0.3, 0.3),
          z = -Z + 0.6 + sz * j + 1.2 + d / 2,
          hex = r.pick(cols),
          hi = k === 'villa' || (b.floors > 1 && k !== 'hut' && k !== 'aframe' && r.chance(0.5)) ? 6 : 3.1,
          y = [0.9, 0.7, 1.1][(i + j) % 3];
        list.push({ k, x, z, w, d, hex, hi, y, i, j });
        if (k === 'hut' || k === 'aframe') continue;
        const rf =
          k === 'gable'
            ? { k: 'gable', axis: 'z', rise: w * 0.34, over: 0.55, hex: C.roof, gable: hex, mat: M.ROOF_METAL }
            : k === 'shed'
              ? { k: 'shed', high: 'f', rise: 1.2, over: 0.6, hex: C.roof, wall: hex }
              : { k: 'hip', rise: 1.9, over: 0.8, hex: C.roof };
        vols.push({
          x0: x - w / 2,
          x1: x + w / 2,
          z0: z - d / 2,
          z1: z + d / 2,
          y0: y,
          y1: y + hi,
          hex,
          roof: C.roof,
          mats: M.WOOD,
          top: rf,
          cab: list[list.length - 1],
          on: true,
        });
      }
    const B = list.map((c) => [c.x, c.z, c.w, c.d, 0, c.y + c.hi + (c.k === 'hut' || c.k === 'aframe' ? 1.6 : 1)]);
    return {
      ...C,
      list,
      vols,
      wood,
      sx,
      sz,
      path,
      F,
      fac: FAR.HOUSE,
      straw: kinds.includes('hut') || r.chance(0.4),
      boxes: B.length > 3 ? [0, B.length >> 1, B.length - 1].map((i) => B[i]) : B.length ? B : [[0, 0, 4, 4, 0, 3]],
    };
  },
  (S, P, mb, lod, b) => {
    const { r, X, Z } = S,
      { list, wood } = P,
      Y0 = -b.drop;
    if (P.path) {
      const x = Math.round(b.w / P.sx / 2) * P.sx - b.w / 2 + 0.6;
      P.lx = clamp(x, -X + 1.5, X - 1.5);
      S.area(P.lx - 1, -Z + 3, P.lx + 1, Z, 'wood', 0xe8d2b2);
      S.claim(P.lx - 1, -Z + 3, P.lx + 1, Z);
    }
    for (const c of list) {
      const { x, z, w, d, k, y, hex, hi } = c,
        zf = z + d / 2,
        D = 2.3,
        q = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: zf },
        v = S.vols.find((o) => o.cab === c);
      S.claim(q.x0 - 0.7, q.z0 - 0.6, q.x1 + 0.7, zf + D + 1.6);
      mb.use(mixHex(wood, 0x8f7a68, 0.25), M.WOOD);
      if (lod > 1) {
        if (k === 'aframe') {
          aframe(mb, q, y, w * 1.05, P.roof, hex, lod);
          continue;
        }
        const h = y + (k === 'hut' ? 2.6 : hi);
        mb.use(hex, M.WOOD).box(q.x0, Y0, q.z0, q.x1, h, zf, 'xXzZ');
        mb.use(k === 'hut' ? 0xe3c48f : P.roof, M.ROOF_SHINGLE).cyl(x, h, z, w * 0.82, k === 'hut' ? 3 : 1.9, 4, {
          r1: 0.1,
          cap: false,
          a0: Math.PI / 4,
          a1: Math.PI * 2.25,
        });
        continue;
      }
      // platform on posts, deck, stairs
      mb.box(q.x0 - 0.3, y - 0.22, q.z0 - 0.3, q.x1 + 0.3, y - 0.02, zf + D, lod ? 'xXYzZ' : 'xXyYzZ');
      if (!lod) {
        for (const i of [0, 0.5, 1])
          for (const j of [0, 0.5, 1])
            mb.cbox(lerp(q.x0 + 0.1, q.x1 - 0.1, i), 0, lerp(q.z0 + 0.1, zf + D - 0.3, j), 0.2, y - 0.22, 0.2, 'xXzZ');
        const sx = x + (c.i % 2 ? 1 : -1) * (w / 2 - 0.9);
        const sn = Math.max(2, Math.round((y - 0.2) / 0.18));
        straightStair(
          mb,
          sx,
          zf + D + sn * 0.29 + 0.02,
          0,
          y - 0.2,
          { n: sn, w: 1.2, hex: wood, mat: M.WOOD, rail: false, back: false },
          lod,
        );
        const L = [
            [q.x0 - 0.22, zf + 0.1],
            [q.x0 - 0.22, zf + D - 0.08],
            [q.x1 + 0.22, zf + D - 0.08],
            [q.x1 + 0.22, zf + 0.1],
          ],
          cut = sx - 0.75,
          end = sx + 0.75;
        railing(
          mb,
          [
            [q.x0 - 0.22, zf + D - 0.08],
            [cut, zf + D - 0.08],
          ].filter((p, i, a) => a[1][0] - a[0][0] > 0.4),
          y - 0.02,
          { kind: 'wood', h: 0.95, hex: 0xf4f1ea },
          lod,
        );
        if (q.x1 + 0.22 - end > 0.4)
          railing(
            mb,
            [
              [end, zf + D - 0.08],
              [q.x1 + 0.22, zf + D - 0.08],
            ],
            y - 0.02,
            { kind: 'wood', h: 0.95, hex: 0xf4f1ea },
            lod,
          );
      }
      if (k === 'hut') {
        const R = w * 0.48;
        mb.use(hex, M.WOOD).cyl(x, y - 0.02, z, R, 2.62, lod ? 8 : 16, { cap: false });
        mb.use(0xe3c48f, M.ROOF_SHINGLE).cyl(x, y + 2.4, z, R + 1.1, 3, lod ? 8 : 16, {
          r1: 0.12,
          cap: true,
          capBottom: true,
        });
        if (!lod) {
          mb.use(0xc9a868, M.ROOF_SHINGLE).cyl(x, y + 2.26, z, R + 1.16, 0.2, 16, {
            r1: R + 1.05,
            cap: false,
            capBottom: false,
          });
          at(mb, x, 0, z + R, 0, () => {
            mb.use(0xf4f1ea, M.PLAIN);
            sash(mb, -1.1, y + 0.02, 1.1, y + 2.15, 0.08, { nx: 2, t: 0.08, glass: 0xf6ead0 });
          });
          for (const s of [-1, 1])
            at(mb, x, 0, z, s * 1.35, () =>
              windowGeo(mb, 0, y + 0.95, R - 0.03, 0.9, 1, { kind: 'round', trim: 0xf4f1ea, sill: false }, lod),
            );
        }
      } else if (k === 'aframe') {
        aframe(mb, q, y - 0.02, w * 1.05, P.roof, hex, lod);
      } else {
        const f = S.face(v, 'f'),
          g = w / 2;
        f.win(g, y + 0.12, Math.min(w - 1.2, 3.2), 2.15, { kind: 'sliding', sill: false, trim: 0xf4f1ea });
        if (hi > 4) {
          f.win(g, y + 3.5, Math.min(w - 1.6, 2.8), 1.9, { kind: 'grid', trim: 0xf4f1ea });
        }
        for (const s of 'lr') {
          const h = S.face(v, s);
          h.row(d > 6 ? 2 : 1, y + 1, 1, 1.1, { trim: 0xf4f1ea, shutters: P.acc });
          if (hi > 4) h.row(1, y + 4, 1.1, 1.1, { trim: 0xf4f1ea });
        }
        const bk = S.face(v, 'b');
        bk.win(w * 0.3, y + 1.3, 0.8, 0.7, { trim: 0xf4f1ea });
        bk.put(w * 0.75, y + 1.5, 0.95, 0.7, 0.42, () => acUnit(mb, w * 0.75, y + 1.6, 0, {}, lod));
      }
      if (!lod) {
        const h = hashOf(c.i, c.j, b.seed);
        mb.use(h < 0.5 ? P.acc : 0xf8f4ea, M.PLAIN);
        const sx = x - (c.i % 2 ? 1 : -1) * (w / 2 - 0.7);
        mb.box(sx - 0.35, y - 0.02, zf + 0.9, sx + 0.35, y + 0.4, zf + 1.6, 'xXYzZ');
        surfboard(
          mb,
          q.x1 + 0.42,
          0,
          z + d * 0.1,
          [P.acc, P.acc2, 0xf2c84a, 0xf8f4ea][Math.floor(h * 40) % 4],
          h < 0.6 ? 2.1 : 2.5,
          -HALF,
        );
      }
    }
    const all = { x0: -X + 0.8, x1: X - 0.8, z0: -Z + 0.8, z1: Z - 1.2 },
      A = b.w * b.d;
    S.grove(all, clamp(Math.round(A / 95), 2, 22));
    S.beds(all, clamp(Math.round(A / 260), 1, 7), P.acc, P.straw);
    if (A > 700)
      S.some(
        all,
        1,
        3.4,
        3.4,
        (x, z) => {
          if (lod) return;
          mb.use(0xb9b4a8, M.STONE);
          strip(mb, oval(x, z, 0.75, 0.75, 9), 0.28, 0, 0.32, { closed: true });
          mb.use(0xf2a03c, M.EMISSIVE, 140).cyl(x, 0, z, 0.42, 0.55, 6, { r1: 0.05, cap: false });
          mb.use(wood, M.WOOD);
          for (const a of [0.4, 2.2, 3.9, 5.4])
            mb.cbox(x + Math.cos(a) * 1.35, 0, z + Math.sin(a) * 1.35, 0.42, 0.4, 0.42);
        },
        r,
      );
    if (lod > 1) S.vols.length = 0;
    S.people(all, 3, ['person_summergirl', 'person_child_boy', 'person_polo', 'person_tourist']);
    S.ground({
      edge: r.pick(['hedge', 'none']),
      border: r.pick(['hedge', 'picket', 'wood']),
      h: 1,
      kind: 'sand',
      hex: 0xefe2c0,
    });
  },
);
/** Tent shaped house: two roof planes down to the platform, glass front. */
function aframe(mb, q, y, h, roof, hex, lod) {
  const x = mid(q),
    z0 = q.z0 - 0.2,
    z1 = q.z1 + 0.8,
    a = q.x0 - 0.2,
    c = q.x1 + 0.2,
    t = [x, y + h],
    N = 0.16;
  mb.use(roof, M.ROOF_METAL);
  mb.quad([a, y, z0], [a, y, z1], [t[0], t[1], z1], [t[0], t[1], z0]);
  mb.quad([c, y, z1], [c, y, z0], [t[0], t[1], z0], [t[0], t[1], z1]);
  if (lod < 2) {
    mb.use(mixHex(roof, 0xffffff, 0.4), M.PLAIN);
    const i = a + N * 1.4,
      k = c - N * 1.4,
      u = t[1] - N * 2.4;
    mb.quad([i, y, z1], [i, y, z0], [x, u, z0], [x, u, z1]);
    mb.quad([k, y, z0], [k, y, z1], [x, u, z1], [x, u, z0]);
    for (const [z, s] of [
      [z1, 1],
      [z0, -1],
    ])
      for (const p of [a, k]) {
        const L =
            p === a
              ? [
                  [a, y],
                  [i, y],
                  [x, u],
                  [x, t[1]],
                ]
              : [
                  [k, y],
                  [c, y],
                  [x, t[1]],
                  [x, u],
                ],
          Q = L.map((v) => [v[0], v[1], z]);
        mb.quad(...(s > 0 ? Q : Q.reverse()));
      }
  }
  const G = 0.32,
    A = a + G,
    C = c - G,
    T = t[1] - G * 2.2;
  mb.use(hex, M.WOOD).tri([C, y, q.z0], [A, y, q.z0], [x, T, q.z0]);
  if (lod) {
    mb.use(0xb5d8e8, M.GLASS).tri([A, y, q.z1], [C, y, q.z1], [x, T, q.z1]);
    return;
  }
  mb.use(hex, M.WOOD).tri([A, y, q.z1], [C, y, q.z1], [x, T, q.z1]);
  const w = (c - a) * 0.3;
  at(mb, x, 0, q.z1, 0, () => {
    sash(mb, -w, y + 0.05, w, y + 2.1, 0.07, { nx: 2, t: 0.08, glass: 0xf6ead0, hex: 0xf4f1ea });
    mb.use(0xf4f1ea, M.PLAIN).box(-w - 0.1, y + 2.12, 0, w + 0.1, y + 2.24, 0.12, 'xXyYZ');
    const u = h - 3;
    if (u > 1)
      windowGeo(mb, 0, y + 2.6, 0, w * 0.9, Math.min(1.1, u * 0.7), { kind: 'fixed', trim: 0xf4f1ea, sill: false }, 0);
  });
}
/** Surfboard standing upright against something behind it. */
function surfboard(mb, x, y, z, hex, h = 2.2, yaw = 0) {
  at(mb, x, y, z, yaw, () => {
    const n = 9,
      w = 0.27,
      L = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      L.push([w * Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.08)) ** 0.6, 0.04 + t * h, -0.16 * t]);
    }
    mb.use(hex, M.PLAIN);
    for (let i = 0; i < n; i++) {
      const [p, u, s] = L[i],
        [q, v, t] = L[i + 1];
      mb.quad([-p, u, s], [p, u, s], [q, v, t], [-q, v, t]);
      mb.quad([p, u, s - 0.05], [-p, u, s - 0.05], [-q, v, t - 0.05], [q, v, t - 0.05]);
    }
    mb.use(0xf8f4ea, M.PLAIN);
    mb.quad(
      [-0.03, L[1][1], L[1][2] + 0.03],
      [0.03, L[1][1], L[1][2] + 0.03],
      [0.03, L[n - 1][1], L[n - 1][2] + 0.03],
      [-0.03, L[n - 1][1], L[n - 1][2] + 0.03],
    );
  });
}

// ------------------------------------------------------------------------------------------------ restaurant pavilion
/** Smooth two sided surface over a grid: at(i, j) -> [x, y, z], i to the right and j to the front when seen from above. top and under are [hex, mat] or a function of the cell. */
function grid(mb, m, n, at, top, under, th = 0.14) {
  const P = Array.from({ length: m + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => at(i / m, j / n))),
    N = P.map((l) => l.map(() => [0, 0, 0])),
    T = [],
    loop = Math.hypot(P[0][n][0] - P[m][n][0], P[0][n][2] - P[m][n][2]) < 1e-6;
  for (let i = 0; i < m; i++)
    for (let j = 0; j < n; j++)
      for (const t of [
        [
          [i, j + 1],
          [i + 1, j + 1],
          [i + 1, j],
        ],
        [
          [i, j + 1],
          [i + 1, j],
          [i, j],
        ],
      ]) {
        const [a, b, c] = t.map(([p, q]) => P[p][q]),
          u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
          v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
          k = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        if (Math.hypot(...k) < 1e-4) continue;
        T.push([t, i, j]);
        for (const [p, q] of t) for (let e = 0; e < 3; e++) N[p][q][e] += k[e];
      }
  if (loop) for (let j = 0; j <= n; j++) for (let e = 0; e < 3; e++) N[0][j][e] = N[m][j][e] = N[0][j][e] + N[m][j][e];
  const hub = P.every((l) => Math.hypot(l[0][0] - P[0][0][0], l[0][2] - P[0][0][2]) < 1e-6);
  if (hub) {
    const h = [0, 1, 2].map((e) => N.reduce((q, l) => q + l[0][e], 0));
    for (const l of N) l[0] = h;
  }
  const put = (s, dy, list) => {
    const ix = list.map(([p, q]) => {
      const [x, y, z] = P[p][q],
        k = N[p][q],
        l = Math.hypot(...k) || 1;
      return mb.v(x, y - dy, z, (s * k[0]) / l, (s * k[1]) / l, (s * k[2]) / l, x, z);
    });
    mb.i3(...ix);
  };
  for (const [t, i, j] of T) {
    mb.use(...(typeof top === 'function' ? top(i, j) : top));
    put(1, 0, t);
    if (under) {
      mb.use(...under);
      put(-1, th, [t[0], t[2], t[1]]);
    }
  }
}
const pavilion = make(
  {
    id: 'ho_pavilion',
    zh: '海景餐厅亭',
    zones: { RESORT: 0.7, WATERFRONT: 0.15 },
    w: [18, 100],
    d: [18, 60],
    floors: [1, 2],
    floorH: 4.4,
  },
  (b, r) => {
    const C = tone(b, r),
      { X, Z, up } = geo(b),
      kd = r.pick(['fold', 'cone', 'deck', 'fold', 'pagoda']),
      F = up ? 6 : clamp(b.d * 0.25, 4, 13),
      rz = clamp((b.d - F - 5.4) / 2, 4, 11.5),
      rx = clamp(X - 3.4, 4.5, rz * r.f(1.05, 1.45)),
      free = X - rx - 3.2,
      e = r.chance(0.5) ? 1 : -1,
      x = free > 3 ? e * free * r.f(0.5, 1) : 0,
      z = -Z + 2.8 + rz,
      h = kd === 'deck' ? 4 : 3.8,
      two = b.floors > 1,
      H = h + (two ? 3.6 : 0),
      roof = (C.roof =
        kd === 'cone' ? 0xe3c48f : kd === 'pagoda' ? r.pick(TILES) : r.pick([0xf8f4ea, C.acc, 0xf0ebe0]));
    const kw = Math.min(rx * 1.5, 9);
    return {
      ...C,
      kd,
      rx,
      rz,
      x,
      z,
      h,
      H,
      two,
      e,
      F,
      petals: r.i(5, 8),
      roof,
      vols: [],
      name: r.pick(['UMI', 'KAMOME', 'SEASIDE GRILL', 'LA MAREA', 'BISTRO SORA', 'NAMI', 'CORAL DINER']),
      rail: r.pick(['wood', 'bars', 'glass']),
      fac: FAR.RIBBON,
      kw,
      boxes: [
        [x, z, rx * 1.8, rz * 1.8, 0, H],
        [x, z, rx * 1.2, rz * 1.2, H, H + (kd === 'cone' ? 4 : 1.6)],
      ],
    };
  },
  (S, P, mb, lod, b) => {
    const { r, X, Z } = S,
      { kd, rx, rz, x, z, h, H, two } = P,
      N = lod > 1 ? 8 : lod ? 12 : 24,
      base = lod > 1 ? -b.drop : 0,
      y0 = 0.45,
      el = (k, n = N, g = 0) =>
        Array.from({ length: n + 1 }, (_, i) => {
          const u = -Math.PI + (i / n) * TAU;
          return [x + Math.sin(u) * (rx * k + g), z + Math.cos(u) * (rz * k + g)];
        }),
      T = z + rz + 2.6;
    S.claim(x - rx - 2.8, z - rz - 2.4, x + rx + 2.8, z + rz + 2.8);
    if (lod < 2) {
      const t = el(1, N, 2.4),
        D = t.slice(0, -1);
      mb.use(0xe3cfae, M.WOOD).prism(D, 0, y0, { top: false, sideMat: M.STONE, sideHex: 0xd9d0c0 });
      mb.use(0xe8d2b2, M.WOOD).poly(D, y0);
      if (!lod) {
        const c = Math.round(N * 0.06),
          a = t.slice(N / 2 + c + 1),
          q = t.slice(0, N / 2 - c);
        railing(
          mb,
          a.map(([p, s]) => [lerp(p, x, 0.012), lerp(s, z, 0.012)]),
          y0,
          { kind: P.rail === 'wood' ? 'wood' : P.rail, h: 1, hex: 0xf4f1ea },
          lod,
        );
        railing(
          mb,
          q.map(([p, s]) => [lerp(p, x, 0.012), lerp(s, z, 0.012)]),
          y0,
          { kind: P.rail === 'wood' ? 'wood' : P.rail, h: 1, hex: 0xf4f1ea },
          lod,
        );
        straightStair(
          mb,
          x,
          T + 0.25,
          0,
          y0 - 0.15,
          { n: 2, w: Math.min(3.4, rx * 0.5), hex: 0xd9d0c0, rail: false, back: false },
          lod,
        );
        for (let i = 0; i < 14; i++) {
          const u = lerp(-2.3, 2.3, (i + 0.5) / 14);
          if (Math.abs(u) < 0.34) continue;
          const px = x + Math.sin(u) * (rx + 1.35),
            pz = z + Math.cos(u) * (rz + 1.35);
          if (i % 2) {
            mb.use(0xf4f1ea, M.PLAIN).cyl(px, y0, pz, 0.04, 0.7, 5, { cap: false });
            mb.cyl(px, y0 + 0.7, pz, 0.42, 0.04, 9, { capBottom: true });
            mb.use(P.acc, M.PLAIN);
            for (const s of [-1, 1])
              mb.cbox(px + Math.cos(u) * s * 0.72, y0, pz - Math.sin(u) * s * 0.72, 0.4, 0.46, 0.4);
          } else if (kd === 'deck') umbrella(mb, px, y0, pz, 0.95, i % 4 ? P.acc : 0xf8f4ea, 0);
        }
      }
    }
    const g = lod < 2 ? y0 : base;
    wallPath(mb, el(1), g, h, M.STORE_GLASS, 2.6, h, mixHex(P.hex, 0xffffff, 0.4));
    if (!lod) {
      mb.use(kd === 'pagoda' || kd === 'cone' ? 0x8f6a4a : 0xf4f1ea, M.WOOD);
      for (const [p, q] of el(1, 12, 0.12).slice(1)) mb.cyl(p, y0, q, 0.13, h - y0, 6, { cap: false });
      const hx = Math.min(1.1, rx * 0.2);
      at(mb, x, 0, z + rz + 0.13, 0, () => {
        mb.use(0xf4f1ea, M.PLAIN).box(-hx - 0.15, y0, -0.1, hx + 0.15, y0 + 2.6, 0.12, 'xXYZ');
        for (const s of [0, 1])
          sash(mb, (s - 1) * hx, y0 + 0.02, s * hx, y0 + 2.4, 0.14, { t: 0.08, rec: 0.03, glass: 0xf6ead0 });
      });
    }
    if (two) {
      const o = el(1, N, 1.2).slice(0, -1);
      mb.use(mixHex(P.hex, 0xffffff, 0.3), M.PLASTER).prism(o, h, h + 0.35, { top: true, bottom: lod < 2 });
      if (!lod) railing(mb, el(1, N, 1.05).slice(0, -1), h + 0.35, { kind: 'glass', h: 1, closed: true }, lod);
      wallPath(mb, el(0.82), h + 0.35, H, M.STORE_GLASS, 2.6, H - h, P.hex);
    }
    const k = two ? 0.82 : 1,
      over = lod > 1 ? 0.8 : 1.6,
      m = N,
      polar = (rise, fold, n = 3) =>
        grid(
          mb,
          m * (fold && lod < 2 ? 2 : 1),
          n,
          (i, j) => {
            const u = -Math.PI + i * TAU,
              R = j,
              a = fold ? (Math.cos(u * P.petals) + 1) / 2 : 0;
            return [
              x + Math.sin(u) * (rx * k + over + a * 0.7) * R,
              H + 0.16 + (fold ? 2.3 - 2.1 * R * R + a * rise * R ** 3 : rise * (1 - R) ** 1.25 - 0.55 * R),
              z + Math.cos(u) * (rz * k + over + a * 0.7) * R,
            ];
          },
          kd === 'fold' && P.roof !== 0xf8f4ea && P.roof !== 0xf0ebe0
            ? (i) => [
                Math.round((i / m / (lod < 2 ? 2 : 1)) * P.petals + 0.5) % 2
                  ? mixHex(P.roof, 0xffffff, 0.25)
                  : 0xf8f4ea,
                M.PLASTER,
              ]
            : [P.roof, kd === 'cone' ? M.ROOF_SHINGLE : kd === 'pagoda' ? M.ROOF_TILE : M.PLASTER],
          lod < 2 ? [0xe8d2b2, M.WOOD] : null,
        );
    if (kd === 'fold') {
      polar(3.3, true, lod > 1 ? 2 : lod ? 3 : 6);
      wallPath(mb, el(k, N, -0.05), H - 0.02, H + 0.55, M.GLASS, 3, 1, 0xb5d8e8);
    } else if (kd === 'cone') {
      polar(Math.min(rx, rz) * 0.75, false, lod > 1 ? 1 : 4);
      if (!lod) mb.use(0xb98a5e, M.WOOD).cyl(x, H + Math.min(rx, rz) * 0.7, z, 0.35, 0.8, 8, { r1: 0.12 });
    } else if (kd === 'pagoda') {
      polar(2.6, false, lod > 1 ? 1 : 4);
      const s = el(k * 0.5);
      wallPath(mb, s, H + 1, H + 2.7, M.WOOD_LATTICE, 2, 1.7, P.hex);
      const t = H + 2.6,
        q = { rx: rx * k * 0.5 + 1, rz: rz * k * 0.5 + 1 };
      grid(
        mb,
        m,
        lod > 1 ? 1 : 4,
        (i, j) => {
          const u = -Math.PI + i * TAU;
          return [x + Math.sin(u) * q.rx * j, t + 2.6 * (1 - j) ** 1.3, z + Math.cos(u) * q.rz * j];
        },
        [P.roof, M.ROOF_TILE],
        lod < 2 ? [0x8f6a4a, M.WOOD] : null,
      );
      if (!lod) roofRod(mb, x, t + 2.5, z);
    } else {
      const o = el(k, N, over).slice(0, -1),
        y = H + 0.4;
      mb.use(P.hex, M.PLASTER).prism(o, H, y, { top: true, topHex: 0xe8d2b2, topMat: M.WOOD, bottom: lod < 2 });
      if (lod < 2) {
        if (!lod) railing(mb, el(k, N, over - 0.15).slice(0, -1), y, { kind: 'glass', h: 1, closed: true }, lod);
        const s = Math.min(rx, rz) * k;
        for (let i = 0; i < 7; i++) {
          const a = i * 0.9 + 0.4;
          umbrella(mb, x + Math.cos(a) * s * 0.74, y, z + Math.sin(a) * s * 0.74, 1.15, i % 2 ? P.acc : 0xf8f4ea, lod);
        }
        mb.use(P.acc2, M.WOOD).cyl(x, y, z, 1.7, 1.1, lod ? 6 : 14);
        mb.use(0xe3c48f, M.ROOF_SHINGLE).cyl(x, y + 2.5, z, 2.5, 1.3, lod ? 6 : 14, {
          r1: 0.05,
          cap: false,
          capBottom: true,
        });
        if (!lod) {
          mb.use(0x8f6a4a, M.WOOD).cyl(x, y + 1.1, z, 0.12, 1.5, 6, { cap: false });
        }
      }
    }
    // name at the path, garden, cars
    const sx = clamp(x + rx * 0.5 + 2.4, -X + 3, X - 3),
      sh = 0.7,
      sl = wordLen(P.name, sh);
    S.put(clamp(sx, -X + sl / 2 + 0.6, X - sl / 2 - 0.6), Z - 1.7, sl + 0.6, 0.6, (px, pz) => {
      if (lod > 1) return;
      mb.use(0xe3ddd0, M.STONE).cbox(px, 0, pz, sl + 0.5, 0.5, 0.4);
      word(mb, P.name, px, 0.58, pz + 0.05, sh, { hex: P.acc, back: true, p: 60 });
    });
    S.area(x - 1.8, T, x + 1.8, Z, 'paving');
    S.claim(x - 1.8, T, x + 1.8, Z);
    S.steps(x, 2.4);
    const wide = [
        { x0: -X + 0.6, x1: x - rx - 3.4 },
        { x0: x + rx + 3.4, x1: X - 0.6 },
      ].sort((p, q) => q.x1 - q.x0 - p.x1 + p.x0)[0],
      ww = wide.x1 - wide.x0;
    if (ww > 9.5) {
      const s = wide.x0 < 0 && wide.x1 < x ? 'l' : 'r',
        ln = bands(ww).lanes[0];
      S.area(wide.x0 - 0.6, -Z, wide.x1, Z, 'asphalt');
      S.drive(s === 'r' ? wide.x1 - (ln[0] + ln[1]) / 2 : wide.x0 + (ln[0] + ln[1]) / 2, 5);
      S.park({ ...wide, z0: -Z + 0.7, z1: Z - (S.up ? Math.max(1.3, S.rd) : 1.3) }, s, { fill: 0.6 });
    }
    const all = { x0: -X + 0.8, x1: X - 0.8, z0: -Z + 0.8, z1: Z - 1.3 };
    S.grove(all, clamp(Math.round((b.w * b.d) / 130), 3, 16), { kind: P.sea ? 'palm' : r.pick(['round', 'sakura']) });
    S.some(all, 5, 2.4, 1.1, (px, pz) => prop(mb, 'flowerbed', px, 0, pz), r);
    S.people({ x0: x - 2, x1: x + 2, z0: T, z1: Z }, 0);
    S.ground({ edge: 'bed', border: r.pick(['hedge', 'wood']), h: 1, kind: 'grass', trees: 0.3 });
  },
);

// ------------------------------------------------------------------------------------------------ surf shops along a boardwalk
const surf = make(
  {
    id: 'ho_surf',
    zh: '冲浪小店街',
    zones: { RESORT: 0.8, WATERFRONT: 0.12 },
    w: [18, 100],
    d: [18, 44],
    floors: [1, 3],
    floorH: 3.5,
  },
  (b, r) => {
    const C = tone(b, r),
      { X, Z, up } = geo(b),
      F = Math.max(up ? 5 : 4.6, b.d * r.f(0.26, 0.36)),
      W = b.w - 1.6,
      n = clamp(Math.round(W / (r.f(6, 8.4) * Math.max(1, W / 54))), 2, 10),
      cut = [0],
      cols = r.shuffle
        ? r.shuffle([0xf7b8a4, 0x9fdcd4, 0xfbe39a, 0xb4d2f2, 0xf8f4ea, 0xd4c2ea, 0xf0917a, 0x6fc4c0])
        : [0xf7b8a4, 0x9fdcd4, 0xfbe39a, 0xb4d2f2, 0xf8f4ea, 0xd4c2ea, 0xf0917a, 0x6fc4c0],
      k0 = r.i(0, 7),
      vols = [],
      shops = [];
    for (let i = 0; i < n; i++) cut.push(cut[i] + r.f(0.8, 1.25));
    const tot = cut[n],
      D = b.d - F - 1.8;
    for (let i = 0; i < n; i++) {
      const x0 = -X + 0.8 + (W * cut[i]) / tot,
        x1 = -X + 0.8 + (W * cut[i + 1]) / tot,
        hex = vary(r, cols[(k0 + i * 3) % 8], 0.03),
        fl = clamp(b.floors - r.i(0, 1), 1, 3),
        z1 = Z - F + ((i * 2 + k0) % 3) * 0.45,
        d = clamp(D * r.f(0.72, 1), 7, 15),
        h = 3.6 + (fl - 1) * 3.1,
        top = r.pick(['false', 'gable', 'shed', 'crown', 'gable', 'false']),
        gap = r.chance(0.35) && i ? 1.2 : 0.05 * (i % 2),
        v = {
          x0: x0 + gap,
          x1,
          z0: Math.round((z1 - d) / 0.4) * 0.4 + (i % 2) * 0.2,
          z1,
          y0: 0,
          y1: h,
          hex,
          roof: C.roof,
          mats: { f: -1, l: M.WOOD, r: M.WOOD, b: M.WOOD },
        };
      if (top === 'gable')
        v.top = {
          k: 'gable',
          axis: 'z',
          rise: clamp((x1 - x0) * 0.3, 1.4, 2.8),
          over: 0.03,
          hex: r.pick([C.acc, 0x7fb8c0, 0xb9a890, 0xe08a70]),
          gable: hex,
          mat: M.ROOF_METAL,
        };
      else if (top === 'shed')
        v.top = { k: 'shed', high: 'f', rise: 1.1, over: 0.03, hex: r.pick([0x9fb4c4, C.acc]), wall: hex };
      else v.edge = { kind: 'plain', h: 0.5 };
      vols.push(v);
      shops.push({
        v,
        top,
        fl,
        i,
        t: r.pick([
          'SURF',
          'DIVE',
          'WAVE',
          'BIKE',
          'JUICE',
          'COFFEE',
          'GRILL',
          'ICE CREAM',
          'KAYAK',
          'SUNNY',
          'ALOHA',
          'GELATO',
        ]),
        u: r.next(),
        g: r.i(0, 5),
      });
    }
    C.hex = vols[0].hex;
    return { ...C, vols, shops, F, n, fac: FAR.HOUSE };
  },
  (S, P, mb, lod, b) => {
    const { r, X, Z } = S,
      { shops, F } = P,
      zMin = Math.max(...P.vols.map((v) => v.z1)),
      bw = zMin + 2.6;
    for (const s of shops) {
      const { v, top, fl } = s,
        f = S.face(v, 'f'),
        L = f.L,
        q = new Rng(r.uint()),
        h = 3.6;
      if (lod > 1)
        f.run(() => {
          mb.facade(0, 0, L, 0, -b.drop, h, M.SHOPFRONT, 4, h, v.hex);
          if (v.y1 > h) mb.facade(0, 0, L, 0, h, v.y1, M.WIN_DOUBLE, 3, 3.1, v.hex);
        });
      else
        f.run(() => {
          shopFront(
            mb,
            0,
            L,
            0,
            0,
            h,
            {
              hex: v.hex,
              kind: ['cafe', 'open', 'glass', 'glass', 'cafe', 'open'][s.g],
              group: s.g % 2 ? 'shop' : 'food',
              goods: s.g === 2 || s.g === 3 ? 'boxes' : undefined,
              awning: ['slope', 'barrel', 'slope', 'flat', false, 'slope'][s.g],
              accent: [P.acc, P.acc2, 0xf0806a][s.i % 3],
              front: 1.1,
              slot: [15, 9, 57, 22, 34, 3, 16, 23][(s.i * 3 + s.g) % 8],
            },
            q,
            lod,
          );
          if (v.y1 > h) mb.use(v.hex, M.WOOD).box(0, h, 0, L, v.y1, 0, 'Z');
        });
      f.claim(0, L, 0, h + 0.25);
      S.claim(v.x0, v.z1, v.x1, v.z1 + 1.1);
      for (let k = 1; k < fl; k++)
        f.row(Math.max(1, Math.round(L / 3)), h + (k - 1) * 3.1 + 0.95, 1.3, 1.4, {
          trim: 0xf8f4ea,
          kind: s.g % 2 ? 'grid' : 'sliding',
          flowers: s.g === 1 ? 0xf2a9c0 : undefined,
        });
      if (top === 'false' || top === 'crown') {
        const H = v.y1 + (top === 'crown' ? 2 : 1.9),
          z = v.z1 - 0.12;
        if (lod < 2) {
          mb.use(v.hex, M.WOOD);
          at(mb, v.x0, 0, z, 0, () => {
            const p =
                top === 'false'
                  ? [
                      [0.1, v.y1 + 0.5],
                      [L - 0.1, v.y1 + 0.5],
                      [L - 0.1, H - 0.7],
                      [L * 0.78, H - 0.7],
                      [L * 0.78, H],
                      [L * 0.22, H],
                      [L * 0.22, H - 0.7],
                      [0.1, H - 0.7],
                    ]
                  : [
                      [0.1, v.y1 + 0.5],
                      [L - 0.1, v.y1 + 0.5],
                      ...Array.from({ length: 9 }, (_, i) => [
                        L / 2 + Math.cos((i / 8) * Math.PI) * (L / 2 - 0.1),
                        v.y1 + 0.9 + Math.sin((i / 8) * Math.PI) * 1.5,
                      ]),
                    ],
              c = [L / 2, v.y1 + 0.6];
            for (let i = 0; i < p.length; i++) {
              const a = p[i],
                e = p[(i + 1) % p.length];
              if (i) {
                mb.tri([...c, 0], [...a, 0], [...e, 0]);
                if (!lod) mb.tri([...c, -0.14], [...e, -0.14], [...a, -0.14]);
              } else {
                mb.tri([...c, 0], [...a, 0], [...e, 0]);
                if (!lod) mb.tri([...c, -0.14], [...e, -0.14], [...a, -0.14]);
              }
              if (i && !lod) mb.quad([...e, 0], [...a, 0], [...a, -0.14], [...e, -0.14]);
            }
            const wh = Math.min(0.75, (L * 0.52) / wordLen(s.t, 1));
            if (!lod)
              word(mb, s.t, L / 2, v.y1 + 0.95, lod ? 0.12 : 0.06, wh, { hex: s.i % 2 ? 0xf8f4ea : P.acc, p: 70 });
          });
        }
      } else if (v.top.k === 'gable' && !lod)
        f.run(() => {
          const wh = Math.min(0.5, (L * 0.45) / wordLen(s.t, 1));
          word(mb, s.t, L / 2, v.y1 + 0.18, 0.06, wh, { hex: 0xf8f4ea, p: 70 });
        });
      if (!lod && s.u < 0.5) {
        const n = 3,
          a = v.x0 + (s.u < 0.25 ? 0.35 : L - 0.35 - n * 0.6);
        for (let i = 0; i < n; i++)
          surfboard(
            mb,
            a + 0.3 + i * 0.6,
            0.02,
            v.z1 + 0.55,
            [P.acc, 0xf8f4ea, P.acc2, 0xf2c84a, 0x6fc4c0][(i + s.i) % 5],
            1.9 + ((i * 7 + s.i) % 3) * 0.2,
          );
      }
      S.face(v, 'b').life(4);
      for (const e of 'lr') S.face(v, e).life(2, { doors: 0 });
      if (!v.top) flat(S, v, { density: 0.4, house: false, home: false });
    }
    // roof landmark, boardwalk, sand
    const big = shops.find((s) => !s.v.top && s.v.x1 - s.v.x0 > 5);
    if (big && lod < 2) {
      const v = big.v,
        x = mid(v),
        z = v.z1 - 2.4;
      at(mb, x, v.y1, z, 0.25, () => {
        mb.use(0x8b99a8, M.PLAIN).cbox(0, 0, -0.35, 0.2, 2.6, 0.2, 'xXzZ');
        surfboard(mb, 0, 0.8, 0.35, P.acc, 5.2);
      });
    }
    S.area(-X, zMin - 1.4, X, bw, 'wood', 0xe8d2b2);
    for (const v of P.vols) if (v.z1 < zMin - 0.05) S.area(v.x0, v.z1, v.x1, zMin, 'wood', 0xe8d2b2);
    const a = { x0: -X + 0.8, x1: X - 0.8, z0: bw + 0.4, z1: Z - 1.2 },
      D = a.z1 - a.z0;
    if (D > 2.6 && b.w > 26 && !S.up)
      S.put(r.f(-X + 5, X - 5), bw + 1.6, 6.2, 2.4, (x, z) => prop(mb, 'truck_food', x, 0, z, HALF));
    if (D > 3)
      S.some(
        a,
        clamp(Math.round(b.w / 14), 1, 4),
        3.4,
        2.4,
        (x, z) => {
          umbrella(mb, x, 0, z, 1.15, r.pick([P.acc, 0xf8f4ea, P.acc2]), lod);
          if (lod) return;
          mb.use(0xd3ae82, M.WOOD).cbox(x, 0.66, z, 1.5, 0.08, 0.8, 'xXyYzZ');
          for (const s of [-1, 1]) mb.cbox(x, 0.36, z + s * 0.8, 1.5, 0.08, 0.32, 'xXyYzZ');
          mb.cbox(x, 0, z, 0.9, 0.66, 0.1, 'xXzZ');
          for (const s of [-1, 1])
            for (const e of [-0.55, 0.55]) mb.cbox(x + e, 0, z + s * 0.8, 0.08, 0.36, 0.28, 'xXzZ');
        },
        r,
      );
    S.some(a, 2, 1.8, 0.7, (x, z) => prop(mb, 'bench_stone', x, 0, z), r);
    S.grove(a, Math.round(b.w / 8));
    S.people({ x0: -X + 1, x1: X - 1, z0: zMin + 1.2, z1: Z - 0.6 }, 4, [
      'person_summergirl',
      'person_youth',
      'person_child_red',
      'person_polo',
      'person_tourist',
    ]);
    S.ground({ edge: 'none', border: 'none', kind: 'sand', hex: 0xefe2c0 });
  },
);

// ------------------------------------------------------------------------------------------------ outlet mall: a shopping street of its own
/** Plain shop window between two piers, cheap enough for a whole street of them. */
function miniShop(mb, x0, x1, h, hex, slot, acc, door = 1) {
  const a = x0 + 0.35,
    b = x1 - 0.35,
    t = 2.85,
    d = door > 0 ? b - 1.1 : a + 1.1,
    g = door > 0 ? [a, d - 0.1] : [d + 0.1, b],
    e = door > 0 ? [d, b] : [a, d];
  mb.use(hex, M.PLASTER)
    .box(x0, 0, 0, a, h, 0, 'Z')
    .box(b, 0, 0, x1, h, 0, 'Z')
    .box(a, t, 0, b, h, 0, 'Z')
    .box(g[0], 0, 0, g[1], 0.45, 0, 'Z');
  mb.use(0x55657e, M.PLAIN)
    .box(a, 0.02, -0.02, b, t, -0.3, 'z')
    .box(Math.min(g[1], e[1]), 0.02, -0.28, Math.max(g[0], e[0]), t, 0.03, 'xXZ');
  mb.quad([a, 0, -0.3], [a, 0, 0], [a, t, 0], [a, t, -0.3]);
  mb.quad([b, 0, 0], [b, 0, -0.3], [b, t, -0.3], [b, t, 0]);
  mb.facade(g[0], -0.22, g[1], -0.22, 0.45, t, M.STORE_GLASS, 2.2, t, hex);
  mb.use(0x6f9cc8, M.GLASS).box(e[0], 0.02, -0.26, e[1], t, -0.26, 'Z');
  mb.use(acc, M.PLAIN).box(
    e[0] + (door > 0 ? 0.12 : 0.9),
    0.95,
    -0.2,
    e[0] + (door > 0 ? 0.18 : 0.96),
    1.35,
    -0.2,
    'Z',
  );
  const w = Math.min(b - a, 3.6),
    c = (x0 + x1) / 2;
  mb.use(acc, M.PLAIN).box(a, t + 0.06, 0, b, t + 0.94, 0.09, 'xXyYZ');
  mb.sign('h', slot, c, t + 0.5, 0.12, w * 0.92, Math.min(0.8, w * 0.23));
  awning(mb, a, b, t + 0.02, 0, { d: 0.9, hex: acc }, 0);
}
const outlet = make(
  {
    id: 'ho_outlet',
    zh: '奥特莱斯小镇',
    zones: { RESORT: 0.9, WATERFRONT: 0.08 },
    w: [40, 100],
    d: [30, 76],
    floors: [1, 4],
    floorH: 4.2,
    slope: false,
  },
  (b, r) => {
    const C = tone(b, r),
      { X, Z, up, rd } = geo(b),
      park = b.w > 66 && r.chance(0.6) ? r.f(17, 21) : 0,
      e = r.chance(0.5) ? 1 : -1,
      x0 = -X + 1.2 + (e < 0 ? park : 0),
      x1 = X - 1.2 - (e > 0 ? park : 0),
      W = x1 - x0,
      sw = clamp(W * 0.17, 7.5, 12),
      bd = Math.min((W - sw) / 2, 24),
      c = (x0 + x1) / 2,
      zf = Z - (up ? 5 : 3),
      zb = -Z + 1.6,
      n = clamp(Math.round((zf - zb - 9) / r.f(9, 12)), 2, 5),
      pal = r.pick([
        [0xf7c9b8, 0xfbe8c4, 0xcdebe6, 0xf8f4ea, 0xd6e4f6, 0xf0d0dc],
        [0xf4eee0, 0xe9d2b4, 0xe0b090, 0xf0e0c0, 0xd8c0a4],
        [0xf8f4ea, 0xdcebf2, 0xb8dcd8, 0xf2d6c4],
      ]),
      tiles = r.pick([
        [0xc8705a, 0xb5614c, 0xd08a6a],
        [0x5f7f98, 0x6f8fa8],
        [0x6f9a94, 0xb5614c, 0x5f6f88],
      ]),
      units = [],
      vols = [],
      zt = zb + 8.5;
    for (const s of [-1, 1]) {
      let z = zf - (s > 0 ? 0 : 0);
      for (let i = 0; i < n; i++) {
        const L = (zf - zt) / n,
          a = zf - L * (i + 1) + (i === n - 1 ? 0 : 0),
          h = 4.2 * clamp(b.floors - r.i(0, 1), 1, 3) + 0.5,
          hex = vary(r, pal[(i * 2 + (s > 0 ? 3 : 0) + r.i(0, 1)) % pal.length], 0.02),
          back = ((i + (s > 0 ? 1 : 0)) % 2) * 0.35,
          v = {
            z0: a,
            z1: z,
            x0: s < 0 ? c - sw / 2 - bd : c + sw / 2 + back,
            x1: s < 0 ? c - sw / 2 - back : c + sw / 2 + bd,
            y0: 0,
            y1: h + (i % 2) * 0.35,
            hex,
            roof: C.roof,
            mats: { f: i ? M.PLASTER : -1, b: M.PLASTER, l: s < 0 ? M.PLASTER : -1, r: s < 0 ? -1 : M.PLASTER },
          },
          k = r.pick(['gable', 'hip', 'flat', 'gable']);
        if (k === 'gable')
          v.top = {
            k,
            axis: 'x',
            rise: clamp(L * 0.34, 1.8, 3.2) - (i % 2) * 0.12,
            over: 0.045 + (i % 4) * 0.033,
            hex: r.pick(tiles),
            gable: hex,
          };
        else if (k === 'hip') v.top = { k, rise: clamp(L * 0.3, 1.6, 3), over: 0.03, hex: r.pick(tiles) };
        else v.edge = { kind: r.pick(['cornice', 'coping']), h: 0.9 };
        vols.push(v);
        units.push({ v, s, i, L, q: r.i(0, 99) });
        z = a;
      }
    }
    const tw = {
        x0: c - 2.6,
        x1: c + 2.6,
        z0: zb + 1,
        z1: zb + 6.2,
        y0: 0,
        y1: r.f(14.6, 18.5),
        hex: vary(r, pal[1], 0.02),
        roof: C.roof,
        mats: M.PLASTER,
        top: { k: 'hip', rise: 4.6, over: 0.5, hex: tiles[0] },
      },
      hall = {
        x0: c - sw / 2 - bd * 0.8,
        x1: c + sw / 2 + bd * 0.8,
        z0: zb,
        z1: zb + 5.4,
        y0: 0,
        y1: 5.2,
        hex: vary(r, pal[0], 0.02),
        roof: C.roof,
        mats: { f: -1, l: M.PLASTER, r: M.PLASTER, b: M.PLASTER },
        edge: { kind: 'cornice', h: 0.9 },
      };
    vols.push(tw, hall);
    C.hex = pal[0];
    const H = 4.2 * b.floors;
    return {
      ...C,
      vols,
      units,
      tw,
      hall,
      c,
      sw,
      bd,
      zf,
      zb,
      zt,
      park,
      e,
      x0,
      x1,
      n,
      fac: FAR.HOUSE,
      name: r.pick(['NIJI OUTLET', 'PORTO MARINA', 'VILLA MARE', 'SORA MARKET', 'BAY VILLAGE']),
      boxes: [
        [c - sw / 2 - bd / 2, (zf + zt) / 2, bd, zf - zt, 0, H],
        [c + sw / 2 + bd / 2, (zf + zt) / 2, bd, zf - zt, 0, H],
        [c, zb + 3.4, 5.2, 5.2, 0, tw.y1 + 2],
      ],
    };
  },
  (S, P, mb, lod, b) => {
    const { r, X, Z } = S,
      { units, tw, hall, c, sw, zf, zb, zt, park, e } = P,
      h = 3.9,
      side = (u) => (u.s < 0 ? 'r' : 'l'),
      SL = [13, 25, 33, 5, 18, 16, 38, 1, 0, 9, 2, 7, 37, 24, 34, 28];
    const front = (v, s, n, seed, acc) => {
      const f = S.face(v, s),
        m = Math.max(1, Math.round(f.L / 10.5)),
        q = new Rng(seed);
      f.run(() => {
        if (lod > 1) {
          mb.facade(0, 0, f.L, 0, -b.drop, h, M.SHOPFRONT, 4, h, v.hex);
          mb.facade(0, 0, f.L, 0, h, v.y1, v.y1 > 6 ? M.WIN_DOUBLE : M.PLASTER, 3, 3.6, v.hex);
          return;
        }
        for (let i = 0; i < m; i++)
          if (!lod)
            miniShop(
              mb,
              (f.L * i) / m,
              (f.L * (i + 1)) / m,
              h,
              v.hex,
              SL[(n * 5 + i * 3 + b.seed) % 16],
              (n + i) % 2 ? acc : P.acc,
              i % 2 ? 1 : -1,
            );
          else
            shopFront(
              mb,
              (f.L * i) / m,
              (f.L * (i + 1)) / m,
              0,
              0,
              h,
              {
                hex: v.hex,
                group: 'shop',
                kind: ['glass', 'glass', 'konbini', 'glass'][(n + i) % 4],
                slot: SL[(n * 5 + i * 3 + b.seed) % 16],
                awning: ['slope', false, 'flat', 'slope'][(n + i * 3) % 4],
                accent: acc,
                front: 0.9,
                goods: (n * 3 + i) % 5 ? false : 'flowers',
              },
              q,
              lod,
            );
        if (s === 'f' || v.y1 <= 6) mb.use(v.hex, M.PLASTER).box(0, h, 0, f.L, v.y1, 0, 'Z');
      });
      f.claim(0, f.L, 0, h + 0.3);
      if (v.y1 > 6 && s !== 'f' && lod < 2)
        f.run(() =>
          mb.facade(0, 0, f.L, 0, h, v.y1, [M.WIN_DOUBLE, M.WIN_ARCH, M.WIN_PUNCHED][n % 3], 2.8, 3.8, v.hex),
        );
      else if (v.y1 > 6 && lod < 1)
        for (let y = h + 0.95; y < v.y1 - 2; y += 4)
          f.row(Math.max(1, Math.round(f.L / 5)), y, 1.1, 1.7, {
            kind: 'casement',
            trim: 0xf8f4ea,
            shutters: n % 3 === 0 ? acc : undefined,
            flowers: n % 4 === 1 ? 0xf2a9c0 : undefined,
          });
      if (!lod && !v.top) f.bar(v.y1 - 0.45, v.y1 - 0.25, 0xf8f4ea, 0.08);
      return f;
    };
    if (lod)
      for (let t = 0; t < lod; t++)
        for (const s of [-1, 1]) {
          const L = units.filter((u) => u.s === s);
          if (L.length < (lod > 1 ? 2 : 3)) continue;
          for (let i = 1; i < L.length; i += 2) {
            const a = L[i - 1].v,
              c2 = L[i].v;
            a.z0 = c2.z0;
            a.y1 = Math.max(a.y1, c2.y1);
            if (a.top) a.top = { ...a.top, k: 'gable' };
            S.vols.splice(S.vols.indexOf(c2), 1);
            units.splice(units.indexOf(L[i]), 1);
          }
        }
    for (const u of units) {
      front(u.v, side(u), u.i + (u.s > 0 ? 4 : 0), r.uint(), [P.acc, P.acc2, 0x55657e, 0x8c5f4e][u.q % 4]);
      if (!u.i) front(u.v, 'f', u.i + 9, r.uint(), P.acc);
      S.face(u.v, u.s < 0 ? 'l' : 'r').life(2);
      if (!u.v.top) flat(S, u.v, { density: 0.25, big: true, house: false });
    }
    {
      const f = S.face(hall, 'f'),
        q = new Rng(r.uint()),
        m = f.L / 2,
        o = Math.min(m - 0.3, 2.9 + Math.max(5, sw / 2 - 2));
      f.run(() => {
        if (lod > 1) {
          mb.facade(0, 0, f.L, 0, -b.drop, hall.y1, M.SHOPFRONT, 4, hall.y1, hall.hex);
          return;
        }
        mb.use(hall.hex, M.PLASTER)
          .box(0, 0, 0, m - o, hall.y1, 0, 'Z')
          .box(m + o, 0, 0, f.L, hall.y1, 0, 'Z')
          .box(m - 2.9, 0, 0, m + 2.9, hall.y1, 0, 'Z');
        for (const e of [-1, 1]) {
          const x0 = e < 0 ? m - o : m + 2.9,
            x1 = e < 0 ? m - 2.9 : m + o;
          mb.use(hall.hex, M.PLASTER).box(x0, h, 0, x1, hall.y1, 0, 'Z');
          shopFront(mb, x0, x1, 0, 0, h, { hex: hall.hex, group: 'food', kind: 'cafe', accent: P.acc2 }, q, lod);
        }
      });
      f.claim(0, f.L, 0, h + 0.2);
      S.face(hall, 'b').life(5);
      S.face(tw, 'f').entry(2.6, 1.8, 2.5, { hex: P.acc });
    }
    // clock tower at the end of the street
    if (lod < 2)
      for (const s of 'flr') {
        const f = S.face(tw, s),
          y = tw.y1 - 2.6;
        f.run(() => {
          const d = lod ? 0.1 : 0.05;
          mb.use(P.acc, M.PLAIN);
          disc(mb, f.L / 2, y, d, 1.65, lod ? 6 : 20);
          mb.use(0xf8f4ea, M.EMISSIVE, 70);
          disc(mb, f.L / 2, y, d + (lod ? 0.1 : 0.03), 1.4, lod ? 6 : 20);
          if (lod) return;
          mb.use(0x55657e, M.PLAIN).box(f.L / 2 - 0.05, y - 0.1, 0.12, f.L / 2 + 0.05, y + 1.1, 0.12, 'Z');
          mb.box(f.L / 2 - 0.7, y - 0.05, 0.15, f.L / 2 + 0.1, y + 0.05, 0.15, 'Z');
        });
        if (s !== 'f') f.win(f.L / 2, Math.min(7.4, tw.y1 - 7.1), 1, 2, { kind: 'arch', trim: 0xf8f4ea });
        else f.win(f.L / 2, Math.min(6.2, tw.y1 - 7.5), 1.2, 2.4, { kind: 'arch', trim: 0xf8f4ea });
      }
    // gate with the name, strings of flags, trees, benches, fountain
    if (lod < 2) {
      const y = 5.4,
        z = zf + 0.7,
        a = c - sw / 2 + 0.3,
        d = c + sw / 2 - 0.3,
        k = lod ? 3 : 14,
        A = Array.from({ length: k + 1 }, (_, i) => [lerp(a, d, i / k), y + Math.sin((i / k) * Math.PI) * 1.7, z]);
      for (const x of [a, d]) {
        mb.use(0xf8f4ea, M.STONE).cbox(x, 0, z, 0.55, y, 0.55, 'xXzZY');
        S.claim(x - 0.4, z - 0.4, x + 0.4, z + 0.4);
      }
      mb.use(P.acc, M.PLAIN);
      for (let i = 1; i <= k; i++) beam(mb, A[i - 1], A[i], 0.28, 0.35, false);
      const wh = Math.min(1, (sw - 2.6) / wordLen(P.name, 1));
      if (!lod) word(mb, P.name, c, y + 0.15, z, wh, { hex: 0xfff0cc, back: true });
      if (!lod) mb.use(P.acc, M.PLAIN).box(a + 0.3, y - 0.14, z - 0.12, d - 0.3, y, z + 0.06, 'xXyYzZ');
    }
    if (!lod)
      for (let z = zf - 5; z > zt + 1.5; z -= 6.5) {
        const y = 5.2,
          F = 12;
        for (let i = 0; i < F; i++) {
          const p = (t) => [lerp(c - sw / 2, c + sw / 2, t), y - Math.sin(t * Math.PI) * 0.8, z],
            u = p((i + 0.15) / F),
            v = p((i + 0.85) / F),
            m = [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2 - 0.55, z];
          mb.use([P.acc, 0xf8f4ea, 0xf2c84a, P.acc2][i % 4], M.PLAIN);
          mb.tri(m, v, u);
          mb.tri(u, v, m);
        }
      }
    const mall = { x0: c - sw / 2 + 1.4, x1: c + sw / 2 - 1.4, z0: zt + 1, z1: zf - 1 };
    S.claim(c - 1.4, zf - 1, c + 1.4, Z);
    fountain(S, c, zb + 8.9 + 1.6, Math.min(2.4, sw / 2 - 2));
    for (let z = zf - 6; z > zt + 8; z -= 7.5) {
      S.put(c, z, 2.4, 2.4, (x, y) => {
        if (!lod) mb.use(0xe3ddd0, M.STONE).cbox(x, 0, y, 2, 0.45, 2, 'xXzZY');
        prop(mb, 'tree_palm', x, 0.4, y, z, 0.7);
      });
      S.put(c + 1.9, z + 3.2, 0.9, 2, (x, y) => prop(mb, 'bench', x, 0, y, HALF));
    }
    S.people(mall, 7, [
      'person_shopper',
      'person_tourist',
      'person_casual_f',
      'person_child_red',
      'person_youth',
      'person_stroller',
      'person_summergirl',
    ]);
    if (park) {
      const a = e > 0 ? { x0: P.x1 + 0.8, x1: X - 0.6 } : { x0: -X + 0.6, x1: P.x0 - 0.8 },
        ln = bands(a.x1 - a.x0).lanes[0];
      S.area(a.x0 - 0.8, -Z, a.x1 + 0.8, Z, 'asphalt');
      S.drive(e > 0 ? a.x1 - (ln[0] + ln[1]) / 2 : a.x0 + (ln[0] + ln[1]) / 2, 5.6);
      S.park({ ...a, z0: -Z + 0.7, z1: Z - 1.4 }, e > 0 ? 'r' : 'l', { fill: 0.7 });
    }
    S.grove({ x0: -X + 1, x1: X - 1, z0: zf + 0.8, z1: Z - 0.9 }, lod ? 2 : Math.round(b.w / 16), { kind: 'palm' });
    S.steps(c, Math.min(6, sw - 1.6));
    S.some(
      { x0: -X + 1, x1: X - 1, z0: zf + 0.8, z1: Z - 0.5 },
      Math.round(b.w / 9),
      1.2,
      1.2,
      (x, z) => prop(mb, 'planter_tub', x, 0, z),
      r,
    );
    S.ground({ edge: 'none', border: 'none', kind: r.pick(['brick', 'plaza', 'setts']), hex: 0xecd9c4, trees: 0 });
  },
);

// ------------------------------------------------------------------------------------------------ indoor theme park
/** Half ring standing on a plane z: front band between radii R0 and R1, and its rim d deep. */
function archBand(mb, x, y, z, R0, R1, d, hex, lod, mat = M.PLAIN) {
  const n = lod ? 6 : 20,
    rim = d < 0,
    p = (i, R, Z) => {
      const a = Math.PI * (1 - i / n);
      return [x + Math.cos(a) * R, y + Math.sin(a) * R, Z];
    };
  mb.use(hex, mat);
  for (let i = 0; i < n; i++) {
    if (!rim) mb.quad(p(i, R0, z), p(i + 1, R0, z), p(i + 1, R1, z), p(i, R1, z));
    if (d) {
      d = Math.abs(d);
      mb.quad(p(i, R1, z), p(i + 1, R1, z), p(i + 1, R1, z - d), p(i, R1, z - d));
      mb.quad(p(i, R0, z - d), p(i + 1, R0, z - d), p(i + 1, R0, z), p(i, R0, z));
    }
  }
}
const RAINBOW = [0xf0705a, 0xf6a04a, 0xf8d85a, 0x7fcf8a, 0x5fb0ea, 0x9a86d8];
const star = (mb, x, y, z, R, hex, lod) => {
  mb.use(hex, lod === undefined ? M.PLAIN : M.EMISSIVE, 40);
  for (let i = 0; i < 5; i++) {
    const p = (k, r) => {
      const a = HALF + (k * TAU) / 10;
      return [x + Math.cos(a) * r, y + Math.sin(a) * r, z];
    };
    mb.quad([x, y, z], p(2 * i - 1, R * 0.45), p(2 * i, R), p(2 * i + 1, R * 0.45));
  }
};
const fun = make(
  {
    id: 'ho_fun',
    zh: '室内主题乐园',
    style: 'resort',
    zones: { RESORT: 0.018 },
    w: [38, 100],
    d: [34, 80],
    floors: [3, 6],
    floorH: 4.6,
    slope: false,
  },
  (b, r) => {
    const C = tone(b, r),
      { X, Z, up } = geo(b),
      F = clamp(b.d * 0.22, up ? 6 : 7.5, 16),
      q = { x0: -X + 5, x1: X - 5, z0: -Z + 5, z1: Z - F },
      W = q.x1 - q.x0,
      D = q.z1 - q.z0,
      H = clamp(b.floors * 4.2, 12, Math.min(26, D * 0.7)),
      kd = r.pick(['dome', 'barrel', 'cubes', 'dome']),
      c = mid(q),
      lob = Math.min(7, D * 0.25),
      lw = Math.min(W * 0.72, 34);
    C.hex = r.pick([0xf8f4ea, 0xbfe4ee, 0xf9d0d8, 0xd8ccf0, 0xfbe6a8, 0xc8ecd8]);
    const m = { ...q, z1: q.z1 - lob },
      vols = [];
    if (kd === 'cubes') {
      const n = Math.max(2, Math.round(W / 15));
      for (let i = 0; i < n; i++)
        vols.push({
          x0: lerp(m.x0, m.x1, i / n),
          x1: lerp(m.x0, m.x1, (i + 1) / n),
          z0: m.z0 + (i % 2) * 0.8,
          z1: m.z1 - ((i + 1) % 2) * 1.4,
          y0: 0,
          y1: H * [1, 0.74, 0.9, 0.66][(i + r.i(0, 1)) % 4] + i * 0.12,
          hex: [C.hex, 0xf8f4ea, C.acc, 0xfbe3a0, C.acc2][i % 5],
          roof: C.roof,
          mats: M.METAL_PANEL,
        });
    } else
      vols.push(
        vol(m, 0, kd === 'barrel' ? H * 0.72 : H * 0.8, {
          hex: C.hex,
          roof: C.roof,
          mats: M.METAL_PANEL,
          ...(kd === 'barrel'
            ? {
                top: {
                  k: 'barrel',
                  axis: 'x',
                  rise: clamp(D * 0.18, 4, 8),
                  over: 0.5,
                  hex: C.acc,
                  wall: C.hex,
                  ribs: 6,
                },
              }
            : {}),
        }),
      );
    vols.push({
      x0: c - lw / 2,
      x1: c + lw / 2,
      z0: m.z1,
      z1: q.z1,
      y0: 0,
      y1: 5.6,
      hex: 0xf8f4ea,
      roof: C.roof,
      mats: { f: M.PLASTER, l: M.PLASTER, r: M.PLASTER, b: M.PLASTER },
      edge: { kind: 'plain', h: 0.7 },
    });
    const nd = W > D * 1.5 ? 2 : 1,
      domes =
        kd !== 'dome'
          ? undefined
          : [
              [(m.x0 + m.x1) / 2, (m.z0 + m.z1) / 2, W, m.z1 - m.z0, 0, H * 0.8],
              ...Array.from({ length: nd }, (_, i) => {
                const Q = Math.min((m.z1 - m.z0) * 0.44, (W / nd) * 0.42) * (i ? 0.78 : 1);
                return [
                  nd > 1 ? lerp(m.x0, m.x1, i ? 0.72 : 0.27) : c,
                  (m.z0 + m.z1) / 2,
                  Q * 1.6,
                  Q * 1.6,
                  H * 0.8,
                  H * 0.8 + 1 + Q * 0.72,
                ];
              }),
            ];
    return {
      ...C,
      boxes: domes,
      q,
      m,
      W,
      D,
      H,
      kd,
      c,
      lw,
      vols,
      lob: vols[vols.length - 1],
      F,
      tr: r.pick([0xf0806a, 0xf2b84a, 0x4a9fe0, 0xf08fb0]),
      wn: r.i(2, 4),
      ph: r.f(0, 6),
      fac: FAR.PLAIN,
      name: r.pick(['WONDER HALL', 'NIJI WORLD', 'RAINBOW DOME', 'STAR ISLAND', 'TOY KINGDOM']),
    };
  },
  (S, P, mb, lod, b) => {
    const { r, X, Z } = S,
      { q, m, c, H, lob, lw, kd, D, W } = P,
      main = P.vols[0],
      f = S.face(lob, 'f'),
      L = f.L,
      R = Math.min(lw * 0.36, H * 0.72, 11),
      zr = lob.z1 + 0.5;
    // rainbow over the entrance
    if (lod < 2) {
      RAINBOW.forEach((h, i) => {
        const t = R * 0.085,
          k = R - i * t;
        archBand(mb, c, 0, zr - i * 0.16, k - t, k, i === 0 ? 0.9 : 0, h, lod, M.EMISSIVE);
        if (i === 5 && !lod) archBand(mb, c, 0, zr - 0.8, k - t, k, -0.5, h, lod, M.PLAIN);
      });
    } else archBand(mb, c, 0, zr, R * 0.5, R, 0, P.acc, 1);
    const hole = R * 0.42;
    f.claim(L / 2 - R - 0.1, L / 2 - hole - 0.1, 0, 5.4);
    f.claim(L / 2 + hole + 0.1, L / 2 + R + 0.1, 0, 5.4);
    f.entry(L / 2, Math.min(4, hole * 1.5), 2.7, { hex: 0xf4f1ea });
    const wh = Math.min(0.8, (hole * 1.9) / wordLen(P.name, 1));
    if (wh > 0.24) f.word(P.name, L / 2, 3.2, wh, { hex: P.acc, p: 80 });
    if (L / 2 - R > 2.4) {
      f.glass(0.4, L / 2 - R - 0.3, 0.3, 3.8, { hex: 0xf4f1ea });
      f.glass(L / 2 + R + 0.3, L - 0.4, 0.3, 3.8, { hex: 0xf4f1ea });
    }
    S.claim(c - R, lob.z1, c - hole, lob.z1 + 0.8);
    S.claim(c + hole, lob.z1, c + R, lob.z1 + 0.8);
    // coloured panels, stars and dots on the big walls
    for (const v of P.vols.slice(0, -1))
      for (const s of 'flrb') {
        const g = S.face(v, s),
          n = Math.max(1, Math.round(g.L / 7)),
          h = v.y1 - v.y0;
        if (g.L < 5) continue;
        for (let i = 0; i < n; i++) {
          const x = (g.L * (i + 0.5)) / n,
            y = h * [0.62, 0.74, 0.55][i % 3],
            a = Math.min(1.7, h * 0.13),
            u = (i + b.seed) % 4,
            col = RAINBOW[(i * 2 + b.seed) % 6];
          g.put(x, y - a, 2 * a, 2 * a, 0.2, () => {
            if (lod > 1) return;
            const o = lod ? 0.1 : 0.05;
            if (lod) {
              mb.use(col, M.PLAIN).box(x - a * 0.8, y - a * 0.8, o, x + a * 0.8, y + a * 0.8, o, 'Z');
            } else if (u < 2) star(mb, x, y, o, a, col);
            else {
              mb.use(col, M.PLAIN);
              disc(mb, x, y, o, a, lod ? 8 : 18);
              if (!lod) {
                mb.use(0xf8f4ea, M.PLAIN);
                disc(mb, x, y, o + 0.03, a * 0.62, 16);
                mb.use(col, M.PLAIN);
                disc(mb, x, y, o + 0.06, a * 0.3, 12);
              }
            }
          });
        }
        g.bar(0.02 + v.y0, v.y0 + Math.min(2.6, h * 0.2), P.acc2, 0.06, M.METAL_PANEL);
        g.bar(v.y1 - 1.1, v.y1 - 0.3, P.acc, 0.07);
        if (s !== 'f') g.life(4, { doors: 1 });
      }
    if (kd === 'dome') {
      const n = W > D * 1.5 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const x = n > 1 ? lerp(m.x0, m.x1, i ? 0.72 : 0.27) : c,
          z = (m.z0 + m.z1) / 2,
          Q = Math.min((m.z1 - m.z0) * 0.44, (W / n) * 0.42) * (i ? 0.78 : 1),
          y = main.y1;
        mb.use(mixHex(P.hex, 0xffffff, 0.4), M.PLASTER).cyl(x, y, z, Q + 0.5, 1.6, lod > 1 ? 6 : lod ? 10 : 28, {
          cap: lod < 2,
        });
        mb.use(i ? P.acc : 0xbfe0f0, i ? M.ROOF_METAL : M.GLASS_ROOF).sphere(
          x,
          y + 1.6,
          z,
          Q,
          lod > 1 ? 6 : lod ? 9 : 28,
          lod > 1 ? 2 : lod ? 4 : 14,
          { half: true, sy: 0.85 },
        );
        if (!lod) roofRod(mb, x, y + 1.6 + Q * 0.85, z);
      }
    }
    if (kd === 'cubes') for (const v of P.vols.slice(0, -1)) flat(S, v, { big: true, density: 0.35 });
    flat(S, lob, {
      density: 0.2,
      house: false,
      avoid: [{ x0: c - R - 0.5, x1: c + R + 0.5, z0: lob.z1 - 1, z1: lob.z1 }],
    });
    // roller coaster round the hall
    if (lod < 2) {
      const N = lod ? 10 : 96,
        ox = X - 2.1,
        zb = -Z + 2.1,
        zf = m.z1 + Math.min(2.4, (lob.z1 - m.z1) * 0.4),
        cz = (zb + zf) / 2,
        rz = (zf - zb) / 2,
        top = main.y1,
        Y = (u) => Math.max(5.8, top * 0.62 + 2 + Math.sin(u * P.wn + P.ph) * (top * 0.42) + Math.sin(u * 2 + 1) * 1.6),
        at2 = (i, off = 0) => {
          const u = (i / N) * TAU,
            s = Math.sin(u),
            k = Math.cos(u),
            g = (Math.abs(s) ** 6 + Math.abs(k) ** 6) ** (-1 / 6);
          return [
            s * g * (ox - off),
            Y(u) + (Math.abs(k * g) > 0.97 && k > 0 ? Math.max(0, 9 - Y(u)) : 0),
            cz + k * g * (rz - off),
          ];
        };
      const loop = (off, dy = 0) =>
        Array.from({ length: N + 1 }, (_, i) => {
          const p = at2(i % N, off);
          p[1] += dy;
          return p;
        });
      mb.use(P.tr, M.PLAIN);
      if (lod) mb.tube(loop(0), 0.22, 3);
      else {
        mb.tube(loop(0.45), 0.07, 4);
        mb.tube(loop(-0.45), 0.07, 4);
        mb.tube(loop(0, -0.5), 0.16, 5);
        for (let i = 0; i < N; i += 2) {
          const a = at2(i, 0.45),
            e = at2(i, -0.45),
            d = at2(i);
          d[1] -= 0.5;
          beam(mb, a, d, 0.06, 0.06, false);
          beam(mb, e, d, 0.06, 0.06, false);
        }
      }
      const st = lod ? 4 : 6;
      mb.use(0xf8f4ea, M.PLAIN);
      for (let i = 0; i < N; i += st) {
        const p = at2(i);
        if (p[2] > zf - 0.6 && lob.x0 - 1 < p[0] && lob.x1 + 1 > p[0] && p[2] > m.z1 && p[2] < lob.z1 + 0.5) {
          mb.cyl(p[0], 5.62, p[2], 0.14, p[1] - 6.2, lod ? 3 : 6, { cap: false });
          continue;
        }
        mb.cyl(p[0], 0, p[2], 0.17, p[1] - 0.63, lod ? 3 : 7, { cap: false });
        S.claim(p[0] - 0.3, p[2] - 0.3, p[0] + 0.3, p[2] + 0.3);
      }
      if (!lod)
        for (let k = 0; k < 4; k++) {
          const i = (b.seed % N) + k * 3,
            a = at2(i % N),
            e = at2((i + 1) % N),
            yw = Math.atan2(e[0] - a[0], e[2] - a[2]),
            pt = Math.atan2(e[1] - a[1], Math.hypot(e[0] - a[0], e[2] - a[2]));
          mb.push()
            .translate(a[0], a[1] + 0.1, a[2])
            .rotateY(yw)
            .rotateX(-pt);
          mb.use(k ? P.acc2 : 0xf2c84a, M.PLAIN).box(-0.6, 0, -0.9, 0.6, 0.75, 0.9, 'xXyYzZ');
          mb.use(0x55657e, M.PLAIN).box(-0.5, 0.75, -0.7, 0.5, 1.25, -0.5, 'xXYzZ');
          mb.pop();
        }
    }
    // plaza: ticket booths, balloons, palms
    const a = { x0: -X + 1, x1: X - 1, z0: q.z1 + 1.4, z1: Z - 1.2 };
    S.claim(c - 2, lob.z1, c + 2, Z);
    for (const e of [-1, 1])
      S.put(c + e * (R + 2), Math.min(lob.z1 + 3.4, Z - 2.6), 2.4, 2.4, (x, z) => {
        if (lod > 1) return;
        const n = lod ? 6 : 10;
        mb.use(e < 0 ? P.acc : P.acc2, M.PLAIN).cyl(x, 0, z, 1.05, 1.1, n, { cap: true });
        mb.use(0xe8f2f6, M.GLASS).cyl(x, 1.1, z, 0.92, 1.1, n, { cap: false });
        mb.use(0xf8f4ea, M.PLAIN).cyl(x, 2.2, z, 1.3, 1, n, { r1: 0.05, cap: false, capBottom: true });
      });
    S.some(
      a,
      3,
      1.6,
      1.6,
      (x, z) => {
        if (lod) return;
        for (let i = 0; i < 5; i++) {
          const t = i * 1.3,
            bx = x + Math.cos(t) * 0.45,
            bz = z + Math.sin(t) * 0.45,
            by = 2.5 + (i % 3) * 0.45;
          mb.use(RAINBOW[(i + b.seed) % 6], M.PLAIN).sphere(bx, by, bz, 0.3, 8, 6);
          beam(mb.use(0xf4f1ea, M.PLAIN), [x, 0.9, z], [bx, by - 0.28, bz], 0.012, 0.012, false);
        }
        if (!lod) mb.use(0xf08fb0, M.PLAIN).cbox(x, 0, z, 0.5, 0.95, 0.5);
      },
      r,
    );
    S.grove(a, lod ? 2 : Math.round(b.w / 12));
    S.people(a, 8, [
      'person_child_red',
      'person_child_boy',
      'person_kid_play',
      'person_tourist',
      'person_casual_f',
      'person_youth',
      'person_stroller',
    ]);
    S.ground({
      edge: 'hedge',
      border: r.pick(['mesh', 'hedge']),
      h: 1.2,
      kind: 'plaza',
      hex: 0xf4dccc,
      steps: 4,
      trees: 0,
    });
  },
);

// ------------------------------------------------------------------------------------------------ concert hall
const concert = make(
  {
    id: 'ho_concert',
    zh: '海滨音乐厅',
    zones: { RESORT: 0.5, WATERFRONT: 0.12, CBD: 0.05, COMMERCIAL: 0.06 },
    w: [36, 100],
    d: [34, 80],
    floors: [3, 7],
    floorH: 4.2,
    int: [0.3, 1],
    slope: false,
  },
  (b, r) => {
    const C = tone(b, r),
      { X, Z, up } = geo(b),
      kd = r.pick(['wave', 'drum', 'shells', 'wave', 'drum']),
      F = clamp(b.d * 0.25, up ? 6 : 7, 17),
      q = { x0: -X + 3, x1: X - 3, z0: -Z + 3, z1: Z - F },
      W = Math.min(q.x1 - q.x0, 78),
      D = q.z1 - q.z0,
      H = clamp(b.floors * 4, 12, 25),
      h0 = r.f(1.1, 1.5),
      vols = [],
      c = 0;
    C.hex = r.pick([0xf8f4ea, 0xede7db, 0xe3e8ec, 0xf2e4d0]);
    C.roof = kd === 'shells' ? 0xf8f6ee : r.pick([0xc3ccd2, 0x9fb8c8, 0xf0ebe0, 0xb8907a]);
    let boxes;
    if (kd === 'drum') {
      const fly = {
          x0: c - W * 0.16,
          x1: c + W * 0.16,
          z0: q.z0 + 1,
          z1: q.z0 + D * 0.32,
          y0: 0,
          y1: H * 1.25,
          hex: C.hex,
          roof: C.roof,
          mats: M.STONE,
          edge: { kind: 'coping', h: 0.6 },
        },
        back = {
          x0: c - W * 0.4,
          x1: c + W * 0.4,
          z0: q.z0,
          z1: q.z0 + D * 0.3,
          y0: 0,
          y1: H * 0.45,
          hex: mixHex(C.hex, 0xb9a88f, 0.3),
          roof: C.roof,
          mats: { f: M.STONE, l: M.WIN_RIBBON, r: M.WIN_RIBBON, b: M.WIN_PUNCHED },
          floorH: H * 0.225,
        };
      vols.push(fly, back);
      boxes = [
        [c, q.z1 - D * 0.4, W * 0.86, D * 0.76, 0, H * 0.92],
        [c, (fly.z0 + fly.z1) / 2, W * 0.32, D * 0.3, 0, H * 1.25],
      ];
    } else if (kd === 'wave')
      boxes = [
        [c, (q.z0 + q.z1) / 2, W, D, 0, H * 0.74],
        [c, q.z0 + D * 0.35, W, D * 0.4, H * 0.74, H],
      ];
    else {
      vols.push({
        x0: c - W * 0.46,
        x1: c + W * 0.46,
        z0: q.z0,
        z1: q.z1 - 2,
        y0: 0,
        y1: 5,
        hex: mixHex(C.hex, 0xb9a88f, 0.35),
        roof: 0xe0d6c4,
        mats: { f: M.STORE_GLASS, l: M.STONE, r: M.STONE, b: M.STONE },
        floorH: 5,
        bay: 4,
        edge: { kind: 'plain', h: 0.7 },
      });
      boxes = [
        [c, (q.z0 + q.z1) / 2, W * 0.92, D - 2, 0, 5],
        [c, (q.z0 + q.z1) / 2, W * 0.6, D * 0.7, 5, H * 0.75],
        [c, q.z0 + D * 0.45, W * 0.3, D * 0.4, H * 0.75, H * 1.1],
      ];
    }
    return {
      ...C,
      kd,
      q,
      W,
      D,
      H,
      h0,
      F,
      vols,
      boxes,
      ph: r.f(-0.4, 0.4),
      skin: r.pick([M.CURTAIN_FINS, M.WOOD_LATTICE, M.CURTAIN_WARM]),
      n: r.i(3, 4),
      ns: clamp(Math.round(W / r.f(12, 17)), 2, 5),
      name: r.pick(['NIJI HALL', 'SEIKAI SYMPHONY', 'MARINE THEATER', 'UMI NO HALL', 'HARMONY HALL']),
      fac: FAR.FINS,
    };
  },
  (S, P, mb, lod, b) => {
    const { r, X, Z } = S,
      { q, W, D, H, kd } = P,
      base = lod > 1 ? -b.drop : 0;
    let door = q.z1;
    const glassDoor = (z) => {
      if (lod > 1) return;
      at(mb, 0, 0, z, 0, () => {
        mb.use(0xf4f1ea, M.PLAIN).box(-4.2, 0, -0.3, 4.2, 3.3, 0.25, 'xXYZ');
        for (let i = 0; i < 4; i++) {
          const x = -3.9 + i * 1.95;
          if (lod) continue;
          sash(mb, x + 0.05, 0.02, x + 1.9, 2.5, 0.29, { t: 0.08, rec: 0.03, nx: 2, hex: 0xb08a50, glass: 0xf6ead0 });
        }
        mb.use(P.acc, M.METAL_PANEL).box(-4.8, 3.3, -0.3, 4.8, 3.6, 2.4, 'xXyYZ');
        if (!lod)
          word(mb, P.name, 0, 3.72, 2.35, Math.min(0.75, 9 / wordLen(P.name, 1)), { hex: 0xfff0cc, back: true });
      });
      S.claim(-4.8, z, 4.8, z + 2.6);
    };
    if (kd === 'drum') {
      const rx = W * 0.44,
        rz = D * 0.4,
        cz = q.z1 - rz,
        N = lod > 1 ? 8 : lod ? 16 : 32,
        el = (o) =>
          Array.from({ length: N + 1 }, (_, i) => {
            const u = -Math.PI + (i / N) * TAU;
            return [Math.sin(u) * (rx + o), cz + Math.cos(u) * (rz + o)];
          }),
        h1 = 5,
        h2 = H * 0.86;
      wallPath(mb, el(-1.6), base, h1, M.STORE_GLASS, 3, h1, 0xf4efe4);
      wallPath(mb, el(0), h1, h2, P.skin, 3, (h2 - h1) / 2, P.skin === M.WOOD_LATTICE ? 0xd3ae82 : P.hex);
      if (lod < 2) {
        mb.use(mixHex(P.hex, 0xffffff, 0.4), M.PLASTER);
        mb.poly(el(0).slice(0, -1), h1, false);
        if (!lod) {
          const F = el(0.32);
          mb.use(P.skin === M.WOOD_LATTICE ? 0xb98a5e : 0xf4f1ea, M.PLAIN);
          for (let i = 0; i < N; i++)
            for (const t of [0.25, 0.75]) {
              const a = F[i],
                e = F[i + 1],
                x = lerp(a[0], e[0], t),
                z = lerp(a[1], e[1], t);
              at(mb, x, 0, z, Math.atan2(x / rx, (z - cz) / rz), () =>
                mb.box(-0.06, h1 + 0.1, -0.3, 0.06, h2 - 0.1, 0.12, 'xXyYZ'),
              );
            }
          mb.use(0xf4f1ea, M.PLAIN);
          for (const [x, z] of el(-0.7)
            .slice(1)
            .filter((_, i) => i % 2))
            mb.cyl(x, 0, z, 0.22, h1, 10, { cap: false });
        }
      }
      const o = el(1.1).slice(0, -1);
      mb.use(mixHex(P.hex, 0xffffff, 0.3), M.PLASTER).prism(o, h2, h2 + 0.7, {
        top: true,
        bottom: lod < 2,
        topHex: P.roof,
        topMat: M.ROOF_METAL,
      });
      const R = 0.8;
      wallPath(mb, el(-Math.min(rx, rz) * (1 - R)), h2 + 0.7, h2 + 2.4, M.WIN_RIBBON, 3, 1.7, P.hex);
      grid(
        mb,
        N,
        lod > 1 ? 1 : 3,
        (i, j) => {
          const u = -Math.PI + i * TAU,
            k = Math.min(rx, rz) * (1 - R) - 0.5;
          return [Math.sin(u) * (rx - k) * j, h2 + 2.5 + 1.8 * (1 - j * j), cz + Math.cos(u) * (rz - k) * j];
        },
        [P.roof, M.ROOF_METAL],
        null,
      );
      S.claim(-rx - 1, cz - rz - 1, rx + 1, cz + rz + 0.2);
      door = cz + rz - 1.45;
      glassDoor(door);
      S.face(P.vols[1], 'b').life(8);
      flat(S, P.vols[0], { big: true, density: 0.4 });
    } else if (kd === 'wave') {
      // several waves side by side, each a little higher and further out than the last
      const ns = lod > 1 ? Math.min(P.ns, 3) : P.ns,
        n = lod > 1 ? 5 : lod ? 7 : 24,
        mid0 = (ns - 1) / 2;
      S.claim(-W / 2, q.z0, W / 2, q.z1 - 2);
      door = q.z1 - 3 - (ns > 2 ? 2.4 : 0) + 0.34;
      const zd = door - 0.34;
      for (let k = 0; k < ns; k++) {
        const x0 = lerp(-W / 2, W / 2, k / ns),
          x1 = lerp(-W / 2, W / 2, (k + 1) / ns),
          off = Math.abs(k - mid0),
          front = ns % 2 && off < 0.4 ? zd : Math.min(q.z1 - 3, zd + (k % 2 ? 1.2 : 0) * (ns > 2 ? 2 : 0)),
          hk = H * (1 - 0.09 * off - (k % 2) * 0.07),
          ph = P.ph + k * 0.35,
          z = (t) => lerp(q.z0 + (k % 2) * 0.8, front, t),
          y = (t) => hk * (0.62 + 0.36 * Math.sin((t * 1.25 + 0.12 + ph * 0.2) * Math.PI) - 0.28 * t + 0.34 * t ** 5),
          y2 = (t) => (t > 1 ? y(1) + (t - 1) * 5.5 : t < 0 ? y(0) + t * 4 : y(t)),
          eL = k ? 0 : 1,
          eR = k < ns - 1 ? 0 : 1,
          col = k % 2 ? mixHex(P.roof, 0xffffff, 0.35) : P.roof,
          tb = -0.5 / (front - q.z0),
          T = (j) => lerp(tb, 1.1, j);
        for (const s of [-1, 1])
          for (let i = 0; i < n; i++) {
            const a = z(i / n),
              e = z((i + 1) / n),
              ya = y(i / n) - 0.1,
              ye = y((i + 1) / n) - 0.1,
              x = s < 0 ? x0 : x1,
              outer = s < 0 ? eL : eR,
              g = outer && i / n > 0.55;
            mb.use(g ? 0xb5d8ea : P.hex, g ? M.GLASS : M.STONE);
            const Q = [
              [x, base, a],
              [x, base, e],
              [x, ye, e],
              [x, ya, a],
            ];
            mb.quad(...(s < 0 ? Q : Q.reverse()));
            if (!lod && g && i % 2)
              mb.use(0xf4f1ea, M.PLAIN).cbox(x + s * 0.1, 0, a, 0.2, Math.min(ya, ye) - 0.1, 0.16, 'xXzZ');
          }
        mb.facade(x0, z(1), x1, z(1), base, y(1) - 0.1, M.CURTAIN_GRID, 3.4, 4, 0xf0f4f4);
        mb.facade(x1, z(0), x0, z(0), base, y(0) - 0.1, M.WIN_PUNCHED, 4, 4, P.hex);
        const gp = lod ? 0.1 : 0.04,
          xa = x0 + (eL ? (lod > 1 ? -0.4 : -1) : gp),
          xb = x1 + (eR ? (lod > 1 ? 0.4 : 1) : gp);
        grid(
          mb,
          1,
          n + 2,
          (i, j) => [lerp(xa, xb, i), y2(T(j)) + 0.35, z(T(j))],
          [col, M.ROOF_METAL],
          lod < 2 ? [0xd9b792, M.WOOD] : null,
          0.4,
        );
        if (lod > 1) continue;
        mb.use(0xf8f4ea, M.PLASTER);
        for (const x of [xa, xb])
          for (let j = 0; j < n + 2; j++) {
            const t = T(j / (n + 2)),
              u = T((j + 1) / (n + 2)),
              Q = [
                [x, y2(t) - 0.05, z(t)],
                [x, y2(u) - 0.05, z(u)],
                [x, y2(u) + 0.35, z(u)],
                [x, y2(t) + 0.35, z(t)],
              ];
            mb.quad(...(x === xa ? Q : Q.reverse()));
          }
        mb.box(xa, y2(1.1) - 0.05, z(1.1), xb, y2(1.1) + 0.35, z(1.1), 'Z');
        mb.box(xa, y2(tb) - 0.05, z(tb), xb, y2(tb) + 0.35, z(tb), 'z');
        if (lod) continue;
        mb.use(0xb5d8ea, M.GLASS);
        for (let i = 1; i < 6; i++) {
          const t0 = i / 8,
            t1 = t0 + 0.055,
            w = (x1 - x0) * 0.3,
            c = (x0 + x1) / 2,
            Y = (t) => y2(t) + 0.5;
          mb.quad([c - w, Y(t1), z(t1)], [c + w, Y(t1), z(t1)], [c + w, Y(t0), z(t0)], [c - w, Y(t0), z(t0)]);
        }
        const m = Math.max(1, Math.round((x1 - x0) / 7)),
          zp = z(1) + 1.6;
        mb.use(0xf4f1ea, M.PLAIN);
        for (let i = 0; i < m; i++) {
          const x = lerp(x0, x1, (i + 0.5) / m);
          if (Math.abs(x) < 5.4 || zp > z(1.1) - 0.3) continue;
          mb.cyl(x, 0, zp, 0.2, y2(1 + 1.6 / (z(1) - z(0))) - 0.12, 10, { cap: false });
          S.claim(x - 0.3, zp - 0.3, x + 0.3, zp + 0.3);
        }
      }
      glassDoor(door);
    } else {
      // sails: quarter ellipsoids that lean forward, glazed in their mouths
      const v = P.vols[0],
        n = lod > 1 ? 2 : P.n,
        y0 = v.y1 + 0.02,
        m = lod > 1 ? 4 : lod ? 6 : 16,
        g = lod > 1 ? 2 : lod ? 3 : 8;
      for (const s of [-1, 1])
        for (let i = 0; i < n; i++) {
          const k = (s < 0 ? 1 : 0.84) * (1 - i * 0.2),
            wd = Math.min(W * 0.2, 13) * k,
            h = (H - 3) * k,
            len = Math.min(D * 0.42, 17) * k,
            cx = s * W * 0.225,
            z = v.z1 - 3 - h * 0.18 - i * (D - 10) * 0.2,
            lean = h * 0.16;
          const q3 = (u, t) => {
            const a = u * HALF,
              c = Math.cos(t * HALF);
            return [
              cx + Math.sin(a) * wd * c,
              y0 + Math.cos(a) ** 0.8 * h * c,
              z - len * Math.sin(t * HALF) + lean * Math.cos(a) * c,
            ];
          };
          grid(
            mb,
            m,
            g,
            (u, j) => q3(u * 2 - 1, 1 - j),
            [P.roof, M.PLASTER],
            lod < 2 ? [0xe8dcc4, M.PLASTER] : null,
            0.22,
          );
          mb.use(0xb5d8ea, M.GLASS);
          const G = Array.from({ length: m + 1 }, (_, j) => {
              const e = q3((j / m) * 2 - 1, 0.04);
              return [cx + (e[0] - cx) * 0.93, y0 + (e[1] - y0) * 0.93, e[2] - 0.5];
            }),
            o = [cx, y0, z - 0.5];
          for (let j = 0; j < m; j++) mb.tri(o, G[j + 1], G[j]);
          if (!lod) {
            mb.use(0xf4f1ea, M.PLAIN);
            for (let j = 2; j < m - 1; j += 2)
              beam(mb, [lerp(cx, G[j][0], 0.9), y0, z - 0.4], [G[j][0], G[j][1] - 0.1, G[j][2] + 0.1], 0.1, 0.1, false);
          }
        }
      if (!lod)
        railing(
          mb,
          [
            [v.x0 + 0.5, v.z1 - 0.6],
            [v.x1 - 0.5, v.z1 - 0.6],
          ],
          y0 + 0.68,
          { kind: 'glass', h: 0.5 },
          lod,
        );
      door = v.z1 + 0.32;
      glassDoor(door);
      S.face(v, 'b').life(8);
      for (const e of 'lr') S.face(v, e).life(2, { doors: 1 });
    }
    // plaza with stairs, posters, lamps
    const a = { x0: -X + 1, x1: X - 1, z0: q.z1 + 0.6, z1: Z - 1.2 };
    S.area(-4, door, 4, Z, 'stone');
    S.claim(-2.4, door, 2.4, Z);
    if (Z - q.z1 > 9) for (const e of [-1, 1]) fountain(S, e * (X * 0.52), (q.z1 + Z) / 2, 2);
    for (const e of [-1, 1])
      for (let i = 0; i < 3; i++)
        S.put(e * (6.4 + i * 3), Math.min(q.z1 + 1.6, Z - 1.8), 1.7, 0.6, (x, z) => {
          if (lod > 1) return;
          mb.use(0x55657e, M.PLAIN).cbox(x, 0, z, 1.5, 2.5, 0.16);
          if (!lod)
            for (const s of [0, Math.PI])
              at(mb, x, 0, z, s, () => {
                mb.use([P.acc, P.acc2, 0xf2c84a][i], M.EMISSIVE, 60).box(-0.65, 0.5, 0.105, 0.65, 2.4, 0.105, 'Z');
                mb.sign('s', [22, 23, 22][i], 0, 1.7, 0.13, 1.05, 1.05);
              });
        });
    S.grove(a, Math.round(b.w / 9), { kind: P.sea ? 'palm' : r.pick(['round', 'column', 'sakura']) });
    S.some(a, 3, 0.8, 0.8, (x, z) => prop(mb, 'lamp_globe', x, 0, z), r);
    S.people(a, 5);
    S.ground({ edge: 'bed', border: 'hedge', kind: 'plaza', steps: 7, trees: 0.4 });
  },
);

// ------------------------------------------------------------------------------------------------ amusement hall in town
const amuse = make(
  {
    id: 'ho_amuse',
    zh: '娱乐游戏大厦',
    zones: { COMMERCIAL: 0.4, RESORT: 0.3, CBD: 0.04, WATERFRONT: 0.06 },
    w: [12, 60],
    d: [14, 50],
    floors: [3, 8],
    floorH: 4.1,
  },
  (b, r) => {
    const C = tone(b, r),
      { X, Z, up } = geo(b),
      gap = r.f(0.75, 1.3),
      q = { x0: -X + gap, x1: X - gap, z0: -Z + r.f(1.6, 2.4), z1: Z - (up ? 3.4 : r.f(1.4, 2.8)) },
      W = q.x1 - q.x0,
      n = b.floors,
      H = 4.6 + (n - 1) * 4.1,
      kd = r.pick(['stripes', 'blocks', 'screen', 'curve']),
      e = r.chance(0.5) ? 1 : -1,
      tw = clamp(W * 0.24, 3.2, 8),
      hex = (C.hex = vary(r, r.pick([0xf8f4ea, 0x5f73a8, 0xf0e4f4, 0x4f6a9a, 0xd8ecf4, 0xf6d6c4, 0x7a6aa8]), 0.02)),
      D = q.z1 - q.z0,
      z = D > 30 ? q.z1 - 26 : q.z0,
      m = { ...q, z0: z },
      vols = [
        vol(m, 0, 4.6, { hex, roof: C.roof, mats: { f: -1, l: M.PLASTER, r: M.PLASTER, b: M.PLASTER } }),
        vol(m, 4.6, H, {
          hex,
          roof: C.roof,
          on: true,
          mats: { f: M.METAL_PANEL, l: M.WIN_SMALL, r: M.WIN_SMALL, b: M.WIN_SMALL },
          bay: 4,
          floorH: 4.1,
          edge: { kind: r.pick(['plain', 'louver', 'coping']), h: 1.1 },
        }),
      ];
    vols.push({
      x0: e > 0 ? m.x1 - tw - 0.3 : m.x0 + 0.3,
      x1: e > 0 ? m.x1 - 0.3 : m.x0 + 0.3 + tw,
      z0: m.z1,
      z1: m.z1 + 0.6,
      y0: 4.6,
      y1: H + r.f(2.5, 5),
      hex: C.acc,
      roof: C.roof,
      mats: M.METAL_PANEL,
    });
    if (z > q.z0)
      vols.push({
        ...q,
        x0: q.x0 + 1,
        x1: q.x1 - 1,
        z1: z,
        y0: 0,
        y1: Math.max(8.5, H * 0.6),
        hex: mixHex(hex, 0xffffff, 0.3),
        roof: C.roof,
        mats: M.WIN_SMALL,
        floorH: 4.1,
      });
    return {
      ...C,
      q,
      m,
      e,
      kd,
      H,
      n,
      tw,
      vols,
      body: vols[1],
      core: vols[2],
      rear: vols[3],
      neon: r.pick([0xff6fae, 0x5fe0f0, 0xffd34d, 0x9a86ff]),
      top: r.pick(['dice', 'ball', 'star', 'sign', 'claw']),
      h1: r.pick([82, 91, 88, 80, 89, 85, 87]),
      fac: FAR.RIBBON,
      name: r.pick(['GAME PARK', 'PLAY CITY', 'BOWL', 'ARCADIA', 'KARAOKE', 'FUN TOWER']),
    };
  },
  (S, P, mb, lod, b) => {
    const { r } = S,
      { m, e, kd, H, body, core, neon, n } = P,
      W = m.x1 - m.x0,
      f = S.face(body, 'f'),
      a0 = e > 0 ? 0.35 : P.tw + 0.7,
      L = W - P.tw - 1.05,
      ap = Math.min(1.4, S.Z - m.z1 - 0.3);
    const segs = [
      { k: 'lobby', w: Math.min(5.5, W * 0.45), canopy: neon, name: W > 14 ? P.name : undefined, ink: P.acc },
    ];
    for (let i = 0; i < Math.max(1, Math.round((W - 5.5) / 6.5)); i++)
      segs.push({
        k: 'shop',
        o: { group: i % 2 ? 'food' : 'fun', kind: i ? undefined : 'glass', slot: i ? undefined : 85 },
      });
    if (W < 9) segs.length = 1;
    if (e > 0) segs.reverse();
    groundRow(S, P.vols[0], segs, P, { ap });
    const sw = Math.min(L - 1, 13),
      bh = sw / 4,
      yb = H - bh - 0.7;
    f.board(a0 + L / 2, yb, sw, bh, P.h1, { hex: 0xf8f4ea, d: 0.3, lamps: true });
    let y = 5.3;
    if ((kd === 'screen' || kd === 'curve') && yb - y > 4) {
      const sh = Math.min(yb - y - 1, L * 0.5, 8),
        w = Math.min(L - 1.4, sh * 1.8),
        x = a0 + L / 2;
      f.put(x, y, w + 0.4, sh + 0.4, 0.42, () => {
        if (lod > 1) {
          mb.use(0x4a9fe0, M.PLAIN).box(x - w / 2, y, 0.3, x + w / 2, y + sh, 0.3, 'Z');
          return;
        }
        mb.use(0x55657e, M.METAL_PANEL).box(x - w / 2 - 0.2, y, 0, x + w / 2 + 0.2, y + sh + 0.4, 0.3, 'xXyYZ');
        mb.use(0xffffff, M.SCREEN);
        const g = lod ? 0.4 : 0.33;
        mb.quad(
          [x - w / 2, y + 0.2, g],
          [x + w / 2, y + 0.2, g],
          [x + w / 2, y + 0.2 + sh, g],
          [x - w / 2, y + 0.2 + sh, g],
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
        );
      });
      y += sh + 1;
    }
    // coloured cladding, windows of the karaoke rooms, neon
    if (lod < 2) {
      const rows = n - 1,
        k = Math.max(2, Math.round(L / 2.6)),
        w = L / k;
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < k; i++) {
          const h = hashOf(i, j, b.seed),
            x = a0 + (i + 0.5) * w,
            Y = 4.6 + j * 4.1;
          if (kd === 'stripes' ? i % 2 : h > 0.42) {
            if (lod) {
              if (kd === 'blocks' && h > 0.7)
                f.put(x, Y + 0.5, w - 0.3, 3, 0.12, () =>
                  mb
                    .use(RAINBOW[(i + j * 2) % 6], M.PLAIN)
                    .box(x - w / 2 + 0.2, Y + 0.55, 0.1, x + w / 2 - 0.2, Y + 3.4, 0.1, 'Z'),
                );
              continue;
            }
            if (kd === 'blocks' && h > 0.7)
              f.put(x, Y + 0.5, w - 0.3, 3, 0.45, () => {
                mb.use(RAINBOW[(i + j * 2) % 6], M.METAL_PANEL).box(
                  x - w / 2 + 0.2,
                  Y + 0.55,
                  0,
                  x + w / 2 - 0.2,
                  Y + 3.4,
                  0.18 + h * 0.25,
                  'xXyYZ',
                );
              });
            else
              f.win(x, Y + 1, w * 0.62, 2.1, {
                kind: 'fixed',
                sill: false,
                hex: 0xf4f1ea,
                trim: kd === 'curve' ? neon : undefined,
              });
          }
        }
    }
    if (kd === 'stripes')
      for (let i = 0; i <= 4; i++)
        f.bar(4.9 + i * ((H - 5.6) / 5), 4.9 + i * ((H - 5.6) / 5) + 0.5, RAINBOW[(i + b.seed) % 6], 0.08);
    if (!lod) {
      const x0 = a0 + 0.1,
        x1 = a0 + L - 0.1;
      mb.use(neon, M.NEON);
      f.run(() => {
        if (f.free(x0 - 0.02, x1, H - 0.4, H - 0.2, 0.01))
          mb.use(neon, M.NEON).box(x0, H - 0.36, 0, x1, H - 0.24, 0.1, 'xXyYZ');
        if (f.free(x0, x1, 4.75, 4.86, 0.01)) mb.use(neon, M.NEON).box(x0, 4.76, 0, x1, 4.86, 0.1, 'xXyYZ');
      });
    }
    const c = S.face(core, 'f'),
      hh = core.y1 - 4.6,
      vs = r.pick([24, 5, 12, 18]),
      vw = Math.min(c.L - 0.7, (hh - 1.4) / 4);
    c.put(c.L / 2, core.y1 - 0.7 - vw * 4, vw + 0.1, vw * 4 + 0.1, 0.2, () => {
      if (lod > 1) return;
      const y0 = core.y1 - 0.65 - vw * 4,
        d = lod ? 0.1 : 0.12;
      mb.use(0xf8f4ea, M.PLAIN).box(c.L / 2 - vw / 2, y0, 0, c.L / 2 + vw / 2, y0 + vw * 4, d, 'xXyYZ');
      mb.sign('v', vs, c.L / 2, y0 + vw * 2, d + (lod ? 0.1 : 0.03), vw - 0.08, (vw - 0.08) * 4);
    });
    if (!lod)
      c.run(() => {
        for (const x of [0.12, c.L - 0.12])
          mb.use(neon, M.NEON).box(x - 0.05, 4.9, 0, x + 0.05, core.y1 - 0.2, 0.08, 'xXyYZ');
      });
    // figure on the roof
    const R = clamp(W * 0.09, 1, 2.2),
      fx = e > 0 ? m.x0 + W * 0.3 : m.x1 - W * 0.3,
      fz = m.z1 - R - 1.4,
      av = { x0: fx - R - 0.8, x1: fx + R + 0.8, z0: fz - R - 0.8, z1: m.z1 };
    if (lod < 2) {
      if (P.top === 'dice')
        at(mb, fx, H + R * 1.25, fz, 0.6, () => {
          mb.push().rotateX(0.5).rotateZ(0.35);
          mb.use(P.acc, M.PLAIN).box(-R, -R, -R, R, R, R, 'xXyYzZ');
          if (!lod)
            for (const [s, k] of [
              [0, 5],
              [HALF, 3],
              [Math.PI, 4],
              [-HALF, 1],
            ])
              at(mb, 0, 0, 0, s, () => {
                mb.use(0xf8f4ea, M.PLAIN);
                for (const [i, j] of [
                  [0, 0],
                  [-1, 1],
                  [1, -1],
                  [1, 1],
                  [-1, -1],
                ].slice(k === 4 ? 1 : 0, k === 4 ? 5 : k))
                  disc(mb, i * R * 0.5, j * R * 0.5, R + 0.03, R * 0.2, 12);
              });
          mb.pop();
        });
      else if (P.top === 'ball') {
        mb.use(P.acc2, M.PLAIN).sphere(fx, H + R * 1.15, fz, R, lod ? 8 : 18, lod ? 6 : 12);
        if (!lod) {
          mb.use(0x55657e, M.PLAIN);
          for (const [i, j] of [
            [-0.2, 0.5],
            [0.2, 0.5],
            [0, 0.15],
          ]) {
            const l = Math.hypot(i, j, 1);
            at(mb, fx + (i / l) * R * 1.01, 0, fz + (1 / l) * R * 1.01, Math.atan2(i, 1), () =>
              disc(mb, 0, H + R * 1.15 + (j / l) * R, 0.06, R * 0.11, 9),
            );
          }
        }
      } else if (P.top === 'star')
        at(mb, fx, 0, fz, 0, () => {
          star(mb, 0, H + R * 1.5, 0.2, R * 1.4, 0xf8d85a);
          at(mb, 0, 0, 0, Math.PI, () => star(mb, 0, H + R * 1.5, 0.2, R * 1.4, 0xf8d85a));
          mb.use(0x8b99a8, M.PLAIN).cbox(0, H, 0, 0.2, R * 1.4, 0.2, 'xXzZ');
        });
      else if (P.top === 'claw') {
        mb.use(P.acc, M.METAL_PANEL).cbox(fx, H, fz, 2 * R, 0.8, 2 * R);
        mb.use(0xc9e8f4, M.GLASS).cbox(fx, H + 0.8, fz, 2 * R - 0.1, R * 1.4, 2 * R - 0.1, 'xXzZ');
        mb.use(P.acc, M.METAL_PANEL).cbox(fx, H + 0.8 + R * 1.4, fz, 2 * R, 0.7, 2 * R, 'xXyYzZ');
      }
    }
    const av2 =
      P.top === 'sign'
        ? roofWord(S, { ...body, x0: e > 0 ? body.x0 : core.x1, x1: e > 0 ? core.x0 : body.x1 }, P.name, neon, {
            x: e > 0 ? (body.x0 + core.x0) / 2 : (core.x1 + body.x1) / 2,
            max: 2,
          })
        : av;
    flat(S, body, {
      big: true,
      density: 0.6,
      house: true,
      avoid: [av2, { x0: core.x0 - 0.4, x1: core.x1 + 0.4, z0: m.z1 - 1, z1: m.z1 }],
    });
    if (P.rear) {
      flat(S, P.rear, { big: true });
      S.face(P.rear, 'b').life(6);
    }
    plainSides(S, P.vols[0], 4);
    for (const s of 'lr') {
      const g = S.face(body, s),
        w = Math.min(g.L * 0.5, 9);
      if (g.L > 9 && r.chance(0.6)) g.board(g.L * 0.4, H - w / 4 - 1.2, w, w / 4, P.h1, { d: 0.12 });
      g.life(3, { doors: 0 });
    }
    S.people({ x0: m.x0 + 1, x1: m.x1 - 1, z0: m.z1 + 1, z1: S.Z - 0.4 }, 3, [
      'person_youth',
      'person_gakuran',
      'person_sailor',
      'person_casual_f',
    ]);
    S.ground({ edge: 'none', border: 'none', kind: r.pick(['paving', 'setts', 'stone']), steps: 3 });
  },
);

// ------------------------------------------------------------------------------------------------ white village: small hotel of stacked cubes with blue domes
const villa = make(
  {
    id: 'ho_villa',
    zh: '蓝顶白屋精品酒店',
    zones: { RESORT: 1, WATERFRONT: 0.06, HILLSIDE: 0.03 },
    w: [18, 72],
    d: [18, 80],
    floors: [2, 5],
    floorH: 3.2,
    step: true,
  },
  (b, r) => {
    const C = tone(b, r),
      { X, Z, up } = geo(b),
      F = up ? 4.4 : clamp(b.d * 0.2, 3.4, 10),
      q = { x0: -X + 1.4, x1: X - 1.4, z0: -Z + 1.4, z1: Z - F },
      W = q.x1 - q.x0,
      D = Math.min(q.z1 - q.z0, 30),
      nx = clamp(Math.round(W / r.f(6.4, 8.6)), 2, 7),
      nz = clamp(Math.round(D / 7.5), 1, 3),
      vols = [],
      acc = r.pick([0x4a86d0, 0x3f8fd8, 0x3fb0b8, 0x4a86d0, 0xe0806a]);
    C.hex = r.pick([0xf8f6ee, 0xf8f4ea, 0xf8f0e4, 0xfbeee2]);
    C.roof = 0xf0ebe0;
    const cut = [0];
    for (let i = 0; i < nx; i++) cut.push(cut[i] + r.f(0.75, 1.3));
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const t = r.next(),
          k = r.pick(['flat', 'dome', 'flat', 'barrel', 'flat', 'flat']),
          h2 = r.i(0, 1);
        if (j === nz - 1 && nz > 1 && t < 0.35) continue;
        const fl = clamp(b.floors - j * Math.max(1, Math.round((b.floors - 1) / nz)) - h2, 1, 5),
          x0 = q.x0 + (W * cut[i]) / cut[nx],
          x1 = q.x0 + (W * cut[i + 1]) / cut[nx],
          z0 = q.z0 + (D * j) / nz,
          z1 = q.z0 + (D * (j + 1)) / nz - ((i * 3 + j) % 3) * 0.5 - (j === nz - 1 ? r.f(0, 1.4) : 0),
          hex = r.chance(0.12) ? 0xf6d9cc : r.chance(0.08) ? 0xd6e8f4 : C.hex,
          y1 = fl * 3.2 + 0.3 + ((i + j * 2) % 4) * 0.12,
          v = {
            x0,
            x1,
            z0,
            z1: Math.max(z1, z0 + 3.4),
            y0: 0,
            y1,
            hex,
            roof: C.roof,
            mats: M.PLASTER,
            edge: { kind: 'plain', h: 0.85, t: 0.3 },
            k: k === 'dome' && Math.min(x1 - x0, z1 - z0) < 4.4 ? 'flat' : k,
            fl,
            i,
            j,
          };
        if (k === 'barrel') {
          const o = 0.17 + (i % 4) * 0.07;
          v.z0 += o;
          v.z1 -= o;
        }
        if (k === 'barrel')
          v.top = {
            k: 'barrel',
            axis: 'z',
            rise: clamp((x1 - x0) * 0.24, 1.1, 2),
            over: 0,
            hex: C.hex,
            mat: M.PLASTER,
            wall: hex,
          };
        vols.push(v);
      }
    const B = vols.slice().sort((p, t) => t.y1 - p.y1),
      H = B[0].y1;
    return {
      ...C,
      dome: acc,
      q,
      D,
      F,
      vols,
      nx,
      nz,
      name: r.pick(
        ['CASA MARE', 'VILLA SORA', 'HOTEL AZUL', 'LA CALA', 'THIRA HOUSE'].filter(
          (t) => ![...t].some((c) => c !== ' ' && !GLYPH[c]),
        ),
      ),
      fac: FAR.HOUSE,
      boxes: [
        [mid(q), q.z0 + D / nz / 2, W, D / nz, 0, H - 0.8],
        ...(nz > 1 ? [[mid(q), q.z0 + D * (0.5 + 0.5 / nz), W * 0.96, D * (1 - 1 / nz), 0, H * 0.5]] : []),
      ],
    };
  },
  (S, P, mb, lod, b) => {
    const { r, X, Z } = S,
      { vols: V, q, dome, D } = P,
      zf = q.z0 + D;
    if (lod)
      for (let i = V.length - 1; i > 0; i--) {
        const v = V[i],
          o = V[i - 1];
        if (V.length > (lod > 1 ? 9 : 11) && v.j === o.j && v.i === o.i + 1 && v.i % 2 && v.k !== 'dome') {
          o.x1 = v.x1;
          o.z1 = Math.min(o.z1, v.z1);
          o.y1 = (o.y1 + v.y1) / 2;
          V.splice(i, 1);
        }
      }
    const main = V.filter((v) => !V.some((o) => o.i === v.i && o.j > v.j)).sort(
      (a, c) => Math.abs(mid(a)) - Math.abs(mid(c)),
    )[0];
    for (const v of V) {
      const h = hashOf(v.i, v.j, b.seed),
        f = S.face(v, 'f'),
        y1 = v.y1;
      if (lod) ((v.mats = M.WIN_SMALL), (v.floorH = 3.2));
      if (lod > 1 && v.top) {
        v.top = null;
        v.y1 += 0.7;
      }
      if (v === main) {
        f.put(f.L / 2, 0, 2, 2.9, 0.4, () => {
          if (lod) return;
          door(mb, f.L / 2, 0.02, 0, 1.7, 2.3, { kind: 'double', hex: dome }, lod);
        });
        const wh = Math.min(0.42, (f.L - 0.8) / wordLen(P.name, 1));
        f.word(P.name, f.L / 2, 2.95, wh, { hex: dome, p: 40 });
      }
      for (const s of 'flrb') {
        const g = S.face(v, s);
        for (let k = 0; k < v.fl; k++) {
          const y = k * 3.2 + 0.25,
            n = Math.max(1, Math.round(g.L / 3.6));
          for (let i = 0; i < n; i++) {
            const x = (g.L * (i + 0.5)) / n,
              u = hashOf(i + v.i * 3, k + v.j * 5 + s.charCodeAt(0), b.seed);
            if (lod) continue;
            if (s === 'f' && u < 0.38) g.win(x, y + 0.1, 1.3, 2.2, { kind: 'arch', sill: false, hex: dome });
            else if (u < 0.8)
              g.win(
                x,
                y + 1,
                0.95,
                1.25,
                u < 0.6
                  ? {
                      kind: 'casement',
                      shutters: dome,
                      hex: 0xf8f4ea,
                      flowers: u < 0.48 && s === 'f' ? 0xf08fb0 : undefined,
                    }
                  : { kind: 'grid', hex: dome },
              );
          }
        }
      }
      if (v.k === 'dome') {
        const R = Math.min(v.x1 - v.x0, v.z1 - v.z0) * 0.37,
          x = mid(v),
          z = (v.z0 + v.z1) / 2,
          n = lod ? 7 : 20;
        if (lod > 1) {
          mb.use(dome, M.PLASTER).cyl(x, y1, z, R, 1 + R * 0.8, 5, { r1: R * 0.3 });
          continue;
        }
        mb.use(P.hex, M.PLASTER).cyl(x, y1, z, R + 0.12, 1.1, n);
        mb.use(dome, M.PLASTER).sphere(x, y1 + 1.1, z, R, n, lod ? 4 : 9, { half: true });
        if (!lod) {
          mb.use(P.hex, M.PLASTER).cyl(x, y1 + 1.05 + R, z, 0.16, 0.5, 8, {});
          for (let i = 0; i < 6; i++)
            at(mb, x, 0, z, (i / 6) * TAU, () => {
              mb.use(0x6f9cc8, M.GLASS).box(-0.16, y1 + 0.4, R + 0.14, 0.16, y1 + 0.85, R + 0.14, 'Z');
            });
        }
      } else if (v.k === 'flat' && !lod) {
        const x = mid(v),
          z = (v.z0 + v.z1) / 2;
        if (h < 0.5 && f.L > 4.4 && v.z1 - v.z0 > 4.2) {
          const w = Math.min(3.4, f.L - 1.4),
            d = Math.min(3, v.z1 - v.z0 - 1.4);
          mb.use(h < 0.25 ? 0xb98a5e : 0xf4f1ea, M.WOOD);
          for (const [i, j] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ])
            mb.cbox(x + (i * w) / 2 - i * 0.06, y1, z + (j * d) / 2 - j * 0.06, 0.12, 2.3, 0.12, 'xXzZ');
          for (let i = 0; i < 6; i++)
            mb.cbox(x - w / 2 + (w * (i + 0.5)) / 6, y1 + 2.3, z, 0.1, 0.14, d + 0.4, 'xXyYzZ');
          mb.use(0xf4f1ea, M.PLAIN).cbox(x, y1, z, 1.6, 0.42, 0.8);
          mb.use(dome, M.PLAIN).cbox(x, y1 + 0.42, z, 1.5, 0.12, 0.7);
        } else if (h < 0.75) {
          umbrella(mb, x, y1, z, 1.2, h < 0.62 ? 0xf8f4ea : dome, 0);
        } else chimney(mb, v.x0 + 1, v.z0 + 1, y1, 1.3, { hex: P.hex, mat: M.PLASTER, pots: 1, w: 0.7 }, lod);
      }
      if (h > 0.62 && f.L > 3) {
        const w = 1.3 + h;
        if (lod < 2)
          f.put(w / 2 + 0.15, 0.3, w, Math.min(y1 - 1, 4.6), 0.2, () => {
            if (lod) return;
            mb.use(0xe070a8, M.LEAVES);
            for (let i = 0; i < 5; i++) {
              const u = hashOf(i, v.i, b.seed),
                y = 0.4 + i * 0.78,
                k = w * (0.5 + u * 0.45);
              mb.box(0.2 + u * 0.2, y, 0.02, 0.2 + u * 0.2 + k * 0.85, y + 0.74, 0.1 + u * 0.07, 'xXyYZ');
            }
          });
      }
    }
    // pool terrace in front and at the sides
    const a = { x0: -X + 1, x1: X - 1, z0: Math.max(...V.map((v) => v.z1)) + 0.8, z1: Z - 1.3 };
    S.claim(mid(main) - 1.1, main.z1, mid(main) + 1.1, Z);
    S.steps(mid(main), 2);
    const s = mid(main) > 0,
      g = s ? { ...a, x1: mid(main) - 1.4 } : { ...a, x0: mid(main) + 1.4 };
    if (g.z1 - g.z0 > 6) resortGarden(S, g, P);
    S.grove(a, lod ? 2 : Math.round(b.w / 13));
    S.some(
      { x0: -X + 0.8, x1: X - 0.8, z0: -Z + 0.8, z1: Z - 1.3 },
      6,
      1,
      1,
      (x, z) => planterPot(mb, x, 0, z, 0.34, r, lod),
      r,
    );
    S.people(a, 2);
    S.ground({ edge: 'none', border: r.pick(['plaster', 'hedge']), h: 1, kind: 'tile', hex: 0xf0e8d8 });
  },
);

export const archetypes = [
  business,
  capsule,
  grand,
  curve,
  ring,
  terrace,
  castle,
  spa,
  cabins,
  pavilion,
  surf,
  outlet,
  fun,
  concert,
  amuse,
  villa,
  businessLot,
  grandLot,
  ryokan,
];
archetypes.forEach(fitFar); // far boxes follow the mesh of lod 2
