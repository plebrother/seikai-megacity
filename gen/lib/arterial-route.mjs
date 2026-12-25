// Alignment of roads through any terrain: hairpins, tunnels through spurs, straight bridges. Used through gen/lib/roadtools.mjs.

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** Step vectors of the lattice: all coprime (i, j) up to k cells, by ascending angle, each with the cells it passes. */
function steps(k, cell) {
  const o = [],
    gcd = (a, b) => (b ? gcd(b, a % b) : a);
  for (let i = -k; i <= k; i++)
    for (let j = -k; j <= k; j++)
      if (gcd(Math.abs(i), Math.abs(j)) === 1) {
        const n = Math.max(Math.abs(i), Math.abs(j)),
          l = Math.hypot(i, j),
          via = [];
        for (let q = 1; q < n; q++) via.push([Math.round((i * q) / n), Math.round((j * q) / n), q / n]);
        o.push({ i, j, a: Math.atan2(j, i), l: l * cell, ux: i / l, uz: j / l, via });
      }
  return o.sort((p, q) => p.a - q.a);
}

/** Cheapest alignment of a road from a to b ([x, z]) on natural ground: shortest path over (cell, direction) states with long steps, so that it can turn with a minimum radius, swing round in
 *  hairpins, cut through spurs in tunnels and cross water straight. The road carries its own height along: it follows the ground with at most gmax and may lie up to `cut` metres above or below it,
 *  so it can hold a contour on a steep slope. H: height field (smoothed ground gives calmer roads). Options:
 *  gmax design grade of the open road, rmin smallest radius, cell, k reach of a step in cells, margin of the search area, wet(x,z) -> 0 | 1 never | 2.. crossable, water: cost per metre of bridge
 *  (0 = none), hit(x,z) forbidden, mult(x,z) cost factor (at least 1), cut deepest cut or fill along the axis, side weight of the cross slope, hair: { r: 15, cost } or null, tunnel: { max, cost per
 *  metre, cover, g } or null, turn cost per radian, dirA / dirB wanted direction [dx, dz] at the ends, startOk / endOk (dx, dz) => whether a heading will do there, y0 / y1 heights at the ends (otherwise the ground), eps greed.
 *  Returns null or { pts: [[x, z]...], spans: [{ k: 'T' | 'H', s0, s1 }] } (tunnels and hairpins in metres along pts). */
