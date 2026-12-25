// Street furniture of one cell: lamps, utility poles and their cables, traffic signals, bus stops, guard rails, vending machines,
// bicycles, parked cars and the small things on the kerb strip. Everything is placed from the road graph (edges, nodes), the zone
// raster, the lots and the station list; missing data only means fewer things.
//   edge side: +1 left, -1 right of a -> b. s = metres along the drawable part of an edge. Lateral offsets are measured from the centre line.
import { ROAD_LIST, ROADS as R, ZONE_LIST, NODE_CTRL, LAYER, BFLAG } from '../../core/constants.js';
import { M } from '../../core/matids.js';
import { MeshBuilder } from '../../core/meshbuilder.js';
import { Rng, hash01, hashN, hashStr } from '../../core/rng.js';
import { edgeRibbon } from '../../core/ribbon.js';
import { junctionLayout } from '../../core/junction.js';
import { inPoly } from '../../core/geo.js';
import { pointOn } from '../../core/lanes.js';
import { signalPlan } from '../../core/signals.js';
import { districtAt } from '../../core/districts.js';
import { props as STREET, CABLES, DROP } from '../props/street.js';
import { beam } from '../props/street.kit.js';
import { mast, pedHead, pedPole, props as SIG } from '../props/signals.js';
import { skyFloor } from './skywalks-clear.js';
import { ownStreet, streetClear } from './streetscape-geom.js';
import { inPier, beamOver } from './structures-viaduct-piers.js';

let footClear = () => false;
try {
  footClear = (await import('./footbridges-geom.js')).footClear || footClear;
} catch {
  /* no footbridges */
} // stairs, ramps and lifts of footbridges
let entrances = null;
try {
  entrances = (await import('./extras.js')).stationEntrances;
} catch {
  /* no metro layer: nothing to keep clear */
}

const MAX_INST = 1150,
  WALK = LAYER.SIDEWALK,
  setOf = (s) => new Set(s.split(' '));
const WIRE_ZONES = setOf('RES_LOW OLDTOWN POOR MIXED HILLSIDE SUBURB FARM'),
  WIRE_CLS = new Set([R.COLLECTOR, R.STREET, R.LANE, R.ALLEY]);
const LOOK = { 9: 'andon', 13: 'iron', 20: 'iron', 49: 'andon', 54: 'andon' }; // districts with their own lamps
const LONG = /^(bicycle_row|planter|bus_stop|taxi_stand)/; // things of 2 to 4 m
const TALL = { bus_stop: 2.9, bus_pole: 3, taxi_stand: 3.6 }; // heights of the things under walkways and footbridges, others stay below 1.7 m
const LIGHT = {
  lamp_avenue: [9.8, 2.6],
  lamp_avenue_banner: [9.8, 2.6],
  lamp_street: [6.8, 1.4],
  lamp_globe: [3.9, 0],
  lamp_alley: [4.5, 0.74],
  lamp_iron: [3.45, 0],
  lamp_andon: [1.9, 0],
  lamp_expressway: [10.3, 2.4],
  lamp_slim: [4.7, 0],
  utility_pole_tr3: [5, 0.82],
  utility_pole_lamp: [5, 0.82],
  utility_pole_wood_lamp: [5, 0.82],
}; // height, reach
// kerb strip items: length along the kerb, depth, 1 = its front looks at the footway instead of the road
const ITEM = {
  planter_box: [2.1, 0.62],
  planter_tub: [0.85, 0.78],
  bench: [1.7, 0.66, 1],
  bench_stone: [2, 0.52, 1],
  bin: [1.35, 0.46, 1],
  bin_round: [0.6, 0.52],
  bollard: [0.3, 0.2],
  bollard_iron: [0.3, 0.24],
  postbox: [0.6, 0.46, 1],
  postbox_old: [0.6, 0.5, 1],
  phone_booth: [1.1, 1.05, 1],
  newsstand: [2.9, 1.6],
  cabinet: [1.3, 0.54, 1],
  cabinet_slim: [0.7, 0.42, 1],
  hydrant: [0.4, 0.36],
  hydrant_sign: [0.65, 0.5, 1],
  map_board: [1.75, 0.34],
  street_clock: [0.6, 0.44],
  bicycle_rack: [2.7, 0.8],
  cones: [2.7, 0.4],
  road_barrier: [1.9, 0.56],
  trash_pile: [2.4, 0.62],
  crates: [1.6, 0.36],
  flower_pots: [2.4, 0.42],
  bicycles: [1.9, 0.6],
};
// zone: mean distance between items, weights
const Z = (gap, s) => ({
  gap,
  ids: s.split(' ').map((q) => q.split(':')[0]),
  w: s.split(' ').map((q) => +q.split(':')[1]),
});
const KIT = {
  CBD: Z(
    11.7,
    'planter_box:3 bench_stone:2 bin_round:1 cabinet_slim:.8 hydrant:.7 bicycle_rack:.5 postbox:.4 map_board:.4 street_clock:.2',
  ),
  COMMERCIAL: Z(
    6.2,
    'bicycles:3 planter_tub:2 bin:1.3 bench:1 postbox:.5 phone_booth:.35 cabinet:1 newsstand:.25 street_clock:.25 hydrant_sign:.6 map_board:.3 cones:.3',
  ),
  MIXED: Z(
    8.6,
    'bicycles:2.4 planter_tub:1.3 cabinet:1 bin:.7 postbox:.5 hydrant_sign:.6 bench:.6 phone_booth:.2 flower_pots:.7 crates:.3',
  ),
  RES_HIGH: Z(11.7, 'planter_box:2.4 bench:1.3 bicycle_rack:.7 bin_round:.6 postbox:.4 hydrant:.5 cabinet_slim:.6'),
  RES_MID: Z(
    11.7,
    'planter_tub:1.2 bicycles:1.4 postbox:.5 cabinet:.8 hydrant_sign:.6 trash_pile:.3 bench:.4 flower_pots:.6',
  ),
  RES_LOW: Z(18.7, 'postbox:.5 hydrant_sign:.8 cabinet_slim:.6 flower_pots:.8 bicycles:.6'),
  HILLSIDE: Z(20.3, 'postbox:.5 hydrant_sign:.8 cabinet_slim:.5 flower_pots:.7'),
  SUBURB: Z(21.8, 'postbox:.5 hydrant_sign:.7 cabinet:.8 planter_tub:.5'),
  DANCHI: Z(12.5, 'bicycles:2 bench:1.4 bin:.7 planter_box:1.2 postbox:.4 cabinet:.6 hydrant_sign:.4'),
  OLDTOWN: Z(
    5.1,
    'flower_pots:3 crates:1.6 bicycles:3 postbox_old:.7 trash_pile:.7 bin_round:.4 hydrant_sign:.6 cones:.3 planter_tub:.5',
  ),
  POOR: Z(11.7, 'trash_pile:3 crates:1.2 cones:1 road_barrier:1 bicycles:1 cabinet:.3'),
  INDUSTRIAL: Z(26.5, 'cones:1 road_barrier:.6 cabinet:1 hydrant_sign:1 trash_pile:.3'),
  PORT: Z(29.6, 'cones:1.2 road_barrier:.8 cabinet:1 hydrant:1'),
  CIVIC: Z(
    10.9,
    'planter_box:2.2 bench_stone:2 street_clock:.4 bin_round:.8 map_board:.6 hydrant:.5 bollard:.6 bicycle_rack:.6',
  ),
  VERTICAL: Z(
    7,
    'bin_round:2 cabinet_slim:1.2 newsstand:.6 planter_tub:.6 postbox:.4 crates:.7 cones:.5 trash_pile:.4 phone_booth:.3 hydrant:.6',
  ),
  WATERFRONT: Z(
    9.4,
    'bench:2.4 planter_box:2 bollard_iron:1 bin_round:1 bicycle_rack:1 map_board:.4 bicycles:.8 street_clock:.2',
  ),
  RESORT: Z(7.8, 'planter_tub:3 bench:2 street_clock:.4 map_board:.7 bin:1 newsstand:.3'),
  HERITAGE: Z(
    10.9,
    'planter_tub:1 bench:1.2 postbox_old:.7 flower_pots:1.6 bollard_iron:1.2 bin_round:.4 map_board:.4',
  ),
  TECH: Z(
    11.7,
    'bicycle_rack:1.4 bench_stone:2 planter_box:1.6 cabinet_slim:.7 bicycles:1.4 bin_round:.6 map_board:.3',
  ),
  PARK: Z(17.2, 'bench:2 bin_round:.6 map_board:.5'),
};
const VEND = {
  COMMERCIAL: 0.42,
  MIXED: 0.3,
  OLDTOWN: 0.34,
  RES_MID: 0.16,
  DANCHI: 0.2,
  RESORT: 0.3,
  VERTICAL: 0.1,
  RES_LOW: 0.1,
  SUBURB: 0.08,
  INDUSTRIAL: 0.12,
  HERITAGE: 0.08,
  TECH: 0.12,
  WATERFRONT: 0.12,
  POOR: 0.2,
  RES_HIGH: 0.1,
};
const FENCE = {
  COMMERCIAL: ['pipe', 0.55, 0xf1f2ee],
  MIXED: ['pipe', 0.5, 0xf1f2ee],
  RES_MID: ['pipe', 0.4, 0xf1f2ee],
  DANCHI: ['pipe', 0.4, 0xe9ecec],
  OLDTOWN: ['pipe', 0.35, 0xb9d0c0],
  CBD: ['bars', 0.45, 0x8d99a6],
  CIVIC: ['bars', 0.4, 0x7a6a5e],
  VERTICAL: ['bars', 0.75, 0xc9d0d4],
  RES_HIGH: ['bars', 0.3, 0x8d99a6],
  WATERFRONT: ['bars', 0.25, 0x5b7088],
  POOR: ['pipe', 0.15, 0xc4b49c],
};
const RICH = {
  CBD: 0.95,
  COMMERCIAL: 0.9,
  CIVIC: 0.85,
  WATERFRONT: 0.75,
  RES_HIGH: 0.8,
  OLDTOWN: 0.5,
  POOR: 0.15,
  INDUSTRIAL: 0.4,
};
const CARS = [
  ['car_kei', 3, 1.48],
  ['car_compact', 3, 1.7],
  ['car_sedan', 2.4, 1.8],
  ['car_wagon', 2, 1.76],
  ['car_suv', 1.6, 1.86],
  ['car_sport', 0.3, 1.82],
  ['car_minivan', 1.5, 1.73],
  ['car_open', 0.2, 1.73],
  ['car_retro', 0.5, 1.62],
  ['van_delivery', 0.8, 1.69],
]; // id, weight, width
const HOUSES = setOf('RES_LOW HILLSIDE SUBURB RES_MID FARM INDUSTRIAL PORT'); // lots with doors and driveways in the middle of their front
// small things on the walking margin of lanes without a sidewalk: chance per lot boundary, items no deeper than 0.5 m
const LANE = {
  OLDTOWN: Z(0.75, 'flower_pots:3 crates:1.6 bicycles:2.4 hydrant_sign:.4 cabinet_slim:.3 cones:.2'),
  HERITAGE: Z(0.4, 'flower_pots:3 bicycles:.6 crates:.3'),
  POOR: Z(0.5, 'crates:2 cones:1 bicycles:1.4 flower_pots:.4'),
  MIXED: Z(0.4, 'bicycles:2.4 flower_pots:1.4 crates:.6 hydrant_sign:.5 cabinet_slim:.5'),
  COMMERCIAL: Z(0.5, 'bicycles:2.4 crates:1.4 flower_pots:1 cabinet_slim:.6'),
  VERTICAL: Z(0.5, 'crates:3 cones:.6 cabinet_slim:1 bicycles:.6'),
  RES_LOW: Z(0.2, 'flower_pots:2 bicycles:1 hydrant_sign:.7'),
  RES_MID: Z(0.25, 'bicycles:2 flower_pots:1 hydrant_sign:.6 cabinet_slim:.4'),
  HILLSIDE: Z(0.18, 'flower_pots:2 hydrant_sign:.7'),
  SUBURB: Z(0.1, 'flower_pots:1 hydrant_sign:1'),
};

