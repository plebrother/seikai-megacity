// Stage 40: fills the superblocks between the main roads with streets. In: skeleton.skt, out: net_raw.skt, superblocks.json
// Every superblock gets the street pattern of its district (gen/streets/<pat>.mjs, run in worker threads by gen/lib/street-kernel.mjs).
import { clearTrack, stationPaths } from '../lib/rail-shut.mjs';
import { ROADS as R, ZONE_LIST, NODE_KIND as K, NODE_CTRL as C, WORLD, HM } from '../../core/constants.js';
import { facesOf } from '../../core/planar.js';
import { region } from '../../core/polybool.js';
import { bbox, polyLen, pointAt, closestOnLine, inPoly, area, SpatialGrid, dist2 } from '../../core/geo.js';
import { cut3 } from '../../core/ribbon.js';
import { hashN } from '../../core/rng.js';
import { parallel, sharedCopy } from '../lib/parallel.mjs';
import { wideWater, narrowWater, reserved, touches } from '../lib/waterpoly.mjs';
import { railStrips, wayStrips, trackIndex, crossRanges, railHalf } from '../lib/strips.mjs';
import { kindOf } from '../../src/layers/rail-geom.js';
import { segInt } from '../../core/geo.js';
import { landKeys, patternOf, splitLand } from '../lib/land-split.mjs';
import { openOneWays, widenAccess } from '../lib/street-flow.mjs';
import { evenNames, partNames } from '../lib/road-names.mjs';
import { moveStart } from '../lib/street-bend.mjs';
import { carLinks, joinCrossings, dropTwins, barrier } from '../lib/street-links.mjs';
import * as P from '../../plan/masterplan.js';

// distance of side street gates along main roads: by zone, times a factor by road class
const GATE = {
  CBD: 105,
  COMMERCIAL: 78,
  MIXED: 92,
  RES_HIGH: 130,
  RES_MID: 105,
  RES_LOW: 108,
  DANCHI: 170,
  OLDTOWN: 80,
  POOR: 85,
  INDUSTRIAL: 260,
  PORT: 300,
  CIVIC: 150,
  HILLSIDE: 105,
  VERTICAL: 82,
  WATERFRONT: 120,
  SUBURB: 125,
  RESORT: 170,
  HERITAGE: 100,
  TECH: 170,
  FARM: 380,
};
const GK = {
  [R.TRUNK]: 1.45,
  [R.BOULEVARD]: 1.15,
  [R.AVENUE]: 1,
  [R.COLLECTOR]: 0.9,
  [R.INDUSTRIAL]: 1,
  [R.MOUNTAIN]: 0.8,
};
const MAIN = (e) => !e.dead && e.lvl === 0 && e.cls >= R.TRUNK && e.st !== 'T' && e.st !== 'V';

