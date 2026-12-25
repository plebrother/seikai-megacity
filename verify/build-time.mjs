// How long do the layers take to build a tile? One thread, every tile built twice (the second time counts: warm code).
//   node verify/build-time.mjs [--data public/data] [--at x,z ...] [--n 6 --seed 1] [--lod 0,1,2] [--top 12]
// Without --at: the n busiest tiles out of a random sample. Prints milliseconds and triangles per layer and level of detail for one tile of 500 m.
import fs from 'node:fs';
import path from 'node:path';
import { loadLayers, parseTile, tileView, buildCell, Out } from '../src/engine/build.js';
import { loadRegistry } from '../src/buildings/index.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  dir = arg('data', 'public/data'),
  at = [];
process.argv.forEach((a, i) => {
  if (a === '--at') at.push(process.argv[i + 1].split(',').map(Number));
});
const world = JSON.parse(fs.readFileSync(path.join(dir, 'world.json'), 'utf8')),
  lods = arg('lod', '0,1,2').split(',').map(Number),
  t0 = performance.now(),
  [L, reg] = await Promise.all([loadLayers(), loadRegistry()]);
console.log(`modules loaded in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
let names;
if (at.length) names = at.map(([x, z]) => `${Math.floor((x + 24000) / 500)}_${Math.floor((z + 24000) / 500)}.skt`);
else {
  let s = +arg('seed', 1);
  const all = fs.readdirSync(path.join(dir, 'tiles')),
    pick = new Set();
  while (pick.size < Math.min(all.length, 160)) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    pick.add(all[s % all.length]);
  }
  names = [...pick]
    .map((f) => [f, fs.statSync(path.join(dir, 'tiles', f)).size])
    .sort((a, b) => b[1] - a[1])
    .slice(0, +arg('n', 6))
    .map((q) => q[0]);
}
const T = new Map(),
  add = (k, l, ms, tris) => {
    const r = T.get(k) || T.set(k, {}).get(k),
      v = (r[l] ||= [0, 0]);
    v[0] += ms;
    v[1] += tris;
  };
for (const f of names) {
  const b = fs.readFileSync(path.join(dir, 'tiles', f)),
    a0 = performance.now(),
    t = parseTile(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  add('(parse)', lods[0], performance.now() - a0, 0);
  for (const lod of lods)
    for (const q of lod ? [-1] : [0, 1, 2, 3])
      for (let pass = 0; pass < 2; pass++) {
        const v = tileView(t, lod, q, world.archetypes, {});
        for (const l of L.layers) {
          const one = [l],
            a = performance.now();
          let r;
          try {
            r = buildCell(v, one, reg);
          } catch (e) {
            if (pass) console.log(l.id, String(e).slice(0, 120));
            continue;
          }
          if (pass) add(l.id, lod, performance.now() - a, r.tris || 0);
        }
      }
}
void Out;
const n = names.length,
  sum = {};
for (const r of T.values())
  for (const l of lods) {
    sum[l] ||= [0, 0];
    if (r[l]) {
      sum[l][0] += r[l][0];
      sum[l][1] += r[l][1];
    }
  }
console.log(
  `${n} tiles: ${names.join(' ')}\nlayer          ${lods.map((l) => `lod ${l}: ms / thousand triangles`.padEnd(34)).join('')}`,
);
for (const [k, r] of [...T]
  .sort((a, b) => lods.reduce((s, l) => s + (b[1][l]?.[0] || 0) - (a[1][l]?.[0] || 0), 0))
  .slice(0, +arg('top', 14)))
  console.log(
    k.padEnd(15) +
      lods
        .map((l) => (r[l] ? `${(r[l][0] / n).toFixed(1)} / ${(r[l][1] / n / 1000).toFixed(1)}` : '-').padEnd(34))
        .join(''),
  );
console.log(
  'all'.padEnd(15) +
    lods.map((l) => `${(sum[l][0] / n).toFixed(1)} / ${(sum[l][1] / n / 1000).toFixed(1)}`.padEnd(34)).join(''),
);
