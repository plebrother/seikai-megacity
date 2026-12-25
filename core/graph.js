// Road graph container used by the generator, the validators and the bake.
// node: { id, x, y, z, kind, ctrl, edges: [edgeId...] }
// edge: { id, a, b, cls, lf, lb, w, swL, swR, med, st, lvl, name, dist, br, twin, pts: [[x,y,z],...] }
//   pts run a -> b; pts[0] / pts[last] are the node positions. st is one of G B V T U (core/constants.js).
//   w carriageway width, swL / swR sidewalk widths (left / right of the a->b heading), med median width.
//   lvl drawing level: 0 ground, 1 elevated, 2 second deck, -1 below ground.
//   br bridge type ('' when none), twin id of the opposite carriageway (-1), name index into names (-1).
//   x (edge) and ex (node, because x is its coordinate): optional plain JSON object with extra fields. Survives encode/decode and is copied field by field
//   into the tile meta by the bake, so a stage can hand new data to a runtime layer without changing any format.
//   ta / tb: how far the edge is trimmed at its a / b end by the junction polygon (filled by stage 50).
import { encodePack, decodePack } from './pack.js';
import { ROAD_LIST, roadWidth } from './constants.js';

const ST = 'GBVTU';
export class RoadGraph {
  constructor() {
    this.nodes = [];
    this.edges = [];
    this.names = [];
    this.nameIdx = new Map();
    this.meta = {};
  }
  addNode(x, z, y = 0, kind = 0, ctrl = 0) {
    const n = { id: this.nodes.length, x, y, z, kind, ctrl, edges: [] };
    this.nodes.push(n);
    return n;
  }
  nameId(s) {
    if (!s) return -1;
    let i = this.nameIdx.get(s);
    if (i === undefined) {
      i = this.names.length;
      this.names.push(s);
      this.nameIdx.set(s, i);
    }
    return i;
  }
  /** Adds an edge between node objects or ids. pts may omit y (then 0). Missing fields come from the class table. */
  addEdge(a, b, cls, pts, o = {}) {
    const A = typeof a === 'number' ? this.nodes[a] : a,
      B = typeof b === 'number' ? this.nodes[b] : b,
      c = ROAD_LIST[cls];
    const p = (
      pts || [
        [A.x, A.y, A.z],
        [B.x, B.y, B.z],
      ]
    ).map((q) => (q.length === 2 ? [q[0], 0, q[1]] : q.slice()));
    const e = {
      id: this.edges.length,
      a: A.id,
      b: B.id,
      cls,
      lf: o.lf ?? c.lf,
      lb: o.lb ?? c.lb,
      med: o.med ?? c.med,
      swL: o.swL ?? c.sw,
      swR: o.swR ?? c.sw,
      st: o.st || 'G',
      lvl: o.lvl ?? 0,
      name: typeof o.name === 'string' ? this.nameId(o.name) : (o.name ?? -1),
      dist: o.dist ?? 0,
      x: o.x ? { ...o.x } : null,
      br: o.br || '',
      twin: o.twin ?? -1,
      ta: o.ta ?? 0,
      tb: o.tb ?? 0,
      pts: p,
    };
    e.w = o.w ?? roadWidth(cls, e.lf, e.lb, e.med);
    this.edges.push(e);
    A.edges.push(e.id);
    B.edges.push(e.id);
    return e;
  }
  /** Marks an edge as deleted; call compact() afterwards. */
  removeEdge(e) {
    e.dead = true;
    for (const n of [this.nodes[e.a], this.nodes[e.b]]) n.edges = n.edges.filter((i) => i !== e.id);
  }
  /** Splits an edge at arc position s (2D metres). Returns the new node. The old edge is replaced by two. */
  splitEdge(e, s) {
    const p = e.pts;
    let acc = 0,
      i = 1;
    for (; i < p.length - 1; i++) {
      const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
      if (acc + l >= s) break;
      acc += l;
    }
    const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]) || 1,
      t = Math.min(1, Math.max(0, (s - acc) / l));
    const q = [0, 1, 2].map((d) => p[i - 1][d] + (p[i][d] - p[i - 1][d]) * t);
    const n = this.addNode(q[0], q[2], q[1]);
    const P1 = p.slice(0, i).concat([q]),
      P2 = [q.slice()].concat(p.slice(i));
    const near = (u, v) => Math.hypot(u[0] - v[0], u[2] - v[2]) < 1e-3;
    if (P1.length > 2 && near(P1[P1.length - 2], q)) P1.splice(P1.length - 2, 1);
    if (P2.length > 2 && near(P2[1], q)) P2.splice(1, 1);
    this.removeEdge(e);
    const o = { ...e };
    delete o.dead;
    const e1 = this.addEdge(e.a, n, e.cls, P1, { ...o, ta: 0, tb: 0 }),
      e2 = this.addEdge(n, e.b, e.cls, P2, { ...o, ta: 0, tb: 0 });
    return { node: n, e1, e2 };
  }
  other(e, n) {
    return e.a === n ? e.b : e.a;
  }
  length(e) {
    let s = 0;
    for (let i = 1; i < e.pts.length; i++)
      s += Math.hypot(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][2] - e.pts[i - 1][2]);
    return s;
  }
  /** Drops dead edges and isolated nodes, renumbers. */
  compact() {
    const E = this.edges.filter((e) => !e.dead),
      em = new Map();
    E.forEach((e, i) => em.set(e.id, i));
    const used = new Set();
    for (const e of E) {
      used.add(e.a);
      used.add(e.b);
    }
    const N = this.nodes.filter((n) => used.has(n.id)),
      nm = new Map();
    N.forEach((n, i) => nm.set(n.id, i));
    E.forEach((e, i) => {
      e.id = i;
      e.a = nm.get(e.a);
      e.b = nm.get(e.b);
      e.twin = e.twin >= 0 ? (em.get(e.twin) ?? -1) : -1;
    });
    N.forEach((n, i) => {
      n.id = i;
      n.edges = [];
    });
    for (const e of E) {
      N[e.a].edges.push(e.id);
      if (e.a !== e.b) N[e.b].edges.push(e.id);
    }
    this.nodes = N;
    this.edges = E;
    return this;
  }
  /** Recomputes node.edges from the edge list. */
  relink() {
    for (const n of this.nodes) n.edges = [];
    for (const e of this.edges)
      if (!e.dead) {
        this.nodes[e.a].edges.push(e.id);
        if (e.a !== e.b) this.nodes[e.b].edges.push(e.id);
      }
    return this;
  }

  encode() {
    const n = this.nodes.length,
      m = this.edges.length;
    let np = 0;
    for (const e of this.edges) np += e.pts.length;
    const nx = new Float64Array(n),
      ny = new Float32Array(n),
      nz = new Float64Array(n),
      nk = new Uint8Array(n),
      nc = new Uint8Array(n);
    this.nodes.forEach((q, i) => {
      nx[i] = q.x;
      ny[i] = q.y;
      nz[i] = q.z;
      nk[i] = q.kind;
      nc[i] = q.ctrl;
    });
    const I = new Int32Array(m * 6),
      B = new Uint8Array(m * 5),
      F = new Float32Array(m * 6),
      off = new Uint32Array(m + 1),
      P = new Float64Array(np * 3),
      br = [],
      brI = new Map([['', 0]]);
    br.push('');
    const brs = new Uint8Array(m);
    let k = 0;
    this.edges.forEach((e, i) => {
      I.set([e.a, e.b, e.name, e.dist, e.twin, e.lvl], i * 6);
      B.set([e.cls, e.lf, e.lb, ST.indexOf(e.st), 0], i * 5);
      F.set([e.w, e.swL, e.swR, e.med, e.ta, e.tb], i * 6);
      if (!brI.has(e.br)) {
        brI.set(e.br, br.length);
        br.push(e.br);
      }
      brs[i] = brI.get(e.br);
      off[i] = k;
      for (const q of e.pts) {
        P[k * 3] = q[0];
        P[k * 3 + 1] = q[1];
        P[k * 3 + 2] = q[2];
        k++;
      }
    });
    off[m] = k;
    const sx = (l, k) => Object.fromEntries(l.map((q, i) => [i, q[k]]).filter((q) => q[1] && Object.keys(q[1]).length));
    return encodePack({
      meta: { ...this.meta, names: this.names, br, nx: sx(this.nodes, 'ex'), ex: sx(this.edges, 'x') },
      arrays: { nx, nz, ny, nk, nc, I, B, F, off, P, brs },
    });
  }
  static decode(buf) {
    const { meta, arrays: A } = decodePack(buf),
      g = new RoadGraph();
    const { names, br, nx = {}, ex = {}, ...rest } = meta;
    g.meta = rest;
    names.forEach((s) => g.nameId(s));
    for (let i = 0; i < A.nx.length; i++)
      g.nodes.push({
        id: i,
        x: A.nx[i],
        y: A.ny[i],
        z: A.nz[i],
        kind: A.nk[i],
        ctrl: A.nc[i],
        edges: [],
        ex: nx[i] || null,
      });
    const m = A.off.length - 1;
    for (let i = 0; i < m; i++) {
      const pts = [];
      for (let k = A.off[i]; k < A.off[i + 1]; k++) pts.push([A.P[k * 3], A.P[k * 3 + 1], A.P[k * 3 + 2]]);
      const I = i * 6,
        B = i * 5;
      const e = {
        id: i,
        a: A.I[I],
        b: A.I[I + 1],
        name: A.I[I + 2],
        dist: A.I[I + 3],
        twin: A.I[I + 4],
        lvl: A.I[I + 5],
        cls: A.B[B],
        lf: A.B[B + 1],
        lb: A.B[B + 2],
        st: ST[A.B[B + 3]],
        w: A.F[I],
        swL: A.F[I + 1],
        swR: A.F[I + 2],
        med: A.F[I + 3],
        ta: A.F[I + 4],
        tb: A.F[I + 5],
        br: br[A.brs[i]],
        pts,
        x: ex[i] || null,
      };
      g.edges.push(e);
      g.nodes[e.a].edges.push(i);
      if (e.a !== e.b) g.nodes[e.b].edges.push(i);
    }
    return g;
  }
}
