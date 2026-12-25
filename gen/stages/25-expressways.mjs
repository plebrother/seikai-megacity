// Stage 25: expressways. In: mains.skt, rail.json, plan/expressways.js. Out: skeleton.skt = mains plus expressways, ramps, interchanges; extras_tolls.json
// 1. centre lines and long profiles of all routes (gen/lib/expressway-mains.mjs), 2. interchanges: every turn is tried in many shapes, the best that keeps radius, grade and
// clearances is built (ramp-interchange.mjs), 3. street ramps (ramp-street.mjs), 4. everything becomes edges, nodes and gore polygons (expressway-net.mjs).
import { inPoly } from '../../core/geo.js';
import { DISTRICTS } from '../../plan/masterplan.js';
import { EXPRESSWAYS, EXPRESSWAY_LINKS } from '../../plan/expressways.js';
import { makeEnv } from '../lib/expressway-env.mjs';
import { Route, junctions, profile, placeMouths } from '../lib/expressway-mains.mjs';
import { RAMP_W } from '../lib/ramp-path.mjs';
import { Decks, routeDecks } from '../lib/ramp-level.mjs';
import { Builder, tee, cross, narrowEnd } from '../lib/ramp-interchange.mjs';
import { Street, sites } from '../lib/ramp-street.mjs';
import { Net } from '../lib/expressway-net.mjs';
const FAR = 7000; // longest way between two exits, m (docs/reference/roads.json: expressway_ramp_spacing_outer_m, at most 7300)
const PARKING = [
    ['B', '汐湾停车区'],
    ['C2', '环状停车区'],
  ],
  PLAZAS = [
    ['R1', '南名收费站'],
    ['R3', '北陵收费站'],
    ['R5', '常东收费站'],
  ],
  r2 = (v) => Math.round(v * 100) / 100,
  r4 = (v) => Math.round(v * 1e4) / 1e4;
