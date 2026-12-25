// Worker side of stage 77. Jobs: { t: 'mark', tile } paints what is taken into the 4 m raster, { t: 'core', tile } finds the places with room around them,
// { t: 'fit', ... } lays rectangles into one free place, { t: 'end', ... } measures the room behind a dead end.
import { HeightField } from '../../core/heightfield.js';
import { openGround, groundAt } from '../../core/ground.js';
import { inPoly } from '../../core/geo.js';
const NT = 96,
  NG = 4801; // as in country-data.mjs, which cannot be loaded in a worker
export const C = 4,
  N = 12000,
  PT = 125,
  FREE = 0,
  BUSY = 1,
  CORE = 2,
  MINE = 3;
let D, T;
export function init(shared) {
  D = shared;
  T = new HeightField(D.H, NG, 10);
}
const tiles = (x0, z0, x1, z1) => {
  const f = (v) => Math.max(0, Math.min(NT - 1, Math.floor((v + 24000) / 500))),
    o = [];
  for (let j = f(z0); j <= f(z1); j++) for (let i = f(x0); i <= f(x1); i++) o.push(j * NT + i);
  return o;
};
export function job(q) {
  return q.t === 'mark' ? mark(q.tile) : q.t === 'core' ? core(q.tile) : q.t === 'end' ? q.list.map(dead) : fit(q);
}

function mark(tile) {
  const M = D.mask,
    ti = (tile % NT) * PT,
    tj = Math.floor(tile / NT) * PT,
    X = (i) => (i + 0.5) * C - 24000,
    cl = (v, a) => Math.max(a, Math.min(a + PT, v)),
    ix = (v) => (v + 24000) / C;
  for (let j = tj; j < tj + PT; j++)
    for (let i = ti; i < ti + PT; i++)
      if (!D.use[D.zones[Math.floor((j * C) / 20) * 2400 + Math.floor((i * C) / 20)]]) M[j * N + i] = BUSY;
  if (D.water)
    for (let j = tj; j < tj + PT; j++)
      for (let i = ti; i < ti + PT; i++) {
        const a = Math.floor((i * C) / 10),
          b = Math.floor((j * C) / 10),
          w = (u, v) => D.water[Math.min(NG - 1, b + v) * NG + Math.min(NG - 1, a + u)];
        if (w(0, 0) || w(1, 0) || w(0, 1) || w(1, 1)) M[j * N + i] = BUSY;
      }
  for (let k = D.segB.off[tile]; k < D.segB.off[tile + 1]; k++) {
    const o = D.segB.ix[k] * 7,
      S = D.seg,
      ax = S[o],
      az = S[o + 1],
      dx = S[o + 2] - ax,
      dz = S[o + 3] - az,
      r = S[o + 4] + 2,
      l2 = dx * dx + dz * dz || 1;
    for (
      let j = cl(Math.floor(ix(Math.min(az, az + dz) - r)), tj);
      j < cl(Math.ceil(ix(Math.max(az, az + dz) + r)), tj);
      j++
    )
      for (
        let i = cl(Math.floor(ix(Math.min(ax, ax + dx) - r)), ti);
        i < cl(Math.ceil(ix(Math.max(ax, ax + dx) + r)), ti);
        i++
      ) {
        const p = j * N + i;
        if (M[p]) continue;
        const x = X(i) - ax,
          z = X(j) - az,
          t = Math.max(0, Math.min(1, (x * dx + z * dz) / l2));
        if ((x - dx * t) ** 2 + (z - dz * t) ** 2 < r * r) M[p] = BUSY;
      }
  }
  for (let k = D.lotB.off[tile]; k < D.lotB.off[tile + 1]; k++) {
    const o = D.lotB.ix[k] * 6,
      L = D.lots,
      c = Math.cos(L[o + 2]),
      s = Math.sin(L[o + 2]),
      w = L[o + 3] / 2 + 1.5,
      d = L[o + 4] / 2 + 1.5,
      ex = Math.abs(c) * w + Math.abs(s) * d,
      ez = Math.abs(s) * w + Math.abs(c) * d;
    for (let j = cl(Math.floor(ix(L[o + 1] - ez)), tj); j < cl(Math.ceil(ix(L[o + 1] + ez)), tj); j++)
      for (let i = cl(Math.floor(ix(L[o] - ex)), ti); i < cl(Math.ceil(ix(L[o] + ex)), ti); i++) {
        const x = X(i) - L[o],
          z = X(j) - L[o + 1];
        if (Math.abs(x * c - z * s) < w && Math.abs(x * s + z * c) < d) M[j * N + i] = BUSY;
      }
  }
}
/** Free cells in the middle of a free square of 5 x 5 cells (port and industry 4 x 4). */
function core(tile) {
  const M = D.mask,
    ti = (tile % NT) * PT,
    tj = Math.floor(tile / NT) * PT,
    out = [];
  for (let j = tj; j < tj + PT; j++)
    for (let i = ti; i < ti + PT; i++) {
      if (M[j * N + i] || i < 3 || j < 3 || i > N - 4 || j > N - 4) continue;
      const h = D.use[D.zones[Math.floor((j * C) / 20) * 2400 + Math.floor((i * C) / 20)]] === 1 ? 1 : 2;
      let ok = true;
      for (let v = -h; v <= 2 && ok; v += 1)
        for (let u = -h; u <= 2; u += 1)
          if (M[(j + v) * N + i + u] === BUSY) {
            ok = false;
            break;
          }
      if (ok) out.push(j * N + i);
    }
  return out;
}

