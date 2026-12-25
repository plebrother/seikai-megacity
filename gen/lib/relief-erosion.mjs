// Mountain erosion on a regular grid: implicit stream power (Braun and Willett 2013) with a slope limit. Uplift lifts the range, rivers cut down in proportion to the
// square root of their catchment, hillsides steeper than the limit slide to it: sharp ridges, V-shaped valleys and side valleys come out of it by themselves.

/** Min-heap of (key, index) pairs for priority floods. */
export class Heap {
  constructor(cap = 1024) {
    this.k = new Float64Array(cap);
    this.v = new Int32Array(cap);
    this.n = 0;
  }
  push(key, val) {
    if (this.n === this.k.length) {
      const k = new Float64Array(this.n * 2),
        v = new Int32Array(this.n * 2);
      k.set(this.k);
      v.set(this.v);
      this.k = k;
      this.v = v;
    }
    const K = this.k,
      V = this.v;
    let i = this.n++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (K[p] < key || (K[p] === key && V[p] <= val)) break;
      K[i] = K[p];
      V[i] = V[p];
      i = p;
    }
    K[i] = key;
    V[i] = val;
  }
  pop() {
    // removes the smallest; read its key from `top` first
    const K = this.k,
      V = this.v,
      r = V[0],
      n = --this.n;
    if (n > 0) {
      const key = K[n],
        val = V[n];
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && (K[c + 1] < K[c] || (K[c + 1] === K[c] && V[c + 1] < V[c]))) c++;
        if (K[c] > key || (K[c] === key && V[c] >= val)) break;
        K[i] = K[c];
        V[i] = V[c];
        i = c;
      }
      K[i] = key;
      V[i] = val;
    }
    return r;
  }
  get top() {
    return this.k[0];
  }
}
export const offsets = (nx) => [1, -1, nx, -nx, nx + 1, nx - 1, -nx + 1, -nx - 1];

/** Raises closed hollows of the active cells to their outlet plus a tiny slope, so that every active cell drains to a fixed one. With `rcv` it also stores the way out. */
export function fillPits(z, act, nx, nz, eps, rcv = null) {
  const n = nx * nz,
    seen = new Uint8Array(n),
    h = new Heap(1 << 16),
    O = offsets(nx);
  for (let j = 1; j < nz - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (!act[k]) continue;
      for (let o = 0; o < 8; o++) {
        const q = k + O[o];
        if (!act[q] && !seen[q]) {
          seen[q] = 1;
          h.push(z[q], q);
        }
      }
    }
  while (h.n) {
    const k = h.pop(),
      y = z[k];
    for (let o = 0; o < 8; o++) {
      const q = k + O[o];
      if (q < 0 || q >= n || seen[q] || !act[q]) continue;
      seen[q] = 1;
      const m = y + (o < 4 ? eps : eps * 1.4);
      if (z[q] < m) z[q] = m;
      if (rcv) rcv[q] = k;
      h.push(z[q], q);
    }
  }
}
/** Work arrays of one grid; reuse them between calls. */
export const erosionBuffers = (n) => ({
  rcv: new Int32Array(n),
  head: new Int32Array(n),
  next: new Int32Array(n),
  order: new Int32Array(n),
  A: new Float32Array(n),
  L: new Float32Array(n),
});
/** `its` steps of uplift and erosion. z: heights (changed in place), act: 1 = evolves, 0 = fixed; up: uplift per step (m); sc: tangent of the slope limit; er: erodibility per step;
 *  a0: catchment (m2) from which a channel forms; ro: random 32 bit numbers per cell, they keep small valleys from running in the eight directions of the grid.
 *  A river of catchment A comes to rest at the slope up / (er * sqrt(A)). The outermost ring of the grid must be fixed. Returns the buffers (A = catchments). */
