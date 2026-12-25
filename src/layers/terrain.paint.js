// What the bare ground looks like at any place of the city. Pure function of position, height, gradient and zone, shared by
// the near terrain (src/layers/terrain.js, per vertex) and the far colour map (gen/lib/groundmap.mjs, per pixel), so that the
// switch between both cannot be seen. Change colours here, then bake again (gen/run.mjs --only 90).
//   const p = new Paint(zoneAt); p.bounds(x0, z0, x1, z1); p.at(x, z, y, gx, gz, mode); -> p.r p.g p.b (0..255 sRGB) p.mat p.key
// Places with equal key are one painted patch, a change of key is a crisp border. zoneAt(x, z) returns a zone id.
import { ZONES as Z } from '../../core/constants.js';
import { M } from '../../core/matids.js';
import { Noise } from '../../core/noise.js';
import { catmull, closestOnLine } from '../../core/geo.js';
import { COAST, COAST_TYPE, DISTRICTS, ISLANDS } from '../../plan/masterplan.js';
import { CROPS, CROP_NAMES, cropFor, kindOf } from '../../core/crops.js';

export const FLOOR = 0; // ground under the trees (lod 0 and 1, where vegetation stands on it)
export const CANOPY = 1; // forests painted as seen from above (lod 2 and the far map)

