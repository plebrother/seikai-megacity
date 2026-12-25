// Raster tools of stage 10: growing districts over the land, neighbourhoods cut along the grid of their district, distances, cleaning.
// Rasters are square, row major, cell centres at x0 + (i + .5) * res. All functions are pure and deterministic.
import { WORLD, LU } from '../../core/constants.js';
import { hashN } from '../../core/rng.js';

export const N = LU.n,
  NN = N * N,
  RES = LU.res,
  HALF = WORLD.half;
export const col = (x) => Math.max(0, Math.min(N - 1, Math.floor((x + HALF) / RES))),
  cx = (i) => -HALF + (i + 0.5) * RES;
export const cell = (x, z) => col(z) * N + col(x);

/** Calls put(k, x, z) for every cell whose centre lies inside the polygon [[x, z]...]. */
export function fillPoly(poly, put) {
  let z0 = Infinity,
    z1 = -Infinity;
  for (const p of poly) {
    z0 = Math.min(z0, p[1]);
    z1 = Math.max(z1, p[1]);
  }
  for (
    let j = Math.max(0, Math.ceil((z0 + HALF) / RES - 0.5));
    j <= Math.min(N - 1, Math.floor((z1 + HALF) / RES - 0.5));
    j++
  ) {
    const z = cx(j),
      xs = [];
    for (let i = 0, n = poly.length; i < n; i++) {
      const a = poly[i],
        b = poly[(i + 1) % n];
      if (a[1] > z !== b[1] > z) xs.push(a[0] + ((z - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    xs.sort((a, b) => a - b);
    for (let q = 0; q + 1 < xs.length; q += 2)
      for (
        let i = Math.max(0, Math.ceil((xs[q] + HALF) / RES - 0.5));
        i <= Math.min(N - 1, Math.floor((xs[q + 1] + HALF) / RES - 0.5));
        i++
      )
        put(j * N + i, cx(i), z);
  }
}
/** Calls put(k, x, z, distance, arc) for every cell within half(arc) metres of the line [[x, z]...]; a cell may be reported by several segments. */
export function fillLine(pts, half, put) {
  let s = 0;
  const H = typeof half === 'function' ? half : () => half;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i],
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      l2 = dx * dx + dz * dz || 1,
      l = Math.sqrt(l2),
      h = Math.max(H(s), H(s + l));
    for (let j = col(Math.min(a[1], b[1]) - h); j <= col(Math.max(a[1], b[1]) + h); j++)
      for (let c = col(Math.min(a[0], b[0]) - h); c <= col(Math.max(a[0], b[0]) + h); c++) {
        const x = cx(c),
          z = cx(j),
          t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)),
          d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
        if (d <= H(s + l * t)) put(j * N + c, x, z, d, s + l * t);
      }
    s += l;
  }
}
/** Marks the cells a line runs through without gaps (8-connected). */
export function drawLine(pts, put) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i],
      n = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / RES));
    for (let k = 0; k <= n; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / n,
        z = a[1] + ((b[1] - a[1]) * k) / n;
      if (Math.abs(x) < HALF && Math.abs(z) < HALF) put(cell(x, z));
    }
  }
}

