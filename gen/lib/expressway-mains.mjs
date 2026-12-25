// Centre lines and long profiles of the expressway routes. A route carries both carriageways at the same height, `off` metres left and right of its centre line.
import { ROADS as R, roadWidth } from '../../core/constants.js';
import { segInt, resample } from '../../core/geo.js';
import { alignment } from '../../plan/expressways.js';
import { bridgeDeck, MAIN_BRIDGE } from '../../plan/landmarks.js';
import { solveProfile } from './expressway-profile.mjs';
import { HWY } from './expressway-env.mjs';
export const STEP = 12.5,
  GAP = 3.2,
  EDGE = 23990; // distance of the profile points, clear strip between the carriageways, end of the map
export class Route {
  constructor(def) {
    this.def = def;
    this.id = def.id;
    this.zh = def.zh;
    this.closed = def.closed;
    this.lanes = def.lanes;
    this.w = roadWidth(R.EXPRESSWAY, def.lanes, 0, 0);
    this.off = this.w / 2 + GAP / 2;
    let c = alignment(def.pi, def.closed, STEP);
    const inside = (p) => Math.abs(p[0]) <= EDGE && Math.abs(p[1]) <= EDGE;
    if (def.ends.includes('edge')) {
      let a = 0,
        b = c.length - 1;
      while (!inside(c[a])) a++;
      while (!inside(c[b])) b--;
      const clip = (p, q) => {
          let t = 1;
          for (const k of [0, 1])
            if (Math.abs(q[k]) > EDGE) t = Math.min(t, (Math.sign(q[k]) * EDGE - p[k]) / (q[k] - p[k]));
          return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
        },
        h = a ? clip(c[a], c[a - 1]) : null,
        e = b < c.length - 1 ? clip(c[b], c[b + 1]) : null;
      c = c.slice(a, b + 1);
      const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (h) {
        if (far(h, c[0]) < 4) c[0] = h;
        else c.unshift(h);
      }
      if (e) {
        if (far(e, c[c.length - 1]) < 4) c[c.length - 1] = e;
        else c.push(e);
      }
    }
    this.set(c);
  }
  set(c) {
    this.C = c;
    this.S = [0];
    for (let i = 1; i < c.length; i++)
      this.S.push(this.S[i - 1] + Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]));
    this.n = c.length;
    this.L = this.S[this.n - 1];
    this.y = new Float64Array(this.n);
    this.box = [
      Math.min(...c.map((p) => p[0])) - 40,
      Math.min(...c.map((p) => p[1])) - 40,
      Math.max(...c.map((p) => p[0])) + 40,
      Math.max(...c.map((p) => p[1])) + 40,
    ];
  }
  /** Swings the line sideways: [{ a, b, d }] = d metres to the left between stations a and b, eased in and out over `ease` metres before and after. */
  jog(list, ease = 300) {
    if (!list.length) return;
    const f = (s) =>
        list.reduce((o, j) => {
          const t = s < j.a ? (s - j.a + ease) / ease : s > j.b ? (j.b + ease - s) / ease : 1;
          return t <= 0 ? o : o + j.d * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, t)));
        }, 0),
      c = this.C.map((p, i) => {
        const [dx, dz] = this.tan(i),
          d = f(this.S[i]);
        return [p[0] + dz * d, p[1] - dx * d];
      });
    this.set(resample(c, STEP));
  }
  wrap(s) {
    return this.closed ? ((s % this.L) + this.L) % this.L : Math.max(0, Math.min(this.L, s));
  }
  idx(s) {
    s = this.wrap(s);
    let a = 0,
      b = this.n - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (this.S[m] <= s) a = m;
      else b = m;
    }
    return [a, (s - this.S[a]) / (this.S[a + 1] - this.S[a] || 1)];
  }
  /** tangent at a vertex */
  tan(i) {
    const n = this.n,
      a = this.closed ? this.C[(i - 1 + n - 1) % (n - 1)] : this.C[Math.max(0, i - 1)],
      b = this.closed ? this.C[(i + 1) % (n - 1)] : this.C[Math.min(n - 1, i + 1)],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  }
  /** centre line at station s: { x, z, dx, dz, y } */
  at(s) {
    const [i, t] = this.idx(s),
      a = this.C[i],
      b = this.C[i + 1],
      u = this.tan(i),
      v = this.tan(i + 1);
    let dx = u[0] + (v[0] - u[0]) * t,
      dz = u[1] + (v[1] - u[1]) * t;
    const l = Math.hypot(dx, dz) || 1;
    return {
      x: a[0] + (b[0] - a[0]) * t,
      z: a[1] + (b[1] - a[1]) * t,
      dx: dx / l,
      dz: dz / l,
      y: this.y[i] + (this.y[i + 1] - this.y[i]) * t,
    };
  }
  /** Point of a carriageway: dir 1 runs with the stations (left of the centre), -1 against them. d: metres to the left of its axis in its own heading. */
  car(s, dir, d = 0) {
    const q = this.at(s),
      o = this.off + d;
    return { x: q.x + q.dz * o * dir, z: q.z - q.dx * o * dir, dx: q.dx * dir, dz: q.dz * dir, y: q.y };
  }
  /** lanes and width of one carriageway at station s; narrow: [[s0, s1, lanes]] stretches with fewer lanes */
  lanesAt(s) {
    for (const [a, b, l] of this.narrow || []) if (s >= a - 1e-6 && s <= b + 1e-6) return l;
    return this.lanes;
  }
  wAt(s) {
    return roadWidth(R.EXPRESSWAY, this.lanesAt(s), 0, 0);
  }
  /** nearest station to (x, z): { s, d } */
  near(x, z) {
    let b = { d: 1e9, s: 0 };
    for (let i = 1; i < this.n; i++) {
      const p = this.C[i - 1],
        q = this.C[i];
      if (Math.abs(p[0] - x) > b.d + 20 || Math.abs(p[1] - z) > b.d + 20) continue;
      const dx = q[0] - p[0],
        dz = q[1] - p[1],
        l = dx * dx + dz * dz || 1,
        t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / l)),
        d = Math.hypot(x - p[0] - dx * t, z - p[1] - dz * t);
      if (d < b.d) b = { d, s: this.S[i - 1] + (this.S[i] - this.S[i - 1]) * t };
    }
    return b;
  }
}
/** Crossings of the centre lines of two routes: [{ sa, sb, x, z }]. */
export function crossings(a, b) {
  const o = [];
  for (let i = 1; i < a.n; i++) {
    const p = a.C[i - 1],
      q = a.C[i];
    if (
      Math.max(p[0], q[0]) < b.box[0] ||
      Math.min(p[0], q[0]) > b.box[2] ||
      Math.max(p[1], q[1]) < b.box[1] ||
      Math.min(p[1], q[1]) > b.box[3]
    )
      continue;
    for (let j = 1; j < b.n; j++) {
      const c = b.C[j - 1];
      if (Math.abs(c[0] - p[0]) > 30 || Math.abs(c[1] - p[1]) > 30) continue;
      const h = segInt(p, q, c, b.C[j]);
      if (h && !o.some((k) => Math.abs(k.sa - a.S[i]) < 60))
        o.push({
          sa: a.S[i - 1] + (a.S[i] - a.S[i - 1]) * h.t,
          sb: b.S[j - 1] + (b.S[j] - b.S[j - 1]) * h.u,
          x: h.x,
          z: h.z,
        });
    }
  }
  return o;
}

