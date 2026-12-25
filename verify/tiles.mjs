// Builds real tiles in node with all layers and looks for flicker sources across modules:
// coplanar overlaps between any two parts, terrain poking through roads or lots, layer errors.
//   node verify/tiles.mjs [--data public/data] [--n 48] [--tiles 40_60,41_60] [--lods 0,1,2] [--layers roads,terrain] [--seed 1] [--kinds 14]
import os from 'node:os';
try {
  os.setPriority(os.constants.priority[process.env.HEAVY_FIRST ? 'PRIORITY_BELOW_NORMAL' : 'PRIORITY_LOW']);
} catch {
  /* keep the normal one */
}
import fs from 'node:fs';
import { parallel } from '../gen/lib/parallel.mjs';
import { Rng } from '../core/rng.js';
const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const data = arg('data', 'public/data'),
  world = JSON.parse(fs.readFileSync(data + '/world.json', 'utf8')),
  r = new Rng(+arg('seed', 1));
const list =
    arg('tiles')?.split(',') ||
    Array.from({ length: +arg('n', 48) }, () => {
      const k = r.pick(world.tiles);
      return `${k % 96}_${Math.floor(k / 96)}`;
    }),
  res = await parallel(new URL('./tiles-kernel.mjs', import.meta.url), list, {
    shared: { data, lods: arg('lods', '0,1,2').split(',').map(Number), layers: arg('layers')?.split(',') },
  });
let A = 0,
  P = 0,
  pk = 0,
  lp = 0;
const W = [],
  E = new Set();
for (const o of res) {
  A += o.area;
  P += o.pairs;
  pk += o.poke;
  lp += o.lotPoke;
  W.push(...o.worst.map((w) => ({ tile: o.k, ...w })));
  if (o.poke) W.push({ tile: o.k, poke: o.pokeMax, at: o.pokeAt, area: 0 });
  o.errors.forEach((e) => E.add(e.split('\n').slice(0, 3).join(' ')));
}
W.sort((a, b) => b.area - a.area);
console.log(
  `${list.length} tiles: flicker pairs ${P} (${A.toFixed(2)} m2), terrain above road/sidewalk triangles ${pk}, lots pierced by terrain ${lp}, layer errors ${E.size}`,
);
const K = new Map();
for (const w of W) {
  if (!w.a) continue;
  const k = `${w.bucket} ${[w.a, w.b].sort().join(' | ')}`,
    q = K.get(k) || [0, 0, w];
  q[0]++;
  q[1] += w.area;
  K.set(k, q);
}
for (const [k, q] of [...K].sort((a, b) => b[1][1] - a[1][1]).slice(0, +arg('kinds', 14)))
  console.log(
    `${q[0]} x ${q[1].toFixed(2)} m2  ${k}  e.g. ${q[2].tile} ${q[2].at} n ${q[2].n} gap ${q[2].gap} lod ${q[2].lod}`,
  );
for (const w of W.filter((v) => v.poke).slice(0, 4)) console.log(JSON.stringify(w));
for (const e of [...E].slice(0, 10)) console.log('ERR', e);
process.exitCode = P || pk || lp || E.size ? 1 : 0;