export async function run(ctx) {
  const g = ctx.readGraph('skeleton.skt'),
    rv = ctx.readJSON('rivers.json'),
    zo = ctx.lu(),
    it = ctx.lu('intensity.u8'),
    D = ctx.lu('district.u16'),
    dist = new Map(P.DISTRICTS.map((d) => [d.id, d])),
    B = 23950,
    G = ctx.region;
  const near = (x, z, d = 900) => !G || (x > G.x0 - d && x < G.x1 + d && z > G.z0 - d && z < G.z1 + d),
    sign = () => {
      let s = 0;
      for (const e of g.edges)
        for (const p of e.pts) s = (s * 31 + Math.round(p[0] * 10) + Math.round(p[2] * 10) * 7) % 2147483629;
      return [g.nodes.length, g.edges.length, s, P.DISTRICTS.length].join('/');
    };
  let old = null;
  if (G && ctx.has('superjobs.json')) {
    old = ctx.readJSON('superjobs.json');
    if (old.sign !== sign()) {
      ctx.log('superjobs.json belongs to other main roads: superblocks are made again');
      old = null;
    }
  }
  // ---- faces between the main roads. The map border is a ring of its own
  const N = g.nodes.map((n) => ({ x: n.x, z: n.z })),
    E = g.edges.map((e) =>
      MAIN(e) ? { a: e.a, b: e.b, pts: e.pts.map((p) => [p[0], p[2]]) } : { a: e.a, b: e.b, dead: true, pts: [] },
    ),
    q0 = N.length,
    bd = [
      [-B, -B],
      [B, -B],
      [B, B],
      [-B, B],
    ];
  for (const p of bd) N.push({ x: p[0], z: p[1] });
  for (let i = 0; i < 4; i++) E.push({ a: q0 + i, b: q0 + ((i + 1) % 4), pts: [bd[i], bd[(i + 1) % 4]] });
  const F = old ? [] : facesOf({ nodes: N, edges: E }),
    LK = old ? null : landKeys(zo, D, dist),
    deg = N.map(() => 0);
  for (const e of E)
    if (!e.dead) {
      deg[e.a]++;
      deg[e.b]++;
    }
  const rail = ctx.has('rail.json') ? ctx.readJSON('rail.json') : { lines: [] },
    H0 = ctx.height('terrain_raw.f32'),
    strips = [...railStrips(rail, H0), ...wayStrips(g, H0)].filter(
      (s) => !old || (s.b.x1 > G.x0 - 900 && s.b.x0 < G.x1 + 900 && s.b.z1 > G.z0 - 900 && s.b.z0 < G.z1 + 900),
    );
  const water = wideWater(rv),
    canals = narrowWater(rv),
    res = reserved(),
    seen = new Set();
  for (const f of F) for (const s of [...f.sides, ...f.holes.flatMap((h) => h.sides)]) seen.add(s.e);
  const spurs = E.map((e, i) => i).filter((i) => !E[i].dead && !seen.has(i));

  // ---- superblocks: faces minus wide water, parks and landmark pads
  let jobs = [];
  const gc = new Map();
  const SB = {};
  let skipped = 0,
    cut = 0,
    parts = 0,
    extra = 3000;
  for (const f of F) {
    const b = bbox(f.poly);
    const loops = [{ pts: f.poly, set: 0, src: (i) => ({ e: f.sides[f.idx[i]].e }) }];
    for (const h of f.holes) {
      const ix = [];
      h.sides.forEach((s) => {
        const n = E[s.e].pts.length - 1;
        for (let k = 0; k < n; k++) ix.push(s.e);
      });
      loops.push({ pts: h.poly, set: 0, src: (i) => ({ e: ix[i] }) });
    }
    for (const w of water)
      if (touches(w.b, b)) loops.push({ pts: w.pts, set: 1, src: () => ({ t: 'water', id: w.id }) });
    for (const w of res) if (touches(w.b, b)) loops.push({ pts: w.pts, set: 2, src: () => ({ t: w.kind, id: w.id }) });
    for (const w of strips)
      if (touches(w.b, b)) loops.push({ pts: w.pts, set: 3, src: () => ({ t: w.kind, id: w.id }) });
    for (const r of region(loops, (w) => w[0] > 0 && !(w[1] > 0) && !(w[2] > 0) && !(w[3] > 0), { minArea: 2500 })) {
      const per = polyLen([...r.poly, r.poly[0]]),
        A = area(r.poly) - r.holes.reduce((s, h) => s + area(h), 0);
      if (A / per < 11) {
        skipped++;
        continue;
      }
      const id = jobs.length + skipped + cut - parts + 1,
        S = A > 6e5 ? splitLand(r, LK) : null;
      if (S?.length) {
        cut++;
        parts += S.length;
        for (const q of S) superblock(q, q.A, extra++, q.pat);
      } else superblock(r, A, id);
    }
  }
  /** the stretches of a main road that run through a part of the land, 25 m or longer: a road that ends inside a superblock can cross several of its parts */
  function within(p, r) {
    const inn = (q) => inPoly(r.poly, q[0], q[1]) && !r.holes.some((h) => inPoly(h, q[0], q[1])),
      mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
      edge = (a, b, on) => {
        let lo = 0,
          hi = 1;
        for (let k = 0; k < 9; k++) {
          const m = (lo + hi) / 2;
          if (inn(mix(a, b, m)) === on) lo = m;
          else hi = m;
        }
        return mix(a, b, (lo + hi) / 2);
      },
      o = [];
    let run = inn(p[0]) ? [p[0]] : null,
      was = !!run;
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1],
        b = p[i],
        n = Math.max(1, Math.ceil(dist2(a, b) / 6));
      let c = a;
      for (let k = 1; k <= n; k++) {
        const q = k === n ? b : mix(a, b, k / n),
          on = inn(q);
        if (on !== was) {
          const e = edge(c, q, was);
          if (was) {
            run.push(e);
            o.push(run);
            run = null;
          } else run = [e];
          was = on;
        }
        if (on && k === n) run.push(q);
        c = q;
      }
    }
    if (run) o.push(run);
    return o.filter((q) => q.length > 1 && polyLen(q) > 25);
  }
  function superblock(r, A, id, own = null) {
    const bb = bbox(r.poly),
      st = Math.max(20, Math.sqrt((bb.x1 - bb.x0) * (bb.z1 - bb.z0)) / 45),
      cnt = new Map(),
      zc = new Map();
    let n = 0,
      ur = 0,
      si = 0;
    for (let z = bb.z0 + st / 2; z < bb.z1; z += st)
      for (let x = bb.x0 + st / 2; x < bb.x1; x += st) {
        if (!inPoly(r.poly, x, z) || r.holes.some((h) => inPoly(h, x, z))) continue;
        n++;
        const zn = ZONE_LIST[zo.at(x, z)],
          d = D.at(x, z),
          farm = zn.key === 'FARM';
        if ((!zn.urban && !farm) || (own && patternOf(zn.key, dist.get(d)) !== own)) continue;
        ur++;
        si += it.at(x, z) / 255;
        cnt.set(d, (cnt.get(d) || 0) + 1);
        zc.set(zn.key, (zc.get(zn.key) || 0) + 1);
      }
    if (!ur || (ur / n < 0.02 && !own) || ur * st * st < 6000) {
      skipped++;
      return;
    }
    const top = (m) => [...m].sort((a, b) => b[1] - a[1])[0][0],
      d = dist.get(top(cnt)) || P.DISTRICTS[0],
      zone = top(zc),
      pat = own || patternOf(zone, d);
    const sides = [];
    for (const [poly, src] of [[r.poly, r.src], ...r.holes.map((h, i) => [h, r.holeSrc[i]])]) {
      const m = poly.length,
        same = (a, b) => a.e === b.e && a.t === b.t && a.id === b.id;
      let k0 = 0;
      while (k0 < m && same(src[k0], src[(k0 + m - 1) % m])) k0++;
      if (k0 === m) k0 = 0;
      let cur = null;
      for (let k = 0; k < m; k++) {
        const i = (k0 + k) % m,
          L = src[i];
        if (!cur || !same(cur.L, L)) {
          cur = { L, pts: [poly[i]] };
          sides.push(cur);
        }
        cur.pts.push(poly[(i + 1) % m]);
      }
    }
    const box = { x0: bb.x0, z0: bb.z0, x1: bb.x1, z1: bb.z1 };
    jobs.push({
      id,
      pat,
      d,
      zone,
      int: si / ur,
      area: A,
      poly: r.poly,
      holes: r.holes,
      allow: zone === 'FARM' ? ['FARM'] : [],
      sides: sides.map((s) => side(s.L, s.pts)),
      inner: spurs
        .filter((i) => touches((SB[i] ||= bbox(E[i].pts)), box, 0))
        .flatMap((i) => within(E[i].pts, r).map((p) => side({ e: i }, p))),
      canals: canals
        .filter((c) => touches(bbox(c.pts), box, 40))
        .map((c) => ({
          id: c.id,
          kind: c.kind,
          half: c.half,
          pts: c.pts.filter((p, i) =>
            c.pts
              .slice(Math.max(0, i - 2), i + 3)
              .some((q) => q[0] > bb.x0 - 60 && q[0] < bb.x1 + 60 && q[1] > bb.z0 - 60 && q[1] < bb.z1 + 60),
          ),
        }))
        .filter((c) => c.pts.length > 1),
    });
    const J = jobs[jobs.length - 1];
    J.gates = [...J.sides, ...J.inner].flatMap((s, i) =>
      (i < J.sides.length ? s.gates || [] : (s.gates || []).flatMap((q) => [q, { ...q, dx: -q.dx, dz: -q.dz }]))
        .filter((q) => inPoly(r.poly, q.x + q.dx * 3, q.z + q.dz * 3))
        .map((q) => ({ ...q, side: i })),
    );
    for (const s of [...J.sides, ...J.inner]) delete s.gates;
  }
  /** one piece of outline: a main road (with gates) or a barrier */
  function side(L, pts) {
    if (L.t === 'land') return { t: 'land', id: L.pat, edge: L.edge, pts };
    if (L.e === undefined) return { t: L.t, id: L.id, pts };
    if (L.e >= g.edges.length) return { t: 'border', pts };
    const e = g.edges[L.e],
      open = e.st === 'G' && !e.x?.noside,
      end = (p) => {
        for (const i of [e.a, e.b])
          if (Math.hypot(N[i].x - p[0], N[i].z - p[1]) < 1)
            return deg[i] > 2 ? 30 + e.w * 0.35 : open && g.nodes[i].edges.some((k) => g.edges[k].st !== 'G') ? 20 : 6;
        return 14;
      };
    const s = { t: 'road', e: L.e, cls: e.cls, w: e.w, open, pts, c0: end(pts[0]), c1: end(pts[pts.length - 1]) };
    if (open)
      s.gates = gatesOf(L.e)
        .map(([x, z, k]) => {
          const q = closestOnLine(pts, x, z);
          if (q.d > 0.5) return null;
          const a = pts[q.i],
            b = pts[q.i + 1],
            l = dist2(a, b) || 1;
          return { x, z, dx: -(b[1] - a[1]) / l, dz: (b[0] - a[0]) / l, cls: k };
        })
        .filter(Boolean);
    return s;
  }
  function gatesOf(i) {
    let r = gc.get(i);
    if (r) return r;
    const e = g.edges[i],
      p = E[i].pts,
      L = polyLen(p),
      end = (n) => (deg[n] > 2 ? 34 + e.w * 0.35 : 12),
      a = end(e.a),
      b = end(e.b),
      m = pointAt(p, L / 2),
      sp = (GATE[ZONE_LIST[zo.at(m.x, m.z)].key] ?? 160) * (GK[e.cls] ?? 1),
      n = Math.max(1, Math.round(L / sp));
    r = [];
    for (let k = 1; k < n; k++) {
      const s = (L * k) / n;
      if (s < a || s > L - b) continue;
      const q = pointAt(p, s);
      r.push([q.x, q.z, (k + hashN(i, 3)) % 3 === 0 ? R.COLLECTOR : R.STREET]);
    }
    gc.set(i, r);
    return r;
  }
  if (old) {
    jobs = old.jobs
      .map((j) => ({ ...j, d: dist.get(j.d) || P.DISTRICTS[0] }))
      .filter((j) => {
        const b = bbox(j.poly);
        return (
          ctx.inRegion(b.x0, b.z0, b.x1, b.z1) &&
          (j.area < 1.5e6 ||
            [[0.5, 0.5], ...Array.from({ length: 81 }, (_, i) => [(i % 9) / 8, ((i / 9) | 0) / 8])].some(([u, v]) =>
              inPoly(j.poly, G.x0 + (G.x1 - G.x0) * u, G.z0 + (G.z1 - G.z0) * v),
            ))
        );
      });
    ctx.log('superblocks of the last full run in this region', jobs.length);
  } else {
    ctx.log('faces', F.length, 'superblocks', jobs.length, 'skipped', skipped, 'cut by land use', cut, 'into', parts);
    if (!G) ctx.writeJSON('superjobs.json', { sign: sign(), jobs: jobs.map((j) => ({ ...j, d: j.d.id })) });
    else
      jobs = jobs.filter((j) => {
        const b = bbox(j.poly);
        return ctx.inRegion(b.x0, b.z0, b.x1, b.z1);
      });
  }
  if (G) for (const e of g.edges) if (!e.pts.some((p) => near(p[0], p[2]))) e.dead = true;

  // ---- patterns, in parallel
  const T = sharedCopy(ctx.readArr('terrain_raw.f32')),
    W = sharedCopy(ctx.readArr('water_mask.u8')),
    files = Object.fromEntries(['rail.json', 'relief.json'].filter(ctx.has).map((n) => [n, ctx.path(n)])),
    shared = { T, W, Z: sharedCopy(zo.d), I: sharedCopy(it.d), files },
    order = jobs.slice().sort((a, b) => b.area - a.area),
    out = await parallel(new URL('../lib/street-kernel.mjs', import.meta.url), order, { shared });
  const errs = out.filter((o) => o.err);
  for (const o of errs.slice(0, 5)) ctx.log('PATTERN ERROR', o.err);
  if (errs.length) ctx.log('superblocks with pattern errors:', errs.length);
  ctx.log('patterns done');
  if (G)
    for (const o of out) {
      const w = o.nodes.map((n) => near(n.x, n.z));
      o.edges = o.edges.filter((e) => w[e.a] || w[e.b]);
      const on = new Set(o.edges.flatMap((e) => [e.a, e.b]));
      o.nodes = o.nodes.map((n, i) =>
        n.ring !== undefined && (!on.has(i) || g.edges[n.ring].dead)
          ? { x: n.x, z: n.z, off: !on.has(i) }
          : on.has(i)
            ? n
            : { ...n, off: true },
      );
    }

  // ---- merge: both sides of a main road share their crossings
  const hits = new Map(),
    ref = new Map();
  out.forEach((o, i) => {
    const w = o.nodes.map(() => 0);
    for (const e of o.edges) {
      w[e.a] = Math.max(w[e.a], 20 - e.cls);
      w[e.b] = Math.max(w[e.b], 20 - e.cls);
    }
    o.nodes.forEach((n, k) => {
      if (n.ring === undefined) return;
      const s = closestOnLine(E[n.ring].pts, n.x, n.z).s;
      (hits.get(n.ring) || hits.set(n.ring, []).get(n.ring)).push({ s, w: w[k], o: i, k });
    });
  });
  for (const [ei, l] of hits) {
    l.sort((a, b) => a.s - b.s);
    const cl = [];
    for (const h of l) {
      const c = cl[cl.length - 1];
      if (c && h.s - c.s1 < 20 && h.s - c.s0 < 34) {
        c.s1 = h.s;
        c.h.push(h);
      } else cl.push({ s0: h.s, s1: h.s, h: [h] });
    }
    const e = g.edges[ei],
      len = g.length(e),
      P2 = [];
    let prev = g.nodes[e.a],
      ps = 0;
    for (const c of cl) {
      const best = c.h.reduce((a, b) => (b.w > a.w ? b : a)),
        s = Math.max(ps + 4, Math.min(len - 4, best.s));
      if (s <= ps + 3.9) {
        for (const h of c.h) ref.set(h.o + '/' + h.k, prev);
        continue;
      }
      const pc = cut3(e.pts, ps, s),
        q = pc[pc.length - 1],
        n = g.addNode(q[0], q[2], q[1], K.JUNCTION);
      P2.push([prev, n, pc]);
      for (const h of c.h) ref.set(h.o + '/' + h.k, n);
      prev = n;
      ps = s;
    }
    P2.push([prev, g.nodes[e.b], cut3(e.pts, ps, len)]);
    g.removeEdge(e);
    const o = { ...e };
    delete o.dead;
    for (const [a, b, p] of P2) g.addEdge(a, b, e.cls, p, { ...o, ta: 0, tb: 0 });
  }
  let km = 0;
  const names = new Map(),
    sfx = ['番街', '条通', '丁目通', '号路'];
  out.forEach((o, i) => {
    const J = order[i],
      nm = o.nodes.map(
        (n, k) => (n.off ? null : ref.get(i + '/' + k)) || g.addNode(n.x, n.z, 0, n.round ? K.ROUNDABOUT : K.JUNCTION),
      ),
      lines = new Map(),
      len = new Map();
    for (const e of o.edges) len.set(e.line, (len.get(e.line) || 0) + polyLen(e.pts));
    for (const e of o.edges) {
      const A = nm[e.a],
        Bn = nm[e.b];
      if (A === Bn) continue;
      let p = moveStart(e.pts, A.x, A.z).reverse();
      p = moveStart(p, Bn.x, Bn.z)
        .reverse()
        .map((q) => [q[0], 0, q[1]]);
      let name = e.o.name;
      if (!name && e.cls <= R.STREET && len.get(e.line) > 260) {
        name = lines.get(e.line);
        if (!name) {
          const k = (names.get(J.d.id) || 0) + 1;
          names.set(J.d.id, k);
          name = J.d.zh + k + sfx[J.d.id % 4];
          lines.set(e.line, name);
        }
      }
      g.addEdge(A, Bn, e.cls, p, { ...e.o, name, dist: J.d.id });
      km += polyLen(e.pts) / 1000;
    }
  });
  const shut = barrier(strips);
  ctx.log('streets joined across borders of land', stitch(g, jobs, shut));
  // a tile cell draws the roads whose middle it holds: long ground roads are cut into pieces of 130 to 260 m with plain joints
  {
    let cuts = 0;
    for (const e0 of g.edges.slice()) {
      if (e0.dead || e0.st !== 'G' || e0.lvl !== 0) continue;
      const L = g.length(e0),
        n = Math.ceil(L / 260);
      if (n < 2) continue;
      let e = e0;
      for (let i = 1; i < n; i++) {
        const r = g.splitEdge(e, L / n);
        r.node.kind = K.JOINT;
        e = r.e2;
        cuts++;
      }
    }
    ctx.log('joints in long roads', cuts);
  }
  g.compact();
  const lc = levelCrossings(g, rail, zo, ctx),
    ct = clearTrack(g, rail, H0);
  ctx.log(
    'streets in the track bed: closed',
    ct.closed,
    'moved',
    ct.moved,
    'shortened',
    ct.shortened,
    ct.at.slice(0, 5).join(' | '),
  );
  if (ctx.has('extras_stations.json')) {
    const W0 = ctx.readArr('water_mask.u8');
    ctx.log(
      'footpaths to stations',
      stationPaths(
        g,
        rail,
        ctx.readJSON('extras_stations.json').filter((s) => ctx.inRegion(s.x - 200, s.z - 200, s.x + 200, s.z + 200)),
        H0,
        (x, z) => W0[Math.round((z + 24000) / 10) * HM.n + Math.round((x + 24000) / 10)] > 0,
      ).join(', '),
    );
  }
  ctx.log('land strips of rail and expressways', strips.length, 'level crossings', JSON.stringify(lc));
  {
    const wet = (x, z) =>
      W[
        Math.max(0, Math.min(HM.n - 1, Math.round((z + 24000) / 10))) * HM.n +
          Math.max(0, Math.min(HM.n - 1, Math.round((x + 24000) / 10)))
      ] > 0;
    g.compact();
    ctx.log('streets across other streets that got a junction', joinCrossings(g));
    g.compact();
    ctx.log(
      'quarters without a street for cars',
      JSON.stringify(
        carLinks(g, {
          shut,
          h: (x, z) => H0.at(x, z),
          zone: (x, z) => zo.at(x, z),
          water: wet,
          rail: trackIndex(rail),
          part: !!G,
        }),
      ),
    );
    ctx.log('streets on top of another one between the same junctions', dropTwins(g));
  }
  g.compact();
  for (const n of g.nodes)
    if (n.kind <= K.END)
      n.kind =
        n.edges.length === 1 ? K.END : n.edges.length > 2 ? K.JUNCTION : n.kind === K.JOINT ? K.JOINT : K.JUNCTION;
  ctx.log(
    'scramble crossings',
    control(g, zo, it, rail),
    'roundabouts',
    g.nodes.filter((n) => n.kind === K.ROUNDABOUT).length,
  );
  ctx.log(
    'one-way streets opened in both directions, because no car could get in or out:',
    openOneWays(g, 5) /* below 5 m two cars cannot pass, and the traffic system leaves such streets out */,
  );
  ctx.log('quarters behind narrow lanes only: lanes widened to 5 m', JSON.stringify(widenAccess(g)));
  ctx.log(
    'main roads: names that changed between two junctions',
    evenNames(g),
    'roads with the name of another one far away',
    G ? 0 : partNames(g),
  );
  ctx.writeGraph('net_raw.skt', g);
  ctx.writeJSON(
    'superblocks.json',
    order.map((j, i) => ({
      id: j.id,
      pat: j.pat,
      d: j.d.id,
      zone: j.zone,
      int: +j.int.toFixed(3),
      poly: j.poly.map((p) => [+p[0].toFixed(2), +p[1].toFixed(2)]),
      holes: j.holes.map((h) => h.map((p) => [+p[0].toFixed(2), +p[1].toFixed(2)])),
      areas: out[i].areas,
    })),
  );
  ctx.log('streets', km.toFixed(0), 'km; network', g.nodes.length, 'nodes', g.edges.length, 'edges');
}

