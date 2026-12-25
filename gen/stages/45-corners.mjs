// Stage 45: street corners that can be built. In: net_raw.skt, out: net_plan.skt (straight approaches, trims ta / tb, approach codes).
// core/junction.js says how much of every arm a junction needs. Where the two junctions of an edge need more than its length, the network itself
// is changed: two junctions become one, or a minor street that meets another one at a very sharp angle goes. Roads that lie on top of each other or on the foot of a
// ramp are pushed aside, taken out or hooked on to the road beside them; kinks become curves (lib/curves.mjs). Heights follow in stage 50.
import { ROADS as R, NODE_KIND as K, NODE_CTRL as KC, ROAD_LIST, HM } from '../../core/constants.js';
import { polyLen, pointAt, dist2, closestOnLine, segInt, resample, SpatialGrid } from '../../core/geo.js';
import { parallel } from '../lib/parallel.mjs';
import { clashes as overlaps, cut } from '../lib/road-clash.mjs';
import { openOneWays, carWay } from '../lib/street-flow.mjs';
import { evenNames } from '../lib/road-names.mjs';
import { deepLanes, cutStubs } from '../lib/deep-lanes.mjs';
import { solveHeights, tooSteep } from '../lib/heights.mjs';
import { rounded, roomy, unhook, through, pushed, swung, bow } from '../lib/curves.mjs';
import { trackIndex, crossRanges, railStrips, wayStrips } from '../lib/strips.mjs';
import { carLinks, barrier } from '../lib/street-links.mjs';
const KERN = new URL('../lib/grade-kernel.mjs', import.meta.url),
  EXTRA = [0, 0, 13, 12, 10, 8, 5.5, 3.5, 3, 7, 9, 2.5, 1.5, 4];
