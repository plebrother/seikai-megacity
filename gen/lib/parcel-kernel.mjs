// Worker side of stage 60: arranges the lots of one block after the other, decides how high they are built and chooses their buildings.
import { HM, LU, LAYER, ROADS as R, ZONES, ZONE_LIST, BFLAG, packInfo } from '../../core/constants.js';
import { HeightField, CellGrid } from '../../core/heightfield.js';
import { SpatialGrid, bbox, polyLen } from '../../core/geo.js';
import { openGround } from '../../core/ground.js';
import { Rng, hashN, hash01 } from '../../core/rng.js';
import { loadRegistry } from '../../src/buildings/index.js';
import { pickArchetype, fitArchetype, index } from '../../src/buildings/select.js';
import { farArchetype } from '../../src/engine/build.js';
import { USES } from '../../src/buildings/uses.js';
import { MODE } from './block-kernel.mjs';
import * as kit from './parcel-kit.mjs';
import { dodge } from './parcel-clash.mjs';
import { places, own, nearHomes, laneCap, rhythm, tone, inTone, HEAVY, FLAT } from './parcel-rules.mjs';
import {
  LOT_KINDS,
  GROUND_KIND,
  BAND,
  BINS,
  SHARES,
  LAW,
  STEPS,
  SETTLE,
  TOWERS,
  PLAN,
  EMPTY,
  OPEN_USES,
} from './lot-table.mjs';
const { Block, mainness } = kit,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
let S = null;
const mods = new Map();
/** sh: arrays of blocks.skt, edge tables ecls / eopen / ewid / estr, T terrain, Z zones, I intensity, W water, HL height limits or null, obs: corridors, use / plan per block, styles / pats / angs per district id, im: [mean, spread] of the intensity
 *  per zone, pull: raster of 40 m with the influence of the stations, areas: free data of the street patterns per block. */
export async function init(sh) {
  const reg = await loadRegistry(),
    grid = new SpatialGrid(200);
  for (const o of sh.obs) {
    const r = Math.hypot(o.w, o.d) / 2;
    grid.insert(o, o.x - r, o.z - r, o.x + r, o.z + r);
  }
  S = {
    ...sh,
    reg,
    ix: index(reg),
    idx: new Map(reg.list.map((a, i) => [a.id, i])),
    H: new HeightField(sh.T, HM.n, HM.res),
    zo: new CellGrid(sh.Z, LU.n, LU.res),
    it: new CellGrid(sh.I, LU.n, LU.res),
    hl: sh.HL ? new CellGrid(sh.HL, LU.n, LU.res) : null,
    grid,
    terraces: reg.list.some((a) => a.style === 'london'),
    prefer: {},
  };
  for (const z in CLOSE) S.prefer[z] = closeness(z, CLOSE[z]);
}
/** Quarters without free ground: [coverage a type should have there, how strongly it counts]. */
const CLOSE = { POOR: [0.95, 3.4], VERTICAL: [0.95, 3.4], CBD: [0.95, 3.2], COMMERCIAL: [0.95, 3], HILLSIDE: [0.6, 1] };
/** Factor per type: share of the lot its walls cover (three lot sizes, boxes of the far model on a grid of 24 x 24), against the wish of the zone. */
export function closeness(zone, [wish, pow], ix = S.ix) {
  const m = new Map(),
    n = 24;
  for (const a of ix.zones.get(zone) || []) {
    let c = 0,
      k = 0;
    for (const t of [0.15, 0.4, 0.7]) {
      const w = a.w[0] + (Math.min(a.w[1], a.w[0] * 3) - a.w[0]) * t,
        d = a.d[0] + (Math.min(a.d[1], a.d[0] * 2.5) - a.d[0]) * t,
        fl = Math.round(a.floors[0] + (a.floors[1] - a.floors[0]) * 0.4);
      let B = null;
      try {
        B = farArchetype(a, {
          w,
          d,
          h: fl * a.floorH,
          drop: 0,
          front: 0,
          floors: fl,
          seed: 991 * (k + 1),
          zone,
          int: 0.6,
          flags: 0,
        })?.boxes;
      } catch {
        continue;
      }
      const L = (B || [[0, 0, w, d, 0]]).filter((q) => !(q[4] > 0));
      let s = 0;
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const x = ((i + 0.5) / n - 0.5) * w,
            z = ((j + 0.5) / n - 0.5) * d;
          if (L.some((q) => Math.abs(x - q[0]) < q[2] / 2 && Math.abs(z - q[1]) < q[3] / 2)) s++;
        }
      c += s / n / n;
      k++;
    }
    if (k) m.set(a.id, clamp((c / k / wish) ** pow, 0.08, 1.6));
  }
  return m;
}
/** What a block is for. Decided in stage 60 with an eye on distances: 0 lots, 1 neighbourhood park, 2 taken by one special use (school, hospital, temple...). */
export const USE = { LOTS: 0, PARK: 1, INSTITUTION: 2, SKIP: 255 }; // SKIP: outside of the region of a test run
async function pattern(name) {
  if (!mods.has(name)) {
    let m = null;
    try {
      m = await import(`../streets/${name}.mjs`);
    } catch (e) {
      if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e;
    }
    mods.set(name, m);
  }
  return mods.get(name);
}
const wet = (x, z) =>
  S.W[clamp(Math.round((z + 24000) / 10), 0, HM.n - 1) * HM.n + clamp(Math.round((x + 24000) / 10), 0, HM.n - 1)];

/** Size [w, d] of the largest place for one lot at a street, for each of the listed blocks. */
function probe(L) {
  const o = new Float32Array(L.length * 2);
  for (let i = 0; i < L.length; i++) {
    const b = open(L[i]),
      q = b.spot({ w: [50, 130, 200], d: [45, 110, 150] });
    if (q) {
      o[i * 2] = q.strip.w;
      o[i * 2 + 1] = q.d;
    }
  }
  return o;
}
export async function job({ from, to, list }) {
  if (list) return probe(list);
  const J = { F: [], U: [], loose: [], tow: [], uses: [], none: {}, near: new Map(), share: new Map() },
    kinds = [],
    parks = [],
    errs = [];
  let left = 0;
  for (let k = from; k < to; k++) {
    const b = S.use[k] === USE.SKIP ? null : open(k);
    if (!b) {
      kinds.push(255);
      continue;
    }
    specials(b);
    const m = await pattern(b.pat);
    let done = false;
    if (m?.layoutBlock && b.use !== USE.PARK)
      try {
        done = m.layoutBlock(b, kit, { fill, voids, dims }) !== false;
      } catch (e) {
        errs.push(`${b.pat} block ${k}: ${e.stack?.split('\n').slice(0, 3).join(' ')}`);
        const c = open(k);
        specials(c);
        fill(c);
        done = true;
        finish(c, J, k, parks);
        kinds.push(c.kind);
        left += Math.max(0, c.area - c.covered());
        continue;
      }
    if (!done) fill(b);
    finish(b, J, k, parks);
    kinds.push(b.kind);
    left += Math.max(0, b.area - b.covered());
  }
  return {
    F: Float32Array.from(J.F),
    U: Uint32Array.from(J.U),
    loose: Uint32Array.from(J.loose),
    tow: Float32Array.from(J.tow),
    uses: J.uses,
    none: J.none,
    kinds: Uint8Array.from(kinds),
    parks,
    errs: errs.slice(0, 5),
    nerr: errs.length,
    left,
  };
}
/** Land between the lots of a residential block: where houses stand in the second row it is the lane to their doors and the place for their cars, so asphalt or concrete, seldom gravel; a block without inner lots keeps the look of its zone more often. */
const LANES = {
    RES_LOW: [
      [1, 0.92],
      [0, 0.03],
      [3, 0.05],
    ],
    RES_MID: [
      [1, 0.94],
      [0, 0.06],
    ],
    SUBURB: [
      [1, 0.95],
      [3, 0.05],
    ],
    POOR: [
      [1, 0.5],
      [3, 0.5],
    ],
    HERITAGE: [
      [3, 0.6],
      [0, 0.4],
    ],
  },
  CALM = {
    RES_LOW: [
      [1, 0.8],
      [0, 0.06],
      [3, 0.08],
      [4, 0.06],
    ],
    SUBURB: [
      [1, 0.6],
      [4, 0.4],
    ],
  };