const TWIN = { crates: 'crates_b', flower_pots: 'flower_pots_b' }; // second model of the most common things; both also stand either way round
const variant = (id, rng) => {
  const a = rng.chance(0.5),
    b = rng.chance(0.5);
  return [a && TWIN[id] ? TWIN[id] : id, b && (TWIN[id] || id === 'trash_pile') ? Math.PI : 0];
};
/** Weighted pick that avoids the same thing twice in a row. */
const pickNew = (rng, K, prev) => {
  const id = rng.weighted(K.ids, K.w),
    alt = rng.weighted(K.ids, K.w);
  return id === prev ? alt : id;
};

/** Quarter with its own lamp design at a place, or undefined. */
const lookAt = (t, x, z) => LOOK[districtAt(t, x, z)?.id];
const toRoad = (q, side) => [-q.dz * side, q.dx * side]; // unit vector from a kerb of side `side` towards the carriageway
const yawOf = (dx, dz) => Math.atan2(dx, dz);
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);

// ------------------------------------------------------------------------------------------------ facts about the whole tile, shared by its cells
const cache = new WeakMap();
function info(t) {
  let f = cache.get(t.meta);
  if (f) return f;
  const over = [],
    rails = [],
    nodes = new Map((t.meta.nodes || []).map((n) => [n.id, n]));
  const line = (p, hw, id, list) => {
    if (!Array.isArray(p) || p.length < 2) return;
    let x0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      z1 = -1e9;
    for (const q of p) {
      x0 = Math.min(x0, q[0]);
      x1 = Math.max(x1, q[0]);
      z0 = Math.min(z0, q[2]);
      z1 = Math.max(z1, q[2]);
    }
    if (!Number.isFinite(x0 + x1 + z0 + z1)) return;
    list.push({ p, hw, id, x0: x0 - hw, z0: z0 - hw, x1: x1 + hw, z1: z1 + hw });
  };
  for (const e of t.meta.edges || [])
    if (e.st === 'V' || e.st === 'B' || e.lvl > 0)
      line(e.p, e.w / 2 + Math.max(num(e.swL), num(e.swR)) + 0.8, e.id, over);
  for (const r of t.meta.rail || []) {
    const hw = num(r.tracks, 2) * 2.1 + 2;
    if (r.st === 'V' || r.st === 'B') line(r.p, hw, -1, over);
    else if (r.st !== 'T') line(r.p, r.kind === 'tram' ? 3.2 : hw, -1, rails);
  }
  for (const s of t.meta.stations || [])
    if (s.kind === 'elevated' && s.lineKind !== 'tram' && Number.isFinite(s.y)) {
      const l = num(s.len, 200) / 2,
        dx = Math.sin(num(s.yaw)),
        dz = Math.cos(num(s.yaw));
      line(
        [
          [s.x - dx * l, s.y, s.z - dz * l],
          [s.x + dx * l, s.y, s.z + dz * l],
        ],
        num(s.width, 18) / 2 + 2,
        -1,
        over,
      );
    }
  for (const w of [...(t.meta.skywalks || []), ...(t.meta.footbridges || [])])
    line(w.p, num(w.w, 5) / 2 + 0.8, -1, over);
  const roads = [];
  for (const e of t.meta.edges || []) if (e.st !== 'T' && e.cls !== R.STAIR) line(e.p, e.w / 2 + 0.15, e.id, roads);
  const polys = [];
  for (const n of nodes.values())
    if (n.poly?.length > 2) {
      const X = n.poly.map((q) => q[0]),
        Z = n.poly.map((q) => q[1]),
        b = [Math.min(...X), Math.min(...Z), Math.max(...X), Math.max(...Z)];
      if (b.every(Number.isFinite)) polys.push({ id: n.id, p: n.poly, y: n.y, x0: b[0], z0: b[1], x1: b[2], z1: b[3] });
    }
  f = { over, rails, roads, polys, nodes, meta: t.meta, poles: new Map(), wired: new Map() };
  cache.set(t.meta, f);
  return f;
}
function near(l, x, z) {
  // height of a line at the closest point when (x,z) lies within its half width
  if (x < l.x0 || x > l.x1 || z < l.z0 || z > l.z1) return null;
  let bd = l.hw * l.hw,
    y = null;
  for (let i = 1; i < l.p.length; i++) {
    const a = l.p[i - 1],
      b = l.p[i],
      dx = b[0] - a[0],
      dz = b[2] - a[2],
      u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1))),
      d = (x - a[0] - dx * u) ** 2 + (z - a[2] - dz * u) ** 2;
    if (d < bd) {
      bd = d;
      y = a[1] + (b[1] - a[1]) * u;
    }
  }
  return y;
}
/** Free height above (x,y,z): distance to the underside of the lowest deck over it. */
function headroom(f, x, y, z, self) {
  if (footClear(f.meta, x, z, y + 3.2, 0.5)) return 0;
  let h = 1e3;
  for (const l of f.over) {
    if (l.id === self && self !== undefined && self !== -1) continue;
    const q = near(l, x, z);
    if (q !== null && q > y + 2) h = Math.min(h, q - y - 1.9);
  }
  return Math.min(h, beamOver(f.meta, x, z, y + 1) - y);
}
const onRail = (f, x, z) => f.rails.some((l) => near(l, x, z) !== null);

