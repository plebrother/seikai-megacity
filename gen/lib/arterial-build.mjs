// From the cleaned network of lines to the road graph: classes, lanes, medians and names in long runs, grade separated crossings, tunnels, mountain roads.
import { ROADS as R, ROAD_LIST, NODE_KIND as K, CLEAR, DECK } from '../../core/constants.js';
import { Rng, hashStr, hashN } from '../../core/rng.js';
import { resample, polyLen, pointAt, dist2, cut2, closestOnLine, SpatialGrid, segInt } from '../../core/geo.js';
import { RoadGraph } from '../../core/graph.js';
import { fair, minRadius } from './arterial-align.mjs';
import { through as roundJoint } from './curves.mjs';

const RURAL = new Set(['FARM', 'FOREST', 'NONE']),
  WORKS = new Set(['INDUSTRIAL', 'PORT', 'RAILYARD']);
/** Values of a run of edges in pieces of at least `min` metres: short pieces take the value of the longer neighbour. v[i] of length l[i]. */
export function pieces(v, l, min) {
  let o = [];
  v.forEach((x, i) => {
    const q = o[o.length - 1];
    if (q && q.x === x) {
      q.n++;
      q.l += l[i];
    } else o.push({ x, n: 1, l: l[i] });
  });
  while (o.length > 1) {
    let k = 0;
    o.forEach((q, i) => {
      if (q.l < o[k].l) k = i;
    });
    if (o[k].l >= min) break;
    const a = o[k - 1],
      b = o[k + 1];
    o[k].x = !a ? b.x : !b ? a.x : a.l >= b.l ? a.x : b.x;
    const m = [];
    for (const q of o) {
      const p = m[m.length - 1];
      if (p && p.x === q.x) {
        p.n += q.n;
        p.l += q.l;
      } else m.push(q);
    }
    o = m;
  }
  return o.flatMap((q) => new Array(q.n).fill(q.x));
}

/** Class and cross-section of every edge of the net: { cls, lf, lb, med, swL, swR }. A road keeps them for at least a kilometre and changes only at junctions. */
export function sections(net, lines, key, busy) {
  const out = new Map(),
    look = (e) => {
      const p = resample(e.pts, 90),
        c = {};
      let b = 0;
      for (const q of p) {
        const k = key(q[0], q[1]),
          t = RURAL.has(k) ? 'r' : WORKS.has(k) ? 'w' : 'c';
        c[t] = (c[t] || 0) + 1;
        b += busy(q[0], q[1]);
      }
      return { t: Object.keys(c).sort((x, y) => c[y] - c[x])[0], b: b / p.length };
    };
  for (const r of net.runs()) {
    const l = lines[r.line],
      E = r.edges.map((q) => q.e),
      len = E.map((e) => polyLen(e.pts)),
      S = E.map(look),
      avg = S.reduce((s, q, i) => s + q.b * len[i], 0) / r.len,
      big = l.pr > 6.1 || (r.len > 3600 && avg > 0.25) || (r.len > 1500 && avg > 0.48) || avg > 0.64;
    const cls = pieces(
        S.map((q) =>
          l.cls !== R.AVENUE
            ? l.cls
            : l.old || l.tram
              ? R.AVENUE
              : q.t === 'r'
                ? R.COLLECTOR
                : q.t === 'w'
                  ? R.INDUSTRIAL
                  : big
                    ? R.AVENUE
                    : R.COLLECTOR,
        ),
        len,
        1100,
      ),
      wide = pieces(
        S.map((q) => (q.t === 'r' ? 1 : q.b > 0.6 ? 3 : 2)),
        len,
        1300,
      ),
      h = hashStr(l.name || '' + l.id) % 100;
    E.forEach((e, i) => {
      const c = cls[i],
        w = wide[i],
        o = { cls: c };
      if (c === R.TRUNK) {
        o.lf = o.lb = l.under ? Math.max(2, w) : w;
        o.med = l.under ? 7 : w === 1 ? 0 : 3;
        if (w === 1 && !l.under) o.swL = o.swR = 2.5;
      } else if (c === R.BOULEVARD) {
        if (l.plan === 'b1') {
          o.med = 14;
          o.swL = o.swR = 8;
        }
      } else if (c === R.AVENUE) {
        o.med = l.tram ? 0 : h < 22 && w < 3 ? 2.5 : 0;
        if (w === 3 && r.len > 3200) {
          o.lf = o.lb = 3;
          o.swL = o.swR = 4.5;
        }
      } else if (c === R.INDUSTRIAL && r.len > 3500) o.lf = o.lb = 2;
      else if (c === R.COLLECTOR && S[i].t === 'r') o.swL = o.swR = 1.5;
      out.set(e, o);
    });
  }
  return out;
}

const LONG = ['大街', '大街', '新街', '本街', '南街', '东街', '中央街', '横街'],
  CROSS = ['路', '路', '大路', '北路', '西路', '南路', '东路', '新路', '马路', '坂'];
