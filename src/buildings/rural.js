// Countryside (zone FARM, a few types also on SUBURB and HILLSIDE lots, special lots 'greenhouse'): farmsteads, barns, cooperative, dairy, mill, tea farm, cottages, glasshouses.
//
// How a lot is made. design(S) runs once per level and once more for far(); it only plans: it draws all random numbers, places volumes with S.vol(), hangs things on walls with S.face(v, side)
// and puts things on the ground with S.put() / S.scatter(). Drawing itself is stored in closures with S.do((mb, lod) => ...) and runs in S.render(). So every level and far() share one plan.
//  - S keeps the claimed rectangles of the ground, a Face keeps those of a wall: nothing stands in anything else, nothing on a wall sticks out further than the room to the border.
//  - Random numbers inside a closure come from S.at(x, z), a stream made from the seed and a place, never from S.r.
import { fitHouse } from './farhouse.js';
import { M, FAR } from '../../core/matids.js';
import { Rng, hashN } from '../../core/rng.js';
import { mixHex, lump, crown, limb } from '../../core/plantkit.js';
import {
  onSide,
  at,
  beam,
  sweep,
  strip,
  hollow,
  disc,
  lotBase,
  fence,
  fenceLot,
  gate,
  yardTree,
  prop,
  windowGeo,
  door,
  awning,
  rollerDoor,
  laundryFrame,
  acUnit,
  meterBoxes,
  pipeRun,
  lampWall,
  ladder,
  railing,
  gableRoof,
  barrelRoof,
  leanTo,
  chimney,
  goods,
  lantern,
  fasciaSign,
  antenna,
  vent,
  vary,
  parkedCars,
  balcony,
} from '../../core/buildkit.js';
export const family = 'rural';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t,
  TAU = Math.PI * 2,
  HALF = Math.PI / 2;
const PLASTER = [0xf4f1ea, 0xede7db, 0xf2e4d0, 0xf6ecd8, 0xe9d9c3],
  CLAY = [0xe2c79a, 0xdcbf94, 0xe9d3ab, 0xd9c3a0],
  BOARD = [0x8f6a4a, 0x7d6552, 0xa87650, 0x947a62, 0x86705e],
  TIMBER = [0x7d5f45, 0x6f5a4a, 0x8f6a4a];
const SIDING = [0xefe9dc, 0xe3e8ec, 0xf2e4d0, 0xdce6e2, 0xe9d9c3, 0xd8e2ea, 0xf4f1ea],
  TILES = [0x5f6f88, 0x7f8ea2, 0x6b7484, 0x4f6a72, 0x8c5f4e, 0xb5614c, 0x7a6a78, 0x5a6a7e],
  SHEET = [0xb5614c, 0x5e8fc2, 0x6e9a78, 0xc08a6a, 0x9fb4c4, 0x7f93a8, 0xa9c4d8, 0x8c5f4e];
const THATCH = [0xc9b48c, 0xb8a884, 0xcfb98c, 0xb3aa88],
  STRAW = 0xe0c581,
  GREENS = [0x6fb45c, 0x5ba35a, 0x7fbf63, 0x8cc66e, 0x4f9a5f],
  EARTH = 0xd8c8a6,
  GOODS = ['fruit', 'flowers', 'boxes'];
const MACHINE = [0xe5522f, 0x3f8fd0, 0x4f9a5f, 0xf2933c, 0xe9c23c];

// ------------------------------------------------------------------------------------------------ roofs
/** Runs fn(length, depth) in a frame centred on the box with local x along the ridge. */
const frame = (mb, v, axis, fn) =>
  at(mb, (v.x0 + v.x1) / 2, 0, (v.z0 + v.z1) / 2, axis === 'z' ? HALF : 0, () =>
    axis === 'z' ? fn(v.z1 - v.z0, v.x1 - v.x0) : fn(v.x1 - v.x0, v.z1 - v.z0),
  );
/** Hipped roof whose ends turn into small gables at the share f of the slope (irimoya; 1 = plain hip). Thick eaves with th > 0.3 (thatch). t: rise, over, th, f, hex, mat, gable, axis, ridge 'tile' | 'bamboo' | 'cap'. */
function hipGable(mb, v, y, t, lod) {
  const over = t.over,
    th = t.th ?? 0.16;
  frame(mb, v, t.axis, (w, d) => {
    const a = w / 2,
      c = d / 2,
      k = t.rise / c,
      L = a + over,
      B = c + over,
      yb = y - over * k,
      yt = yb + th,
      yR = yt + B * k,
      f = Math.min(t.f, (L - 0.7) / B, 1),
      xr = L - f * B,
      ym = yt + f * B * k,
      zm = B - f * B,
      sl = Math.hypot(1, k),
      i = th > 0.3 && !lod ? 0.2 : 0,
      rec = zm > 0.7 && lod < 2 ? 0.28 : 0,
      x2 = xr - rec,
      y2 = ym + rec * k,
      z2 = zm - rec;
    for (const s of [0, Math.PI])
      at(mb, 0, 0, 0, s, () => {
        mb.use(t.hex, t.mat);
        const uv = (p) => p.map((q) => [q[0], (B - q[2]) * sl]),
          us = (p) => p.map((q) => [-q[2], (L - q[0]) * sl]);
        let p = [
          [-L, yt, B],
          [L, yt, B],
          [xr, ym, zm],
          [-xr, ym, zm],
        ];
        mb.quad(...p, uv(p));
        if (zm > 0.02) {
          p = [
            [-xr, ym, zm],
            [xr, ym, zm],
            [xr, yR, 0],
            [-xr, yR, 0],
          ];
          mb.quad(...p, uv(p));
        }
        if (z2 > 0.02) {
          p = [
            [L, yt, B],
            [L, yt, -B],
            [x2, y2, -z2],
            [x2, y2, z2],
          ];
          mb.quad(...p, us(p));
        } else {
          p = [
            [L, yt, B],
            [L, yt, -B],
            [xr, yR, 0],
          ];
          mb.tri(...p, us(p));
        }
        if (lod > 1) {
          if (z2 > 0.02) mb.use(t.gable, M.PLASTER).tri([x2, y2, z2], [x2, y2, -z2], [x2, yR, 0]);
          mb.use(t.hex, t.mat);
          return;
        }
        const e = mixHex(t.hex, th > 0.3 ? 0x7d6552 : 0xf4f1ea, 0.3);
        mb.use(e, M.PLAIN);
        mb.quad([-L + i, yb, B - i], [L - i, yb, B - i], [L, yt, B], [-L, yt, B]);
        mb.quad([L - i, yb, B - i], [L - i, yb, -B + i], [L, yt, -B], [L, yt, B]);
        mb.use(th > 0.3 ? e : 0xcdb28c, M.WOOD);
        mb.quad([L - i, yb, B - i], [-L + i, yb, B - i], [-a, y, c], [a, y, c]);
        mb.quad([L - i, yb, -B + i], [L - i, yb, B - i], [a, y, c], [a, y, -c]);
        if (z2 > 0.02) {
          mb.use(t.gable, t.gableMat ?? M.PLASTER).tri([x2, y2, z2], [x2, y2, -z2], [x2, yR, 0]);
          if (rec) {
            mb.use(e, M.WOOD);
            for (const [p0, p1] of [
              [xr, x2],
              [-x2, -xr],
            ])
              mb.quad([p0, ym, zm], [p1, ym, zm], [p1, yR, 0], [p0, yR, 0]);
          }
        }
      });
    if (lod) return;
    const dk = mixHex(t.hex, 0x3a4660, 0.2);
    if (rec)
      for (const s of [-1, 1])
        for (const z of [-1, 1])
          beam(
            mb.use(th > 0.3 ? mixHex(t.hex, 0x7d6552, 0.45) : 0xe9e2d2, M.PLAIN),
            [s * (xr - 0.02), ym - 0.06, z * zm],
            [s * (xr - 0.02), yR - 0.09, z * 0.02],
            0.09,
            th > 0.3 ? 0.3 : 0.24,
          );
    if (t.ridge === 'bamboo') {
      const l = xr + 0.25;
      mb.use(mixHex(t.hex, 0x7d6552, 0.3), M.WOOD);
      sweep(
        mb,
        [
          [-l, 0],
          [l, 0],
        ],
        [
          [-0.55, -0.45],
          [-0.34, 0.16],
          [0, 0.34],
          [0.34, 0.16],
          [0.55, -0.45],
        ],
        { y: yR },
      );
      mb.use(0x8f6a4a, M.WOOD);
      const n = Math.max(3, Math.round(l / 0.8));
      for (let j = 0; j < n; j++) {
        const x = lerp(-l + 0.4, l - 0.4, j / (n - 1));
        for (const z of [-1, 1])
          beam(mb, [x + z * 0.07, yR - 0.3, z * 0.72], [x + z * 0.07, yR + 0.7, -z * 0.24], 0.1, 0.1);
      }
      beam(mb, [-l - 0.1, yR + 0.42, 0], [l + 0.1, yR + 0.42, 0], 0.13, 0.13);
    } else if (t.ridge === 'cap') {
      const l = xr + 0.22;
      mb.use(t.cap, M.ROOF_TILE);
      sweep(
        mb,
        [
          [-l, 0],
          [l, 0],
        ],
        [
          [-0.75, -0.55],
          [-0.75, -0.42],
          [0, 0.42],
          [0.75, -0.42],
          [0.75, -0.55],
        ],
        { y: yR },
      );
      mb.use(mixHex(t.cap, 0x3a4660, 0.2), M.PLAIN);
      sweep(
        mb,
        [
          [-l - 0.04, 0],
          [l + 0.04, 0],
        ],
        [
          [-0.15, 0],
          [-0.1, 0.2],
          [0.1, 0.2],
          [0.15, 0],
        ],
        { y: yR + 0.4 },
      );
    } else if (t.ridge !== false) {
      mb.use(dk, M.PLAIN);
      if (xr > 0.2)
        sweep(
          mb,
          [
            [-xr - 0.05, 0],
            [xr + 0.05, 0],
          ],
          [
            [-0.2, -0.13],
            [-0.14, 0.16],
            [-0.06, 0.26],
            [0.06, 0.26],
            [0.14, 0.16],
            [0.2, -0.13],
          ],
          { y: yR },
        );
      for (const s of [-1, 1])
        for (const z of [-1, 1])
          beam(
            mb,
            [s * (L - 0.06), yt + 0.06 * k + 0.03, z * (B - 0.06)],
            [s * (xr + 0.03), ym + 0.03, z * (zm + 0.03)],
            0.2,
            0.18,
          );
      if (xr > 0.2 && t.orn && !v.tiny)
        for (const s of [-1, 1]) mb.cbox(s * (xr + 0.1), yR - 0.12, 0, 0.16, 0.66, 0.5, 'xXyYzZ');
    }
  });
}
/** Barn roof with two slopes per side. t: rise, over, hex, gable, axis. */
function gambrel(mb, v, y, t, lod) {
  const o = t.over;
  frame(mb, v, t.axis, (w, d) => {
    const c = d / 2,
      X = w / 2 + o,
      h1 = t.rise * 0.66,
      k = h1 / (c * 0.34),
      P = [
        [c + o * 0.5, y - o * 0.5 * k],
        [c * 0.66, y + h1],
        [0, y + t.rise],
      ],
      T = 0.13;
    for (const s of [0, Math.PI])
      at(mb, 0, 0, 0, s, () => {
        mb.use(t.hex, M.ROOF_METAL);
        let acc = 0;
        for (let i = 0; i < 2; i++) {
          const [z0, a] = P[i],
            [z1, b] = P[i + 1],
            l = Math.hypot(z0 - z1, b - a);
          mb.quad(
            [-X, a + T, z0],
            [X, a + T, z0],
            [X, b + T, z1],
            [-X, b + T, z1],
            [
              [-X, acc],
              [X, acc],
              [X, acc + l],
              [-X, acc + l],
            ],
          );
          acc += l;
        }
        if (!lod) {
          mb.use(mixHex(t.hex, 0xffffff, 0.6), M.PLAIN);
          mb.box(-X, P[0][1], P[0][0], X, P[0][1] + T, P[0][0], 'Z');
          for (const e of [-1, 1])
            for (let i = 0; i < 2; i++)
              beam(
                mb,
                [e * (X - 0.05), P[i][1] - 0.02, P[i][0]],
                [e * (X - 0.05), P[i + 1][1] - 0.02, P[i + 1][0]],
                0.1,
                0.24,
              );
          mb.use(0xcdb28c, M.WOOD);
          mb.quad([X, P[0][1], P[0][0]], [-X, P[0][1], P[0][0]], [-X, y, c], [X, y, c]);
          for (const e of [-1, 1])
            for (let i = 0; i < 2; i++) {
              const [z0, a] = P[i],
                [z1, b] = P[i + 1],
                x0 = e < 0 ? -X : w / 2,
                x1 = e < 0 ? -w / 2 : X;
              mb.quad([x1, a + T, z0], [x0, a + T, z0], [x0, b + T, z1], [x1, b + T, z1]);
            }
        }
        mb.use(t.gable, t.gableMat ?? M.WOOD);
        const G = w / 2;
        mb.quad([G, y, c], [G, y, 0], [G, y + t.rise, 0], [G, y + h1, c * 0.66]);
        mb.quad([G, y, 0], [G, y, -c], [G, y + h1, -c * 0.66], [G, y + t.rise, 0]);
      });
  });
}
/** Roof strip running along the walls of a box (sides that follow each other are mitred): meets the wall at y, falls with slope k over the depth o. */
function skirt(mb, q, y, { sides = 'frbl', o = 1.1, k = 0.42, hex, mat = M.ROOF_TILE, th = 0.13 }, lod) {
  if (lod > 1) o = Math.min(o, 1);
  const sl = Math.hypot(1, k),
    O = 'frbl',
    yl = y - o * k;
  for (const s of sides)
    onSide(mb, q, s, (L) => {
      const j = O.indexOf(s),
        m0 = sides.includes(O[(j + 3) % 4]),
        m1 = sides.includes(O[(j + 1) % 4]),
        a0 = m0 ? 0 : 0.04,
        b0 = m0 ? -o : 0.04,
        a1 = m1 ? L : L - 0.04,
        b1 = m1 ? L + o : L - 0.04;
      mb.use(hex, mat).quad(
        [b0, yl + th, o],
        [b1, yl + th, o],
        [a1, y + th, 0],
        [a0, y + th, 0],
        [
          [b0, 0],
          [b1, 0],
          [a1, o * sl],
          [a0, o * sl],
        ],
      );
      if (lod > 1) return;
      mb.use(mixHex(hex, 0xf4f1ea, 0.35), M.PLAIN).box(b0, yl, o, b1, yl + th, o, 'Z');
      mb.use(0xcdb28c, M.WOOD).quad([b1, yl, o], [b0, yl, o], [a0, y, 0], [a1, y, 0]);
      if (lod) return;
      mb.use(mixHex(hex, 0x3a4660, 0.15), M.PLAIN);
      if (!m0) mb.quad([b0, y, 0], [b0, yl, o], [b0, yl + th, o], [b0, y + th, 0]);
      if (!m1) mb.quad([b1, yl, o], [b1, y, 0], [b1, y + th, 0], [b1, yl + th, o]);
      if (m1)
        beam(mb, [L + o - 0.05, yl + th + 0.05 * k + 0.02, o - 0.05], [L + 0.05, y + th + 0.02, 0.05], 0.15, 0.13);
      mb.box(m0 ? 0 : 0.06, y + th - 0.03, 0, m1 ? L : L - 0.06, y + th + 0.1, 0.1, m0 && m1 ? 'YZ' : 'xXYZ');
    });
}
function roofOf(mb, v, lod) {
  const t = v.top;
  if (!t) return;
  const y = v.y1,
    { x0, z0, x1, z1 } = v,
    g = t.gable ?? v.hex;
  if (t.kind === 'hipgable') hipGable(mb, v, y, { gable: g, ...t }, lod);
  else if (t.kind === 'gambrel') gambrel(mb, v, y, { gable: g, ...t }, lod);
  else if (t.kind === 'hip') hipGable(mb, v, y, { gable: g, ...t, f: 1 }, lod);
  else if (t.kind === 'shed')
    leanTo(
      mb,
      x0,
      z0,
      x1,
      z1,
      y,
      { rise: t.rise, high: t.high, over: t.over, hex: t.hex, mat: t.mat ?? M.ROOF_METAL, wall: g, wallMat: v.mat },
      lod,
    );
  else if (t.kind === 'barrel')
    barrelRoof(
      mb,
      x0,
      z0,
      x1,
      z1,
      y,
      { rise: t.rise, axis: t.axis, hex: t.hex, mat: t.mat ?? M.ROOF_METAL, wall: g, over: t.over, ribs: t.ribs },
      lod,
    );
  else
    gableRoof(
      mb,
      x0,
      z0,
      x1,
      z1,
      y,
      t.rise,
      {
        axis: t.axis,
        over: t.over,
        th: t.th,
        hex: t.hex,
        mat: t.mat,
        gable: g,
        gableMat: t.gableMat ?? (v.mat === M.PLASTER ? M.PLASTER : v.mat),
        ridge: t.th > 0.3 ? false : t.ridge,
        ornament: t.orn,
        rafters: t.rafters,
      },
      lod,
    );
}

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
      c,
      L: X ? v.x1 - v.x0 : v.z1 - v.z0,
      used: [],
      room: { f: S.Z - p + 0.5, b: p + S.Z - 0.15, r: S.X - p - 0.15, l: p + S.X - 0.15 }[side],
    });
    for (const w of S.vols)
      if (
        w !== v &&
        (out
          ? w[X ? 'z0' : 'x0'] < p + 0.6 && w[X ? 'z1' : 'x1'] > p + 0.02
          : w[X ? 'z1' : 'x1'] > p - 0.6 && w[X ? 'z0' : 'x0'] < p - 0.02)
      ) {
        const a = c(w[X ? 'x0' : 'z0']),
          e = c(w[X ? 'x1' : 'z1']),
          g = w.top ? (w.top.over ?? 0) + 0.05 : 0;
        this.used.push(
          [Math.min(a, e) - 0.05, Math.max(a, e) + 0.05, w.y0, w.y1 + (w.top?.rise ?? 0) * 0.5 + 0.2],
          [Math.min(a, e) - g, Math.max(a, e) + g, w.y1 - 0.45, w.y1 + (w.top?.rise ?? 0) + 0.45],
        );
      }
    for (const k of v.skirts || []) if (k.sides.includes(side)) this.used.push([-1, this.L + 1, k.y - 0.2, k.y + 0.32]);
  }
  free(x0, x1, y0, y1, e = 0.05) {
    return (
      x0 > 0.06 &&
      x1 < this.L - 0.06 &&
      y0 >= this.v.y0 - 1e-6 &&
      y1 <= this.v.y1 - 0.12 &&
      !this.used.some((q) => q[0] < x1 + e && q[1] > x0 - e && q[2] < y1 + e && q[3] > y0 - e)
    );
  }
  claim(x0, x1, y0, y1) {
    this.used.push([x0, x1, y0, y1]);
    return this;
  }
  do(fn) {
    this.S.do((mb, lod) => onSide(mb, this.v, this.side, () => fn(mb, lod)));
    return this;
  }
  /** x = centre, w wide, from y up h, d metres deep: draws fn(mb, lod) in the wall frame when the place is free and deep enough. */
  put(x, y, w, h, d, fn) {
    if (d > this.room || !this.free(x - w / 2, x + w / 2, y, y + h)) return false;
    this.claim(x - w / 2, x + w / 2, y, y + h).do(fn);
    return true;
  }
  win(x, y, w, h, o = {}) {
    const s = o.sill === false ? 0 : 0.08,
      e = o.shutters !== undefined ? 0.62 : o.trim !== undefined ? 0.2 : 0.08,
      up = o.hood ? 0.35 : o.trim !== undefined ? 0.14 : 0.03,
      b = o.flowers ? 0.35 : o.ac ? 0.85 : s + (o.trim !== undefined ? 0.14 : 0);
    if (o.hood === 'flat' && this.room < 0.45) o = { ...o, hood: undefined };
    const D = o.hood === 'flat' ? 0.44 : o.ac ? 0.4 : 0.26;
    return this.put(x, y - b, w + 2 * e, h + b + up, Math.min(D, 0.26 + (D > 0.26 ? 0.1 : 0)), (mb, lod) =>
      windowGeo(mb, x, y, 0, w, h, o, lod),
    );
  }
  /** Door with its step and hood; claims the ground before it. */
  door(x, w, h, o = {}) {
    const c = o.canopy ? 0.36 : 0.1;
    if (
      !this.put(x, 0, w + 0.24 + (o.step ? 0.36 : 0) + (o.canopy ? 0.3 : 0), h + (o.step || 0) + c, 0.16, (mb, lod) =>
        door(mb, x, 0, 0, w, h, o.canopy > this.room ? { ...o, canopy: 0 } : o, lod),
      )
    )
      return false;
    this.ground(x - w / 2 - 0.2, x + w / 2 + 0.2, 1.1);
    return true;
  }
  /** Claims ground in front of the wall between x0 and x1. */
  ground(x0, x1, d) {
    const v = this.v,
      s = this.side;
    if (s === 'f') this.S.claim(v.x0 + x0, v.z1, v.x0 + x1, v.z1 + d);
    else if (s === 'b') this.S.claim(v.x1 - x1, v.z0 - d, v.x1 - x0, v.z0);
    else if (s === 'r') this.S.claim(v.x1, v.z1 - x1, v.x1 + d, v.z1 - x0);
    else this.S.claim(v.x0 - d, v.z0 + x0, v.x0, v.z0 + x1);
    return this;
  }
  /** Row of n windows at height y between x0 and x1, those without room are left out. */
  row(y, h, { n, w = 1.6, x0 = 0.4, x1 = this.L - 0.4, skip = 0, vary: vr = 0.15, pick, ...o } = {}) {
    const r = this.S.q,
      k = n ?? Math.max(1, Math.round((x1 - x0) / 2.7));
    for (let i = 0; i < k; i++) {
      const x = lerp(x0, x1, (i + 0.5) / k) + r.f(-vr, vr),
        u = Math.min(w, (x1 - x0) / k - 0.35),
        s = r.chance(skip);
      if (!s && u > 0.4) this.win(x, y, u, h, pick ? { ...o, ...pick(i, r) } : o);
    }
    return this;
  }
  /** Horizontal band broken by everything that hangs there. */
  bar(y0, y1, hex, d = 0.04, mat = M.WOOD) {
    const c = this.used
      .filter((q) => q[2] < y1 + 0.02 && q[3] > y0 - 0.02)
      .map((q) => [q[0], q[1]])
      .sort((a, b) => a[0] - b[0]);
    let s = 0.01;
    const put = (a, b) => {
      if (b - a < 0.12) return;
      this.claim(a, b, y0, y1).do((mb, lod) => {
        if (!lod || (y1 - y0 > 0.5 && b - a > (lod > 1 ? 3 : 0.9) && (lod < 2 || y1 > 1.6)))
          mb.use(hex, mat).box(
            a,
            lod > 1 && y0 < 0.1 ? -mb.lot.drop : y0,
            0,
            b,
            y1,
            lod > 1 ? 0.3 : lod ? 0.1 : d,
            lod ? 'YZ' : y0 > 0.01 ? 'xXyYZ' : 'xXYZ',
          );
      });
    };
    for (const [a, b] of c) {
      if (a > s) put(s, Math.min(a - 0.02, this.L - 0.01));
      s = Math.max(s, b + 0.02);
    }
    if (s < this.L - 0.01) put(s, this.L - 0.01);
    return this;
  }
  /** Upright timbers every step metres between y0 and y1, interrupted like bar(). */
  posts(y0, y1, hex, step = 1.82, w = 0.12, d = 0.035) {
    const n = Math.max(1, Math.round(this.L / step));
    for (let i = 0; i <= n; i++) {
      const x = lerp(w / 2 + 0.01, this.L - w / 2 - 0.01, i / n),
        c = this.used
          .filter((q) => q[0] < x + w / 2 + 0.015 && q[1] > x - w / 2 - 0.015)
          .map((q) => [q[2], q[3]])
          .sort((a, b) => a[0] - b[0]);
      let s = y0;
      const put = (a, b) => {
        if (b - a > 0.15)
          this.claim(x - w / 2, x + w / 2, a, b).do((mb, lod) => {
            if (!lod) mb.use(hex, M.WOOD).box(x - w / 2, a, 0, x + w / 2, b, d, 'xXZ');
          });
      };
      for (const [a, b] of c) {
        if (a > s) put(s, Math.min(a - 0.015, y1));
        s = Math.max(s, b + 0.015);
      }
      if (s < y1) put(s, y1);
    }
    return this;
  }
  /** Things of daily life on a back or side wall. */
  life(n = 4) {
    const r = this.S.q,
      H = Math.min(this.v.y1, 3) - 0.3;
    for (let i = 0; i < n; i++) {
      const x = r.f(0.5, Math.max(0.6, this.L - 0.5)),
        k = r.i(0, 6);
      if (k === 0)
        this.put(x, 0.02, 0.3, this.v.y1 - 0.2, 0.2, (mb, lod) =>
          pipeRun(mb, x, 0.05, this.v.y1 - 0.2, 0, { shoe: true }, lod),
        );
      else if (k === 1) this.put(x, 1.2, 0.8, 0.55, 0.16, (mb, lod) => meterBoxes(mb, x, 1.3, 0, 2, {}, lod));
      else if (k === 2 && this.put(x, 0.02, 1, 0.9, 0.42, (mb, lod) => acUnit(mb, x, 0.1, 0, { foot: true }, lod)))
        this.ground(x - 0.5, x + 0.5, 0.45);
      else if (k === 3)
        this.put(x, H - 0.45, 0.45, 0.45, 0.3, (mb, lod) => vent(mb, x, H - 0.4, 0, { kind: 'hood' }, lod));
      else if (
        k === 4 &&
        this.room > 0.5 &&
        this.S.freeAt(this, x - 0.5, x + 0.5, 0.45) &&
        this.put(x, 0, 1, 1.5, 0.42, (mb, lod) => gasBottles(mb, x, lod))
      )
        this.ground(x - 0.5, x + 0.5, 0.45);
      else if (k === 5) this.put(x, 1.9, 0.3, 0.4, 0.2, (mb, lod) => lampWall(mb, x, 2, 0, 'box', {}, lod));
      else if (
        k === 6 &&
        this.room > 0.6 &&
        this.S.freeAt(this, x - 0.9, x + 0.9, 0.55) &&
        this.put(x, 0, 1.8, 1.3, 0.55, (mb, lod) => woodPile(mb, x - 0.85, 0, x + 0.85, 1.15, 0.5, lod))
      )
        this.ground(x - 0.9, x + 0.9, 0.55);
    }
    return this;
  }
}

