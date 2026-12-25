// Last repairs on the graph of the main roads (stage 20): two roads side by side that lead to the same place become one, a trunk road that stops at a bay goes on behind it, and
// two roads that end in one point like a V (lines that lost their last piece when the net was cleaned) either reach the next road ahead or become one road with a curve for its speed.
import { ROADS as R, ROAD_LIST, NODE_KIND as K } from '../../core/constants.js';
import { polyLen, pointAt, dist2, cut2, resample, closestOnLine, segInt, SpatialGrid } from '../../core/geo.js';
const { hypot, abs, min, max, tan, sin, cos, atan2, ceil, sign, PI } = Math;
const flat = (e) => e.pts.map((p) => [p[0], p[2]]),
  half = (e) => e.w / 2 + max(e.swL, e.swR);
const main = (e) =>
  !e.dead &&
  !e.lvl &&
  e.st !== 'T' &&
  !e.x?.bore &&
  e.cls >= R.TRUNK &&
  e.cls <= R.INDUSTRIAL &&
  ![R.MOUNTAIN, R.STREET, R.LANE, R.ALLEY].includes(e.cls);
const need = (e) => ROAD_LIST[e.cls].v ** 2 / 127 / 0.25,
  rank = (g, e) => ROAD_LIST[e.cls].pr * 1e5 + g.length(e);
/** Plan line of edge e from node q outwards. */ const from = (e, q) => (e.a === q.id ? flat(e) : flat(e).reverse());
/** Edge e gets a new plan line that starts at node q; heights: straight between the ends, the profiles come later. */
const lay = (g, e, q, l) => {
  const y0 = q.y,
    y1 = g.nodes[e.a === q.id ? e.b : e.a].y,
    S = polyLen(l) || 1;
  let s = 0;
  const p = l.map((v, i) => {
    if (i) s += dist2(l[i - 1], v);
    return [v[0], y0 + ((y1 - y0) * s) / S, v[1]];
  });
  e.pts = e.a === q.id ? p : p.reverse();
};
const section = (e, same) => ({
  w: e.w,
  med: e.med,
  lf: same ? e.lf : e.lb,
  lb: same ? e.lb : e.lf,
  swL: same ? e.swL : e.swR,
  swR: same ? e.swR : e.swL,
  name: e.name,
  x: e.x ? { ...e.x } : null,
});