// --- noise: cheap hashed value noise in [0,1]
const h2 = (x, y, s) => {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};
const r01 = (x, y, s) => h2(x, y, s) / 4294967296;
export function vn(x, y, s) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = r01(i, j, s),
    b = r01(i + 1, j, s),
    c = r01(i, j + 1, s),
    d = r01(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const vn2 = (x, y, s) => vn(x, y, s) * 0.68 + vn(x * 2.17 + 3.1, y * 2.17 - 7.7, s + 1) * 0.32;
const sm = (a, b, x) => {
  const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
const step3 = (v, a = 0.38, b = 0.62) => (v < a ? 0 : v < b ? 1 : 2);

// --- surfaces: [material, three tones from dark to light]
const S = {
  LAWN: [M.GRASS, 0x92ca70, 0x9ed079, 0xabd782],
  GRASS: [M.GRASS, 0x9bc873, 0xa8cf7e, 0xb6d68b],
  MEADOW: [M.GRASS, 0x96c26c, 0xa9cc79, 0xbdd488],
  YARD: [M.GRASS, 0xb3cd92, 0xbfd39d, 0xcad9aa],
  DRY: [M.GRASS, 0xb9c38b, 0xc4c998, 0xcfcfa6],
  PAVE: [M.PAVING, 0xd0d1cf, 0xd6d6d2, 0xdcdbd5],
  STONE: [M.PAVING, 0xd6d0c4, 0xdcd6ca, 0xe2dccf],
  COOL: [M.PAVING, 0xccd2d7, 0xd3d8db, 0xd9dddf],
  CONCRETE: [M.CONCRETE, 0xc4c9cc, 0xcbcfd1, 0xd2d5d5],
  YARDC: [M.CONCRETE, 0xcac8c1, 0xd1cec7, 0xd8d5cd],
  SOIL: [M.SOIL, 0xc0ae92, 0xc9b89d, 0xd3c4ab],
  DUST: [M.SOIL, 0xcac1ae, 0xd1c9b7, 0xd9d1c1],
  GRAVEL: [M.GRAVEL, 0xc3c0b6, 0xccc9bf, 0xd5d2c8],
  BALLAST: [M.GRAVEL, 0xb4aca4, 0xbdb5ac, 0xc6beb4],
  PEBBLE: [M.GRAVEL, 0xbfc3bf, 0xc9ccc6, 0xd4d5cd],
  SAND: [M.SAND, 0xeadcb8, 0xf0e4c4, 0xf5ebd0],
  WET: [M.SAND, 0xcdbf9f, 0xd6c9aa, 0xddd2b6],
  MUD: [M.SAND, 0xb3ac93, 0xbeb79d, 0xc8c2a9],
  BEDSEA: [M.SAND, 0x8fc4c4, 0xa6d0c6, 0xc9d8bf],
  BEDRIVER: [M.GRAVEL, 0x9fb5ab, 0xafc0b2, 0xbfcabb],
  FLOOR: [M.GRASS, 0x66a25a, 0x74ac62, 0x84b76c],
  LITTER: [M.GRASS, 0x74a05c, 0x82ab63, 0x92b56e],
  TURF: [M.GRASS, 0x9dce77, 0xa3d27c, 0xa9d582],
  VERGE: [M.GRASS, 0x9acb75, 0x9fcf7a, 0xa4d37f],
  COVER: [M.GRASS, 0x8bc36d, 0x90c771, 0x95cb75],
  KEPT: [M.GRAVEL, 0xbfc4c6, 0xc4c9cb, 0xc9cdcf],
  QUAY: [M.CONCRETE, 0xc9cdcf, 0xcdd1d2, 0xd1d4d4],
  SCREE: [M.GRAVEL, 0xb6b2a8, 0xc0bcb1, 0xcac6bb],
  ALPINE: [M.GRASS, 0xa3bb74, 0xb2c682, 0xc1cf92],
  TALL: [M.GRASS, 0x83b562, 0x8fbe67, 0xc3cf7c],
};
const SK = Object.keys(S),
  SI = Object.fromEntries(SK.map((k, i) => [k, i]));
// Zone -> main surface, second surface, share of the second, patch size in m, third, share of the third. The blocks bring their own ground
// (src/layers/blocks.js), so in the city this is the land that is left between streets, expressways, railways and shores: kept verge with beds of
// ground cover. BEYOND = [distance to the next road, surface farther away]. Paint.ways adds clean gravel along tracks and under decks.
const CITY = ['VERGE', 'COVER', 0.24, 44];
const T = {
  [Z.NONE]: ['MEADOW', 'GRASS', 0.4, 70],
  [Z.CBD]: CITY,
  [Z.COMMERCIAL]: CITY,
  [Z.MIXED]: CITY,
  [Z.RES_HIGH]: CITY,
  [Z.RES_MID]: CITY,
  [Z.RES_LOW]: CITY,
  [Z.DANCHI]: CITY,
  [Z.OLDTOWN]: CITY,
  [Z.VERTICAL]: CITY,
  [Z.CIVIC]: CITY,
  [Z.RESORT]: CITY,
  [Z.TECH]: CITY,
  [Z.WATERFRONT]: CITY,
  [Z.HERITAGE]: CITY,
  [Z.POOR]: ['VERGE', 'YARD', 0.4, 34],
  [Z.INDUSTRIAL]: ['VERGE', 'COVER', 0.16, 60],
  [Z.PORT]: ['VERGE', 'COVER', 0.12, 70],
  [Z.RAILYARD]: ['VERGE', 'COVER', 0.2, 50],
  [Z.AIRPORT]: ['TURF', 'GRASS', 0.16, 190],
  [Z.PARK]: ['LAWN', 'GRASS', 0.36, 60],
  [Z.HILLSIDE]: ['GRASS', 'COVER', 0.34, 40],
  [Z.SUBURB]: ['VERGE', 'GRASS', 0.4, 60],
  [Z.RIVERSIDE]: ['GRASS', 'MEADOW', 0.42, 65, 'TALL', 0.27],
  [Z.FARM]: ['MEADOW'],
  [Z.FOREST]: ['FLOOR'],
  [Z.WATER]: ['BEDSEA'],
};
const BEYOND = { [Z.PORT]: [16, 'QUAY'], [Z.RAILYARD]: [15, 'KEPT'] };
const CITYLAND = new Set([Z.RES_MID, Z.RES_LOW, Z.DANCHI, Z.POOR, Z.CIVIC, Z.HERITAGE, Z.TECH, Z.SUBURB, Z.HILLSIDE]);
const paved = new Set([
  Z.CBD,
  Z.COMMERCIAL,
  Z.MIXED,
  Z.VERTICAL,
  Z.PORT,
  Z.INDUSTRIAL,
  Z.WATERFRONT,
  Z.RES_HIGH,
  Z.RESORT,
  Z.OLDTOWN,
  Z.AIRPORT,
]);
const FARMS = DISTRICTS.filter((d) => d.zone === 'FARM').map((d) => ({
  x: d.x,
  z: d.z,
  c: Math.cos((d.ang * Math.PI) / 180),
  s: Math.sin((d.ang * Math.PI) / 180),
  k: kindOf(d),
}));
const AIR = ISLANDS.find((i) => i.id === 'airport'),
  MOWN = 47; // width of the lanes
let coastLine = null;
const NATURAL = ISLANDS.filter((i) => i.kind === 'natural');
export const coastType = (x) => COAST_TYPE.find((q) => x / 1000 >= q.x0 && x / 1000 < q.x1)?.t || 'beach';

// Every block of 200 x 120 m has a grass verge on its border (vegetation.js plants windbreaks there) and a farm track beside it, on the
// side of larger u, v. Grass banks (half width BUND) lie between the parcels of a block, terraces have one along the lower BANK of
// each step. terrain.js cuts them exactly with fieldPieces().
export const VERGE = 1,
  TRACK = 3.8,
  BUND = 0.5,
  BANK = 0.2; // verge -VERGE..VERGE, track VERGE..TRACK
const BU = 200,
  BV = 120,
  PU = 33.34,
  PV = 30,
  TRACK_HEX = 0xd6cfb4,
  BUND_HEX = 0x8cbd69;
/** 0 = no terrace here, else height of the steps */
export const T1 = 0.065,
  terraceStep = (slope) => (slope > T1 ? 2.2 : 0); // steeper than 0.24 is meadow
export const terraceWarp = (x, z) => vn(x / 90, z / 90, 71) * 1.2;
// Four steps lie over each other in one bed: they share the borders and the crop, only the tone changes from step to step (a crop of its own for
// every step looks like a comb from the air). Rice, tea, orchards and grass only: a slope reads as
// one green bank with fine contour lines.
const BED = 2,
  terraceShift = (k) => r01(k >> BED, 3, 72),
  terraceU = (x, z, k) => Math.floor((x * 0.8 + z * 0.6) / 140 + terraceShift(k));
const CALM = CROP_NAMES.map((n, i) => ({ soil: 1, greens: 1, wheat: 0, rape: 2, flowers: 8 })[n] ?? i); // 0 to 2 rice, 8 fallow
const parcel = (id, big, kind) => ({ id, crop: cropFor(((id & 255) < 165 ? big : id) / 4294967296, kind) }),
  terrace = (k, u, kind) => ({ id: h2(k, u, 73), crop: CALM[cropFor(h2(k >> BED, u, 74) / 4294967296, kind)] });
/** Index of the farm district whose direction the fields follow. */
export function farmOf(x, z) {
  let i = 0,
    bd = 1e18;
  for (let k = 0; k < FARMS.length; k++) {
    const q = FARMS[k],
      d = (x - q.x) ** 2 + (z - q.z) ** 2;
    if (d < bd) {
      bd = d;
      i = k;
    }
  }
  return i;
}
const turned = (bu, bv) => r01(bu, bv, 75) < 0.4,
  joined = (bu, bv, i, j) => r01(bu * 7 + i, bv * 7 + j, 76) < 0.3,
  HOME = { x: 0, z: 0, c: 1, s: 0, k: 0 };
const fu = (f, x, z) => (x - f.x) * f.c + (z - f.z) * f.s,
  fv = (f, x, z) => (z - f.z) * f.c - (x - f.x) * f.s;
/** The parcel of farmland at a place: { id, crop } (crop: index into core/crops.js). Flat land has 30 x 100 m paddies in the
 *  direction of the farm district, gentle slopes have terraces that follow the contour lines.
 *  src/systems/backdrop.js repeats the flat pattern outside the map: keep the hashes. */
export function fieldAt(x, z, y = 0, slope = 0) {
  const st = terraceStep(slope);
  if (st) {
    const k = Math.floor((y + terraceWarp(x, z)) / st);
    return terrace(k, terraceU(x, z, k), (FARMS[farmOf(x, z)] || HOME).k);
  }
  return flatField(FARMS[farmOf(x, z)] || HOME, x, z);
}
function flatField(f, x, z) {
  let id, big;
  {
    const u = fu(f, x, z),
      v = fv(f, x, z),
      bu = Math.floor(u / BU),
      bv = Math.floor(v / BV),
      turn = turned(bu, bv);
    const pu = u - bu * BU,
      pv = v - bv * BV,
      i = turn ? Math.floor(pu / PU) : Math.floor(pu / 100),
      j = turn ? 0 : Math.floor(pv / PV);
    const m = joined(bu, bv, turn ? i >> 1 : i, j >> 1);
    id = h2(bu * 8 + (m && turn ? i & ~1 : i), bv * 8 + (m && !turn ? j & ~1 : j), 77);
    big = h2(bu, bv, 78);
  }
  return parcel(id, big, f.k);
}
/** The same farmland from afar, r g b into o: every border is the mean over a square of 10 m, terraces are the mean of the steps that the
 *  square covers with their banks. A point sample here would give teeth: the steps are narrower than the 10 m grid of lod 2 and ground.png. */
function farFields(o, x, z, y, s) {
  const f = FARMS[farmOf(x, z)] || HOME,
    w1 = sm(T1 - 0.015, T1 + 0.015, s);
  let R = 0,
    G = 0,
    B = 0;
  const add = (q, w) => {
    const c = CROPS[q.crop][1],
      k = fieldTone(q.id) * w;
    R += (c >> 16) * k;
    G += ((c >> 8) & 255) * k;
    B += (c & 255) * k;
  };
  if (w1 < 1)
    for (let j = -1; j < 2; j++)
      for (let i = -1; i < 2; i++)
        add(flatField(f, x + (i * f.c - j * f.s) * 3.4, z + (i * f.s + j * f.c) * 3.4), (1 - w1) / 9);
  const steps = (st, w) => {
    if (w <= 0) return;
    const h = Math.max(0.75, (8 * s) / st),
      m = (y + terraceWarp(x, z)) / st,
      a = m - h,
      b = m + h; // at least one and a half steps
    for (let k = Math.floor(a); k < b; k++) {
      const c = ((Math.min(b, k + 1) - Math.max(a, k)) / (2 * h)) * w,
        v = (x * 0.8 + z * 0.6) / 140 + terraceShift(k),
        n = Math.round(v),
        t = Math.max(0, Math.min(1, 0.5 + (v - n) * 14));
      if (t < 1) add(terrace(k, n - 1, f.k), c * (1 - t));
      if (t > 0) add(terrace(k, n, f.k), c * t);
    }
  };
  steps(2.2, w1);
  o.r = R;
  o.g = G;
  o.b = B;
  const bank = w1 * (BANK + 0.5 * (1 - Math.abs(w1 * 2 - 1))),
    tr = trackShare(f, x, z) * (1 - w1);
  o._to(BUND_HEX, bank);
  if (tr > 0) o._to(TRACK_HEX, tr);
}
/** Share of the farm tracks in a square of 10 m. */
function trackShare(f, x, z) {
  const u = fu(f, x, z),
    v = fv(f, x, z),
    c = (d) => Math.max(0, Math.min(d + 5, TRACK) - Math.max(d - 5, VERGE)) / 10,
    a = c(u - Math.round(u / BU) * BU),
    b = c(v - Math.round(v / BV) * BV);
  return a + b - a * b;
}
const fieldTone = (id) => 0.965 + ((id >>> 20) & 31) * 0.0022;
const SURF = { r: 0, g: 0, b: 0, mat: 0 },
  surf = (hex, mat, k = 1) => {
    SURF.r = (hex >> 16) * k;
    SURF.g = ((hex >> 8) & 255) * k;
    SURF.b = (hex & 255) * k;
    SURF.mat = mat;
    return SURF;
  };
const cropSurf = (q) => surf(CROPS[q.crop][1], CROPS[q.crop][0], fieldTone(q.id));
/** Does a border of a field, a bank or a track touch the square of size s at x, z? (may say yes too often) */
export function fieldBusy(farm, x, z, s) {
  const f = FARMS[farm] || HOME,
    r = s * 0.7072,
    u = fu(f, x + s / 2, z + s / 2),
    v = fv(f, x + s / 2, z + s / 2),
    near = (a, step, w) => Math.abs(a - Math.round(a / step) * step) < r + w;
  if (near(u, BU, TRACK) || near(v, BV, TRACK)) return true;
  const bu = Math.floor(u / BU),
    bv = Math.floor(v / BV);
  return turned(bu, bv) ? near(u - bu * BU, PU, BUND) : near(u, 100, BUND) || near(v, PV, BUND);
}
/** Cuts a convex piece of flat farmland (points [x, y, z, ...]) into fields, banks and tracks: put(piece, {r, g, b, mat}).
 *  split(p, a, b) = [part left of the line a -> b, other part]. The lines are the same everywhere, so neighbours fit. */
export function fieldPieces(farm, p, split, put) {
  const f = FARMS[farm] || HOME,
    line = (ax, c) =>
      ax
        ? [
            [f.x - c * f.s, f.z + c * f.c],
            [f.x - c * f.s + 100 * f.c, f.z + c * f.c + 100 * f.s],
          ]
        : [
            [f.x + c * f.c, f.z + c * f.s],
            [f.x + c * f.c + 100 * f.s, f.z + c * f.s - 100 * f.c],
          ];
  // cuts along the borders m * step of the blocks on one axis: cb(piece, 0 field | 1 verge | 2 track)
  const strips = (q, ax, step, cb) => {
    let a = 1e18,
      b = -1e18;
    for (const v of q) {
      const d = ax ? fv(f, v[0], v[2]) : fu(f, v[0], v[2]);
      if (d < a) a = d;
      if (d > b) b = d;
    }
    for (let m = Math.floor((a - TRACK) / step); m * step - VERGE < b; m++)
      for (let e = 0; e < 3; e++) {
        const c = m * step + (e ? (e > 1 ? TRACK : VERGE) : -VERGE);
        if (c <= a + 1e-3) continue;
        if (c >= b - 1e-3) {
          cb(q, e);
          return;
        }
        const [hi, lo] = split(q, ...line(ax, c));
        if (lo.length > 2) cb(lo, e);
        q = hi;
        if (q.length < 3) return;
      }
    cb(q, 0);
  };
  const mid = (q) => {
      let x = 0,
        z = 0;
      for (const v of q) {
        x += v[0];
        z += v[2];
      }
      return [x / q.length, z / q.length];
    },
    field = (q) => {
      const [x, z] = mid(q);
      put(q, cropSurf(flatField(f, x, z)));
    },
    bank = (q) => put(q, surf(BUND_HEX, M.GRASS)),
    track = (q) => put(q, surf(TRACK_HEX, M.GRAVEL));
  strips(p, 0, BU, (q, a) => {
    if (a > 1) return track(q);
    strips(q, 1, BV, (q, t) => {
      if (t > 1) return track(q);
      if (a || t) return bank(q);
      const [x, z] = mid(q),
        bu = Math.floor(fu(f, x, z) / BU),
        bv = Math.floor(fv(f, x, z) / BV);
      if (turned(bu, bv)) {
        inner(
          q,
          0,
          bu * BU,
          PU,
          (i) => i > 0 && i < 6 && !(i & 1 && joined(bu, bv, i >> 1, 0)),
          (q, t) => (t ? bank(q) : field(q)),
        );
        return;
      }
      inner(
        q,
        0,
        bu * BU,
        100,
        (i) => i === 1,
        (q, t) => {
          if (t) return bank(q);
          const c = mid(q),
            i = fu(f, c[0], c[1]) - bu * BU < 100 ? 0 : 1;
          inner(
            q,
            1,
            bv * BV,
            PV,
            (j) => j > 0 && j < 4 && !(j & 1 && joined(bu, bv, i, j >> 1)),
            (q, t) => (t ? bank(q) : field(q)),
          );
        },
      );
    });
  });
  function inner(q, ax, o, step, ok, cb) {
    const L = [];
    for (let i = 1; i < 6; i++) if (ok(i) && i * step < (ax ? BV : BU)) L.push(o + i * step);
    const go = (q, k) => {
      if (k === L.length) return cb(q, false);
      const [r, lo] = split(q, ...line(ax, L[k] - BUND));
      if (lo.length > 2) cb(lo, false);
      if (r.length < 3) return;
      const [hi, m] = split(r, ...line(ax, L[k] + BUND));
      if (m.length > 2) cb(m, true);
      if (hi.length > 2) go(hi, k + 1);
    };
    go(q, 0);
  }
}
/** One step k of a terrace: bank = the grass slope at its foot. */
export function terracePieces(k, bank, p, split, put) {
  if (bank) return put(p, surf(BUND_HEX, M.GRASS, 0.97));
  const r = terraceShift(k);
  const kind = (FARMS[farmOf(p[0][0], p[0][2])] || HOME).k;
  let a = 1e18,
    b = -1e18,
    q = p;
  for (const v of p) {
    const d = (v[0] * 0.8 + v[2] * 0.6) / 140 + r;
    if (d < a) a = d;
    if (d > b) b = d;
  }
  for (let n = Math.floor(a); n <= Math.floor(b); n++) {
    const c = (n + 1 - r) * 140,
      [hi, lo] = n < Math.floor(b) ? split(q, [c * 0.8, c * 0.6], [c * 0.8 + 60, c * 0.6 - 80]) : [[], q];
    if (lo.length > 2) put(lo, cropSurf(terrace(k, n, kind)));
    q = hi;
    if (q.length < 3) return;
  }
}
const WOOD = new Noise(771);
/** Clump of tree crowns at a place, seen from above: { tone 0..1, d 0..1 distance from its middle, id }. */
const clump = { tone: 0, d: 0, id: 0, lit: 0 };
function clumpAt(x, z, size, seed) {
  const u = x / size,
    v = z / size,
    a = Math.floor(u),
    b = Math.floor(v);
  let d1 = 9;
  for (let j = b - 1; j <= b + 1; j++)
    for (let i = a - 1; i <= a + 1; i++) {
      const h = h2(i, j, seed),
        px = i + 0.14 + ((h & 1023) / 1023) * 0.72,
        py = j + 0.14 + (((h >>> 10) & 1023) / 1023) * 0.72,
        d = (px - u) ** 2 + (py - v) ** 2;
      if (d < d1) {
        d1 = d;
        clump.id = h;
        clump.lit = px - u - (py - v);
      }
    }
  clump.d = Math.sqrt(d1);
  clump.tone = ((clump.id >>> 20) & 255) / 255;
  return clump;
}

export class Paint {
  constructor(zoneAt) {
    this.zone = zoneAt;
    this.r = this.g = this.b = 0;
    this.mat = 0;
    this.key = 0;
    this.zi = new Uint8Array(9);
    this.zw = new Float64Array(9);
    this.coast = null;
    this.isl = NATURAL;
    this.road = this.gravel = null;
  }
  /** road(x, z) = metres to the outer edge of the next road, gravel(x, z) < 0 = beside a track or under a deck. Only terrain.js knows them. */
  ways(road, gravel) {
    this.road = road;
    this.gravel = gravel;
    return this;
  }
  /** Prepares the lookup of the shore line for a rectangle. */
  bounds(x0, z0, x1, z1, pad = 330) {
    coastLine ||= catmull(COAST, 150);
    const L = coastLine;
    let a = -1,
      b = -1;
    for (let i = 0; i < L.length; i++)
      if (
        L[i][0] > x0 - pad - 160 &&
        L[i][0] < x1 + pad + 160 &&
        L[i][1] > z0 - pad - 160 &&
        L[i][1] < z1 + pad + 160
      ) {
        if (a < 0) a = i;
        b = i;
      }
    this.coast = a < 0 || b - a < 1 ? null : L.slice(Math.max(0, a - 1), b + 2);
    this.isl = NATURAL.filter((q) => q.cx + q.w > x0 && q.cx - q.w < x1 && q.cz + q.w > z0 && q.cz - q.w < z1);
    return this;
  }
  /** 0 = no sea near, else kind of the shore */
  shore(x, z) {
    for (const q of this.isl) if (Math.hypot(x - q.cx, z - q.cz) < q.w * 0.62) return 'natural';
    if (!this.coast || closestOnLine(this.coast, x, z).d > 320) return '';
    return coastType(x);
  }
  _set(i, tone, sub = 0) {
    const s = S[SK[i]],
      c = s[1 + tone];
    this.mat = s[0];
    this.r = c >> 16;
    this.g = (c >> 8) & 255;
    this.b = c & 255;
    this.key = (i << 3) | tone | (sub << 9);
  }
  _hex(c, mat, key) {
    this.mat = mat;
    this.r = c >> 16;
    this.g = (c >> 8) & 255;
    this.b = c & 255;
    this.key = key;
  }
  _mul(k, kb = k) {
    this.r *= k;
    this.g *= (k * 2 + kb) / 3;
    this.b *= kb;
  }
  _to(hex, t) {
    this.r += ((hex >> 16) - this.r) * t;
    this.g += (((hex >> 8) & 255) - this.g) * t;
    this.b += ((hex & 255) - this.b) * t;
  }

  /** y ground height, gx / gz gradient (rise per metre), mode FLOOR | CANOPY,
   *  cv: mean height of the four points 10 m away minus y (hollows positive, ridges negative) */
  at(x, z, y, gx, gz, mode, cv = 0) {
    this.cv = cv;
    // zone weights: quadratic B-spline over the 20 m raster, borders of open land wander a little
    const wx = x + (vn(x / 37, z / 37, 11) - 0.5) * 17,
      wz = z + (vn(x / 37, z / 37, 12) - 0.5) * 17,
      u = (wx + 24000) / 20 - 0.5,
      v = (wz + 24000) / 20 - 0.5,
      iu = Math.round(u),
      iv = Math.round(v),
      fu = u - iu,
      fv = v - iv;
    const zi = this.zi,
      zw = this.zw;
    let n = 0,
      water = 0;
    for (let b = -1; b <= 1; b++) {
      const wv = b < 0 ? 0.5 * (0.5 - fv) ** 2 : b ? 0.5 * (0.5 + fv) ** 2 : 0.75 - fv * fv;
      for (let a = -1; a <= 1; a++) {
        const w = (a < 0 ? 0.5 * (0.5 - fu) ** 2 : a ? 0.5 * (0.5 + fu) ** 2 : 0.75 - fu * fu) * wv,
          q = this.zone(-23990 + (iu + a) * 20, -23990 + (iv + b) * 20);
        let k = 0;
        while (k < n && zi[k] !== q) k++;
        if (k === n) {
          zi[n] = q;
          zw[n++] = w;
        } else zw[k] += w;
        if (q === Z.WATER) water += w;
      }
    }
    let k1 = 0,
      k2 = -1;
    for (let k = 1; k < n; k++)
      if (zw[k] > zw[k1]) {
        k2 = k1;
        k1 = k;
      } else if (k2 < 0 || zw[k] > zw[k2]) k2 = k;
    const s = Math.hypot(gx, gz),
      sh = y < 9 ? this.shore(x, z) : '';
    this.cliff = y > 0.4 && y < 45 && s > 0.55 && /cliff|natural/.test(sh || this.shore(x, z));
    this._zone(zi[k1], x, z, y, s, gx, gz, water, sh, mode);
    if (k2 >= 0) {
      const e = zw[k1] - zw[k2];
      if (e < 0.3) {
        const r = this.r,
          g = this.g,
          b = this.b,
          m = this.mat,
          key = this.key,
          t = 0.42 * (1 - e / 0.3);
        this._zone(zi[k2], x, z, y, s, gx, gz, water, sh, mode);
        this.r = r + (this.r - r) * t;
        this.g = g + (this.g - g) * t;
        this.b = b + (this.b - b) * t;
        this.mat = m;
        this.key = key;
      }
    }
    return this;
  }
  _zone(zn, x, z, y, s, gx, gz, water, shore, mode) {
    const n1 = vn2(x / 46, z / 46, 21);
    if (zn === Z.WATER) {
      if (this.cliff) {
        this._rock(x, z, y, Math.max(s, 1), gz, n1);
        return;
      }
      /* the water of the raster reaches 10 m up a cliff */ if (y > -0.45 && shore) {
        /* wet sand reaches into the swash, no sea bed on dry land */ this._set(
          shore === 'cliff' ? SI.PEBBLE : SI.WET,
          step3(n1),
        );
        return;
      }
      if (shore || y < -1.2) {
        const d = sm(-9, 0.4, y);
        this._set(SI.BEDSEA, d < 0.33 ? 0 : d < 0.75 ? 1 : 2);
      } else this._set(SI.BEDRIVER, step3(n1));
      return;
    }
    const urban = paved.has(zn),
      wild = zn === Z.FOREST || zn === Z.FARM || zn === Z.NONE || zn === Z.RIVERSIDE;
    // rock where nothing holds on the slope
    const rk =
      s -
      (n1 - 0.5) * 0.7 -
      (this.cliff ? lerp(0.78, zn === Z.FOREST ? 1.42 : 1.02, sm(18, 45, y)) : zn === Z.FOREST ? 1.42 : 1.02) +
      sm(700, 1250, y) * 0.28;
    if (rk > 0) {
      this._rock(x, z, y, s, gz, n1);
      return;
    }
    // shore of the sea
    if (shore) {
      const lim =
          shore === 'beach' ? 2.9 : shore === 'natural' || shore === 'cliff' ? 2.6 : zn === Z.RIVERSIDE ? 1.3 : -1,
        e = y + (n1 - 0.5) * 0.9;
      if (e < lim && !(urban && shore !== 'beach')) {
        if (shore === 'cliff' || (shore === 'natural' && n1 > 0.55)) {
          this._set(SI.PEBBLE, step3(n1));
          return;
        }
        if (y < 0.75) {
          this._set(SI.WET, step3(n1));
          return;
        }
        this._set(SI.SAND, step3(vn2(x / 30, z / 30, 22), 0.4, 0.66));
        return;
      }
    }
    // river banks and tidal flats
    if (water > 0.02 && !shore && !urban) {
      const e = water + (n1 - 0.5) * 0.22;
      if (e > 0.13 && (wild || e > 0.2)) {
        this._set(y < 1.4 ? SI.MUD : SI.PEBBLE, step3(vn2(x / 24, z / 24, 23)));
        return;
      }
    }
    if (zn === Z.RIVERSIDE && y < 0.9) {
      this._set(SI.MUD, step3(n1));
      return;
    }
    if (zn === Z.FOREST) return this._forest(x, z, y, s, gx, gz, n1, mode);
    if (zn === Z.FARM && mode === CANOPY && s < 0.27) {
      // passes into the meadow of the steep slopes
      const t = sm(0.21, 0.27, s);
      this._set(SI.MEADOW, step3(n1));
      this._relief(s, gz, 0.6);
      const r = this.r,
        g = this.g,
        b = this.b;
      farFields(this, x, z, y, s);
      this.r += (r - this.r) * t;
      this.g += (g - this.g) * t;
      this.b += (b - this.b) * t;
      this.mat = M.GRASS;
      this.key = 4096;
      return;
    }
    if (zn === Z.FARM && s < 0.24) {
      const f = fieldAt(x, z, y, s),
        c = CROPS[f.crop];
      this._hex(c[1], c[0], 4096 + (f.id & 0xfffff));
      this._mul(fieldTone(f.id));
      return;
    }
    if (s > (urban ? 0.42 : 0.3)) {
      this._set(urban || CITYLAND.has(zn) ? SI.COVER : SI.MEADOW, step3(n1));
      this._relief(s, gz, 0.6);
      return;
    }
    const t = T[zn] || T[Z.NONE],
      q = t[3] || 60,
      p = t[1] ? vn2(x / q + zn * 3.7, z / q, 31 + zn) : 1,
      p3 = t[4] ? vn2(x / (q * 0.8), z / (q * 0.8) + zn * 5.1, 61 + zn) : 1;
    if (zn === Z.AIRPORT && AIR && s < 0.12) {
      // mown in lanes along the runways
      const v = (x - AIR.cx) * Math.sin(AIR.yaw) + (z - AIR.cz) * Math.cos(AIR.yaw),
        k = Math.floor(v / MOWN);
      this._set(SI.TURF, k & 1 ? 2 : 0, 1);
      if (mode === CANOPY) {
        const e = Math.abs(v / MOWN - Math.round(v / MOWN)) * MOWN;
        if (e < 5) this._to(0xa3d27c, 1 - e / 5);
      }
      return;
    }
    if (urban || zn === Z.RAILYARD || CITYLAND.has(zn)) {
      const g = this.gravel ? this.gravel(x, z) : 99,
        d = this.road ? this.road(x, z) : 99,
        be = BEYOND[zn];
      if (g < 0 && s < 0.3) {
        this._set(SI.KEPT, 1);
        return;
      }
      if (be && d > be[0] + (n1 - 0.5) * 8 && s < 0.12) {
        this._set(SI[be[1]], 1);
        if (!this.road) this._to(0x9fcf7a, 0.3);
        return;
      }
    }
    // the noise is bell shaped, this maps the wanted share to a threshold
    const th = (a) => 0.5 + (a - 0.5) * 0.52 - (a < 0.2 ? (0.2 - a) * 0.45 : 0);
    const k = t[4] && p3 < th(t[5]) ? t[4] : t[1] && p < th(t[2]) ? t[1] : t[0];
    this._set(
      SI[k],
      k === 'VERGE' || k === 'COVER'
        ? step3(vn2(x / 130, z / 130, 24), 0.4, 0.6)
        : step3(vn2(x / 74, z / 74, 24), 0.4, 0.6),
    );
    if (s > 0.1) this._relief(s, gz, 0.4);
  }
  _rock(x, z, y, s, gz, n1) {
    const f = (y + strataWarp(x, z)) / STRATA,
      k = Math.floor(f),
      c = strataColor(k, f - k > strataSeam(k));
    this._hex(c, M.PLAIN, ROCK_KEY);
    if (s < 0.95 && n1 > 0.62) {
      this._set(SI.SCREE, step3(n1, 0.68, 0.76));
      return;
    }
    this._mul(0.9 + 0.2 * vn(x / 19, z / 19, 83), 0.93 + 0.14 * vn(x / 19, z / 19, 83));
    if (gz > 0) this._mul(1 - 0.09 * sm(0.2, 1.2, gz), 1 - 0.03 * sm(0.2, 1.2, gz));
  }
  _relief(s, gz, k) {
    const c = this.cv / 0.45,
      d = k * (sm(0.12, 0.95, s) * 0.12 + sm(0.05, 0.6, gz) * 0.17 + (c / (1 + Math.abs(c))) * 0.17);
    this._mul(1 - d * 1.15, 1 - d * 0.35);
  } // a face that looks north rises towards +z (south)
  _forest(x, z, y, s, gx, gz, n1, mode) {
    if (mode === FLOOR) {
      const l = vn2(x / 26, z / 26, 41);
      if (l > 0.64) this._set(SI.LITTER, l > 0.72 ? 1 : 0);
      else this._set(SI.FLOOR, step3(n1));
      if (y > 980 && n1 > 0.5) this._set(SI.ALPINE, step3(n1, 0.55, 0.68));
      this._relief(s, gz, 0.5);
      return;
    }
    // stands of trees: planted cedar (dark, even), mixed broadleaf (light clumps), a little bamboo near the foot.
    // Same pattern as standAt() in vegetation.js, so the ground has the colour of the crowns that stand on it.
    const wx = x + 40 * WOOD.s2(x / 170, z / 170),
      wz = z + 40 * WOOD.s2(x / 170 + 31, z / 170 - 17),
      st = ((WOOD.cell(wx / 210, wz / 210).id >>> 8) & 1023) / 1024,
      cedar = st < (y > 380 ? 0.42 : 0.27),
      bamboo = st > 0.955 && y < 260,
      hi = sm(760, 1080, y + (n1 - 0.5) * 220);
    const c = clumpAt(x, z, cedar ? 27 : 38, 44),
      q = c.tone + (vn(x / 130, z / 130, 45) - 0.5) * 0.7,
      e = c.d * 0.13 - c.lit * 0.05;
    if (cedar) this._hex(q < 0.45 ? 0x4c9364 : q < 0.8 ? 0x549b67 : 0x60a66c, M.GRASS, 1);
    else if (bamboo) this._hex(q < 0.5 ? 0x9cc76d : 0xa9d079, M.GRASS, 2);
    else this._hex(q < 0.18 ? 0x5aa160 : q < 0.5 ? 0x68ae62 : q < 0.84 ? 0x77b868 : 0x8ac46f, M.GRASS, 3);
    if (hi > 0) this._to(n1 > 0.55 ? 0xb0c480 : 0x86ad70, hi * 0.75);
    this._mul(1.03 - e, 1.02 - e * 0.6);
    this._relief(s, gz, 1);
  }
}
// Strata of rock faces: layers of STRATA metres in changing tones, some with a dark seam at the top. terrain.js cuts the triangles
// along them (levels k and k + strataSeam(k)).
export const STRATA = 8.5,
  ROCK_KEY = 100000001;
export const isField = (key) => key >= 4096 && key < 4096 + 0x100000;
const ROCKS = [0xbab6ae, 0xc6c0b4, 0xaeadac, 0xc1b9ab, 0xb4b3b0];
export const strataWarp = (x, z) => vn(x / 170, z / 170, 82) * 26 + vn(x / 38, z / 38, 84) * 7 + x * 0.05 + z * 0.03;
/** Where in layer k the dark seam begins (0..1, 1 = no seam). */
export const strataSeam = (k) => {
  const h = r01(k, 7, 85);
  return h < 0.42 ? 1 : 0.62 + (h - 0.42) * 0.5;
};
export function strataColor(k, dark) {
  const c = ROCKS[h2(k, 5, 81) % ROCKS.length];
  return dark ? 0x9c9ca2 : c;
}

/** Shade of dense blocks (ambient occlusion between walls) for one 500 m tile: 25 x 25 cells of 20 m, 0..1.
 *  lots: iterable of [x, z, area, height]. Only lots of the tile itself count, so near and far agree exactly. */
export function density(lots, ox, oz) {
  const a = new Float32Array(625),
    o = new Float32Array(625);
  for (const [x, z, area, h] of lots) {
    const i = Math.floor((x - ox) / 20),
      j = Math.floor((z - oz) / 20);
    if (i < 0 || j < 0 || i > 24 || j > 24) continue;
    a[j * 25 + i] += area * Math.min(1, 0.25 + h / 22);
  }
  for (let j = 0; j < 25; j++)
    for (let i = 0; i < 25; i++) {
      let s = 0,
        w = 0;
      for (let v = Math.max(0, j - 2); v <= Math.min(24, j + 2); v++)
        for (let u = Math.max(0, i - 2); u <= Math.min(24, i + 2); u++) {
          const q = 1 / (1 + (u - i) ** 2 + (v - j) ** 2);
          s += a[v * 25 + u] * q;
          w += q;
        }
      o[j * 25 + i] = Math.min(1, s / w / 330);
    }
  return o;
}
export function densityAt(d, fx, fz) {
  // fx, fz in metres from the tile origin
  let u = fx / 20 - 0.5,
    v = fz / 20 - 0.5;
  u = u < 0 ? 0 : u > 23.999 ? 23.999 : u;
  v = v < 0 ? 0 : v > 23.999 ? 23.999 : v;
  const i = u | 0,
    j = v | 0,
    a = u - i,
    b = v - j,
    k = j * 25 + i;
  return (d[k] * (1 - a) + d[k + 1] * a) * (1 - b) + (d[k + 25] * (1 - a) + d[k + 26] * a) * b;
}
export const shadeDense = (p, d) => {
  p.r *= 1 - 0.17 * d;
  p.g *= 1 - 0.135 * d;
  p.b *= 1 - 0.075 * d;
};
