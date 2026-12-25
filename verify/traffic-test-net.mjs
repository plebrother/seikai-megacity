// Networks for verify/traffic-test.mjs: a hand made interchange, and repair of rough tiles (missing node records, no signals).
import { ROADS as R, NODE_KIND as K, NODE_CTRL as C, roadWidth, ROAD_LIST } from '../core/constants.js';
import { computeJunction } from '../core/junction.js';
import { nodeFromEdges } from '../core/lanegraph.js';
import { len3 } from '../core/ribbon.js';

/** Twin expressway with an exit and an entry on each side, linked to avenues with signals. Same format as a tile. */
export function interchange() {
  const nodes = new Map(),
    edges = [];
  let id = 1;
  const node = (x, y, z, k = K.JUNCTION, c = C.NONE) => {
    const n = { id: id++, x, y, z, k, c };
    nodes.set(n.id, n);
    return n;
  };
  const edge = (a, b, cls, pts, o = {}) => {
    const t = ROAD_LIST[cls],
      e = {
        id: id++,
        a: a.id,
        b: b.id,
        cls,
        lf: o.lf ?? t.lf,
        lb: o.lb ?? t.lb,
        med: t.med,
        swL: o.sw ?? t.sw,
        swR: o.sw ?? t.sw,
        st: o.st || 'G',
        lvl: o.lvl || 0,
        nm: '',
        br: '',
        tw: -1,
        ta: 0,
        tb: 0,
        p: pts || [
          [a.x, a.y, a.z],
          [b.x, b.y, b.z],
        ],
        ...(o.op ? { op: o.op } : {}),
      };
    e.w = roadWidth(cls, e.lf, e.lb, e.med);
    edges.push(e);
    return e;
  };
  const bez = (p, n) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n,
        m = 1 - t;
      return [0, 1, 2].map(
        (d) => p[0][d] * m ** 3 + 3 * p[1][d] * m * m * t + 3 * p[2][d] * m * t * t + p[3][d] * t ** 3,
      );
    });
  for (const S of [1, -1]) {
    // S = 1 runs east on the north side, S = -1 is the same turned by 180 degrees
    const at = (x, y, z) => [x * S, y, z * S - 6.2 * S],
      N = (x, y, z, k, c) => node(...at(x, y, z), k, c),
      Y = 9,
      off = (roadWidth(R.EXPRESSWAY) + roadWidth(R.RAMP)) / 2;
    const m = [-1400, -900, -760, 300, 640, 1400].map((x, i) =>
      N(x, Y, 0, i === 0 || i === 5 ? K.END : i === 1 ? K.DIVERGE : i === 4 ? K.MERGE : K.JOINT),
    );
    for (let i = 1; i < m.length; i++) edge(m[i - 1], m[i], R.EXPRESSWAY, null, { st: 'V', lvl: 1 });
    const av = [-1400, -1000, -500, 0, 250, 700, 1200].map((x, i) =>
      N(x, 0, -210, i === 0 || i === 6 ? K.END : K.JUNCTION, i === 2 || i === 3 || i === 4 ? C.SIGNAL : C.NONE),
    );
    for (let i = 1; i < av.length; i++) edge(av[i - 1], av[i], R.AVENUE);
    const j0 = [-900, Y, -off],
      j1 = [640, Y, -off],
      P = (l) => l.map((q) => at(q[0], q[1], q[2]));
    edge(
      m[1],
      av[2],
      R.RAMP,
      P([
        j0,
        [-860, Y, -off],
        [-815, Y, -off],
        ...bez(
          [
            [-770, Y, -off],
            [-640, Y - 2, -off],
            [-500, 1, -60],
            [-500, 0, -210],
          ],
          14,
        ),
      ]),
      { st: 'V', op: [[-1, 0, 130]] },
    );
    edge(
      av[4],
      m[4],
      R.RAMP,
      P([
        ...bez(
          [
            [250, 0, -210],
            [250, 1, -60],
            [330, Y - 1, -off],
            [470, Y, -off],
          ],
          14,
        ),
        [520, Y, -off],
        [580, Y, -off],
        j1,
      ]),
      { st: 'V', op: 'end' },
    );
    for (const [x, c] of [
      [0, R.COLLECTOR],
      [-1000, R.STREET],
      [700, R.LANE],
    ]) {
      const a = av[[-1400, -1000, -500, 0, 250, 700, 1200].indexOf(x)],
        q = N(x, 0, -500, K.JUNCTION, C.STOP);
      edge(a, q, c);
      const u = N(x - 200, 0, -500, K.END),
        w = N(x + 180, 0, -500, K.END);
      edge(q, u, R.STREET);
      edge(q, w, R.STREET);
    }
  }
  for (const e of edges)
    if (e.op === 'end') {
      const L = len3(e.p);
      e.op = [[-1, L - 170, L]];
    } // the last 170 m lie beside the carriageway
  return finish(edges, nodes);
}
/** Fills arms, trims and polygons the way the generator does. */
export function finish(edges, nodes) {
  const at = new Map();
  for (const e of edges) for (const n of [e.a, e.b]) (at.get(n) || at.set(n, new Set()).get(n)).add(e);
  const out = [];
  for (const [id, set] of at) {
    const q = nodes.get(id),
      n = { ...nodeFromEdges(id, set), ...q, made: false };
    if (n.k !== K.MERGE && n.k !== K.DIVERGE && n.arms.length > 1) {
      const r = computeJunction(
        n,
        n.arms.map((a) => ({ ...a, id: a.e, hw: a.w / 2 })),
      );
      if (r.poly.length) {
        n.poly = r.poly;
        n.arms.forEach((a, i) => {
          a.t = r.trims[i];
          const e = edges.find((g) => g.id === a.e);
          e[a.end ? 'tb' : 'ta'] = r.trims[i];
        });
      }
    }
    out.push(n);
  }
  return { edges, nodes: out };
}
/** Rough data has no usable node records and no signals: rebuild the nodes from the edges and put signals where big roads meet. */
export function repair(edges) {
  const at = new Map();
  for (const e of edges) for (const n of [e.a, e.b]) (at.get(n) || at.set(n, new Set()).get(n)).add(e);
  const out = [];
  for (const [id, set] of at) {
    const n = { ...nodeFromEdges(id, set), made: false },
      big = n.arms.filter((a) => a.cls >= R.TRUNK && a.cls <= R.COLLECTOR),
      mx = Math.min(...n.arms.map((a) => a.cls)),
      mn = Math.max(...n.arms.map((a) => a.cls));
    if (n.arms.length > 2) n.c = big.length > 2 && mx <= R.AVENUE ? C.SIGNAL : mx !== mn ? C.STOP : C.NONE;
    if (n.arms.length > 2 && n.arms.every((a) => a.t > 0.5))
      n.poly = computeJunction(
        n,
        n.arms.map((a) => ({ ...a, id: a.e, hw: a.w / 2 })),
      ).poly;
    out.push(n);
  }
  return out;
}