export function routeRoad(H, a, b, o = {}) {
  const {
    gmax = 0.07,
    rmin = 45,
    cell = 25,
    k = 3,
    margin = 1500,
    wet = () => 0,
    water = 5,
    hit = () => false,
    mult = () => 1,
    cut = 9,
    side = 0.8,
    hair = null,
    tunnel = null,
    turn = 25,
    dirA = null,
    dirB = null,
    startOk = null,
    endOk = null,
    eps = 1.15,
    limit = 5e6,
  } = o;
  const x0 = Math.min(a[0], b[0]) - margin,
    z0 = Math.min(a[1], b[1]) - margin,
    nx = Math.ceil((Math.max(a[0], b[0]) + margin - x0) / cell) + 1,
    nz = Math.ceil((Math.max(a[1], b[1]) + margin - z0) / cell) + 1,
    N = nx * nz,
    V = steps(k, cell),
    D = V.length;
  // ---- cells, read when first needed
  const Y = new Float32Array(N),
    F = new Uint8Array(N),
    C = new Float32Array(N);
  const load = (c) => {
      const x = x0 + (c % nx) * cell,
        z = z0 + ((c / nx) | 0) * cell;
      Y[c] = H.at(x, z);
      const w = wet(x, z);
      F[c] = hit(x, z) || w === 1 || (w && !water) ? 3 : w ? 2 : 1;
      C[c] = mult(x, z);
      if (w > 1) Y[c] = Math.max(Y[c], 0) + 5;
      return F[c];
    },
    fl = (c) => F[c] || load(c);
  const at = (p) => Math.round((p[1] - z0) / cell) * nx + Math.round((p[0] - x0) / cell),
    S = at(a),
    T = at(b),
    tx = T % nx,
    tz = (T / nx) | 0;
  for (const c of [S, T]) {
    load(c);
    F[c] = 1;
  }
  if (o.y0 !== undefined) Y[S] = o.y0;
  if (o.y1 !== undefined) Y[T] = o.y1;
  const yT = Y[T];
  // ---- length of the way to b from every second cell with the climb it takes: one search backwards that carries the road height as well
  const mx = (nx >> 1) + 1,
    mz = (nz >> 1) + 1,
    togo = new Float32Array(mx * mz).fill(1e9);
  {
    const w = cell * 2,
      g = new Float32Array(mx * mz),
      r = new Float32Array(mx * mz),
      B = [],
      Q = w / 2;
    for (let j = 0; j < mz; j++) for (let i = 0; i < mx; i++) g[j * mx + i] = H.at(x0 + i * w, z0 + j * w);
    const s = (tz >> 1) * mx + (tx >> 1),
      M = [];
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++)
        if ((i || j) && Math.abs(i) + Math.abs(j) < 4 && (i % 2 || j % 2)) M.push([i, j, Math.hypot(i, j) * w]);
    togo[s] = 0;
    r[s] = yT;
    B[0] = [s];
    for (let q = 0; q < B.length; q++) {
      const L = B[q];
      if (!L) continue;
      for (let t = 0; t < L.length; t++) {
        const c = L[t],
          e = togo[c];
        if (((e / Q) | 0) !== q) continue;
        const i = c % mx,
          j = (c / mx) | 0;
        for (const [u, v, l] of M) {
          const I = i + u,
            J = j + v;
          if (I < 0 || J < 0 || I >= mx || J >= mz) continue;
          const n = J * mx + I,
            dy = g[n] - r[c],
            more = Math.max(0, Math.abs(dy) - gmax * l - cut) / gmax,
            f = e + l + more;
          if (f < togo[n] - 0.01) {
            togo[n] = f;
            const lim = gmax * (l + more);
            r[n] = r[c] + Math.max(-lim, Math.min(lim, dy));
            (B[(f / Q) | 0] ||= []).push(n);
          }
        }
      }
      B[q] = null;
    }
  }
  // ---- which direction may follow which: the arc between two steps takes half of each
  const next = V.map((p) =>
    V.map((q, d) => {
      const t = Math.abs(wrap(q.a - p.a)),
        r = Math.min(p.l, q.l) / 2 / Math.tan(t / 2);
      return t < 1e-6 || (t < 1.7 && r >= rmin) ? [d, t * turn + (r < rmin * 2 ? 6 : 0)] : null;
    }).filter(Boolean),
  );
  const base = hair ? steps(3, cell).filter((v) => v.l > 29 && v.l < 60) : [],
    swing = !hair
      ? []
      : V.map((p) => {
          const out = [];
          for (let bi = 0; bi < base.length; bi++) {
            const q = base[bi],
              t1 = wrap(q.a - p.a);
            if (Math.abs(t1) < 1.0 || Math.abs(t1) > 2.1) continue;
            V.forEach((v, d) => {
              const t2 = wrap(v.a - q.a);
              if (
                t2 * t1 <= 0 ||
                Math.abs(t2) < 1.0 ||
                Math.abs(t2) > 2.1 ||
                Math.abs(t1 + t2) < 2.5 ||
                Math.abs(t1 + t2) > 3.75
              )
                return;
              const r = Math.min(24, q.l / (Math.tan(Math.abs(t1) / 2) + Math.tan(Math.abs(t2) / 2)));
              if (
                r < (hair.r ?? 15) - 0.05 ||
                r * Math.tan(Math.abs(t1) / 2) > p.l / 2 ||
                r * Math.tan(Math.abs(t2) / 2) > v.l / 2
              )
                return;
              out.push([d, bi]);
            });
          }
          return out;
        });
  // ---- search
  const cost = new Float32Array(N * D).fill(1e9),
    R = new Float32Array(N * D),
    from = new Int32Array(N * D).fill(-1),
    how = new Uint8Array(N * D),
    done = new Uint8Array(N * D),
    h = (c) => eps * togo[(((c / nx) | 0) >> 1) * mx + ((c % nx) >> 1)];
  let hf = new Float64Array(1 << 16),
    hs = new Int32Array(1 << 16),
    hn = 0;
  const push = (s, f) => {
    if (hn === hf.length) {
      const f2 = new Float64Array(hn * 2),
        s2 = new Int32Array(hn * 2);
      f2.set(hf);
      s2.set(hs);
      hf = f2;
      hs = s2;
    }
    let i = hn++;
    while (i) {
      const p = (i - 1) >> 1;
      if (hf[p] <= f) break;
      hf[i] = hf[p];
      hs[i] = hs[p];
      i = p;
    }
    hf[i] = f;
    hs[i] = s;
  };
  const pop = () => {
    const r = hs[0],
      f = hf[--hn],
      s = hs[hn];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= hn) break;
      if (c + 1 < hn && hf[c + 1] < hf[c]) c++;
      if (hf[c] >= f) break;
      hf[i] = hf[c];
      hs[i] = hs[c];
      i = c;
    }
    hf[i] = f;
    hs[i] = s;
    return r;
  };
  const relax = (s, c1, d, c, kind, y) => {
    const t = c1 * D + d;
    if (c < cost[t] - 1e-3) {
      cost[t] = c;
      from[t] = s;
      how[t] = kind;
      R[t] = y;
      push(t, c + h(c1));
    }
  };
  /** cost of the open road from cell (i, j) at road height y0 along v, or -1; the height at its end is left in yEnd */
  let yEnd = 0;
  const step = (i, j, v, y0) => {
    const I = i + v.i,
      J = j + v.j;
    if (I < 1 || J < 1 || I >= nx - 1 || J >= nz - 1) return -1;
    const c1 = J * nx + I;
    if (fl(c1) === 3) return -1;
    const lim = gmax * v.l,
      y1 = y0 + Math.max(-lim, Math.min(lim, Y[c1] - y0));
    let dev = Math.abs(Y[c1] - y1),
      wetN = F[c1] === 2 ? 1 : 0;
    if (dev > cut) return -1;
    for (const [p, q, t] of v.via) {
      const c = (j + q) * nx + i + p,
        f = fl(c);
      if (f === 3) return -1;
      if (f === 2) {
        wetN++;
        continue;
      }
      const e = Math.abs(Y[c] - y0 - (y1 - y0) * t);
      if (e > dev) dev = e;
    }
    if (dev > cut * 1.25) return -1;
    const sw = Math.abs(v.i) >= Math.abs(v.j) ? nx : 1,
      l = c1 + sw,
      r = c1 - sw,
      s = F[c1] === 2 ? 0 : (fl(l), fl(r), Math.min(1.2, Math.abs(Y[l] - Y[r]) / (2 * cell))),
      g = Math.abs(y1 - y0) / lim;
    yEnd = y1;
    return (
      v.l * (C[c1] * (1 + 0.35 * g * g * g) + side * s + 1.6 * (dev / cut) ** 2 + (water * wetN) / (v.via.length + 1))
    );
  };
  for (let d = 0; d < D; d++)
    if (
      (!dirA && !startOk) ||
      (V[d].l > 50 && (dirA ? V[d].ux * dirA[0] + V[d].uz * dirA[1] > 0.93 : startOk(V[d].ux, V[d].uz)))
    ) {
      cost[S * D + d] = 0;
      R[S * D + d] = Y[S];
      push(S * D + d, h(S));
    }
  let end = -1,
    guard = 0;
  while (hn && guard++ < limit) {
    const s = pop();
    if (done[s]) continue;
    done[s] = 1;
    const c = (s / D) | 0,
      d0 = s % D,
      i = c % nx,
      j = (c / nx) | 0,
      w = cost[s],
      y = R[s];
    if (
      c === T &&
      Math.abs(y - yT) < 3 &&
      ((!dirB && !endOk) ||
        (V[d0].l > 50 && (dirB ? V[d0].ux * dirB[0] + V[d0].uz * dirB[1] > 0.92 : endOk(V[d0].ux, V[d0].uz))))
    ) {
      end = s;
      break;
    }
    if (F[c] === 2 || (from[s] < 0 && (dirA || startOk))) {
      const v = V[d0],
        q = step(i, j, v, y);
      if (q > 0) relax(s, c + v.j * nx + v.i, d0, w + q, 0, yEnd);
      continue;
    } // bridges are straight, and so is the first step
    for (const [d, t] of next[d0]) {
      const v = V[d],
        q = step(i, j, v, y);
      if (q > 0) relax(s, c + v.j * nx + v.i, d, w + q + t, 0, yEnd);
    }
    if (hair)
      for (const [d, bi] of swing[d0]) {
        const q = base[bi],
          v = V[d],
          I = i + q.i,
          J = j + q.j;
        if (I < 2 || J < 2 || I >= nx - 2 || J >= nz - 2) continue;
        const c1 = J * nx + I;
        if (fl(c1) !== 1 || q.via.some(([p, r]) => fl((j + r) * nx + i + p) !== 1)) continue;
        const lim = 0.045 * (q.l + 12),
          y1 = y + Math.max(-lim, Math.min(lim, Y[c1] - y)),
          dev = Math.abs(Y[c1] - y1);
        if (dev > cut) continue;
        const e = step(I, J, v, y1);
        if (e > 0)
          relax(
            s,
            c1 + v.j * nx + v.i,
            d,
            w + e + q.l * 1.5 + (hair.cost ?? 60) + 40 * (dev / cut) ** 2,
            10 + bi,
            yEnd,
          );
      }
    if (tunnel) {
      const v = V[d0],
        i1 = i + v.i,
        j1 = j + v.j;
      if (i1 < 1 || j1 < 1 || i1 >= nx - 1 || j1 >= nz - 1) continue;
      const c1 = j1 * nx + i1;
      if (fl(c1) === 3 || Y[c1] - y < 5) continue;
      const lim = tunnel.g ?? 0.045,
        cv = tunnel.cover ?? 12;
      let top = 0; // a spur rises ahead: through it
      for (let n = 1; n * v.l <= tunnel.max; n++) {
        const I = i + v.i * n,
          J = j + v.j * n;
        if (I < 1 || J < 1 || I >= nx - 1 || J >= nz - 1) break;
        const e = J * nx + I;
        if (fl(e) !== 1) {
          if (F[e] === 2) break;
          continue;
        }
        top = Math.max(top, Y[e]);
        const L = n * v.l;
        if (L < 90 || Math.abs(Y[e] - y) > lim * L || top < Math.max(Y[e], y) + cv) continue;
        let ok = true;
        for (let m = 1; m < n && ok; m++) {
          const q = c + v.j * m * nx + v.i * m;
          if (Y[q] < y + ((Y[e] - y) * m) / n + (m > 1 && m < n - 1 ? 5 : 0)) ok = false;
        }
        if (ok) relax(s, e, d0, w + 60 + L * (tunnel.cost ?? 4), 2, Y[e]);
      }
    }
  }
  if (end < 0) return null;
  // ---- the corner points of the path, then arcs in the corners
  const P = [];
  for (let s = end; s >= 0; s = from[s]) {
    const c = (s / D) | 0,
      q = [x0 + (c % nx) * cell, z0 + ((c / nx) | 0) * cell];
    P.push({ p: q, tun: how[s] === 2 });
    if (how[s] >= 10) {
      const v = V[s % D];
      P.push({ p: [q[0] - v.i * cell, q[1] - v.j * cell], hair: 2 });
    }
  }
  P.reverse();
  P[0].p = a.slice();
  P[P.length - 1].p = b.slice();
  for (let i = 1; i < P.length; i++) if (P[i].hair === 2) P[i - 1].hair = 1;
  return bends(P);
}
const angle = (u, v) => Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
/** Arcs in the corners of a path of { p: [x, z], tun: a tunnel ends here, hair: 1 | 2 = first and second corner of a hairpin }. The open road is softened, tunnels and hairpins stay. */
export function bends(P) {
  const n = P.length,
    out = [P[0].p],
    tag = [0],
    sub = (p, q) => [q[0] - p[0], q[1] - p[1]],
    put = (x, z, t) => {
      const q = out[out.length - 1],
        l = Math.hypot(q[0] - x, q[1] - z);
      if (l < 0.5) {
        tag[tag.length - 1] = Math.max(tag[tag.length - 1], t);
        return;
      }
      const m = Math.max(1, Math.round(l / 9)),
        f = Math.min(t, tag[tag.length - 1]);
      for (let k = 1; k < m; k++) {
        out.push([q[0] + ((x - q[0]) * k) / m, q[1] + ((z - q[1]) * k) / m]);
        tag.push(f);
      }
      out.push([x, z]);
      tag.push(t);
    };
  for (let i = 1; i < n - 1; i++) {
    const B = P[i].p,
      u = sub(P[i - 1].p, B),
      v = sub(B, P[i + 1].p),
      l1 = Math.hypot(...u),
      l2 = Math.hypot(...v),
      t = angle(u, v),
      a = Math.abs(t),
      h = P[i].hair;
    if (a < 0.01) {
      put(...B, 0);
      continue;
    }
    let r = Math.min(l1, l2) / 2 / Math.tan(a / 2);
    if (h) {
      const X = P[h === 1 ? i + 2 : i - 2]?.p,
        t2 = !X ? a : Math.abs(h === 1 ? angle(v, sub(P[i + 1].p, X)) : angle(sub(X, P[i - 1].p), u));
      r = Math.min(24, (h === 1 ? l2 : l1) / (Math.tan(a / 2) + Math.tan(t2 / 2)));
    }
    const T = r * Math.tan(a / 2),
      s = Math.sign(t),
      px = B[0] - (u[0] / l1) * T,
      pz = B[1] - (u[1] / l1) * T,
      cx = px - (u[1] / l1) * r * s,
      cz = pz + (u[0] / l1) * r * s,
      m = Math.max(2, Math.ceil((r * a) / (h ? 5 : 9))),
      a0 = Math.atan2(pz - cz, px - cx);
    for (let k = 0; k <= m; k++)
      put(cx + Math.cos(a0 + (t * k) / m) * r, cz + Math.sin(a0 + (t * k) / m) * r, h ? 2 : 0);
  }
  put(...P[n - 1].p, 0);
  for (let i = 1; i < n; i++)
    if (P[i].tun) {
      const A = P[i - 1].p,
        d = sub(A, P[i].p),
        l = Math.hypot(...d);
      out.forEach((p, k) => {
        const x = p[0] - A[0],
          z = p[1] - A[1],
          t = (x * d[0] + z * d[1]) / l;
        if (t > -1 && t < l + 1 && Math.abs(x * d[1] - z * d[0]) / l < 1) tag[k] = 3;
      });
    }
  // a moving average that stays within a few metres of the path and never touches the fixed parts
  const org = out.map((p) => p.slice()),
    R = 4;
  for (let it = 0; it < 14; it++) {
    const q = out.map((p) => p.slice());
    for (let i = 1; i < out.length - 1; i++) {
      if (tag[i]) continue;
      let w = R;
      for (let d = 1; d <= R; d++)
        if (i - d < 0 || i + d >= out.length || tag[i - d] || tag[i + d]) {
          w = d - 1;
          break;
        }
      if (!w) continue;
      let x = 0,
        z = 0;
      for (let d = -w; d <= w; d++) {
        x += q[i + d][0];
        z += q[i + d][1];
      }
      const dx = x / (2 * w + 1) - org[i][0],
        dz = z / (2 * w + 1) - org[i][1],
        m = Math.min(1, 9 / (Math.hypot(dx, dz) || 1));
      out[i] = [org[i][0] + dx * m, org[i][1] + dz * m];
    }
  }
  const spans = [];
  let s = 0;
  for (let i = 0; i < out.length; i++) {
    if (i) s += Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]);
    const c = spans[spans.length - 1],
      k = tag[i] === 2 ? 'H' : tag[i] === 3 ? 'T' : '';
    if (!k) continue;
    if (c && c.k === k && c.i === i - 1) {
      c.s1 = s;
      c.i = i;
    } else spans.push({ k, s0: s, s1: s, i });
  }
  return {
    pts: out,
    spans: spans.filter((q) => q.k === 'H' || q.s1 - q.s0 > 60).map(({ k, s0, s1 }) => ({ k, s0, s1 })),
  };
}