// ------------------------------------------------------------------------------------------------ overhead line network
const zoneKey = (t, x, z) => ZONE_LIST[t.zone(x, z)]?.key || 'NONE';
function wireAt(t, x, z) {
  const k = zoneKey(t, x, z);
  return WIRE_ZONES.has(k) && (k !== 'MIXED' || hash01(Math.floor(x / 260), Math.floor(z / 260), 91) < 0.62);
}
function wiredEdge(t, f, e) {
  let w = f.wired.get(e.id);
  if (w === undefined) {
    w = WIRE_CLS.has(e.cls) && e.st === 'G' && !(e.lvl > 0) && e.p?.length > 1;
    if (w) {
      const a = e.p[0],
        b = e.p[e.p.length - 1],
        q = e.p.length > 2 ? e.p[e.p.length >> 1] : [(a[0] + b[0]) / 2, 0, (a[2] + b[2]) / 2];
      w = wireAt(t, q[0], q[2]);
    }
    f.wired.set(e.id, w);
  }
  return w;
}
/** Poles stand on the same compass side everywhere, so a line continues from street to street. */
const wireSide = (dx, dz) => (dz * 0.8 - dx * 0.6 > 0 ? 1 : -1);
const edgeOff = (w, sw) => (sw >= 1.2 ? w / 2 + 0.36 : w / 2 - 0.02); // without a sidewalk the pole stands on the edge line
/** The pole at a junction or joint: a pure function of the node, so all cells and both edges agree about it. */
function nodePole(t, f, n) {
  let r = f.poles.get(n.id);
  if (r !== undefined) return r;
  r = null;
  const A = (n.arms || []).filter((a) => Number.isFinite(a.dx + a.dz + a.w));
  if (
    A.some(
      (a) => WIRE_CLS.has(a.cls) && (t.edgeById.has(a.e) ? wiredEdge(t, f, t.edgeById.get(a.e)) : wireAt(t, n.x, n.z)),
    )
  ) {
    let best = -9;
    for (const a of A)
      for (const sd of [1, -1]) {
        if (a.st === 'T' || a.st === 'U' || a.st === 'V' || a.st === 'B') continue;
        const sw = num(sd > 0 ? a.swL : a.swR),
          tr = num(a.t),
          s = tr > 0 ? tr + (n.c === NODE_CTRL.SIGNAL ? 8.5 : 0.25) : 0,
          o = edgeOff(a.w, sw) * sd,
          x = n.x + a.dx * s + a.dz * o,
          z = n.z + a.dz * s - a.dx * o;
        if (
          A.some((b) => {
            if (b === a) return false;
            const u = (x - n.x) * b.dx + (z - n.z) * b.dz,
              v = Math.abs((x - n.x) * b.dz - (z - n.z) * b.dx);
            return u > 0.5 && v < b.w / 2 - 0.05;
          })
        )
          continue;
        const l = Math.hypot(x - n.x, z - n.z) || 1,
          sc = ((x - n.x) * 0.8 + (z - n.z) * 0.6) / l - (WIRE_CLS.has(a.cls) ? 0 : 0.5);
        if (sc <= best) continue;
        let y = n.y;
        const e = t.edgeById.get(a.e);
        if (e && s > tr + 1) y = pointOn(a.end ? e.p.slice().reverse() : e.p, s).y;
        best = sc;
        r = { x, z, y: y + (sw >= 1.2 ? WALK : 0), rx: -a.dz * sd, rz: a.dx * sd, node: n.id };
      }
    if (r && (headroom(f, r.x, r.y, r.z) < 10.4 || onRail(f, r.x, r.z))) r = null;
  }
  f.poles.set(n.id, r);
  return r;
}
const wireTmp = [];
/** Sagging cable as a three sided tube of radius r (metres); p0 carries the radius in mm for the wire material. */
function cable(mb, a, b, sag, r, n, hex) {
  const dx = b[0] - a[0],
    dz = b[2] - a[2],
    l = Math.hypot(dx, dz);
  if (l < 0.5) return;
  const sx = dz / l,
    sz = -dx / l;
  mb.color(hex).mat(M.PLAIN, Math.round(r * 1000), 0);
  wireTmp.length = 0;
  for (let i = 0; i <= n; i++) {
    const u = i / n,
      x = a[0] + dx * u,
      y = a[1] + (b[1] - a[1]) * u - sag * 4 * u * (1 - u),
      z = a[2] + dz * u;
    for (const [s, c] of [
      [0, 1],
      [0.866, -0.5],
      [-0.866, -0.5],
    ])
      wireTmp.push(mb.v(x + sx * s * r, y + c * r, z + sz * s * r, sx * s, c, sz * s));
  }
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      const p = wireTmp[i * 3 + k],
        q = wireTmp[i * 3 + ((k + 1) % 3)],
        c = wireTmp[i * 3 + 3 + k],
        d = wireTmp[i * 3 + 3 + ((k + 1) % 3)];
      mb.i3(p, q, c);
      mb.i3(q, d, c);
    }
}
const at = (p, [y, o]) => [p.x + p.rx * o, p.y + y, p.z + p.rz * o];
const CABLE = [
  [0.012, 0.32],
  [0.012, 0.34],
  [0.012, 0.33],
  [0.016, 0.5],
  [0.016, 0.55],
  [0.03, 0.8],
]; // radius, sag at 33 m

// ------------------------------------------------------------------------------------------------ the layer
const baked = new Map();
function bakedProp(id) {
  let m = baked.get(id);
  if (!m) {
    m = new MeshBuilder(256);
    (STREET[id] || SIG[id])?.build(m, 1, new Rng(hashStr(id)));
    baked.set(id, m);
  }
  return m;
}

export default {
  lods: [0, 1],
  build(t, lod, out) {
    const f = info(t),
      lamps = [];
    let count = 0;
    /** Puts a prop: an instance on lod 0, its simple shape in the cell mesh on lod 1. */
    const put = (id, x, y, z, yaw, seed = 0) => {
      if (
        streetClear(t.meta, x, z, 0.1) ||
        inPier(t.meta, x, z, 0.35) ||
        (id === 'bus_stop' &&
          [-1.4, 1.4].some((k) => inPier(t.meta, x + Math.cos(yaw) * k, z - Math.sin(yaw) * k, 0.8)))
      )
        return;
      /* the layer streetscape furnishes shopping streets and squares itself */ const A = LIGHT[id];
      if (!A && footClear(t.meta, x, z, y + (TALL[id] || 1.7), id === 'bus_stop' ? 2.4 : LONG.test(id) ? 1.7 : 0.5))
        return;
      if (
        A &&
        [0, 0.5, 1].some(
          (k) => skyFloor(t.meta, x + Math.sin(yaw) * A[1] * k, z + Math.cos(yaw) * A[1] * k, 0.4) < y + A[0] + 0.5,
        )
      )
        return;
      count++;
      if (lod === 0) out.inst(id, x, y, z, yaw, 1, seed);
      else {
        (out.stands ||= []).push([x, z, y]);
        /* for the signs, which step aside as on lod 0 */ const o = bakedProp(id);
        if (o.ni) {
          const mb = out.mesh();
          mb.push().translate(x, y, z).rotateY(yaw).append(o).pop();
        }
      }
      const L = LIGHT[id];
      if (L)
        lamps.push(
          +(x + Math.sin(yaw) * L[1]).toFixed(2),
          +(y + L[0]).toFixed(2),
          +(z + Math.cos(yaw) * L[1]).toFixed(2),
        );
    };
    /** Flat lamp on two rods below a deck, where no lamp post finds room: roads on the lower level of a bridge or under an elevated road. y: underside of the girders. */
    const under = (x, y, z, yaw) => {
      if (streetClear(t.meta, x, z, 0.1)) return;
      const mb = out.mesh();
      mb.push()
        .translate(x, y, z)
        .rotateY(yaw)
        .use(0xdfe5ea, M.PLAIN)
        .box(-0.75, -0.16, -0.16, 0.75, 0, 0.16, 'xXYzZ')
        .use(0xffe7bf, M.EMISSIVE, 160)
        .box(-0.7, -0.17, -0.13, 0.7, -0.17, 0.13, 'y');
      if (lod === 0) {
        mb.use(0x8794a3, M.PLAIN);
        for (const u of [-0.5, 0.5]) mb.box(u - 0.025, 0, -0.025, u + 0.025, 1.6, 0.025, 'xXzZ');
      }
      mb.pop();
      lamps.push(+x.toFixed(2), +(y - 0.2).toFixed(2), +z.toFixed(2));
    };
    const lots = t.buildings.map((b) => ({
        b,
        fx: b.x + (Math.sin(b.yaw) * b.d) / 2,
        fz: b.z + (Math.cos(b.yaw) * b.d) / 2,
      })),
      jobs = [];
    for (const e of t.edges) {
      if (!e.p || e.p.length < 2 || e.st === 'T' || e.st === 'U' || e.lvl < 0 || !ROAD_LIST[e.cls]) continue;
      const rb = edgeRibbon(e);
      if (!rb || !Number.isFinite(rb.L)) continue;
      jobs.push(new Edge(t, f, e, rb, lots));
    }
    for (const n of t.nodes) if (n.c === NODE_CTRL.SIGNAL) signals(t, f, n, lod, out);
    for (const n of t.nodes) {
      const p = nodePole(t, f, n);
      if (p) {
        const id = poleId(t, p, n.id);
        put(id, p.x, p.y, p.z, yawOf(p.rx, p.rz), n.id);
      }
    }
    for (const j of jobs) {
      overhead(j, put, lod, out);
      streetLamps(j, put, under);
      busStops(j, put, out, lod);
    }
    if (lod === 0) {
      for (const j of jobs) stationKit(j, put, () => count < MAX_INST - 40);
      for (const j of jobs) {
        corners(j, put, () => count < MAX_INST);
        vendingRow(j, put, out, () => count < MAX_INST);
        kerbStrip(j, put, () => count < MAX_INST);
        laneStrip(j, put, () => count < MAX_INST);
      }
    }
    for (const j of jobs) {
      parkedCars(j, out, () => count++ < MAX_INST, put, lod);
      if (lod === 0) {
        fences(j, out);
      }
    }
    if (lamps.length) out.extra('lamps', { d: lamps }); // x, y, z of every light source, for halos and light pools
  },
};
function poleId(t, p, seed) {
  const k = zoneKey(t, p.x, p.z),
    h = hash01(seed, 5, 33),
    old = k === 'POOR' || k === 'FARM' || (k === 'OLDTOWN' && h < 0.25);
  if (old) return (h * 7) % 1 < 0.6 ? 'utility_pole_wood_lamp' : 'utility_pole_wood';
  return h < 0.3 ? 'utility_pole_tr3' : h < 0.5 ? 'utility_pole_tr' : h < 0.85 ? 'utility_pole_lamp' : 'utility_pole';
}