export function repairJoints(g, { wet, open, ground }) {
  const n = { along: 0, gaps: 0, ahead: 0, aside: 0, dropped: 0 },
    say = [],
    G = new SpatialGrid(200),
    put = (e) => {
      const l = flat(e);
      for (let i = 1; i < l.length; i++) {
        const a = l[i - 1],
          b = l[i];
        G.insert({ e, a, b }, min(a[0], b[0]), min(a[1], b[1]), max(a[0], b[0]), max(a[1], b[1]));
      }
    };
  for (const e of g.edges) if (!e.dead && !e.lvl) put(e);
  const split = (e, s) => {
      const r = g.splitEdge(e, s);
      r.node.kind = K.JUNCTION;
      r.e1.line = r.e2.line = e.line;
      put(r.e1);
      put(r.e2);
      return r;
    },
    at = (e, x, z) => closestOnLine(flat(e), x, z);
  const add = (a, b, like, same, pts) => {
    const L = polyLen(pts);
    let s = 0;
    const e = g.addEdge(
      a,
      b,
      like.cls,
      pts.map((v, i) => {
        if (i) s += dist2(pts[i - 1], v);
        return [v[0], a.y + ((b.y - a.y) * s) / L, v[1]];
      }),
      section(like, same),
    );
    e.line = like.line;
    put(e);
    for (const q of [a, b]) q.kind = q.edges.length > 2 ? K.JUNCTION : K.JOINT;
    return e;
  };
  /** First ground road that the line from p towards (ux, uz) meets, where a junction can stand: { d, e, s, x, z } or { d, v } (a junction that is there). */
  const ahead = (p, ux, uz, far, not) => {
    const b = [p[0] + ux * far, p[1] + uz * far];
    let h = null;
    G.query(min(p[0], b[0]), min(p[1], b[1]), max(p[0], b[0]), max(p[1], b[1]), (t) => {
      if (t.e.dead || not.includes(t.e)) return;
      const q = segInt(p, b, t.a, t.b);
      if (q && q.t * far > 2 && (!h || q.t < h.t)) h = { ...q, seg: t };
    });
    if (!h || !main(h.seg.e) || h.seg.e.x?.noside) return null;
    const e = h.seg.e,
      { a, b: c } = h.seg,
      l = dist2(a, c) || 1;
    if (abs((c[0] - a[0]) * uz - (c[1] - a[1]) * ux) / l < 0.77) return null;
    const s = at(e, h.x, h.z).s,
      L = g.length(e);
    if (s > 66 && L - s > 66) return { d: h.t * far, e, s, x: h.x, z: h.z };
    const v = g.nodes[s <= 66 ? e.a : e.b];
    if (
      v.edges.length > 3 ||
      v.edges.some((i) => {
        const w = pointAt(from(g.edges[i], v), 30),
          k = hypot(w.x - v.x, w.z - v.z) || 1,
          m = hypot(p[0] - v.x, p[1] - v.z) || 1;
        return ((w.x - v.x) * (p[0] - v.x) + (w.z - v.z) * (p[1] - v.z)) / k / m > 0.68;
      })
    )
      return null;
    return { d: hypot(v.x - p[0], v.z - p[1]), v, x: v.x, z: v.z };
  };
  const passable = (a, b) => {
    const m = ceil(dist2(a, b) / 15);
    let y = ground(...a);
    for (let i = 1; i <= m; i++) {
      const p = [a[0] + ((b[0] - a[0]) * i) / m, a[1] + ((b[1] - a[1]) * i) / m],
        y1 = ground(...p);
      if (!open(...p) || abs(y1 - y) > 1.35) return false;
      y = y1;
    }
    return true;
  };
  /** Way from node a to node b without edge x, at most `far` metres. */
  const way = (a, b, x, far) => {
    const D = new Map([[a, 0]]),
      Q = [a];
    while (Q.length) {
      let m = 0;
      for (let i = 1; i < Q.length; i++) if (D.get(Q[i]) < D.get(Q[m])) m = i;
      const u = Q.splice(m, 1)[0],
        d = D.get(u);
      if (u === b) return d;
      for (const i of g.nodes[u].edges) {
        if (i === x) continue;
        const e = g.edges[i],
          w = e.a === u ? e.b : e.a,
          l = d + g.length(e);
        if (l < far && l < (D.get(w) ?? 1e9)) {
          D.set(w, l);
          if (!Q.includes(w)) Q.push(w);
        }
      }
    }
    return Infinity;
  };

  // ---- a road that runs beside another one for its last part: it meets the other where it comes near, and the other goes on to the place where it ended
  for (const e of g.edges.slice()) {
    if (!main(e)) continue;
    for (const st of [0, 1]) {
      if (e.dead) break;
      const q = g.nodes[st ? e.a : e.b],
        p = from(e, g.nodes[st ? e.b : e.a]),
        L = polyLen(p);
      if (L < 260 || q.edges.length < 2) continue;
      let f = null,
        m = 0; /* other road and metres beside it, measured back from the end */
      for (let s = L - 50; s > 60; s -= 10) {
        const c = pointAt(p, s);
        let hit = null;
        G.query(c.x - 40, c.z - 40, c.x + 40, c.z + 40, (t) => {
          if (hit || t.e === e || !main(t.e) || (f && t.e !== f) || [t.e.a, t.e.b].some((v) => v === e.a || v === e.b))
            return;
          const l = dist2(t.a, t.b) || 1;
          if (
            abs((t.b[0] - t.a[0]) * c.dx + (t.b[1] - t.a[1]) * c.dz) / l > 0.9 &&
            closestOnLine([t.a, t.b], c.x, c.z).d < half(e) + half(t.e) + 4
          )
            hit = t.e;
        });
        if (!hit) {
          if (!f && L - s < 230) continue;
          /* the other one may end a little before */ break;
        }
        f = hit;
        m = L - s;
      }
      if (!f || m < 110) continue;
      const ends = [g.nodes[f.a], g.nodes[f.b]].sort(
          (a, b) => hypot(a.x - q.x, a.z - q.z) - hypot(b.x - q.x, b.z - q.z),
        ),
        o = ends[0],
        d = hypot(o.x - q.x, o.z - q.z);
      if (d > 220) continue;
      let j = null;
      for (let s = L - m; s > 70 && s > L - m - 260 && !j; s -= 10) {
        const c = pointAt(p, s),
          w = flat(f),
          h = [c.x + c.dx * 170, c.z + c.dz * 170];
        for (let i = 1; i < w.length; i++) {
          const k = segInt([c.x, c.z], h, w[i - 1], w[i]);
          if (!k) continue;
          const l = dist2(w[i - 1], w[i]),
            u = at(f, k.x, k.z).s;
          if (
            abs((w[i][0] - w[i - 1][0]) * c.dz - (w[i][1] - w[i - 1][1]) * c.dx) / l > 0.8 &&
            u > 66 &&
            g.length(f) - u > 66
          )
            j = { s, u, x: k.x, z: k.z };
        }
      }
      if (!j || !passable([o.x, o.z], [q.x, q.z])) continue;
      const far = g.nodes[st ? e.b : e.a],
        like = { ...e },
        same = !st,
        fl = { ...f },
        fsame = f.b === o.id,
        r = split(f, j.u);
      g.removeEdge(e);
      add(far, r.node, like, same, [...cut2(p, 0, j.s), [r.node.x, r.node.z]]);
      add(
        o,
        q,
        fl,
        fsame,
        resample(
          [
            [o.x, o.z],
            [q.x, q.z],
          ],
          18,
        ),
      );
      n.along++;
      say.push(`along ${q.x | 0},${q.z | 0}`);
    }
  }

  // ---- a trunk road that ends at the water and goes on behind it
  for (const q of g.nodes.slice()) {
    if (q.edges.length !== 1) continue;
    const e = g.edges[q.edges[0]];
    if (e.dead || e.cls !== R.TRUNK || !main(e)) continue;
    const p = from(e, q),
      t = pointAt(p, 30),
      ux = (q.x - t.x) / 30,
      uz = (q.z - t.z) / 30;
    let best = null;
    for (const f of g.edges) {
      if (f === e || f.name !== e.name || f.cls !== R.TRUNK || !main(f)) continue;
      for (const v of [g.nodes[f.a], g.nodes[f.b]]) {
        const d0 = hypot(v.x - q.x, v.z - q.z);
        if (d0 > 420 || v.edges.length > 2) continue;
        const w = from(f, v),
          Lw = polyLen(w);
        for (let s = 0; s < min(160, Lw - 60); s += 8) {
          const c = pointAt(w, s),
            d = hypot(c.x - q.x, c.z - q.z),
            a = ((c.x - q.x) * ux + (c.z - q.z) * uz) / d,
            b = ((c.x - q.x) * c.dx + (c.z - q.z) * c.dz) / d;
          if (d < 40 || d > 420 || a < 0.985 || b < 0.985) continue;
          const score = d + 900 * (2 - a - b);
          if (!best || score < best.score) best = { score, f, v, s, c, w };
        }
      }
    }
    if (!best) continue;
    const { f, v, s, c, w } = best,
      side = v.edges.map((i) => g.edges[i]).find((h) => h !== f),
      far = g.nodes[f.a === v.id ? f.b : f.a],
      fl = { ...f },
      fsame = f.a === v.id,
      line = [
        [q.x, q.z],
        [c.x, c.z],
      ];
    g.removeEdge(f);
    if (side) {
      /* the other road at the old end meets the new piece */ const l = from(side, v),
        Ls = polyLen(l),
        b = pointAt(l, min(45, Ls * 0.4)),
        k = closestOnLine(line, b.x, b.z),
        u = max(66, min(dist2(...line) - 20, k.s)),
        m = pointAt(line, u);
      v.x = m.x;
      v.z = m.z;
      lay(g, side, v, [[v.x, v.z], ...cut2(l, min(45, Ls * 0.4), Ls)]);
      put(side);
      add(
        q,
        v,
        e,
        e.b === q.id,
        resample(
          [
            [q.x, q.z],
            [v.x, v.z],
          ],
          18,
        ),
      );
      add(v, far, fl, fsame, [[v.x, v.z], ...cut2(w, s, polyLen(w))]);
    } else add(q, far, e, e.b === q.id, [[q.x, q.z], ...cut2(w, s, polyLen(w))]);
    n.gaps++;
    say.push(`gap ${q.x | 0},${q.z | 0}`);
  }

  // ---- V: two roads end in one point
  for (const q of g.nodes.slice()) {
    if (q.edges.length !== 2 || q.fixed) continue;
    const A = q.edges.map((i) => g.edges[i]);
    if (A[0] === A[1] || !A.every(main)) continue;
    const D = A.map((e) => {
        const p = from(e, q),
          c = pointAt(p, min(40, polyLen(p) * 0.6)),
          l = hypot(c.x - q.x, c.z - q.z) || 1;
        return [(c.x - q.x) / l, (c.z - q.z) / l];
      }),
      turn = PI - Math.acos(max(-1, min(1, D[0][0] * D[1][0] + D[0][1] * D[1][1])));
    if (turn < 1.9) continue;
    let b = null;
    for (const k of rank(g, A[0]) >= rank(g, A[1]) ? [0, 1] : [1, 0])
      for (const t of [0, 0.12, -0.12, 0.25, -0.25, 0.4, -0.4]) {
        if (b) break;
        const c = cos(t),
          s = sin(t),
          ux = -(D[k][0] * c - D[k][1] * s),
          uz = -(D[k][1] * c + D[k][0] * s),
          o = D[1 - k];
        if (ux * o[0] + uz * o[1] > 0.7) continue;
        const h = ahead([q.x, q.z], ux, uz, 330, A);
        if (h && passable([q.x, q.z], [h.x, h.z])) b = { h, k };
      }
    if (!b) continue;
    const { h, k } = b,
      e = A[k],
      f = A[1 - k],
      v = h.v || split(h.e, h.s).node;
    add(
      q,
      v,
      e,
      e.b === q.id,
      resample(
        [
          [q.x, q.z],
          [v.x, v.z],
        ],
        15,
      ),
    );
    n.ahead++;
    say.push(`ahead ${q.x | 0},${q.z | 0} ${h.d | 0} m`);
    // the partner ran beside the road like a needle: it goes when there is a short way round, or it turns off where there is room between the two
    const o = g.nodes[f.a === q.id ? f.b : f.a],
      pf = from(f, q),
      Lf = polyLen(pf);
    if (o.edges.length > 2 && Lf < 420 && way(q.id, o.id, f.id, 1500) < Infinity) {
      g.removeEdge(f);
      n.dropped++;
      q.kind = K.JOINT;
      continue;
    }
  }

  // ---- arms of a junction that leave it almost side by side: the lesser one turns off the other road further on, where there is room between the two
  for (const q of g.nodes.slice()) {
    if (q.edges.length < 3 || q.fixed) continue;
    const A = q.edges.map((i) => g.edges[i]).filter(main),
      D = A.map((e) => {
        const p = from(e, q),
          c = pointAt(p, min(40, polyLen(p) * 0.6)),
          l = hypot(c.x - q.x, c.z - q.z) || 1;
        return [(c.x - q.x) / l, (c.z - q.z) / l];
      });
    let b = null;
    for (let i = 0; i < A.length; i++)
      for (let k = i + 1; k < A.length; k++) {
        const c = D[i][0] * D[k][0] + D[i][1] * D[k][1];
        if (c > 0.79 && (!b || c > b.c)) b = { c, i, k };
      }
    if (!b) continue;
    const [f, e] = [A[b.i], A[b.k]].sort((u, v) => rank(g, u) - rank(g, v));
    const o = g.nodes[f.a === q.id ? f.b : f.a],
      pf = from(f, q),
      Lf = polyLen(pf),
      pe = from(e, q),
      Le = polyLen(pe);
    let done = false;
    for (let s = 70; s < min(Lf - 45, 700) && !done; s += 8) {
      const c = pointAt(pf, s),
        m = closestOnLine(pe, c.x, c.z);
      if (m.d < 42) continue;
      const u = m.s - m.d * 0.3;
      if (u < 66) continue;
      if (Le - u < 66) break;
      const r = split(e, e.a === q.id ? u : Le - u),
        like = { ...f },
        same = f.a === q.id;
      g.removeEdge(f);
      add(r.node, o, like, same, [[r.node.x, r.node.z], ...cut2(pf, s, Lf)]);
      q.kind = q.edges.length > 2 ? K.JUNCTION : K.JOINT;
      n.aside++;
      say.push(`aside ${q.x | 0},${q.z | 0}`);
      done = true;
    }
  }
  return { ...n, places: say.join(' ') };
}

