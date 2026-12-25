// Regular height grids. The triangle split is part of the contract: every quad is cut along the
// diagonal (ix,iz)-(ix+1,iz+1), in the renderer, the generator and the validators alike.
import { WORLD } from './constants.js';

/** Height on the rendered triangles for cell-relative fractions fx,fz in [0,1]. */
export const triHeight = (h00, h10, h01, h11, fx, fz) =>
  fx >= fz ? h00 + (h10 - h00) * fx + (h11 - h10) * fz : h00 + (h11 - h01) * fx + (h01 - h00) * fz;

export class HeightField {
  /** data: row major, index = iz*n+ix, sample (ix,iz) at x0+ix*res, z0+iz*res */
  constructor(data, n, res, x0 = -WORLD.half, z0 = -WORLD.half) {
    this.d = data;
    this.n = n;
    this.res = res;
    this.x0 = x0;
    this.z0 = z0;
  }
  /** exactly what the renderer shows */
  at(x, z) {
    const n = this.n;
    let u = (x - this.x0) / this.res,
      v = (z - this.z0) / this.res;
    u = u < 0 ? 0 : u > n - 1.000001 ? n - 1.000001 : u;
    v = v < 0 ? 0 : v > n - 1.000001 ? n - 1.000001 : v;
    const i = u | 0,
      j = v | 0,
      k = j * n + i,
      d = this.d;
    return triHeight(d[k], d[k + 1], d[k + n], d[k + n + 1], u - i, v - j);
  }
  /** gradient magnitude (rise over run), central differences over `s` metres */
  slope(x, z, s = this.res) {
    return Math.hypot(this.at(x + s, z) - this.at(x - s, z), this.at(x, z + s) - this.at(x, z - s)) / (2 * s);
  }
  normal(x, z, s = this.res) {
    const nx = (this.at(x - s, z) - this.at(x + s, z)) / (2 * s),
      nz = (this.at(x, z - s) - this.at(x, z + s)) / (2 * s),
      l = Math.hypot(nx, 1, nz);
    return [nx / l, 1 / l, nz / l];
  }
}
/** Cell-centred rasters (land use). */
export class CellGrid {
  constructor(data, n, res, x0 = -WORLD.half, z0 = -WORLD.half) {
    this.d = data;
    this.n = n;
    this.res = res;
    this.x0 = x0;
    this.z0 = z0;
  }
  idx(x, z) {
    const n = this.n;
    let i = Math.floor((x - this.x0) / this.res),
      j = Math.floor((z - this.z0) / this.res);
    i = i < 0 ? 0 : i >= n ? n - 1 : i;
    j = j < 0 ? 0 : j >= n ? n - 1 : j;
    return j * n + i;
  }
  at(x, z) {
    return this.d[this.idx(x, z)];
  }
}