/** Ground surfaces of the blocks near a box: { k, kind, zone, G, ring }. */
function grounds(x0, z0, x1, z1) {
  const g = D.ground,
    seen = new Set(),
    o = [];
  if (!g) return o;
  for (const t of tiles(x0, z0, x1, z1))
    for (let q = g.off[t]; q < g.off[t + 1]; q++) {
      const k = g.ix[q];
      if (seen.has(k)) continue;
      seen.add(k);
      const a = g.ro[g.bi[k * 5 + 3]],
        b = g.ro[g.bi[k * 5 + 3] + 1];
      let p0 = 1e9,
        q0 = 1e9,
        p1 = -1e9,
        q1 = -1e9;
      const ring = [];
      for (let i = a; i < b; i++) {
        const x = g.P[i * 3],
          z = g.P[i * 3 + 1];
        ring.push([x, z]);
        p0 = Math.min(p0, x);
        p1 = Math.max(p1, x);
        q0 = Math.min(q0, z);
        q1 = Math.max(q1, z);
      }
      if (p0 > x1 || p1 < x0 || q0 > z1 || q1 < z0) continue;
      o.push({ k, kind: D.kind[k], ring, b: [p0, q0, p1, q1], G: null });
    }
  return o;
}
const surface = (q) =>
  (q.G ||= openGround({
    x: D.gp[D.go[q.k]],
    z: D.gp[D.go[q.k] + 1],
    p: Array.from(D.gp.subarray(D.go[q.k] + 2, D.go[q.k + 1])),
  }));
const blockAt = (B, x, z) =>
  B.find((q) => x >= q.b[0] && x <= q.b[2] && z >= q.b[1] && z <= q.b[3] && inPoly(q.ring, x, z)) || null;
/** Everything taken near a box: segments and lots as numbers. */
function around(x0, z0, x1, z1) {
  const s = new Set(),
    l = new Set(),
    S = [],
    L = [];
  for (const t of tiles(x0, z0, x1, z1)) {
    for (let k = D.segB.off[t]; k < D.segB.off[t + 1]; k++) s.add(D.segB.ix[k]);
    for (let k = D.lotB.off[t]; k < D.lotB.off[t + 1]; k++) l.add(D.lotB.ix[k]);
  }
  for (const i of s) {
    const o = i * 7,
      a = D.seg,
      r = a[o + 4];
    if (
      Math.min(a[o], a[o + 2]) - r > x1 ||
      Math.max(a[o], a[o + 2]) + r < x0 ||
      Math.min(a[o + 1], a[o + 3]) - r > z1 ||
      Math.max(a[o + 1], a[o + 3]) + r < z0
    )
      continue;
    S.push([a[o], a[o + 1], a[o + 2], a[o + 3], r, a[o + 5]]);
  }
  for (const i of l) {
    const o = i * 6,
      a = D.lots,
      r = Math.hypot(a[o + 3], a[o + 4]) / 2;
    if (a[o] - r > x1 || a[o] + r < x0 || a[o + 1] - r > z1 || a[o + 1] + r < z0) continue;
    L.push([a[o], a[o + 1], a[o + 2], a[o + 3], a[o + 4]]);
  }
  return { S, L };
}
const H90 = Math.PI / 2,
  fold = (a) => ((a % H90) + H90) % H90;