// ------------------------------------------------------------------------------------------------ the lot
class Site {
  constructor(b, rng) {
    const H = Math.max(0, -(b.front || 0));
    Object.assign(this, {
      b,
      r: rng,
      X: b.w / 2,
      Z: b.d / 2,
      H,
      up: H > 0.3,
      vols: [],
      used: [],
      areas: [],
      gates: [],
      doing: [],
      walls: new Map(),
      base: { kind: 'grass', hex: 0xa8d07e },
      fac: FAR.HOUSE,
      far3: [],
    });
    this.hex = vary(rng, rng.pick(PLASTER), 0.03);
    this.roof = vary(rng, rng.pick(TILES), 0.05);
    this.q = new Rng(rng.uint());
    this.D = Math.min(H / 0.3, b.d * 0.4); // D: length of the ramp of a drive
  }
  at(x, z, k = 0) {
    return new Rng(hashN(this.b.seed, Math.round(x * 40), Math.round(z * 40), k));
  }
  do(fn) {
    this.doing.push(fn);
    return this;
  }
  claim(x0, z0, x1, z1) {
    this.used.push([x0, z0, x1, z1]);
    return this;
  }
  free(x0, z0, x1, z1, e = 0.05, m = 0.1) {
    return (
      x0 >= -this.X + m &&
      x1 <= this.X - m &&
      z0 >= -this.Z + m &&
      z1 <= this.Z - m &&
      !this.used.some((q) => {
        const g = q.edge ? Math.min(e, 0.3) : e;
        return q[0] < x1 + g && q[2] > x0 - g && q[1] < z1 + g && q[3] > z0 - g;
      })
    );
  }
  freeAt(F, a, b, d) {
    const v = F.v,
      s = F.side,
      q =
        s === 'f'
          ? [v.x0 + a, v.z1 + 0.06, v.x0 + b, v.z1 + d]
          : s === 'b'
            ? [v.x1 - b, v.z0 - d, v.x1 - a, v.z0 - 0.06]
            : s === 'r'
              ? [v.x1 + 0.06, v.z1 - b, v.x1 + d, v.z1 - a]
              : [v.x0 - d, v.z0 + a, v.x0 - 0.06, v.z0 + b];
    return this.free(...q, 0.01, 0.02);
  }
  put(x, z, w, d, fn, e = 0.08) {
    if (!this.free(x - w / 2, z - d / 2, x + w / 2, z + d / 2, e)) return false;
    this.claim(x - w / 2, z - d / 2, x + w / 2, z + d / 2);
    if (fn) this.do((mb, lod) => fn(mb, lod, x, z));
    return true;
  }
  /** Up to n things of size w x d at random free places of the box q (default: whole lot). */
  scatter(n, w, d, fn, q = { x0: -this.X, z0: -this.Z, x1: this.X, z1: this.Z }, e = 0.1) {
    let k = 0;
    const r = this.q;
    for (let i = 0; i < n * 6 && k < n; i++) {
      const x = lerp(q.x0 + w / 2, q.x1 - w / 2, r.next()),
        z = lerp(q.z0 + d / 2, q.z1 - d / 2, r.next());
      if (q.x1 - q.x0 >= w && q.z1 - q.z0 >= d && this.put(x, z, w, d, fn, e)) k++;
    }
    return k;
  }
  /** Largest place for a rectangle between wr[0] x dr[0] and wr[1] x dr[1] in one of the corners named ('bl' 'br' 'fl' 'fr'), e = distance to other things, g = to the border. */
  fit(wr, dr, corners, e = 1.3, g = 1.1) {
    for (const t of [1, 0.75, 0.5, 0.25, 0])
      for (const c of corners)
        for (const u of t > 0.6 ? [t] : [t, 1 - t * 0.5, t * 0.4]) {
          const w = lerp(wr[0], wr[1], t),
            d = lerp(dr[0], dr[1], u),
            x0 = c[1] === 'l' ? -this.X + g : this.X - g - w,
            n = Math.floor((this.b.d - 2 * g - d) / 0.6);
          for (let i = 0; i <= Math.min(n, 12); i++) {
            const z0 = c[0] === 'b' ? -this.Z + g + i * 0.6 : this.Z - g - d - i * 0.6;
            if (this.free(x0, z0, x0 + w, z0 + d, e)) return { x0, z0, x1: x0 + w, z1: z0 + d, c };
          }
        }
    return null;
  }
  /** Biggest free rectangle of the lot, at least w x d; e = distance to other things. Claimed when own. */
  gap(w, d, e = 0.25, own = true, max = [99, 99], g = 0.35) {
    let best = null,
      A = 0;
    const xs = [-this.X + g, ...this.used.map((q) => q[2] + e)].filter(
        (x) => x >= -this.X + g - 1e-6 && x < this.X - w,
      ),
      zs = [-this.Z + g, ...this.used.map((q) => q[3] + e)].filter((z) => z >= -this.Z + g - 1e-6 && z < this.Z - d);
    for (const x0 of xs)
      for (const z0 of zs) {
        if (!this.free(x0, z0, x0 + w, z0 + d, e - 0.01, g - 0.01)) continue;
        const grow = (a) => {
          let x1 = x0 + w,
            z1 = z0 + d;
          for (const ax of a)
            for (let s = 4; s > 0.2; s /= 2)
              for (let i = 0; i < 12; i++) {
                const nx = ax ? x1 + s : x1,
                  nz = ax ? z1 : z1 + s;
                if (nx - x0 > max[0] || nz - z0 > max[1] || !this.free(x0, z0, nx, nz, e - 0.01, g - 0.01)) break;
                x1 = nx;
                z1 = nz;
              }
          return [x1, z1];
        };
        for (const o of [
          [1, 0],
          [0, 1],
        ]) {
          const [x1, z1] = grow(o),
            a = (x1 - x0) * (z1 - z0);
          if (a > A + 0.01) {
            A = a;
            best = { x0, z0, x1, z1 };
          }
        }
      }
    if (best && own) this.claim(best.x0, best.z0, best.x1, best.z1);
    return best;
  }
  area(q, kind, hex) {
    if (q.x1 - q.x0 > 0.05 && q.z1 - q.z0 > 0.05)
      this.areas.push({
        x0: Math.max(q.x0, -this.X),
        z0: Math.max(q.z0, -this.Z),
        x1: Math.min(q.x1, this.X),
        z1: Math.min(q.z1, this.Z),
        kind,
        hex,
      });
    return this;
  }
  /** Volume with walls: { x0, z0, x1, z1, y0, y1, hex, mat, pat (lod 2 patterns per side), top, skip (sides without wall), skirts, hollow (keeps the ground) }. */
  vol(q, o) {
    const v = { mat: M.PLASTER, hex: this.hex, y0: 0, skip: '', ...q, ...o };
    this.vols.push(v);
    if (v.y0 < 0.01) this.claim(v.x0, v.z0, v.x1, v.z1);
    return v;
  }
  face(v, s) {
    const k = this.vols.indexOf(v) + s;
    if (!this.walls.has(k)) this.walls.set(k, new Face(this, v, s));
    return this.walls.get(k);
  }
  /** Way in for cars between x - w/2 and x + w/2; `to` = z the lane reaches. Claims it. */
  drive(x, w, to, kind = 'gravel', hex) {
    const x0 = clamp(x - w / 2, -this.X + 0.7, this.X - 0.7 - w),
      x1 = x0 + w;
    to = Math.min(to, this.Z - this.D - 0.5);
    this.gates.push({ kind: this.up ? 'ramp' : 'none', x0, x1, depth: this.D, maxDepth: this.D });
    this.claim(x0 - 0.2, to, x1 + 0.2, this.Z);
    this.area({ x0, x1, z0: to, z1: this.Z }, kind, hex);
    return (this.way = { x0, x1, z0: to, z1: this.Z });
  }
  steps(x, w = 1.5) {
    if (!this.up) {
      this.gates.push({ kind: 'none', x0: x - w / 2, x1: x + w / 2 });
      return this.claim(x - w / 2, this.Z - 1.2, x + w / 2, this.Z);
    }
    const n = Math.max(2, Math.ceil(this.H / 0.175)),
      D = Math.min((n - 1) * 0.31, Math.min(3.4, this.b.d * 0.45));
    this.gates.push({ kind: 'steps', x0: x - w / 2, x1: x + w / 2, maxDepth: 3.4 });
    return this.claim(x - w / 2 - 0.25, this.Z - D - 0.3, x + w / 2 + 0.25, this.Z);
  }
  /** Fence or hedge round the lot; claims its strip. Call after drive() / steps(). */
  border(kind, h, { sides = 'frbl', inset, hex, w, gate: g, ...o } = {}) {
    if (kind === 'none') return this;
    this.fenced = true;
    const t = kind === 'hedge' ? (w ?? 0.32) : 0.24,
      e = inset ?? t + 0.1,
      T = e + t + 0.05,
      n0 = this.used.length,
      { X, Z } = this,
      col =
        hex ??
        (kind === 'hedge' ? vary(this.q, this.q.pick([0x5ba35a, 0x6fb45c, 0x4f9a5f, 0x7fb562]), 0.05) : undefined),
      G = this.gates.map((q) => [q.x0, q.x1]).sort((a, c) => a[0] - c[0]);
    if (sides.includes('l')) this.claim(-X, -Z, -X + T, Z);
    if (sides.includes('r')) this.claim(X - T, -Z, X, Z);
    if (sides.includes('b')) this.claim(-X, -Z, X, -Z + T);
    if (sides.includes('f')) {
      let s = -X;
      for (const [a, c] of [...G, [X, X]]) {
        if (a > s) this.claim(s, Z - T, a, Z);
        s = c;
      }
    }
    for (let i = n0; i < this.used.length; i++) this.used[i].edge = true;
    return this.do((mb, lod) => {
      if (lod > 1 && h > 2.6) {
        mb.use(col ?? 0x5ba35a, M.LEAVES);
        if (sides.includes('b')) mb.box(-X + 0.2, -this.b.drop, -Z + 0.2, X - 0.2, h, -Z + 0.2 + 2 * t, 'xXYzZ');
        if (sides.includes('l'))
          mb.box(-X + 0.2, -this.b.drop, -Z + 0.5 + 2 * t, -X + 0.2 + 2 * t, h - 0.3, Z - 0.3, 'xXYZ');
        if (sides.includes('r'))
          mb.box(X - 0.2 - 2 * t, -this.b.drop, -Z + 0.5 + 2 * t, X - 0.2, h - 0.3, Z - 0.3, 'xXYZ');
        return;
      }
      const L = fenceLot(
        mb,
        this.b,
        { kind, h, sides, inset: e, hex: col, w, gates: sides.includes('f') ? G : [], ...o },
        lod,
      );
      if (g && sides.includes('f') && !lod)
        for (const q of L) if (Math.hypot(q.x1 - q.x0, q.z1 - q.z0) < 4.6) gate(mb, q, 0, g, lod);
    });
  }
  /** Tall clipped hedge against the wind along the back and one side (-1 left, 1 right). */
  windbreak(side, h) {
    const { X, Z } = this,
      c = 0.64,
      w = 0.46,
      x = side * (X - c),
      n = this.used.length,
      zf = Z - this.D - 2.2,
      hex = vary(this.r, 0x4f9560, 0.07);
    this.claim(-X, -Z, X, -Z + c + w + 0.06);
    this.claim(side < 0 ? -X : X - c - w - 0.06, -Z, side < 0 ? -X + c + w + 0.06 : X, zf);
    for (let i = n; i < this.used.length; i++) this.used[i].edge = true;
    return this.do((mb, lod) => {
      if (lod > 1) {
        const g = -this.b.drop;
        mb.use(hex, M.LEAVES).box(-X + 0.2, g, -Z + 0.2, X - 0.2, h, -Z + c + w, 'xXYzZ');
        mb.box(x - w, g, -Z + c + w, x + w, h, zf, 'xXYZ');
        return;
      }
      const P = [
        [-side * (X - 0.7), -Z + c],
        [x, -Z + c],
        [x, zf],
      ];
      if (side > 0) P.reverse();
      fence(mb, P, 0, { kind: 'hedge', h, w, hex }, lod);
      if (!lod) {
        mb.use(0x8f7a64, M.WOOD);
        for (let z = -Z + 2; z < zf - 0.15; z += 2.4)
          mb.box(x - side * (w * 0.7) - 0.08, 0, z - 0.08, x - side * (w * 0.7) + 0.08, 0.5, z + 0.08, 'xXzZ');
      }
    });
  }
  tree(x, z, h, kind = 'round', e = 0.08) {
    const s = kind === 'column' || kind === 'pine' ? 0.7 : 1;
    return this.put(x, z, s, s, (mb, lod) => yardTree(mb, x, 0, z, h, { kind }, this.at(x, z), lod), e);
  }
  /** Big shared tree; r = crown radius that must stay inside the lot. */
  big(id, x, z, k, r = 2) {
    if (Math.abs(x) + r * 0.8 > this.X || Math.abs(z) + r * 0.8 > this.Z) return false;
    const yaw = this.q.f(0, 6);
    return this.put(x, z, 0.9, 0.9, (mb, lod) => {
      if (lod < 2) prop(mb, id, x, 0, z, yaw, k);
    });
  }
  render(mb, lod) {
    mb.setSeed(this.b.seed);
    const g = lod > 1 ? -this.b.drop : 0;
    for (const v of this.vols) {
      if (lod > 1 && v.tiny) continue;
      const { x0, z0, x1, z1, y1 } = v,
        y0 = v.y0 < 0.01 ? g : v.y0;
      if (lod > 1) {
        const p = v.pat || {},
          d = v.mat;
        mb.use(v.hex, v.mat);
        mb.facadeBox(
          x0,
          z0,
          x1,
          z1,
          y0,
          y1,
          { f: p.f ?? d, b: p.b ?? d, l: p.l ?? d, r: p.r ?? d },
          2.7,
          v.fh ?? 2.8,
          v.hex,
        );
      } else {
        mb.use(v.hex, v.mat);
        for (const [s, f] of [
          ['l', 'x'],
          ['r', 'X'],
          ['b', 'z'],
          ['f', 'Z'],
        ])
          if (!v.skip.includes(s)) mb.box(x0, y0, z0, x1, y1, z1, f);
        if (v.y0 > 0.01) mb.box(x0, y0, z0, x1, y1, z1, 'y');
      }
      roofOf(mb, v, lod);
      if (!v.top && v.flat !== false) mb.use(v.flat ?? 0xc3ccd2, M.ROOF_FLAT).box(x0, y1, z0, x1, y1, z1, 'Y');
      for (const k of v.skirts || []) skirt(mb, v, k.y, k, lod);
    }
    for (const f of this.doing) f(mb, lod);
    lotBase(this.b, mb, lod, {
      open:
        this.vols.reduce((s, v) => s + (v.y0 < 0.01 && !v.tiny ? (v.x1 - v.x0) * (v.z1 - v.z0) : 0), 0) <
        0.35 * this.b.w * this.b.d
          ? 'mix'
          : undefined,
      ...this.base,
      ...(this.fenced ? { rim: false } : {}),
      yards: this.areas,
      footprint: [...this.vols.filter((v) => v.y0 < 0.01 && !v.hollow), ...(this.holes || [])],
      front: this.gates.length ? this.gates : false,
    });
  }
  far() {
    const L = [
        ...this.vols
          .filter((v) => v.y0 < 0.01 && !v.tiny)
          .map((v) => ({
            v,
            B: [(v.x0 + v.x1) / 2, (v.z0 + v.z1) / 2, v.x1 - v.x0, v.z1 - v.z0, 0, v.y1 + (v.top?.rise ?? 0) * 0.55],
          })),
        ...this.far3.map((B) => ({ B })),
      ].sort((a, c) => c.B[2] * c.B[3] * c.B[5] - a.B[2] * a.B[3] * a.B[5]),
      m = this.vols[0];
    return {
      color: this.farHex ?? m.hex,
      roof: this.farRoof ?? m.top?.hex ?? 0xc3ccd2,
      fac: this.fac,
      boxes: L.slice(0, 3).map((q) => q.B),
    };
  }
}

// ------------------------------------------------------------------------------------------------ things of the farm (origin on the ground, front = +z unless said otherwise)
const wheel = (mb, x, y, z, r, w, hub = 0xe9c23c, seg = 10) =>
  at(mb, x, y, z, 0, () => {
    mb.rotateZ(-HALF);
    mb.use(0x4a5468, M.PLAIN).cyl(0, -w / 2, 0, r, w, seg, { capBottom: true });
    mb.use(hub, M.PLAIN).cyl(0, w / 2, 0, r * 0.55, 0.03, 6);
    mb.cyl(0, -w / 2 - 0.03, 0, r * 0.55, 0.03, 6, { cap: false, capBottom: true });
  });
