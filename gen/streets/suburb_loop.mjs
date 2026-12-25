// Suburbs of the railway companies and new towns (models Tama, Kashiwa, Chiba New Town, Kohoku, Milton Keynes). Superblocks are cut into neighbourhoods of 15 to 45 ha by tree-lined collectors; every neighbourhood
// has a plan of its own decade (gen/lib/street-suburb_loop.mjs), in a mixture that belongs to the district:
//   grid   land readjustment of the 1960s: straight blocks of 55 x 180 m, school and park in the middle          loop   1980s: ring street with U-shaped lanes, culs-de-sac and footpaths to a green core
//   arc    1970s and hills: long parallel curves, on slopes along the contour lines                                oval   1990s: closed ovals around a central park
//   farm   what was there before: winding farm lanes, single farmhouses, allotments, greenhouses, fields
import { ROADS as R } from '../../core/constants.js';
import { quarter, K, Pts, STREET, LANE, clamp } from '../lib/street-suburb_loop.mjs';
export { layoutBlock } from '../lib/street-suburb_loop-lots.mjs';
const { HA, area, centroid, polyLen } = K;

const DIST = {
  31: {
    plan: { arc: 0.45, grid: 0.25, loop: 0.3 },
    tree: ['sakura'],
    land: 1,
    names: ['千樱大道', '花笠通', '若叶通', '染井通', '春日通'],
    green: ['花见绿道', '樱水小径'],
  },
  44: {
    plan: { loop: 0.66, arc: 0.22, farm: 0.12 },
    tree: ['zelkova', 'sakura'],
    land: 0.8,
    names: ['东野中央通', '花水木通', '青叶野通', '新町环路', '学园通'],
    green: ['野鸟绿道', '青叶绿道'],
  },
  50: {
    plan: { grid: 0.36, loop: 0.32, oval: 0.14, farm: 0.18 },
    tree: ['ginkgo', 'zelkova'],
    land: 0.8,
    names: ['仓里新町通', '仲仓通', '麦穗通', '谷仓大街'],
    green: ['仓川绿道'],
  },
  51: {
    plan: { arc: 0.5, loop: 0.32, farm: 0.18 },
    tree: ['zelkova'],
    land: 1.5,
    names: ['北野本通', '山见通', '杉并木通', '丘上环路'],
    green: ['山麓绿道', '北野森之道'],
  },
  63: {
    plan: { arc: 0.5, loop: 0.26, oval: 0.24 },
    tree: ['sakura'],
    land: 1.5,
    rich: 1,
    names: ['樱丘通', '樱川坂通', '百合原通', '丘之樱大道'],
    green: ['樱川绿道'],
  },
  64: {
    plan: { grid: 0.4, farm: 0.24, loop: 0.36 },
    tree: ['camphor', 'zelkova'],
    land: 0.8,
    names: ['南千川通', '海乡通', '葛原通', '川风通'],
    green: ['千川绿道'],
  },
  89: {
    plan: { oval: 0.42, grid: 0.33, arc: 0.25 },
    tree: ['ginkgo', 'sakura'],
    land: 1.2,
    rich: 1,
    names: ['石神台通', '池畔通', '井之头大街', '水神通'],
    green: ['石神井绿道'],
  },
  92: {
    plan: { grid: 0.74, arc: 0.18, farm: 0.08 },
    tree: ['zelkova'],
    land: 0.7,
    names: ['榉通', '榉台中央通', '区画一号通', '东川通'],
    green: ['榉木绿道'],
  },
  95: {
    plan: { oval: 0.42, loop: 0.4, farm: 0.18 },
    tree: ['camphor', 'sakura'],
    land: 1,
    names: ['椿通', '椿野大道', '东丘通', '购物公园通'],
    green: ['椿之绿道'],
  },
};
const BASE = {
  plan: { farm: 0.45, grid: 0.3, loop: 0.25 },
  tree: ['zelkova'],
  land: 1,
  names: ['本通', '新田通'],
  green: ['水路绿道'],
};

