// Plan alignments on a coarse picture of the land: corridor search for the named roads, curves with a minimum radius.
import { HM, WORLD } from '../../core/constants.js';
import { catmull, resample, dist2 } from '../../core/geo.js';
import { obstacles, inBox } from './corridors.mjs';

/** The land at 20 m: Y smoothed height, W water (0 none, 1 sea, 2 river or stream, 3 lake, 4 canal), O 1 = inside an obstacle (park, pad, yard) with `grow` metres around it. */
export class Land {
  constructor(H, W, { grow = 3, skip = () => false } = {}) {
    const n = (this.n = 2401),
      hw = HM.n;
    this.Y = new Float32Array(n * n);
    this.W = new Uint8Array(n * n);
    this.O = new Uint8Array(n * n);
    const d = H.d;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const a = Math.min(hw - 2, Math.max(1, i * 2)),
          b = Math.min(hw - 2, Math.max(1, j * 2)),
          k = b * hw + a,
          q = j * n + i;
        this.Y[q] = (d[k] * 2 + d[k - 1] + d[k + 1] + d[k - hw] + d[k + hw]) / 6;
        this.W[q] = W[k] || W[k - 1] || W[k - hw];
      }
    this.obs = obstacles().filter((o) => !skip(o));
    for (const o of this.obs)
      this.block((x, z) => inBox(o, x, z, grow), o.x, o.z, Math.hypot(o.w, o.d) / 2 + grow + 20, 1);
  }
  /** Marks the cells where test(x, z) holds. */
  block(test, x, z, r, v) {
    const n = this.n,
      c = (u) => (u + WORLD.half) / 20;
    for (let j = Math.max(0, Math.floor(c(z - r))); j <= Math.min(n - 1, c(z + r)); j++)
      for (let i = Math.max(0, Math.floor(c(x - r))); i <= Math.min(n - 1, c(x + r)); i++)
        if (test(i * 20 - WORLD.half, j * 20 - WORLD.half)) this.O[j * n + i] = v;
  }
  /** s(x, z): height averaged over about 110 m, the ground as a road through hills sees it. Made once by blur(). */
  blur() {
    const n = this.n,
      A = this.Y.slice(),
      B = new Float32Array(n * n);
    for (let it = 0; it < 2; it++) {
      for (const [S, D, d, m] of [
        [A, B, 1, n],
        [B, A, n, 1],
      ])
        for (let q = 0; q < n; q++) {
          const o = q * m;
          let s = S[o] * 3 + S[o + d] + S[o + 2 * d];
          for (let i = 0; i < n; i++) {
            D[o + i * d] = s / 5;
            s += S[o + Math.min(n - 1, i + 3) * d] - S[o + Math.max(0, i - 2) * d];
          }
        }
    }
    this.S = A;
    // the same average over dry land only, for the heights of roads: beside a quay the sea bed must not pull a road below the sea
    const w = Float32Array.from(this.W, (v, q) =>
        v === 1 || this.W[q + 1] === 1 || this.W[q + n] === 1 || this.Y[q] < 0 ? 0 : 1,
      ),
      G = this.Y.map((y, q) => y * w[q]),
      T = new Float32Array(n * n);
    for (const F of [G, w])
      for (let it = 0; it < 2; it++)
        for (const [S, D, d, m] of [
          [F, T, 1, n],
          [T, F, n, 1],
        ])
          for (let q = 0; q < n; q++) {
            const o = q * m;
            let s = S[o] * 3 + S[o + d] + S[o + 2 * d];
            for (let i = 0; i < n; i++) {
              D[o + i * d] = s / 5;
              s += S[o + Math.min(n - 1, i + 3) * d] - S[o + Math.max(0, i - 2) * d];
            }
          }
    this.G = G.map((v, q) => (w[q] > 0.02 ? v / w[q] : A[q]));
  }
  g(x, z) {
    const Y = this.Y;
    this.Y = this.G;
    const h = this.h(x, z);
    this.Y = Y;
    return h;
  }
  s(x, z) {
    const Y = this.Y;
    this.Y = this.S;
    const h = this.h(x, z);
    this.Y = Y;
    return h;
  }
  k(x, z) {
    const n = this.n,
      i = Math.round((x + WORLD.half) / 20),
      j = Math.round((z + WORLD.half) / 20);
    return (j < 0 ? 0 : j >= n ? n - 1 : j) * n + (i < 0 ? 0 : i >= n ? n - 1 : i);
  }
  wet(x, z) {
    return this.W[this.k(x, z)];
  }
  hit(x, z) {
    return this.O[this.k(x, z)] === 1;
  }
  /** Obstacle under a road of the given half width at (x, z) with heading (dx, dz)? */
  tight(x, z, dx, dz, w = 13) {
    return this.hit(x, z) || this.hit(x + dz * w, z - dx * w) || this.hit(x - dz * w, z + dx * w);
  }
  h(x, z) {
    const n = this.n,
      u = Math.min(n - 1.001, Math.max(0, (x + WORLD.half) / 20)),
      v = Math.min(n - 1.001, Math.max(0, (z + WORLD.half) / 20)),
      i = u | 0,
      j = v | 0,
      f = u - i,
      g = v - j,
      k = j * n + i,
      Y = this.Y;
    return (Y[k] * (1 - f) + Y[k + 1] * f) * (1 - g) + (Y[k + n] * (1 - f) + Y[k + n + 1] * f) * g;
  }
  grad(x, z, d = 40) {
    return [(this.h(x + d, z) - this.h(x - d, z)) / (2 * d), (this.h(x, z + d) - this.h(x, z - d)) / (2 * d)];
  }
}