function gasBottles(mb, x, lod) {
  if (lod) return;
  for (const s of [-0.22, 0.22]) {
    mb.use(0xb9c4cc, M.PLAIN).cyl(x + s, 0.05, 0.22, 0.17, 1.0, 8, { cap: false });
    mb.cyl(x + s, 1.05, 0.22, 0.17, 0.12, 8, { r1: 0.07 });
  }
  mb.use(0x8b99a8, M.PLAIN).box(x - 0.46, 0, 0.02, x + 0.46, 0.05, 0.42, 'xXYZ');
}
/** Stacked firewood between x0 and x1 against a wall, d deep. */
function woodPile(mb, x0, y, x1, h, d, lod) {
  if (lod > 1) return;
  mb.use(0xb98a5e, M.WOOD).box(x0, y, 0.03, x1, y + h, d, 'xXYZ');
  if (lod) return;
  const n = Math.round((x1 - x0) / 0.24),
    m = Math.round(h / 0.22);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++) {
      mb.use((i * 7 + j * 5) % 3 ? 0xe6cda0 : 0xd3ae82, M.PLAIN);
      disc(
        mb,
        x0 + 0.12 + (i * (x1 - x0 - 0.24)) / Math.max(1, n - 1),
        y + 0.11 + (j * (h - 0.22)) / Math.max(1, m - 1),
        d + 0.022,
        0.095,
        6,
        j,
      );
    }
  mb.use(0x9fb4c4, M.ROOF_METAL).box(x0 - 0.08, y + h + 0.04, 0.02, x1 + 0.08, y + h + 0.08, d + 0.1, 'xXyYZ');
}
/** Tractor, 1.7 x 3.2 m. */
function tractor(mb, x, z, yaw, hex, lod, cab = true) {
  if (lod > 1) return;
  at(mb, x, 0, z, yaw, () => {
    if (lod) {
      mb.use(hex, M.PLAIN).box(-0.35, 0.5, -0.2, 0.35, 1.35, 1.5, 'xXYZ');
      mb.use(0xb5d8f2, M.GLASS).box(-0.6, 0.6, -1.2, 0.6, 2.3, -0.2);
      return;
    }
    for (const s of [-1, 1]) {
      wheel(mb, s * 0.68, 0.66, -0.75, 0.66, 0.38, 0xf4f1ea, 12);
      wheel(mb, s * 0.6, 0.38, 1.05, 0.38, 0.26, 0xf4f1ea, 9);
      mb.use(hex, M.PLAIN).box(s * 0.68 - 0.26, 1.36, -1.35, s * 0.68 + 0.26, 1.44, -0.25, 'xXyYzZ');
    }
    mb.use(hex, M.PLAIN).box(-0.33, 0.62, 0.02, 0.33, 1.32, 1.55);
    mb.use(0x55657e, M.PLAIN).box(-0.3, 0.4, -1.1, 0.3, 0.62, 1.4, 'xXyYzZ');
    mb.box(-0.22, 0.75, 1.55, 0.22, 1.2, 1.58, 'xXYyZ');
    mb.use(0xfff0cc, M.EMISSIVE, 60);
    for (const s of [-1, 1]) mb.box(s * 0.25 - 0.05, 1.22, 1.55, s * 0.25 + 0.05, 1.3, 1.6, 'xXyYZ');
    mb.use(0x8b99a8, M.PLAIN).cyl(0.2, 1.32, 1, 0.035, 0.75, 6);
    if (cab) {
      mb.use(0xb5d8f2, M.GLASS).box(-0.4, 1.0, -1.05, 0.4, 2.15, 0.02, 'xXzZ');
      mb.use(0xf4f1ea, M.PLAIN).box(-0.52, 2.15, -1.2, 0.52, 2.28, 0.15, 'xXyYzZ');
      for (const a of [-0.42, 0.42]) for (const c of [-1.07, 0.04]) mb.cbox(a, 0.62, c, 0.06, 1.53, 0.06, 'xXzZ');
    } else {
      mb.use(0x55657e, M.PLAIN).cbox(0, 0.62, -0.75, 0.5, 0.45, 0.45);
      mb.cbox(0, 1.07, -0.95, 0.5, 0.45, 0.08);
      beam(mb.use(0x8b99a8, M.PLAIN), [-0.38, 1.0, -1.1], [-0.38, 2.2, -1.1], 0.06);
      beam(mb, [0.38, 1.0, -1.1], [0.38, 2.2, -1.1], 0.06);
      beam(mb, [-0.41, 2.2, -1.1], [0.41, 2.2, -1.1], 0.06);
    }
  });
}
/** Rice harvester, 2.1 x 4 m. */
function combine(mb, x, z, yaw, hex, lod) {
  if (lod > 1) return;
  at(mb, x, 0, z, yaw, () => {
    mb.use(hex, M.PLAIN).box(-0.9, 0.62, -1.7, 0.9, 1.95, 0.5, 'xXyYzZ');
    if (lod) return;
    mb.use(0x4a5468, M.PLAIN);
    for (const s of [-1, 1]) mb.box(s * 0.62 - 0.2, 0, -1.45, s * 0.62 + 0.2, 0.56, 0.75, 'xXYzZ');
    mb.use(0xf4f1ea, M.PLAIN).box(-0.9, 0.62, 0.5, -0.1, 1.5, 1.1, 'xXyYZ');
    mb.use(0xb5d8f2, M.GLASS).box(0.05, 1.1, 0.52, 0.86, 2.2, 1.25, 'xXzZ');
    mb.use(hex, M.PLAIN).box(0.05, 0.62, 0.52, 0.86, 1.1, 1.25, 'xXyzZ');
    mb.box(0, 2.2, 0.45, 0.92, 2.3, 1.32, 'xXyYzZ');
    mb.use(0x55657e, M.PLAIN).box(-0.98, 0.18, 1.35, 0.98, 0.5, 1.7, 'xXyYzZ');
    mb.use(0xe9c23c, M.PLAIN);
    for (let i = 0; i < 5; i++) beam(mb, [-0.88 + i * 0.44, 0.25, 1.7], [-0.88 + i * 0.44, 0.08, 2.1], 0.08);
    beam(mb.use(0xf4f1ea, M.PLAIN), [-0.6, 2.05, -1.4], [0.7, 2.6, 1.2], 0.2);
  });
}
function hayBale(mb, x, y, z, yaw, lod, hex = 0xe6d08e, r = 0.62) {
  if (lod > 1) return;
  at(mb, x, y + r, z, yaw, () => {
    mb.rotateZ(-HALF);
    mb.use(hex, hex === 0xf0f2ee ? M.PLAIN : M.WOOD).cyl(0, -0.6, 0, r, 1.2, lod ? 6 : 12, { capBottom: true });
  });
}
/** Row of drying rice: poles on trestles with sheaves hanging over them, along local x. */
function riceRack(mb, x, z, yaw, L, tiers, rng, lod) {
  if (lod > 1) return;
  at(mb, x, 0, z, yaw, () => {
    const y = 1.35,
      X = L / 2;
    mb.use(0xa87f58, M.WOOD);
    for (let i = 0, n = Math.max(2, Math.round(L / 2.6) + 1); i < n; i++) {
      const N = Math.max(2, Math.round((L - 0.3) / 0.62)),
        a = -X + 0.15 + ((L - 0.3) * (Math.round(((N - 1) * i) / (n - 1)) + 0.5)) / N;
      if (!lod)
        for (const s of [-1, 1])
          beam(mb, [a, -0.05, s * 0.5], [a, y + (tiers - 1) * 0.9 + 0.35, -s * 0.12], 0.07, 0.07, false);
    }
    for (let t = 0; t < tiers; t++) {
      const Y = y + t * 0.9,
        w = 0.36;
      if (!lod) beam(mb.use(0xa87f58, M.WOOD), [-X, Y, 0], [X, Y, 0], 0.08);
      const n = lod ? 1 : Math.max(2, Math.round((L - 0.3) / 0.62));
      for (let i = 0; i < n; i++) {
        const a = -X + 0.15 + ((L - 0.3) * i) / n,
          b = -X + 0.15 + ((L - 0.3) * (i + 1)) / n - (lod ? 0 : 0.05),
          h = 0.78 + (lod ? 0 : rng.f(-0.06, 0.06)),
          e = w * (lod ? 1 : rng.f(0.85, 1.1));
        mb.use(vary(rng, STRAW, 0.07), M.WOOD);
        for (const s of [1, -1]) {
          const q = [
            [a, Y - h, s * e],
            [b, Y - h, s * e],
            [b, Y + 0.07, s * 0.07],
            [a, Y + 0.07, s * 0.07],
          ];
          mb.quad(...(s > 0 ? q : q.reverse()));
        }
        mb.box(a, Y + 0.07, -0.07, b, Y + 0.07, 0.07, 'Y');
        if (!lod) {
          mb.quad([a, Y - h, -e], [a, Y - h, e], [a, Y + 0.07, 0.07], [a, Y + 0.07, -0.07]);
          mb.quad([b, Y - h, e], [b, Y - h, -e], [b, Y + 0.07, -0.07], [b, Y + 0.07, 0.07]);
        }
      }
    }
  });
}
/** Persimmon or other fruit tree with fruits. */
function fruitTree(mb, x, z, h, rng, lod, fruit = 0xf08a3c, few = 7) {
  if (lod > 1) return;
  const a = rng.f(0, 6.28),
    r = h * 0.3,
    g = rng.pick(GREENS),
    o = { low: mixHex(g, 0x2f7a62, 0.45), top: mixHex(g, 0xe0c060, 0.12), root: 0, rng: new Rng(rng.uint()) };
  if (lod) {
    lump(mb, x, h * 0.64, z, r * 1.15, r * 0.95, r * 1.15, { ...o, seg: 5, rings: 3 });
    return;
  }
  limb(
    mb,
    [
      [x, -0.1, z],
      [x + Math.cos(a) * 0.12, h * 0.32, z + Math.sin(a) * 0.12],
      [x, h * 0.6, z],
    ],
    0.13,
    0.06,
    5,
    0x8f7a64,
    { root: 0 },
  );
  const L = [
    [x + Math.cos(a) * r * 0.45, h * 0.6, z + Math.sin(a) * r * 0.45, r * 0.8, r * 0.66, r * 0.8],
    [x - Math.cos(a) * r * 0.45, h * 0.7, z - Math.sin(a) * r * 0.45, r * 0.78, r * 0.7, r * 0.78],
  ];
  crown(mb, L, { ...o, seg: 6, rings: 4 });
  mb.use(fruit, M.PLAIN);
  for (let i = 0; i < few; i++) {
    const q = L[i % 2],
      b = rng.f(0, 6.28),
      v = rng.f(-0.55, 0.35),
      c = Math.sqrt(1 - v * v);
    mb.sphere(
      q[0] + Math.cos(b) * c * q[3] * 1.0,
      q[1] + v * q[4],
      q[2] + Math.sin(b) * c * q[5] * 1.0,
      0.11,
      few < 7 ? 4 : 5,
      3,
    );
  }
}
function rock(mb, x, y, z, r, rng, lod, hex = 0xb9c0c2) {
  if (lod > 1) return;
  lump(mb, x, y + r * 0.2, z, r, r * 0.75, r * rng.f(0.75, 1), {
    rng: new Rng(rng.uint()),
    rough: 0.3,
    low: mixHex(hex, 0x5f6f88, 0.35),
    top: hex,
    seg: lod ? 4 : 6,
    rings: 3,
    open: true,
    mat: M.STONE,
    root: 99,
  });
}
function stoneLamp(mb, x, y, z, h, lod) {
  if (lod > 1) return;
  const k = h / 1.8;
  mb.use(0xc3c9c8, M.STONE);
  if (lod) {
    mb.cbox(x, y, z, 0.4 * k, h, 0.4 * k);
    return;
  }
  mb.cbox(x, y, z, 0.62 * k, 0.18 * k, 0.62 * k);
  mb.cyl(x, y + 0.18 * k, z, 0.14 * k, 0.85 * k, 7, { cap: false });
  mb.cbox(x, y + 1.03 * k, z, 0.5 * k, 0.1 * k, 0.5 * k, 'xXyYzZ');
  mb.use(0xfff0cc, M.EMISSIVE, 90).cbox(x, y + 1.13 * k, z, 0.3 * k, 0.28 * k, 0.3 * k, 'xXzZ');
  mb.use(0xb9c0c2, M.STONE).cyl(x, y + 1.41 * k, z, 0.44 * k, 0.28 * k, 4, {
    r1: 0.08 * k,
    capBottom: true,
    a0: Math.PI / 4,
    a1: Math.PI / 4 + TAU,
  });
  mb.sphere(x, y + 1.74 * k, z, 0.08 * k, 5, 3);
}
/** Well with a little roof, 1.5 x 1.5 m. */
function well(mb, x, z, lod, roof = 0x5f6f88) {
  if (lod > 1) return;
  mb.use(0xb9c0c2, M.STONE).cyl(x, 0, z, 0.55, 0.75, lod ? 6 : 10, { cap: false });
  mb.use(0x6fb0d0, M.WATER_STILL).cyl(x, 0.5, z, 0.45, 0.01, 8);
  if (lod) return;
  mb.use(0xc3c9c8, M.STONE);
  sweep(
    mb,
    Array.from({ length: 10 }, (_, i) => [x + Math.cos((i / 10) * -TAU) * 0.5, z + Math.sin((i / 10) * -TAU) * 0.5]),
    [
      [-0.1, 0.45],
      [-0.1, 0.84],
      [0.09, 0.84],
      [0.09, 0.72],
    ],
    { closed: true },
  );
  for (const s of [-1, 1]) mb.use(0x8f6a4a, M.WOOD).cbox(x + s * 0.72, 0, z, 0.1, 2.1, 0.1, 'xXzZ');
  beam(mb, [x - 0.67, 1.85, z], [x + 0.67, 1.85, z], 0.1);
  mb.use(roof, M.ROOF_TILE).gable(x - 0.75, z - 0.5, x + 0.75, z + 0.5, 2.1, 0.35, {
    over: 0.2,
    th: 0.08,
    gableHex: 0x8f6a4a,
    gableMat: M.WOOD,
  });
  mb.use(0xa87f58, M.WOOD).cyl(x + 0.15, 1.15, z, 0.13, 0.26, 7, { r1: 0.16 });
  beam(mb.use(0xe0c581, M.PLAIN), [x + 0.15, 1.38, z], [x + 0.15, 1.8, z], 0.02, 0.02, false);
}
function cow(mb, x, z, yaw, rng, lod) {
  if (lod) return;
  const br = rng.chance(0.25),
    c = br ? 0xc08a5e : 0xf4f1ea,
    d = br ? 0xa8714a : 0x55607a,
    low = rng.chance(0.45);
  at(mb, x, 0, z, yaw, () => {
    mb.use(c, M.PLAIN).box(-0.34, 0.68, -0.8, 0.34, 1.38, 0.72, 'xXyYzZ');
    for (const s of [-1, 1]) for (const e of [-0.68, 0.56]) mb.cbox(s * 0.22, 0, e, 0.15, 0.68, 0.16, 'xXzZ');
    mb.use(d, M.PLAIN);
    for (const s of [-1, 1]) {
      const a = rng.f(-0.7, 0),
        b = a + rng.f(0.35, 0.7);
      mb.box(s * 0.36, 0.9, a, s * 0.36, 1.36, b, s > 0 ? 'X' : 'x');
    }
    mb.box(-0.22, 1.402, -0.5, 0.25, 1.402, 0.3, 'Y');
    const y = low ? 0.35 : 1.25,
      z0 = low ? 0.95 : 0.85;
    beam(mb.use(c, M.PLAIN), [0, 1.15, 0.6], [0, y + 0.15, z0 + 0.1], 0.3, 0.36, false);
    mb.box(-0.16, y, z0, 0.16, y + 0.36, z0 + 0.5, 'xXyYzZ');
    mb.use(0xf2b8b8, M.PLAIN).box(-0.13, y + 0.02, z0 + 0.5, 0.13, y + 0.2, z0 + 0.56, 'xXyYZ');
    mb.use(d, M.PLAIN);
    for (const s of [-1, 1]) mb.box(s * 0.16, y + 0.24, z0 + 0.06, s * 0.33, y + 0.34, z0 + 0.12, 'xXyYzZ');
    mb.box(-0.03, 0.6, -0.86, 0.03, 1.3, -0.82, 'xXyzZ');
  });
}
function hen(mb, x, z, yaw, hex, lod) {
  if (lod) return;
  at(mb, x, 0, z, yaw, () => {
    mb.use(hex, M.PLAIN).sphere(0, 0.24, 0, 0.15, 6, 4, { sy: 0.85 });
    mb.cbox(0, 0.3, 0.13, 0.08, 0.17, 0.09, 'xXyYzZ');
    mb.use(0xe5522f, M.PLAIN).cbox(0, 0.47, 0.14, 0.03, 0.05, 0.08);
    mb.use(0xf2b33c, M.PLAIN).cbox(0, 0.38, 0.2, 0.03, 0.03, 0.05, 'xXyYZ');
    mb.cbox(0, 0, 0, 0.03, 0.12, 0.03, 'xXzZ');
  });
}
function scarecrow(mb, x, z, yaw, hex, lod) {
  if (lod) return;
  at(mb, x, 0, z, yaw, () => {
    mb.use(0xa87f58, M.WOOD).cbox(0, 0, 0, 0.07, 1.5, 0.07, 'xXzZ');
    mb.cbox(0, 1.22, 0, 1.5, 0.06, 0.06, 'xXyYzZ');
    mb.use(hex, M.PLAIN).box(-0.55, 1.0, -0.1, 0.55, 1.42, 0.1, 'xXyYzZ');
    mb.box(-0.25, 0.62, -0.09, 0.25, 1.0, 0.09, 'xXyzZ');
    mb.use(0xf2e4d0, M.PLAIN).sphere(0, 1.6, 0, 0.17, 7, 5);
    mb.use(0xe0c581, M.WOOD).cyl(0, 1.66, 0, 0.36, 0.22, 9, { r1: 0.03, capBottom: true });
  });
}
/** Oil or water tank on legs. */
function tank(mb, x, z, yaw, lod, hex = 0xd3dade) {
  if (lod > 1) return;
  at(mb, x, 0, z, yaw, () => {
    if (!lod) {
      mb.use(0x7f93a8, M.PLAIN);
      for (const a of [-0.5, 0.5]) for (const c of [-0.25, 0.25]) mb.cbox(a, 0, c, 0.06, 1, 0.06, 'xXzZ');
    }
    mb.use(hex, M.PLAIN).cbox(0, 1, 0, 1.3, 0.8, 0.65, 'xXyYzZ');
  });
}
function crates(mb, x, z, n, rng, lod) {
  if (lod) return;
  for (let i = 0; i < n; i++) {
    const X = x + (i % 2) * 0.64 - 0.32,
      k = 1 + rng.i(0, 3),
      c = rng.pick([0xf2c33c, 0x5e9fd8, 0xe5774f, 0x6fb45c]);
    for (let j = 0; j < k; j++) {
      mb.use(j % 2 ? mixHex(c, 0xffffff, 0.15) : c, M.PLAIN).cbox(X, j * 0.31, z + (i >> 1) * 0.46, 0.56, 0.28, 0.38);
    }
  }
}
/** Water wheel: axle along local x at (x, y, z), radius r, width w. */
function waterWheel(mb, x, y, z, r, w, a0, lod) {
  if (lod > 1) return;
  at(mb, x, y, z, 0, () => {
    const n = lod ? 8 : 16,
      W = w / 2;
    mb.use(0x8f6a4a, M.WOOD);
    const P = (i, q) => {
      const a = a0 + (i / n) * TAU;
      return [Math.sin(a) * q, Math.cos(a) * q];
    };
    for (const s of [-1, 1])
      for (let i = 0; i < n; i++) {
        const [z0, y0] = P(i, r),
          [z1, y1] = P(i + 1, r),
          [z2, y2] = P(i + 1, r * 0.8),
          [z3, y3] = P(i, r * 0.8),
          X = s * W,
          o = s * (W - 0.07);
        let q = [
          [X, y3, z3],
          [X, y2, z2],
          [X, y1, z1],
          [X, y0, z0],
        ];
        if (s > 0) q.reverse();
        mb.quad(...q);
        if (lod) {
          mb.quad(...q.reverse());
          continue;
        }
        q = [
          [o, y3, z3],
          [o, y2, z2],
          [o, y1, z1],
          [o, y0, z0],
        ];
        if (s < 0) q.reverse();
        mb.quad(...q);
      }
    if (lod) {
      const D = r * 0.8;
      mb.use(0xa87f58, M.WOOD).box(-W * 0.9, -0.1, -D, W * 0.9, 0.1, D, 'YyzZ');
      return;
    }
    mb.use(0xa87f58, M.WOOD);
    for (let i = 0; i < n; i++) {
      const [z0, y0] = P(i, r * 0.99),
        [z1, y1] = P(i + 0.45, r * 0.8);
      mb.quad([-W + 0.07, y0, z0], [W - 0.07, y0, z0], [W - 0.07, y1, z1], [-W + 0.07, y1, z1]);
      mb.quad([W - 0.07, y0, z0], [-W + 0.07, y0, z0], [-W + 0.07, y1, z1], [W - 0.07, y1, z1]);
    }
    mb.use(0x7d5f45, M.WOOD);
    for (const s of [-1, 1])
      for (let i = 0; i < 4; i++) {
        const [z0, y0] = P(i * 2, r * 0.82),
          [z1, y1] = P(i * 2 + 8, r * 0.82),
          X = s * (W - 0.17);
        beam(mb, [X, y0, z0], [X, y1, z1], 0.05 + i * 0.03, 0.12, false);
      }
    beam(mb, [-W - 0.35, 0, 0], [W + 0.6, 0, 0], 0.22);
  });
}
/** Vegetable rows in a rectangle: raised beds along its longer side, every row with its own crop. q.kind: 'mix' | 'leaf' | 'tea' ... */
const CROP = ['leaf', 'cabbage', 'leek', 'pole', 'corn', 'mulch', 'arch', 'flower', 'soil', 'leaf', 'cabbage'];
function crops(S, q, { step = 1.15, kinds = CROP, soil = 0xb99e7c } = {}) {
  const w = q.x1 - q.x0,
    d = q.z1 - q.z0,
    X = w >= d,
    L = (X ? w : d) - 0.5,
    D = X ? d : w,
    n = Math.max(1, Math.floor((D - 0.2) / step)),
    r = S.q,
    R = Array.from({ length: n }, () => ({
      k: r.pick(kinds),
      c: r.pick(GREENS),
      f: r.f(0.75, 1),
      b: r.pick([0xf2a9c0, 0xf2d95c, 0xe98aa8, 0xd9bbe0, 0xf4f0e2]),
    }));
  S.area(q, 'soil', vary(r, soil, 0.05));
  for (let i = 1; i < n; i++) if (r.chance(0.4)) R[i] = { ...R[i - 1] };
  S.do((mb, lod) => {
    if (lod > 1) return;
    const g = S.at(q.x0, q.z0, 5);
    at(mb, (q.x0 + q.x1) / 2, 0, (q.z0 + q.z1) / 2, X ? 0 : HALF, () => {
      for (let i = 0; i < n; i++) {
        const o = R[i],
          z = -D / 2 + (D * (i + 0.5)) / n,
          l = L / 2,
          P = [
            [-l, z],
            [l, z],
          ],
          big = L * o.f;
        if (lod) {
          if (o.k !== 'soil') {
            const h = { pole: 1.5, corn: 1.6, leek: 0.45, tea: 0.9, arch: 0.7 }[o.k] ?? 0.4;
            mb.use(o.k === 'arch' ? 0xe9f2f0 : o.k === 'flower' ? 0xeab0c8 : o.c, M.LEAVES);
            sweep(
              mb,
              P,
              [
                [-0.36, 0],
                [-0.24, h],
                [0.24, h],
                [0.36, 0],
              ],
              { caps: false },
            );
          }
          continue;
        }
        if (o.k !== 'tea') {
          mb.use(o.k === 'mulch' ? 0xb4bfc8 : mixHex(soil, 0x8f6a4a, 0.22), o.k === 'mulch' ? M.PLAIN : M.SOIL);
          sweep(mb, P, [
            [-0.4, 0],
            [-0.3, 0.16],
            [0.3, 0.16],
            [0.4, 0],
          ]);
        }
        const E = [
          [-l + 0.1, z],
          [-l + big - 0.1, z],
        ];
        if (o.k === 'leaf' || o.k === 'flower') {
          for (let s = 0, N = Math.max(1, Math.round(big / 1.7)); s < N; s++) {
            const a = E[0][0] + (s * (big - 0.2)) / N,
              b = E[0][0] + ((s + 1) * (big - 0.2)) / N - 0.08,
              h = g.f(0.32, 0.46),
              t = g.f(0.2, 0.27);
            mb.use(mixHex(o.c, 0xf2f6a0, g.f(0, 0.25)), M.LEAVES);
            sweep(
              mb,
              [
                [a, z],
                [b, z],
              ],
              [
                [-t, 0.12],
                [-t * 0.75, h],
                [t * 0.75, h],
                [t, 0.12],
              ],
            );
            if (o.k === 'flower') {
              mb.use(mixHex(o.b, 0xffffff, g.f(0, 0.2)), M.LEAVES);
              sweep(
                mb,
                [
                  [a + 0.06, z],
                  [b - 0.06, z],
                ],
                [
                  [-t * 0.6, h + 0.02],
                  [-t * 0.4, h + 0.13],
                  [t * 0.4, h + 0.13],
                  [t * 0.6, h + 0.02],
                ],
              );
            }
          }
        } else if (o.k === 'cabbage' || o.k === 'mulch') {
          const N = Math.min(14, Math.floor(big / 0.62));
          mb.use(o.k === 'mulch' ? o.c : mixHex(o.c, 0xe3f2d0, 0.35), M.LEAVES);
          for (let s = 0; s < N; s++)
            mb.sphere(-l + 0.35 + (s * (big - 0.7)) / Math.max(1, N - 1), 0.14, z, g.f(0.18, 0.25), 5, 2, {
              half: true,
              sy: 1.1,
            });
        } else if (o.k === 'leek') {
          mb.use(0x8fc49a, M.LEAVES);
          for (const s of [-0.12, 0.12])
            sweep(
              mb,
              [
                [E[0][0], z + s],
                [E[1][0], z + s],
              ],
              [
                [-0.05, 0.14],
                [-0.015, 0.62],
                [0.015, 0.62],
                [0.05, 0.14],
              ],
            );
        } else if (o.k === 'corn') {
          for (const s of [-0.14, 0.14]) {
            mb.use(s > 0 ? o.c : mixHex(o.c, 0xf2f6a0, 0.2), M.LEAVES);
            sweep(
              mb,
              [
                [E[0][0] + (s > 0 ? 0.06 : 0), z + s],
                [E[1][0] - (s > 0 ? 0.06 : 0), z + s],
              ],
              [
                [-0.1, 0.14],
                [-0.17, 0.9],
                [0, 1.75],
                [0.17, 0.9],
                [0.1, 0.14],
              ],
            );
          }
        } else if (o.k === 'pole') {
          const N = Math.max(2, Math.round(big / 1.3));
          mb.use(0xd8be86, M.WOOD);
          for (let s = 0; s < N; s++) {
            const a = lerp(E[0][0] + 0.1, E[1][0] - 0.1, s / (N - 1));
            for (const e of [-1, 1])
              beam(mb, [a + e * 0.03, 0.1, z + e * 0.36], [a + e * 0.03, 1.95, z - e * 0.08], 0.035, 0.035, false);
          }
          mb.use(o.c, M.LEAVES);
          sweep(mb, E, [
            [-0.3, 0.16],
            [-0.14, 1.45],
            [0.14, 1.45],
            [0.3, 0.16],
          ]);
          const f = g.pick([0xe5522f, 0x7a5fa8, 0xf2b33c]);
          mb.use(f, M.PLAIN);
          for (let s = 0; s < Math.min(8, big); s++) {
            const e = g.sign();
            mb.sphere(g.f(E[0][0] + 0.2, E[1][0] - 0.2), g.f(0.5, 1.2), z + e * 0.24, 0.08, 5, 3);
          }
        } else if (o.k === 'arch') {
          mb.use(0xeaf3f2, M.PLAIN);
          sweep(mb, E, [
            [-0.38, 0.03],
            [-0.34, 0.38],
            [-0.18, 0.6],
            [0, 0.66],
            [0.18, 0.6],
            [0.34, 0.38],
            [0.38, 0.03],
          ]);
        } else if (o.k === 'tea') {
          mb.use(o.c, M.LEAVES);
          const Z = [
            [-l, z],
            [-l + big, z],
          ];
          sweep(mb, Z, [
            [-0.5, 0],
            [-0.6, 0.45],
            [-0.42, 0.8],
            [0, 0.94],
            [0.42, 0.8],
            [0.6, 0.45],
            [0.5, 0],
          ]);
        }
      }
    });
  });
}
/** Plastic tunnel: upright sides, round top, hoops, doors in the front end. axis = direction of the tunnel. */
function tunnel(mb, q, { side = 1.3, rise = 1.4, axis = 'z', hex = 0xe4f1f1, open = false, base = 0 }, lod) {
  const { x0, z0, x1, z1 } = q;
  if (lod > 1) {
    const Z = axis === 'z';
    mb.use(mixHex(hex, 0x6f8796, 0.25), M.PLAIN).box(x0, base, z0, x1, side, z1, Z ? 'xX' : 'zZ');
    /* the mean of the film with its ribs and what grows behind it */ mb.use(mixHex(hex, 0xffffff, 0.2), M.PLAIN).box(
      x0,
      base,
      z0,
      x1,
      side,
      z1,
      Z ? 'zZ' : 'xX',
    );
    barrelRoof(mb, x0, z0, x1, z1, side, { rise, axis, hex, mat: M.PLAIN, wall: hex }, 2);
    return;
  }
  const b = lod ? 0 : 0.45;
  mb.use(hex, M.GLASS_ROOF).box(x0, b, z0, x1, side, z1, axis === 'z' ? 'xX' : 'zZ');
  mb.use(mixHex(hex, 0xffffff, 0.35), M.PLAIN).box(x0, 0, z0, x1, side, z1, axis === 'z' ? 'zZ' : 'xX');
  if (b) {
    mb.use(open ? 0x7fbf63 : 0xa9c9c0, open ? M.LEAVES : M.PLAIN);
    mb.box(x0 + 0.02, 0, z0 + 0.02, x1 - 0.02, b, z1 - 0.02, axis === 'z' ? 'xX' : 'zZ');
  }
  barrelRoof(
    mb,
    x0,
    z0,
    x1,
    z1,
    side,
    { rise, axis, hex, mat: M.GLASS_ROOF, wall: mixHex(hex, 0xffffff, 0.35), over: 0, ribs: lod ? 0 : 1.5, seg: 8 },
    lod,
  );
  if (lod) return;
  onSide(mb, q, axis === 'z' ? 'f' : 'r', (L) => {
    const w = Math.min(1.7, L * 0.45);
    mb.use(0xb9c4cc, M.PLAIN);
    for (const x of [L / 2 - w / 2, L / 2 + w / 2]) mb.box(x - 0.03, 0, 0, x + 0.03, 2, 0.05, 'xXYZ');
    mb.box(L / 2 - w / 2 - 0.1, 2.0, 0, L / 2 + w / 2 + 0.1, 2.07, 0.06, 'xXyYZ');
    mb.use(open ? 0x7fbf63 : 0xcfe3e6, open ? M.LEAVES : M.PLAIN).box(
      L / 2 - w / 2 + 0.03,
      0.04,
      0.03,
      L / 2 + w / 2 - 0.03,
      1.98,
      0.03,
      'Z',
    );
    if (!open) {
      mb.use(0xb9c4cc, M.PLAIN).box(L / 2 - 0.025, 0.04, 0.03, L / 2 + 0.025, 1.98, 0.055, 'xXZ');
    }
  });
}
/** Drying persimmons on strings under an eave, wall frame. */
function kaki(mb, x0, x1, y, z, lod) {
  if (lod) return;
  beam(mb.use(0xd8be86, M.WOOD), [x0, y, z], [x1, y, z], 0.05);
  const n = clamp(Math.round((x1 - x0) / 0.24), 2, 9);
  for (let i = 0; i < n; i++) {
    const x = lerp(x0 + 0.12, x1 - 0.12, i / (n - 1));
    beam(mb.use(0xe9dcc0, M.PLAIN), [x, y - 0.95, z], [x, y - 0.02, z], 0.014, 0.014, false);
    mb.use(0xf08a3c, M.PLAIN);
    for (let j = 0; j < 4; j++) mb.cyl(x, y - 0.95 + j * 0.23, z, 0.055, 0.1, 5, { r1: 0.035, capBottom: true });
  }
}
/** Things that stand about in a farmyard. */
const YARDTHINGS = {
  tractor: [
    2,
    3.6,
    (S) => {
      const h = S.q.pick(MACHINE),
        c = S.q.chance(0.6),
        t = S.q.pick([0, Math.PI]) + S.q.f(-0.12, 0.12);
      return (mb, lod, x, z) => tractor(mb, x, z, t, h, lod, c);
    },
  ],
  kei: [
    1.9,
    3.8,
    (S) => {
      const t = S.q.pick([0, Math.PI]);
      return (mb, lod, x, z) => {
        if (lod < 2) prop(mb, 'truck_kei', x, 0, z, t);
      };
    },
  ],
  car: [
    2.2,
    5,
    (S) => {
      const t = S.q.pick([0, Math.PI]),
        k = S.q.pick(['car_kei', 'car_wagon', 'car_compact', 'car_suv']);
      return (mb, lod, x, z) => {
        if (lod < 2) prop(mb, k, x, 0, z, t);
      };
    },
  ],
  bales: [
    2.8,
    1.5,
    (S) => {
      const w = S.q.chance(0.4) ? 0xf0f2ee : 0xe6d08e;
      return (mb, lod, x, z) => {
        hayBale(mb, x - 0.68, 0, z, 0, lod, w);
        hayBale(mb, x + 0.68, 0, z, 0, lod, w);
        if (!lod) hayBale(mb, x, 1.13, z, 0, lod, w, 0.58);
      };
    },
  ],
  well: [
    1.9,
    1.7,
    (S) => {
      const h = S.roof;
      return (mb, lod, x, z) => well(mb, x, z, lod, h);
    },
  ],
  crates: [1.4, 1, () => (mb, lod, x, z, S) => crates(mb, x, z - 0.23, 4, S.at(x, z), lod)],
  tank: [1.5, 0.9, () => (mb, lod, x, z) => tank(mb, x, z, 0, lod)],
  hens: [
    2.4,
    1.8,
    (S) => {
      const h = S.q.pick([0xf8f4ea, 0xc98a5a, 0xf8f4ea]);
      return (mb, lod, x, z, T) => {
        const g = T.at(x, z);
        for (let i = 0; i < 4; i++)
          hen(mb, x - 0.9 + i * 0.58, z + g.f(-0.6, 0.6), g.f(0, 6), i % 3 ? h : 0xc98a5a, lod);
      };
    },
  ],
  laundry: [3.6, 1.6, () => (mb, lod, x, z, S) => laundryFrame(mb, x - 1.5, x + 1.5, z, 0, S.at(x, z), lod)],
  daikon: [
    2.6,
    1,
    () => (mb, lod, x, z) => {
      if (lod) return;
      mb.use(0xa87f58, M.WOOD);
      for (const s of [-1, 1])
        for (const e of [-1, 1])
          beam(mb, [x + s * 1.1, 0, z + e * 0.35], [x + s * 1.1, 1.95, z - e * 0.05], 0.06, 0.06, false);
      for (const y of [1.0, 1.8]) {
        beam(mb.use(0xd8be86, M.WOOD), [x - 1.25, y, z], [x + 1.25, y, z], 0.05);
        for (let i = 0; i < 11; i++) {
          const X = x - 1 + i * 0.2;
          mb.use(0xf8f6ea, M.PLAIN).cyl(X, y - 0.52, z, 0.02, 0.42, 5, { r1: 0.05, cap: false });
          mb.use(0x7fbf63, M.LEAVES).cyl(X, y - 0.1, z, 0.05, 0.07, 5, { r1: 0.08 });
        }
      }
    },
  ],
  doghouse: [
    1.1,
    1.3,
    (S) => {
      const c = S.q.pick(SHEET);
      return (mb, lod, x, z) => {
        if (lod) return;
        mb.use(0xd3ae82, M.WOOD).cbox(x, 0, z, 0.7, 0.6, 0.85, 'xXzZ');
        mb.use(c, M.ROOF_SHINGLE).gable(x - 0.35, z - 0.425, x + 0.35, z + 0.425, 0.6, 0.28, {
          axis: 'z',
          over: 0.08,
          th: 0.05,
          gableHex: 0xd3ae82,
          gableMat: M.WOOD,
        });
        mb.use(0x5f5548, M.PLAIN).box(x - 0.17, 0, z + 0.45, x + 0.17, 0.42, z + 0.45, 'Z');
      };
    },
  ],
};
/** Puts up to n of the named things on free ground. */
function scene(S, names, n, q) {
  const L = names.slice();
  for (let i = L.length - 1; i > 0; i--) {
    const j = S.q.i(0, i);
    [L[i], L[j]] = [L[j], L[i]];
  }
  let k = 0;
  for (const id of L) {
    if (k >= n) break;
    const [w, d, mk] = YARDTHINGS[id],
      fn = mk(S);
    k += S.scatter(1, w, d, (mb, lod, x, z) => fn(mb, lod, x, z, S), q, 0.15);
  }
  return k;
}

