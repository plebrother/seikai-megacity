// Heights of road and rail networks: position based relaxation of a graph of samples under bounds, fixed points and grade limits.
//   const r = new Relax(); const i = r.add(want, { w, lo, hi, fix }); r.link(i, j, ds, gmax); r.solve(300); r.y[i]
// want = wished height, w = how strongly it is wanted (0.02 gentle .. 0.5 strong), lo / hi = hard bounds, fix = height never moves.
export class Relax {
  constructor() {
    this.want = [];
    this.w = [];
    this.lo = [];
    this.hi = [];
    this.fx = [];
    this.A = [];
    this.B = [];
    this.D = [];
    this.G = [];
    this.y = null;
  }
  add(want, { w = 0.05, lo = -1e9, hi = 1e9, fix = false } = {}) {
    this.want.push(want);
    this.w.push(w);
    this.lo.push(lo);
    this.hi.push(hi);
    this.fx.push(fix ? 1 : 0);
    return this.want.length - 1;
  }
  link(a, b, ds, gmax) {
    this.A.push(a);
    this.B.push(b);
    this.D.push(Math.max(0.5, ds));
    this.G.push(gmax);
  }
  /** Returns { y, over } with over = number of segments still steeper than 1.02 * gmax. */
  solve(it = 300, smooth = 0.5) {
    const n = this.want.length,
      m = this.A.length,
      y = Float64Array.from(this.want),
      A = Int32Array.from(this.A),
      B = Int32Array.from(this.B),
      D = Float64Array.from(this.D),
      G = Float64Array.from(this.G),
      lo = this.lo,
      hi = this.hi,
      fx = this.fx,
      w = this.w,
      want = this.want,
      S = new Float64Array(n),
      W = new Float64Array(n);
    // feasible starting point: spread the lower bounds with the allowed grade (a bridge lifts its approaches), then the upper bounds
    for (let i = 0; i < n; i++) if (!fx[i]) y[i] = Math.min(hi[i], Math.max(lo[i], y[i]));
    for (let k = 0; k < it; k++) {
      const s = smooth * (1 - (k / it) * 0.85);
      S.fill(0);
      W.fill(0); // smoothing fades out, the last rounds only satisfy the limits
      for (let e = 0; e < m; e++) {
        const a = A[e],
          b = B[e],
          q = 1 / D[e];
        S[a] += y[b] * q;
        W[a] += q;
        S[b] += y[a] * q;
        W[b] += q;
      }
      for (let i = 0; i < n; i++)
        if (!fx[i] && W[i]) {
          const v = y[i] + s * (S[i] / W[i] - y[i]);
          y[i] = v + (want[i] - v) * w[i] * (1 - (k / it) * 0.7);
        }
      for (let r = 0; r < 3; r++)
        for (let q = 0; q < m; q++) {
          const e = r & 1 ? m - 1 - q : q,
            a = A[e],
            b = B[e],
            g = G[e] * D[e] * 0.985,
            d = y[b] - y[a],
            x = Math.abs(d) - g;
          if (x <= 0) continue;
          const t = d > 0 ? x : -x,
            fa = fx[a],
            fb = fx[b];
          if (fa && fb) continue;
          if (fa) y[b] -= t;
          else if (fb) y[a] += t;
          else {
            y[a] += t / 2;
            y[b] -= t / 2;
          }
        }
      for (let i = 0; i < n; i++) if (!fx[i]) y[i] = y[i] < lo[i] ? lo[i] : y[i] > hi[i] ? hi[i] : y[i];
    }
    // last rounds: only limits and bounds, until nothing moves any more (short pieces between two junctions need that)
    for (let r = 0; r < 160; r++) {
      let mv = 0;
      for (let q = 0; q < m; q++) {
        const e = r & 1 ? m - 1 - q : q,
          a = A[e],
          b = B[e],
          g = G[e] * D[e] * 0.985,
          d = y[b] - y[a],
          x = Math.abs(d) - g;
        if (x <= 1e-4) continue;
        const t = d > 0 ? x : -x,
          fa = fx[a],
          fb = fx[b];
        if (fa && fb) continue;
        mv = Math.max(mv, x);
        if (fa) y[b] -= t;
        else if (fb) y[a] += t;
        else {
          y[a] += t / 2;
          y[b] -= t / 2;
        }
      }
      for (let i = 0; i < n; i++) if (!fx[i]) y[i] = y[i] < lo[i] ? lo[i] : y[i] > hi[i] ? hi[i] : y[i];
      if (mv < 0.004) break;
    }
    let over = 0;
    for (let e = 0; e < m; e++) if (Math.abs(y[A[e]] - y[B[e]]) > G[e] * D[e] * 1.02 + 0.01) over++;
    this.y = y;
    return { y, over };
  }
}
/** Heights for all points of a RoadGraph. opt(e) -> { g: max grade, w }, want(x, z, e) -> height, bound(x, z, e) -> { lo, hi }.
 *  fixNode(n) / fixEdge(e): keep their present heights. step: points are inserted so that no span is longer (metres). */
export function relaxGraph(
  g,
  { opt, want, bound = () => null, fixNode = () => false, fixEdge = () => false, step = 25, it = 300 },
) {
  const R = new Relax(),
    ni = new Int32Array(g.nodes.length).fill(-1),
    rec = [];
  const nodeOf = (id) => {
    if (ni[id] < 0) {
      const n = g.nodes[id],
        b = bound(n.x, n.z, null) || {},
        f = fixNode(n);
      ni[id] = R.add(f ? n.y : want(n.x, n.z, null), { w: 0.06, ...b, fix: f });
    }
    return ni[id];
  };
  for (const e of g.edges) {
    if (e.dead) continue;
    const fe = fixEdge(e),
      o = opt(e),
      p = [],
      q = e.pts;
    for (let i = 0; i < q.length; i++) {
      if (i && !fe) {
        const a = q[i - 1],
          b = q[i],
          l = Math.hypot(b[0] - a[0], b[2] - a[2]),
          k = Math.ceil(l / step - 0.2);
        for (let t = 1; t < k; t++)
          p.push([a[0] + ((b[0] - a[0]) * t) / k, a[1] + ((b[1] - a[1]) * t) / k, a[2] + ((b[2] - a[2]) * t) / k]);
      }
      p.push(q[i].slice());
    }
    if (!fe) e.pts = p;
    const pts = e.pts,
      id = [];
    for (let i = 0; i < pts.length; i++) {
      const v = pts[i];
      id.push(
        i === 0
          ? nodeOf(e.a)
          : i === pts.length - 1
            ? nodeOf(e.b)
            : R.add(fe ? v[1] : want(v[0], v[2], e), { w: o.w ?? 0.05, ...(bound(v[0], v[2], e) || {}), fix: fe }),
      );
    }
    if (!fe)
      for (let i = 1; i < id.length; i++)
        R.link(id[i - 1], id[i], Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]), o.g);
    rec.push([e, id]);
  }
  const { y, over } = R.solve(it);
  g.nodes.forEach((n, i) => {
    if (ni[i] >= 0) n.y = y[ni[i]];
  });
  for (const [e, id] of rec)
    e.pts.forEach((p, i) => {
      p[1] = y[id[i]];
    });
  return { over, samples: y.length };
}
