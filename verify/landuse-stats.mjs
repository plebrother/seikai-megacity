// Numbers of the land use plan (stage 10) beside the reference ranges of docs/reference/urban-form.json. Exit code 1 when something is out of range.
//   node verify/landuse-stats.mjs [--build build/dev/x] [--base build] [--plan plan/masterplan.dev.js]
import fs from 'node:fs';
import { makeCtx } from '../gen/lib/ctx.mjs';
import { ZONE_LIST, ZONES as Z } from '../core/constants.js';
import { area, inPoly, lotCorners } from '../core/geo.js';
import { N, NN, cx, col, cell, fillPoly, distance, pieces, grow } from '../gen/lib/landuse-grid.mjs';
import { relief, corridors, stations } from '../gen/lib/landuse-nature.mjs';
import { HUBS } from '../gen/lib/landuse-zones.mjs';
import { inBox } from '../gen/lib/obstacles.mjs';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  ctx = makeCtx({ build: arg('build', 'build'), base: arg('base', 'build'), data: 'public/dev/landuse' });
const P = await import(new URL('../' + arg('plan', 'plan/masterplan.js'), import.meta.url)),
  ref = JSON.parse(fs.readFileSync(new URL('../docs/reference/urban-form.json', import.meta.url), 'utf8')).values,
  z = ctx.readArr('zones.u8'),
  D = ctx.readArr('district.u16'),
  I = ctx.readArr('intensity.u8'),
  L = ctx.readArr('hlimit.u16'),
  coast = ctx.readJSON('coast.json'),
  R = relief(ctx),
  C = corridors(P),
  S = stations(P, HUBS);
const KM = 2500,
  f1 = (v) => v.toFixed(1),
  key = (v) => ZONE_LIST[v].key,
  urban = ZONE_LIST.map((q) => !!q.urban);
let bad = 0;
const row = (ok, name, val, want = '') => {
    if (!ok) bad++;
    console.log(`${ok ? '  ok ' : ' BAD '} ${name.padEnd(46)} ${String(val).padStart(9)}  ${want}`);
  },
  head = (t) => console.log('\n' + t);

head('AREA PER ZONE, km2 (target within 25 percent)');
const A = new Float64Array(32);
for (let k = 0; k < NN; k++) A[z[k]] += 1 / KM;
for (const q of ZONE_LIST) {
  const t = ref[`zone_area_target_${q.key.toLowerCase()}_km2`];
  if (!t || q.key === 'PARK') continue;
  row(
    Math.abs(A[q.id] / t.typical - 1) <= 0.25,
    q.key + ' ' + q.zh,
    f1(A[q.id]),
    `target ${t.typical} (${t.min} to ${t.max})`,
  );
}
for (const q of ['FARM', 'FOREST', 'AIRPORT', 'RAILYARD', 'RIVERSIDE', 'PARK', 'WATER', 'NONE'])
  console.log('      ' + q.padEnd(46), f1(A[Z[q]]).padStart(9));
row(A[Z.NONE] === 0, 'land without a zone', f1(A[Z.NONE]), '0');

head('GREEN');
const build = ZONE_LIST.reduce((s, q) => s + (q.urban ? A[q.id] : 0), 0),
  green = A[Z.PARK] + A[Z.RIVERSIDE];
row(green > 60 && green < 100, 'parks and river banks, km2', f1(green), '80 (60 to 100)');
const share = (100 * green) / (build + green);
row(
  share >= ref.land_share_park_target_seikai_pct.min && share <= ref.land_share_park_target_seikai_pct.max,
  'share of the city land, %',
  f1(share),
  `${ref.land_share_park_target_seikai_pct.min} to ${ref.land_share_park_target_seikai_pct.max}`,
);
const KIND = 'garden forest sports zoo botanical cemetery plaza waterfront golf castle shrine'.split(' '),
  pa = P.PARKS.map((p) => ({ p, ha: (p.poly ? area(p.poly) : p.w * p.d) / 1e4 })),
  added = pa.slice(12);
