// Shared constants. Pure JS (no three.js, no node APIs): imported by the generator,
// the web workers and the renderer. Units are metres, y is up, x is east, z is SOUTH.
// Sea level is y = 0. World origin is the centre of the map.

export const WORLD = { size: 48000, half: 24000, seaLevel: 0 };

// Height map: samples sit on grid corners. index = iz * HM.n + ix, x = -24000 + ix * 10.
export const HM = { res: 10, n: 4801 };
// Land use rasters: samples are cell centres. index = iz * LU.n + ix, x = -24000 + (ix + .5) * 20.
export const LU = { res: 20, n: 2400 };

export const TILE = 500; // data tile edge
export const TILES = 96; // tiles per side
export const CELL = 250; // LOD0/LOD1 streaming cell (a quadrant of a tile)
export const TILE_H = 51; // height samples per tile side (10 m grid, inclusive)
export const TILE_HB = 53; // same with a one sample border, what the tile file stores

export const tileOf = (v) => Math.max(0, Math.min(TILES - 1, Math.floor((v + WORLD.half) / TILE)));
export const tileOrigin = (t) => t * TILE - WORLD.half;

// ---------------------------------------------------------------------------------------------
// VERTICAL LAYERS. The single source of truth for anything that lies on the ground.
// Two visible surfaces that face the same way must be at least LAYER.MIN_GAP apart, or must not
// overlap in plan at all. See docs/ARCHITECTURE.md "No flicker" and verify/coplanar.mjs.
// All offsets are relative to the road design surface R at that place.
export const LAYER = {
  MIN_GAP: 0.012, // smallest allowed gap between same-facing overlapping surfaces
  TERRAIN_UNDER_ROAD: -0.35, // graded terrain under road corridors (roadway + sidewalks + 4 m)
  TERRAIN_UNDER_LOT: -0.2, // graded terrain under big lots, relative to the lot base
  ROAD: 0, // asphalt
  PATCH: 0.012, // manholes, asphalt patches
  MARKING: 0.028, // every painted marking. Markings must not overlap each other
  SIDEWALK: 0.15, // sidewalk top (kerb height)
  TACTILE: 0.168, // tactile paving, tree pits, sidewalk covers
  BLOCK: 0.08, // ground of a block between the lots (gen stage 55, src/layers/blocks.js). Its edge has a skirt down to -0.4
  LOT: 0.15, // lot slab top relative to the lot base y is 0; base sits at R + 0.15
};

// ---------------------------------------------------------------------------------------------
// ZONES
const Z = (id, key, zh, color, o) => ({ id, key, zh, color, ...o });
// cov: typical building coverage, fl: typical floor range, urban: gets streets and lots
export const ZONE_LIST = [
  Z(0, 'NONE', '未分配', 0xdfe6ea, { urban: false }),
  Z(1, 'CBD', '核心商务区', 0x4a7fd6, { urban: true, fl: [10, 60] }),
  Z(2, 'COMMERCIAL', '繁华商业区', 0xf2735a, { urban: true, fl: [4, 14] }),
  Z(3, 'MIXED', '商住混合区', 0xf5a35c, { urban: true, fl: [3, 12] }),
  Z(4, 'RES_HIGH', '高层住宅区', 0xb58be0, { urban: true, fl: [14, 50] }),
  Z(5, 'RES_MID', '中层住宅区', 0xd9b36c, { urban: true, fl: [3, 9] }),
  Z(6, 'RES_LOW', '低层住宅区', 0xf0d98a, { urban: true, fl: [1, 3] }),
  Z(7, 'DANCHI', '团地', 0xd6c65a, { urban: true, fl: [4, 14] }),
  Z(8, 'OLDTOWN', '下町老城', 0xc98a5a, { urban: true, fl: [1, 5] }),
  Z(9, 'POOR', '衰落街区', 0x9c8f86, { urban: true, fl: [1, 5] }),
  Z(10, 'INDUSTRIAL', '工业区', 0x8f7fb0, { urban: true, fl: [1, 4] }),
  Z(11, 'PORT', '港口物流区', 0x6f88a8, { urban: true, fl: [1, 4] }),
  Z(12, 'AIRPORT', '机场', 0xa9b7c4, { urban: false }),
  Z(13, 'PARK', '公园绿地', 0x7ec26a, { urban: false }),
  Z(14, 'CIVIC', '政务文教区', 0x5fb7b2, { urban: true, fl: [2, 12] }),
  Z(15, 'HILLSIDE', '坡地住宅区', 0xe3b98f, { urban: true, fl: [1, 4] }),
  Z(16, 'VERTICAL', '竖向高密区', 0xe05f93, { urban: true, fl: [3, 55] }),
  Z(17, 'WATERFRONT', '水岸再生区', 0x5aa9d8, { urban: true, fl: [2, 20] }),
  Z(18, 'FOREST', '山林', 0x4f9a5b, { urban: false }),
  Z(19, 'FARM', '农田', 0xb9d47a, { urban: false }),
  Z(20, 'SUBURB', '郊外新市镇', 0xf3e3a8, { urban: true, fl: [1, 3] }),
  Z(21, 'RESORT', '娱乐度假区', 0xf08fc0, { urban: true, fl: [1, 12] }),
  Z(22, 'HERITAGE', '寺社历史区', 0xb06a4a, { urban: true, fl: [1, 3] }),
  Z(23, 'TECH', '科技园大学城', 0x59c3a5, { urban: true, fl: [3, 12] }),
  Z(24, 'RAILYARD', '铁路用地', 0x8a8f98, { urban: false }),
  Z(25, 'RIVERSIDE', '河川敷与滩涂', 0xa7cf8a, { urban: false }),
  Z(26, 'WATER', '水域', 0x4aa8e8, { urban: false }),
];
export const ZONES = Object.fromEntries(ZONE_LIST.map((z) => [z.key, z.id]));
export const zoneOf = (id) => ZONE_LIST[id] || ZONE_LIST[0];

