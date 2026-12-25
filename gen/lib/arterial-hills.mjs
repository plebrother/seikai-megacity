// Roads that the terrain rules: mountain roads found on the slope (worker threads), long road tunnels through a ridge or below the sea.
import { ROADS as R, NODE_KIND as K, WORLD } from '../../core/constants.js';
import { resample, polyLen, pointAt, cut2, segInt, catmull } from '../../core/geo.js';
import { parallel, sharedCopy } from './parallel.mjs';
import { gate, road, leave, crosses, apart } from './arterial-build.mjs';
import { fair } from './arterial-align.mjs';
import { serpentine } from './arterial-route.mjs';

const pt = (p) => [p[0] * 1000, p[1] * 1000];
/** Builds the roads of the table MOUNTAIN. sites: { name: [x, z] }. Roads with `after` start on roads of an earlier round. Returns a list for the log. */
export async function mountainRoads(g, G, land, table, sites) {
  const n = land.n,
    F = new Uint8Array(n * n),
    log = [];
  for (let k = 0; k < n * n; k++)
    F[k] = (land.W[k] === 1 ? 1 : land.W[k] || land.flood?.[k] ? 2 : 0) | (land.O[k] === 1 ? 4 : 0);
  const S = sharedCopy(land.S),
    shared = { S, F: sharedCopy(F), n };
  const close = (e) => {
    for (const p of resample(
      e.pts.map((q) => [q[0], q[2]]),
      15,
    ))
      for (const [a, b] of [
        [0, 0],
        [20, 0],
        [-20, 0],
        [0, 20],
        [0, -20],
      ])
        shared.F[land.k(p[0] + a, p[1] + b)] |= 8;
  };
  for (const e of g.edges) if (!e.dead && e.lvl === 0) close(e);
  const inside = (x, z) => !land.hit(x, z),
    stops = new Map();
  for (const round of [...new Set(table.map((t) => t.round || 0))].sort()) {
    const jobs = [],
      ends = [];
    for (const t of table) {
      if ((t.round || 0) !== round) continue;
      const goal = t.to.net
          ? null
          : typeof t.to === 'string'
            ? sites[t.to]
            : t.move
              ? zigTop(land, shared.F, pt(t.to), t.move, t.zig)
              : pt(t.to),
        toward = t.via ? pt(t.via[0]) : goal || pt(t.to.net),
        old = typeof t.from === 'string' ? stops.get(t.from) : null;
      if (typeof t.from === 'string' && !old) continue;
      const a = old || gate(g, G, ...pt(t.from), { reach: 3500, okay: inside, toward }),
        b = goal
          ? null
          : gate(g, G, ...pt(t.to.net), {
              reach: 2500,
              okay: (x, z) =>
                inside(x, z) && Math.hypot(x - a?.node.x, z - a?.node.z) > 500 && (!t.okB || t.okB(x, z, a.node)),
              toward: t.via ? pt(t.via[t.via.length - 1]) : a && [a.node.x, a.node.z],
            });
      if (!a || (!goal && !b)) {
        log.push(t.id + ': no start');
        continue;
      }
      const way = [[a.node.x, a.node.z], ...(t.via || []).map(pt), goal || [b.node.x, b.node.z]];
      ends.push({ t, a, b, goal });
      jobs.push({
        id: t.id,
        way,
        gmax: t.gmax,
        rmin: t.rmin,
        hair: t.hair,
        zig: t.zig,
        feet: t.zig ? feet(land, way[way.length - 1], shared.F) : null,
        y0: old?.node.fixed ? old.node.y : undefined,
        y1: t.y1,
        armsA: arms(g, a.node),
        armsB: b && arms(g, b.node),
        sideB: b && b.w,
        shut: b ? 12 : 4,
      });
    }
    const res = await parallel(new URL('./arterial-hills-job.mjs', import.meta.url), jobs, {
      shared,
      threads: Math.min(6, jobs.length),
    });
    jobs.forEach((j, i) => {
      const r = res[i],
        { t, a, b, goal } = ends[i];
      if (!r) {
        log.push(`${t.id}: no way`);
        return;
      }
      const x = lastCross(g, G, r.pts);
      if (x) {
        r.pts = x.pts;
        r.spans = r.spans.map((q) => ({ ...q, s0: q.s0 - x.s, s1: q.s1 - x.s })).filter((q) => q.s0 > 40);
        a.node = x.node;
      }
      if (t.cls && (r.clash || crosses(G, r.pts.slice(8, -8), 4) || !apart(G, r.pts))) {
        log.push(`${t.id}: in the way of another`);
        return;
      }
      if (b) {
        const y = lastCross(g, G, r.pts.slice().reverse());
        if (y && polyLen(y.pts) > polyLen(r.pts) * 0.6) {
          r.pts = y.pts.reverse();
          b.node = y.node;
        }
      }
      const end = b ? b.node : fixed(g.addNode(goal[0], goal[1], 0, K.END), t.y1),
        E = lay(
          g,
          G,
          a.node,
          end,
          r.pts,
          r.spans.filter((s) => s.k === 'T'),
          { name: t.name, x: t.cls ? {} : { tree: 'none' } },
          t.cls,
        );
      E.forEach(close);
      if (goal) {
        const d = leave(g, end, E[E.length - 1], 40);
        stops.set(t.id, { node: end, w: [-d[0], -d[1]] });
      }
      log.push(
        `${t.id} ${r.clash ? 'TOUCHES ITSELF at ' + r.clash + ' places ' : ''}${(polyLen(r.pts) / 1000).toFixed(1)} km ${r.hairs} hairpins r ${r.rmin.toFixed(0)} ${r.ms} ms`,
      );
    });
  }
  return log;
}
/** Directions of the roads at a node. */
const arms = (g, v) => v.edges.map((i) => leave(g, v, g.edges[i]));
/** Gives a node a height that stays (a landmark is there). */
const fixed = (v, y) => {
  if (y !== undefined) {
    v.y = y;
    v.fixed = true;
  }
  return v;
};
/** Where a new road meets one that was laid just before it, it starts there: { pts, s, node } after the last crossing. */
function lastCross(g, G, pts) {
  let s = 0,
    o = null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    G.query(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), (q) => {
      if (q.e.dead || q.e.lvl || s < 20) return;
      const h = segInt(a, b, q.a, q.b);
      if (h) o = { x: h.x, z: h.z, s: s + l * h.t };
    });
    s += l;
  }
  if (!o || s - o.s < 120) return null;
  const rest = cut2(pts, o.s, s),
    u = pointAt(rest, 60),
    l = Math.hypot(u.x - o.x, u.z - o.z) || 1,
    n = gate(g, G, o.x, o.z, { reach: 420, dx: (u.x - o.x) / l, dz: (u.z - o.z) / l });
  if (!n) return null;
  const f = Math.max(60, 1.7 * Math.hypot(n.node.x - o.x, n.node.z - o.z)),
    w = cut2(rest, Math.min(f, polyLen(rest) * 0.6), polyLen(rest));
  return {
    pts: fair(resample([[n.node.x, n.node.z], [n.node.x + n.w[0] * 40, n.node.z + n.w[1] * 40], ...w], 10), 16, {
      it: 100,
    }),
    s: o.s,
    node: n.node,
  };
}
/** Places at the bottom of the slopes around `goal` where a climb in zigzags may start. */
function feet(land, goal, F) {
  const y = land.s(...goal),
    o = [];
  for (let r = 400; r <= 1500; r += 100)
    for (let a = 0; a < 32; a++) {
      const x = goal[0] + Math.cos((a * Math.PI) / 16) * r,
        z = goal[1] + Math.sin((a * Math.PI) / 16) * r,
        d = y - land.s(x, z);
      if (d > 75 && d < 190 && !F[land.k(x, z)] && Math.max(Math.abs(x), Math.abs(z)) < WORLD.half - 300)
        o.push([x, z, d / r]);
    }
  return o.sort((p, q) => q[2] - p[2]).slice(0, 9);
}
/** The place within `move` metres of c from where a road can go down in the most hairpins (at most n). */
function zigTop(land, F, c, move, n) {
  const S = { at: (x, z) => land.s(x, z) },
    bad = (x, z) => F[land.k(x, z)] !== 0;
  let best = { v: -1, at: c };
  for (let i = -3; i <= 3; i++)
    for (let j = -3; j <= 3; j++) {
      const p = [c[0] + (i * move) / 3, c[1] + (j * move) / 3];
      if (bad(...p)) continue;
      for (let a = 0; a < 8; a++)
        for (const side of [1, -1])
          for (const leg of [70, 100, 140]) {
            const r = serpentine(S, p, {
                dir: [Math.cos((a * Math.PI) / 4), Math.sin((a * Math.PI) / 4)],
                side,
                leg,
                g: 0.045,
                n,
                cut: 9,
                bad,
              }),
              v = r ? r.spans.length * 100 - Math.hypot(i, j) * 10 : 0;
            if (v > best.v) best = { v, at: p };
          }
    }
  return best.at;
}
/** Lays a road through the graph; spans { s0, s1 } become tunnels between joints. */
function lay(g, G, a, b, pts, spans, o, cls = R.MOUNTAIN) {
  pts = catmull(pts, 3);
  const L = polyLen(pts),
    cuts = [0];
  for (const s of spans) {
    const u = Math.max(45, s.s0),
      v = Math.min(L - 45, s.s1);
    if (v - u < 60) continue;
    if (u - cuts[cuts.length - 1] < 45 && cuts.length > 1) cuts[cuts.length - 1] = v;
    else cuts.push(u, v);
  }
  cuts.push(L);
  const E = [];
  let prev = a;
  for (let i = 1; i < cuts.length; i++) {
    const last = i === cuts.length - 1,
      q = pointAt(pts, cuts[i]),
      v = last ? b : g.addNode(q.x, q.z, 0, K.JOINT),
      T = i % 2 === 0;
    E.push(
      road(g, G, prev, v, cls, resample(cut2(pts, cuts[i - 1], cuts[i]), 11), {
        ...o,
        st: T ? 'T' : 'G',
        lvl: T ? -1 : 0,
        x: { ...(o.x || {}), ...(T ? { bore: 2, noside: 1 } : {}) },
      }),
    );
    prev = v;
  }
  return E;
}