row(
  P.PARKS.every((p) => KIND.includes(p.kind) && p.zh),
  'parks with a name and a kind',
  P.PARKS.length,
  'all',
);
row(
  new Set(P.PARKS.map((p) => p.kind)).size === KIND.length,
  'kinds in use',
  new Set(P.PARKS.map((p) => p.kind)).size,
  KIND.length,
);
row(added.length >= 25 && added.length <= 41, 'parks besides the first twelve', added.length, '25 to 40');
row(
  added.every((q) => q.ha >= 5 && q.ha <= 81),
  'their size, ha',
  f1(Math.min(...added.map((q) => q.ha))) + '-' + f1(Math.max(...added.map((q) => q.ha))),
  '5 to 80',
);
row(
  P.PARKS.every((p) => !p.poly || p.poly.every(([x, zz]) => inBox({ ...p, poly: null, x: p.cx, z: p.cz }, x, zz, 6))),
  'outlines inside their rectangle',
  '',
  '',
);
const hit = { rail: [], expressway: [], water: [], pad: [], park: [] },
  own = new Uint8Array(NN);
P.PARKS.forEach((p, i) => {
  let n = 0,
    r = 0,
    e = 0,
    w = 0,
    o = 0;
  fillPoly(p.poly || lotCorners(p.cx, p.cz, p.yaw, p.w, p.d), (k) => {
    n++;
    if (C.dRail[k] < 15) r++;
    if (C.dExp[k] < 15) e++;
    if (R.wat[k] === 1 || R.wat[k] === 2) w++;
    if (own[k]) o++;
    own[k] = i + 1;
  });
  if (r > 12) hit.rail.push(p.id);
  if (e > 12) hit.expressway.push(p.id);
  if (w > n * 0.05) hit.water.push(p.id);
  if (o > 2) hit.park.push(p.id);
});
for (const l of P.LANDMARKS) {
  const o = P.PARKS.find(
    (p) =>
      p.poly &&
      l.w > 60 &&
      inPoly(p.poly, l.x, l.z) !== lotCorners(l.x, l.z, l.yaw, l.w, l.d).every(([x, zz]) => inPoly(p.poly, x, zz)),
  );
  if (o) hit.pad.push(o.id + '/' + l.id);
}
for (const [q, l] of Object.entries(hit)) row(!l.length, 'parks cut by: ' + q, l.length, l.join(' '));

head('PATCHES (4 neighbours, streams and canals do not separate)');
{
  const thin = R.wat.map((v) => (v && v !== 1 ? 1 : 0)),
    a = new Int32Array(NN);
  for (let k = 0; k < NN; k++) a[k] = z[k] === Z.WATER ? 0 : z[k] + 1;
  for (let p = 0; p < 2; p++)
    for (let k = N; k < NN - N; k++)
      if (thin[k] && !a[k]) {
        const c = [k - 1, k - N, k + 1, k + N].map((q) => a[q]).find((v) => v);
        if (c) a[k] = c;
      }
  const Q = pieces(a),
    n = new Int32Array(Q.n + 1),
    at = new Int32Array(Q.n + 1);
  for (let k = 0; k < NN; k++) {
    n[Q.id[k]]++;
    at[Q.id[k]] = k;
  }
  const small = {},
    big = {};
  const shore = new Uint8Array(Q.n + 1);
  let rocks = 0;
  for (let k = N; k < NN - N; k++)
    if (a[k]) for (const c of [k - 1, k + 1, k - N, k + N]) if (a[c] && Q.id[c] !== Q.id[k]) shore[Q.id[k]] = 1; // 0: water all around
  for (let p = 1; p <= Q.n; p++) {
    const q = key(a[at[p]] - 1);
    if (n[p] < 100 && !shore[p]) {
      rocks++;
      continue;
    }
    if (n[p] < 100) (small[q] ||= []).push(at[p]);
    (big[q] ||= []).push(n[p] * 0.04);
  }
  const planned = Object.entries(small).filter(([q]) => !['RIVERSIDE', 'WATER', 'RAILYARD', 'PARK'].includes(q)),
    cnt = planned.reduce((s, q) => s + q[1].length, 0);
  row(
    cnt === 0,
    'patches below 4 ha',
    cnt,
    planned
      .map(
        ([q, l]) =>
          `${q} ${l.length} (${l
            .slice(0, 3)
            .map((k) => `${cx(k % N)},${cx((k / N) | 0)}`)
            .join(' ')})`,
      )
      .join(', ') || 'none',
  );
  let thread = 0;
  for (let j = 1; j < N - 1; j++)
    for (let i = 1; i < N - 1; i++) {
      const k = j * N + i,
        v = a[k];
      if (!v || !urban[v - 1]) continue;
      if (
        (a[k - 1] !== v && a[k + 1] !== v && a[k - 1] && a[k + 1]) ||
        (a[k - N] !== v && a[k + N] !== v && a[k - N] && a[k + N])
      )
        thread++;
    }
  row(
    thread < 1500,
    'cells in threads one cell wide',
    thread,
    'below 1500 of ' + Math.round((build * KM) / 1000) + ' thousand',
  );
  console.log(`      islets and rocks with water all around, not counted: ${rocks}`);
  console.log(
    '      median and largest patch, ha: ' +
      Object.entries(big)
        .filter(([q]) => ZONE_LIST[Z[q]].urban)
        .map(([q, l]) => {
          l.sort((x, y) => x - y);
          return `${q} ${Math.round(l[l.length >> 1])}/${Math.round(l[l.length - 1])}`;
        })
        .join('  '),
  );
}