/** Zigzags down a slope from `top`: legs that fall with grade g along the hillside, joined by hairpins of radius r, until `n` hairpins (turns of 150 degrees and more) are made or the slope gets too flat.
 *  H: height field, dir: first heading, side: 1 | -1 which way along the slope the first leg goes, leg: length of a leg, bad(x, z): place that cannot be used.
 *  Returns null or { pts, spans } from the bottom up to `top` like routeRoad(). */
export function serpentine(
  H,
  top,
  { dir, side = 1, leg = 130, g = 0.055, r = 15, n = 10, y = H.at(...top), bad = () => false, cut = 7 },
) {
  let [x, z] = top,
    [ux, uz] = dir,
    k = side,
    s = 0,
    run = 0,
    len = leg * 0.6,
    m = 0;
  const pts = [[x, z]],
    spans = [],
    grad = () => [(H.at(x + 15, z) - H.at(x - 15, z)) / 30, (H.at(x, z + 15) - H.at(x, z - 15)) / 30],
    turn = (t) => {
      const c = Math.cos(t),
        q = Math.sin(t);
      [ux, uz] = [ux * c - uz * q, uz * c + ux * q];
    },
    go = (d, f) => {
      x += ux * d;
      z += uz * d;
      y -= f * d;
      s += d;
      pts.push([x, z]);
      return !bad(x, z) && Math.abs(H.at(x, z) - y) < cut;
    };
  /** heading that lets the ground fall as fast as the road wants to */
  const want = () => {
    const [a, b] = grad(),
      l = Math.hypot(a, b);
    if (l < 0.02) return null;
    const f = Math.max(-0.02, Math.min(0.12, g + (H.at(x, z) - y) / 60)),
      v = Math.min(0.94, Math.max(-0.5, f / l)),
      w = Math.sqrt(1 - v * v);
    return { l, d: [(-b / l) * w * k - (a / l) * v, (a / l) * w * k - (b / l) * v] };
  };
  for (let i = 0; i < 4; i++) if (!go(10, 0.02)) return null;
  let flat = 0;
  for (let guard = 0; guard < 900; guard++) {
    const w = want();
    if (!w) break;
    flat = w.l < g * 1.25 ? flat + 1 : 0;
    if (flat > 5) break;
    if (run > len && w.l > g * 1.5) {
      if (m === n) break;
      k = -k;
      const t = want();
      if (!t) break;
      const a0 = Math.atan2(ux * t.d[1] - uz * t.d[0], ux * t.d[0] + uz * t.d[1]),
        [a, b] = grad(),
        sg = Math.sign(ux * -b - uz * -a) || 1,
        A = Math.sign(a0) === sg ? Math.abs(a0) : 2 * Math.PI - Math.abs(a0),
        c = Math.max(3, Math.round((r * A) / 5)),
        s0 = s;
      let ok = true;
      if (A > 4.4) return null;
      for (let i = 0; i < c && ok; i++) {
        turn((sg * A) / c / 2);
        ok = go((r * A) / c, 0.035);
        turn((sg * A) / c / 2);
      }
      if (!ok) break;
      spans.push({ s0, s1: s, at: pts.length, A });
      if (A > 2.62) m++;
      run = 0;
      len = leg * (0.8 + 0.45 * ((spans.length * 0.618) % 1));
      continue;
    }
    const t = Math.atan2(ux * w.d[1] - uz * w.d[0], ux * w.d[0] + uz * w.d[1]);
    turn(Math.max(-0.24, Math.min(0.24, t)));
    if (!go(10, g)) break;
    run += 10;
  }
  // what comes after the last whole leg goes; then the line from the bottom up
  while (spans.length && pts.length - spans[spans.length - 1].at < 5) {
    pts.length = spans.pop().at - 12;
  }
  if (pts.length < 12) return null;
  pts.length -= 1;
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return {
    pts: pts.reverse(),
    spans: spans
      .filter((q) => q.s1 < L && q.A > 2.62)
      .reverse()
      .map((q) => ({ k: 'H', s0: L - q.s1, s1: L - q.s0 })),
  };
}