/** Names for the lines without one, after the district they cross in the middle: streets along the grid of the district end in 街, those across it in 路. Every name exists once. */
export function nameLines(lines, districts, at) {
  const used = new Set(lines.map((l) => l.name).filter(Boolean)),
    D = new Map(districts.map((d) => [d.id, d]));
  for (const l of lines) {
    if (l.name) continue;
    const L = polyLen(l.pts),
      m = pointAt(l.pts, L / 2),
      q = new Rng(hashN(Math.round(m.x), Math.round(m.z), 20)),
      d0 = D.get(at(m.x, m.z)),
      a = ((d0?.ang || 0) * Math.PI) / 180,
      S = Math.abs(Math.cos(a) * m.dx + Math.sin(a) * m.dz) > 0.7 ? LONG : CROSS;
    for (let i = 0; i < 80 && !l.name; i++) {
      const p = i < 12 ? m : pointAt(l.pts, q.f(0, L)),
        n =
          (D.get(at(p.x, p.z))?.zh || '霁海') +
          (i < 40
            ? S[Math.min(S.length - 1, i < 12 ? (i + (hashStr(l.id + 'n') % 3)) % S.length : q.i(0, S.length - 1))]
            : `${q.i(2, 40)}号${S === LONG ? '街' : '路'}`);
      if (!used.has(n)) {
        l.name = n;
        used.add(n);
      }
    }
  }
}

/** The net as a RoadGraph (points at most 28 m apart). sec: result of sections(). */
export function toGraph(net, lines, sec, H, tree) {
  const g = new RoadGraph(),
    nm = new Map(),
    node = (i) => {
      let q = nm.get(i);
      if (!q) {
        const v = net.N[i];
        q = g.addNode(v.x, v.z, H.at(v.x, v.z), v.e.length === 1 ? K.END : v.e.length === 2 ? K.JOINT : K.JUNCTION);
        nm.set(i, q);
      }
      return q;
    };
  for (const e of net.E) {
    if (e.dead) continue;
    const l = lines[e.line],
      { cls, ...s } = sec.get(e),
      x = {};
    if (l.under) x.under = l.under;
    if (l.tree || tree[l.name]) x.tree = l.tree || tree[l.name];
    if (l.old) x.old = 1;
    const f = g.addEdge(node(e.a), node(e.b), cls, resample(e.pts, 20), {
      ...s,
      name: l.name,
      x: Object.keys(x).length ? x : null,
    });
    f.line = l;
  }
  return g;
}

/** Unit direction of edge e leaving node v, measured over `reach` metres. */
export const leave = (g, v, e, reach = 30) => {
  const p = (e.a === v.id ? e.pts : e.pts.slice().reverse()).map((q) => [q[0], q[2]]),
    q = pointAt(p, Math.min(reach, polyLen(p))),
    l = Math.hypot(q.x - v.x, q.z - v.z) || 1;
  return [(q.x - v.x) / l, (q.z - v.z) / l];
};
const flat = (e) => e.pts.map((p) => [p[0], p[2]]);

/** Before the graph is made: at the crossings of two trunks in `okay` places the lesser roads that meet the passing trunk within the length of its ramps go away. Returns the number of places. */
export function clearCrossings(net, lines, { want = 12, apart = 1700, okay = () => true, wetNear = () => false }) {
  const T = (e) => lines[e.line].cls === R.TRUNK,
    cand = [],
    out = [],
    walk = (v, e, max) => {
      const o = [];
      let s = 0,
        n = v,
        f = e;
      for (;;) {
        s += polyLen(f.pts);
        n = net.other(f, n);
        if (s > max) return { o, end: s };
        o.push(n);
        const d = net.dir(f, n),
          g = n.e
            .map((i) => net.E[i])
            .filter((q) => q !== f && T(q) && q.line === f.line)
            .find((q) => {
              const k = net.dir(q, n);
              return k[0] * d[0] + k[1] * d[1] < -0.94;
            });
        if (!g) return { o, end: 0 };
        f = g;
      }
    };
  for (const v of net.N) {
    if (v.e.length !== 4 || !okay(v)) continue;
    const A = v.e.map((i) => net.E[i]);
    if (!A.every(T)) continue;
    const d = A.map((e) => net.dir(e, v, 60));
    for (const [i, j, k, l] of [
      [0, 1, 2, 3],
      [0, 2, 1, 3],
      [0, 3, 1, 2],
    ]) {
      const c = (a, b) => d[a][0] * d[b][0] + d[a][1] * d[b][1];
      if (c(i, j) > -0.95 || c(k, l) > -0.95 || Math.abs(c(i, k)) > 0.71) continue;
      for (const [p, q] of [
        [i, j],
        [k, l],
      ]) {
        const a = walk(v, A[p], 335),
          b = walk(v, A[q], 335);
        if (!a.end || !b.end) continue;
        const m = [...a.o, ...b.o],
          cut = m.flatMap((n) => n.e.map((x) => net.E[x]).filter((x) => x.line !== A[p].line));
        if (cut.some((x) => T(x) || lines[x.line].pr > 6.1)) continue;
        if (
          resample(A[p].pts, 25)
            .concat(resample(A[q].pts, 25))
            .some((w) => dist2(w, [v.x, v.z]) < 330 && wetNear(w))
        )
          continue;
        cand.push({ v, cut, n: cut.length });
      }
    }
  }
  cand.sort((a, b) => a.n - b.n || a.v.id - b.v.id);
  for (const c of cand) {
    if (out.length >= want) break;
    if (c.n > 6 || out.some((o) => Math.hypot(o.x - c.v.x, o.z - c.v.z) < apart)) continue;
    for (const e of c.cut) if (!e.dead) net.drop(e);
    out.push(c.v);
  }
  return out.length;
}