/** Distance to the nearest of some lines and the direction there, for many questions: at(x, z) -> { d, dx, dz } (d up to `rad`). */
export class Near {
  constructor(lines, rad) {
    const c = (this.c = 40),
      n = (this.n = Math.ceil(WORLD.size / c) + 1),
      R = Math.ceil(rad / c);
    this.I = new Int32Array(n * n).fill(-1);
    const D = new Float32Array(n * n).fill(1e9);
    this.P = [];
    for (const l of lines) {
      const p = resample(l, 40);
      for (let i = 1; i < p.length; i++) {
        const k = this.P.length;
        this.P.push([p[i - 1], p[i]]);
        const u = Math.round((p[i][0] + WORLD.half) / c),
          v = Math.round((p[i][1] + WORLD.half) / c);
        for (let b = Math.max(0, v - R); b <= Math.min(n - 1, v + R); b++)
          for (let a = Math.max(0, u - R); a <= Math.min(n - 1, u + R); a++) {
            const d = (a - u) ** 2 + (b - v) ** 2;
            if (d <= R * R && d < D[b * n + a]) {
              D[b * n + a] = d;
              this.I[b * n + a] = k;
            }
          }
      }
    }
  }
  at(x, z) {
    const n = this.n,
      u = Math.round((x + WORLD.half) / this.c),
      v = Math.round((z + WORLD.half) / this.c),
      i0 = u < 0 || v < 0 || u >= n || v >= n ? -1 : this.I[v * n + u];
    if (i0 < 0) return { d: 1e9, dx: 0, dz: 0 };
    let o = { d: 1e9, dx: 0, dz: 0 };
    for (let k = Math.max(0, i0 - 1); k <= Math.min(this.P.length - 1, i0 + 1); k++) {
      const [a, b] = this.P[k],
        ex = b[0] - a[0],
        ez = b[1] - a[1],
        l = Math.hypot(ex, ez) || 1,
        t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (l * l))),
        d = Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t);
      if (d < o.d) o = { d, dx: ex / l, dz: ez / l };
    }
    return o;
  }
}