/** Station of a toll plaza: level, straight, in the open, far from ramps, as near as possible to 3 km outside the outer ring (station sr). */
function plaza(r, links, sr) {
  const own = links.filter((l) => l.r === r),
    out = r.def.ends[0] === 'edge' ? -1 : 1;
  let b = null;
  for (let s = 700; s < r.L - 700; s += 50) {
    const a = r.at(s - 60),
      c = r.at(s + 60);
    if ((r.tunnels || []).some(([u, v]) => s > u - 200 && s < v + 200) || own.some((l) => Math.abs(l.s - s) < 420))
      continue;
    const v = Math.abs((s - sr) * out - 3000) / 400 + Math.abs(c.y - a.y) + 200 * Math.abs(a.dx * c.dz - a.dz * c.dx);
    if (!b || v < b.v) b = { v, s };
  }
  return b.s;
}
export async function run(ctx) {
  const g = ctx.readGraph('mains.skt'),
    env = makeEnv(ctx, g, ctx.readJSON('rail.json')),
    routes = [...EXPRESSWAYS, ...EXPRESSWAY_LINKS].map((d) => new Route(d)),
    log = ctx.log;
  for (const r of routes) placeMouths(r, env, log);
  const C2 = routes.find((r) => r.id === 'C2'),
    inner = (p) => inPoly(C2.C, p.x, p.z);
  for (const r of routes) if (/^R/.test(r.id)) r.inner = r.C.map(([x, z]) => inner({ x, z })); // 60 km/h inside the central ring
  const J = junctions(routes),
    order = routes.slice().sort((a, b) => a.def.up - b.def.up),
    solved = new Set();
  for (const r of order) {
    // the upper route stays level over the whole interchange, so that ramps can pass below it on both sides
    const below = J.filter((j) => j.q === r && solved.has(j.p)).map((j) => ({
        s: j.x.sb,
        y: Math.max(...[-35, 0, 35].map((d) => j.p.at(j.x.sa + d).y)),
        w: 245,
      })),
      ends = J.filter((j) => j.rad === r).map((j) => ({
        s: j.end ? r.L - 220 : 220,
        y: j.ring.at(j.x.sr).y + 7.2,
        w: 40,
      })),
      high = J.flatMap((j) =>
        j.tee
          ? [
              [j.rad, j.end ? r.L : 0],
              [j.ring, j.x.sr],
            ]
          : [
              [j.p, j.x.sa],
              [j.q, j.x.sb],
            ],
      )
        .filter(([q]) => q === r)
        .map(([, s]) => ({ s, w: 900 }));
    profile(r, env, { below, ends, high, log });
    solved.add(r);
    if (r.fit.off > 0.12)
      log(
        `${r.id}: profile misses a bound by ${r.fit.off.toFixed(1)} m at`,
        r.C[Math.min(r.fit.at, r.n - 1)].map(Math.round).join(' '),
      );
  }
  const D = new Decks();
  for (const j of J)
    if (j.tee) {
      const r = j.rad;
      r.from ??= {};
      r.to ??= {};
      if (j.end) r.to[1] = r.to[-1] = r.L - 150;
      else r.from[1] = r.from[-1] = 150;
      narrowEnd(r, j.end);
    }
  const D16 = ctx.lu('district.u16'),
    zh = new Map(DISTRICTS.map((d) => [d.id, d.zh])),
    place = (x, z) => zh.get(D16.at(x, z)) || '',
    B = new Builder(env, D, log),
    S = new Street(B, g, env, place, log),
    ground = routes.filter((r) => r.def.ends.includes('land') && S.landing(r, r.def.ends.indexOf('land')));
  for (const r of routes) routeDecks(D, r);
  for (const j of J) j.built = j.tee ? tee(B, j.ring, j.rad, j.x, j.end) : cross(B, j.p, j.q, j.x);
  log('interchanges', J.length, 'ramps', B.ramps.length);

  // ---- the ends in town, parking areas, street ramps (denser inside the central ring)
  const n0 = B.ramps.length,
    gap = (r, a, b) => {
      const u = Math.abs(a - b);
      return r.closed ? Math.min(u, r.L - u) : u;
    };
  for (const r of ground) S.land(r);
  for (const [id, name] of PARKING) {
    const r = routes.find((q) => q.id === id);
    for (const dir of [1, -1]) {
      let q = null;
      for (let k = 0; k < 160 && !q; k++) {
        const s = r.L * 0.5 + (k % 2 ? 1 : -1) * k * 60;
        if (s > 500 && s < r.L - 500 && (id === 'B' || inner(r.at(s)))) q = S.parking(r, dir, s, name);
      }
      log(name, dir, q ? 'at ' + q.F[0].map(Math.round).join(' ') : 'found no place ' + S.miss());
    }
  }
  for (const r of routes) {
    const L = sites(r, g, env),
      took = [],
      half = [];
    for (const [want, small, turn] of [
      [4, false, true],
      [2, false, true],
      [2, true, true],
      [2, false, false],
      [2, true, false],
    ])
      for (const q of L) {
        const d = inner(r.at(q.s)) ? 950 : 1900;
        if (!took.some((t) => gap(r, t, q.s) < d) && S.site(r, q.s, q.under, want, small, turn)) {
          took.push(q.s);
          if (S.one) half.push([q.s, S.one]);
        }
      }
    // a place that serves one carriageway only: the other one gets its ramps at the next road where they fit, so that nobody has to go on to the end of the route to come back
    let whole = 0;
    for (const [s, dir] of half)
      for (const q of L.filter(
        (q) => gap(r, s, q.s) < 2600 && !took.some((t) => t !== s && gap(r, t, q.s) < (inner(r.at(q.s)) ? 950 : 1900)),
      ).sort((a, b) => gap(r, s, a.s) - gap(r, s, b.s)))
        if (S.site(r, q.s, q.under, 2, false, false, -dir) || S.site(r, q.s, q.under, 2, true, false, -dir)) {
          took.push(q.s);
          whole++;
          break;
        }
    if (half.length)
      log(r.id, 'places with ramps of one carriageway', half.length, 'completed at the next road', whole);
    // nobody has to drive further than FAR from one exit to the next: in a longer gap the carriageway gets an exit and an entry at the road next to its middle where they fit, nearer to the next place than elsewhere
    for (const dir of [1, -1]) {
      const X = B.links
        .filter((l) => l.r === r && l.dir === dir && l.off)
        .map((l) => l.s)
        .sort((a, b) => a - b);
      for (let i = 1; i < X.length; i++) {
        const a = X[i - 1],
          b = X[i],
          m = (a + b) / 2;
        if (b - a <= FAR) continue;
        const q = L.filter((q) => q.s > a + 900 && q.s < b - 900 && !took.some((t) => Math.abs(t - q.s) < 900))
          .sort((p, q) => Math.abs(p.s - m) - Math.abs(q.s - m))
          .find((q) => S.site(r, q.s, q.under, 2, false, false, dir) || S.site(r, q.s, q.under, 2, true, false, dir));
        if (q) took.push(q.s);
        log(
          r.id,
          'gap of',
          Math.round(b - a),
          'm between two exits at',
          Math.round(r.at(m).x),
          Math.round(r.at(m).z),
          q ? 'closed' : 'stays: no road takes the ramps',
        );
      }
    }
    log(r.id, 'street access at', took.length, 'of', L.length, 'places');
  }
  log('ramps', B.ramps.length, 'of them to streets', B.ramps.slice(n0).filter((q) => q.street).length);

  const net = new Net(g, env, log);
  for (const r of routes) {
    const cuts = [
      ...Object.values(r.from || {}),
      ...Object.values(r.to || {}),
      ...(r.narrow || []).flatMap(([a, b]) => [a, b]).filter((s) => s > 1 && s < r.L - 1),
    ];
    net.layout(
      r,
      B.links.filter((l) => l.r === r),
      [...new Set(cuts)],
    );
    net.route(r);
    for (const [a, b] of r.narrow || [])
      for (const dir of [1, -1])
        if (a > 1) net.narrowing(r, dir, a, 1);
        else net.narrowing(r, dir, b, -1);
  }
  for (const q of B.ramps) net.ramp(q);
  log('roads on bridges over cuttings', net.overpasses());

  // ---- toll gates: on every on-ramp behind its foot, and across the carriageways of three radial routes outside the outer ring
  const tolls = B.ramps
    .filter((q) => q.street && !q.street.off)
    .map((q) => {
      const i = Math.min(q.F.length - 2, Math.round(26 / q.h)),
        a = q.F[i - 1],
        b = q.F[i + 1];
      return {
        x: r2(q.F[i][0]),
        z: r2(q.F[i][1]),
        y: r2(q.y[i]),
        yaw: r4(Math.atan2(b[0] - a[0], b[1] - a[1])),
        lanes: 1,
        w: RAMP_W,
        name: q.name.replace('入口', '收费站'),
      };
    });
  for (const [id, name] of PLAZAS) {
    const r = routes.find((q) => q.id === id),
      s = plaza(r, B.links, J.find((j) => j.q === r && j.p.id === 'C3').x.sb);
    for (const dir of [1, -1]) {
      const q = r.car(s, dir);
      tolls.push({
        x: r2(q.x),
        z: r2(q.z),
        y: r2(q.y),
        yaw: r4(Math.atan2(q.dx, q.dz)),
        lanes: r.lanesAt(s),
        w: r.wAt(s),
        main: 1,
        name,
      });
    }
  }
  ctx.writeExtras('tolls', tolls);
  ctx.writeExtras(
    'parkareas',
    B.ramps
      .filter((q) => q.park)
      .map((q) => {
        const s = (q.wide[0] + q.wide[1]) / 2,
          i = Math.round(s / q.h),
          a = q.F[i - 1],
          b = q.F[i + 1];
        return {
          x: r2(q.F[i][0]),
          z: r2(q.F[i][1]),
          y: r2(q.y[i]),
          yaw: r4(Math.atan2(b[0] - a[0], b[1] - a[1])),
          len: q.wide[1] - q.wide[0],
          w: q.wide[2],
          name: q.name,
        };
      }),
  );
  g.compact();
  ctx.writeGraph('skeleton.skt', g);
  ctx.log('expressway edges', g.edges.filter((e) => e.cls < 2).length, 'polygons', net.gores);
}
