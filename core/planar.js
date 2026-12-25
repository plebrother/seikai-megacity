// Planar street networks: raw polylines -> noded graph -> faces (superblocks, blocks).
import { SpatialGrid, segInt, dist2, signedArea, polyLen, bbox, inPoly } from './geo.js';

/** Nodes a set of polylines. lines: [{ pts:[[x,z]..], pr }] (higher pr keeps its exact geometry).
 *  late: line ends are pulled onto this line only when no other one is near.
 *  snap: cut points closer than this become one node. endSnap: line ends closer than this to another line are pulled onto it.
 *  Returns { nodes:[{x,z,e:[edge index]}], edges:[{a,b,line,s0,s1,pts}] }; line = index into lines, s0..s1 = arc range on it. */
export function planarize(lines, { snap = 2.5, endSnap = 8 } = {}) {
  let g = nodeOnce(lines, snap, endSnap); // merging nodes bends lines a little, which can create new crossings: repeat until stable
  for (let k = 0; k < 6; k++) {
    const h = nodeOnce(
      g.edges.map((e) => ({ pts: e.pts, pr: lines[e.line].pr })),
      snap,
      0,
    );
    const same = h.edges.length === g.edges.length && h.nodes.length === g.nodes.length;
    for (const e of h.edges) {
      const o = g.edges[e.line],
        l = polyLen(o.pts) || 1;
      e.line = o.line;
      e.s0 = o.s0 + (e.s0 / l) * (o.s1 - o.s0);
      e.s1 = o.s0 + Math.min(1, e.s1 / l) * (o.s1 - o.s0);
    }
    g = h;
    if (same) break;
  }
  return g;
}
function nodeOnce(lines, snap, endSnap) {
  const L = lines.map((l, i) => {
    const p = [];
    for (const q of l.pts) if (!p.length || dist2(p[p.length - 1], q) > 1e-4) p.push([q[0], q[1]]);
    return { i, pr: l.pr ?? 0, p, cuts: [], fix: !!l.fix, late: !!l.late };
  });
  const grid = () => {
    const G = new SpatialGrid(40);
    for (const l of L)
      for (let k = 1; k < l.p.length; k++) {
        const a = l.p[k - 1],
          b = l.p[k];
        G.insert(
          { l, k, a, b },
          Math.min(a[0], b[0]),
          Math.min(a[1], b[1]),
          Math.max(a[0], b[0]),
          Math.max(a[1], b[1]),
        );
      }
    return G;
  };
  if (endSnap > 0) {
    const G = grid();
    for (const l of L) {
      if (l.fix || l.p.length < 2) continue;
      for (const e of [0, l.p.length - 1]) {
        const q = l.p[e];
        let best = null,
          bd = endSnap,
          b2 = null,
          bl = endSnap;
        G.query(q[0] - bd, q[1] - bd, q[0] + bd, q[1] + bd, (s) => {
          if (s.l === l) return;
          const a = s.l.p[s.k - 1],
            b = s.l.p[s.k] /* where it is now: two loose ends that face each other must not both move */,
            dx = b[0] - a[0],
            dz = b[1] - a[1],
            l2 = dx * dx + dz * dz,
            t = l2 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dz) / l2)) : 0,
            x = a[0] + dx * t,
            z = a[1] + dz * t,
            d = Math.hypot(q[0] - x, q[1] - z);
          if (s.l.late) {
            if (d < bl) {
              bl = d;
              b2 = [x, z];
            }
          } else if (d < bd) {
            bd = d;
            best = [x, z];
          }
        });
        if (best || b2) l.p[e] = best || b2;
      }
    }
  }
  const G = grid();
  for (const l of L) {
    l.s = [0];
    for (let k = 1; k < l.p.length; k++) l.s.push(l.s[k - 1] + dist2(l.p[k - 1], l.p[k]));
  }
  for (const l of L)
    for (let k = 1; k < l.p.length; k++) {
      const a = l.p[k - 1],
        b = l.p[k],
        e = 0.02,
        me = { l, k };
      G.query(
        Math.min(a[0], b[0]) - e,
        Math.min(a[1], b[1]) - e,
        Math.max(a[0], b[0]) + e,
        Math.max(a[1], b[1]) + e,
        (s) => {
          if (s.l.i < l.i || (s.l === l && s.k <= k + 1)) return;
          const la = dist2(a, b),
            lb = dist2(s.a, s.b),
            r = segInt(a, b, s.a, s.b, 0.02 / Math.max(0.1, Math.min(la, lb)));
          if (!r) return;
          l.cuts.push([l.s[k - 1] + Math.max(0, Math.min(1, r.t)) * la, r.x, r.z]);
          s.l.cuts.push([s.l.s[s.k - 1] + Math.max(0, Math.min(1, r.u)) * lb, r.x, r.z]);
        },
      );
      void me;
    }
  const near = Math.min(0.8, snap),
    nodes = [],
    edges = [],
    NG = new SpatialGrid(Math.max(4, snap * 4));
  const nodeAt = (x, z) => {
    let best = null,
      bd = snap;
    NG.query(x - snap, z - snap, x + snap, z + snap, (n) => {
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bd) {
        bd = d;
        best = n;
      }
    });
    if (best) return best;
    const n = { id: nodes.length, x, z, e: [] };
    nodes.push(n);
    NG.insert(n, x, z, x, z);
    return n;
  };
  for (const l of L.slice().sort((a, b) => b.pr - a.pr || a.i - b.i)) {
    if (l.p.length < 2) continue;
    const T = l.s[l.s.length - 1],
      c = [[0, ...l.p[0]], ...l.cuts, [T, ...l.p[l.p.length - 1]]].sort((a, b) => a[0] - b[0]);
    let prev = nodeAt(c[0][1], c[0][2]),
      ps = 0;
    for (let i = 1; i < c.length; i++) {
      const n = nodeAt(c[i][1], c[i][2]),
        s = c[i][0];
      const mid = [];
      for (let k = 1; k < l.p.length - 1; k++) if (l.s[k] > ps + near && l.s[k] < s - near) mid.push(l.p[k]);
      if (n === prev) {
        if (s - ps < Math.min(20, snap * 10) || !mid.length) {
          ps = s;
          continue;
        } // a tiny hook at a node: cut it off
        const m = mid[mid.length >> 1],
          h = nodeAt(m[0], m[1]);
        if (h === n) continue;
        add(prev, h, l, ps, (ps + s) / 2, mid.slice(0, mid.length >> 1));
        add(h, n, l, (ps + s) / 2, s, mid.slice((mid.length >> 1) + 1));
        ps = s;
        continue;
      }
      add(prev, n, l, ps, s, mid);
      prev = n;
      ps = s;
    }
  }
  function add(a, b, l, s0, s1, mid) {
    const pts = [
      [a.x, a.z],
      ...mid.filter(
        (q) => Math.hypot(q[0] - a.x, q[1] - a.z) > near * 0.6 && Math.hypot(q[0] - b.x, q[1] - b.z) > near * 0.6,
      ),
      [b.x, b.z],
    ]; // drop doubles
    for (const i of a.e) {
      const o = edges[i];
      if ((o.a === a.id && o.b === b.id) || (o.a === b.id && o.b === a.id)) {
        const m = pts[pts.length >> 1],
          q = o.pts;
        let d = 1e9;
        for (let k = 1; k < q.length; k++) d = Math.min(d, segD(m, q[k - 1], q[k]));
        if (pts.length === 2 ? q.length === 2 : d < Math.min(4, snap * 2)) return;
      }
    }
    const e = { id: edges.length, a: a.id, b: b.id, line: l.i, s0, s1, pts };
    edges.push(e);
    a.e.push(e.id);
    b.e.push(e.id);
  }
  return { nodes, edges };
}
const segD = (q, a, b) => {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    l2 = dx * dx + dz * dz,
    t = l2 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dz) / l2)) : 0;
  return Math.hypot(q[0] - a[0] - dx * t, q[1] - a[1] - dz * t);
};

