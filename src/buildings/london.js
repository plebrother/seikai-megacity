// 白庭, the London quarter (style 'london'): stucco, stock brick and red brick terraces, shop rows, mews, villas, mansion blocks, pubs, church, school, garden squares.
//
// ROWS. The parcel stage gives all houses of a terrace the same upper 20 bits of the seed. group(b) makes a random stream from them: storeys, eaves, building line, cornice, roof, brick and the
// side of the door come from there and are the same along the row (so the storeys of a row are the group's, not b.floors); door colour, plants, dormers, chimney pots, rear wing and garden come from the rng of the house. Houses fill their lot from side to
// side: party walls end exactly at the lot border and carry nothing. The widths of the terrace archetypes hardly overlap, because one street side has one lot width: so a row is of one kind.
//
// GROUND. The slab of the lot is y = 0. Y0 = raised ground floor above a half basement; steps lead up to it from the street line. On lots above the street (b.front < 0) lotBase() makes the
// stairs and Y0 is low; shops and pubs open at street level (sunken strip in front, shop front taller).
import { fitHouse } from './farhouse.js';
import { hush, loud } from './hush.js';
import { M, FAR } from '../../core/matids.js';
import { BFLAG, LAYER } from '../../core/constants.js';
import { Rng, hashN } from '../../core/rng.js';
import { mixHex, gardenTree, shrub, lump } from '../../core/plantkit.js';
import {
  onSide,
  onWall,
  at,
  beam,
  disc,
  sweep,
  strip,
  lotBase,
  fence,
  windowGeo,
  door,
  awning,
  sash,
  storePane,
  pane,
  railing,
  balcony,
  bayWindow,
  dormer,
  parapet,
  hipRoof,
  mansard,
  pipeRun,
  vent,
  lampWall,
  lantern,
  flowerBox,
  planterPot,
  plantBed,
  yardTree,
  gardenShed,
  prop,
  signSlot,
  fasciaSign,
  standSign,
  cafeTables,
  ivy,
  laundryFrame,
  skylight,
  solarArray,
  antenna,
  dish,
  roofClutter,
  chamferedCorner,
  vary,
  parkedCars,
  goods,
  meterBoxes,
  ventPipes,
} from '../../core/buildkit.js';
export const family = 'london';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t,
  TAU = Math.PI * 2,
  HALF = Math.PI / 2;
const STOCK = [0xe2c48f, 0xd9b883, 0xe6cda0, 0xd3b07c],
  RED = [0xc8705a, 0xcf7d62, 0xbd6a58, 0xd58a68],
  PLUM = [0xb9826c, 0xc49378, 0xa97a6c],
  STUCCO = [0xf6f2e6, 0xf4efe0, 0xf3f1ec, 0xf2ead8],
  STONE = [0xeae4d4, 0xe6e2d8, 0xefe6d2];
const PASTEL = [0xf3c6cd, 0xbcdaec, 0xf6e2a4, 0xc6e2ce, 0xddcdea, 0xf6cbaa, 0xa8cfe2, 0xf4f1ea, 0xeeb2a6, 0xd9e6b4],
  DOORS = [0x2f4a78, 0x9c3a3a, 0x2f6a58, 0x44506e, 0xe0b03c, 0x5e8fb8, 0x8a4a6a, 0x3f7f86, 0xc65a42, 0x55657e];
const SLATE = [0x74839c, 0x7f8ba4, 0x6e7f94, 0x8892a8],
  IRON = 0x3f4a66,
  WHITE = 0xf6f5ef,
  TIMBER = [0x2f5a50, 0x34507c, 0x8c3a3e, 0x44506e, 0x6a4a6e, 0x2f6f86, 0xd9a640, 0x7a8f6a, 0xe6e0d2, 0xb5533c],
  POT = 0xd98b66;
const pal = (r, a, k = 0.02) => vary(r, r.pick(a), k);
/** Random stream of the terrace a house belongs to. */
const group = (b, salt = 0) => new Rng(hashN(b.seed >>> 12, 911, salt));
const geo = (b) => {
  const H = Math.max(0, -(b.front || 0));
  return { X: b.w / 2, Z: b.d / 2, H, up: H > 0.3 };
};

// ================================================================================================ parts
const wallQ = (mb, x0, y0, x1, y1, z) => mb.box(x0, y0, z, x1, y1, z, 'Z');
/** Flat shape in the wall frame: points (x, y) counter-clockwise and star-shaped round the first one, between z0 and z1. back: draw the rear face. */
function plate(mb, P, z0, z1, { back = true, edge = true } = {}) {
  const n = P.length;
  for (let i = 1; i < n - 1; i++) {
    mb.tri([...P[0], z1], [...P[i], z1], [...P[i + 1], z1]);
    if (back) mb.tri([...P[0], z0], [...P[i + 1], z0], [...P[i], z0]);
  }
  if (edge)
    for (let i = 1; i < n - 1; i++) {
      const a = P[i],
        b = P[i + 1];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.01) mb.quad([...a, z1], [...a, z0], [...b, z0], [...b, z1]);
    }
}
/** Roof with a constant section from x0 to x1. prof: points (z, y) from the back to the front, convex. ends: colour and material of the end walls. */
function roofExt(mb, x0, x1, prof, hex, mat, ends) {
  mb.use(hex, mat);
  for (let i = 1; i < prof.length; i++) {
    const [za, ya] = prof[i - 1],
      [zb, yb] = prof[i];
    mb.quad([x0, yb, zb], [x1, yb, zb], [x1, ya, za], [x0, ya, za]);
  }
  if (ends) {
    mb.use(...ends);
    for (let i = 1; i < prof.length - 1; i++) {
      const a = prof[0],
        b = prof[i],
        c = prof[i + 1];
      mb.tri([x0, a[1], a[0]], [x0, c[1], c[0]], [x0, b[1], b[0]]);
      mb.tri([x1, a[1], a[0]], [x1, b[1], b[0]], [x1, c[1], c[0]]);
    }
  }
}
/** Party wall standing above a roof of that section: along the side x (dir -1 left, 1 right), t thick, h above the slates. */
function upstand(mb, x, dir, prof, t, h, hex, mat) {
  const xi = x - dir * t,
    a = Math.min(x, xi),
    b = Math.max(x, xi);
  for (let i = 1; i < prof.length; i++) {
    const [za, ya] = prof[i - 1],
      [zb, yb] = prof[i];
    mb.use(0xe3dfd4, M.CONCRETE).quad([a, yb + h, zb], [b, yb + h, zb], [b, ya + h, za], [a, ya + h, za]);
    mb.use(hex, mat);
    const L = (X, r) => {
      const q = [
        [X, ya, za],
        [X, yb, zb],
        [X, yb + h, zb],
        [X, ya + h, za],
      ];
      if (r) q.reverse();
      mb.quad(...q);
    };
    L(a, false);
    L(b, true);
  }
  const e = prof[0],
    f = prof[prof.length - 1];
  mb.use(hex, mat).box(a, e[1], e[0], b, e[1] + h, e[0], 'z');
  mb.box(a, f[1], f[0], b, f[1] + h, f[0], 'Z');
}
/** Chimney stack along z with a row of pots. */
function stack(mb, x0, x1, z0, z1, y0, y1, hex, pots, lod) {
  mb.use(hex, M.BRICK).box(x0, y0, z0, x1, y1, z1, lod ? 'xXYzZ' : 'xXzZ');
  if (lod) return;
  mb.use(mixHex(hex, 0xfff4e0, 0.45), M.CONCRETE).box(
    x0 - 0.0,
    y1,
    z0 - 0.07,
    x1 + 0.0,
    y1 + 0.13,
    z1 + 0.07,
    'xXyYzZ',
  );
  mb.box(x0 - 0.0, y1 - 0.42, z0 - 0.05, x1, y1 - 0.32, z0, 'yYz').box(
    x0,
    y1 - 0.42,
    z1,
    x1,
    y1 - 0.32,
    z1 + 0.05,
    'yYZ',
  );
  mb.use(POT, M.PLAIN);
  for (let i = 0; i < pots; i++)
    mb.cyl((x0 + x1) / 2, y1 + 0.13, lerp(z0, z1, (i + 0.5) / pots), 0.12, i % 3 === 1 ? 0.55 : 0.4, 6, { r1: 0.09 });
}
/** Moulding along a wall from x0 to x1: top at y + h, d in front. */
const course = (mb, x0, x1, y, z, h, d, hex, mat = M.PLASTER, f = 'xXyYZ') =>
  mb.use(hex, mat).box(x0, y, z, x1, y + h, z + d, f);
/** Main cornice with brackets below, top at y. */
function cornice(mb, x0, x1, y, z, hex, lod, { d = 0.42, h = 0.4, mod = 0.55 } = {}) {
  if (lod) {
    course(mb, x0, x1, y - h * 0.7, z, h * 0.7, d * 0.8, hex);
    return;
  }
  mb.use(hex, M.PLASTER);
  sweep(
    mb,
    [
      [x0, z],
      [x1, z],
    ],
    [
      [0, 0],
      [d, 0],
      [d, -h * 0.25],
      [d * 0.72, -h * 0.4],
      [d * 0.72, -h * 0.55],
      [0.07, -h],
      [0, -h],
    ],
    { y },
  );
  if (mod) {
    const n = Math.max(2, Math.round((x1 - x0) / mod));
    for (let i = 0; i < n; i++) {
      const x = lerp(x0, x1, (i + 0.5) / n);
      mb.box(x - 0.06, y - h * 0.55 - 0.16, z, x + 0.06, y - h * 0.55, z + d * 0.6, 'xXyZ');
    }
  }
}
/** Flight of solid steps against a wall, climbing towards -z: landing `land` deep at y1, down to y0. Returns the depth. */
function doorSteps(mb, x0, x1, z, y0, y1, land, lod, hex = 0xe3dfd4) {
  const n = Math.max(1, Math.ceil((y1 - y0) / 0.18)),
    r = (y1 - y0) / n,
    t = 0.28,
    D = land + (n - 1) * t;
  mb.use(hex, M.CONCRETE);
  if (lod) {
    mb.box(x0, y0, z, x1, y1, z + land + (n - 1) * t * 0.5, 'xXYZ');
    return D;
  }
  for (let i = 0; i < n; i++) mb.box(x0, y0 + i * r, z, x1, y0 + (i + 1) * r, z + land + (n - 1 - i) * t, 'xXYZ');
  return D;
}
/** Ground plan of steps without drawing. */
const stepRun = (h, land) => land + (Math.max(1, Math.ceil(h / 0.18)) - 1) * 0.28;
/** Iron handrail beside a flight made by doorSteps. */
function stepRail(mb, x, z, y0, y1, land, D, lod) {
  if (lod) return;
  const zl = z + land;
  mb.use(IRON, M.PLAIN);
  beam(mb, [x, y1 + 0.95, z + 0.02], [x, y1 + 0.95, zl], 0.05, 0.05);
  beam(mb, [x, y1 + 0.93, zl], [x, y0 + 1.08, z + D - 0.05], 0.05, 0.05);
  const n = 4,
    m = Math.max(1, Math.round((D - land) / 0.35));
  for (let i = 0; i < n; i++) {
    const a = lerp(z + 0.1, zl, i / n);
    mb.cbox(x, y1, a, 0.025, 0.93, 0.025, 'xXzZ');
  }
  for (let i = 0; i <= m; i++) {
    const k = i / m,
      a = lerp(zl, z + D - 0.08, k);
    mb.cbox(x, lerp(y1, y0, k) - (i ? 0.02 : 0), a, 0.028, 0.95 + (i ? 0.1 : 0) - k * 0.02, 0.028, 'xXzZ');
  }
}
/** Half round fanlight over a door, glows at night: centre x, springing line y. */
function fanlight(mb, x, y, z, r, lod, trim = WHITE) {
  if (lod > 1) return;
  const n = lod ? 4 : 10,
    P = (R, i) => [x + Math.cos((i / n) * Math.PI) * R, y + Math.sin((i / n) * Math.PI) * R];
  mb.use(0xf6e9c4, M.EMISSIVE, 34);
  for (let i = 0; i < n; i++) mb.tri([x, y, z + 0.035], [...P(r, i), z + 0.035], [...P(r, i + 1), z + 0.035]);
  if (lod) return;
  mb.use(trim, M.PLAIN);
  for (let i = 0; i < n; i++) {
    const a = P(r, i),
      b = P(r, i + 1),
      c = P(r + 0.13, i),
      d = P(r + 0.13, i + 1);
    mb.quad([...c, z + 0.09], [...d, z + 0.09], [...b, z + 0.09], [...a, z + 0.09]);
    mb.quad([...d, z + 0.09], [...c, z + 0.09], [...c, z], [...d, z]);
    mb.quad([...a, z + 0.09], [...b, z + 0.09], [...b, z + 0.035], [...a, z + 0.035]);
  }
  for (const k of [0.25, 0.5, 0.75]) {
    const a = k * Math.PI;
    beam(
      mb,
      [x + Math.cos(a) * 0.12, y + Math.sin(a) * 0.12, z + 0.055],
      [x + Math.cos(a) * r, y + Math.sin(a) * r, z + 0.055],
      0.028,
      0.028,
      false,
    );
  }
  mb.box(x - r - 0.13, y - 0.06, z, x + r + 0.13, y, z + 0.11, 'xXyYZ');
}
/** Panelled front door with letter plate, knocker, number. */
function frontDoor(mb, x, y, z, hex, lod, { w = 0.95, h = 2.1, num, frame = WHITE } = {}) {
  door(mb, x, y, z, w, h, { kind: 'panel', hex, frame, wood: false }, lod);
  if (lod) return;
  mb.use(0xe6c67a, M.PLAIN).box(x - 0.13, y + 0.98, z + 0.035, x + 0.05, y + 1.04, z + 0.075, 'xXyYZ');
  if (num !== undefined) mb.box(x - 0.09, y + h * 0.955, z + 0.035, x + 0.09, y + h * 0.955 + 0.06, z + 0.06, 'xXyYZ');
}
/** Round column with base and capital between y0 and y1. */
function column(mb, x, z, y0, y1, r, hex, lod) {
  mb.use(hex, M.PLASTER);
  if (lod) {
    mb.cbox(x, y0, z, r * 2, y1 - y0, r * 2, 'xXzZ');
    return;
  }
  mb.cbox(x, y0, z, r * 2.6, 0.14, r * 2.6, 'xXYzZ');
  mb.cyl(x, y0 + 0.14, z, r, y1 - y0 - 0.3, 10, { r1: r * 0.86, cap: false });
  mb.cbox(x, y1 - 0.16, z, r * 2.5, 0.16, r * 2.5, 'xXyzZ');
}
/** Sash window of this family. s: { hex, trim, hood, nx, ny, lintel, key }. (x, y) = middle of the sill. */
function win(mb, x, y, z, w, h, s, lod) {
  if (lod > 1) return;
  windowGeo(
    mb,
    x,
    y,
    z,
    w,
    h,
    {
      kind: 'sash',
      hex: s.hex ?? WHITE,
      nx: s.nx ?? 2,
      ny: s.ny ?? 2,
      trim: s.trim,
      hood: s.hood,
      sillHex: s.sill ?? 0xeae6da,
      hoodHex: s.hoodHex,
      flowers: s.flowers,
      glass: s.glass,
    },
    lod,
  );
  if (lod) return;
  if (s.lintel !== undefined && s.trim === undefined) {
    mb.use(s.lintel, s.key ? M.PLASTER : M.PLAIN);
    const a = x - w / 2,
      b = x + w / 2,
      Y = y + h + 0.012,
      e = 0.1,
      H = 0.24;
    mb.quad([a, Y, z + 0.028], [b, Y, z + 0.028], [b + e, Y + H, z + 0.028], [a - e, Y + H, z + 0.028]);
    if (s.key) mb.use(WHITE, M.PLASTER).box(x - 0.09, Y - 0.0, z, x + 0.09, Y + H + 0.07, z + 0.075, 'xXyYZ');
  }
}
/** Plain window for backs, courts and flanks, 20 triangles. */
function winB(mb, x, y, z, w, h, s, lod) {
  if (lod > 1) return;
  const a = x - w / 2,
    b = x + w / 2;
  if (lod) {
    pane(mb, a, y, b, y + h, z + 0.1);
    return;
  }
  mb.use(s.hex ?? WHITE, M.PLAIN).box(a, y, z, b, y + h, z + 0.035, 'xXYZ');
  pane(mb, a + 0.07, y + 0.05, b - 0.07, y + h - 0.07, z + 0.058);
  mb.use(s.hex ?? WHITE, M.PLAIN).box(
    a + 0.07,
    y + h * 0.5 - 0.025,
    z + 0.08,
    b - 0.07,
    y + h * 0.5 + 0.025,
    z + 0.08,
    'Z',
  );
  mb.use(s.sill ?? 0xeae6da, M.CONCRETE).box(a - 0.07, y - 0.08, z, b + 0.07, y, z + 0.11, 'xXyYZ');
  if (s.lintel !== undefined) {
    mb.use(s.lintel, M.PLAIN);
    wallQ(mb, a - 0.06, y + h + 0.015, b + 0.06, y + h + 0.2, z + 0.025);
  }
}
/** Small iron balcony of a window (x, sill line y). */
function balconette(mb, x, y, z, w, lod, d = 0.36) {
  if (lod) return;
  mb.use(0xe6e2d6, M.CONCRETE).box(x - w / 2, y - 0.12, z, x + w / 2, y, z + d, 'xXyYZ');
  railing(
    mb,
    [
      [x - w / 2 + 0.05, z],
      [x - w / 2 + 0.05, z + d - 0.05],
      [x + w / 2 - 0.05, z + d - 0.05],
      [x + w / 2 - 0.05, z],
    ],
    y,
    { kind: 'bars', h: 0.85, hex: IRON, step: 0.2 },
    lod,
  );
}
/** Iron railing with spear heads on a low stone kerb. */
function areaRail(mb, pts, y, lod, { h = 1.15, kerb = true, step = 0.17 } = {}) {
  if (lod || Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.35) return;
  if (kerb) strip(mb.use(0xe0dccf, M.CONCRETE), pts, 0.18, y, y + 0.16);
  railing(mb, pts, y + (kerb ? 0.16 : 0), { kind: 'bars', h: h - (kerb ? 0.16 : 0), hex: IRON, step }, lod);
}
/** Grooved stucco: raised courses between openings. segs = [[x0, x1], ...]. */
function rustic(mb, segs, y0, y1, z, hex, lod) {
  if (lod) return;
  mb.use(hex, M.PLASTER);
  const n = Math.max(2, Math.round((y1 - y0) / 0.42)),
    h = (y1 - y0) / n;
  for (const [a, b] of segs)
    if (b - a > 0.12)
      for (let i = 0; i < n; i++) mb.box(a, y0 + i * h + 0.02, z, b, y0 + (i + 1) * h - 0.02, z + 0.035, 'xXyYZ');
}
/** Parts of [a, b] left between openings [[x, half width], ...]. */
function between(a, b, open) {
  const L = open.map(([x, r]) => [x - r, x + r]).sort((p, q) => p[0] - q[0]),
    R = [];
  let x = a;
  for (const [p, q] of L) {
    if (p > x) R.push([x, Math.min(p, b)]);
    x = Math.max(x, q);
  }
  if (x < b) R.push([x, b]);
  return R;
}
/** Clipped ball or cone in a pot. */
function topiary(mb, x, y, z, lod, cone = false, s = 1) {
  if (lod) return;
  mb.use(0xe6dfd2, M.PLASTER).cyl(x, y, z, 0.17 * s, 0.38 * s, 8, { r1: 0.22 * s });
  mb.use(0x5ba35a, M.LEAVES);
  if (cone) mb.cyl(x, y + 0.38 * s, z, 0.27 * s, 1.15 * s, 8, { r1: 0.03, cap: false });
  else {
    mb.cyl(x, y + 0.38 * s, z, 0.03, 0.45 * s, 5, { cap: false });
    mb.sphere(x, y + 1.05 * s, z, 0.3 * s, 8, 6);
  }
}
/** Hanging basket on a bracket. */
function basket(mb, x, y, z, hex, lod, reach = 0.42) {
  if (lod) return;
  mb.use(IRON, M.PLAIN).box(x - 0.015, y, z, x + 0.015, y + 0.03, z + reach + 0.05, 'xXyYZ');
  mb.box(x - 0.01, y - 0.27, z + reach - 0.01, x + 0.01, y, z + reach + 0.01, 'xXzZ');
  mb.use(0x6b5a4a, M.PLAIN).cyl(x, y - 0.62, z + reach, 0.1, 0.2, 7, { r1: 0.19, cap: false, capBottom: true });
  mb.use(0x6fb45c, M.LEAVES).sphere(x, y - 0.44, z + reach, 0.26, 7, 3, { sy: 0.75 });
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + x * 3;
    mb.use(i % 2 ? hex : mixHex(hex, WHITE, 0.5), M.LEAVES).sphere(
      x + Math.cos(a) * 0.185,
      y - 0.35,
      z + reach + Math.sin(a) * 0.165,
      0.115,
      5,
      3,
    );
  }
}
/** Name plate hanging out over the pavement on an iron arm: wall frame, plate middle at y. */
function hangSign(mb, x, y, z, slot, lod, w = 0.6, hex = 0x44506e) {
  if (lod > 1) return;
  if (!lod) {
    mb.use(IRON, M.PLAIN).box(x - 0.02, y + w / 2 + 0.07, z, x + 0.02, y + w / 2 + 0.11, z + w + 0.14, 'xXyYzZ');
    mb.box(x - 0.012, y + w / 2 - 0.0, z + 0.2, x + 0.012, y + w / 2 + 0.07, z + 0.23, 'xXzZ');
    mb.box(x - 0.012, y + w / 2 - 0.0, z + w - 0.05, x + 0.012, y + w / 2 + 0.07, z + w - 0.02, 'xXzZ');
  }
  mb.bladeSign('s', slot, x, y, z + w / 2 + 0.08, w, w, 0.06, hex);
}
const wheelie = (mb, x, y, z, hex, lod) => {
  if (lod) return;
  mb.use(hex, M.PLAIN).cbox(x, y + 0.06, z, 0.5, 0.9, 0.56, 'xXyzZ');
  mb.use(mixHex(hex, 0x3a4660, 0.25), M.PLAIN).cbox(x, y + 0.96, z, 0.56, 0.07, 0.64, 'xXyYzZ');
  mb.cbox(x, y, z - 0.2, 0.44, 0.06, 0.12, 'xXzZ');
};
/** Bench of timber slats, seat towards +z of its yaw. */
function bench(mb, x, y, z, yaw, lod, hex = 0xb98a5e) {
  if (lod) return;
  at(mb, x, y, z, yaw, () => {
    mb.use(IRON, M.PLAIN);
    for (const s of [-0.65, 0.65]) {
      mb.cbox(s, 0, 0, 0.06, 0.4, 0.42, 'xXzZ');
      mb.cbox(s, 0.44, -0.2, 0.06, 0.42, 0.05, 'xXYzZ');
    }
    mb.use(hex, M.WOOD).box(-0.8, 0.4, -0.22, 0.8, 0.44, 0.24, 'xXyYzZ');
    mb.box(-0.8, 0.55, -0.17, 0.8, 0.82, -0.135, 'xXyYzZ');
  });
}

// ================================================================================================ terraces: plan
/**
 * Plan of a terraced house. K: { yd [min, max] depth in front, raise, n [[storeys, weight]...], fh: storey heights, D [min, max], nb(w), par (parapet height, 0 = eaves), roof: kinds, wall(g, r), shop }.
 * First two draws of the house are free for its own colour, so that far() agrees.
 */
function rowPlan(b, r, K) {
  const g = group(b, K.salt),
    { X, Z, H, up } = geo(b),
    P = { X, Z, H, up, g, K };
  P.style = g.pick(K.styles || ['']);
  const u = new Rng(r.uint());
  P.u = u;
  P.wall = K.wall(g, u, P);
  P.slate = pal(g, SLATE);
  P.trim = pal(g, [0xf4f0e4, 0xefe9da, 0xf6f3ea], 0.01);
  P.brickB = K.back ? K.back(g, P) : P.wall;
  P.n = g.weighted(
    K.n.map((q) => q[0]),
    K.n.map((q) => q[1]),
  );
  P.low = !!K.low && up;
  /* the ground floor lies at street level, the house stands against the slope */ P.Y0 =
    K.shop || P.low ? 0 : up ? 0.34 : g.pick(K.raise);
  P.land = K.land ?? 0.85;
  P.yd = Math.max(g.f(...K.yd), K.shop ? 0.3 : stepRun(P.Y0, P.land) + 0.25);
  if (up && !K.shop && !P.low)
    P.yd = Math.max(
      P.yd,
      2.7,
      H > 1.2 ? Math.ceil(((Math.ceil(H / 0.175) - 1) * 0.2 + stepRun(P.Y0, P.land) + 0.1) / 0.6) * 0.6 : 0,
    );
  if (P.low) P.yd = Math.min(P.yd, 0.75);
  /* further in the slope would lie on the forecourt */ P.yd = Math.min(
    P.yd,
    b.d * (H > 1.2 && !K.shop && !P.low ? 0.3 : 0.24),
  ); /* room for the steps down to a street far below, in strides that a terrace shares */
  P.zF = Z - P.yd;
  const gm = b.d < 15 ? 0.9 : b.d * 0.22,
    Dg = g.f(...K.D);
  P.zB = P.zF - clamp(b.d - P.yd - gm, Math.min(5.5, b.d - P.yd - 0.45), Dg);
  P.D = P.zF - P.zB;
  P.gd = P.zB + Z;
  const fk = g.f(0.97, 1.05);
  P.ys = [P.Y0];
  for (let i = 0; i < P.n; i++)
    P.ys.push(P.ys[i] + (K.fh[Math.min(i, K.fh.length - 1)] - (i && i === P.n - 1 ? 0.25 : 0)) * fk);
  P.top = P.ys[P.n];
  P.par = K.par;
  P.nb = K.nb(b.w);
  P.bw = b.w / P.nb;
  P.door = g.chance(0.5) ? 0 : P.nb - 1;
  P.sh = P.ys[1] - 0.12;
  P.xs = Array.from({ length: P.nb }, (_, i) => -X + (i + 0.5) * P.bw);
  P.dx = P.xs[P.door];
  P.ds = P.door ? 1 : -1;
  P.roof = g.pick(K.roof);
  if (P.D < 6.6 && P.roof === 'butterfly') P.roof = 'mansard';
  const f = P.par ? P.zF - 0.25 : P.zF,
    t = P.top,
    zm = (P.zB + f) / 2;
  if (P.roof === 'mansard') {
    const h = g.f(2.35, 2.7),
      i = 0.75;
    P.rh = h;
    P.prof = [
      [P.zB, t],
      [P.zB + i, t + h],
      [zm, t + h + 0.45],
      [f - i, t + h],
      [f, t],
    ];
    P.k = h / i;
  } else if (P.roof === 'saddle') {
    P.k = g.f(0.72, 0.9);
    P.rh = (P.k * (f - P.zB)) / 2;
    P.prof = [
      [P.zB, t],
      [zm, t + P.rh],
      [f, t],
    ];
  } else {
    P.rh = 1;
    P.prof = [
      [P.zB, t + 1],
      [f, t + 1],
    ];
  }
  P.ridge = P.roof === 'butterfly' ? t + 1 : t + P.rh + (P.roof === 'mansard' ? 0.45 : 0);
  P.zR = zm;
  P.fTop = t + P.par;
  P.chS = g.chance(0.45) ? 0 : g.chance(0.5) ? 1 : -1;
  P.pots = g.i(4, 7);
  P.end = [!!(b.flags & BFLAG.SIDE_L), !!(b.flags & BFLAG.SIDE_R)];
  // the life of this house
  P.doorHex = u.pick(DOORS);
  P.fl = u.pick([0xf2a9c0, 0xe5522f, 0xf6d35c, 0xc9a4e6, 0xf4f1ea]);
  const wd = clamp(u.f(2.4, 4.6), 0, P.gd - 1.4);
  P.ws = -P.ds;
  P.wing =
    wd > 1.6 && b.w > 4.4
      ? { d: wd, w: b.w * u.f(0.42, 0.52), n: clamp(P.n - u.i(1, 2), 1, 3), flat: u.chance(0.6) }
      : null;
  P.dorm = u.chance(P.roof === 'mansard' ? 1 : 0.55);
  P.life = u.uint();
  return P;
}
/** far() record of a terraced house. */
function rowFar(P, b) {
  const h = P.ridge,
    B = [[0, (P.zF + P.zB) / 2, b.w, P.D, 0, P.fTop > P.top ? P.fTop : P.top]];
  if (P.roof !== 'butterfly') B.push([0, P.zR, b.w, P.D * 0.55, P.top, lerp(P.top, h, P.roof === 'mansard' ? 1 : 0.7)]);
  if (P.wing) B.push([(P.ws * (b.w - P.wing.w)) / 2, P.zB - P.wing.d / 2, P.wing.w, P.wing.d, 0, P.ys[P.wing.n]]);
  return {
    color: P.wall,
    roof: P.roof === 'butterfly' ? mixHex(P.slate, 0xffffff, 0.3) : P.slate,
    fac: FAR.PUNCHED,
    boxes: B,
  };
}

