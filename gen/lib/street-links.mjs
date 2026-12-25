// Car access for every part of the street network: quarters that the patterns joined to the rest only by stairs or footpaths get a street that a car can climb.
import { ROADS as R, NODE_KIND as K, ZONE_LIST } from '../../core/constants.js';
import { SpatialGrid, segInt, closestOnLine, inPoly } from '../../core/geo.js';
import { carWay } from './street-flow.mjs';
import { routeSlope } from './roadtools.mjs';
const SHOPS = new Set(['arcade', 'mall', 'market', 'yokocho']),
  STEEP = 0.21,
  EASY = 0.12,
  FLAT = 7,
  REACH = 150; // steepest hill streets that are built (docs/reference/roads.json grade_steep_hill_street_pct); level junction plates take FLAT metres of every link
const plan = (p) => {
  let s = 0;
  for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
  return s;
};
/** Land that no street may cross on the ground: low expressways, ramps and railway decks. strips: from strips.mjs. Returns (a, b) => bool for a straight line. */
export function barrier(strips) {
  const G = new SpatialGrid(100);
  for (const s of strips) if (s.kind === 'way' || s.st !== 'G') G.insert(s, s.b.x0, s.b.z0, s.b.x1, s.b.z1);
  return (a, b) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]),
      n = Math.max(1, Math.ceil(l / 3));
    let hit = false;
    G.query(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), (s) => {
      for (let i = 0; i <= n && !hit; i++)
        if (inPoly(s.pts, a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)) hit = true;
    });
    return hit;
  };
}
/** Roads that cross on the ground without a junction get one: the ends of streets move when the parts of the network are joined, and then a street can lie across another. */
export function joinCrossings(g) {
  const G = new SpatialGrid(30);
  let made = 0,
    from = 0;
  for (let round = 0; round < 8; round++) {
    const L = [],
      to = g.edges.length;
    for (let j = from; j < to; j++) {
      const e = g.edges[j];
      if (e.dead || e.cls < R.TRUNK || e.lvl !== 0 || e.st !== 'G' || e.x?.foot) continue;
      let s = 0;
      for (let i = 1; i < e.pts.length; i++) {
        const p = e.pts[i - 1],
          q = e.pts[i],
          l = Math.hypot(q[0] - p[0], q[2] - p[2]),
          a = [p[0], p[2]],
          b = [q[0], q[2]],
          box = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])],
          at = s;
        G.query(...box, (h) => {
          if (
            h.box[0] > box[2] ||
            h.box[2] < box[0] ||
            h.box[1] > box[3] ||
            h.box[3] < box[1] ||
            h.e.dead ||
            (h.e === e && i - h.i < 2) ||
            (!e.dist && !h.e.dist)
          )
            return;
          const r = segInt(a, b, h.a, h.b);
          if (!r) return;
          if (
            h.e !== e &&
            [e.a, e.b].some(
              (v) => (v === h.e.a || v === h.e.b) && Math.hypot(g.nodes[v].x - r.x, g.nodes[v].z - r.z) < 0.5,
            )
          )
            return;
          L.push({ e, f: h.e, s: at + l * r.t, t: h.s + h.l * r.u, x: r.x, z: r.z });
        });
        G.insert({ e, i, a, b, s, l, box }, ...box);
        s += l;
      }
    }
    from = to;
    let k = 0;
    for (const c of L) {
      const { e, f } = c;
      if (e.dead || f.dead) continue;
      const drop = (q) => {
          g.removeEdge(q);
          k++;
        },
        near = (q, s) => {
          const l = plan(q.pts);
          return s < 9 ? g.nodes[q.a] : s > l - 9 ? g.nodes[q.b] : null;
        };
      if (e === f) {
        if (e.dist) drop(e);
        continue;
      }
      /* a loop over itself */ const A = near(e, c.s),
        B = near(f, c.t),
        low = !f.dist || (e.dist && plan(e.pts) < plan(f.pts)) ? e : f;
      if (A && B) {
        if (A !== B || low.dist) drop(low);
        continue;
      }
      const n = A || B || g.addNode(c.x, c.z, 0, K.JUNCTION);
      if (!A && !B) {
        const q = e.dist ? f : e,
          w = q === e ? c.s : c.t;
        let s = 0;
        for (let i = 1; i < q.pts.length; i++) {
          const l = Math.hypot(q.pts[i][0] - q.pts[i - 1][0], q.pts[i][2] - q.pts[i - 1][2]);
          if (s + l >= w) {
            n.y = q.pts[i - 1][1] + ((q.pts[i][1] - q.pts[i - 1][1]) * (w - s)) / (l || 1);
            break;
          }
          s += l;
        }
      }
      if (n.kind <= K.END) n.kind = K.JUNCTION;
      for (const [q, s, own] of [
        [e, c.s, A],
        [f, c.t, B],
      ]) {
        if (own) continue;
        const { dead, id, a, b, pts, ta, tb, ...x } = q;
        void dead;
        void id;
        void ta;
        void tb;
        const P = [pts[0]],
          Q = [];
        let u = 0;
        for (let i = 1; i < pts.length; i++) {
          const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]);
          if (u + l < s) P.push(pts[i]);
          else Q.push(pts[i]);
          u += l;
        }
        const m = [n.x, n.y, n.z],
          far = (v) => Math.hypot(v[0] - n.x, v[2] - n.z) > 4;
        if (a === n.id || b === n.id) {
          drop(q);
          continue;
        }
        g.removeEdge(q);
        g.addEdge(g.nodes[a], n, q.cls, [P[0], ...P.slice(1).filter(far), m], { ...x, ta: 0, tb: 0 });
        g.addEdge(n, g.nodes[b], q.cls, [m, ...Q.slice(0, -1).filter(far), Q[Q.length - 1]], { ...x, ta: 0, tb: 0 });
      }
      made++;
      k++;
    }
    if (!k) break;
  }
  return made;
}
/** o: { h: (x, z) => ground height, zone: (x, z) => zone id, water: (x, z) => bool, rail: SpatialGrid of trackIndex(), shut: barrier() of the low expressways, part: only a part of the city is loaded, so what looks cut off may not be }. Returns what was done. */
export function carLinks(g, o) {
  const count = { quarters: 0, stairs: 0, second: 0, streets: 0, climbs: 0, foot: 0, gone: 0, left: 0, leftKm: 0 },
    H = new Map(),
    h = (n) => {
      let v = H.get(n.id);
      if (v === undefined) H.set(n.id, (v = o.h(n.x, n.z)));
      return v;
    };
  const land = (e) => !e.dead && e.dist > 0 && e.lvl === 0 && e.st === 'G';
  /** steepness that counts for a link of length L: rise over what the junctions leave, and the steepest 24 m of the ground, which the street evens out in part */
  const slope = (e) => {
    const L = plan(e.pts),
      A = g.nodes[e.a],
      B = g.nodes[e.b],
      s = Math.abs(h(A) - h(B)) / Math.max(6, L - FLAT);
    let m = 0;
    if (L > 40) {
      const y = [];
      let t = 0;
      for (let i = 1; i < e.pts.length; i++) {
        const a = e.pts[i - 1],
          b = e.pts[i],
          l = Math.hypot(b[0] - a[0], b[2] - a[2]);
        for (let q = t; q < l; q += 12) y.push(o.h(a[0] + ((b[0] - a[0]) * q) / l, a[2] + ((b[2] - a[2]) * q) / l));
        t = (((t - l) % 12) + 12) % 12;
      }
      for (let i = 2; i < y.length; i++) m = Math.max(m, Math.abs(y[i] - y[i - 2]) / 24);
    }
    return Math.max(s, m * 0.75);
  };
  const price = (s) => 1 + (s > EASY ? ((s - EASY) / 0.03) ** 2 : 0);
  /** groups of streets that cars can drive between: root per node, length per root */
  const groups = () => {
    const up = new Int32Array(g.nodes.length).map((_, i) => i),
      F = (i) => {
        while (up[i] !== i) i = up[i] = up[up[i]];
        return i;
      },
      km = new Map();
    for (const e of g.edges)
      if (carWay(e)) {
        const a = F(e.a),
          b = F(e.b);
        if (a !== b) up[a] = b;
      }
    for (const e of g.edges)
      if (carWay(e)) {
        const r = F(e.a);
        km.set(r, (km.get(r) || 0) + plan(e.pts));
      }
    let main = -1;
    for (const [r, l] of km) if (main < 0 || l > km.get(main)) main = r;
    return { up, F, km, main };
  };
  const open = (e) => {
    e.cls = R.LANE;
    e.lf = e.lb = 1;
    e.w = Math.max(e.w, 4.6);
    e.med = 0;
    e.swL = e.swR = 0;
    if (e.x) {
      e.x = { ...e.x };
      delete e.x.kind;
      delete e.x.esc;
    }
    for (const v of [e.a, e.b]) if (g.nodes[v].kind <= K.END) g.nodes[v].kind = K.JUNCTION;
  };
  /** cheapest ways over stairs and footpaths from every group to the next one, over nodes labelled by lab(node) */
  const ways = (lab, okay) => {
    const D = new Float64Array(g.nodes.length).fill(Infinity),
      L = new Int32Array(g.nodes.length).fill(-1),
      via = new Int32Array(g.nodes.length).fill(-1),
      hv = [],
      hk = [],
      push = (v, x) => {
        let i = hv.length;
        hv.push(v);
        hk.push(x);
        while (i) {
          const p = (i - 1) >> 1;
          if (hk[p] <= x) break;
          hv[i] = hv[p];
          hk[i] = hk[p];
          i = p;
        }
        hv[i] = v;
        hk[i] = x;
      },
      pop = () => {
        const v = hv[0],
          x = hk[0],
          lv = hv.pop(),
          lk = hk.pop(),
          m = hv.length;
        if (m) {
          let i = 0;
          for (;;) {
            let q = 2 * i + 1;
            if (q >= m) break;
            if (q + 1 < m && hk[q + 1] < hk[q]) q++;
            if (hk[q] >= lk) break;
            hv[i] = hv[q];
            hk[i] = hk[q];
            i = q;
          }
          hv[i] = lv;
          hk[i] = lk;
        }
        return [v, x];
      };
    const C = g.edges.filter((e) => land(e) && e.cls > R.INDUSTRIAL && !carWay(e) && !SHOPS.has(e.x?.kind) && okay(e)),
      S = new Map(),
      adj = new Map();
    for (const e of C) {
      const s = slope(e);
      if (s > STEEP) continue;
      S.set(e.id, [s, plan(e.pts) * price(s) * (e.x?.kind ? 5 : 1)]);
      for (const v of [e.a, e.b]) (adj.get(v) || adj.set(v, []).get(v)).push(e);
    }
    for (const v of adj.keys()) {
      const l = lab(v);
      if (l >= 0) {
        D[v] = 0;
        L[v] = l;
        push(v, 0);
      }
    }
    while (hv.length) {
      const [v, x] = pop();
      if (x > D[v]) continue;
      for (const e of adj.get(v)) {
        const w = e.a === v ? e.b : e.a,
          y = x + S.get(e.id)[1];
        if (y < D[w] && y < 900) {
          D[w] = y;
          L[w] = L[v];
          via[w] = e.id;
          push(w, y);
        }
      }
    }
    const o2 = [];
    for (const e of C)
      if (S.has(e.id) && L[e.a] >= 0 && L[e.b] >= 0 && L[e.a] !== L[e.b])
        o2.push({ v: D[e.a] + D[e.b] + S.get(e.id)[1], e, a: L[e.a], b: L[e.b] });
    o2.sort((p, q) => p.v - q.v || p.e.id - q.e.id);
    const path = (q) => {
      const r = [q.e];
      for (const s of [q.e.a, q.e.b]) {
        let v = s;
        while (via[v] >= 0) {
          const e = g.edges[via[v]];
          r.push(e);
          v = e.a === v ? e.b : e.a;
        }
      }
      return r;
    };
    return { l: o2, path };
  };
  // ---- 1. over stairs and footpaths that are not too steep
  let Q = groups();
  count.quarters = Q.km.size - 1;
  const first = new Set();
  {
    const W = ways(
      (v) => {
        const r = Q.F(v);
        return Q.km.has(r) ? r : -1;
      },
      () => true,
    );
    for (const q of W.l) {
      const a = Q.F(q.a),
        b = Q.F(q.b);
      if (a === b) continue;
      Q.up[a] = b;
      for (const e of W.path(q)) {
        open(e);
        first.add(e.id);
        count.stairs++;
      }
    }
  }
  // ---- 2. new short streets to the next street
  const G = new SpatialGrid(60),
    put = (e) => {
      let s = 0;
      for (let k = 1; k < e.pts.length; k++) {
        const a = e.pts[k - 1],
          b = e.pts[k],
          l = Math.hypot(b[0] - a[0], b[2] - a[2]);
        G.insert(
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
  const foot = (e) => land(e) && !carWay(e) && e.cls > R.INDUSTRIAL && !e.x?.kind,
    free = (A, B, over) => {
      const l = Math.hypot(B[0] - A[0], B[1] - A[1]),
        ux = (B[0] - A[0]) / l,
        uz = (B[1] - A[1]) / l;
      for (let s = 3; s < l; s += 5) {
        const x = A[0] + ux * s,
          z = A[1] + uz * s;
        if (o.water(x, z) || !ZONE_LIST[o.zone(x, z)].urban) return false;
      }
      const a = [A[0] + ux * 0.4, A[1] + uz * 0.4],
        b = [B[0] - ux * 0.4, B[1] - uz * 0.4],
        box = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
      let hit = false;
      G.query(...box, (t) => {
        if (hit || t.e.dead) return;
        const r = segInt(a, b, t.a, t.b);
        if (!r) return;
        if (!over || !foot(t.e)) {
          hit = true;
          return;
        }
        const s = t.s + t.l * r.u,
          sin = Math.abs(((t.b[0] - t.a[0]) * uz - (t.b[1] - t.a[1]) * ux) / (t.l || 1));
        if (s < 10 || s > plan(t.e.pts) - 10 || r.t * (l - 0.8) < 12 || (1 - r.t) * (l - 0.8) < 12 || sin < 0.6) {
          hit = true;
          return;
        }
        over.push({ e: t.e, s, t: r.t });
      });
      if (!hit && o.shut?.(a, b)) hit = true;
      if (!hit)
        o.rail.query(...box, (t) => {
          if (segInt(a, b, [t.a[0], t.a[2]], [t.b[0], t.b[2]])) hit = true;
        });
      return !hit;
    };
  /** no sharp corner at a node: angle to every arm there */
  const clear = (n, ux, uz) =>
    n.edges.every((i) => {
      const e = g.edges[i],
        p = e.a === n.id ? e.pts : e.pts.slice().reverse(),
        q = p[Math.min(p.length - 1, 1)],
        l = Math.hypot(q[0] - n.x, q[2] - n.z) || 1;
      return ((q[0] - n.x) * ux + (q[2] - n.z) * uz) / l < 0.77;
    });
  /** place and direction at s metres of an edge */ const spot = (e, s) => {
    let i = 1,
      q = 0,
      l;
    for (; ; i++) {
      l = Math.hypot(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][2] - e.pts[i - 1][2]);
      if (i === e.pts.length - 1 || q + l >= s) break;
      q += l;
    }
    const a = e.pts[i - 1],
      b = e.pts[i],
      u = (s - q) / (l || 1);
    return [a[0] + (b[0] - a[0]) * u, a[2] + (b[2] - a[2]) * u, (b[0] - a[0]) / (l || 1), (b[2] - a[2]) / (l || 1)];
  };
  for (let round = 0, late = false; round < 9; round++) {
    Q = groups();
    const isl = new Map(),
      made = new Set();
    let k = 0;
    g.nodes.forEach((n, i) => {
      const r = Q.F(i);
      if (r !== Q.main && Q.km.get(r) > 60) (isl.get(r) || isl.set(r, []).get(r)).push({ n, x: n.x, z: n.z });
    });
    if (late)
      for (const e of g.edges) {
        const r = carWay(e) && land(e) ? Q.F(e.a) : -1;
        if (!isl.has(r) || Q.km.get(r) < 300) continue;
        const L = plan(e.pts);
        for (let s = 18; s < L - 17; s += 16) {
          const q = spot(e, s);
          isl.get(r).push({ e, s, x: q[0], z: q[1], dx: q[2], dz: q[3] });
        }
      } // later also from the middle of a street, over stairs and footpaths
    for (const [r, from] of [...isl].sort((a, b) => Q.km.get(a[0]) - Q.km.get(b[0]) || a[0] - b[0])) {
      let best = null;
      for (const n of from) {
        if (n.n && n.n.edges.some((i) => g.edges[i].lvl !== 0 || g.edges[i].st !== 'G' || !(g.edges[i].dist > 0)))
          continue;
        const seen = new Set(),
          y0 = o.h(n.x, n.z);
        G.query(n.x - REACH, n.z - REACH, n.x + REACH, n.z + REACH, (t) => {
          const f = t.e;
          if (
            f.dead ||
            seen.has(f.id) ||
            !carWay(f) ||
            f.st !== 'G' ||
            f.x?.foot ||
            f.x?.noside ||
            f.x?.lc ||
            Q.F(f.a) === r
          )
            return;
          seen.add(f.id);
          const line = f.pts.map((p) => [p[0], p[2]]),
            c = closestOnLine(line, n.x, n.z),
            L = plan(f.pts),
            end = f.dist ? 16 : 26;
          if (c.d > REACH || (best && c.d > best.v)) return;
          for (const d of late
            ? [0, -20, 20, -40, 40, -60, 60, -80, 80, -100, 100, -120, 120]
            : [0, -40, 40, -80, 80]) {
            const s = c.s + d;
            if (s < -20 || s > L + 20) continue;
            const m = s < end ? g.nodes[f.a] : s > L - end ? g.nodes[f.b] : null,
              q = m ? [m.x, m.z] : spot(f, s),
              x = q[0],
              z = q[1];
            if (m && !f.dist && m.edges.length > 2) continue;
            const l = Math.hypot(x - n.x, z - n.z),
              ux = (x - n.x) / l,
              uz = (z - n.z) / l;
            if (!(l >= 14) || l > REACH) continue;
            const y = Math.abs(y0 - o.h(x, z)) / Math.max(6, l - FLAT);
            if (y > STEEP) continue;
            const v = l * price(y) + (f.dist ? 0 : 20);
            if (best && v >= best.v) continue;
            if (
              m
                ? m.edges.some((i) => g.edges[i].lvl !== 0 || g.edges[i].st !== 'G' || g.edges[i].x?.foot) ||
                  !clear(m, -ux, -uz)
                : Math.abs(q[2] * uz - q[3] * ux) < 0.64
            )
              continue;
            if (n.n ? !clear(n.n, ux, uz) : Math.abs(n.dx * uz - n.dz * ux) < 0.64) continue;
            const over = late ? [] : null;
            if (!free([n.x, n.z], [x, z], over)) continue;
            let up = 0;
            for (let d2 = 12; d2 < l - 12; d2 += 6)
              up = Math.max(
                up,
                Math.abs(
                  o.h(n.x + ux * (d2 + 12), n.z + uz * (d2 + 12)) - o.h(n.x + ux * (d2 - 12), n.z + uz * (d2 - 12)),
                ) / 24,
              );
            if (up * 0.75 > STEEP) continue;
            best = { v, n, f, s, m, over };
          }
        });
      }
      if (!best || made.has(Q.F(best.f.a)) || best.f.dead || best.n.e?.dead || best.over?.some((c) => c.e.dead))
        continue;
      made.add(r);
      const split = (e, s) => {
          const q = g.splitEdge(e, s);
          put(q.e1);
          put(q.e2);
          q.node.kind = K.JUNCTION;
          return q.node;
        },
        dist = best.n.e ? best.n.e.dist : g.edges[best.n.n.edges[0]].dist,
        stops = [
          best.n.n || split(best.n.e, best.n.s),
          ...(best.over || []).sort((p, q) => p.t - q.t).map((c) => split(c.e, c.s)),
          best.m || split(best.f, best.s),
        ];
      for (let i = 1; i < stops.length; i++) {
        const p = stops[i - 1],
          q = stops[i];
        put(
          g.addEdge(
            p,
            q,
            R.LANE,
            [
              [p.x, 0, p.z],
              [q.x, 0, q.z],
            ],
            { dist, w: 5, lf: 1, lb: 1 },
          ),
        );
      }
      for (const q of stops) if (q.kind <= K.END) q.kind = K.JUNCTION;
      count.streets++;
      k++;
    }
    if (!k) {
      if (late) break;
      late = true;
    }
  }
  // ---- 3. large quarters behind one single climb get a second one at another place
  {
    Q = groups();
    const up = new Int32Array(g.nodes.length).map((_, i) => i),
      F = (i) => {
        while (up[i] !== i) i = up[i] = up[up[i]];
        return i;
      },
      km = new Map(),
      at = new Map();
    for (const e of g.edges) if (carWay(e) && !first.has(e.id)) up[F(e.a)] = F(e.b);
    let main = -1;
    for (const e of g.edges)
      if (carWay(e)) {
        const r = F(e.a);
        km.set(r, (km.get(r) || 0) + plan(e.pts));
        if (main < 0 || km.get(r) > km.get(main)) main = r;
      }
    const deg = new Map();
    for (const i of first) {
      const e = g.edges[i];
      for (const v of [e.a, e.b]) {
        const r = F(v);
        deg.set(r, (deg.get(r) || 0) + 1);
        (at.get(r) || at.set(r, []).get(r)).push([e.pts[0][0], e.pts[0][2]]);
      }
    }
    const W = ways(
      (v) => {
        const r = F(v);
        return km.has(r) ? r : -1;
      },
      (e) => !first.has(e.id),
    );
    for (const q of W.l) {
      if (q.v > 420) break;
      for (const [a, b] of [
        [q.a, q.b],
        [q.b, q.a],
      ]) {
        void b;
        if (a === main || !(km.get(a) > 1200) || (deg.get(a) || 0) > 1 + km.get(a) / 4000) continue;
        const p = q.e.pts[0];
        if ((at.get(a) || []).some((s) => Math.hypot(s[0] - p[0], s[1] - p[2]) < 120)) continue;
        for (const e of W.path(q)) {
          open(e);
          count.second++;
        }
        deg.set(a, (deg.get(a) || 0) + 1);
        (at.get(a) || at.set(a, []).get(a)).push([p[0], p[2]]);
        break;
      }
    }
  }
  // ---- 4. the last quarters: a road that finds its way over the slope in bends, up to 1 km long
  if (!o.part) {
    Q = groups();
    const isl = new Map();
    g.nodes.forEach((n, i) => {
      const r = Q.F(i);
      if (r !== Q.main && Q.km.get(r) > 400 && n.edges.length < 4 && n.edges.every((k) => land(g.edges[k])))
        (isl.get(r) || isl.set(r, []).get(r)).push(n);
    });
    const GROUND = new Set(['FOREST', 'FARM', 'PARK']),
      ok = (x, z) => {
        const q = ZONE_LIST[o.zone(x, z)];
        return q && (q.urban || GROUND.has(q.key));
      },
      blocked = (x, z) => {
        if (!ok(x, z) || o.shut?.([x, z], [x + 0.1, z])) return true;
        let hit = false;
        o.rail.query(x - 14, z - 14, x + 14, z + 14, (t) => {
          if (
            closestOnLine(
              [
                [t.a[0], t.a[2]],
                [t.b[0], t.b[2]],
              ],
              x,
              z,
            ).d < 14
          )
            hit = true;
        });
        return hit;
      };
    const wide = (e) => e.w / 2 + Math.max(e.swL || 0, e.swR || 0),
      good = (e) => carWay(e) && e.st === 'G' && e.lvl === 0 && !e.x?.foot && !e.x?.noside && !e.x?.lc;
    for (const [r, L] of [...isl].sort((a, b) => Q.km.get(b[0]) - Q.km.get(a[0]) || a[0] - b[0])) {
      if (Q.F(r) === Q.F(Q.main)) continue;
      const goals = [];
      for (const n of L) {
        const by = new Map();
        G.query(n.x - 420, n.z - 420, n.x + 420, n.z + 420, (t) => {
          if (t.e.dead || !good(t.e) || Q.F(t.e.a) !== Q.F(Q.main)) return;
          const c = closestOnLine([t.a, t.b], n.x, n.z),
            b = by.get(t.e.id);
          if (c.d < 420 && (!b || c.d < b.d)) by.set(t.e.id, { n, d: c.d, x: c.x, z: c.z });
        });
        goals.push(
          ...[...by.values()]
            .sort((a, b) => a.d - b.d)
            .filter((c, i, l) => !l.slice(0, i).some((q) => Math.hypot(q.x - c.x, q.z - c.z) < 90))
            .slice(0, 3),
        );
      }
      let best = null,
        tries = 0;
      const used = [];
      for (const q of goals.sort((a, b) => a.d - b.d || a.n.id - b.n.id)) {
        if (tries >= 14) break;
        if (used.some((u) => Math.hypot(u.n.x - q.n.x, u.n.z - q.n.z) + Math.hypot(u.x - q.x, u.z - q.z) < 90))
          continue;
        used.push(q);
        tries++;
        const way = routeSlope({ at: o.h }, [q.n.x, q.n.z], [q.x, q.z], {
          gmax: 0.13,
          cell: 12,
          margin: 260,
          wet: o.water,
          hit: blocked,
        });
        if (!way || plan(way.map((v) => [v[0], 0, v[1]])) > 1000) continue;
        // from the last street of the quarter that the way meets to the first one of the city
        let from = { n: q.n, i: 0, x: q.n.x, z: q.n.z },
          to = null;
        for (let i = 1; i < way.length && !to; i++) {
          const a = way[i - 1],
            b = way[i],
            H2 = [];
          G.query(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), (t) => {
            if (t.e.dead || !carWay(t.e)) return;
            const c = segInt(a, b, t.a, t.b);
            if (c && Math.hypot(c.x - q.n.x, c.z - q.n.z) > 1)
              H2.push({ e: t.e, s: t.s + t.l * c.u, u: c.t, x: c.x, z: c.z, i });
          });
          for (const c of H2.sort((p, w) => p.u - w.u)) {
            if (Q.F(c.e.a) === Q.F(r)) from = c;
            else {
              to = c;
              break;
            }
          }
        }
        if (!to) {
          const c = way[way.length - 1];
          let b = null;
          G.query(c[0] - 6, c[1] - 6, c[0] + 6, c[1] + 6, (t) => {
            if (t.e.dead || !good(t.e) || Q.F(t.e.a) !== Q.F(Q.main)) return;
            const k = closestOnLine([t.a, t.b], c[0], c[1]);
            if (k.d < 6 && (!b || k.d < b.d)) b = { e: t.e, d: k.d, s: t.s + k.s, x: k.x, z: k.z, i: way.length };
          });
          to = b;
        }
        if (!to || !good(to.e) || (from.e && !good(from.e))) continue;
        for (const c of [from, to])
          if (c.e) {
            const l = plan(c.e.pts),
              m = c.e.dist ? 16 : 26;
            if (c.s < m || c.s > l - m) {
              const w = g.nodes[c.s < m ? c.e.a : c.e.b];
              c.n = w;
              c.x = w.x;
              c.z = w.z;
            }
          }
        if (
          [from, to].some(
            (c) =>
              c.n &&
              (c.n.edges.length > 3 ||
                c.n.edges.some((k) => g.edges[k].lvl !== 0 || g.edges[k].st !== 'G' || g.edges[k].x?.foot)),
          )
        )
          continue;
        const pts = [
            [from.x, from.z],
            ...way
              .slice(from.i, to.i)
              .filter(
                (v) => Math.hypot(v[0] - from.x, v[1] - from.z) > 20 && Math.hypot(v[0] - to.x, v[1] - to.z) > 20,
              ),
            [to.x, to.z],
          ],
          len = plan(pts.map((v) => [v[0], 0, v[1]]));
        if (len < 24) continue;
        const sharp = [
          [from, pts[0], pts[1]],
          [to, pts[pts.length - 1], pts[pts.length - 2]],
        ].some(([c, a, b]) => {
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]),
            ux = (b[0] - a[0]) / l,
            uz = (b[1] - a[1]) / l;
          if (c.n) return !clear(c.n, ux, uz);
          const w = spot(c.e, c.s);
          return Math.abs(w[2] * uz - w[3] * ux) < 0.6;
        });
        if (sharp) continue;
        // no stretch beside another road that is closer than both need, not too steep
        const S = [];
        for (let i = 1; i < pts.length; i++) {
          const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
          for (let k = 0; k < l; k += 8)
            S.push([
              pts[i - 1][0] + ((pts[i][0] - pts[i - 1][0]) * k) / l,
              pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * k) / l,
            ]);
        }
        let beside = 0;
        for (const v of S) {
          if (Math.hypot(v[0] - from.x, v[1] - from.z) < 26 || Math.hypot(v[0] - to.x, v[1] - to.z) < 26) continue;
          let near = false;
          G.query(v[0] - 24, v[1] - 24, v[0] + 24, v[1] + 24, (t) => {
            if (!t.e.dead && carWay(t.e) && t.e.lvl === 0 && closestOnLine([t.a, t.b], v[0], v[1]).d < wide(t.e) + 5)
              near = true;
          });
          if (near) beside++;
        }
        if (beside) continue;
        const y = S.map((v) => o.h(v[0], v[1]));
        let up = 0;
        for (let i = 3; i < y.length; i++) up = Math.max(up, Math.abs(y[i] - y[i - 3]) / 24);
        if (up * 0.75 > STEEP || Math.abs(y[0] - y[y.length - 1]) / Math.max(20, len - 2 * FLAT) > 0.15) continue;
        const v = len * price(up * 0.75) + (to.e.dist ? 0 : 20);
        if (!best || v < best.v) best = { v, from, to, pts };
      }
      if (!best) continue;
      const end = (c) => {
          if (c.n) return c.n;
          const q = g.splitEdge(c.e, c.s);
          put(q.e1);
          put(q.e2);
          q.node.kind = K.JUNCTION;
          return q.node;
        },
        A = end(best.from),
        B = end(best.to),
        dist = g.edges[A.edges[0]].dist || 1;
      put(
        g.addEdge(
          A,
          B,
          R.LANE,
          best.pts.map((v, i) =>
            i === 0 ? [A.x, 0, A.z] : i === best.pts.length - 1 ? [B.x, 0, B.z] : [v[0], 0, v[1]],
          ),
          { dist, w: 5.5, lf: 1, lb: 1 },
        ),
      );
      for (const q of [A, B]) if (q.kind <= K.END) q.kind = K.JUNCTION;
      count.climbs++;
      Q = groups();
    }
    if (count.climbs) joinCrossings(g);
  }
  // ---- 5. what no car can reach: short lanes on the hill are footpaths, scraps that not even a footpath reaches go
  Q = groups();
  {
    const up = new Int32Array(g.nodes.length).map((_, i) => i),
      F = (i) => {
        while (up[i] !== i) i = up[i] = up[up[i]];
        return i;
      };
    for (const e of g.edges) if (!e.dead) up[F(e.a)] = F(e.b);
    const root = F(g.edges.find((e) => carWay(e) && Q.F(e.a) === Q.main).a),
      all = new Map();
    for (const e of g.edges)
      if (!e.dead) {
        const r = F(e.a);
        all.set(r, (all.get(r) || 0) + plan(e.pts));
      }
    for (const e of o.part ? [] : g.edges) {
      if (e.dead || !(e.dist > 0)) continue;
      if (F(e.a) !== root && all.get(F(e.a)) < 900) {
        g.removeEdge(e);
        count.gone++;
        continue;
      }
      if (!carWay(e) || Q.F(e.a) === Q.main) continue;
      const L = Q.km.get(Q.F(e.a));
      if (L < 400 && land(e)) {
        e.cls = R.ALLEY;
        e.lf = e.lb = 0;
        e.w = Math.min(e.w, 3.4);
        e.swL = e.swR = 0;
        e.med = 0;
        count.foot++;
      } else {
        count.left++;
        count.leftKm += plan(e.pts) / 1000;
      }
    }
  }
  count.leftKm = +count.leftKm.toFixed(1);
  return count;
}
/** Two ground roads between the same two junctions that run on top of each other: the small one goes, of two small ones the lesser. Returns the number of roads taken out. */
export function dropTwins(g) {
  const M = new Map();
  let n = 0;
  for (const e of g.edges) {
    if (e.dead || e.cls < R.TRUNK || e.st !== 'G' || e.lvl !== 0 || e.x?.foot) continue;
    const k = Math.min(e.a, e.b) * 2 ** 26 + Math.max(e.a, e.b);
    (M.get(k) || M.set(k, []).get(k)).push(e);
  }
  for (const l of M.values()) {
    if (l.length < 2) continue;
    l.sort((a, b) => (a.dist > 0) - (b.dist > 0) || carWay(b) - carWay(a) || b.w - a.w || a.id - b.id);
    const keep = [];
    for (const e of l) {
      const p = e.pts,
        L = plan(p),
        far = (q) => {
          const line = q.pts.map((v) => [v[0], v[2]]);
          let w = 0,
            s = 0;
          for (let i = 1; i < p.length; i++) {
            const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]),
              m = Math.max(1, Math.ceil(d / 6));
            for (let j = 1; j <= m; j++) {
              const t = j / m,
                u = s + d * t;
              if (u < L * 0.2 || u > L * 0.8) continue;
              w = Math.max(
                w,
                closestOnLine(
                  line,
                  p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t,
                  p[i - 1][2] + (p[i][2] - p[i - 1][2]) * t,
                ).d,
              );
            }
            s += d;
          }
          return w;
        };
      if (e.dist > 0 && !e.x?.lc && keep.some((q) => far(q) < (q.w + e.w) / 2)) {
        g.removeEdge(e);
        n++;
      } else keep.push(e);
    }
  }
  return n;
}
