// Flicker test of the building families on the lots they really stand on: every archetype is built on a sample of its lots together with the houses next door.
//   node verify/lots.mjs [--build build] [--n 12] [--family houses | --arch id,id] [--lod 0] [--min 0.02] [--kinds 25] [--steep] [--part 1/3] [--over 0.75 metres out of the lot that are reported, --outs 8 lines of them]
// Lists the pairs of nearly coplanar faces grouped by the source lines that drew them (NEXT DOOR = faces of two houses), weighted with the number of lots in the city.
import os from 'node:os';
try {
  os.setPriority(os.constants.priority[process.env.HEAVY_FIRST ? 'PRIORITY_BELOW_NORMAL' : 'PRIORITY_LOW']);
} catch {
  /* keep the normal one */
}
import fs from 'node:fs';
import { decodePack } from '../core/pack.js';
import { loadRegistry } from '../src/buildings/index.js';
import { parallel, sharedCopy, sharedArr } from '../gen/lib/parallel.mjs';
import { Rng } from '../core/rng.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  build = arg('build', 'build'),
  n = +arg('n', 12),
  t0 = Date.now();
const pk = decodePack(fs.readFileSync(build + '/buildings.skt')),
  F = sharedCopy(pk.arrays.b_f32),
  U = sharedCopy(pk.arrays.b_u32),
  N = U.length / 3,
  names = pk.meta.archetypes,
  reg = await loadRegistry();
for (const e of reg.errors) console.log('LOAD ERROR', e.family, e.error);
// ---- grid of all lots, 64 m cells
const G = 750,
  cell = (x, z) =>
    Math.max(0, Math.min(G - 1, Math.floor((z + 24000) / 64))) * G +
    Math.max(0, Math.min(G - 1, Math.floor((x + 24000) / 64))),
  start = sharedArr(Int32Array, G * G + 1),
  item = sharedArr(Int32Array, N);
for (let i = 0; i < N; i++) start[cell(F[i * 9], F[i * 9 + 2]) + 1]++;
for (let c = 0; c < G * G; c++) start[c + 1] += start[c];
{
  const at = Int32Array.from(start);
  for (let i = 0; i < N; i++) item[at[cell(F[i * 9], F[i * 9 + 2])]++] = i;
}
const of = names.map(() => []);
for (let i = 0; i < N; i++) of[U[i * 3]].push(i);
const ids = arg('arch')?.split(','),
  fam = arg('family')?.split(','),
  [p, q] = arg('part', '1/1').split('/').map(Number);
const jobs = names
  .map((id, a) => ({ id, a }))
  .filter(
    ({ id, a }) =>
      of[a].length && reg.byId.get(id) && (!ids || ids.includes(id)) && (!fam || fam.includes(reg.byId.get(id).family)),
  )
  .filter((_, i) => i % q === p - 1)
  .map(({ id, a }) => {
    const r = new Rng(a * 7919 + +arg('seed', 1)),
      L = of[a].slice(); // half of the sample: the steepest of a larger draw
    const draw = Array.from(
        { length: Math.min(L.length, n * 6) },
        () => L.splice(Math.floor(r.next() * L.length), 1)[0],
      ),
      fall = (i) => F[i * 9 + 7] - F[i * 9 + 8];
    draw.sort((x, y) => fall(y) - fall(x));
    const k = Math.min(draw.length, n),
      s = Math.floor(k / (process.argv.includes('--steep') ? 1 : 2));
    return {
      id,
      city: of[a].length,
      lots: [
        ...draw.slice(0, s),
        ...draw
          .slice(s)
          .filter((_, i, A) => i % Math.max(1, Math.floor(A.length / Math.max(1, k - s))) === 0)
          .slice(0, k - s),
      ],
    };
  });
const R = await parallel(new URL('./lots-kernel.mjs', import.meta.url), jobs, {
  shared: { F, U, start, item, G, names, lod: +arg('lod', 0), min: +arg('min', 0.02), over: +arg('over', 0.75) },
});
const K = new Map();
let bad = 0,
  thrown = 0;
for (const r of R) {
  let a = 0;
  for (const g of r.groups) {
    a += g.area;
    const w = (g.area / r.n) * r.city,
      o = K.get(g.key) || { ...g, est: 0, n: 0, area: 0, who: new Set() };
    o.est += w;
    o.n += g.n;
    o.area += g.area;
    o.who.add(r.id);
    K.set(g.key, o);
  }
  if (a > 0.05) bad++;
  thrown += r.thrown.length;
  for (const t of r.thrown.slice(0, 1)) console.log('THROWS', r.id, t);
}
const tot = [...K.values()].reduce((s, o) => s + o.est, 0);
console.log(
  `${jobs.length} archetypes on ${R.reduce((s, r) => s + r.n, 0)} lots: ${bad} with pairs, ${[...K.values()].reduce((s, o) => s + o.n, 0)} pairs, about ${tot.toFixed(0)} m2 in the whole city (${N} lots), ${thrown} thrown, ${((Date.now() - t0) / 1000).toFixed(0)} s`,
);
const out = R.filter((r) => r.out.length)
  .sort((a, b) => b.out[0][0] - a.out[0][0])
  .slice(0, +arg('outs', 8));
if (out.length)
  for (const r of out)
    console.log(
      `stands out of the lot: ${r.id} ${r.out[0][0].toFixed(2)} m (${r.out.length} of ${r.n})  ${r.out[0][3]}\n     ${r.out[0][2]}`,
    );
for (const o of [...K.values()].sort((a, b) => b.est - a.est).slice(0, +arg('kinds', 25)))
  console.log(
    `${o.est.toFixed(1)} m2/city ${o.n}x ${o.next ? 'NEXT DOOR ' : ''}${[...o.who].slice(0, 4).join(',')}${o.who.size > 4 ? ` +${o.who.size - 4}` : ''}  facing ${o.w.n} gap ${o.w.gap}  ${o.w.a} / ${o.w.b}\n     ${o.key}\n     e.g. ${o.eg}`,
  );