/** Joints that still turn too sharply become arcs of the radius their design speed asks for (or the widest that the two roads leave room for). A curve over water is a bridge: allowed where the road crossed the water before. */
export function wideCurves(g, { wet, open }) {
  const G = new SpatialGrid(150),
    put = (e) => {
      const l = flat(e);
      for (let i = 1; i < l.length; i++) {
        const a = l[i - 1],
          b = l[i];
        G.insert({ e, a, b }, min(a[0], b[0]), min(a[1], b[1]), max(a[0], b[0]), max(a[1], b[1]));
      }
    };
  for (const e of g.edges) if (!e.dead && !e.lvl) put(e);
  let n = 0;
  const left = [];
  for (const q of g.nodes) {
    if (q.edges.length !== 2 || q.fixed) continue;
    const [e, f] = q.edges.map((i) => g.edges[i]);
    if (e === f || !main(e) || !main(f)) continue;
    const A = from(e, q),
      B = from(f, q),
      La = polyLen(A),
      Lb = polyLen(B),
      want = max(need(e), need(f)),
      W = max(half(e), half(f));
    const near = tightest([...cut2(A, 0, min(La, 110)).reverse(), ...cut2(B, 0, min(Lb, 110)).slice(1)]);
    if (near >= want * 0.75) continue;
    let best = null;
    for (const T of [30, 45, 60, 80, 100, 130, 160, 200, 250, 300]) {
      if (T > min(La, Lb) * 0.88) break;
      const a = pointAt(A, T),
        b = pointAt(B, T),
        k = a.dx * b.dz - a.dz * b.dx;
      if (abs(k) < 0.05) continue;
      /* a - ua t = b - ub u: the straight parts meet in X */ const x = b.x - a.x,
        z = b.z - a.z,
        t = -(x * b.dz - z * b.dx) / k,
        u = -(x * a.dz - z * a.dx) / k;
      if (t < 8 || u < 8 || t > 700 || u > 700) continue;
      const m = min(t, u),
        g0 = atan2(-a.dx * b.dz + a.dz * b.dx, -(a.dx * b.dx + a.dz * b.dz)),
        rad = m / tan(abs(g0) / 2),
        X = [a.x - a.dx * t, a.z - a.dz * t],
        P = [[a.x, a.z]],
        s0 = [X[0] + a.dx * m, X[1] + a.dz * m],
        c = [s0[0] + a.dz * rad * sign(g0), s0[1] - a.dx * rad * sign(g0)],
        w0 = atan2(s0[1] - c[1], s0[0] - c[0]),
        N = max(4, ceil(abs(g0) / 0.08));
      if (dist2(P[0], s0) > 2) P.push(s0);
      for (let i = dist2(P[P.length - 1], s0) > 0.5 ? 0 : 1; i <= N; i++) {
        const w = w0 + (g0 * i) / N;
        P.push([c[0] + cos(w) * rad, c[1] + sin(w) * rad]);
      }
      if (dist2(P[P.length - 1], [b.x, b.z]) > 1) P.push([b.x, b.z]);
      if (dist2(P[P.length - 1], [b.x, b.z]) > 1.5) continue;
      const was = resample([...cut2(A, 0, T).reverse(), ...cut2(B, 0, T)], 10).filter((v) => wet(...v));
      let ok = true;
      for (const v of resample(P, 9)) {
        if ((wet(...v) && !was.some((o) => dist2(o, v) < 70)) || !open(...v)) {
          ok = false;
          break;
        }
        G.query(v[0] - 45, v[1] - 45, v[0] + 45, v[1] + 45, (o) => {
          if (
            !ok ||
            o.e.dead ||
            o.e === e ||
            o.e === f ||
            [o.e.a, o.e.b].some((i) => i === e.a || i === e.b || i === f.a || i === f.b)
          )
            return;
          if (closestOnLine([o.a, o.b], ...v).d < W + half(o.e) + 4) ok = false;
        });
        if (!ok) break;
      }
      if (!ok) continue;
      if (rad > (best?.rad || 0)) best = { rad, P, T };
      if (rad >= want) break;
    }
    if (!best || best.rad < near * 1.1) {
      left.push(`${q.x | 0},${q.z | 0} r ${near | 0}`);
      continue;
    }
    const S = resample(best.P, 7),
      i = S.length >> 1;
    [q.x, q.z] = S[i];
    lay(g, e, q, [...S.slice(0, i + 1).reverse(), ...cut2(A, best.T, La).slice(1)]);
    lay(g, f, q, [...S.slice(i), ...cut2(B, best.T, Lb).slice(1)]);
    put(e);
    put(f);
    n++;
  }
  return { n, left: left.join(' ') };
}
/** Smallest radius of a plan line, measured over 24 m. */
const tightest = (l) => {
  const p = resample(l, 12);
  let r = 1e9;
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1],
      b = p[i],
      c = p[i + 1],
      t = abs(
        atan2(
          (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]),
          (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]),
        ),
      );
    if (t > 1e-4) r = min(r, 12 / t);
  }
  return r;
};
