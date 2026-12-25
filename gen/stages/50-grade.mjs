// Stage 50: road heights, bridges of the minor streets, junction polygons. In: net_plan.skt, out: net.skt, junctions.skt
// Main roads keep their course from stage 20, the minor streets are solved per connected group between them. Level from node to trim.
// Stage 55 then shapes the ground between the streets and the terrain.
import { clearTrack } from '../lib/rail-shut.mjs';
import { HM, WORLD, LAYER, ROADS as R, NODE_KIND as K, NODE_CTRL as KC, ROAD_LIST } from '../../core/constants.js';
import { polyLen, dist2 } from '../../core/geo.js';
import { parallel, sharedCopy } from '../lib/parallel.mjs';
import { clearEnds } from '../lib/ground-ends.mjs';
import { splitStructures } from '../lib/roadtools.mjs';
import { solveHeights } from '../lib/heights.mjs';
import { overRivers, shorten } from '../lib/heights-water.mjs';
import { GMAX } from '../lib/grade-kernel.mjs';
import { armsOf as armList } from '../lib/netfaces.mjs';
import { followStreets, railPieces } from '../lib/tram-follow.mjs';
import { annotate } from '../../src/layers/rail-geom.js';
const KERN = new URL('../lib/grade-kernel.mjs', import.meta.url);
export async function run(ctx) {
  const g = ctx.readGraph('net_plan.skt'),
    rail0 = ctx.has('rail.json') ? ctx.readJSON('rail.json') : { lines: [] },
    H0 = ctx.height('terrain_raw.f32'),
    shut1 = clearTrack(g, rail0, H0, 'ground');
  ctx.log(
    'dead ends taken back from the edge of a river',
    shorten(g, ctx.readJSON('rivers.json').rivers, (e) => e.cls >= R.TRUNK && e.lvl === 0),
  );
  const { flat, minor, Hr, n, wet: W, shared, rv } = await solveHeights(ctx, g),
    shut2 = clearTrack(g, rail0, H0, 'deck');
  ctx.log('crossings closed', shut1.closed, '+', shut2.closed, [...shut1.at, ...shut2.at].slice(0, 8).join(' | '));
  // ---- bridges of the minor streets
  const hi = (x, z) =>
      Math.max(0, Math.min(n - 1, Math.round((z + 24000) / 10))) * n +
      Math.max(0, Math.min(n - 1, Math.round((x + 24000) / 10))),
    wet = (x, z) => W(hi(x, z));
  const cross = new Set(
    [...overRivers(g, rv, (e) => flat(e) && e.st === 'G' && e.cls !== R.STAIR)].map((i) => g.edges[i]),
  );
  splitStructures(g, {
    H: Hr,
    wet,
    up: 5,
    down: 7,
    filter: (e) =>
      cross.has(e) ||
      (minor(e) &&
        e.pts.some(
          (p, k) =>
            wet(p[0], p[2]) ||
            (k && wet((p[0] + e.pts[k - 1][0]) / 2, (p[2] + e.pts[k - 1][2]) / 2)) ||
            p[1] - Hr.at(p[0], p[2]) > 5,
        )),
  });
  ctx.log('bridge ends that lie in the ground', landed(g, Hr, wet));
  g.compact();
  for (const e of g.edges) if (flat(e)) e.pts = thin(e.pts, e.ta, e.tb, minor(e) ? 0.03 : 0.012);
  ctx.log('structures split; ends of roads set to the height of their node', meet(g, flat));
  {
    const r = clearEnds(g, rail0);
    ctx.log('dead ends that reached into another way, taken back', JSON.stringify(r));
  }
  // ---- signals only where at least three roads with cars meet; toll gates stand at the height of their ramp
  {
    let off = 0;
    const car = (i) => {
      const e = g.edges[i];
      return e.cls !== R.PEDESTRIAN && e.cls !== R.STAIR && !e.x?.foot;
    };
    for (const q of g.nodes)
      if (q.ctrl === KC.SIGNAL && q.edges.filter(car).length < 3) {
        q.ctrl = KC.NONE;
        off++;
      }
    const T = ctx.has('extras_tolls.json') ? ctx.readJSON('extras_tolls.json') : null;
    let moved = 0;
    if (T) {
      const fast = g.edges.filter((e) => e.cls <= R.RAMP);
      for (const t of T) {
        let b = 1.5,
          y = null;
        for (const e of fast)
          for (let k = 1; k < e.pts.length; k++) {
            const p = e.pts[k - 1],
              r = e.pts[k];
            if (
              Math.min(p[0], r[0]) > t.x + 2 ||
              Math.max(p[0], r[0]) < t.x - 2 ||
              Math.min(p[2], r[2]) > t.z + 2 ||
              Math.max(p[2], r[2]) < t.z - 2
            )
              continue;
            const dx = r[0] - p[0],
              dz = r[2] - p[2],
              f = Math.max(0, Math.min(1, ((t.x - p[0]) * dx + (t.z - p[2]) * dz) / (dx * dx + dz * dz || 1))),
              d = Math.hypot(p[0] + dx * f - t.x, p[2] + dz * f - t.z),
              v = p[1] + (r[1] - p[1]) * f;
            if (d < b && Math.abs(v - t.y) < 6) {
              b = d;
              y = v;
            }
          }
        if (y !== null && Math.abs(y - t.y) > 0.01) {
          t.y = +y.toFixed(2);
          moved++;
        }
      }
      if (!ctx.region) ctx.writeExtras('tolls', T);
    }
    ctx.log(
      'signals taken away where fewer than three roads with cars meet',
      off,
      'toll gates set to the height of their ramp',
      moved,
    );
  }
  // ---- final junction polygons and corners, from the baked trims
  {
    const jobs = [],
      list = [],
      S = g.nodes.filter((q) => armList(g, q).some((a) => a.t > 0));
    for (let i = 0; i < S.length; i += 3000) {
      const l = S.slice(i, i + 3000),
        Nn = [],
        A = [];
      for (const q of l) {
        const a = armList(g, q);
        Nn.push(q.x, q.z, q.ctrl, q.kind, q.ex?.scramble || 0, 0, a.length);
        for (const v of a) A.push(v.dx, v.dz, v.w / 2, v.swL, v.swR, v.cls, v.li, v.lo, v.med, v.t);
      }
      jobs.push({ k: 'l', N: Float64Array.from(Nn), A: Float64Array.from(A) });
      list.push(l);
    }
    const out = await parallel(KERN, jobs, { shared }),
      per = new Array(g.nodes.length).fill(null);
    out.forEach((r, k) => {
      let q = 0;
      list[k].forEach((nd, m) => {
        const n = nd.edges.length;
        per[nd.id] = {
          p: r.P.subarray(r.off[m] * 2, r.off[m + 1] * 2),
          c: Array.from({ length: n }, (_, v) => r.C.subarray(r.coff[q + v] * 2, r.coff[q + v + 1] * 2)),
        };
        q += n;
      });
    });
    const off = new Uint32Array(g.nodes.length + 1),
      aoff = new Uint32Array(g.nodes.length + 1),
      P = [],
      C = [],
      coff = [0];
    g.nodes.forEach((q, i) => {
      const r = per[i];
      if (r) for (const v of r.p) P.push(v);
      off[i + 1] = P.length / 2;
      for (let k = 0; k < q.edges.length; k++) {
        if (r) for (const v of r.c[k]) C.push(v);
        coff.push(C.length / 2);
      }
      aoff[i + 1] = coff.length - 1;
    });
    ctx.writePack('junctions.skt', {
      meta: {},
      arrays: { off, P: Float64Array.from(P), aoff, coff: Uint32Array.from(coff), C: Float64Array.from(C) },
    });
    ctx.writeGraph('net.skt', g);
    ctx.log('junction polygons', S.length);
  }
  // ---- trams lie in the finished street
  if (ctx.has('rail.json') && ctx.has('extras_stations.json')) {
    const rail = ctx.readJSON('rail.json'),
      r = followStreets(g, rail),
      pc = railPieces(rail.lines),
      by = new Map(rail.lines.flatMap((l) => l.stations.map((s) => [s.id, s]))),
      st = ctx.readJSON('extras_stations.json');
    for (const s of st)
      if (s.lineKind === 'tram' && by.has(s.id)) {
        s.y = by.get(s.id).y;
        s.idx = by.get(s.id).idx;
      }
    annotate(rail.lines, pc);
    ctx.writeJSON('rail.json', rail);
    ctx.writeExtras('rail', pc);
    ctx.writeExtras('stations', st);
    ctx.log('trams at the height of their street', JSON.stringify(r));
  }

  const bad = {};
  for (const e of g.edges) {
    if (!flat(e) || e.cls === R.STAIR) continue;
    const L = polyLen(e.pts.map((p) => [p[0], p[2]]));
    let m = 0;
    for (let k = 1; k < e.pts.length; k++) {
      const a = e.pts[k - 1],
        b = e.pts[k],
        l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (l > 3) m = Math.max(m, Math.abs(b[1] - a[1]) / l);
    }
    if (m > (GMAX[e.cls] ?? 0.1) * 1.25) {
      const key = ROAD_LIST[e.cls].key;
      bad[key] = (bad[key] || 0) + 1;
    }
    void L;
    void KC;
  }
  ctx.log('steep edges', JSON.stringify(bad));
  ctx.log('network', g.nodes.length, 'nodes', g.edges.length, 'edges');
}
/** Bridges end where the ground reaches the deck: pieces with land above the deck become roads in a cutting. Returns the number of bridges that changed. */
function landed(g, H, wet) {
  let n = 0;
  for (const e0 of g.edges.slice()) {
    if (e0.dead || e0.lvl || e0.st !== 'B' || e0.cls < R.TRUNK) continue;
    const p = e0.pts,
      F = [],
      h = e0.w / 2 + Math.max(e0.swL, e0.swR);
    let L = 0,
      water = [];
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1],
        b = p[i],
        l = Math.hypot(b[0] - a[0], b[2] - a[2]),
        m = Math.max(1, Math.round(l / 2));
      if (l < 1e-6) continue;
      for (let k = 0; k < m; k++) {
        const t = (k + 0.5) / m,
          x = a[0] + (b[0] - a[0]) * t,
          z = a[2] + (b[2] - a[2]) * t,
          y = a[1] + (b[1] - a[1]) * t,
          w = wet(x, z),
          dx = ((b[2] - a[2]) / l) * h,
          dz = (-(b[0] - a[0]) / l) * h;
        F.push({
          s: L + (l * k) / m,
          to: L + (l * (k + 1)) / m,
          w,
          g: !w && Math.max(H.at(x, z), H.at(x + dx, z + dz), H.at(x - dx, z - dz)) > y - 0.3,
        });
      }
      L += l;
    }
    const runs = () => {
      const o = [];
      for (const f of F) {
        const q = o[o.length - 1];
        if (q && q.g === f.g) {
          q.l.push(f);
          q.to = f.to;
        } else o.push({ g: f.g, s: f.s, to: f.to, l: [f] });
      }
      return o;
    };
    for (const r of runs()) if (!r.g && r.to - r.s < 9 && !r.l.some((f) => f.w)) for (const f of r.l) f.g = true;
    for (const r of runs()) if (r.g && r.to - r.s < 3.5) for (const f of r.l) f.g = false;
    const q = runs();
    if (!q.some((r) => r.g)) continue;
    n++;
    const land = (e) => {
      e.st = 'G';
      delete e.br;
    };
    if (q.length === 1) {
      land(e0);
      continue;
    }
    let e = e0;
    for (let i = q.length - 1; i > 0; i--) {
      const at = Math.max(e0.ta + 0.6, Math.min(L - e0.tb - 0.6, q[i].s));
      if (at <= 0.6 || at >= L - 0.6) continue;
      const { ta, tb } = e,
        r = g.splitEdge(e, at);
      r.node.kind = K.JOINT;
      r.e1.ta = ta;
      r.e2.tb = tb;
      if (q[i].g) land(r.e2);
      e = r.e1;
      L = at;
    }
    if (q[0].g) land(e);
  }
  return n;
}
/** Every road ends exactly at the height of its node: small differences (up to 0.6 m) fade out over the first 30 m, level plates move as a whole. */
function meet(g, flat) {
  let c = 0;
  for (const e of g.edges) {
    if (e.dead) continue;
    const p = e.pts,
      s = [0];
    for (let k = 1; k < p.length; k++) s.push(s[k - 1] + Math.hypot(p[k][0] - p[k - 1][0], p[k][2] - p[k - 1][2]));
    const L = s[s.length - 1],
      F = Math.min(30, (L - e.ta - e.tb) * 0.9);
    if (!(L > 1)) continue;
    for (const [n, d, t] of [
      [e.a, (k) => s[k], e.ta],
      [e.b, (k) => L - s[k], e.tb],
    ]) {
      const k0 = n === e.a ? 0 : p.length - 1,
        v = g.nodes[n].y - p[k0][1];
      if (Math.abs(v) < 0.004 || Math.abs(v) > 0.6 || F < 0.4) continue;
      c++;
      p.forEach((q, k) => {
        const u = Math.max(0, Math.min(1, 1 - (d(k) - t) / F));
        q[1] += v * u * u * (3 - 2 * u);
      });
      p[k0][1] = g.nodes[n].y;
    }
  }
  void flat;
  return c;
}
/** Drops points that lie on a straight line in space (3 cm sideways, `up` in height); the ends of the trims stay. */
function thin(p, ta, tb, up) {
  if (p.length < 4) return p;
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]));
  const L = s[s.length - 1],
    hold = (i) => Math.abs(s[i] - ta) < 0.06 || Math.abs(s[i] - (L - tb)) < 0.06,
    keep = new Uint8Array(p.length);
  keep[0] = keep[p.length - 1] = 1;
  const st = [];
  let a = 0;
  for (let i = 1; i < p.length; i++)
    if (hold(i) || i === p.length - 1) {
      keep[i] = 1;
      st.push([a, i]);
      a = i;
    }
  while (st.length) {
    const [i, j] = st.pop();
    if (j - i < 2) continue;
    let m = -1,
      w = 1;
    const A = p[i],
      B = p[j],
      l = s[j] - s[i] || 1,
      dx = B[0] - A[0],
      dz = B[2] - A[2],
      d = Math.hypot(dx, dz) || 1;
    for (let k = i + 1; k < j; k++) {
      const e = Math.max(
        Math.abs((p[k][0] - A[0]) * dz - (p[k][2] - A[2]) * dx) / d / 0.03,
        Math.abs(p[k][1] - A[1] - ((B[1] - A[1]) * (s[k] - s[i])) / l) / up,
      );
      if (e > w) {
        w = e;
        m = k;
      }
    }
    if (m > 0) {
      keep[m] = 1;
      st.push([i, m], [m, j]);
    }
  }
  return p.filter((_, i) => keep[i]);
}
