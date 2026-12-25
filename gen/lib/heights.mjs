// Heights of the whole road network: main roads keep their course from stage 20, the minor streets are solved per connected group between them. Used by stage 50,
// and by stage 45 to find pieces that no height solution can save (two level junctions too close together on a slope).
import { HM, ROADS as R } from '../../core/constants.js';
import { polyLen, dist2 } from '../../core/geo.js';
import { parallel, sharedCopy } from './parallel.mjs';
import { trackIndex, crossRanges } from './strips.mjs';
import { GMAX } from './grade-kernel.mjs';
import { vertical } from './curves.mjs';
import { roadWater } from './heights-water.mjs';
import { flatten, spread, resampled } from './heights-profile.mjs';
const KERN = new URL('./grade-kernel.mjs', import.meta.url);
/** Solves the heights of graph g in place (points of the edges and nodes). Returns what the next steps of stage 50 need. */
export async function solveHeights(ctx, g, log = ctx.log) {
  const Hr = ctx.height('terrain_raw.f32'),
    T0 = Hr.d ?? ctx.readArr('terrain_raw.f32'),
    { W, WL, LOW, CL, rv } = roadWater(ctx),
    n = HM.n,
    shared = { T: sharedCopy(T0), W: sharedCopy(W), WL: sharedCopy(WL), LOW: sharedCopy(LOW) };
  const E = g.edges,
    N = g.nodes,
    flat = (e) => !e.dead && e.cls >= R.TRUNK && e.lvl === 0;
  const p2 = E.map((e) => (flat(e) ? e.pts.map((p) => [p[0], p[2]]) : null));

  // ---- 2. heights
  /** roads that cross ground track lie level with the rails there: per edge [[from, to, height]...] in metres from its a end */
  const TI = ctx.has('rail.json') ? trackIndex(ctx.readJSON('rail.json')) : null,
    pin = E.map((e, i) => {
      if (!TI || !p2[i] || !e.x?.lc) return null;
      const L = polyLen(p2[i]),
        r = crossRanges(p2[i], e.w / 2 + Math.max(e.swL, e.swR), TI)
          .map(([a, b, y]) => [Math.max(0, a), Math.min(L, b), y])
          .filter((q) => q[1] - q[0] > 1);
      e.x = { ...e.x };
      if (r.length) e.x.lc = r.map((q) => [+q[0].toFixed(2), +q[1].toFixed(2)]);
      else delete e.x.lc;
      return r.length ? r : null;
    });
  const main = (e) => flat(e) && !e.dist,
    minor = (e) => flat(e) && e.dist > 0,
    onMain = new Uint8Array(N.length);
  for (const e of E)
    if (main(e)) {
      onMain[e.a] = 1;
      onMain[e.b] = 1;
    }
  const idx = (x, z) =>
    Math.max(0, Math.min(n - 1, Math.round((z + 24000) / 10))) * n +
    Math.max(0, Math.min(n - 1, Math.round((x + 24000) / 10)));
  /** plan points with a point at each trim and none further apart than 22 m */
  const points = (i) => {
    const e = E[i],
      p = p2[i],
      L = polyLen(p),
      cut = [e.ta, L - e.tb, ...(pin[i] || []).flatMap((q) => [q[0], q[1]])],
      o = [];
    let s = 0;
    for (let k = 0; k < p.length; k++) {
      if (k) {
        const l = dist2(p[k - 1], p[k]),
          m = [];
        for (const c of cut) if (c > s + 0.05 && c < s + l - 0.05) m.push(c);
        for (let c = 1, w0 = -1; c < l + 2; c += 2) {
          const t = Math.min(1, c / l),
            on = c < l && W[idx(p[k - 1][0] + (p[k][0] - p[k - 1][0]) * t, p[k - 1][1] + (p[k][1] - p[k - 1][1]) * t)];
          if (on && w0 < 0) w0 = c;
          else if (!on && w0 >= 0) {
            const v = s + (w0 + c) / 2 - 1;
            if (v > e.ta + 0.5 && v < L - e.tb - 0.5) m.push(v);
            w0 = -1;
          }
        }
        /* a point over the middle of a brook: the solver sees the water */ const q = Math.ceil(l / 22);
        for (let t = 1; t < q; t++) {
          const c = s + (l * t) / q;
          if (c > e.ta + 6 && c < L - e.tb - 6) m.push(c);
        }
        m.sort((a, b) => a - b);
        for (const c of m) {
          const t = (c - s) / l;
          o.push([p[k - 1][0] + (p[k][0] - p[k - 1][0]) * t, p[k - 1][1] + (p[k][1] - p[k - 1][1]) * t]);
        }
        s += l;
      }
      o.push(p[k]);
    }
    return o;
  };
  const pack = (ids, fixed) => {
    const nm = new Map(),
      Nn = [],
      node = (v) => {
        let k = nm.get(v);
        if (k === undefined) {
          k = nm.size;
          nm.set(v, k);
          const q = N[v];
          Nn.push(q.x, q.z, fixed ? (onMain[v] ? q.y : NaN) : q.y, fixed ? 1 : 0.3);
        }
        return k;
      };
    const Eo = ids.map((i) => {
      const e = E[i],
        p = points(i),
        f = new Float64Array(p.length * 3);
      let yo = null;
      if (!fixed) {
        yo = profile(e);
      }
      let s = 0;
      p.forEach((q, k) => {
        if (k) s += dist2(p[k - 1], q);
        f[k * 3] = q[0];
        f[k * 3 + 1] = q[1];
        f[k * 3 + 2] = yo ? yo(s) : 0;
      });
      return {
        a: node(e.a),
        b: node(e.b),
        cls: e.cls,
        p: f,
        ta: e.ta,
        tb: e.tb,
        pin: pin[i],
        hold: !!e.x?.hold,
        lim: e.st === 'T' && e.cls === R.MOUNTAIN ? 0.076 : 0,
        keep: fixed ? 0 : e.st === 'G' ? 0.22 : 0.7,
      };
    });
    ids.forEach((i, k) => {
      for (const [a, b, y] of pin[i] || []) {
        const e = E[i],
          L = polyLen(p2[i]);
        for (const [near, v] of [
          [a < e.ta + 1.5, Eo[k].a],
          [b > L - e.tb - 1.5, Eo[k].b],
        ])
          if (near && !(fixed && Nn[v * 4 + 3] >= 1 && Nn[v * 4 + 2] === Nn[v * 4 + 2])) {
            Nn[v * 4 + 2] = y;
            Nn[v * 4 + 3] = 1;
          }
      }
      if (E[i].x?.hold) for (const v of [Eo[k].a, Eo[k].b]) if (Nn[v * 4 + 2] === Nn[v * 4 + 2]) Nn[v * 4 + 3] = 1;
    });
    return { job: { k: 'h', N: Float64Array.from(Nn), E: Eo, it: fixed ? 200 : 160 }, ids, nodes: [...nm.keys()] };
  };
  /** old height as a function of the plan distance */ function profile(e) {
    const p = e.pts,
      s = [0];
    for (let k = 1; k < p.length; k++) s.push(s[k - 1] + Math.hypot(p[k][0] - p[k - 1][0], p[k][2] - p[k - 1][2]));
    let k = 1;
    const L = s[s.length - 1];
    return (t) => {
      t = Math.min(L, t);
      while (k < p.length - 1 && s[k] < t) k++;
      while (k > 1 && s[k - 1] > t) k--;
      const d = s[k] - s[k - 1] || 1;
      return p[k - 1][1] + ((p[k][1] - p[k - 1][1]) * (t - s[k - 1])) / d;
    };
  }
  const take = (J2, r) => {
    J2.nodes.forEach((v, k) => {
      if (!(J2.fixed && onMain[v])) N[v].y = r.ny[k];
    });
    J2.ids.forEach((i, k) => {
      const f = J2.job.E[k].p,
        y = r.ey[k];
      E[i].pts = Array.from(y, (v, q) => [f[q * 3], v, f[q * 3 + 1]]);
    });
  };
  const mi = [];
  E.forEach((e, i) => {
    if (main(e)) mi.push(i);
  });
  if (mi.length) {
    const j = pack(mi, false),
      [r] = await parallel(KERN, [j.job], { shared });
    take(j, r);
    log('main roads', mi.length, 'spans', r.links, 'too steep', r.over);
  }
  // ramps, underpasses and overpasses follow the new height of the ground road they start from: the difference fades out along the edge
  for (const e of E) {
    if (flat(e) || e.dead) continue;
    const p = e.pts,
      d0 = onMain[e.a] ? N[e.a].y - p[0][1] : 0,
      d1 = onMain[e.b] ? N[e.b].y - p[p.length - 1][1] : 0;
    if (Math.abs(d0) + Math.abs(d1) < 1e-4) continue;
    const s = [0];
    for (let k = 1; k < p.length; k++) s.push(s[k - 1] + Math.hypot(p[k][0] - p[k - 1][0], p[k][2] - p[k - 1][2]));
    const L = s[s.length - 1] || 1;
    e.pts = p.map((q, k) => [q[0], q[1] + d0 * (1 - s[k] / L) + (d1 * s[k]) / L, q[2]]);
  }
  // road tunnels in the hills: no humps, and the rise spread over the whole length (between their two mouths nothing binds the height)
  let bores = 0;
  for (const e of E) {
    if (e.dead || e.st !== 'T' || (e.cls !== R.MOUNTAIN && e.cls !== R.COLLECTOR) || e.pts.length < 3) continue;
    const s = [0];
    for (let k = 1; k < e.pts.length; k++)
      s.push(s[k - 1] + Math.hypot(e.pts[k][0] - e.pts[k - 1][0], e.pts[k][2] - e.pts[k - 1][2]));
    const y = e.pts.map((p) => p[1]),
      c = spread(s, y, 0.076, () => -1e9),
      r = flatten(
        null,
        s,
        y,
        () => false,
        () => -1e9,
      );
    if (!c && !r) continue;
    bores++;
    const at = (d) => {
      if (!r) {
        let k = 1;
        while (k < s.length - 1 && s[k] < d) k++;
        return y[k - 1] + ((y[k] - y[k - 1]) * (d - s[k - 1])) / (s[k] - s[k - 1] || 1);
      }
      const i = Math.min(r.y.length - 2, Math.floor(d / r.step));
      return r.y[i] + (r.y[i + 1] - r.y[i]) * Math.min(1, d / r.step - i);
    };
    e.pts = e.pts.map((p, k) => [p[0], k && k < s.length - 1 ? at(s[k]) : p[1], p[2]]);
  }
  log('tunnels evened out', bores);
  const uf = new Int32Array(N.length).map((_, i) => i),
    root = (i) => {
      while (uf[i] !== i) {
        uf[i] = uf[uf[i]];
        i = uf[i];
      }
      return i;
    },
    grp = new Map();
  for (const e of E)
    if (minor(e) && !onMain[e.a] && !onMain[e.b]) {
      const a = root(e.a),
        b = root(e.b);
      if (a !== b) uf[a] = b;
    }
  E.forEach((e, i) => {
    if (!minor(e)) return;
    const k = !onMain[e.a] ? root(e.a) : !onMain[e.b] ? root(e.b) : -1;
    (grp.get(k) || grp.set(k, []).get(k)).push(i);
  });
  const jobs = [];
  let cur = [];
  for (const l of [...grp.values()].sort((a, b) => b.length - a.length)) {
    cur.push(...l);
    if (cur.length > 2500) {
      jobs.push(cur);
      cur = [];
    }
  }
  if (cur.length) jobs.push(cur);
  const Jm = jobs.map((ids) => {
      const j = pack(ids, true);
      j.fixed = true;
      return j;
    }),
    Rm = await parallel(
      KERN,
      Jm.map((j) => j.job),
      { shared },
    );
  let lk = 0,
    ov = 0;
  Rm.forEach((r, k) => {
    take(Jm[k], r);
    lk += r.links;
    ov += r.over;
  });
  log(
    'minor streets',
    jobs.reduce((s, j) => s + j.length, 0),
    'spans',
    lk,
    'too steep',
    ov,
  );
  // Between the end of a level junction and the next bend there can be a piece of one or two metres that the solver left steep: its rise is spread over the first 9 m
  let eased = 0;
  for (let i = 0; i < E.length; i++) {
    const e = E[i];
    if (e.dead || !flat(e) || e.cls === R.STAIR || !p2[i] || e.pts.length < 4 || pin[i]) continue;
    const p = e.pts,
      s = [0];
    for (let k = 1; k < p.length; k++) s.push(s[k - 1] + Math.hypot(p[k][0] - p[k - 1][0], p[k][2] - p[k - 1][2]));
    const L = s[s.length - 1],
      G = (GMAX[e.cls] ?? 0.1) * 1.25;
    for (const end of [0, 1]) {
      const at = end ? L - e.tb : e.ta,
        d = (k) => (end ? at - s[k] : s[k] - at),
        I = p
          .map((_, k) => k)
          .filter((k) => d(k) > -0.06)
          .sort((a, b) => d(a) - d(b)),
        far = L - e.ta - e.tb;
      if (I.length < 3 || d(I[0]) > 0.1) continue;
      let steep = false;
      for (let k = 1; k < I.length && d(I[k - 1]) < 6; k++)
        if (Math.abs(p[I[k]][1] - p[I[k - 1]][1]) > G * (d(I[k]) - d(I[k - 1])) + 0.008) steep = true;
      /* curves in plan have a point every 30 cm there: the rise per piece is small, the grade is not */ if (!steep)
        continue;
      let q = 1;
      while (
        q < I.length - 1 &&
        d(I[q]) < far - 0.1 &&
        (d(I[q]) < 9 || (d(I[q]) < 26 && Math.abs(p[I[q]][1] - p[I[0]][1]) > G * 0.75 * d(I[q])))
      )
        q++;
      const y0 = p[I[0]][1],
        y1 = p[I[q]][1],
        l = d(I[q]) || 1;
      for (let k = 1; k < q; k++) p[I[k]][1] = y0 + ((y1 - y0) * d(I[k])) / l;
      eased++;
    }
  }
  log('steep starts of streets evened out', eased);
  // Crests and sags become curves. A run of road goes on through nodes with two arms, its level junctions stay
  const seen = new Uint8Array(E.length),
    hi = (x, z) =>
      Math.max(0, Math.min(n - 1, Math.round((z + 24000) / 10))) * n +
      Math.max(0, Math.min(n - 1, Math.round((x + 24000) / 10))),
    can = (e) => e && !e.dead && flat(e) && e.cls !== R.STAIR;
  let runs = 0;
  const onward = (v, e) => {
    const q = N[v],
      f = q.edges.length === 2 ? E[q.edges[0] === e.id ? q.edges[1] : q.edges[0]] : null;
    return f &&
      f !== e &&
      can(f) &&
      f.cls === e.cls &&
      (e.a === v ? e.ta : e.tb) === 0 &&
      (f.a === v ? f.ta : f.tb) === 0 &&
      !seen[f.id]
      ? f
      : null;
  };
  for (const e0 of E) {
    if (!can(e0) || seen[e0.id]) continue;
    seen[e0.id] = 1;
    const run = [[e0, true]];
    for (let v = e0.b, e = e0, f; (f = onward(v, e)); e = f) {
      seen[f.id] = 1;
      const st = f.a === v;
      run.push([f, st]);
      v = st ? f.b : f.a;
    }
    for (let v = e0.a, e = e0, f; (f = onward(v, e)); e = f) {
      seen[f.id] = 1;
      const st = f.b === v;
      run.unshift([f, st]);
      v = st ? f.a : f.b;
    }
    const s = [0],
      y = [],
      P = [];
    let off = 0;
    const pins = [],
      from = [];
    run.forEach(([e, st], k) => {
      const p = st ? e.pts : e.pts.slice().reverse();
      from.push(off);
      p.forEach((q, i) => {
        if (i) off += Math.hypot(q[0] - p[i - 1][0], q[2] - p[i - 1][2]);
        else if (k) return;
        P.push(q);
        s[P.length - 1] = off;
        y.push(q[1]);
      });
      for (const [a, b] of pin[e.id] || []) pins.push(st ? [from[k] + a, from[k] + b] : [off - b, off - a]);
      if (e.x?.hold) pins.push([from[k], off]);
    });
    const L = off;
    if (L < 12) continue;
    const [ef, sf] = run[0],
      [el, sl] = run[run.length - 1],
      ta = sf ? ef.ta : ef.tb,
      tb = sl ? el.tb : el.ta;
    let j = 1;
    const at = (d) => {
      if (d < s[j - 1]) j = 1;
      while (j < s.length - 1 && s[j] < d) j++;
      const t = (d - s[j - 1]) / (s[j] - s[j - 1] || 1);
      return [P[j - 1][0] + (P[j][0] - P[j - 1][0]) * t, P[j - 1][2] + (P[j][2] - P[j - 1][2]) * t];
    };
    if (L - ta - tb < 8) continue;
    /* only the stretch between the level plates of the junctions changes */ const S1 = [0],
      Y1 = [high(s, y, ta)];
    s.forEach((d, i) => {
      if (d > ta + 0.01 && d < L - tb - 0.01) {
        S1.push(d - ta);
        Y1.push(y[i]);
      }
    });
    S1.push(L - ta - tb);
    Y1.push(high(s, y, L - tb));
    const eased1 =
      !main(e0) &&
      !pins.length &&
      spread(S1, Y1, GMAX[e0.cls] ?? 0.1, (d) => {
        const [x, z] = at(d + ta),
          k = hi(x, z);
        return W[k] ? Math.max(LOW[k], (WL[k] || 0) + (W[k] === 2 ? 5.9 : 3.9)) : -1e9;
      });
    let r = vertical(S1, Y1, {
        cls: e0.cls,
        a: 0,
        b: 0,
        hold: (d) => pins.some((q) => d + ta > q[0] - 0.5 && d + ta < q[1] + 0.5),
        low: (d) => {
          const [x, z] = at(d + ta),
            k = hi(x, z);
          return W[k] ? Math.max(LOW[k], (WL[k] || 0) + (W[k] === 2 ? 5.9 : 3.9)) : -1e9;
        },
        g: () => GMAX[e0.cls] ?? 0.1,
      }),
      big = main(e0),
      pinned = (d) => pins.some((q) => d + ta > q[0] - 0.5 && d + ta < q[1] + 0.5),
      low = (d) => {
        const [x, z] = at(d + ta),
          k = hi(x, z);
        return W[k] ? Math.max(LOW[k], (WL[k] || 0) + (W[k] === 2 ? 5.9 : 3.9)) : -1e9;
      };
    if (big && (e0.cls === R.MOUNTAIN || e0.cls === R.COLLECTOR)) r = flatten(r, S1, Y1, pinned, low);
    if (!r && eased1) r = resampled(S1, Y1);
    if (!r) continue;
    runs++;
    const Y = (d) => {
      d = Math.max(0, d - ta);
      const i = Math.min(r.y.length - 2, Math.floor(d / r.step)),
        t = Math.min(1, d / r.step - i);
      return r.y[i] + (r.y[i + 1] - r.y[i]) * t;
    };
    run.forEach(([e, st], k) => {
      const p = st ? e.pts : e.pts.slice().reverse(),
        o = [];
      let d = from[k];
      p.forEach((q, i) => {
        if (i) {
          const a = p[i - 1],
            l = Math.hypot(q[0] - a[0], q[2] - a[2]),
            m = Math.max(1, Math.ceil(l / 7));
          if (l > 1e-6)
            for (let t = 1; t < m; t++) {
              const c = d + (l * t) / m;
              if (c > ta + 0.5 && c < L - tb - 0.5)
                o.push([a[0] + ((q[0] - a[0]) * t) / m, Y(c), a[2] + ((q[2] - a[2]) * t) / m]);
            }
          d += l;
        }
        const keep = d <= ta + 0.02 || d >= L - tb - 0.02;
        o.push([q[0], keep ? q[1] : Y(d), q[2]]);
      });
      if (k < run.length - 1) N[st ? e.b : e.a].y = o[o.length - 1][1];
      e.pts = st ? o : o.reverse();
    });
    run.forEach(([e]) => {
      e.pts[0][1] = N[e.a].y;
      e.pts[e.pts.length - 1][1] = N[e.b].y;
    });
  }
  log('crests and sags rounded', runs);
  return { E, N, flat, minor, wet: (i) => W[i], n, Hr, shared, rv, CL };
}
/** Edges on the ground that are too steep between their junctions: [[edge, slope, rise]...], worst first. Pieces with less than 15 cm of rise do not count. */
export function tooSteep(g) {
  const o = [];
  g.edges.forEach((e, i) => {
    if (e.dead || e.cls < R.TRUNK || e.lvl !== 0 || e.cls === R.STAIR) return;
    const p = e.pts;
    let m = 0,
      h = 0;
    for (let k = 1; k < p.length; k++) {
      const l = Math.hypot(p[k][0] - p[k - 1][0], p[k][2] - p[k - 1][2]),
        d = Math.abs(p[k][1] - p[k - 1][1]);
      if (d > 0.15 && d / Math.max(l, 0.3) > m) {
        m = d / Math.max(l, 0.3);
        h = d;
      }
    }
    if (m > (GMAX[e.cls] ?? 0.1) * 1.25) o.push([i, m, h]);
  });
  return o.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
}
/** Height at distance d of a profile s, y. */
function high(s, y, d) {
  let k = 1;
  while (k < s.length - 1 && s[k] < d) k++;
  const t = (d - s[k - 1]) / (s[k] - s[k - 1] || 1);
  return y[k - 1] + (y[k] - y[k - 1]) * Math.max(0, Math.min(1, t));
}
