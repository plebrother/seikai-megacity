// Measures how the mean colour of walls and roofs changes from one level of detail to the next and writes the correction table src/buildings/lodfit.js.
//   node tools/lodfit.mjs --build build/next [--n 14] [--family a,b] [--arch id,id] [--dry]
// Works on real lots spread over the city, but never on the eight that verify/checks/lodsa.mjs and lodsb.mjs measure, so the checks stay a test on lots the table has not seen.
import fs from 'node:fs';
import { decodePack } from '../core/pack.js';
import { loadRegistry } from '../src/buildings/index.js';
import { parallel, sharedCopy } from '../gen/lib/parallel.mjs';
import { LODFIT } from '../src/buildings/lodfit.js';
const FAM =
  'cbd_towers,cbd_offices,commercial,station_front,res_tower,vertical_podium,civic,industrial,port,tech,hotels,waterfront,openlots,construction';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i < 0
      ? d
      : process.argv[i + 1]?.startsWith('--') || process.argv[i + 1] === undefined
        ? true
        : process.argv[i + 1];
  },
  n = +arg('n', 14),
  fam = arg('family', FAM).split(','),
  only = arg('arch', '').split(',').filter(Boolean);
const pk = decodePack(fs.readFileSync(arg('build', 'build') + '/buildings.skt')),
  F = sharedCopy(pk.arrays.b_f32),
  U = sharedCopy(pk.arrays.b_u32),
  names = pk.meta.archetypes,
  reg = await loadRegistry(),
  of = names.map(() => []);
for (let i = 0; i < U.length / 3; i++) of[U[i * 3]].push(i);
const jobs = names
  .map((id, a) => ({ id, a }))
  .filter((j) => of[j.a].length && fam.includes(reg.byId.get(j.id)?.family) && (!only.length || only.includes(j.id)))
  .map((j) => {
    const L = of[j.a],
      k = Math.min(8, L.length),
      used = new Set(L.length > 8 ? Array.from({ length: k }, (_, i) => Math.floor(((i + 0.5) * L.length) / k)) : []),
      m = Math.min(n, L.length - used.size),
      lots = [];
    for (let i = 0; i < m; i++) {
      let p = Math.floor(((i + 0.23) * L.length) / m);
      while (used.has(p)) p = (p + 1) % L.length;
      used.add(p);
      lots.push(L[p]);
    }
    return { id: j.id, lots, front: !FAM.split(',').includes(reg.byId.get(j.id)?.family) };
  });
const t0 = Date.now(),
  R = await parallel(new URL('./lib/lodfit-kernel.mjs', import.meta.url), jobs, { shared: { F, U, names } }),
  T = { ...LODFIT };
let e0 = 0,
  e1 = 0;
for (const r of R) {
  if (r.fit) T[r.id] = r.fit;
  else delete T[r.id];
  for (const [a, b] of r.score) {
    e0 += a;
    e1 += b;
  }
}
console.log(
  `${jobs.length} types, ${R.filter((r) => r.fit).length} corrected, error ${e0.toFixed(1)} > ${e1.toFixed(1)}, ${((Date.now() - t0) / 1000).toFixed(0)} s`,
);
if (!arg('dry', false)) {
  const f = new URL('../src/buildings/lodfit.js', import.meta.url);
  {
    const now = { ...(await import(f.href + '?now=' + Date.now())).LODFIT };
    for (const r of R) {
      if (r.fit) now[r.id] = r.fit;
      else delete now[r.id];
    }
    for (const k of Object.keys(T)) delete T[k];
    Object.assign(T, now);
  }
  /* the other half may have written its types meanwhile */ const head = fs
    .readFileSync(f, 'utf8')
    .split('export const')[0];
  fs.writeFileSync(
    f,
    head +
      'export const LODFIT = {\n' +
      Object.keys(T)
        .sort()
        .map((k) => `  ${k}: ${JSON.stringify(T[k])},`)
        .join('\n') +
      '\n};\n',
  );
}