/** Moves the ends of the town tunnels into the widest gaps between crossing roads and rails, and swings the line out of the trunk road that runs below it there. A gap in which
 *  the road does not get down (or up) in time is given up for the next best one. */
export function placeMouths(r, env, log = () => {}) {
  const C = r.C,
    bad = [];
  for (let turn = 0; ; turn++) {
    r.set(C);
    mouths(r, env, bad, log);
    if (!r.def.elevated || !r.tunnels.length || turn > 4) return;
    profile(r, env);
    if (r.fit.off < 0.12) return;
    const s = r.S[Math.min(r.n - 1, r.fit.at)],
      m = r.tunnels.flat().sort((a, b) => Math.abs(a - s) - Math.abs(b - s))[0];
    if (Math.abs(m - s) > 900) return;
    bad.push(r.at(m));
  }
}
function mouths(r, env, bad, log) {
  const jogs = [],
    cross = [];
  for (let i = 1; i < r.n; i++) {
    const a = r.C[i - 1],
      b = r.C[i],
      [dx, dz] = r.tan(i),
      over = (q) => {
        const l = Math.hypot(q.s.b[0] - q.s.a[0], q.s.b[1] - q.s.a[1]) || 1;
        return q.d === 0 && Math.abs((q.s.b[0] - q.s.a[0]) * dx + (q.s.b[1] - q.s.a[1]) * dz) / l < 0.92;
      };
    for (const q of env.roads(a, b, 0)) if (over(q)) cross.push([r.S[i], q.s.half]);
    for (const q of env.rails(a, b, 0)) if (over(q) && q.s.st !== 'T') cross.push([r.S[i], q.s.half]);
  }
  r.tunnels = (r.def.tunnel || []).map((t) => {
    const q = t.map(([x, z]) => r.near(x * 1000, z * 1000).s),
      flip = q[0] > q[1];
    if (flip) q.reverse();
    return q.map((s, e) => {
      const p = r.at(s);
      if (
        env.open(p.x, p.z) ||
        env.H.at(r.at(s + (e ? -300 : 300)).x, r.at(s + (e ? -300 : 300)).z) > env.H.at(p.x, p.z) + 25
      )
        return s; // a mountain side
      let best = null;
      for (let i = 1; i < cross.length; i++) {
        const a = cross[i - 1][0] + cross[i - 1][1],
          b = cross[i][0] - cross[i][1],
          m = (a + b) / 2,
          v = Math.min(b - a, 700) - 0.2 * Math.abs(m - s);
        if (
          Math.abs(m - s) < 1300 &&
          b - a > 380 &&
          !bad.some((o) => {
            const c = r.at(m);
            return Math.hypot(o.x - c.x, o.z - c.z) < 330;
          }) &&
          (!best || v > best.v)
        )
          best = { v, m, len: b - a };
      }
      if (!best) {
        log('no room for the mouth of', r.id, p.x | 0, p.z | 0);
        return s;
      }
      if (r.def.elevated) {
        const c = r.at(best.m),
          side = [1, -1].map((d) => {
            let k = 0;
            for (let u = -300; u <= 300; u += 50) {
              const o = r.at(best.m + u);
              k += env.hit(o.x + o.dz * 46 * d, o.z - o.dx * 46 * d, 18).length;
            }
            return k;
          });
        jogs.push({ a: best.m - 240, b: best.m + 240, d: side[1] < side[0] ? -46 : 46 });
        log('mouth of', r.id, 'at', c.x | 0, c.z | 0, 'gap', best.len | 0);
      }
      return best.m + (e ? -200 : 200);
    });
  });
  const ends = r.tunnels.map((t) =>
    t.map((s) => {
      const p = r.at(s);
      return [p.x, p.z];
    }),
  );
  r.jog(jogs);
  r.tunnels = ends.map((t) => t.map(([x, z]) => r.near(x, z).s));
}
const smooth = (a, w, closed) => {
  const n = a.length,
    o = new Float64Array(n),
    m = closed ? n - 1 : n;
  for (let i = 0; i < n; i++) {
    let s = 0,
      c = 0;
    for (let k = -w; k <= w; k++) {
      let j = i + k;
      if (closed) j = ((j % m) + m) % m;
      else if (j < 0 || j >= n) continue;
      const f = w + 1 - Math.abs(k);
      s += a[j] * f;
      c += f;
    }
    o[i] = s / c;
  }
  return o;
};
/** Solves the profile of one route. below: [{ s, y, w }] decks of other routes it has to pass over, ends: [{ s, y }] heights to reach at least near its tees, high: [{ s, w }]
 *  stretches on a viaduct also in open land. */
