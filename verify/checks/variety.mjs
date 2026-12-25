// Is the city copy and paste? The types of all lots of the city are looked at (2.7 million), equal types side by side and repeated rows too. Colours (farArchetype gives the main wall and roof colour of a lot, about 0.5 ms each) are
// compared in whole cells of 240 m, every 40th cell of the city: about 70,000 lots, 45,000 pairs of neighbours; the share of equal colours is then known to 0.2 points. Pairs of one type are compared in the whole city.
// Limits: 18 % for the most common type of a district and "no equal neighbours" are the order for this city; there is no such number in docs/reference. Numbers of special uses: docs/reference has none for schools, temples ...,
// the ranges in SPECIAL are orders of magnitude for the 23 wards of Tokyo from general knowledge (low confidence), therefore wide. Legitimate repetition, counted but not judged: terraces (style london and rows planned as one building project), slabs of an estate (family danchi),
// yards of one kind side by side (containers, tanks).
import { parallel } from '../../gen/lib/parallel.mjs';
import { loadRegistry } from '../../src/buildings/index.js';
import {
  reader,
  DN,
  cellOf,
  zoneKey,
  district,
  ZONE_LIST,
  unpackInfo,
  sortCells,
  bands,
  sharedArr,
  sharedCopy,
  med,
  r1,
  r2,
  r3,
  Faults,
} from '../lib/urban-data.mjs';
export const title = 'variety: types per district, equal neighbours, colours, rows, special uses';
const TOP = 0.18,
  OPEN = new Set([
    'carpark',
    'vacant',
    'sports',
    'allotment',
    'cemetery',
    'garden_square',
    'greenhouse',
    'containers',
    'tanks',
    'scrap',
    'trucks',
    'bulk',
    'site',
  ]);
/** Per km2 of urban land [min, max]. Tokyo 23 wards: about 1800 schools, 400 hospitals, 220 fire stations, 900 police boxes, 1900 temples, 1100 shrines, 600 petrol stations on 627 km2. */
const SPECIAL = {
  school: [0.9, 4],
  hospital: [0.15, 1],
  fire: [0.15, 0.7],
  police: [0.5, 2.5],
  temple: [0.5, 5],
  shrine: [0.4, 3],
  kindergarten: [0.8, 7],
  library: [0.12, 0.8],
  hall: [0.15, 1.5],
  church: [0.08, 1.5],
  gas: [0.3, 2],
  clinic: [1, 12],
  cemetery: [0.3, 5],
  market: [0.1, 2],
  hotel: [0.15, 2.5],
};
/** Families or forms that make no sense in a zone (zone of the raster at the lot AND within 60 m around, so that borders do not count). */
const WRONG = [
  [
    'works and tanks beside homes',
    (a) => ['industrial', 'port'].includes(a.family) && !a.use,
    ['RES_LOW', 'RES_MID', 'HILLSIDE', 'HERITAGE', 'SUBURB', 'DANCHI', 'RES_HIGH', 'RESORT'],
  ],
  [
    'farmhouse in the centre',
    (a) => a.family === 'rural',
    ['CBD', 'COMMERCIAL', 'VERTICAL', 'MIXED', 'RES_HIGH', 'WATERFRONT'],
  ],
  [
    'Hong Kong block outside the vertical quarter',
    (a) => a.family === 'vertical_hk',
    ['RES_LOW', 'SUBURB', 'HERITAGE', 'OLDTOWN', 'CIVIC', 'INDUSTRIAL', 'PORT', 'FARM'],
  ],
  [
    'shack in a good quarter',
    (a) => a.family === 'poor' && !/empty|shrine/.test(a.id),
    ['CBD', 'COMMERCIAL', 'CIVIC', 'HILLSIDE', 'RESORT', 'TECH', 'WATERFRONT', 'SUBURB', 'RES_HIGH'],
  ],
  [
    'single house in the centre',
    (a) => ['houses', 'suburb', 'hillside'].includes(a.family),
    ['CBD', 'VERTICAL', 'INDUSTRIAL', 'PORT'],
  ],
];
const TOWERS_NOT_IN = new Set(['RES_LOW', 'SUBURB', 'HERITAGE', 'OLDTOWN', 'FARM']);
const rgb = (a, b) =>
  Math.abs((a >> 16) - (b >> 16)) + Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) + Math.abs((a & 255) - (b & 255));