function floor(b) {
  const lawn = b.kind === 4 && (b.zone === 'RES_LOW' || b.zone === 'SUBURB') && b.style !== 'london';
  if (b.mode !== MODE.BLOCK || b.use === USE.PARK || (b.kind !== (GROUND_KIND[b.zone] ?? 1) && !lawn)) return b.kind;
  if (
    (b.zone === 'RES_LOW' || b.zone === 'SUBURB' || b.zone === 'RES_MID') &&
    b.area - b.covered() > Math.max(700, b.area * 0.5)
  )
    return 4;
  /* mostly open: a green, later stages plant it */ let n = 0;
  for (const l of b.lots) if (l.flags & BFLAG.INNER) n++;
  const T = (n > 2 || n > b.lots.length * 0.15 || b.covered() < b.area * 0.66 ? LANES : CALM)[b.zone]; // much land without a lot is the way to the doors, not a garden
  if (!T) return b.kind;
  let u = hash01(Math.round(b.box.x0), Math.round(b.box.z0), 77);
  for (const [k, p] of T) {
    u -= p;
    if (u < 0) return k;
  }
  return T[0][0];
}
/** What is still open between the plots of a housing block belongs to somebody too: a few parking places, a vegetable patch, an empty plot in flower. Never in front of a door (settle() keeps 3.2 m there). */
const POCKET = { RES_LOW: 1, SUBURB: 1, RES_MID: 1, HILLSIDE: 1, OLDTOWN: 1, MIXED: 1, POOR: 1 };
function pockets(b) {
  if (
    !POCKET[b.zone] ||
    b.use ||
    b.kind === 7 ||
    b.kind === 5 ||
    b.style === 'london' ||
    !b.lots.length ||
    b.area - b.covered() < 90
  )
    return;
  const { rng } = b,
    C = USES.carpark.r,
    V = USES.vacant.r,
    A = USES.allotment.r;
  for (const q of b.voids(8.5, 36, clamp(Math.round(b.area / 1300), 2, 9))) {
    const w = q.w - 0.5,
      d = q.d - 0.5,
      u = rng.next(),
      fit = (r) => w >= r[0] && d >= r[2] && w <= r[1] && d <= r[3],
      use =
        u < 0.24 && fit(A) && b.zone !== 'MIXED'
          ? 'allotment'
          : u < 0.72 && fit(C)
            ? 'carpark'
            : fit(V)
              ? 'vacant'
              : '';
    if (!use) continue;
    const f = b.frontage({ ...q, w, d }, 5);
    b.put(
      { x: q.x, z: q.z, yaw: q.yaw, w, d },
      { ...(f || { flags: BFLAG.INNER }), use, zone: b.zone, tab: b.zone, fixed: 1, maxFront: 3, maxDrop: 5 },
    );
  }
}
/** Dense quarters: gaps in the street front are closed with narrow houses, the inside of the block gets back buildings, car park towers and small gardens. Squares stay open. */
const CLOSED = {
  CBD: ['COMMERCIAL', 0.86, 0.1],
  COMMERCIAL: ['COMMERCIAL', 0.9, 0.07],
  VERTICAL: ['VERTICAL', 0.92, 0.04],
  POOR: ['POOR', 0.9, 0.03],
  MIXED: ['MIXED', 0.84, 0.1],
  OLDTOWN: ['OLDTOWN', 0.86, 0.08],
  HILLSIDE: ['HILLSIDE', 0.72, 0.3],
};
function densify(b) {
  const T = CLOSED[b.zone];
  if (
    !T ||
    b.mode !== MODE.BLOCK ||
    b.use ||
    b.kind === 7 ||
    b.kind === 6 ||
    b.area < 160 ||
    b.style === 'london' ||
    b.covered() > b.area * T[1] ||
    b.areas.some((a) => (a.kind === 'station' || a.kind === 'square') && b.inside(a.x, a.z))
  )
    return;
  const { rng } = b,
    tab = T[0],
    cbd = b.zone === 'CBD';
  for (const s of b.sides.filter((q) => q.open && q.L > 5).sort((p, q) => q.weight - p.weight)) {
    const D = dims(tab, b.int, R.LANE, rng, Math.max(b.thick, 14));
    b.row(
      s,
      cbd
        ? (k, r) => ({ w: r.f(9, 24), d: r.f(16, 26) })
        : tab === 'VERTICAL'
          ? (k, r) => ({ w: r.f(8, 18), d: r.f(12, 20) })
          : D.next,
      D.min,
      {
        dmax: cbd ? 26 : 20,
        gap: [0.04, 0.3],
        inset: 0.3,
        on: () => ({ zone: cbd && s.L > 30 && rng.chance(0.45) ? 'CBD' : tab, tab }),
      },
    );
  }
  if (b.area - b.covered() < 110) return;
  const D = dims(cbd ? 'CBD' : tab, b.int, R.LANE, rng, b.thick * 1.7),
    u = USES.carpark.r;
  b.infill(D, {
    min: Math.max(6, Math.min(D.min.w, D.min.d) * 0.9),
    max: cbd ? 60 : 44,
    count: clamp(Math.round(b.area / 900), 6, 22),
    empty: T[2],
    on: (q) =>
      rng.chance(cbd ? 0.16 : 0.07) && D.min.w >= u[0]
        ? { zone: q.zone, tab: q.tab, use: 'carpark' }
        : { zone: q.zone, tab: q.tab },
  });
}
function finish(b, J, k, parks) {
  densify(b);
  b.kind = floor(b);
  if (b.use === USE.PARK && b.G) parks.push(k);
  const T = SETTLE[b.zone];
  if (T && b.mode === MODE.BLOCK) {
    b.settle(T[0], T[1]);
    pockets(b);
  }
  stagger(b.lots);
  for (const l of b.lots) if (!S.clash || dodge(S.clash, l)) record(b, l, J);
}
/** Neighbours on level ground would have every ledge, roof edge and wall top in one plane, and planes that share a height flicker: each lot is lifted by 0 to 52 mm, so that it differs from all lots beside it by 12 mm or more. */
function stagger(L) {
  const R = L.map((l) => Math.hypot(l.w, l.d) / 2),
    near = (a, b, m) => {
      for (const [p, q] of [
        [a, b],
        [b, a],
      ]) {
        const c = Math.cos(p.yaw),
          s = Math.sin(p.yaw),
          dx = q.x - p.x,
          dz = q.z - p.z,
          k = Math.cos(q.yaw - p.yaw),
          v = Math.sin(q.yaw - p.yaw),
          ex = (Math.abs(k) * q.w + Math.abs(v) * q.d) / 2,
          ez = (Math.abs(v) * q.w + Math.abs(k) * q.d) / 2;
        if (Math.abs(dx * c - dz * s) > p.w / 2 + ex + m || Math.abs(dx * s + dz * c) > p.d / 2 + ez + m) return false;
      }
      return true;
    };
  for (let i = 0; i < L.length; i++) {
    const l = L[i],
      Y = [];
    for (let j = 0; j < i; j++) {
      const o = L[j],
        r = R[i] + R[j] + 1;
      if (Math.abs(o.y - l.y) < 0.08 && (o.x - l.x) ** 2 + (o.z - l.z) ** 2 < r * r && near(l, o, 0.8)) Y.push(o.y);
    }
    let best = 0,
      gap = -1;
    for (let k = 0; k < 5; k++) {
      const y = l.y + k * 0.013;
      let g = 1;
      for (const v of Y) g = Math.min(g, Math.abs(v - y));
      if (g > gap + 1e-6) {
        gap = g;
        best = k;
      }
      if (g >= 0.0119) break;
    }
    const d = best * 0.013;
    l.y += d;
    l.front -= d;
    l.drop += d;
  }
}
function open(k) {
  const { bi, bf, ro, P, L, go, gp } = S,
    zone = ZONE_LIST[bi[k * 5]].key,
    mode = bi[k * 5 + 1],
    dist = bi[k * 5 + 2],
    rings = [];
  for (let r = bi[k * 5 + 3]; r < bi[k * 5 + 4]; r++) {
    const q = [];
    for (let i = ro[r]; i < ro[r + 1]; i++) q.push([P[i * 3], P[i * 3 + 1], P[i * 3 + 2], L[i]]);
    rings.push(q);
  }
  const A = bf[k * 4 + 2],
    b = bbox(rings[0]),
    obs = [];
  S.grid.query(b.x0, b.z0, b.x1, b.z1, (o) => {
    obs.push(o);
  });
  const G =
    go[k + 1] > go[k] ? openGround({ x: gp[go[k]], z: gp[go[k] + 1], p: gp.subarray(go[k] + 2, go[k + 1]) }) : null;
  const B = new Block({
    k,
    rings,
    G,
    H: S.H,
    cls: (e) => S.ecls[e],
    open: (e) => S.eopen[e] === 1,
    width: (e) => S.ewid[e],
    street: (e) => S.kinds[S.estr[e]],
    zone,
    mode,
    dist,
    int: bf[k * 4 + 3],
    area: A,
    use: S.use[k],
    pat: mode === MODE.FARM ? 'farm_rural' : S.pats[dist] || '',
    style: S.styles[dist] || '',
    ang: S.angs[dist] ?? 0,
    areas: S.areas[k] || [],
    obs,
    box: b,
    rng: new Rng(hashN(k, Math.round(b.x0), Math.round(b.z0), 60)),
    zoneAt: (x, z) => ZONE_LIST[S.zo.at(x, z)].key,
    intAt: (x, z) => S.it.at(x, z) / 255,
  });
  B.shallow = Math.max(7.5, smallest(zone)[1]);
  B.kind = GROUND_KIND[zone] ?? 1;
  B.thick = (2 * A) / polyLen([...rings[0], rings[0][0]]);
  return B;
}

