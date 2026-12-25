// Grids for the park planner: painting shapes, exact distances, contour lines, cheapest ways. Cells of 2 m, cell (i, j) has its centre at x0 + (i + 0.5) * res.
export class Raster {
  constructor(x0, z0, x1, z1, res = 2) {
    this.res = res;
    this.x0 = Math.floor(x0 / res) * res;
    this.z0 = Math.floor(z0 / res) * res;
    this.nx = Math.ceil((x1 - this.x0) / res);
    this.nz = Math.ceil((z1 - this.z0) / res);
    this.n = this.nx * this.nz;
  }
  X(i) {
    return this.x0 + (i + 0.5) * this.res;
  }
  Z(j) {
    return this.z0 + (j + 0.5) * this.res;
  }
  /** Index of the cell at a place, -1 outside. */
  at(x, z) {
    const i = Math.floor((x - this.x0) / this.res),
      j = Math.floor((z - this.z0) / this.res);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i;
  }
  /** Calls fn(index, x, z) for the cells of a box. */
  box(x0, z0, x1, z1, fn) {
    const r = this.res,
      i0 = Math.max(0, Math.floor((x0 - this.x0) / r)),
      i1 = Math.min(this.nx - 1, Math.floor((x1 - this.x0) / r)),
      j0 = Math.max(0, Math.floor((z0 - this.z0) / r)),
      j1 = Math.min(this.nz - 1, Math.floor((z1 - this.z0) / r));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * this.nx + i, this.X(i), this.Z(j));
  }
  /** Paints a polygon, grown by `grow` metres. put(index) or a value. */
  poly(arr, p, val, grow = 0) {
    let x0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      z1 = -1e9;
    for (const q of p) {
      x0 = Math.min(x0, q[0]);
      x1 = Math.max(x1, q[0]);
      z0 = Math.min(z0, q[1]);
      z1 = Math.max(z1, q[1]);
    }
    const n = p.length,
      g2 = grow * grow,
      f =
        typeof val === 'function'
          ? val
          : (k) => {
              arr[k] = val;
            };
    const r = this.res,
      i0 = Math.max(0, Math.floor((x0 - grow - this.x0) / r)),
      i1 = Math.min(this.nx - 1, Math.floor((x1 + grow - this.x0) / r));
    for (
      let j = Math.max(0, Math.floor((z0 - grow - this.z0) / r));
      j <= Math.min(this.nz - 1, Math.floor((z1 + grow - this.z0) / r));
      j++
    ) {
      const z = this.Z(j),
        X = [];
      for (let i = 0; i < n; i++) {
        const a = p[i],
          b = p[(i + 1) % n];
        if (a[1] > z !== b[1] > z) X.push(a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]));
      }
      X.sort((a, b) => a - b);
      for (let q = 0; q + 1 < X.length; q += 2)
        for (
          let i = Math.max(i0, Math.ceil((X[q] - this.x0) / r - 0.5));
          i <= Math.min(i1, Math.floor((X[q + 1] - this.x0) / r - 0.5));
          i++
        )
          f(j * this.nx + i);
    }
    if (grow > 0) for (let i = 0; i < n; i++) this.seg(arr, p[i], p[(i + 1) % n], Math.sqrt(g2), f);
  }
  /** Paints everything within r metres of the segment a-b ([x, z]). */
  seg(arr, a, b, r, val) {
    const f =
        typeof val === 'function'
          ? val
          : (k) => {
              arr[k] = val;
            },
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      l2 = dx * dx + dz * dz || 1e-9;
    this.box(
      Math.min(a[0], b[0]) - r,
      Math.min(a[1], b[1]) - r,
      Math.max(a[0], b[0]) + r,
      Math.max(a[1], b[1]) + r,
      (k, x, z) => {
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
        if ((x - a[0] - dx * t) ** 2 + (z - a[1] - dz * t) ** 2 <= r * r) f(k);
      },
    );
  }
  line(arr, p, r, val) {
    for (let i = 1; i < p.length; i++) this.seg(arr, p[i - 1], p[i], r, val);
  }
  /** Distance in metres of every cell to the nearest cell with test(k). Exact (two passes of lower parabola envelopes). */
  edt(test) {
    const { nx, nz, n } = this,
      INF = 1e12,
      D = new Float64Array(n),
      m = Math.max(nx, nz),
      f = new Float64Array(m),
      d = new Float64Array(m),
      v = new Int32Array(m),
      z = new Float64Array(m + 1);
    for (let k = 0; k < n; k++) D[k] = test(k) ? 0 : INF;
    const pass = (len) => {
      let k = 0;
      v[0] = 0;
      z[0] = -INF;
      z[1] = INF;
      for (let q = 1; q < len; q++) {
        let s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
        while (s <= z[k]) {
          k--;
          s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
        }
        v[++k] = q;
        z[k] = s;
        z[k + 1] = INF;
      }
      k = 0;
      for (let q = 0; q < len; q++) {
        while (z[k + 1] < q) k++;
        d[q] = (q - v[k]) ** 2 + f[v[k]];
      }
    };
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) f[j] = D[j * nx + i];
      pass(nz);
      for (let j = 0; j < nz; j++) D[j * nx + i] = d[j];
    }
    const o = new Float32Array(n);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) f[i] = D[j * nx + i];
      pass(nx);
      for (let i = 0; i < nx; i++) o[j * nx + i] = Math.min(9999, Math.sqrt(d[i]) * this.res);
    }
    return o;
  }
  /** Closed lines where the field A passes the level, higher side on the left. */
  contour(A, level) {
    const { nx, nz } = this,
      next = new Map(),
      P = new Map(),
      key = (i, j, s) => (j * nx + i) * 2 + s; // s 0: edge to (i+1, j), 1: edge to (i, j+1)
    const pt = (i, j, s) => {
      const k = key(i, j, s);
      if (!P.has(k)) {
        const a = A[j * nx + i],
          b = s ? A[(j + 1) * nx + i] : A[j * nx + i + 1],
          t = (level - a) / (b - a || 1e-9);
        P.set(k, [this.X(i) + (s ? 0 : t * this.res), this.Z(j) + (s ? t * this.res : 0)]);
      }
      return k;
    };
    for (let j = 0; j + 1 < nz; j++)
      for (let i = 0; i + 1 < nx; i++) {
        const a = A[j * nx + i] > level,
          b = A[j * nx + i + 1] > level,
          c = A[(j + 1) * nx + i + 1] > level,
          d = A[(j + 1) * nx + i] > level,
          m = a | (b << 1) | (c << 2) | (d << 3);
        if (m === 0 || m === 15) continue;
        const T = () => pt(i, j, 0),
          R = () => pt(i + 1, j, 1),
          B = () => pt(i, j + 1, 0),
          L = () => pt(i, j, 1),
          go = (u, v) => {
            const l = next.get(u);
            if (l) l.push(v);
            else next.set(u, [v]);
          };
        switch (m) {
          case 1:
            go(T(), L());
            break;
          case 2:
            go(R(), T());
            break;
          case 3:
            go(R(), L());
            break;
          case 4:
            go(B(), R());
            break;
          case 5:
            go(T(), L());
            go(B(), R());
            break;
          case 6:
            go(B(), T());
            break;
          case 7:
            go(B(), L());
            break;
          case 8:
            go(L(), B());
            break;
          case 9:
            go(T(), B());
            break;
          case 10:
            go(R(), T());
            go(L(), B());
            break;
          case 11:
            go(R(), B());
            break;
          case 12:
            go(L(), R());
            break;
          case 13:
            go(T(), R());
            break;
          case 14:
            go(L(), T());
            break;
        }
      }
    const out = [];
    for (const [s] of next) {
      while (next.get(s)?.length) {
        const l = [];
        let k = s;
        for (;;) {
          const o = next.get(k);
          if (!o?.length) break;
          l.push(P.get(k));
          k = o.pop();
          if (k === s) break;
        }
        if (l.length > 3) out.push(l);
      }
    }
    return out;
  }
  /** Cheapest way on 4 m steps. cost(k) = factor per metre (Infinity: closed). goal(k): true at the end. to: [x, z] guides the search (optional), least = smallest cost factor.
   *  Returns [[x, z]...] or null. */
  route(from, cost, goal, to = null, least = 1, limit = 1e9) {
    const S = 2,
      r = this.res * S,
      mx = Math.ceil(this.nx / S),
      mz = Math.ceil(this.nz / S),
      N = mx * mz,
      g = new Float32Array(N).fill(Infinity),
      back = new Int32Array(N).fill(-1),
      done = new Uint8Array(N),
      H = [],
      cell = (k) => Math.min(this.nz - 1, ((k / mx) | 0) * S + 1) * this.nx + Math.min(this.nx - 1, (k % mx) * S + 1);
    const push = (k, f) => {
        let i = H.length;
        H.push([f, k]);
        while (i) {
          const p = (i - 1) >> 1;
          if (H[p][0] <= H[i][0]) break;
          [H[p], H[i]] = [H[i], H[p]];
          i = p;
        }
      },
      pop = () => {
        const t = H[0],
          e = H.pop();
        if (H.length) {
          H[0] = e;
          let i = 0;
          for (;;) {
            let c = 2 * i + 1;
            if (c >= H.length) break;
            if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++;
            if (H[i][0] <= H[c][0]) break;
            [H[i], H[c]] = [H[c], H[i]];
            i = c;
          }
        }
        return t;
      };
    const i0 = Math.floor((from[0] - this.x0) / r),
      j0 = Math.floor((from[1] - this.z0) / r),
      s = j0 * mx + i0;
    if (i0 < 0 || j0 < 0 || i0 >= mx || j0 >= mz) return null;
    const h = to
      ? (k) => Math.hypot(((k % mx) + 0.5) * r + this.x0 - to[0], (((k / mx) | 0) + 0.5) * r + this.z0 - to[1]) * least
      : () => 0;
    g[s] = 0;
    push(s, h(s));
    let end = -1;
    while (H.length) {
      const [, k] = pop();
      if (done[k]) continue;
      done[k] = 1;
      if (goal(cell(k), ((k % mx) + 0.5) * r + this.x0, (((k / mx) | 0) + 0.5) * r + this.z0)) {
        end = k;
        break;
      }
      if (g[k] > limit) break;
      const i = k % mx,
        j = (k / mx) | 0;
      for (let v = -1; v < 2; v++)
        for (let u = -1; u < 2; u++) {
          if ((!u && !v) || i + u < 0 || j + v < 0 || i + u >= mx || j + v >= mz) continue;
          const q = k + v * mx + u;
          if (done[q]) continue;
          const c = cost(cell(q));
          if (!(c < 1e6)) continue;
          const w = g[k] + r * (u && v ? 1.41421 : 1) * c;
          if (w < g[q]) {
            g[q] = w;
            back[q] = k;
            push(q, w + h(q));
          }
        }
    }
    if (end < 0) return null;
    const o = [];
    for (let k = end; k >= 0; k = back[k])
      o.push([((k % mx) + 0.5) * r + this.x0, (((k / mx) | 0) + 0.5) * r + this.z0]);
    o.reverse();
    o[0] = from.slice(0, 2);
    return o;
  }
}
/** Douglas-Peucker. */
export function simplify(p, eps) {
  const keep = new Uint8Array(p.length);
  keep[0] = keep[p.length - 1] = 1;
  const st = [[0, p.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(),
      dx = p[b][0] - p[a][0],
      dz = p[b][1] - p[a][1],
      l2 = dx * dx + dz * dz;
    let m = eps,
      k = -1;
    for (let i = a + 1; i < b; i++) {
      const t = l2 ? Math.max(0, Math.min(1, ((p[i][0] - p[a][0]) * dx + (p[i][1] - p[a][1]) * dz) / l2)) : 0,
        d = Math.hypot(p[i][0] - p[a][0] - dx * t, p[i][1] - p[a][1] - dz * t);
      if (d > m) {
        m = d;
        k = i;
      }
    }
    if (k > 0) {
      keep[k] = 1;
      st.push([a, k], [k, b]);
    }
  }
  return p.filter((_, i) => keep[i]);
}