// ------------------------------------------------------------------------------------------------ houses and outbuildings
/** Wall finish of a style: colours and what is nailed on it. */
function skin(S, style) {
  const r = S.r,
    t = r.pick(TIMBER);
  if (style === 'old') {
    const clay = r.chance(0.4);
    return {
      hex: vary(r, r.pick(clay ? CLAY : PLASTER), 0.03),
      mat: M.PLASTER,
      dado: r.chance(0.75) ? r.pick(BOARD) : 0,
      posts: r.chance(0.75) ? t : 0,
      frame: t,
      glass: 0xf2e6cc,
      dadoH: r.f(0.85, 1.25),
    };
  }
  if (style === 'board')
    return {
      hex: vary(r, r.pick(BOARD), 0.05),
      mat: M.WOOD,
      dado: 0,
      posts: r.chance(0.4) ? mixHex(t, 0x55504c, 0.3) : 0,
      frame: r.pick([0xf4f1ea, t, 0x55657e]),
      dadoH: 1,
    };
  return {
    hex: vary(r, r.pick(SIDING), 0.03),
    mat: r.pick([M.PLASTER, M.PLASTER, M.WOOD, M.TILE_SMALL]),
    dado: r.chance(0.35) ? r.pick([0xb9a48c, 0xc98468, 0xa9b4bc, 0xcdb28c]) : 0,
    dadoMat: M.BRICK,
    posts: 0,
    frame: r.pick([0xf8f6f0, 0x7d8b9c, 0x8f6a4a]),
    dadoH: r.f(0.7, 1.1),
  };
}
const HOUSEPAT = { f: M.WIN_DOUBLE, b: M.WIN_SMALL, l: M.WIN_SMALL, r: M.WIN_SMALL };
/** Main house: body, porch wing (px = side where the entrance lies, -1 | 1) and optional low wing at one side. Returns the plan that dress() needs. */
function house(S, q, o) {
  const r = S.r,
    two = o.floors > 1,
    sk = o.skin || skin(S, o.style),
    H = o.H ?? (two ? r.f(5.6, 5.9) : r.f(2.95, 3.25)),
    W = q.x1 - q.x0,
    skirts = [],
    th = o.top.th > 0.3,
    room = Math.min(q.x0 + S.X, S.X - q.x1, q.z0 + S.Z) - 0.12;
  const over = Math.min(o.top.over, room),
    rh = o.skirtHex ?? o.top.hex;
  if (two && o.skirts !== '')
    skirts.push({
      y: r.f(3.02, 3.2),
      sides: o.skirts ?? 'frbl',
      o: Math.min(r.f(0.85, 1.15), room),
      k: 0.42,
      hex: rh,
      mat: o.skirtMat ?? M.ROOF_TILE,
    });
  const v = S.vol(q, {
      hex: sk.hex,
      mat: sk.mat,
      y1: H,
      fh: two ? H / 2 : H,
      pat: HOUSEPAT,
      top: { axis: 'x', ...o.top, over },
      skirts,
    }),
    p = { v, sk, o, two, H, px: o.px ?? r.sign() },
    pw = Math.min(r.f(2.3, 3.1), W * 0.32);
  if (o.porch !== false) {
    const c = p.px < 0 ? q.x0 + 0.5 + pw / 2 + r.f(0, W * 0.1) : q.x1 - 0.5 - pw / 2 - r.f(0, W * 0.1),
      d = Math.max(o.porchD ?? r.f(1.2, 1.8), o.porchTop === 'hipgable' ? 1.66 : 0);
    p.porch = S.vol(
      { x0: c - pw / 2, x1: c + pw / 2, z0: q.z1, z1: q.z1 + d },
      {
        hex: sk.hex,
        mat: sk.mat,
        y1: 2.5,
        tiny: true,
        top: {
          kind: o.porchTop ?? 'gable',
          axis: 'z',
          rise: pw * 0.24,
          f: 0.5,
          over: 0.38,
          hex: rh,
          mat: M.ROOF_TILE,
          th: 0.13,
          orn: r.chance(0.5),
          gable: sk.hex,
          ridge: true,
        },
      },
    );
  }
  return p;
}
/** Openings, veranda, timbers and small things of a house, once all volumes stand. */
function dress(S, p) {
  const { v, sk, o, two, H } = p,
    r = S.r,
    q = S.q,
    F = S.face(v, 'f'),
    fr = sk.frame,
    W = F.L,
    old = o.style === 'old' || o.style === 'board',
    gl = sk.glass,
    fy = old ? 0.42 : 0.35;
  let x0 = 0.45,
    x1 = W - 0.45;
  if (p.porch) {
    const P = S.face(p.porch, 'f'),
      w = Math.min(1.72, P.L - 0.7);
    P.door(P.L / 2, w, 2.0, { kind: old || q.chance(0.5) ? 'lattice' : 'double', hex: old ? fr : 0x8f6a4a, step: 0 });
    P.put(P.L - 0.24, 1.6, 0.24, 0.35, 0.3, (mb, lod) => lampWall(mb, P.L - 0.24, 1.75, 0, 'box', {}, lod));
    for (const s of 'lr') {
      const f = S.face(p.porch, s);
      f.win(f.L / 2, 1.0, Math.min(0.6, f.L - 0.5), 0.8, { kind: 'fixed', hex: fr, sill: false });
      if (sk.dado) f.bar(0, 0.8, sk.dado, 0.03, sk.dadoMat ?? M.WOOD);
    }
    if (p.px < 0) x0 = p.porch.x1 - v.x0 + 0.45;
    else x1 = p.porch.x0 - v.x0 - 0.45;
  } else {
    const x = p.px < 0 ? 1.3 : W - 1.3;
    F.door(x, old ? 1.6 : 1.0, 2.05, {
      kind: old ? 'lattice' : 'panel',
      hex: old ? fr : q.pick([0x8f6a4a, 0x5f8a78, 0x7f93a8]),
      step: 0.16,
      canopy: two ? 0 : 0.7,
      lamp: false,
    });
    if (p.px < 0) x0 = 2.7;
    else x1 = W - 2.7;
  }
  // rooms towards the garden: tall sliding windows behind a veranda, or ordinary windows
  const deck = o.deck ?? r.chance(old ? 0.85 : 0.35),
    n = Math.max(1, Math.floor((x1 - x0) / 1.95)),
    sw = Math.min(1.75, (x1 - x0) / n - 0.16),
    dz = 0.95;
  let ok = 0;
  if (deck && S.free(v.x0 + x0 + 0.02, v.z1 + 0.06, v.x0 + x1 - 0.02, v.z1 + dz + 0.05, 0.02)) {
    for (let i = 0; i < n; i++)
      if (F.win(lerp(x0, x1, (i + 0.5) / n), fy + 0.06, sw, 1.86, { kind: 'sliding', hex: fr, glass: gl, sill: false }))
        ok++;
    if (ok) {
      const a = x0 - 0.1,
        b = x1 + 0.1;
      F.claim(a, b, 0, fy);
      F.ground(a, b, dz + 0.75);
      F.do((mb, lod) => {
        if (lod > 1) return;
        const w = 0xb98a5e;
        mb.use(w, M.WOOD).box(a, fy - 0.12, 0, b, fy, dz, 'xXyYZ');
        if (lod) return;
        mb.use(mixHex(w, 0x6b4f3a, 0.3), M.WOOD);
        const k = Math.max(2, Math.round((b - a) / 1.82));
        for (let i = 0; i <= k; i++) {
          const x = lerp(a + 0.08, b - 0.08, i / k);
          mb.box(x - 0.05, 0, dz - 0.14, x + 0.05, fy - 0.12, dz - 0.04, 'xXzZ');
          if (two || o.top.over > 0.8) mb.box(x - 0.05, fy, dz - 0.14, x + 0.05, 2.45, dz - 0.04, 'xXzZ');
        }
        const c = (a + b) / 2;
        mb.use(0xb9c0c2, M.STONE).box(c - 0.5, 0, dz + 0.08, c + 0.5, 0.2, dz + 0.5, 'xXYzZ');
      });
      if (old && r.chance(0.35))
        F.do((mb, lod) => kaki(mb, x0 + 0.4, x0 + Math.min(2.4, (x1 - x0) * 0.5), 2.36, 0.5, lod));
    }
  }
  if (!ok)
    F.row(old ? 0.75 : 0.55, old ? 1.4 : 1.6, { n, w: sw, x0, x1, vary: 0, kind: 'sliding', hex: fr, glass: gl });
  if (two) {
    const st = q.i(0, 2),
      by = 3.62;
    F.row(by, H - by - 0.5 > 1.4 ? 1.25 : Math.max(0.8, H - by - 0.55), {
      w: st ? 1.7 : 1.2,
      vary: 0,
      kind: 'sliding',
      hex: fr,
      glass: gl,
      pick: () => (st === 2 && old ? { grille: mixHex(fr, 0x8f6a4a, 0.5), grilleH: 0.7 } : {}),
    });
  }
  for (const s of 'lr') {
    const f = S.face(v, s);
    f.row(1.15, 0.95, { w: 1.4, x0: 0.7, x1: f.L - 0.7, skip: 0.2, kind: 'sliding', hex: fr });
    if (two) f.row(3.75, 0.95, { w: 1.3, x0: 0.7, x1: f.L - 0.7, skip: 0.25, kind: 'sliding', hex: fr });
    f.life(2);
  }
  const B = S.face(v, 'b');
  if (S.freeAt(B, W * 0.3 - 0.8, W * 0.3 + 0.8, 0.6))
    B.door(W * 0.3, 0.9, 2.0, { kind: old ? 'panel' : 'metal', step: 0.15 });
  B.row(1.35, 0.8, { w: 1.1, skip: 0.2, kind: 'sliding', hex: fr }).life(5);
  if (two) B.row(3.85, 0.85, { w: 1.2, skip: 0.3, kind: 'sliding', hex: fr });
  for (const s of 'frbl') {
    const f = S.face(v, s);
    if (sk.dado) f.bar(0, sk.dadoH, sk.dado, 0.05, sk.dadoMat ?? M.WOOD);
    if (sk.posts) {
      f.bar(H - 0.34, H - 0.18, sk.posts, 0.045);
      f.posts(0.02, H - 0.18, sk.posts, 1.95);
    }
  }
  return p;
}
/** White fireproof storehouse. to = side of its door. */
function kura(S, q, to, o = {}) {
  const r = S.r,
    X = q.x1 - q.x0 >= q.z1 - q.z0,
    H = o.H ?? r.f(4.3, 5.2),
    lat = r.chance(0.6),
    dk = r.pick([0x6f7f92, 0x7d8794, 0x86705e]),
    v = S.vol(q, {
      hex: 0xf6f3ea,
      y1: H,
      top: {
        kind: 'gable',
        axis: X ? 'x' : 'z',
        rise: (X ? q.z1 - q.z0 : q.x1 - q.x0) * 0.27,
        over: 0.42,
        th: 0.22,
        hex: o.hex ?? S.roof,
        mat: M.ROOF_TILE,
        orn: r.chance(0.3),
      },
    });
  return {
    v,
    dress() {
      const F = S.face(v, to),
        c = F.L / 2;
      F.put(c, 0, 3.0, 2.75, 0.3, (mb, lod) => {
        if (lod > 1) return;
        mb.use(0xe3e6e6, M.CONCRETE).box(c - 0.75, 0, 0, c + 0.75, 0.16, 0.3, 'xXYZ');
        if (lod) {
          mb.use(0x8f6a4a, M.WOOD).box(c - 0.55, 0.16, 0.1, c + 0.55, 2.1, 0.1, 'Z');
          return;
        }
        mb.use(0x8f6a4a, M.WOOD).box(c - 0.55, 0.16, 0.03, c + 0.55, 2.1, 0.03, 'Z');
        mb.use(0xe9e6dc, M.PLASTER);
        for (const s of [-1, 1]) {
          mb.box(c + s * 1.02 - 0.42, 0.18, 0, c + s * 1.02 + 0.42, 2.1, 0.16, 'xXyYZ');
          mb.box(c + s * 1.02 - 0.3, 0.32, 0.16, c + s * 1.02 + 0.3, 1.96, 0.21, 'xXyYZ');
        }
        mb.box(c - 1.5, 2.2, 0, c + 1.5, 2.36, 0.28, 'xXyYZ');
        mb.use(v.top.hex, M.ROOF_TILE).quad(
          [c - 1.5, 2.38, 0.29],
          [c + 1.5, 2.38, 0.29],
          [c + 1.5, 2.62, 0.0],
          [c - 1.5, 2.62, 0.0],
        );
      });
      F.ground(c - 1.2, c + 1.2, 1.4);
      for (const s of 'frbl') {
        const f = S.face(v, s);
        f.win(f.L / 2, H - 1.5, 0.7, 0.8, { kind: 'fixed', trim: 0xf8f6f0, hex: 0x55657e, nx: 3, sill: false });
        f.bar(0, lat ? 1.7 : 1.1, dk, 0.05, lat ? M.TILE_SMALL : M.WOOD).bar(
          H - 0.42,
          H - 0.2,
          0xf8f6f0,
          0.07,
          M.PLASTER,
        );
        if (!lat && f.L > 2) f.bar(1.12, 1.24, 0xe3e6e6, 0.08, M.PLASTER);
      }
    },
  };
}
/** Barn or machine shed. to = side of the gate; open = front without wall and machines inside. */
function barn(S, q, to, o = {}) {
  const r = S.r,
    W = q.x1 - q.x0,
    D = q.z1 - q.z0,
    X = W >= D,
    open = o.open ?? false,
    mat = o.mat ?? r.pick([M.WOOD, M.WOOD, M.CORRUGATED]),
    hex = o.hex ?? vary(r, r.pick(mat === M.WOOD ? BOARD : [0xcfd9dc, 0xb9c9d2, 0xe3e0d4, 0xa9c4b8]), 0.05),
    th = vary(r, o.roof ?? r.pick(SHEET), 0.05),
    H = o.H ?? r.f(3.0, 3.8),
    k = o.kind ?? r.weighted(['gable', 'gambrel', 'shed'], [3, open ? 0 : 1.4, open ? 2 : 0.6]),
    S2 = Math.min(W, D);
  const top = {
    kind: k,
    hex: th,
    over: 0.38,
    mat: k === 'gable' && r.chance(0.3) ? M.ROOF_TILE : M.ROOF_METAL,
    axis: X ? 'x' : 'z',
    rise: k === 'gambrel' ? S2 * 0.42 : k === 'shed' ? 0.9 : S2 * r.f(0.2, 0.32),
    high: 'b',
    gable: hex,
    ridge: true,
    th: 0.12,
  };
  if (o.axis) {
    top.axis = o.axis;
    top.rise = (o.axis === 'x' ? D : W) * (k === 'gambrel' ? 0.42 : 0.26);
  }
  const v = S.vol(q, {
    hex,
    mat,
    y1: H,
    skip: open ? to : '',
    hollow: open,
    top,
    pat: open ? { [to]: M.WIN_INDUSTRIAL } : {},
  });
  return {
    v,
    dress() {
      const F = S.face(v, to),
        L = F.L;
      if (open) {
        const seed = S.q.uint(),
          m = S.q.pick(MACHINE),
          m2 = S.q.pick(MACHINE);
        F.used.push([0, L, 0, H]);
        F.do((mb, lod) => {
          if (lod > 1) return;
          const DD = to === 'f' || to === 'b' ? D : W,
            g = new Rng(seed),
            n = Math.max(1, Math.round(L / 3.4));
          hollow(mb.use(mixHex(hex, 0x5f6f88, 0.25), mat), 0.05, 0, -DD + 0.05, L - 0.05, H, 0, 'xXzY');
          mb.use(mixHex(hex, 0x7d5f45, 0.35), M.WOOD);
          for (let i = 0; i <= n; i++) {
            const x = lerp(0.1, L - 0.1, i / n);
            mb.box(x - 0.09, 0, -0.2, x + 0.09, H - 0.28, -0.02, 'xXzZ');
          }
          mb.box(0.03, H - 0.28, -0.22, L - 0.03, H, 0, 'yZ');
          mb.use(0xc9bfa8, M.CONCRETE).box(0.05, 0.03, -DD + 0.05, L - 0.05, 0.03, -0.02, 'Y');
          mb.use(0xfff0cc, M.EMISSIVE, 60).box(
            L / 2 - 0.5,
            H - 0.3,
            -DD / 2 - 0.08,
            L / 2 + 0.5,
            H - 0.24,
            -DD / 2 + 0.08,
            'xXyzZ',
          );
          for (let i = 0; i < n; i++) {
            const x = lerp(0.1, L - 0.1, (i + 0.5) / n),
              k2 = g.next(),
              dd = Math.min(DD / 2, 2.3);
            if (DD < 3.4 || L / n < 2.3) {
              if (!lod)
                woodPile(mb, x - Math.min(1, L / n / 2 - 0.2), 0, x + Math.min(1, L / n / 2 - 0.2), 1.4, 0.6, lod);
            } else if (k2 < 0.4) tractor(mb, x, -dd, 0, m, lod, k2 < 0.25);
            else if (k2 < 0.58 && DD > 4.4 && L / n > 2.6) combine(mb, x, -DD / 2, 0, m2, lod);
            else if (k2 < 0.8) {
              hayBale(mb, x - 0.4, 0, -dd, HALF, lod);
              if (!lod) hayBale(mb, x + 0.85, 0, -dd - 0.1, HALF, lod);
            } else crates(mb, x, -dd, 6, g, lod);
          }
        });
        F.ground(0.1, L - 0.1, 1.6);
      } else {
        const w = Math.min(3.2, L * 0.6),
          h = Math.min(2.7, H - 0.45),
          c = L * (L > 6 ? S.q.f(0.36, 0.64) : 0.5),
          dh = S.q.pick([0xb5614c, 0x5e8fc2, 0x7d6552, 0xe3e6e6, 0x6e9a78]),
          roll = mat === M.CORRUGATED && S.q.chance(0.6),
          ajar = S.q.chance(0.4) ? 0.35 : 0;
        if (
          F.put(c, 0, w + 0.5 + ajar, h + 0.3, 0.2, (mb, lod) => {
            if (lod > 1) {
              mb.use(dh, M.WOOD).box(c - w / 2, -mb.lot.drop, 0.3, c + w / 2, h, 0.3, 'Z');
              return;
            }
            if (roll) {
              rollerDoor(mb, c - w / 2, c + w / 2, 0, 0, h, { hex: mixHex(dh, 0xe3e6e6, 0.6) }, lod);
              return;
            }
            if (lod) {
              mb.use(dh, M.WOOD).box(c - w / 2, 0, 0.1, c + w / 2, h, 0.1, 'Z');
              return;
            }
            mb.use(0x5f5548, M.PLAIN).box(c - 0.3 - ajar, 0, 0.022, c + 0.3 + ajar, h, 0.022, 'Z');
            for (const s of [-1, 1]) {
              const a = s < 0 ? c - w / 2 - ajar / 2 : c + 0.02 + ajar / 2,
                b = a + w / 2 - 0.02;
              mb.use(dh, M.WOOD).box(a, 0.05, 0.05, b, h, 0.11, 'xXyYZ');
              mb.use(mixHex(dh, 0xffffff, 0.75), M.PLAIN);
              for (const y of [0.07, h - 0.19]) mb.box(a + 0.02, y, 0.11, b - 0.02, y + 0.12, 0.135, 'xXyYZ');
              for (const x of [a + 0.02, b - 0.14]) mb.box(x, 0.21, 0.11, x + 0.12, h - 0.21, 0.135, 'xXZ');
              beam(mb, [a + 0.16, 0.24, 0.115], [b - 0.16, h - 0.24, 0.115], 0.016, 0.11, false);
            }
            mb.use(0x7f93a8, M.PLAIN).box(c - w / 2 - 0.2, h + 0.06, 0, c + w / 2 + 0.2, h + 0.15, 0.17, 'xXyYZ');
          })
        )
          F.ground(c - w / 2, c + w / 2, 2.2);
        const y2 = H + 0.35;
        if ((k === 'gambrel' || (k === 'gable' && top.rise > 1.7)) && (top.axis === 'z') === (to === 'f' || to === 'b'))
          F.do((mb, lod) => {
            if (lod > 1) return;
            const c2 = L / 2;
            mb.use(dh, M.WOOD).box(c2 - 0.55, y2 - 0.2, 0, c2 + 0.55, y2 + 0.75, lod ? 0.1 : 0.06, lod ? 'Z' : 'xXyYZ');
            if (!lod) {
              mb.use(0x55657e, M.PLAIN).box(c2 - 0.05, y2 + 0.86, 0, c2 + 0.05, y2 + 0.96, 0.5, 'xXyYZ');
            }
          });
        F.row(1.4, 0.8, { w: 0.9, skip: 0.3, kind: 'grid', nx: 2, ny: 2, hex: 0xf4f1ea });
      }
      for (const s of 'frbl')
        if (s !== to)
          S.face(v, s)
            .row(1.5, 0.75, { w: 1.1, skip: 0.45, kind: 'grid', nx: 2, ny: 2, hex: 0xe9e2d2 })
            .life(open ? 1 : 2);
      if (!open) S.face(v, to).life(1);
      if (mat === M.WOOD && o.trim !== false)
        for (const s of 'frbl') if (!(open && s === to)) S.face(v, s).bar(0, 0.3, 0xb9c0c2, 0.06, M.CONCRETE);
    },
  };
}
/** Gatehouse along the street with a passage for the drive `way`. */
function gatehouse(S, way, w, o) {
  const cx = (way.x0 + way.x1) / 2,
    x0 = clamp(cx - w * o.k, -S.X + 0.55, way.x0 - 1.6),
    x1 = clamp(x0 + w, way.x1 + 1.6, S.X - 0.55),
    z1 = S.Z - S.D - 1.0,
    z0 = z1 - 3.2,
    V = { hex: o.hex, mat: M.PLASTER },
    L = S.vol({ x0, x1: way.x0 - 0.1, z0, z1 }, { ...V, y1: 2.6, flat: false }),
    R = S.vol({ x0: way.x1 + 0.1, x1, z0, z1 }, { ...V, y1: 2.6, flat: false });
  S.vol(
    { x0, x1, z0, z1 },
    {
      ...V,
      y0: 2.6,
      y1: 3.3,
      top: { kind: 'gable', axis: 'x', rise: 1.15, over: 0.45, th: 0.16, hex: o.roof, orn: true, mat: M.ROOF_TILE },
    },
  );
  return () => {
    for (const v of [L, R]) {
      for (const s of 'frbl') {
        const f = S.face(v, s),
          way2 = (v === L && s === 'r') || (v === R && s === 'l');
        if (way2) {
          f.do((mb, lod) => {
            if (!lod)
              mb.use(0x8f6a4a, M.WOOD).box(
                v === L ? 0.1 : f.L - 2.1,
                0.1,
                0,
                v === L ? 2.1 : f.L - 0.1,
                2.45,
                0.05,
                'xXyYZ',
              );
          });
          f.used.push([0, f.L, 0, 9]);
        } else {
          if (s === 'b' || f.L > 2.6)
            f.win(f.L / 2, 1.25, Math.min(1.1, f.L - 0.8), 0.75, {
              kind: 'grid',
              nx: 4,
              ny: 1,
              hex: 0x7d5f45,
              sill: false,
            });
          f.bar(0, 1.05, 0x86705e, 0.05).posts(1.07, 2.5, 0x7d5f45, 1.9);
        }
      }
    }
    S.do((mb, lod) => {
      if (!lod) {
        mb.use(0xfff0cc, M.EMISSIVE, 80).cbox(cx, 2.35, (z0 + z1) / 2, 0.26, 0.2, 0.26);
        mb.use(0x7d5f45, M.WOOD).cbox(cx, 2.55, (z0 + z1) / 2, 0.1, 0.05, 0.1, 'xXzZ');
      }
    });
  };
}

// ------------------------------------------------------------------------------------------------ site plans
/** Farm compound: house at the back, drive on the other side, outbuildings in the corners, yard in the middle. o: house: { w, d, back, side, ...options of house() }, out: list of [make, wr, dr, corners], yard, way. */
function compound(S, o) {
  const r = S.r,
    { b, X, Z } = S,
    s = o.side ?? r.sign(),
    wind = o.wind && b.w > 20.5 && b.d > 21,
    g = wind ? 1.95 : 1.25,
    back = wind ? r.f(2.1, 2.8) : Math.min(o.back ?? r.f(1.3, 2.6), b.d * 0.12),
    hd = clamp(b.d * r.f(0.27, 0.33), o.d[0], o.d[1]),
    ww = o.way ?? r.f(3, 3.7),
    hw = clamp(b.w * r.f(0.52, 0.64), o.w[0], Math.min(o.w[1], b.w - 2 * g)),
    slack = b.w - 2 * g - hw,
    m = slack > 9 ? r.f(0, 0.4) : 0,
    hx = s < 0 ? -X + g + m * slack : X - g - hw - m * slack,
    z0 = o.front ? Math.max(-Z + back, Z - S.D - r.f(4, 6) - hd) : -Z + back,
    q = { x0: hx, x1: hx + hw, z0, z1: z0 + hd };
  const wx = -s * (X - 0.95 - ww / 2),
    lane = S.drive(wx, ww, Math.max(q.z1 + 1, -Z + 3), o.wayKind ?? 'gravel', o.wayHex);
  if (wind) S.windbreak(s, r.f(3.2, 5.2));
  if (o.border)
    S.border(o.border[0], o.border[1], wind ? { ...o.border[2], sides: 'f', inset: undefined } : o.border[2]);
  const main = house(S, q, { ...o, floors: b.floors, px: -s }),
    outs = [],
    done = [];
  if (o.wing) o.wing(main, s);
  const cs = s < 0 ? { near: 'l', far: 'r' } : { near: 'r', far: 'l' };
  for (const [mk, wr, dr, where, to = 'f'] of o.out || []) {
    const f = S.fit(
      wr,
      dr,
      where.map((c) => c[0] + cs[c.slice(1)]),
      1.2,
      g,
    );
    if (!f) continue;
    const t = to === 'yard' ? (f.c[1] === 'l' ? 'r' : 'l') : to;
    outs.push({ ...mk(S, f, t), q: f, t });
  }
  const y1 = Math.min(q.z1 + (o.yardD ?? r.f(4.5, 7)), Z - S.D - 1);
  S.area(
    { x0: Math.min(q.x0, lane.x0), x1: Math.max(q.x1, lane.x1), z0: q.z1, z1: y1 },
    o.yard ?? 'soil',
    o.yardHex ?? (o.yard ? undefined : EARTH),
  );
  for (const u of outs)
    if (u.q.c[0] === 'b' && u.q.c[1] === cs.far)
      S.area({ x0: u.q.x0, x1: u.q.x1, z0: u.q.z1, z1: q.z1 + 0.5 }, o.wayKind ?? 'gravel', o.wayHex);
  S.areas.push({ ...lane, kind: o.wayKind ?? 'gravel', hex: o.wayHex });
  dress(S, main);
  for (const u of outs) u.dress?.();
  if (main.porch) S.claim(main.porch.x0 - 0.1, main.porch.z1, main.porch.x1 + 0.1, main.porch.z1 + 1.6);
  S.yard = { x0: -X, x1: X, z0: q.z1, z1: y1 };
  return { main, outs, q, lane, s };
}
/** Garden, vegetables, trees and yard things on what is left. */
function plant(
  S,
  {
    crop = 1,
    trees = 3,
    kinds,
    fruit = 0xf08a3c,
    things = ['tractor', 'kei', 'bales', 'crates', 'laundry', 'well', 'hens', 'tank', 'daikon', 'doghouse', 'car'],
    n = 4,
    garden = false,
    step,
  } = {},
) {
  const r = S.q;
  scene(S, things, n, S.yard);
  if (garden) niwa(S);
  for (let i = 0; i < crop; i++) {
    const g = S.gap(2.4, 3, 0.45, true, [16, 14]);
    if (g) crops(S, g, { kinds, step });
  }
  let k = 0;
  for (let i = 0; i < 40 && k < trees; i++) {
    const h = r.f(3.2, 5),
      R = h * 0.36,
      x = r.f(-S.X + R, S.X - R),
      z = r.f(-S.Z + R, S.Z - R),
      f = r.next();
    if (S.free(x - R, z - R, x + R, z + R, -0.4)) {
      if (f < 0.45) S.put(x, z, 1, 1, (mb, lod) => fruitTree(mb, x, z, h, S.at(x, z), lod, fruit));
      else S.tree(x, z, h, f < 0.65 ? 'sakura' : f < 0.8 ? 'pine' : 'round');
      k++;
    }
  }
  S.scatter(5, 0.9, 0.9, (mb, lod, x, z) => {
    if (!lod) {
      const g = S.at(x, z),
        h = g.pick(GREENS);
      lump(mb, x, 0.18, z, 0.42, 0.42, 0.42, {
        low: mixHex(h, 0x2f7a62, 0.45),
        top: g.chance(0.3) ? 0xf2a9c0 : h,
        seg: 6,
        rings: 3,
        open: true,
        root: 0,
      });
    }
  });
}
/** Little garden of rocks, a clipped pine, a stone lantern and perhaps a pond. */
function niwa(S, max = [8, 6]) {
  const g = S.gap(3, 2.6, 0.5, true, max);
  if (!g) return;
  const r = S.q,
    cx = (g.x0 + g.x1) / 2,
    cz = (g.z0 + g.z1) / 2,
    w = g.x1 - g.x0,
    d = g.z1 - g.z0,
    pond = w > 4.6 && d > 3.4 && r.chance(0.7),
    sd = r.uint(),
    e = r.sign();
  S.area(g, pond || r.chance(0.5) ? 'grass' : 'sand', undefined);
  if (!pond) S.area({ x0: cx - w * 0.36, x1: cx + w * 0.36, z0: cz - d * 0.32, z1: cz + d * 0.32 }, 'gravel');
  const P = pond ? { x0: cx - w * 0.24, x1: cx + w * 0.24, z0: cz - d * 0.2, z1: cz + d * 0.24 } : null;
  if (P) (S.holes ||= []).push(P);
  S.do((mb, lod) => {
    if (lod > 1) return;
    const q = new Rng(sd);
    if (P) {
      mb.use(0x6fb8d8, M.WATER_STILL).box(P.x0, -0.13, P.z0, P.x1, -0.13, P.z1, 'Y');
      hollow(mb.use(0xb9c0c2, M.STONE), P.x0, -0.13, P.z0, P.x1, 0, P.z1, 'xXzZ');
      const n = lod ? 0 : 9;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        rock(mb, cx + Math.cos(a) * w * 0.27, 0, (P.z0 + P.z1) / 2 + Math.sin(a) * d * 0.25, q.f(0.24, 0.42), q, lod);
      }
      if (!lod) {
        mb.use(0xf08a4c, M.PLAIN);
        for (let i = 0; i < 3; i++)
          mb.cbox(q.f(P.x0 + 0.5, P.x1 - 0.5), -0.128 + 0.03, q.f(P.z0 + 0.4, P.z1 - 0.4), 0.32, 0.02, 0.1);
      }
    } else
      for (let i = 0; i < 4; i++)
        rock(mb, cx + w * (0.05 + 0.1 * i) * e, 0, cz + q.f(-0.2, 0.2) * d, q.f(0.25, 0.55), q, lod);
    stoneLamp(mb, cx + e * w * 0.38, 0, cz + d * 0.34, 1.5, lod);
    yardTree(mb, cx - e * w * 0.36, 0, cz - d * 0.34, q.f(2.6, 3.6), { kind: 'pine' }, q, lod);
    for (let i = 0; i < 3; i++) {
      const h = q.pick(GREENS),
        R = q.f(0.32, 0.5);
      lump(mb, cx + e * w * (0.36 - i * 0.16), R * 0.2, cz - d * 0.36, R, R * 0.85, R, {
        low: mixHex(h, 0x2f7a62, 0.45),
        top: h,
        seg: lod ? 4 : 6,
        rings: 3,
        open: true,
        root: 0,
      });
    }
  });
}
const board = (S, F, x, y, w, slot, hex = 0xf4f1ea, group = 'industry') =>
  F.put(x, y, w + 0.06, w / 4 + 0.04, 0.2, (mb, lod) => {
    if (lod < 2)
      at(mb, 0, 0, lod ? 0.1 : 0, 0, () => fasciaSign(mb, x, y, 0, w, w / 4, { slot, group, hex, d: 0.12 }, null, lod));
  });
const thatchTop = (r) => {
  const hex = vary(r, r.pick(THATCH), 0.05);
  return { hex, k: r.pick(['cap', 'cap', 'bamboo']), cap: r.pick([0x5f6f88, 0x8c5f4e, 0x7f8ea2, 0xb5614c]) };
};