// ---------------------------------------------------------------- lots
/** Smallest width and depth at which the registered families offer a choice in a zone; lots below that would stay empty. */
const small = new Map();
function smallest(tab) {
  let v = small.get(tab);
  if (v) return v;
  const z = ZONES[tab] !== undefined ? tab : 'MIXED',
    L = (S?.ix.zones.get(z) || []).filter((a) => !a.style && a.corner !== 'only' && a.family !== 'generic'),
    at = (k) => L.map((a) => a[k][0]).sort((a, b) => a - b)[Math.min(2, L.length - 1)] ?? 0;
  small.set(tab, (v = [at('w'), at('d')]));
  return v;
}
/** Lot sizes for a row in a zone (or a table name of LOT_KINDS): returns { next(k, rng) -> { w, d, zone, tab }, min: { w, d }, dmax }. */
export function dims(zone, int, cls, rng, thick = 1e9) {
  const m = mainness(cls),
    T = LOT_KINDS[zone] || LOT_KINDS.MIXED,
    lo = smallest(zone),
    K = T.map((k) => ({
      ...k,
      r: [Math.min(k.r[1], Math.max(k.r[0], lo[0])), k.r[1], Math.min(k.r[3], Math.max(k.r[2], lo[1])), k.r[3]],
      q: Math.max(0, k.p(int, m)),
    })).filter((k) => k.q > 0.01 && k.r[2] <= thick * 1.02),
    L = K.length ? K : [T[0]],
    main = rng.weighted(
      L,
      L.map((k) => k.q ?? 1),
    );
  const next = (i, r) => {
    const k = r.chance(0.68)
        ? main
        : r.weighted(
            L,
            L.map((q) => q.q ?? 1),
          ),
      wm = k.wm ?? 0.45,
      x = clamp(wm + (r.f(-1, 1) + r.f(-1, 1)) * 0.27, 0, 1),
      y = clamp(0.5 + (r.f(-1, 1) + r.f(-1, 1)) * 0.3, 0, 1),
      odd = r.next(); // now and then two plots joined, or one split
    let w = k.r[0] + (k.r[1] - k.r[0]) * x;
    if (k.r[1] <= 18) {
      if (odd < 0.06) w = Math.min(w * r.f(1.7, 2.3), k.r[1] * 1.9);
      else if (odd < 0.12) w = Math.max(k.r[0], w * 0.72);
    }
    return { w, d: k.r[2] + (k.r[3] - k.r[2]) * y, zone, tab: zone };
  };
  return {
    next,
    min: { w: Math.min(...L.map((k) => k.r[0])), d: Math.min(...L.map((k) => k.r[2])) },
    dmax: Math.max(...L.map((k) => k.r[3])),
  };
}
const LOW = new Set(['RES_LOW', 'SUBURB', 'HILLSIDE']),
  HOUSING = new Set(['RES_LOW', 'RES_MID', 'SUBURB', 'OLDTOWN', 'POOR', 'HILLSIDE', 'MIXED']),
  DENSE = new Set([
    'COMMERCIAL',
    'MIXED',
    'OLDTOWN',
    'CBD',
    'VERTICAL',
    'SHOP',
    'SHOP_LOW',
    'BAND_TOP',
    'BAND_HI',
    'BAND_MID',
    'POOR',
  ]),
  SHOPS = new Set(['arcade', 'mall', 'market', 'yokocho', 'sando', 'promenade']),
  DEEP = {
    RES_LOW: [10.5, 18],
    SUBURB: [12, 22],
    RES_MID: [11.5, 20],
    MIXED: [12, 22],
    OLDTOWN: [10, 18],
    HILLSIDE: [10.5, 20],
    POOR: [8, 15],
    COMMERCIAL: [12, 22],
    HERITAGE: [13, 24],
  };
/** Pull of the nearest stations at a place, in standard deviations of the storey distribution. */
const pull = (x, z) =>
  S.pull[clamp(Math.floor((z + 24000) / 40), 0, 1199) * 1200 + clamp(Math.floor((x + 24000) / 40), 0, 1199)];