/** One road edge with its two kerbs, the lots on them and the stretches already taken. */
class Edge {
  constructor(t, f, e, rb, lots) {
    this.t = t;
    this.f = f;
    this.e = e;
    this.p = rb.p;
    this.L = rb.L;
    this.h = e.w / 2;
    this.cls = e.cls;
    this.rng = new Rng(hashN(e.id, 4711));
    const m = pointOn(rb.p, rb.L / 2);
    this.mid = m;
    this.zone = zoneKey(t, m.x, m.z);
    this.look = lookAt(t, m.x, m.z);
    this.wired = wiredEdge(t, f, e);
    this.grade = Math.abs(rb.p[rb.p.length - 1][1] - rb.p[0][1]) / Math.max(1, rb.L);
    this.occ = { 1: [], '-1': [] };
    this.front = { 1: [], '-1': [] };
    const reach = rb.L / 2 + 30;
    for (const l of lots) {
      if (Math.abs(l.fx - m.x) > reach || Math.abs(l.fz - m.z) > reach) continue;
      const q = project(rb.p, l.fx, l.fz);
      if (!q) continue;
      const side = q.d > 0 ? 1 : -1,
        r = toRoad(q, side),
        sw = this.sw(side);
      if (
        Math.abs(q.d) - this.h - sw > 3.5 ||
        Math.abs(q.d) < this.h - 0.5 ||
        Math.sin(l.b.yaw) * r[0] + Math.cos(l.b.yaw) * r[1] < 0.8
      )
        continue;
      this.front[side].push({ s0: q.s - l.b.w / 2, s1: q.s + l.b.w / 2, b: l.b });
    }
    for (const s of [1, -1]) this.front[s].sort((a, b) => a.s0 - b.s0);
    const all = [...this.front[1], ...this.front[-1]];
    this.int = all.length ? all.reduce((s, q) => s + num(q.b.int, 0.5), 0) / all.length : (RICH[this.zone] ?? 0.5);
    this.station = (t.meta.stations || []).reduce(
      (d, s) => Math.min(d, Math.hypot(s.x - m.x, s.z - m.z)),
      all.some((q) => q.b.flags & BFLAG.STATION) ? 60 : 1e9,
    );
    // keep-out at both ends: crossings (about 5 m behind the trim) and stop lines
    const end = (id, tr) => {
      const n = f.nodes.get(id);
      if (!(tr > 0)) return 0.6;
      return n?.c === NODE_CTRL.SIGNAL
        ? 8
        : e.cls <= R.COLLECTOR || (n?.arms || []).some((a) => a.cls <= R.COLLECTOR)
          ? 7
          : 4.5;
    };
    this.c0 = end(e.a, e.ta);
    this.c1 = end(e.b, e.tb);
    this.sigA = f.nodes.get(e.a)?.c === NODE_CTRL.SIGNAL;
    this.sigB = f.nodes.get(e.b)?.c === NODE_CTRL.SIGNAL;
    this.scan(t, f, e, rb);
  }
  /** Stretches where another carriageway or a railway cuts through the kerb strip (bad), and where a metro entrance fills the back of the footway (deep). */
  scan(t, f, e, rb) {
    this.bad = { 1: [], '-1': [] };
    this.deep = { 1: [], '-1': [] };
    if (this.deckOnly() || e.cls <= R.RAMP) return;
    let x0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      z1 = -1e9;
    const m = this.h + 6;
    for (const q of rb.p) {
      x0 = Math.min(x0, q[0] - m);
      x1 = Math.max(x1, q[0] + m);
      z0 = Math.min(z0, q[2] - m);
      z1 = Math.max(z1, q[2] + m);
    }
    const cut = (l) => l.x1 > x0 && l.x0 < x1 && l.z1 > z0 && l.z0 < z1,
      road = f.roads.filter((l) => l.id !== e.id && cut(l)),
      rail = f.rails.filter(cut),
      poly = f.polys.filter(cut);
    if (road.length || rail.length || poly.length)
      for (const side of [1, -1])
        for (let s = 0; s <= this.L; s += 1.5) {
          const q = this.at(s, side, this.h + (this.sw(side) >= 1.2 ? 0.6 : -0.2));
          if (
            rail.some((l) => near(l, q.x, q.z) !== null) ||
            poly.some((l) => Math.abs(l.y - q.y) < 3 && inPoly(l.p, q.x, q.z)) ||
            road.some((l) => {
              const y = near(l, q.x, q.z);
              return y !== null && Math.abs(y - q.y) < 3;
            })
          )
            this.bad[side].push([s - 0.8, s + 0.8]);
        }
    if (entrances && this.station < 400)
      for (const g of entrances(t))
        for (const i of g.items)
          if (i.e === e.id) {
            const q = project(rb.p, i.x, i.z);
            if (q) this.deep[q.d > 0 ? 1 : -1].push([q.s - i.l / 2 - 1.4, q.s + i.l / 2 + 1.4]);
          }
  }
  sw(side) {
    return num(side > 0 ? this.e.swL : this.e.swR);
  }
  /** Place at arc s, `off` metres from the centre line on a side, dy above the road. */
  at(s, side, off, dy = 0) {
    const q = pointOn(this.p, s, side * off),
      r = toRoad(q, side);
    return { x: q.x, y: q.y + dy, z: q.z, rx: r[0], rz: r[1], yaw: yawOf(r[0], r[1]), dx: q.dx, dz: q.dz };
  }
  /** Is [a, b] of a kerb strip empty? deep: the thing also needs the back of the footway. */
  free(side, a, b, deep = false, pad = 0.35) {
    const hit = (o) => a - pad < o[1] && b + pad > o[0];
    return (
      a >= 0.2 &&
      b <= this.L - 0.2 &&
      !this.occ[side].some(hit) &&
      !this.bad[side].some(hit) &&
      !(deep && this.deep[side].some(hit))
    );
  }
  /** Would [a, b] stand in front of the middle of a house or yard, where the door and the driveway are? */
  drive(side, a, b) {
    return (
      HOUSES.has(this.zone) &&
      this.front[side].some((q) => {
        const m = Math.min(2.7, (q.s1 - q.s0) * 0.3);
        return b > q.s0 + m && a < q.s1 - m;
      })
    );
  }
  take(side, a, b) {
    this.occ[side].push([a, b]);
  }
  /** Nearest lot boundary to s within d metres, else s. */
  snap(side, s, d) {
    let r = s,
      m = d;
    for (const q of this.front[side])
      for (const v of [q.s0, q.s1])
        if (Math.abs(v - s) < m) {
          m = Math.abs(v - s);
          r = v;
        }
    return r;
  }
  deckOnly() {
    return this.e.st === 'B' || this.e.st === 'V';
  }
}
function project(p, x, z) {
  let acc = 0,
    bd = 1e18,
    r = null;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1],
      b = p[i],
      dx = b[0] - a[0],
      dz = b[2] - a[2],
      l = Math.hypot(dx, dz);
    if (l < 1e-6) continue;
    const u = Math.max(0, Math.min(l, ((x - a[0]) * dx + (z - a[2]) * dz) / l)),
      px = x - a[0] - (dx / l) * u,
      pz = z - a[2] - (dz / l) * u,
      d = px * px + pz * pz;
    if (d < bd) {
      bd = d;
      r = { s: acc + u, d: (px * dz - pz * dx) / l, dx: dx / l, dz: dz / l };
    }
    acc += l;
  }
  return r;
}