/** Long road tunnels between two places of the main road network. t: { id, name, from, to (km), reach, kind: 'ridge' | 'sea', len: [min, max], cls, lf, lb }.
 *  The best straight line between free places on main roads near both ends; ridge: covered where the mountain stands more than `cover` metres above the road, sea: ramps of fixed length. */
export function longTunnel(g, G, land, t) {
  const spots = (c, r) => {
    const o = [];
    for (const e of g.edges) {
      if (e.dead || e.lvl || e.st !== 'G' || e.cls > R.COLLECTOR || e.x?.noside || e.x?.under) continue;
      const p = e.pts.map((q) => [q[0], q[2]]),
        L = polyLen(p);
      for (let s = 80; s < L - 79; s += 40) {
        const q = pointAt(p, s);
        if (Math.hypot(q.x - c[0], q.z - c[1]) < r) o.push({ x: q.x, z: q.z, dx: q.dx, dz: q.dz });
      }
    }
    for (const v of g.nodes)
      if (
        v.edges.length === 3 &&
        Math.hypot(v.x - c[0], v.z - c[1]) < r &&
        v.edges.every((i) => !g.edges[i].lvl && g.edges[i].cls >= R.TRUNK)
      )
        o.push({ x: v.x, z: v.z, arms: v.edges.map((i) => leave(g, v, g.edges[i])) });
    return o;
  };
  const fit = (q, ux, uz) =>
      q.arms ? q.arms.every((k) => k[0] * ux + k[1] * uz < 0.45) : Math.abs(q.dx * ux + q.dz * uz) < 0.62,
    A = spots(pt(t.from), t.reach),
    B = spots(pt(t.to), t.reach),
    found = [],
    sea = t.kind === 'sea',
    RAMP = 175;
  for (const a of A)
    for (const b of B) {
      const l = Math.hypot(b.x - a.x, b.z - a.z),
        ux = (b.x - a.x) / l,
        uz = (b.z - a.z) / l;
      if (!fit(a, ux, uz) || !fit(b, -ux, -uz)) continue;
      const ya = land.h(a.x, a.z),
        yb = land.h(b.x, b.z);
      let s0, s1;
      if (sea) {
        s0 = 60 + RAMP;
        s1 = l - s0;
      } else {
        s0 = 0;
        while (s0 < l && land.h(a.x + ux * s0, a.z + uz * s0) < ya + 9) s0 += 20;
        s1 = l;
        while (s1 > s0 && land.h(a.x + ux * s1, a.z + uz * s1) < yb + 9) s1 -= 20;
        if (s0 < 70 || l - s1 < 70 || s0 > 700 || l - s1 > 700) continue;
      }
      const T = s1 - s0;
      if (T < t.len[0] || T > t.len[1] || Math.abs(yb - ya) / l > 0.03) continue;
      let bad = false;
      for (let s = 25; s < l - 20 && !bad; s += 20) {
        if (s > s0 - 5 && s < s1 + 5) {
          if (sea) {
            s = s1;
          } else if (land.h(a.x + ux * s, a.z + uz * s) < ya + ((yb - ya) * s) / l + 7) bad = true;
          continue;
        }
        bad = land.hit(a.x + ux * s, a.z + uz * s) || !!land.wet(a.x + ux * s, a.z + uz * s);
      }
      if (!bad) found.push({ a, b, ux, uz, l, s0, s1, c: T + (l - T) * 1.4 });
    }
  found.sort((p, q) => p.c - q.c);
  for (const f of found.slice(0, 400)) {
    const at = (s) => [f.a.x + f.ux * s, f.a.z + f.uz * s];
    if (crosses(G, [at(0), at(f.s0 + 10)], 12) || crosses(G, [at(f.l), at(f.s1 - 10)], 12)) continue;
    const u = gate(g, G, f.a.x, f.a.z, { reach: 60, dx: f.ux, dz: f.uz }),
      v = gate(g, G, f.b.x, f.b.z, { reach: 60, dx: -f.ux, dz: -f.uz });
    if (!u || !v || u.node === v.node) continue;
    const pts = fair(
        resample([[u.node.x, u.node.z], ...resample([at(50), at(f.l - 50)], 30), [v.node.x, v.node.z]], 20),
        110,
        { it: 60 },
      ),
      L = polyLen(pts),
      o = { name: t.name, lf: t.lf ?? 2, lb: t.lb ?? 2, med: 0, swL: 1.5, swR: 1.5 },
      cut = (s, st) => ({ s, st }),
      Q = sea
        ? [cut(0), cut(60, 'G'), cut(60 + RAMP, 'U'), cut(L - 60 - RAMP, 'T'), cut(L - 60, 'U'), cut(L, 'G')]
        : [cut(0), cut(f.s0, 'G'), cut(L - (f.l - f.s1), 'T'), cut(L, 'G')];
    let prev = u.node;
    const E = [];
    for (let i = 1; i < Q.length; i++) {
      const last = i === Q.length - 1,
        q = pointAt(pts, Q[i].s),
        n = last ? v.node : g.addNode(q.x, q.z, 0, K.JOINT),
        st = Q[i].st;
      E.push(
        road(g, G, prev, n, t.cls ?? R.AVENUE, resample(cut2(pts, Q[i - 1].s, Q[i].s), 20), {
          ...o,
          st,
          lvl: st === 'G' ? 0 : -1,
          x: { noside: 1, tree: 'none', ...(st === 'G' ? {} : { bore: 1 }) },
        }),
      );
      prev = n;
    }
    return {
      pts,
      len: Math.round(E.filter((e) => e.st === 'T').reduce((s, e) => s + g.length(e), 0)),
      total: Math.round(L),
      E,
    };
  }
  return null;
}