// ================================================================================================ terraces: shell, roof, back, garden
const wallMat = (P, h = P.wall) => (P.painted ? M.PLASTER : M.BRICK);
/** The chimney stacks on the party walls of a row house, on all levels. */
function chimneys(mb, P, bh, lod) {
  const { X, top } = P;
  for (const s of [-1, 1])
    if (!P.chS || P.chS === s) {
      const L = clamp(P.D * 0.2, 1.1, 2.1),
        xa = s * (X - 0.02),
        xb = s * (X - 0.5),
        z = P.roof === 'mansard' ? P.zR - 1.2 : P.zR;
      stack(
        mb,
        Math.min(xa, xb),
        Math.max(xa, xb),
        z - L / 2,
        z + L / 2,
        P.roof === 'butterfly' ? top + 0.05 : lerp(top, P.ridge, 0.35),
        P.ridge + 1.15,
        bh,
        P.pots,
        lod,
      );
    }
}
/** Everything except the street front. front(mb, P, lod, r) draws that one. */
function rowBuild(b, mb, lod, P, front) {
  const { X, Z, zF, zB, top, fTop, ys, n, g } = P,
    y0 = lod > 1 ? -b.drop : 0,
    r = new Rng(P.life),
    mat = wallMat(P),
    bh = P.brickB,
    bm = P.K.backMat ?? M.BRICK,
    w = P.wing,
    fr = P.par ? zF - 0.25 : zF;
  if (lod > 1) {
    mb.facade(-X, zF, X, zF, y0, fTop, M.WIN_PUNCHED, P.bw, (fTop - P.Y0) / (n + (P.par ? 0.25 : 0)), P.wall);
    mb.facade(X, zB, -X, zB, y0, top, M.WIN_PUNCHED, 3, 3, bh);
    mb.use(bh, bm).box(-X, y0, zB, X, top, zF, 'xX');
    roofs(mb, P, lod, bh, bm);
    if (P.par) mb.use(P.trim, M.PLASTER).box(-X, top, fr, X, fTop, zF, 'xXzY');
    if (w) {
      const q = wingBox(P);
      mb.use(bh, bm).box(q.x0, y0, q.z0, q.x1, q.y1, q.z1, 'xXYz');
    }
    chimneys(mb, P, bh, lod);
    P.lot = { gates: [] };
    front(hush(mb, lod), P, lod, new Rng(P.life + 5), b);
    return;
  }
  // ---- ground
  const foot = [{ x0: -X, x1: X, z0: zB, z1: zF }],
    W = w && wingBox(P);
  if (W) foot.push(W);
  const areas = P.K.shop
    ? [{ x0: -X, x1: X, z0: zF, z1: Z, kind: P.setts ? 'setts' : 'stone' }]
    : [
        { x0: -X, x1: X, z0: zF, z1: Z, ...(P.yardKind ? { kind: P.yardKind } : { hex: 0xc9ccce, mat: M.STONE }) },
        { x0: P.dx - 0.72, x1: P.dx + 0.72, z0: zF, z1: Z, kind: P.pathKind || 'stone' },
      ];
  const patio = Math.min(2.6, P.gd * 0.45),
    gk = r.weighted(['lawn', 'patio', 'gravel'], [5, 2, 1]),
    zg = zB - patio - (W ? W.z1 - W.z0 : 0);
  if (gk !== 'patio' && zg + Z > 1.6)
    areas.push({
      x0: -X + 0.3,
      x1: X - 0.3,
      z0: -Z + 0.3,
      z1: Math.max(-Z + 1.5, zg),
      kind: gk === 'lawn' ? 'grass' : 'gravel',
    });
  const lot = lotBase(b, mb, lod, {
    rim: false,
    kind: P.gd > 2 ? r.pick(['stone', 'brick', 'paving']) : 'concrete',
    yards: areas,
    footprint: foot,
    front:
      P.K.shop || P.low
        ? { kind: 'sunk', x0: -X, x1: X, depth: P.yd + 0.3 }
        : {
            kind: 'auto',
            x0: P.dx - 0.7,
            x1: P.dx + 0.7,
            maxDepth: Math.max(1.35, P.yd - stepRun(P.Y0, P.land) - 0.08),
          },
  });
  P.lot = lot;
  P.stH = P.up && (P.K.shop || P.low) ? -P.H : 0;
  P.sh = ys[1] - 0.12;
  // ---- walls
  mb.use(P.wall, mat);
  if (!P.K.shop) wallQ(mb, -X, P.stH, X, fTop, zF);
  else wallQ(mb, -X, P.sh, X, fTop, zF);
  mb.use(bh, bm).box(-X, 0, zB, X, top, zF, 'xX');
  wallQ2(mb, -X, X, 0, top, zB);
  if (P.par) {
    mb.box(-X, top, fr, X, fTop, zF, 'xXz');
    mb.use(P.cop ?? P.trim, M.CONCRETE);
    if (lod) mb.box(-X, fTop, fr, X, fTop, zF, 'Y');
    else mb.box(-X, fTop, fr, X, fTop + 0.09, zF + 0.05, 'xXyYzZ');
  }
  roofs(mb, P, lod, bh, bm);
  front(mb, P, lod, new Rng(P.life + 5), b);
  // ---- chimneys on the party walls
  chimneys(mb, P, bh, lod);
  // ---- back
  const s = P.ws,
    wx = P.dx,
    free = W ? [s > 0 ? -X : W.x1, s > 0 ? W.x0 : X] : [-X, X],
    fx = (free[0] + free[1]) / 2,
    st = { hex: WHITE, lintel: P.painted ? undefined : mixHex(bh, 0xb5614c, 0.35) };
  onSide(mb, { x0: -X, x1: X, z0: zB, z1: zF }, 'b', () => {
    const U = (x) => X - x; // the back wall is walked from right to left
    for (let i = 0; i < n; i++) {
      const y = ys[i],
        hh = Math.min(1.5, ys[i + 1] - y - 1.25);
      if (!i) {
        const ww = Math.min(free[1] - free[0] - 1.5, 1.9);
        if (P.gd > 1.5 && ww > 0.75) {
          door(
            mb,
            U(fx - s * 0.32),
            0.04,
            0,
            ww,
            P.Y0 + 2.1,
            { kind: 'glass', hex: r.pick([0x55657e, 0xf4f4f0]) },
            lod,
          );
        }
      } else winB(mb, U(fx), y + 0.85, 0, 1.05, hh, st, lod);
      if (W && i >= w.n && ys[i] + 0.9 > W.y1 + 0.75)
        winB(mb, U((W.x0 + W.x1) / 2), y + 0.95, 0, 0.95, hh - 0.1, st, lod);
    }
    pipeRun(
      mb,
      U(clamp(fx + s * (free[1] - free[0]) * 0.5 - s * 0.55, 0.3 - X, X - 0.3)),
      0.1,
      top - 0.15,
      0,
      { n: 2, gap: 0.2, hex: IRON, shoe: true },
      lod,
    );
    if (!lod && P.roof !== 'butterfly') mb.use(IRON, M.PLAIN).box(0, top - 0.13, 0, 2 * X, top - 0.02, 0.13, 'xXyYZ');
  });
  if (W) {
    mb.use(bh, bm).box(W.x0, 0, W.z0, W.x1, W.y1, W.z1, 'xXz');
    const lean = !w.flat;
    if (lean) {
      const h = 1,
        a = s > 0 ? W.x1 : W.x0,
        yl = W.y1 + (s > 0 ? 0 : h),
        yr = W.y1 + (s > 0 ? h : 0);
      mb.use(P.slate, M.ROOF_SHINGLE).quad([W.x0, yl, W.z1], [W.x1, yr, W.z1], [W.x1, yr, W.z0], [W.x0, yl, W.z0]);
      mb.use(bh, bm).tri([W.x1, W.y1, W.z0], [W.x0, W.y1, W.z0], [a, W.y1 + h, W.z0]);
      mb.box(a, W.y1, W.z0, a, W.y1 + h, W.z1, s > 0 ? 'X' : 'x');
    } else {
      mb.use(0xb5c0c8, M.ROOF_FLAT).box(W.x0, W.y1, W.z0, W.x1, W.y1, W.z1, 'Y');
      if (!lod) {
        strip(
          mb.use(0xe6e2d6, M.CONCRETE),
          [
            [W.x0 + 0.12, W.z1],
            [W.x0 + 0.12, W.z0 + 0.12],
            [W.x1 - 0.12, W.z0 + 0.12],
            [W.x1 - 0.12, W.z1],
          ],
          0.24,
          W.y1,
          W.y1 + 0.22,
        );
        if (w.d > 2.6)
          skylight(
            mb,
            (W.x0 + W.x1) / 2,
            (W.z0 + W.z1) / 2,
            W.y1,
            { w: Math.min(1.1, w.w * 0.5), d: 1.2, h: 0.35, kind: 'ridge' },
            lod,
          );
      }
    }
    onSide(mb, W, s > 0 ? 'l' : 'r', (L) => {
      for (let i = 0; i < w.n; i++)
        if (free[1] - free[0] > 1.4) winB(mb, L * 0.5, ys[i] + 0.95, 0, Math.min(0.9, L * 0.4), 1.2, st, lod);
    });
    onSide(mb, W, 'b', (L) => {
      for (let i = 0; i < w.n; i++) winB(mb, L / 2, ys[i] + 0.9, 0, Math.min(1.2, L * 0.5), 1.35, st, lod);
    });
  }
  // ---- ends of the row: windows on the side street
  P.end.forEach((on, k) => {
    if (on)
      onSide(mb, { x0: -X, x1: X, z0: zB, z1: zF }, k ? 'r' : 'l', (L) => {
        for (let i = P.K.shop ? 1 : 0; i < n; i++)
          for (const q of [0.3, 0.72])
            winB(
              mb,
              L * q,
              ys[i] + 0.85,
              0,
              1,
              Math.min(1.6, ys[i + 1] - ys[i] - 1.2),
              { lintel: P.painted ? undefined : P.trim, sill: P.trim },
              lod,
            );
      });
  });
  garden(mb, P, b, lod, r, W, patio);
  return P;
}
const wingBox = (P) => {
  const w = P.wing,
    s = P.ws;
  return {
    x0: s > 0 ? P.X - w.w : -P.X,
    x1: s > 0 ? P.X : -P.X + w.w,
    z0: P.zB - w.d,
    z1: P.zB,
    y1: Math.min(P.ys[w.n], P.top - 0.4),
  };
};
const wallQ2 = (mb, x0, x1, y0, y1, z) => mb.box(x0, y0, z, x1, y1, z, 'z');
function roofs(mb, P, lod, bh, bm) {
  const { X, zF, zB, top, prof } = P,
    E = [bh, bm];
  if (P.roof === 'butterfly') {
    const f = zF - 0.25,
      a = top + 1,
      c = top + 0.12;
    mb.use(mixHex(P.slate, 0xffffff, 0.12), M.ROOF_SHINGLE);
    mb.quad([-X, a, f], [0, c, f], [0, c, zB], [-X, a, zB]);
    mb.quad([0, c, f], [X, a, f], [X, a, zB], [0, c, zB]);
    mb.use(...E).box(-X, top, zB, X, a, f, 'xX');
    mb.tri([X, top, zB], [-X, top, zB], [0, c, zB]);
    mb.tri([-X, top, zB], [-X, a, zB], [0, c, zB]);
    mb.tri([X, top, zB], [0, c, zB], [X, a, zB]);
  } else roofExt(mb, -X, X, prof, P.slate, M.ROOF_SHINGLE, E);
  if (lod) {
    if (lod === 1 && P.roof === 'mansard') dormers(mb, P, lod);
    return;
  }
  for (const s of [-1, 1]) upstand(mb, s * X, s, prof, 0.2, 0.28, bh, bm);
  if (P.roof !== 'butterfly' && P.dorm) dormers(mb, P, lod);
}
function dormers(mb, P, lod) {
  const { X, zF, top } = P,
    f = P.par ? zF - 0.25 : zF,
    m = P.roof === 'mansard',
    o = m ? P.par * 0.55 : 1,
    y = top + (m ? Math.max(0.35, P.par - 0.25) : P.rh * 0.28),
    z = f - (y - top) / P.k,
    h = m ? Math.min(1.4, P.rh - (y - top) - 0.2) : Math.min(1.15, P.rh * 0.4),
    n = m ? P.nb : 1;
  void o;
  for (let i = 0; i < n; i++)
    dormer(
      mb,
      m ? P.xs[i] * 0.86 : 0,
      y,
      z,
      m ? Math.min(1.15, P.bw - 0.9) : 1.3,
      h,
      {
        k: P.k,
        kind: m ? 'flat' : 'gable',
        wall: m ? P.slate : P.trim,
        mat: m ? M.ROOF_SHINGLE : M.PLASTER,
        roof: P.slate,
        over: 0.1,
      },
      lod,
    );
}
/** Walled garden behind the house. */
function garden(mb, P, b, lod, r, W, patio) {
  const { X, Z, zB, gd } = P,
    h = 1.7,
    fk = r.pick(['brick', 'brick', 'wood']);
  if (gd < 0.6) return;
  const c = 0.17;
  fence(
    mb,
    [
      [X - c, W && P.ws > 0 ? W.z0 : zB],
      [X - c, -Z + c],
      [-X + c, -Z + c],
      [-X + c, W && P.ws < 0 ? W.z0 : zB],
    ],
    0,
    { kind: fk, h, hex: fk === 'brick' ? P.brickB : r.pick([0xb98a5e, 0xc79a6c, 0x9ab0a0]), piers: false },
    lod,
  );
  if (gd < 2.2) {
    if (!lod && gd > 1.02) wheelie(mb, -P.ws * (X - 1), 0, -Z + Math.min(1, gd - 0.37), 0x5b8a68, lod);
    return;
  }
  const z1 = (W ? W.z0 : zB) - 0.4,
    z0 = -Z + 0.75,
    x = X - 0.8,
    t = r.pick(['round', 'sakura', 'round', 'pine', 'column']),
    sx = r.sign ? r.sign() : r.chance(0.5) ? 1 : -1,
    dd = z1 - z0;
  if (dd > 1.4)
    yardTree(mb, sx * Math.max(0, x - 1), 0, z0 + 0.9, Math.min(4.4, X * 1.35, 1.8 + dd * 0.4), { kind: t }, r, lod);
  if (lod) return;
  if (dd > 3.4 && r.chance(0.5))
    gardenShed(mb, sx > 0 ? -X + 0.4 : X - 2.2, -Z + 0.4, 1.8, 1.4, 0, { wood: r.chance(0.6), h: 1.95 }, lod);
  else shrub(mb, -sx * x * 0.8, 0, z0 + 0.2, 0.45, r, lod);
  const k = r.i(0, 3),
    q = -P.ws * (X * 0.42),
    zp = zB - Math.min(patio * 0.6, 1.4) - 0.35;
  if (W && gd > 3.4) {
    if (k === 0) {
      mb.use(0xf4f4f0, M.PLAIN).cyl(q, 0.68, zp - 0.9, 0.42, 0.05, 10, { capBottom: true });
      mb.cyl(q, 0, zp - 0.9, 0.035, 0.68, 5, { cap: false });
      for (const e of [-0.62, 0.62])
        mb.use(P.fl, M.PLAIN)
          .cbox(q + e, 0.42, zp - 0.9, 0.36, 0.05, 0.36, 'xXyYzZ')
          .cbox(q + e, 0, zp - 0.9, 0.05, 0.42, 0.05, 'xXzZ');
    } else if (k === 1 && P.X > 2.8) bench(mb, q, 0, zp - 0.6, Math.PI, lod);
    else if (k === 2) planterPot(mb, q, 0, zp - 0.5, 0.26, r, lod);
  }
  if (dd > 4.5)
    for (let i = 0; i < 3; i++) shrub(mb, sx * (x + 0.25), 0, lerp(z0 + 2, z1 - 0.7, i / 2), r.f(0.25, 0.4), r, lod);
}
/** Railing along the street in front of the basement area, with the gap of the steps. gap = [x0, x1]. */
function streetRail(mb, P, lod, gaps, D) {
  const z = P.Z - 0.12,
    X = P.X;
  for (const [a, b] of between(-X, X, gaps))
    if (b - a > 0.4)
      areaRail(
        mb,
        [
          [a + 0.02, z],
          [b - 0.02, z],
        ],
        0,
        lod,
      );
  void D;
}
/** Openings of the street line: the door path and the stairs of the lot. */
const streetGaps = (P, half) => [[P.dx, half], ...P.lot.gates.map(([a, b]) => [(a + b) / 2, (b - a) / 2 + 0.06])];

// ================================================================================================ terraces: fronts
const L = [];
export const archetypes = L;
/** Archetypes are drawn per lot, but a terrace must be of one kind: where the widths of two kinds overlap, the group (upper seed bits) decides which of the twins is built, whatever the lot was given. */
const TWINS = {},
  twin = (id, b, own) => {
    if (!TWINS[id]) return own;
    const o = Object.keys(TWINS),
      q = TWINS[o[hashN(b.seed >>> 12, 77) % o.length]];
    return q;
  };
/** Registers a terrace archetype. unit: usual width of a house, for archetypes that put several houses of one row on a wide lot. */
function row(spec, K, front, unit = 0) {
  const parts = (b) => {
    const n = unit ? Math.max(1, Math.round(b.w / unit)) : 1,
      w = b.w / n;
    return Array.from({ length: n }, (_, i) => ({
      x: -b.w / 2 + (i + 0.5) * w,
      b:
        n === 1
          ? b
          : {
              ...b,
              w,
              seed: ((b.seed & 0xfffff000) | (hashN(b.seed, i) & 0xfff)) >>> 0,
              flags: b.flags & ~(i ? BFLAG.SIDE_L : 0) & ~(i < n - 1 ? BFLAG.SIDE_R : 0),
            },
    }));
  };
  const own = { K, front };
  if (spec.twin) TWINS[spec.id] = own;
  L.push({
    style: 'london',
    floorH: 3.1,
    inner: false,
    corner: 'never',
    ...spec,
    build(b, mb, lod, rng) {
      const U = parts(b);
      for (const u of U) {
        mb.push().translate(u.x, 0, 0);
        const T = twin(spec.id, u.b, own);
        rowBuild(u.b, mb, lod, rowPlan(u.b, U.length > 1 ? new Rng(u.b.seed) : rng, T.K), T.front);
        mb.pop();
      }
    },
    far(b, rng) {
      const U = parts(b);
      if (U.length === 1) return rowFar(rowPlan(b, rng, twin(spec.id, b, own).K), b);
      const F = rowFar(rowPlan(U[0].b, new Rng(U[0].b.seed), K), U[0].b);
      return { ...F, boxes: F.boxes.slice(0, 2).map((q) => [0, q[1], b.w, ...q.slice(3)]) };
    },
  });
}
/** Bins, bicycle, pots in the front yard on the side without the door. */
function yardLife(mb, P, r, lod, x0, x1, z) {
  if (x1 - x0 < 0.7) return;
  const k = r.weighted([0, 1, 2, 3], [3, 3, 2, 2]);
  if (k === 0) {
    wheelie(mb, x0 + 0.4, 0, z, 0x5b8a68, lod);
    if (x1 - x0 > 1.5) wheelie(mb, x0 + 1.05, 0, z, r.pick([0x55657e, 0x6f8fb8, 0x8f6a5a]), lod);
  } else if (k === 1) {
    for (let x = x0 + 0.35; x < x1 - 0.3 && x < x0 + 2; x += 0.75) planterPot(mb, x, 0, z, 0.2, r, lod);
  } else if (k === 2 && x1 - x0 > 1.9) prop(mb, 'bicycle_parked', (x0 + x1) / 2, 0, z, HALF, 1, r.i(1, 999));
  else if (!lod) shrub(mb, (x0 + x1) / 2, 0, z, 0.38, r, lod);
}

// 1 ---- white stucco terrace with columned porches, half basement, first floor balcony, mansard
row(
  {
    id: 'london_stucco',
    zh: '白色灰泥联排洋房',
    zones: { RES_MID: 1, MIXED: 0.4, RES_HIGH: 1 },
    twin: true,
    w: [5.85, 9.2],
    d: [14, 34],
    floors: [2, 5],
    floorH: 3.2,
  },
  {
    salt: 1,
    styles: ['pediment', 'flat', 'plain'],
    wall: (g, u, P) => ((P.painted = true), pal(g, STUCCO, 0.012)),
    back: (g) => pal(g, [...STOCK, 0xf0ebde]),
    backMat: M.BRICK,
    n: [
      [3, 2],
      [4, 3],
      [5, 0.5],
    ],
    yd: [2.7, 3.1],
    raise: [0.9, 1.08],
    land: 1.3,
    fh: [3.5, 3.6, 3.1, 2.8, 2.7],
    D: [9.5, 12],
    nb: (w) => (w < 7.4 ? 2 : 3),
    par: 0.85,
    roof: ['mansard', 'mansard', 'butterfly'],
  },
  (mb, P, lod, r) => {
    const { X, zF, ys, n, dx, nb, xs, Y0, trim } = P,
      pw = Math.min(P.bw - 0.25, 2.05),
      a = Math.max(-X + 0.14, dx - pw / 2),
      c = Math.min(X - 0.14, dx + pw / 2),
      px = (a + c) / 2,
      pd = 1.22,
      yP = ys[1] - 0.08,
      W = P.wall,
      wx = xs.filter((_, i) => i !== P.door),
      ww = Math.min(1.2, P.bw - 1),
      S = { hex: WHITE, trim, ny: 2 };
    const D = doorSteps(mb, px - pw / 2 + 0.02, px + pw / 2 - 0.02, zF, 0, Y0, pd + 0.06, lod, 0xe9e6dc);
    frontDoor(mb, dx, Y0, zF, P.doorHex, lod, { h: 2.2, num: 1 });
    if (!lod) {
      pane(mb, dx - 0.47, Y0 + 2.32, dx + 0.47, Y0 + 2.72, zF + 0.05, 0xf6e9c4);
      lantern(mb, dx, yP - 0.5, zF + 0.6, 0.13, { hex: 0xffe9b8 }, lod);
    }
    for (const s of [-1, 1]) {
      column(mb, px + s * (pw / 2 - 0.2), zF + pd - 0.2, Y0, yP - 0.46, 0.15, trim, lod);
      if (!lod)
        mb.use(trim, M.PLASTER).box(
          px + s * (pw / 2 - 0.2) - 0.13,
          Y0,
          zF,
          px + s * (pw / 2 - 0.2) + 0.13,
          yP - 0.46,
          zF + 0.1,
          'xXZ',
        );
      stepRail(mb, px + s * (pw / 2 - 0.12), zF + pd - 0.02, 0, Y0, 0.08, D - pd + 0.02, lod);
    }
    if (lod < 2) mb.use(trim, M.PLASTER).box(px - pw / 2, yP - 0.46, zF, px + pw / 2, yP - 0.14, zF + pd, 'xXyZ');
    loud(mb)
      .use(trim, M.PLASTER)
      .box(px - pw / 2 - 0.09, yP - (lod > 1 ? 0.46 : 0.14), zF, px + pw / 2 + 0.09, yP, zF + pd + 0.09, 'xXyYZ');
    if (!lod)
      for (const s of [-1, 1])
        areaRail(
          mb,
          [
            [px + s * (pw / 2 - 0.05), zF + 0.03],
            [px + s * (pw / 2 - 0.05), zF + pd - 0.02],
          ],
          yP,
          lod,
          { kerb: false, h: 0.95 },
        );
    areaRail(
      mb,
      [
        [px - pw / 2 + 0.1, zF + pd - 0.02],
        [px + pw / 2 - 0.1, zF + pd - 0.02],
      ],
      yP,
      lod,
      { kerb: false, h: 0.95 },
    );
    for (const [p, q] of between(-X, X, [[px, pw / 2 + 0.12]]))
      if (q - p > 0.9) {
        mb.use(trim, M.PLASTER).box(p, yP - 0.16, zF, q, yP - 0.03, zF + 0.72, 'xXyYZ');
        areaRail(
          mb,
          [
            [p + 0.05, zF + 0.66],
            [q - 0.05, zF + 0.66],
          ],
          yP - 0.03,
          lod,
          { kerb: false, h: 0.98 },
        );
        if (!lod)
          for (let i = 0, m = Math.max(2, Math.round((q - p) / 1.1)); i < m; i++) {
            const x = lerp(p + 0.2, q - 0.2, i / (m - 1));
            mb.use(trim, M.PLASTER).box(x - 0.07, yP - 0.5, zF, x + 0.07, yP - 0.16, zF + 0.5, 'xXyZ');
          }
        if (P.u.chance(0.5))
          for (let x = p + 0.5; x < q - 0.4; x += 1.3) topiary(mb, x, yP - 0.03, zF + 0.4, lod, r.chance(0.5), 0.72);
      }
    for (const x of wx) {
      win(mb, x, Y0 + 0.8, zF, ww + 0.1, 1.95, { hex: WHITE, ny: 2 }, lod);
      if (Y0 > 0.8) win(mb, x, 0.14, zF, ww, Y0 - 0.34, { hex: WHITE, ny: 1 }, lod);
    }
    rustic(
      mb,
      between(-X, X, [[px, pw / 2 + 0.03], ...wx.map((x) => [x, ww / 2 + 0.28])]),
      Y0 + 0.05,
      yP - 0.58,
      zF,
      W,
      lod,
    );
    if (!lod) course(mb, -X, px - pw / 2 - 0.01, Y0 - 0.12, zF, 0.16, 0.07, trim);
    if (!lod) course(mb, px + pw / 2 + 0.01, X, Y0 - 0.12, zF, 0.16, 0.07, trim);
    for (let f = 1; f < n; f++)
      for (const [i, x] of xs.entries()) {
        const hh = f === 1 ? 2.35 : Math.min(1.75, ys[f + 1] - ys[f] - 1.25);
        win(
          mb,
          x,
          ys[f] + (f === 1 ? 0.24 : 0.72),
          zF,
          ww - (f > 2 ? 0.1 : 0),
          hh,
          {
            ...S,
            hood: f === 1 ? (P.style === 'pediment' ? 'gable' : P.style === 'flat' ? 'eyebrow' : undefined) : undefined,
            flowers: f === 2 && (P.life >> i) % 5 === 0 ? P.fl : undefined,
          },
          lod,
        );
      }
    if (n > 2) course(mb, -X, X, ys[2] + 0.02, zF, 0.2, 0.09, trim, M.PLASTER);
    cornice(mb, -X, X, P.top + 0.1, zF, trim, lod);
    streetRail(mb, P, lod, streetGaps(P, pw / 2 + 0.02), D);
    const s = -P.ds,
      e = s > 0 ? [px + pw / 2 + 0.3, X - 0.2] : [-X + 0.2, px - pw / 2 - 0.3];
    yardLife(mb, P, r, lod, e[0], e[1], P.Z - 0.75);
  },
);

