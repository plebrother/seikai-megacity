// Junctions of a whole RoadGraph (core/graph.js): straight ends, trims that fit every edge, polygons, approach codes.
//   const r = buildJunctions(g, { nodes, skip, straight })   -> { polys: Map(node id -> [[x,z]..]), tight: [node ids], short: [edge ids] }
// Sets e.ta, e.tb and the edge extras e.x.na / e.x.nb (approach codes of core/junction.js, read by the road layer). `straight` replaces the
// points inside a trim by a straight end, as the junction contract demands. Heights are untouched: call levelEnds(g) after they are final.
import { computeJunction, junctionLayout, approachCodes } from './junction.js';

const len = (p) => {
  let s = 0;
  for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
  return s;
};
const FAST = (e) => e.cls <= 1;

/** Point list from the given end with everything up to arc distance d replaced by one straight piece. */
function straighten(e, end, d) {
  const p = end ? e.pts.slice().reverse() : e.pts;
  let s = 0,
    i = 1;
  for (; i < p.length - 1; i++) {
    const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
    if (s + l >= d - 1e-6) break;
    s += l;
  }
  if (i === 1) return;
  const a = p[i - 1],
    b = p[i],
    l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1,
    t = Math.min(1, Math.max(0, (d - s) / l)),
    q = a.map((v, k) => v + (b[k] - v) * t),
    rest = p.slice(i);
  if (Math.hypot(q[0] - b[0], q[2] - b[2]) < 0.05 && rest.length > 1) rest.shift();
  const o = [p[0], q, ...rest];
  if (o.length > 2 && Math.hypot(q[0] - o[2][0], q[2] - o[2][2]) < 1e-3) o.splice(1, 1);
  e.pts = end ? o.reverse() : o;
}
/** Arms of a node in the format of computeJunction. */
export function armsOf(g, n) {
  const o = [];
  for (const i of n.edges) {
    const e = g.edges[i];
    if (e.dead) continue;
    for (const end of e.a === e.b ? [0, 1] : [e.a === n.id ? 0 : 1]) {
      const p = e.pts,
        a = end ? p[p.length - 1] : p[0],
        b = end ? p[p.length - 2] : p[1],
        l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      o.push({
        id: i,
        e: i,
        end,
        cls: e.cls,
        w: e.w,
        hw: e.w / 2,
        li: end ? e.lf : e.lb,
        lo: end ? e.lb : e.lf,
        med: e.med,
        st: e.st,
        dx: (b[0] - a[0]) / l,
        dz: (b[2] - a[2]) / l,
        swL: end ? e.swR : e.swL,
        swR: end ? e.swL : e.swR,
      });
    }
  }
  return o;
}
export function buildJunctions(g, { nodes = g.nodes, skip = () => false, straight = true, keep = 1.2 } = {}) {
  const list = nodes.filter((n) => n.edges.length > 1 && !skip(n) && !n.edges.some((i) => FAST(g.edges[i]))),
    L = new Map(),
    lenOf = (e) => {
      let l = L.get(e.id);
      if (l === undefined) L.set(e.id, (l = len(e.pts)));
      return l;
    },
    lim = new Map(),
    tight = new Set(),
    polys = new Map(),
    short = new Set();
  const get = (e, end) => (end ? e.tb : e.ta) || 0,
    set = (e, end, v) => {
      if (end) e.tb = v;
      else e.ta = v;
    },
    arms = (n) => armsOf(g, n).map((a) => ({ ...a, max: lim.get(a.e * 2 + a.end) ?? lenOf(g.edges[a.e]) * 0.8 }));
  const solve = (N, D) => {
    for (const n of N) {
      if (straight)
        for (const a of armsOf(g, n)) {
          const e = g.edges[a.e];
          straighten(
            e,
            a.end,
            Math.min(
              Math.max(lenOf(e) * 0.48, D ? 0 : lenOf(e) - get(e, 1 - a.end) - 0.9),
              D ? D : get(e, a.end) + 0.6,
            ),
          );
          L.delete(e.id);
        }
      const A = arms(n),
        r = computeJunction(n, A, { plan: true });
      A.forEach((a, i) => set(g.edges[a.e], a.end, r.trims[i]));
      if (r.tight.length) tight.add(n.id);
      else tight.delete(n.id);
    }
  };
  solve(list, 10);
  solve(list, 0);
  const inList = new Set(list.map((n) => n.id));
  // edges too short for both trims: share the length by what each end asked for, then settle the nodes again
  for (let k = 0; k < 4; k++) {
    const again = new Set();
    for (const n of list)
      for (const i of n.edges) {
        const e = g.edges[i],
          l = lenOf(e),
          s = e.ta + e.tb;
        if (s <= l - keep + 0.02) continue;
        const f = Math.max(0.3, l - keep) / s;
        lim.set(e.id * 2, e.ta * f);
        lim.set(e.id * 2 + 1, e.tb * f);
        for (const id of [e.a, e.b]) if (inList.has(id)) again.add(id);
      }
    if (!again.size) break;
    solve(
      [...again].map((i) => g.nodes[i]),
      0,
    );
  }
  for (const n of list)
    for (const i of n.edges) {
      const e = g.edges[i],
        l = lenOf(e),
        s = e.ta + e.tb;
      if (s > l - 0.3) {
        const f = Math.max(0.1, l - 0.4) / s;
        e.ta = Math.floor(e.ta * f * 100) / 100;
        e.tb = Math.floor(e.tb * f * 100) / 100;
        short.add(e.id);
      }
    }
  for (const n of list) {
    const A = armsOf(g, n).map((a) => ({ ...a, t: get(g.edges[a.e], a.end) })),
      J = junctionLayout(n, A);
    if (J.poly.length > 2) polys.set(n.id, J.poly);
    const c = approachCodes(n, A);
    A.forEach((a, i) => {
      if (c[i]) {
        const e = g.edges[a.e];
        e.x = { ...e.x, [a.end ? 'nb' : 'na']: c[i] };
      }
    });
  }
  return { polys, tight: [...tight], short: [...short] };
}
/** Makes every edge level from its nodes to its trims: points inside a trim take the height of the node, a point is added at the trim. */
export function levelEnds(g) {
  for (const e of g.edges)
    for (const end of [0, 1]) {
      const t = end ? e.tb : e.ta;
      if (e.dead || !(t > 0)) continue;
      const p = end ? e.pts.slice().reverse() : e.pts,
        y = p[0][1],
        o = [p[0]];
      let s = 0,
        done = false;
      for (let i = 1; i < p.length; i++) {
        const a = p[i - 1],
          b = p[i],
          l = Math.hypot(b[0] - a[0], b[2] - a[2]);
        if (!done && s + l >= t - 1e-6) {
          const k = l ? (t - s) / l : 1;
          if (k < 1 - 1e-4 / (l || 1)) {
            o.push([a[0] + (b[0] - a[0]) * k, y, a[2] + (b[2] - a[2]) * k]);
            o.push(b);
          } else o.push([b[0], y, b[2]]);
          done = true;
        } else o.push(done ? b : [b[0], y, b[2]]);
        s += l;
      }
      e.pts = end ? o.reverse() : o;
    }
}
