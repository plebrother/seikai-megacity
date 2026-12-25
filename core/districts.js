// Which district is here? The bake writes meta.dg of every tile: run lengths [id, n, id, n, ...] of a 25 x 25 grid of 20 m cells (row by row, rows run south).
import { DISTRICTS } from '../plan/masterplan.js';
import { TILE } from './constants.js';
const BY = new Map(DISTRICTS.map((d) => [d.id, d])),
  GRID = new WeakMap(),
  N = 25;
/** The district whose anchor is nearest, measured in its own radius. */
export function nearestDistrict(x, z) {
  let b = DISTRICTS[0],
    s = 1e9;
  for (const d of DISTRICTS) {
    const q = Math.hypot(d.x - x, d.z - z) / d.r;
    if (q < s) {
      s = q;
      b = d;
    }
  }
  return b;
}
export const districtById = (id) => BY.get(id);
/** Run lengths of a tile from a full district grid (used by the bake). */
export function districtRuns(D, n, tx, tz) {
  const o = [];
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const v = D[(tz * N + j) * n + tx * N + i];
      if (o.length && o[o.length - 2] === v) o[o.length - 1]++;
      else o.push(v, 1);
    }
  return o;
}
/** District record at a place of a tile (as the layers get it, or its meta { tx, tz, dg }), undefined where the land belongs to none. Tiles without dg (old data) and places outside the tile: the nearest anchor. */
export function districtAt(tile, x, z) {
  const t = tile?.meta ?? tile;
  if (!t?.dg) {
    const d = nearestDistrict(x, z);
    return Math.hypot(d.x - x, d.z - z) < d.r ? d : undefined;
  }
  const i = Math.floor((x + 24000 - t.tx * TILE) / (TILE / N)),
    j = Math.floor((z + 24000 - t.tz * TILE) / (TILE / N));
  let g = GRID.get(t.dg);
  if (!g) {
    g = new Uint16Array(N * N);
    let k = 0;
    for (let q = 0; q < t.dg.length; q += 2) {
      g.fill(t.dg[q], k, k + t.dg[q + 1]);
      k += t.dg[q + 1];
    }
    GRID.set(t.dg, g);
  }
  return BY.get(g[Math.max(0, Math.min(N - 1, j)) * N + Math.max(0, Math.min(N - 1, i))]);
}
