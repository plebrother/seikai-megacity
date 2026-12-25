// The hillside escalator 半山自动扶梯: covered moving belts one after the other beside the stairs from the harbour district up to the villas, with a way out at every street.
// Uses the street edges marked x.esc = 1; without them the way with the most stairs that climbs 100 to 135 m is taken from the street graph.
import { ROADS as R } from '../../core/constants.js';
import { hashStr } from '../../core/rng.js';
const { min, max, abs, hypot, ceil, round, atan2 } = Math,
  r2 = (v) => round(v * 100) / 100,
  r3 = (v) => round(v * 1000) / 1000,
  WALK = new Set([R.STAIR, R.PEDESTRIAN]);
const len = (p) => {
  let l = 0;
  for (let i = 1; i < p.length; i++) l += hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
  return l;
};

export function hillEscalator(env, area) {
  const { A } = env,
    log = [],
    none = { items: [], clear: [], doors: [], nets: [] },
    G = new Map();
  for (const e of A.edges) {
    if (e.st !== 'G' || e.lvl || e.p.length < 2) continue;
    e.L = len(e.p);
    for (const [i, j] of [
      [e.a, e.b],
      [e.b, e.a],
    ]) {
      if (!G.has(i)) G.set(i, []);
      G.get(i).push({ e, to: j });
    }
  }
  const N = env.node;
  const marked = A.edges.filter((e) => e.x?.esc && e.L);
  let way = marked.length ? chains(marked, N) : null;
  const planned = !!way;
  if (!way && area.low && area.high) way = search(G, N, area, env);
  if (!way || way.length < 2) return none;
  if (N.get(way[0].from).y > N.get(way[way.length - 1].to).y)
    way = way
      .slice()
      .reverse()
      .map((w) => ({ e: w.e, from: w.to, to: w.from }));
  const items = [],
    clear = [],
    stats = {
      name: '半山自动扶梯',
      hill: 1,
      planned,
      lots: [],
      halls: [],
      spans: [],
      slopes: [],
      ends: [],
      units: [],
      len: r2(way.reduce((s, w) => s + w.e.L, 0)),
      rise: r2(N.get(way[way.length - 1].to).y - N.get(way[0].from).y),
      stairs: 0,
    };
  let sd = 1,
    k = 0;
  // straight stretches of the stairs between two streets
  for (let i = 0; i < way.length;) {
    const w = way[i];
    if (!fits(w.e)) {
      i++;
      continue;
    }
    let pts = [],
      j = i;
    const trim = (v, end) => (v.e.a === (end ? v.to : v.from) ? v.e.ta : v.e.tb) || 0,
      t0 = trim(w, 0);
    let t1 = 0;
    for (; j < way.length && fits(way[j].e) && way[j].e.w === w.e.w; j++) {
      const v = way[j],
        p = v.e.a === v.from ? v.e.p : v.e.p.slice().reverse();
      pts.push(...(pts.length ? p.slice(1) : p));
      t1 = trim(v, 1);
      if (deg(N.get(v.to)) > 2 || way[j + 1]?.from !== v.to) {
        j++;
        break;
      }
    }
    i = j;
    if (pts[0][1] > pts[pts.length - 1][1]) continue;
    sd = -sd;
    k = cutUnits(env, pts, w.e, sd, items, clear, stats, k, t0, t1);
  }
  stats.count = items.length;
  log.push(
    `半山自动扶梯: ${items.length} units on ${stats.len} m of way, ${stats.rise} m up, ${planned ? 'marked by the street plan' : 'way chosen from the street graph'}`,
  );
  return { items, clear, doors: [], nets: items.length ? [stats] : [], note: log };
}
const deg = (n) => n.arms.length,
  fits = (e) =>
    (WALK.has(e.cls) && e.w >= 2.8 && e.w < 14) ||
    !!(e.x?.esc && e.w >= 2.8 && (e.cls === R.LANE || e.cls === R.ALLEY));