// 2 ---- Georgian row: stock brick (or painted), fanlight doors, iron balconettes, parapet with butterfly roof or mansard
const GEORGIAN = [
  {
    salt: 2,
    styles: ['stucco', 'brick', 'arched', 'painted'],
    wall: (g, u, P) =>
      P.style === 'painted' ? ((P.painted = true), pal(u, PASTEL, 0.03)) : g.chance(0.7) ? pal(g, STOCK) : pal(g, PLUM),
    back: (g) => pal(g, STOCK),
    n: [
      [3, 3],
      [4, 2],
    ],
    yd: [1.6, 2.1],
    raise: [0.36, 0.54, 0.72],
    land: 0.7,
    fh: [3.1, 3.25, 2.75, 2.5],
    D: [8.5, 10.5],
    nb: () => 2,
    par: 1.32,
    roof: ['butterfly', 'butterfly', 'mansard'],
  },
  (mb, P, lod, r) => {
    const { X, zF, ys, n, dx, xs, Y0, trim } = P,
      st = P.style,
      base = st === 'stucco' || st === 'arched',
      z = base ? zF + 0.04 : zF,
      wx = -dx,
      ww = Math.min(1.1, P.bw - 1.25),
      lin = P.painted ? undefined : mixHex(P.wall, 0xc8705a, 0.55),
      S = {
        hex: WHITE,
        nx: 2,
        ny: st === 'brick' ? 3 : 2,
        ...(P.painted ? { trim } : { lintel: lin, key: st === 'arched' }),
      };
    if (base) {
      mb.use(trim, M.PLASTER).box(-X, 0, zF, X, ys[1] - 0.12, z, 'xXZ');
      course(mb, -X, X, ys[1] - 0.12, zF, 0.17, 0.13, trim);
    }
    const pw = 0.95,
      D = doorSteps(mb, dx - 0.7, dx + 0.7, z, 0, Y0, 0.7, lod);
    frontDoor(mb, dx, Y0, z, P.doorHex, lod, { w: pw, num: 1 });
    if (!lod) {
      mb.use(trim, M.PLASTER);
      for (const s of [-1, 1])
        mb.box(dx + s * 0.645 - 0.075, Y0, z, dx + s * 0.645 + 0.075, Y0 + 2.18, z + 0.14, 'xXYZ');
    }
    fanlight(mb, dx, Y0 + 2.25, z, 0.52, lod, trim);
    if (Y0 > 0.5) for (const s of [-1, 1]) stepRail(mb, dx + s * 0.66, z + 0.16, 0, Y0, 0.5, D - 0.16, lod);
    if (st === 'arched') {
      const w = ww + 0.15;
      if (lod) win(mb, wx, Y0 + 0.75, z, w, 2, S, lod);
      else windowGeo(mb, wx, Y0 + 0.75, z, w, 2.05, { kind: 'arch', hex: WHITE, trim: WHITE }, lod);
    } else
      win(
        mb,
        wx,
        Y0 + 0.75,
        z,
        ww + 0.1,
        1.8,
        { ...S, ...(base ? { lintel: undefined } : {}), flowers: P.life % 3 === 0 ? P.fl : undefined },
        lod,
      );
    if (st === 'stucco')
      rustic(
        mb,
        between(-X, X, [
          [dx, 0.78],
          [wx, ww / 2 + 0.2],
        ]),
        Y0 + 0.03,
        ys[1] - 0.18,
        z,
        trim,
        lod,
      );
    if (Y0 > 0.6 && !lod) win(mb, wx, 0.12, z, ww * 0.9, 0.4, { ny: 1 }, lod);
    for (let f = 1; f < n; f++)
      for (const [i, x] of xs.entries()) {
        const hh = f === 1 ? 2.05 : f === n - 1 && n > 3 ? 1.1 : 1.45,
          y = ys[f] + (f === 1 ? 0.45 : 0.68);
        win(mb, x, y, zF, ww, hh, S, lod);
        if (f === 1 && st !== 'brick') balconette(mb, x, y - 0.24, zF, ww + 0.62, lod);
        if (f === 2 && (P.life >> (i + 3)) % 4 === 0)
          flowerBox(mb, x, y - (P.painted ? 0.23 : 0.09), zF + 0.0, ww * 0.9, P.fl, lod);
      }
    if (st === 'painted') cornice(mb, -X, X, P.top + 0.35, zF, trim, lod, { d: 0.3, h: 0.32, mod: 0 });
    else course(mb, -X, X, P.top + 0.1, zF, 0.16, 0.1, st === 'brick' ? mixHex(P.wall, WHITE, 0.4) : trim);
    streetRail(mb, P, lod, streetGaps(P, 0.74), D);
    pipeRun(mb, -P.ds * (X - 0.12), 0.1, P.top - 0.1, z + 0.02, { hex: P.painted ? P.wall : IRON, r: 0.045 }, lod);
    const e = dx > 0 ? [-X + 0.15, dx - 1] : [dx + 1, X - 0.15];
    yardLife(mb, P, r, lod, e[0], e[1], P.Z - 0.65);
  },
];
row(
  {
    id: 'london_georgian',
    zh: '乔治亚砖砌联排',
    zones: { RES_MID: 1, MIXED: 0.5, RES_HIGH: 1 },
    w: [4.4, 6.05],
    d: [13, 34],
    floors: [2, 5],
    floorH: 3,
  },
  ...GEORGIAN,
);

// 3 ---- Victorian red brick: canted bays, front gables, tiled paths, garden walls
function gablet(mb, x, z, y, w, rise, k, ov, P, lod, o = {}) {
  const h = w / 2,
    th = 0.12,
    T = y + rise + th,
    bk = (v) => z - v / k,
    F = z + ov,
    hex = o.hex ?? P.slate;
  mb.use(o.wall ?? P.wall, o.mat ?? M.BRICK).tri([x - h, y, z], [x + h, y, z], [x, y + rise, z]);
  mb.use(hex, M.ROOF_SHINGLE);
  const a = [x - h - 0.05, y + th, F],
    b = [x - h - 0.05, y + th, bk(th)],
    R = [x, T, F],
    S = [x, T, bk(rise + th)],
    c = [x + h + 0.05, y + th, F],
    d = [x + h + 0.05, y + th, bk(th)];
  mb.quad(a, R, S, b);
  mb.quad(R, c, d, S);
  if (!lod) {
    const e = 0.2;
    mb.use(o.board ?? WHITE, M.PLAIN);
    mb.quad([a[0], a[1] - e, F], [x, T - e * 1.4, F], R, a);
    mb.quad([x, T - e * 1.4, F], [c[0], c[1] - e, F], c, R);
    mb.quad([x, T - e * 1.4, F], [a[0], a[1] - e, F], [a[0], a[1] - e, z], [x, T - e * 1.4, z]);
    mb.quad([c[0], c[1] - e, F], [x, T - e * 1.4, F], [x, T - e * 1.4, z], [c[0], c[1] - e, z]);
    mb.box(a[0], a[1] - e, z, a[0], a[1], F, 'x');
    mb.box(c[0], c[1] - e, z, c[0], c[1], F, 'X');
    mb.use(hex, M.PLAIN).cbox(x, T, F - 0.12, 0.07, 0.45, 0.07, 'xXYzZ');
  }
}
const VICTORIAN = [
  {
    salt: 3,
    styles: ['gable', 'gable', 'plain', 'square'],
    wall: (g) => (g.chance(0.72) ? pal(g, RED) : pal(g, STOCK)),
    n: [
      [2, 3],
      [3, 3],
    ],
    yd: [2.6, 3.4],
    raise: [0.36, 0.54],
    land: 0.9,
    fh: [3.25, 3.1, 2.95],
    D: [9, 11.5],
    nb: () => 2,
    par: 0,
    roof: ['saddle'],
  },
  (mb, P, lod, r) => {
    P.pathKind = 'tile';
    const { X, zF, ys, n, dx, Y0, trim, Z } = P,
      s = -P.ds,
      bw = Math.min(3.1, X * 2 - 2.75),
      bx = s * (X - bw / 2 - 0.35),
      nb = P.style === 'plain' ? 1 : P.style === 'square' ? Math.min(2, n) : n,
      hB = ys[nb] - (nb === n ? 0.32 : 0.1),
      red = mixHex(P.wall, 0xffffff, 0.08),
      S = { hex: WHITE, lintel: trim, key: P.style !== 'square', sill: trim },
      hh = (f) => Math.min(1.5, ys[f + 1] - ys[f] - 1.52);
    bayWindow(
      loud(mb),
      bx,
      0,
      zF,
      bw,
      hB,
      {
        far: true,
        kind: P.style === 'square' ? 'box' : 'canted',
        d: 0.72,
        floors: nb,
        wall: nb > 1 && P.style !== 'gable' ? P.wall : red,
        mat: M.BRICK,
        hex: WHITE,
        roof: P.slate,
        sill: 1.15,
        bottom: false,
      },
      lod,
    );
    for (let f = nb; f < n; f++) {
      if (bw > 2.6) for (const e of [-0.27, 0.27]) win(mb, bx + e * bw, ys[f] + 0.95, zF, 0.95, hh(f), S, lod);
      else win(mb, bx, ys[f] + 0.95, zF, 1.2, hh(f), S, lod);
    }
    for (let f = 1; f < n; f++)
      win(mb, dx, ys[f] + 0.95, zF, 0.95, hh(f), { ...S, flowers: P.life % 4 === f ? P.fl : undefined }, lod);
    const D = doorSteps(mb, dx - 0.75, dx + 0.75, zF, 0, Y0, 0.9, lod, 0xd9cdbf);
    frontDoor(mb, dx, Y0, zF, P.doorHex, lod, { num: 1 });
    if (!lod) {
      pane(mb, dx - 0.47, Y0 + 2.2, dx + 0.47, Y0 + 2.55, zF + 0.05, 0xf6e9c4);
      const y = ys[1] - 0.42,
        u = 1.02,
        q = dx - s * 0.0;
      mb.use(P.slate, M.ROOF_SHINGLE).quad(
        [q - u, y, zF + 1.0],
        [q + u, y, zF + 1.0],
        [q + u, y + 0.42, zF],
        [q - u, y + 0.42, zF],
      );
      mb.use(WHITE, M.PLAIN).box(q - u, y - 0.16, zF, q + u, y - 0.0, zF + 1.0, 'xXyZ');
      mb.tri([q - u, y, zF], [q - u, y, zF + 1], [q - u, y + 0.42, zF]);
      mb.tri([q + u, y, zF + 1], [q + u, y, zF], [q + u, y + 0.42, zF]);
      for (const e of [-1, 1]) {
        mb.cbox(q + e * (u - 0.09), Y0, zF + 0.86, 0.1, y - 0.16 - Y0, 0.1, 'xXzZ');
        beam(mb, [q + e * (u - 0.09), y - 0.75, zF + 0.86], [q + e * (u - 0.5), y - 0.2, zF + 0.86], 0.07, 0.07, false);
      }
    }
    if (!lod) {
      for (let f = 1; f < n; f++)
        course(mb, -X, X, ys[f] + 0.28, zF, 0.12, 0.035, f % 2 ? trim : mixHex(P.wall, 0xffffff, 0.35), M.PLASTER);
    }
    const gw = bw + 0.5,
      eav = (a, b) => {
        if (b - a > 0.2 && !lod) {
          mb.use(WHITE, M.PLAIN).box(a, P.top - 0.2, zF, b, P.top - 0.03, zF + 0.26, 'xXyYZ');
          mb.use(IRON, M.PLAIN).box(a, P.top - 0.03, zF, b, P.top + 0.07, zF + 0.34, 'xXyYZ');
        }
      };
    if (P.style === 'gable') {
      gablet(loud(mb), bx, zF, P.top, gw, gw * 0.52, P.k, 0.42, P, lod, {
        wall: P.u.f(0, 1) < 0 ? P.wall : (P.life >> 0, P.g ? P.wall : P.wall),
      });
      if (!lod) windowGeo(mb, bx, P.top + 0.32, zF, 0.62, 0.62, { kind: 'round', hex: WHITE }, lod);
      for (const [a, b] of between(-X, X, [[bx, gw / 2 + 0.06]])) eav(a, b);
    } else eav(-X, X);
    const ga = streetGaps(P, 0.72),
      hk = P.g.pick(['brick', 'hedge', 'iron']);
    for (const [a, b] of between(-X, X, ga))
      if (b - a > 0.6) {
        if (hk === 'iron')
          areaRail(
            mb,
            [
              [a + 0.02, Z - 0.12],
              [b - 0.02, Z - 0.12],
            ],
            0,
            lod,
          );
        else {
          mb.use(P.wall, M.BRICK).box(a + 0.02, 0, Z - 0.28, b - 0.02, hk === 'hedge' ? 0.5 : 0.85, Z - 0.04, 'xXzZ');
          mb.use(trim, M.CONCRETE).box(
            a,
            hk === 'hedge' ? 0.5 : 0.85,
            Z - 0.32,
            b,
            hk === 'hedge' ? 0.57 : 0.94,
            Z,
            'xXyYzZ',
          );
          if (hk === 'hedge' && !lod && b - a > 0.9)
            fence(
              mb,
              [
                [a + 0.15, Z - 0.62],
                [b - 0.15, Z - 0.62],
              ],
              0,
              { kind: 'hedge', h: 1.15, w: 0.26, hex: P.g.pick([0x6fb45c, 0x5ba35a]), piers: false },
              lod,
            );
        }
      }
    const e = s > 0 ? [dx + 0.95, X - 0.2] : [-X + 0.2, dx - 0.95];
    yardLife(mb, P, r, lod, e[0], e[1], zF + (Z - 0.6 - zF) * 0.62 + 0.25);
    void D;
  },
];
row(
  {
    id: 'london_georgian_row',
    zh: '乔治亚联排（多户）',
    zones: { RES_MID: 0.5, MIXED: 0.5, RES_HIGH: 1 },
    w: [10.5, 20],
    d: [13, 30],
    floors: [2, 5],
    corner: undefined,
  },
  ...GEORGIAN,
  5.3,
);
row(
  {
    id: 'london_victorian',
    zh: '维多利亚凸窗红砖排屋',
    zones: { RES_MID: 1, MIXED: 0.35, RES_HIGH: 1 },
    twin: true,
    w: [5.85, 9.2],
    d: [14, 34],
    floors: [2, 5],
    floorH: 3.1,
  },
  ...VICTORIAN,
);

// 4 ---- Pont Street Dutch: tall red brick houses with shaped terracotta gables
const GABLES = {
  step: (w, h) => {
    const n = 4,
      P = [
        [0, 0],
        [w / 2, 0],
      ];
    for (let i = 0; i < n; i++) {
      const x = (w / 2) * (1 - i / n) - (i ? 0 : 0),
        y = (h * (i + 1)) / (n + 0.4);
      P.push([x, y]);
      P.push([(w / 2) * (1 - (i + 1) / n) + (i === n - 1 ? 0.35 : 0), y]);
    }
    P.push([0.35, h]);
    const m = P.slice(1)
      .reverse()
      .map(([x, y]) => [-x, y]);
    return [...P, ...m];
  },
  ogee: (w, h) => {
    const P = [
      [0, 0],
      [w / 2, 0],
      [w / 2, h * 0.22],
      [w * 0.42, h * 0.26],
    ];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      P.push([lerp(w * 0.4, w * 0.2, Math.sin(t * HALF)), lerp(h * 0.3, h * 0.72, 1 - Math.cos(t * HALF))]);
    }
    P.push([w * 0.2, h * 0.76]);
    for (let i = 0; i <= 4; i++) {
      const t = (i / 4) * HALF;
      P.push([w * 0.17 * Math.cos(t), h * 0.78 + h * 0.22 * Math.sin(t)]);
    }
    const m = P.slice(1, -1)
      .reverse()
      .map(([x, y]) => [-x, y]);
    return [...P, ...m];
  },
  ped: (w, h) => {
    const P = [
      [0, 0],
      [w / 2, 0],
      [w / 2, h * 0.18],
      [w * 0.36, h * 0.2],
      [w * 0.36, h * 0.62],
      [w * 0.42, h * 0.65],
    ];
    P.push([0, h]);
    const m = P.slice(1, -1)
      .reverse()
      .map(([x, y]) => [-x, y]);
    return [...P, ...m];
  },
};
row(
  {
    id: 'london_dutch',
    zh: '荷兰式山墙红砖楼',
    zones: { RES_MID: 0.05, MIXED: 0.8, COMMERCIAL: 0.6, RES_HIGH: 0.6 },
    w: [5.6, 12.5],
    d: [13, 34],
    floors: [3, 6],
    floorH: 3.1,
  },
  {
    salt: 4,
    styles: ['ogee', 'step', 'ped'],
    wall: (g, u) => vary(u, g.pick(RED), 0.05),
    n: [
      [4, 3],
      [5, 1],
    ],
    yd: [1.5, 2],
    raise: [0.36, 0.54],
    land: 0.8,
    fh: [3.4, 3.3, 3.1, 2.9, 2.8],
    D: [10.5, 13.5],
    nb: (w) => clamp(Math.round(w / 2.7), 2, 4),
    par: 0,
    roof: ['saddle'],
  },
  (mb, P, lod, r) => {
    const { X, zF, ys, n, dx, xs, Y0, Z } = P,
      tc = P.g.pick([0xf0dcc0, 0xf4ece0, 0xeccdb0]),
      kind = P.u.chance(0.75) ? P.style : P.u.pick(Object.keys(GABLES)),
      ww = Math.min(1.7, P.bw - 0.75),
      S = { hex: WHITE, nx: ww > 1.3 ? 3 : 2, ny: 3, trim: tc };
    const D = doorSteps(mb, dx - 0.85, dx + 0.85, zF, 0, Y0, 0.8, lod);
    mb.use(tc, M.PLASTER);
    for (const s of [-1, 1])
      mb.box(dx + s * 0.78 - 0.13, Y0, zF, dx + s * 0.78 + 0.13, Y0 + 2.62, zF + 0.34, lod ? 'xXZ' : 'xXZ');
    mb.box(dx - 1.02, Y0 + 2.62, zF, dx + 1.02, Y0 + 2.86, zF + 0.46, 'xXyYZ');
    frontDoor(mb, dx, Y0, zF, P.doorHex, lod, { h: 2.15 });
    if (!lod) pane(mb, dx - 0.5, Y0 + 2.28, dx + 0.5, Y0 + 2.58, zF + 0.05, 0xf6e9c4);
    for (let f = 0; f < n; f++)
      for (const [i, x] of xs.entries())
        if (f || i !== P.door)
          win(mb, x, ys[f] + (f ? 0.75 : 0.85), zF, ww, f < 2 ? 2 : f === n - 1 ? 1.5 : 1.65, S, lod);
    if (lod) course(loud(mb), -X + 0.1, X - 0.1, ys[2] - 0.14, zF, 0.16, 0.75, tc);
    else
      balcony(mb, -X + 0.1, X - 0.1, zF, ys[2] + 0.02, { depth: 0.75, rail: 'bars', hex: IRON, slab: tc, h: 1 }, lod);
    if (!lod)
      for (let f = 1; f <= n; f++)
        if (f !== 2) {
          course(mb, -X, X, ys[f] - (f === n ? 0.18 : 0.02), zF, 0.16, 0.06, tc);
        }
    const w = X * 2 - 0.06,
      h = Math.min(P.rh + 1.3, w * 0.75 + 0.8),
      G = GABLES[kind](w, h).map(([x, y]) => [x, y + P.top]);
    mb.use(P.wall, M.BRICK);
    plate(mb, G, zF - 0.38, zF, { edge: false });
    mb.use(tc, M.CONCRETE);
    {
      const n2 = G.length;
      for (let i = 1; i < n2 - 1; i++) {
        const a = G[i],
          c = G[i + 1];
        if (Math.hypot(a[0] - c[0], a[1] - c[1]) > 0.02)
          mb.quad([...a, zF], [...a, zF - 0.38], [...c, zF - 0.38], [...c, zF]);
      }
    }
    if (w > 9) for (const s of [-1, 1]) win(mb, s * w * 0.13, P.top + 0.55, zF, 1.1, Math.min(1.6, h * 0.4), S, lod);
    else win(mb, 0, P.top + 0.5, zF, Math.min(1.5, w * 0.24), Math.min(1.7, h * 0.4), S, lod);
    if (!lod) {
      mb.use(tc, M.PLASTER).cyl(0, P.top + h, zF - 0.19, 0.16, 0.3, 8, { r1: 0.1, cap: false });
      mb.sphere(0, P.top + h + 0.44, zF - 0.19, 0.19, 8, 6);
      at(mb, 0, P.top + h * 0.72, zF, 0, () => {
        mb.use(tc, M.PLASTER);
        mb.push().rotateX(HALF);
        mb.cyl(0, 0, 0, Math.min(0.42, w * 0.07), 0.07, 12);
        mb.pop();
      });
    }
    streetRail(mb, P, lod, streetGaps(P, 0.88), D);
    const e = P.ds < 0 ? [dx + 1.2, X - 0.2] : [-X + 0.2, dx - 1.2];
    yardLife(mb, P, r, lod, e[0], e[1], Z - 0.65);
  },
);
row(
  {
    id: 'london_victorian_row',
    zh: '维多利亚排屋（多户）',
    zones: { RES_MID: 0.6, MIXED: 0.4, RES_HIGH: 1 },
    w: [12, 24],
    d: [13, 30],
    floors: [2, 4],
    corner: undefined,
  },
  ...VICTORIAN,
  6.6,
);