/** Houses of one terrace share the upper 20 bits of the seed and differ in the lower 12; two houses with the very same seed are copies. */
const row1 = (U, i, j) => U[i * 3 + 1] >>> 12 === U[j * 3 + 1] >>> 12 && U[i * 3 + 1] !== U[j * 3 + 1];
/** measure(world) works on arrays, so that the self test can hand in planted faults. */
export async function measure({ F, U, ids, Z, D, lots, log = () => {} }) {
  const reg = await loadRegistry(),
    A = ids.map((id) => reg.byId.get(id)),
    n = U.length / 3,
    faults = new Faults(),
    M = { lots: n },
    col = sharedArr(Uint32Array, n),
    roof = sharedArr(Uint32Array, n),
    G = sortCells(n, 40, (i) => [F[i * 9], F[i * 9 + 2], F[i * 9], F[i * 9 + 2]]);
  const shared = {
      F: F.buffer instanceof SharedArrayBuffer ? F : sharedCopy(F),
      U: U.buffer instanceof SharedArrayBuffer ? U : sharedCopy(U),
      col,
      roof,
      ids,
      ...G,
    },
    kernel = new URL('../lib/urban-kernel.mjs', import.meta.url),
    pairs = await parallel(
      kernel,
      bands(G.CN).map((b) => ({ kind: 'beside', ...b })),
      { shared },
    );
  log('neighbours');
  const inCell = (i) =>
      ((Math.floor((F[i * 9] + 24000) / 240) * 73856093) ^ (Math.floor((F[i * 9 + 2] + 24000) / 240) * 19349663)) >>> 0,
    sample = (i) => (inCell(i) % 997) % (n < 1e5 ? 1 : 40) === 0;
  const at = (i) => [F[i * 9], F[i * 9 + 2]],
    zoneAt = (i) => Z[cellOf(...at(i))],
    ordinary = (i) => {
      const a = A[U[i * 3]];
      return a && !a.use && a.family !== 'openlots' && a.family !== 'gaps';
    };
  // ---- types per district
  const per = new Map(),
    all = new Uint32Array(ids.length),
    base = zoneKey.length;
  for (let i = 0; i < n; i++) {
    all[U[i * 3]]++;
    if (!ordinary(i)) continue;
    const d = D[cellOf(...at(i))];
    let q = per.get(d);
    if (!q) per.set(d, (q = { n: 0, c: new Uint32Array(ids.length), x: 0, z: 0 }));
    q.n++;
    q.c[U[i * 3]]++;
    q.x += F[i * 9];
    q.z += F[i * 9 + 2];
  }
  const rows = [];
  for (const [d, q] of per) {
    if (q.n < 60) continue;
    let m = 0,
      k = 0,
      h = 0;
    for (let t = 0; t < ids.length; t++)
      if (q.c[t]) {
        k++;
        const p = q.c[t] / q.n;
        h -= p * Math.log(p);
        if (q.c[t] > q.c[m]) m = t;
      }
    const D0 = district.get(d);
    rows.push({
      id: d,
      zh: D0?.zh,
      zone: D0?.zone,
      n: q.n,
      top: q.c[m] / q.n,
      type: ids[m],
      kinds: k,
      eff: Math.exp(h),
      c: q.c,
      at: [q.x / q.n, q.z / q.n],
    });
  }
  for (const r of rows)
    if (r.top > TOP && r.n >= 100)
      faults.add(
        'most common type of a district',
        ...r.at,
        `${r.id} ${r.zh}: ${r.type} ${r1(r.top * 100)} % of ${r.n}`,
        TOP * 100 + ' %',
        50 + r.top * 100,
      );
  for (const r of rows)
    if (r.n >= 1000 && r.kinds < 25)
      faults.add('few types in a district', ...r.at, `${r.id} ${r.zh}: ${r.kinds} types`, 25, 60 - r.kinds);
  rows.sort((a, b) => b.top - a.top);
  Object.assign(M, {
    districts: rows.length,
    top_share_worst: r3(rows[0]?.top || 0),
    top_share_median: r3(med(rows.map((r) => r.top))),
    top_share_over_limit: rows.filter((r) => r.top > TOP && r.n >= 100).length,
    worst_districts: rows.slice(0, 6).map((r) => `${r.id} ${r.zone} ${r.type} ${r1(r.top * 100)}`),
    kinds_median: med(rows.map((r) => r.kinds)),
    effective_kinds_median: r1(med(rows.map((r) => r.eff))),
  });
  // ---- districts of one zone that are built with the same houses: cosine of the shares of the types
  const like = [];
  for (let i = 0; i < rows.length; i++)
    for (let j = 0; j < i; j++) {
      const a = rows[i],
        b = rows[j];
      if (a.zone !== b.zone || a.n < 1000 || b.n < 1000) continue;
      let ab = 0,
        aa = 0,
        bb = 0;
      for (let t = 0; t < ids.length; t++) {
        ab += a.c[t] * b.c[t];
        aa += a.c[t] ** 2;
        bb += b.c[t] ** 2;
      }
      like.push([ab / Math.sqrt(aa * bb), a, b]);
    }
  like.sort((a, b) => b[0] - a[0]);
  M.mix_similarity_median = r3(med(like.map((l) => l[0])));
  M.mix_look_alikes = like.filter((l) => l[0] > 0.97).length;
  for (const [v, a, b] of like)
    if (v > 0.97)
      faults.add(
        'two districts with the same mix of houses',
        ...a.at,
        `${a.id} ${a.zh} / ${b.id} ${b.zh}: ${r3(v)}`,
        0.97,
        30 * v,
      );
  // ---- neighbours in a row
  const need = new Uint8Array(n);
  for (const l of pairs)
    for (let k = 0; k < l.length; k += 2) {
      const i = l[k],
        j = l[k + 1],
        a = A[U[i * 3]];
      if (
        sample(i) ||
        (a && U[i * 3] === U[j * 3] && a.style !== 'london' && a.family !== 'danchi' && !a.use && !row1(U, i, j))
      )
        need[i] = need[j] = 1;
    }
  const list = [];
  for (let i = 0; i < n; i++) if (need[i]) list.push(i);
  M.lots_with_colour = list.length;
  const J = [];
  for (let k = 0; k < list.length; k += 1500) J.push({ kind: 'colour', list: list.slice(k, k + 1500) });
  await parallel(kernel, J, { shared });
  log('colours');
  const right = new Int32Array(n).fill(-1),
    P = { pairs: 0, type: 0, copy: 0, colour: 0, seen: 0, planned: 0 },
    zc = {},
    copies = [];
  for (const l of pairs)
    for (let k = 0; k < l.length; k += 2) {
      const i = l[k],
        j = l[k + 1],
        a = A[U[i * 3]],
        b = A[U[j * 3]];
      if (!a || !b) continue;
      const terrace = row1(U, i, j);
      if (a === b && (a.style === 'london' || a.family === 'danchi' || a.use || terrace)) {
        P.planned++;
        continue;
      }
      if (!ordinary(i) || !ordinary(j)) continue;
      right[i] = j;
      P.pairs++;
      const z = (zc[zoneKey[zoneAt(i)]] ||= [0, 0, 0, 0]);
      z[0]++;
      const both = need[i] && need[j],
        sameC = both && rgb(col[i], col[j]) <= 24,
        inS = sample(i);
      if (inS) {
        P.seen++;
        z[3]++;
      }
      if (a === b) {
        P.type++;
        z[1]++;
        if (sameC && rgb(roof[i], roof[j]) <= 40) {
          P.copy++;
          copies.push(i);
        }
      }
      if (sameC && inS) {
        P.colour++;
        z[2]++;
      }
    }
  copies.forEach((i, k) => {
    if (k < 300) faults.add('same type and colour side by side', ...at(i), ids[U[i * 3]], 0, 45);
  });
  const pc = (v) => r2((100 * v) / (P.pairs || 1));
  Object.assign(M, {
    neighbour_pairs: P.pairs,
    same_type_beside_pct: pc(P.type),
    same_colour_beside_pct: r2((100 * P.colour) / (P.seen || 1)),
    copies_beside: P.copy,
    planned_rows: P.planned,
    by_zone_type_colour_pct: Object.fromEntries(
      Object.entries(zc)
        .filter(([, v]) => v[0] > 500)
        .map(([k, v]) => [k, `${r1((100 * v[1]) / v[0])}/${r1((100 * v[2]) / (v[3] || 1))}`]),
    ),
  });
  if (pc(P.type) > 3) faults.add('share of equal types side by side, %', 0, 0, pc(P.type), 3, 90);
  {
    const c = r2((100 * P.colour) / (P.seen || 1));
    if (c > 10) faults.add('share of equal wall colours side by side, %', 0, 0, c, 10, 89);
  }
  // ---- repeated rows: A A A or A B A B
  let trip = 0,
    abab = 0;
  for (let i = 0; i < n; i++) {
    const j = right[i],
      k = j < 0 ? -1 : right[j],
      l = k < 0 ? -1 : right[k];
    if (k < 0) continue;
    const t = (v) => U[v * 3];
    if (t(i) === t(j) && t(j) === t(k)) {
      trip++;
      faults.add('three equal types in a row', ...at(j), ids[t(i)], 0, 40);
    } else if (l >= 0 && t(i) === t(k) && t(j) === t(l)) {
      abab++;
      if (abab < 300) faults.add('row A B A B', ...at(j), ids[t(i)] + ' ' + ids[t(j)], 0, 20);
    }
  }
  M.three_equal = trip;
  M.rows_abab_per_10000 = r2((abab / n) * 1e4);
  if (abab / n > 0.001) faults.add('rows A B A B per 10000 lots', 0, 0, M.rows_abab_per_10000, 10, 88);
  // ---- types that never appear, types in wrong zones
  const never = ids.filter((id, t) => A[t] && !all[t]);
  M.types = ids.length - never.length;
  M.never = never;
  for (const id of never) faults.add('type never built', 0, 0, id, 'at least once', 10);
  for (let t = 0; t < ids.length; t++) if (!A[t]) faults.add('type unknown to the registry', 0, 0, ids[t], '', 95);
  const wrong = {};
  for (let i = 0; i < n; i++) {
    const a = A[U[i * 3]];
    if (!a) continue;
    const z = zoneAt(i),
      key = zoneKey[z],
      [x, zz] = at(i),
      deep = () =>
        [
          [60, 0],
          [-60, 0],
          [0, 60],
          [0, -60],
        ].every(([p, q]) => Z[cellOf(x + p, zz + q)] === z);
    for (const [w, f, L] of WRONG)
      if (L.includes(key) && f(a) && deep()) {
        wrong[w] = (wrong[w] || 0) + 1;
        faults.add(w, x, zz, `${a.id} in ${key}`, 0, 35);
      }
    if (TOWERS_NOT_IN.has(key) && unpackInfo(U[i * 3 + 2]).floors >= 20 && deep()) {
      wrong.tower = (wrong.tower || 0) + 1;
      faults.add('tower in a low quarter', x, zz, `${a.id} in ${key}`, 0, 36);
    }
  }
  M.wrong_zone = wrong;
  {
    const t = Object.values(wrong).reduce((p, q) => p + q, 0) / n;
    M.wrong_zone_per_1000 = r2(t * 1000);
    if (t > 0.001) faults.add('types in a wrong zone per 1000 lots', 0, 0, M.wrong_zone_per_1000, 1, 80);
  }
  // ---- special uses
  let urban = 0;
  for (const v of Z) if (ZONE_LIST[v].urban) urban += 4e-4;
  const cnt = {};
  for (let i = 0; i < n; i++) {
    const u = A[U[i * 3]]?.use;
    if (u) cnt[u] = (cnt[u] || 0) + 1;
  }
  for (const u of lots) if (OPEN.has(u[0]) && !cnt[u[0]]) cnt[u[0]] = lots.filter((q) => q[0] === u[0]).length;
  M.special = {};
  for (const [u, [lo, hi]] of Object.entries(SPECIAL)) {
    const v = (cnt[u] || 0) / urban;
    M.special[u] = `${cnt[u] || 0} (${r2(v)}/km2)`;
    if (v < lo || v > hi) faults.add('number of ' + u + ' per km2', 0, 0, r2(v), `${lo} to ${hi} (low confidence)`, 70);
  }
  return { metrics: M, faults, rows };
}
export async function check({ build, log }) {
  const R = reader(build),
    { meta, arrays } = R.pack('buildings.skt'),
    W = {
      F: sharedCopy(arrays.b_f32),
      U: sharedCopy(arrays.b_u32),
      ids: meta.archetypes,
      Z: R.arr('zones.u8'),
      D: R.arr('district.u16'),
      lots: R.has('special_lots.json') ? R.json('special_lots.json').lots : [],
      log,
    };
  const { metrics, faults } = await measure(W);
  metrics.faults = faults.n;
  // self test on a small world: six copies of one house in a row and a tower in a low quarter must be found, eight different houses must not
  {
    let k = 0;
    const low = zoneKey.indexOf('RES_LOW'),
      I = meta.archetypes,
      house = I.findIndex((q) => q === 'house_tile_gable'),
      tower = I.findIndex((q) => /^cbd_prism$/.test(q)),
      kinds = I.map((q, i) => [q, i])
        .filter(([q]) => /^house_/.test(q))
        .slice(1, 9)
        .map((q) => q[1]);
    for (let i = 300 * DN; i < W.Z.length && !k; i += 7) {
      const x = (i % DN) * 20 - 23990,
        z = Math.floor(i / DN) * 20 - 23990;
      if (
        Math.abs(x) < 23000 &&
        [-160, -80, 0, 80, 160].every((u) => [-160, -80, 0, 80, 160].every((v) => W.Z[cellOf(x + u, z + v)] === low))
      )
        k = i;
    }
    const x = (k % DN) * 20 - 23990,
      z = Math.floor(k / DN) * 20 - 23990,
      f = [],
      u = [],
      put = (t, dx, dz, w, d, fl, seed) => {
        f.push(x + dx, 0, z + dz, 0, w, d, fl * 3, 0.3, 0);
        u.push(t, seed, fl | (low << 8) | (128 << 16));
      };
    for (let i = 0; i < 6; i++) put(house, i * 10 - 30, 0, 9.9, 14, 2, 4242);
    kinds.forEach((t, i) => put(t, i * 12 - 45, 60, 11.9, 14, 2, 1000 + i));
    put(tower, 0, -40, 40, 40, 40, 5);
    const t = await measure({ F: Float32Array.from(f), U: Uint32Array.from(u), ids: I, Z: W.Z, D: W.D, lots: [] }),
      n = t.faults.n;
    metrics.self_test =
      n['same type and colour side by side'] === 5 &&
      n['three equal types in a row'] === 4 &&
      n['tower in a low quarter'] === 1
        ? 'planted copies and tower found, the varied row not'
        : 'FAILED ' + JSON.stringify(n).slice(0, 200);
    if (metrics.self_test.startsWith('F'))
      faults.add('the check does not find planted faults', 0, 0, metrics.self_test, '', 999);
  }
  const L = faults.list();
  const hard = [
    'the check does not find planted faults',
    'most common type of a district',
    'same type and colour side by side',
    'share of equal types side by side, %',
    'share of equal wall colours side by side, %',
    'three equal types in a row',
    'type unknown to the registry',
    'types in a wrong zone per 1000 lots',
  ];
  return {
    pass: !hard.some((h) => faults.n[h]) && !Object.keys(faults.n).some((k) => k.startsWith('number of')),
    metrics,
    failures: L,
  };
}