/** Crossings of two trunks without a junction. Finds the places (room for the ramps on one of the two roads, a short way round for turning traffic) and rebuilds them:
 *  the passing road runs on its own level between two joints. ground(x, z): height. Returns the places; their heights come from levels(). */
export function separate(
  g,
  { want = 10, apart = 1500, okay = () => true, wetNear = () => false, open = () => true, ground, name },
) {
  const G = index(g),
    live = (v) => v.edges.map((i) => g.edges[i]),
    out = [],
    cand = [];
  for (const v of g.nodes) {
    const A = live(v);
    if (A.length !== 4 || A.some((e) => e.cls !== R.TRUNK || e.lvl) || !okay(v)) continue;
    const d = A.map((e) => leave(g, v, e, 60)),
      c = (i, j) => d[i][0] * d[j][0] + d[i][1] * d[j][1],
      pair = [
        [0, 1, 2, 3],
        [0, 2, 1, 3],
        [0, 3, 1, 2],
      ].find(([i, j, k, l]) => c(i, j) < -0.95 && c(k, l) < -0.95 && Math.abs(c(i, k)) < 0.71);
    if (!pair) continue;
    const [a, b, k, e] = pair.map((i) => A[i]),
      y0 = ground(v.x, v.z);
    for (const [p, q, s, t] of [
      [a, b, k, e],
      [k, e, a, b],
    ]) {
      if (Math.abs(p.w - q.w) > 0.1 || Math.abs(s.w - t.w) > 0.1 || p.x?.under !== q.x?.under) continue;
      const below = !!(p.x?.under || s.x?.under),
        top = y0 + (below ? -7.6 : 7.3),
        flat0 = s.w / 2 + 14;
      const ramp = (x) => {
          const L = g.length(x),
            w = flat(x),
            f = x.a === v.id ? w : w.slice().reverse();
          for (let r = 190; r < 400; r += 15) {
            if (r > L - 62) return 0;
            const u = pointAt(f, r);
            if (Math.abs(top - ground(u.x, u.z)) / 0.05 + 48 <= r - flat0) return r;
          }
          return 0;
        },
        rp = ramp(p),
        rq = ramp(q);
      if (!rp || !rq) continue;
      if (
        resample(flat(p), 20)
          .concat(resample(flat(q), 20))
          .some((w) => dist2(w, [v.x, v.z]) < Math.max(rp, rq) + 20 && wetNear(w))
      )
        continue;
      cand.push({
        v,
        p,
        q,
        s,
        t,
        rp,
        rq,
        below,
        way: Math.min(...[s, t].flatMap((x) => [p, q].map((y) => detour(g, v, x, y)))),
      });
    }
  }
  cand.sort((a, b) => a.way - b.way || a.v.id - b.v.id);
  for (const c of cand) {
    if (out.length >= want) break;
    if (out.some((o) => Math.hypot(o.x - c.v.x, o.z - c.v.z) < apart) || [c.p, c.q, c.s, c.t].some((e) => e.dead))
      continue;
    const l = c.way > 1300 ? linkRoute(g, G, c, open) : null;
    if (c.way > 1300 && !l) continue;
    const o = build(g, c);
    if (l) linkBuild(g, G, o, c, l, name(c.v.x, c.v.z));
    out.push(o);
  }
  return out;
}
/** The road for turning traffic at a crossing on two levels: from the road that stays, 160 to 400 m beside the crossing, round one corner to the passing road behind its ramp. */
function linkRoute(g, G, c, open) {
  let b = null;
  const arm = (e) => {
    const w = flat(e);
    return e.a === c.v.id ? w : w.slice().reverse();
  };
  for (const s of [c.s, c.t])
    for (const [p, r] of [
      [c.p, c.rp],
      [c.q, c.rq],
    ]) {
      const S = arm(s),
        Q = arm(p),
        Ls = polyLen(S),
        Lp = polyLen(Q);
      for (const v of [80, 110, 150])
        for (let u = 170; u <= 400; u += 30) {
          if (Ls - u < 66 || Lp - r - v < 66) continue;
          const A = pointAt(S, u),
            B = pointAt(Q, r + v),
            C = [A.x + B.x - c.v.x, A.z + B.z - c.v.z],
            P = corner([A.x, A.z], C, [B.x, B.z], 90);
          if (!P) continue;
          const w = resample(P, 13);
          if (!w.every((q) => open(q[0], q[1])) || crosses(G, w, 12) || !apart(G, w)) continue;
          const cost = u + v;
          if (!b || cost < b.cost) b = { cost, s, p, u, v: r + v, pts: w };
        }
    }
  return b;
}
/** a - c - b with an arc of radius r in the corner, null when there is no room for it. */
function corner(a, c, b, r) {
  const l = dist2(a, c),
    m = dist2(c, b),
    u = [(c[0] - a[0]) / l, (c[1] - a[1]) / l],
    v = [(b[0] - c[0]) / m, (b[1] - c[1]) / m],
    t = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]),
    T = r * Math.tan(Math.abs(t) / 2),
    k = Math.sign(t);
  if (T > l - 20 || T > m - 20) return null;
  const p = [c[0] - u[0] * T, c[1] - u[1] * T],
    o = [p[0] - u[1] * r * k, p[1] + u[0] * r * k],
    a0 = Math.atan2(p[1] - o[1], p[0] - o[0]),
    w = [a, p];
  for (let i = 1; i <= 30; i++)
    w.push([o[0] + Math.cos(a0 + (t * i) / 30) * r, o[1] + Math.sin(a0 + (t * i) / 30) * r]);
  w.push(b);
  return w;
}
function linkBuild(g, G, o, c, l, name) {
  const at = (e, q) => {
    let s = 0,
      b = [1e9, 0];
    for (let i = 1; i < e.pts.length; i++) {
      const a = e.pts[i - 1],
        f = e.pts[i],
        ex = f[0] - a[0],
        ez = f[2] - a[2],
        n = Math.hypot(ex, ez) || 1,
        t = Math.max(0, Math.min(1, ((q[0] - a[0]) * ex + (q[1] - a[2]) * ez) / (n * n))),
        d = Math.hypot(q[0] - a[0] - ex * t, q[1] - a[2] - ez * t);
      if (d < b[0]) b = [d, s + t * n];
      s += n;
    }
    return b;
  };
  const a = l.pts[0],
    b = l.pts[l.pts.length - 1],
    cut = (e, q) => {
      const li = e.line,
        r = g.splitEdge(e, at(e, q)[1]);
      r.node.kind = K.JUNCTION;
      r.e1.line = r.e2.line = li;
      add(G, r.e1);
      add(G, r.e2);
      return r;
    },
    m = cut(o.main, a);
  o.main = at(m.e1, [o.x, o.z])[0] < at(m.e2, [o.x, o.z])[0] ? m.e1 : m.e2;
  const outer = o.J.flatMap((j) => j.edges.map((i) => g.edges[i]))
      .filter((e) => e.lvl === 0)
      .sort((x, y) => at(x, b)[0] - at(y, b)[0])[0],
    n = cut(outer, b);
  const w = l.pts.slice();
  w[0] = [m.node.x, m.node.z];
  w[w.length - 1] = [n.node.x, n.node.z];
  add(G, g.addEdge(m.node, n.node, R.AVENUE, w, { name }));
}
/** Shortest way between the far ends of two arms of v without passing v. */
function detour(g, v, x, y, max = 2600) {
  const s = g.other(x, v.id),
    t = g.other(y, v.id),
    D = new Map([[s, g.length(x)]]),
    Q = [s];
  while (Q.length) {
    Q.sort((a, b) => D.get(a) - D.get(b));
    const n = Q.shift(),
      d = D.get(n);
    if (n === t) return d + g.length(y);
    if (d > max) break;
    for (const i of g.nodes[n].edges) {
      const e = g.edges[i],
        m = g.other(e, n);
      if (m === v.id) continue;
      const f = d + g.length(e);
      if (f < (D.get(m) ?? 1e9)) {
        D.set(m, f);
        if (!Q.includes(m)) Q.push(m);
      }
    }
  }
  return 1e9;
}
function build(g, { v, p, q, s, t, rp, rq, below }) {
  const half = (e, r) => {
    const L = g.length(e),
      c = g.splitEdge(e, e.a === v.id ? r : L - r),
      inner = c.e1.a === v.id || c.e1.b === v.id ? c.e1 : c.e2,
      rest = inner === c.e1 ? c.e2 : c.e1;
    c.e1.line = c.e2.line = e.line;
    c.node.kind = K.JOINT;
    rest.x = { ...rest.x, noside: 1 };
    return { J: c.node, inner, pts: inner.a === v.id ? inner.pts : inner.pts.slice().reverse() };
  };
  const a = half(p, rp),
    b = half(q, rq),
    o = { ...a.inner },
    pts = [...a.pts.slice().reverse(), ...b.pts.slice(1)].map((w) => [w[0], w[2]]),
    L = polyLen(pts),
    x = { ...(o.x || {}) };
  delete x.under;
  if (o.a === v.id) {
    [o.lf, o.lb] = [o.lb, o.lf];
    [o.swL, o.swR] = [o.swR, o.swL];
  }
  g.removeEdge(a.inner);
  g.removeEdge(b.inner);
  const mk = (n0, n1, w, st, lvl) =>
      g.addEdge(n0, n1, o.cls, w, { ...o, st, lvl, x: { ...x, noside: 1 }, br: '', ta: 0, tb: 0 }),
    E = [];
  if (below) {
    const c = 34 + s.w / 2,
      piece = (u0, u1) => resample(cut2(pts, u0, u1), 14),
      j0 = pointAt(pts, rp - c),
      j1 = pointAt(pts, rp + c),
      n0 = g.addNode(j0.x, j0.z, 0, K.JOINT),
      n1 = g.addNode(j1.x, j1.z, 0, K.JOINT);
    E.push(
      mk(a.J, n0, piece(0, rp - c), 'U', -1),
      mk(n0, n1, piece(rp - c, rp + c), 'T', -1),
      mk(n1, b.J, piece(rp + c, L), 'U', -1),
    );
  } else E.push(mk(a.J, b.J, resample(pts, 14), 'V', 1));
  // the road that stays becomes one piece
  const ps = s.b === v.id ? s.pts : s.pts.slice().reverse(),
    pt = t.a === v.id ? t.pts : t.pts.slice().reverse(),
    n0 = g.other(s, v.id),
    n1 = g.other(t, v.id),
    k = { ...s },
    li = s.line;
  if (s.b !== v.id) {
    [k.lf, k.lb] = [s.lb, s.lf];
    [k.swL, k.swR] = [s.swR, s.swL];
  }
  g.removeEdge(s);
  g.removeEdge(t);
  const main = g.addEdge(n0, n1, k.cls, [...ps, ...pt.slice(1)], { ...k, ta: 0, tb: 0 });
  main.line = li;
  return { x: v.x, z: v.z, E, J: [a.J, b.J], L, up: [rp, rq], below, main };
}
/** Heights of the passing roads: flat at both joints, up (or down) with at most g, level over the other road. y(x, z, e): height of the ground road at that place. */
export function levels(g, places) {
  let worst = 0;
  for (const o of places) {
    const all = o.E.flatMap((e, i) => e.pts.slice(i ? 1 : 0)),
      S = [0];
    for (let i = 1; i < all.length; i++)
      S.push(S[i - 1] + Math.hypot(all[i][0] - all[i - 1][0], all[i][2] - all[i - 1][2]));
    const L = S[S.length - 1],
      y0 = o.J[0].y,
      y1 = o.J[1].y,
      m = o.main.pts,
      base = m.reduce((b, p) => (Math.hypot(p[0] - o.x, p[2] - o.z) < Math.hypot(b[0] - o.x, b[2] - o.z) ? p : b))[1],
      half = o.main.w / 2 + 12,
      top = o.below ? base - (CLEAR.road + DECK.road + 0.5) : base + CLEAR.road + DECK.road + 0.15,
      U = o.up.map((r) => r - half);
    const ramp = (u, h, up) => {
      const a = Math.min(50, up * 0.3),
        k = h / (up - a),
        t = Math.max(0, Math.min(up, u));
      return t < a ? (k * t * t) / (2 * a) : t < up - a ? k * (t - a / 2) : h - (k * (up - t) ** 2) / (2 * a);
    }; // parabola, grade, parabola
    all.forEach((p, i) => {
      const s = S[i];
      p[1] = s < o.up[0] ? y0 + ramp(s, top - y0, U[0]) : y1 + ramp(L - s, top - y1, U[1]);
    });
    let i = 0;
    for (const e of o.E) {
      e.pts.forEach((p) => {
        p[1] = all[i++][1];
      });
      i--;
    }
    for (const e of o.E) {
      g.nodes[e.a].y = e.pts[0][1];
      g.nodes[e.b].y = e.pts[e.pts.length - 1][1];
    }
    worst = Math.max(worst, Math.abs(top - y0) / (U[0] - 50), Math.abs(top - y1) / (U[1] - 50));
  }
  return { places: places.length, worst: +worst.toFixed(3) };
}