export function profile(r, env, { below = [], ends = [], high = [], log = () => {} } = {}) {
  const n = r.n,
    lo = new Float64Array(n).fill(-1e4),
    hi = new Float64Array(n).fill(1e4),
    gr = new Float64Array(n),
    want = new Float64Array(n),
    pull = new Float64Array(n),
    half = r.off + r.w / 2 + 0.6,
    city = new Uint8Array(n),
    sea = new Uint8Array(n),
    under = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const [x, z] = r.C[i],
      [dx, dz] = r.tan(i);
    let a = 0;
    for (const o of [-half, 0, half]) a += env.ground(x + dz * o, z - dx * o);
    gr[i] = a / 3;
    sea[i] = env.wet(x, z);
    city[i] = !env.open(x, z) || sea[i] ? 1 : 0;
  }
  const near = (s, d, f) => {
    for (let i = 0; i < n; i++) {
      let q = Math.abs(r.S[i] - s);
      if (r.closed) q = Math.min(q, r.L - q);
      if (q <= d) f(i);
    }
  };
  const sg = smooth(gr, 14, r.closed),
    tun = r.tunnels || [];
  // short pieces of open land between built-up places stay on the viaduct
  for (let i = 0; i < n;) {
    let j = i;
    while (j < n && city[j] === city[i]) j++;
    if (!city[i] && (r.S[Math.min(n - 1, j)] - r.S[i] < 900 || r.def.town)) city.fill(1, i, j);
    i = j;
  }
  for (const q of high)
    near(q.s, q.w, (i) => {
      city[i] = 1;
    }); // interchanges stand on viaducts everywhere, their ramps have to cross the roads around
  for (let i = 0; i < n; i++) {
    want[i] = city[i] ? sg[i] + 11.2 : sg[i] + 1.4;
    pull[i] = city[i] ? 0.004 : 0.0015;
    if (sea[i]) {
      want[i] = Math.max(want[i], gr[i] + 13);
      lo[i] = gr[i] + 8;
    } else if (city[i]) lo[i] = gr[i] + 7.2;
  }
  for (const [a, b] of tun)
    for (let i = 0; i < n; i++)
      if (r.S[i] >= a && r.S[i] <= b) {
        under[i] = 1;
        const e = Math.min(r.S[i] - a, b - r.S[i]);
        lo[i] = -1e4;
        if (city[i]) {
          want[i] = gr[i] - 11;
          pull[i] = 0.002;
          if (e > 30) hi[i] = gr[i] - 8.6;
        } else {
          want[i] = gr[i];
          pull[i] = 0;
          if (e > 60) hi[i] = gr[i] - 9;
        }
      }
  for (const [a, b] of tun)
    for (let i = 0; i < n; i++)
      if ((r.S[i] < a && r.S[i] > a - 370) || (r.S[i] > b && r.S[i] < b + 370)) {
        if (!sea[i]) lo[i] = -1e4;
        pull[i] = 0.0005;
      } // the way down to the mouth
  if (r.id === 'N1') {
    const c = r.near(MAIN_BRIDGE.cx, MAIN_BRIDGE.cz).s;
    for (let i = 0; i < n; i++) {
      const d = r.S[i] - c;
      if (Math.abs(d) <= MAIN_BRIDGE.half) {
        lo[i] = hi[i] = bridgeDeck(d).y;
      }
    }
  }
  for (const b of below)
    near(b.s, b.w, (i) => {
      if (!under[i]) lo[i] = Math.max(lo[i], b.y + HWY + 0.35);
    });
  for (const e of ends)
    if (e.y !== undefined)
      near(e.s, e.w ?? 60, (i) => {
        lo[i] = Math.max(lo[i], e.y);
        if (e.fix) hi[i] = Math.max(e.y, lo[i]);
      });
  // first pass without the ground roads shows where open land is cut: roads there pass above
  const fast = (i) => r.def.v >= 80 && !r.inner?.[i],
    V = {
      crest: new Float64Array(n).map((_, i) => (fast(i) ? 3000 : 1400)),
      sag: new Float64Array(n).map((_, i) => (fast(i) ? 2000 : 1000)),
    },
    g = new Float64Array(n),
    G = r.def.g;
  for (let i = 0; i < n; i++) g[i] = under[i] ? Math.min(G, 0.04) : G;
  const first = solveProfile({ h: STEP, lo, hi, want, pull, g, ...V, it: 500 }).y,
    X = [];
  for (let i = 0; i + 1 < n; i++) {
    const a = r.C[i],
      b = r.C[i + 1];
    for (const q of env.roads(a, b, half + 1)) {
      const j = q.t < 0.5 ? i : i + 1;
      if (q.s.st === 'T' && q.y < gr[j] - 4) continue;
      X.push({ i, e: q.s.e, y: q.y, below: under[i] || (!city[i] && first[j] < q.y - 3.8), fix: under[i] });
    }
    for (const q of env.rails(a, b, half + 0.5)) {
      const T = q.s.st === 'T' || q.y < gr[i] - 7;
      if (T && !under[i] && first[i] > gr[i] - 6) continue;
      const up = q.y + env.overRail(q.s, 1.8) + 0.35,
        dn = q.y - 8.2;
      if (under[i] && !T) {
        for (const k of [i, i + 1]) hi[k] = Math.min(hi[k], dn);
      } else if (T) {
        const y0 = q.y + 7.4;
        for (const k of [i, i + 1])
          if (hi[k] > y0) lo[k] = Math.max(lo[k], y0);
          else hi[k] = Math.min(hi[k], q.y - 7.4);
      } else for (const k of [i, i + 1]) lo[k] = Math.max(lo[k], up);
    }
  }
  // roads pass below the deck or, above a cutting, on a bridge; where both kinds stand too close together the cutting gives way
  const lo0 = lo.slice(),
    hi0 = hi.slice();
  for (let turn = 0; ; turn++) {
    lo.set(lo0);
    hi.set(hi0);
    for (const x of X)
      for (const k of [x.i, x.i + 1])
        if (x.below) {
          hi[k] = Math.min(hi[k], x.y - 7.5);
          lo[k] = Math.min(lo[k], hi[k]);
        }
    for (const x of X) if (!x.below) for (const k of [x.i, x.i + 1]) lo[k] = Math.max(lo[k], x.y + HWY + 0.5);
    solve();
    if (r.fit.off < 0.1 || turn > 7) break;
    const s = r.S[Math.min(n - 1, r.fit.at)],
      c = X.filter((x) => x.below && !x.fix && Math.abs(r.S[x.i] - s) < 900).sort(
        (p, q) => Math.abs(r.S[p.i] - s) - Math.abs(r.S[q.i] - s),
      )[0];
    if (!c) break;
    for (const x of X) if (x.e === c.e && x.below && Math.abs(r.S[x.i] - r.S[c.i]) < 120) x.below = false;
  }
  function solve() {
    for (let i = 0; i < n; i++)
      if (lo[i] > hi[i]) {
        log('squeezed', r.id, (r.C[i][0] | 0) + ',' + (r.C[i][1] | 0), lo[i].toFixed(1), hi[i].toFixed(1));
        lo[i] = hi[i];
      }
    // a closed route is solved with an overlap, so that both ends agree
    let y;
    if (r.closed) {
      const m = n - 1,
        k = 160,
        N = m + 2 * k,
        w = (A) => {
          const o = new Float64Array(N);
          for (let i = 0; i < N; i++) o[i] = A[(i - k + 2 * m) % m];
          return o;
        },
        q = solveProfile({
          h: STEP,
          lo: w(lo),
          hi: w(hi),
          want: w(want),
          pull: w(pull),
          g: w(g),
          crest: w(V.crest),
          sag: w(V.sag),
          it: 2500,
        });
      y = new Float64Array(n);
      for (let i = 0; i < n; i++) y[i] = q.y[(i % m) + k];
      for (let i = 0; i < k; i++) {
        const f = i / k;
        y[m - i] = q.y[k + m - i] * (1 - (1 - f) / 2) + q.y[k - i] * ((1 - f) / 2);
        y[i] = q.y[k + i] * (1 - (1 - f) / 2) + q.y[k + m + i] * ((1 - f) / 2);
      }
      y[m] = y[0] = (y[0] + y[m]) / 2;
      r.fit = { off: q.off, at: (q.at - k + 2 * m) % m };
    } else {
      r.fit = solveProfile({ h: STEP, lo, hi, want, pull, g, ...V, it: 2500, start: null });
      y = r.fit.y;
    }
    if (!r.closed)
      for (const [i, j] of [
        [0, 1],
        [n - 1, n - 2],
      ])
        y[i] = y[j] + ((y[i] - y[j]) * Math.abs(r.S[i] - r.S[j])) / STEP; // the last piece has another length
    r.y = y;
  }
  r.gr = gr;
  r.city = city;
  r.sea = sea;
  return r;
}