/** Units of 24 to 60 m on a straight piece of street, the belt on side sd, with 3 m of landing between them. */
function cutUnits(env, pts, e, sd, items, clear, stats, k, t0, t1) {
  const S = [0];
  for (let i = 1; i < pts.length; i++) S.push(S[i - 1] + hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]));
  const L = S[S.length - 1],
    at = (s) => {
      let i = 1;
      while (i < pts.length - 1 && S[i] < s) i++;
      const t = (s - S[i - 1]) / (S[i] - S[i - 1] || 1),
        a = pts[i - 1],
        b = pts[i];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    };
  const s0 = max(2.4, t0 + 1.4),
    s1 = L - max(2.4, t1 + 1.4);
  if (s1 - s0 < 12) return k;
  const n = max(1, ceil((s1 - s0 + 3) / 52)),
    one = (s1 - s0 - 3 * (n - 1)) / n,
    h = 0.66,
    half = e.w / 2,
    off = half < 1.8 ? half - 0.17 - h : half - 0.45 - h;
  for (let u = 0; u < n; u++) {
    const side = n > 1 && u % 2 ? -sd : sd;
    let a = s0 + u * (one + 3),
      b = a + one;
    const seg = [[a, b]]; // cut again where the street bends away or bulges
    for (let guard = 0; guard < 12 && seg.length; guard++) {
      const [p, q] = seg.shift(),
        A = at(p),
        B = at(q),
        l = hypot(B[0] - A[0], B[2] - A[2]);
      if (l < 11) continue;
      const hx = (B[0] - A[0]) / l,
        hz = (B[2] - A[2]) / l;
      let bend = 0,
        dev = 0,
        low = 0,
        mid = (p + q) / 2;
      const m = ceil(l / 1.5),
        g = [];
      for (let i = 0; i <= m; i++) {
        const c = at(p + ((q - p) * i) / m),
          t = (c[0] - A[0]) * hx + (c[2] - A[2]) * hz,
          o = (c[0] - A[0]) * -hz + (c[2] - A[2]) * hx,
          y = A[1] + ((B[1] - A[1]) * t) / l;
        if (abs(o) > bend) {
          bend = abs(o);
          if (bend > 0.14) mid = p + ((q - p) * i) / m;
        }
        dev = max(dev, c[1] - y);
        low = max(low, y - c[1]);
        g.push(c[1]);
      }
      if ((bend > 0.14 || dev > 0.9 || low > 2.2) && l > 25) {
        const c = max(p + 11.5, min(q - 11.5, mid));
        seg.unshift([p, c - 1.5], [c + 1.5, q]);
        continue;
      }
      if (bend > 0.3 || B[1] - A[1] < 0.8 || (B[1] - A[1]) / (l - 2.3) > 0.62) continue;
      const lift = dev + 0.03,
        ox = hz * side * off,
        oz = -hx * side * off,
        P = [
          [A[0] + ox, A[1] + lift, A[2] + oz],
          [B[0] + ox, B[1] + lift, B[2] + oz],
        ],
        rw = half + off + h - 0.1,
        x = (P[0][0] + P[1][0]) / 2,
        z = (P[0][2] + P[1][2]) / 2;
      const G = [];
      for (let i = 0; i <= 8; i++) G.push(r2(at(p + ((q - p) * i) / 8)[1]));
      items.push({
        k: 'u',
        x: r2(x),
        z: r2(z),
        p: P.map((c) => c.map(r3)),
        w: 2 * h,
        d: 1,
        sd: side,
        rw: r2(min(rw, 3.4)),
        g: G,
        s: (hashStr('esc') + k * 977) & 0xffffff,
      });
      stats.units.push([r2(l), r2(B[1] - A[1])]);
      clear.push({
        x: r2((A[0] + B[0]) / 2),
        z: r2((A[2] + B[2]) / 2),
        yaw: r3(atan2(hx, hz)),
        w: r2(e.w + 0.4),
        d: r2(l + 1),
        y0: r2(min(A[1], B[1]) - 0.5),
        y1: r2(max(A[1], B[1]) + 3.6),
      });
      k++;
    }
  }
  return k;
}
/** All marked stretches one above the other: a street that crosses the escalator way may cut it into pieces that hang together only over its sidewalk. Every piece goes uphill;
 *  pieces of fewer than 25 m, and pieces that start below the top of the last one or more than 150 m beside it, are left out. */
