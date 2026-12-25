// Stage 20: ground level main roads (national roads, ring roads, boulevards, avenues, collectors, industrial and mountain roads). Out: arterials.skt
// 1. all lines (arterial-draw.mjs); 2. they are noded and cleaned until every junction can be built (arterial-net.mjs); 3. classes, widths, names, trunks that cross without a junction
// (arterial-build.mjs); 4. mountain roads and road tunnels (arterial-hills.mjs); 5. a profile for every road (arterial-profile.mjs), bridges and tunnels where it leaves the ground.
import { WORLD, HM, ROADS as R, ROAD_LIST, ZONE_LIST } from '../../core/constants.js';
import { resample, polyLen } from '../../core/geo.js';
import { MARGIN } from '../lib/waterpoly.mjs';
import { TREES, MOUNTAIN, TUNNELS } from '../lib/arterial-plan.mjs';
import { Land } from '../lib/arterial-align.mjs';
import { Rivers } from '../lib/arterial-field.mjs';
import { drawLines, stations, spacing } from '../lib/arterial-draw.mjs';
import { Net } from '../lib/arterial-net.mjs';
import {
  sections,
  nameLines,
  toGraph,
  clearCrossings,
  separate,
  levels,
  index,
  through,
  squareRoad,
  ease,
  bends,
  offWater,
} from '../lib/arterial-build.mjs';
import { repairJoints, wideCurves } from '../lib/arterial-joints.mjs';
import { mountainRoads, longTunnel, gapRoads } from '../lib/arterial-hills.mjs';
import { profiles } from '../lib/arterial-profile.mjs';
import { splitStructures } from '../lib/roadtools.mjs';
import * as P from '../../plan/masterplan.js';