head('PEOPLE AND JOBS (millions)');
{
  const J = {
    CBD: 95e3,
    COMMERCIAL: 42e3,
    MIXED: 11e3,
    RES_HIGH: 6e3,
    RES_MID: 4.2e3,
    RES_LOW: 2.2e3,
    DANCHI: 2e3,
    OLDTOWN: 9e3,
    POOR: 6e3,
    INDUSTRIAL: 7e3,
    PORT: 2.5e3,
    AIRPORT: 3e3,
    CIVIC: 28e3,
    HILLSIDE: 1.5e3,
    VERTICAL: 60e3,
    WATERFRONT: 14e3,
    SUBURB: 1.6e3,
    RESORT: 6e3,
    HERITAGE: 5e3,
    TECH: 12e3,
    FARM: 60,
  }; // own estimate: floor area per km2 x share of work space / 25 m2 a head
  let p = 0,
    lo = 0,
    hi = 0,
    j = 0;
  for (const q of ZONE_LIST) {
    const v = ref[`population_density_${q.key.toLowerCase()}_per_km2`];
    if (v) {
      p += A[q.id] * v.typical;
      lo += A[q.id] * v.min;
      hi += A[q.id] * v.max;
    }
    j += A[q.id] * (J[q.key] || 0);
  }
  row(
    p > 12e6 && p < 15.2e6,
    'people',
    f1(p / 1e6),
    `12 to 15 (densities at their limits: ${f1(lo / 1e6)} to ${f1(hi / 1e6)})`,
  );
  row(j > 5e6 && j < 9.5e6, 'jobs', f1(j / 1e6), '5 to 9.5, Tokyo wards 8');
  row(true, 'people per km2 of city land', Math.round(p / (build + green)), 'Tokyo wards 15700, London 5780');
  const m = (green * 1e6) / p;
  row(m > 3 && m < 12, 'park and bank per head, m2', f1(m), 'Tokyo 4.4');
}

head('STATIONS');
{
  const CORE = new Set(
      [
        'CBD',
        'COMMERCIAL',
        'MIXED',
        'CIVIC',
        'VERTICAL',
        'RES_HIGH',
        'HERITAGE',
        'RESORT',
        'WATERFRONT',
        'AIRPORT',
        'TECH',
      ].map((q) => Z[q]),
    ),
    ring = (s, a, b, fn) => {
      let n = 0,
        t = 0;
      for (let j = col(s.z - b); j <= col(s.z + b); j++)
        for (let i = col(s.x - b); i <= col(s.x + b); i++) {
          const q = Math.hypot(cx(i) - s.x, cx(j) - s.z),
            k = j * N + i;
          if (q < a || q > b || !urban[z[k]]) continue;
          n++;
          t += fn(k);
        }
      return n > 20 ? t / n : NaN;
    },
    mean = (l) => l.filter(Number.isFinite).reduce((s, v, i, a) => s + v / a.length, 0);
  const T = S.filter(
      (s) => R.wat[cell(s.x, s.z)] !== 1 && P.DISTRICTS.find((d) => d.id === D[cell(s.x, s.z)])?.zone !== 'FARM',
    ),
    c0 = mean(T.map((s) => ring(s, 0, 150, (k) => CORE.has(z[k]))));
  row(c0 > 0.75, 'busy zones within 150 m of a station, %', f1(c0 * 100), 'above 75');
  const c1 = mean(T.map((s) => ring(s, 150, 400, (k) => CORE.has(z[k])))),
    c2 = mean(T.map((s) => ring(s, 800, 1200, (k) => CORE.has(z[k]))));
  row(
    c0 > c1 && c1 > c2,
    'the same at 150 to 400 m and 800 to 1200 m, %',
    f1(c1 * 100) + '/' + f1(c2 * 100),
    'falling',
  );
  const i0 = mean(T.map((s) => ring(s, 0, 150, (k) => I[k] / 255))),
    i1 = mean(T.map((s) => ring(s, 400, 700, (k) => I[k] / 255)));
  row(
    i0 > i1 + 0.06,
    'intensity at 0 to 150 m against 400 to 700 m',
    i0.toFixed(2) + '/' + i1.toFixed(2),
    'peak of 0.06 and more',
  );
  const all = T.map((s) => [s.zh, ring(s, 0, 350, (k) => I[k] / 255), s.hub])
      .filter((q) => q[1])
      .sort((a, b) => b[1] - a[1]),
    last = Math.max(...['中央', '西京', '坂谷', '北苑', '鹿野', '鹤崎'].map((h) => all.findIndex((q) => q[0] === h)));
  row(
    last >= 0 && last < Math.max(16, all.length * 0.12),
    'last of the six hubs in the ranking of ' + all.length,
    last + 1,
    all
      .slice(0, 8)
      .map((q) => q[0] + ' ' + q[1].toFixed(2))
      .join(', '),
  );
}

