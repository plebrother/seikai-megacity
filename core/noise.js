// Seeded 2D noise. All functions return roughly [-1,1] unless noted.
import { Rng, hashN } from './rng.js';

export class Noise {
  constructor(seed) {
    const r = new Rng(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    r.shuffle(p);
    this.p = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.p[i] = p[i & 255];
    this.seed = typeof seed === 'number' ? seed : r.uint();
  }
  /** simplex noise */
  s2(x, y) {
    const F = 0.3660254037844386,
      G = 0.21132486540518713,
      P = this.p;
    const s = (x + y) * F;
    const i = Math.floor(x + s),
      j = Math.floor(y + s);
    const t = (i + j) * G;
    const x0 = x - (i - t),
      y0 = y - (j - t);
    const i1 = x0 > y0 ? 1 : 0,
      j1 = 1 - i1;
    const x1 = x0 - i1 + G,
      y1 = y0 - j1 + G;
    const x2 = x0 - 1 + 2 * G,
      y2 = y0 - 1 + 2 * G;
    const ii = i & 255,
      jj = j & 255;
    let n = 0;
    let q = 0.5 - x0 * x0 - y0 * y0;
    if (q > 0) {
      q *= q;
      n += q * q * grad(P[ii + P[jj]], x0, y0);
    }
    q = 0.5 - x1 * x1 - y1 * y1;
    if (q > 0) {
      q *= q;
      n += q * q * grad(P[ii + i1 + P[jj + j1]], x1, y1);
    }
    q = 0.5 - x2 * x2 - y2 * y2;
    if (q > 0) {
      q *= q;
      n += q * q * grad(P[ii + 1 + P[jj + 1]], x2, y2);
    }
    return 70 * n;
  }
  fbm(x, y, oct = 5, lac = 2, gain = 0.5) {
    let a = 1,
      f = 1,
      s = 0,
      n = 0;
    for (let o = 0; o < oct; o++) {
      s += a * this.s2(x * f + o * 17.3, y * f - o * 9.1);
      n += a;
      a *= gain;
      f *= lac;
    }
    return s / n;
  }
  /** ridged multifractal, [0,1], ridges near 1 */
  ridged(x, y, oct = 5, lac = 2.03, gain = 0.5) {
    let a = 0.5,
      f = 1,
      s = 0,
      n = 0,
      prev = 1;
    for (let o = 0; o < oct; o++) {
      let v = 1 - Math.abs(this.s2(x * f + o * 31.7, y * f + o * 11.9));
      v *= v;
      s += v * a * prev;
      n += a;
      prev = v;
      a *= gain;
      f *= lac;
    }
    return s / n;
  }
  /** domain warped fbm */
  warp(x, y, amount = 0.5, oct = 5) {
    const qx = this.fbm(x + 5.2, y + 1.3, 3),
      qy = this.fbm(x - 7.7, y + 9.2, 3);
    return this.fbm(x + amount * qx, y + amount * qy, oct);
  }
  /** cellular noise: {d1,d2,id,cx,cy} distances to the two nearest feature points in unit cells */
  cell(x, y, jitter = 0.9) {
    const xi = Math.floor(x),
      yi = Math.floor(y);
    let d1 = 9,
      d2 = 9,
      id = 0,
      cx = 0,
      cy = 0;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const h = hashN(this.seed, xi + i, yi + j);
        const px = xi + i + 0.5 + ((h & 65535) / 65536 - 0.5) * jitter;
        const py = yi + j + 0.5 + ((h >>> 16) / 65536 - 0.5) * jitter;
        const d = Math.hypot(px - x, py - y);
        if (d < d1) {
          d2 = d1;
          d1 = d;
          id = h;
          cx = px;
          cy = py;
        } else if (d < d2) d2 = d;
      }
    return { d1, d2, id, cx, cy };
  }
}
const G2 = [1, 1, -1, 1, 1, -1, -1, -1, 1, 0, -1, 0, 0, 1, 0, -1];
function grad(h, x, y) {
  const k = (h & 7) * 2;
  return G2[k] * x + G2[k + 1] * y;
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
