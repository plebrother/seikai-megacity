// Stage 65: the piers of all viaducts, bridges and elevated railways. gen/lib/piers-env.mjs knows what is in the way, piers-plan.mjs places the supports of roads,
// piers-rail.mjs those of railways. Order: railways, street bridges, then the expressways from the top level down, each one keeps clear of what stands already.
// extras `piers`: { x, z, yaw, k, w, d, y0, y1, h, legs: [[dx, dz, r, y, f]...], own, ... }   x, z middle of the head, yaw along the deck (a skewed head has its own),
//   k: roads 'single' | 'twin' | 'portal', street bridges 'wall' | 'pylon' | 'node'; railways 'column' | 'frame' | 'beam' | 'mono' | 'river'
//   w width of the head across the deck, d its depth, y0 lowest ground, y1 top of the head, h height of the head at the columns, own = edge id, node id or name of the line
//   legs in world metres from x, z: radius, ground height, flags 1 beside a roadway, 2 on a sidewalk or median, 4 in water, 8 room for a hedge or fence all
//   around, 16 and 32 room for posts before and behind it along the deck; then, where the terrain lies deeper than the foot, how far the column goes on below it
//   int 1: head within the girders, b [[offset, underside of the deck]...] bearings, wl water level, u { y1, h, b } second head for a lower deck, s c shape and colour of roads, mono 1
// extras `spans`, one for every elevated edge or piece of track, in its tile (its piers are in the records above, even if there are none):
//   d: the records of the piers which the layer draws with this item (each pier belongs to one), for tracks with their arc s on the piece
//   { x, z, e: edge, d, q: [[s, extra, len]...] }   girder deeper by `extra` at arc s of the drawn edge, fading out over len metres
//   { x, z, e: edge, p: [[s, own, yaw, len]...], t: [pylons], m }   street bridges: supports (own 1: this edge draws it), longest span of the row
//   { x, z, l: line, i: i0, d, g: [[s0, s1, from, to, belly]...] }   railways: stretches that need a stronger girder and the whole span each belongs to
//   { x, z, n: node }   elevated junction
import { Env } from '../lib/piers-env.mjs';
import { Roads } from '../lib/piers-plan.mjs';
import { Rails } from '../lib/piers-rail.mjs';
import { parallel } from '../lib/parallel.mjs';

