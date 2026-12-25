// Worker of groundmap.mjs: paints one row of tiles (500 m) of ground.png and relief.png.
import { HM, LU } from '../../core/constants.js';
import { Paint, CANOPY, density, densityAt, shadeDense } from '../../src/layers/terrain.paint.js';
const N = 4800,
  DENSE = 0.6,
  SEA = [0x46, 0x9d, 0xe0],
  RIVER = [0x55, 0xaa, 0xe4],
  n = HM.n;
const SUB = 4,
  cover = new Float32Array(N * 50),
  tint = new Float32Array(N * 150); // ground of the blocks in this row of tiles: share of each pixel, colour * share
let byTile = null;
/** Mean of the neighbours minus the height, at the middle of a 10 m quad. */
const cv1 = (H, k) => (H[k + 1] + H[k - 1] + H[k + n] + H[k - n]) / 4 - H[k],
  curve = (H, k) => {
    const v = (cv1(H, k) + cv1(H, k + n + 1)) / 2;
    return v > -1e3 && v < 1e3 ? v : 0;
  }; // NaN outside the map
/** Fills the block grounds into the 50 pixel lines of a row of tiles: four scan lines per pixel, exact in x. Slits of holes cancel out. */
function blocksOf(tz, { P, off, hex, row }) {
  cover.fill(0);
  tint.fill(0);
  const X = [];
  for (let q = 0; q < hex.length; q++) {
    if (row[q * 2] > tz || row[q * 2 + 1] < tz) continue;
    const a = off[q],
      b = off[q + 1],
      r = hex[q] >> 16,
      g = (hex[q] >> 8) & 255,
      bl = hex[q] & 255;
    let z0 = 1e9,
      z1 = -1e9;
    for (let i = a; i < b; i++) {
      const z = (P[i * 2 + 1] + 24000) / 10 - tz * 50;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    for (let l = Math.max(0, Math.floor(z0 * SUB)); l < Math.min(50 * SUB, Math.ceil(z1 * SUB)); l++) {
      const z = -24000 + (tz * 50 + (l + 0.5) / SUB) * 10,
        o = Math.floor(l / SUB) * N;
      X.length = 0;
      for (let i = a, j = b - 1; i < b; j = i++) {
        const u = P[j * 2 + 1],
          v = P[i * 2 + 1];
        if (u > z !== v > z) X.push((P[j * 2] + ((z - u) / (v - u)) * (P[i * 2] - P[j * 2]) + 24000) / 10);
      }
      X.sort((u, v) => u - v);
      for (let k = 0; k + 1 < X.length; k += 2)
        for (let i = Math.max(0, Math.floor(X[k])); i <= Math.min(N - 1, Math.floor(X[k + 1])); i++) {
          const s = (Math.min(i + 1, X[k + 1]) - Math.max(i, X[k])) / SUB;
          if (s <= 0) continue;
          const c = o + i;
          cover[c] += s;
          tint[c * 3] += r * s;
          tint[c * 3 + 1] += g * s;
          tint[c * 3 + 2] += bl * s;
        }
    }
  }
}
export function init(s) {
  if (!s.lots) return;
  byTile = new Map();
  for (let i = 0; i < s.lots.length; i += 4) {
    const k = Math.floor((s.lots[i + 1] + 24000) / 500) * 96 + Math.floor((s.lots[i] + 24000) / 500);
    let l = byTile.get(k);
    if (!l) byTile.set(k, (l = []));
    l.push([s.lots[i], s.lots[i + 1], s.lots[i + 2], s.lots[i + 3]]);
  }
}
export function job(tz, { H, W, Z: zo, cov, col, glow, form, blocks, out, rout }) {
  blocksOf(tz, blocks);
  const zone = (x, z) => {
      let i = Math.floor((x + 24000) / 20),
        j = Math.floor((z + 24000) / 20);
      i = i < 0 ? 0 : i > 2399 ? 2399 : i;
      j = j < 0 ? 0 : j > 2399 ? 2399 : j;
      return zo[j * LU.n + i];
    },
    p = new Paint(zone);
  for (let tx = 0; tx < 96; tx++) {
    const ox = tx * 500 - 24000,
      oz = tz * 500 - 24000,
      lots = byTile?.get(tz * 96 + tx),
      dens = lots ? density(lots, ox, oz) : null;
    p.bounds(ox, oz, ox + 500, oz + 500);
    for (let b = 0; b < 50; b++)
      for (let a = 0; a < 50; a++) {
        const i = tx * 50 + a,
          j = tz * 50 + b,
          k = j * n + i,
          o = j * N + i,
          x = ox + a * 10 + 5,
          z = oz + b * 10 + 5,
          h00 = H[k],
          h10 = H[k + 1],
          h01 = H[k + n],
          h11 = H[k + n + 1];
        const wet = (W[k] > 0) + (W[k + 1] > 0) + (W[k + n] > 0) + (W[k + n + 1] > 0),
          sea = W[k] === 1 || W[k + 1] === 1 || W[k + n] === 1 || W[k + n + 1] === 1;
        let r, g, bl;
        if (wet === 4) {
          [r, g, bl] = sea ? SEA : RIVER;
        } else {
          p.at(x, z, (h00 + h11) / 2, (h10 + h11 - h00 - h01) / 20, (h01 + h11 - h00 - h10) / 20, CANOPY, curve(H, k));
          if (dens) shadeDense(p, densityAt(dens, x - ox, z - oz));
          r = p.r;
          g = p.g;
          bl = p.b;
          if (wet) {
            const c = sea ? SEA : RIVER,
              t = wet / 4;
            r += (c[0] - r) * t;
            g += (c[1] - g) * t;
            bl += (c[2] - bl) * t;
          }
        }
        const e = b * N + i,
          s = cover[e];
        if (s > 0.01) {
          const t = Math.min(1, s);
          r += (tint[e * 3] / s - r) * t;
          g += (tint[e * 3 + 1] / s - g) * t;
          bl += (tint[e * 3 + 2] / s - bl) * t;
        }
        const c = cov[o] / 255;
        if (c > 0) {
          r += (col[o * 3] - r) * c;
          g += (col[o * 3 + 1] - g) * c;
          bl += (col[o * 3 + 2] - bl) * c;
        }
        out[o * 4] = q2(r);
        out[o * 4 + 1] = q2(g);
        out[o * 4 + 2] = q2(bl);
        out[o * 4 + 3] = 255 - glow[o];
      }
    for (let b = 0; b < 25; b++)
      for (let a = 0; a < 25; a++) {
        // 20 m pixel centre = a height sample
        const i = tx * 50 + a * 2 + 1,
          j = tz * 50 + b * 2 + 1,
          k = j * n + i,
          o = ((tz * 25 + b) * (N / 2) + tx * 25 + a) * 4,
          gx = (H[k + 1] - H[k - 1] + H[k - n + 1] - H[k - n - 1] + H[k + n + 1] - H[k + n - 1]) / 60,
          gz = (H[k + n] - H[k - n] + H[k + n + 1] - H[k - n + 1] + H[k + n - 1] - H[k - n - 1]) / 60,
          l = Math.hypot(gx, 1, gz),
          w = W[k] ? 0 : 1,
          shade = dens
            ? densityAt(dens, a * 20 + 10, b * 20 + 10) * Math.min(1, cover[b * 2 * N + tx * 50 + a * 2] + 0.35) * DENSE
            : 0;
        rout[o] = 127 + Math.round((-gx / l) * w * 63) * 2;
        rout[o + 1] = 127 + Math.round((-gz / l) * w * 63) * 2;
        rout[o + 2] = Math.max(
          0,
          Math.min(254, 127 + Math.round((form[(tz * 25 + b) * (N / 2) + tx * 25 + a] - shade) * w * 50) * 2),
        );
        rout[o + 3] = 255;
      }
  }
  return 0;
}
const q2 = (v) => {
  v = Math.round(v / 4) * 4;
  return v < 0 ? 0 : v > 252 ? 252 : v;
}; // steps of four: a quarter smaller file, not visible