/** What lines a street of this block: { zone of the archetypes, tab: table of lots and storeys, band: main road }. */
export function character(b, s) {
  const { zone, rng } = b,
    m = mainness(s.cls);
  if (SHOPS.has(s.x))
    return zone === 'OLDTOWN' || zone === 'HERITAGE'
      ? { zone, tab: zone }
      : { zone: ['COMMERCIAL', 'CBD', 'VERTICAL'].includes(zone) ? 'COMMERCIAL' : 'MIXED', tab: 'SHOP' };
  if (m === 1 && BAND[zone]) return { zone: BAND[zone][0], tab: BAND[zone][1], band: true };
  if (zone === 'CBD')
    return m <= 0.55 && rng.chance(0.34) ? { zone: 'COMMERCIAL', tab: 'COMMERCIAL' } : { zone, tab: zone };
  if (!HOUSING.has(zone)) return { zone, tab: zone };
  const p = b.at(s, s.L / 2),
    v = pull(p[0], p[1]),
    shop = LOW.has(zone) ? 'SHOP_LOW' : 'SHOP';
  if (v > 0.75 && zone !== 'MIXED')
    return rng.chance(0.75) ? { zone: v > 1 ? 'COMMERCIAL' : 'MIXED', tab: shop } : { zone: 'MIXED', tab: 'MIXED' };
  if (v > 1.1) return { zone: 'COMMERCIAL', tab: 'COMMERCIAL' };
  if (m >= 0.75 && zone !== 'MIXED' && rng.chance(v > 0.25 ? 0.5 : 0.16)) return { zone: 'MIXED', tab: shop };
  return { zone, tab: zone };
}

/** Puts the special lots the city plan wants in this block (S.plan) on their best places. Runs before everything else, also before layoutBlock() of a street pattern. */
export function specials(b) {
  b.missed = [];
  for (let q = 0; q < 3; q++) {
    const id = S.plan[b.k * 3 + q];
    if (!id) continue;
    const P = PLAN[id - 1],
      u = USES[P.use].r,
      f = P.vary ? b.rng.f(0.5, 2.2) : b.rng.f(0.88, 1.12),
      o = { on: P.on, zone: useZone(P.use, b.zone) },
      big = P.part === 1 && b.area < P.w * P.d2 * 2.2;
    const lot = b.special(P.use, u, { w: big ? u[1] : P.w * f, d2: big ? u[3] : P.d2 * f, ...o });
    if (!lot) {
      b.missed.push(P.use);
      continue;
    }
    if (P.with && b.rng.chance(P.with[1])) {
      const r = USES[P.with[0]].r;
      b.special(P.with[0], r, { w: r[1] * 0.6, d2: r[3] * 0.6, ...o, zone: useZone(P.with[0], b.zone) });
    }
  }
}
const useZone = (use, zone) =>
  USES[use].by === 'civic'
    ? 'CIVIC'
    : ['commercial', 'hotels', 'station_front'].includes(USES[use].by)
      ? 'COMMERCIAL'
      : zone;

/** Default arrangement of a block by its zone: most important street first, then the middle. */
export function fill(b) {
  const { rng } = b;
  if (b.use === USE.PARK) {
    b.kind = 7;
    return;
  }
  if (b.area < 40 || b.thick < 4) {
    b.kind = b.area < 400 ? 6 : b.kind;
    return;
  }
  const sides = b.sides.filter((s) => s.open && s.L > 4).sort((p, q) => q.weight - p.weight);
  if (b.mode !== MODE.BLOCK) {
    for (const s of sides) rowOpen(b, s);
    return;
  } // open land: buildings only where the zone plan wants them, farmhouses in loose groups
  if (!sides.length) {
    b.infill(dims(b.zone, b.int, R.LANE, rng, b.thick), { empty: 0.5 });
    return;
  }
  (ARRANGE[b.zone] || rows)(b, sides);
}
/** Lots along every street, second rows behind passages where the block is deep, then the middle. */
export function rows(
  b,
  sides = b.sides.filter((s) => s.open && s.L > 4).sort((p, q) => q.weight - p.weight),
  opt = {},
) {
  const { rng, zone } = b,
    D0 = DEEP[zone];
  for (const s of sides) {
    const c = character(b, s),
      D = dims(c.tab, b.int, s.cls, rng, b.thick * 1.7);
    if (c.band && zone === 'COMMERCIAL') D.min.w = Math.max(D.min.w, 7);
    b.row(s, D.next, D.min, {
      dmax: D.dmax,
      keep: c.band && D0 ? D0[0] : 0,
      rear: D0 && !c.band ? { d: D0, keep: D0[0], chance: 0.85 } : null,
      gap: DENSE.has(c.tab) ? [0.04, 0.5] : null,
      inset: DENSE.has(c.tab) ? 0.35 : 0,
      on: () => ({ zone: c.zone, tab: c.tab }),
      ...opt,
    });
  }
  voids(b);
}
/** Share of the places in the middle of a block that stays open, where it differs from 0.16. */
const VOID = { CBD: 0.08, COMMERCIAL: 0.08, POOR: 0.04, VERTICAL: 0.05 };
/** Fills the middle of a block with lots of the usual size, parking and gardens between them. */
export function voids(b, opt = {}) {
  if (b.area - b.covered() < 90) return;
  b.infill(dims(b.zone, b.int, R.LANE, b.rng, b.thick * 1.7), { empty: VOID[b.zone] ?? 0.16, ...opt });
}

