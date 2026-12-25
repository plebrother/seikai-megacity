// Worker side of verify/checks/connect.mjs. Jobs: { k: 'lots' } front street of every lot, { k: 'trips' } fastest ways through the arc graph, { k: 'lanes' } lane graph of the traffic system.
import { LaneGraph, netFromGraph, validateLanes, driveable } from '../../core/lanegraph.js';
let S = null;
export function init(sh) {
  S = sh;
}
export function job(j) {
  return j.k === 'lots' ? lots(j) : j.k === 'trips' ? trips(j) : lanes(j);
}
const CELL = 40,
  NC = 1200,
  ci = (v) => Math.max(0, Math.min(NC - 1, Math.floor((v + 24000) / CELL)));
/** Index of road pieces: seg = [x0, z0, x1, z1, half width] per piece, own = edge of a piece. Shared arrays off / list (cells). */
export function gridOf(seg) {
  const n = seg.length / 5,
    cnt = new Uint32Array(NC * NC + 1),
    each = (i, f) => {
      const o = i * 5;
      for (let z = ci(Math.min(seg[o + 1], seg[o + 3])); z <= ci(Math.max(seg[o + 1], seg[o + 3])); z++)
        for (let x = ci(Math.min(seg[o], seg[o + 2])); x <= ci(Math.max(seg[o], seg[o + 2])); x++) f(z * NC + x);
    };
  for (let i = 0; i < n; i++) each(i, (c) => cnt[c + 1]++);
  for (let i = 0; i < NC * NC; i++) cnt[i + 1] += cnt[i];
  const list = new Uint32Array(new SharedArrayBuffer(cnt[NC * NC] * 4)),
    at = cnt.slice();
  for (let i = 0; i < n; i++)
    each(i, (c) => {
      list[at[c]++] = i;
    });
  const off = new Uint32Array(new SharedArrayBuffer(cnt.byteLength));
  off.set(cnt);
  return { off, list };
}
/** nearest piece to a point within reach metres whose edge passes ok(); distance to the kerb line of the road */
function near(x, z, reach, ok) {
  const { seg, own, off, list } = S;
  let b = -1,
    d = reach;
  for (let cz = ci(z - reach); cz <= ci(z + reach); cz++)
    for (let cx = ci(x - reach); cx <= ci(x + reach); cx++) {
      const c = cz * NC + cx;
      for (let k = off[c]; k < off[c + 1]; k++) {
        const i = list[k],
          o = i * 5;
        if (!ok(own[i])) continue;
        const ux = seg[o + 2] - seg[o],
          uz = seg[o + 3] - seg[o + 1],
          t = Math.max(0, Math.min(1, ((x - seg[o]) * ux + (z - seg[o + 1]) * uz) / (ux * ux + uz * uz || 1))),
          q = Math.hypot(seg[o] + ux * t - x, seg[o + 1] + uz * t - z) - seg[o + 4];
        if (q < d) {
          d = q;
          b = i;
        }
      }
    }
  return [b, d];
}
/** Front street of the lots from .. to: edge or -1, and for lots without a car street in front the distance to the next one that belongs to the network. state of an edge: 0 no cars, 1 in the network, 2 cars but cut off */
function lots({ from, to, far }) {
  const { F, state } = S,
    n = to - from,
    front = new Int32Array(n).fill(-1),
    walk = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = (from + i) * 9,
      x = F[o],
      z = F[o + 2],
      yaw = F[o + 3],
      h = F[o + 5] / 2,
      px = x + Math.sin(yaw) * (h + 1),
      pz = z + Math.cos(yaw) * (h + 1),
      [b, d] = near(px, pz, 9, () => true);
    if (b >= 0 && d < 9) front[i] = S.own[b];
    if (front[i] < 0 || state[front[i]] !== 1) {
      let r = 1e9;
      for (const m of [30, 80, far]) {
        const [k, q] = near(px, pz, m, (e) => state[e] === 1);
        if (k >= 0) {
          r = Math.max(0, q);
          break;
        }
      }
      walk[i] = Math.min(r, far);
    }
  }
  return { front, walk };
}

