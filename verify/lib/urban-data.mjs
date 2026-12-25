// Reading for the checks zoning, streets, lots and variety: finished artifacts only, no function of the generator.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePack } from '../../core/pack.js';
import { RoadGraph } from '../../core/graph.js';
import { ZONE_LIST, unpackInfo } from '../../core/constants.js';
import { DISTRICTS } from '../../plan/masterplan.js';
import { sharedArr, sharedCopy } from '../../gen/lib/parallel.mjs';
const root = fileURLToPath(new URL('../../', import.meta.url)),
  TA = { f32: Float32Array, u8: Uint8Array, u16: Uint16Array };
/** Artifacts of a build folder; what is missing there comes from the folders of the environment variable BASE (commas) or from build/. */
export function reader(build) {
  const L = [build, ...(process.env.BASE || 'build').split(',')].map((d) => path.resolve(root, d)),
    f = (n) => {
      const p = L.map((d) => path.join(d, n)).find((q) => fs.existsSync(q));
      if (!p) throw new Error('no artifact ' + n);
      return p;
    };
  return {
    has: (n) => L.some((d) => fs.existsSync(path.join(d, n))),
    own: (n) => fs.existsSync(path.join(L[0], n)),
    arr: (n) => {
      const b = fs.readFileSync(f(n));
      return new TA[n.split('.').pop()](b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    },
    json: (n) => JSON.parse(fs.readFileSync(f(n), 'utf8')),
    pack: (n) => decodePack(fs.readFileSync(f(n))),
    graph: (n) => RoadGraph.decode(fs.readFileSync(f(n))),
  };
}
export const DN = 2400,
  cellOf = (x, z) =>
    Math.min(DN - 1, Math.max(0, Math.floor((z + 24000) / 20))) * DN +
    Math.min(DN - 1, Math.max(0, Math.floor((x + 24000) / 20)));
export const zoneKey = ZONE_LIST.map((z) => z.key),
  district = new Map(DISTRICTS.map((d) => [d.id, d]));
export { ZONE_LIST, unpackInfo };
/** Counting sort of points or boxes into square cells: { start, order } (shared). boxes: fn(i) -> [x0, z0, x1, z1] lists an item in every cell it touches. */
export function sortCells(n, C, fn) {
  const CN = Math.ceil(48000 / C),
    c = (v) => Math.min(CN - 1, Math.max(0, Math.floor((v + 24000) / C))),
    start = sharedArr(Uint32Array, CN * CN + 1);
  const each = (f) => {
    for (let i = 0; i < n; i++) {
      const b = fn(i);
      for (let z = c(b[1]); z <= c(b[3]); z++) for (let x = c(b[0]); x <= c(b[2]); x++) f(z * CN + x, i);
    }
  };
  each((k) => {
    start[k + 1]++;
  });
  for (let k = 0; k < CN * CN; k++) start[k + 1] += start[k];
  const at = Uint32Array.from(start),
    order = sharedArr(Uint32Array, start[CN * CN]);
  each((k, i) => {
    order[at[k]++] = i;
  });
  return { CN, C, start, order };
}
export const bands = (CN, k = 48) =>
  Array.from({ length: k }, (_, i) => ({ from: Math.floor((i * CN) / k), to: Math.floor(((i + 1) * CN) / k) }));
export { sharedArr, sharedCopy };
export const med = (l) => {
    const a = l.slice().sort((p, q) => p - q);
    return a.length ? a[a.length >> 1] : 0;
  },
  r1 = (v) => Math.round(v * 10) / 10,
  r2 = (v) => Math.round(v * 100) / 100,
  r3 = (v) => Math.round(v * 1000) / 1000;
/** Collects failures: worst first, at most 200, with the number of each kind. */
export class Faults {
  constructor() {
    this.l = [];
    this.n = {};
  }
  add(what, x, z, value, limit, score = 1, more) {
    this.n[what] = (this.n[what] || 0) + 1;
    this.l.push({ what, at: [Math.round(x), Math.round(z)], value, limit, score, ...more });
  }
  list() {
    const seen = {};
    return this.l
      .sort((a, b) => b.score - a.score)
      .filter((f) => (seen[f.what] = (seen[f.what] || 0) + 1) <= 40)
      .slice(0, 200)
      .map(({ score, ...f }) => f);
  }
}