// ---------------- utility poles and cables
function overhead(j, put, lod, out) {
  j.lit = [];
  if (!j.wired) return;
  const { t, f, e, L } = j,
    m = j.mid,
    side = wireSide(m.dx, m.dz),
    sw = j.sw(side),
    off = edgeOff(e.w, sw),
    dy = sw >= 1.2 ? WALK : 0,
    A = f.nodes.get(e.a),
    B = f.nodes.get(e.b),
    pa = A && nodePole(t, f, A),
    pb = B && nodePole(t, f, B),
    n = Math.max(1, Math.round(L / 33)),
    chain = [];
  if (pa) chain.push(pa);
  for (let k = 0; k <= n; k++) {
    let s = (L * k) / n;
    if (k === 0) {
      if (pa || L < 20) continue;
      s = A ? 2 : 4;
    }
    if (k === n) {
      if (pb || L < 20) continue;
      s = L - (B ? 2 : 4);
    } // nodes of a neighbour tile are unknown: the line ends on its own pole
    if (k > 0 && k < n) s = j.snap(side, s, 5);
    const q = j.at(s, side, off, dy);
    if (
      headroom(f, q.x, q.y, q.z, e.id) < 10.4 ||
      skyFloor(t.meta, q.x, q.z, 0.4) < q.y + 10.4 ||
      j.bad[side].some((o) => s > o[0] && s < o[1])
    ) {
      chain.push(null);
      continue;
    }
    j.take(side, s - 0.35, s + 0.35);
    chain.push(q);
    const pid = poleId(t, q, hashN(e.id, k));
    if (LIGHT[pid]) j.lit.push(s);
    put(pid, q.x, q.y, q.z, q.yaw, k);
  }
  if (pb) chain.push(pb);
  if (lod) return;
  const mb = out.mesh('wire'),
    z = j.zone,
    loose = z === 'POOR' ? 1.6 : z === 'OLDTOWN' ? 1.25 : 1,
    set =
      e.cls === R.ALLEY
        ? [3, 4, 5]
        : z === 'SUBURB' || z === 'FARM'
          ? [0, 1, 4, 5]
          : z === 'RES_LOW' || z === 'HILLSIDE'
            ? [0, 1, 3, 4, 5]
            : [0, 1, 2, 3, 4, 5];
  for (let i = 1; i < chain.length; i++) {
    const a = chain[i - 1],
      b = chain[i];
    if (!a || !b) continue;
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    if (
      d < 3 ||
      d > 55 ||
      headroom(f, (a.x + b.x) / 2, Math.min(a.y, b.y), (a.z + b.z) / 2, e.id) < 10.4 ||
      [0, 0.17, 0.33, 0.5, 0.67, 0.83, 1].some(
        (u) =>
          skyFloor(t.meta, a.x + (b.x - a.x) * u, a.z + (b.z - a.z) * u, 0.9, Math.min(a.y, b.y)) <
          Math.max(a.y, b.y) + 10.2,
      )
    )
      continue;
    for (const k of set) {
      const [r, sg] = CABLE[k];
      cable(
        mb,
        at(a, CABLES[k]),
        at(b, CABLES[k]),
        sg * loose * (d / 33) ** 2 * (0.85 + 0.3 * hash01(e.id, i, k)),
        r,
        k === 5 ? 7 : 6,
        k === 5 ? 0x46506a : 0x566079,
      );
    }
  }
  // service lines: they end inside the house, so they reach the wall wherever it stands
  const own = chain.filter(Boolean),
    used = new Map();
  for (const sd of [side, -side])
    for (const { b } of j.front[sd]) {
      if (!(b.h > 2.4) || b.h > 24 || t.reg?.byId?.get(b.arch)?.family === 'openlots') continue;
      const c = Math.cos(b.yaw),
        s = Math.sin(b.yaw),
        lx = (hash01(b.seed, 3) - 0.5) * b.w * 0.3,
        lz = b.d / 2 - Math.min(b.d * 0.48, 6.5),
        T = [b.x + lx * c + lz * s, b.y + Math.min(5.3, Math.max(2.3, b.h * 0.82 - 0.4)), b.z - lx * s + lz * c];
      let q = null,
        m2 = 30;
      for (const p of own) {
        const d = Math.hypot(p.x - T[0], p.z - T[2]) + (used.get(p) || 0) * 3;
        if (d < m2) {
          m2 = d;
          q = p;
        }
      }
      if (!q || q.y + DROP[0] < T[1]) continue;
      used.set(q, (used.get(q) || 0) + 1);
      if (used.get(q) > 5) continue;
      cable(mb, at(q, DROP), T, 0.45 * (m2 / 20), 0.011, 4, 0x566079);
    }
}

// ---------------- lamps
function lampPlan(j) {
  // [id, spacing, 'both' | 'alt' | 'left' | 'far']
  const { cls, zone: z, look } = j,
    neat = z === 'CBD' || z === 'WATERFRONT' || z === 'TECH' || z === 'CIVIC' || z === 'RES_HIGH',
    shop = z === 'COMMERCIAL' || z === 'RESORT' || z === 'VERTICAL';
  if (cls === R.EXPRESSWAY || cls === R.RAMP) return ['lamp_expressway', cls ? 34 : 42, 'left'];
  if (cls === R.MOUNTAIN) return ['lamp_street', 80, 'left'];
  if (cls <= R.AVENUE && look !== 'iron')
    return [
      (shop || z === 'CIVIC') && hash01(hashStr(String(j.e.nm || '')), 3) < 0.65 ? 'lamp_avenue_banner' : 'lamp_avenue',
      31,
      'both',
    ];
  if (cls === R.INDUSTRIAL) return ['lamp_street', 36, 'alt'];
  if (look === 'iron') return ['lamp_iron', cls <= R.COLLECTOR ? 19 : 22, cls <= R.COLLECTOR ? 'both' : 'alt'];
  if ((look === 'andon' || z === 'HERITAGE') && cls >= R.STREET) return ['lamp_andon', 13, 'alt'];
  if (cls === R.COLLECTOR)
    return j.wired
      ? ['lamp_street', 30, 'far']
      : shop
        ? ['lamp_globe', 18, 'both']
        : neat
          ? ['lamp_slim', 19, 'both']
          : ['lamp_street', 27, 'alt'];
  if (cls === R.PEDESTRIAN) return [neat ? 'lamp_slim' : 'lamp_globe', 16, 'alt'];
  if (cls === R.STAIR) return ['lamp_alley', 13, 'left'];
  if (j.wired) return null;
  if (cls === R.STREET)
    return shop ? ['lamp_globe', 19, 'alt'] : neat ? ['lamp_slim', 21, 'alt'] : ['lamp_street', 28, 'alt'];
  return shop || z === 'OLDTOWN' || z === 'POOR' ? ['lamp_alley', 22, 'alt'] : ['lamp_street', 32, 'alt'];
}
const inLot = (t, x, z) =>
  t.buildings.some((b) => {
    const c = Math.cos(b.yaw),
      s = Math.sin(b.yaw),
      u = x - b.x,
      v = z - b.z;
    return Math.abs(u * c - v * s) < b.w / 2 + 0.3 && Math.abs(u * s + v * c) < b.d / 2 + 0.3;
  });
/** Lanes with utility poles: not every pole carries a lamp, so posts fill the stretches of more than 36 m that would lie in the dark. */
function laneLamps(j, put) {
  const { t, f, e, L } = j;
  if (L < 16) return;
  const end = (id) => {
      const n = f.nodes.get(id),
        p = n && nodePole(t, f, n);
      return p && LIGHT[poleId(t, p, n.id)] ? 0 : 12;
    },
    lit = [-end(e.a), ...j.lit, L + end(e.b)].sort((a, b) => a - b),
    ws = wireSide(j.mid.dx, j.mid.dz),
    poor = j.zone === 'POOR' ? 54 : 36;
  for (let i = 1; i < lit.length; i++) {
    const a = lit[i - 1],
      g = lit[i] - a,
      m = g > poor ? Math.max(1, Math.round(g / 30) - 1) : 0;
    for (let k = 1; k <= m; k++) {
      const c = Math.max(1.2, Math.min(L - 1.2, a + (g * k) / (m + 1)));
      let done = false;
      for (const d of [0, 2.5, -2.5, 5, -5, 7.5, -7.5]) {
        for (const side of [-ws, ws]) {
          const s = c + d,
            sw = j.sw(side);
          if (s < 1 || s > L - 1 || !j.free(side, s - 0.2, s + 0.2)) continue;
          const q = j.at(s, side, sw >= 1.2 ? j.h + 0.32 : j.h - 0.02, sw >= 1.2 ? WALK : 0);
          if (headroom(f, q.x, q.y, q.z, e.id) < 5.6 || skyFloor(t.meta, q.x, q.z, 0.4) < q.y + 5.4) continue;
          j.take(side, s - 0.3, s + 0.3);
          put('lamp_alley', q.x, q.y, q.z, q.yaw, k);
          done = true;
          break;
        }
        if (done) break;
      }
    }
  }
}
function streetLamps(j, put, under) {
  if (ownStreet(j.e)) return;
  const P = lampPlan(j);
  if (!P) {
    laneLamps(j, put);
    return;
  }
  let [id, step, mode] = P;
  const { e, L, f } = j,
    poor = j.zone === 'POOR';
  if (poor) step *= 1.5;
  const n = Math.max(L > 9 ? 1 : 0, Math.round(L / step)),
    ws = wireSide(j.mid.dx, j.mid.dz),
    high = e.cls <= R.RAMP;
  for (let k = 0; k < n; k++)
    for (const side of mode === 'both' ? [1, -1] : mode === 'left' ? [1] : mode === 'far' ? [-ws] : [k % 2 ? 1 : -1]) {
      if (poor && hash01(e.id, k, side + 3) < 0.3) continue;
      const sw = j.sw(side);
      let s = ((k + (mode === 'both' && side < 0 && n > 1 ? 0.62 : 0.5)) * L) / n;
      s = Math.max(Math.min(j.c0, L / 2), Math.min(Math.max(L - j.c1, L / 2), s));
      if (sw >= 1.2) s = j.snap(side, s, 2.5);
      if (high && (e.op || []).some((o) => o[0] === side && s > o[1] - e.ta - 2 && s < o[2] - e.ta + 2)) continue;
      const off = high
          ? j.h - 0.125
          : e.cls === R.PEDESTRIAN
            ? j.h - 0.6
            : e.cls === R.STAIR
              ? j.h - 0.14
              : sw >= 2.4
                ? j.h + 0.5
                : sw >= 1.2
                  ? j.h + 0.32
                  : e.cls === R.MOUNTAIN && !(side > 0 ? e.gl : e.gr)
                    ? j.h + 0.45
                    : j.h - 0.02 /* a garden, park or yard begins right behind the edge */,
        q = j.at(s, side, off, sw >= 1.2 ? WALK : 0);
      if (!high && (!j.free(side, s - 0.2, s + 0.2) || (e.cls === R.MOUNTAIN && inLot(j.t, q.x, q.z)))) continue;
      let I = id;
      const hr = headroom(f, q.x, q.y, q.z, e.id);
      if (hr < 11.2) {
        if (high) continue;
        I =
          hr > 7.6
            ? LIGHT[id][0] < 7
              ? id
              : 'lamp_street'
            : hr > 5.6
              ? j.look === 'iron'
                ? 'lamp_iron'
                : j.zone === 'POOR' || j.zone === 'OLDTOWN'
                  ? 'lamp_alley'
                  : 'lamp_slim'
              : null;
        if (!I) {
          if (hr > 4.2 && e.cls <= R.COLLECTOR && e.w > 8) {
            const o = Math.max(1.6, j.h - 1.5),
              m = j.at(s, side, o, 0),
              hm = headroom(f, m.x, m.y, m.z, e.id);
            if (hm > 4.2 && hm < 7.6) under(m.x, m.y + hm, m.z, m.yaw);
          }
          continue;
        }
      }
      j.take(side, s - 0.3, s + 0.3);
      put(I, q.x, q.y, q.z, q.yaw, k);
    }
}

