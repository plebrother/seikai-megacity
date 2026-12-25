// Doors, stairs and foundations of the buildings that are not houses, on lots above and below their street (DOORS_FAMILIES=a,b chooses others).
// Sample: of every archetype 3 lots spread over the city, the 2 with the lowest street in front, the 2 with the deepest foundation and 1 with a street beside it: the sloping lots are where it goes wrong.
// The doors are found by the name of the kit function that drew them (door, entrance, shopFront, rollerDoor); all the rest is measured on the triangles alone:
// a walker of 1.75 m starts on the street (and on side streets), climbs steps of up to 0.4 m and has to reach the foot of every door on the ground; in front of a door there is a floor at the height of its foot.
// Foundations: from each side a column that is closed above the lot has to be closed down to 6 cm above the lowest ground of the lot; on lod 0 and 1 the slab makes every column closed.
// Special cases, counted: doors of loading docks (as high as a lorry), upper doors higher than 6 m (escape stairs have their own shape test in the kit), doors that face out of the lot over its border.
// Each run plants three faults in memory on the lots of one type per family (doors raised by 0.9 m, a wall along the street, the skirt taken away) and counts how many of them are found.
import fs from 'node:fs';
import { unpackInfo } from '../../core/constants.js';
import { decodePack } from '../../core/pack.js';
import { loadRegistry } from '../../src/buildings/index.js';
import { parallel, sharedCopy } from '../../gen/lib/parallel.mjs';
export const title = 'towers, offices, shops, works: doors reached from the street, no wall ends above the ground';
const FAM = (
  process.env.DOORS_FAMILIES ||
  'cbd_towers,cbd_offices,commercial,station_front,res_tower,vertical_podium,civic,industrial,port,tech,hotels,waterfront,openlots,construction'
).split(',');
export async function check({ build, log }) {
  const pk = decodePack(fs.readFileSync(build + '/buildings.skt')),
    F = sharedCopy(pk.arrays.b_f32),
    U = sharedCopy(pk.arrays.b_u32),
    names = pk.meta.archetypes,
    reg = await loadRegistry(),
    of = names.map(() => []),
    only = process.env.DOORS_ARCH?.split(','),
    planted = new Set();
  for (let i = 0; i < U.length / 3; i++) of[U[i * 3]].push(i);
  const jobs = names
    .map((id, a) => ({ id, a, fam: reg.byId.get(id)?.family }))
    .filter((j) => of[j.a].length && FAM.includes(j.fam) && (!only || only.includes(j.id)))
    .map((j) => {
      const L = of[j.a],
        S = new Set(
          (process.env.DOORS_Q ? process.env.DOORS_Q.split(',').map(Number) : [0.3, 0.7]).map(
            (k) => L[Math.floor(k * L.length)],
          ),
        ),
        few = (f, n) => {
          const T = L.map((i) => [f(i), i]).sort((p, q) => p[0] - q[0]);
          for (let k = 0; k < Math.min(n, T.length); k++) S.add(T[k][1]);
        };
      few((i) => F[i * 9 + 8], 2);
      few((i) => -F[i * 9 + 7], 1);
      {
        const c = L.filter((i) => unpackInfo(U[i * 3 + 2]).flags & 49);
        if (c.length) S.add(c[c.length >> 1]);
      }
      const plant = !planted.has(j.fam) && planted.add(j.fam);
      return { id: j.id, lots: [...S], plant: !!plant };
    });
  const R = (
      await parallel(new URL('../lib/doors-kernel.mjs', import.meta.url), jobs, { shared: { F, U, names }, threads: 6 })
    ).flat(),
    M = {
      types: jobs.length,
      lots: R.length,
      'doors on the ground': 0,
      'reached from the street': 0,
      'doors of loading docks (not tested)': 0,
      'upper doors': 0,
      'lots without a door of the kit': 0,
      'planted faults found': '',
      kinds: {},
    },
    W = {};
  let pf = 0,
    pn = 0;
  for (const r of R) {
    M['doors on the ground'] += r.s.ground || 0;
    M['reached from the street'] += r.s.reached || 0;
    M['doors of loading docks (not tested)'] += r.s.dock || 0;
    M['back doors onto a closed yard'] = (M['back doors onto a closed yard'] || 0) + (r.s.yard || 0);
    M['upper doors'] += r.s.upper || 0;
    M['lots without a door of the kit'] += r.s.none || 0;
    if (r.plant)
      for (const [k, v] of Object.entries(r.plant))
        if (v !== null) {
          pn++;
          if (v) pf++;
          else log(`planted fault not found: ${k} ${r.id} ${r.at.map((q) => q.toFixed(1))}`);
        }
    for (const o of r.out) {
      M.kinds[o.kind] = (M.kinds[o.kind] || 0) + 1;
      const w = (W[`${r.id}|${o.kind}`] ||= { n: 0, v: -1, lots: new Set() });
      w.n++;
      w.lots.add(r.i);
      if (o.v > w.v)
        Object.assign(w, {
          v: o.v,
          f: {
            what: `${r.id}: ${o.kind}, ${o.what} (lot ${r.size})`,
            at: r.at.map((v) => +v.toFixed(1)),
            value: +o.v.toFixed(2),
            limit: 0,
          },
        });
    }
  }
  M['planted faults found'] = `${pf} of ${pn}`;
  const L = Object.values(W)
    .map((w) => ({ ...w.f, what: w.f.what + `, ${w.n} on ${w.lots.size} lots`, w: w.v * w.lots.size }))
    .sort((a, b) => b.w - a.w);
  if (process.env.DOORS_LIST)
    fs.writeFileSync(process.env.DOORS_LIST, L.map((f) => `${f.what}\t${f.value}\t${f.at}`).join('\n'));
  log(`${L.length} kinds of faults`);
  return { pass: !L.length && pf === pn, metrics: M, failures: L.slice(0, 200).map(({ w, ...f }) => f) };
}