/** Streets that end at the border between two parts of a superblock go on to the next street behind it. Expressways, ramps, bridges and roads without houses stop them. */
function stitch(g, jobs, barred) {
  const shut = (e) => e.cls < R.TRUNK || e.st !== 'G' || e.x?.foot || e.x?.noside,
    shutEnd = (n) => n.edges.some((i) => shut(g.edges[i]));
  const LG = new SpatialGrid(60),
    SG = new SpatialGrid(60);
  let made = 0;
  for (const j of jobs)
    for (const s of j.sides)
      if (s.t === 'land' && s.id !== 'none')
        for (let i = 1; i < s.pts.length; i++) {
          const a = s.pts[i - 1],
            b = s.pts[i];
          LG.insert({ a, b }, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]));
        }
  const put = (e) => {
    let s = 0;
    for (let k = 1; k < e.pts.length; k++) {
      const a = e.pts[k - 1],
        b = e.pts[k],
        l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      SG.insert(
        { e, a: [a[0], a[2]], b: [b[0], b[2]], s, l },
        Math.min(a[0], b[0]),
        Math.min(a[2], b[2]),
        Math.max(a[0], b[0]),
        Math.max(a[2], b[2]),
      );
      s += l;
    }
  };
  for (const e of g.edges) if (!e.dead && e.lvl === 0) put(e);
  const at = (x, z, r) => {
    let d = r;
    LG.query(x - r, z - r, x + r, z + r, (t) => {
      d = Math.min(d, closestOnLine([t.a, t.b], x, z).d);
    });
    return d < r;
  };
  // first the ends that face each other
  const EG = new SpatialGrid(60),
    ends = [],
    cuts = (A, B, own) => {
      let hit = false;
      SG.query(Math.min(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[0], B[0]), Math.max(A[1], B[1]), (h) => {
        if (!hit && !h.e.dead && !own.includes(h.e) && segInt(A, B, h.a, h.b)) hit = true;
      });
      return hit;
    };
  for (const n of g.nodes) {
    if (n.edges.length !== 1) continue;
    const e = g.edges[n.edges[0]];
    if (e.dead || !(e.dist > 0) || e.st !== 'G' || !at(n.x, n.z, 26)) continue;
    const p = e.a === n.id ? e.pts : e.pts.slice().reverse(),
      q = p[Math.min(p.length - 1, 1)],
      l = Math.hypot(n.x - q[0], n.z - q[2]) || 1,
      o = { n, e, dx: (n.x - q[0]) / l, dz: (n.z - q[2]) / l };
    ends.push(o);
    EG.insert(o, n.x, n.z, n.x, n.z);
  }
  const pairs = [];
  for (const o of ends)
    EG.query(o.n.x - 34, o.n.z - 34, o.n.x + 34, o.n.z + 34, (q) => {
      if (q.n.id <= o.n.id || q.e === o.e) return;
      const vx = q.n.x - o.n.x,
        vz = q.n.z - o.n.z,
        l = Math.hypot(vx, vz);
      if (l > 34 || l < 0.5) return;
      const c1 = (vx * o.dx + vz * o.dz) / l,
        c2 = -(vx * q.dx + vz * q.dz) / l;
      if (l > 6 && (c1 < 0.7 || c2 < 0.7)) return;
      if (l <= 6 && o.dx * q.dx + o.dz * q.dz > -0.3) return;
      pairs.push([l * (3 - Math.max(0, c1) - Math.max(0, c2)), o, q, l]);
    });
  pairs.sort((a, b) => a[0] - b[0] || a[1].n.id - b[1].n.id);
  const done = new Set();
  let faced = 0;
  for (const [, o, q, l] of pairs) {
    if (
      done.has(o) ||
      done.has(q) ||
      cuts([o.n.x, o.n.z], [q.n.x, q.n.z], [o.e, q.e]) ||
      barred([o.n.x, o.n.z], [q.n.x, q.n.z])
    )
      continue;
    done.add(o);
    done.add(q);
    const w = o.e.cls >= q.e.cls ? o.e : q.e;
    faced++;
    if (l < 8) {
      const p = q.e.pts,
        k = q.e.a === q.n.id ? 0 : p.length - 1;
      p[k] = [o.n.x, p[k][1], o.n.z];
      if (k) q.e.b = o.n.id;
      else q.e.a = o.n.id;
      q.n.edges = [];
      o.n.edges.push(q.e.id);
      o.n.kind = K.JOINT;
      put(q.e);
      continue;
    } // the second street simply goes on to the first
    const { dead, id, a, b, pts, ta, tb, ...x } = w;
    void dead;
    void id;
    void a;
    void b;
    void pts;
    void ta;
    void tb;
    put(
      g.addEdge(
        o.n,
        q.n,
        w.cls,
        [
          [o.n.x, 0, o.n.z],
          [q.n.x, 0, q.n.z],
        ],
        { ...x, ta: 0, tb: 0 },
      ),
    );
  }
  made += faced;
  for (const n of g.nodes.slice()) {
    if (n.edges.length !== 1) continue;
    const e = g.edges[n.edges[0]];
    if (e.dead || !(e.dist > 0) || e.st !== 'G' || !at(n.x, n.z, 26)) continue;
    const p = e.a === n.id ? e.pts : e.pts.slice().reverse(),
      q = p[Math.min(p.length - 1, 1)],
      l = Math.hypot(n.x - q[0], n.z - q[2]) || 1,
      dx = (n.x - q[0]) / l,
      dz = (n.z - q[2]) / l;
    let best = null;
    for (const t of [0, 0.35, -0.35, 0.7, -0.7]) {
      const c = Math.cos(t),
        s = Math.sin(t),
        ux = dx * c - dz * s,
        uz = dx * s + dz * c,
        A = [n.x + ux * 0.5, n.z + uz * 0.5],
        B = [n.x + ux * 48, n.z + uz * 48];
      let hit = null;
      SG.query(Math.min(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[0], B[0]), Math.max(A[1], B[1]), (h) => {
        if (h.e.dead || h.e === e) return;
        const r = segInt(A, B, h.a, h.b);
        if (!r) return;
        const sin = Math.abs(((h.b[0] - h.a[0]) * uz - (h.b[1] - h.a[1]) * ux) / (h.l || 1)),
          v = r.t * 48 * (1 + Math.abs(t) * 0.6);
        if ((sin > 0.55 || shut(h.e)) && (!hit || v < hit.v)) hit = { v, e: h.e, s: h.s + h.l * r.u };
      });
      if (hit && !shut(hit.e) && (!best || hit.v < best.v)) best = hit;
    }
    if (!best || best.v < 1.5) continue;
    const L = g.length(best.e),
      nd =
        best.s < 9
          ? g.nodes[best.e.a]
          : best.s > L - 9
            ? g.nodes[best.e.b]
            : (() => {
                const r = g.splitEdge(best.e, best.s);
                put(r.e1);
                put(r.e2);
                r.node.kind = K.JUNCTION;
                return r.node;
              })();
    if (
      nd === n ||
      shutEnd(nd) ||
      barred([n.x, n.z], [nd.x, nd.z]) ||
      nd.edges.some((k) => g.other(g.edges[k], nd.id) === n.id)
    )
      continue;
    const { dead, id, a, b, pts, ta, tb, ...o } = e;
    void dead;
    void id;
    void a;
    void b;
    void pts;
    void ta;
    void tb;
    put(
      g.addEdge(
        n,
        nd,
        e.cls,
        [
          [n.x, 0, n.z],
          [nd.x, 0, nd.z],
        ],
        { ...o, ta: 0, tb: 0 },
      ),
    );
    made++;
  }
  return made;
}