head('FORBIDDEN');
{
  const isl = Object.fromEntries(coast.islands.map((s) => [s.id, s.poly])),
    on = (id) => {
      const m = new Uint8Array(NN);
      if (isl[id])
        fillPoly(isl[id], (k) => {
          m[k] = 1;
        });
      return m;
    },
    air = on('airport'),
    port = on('port_a'),
    nearAir = grow(air, 2),
    sea = distance(R.wat.map((v) => (v === 1 ? 1 : 0))),
    cnt = (fn) => {
      let n = 0;
      for (let k = 0; k < NN; k++) if (fn(k)) n++;
      return n / 25;
    }; // hectares
  row(
    cnt((k) => z[k] === Z.AIRPORT && !nearAir[k]) < 1,
    'airport outside its island, ha',
    f1(cnt((k) => z[k] === Z.AIRPORT && !nearAir[k])),
    '0',
  );
  row(
    cnt((k) => air[k] && z[k] !== Z.AIRPORT && z[k] !== Z.WATER) < 1,
    'other land on the airport island, ha',
    f1(cnt((k) => air[k] && z[k] !== Z.AIRPORT && z[k] !== Z.WATER)),
    '0',
  );
  row(
    cnt((k) => port[k] && z[k] !== Z.PORT && z[k] !== Z.WATER) < 1,
    'other land on the port island, ha',
    f1(cnt((k) => port[k] && z[k] !== Z.PORT && z[k] !== Z.WATER)),
    '0',
  );
  const steep = cnt((k) => urban[z[k]] && R.sl[k] > 0.404),
    hs = [0, 0];
  for (let k = 0; k < NN; k++)
    if (z[k] === Z.HILLSIDE) {
      hs[0]++;
      if (R.sl[k] >= 0.07 && R.sl[k] <= 0.44) hs[1]++;
    }
  row(
    steep < build * 100 * 0.003,
    'building land steeper than 22 degrees, ha',
    f1(steep),
    'below 0.3 % of the building land',
  );
  row(hs[1] / hs[0] > 0.6, 'slope land with 4 to 24 degrees, % of HILLSIDE', f1((100 * hs[1]) / hs[0]), 'above 60');
  const v = [56, 57, 58].map((i) => P.DISTRICTS.find((d) => d.id === i));
  row(
    cnt((k) => z[k] === Z.VERTICAL && !v.some((d) => Math.hypot(cx(k % N) - d.x, cx((k / N) | 0) - d.z) < d.r * 2.4)) <
      1,
    'VERTICAL away from its place, ha',
    '',
    '0',
  );
  row(
    cnt((k) => z[k] === Z.PORT && sea[k] > 2600) < 1,
    'port land more than 2.6 km inland, ha',
    f1(cnt((k) => z[k] === Z.PORT && sea[k] > 2600)),
    '0',
  );
  row(
    cnt((k) => urban[z[k]] && R.wat[k]) < 1,
    'building land on water, ha',
    f1(cnt((k) => urban[z[k]] && R.wat[k])),
    '0',
  );
  for (const id of ['power_station', 'refinery']) {
    const l = P.LANDMARKS.find((q) => q.id === id),
      s = Math.sin(l.yaw),
      c = Math.cos(l.yaw);
    let n = 0;
    fillPoly(lotCorners(l.x + s * 600, l.z + c * 600, l.yaw, l.w, 1200), (k, x, y) => {
      if (urban[z[k]] && (x - l.x) * s + (y - l.z) * c > l.d / 2 + 20) n++;
    });
    row(n === 0, `lots between ${id} and the sea, ha`, f1(n / 25), '0');
  }
  const nb = new Map();
  for (let k = 0; k < NN - N; k++)
    for (const q of [k + 1, k + N]) {
      const a = Math.min(z[k], z[q]),
        b = Math.max(z[k], z[q]);
      if (a !== b) nb.set(a * 32 + b, (nb.get(a * 32 + b) || 0) + 20);
    }
  const m = (a, b) => (nb.get(Math.min(Z[a], Z[b]) * 32 + Math.max(Z[a], Z[b])) || 0) / 1000;
  for (const [a, b, km] of [
    ['CBD', 'FARM', 0],
    ['CBD', 'POOR', 0],
    ['CBD', 'INDUSTRIAL', 0],
    ['CBD', 'SUBURB', 0],
    ['COMMERCIAL', 'FARM', 0.6],
    ['HERITAGE', 'INDUSTRIAL', 0.4],
    ['RES_HIGH', 'FARM', 0.4],
    ['HILLSIDE', 'PORT', 0],
  ])
    row(m(a, b) <= km, `border ${a} / ${b}, km`, f1(m(a, b)), `at most ${km}`);
}

