// Longitudinal profiles of the main roads: first heights for the whole network that respect every limit (grade, water, tunnels, fixed places), then every road
// between two junctions gets constant grades with vertical curves. Junctions lie level.
import { ROADS as R } from '../../core/constants.js';
import { Relax } from './relax.mjs';

/** Design grade by class. Stage 50 allows a little more, the class table more again. */
export const GRADE = {
  [R.TRUNK]: 0.046,
  [R.BOULEVARD]: 0.046,
  [R.AVENUE]: 0.055,
  [R.COLLECTOR]: 0.064,
  [R.MOUNTAIN]: 0.08,
  [R.INDUSTRIAL]: 0.04,
  [R.SERVICE]: 0.06,
  [R.STREET]: 0.08,
};
/** Radius of crests and sags, metres (roads.md: 60, 50 and 40 km/h). */
const VR = {
  [R.TRUNK]: [1400, 1000],
  [R.BOULEVARD]: [800, 700],
  [R.AVENUE]: [800, 700],
  [R.INDUSTRIAL]: [450, 450],
  [R.COLLECTOR]: [450, 450],
  [R.MOUNTAIN]: [300, 300],
};

/** Depth of the level area at a junction seen from one arm: half the widest road that meets it from the side, and its corner. */
function level(g, v, e) {
  let m = 0;
  for (const i of v.edges) {
    const f = g.edges[i];
    if (f !== e && f.lvl === 0) m = Math.max(m, f.w / 2 + Math.max(f.swL, f.swR));
  }
  return Math.min(m + 9, 30);
}

/** Makes solved heights keep every grade limit exactly: the mean of the lowest and the highest function with these limits through them, lifted over the lower bounds and kept below the upper ones.
 *  Each of the four is one shortest path search over the samples with the allowed height difference as length. */
function project(rx, y) {
  const n = y.length,
    m = rx.A.length,
    head = new Int32Array(n + 1),
    to = new Int32Array(2 * m),
    len = new Float64Array(2 * m);
  for (let e = 0; e < m; e++) {
    head[rx.A[e] + 1]++;
    head[rx.B[e] + 1]++;
  }
  for (let i = 0; i < n; i++) head[i + 1] += head[i];
  const at = head.slice();
  for (let e = 0; e < m; e++) {
    const a = rx.A[e],
      b = rx.B[e],
      l = rx.G[e] * rx.D[e] * 0.985;
    to[at[a]] = b;
    len[at[a]++] = l;
    to[at[b]] = a;
    len[at[b]++] = l;
  }
  const low = (v) => {
      const d = Float64Array.from(v),
        hp = Array.from({ length: n }, (_, i) => i)
          .filter((i) => d[i] < 1e8)
          .sort((a, b) => d[a] - d[b]),
        key = hp.map((i) => d[i]);
      let hn = hp.length; // lowest function: d[i] = min over j of v[j] + way(i, j)
      const push = (i, f) => {
          let k = hn++;
          while (k) {
            const p = (k - 1) >> 1;
            if (key[p] <= f) break;
            hp[k] = hp[p];
            key[k] = key[p];
            k = p;
          }
          hp[k] = i;
          key[k] = f;
        },
        pop = () => {
          const r = hp[0],
            rk = key[0],
            i = hp[--hn],
            f = key[hn];
          let k = 0;
          for (;;) {
            let c = 2 * k + 1;
            if (c >= hn) break;
            if (c + 1 < hn && key[c + 1] < key[c]) c++;
            if (key[c] >= f) break;
            hp[k] = hp[c];
            key[k] = key[c];
            k = c;
          }
          hp[k] = i;
          key[k] = f;
          return [r, rk];
        };
      while (hn) {
        const [i, f] = pop();
        if (f > d[i]) continue;
        for (let k = head[i]; k < head[i + 1]; k++) {
          const j = to[k],
            g = f + len[k];
          if (g < d[j] - 1e-9) {
            d[j] = g;
            push(j, g);
          }
        }
      }
      return d;
    },
    high = (v) => low(v.map((q) => -q)).map((q) => -q);
  const a = low(y),
    b = high(y),
    lo = high(Float64Array.from(y, (q, i) => (rx.fx[i] ? q : rx.lo[i]))),
    hi = low(Float64Array.from(y, (q, i) => (rx.fx[i] ? q : rx.hi[i])));
  return y.map((_, i) => Math.min(hi[i], Math.max(lo[i], (a[i] + b[i]) / 2)));
}
/** Fills the heights of the edges with use(e) (ground network and tunnels) of g. env: use(e), ground(x, z) smoothed natural height, bound(x, z, e) -> { lo, hi } or null, free(e) = the ground does
 *  not matter (tunnel, its ramps), fix(node) = height stays, low(e) = metres the road lies below the ground on average, gmax(e). Returns { over, steep, samples }. */