/** Streets on both sides of ground track are linked by level crossings: at the ends of platforms and every few hundred metres between main roads.
 *  Every ground road that crosses ground track gets x.lc = [line ids]; stage 50 levels it with the rails there and turns x.lc into metres. */
function levelCrossings(g, rail, zo, ctx) {
  const SG = new SpatialGrid(120),
    MG = new SpatialGrid(120),
    T = trackIndex(rail),
    put = (e) => {
      const minor = e.dist > 0 && (e.cls === R.STREET || e.cls === R.LANE || e.cls === R.COLLECTOR) && e.st === 'G';
      let s = 0;
      for (let k = 1; k < e.pts.length; k++) {
        const a = e.pts[k - 1],
          b = e.pts[k],
          l = Math.hypot(b[0] - a[0], b[2] - a[2]);
        (minor ? SG : MG).insert(
          { e, a: [a[0], a[2]], b: [b[0], b[2]], s, l },
          Math.min(a[0], b[0]),
          Math.min(a[2], b[2]),
          Math.max(a[0], b[0]),
          Math.max(a[2], b[2]),
        );
        s += l;
      }
    };
  for (const e of g.edges) if (e.lvl === 0 && e.cls >= R.TRUNK) put(e);
  const GAP = {
      CBD: 220,
      COMMERCIAL: 150,
      MIXED: 170,
      RES_HIGH: 220,
      OLDTOWN: 150,
      POOR: 150,
      INDUSTRIAL: 420,
      PORT: 500,
      FARM: 450,
      SUBURB: 280,
      DANCHI: 260,
    },
    count = { made: 0, main: 0, minor: 0 };
  const ray = (p, n, d0, d1) => {
    const A = [p[0] + n[0] * d0, p[1] + n[1] * d0],
      B = [p[0] + n[0] * d1, p[1] + n[1] * d1];
    let m = null;
    SG.query(Math.min(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[0], B[0]), Math.max(A[1], B[1]), (t) => {
      if (t.e.dead) return;
      const r = segInt(A, B, t.a, t.b);
      if (!r || (m && r.t >= m.t)) return;
      const sin = Math.abs(((t.b[0] - t.a[0]) * n[1] - (t.b[1] - t.a[1]) * n[0]) / (t.l || 1));
      m = { t: r.t, e: t.e, s: t.s + t.l * r.u, sin, x: r.x, z: r.z };
    });
    return m && m.sin > 0.7 ? m : null;
  };
  const node = (h) => {
    const L = g.length(h.e);
    if (h.s < 11) return g.nodes[h.e.a];
    if (h.s > L - 11) return g.nodes[h.e.b];
    const r = g.splitEdge(h.e, h.s);
    put(r.e1);
    put(r.e2);
    r.node.kind = K.JUNCTION;
    return r.node;
  };
  for (const l of rail.lines) {
    if (['metro', 'tram', 'monorail', 'hsr'].includes(l.kind)) continue;
    const n = l.pts.length - 1,
      S = [0];
    for (let i = 1; i <= n; i++)
      S.push(S[i - 1] + Math.hypot(l.pts[i][0] - l.pts[i - 1][0], l.pts[i][2] - l.pts[i - 1][2]));
    const L = S[n];
    for (let i0 = 0; i0 < n;) {
      if (l.st[i0] !== 'G') {
        i0++;
        continue;
      }
      let i1 = i0;
      while (i1 < n && l.st[i1] === 'G') i1++;
      const lo = S[i0] + 14,
        hi = S[i1] - 14,
        no = [],
        want = [];
      for (let i = i0; i < i1; i++) {
        const a = l.pts[i],
          b = l.pts[i + 1];
        MG.query(Math.min(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[0], b[0]), Math.max(a[2], b[2]), (t) => {
          const r = segInt([a[0], a[2]], [b[0], b[2]], t.a, t.b);
          if (r) {
            const s = S[i] + (S[i + 1] - S[i]) * r.t;
            no.push([s - 60 - t.e.w / 2, s + 60 + t.e.w / 2]);
          }
        });
      }
      for (const q of l.stations)
        for (const w of l.closed ? [-L, 0, L] : [0]) {
          const h = (q.len || 200) / 2;
          no.push([q.s + w - h - 9, q.s + w + h + 9]);
          want.push(q.s + w - h - 15, q.s + w + h + 15);
        }
      const used = [],
        ok = (s, d) =>
          s > lo && s < hi && !no.some((r) => s > r[0] && s < r[1]) && !used.some((u) => Math.abs(u - s) < d),
        make = (s) => {
          let i = i0;
          while (i < i1 - 1 && S[i + 1] < s) i++;
          const t = (s - S[i]) / (S[i + 1] - S[i] || 1),
            a = l.pts[i],
            b = l.pts[i + 1],
            p = [a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t],
            d = S[i + 1] - S[i] || 1,
            nx = (b[2] - a[2]) / d,
            nz = -(b[0] - a[0]) / d,
            h = railHalf(l, s, L),
            A = ray(p, [nx, nz], h * 0.7, h + 40),
            B = ray(p, [-nx, -nz], h * 0.7, h + 40);
          if (!A || !B || A.e === B.e) return false;
          const cls = A.e.cls <= R.STREET || B.e.cls <= R.STREET ? R.STREET : R.LANE,
            dist = A.e.dist,
            na = node(A),
            nb = node(B);
          if (na === nb || na.edges.some((k) => g.other(g.edges[k], na.id) === nb.id)) return false;
          const q = [nb.x - na.x, nb.z - na.z],
            ql = Math.hypot(q[0], q[1]) || 1;
          if (Math.abs((q[0] * nx + q[1] * nz) / ql) < 0.8) return false;
          g.addEdge(
            na,
            nb,
            cls,
            [
              [na.x, 0, na.z],
              [nb.x, 0, nb.z],
            ],
            { dist, x: { lc: [l.id] } },
          );
          used.push(s);
          count.made++;
          return true;
        };
      for (const s of want) if (ok(s, 60)) make(s);
      const step = (s) => {
        let i = i0;
        while (i < i1 - 1 && S[i + 1] < s) i++;
        return GAP[ZONE_LIST[zo.at(l.pts[i][0], l.pts[i][2])].key] ?? 210;
      };
      for (let s = lo + 30; s < hi;) {
        const d = step(s);
        if (ok(s, d * 0.62) && make(s)) s += d;
        else s += 24;
      }
      i0 = i1;
    }
  }
  for (const e of g.edges) {
    if (e.dead || e.lvl !== 0 || e.st !== 'G' || e.cls < R.TRUNK) continue;
    const r = crossRanges(
      e.pts.map((p) => [p[0], p[2]]),
      3,
      T,
    );
    if (!r.length) {
      if (e.x?.lc) {
        e.x = { ...e.x };
        delete e.x.lc;
      }
      continue;
    }
    e.x = { ...(e.x || {}), lc: ['*'] };
    count[e.dist ? 'minor' : 'main']++;
  }
  void kindOf;
  return count;
}