export function erode({ z, act, up, sc, ro, er, a0, nx, nz, dx, its, buf = null }) {
  const n = nx * nz,
    B = buf || erosionBuffers(n),
    { rcv, head, next, order, A, L } = B,
    O = offsets(nx),
    cell = dx * dx,
    q2 = dx * Math.SQRT2;
  let live = 0;
  for (let k = 0; k < n; k++) if (act[k]) live++;
  const list = new Int32Array(live);
  for (let k = 0, q = 0; k < n; k++) if (act[k]) list[q++] = k;
  for (let it = 0; it < its; it++) {
    head.fill(-1);
    let m = 0;
    for (let q = 0; q < live; q++) {
      const k = list[q],
        y = z[k],
        R = ro[k];
      let b = 0,
        r = k,
        l = dx;
      for (let o = 0; o < 8; o++) {
        const s = (y - z[k + O[o]]) * (o < 4 ? 0.75 : 0.53) * (1 + ((R >>> (o * 4)) & 15) / 22);
        if (s > b) {
          b = s;
          r = k + O[o];
          l = o < 4 ? dx : q2;
        }
      }
      rcv[k] = r;
      L[k] = l;
      A[k] = cell;
      if (r !== k) {
        next[k] = head[r];
        head[r] = k;
      } else order[m++] = k;
    }
    const roots = m;
    for (let q = 0; q < live; q++) {
      const k = list[q],
        r = rcv[k];
      if (r !== k && !act[r]) order[m++] = k;
    } // first the pits, then all cells beside a fixed one
    for (let q = 0; q < m; q++) for (let c = head[order[q]]; c >= 0; c = next[c]) order[m++] = c;
    for (let q = m - 1; q >= roots; q--) {
      const k = order[q],
        r = rcv[k];
      if (act[r]) A[r] += A[k];
    }
    for (let q = 0; q < roots; q++) z[order[q]] += up[order[q]];
    for (let q = roots; q < m; q++) {
      const k = order[q],
        ae = A[k] - a0;
      let y = z[k] + up[k];
      if (ae > 0) {
        const f = (er * Math.sqrt(ae)) / L[k];
        y = (y + f * z[rcv[k]]) / (1 + f);
      }
      const t = steepest(z, k, nx, sc[k] * dx);
      z[k] = y < t ? y : t;
    }
  }
  return B;
}
/** Height a slope with the rise s per cell reaches at cell k above its lower neighbours, in any direction (upwind solution of |grad z| = s / dx). */
function steepest(z, k, nx, s) {
  const a = z[k - 1] < z[k + 1] ? z[k - 1] : z[k + 1],
    b = z[k - nx] < z[k + nx] ? z[k - nx] : z[k + nx],
    d = a - b;
  return d >= s ? b + s : d <= -s ? a + s : (a + b + Math.sqrt(2 * s * s - d * d)) * 0.5;
}
/** Bends valleys and ridges: samples z at (x + u, y + v), u and v from `bend(i, j)` in cells, less near fixed cells (within `fade` cells). */
export function bendGrid(z, act, nx, nz, fade, bend) {
  const n = nx * nz,
    w = new Float32Array(n),
    out = z.slice();
  for (let k = 0; k < n; k++) w[k] = act[k] ? fade : 0; // steps to the next fixed cell, chamfer distance
  for (let j = 1; j < nz - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i,
        m = Math.min(w[k - 1] + 1, w[k - nx] + 1, w[k - nx - 1] + 1.4, w[k - nx + 1] + 1.4);
      if (m < w[k]) w[k] = m;
    }
  for (let j = nz - 2; j > 0; j--)
    for (let i = nx - 2; i > 0; i--) {
      const k = j * nx + i,
        m = Math.min(w[k + 1] + 1, w[k + nx] + 1, w[k + nx + 1] + 1.4, w[k + nx - 1] + 1.4);
      if (m < w[k]) w[k] = m;
    }
  for (let j = 1; j < nz - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (!act[k]) continue;
      const f = w[k] / fade,
        [p, q] = bend(i, j);
      const u = Math.max(0, Math.min(nx - 1.001, i + p * f)),
        v = Math.max(0, Math.min(nz - 1.001, j + q * f)),
        a = u | 0,
        b = v | 0,
        s = u - a,
        t = v - b,
        c = b * nx + a;
      out[k] = (z[c] * (1 - s) + z[c + 1] * s) * (1 - t) + (z[c + nx] * (1 - s) + z[c + nx + 1] * s) * t;
    }
  return out;
}
/** Lowers everything that is steeper than the limit, `its` sweeps in changing directions. */
export function limitSlopes({ z, act, sc, nx, nz, dx, its = 4 }) {
  for (let q = 0; q < its; q++)
    for (let v = 1; v < nz - 1; v++) {
      const j = q & 2 ? nz - 1 - v : v;
      for (let u = 1; u < nx - 1; u++) {
        const k = j * nx + (q & 1 ? nx - 1 - u : u);
        if (!act[k]) continue;
        const t = steepest(z, k, nx, sc[k] * dx);
        if (z[k] > t) z[k] = t;
      }
    }
}
/** Bilinear enlargement by two onto a grid of (2 nx - 1) x (2 nz - 1) samples. */
export function doubled(a, nx, nz) {
  const mx = 2 * nx - 1,
    mz = 2 * nz - 1,
    b = new Float32Array(mx * mz);
  for (let j = 0; j < mz; j++) {
    const v = j >> 1,
      w = j & 1 ? nx : 0;
    for (let i = 0; i < mx; i++) {
      const k = v * nx + (i >> 1),
        e = i & 1;
      b[j * mx + i] = (a[k] + a[k + e] + a[k + w] + a[k + w + e]) * 0.25;
    }
  }
  return b;
}