export function profiles(g, env, { step = 18, it = 240 } = {}) {
  const rx = new Relax(),
    ni = new Map(),
    live = (v) => v.edges.map((i) => g.edges[i]).filter((e) => !e.dead && env.use(e)),
    chains = [],
    seen = new Set();
  // roads from junction to junction: places where only two edges meet lie inside
  for (const v of g.nodes) {
    const A = live(v);
    if (A.length === 2 && !env.fix(v)) continue;
    for (const e0 of A) {
      if (seen.has(e0)) continue;
      const C = { a: v, E: [] };
      let e = e0,
        n = v;
      for (;;) {
        seen.add(e);
        const fwd = e.a === n.id;
        C.E.push({ e, fwd });
        n = g.nodes[fwd ? e.b : e.a];
        const B = live(n);
        if (B.length !== 2 || env.fix(n)) break;
        const f = B[0] === e ? B[1] : B[0];
        if (seen.has(f)) break;
        e = f;
      }
      C.b = n;
      chains.push(C);
    }
  }
  const node = (v) => {
    let k = ni.get(v.id);
    if (k === undefined) {
      const b = env.bound(v.x, v.z, null) || {},
        y = env.ground(v.x, v.z);
      k = env.fix(v) ? rx.add(v.y, { fix: true }) : rx.add(Math.max(y, b.lo ?? -1e9), { w: 0.12, ...b });
      ni.set(v.id, k);
    }
    return k;
  };
  for (const C of chains) {
    const p = [],
      own = [],
      s = [0];
    for (const q of C.E) {
      const w = q.fwd ? q.e.pts : q.e.pts.slice().reverse();
      q.i0 = Math.max(0, p.length - 1);
      w.forEach((c, i) => {
        if (i || !p.length) {
          p.push(c);
          own.push(q.e);
        }
      });
    }
    for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]));
    const L = s[s.length - 1],
      end = (v, e) => (live(v).length > 2 ? level(g, v, e) : 5);
    let ta = end(C.a, C.E[0].e),
      tb = end(C.b, C.E[C.E.length - 1].e);
    if (ta + tb > L * 0.45) {
      const f = (L * 0.45) / (ta + tb);
      ta *= f;
      tb *= f;
    }
    const n = Math.max(1, Math.round((L - ta - tb) / step)),
      S = [],
      I = [],
      Lo = [],
      span = new Map();
    let i = 1;
    for (let k = 0; k <= n; k++) {
      const d = ta + ((L - ta - tb) * k) / n;
      S.push(d);
      while (i < s.length - 1 && s[i] < d) i++;
      const e = own[i],
        G = env.gmax?.(e) ?? GRADE[e.cls] ?? 0.06;
      if (!k || k === n) {
        I.push(node(k ? C.b : C.a));
        Lo.push(-1e9);
      } else {
        const t = (d - s[i - 1]) / (s[i] - s[i - 1] || 1),
          x = p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t,
          z = p[i - 1][2] + (p[i][2] - p[i - 1][2]) * t,
          b = env.bound(x, z, e) || {};
        let y = env.ground(x, z) - (env.low?.(e) || 0),
          w = 0.045;
        if (env.free(e)) {
          let q = span.get(e);
          if (!q) {
            const A = g.nodes[e.a],
              B = g.nodes[e.b],
              fw = C.E.find((c) => c.e === e).fwd,
              [u, v] = fw ? [A, B] : [B, A];
            span.set(e, (q = { d, u: env.ground(u.x, u.z), v: env.ground(v.x, v.z), l: g.length(e) }));
          }
          y = q.u + (q.v - q.u) * Math.min(1, (d - q.d) / q.l);
          if (b.hi !== undefined) y = Math.min(y, b.hi);
          w = 0.004;
        } else if (b.lo !== undefined && b.lo > y) {
          y = b.lo;
          w = 0.02;
        }
        I.push(rx.add(y, { w, ...b }));
        Lo.push(b.lo ?? -1e9);
      }
      if (k)
        rx.link(
          I[k - 1],
          I[k],
          d - S[k - 1],
          n > 3 && (k === 1 ? live(C.a).length > 2 : k === n && live(C.b).length > 2) ? G * 0.55 : G,
        );
    }
    Object.assign(C, { p, s, L, ta, tb, S, I, Lo, cls: Math.min(...C.E.map((q) => q.e.cls)) });
  }
  // the curves cut corners: where that costs height over water the bound goes up by as much and everything is solved once more
  const solve = () => {
    const r = rx.solve(it, 0.55);
    return { y: project(rx, r.y), over: r.over };
  };
  let { y, over } = solve(),
    low = 0;
  for (let k = 0; k < 2; k++) {
    low = 0;
    for (const C of chains) {
      if (!C.Lo.some((v) => v > -1e8)) continue;
      const f = curve(
        C,
        C.I.map((i) => y[i]),
        VR[C.cls] || [450, 450],
      );
      C.S.forEach((s, i) => {
        const d = C.Lo[i] - f(s);
        if (d > 0.04) {
          low = Math.max(low, d);
          if (!k) rx.lo[C.I[i]] = Math.max(rx.lo[C.I[i]], C.Lo[i] + d * 1.3 + 0.05);
        }
      });
    }
    if (!k && low) ({ y, over } = solve());
    else break;
  }
  for (const [id, k] of ni) g.nodes[id].y = y[k];
  let steep = 0;
  for (const C of chains) {
    const f = curve(
      C,
      C.I.map((k) => y[k]),
      VR[C.cls] || [450, 450],
    );
    for (const { e, fwd, i0 } of C.E) {
      const n = e.pts.length,
        G = env.gmax?.(e) ?? GRADE[e.cls] ?? 0.06;
      e.pts.forEach((p, i) => {
        p[1] = f(C.s[i0 + (fwd ? i : n - 1 - i)]);
      });
      let m = 0;
      for (let i = 1; i < n; i++) {
        const d = C.s[i0 + i] - C.s[i0 + i - 1];
        if (d > 4) m = Math.max(m, Math.abs(f(C.s[i0 + i]) - f(C.s[i0 + i - 1])) / d);
      }
      if (m > G * 1.12) steep++;
      g.nodes[e.a].y = e.pts[0][1];
      g.nodes[e.b].y = e.pts[n - 1][1];
    }
  }
  for (const [id, k] of ni) g.nodes[id].y = y[k];
  return { over, steep, low: +low.toFixed(2), samples: y.length, chains: chains.length };
}
/** Height as a function of the distance along one road: grades of at least ~90 m between points of the solved heights, vertical curves where they meet. */
function curve({ S, L, ta, tb, Lo }, Y, [rc, rs]) {
  const n = S.length - 1,
    keep = [0, n],
    gap = Math.min(90, (L - ta - tb) / 3),
    lin = (i, j, k) => Y[i] + ((Y[j] - Y[i]) * (S[k] - S[i])) / (S[j] - S[i] || 1);
  for (let guard = 0; guard < 400; guard++) {
    let w = -1,
      wd = 0;
    for (let q = 1; q < keep.length; q++) {
      const i = keep[q - 1],
        j = keep[q];
      for (let k = i + 1; k < j; k++) {
        const d = Y[k] - lin(i, j, k),
          t = d > 0 && Lo[k] > -1e8 ? d * 6 : Math.abs(d);
        if (t > wd && t > 0.45 && S[k] - S[i] >= gap * 0.6 && S[j] - S[k] >= gap * 0.6) {
          wd = t;
          w = k;
        }
      }
    }
    if (w < 0) break;
    keep.push(w);
    keep.sort((a, b) => a - b);
  }
  // the level ends count as grades of their own, a curve may use most of them
  const m = keep.length,
    V = keep.map((k, i) => {
      const s = S[k],
        h = Y[k],
        a = keep[i - 1],
        b = keep[i + 1],
        g0 = i ? (h - Y[a]) / (s - S[a] || 1) : 0,
        g1 = i < m - 1 ? (Y[b] - h) / (S[b] - s || 1) : 0;
      return {
        s,
        h,
        g0,
        g1,
        l: Math.min(
          Math.abs(g1 - g0) * (g1 < g0 ? rc : rs),
          2 * Math.min(i ? (s - S[a]) * 0.48 : ta * 0.8, i < m - 1 ? (S[b] - s) * 0.48 : tb * 0.8),
        ),
      };
    });
  return (s) => {
    let i = 0;
    while (i < m - 1 && s > (V[i].s + V[i + 1].s) / 2) i++;
    const v = V[i],
      u = s - v.s,
      h = v.l / 2;
    if (Math.abs(u) < h) return v.h - v.g0 * h + v.g0 * (u + h) + ((v.g1 - v.g0) * (u + h) ** 2) / (4 * h);
    return v.h + (u < 0 ? v.g0 : v.g1) * u;
  };
}