/** Index of the ground roads for places to join and for tests. */
export function index(g, cell = 200) {
  const G = new SpatialGrid(cell);
  for (const e of g.edges) if (!e.dead) add(G, e);
  return G;
}
const add = (G, e) => {
  for (let i = 1; i < e.pts.length; i++) {
    const a = e.pts[i - 1],
      b = e.pts[i];
    G.insert(
      { e, i, a: [a[0], a[2]], b: [b[0], b[2]] },
      Math.min(a[0], b[0]),
      Math.min(a[2], b[2]),
      Math.max(a[0], b[0]),
      Math.max(a[2], b[2]),
    );
  }
};
/** Does the line cross a ground road? */
export const crosses = (G, pts, skip = 25) => {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i];
    if (
      G.query(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), (s) => {
        if (s.e.dead || s.e.lvl) return false;
        const h = segInt(a, b, s.a, s.b);
        return !!h && dist2([h.x, h.z], pts[0]) > skip && dist2([h.x, h.z], pts[pts.length - 1]) > skip;
      })
    )
      return true;
  }
  return false;
};
/** A node on the main road network near (x, z) where one more road can start: a junction with three arms or a free place on an edge, wanted heading (dx, dz) away from it. Splits the edge. */
export function gate(g, G, x, z, { reach = 2500, dx = 0, dz = 0, toward = null, okay = () => true } = {}) {
  const T = toward || [x, z],
    want = (u, v) => {
      if (dx || dz) return [dx, dz];
      const l = Math.hypot(T[0] - u, T[1] - v) || 1;
      return [(T[0] - u) / l, (T[1] - v) / l];
    };
  let best = null,
    bc = 1e9;
  G.query(x - reach, z - reach, x + reach, z + reach, (s) => {
    const e = s.e;
    if (e.dead || e.lvl || e.st !== 'G' || e.x?.noside) return;
    const L = g.length(e);
    let u = 0;
    for (let i = 1; i < s.i; i++) u += Math.hypot(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][2] - e.pts[i - 1][2]);
    const p = s.a,
      d = dist2(p, [x, z]);
    if (d > reach) return;
    for (const v of [g.nodes[e.a], g.nodes[e.b]]) {
      if (v.edges.length > 3 || !okay(v.x, v.z)) continue;
      const q = Math.hypot(v.x - x, v.z - z),
        D = v.edges.map((i) => leave(g, v, g.edges[i])),
        w = want(v.x, v.z);
      if (D.some((k) => k[0] * w[0] + k[1] * w[1] > 0.68)) continue;
      const c = q * 0.94 - (v.edges.length === 1 ? 250 : 0);
      if (c < bc) {
        bc = c;
        best = { v, w };
      }
    }
    if (u < 78 || L - u < 78 || !okay(...p)) return;
    const t = [s.b[0] - s.a[0], s.b[1] - s.a[1]],
      tl = Math.hypot(...t) || 1,
      n = [t[1] / tl, -t[0] / tl],
      w = want(...p),
      k = n[0] * w[0] + n[1] * w[1];
    if (Math.abs(k) < 0.72) return;
    if (d < bc) {
      bc = d;
      best = { e, u, w: [n[0] * Math.sign(k), n[1] * Math.sign(k)] };
    }
  });
  if (!best) return null;
  if (best.v) return { node: best.v, w: best.w };
  const li = best.e.line,
    r = g.splitEdge(best.e, best.u);
  r.node.kind = K.JUNCTION;
  r.e1.line = r.e2.line = li;
  add(G, r.e1);
  add(G, r.e2);
  return { node: r.node, w: best.w };
}
/** Does a new street keep its distance from the ground roads that are there? Its ends (30 m) are free. */
export function apart(G, pts, m = 34) {
  const L = polyLen(pts),
    p = resample(pts, 14);
  let s = 0;
  for (let i = 1; i < p.length - 1; i++) {
    s += dist2(p[i - 1], p[i]);
    const e = Math.min(s, L - s),
      r = Math.min(m, e * 0.62);
    if (e < 30) continue;
    const [x, z] = p[i];
    if (
      G.query(x - r, z - r, x + r, z + r, (q) => {
        if (q.e.dead || q.e.lvl) return false;
        const ex = q.b[0] - q.a[0],
          ez = q.b[1] - q.a[1],
          t = Math.max(0, Math.min(1, ((x - q.a[0]) * ex + (z - q.a[1]) * ez) / (ex * ex + ez * ez || 1)));
        return Math.hypot(x - q.a[0] - ex * t, z - q.a[1] - ez * t) < r;
      })
    )
      return false;
  }
  return true;
}
/** Adds a road and keeps the index up to date. */
export function road(g, G, a, b, cls, pts, o) {
  const e = g.addEdge(a, b, cls, pts, o);
  if (!e.lvl) add(G, e);
  return e;
}
/** A straight road through (x, z) along (ux, uz) from the next ground road on one side to the next one on the other. test(p0, p1) decides whether these two ends will do. */
export function through(g, G, x, z, ux, uz, { max = 900, open = () => true, test = () => true, o = {} } = {}) {
  const cast = (k) => {
    const b = [x + ux * max * k, z + uz * max * k];
    let h = null;
    G.query(Math.min(x, b[0]), Math.min(z, b[1]), Math.max(x, b[0]), Math.max(z, b[1]), (s) => {
      if (s.e.dead || s.e.lvl) return;
      const q = segInt([x, z], b, s.a, s.b);
      if (q && (!h || q.t < h.t)) h = { ...q, s };
    });
    if (!h || h.t * max < 25) return null;
    const e = h.s.e,
      d = [h.s.b[0] - h.s.a[0], h.s.b[1] - h.s.a[1]],
      l = Math.hypot(...d) || 1;
    if (e.x?.noside || e.st !== 'G' || Math.abs(d[0] * uz - d[1] * ux) / l < 0.77) return null;
    let u = 0;
    for (let i = 1; i < h.s.i; i++) u += Math.hypot(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][2] - e.pts[i - 1][2]);
    u += dist2(h.s.a, [h.x, h.z]);
    const L = g.length(e);
    if (u > 64 && L - u > 64) return { p: [h.x, h.z], e, u };
    const v = g.nodes[u <= 64 ? e.a : e.b],
      w = [x - v.x, z - v.z],
      m = Math.hypot(...w) || 1;
    if (
      v.edges.length > 3 ||
      v.edges.some((i) => {
        const q = leave(g, v, g.edges[i]);
        return (q[0] * w[0] + q[1] * w[1]) / m > 0.68;
      })
    )
      return null;
    return { p: [v.x, v.z], v };
  };
  const a = cast(-1),
    b = cast(1);
  if (
    !a ||
    !b ||
    (a.v && a.v === b.v) ||
    (a.e && a.e === b.e && Math.abs(a.u - b.u) < 150) ||
    dist2(a.p, b.p) < 90 ||
    !test(a.p, b.p)
  )
    return null;
  const pts = resample([a.p, [x, z], b.p], 15);
  if (pts.slice(1, -1).some((q) => !open(...q)) || crosses(G, pts, 3) || !apart(G, pts)) return null;
  // on one and the same road the farther place is cut first
  const node = (q) => {
    if (q.v) return q.v;
    const li = q.e.line,
      r = g.splitEdge(q.e, q.u);
    r.node.kind = K.JUNCTION;
    r.e1.line = r.e2.line = li;
    add(G, r.e1);
    add(G, r.e2);
    for (const o of [a, b]) if (o.e === q.e && o !== q) o.e = r.e1;
    return r.node;
  };
  const far = a.e && a.e === b.e && b.u > a.u,
    B0 = far ? node(b) : null,
    A = node(a),
    B = B0 || node(b);
  pts[0] = [A.x, A.z];
  pts[pts.length - 1] = [B.x, B.z];
  const { cls = R.AVENUE, ...rest } = o;
  return road(g, G, A, B, cls, pts, rest);
}
/** A road round the square of a station that lies beside a single road: from that road round two corners and back to it, with a street across when the station lies far from the road. */
export function squareRoad(g, G, x, z, { open = () => true, o = {} } = {}) {
  const E = new Set();
  G.query(x - 360, z - 360, x + 360, z + 360, (s) => {
    if (!s.e.dead && !s.e.lvl && s.e.st === 'G' && !s.e.x?.noside && g.length(s.e) > 330) E.add(s.e);
  });
  for (const e of [...E].sort((a, b) => a.id - b.id)) {
    const w = flat(e),
      L = polyLen(w);
    let b = [1e9, 0];
    for (let s = 0; s < L; s += 10) {
      const q = pointAt(w, s),
        d = Math.hypot(q.x - x, q.z - z);
      if (d < b[0]) b = [d, s];
    }
    if (b[0] > 330) continue;
    for (const half of [95, 120, 150])
      for (const k of [1, -1])
        for (const deep of [110, 150, 220, 290])
          for (const shift of [0, 80, -80, 150, -150]) {
            const mid = b[1] + shift,
              s0 = mid - half,
              s1 = mid + half;
            if (s0 < 66 || s1 > L - 66) continue;
            const A = pointAt(w, s0),
              B = pointAt(w, s1),
              m = pointAt(w, mid),
              nx = m.dz * k,
              nz = -m.dx * k;
            if (b[0] > 40 && (x - m.x) * nx + (z - m.z) * nz < 0) continue;
            const bar = deep > 200 ? deep - 125 : 0;
            if (Math.min(...[A, B].map((q) => Math.hypot(q.x + nx * bar - x, q.z + nz * bar - z))) > 235) continue;
            const c = [A.x + nx * deep, A.z + nz * deep],
              d = [B.x + nx * deep, B.z + nz * deep],
              h = [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2],
              p = corner([A.x, A.z], c, h, 54),
              q = corner(h, d, [B.x, B.z], 54);
            if (!p || !q) continue;
            const pts = resample([...p, ...q.slice(1)], 12);
            if (pts.slice(1, -1).some((v) => !open(...v)) || crosses(G, pts, 3) || !apart(G, pts)) continue;
            const li = e.line,
              cut = (f, s) => {
                const r = g.splitEdge(f, s);
                r.node.kind = K.JUNCTION;
                r.e1.line = r.e2.line = li;
                add(G, r.e1);
                add(G, r.e2);
                return r;
              },
              two = cut(e, s1),
              one = cut(two.e1, s0);
            pts[0] = [one.node.x, one.node.z];
            pts[pts.length - 1] = [two.node.x, two.node.z];
            const e2 = road(g, G, one.node, two.node, R.COLLECTOR, pts, o);
            if (bar)
              through(g, G, m.x + nx * bar, m.z + nz * bar, m.dx, m.dz, { max: 260, o: { ...o, cls: R.COLLECTOR } });
            return e2;
          }
  }
  return null;
}
/** Widens curves of ground roads that are tighter than their class allows; ends and end directions stay. Returns the number of roads that changed. */
export function ease(g, wet) {
  let n = 0;
  for (const e of g.edges) {
    if (e.dead || e.lvl || e.cls === R.MOUNTAIN || e.cls === R.SERVICE) continue;
    const v = ROAD_LIST[e.cls].v,
      need = (v * v) / 127 / 0.25,
      p = flat(e);
    if (p.length < 6 || minRadius(p, 20) >= need) continue;
    let best = null;
    for (const f of [1.05, 1.2, 1.4]) {
      const q = resample(p, 14),
        m = q.length,
        w = fair(q, need * f, { fix: (i) => i < 2 || i > m - 3, it: 900 }),
        r = minRadius(w, 20);
      if (q.some((a, i) => dist2(a, w[i]) > 30) || w.some((a, i) => wet(...a) && !wet(...q[i]))) break;
      if (!best || r > best.r) best = { r, w };
      if (r >= need) break;
    }
    if (best && best.r > minRadius(p, 20) + 1) {
      const y = (i) => e.pts[Math.min(e.pts.length - 1, i)][1];
      e.pts = resample(best.w, 18).map((a, i) => [a[0], y(i), a[1]]);
      n++;
    }
  }
  return n;
}
/** Joints of two ground roads with a kink become curves for the design speed, as far as the roads are long enough and the ground beside them is free. Returns the number of joints that changed. */
export function bends(g, wet) {
  const G = new SpatialGrid(150),
    side = (e) => e.w / 2 + Math.max(e.swL, e.swR),
    put = (e) => {
      const l = flat(e);
      for (let i = 1; i < l.length; i++) {
        const a = l[i - 1],
          b = l[i];
        G.insert({ e, a, b }, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]));
      }
    };
  for (const e of g.edges) if (!e.dead && !e.lvl && e.cls >= R.TRUNK) put(e);
  let n = 0;
  for (const q of g.nodes) {
    if (q.edges.length !== 2 || q.fixed) continue;
    const [e, f] = q.edges.map((i) => g.edges[i]);
    if (
      e === f ||
      [e, f].some(
        (h) =>
          h.dead ||
          h.lvl ||
          h.st === 'T' ||
          h.x?.bore ||
          h.cls < R.TRUNK ||
          h.cls > R.INDUSTRIAL ||
          h.cls === R.MOUNTAIN ||
          h.cls === R.LANE ||
          h.cls === R.ALLEY,
      )
    )
      continue;
    const ea = e.b === q.id,
      fa = f.a === q.id,
      A = ea ? flat(e) : flat(e).reverse(),
      B = fa ? flat(f) : flat(f).reverse(),
      need = Math.max(...[e, f].map((h) => ROAD_LIST[h.cls].v ** 2 / 127 / 0.25)),
      h = Math.max(side(e), side(f));
    for (const far of [130, 80, 45, 25]) {
      const r = roundJoint(A, B, need, { far, off: 45 });
      if (!r) break;
      const P = [...r[0].slice(-60), ...r[1].slice(0, 60)].filter((v) => dist2(v, [q.x, q.z]) < far * 1.1);
      let ok = true;
      for (const v of P) {
        if (wet(...v)) {
          ok = false;
          break;
        }
        G.query(v[0] - 60, v[1] - 60, v[0] + 60, v[1] + 60, (t) => {
          if (
            ok &&
            t.e !== e &&
            t.e !== f &&
            !t.e.dead &&
            ![t.e.a, t.e.b].some((k) => k === e.a || k === e.b || k === f.a || k === f.b) &&
            closestOnLine([t.a, t.b], ...v).d < h + side(t.e) + 4
          )
            ok = false;
        });
        if (!ok) break;
      }
      if (!ok) continue;
      const lay = (o, l) => {
        const y0 = o.pts[0][1],
          y1 = o.pts[o.pts.length - 1][1];
        let L = 0;
        const s = l.map((v, i) => (L += i ? dist2(l[i - 1], v) : 0));
        o.pts = l.map((v, i) => [v[0], y0 + ((y1 - y0) * s[i]) / (L || 1), v[1]]);
      };
      [q.x, q.z] = r[1][0];
      lay(e, ea ? r[0] : r[0].reverse());
      lay(f, fa ? r[1] : r[1].reverse());
      put(e);
      put(f);
      n++;
      break;
    }
  }
  return n;
}
/** Main roads beside a river: where one cuts through the outside of a bend it moves over to the bank (at most 26 m; the ends stay). A road that crosses the water is left alone there. Returns the number of roads that moved. */
export function offWater(g, rivers) {
  let n = 0;
  for (const e of g.edges) {
    if (e.dead || e.lvl || e.cls < R.TRUNK || e.st === 'T' || e.x?.bore) continue;
    const L = polyLen(flat(e));
    if (L < 60) continue;
    const P = resample(flat(e), 6),
      m = P.length - 1,
      st = L / m,
      S = [],
      X = [0, L],
      side = e.w / 2 + Math.max(e.swL, e.swR);
    for (let i = 1; i < m; i++) {
      const [x, z] = P[i],
        q = rivers.near(x, z, 6);
      if (!q) continue;
      const w = q.r.raw[q.i].w / 2 + side + 2,
        d = Math.hypot(x - q.x, z - q.z);
      if (d >= w) continue;
      const [ux, uz] = rivers.dir(q.r, q.s),
        vx = (P[i + 1][0] - P[i - 1][0]) / st / 2,
        vz = (P[i + 1][1] - P[i - 1][1]) / st / 2,
        k = (x - q.x) * uz - (z - q.z) * ux > 0 ? 1 : -1;
      if (Math.abs(ux * vx + uz * vz) < 0.75) X.push(i * st);
      else S.push({ s: i * st, d: w - d, k, x: uz * k, z: -ux * k });
    }
    for (const h of rivers.hits(flat(e))) X.push(h.t);
    const H = S.filter((h) => !X.slice(2).some((v) => Math.abs(v - h.s) < 45) && h.d < 26);
    if (!H.length) continue;
    const most = Math.max(...H.map((h) => h.d)),
      fade = 30 + most * 5;
    const Q = P.map((q, i) => {
      const s = i * st;
      let d = 0,
        h = null;
      for (const v of H) {
        const u = Math.abs(s - v.s) / fade;
        if (u >= 1) continue;
        const c = v.d * (0.5 + 0.5 * Math.cos(Math.PI * u));
        if (c > d) {
          d = c;
          h = v;
        }
      }
      if (!h) return q;
      const near = Math.min(...X.map((v) => Math.abs(v - s)));
      d *= Math.min(1, near / 45);
      return [q[0] + h.x * d, q[1] + h.z * d];
    });
    const y = (f) => {
      let a = 0;
      for (let i = 1; i < e.pts.length; i++) {
        const l = Math.hypot(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][2] - e.pts[i - 1][2]);
        if (a + l >= f * L || i === e.pts.length - 1)
          return e.pts[i - 1][1] + (e.pts[i][1] - e.pts[i - 1][1]) * Math.min(1, (f * L - a) / (l || 1));
        a += l;
      }
    };
    const T = resample(Q, 14);
    e.pts = T.map((q, i) => [q[0], y(i / (T.length - 1)), q[1]]);
    n++;
  }
  return n;
}