// ================================================================================================ shops and mews
/** Trades: sign board h, square plate s, colours of the timber front, goods outside. */
const TRADES = [
  { h: 1, s: 13, c: [0x2f5a50, 0x8c3a3e], g: 'books' },
  { h: 12, s: 13, c: [0x34507c, 0x6a4a3e], g: 'books' },
  { h: 2, s: 9, c: [0xe6e0d2, 0xd9a640], g: 'boxes' },
  { h: 3, s: 7, c: [0x34507c, 0x44506e], cafe: 1 },
  { h: 4, s: 29, c: [0x2f5a50], cafe: 1 },
  { h: 8, s: 19, c: [0x7a8f6a, 0xe6b8c4], g: 'flowers' },
  { h: 9, s: 8, c: [0x6fa6c8, 0xe6e0d2], cafe: 1 },
  { h: 14, s: 18, c: [0x8c3a3e, 0x44506e] },
  { h: 25, s: 30, c: [0x44506e, 0x6a4a6e] },
  { h: 37, s: 25, c: [0x34507c, 0x2f5a50] },
  { h: 28, s: 9, c: [0xe6b8c4, 0x7fb6a6] },
  { h: 30, s: 22, c: [0x6a4a6e, 0xb5533c] },
  { h: 18, s: 14, c: [0x2f6f86] },
  { h: 49, s: 11, c: [0x7a3444, 0x44506e], cafe: 1 },
  { h: 10, s: 3, c: [0x2f6f5a, 0xe6e0d2] },
  { h: 13, s: 30, c: [0xe6b8c4, 0xe6e0d2] },
  { h: 34, s: 8, c: [0x2f6f86, 0x6a4a3e], cafe: 1 },
  { h: 23, s: 31, c: [0x34507c, 0xd9a640], g: 'boxes' },
  { h: 79, s: 17, c: [0x4f86a8, 0x44506e] },
  { h: 65, s: 31, c: [0xd9843c, 0x44506e] },
];
/** Timber shop front filling the wall x0..x1, y..y+h at z. o: { t trade, hex, flat: -1 | 0 | 1 side of the door to the flats, doorHex, awn, blade }. Projects at most 0.34 (awning 0.95). */
function oldShop(mb, x0, x1, y, h, z, o, r, lod) {
  const { t, hex } = o,
    lt = mixHex(hex, 0xffffff, 0.35),
    H = h - 0.68,
    Y = y + H;
  if (lod > 1) return;
  if (lod) {
    mb.use(hex, M.PLAIN).box(x0, Y, z, x1, y + h, z + 0.2, 'xXyYZ');
    mb.sign('h', t.h, (x0 + x1) / 2, Y + 0.33, z + 0.32, 2.3, 0.56);
    mb.facade(x0, z, x1, z, y, Y, M.SHOPFRONT, x1 - x0, H, lt);
    return;
  }
  mb.use(hex, M.PLAIN).box(x0, Y, z, x1, y + h, z + 0.18, 'xXyZ');
  mb.box(x0, y + h, z, x1, y + h + 0.09, z + 0.32, 'xXyYZ');
  mb.sign('h', t.h, (x0 + x1) / 2, Y + 0.34, z + 0.205, 2.2, 0.55);
  mb.use(0xe6c67a, M.PLAIN);
  if (x1 - x0 > 3.4)
    for (const s of [-1, 1]) {
      const a = (x0 + x1) / 2 + s * 1.3,
        b = s > 0 ? x1 - 0.42 : x0 + 0.42;
      if ((b - a) * s > 0.2) mb.box(Math.min(a, b), Y + 0.32, z + 0.18, Math.max(a, b), Y + 0.36, z + 0.205, 'xXyYZ');
    }
  const pil = (x) => {
    mb.use(hex, M.PLAIN).box(x, y, z, x + 0.24, Y, z + 0.13, 'xXZ');
    mb.box(x - 0.0, y, z + 0.13, x + 0.24, y + 0.4, z + 0.17, 'xXYZ');
    mb.use(lt, M.PLAIN).box(x + 0.02, Y - 0.12, z + 0.13, x + 0.22, Y + 0.6, z + 0.27, 'xXyYZ');
  };
  pil(x0 + 0.02);
  pil(x1 - 0.26);
  let a = x0 + 0.26,
    b = x1 - 0.26;
  mb.use(hex, M.PLAIN);
  mb.box(x0, y, z, x0 + 0.02, Y, z, 'Z').box(x1 - 0.02, y, z, x1, Y, z, 'Z');
  if (o.flat) {
    const fw = 1.3,
      fx = o.flat < 0 ? a : b - fw;
    mb.use(lt, M.PLASTER);
    wallQ(mb, fx, y, fx + fw, Y, z);
    frontDoor(mb, fx + fw / 2 - o.flat * 0.08, y, z, o.doorHex, 0, { w: 0.88 });
    pane(mb, fx + 0.2, y + 2.25, fx + fw - 0.2, Math.min(Y - 0.08, y + 2.65), z + 0.04, 0xf6e9c4);
    if (o.flat < 0) {
      pil(fx + fw);
      a = fx + fw + 0.24;
    } else {
      pil(fx - 0.24);
      b = fx - 0.24;
    }
  }
  const dw = 1.12,
    cen = b - a > 3.2 && r.chance(0.55),
    dx = cen ? (a + b) / 2 : o.flat > 0 || (!o.flat && r.chance(0.5)) ? a + dw / 2 : b - dw / 2,
    W = between(a, b, [[dx, dw / 2]]),
    sr = r.f(0.42, 0.72),
    tr = H > 2.7 ? 0.5 : 0;
  mb.use(hex, M.PLAIN);
  wallQ(mb, dx - dw / 2, y, dx + dw / 2, Y, z);
  door(mb, dx, y, z, 0.9, 2.12, { kind: 'glass', hex: lt, frame: hex, glass: 'store' });
  if (H > 2.65) pane(mb, dx - 0.45, y + 2.28, dx + 0.45, Y - 0.08, z + 0.04, 0xf6e9c4);
  for (const [p, q] of W)
    if (q - p > 0.35) {
      mb.use(hex, M.PLAIN).box(p, y, z, q, y + sr, z + 0.06, 'xXYZ');
      mb.use(lt, M.PLAIN).box(p + 0.12, y + 0.14, z + 0.06, q - 0.12, y + sr - 0.1, z + 0.085, 'xXyYZ');
      sash(mb, p, y + sr, q, Y - tr, z, { nx: Math.max(1, Math.round((q - p) / 1)), ny: 1, hex, glass: 'store' });
      if (tr)
        sash(mb, p, Y - tr, q, Y, z, { nx: Math.max(2, Math.round((q - p) / 0.45)), ny: 1, hex, glass: 0xf6e9c4 });
    }
  if (o.awn)
    awning(mb, a + 0.03, b - 0.03, Y - 0.02, z + 0.02, {
      depth: o.awn,
      drop: 0.42,
      hex: o.awnHex ?? hex,
      stripes: r.chance(0.6),
      valance: 0.18,
    });
  if (o.blade) hangSign(mb, o.flat < 0 ? x1 - 0.27 : x0 + 0.27, y + h + 0.6, z, t.s, 0, 0.58, hex);
  const s = [a, b, dx, dw];
  return s;
}
row(
  {
    id: 'london_shops',
    zh: '木门面商铺联排',
    zones: { MIXED: 4, COMMERCIAL: 1.6, RES_MID: 0.03, RES_HIGH: 0.5 },
    w: [4.4, 11],
    d: [11, 34],
    floors: [2, 5],
    floorH: 3.1,
  },
  {
    salt: 5,
    styles: ['brick', 'painted', 'red', 'brick'],
    wall: (g, u, P) =>
      P.style === 'painted'
        ? ((P.painted = true), pal(u, PASTEL, 0.03))
        : P.style === 'red'
          ? pal(g, RED)
          : pal(g, STOCK),
    back: (g) => pal(g, STOCK),
    n: [
      [3, 3],
      [4, 2],
    ],
    yd: [0.3, 1.5],
    shop: true,
    raise: [0],
    fh: [3.7, 3.1, 2.8, 2.5],
    D: [10, 13],
    nb: (w) => clamp(Math.round(w / 2.4), 2, 4),
    par: 1.32,
    roof: ['butterfly', 'mansard', 'mansard'],
  },
  (mb, P, lod, r) => {
    const { X, zF, ys, n, xs, trim, Z } = P,
      u = P.u,
      t = u.pick(TRADES),
      hex = u.chance(0.7) ? u.pick(t.c) : u.pick(TIMBER),
      free = Z - zF,
      ww = Math.min(1.25, P.bw - 0.95),
      S = {
        hex: WHITE,
        ...(P.painted
          ? { trim }
          : { lintel: P.style === 'red' ? trim : mixHex(P.wall, 0xc8705a, 0.55), key: P.style === 'red' }),
      },
      y = P.stH,
      wide = X > 2.55,
      flat = wide ? P.ds : 0;
    const s = oldShop(
      mb,
      -X,
      X,
      y,
      P.sh - y,
      zF,
      {
        t,
        hex,
        flat,
        doorHex: P.doorHex,
        awn: u.chance(0.5) ? Math.min(0.95, free + 0.6) : 0,
        awnHex: u.pick([hex, 0xc8505a, 0x3f7f86, 0x4f86c6, 0xe0a63c]),
        blade: u.chance(0.55),
      },
      r,
      lod,
    );
    for (let f = 1; f < n; f++)
      for (const [i, x] of xs.entries())
        win(
          mb,
          x,
          ys[f] + (f === 1 ? 0.55 : 0.7),
          zF,
          ww,
          f === 1 ? 1.75 : Math.min(1.4, ys[f + 1] - ys[f] - 1.25),
          { ...S, flowers: (P.life >> (i + f)) % 6 === 0 ? P.fl : undefined },
          lod,
        );
    if (P.g.chance(0.5))
      cornice(mb, -X, X, P.top + 0.35, zF, P.painted ? trim : mixHex(P.wall, WHITE, 0.5), lod, {
        d: 0.32,
        h: 0.34,
        mod: P.style === 'red' ? 0.5 : 0,
      });
    else course(mb, -X, X, P.top + 0.1, zF, 0.16, 0.1, trim);
    pipeRun(mb, -X + 0.13, P.sh + 0.2, P.top - 0.12, zF, { hex: P.painted ? P.wall : IRON, r: 0.045 }, lod);
    if (!lod && s && free > 0.95) {
      const [a, b, dx, dw] = s,
        Q = between(a, b, [[dx, dw / 2 + 0.15]]).filter(([p, q]) => q - p > 0.8);
      for (const [p, q] of Q) {
        if (t.cafe && q - p > 1.1) {
          const x = (p + q) / 2,
            z = zF + 0.55;
          mb.use(0xf4f4f0, M.PLAIN).cyl(x, y + 0.7, z, 0.3, 0.04, 10, { capBottom: true });
          mb.use(IRON, M.PLAIN).cyl(x, y, z, 0.03, 0.7, 5, { cap: false });
          for (const e of [-0.5, 0.5]) {
            mb.use(t.c[0], M.PLAIN).cbox(x + e, y + 0.43, z, 0.34, 0.04, 0.34, 'xXyYzZ');
            mb.cbox(x + e * 1.3, y + 0.47, z, 0.04, 0.4, 0.34, 'xXYzZ');
            mb.use(IRON, M.PLAIN).cbox(x + e, y, z, 0.05, 0.43, 0.05, 'xXzZ');
          }
        } else if (t.g)
          goods(
            mb,
            p + 0.1,
            Math.min(q - 0.1, p + 1.8),
            y,
            zF + 0.12,
            { kind: t.g, d: Math.min(0.75, free - 0.25) },
            r,
            lod,
          );
        else topiary(mb, (p + q) / 2, y, zF + 0.4, lod);
      }
    }
  },
);
row(
  {
    id: 'london_mews',
    zh: '马厩巷小屋',
    zones: { RES_MID: 0.45, MIXED: 0.4, COMMERCIAL: 0.3, RES_HIGH: 0.5 },
    w: [4.4, 34],
    d: [7, 16.5],
    floors: [1, 3],
    floorH: 2.8,
    inner: undefined,
    corner: undefined,
  },
  {
    salt: 6,
    low: true,
    styles: ['brick', 'painted', 'painted'],
    wall: (g, u, P) =>
      P.style === 'painted' || u.chance(0.3) ? ((P.painted = true), pal(u, PASTEL, 0.03)) : pal(g, STOCK),
    back: (g) => pal(g, STOCK),
    n: [
      [2, 3],
      [3, 1],
    ],
    yd: [0.95, 1.4],
    raise: [0.16],
    land: 0.55,
    fh: [2.75, 2.75, 2.6],
    D: [6.5, 9],
    nb: () => 2,
    par: 0.55,
    roof: ['mansard', 'saddle', 'saddle'],
  },
  (mb, P, lod, r) => {
    P.yardKind = 'setts';
    P.pathKind = 'setts';
    const { X, zF, ys, n, dx, xs, Y0, trim } = P,
      u = P.u,
      s = -P.ds,
      gx = -dx,
      gw = Math.min(2.45, P.bw - 0.3),
      gh = 2.2,
      gk = u.pick(['leaf', 'roll', 'leaf', 'glass']),
      hx = u.pick(DOORS),
      y = P.low ? (P.stH ?? -P.H) : 0,
      yd = P.low ? y + 0.16 : Y0,
      S = {
        hex: WHITE,
        ...(P.painted ? { trim: mixHex(P.wall, WHITE, 0.7) } : { lintel: mixHex(P.wall, 0xc8705a, 0.55) }),
      };
    doorSteps(mb, dx - 0.6, dx + 0.6, zF, y, yd, 0.5, lod);
    frontDoor(mb, dx, yd, zF, P.doorHex, lod, { w: 0.9, num: 1 });
    if (P.low && P.H > 1.5 && lod < 2)
      for (const x of xs) win(mb, x, y + 3.05, zF, Math.min(1.1, P.bw - 1), Math.min(1.15, P.H - 0.75), { ...S }, lod);
    if (gk === 'roll') door(mb, gx, y + 0.02, zF, gw, gh, { kind: 'garage', hex: hx }, lod);
    else if (gk === 'glass') door(mb, gx, y + 0.02, zF, gw, gh, { kind: 'double', hex: hx }, lod);
    else if (lod) door(mb, gx, y + 0.02, zF, gw, gh, { kind: 'garage', hex: hx }, lod);
    else {
      mb.push().translate(0, y, 0);
      mb.use(trim, M.PLAIN)
        .box(gx - gw / 2 - 0.1, 0.02, zF, gx - gw / 2, gh + 0.02, zF + 0.09, 'xXZ')
        .box(gx + gw / 2, 0.02, zF, gx + gw / 2 + 0.1, gh + 0.02, zF + 0.09, 'xXZ')
        .box(gx - gw / 2 - 0.1, gh + 0.02, zF, gx + gw / 2 + 0.1, gh + 0.14, zF + 0.09, 'xXyYZ');
      for (const e of [-1, 1]) {
        const a = gx + (e < 0 ? -gw / 2 : 0.01),
          c = gx + (e < 0 ? -0.01 : gw / 2);
        mb.use(hx, M.WOOD);
        wallQ(mb, a, 0.02, c, gh + 0.02, zF + 0.04);
        mb.use(IRON, M.PLAIN);
        for (const y of [0.35, 1.45])
          mb.box(e < 0 ? a : c - 0.7, y, zF + 0.04, e < 0 ? a + 0.7 : c, y + 0.06, zF + 0.065, 'xXyYZ');
        sash(mb, a + 0.12, 1.62, c - 0.12, 2.08, zF + 0.09, {
          nx: 3,
          ny: 1,
          hex: mixHex(hx, WHITE, 0.4),
          rec: 0.03,
          t: 0.04,
        });
      }
      mb.pop();
    }
    for (let f = 1; f < n; f++)
      for (const x of xs)
        win(
          mb,
          x,
          ys[f] + 0.72,
          zF,
          Math.min(1.25, P.bw - 0.95),
          Math.min(1.25, ys[f + 1] - ys[f] - 1.2),
          { ...S, flowers: u.chance(0.35) ? u.pick([0xf2a9c0, 0xe5522f, 0xf6d35c]) : undefined },
          lod,
        );
    course(mb, -X, X, P.top + 0.12, zF, 0.13, 0.08, trim);
    if (!lod) {
      lampWall(mb, dx + s * 0.78, y + 1.75, zF, u.pick(['globe', 'box']), {}, lod);
      for (let i = 0, k = u.i(1, 3); i < k; i++) {
        const x = dx + P.ds * (0.85 + i * 0.5);
        if (Math.abs(x) < P.X - 0.24) planterPot(mb, x, y, zF + 0.3 + (i % 2) * 0.12, 0.17, r, lod);
      }
    }
  },
  5.3,
);

// ================================================================================================ large houses: mansion blocks, hotels, stone buildings
/** Plan of a large block: main range along the street, one to three wings behind it with light courts between. */
function bigPlan(b, r, K) {
  const { X, Z, H, up } = geo(b),
    u = new Rng(r.uint()),
    P = { X, Z, H, up, u, K };
  P.style = u.pick(K.styles);
  P.wall = K.wall(u, P);
  P.trim = pal(u, K.trim || [0xf4f0e4, 0xefe6d4, 0xf2ead8], 0.01);
  P.slate = pal(u, K.slate || SLATE);
  P.back = K.back ? K.back(u, P) : P.wall;
  const gap = b.w > 21 && u.chance(0.55) ? u.f(1.05, 1.5) : 0;
  P.gap = gap;
  P.n = clamp(b.floors, K.n[0], K.n[1]);
  P.Y0 = K.shop ? 0 : up ? 0.17 : u.pick(K.raise);
  P.yd = clamp(Math.max(u.f(...K.yd), K.shop ? 0.3 : stepRun(P.Y0, 0.9) + 0.2), 0.3, Math.max(b.d * 0.2, 1.9));
  if (up && !K.shop) P.yd = Math.max(P.yd, 2.4);
  P.x0 = -X + gap;
  P.x1 = X - gap;
  P.w = P.x1 - P.x0;
  P.zF = Z - P.yd;
  const rest = b.d - P.yd;
  P.D = clamp(rest > 15 ? rest * 0.6 : rest - 1.1, 6.5, 13);
  P.zB = P.zF - P.D;
  P.gd = P.zB + Z;
  P.ys = [P.Y0];
  for (let i = 0; i < P.n; i++) P.ys.push(P.ys[i] + (i ? K.fh : (K.f0 ?? K.fh)));
  P.top = P.ys[P.n];
  P.par = K.par ?? 0.8;
  let nb = Math.max(3, Math.round(P.w / (K.bay || 2.9)));
  if (nb % 2 === 0) nb += P.w / (nb + 1) > 2.35 ? 1 : -1;
  P.nb = nb;
  P.bw = P.w / nb;
  P.mid = nb >> 1;
  P.xs = Array.from({ length: nb }, (_, i) => P.x0 + (i + 0.5) * P.bw);
  P.wings = [];
  if (P.gd > 5) {
    const wd = Math.min(P.gd - 2.2, 11),
      k = P.w > 25 ? 3 : P.w > 13 ? 2 : 1,
      ww = clamp(P.w * (k === 1 ? 0.55 : 0.27), 3.6, 6.5);
    for (let i = 0; i < k; i++) {
      const a = k === 1 ? (u.chance(0.5) ? P.x0 : P.x1 - ww) : lerp(P.x0, P.x1 - ww, i / (k - 1));
      P.wings.push({ x0: a, x1: a + ww, z0: P.zB - wd, z1: P.zB, y1: P.ys[Math.max(1, P.n - 1)] });
    }
  }
  const f = P.zF - 0.25,
    t = P.top,
    i = 0.85,
    h = u.f(2.4, 2.8),
    zm = (P.zB + f) / 2;
  P.flatTop = K.flat || (K.flatK && u.chance(K.flatK));
  P.k = h / i;
  P.rh = h;
  P.prof = [
    [P.zB, t],
    [P.zB + i, t + h],
    [zm, t + h + 0.4],
    [f - i, t + h],
    [f, t],
  ];
  P.ridge = P.flatTop ? t : t + h + 0.4;
  P.zR = zm;
  P.fTop = t + P.par;
  P.end = [!!(b.flags & BFLAG.SIDE_L) || gap > 0, !!(b.flags & BFLAG.SIDE_R) || gap > 0];
  P.ts = b.flags & BFLAG.SIDE_L && !(b.flags & BFLAG.SIDE_R) ? -1 : b.flags & BFLAG.SIDE_R ? 1 : u.sign();
  P.tower = K.tower && P.w > 12 && P.yd > 1.45 && (b.flags & 49 ? true : u.chance(K.tower));
  P.life = u.uint();
  return P;
}
function bigFar(P, b) {
  const B = [[0, (P.zF + P.zB) / 2, P.w, P.D, 0, P.fTop]];
  if (!P.flatTop) B.push([0, P.zR, P.w, P.D * 0.7, P.top, P.ridge]);
  if (P.wings.length) {
    const q = P.wings[0],
      e = P.wings[P.wings.length - 1];
    B.push([
      (q.x0 + e.x1) / 2,
      (q.z0 + q.z1) / 2,
      P.wings.length > 1 ? P.w : q.x1 - q.x0,
      q.z1 - q.z0,
      0,
      q.y1 * (P.wings.length > 1 ? 0.75 : 1),
    ]);
  }
  void b;
  return { color: P.wall, roof: P.flatTop ? 0xc3ccd2 : P.slate, fac: FAR.PUNCHED, boxes: B };
}
function bigBuild(b, mb, lod, P, front) {
  const { X, Z, x0, x1, zF, zB, top, fTop, ys, n, trim, K, wall, back } = P,
    r = new Rng(P.life),
    y0 = lod > 1 ? -b.drop : 0,
    mat = P.painted ? M.PLASTER : (P.mat ?? M.BRICK),
    bm = K.backMat ?? (P.painted ? M.PLASTER : M.BRICK),
    fr = zF - 0.25,
    fac = K.fac ?? M.WIN_PUNCHED;
  if (lod > 1) {
    mb.facade(x0, zF, x1, zF, y0, fTop, fac, P.bw, K.fh, wall);
    mb.facade(x1, zB, x0, zB, y0, top, M.WIN_PUNCHED, 3, 3, back);
    mb.use(back, bm).box(x0, y0, zB, x1, top, zF, 'xX');
    mb.use(trim, M.PLASTER).box(x0, top, fr, x1, fTop, zF, 'xXzY');
  } else {
    const sunk = K.shop,
      Hy = P.up && sunk ? -P.H : 0;
    P.stH = Hy;
    const areas = [{ x0: -X, x1: X, z0: zF, z1: Z, kind: sunk ? 'stone' : 'tile' }];
    if (P.gap)
      areas.push(
        { x0: -X, x1: x0, z0: -Z, z1: zF, kind: 'concrete' },
        { x0: x1, x1: X, z0: -Z, z1: zF, kind: 'concrete' },
      );
    P.lot = lotBase(b, mb, lod, {
      rim: false,
      kind: 'brick',
      yards: areas,
      footprint: [{ x0, x1, z0: zB, z1: zF }, ...P.wings],
      front: sunk
        ? { kind: 'sunk', x0, x1, depth: P.yd + 0.8 }
        : { kind: 'auto', x0: P.xs[P.mid] - 1.2, x1: P.xs[P.mid] + 1.2, maxDepth: 1.3 },
    });
    mb.use(wall, mat);
    wallQ(mb, x0, sunk ? ys[1] - 0.12 : 0, x1, fTop, zF);
    mb.use(back, bm).box(x0, 0, zB, x1, top, zF, 'xX');
    wallQ2(mb, x0, x1, 0, top, zB);
    mb.use(wall, mat).box(x0, top, fr, x1, fTop, zF, 'xXz');
    mb.use(trim, M.CONCRETE).box(x0, fTop, fr, x1, fTop + 0.1, zF + 0.05, lod ? 'YZ' : 'xXyYzZ');
  }
  if (P.flatTop) {
    mb.use(0xc3ccd2, M.ROOF_FLAT).box(x0, top, zB, x1, top, fr, 'Y');
    if (lod < 2) {
      strip(
        mb.use(back, bm),
        [
          [x1 - 0.12, fr],
          [x1 - 0.12, zB + 0.12],
          [x0 + 0.12, zB + 0.12],
          [x0 + 0.12, fr],
        ],
        0.24,
        top,
        top + 0.7,
      );
    }
    roofClutter(
      mb,
      x0,
      zB,
      x1,
      fr,
      top,
      new Rng(P.life + 9),
      { density: 0.6, garden: r.chance(0.3), hex: trim, margin: 0.8 },
      lod,
    );
  } else roofExt(mb, x0, x1, P.prof, P.slate, M.ROOF_SHINGLE, [back, bm]);
  for (const W of P.wings) {
    mb.use(back, bm).box(W.x0, y0, W.z0, W.x1, W.y1, W.z1, lod > 1 ? 'xXYz' : 'xXz');
    if (lod > 1) continue;
    mb.use(0xb5c0c8, M.ROOF_FLAT).box(W.x0, W.y1, W.z0, W.x1, W.y1, W.z1, 'Y');
    strip(
      mb.use(back, bm),
      [
        [W.x1 - 0.1, W.z1],
        [W.x1 - 0.1, W.z0 + 0.1],
        [W.x0 + 0.1, W.z0 + 0.1],
        [W.x0 + 0.1, W.z1],
      ],
      0.2,
      W.y1,
      W.y1 + 0.35,
    );
    if (!lod && W.z1 - W.z0 > 5) {
      skylight(mb, (W.x0 + W.x1) / 2, (W.z0 + W.z1) / 2, W.y1, { w: 1.4, d: 2, h: 0.5, kind: 'ridge' }, lod);
    }
  }
  if (lod > 1) {
    if (!P.flatTop)
      for (let i = 0, m = Math.max(1, Math.round(P.w / 7.5)); i <= m; i++) {
        const x = clamp(lerp(x0, x1, i / m), x0 + 0.27, x1 - 0.27);
        stack(mb, x - 0.25, x + 0.25, P.zR - 0.9, P.zR + 0.9, top + 1.6, P.ridge + 1.2, back, 5, lod);
      }
    P.lot = { gates: [] };
    front(hush(mb, lod), P, lod, new Rng(P.life + 5), b);
    return;
  }
  if (!P.flatTop) {
    if (!lod) for (const s of [-1, 1]) upstand(mb, s > 0 ? x1 : x0, s, P.prof, 0.2, 0.28, back, bm);
    const m = Math.max(1, Math.round(P.w / 7.5));
    for (let i = 0; i <= m; i++) {
      const x = clamp(lerp(x0, x1, i / m), x0 + 0.27, x1 - 0.27);
      stack(mb, x - 0.25, x + 0.25, P.zR - 0.9, P.zR + 0.9, top + 1.6, P.ridge + 1.2, back, 5, lod);
    }
    for (const [i, x] of P.xs.entries())
      if (!P.noDorm?.(i))
        dormer(
          mb,
          x,
          top + P.par - 0.35,
          fr - (P.par - 0.35) / P.k,
          Math.min(1.3, P.bw - 1),
          Math.min(1.45, P.rh - P.par - 0.05),
          { k: P.k, kind: P.nb % 4 === 3 ? 'gable' : 'flat', wall: trim, roof: P.slate, over: 0.1 },
          lod,
        );
  }
  // back and sides: plain windows, pipes, courtyard
  const st = { hex: WHITE, lintel: P.painted ? undefined : mixHex(back, 0xc8705a, 0.4) },
    wx = (a, c, step, fn) => {
      const k = Math.max(1, Math.floor((c - a) / step));
      for (let i = 0; i < k; i++) fn(lerp(a, c, (i + 0.5) / k));
    },
    U = (x) => x1 - x,
    main = { x0, x1, z0: zB, z1: zF };
  onSide(mb, main, 'b', () => {
    for (const [a, c] of between(
      x0,
      x1,
      P.wings.map((W) => [(W.x0 + W.x1) / 2, (W.x1 - W.x0) / 2]),
    ))
      if (c - a > 1.6) {
        wx(a, c, 2.6, (x) => {
          for (let i = 0; i < n; i++) winB(mb, U(x), ys[i] + 0.9, 0, 1.1, 1.4, st, lod);
        });
        if (c - a > 2.4) pipeRun(mb, U(c - 0.55), 0.1, top - 0.2, 0, { hex: IRON }, lod);
      }
  });
  for (const W of P.wings) {
    for (const s of ['l', 'r']) {
      const free =
        s === 'l'
          ? W.x0 - (P.wings.filter((q) => q.x1 < W.x0 - 0.1).pop()?.x1 ?? (W.x0 - x0 > 1.6 ? x0 : P.gap ? -X + 0 : 1e9))
          : (P.wings.find((q) => q.x0 > W.x1 + 0.1)?.x0 ?? (x1 - W.x1 > 1.6 ? x1 : P.gap ? X : -1e9)) - W.x1;
      if (free > 1)
        onSide(mb, W, s, (q) =>
          wx(0.4, q - 0.4, 3.1, (x) => {
            for (let i = 0; i < n; i++) if (ys[i] + 2.4 < W.y1) winB(mb, x, ys[i] + 0.9, 0, 1, 1.35, st, lod);
          }),
        );
    }
    onSide(mb, W, 'b', (q) =>
      wx(0.3, q - 0.3, 2.4, (x) => {
        for (let i = 0; i < n; i++) if (ys[i] + 2.4 < W.y1) winB(mb, x, ys[i] + 0.9, 0, 1.1, 1.4, st, lod);
      }),
    );
  }
  P.end.forEach((on, k) => {
    if (on)
      onSide(mb, main, k ? 'r' : 'l', (q) =>
        wx(1, q - (k ? 1 : 1), 3.2, (x) => {
          for (let i = K.shop ? 1 : 0; i < n; i++)
            if (!P.tower || Math.abs(x - (k ? 0 : q)) > 2) winB(mb, x, ys[i] + 0.9, 0, 1.1, 1.45, st, lod);
        }),
      );
  });
  if (!lod) {
    const zb = -Z + 0.17;
    if (P.gd > 1.6) {
      fence(
        mb,
        [
          [X - 0.17, P.wings.some((W) => W.x1 > X - 0.4) ? Math.min(...P.wings.map((W) => W.z0)) : zB],
          [X - 0.17, zb],
          [-X + 0.17, zb],
          [-X + 0.17, P.wings.some((W) => W.x0 < -X + 0.4) ? Math.min(...P.wings.map((W) => W.z0)) : zB],
        ],
        0,
        { kind: 'brick', h: 2, hex: back, piers: false },
        lod,
      );
      const zw = P.wings.length ? P.wings[0].z0 : zB,
        L1 = zw - zb;
      for (let i = 0; i < Math.min(4, P.w / 4); i++)
        if (L1 > 1.3) wheelie(mb, x0 + 1.2 + i * 0.75, 0, zb + 0.75, i % 2 ? 0x5b8a68 : 0x55657e, lod);
      if (L1 > 2.6 && P.w > 9) {
        plantBed(mb, x1 - 5, zb + 0.4, x1 - 0.8, zb + 1.5, 0, { hedge: true }, r, lod);
      }
    }
  }
  front(mb, P, lod, new Rng(P.life + 5), b);
}
function big(spec, K, front) {
  L.push({
    style: 'london',
    floorH: K.fh,
    inner: false,
    ...spec,
    build(b, mb, lod, rng) {
      bigBuild(b, mb, lod, bigPlan(b, rng, K), front);
    },
    far(b, rng) {
      return bigFar(bigPlan(b, rng, K), b);
    },
  });
}
/** Round corner turret with a pointed roof or a dome, windows all round its street half. */
function turret(mb, x, z, y0, y1, R, ys, P, lod, { dome = false, hex = P.wall, mat = M.BRICK, roof = P.slate } = {}) {
  if (lod > 1) y0 = -mb.lot.drop;
  const seg = lod > 1 ? 6 : lod ? 8 : 16;
  mb.use(hex, mat).cyl(x, y0, z, R, y1 - y0, seg, { cap: false });
  mb.use(P.trim, M.PLASTER).cyl(x, y1, z, R + 0.16, 0.24, seg, { capBottom: !lod });
  mb.use(roof, dome ? M.METAL_PANEL : M.ROOF_SHINGLE);
  const t = y1 + 0.24;
  if (dome) {
    mb.sphere(x, t, z, R, seg, lod ? 3 : 6, { half: true, sy: 1.15 });
    if (!lod) {
      mb.use(P.trim, M.PLASTER).cyl(x, t + R * 1.1, z, 0.3, 0.7, 8, { r1: 0.24 });
      mb.use(roof, M.PLAIN).cyl(x, t + R * 1.1 + 0.7, z, 0.3, 0.5, 8, { r1: 0.02, cap: false });
    }
  } else {
    mb.cyl(x, t, z, R + 0.05, R * 2.1, seg, { r1: 0.02, cap: false });
    if (!lod)
      mb.use(0xe6c67a, M.PLAIN)
        .cyl(x, t + R * 2.05, z, 0.035, 0.9, 5)
        .sphere(x, t + R * 2.05 + 0.55, z, 0.1, 6, 4);
  }
  for (let f = 0; f < ys.length - 1; f++) {
    for (const e of [-0.62, 0, 0.62])
      at(mb, x, 0, z, e + (P.ts > 0 ? 0.62 : -0.62) * 0.6, () =>
        win(
          mb,
          0,
          ys[f] + 0.85,
          R * 0.985,
          Math.min(0.85, R * 0.5),
          Math.min(1.7, ys[f + 1] - ys[f] - 1.2),
          { hex: WHITE },
          lod,
        ),
      );
    if (!lod && f) mb.use(P.trim, M.PLASTER).cyl(x, ys[f] - 0.04, z, R + 0.07, 0.2, seg, { capBottom: true });
  }
}
/** Stripes of another colour between openings. */
const stripes = (mb, segs, y0, y1, z, hex, lod, step = 0.5) => {
  if (lod) return;
  mb.use(hex, M.PLASTER);
  for (let y = y0; y < y1 - 0.15; y += step)
    for (const [a, b] of segs) if (b - a > 0.1) mb.box(a, y, z, b, y + 0.17, z + 0.03, 'yYZ');
};