/** Fastest ways from the start edges of j.o to the 20 (or so) edges each has in j.d. Result per pair: seconds, metres, metres on expressways and ramps, metres of the way as the crow flies are known to the caller. */
function trips({ o, d }) {
  const { off, next, cost, turn, len, use, xway } = S,
    n = off.length - 1,
    T = new Float32Array(n),
    P = new Int32Array(n),
    stamp = new Uint32Array(n),
    done = new Uint32Array(n),
    hv = [],
    hk = [];
  let run = 0;
  const out = [];
  const push = (v, k) => {
    let i = hv.length;
    hv.push(v);
    hk.push(k);
    while (i) {
      const p = (i - 1) >> 1;
      if (hk[p] <= k) break;
      hv[i] = hv[p];
      hk[i] = hk[p];
      i = p;
    }
    hv[i] = v;
    hk[i] = k;
  };
  const pop = () => {
    const v = hv[0],
      lv = hv.pop(),
      lk = hk.pop(),
      m = hv.length;
    if (m) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= m) break;
        if (c + 1 < m && hk[c + 1] < hk[c]) c++;
        if (hk[c] >= lk) break;
        hv[i] = hv[c];
        hk[i] = hk[c];
        i = c;
      }
      hv[i] = lv;
      hk[i] = lk;
    }
    return v;
  };
  for (let q = 0; q < o.length; q++) {
    run++;
    hv.length = hk.length = 0;
    const goal = new Map();
    d[q].forEach((e, i) => (goal.get(e) || goal.set(e, []).get(e)).push(i));
    const res = d[q].map(() => null);
    let left = goal.size;
    for (const a of [o[q] * 2, o[q] * 2 + 1])
      if (use[a]) {
        T[a] = cost[a] / 2;
        P[a] = -1;
        stamp[a] = run;
        push(a, T[a]);
      }
    while (hv.length && left) {
      const v = pop();
      if (done[v] === run) continue;
      done[v] = run;
      const g = goal.get(v >> 1);
      if (g) {
        let m = 0,
          x = 0;
        for (let k = v; k >= 0; k = P[k]) {
          const l = len[k >> 1] * (k === v || P[k] < 0 ? 0.5 : 1);
          m += l;
          if (xway[k >> 1]) x += l;
        }
        for (const i of g) res[i] = [T[v], m, x];
        goal.delete(v >> 1);
        left--;
      }
      for (let k = off[v]; k < off[v + 1]; k++) {
        const w = next[k],
          t = T[v] + cost[w] + turn[k];
        if (done[w] !== run && (stamp[w] !== run || t < T[w])) {
          T[w] = t;
          P[w] = v;
          stamp[w] = run;
          push(w, t);
        }
      }
    }
    out.push(res);
  }
  return out;
}

/** Lane graph of a part of the network as the traffic system builds it: links between arcs at the nodes of this part, edges without lanes, faults of the lanes. */
function lanes({ edges, nodes, own, poly }) {
  LaneGraph.prototype.conflicts = (n) => {
    for (const c of n.conns) c.conf = [];
  };
  /* who gives way to whom takes two thirds of the time and has no part in the question who reaches what */ const N =
    [];
  for (const n of nodes) N[n.id] = n;
  const g = LaneGraph.from(netFromGraph({ edges, nodes: N }, poly)),
    mine = new Set(own),
    P = [],
    none = [],
    arc = (l) => l.e.id * 2 + (l.dir > 0 ? 0 : 1),
    no = new Set();
  for (const e of edges) {
    const q = g.edges.get(e.id);
    if ((e.lf > 0 || e.lb > 0) && !(q && (q.F.length || q.B.length)) && (mine.has(e.a) || !mine.has(e.b))) {
      if (!no.has(e.id)) {
        no.add(e.id);
        none.push(e.id, driveable({ ...e, ...(e.x || {}) }) ? 1 : 0);
      }
    }
  }
  for (const l of g.lanes) {
    if (!l.e || !l.B || !mine.has(l.B.id)) continue;
    for (const c of [...l.next, ...(l.merge?.next || [])]) {
      const q = c.e ? c : c.to;
      if (q?.e) P.push(arc(l), arc(q));
    }
  } // merge: the lane beside, which has to be joined before this one ends
  const v = validateLanes(g)
    .list.filter((q) => mine.has(q.node))
    .map((q) => ({ what: q.what, at: q.at, v: q.v ?? null }));
  return { P: Int32Array.from(P), none: Int32Array.from(none), v, lanes: g.lanes.length };
}