export async function run(ctx) {
  const g = withLanes(ctx, ctx.readGraph('net_raw.skt')),
    E = g.edges,
    N = g.nodes,
    sw = (e) => Math.max(e.swL, e.swR),
    flat = (e) => !e.dead && e.cls >= R.TRUNK && e.lvl === 0,
    minor = (e) => e.dist > 0;
  const room = E.length + 22000 /* new edges: split roads, short links */,
    base = [],
    p2 = [],
    len = new Float64Array(room),
    reach = new Float32Array(room * 2),
    trim = new Float32Array(room * 2),
    rails = new Float32Array(
      room * 2,
    ) /* metres from each end to the range where a road lies level with the rails; 0: no crossing */,
    code = new Uint8Array(room * 2),
    chord = new Uint8Array(room);
  const TI = ctx.has('rail.json') ? trackIndex(ctx.readJSON('rail.json')) : null,
    gates = (i) => {
      const e = E[i],
        r = TI && e.x?.lc ? crossRanges(base[i], e.w / 2 + sw(e), TI).filter((q) => q[1] - q[0] > 1) : [];
      rails[i * 2] = r.length ? Math.max(0.01, r[0][0] - 0.3) : 0;
      rails[i * 2 + 1] = r.length ? Math.max(0.01, len[i] - r[r.length - 1][1] - 0.3) : 0;
    };
  const load = (i) => {
    const e = E[i];
    chord[i] = 0;
    if (!flat(e)) {
      base[i] = p2[i] = null;
      return;
    }
    base[i] = p2[i] = simplify(e.pts, 0.02).map((p) => [p[0], p[2]]);
    if (e.x?.foot) base[i] = p2[i] = elbow(base[i], N[e.a].edges.length > 2);
    else if (minor(e) && e.cls !== R.STAIR && base[i].length > 2)
      base[i] = p2[i] = roomy(unhook(base[i]), e.w / 2 + sw(e) + 0.6);
    len[i] = polyLen(base[i]);
    gates(i);
  };
  E.forEach((_, i) => load(i));
  const armsOf = (q) => q.edges.filter((i) => p2[i]),
    real = (q) => {
      const a = armsOf(q);
      if (a.length === 1 && q.edges.length === 1) return q.turn > 0;
      if (a.length < 2 || q.edges.length !== a.length) return false;
      if (a.length > 2 || q.kind === K.ROUNDABOUT) return true;
      const [e, f] = a.map((i) => E[i]);
      return e.st === 'G' && f.st === 'G';
    },
    end = (i, q) => i * 2 + (E[i].a === q.id ? 0 : 1);
  const straighten = (i) => {
    const p = base[i],
      L = len[i],
      ra = reach[i * 2],
      rb = reach[i * 2 + 1];
    if (chord[i]) {
      p2[i] = [p[0], p[p.length - 1]];
      return;
    }
    if (p.length < 3 || E[i].x?.foot || (!ra && !rb)) {
      p2[i] = p;
      return;
    }
    const o = [p[0]],
      gap = minor(E[i]) ? 4 : 11; /* the curve behind needs a leg of some length */
    if (ra > 0) {
      const q = pointAt(p, ra);
      o.push([q.x, q.z]);
    }
    let s = 0;
    for (let k = 1; k < p.length - 1; k++) {
      s += dist2(p[k - 1], p[k]);
      if (s > ra + (ra ? gap : 0) && s < L - rb - (rb ? gap : 0)) o.push(p[k]);
    }
    if (rb > 0) {
      const q = pointAt(p, L - rb);
      o.push([q.x, q.z]);
    }
    o.push(p[p.length - 1]);
    p2[i] = minor(E[i]) && o.length > 3 ? roomy(unhook(o), E[i].w / 2 + sw(E[i]) + 0.5, ra > 0, rb > 0) : o;
  };
  /** Direction of an arm away from its node. */ const dir = (i, q) => {
    const p = p2[i],
      st = E[i].a === q.id,
      u = st ? p[0] : p[p.length - 1],
      v = st ? p[1] : p[p.length - 2],
      d = dist2(u, v) || 1;
    return [(v[0] - u[0]) / d, (v[1] - u[1]) / d];
  };
  /** Room a bend at vertex k takes along the road before its inner border is straight again. */
  const fold = (i, k) => {
    const p = p2[i],
      a = p[k - 1],
      b = p[k],
      c = p[k + 1],
      ux = b[0] - a[0],
      uz = b[1] - a[1],
      vx = c[0] - b[0],
      vz = c[1] - b[1];
    return (
      (E[i].w / 2 + sw(E[i])) * Math.tan(Math.min(2.2, Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz))) / 2)
    );
  };
  const armData = (l) => {
    const Nn = [],
      A = [];
    for (const q of l) {
      const a = armsOf(q);
      Nn.push(q.x, q.z, q.ctrl, q.kind, q.ex?.scramble || 0, q.turn || 0, a.length);
      for (const k of a) {
        const e = E[k],
          st = e.a === q.id,
          [dx, dz] = dir(k, q),
          L = polyLen(p2[k]);
        const most = rails[end(k, q)] || 1e9;
        A.push(
          dx,
          dz,
          e.w / 2,
          st ? e.swL : e.swR,
          st ? e.swR : e.swL,
          e.cls,
          st ? e.lb : e.lf,
          st ? e.lf : e.lb,
          e.med,
          Math.min(
            most,
            e.x?.foot && p2[k].length === 3
              ? dist2(p2[k][1], p2[k][st ? 0 : 2]) - 3 /* up to its bend */
              : reach[k * 2 + (st ? 1 : 0)]
                ? L * 0.5 - 0.3
                : L - 1,
          ),
        );
      }
    }
    return { N: Float64Array.from(Nn), A: Float64Array.from(A) };
  };
  const batches = (l) => {
    const o = [];
    for (let i = 0; i < l.length; i += 2500) o.push(l.slice(i, i + 2500));
    return o;
  };
  /** How much the straight start of an edge is too short for its trim plus the bend behind it (end 0 = a, 1 = b). */
  const lack = (i, end) => {
    const p = p2[i],
      m = p.length,
      t = trim[i * 2 + end];
    if (m < 3 || !t) return 0;
    return t + 0.25 + fold(i, end ? m - 2 : 1) - (end ? dist2(p[m - 1], p[m - 2]) : dist2(p[0], p[1]));
  };
  /** A node with two arms at which the road just goes on. */
  const smooth = (q) => {
    const [e, f] = q.edges.map((i) => E[i]);
    if (q.edges.length !== 2 || Math.abs(e.w - f.w) > 0.05) return false;
    const u = [e, f].map((h) => {
      const p = base[h.id],
        c = pointAt(p, h.a === q.id ? 0.5 : len[h.id] - 0.5),
        k = h.a === q.id ? 1 : -1;
      return [c.dx * k, c.dz * k];
    });
    return u[0][0] * u[1][0] + u[0][1] * u[1][1] < -0.978;
  };
  /** Trims of the given nodes: straight approaches grow until trim and bend fit; then every arm is consistent with the course of its edge. */
  async function solve(nodes) {
    for (const q of nodes)
      for (const i of armsOf(q)) {
        const k = end(i, q);
        trim[k] = 0;
        reach[k] = 0;
      }
    let todo = nodes.filter(real);
    const S = new Set();
    for (const q of todo) {
      const a = armsOf(q);
      for (const i of a) {
        let r = 0;
        for (const j of a) if (j !== i) r = Math.max(r, E[j].w / 2 + sw(E[j]));
        reach[end(i, q)] = Math.min(
          len[i] * 0.46,
          a.length === 1 ? 9 : a.length === 2 ? (smooth(q) ? 0 : 6) : r + EXTRA[E[i].cls],
        );
      }
    }
    for (const q of nodes) for (const i of armsOf(q)) S.add(i);
    for (const i of S) straighten(i);
    for (let round = 0; round < 12 && todo.length; round++) {
      const B = batches(todo),
        out = await parallel(
          KERN,
          B.map((l) => ({ k: 'j', plan: true, ...armData(l) })),
        ),
        again = new Set();
      out.forEach((r, k) => {
        let q = 0;
        if (r.bad) ctx.log('bad junction results', r.bad);
        for (const nd of B[k]) for (const i of armsOf(nd)) trim[end(i, nd)] = r.t[q++];
      });
      if (round < 11)
        for (const l of B)
          for (const nd of l)
            for (const i of armsOf(nd)) {
              const h = end(i, nd),
                d = lack(i, h & 1);
              if (d > 0.01) {
                const p = p2[i],
                  m = p.length;
                reach[h] = (h & 1 ? dist2(p[m - 1], p[m - 2]) : dist2(p[0], p[1])) + d + 0.4 + round * 0.6;
                again.add(i);
              }
            }
      const nn = new Set();
      for (const i of again) {
        let a = reach[i * 2],
          b = reach[i * 2 + 1];
        const L = len[i];
        if (
          a + b > L * 0.92 &&
          L > 60 &&
          base[i].some((v) => closestOnLine([base[i][0], base[i][base[i].length - 1]], v[0], v[1]).d > 6)
        ) {
          /* a road with a real bend never becomes its chord */ a = reach[i * 2] = Math.min(a, L * 0.45);
          b = reach[i * 2 + 1] = Math.min(b, L * 0.45);
        }
        if (a + b > L - 1 || E[i].x?.foot || (L < 70 && a && b && a + b > L * 0.8)) chord[i] = 1;
        /* no room for a bend: straight from node to node */ straighten(i);
        nn.add(E[i].a);
        nn.add(E[i].b);
      }
      todo = [...nn]
        .sort((x, y) => x - y)
        .map((v) => N[v])
        .filter(real);
    }
  }
  /** Final pass: approach codes for the geometry as it is. */
  async function codes() {
    const B = batches(N.filter((q) => q.edges.length && real(q))),
      out = await parallel(
        KERN,
        B.map((l) => ({ k: 'j', plan: false, ...armData(l) })),
      );
    let off = 0;
    out.forEach((r, k) => {
      let q = 0;
      for (const nd of B[k])
        for (const i of armsOf(nd)) {
          const h = end(i, nd);
          if (Math.abs(trim[h] - r.t[q]) > 0.02) off++;
          trim[h] = r.t[q];
          code[h] = r.ap[q];
          q++;
        }
    });
    return off;
  }
  /** Metres by which the junction at an end of edge i reaches into the track the road crosses. */ const inTrack = (
    i,
    end,
  ) => {
    const r = rails[i * 2 + end];
    return r && trim[i * 2 + end] > r + 0.25 ? trim[i * 2 + end] - r : 0;
  };
  const clashes = (ids) => {
    const o = [];
    for (const i of ids) {
      if (!p2[i]) continue;
      const L = polyLen(p2[i]),
        t = trim[i * 2] + trim[i * 2 + 1],
        d = Math.max(t > 0 ? t - L - 0.004 : 0, lack(i, 0), lack(i, 1), inTrack(i, 0), inTrack(i, 1));
      if (d > 0.01) o.push([i, d]);
    }
    return o.sort((a, b) => b[1] - a[1] || a[0] - b[0]).map((v) => v[0]);
  };
  // ---- repairs
  const weight = (e) => (!flat(e) ? 1e7 : minor(e) ? 0 : 1e6) + ROAD_LIST[e.cls].pr * 1e3 + Math.min(999, len[e.id]),
    top = (q) => Math.min(99, ...q.edges.map((i) => (minor(E[i]) ? 40 : 0) + (20 - ROAD_LIST[E[i].cls].pr))),
    other = (e, q) => (e.a === q.id ? N[e.b] : N[e.a]);
  /** Shortest way from a to b without edge x, at most far metres. */
  let reachFar = 900;
  const way = (a, b, x, far = reachFar) => {
    const car = carWay(E[x]);
    /* a street for cars is not replaced by stairs or a footpath */ const D = new Map([[a, 0]]),
      Q = [[0, a]];
    let n = 0;
    while (Q.length && n++ < far) {
      let m = 0;
      for (let i = 1; i < Q.length; i++) if (Q[i][0] < Q[m][0]) m = i;
      const [d, v] = Q.splice(m, 1)[0];
      if (v === b) return d;
      if (d > D.get(v)) continue;
      for (const i of N[v].edges) {
        if (i === x || (car && !carWay(E[i]))) continue;
        const e = E[i],
          w = e.a === v ? e.b : e.a,
          l = d + (len[i] || g.length(e));
        if (l < far && l < (D.get(w) ?? 1e9)) {
          D.set(w, l);
          Q.push([l, w]);
        }
      }
    }
    return Infinity;
  };
  const count = {
    moved: 0,
    removed: 0,
    merged: 0,
    stubs: 0,
    left: 0,
    pushed: 0,
    hooked: 0,
    buried: 0,
    curves: 0,
    squared: 0,
    legs: 0,
    sharp: 0,
    even: 0,
    needless: 0,
  };
  let dirty = new Set(),
    hold = new Set();
  const touch = (q) => {
    dirty.add(q.id);
    hold.add(q.id);
  };
  const drop = (e, k = 'removed') => {
    const A = N[e.a],
      B = N[e.b];
    g.removeEdge(e);
    p2[e.id] = base[e.id] = null;
    touch(A);
    touch(B);
    count[k]++;
    for (const q of [A, B])
      if (q.edges.length === 1) {
        const f = E[q.edges[0]];
        if (minor(f) && p2[f.id] && len[f.id] < 32) drop(f, 'stubs');
        else if (q.kind <= K.END) q.kind = K.END;
      }
  };
  /** Node b goes into node a: the streets of b end at a. */
  const merge = (e) => {
    let a = N[e.a],
      b = N[e.b];
    if (e.x?.lc || e.x?.foot) return false;
    const rank = (q) => -top(q) * 10 + q.edges.length + (q.kind === K.ROUNDABOUT ? 1000 : 0);
    if (rank(b) > rank(a)) [a, b] = [b, a];
    if (
      b.kind === K.ROUNDABOUT ||
      b.edges.some((i) => !flat(E[i]) || E[i].st !== 'G') ||
      a.edges.some((i) => !flat(E[i]))
    )
      return false;
    g.removeEdge(e);
    p2[e.id] = base[e.id] = null;
    join(a, b);
    count.merged++;
    return true;
  };
  /** The streets of node b end at node a. */
  const join = (a, b) => {
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    for (const i of b.edges.slice()) {
      const f = E[i],
        o = other(f, b);
      touch(o);
      if (o === a) {
        g.removeEdge(f);
        p2[i] = base[i] = null;
        continue;
      }
      const twin = a.edges.map((j) => E[j]).find((q) => other(q, a) === o && Math.abs(len[q.id] - len[i]) < 30);
      if (twin && minor(f)) {
        g.removeEdge(f);
        p2[i] = base[i] = null;
        continue;
      }
      if (twin && (minor(twin) || Math.abs(len[twin.id] - len[i]) < 6)) {
        g.removeEdge(twin);
        p2[twin.id] = base[twin.id] = null;
      }
      const st = f.a === b.id;
      let p = st ? f.pts : f.pts.slice().reverse(),
        s = 0,
        k = 1;
      const cut = d * 1.7 + 4;
      while (k < p.length - 1 && (s += Math.hypot(p[k][0] - p[k - 1][0], p[k][2] - p[k - 1][2])) < cut) k++;
      p = [[a.x, a.y, a.z], ...p.slice(k)];
      f.pts = st ? p : p.reverse();
      if (st) f.a = a.id;
      else f.b = a.id;
      a.edges.push(i);
      load(i);
    }
    b.edges = [];
    if (b.ctrl === 1 || !a.ctrl) a.ctrl = b.ctrl || a.ctrl;
    if (a.kind <= K.END) a.kind = K.JUNCTION;
    touch(a);
    hold.add(b.id);
  };
  /** The free end of a short approach is a bridge head or tunnel portal: move that point further along the structure. */
  const stretch = (e, need) => {
    if (!(need > 0.5)) return false;
    /* long enough already: it would run backwards beyond its own start */ for (const [q, st] of [
      [N[e.b], false],
      [N[e.a], true],
    ]) {
      if (q.edges.length !== 2 || trim[e.id * 2 + (st ? 0 : 1)] > 0) continue;
      const f = E[q.edges.find((i) => i !== e.id)];
      if (!f || f.dead || g.length(f) < need + 12) continue;
      if (flat(e) && flat(f)) {
        const [ux, uz] = dir(e.id, q),
          [vx, vz] = dir(f.id, q);
        if (ux * vx + uz * vz > -0.5) continue;
      }
      /* not around a sharp corner: the piece would run back */ const fs =
          f.a === q.id ? f.pts : f.pts.slice().reverse(),
        m = [];
      let s = 0,
        k = 1;
      for (; k < fs.length; k++) {
        const l = Math.hypot(fs[k][0] - fs[k - 1][0], fs[k][2] - fs[k - 1][2]);
        if (s + l >= need) {
          const t = (need - s) / l;
          m.push(fs[k - 1].map((v, d) => v + (fs[k][d] - v) * t));
          break;
        }
        s += l;
        m.push(fs[k]);
      }
      const p = m[m.length - 1],
        rest = [p.slice(), ...fs.slice(k)],
        own = st ? e.pts.slice().reverse() : e.pts.slice();
      own.push(...m);
      q.x = p[0];
      q.y = p[1];
      q.z = p[2];
      e.pts = st ? own.reverse() : own;
      f.pts = f.a === q.id ? rest : rest.reverse();
      load(e.id);
      load(f.id);
      touch(N[e.a]);
      touch(N[e.b]);
      touch(other(f, q));
      count.moved++;
      return true;
    }
    return false;
  };
  const bend = (i, q) => {
    const [x, z] = dir(i, q);
    let m = Math.PI,
      w = null;
    for (const j of armsOf(q)) {
      if (j === i) continue;
      const [u, v] = dir(j, q),
        t = Math.acos(Math.max(-1, Math.min(1, x * u + z * v)));
      if (t < m) {
        m = t;
        w = j;
      }
    }
    return [m, w];
  };
  /** All nodes whose junction may have changed. */ const around = () => {
    const near = new Set(dirty);
    for (const v of dirty)
      for (const i of N[v].edges) {
        near.add(E[i].a);
        near.add(E[i].b);
      }
    return [...near]
      .sort((a, b) => a - b)
      .map((v) => N[v])
      .filter((q) => q.edges.length);
  };
  const fix = (i) => {
    const e = E[i],
      A = N[e.a],
      B = N[e.b];
    if (e.dead || hold.has(e.a) || hold.has(e.b)) return;
    for (const q of [A, B])
      if (q.turn) {
        q.turn = 0;
        touch(q);
        return;
      }
    const L = polyLen(p2[i]);
    if ((trim[i * 2] === 0 || trim[i * 2 + 1] === 0) && stretch(e, trim[i * 2] + trim[i * 2 + 1] - L + 3)) return;
    if (inTrack(i, 0) || inTrack(i, 1)) {
      for (const [q, k] of [
        [A, 0],
        [B, 1],
      ]) {
        if (!inTrack(i, k) || hold.has(q.id)) continue;
        const [ux, uz] = dir(i, q),
          side = q.edges
            .filter(
              (j) =>
                j !== i &&
                p2[j] &&
                minor(E[j]) &&
                E[j].st === 'G' &&
                !E[j].x?.lc &&
                !hold.has(E[j].a) &&
                !hold.has(E[j].b),
            )
            .sort((x, y) => {
              const c = (j) => {
                const [vx, vz] = dir(j, q);
                return ux * vx + uz * vz < -0.8 ? 1 : 0;
              };
              return c(x) - c(y) || weight(E[x]) - weight(E[y]);
            })
            .find((j) => way(E[j].a, E[j].b, j) < Infinity);
        if (side !== undefined) {
          drop(E[side]);
          count.track = (count.track || 0) + 1;
        }
      }
      if (dirty.has(e.a) || dirty.has(e.b)) return;
      if (minor(e) && way(e.a, e.b, i, 1500) < Infinity) {
        drop(e);
        count.gates = (count.gates || 0) + 1;
      }
      return;
    }
    const [ta, ja] = bend(i, A),
      [tb, jb] = bend(i, B),
      sharp = 0.75; // 43 degrees
    const free = (f) => minor(f) && f.st === 'G' && way(f.a, f.b, f.id) < Infinity; // a street that nobody needs
    if (minor(e) && !(L < 30 && ta > sharp && tb > sharp)) {
      if (free(e)) {
        drop(e);
        return;
      }
    } else if (!minor(e))
      for (const [t, j, k] of [
        [ta, ja, 0],
        [tb, jb, 1],
      ].sort((p, q) => p[0] - q[0]))
        if (
          j !== null &&
          t < 1.05 &&
          trim[i * 2 + k] > 0.3 * L &&
          free(E[j]) &&
          !hold.has(E[j].a) &&
          !hold.has(E[j].b)
        ) {
          drop(E[j]);
          return;
        }
    if (L < (minor(e) ? 45 : 60) && merge(e)) return;
    for (const j of [ja, jb])
      if (j !== null && free(E[j]) && !hold.has(E[j].a) && !hold.has(E[j].b)) {
        drop(E[j]);
        return;
      }
    if (minor(e) && free(e)) drop(e);
  };
  const H = ctx.height('terrain_raw.f32'),
    lay = (e, p) => {
      const y = profile(e.pts),
        k = polyLen(e.pts.map((q) => [q[0], q[2]])) / (polyLen(p) || 1);
      let s = 0;
      e.pts = p.map((q, i) => {
        if (i) s += dist2(p[i - 1], q);
        return [q[0], y(s * k), q[1]];
      });
      load(e.id);
    };
  /** A main road changes its section at junctions only: where the junction is gone, the shorter piece up to the next one (at most 400 m) takes the section of the other. */
  const even = (l) => {
    for (const q of l) {
      if (q.edges.length !== 2) continue;
      const A = q.edges.map((i) => E[i]);
      if (
        A[0] === A[1] ||
        Math.abs(A[0].w - A[1].w) < 0.05 ||
        A.some((e) => minor(e) || !flat(e) || e.cls > R.COLLECTOR || e.x?.foot || e.x?.lc)
      )
        continue;
      const run = A.map((e) => {
          const o = [[e, e.a === q.id]];
          let v = other(e, q),
            L = len[e.id];
          while (v.edges.length === 2 && v !== q && L < 400) {
            const f = E[v.edges.find((i) => i !== o[o.length - 1][0].id)];
            if (!f || minor(f) || !flat(f) || Math.abs(f.w - e.w) > 0.05) break;
            o.push([f, f.a === v.id]);
            L += len[f.id];
            v = other(f, v);
          }
          return { o, L };
        }),
        k = run[0].L < run[1].L ? 0 : 1,
        m = A[1 - k],
        out = m.a !== q.id; /* m runs into q: the other piece goes on from it */
      if (run[k].L >= 400) continue;
      count.even++;
      for (const [e, st] of run[k].o) {
        const same = out === st;
        Object.assign(e, {
          cls: m.cls,
          w: m.w,
          med: m.med,
          lf: same ? m.lf : m.lb,
          lb: same ? m.lb : m.lf,
          swL: same ? m.swL : m.swR,
          swR: same ? m.swR : m.swL,
        });
        touch(N[e.a]);
        touch(N[e.b]);
      }
    }
  };
  /** Nodes with two arms are points of a road, not junctions: the road runs through them in a curve. */
  const ease = (l) => {
    for (const q of l) {
      if (q.edges.length !== 2 || q.kind === K.ROUNDABOUT) continue;
      const [e, f] = q.edges.map((i) => E[i]);
      if (e === f || !flat(e) || !flat(f) || e.x?.lc || f.x?.lc || e.cls === R.STAIR || f.cls === R.STAIR) continue;
      const small = minor(e) || minor(f);
      if (small && bend(e.id, q)[0] < 2.36) continue; // a corner of a street
      const ea = e.b === q.id,
        fa = f.a === q.id,
        r = through(
          ea ? base[e.id] : base[e.id].slice().reverse(),
          fa ? base[f.id] : base[f.id].slice().reverse(),
          Math.max(bow(e.cls), bow(f.cls)),
          small ? { far: 25, off: 2.5 } : { far: 130, off: 45 },
        );
      if (!r) continue;
      lay(e, ea ? r[0] : r[0].reverse());
      lay(f, fa ? r[1] : r[1].reverse());
      [q.x, q.z] = fa ? base[f.id][0] : base[f.id][base[f.id].length - 1];
      count.curves++;
    }
  };
  // a street never ends at an expressway or at the middle of a ramp (stage 40 joins some to the nearest node)
  for (const q of N) {
    const fast = q.edges.some((i) => E[i].cls <= R.RAMP);
    if (fast && q.edges.every((i) => E[i].cls <= R.RAMP || minor(E[i])))
      for (const i of q.edges.slice()) if (minor(E[i])) drop(E[i], 'buried');
  }
  /** The end v of a main road lay deep in the ground because of a junction that is gone: it comes back to the surface, the road behind it climbs with 4 %. */
  const lift = (v) => {
    const up = H.at(v.x, v.z) - v.y;
    let far = up / 0.04;
    if (up < 1) return;
    const D = new Map([[v.id, 0]]),
      Q = [v.id],
      S = new Set();
    while (Q.length) {
      const u = Q.shift();
      for (const i of N[u].edges) {
        const e = E[i],
          w = e.a === u ? e.b : e.a,
          d = D.get(u) + len[i];
        if (minor(e) || !flat(e)) continue;
        if (e.x?.hold) {
          far = Math.min(far, Math.max(60, D.get(u)));
          continue;
        }
        S.add(i);
        if (d < far && d < (D.get(w) ?? 1e9)) {
          D.set(w, d);
          Q.push(w);
        }
      }
    }
    for (const i of S) {
      const e = E[i],
        a = D.get(e.a) ?? far,
        b = D.get(e.b) ?? far,
        L = g.length(e);
      let l = 0;
      e.pts.forEach((p, k) => {
        if (k) l += Math.hypot(p[0] - e.pts[k - 1][0], p[2] - e.pts[k - 1][2]);
        p[1] += up * Math.max(0, 1 - Math.min(a + l, b + L - l) / far);
      });
    }
    for (const [u, d] of D) N[u].y += up * Math.max(0, 1 - d / far);
  };
  // no junction deep inside a hill: the least road of the three leaves the tunnel, with what led only to it
  for (const q of N)
    while (q.edges.length > 2) {
      const A = q.edges.map((i) => E[i]);
      if (A.filter((e) => e.st === 'T').length < 2 || H.at(q.x, q.z) - q.y < 6) break;
      const e = A.sort(
        (a, b) =>
          ROAD_LIST[a.cls].pr - ROAD_LIST[b.cls].pr || (b.x?.old || 0) - (a.x?.old || 0) || g.length(a) - g.length(b),
      ).find((f) => way(f.a, f.b, f.id, 6000) < Infinity);
      if (!e) break;
      let v = [N[e.a], N[e.b]].find((w) => w !== q);
      drop(e, 'buried');
      while (v.edges.length === 1 && !minor(E[v.edges[0]])) {
        const f = E[v.edges[0]],
          w = other(f, v);
        drop(f, 'buried');
        v = w;
      }
      if (v.edges.some((i) => !minor(E[i])) && v.edges.every((i) => E[i].st !== 'T')) lift(v);
    }
  /** Two main roads side by side in one strip of land are one road: the pieces that come first in the list go, what hung on it joins the other. */
  const twins = () => {
    const M = E.filter(
        (e) => flat(e) && !minor(e) && e.st === 'G' && !e.x?.foot && !e.x?.lc && e.cls <= R.COLLECTOR && base[e.id],
      ),
      X = new SpatialGrid(60),
      half = (e) => e.w / 2 + sw(e),
      off = new Set(),
      V = new Set();
    for (const e of M)
      for (let k = 1; k < base[e.id].length; k++) {
        const a = base[e.id][k - 1],
          b = base[e.id][k];
        X.insert(
          { e, a, b },
          Math.min(a[0], b[0]) - 20,
          Math.min(a[1], b[1]) - 20,
          Math.max(a[0], b[0]) + 20,
          Math.max(a[1], b[1]) + 20,
        );
      }
    for (const e of M) {
      const n = Math.max(2, Math.ceil(len[e.id] / 5));
      let hit = 0;
      for (let k = 0; k < n; k++) {
        const c = pointAt(base[e.id], ((k + 0.5) * len[e.id]) / n);
        let on = false;
        X.query(c.x, c.z, c.x, c.z, (t) => {
          const f = t.e;
          if (
            on ||
            f === e ||
            off.has(f) ||
            f.a === e.a ||
            f.a === e.b ||
            f.b === e.a ||
            f.b === e.b ||
            dist2(t.a, t.b) < 1
          )
            return;
          const l = dist2(t.a, t.b),
            cos = Math.abs(((t.b[0] - t.a[0]) * c.dx + (t.b[1] - t.a[1]) * c.dz) / l),
            q = closestOnLine([t.a, t.b], c.x, c.z);
          if (cos > 0.94 && q.d < (half(e) + half(f)) * 0.75) on = true;
        });
        if (on) hit++;
      }
      if (hit > n * 0.6 && len[e.id] > 12) off.add(e);
    }
    let m = 0;
    for (const e of off) {
      V.add(e.a);
      V.add(e.b);
      m += len[e.id];
      g.removeEdge(e);
      p2[e.id] = base[e.id] = null;
    }
    for (const v of V) {
      const q = N[v];
      if (!q.edges.length || q.edges.some((i) => !flat(E[i]))) continue;
      let best = null;
      X.query(q.x, q.z, q.x, q.z, (t) => {
        if (t.e.dead || !base[t.e.id] || t.e.a === v || t.e.b === v) return;
        const c = closestOnLine(base[t.e.id], q.x, q.z);
        if (c.d < 30 && (!best || c.d < best.c.d)) best = { c, h: t.e };
      });
      if (!best) continue;
      const { c, h } = best;
      let a = c.s < 16 ? N[h.a] : c.s > len[h.id] - 16 ? N[h.b] : null;
      if (!a) {
        const r = g.splitEdge(h, c.s);
        p2[h.id] = base[h.id] = null;
        a = r.node;
        a.kind = K.JUNCTION;
        a.ctrl = KC.STOP;
        load(r.e1.id);
        load(r.e2.id);
        for (const e of [r.e1, r.e2])
          for (let k = 1; k < base[e.id].length; k++) {
            const u = base[e.id][k - 1],
              w = base[e.id][k];
            X.insert(
              { e, a: u, b: w },
              Math.min(u[0], w[0]) - 20,
              Math.min(u[1], w[1]) - 20,
              Math.max(u[0], w[0]) + 20,
              Math.max(u[1], w[1]) + 20,
            );
          }
      }
      if (a !== q) join(a, q);
    }
    // where the road that went led on, the gap to the one that stays is closed
    const one = (q) => {
      const l = q.edges.map((i) => E[i]).filter((e) => flat(e) && !minor(e) && e.cls <= R.AVENUE);
      return l.length === 1 ? l[0] : null;
    };
    for (const v of V) {
      const q = N[v],
        f = one(q);
      if (!f) continue;
      const [ux, uz] = dir(f.id, q);
      let b = null;
      for (const h of M) {
        if (h.dead || h === f || !base[h.id]) continue;
        for (const w of [N[h.a], N[h.b]]) {
          const d = Math.hypot(w.x - q.x, w.z - q.z);
          if (
            d < 3 ||
            d > 90 ||
            w === other(f, q) ||
            !one(w) ||
            ((w.x - q.x) * ux + (w.z - q.z) * uz) / d > -0.3 ||
            (b && d >= b.d)
          )
            continue;
          b = { d, w };
        }
      }
      if (!b) continue;
      const same = f.b === v,
        e = g.addEdge(
          q,
          b.w,
          f.cls,
          [
            [q.x, q.y, q.z],
            [b.w.x, b.w.y, b.w.z],
          ],
          {
            w: f.w,
            med: f.med,
            lf: same ? f.lf : f.lb,
            lb: same ? f.lb : f.lf,
            swL: same ? f.swL : f.swR,
            swR: same ? f.swR : f.swL,
            dist: 0,
            st: 'G',
            lvl: 0,
            name: f.name,
          },
        );
      load(e.id);
      for (const w of [q, b.w]) if (w.kind <= K.END) w.kind = w.edges.length > 2 ? K.JUNCTION : K.JOINT;
    }
    if (off.size) ctx.log('main roads side by side that became one', off.size, 'pieces', Math.round(m), 'm');
  };
  twins();
  // two streets that reach a road from opposite sides less than 15 m apart meet it in one crossing
  const across = (e) => {
    if (e.dead || !flat(e) || e.st !== 'G' || len[e.id] >= 15) return false;
    const side = (q) => {
        if (q.edges.length !== 3 || q.kind === K.ROUNDABOUT) return 0;
        const [x, z] = dir(e.id, q),
          l = q.edges.filter((i) => i !== e.id),
          on = l.filter((i) => {
            const [u, v] = dir(i, q);
            return u * x + v * z < -0.8;
          });
        if (on.length !== 1 || l.some((i) => !p2[i])) return 0;
        const [u, v] = dir(
          l.find((i) => i !== on[0]),
          q,
        );
        return Math.sign(u * z - v * x) * (q.id === e.a ? 1 : -1);
      },
      a = side(N[e.a]);
    return a && a === -side(N[e.b]);
  };
  for (const e of E) if (across(e) && !hold.has(e.a) && !hold.has(e.b) && merge(e)) count.legs++;
  /** Two pieces of one street that meet at a mere point become one piece, so that its course has room for curves: always when they are alike, a piece shorter than 25 m also when it differs a little. */
  const dissolve = (l) => {
    for (const q of l) {
      if (q.edges.length !== 2 || q.kind === K.ROUNDABOUT || q.turn) continue;
      let [e, f] = q.edges.map((i) => E[i]);
      if (
        e === f ||
        e.cls !== f.cls ||
        [e, f].some(
          (h) =>
            !base[h.id] ||
            !minor(h) ||
            !flat(h) ||
            h.st !== 'G' ||
            h.x?.lc ||
            h.x?.foot ||
            h.x?.kind ||
            h.cls === R.STAIR ||
            other(h, q).turn,
        ) ||
        len[e.id] + len[f.id] > 420
      )
        continue;
      if (len[f.id] > len[e.id]) [e, f] = [f, e];
      const o1 = other(e, q),
        o2 = other(f, q),
        brief = len[f.id] < 25,
        own = (h) => {
          const { turn, ...x } = h.x || {};
          void turn;
          return JSON.stringify(x);
        };
      if (o1 === o2) continue;
      if (
        Math.abs(e.w - f.w) > (brief ? 2.1 : 0.05) ||
        (!brief && (e.name !== f.name || own(e) !== own(f) || Math.abs(sw(e) - sw(f)) > 0.05))
      )
        continue;
      const ea = e.b === q.id,
        fa = f.a === q.id,
        on = [ea ? e.lf : e.lb, ea ? e.lb : e.lf],
        off = [fa ? f.lf : f.lb, fa ? f.lb : f.lf];
      if (on[0] > 0 !== off[0] > 0 || on[1] > 0 !== off[1] > 0) continue;
      const [ux, uz] = dir(e.id, q),
        [vx, vz] = dir(f.id, q);
      if (ux * vx + uz * vz > 0.2) continue;
      const p = [...(ea ? e.pts : e.pts.slice().reverse()), ...(fa ? f.pts : f.pts.slice().reverse()).slice(1)];
      g.removeEdge(f);
      p2[f.id] = base[f.id] = null;
      if (f.x?.turn) e.x = { ...e.x, turn: 1 };
      e.pts = ea ? p : p.reverse();
      q.edges = [];
      if (ea) e.b = o2.id;
      else e.a = o2.id;
      o2.edges.push(e.id);
      load(e.id);
      dirty.delete(q.id);
      touch(o1);
      touch(o2);
      count.pieces = (count.pieces || 0) + 1;
    }
  };
  /** Streets nobody needs: one that runs beside another road with no room for a house between the two (a lane along a park beside the avenue, two border streets of neighbouring parts of the land), and
   *  one of two side streets that meet a trunk road less than 30 m apart. */
  const needless = () => {
    const X = new SpatialGrid(60),
      half = (e) => e.w / 2 + sw(e),
      free = (f) =>
        minor(f) &&
        f.st === 'G' &&
        !f.x?.lc &&
        !f.x?.kind &&
        !f.x?.foot &&
        f.cls !== R.STAIR &&
        f.cls !== R.PEDESTRIAN &&
        (N[f.a].edges.length === 1 || N[f.b].edges.length === 1 || way(f.a, f.b, f.id, 2500) < Infinity);
    for (const e of E)
      if (base[e.id] && e.cls !== R.STAIR)
        for (let k = 1; k < base[e.id].length; k++) {
          const a = base[e.id][k - 1],
            b = base[e.id][k];
          X.insert({ e, a, b }, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]));
        }
    const bars = new SpatialGrid(80);
    for (const l of ctx.has('rail.json') ? ctx.readJSON('rail.json').lines : [])
      for (let i = 1; i < l.pts.length; i++)
        if (l.st[i - 1] !== 'T') {
          const a = [l.pts[i - 1][0], l.pts[i - 1][2]],
            b = [l.pts[i][0], l.pts[i][2]];
          bars.insert([a, b], Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]));
        }
    const WM = ctx.readArr('water_mask.u8'),
      wet = (x, z) => WM[Math.round((z + 24000) / 10) * 4801 + Math.round((x + 24000) / 10)] > 0;
    let n = 0,
      m = 0,
      crowd = 0;
    /** share of street e that has another road close beside it on one side */ const beside = (e) => {
      const L = len[e.id],
        k = Math.max(3, Math.ceil(L / 9)),
        hit = [0, 0],
        h = half(e);
      let main = false;
      for (let i = 0; i < k; i++) {
        const c = pointAt(base[e.id], ((i + 0.5) * L) / k),
          D = [1e9, 1e9];
        X.query(c.x - 34, c.z - 34, c.x + 34, c.z + 34, (t) => {
          const f = t.e;
          if (f === e || f.dead || !base[f.id]) return;
          const l = dist2(t.a, t.b);
          if (l < 0.5 || Math.abs(((t.b[0] - t.a[0]) * c.dx + (t.b[1] - t.a[1]) * c.dz) / l) < 0.93) return;
          const q = closestOnLine([t.a, t.b], c.x, c.z);
          if (q.t <= 0 || q.t >= 1) return;
          const d = q.d - h - half(f);
          if (d > 8.5) return;
          const side = (q.x - c.x) * c.dz - (q.z - c.z) * c.dx > 0 ? 0 : 1;
          if (d < D[side]) {
            D[side] = d;
            if (weight(f) < weight(e) && free(f)) return;
            if (
              wet((q.x + c.x) / 2, (q.z + c.z) / 2) ||
              bars.query(
                Math.min(q.x, c.x),
                Math.min(q.z, c.z),
                Math.max(q.x, c.x),
                Math.max(q.z, c.z),
                (r) => !!segInt([c.x, c.z], [q.x, q.z], r[0], r[1]),
              )
            ) {
              D[side] = 1e9;
              return;
            }
            if (!minor(f)) main = true;
          }
        });
        for (const s of [0, 1]) if (D[s] < 1e9) hit[s]++;
      }
      return { share: Math.max(...hit) / k, main };
    };
    const go = (e) => {
      m += len[e.id];
      n++;
      drop(e, 'needless');
    };
    for (const e of E.filter((f) => base[f.id] && minor(f) && len[f.id] > 34 && f.cls !== R.PEDESTRIAN).sort(
      (a, b) => weight(a) - weight(b),
    ))
      if (!e.dead && beside(e).share > 0.72 && free(e)) go(e);
    for (const e of E) {
      if (e.dead || e.cls !== R.TRUNK || !flat(e) || e.st !== 'G' || len[e.id] >= 30 || e.x?.lc) continue;
      const side = [N[e.a], N[e.b]].map((q) => q.edges.map((i) => E[i]).filter((f) => f !== e && f.cls !== R.TRUNK));
      if (side.some((l) => !l.length || l.some((f) => !flat(f) || !minor(f)))) continue;
      const f = side
        .flat()
        .filter((q) => q.cls >= R.STREET && len[q.id] < 150 && free(q))
        .sort((a, b) => weight(a) - weight(b))[0];
      if (f) {
        drop(f, 'needless');
        crowd++;
      }
    }
    ctx.log(
      'streets nobody needs: beside another road',
      n,
      'km',
      (m / 1000).toFixed(1),
      'side streets crowded on a trunk road',
      crowd,
    );
  };
  /** Roads in tunnels and on decks, and the feet of ramps: their kinks become curves too, the heights along the road stay. */
  const decks = () => {
    const plan = (e) => e.pts.map((v) => [v[0], v[2]]),
      sharp = (l) =>
        l.some((v, k) => {
          if (!k || k === l.length - 1) return false;
          const a = Math.atan2(v[1] - l[k - 1][1], v[0] - l[k - 1][0]),
            b = Math.atan2(l[k + 1][1] - v[1], l[k + 1][0] - v[0]);
          return Math.cos(a - b) < 0.9945;
        });
    for (const q of N) {
      if (q.edges.length !== 2 || q.kind > K.END) continue;
      const [e, f] = q.edges.map((i) => E[i]);
      if (
        e === f ||
        (flat(e) && flat(f)) ||
        [e, f].some((h) => h.cls < R.RAMP || h.cls === R.STAIR || h.cls === R.PEDESTRIAN || h.x?.lc)
      )
        continue;
      const ea = e.b === q.id,
        fa = f.a === q.id,
        a = plan(e),
        b = plan(f),
        r = through(ea ? a : a.reverse(), fa ? b : b.reverse(), Math.max(bow(e.cls), bow(f.cls)), {
          far: 13,
          off: 1.7,
        });
      if (!r) continue;
      [q.x, q.z] = r[1][0];
      lay(e, ea ? r[0] : r[0].reverse());
      lay(f, fa ? r[1] : r[1].reverse());
      count.curves++;
    }
    for (const e of E) {
      if (e.dead || flat(e) || e.cls < R.TRUNK || e.cls === R.STAIR || e.cls === R.PEDESTRIAN) continue;
      const l = plan(e);
      if (sharp(l)) lay(e, rounded(l, bow(e.cls) * (minor(e) ? 1 : 3)));
    }
  };
  needless();
  dissolve(N);
  even(N);
  decks();
  ease(N);
  // the wide curves of the main roads come first: everything beside them (streets, plates, tests for overlaps) then sees the road where it will be
  for (const e of E)
    if (flat(e) && !minor(e) && !e.x?.foot && base[e.id].length > 2) {
      const l = rounded(base[e.id], bow(e.cls) * 3);
      if (l.length !== base[e.id].length) lay(e, l);
    }
  const half = (e, l) => e.w / 2 + (l ? e.swL : e.swR);
  /** Parts of ramps, viaducts and tunnels where no street has room above or below. */
  const lows = () => {
    const low = [];
    for (const e of E) {
      if (e.dead || flat(e)) continue;
      const p = resample(
          e.pts.map((q) => [q[0], q[2], q[1]]),
          6,
        ),
        on = p.map((q) => Math.abs(q[2] - H.at(q[0], q[1])) < 5.2);
      let r = [];
      p.forEach((q, k) => {
        if (on[k]) r.push([q[0], q[1]]);
        if ((!on[k] || k === p.length - 1) && r.length) {
          if (r.length > 1) low.push({ id: e.id, p: r, hl: half(e, 1), hr: half(e, 0) });
          r = [];
        }
      });
    }
    return low;
  };
  let low = lows();
  let G = null;
  const grid = () => {
    if (G) return G;
    G = new SpatialGrid(60);
    E.forEach((e, i) => {
      if (!base[i]) return;
      for (let k = 1; k < base[i].length; k++) {
        const a = base[i][k - 1],
          b = base[i][k];
        G.insert({ i, a, b }, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]));
      }
    });
    return G;
  };
  const still = new SpatialGrid(80);
  /* what no road may touch: { a, b, h: half width } */ for (const l of low)
    for (let i = 1; i < l.p.length; i++) {
      const a = l.p[i - 1],
        b = l.p[i],
        h = Math.max(l.hl, l.hr);
      still.insert(
        { a, b, h },
        Math.min(a[0], b[0]) - h,
        Math.min(a[1], b[1]) - h,
        Math.max(a[0], b[0]) + h,
        Math.max(a[1], b[1]) + h,
      );
    }
  for (const l of ctx.has('rail.json') ? ctx.readJSON('rail.json').lines : [])
    for (let i = 1; i < l.pts.length; i++) {
      const a = [l.pts[i - 1][0], l.pts[i - 1][2]],
        b = [l.pts[i][0], l.pts[i][2]],
        h = ((l.tracks || 1) * 4.4) / 2 + 1;
      if (l.st[i - 1] !== 'T')
        still.insert(
          { a, b, h },
          Math.min(a[0], b[0]) - h,
          Math.min(a[1], b[1]) - h,
          Math.max(a[0], b[0]) + h,
          Math.max(a[1], b[1]) + h,
        );
    }
  const far = (t, x, z) => closestOnLine([t.a, t.b], x, z).d;
  // ---- streets that meet at less than 46 degrees: the lesser one leaves the junction in a better direction and swings back to its course
  const clear = (e, pts, m) => {
    const h = e.w / 2 + sw(e) + 0.4;
    let s = 0;
    for (let k = 1; k < pts.length && s < m; k++) {
      s += dist2(pts[k - 1], pts[k]);
      const [x, z] = pts[k];
      let ok = true;
      grid().query(x - h - 18, z - h - 18, x + h + 18, z + h + 18, (t) => {
        const f = E[t.i];
        if (!ok || !base[t.i] || f === e) return;
        let d = h + f.w / 2 + sw(f);
        for (const v of [e.a, e.b])
          if (v === f.a || v === f.b)
            d = Math.min(
              d,
              Math.hypot(x - N[v].x, z - N[v].z) * 0.55 - 2,
            ); /* an arm of the same junction: it opens like a fan */
        if (far(t, x, z) < d) ok = false;
      });
      if (ok)
        still.query(x - h, z - h, x + h, z + h, (t) => {
          if (far(t, x, z) < h + t.h) ok = false;
        });
      if (!ok) return false;
    }
    return true;
  };
  const square = (l) => {
    for (const q of l) {
      if (q.edges.length < 3 || q.kind === K.ROUNDABOUT || q.edges.some((i) => !p2[i])) continue;
      for (let guard = 0; guard < 3; guard++) {
        const A = q.edges
            .map((i) => {
              const e = E[i],
                st = e.a === q.id;
              let r = 0;
              for (const j of q.edges) if (j !== i) r = Math.max(r, E[j].w / 2 + sw(E[j]));
              r = Math.min(len[i] * 0.46, r + EXTRA[e.cls]);
              const c = pointAt(base[i], st ? r : len[i] - r);
              return { e, r, f: Math.atan2(c.z - q.z, c.x - q.x) };
            })
            .sort((a, b) => a.f - b.f),
          n = A.length,
          gap = (k) => (A[(k + 1) % n].f - A[k % n].f + 4 * Math.PI) % (2 * Math.PI);
        let k = 0;
        for (let i = 1; i < n; i++) if (gap(i) < gap(k)) k = i;
        const g0 = gap(k);
        if (g0 > 0.8) break;
        let done = false;
        for (const [v, sg] of [
          [(k + 1) % n, 1],
          [k, -1],
        ].sort((a, b) => weight(A[a[0]].e) - weight(A[b[0]].e))) {
          const { e, r, f } = A[v],
            g1 = sg > 0 ? gap(v) : gap((v + n - 1) % n),
            t = Math.min(1.2, (g0 + g1) / 2);
          if (t < 0.72 || e.st !== 'G' || e.x?.lc || e.x?.foot || e.cls === R.STAIR) continue;
          const small = minor(e),
            st = e.a === q.id,
            o = other(e, q),
            p = st ? base[e.id] : base[e.id].slice().reverse();
          for (const w of [1, 0.75, 0.5]) {
            const a = g0 + (t - g0) * w;
            if (a < 0.72) break;
            const h = f + sg * (a - g0),
              c = swung(
                p,
                [Math.cos(h), Math.sin(h)],
                r,
                small ? 15.5 : bow(e.cls),
                len[e.id] - (o.edges.length > 2 ? 14 : 3),
                small ? [14, 20, 27, 35, 45, 60] : [40, 60, 85, 110, 140, 180],
              );
            if (!c || !clear(e, c.p, c.m)) continue;
            lay(e, st ? c.p : c.p.reverse());
            done = true;
            count.squared++;
            break;
          }
          if (done) break;
        }
        if (!done) break;
      }
    }
  };
  /** Signals go with the junction they were for; where a road with four lanes meets other main roads there is one, unless the next is nearer than 100 m. */
  const lights = (l) => {
    let S = null;
    const signals = () => S || (S = N.filter((o) => o.ctrl === KC.SIGNAL && o.edges.length));
    for (const q of l) {
      const A = q.edges.map((i) => E[i]);
      if (q.ctrl === KC.SIGNAL) {
        if (A.length < 3) q.ctrl = KC.NONE;
      } else if (
        A.length > 2 &&
        A.every(flat) &&
        q.kind !== K.ROUNDABOUT &&
        A.filter((e) => !minor(e) && !e.x?.foot && e.cls <= R.COLLECTOR).length > 2 &&
        A.some((e) => e.lf + e.lb > 3) &&
        !signals().some((o) => o.ctrl === KC.SIGNAL && Math.hypot(o.x - q.x, o.z - q.z) < 100)
      ) {
        q.ctrl = KC.SIGNAL;
        signals().push(q);
      }
    }
  };
  square(N);
  G = null;
  lights(N);
  // ---- a small street that ends (x.turn) gets a turning place where the ground is free and even enough, some metres back if need be; otherwise it ends as it is
  const W = ctx.readArr('water_mask.u8');
  const heads = [],
    HG = new SpatialGrid(60) /* heads by place; their nodes may move a few metres later */,
    fits = (e, x, z, r) => {
      const m = r + sw(e) + 0.8;
      let ok = true;
      HG.query(x - m - 24, z - m - 24, x + m + 24, z + m + 24, (h) => {
        if (ok && h.e !== e && !h.e.dead && Math.hypot(h.q.x - x, h.q.z - z) < m + h.m) ok = false;
      });
      if (!ok) return false;
      grid().query(x - m - 20, z - m - 20, x + m + 20, z + m + 20, (t) => {
        const f = E[t.i];
        if (ok && base[t.i] && f !== e && far(t, x, z) < m + f.w / 2 + sw(f)) ok = false;
      });
      if (!ok) return false;
      still.query(x - m, z - m, x + m, z + m, (t) => {
        if (far(t, x, z) < m + t.h) ok = false;
      });
      let lo = 1e9,
        hi = -1e9;
      for (let i = 0; i < 12; i++) {
        const u = x + Math.cos(i * 0.5236) * m,
          v = z + Math.sin(i * 0.5236) * m,
          y = H.at(u, v);
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
        if (W[Math.round((v + 24000) / 10) * 4801 + Math.round((u + 24000) / 10)]) ok = false;
      }
      return ok && hi - lo < 1.8;
    };
  for (const e of E)
    if (
      (e.x?.turn ||
        (base[e.id] &&
          minor(e) &&
          len[e.id] > 110 &&
          !e.x?.kind)) /* long dead ends need one, or no car that drives in comes out again */ &&
      flat(e) &&
      e.st === 'G' &&
      e.lf &&
      e.lb &&
      e.cls >= R.COLLECTOR &&
      e.cls <= R.ALLEY
    )
      for (const q of [N[e.a], N[e.b]]) {
        if (q.edges.length !== 1) continue;
        const r = e.cls === R.STREET || e.cls === R.COLLECTOR ? 6 : 5.5;
        for (const back of [0, 4, 8]) {
          const st = e.a === q.id,
            L = len[e.id];
          if (L - back < 32) break;
          const c = pointAt(base[e.id], st ? back : L - back);
          if (!fits(e, c.x, c.z, r)) continue;
          if (back) {
            lay(e, cut(base[e.id], st ? back : 0, st ? 0 : back));
            q.x = c.x;
            q.z = c.z;
          }
          q.turn = r;
          if (!e.x?.turn) e.x = { ...e.x, turn: 1 };
          {
            const h = { e, q, r, m: r + sw(e) + 0.8 };
            heads.push(h);
            HG.insert(h, q.x, q.z, q.x, q.z);
          }
          break;
        }
      }
  ctx.log('turning places', heads.length, 'of', E.filter((e) => e.x?.turn && !e.dead).length);
  const tidy = () => {
    dissolve([...dirty].map((v) => N[v]));
    const l = [...dirty].map((v) => N[v]).filter((q) => q.edges.length);
    even(l);
    ease(l);
    G = null;
    square(l);
    lights(l);
  };
  await solve(N.filter((q) => q.edges.length));
  let C = clashes(E.keys());
  const first = C.length;
  ctx.log('edges shorter than their junctions', C.length);
  for (let pass = 0; pass < 16 && C.length; pass++) {
    dirty = new Set();
    hold = new Set();
    reachFar = pass < 5 ? 900 : 6000;
    for (const i of C) fix(i);
    if (!dirty.size) break;
    tidy();
    await solve(around());
    C = clashes(E.keys());
  }
  ctx.log('after the repairs', C.length, JSON.stringify(count));
  // ---- roads that lie on top of each other (sidewalks included), also at the feet of ramps, on viaducts and tunnels that are not yet high or deep enough
  const spare = (f) =>
    minor(f) &&
    f.st === 'G' &&
    !f.x?.lc &&
    (N[f.a].edges.length === 1 || N[f.b].edges.length === 1 || way(f.a, f.b, f.id, 3000) < Infinity);
  /** Two edges with a common node; or with neighbouring nodes. */
  const meet2 = (a, b) => a.a === b.a || a.a === b.b || a.b === b.a || a.b === b.b,
    close = (a, b) => {
      for (const u of [a.a, a.b]) {
        if (u === b.a || u === b.b) return true;
        for (const i of N[u].edges) {
          const v = E[i].a === u ? E[i].b : E[i].a;
          if (v === b.a || v === b.b) return true;
        }
      }
      return false;
    };
  // the ends inside the junctions (id + IN) count too, except against roads of the same junction and against the next junction
  const IN = 1e7,
    laps2 = () => {
      const S = [...low],
        at = (e, a, b, id) => {
          const p = cut(p2[e.id], a, b);
          if (p) S.push({ id, p, hl: half(e, 1), hr: half(e, 0) });
        };
      for (const e of E) {
        if (!p2[e.id]) continue;
        const a = trim[e.id * 2],
          b = trim[e.id * 2 + 1],
          L = polyLen(p2[e.id]);
        at(e, a, b, e.id);
        if (a > 0.6) at(e, 0, Math.max(0, L - a), e.id + IN);
        if (b > 0.6) at(e, Math.max(0, L - b), 0, e.id + IN);
      }
      const out = new Map();
      for (const q of overlaps(S, {
        slack: 0.07,
        min: 0.9,
        pair: (a, b) => {
          const A = E[a % IN],
            B = E[b % IN],
            n = (a >= IN) + (b >= IN);
          return A !== B && (flat(A) || flat(B)) && (!n || !(n > 1 ? close(A, B) : meet2(A, B)));
        },
      })) {
        q.a %= IN;
        q.b %= IN;
        const k = Math.min(q.a, q.b) * 1e7 + Math.max(q.a, q.b),
          o = out.get(k);
        if (!o) out.set(k, q);
        else {
          o.m += q.m;
          if (q.deep > o.deep) Object.assign(o, { deep: q.deep, x: q.x, z: q.z });
        }
      }
      return [...out.values()];
    };
  /** Moves the end of a street with everything that meets there. */
  const free2 = (q) => q.edges.every((i) => minor(E[i]) && E[i].st === 'G' && !E[i].x?.lc && flat(E[i])),
    shift = (q, [dx, dz], not) => {
      for (const i of q.edges.slice()) {
        if (i === not) continue;
        const e = E[i],
          st = e.a === q.id,
          p = resample(st ? base[i] : base[i].slice().reverse(), 4),
          L = Math.min(30, len[i]);
        let s = 0;
        const o = p.map((v, k) => {
          if (k) s += dist2(p[k - 1], v);
          const f = s < L ? 0.5 + 0.5 * Math.cos((Math.PI * s) / L) : 0;
          return [v[0] + dx * f, v[1] + dz * f];
        });
        lay(e, st ? o : o.reverse());
        touch(other(e, q));
      }
      q.x += dx;
      q.z += dz;
      touch(q);
    };
  const push = (e, h, most) => {
    if (e.st !== 'G' || e.x?.lc) return false;
    let done = false;
    for (const o of flat(h) ? [{ p: base[h.id], hl: half(h, 1), hr: half(h, 0) }] : low.filter((l) => l.id === h.id)) {
      const r = pushed(base[e.id], o.p, Math.max(o.hl, o.hr) + Math.max(half(e, 1), half(e, 0)) + 0.35);
      if (!r) continue;
      if (!r.p || r.most > most + 0.35) return false;
      const A = N[e.a],
        B = N[e.b],
        ma = Math.hypot(...r.d0) > 0.04,
        mb = Math.hypot(...r.d1) > 0.04;
      if ((ma && !free2(A)) || (mb && !free2(B)) || A === B) return false;
      lay(e, r.p);
      if (ma) shift(A, r.d0, e.id);
      if (mb) shift(B, r.d1, e.id);
      touch(A);
      touch(B);
      done = true;
    }
    if (done) count.pushed++;
    return done;
  };
  /** A street that ends on another road (its last piece went) ends in front of it instead. */
  const tip = (e, h, x, z) => {
    if (e.st !== 'G' || e.x?.lc) return false;
    const O = flat(h)
        ? [{ p: p2[h.id], w: Math.max(half(h, 0), half(h, 1)) }]
        : low.filter((l) => l.id === h.id).map((l) => ({ p: l.p, w: Math.max(l.hl, l.hr) })),
      me = Math.max(half(e, 0), half(e, 1));
    for (const q of [N[e.a], N[e.b]]) {
      if (q.edges.length !== 1 || Math.hypot(q.x - x, q.z - z) > 30) continue;
      const st = e.a === q.id,
        L = len[e.id];
      for (let back = 0.5; back < 32 && L - back > 18; back += 0.5) {
        const c = pointAt(base[e.id], st ? back : L - back);
        if (O.some((o) => closestOnLine(o.p, c.x, c.z).d < o.w + me * 0.6 + 0.6)) continue;
        const l = cut(base[e.id], st ? back : 0, st ? 0 : back);
        lay(e, l);
        q.x = c.x;
        q.z = c.z;
        q.turn = 0;
        touch(q);
        touch(other(e, q));
        count.tips = (count.tips || 0) + 1;
        return true;
      }
    }
    return false;
  };
  /** Dead ends whose tip touches another road (its sidewalk included) by a few decimetres. */
  const ends = () => {
    G = null;
    for (const q of N) {
      if (q.edges.length !== 1 || q.turn) continue;
      const e = E[q.edges[0]];
      if (!flat(e) || !minor(e) || e.st !== 'G' || e.x?.lc || !base[e.id]) continue;
      const [ux, uz] = dir(e.id, q),
        h = Math.max(half(e, 0), half(e, 1)),
        T = [
          [q.x, q.z],
          [q.x + uz * h, q.z - ux * h],
          [q.x - uz * h, q.z + ux * h],
        ];
      let hit = null;
      grid().query(q.x - 30, q.z - 30, q.x + 30, q.z + 30, (t) => {
        const f = E[t.i];
        if (hit || !base[t.i] || f === e || f.a === e.a || f.a === e.b || f.b === e.a || f.b === e.b) return;
        const w = Math.max(half(f, 0), half(f, 1)) + 0.12;
        if (T.some(([x, z]) => far(t, x, z) < w)) hit = f;
      });
      if (hit) tip(e, hit, q.x, q.z);
    }
  };
  /** Everything that hangs on node v when edge x is gone, or null when that is a large part of the network. */
  const piece = (v, x) => {
    const car = carWay(E[x]),
      S = new Set([v]),
      Q = [v];
    while (Q.length) {
      const u = Q.pop();
      for (const i of N[u].edges) {
        if (i === x || (car && !carWay(E[i]))) continue;
        const w = E[i].a === u ? E[i].b : E[i].a;
        if (!S.has(w)) {
          S.add(w);
          Q.push(w);
        }
      }
      if (S.size > 600) return null;
    }
    return S;
  };
  /** Street f has no place of its own but is the only way to the streets behind it: these get a short link to the nearest road instead, or meet it where they are. */
  const hook = (f) => {
    const [S, v0] = [f.a, f.b]
      .map((v) => [piece(v, f.id), v])
      .sort((a, b) => (a[0] ? a[0].size : 1e9) - (b[0] ? b[0].size : 1e9))[0];
    if (!S) return false;
    let best = null;
    const q0 = N[v0];
    for (const v of [...S]
      .sort((a, b) => Math.hypot(N[a].x - q0.x, N[a].z - q0.z) - Math.hypot(N[b].x - q0.x, N[b].z - q0.z))
      .slice(0, 10)) {
      const q = N[v],
        seen = new Set();
      if (q.edges.some((i) => !flat(E[i]) || E[i].st !== 'G')) continue;
      grid().query(q.x - 60, q.z - 60, q.x + 60, q.z + 60, (t) => {
        if (
          seen.has(t.i) ||
          !base[t.i] ||
          t.i === f.id ||
          E[t.i].cls > R.INDUSTRIAL ||
          E[t.i].st !== 'G' ||
          S.has(E[t.i].a) ||
          S.has(E[t.i].b) ||
          E[t.i].x?.lc
        )
          return;
        seen.add(t.i);
        const c = closestOnLine(base[t.i], q.x, q.z),
          h = E[t.i];
        let at = null;
        if (c.s < 16 || c.s > len[t.i] - 16) {
          at = N[c.s < 16 ? h.a : h.b];
          if (at.edges.length > 3 || at.edges.some((i) => !flat(E[i]) || E[i].st !== 'G')) return;
        }
        const x = at ? at.x : c.x,
          z = at ? at.z : c.z,
          d = Math.hypot(x - q.x, z - q.z),
          wide = h.w / 2 + sw(h) + 7;
        if (d > 60 || (best && d >= best.d)) return;
        if (
          at &&
          d > wide &&
          at.edges.some((i) => {
            const [ux, uz] = dir(i, at);
            return ux * (q.x - x) + uz * (q.z - z) > 0.7 * d;
          })
        )
          return;
        let hit = false;
        if (d > wide)
          grid().query(Math.min(q.x, x), Math.min(q.z, z), Math.max(q.x, x), Math.max(q.z, z), (o) => {
            if (
              !base[o.i] ||
              o.i === t.i ||
              o.i === f.id ||
              E[o.i].a === v ||
              E[o.i].b === v ||
              (at && (E[o.i].a === at.id || E[o.i].b === at.id))
            )
              return;
            if (segInt([q.x, q.z], [x, z], o.a, o.b)) hit = true;
          });
        if (TI)
          TI.query(Math.min(q.x, x), Math.min(q.z, z), Math.max(q.x, x), Math.max(q.z, z), (o) => {
            if (segInt([q.x, q.z], [x, z], [o.a[0], o.a[2]], [o.b[0], o.b[2]])) hit = true;
          });
        if (!hit)
          still.query(Math.min(q.x, x), Math.min(q.z, z), Math.max(q.x, x), Math.max(q.z, z), (o) => {
            if (segInt([q.x, q.z], [x, z], o.a, o.b)) hit = true; /* no link over tracks, trenches and low ramps */
          });
        if (!hit) best = { d, q, h, s: c.s, at, wide };
      });
      if (best && best.d < 25) break;
    }
    if (!best) return false;
    const { q, h, d, wide } = best;
    drop(f);
    let a = best.at;
    if (!a) {
      const r = g.splitEdge(h, best.s);
      p2[h.id] = base[h.id] = null;
      a = r.node;
      a.kind = K.JUNCTION;
      a.ctrl = KC.STOP;
      load(r.e1.id);
      load(r.e2.id);
      for (const e of [r.e1, r.e2]) touch(other(e, a));
    }
    if (!q.edges.length) return true;
    touch(q);
    if (d <= wide) join(a, q);
    else {
      const e = g.addEdge(
        q,
        a,
        f.cls <= R.ALLEY ? f.cls : R.LANE,
        [
          [q.x, 0, q.z],
          [a.x, 0, a.z],
        ],
        { dist: f.dist, lf: 1, lb: 1 },
      );
      load(e.id);
      if (q.kind === K.END) q.kind = q.edges.length > 2 ? K.JUNCTION : K.JOINT;
      touch(a);
    }
    count.hooked++;
    return true;
  };
  /** Street e lies on another road and nothing else helped: it goes, with the few dead ends that hang on it alone. */
  const cutOff = (e) => {
    if (!minor(e) || e.st !== 'G' || e.x?.lc) return false;
    if (spare(e)) {
      drop(e);
      count.cut = (count.cut || 0) + 1;
      return true;
    }
    const S = [e.a, e.b]
      .map((v) => piece(v, e.id))
      .filter(Boolean)
      .sort((a, b) => a.size - b.size)[0];
    if (!S) {
      /* a large part of the city on both sides: mostly there is another way, only a long one */ if (
        way(e.a, e.b, e.id, 12000) === Infinity
      )
        return false;
      drop(e);
      count.cut = (count.cut || 0) + 1;
      return true;
    }
    const L = [...new Set([...S].flatMap((v) => N[v].edges))].map((i) => E[i]).filter((f) => f !== e);
    if (L.some((f) => !minor(f) || !flat(f)) || L.reduce((m, f) => m + len[f.id], 0) > 420) return false;
    for (const f of L) if (!f.dead) drop(f);
    if (!e.dead) drop(e);
    count.cut = (count.cut || 0) + 1;
    return true;
  };
  /** Two main roads that need a little more room than there is: the lesser one gets a narrower sidewalk on that side. */
  const narrow = (e, h, q) => {
    const o = flat(h) ? base[h.id] : low.find((l) => l.id === h.id)?.p;
    if (!o || !base[e.id]) return false;
    const c = closestOnLine(o, q.x, q.z),
      k = closestOnLine(base[e.id], c.x, c.z).side > 0 ? 'swL' : 'swR',
      w = e[k] - q.deep - 0.12;
    if (w < 0.8) return false;
    e[k] = Math.round(w * 100) / 100;
    touch(N[e.a]);
    touch(N[e.b]);
    count.narrow = (count.narrow || 0) + 1;
    return true;
  };
  if (count.moved) low = lows();
  let lap = [],
    laps = 0,
    gone = 0;
  const apart = async (most) => {
    const n0 = gone;
    let force = false,
      before = null;
    /* places changed by the pass before: a turning place needs a new test only near a change */ for (
      let pass = 0;
      pass < most;
      pass++
    ) {
      const last = force || pass >= most - 3;
      /* no more trying: what lies on another road goes */ dirty = new Set();
      hold = new Set();
      ends();
      const cutBack = dirty;
      lap = laps2();
      if (!pass) laps = Math.max(laps, lap.length);
      dirty = cutBack;
      hold = new Set(dirty);
      G = null;
      const held = (e) => hold.has(e.a) || hold.has(e.b);
      for (const q of lap) {
        const l = [E[q.a], E[q.b]].sort((a, b) => weight(a) - weight(b) || b.id - a.id),
          [e, h] = l;
        if (e.dead || h.dead || held(e) || (flat(h) && held(h)) || !flat(e)) continue;
        if (!minor(e)) {
          if (last && q.deep < 3 && narrow(e, h, q)) continue;
          if (
            !flat(h)
              ? push(e, h, 1.5)
              : tip(e, h, q.x, q.z) || (!minor(h) && tip(h, e, q.x, q.z))
                ? false
                : e.cls !== R.MOUNTAIN &&
                  q.m >
                    Math.min(30, len[e.id] * 0.5) /* long roads are cut into short pieces by their side streets */ &&
                  q.deep > 3 &&
                  way(e.a, e.b, e.id, 2500) < Infinity &&
                  (drop(e), true)
          )
            gone += e.dead ? 1 : 0;
          continue;
        }
        if (last && q.deep > 0.02 && cutOff(e)) {
          gone++;
          continue;
        }
        if (tip(e, h, q.x, q.z) || (flat(h) && minor(h) && tip(h, e, q.x, q.z))) continue;
        if (q.deep < 2.2 && push(e, h, 2.2)) continue;
        const f = l.find(spare);
        if (f) {
          drop(f);
          gone++;
        } else if (!hook(e)) push(e, h, 9);
      }
      for (const e of E) if (across(e) && !held(e) && merge(e)) count.legs++; // streets that were added or moved since
      // angles below 40 degrees that could not be opened: the lesser street goes, or what lies behind it gets a link of its own
      for (const q of N) {
        if (q.edges.length < 3 || q.kind === K.ROUNDABOUT || hold.has(q.id) || q.edges.some((i) => !p2[i])) continue;
        const A = q.edges.map((i) => [E[i], dir(i, q)]).filter(([e]) => e.cls !== R.STAIR && e.cls !== R.PEDESTRIAN);
        let e = null;
        for (let i = 0; i < A.length; i++)
          for (let j = i + 1; j < A.length; j++) {
            const [a, u] = A[i],
              [b, v] = A[j];
            if (u[0] * v[0] + u[1] * v[1] < 0.767) continue;
            const w = weight(a) < weight(b) ? a : b;
            if (minor(w) && w.st === 'G' && !w.x?.lc && !held(w) && (!e || weight(w) < weight(e))) e = w;
          }
        if (!e) continue;
        if (spare(e)) {
          drop(e);
          count.sharp++;
        } else if (hook(e) || (last && cutOff(e))) count.sharp++;
      }
      const spot = (x, z) => Math.floor(x / 90) * 100003 + Math.floor(z / 90),
        zone = new Set();
      if (before)
        for (const s of [before, dirty])
          for (const i of s)
            for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) zone.add(spot(N[i].x + u * 90, N[i].z + v * 90));
      for (const h of heads)
        if (
          h.q.turn &&
          (!before || h.e.dead || h.q.edges.length !== 1 || zone.has(spot(h.q.x, h.q.z))) &&
          (h.e.dead || h.q.edges.length !== 1 || (!hold.has(h.q.id) && !fits(h.e, h.q.x, h.q.z, h.r)))
        ) {
          h.q.turn = 0;
          touch(h.q);
        }
      if (!dirty.size) {
        if (last) break;
        force = true;
        continue;
      }
      tidy();
      await solve(around());
      before = new Set(dirty);
    }
    return gone - n0;
  };
  await apart(9);
  C = clashes(E.keys());
  ctx.log(`roads on top of each other: ${laps} pairs, removed ${gone}, left ${lap.length}`, JSON.stringify(count));
  for (const q of lap.slice(0, 40))
    ctx.log('  left', JSON.stringify(q), ROAD_LIST[E[q.a].cls].key, ROAD_LIST[E[q.b].cls].key);
  const left = {};
  for (const i of C) {
    const e = E[i],
      k = `${minor(e) ? 'minor' : 'main'} ${ROAD_LIST[e.cls].key}`;
    left[k] = (left[k] || 0) + 1;
  }
  count.left = C.length;
  // ---- final trims with approach codes
  /** A small kink that is left where two pieces of a road meet (the approach to the next junction turned one of them): the joint moves on to the line between its neighbours. */
  const lineUp = () => {
    let n = 0;
    for (const q of N) {
      if (q.edges.length !== 2 || q.kind === K.ROUNDABOUT) continue;
      const [i, j] = q.edges;
      if (
        i === j ||
        !p2[i] ||
        !p2[j] ||
        E[i].x?.foot ||
        E[j].x?.foot ||
        trim[end(i, q)] > 0.02 ||
        trim[end(j, q)] > 0.02
      )
        continue;
      const [ux, uz] = dir(i, q),
        [vx, vz] = dir(j, q),
        t = Math.PI - Math.acos(Math.max(-1, Math.min(1, ux * vx + uz * vz)));
      if (t < 0.1 || t > 0.4) continue;
      const next = [i, j].map((k) => {
        const st = E[k].a === q.id,
          p = p2[k],
          far = trim[k * 2 + (st ? 1 : 0)] + 1,
          L = polyLen(p);
        if (p.length > 2) return { p, v: st ? p[1] : p[p.length - 2] };
        if (L < far + 3) return null;
        const c = pointAt(p, st ? L - far : far),
          v = [c.x, c.z];
        return { p: [p[0], v, p[1]], v };
      });
      if (!next[0] || !next[1]) continue;
      const c = closestOnLine([next[0].v, next[1].v], q.x, q.z),
        D = dist2(next[0].v, next[1].v);
      if (c.d > 1.8 || c.s < 1 || D - c.s < 1) continue;
      q.x = c.x;
      q.z = c.z;
      [i, j].forEach((k, m) => {
        const at = E[k].a === q.id ? 0 : -1;
        p2[k] = next[m].p.slice();
        p2[k].splice(at, 1, [c.x, c.z]);
        base[k] = base[k].slice();
        base[k].splice(at, 1, [c.x, c.z]);
        len[k] = polyLen(base[k]);
      });
      n++;
    }
    return n;
  };
  let off = 0,
    meet = 0;
  const finish = async () => {
    count.lined = lineUp();
    off = await codes();
    meet = 0;
    E.forEach((e, i) => {
      if (!p2[i]) return;
      const m = !minor(e),
        p =
          e.cls === R.STAIR
            ? p2[i]
            : rounded(
                p2[i],
                m ? bow(e.cls) * 3 : Math.max(bow(e.cls), e.w / 2 + sw(e) + 1),
                trim[i * 2] + 0.2,
                trim[i * 2 + 1] + 0.2,
              ),
        L = polyLen(p);
      let a = trim[i * 2],
        b = trim[i * 2 + 1];
      if (a + b > L - 0.6 && a + b > 0) {
        const f = L / (a + b);
        a *= f;
        b *= f;
        meet++; /* nothing left of the ribbon: the two junction polygons meet */
      }
      e.ta = Math.round(a * 1e4) / 1e4;
      e.tb = Math.round(b * 1e4) / 1e4;
      const x = { ...(e.x || {}) };
      delete x.na;
      delete x.nb;
      if (x.turn && !N[e.a].turn && !N[e.b].turn) delete x.turn;
      if (code[i * 2]) x.na = code[i * 2];
      if (code[i * 2 + 1]) x.nb = code[i * 2 + 1];
      e.x = Object.keys(x).length ? x : null;
      const y = minor(e) ? null : profile(e.pts);
      let s = 0;
      e.pts = p.map((q, k) => {
        if (k) s += dist2(p[k - 1], q);
        return [q[0], y ? y(s) : 0, q[1]];
      });
    });
  };
  await finish();
  // ---- junctions too close together on a slope: the plate of a junction is level, so the whole rise is left for the short piece between two of them. The real heights say where; there a side street that nobody needs goes
  for (let pass = 0; pass < 5; pass++) {
    const h = {
      nodes: N.map((q) => ({ ...q, edges: q.edges.slice() })),
      edges: E.map((e) => ({ ...e, pts: e.dead ? [] : e.pts.map((p) => p.slice()), x: e.x && { ...e.x } })),
    };
    await solveHeights(ctx, h, () => {});
    const bad = tooSteep(h).filter(([i]) => p2[i] && !E[i].x?.lc);
    dirty = new Set();
    hold = new Set();
    let eased = 0;
    for (const [i] of bad) {
      const e = E[i];
      if (e.dead || hold.has(e.a) || hold.has(e.b)) continue;
      const side =
        [N[e.a], N[e.b]]
          .flatMap((q) => {
            const l = armsOf(q);
            return l.length > 2 ? l.map((j) => [E[j], l.length]) : [];
          })
          .filter(([q]) => q !== e && minor(q) && !q.dead && weight(q) < weight(e) && !hold.has(q.a) && !hold.has(q.b))
          .sort((p, q) => p[1] - q[1] || weight(p[0]) - weight(q[0]))
          .map((q) => q[0])
          .find(spare) || (minor(e) && spare(e) ? e : null);
      if (side) {
        drop(side);
        eased++;
      }
    }
    ctx.log('pieces between two junctions that stay too steep', bad.length, 'side streets taken out', eased);
    if (eased < 12 || pass === 4) {
      if (dirty.size) await settle();
      break;
    }
    await settle();
  }
  // what the repairs have cut off from the roads for cars gets a street again (as at the end of stage 40)
  {
    const zo = ctx.lu(),
      wet = (x, z) =>
        W[
          Math.max(0, Math.min(HM.n - 1, Math.round((z + 24000) / 10))) * HM.n +
            Math.max(0, Math.min(HM.n - 1, Math.round((x + 24000) / 10)))
        ] > 0,
      rail = ctx.has('rail.json') ? ctx.readJSON('rail.json') : { lines: [] },
      sig = (e) => (e.dead ? 'x' : e.cls + '|' + e.w),
      was = E.map(sig),
      n0 = E.length;
    const r = carLinks(g, {
      shut: barrier([...railStrips(rail, H), ...wayStrips(g, H)]),
      h: (x, z) => H.at(x, z),
      zone: (x, z) => zo.at(x, z),
      water: wet,
      rail: trackIndex(rail),
      part: !!ctx.region,
    });
    dirty = new Set();
    hold = new Set();
    for (const e of E) {
      if (e.id < n0 && sig(e) === was[e.id]) continue;
      if (e.dead) {
        if (p2[e.id]) p2[e.id] = base[e.id] = null;
      } else load(e.id);
      dirty.add(e.a);
      dirty.add(e.b);
    }
    for (const v of [...dirty]) if (!N[v].edges.length) dirty.delete(v);
    ctx.log('quarters cut off from the roads for cars', JSON.stringify(r));
    if (dirty.size) await settle();
  }
  // side streets that went leave blocks that are too deep: a second round of lanes, now into the finished plan
  {
    const s = cutStubs(g),
      r = deepLanes(ctx, g, { region: ctx.region, turn: false, max: 5000 });
    for (const v of s.nodes) r.nodes.add(v);
    for (const e of E) if (e.dead && p2[e.id]) p2[e.id] = base[e.id] = null;
    for (const e of r.edges) load(e.id);
    ctx.log('lanes into blocks that are too deep, second round', JSON.stringify(r.n));
    if (r.nodes.size) {
      dirty = new Set(r.nodes);
      hold = new Set();
      await settle();
    }
  }
  {
    const n0 = laps2().length;
    await apart(5);
    await finish();
    ctx.log('roads on top of each other after that', n0, 'left', laps2().length);
  }
  /** New trims around the streets that went. */ async function settle() {
    tidy();
    await solve(around());
    await finish();
  }
  C = C.filter((i) => p2[i]);
  ctx.writeJSON(
    'corners_left.json',
    C.map((i) => ({
      e: i,
      cls: E[i].cls,
      main: !minor(E[i]),
      x: +p2[i][0][0].toFixed(1),
      z: +p2[i][0][1].toFixed(1),
      L: +polyLen(p2[i]).toFixed(1),
      t: [+trim[i * 2].toFixed(1), +trim[i * 2 + 1].toFixed(1)],
    })),
  );
  ctx.log('one-way streets opened in both directions, because no car could get in or out:', openOneWays(g));
  // side streets that went can leave a main road with two names and no junction between them; points that are there twice go
  {
    let twice = 0;
    for (const e of g.edges) {
      if (e.dead || e.pts.length < 3) continue;
      const n = e.pts.length,
        q = e.pts.filter(
          (p, i) => !i || i === n - 1 || Math.hypot(p[0] - e.pts[i - 1][0], p[2] - e.pts[i - 1][2]) > 0.002,
        );
      if (
        q.length > 2 &&
        Math.hypot(q[q.length - 1][0] - q[q.length - 2][0], q[q.length - 1][2] - q[q.length - 2][2]) <= 0.002
      )
        q.splice(q.length - 2, 1);
      if (q.length < n) {
        twice += n - q.length;
        e.pts = q;
      }
    }
    ctx.log('main roads named anew between two junctions', evenNames(g), 'points that were there twice', twice);
  }
  g.compact();
  ctx.writeGraph('net_plan.skt', g);
  ctx.log(
    `turning places ${g.nodes.filter((q) => q.turn && q.edges.length === 1).length}, corners: ${first} clashes, removed ${count.removed} streets and ${count.stubs} stubs, joined ${count.merged} pairs of junctions, moved ${count.moved} bridge heads and portals, left ${count.left}`,
    JSON.stringify(left),
    'edges without a free stretch',
    meet,
    'trims changed by the last pass',
    off,
    'network',
    g.nodes.length,
    g.edges.length,
  );
}
function withLanes(ctx, g) {
  ctx.log('main roads that end nowhere, taken away', cutStubs(g).n);
  const r = deepLanes(ctx, g, { region: ctx.region });
  ctx.log('lanes into blocks that are too deep', JSON.stringify(r.n), 'edges', g.edges.length);
  return g;
}
/** Height of an old road line as a function of the plan distance. */
export function profile(p) {
  const s = [0];
  for (let k = 1; k < p.length; k++) s.push(s[k - 1] + Math.hypot(p[k][0] - p[k - 1][0], p[k][2] - p[k - 1][2]));
  let k = 1;
  const L = s[s.length - 1];
  return (t) => {
    t = Math.min(L, t);
    while (k < p.length - 1 && s[k] < t) k++;
    while (k > 1 && s[k - 1] > t) k--;
    const d = s[k] - s[k - 1] || 1;
    return p[k - 1][1] + ((p[k][1] - p[k - 1][1]) * (t - s[k - 1])) / d;
  };
}
/** Drops points of a plan line that are within tol of the line through the others. */
/** The foot of a ramp as two straight pieces: in the direction of the ramp up to the point where the line meets the approach to the junction (rev: the junction is at the start). Its angle at the junction stays as planned. */
function elbow(p, rev) {
  const l = rev ? p.slice().reverse() : p,
    L = polyLen(l),
    u = pointAt(l, 1),
    v = pointAt(l, L - 6),
    a = l[0],
    b = l[l.length - 1],
    k = u.dx * v.dz - u.dz * v.dx;
  if (L < 20 || Math.abs(k) < 0.17 || u.dx * v.dx + u.dz * v.dz < 0.2) return p;
  const x = b[0] - a[0],
    z = b[1] - a[1],
    s = (x * v.dz - z * v.dx) / k,
    t = (x * u.dz - z * u.dx) / k;
  /* a + u s = b + v t */ if (s < 4 || t > -12) return p;
  const o = [a, [a[0] + u.dx * s, a[1] + u.dz * s], b];
  return rev ? o.reverse() : o;
}
function simplify(p, tol) {
  if (p.length < 3) return p;
  const keep = new Uint8Array(p.length),
    st = [[0, p.length - 1]];
  keep[0] = keep[p.length - 1] = 1;
  while (st.length) {
    const [i, j] = st.pop();
    if (j - i < 2) continue;
    const a = p[i],
      b = p[j],
      dx = b[0] - a[0],
      dz = b[2] - a[2],
      l2 = dx * dx + dz * dz || 1;
    let m = -1,
      w = tol;
    for (let k = i + 1; k < j; k++) {
      const t = Math.max(0, Math.min(1, ((p[k][0] - a[0]) * dx + (p[k][2] - a[2]) * dz) / l2)),
        d = Math.hypot(p[k][0] - a[0] - dx * t, p[k][2] - a[2] - dz * t);
      if (d > w) {
        w = d;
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