/** Where routes meet: { tee, ring, rad, end, x: { sr } } for routes that end on another one, { p, q, x: { sa, sb } } for crossings. The first route is the lower one. */
export function junctions(routes) {
  const o = [],
    tees = new Set();
  for (const r of routes)
    r.def.ends.forEach((k, end) => {
      if (k !== 'tee') return;
      const c = r.at(end ? r.L : 0);
      let b = null;
      for (const q of routes) {
        if (q === r) continue;
        const n = q.near(c.x, c.z);
        if (n.d < 400 && (!b || n.d < b.d)) b = { d: n.d, sr: n.s, ring: q };
      }
      if (b) {
        tees.add(r.id + b.ring.id + end);
        o.push({ tee: true, ring: b.ring, rad: r, end, x: { sr: b.sr }, at: b.ring.at(b.sr) });
      }
    });
  for (let i = 0; i < routes.length; i++)
    for (let j = 0; j < routes.length; j++) {
      const p = routes[i],
        q = routes[j];
      if (i === j || p.def.up > q.def.up || (p.def.up === q.def.up && i > j)) continue;
      for (const c of crossings(p, q)) {
        const e = (r, s) => !r.closed && Math.min(s, r.L - s) < 450;
        if (e(p, c.sa) || e(q, c.sb)) continue;
        o.push({ p, q, x: c, at: p.at(c.sa) });
      }
    }
  return o;
}