export async function run(ctx) {
  const H = ctx.height('terrain_raw.f32'),
    W = ctx.readArr('water_mask.u8'),
    WL = ctx.readArr('water_level.f32'),
    zo = ctx.lu(),
    IT = ctx.lu('intensity.u8'),
    rv = ctx.readJSON('rivers.json'),
    half = WORLD.half;
  const land = new Land(H, W),
    rivers = new Rivers(rv, MARGIN),
    islands = (rv.islands || []).filter((i) => i.kind !== 'natural').map((i) => i.poly);
  land.blur();
  land.flood = rivers.flood(land);
  const { lines, fronts, key, busy, sak } = drawLines(ctx, { land, rivers, zo, IT, rv }),
    LL = lines.L;

  // ---- network
  const rank = (e) => LL[e.line].pr * 1e5 + polyLen(e.pts),
    edge = (v) => Math.abs(v.x) > half - 200 || Math.abs(v.z) > half - 200,
    isl = (e) => LL[e.line].isl || islands.some((p) => within(p, e.pts[e.pts.length >> 1]));
  const net = new Net(LL, {
    rank,
    pr: (l) => l.pr * 1e5 + l.len,
    rmin: (l) => ROAD_LIST[l.cls].rmin * (l.cls <= R.AVENUE ? 1.12 : 1.05),
    wetLine: (p) => resample(p, 10).some((q) => land.wet(...q)),
    trunk: (e) => LL[e.line].cls === R.TRUNK,
    hub: (v) => Math.hypot(v.x - sak.x, v.z - sak.z) < 60,
    keepEnd: (e, v, d) => land.wet(v.x + d[0] * 30, v.z + d[1] * 30) === 1 || edge(v),
  });
  const outside = (v) => Math.hypot(v.x + 3600, v.z - 3300) > 4800,
    near = (q) => !!rivers.near(q[0], q[1], 60);
  for (const e of net.E) if (!e.dead && LL[e.line].cls !== R.TRUNK && rivers.along(e.pts) > 130) net.drop(e); // roads do not run between the dikes
  net.clean();
  net.pieces(6000, isl);
  const freed = clearCrossings(net, LL, { okay: outside, wetNear: near });
  net.clean();
  net.smooth();
  for (let k = 0; k < 3; k++) {
    net.renode();
    net.clean();
    net.pieces(6000, isl);
    net.smooth();
  }
  ctx.log('cleaned', JSON.stringify(net.count), 'crossings without a node', net.crossings().length);

  // ---- road graph: classes, names, crossings on two levels, mountain roads, tunnels
  const D = ctx.lu('district.u16');
  nameLines(LL, P.DISTRICTS, (x, z) => D.at(x, z));
  const g = toGraph(net, LL, sections(net, LL, key, busy), H, TREES);
  const over = separate(g, {
    okay: outside,
    wetNear: near,
    ground: (x, z) => land.s(x, z),
    open: (x, z) => !land.hit(x, z) && !land.wet(x, z),
    name: (x, z) => (P.DISTRICTS.find((d) => d.id === D.at(x, z))?.zh || '霁海') + '连络路',
  });
  ctx.log(
    'trunks crossing on two levels',
    over.length,
    'places made free',
    freed,
    over.map((o) => `${o.below ? 'under' : 'over'} ${Math.round(o.x)},${Math.round(o.z)}`).join(' '),
  );

  // ---- what the rules of the net left without a road: fronts of landmarks, gaps in the town, important stations
  const G = index(g),
    open = (x, z) => !land.hit(x, z) && !land.wet(x, z) && !land.flood[land.k(x, z)],
    used = new Set(g.names),
    late = { fronts: 0, stations: 0, gaps: 0 };
  const street = (x, z, ends) => {
      const d = P.DISTRICTS.find((q) => q.id === D.at(x, z))?.zh || '霁海';
      for (const n of ends)
        if (!used.has(d + n)) {
          used.add(d + n);
          return d + n;
        }
      return d + ends[0];
    },
    NEW = ['新路', '北新路', '南新路', '东新路', '西新路', '中新路', '环路', '大新路'];
  const dist = (x, z, r) => {
    let d = 1e9;
    G.query(x - r, z - r, x + r, z + r, (s) => {
      if (!s.e.dead && !s.e.lvl) d = Math.min(d, segDist(x, z, s.a, s.b));
    });
    return d;
  };
  /** Is the ground between two places even enough for a straight road? */
  const even = (p, q) => {
    const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 40),
      y = (i) => land.s(p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n);
    for (let i = 1; i <= n; i++) if (Math.abs(y(i) - y(i - 1)) > 3) return false;
    return true;
  };
  for (const f of fronts) {
    if (dist(f.x, f.z, 90) < 90) continue;
    let e = null;
    for (const off of [0, 25, -25, 50, -50, 75, -75])
      for (const t of [0, 0.12, -0.12, 0.25, -0.25]) {
        const c = Math.cos(t),
          s = Math.sin(t);
        e ||= through(g, G, f.x - f.dz * off, f.z + f.dx * off, f.dx * c - f.dz * s, f.dz * c + f.dx * s, {
          max: 1800,
          open,
          test: even,
          o: { name: street(f.x, f.z, ['公园前街', '参道']) },
        });
      }
    if (e) late.fronts++;
    else ctx.log('no road past', f.id);
  }
  const site = (id, d = 14) => {
    const l = P.LANDMARKS.find((q) => q.id === id);
    return [l.x + Math.sin(l.yaw) * (l.d / 2 + d), l.z + Math.cos(l.yaw) * (l.d / 2 + d)];
  };
  const dam = P.LANDMARKS.find((q) => q.id === 'dam'),
    crest = [dam.x + Math.cos(dam.yaw) * (dam.w / 2 + 8), dam.z - Math.sin(dam.yaw) * (dam.w / 2 + 8)]; // the crown of the dam is part of its model
  for (const t of TUNNELS) {
    const r = longTunnel(g, G, land, t);
    ctx.log(t.name, r ? `tunnel ${r.len} m of ${r.total} m` : 'no place');
  }
  for (const s of await mountainRoads(g, G, land, MOUNTAIN, {
    mountain_temple: site('mountain_temple'),
    observatory: site('observatory'),
    peak_tower: site('peak_tower'),
    dam: crest,
  }))
    ctx.log(s);
  const lone = () =>
    stations().filter(
      (c) =>
        ZONE_LIST[zo.at(c.x, c.z)].urban &&
        !land.wet(c.x, c.z) &&
        !g.nodes.some(
          (v) => v.edges.length > 2 && Math.hypot(v.x - c.x, v.z - c.z) < 245 && v.edges.every((i) => !g.edges[i].lvl),
        ),
    );
  for (let k = 0; k < 2; k++) {
    const far = lone()
      .filter((c) => dist(c.x, c.z, 220) > 200)
      .map((c) => ({ x: c.x + 70, z: c.z + 70 }));
    late.gaps += (
      await mountainRoads(
        g,
        G,
        land,
        gapRoads(g, land, spacing(zo), (x, z) => street(x, z, NEW), far),
        {},
      )
    ).filter((s) => / km /.test(s)).length;
    for (const c of lone()) {
      let e = null;
      for (const off of [60, 100, 140, 20, 180, 220])
        for (let i = 0; i < 24; i++) {
          const a = (i * Math.PI) / 12,
            ux = Math.cos(a),
            uz = Math.sin(a);
          e ||= through(g, G, c.x - uz * off, c.z + ux * off, ux, uz, {
            max: 1500,
            open,
            test: (p, q) =>
              even(p, q) && Math.min(Math.hypot(p[0] - c.x, p[1] - c.z), Math.hypot(q[0] - c.x, q[1] - c.z)) < 240,
            o: { name: street(c.x, c.z, ['驿前街', '驿前路', '驿南街', '驿北街']) },
          });
        }
      if (!e && k) e = squareRoad(g, G, c.x, c.z, { open, o: { name: street(c.x, c.z, ['驿前环路', '驿环路']) } });
      if (e) late.stations++;
      else if (k) ctx.log('no junction near the station', c.name);
    }
  }
  ctx.log('roads added late', JSON.stringify(late));
  const free = (x, z) => !land.hit(x, z),
    sea = (x, z) => !!land.wet(x, z);
  ctx.log('joints repaired', JSON.stringify(repairJoints(g, { wet: sea, open, ground: (x, z) => land.s(x, z) })));
  ctx.log(
    'curves widened',
    ease(g, (x, z) => !!land.wet(x, z)),
    'bends at joints',
    bends(g, (x, z) => !!land.wet(x, z)),
    'joints that became arcs',
    JSON.stringify(wideCurves(g, { wet: sea, open: free })),
    'moved off the water',
    offWater(g, rivers),
  );

  // ---- heights
  const hi = (x, z) =>
      Math.max(0, Math.min(HM.n - 1, Math.round((z + half) / 10))) * HM.n +
      Math.max(0, Math.min(HM.n - 1, Math.round((x + half) / 10))),
    wet = (x, z) => W[hi(x, z)];
  const bound = (x, z, e) => {
    if (e?.x?.bore) {
      const w = wet(x, z);
      return w === 1 ? { hi: H.at(x, z) - 7.6 } : null;
    }
    if (e && (e.lvl || e.st === 'T')) return null;
    const w = wet(x, z),
      q = rivers.near(x, z, 12);
    if (q) {
      const r = q.r.raw[q.i],
        c = Math.hypot(x - q.x, z - q.z),
        fl = Math.max(r.flL ?? 0, r.flR ?? 0),
        wide = r.cs === 'levee' ? r.w / 2 + fl + 22 : r.cs === 'fan' ? r.w / 2 + fl : r.w / 2 + 11;
      if (c < wide || w) return { lo: rivers.deck(q.r, q.i) };
      return null;
    }
    return w ? { lo: (WL[hi(x, z)] || 0) + (w === 1 ? 6.6 : 4) } : null;
  };
  const use = (e) => e.lvl === 0 || !!e.x?.bore,
    res = profiles(g, {
      use,
      ground: (x, z) => land.g(x, z),
      low: (e) => (e.cls === R.MOUNTAIN ? 1.6 : 0),
      bound,
      free: (e) => !!e.x?.bore,
      fix: (v) => !!v.fixed,
      gmax: (e) => (e.x?.bore === 1 ? 0.042 : e.x?.bore && e.cls !== R.MOUNTAIN ? 0.058 : undefined),
    });
  ctx.log('heights', JSON.stringify(res), 'two levels', JSON.stringify(levels(g, over)));
  const between = rivers.flood(land, 16),
    span = (x, z) => wet(x, z) || between[land.k(x, z)]; // no dams between the dikes and across the gravel of a fan: bridges from crown to crown
  splitStructures(g, { H, wet: span, up: 5.8, filter: (e) => e.lvl === 0 && e.cls !== R.MOUNTAIN });
  splitStructures(g, { H, wet, up: 6.5, down: 9, filter: (e) => e.lvl === 0 && e.cls === R.MOUNTAIN });
  for (const e of g.edges)
    if (!e.dead && e.lvl === 0 && e.st === 'T') {
      e.lvl = -1;
      e.x = { ...e.x, bore: 1, noside: 1 };
    }
  g.compact();
  g.meta.lines = LL.length;
  ctx.writeGraph('arterials.skt', g);
  const len = {};
  for (const e of g.edges) {
    const k = ROAD_LIST[e.cls].key;
    len[k] = (len[k] || 0) + g.length(e) / 1000;
  }
  ctx.log(
    g.nodes.length,
    'nodes',
    g.edges.length,
    'edges',
    Object.entries(len)
      .map(([k, v]) => `${k} ${v.toFixed(0)} km`)
      .join(', '),
  );
}
/** Point in polygon. */
function within(p, q) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if (
      p[i][1] > q[1] !== p[j][1] > q[1] &&
      q[0] < ((p[j][0] - p[i][0]) * (q[1] - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]
    )
      c = !c;
  return c;
}
const segDist = (x, z, a, b) => {
  const ex = b[0] - a[0],
    ez = b[1] - a[1],
    t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1)));
  return Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t);
};