/** Removes dead-end edges shorter than minLen, repeatedly. keep(edge, node) may protect. Edges get dead = true. */
export function pruneDangles(g, minLen = 15, keep = () => false) {
  let n = 0,
    again = true;
  while (again) {
    again = false;
    for (const v of g.nodes) {
      if (v.e.length !== 1) continue;
      const e = g.edges[v.e[0]];
      if (e.dead || polyLen(e.pts) >= minLen || keep(e, v)) continue;
      drop(g, e);
      n++;
      again = true;
    }
  }
  return n;
}
export function drop(g, e) {
  e.dead = true;
  for (const i of [e.a, e.b]) g.nodes[i].e = g.nodes[i].e.filter((k) => k !== e.id);
}

/** Bounded faces of a planar graph. Accepts planarize() output or anything with nodes[{x,z}] and edges[{a,b,pts:[[x,z]..]}] (dead edges skipped).
 *  Each face: { poly:[[x,z]..] (positive signedArea), sides:[{ e: edge index, dir: 1|-1 }] in ring order, idx:[index into sides per poly segment], area,
 *  holes:[{ poly, sides, area }] (outlines of separate networks inside) }.
 *  spurs: false removes dead ends from the outline (recommended). */
export function facesOf(g, { spurs = false, minArea = 1 } = {}) {
  const E = g.edges,
    N = g.nodes,
    deg = new Int32Array(N.length),
    off = new Uint8Array(E.length);
  E.forEach((e, i) => {
    if (e.dead || e.a === e.b) off[i] = 1;
    else {
      deg[e.a]++;
      deg[e.b]++;
    }
  });
  const at = N.map(() => []);
  E.forEach((e, i) => {
    if (!off[i]) {
      at[e.a].push(i);
      at[e.b].push(i);
    }
  });
  if (!spurs) {
    const q = [];
    deg.forEach((d, i) => {
      if (d === 1) q.push(i);
    });
    while (q.length) {
      const v = q.pop();
      if (deg[v] !== 1) continue;
      const i = at[v].find((k) => !off[k]);
      if (i === undefined) continue;
      off[i] = 1;
      const o = E[i].a === v ? E[i].b : E[i].a;
      deg[v]--;
      if (--deg[o] === 1) q.push(o);
    }
  }
  const out = N.map(() => []);
  E.forEach((e, i) => {
    if (off[i]) return;
    const p = e.pts,
      n = p.length;
    out[e.a].push([Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]), i * 2]);
    out[e.b].push([Math.atan2(p[n - 2][1] - p[n - 1][1], p[n - 2][0] - p[n - 1][0]), i * 2 + 1]);
  });
  const pos = new Int32Array(E.length * 2).fill(-1);
  for (const l of out) {
    l.sort((a, b) => a[0] - b[0]);
    l.forEach((q, k) => {
      pos[q[1]] = k;
    });
  }
  const next = (h) => {
    const e = E[h >> 1],
      v = h & 1 ? e.a : e.b,
      l = out[v],
      k = pos[h ^ 1];
    return l[(k + l.length - 1) % l.length][1];
  };
  const seen = new Uint8Array(E.length * 2),
    F = [],
    outer = [];
  for (let h0 = 0; h0 < E.length * 2; h0++) {
    if (off[h0 >> 1] || seen[h0]) continue;
    let h = h0,
      guard = 0;
    const poly = [],
      sides = [],
      idx = [];
    do {
      seen[h] = 1;
      const e = E[h >> 1],
        fw = !(h & 1),
        p = e.pts,
        n = p.length,
        s = sides.length;
      sides.push({ e: h >> 1, dir: fw ? 1 : -1 });
      for (let k = 0; k < n - 1; k++) {
        poly.push(p[fw ? k : n - 1 - k]);
        idx.push(s);
      }
      h = next(h);
    } while (h !== h0 && guard++ < 1e5);
    const A = signedArea(poly);
    if (A > minArea) F.push({ poly, sides, idx, area: A, holes: [] });
    else if (A < -1) outer.push({ poly, sides, area: -A });
  }
  // separate networks inside a face become its holes (area stays the outline area)
  if (outer.length > 1) {
    const G = new SpatialGrid(200);
    for (const q of F) {
      const b = bbox(q.poly);
      G.insert(q, b.x0, b.z0, b.x1, b.z1);
    }
    for (const o of outer) {
      const p = o.poly[0];
      let best = null;
      G.query(p[0], p[1], p[0], p[1], (q) => {
        if (
          q.area > o.area &&
          (!best || q.area < best.area) &&
          inPoly(q.poly, p[0] + 1e-7, p[1] + 1e-7) &&
          !q.sides.some((k) => k.e === o.sides[0].e)
        )
          best = q;
      });
      if (best) best.holes.push(o);
    }
  }
  return F;
}