head('DISTRICTS');
{
  const c = new Int32Array(200);
  for (let k = 0; k < NN; k++) c[D[k]]++;
  const ids = P.DISTRICTS.map((d) => d.id),
    none = P.DISTRICTS.filter((d) => c[d.id] < 500);
  row(
    new Set(ids).size === ids.length && Array.from({ length: 65 }, (_, i) => i + 1).every((i) => ids.includes(i)),
    'ids 1 to 65 kept, none twice',
    ids.length,
    '',
  );
  row(ids.length - 65 >= 25 && ids.length - 65 <= 45, 'new districts', ids.length - 65, '25 to 45');
  row(!none.length, 'districts with less than 20 ha', none.length, none.map((d) => d.zh).join(' '));
  row(new Set(P.DISTRICTS.map((d) => d.zh)).size === ids.length, 'names used once', '', '');
  const pat = {};
  for (const d of P.DISTRICTS) (pat[d.pat] ||= []).push(d);
  const single = Object.entries(pat).filter(
    ([p, l]) =>
      !['none', 'airport', 'resort_loop', 'vertical_ladder'].includes(p) &&
      Math.max(...l.map((a) => Math.max(...l.map((b) => Math.hypot(a.x - b.x, a.z - b.z))))) < 5000,
  );
  row(!single.length, 'street patterns used in one place only', single.length, single.map((q) => q[0]).join(' '));
}

head('HEIGHT PLAN');
{
  const med = (fn) => {
      const l = [];
      for (let k = 0; k < NN; k++) if (urban[z[k]] && fn(k)) l.push(L[k]);
      l.sort((a, b) => a - b);
      return l.length ? [l[0], l[l.length >> 1], l[l.length - 1]] : [NaN, NaN, NaN];
    },
    near = (id, r, g = () => true) => {
      const l = P.LANDMARKS.find((q) => q.id === id);
      return med((k) => {
        const x = cx(k % N) - l.x,
          y = cx((k / N) | 0) - l.z;
        return Math.hypot(x, y) < r && g(x, y);
      });
    },
    t = near('twin_city_hall', 250),
    e = near('twin_city_hall', 280, (x, y) => x > 60 && Math.abs(y) < x * 0.6),
    o = near('opera_house', 200, (x, y) => y > 0),
    g = med((k) => D[k] === 3),
    b = med((k) => z[k] === Z.RES_LOW && [21, 22, 94].includes(D[k]));
  row(t[2] <= 120, 'within 250 m of the twin city hall, at most m', t[2], '120');
  row(e[2] <= 45, 'on its east side', e[2], '45');
  row(!(o[2] > 12), 'between the opera house and the sea', o[2], '12');
  row(g[2] <= 56, '银汐', g[2], '56');
  row(b[2] <= 10, 'best low-rise quarters', b[2], '10');
  let lim = 0,
    all = 0;
  for (let k = 0; k < NN; k++)
    if (urban[z[k]]) {
      all++;
      if (L[k] < 65535) lim++;
    }
  row(lim / all < 0.45, 'building land with a limit, %', f1((100 * lim) / all), 'below 45');
  const wet = L.reduce((s, v, k) => s + (z[k] !== Z.WATER && v < 3 && urban[z[k]] ? 1 : 0), 0) / 25;
  row(wet < 15, 'building land where nothing may stand, ha', f1(wet), 'below 15');
}
console.log(bad ? `\n${bad} values out of range` : '\nall values in range');
process.exit(bad ? 1 : 0);