big(
  {
    id: 'london_mansion',
    zh: '条纹红砖公寓大楼',
    zones: { RES_MID: 1, MIXED: 1, COMMERCIAL: 0.4, RES_HIGH: 1 },
    w: [12.5, 34],
    d: [13, 36],
    floors: [4, 7],
  },
  {
    styles: ['banded', 'gabled', 'banded'],
    wall: (u) => pal(u, RED),
    raise: [0.36, 0.54],
    n: [4, 7],
    fh: 3.1,
    yd: [1.6, 2.4],
    tower: 0.45,
    flatK: 0,
  },
  (mb, P, lod, r) => {
    const { x0, x1, zF, ys, n, top, xs, bw, mid, trim, Y0, Z } = P,
      tx = P.ts > 0 ? x1 - 1.55 : x0 + 1.55,
      inT = (x, w = 0) => P.tower && Math.abs(x - tx) < 1.5 + w,
      isBay = (i) => Math.abs(i - mid) % 2 === 1 && !inT(xs[i], 1.3),
      ww = Math.min(1.35, bw - 1.1),
      S = {
        hex: WHITE,
        nx: 2,
        ny: n > 5 ? 1 : 2,
        trim: P.style === 'gabled' ? undefined : trim,
        lintel: trim,
        key: n < 6,
      },
      dx = xs[mid],
      bwn = Math.min(2.7, bw - 0.3),
      h = top - 0.95;
    for (const [i, x] of xs.entries()) {
      if (isBay(i)) {
        bayWindow(
          loud(mb),
          x,
          0,
          zF,
          bwn,
          h,
          {
            far: true,
            kind: 'canted',
            d: 0.72,
            ny: n > 5 ? 1 : 2,
            floors: n,
            wall: P.wall,
            mat: M.BRICK,
            roof: P.slate,
            sill: 1.05,
            bottom: false,
          },
          lod,
        );
        if (!lod)
          for (let f = 1; f < n; f++) {
            const y = (h * f) / n;
            sweep(
              mb.use(trim, M.PLASTER),
              [
                [x - bwn / 2, zF],
                [x - bwn / 2 + 0.7, zF + 0.72],
                [x + bwn / 2 - 0.7, zF + 0.72],
                [x + bwn / 2, zF],
              ],
              [
                [0, 0.1],
                [0.05, 0.1],
                [0.05, -0.1],
                [0, -0.1],
              ],
              { y, caps: false },
            );
          }
      } else if (!inT(x, ww / 2 + 0.3))
        for (let f = i === mid ? 1 : 0; f < n; f++)
          win(
            mb,
            x,
            ys[f] + 0.85,
            zF,
            ww,
            1.65,
            { ...S, flowers: (P.life >> ((i + f * 3) % 28)) % 9 === 0 ? 0xf2a9c0 : undefined },
            lod,
          );
    }
    const D = doorSteps(mb, dx - 1.15, dx + 1.15, zF, 0, Y0, 0.9, lod);
    mb.use(trim, M.PLASTER);
    for (const s of [-1, 1]) mb.box(dx + s * 1 - 0.16, Y0, zF, dx + s * 1 + 0.16, Y0 + 2.95, zF + 0.4, 'xXZ');
    mb.box(dx - 1.26, Y0 + 2.95, zF, dx + 1.26, Y0 + 3.2, zF + 0.52, 'xXyYZ');
    door(mb, dx, Y0, zF, 1.4, 2.15, { kind: 'double', hex: 0x6a4a3e }, lod);
    if (!lod) pane(mb, dx - 0.7, Y0 + 2.3, dx + 0.7, Y0 + 2.8, zF + 0.05, 0xf6e9c4);
    for (const s of [-1, 1]) lampWall(mb, dx + s * 1, Y0 + 2, zF + 0.4, 'box', {}, lod);
    const open = (r0) =>
        xs
          .map((x, i) => [x, i === mid ? (r0 ? ww / 2 + 0.46 : 1.3) : isBay(i) ? bwn / 2 + 0.04 : ww / 2 + 0.24])
          .concat(P.tower ? [[tx, 1.5]] : []),
      all = between(x0, x1, P.tower ? [[tx, 1.42]] : []);
    stripes(mb, between(x0, x1, open(0)), Y0 + 0.3, ys[1] - 0.2, zF, trim, lod, 0.42);
    if (P.style === 'banded')
      for (let f = 1; f < n; f++) stripes(mb, between(x0, x1, open(1)), ys[f] + 0.7, ys[f] + 2.7, zF, trim, lod, 0.84);
    if (!lod)
      for (let f = 1; f < n; f++)
        for (const [a, c] of between(
          x0,
          x1,
          xs.map((x, i) => [x, isBay(i) ? bwn / 2 + 0.07 : 0]).concat(P.tower ? [[tx, 1.42]] : []),
        ))
          if (c - a > 0.05) course(mb, a, c, ys[f] + 0.12, zF, 0.18, 0.08, trim, M.PLASTER, 'yYZ');
    for (const [a, c] of all) cornice(mb, a, c, top + 0.12, zF, trim, lod, { mod: 1.1 });
    if (n > 2 && bw > 2.2)
      balcony(
        mb,
        dx - ww / 2 - 0.34,
        dx + ww / 2 + 0.34,
        zF,
        ys[1] + 0.42,
        { depth: 0.8, rail: 'bars', hex: IRON, slab: trim },
        lod,
      );
    if (P.style === 'gabled')
      for (const [i, x] of xs.entries())
        if (isBay(i)) {
          const G = GABLES.ogee(Math.min(bw, 3.2), 2.9).map(([a, c]) => [a + x, c + P.fTop + 0.1]);
          mb.use(P.wall, M.BRICK);
          plate(mb, G, zF - 0.24, zF - 0.0, { edge: false });
          if (!lod) {
            mb.use(trim, M.CONCRETE);
            for (let j = 1; j < G.length - 1; j++) {
              const a = G[j],
                c = G[j + 1];
              if (Math.hypot(a[0] - c[0], a[1] - c[1]) > 0.02)
                mb.quad([...a, zF], [...a, zF - 0.24], [...c, zF - 0.24], [...c, zF]);
            }
            windowGeo(mb, x, P.fTop + 0.6, zF, 0.8, 0.8, { kind: 'round', hex: WHITE }, lod);
          }
        }
    if (P.tower) turret(loud(mb), tx, zF - 0.1, 0, top + 1.1, 1.42, ys, P, lod);
    if (!lod) {
      const G = streetGaps(P, 1.2).map((g, i) => (i ? g : [dx, 1.2]));
      for (const [a, c] of between(-P.X, P.X, G))
        if (c - a > 0.5) {
          areaRail(
            mb,
            [
              [a + 0.02, Z - 0.12],
              [c - 0.02, Z - 0.12],
            ],
            0,
            lod,
            { step: 0.5 },
          );
        }
      void D;
    }
  },
);
const FLAGS = [
  [0xe5522f, 0xf8f4ea],
  [0x3f7f86, 0xf8f4ea],
  [0x34507c, 0xf2c33c],
];
function flagPole(mb, x, y, z, c, lod) {
  if (lod) return;
  mb.use(0xf4f4f0, M.PLAIN);
  beam(mb, [x, y, z], [x, y + 1.7, z + 0.62], 0.05, 0.05);
  mb.use(0xe6c67a, M.PLAIN).sphere(x, y + 1.76, z + 0.64, 0.07, 6, 4);
  const P = (t, d) => [x, y + 0.75 + t * 0.9 - d, z + 0.3 + t * 0.33];
  for (const [k, h] of [
    [0, c[0]],
    [1, c[1]],
  ]) {
    mb.use(h, M.PLAIN);
    const a = P(k * 0.5, 0),
      e = P(k * 0.5 + 0.5, 0),
      q = [
        [a[0] + 0.05, a[1] - 0.75, a[2]],
        [e[0] + 0.05, e[1] - 0.75, e[2]],
        [e[0], e[1], e[2]],
        [a[0], a[1], a[2]],
      ];
    mb.quad(...q);
    mb.quad(...q.reverse());
  }
}
big(
  {
    id: 'london_hotel',
    zh: '白色联排酒店',
    zones: { MIXED: 0.45, COMMERCIAL: 0.6, RES_MID: 0.16, RES_HIGH: 0.4 },
    w: [9, 32],
    d: [13, 36],
    floors: [4, 6],
    int: [0.35, 1],
  },
  {
    styles: ['blue', 'green', 'red'],
    wall: (u, P) => ((P.painted = true), pal(u, STUCCO, 0.012)),
    back: (u) => pal(u, [...STOCK, 0xf0ebde]),
    backMat: M.BRICK,
    raise: [0.36, 0.54],
    n: [4, 6],
    f0: 3.7,
    fh: 3.1,
    yd: [2.1, 2.7],
    tower: 0,
  },
  (mb, P, lod, r) => {
    const { x0, x1, zF, ys, n, top, xs, bw, mid, trim, Y0, Z } = P,
      C = { blue: 0x34507c, green: 0x2f6a58, red: 0x9c3a3a }[P.style],
      ww = Math.min(1.3, bw - 1.05),
      dx = xs[mid],
      pw = Math.min(P.w - 0.6, P.nb > 5 ? bw * 3 : Math.max(2.5, 2 * (bw - ww / 2 - 0.36))),
      pd = 1.35,
      yP = ys[1] - 0.1,
      D = doorSteps(mb, dx - pw / 2 + 0.05, dx + pw / 2 - 0.05, zF, 0, Y0, pd + 0.05, lod, 0xe9e6dc),
      nc = P.nb > 5 ? 4 : 2;
    for (let i = 0; i < nc; i++)
      column(
        mb,
        lerp(dx - pw / 2 + 0.26, dx + pw / 2 - 0.26, i / (nc - 1)),
        zF + pd - 0.24,
        Y0,
        yP - 0.62,
        0.17,
        trim,
        lod,
      );
    if (lod < 2) mb.use(trim, M.PLASTER).box(dx - pw / 2, yP - 0.62, zF, dx + pw / 2, yP - 0.13, zF + pd, 'xXyZ');
    loud(mb)
      .use(trim, M.PLASTER)
      .box(dx - pw / 2 - 0.1, yP - (lod > 1 ? 0.62 : 0.13), zF, dx + pw / 2 + 0.1, yP, zF + pd + 0.1, 'xXyYZ');
    mb.sign('h', 76, dx, yP - 0.38, zF + pd + (lod ? 0.1 : 0.03), 1.76, 0.44);
    areaRail(
      mb,
      [
        [dx - pw / 2 + 0.05, zF + 0.03],
        [dx - pw / 2 + 0.05, zF + pd],
        [dx + pw / 2 - 0.05, zF + pd],
        [dx + pw / 2 - 0.05, zF + 0.03],
      ],
      yP,
      lod,
      { kerb: false, h: 0.95, step: 0.22 },
    );
    door(mb, dx, Y0, zF, 1.5, 2.25, { kind: 'double', hex: C, glass: 0xf6e9c4 }, lod);
    if (!lod) pane(mb, dx - 0.75, Y0 + 2.4, dx + 0.75, Y0 + 2.85, zF + 0.05, 0xf6e9c4);
    for (const s of [-1, 1]) {
      topiary(mb, dx + s * (pw > 3 ? 1.12 : 1.02), Y0, zF + 0.35, lod, true, 0.95);
      lantern(mb, dx + s * (pw / 2 - 0.7), yP - 0.66, zF + 0.65, 0.15, { hex: 0xffe9b8 }, lod);
    }
    const gx = xs.filter((_, i) => i !== mid),
      out = (x) => Math.abs(x - dx) > pw / 2 + ww / 2 + 0.25;
    for (const x of gx) {
      win(mb, x, Y0 + 0.75, zF, ww + 0.1, 2, { hex: WHITE, ny: 2 }, lod);
      if (!lod && out(x))
        awning(mb, x - ww / 2 - 0.2, x + ww / 2 + 0.2, Y0 + 3.02, zF + 0.01, {
          kind: 'barrel',
          depth: 0.75,
          drop: 0.55,
          hex: C,
          stripes: false,
          valance: 0.12,
          rods: false,
        });
    }
    rustic(
      mb,
      between(x0, x1, [[dx, 0.95], ...gx.map((x) => [x, ww / 2 + 0.28])]),
      Y0 + 0.05,
      yP - 0.62,
      zF,
      P.wall,
      lod,
    );
    for (let f = 1; f < n; f++)
      for (const x of xs)
        win(
          mb,
          x,
          ys[f] + (f === 1 ? 0.3 : 0.75),
          zF,
          ww,
          f === 1 ? 2.1 : 1.6,
          {
            hex: WHITE,
            trim,
            hood: f === 1 ? 'eyebrow' : undefined,
            flowers: f === 2 || (f === 1 && Math.abs(x - dx) > pw / 2 + 0.6) ? 0xe5522f : undefined,
          },
          lod,
        );
    course(mb, x0, x1, ys[2] + 0.02, zF, 0.18, 0.09, trim);
    if (n > 4) course(mb, x0, x1, ys[n - 1] + 0.06, zF, 0.2, 0.12, trim);
    cornice(mb, x0, x1, top + 0.12, zF, trim, lod);
    for (let i = 0; i < P.nb; i++)
      if (i !== mid && i % 2 === P.mid % 2)
        flagPole(mb, xs[i] + bw / 2 - 0.02, ys[2] + 0.45, zF + 0.05, FLAGS[(P.life + i) % 3], lod);
    const g = streetGaps(P, pw / 2 + 0.05);
    for (const [a, c] of between(-P.X, P.X, g))
      if (c - a > 0.5) {
        areaRail(
          mb,
          [
            [a + 0.02, Z - 0.12],
            [c - 0.02, Z - 0.12],
          ],
          0,
          lod,
          { step: 0.22 },
        );
        if (!lod) for (let x = a + 0.6; x < c - 0.4; x += 1.1) topiary(mb, x, 0, Z - 0.62, lod, false, 0.85);
      }
    void D;
    void r;
  },
);
big(
  {
    id: 'london_stone',
    zh: '石砌拱廊商业楼',
    zones: { MIXED: 0.8, COMMERCIAL: 1.6, RES_MID: 0.05 },
    w: [9.5, 34],
    d: [12, 36],
    floors: [4, 7],
  },
  {
    styles: ['arch', 'arch', 'order'],
    wall: (u, P) => ((P.mat = u.chance(0.7) ? M.STONE : M.BRICK), P.mat === M.STONE ? pal(u, STONE) : pal(u, RED)),
    back: (u) => pal(u, STOCK),
    backMat: M.BRICK,
    shop: true,
    raise: [0],
    n: [4, 7],
    f0: 4.4,
    fh: 3.3,
    yd: [0.4, 1.1],
    tower: 0.6,
    flatK: 0.3,
    bay: 3.2,
    par: 0.95,
  },
  (mb, P, lod, r) => {
    const { x0, x1, zF, ys, n, top, xs, bw, mid, trim } = P,
      tw = P.tower,
      R = 1.55,
      tx = P.ts > 0 ? x1 - R - 0.05 : x0 + R + 0.05,
      st = P.stH,
      sh = ys[1] - 0.12,
      inT = (x, w) => tw && Math.abs(x - tx) < R + w,
      t = P.u.pick(TRADES),
      C = P.u.pick(TIMBER),
      pr = 0.3,
      bank = r.chance(0.35);
    // ground floor: piers with glazing between them
    if (lod) mb.facade(x0, zF, x1, zF, st, sh, M.STORE_GLASS, bw, sh - st, trim);
    else {
      const pier = (a, c, f) => mb.use(trim, M.STONE).box(a, st, zF - 0.32, c, sh, zF, f);
      for (let i = 0; i < P.nb; i++) {
        const a = x0 + i * bw,
          c = a + bw,
          dr = i === mid;
        pier(a, a + pr, 'XZ');
        pier(c - pr, c, 'xZ');
        const y1 = sh - 0.75,
          A = a + pr,
          B = c - pr;
        mb.use(trim, M.STONE);
        wallQ(mb, A, y1, B, sh, zF);
        mb.box(A, y1, zF - 0.3, B, y1, zF, 'y');
        if (dr) {
          mb.use(C, M.PLAIN);
          wallQ(mb, A, st, B, y1, zF - 0.3);
          door(mb, xs[i], st, zF - 0.3, Math.min(1.7, B - A - 0.3), 2.3, {
            kind: 'double',
            hex: 0x55657e,
            glass: 'store',
          });
          if (y1 - st > 2.75) pane(mb, xs[i] - 0.85, st + 2.45, xs[i] + 0.85, y1 - 0.08, zF - 0.26, 0xf6e9c4);
        } else {
          mb.use(C, M.PLAIN);
          wallQ(mb, A, st, B, st + 0.5, zF - 0.28);
          mb.box(A, st + 0.5, zF - 0.3, B, st + 0.5, zF - 0.28, 'Y');
          sash(mb, A, st + 0.5, B, y1, zF - 0.3, { nx: 2, ny: 1, hex: C, glass: bank ? undefined : 'display' });
          if ((P.life >> i) % 3 && !bank && !inT(xs[i], bw / 2))
            awning(mb, A, B, y1 - 0.02, zF, {
              depth: Math.min(0.95, P.yd + 0.55),
              drop: 0.45,
              hex: C,
              stripes: P.life % 2 === 0,
            });
        }
      }
    }
    const bx = clamp(xs[mid], x0 + 2, x1 - 2);
    fasciaSign(mb, bx, sh - 0.62, zF, Math.min(3, P.w - 1), 0.56, { slot: bank ? 71 : t.h, hex: C, d: 0.12 }, r, lod);
    course(mb, x0, x1, sh, zF, 0.26, 0.3, trim, M.STONE);
    const ww = bw - 1.25,
      S = { hex: 0x55657e, nx: ww > 1.4 ? 3 : 2, ny: 3, trim };
    for (const [i, x] of xs.entries())
      if (!inT(x, ww / 2 + 0.25))
        for (let f = 1; f < n; f++) {
          if (f === n - 1 && P.style === 'arch' && !lod)
            windowGeo(mb, x, ys[f] + 0.8, zF, ww, 1.9, { kind: 'arch', hex: 0x55657e, trim }, lod);
          else
            win(
              mb,
              x,
              ys[f] + 0.75,
              zF,
              ww,
              1.9,
              { ...S, hood: f === 1 && i % 2 === 0 ? 'gable' : f === 1 ? 'eyebrow' : undefined },
              lod,
            );
        }
    for (let i = 0; i <= P.nb; i++) {
      const x = clamp(x0 + i * bw, x0 + 0.26, x1 - 0.26);
      if (inT(x, 0.25)) continue;
      mb.use(trim, M.STONE).box(x - 0.2, sh + 0.26, zF, x + 0.2, top - 0.62, zF + 0.15, 'xXZ');
      if (!lod) mb.box(x - 0.25, top - 0.62, zF, x + 0.25, top - 0.4, zF + 0.24, 'xXyZ');
    }
    for (const [a, c] of between(x0, x1, tw ? [[tx, R - 0.02]] : [])) {
      cornice(mb, a, c, top + 0.15, zF, trim, lod, { d: 0.5, h: 0.5, mod: 0.6 });
    }
    if (tw)
      turret(mb, tx, zF - R + 0.25, ys[1] + 0.35, top + 1.6, R, ys.slice(1), { ...P, ts: P.ts }, lod, {
        dome: true,
        hex: P.wall,
        mat: P.mat,
        roof: 0x8fbfb0,
      });
  },
);
// 1930s flats: white render, long windows, round corners, a glazed stair tower with a fin
L.push({
  id: 'london_deco',
  zh: '装饰艺术风公寓',
  style: 'london',
  zones: { RES_MID: 0.35, MIXED: 0.6, COMMERCIAL: 0.25, RES_HIGH: 0.6 },
  w: [13, 34],
  d: [13, 36],
  floors: [4, 8],
  floorH: 3,
  inner: false,
  ...(() => {
    const plan = (b, r) => {
      const { X, Z, up, H } = geo(b),
        u = new Rng(r.uint()),
        wall = pal(u, [0xf6f2e8, 0xf3ece0, 0xf5efe2, 0xeef0ea]),
        acc = pal(u, [0x7fb6a6, 0x6fa6c8, 0xd98b66, 0xe0b45c, 0x8fa6c2]),
        n = b.floors,
        g = b.w > 18 ? 1.1 : 0.2,
        yd = clamp(b.d * 0.16, 2.2, 4.5),
        Y0 = up ? 0.17 : 0.36,
        rest = b.d - yd,
        D = clamp(rest > 16 ? rest * 0.66 : rest - 1.2, 7, 15),
        q = { x0: -X + g, x1: X - g, z0: Z - yd - D, z1: Z - yd },
        R = Math.min(3.2, D * 0.35, (q.x1 - q.x0) * 0.22),
        T = Math.min(3.6, (q.x1 - q.x0) * 0.22),
        tx = u.pick([0, 0, 1, -1]) * (X - g - R - T / 2 - 0.6) * 0.5;
      return {
        X,
        Z,
        H,
        up,
        u,
        wall,
        acc,
        n,
        q,
        R,
        T,
        tx,
        yd,
        Y0,
        top: Y0 + n * 3,
        brick: u.chance(0.35) ? pal(u, RED) : null,
        life: u.uint(),
      };
    };
    return {
      far: (b, r) => {
        const P = plan(b, r),
          q = P.q,
          w = q.x1 - q.x0;
        return {
          color: P.wall,
          roof: 0xc3ccd2,
          fac: FAR.RIBBON,
          boxes: [
            [0, (q.z0 + q.z1) / 2, w, q.z1 - q.z0, 0, P.top + 0.9],
            [P.tx, q.z1 - 1, P.T, 4, 0, P.top + 3.2],
          ],
        };
      },
      build(b, mb, lod, rng) {
        const P = plan(b, rng),
          { X, Z, q, R, T, tx, n, top, Y0, wall, acc } = P,
          y0 = lod > 1 ? -b.drop : 0,
          seg = lod ? 3 : 7,
          r = new Rng(P.life),
          pts = [];
        pts.push([q.x0, q.z0]);
        for (let i = 0; i <= seg; i++) {
          const a = Math.PI - (i / seg) * HALF;
          pts.push([q.x0 + R + Math.cos(a) * R, q.z1 - R + Math.sin(a) * R]);
        }
        for (let i = 0; i <= seg; i++) {
          const a = HALF - (i / seg) * HALF;
          pts.push([q.x1 - R + Math.cos(a) * R, q.z1 - R + Math.sin(a) * R]);
        }
        pts.push([q.x1, q.z0]);
        const t = { x0: tx - T / 2, x1: tx + T / 2, z0: q.z1 - 2.6, z1: q.z1 + 0.9 };
        if (lod < 2)
          P.lot = lotBase(b, mb, lod, {
            rim: false,
            kind: 'stone',
            yards: [
              { x0: -X, x1: X, z0: q.z1 - R, z1: Z, kind: 'grass' },
              { x0: tx - 1.3, x1: tx + 1.3, z0: q.z1, z1: Z, kind: 'stone' },
            ],
            front: { kind: 'auto', x0: tx - 1.2, x1: tx + 1.2, maxDepth: 1.3 },
          }); // the slab goes on under the house: round corners
        const wl = (u0, u1, h0, h1, out, hex) =>
          sweep(
            mb.use(hex, P.brick && hex !== wall ? M.BRICK : M.PLASTER),
            pts.slice(0),
            [
              [-0.05, h1],
              [out, h1],
              [out, h0],
              [-0.05, h0],
            ],
            { closed: false, caps: false },
          );
        void wl;
        const f = (x) => x;
        // walls: bands of render between long windows (pattern), solid back
        const pl = pts.slice().reverse();
        mb.use(wall, M.PLASTER).prism(pts, y0, Y0 + 0.02, { top: false });
        mb.use(wall).prism(pts, Y0 + 0.02, top, { sideMat: M.WIN_RIBBON, bay: 3.1, floorH: 3, top: false });
        void pl;
        void f;
        parapet(mb, pts.slice().reverse(), top, { kind: 'coping', h: 0.9, hex: wall }, lod);
        if (lod > 1) {
          mb.use(P.brick ?? wall, M.PLASTER).box(t.x0, y0, t.z0, t.x1, top + 3.2, t.z1, 'xXzYZ');
          mb = hush(mb, lod);
          P.lot = { gates: [] };
        }
        // thin sills running round the front
        if (!lod) {
          mb.use(acc, M.PLAIN);
          const F = pts.slice(1, -1);
          for (let i = 0; i <= n; i++)
            for (const side of [
              F.filter(([x]) => x < t.x0).concat([[t.x0, q.z1]]),
              [[t.x1, q.z1]].concat(F.filter(([x]) => x > t.x1)),
            ])
              if (side.length > 1)
                sweep(
                  mb,
                  side,
                  [
                    [0, 0.1],
                    [0.12, 0.1],
                    [0.12, 0],
                    [0, 0],
                  ],
                  { y: Y0 + 0.02 + i * 3 - (i === n ? 0.16 : 0.05) },
                );
        }
        // stair tower
        const bh = P.brick ?? wall,
          H = top + 3.1;
        mb.use(bh, P.brick ? M.BRICK : M.PLASTER)
          .box(t.x0, 0, q.z1, t.x1, top, t.z1, 'xX')
          .box(t.x0, top, t.z0, t.x1, H, t.z1, 'xXzY');
        if (lod) {
          mb.box(t.x0, 0, t.z1, t.x1, H, t.z1, 'Z');
          pane(mb, tx - T * 0.28, Y0 + 3.4, tx + T * 0.28, top + 1, t.z1 + 0.1);
        } else {
          const gw = T * 0.29,
            yb = Y0 + 3.35,
            yt = top + 1.5;
          mb.box(t.x0, 0, t.z1, tx - gw, H, t.z1, 'Z')
            .box(tx + gw, 0, t.z1, t.x1, H, t.z1, 'Z')
            .box(tx - gw, yt, t.z1, tx + gw, H, t.z1, 'Z')
            .box(tx - gw, 0, t.z1, tx + gw, yb, t.z1, 'Z');
          sash(mb, tx - gw, yb, tx + gw, yt, t.z1, { nx: 3, ny: n * 2, hex: 0x55657e, rec: 0.12 });
          mb.use(acc, M.PLASTER).box(tx - 0.12, yt + 0.25, t.z1, tx + 0.12, H + 1.5, t.z1 + 0.35, 'xXyYZ');
          mb.box(tx - 0.12, H, t.z1 - 0.9, tx + 0.12, H + 1.5, t.z1, 'xXzY');
          doorSteps(mb, tx - 1.1, tx + 1.1, t.z1, 0, Y0, 0.75, lod);
          door(mb, tx, Y0, t.z1, 1.6, 2.2, { kind: 'double', hex: acc }, lod);
          mb.use(wall, M.PLASTER).box(t.x0 + 0.06, Y0 + 2.62, t.z1, t.x1 - 0.06, Y0 + 2.84, t.z1 + 1.1, 'xXyYZ');
          mb.use(acc, M.PLAIN).box(t.x0, Y0 + 2.84, t.z1, t.x1, Y0 + 2.93, t.z1 + 1.16, 'xXyYZ');
          for (const s of [-1, 1]) lampWall(mb, tx + s * 1.12, Y0 + 1.9, t.z1, 'globe', {}, lod);
        }
        const bays = [
          [q.x0 + R + 0.2, t.x0 - 0.4],
          [t.x1 + 0.4, q.x1 - R - 0.2],
        ];
        for (const [a, c] of bays)
          if (c - a > 2) {
            const w = Math.min(c - a, 5.2),
              m = P.life % 2 ? a + w / 2 : c - w / 2;
            for (let i = 1; i < n; i++)
              balcony(
                loud(mb),
                m - w / 2,
                m + w / 2,
                q.z1 + 0.12,
                Y0 + i * 3 + 0.14,
                {
                  far: true,
                  depth: 1.05,
                  rail: i % 2 || P.life % 3 ? 'pipe' : 'wall',
                  hex: P.life % 3 ? 0xf4f4f0 : wall,
                  slab: wall,
                  h: 1.05,
                  curve: w > 2.6,
                },
                lod,
              );
          }
        roofClutter(
          mb,
          q.x0,
          q.z0,
          q.x1,
          t.z0 - 0.3,
          top,
          new Rng(P.life + 3),
          { density: 0.5, garden: P.life % 2 === 0, hex: wall, margin: 1 },
          lod,
        );
        if (lod) return;
        const S = streetGapsOf(P.lot, tx, 1.3),
          zs = Z - 0.35;
        for (const [a, c] of between(-X, X, S))
          if (c - a > 0.8) mb.use(wall, M.PLASTER).box(a + 0.02, 0, Z - 0.26, c - 0.02, 0.62, Z - 0.02, 'xXYzZ');
        for (const s of [-1, 1]) {
          const x = s * (X - 1.6);
          if (P.yd > 2.6 && Math.abs(x - tx) > 2.6)
            yardTree(mb, x, 0, q.z1 + Math.min(1.6, P.yd * 0.45), 2.6, { kind: 'round' }, r, lod);
        }
        void zs;
        const zb = -Z + 0.2;
        if (q.z0 - zb > 0.9) {
          fence(
            mb,
            [
              [X - 0.17, q.z0 - 0.2],
              [X - 0.17, zb],
              [-X + 0.17, zb],
              [-X + 0.17, q.z0 - 0.2],
            ],
            0,
            { kind: 'brick', h: 1.8, hex: RED[1], piers: false },
            lod,
          );
          if (q.z0 - zb > 5.8 && X > 5)
            parkedCars(mb, -X + 1.2, X - 3.4, zb + 0.4, 0, { depth: 4.8, fill: 0.6 }, r, lod);
          else
            for (let i = 0; i < 3; i++) if (q.z0 - zb > 1.5) wheelie(mb, -X + 1 + i * 0.8, 0, zb + 0.75, 0x5b8a68, lod);
        }
      },
    };
  })(),
});
const streetGapsOf = (lot, x, half) => [[x, half], ...lot.gates.map(([a, c]) => [(a + c) / 2, (c - a) / 2 + 0.06])];