// ---- cleaning of noded networks. rank(e) = importance, the lower one gives way
/** Merges nodes joined by edges shorter than min; near vertices within `clear` metres of the kept node are dropped. Returns the number of changes. */
export function contract(g, min, rank, { clear = min * 0.9, hold = () => false } = {}) {
  let n = 0;
  for (const e of g.edges) {
    if (e.dead || e.fix || e.a === e.b || polyLen(e.pts) >= min) continue;
    const A = g.nodes[e.a],
      B = g.nodes[e.b],
      pr = (v) => (v.fix ? 1e12 : 0) + v.e.reduce((m, i) => (i === e.id ? m : Math.max(m, rank(g.edges[i]))), 0),
      [k, d] = pr(A) >= pr(B) ? [A, B] : [B, A];
    if (d.fix) {
      drop(g, e);
      n++;
      continue;
    }
    if (hold(e, d)) continue;
    drop(g, e);
    n++;
    for (const i of d.e.slice()) {
      const f = g.edges[i],
        end = f.b === d.id;
      if (f.a === d.id && f.b === d.id) {
        drop(g, f);
        continue;
      }
      const p = end ? f.pts.slice() : f.pts.slice().reverse();
      while (p.length > 2 && Math.hypot(p[p.length - 2][0] - k.x, p[p.length - 2][1] - k.z) < clear)
        p.splice(p.length - 2, 1);
      p[p.length - 1] = [k.x, k.z];
      f.pts = end ? p : p.reverse();
      if (end) f.b = k.id;
      else f.a = k.id;
      d.e = d.e.filter((q) => q !== i);
      k.e.push(i);
      if (f.a === f.b) drop(g, f);
    }
  }
  return n;
}
/** Of two edges between the same nodes with nearly the same course only one stays. */
export function dropDoubles(g, tol, rank) {
  let n = 0;
  for (const v of g.nodes) {
    const s = new Map();
    for (const i of v.e.slice()) {
      const e = g.edges[i];
      if (e.dead) continue;
      const o = e.a === v.id ? e.b : e.a,
        q = s.get(o);
      if (q === undefined || g.edges[q].dead) {
        s.set(o, i);
        continue;
      }
      const f = g.edges[q],
        m =
          e.pts.length > 2
            ? e.pts[e.pts.length >> 1]
            : [(e.pts[0][0] + e.pts[1][0]) / 2, (e.pts[0][1] + e.pts[1][1]) / 2];
      let d = 1e9;
      for (let k = 1; k < f.pts.length; k++) d = Math.min(d, segD(m, f.pts[k - 1], f.pts[k]));
      if (d < tol) {
        const w = rank(e) < rank(f) ? e : f;
        drop(g, w);
        if (w === f) s.set(o, i);
        n++;
      }
    }
  }
  return n;
}
/** Direction (unit vector away from node v) of edge e measured over the first `reach` metres. */
export function armDir(g, e, v, reach = 15) {
  const p = e.a === v.id ? e.pts : e.pts.slice().reverse();
  let i = 1,
    l = 0;
  while (i < p.length - 1 && (l += dist2(p[i - 1], p[i])) < reach) i++;
  const dx = p[i][0] - p[0][0],
    dz = p[i][1] - p[0][1],
    q = Math.hypot(dx, dz) || 1;
  return [dx / q, dz / q];
}
/** Removes the lesser arm where two arms leave a node at less than `min` radians. Edges longer than `keep` metres stay. */
export function dropAcute(g, min, rank, { keep = 1e9, reach = 15 } = {}) {
  let n = 0;
  const c0 = Math.cos(min);
  for (const v of g.nodes) {
    if (v.e.length < 3) continue;
    for (let again = true; again;) {
      again = false;
      const A = v.e.map((i) => [g.edges[i], armDir(g, g.edges[i], v, reach)]);
      outer: for (let i = 0; i < A.length; i++)
        for (let j = i + 1; j < A.length; j++) {
          if (A[i][1][0] * A[j][1][0] + A[i][1][1] * A[j][1][1] < c0) continue;
          const w = rank(A[i][0]) < rank(A[j][0]) ? A[i][0] : A[j][0];
          if (w.fix || polyLen(w.pts) > keep) continue;
          drop(g, w);
          n++;
          again = v.e.length > 2;
          break outer;
        }
    }
  }
  return n;
}
/** Removes the least important side of faces that are too small or too thin. */
export function dropSlivers(g, minArea, minThick, rank) {
  let n = 0;
  for (const f of facesOf(g)) {
    const th = (2 * f.area) / polyLen([...f.poly, f.poly[0]]);
    if (f.area > minArea && th > minThick) continue;
    const e = f.sides
      .map((s) => g.edges[s.e])
      .filter((q) => !q.dead && !q.fix)
      .sort((a, b) => rank(a) - rank(b))[0];
    if (e) {
      drop(g, e);
      n++;
    }
  }
  return n;
}
/** Labels connected components: { comp: Int32Array per node, len: [metres of edges] }. */
export function components(g) {
  const comp = new Int32Array(g.nodes.length).fill(-1),
    len = [];
  g.nodes.forEach((v, i) => {
    if (comp[i] >= 0 || !v.e.length) return;
    const q = [i],
      c = len.length;
    comp[i] = c;
    let l = 0;
    while (q.length) {
      const a = g.nodes[q.pop()];
      for (const k of a.e) {
        const e = g.edges[k],
          o = e.a === a.id ? e.b : e.a;
        l += polyLen(e.pts) / 2;
        if (comp[o] < 0) {
          comp[o] = c;
          q.push(o);
        }
      }
    }
    len.push(l);
  });
  return { comp, len };
}
