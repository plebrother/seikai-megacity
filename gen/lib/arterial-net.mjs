// From crossing lines to a road network that can be built: nodes, junctions with room and square enough arms, no free ends, curves with a minimum radius.
import { SpatialGrid, segInt, polyLen, pointAt, resample, closestOnLine, cut2 } from '../../core/geo.js';
import { planarize, drop, contract, dropDoubles, dropSlivers, components } from '../../core/planar.js';
import { fair } from './arterial-align.mjs';

const DEG = Math.PI / 180;
/** opt: { rank(e), pr(line), rmin(line), keepEnd(e, node, dir), hub(node) may have five arms, trunk(line), land } */
export class Net {
  constructor(lines, opt) {
    this.L = lines;
    this.o = opt;
    this.g = planarize(
      lines.map((l) => ({ pts: l.pts, pr: opt.pr(l) })),
      { snap: 14, endSnap: 45 },
    );
    this.count = {};
    for (const e of this.g.edges) e.pts = resample(e.pts, 20);
  }
  get E() {
    return this.g.edges;
  }
  get N() {
    return this.g.nodes;
  }
  tick(k, n = 1) {
    this.count[k] = (this.count[k] || 0) + n;
  }
  rank(e) {
    return this.o.rank(e);
  }
  from(e, v) {
    return e.a === v.id ? e.pts : e.pts.slice().reverse();
  }
  drop(e) {
    drop(this.g, e);
  }
  other(e, v) {
    return this.N[e.a === v.id ? e.b : e.a];
  }
  set(e, v, pts) {
    e.pts = e.a === v.id ? pts : pts.slice().reverse();
  }
  dir(e, v, reach = 40) {
    const p = this.from(e, v),
      L = polyLen(p),
      q = pointAt(p, Math.min(reach, L)),
      l = Math.hypot(q.x - v.x, q.z - v.z) || 1;
    return [(q.x - v.x) / l, (q.z - v.z) / l];
  }
  arms(v) {
    return v.e
      .map((i) => {
        const e = this.E[i],
          d = this.dir(e, v);
        return { e, d, a: Math.atan2(d[1], d[0]) };
      })
      .sort((p, q) => p.a - q.a);
  }
  /** Cuts an edge at arc position s; returns the new node. */
  split(e, s) {
    const L = polyLen(e.pts),
      q = pointAt(e.pts, s),
      m = { id: this.N.length, x: q.x, z: q.z, e: [] };
    this.N.push(m);
    const f = { ...e, id: this.E.length, a: m.id, pts: cut2(e.pts, s, L) },
      B = this.N[e.b];
    this.E.push(f);
    B.e = B.e.filter((i) => i !== e.id);
    B.e.push(f.id);
    m.e.push(e.id, f.id);
    e.pts = cut2(e.pts, 0, s);
    e.b = m.id;
    e.pts[e.pts.length - 1] = [m.x, m.z];
    f.pts[0] = [m.x, m.z];
    return m;
  }
  /** Moves the end of edge f from node v to node m; f takes a new way over its first `far` metres. */
  move(f, v, m, via = []) {
    const pts = [[m.x, m.z], ...via];
    this.set(f, v, pts);
    if (f.a === v.id) f.a = m.id;
    else f.b = m.id;
    v.e = v.e.filter((i) => i !== f.id);
    m.e.push(f.id);
    if (f.a === f.b) drop(this.g, f);
  }
  grid(skip) {
    const G = new SpatialGrid(200);
    for (const e of this.E)
      if (!e.dead && e !== skip)
        for (let i = 1; i < e.pts.length; i++) {
          const a = e.pts[i - 1],
            b = e.pts[i];
          G.insert({ e, a, b }, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]));
        }
    return G;
  }
  /** Does the line p (ends excluded) cross a live edge other than f? */
  blocked(p, f) {
    const G = (this.Gr ||= this.grid());
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1],
        b = p[i];
      if (
        G.query(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), (s) => {
          if (s.e.dead || s.e === f) return false;
          const h = segInt(a, b, s.a, s.b, -1e-3);
          return !!h && Math.hypot(h.x - p[0][0], h.z - p[0][1]) > 3;
        })
      )
        return true;
    }
    return false;
  }
  /** The lesser arm f runs too close to the greater arm m at node v: it leaves v and meets m further along, nearly square. */
  bendOff(v, f, m) {
    const pf = this.from(f, v),
      pm = this.from(m, v),
      Lf = polyLen(pf),
      Lm = polyLen(pm),
      w = this.other(m, v);
    if (Lf < 130) return false;
    for (let s = 40; s < Math.min(Lf - 40, 900); s += 15) {
      const q = pointAt(pf, s),
        c = closestOnLine(pm, q.x, q.z);
      if (c.d < 46) continue;
      const sm = c.s - c.d * 0.42;
      if (sm < 78) continue;
      if (sm > Lm - 78) {
        if (Lm > 156 || w.e.length > 3) return false;
        const p = [[w.x, w.z], [q.x, q.z], ...cut2(pf, s + 20, Lf)];
        if (this.blocked(p.slice(0, 2), f) || s > Lf * 0.7 || !this.square(w, [q.x - w.x, q.z - w.z])) return false;
        this.move(f, v, w, p.slice(1));
        return true;
      }
      const t = pointAt(pm, sm),
        p = [[t.x, t.z], [q.x, q.z], ...cut2(pf, s + 25, Lf)];
      if (this.blocked(p.slice(0, 2), f)) return false;
      const n = this.split(m, m.a === v.id ? sm : Lm - sm);
      this.move(f, v, n, p.slice(1));
      return true;
    }
    return false;
  }
  /** Is there room at node w for an arm in direction d? */
  square(w, d, min = 44) {
    const l = Math.hypot(d[0], d[1]) || 1;
    return w.e.every((i) => {
      const q = this.dir(this.E[i], w);
      return (q[0] * d[0] + q[1] * d[1]) / l < Math.cos(min * DEG);
    });
  }
  acute(min = 44) {
    let n = 0;
    this.Gr = null;
    const c = Math.cos(min * DEG);
    for (const v of this.N.slice()) {
      for (let guard = 0; v.e.length > 2 && guard < 4; guard++) {
        const A = this.arms(v);
        let done = true;
        for (let i = 0; i < A.length && done; i++) {
          const p = A[i],
            q = A[(i + 1) % A.length];
          if (p.d[0] * q.d[0] + p.d[1] * q.d[1] < c) continue;
          const [f, m] = this.rank(p.e) < this.rank(q.e) ? [p.e, q.e] : [q.e, p.e];
          if (this.bendOff(v, f, m)) this.tick('bent');
          else {
            drop(this.g, f);
            this.tick('sharp');
          }
          n++;
          done = false;
        }
        if (done) break;
      }
    }
    return n;
  }
  /** No stars: the least arm of a node with five and more arms goes to the next greater arm or away. */
  stars() {
    let n = 0;
    this.Gr = null;
    for (const v of this.N.slice()) {
      if (this.o.hub(v)) continue;
      while (v.e.length > 4) {
        const A = this.arms(v),
          i = A.reduce((b, q, k) => (this.rank(q.e) < this.rank(A[b].e) ? k : b), 0),
          f = A[i],
          l = A[(i + A.length - 1) % A.length],
          r = A[(i + 1) % A.length],
          cs = (q) => f.d[0] * q.d[0] + f.d[1] * q.d[1],
          m = cs(l) > cs(r) ? l : r;
        if (!this.bendOff(v, f.e, m.e)) drop(this.g, f.e);
        n++;
      }
    }
    this.tick('stars', n);
    return n;
  }
  /** Junctions on the same main road closer than `min` metres: the lesser arm slides to the neighbour (which makes a crossing) or goes. */
  spread(min, sel) {
    let n = 0;
    this.Gr = null;
    for (const e of this.E.slice()) {
      if (e.dead || !sel(e)) continue;
      const L = polyLen(e.pts);
      if (L >= min) continue;
      const V = [this.N[e.a], this.N[e.b]];
      if (V.some((v) => v.e.length < 3)) continue;
      const side = (v) =>
        v.e
          .filter((i) => this.E[i].line !== e.line)
          .map((i) => this.E[i])
          .sort((a, b) => this.rank(a) - this.rank(b));
      let best = null;
      for (const [v, w] of [V, V.slice().reverse()]) {
        const S = side(v);
        if (S.length === 1) {
          const r = this.rank(S[0]);
          if (!best || r < best.r) best = { v, w, f: S[0], r };
        }
      }
      if (!best) continue;
      const { v, w, f } = best,
        p = this.from(f, v),
        Lf = polyLen(p),
        far = Math.min(L * 1.5 + 40, Lf * 0.55),
        q = pointAt(p, far),
        np = [[w.x, w.z], [q.x, q.z], ...cut2(p, far + 20, Lf)];
      if (
        w.e.length < 4 &&
        Lf > L + 90 &&
        this.square(w, [q.x - w.x, q.z - w.z], 50) &&
        !this.blocked(np.slice(0, 2), f) &&
        !this.o.wetLine(np.slice(0, 2))
      ) {
        this.move(f, v, w, np.slice(1));
        this.tick('slid');
      } else {
        drop(this.g, f);
        this.tick('close');
      }
      n++;
    }
    return n;
  }
  /** Free ends go, unless the place is one where a road may end. */
  prune() {
    let n = 0;
    for (let again = true; again;) {
      again = false;
      for (const v of this.N) {
        if (v.e.length !== 1) continue;
        const e = this.E[v.e[0]];
        if (e.dead) continue;
        const d = this.dir(e, v);
        if (this.o.keepEnd(e, v, [-d[0], -d[1]])) continue;
        drop(this.g, e);
        n++;
        again = true;
      }
    }
    this.tick('ends', n);
    return n;
  }
  /** Two edges at a node without a junction become one. */
  join() {
    let n = 0;
    for (const v of this.N) {
      if (v.e.length !== 2 || v.fix) continue;
      const [e, f] = v.e.map((i) => this.E[i]);
      if (e === f || e.a === e.b || f.a === f.b) continue;
      const [k, d] = this.rank(e) >= this.rank(f) ? [e, f] : [f, e],
        w = this.other(d, v),
        u = this.dir(e, v),
        t = this.dir(f, v);
      if (w === this.other(k, v) || (e.line !== f.line && u[0] * t[0] + u[1] * t[1] > -0.5)) continue;
      const pk = this.from(k, v).slice().reverse(),
        pd = this.from(d, v),
        p = [...pk, ...pd.slice(1)],
        st = k.b === v.id;
      k.pts = st ? p : p.reverse();
      if (st) k.b = w.id;
      else k.a = w.id;
      d.dead = true;
      v.e = [];
      w.e = w.e.filter((i) => i !== d.id);
      w.e.push(k.id);
      n++;
    }
    return n;
  }
  /** Rounds of cleaning until nothing changes. */
  clean({ short = 60, trunk = 125, minArea = 26000, thick = 62 } = {}) {
    const rk = (e) => this.rank(e);
    for (let k = 0; k < 9; k++) {
      let n = contract(this.g, short, rk);
      n += dropDoubles(this.g, 70, rk);
      n += dropSlivers(this.g, minArea, thick, rk);
      n += this.stars();
      n += this.acute();
      if (k > 0) n += this.spread(trunk, (e) => this.o.trunk(e)) + this.spread(92, (e) => !this.o.trunk(e));
      n += this.prune();
      this.join();
      if (!n) break;
    }
  }
  /** Drops separate pieces shorter than `min` metres that no other link holds. */
  pieces(min, keep = () => false) {
    const { comp, len } = components(this.g);
    const big = Math.max(...len);
    for (const e of this.E)
      if (!e.dead && len[comp[e.a]] < Math.min(min, big) && !keep(e)) {
        drop(this.g, e);
        this.tick('loose');
      }
  }
  /** Runs of edges that belong together: [{ line, pr, edges: [{ e, fwd }], nodes: [id...] }], the most important first. At a node a road goes on in the straightest arm of its line. */
  runs() {
    const next = (v, e) => {
        const d = this.dir(e, v);
        let b = null,
          m = -0.5;
        for (const i of v.e) {
          const f = this.E[i];
          if (f === e || f.line !== e.line) continue;
          const q = this.dir(f, v),
            c = -(q[0] * d[0] + q[1] * d[1]);
          if (c > m) {
            m = c;
            b = f;
          }
        }
        return b;
      },
      seen = new Set(),
      out = [];
    for (const e0 of this.E) {
      if (e0.dead || seen.has(e0)) continue;
      seen.add(e0);
      const list = [{ e: e0, fwd: true }];
      for (const dirn of [1, 0]) {
        let e = e0,
          v = this.N[dirn ? e.b : e.a];
        for (;;) {
          const f = next(v, e);
          if (!f || seen.has(f) || next(v, f) !== e) break;
          seen.add(f);
          const w = this.other(f, v),
            it = { e: f, fwd: (f.a === v.id) === !!dirn };
          if (dirn) list.push(it);
          else list.unshift(it);
          v = w;
          e = f;
        }
      }
      const nodes = [list[0].fwd ? list[0].e.a : list[0].e.b];
      for (const { e, fwd } of list) nodes.push(fwd ? e.b : e.a);
      out.push({ line: e0.line, edges: list, nodes, len: list.reduce((s, q) => s + polyLen(q.e.pts), 0) });
    }
    return out.sort(
      (a, b) => this.o.pr(this.L[b.line]) - this.o.pr(this.L[a.line]) || b.len - a.len || a.nodes[0] - b.nodes[0],
    );
  }
  /** Curves: every run gets its minimum radius; the nodes on it move with it, lesser roads follow. */
  smooth(it = 500) {
    const fixed = new Uint8Array(this.N.length);
    for (const v of this.N) if (v.fix) fixed[v.id] = 1;
    for (const r of this.runs()) {
      const l = this.L[r.line],
        P = [],
        at = [0],
        lock = [];
      for (const { e, fwd } of r.edges) {
        const p = resample(fwd ? e.pts : e.pts.slice().reverse(), 20),
          A = this.N[fwd ? e.a : e.b],
          B = this.N[fwd ? e.b : e.a];
        p[0] = [A.x, A.z];
        p[p.length - 1] = [B.x, B.z];
        if (P.length) P.pop();
        const o = P.length;
        P.push(...p);
        at.push(P.length - 1);
        if (e.lock || this.L[e.line].lock) for (let i = o; i < P.length; i++) lock[i] = 1;
      }
      const nodeAt = new Map(at.map((i, k) => [i, r.nodes[k]])),
        closed = r.nodes[0] === r.nodes[r.nodes.length - 1] && r.nodes.length > 2;
      for (const [i, v] of nodeAt)
        if (fixed[v] || (closed && (i === 0 || i === P.length - 1))) {
          lock[i] = 1; /* keep crossings square: the points beside a fixed node lie on one line through it */
        }
      const Q = fair(P, this.o.rmin(l), { fix: (i) => !!lock[i], it });
      at.forEach((i, k) => {
        const v = this.N[r.nodes[k]];
        if (!fixed[v.id]) {
          v.x = Q[i][0];
          v.z = Q[i][1];
          fixed[v.id] = 1;
        }
      });
      r.edges.forEach(({ e, fwd }, k) => {
        const p = Q.slice(at[k], at[k + 1] + 1);
        e.pts = fwd ? p : p.reverse();
      });
    }
    for (const e of this.E)
      if (!e.dead) {
        const A = this.N[e.a],
          B = this.N[e.b];
        e.pts[0] = [A.x, A.z];
        e.pts[e.pts.length - 1] = [B.x, B.z];
      }
  }
  /** Places where two edges cross without a node. */
  crossings() {
    const G = this.grid(),
      o = [];
    for (const e of this.E)
      if (!e.dead)
        for (let i = 1; i < e.pts.length; i++) {
          const a = e.pts[i - 1],
            b = e.pts[i];
          G.query(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), (s) => {
            if (s.e.id <= e.id) return;
            const h = segInt(a, b, s.a, s.b, -1e-4);
            if (h) o.push([e, s.e, h.x, h.z]);
          });
        }
    return o;
  }
  /** Lines moved by the smoothing may cross again: noded once more, the line numbers stay. */
  renode() {
    const E = this.E.filter((e) => !e.dead),
      g = planarize(
        E.map((e) => ({ pts: e.pts, pr: this.o.pr(this.L[e.line]) })),
        { snap: 12, endSnap: 0 },
      );
    for (const e of g.edges) {
      const o = E[e.line];
      e.lock = o.lock;
      e.line = o.line;
      e.pts = resample(e.pts, 20);
    }
    this.g = g;
  }
}