/** Options of the house streets of one neighbourhood. */
export function options(sb, D, plan, i, st, G) {
  const { rng } = sb,
    low = sb.zone === 'RES_LOW' || D.rich,
    hall = low ? [57, 61] : [60, 64];
  return {
    plan,
    pitch: plan === 'farm' ? rng.f(96, 120) : (rng.f(...hall) + (plan === 'grid' ? 3 : 0)) * (D.big || 1),
    block: plan === 'farm' ? rng.f(150, 200) : plan === 'grid' ? rng.f(175, 205) : rng.f(158, 188),
    front: low ? 34 : 42,
    land: D.land,
    dead: plan === 'grid' ? 0.2 : 0.36,
    cross: plan === 'grid' ? 0.12 : 0.1,
    one: plan === 'grid' ? 0.42 : 0.26,
    foot: plan === 'grid' ? 0.06 : 0.16,
    tree: rng.pick(D.tree),
    gate: low ? 85 : 105,
    st,
    J: G,
    ang: plan === 'grid' && rng.chance(0.35) ? sb.ang : undefined,
    culMin: plan === 'farm' ? 15000 : low ? 6300 : 7000,
  };
}
/** Very small, very thin or oddly shaped land: a few lanes. */
export function simple(sb, kit, P = sb.poly) {
  const thick = (2 * area(P)) / polyLen([...P, P[0]]);
  if (area(P) < 7000 || thick < 42) return [];
  return kit
    .subdivide(sb, { tu: 124, tv: 50, ang: sb.ang, regular: 0.5, jitter: 0.2, bend: 0.4, cls: () => R.LANE }, P)
    .lines.map((l) => ({ ...LANE({ w: 5 }), pts: l.pts }));
}
export const reachable = (sb) =>
  sb.gates.length > 0 || sb.sides.some((s) => (s.t === 'road' && s.open) || (s.t === 'land' && s.id !== 'none'));
export const clean = (l) => {
  const { k, o, ...r } = l;
  if (process.env.GDK) r.name = k;
  void o;
  return r;
};

export function generate(sb, kit) {
  if (!reachable(sb)) return { lines: [], noEdge: true };
  const D = DIST[sb.d?.id] || BASE,
    { rng } = sb,
    lines = [],
    areas = [],
    out = { lines, areas, minDead: 20, minBlock: 420, minThick: 11 };
  if (sb.area < 4 * HA || (2 * sb.area) / polyLen([...sb.poly, sb.poly[0]]) < 70) {
    lines.push(...simple(sb, kit));
    return out;
  }
  const st = K.stations(sb, 500),
    tree = rng.pick(D.tree),
    names = D.names.slice(rng.i(0, 1)),
    G = new Pts();
  let big = 0;
  const N = K.neighbourhoods(
    sb,
    {
      tu: 560,
      tv: 430,
      max: 50 * HA,
      regular: 0.45,
      jitter: 0.16,
      bend: 0.62,
      spec: (A) =>
        A > 62 * HA && big++ < 2
          ? { cls: R.COLLECTOR, w: 8, sw: 3, pr: 34, x: { tree }, name: names[0] }
          : STREET({ w: 7, sw: 2.5, pr: 32, x: { tree } }),
    },
    lines,
  ).map((p) => K.dense(p));
  if (sb.canals.length) K.bridges(sb, lines);
  const S = Object.keys(D.plan),
    W = S.map((k) => D.plan[k]);
  let last = '';
  N.forEach((p, i) => {
    let plan = rng.weighted(S, W);
    if (plan === last && N.length > 1) plan = rng.weighted(S, W);
    const A = area(p);
    if (plan === 'farm' && (A > 24 * HA || last === 'farm')) plan = S[0];
    if ((plan === 'loop' || plan === 'oval') && A < 9 * HA) plan = 'grid';
    if (plan === 'loop' && A > 38 * HA) plan = 'oval';
    last = plan;
    const o = options(sb, D, plan, i, st, G);
    o.name =
      i < 2
        ? { main: names[1 + i], ring: names[2 + i], green: i ? undefined : D.green[Math.floor(sb.id) % D.green.length] }
        : {};
    const r = quarter(sb, p, o);
    if (!r.lines.length) r.lines = simple(sb, kit, p);
    lines.push(...r.lines.map(clean));
    areas.push(...r.areas, {
      role: 'plan',
      plan,
      low: sb.zone === 'RES_LOW' ? 1 : 0,
      seed: Math.floor(rng.next() * 1e6),
      poly: K.outline(p),
    });
  });
  return out;
}
void centroid;
void clamp;