/** Thatched farmhouse: steep gable, hipped or hip-and-gable straw roof, straight or L-shaped. */
function minka(S) {
  const r = S.r,
    t = thatchTop(r),
    { b } = S,
    kind = r.weighted(['hipgable', 'hip', 'gassho'], [3, 1.6, 1.6]),
    two = b.floors > 1,
    ell = b.d > 25 && b.w > 20 && r.chance(0.45),
    sk = skin(S, r.chance(0.75) ? 'old' : 'board'),
    hed = r.pick([
      ['hedge', 1.1],
      ['stone', 0.7],
      ['bamboo', 1.2],
      ['none', 0],
      ['hedge', 1.4],
    ]),
    wall = r.chance(0.25);
  const wind = r.chance(0.4),
    base = {
      over: 0.75,
      th: 0.55,
      hex: t.hex,
      mat: M.WOOD,
      gable: sk.hex,
      gableMat: sk.posts ? M.WOOD : M.PLASTER,
      axis: 'x',
      ridge: t.k,
      cap: t.cap,
    },
    d = clamp(b.d * 0.3, 6.8, 9),
    rise = (kind === 'gassho' ? 1.02 : r.f(0.74, 0.9)) * (d / 2 + 0.4),
    top =
      kind === 'gassho'
        ? { ...base, kind: 'gable', rise, mat: M.WOOD }
        : { ...base, kind: 'hipgable', rise, f: kind === 'hip' ? 0.94 : r.f(0.55, 0.72) };
  const o = {
    style: sk.mat === M.WOOD ? 'board' : 'old',
    skin: sk,
    w: [10.5, 16],
    d: [d - 0.5, d + 0.3],
    H: two ? 3.7 : 3.15,
    top,
    skirts: '',
    porch: !ell && r.chance(0.5),
    porchTop: 'gable',
    skirtHex: t.cap,
    wind,
    border: wall ? ['plaster', 1.7, { sides: 'f' }] : [hed[0], hed[1], { sides: r.pick(['f', 'frl', 'frl']) }],
    back: 2.4,
    out: [
      r.chance(0.55)
        ? [(T, q, to) => kura(T, q, to), [4, 5.2], [4.6, 6.4], ['bfar', 'fnear', 'ffar'], 'f']
        : [(T, q, to) => barn(T, q, to, { mat: M.WOOD }), [4.2, 6], [4.5, 7], ['bfar', 'fnear'], 'f'],
      [
        (T, q, to) => barn(T, q, to, { open: true, mat: M.WOOD, kind: 'shed' }),
        [3.6, 7],
        [3, 4.4],
        ['fnear', 'bfar'],
        r.chance(0.5) ? 'b' : 'yard',
      ],
    ],
    wing: ell
      ? (m, s) => {
          const w = clamp(m.v.x1 - m.v.x0, 9, 16) * 0.38,
            l = r.f(3.4, 5),
            x0 = s < 0 ? m.v.x0 + 0.35 : m.v.x1 - 0.35 - w,
            z = m.v.z1,
            h = m.H - 0.35,
            k = top.rise / ((m.v.z1 - m.v.z0) / 2),
            wr = Math.min(rise - 0.9, (w / 2) * 0.95),
            wv = S.vol({ x0, x1: x0 + w, z0: z, z1: z + l }, { hex: sk.hex, mat: sk.mat, y1: h, tiny: false });
          wv.noroof = true;
          S.do((mb, lod) => {
            const back = Math.min(2.6, (wr + 0.4) / k);
            kind === 'gassho'
              ? gableRoof(
                  mb,
                  x0,
                  z - back,
                  x0 + w,
                  z + l,
                  h,
                  wr,
                  { ...base, axis: 'z', over: lod > 1 ? 0 : 0.6, gable: sk.hex, ridge: false },
                  lod,
                )
              : hipGable(
                  mb,
                  { x0, x1: x0 + w, z0: z - back - w * 0.3, z1: z + l },
                  h,
                  { ...base, axis: 'z', rise: wr, f: 0.6, over: 0.6, ridge: 'cap' },
                  lod,
                );
          });
          wv.flat = false;
          m.wingv = wv;
          m.px = -s;
          S.later = () => {
            const F = S.face(wv, 'f');
            F.door(F.L / 2, Math.min(1.8, F.L - 1.2), 2.1, { kind: 'lattice', hex: sk.frame });
            for (const e of 'lr')
              S.face(wv, e).row(1.1, 0.9, { w: 1.4, kind: 'sliding', hex: sk.frame, glass: 0xf2e6cc });
            for (const e of 'flr') {
              const f = S.face(wv, e);
              if (sk.dado) f.bar(0, sk.dadoH, sk.dado, 0.05);
              if (sk.posts) f.posts(0.02, h - 0.2, sk.posts, 1.95);
            }
          };
        }
      : undefined,
  };
  S.farRoof = t.hex;
  const c = compound(S, o);
  S.later?.();
  if (kind === 'gassho')
    S.do((mb, lod) => {
      if (lod > 1) return;
      for (const s of 'lr')
        onSide(mb, c.q, s, (L) => {
          const H = o.H;
          for (const [y, n] of [
            [H + 0.35, 3],
            [H + 1.75, 1],
          ])
            if (y + 1 < H + rise * 0.8)
              for (let i = 0; i < n; i++)
                windowGeo(
                  mb,
                  L / 2 + (i - (n - 1) / 2) * 1.35,
                  y,
                  0,
                  1.0,
                  0.85,
                  { kind: 'grid', nx: 3, ny: 2, hex: sk.frame, glass: 0xf2e6cc, sill: false },
                  lod,
                );
        });
    });
  plant(S, {
    crop: 2,
    trees: 3,
    n: 4,
    garden: r.chance(0.4),
    things: ['kei', 'crates', 'laundry', 'well', 'hens', 'daikon', 'bales', 'tractor'],
  });
}
/** Big tiled house of an old landowner: skirt roof all round, storehouse, garden, often a gatehouse. */
function honke(S) {
  const r = S.r,
    { b } = S,
    style = r.weighted(['old', 'board', 'new'], [4, 1, 1.4]),
    kind = r.weighted(['irimoya', 'hip', 'gable'], [3, 1, 1.6]),
    d = clamp(b.d * 0.3, 6.6, 9.4),
    hx = S.roof,
    top = {
      hex: hx,
      mat: M.ROOF_TILE,
      over: 0.85,
      axis: 'x',
      orn: true,
      rise: d * r.f(0.24, 0.3),
      ridge: true,
      ...(kind === 'irimoya'
        ? { kind: 'hipgable', f: r.f(0.45, 0.62), th: 0.2 }
        : kind === 'hip'
          ? { kind: 'hip', th: 0.18 }
          : { kind: 'gable', th: 0.18 }),
    };
  const gateh = b.w > 21 && b.d > 27 && S.D < 1 && r.chance(0.6),
    wk = r.weighted(['plaster', 'stone', 'hedge', 'block'], [3, 1, 2, 0.6]),
    sides = r.pick(['frbl', 'frl', 'frl']);
  S.gh = null;
  const c = compound(S, {
    style,
    wind: !gateh && r.chance(0.4),
    w: [10.5, 17],
    d: [d - 0.6, d + 0.4],
    top,
    skirts: r.chance(0.8) ? 'frbl' : 'f',
    porchTop: r.chance(0.35) ? 'hipgable' : 'gable',
    border: gateh
      ? undefined
      : [
          wk,
          wk === 'hedge' ? r.f(1.3, 1.9) : r.f(1.4, 1.9),
          {
            sides,
            gate:
              r.chance(0.4) && !S.up ? { kind: 'wood', h: 1.5, hex: 0x8f6a4a, open: r.chance(0.5) ? 0.9 : 0 } : null,
          },
        ],
    yard: r.pick(['gravel', undefined, 'gravel']),
    way: 3.4,
    out: [
      [(T, q, to) => kura(T, q, to), [4, 5.6], [4.8, 7], ['bfar', 'fnear', 'ffar'], 'f'],
      r.chance(0.6)
        ? [
            (T, q, to) => barn(T, q, to, { kind: 'gable', roof: hx, mat: M.WOOD, open: r.chance(0.5) }),
            [3.6, 6.5],
            [3.4, 5.4],
            gateh ? ['bfar'] : ['fnear', 'bfar'],
            'b',
          ]
        : [(T, q, to) => kura(T, q, to, { H: 3.9 }), [3.6, 4.4], [4, 5], ['bfar', 'fnear'], 'f'],
    ],
  });
  if (gateh) {
    const lane = S.way,
      sd = { hex: r.pick(PLASTER), roof: hx, k: c.s < 0 ? 0.75 : 0.25 },
      used = S.used.slice(),
      w = clamp(b.w * 0.62, 10, 15),
      done = gatehouse(S, lane, w, sd);
    done();
    S.used = [...used, ...S.vols.filter((v) => v.y0 < 0.01).map((v) => [v.x0, v.z0, v.x1, v.z1])];
    const L = S.vols.filter((v) => v.y0 > 2.5)[0];
    S.do((mb, lod) => {
      if (lod > 1) return;
      const y = { kind: 'plaster', h: 1.58, piers: false },
        z = L.z1 - 0.8;
      if (L.x0 > -S.X + 1)
        fence(
          mb,
          [
            [-S.X + 0.35, z],
            [L.x0, z],
          ],
          0,
          y,
          lod,
        );
      if (L.x1 < S.X - 1)
        fence(
          mb,
          [
            [L.x1, z],
            [S.X - 0.35, z],
          ],
          0,
          y,
          lod,
        );
    });
    S.claim(-S.X, L.z1 - 1.2, L.x0, L.z1 - 0.4);
    S.claim(L.x1, L.z1 - 1.2, S.X, L.z1 - 0.4);
  }
  plant(S, { crop: 1, trees: 3, n: 3, garden: true, things: ['kei', 'car', 'laundry', 'well', 'crates', 'daikon'] });
}
/** Farmhouse of the eighties or later with a steel machine hall on a concrete yard. */
function shin(S) {
  const r = S.r,
    { b } = S,
    mod = r.chance(0.45),
    d = clamp(b.d * 0.28, 6.2, 8.6),
    hx = S.roof,
    kind = r.pick(['hipgable', 'hip', 'gable', 'gable']),
    top = {
      hex: hx,
      mat: mod && r.chance(0.5) ? M.ROOF_SHINGLE : M.ROOF_TILE,
      over: 0.65,
      axis: kind === 'gable' && r.chance(0.3) ? 'z' : 'x',
      rise: d * r.f(0.2, 0.28),
      kind,
      f: 0.55,
      th: 0.16,
      ridge: true,
    };
  if (top.axis === 'z') top.rise *= 1.35;
  const wk = r.pick(['block', 'metal', 'hedge', 'none', 'stone']),
    hall = [
      (T, q, to) =>
        barn(T, q, to, { mat: M.CORRUGATED, open: r.chance(0.55), kind: r.pick(['gable', 'shed', 'gable']) }),
      [5, 9],
      [6, 9],
      ['bfar', 'ffar', 'fnear'],
      'f',
    ];
  S.base.hex = 0x9dcf76;
  const c = compound(S, {
    style: 'new',
    wind: r.chance(0.25),
    w: [9.5, 14],
    d: [d - 0.4, d + 0.4],
    top,
    skirts: r.pick(['f', 'fr', 'lf', 'frbl', '']),
    deck: r.chance(0.3),
    porch: r.chance(0.65),
    porchTop: r.pick(['gable', 'hipgable']),
    border: [wk, r.f(0.9, 1.3), { sides: r.pick(['frl', 'f', 'frbl']) }],
    yard: r.pick(['concrete', 'asphalt', 'gravel']),
    wayKind: r.pick(['concrete', 'asphalt']),
    way: 3.8,
    side: undefined,
    out: [
      hall,
      [(T, q, to) => barn(T, q, to, { mat: M.CORRUGATED, kind: 'shed' }), [2.8, 4], [2.4, 3.4], ['fnear', 'bfar'], 'b'],
    ],
  });
  if (c.main.two && top.axis === 'x' && kind !== 'hipgable' && r.chance(0.6)) {
    const w = Math.min(6, (c.q.x1 - c.q.x0) * 0.5),
      dd = (c.q.z1 - c.q.z0) / 2,
      K = top.rise / dd,
      a = Math.atan(K),
      cx = (c.q.x0 + c.q.x1) / 2,
      y = c.main.H + top.rise * 0.2 + 0.16,
      z = c.q.z1 - dd * 0.2;
    S.do((mb, lod) => {
      if (lod > 1) return;
      at(mb, cx, y + 0.1, z, 0, () => {
        mb.rotateX(a);
        const n = Math.floor(w / 1.05);
        mb.use(0x5e7fb0, M.SOLAR).box(-n * 0.52, 0, (-dd * 0.62) / Math.cos(a), n * 0.52, 0.07, 0, 'xXYzZ');
      });
    });
  }
  plant(S, {
    crop: 2,
    trees: 2,
    n: 4,
    garden: r.chance(0.35),
    things: ['car', 'kei', 'laundry', 'tank', 'crates', 'doghouse', 'tractor'],
  });
}
/** Flags on poles in a row along x: slots of the 'v' prints. */
function flags(S, x, z, n, slots, gap = 0.95) {
  const L = Array.from({ length: n }, (_, i) => S.q.pick(slots));
  return S.put(x, z, (n - 1) * gap + 0.8, 0.7, (mb, lod) => {
    if (lod) return;
    for (let i = 0; i < n; i++)
      at(mb, x + (i - (n - 1) / 2) * gap, 0, z, i % 2 ? 0.2 : -0.15, () => {
        mb.use(0xb9c4cc, M.PLAIN).cyl(-0.27, 0, 0, 0.02, 2.75, 5);
        mb.box(-0.27, 2.66, -0.01, 0.27, 2.69, 0.01, 'XyYzZ');
        mb.sign('v', L[i], 0, 1.7, 0.012, 0.48, 1.9);
        mb.sign('v', L[i], 0, 1.7, -0.012, 0.48, 1.9, Math.PI);
        mb.use(0x9aa3ab, M.CONCRETE).cbox(-0.27, 0, 0, 0.3, 0.09, 0.3);
      });
  });
}

