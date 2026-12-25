// Coordinates neighbouring signals: offsets with which the cars of one green meet the next green, along the main roads in both directions.
// core/signals.js alone knows only the place of a junction (a wave over the whole city); here the real distances, speeds and phases of the neighbours decide.
import { ROADS as R, ROAD_LIST } from '../../core/constants.js';
import { signalPlan } from '../../core/signals.js';
const mod = (a, n) => ((a % n) + n) % n;
/** Share of the cars leaving P during the green of arm i that reach arm j of Q, t seconds away, in its green, divided by the share of green there: one value per second of (offset of Q - offset of P). 1 = by chance. */
function table(P, i, Q, j, t) {
  const a = P.phases[P.arm[i]],
    b = Q.phases[Q.arm[j]],
    big = Math.max(P.cycle, Q.cycle),
    T = new Float64Array(big),
    base = Math.min(1, (b.green + 1) / Q.cycle);
  for (let d = 0; d < big; d++) {
    let hit = 0,
      all = 0;
    for (let c = 0; c < big; c += P.cycle)
      for (let u = 0.5; u < a.green; u++) {
        const x = mod(c + a.start + u + 2 + t + d, Q.cycle) - b.start;
        all++;
        if (x >= 0 && x < b.green + 1) hit++;
      }
    T[d] = hit / all / base;
  }
  return T;
}
/** nodes: [{ id, x, z, scramble, arms }] with signals, roads: [[id, a, b, cls, length, lanes a -> b, lanes b -> a, [dx, dz] at a, [dx, dz] at b (away from the node)]] of the main roads.
 *  Returns { sg: Map(node id -> [cycle, offset]), links, before, after } (share of links against the wave in both directions). */
export function coordinate(nodes, roads, rounds = 40) {
  const V = nodes.map((n) => ({ n, p: signalPlan({ ...n, sg: undefined }), L: [] })),
    at = new Map(V.map((v) => [v.n.id, v])),
    E = new Map(),
    adj = new Map();
  for (const m of roads) {
    E.set(m[0], m);
    for (const v of [m[1], m[2]]) {
      let l = adj.get(v);
      if (!l) adj.set(v, (l = []));
      l.push(m);
    }
  }
  const out = (m, v) => (m[1] === v ? m[7] : m[8]),
    other = (m, v) => (m[1] === v ? m[2] : m[1]),
    runs = (m, v) => (m[1] === v ? m[5] : m[6]),
    links = [];
  const feed = (n, i) => {
    let b = -1,
      bd = -0.7;
    n.arms.forEach((a, q) => {
      const c = a.dx * n.arms[i].dx + a.dz * n.arms[i].dz;
      if (q !== i && a.li && c < bd) {
        bd = c;
        b = q;
      }
    });
    return b;
  };
  for (const A of V)
    A.n.arms.forEach((arm, k) => {
      // along the road to the next signal
      let e = E.get(arm.e);
      if (!e) return;
      let v = A.n.id,
        d = 0,
        t = 0,
        back = true,
        fwd = true,
        cls = e[3];
      for (let h = 0; h < 40; h++) {
        back &&= runs(e, other(e, v)) > 0;
        fwd &&= runs(e, v) > 0;
        cls = Math.max(cls, e[3]);
        d += e[4];
        t += e[4] / ((ROAD_LIST[e[3]].v / 3.6) * 0.85);
        const u = other(e, v),
          dir = out(e, u);
        v = u;
        if (at.has(v) || d > 600) break;
        let b = null,
          bd = -0.7;
        for (const q of adj.get(v) || []) {
          if (q === e) continue;
          const o = out(q, v),
            c = o[0] * dir[0] + o[1] * dir[1];
          if (c < bd) {
            bd = c;
            b = q;
          }
        }
        if (!b) return;
        e = b;
      }
      const B = at.get(v);
      if (!B || v <= A.n.id) return;
      const j = B.n.arms.findIndex((a) => a.e === e[0]);
      if (j < 0) return;
      const fa = feed(A.n, k),
        fb = feed(B.n, j),
        ok = (P, i) => P.arm[i] >= 0,
        T = [];
      if (fwd && fa >= 0 && ok(A.p, fa) && ok(B.p, j)) T.push([table(A.p, fa, B.p, j, t), 1]);
      if (back && fb >= 0 && ok(B.p, fb) && ok(A.p, k)) T.push([table(B.p, fb, A.p, k, t), -1]);
      if (!T.length) return;
      const N = Math.max(A.p.cycle, B.p.cycle),
        S = new Float64Array(N);
      for (let x = 0; x < N; x++) for (const [q, s] of T) S[x] += q[mod(s * x, N)] / T.length; // by the difference offset B - offset A
      const l = {
        A,
        B,
        S,
        N,
        w: (d <= 400 ? 1 : 0.4) * (cls <= R.AVENUE ? 1 : 0.5),
        main: d <= 400 && cls <= R.AVENUE,
      };
      links.push(l);
      A.L.push(l);
      B.L.push(l);
    });
  const good = (s) => s - 2.5 * Math.max(0, 0.95 - s),
    val = (v, o) => {
      let s = 0;
      for (const l of v.L) s += l.w * good(l.S[mod(l.A === v ? l.B.p.offset - o : o - l.A.p.offset, l.N)]);
      return s;
    },
    against = () => {
      const m = links.filter((l) => l.main);
      return m.length ? m.filter((l) => l.S[mod(l.B.p.offset - l.A.p.offset, l.N)] < 0.85).length / m.length : 0;
    },
    before = against();
  for (let r = 0; r < rounds; r++) {
    let n = 0;
    for (const v of V) {
      if (!v.L.length) continue;
      let b = v.p.offset,
        bs = val(v, b) + 0.01;
      for (let o = 0; o < v.p.cycle; o++) {
        const s = val(v, o);
        if (s > bs) {
          bs = s;
          b = o;
        }
      }
      if (b !== v.p.offset) {
        v.p.offset = b;
        n++;
      }
    }
    for (const l of links) {
      if (l.S[mod(l.B.p.offset - l.A.p.offset, l.N)] >= 0.85) continue;
      const { A, B } = l,
        was = [A.p.offset, B.p.offset];
      let bs = val(A, was[0]) + val(B, was[1]) + 0.01,
        bb = null;
      for (let d = 0; d < l.N; d += 2) {
        B.p.offset = mod(was[0] + d, B.p.cycle);
        for (const s of [0]) {
          const q = val(A, A.p.offset + s) + val(B, B.p.offset);
          if (q > bs) {
            bs = q;
            bb = B.p.offset;
          }
        }
      }
      B.p.offset = bb ?? was[1];
      if (bb !== null) n++;
    } // two that hold each other fast move together
    if (!n) break;
  }
  return {
    sg: new Map(V.filter((v) => v.L.length).map((v) => [v.n.id, [v.p.cycle, v.p.offset]])),
    links: links.length,
    before,
    after: against(),
  };
}
