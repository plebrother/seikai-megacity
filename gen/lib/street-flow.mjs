// One-way streets that work: every street can be reached from the main roads and left towards them again, and a street keeps its rule from one junction to the next.
import { ROADS as R } from '../../core/constants.js';
const WALK = new Set(['arcade', 'mall', 'market', 'yokocho', 'greenway', 'promenade']); // streets for people on foot, whatever their lanes say
/** A road of the ground network that cars use. */
export const carWay = (e) =>
  !e.dead &&
  e.cls >= R.TRUNK &&
  e.cls !== R.PEDESTRIAN &&
  e.cls !== R.STAIR &&
  (e.lf > 0 || e.lb > 0) &&
  e.w >= 2.7 &&
  !WALK.has(e.x?.kind);
/** Turns one-way streets into two-way ones where a car could not get in or out (dead ends, loops cut open by the cleaning of the network) and where the rule would change between
 *  two junctions. A street is opened over its whole length, from junction to junction. minW: least width of such a street (0 = keep). Expressways, ramps and the feet of ramps are
 *  left alone: their traffic goes on over the expressway. Returns the number of pieces changed. */
export function openOneWays(g, minW = 0) {
  const N = g.nodes.length,
    E = g.edges.filter(carWay),
    out = Array.from({ length: N }, () => []),
    inn = Array.from({ length: N }, () => []),
    arms = Array.from({ length: N }, () => []);
  let changed = 0;
  for (const e of E) {
    arms[e.a].push(e);
    arms[e.b].push(e);
    if (e.lf > 0) {
      out[e.a].push(e.b);
      inn[e.b].push(e.a);
    }
    if (e.lb > 0) {
      out[e.b].push(e.a);
      inn[e.a].push(e.b);
    }
  }
  const one = (e) => e.lf > 0 !== e.lb > 0 && e.cls >= R.COLLECTOR && !e.x?.foot,
    open = (e) => {
      if (!one(e)) return 0;
      const [u, v] = e.lf > 0 ? [e.a, e.b] : [e.b, e.a];
      e.lf = e.lb = 1;
      e.w = Math.max(e.w, minW);
      out[v].push(u);
      inn[u].push(v);
      return 1;
    };
  // streets from junction to junction: pieces that meet at a place with no third street for cars
  const run = new Map();
  for (const s of E) {
    if (run.has(s.id) || !one(s)) continue;
    const l = [s];
    run.set(s.id, l);
    let same = true;
    for (const start of [s.a, s.b]) {
      let v = start,
        e = s,
        on = s.lf > 0 ? s.b === v : s.a === v;
      /* on: the traffic of the piece leaves it here */ for (;;) {
        if (arms[v].length !== 2) break;
        const f = arms[v][0] === e ? arms[v][1] : arms[v][0];
        if (f === e || run.has(f.id) || f.x?.foot) break;
        if (!one(f)) {
          same = false;
          break;
        }
        const into = f.lf > 0 ? f.a === v : f.b === v;
        if (into !== on) same = false;
        run.set(f.id, l);
        l.push(f);
        e = f;
        v = f.a === v ? f.b : f.a;
      }
    }
    l.same = same;
  }
  for (const l of new Set(run.values())) if (!l.same) for (const e of l) changed += open(e);
  const up = new Int32Array(N).map((_, i) => i),
    find = (i) => {
      while (up[i] !== i) i = up[i] = up[up[i]];
      return i;
    },
    best = new Map();
  for (const e of E) up[find(e.a)] = find(e.b);
  for (const e of E)
    if (e.lf > 0 && e.lb > 0) {
      const c = find(e.a),
        b = best.get(c);
      if (!b || e.cls < b.cls || (e.cls === b.cls && e.id < b.id)) best.set(c, e);
    } // every separate network starts from its largest two-way road
  const reach = (A) => {
    const s = new Uint8Array(N),
      q = [];
    for (const e of best.values())
      for (const v of [e.a, e.b])
        if (!s[v]) {
          s[v] = 1;
          q.push(v);
        }
    while (q.length)
      for (const w of A[q.pop()])
        if (!s[w]) {
          s[w] = 1;
          q.push(w);
        }
    return s;
  };
  for (let k = 0; k < 12; k++) {
    const f = reach(out),
      b = reach(inn);
    let n = 0;
    for (const e of E) {
      if (!one(e)) continue;
      const [u, v] = e.lf > 0 ? [e.a, e.b] : [e.b, e.a];
      if (f[u] && b[v]) continue;
      for (const q of run.get(e.id) || [e]) n += open(q);
    }
    changed += n;
    if (!n) break;
  }
  return changed;
}
/** Every group of ordinary streets can be reached without a lane in which two cars cannot pass each other: where a group (min metres of streets or more) hangs only on such lanes, the shortest
 *  way over them to the next group is widened to w metres. The traffic system leaves narrow lanes with bends out, so without this it would never come to the streets behind them. Returns { groups, km }. */