export async function plan(ctx) {
  const env = new Env(ctx);
  ctx.log('piers: surroundings read,', env.decks.size, 'elevated edges');
  const rails = new Rails(env),
    roads = new Roads(env),
    hang = (D) => roads.info.get(D.id).hang,
    near = (p) => ctx.inRegion(p.x - 700, p.z - 700, p.x + 700, p.z + 700),
    pieces = env.pieces.filter((p) => (p.st === 'V' || p.st === 'B') && near(p));
  rails.list(pieces, () => true);
  // rows of viaducts in the order in which they are built: from the top level down, expressways before ramps, long ones first
  const key = (c) => [
      -Math.max(...c.list.map((q) => q.D.e.lvl || 0)),
      Math.min(...c.list.map((q) => q.D.e.cls)),
      -Math.round(c.L / 100),
      Math.min(...c.list.map((q) => q.D.id)),
    ],
    V = roads
      .chains((D) => !hang(D))
      .map((c) => [key(c), c])
      .sort((a, b) => {
        for (let i = 0; i < 4; i++) if (a[0][i] !== b[0][i]) return a[0][i] - b[0][i];
        return 0;
      })
      .map((q) => q[1]);
  V.forEach((c, i) => roads.order.set(c, i));
  const jobs = [],
    at = [],
    CUT = 48;
  rails.runs.forEach((run, r) => {
    if (run.st === 'V') run.list.forEach((_, k) => jobs.push({ r, k }));
  });
  const railJobs = new Map(jobs.map((j, i) => [j.r + ':' + j.k, i]));
  V.forEach((ch, c) => {
    const n = roads.sections(ch).length;
    at.push(jobs.length);
    for (let a = 0; a < n; a += CUT) jobs.push({ c, a, b: Math.min(n, a + CUT) });
  });
  at.push(jobs.length);
  const shared = {
    env: env.pack(),
    pieces,
    rows: V.map((c) => ({ L: c.L, list: c.list.map((q) => [q.D.id, q.rev ? 1 : 0, q.off]) })),
  };
  ctx.log('piers:', jobs.length, 'jobs');
  const res = await parallel(new URL('../lib/piers-kernel.mjs', import.meta.url), jobs, { shared });
  ctx.log('piers: places rated');
  rails.place((r, k) => res[railJobs.get(r + ':' + k)]);
  ctx.log('piers: railways', rails.piers.length);
  const rows = [];
  for (const t of ['canal', 'girder', 'arch', 'truss', 'cable', 'suspension'])
    for (const c of roads.chains((D) => hang(D) && roads.typeOf(D) === t)) {
      roads.bridge(c);
      rows.push(c);
    }
  const nodes = [];
  let bare = 0;
  for (const n of env.g.nodes) {
    if (
      !(n.edges?.length > 1) ||
      !n.edges.some((i) => env.decks.has(i)) ||
      !n.edges.every((i) => ['V', 'B'].includes(env.g.edges[i]?.st))
    )
      continue;
    if (!n.edges.some((i) => (env.g.edges[i].a === n.id ? env.g.edges[i].ta : env.g.edges[i].tb) > 0)) continue;
    const r = roads.node(n);
    if (r) roads.piers.push(r);
    else if (n.y - env.H.at(n.x, n.z) > 2) bare++;
    nodes.push(n);
  }
  ctx.log('piers: street bridges', roads.piers.length, 'elevated junctions', nodes.length, 'without a column', bare);
  V.forEach((c, i) => {
    roads.viaduct(c, res.slice(at[i], at[i + 1]).flat(1));
    rows.push(c);
  });
  ctx.log('piers: rated again beside other piers', roads.stats.again || 0);
  return { env, rails, roads, rows, nodes };
}
export async function run(ctx) {
  const { env, rails, roads, nodes } = await plan(ctx),
    r2 = (v) => Math.round(v * 100) / 100,
    piers = [...rails.piers, ...roads.piers],
    spans = [],
    own = new Map();
  for (const p of roads.piers)
    if (p.k !== 'wall' && p.k !== 'pylon') {
      const k = p.k === 'node' ? 'n' + p.own : p.own;
      (own.get(k) || own.set(k, []).get(k)).push(p);
    }
  for (const D of env.decks.values()) {
    const p = D.e.pts,
      m = p.length === 2 ? [(p[0][0] + p[1][0]) / 2, 0, (p[0][2] + p[1][2]) / 2] : p[p.length >> 1],
      o = roads.spots?.get(D.id),
      q = roads.haunch.get(D.id);
    spans.push({
      x: r2(m[0]),
      z: r2(m[2]),
      e: D.id,
      ...(o ? { p: o.p, ...(o.t ? { t: o.t } : {}), ...(o.m ? { m: o.m } : {}) } : {}),
      ...(q ? { q } : {}),
      ...(own.has(D.id) ? { d: own.get(D.id) } : {}),
    });
  }
  for (const [pc, o] of rails.spots)
    spans.push({
      x: pc.x,
      z: pc.z,
      l: pc.line,
      i: pc.i0,
      ...(o.d.length ? { d: o.d } : {}),
      ...(o.g.length ? { g: o.g } : {}),
    });
  for (const n of nodes)
    spans.push({ x: r2(n.x), z: r2(n.z), n: n.id, ...(own.has('n' + n.id) ? { d: own.get('n' + n.id) } : {}) });
  ctx.writeExtras('piers', piers);
  ctx.writeExtras('spans', spans);
  const by = {};
  for (const p of piers) by[p.k] = (by[p.k] || 0) + 1;
  ctx.log('piers', piers.length, JSON.stringify(by), 'deeper girders on', roads.haunch.size, 'edges');
}