const ARRANGE = {
  RES_HIGH(b, S0) {
    const { rng, area: A } = b;
    b.kind = 4;
    if (A < 1700 || b.thick < 17) {
      if (!b.whole({ w: [19, 60], d: [18, 60], zone: 'RES_HIGH', tab: 'RES_HIGH' })) rows(b, S0);
      return;
    }
    let n = A < 9000 ? 1 : A < 19000 ? 2 : A < 32000 ? 3 : 4; // one project per block
    if (
      A > 8200 &&
      b.thick > 56 &&
      rng.chance(0.4) &&
      b.whole({ w: [80, 112], d: [58, 80], zone: 'RES_HIGH', tab: 'RES_HIGH', tower: 1, maxFront: 5, maxDrop: 10 })
    )
      n--;
    if (!n) {
      b.special('carpark', USES.carpark.r, { w: 36, d2: 28, on: 'calm' });
      return;
    } // three or four towers on one podium
    const m = b.estate({
      n,
      next: (k, r) => {
        const s = Math.sqrt(clamp((A / n) * r.f(0.7, 0.92), 1500, 4400)),
          e = r.f(0.95, 1.4);
        return { w: clamp(s * Math.sqrt(e), 34, 75), d: clamp(s / Math.sqrt(e), 30, 60) };
      },
      on: () => ({ zone: 'RES_HIGH', tab: 'RES_HIGH' }),
    });
    if (!m) return rows(b, S0);
    if (rng.chance(0.4)) b.special('carpark', USES.carpark.r, { w: 36, d2: 28, on: 'calm' });
    if (A > 12000 && rng.chance(0.5))
      b.special('kindergarten', USES.kindergarten.r, { w: 34, d2: 30, on: 'calm', zone: 'CIVIC' });
  },
  DANCHI(b, S0) {
    const { rng } = b,
      s0 = b.sides.reduce((p, q) => (q.L > (p?.L ?? 0) ? q : p), null);
    b.kind = 4;
    if (b.thick < 13) return rows(b, S0);
    if (mainness(S0[0].cls) === 1 && b.thick > 34 && rng.chance(0.4)) {
      const D = dims('BAND_LOW', b.int, S0[0].cls, rng, 24);
      b.row(S0[0], D.next, D.min, { dmax: 24, half: false, on: () => ({ zone: 'MIXED', tab: 'BAND_LOW' }) });
    }
    // all slabs of an estate look the same way: across the grid of the block when that is near south, else across the grid of the district
    const A = b.at(s0, 0),
      B = b.at(s0, s0.L),
      own = turn(-Math.atan2(B[1] - A[1], B[0] - A[0])),
      dist = turn((-b.ang * Math.PI) / 180),
      yaw = Math.abs(own) < 0.56 ? own : Math.abs(dist) < 0.56 ? dist : Math.sign(own) * 0.5,
      e = hashN(Math.floor(b.box.x0 / 520), Math.floor(b.box.z0 / 520), 7) % 100;
    const type = e < 52 ? [5, 13.5] : e < 72 ? [8, 22] : [14, 38.5],
      small = b.thick < 24,
      n = b.slabs({
        yaw,
        height: type[1],
        w: small ? [28, 46, 90] : [45, 58, 110],
        d: [small ? 22 : 24, type[0] > 5 ? 44 : 35],
        on: () => ({ zone: 'DANCHI', tab: 'DANCHI', fl: rng.chance(0.12) ? 0 : type[0] - (rng.chance(0.25) ? 1 : 0) }),
      });
    if (!n) return rows(b, S0);
    if (type[0] > 5 || rng.chance(0.4)) b.special('carpark', USES.carpark.r, { w: 38, d2: 24, on: 'calm' });
    if (b.area - b.covered() > 2500)
      b.infill(dims('DANCHI', b.int, R.LANE, rng), { min: 28, max: 60, count: 2, empty: 0.35 });
  },
  CBD(b, S0) {
    const { rng } = b,
      main = mainness(S0[0].cls);
    b.kind = 0;
    const q = rng.next(); // one house on the whole block | perimeter with a court | lots along the streets
    if (b.area > 2000 && b.thick > 22 && q < 0.2 + 0.22 * b.int * main) {
      const l = b.whole({ w: [34, 95], d: [30, 80], share: 0.5, zone: 'CBD', tab: 'CBD' });
      if (l) {
        rows(b, S0);
        return;
      }
    }
    if (b.thick > 27 && q > 0.8) {
      b.ring(
        { next: (k, r) => ({ w: r.f(18, 42), zone: 'CBD', tab: 'CBD' }), min: { w: 14, d: 17 } },
        { depth: rng.f(19, 24), gap: [0.04, 0.5], inset: 0.35 },
      );
      return;
    }
    rows(b, S0);
  },
  VERTICAL(b, S0) {
    const { rng } = b;
    if (b.area > 1600 && b.thick > 20 && rng.chance(mainness(S0[0].cls) >= 0.75 ? 0.5 : 0.2))
      b.whole({ w: [36, 95], d: [30, 75], share: 0.35, zone: 'VERTICAL', tab: 'VERTICAL' });
    rows(b, S0);
  },
  RES_MID(b, S0) {
    if (b.style !== 'london' || b.rng.chance(0.15)) return rows(b, S0);
    terraces(b, S0);
  },
  MIXED(b, S0) {
    if (b.style !== 'london' || b.rng.chance(0.4)) return rows(b, S0);
    terraces(b, S0);
  },
  INDUSTRIAL(b, S0) {
    if (b.thick > 42 && b.rng.chance(0.55))
      b.whole({ w: [60, 200], d: [45, 150], zone: 'INDUSTRIAL', tab: 'INDUSTRIAL' });
    big(b, S0, 0.04, { max: 170, count: 12, empty: 0.12 });
  },
  PORT(b, S0) {
    if (b.thick > 40 && b.rng.chance(0.4)) b.whole({ w: [60, 200], d: [45, 120], zone: 'PORT', tab: 'PORT' });
    big(b, S0, 0.1, { max: 200, count: 6, empty: 0.2 });
  },
  TECH(b, S0) {
    b.kind = 4;
    big(b, S0, 0.34);
  },
  CIVIC(b, S0) {
    if (b.thick > 28 && b.rng.chance(0.35)) b.whole({ w: [40, 130], d: [36, 110], zone: 'CIVIC', tab: 'CIVIC' });
    big(b, S0, 0.1);
    greens(b);
  },
  RESORT(b, S0) {
    b.kind = 4;
    big(b, S0, 0.36);
  },
};
const turn = (a) => a - Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
/** Large lots over half or all of the depth, some places stay green or yards. */
function big(b, S0, skip, mid = { max: 120, count: 3, empty: 0.4 }) {
  const { rng } = b;
  for (const s of S0) {
    const D = dims(b.zone, b.int, s.cls, rng, b.thick * 1.7);
    b.row(s, D.next, D.min, { dmax: D.dmax, skip, on: () => ({ zone: b.zone, tab: b.zone }) });
  }
  if (b.area - b.covered() > 1500 && skip < 0.2)
    b.infill(dims(b.zone, b.int, R.LANE, rng, b.thick), { min: 18, ...mid });
}
/** Open places between public buildings: courts with lawns and trees, garden squares, sports grounds and car parks instead of bare paving. */
function greens(b) {
  const { rng } = b;
  for (const q of b.voids(17, 134, 7)) {
    const t = q.w >= q.d,
      w = (t ? q.w : q.d) - 3.5,
      d = (t ? q.d : q.w) - 3.5,
      u = rng.next(),
      use =
        w >= 40 && d >= 35
          ? u < 0.68
            ? 'quad'
            : u < 0.86
              ? 'garden_square'
              : 'sports'
          : w >= 25 && d >= 20 && u < 0.6
            ? 'garden_square'
            : 'carpark',
      r = USES[use].r,
      p = { x: q.x, z: q.z, yaw: t ? q.yaw : q.yaw + Math.PI / 2, w: Math.min(w, r[1]), d: Math.min(d, r[3]) };
    if (p.w < r[0] || p.d < r[2]) continue;
    b.put(p, { flags: BFLAG.INNER, use, zone: b.zone, tab: b.zone, maxFront: 5, maxDrop: 10 });
  }
}
/** London terraces: narrow deep lots, one design per row of 40 to 200 m (lot.terrace), gardens behind. */
function terraces(b, S0) {
  const { rng } = b,
    deep = S.terraces ? 30 : 19;
  b.kind = 4;
  S0.forEach((s, i) => {
    if (s.L < 24) return;
    if (mainness(s.cls) === 1) {
      const D = dims('BAND_MID', b.int, s.cls, rng, b.thick * 1.7);
      b.row(s, D.next, D.min, { dmax: 26, keep: 18, on: () => ({ zone: 'MIXED', tab: 'BAND_MID' }) });
      return;
    }
    const w = rng.chance(0.2) ? rng.f(5.2, 5.84) : rng.f(6.06, 7.6),
      id = hashN(b.k, i, 77),
      len = rng.f(60, 160);
    b.row(
      s,
      () => ({ w, d: Math.min(deep, 29) }),
      { w: 4.8, d: Math.min(deep, 17) },
      { dmax: deep, on: (k, no) => ({ zone: b.zone, tab: 'TERRACE', terrace: hashN(id, Math.floor((no * w) / len)) }) },
    );
  });
}
function rowOpen(b, s) {
  const step = 60;
  for (let a = 0; a < s.L; a += step) {
    const e = Math.min(s.L, a + step),
      p = b.at(s, (a + e) / 2),
      q = b.at(s, Math.min(s.L, (a + e) / 2 + 1)),
      l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1,
      x = p[0] - ((q[1] - p[1]) / l) * 12,
      z = p[1] + ((q[0] - p[0]) / l) * 12,
      key = b.zoneAt(x, z),
      Z = ZONE_LIST[ZONES[key]];
    if (wet(x, z)) continue;
    const farm = key === 'FARM';
    if (!Z.urban && !farm) continue;
    const near = hashN(Math.floor(x / 260), Math.floor(z / 260), 5) % 100;
    if (farm && (near > 32 || b.rng.chance(0.45))) continue;
    let u = a;
    const D = dims(LOT_KINDS[key] ? key : 'FARM', b.intAt(x, z), s.cls, b.rng);
    for (let k = 0; k < 12; k++) {
      const w = D.next(k, b.rng),
        v = u + w.w;
      if (v > e + 8 || v > s.L) break;
      const st = b.strip(s, u, v, 60);
      u = v + (farm ? b.rng.f(2, 14) : 0.1);
      if (!st || st.free < D.min.d || st.w < D.min.w * 0.8) continue;
      const d = Math.min(w.d, st.free),
        cx = st.x0 + (st.ux * st.w) / 2 + st.nx * d * 0.9,
        cz = st.z0 + (st.uz * st.w) / 2 + st.nz * d * 0.9;
      if (b.crowded(st, d) || wet(cx, cz)) continue;
      b.putStrip(st, d, {
        side: s,
        a: v - w.w,
        b: Math.min(s.L, v),
        zone: key,
        tab: key,
        use: farm && b.rng.chance(0.16) ? 'greenhouse' : '',
        maxFront: 4.5,
        maxDrop: 8,
      });
    }
  }
}