/** Best course of a road near a guide line: dynamic programming over the sideways distance from the guide (state: distance and its last change, so that sharp bends cost).
 *  way: points [[x, z]...] in metres. o: reach, gmax, ends (free distance at the two ends, metres), bonus(x, z, dx, dz) metres saved per metre, penalty(x, z, dx, dz) cost per metre,
 *  water: cost per metre by kind. Returns the line, points about 60 m apart. */
export function alignRoute(way, land, o = {}) {
  const { reach = 350, gmax = 0.05, ends = [0, 0], bonus = () => 0, penalty = () => 0, water = [0, 90, 9, 160, 9] } = o,
    DS = 60,
    ST = 15,
    G = resample(catmull(way, DS), DS),
    n = G.length,
    K = Math.max(1, Math.round(reach / ST)),
    M = 2 * K + 1,
    D = 3,
    Q = 2 * D + 1;
  const N = G.map((p, i) => {
      const a = G[Math.max(0, i - 1)],
        b = G[Math.min(n - 1, i + 1)],
        l = dist2(a, b) || 1;
      return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
    }),
    at = (i, k) => [G[i][0] + N[i][0] * (k - K) * ST, G[i][1] + N[i][1] * (k - K) * ST];
  const Y = G.map((_, i) => Float32Array.from({ length: M }, (_, k) => land.h(...at(i, k)))),
    seg = (i, k, q) => {
      const a = at(i, k),
        b = at(i + 1, q),
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        l = Math.hypot(dx, dz) || 1,
        u = dx / l,
        v = dz / l;
      let c = 1;
      for (const t of [0.25, 0.6, 0.95]) {
        const x = a[0] + dx * t,
          z = a[1] + dz * t,
          w = land.wet(x, z);
        c +=
          (water[w] +
            (land.hit(x, z) ? 60 : land.hit(x + v * 17, z - u * 17) || land.hit(x - v * 17, z + u * 17) ? 25 : 0) +
            penalty(x, z, u, v)) /
          3;
        if (w) continue;
        const [gx, gz] = land.grad(x, z);
        c += (Math.min(1.5, Math.abs(gx * v - gz * u)) * 1.6) / 3;
      }
      if (!land.wet(...a) && !land.wet(...b)) {
        const g = Math.abs(Y[i + 1][q] - Y[i][k]) / l / gmax;
        c += 0.5 * g * g + (g > 1.3 ? (g - 1.3) * 3 : 0);
      }
      c -= bonus((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, u, v);
      return l * Math.max(0.12, c + 0.25 * (((q - K) * ST) / reach) ** 2);
    };
  let cost = new Float64Array(M * Q).fill(1e15);
  const from = [],
    e0 = Math.min(K, Math.round(ends[0] / ST)),
    e1 = Math.min(K, Math.round(ends[1] / ST));
  for (let k = K - e0; k <= K + e0; k++) for (let d = 0; d < Q; d++) cost[k * Q + d] = Math.abs(k - K) * 4;
  for (let i = 0; i < n - 1; i++) {
    const nx = new Float64Array(M * Q).fill(1e15),
      fr = new Int16Array(M * Q).fill(-1);
    for (let k = 0; k < M; k++) {
      let any = false;
      for (let d = 0; d < Q; d++) if (cost[k * Q + d] < 1e14) any = true;
      if (!any) continue;
      for (let e = 0; e < Q; e++) {
        const q = k + e - D;
        if (q < 0 || q >= M) continue;
        const s = seg(i, k, q);
        for (let d = 0; d < Q; d++) {
          const c = cost[k * Q + d];
          if (c > 1e14) continue;
          const dd = Math.abs(e - d),
            v = c + s + 7 * dd * dd + (dd > 2 ? 400 : 0);
          if (v < nx[q * Q + e]) {
            nx[q * Q + e] = v;
            fr[q * Q + e] = k * Q + d;
          }
        }
      }
    }
    from.push(fr);
    cost = nx;
  }
  let b = -1,
    bc = 1e15;
  for (let k = K - e1; k <= K + e1; k++)
    for (let d = 0; d < Q; d++)
      if (cost[k * Q + d] + Math.abs(k - K) * 4 < bc) {
        bc = cost[k * Q + d] + Math.abs(k - K) * 4;
        b = k * Q + d;
      }
  if (b < 0) return G;
  const off = new Array(n);
  for (let i = n - 1; i >= 0; i--) {
    off[i] = (b / Q) | 0;
    if (i) b = from[i - 1][b];
  }
  return G.map((_, i) => at(i, off[i]));
}

/** Gives a line of points (about 10 to 25 m apart) curves of at least rmin(i) metres by moving neighbours against each other. fix(i): point stays. Straight parts stay as they are. */
export function fair(p, rmin, { fix = () => false, it = 400, soft = 0 } = {}) {
  const n = p.length,
    F = Uint8Array.from(p, (_, i) => (i === 0 || i === n - 1 || fix(i) ? 1 : 0)),
    P = p.map((q) => [q[0], q[1]]),
    R = typeof rmin === 'function' ? rmin : () => rmin,
    org = soft ? p : null;
  let act = new Uint8Array(n).fill(1),
    nx = new Uint8Array(n); // only the places that still bend too much are worked on
  for (let k = 0; k < it; k++) {
    let bad = 0;
    nx.fill(0);
    for (let j = 1; j < n - 1; j++) {
      const i = k & 1 ? n - 1 - j : j;
      if (!act[i]) continue;
      const A = P[i - 1],
        B = P[i],
        C = P[i + 1],
        ux = B[0] - A[0],
        uz = B[1] - A[1],
        vx = C[0] - B[0],
        vz = C[1] - B[1],
        la = Math.hypot(ux, uz) || 1e-6,
        lb = Math.hypot(vx, vz) || 1e-6,
        t = Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)),
        lim = (la + lb) / 2 / (R(i) * 1.12);
      if (t <= lim) continue;
      bad++;
      for (let q = Math.max(0, i - 2); q <= Math.min(n - 1, i + 2); q++) nx[q] = 1;
      const w = la / (la + lb),
        cx = A[0] + (C[0] - A[0]) * w - B[0],
        cz = A[1] + (C[1] - A[1]) * w - B[1],
        f = Math.min(0.5, ((t - lim) / t) * 0.6),
        fa = F[i - 1] ? 0 : 1,
        fb = F[i] ? 0 : 1,
        fc = F[i + 1] ? 0 : 1,
        s = fb + (fa + fc) / 2 || 1;
      if (fb) {
        B[0] += (cx * f * 1.5) / s;
        B[1] += (cz * f * 1.5) / s;
      }
      if (fa) {
        A[0] -= (cx * f * 0.75) / s;
        A[1] -= (cz * f * 0.75) / s;
      }
      if (fc) {
        C[0] -= (cx * f * 0.75) / s;
        C[1] -= (cz * f * 0.75) / s;
      }
    }
    if (org)
      for (let i = 1; i < n - 1; i++)
        if (!F[i]) {
          P[i][0] += (org[i][0] - P[i][0]) * soft;
          P[i][1] += (org[i][1] - P[i][1]) * soft;
        }
    if (!bad) break;
    if (!org) [act, nx] = [nx, act];
  }
  return P;
}
/** Smallest radius of a line measured over about `span` metres on both sides of every point. */
export function minRadius(p, span = 20) {
  const q = resample(p, span);
  let r = 1e9;
  for (let i = 1; i < q.length - 1; i++) {
    const a = q[i - 1],
      b = q[i],
      c = q[i + 1],
      t = Math.abs(
        Math.atan2(
          (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]),
          (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]),
        ),
      );
    if (t > 1e-4) r = Math.min(r, (dist2(a, b) + dist2(b, c)) / 2 / t);
  }
  return r;
}
