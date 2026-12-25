// The parcels of farmland that src/layers/terrain.paint.js draws, as rectangles in the direction of their farm district. Pure functions without state,
// shared by the generator (gen/stages/78-countryside.mjs decides what stands where) and the layer (src/layers/countryside.js draws the rows of plants).
// The hashes repeat those of terrain.paint.js, verify/countryside-test.mjs compares both.
import { DISTRICTS } from '../../plan/masterplan.js';
import { hash01 } from '../../core/rng.js';
import { cropFor, kindOf, CROP_NAMES, KINDS } from '../../core/crops.js';
import { TRACK, VERGE, BUND, terraceWarp, terraceStep } from './terrain.paint.js';
export { TRACK, VERGE, BUND, terraceWarp, terraceStep };
export const BU = 200,
  BV = 120,
  PU = 33.34,
  PV = 30,
  STEP = 2.5,
  CELLN = 100; // STEP: size of a square of the field mask, CELLN: squares per side of a 250 m cell
const h2 = (x, y, s) => {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};
const r01 = (x, y, s) => h2(x, y, s) / 4294967296;
export const FARMS = DISTRICTS.filter((d) => d.zone === 'FARM').map((d, i) => {
  const a = (d.ang * Math.PI) / 180;
  return { i, id: d.id, x: d.x, z: d.z, a, c: Math.cos(a), s: Math.sin(a), k: kindOf(d), kind: KINDS[kindOf(d)] };
});
/** World place -> along / across the blocks of a farm district and back. */
export const toU = (f, x, z) => (x - f.x) * f.c + (z - f.z) * f.s,
  toV = (f, x, z) => (z - f.z) * f.c - (x - f.x) * f.s;
export const toX = (f, u, v) => f.x + u * f.c - v * f.s,
  toZ = (f, u, v) => f.z + u * f.s + v * f.c;
