// What an expressway meets on its way: ground, water, roads, rails, pads and the decks that are already placed.
import { HM, WORLD, ROADS as R, ZONE_LIST, CLEAR, DECK } from '../../core/constants.js';
import { SpatialGrid, segSegDist, segInt } from '../../core/geo.js';
import { obstacles, inBox } from './obstacles.mjs';
const OPEN = new Set(['FARM', 'FOREST', 'SUBURB', 'NONE', 'WATER', 'PARK', 'RIVERSIDE', 'HILLSIDE']);
export const HWY = 1.8 + CLEAR.road; // deck surface of an expressway above the road below it
/** Half width of the structure of a railway line. */
export const railHalf = (l) => 2.6 + l.tracks * 1.95;
/** Nearest points of two segments in plan: { d, t on a-b, u on c-d }. */
export function closeSeg(a, b, c, d) {
  const x = segInt(a, b, c, d),
    P = (p, q, r) => {
      const dx = r[0] - q[0],
        dz = r[1] - q[1],
        l = dx * dx + dz * dz || 1,
        t = Math.max(0, Math.min(1, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dz) / l));
      return [Math.hypot(p[0] - q[0] - dx * t, p[1] - q[1] - dz * t), t];
    };
  if (x)
    return { d: 0, t: x.t ?? P([x.x ?? x[0], x.z ?? x[1]], a, b)[1], u: x.u ?? P([x.x ?? x[0], x.z ?? x[1]], c, d)[1] };
  let o = null;
  for (const [q, t, u] of [
    [P(a, c, d), 0],
    [P(b, c, d), 1],
  ])
    if (!o || q[0] < o.d) o = { d: q[0], t, u: q[1] };
  for (const [q, u] of [
    [P(c, a, b), 0],
    [P(d, a, b), 1],
  ])
    if (q[0] < o.d) o = { d: q[0], t: q[1], u };
  return o;
}
export function makeEnv(ctx, g, rail) {
  const H = ctx.height('terrain_raw.f32'),
    W = ctx.readArr('water_mask.u8'),
    WL = ctx.readArr('water_level.f32'),
    zo = ctx.lu(),
    hi = (x, z) => {
      const c = (v) => Math.max(0, Math.min(HM.n - 1, Math.round((v + WORLD.half) / HM.res)));
      return c(z) * HM.n + c(x);
    };
  const roads = new SpatialGrid(120),
    rails = new SpatialGrid(200),
    OB = obstacles(),
    OG = new SpatialGrid(500);
  for (const o of OB) {
    const r = Math.hypot(o.w, o.d) / 2 + 40;
    OG.insert(o, o.x - r, o.z - r, o.x + r, o.z + r);
  }
  const box = (a, b, r) => [
    Math.min(a[0], b[0]) - r,
    Math.min(a[1], b[1]) - r,
    Math.max(a[0], b[0]) + r,
    Math.max(a[1], b[1]) + r,
  ];
  const addRoad = (e) => {
    const half = e.w / 2 + Math.max(e.swL, e.swR);
    for (let i = 1; i < e.pts.length; i++) {
      const p = e.pts[i - 1],
        q = e.pts[i],
        s = { e, i, a: [p[0], p[2]], b: [q[0], q[2]], ya: p[1], yb: q[1], half, st: e.st };
      roads.insert(s, ...box(s.a, s.b, half));
    }
  };
  for (const e of g.edges) if (!e.dead) addRoad(e);
  for (const l of rail.lines)
    for (let i = 1; i < l.pts.length; i++) {
      const p = l.pts[i - 1],
        q = l.pts[i],
        half = railHalf(l),
        s = { l, a: [p[0], p[2]], b: [q[0], q[2]], ya: p[1], yb: q[1], half, st: l.st[i - 1] };
      rails.insert(s, ...box(s.a, s.b, half));
    }
  const stations = rail.lines.flatMap((l) => (l.kind === 'metro' ? [] : l.stations.map((s) => ({ ...s, l })))),
    key = (x, z) => ZONE_LIST[zo.at(x, z)]?.key || 'NONE';
  const near = (G, a, b, r) => {
    const o = [];
    G.query(...box(a, b, r), (s) => {
      if (s.e?.dead) return false;
      const c = closeSeg(a, b, s.a, s.b);
      if (c.d < r + s.half) o.push({ s, d: c.d, t: c.t, y: s.ya + (s.yb - s.ya) * c.u });
      return false;
    });
    return o;
  };
  return {
    H,
    key,
    wet: (x, z) => W[hi(x, z)],
    level: (x, z) => WL[hi(x, z)] || 0,
    open: (x, z) => OPEN.has(key(x, z)),
    OB,
    stations,
    addRoad,
    /** ground or water surface, water at its level */
    ground: (x, z) => (W[hi(x, z)] ? Math.max(WL[hi(x, z)] || 0, 0) : H.at(x, z)),
    roads: (a, b, r) => near(roads, a, b, r),
    rails: (a, b, r) => near(rails, a, b, r),
    /** the pads, parks, yards within m metres of a point */
    hit: (x, z, m = 0) => {
      const o = [];
      OG.query(x, z, x, z, (q) => {
        if (inBox(q, x, z, m)) o.push(q);
        return false;
      });
      return o;
    },
    /** deck of class height d must be this far above a railway segment */
    overRail: (s, d) =>
      d + (s.l.kind === 'hsr' ? CLEAR.hsr : s.l.kind === 'tram' || s.l.kind === 'monorail' ? 5 : CLEAR.rail),
    segSegDist,
    R,
    DECK,
  };
}