/** cells: indices of the 4 m raster that belong to this place, box: [i0, j0, i1, j1] of them, h: 1 heavy (port, industry), 2 city, 3 estate. */
function fit({ cells, box, h }) {
  const [i0, j0, i1, j1] = box,
    w0 = i1 - i0 + 1,
    bit = new Uint8Array(w0 * (j1 - j0 + 1));
  for (const k of cells) bit[(Math.floor(k / N) - j0) * w0 + (k % N) - i0] = 1;
  const x0 = i0 * C - 24000,
    z0 = j0 * C - 24000,
    x1 = (i1 + 1) * C - 24000,
    z1 = (j1 + 1) * C - 24000,
    { S, L } = around(x0 - 45, z0 - 45, x1 + 45, z1 + 45),
    B = grounds(x0, z0, x1, z1),
    out = [],
    heavy = h === 1;
  const mine = (x, z) => {
    const i = Math.floor((x + 24000) / C) - i0,
      j = Math.floor((z + 24000) / C) - j0;
    return i >= 0 && j >= 0 && i < w0 && j <= j1 - j0 && bit[j * w0 + i] === 1;
  };
  // directions of streets and lots nearby, the most common first
  const bins = new Float64Array(30),
    exact = Array.from({ length: 30 }, () => []),
    vote = (a, w) => {
      const f = fold(a),
        k = Math.min(29, Math.floor((f / H90) * 30));
      bins[k] += w;
      exact[k].push([f, w]);
    };
  for (const [ax, az, bx, bz, , kind] of S)
    if (kind === 1 || kind === 3) {
      const l = Math.hypot(bx - ax, bz - az);
      if (l > 3) vote(Math.atan2(bx - ax, bz - az), Math.min(l, 60));
    }
  for (const l of L) vote(l[2], Math.sqrt(l[3] * l[4]) * 0.7);
  const yaws = [];
  for (let n = 0; n < 3; n++) {
    let m = -1;
    for (let k = 0; k < 30; k++) if (bins[k] > 0 && (m < 0 || bins[k] > bins[m])) m = k;
    if (m < 0) break;
    const e = exact[m].sort((a, b) => b[1] - a[1])[0];
    yaws.push(e[0]);
    for (const k of [m - 1, m, m + 1]) bins[(k + 30) % 30] = 0;
  }
  if (!yaws.length) yaws.push(0);
  const cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2,
    st = 2,
    maps = yaws.map((yaw) => {
      const c = Math.cos(yaw),
        s = Math.sin(yaw),
        toU = (x, z) => (x - cx) * c - (z - cz) * s,
        toV = (x, z) => (x - cx) * s + (z - cz) * c;
      let U = 0,
        V = 0;
      for (const [x, z] of [
        [x0, z0],
        [x1, z0],
        [x1, z1],
        [x0, z1],
      ]) {
        U = Math.max(U, Math.abs(toU(x, z)));
        V = Math.max(V, Math.abs(toV(x, z)));
      }
      const nu = Math.ceil(U / st) * 2,
        nv = Math.ceil(V / st) * 2,
        F = new Uint8Array(nu * nv),
        at = (i, j) => {
          const u = (i + 0.5 - nu / 2) * st,
            v = (j + 0.5 - nv / 2) * st;
          return [cx + u * c + v * s, cz - u * s + v * c];
        };
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const p = at(i, j);
          F[j * nu + i] = mine(p[0], p[1]) ? 1 : 0;
        }
      const span = (a, b, n) => [Math.max(0, Math.floor(a / st + n / 2)), Math.min(n - 1, Math.ceil(b / st + n / 2))];
      for (const [ax, az, bx, bz, r0] of S) {
        const r = r0 + 1.6,
          a = [toU(ax, az), toV(ax, az)],
          b = [toU(bx, bz), toV(bx, bz)],
          [p, q] = span(Math.min(a[0], b[0]) - r, Math.max(a[0], b[0]) + r, nu),
          [e, f] = span(Math.min(a[1], b[1]) - r, Math.max(a[1], b[1]) + r, nv),
          dx = b[0] - a[0],
          dz = b[1] - a[1],
          l2 = dx * dx + dz * dz || 1;
        for (let j = e; j <= f; j++)
          for (let i = p; i <= q; i++) {
            if (!F[j * nu + i]) continue;
            const x = (i + 0.5 - nu / 2) * st - a[0],
              z = (j + 0.5 - nv / 2) * st - a[1],
              t = Math.max(0, Math.min(1, (x * dx + z * dz) / l2));
            if ((x - dx * t) ** 2 + (z - dz * t) ** 2 < r * r) F[j * nu + i] = 0;
          }
      }
      const o = { yaw, c, s, nu, nv, F, at };
      for (const l of L) stamp(o, l, 1.7);
      return o;
    });
  function stamp(m, l, g) {
    const { c, s, nu, nv, F } = m,
      u0 = (l[0] - cx) * c - (l[1] - cz) * s,
      v0 = (l[0] - cx) * s + (l[1] - cz) * c,
      a = l[2] - m.yaw,
      k = Math.cos(a),
      q = Math.sin(a),
      w = l[3] / 2 + g,
      d = l[4] / 2 + g,
      eu = Math.abs(k) * w + Math.abs(q) * d,
      ev = Math.abs(q) * w + Math.abs(k) * d;
    for (
      let j = Math.max(0, Math.floor((v0 - ev) / st + nv / 2));
      j <= Math.min(nv - 1, Math.ceil((v0 + ev) / st + nv / 2));
      j++
    )
      for (
        let i = Math.max(0, Math.floor((u0 - eu) / st + nu / 2));
        i <= Math.min(nu - 1, Math.ceil((u0 + eu) / st + nu / 2));
        i++
      ) {
        const u = (i + 0.5 - nu / 2) * st - u0,
          v = (j + 0.5 - nv / 2) * st - v0;
        if (Math.abs(u * k - v * q) < w && Math.abs(u * q + v * k) < d) F[j * nu + i] = 0;
      }
  }
  /** Best rectangle of a map: area counts up to the largest yard, long thin ones count less. */
  const big = heavy
    ? [
        [56, 38],
        [50, 34],
        [44, 40],
        [60, 30],
        [40, 28],
        [52, 26],
      ]
    : [
        [27, 21],
        [24, 18],
        [30, 16],
      ];
  let LONG = 1,
    DEEP = 1;
  const MIN = heavy ? 6 : 5,
    best = (m) => {
      const { nu, nv, F } = m,
        H = new Int32Array(nu + 1);
      let b = null;
      for (let j = 0; j < nv; j++) {
        for (let i = 0; i < nu; i++) H[i] = F[j * nu + i] ? H[i] + 1 : 0;
        const sk = [];
        for (let i = 0; i <= nu; i++) {
          while (sk.length && H[sk[sk.length - 1]] >= (i === nu ? 0 : H[i])) {
            const d = H[sk.pop()],
              l = sk.length ? sk[sk.length - 1] + 1 : 0,
              w = i - l;
            if (Math.min(w, d) < MIN) continue;
            const W = Math.min(Math.max(w, d), LONG),
              E = Math.min(Math.min(w, d), DEEP),
              a = W * E * Math.min(1, 0.45 + E / W);
            if (!b || a > b.a) b = { a, i: l, j: j - d + 1, w, d };
          }
          sk.push(i);
        }
      }
      return b;
    };
  const kindAt = (x, z) => {
      let d = 1e9,
        k = 0;
      for (const [ax, az, bx, bz, r, q] of S) {
        const dx = bx - ax,
          dz = bz - az,
          t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))),
          e = Math.hypot(x - ax - dx * t, z - az - dz * t) - r;
        if (e < d) {
          d = e;
          k = q;
        }
      }
      return [d, k];
    },
    inLot = (x, z) =>
      L.some((l) => {
        const c = Math.cos(l[2]),
          s = Math.sin(l[2]);
        return (
          Math.abs((x - l[0]) * c - (z - l[1]) * s) < l[3] / 2 && Math.abs((x - l[0]) * s + (z - l[1]) * c) < l[4] / 2
        );
      });
  const height = (x, z) => {
    const q = blockAt(B, x, z),
      y = q ? groundAt(surface(q), x, z) : NaN;
    return Number.isFinite(y) ? y : T.at(x, z);
  };
  let fails = 0;
  for (let n = 0; n < 60 && fails < 8; n++) {
    [LONG, DEEP] = big[(n * 5 + cells[0]) % big.length];
    let b = null,
      m = null;
    for (const q of maps) {
      const r = best(q);
      if (r && (!b || r.a > b.a * 1.02)) {
        b = r;
        m = q;
      }
    }
    if (!b || b.a * st * st < (heavy ? 190 : out.length ? 170 : 300)) break;
    // too large: cut into yards of a common size, so that a big plot carries several uses
    const cut = (n, max) => {
        if (n <= max) return n;
        const k = Math.ceil(n / max);
        return Math.max(MIN, Math.floor(n / k));
      },
      long = b.w >= b.d,
      W = cut(b.w, long ? LONG : DEEP),
      E = cut(b.d, long ? DEEP : LONG);
    let i = b.i,
      j = b.j,
      w = W,
      d = E;
    const mid = (i, j, w, d) => {
      const p = m.at(i - 0.5 + w / 2, j - 0.5 + d / 2);
      return p;
    };
    // slope: at most 1.3 m (small ones 0.8 m) of difference under one yard, else half of it
    let lo, hi;
    for (let k = 0; ; k++) {
      lo = 1e9;
      hi = -1e9;
      let ya = 0,
        yb = 0,
        za = 0,
        zb = 0;
      for (let a = 0; a <= 6; a++)
        for (let e = 0; e <= 6; e++) {
          const p = m.at(i - 0.5 + (w * a) / 6, j - 0.5 + (d * e) / 6),
            y = height(p[0], p[1]);
          lo = Math.min(lo, y);
          hi = Math.max(hi, y);
          if (a < 3) ya += y;
          if (a > 3) yb += y;
          if (e < 3) za += y;
          if (e > 3) zb += y;
        }
      if (hi - lo <= Math.min(1.3, 0.55 + Math.min(w, d) * st * 0.03) || k > 3) break;
      if (Math.abs(ya - yb) > Math.abs(za - zb) ? w >= 2 * MIN : w >= 2 * MIN && d < 2 * MIN) w = w >> 1;
      else if (d >= 2 * MIN) d = d >> 1;
      else break;
    }
    const c0 = mid(i, j, w, d),
      blk = blockAt(B, c0[0], c0[1]),
      bad =
        hi - lo > 1.5 ||
        lo < 0.5 ||
        (blk
          ? !(heavy ? blk.kind <= 5 : blk.kind <= 3 || (h === 3 && blk.kind <= 5)) ||
            [
              [0, 0],
              [w, 0],
              [w, d],
              [0, d],
            ].some(([a, e]) => {
              const p = m.at(i - 0.5 + a, j - 0.5 + e);
              return blockAt(B, p[0], p[1]) !== blk;
            })
          : !heavy ||
            [
              [0, 0],
              [w, 0],
              [w, d],
              [0, d],
            ].some(([a, e]) => {
              const p = m.at(i - 0.5 + a, j - 0.5 + e);
              return blockAt(B, p[0], p[1]);
            }));
    const yaw = m.yaw,
      rw = w * st - 0.6,
      rd = d * st - 0.6;
    if (bad) {
      for (const q of maps) stamp(q, [c0[0], c0[1], yaw, rw, rd], 0.2);
      fails++;
      continue;
    }
    // the front: the side with the shortest free way to a street
    let F = null;
    for (let k = 0; k < 4; k++) {
      const a = yaw + k * H90,
        half = (k % 2 ? rw : rd) / 2,
        wide = k % 2 ? rd : rw,
        nx = Math.sin(a),
        nz = Math.cos(a);
      for (const f of [0, -0.28, 0.28]) {
        const px = c0[0] + nx * half + nz * f * wide,
          pz = c0[1] + nz * half - nx * f * wide;
        let r = 99,
          hit = false;
        for (let t = 0.4; t < 40; t += 1.5) {
          const x = px + nx * t,
            z = pz + nz * t;
          if (inLot(x, z)) break;
          const [e, kind] = kindAt(x, z);
          if (e < 0.6) {
            if (kind === 1 || kind === 2) {
              r = t;
              hit = true;
            }
            break;
          }
        }
        const v = r + (f ? 3 : 0) - Math.min(8, wide * 0.08);
        if (!F || v < F.v) F = { v, k, f: f * wide, r, hit };
      }
    }
    const a = yaw + F.k * H90,
      fw = F.k % 2 ? rd : rw,
      fd = F.k % 2 ? rw : rd,
      fy = height(c0[0] + (Math.sin(a) * fd) / 2, c0[1] + (Math.cos(a) * fd) / 2),
      [wd, wk] = kindAt(c0[0], c0[1]);
    let water = 0;
    for (let k = 0; k < 12 && D.water; k++) {
      const e = (k / 12) * Math.PI * 2,
        r = Math.max(rw, rd) / 2 + 45;
      if (
        D.water[
          Math.round((c0[1] + Math.cos(e) * r + 24000) / 10) * NG + Math.round((c0[0] + Math.sin(e) * r + 24000) / 10)
        ]
      )
        water++;
    }
    void wd;
    void wk;
    out.push({
      x: c0[0],
      z: c0[1],
      yaw: a,
      w: fw,
      d: fd,
      lo,
      hi,
      fy,
      open: F.hit ? F.r : -1,
      gate: F.f,
      water: water > 1 ? 1 : 0,
      rail: S.some(
        (s) =>
          s[5] === 3 && Math.hypot((s[0] + s[2]) / 2 - c0[0], (s[1] + s[3]) / 2 - c0[1]) < Math.max(rw, rd) / 2 + 40,
      )
        ? 1
        : 0,
      block: blk ? blk.k : -1,
      h,
    });
    for (const q of maps)
      stamp(
        q,
        [c0[0], c0[1], yaw, rw, rd],
        !heavy ? 2.2 : Math.min(rw, rd) > 44 ? 7 : Math.min(rw, rd) > 24 ? 3.6 : 1.7,
      );
  }
  return out;
}
/** Dead end of a street in the open: { x, z, dx, dz (outwards) } -> free circle in front of it, straight on or a little to one side, or null. */
function dead(e) {
  const A = around(e.x - 40, e.z - 40, e.x + 40, e.z + 40),
    B = grounds(e.x - 26, e.z - 26, e.x + 26, e.z + 26);
  for (const R of [7.4, 6.2])
    for (const o of [0, 2.4, -2.4, 4.4, -4.4]) {
      const f = Math.sqrt(R * R - o * o) - 0.6,
        q = circle(e, A, B, R, e.x + e.dx * f - e.dz * o, e.z + e.dz * f + e.dx * o);
      if (q) return q;
    }
  return null;
}
function circle({ x, z, dx, dz }, { S, L }, B, R, cx, cz) {
  const blk = blockAt(B, cx, cz);
  if (!blk || blk.kind === 6 || blk.kind === 8) return null;
  for (const l of L) {
    const c = Math.cos(l[2]),
      s = Math.sin(l[2]),
      u = Math.max(0, Math.abs((cx - l[0]) * c - (cz - l[1]) * s) - l[3] / 2),
      v = Math.max(0, Math.abs((cx - l[0]) * s + (cz - l[1]) * c) - l[4] / 2);
    if (Math.hypot(u, v) < R + 1.2) return null;
  }
  for (const [ax, az, bx, bz, r] of S) {
    const ex = bx - ax,
      ez = bz - az,
      t = Math.max(0, Math.min(1, ((cx - ax) * ex + (cz - az) * ez) / (ex * ex + ez * ez || 1))),
      px = ax + ex * t,
      pz = az + ez * t,
      ahead = (px - x) * dx + (pz - z) * dz,
      off = Math.abs((px - x) * dz - (pz - z) * dx);
    if (Math.hypot(cx - px, cz - pz) - r < R - 0.2 && !(ahead < 0.6 && off < 1.5)) return null;
  } // the street itself lies behind the end
  const G = surface(blk);
  let lo = 1e9,
    hi = -1e9;
  for (let k = 0; k <= 12; k++) {
    const a = (k / 12) * Math.PI * 2,
      y = groundAt(G, cx + (k < 12 ? Math.cos(a) * (R + 0.5) : 0), cz + (k < 12 ? Math.sin(a) * (R + 0.5) : 0));
    if (!Number.isFinite(y)) {
      if (Math.cos(a) * dx + Math.sin(a) * dz < -0.35) continue;
      return null;
    }
    lo = Math.min(lo, y);
    hi = Math.max(hi, y);
  }
  if (hi - lo > 1.6) return null;
  const g = [],
    cm = (v) => Math.round(v * 100);
  for (let t = 0; t < G.T.length; t += 3) {
    const q = [0, 1, 2].map((k) => G.T[t + k]),
      X = q.map((i) => G.P[i][0]),
      Z = q.map((i) => G.P[i][1]);
    if (
      Math.min(...X) > cx + R + 1 ||
      Math.max(...X) < cx - R - 1 ||
      Math.min(...Z) > cz + R + 1 ||
      Math.max(...Z) < cz - R - 1
    )
      continue;
    for (const i of q) g.push(cm(G.P[i][0] - cx), cm(G.Y[i]), cm(G.P[i][1] - cz));
  }
  return { x: cx, z: cz, r: R, a: Math.atan2(dx, dz), g };
}