// ---------------- bus stops, stations, shop fronts
function busStops(j, put, out, lod) {
  const { e, L } = j;
  if (e.cls < R.TRUNK || e.cls > R.COLLECTOR || j.deckOnly() || L < 34 || j.grade > 0.05) return;
  for (const side of [1, -1]) {
    if (!(side > 0 ? e.lf : e.lb)) continue;
    const sw = j.sw(side);
    if (sw < 2.4 || hash01(e.id, side, 17) > (j.station < 200 ? 0.8 : L / 420)) continue;
    const big = sw >= 3.3 && j.zone !== 'POOR',
      len = big ? 5.4 : 0.8;
    let s = side > 0 ? j.c0 + 6 + len / 2 : L - j.c1 - 6 - len / 2,
      ok = false;
    for (let k = 0; k < 6 && !ok; k++) {
      ok = s > j.c0 && s < L - j.c1 && j.free(side, s - len / 2, s + len / 2, big);
      if (!ok) s += side * 3;
    }
    if (!ok) continue;
    const q = j.at(s, side, j.h + (big ? 1.32 : 0.55), WALK),
      hr = headroom(j.f, q.x, q.y, q.z, e.id);
    if (hr < 3.4) continue;
    j.take(side, s - len / 2, s + len / 2 + 0.4);
    put(big ? 'bus_stop' : 'bus_pole', q.x, q.y, q.z, q.yaw, 0);
    if (lod === 0 && big) out.block({ x: q.x, z: q.z, yaw: q.yaw, w: 4, d: 1.3, y0: q.y - 0.2, y1: q.y + 2.5 });
    out.extra('busstops', {
      x: +q.x.toFixed(2),
      y: +q.y.toFixed(2),
      z: +q.z.toFixed(2),
      yaw: +q.yaw.toFixed(3),
      edge: e.id,
      side,
      s: +(s + e.ta).toFixed(1),
    });
  }
}
function bikesAt(j, put, side, s0, s1, rng) {
  // bicycles across the strip when the footway is wide, else along the kerb; in a pedestrian lane along its edge, inside the lane
  const ped = j.cls === R.PEDESTRIAN,
    sw = j.sw(side),
    wide = sw >= 3.4,
    st = wide ? 0.62 : 1.85;
  for (let s = s0 + st / 2; s <= s1 - st / 2 + 1e-6; s += st) {
    if (rng.chance(0.14)) continue;
    const q = j.at(s, side, j.h + (ped ? -0.4 : wide ? 1.2 : 0.55), ped ? 0 : WALK);
    put(
      'bicycle_parked',
      q.x,
      q.y,
      q.z,
      (wide ? q.yaw : q.yaw + Math.PI / 2) + rng.f(-0.12, 0.12) + (rng.chance(0.25) ? Math.PI : 0),
      rng.i(0, 6),
    );
  }
}
function stationKit(j, put, room) {
  if (j.station > 170 || j.deckOnly() || j.cls < R.TRUNK || j.cls > R.STREET) return;
  const rng = j.rng.fork('st');
  for (const side of [1, -1]) {
    const sw = j.sw(side);
    if (sw < 1.7) continue;
    let s = j.c0 + 1;
    const stop = j.L - j.c1 - 1;
    if (j.cls <= R.COLLECTOR && sw >= 2.4 && rng.chance(0.4) && j.free(side, s, s + 0.8)) {
      const q = j.at(s + 0.4, side, j.h + 0.55, WALK);
      put('taxi_stand', q.x, q.y, q.z, q.yaw);
      j.take(side, s, s + 0.8);
      s += 2;
    }
    let runs = j.station < 90 ? 5 : 3;
    while (s < stop - 3.4 && runs > 0 && room()) {
      const len = sw >= 3.4 ? 3.3 : 5.6;
      if (!j.free(side, s, s + len, sw >= 3.4)) {
        s += 1.5;
        continue;
      }
      if (sw >= 3.4) {
        const q = j.at(s + len / 2, side, j.h + 1.25, WALK);
        if (j.grade < 0.045) put(rng.chance(0.5) ? 'bicycle_row' : 'bicycle_row_b', q.x, q.y, q.z, q.yaw);
        else bikesAt(j, put, side, s, s + len, rng);
      } else bikesAt(j, put, side, s, s + len, rng);
      j.take(side, s, s + len);
      s += len + (rng.chance(0.3) ? 3 : 0.25);
      runs--;
    }
  }
}
function corners(j, put, room) {
  // bollards beside the crossings
  const z = j.zone,
    id =
      j.look === 'iron' || z === 'HERITAGE'
        ? 'bollard_iron'
        : z === 'CBD' || z === 'COMMERCIAL' || z === 'CIVIC' || z === 'VERTICAL' || z === 'WATERFRONT' || z === 'RESORT'
          ? 'bollard'
          : null;
  if (!id || j.deckOnly() || j.cls > R.STREET || j.cls < R.TRUNK) return;
  for (const side of [1, -1])
    for (const a of [1, 0]) {
      if (j.sw(side) < 1.7 || !(a ? j.e.ta : j.e.tb) || hash01(j.e.id, side, a, 8) < 0.35) continue;
      for (let k = 0; k < 4 && room(); k++) {
        const s = a ? j.c0 + 0.6 + k * 1.4 : j.L - j.c1 - 0.6 - k * 1.4;
        if (s < j.c0 || s > j.L - j.c1 || !j.free(side, s - 0.15, s + 0.15)) continue;
        const q = j.at(s, side, j.h + 0.3, WALK);
        put(id, q.x, q.y, q.z, q.yaw);
        j.take(side, s - 0.15, s + 0.15);
      }
    }
}
const MACH = [
  ['vending_machine', 1.1],
  ['vending_blue', 2],
  ['vending_pair', 3],
  ['vending_trio', 4.1],
  ['vending_old', 2.2],
];
function vendingRow(j, put, out, room) {
  // at the back of the footway, on lot boundaries where no door or drive can be
  const pr = VEND[j.zone];
  if (!pr || j.deckOnly() || j.cls < R.TRUNK || j.cls > R.STREET || j.grade > 0.07) return;
  const rng = j.rng.fork('vend');
  for (const side of [1, -1]) {
    const sw = j.sw(side);
    if (sw < 1.7) continue;
    let last = -30;
    const S = j.front[side].map((q) => q.s0);
    if (!S.length) continue;
    for (const v of S) {
      const hit = rng.chance(pr),
        k = rng.weighted(
          [0, 1, 2, 3, 4],
          j.zone === 'OLDTOWN' || j.zone === 'POOR'
            ? [2, 1, 1, 0, 3]
            : j.zone === 'COMMERCIAL'
              ? [1, 1, 2, 1.4, 0.2]
              : [2, 1.5, 1.4, 0.4, 0.5],
        );
      if (!hit || !room()) continue;
      const [id, len] = MACH[k];
      if (
        v - last < 22 ||
        v - len / 2 < j.c0 ||
        v + len / 2 > j.L - j.c1 ||
        (sw < 2.4 && !j.free(side, v - len / 2, v + len / 2)) ||
        [...j.deep[side], ...j.bad[side]].some((o) => v + len / 2 > o[0] && v - len / 2 < o[1])
      )
        continue;
      const q = j.at(v, side, j.h + sw - 0.06, WALK);
      if (headroom(j.f, q.x, q.y, q.z, j.e.id) < 2.5) continue;
      last = v;
      if (sw < 2.4) j.take(side, v - len / 2, v + len / 2);
      put(id, q.x, q.y, q.z, q.yaw, k);
      out.block({
        x: q.x + q.rx * 0.38,
        z: q.z + q.rz * 0.38,
        yaw: q.yaw,
        w: len,
        d: 0.8,
        y0: q.y - 0.2,
        y1: q.y + 1.9,
      });
    }
  }
}
function kerbStrip(j, put, room) {
  if (ownStreet(j.e)) return;
  const K = KIT[j.zone];
  if (!K || j.deckOnly() || j.cls < R.TRUNK || (j.cls > R.STREET && j.cls !== R.INDUSTRIAL && j.cls !== R.PEDESTRIAN))
    return;
  const rng = j.rng.fork('kerb'),
    ped = j.cls === R.PEDESTRIAN,
    gap = K.gap * (j.cls === R.STREET ? 1.5 : 1) * (1.25 - 0.4 * j.int),
    once = new Set();
  for (const side of [1, -1]) {
    const sw = ped ? 3.5 : j.sw(side);
    if (sw < 1.7) continue;
    const g = sw >= 2.4 ? 0.3 : 0.2;
    let s = j.c0 + rng.f(0.5, gap),
      prev = null;
    const end = j.L - j.c1;
    while (s < end - 1 && room()) {
      const id = pickNew(rng, K, prev),
        [len0, dep, away] = ITEM[id],
        one = /post|phone|clock|news|map/.test(id);
      const n = id === 'bicycles' ? rng.i(1, 4) : 1,
        wide = !ped && sw >= 3.4,
        len = id === 'bicycles' ? (wide ? n * 0.62 + 0.1 : n * 1.85) : len0,
        need = id === 'bicycles' && wide ? 1.8 : dep,
        adv = gap * rng.f(0.45, 1.55);
      if (
        sw - g - need < 1.0 ||
        s + len > end ||
        (one && once.has(id)) ||
        !j.free(side, s, s + len, need > 0.9) ||
        j.drive(side, s, s + len) ||
        (j.grade > 0.05 && len > 1.4) ||
        (len0 > 2.5 && sw < 2.4)
      ) {
        s += 1.2 + rng.f(0, 1);
        continue;
      }
      once.add(id);
      prev = id;
      j.take(side, s, s + len);
      if (id === 'bicycles') bikesAt(j, put, side, s, s + len, rng);
      else {
        const q = ped
          ? j.at(s + len / 2, side, j.h - 0.25 - dep / 2, 0)
          : j.at(s + len / 2, side, j.h + g + dep / 2, WALK);
        const [v, turn] = variant(id, rng);
        put(v, q.x, q.y, q.z, q.yaw + (away ? Math.PI : 0) + turn, 0);
      }
      s += len + adv;
    }
  }
}
/** Pots, crates and bicycles leaning at the lot boundaries of narrow lanes, on the walking margin. */
function laneStrip(j, put, room) {
  const K = LANE[j.zone];
  if (!K || j.cls !== R.LANE || j.deckOnly() || j.e.w < 4.8 || j.grade > 0.09) return;
  const rng = j.rng.fork('lane');
  for (const side of [1, -1]) {
    if (j.sw(side) >= 1.2) continue;
    let last = -9,
      prev = null;
    for (const f of j.front[side])
      for (const v of [f.s0, f.s1]) {
        const hit = rng.chance(K.gap),
          id = pickNew(rng, K, prev),
          n = rng.i(1, 2),
          [len0, dep] = ITEM[id],
          len = id === 'bicycles' ? n * 1.85 : len0,
          a = v - len / 2;
        if (!hit || v - last < 4 || !room() || a < j.c0 || v + len / 2 > j.L - j.c1 || !j.free(side, a, v + len / 2))
          continue;
        last = v;
        prev = id;
        j.take(side, a, v + len / 2);
        if (id === 'bicycles')
          for (let k = 0; k < n; k++) {
            const q = j.at(a + (k + 0.5) * 1.85, side, j.h - 0.26);
            put(
              'bicycle_parked',
              q.x,
              q.y,
              q.z,
              q.yaw + Math.PI / 2 + rng.f(-0.05, 0.05) + (rng.chance(0.3) ? Math.PI : 0),
              rng.i(0, 6),
            );
          }
        else {
          const q = j.at(v, side, j.h - 0.05 - dep / 2),
            [w, turn] = variant(id, rng);
          put(w, q.x, q.y, q.z, q.yaw + turn, 0);
        }
      }
  }
}