// ---------------------------------------------------------------- storeys
/** Normal distribution function. */
const phi = (x) => {
  const t = 1 / (1 + 0.2316419 * Math.abs(x)),
    p =
      0.3989423 *
      Math.exp((-x * x) / 2) *
      t *
      (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x > 0 ? 1 - p : p;
};
const cum = new Map(),
  curve = (tab) => {
    let c = cum.get(tab);
    if (!c) {
      const s = SHARES[tab] || SHARES.MIXED,
        t = s.reduce((a, b) => a + b, 0);
      let v = 0;
      cum.set(tab, (c = s.map((p) => (v += p / t))));
    }
    return c;
  };
/** Storeys at the place u (0..1) of a distribution. */
function quantile(tab, u) {
  const c = curve(tab);
  let i = 0;
  while (i < c.length - 1 && u > c[i]) i++;
  const a = i ? c[i - 1] : 0,
    [lo, hi] = BINS[i],
    t = clamp((u - a) / (c[i] - a || 1), 0, 0.999);
  return lo + Math.floor(Math.pow(t, 1.2) * (hi - lo + 1));
}
const SIZE = {
  COMMERCIAL: 180,
  MIXED: 190,
  RES_MID: 165,
  RES_LOW: 145,
  SUBURB: 200,
  OLDTOWN: 105,
  POOR: 85,
  CBD: 1000,
  VERTICAL: 220,
  CIVIC: 2300,
  HILLSIDE: 175,
  WATERFRONT: 700,
  RESORT: 2300,
  HERITAGE: 180,
  TECH: 3300,
  INDUSTRIAL: 1600,
  PORT: 6000,
  RES_HIGH: 2800,
  DANCHI: 1700,
  FARM: 750,
  BAND_TOP: 480,
  BAND_HI: 420,
  BAND_MID: 420,
  BAND_LOW: 480,
  BAND_SUB: 480,
  SHOP: 110,
  SHOP_LOW: 125,
  TERRACE: 160,
};
/** What the law allows at a lot: { H: metres, W: width of the widest road, wall: height straight above the front }. */
function law(b, l, tab) {
  const L = LAW[l.tower && LAW[l.zone] ? l.zone : b.zone] || LAW.MIXED,
    s = l.side,
    inner = !s,
    band = tab.startsWith('BAND') || tab.startsWith('SHOP'),
    W = inner
      ? 4.5
      : Math.max(
          4,
          s.W,
          l.flags & BFLAG.SIDE_R && s.prev?.open ? s.prev.W : 0,
          l.flags & BFLAG.SIDE_L && s.next?.open ? s.next.W : 0,
        ),
    home = L.home && !band,
    k = home ? 1.25 : L.slope || 1.5,
    reach = home ? 22 : 45;
  let H = l.tower || l.d > reach || W > reach ? 1e9 : k * (W + 1.5 + l.d * 0.5);
  const wall = k * (W + 1.5 + (l.inset || 0)); // storeys above the wall height step back
  const far = Math.min(
      band ? Math.max(L.far, 4 + W * 0.09) : L.far,
      W < 12 && !l.tower && !L.slope ? W * (home ? 0.4 : 0.6) : 99,
    ),
    fh = L.fh;
  H = Math.min(H, Math.max(1, Math.floor(far / (L.cov * 0.85) + 0.35)) * fh + 0.4);
  if (L.north && !band)
    H = Math.min(H, L.north + 1.25 * (1 + 0.5 * (Math.abs(l.w * Math.sin(l.yaw)) + Math.abs(l.d * Math.cos(l.yaw)))));
  H = Math.min(H, band ? 60 : L.abs, 6.5 * Math.min(l.w, l.d) + 2);
  if (S.hl) {
    const v = S.hl.at(l.x, l.z);
    if (v < 65535) H = Math.min(H, Math.max(3.2, v));
  }
  return { H, W, wall, fh };
}
/** Wished number of floors of a lot: its place in the distribution of the zone moves with prosperity, size, street, corner and stations. */
function storeys(b, l, tab, q, int, rng) {
  const [im, is] = S.im[b.zone] || [0.5, 0.2],
    m = l.side ? mainness(l.side.cls) : 0,
    band = tab.startsWith('BAND');
  const s =
    0.42 * clamp((int - im) / is, -2, 2) +
    0.42 * clamp(Math.log((l.w * l.d) / (SIZE[tab] || 200)), -1.4, 1.6) +
    (band ? 0 : m >= 1 ? 0.4 : m >= 0.75 ? 0.35 : m >= 0.5 ? 0.05 : m > 0 ? -0.12 : -0.35) +
    (l.flags & BFLAG.CORNER ? 0.18 : 0) +
    (tab.startsWith('SHOP') ? 0.4 : b.zone === 'COMMERCIAL' ? 0.45 : 1) * pull(l.x, l.z) -
    0.04;
  let fl = quantile(tab, phi((rng.gauss() + s) * 0.86));
  const top = Math.max(1, Math.floor((q.H + 0.2) / q.fh));
  return Math.max(1, Math.min(fl, top));
}

/** Decides and stores one lot. J: results of the job. */
function record(b, l, J) {
  l.flags |= b.flanks(l);
  if (!(l.flags & BFLAG.INNER) && b.mode === MODE.BLOCK) {
    const f = b.nearSide(l.x + Math.sin(l.yaw) * l.d * 0.5, l.z + Math.cos(l.yaw) * l.d * 0.5);
    if (!f || f.d > (OPEN_USES.has(l.use) ? 7.5 : 16)) l.flags |= BFLAG.INNER;
  } // behind other land: no street in front. Houses behind a deep verge keep theirs
  if (S.raw && !l.use && steep(l) > 0.577) return; // no house on ground steeper than 30 degrees, the slope stays green
  const at = places(S.zo, b.zone, l.x, l.z),
    zone = own(l.zone || b.zone, at),
    zk = ZONE_LIST[ZONES[zone]],
    rng = new Rng(l.terrace || hashN(b.k, Math.round(l.x * 10), Math.round(l.z * 10))),
    int = clamp(b.intAt(l.x, l.z) || b.int, 0, 1),
    corner = !!(l.flags & BFLAG.CORNER); // the houses of a terrace draw the same lots, so they become one row of one kind
  const m = l.side ? mainness(l.side.cls) : 0,
    tab =
      l.tab && SHARES[l.tab]
        ? l.tab
        : !l.use && m === 1 && BAND[b.zone] && (zone === b.zone || zone === BAND[b.zone][0])
          ? BAND[b.zone][1]
          : SHARES[zone]
            ? zone
            : 'MIXED';
  let use = l.use || '';
  if (HEAVY[use] && nearHomes(S.zo, use, l.x, l.z)) use = '';
  if (use && l.drop > 6 && l.w * l.d < 1500 && !['temple', 'shrine', 'vacant', 'carpark'].includes(use)) use = '';
  /* no police box or clinic on a wall of three storeys: a house for slopes stands there */ const S0 = l.w * l.d,
    U = USES.carpark.r;
  if (!use && !l.tower && !l.terrace && S0 < 700 && l.d >= 10 && l.w >= 5 && b.mode === MODE.BLOCK) {
    const f = EMPTY.zones[b.zone] ?? 1,
      u = rng.next();
    if (u < EMPTY.vacant * f) use = 'vacant';
    else if (u < (EMPTY.vacant + EMPTY.carpark * 1.35) * f && l.w >= U[0] && l.w <= U[1] && l.d <= U[3])
      use = 'carpark';
  }
  if (use) {
    J.uses.push([
      use,
      Math.round(l.x * 10) / 10,
      Math.round(l.z * 10) / 10,
      Math.round(l.w * 10) / 10,
      Math.round(l.d * 10) / 10,
    ]);
    if (OPEN_USES.has(use) && !S.ix.uses.has(use)) return;
  }
  let q = law(b, l, tab),
    fl = l.fl || storeys(b, l, tab, q, int, rng);
  if (
    b.style === 'midlevels' &&
    zone === 'HILLSIDE' &&
    !use &&
    !l.fl &&
    !l.terrace &&
    l.side?.W >= 7.5 &&
    l.w >= 13 &&
    l.d >= 14 &&
    rng.chance(m >= 0.5 ? 0.42 : 0.2)
  ) {
    const H = Math.min(rng.f(64, 112), S.hl ? S.hl.at(l.x, l.z) : 1e9);
    if (H > 63) {
      q = { ...q, H, wall: 1e9 };
      fl = Math.floor(H / 3.1);
    }
  } // the slim towers of the Mid-Levels
  if (use) q.H = Math.max(q.H, 31);
  if (q.wall < 1e9) q.H = Math.max(3.2, Math.min(q.H, laneCap(l, [b.zone, ZONE_LIST[S.zo.at(l.x, l.z)].key])));
  const near = neighbours(J, l),
    avoid = new Set(l.terrace ? [] : near.map((n) => n.a.id)),
    row = l.terrace ? [] : near.filter((n) => besideOf(l, n)),
    beside = new Set(row.map((n) => n.a.id)),
    ban = l.terrace || use || !row.length ? new Set() : rhythm(l, (p, dir) => side(J, p, dir), new Set());
  let share = J.share.get(b.dist);
  if (!share) J.share.set(b.dist, (share = Object.assign(new Map(), { n: 0 })));
  const lot = {
    zone,
    w: l.w,
    d: l.d,
    int,
    corner,
    slope: l.drop > 2.2,
    style: b.style,
    inner: !!(l.flags & BFLAG.INNER),
    fl: use && S.ix.uses.has(use) ? 0 : fl,
    maxH: q.H,
    step: fl * q.fh > q.wall,
    use,
    dist: b.dist,
    beside,
    prefer: S.prefer[zone],
    at,
    rise: -l.front,
    cross:
      l.side && b.at && !(l.flags & BFLAG.INNER)
        ? Math.max(...[l.a, l.b].map((s) => Math.abs(b.at(l.side, s)[2] - b.at(l.side, (l.a + l.b) / 2)[2])))
        : 0,
    share,
  };
  const hue = tone(b.dist);
  let a = null,
    floors = fl,
    seed = 0,
    skin = null,
    w = l.w,
    d = l.d,
    cx = l.x,
    cz = l.z;
  const rh = [...ban];
  for (let t = 0; t < 12; t++) {
    if (t === 9) for (const id of rh) ban.delete(id);
    w = l.w;
    d = l.d;
    cx = l.x;
    cz = l.z;
    a =
      pickArchetype(S.reg, lot, rng, avoid, ban) ||
      (zone !== b.zone ? pickArchetype(S.reg, { ...lot, zone: b.zone }, rng, avoid, ban) : null);
    if (!a) {
      const f =
        fitArchetype(S.reg, lot, rng, ban) ||
        fitArchetype(S.reg, lot, rng) ||
        (at[1] || zone !== b.zone
          ? fitArchetype(S.reg, { ...lot, zone: at[1] || b.zone }, rng) ||
            fitArchetype(S.reg, { ...lot, at: null }, rng)
          : null);
      if (!f) {
        const n = (J.none[zone] ||= [0, []]);
        n[0]++;
        if (n[1].length < 3)
          n[1].push(
            `${l.w.toFixed(2)}x${l.d.toFixed(1)}@${int.toFixed(1)}${l.inner ? 'i' : ''}${l.drop > 2.2 ? 's' : ''}/${q.H.toFixed(0)}`,
          );
        return;
      }
      a = f.a;
      if (f.w < w || f.d < d) {
        const k = (d - f.d) / 2;
        w = f.w;
        d = f.d;
        cx = l.x + Math.sin(l.yaw) * k;
        cz = l.z + Math.cos(l.yaw) * k;
      }
    } // a smaller house at the front of the lot
    floors = height(
      a,
      use && a.use ? Math.round(a.floors[0] + (a.floors[1] - a.floors[0]) * rng.next() ** 1.5) : fl,
      q,
      rng,
    );
    seed = l.terrace
      ? ((l.terrace & 0xfffff000) | (hashN(Math.round(l.x * 7), Math.round(l.z * 7)) & 0xfff)) >>> 0
      : hashN(b.k, Math.round(l.x * 7), Math.round(l.z * 7));
    if (l.terrace)
      while (near.some((n) => n.b.seed === seed)) seed = ((seed & 0xfffff000) | ((seed + 1) & 0xfff)) >>> 0; // houses of a terrace never have the very same number
    const same = l.terrace ? [] : near.filter((n) => n.a === a),
      seen = new Map(),
      look = (s) => {
        let v = seen.get(s);
        if (!v)
          seen.set(
            s,
            (v = face(a, {
              w,
              d,
              h: floors * a.floorH,
              drop: l.drop,
              front: l.front,
              floors,
              seed: s,
              zone,
              int,
              flags: l.flags,
            })),
          );
        return v;
      };
    skin = null;
    if (lot.rise > 1.2 && t < 9 && look(seed) === BROKEN) {
      ban.add(a.id);
      continue;
    } // too shallow for the stairs of this type
    if (!same.length) {
      if (row.length && PAINT.has(b.zone))
        for (let i = 0; i < 3; i++) {
          if (i) seed = hashN(seed, i, 3);
          skin = look(seed);
          if (row.every((n) => rgb(skin[0], (n.face ||= face(n.a, n.b))[0]) > 30) && (i || inTone(hue, skin[0]))) break;
        }
      break;
    }
    let ok = false;
    for (let i = 0; i < (t > 9 ? 24 : 6) && !ok; i++) {
      if (i) seed = hashN(seed, i);
      const me = look(seed);
      ok = same.every((n) => differ(me, (n.face ||= face(n.a, n.b))));
    }
    if (ok) break;
    ban.add(a.id);
    if (t === 11 && !use) {
      const v = pickArchetype(S.reg, { ...lot, use: 'vacant' }, rng);
      if (v?.use === 'vacant') {
        a = v;
        floors = Math.max(1, v.floors[0]);
        w = l.w;
        d = l.d;
        cx = l.x;
        cz = l.z;
        J.uses.push([
          'vacant',
          Math.round(cx * 10) / 10,
          Math.round(cz * 10) / 10,
          Math.round(w * 10) / 10,
          Math.round(d * 10) / 10,
        ]);
      }
    }
  } /* nothing different is left: the plot stays empty */ // the same house in the same colour next door never happens
  if (
    lot.rise > 1.2 &&
    face(a, { w, d, h: floors * a.floorH, drop: l.drop, front: l.front, floors, seed, zone, int, flags: l.flags }) ===
      BROKEN
  ) {
    a = S.reg.byId.get('gen_house');
    floors = clamp(fl, 1, 2);
  } // nothing with stairs of its own fits: the plain house
  if (a.gateX && l.side && lot.cross > 0.25) {
    let x = null;
    const B0 = { w, d, h: floors * a.floorH, drop: l.drop, front: l.front, floors, seed, zone, int, flags: l.flags };
    try {
      x = a.gateX(B0, new Rng(seed >>> 0));
    } catch {
      /* no gate */
    }
    if (x !== null) {
      const c = Math.cos(l.yaw),
        s = Math.sin(l.yaw),
        f = b.at(l.side, b.arcAt(l.side, cx + x * c + (d / 2) * s, cz - x * s + (d / 2) * c))[2] + LAYER.LOT - l.y;
      l.front = clamp(f, -l.drop + 0.1, 0);
    }
  } // a school on a climbing street: the lot meets the street at the height it has before the gate
  b.wetSide ??= b.sides.some((s) => s.kind === 'water');
  const flags = l.flags | (b.wetSide ? BFLAG.WATERSIDE : 0) | (pull(cx, cz) > 0.7 ? BFLAG.STATION : 0),
    i = J.U.length / 3;
  J.F.push(cx, l.y, cz, l.yaw, w, d, floors * a.floorH, l.drop, l.front);
  if (b.mode !== MODE.BLOCK) J.loose.push(i);
  J.U.push(S.idx.get(a.id), seed, packInfo(floors, zk.id, int * 255, flags));
  const n = {
      x: cx,
      z: cz,
      yaw: l.yaw,
      w,
      d,
      r: Math.hypot(w, d) / 2,
      a,
      face: skin,
      b: { w, d, h: floors * a.floorH, drop: l.drop, front: l.front, floors, seed, zone, int, flags },
    },
    key = cell(cx, cz);
  let c = J.near.get(key);
  if (!c) J.near.set(key, (c = []));
  c.push(n);
  if (!a.use) {
    share.n++;
    share.set(a.id, (share.get(a.id) || 0) + 1);
  }
  // ---- could a tower stand here? The stage chooses the best places of the whole city
  if (
    !use &&
    TOWERS.per[b.zone] &&
    !at.some((z) => FLAT.has(z)) &&
    S0 >= TOWERS.area &&
    Math.min(l.w, l.d) >= 26 &&
    (q.W >= TOWERS.road || (l.tower && q.W >= 9 && b.area > 4500)) &&
    l.drop < 5
  ) {
    const hl = S.hl ? S.hl.at(l.x, l.z) : 65535;
    if (hl < 70) return;
    const [im, is] = S.im[b.zone] || [0.5, 0.2];
    J.tow.push(
      i,
      ZONES[b.zone],
      0.75 * clamp((int - im) / is, -2, 2) +
        0.75 * pull(cx, cz) +
        0.5 * Math.log(S0 / 1500) +
        0.4 * Math.log(q.W / 20) +
        (corner ? 0.15 : 0) +
        rng.gauss(0, 0.62),
      hl,
      l.w,
      l.d,
      corner ? 1 : 0,
      b.dist,
      l.x,
      l.z,
    );
  }
}
/** Natural slope below a lot (tangent), measured as in verify/checks/terrain.mjs. */
function steep(l) {
  const s = clamp(Math.hypot(l.w, l.d) / 2, 12, 60),
    h = (x, z) => {
      const u = clamp((x + 24000) / 10, 0, HM.n - 1.001),
        v = clamp((z + 24000) / 10, 0, HM.n - 1.001),
        i = Math.floor(u),
        j = Math.floor(v),
        a = u - i,
        b = v - j,
        k = j * HM.n + i;
      return (
        (S.raw[k] * (1 - a) + S.raw[k + 1] * a) * (1 - b) + (S.raw[k + HM.n] * (1 - a) + S.raw[k + HM.n + 1] * a) * b
      );
    };
  return Math.hypot(h(l.x + s, l.z) - h(l.x - s, l.z), h(l.x, l.z + s) - h(l.x, l.z - s)) / (2 * s);
}
/** Final number of floors: within the archetype, below the law, drawn to the heights where real buildings gather (31, 45, 60 m). */
function height(a, fl, q, rng) {
  const top = Math.max(1, Math.floor((q.H + 0.35) / a.floorH));
  let f = clamp(fl, a.floors[0], a.floors[1]);
  const h = f * a.floorH;
  for (const [H, lo, hi] of STEPS)
    if (h > H - lo && h < H + hi && rng.chance(0.62))
      f = clamp(Math.floor((H + 0.4) / a.floorH), a.floors[0], a.floors[1]);
  return Math.max(a.floors[0], Math.min(f, top));
}
/** Rows of houses where a wall never has the paint of the one next door. */
const PAINT = new Set(['SUBURB', 'RES_LOW', 'HILLSIDE']);
const BROKEN = [0, 0],
  face = (a, b) => {
    let f;
    try {
      f = farArchetype(a, b) || {};
    } catch {
      return BROKEN;
    }
    return [f.color ?? 0, f.roof ?? 0];
  },
  rgb = (a, b) =>
    Math.abs((a >> 16) - (b >> 16)) + Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) + Math.abs((a & 255) - (b & 255)),
  differ = (p, q) => rgb(p[0], q[0]) > 26 || rgb(p[1], q[1]) > 60;