export function widenAccess(g, w = 5, min = 300) {
  const E = g.edges.filter(carWay),
    slim = (e) => e.lf > 0 && e.lb > 0 && e.w < w - 0.01 && e.cls >= R.STREET && !e.x?.foot,
    len = (e) => g.length(e),
    n = g.nodes.length;
  const up = new Int32Array(n).map((_, i) => i),
    find = (i) => {
      while (up[i] !== i) i = up[i] = up[up[i]];
      return i;
    },
    size = new Float64Array(n);
  for (const e of E) if (!slim(e)) up[find(e.a)] = find(e.b);
  for (const e of E) if (!slim(e)) size[find(e.a)] += len(e);
  // the way from the nearest large group to every node: narrow lanes cost their length, short pieces of wide street in between cost nothing
  const D = new Float64Array(n).fill(Infinity),
    from = new Int32Array(n).fill(-1),
    via = new Int32Array(n).fill(-1),
    arms = new Map(),
    hv = [],
    hk = [];
  const part = E.filter((e) => slim(e) || size[find(e.a)] < min);
  for (const e of part) for (const v of [e.a, e.b]) (arms.get(v) || arms.set(v, []).get(v)).push(e);
  const push = (v, x) => {
      let i = hv.length;
      hv.push(v);
      hk.push(x);
      while (i) {
        const q = (i - 1) >> 1;
        if (hk[q] <= x) break;
        hv[i] = hv[q];
        hk[i] = hk[q];
        i = q;
      }
      hv[i] = v;
      hk[i] = x;
    },
    pop = () => {
      const v = hv[0],
        x = hk[0],
        lv = hv.pop(),
        lk = hk.pop(),
        m = hv.length;
      if (m) {
        let i = 0;
        for (;;) {
          let q = 2 * i + 1;
          if (q >= m) break;
          if (q + 1 < m && hk[q + 1] < hk[q]) q++;
          if (hk[q] >= lk) break;
          hv[i] = hv[q];
          hk[i] = hk[q];
          i = q;
        }
        hv[i] = lv;
        hk[i] = lk;
      }
      return [v, x];
    };
  for (const v of arms.keys())
    if (size[find(v)] >= min) {
      D[v] = 0;
      from[v] = find(v);
      push(v, 0);
    }
  while (hv.length) {
    const [v, x] = pop();
    if (x > D[v]) continue;
    for (const e of arms.get(v)) {
      const u = e.a === v ? e.b : e.a,
        y = x + (slim(e) ? len(e) : 0);
      if (y < D[u] - 1e-6) {
        D[u] = y;
        from[u] = from[v];
        via[u] = e.id;
        push(u, y);
      }
    }
  }
  const C = part
    .filter((e) => from[e.a] >= 0 && from[e.b] >= 0 && from[e.a] !== from[e.b])
    .map((e) => ({ e, c: D[e.a] + D[e.b] + (slim(e) ? len(e) : 0), a: from[e.a], b: from[e.b] }))
    .sort((p, q) => p.c - q.c || p.e.id - q.e.id);
  let groups = 0,
    m = 0;
  const wide = (e) => {
    if (slim(e)) {
      m += len(e);
      e.w = w;
      if (e.cls === R.ALLEY) e.cls = R.LANE;
    }
  };
  for (const q of C) {
    const a = find(q.a),
      b = find(q.b);
    if (a === b) continue;
    up[a] = b;
    groups++;
    wide(q.e);
    for (let v of [q.e.a, q.e.b])
      while (via[v] >= 0) {
        const e = g.edges[via[v]];
        wide(e);
        v = e.a === v ? e.b : e.a;
      }
  }
  return { groups, km: Math.round(m / 100) / 10 };
}