/** Exact distance in metres to the nearest cell with on[k] (Felzenszwalb). far = value where nothing is found. */
export function distance(on, far = 1e5) {
  const INF = 1e12,
    f = new Float64Array(N),
    d = new Float64Array(N),
    v = new Int32Array(N),
    z = new Float64Array(N + 1),
    out = new Float32Array(NN);
  const line = () => {
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < N; q++) {
      let s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < N; q++) {
      while (z[k + 1] < q) k++;
      d[q] = (q - v[k]) ** 2 + f[v[k]];
    }
  };
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) f[j] = on[j * N + i] ? 0 : 1e9;
    line();
    for (let j = 0; j < N; j++) out[j * N + i] = Math.min(1e9, d[j]);
  }
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) f[i] = out[j * N + i];
    line();
    for (let i = 0; i < N; i++) out[j * N + i] = d[i] > 9e8 ? far : Math.sqrt(d[i]) * RES;
  }
  return out;
}
/** Mean over a window of (2r + 1)^2 cells; cells with skip[k] do not count. */
export function blur(a, r, skip = null) {
  const T = new Float32Array(NN),
    M = new Float32Array(NN),
    out = new Float32Array(NN);
  for (let j = 0; j < N; j++) {
    let s = 0,
      m = 0;
    const o = j * N;
    for (let i = -r; i < N; i++) {
      const p = i + r,
        q = i - r - 1;
      if (p < N && !(skip && skip[o + p])) {
        s += a[o + p];
        m++;
      }
      if (q >= 0 && !(skip && skip[o + q])) {
        s -= a[o + q];
        m--;
      }
      if (i >= 0) {
        T[o + i] = s;
        M[o + i] = m;
      }
    }
  }
  for (let i = 0; i < N; i++) {
    let s = 0,
      m = 0;
    for (let j = -r; j < N; j++) {
      const p = j + r,
        q = j - r - 1;
      if (p < N) {
        s += T[p * N + i];
        m += M[p * N + i];
      }
      if (q >= 0) {
        s -= T[q * N + i];
        m -= M[q * N + i];
      }
      if (j >= 0) out[j * N + i] = m > 0 ? s / m : 0;
    }
  }
  return out;
}
/** Grows (op > 0) or shrinks (op < 0) a mask by |op| cells, square neighbourhood. */
export function grow(m, op) {
  const v = op > 0 ? 1 : 0,
    r = Math.abs(op);
  let a = m;
  for (const st of [1, N]) {
    const b = new Uint8Array(NN);
    for (let k = 0; k < NN; k++) {
      let o = a[k];
      if (o !== v)
        for (let q = 1; q <= r; q++) {
          const p = k - q * st,
            n = k + q * st;
          if (
            (p >= 0 && (st > 1 || Math.floor(p / N) === Math.floor(k / N)) && a[p] === v) ||
            (n < NN && (st > 1 || Math.floor(n / N) === Math.floor(k / N)) && a[n] === v)
          ) {
            o = v;
            break;
          }
        }
      b[k] = o;
    }
    a = b;
  }
  return a;
}

/** Districts spreading from their anchors. src: [{ x, z, r, ang (degrees), asp }]; a front moves in the metric of its district (a rounded square turned by ang, long side
 *  asp times the short one), at a speed proportional to r. extra[k] = metres added for entering a cell (rivers, scarps, tracks), closed[k] = never entered. Returns
 *  { L: index of the winner + 1, T: arrival (1 = distance r) } on a grid of half resolution, tmax limits the arrival. */
export function spread(src, { extra, closed, tmax = () => Infinity }) {
  const n = N / 2,
    L = new Uint16Array(n * n),
    T = new Float32Array(n * n).fill(Infinity),
    st = [];
  for (const [a, b] of [
    [1, 0],
    [1, 1],
    [2, 1],
    [1, 2],
  ])
    for (const [i, j] of [
      [a, b],
      [-b, a],
      [-a, -b],
      [b, -a],
    ])
      st.push([i, j]);
  const D = 0.012,
    B = [],
    push = (k, t) => {
      const q = Math.floor(t / D);
      (B[q] ||= []).push(k);
    };
  const cost = src.map((s) => {
      const a = (s.ang * Math.PI) / 180,
        c = Math.cos(a),
        w = Math.sin(a),
        as = Math.sqrt(s.asp || 1);
      return st.map(([i, j]) => {
        const x = i * 2 * RES,
          z = j * 2 * RES,
          u = Math.abs(x * c + z * w) / as,
          v = Math.abs(-x * w + z * c) * as;
        return (0.62 * Math.max(u, v) + 0.38 * Math.hypot(u, v)) / s.r;
      });
    }),
    lim = src.map((s) => tmax(s));
  src.forEach((s, i) => {
    const a = Math.floor((s.x + HALF) / RES / 2),
      b = Math.floor((s.z + HALF) / RES / 2),
      k = b * n + a;
    T[k] = s.t0 || 0;
    L[k] = i + 1;
    push(k, T[k]);
  });
  const done = new Uint8Array(n * n);
  for (let q = 0; q < B.length; q++) {
    const list = B[q];
    if (!list) continue;
    for (let e = 0; e < list.length; e++) {
      const k = list[e];
      if (done[k] && done[k] === 1) continue;
      done[k] = 1;
      const s = L[k] - 1,
        c = cost[s],
        i = k % n,
        j = (k - i) / n,
        r = 1 / src[s].r;
      for (let d = 0; d < 16; d++) {
        const a = i + st[d][0],
          b = j + st[d][1];
        if (a < 0 || b < 0 || a >= n || b >= n) continue;
        const m = b * n + a;
        if (done[m] || closed[m]) continue;
        const t = T[k] + c[d] + extra[m] * r;
        if (t < T[m] && t <= lim[s]) {
          T[m] = t;
          L[m] = s + 1;
          push(m, t);
        }
      }
    }
    B[q] = null;
  }
  return { L, T, n };
}
/** Half resolution copy of a cell array: fn over the four cells. */
export function half(a, T, fn) {
  const n = N / 2,
    o = new T(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = 2 * j * N + 2 * i;
      o[j * n + i] = fn(a[k], a[k + 1], a[k + N], a[k + N + 1]);
    }
  return o;
}