// ---------------------------------------------------------------------------------------------
// ROADS. Traffic drives on the LEFT.
// Heading (dx,dz) has its left side at (dz,-dx) and its right side at (-dz,dx).
// An edge runs a -> b. lanesF go a->b and sit on the left half, lanesB go b->a on the right half.
// Expressways and ramps are one-way edges (lanesB = 0): each carriageway is its own chain.
const R = (id, key, zh, o) => ({ id, key, zh, ...o });
// lf/lb default lanes, lw lane width, med median, sh shoulder each side, sw sidewalk each side,
// v design speed km/h, grade max gradient, rmin min curve radius (hair: in hairpins), pr priority (higher wins). Sources: docs/reference/roads.md
export const ROAD_LIST = [
  R(0, 'EXPRESSWAY', '高速道路', {
    lf: 2,
    lb: 0,
    lw: 3.5,
    med: 0,
    sh: 1.25,
    sw: 0,
    v: 80,
    grade: 0.05,
    rmin: 220,
    pr: 10,
  }),
  R(1, 'RAMP', '匝道', { lf: 1, lb: 0, lw: 3.5, med: 0, sh: 1.25, sw: 0, v: 40, grade: 0.07, rmin: 45, pr: 9 }),
  R(2, 'TRUNK', '主干大道', { lf: 3, lb: 3, lw: 3.25, med: 3, sh: 0.75, sw: 5, v: 60, grade: 0.06, rmin: 120, pr: 8 }),
  R(3, 'BOULEVARD', '林荫大道', {
    lf: 2,
    lb: 2,
    lw: 3.25,
    med: 9,
    sh: 1.5,
    sw: 6,
    v: 50,
    grade: 0.06,
    rmin: 90,
    pr: 7,
  }),
  R(4, 'AVENUE', '干线街道', { lf: 2, lb: 2, lw: 3.25, med: 0, sh: 0.5, sw: 3.5, v: 50, grade: 0.07, rmin: 80, pr: 6 }),
  R(5, 'COLLECTOR', '集散道路', {
    lf: 1,
    lb: 1,
    lw: 3.25,
    med: 0,
    sh: 0.75,
    sw: 2.5,
    v: 40,
    grade: 0.09,
    rmin: 50,
    pr: 5,
  }),
  R(6, 'STREET', '街道', { lf: 1, lb: 1, lw: 2.75, med: 0, sh: 0.25, sw: 2, v: 30, grade: 0.11, rmin: 25, pr: 4 }),
  R(7, 'LANE', '生活道路', { lf: 1, lb: 1, lw: 2.5, med: 0, sh: 0.25, sw: 0, v: 20, grade: 0.15, rmin: 12, pr: 3 }),
  R(8, 'ALLEY', '小巷', { lf: 1, lb: 0, lw: 3.0, med: 0, sh: 0.1, sw: 0, v: 15, grade: 0.17, rmin: 6, pr: 2 }),
  R(9, 'MOUNTAIN', '山路', {
    lf: 1,
    lb: 1,
    lw: 3.0,
    med: 0,
    sh: 0.75,
    sw: 0,
    v: 40,
    grade: 0.09,
    rmin: 45,
    hair: 15,
    pr: 5,
  }),
  R(10, 'INDUSTRIAL', '工业道路', {
    lf: 1,
    lb: 1,
    lw: 3.75,
    med: 0,
    sh: 1.5,
    sw: 2,
    v: 40,
    grade: 0.05,
    rmin: 50,
    pr: 5,
  }),
  R(11, 'PEDESTRIAN', '步行街', { lf: 0, lb: 0, lw: 0, med: 0, sh: 3.5, sw: 0, v: 5, grade: 0.08, rmin: 6, pr: 1 }),
  R(12, 'STAIR', '阶梯', { lf: 0, lb: 0, lw: 0, med: 0, sh: 1.5, sw: 0, v: 3, grade: 0.5, rmin: 2, pr: 0 }),
  R(13, 'SERVICE', '内部道路', { lf: 1, lb: 1, lw: 3.25, med: 0, sh: 0.5, sw: 0, v: 20, grade: 0.08, rmin: 15, pr: 3 }),
];
export const ROADS = Object.fromEntries(ROAD_LIST.map((r) => [r.key, r.id]));
export const roadClass = (id) => ROAD_LIST[id];
/** Carriageway width (kerb to kerb) of an edge. */
export function roadWidth(cls, lanesF, lanesB, med) {
  const c = ROAD_LIST[cls];
  const lf = lanesF ?? c.lf,
    lb = lanesB ?? c.lb,
    m = med ?? c.med;
  return (lf + lb) * c.lw + m + 2 * c.sh;
}
/** Half width of the whole corridor, sidewalks included. */
export const corridorHalf = (e) => e.w / 2 + Math.max(e.swL || 0, e.swR || 0);