function chains(E, N) {
  const at = new Map(),
    seen = new Set(),
    C = [];
  for (const e of E) for (const i of [e.a, e.b]) at.set(i, [...(at.get(i) || []), e]);
  for (const e of E) {
    if (seen.has(e)) continue;
    const Q = [e],
      c = [];
    seen.add(e);
    while (Q.length) {
      const q = Q.pop();
      c.push(q);
      for (const i of [q.a, q.b])
        for (const o of at.get(i))
          if (!seen.has(o)) {
            seen.add(o);
            Q.push(o);
          }
    }
    let w = chainOf(c, N);
    if (N.get(w[0].from).y > N.get(w[w.length - 1].to).y)
      w = w
        .slice()
        .reverse()
        .map((v) => ({ e: v.e, from: v.to, to: v.from }));
    C.push({ w, L: w.reduce((a, v) => a + v.e.L, 0), a: N.get(w[0].from), b: N.get(w[w.length - 1].to) });
  }
  C.sort((p, q) => q.L - p.L);
  const out = [C[0]];
  for (;;) {
    let k = -1,
      up = false;
    for (const [i, c] of C.entries()) {
      if (out.includes(c) || c.L < 25) continue;
      const t = out[out.length - 1].b,
        f = out[0].a;
      if (c.a.y > t.y - 3 && hypot(c.a.x - t.x, c.a.z - t.z) < 150) {
        k = i;
        up = true;
        break;
      }
      if (c.b.y < f.y + 3 && hypot(c.b.x - f.x, c.b.z - f.z) < 150) {
        k = i;
        break;
      }
    }
    if (k < 0) break;
    if (up) out.push(C[k]);
    else out.unshift(C[k]);
  }
  return out.flatMap((c) => c.w);
}
/** Marked edges in walking order. */
function chainOf(E, N) {
  const at = new Map();
  for (const e of E) for (const i of [e.a, e.b]) at.set(i, [...(at.get(i) || []), e]);
  let start = null;
  for (const [i, l] of at) if (l.length === 1 && (start === null || N.get(i).y < N.get(start).y)) start = i;
  if (start === null) start = E[0].a;
  const out = [],
    used = new Set();
  let u = start;
  for (;;) {
    const e = (at.get(u) || []).find((q) => !used.has(q));
    if (!e) break;
    used.add(e);
    const v = e.a === u ? e.b : e.a;
    out.push({ e, from: u, to: v });
    u = v;
  }
  return out;
}
/** Way from low to high ground with as many stairs as possible. */
function search(G, N, area, env) {
  const [lx, lz, lr] = area.low,
    [hx, hz, hr] = area.high,
    cost = (e) =>
      e.L * (WALK.has(e.cls) ? 0.35 : e.cls === R.LANE || e.cls === R.ALLEY ? 1.3 : e.cls <= R.AVENUE ? 2.6 : 1.5);
  let best = null;
  const ids = [...G.keys()].sort((a, b) => a - b),
    near = (n, x, z, r) => hypot(n.x - x, n.z - z) < r,
    S = ids.filter((i) => {
      const n = N.get(i);
      return near(n, lx, lz, lr * 1.25) && n.y < 45 && G.get(i).some((q) => q.e.cls >= R.TRUNK && q.e.cls <= R.STREET);
    }),
    step = max(1, ceil(S.length / 90));
  void env;
  for (let q = 0; q < S.length; q += step) {
    const D = new Map([[S[q], 0]]),
      P = new Map(),
      W = new Map([[S[q], 0]]),
      H = [[0, S[q]]],
      done = new Set(),
      y0 = N.get(S[q]).y;
    while (H.length) {
      let m = 0;
      for (let i = 1; i < H.length; i++) if (H[i][0] < H[m][0]) m = i;
      const [d, u] = H.splice(m, 1)[0];
      if (done.has(u)) continue;
      done.add(u);
      const n = N.get(u),
        rise = n.y - y0,
        l = W.get(u);
      if (rise > 90 && rise < 145 && l > 420 && near(n, hx, hz, hr * 1.35)) {
        let st = 0;
        for (let v = u; P.has(v); v = P.get(v).from) if (WALK.has(P.get(v).e.cls)) st += P.get(v).e.L;
        const s = st - abs(l - 800) * 0.12 - (l - st) * 0.35;
        if (!best || s > best.s) {
          const way = [];
          for (let v = u; P.has(v); v = P.get(v).from) way.push(P.get(v));
          best = { s, way: way.reverse(), st };
        }
      }
      if (d > 700 || l > 1300) continue;
      for (const { e, to } of G.get(u) || []) {
        const c = d + cost(e);
        if (c < (D.get(to) ?? 1e9)) {
          D.set(to, c);
          W.set(to, l + e.L);
          P.set(to, { e, from: u, to });
          H.push([c, to]);
        }
      }
    }
  }
  return best?.way;
}