/** yaw of an object whose local x axis runs along u (t = 0) or along v (t = 1): local +z then looks to +v or to -u. */
export const yawOf = (f, t = 0) => -f.a - (t ? Math.PI / 2 : 0);
/** Things the whole block agrees on. ditch: a concrete flume along the farm track on the low v side; copse: trees in the corner (vegetation.js). */
export const blockOf = (f, bu, bv) => ({
  ditch: f.kind === 'paddy' ? hash01(bu, bv, f.i, 781) < 0.62 : f.kind === 'field' && hash01(bu, bv, f.i, 781) < 0.12,
  copse: hash01(bu, bv, f.i, 55) < 0.085,
  r: hash01(bu, bv, f.i, 782),
});
export const DITCH = [TRACK + 0.35, TRACK + 1.45]; // place of the flume, measured from the border of the block
/** Parcels of block (bu, bv): { id, crop, name, u0, u1, v0, v1 (inside of the banks), t: rows run along 0 = u, 1 = v, low: touches the track on the low v side, bu, bv }. */
export function parcelsOf(f, bu, bv) {
  const o = [],
    turn = r01(bu, bv, 75) < 0.4,
    big = h2(bu, bv, 78),
    U = bu * BU,
    V = bv * BV,
    B = blockOf(f, bu, bv);
  const add = (id, u0, u1, v0, v1, t, low) => {
    const crop = cropFor(((id & 255) < 165 ? big : id) / 4294967296, f.k);
    o.push({
      id,
      crop,
      name: CROP_NAMES[crop],
      u0,
      u1,
      v0: low && B.ditch ? V + DITCH[1] + 0.3 : v0,
      v1,
      t,
      low,
      bu,
      bv,
      block: B,
    });
  };
  if (turn) {
    for (let i = 0; i < 6;) {
      const m = r01(bu * 7 + (i >> 1), bv * 7, 76) < 0.3,
        j = i + (m ? 2 : 1);
      add(
        h2(bu * 8 + (m ? i & ~1 : i), bv * 8, 77),
        U + (i ? i * PU + BUND : TRACK),
        U + (j < 6 ? j * PU - BUND : BU - VERGE),
        V + TRACK,
        V + BV - VERGE,
        1,
        true,
      );
      i = j;
    }
    return o;
  }
  for (let i = 0; i < 2; i++)
    for (let k = 0; k < 4;) {
      const m = r01(bu * 7 + i, bv * 7 + (k >> 1), 76) < 0.3,
        j = k + (m ? 2 : 1);
      add(
        h2(bu * 8 + i, bv * 8 + (m ? k & ~1 : k), 77),
        U + (i ? 100 + BUND : TRACK),
        U + (i ? BU - VERGE : 100 - BUND),
        V + (k ? k * PV + BUND : TRACK),
        V + (j < 4 ? j * PV - BUND : BV - VERGE),
        0,
        !k,
      );
      k = j;
    }
  return o;
}
/** Calls cb(bu, bv) for the blocks of a farm district that touch a rectangle. */
export function blocksIn(f, x0, z0, x1, z1, cb) {
  let u0 = 1e9,
    u1 = -1e9,
    v0 = 1e9,
    v1 = -1e9;
  for (const [x, z] of [
    [x0, z0],
    [x1, z0],
    [x0, z1],
    [x1, z1],
  ]) {
    const u = toU(f, x, z),
      v = toV(f, x, z);
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  for (let i = Math.floor(u0 / BU); i <= Math.floor(u1 / BU); i++)
    for (let j = Math.floor(v0 / BV); j <= Math.floor(v1 / BV); j++) cb(i, j);
}
/** Farm districts whose fields reach into a rectangle (nearest one at any of 5 x 5 places). */
export function farmsIn(farmOf, x0, z0, x1, z1) {
  const s = new Set();
  for (let j = 0; j <= 4; j++)
    for (let i = 0; i <= 4; i++) s.add(farmOf(x0 + ((x1 - x0) * i) / 4, z0 + ((z1 - z0) * j) / 4));
  return [...s].map((i) => FARMS[i]).filter(Boolean);
}
// ---- bit masks of a 250 m cell (100 x 100 squares), run lengths in letters: pairs of characters base 90
const A0 = 35,
  BASE = 90;
export function packMask(m) {
  let s = '',
    v = 0,
    n = 0;
  const put = () => {
    s += String.fromCharCode(A0 + Math.floor(n / BASE), A0 + (n % BASE));
  };
  for (let i = 0; i < m.length; i++) {
    const b = m[i] ? 1 : 0;
    if (b === v && n < 8000) {
      n++;
      continue;
    }
    if (b === v) {
      put();
      n = 0;
      put();
      n = 1;
      continue;
    }
    put();
    v = b;
    n = 1;
  }
  put();
  return s.replaceAll('\\', '!');
}
export function openMask(s, N = CELLN * CELLN) {
  const m = new Uint8Array(N);
  let k = 0,
    v = 0;
  const c = (i) => {
    const q = s.charCodeAt(i);
    return (q === 33 ? 92 : q) - A0;
  };
  for (let i = 0; i + 1 < s.length; i += 2) {
    const n = c(i) * BASE + c(i + 1);
    if (v) m.fill(1, k, k + n);
    k += n;
    v ^= 1;
  }
  return m;
}
// ---- names of the things in the lists `o` of extras `country`: [prop id, width, depth, height of the solid part (0 = walk through)]
export const THINGS = [
  ['cty_scarecrow', 1.2, 0.4, 0],
  ['cty_pump', 1.6, 1.2, 1.2],
  ['cty_gate', 1.4, 0.9, 1.2],
  ['cty_shed_a', 4.6, 3.6, 2.6],
  ['cty_shed_b', 9.2, 6.4, 4],
  ['cty_bale', 1.4, 1.5, 1.3],
  ['cty_stook', 9, 1.3, 1.5],
  ['cty_bees', 5.4, 1.2, 0.9],
  ['park_hokora', 2, 2, 2],
  ['cty_jizo', 2.6, 1.2, 1.2],
  ['cty_tractor', 2, 4, 2.2],
  ['cty_planter', 2.3, 3.2, 1.8],
  ['cty_tunnel', 5.6, 24.4, 2.6],
  ['cty_glass', 8.4, 30.4, 4],
  ['cty_boiler', 3.4, 4.6, 2.4],
  ['cty_fan', 0.5, 0.5, 6],
  ['cty_net', 12, 11, 0],
  ['cty_vine', 6, 3.4, 0],
  ['cty_fruit', 3, 3, 0],
  ['cty_solar', 12.4, 4.4, 1.4],
  ['cty_inverter', 3.2, 2.2, 2.4],
  ['cty_teafac', 26, 14, 7],
  ['cty_compost', 5, 4, 1.2],
  ['cty_crates', 2.4, 1.3, 1.2],
  ['cty_logs', 6.2, 1.9, 1.6],
  ['cty_stumps', 0.8, 0.8, 0.4],
  ['cty_sign', 0.9, 0.3, 0],
  ['cty_hut', 4.6, 4.6, 0],
  ['cty_view', 9, 6, 0],
  ['cty_mast', 7, 7, 48],
  ['cty_ropestn', 15, 22, 7],
  ['cty_ropetower', 3, 3, 16],
  ['cty_cabin', 2.4, 2.2, 0],
  ['cty_crusher', 26, 16, 12],
  ['cty_cone', 15, 15, 5],
  ['cty_met', 3, 3, 1.6],
  ['cty_silo', 9, 5, 8],
  ['truck_kei', 1.5, 3.4, 1.8],
  ['con_excavator', 3, 7, 2.8],
  ['truck_dump', 2.5, 7.5, 3],
  ['cty_substation', 64, 42, 0],
  ['cty_p42', 9, 9, 40],
  ['cty_p50', 10, 10, 50],
  ['cty_p58', 11.4, 11.4, 58],
  ['cty_t42', 10, 10, 40],
  ['cty_t50', 11, 11, 50],
  ['cty_t58', 12.4, 12.4, 58],
  ['cty_pole', 1.4, 1.4, 26],
  ['park_graves_a', 8.2, 1, 1.4],
  ['park_graves_b', 8.2, 1, 1.4],
  ['park_scope', 0.3, 0.3, 0],
  ['cty_bench', 1.8, 0.6, 0.5],
  ['cty_dozer', 3, 5, 2.6],
  ['cty_tapes', 28, 0.4, 0],
  ['cty_shelter', 6, 4, 0],
  ['cty_waterhut', 3.2, 3.2, 3],
  ['cty_p74', 12.4, 12.4, 74],
  ['cty_t74', 13.4, 13.4, 74],
  ['cty_cablehead', 20, 10, 3],
];
export const TI = Object.fromEntries(THINGS.map((t, i) => [t[0], i]));
/** Conductors of the power lines: attachment points across the line, [side offset, height above the foot] for each pylon type; the first ones are the six live wires, the last is the earth wire. */
export const ARMS = Object.fromEntries(
  [
    ['42', 0],
    ['50', 8],
    ['58', 16],
    ['74', 32],
  ].flatMap(([k, d]) =>
    [
      ['cty_p' + k, 2.6],
      ['cty_t' + k, 0],
    ].map(([n, i]) => [
      n,
      [
        [-6.2, 22 + d - i],
        [6.2, 22 + d - i],
        [-7.4, 29 + d - i],
        [7.4, 29 + d - i],
        [-5.4, 36 + d - i],
        [5.4, 36 + d - i],
        [0, 42.4 + d],
      ],
    ]),
  ),
);
ARMS.cty_pole = [
  [-1.5, 17.2],
  [1.5, 18.9],
  [-1.5, 20.6],
  [0, 25.2],
];
ARMS.cty_substation = [
  [-6.2, 11.5],
  [6.2, 11.5],
  [-7.4, 11.5],
  [7.4, 11.5],
  [-5.4, 11.5],
  [5.4, 11.5],
  [0, 15.2],
];
ARMS.cty_cablehead = ARMS.cty_substation;
ARMS.cty_ropetower = [
  [-2.4, 14.6],
  [2.4, 14.6],
];
ARMS.cty_ropestn = [
  [-2.4, 5.6],
  [2.4, 5.6],
];
/** Sag in the middle of a span of length l. */
export const sagOf = (l, pole = false) => (pole ? 0.00016 : 0.000085) * l * l;
/** What the farmer has done with a parcel: 'stubble' (harvested wheat with bales), 'house' and 'solar' (whole blocks), 'vine' / 'net' orchards, else ''. */
export function stateOf(p, f) {
  const b = p.block.r,
    h = hash01(p.id, 7);
  const [g, s] = f.kind === 'field' ? [0.13, 0.148] : f.kind === 'tea' ? [0.02, 0.03] : [0.014, 0.024];
  if (b < g) return h < 0.86 ? 'house' : '';
  if (b < s) return 'solar';
  if (p.name === 'greens' && h < 0.07) return 'house';
  if (p.name === 'wheat' && h < 0.3) return 'stubble';
  if (p.name === 'orchard') return h < 0.26 ? 'vine' : h < 0.6 ? 'net' : '';
  if (f.kind === 'tea' && b > 0.945 && b < 0.97 && !p.low) return '';
  return '';
}