/** Signals where main roads meet and at some side streets, stop signs on the lesser roads. */
function control(g, zo, it, rail) {
  const big = (e) => e.cls >= R.TRUNK && (e.cls <= R.COLLECTOR || e.cls === R.INDUSTRIAL || e.cls === R.MOUNTAIN),
    G = new SpatialGrid(200),
    free = (n, r) => !G.query(n.x - r, n.z - r, n.x + r, n.z + r, (q) => Math.hypot(q.x - n.x, q.z - n.z) < r),
    put = (n) => {
      n.ctrl = C.SIGNAL;
      G.insert(n, n.x, n.z, n.x, n.z);
    },
    todo = [];
  for (const n of g.nodes) {
    if (n.kind !== K.JUNCTION || n.edges.length < 3) continue;
    const E = n.edges.map((i) => g.edges[i]);
    if (E.some((e) => e.cls < R.TRUNK || e.lvl)) continue;
    const m = E.filter(big),
      w = E.reduce(
        (s, e) =>
          s +
          (e.cls <= R.AVENUE ? 4 : e.cls === R.COLLECTOR || e.cls === R.INDUSTRIAL ? 2 : e.cls === R.STREET ? 0.8 : 0),
        0,
      );
    todo.push([n, m.length, w, E]);
  }
  todo.sort((a, b) => b[2] - a[2] || a[0].id - b[0].id);
  for (const [n, m, w, E] of todo) {
    const main = E.some((e) => e.cls <= R.AVENUE);
    if (m >= 3 && w >= 8 && free(n, 45)) put(n);
    else if (m >= 3 && w >= 6 && free(n, 110)) put(n);
    else if (main && w >= 8.7 && free(n, 170)) put(n);
    else if (w >= 2.4) n.ctrl = C.STOP;
  }
  const s = P.LANDMARKS.find((l) => l.id === 'sakaya_crossing');
  let b = null,
    d = 90;
  for (const n of g.nodes)
    if (n.ctrl === C.SIGNAL) {
      const q = Math.hypot(n.x - s.x, n.z - s.z);
      if (q < d) {
        d = q;
        b = n;
      }
    }
  if (b) b.ex = { ...b.ex, scramble: 1 };
  // more scramble crossings: at most a dozen, the big crossings between shops and offices that lie nearest to a station
  const T = rail.lines.filter((l) => l.kind !== 'freight').flatMap((l) => l.stations),
    c = [],
    done = b ? [b] : [];
  for (const n of g.nodes) {
    if (n.ctrl !== C.SIGNAL || n.kind !== K.JUNCTION || n.edges.length !== 4 || n === b) continue;
    const E = n.edges.map((i) => g.edges[i]),
      z = ZONE_LIST[zo.at(n.x, n.z)].key;
    if (!(z === 'CBD' || z === 'COMMERCIAL' || (z === 'MIXED' && it.at(n.x, n.z) > 150))) continue;
    if (E.some((e) => e.w > 34 || e.st !== 'G' || e.lvl || e.x?.lc) || E.filter((e) => e.cls <= R.COLLECTOR).length < 3)
      continue;
    let m = 1e9;
    for (const t of T) m = Math.min(m, Math.hypot(t.x - n.x, t.z - n.z));
    if (m < 320) c.push([m, n]);
  }
  c.sort((a, b) => a[0] - b[0] || a[1].id - b[1].id);
  for (const [, n] of c)
    if (done.length < 13 && !done.some((q) => Math.hypot(q.x - n.x, q.z - n.z) < 1100)) {
      n.ex = { ...n.ex, scramble: 1 };
      done.push(n);
    }
  return done.length;
}
void WORLD;
void HM;