// ---------------- parked cars: in the parking strips of an edge (pl / pr, see core/lanes.js), small ones on the wide shoulders of boulevards and industrial roads
function parkedCars(j, out, room, put, lod) {
  const { e, L } = j,
    c = ROAD_LIST[e.cls],
    shoulder = (e.cls === R.BOULEVARD || e.cls === R.INDUSTRIAL) && c.sh >= 1.4;
  if (j.deckOnly() || j.grade > 0.07) return;
  const rng = j.rng.fork('cars');
  for (const side of [1, -1]) {
    const bay = num(side > 0 ? e.pl : e.pr),
      wide = bay >= 1.8;
    if (!wide && !shoulder) continue;
    const fit = CARS.filter((q) => q[2] <= (wide ? bay : 1.7)),
      rank = j.station < 200 && e.cls !== R.INDUSTRIAL,
      b = L - j.c1 - 6;
    let k = 0;
    for (let s = j.c0 + 8.9; s + 2.9 <= b; s += 6, k++) {
      const stop =
          j.occ[side].some((o) => o[1] - o[0] > 5 && s + 9 > o[0] && s - 9 < o[1]) ||
          j.bad[side].some((o) => s + 4 > o[0] && s - 4 < o[1]) ||
          j.drive(side, s - 2.4, s + 2.4),
        taxi = rank && wide && k < 4,
        hit = rng.chance(taxi ? 0.85 : wide ? 0.7 : 0.42),
        car = rng.weighted(
          fit,
          fit.map((q) => q[1]),
        ),
        seed = rng.i(0, 255);
      if (stop) continue;
      if (
        lod === 0 &&
        k % 2 === 0 &&
        j.sw(side) >= 1.7 &&
        e.cls !== R.INDUSTRIAL &&
        !HOUSES.has(j.zone) &&
        j.free(side, s + 2.8, s + 3.1)
      ) {
        const m = j.at(s + 2.95, side, j.h + 0.28, WALK);
        put('parking_meter', m.x, m.y, m.z, m.yaw);
        j.take(side, s + 2.8, s + 3.1);
      }
      if (!hit || !room()) continue;
      const id = taxi ? 'taxi' : e.cls === R.INDUSTRIAL && seed % 3 === 0 ? 'truck_kei' : car[0],
        q = j.at(s, side, j.h - (wide ? bay / 2 : 0.12 + car[2] / 2), LAYER.ROAD);
      out.inst(id, q.x, q.y, q.z, yawOf(q.dx * side, q.dz * side), 1, seed);
    }
  }
}