// Structure of an edge (one letter per edge; split the edge where the structure changes).
export const STRUCT = {
  G: 'G', // on the ground, terrain is graded to it
  B: 'B', // bridge over water or a gap
  V: 'V', // viaduct / elevated road over the city
  T: 'T', // tunnel, terrain stays above
  U: 'U', // underpass: open trench, dives under another road
};
// Node kinds and control
export const NODE_KIND = { JOINT: 0, JUNCTION: 1, END: 2, MERGE: 3, DIVERGE: 4, ROUNDABOUT: 5 };
export const NODE_CTRL = { NONE: 0, SIGNAL: 1, STOP: 2, YIELD: 3 };

// Free heights in metres: from the road surface, rail top, footway or high water below to the underside of whatever crosses above (docs/reference).
// river: canals and walled rivers; rivers with levees: the underside stays 1.2 m above the levee crown. shipping: where ocean ships pass.
export const CLEAR = {
  road: 5.2,
  rail: 6.0,
  hsr: 6.8,
  tram: 5.6,
  footway: 3.5,
  walkway: 2.6,
  river: 4.5,
  shipping: 52,
};
// Depth of a structure, surface to underside. Surface to surface distance of a crossing = CLEAR of the lower one + DECK of the upper one.
export const DECK = { road: 1.8, ramp: 1.4, rail: 2.2, tram: 1.4, walkway: 0.9 };

// ---------------------------------------------------------------------------------------------
// BUILDINGS as stored in tiles.  b_f32 has 9 floats per building, b_u32 has 3 uints.
// A building record is a LOT: an oriented rectangle w (along the street) x d (depth).
// Local frame: origin at the lot centre on the lot base plane, +z faces the street, y up.
// World = origin + R(yaw) * local with R(yaw): x' = x*cos + z*sin, z' = -x*sin + z*cos
export const BF = { X: 0, Y: 1, Z: 2, YAW: 3, W: 4, D: 5, H: 6, DROP: 7, FRONT: 8, N: 9 };
export const BU = { ARCH: 0, SEED: 1, INFO: 2, N: 3 };
// INFO packs floors (8 bits) | zone (8 bits) | intensity (8 bits) | flags (8 bits)
export const BFLAG = { CORNER: 1, WATERSIDE: 2, STATION: 4, SLOPE: 8, SIDE_L: 16, SIDE_R: 32, INNER: 64 }; // SIDE_L / SIDE_R: a street also runs along the -x / +x side. INNER: no street frontage
export const packInfo = (floors, zone, intensity, flags) =>
  ((floors & 255) | ((zone & 255) << 8) | ((intensity & 255) << 16) | ((flags & 255) << 24)) >>> 0;
export const unpackInfo = (u) => ({
  floors: u & 255,
  zone: (u >>> 8) & 255,
  intensity: ((u >>> 16) & 255) / 255,
  flags: u >>> 24,
});

// Streaming ranges at quality 1 (metres from the camera to the nearest point of the cell/tile)
export const RANGE = { lod0: 330, lod1: 1300, lod2: 4200 };