const cell = (x, z) => Math.floor((x + 24000) / 60) * 4096 + Math.floor((z + 24000) / 60);
/** Does a house stand next door in the same row (sides less than 3.5 m apart)? */
const besideOf = (l, n) => {
  const c = Math.cos(l.yaw),
    s = Math.sin(l.yaw),
    dx = n.x - l.x,
    dz = n.z - l.z;
  return (
    Math.cos(n.yaw - l.yaw) > 0.8 &&
    Math.abs(dx * s + dz * c) < (l.d + n.d) * 0.35 &&
    Math.abs(dx * c - dz * s) < (l.w + n.w) / 2 + 3.5
  );
};
/** The house beside p on its left (dir -1) or right (1) in the same row, of those built so far. p: lot or house. */
function side(J, p, dir) {
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw);
  let best = null,
    bg = 3.2;
  for (const n of neighbours(J, p)) {
    const dx = n.x - p.x,
      dz = n.z - p.z,
      u = (dx * c - dz * s) * dir;
    if (u <= 0 || n === p) continue;
    const g = u - (p.w + n.w) / 2;
    if (g < bg && besideOf(p, n)) {
      bg = g;
      best = n;
    }
  }
  return best;
}
/** Buildings placed so far that stand next to a lot or across a narrow street. */
function neighbours(J, l) {
  const out = [],
    r = Math.hypot(l.w, l.d) / 2,
    i = Math.floor((l.x + 24000) / 60),
    j = Math.floor((l.z + 24000) / 60);
  const m = r > 28 ? 3 : 1;
  for (let p = i - m; p <= i + m; p++)
    for (let q = j - m; q <= j + m; q++)
      for (const n of J.near.get(p * 4096 + q) || [])
        if (Math.hypot(n.x - l.x, n.z - l.z) < (r + n.r) * 0.92 + 5) out.push(n);
  return out;
}