/** Number of the neighbourhood a place belongs to: the plane is cut into tiles in the axes (u, v) of a district and every tile is split again and again at uneven places
 *  until its parts have about `target` m2. */
export function leaf(seed, u, v, target) {
  const S = Math.sqrt(target) * 6,
    a = Math.floor(u / S),
    b = Math.floor(v / (S * 0.8));
  let u0 = a * S,
    u1 = u0 + S,
    v0 = b * S * 0.8,
    v1 = v0 + S * 0.8,
    h = hashN(seed, a, b);
  for (let i = 0; i < 9; i++) {
    const w = u1 - u0,
      d = v1 - v0;
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
    h ^= h >>> 12;
    h >>>= 0;
    if (w * d < target * (0.85 + ((h >>> 9) & 255) / 255)) break;
    const f = 0.36 + ((h & 255) / 255) * 0.28;
    if (w > d * (0.9 + ((h >>> 20) & 63) / 120)) {
      const m = u0 + w * f;
      if (u < m) {
        u1 = m;
        h = (h * 3 + 1) >>> 0;
      } else {
        u0 = m;
        h = (h * 5 + 7) >>> 0;
      }
    } else {
      const m = v0 + d * f;
      if (v < m) {
        v1 = m;
        h = (h * 7 + 3) >>> 0;
      } else {
        v0 = m;
        h = (h * 11 + 5) >>> 0;
      }
    }
  }
  return h;
}
/** Connected pieces (4 neighbours) of equal key; key 0 = nothing, wall[k] = a line that separates, its own cells join a neighbour afterwards. Returns { id: Int32Array (0 = none), n }. */
export function pieces(key, wall = null) {
  const id = new Int32Array(NN),
    up = [0],
    find = (a) => {
      while (up[a] !== a) {
        up[a] = up[up[a]];
        a = up[a];
      }
      return a;
    };
  for (let j = 0, k = 0; j < N; j++)
    for (let i = 0; i < N; i++, k++) {
      const q = key[k];
      if (!q || (wall && wall[k])) continue;
      const a = i && key[k - 1] === q ? id[k - 1] : 0,
        b = j && key[k - N] === q ? id[k - N] : 0;
      if (a && b) {
        const p = find(a),
          r = find(b);
        id[k] = Math.min(p, r);
        if (p !== r) up[Math.max(p, r)] = Math.min(p, r);
      } else if (a || b) id[k] = a || b;
      else {
        id[k] = up.length;
        up.push(up.length);
      }
    }
  if (wall)
    for (let pass = 0; pass < 3; pass++)
      for (let k = 0; k < NN; k++) {
        if (id[k] || !key[k]) continue;
        for (const m of [k - 1, k - N, k + 1, k + N])
          if (m >= 0 && m < NN && id[m] && key[m] === key[k]) {
            id[k] = id[m];
            break;
          }
      }
  for (let k = 0; k < NN; k++)
    if (key[k] && !id[k]) {
      id[k] = up.length;
      up.push(up.length);
    }
  const num = new Int32Array(up.length);
  let n = 0;
  for (let a = 1; a < up.length; a++) {
    const r = find(a);
    if (r === a) num[a] = ++n;
    else num[a] = num[r];
  }
  for (let k = 0; k < NN; k++) if (id[k]) id[k] = num[id[k]];
  return { id, n };
}
/** Border lengths (in cells) between pieces: Map(a) -> Map(b) -> length. */
export function borders(id, n) {
  const B = Array.from({ length: n + 1 }, () => null),
    add = (a, b) => {
      if (a === b || !a || !b) return;
      for (const [p, q] of [
        [a, b],
        [b, a],
      ]) {
        const m = (B[p] ||= new Map());
        m.set(q, (m.get(q) || 0) + 1);
      }
    };
  for (let k = 0; k < NN; k++) {
    if (k % N < N - 1) add(id[k], id[k + 1]);
    if (k < NN - N) add(id[k], id[k + N]);
  }
  return B;
}
/** Joins pieces smaller than min cells to the neighbour with the best like(a, b, border). Changes id in place and returns the list of areas (cells). */
export function absorb(id, n, min, like = (a, b, l) => l) {
  const area = new Int32Array(n + 1),
    B = borders(id, n),
    to = Int32Array.from({ length: n + 1 }, (_, i) => i),
    root = (a) => {
      while (to[a] !== a) a = to[a] = to[to[a]];
      return a;
    };
  for (let k = 0; k < NN; k++) area[id[k]]++;
  area[0] = 0;
  const q = [];
  for (let a = 1; a <= n; a++) if (area[a] < min) q.push(a);
  q.sort((a, b) => area[a] - area[b] || a - b);
  for (let e = 0; e < q.length; e++) {
    const a = root(q[e]);
    if (area[a] >= min || !B[a]) continue;
    let b = 0,
      bs = -Infinity;
    const M = new Map();
    for (const [c, l] of B[a]) {
      const r = root(c);
      if (r !== a) M.set(r, (M.get(r) || 0) + l);
    }
    for (const [c, l] of M) {
      const s = like(a, c, l);
      if (s > bs || (s === bs && c < b)) {
        bs = s;
        b = c;
      }
    }
    if (!b || bs === -Infinity) continue;
    to[a] = b;
    area[b] += area[a];
    area[a] = 0;
    const T = B[b];
    for (const [c, l] of M) if (c !== b) T.set(c, (T.get(c) || 0) + l);
    if (area[b] < min) q.push(b);
  }
  for (let k = 0; k < NN; k++) if (id[k]) id[k] = root(id[k]);
  return area;
}
/** Removes patches of a class raster that are smaller than min cells and threads one cell wide; free(v) = classes that may change. */
export function tidy(a, min, free) {
  const b = a.slice();
  for (let pass = 0; pass < 2; pass++) {
    const s = b.slice();
    for (let j = 1; j < N - 1; j++)
      for (let i = 1; i < N - 1; i++) {
        const k = j * N + i,
          v = s[k];
        if (!free(v)) continue;
        const w = s[k - 1] === v,
          e = s[k + 1] === v,
          u = s[k - N] === v,
          d = s[k + N] === v;
        if ((w || e) && (u || d)) continue;
        if (w && e && !u && !d && s[k - N] === s[k + N] && free(s[k - N])) b[k] = s[k - N];
        else if (u && d && !w && !e && s[k - 1] === s[k + 1] && free(s[k - 1])) b[k] = s[k - 1];
        else if (w + e + u + d <= 1) {
          const c = [s[k - 1], s[k + 1], s[k - N], s[k + N]].filter((q) => q !== v && free(q));
          const m = c.sort((p, q) => c.filter((t) => t === q).length - c.filter((t) => t === p).length || p - q)[0];
          if (m !== undefined) b[k] = m;
        }
      }
  }
  const key = new Int32Array(NN);
  for (let k = 0; k < NN; k++) key[k] = b[k] + 1;
  const P = pieces(key),
    cls = new Int32Array(P.n + 1);
  for (let k = 0; k < NN; k++) cls[P.id[k]] = b[k];
  const id = P.id.slice(),
    ar = absorb(id, P.n, min, (p, q, l) => (free(cls[p]) && free(cls[q]) ? l : -Infinity));
  void ar;
  for (let k = 0; k < NN; k++) b[k] = cls[id[k]];
  return b;
}