// ---------------- rails
function fences(j, out) {
  const F = FENCE[j.zone],
    e = j.e;
  if (
    !F ||
    j.deckOnly() ||
    (e.cls !== R.TRUNK &&
      e.cls !== R.AVENUE &&
      e.cls !== R.COLLECTOR &&
      !(e.cls === R.BOULEVARD && j.zone === 'VERTICAL'))
  )
    return;
  const rng = j.rng.fork('fence'),
    mb = out.mesh();
  for (const side of [1, -1]) {
    if (j.sw(side) < 2.4) continue;
    const O = j.occ[side].map((o) => o.slice()).sort((a, b) => a[0] - b[0]),
      on = rng.chance(F[1] + 0.2);
    let s = j.c0;
    const end = j.L - j.c1,
      runs = [];
    for (const o of [...O, [end, end]]) {
      if (o[0] - s > 5) runs.push([s + 0.5, o[0] - 0.7]);
      s = Math.max(s, o[1]);
    }
    if (!on) continue;
    for (const [a, b] of runs) {
      let u = a;
      while (b - u > 4) {
        const n = Math.min(Math.floor((b - u) / 2), rng.i(3, 9));
        if (rng.chance(0.75)) {
          rail(mb, j, side, u, n, F, rng);
          /* what walkers run into */ for (let i = 0; i < n; i += 2) {
            const A = j.at(u + i * 2, side, j.h + 0.2, WALK),
              B = j.at(u + Math.min(n, i + 2) * 2, side, j.h + 0.2, WALK);
            out.block({
              x: (A.x + B.x) / 2,
              z: (A.z + B.z) / 2,
              yaw: Math.atan2(B.x - A.x, B.z - A.z),
              w: 0.1,
              d: Math.hypot(B.x - A.x, B.z - A.z),
              y0: Math.min(A.y, B.y) - 0.2,
              y1: Math.max(A.y, B.y) + 0.85,
            });
          }
        }
        u += n * 2 + rng.f(1.6, 4);
      }
    }
  }
}
function rail(mb, j, side, s0, n, [kind, , hex], rng) {
  const P = [];
  for (let i = 0; i <= n; i++) P.push(j.at(s0 + i * 2, side, j.h + 0.2, WALK));
  mb.use(hex, M.PLAIN);
  const pt = (p, y) => [p.x, p.y + y, p.z],
    gone = j.zone === 'POOR' ? rng.i(0, n - 1) : -1;
  P.forEach((p) => mb.cyl(p.x, p.y - 0.05, p.z, 0.034, 0.87, 5));
  if (kind === 'pipe') {
    for (let i = 0; i < n; i++)
      if (i !== gone) for (const y of [0.32, 0.72]) beam(mb, pt(P[i], y), pt(P[i + 1], y), 0.045, 0.045, false);
    return;
  }
  for (let i = 0; i < n; i++) {
    const a = P[i],
      b = P[i + 1];
    for (const y of [0.16, 0.74]) beam(mb, pt(a, y), pt(b, y), 0.04, 0.05, false);
    for (let k = 1; k < 6; k++) {
      const u = k / 6;
      beam(
        mb,
        [a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u + 0.18, a.z + (b.z - a.z) * u],
        [a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u + 0.72, a.z + (b.z - a.z) * u],
        0.022,
        0.022,
        false,
      );
    }
  }
}

// ---------------- traffic signals
function signals(t, f, n, lod, out) {
  const A = n.arms || [];
  if (A.length < 3 || A.some((a) => !Number.isFinite(a.dx + a.dz + a.w))) return;
  const plan = signalPlan(n),
    mb = out.mesh(),
    hr = headroom(f, n.x, n.y, n.z),
    H = Math.max(4.7, Math.min(5.75, hr - 0.75)),
    poles = {},
    heads = [],
    peds = [];
  let first = true,
    lay = null;
  try {
    lay = junctionLayout(n, A);
  } catch {
    /* odd node: poles go to the end of the junction area */
  }
  const zebra = new Map(((lay && lay.arms) || []).map((q) => [A[q.i], q]));
  const spot = (a, sd, need = 3.4) => {
    const sw = num(sd > 0 ? a.swL : a.swR),
      z = zebra.get(a),
      end = num(a.t) + 0.35,
      s = z?.cross ? Math.min(end, Math.max(z.cross[1] + 0.6, num(z.g))) : end,
      o = (sw >= 1.2 ? a.w / 2 + 0.55 : a.w / 2 + 0.16) * sd;
    let y = n.y;
    const e = t.edgeById.get(a.e);
    if (e) y = pointOn(a.end ? e.p.slice().reverse() : e.p, s).y;
    const P = (k) => ({
      x: n.x + a.dx * (s + k) + a.dz * o,
      z: n.z + a.dz * (s + k) - a.dx * o,
      y: y + (sw >= 1.2 ? WALK : 0),
    });
    for (const k of [0, 0.7, 1.1, 1.6, 2.2]) {
      const q = P(k);
      if (skyFloor(t.meta, q.x, q.z, 0.25, q.y) > q.y + need) return q;
    }
    return need > 3.5 ? null : P(0);
  }; // beside the column of a walkway; null below its stairs
  A.forEach((a, i) => {
    const li = num(a.li, 1);
    if (li < 1 || a.cls >= R.PEDESTRIAN) return;
    const c = ROAD_LIST[a.cls] || ROAD_LIST[R.STREET],
      hx = -a.dx,
      hz = -a.dz,
      yaw = yawOf(a.dx, a.dz),
      lane = a.w / 2 - c.sh - (li * c.lw) / 2; // offset of the middle of the approaching lanes, left of the heading
    let j = -1,
      bd = 0.72;
    A.forEach((b, k) => {
      const d = b.dx * hx + b.dz * hz;
      if (k !== i && d > bd && b.cls > R.RAMP) {
        bd = d;
        j = k;
      }
    });
    const put = (q, dir, key) => {
      if (!q) return;
      const lat = (q.x - n.x) * hz - (q.z - n.z) * hx,
        len = Math.max(1.9, Math.min(dir > 0 ? 8.5 : 3.4, (lat - lane) * dir + 0.72));
      let low = H + 0.88;
      for (let u = 0; u < len + 0.7; u += 0.6)
        low = Math.min(
          low,
          skyFloor(t.meta, q.x + Math.cos(yaw) * u * dir, q.z - Math.sin(yaw) * u * dir, 0.35, q.y) - q.y,
        );
      const Hm = Math.max(4.5, low - 0.88);
      /* below an elevated walkway */ mb.push().translate(q.x, q.y, q.z).rotateY(yaw);
      const xs = mast(mb, lod, {
        len,
        dir,
        y: Hm,
        plan,
        arm: i,
        extra: dir > 0 && li > 2 && len > 6 ? c.lw * 1.4 : 0,
        box: first,
      });
      mb.pop();
      first = false;
      if (key) poles[key] = q;
      for (const x of xs)
        heads.push({
          arm: i,
          x: +(q.x + Math.cos(yaw) * x).toFixed(2),
          y: +(q.y + Hm).toFixed(2),
          z: +(q.z - Math.sin(yaw) * x).toFixed(2),
          dx: a.dx,
          dz: a.dz,
        });
    };
    if (j >= 0) {
      const l = spot(A[j], 1, 5.2),
        r = a.w > 13.5 || !l ? spot(A[j], -1, 5.2) : null;
      put(l, 1, j + 'L');
      put(r, -1, j + 'R');
      if (!l && !r) put(spot(A[j], 1), 1, j + 'L');
      return;
    }
    // no road straight ahead: the pole stands behind the far kerb of the junction area
    const g = Array.isArray(n.poly) && n.poly.length > 2 ? n.poly : null;
    if (!g) return;
    const o = lane + c.lw * 0.5 + 1.2,
      ox = n.x + hz * o,
      oz = n.z - hx * o;
    let far = 0;
    for (let k = 0; k < g.length; k++) {
      const p = g[k],
        q = g[(k + 1) % g.length],
        ex = q[0] - p[0],
        ez = q[1] - p[1],
        den = hx * ez - hz * ex;
      if (Math.abs(den) < 1e-6) continue;
      const u = ((p[0] - ox) * ez - (p[1] - oz) * ex) / den,
        v = ((p[0] - ox) * hz - (p[1] - oz) * hx) / den;
      if (v >= 0 && v <= 1 && u > far) far = u;
    }
    if (far <= 0) return;
    const side = A.find(
      (b) => Math.abs(b.dx * hx + b.dz * hz) < 0.6 && num(b.dx * hz - b.dz * hx > 0 ? b.swR : b.swL) >= 1.2,
    );
    const f = far + (side ? 0.6 : 0.2),
      y = n.y + (side ? WALK : 0),
      free = (k) => skyFloor(t.meta, ox + hx * f + hz * k, oz + hz * f - hx * k, 0.25, y) > y + 3,
      k = [0, 0.8, -0.8, 1.4, -1.4, 2, -2].find(free) ?? 0;
    put({ x: ox + hx * f + hz * k, z: oz + hz * f - hx * k, y }, 1, null);
  });
  A.forEach((a, i) => {
    // pedestrian heads at both ends of the crossing over arm i, each facing the people on the other side
    if (
      a.cls > R.INDUSTRIAL ||
      a.cls <= R.RAMP ||
      (a.st !== undefined && a.st !== 'G') ||
      (num(a.swL) < 1.2 && num(a.swR) < 1.2)
    )
      return;
    for (const sd of [1, -1]) {
      if (num(sd > 0 ? a.swL : a.swR) < 1.2) continue;
      const own = poles[i + (sd > 0 ? 'L' : 'R')],
        q = own || spot(a, sd, 3.8),
        yaw = yawOf(-a.dz * sd, a.dx * sd);
      if (!q) continue;
      peds.push({
        arm: i,
        x: +q.x.toFixed(2),
        y: +(q.y + 2.8).toFixed(2),
        z: +q.z.toFixed(2),
        dx: -a.dz * sd,
        dz: a.dx * sd,
      });
      if (lod) continue;
      mb.push().translate(q.x, q.y, q.z).rotateY(yaw);
      if (!own) pedPole(mb, lod);
      pedHead(mb, 0, 2.4, own ? 0.21 : 0.16, plan, i);
      mb.pop();
    }
  });
  out.extra('signals', { node: n.id, x: n.x, y: n.y, z: n.z, cycle: plan.cycle, heads, peds });
}