// ================================================================================================ villas
L.push({
  id: 'london_villa',
  zh: '意式灰泥双拼别墅',
  style: 'london',
  zones: { RES_MID: 0.55, MIXED: 0.2, RES_HIGH: 0.4 },
  w: [7.5, 24],
  d: [11.5, 36],
  floors: [2, 4],
  floorH: 3.2,
  inner: undefined,
  ...(() => {
    const plan = (b, r) => {
      const { X, Z, H, up } = geo(b),
        u = new Rng(r.uint()),
        st = u.pick(['stucco', 'brick', 'pastel', 'stucco']),
        wall = st === 'stucco' ? pal(u, STUCCO, 0.015) : st === 'pastel' ? pal(u, PASTEL) : pal(u, STOCK),
        g = b.w > 9.5 ? clamp(b.w * u.f(0.09, 0.14), 0.75, 3.2) : 0.35,
        yd = clamp(b.d * u.f(0.17, 0.22), 2.4, 6),
        W = Math.min(b.w - 2 * g, 17),
        D = clamp(b.d * 0.5, 6.2, 12),
        pair = W > 9.2,
        zF = Z - yd,
        n = b.floors,
        Y0 = up ? 0.34 : 0.72,
        ys = [Y0];
      for (let i = 0; i < n; i++) ys.push(ys[i] + [3.4, 3.2, 2.8, 2.6][i]);
      const top = ys[n];
      return {
        X,
        Z,
        H,
        up,
        u,
        st,
        wall,
        painted: st !== 'brick',
        trim: pal(u, [0xf6f3ea, 0xf4efe2], 0.01),
        slate: pal(u, SLATE),
        W,
        D,
        pair,
        zF,
        zB: Math.max(zF - D, -Z + 0.5),
        n,
        ys,
        Y0,
        top,
        rise: Math.min(W, D) * 0.24,
        life: u.uint(),
        yd,
      };
    };
    return {
      far: (b, r) => {
        const P = plan(b, r);
        return {
          color: P.wall,
          roof: P.slate,
          fac: FAR.HOUSE,
          boxes: [
            [0, (P.zF + P.zB) / 2, P.W, P.zF - P.zB, 0, P.top],
            [0, (P.zF + P.zB) / 2, P.W * 0.62, (P.zF - P.zB) * 0.62, P.top, P.top + P.rise * 0.7],
          ],
        };
      },
      build(b, mb, lod, rng) {
        const P = plan(b, rng),
          { X, Z, W, zF, zB, n, ys, Y0, top, wall, trim, u } = P,
          h = W / 2,
          y0 = lod > 1 ? -b.drop : 0,
          mat = P.painted ? M.PLASTER : M.BRICK,
          r = new Rng(P.life);
        if (lod > 1) {
          mb.facadeBox(-h, zB, h, zF, y0, top, M.WIN_PUNCHED, 2.8, 3.2, wall);
          hipRoof(
            mb,
            -h,
            zB,
            h,
            zF,
            top + 0.02,
            P.rise,
            { over: Math.min(0.62, Math.max(0.12, X - h - 0.05)), hex: P.slate, mat: M.ROOF_SHINGLE },
            lod,
          );
          mb = hush(mb, lod);
          P.lot = { gates: [] };
        }
        const un = P.pair
            ? [
                [-h, 0, -1],
                [0, h, 1],
              ]
            : [[-h, h, P.life % 2 ? 1 : -1]],
          dxs = un.map(([a, c, s]) => (s < 0 ? a + 1.25 : c - 1.25));
        if (lod < 2)
          P.lot = lotBase(b, mb, lod, {
            rim: false,
            kind: 'gravel',
            footprint: [{ x0: -h, x1: h, z0: zB, z1: zF }],
            yards: [
              { x0: -X, x1: X, z0: -Z, z1: zB - 2, kind: 'grass' },
              { x0: -X, x1: X, z0: zB - 2, z1: zB, kind: 'stone' },
              { x0: -h, x1: h, z0: zF, z1: Z, kind: 'grass' },
              ...dxs.map((x) => ({ x0: x - 0.75, x1: x + 0.75, z0: zF, z1: Z, kind: 'stone' })),
            ],
            front: dxs.map((x) => ({ kind: 'auto', x0: x - 0.7, x1: x + 0.7, maxDepth: 1.6 })),
          });
        mb.use(wall, mat).box(-h, 0, zB, h, top, zF, 'xXzZ');
        hipRoof(
          mb,
          -h,
          zB,
          h,
          zF,
          top + 0.02,
          P.rise,
          { over: Math.min(0.62, Math.max(0.12, X - h - 0.05)), hex: P.slate, mat: M.ROOF_SHINGLE },
          lod,
        );
        if (!lod) {
          mb.use(trim, M.PLAIN);
          for (const [a, c, z, f] of [
            [-h, h, zF, 1],
            [-h, h, zB, -1],
          ]) {
            const k = Math.round((c - a) / 0.7);
            for (let i = 0; i <= k; i++) {
              const x = lerp(a + 0.08, c - 0.08, i / k);
              mb.box(
                x - 0.05,
                top - 0.3,
                Math.min(z, z + f * 0.5),
                x + 0.05,
                top - 0.13,
                Math.max(z, z + f * 0.5),
                f > 0 ? 'xXyZ' : 'xXyz',
              );
            }
          }
        }
        const cz = (zF + zB) / 2,
          cl = Math.abs((zF - zB - W) / 2 - 1) < 0.15 ? 1.3 : 1,
          ch = Math.abs((W - zF + zB) / 2 - 0.3) < 0.12 ? 0.5 : 0.3;
        stack(mb, -ch, ch, cz - cl, cz + cl, top + P.rise * 0.4, top + P.rise + 1.3, P.painted ? wall : P.wall, 6, lod);
        if (W > 12)
          for (const s of [-1, 1])
            stack(
              mb,
              s * (h - 1.1) - 0.25,
              s * (h - 1.1) + 0.25,
              cz - 0.6,
              cz + 0.6,
              top + 0.35,
              top + P.rise + 0.7,
              wall,
              3,
              lod,
            );
        const S = { hex: WHITE, ...(P.painted ? { trim } : { lintel: trim, key: true }) };
        un.forEach(([a, c, s], k) => {
          const dx = dxs[k],
            bx = s < 0 ? (dx + 1.25 + c) / 2 : (a + dx - 1.25) / 2,
            bw = Math.min(2.7, (s < 0 ? c - dx - 1.3 : dx - 1.3 - a) - 0.2),
            D = doorSteps(mb, dx - 0.8, dx + 0.8, zF, 0, Y0, 1, lod);
          frontDoor(mb, dx, Y0, zF, u.pick(DOORS), lod, { num: 1 });
          void D;
          if (!lod) {
            pane(mb, dx - 0.47, Y0 + 2.2, dx + 0.47, Y0 + 2.6, zF + 0.05, 0xf6e9c4);
            for (const e of [-1, 1]) column(mb, dx + e * 0.66, zF + 0.82, Y0, Y0 + 2.6, 0.1, trim, lod);
            mb.use(trim, M.PLASTER).box(dx - 0.86, Y0 + 2.6, zF, dx + 0.86, Y0 + 2.85, zF + 1.02, 'xXyYZ');
          }
          const bays = P.life % 5 !== 0 && bw > 1.7;
          if (bays)
            bayWindow(
              loud(mb),
              bx,
              0,
              zF,
              bw,
              ys[1] - 0.25,
              {
                far: true,
                kind: P.life % 3 ? 'canted' : 'box',
                d: 0.8,
                wall,
                mat,
                roof: P.slate,
                sill: Y0 + 0.75,
                bottom: false,
              },
              lod,
            );
          else win(mb, bx, Y0 + 0.75, zF, Math.min(1.5, bw), 1.8, S, lod);
          for (let f = 1; f < n; f++) {
            const wh = Math.min(1.7, ys[f + 1] - ys[f] - 1.25),
              y = ys[f] + (f === 1 ? 0.8 : 0.65);
            if (bw > 2.35)
              for (const e of [-0.72, 0.72])
                win(mb, bx + e, y, zF, 0.95, wh, { ...S, hood: f === 1 && P.painted ? 'eyebrow' : undefined }, lod);
            else win(mb, bx, y, zF, Math.min(1.3, bw), wh, S, lod);
            win(mb, dx, y, zF, 0.95, wh, S, lod);
          }
        });
        if (!lod) {
          for (const f of [1, 2])
            if (f < n)
              for (const [a, c] of f === 1 ? [[-h, h]] : [[-h, h]])
                sweep(
                  mb.use(trim, M.PLASTER),
                  [
                    [-h, zF],
                    [h, zF],
                    [h, zB],
                    [-h, zB],
                  ],
                  [
                    [0, 0.16],
                    [0.07, 0.16],
                    [0.07, 0],
                    [0, 0],
                  ],
                  { closed: true, y: ys[f] + 0.1 },
                );
          for (const s of [-1, 1])
            if (P.painted)
              for (let y = 0.1; y < ys[1] - 0.5; y += 0.62)
                mb.use(trim, M.PLASTER).box(
                  s * h - (s > 0 ? 0.45 : 0),
                  y,
                  zF,
                  s * h + (s > 0 ? 0 : 0.45),
                  y + 0.42,
                  zF + 0.04,
                  'xXyYZ',
                );
        }
        const main = { x0: -h, x1: h, z0: zB, z1: zF },
          sw = X - h;
        onSide(mb, main, 'b', (q) => {
          const k = 2 * Math.max(1, Math.round(q / 5.6));
          for (let i = 0; i < k; i++) {
            const x = (q * (i + 0.5)) / k;
            for (let f = 0; f < n; f++)
              if (!f && i % 2 === 0) door(mb, x, 0.05, 0, 1.6, Y0 + 2.05, { kind: 'glass', hex: 0x55657e }, lod);
              else winB(mb, x, ys[f] + 0.85, 0, 1.1, Math.min(1.5, ys[f + 1] - ys[f] - 1.3), S, lod);
          }
          pipeRun(mb, 0.4, 0.1, top - 0.4, 0, { hex: IRON }, lod);
        });
        if (sw > 0.6)
          for (const s of ['l', 'r'])
            onSide(mb, main, s, (q) => {
              for (let f = 0; f < n; f++) winB(mb, q * (f % 2 ? 0.62 : 0.42), ys[f] + 0.95, 0, 0.8, 1.2, S, lod);
            });
        // gardens
        const zs = Z - 0.3,
          G = [...dxs.map((x) => [x, 0.85]), ...P.lot.gates.map(([a, c]) => [(a + c) / 2, (c - a) / 2 + 0.1])];
        for (const [a, c] of between(-X, X, G))
          if (c - a > 0.5) {
            mb.use(trim, M.PLASTER).box(a + 0.02, 0, Z - 0.3, c - 0.02, 0.6, Z - 0.06, 'xXzZ');
            mb.use(trim, M.CONCRETE).box(a, 0.6, Z - 0.34, c, 0.68, Z - 0.02, 'xXyYzZ');
            if (!lod)
              areaRail(
                mb,
                [
                  [a + 0.1, Z - 0.18],
                  [c - 0.1, Z - 0.18],
                ],
                0.68,
                lod,
                { kerb: false, h: 0.7, step: 0.2 },
              );
          }
        void zs;
        for (const [a, c] of between(
          -X + 0.3,
          X - 0.3,
          dxs.map((x) => [x, 1.1]),
        ))
          if (c - a > 1.4) {
            const x = (a + c) / 2;
            if (P.yd > 3.2)
              yardTree(
                mb,
                x,
                0,
                Z - 1.25,
                Math.min(3.6, 1.6 + P.yd * 0.4),
                { kind: r.pick(['round', 'sakura', 'column']) },
                r,
                lod,
              );
            else if (!lod) shrub(mb, x, 0, Z - 0.95, 0.45, r, lod);
            if (!lod && P.yd > 3.2 && c - a > 3)
              for (const e of [-1, 1]) shrub(mb, x + e * (c - a) * 0.36, 0, Z - 1, 0.4, r, lod);
          }
        const gd = zB + Z;
        if (gd > 1) {
          const c = 0.17;
          fence(
            mb,
            [
              [X - c, zF - 0.4],
              [X - c, -Z + c],
              [-X + c, -Z + c],
              [-X + c, zF - 0.4],
            ],
            0,
            { kind: 'brick', h: 1.75, hex: STOCK[1], piers: false },
            lod,
          );
          if (P.pair && gd > 2.6)
            fence(
              mb,
              [
                [0, -Z + 0.4],
                [0, zB - 0.2],
              ],
              0,
              { kind: 'wood', h: 1.6 },
              lod,
            );
          if (gd > 3.6)
            for (const s of [-1, 1])
              yardTree(
                mb,
                s * (X - 1.9),
                0,
                -Z + 1.9,
                Math.min(4.8, 2 + gd * 0.25),
                { kind: r.pick(['round', 'round', 'sakura', 'pine']) },
                r,
                lod,
              );
          if (gd > 4 && !lod) {
            bench(mb, -h * 0.5, 0, zB - 1, Math.PI, lod);
            plantBed(mb, 0.5, -Z + 0.45, Math.max(1.6, X - 3.6), -Z + 1.3, 0, {}, r, lod);
          }
        }
      },
    };
  })(),
});

// ================================================================================================ corner houses: pub and corner shop with a cut corner
const PUBS = [
    { h: 59, s: 11 },
    { h: 86, s: 11 },
    { h: 47, s: 11 },
    { h: 49, s: 24 },
  ],
  BASKET = [0xf2a9c0, 0xe5522f, 0xc9a4e6, 0xf6d35c, 0xf08a5a];