/** Barn lot without a dwelling: one big barn, a machine shed, bales, a loading yard. */
function barnyard(S) {
  const r = S.r,
    { b, X, Z } = S,
    s = r.sign(),
    kind = r.weighted(['gambrel', 'gable', 'arch'], [2.4, 2, 1]),
    hexs = r.pick([
      [0xb5614c, 0xf4f1ea],
      [0xc0705a, 0x7f93a8],
      [0x8f6a4a, 0x6e9a78],
      [0xe9e2d2, 0xb5614c],
      [0x86705e, 0x5e8fc2],
      [0xa9c4b8, 0x7f93a8],
      [0xf4f1ea, 0x4f6a72],
    ]);
  S.drive(-s * (X - 3.2), 4, -Z + 2, r.pick(['gravel', 'soil', 'concrete']));
  S.border(r.pick(['wood', 'pipe', 'none', 'mesh', 'hedge']), 1.1, { sides: r.pick(['f', 'frbl', 'frl']) });
  const w = clamp(b.w - 8.4, 8, 15),
    d = clamp(b.d * r.f(0.45, 0.58), 8.5, 17),
    x0 = s < 0 ? -X + 1.2 : X - 1.2 - w,
    z0 = -Z + r.f(1.3, 2.4),
    q = { x0, x1: x0 + w, z0, z1: z0 + d },
    axis = r.chance(0.7) ? 'z' : 'x',
    H = b.floors > 1 ? r.f(3.8, 4.6) : r.f(3, 3.6);
  let u;
  if (kind === 'arch') {
    const v = S.vol(q, {
      hex: 0xdfe6ea,
      mat: M.CORRUGATED,
      y1: 1.6,
      tiny: false,
      top: {
        kind: 'barrel',
        axis: 'z',
        rise: Math.min(w * 0.42, 5),
        hex: vary(r, r.pick([0xb9c9d2, 0xa9c4d8, 0x9dbfa2]), 0.04),
        over: 0.2,
        ribs: 2.2,
      },
    });
    u = {
      v,
      dress() {
        const c = w / 2,
          h = Math.min(3.6, 1.6 + v.top.rise * 0.6),
          W = Math.min(4, w * 0.45);
        S.face(v, 'f').used.push([0, w, 0, 9]);
        S.do((mb, lod) =>
          onSide(mb, v, 'f', () => {
            if (lod) {
              mb.use(0x7f93a8, M.CORRUGATED).box(
                c - W / 2,
                lod > 1 ? -mb.lot.drop : 0,
                lod > 1 ? 0.3 : 0.1,
                c + W / 2,
                h,
                lod > 1 ? 0.3 : 0.1,
                'Z',
              );
              return;
            }
            mb.use(0xdfe6ea, M.PLAIN).box(c - W / 2 - 0.12, 0, 0, c + W / 2 + 0.12, h + 0.12, 0.06, 'xXY' + 'Z');
            for (let i = 0; i < 4; i++) {
              const a = c - W / 2 + (i * W) / 4;
              mb.use(i % 2 ? 0x7f93a8 : 0x8fa3b6, M.CORRUGATED).box(
                a,
                0.03,
                0.06,
                a + W / 4 - 0.02,
                h,
                0.1 + (i % 2) * 0.03,
                'xXYZ',
              );
            }
          }),
        );
        S.face(v, 'f').ground(c - W / 2, c + W / 2, 2.4);
      },
    };
  } else u = barn(S, q, 'f', { hex: vary(r, hexs[0], 0.04), roof: hexs[1], mat: M.WOOD, kind, axis, H });
  S.farHex = S.vols[0].hex;
  const outs = [u];
  const f = S.fit([4.5, 9], [3.6, 5.4], s < 0 ? ['fl', 'br'] : ['fr', 'bl'], 1.6, 1.2);
  if (f)
    outs.push(
      barn(S, f, r.chance(0.5) ? 'b' : s < 0 ? 'r' : 'l', {
        open: true,
        kind: 'shed',
        mat: r.pick([M.WOOD, M.CORRUGATED]),
        roof: hexs[1],
      }),
    );
  if (kind === 'gambrel' && b.w > 19 && r.chance(0.55))
    silo(S, 1.5, r.f(7.5, 9.8), r.pick(['dome', 'cone']), r.pick([0xe3e6e6, 0xb9c4cc, 0xa9c4d8]));
  S.area({ x0: -X, x1: X, z0: q.z1, z1: Math.min(q.z1 + 6, Z - S.D - 0.5) }, r.pick(['soil', 'gravel']), undefined);
  for (const o of outs) o.dress();
  S.yard = { x0: -X, x1: X, z0: q.z1, z1: Z };
  plant(S, {
    crop: r.chance(0.6) ? 1 : 0,
    trees: 2,
    n: 6,
    things: ['tractor', 'bales', 'crates', 'tank', 'hens', 'kei', 'bales', 'doghouse'],
  });
}
/** Round grain or fodder silo on a base, placed at the back; adds a far box. */
function silo(S, R, h, cap, hex, q) {
  const f = q ? { x0: q.x - R, z0: q.z - R, x1: q.x + R, z1: q.z + R } : S.gap(2 * R + 0.3, 2 * R + 0.3, 0.35, false);
  if (!f) return null;
  const x = f.x0 + R + (q ? 0 : 0.15),
    z = f.z0 + R + (q ? 0 : 0.15);
  S.claim(x - R - 0.1, z - R - 0.1, x + R + 0.1, z + R + 0.1);
  S.far3.push([x, z, R * 1.75, R * 1.75, 0, h + R * 0.4]);
  S.do((mb, lod) => {
    const seg = lod ? (lod > 1 ? 6 : 10) : 18,
      y0 = lod > 1 ? -S.b.drop : 0;
    if (!lod) mb.use(0xcfd4d6, M.CONCRETE).cyl(x, 0, z, R + 0.1, 0.25, seg);
    mb.use(hex, M.CORRUGATED).cyl(x, lod ? y0 : 0.25, z, R, h - (lod ? y0 : 0.25), seg, { cap: false });
    mb.use(mixHex(hex, 0xffffff, 0.3), M.ROOF_METAL);
    if (cap === 'dome') mb.sphere(x, h, z, R, seg, lod ? 2 : 4, { half: true, sy: 0.75 });
    else {
      mb.cyl(x, h, z, R + (lod ? 0 : 0.12), R * 0.62, seg, { r1: 0.25 });
      if (!lod) mb.cyl(x, h + R * 0.62, z, 0.3, 0.35, 8, { r1: 0.3 });
    }
    if (lod) return;
    mb.use(mixHex(hex, 0x7f93a8, 0.4), M.PLAIN);
    for (let y = 1.6; y < h - 0.6; y += 1.9) mb.cyl(x, y, z, R + 0.03, 0.07, seg, { cap: false });
    at(mb, x, 0, z + R - 0.02, 0, () => ladder(mb, 0, 0.6, h + 0.3, 0.02, { cage: h > 6 }, lod));
  });
  return { x, z, R, h };
}
/** Agricultural cooperative: silos with elevator, drive-through hall, shop or office. */
function coop(S) {
  const r = S.r,
    { b, X, Z } = S,
    s = r.sign(),
    green = r.pick([0x5f9f6a, 0x3f8f7a, 0x5e8fc2, 0xc0705a]),
    wall = r.pick([0xf4f1ea, 0xe3e8ec, 0xede7db]);
  S.drive(-s * (X - 3), 4.6, -Z + 3, 'concrete');
  S.base = { kind: r.pick(['concrete', 'asphalt']) };
  S.border(r.pick(['mesh', 'none', 'block']), 1.2, { sides: 'rbl' });
  const n = b.w > 26 ? r.i(2, 3) : b.d > 30 ? 2 : r.i(1, 2),
    R = clamp((b.w - 2.6) / (2 * n + 1.2), 1.7, 2.5),
    h = b.floors > 1 ? r.f(8.2, 9.8) : r.f(6.8, 8),
    hexS = r.pick([0xdfe5e8, 0xc9d2d8, 0xe9ecee]),
    z = -Z + 1.2 + R,
    L = [];
  for (let i = 0; i < n; i++) L.push(silo(S, R, h, 'cone', hexS, { x: s * (X - 1.2 - R - i * (2 * R + 0.35)), z }));
  const tw = { x: L[n - 1].x - s * (R + 1.05), z };
  if (tw.x - 0.7 > -X + 0.4 && tw.x + 0.7 < X - 0.4) {
    S.claim(tw.x - 0.8, z - 0.8, tw.x + 0.8, z + 0.8);
    const H = h + R * 0.62 + 1.6;
    S.do((mb, lod) => {
      const y0 = lod > 1 ? -b.drop : 0;
      mb.use(green, M.CORRUGATED).cbox(tw.x, y0, z, 1.2, H - y0, 1.2);
      const xe = L[0].x,
        a = Math.min(tw.x + 0.6, xe),
        e = Math.max(tw.x - 0.6, xe);
      mb.use(mixHex(green, 0xffffff, 0.4), M.METAL_PANEL).box(
        s > 0 ? tw.x + 0.6 : a - 0.3,
        H - 1.15,
        z - 0.35,
        s > 0 ? e + 0.3 : tw.x - 0.6,
        H - 0.45,
        z + 0.35,
        s > 0 ? 'XyYzZ' : 'xyYzZ',
      );
      if (lod) return;
      for (const q of L)
        mb.use(0x8b99a8, M.PLAIN).cyl(q.x, h + R * 0.62 + 0.35, z, 0.16, H - 1.15 - h - R * 0.62 - 0.35, 8, {
          cap: false,
        });
      mb.use(0x8b99a8, M.PLAIN);
      onSide(mb, { x0: tw.x - 0.6, x1: tw.x + 0.6, z0: z - 0.6, z1: z + 0.6 }, 'f', () =>
        ladder(mb, 0.6, 0.4, H - 0.2, 0, { cage: true }, lod),
      );
    });
    S.far3.push([tw.x, z, 1.2, 1.2, 0, H]);
  }
  const top = z + R + 1.4,
    W = clamp(b.w - 7.2, 8, 16),
    D = clamp(Z - S.D - 2.4 - top, 5, 9.5),
    x0 = s < 0 ? -X + 1 : X - 1 - W,
    hall = clamp(W * r.f(0.38, 0.5), 3.8, 6),
    off = { x0: s < 0 ? x0 : x0 + hall, x1: s < 0 ? x0 + W - hall : x0 + W },
    two = b.floors > 1 && r.chance(0.6),
    z1 = top + D,
    o = S.vol(
      { ...off, z0: top, z1 },
      {
        hex: wall,
        y1: two ? 6.1 : 3.4,
        mat: r.pick([M.PLASTER, M.METAL_PANEL]),
        pat: { f: M.SHOPFRONT, b: M.WIN_SMALL },
        flat: 0xb5c0c8,
        fh: 3.1,
        top: two
          ? undefined
          : {
              kind: 'gable',
              axis: 'x',
              rise: D * 0.2,
              over: 0.5,
              hex: green,
              mat: M.ROOF_METAL,
              ridge: true,
              th: 0.14,
            },
      },
    );
  const hq = { x0: s < 0 ? off.x1 + 0.02 : x0, x1: s < 0 ? x0 + W : off.x0 - 0.02, z0: top + 0.5, z1: z1 - 0.4 },
    u = barn(S, hq, 'f', {
      open: true,
      mat: M.CORRUGATED,
      hex: mixHex(wall, 0x9fb4c4, 0.3),
      roof: green,
      kind: 'gable',
      axis: 'z',
      H: two ? 4.4 : 3.9,
    });
  S.farHex = wall;
  S.farRoof = green;
  if (two)
    S.do((mb, lod) => {
      mb.use(wall, M.PLASTER);
      if (lod > 1) return;
      const p = [
        [o.x0, o.z1],
        [o.x1, o.z1],
        [o.x1, o.z0],
        [o.x0, o.z0],
      ];
      sweep(
        mb,
        p,
        [
          [-0.2, 0],
          [-0.2, 0.5],
          [0.06, 0.5],
          [0.06, 0],
        ],
        { closed: true, y: 6.1 },
      );
      if (!lod) antenna(mb, (o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2, 6.1, { kind: 'whip', h: 3 }, lod);
    });
  u.dress();
  const F = S.face(o, 'f'),
    shop = r.chance(0.6),
    LL = F.L;
  if (
    F.put(LL / 2, 0.02, Math.min(LL - 0.6, 5.6), 2.4, 0.2, (mb, lod) => {
      const w = Math.min(LL - 0.7, 5.5);
      if (lod > 1) return;
      if (lod) {
        mb.facade(LL / 2 - w / 2, 0.1, LL / 2 + w / 2, 0.1, 0.02, 2.4, M.SHOPFRONT, 3, 2.4, 0xeef1f0);
        return;
      }
      door(mb, LL / 2, 0, 0, 1.7, 2.1, { kind: 'double', glass: 'store', hex: 0x7d8b9c }, lod);
      for (const e of [-1, 1]) {
        const ww = w / 2 - 1.1;
        if (ww > 0.5)
          windowGeo(
            mb,
            LL / 2 + e * (1.05 + ww / 2),
            0.55,
            0,
            ww,
            1.55,
            { kind: 'fixed', nx: Math.max(1, Math.round(ww / 1.1)), hex: 0x7d8b9c, sill: false },
            lod,
          );
      }
    })
  )
    F.ground(0.4, LL - 0.4, shop ? 1.6 : 1.1);
  F.put(LL / 2, 2.62, Math.min(LL - 0.4, 6), 0.46, 0.75, (mb, lod) => {
    if (lod < 2)
      awning(
        mb,
        LL / 2 - Math.min(LL - 0.5, 5.8) / 2,
        LL / 2 + Math.min(LL - 0.5, 5.8) / 2,
        2.98,
        0,
        { kind: 'slope', depth: 0.7, drop: 0.25, hex: green, stripes: false, valance: 0, rods: false },
        lod,
      );
  });
  if (two) {
    F.put(LL / 2, 3.3, 2.7, 0.7, 0.2, (mb, lod) => {
      if (lod < 2)
        at(mb, 0, 0, lod ? 0.1 : 0, 0, () =>
          fasciaSign(mb, LL / 2, 3.32, 0, 2.6, 0.65, { slot: shop ? 11 : 19, hex: 0xf4f1ea }, null, lod),
        );
    });
    F.row(4.35, 1.2, { w: 1.6, hex: 0x7d8b9c });
  }
  if (shop)
    S.do((mb, lod) =>
      goods(mb, o.x0 + 0.4, o.x0 + Math.min(LL * 0.3, 2.2), 0, o.z1 + 0.35, { kind: 'fruit', d: 0.7 }, S.at(1, 1), lod),
    );
  for (const e of 'lrb') S.face(o, e).row(1.2, 1, { w: 1.3, skip: 0.3, hex: 0x7d8b9c }).life(3);
  for (const e of 'frbl') S.face(o, e).bar(0, 0.4, green, 0.05, M.PLAIN);
  S.yard = { x0: -X, x1: X, z0: z1, z1: Z };
  scene(S, ['kei', 'crates', 'bales', 'tractor', 'tank', 'kei', 'crates'], 5);
  flags(S, s * (X - 3), Z - 0.7, 3, [22, 25, 83]);
  S.scatter(2, 1.4, 1.2, (mb, lod, x, zz) => {
    if (lod) return;
    mb.use(0xb98a5e, M.WOOD).cbox(x, 0, zz, 1.1, 0.14, 1.1);
    mb.use(0xf0ece0, M.PLASTER).cbox(x, 0.14, zz, 0.98, 0.62, 0.92);
    mb.use(green, M.PLAIN).cbox(x, 0.3, zz, 1.0, 0.16, 0.94, 'xXzZ');
  });
}
/** Dairy: long open cow shed with ridge vent, feed alley, milk room, fodder silo, calf huts and a paddock. */
function dairy(S) {
  const r = S.r,
    { b, X, Z } = S,
    s = r.sign(),
    along = b.w > b.d * 1.05;
  S.drive(-s * (X - 2.4), 3.6, along ? Z - S.D - 4 : -Z + 5, 'gravel');
  S.border(r.pick(['pipe', 'wood', 'pipe', 'none']), 1.15, { sides: 'frbl' });
  const w = along ? clamp(b.w - 3, 13, 30) : clamp(b.w * 0.5, 8, 12),
    d = along ? clamp(b.d * 0.4, 8, 12) : clamp(b.d * 0.68, 12, 27),
    x0 = s < 0 ? -X + 1.3 : X - 1.3 - w,
    q = { x0, x1: x0 + w, z0: -Z + 1.4, z1: -Z + 1.4 + d },
    ax = along ? 'x' : 'z',
    L = along ? w : d,
    D = along ? d : w,
    H = r.f(3, 3.5),
    rf = vary(r, r.pick([0x6e9a78, 0xb5614c, 0x5e8fc2, 0xa9c4d8, 0xc3ccd2]), 0.04),
    wall = r.pick([0xe9e6dc, 0xdfe6ea, 0xe2c79a]);
  const v = S.vol(q, {
    hex: wall,
    mat: M.CORRUGATED,
    y1: H,
    skip: 'frbl',
    hollow: true,
    pat: { f: M.WIN_INDUSTRIAL, b: M.WIN_INDUSTRIAL, l: M.WIN_INDUSTRIAL, r: M.WIN_INDUSTRIAL },
    top: {
      kind: 'gable',
      axis: ax,
      rise: D * 0.2,
      over: 0.5,
      hex: rf,
      mat: M.ROOF_METAL,
      ridge: false,
      gable: wall,
      gableMat: M.CORRUGATED,
      th: 0.13,
    },
  });
  S.farRoof = rf;
  const curt = r.pick([0xa9c4d8, 0x9dbfa2, 0xf4f1ea]),
    seed = r.uint();
  S.do((mb, lod) =>
    frame(mb, v, ax, (l, dd) => {
      const a = l / 2,
        c = dd / 2,
        g = new Rng(seed),
        RY = H + dd * 0.2;
      mb.use(rf, M.ROOF_METAL).gable(-a + 0.8, -0.75, a - 0.8, 0.75, RY + 0.35, 0.32, {
        over: lod > 1 ? 0 : 0.18,
        th: 0.08,
        gableHex: wall,
      });
      if (lod > 1) return;
      mb.use(0xb9c4cc, M.LOUVER);
      mb.facadeBox(-a + 0.8, -0.75, a - 0.8, 0.75, RY - 0.3, RY + 0.35, M.LOUVER, 2, 0.6, 0xc9d2d8);
      mb.use(0xcfd4d6, M.CONCRETE);
      for (const e of [-1, 1]) {
        mb.box(-a, 0, e * c - 0.1, a, 0.9, e * c + 0.1, 'xXYzZ');
        mb.box(e * a - 0.1, 0, -c + 0.1, e * a + 0.1, 0.9, -1.9, 'xXYZ');
        mb.box(e * a - 0.1, 0, 1.9, e * a + 0.1, 0.9, c - 0.1, 'xXYz');
      }
      mb.use(0xc9bfa8, M.CONCRETE).box(-a + 0.1, 0.04, -1.7, a - 0.1, 0.04, 1.7, 'Y');
      mb.use(0xe0c98e, M.SOIL);
      for (const e of [-1, 1])
        mb.box(-a + 0.1, 0.06, e > 0 ? 1.7 : -c + 0.1, a - 0.1, 0.06, e > 0 ? c - 0.1 : -1.7, 'Y');
      mb.use(curt, M.PLAIN);
      for (const e of [-1, 1]) mb.box(-a, H - 0.75, e * c - 0.04, a, H, e * c + 0.04, 'xXyzZ');
      if (lod) {
        mb.use(0x8fa3b0, M.PLAIN);
        for (const e of [-1, 1]) mb.box(-a, 0.9, e * (c - 0.6), a, H, e * (c - 0.6), e > 0 ? 'Z' : 'z');
        return;
      }
      const n = Math.max(3, Math.round(l / 3.2));
      mb.use(0x9fb4c4, M.PLAIN);
      for (let i = 0; i <= n; i++) {
        const x = lerp(-a + 0.12, a - 0.12, i / n);
        for (const e of [-1, 1]) {
          mb.cbox(x, 0.9, e * c, 0.14, H - 0.9, 0.14, 'xXzZ');
          mb.cbox(x, 0, e * 1.72, 0.12, H, 0.12, 'xXzZ');
        }
        beam(mb, [x, H - 0.1, -c + 0.05], [x, H - 0.1, c - 0.05], 0.1, 0.18, false);
      }
      for (const e of [-1, 1])
        for (const y of [0.55, 1.05]) beam(mb, [-a + 0.2, y, e * 1.72], [a - 0.2, y, e * 1.72], 0.05, 0.05, false);
      mb.use(0xe0c581, M.WOOD);
      for (const e of [-1, 1])
        sweep(
          mb,
          [
            [-a + 0.5, e * 1.15],
            [a - 0.5, e * 1.15],
          ],
          [
            [-0.4, 0.04],
            [-0.15, 0.4],
            [0.2, 0.36],
            [0.4, 0.04],
          ],
        );
      const m = Math.min(9, Math.floor(l / 2.1));
      for (let i = 0; i < m; i++) {
        const x = lerp(-a + 1, a - 1, (i + 0.5) / m),
          e = i % 2 ? 1 : -1;
        cow(mb, x, e * 2.9, e > 0 ? Math.PI + g.f(-0.2, 0.2) : g.f(-0.2, 0.2), g, lod);
      }
      mb.use(0xfff0cc, M.EMISSIVE, 90);
      for (let i = 0; i < 3; i++) mb.cbox(lerp(-a, a, (i + 0.5) / 3), H - 0.32, 0, 1.2, 0.08, 0.14, 'xXyzZ');
    }),
  );
  const f =
    S.fit([3.2, 5], [3.2, 5], s < 0 ? ['fr', 'br', 'fl'] : ['fl', 'bl', 'fr'], 1.3, 1.2) ||
    S.fit([2.8, 3.4], [2.6, 3.4], ['fl', 'fr'], 0.9, 1.2);
  let m;
  if (f) {
    m = S.vol(f, {
      hex: 0xf4f1ea,
      y1: 2.9,
      top: { kind: r.pick(['gable', 'hip']), axis: 'x', rise: 0.9, over: 0.4, hex: rf, mat: M.ROOF_METAL, th: 0.13 },
    });
    const F = S.face(m, 'f');
    F.door(F.L * 0.3, 0.95, 2.05, { kind: 'metal', step: 0.12 });
    F.row(1.1, 1, { x0: F.L * 0.5, w: 1.2 });
    for (const e of 'lrb') S.face(m, e).row(1.2, 0.8, { w: 1, skip: 0.3 }).life(2);
    S.do((mb, lod) => {
      if (lod < 2) lampWall(mb, f.x0 + 0.35, 2.3, f.z1, 'box', {}, lod);
    });
  }
  silo(S, 1.35, r.f(6.4, 8.6), r.pick(['dome', 'dome', 'cone']), r.pick([0x5e8fc2, 0xdfe5e8, 0xb9c4cc]));
  if (r.chance(0.4)) silo(S, 1.35, r.f(5.4, 6.4), 'dome', 0xdfe5e8);
  S.yard = { x0: -X, x1: X, z0: q.z1, z1: Z };
  const huts = S.gap(3.8, 2.6, 0.4, true, [7, 2.8]);
  if (huts) {
    S.area(huts, 'soil', 0xe0cc9c);
    S.do((mb, lod) => {
      if (lod > 1) return;
      const n = Math.floor((huts.x1 - huts.x0) / 1.7);
      for (let i = 0; i < n; i++) {
        const x = huts.x0 + 0.95 + i * 1.7,
          z = huts.z0 + 0.85;
        mb.use(0xf4f4ee, M.PLAIN).sphere(x, 0, z, 0.72, lod ? 5 : 9, lod ? 2 : 4, { half: true, sy: 1.75 });
        if (!lod) {
          mb.use(0x5f6f88, M.PLAIN).box(x - 0.3, 0.05, z + 0.78, x + 0.3, 0.8, z + 0.78, 'Z');
          railing(
            mb,
            [
              [x - 0.7, z + 0.75],
              [x - 0.7, z + 1.65],
              [x + 0.7, z + 1.65],
              [x + 0.7, z + 0.75],
            ],
            0,
            { kind: 'pipe', h: 0.85 },
            lod,
          );
        }
      }
    });
  }
  const p = S.gap(4.5, 4, 0.3, true, [16, 13]);
  if (p) {
    S.area(p, 'grass', 0x98c86c);
    S.do((mb, lod) => {
      if (lod) return;
      fence(
        mb,
        [
          [p.x0 + 0.15, p.z1 - 0.15],
          [p.x1 - 0.15, p.z1 - 0.15],
          [p.x1 - 0.15, p.z0 + 0.15],
          [p.x0 + 0.15, p.z0 + 0.15],
        ],
        0,
        { kind: 'pipe', h: 1.15, hex: 0xb98a5e, closed: true },
        lod,
      );
      const g = S.at(p.x0, p.z1);
      const nx = p.x1 - p.x0 > 7.6 ? 2 : 1;
      for (let i = 0; i < 2 * nx; i++)
        cow(
          mb,
          (nx > 1 ? lerp(p.x0 + 1.7, p.x1 - 1.7, i % 2) : (p.x0 + p.x1) / 2) + g.f(-0.2, 0.2),
          lerp(p.z0 + 1.5, p.z1 - 0.9, nx > 1 ? i >> 1 : i),
          HALF * (i % 2 ? -1 : 1) + g.f(-0.25, 0.25),
          g,
          lod,
        );
      mb.use(0x8fa3b0, M.PLAIN).cbox((p.x0 + p.x1) / 2, 0, p.z0 + 0.6, 1.4, 0.5, 0.5);
    });
  }
  plant(S, { crop: 0, trees: 2, n: 4, things: ['bales', 'tractor', 'bales', 'kei', 'crates', 'tank'] });
}
/** Roadside vegetable stand with a field behind it. */
function stand(S) {
  const r = S.r,
    { b, X, Z } = S,
    s = r.sign(),
    f0 = Z - S.D - 0.3,
    park = b.w > 20 ? clamp(Math.floor((b.w * 0.42) / 2.6), 2, 4) : 2,
    pw = park * 2.6,
    w = clamp(b.w - pw - 3.2, 6, 11.5),
    d = r.f(4.2, 6),
    x0 = s < 0 ? -X + 1.2 : X - 1.2 - w,
    z1 = f0 - r.f(2.4, 3.6),
    hexw = r.pick([0xb98a5e, 0xc79a6c, 0xa87650, 0xf4f1ea]),
    rf = vary(r, r.pick([0xb5614c, 0x6e9a78, 0x5f6f88, 0x5e8fc2, 0xc08a6a]), 0.05),
    kind = r.pick(['gable', 'shed', 'gablez', 'thatch']),
    H = b.floors > 1 ? 3.6 : 2.9,
    acc = r.pick([
      [0xe5522f, 0xf8f4ea],
      [0x5f9f6a, 0xf8f4ea],
      [0xf2b33c, 0xf8f4ea],
      [0x5e8fc2, 0xf8f4ea],
    ]);
  const px = -s * (X - 0.9 - pw / 2),
    way = S.drive(px, pw, z1 - 3, r.pick(['gravel', 'asphalt', 'concrete'])),
    top =
      kind === 'thatch'
        ? {
            kind: 'hipgable',
            axis: 'x',
            f: 0.62,
            th: 0.45,
            rise: d * 0.42,
            over: 0.65,
            hex: r.pick(THATCH),
            mat: M.WOOD,
            ridge: 'cap',
            cap: rf,
          }
        : {
            kind: kind === 'shed' ? 'shed' : 'gable',
            axis: kind === 'gablez' ? 'z' : 'x',
            high: 'f',
            rise: kind === 'gablez' ? w * 0.2 : kind === 'shed' ? 1 : d * 0.26,
            over: 0.6,
            hex: rf,
            mat: kind === 'shed' ? M.ROOF_METAL : r.pick([M.ROOF_TILE, M.ROOF_METAL]),
            th: 0.14,
            ridge: true,
          };
  const v = S.vol(
    { x0, x1: x0 + w, z0: z1 - d, z1 },
    { hex: hexw, mat: M.WOOD, y1: H, skip: 'f', hollow: true, top, pat: { f: M.SHOPFRONT } },
  );
  S.farRoof = top.hex;
  const L = w,
    sd = r.uint(),
    sl = r.pick([11, 11, 8, 19]);
  S.do((mb, lod) => {
    if (lod > 1) return;
    onSide(mb, v, 'f', () => {
      const g = new Rng(sd);
      hollow(mb.use(mixHex(hexw, 0xf6ecd8, 0.35), M.WOOD), 0.05, 0, -d + 0.05, L - 0.05, H, 0, 'xXzY');
      mb.use(0xd3c9b4, M.CONCRETE).box(0.05, 0.04, -d + 0.05, L - 0.05, 0.04, 0, 'Y');
      mb.use(mixHex(hexw, 0x7d5f45, 0.4), M.WOOD);
      const n = Math.max(2, Math.round(L / 2.8));
      for (let i = 0; i <= n; i++) {
        const x = lerp(0.09, L - 0.09, i / n);
        mb.box(x - 0.08, 0, -0.2, x + 0.08, H - 0.62, -0.04, 'xXzZ');
      }
      mb.box(0.03, H - 0.62, -0.2, L - 0.03, H, 0, 'yZ');
      if (lod) {
        mb.use(0xe9a050, M.PLAIN).box(0.4, 0.04, -1.4, L - 0.4, 0.85, -0.7, 'xXYZ');
        return;
      }
      mb.use(0xfff0cc, M.EMISSIVE, 120);
      for (let i = 0; i < n; i++) mb.cbox(lerp(0, L, (i + 0.5) / n), H - 0.36, -d * 0.45, 0.9, 0.06, 0.12, 'xXyzZ');
      at(mb, 0, 0.04, -1.75, 0, () => {
        for (let i = 0; i < n; i++)
          goods(
            mb,
            lerp(0, L, i / n) + 0.25,
            lerp(0, L, (i + 1) / n) - 0.25,
            0,
            0,
            { kind: i % 3 === 1 ? 'flowers' : 'fruit', d: 0.85 },
            g,
            lod,
          );
      });
      at(mb, 0, 0.04, -d + 0.1, 0, () => {
        goods(mb, 0.4, L * 0.55, 0, 0, { kind: 'boxes', d: 0.7 }, g, lod);
      });
      mb.use(0xf4f1ea, M.PLAIN).cbox(L - 1.1, 0.04, -d + 1.5, 1.3, 0.95, 0.6);
      mb.use(0x7f93a8, M.PLAIN).cbox(L - 0.9, 0.99, -d + 1.5, 0.4, 0.28, 0.35);
    });
  });
  S.claim(v.x0, z1, v.x1, z1 + 1.9);
  S.do((mb, lod) => {
    onSide(mb, v, 'f', () => {
      awning(
        mb,
        0.15,
        L - 0.15,
        H - 0.66,
        0,
        { kind: 'slope', depth: 1.35, drop: 0.42, hex: acc[0], hex2: acc[1], stripes: true, valance: 0.18, far: true },
        lod,
      );
    });
  });
  for (const e of 'lrb') S.face(v, e).row(1.4, 0.7, { w: 1, skip: 0.4, kind: 'grid', hex: 0xf4f1ea }).life(2);
  S.do((mb, lod) =>
    at(mb, 0, 0, 0, 0, () =>
      goods(mb, v.x0 + 0.5, lerp(v.x0, v.x1, 0.45), 0, z1 + 0.7, { kind: 'flowers', d: 0.7 }, S.at(3, 3), lod),
    ),
  );
  S.area({ x0: v.x0 - 0.8, x1: v.x1 + 0.8, z0: z1, z1: Z }, r.pick(['gravel', 'paving', 'brick']));
  if (S.up) S.steps((v.x0 + v.x1) / 2 + s, 2.2);
  const used = S.r.next();
  S.scatter(
    1,
    2.9,
    0.4,
    (mb, lod, x, z) => {
      if (lod > 1) return;
      mb.use(0x8f6a4a, M.WOOD);
      for (const e of [-1, 1]) mb.box(x + e * 1.2 - 0.06, 0, z - 0.14, x + e * 1.2 + 0.06, 2.0, z - 0.02, 'xXYzZ');
      mb.use(0xf6ecd8, M.WOOD).box(x - 1.4, 1.1, z - 0.02, x + 1.4, 1.85, z + 0.06, 'xXyYzZ');
      mb.sign('h', sl, x, 1.475, z + (lod ? 0.16 : 0.09), 2.6, 0.65);
    },
    { x0: v.x0 - 1, x1: v.x1 + 1, z0: Z - S.D - 1.3, z1: Z - S.D - 0.2 },
  );
  S.do((mb, lod) => {
    if (lod < 2)
      parkedCars(
        mb,
        way.x0 + 0.05,
        way.x0 + 0.05 + park * 2.55,
        way.z0 + 0.2,
        0,
        { w: 2.55, fill: 0.55 + used * 0.3, dir: 1 },
        S.at(4, 4),
        lod,
      );
  });
  flags(S, (v.x0 + v.x1) / 2 - s * 0.2, Z - S.D - 0.85, clamp(Math.floor(w / 1.4), 3, 6), [22, 25, 83, 6]);
  S.scatter(
    1,
    1,
    0.9,
    (mb, lod, x, z) => {
      if (lod < 2) prop(mb, 'vending_machine', x, 0, z, 0);
    },
    { x0: v.x0 - 1, x1: v.x1 + 1, z0: z1, z1: z1 + 3 },
  );
  const sc = S.q.pick([0x5e8fc2, 0xb5614c, 0xf2c33c]);
  S.claim(v.x0, z1, v.x1, Z);
  S.yard = { x0: -X, x1: X, z0: v.z0 - 5, z1: v.z0 };
  for (let i = 0; i < 3; i++) {
    const g = S.gap(2.6, 3, 0.4, true, [30, 14]);
    if (g) crops(S, g, {});
  }
  S.scatter(1, 1.7, 0.7, (mb, lod, x, z) => scarecrow(mb, x, z, 0.3, sc, lod));
  plant(S, { crop: 0, trees: 2, n: 2, things: ['kei', 'crates', 'tank'] });
}
/** Village shrine in its grove: torii, stone path, lanterns, small hall, old trees. */
function shrine(S) {
  const r = S.r,
    { b, X, Z } = S,
    red = r.chance(0.45) ? 0xe5613c : r.pick([0xb9b2a4, 0x8f6a4a]),
    rh = r.pick([0x6e9a8a, 0x5f6f88, 0x8c7a5e, 0x7f8ea2]),
    w = clamp(b.w * r.f(0.2, 0.28), 4, 7),
    d = clamp(b.d * 0.2, 3.6, 6),
    cx = clamp(r.f(-0.16, 0.16) * b.w, -X + w / 2 + 3, X - w / 2 - 3),
    z0 = -Z + r.f(2.2, 3.4),
    base = 0.6,
    H = 3.3 + (b.floors > 1 ? 0.5 : 0);
  S.base = { kind: r.pick(['gravel', 'grass', 'soil']), hex: undefined };
  S.steps(cx, 2.6);
  S.border(r.pick(['stone', 'stone', 'hedge']), r.f(0.6, 1), { sides: 'frbl' });
  const q = { x0: cx - w / 2, x1: cx + w / 2, z0, z1: z0 + d },
    wall = r.chance(0.5) ? 0xf4f1ea : 0xa87650,
    tb = red === 0xb9b2a4 ? 0x8f6a4a : red;
  S.claim(q.x0 - 0.9, q.z0 - 0.7, q.x1 + 0.9, q.z1 + 2.6);
  const v = S.vol(q, {
    y0: base,
    y1: base + H - 0.4,
    hex: wall,
    mat: wall === 0xf4f1ea ? M.PLASTER : M.WOOD,
    pat: { f: M.WOOD_LATTICE },
    top: {
      kind: r.pick(['hipgable', 'gable', 'hipgable']),
      axis: 'x',
      f: 0.6,
      rise: d * 0.42,
      over: 1.0,
      th: 0.24,
      hex: rh,
      mat: r.pick([M.ROOF_TILE, M.ROOF_METAL]),
      ridge: true,
      orn: true,
    },
  });
  S.far3.push([cx, z0 + d / 2, w, d, 0, base + H + 0.6]);
  S.farRoof = rh;
  S.do((mb, lod) => {
    const y0 = lod > 1 ? -b.drop : 0;
    mb.use(0xb9c0c2, M.STONE).box(q.x0 - 0.8, y0, q.z0 - 0.6, q.x1 + 0.8, base, q.z1 + 1.0);
    if (lod > 1) return;
    const xs = [q.x0 + 0.1, q.x0 + w * 0.32, q.x1 - w * 0.32, q.x1 - 0.1];
    mb.use(tb, M.WOOD);
    for (const x of xs) mb.box(x - 0.09, base, q.z1, x + 0.09, v.y1 - 0.25, q.z1 + 0.1, 'xXZ');
    mb.box(q.x0, v.y1 - 0.25, q.z1, q.x1, v.y1 - 0.02, q.z1 + 0.12, 'xXyZ');
    if (lod) return;
    for (let i = 0; i < 3; i++)
      mb.use(0xc3c9c8, M.STONE).box(
        cx - 1,
        0,
        q.z1 + 1.0 + i * 0.32,
        cx + 1,
        base - (i + 1) * 0.15,
        q.z1 + 1.32 + i * 0.32,
        'xXYZ',
      );
    door(mb, cx, base, q.z1, w * 0.32 - 0.3, 1.95, { kind: 'lattice', hex: 0x8f6a4a }, lod);
    for (const e of [-1, 1])
      windowGeo(
        mb,
        cx + e * w * 0.335,
        base + 0.7,
        q.z1,
        w * 0.32 - 0.45,
        1.2,
        { kind: 'grid', hex: 0x8f6a4a, glass: 0xf2e6cc, sill: false },
        lod,
      );
    beam(
      mb.use(0xe0c581, M.WOOD),
      [cx - w * 0.3, v.y1 - 0.42, q.z1 + 0.32],
      [cx + w * 0.3, v.y1 - 0.42, q.z1 + 0.32],
      0.16,
      0.16,
    );
    mb.use(0xf8f6f0, M.PLAIN);
    for (let i = 0; i < 3; i++)
      mb.box(
        cx + (i - 1) * w * 0.17 - 0.08,
        v.y1 - 0.9,
        q.z1 + 0.32,
        cx + (i - 1) * w * 0.17 + 0.08,
        v.y1 - 0.5,
        q.z1 + 0.32,
        'Z',
      );
    beam(mb.use(0xe5522f, M.PLAIN), [cx, 1.6, q.z1 + 0.62], [cx, v.y1 - 0.15, q.z1 + 0.62], 0.07, 0.07, false);
    mb.use(0xb98a5e, M.WOOD).cbox(cx, base, q.z1 + 0.55, 0.62, 0.5, 0.42);
  });
  const pz = Math.min(Z - S.D - 1.5, Z - (S.up ? 4.6 : 1.8)),
    tz = pz - 0.4,
    pw = 1.6;
  S.area({ x0: cx - pw / 2, x1: cx + pw / 2, z0: q.z1, z1: Z }, 'stone', 0xd3d6d2);
  S.claim(cx - pw / 2 - 0.1, q.z1 + 1, cx + pw / 2 + 0.1, Z);
  const tw = 1.65,
    th = r.f(3.2, 4),
    stoneT = red === 0xb9b2a4;
  const gates = b.d > 27 ? [tz, lerp(tz, q.z1 + 2.6, 0.5)] : [tz];
  for (const z of gates) {
    for (const e of [-1, 1]) S.claim(cx + e * tw - 0.3, z - 0.3, cx + e * tw + 0.3, z + 0.3);
    const k = z === tz ? 1 : 0.86;
    S.do((mb, lod) => {
      if (lod > 1) return;
      const h = th * k;
      for (const e of [-1, 1]) {
        mb.use(red, M.PLAIN).cyl(cx + e * tw, 0.2, z, 0.17, h - 0.35, lod ? 5 : 9, { cap: false, r1: 0.14 });
        if (!lod) mb.use(stoneT ? 0x9aa3ab : 0x55607a, M.PLAIN).cyl(cx + e * tw, 0, z, 0.24, 0.35, 9);
      }
      mb.use(red, M.PLAIN).box(cx - tw - 0.4, h - 0.95, z - 0.08, cx + tw + 0.4, h - 0.7, z + 0.08, 'xXyYzZ');
      mb.box(cx - tw - 0.6, h - 0.16, z - 0.13, cx + tw + 0.6, h + 0.06, z + 0.13, 'xXyzZ');
      mb.use(stoneT ? red : 0x55607a, M.PLAIN).box(
        cx - tw - 0.78,
        h + 0.06,
        z - 0.2,
        cx + tw + 0.78,
        h + 0.22,
        z + 0.2,
        'xXyYzZ',
      );
      if (!lod) mb.use(red, M.PLAIN).cbox(cx, h - 0.7, z, 0.34, 0.54, 0.1, 'xXzZ');
    });
  }
  for (const z of [q.z1 + 3.4, lerp(tz, q.z1 + 3, 0.35)])
    for (const e of [-1, 1]) S.put(cx + e * 1.75, z, 0.7, 0.7, (mb, lod, x, zz) => stoneLamp(mb, x, 0, zz, 1.9, lod));
  for (const e of [-1, 1])
    S.put(cx + e * 1.35, q.z1 + 2.25, 0.5, 0.7, null) ||
      S.do((mb, lod) => {
        if (lod) return;
        mb.use(0xb9c0c2, M.STONE).cbox(cx + e * (w / 2 + 0.3), base, q.z1 + 0.6, 0.5, 0.4, 0.7);
        mb.sphere(cx + e * (w / 2 + 0.3), base + 0.62, q.z1 + 0.52, 0.26, 7, 5);
        mb.sphere(cx + e * (w / 2 + 0.3), base + 0.92, q.z1 + 0.74, 0.18, 7, 5);
      });
  S.scatter(
    1,
    1.7,
    1.1,
    (mb, lod, x, z) => {
      if (lod > 1) return;
      mb.use(0xb9c0c2, M.STONE).cbox(x, 0, z, 1.3, 0.55, 0.7);
      if (lod) return;
      mb.use(0x6fb0d0, M.WATER_STILL).cbox(x, 0.56, z, 1.0, 0.02, 0.42, 'Y');
      mb.use(tb, M.WOOD);
      for (const e of [-1, 1]) mb.cbox(x + e * 0.78, 0, z, 0.1, 2, 0.1, 'xXzZ');
      mb.use(rh, M.ROOF_SHINGLE).gable(x - 0.85, z - 0.45, x + 0.85, z + 0.45, 2, 0.35, {
        over: 0.22,
        th: 0.08,
        gableHex: 0x8f6a4a,
        gableMat: M.WOOD,
      });
    },
    { x0: cx - 6, x1: cx + 6, z0: q.z1 + 2.5, z1: Z - 2 },
  );
  S.scatter(
    1,
    1.9,
    0.5,
    (mb, lod, x, z) => {
      if (lod) return;
      mb.use(0x8f6a4a, M.WOOD);
      for (const e of [-1, 1]) mb.cbox(x + e * 0.75, 0, z, 0.08, 1.9, 0.08, 'xXzZ');
      mb.use(0xf2ece0, M.PLASTER).cbox(x, 0.9, z, 1.42, 0.8, 0.05, 'xXyYzZ');
      mb.use(rh, M.PLAIN).cbox(x, 1.9, z, 1.9, 0.08, 0.45, 'xXyYzZ');
    },
    { x0: -X, x1: X, z0: Z - 6 - S.D, z1: Z - S.D },
  );
  if (r.chance(0.6))
    S.scatter(
      1,
      2,
      1.8,
      (mb, lod, x, z) => {
        if (lod > 1) return;
        mb.use(0xb9c0c2, M.STONE).cbox(x, 0, z, 1.4, 0.7, 1.3);
        mb.use(0xa87650, M.WOOD).cbox(x, 0.7, z, 0.8, 0.8, 0.7, 'xXzZ');
        mb.use(rh, M.ROOF_TILE).gable(x - 0.4, z - 0.35, x + 0.4, z + 0.35, 1.5, 0.35, {
          axis: 'z',
          over: 0.25,
          th: 0.09,
          gableHex: 0xa87650,
          gableMat: M.WOOD,
        });
        if (!lod) mb.use(0xe5522f, M.PLAIN).cbox(x, 0.72, z + 0.5, 0.5, 0.3, 0.05);
      },
      { x0: -X, x1: X, z0: -Z, z1: 0 },
    );
  const kinds = r.pick([
    ['tree_cedar', 'tree_cedar', 'tree_camphor'],
    ['tree_camphor', 'tree_zelkova', 'tree_ginkgo'],
    ['tree_cedar', 'tree_sakura', 'tree_bamboo'],
    ['tree_pine', 'tree_camphor', 'tree_sakura'],
  ]);
  let k = 0;
  for (let i = 0; i < 70 && k < 9; i++) {
    const id = S.q.pick(kinds),
      sc = S.q.f(0.6, 0.95),
      R =
        {
          tree_camphor: 6.3,
          tree_zelkova: 5,
          tree_cedar: 2.4,
          tree_bamboo: 2.4,
          tree_ginkgo: 2.8,
          tree_sakura: 4.4,
          tree_pine: 3.4,
        }[id] * sc,
      x = S.q.f(-X + 1, X - 1),
      z = S.q.f(-Z + 1, Z - 2);
    if (
      S.used.some((u) => u.big && Math.hypot(u.big[0] - x, u.big[1] - z) < (u.big[2] + R) * 0.62) ||
      (z > q.z0 - 1 && Math.abs(x - cx) < R * 0.45 + 1.2)
    )
      continue;
    if (S.big(id, x, z, sc, R)) {
      S.used.at(-1).big = [x, z, R, id];
      k++;
    }
  }
  const grove = S.used
    .filter((u) => u.big)
    .slice(0, 3)
    .map((u) => u.big);
  S.do((mb, lod) => {
    if (lod < 2) return;
    for (const [x, z, R, id] of grove) {
      const tall = id === 'tree_cedar' || id === 'tree_ginkgo' || id === 'tree_bamboo',
        pink = id === 'tree_sakura',
        h = pink
          ? 0xf2a9c0
          : ({ tree_cedar: 0x3f8a5e, tree_pine: 0x3f8a5e, tree_ginkgo: 0x9fcf5e, tree_bamboo: 0x8cc66e }[id] ??
            0x5ba35a),
        ry = tall ? R * 1.9 : R * 0.72,
        a = Math.min(R * 0.85, X - Math.abs(x) + 0.5),
        c = Math.min(R * 0.85, Z - Math.abs(z) + 0.5);
      lump(mb, x, tall ? ry + 0.6 : R * 0.95, z, a, ry, c, {
        low: pink ? mixHex(h, 0xb07ab8, 0.35) : mixHex(h, 0x2f7a62, 0.45),
        top: h,
        seg: 5,
        lat: [-0.7, 0.2, 0.85],
        open: true,
      });
    }
  });
  S.scatter(5, 0.8, 0.8, (mb, lod, x, z) => rock(mb, x, 0, z, S.at(x, z).f(0.2, 0.4), S.at(x, z, 1), lod, 0xb9c4b4));
  plant(S, { crop: 0, trees: 3, n: 0 });
}
/** Water mill on a stream along one side of the lot, with a mill house (often a noodle shop). */
function mill(S) {
  const r = S.r,
    { b, X, Z } = S,
    s = r.sign(),
    cw = 1.7,
    wx = s * (X - 1.55),
    th = r.chance(0.55),
    t = thatchTop(r),
    sk = skin(S, r.pick(['old', 'board'])),
    R = r.f(1.7, 2.3),
    w = clamp(b.w * 0.42, 6.5, 10),
    d = clamp(b.d * 0.3, 5.6, 8.4),
    x1 = wx - s * (cw / 2 + 0.55),
    z0 = lerp(-Z + 2, 0, r.f(0, 0.7)),
    q = { x0: s < 0 ? x1 : x1 - w, x1: s < 0 ? x1 + w : x1, z0, z1: z0 + d },
    H = b.floors > 1 ? 4.9 : 3.3,
    shop = r.chance(0.6),
    rh = S.roof;
  const ch = { x0: wx - cw / 2, x1: wx + cw / 2, z0: -Z + 0.02, z1: Z - 0.02 };
  (S.holes = []).push(ch);
  S.claim(ch.x0 - 0.35, -Z, ch.x1 + 0.35, Z);
  S.drive(-s * (X - 2.6), 3.6, q.z1 + 1, 'gravel');
  S.border(r.pick(['none', 'bamboo', 'hedge', 'wood']), 0.95, { sides: 'f' });
  S.do((mb, lod) => {
    if (lod > 1) return;
    mb.use(0x5fb4dc, M.WATER_STILL).box(ch.x0, -0.14, ch.z0, ch.x1, -0.14, ch.z1, 'Y');
    hollow(mb.use(0xaab4b8, M.TATAMI_STONE), ch.x0, -0.14, ch.z0, ch.x1, 0, ch.z1, 'xXzZ');
    mb.use(0xb9c0c2, M.TATAMI_STONE);
    for (const x of [ch.x0 - 0.15, ch.x1 + 0.15]) mb.box(x - 0.15, 0, ch.z0 + 0.1, x + 0.15, 0.24, ch.z1 - 0.1);
    if (lod) return;
    mb.use(0xe6f6fb, M.PLAIN);
    const g = S.at(7, 7);
    for (let i = 0; i < 9; i++) {
      const z = g.f(ch.z0 + 1, ch.z1 - 1.5),
        x = g.f(ch.x0 + 0.2, ch.x1 - 0.5);
      if (Math.abs(z - (z0 + d / 2)) < R) continue;
      mb.box(x, -0.11, z, x + 0.06 + g.f(0, 0.1), -0.11, z + g.f(0.4, 1.2), 'Y');
    }
    const bz = lerp(q.z1, Z, 0.55);
    if (bz < Z - 1.2) {
      mb.use(0xb98a5e, M.WOOD).box(ch.x0 - 0.5, 0.25, bz - 0.55, ch.x1 + 0.34, 0.37, bz + 0.55, 'xXyYzZ');
      for (const e of [-1, 1])
        railing(
          mb,
          [
            [ch.x0 - 0.4, bz + e * 0.48],
            [ch.x1 + 0.3, bz + e * 0.48],
          ],
          0.37,
          { kind: 'wood', h: 0.8, hex: 0x8f6a4a },
          lod,
        );
    }
  });
  const top = th
      ? {
          kind: 'hipgable',
          f: 0.62,
          th: 0.5,
          rise: d * 0.5,
          over: 0.65,
          hex: t.hex,
          mat: M.WOOD,
          ridge: t.k,
          cap: t.cap,
        }
      : {
          kind: r.pick(['gable', 'hipgable']),
          f: 0.55,
          th: 0.18,
          rise: d * 0.3,
          over: 0.6,
          hex: rh,
          mat: M.ROOF_TILE,
          ridge: true,
          orn: true,
        },
    out = [];
  const p = house(S, q, {
    style: sk.mat === M.WOOD ? 'board' : 'old',
    skin: sk,
    floors: b.floors,
    H,
    top: { ...top, axis: 'x', over: Math.min(top.over, 0.5) },
    skirts: b.floors > 1 && !th ? 'f' : '',
    px: -s,
    porch: shop ? false : undefined,
    skirtHex: rh,
  });
  S.farRoof = top.hex;
  const side = s < 0 ? 'l' : 'r',
    F = S.face(p.v, side),
    cz = z0 + d / 2;
  F.used.push([0, F.L, 0, H - 0.7]);
  S.do((mb, lod) => {
    waterWheel(mb, wx, R - 0.08, cz, R, 0.85, 0.2, lod);
    if (lod) return;
    const y = 2 * R + 0.22,
      zf = -Z + 0.4,
      x = wx;
    mb.use(0x8f6a4a, M.WOOD);
    mb.box(x - 0.36, y - 0.08, zf, x + 0.36, y, cz - 0.1, 'xXyYzZ');
    for (const e of [-1, 1]) mb.box(x + e * 0.32 - 0.04, y, zf, x + e * 0.32 + 0.04, y + 0.26, cz - 0.1, 'xXYzZ');
    mb.use(0x7cc4e8, M.WATER_STILL).box(x - 0.28, y + 0.13, zf, x + 0.28, y + 0.13, cz - 0.1, 'Y');
    mb.use(0xdff2fa, M.PLAIN).box(x - 0.27, 2 * R - 0.25, cz - 0.1, x + 0.27, y + 0.13, cz - 0.04, 'xXZ');
    mb.use(0x7d5f45, M.WOOD);
    for (let z = zf + 0.3; z < cz - R - 0.2; z += 2.2)
      for (const e of [-1, 1]) mb.cbox(x + e * 0.98, 0.24, z, 0.12, y - 0.32, 0.12, 'xXzZ');
    for (let z = zf + 0.3; z < cz - R - 0.2; z += 2.2)
      mb.box(x - 1.1, y - 0.2, z - 0.05, x + 1.1, y - 0.08, z + 0.05, 'xXyYzZ');
  });
  const f = S.fit([3, 5], [2.8, 4], s < 0 ? ['br', 'fr'] : ['bl', 'fl'], 1.3, 1);
  if (f) out.push(barn(S, f, r.chance(0.5) ? 'f' : s < 0 ? 'l' : 'r', { mat: M.WOOD, kind: 'gable', roof: rh }));
  if (shop) {
    const G = S.face(p.v, 'f');
    board(S, G, p.px < 0 ? 1.3 : G.L - 1.3, 2.3, 1.9, 105, 0x8f6a4a, 'old');
    flags(S, clamp((q.x0 + q.x1) / 2, -X + 3, X - 3), Math.min(Z - S.D - 1.6, q.z1 + 3.2), 2, [82, 94, 91]);
  }
  dress(S, p);
  for (const o of out) o.dress();
  S.area({ x0: q.x0, x1: q.x1, z0: q.z1, z1: q.z1 + 3.4 }, 'gravel');
  if (shop && S.D < 1) {
    const bz = q.z1 + 2.6;
    S.scatter(
      2,
      1.9,
      1.4,
      (mb, lod, x, z) => {
        if (lod) return;
        mb.use(0xb5413c, M.PLAIN).cbox(x, 0.38, z, 1.7, 0.07, 0.75, 'xXyYzZ');
        mb.use(0x8f6a4a, M.WOOD);
        for (const e of [-1, 1]) mb.cbox(x + e * 0.7, 0, z, 0.08, 0.38, 0.6, 'xXzZ');
        beam(mb, [x + 0.7, 0.4, z - 0.5], [x + 0.7, 2.2, z - 0.5], 0.05);
        mb.use(0xe5522f, M.PLAIN).cyl(x + 0.7, 2.0, z - 0.5, 1.0, 0.32, 10, { r1: 0.05, capBottom: true });
      },
      { x0: q.x0, x1: q.x1, z0: q.z1 + 0.4, z1: bz + 3 },
    );
  }
  S.yard = { x0: -X, x1: X, z0: q.z1, z1: Z };
  plant(S, { crop: 1, trees: 4, n: 2, garden: true, things: ['kei', 'crates', 'car', 'daikon'] });
}
/** Tea grower: house, drying shed, clipped rows of tea and wind machines against frost. */
function tea(S) {
  const r = S.r,
    { b, X, Z } = S,
    d = clamp(b.d * 0.24, 6, 8.2),
    hx = S.roof,
    green = S.q.pick([0x5f9f5a, 0x4f9a5f, 0x74b25f]);
  S.base.hex = 0x9dcf76;
  const kind = r.pick(['hipgable', 'gable', 'hip']);
  const c = compound(S, {
    style: r.pick(['old', 'new', 'board']),
    front: b.d > 26 && r.chance(0.55),
    w: [9.5, 13],
    d: [d - 0.3, d + 0.3],
    top: { kind, f: 0.55, th: 0.17, axis: 'x', rise: d * 0.26, over: 0.7, hex: hx, mat: M.ROOF_TILE, ridge: true },
    skirts: r.pick(['f', 'frbl']),
    border: ['hedge', 0.8, { sides: 'f', hex: green }],
    yardD: r.f(3, 4.5),
    out: [
      [
        (T, q, to) => barn(T, q, to, { mat: r.pick([M.WOOD, M.CORRUGATED]), kind: 'gable', H: 3.6 }),
        [4.5, 7.5],
        [5, 8],
        ['bfar', 'fnear'],
        'f',
      ],
    ],
  });
  if (c.outs[0]) {
    const F = S.face(c.outs[0].v, 'f');
    board(S, F, F.L / 2, 2.72, Math.min(F.L - 1, 2.4), 98, 0xd3ae82, 'old');
    F.S.do((mb, lod) => {
      if (lod) return;
      const v = c.outs[0].v;
      mb.use(0xb9c4cc, M.PLAIN).cyl(v.x1 - 0.8, v.y1 + 0.2, v.z0 + 1, 0.16, v.top.rise + 1.1, 8, { cap: false });
      mb.cyl(v.x1 - 0.8, v.y1 + v.top.rise + 1.4, v.z0 + 1, 0.3, 0.2, 8, { r1: 0.05, capBottom: true });
    });
  }
  scene(S, ['kei', 'crates', 'car', 'laundry'], 2, S.yard);
  const beds = [];
  for (let i = 0; i < 4; i++) {
    const g = S.gap(2.8, 3, 0.45, true, [40, 40]);
    if (g) {
      crops(S, g, { kinds: ['tea'], step: 1.72, soil: 0xc2b08a });
      beds.push(g);
    }
  }
  for (const g of beds.slice(0, 3)) {
    const x = lerp(g.x0 + 0.5, g.x1 - 0.5, S.q.f(0.3, 0.7)),
      z = lerp(g.z0, g.z1, 0.5),
      h = S.q.f(5.6, 6.8),
      a = S.q.f(0, 6.28);
    if ((g.x1 - g.x0) * (g.z1 - g.z0) > 18)
      S.do((mb, lod) => {
        if (lod) return;
        mb.use(0xdfe5e8, M.PLAIN).cyl(x, 0, z, 0.075, h, 7, { r1: 0.055 });
        at(mb, x, h, z, a, () => {
          mb.rotateX(0.5);
          mb.use(0xf2f4f2, M.PLAIN).cbox(0, -0.14, 0, 0.26, 0.28, 0.7, 'xXyYzZ');
          for (let i = 0; i < 3; i++)
            at(mb, 0, 0, 0.39, 0, () => {
              mb.rotateZ((i / 3) * TAU + 0.4);
              mb.box(-0.07, 0.06, 0, 0.07, 0.72, 0.03, 'xXYzZ');
            });
        });
        mb.use(0xe5522f, M.PLAIN).cbox(x, 1.3, z, 0.24, 0.36, 0.2, 'xXyYzZ');
      });
  }
  plant(S, { crop: 0, trees: 2, n: 0 });
}
/** Weekend house in a garden: A-frame, log cabin, small modern shed-roof house or a hut on stilts. */
function cottage(S) {
  const r = S.r,
    { b, X, Z } = S,
    two = b.floors > 1,
    kind = r.weighted(['aframe', 'log', 'modern', 'chalet'], [2, 2, 1.6, 1.4]),
    s = r.sign(),
    wide = b.w > 13,
    wood = vary(r, r.pick([0xb98a5e, 0xc79a6c, 0xa87650, 0x8f6a4a, 0x7f8f8a, 0x5f7a86, 0xb5614c, 0xf4f1ea]), 0.05),
    rf = vary(r, r.pick([0x5f6f88, 0x4f6a72, 0xb5614c, 0x6e9a78, 0x8c5f4e, 0x7f93a8]), 0.05),
    way = S.drive(-s * (X - 1.05 - 1.45), 2.9, Z - S.D - 5.4, r.pick(['gravel', 'setts', 'concrete'])),
    back = clamp(b.d * 0.12, 1.4, 4),
    dk = clamp(b.d * 0.12, 1.5, 2.8),
    room = Z - (wide ? 1.4 : S.D + 5.7) - dk + Z - back;
  S.base.hex = 0x9ccb74;
  S.border(r.pick(['wood', 'hedge', 'picket', 'none', 'none', 'stone']), 0.85, { sides: r.pick(['f', 'frl', 'frbl']) });
  const W = kind === 'aframe' ? clamp(b.w * 0.42, 5.4, 7.4) : clamp(b.w - (wide ? 6.4 : 2.6), 5.4, 9),
    D = clamp(room, 4.6, kind === 'aframe' ? 9 : 7.6),
    far = wide ? clamp((b.d - 18) * 0.35, 0, 5) : 0,
    x0 = s < 0 ? -X + 1.25 : X - 1.25 - W,
    z0 = -Z + back + far * r.next(),
    q = { x0, x1: x0 + W, z0, z1: z0 + D },
    fr = r.pick([0xf4f1ea, 0x55657e, 0x7d5f45]);
  let v, H;
  if (kind === 'aframe') {
    const e = 0.35,
      rise = (two ? 1.22 : 1.02) * W;
    v = S.vol(q, {
      hex: wood,
      mat: M.WOOD,
      y1: e,
      fh: 2.6,
      top: {
        kind: 'gable',
        axis: 'z',
        rise,
        over: 0.55,
        th: 0.2,
        hex: rf,
        mat: r.pick([M.ROOF_SHINGLE, M.ROOF_METAL]),
        ridge: true,
        gable: wood,
        gableMat: M.WOOD,
      },
    });
    H = e;
    S.do((mb, lod) => {
      if (lod > 1) return;
      for (const sd of 'fb')
        onSide(mb, q, sd, (L) => {
          const c = L / 2,
            k = rise / (L / 2),
            hw = (y) => (e + rise - y) / k;
          if (sd === 'b') {
            windowGeo(mb, c, 1.2, 0, Math.min(1.4, 2 * hw(2.4) - 0.6), 1.0, { hex: fr }, lod);
            if (rise > 4.8) windowGeo(mb, c, 3.4, 0, Math.min(1, 2 * hw(4.4) - 0.5), 0.9, { hex: fr }, lod);
            return;
          }
          const gw = Math.min(2 * hw(2.35) - 0.5, 4.4),
            g2 = 2 * hw(3.95) - 0.5;
          if (gw > 2.4) {
            door(mb, c - gw / 2 + 0.55, 0.36, 0, 0.9, 1.98, { kind: 'glass', hex: fr, frame: fr }, lod);
            windowGeo(
              mb,
              c + 0.65,
              0.42,
              0,
              gw - 1.5,
              1.92,
              { kind: 'fixed', nx: Math.round(gw - 1), hex: fr, sill: false },
              lod,
            );
          } else door(mb, c, 0.36, 0, 0.95, 1.98, { kind: 'glass', hex: fr, frame: fr }, lod);
          if (g2 > 0.9)
            windowGeo(mb, c, 2.75, 0, Math.min(g2, 2.6), 1.15, { kind: 'fixed', nx: 2, hex: fr, sill: false }, lod);
          if (rise > 6.4)
            windowGeo(
              mb,
              c,
              4.7,
              0,
              Math.min(1.1, 2 * hw(5.6) - 0.4),
              0.85,
              { kind: 'fixed', nx: 1, hex: fr, sill: false },
              lod,
            );
        });
    });
  } else {
    H = kind === 'modern' ? (two ? 4.9 : 2.8) : kind === 'chalet' ? (two ? 5.2 : 3.1) : two ? 3.6 : 2.75;
    const top =
      kind === 'modern'
        ? {
            kind: 'shed',
            rise: r.f(0.8, 1.4),
            high: r.pick(['f', 'l', 'r', 'b']),
            over: 0.55,
            hex: rf,
            mat: M.ROOF_METAL,
          }
        : {
            kind: 'gable',
            axis: kind === 'chalet' ? 'z' : r.pick(['x', 'z']),
            over: kind === 'chalet' ? 0.95 : 0.55,
            th: 0.18,
            hex: rf,
            mat: r.pick([M.ROOF_SHINGLE, M.ROOF_METAL, M.ROOF_TILE]),
            ridge: true,
            gableMat: M.WOOD,
          };
    if (top.kind === 'gable') top.rise = (top.axis === 'z' ? W : D) * (kind === 'chalet' ? 0.24 : r.f(0.34, 0.5));
    v = S.vol(q, {
      hex: wood,
      mat: kind === 'modern' && r.chance(0.4) ? M.PLASTER : M.WOOD,
      y1: H,
      fh: two ? H / 2 : H,
      pat: HOUSEPAT,
      top,
    });
  }
  // deck along the front, with steps
  const dy = 0.34,
    D0 = { x0: q.x0 + 0.1, x1: q.x1 - 0.1, z0: q.z1, z1: q.z1 + dk },
    sx = lerp(D0.x0 + 1, D0.x1 - 1, r.next()),
    rail = r.pick(['bars', 'wood', 'none', 'wood']);
  S.claim(D0.x0, D0.z0, D0.x1, D0.z1 + 0.75);
  const roofed = kind !== 'aframe' && r.chance(0.45);
  S.do((mb, lod) => {
    if (lod > 1) return;
    mb.use(0xc79a6c, M.WOOD).box(D0.x0, dy - 0.1, D0.z0, D0.x1, dy, D0.z1, 'xXyYZ');
    if (roofed) {
      mb.use(rf, M.ROOF_METAL);
      skirt(mb, q, Math.min(H - 0.25, 2.95), { sides: 'f', o: dk + 0.2, k: 0.2, hex: rf, mat: M.ROOF_METAL }, lod);
    }
    if (lod) return;
    const n = Math.max(2, Math.round((D0.x1 - D0.x0) / 2));
    mb.use(0x8f6a4a, M.WOOD);
    for (let i = 0; i <= n; i++) {
      const x = lerp(D0.x0 + 0.12, D0.x1 - 0.12, i / n);
      mb.cbox(x, 0, D0.z1 - 0.12, 0.12, dy - 0.1, 0.12, 'xXzZ');
      if (roofed) mb.cbox(x, dy, D0.z1 - 0.12, 0.12, Math.min(H - 0.25, 2.95) - 0.2 * dk - dy + 0.02, 0.12, 'xXzZ');
    }
    mb.box(sx - 0.7, 0, D0.z1, sx + 0.7, 0.17, D0.z1 + 0.32, 'xXYZ');
    if (rail !== 'none')
      for (const p of [
        [
          [D0.x0 + 0.06, D0.z0 + 0.15],
          [D0.x0 + 0.06, D0.z1 - 0.28],
          [sx - 0.75, D0.z1 - 0.28],
        ],
        [
          [sx + 0.75, D0.z1 - 0.28],
          [D0.x1 - 0.06, D0.z1 - 0.28],
          [D0.x1 - 0.06, D0.z0 + 0.15],
        ],
      ])
        railing(mb, p, dy, { kind: rail, h: 0.85, hex: rail === 'wood' ? 0xa87650 : 0x55657e }, lod);
    const g = S.at(2, 2),
      cx = sx < (D0.x0 + D0.x1) / 2 ? D0.x1 - 1.4 : D0.x0 + 1.4;
    if (dk > 1.9 && Math.abs(cx - clamp(sx, q.x0 + 0.9, q.x1 - 0.9)) > 1.75) {
      mb.use(0x8f6a4a, M.WOOD).cyl(cx, dy, D0.z0 + 1, 0.05, 0.7, 6, { cap: false });
      mb.cyl(cx, dy + 0.7, D0.z0 + 1, 0.42, 0.04, 10, { capBottom: true });
      for (const e of [-1, 1]) {
        mb.use(g.pick([0xe5774f, 0x5e8fc2, 0xf2c33c]), M.PLAIN).cbox(
          cx + e * 0.72,
          dy + 0.38,
          D0.z0 + 1,
          0.42,
          0.06,
          0.42,
          'xXyYzZ',
        );
        mb.cbox(cx + e * 0.91, dy + 0.44, D0.z0 + 1, 0.05, 0.42, 0.4);
        mb.use(0x8f6a4a, M.WOOD).cbox(cx + e * 0.72, dy, D0.z0 + 1, 0.3, 0.38, 0.3, 'xXzZ');
      }
    }
  });
  if (kind !== 'aframe') {
    const F = S.face(v, 'f');
    if (roofed) F.used.push([-1, W + 1, Math.min(H - 0.25, 2.95) - 0.12, Math.min(H - 0.25, 2.95) + 0.3]);
    const dx = clamp(sx - q.x0, 0.9, W - 0.9);
    F.put(dx, dy, 1.25, 2.12, 0.16, (mb, lod) =>
      door(mb, dx, dy, 0, 0.92, 2.0, { kind: 'panel', hex: fr === 0x55657e ? 0xb98a5e : 0x5f8a78, frame: fr }, lod),
    );
    for (const [a, e] of [
      [0.3, dx - 0.85],
      [dx + 0.85, W - 0.3],
    ])
      if (e - a > 1)
        F.win(
          (a + e) / 2,
          kind === 'modern' ? dy + 0.06 : 0.95,
          Math.min(e - a - 0.3, 2.7),
          kind === 'modern' ? 1.95 : 1.15,
          {
            kind: kind === 'modern' ? 'fixed' : 'casement',
            nx: Math.max(2, Math.round((e - a) / 1.1)),
            hex: fr,
            sill: kind !== 'modern',
            ...(kind === 'chalet' ? { flowers: S.q.pick([0xe5522f, 0xf2a9c0, 0xf2d95c]), shutters: undefined } : {}),
          },
        );
    if (two && H > 4.4) {
      if (kind === 'chalet')
        F.put(W / 2, 2.62, W - 0.5, 2.3, 0.4, (mb, lod) => {
          balcony(
            mb,
            0.35,
            W - 0.35,
            0,
            2.86,
            { depth: 0.85, rail: 'wood', h: 0.85, hex: 0x8f6a4a, slab: 0xa87650 },
            lod,
          );
          for (const e of [-1, 1])
            windowGeo(mb, W / 2 + e * W * 0.2, 2.98, 0, 1.4, 1.72, { kind: 'casement', hex: fr, sill: false }, lod);
        });
      else F.row(3.25, 1.05, { w: 1.7, hex: fr, kind: 'fixed', nx: 2 });
    } else if (two) F.row(2.62, 0.62, { w: 0.9, hex: fr, kind: 'fixed', nx: 2 });
    for (const e of 'lrb') S.face(v, e).row(1.1, 1.0, { w: 1.2, skip: 0.2, kind: 'casement', hex: fr }).life(3);
    if (two && H > 4.4)
      for (const e of 'lrb') S.face(v, e).row(3.2, 0.9, { w: 1.1, skip: 0.3, kind: 'casement', hex: fr });
    for (const e of 'frbl') S.face(v, e).bar(0, 0.3, 0xb9c0c2, 0.05, M.STONE);
    if (kind === 'log')
      S.do((mb, lod) => {
        if (lod) return;
        for (const [x, z] of [
          [q.x0, q.z0],
          [q.x1, q.z0],
          [q.x0, q.z1],
          [q.x1, q.z1],
        ])
          for (let y = 0.5; y < H - 0.35; y += 0.5) {
            mb.use(mixHex(wood, 0xf2dcb8, 0.35), M.WOOD);
            mb.cbox(x, y, z, 0.42, 0.2, 0.18, 'xXyYzZ');
            mb.cbox(x, y + 0.24, z, 0.18, 0.2, 0.42, 'xXyYzZ');
          }
      });
    if (r.chance(0.55) && v.top.kind === 'gable')
      S.do((mb, lod) =>
        chimney(
          mb,
          v.top.axis === 'z' ? lerp(q.x0, q.x1, 0.25) : lerp(q.x0, q.x1, 0.75),
          v.top.axis === 'z' ? lerp(q.z0, q.z1, 0.3) : (q.z0 + q.z1) / 2 - D * 0.22,
          H + 0.3,
          v.top.rise + 0.4,
          { w: 0.6, d: 0.6, hex: 0xb9a48c, mat: M.STONE, pots: 1 },
          lod,
        ),
      );
  }
  S.do((mb, lod) => {
    if (lod < 2 && way.z1 - way.z0 - S.D > 4.8 && S.at(5, 1).chance(0.75))
      prop(
        mb,
        S.at(5, 2).pick(['car_wagon', 'car_kei', 'car_suv', 'car_compact']),
        (way.x0 + way.x1) / 2,
        0,
        way.z0 + 2.4,
        0,
      );
  });
  S.scatter(1, 2.6, 2.6, (mb, lod, x, z) => {
    if (lod) return;
    const g = S.at(x, z);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      rock(mb, x + Math.cos(a) * 0.55, 0, z + Math.sin(a) * 0.55, 0.17, g, lod);
    }
    mb.use(0xef8a4a, M.EMISSIVE, 90).cyl(x, 0, z, 0.22, 0.4, 5, { r1: 0.02 });
    mb.use(0xb98a5e, M.WOOD);
    for (const e of [-1, 1]) beam(mb, [x - 0.55, 0.2, z + e * 1.1], [x + 0.55, 0.2, z + e * 1.1], 0.32, 0.32);
  });
  if (r.chance(0.4))
    S.scatter(1, 2.9, 2.6, (mb, lod, x, z) => {
      if (lod > 1) return;
      const c = S.at(x, z).pick([0xe5774f, 0x5e9fd8, 0xf2c33c, 0x6fb45c]);
      mb.use(c, M.PLAIN).gable(x - 1.1, z - 1.2, x + 1.1, z + 1.2, 0.03, 1.4, {
        axis: 'z',
        over: lod ? 0 : 0.06,
        th: 0.03,
        gableHex: mixHex(c, 0xffffff, 0.45),
        gableMat: M.PLAIN,
      });
    });
  let k = 0;
  for (let i = 0; i < 40 && k < 4; i++) {
    const id = S.q.pick(['tree_cedar', 'tree_round_s', 'tree_sakura', 'tree_pine']),
      sc = S.q.f(0.6, 0.85),
      R = { tree_cedar: 2.2, tree_round_s: 2, tree_sakura: 4.2, tree_pine: 3.2 }[id] * sc;
    if (S.big(id, S.q.f(-X + 1, X - 1), S.q.f(-Z + 1, Z - 1), sc, R)) k++;
  }
  S.yard = { x0: -X, x1: X, z0: -Z, z1: Z };
  plant(S, { crop: b.w > 15 ? 1 : 0, trees: 3, n: 2, things: ['laundry', 'crates', 'daikon', 'hens', 'doghouse'] });
}
/** Small holding for the edge of town: compact house, shed, kitchen garden. */
function small(S) {
  const r = S.r,
    { b, X, Z } = S,
    s = r.sign(),
    wide = b.w > 14.5,
    d = clamp(b.d * 0.36, 5, 7.6),
    w = clamp(b.w - (wide ? 6.2 : 2.6), 6.2, 10.5),
    back = clamp(b.d * 0.09, 1.2, 2.2),
    q = { z0: -Z + back, z1: -Z + back + d };
  q.x0 = s < 0 ? -X + 1.25 : X - 1.25 - w;
  q.x1 = q.x0 + w;
  const style = r.weighted(['old', 'new', 'board'], [2, 2, 1]),
    hx = S.roof,
    kind = r.pick(['gable', 'gable', 'hip', 'hipgable']),
    ax = kind === 'gable' && r.chance(0.35) ? 'z' : 'x';
  S.drive(-s * (X - 0.95 - 1.45), 2.9, wide ? -Z + 3.4 : q.z1 + 1.7, r.pick(['gravel', 'concrete', 'soil']));
  S.border(r.pick(['hedge', 'block', 'bamboo', 'wood', 'none', 'stone', 'mesh']), r.f(0.8, 1.3), {
    sides: r.pick(['f', 'frl', 'frbl']),
  });
  S.base.hex = 0xa4cf7c;
  const p = house(S, q, {
      style,
      floors: b.floors,
      top: {
        kind,
        axis: ax,
        f: 0.55,
        rise: (ax === 'x' ? d : w) * r.f(0.24, 0.32),
        over: 0.7,
        th: 0.16,
        hex: hx,
        mat: r.pick([M.ROOF_TILE, M.ROOF_TILE, M.ROOF_METAL, M.ROOF_SHINGLE]),
        ridge: true,
        orn: r.chance(0.3),
      },
      skirts: r.pick(['f', 'fr', 'lf', 'frbl', '']),
      px: -s,
      porch: wide && r.chance(0.5),
    }),
    out = [];
  const f = S.fit([2.2, 3.6], [2, 3.4], s < 0 ? ['fl', 'fr', 'br'] : ['fr', 'fl', 'bl'], 0.95, 0.95);
  if (f)
    out.push(
      barn(S, f, r.chance(0.5) ? 'b' : f.c[1] === 'l' ? 'r' : 'l', {
        H: 2.35,
        kind: r.pick(['gable', 'shed']),
        open: r.chance(0.35),
      }),
    );
  dress(S, p);
  for (const o of out) o.dress();
  S.yard = { x0: -X, x1: X, z0: q.z1, z1: Z };
  plant(S, {
    crop: 2,
    trees: 2,
    n: 2,
    things: ['laundry', 'kei', 'crates', 'doghouse', 'hens', 'daikon', 'car', 'well'],
  });
}
/** Worked land with a hut: rice racks, an orchard or a market garden with plastic tunnels. */
function field(S) {
  const r = S.r,
    { b, X, Z } = S,
    kind = r.weighted(['racks', 'orchard', 'tunnels', 'flowers'], [1.2, 1.4, 1.4, 0.8]),
    s = r.sign();
  S.drive(-s * (X - 2.3), 3, -Z + (kind === 'racks' ? b.d * 0.5 : 4), r.pick(['soil', 'gravel']), undefined);
  const lod2 = kind === 'orchard' ? 1 : 0;
  S.border(r.pick(kind === 'orchard' ? ['mesh', 'hedge', 'pipe'] : ['none', 'none', 'hedge', 'pipe']), 1, {
    sides: 'frbl',
  });
  const wr = b.floors > 1 ? [4.6, 7] : [3.6, 5.6],
    f = S.fit(wr, [3.6, 5.4], s < 0 ? ['bl', 'fl', 'br'] : ['br', 'fr', 'bl'], 0.8, 1.1),
    o =
      f &&
      barn(S, f, 'f', {
        mat: r.pick([M.WOOD, M.CORRUGATED, M.WOOD]),
        H: b.floors > 1 ? r.f(3.8, 4.8) : 2.7,
        open: r.chance(0.35),
      });
  S.yard = { x0: -X, x1: X, z0: f ? f.z1 : -Z, z1: f ? f.z1 + 6 : Z };
  if (o) {
    o.dress();
    S.area({ x0: f.x0, x1: f.x1, z0: f.z1, z1: f.z1 + 2.4 }, 'soil', EARTH);
  }
  if (kind === 'racks') {
    S.base = { kind: 'soil', hex: 0xd9c795 };
    scene(S, ['bales', 'kei', 'tractor'], 2, S.yard);
    const n = S.q.i(3, 5);
    for (let i = 0; i < n; i++) {
      const t = S.q.pick([1, 2, 2, 3]),
        L = [clamp(b.w * 0.5, 6, 13), 6, 4.5],
        z = lerp(-Z + 3, Z - S.D - 2, (i + 0.5) / n);
      for (const l of L) {
        const x = S.q.f(-X + l / 2 + 1, X - l / 2 - 1);
        if (S.free(x - l / 2, z - 0.8, x + l / 2, z + 0.8, 0.2)) {
          S.claim(x - l / 2, z - 0.8, x + l / 2, z + 0.8);
          S.do((mb, lod) => riceRack(mb, x, z, 0, l, t, S.at(x, z), lod));
          break;
        }
      }
    }
    S.do((mb, lod) => {
      if (lod) return;
      const g = S.at(6, 6);
      mb.use(0xe6d49a, M.WOOD);
      for (let z = -Z + 1; z < Z - S.D - 0.8; z += 1.15)
        for (let i = 0; i < 2; i++) {
          const a = g.f(-X + 0.8, X - 4),
            l = g.f(2, 5);
          if (S.free(a, z - 0.12, Math.min(a + l, X - 0.8), z + 0.12, 0.05))
            mb.box(a, 0, z - 0.09, Math.min(a + l, X - 0.8), 0.1, z + 0.09, 'xXYzZ');
        }
    });
    S.scatter(2, 1.7, 0.7, (mb, lod, x, z) =>
      scarecrow(mb, x, z, S.at(x, z).f(-1, 1), S.at(x, z).pick([0x5e8fc2, 0xb5614c, 0xf2c33c]), lod),
    );
  } else if (kind === 'orchard') {
    const fr = r.pick([0xf08a3c, 0xe5522f, 0xf2c33c, 0xf6e6a0]),
      h = r.f(3, 3.9),
      st = Math.max(r.f(3.9, 4.6), Math.sqrt((b.w * b.d) / 38));
    for (let z = -Z + 2.4; z < Z - S.D - 1.4; z += st)
      for (let x = -X + 2.2; x < X - 1.8; x += st) {
        const jx = x + S.q.f(-0.25, 0.25),
          jz = z + S.q.f(-0.25, 0.25);
        if (S.free(jx - 1.1, jz - 1.1, jx + 1.1, jz + 1.1, 0))
          S.put(jx, jz, 1, 1, (mb, lod) => fruitTree(mb, jx, jz, h, S.at(jx, jz), lod, fr, 5));
      }
    scene(S, ['kei', 'crates', 'crates'], 3);
    S.scatter(2, 0.9, 0.9, (mb, lod, x, z) => {
      if (lod) return;
      mb.use(0xb9c4cc, M.PLAIN);
      for (const e of [-1, 1]) {
        beam(mb, [x + e * 0.3, 0, z + 0.3], [x + e * 0.16, 2.2, z], 0.05, 0.05, false);
        for (let i = 1; i < 6 && e > 0; i++)
          beam(
            mb,
            [x - 0.3 + i * 0.023, i * 0.36, z + 0.3 - i * 0.05],
            [x + 0.3 - i * 0.023, i * 0.36, z + 0.3 - i * 0.05],
            0.04,
            0.04,
            false,
          );
      }
      beam(mb, [x, 0, z - 0.42], [x, 2.15, z - 0.02], 0.05, 0.05, false);
    });
  } else if (kind === 'tunnels') {
    const w = r.f(4.2, 5.2),
      L = clamp(b.d * 0.5, 8, 18);
    let n = 0;
    for (let i = 0; i < 4 && n < 3; i++) {
      const g = S.gap(w, 7, 0.5, false);
      if (!g) break;
      const l = Math.min(L, g.z1 - g.z0),
        t = { x0: g.x0, x1: g.x0 + w, z0: g.z1 - l, z1: g.z1 };
      S.claim(t.x0, t.z0 - 0.2, t.x1, t.z1 + 0.9);
      const op = S.q.chance(0.4);
      S.do((mb, lod) => tunnel(mb, t, { side: 1.25, rise: 1.5, open: op, base: lod > 1 ? -b.drop : 0 }, lod));
      S.far3.push([(t.x0 + t.x1) / 2, (t.z0 + t.z1) / 2, w, l, 0, 2.3]);
      n++;
    }
    for (let i = 0; i < 2; i++) {
      const g = S.gap(2.4, 3, 0.45, true, [20, 14]);
      if (g) crops(S, g, {});
    }
  } else
    for (let i = 0; i < 4; i++) {
      const g = S.gap(3, 3, 0.5, true, [40, 12]);
      if (g) crops(S, g, { kinds: i ? ['flower', 'flower', 'leaf'] : ['flower'], step: 0.95 });
    }
  plant(S, {
    crop: kind === 'racks' ? 0 : 1,
    trees: lod2 ? 0 : 2,
    n: 3,
    things: ['crates', 'kei', 'tank', 'tractor', 'bales'],
  });
}
/** Set of plastic tunnels (special lots 'greenhouse'). */
function tunnels(S) {
  const r = S.r,
    { b, X, Z } = S,
    s = r.sign(),
    lane = clamp(b.w * 0.16, 3.4, 6);
  S.base = { kind: r.pick(['soil', 'gravel', 'grass']), hex: undefined };
  S.drive(-s * (X - 0.8 - lane / 2), lane, -Z + 2, r.pick(['gravel', 'concrete']));
  S.border(r.pick(['none', 'mesh', 'hedge']), 1.1, { sides: 'frbl' });
  const x0 = s < 0 ? -X + 1.3 : -X + lane + 2,
    x1 = s < 0 ? X - lane - 2 : X - 1.3,
    gw = r.f(5, 6.6),
    W = x1 - x0,
    n = Math.max(1, Math.floor((W + 0.9) / (gw + 0.9))),
    w = Math.min(8, (W + 0.9) / n - 0.9),
    hutZ = b.d > 27 ? r.f(6.5, 9) : 0,
    zf = Z - S.D - 2.4 - (S.up ? 0 : hutZ),
    hex = r.pick([0xe4f1f1, 0xeaf3ee, 0xdcecf2]),
    side = r.f(1.3, 1.8),
    rise = w * r.f(0.26, 0.33),
    rows = b.d > 44 ? 2 : 1,
    z0 = -Z + 1.4,
    ll = (zf - z0 - (rows - 1) * 3.4) / rows,
    L = [];
  S.farHex = hex;
  S.farRoof = hex;
  S.fac = FAR.PLAIN;
  for (let k = 0; k < rows; k++)
    for (let i = 0; i < n; i++) {
      const cut2 = S.q.chance(0.2) ? S.q.f(0, ll * 0.3) : 0,
        t = { x0: x0 + i * (w + 0.9), z0: z0 + k * (ll + 3.4) + cut2, z1: z0 + k * (ll + 3.4) + ll };
      t.x1 = t.x0 + w;
      S.claim(t.x0, t.z0, t.x1, t.z1 + 1);
      const bare = S.q.chance(0.12),
        op = S.q.chance(0.35),
        crop = S.q.pick(GREENS);
      L.push(t);
      S.do((mb, lod) => {
        if (bare && lod) {
          if (lod > 1) {
            mb.use(crop, M.PLAIN).box(t.x0 + 0.5, -b.drop, t.z0 + 0.5, t.x1 - 0.5, 0.45, t.z1 - 0.5, 'xXzZY');
            return;
          }
          /* rows under bare hoops */ for (let j = 0; j < 4; j++) {
            const x = lerp(t.x0 + 0.8, t.x1 - 0.8, j / 3);
            mb.use(crop, M.PLAIN).box(x - 0.3, 0, t.z0 + 0.6, x + 0.3, 0.45, t.z1 - 0.6, 'xXzZY');
          }
          mb.use(0xb9c4cc, M.PLAIN);
          for (let j = 0; j < 4; j++) {
            const z = lerp(t.z0 + 0.15, t.z1 - 0.15, j / 3),
              m = (t.x0 + t.x1) / 2,
              H = side + rise * 0.8;
            for (const [p, q] of [
              [
                [t.x0, 0],
                [t.x0, side],
              ],
              [
                [t.x0, side],
                [m - w * 0.25, H],
              ],
              [
                [m - w * 0.25, H],
                [m + w * 0.25, H],
              ],
              [
                [m + w * 0.25, H],
                [t.x1, side],
              ],
              [
                [t.x1, side],
                [t.x1, 0],
              ],
            ])
              beam(mb, [p[0], p[1], z], [q[0], q[1], z], 0.09, 0.09, false);
          }
          return;
        }
        if (!bare) {
          tunnel(mb, t, { side, rise, hex, open: op, base: lod > 1 ? -b.drop : 0 }, lod);
          return;
        }
        mb.use(0xb9c4cc, M.PLAIN);
        const m = Math.max(3, Math.round((t.z1 - t.z0) / 2));
        const arc = Array.from({ length: 9 }, (_, j) => {
          const a = Math.PI * (j / 8);
          return [(t.x0 + t.x1) / 2 + Math.cos(a) * w * 0.5, side + Math.sin(a) * rise];
        });
        for (let j = 0; j <= m; j++) {
          const z = lerp(t.z0 + 0.1, t.z1 - 0.1, j / m);
          mb.tube([[t.x1, 0, z], ...arc.map(([x, y]) => [x, y, z]), [t.x0, 0, z]], 0.03, 4);
        }
        for (const [x, y] of [arc[0], arc[4], arc[8]]) beam(mb, [x, y, t.z0], [x, y, t.z1], 0.05);
        for (let j = 0; j < 4; j++) {
          const x = lerp(t.x0 + 0.8, t.x1 - 0.8, j / 3);
          mb.use(0xb99e7c, M.SOIL);
          sweep(
            mb,
            [
              [x, t.z0 + 0.5],
              [x, t.z1 - 0.5],
            ],
            [
              [-0.4, 0],
              [-0.3, 0.14],
              [0.3, 0.14],
              [0.4, 0],
            ],
          );
          mb.use(crop, M.LEAVES);
          sweep(
            mb,
            [
              [x, t.z0 + 0.7],
              [x, t.z1 - 0.7],
            ],
            [
              [-0.24, 0.1],
              [-0.16, 0.45],
              [0.16, 0.45],
              [0.24, 0.1],
            ],
          );
        }
      });
    }
  for (const t of L) S.far3.push([(t.x0 + t.x1) / 2, (t.z0 + t.z1) / 2, w, t.z1 - t.z0, 0, side + rise * 0.75]);
  if (L.length > 3) {
    const a = Math.min(...L.map((t) => t.x0)),
      c = Math.max(...L.map((t) => t.x1));
    S.far3 = [[(a + c) / 2, (z0 + zf) / 2, c - a, zf - z0, 0, side + rise * 0.6]];
  }
  if (hutZ && !S.up) {
    const f = S.fit([4, 7], [3.2, 4.6], s < 0 ? ['fl', 'fr'] : ['fr', 'fl'], 1, 1.1);
    if (f)
      barn(S, f, r.pick(['f', s < 0 ? 'r' : 'l']), {
        mat: r.pick([M.CORRUGATED, M.WOOD]),
        H: 2.7,
        kind: r.pick(['gable', 'shed']),
      }).dress();
  }
  S.yard = { x0: -X, x1: X, z0: zf, z1: Z };
  plant(S, {
    crop: hutZ ? 1 : 0,
    trees: 1,
    n: 6,
    things: ['kei', 'crates', 'tank', 'tank', 'crates', 'tractor', 'bales'],
  });
}
/** Glass nursery with many ridges, packing hall, heating plant and rain water tanks (special lots 'greenhouse'). */
function glasshouse(S) {
  const r = S.r,
    { b, X, Z } = S,
    s = r.sign(),
    span = r.f(3.2, 4.2),
    hw = clamp(b.w * r.f(0.55, 0.7), 9, b.w - 6.6),
    n = Math.max(2, Math.round(hw / span)),
    w = hw / n,
    H = b.floors > 1 ? r.f(3.6, 4.4) : r.f(2.8, 3.3),
    rise = w * r.f(0.24, 0.3),
    front = clamp(b.d * 0.22, 4.6, 9),
    x0 = s < 0 ? -X + 1.3 : X - 1.3 - hw,
    q = { x0, x1: x0 + hw, z0: -Z + 1.4, z1: Z - S.D - front },
    hex = r.pick([0xcfe6ee, 0xd9ecec, 0xc4e0ee]),
    fr = r.pick([0xf4f6f6, 0xe3e8ec, 0x9fc4b0]);
  S.drive(-s * (X - 0.9 - 2.1), 4.2, -Z + 6, r.pick(['concrete', 'asphalt']));
  S.base = { kind: r.pick(['gravel', 'grass', 'concrete']) };
  S.border(r.pick(['mesh', 'none', 'hedge']), 1.2, { sides: 'frbl' });
  S.claim(q.x0, q.z0, q.x1, q.z1);
  S.farHex = hex;
  S.farRoof = hex;
  S.fac = FAR.CURTAIN;
  S.far3.push([(q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2, hw, q.z1 - q.z0, 0, H + rise * 0.6]);
  (S.holes ||= []).push(q);
  const base = r.f(0.4, 0.8),
    pink = r.chance(0.2),
    sd = r.uint();
  S.do((mb, lod) => {
    const y0 = lod > 1 ? -b.drop : 0,
      g = new Rng(sd);
    mb.use(hex, M.GLASS_ROOF).box(q.x0, lod > 1 ? y0 : base, q.z0, q.x1, H, q.z1, 'xXzZ');
    if (lod < 2) mb.use(0xcdd2d2, M.CONCRETE).box(q.x0, 0, q.z0, q.x1, base, q.z1, 'xXzZ');
    const m = lod > 1 ? Math.min(n, 5) : n,
      ww = hw / m,
      R = lod > 1 ? rise * 0.9 : rise;
    for (let i = 0; i < m; i++) {
      const a = q.x0 + i * ww,
        c = a + ww,
        e = (a + c) / 2,
        l = q.z1 - q.z0,
        sl = Math.hypot(ww / 2, R);
      mb.use(i % 3 === 1 ? mixHex(hex, 0xffffff, 0.25) : hex, M.GLASS_ROOF);
      mb.quad(
        [a, H, q.z0],
        [a, H, q.z1],
        [e, H + R, q.z1],
        [e, H + R, q.z0],
        [
          [0, 0],
          [l, 0],
          [l, sl],
          [0, sl],
        ],
      );
      mb.quad(
        [c, H, q.z1],
        [c, H, q.z0],
        [e, H + R, q.z0],
        [e, H + R, q.z1],
        [
          [0, 0],
          [l, 0],
          [l, sl],
          [0, sl],
        ],
      );
      mb.tri([a, H, q.z1], [c, H, q.z1], [e, H + R, q.z1]);
      mb.tri([c, H, q.z0], [a, H, q.z0], [e, H + R, q.z0]);
      if (lod) continue;
      mb.use(fr, M.PLAIN);
      beam(mb, [e, H + R + 0.02, q.z0 - 0.03], [e, H + R + 0.02, q.z1 + 0.03], 0.08, 0.1);
      for (const [xa, ya] of [
        [a + 0.04, H],
        [c - 0.04, H],
      ])
        beam(mb, [xa, ya, q.z1 + 0.03], [e, H + R - 0.02, q.z1 + 0.03], 0.05, 0.08, false);
      const nv = Math.floor(l / 4);
      for (let j = 0; j < nv; j++)
        if (g.chance(0.45)) {
          const z = q.z0 + 1.5 + j * 4,
            u = g.sign(),
            k = R / (ww / 2),
            x1 = e + u * 0.15,
            x2 = e + u * ww * 0.33,
            y1 = H + R - 0.15 * k,
            y2 = H + R - ww * 0.33 * k + 0.42;
          const p = [
            [x1, y1 + 0.05, z],
            [x2, y2, z],
            [x2, y2, z + 1.6],
            [x1, y1 + 0.05, z + 1.6],
          ];
          mb.use(0xe3f1f6, M.GLASS);
          mb.quad(...(u > 0 ? p.slice().reverse() : p));
          mb.quad(...(u > 0 ? p : p.slice().reverse()));
        }
    }
    if (lod) return;
    mb.use(fr, M.PLAIN);
    for (let i = 0; i <= n; i++) mb.box(q.x0 + i * w - 0.05, base, q.z1, q.x0 + i * w + 0.05, H, q.z1 + 0.06, 'xXZ');
    mb.box(q.x0 - 0.02, H - 0.06, q.z1, q.x1 + 0.02, H + 0.05, q.z1 + 0.1, 'xXyYZ');
    for (const e of [-1, 1]) {
      const x = e > 0 ? q.x1 : q.x0;
      mb.box(
        Math.min(x, x + e * 0.14),
        H - 0.08,
        q.z0,
        Math.max(x, x + e * 0.14),
        H + 0.03,
        q.z1,
        e > 0 ? 'XyYzZ' : 'xyYzZ',
      );
    }
    onSide(mb, q, 'f', () => {
      const c = w * (Math.floor(n / 2) + 0.5),
        dw = Math.min(2.2, w - 0.6);
      mb.use(fr, M.PLAIN).box(c - dw / 2 - 0.1, 0, 0, c + dw / 2 + 0.1, 2.5, 0.05, 'xXYZ');
      for (const e of [0, 1]) {
        mb.use(0xb9d9e2, M.GLASS).box(
          c - dw / 2 + (e * dw) / 2 + 0.05,
          0.1,
          0.08,
          c - dw / 2 + ((e + 1) * dw) / 2 - 0.05,
          2.35,
          0.08,
          'Z',
        );
      }
      lampWall(mb, c + dw / 2 + 0.3, 2.1, 0.0, 'box', {}, lod);
    });
    if (pink) {
      mb.use(0xf2a9d8, M.EMISSIVE, 40);
      for (let i = 0; i < n; i++)
        mb.box(q.x0 + i * w + 0.35, 1.3, q.z1 + 0.025, q.x0 + (i + 1) * w - 0.35, 1.36, q.z1 + 0.025, 'Z');
    }
  });
  const f = S.fit([4.5, 11], [3.4, front - 2], s < 0 ? ['fl', 'br'] : ['fr', 'bl'], 0.9, 1.1);
  if (f) {
    const u = barn(S, f, 'f', { mat: r.pick([M.CORRUGATED, M.METAL_PANEL]), kind: r.pick(['shed', 'gable']), H: 3.2 });
    u.dress();
    if (r.chance(0.6)) {
      const F = S.face(u.v, 'f');
      board(S, F, F.L - 1.2, 2.4, 1.8, 8, 0xf4f1ea, 'shop');
    }
  }
  for (let i = 0; i < 2; i++)
    S.scatter(1, 2.7, 2.7, (mb, lod, x, z) => {
      if (lod > 1) return;
      mb.use(i ? 0x9dbfa2 : 0xdfe5e8, M.CORRUGATED).cyl(x, 0, z, 1.2, 2.3, lod ? 8 : 16, { cap: false });
      mb.use(0xb9c4cc, M.METAL_PANEL).cyl(x, 2.3, z, 1.25, 0.35, lod ? 8 : 16, { r1: 0.1 });
    });
  S.scatter(
    1,
    1.5,
    1.5,
    (mb, lod, x, z) => {
      if (lod > 1) return;
      mb.use(0xc98468, M.BRICK).cbox(x, 0, z, 1.2, 1.7, 1.2);
      if (!lod) mb.use(0xb9c4cc, M.PLAIN).cyl(x, 1.7, z, 0.15, 3.6, 8);
    },
    { x0: -X, x1: X, z0: -Z, z1: Z },
  );
  S.yard = { x0: -X, x1: X, z0: q.z1, z1: Z };
  plant(S, {
    crop: 1,
    trees: 2,
    n: 5,
    kinds: ['flower', 'cabbage', 'leaf'],
    things: ['kei', 'crates', 'crates', 'car', 'tank'],
  });
}

// ------------------------------------------------------------------------------------------------ archetypes
const A = (id, zh, zones, w, d, int, design, o = {}) => ({
  id,
  zh,
  zones,
  w,
  d,
  floors: [1, 2],
  floorH: 2.9,
  int,
  build(b, mb, lod, rng) {
    const S = new Site(b, rng);
    design(S);
    S.render(mb, lod);
  },
  far(b, rng) {
    const S = new Site(b, rng);
    design(S);
    return S.far();
  },
  ...o,
});
export const archetypes = [
  A('ru_minka', '茅草顶农家', { FARM: 1.1, HILLSIDE: 0.1 }, [16.5, 37], [17.5, 41], [0, 0.85], minka),
  A('ru_honke', '瓦顶大宅与土藏', { FARM: 1.2, HILLSIDE: 0.1 }, [16.5, 37], [17.5, 41], [0.15, 1], honke),
  A('ru_shin', '新式农家与机械库', { FARM: 1.3, SUBURB: 0.1 }, [16.5, 37], [17.5, 41], [0.2, 1], shin),
  A('ru_barnyard', '大谷仓', { FARM: 0.7 }, [16.5, 37], [17.5, 41], [0, 1], barnyard),
  A('ru_coop', '农业合作社与筒仓', { FARM: 0.35 }, [18, 37], [22, 41], [0.25, 1], coop),
  A('ru_dairy', '牛舍', { FARM: 0.5 }, [18, 37], [20, 41], [0, 0.9], dairy),
  A('ru_stand', '路边蔬菜直卖所', { FARM: 0.45, SUBURB: 0.12 }, [16.5, 37], [17.5, 41], [0, 1], stand),
  A('ru_shrine', '村社小林', { FARM: 0.22, HILLSIDE: 0.05 }, [16.5, 37], [18, 41], [0, 1], shrine),
  A('ru_mill', '水车小屋', { FARM: 0.4, HILLSIDE: 0.08 }, [16.5, 37], [18, 41], [0, 1], mill),
  A('ru_tea', '茶农家', { FARM: 0.55, HILLSIDE: 0.15 }, [16.5, 37], [18, 41], [0, 1], tea),
  A('ru_cottage', '周末小屋', { FARM: 0.3, HILLSIDE: 0.3, SUBURB: 0.15 }, [9.5, 36], [14, 40], [0.1, 1], cottage),
  A('ru_small', '小农户与菜园', { FARM: 0.35, SUBURB: 0.3, HILLSIDE: 0.3 }, [9.5, 26], [14, 30], [0, 0.8], small),
  A('ru_field', '田地与小屋', { FARM: 0.6 }, [16.5, 37], [17.5, 41], [0, 1], field),
  A('ru_tunnels', '塑料大棚', { FARM: 0.3, SUBURB: 0.3 }, [16.5, 61], [19.5, 61], [0, 1], tunnels, {
    use: 'greenhouse',
  }),
  A('ru_glasshouse', '玻璃温室苗圃', { FARM: 0.3, SUBURB: 0.3 }, [16.5, 61], [19.5, 61], [0, 1], glasshouse, {
    use: 'greenhouse',
  }),
];
archetypes.forEach(fitHouse); // far boxes and the colours of the simpler levels follow the mesh
