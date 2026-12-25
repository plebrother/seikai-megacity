// Doors, stairs and foundations of the houses half of the buildings, on lots above and below their street (DOORS_FAMILIES=a,b chooses others, DOORS_LIST=file writes all kinds of faults).
// Sample: of every archetype 3 lots spread over the city, the 2 with the lowest street in front, the 2 with the deepest foundation and 1 with a street beside it. All 2.4 million lots would take hours; the lots on slopes are where it goes wrong.
// Doors: the walker of verify/lib/doors-kernel.mjs (1.75 m tall, steps of up to 0.4 m, starts on the streets); the real ground (surface of the block, else terrain.f32) lies under the lot, so that a back door on the slope is judged by the ground it really has.
// Foundations: no wall (2 m tall, 1.2 m long) may end above the real ground, unless a floor or an underside closes it there (houses on posts, balconies, storeys that stand out) or a wall goes on below; 0.1 m on lod 0, 0.5 m on lod 1 and 2 (seen from 330 m, there 1.4 pixels).
// Special cases, counted: upper doors; back doors onto a closed yard; lots without a door of the kit (stalls, sheds, shrines). Each run plants three faults in memory on lots of one type per family and counts how many are found.
import fs from 'node:fs';
import { unpackInfo } from '../../core/constants.js';
import { decodePack } from '../../core/pack.js';
import { loadRegistry } from '../../src/buildings/index.js';
import { parallel, sharedCopy } from '../../gen/lib/parallel.mjs';
import { reader } from '../lib/land.mjs';
import { openGround, groundAt } from '../../core/ground.js';
export const title = 'houses: doors reached from the street, no wall ends above the ground';
const FAM = (
  process.env.DOORS_FAMILIES ||
  'houses,houses_modern,oldtown,shopstreet,hillside,rural,suburb,temples,poor,danchi,london,vertical_hk,res_mid'
).split(',');
export async function check({ build, log }) {
  const rd = reader(build),
    pk = rd.pack('buildings.skt'),
    Tm = sharedCopy(rd.arr('terrain.f32')),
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
        S = new Set([0.2, 0.5, 0.8].map((k) => L[Math.floor(k * L.length)])),
        few = (f, n) => {
          const T = L.map((i) => [f(i), i]).sort((p, q) => p[0] - q[0]);
          for (let k = 0; k < Math.min(n, T.length); k++) S.add(T[k][1]);
        };
      few((i) => F[i * 9 + 8], 2);
      few((i) => -F[i * 9 + 7], 2);
      {
        const c = L.filter((i) => unpackInfo(U[i * 3 + 2]).flags & 49);
        if (c.length) S.add(c[c.length >> 1]);
      }
      const plant = !planted.has(j.fam) && planted.add(j.fam);
      return { id: j.id, n: L.length, lots: [...S], plant: !!plant };
    });
  const B = rd.pack('blocks.skt').arrays,
    n = B.go.length - 1,
    box = new Float64Array(n * 4);
  for (let k = 0; k < n; k++) {
    const o = k * 4,
      a = B.go[k],
      e = B.go[k + 1];
    box[o] = box[o + 1] = 1e9;
    box[o + 2] = box[o + 3] = -1e9;
    for (let q = a + 2; q < e; q += 3) {
      const x = B.gp[a] + B.gp[q] / 100,
        z = B.gp[a + 1] + B.gp[q + 1] / 100;
      if (x < box[o]) box[o] = x;
      if (z < box[o + 1]) box[o + 1] = z;
      if (x > box[o + 2]) box[o + 2] = x;
      if (z > box[o + 3]) box[o + 3] = z;
    }
  }
  let open = 0;
  const itemAt = (x, z) => {
    for (let k = 0; k < n; k++) {
      const o = k * 4;
      if (x < box[o] || z < box[o + 1] || x > box[o + 2] || z > box[o + 3]) continue;
      const a = B.go[k],
        it = { x: B.gp[a], z: B.gp[a + 1], p: Array.from(B.gp.subarray(a + 2, B.go[k + 1])) },
        y = groundAt(openGround(it), x, z);
      if (y !== null && isFinite(y) && y > -1e8) return it;
    }
    open++;
    return null;
  };
  for (const j of jobs) j.items = j.lots.map((i) => itemAt(F[i * 9], F[i * 9 + 2]));
  const R = (
      await parallel(new URL('../lib/doorsa-kernel.mjs', import.meta.url), jobs, {
        shared: { F, U, names, Tm },
        threads: 6,
      })
    ).flat(),
    M = {
      types: jobs.length,
      lots: R.length,
      'lots on open terrain': open,
      'doors on the ground': 0,
      'reached from the street': 0,
      'back doors onto a closed yard': 0,
      'upper doors': 0,
      'lots without a door of the kit': 0,
      'planted faults found': '',
      'ground of the lots falls by up to m': 0,
      kinds: {},
    },
    W = {};
  let pf = 0,
    pn = 0;
  for (const r of R) {
    M['doors on the ground'] += r.s.ground || 0;
    M['reached from the street'] += r.s.reached || 0;
    M['back doors onto a closed yard'] += r.s.yard || 0;
    M['upper doors'] += r.s.upper || 0;
    M['lots without a door of the kit'] += r.s.none || 0;
    if (r.hi - r.lo > M['ground of the lots falls by up to m'])
      M['ground of the lots falls by up to m'] = +(r.hi - r.lo).toFixed(1);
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
  return { pass: !L.length && pf >= pn * 0.95, metrics: M, failures: L.slice(0, 200).map(({ w, ...f }) => f) };
}