function cornerPlan(b, r, K) {
  const { X, Z, H, up } = geo(b),
    u = new Rng(r.uint()),
    P = { X, Z, H, up, u, K },
    s = b.flags & BFLAG.SIDE_L && !(b.flags & BFLAG.SIDE_R) ? -1 : 1;
  P.s = s;
  P.painted = u.chance(K.paint);
  P.wall = P.painted ? pal(u, K.pub ? STUCCO : PASTEL) : pal(u, u.chance(0.5) ? STOCK : RED);
  P.trim = pal(u, [0xf4f0e4, 0xefe6d4], 0.01);
  P.slate = pal(u, SLATE);
  P.C = u.pick(K.pub ? [0x2f5a50, 0x34507c, 0x7a3444, 0x44506e, 0x2f6f86] : TIMBER);
  P.n = clamp(b.floors, K.n[0], K.n[1]);
  const g = 0.42,
    yd = 0.42,
    D = clamp(b.d - yd - Math.max(1, b.d * 0.24), 8, 17);
  P.q = { x0: s > 0 ? -X : -X + g, x1: s > 0 ? X - g : X, z1: Z - yd, z0: Z - yd - D };
  P.c = clamp(b.w * 0.2, 1.25, 1.9);
  P.f0 = 3.9;
  P.ys = [0, P.f0];
  for (let i = 1; i < P.n; i++) P.ys.push(P.ys[i] + (i === P.n - 1 ? 2.8 : 3.15));
  P.top = P.ys[P.n];
  P.mans = u.chance(0.55);
  P.mh = 2.5;
  P.gab = u.chance(0.6);
  P.t = u.pick(K.pub ? PUBS : TRADES);
  P.life = u.uint();
  return P;
}
/** Pub ground floor: timber pilasters, dado, tall windows. door = index of the bay with the door or -1. */
function pubFront(mb, len, y, h, C, slot, door1, lod) {
  const lt = mixHex(C, 0xffffff, 0.22),
    gold = 0xe6c67a,
    H = h - 0.72,
    Y = y + H;
  mb.use(C, M.PLAIN);
  if (lod) {
    mb.box(0, Y, 0, len, y + h, 0.2, 'xXyYZ');
    mb.facade(0, 0, len, 0, y, Y, M.SHOPFRONT, 2.4, H, lt);
    if (slot) mb.sign('h', slot, len / 2, Y + 0.34, 0.32, 2.2, 0.55);
    return;
  }
  mb.box(0, Y, 0, len, y + h, 0.16, 'xXyZ').box(0, y + h, 0, len, y + h + 0.1, 0.32, 'xXyYZ');
  if (slot && len > 2.6)
    for (const m of len > 9 ? [0.27, 0.75] : [0.5]) mb.sign('h', slot, len * m, Y + 0.36, 0.185, 2.24, 0.56);
  const k = Math.max(1, Math.round(len / 2.3)),
    w = len / k;
  for (let i = 0; i < k; i++) {
    const a = i * w,
      c = a + w;
    mb.use(C, M.PLAIN);
    wallQ(mb, a, y, a + 0.02, Y, 0);
    wallQ(mb, c - 0.02, y, c, Y, 0);
    for (const p of [a + 0.02, c - 0.19]) {
      mb.use(C, M.PLAIN)
        .box(p, y, 0, p + 0.17, Y, 0.12, 'xXZ')
        .box(p, y, 0.12, p + 0.17, y + 0.32, 0.15, 'xXYZ');
    }
    const A = a + 0.19,
      B = c - 0.19;
    if (i === door1) {
      mb.use(lt, M.PLAIN);
      wallQ(mb, A, y, B, Y, 0);
      door(mb, (A + B) / 2, y, 0, Math.min(1.35, B - A - 0.2), 2.2, {
        kind: 'double',
        hex: C,
        frame: gold,
        glass: 0xf6e9c4,
      });
      if (H > 2.8) pane(mb, A + 0.2, y + 2.42, B - 0.2, Y - 0.1, 0.04, 0xf6e9c4);
      continue;
    }
    mb.use(C, M.PLAIN).box(A, y, 0, B, y + 0.85, 0.05, 'YZ');
    mb.use(lt, M.PLAIN).box(A + 0.12, y + 0.16, 0.05, B - 0.12, y + 0.7, 0.075, 'xXyYZ');
    sash(mb, A, y + 0.85, B, Y - 0.62, 0, { nx: 2, ny: 1, hex: C, glass: 0xf6e9c4 });
    sash(mb, A, Y - 0.62, B, Y, 0, { nx: 5, ny: 1, hex: C, glass: 0xf6d9a0 });
  }
}
const cornerPath = (P) => {
  const { q, c, s } = P;
  return s > 0
    ? [
        ['f', q.x0, q.z1, q.x1 - c, q.z1],
        ['c', q.x1 - c, q.z1, q.x1, q.z1 - c],
        ['s', q.x1, q.z1 - c, q.x1, q.z0],
      ]
    : [
        ['s', q.x0, q.z0, q.x0, q.z1 - c],
        ['c', q.x0, q.z1 - c, q.x0 + c, q.z1],
        ['f', q.x0 + c, q.z1, q.x1, q.z1],
      ];
};
function cornerBuild(b, mb, lod, P) {
  const { X, Z, q, c, s, n, ys, top, wall, trim, C, K, u } = P,
    y0 = lod > 1 ? -b.drop : 0,
    st = P.up ? -P.H : 0,
    bm = P.painted ? M.PLASTER : M.BRICK,
    r = new Rng(P.life),
    cs = [s > 0 ? 'fr' : 'fl'],
    poly = chamferedCorner(q, c, cs),
    i = 0.8,
    mt = top + (P.mans ? P.mh : 0),
    segs = cornerPath(P),
    sh = ys[1] - 0.12,
    party = s > 0 ? 'x' : 'X',
    back = P.painted ? STOCK[0] : wall;
  if (lod < 2)
    P.lot = lotBase(b, mb, lod, {
      rim: false,
      kind: 'brick',
      footprint: [{ x0: s > 0 ? q.x0 : q.x0 + 0.02, x1: s > 0 ? q.x1 - 0.02 : q.x1, z0: q.z0, z1: q.z1 - c }],
      yards: [
        { x0: -X, x1: X, z0: q.z1 - c, z1: Z, kind: 'stone' },
        { x0: s > 0 ? q.x1 - 0.02 : -X, x1: s > 0 ? X : q.x0 + 0.02, z0: -Z, z1: Z, kind: 'stone' },
      ],
      front: { kind: 'sunk', x0: -X, x1: X, depth: Z - q.z1 + c + 1.2 },
    });
  for (const [t, ax, az, bx, bz] of segs) {
    if (lod > 1) {
      mb.facade(ax, az, bx, bz, y0, ys[1], M.SHOPFRONT, 2.5, P.f0 + b.drop, C);
      mb.facade(ax, az, bx, bz, ys[1], top + 0.8, M.WIN_PUNCHED, 2.6, 3, wall);
      continue;
    }
    onWall(mb, ax, az, bx, bz, (L2) => {
      const y = t === 's' && P.H > 0.3 ? 0 : st,
        r2 = new Rng(P.life + (t === 'f' ? 1 : t === 'c' ? 2 : 3));
      if (t === 's' && P.H > 0.3) mb.use(C, M.PLAIN);
      if (K.pub) pubFront(mb, L2, y, sh - y, C, t === 'c' ? 0 : P.t.h, t === 'c' ? 0 : -1, lod);
      else if (t === 'c') pubFront(mb, L2, y, sh - y, C, 0, 0, lod);
      else if (t === 'f' && L2 > 2.2)
        oldShop(mb, 0, L2, y, sh - y, 0, { t: P.t, hex: C, flat: 0, awn: P.life % 3 ? 0.9 : 0, awnHex: C }, r2, lod);
      else pubFront(mb, L2, y, sh - y, C, P.t.h, -1, lod);
      mb.use(wall, bm);
      wallQ(mb, 0, sh, L2, top + 0.8, 0);
      const k = t === 'c' ? 1 : Math.max(1, Math.round((L2 - 0.4) / 2.6)),
        S = { hex: WHITE, ...(P.painted ? { trim } : { lintel: trim, key: true }) };
      for (let f = 1; f < n; f++)
        for (let j = 0; j < k; j++) {
          const x = t === 'c' ? L2 / 2 : lerp(0.2, L2 - 0.2, (j + 0.5) / k);
          win(
            mb,
            x,
            ys[f] + 0.72,
            0,
            Math.min(1.25, L2 / k - 0.75),
            f === 1 ? 1.75 : 1.4,
            {
              ...S,
              hood: f === 1 && P.painted ? 'eyebrow' : undefined,
              flowers:
                K.pub && f === 1 ? BASKET[(P.life + j) % 5] : (P.life >> (j + f)) % 5 === 0 ? BASKET[j % 5] : undefined,
            },
            lod,
          );
        }
      if (K.pub && !lod) {
        const m = Math.max(1, Math.round(L2 / 2.3));
        if (t !== 'c')
          for (let j = 0; j < m; j++)
            basket(mb, (L2 * (j + 0.5)) / m, y + sh - y - 0.98, 0.2, BASKET[(P.life + j) % 5], lod, 0.3);
        else hangSign(mb, L2 / 2, ys[1] + 0.32, 0, P.t.s, lod, 0.0001 + 0.62, C);
      } else if (!lod && t === 'c') hangSign(mb, L2 / 2, ys[1] + 0.32, 0, P.t.s, lod, 0.6, C);
    });
  }
  if (lod < 2) {
    const pts = segs.map((e) => [e[1], e[2]]).concat([[segs[2][3], segs[2][4]]]);
    mb.use(trim, M.PLASTER);
    if (lod)
      sweep(
        mb,
        pts,
        [
          [0, 0.3],
          [0.35, 0.3],
          [0.35, 0],
          [0, 0],
        ],
        { y: top - 0.05 },
      );
    else {
      sweep(
        mb,
        pts,
        [
          [0, 0],
          [0.42, 0],
          [0.42, -0.1],
          [0.28, -0.2],
          [0.07, -0.4],
          [0, -0.4],
        ],
        { y: top + 0.18 },
      );
      if (n > 2)
        sweep(
          mb,
          pts,
          [
            [0, 0.16],
            [0.08, 0.16],
            [0.08, 0],
            [0, 0],
          ],
          { y: ys[2] + 0.08 },
        );
    }
    mb.use(trim, M.CONCRETE);
    sweep(
      mb,
      pts,
      [
        [-0.25, 0],
        [-0.25, 0.1],
        [0.04, 0.1],
        [0.04, 0],
      ],
      { y: top + 0.8 },
    );
    mb.use(wall, bm);
    sweep(
      mb,
      pts,
      [
        [-0.25, 0],
        [-0.25, 0.8],
      ],
      { y: top, caps: false },
    );
  }
  mb.use(back, M.BRICK)
    .box(q.x0, y0, q.z0, q.x1, top + 0.8, q.z1, party)
    .box(q.x0, y0, q.z0, q.x1, top + 0.8, q.z0, 'z');
  if (lod < 2) {
    const xw = s > 0 ? [q.x0, q.x0 + 0.24] : [q.x1 - 0.24, q.x1];
    mb.box(xw[0], top, q.z0, xw[1], top + 0.8, q.z1 - 0.25, s > 0 ? 'XY' : 'xY').box(
      s > 0 ? xw[1] : q.x0 + 0.25,
      top,
      q.z0,
      s > 0 ? q.x1 - 0.25 : xw[0],
      top + 0.8,
      q.z0 + 0.24,
      'ZY',
    );
  }
  const inn = (d, c2) =>
      chamferedCorner(
        {
          x0: q.x0 + (s > 0 ? 0.24 : 0.25) + d,
          x1: q.x1 - (s > 0 ? 0.25 : 0.24) - d,
          z0: q.z0 + 0.24 + d,
          z1: q.z1 - 0.25 - d,
        },
        c2,
        cs,
      ),
    P0 = lod > 1 ? chamferedCorner(q, c, cs) : inn(0, c - 0.146);
  if (P.mans) {
    const P1 =
      lod > 1
        ? chamferedCorner({ x0: q.x0 + i, x1: q.x1 - i, z0: q.z0 + i, z1: q.z1 - i }, c - 0.586 * i, cs)
        : inn(i, c - 0.146 - 0.586 * i);
    mb.use(P.slate, M.ROOF_SHINGLE);
    for (let k = 0; k < P0.length; k++) {
      const a = P0[k],
        d = P0[(k + 1) % P0.length],
        e = P1[k],
        g = P1[(k + 1) % P0.length];
      mb.quad([a[0], top, a[1]], [d[0], top, d[1]], [g[0], mt, g[1]], [e[0], mt, e[1]]);
    }
    mb.use(0xb5c0c8, M.ROOF_FLAT).poly(P1, mt);
    if (lod < 2) {
      const m = Math.max(1, Math.round((q.x1 - q.x0 - c - 2.2) / 2.7)),
        a = s > 0 ? q.x0 + 1.1 : q.x0 + c + 1.1,
        d = s > 0 ? q.x1 - c - 1.1 : q.x1 - 1.1;
      if (d - a > 1.2)
        for (let j = 0; j < m; j++)
          dormer(
            mb,
            lerp(a, d, (j + 0.5) / m),
            top + 0.45,
            q.z1 - 0.25 - 0.45 * (i / P.mh),
            1.05,
            1.35,
            { k: P.mh / i, kind: 'flat', wall: trim, roof: P.slate, over: 0.1 },
            lod,
          );
    }
  } else mb.use(0xb5c0c8, M.ROOF_FLAT).poly(P0, top);
  const hx = s > 0 ? q.x0 + 0.05 : q.x1 - 0.55;
  for (const z of [lerp(q.z0, q.z1, 0.3), lerp(q.z0, q.z1, 0.72)])
    stack(mb, hx, hx + 0.5, z - 0.8, z + 0.8, top + 0.05, mt + 1.5, back, 5, lod);
  if (P.gab)
    onWall(mb, ...segs[1].slice(1), (L2) => {
      const G = GABLES[P.life % 2 ? 'ogee' : 'ped'](L2, 1.9).map(([a, e]) => [a + L2 / 2, e + top + 0.9]);
      mb.use(wall, bm);
      plate(mb, G, -0.24, 0);
      if (!lod) {
        mb.use(trim, M.PLASTER);
        at(mb, L2 / 2, top + 1.65, 0, 0, () => {
          mb.push().rotateX(HALF);
          mb.cyl(0, 0, 0, 0.3, 0.07, 12);
          mb.pop();
        });
      }
    });
  if (!P.mans && !lod) {
    const mx = (q.x0 + q.x1) / 2,
      w = q.x1 - q.x0;
    if (w > 5.5)
      for (const e of [0.3, 0.6])
        skylight(
          mb,
          mx + s * w * 0.08,
          lerp(q.z0, q.z1, e),
          top,
          { w: 1.3, d: 1.6, h: 0.5, kind: e > 0.5 ? 'pyramid' : 'ridge' },
          lod,
        );
    ventPipes(mb, mx - s * w * 0.18, lerp(q.z0, q.z1, 0.45), top, { n: 3 }, r, lod);
  }
  const g = q.z0 + Z;
  onSide(mb, q, 'b', (L2) => {
    const k = Math.max(1, Math.round(L2 / 3.2));
    for (let j = 0; j < k; j++)
      for (let f = 0; f < n; f++) {
        const x = (L2 * (j + 0.5)) / k;
        if (!f) {
          if (j === 0 && g > 1.3) door(mb, x, 0.02, 0, 0.95, 2.1, { kind: 'flat', hex: C }, lod);
        } else winB(mb, x, ys[f] + 0.85, 0, 1, 1.35, { sill: trim }, lod);
      }
    pipeRun(mb, L2 - 0.75, 0.1, top - 0.2, 0, { n: 2, gap: 0.2, hex: IRON }, lod);
  });
  if (g > 1.2) {
    const e = 0.17;
    fence(
      mb,
      s > 0
        ? [
            [X - e, q.z0 - 0.25],
            [X - e, -Z + e],
            [-X + e, -Z + e],
            [-X + e, q.z0 - 0.02],
          ]
        : [
            [X - e, q.z0 - 0.02],
            [X - e, -Z + e],
            [-X + e, -Z + e],
            [-X + e, q.z0 - 0.25],
          ],
      0,
      { kind: 'brick', h: 1.9, hex: back, piers: false },
      lod,
    );
    if (g > 3.6 && K.pub) cafeTables(mb, -X + 1.3, -Z + 0.9, X - 1.3, q.z0 - 1.3, 0, { hex: C }, r, lod);
    else if (g > 2.4) {
      yardTree(mb, -s * (X - 1.6), 0, -Z + 1.5, Math.min(3.8, X * 1.2), { kind: 'round' }, r, lod);
      wheelie(mb, s * (X - 0.9), 0, -Z + 0.95, 0x55657e, lod);
      if (X > 2.7) wheelie(mb, s * (X - 1.65), 0, -Z + 0.95, 0x5b8a68, lod);
    }
  }
}
const cornerFar = (P) => {
  const q = P.q,
    B = [[(q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2, q.x1 - q.x0, q.z1 - q.z0, 0, P.top + 0.8]];
  if (P.mans) B.push([(q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2, q.x1 - q.x0 - 1.6, q.z1 - q.z0 - 1.6, P.top, P.top + P.mh]);
  return { color: P.wall, roof: P.mans ? P.slate : 0xb5c0c8, fac: FAR.PUNCHED, boxes: B };
};
for (const [spec, K] of [
  [
    {
      id: 'london_pub',
      zh: '街角酒馆',
      zones: { RES_MID: 1, MIXED: 1.2, COMMERCIAL: 1 },
      w: [4.8, 19],
      d: [11.5, 34],
      floors: [3, 4],
    },
    { pub: true, paint: 0.3, n: [3, 4] },
  ],
  [
    {
      id: 'london_corner',
      zh: '街角书店咖啡馆',
      zones: { RES_MID: 0.8, MIXED: 1.2, COMMERCIAL: 1.2 },
      w: [4.8, 19],
      d: [11.5, 34],
      floors: [3, 5],
    },
    { pub: false, paint: 0.35, n: [3, 5] },
  ],
])
  L.push({
    style: 'london',
    floorH: 3.2,
    inner: false,
    corner: 'only',
    ...spec,
    build(b, mb, lod, rng) {
      cornerBuild(b, mb, lod, cornerPlan(b, rng, K));
    },
    far(b, rng) {
      return cornerFar(cornerPlan(b, rng, K));
    },
  });

// ================================================================================================ church
/** Pointed window with stained glass, glows at night. (x, y) = middle of the sill. */
function lancet(mb, x, y, z, w, h, lod, trim, glass = 0x9fc4e6) {
  const s = h - w * 0.9,
    P = [
      [x + w / 2, y],
      [x + w / 2, y + s],
      [x + w * 0.36, y + s + w * 0.42],
      [x, y + h],
      [x - w * 0.36, y + s + w * 0.42],
      [x - w / 2, y + s],
      [x - w / 2, y],
    ];
  mb.use(glass, M.EMISSIVE, 26);
  const F = lod ? 0.1 : 0.03;
  for (let i = 1; i < 6; i++) mb.tri([...P[0], z + F], [...P[i], z + F], [...P[i + 1], z + F]);
  if (lod) return;
  mb.use(trim, M.STONE);
  const t = 0.13,
    O = P.map(([a, b]) => [x + (a - x) * (1 + (2 * t) / w), b <= y ? y - 0.1 : b + (b > y + s ? t : 0)]);
  for (let i = 0; i < 6; i++) {
    const a = P[i],
      b = P[i + 1],
      c = O[i],
      d = O[i + 1];
    mb.quad([...c, z + 0.09], [...d, z + 0.09], [...b, z + 0.09], [...a, z + 0.09]);
    mb.quad([...d, z + 0.09], [...c, z + 0.09], [...c, z], [...d, z]);
  }
  mb.box(x - w / 2 - t, y - 0.12, z, x + w / 2 + t, y, z + 0.18, 'xXyYZ');
  mb.use(0xf0c25c, M.EMISSIVE, 26);
  wallQ(mb, x - w * 0.24, y + h * 0.3, x + w * 0.24, y + h * 0.42, z + 0.055);
  mb.use(0xe07a6a, M.EMISSIVE, 26);
  wallQ(mb, x - w * 0.24, y + h * 0.5, x + w * 0.24, y + h * 0.62, z + 0.055);
  if (w > 0.7) mb.use(trim, M.PLAIN).box(x - 0.03, y, z + 0.075, x + 0.03, y + h - 0.1, z + 0.075, 'Z');
}
/** Stepped buttress on a wall. */
const buttress = (mb, x, z, h, hex, trim, mat, lod) => {
  mb.use(hex, mat)
    .box(x - 0.28, 0, z, x + 0.28, h * 0.55, z + 0.75, 'xXZ')
    .box(x - 0.28, h * 0.55, z, x + 0.28, h * 0.85, z + 0.42, 'xXZ');
  if (lod) return;
  mb.use(trim, M.STONE);
  for (const [y, a, c] of [
    [h * 0.55, 0.42, 0.78],
    [h * 0.85, 0, 0.45],
  ]) {
    mb.quad([x - 0.31, y, z + c], [x + 0.31, y, z + c], [x + 0.31, y + 0.38, z + a], [x - 0.31, y + 0.38, z + a]);
    mb.tri([x - 0.31, y, z + a], [x - 0.31, y, z + c], [x - 0.31, y + 0.38, z + a]);
    mb.tri([x + 0.31, y, z + c], [x + 0.31, y, z + a], [x + 0.31, y + 0.38, z + a]);
  }
};
L.push({
  id: 'london_church',
  zh: '尖塔教堂',
  style: 'london',
  zones: { RES_MID: 0.07, MIXED: 0.035, RES_HIGH: 0.04 },
  w: [14, 34],
  d: [19, 36],
  floors: [2, 3],
  floorH: 4,
  inner: false,
  slope: false,
  ...(() => {
    const plan = (b, r) => {
      const { X, Z, H, up } = geo(b),
        u = new Rng(r.uint()),
        brick = u.chance(0.4),
        wall = brick ? pal(u, RED) : pal(u, [0xdcd4c0, 0xd3cfc2, 0xe2d8c2]),
        s = u.sign(),
        tw = clamp(b.w * 0.24, 3.6, 5.2),
        nw = clamp(b.w - tw - 2.6 - (b.w > 20 ? 4 : 0), 6, 11),
        ai = b.w > 21 ? 2.4 : 0,
        tot = tw + nw + ai,
        x0 = -tot / 2,
        nx = s > 0 ? x0 + tw + nw / 2 : x0 + ai + nw / 2,
        tx = s > 0 ? x0 + tw / 2 : -x0 - tw / 2,
        zF = Z - clamp(b.d * 0.16, 3, 5),
        zB = -Z + 2.6,
        hw = u.f(6.2, 7.4);
      return {
        X,
        Z,
        H,
        up,
        u,
        brick,
        wall,
        trim: pal(u, STONE),
        slate: pal(u, u.chance(0.3) ? [0xb5614c, 0xa8685a] : SLATE),
        s,
        tw,
        nw,
        ai,
        nx,
        tx,
        zF,
        zB,
        hw,
        rise: nw * u.f(0.62, 0.78),
        tz: zF - tw / 2 - u.f(0.4, 1.4),
        th: hw + nw * 0.7 + u.f(3, 5),
        sp: tw * u.f(2.3, 2.9),
        life: u.uint(),
      };
    };
    return {
      far: (b, r) => {
        const P = plan(b, r);
        return {
          color: P.wall,
          roof: P.slate,
          fac: FAR.PLAIN,
          boxes: [
            [P.nx, (P.zF + P.zB) / 2, P.nw, P.zF - P.zB, 0, P.hw + P.rise * 0.45],
            [P.tx, P.tz, P.tw, P.tw, 0, P.th],
            [P.tx, P.tz, P.tw * 0.45, P.tw * 0.45, P.th, P.th + P.sp * 0.8],
          ],
        };
      },
      build(b, mb, lod, rng) {
        const P = plan(b, rng),
          { X, Z, wall, trim, slate, s, tw, nw, ai, nx, tx, tz, zF, zB, hw, rise, th, sp } = P,
          mat = P.brick ? M.BRICK : M.STONE,
          y0 = lod > 1 ? -b.drop : 0,
          r = new Rng(P.life),
          n0 = { x0: nx - nw / 2, x1: nx + nw / 2, z0: zB, z1: zF },
          T = { x0: tx - tw / 2, x1: tx + tw / 2, z0: tz - tw / 2, z1: tz + tw / 2 },
          ax = s > 0 ? n0.x1 : n0.x0 - ai;
        if (lod < 2)
          P.lot = lotBase(b, mb, lod, {
            kind: 'grass',
            rim: false,
            yards: [
              { x0: nx - 1.2, x1: nx + 1.2, z0: zF, z1: Z, kind: 'stone' },
              { x0: T.x0, x1: T.x1, z0: T.z1, z1: T.z1 + 1.4, kind: 'stone' },
            ],
            footprint: [n0, T],
            front: { kind: 'auto', x0: nx - 1.1, x1: nx + 1.1, maxDepth: 2 },
          });
        mb.use(wall, mat).box(n0.x0, y0, zB, n0.x1, hw, zF, 'xXzZ');
        roofTo(mb, n0, hw, rise, slate, wall, mat, lod);
        if (ai) {
          const a = { x0: ax, x1: ax + ai, z0: zB + 1.2, z1: zF - 1.2 },
            yl = s > 0 ? 5 : 3.6,
            yr = s > 0 ? 3.6 : 5;
          mb.use(wall, mat).box(a.x0, y0, a.z0, a.x1, 3.6, a.z1, s > 0 ? 'XzZ' : 'xzZ');
          mb.use(slate, M.ROOF_SHINGLE).quad(
            [a.x0 - (s < 0 ? 0.2 : 0), yl - (s < 0 ? 0.12 : 0), a.z1],
            [a.x1 + (s > 0 ? 0.2 : 0), yr - (s > 0 ? 0.12 : 0), a.z1],
            [a.x1 + (s > 0 ? 0.2 : 0), yr - (s > 0 ? 0.12 : 0), a.z0],
            [a.x0 - (s < 0 ? 0.2 : 0), yl - (s < 0 ? 0.12 : 0), a.z0],
          );
          mb.use(wall, mat);
          const e = s > 0 ? a.x0 : a.x1;
          mb.tri([a.x0, 3.6, a.z1], [a.x1, 3.6, a.z1], [e, 5, a.z1]);
          mb.tri([a.x1, 3.6, a.z0], [a.x0, 3.6, a.z0], [e, 5, a.z0]);
        }
        mb.use(wall, mat).box(T.x0, y0, T.z0, T.x1, th, T.z1, 'xXzZ'); // tower, spire of eight sides
        const R = tw * 0.52;
        if (lod) {
          mb.use(trim, M.STONE).box(T.x0, th, T.z0, T.x1, th, T.z1, 'Y');
          mb.use(slate, M.ROOF_SHINGLE).cyl(tx, th, tz, R, sp, lod > 1 ? 6 : 8, {
            r1: 0.03,
            cap: false,
            a0: Math.PI / 8,
          });
          if (lod > 1) return;
        } else {
          mb.use(trim, M.STONE);
          const o = [
            [T.x0, T.z1],
            [T.x1, T.z1],
            [T.x1, T.z0],
            [T.x0, T.z0],
          ];
          sweep(
            mb,
            o,
            [
              [-0.1, 0.55],
              [0.18, 0.55],
              [0.18, 0.12],
              [0.08, 0],
              [0, 0],
            ],
            { closed: true, y: th },
          );
          sweep(
            mb,
            o,
            [
              [0, 0.2],
              [0.1, 0.2],
              [0.1, 0],
              [0, 0],
            ],
            { closed: true, y: hw + 1 },
          );
          mb.box(T.x0 + 0.1, th + 0.55, T.z0 + 0.1, T.x1 - 0.1, th + 0.55, T.z1 - 0.1, 'Y');
          for (const a of [-1, 1])
            for (const c of [-1, 1]) {
              mb.use(trim, M.STONE).cbox(
                tx + a * (tw / 2 - 0.24),
                th + 0.55,
                tz + c * (tw / 2 - 0.24),
                0.42,
                0.9,
                0.42,
                'xXzZ',
              );
              mb.cyl(tx + a * (tw / 2 - 0.24), th + 1.45, tz + c * (tw / 2 - 0.24), 0.32, 0.9, 4, {
                r1: 0.02,
                cap: false,
                a0: Math.PI / 4,
              });
            }
          mb.use(P.life % 3 ? slate : 0xe2dcc8, P.life % 3 ? M.ROOF_SHINGLE : M.STONE).cyl(
            tx,
            th + 0.55,
            tz,
            R - 0.32,
            sp,
            8,
            { r1: 0.04, cap: false, a0: Math.PI / 8 },
          );
          mb.use(0xe6c67a, M.PLAIN).cyl(tx, th + 0.4 + sp, tz, 0.04, 1.3, 5);
          mb.cbox(tx, th + sp + 1.2, tz, 0.6, 0.07, 0.07, 'xXyYzZ');
        }
        for (const f of 'frbl')
          onSide(mb, T, f, (L2) => {
            if (th - 4 > hw + 1.6)
              for (const e of [-0.2, 0.2]) {
                lancet(mb, L2 / 2 + e * L2, th - 3.1, 0, 0.62, 2.3, lod, trim, 0x6f7f92);
                if (!lod) {
                  mb.use(0x55657e, M.PLAIN);
                  for (let i = 0; i < 4; i++)
                    mb.box(
                      L2 / 2 + e * L2 - 0.28,
                      th - 2.95 + i * 0.36,
                      0,
                      L2 / 2 + e * L2 + 0.28,
                      th - 2.78 + i * 0.36,
                      0.12,
                      'yYZ',
                    );
                }
              }
            if (f === 'f') {
              lancet(mb, L2 / 2, 3.4, 0, 0.8, 2.4, lod, trim);
              if (!lod) {
                mb.push()
                  .translate(L2 / 2, hw + 2.1, 0)
                  .rotateX(HALF);
                mb.use(0x34507c, M.PLAIN).cyl(0, 0, 0, 0.62, 0.1, 16);
                mb.pop();
                mb.use(0xe6c67a, M.PLAIN);
                mb.box(L2 / 2 - 0.025, hw + 2.1, 0.125, L2 / 2 + 0.025, hw + 2.55, 0.125, 'Z').box(
                  L2 / 2 + 0.03,
                  hw + 2.075,
                  0.125,
                  L2 / 2 + 0.34,
                  hw + 2.125,
                  0.125,
                  'Z',
                );
              }
            }
          });
        // street gable: porch, three lancets, rose
        at(mb, nx, 0, zF, 0, () => {
          const w = clamp(nw * 0.13, 0.7, 1.15);
          for (const e of [-1, 0, 1]) lancet(mb, e * w * 1.6, 4.0, 0, w, e ? 2.7 : 3.5, lod, trim);
          if (!lod) {
            mb.push()
              .translate(0, hw + rise * 0.42 + 0.6, 0)
              .rotateX(HALF);
            mb.use(trim, M.STONE).cyl(0, 0, 0, 0.72, 0.09, 14);
            mb.use(0x9fc4e6, M.EMISSIVE, 26).cyl(0, 0.09, 0, 0.52, 0.03, 12);
            mb.pop();
          }
          const pw = 1.35,
            ph = 2.3,
            pd = 1.5;
          mb.use(wall, mat);
          for (const e of [-1, 1]) mb.box(e * pw - 0.2, 0, 0, e * pw + 0.2, ph, pd, 'xXZ');
          roofTo(mb, { x0: -pw - 0.2, x1: pw + 0.2, z0: 0, z1: pd }, ph, 1.35, slate, wall, mat, lod, 0.0);
          mb.use(wall, mat);
          mb.box(-pw + 0.2, 2.1, pd - 0.0, pw - 0.2, ph, pd, 'Z');
          if (!lod) {
            mb.use(trim, M.PLASTER).box(-pw + 0.2, 2.1, 0.05, pw - 0.2, 2.1, pd, 'y');
          }
          door(mb, 0, 0.02, 0, 1.7, 1.98, { kind: 'double', hex: 0x8c3a3e, glass: 0xc98a5a }, lod);
        });
        for (const e of [-1, 1])
          if (!(e === (s > 0 ? -1 : 1)))
            at(mb, nx + e * (nw / 2 - 0.3), 0, zF, 0, () => buttress(mb, 0, 0, hw, wall, trim, mat, lod));
        const nave = (side) =>
          onSide(mb, n0, side, (L2) => {
            const k = Math.max(2, Math.round((L2 - 1) / 3.4)),
              tower = side === (s > 0 ? 'l' : 'r'),
              aisle = ai && !tower;
            for (let i = 0; i < k; i++) {
              const x = lerp(0.6, L2 - 0.6, (i + 0.5) / k),
                z = side === 'r' ? zF - x : zB + x;
              if (tower && z > T.z0 - 0.9) continue;
              lancet(mb, x, aisle ? 5.25 : 1.7, 0, 0.8, aisle ? Math.max(1.05, hw - 5.75) : hw - 2.7, lod, trim);
              if (!aisle && i) {
                const bx = lerp(0.6, L2 - 0.6, i / k),
                  zz = side === 'r' ? zF - bx : zB + bx;
                if (!(tower && zz > T.z0 - 0.5)) buttress(mb, bx, 0, hw - 0.4, wall, trim, mat, lod);
              }
            }
          });
        nave('l');
        nave('r');
        if (ai)
          onSide(mb, { x0: ax, x1: ax + ai, z0: zB + 1.2, z1: zF - 1.2 }, s > 0 ? 'r' : 'l', (L2) => {
            const k = Math.max(2, Math.round(L2 / 3.2));
            for (let i = 0; i < k; i++) lancet(mb, (L2 * (i + 0.5)) / k, 1.1, 0, 0.75, 1.9, lod, trim);
          });
        onSide(mb, n0, 'b', (L2) => {
          for (const e of [-1, 0, 1]) lancet(mb, L2 / 2 + e * 1.5, 2.6, 0, 0.9, e ? 2.8 : 3.6, lod, trim);
        });
        // churchyard
        const gx = [[nx, 1.15], ...P.lot.gates.map(([a, c]) => [(a + c) / 2, (c - a) / 2 + 0.05])];
        for (const [a, c] of between(-X, X, gx))
          if (c - a > 0.5) {
            mb.use(wall, mat).box(a + 0.02, 0, Z - 0.36, c - 0.02, 0.6, Z - 0.04, 'xXzZ');
            mb.use(trim, M.STONE).box(a, 0.6, Z - 0.4, c, 0.7, Z, 'xXyYzZ');
            areaRail(
              mb,
              [
                [a + 0.1, Z - 0.2],
                [c - 0.1, Z - 0.2],
              ],
              0.7,
              lod,
              { kerb: false, h: 0.75, step: 0.2 },
            );
          }
        fence(
          mb,
          [
            [X - 0.17, Z - 0.5],
            [X - 0.17, -Z + 0.17],
            [-X + 0.17, -Z + 0.17],
            [-X + 0.17, Z - 0.5],
          ],
          0,
          { kind: 'brick', h: 1.5, hex: P.brick ? wall : STOCK[1], piers: false },
          lod,
        );
        const yx = s > 0 ? n0.x1 + ai : -X,
          yw = s > 0 ? X : n0.x0 - ai;
        if (yw - yx > 2.2)
          for (let i = 0; i < 2; i++)
            yardTree(
              mb,
              (yx + yw) / 2,
              0,
              lerp(zB, zF, 0.2 + i * 0.55),
              Math.min(5, (yw - yx) * 1.3),
              { kind: i ? 'column' : 'round' },
              r,
              lod,
            );
        if (lod) return;
        for (const [a, c] of between(-X + 0.7, X - 0.7, [[nx, 1.8]]))
          for (let x = a + 0.4; x < c - 0.2; x += 1.25)
            for (let k = 0; k < 2; k++) {
              const z = Z - 1.15 - k * 1.3;
              if (z < zF + 1 || r.chance(0.3)) continue;
              const h = r.f(0.6, 1.05),
                w = 0.28;
              mb.use(pal(r, [0xd3d2c8, 0xc6cac8, 0xe0dccd]), M.STONE).box(
                x - w,
                0,
                z - 0.06,
                x + w,
                h,
                z + 0.06,
                r.chance(0.5) ? 'xXYzZ' : 'xXYzZ',
              );
              if (r.chance(0.3)) mb.use(r.pick(BASKET), M.LEAVES).sphere(x, 0.02, z + 0.3, 0.16, 6, 3, { half: true });
            }
        {
          const x = nx + s * 1.75;
          if (Math.abs(x) < X - 1) {
            mb.use(0x34507c, M.WOOD).box(x - 0.55, 0.9, Z - 0.75, x + 0.55, 1.75, Z - 0.67, 'xXyYzZ');
            mb.use(0xf6f2e2, M.PLAIN);
            wallQ(mb, x - 0.45, 1.0, x + 0.45, 1.62, Z - 0.645);
            mb.use(0x34507c, M.WOOD);
            for (const e of [-0.45, 0.45]) mb.cbox(x + e, 0, Z - 0.71, 0.07, 0.9, 0.05, 'xXzZ');
          }
        }
      },
    };
  })(),
});
/** Steep roof with the ridge along z on the box q, gable walls above y. */
function roofTo(mb, q, y, rise, hex, wall, mat, lod, over = 0.3) {
  const o = lod > 1 ? 0 : over,
    cx = (q.x0 + q.x1) / 2,
    h = (q.x1 - q.x0) / 2,
    k = rise / h,
    a = q.z0 - (over ? o * 0.5 : 0),
    c = q.z1 + o * 0.5,
    e = o ? 0.28 : 0.04,
    t = 0.06;
  mb.use(hex, M.ROOF_SHINGLE)
    .quad([q.x0 - e, y - e * k + t, c], [cx, y + rise + t, c], [cx, y + rise + t, a], [q.x0 - e, y - e * k + t, a])
    .quad([cx, y + rise + t, c], [q.x1 + e, y - e * k + t, c], [q.x1 + e, y - e * k + t, a], [cx, y + rise + t, a]);
  mb.use(wall, mat).tri([q.x0, y, q.z1], [q.x1, y, q.z1], [cx, y + rise, q.z1]);
  if (over) mb.tri([q.x1, y, q.z0], [q.x0, y, q.z0], [cx, y + rise, q.z0]);
  if (lod || !o) return;
  mb.use(0xe8e2d2, M.STONE);
  beam(mb, [q.x0 - e, y - e * k - 0.03, c - 0.02], [cx, y + rise - 0.02, c - 0.02], 0.16, 0.16);
  beam(mb, [cx, y + rise - 0.02, c - 0.02], [q.x1 + e, y - e * k - 0.03, c - 0.02], 0.16, 0.16);
  mb.use(mixHex(hex, 0x3a4660, 0.15), M.PLAIN).box(cx - 0.1, y + rise, a, cx + 0.1, y + rise + 0.16, c, 'xXYzZ');
}

// ================================================================================================ board school of 1890 with its playground
L.push({
  id: 'london_school',
  zh: '红砖老学校',
  style: 'london',
  zones: { RES_MID: 0.05, MIXED: 0.035, RES_HIGH: 0.04 },
  w: [17, 34],
  d: [17, 36],
  floors: [2, 4],
  floorH: 4,
  inner: false,
  ...(() => {
    const plan = (b, r) => {
      const { X, Z, H, up } = geo(b),
        u = new Rng(r.uint()),
        wall = u.chance(0.55) ? pal(u, RED) : pal(u, STOCK),
        g = clamp(b.w * 0.05, 0.9, 1.6),
        W = b.w - 2 * g,
        D = clamp(b.d * 0.42, 7, 11),
        n = clamp(b.floors, 2, 3),
        zB = -Z + 1.3,
        zF = zB + D,
        fh = 3.9,
        top = 0.35 + n * fh,
        bay = clamp(W * 0.23, 3.6, 5.2);
      return {
        X,
        Z,
        H,
        up,
        u,
        wall,
        trim: pal(u, [0xf4ece0, 0xf0dcc0]),
        red: pal(u, RED),
        slate: pal(u, u.chance(0.35) ? [0xb5614c, 0xa8685a] : SLATE),
        h: W / 2,
        D,
        n,
        zB,
        zF,
        fh,
        top,
        bay,
        rise: D * 0.42,
        gab: u.pick(['ped', 'ogee', 'step']),
        life: u.uint(),
        Y0: 0.35,
      };
    };
    return {
      far: (b, r) => {
        const P = plan(b, r);
        return {
          color: P.wall,
          roof: P.slate,
          fac: FAR.PUNCHED,
          boxes: [
            [0, (P.zF + P.zB) / 2, P.h * 2, P.D, 0, P.top],
            [0, (P.zF + P.zB) / 2, P.h * 1.6, P.D * 0.55, P.top, P.top + P.rise * 0.75],
          ],
        };
      },
      build(b, mb, lod, rng) {
        const P = plan(b, rng),
          { X, Z, h, n, zB, zF, fh, top, bay, wall, trim, red, slate, rise, Y0 } = P,
          y0 = lod > 1 ? -b.drop : 0,
          r = new Rng(P.life),
          pr = 0.9,
          pav = [
            [-h, -h + bay],
            [-bay / 2, bay / 2],
            [h - bay, h],
          ];
        if (lod > 1) {
          mb.facadeBox(-h, zB, h, zF, y0, top, M.WIN_SCHOOL, 3.4, fh, wall);
          hipRoof(mb, -h, zB, h, zF, top + 0.02, rise, { over: 0.4, hex: slate, mat: M.ROOF_SHINGLE }, lod);
          for (const [a, c] of pav) {
            const x = (a + c) / 2;
            mb.use(wall, M.BRICK).box(a, y0, zF, c, top, zF + pr, 'xXZ');
            mb.use(red, M.BRICK);
            plate(
              mb,
              GABLES[P.gab](c - a, 3.1).map(([p, q]) => [p + x, q + top]),
              zF + pr - 0.4,
              zF + pr,
              { edge: false },
            );
          }
          mb.use(WHITE, M.WOOD).cbox(0, top + rise - 0.25, (zB + zF) / 2, 1.7, 2.6, 1.7, 'xXzZ');
          mb.use(slate, M.ROOF_SHINGLE).cyl(0, top + rise + 2.29, (zB + zF) / 2, 1.35, 1.5, 4, {
            r1: 0.05,
            a0: Math.PI / 4,
            capBottom: true,
          });
          return;
        }
        const lot = lotBase(b, mb, lod, {
          rim: false,
          kind: 'asphalt',
          hex: 0xb3b9c0,
          footprint: [
            { x0: -h, x1: h, z0: zB, z1: zF },
            ...pav.map(([a, c]) => ({ x0: a, x1: c, z0: zF, z1: zF + pr })),
          ],
          yards: [
            { x0: -X, x1: X, z0: Z - 1.6, z1: Z, kind: 'grass' },
            { x0: -1.5, x1: 1.5, z0: Z - 1.6, z1: Z, kind: 'stone' },
          ],
          front: { kind: 'auto', x0: -1.3, x1: 1.3, maxDepth: 1.5 },
        });
        mb.use(wall, M.BRICK).box(-h, 0, zB, h, top, zF, 'xXzZ');
        hipRoof(mb, -h, zB, h, zF, top + 0.02, rise, { over: 0.4, hex: slate, mat: M.ROOF_SHINGLE }, lod);
        const S = { hex: WHITE, nx: 3, ny: 4, lintel: trim, sill: trim },
          wh = 2.45;
        pav.forEach(([a, c], i) => {
          const x = (a + c) / 2,
            z = zF + pr,
            w = c - a;
          mb.use(wall, M.BRICK).box(a, 0, zF, c, top, z, 'xXZ');
          const G = GABLES[P.gab](w, 3.1).map(([p, q]) => [p + x, q + top]);
          mb.use(red, M.BRICK);
          plate(mb, G, z - 0.4, z, { edge: false });
          mb.use(trim, M.CONCRETE);
          for (let j = 1; j < G.length - 1; j++) {
            const p = G[j],
              q = G[j + 1];
            if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.02)
              mb.quad([...p, z], [...p, z - 0.4], [...q, z - 0.4], [...q, z]);
          }
          mb.use(slate, M.ROOF_SHINGLE).box(a, top, zF - 0.6, c, top + 0.02, z - 0.4, 'xXYz');
          for (let f = 0; f < n; f++) {
            const y = Y0 + f * fh;
            if (!f) {
              mb.use(trim, M.PLASTER).box(x - 1.3, 0.02, z, x + 1.3, 3.1, z + 0.12, 'xXYZ');
              door(mb, x, 0.05, z + 0.12, 1.6, 2.15, { kind: 'double', hex: i === 1 ? 0x2f6a58 : 0x9c3a3a }, lod);
              if (!lod) {
                mb.use(red, M.PLAIN);
                wallQ(mb, x - 0.9, 2.42, x + 0.9, 2.86, z + 0.145);
                mb.sign('h', [69, 62, 75][i], x, 2.64, z + 0.17, 1.7, 0.4);
              }
            } else if (w > 4.2)
              for (const e of [-0.24, 0.24])
                win(mb, x + e * w, y + 0.95, z, Math.min(1.7, w * 0.36), wh, { ...S, key: true }, lod);
            else win(mb, x, y + 0.95, z, Math.min(2.2, w - 1.3), wh, { ...S, key: true }, lod);
          }
          if (!lod) windowGeo(mb, x, top + 0.75, z, 0.9, 0.9, { kind: 'round', hex: WHITE, trim }, lod);
        });
        for (const [a, c] of [
          [-h + bay, -bay / 2],
          [bay / 2, h - bay],
        ]) {
          const L2 = c - a,
            k = Math.max(1, Math.round(L2 / 2.9));
          for (let i = 0; i < k; i++)
            for (let f = 0; f < n; f++)
              win(mb, lerp(a, c, (i + 0.5) / k), Y0 + f * fh + 0.95, zF, Math.min(2.1, L2 / k - 0.7), wh, S, lod);
          if (!lod)
            for (let f = 1; f <= n; f++)
              course(mb, a, c, Y0 + f * fh - (f === n ? 0.42 : 0.1), zF, 0.28, 0.06, red, M.BRICK, 'yYZ');
        }
        if (!lod)
          for (const [a, c] of pav)
            for (let f = 1; f <= n; f++)
              course(mb, a, c, Y0 + f * fh - (f === n ? 0.42 : 0.1), zF + pr, 0.28, 0.06, red, M.BRICK, 'xXyYZ');
        const main = { x0: -h, x1: h, z0: zB, z1: zF };
        for (const f of 'lr')
          onSide(mb, main, f, (L2) => {
            for (let i = 0; i < n; i++)
              for (const e of [0.28, 0.72])
                winB(mb, L2 * e, Y0 + i * fh + 1.1, 0, 1.4, 2, { sill: trim, lintel: trim }, lod);
          });
        onSide(mb, main, 'b', (L2) => {
          const k = Math.round(L2 / (lod ? 7 : 3.4));
          for (let i = 0; i < k; i++)
            for (let j = 0; j < n; j++)
              winB(mb, (L2 * (i + 0.5)) / k, Y0 + j * fh + 1.1, 0, 1.6, 2, { sill: trim, lintel: trim }, lod);
        });
        const cz = (zB + zF) / 2,
          cy = top + rise - 0.25;
        mb.use(WHITE, M.WOOD).cbox(0, cy, cz, 1.7, 1.1, 1.7, 'xXzZ');
        if (!lod) mb.use(trim, M.PLASTER).cbox(0, cy + 1.1, cz, 2, 0.14, 2, 'xXyYzZ');
        for (const a of [-1, 1])
          for (const c of [-1, 1])
            mb.use(WHITE, M.PLAIN).cbox(a * 0.68, cy + 1.24, cz + c * 0.68, 0.18, 1.3, 0.18, 'xXzZ');
        mb.use(slate, M.ROOF_SHINGLE).cyl(0, cy + 2.54, cz, 1.35, 1.5, lod ? 4 : 8, {
          r1: 0.05,
          a0: Math.PI / 4,
          capBottom: true,
        });
        if (!lod) {
          mb.use(0xe0b03c, M.PLAIN).cyl(0, cy + 1.75, cz, 0.36, 0.5, 9, { r1: 0.16, cap: true, capBottom: true });
          mb.use(IRON, M.PLAIN)
            .cyl(0, cy + 4, cz, 0.03, 1.1, 5)
            .cbox(0.05, cy + 4.6, cz, 0.7, 0.05, 0.03, 'xXyYzZ');
        }
        const re = h - (zF - zB) / 2,
          sx = [0.3, -0.3].some((k) => Math.abs(h * 0.55 + k - re) < 0.1) ? h * 0.55 - 0.2 : h * 0.55;
        /* off the end of the ridge tiles */ for (const e of [-1, 1])
          stack(mb, e * sx - 0.3, e * sx + 0.3, cz - 0.8, cz + 0.8, top + rise * 0.5, top + rise + 1.4, wall, 4, lod);
        // playground
        const G = [[0, 1.35], ...lot.gates.map(([a, c]) => [(a + c) / 2, (c - a) / 2 + 0.06])];
        for (const [a, c] of between(-X, X, G))
          if (c - a > 0.5) {
            mb.use(wall, M.BRICK).box(a + 0.02, 0, Z - 0.34, c - 0.02, 0.8, Z - 0.06, 'xXzZ');
            mb.use(trim, M.CONCRETE).box(a, 0.8, Z - 0.38, c, 0.89, Z - 0.02, 'xXyYzZ');
            areaRail(
              mb,
              [
                [a + (Math.abs(a) < 2 ? 0.6 : 0.1), Z - 0.2],
                [c - (Math.abs(c) < 2 ? 0.6 : 0.1), Z - 0.2],
              ],
              0.89,
              lod,
              { kerb: false, h: 1, step: 0.24 },
            );
          }
        for (const e of [-1, 1])
          if (Math.abs(e * 1.6) < X) {
            mb.use(wall, M.BRICK).cbox(e * 1.65, 0.89, Z - 0.2, 0.5, 1.3, 0.34, 'xXzZ');
            mb.use(trim, M.CONCRETE).cbox(e * 1.65, 2.19, Z - 0.2, 0.62, 0.12, 0.38, 'xXyYzZ');
          }
        fence(
          mb,
          [
            [X - 0.17, Z - 0.5],
            [X - 0.17, -Z + 0.17],
            [-X + 0.17, -Z + 0.17],
            [-X + 0.17, Z - 0.5],
          ],
          0,
          { kind: 'brick', h: 2, hex: wall, piers: false },
          lod,
        );
        const z0 = zF + pr + 0.8,
          z1 = Z - 1.8,
          dd = z1 - z0;
        for (let x = -X + 2.2; x <= X - 2.1; x += (2 * X - 4.4) / 3)
          if (Math.abs(x) > 2.6) yardTree(mb, x, 0, Z - 1.7, 3.6, { kind: P.life % 2 ? 'round' : 'sakura' }, r, lod);
        if (lod || dd < 1.5) return;
        const y = LAYER.MARKING,
          line = (a, c, e, f, hex) => mb.use(hex, M.PLAIN).box(a, y, c, e, y, f, 'Y');
        {
          const x = -h * 0.55,
            w = 0.55,
            m = Math.min(7, Math.floor((dd - 0.4) / w));
          for (let i = 0; i < m; i++) {
            const two = i % 3 === 1;
            for (const e of two ? [-0.3, 0.3] : [0])
              line(x + e - 0.25, z0 + i * w + 0.03, x + e + 0.25, z0 + (i + 1) * w - 0.03, BASKET[i % 5]);
          }
        }
        if (dd > 3.4) {
          const a = X * 0.16 + 1.2,
            c = X - 1.6;
          line(a, z0, c, z0 + 0.08, 0xf8f8f4);
          line(a, z1 - 0.4, c, z1 - 0.32, 0xf8f8f4);
          line(a, z0 + 0.1, a + 0.08, z1 - 0.42, 0xf8f8f4);
          line(c - 0.08, z0 + 0.1, c, z1 - 0.42, 0xf8f8f4);
          at(mb, c + 0.55, 0, (z0 + z1) / 2, -HALF, () => {
            mb.use(0x55657e, M.PLAIN).cyl(0, 0, 0, 0.06, 3, 6);
            mb.use(0xf4f4f0, M.PLAIN).box(-0.6, 2.5, 0.09, 0.6, 3.3, 0.14, 'xXyYzZ');
            mb.use(0xe5522f, M.PLAIN);
            for (let i = 0; i < 8; i++) {
              const p = (k) => [Math.cos((k / 8) * TAU) * 0.23, 2.62, 0.4 + Math.sin((k / 8) * TAU) * 0.23];
              beam(mb, p(i), p(i + 1), 0.03, 0.03, false);
            }
          });
        }
        bench(mb, 2.4, 0, zF + pr + 0.45 - (h - bay > 3.3 ? 0.6 : 0), 0, lod);
        for (let i = 0; i < 3; i++) prop(mb, 'bicycle_parked', -h + bay + 0.6 + i * 0.55, 0, zF + 1, 0, 1, i + 1);
      },
    };
  })(),
});

// ================================================================================================ garden squares
/** Low round step with a kerb, everything on it is `at` its top. */
const plinth = (mb, x, z, r, h, hex, mat, lod) =>
  mb
    .use(0xe3dfd4, M.CONCRETE)
    .cyl(x, 0, z, r, h, lod ? 12 : 28, { cap: false })
    .use(hex, mat)
    .cyl(x, h - 0.001, z, r, 0.001, lod ? 12 : 28, { cap: true });
for (const [id, zh, play] of [
  ['london_square', '花园广场（正式）', false],
  ['london_square_lawn', '花园广场（草坪与球场）', true],
])
  L.push({
    id,
    zh,
    style: 'london',
    use: 'garden_square',
    zones: { RES_MID: 1, MIXED: 1, RES_HIGH: 1 },
    w: [24, 112],
    d: [19, 82],
    floors: [1, 1],
    floorH: 3,
    inner: undefined,
    ...(() => {
      const plan = (b, r) => {
        const { X, Z, H, up } = geo(b),
          u = new Rng(r.uint()),
          grass = pal(u, [0x9dcf76, 0xa6d27c, 0x94c870]),
          m = clamp(Math.min(b.w, b.d) * 0.1, 2.6, 4.5),
          T = [];
        const step = u.f(7.5, 9.5),
          ring = (L2, k) => {
            const n = Math.max(1, Math.round((L2 - 4) / step));
            for (let i = 0; i < n; i++) T.push(k((i + 0.5) / n));
          };
        ring(b.w, (t) => [lerp(-X + 1, X - 1, t), -Z + m]);
        ring(b.w, (t) => [lerp(-X + 1, X - 1, t), Z - m]);
        if (b.d > 26) {
          ring(b.d - 2 * m - 4, (t) => [-X + m, lerp(-Z + m + 3, Z - m - 3, t)]);
          ring(b.d - 2 * m - 4, (t) => [X - m, lerp(-Z + m + 3, Z - m - 3, t)]);
        }
        return {
          X,
          Z,
          H,
          up,
          u,
          grass,
          m,
          T: T.filter(([x]) => Math.abs(x) > 2.4),
          kind: u.pick(['statue', 'fountain', 'statue', 'pavilion']),
          sp: u.pick(['tree_zelkova', 'tree_camphor', 'tree_round_s']),
          tone: u.pick([0x6fb45c, 0x5ba35a, 0x7cbc62]),
          life: u.uint(),
        };
      };
      return {
        far: (b, r) => {
          const P = plan(b, r);
          return {
            color: P.grass,
            roof: P.tone,
            fac: FAR.PLAIN,
            boxes: [
              [0, 0, b.w, b.d, 0, 0.35],
              [0, -P.Z + P.m, b.w * 0.86, P.m * 1.1, 1, 6],
              [0, P.Z - P.m, b.w * 0.86, P.m * 1.1, 1, 6],
            ],
          };
        },
        build(b, mb, lod, rng) {
          const P = plan(b, rng),
            { X, Z, m, T, grass, u, kind } = P,
            r = new Rng(P.life);
          if (lod > 1) {
            mb.use(grass, M.GRASS).box(-X, -b.drop, -Z, X, 0.02, Z, 'xXYzZ');
            mb.use(P.tone, M.LEAVES);
            const s = Math.max(1, Math.ceil(T.length / 9));
            T.forEach(([x, z], i) => {
              if (i % s === 0) mb.cyl(x, 2.4, z, 3, 5, 4, { r1: 1.2, cap: false });
            });
            return;
          }
          const pw = 1.2,
            gr = { hex: grass, mat: M.GRASS },
            pi = m + 2.6,
            ix = X - pi,
            iz = Z - pi,
            R = clamp(Math.min(X, Z) * 0.3, 2.6, 6),
            path = { hex: 0xe2d6bc, mat: M.GRAVEL },
            cx = play && b.w > 44 ? -X * 0.36 : 0,
            court = play && ix > 14 && iz > 6.4; // walk all round, cross walks, middle
          const A = [
            { x0: -X, x1: X, z0: -Z, z1: Z, ...gr },
            { x0: -ix - pw, x1: ix + pw, z0: -iz - pw, z1: iz + pw, ...path },
            { x0: -ix, x1: ix, z0: -iz, z1: iz, ...gr },
            { x0: -1, x1: 1, z0: iz, z1: Z, ...path },
          ];
          if (!play) A.push({ x0: -1, x1: 1, z0: -iz, z1: iz, ...path }, { x0: -ix, x1: ix, z0: -1, z1: 1, ...path });
          else A.push({ x0: cx - 1, x1: cx + 1, z0: 0, z1: iz, ...path });
          if (court) A.push({ x0: X * 0.36 - 9, x1: X * 0.36 + 9, z0: -5.2, z1: 5.2, hex: 0x8fc29a, mat: M.COURT });
          const lot = lotBase(b, mb, lod, {
            rim: false,
            yards: A,
            hex: grass,
            mat: M.GRASS,
            front: { kind: 'auto', x0: -1.4, x1: 1.4, maxDepth: 3 },
          });
          // iron railing with stone piers, privet behind it
          const ins = 0.22,
            loop = [
              [X - ins, Z - ins],
              [X - ins, -Z + ins],
              [-X + ins, -Z + ins],
              [-X + ins, Z - ins],
            ],
            ga = [[0, 1.45], ...lot.gates.map(([a, c]) => [(a + c) / 2, (c - a) / 2 + 0.1])],
            fr = between(-X + ins, X - ins, ga),
            rail = (p) => {
              if (lod) return;
              strip(mb.use(0xe0dccf, M.CONCRETE), p, 0.24, 0, 0.3);
              railing(mb, p, 0.3, { kind: 'bars', h: 1.05, hex: IRON, step: 0.38 }, lod);
            };
          for (let i = 0; i < 3; i++) {
            const a = loop[i],
              c = loop[i + 1],
              n = Math.max(1, Math.ceil(Math.hypot(a[0] - c[0], a[1] - c[1]) / 14));
            for (let k = 0; k < n; k++) {
              const p = (t) => [lerp(a[0], c[0], t), lerp(a[1], c[1], t)],
                e = 0.12 / Math.hypot(a[0] - c[0], a[1] - c[1]);
              rail([p(k / n + e), p((k + 1) / n - e)]);
              if (!lod) {
                const q = p(k / n);
                mb.use(0xe6e1d4, M.STONE).cbox(q[0], 0, q[1], 0.36, 1.5, 0.36, 'xXzZY');
              }
            }
          }
          for (const [a, c] of fr) {
            const n = Math.max(1, Math.ceil((c - a) / 14));
            for (let k = 0; k < n; k++)
              rail([
                [lerp(a, c, k / n) + 0.2, Z - ins],
                [lerp(a, c, (k + 1) / n) - (k === n - 1 ? 0.2 : -0.2), Z - ins],
              ]);
          }
          if (!lod) {
            mb.use(0xe6e1d4, M.STONE).cbox(-X + ins, 0, Z - ins, 0.36, 1.5, 0.36, 'xXzZY');
            for (const g of ga.slice(0, 1))
              for (const s of [-1, 1]) {
                mb.use(0xe6e1d4, M.STONE).cbox(s * (g[1] + 0.1), 0, Z - 0.3, 0.44, 1.9, 0.44, 'xXzZ');
                mb.cbox(s * (g[1] + 0.1), 1.9, Z - 0.3, 0.56, 0.14, 0.56, 'xXyYzZ');
                lantern(mb, s * (g[1] + 0.1), 2.62, Z - 0.3, 0.2, { hex: 0xffe9b8 }, lod);
              }
          }
          const hd = (p) => fence(mb, p, 0, { kind: 'hedge', h: 1.25, w: 0.42, hex: P.tone, piers: false }, lod);
          hd([
            [X - 1.05, Z - 1.05],
            [X - 1.05, -Z + 1.05],
            [-X + 1.05, -Z + 1.05],
            [-X + 1.05, Z - 1.05],
          ]);
          for (const [a, c] of between(
            -X + 2,
            X - 2,
            ga.map(([x, w]) => [x, w + 0.7]),
          ))
            if (c - a > 1)
              hd([
                [a, Z - 1.05],
                [c, Z - 1.05],
              ]);
          for (const [x, z] of T) {
            prop(mb, P.sp, x, 0, z, r.f(0, TAU), clamp(m / 5.2, 0.5, 0.85) * r.f(0.9, 1.08), r.i(1, 999));
          }
          // middle
          if (kind === 'fountain' || play) {
            const h = 0.12;
            if (!play) plinth(mb, cx, 0, R, h, 0xe6ddcb, M.PAVING, lod);
            const rr = play ? R * 1.05 : R * 0.55,
              z = play ? -iz * 0.3 : 0,
              y = play ? 0 : h;
            if (!play || iz > rr + 1.4) {
              mb.use(0xe3dfd4, M.STONE).cyl(cx, y, z, rr, 0.5, lod ? 12 : 24, { cap: false });
              const n = lod ? 12 : 24,
                p = (q, i) => [cx + Math.cos((i / n) * TAU) * q, z - Math.sin((i / n) * TAU) * q];
              for (let i = 0; i < n; i++) {
                const a = p(rr, i),
                  c = p(rr, i + 1),
                  d = p(rr - 0.35, i + 1),
                  e = p(rr - 0.35, i);
                mb.quad([a[0], y + 0.5, a[1]], [c[0], y + 0.5, c[1]], [d[0], y + 0.5, d[1]], [e[0], y + 0.5, e[1]]);
                mb.quad([e[0], y + 0.5, e[1]], [d[0], y + 0.5, d[1]], [d[0], y + 0.34, d[1]], [e[0], y + 0.34, e[1]]);
              }
              mb.use(0x7cc4e8, M.WATER_STILL).cyl(cx, y + 0.3, z, rr - 0.35, 0.04, n, { cap: true });
              if (!lod) {
                mb.use(0xe3dfd4, M.STONE)
                  .cyl(cx, y + 0.34, z, 0.28, 1.1, 10, { r1: 0.18, cap: false })
                  .cyl(cx, y + 1.44, z, 0.2, 0.25, 14, { r1: 0.95, cap: false });
                mb.use(0xbfe6f6, M.WATER_STILL).cyl(cx, y + 1.6, z, 0.86, 0.02, 14);
                mb.use(0xe3dfd4, M.STONE).cyl(cx, y + 1.62, z, 0.12, 0.6, 8, { r1: 0.06 });
                mb.use(0xe8f7fd, M.PLAIN).cyl(cx, y + 2.2, z, 0.05, 0.7, 6, { r1: 0.14, cap: false });
              }
            }
          } else if (kind === 'statue') {
            plinth(mb, 0, 0, R, 0.12, 0xe6ddcb, M.PAVING, lod);
            mb.use(0xe3dfd4, M.STONE);
            if (lod) mb.cbox(0, 0.12, 0, 1.2, 4, 1.2, 'xXYzZ');
            else {
              mb.cbox(0, 0.12, 0, 2.4, 0.25, 2.4, 'xXYzZ')
                .cbox(0, 0.37, 0, 1.9, 0.25, 1.9, 'xXYzZ')
                .cbox(0, 0.62, 0, 1.3, 1.7, 1.3, 'xXzZ')
                .cbox(0, 2.32, 0, 1.55, 0.16, 1.55, 'xXyYzZ');
              mb.use(0x7fae9e, M.PLAIN);
              mb.cyl(0, 2.48, 0, 0.42, 1.35, 9, { r1: 0.24, cap: false }).cyl(0, 3.83, 0, 0.3, 0.55, 8, { r1: 0.2 });
              mb.sphere(0, 4.58, 0, 0.2, 8, 6);
              beam(mb, [0.2, 4.2, 0], [0.62, 4.75, 0.2], 0.13, 0.13);
              beam(mb, [-0.22, 4.25, 0], [-0.42, 3.6, 0.15], 0.13, 0.13);
            }
          } else {
            plinth(mb, 0, 0, R, 0.12, 0xe6ddcb, M.PAVING, lod);
            const q = Math.min(R - 0.6, 2.6);
            for (let i = 0; i < 8; i++)
              column(
                mb,
                Math.cos((i / 8) * TAU + 0.39) * q,
                Math.sin((i / 8) * TAU + 0.39) * q,
                0.12,
                2.9,
                0.11,
                WHITE,
                lod,
              );
            mb.use(WHITE, M.PLASTER).cyl(0, 2.9, 0, q + 0.25, 0.25, lod ? 8 : 16, { capBottom: true });
            mb.use(0x8fbfb0, M.ROOF_METAL).cyl(0, 3.15, 0, q + 0.3, 1.5, lod ? 8 : 16, { r1: 0.1, cap: true });
            if (!lod) mb.use(0xe6c67a, M.PLAIN).sphere(0, 4.8, 0, 0.18, 8, 6);
          }
          if (court) {
            const X0 = X * 0.36,
              y = LAYER.MARKING,
              ln = (a, c, e, f) => mb.use(0xf8f8f4, M.PLAIN).box(X0 + a, y, c, X0 + e, y, f, 'Y');
            if (!lod) {
              ln(-8, -3.7, 8, -3.62);
              ln(-8, 3.62, 8, 3.7);
              ln(-8, -3.6, -7.92, 3.6);
              ln(7.92, -3.6, 8, 3.6);
              ln(-4.1, -3.6, -4.02, 3.6);
              ln(4.02, -3.6, 4.1, 3.6);
              ln(-4, -0.04, 4, 0.04);
              mb.use(0xf4f4f0, M.MESH).box(X0, 0.05, -4, X0, 0.95, 4, 'xX');
              mb.use(IRON, M.PLAIN);
              for (const s of [-1, 1]) mb.cbox(X0, 0, s * 4.1, 0.08, 1.05, 0.08, 'xXYzZ');
            }
            fence(
              mb,
              [
                [X0 + 8.9, 5.1],
                [X0 + 8.9, -5.1],
                [X0 - 8.9, -5.1],
                [X0 - 8.9, 5.1],
              ],
              0,
              { kind: 'mesh', h: 2.6, hex: 0x7fa896 },
              lod,
            );
          }
          if (lod) return; // benches, beds, shrubs, summer house
          const n = clamp(Math.floor(ix / 5), 1, 6),
            bz = iz + pw + 0.45;
          for (let i = 0; i < n; i++)
            for (const s of [-1, 1]) {
              const x = lerp(2.6, ix - 1.2, n > 1 ? i / (n - 1) : 0.5);
              if (T.some(([a, c]) => Math.hypot(a - s * x, c - bz) < 1.3) || r.chance(0.25)) continue;
              bench(mb, s * x, 0, bz, Math.PI, lod);
              if (iz > 5.5) bench(mb, s * x, 0, -bz, 0, lod);
            }
          const bed = (x0, z0, x1, z1) => {
            mb.use(0xb39a7a, M.SOIL).box(x0, 0, z0, x1, 0.14, z1, 'xXYzZ');
            const kx = Math.max(1, Math.round((x1 - x0) / 0.75)),
              kz = Math.max(1, Math.round((z1 - z0) / 0.7)),
              c1 = r.pick(BASKET);
            for (let i = 0; i < kx; i++)
              for (let k = 0; k < kz; k++)
                mb.use((i + k) % 2 ? c1 : i % 4 === 0 ? 0xf6f2e2 : mixHex(c1, WHITE, 0.4), M.LEAVES).sphere(
                  lerp(x0, x1, (i + 0.5) / kx),
                  0.12,
                  lerp(z0, z1, (k + 0.5) / kz),
                  0.31,
                  5,
                  2,
                  { half: true, sy: 1.1 },
                );
          };
          if (!play && ix > R + 4 && iz > 3.6)
            for (const sx of [-1, 1])
              for (const sz of [-1, 1]) {
                const L2 = Math.min(ix - R - 2.4, 6);
                bed(
                  Math.min(sx * (R + 1), sx * (R + 1 + L2)),
                  sz > 0 ? 1.7 : -2.8,
                  Math.max(sx * (R + 1), sx * (R + 1 + L2)),
                  sz > 0 ? 2.8 : -1.7,
                );
                if (iz > 6) shrub(mb, sx * (ix - 1.5), 0, sz * (iz - 1.5), 0.8, r, lod);
                if (iz > 8 && ix > 10) yardTree(mb, sx * ix * 0.6, 0, sz * iz * 0.62, 4.2, { kind: 'sakura' }, r, lod);
              }
          if (play) {
            if (!court && ix > 6 && iz > 4) {
              for (const s of [-1, 1])
                yardTree(mb, s * ix * 0.62 + cx * 0.2, 0, iz * 0.5, 4, { kind: s > 0 ? 'sakura' : 'round' }, r, lod);
              bed(ix * 0.5, -iz + 0.8, ix - 0.8, -iz + 1.9);
            } else if (court && iz > 9) prop(mb, 'park_swing', cx - X * 0.24, 0, iz * 0.55, 0, 1, 3);
          }
          const hx = X - m - 0.3;
          if (P.life % 2 && Z > 13 && !T.some(([a, c]) => Math.hypot(a - hx, c) < 2.6))
            gardenShed(mb, X - 3.6, -1, 2, 2, 0, { wood: true, h: 2.1 }, lod);
        },
      };
    })(),
  });
archetypes.forEach(fitHouse); // far boxes and the colours of the simpler levels follow the mesh