/** Jobs for mountainRoads() that open up parts of the town far from every main road: the largest gaps first, from the nearest road through the middle of the gap to a road on the other side. The gaps lie apart. places: [{ x, z }] that need a road in any case. */
export function gapRoads(g, land, sep, name, places = []) {
  const n = 480,
    D = new Float32Array(n * n).fill(1e9),
    c = (u) => Math.floor((u + WORLD.half) / 100),
    at = (i) => (i + 0.5) * 100 - WORLD.half;
  for (const e of g.edges)
    if (!e.dead && !e.lvl)
      for (const p of resample(
        e.pts.map((q) => [q[0], q[2]]),
        50,
      )) {
        const i = c(p[0]),
          j = c(p[1]);
        if (i >= 0 && j >= 0 && i < n && j < n) D[j * n + i] = 0;
      }
  for (let d = 1; d > -2; d -= 2)
    for (let k = d > 0 ? 0 : n * n - 1; k >= 0 && k < n * n; k += d) {
      const i = k % n,
        j = (k / n) | 0;
      for (const [a, b, w] of [
        [-1, 0, 100],
        [0, -1, 100],
        [-1, -1, 141],
        [1, -1, 141],
      ]) {
        const u = i + a * d,
          v = j + b * d;
        if (u >= 0 && v >= 0 && u < n && v < n) D[k] = Math.min(D[k], D[v * n + u] + w);
      }
    }
  const V = [],
    out = [];
  for (let k = 0; k < n * n; k++) {
    const x = at(k % n),
      z = at((k / n) | 0),
      s = sep(x, z);
    if (
      s &&
      s < 1200 &&
      D[k] > s * 0.68 + 80 &&
      !land.hit(x, z) &&
      !land.wet(x, z) &&
      !land.flood?.[land.k(x, z)] &&
      Math.hypot(...land.grad(x, z)) < 0.2
    )
      V.push({ x, z, d: D[k], v: D[k] / s });
  }
  for (const q of places) V.push({ x: q.x, z: q.z, v: 9 });
  V.sort((a, b) => b.v - a.v);
  for (const v of V) {
    if (out.length > 23) break;
    if (out.some((o) => Math.hypot(o.x - v.x, o.z - v.z) < 2600)) continue;
    const m = [v.x / 1000, v.z / 1000];
    out.push({
      x: v.x,
      z: v.z,
      id: `gap ${m.map((q) => q.toFixed(1))}`,
      name: name(v.x, v.z),
      cls: R.COLLECTOR,
      from: m,
      via: [m],
      to: { net: m },
      gmax: 0.06,
      rmin: 60,
      hair: null,
      okB: (x, z, a) => {
        const u = [a.x - v.x, a.z - v.z],
          w = [x - v.x, z - v.z];
        return (u[0] * w[0] + u[1] * w[1]) / (Math.hypot(...u) * Math.hypot(...w) || 1) < -0.2;
      },
    });
  }
  return out;
}
