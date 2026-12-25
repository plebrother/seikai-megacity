// Navigation for ships: water depth, clearance to land, route search, smooth tracks. Pure JS (browser and verify/boats.mjs).
//   Nav.route(points, opt)   shortest safe way through the points on a 100 m grid of the bay, pulled straight and rounded with the turning radius
//   Track                    points every `ds` metres: at(s, out) = [x, z, water level], pose with heading from the chord between bow and stern
export const lerp = (a, b, t) => a + (b - a) * t,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const RES = 100,
  NX = 481,
  X0 = -24000,
  Z0 = 6000,
  NZ = 361,
  HALF = 24000,
  FAR = 1e6;

export class Track {
  /** P: [[x, z], ...], resampled to about `ds`. closed: runs in a circle. level(x, z): water height, default 0. */
  constructor(P, ds, { closed = false, level = null } = {}) {
    if (closed) P = [...P, P[0]];
    const acc = [0];
    for (let i = 1; i < P.length; i++) acc.push(acc[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const L = (this.len = acc.at(-1)),
      n = (this.n = Math.max(1, Math.round(L / ds)));
    this.ds = L / n;
    this.closed = closed;
    const D = (this.d = new Float32Array((n + 1) * 3));
    let k = 1,
      y = 0;
    for (let i = 0; i <= n; i++) {
      const s = Math.min(L, i * this.ds);
      while (k < P.length - 1 && acc[k] < s) k++;
      const u = clamp((s - acc[k - 1]) / (acc[k] - acc[k - 1] || 1), 0, 1),
        x = lerp(P[k - 1][0], P[k][0], u),
        z = lerp(P[k - 1][1], P[k][1], u);
      if (level) y = level(x, z) ?? y;
      D[i * 3] = x;
      D[i * 3 + 1] = z;
      D[i * 3 + 2] = y;
    }
  }
  at(s, o) {
    const D = this.d,
      n = this.n;
    if (this.closed) s -= Math.floor(s / this.len) * this.len;
    const u = s / this.ds,
      i = u < 0 ? 0 : u >= n ? n - 1 : Math.floor(u),
      f = u - i,
      k = i * 3; // beyond the ends: straight on
    o[0] = D[k] + (D[k + 3] - D[k]) * f;
    o[1] = D[k + 1] + (D[k + 4] - D[k + 1]) * f;
    o[2] = D[k + 2] + (D[k + 5] - D[k + 2]) * clamp(f, 0, 1);
    return o;
  }
}
/** Rounds the corners of a polyline with radius R (less where the legs are short). */
export function fillet(P, R, ds = 10, closed = false) {
  const n = P.length,
    out = closed ? [] : [P[0]],
    len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {
    const p = P[(i + n - 1) % n],
      q = P[i],
      r = P[(i + 1) % n],
      la = len(p, q),
      lb = len(q, r);
    if (la < 0.01 || lb < 0.01) continue;
    const ax = (q[0] - p[0]) / la,
      az = (q[1] - p[1]) / la,
      bx = (r[0] - q[0]) / lb,
      bz = (r[1] - q[1]) / lb,
      turn = Math.atan2(ax * bz - az * bx, ax * bx + az * bz),
      h = Math.abs(turn) / 2;
    if (h < 0.004) {
      out.push(q);
      continue;
    }
    const t = Math.min(
        R * Math.tan(Math.min(h, 1.5)),
        (i > 1 || closed ? 0.5 : 0.95) * la,
        (i < n - 2 || closed ? 0.5 : 0.95) * lb,
      ),
      rr = t / Math.tan(Math.min(h, 1.5)),
      m = Math.max(2, Math.ceil((rr * 2 * h) / ds)),
      s = Math.sign(turn),
      cx = q[0] - ax * t - az * rr * s,
      cz = q[1] - az * t + ax * rr * s;
    for (let k = 0; k <= m; k++) {
      const a = (turn * k) / m,
        c = Math.cos(a),
        d = Math.sin(a),
        vx = az * rr * s,
        vz = -ax * rr * s;
      out.push([cx + vx * c - vz * d, cz + vx * d + vz * c]);
    }
  }
  if (!closed) out.push(P[n - 1]);
  return out;
}
/** Moves a polyline sideways, positive = to starboard. f(s, length) metres. */
export function shift(P, f) {
  const n = P.length,
    acc = [0];
  for (let i = 1; i < n; i++) acc.push(acc[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  return P.map((p, i) => {
    const a = P[Math.max(0, i - 1)],
      b = P[Math.min(n - 1, i + 1)],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      o = f(acc[i], acc[n - 1], i);
    return [p[0] - ((b[1] - a[1]) / l) * o, p[1] + ((b[0] - a[0]) / l) * o];
  });
}
/** Points at even spacing. */
export function even(P, ds) {
  const t = new Track(P, ds),
    o = [],
    q = [0, 0, 0];
  for (let i = 0; i <= t.n; i++) {
    t.at(i * t.ds, q);
    o.push([q[0], q[1]]);
  }
  return o;
}

export class Nav {
  /** field: WaterField of water-geometry.js, ground: { at(x, z) }, low: [[x0, z0, x1, z1, free height], ...] bridges over the sea. Run scan() before the first route. */
  constructor(field, ground, low = []) {
    this.f = field;
    this.g = ground;
    this.low = low;
    this.keep = [];
    this.walls = [];
    this.maps = new Map();
    this.depthMap = new Float32Array(NX * NZ).fill(40);
  }
  /** Sounds the bay, a few rows per step. */
  *scan() {
    const D = this.depthMap;
    for (let j = 0; j < NZ; j++) {
      const z = Z0 + j * RES;
      if (z > HALF - 50) break;
      if (j % 6 === 5) yield;
      for (let i = 0; i < NX; i++) {
        const x = clamp(X0 + i * RES, -23950, 23950);
        let d = 40;
        for (let k = 0; k < 5; k++) {
          d = Math.min(d, this.depth(x + (k & 1 ? 1 : -1) * (k < 4 ? 30 : 0), z + (k & 2 ? 1 : -1) * (k < 4 ? 30 : 0)));
          if (d <= 0) break;
        }
        D[j * NX + i] = d;
      }
    }
  }
  /** Depth of water, 0 on land. */
  depth(x, z) {
    if (z > HALF - 1 || Math.abs(x) > HALF - 1) return z > 21000 ? 40 : 0;
    const l = this.f.level(x, z);
    return l === null ? 0 : Math.max(0, l - this.g.at(x, z));
  }
  /** Keeps routes away from something that is built or moored in the sea: a line with a radius. */
  block(x0, z0, x1, z1, r) {
    this.keep.push([x0, z0, x1, z1, r]);
    this.maps.clear();
  }
  /** A line that no route may cross, not even close to its ends (wharves, breakwaters). */
  wall(x0, z0, x1, z1) {
    this.walls.push([x0, z0, x1, z1]);
    this.maps.clear();
  }
  /** Distance in metres to the next obstacle for ships that need `need` metres of water and `air` metres below bridges. */
  clearance(need, air = 0) {
    const key = need + '|' + this.low.filter((l) => l[4] < air + 2).length;
    let C = this.maps.get(key);
    if (C) return C;
    const D = this.depthMap;
    C = new Float32Array(NX * NZ).fill(FAR);
    this.maps.set(key, C);
    for (let k = 0; k < C.length; k++) if (D[k] < need) C[k] = 0;
    const line = ([x0, z0, x1, z1], r, v = 0) => {
      const i0 = Math.max(0, Math.floor((Math.min(x0, x1) - r - X0) / RES)),
        i1 = Math.min(NX - 1, Math.ceil((Math.max(x0, x1) + r - X0) / RES)),
        j0 = Math.max(0, Math.floor((Math.min(z0, z1) - r - Z0) / RES)),
        j1 = Math.min(NZ - 1, Math.ceil((Math.max(z0, z1) + r - Z0) / RES)),
        dx = x1 - x0,
        dz = z1 - z0,
        l2 = dx * dx + dz * dz || 1;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const x = X0 + i * RES - x0,
            z = Z0 + j * RES - z0,
            t = clamp((x * dx + z * dz) / l2, 0, 1);
          if (Math.hypot(x - dx * t, z - dz * t) < r) C[j * NX + i] = v;
        }
    };
    for (const k of this.keep) line(k, k[4]);
    for (const l of this.low) if (l[4] < air + 2) line(l, 75, -100);
    for (const w of this.walls) line(w, 75, -20); // never below a low bridge, not even close to a berth
    const a = RES,
      b = RES * Math.SQRT2;
    for (let j = 0; j < NZ; j++)
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        let v = C[k];
        if (i) v = Math.min(v, C[k - 1] + a);
        if (j) {
          v = Math.min(v, C[k - NX] + a);
          if (i) v = Math.min(v, C[k - NX - 1] + b);
          if (i < NX - 1) v = Math.min(v, C[k - NX + 1] + b);
        }
        C[k] = v;
      }
    for (let j = NZ - 1; j >= 0; j--)
      for (let i = NX - 1; i >= 0; i--) {
        const k = j * NX + i;
        let v = C[k];
        if (i < NX - 1) v = Math.min(v, C[k + 1] + a);
        if (j < NZ - 1) {
          v = Math.min(v, C[k + NX] + a);
          if (i < NX - 1) v = Math.min(v, C[k + NX + 1] + b);
          if (i) v = Math.min(v, C[k + NX - 1] + b);
        }
        C[k] = v;
      }
    return C;
  }
  free(C, x, z) {
    const u = clamp((x - X0) / RES, 0, NX - 1.001),
      v = clamp((z - Z0) / RES, 0, NZ - 1.001),
      i = u | 0,
      j = v | 0,
      k = j * NX + i,
      f = u - i,
      g = v - j;
    return lerp(lerp(C[k], C[k + 1], f), lerp(C[k + NX], C[k + NX + 1], f), g);
  }
  /**
   * Way through P = [[x, z], ...]. need: depth, air: height above water, clear: wanted distance to obstacles, R: turning radius.
   * Close to the two ends the distance may shrink. Returns points or null.
   */
  route(P, { need = 3, air = 0, clear = 200, R = 300, ds = 10 } = {}) {
    const C = this.clearance(need, air),
      A = P[0],
      Z = P.at(-1),
      want = (x, z) =>
        Math.min(
          clear,
          Math.max(0, Math.min(Math.hypot(x - A[0], z - A[1]), Math.hypot(x - Z[0], z - Z[1])) * 0.55 - 160),
        );
    const ok = (x, z) => this.free(C, x, z) >= want(x, z);
    const see = (a, b) => {
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]),
          n = Math.ceil(l / 50);
        for (let i = 1; i < n; i++) if (!ok(lerp(a[0], b[0], i / n), lerp(a[1], b[1], i / n))) return false;
        return true;
      },
      out = [A];
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1],
        b = P[i];
      if (!see(a, b)) {
        const w = this.search(C, a, b, ok, clear);
        if (!w) return null;
        let k = 0;
        while (k < w.length - 1) {
          let j = w.length - 1;
          while (j > k + 1 && !see(w[k], w[j])) j--;
          if (j < w.length - 1) out.push(w[j]);
          k = j;
        }
      }
      out.push(b);
    }
    return fillet(out, R, ds);
  }
  search(C, a, b, ok, clear) {
    const cell = (p) => [
        clamp(Math.round((p[0] - X0) / RES), 0, NX - 1),
        clamp(Math.round((p[1] - Z0) / RES), 0, NZ - 1),
      ],
      [ai, aj] = cell(a),
      [bi, bj] = cell(b),
      N = NX * NZ,
      G = new Float32Array(N).fill(Infinity),
      from = new Int32Array(N).fill(-1),
      H = [],
      F = []; // binary heap
    const push = (k, f) => {
        let i = H.length;
        H.push(k);
        F.push(f);
        while (i) {
          const p = (i - 1) >> 1;
          if (F[p] <= f) break;
          H[i] = H[p];
          F[i] = F[p];
          i = p;
        }
        H[i] = k;
        F[i] = f;
      },
      pop = () => {
        const r = H[0],
          k = H.pop(),
          f = F.pop();
        if (H.length) {
          let i = 0;
          for (;;) {
            let c = 2 * i + 1;
            if (c >= H.length) break;
            if (c + 1 < H.length && F[c + 1] < F[c]) c++;
            if (F[c] >= f) break;
            H[i] = H[c];
            F[i] = F[c];
            i = c;
          }
          H[i] = k;
          F[i] = f;
        }
        return r;
      };
    const s = aj * NX + ai,
      t = bj * NX + bi,
      est = (i, j) => Math.hypot(i - bi, j - bj) * RES;
    G[s] = 0;
    push(s, est(ai, aj));
    while (H.length) {
      const k = pop();
      if (k === t) break;
      const i = k % NX,
        j = (k / NX) | 0;
      for (let q = 0; q < 8; q++) {
        const di = [1, -1, 0, 0, 1, 1, -1, -1][q],
          dj = [0, 0, 1, -1, 1, -1, 1, -1][q],
          u = i + di,
          v = j + dj;
        if (u < 0 || v < 0 || u >= NX || v >= NZ) continue;
        const m = v * NX + u;
        if (m !== t && !ok(X0 + u * RES, Z0 + v * RES)) continue;
        const c = G[k] + RES * (q > 3 ? Math.SQRT2 : 1) * (1 + 0.8 * Math.max(0, 1 - C[m] / (clear * 2)));
        if (c < G[m] - 0.01) {
          G[m] = c;
          from[m] = k;
          push(m, c + est(u, v));
        }
      }
    }
    if (from[t] < 0 && s !== t) return null;
    const o = [b];
    for (let k = from[t]; k !== s && k >= 0; k = from[k]) o.push([X0 + (k % NX) * RES, Z0 + ((k / NX) | 0) * RES]);
    o.push(a);
    return o.reverse();
  }
}
