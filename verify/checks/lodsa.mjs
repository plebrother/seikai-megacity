// What a building looks like must not jump when its level of detail changes: 0 > 1 at 330 m, 1 > 2 at 1.3 km, 2 > far box at 4.2 km.
// Families: the houses and streets of flats (the towers, offices, shops and works are the subject of another check; LODS_FAMILIES=a,b chooses others).
// Sample: 8 real lots of every archetype, spread evenly over all lots of the city that carry it (a type is one piece of code, so the size of the lot is what varies). LODS_N=20 takes more.
// Limits of the task: 4 % or 0.6 m of the outline (each edge of the plan, height of the roof, mean height = volume over plan), 0.08 colour distance (sRGB, 0..1) of the roof and of every wall as seen from outside.
// The far record has one wall colour and one pattern for all four sides: there the mean colour of all walls is compared.
// Open lots (a garden square, a cemetery, a court behind nets: bodies wider than 0.8 m and higher than a fence cover less than 8 % of the lot) have no outline, only the mean colour seen from above is compared.
// Special case, counted and not failed: "top" of a pitched roof as a far box. A box that keeps the volume has to end below the ridge; its mean height is tested instead.
import fs from 'node:fs';
import { decodePack } from '../../core/pack.js';
import { loadRegistry } from '../../src/buildings/index.js';
import { parallel, sharedCopy } from '../../gen/lib/parallel.mjs';
export const title = 'houses: outline and colours stay when the level of detail changes';
const FAM = (
    process.env.LODS_FAMILIES ||
    'houses,houses_modern,oldtown,shopstreet,hillside,rural,suburb,temples,poor,danchi,london,vertical_hk,res_mid'
  ).split(','),
  STEP = ['lod 0 > 1', 'lod 1 > 2', 'lod 2 > far'],
  PX = [0.35, 1.39, 4.5]; // metres per pixel at 330 m, 1.3 km, 4.2 km (1080 lines, 60 degrees): how many of the jumps can be seen at all, for information
export async function check({ build, log }) {
  const pk = decodePack(fs.readFileSync(build + '/buildings.skt')),
    F = sharedCopy(pk.arrays.b_f32),
    U = sharedCopy(pk.arrays.b_u32),
    names = pk.meta.archetypes,
    reg = await loadRegistry(),
    of = names.map(() => []),
    N = U.length / 3,
    n = +process.env.LODS_N || 8,
    only = process.env.LODS_ARCH?.split(',');
  for (let i = 0; i < N; i++) of[U[i * 3]].push(i);
  const jobs = names
    .map((id, a) => ({ id, city: of[a].length, a }))
    .filter((j) => j.city && FAM.includes(reg.byId.get(j.id)?.family) && (!only || only.includes(j.id)))
    .map((j) => {
      const L = of[j.a],
        k = Math.min(n, L.length);
      return {
        id: j.id,
        city: j.city,
        lots: Array.from({ length: k }, (_, i) => L[Math.floor(((i + 0.5) * L.length) / k)]),
      };
    });
  const seen = [],
    R = await parallel(new URL('../lib/lods-kernel.mjs', import.meta.url), jobs, {
      shared: { F, U, names },
      threads: 6,
    }),
    failures = [],
    M = { types: jobs.length, lots: 0, 'open lots': 0, 'lots with a jump': 0, 'ridge above the far box': 0 },
    worst = {},
    types = new Set();
  for (const s of STEP)
    M[s] = {
      bad: 0,
      'edge over 2 pixels': 0,
      'edge over 2 pixels, only parts higher than 2 pixels (lots)': 0,
      'colour over twice the limit': 0,
      'median edge m': [],
      'median colour': [],
    };
  for (const r of R)
    for (const q of r.rows) {
      M.lots++;
      let hit = false;
      if (q.empty) {
        failures.push({ what: `${r.id} ${r.i}: a level draws nothing`, value: 0, limit: 1, w: 99 });
        continue;
      }
      q.d.forEach((o, s) => {
        for (const [k, [v, lim, info]] of Object.entries(o)) {
          if (k === 'open') {
            if (!s) M['open lots']++;
            continue;
          }
          if (k === 'seen') {
            if (v > 2 * PX[s] && !o.open) {
              M[STEP[s]]['edge over 2 pixels, only parts higher than 2 pixels (lots)']++;
              seen.push([v / PX[s], `${r.id} ${STEP[s]} ${v.toFixed(1)} m`, q.at]);
            }
            continue;
          }
          const c = k.startsWith('wall') || k === 'roof' || k === 'ground';
          M[STEP[s]][c ? 'median colour' : 'median edge m'].push(v);
          if (v <= lim) continue;
          if (s === 2 && k === 'top' && info < 0) {
            M['ridge above the far box']++;
            continue;
          }
          hit = true;
          M[STEP[s]].bad++;
          if (c) {
            if (v > lim * 2) M[STEP[s]]['colour over twice the limit']++;
          } else if (v > 2 * PX[s]) M[STEP[s]]['edge over 2 pixels']++;
          types.add(r.id);
          const w = v / lim,
            key = `${r.id}|${s}|${k}`;
          (worst[key] ||= { n: 0, w: 0 }).n++;
          if (w > worst[key].w)
            Object.assign(worst[key], {
              w,
              of: r.rows.length,
              f: {
                what: `${r.id} ${STEP[s]} ${k} (${c ? info : (info > 0 ? '+' : '') + info.toFixed(2) + ' m'}) lot ${q.size}`,
                at: q.at,
                value: +v.toFixed(3),
                limit: +lim.toFixed(3),
              },
            });
        }
      });
      if (hit) M['lots with a jump']++;
    }
  const med = (a) => {
    a.sort((x, y) => x - y);
    return a.length ? +a[a.length >> 1].toFixed(3) : 0;
  };
  for (const s of STEP) for (const k of ['median edge m', 'median colour']) M[s][k] = med(M[s][k]);
  M['types with a jump'] = types.size;
  for (const o of Object.values(worst))
    failures.push({ ...o.f, what: o.f.what + `, ${o.n} of ${o.of} lots`, w: o.w * (0.5 + o.n / o.of) });
  failures.sort((a, b) => b.w - a.w);
  if (process.env.LODS_LIST)
    fs.writeFileSync(
      process.env.LODS_LIST,
      failures.map((f) => `${f.w.toFixed(2)}\t${f.what}\t${f.value}\t${f.limit}\t${f.at}`).join('\n'),
    );
  if (process.env.LODS_SEEN)
    fs.writeFileSync(
      process.env.LODS_SEEN,
      seen
        .sort((a, b) => b[0] - a[0])
        .map((v) => v.join('\t'))
        .join('\n'),
    );
  log(`${failures.length} kinds of jumps`);
  return { pass: !failures.length, metrics: M, failures: failures.slice(0, 200).map(({ w, ...f }) => f) };
}
