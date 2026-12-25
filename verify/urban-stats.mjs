// Lots, coverage, storeys and density of the finished city beside docs/reference/urban-form.json. Exits with 1 when something is out of range.
//   node verify/urban-stats.mjs [--build build] [--base build] [--zone RES_LOW] [--all 1 (print every row, not only the first problems)]
// Coverage and floor area refer to building land. Counted by the zone raster at the lot, not by the zone stored in the record; lots within 45 m of another zone count for the density, not for lot sizes and storeys, because a block has one zone and the raster runs through it. "band" = lots with their front at an avenue, boulevard or trunk road, "calm" = the others further than 400 m from a station.
import os from 'node:os';
try {
  os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
} catch {
  /* keep the normal one */
}
import fs from 'node:fs';
import { makeCtx } from '../gen/lib/ctx.mjs';
import { ZONE_LIST, ROADS as R, BFLAG, unpackInfo } from '../core/constants.js';
import { MODE } from '../gen/lib/block-kernel.mjs';
import { loadRegistry } from '../src/buildings/index.js';
import { farArchetype } from '../src/engine/build.js';
import { USES } from '../src/buildings/uses.js';
import { index } from '../src/buildings/select.js';
import { stationsOf } from '../gen/stages/60-buildings.mjs';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  only = arg('zone'),
  build = arg('build', 'build'),
  ctx = makeCtx({ build, base: arg('base', 'build') });
const ref = JSON.parse(fs.readFileSync('docs/reference/urban-form.json', 'utf8')).values,
  {
    meta,
    arrays: { b_f32: F, b_u32: U },
  } = ctx.readPack('buildings.skt'),
  reg = await loadRegistry(),
  arch = meta.archetypes.map((id) => reg.byId.get(id)),
  Z = ctx.readArr('zones.u8'),
  n = U.length / 3,
  bad = [];
/** Prints a value beside its range and notes a failure. soft: only shown. */
const cmp = (name, v, key, soft) => {
    const q = ref[key];
    if (!q) return `${name} ${fmt(v)}`;
    const ok = v >= q.min && v <= q.max;
    if (!ok && !soft) bad.push(`${name} ${fmt(v)} outside ${q.min} to ${q.max} (typical ${q.typical}) [${key}]`);
    return `${name} ${fmt(v)}${ok ? '' : soft ? '~' : '!'} (${q.min}/${q.typical}/${q.max})`;
  },
  fmt = (v) => (Math.abs(v) >= 100 ? String(Math.round(v)) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));
// ---- main roads on a 10 m grid, stations
const G = 4800,
  av = new Uint8Array(G * G),
  g = ctx.readGraph('net.skt');
for (const e of g.edges)
  if (e.lvl === 0 && e.st === 'G' && e.cls >= R.TRUNK && e.cls <= R.AVENUE) {
    const r = e.w / 2 + Math.max(e.swL, e.swR) + 3;
    for (let i = 1; i < e.pts.length; i++) {
      const a = e.pts[i - 1],
        b = e.pts[i],
        l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      for (let s = 0; s <= l; s += 4) {
        const x = a[0] + ((b[0] - a[0]) * s) / (l || 1),
          z = a[2] + ((b[2] - a[2]) * s) / (l || 1);
        for (let q = Math.floor((z - r + 24000) / 10); q <= (z + r + 24000) / 10; q++)
          for (let p = Math.floor((x - r + 24000) / 10); p <= (x + r + 24000) / 10; p++)
            if (p >= 0 && q >= 0 && p < G && q < G) av[q * G + p] = 1;
      }
    }
  }
const st = stationsOf(ctx.readJSON('rail.json')),
  near = new Float32Array(960 * 960).fill(1e4),
  hub = new Uint8Array(960 * 960);
for (const s of st) {
  const c = (v, m) => Math.min(959, Math.max(0, Math.round((v + m + 23975) / 50)));
  for (let j = c(s[1], -4000); j <= c(s[1], 4000); j++)
    for (let i = c(s[0], -4000); i <= c(s[0], 4000); i++) {
      const d = Math.hypot(i * 50 - 23975 - s[0], j * 50 - 23975 - s[1]),
        k = j * 960 + i;
      if (d < near[k]) {
        near[k] = d;
        hub[k] = s[2];
      }
    }
} // farther than 4 km counts as far away
// ---- one pass over all lots
const grid = (v) => Math.min(2399, Math.max(0, Math.floor((v + 24000) / 20))),
  seen = (x, z) => Z[grid(z) * 2400 + grid(x)],
  BIN = [1, 2, 3, 5, 9, 14, 19, 29, 39, 999],
  row = () => ({
    n: 0,
    a: 0,
    fl: 0,
    foot: 0,
    gfa: 0,
    h: new Float64Array(10),
    A: [],
    band: 0,
    bandF: 0,
    calm: 0,
    calmF: 0,
    ch: new Float64Array(10),
    inner: 0,
    all: 0,
    land: 0,
  }),
  Q = ZONE_LIST.map(row),
  all = row(),
  cnt = new Map(),
  top = [],
  lost = new Set();
const INNER_CITY = new Set(['CBD', 'COMMERCIAL', 'MIXED', 'RES_MID', 'OLDTOWN', 'VERTICAL', 'WATERFRONT', 'CIVIC']);
const OPEN = new Set(['carpark', 'vacant', 'sports', 'allotment', 'cemetery', 'garden_square']);
let boxes = 0,
  open = 0,
  aN = 0,
  aF = 0;
const ring = [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ],
  step = 5;
for (let i = 0; i < n; i++) {
  const o = i * 9,
    x = F[o],
    z = F[o + 2],
    inf = unpackInfo(U[i * 3 + 2]),
    a = arch[U[i * 3]],
    zn = seen(x, z),
    q = Q[zn],
    S = F[o + 4] * F[o + 5];
  cnt.set(a?.id, (cnt.get(a?.id) || 0) + 1);
  if (a?.use && OPEN.has(a.use)) {
    open++;
    continue;
  }
  const b = BIN.findIndex((v) => inf.floors <= v);
  if (!a) lost.add(meta.archetypes[U[i * 3]]);
  const fx = x + Math.sin(F[o + 3]) * (F[o + 5] / 2 + 3),
    fz = z + Math.cos(F[o + 3]) * (F[o + 5] / 2 + 3),
    band =
      av[
        Math.min(G - 1, Math.max(0, Math.floor((fz + 24000) / 10))) * G +
          Math.min(G - 1, Math.max(0, Math.floor((fx + 24000) / 10)))
      ],
    cell =
      Math.min(959, Math.max(0, Math.floor((z + 24000) / 50))) * 960 +
      Math.min(959, Math.max(0, Math.floor((x + 24000) / 50))),
    d = near[cell];
  const core = [
    [45, 0],
    [-45, 0],
    [0, 45],
    [0, -45],
  ].every(([p, r]) => seen(x + p, z + r) === zn);
  q.all++;
  q.land += S;
  if (core) q.A.push(S);
  for (const t of core ? [q, all] : [all]) {
    t.n++;
    t.a += S;
    t.fl += inf.floors;
    t.h[b]++;
    if (band) {
      t.band++;
      t.bandF += inf.floors;
    } else if (d > 400) {
      t.calm++;
      t.calmF += inf.floors;
      t.ch[b]++;
    }
    if (inf.flags & BFLAG.INNER) t.inner++;
  }
  if (band && INNER_CITY.has(ZONE_LIST[zn].key)) {
    aN++;
    aF += inf.floors;
  }
  if (ZONE_LIST[zn].urban)
    for (const [k, lo, hi, h] of [
      [0, 0, 150, 0],
      [1, 150, 400, 0],
      [2, 800, 1e9],
      [3, 0, 300, 1],
      [4, 300, 800, 1],
    ])
      if (d >= lo && d < hi && (h === undefined || h === hub[cell])) {
        ring[k][0]++;
        ring[k][1] += inf.floors;
      }
  if (inf.floors >= 30) top.push([F[o + 6], inf.floors, a?.id, Math.round(x), Math.round(z), Math.round(S)]);
  if (a && i % step === 0) {
    const f = farArchetype(a, {
        w: F[o + 4],
        d: F[o + 5],
        h: F[o + 6],
        drop: F[o + 7],
        front: F[o + 8],
        floors: inf.floors,
        seed: U[i * 3 + 1],
        zone: ZONE_LIST[inf.zone].key,
        int: inf.intensity,
        flags: inf.flags,
      }),
      B = f?.boxes || [[0, 0, F[o + 4], F[o + 5], 0, F[o + 6]]];
    if (f) boxes += B.length * step;
    let c = 0;
    for (const [, , w, dd, y0] of B) if (!(y0 > 0)) c += w * dd;
    c = Math.min(c, S) * step;
    q.foot += c;
    q.gfa += c * inf.floors * 0.93;
    all.foot += c;
  }
}
// ---- land
const km = new Float64Array(32);
for (const v of Z) km[v] += 4e-4;
const net = new Float64Array(32),
  A = ctx.readPack('blocks.skt').arrays;
for (let k = 0; k < A.bi.length / 5; k++) if (A.bi[k * 5 + 1] === MODE.BLOCK) net[A.bi[k * 5]] += A.bf[k * 4 + 2]; // building land as the land use surveys count it: blocks without parks, car parks, cemeteries and unused land
if (ctx.has('extras_pocket.json')) for (const p of ctx.readJSON('extras_pocket.json')) net[p.zn] -= p.area;
if (ctx.has('special_lots.json'))
  for (const [u, x, z, w, d] of ctx.readJSON('special_lots.json').lots) if (OPEN.has(u)) net[seen(x, z)] -= w * d;
let urban = 0;
ZONE_LIST.forEach((z, i) => {
  if (z.urban) urban += km[i];
});
const med = (l) => l.sort((a, b) => a - b)[l.length >> 1] || 0,
  pc = (h, t) => h.map((v) => (100 * v) / t);
ZONE_LIST.forEach((z, i) => {
  const q = Q[i],
    k = z.key.toLowerCase();
  if (!q.n || km[i] < 1 || (only && z.key !== only) || !ref['floors_mean_' + k]) return;
  const cov = (100 * q.foot) / net[i],
    land = net[i] > 5e5;
  console.log(
    `\n${z.key} ${km[i].toFixed(1)} km2, ${q.all} lots, ${((100 * q.land) / net[i]).toFixed(0)} % of the building land`,
  );
  console.log(
    '  ' +
      [
        cmp('per km2', q.all / km[i], 'buildings_per_km2_' + k),
        cmp('lot mean', q.a / q.n, `lot_area_${k}_m2`),
        `median ${med(q.A).toFixed(0)}`,
        ...(land
          ? [
              cmp('coverage %', cov, `coverage_net_${k}_pct`),
              cmp('floor area %', (100 * q.gfa) / net[i], `far_net_${k}_pct`),
            ]
          : []),
      ].join('  '),
  );
  console.log(
    '  ' +
      [
        cmp('floors mean', q.fl / q.n, 'floors_mean_' + k),
        `road band ${((100 * q.band) / q.n).toFixed(0)} % mean ${(q.bandF / (q.band || 1)).toFixed(1)}`,
        `calm mean ${(q.calmF / (q.calm || 1)).toFixed(2)}`,
        `behind others ${((100 * q.inner) / q.n).toFixed(0)} %`,
      ].join('  '),
  );
  const h = Array.from(pc(Array.from(q.h), q.n)),
    names = ['1f', '2f', '3f', '4f_to_5f', '6f_to_9f', '10f_to_14f'];
  if (ref[`floor_share_${k}_1f_pct`])
    console.log(
      '  floors % ' +
        names.map((m, j) => cmp(m, h[j], `floor_share_${k}_${m}_pct`)).join('  ') +
        '  ' +
        cmp(
          '15f+',
          h.slice(6).reduce((a, b) => a + b, 0),
          `floor_share_${k}_15f_plus_pct`,
        ),
    );
  else
    console.log(
      '  floors % ' + h.map((v, j) => `${BIN[j] === 999 ? '40+' : '<=' + BIN[j]}: ${v.toFixed(1)}`).join('  '),
    );
});
if (!only) {
  const h = pc(Array.from(all.h), all.n),
    t20 = all.h[7] + all.h[8] + all.h[9],
    b = ring.map((r) => r[1] / (r[0] || 1)),
    full = urban > 300;
  console.log(
    `\nCITY ${n - open} buildings, ${open} car parks and other open lots, urban land ${urban.toFixed(0)} km2`,
  );
  console.log(
    '  ' +
      [
        cmp('buildings', n - open, 'buildings_total_seikai_count', !full),
        cmp('per km2', (n - open) / urban, 'buildings_per_km2_tokyo_23_wards', true),
        cmp('floors mean', all.fl / n, 'floor_mean_all_tokyo_23_wards'),
      ].join('  '),
  );
  console.log(
    '  floors % ' +
      [
        cmp('1f', h[0], 'floor_share_1f_pct'),
        cmp('2f', h[1], 'floor_share_2f_pct'),
        cmp('3f', h[2], 'floor_share_3f_pct'),
        `4-5f ${h[3].toFixed(2)} (3.8/5.8/14)`,
        cmp('6-9f', h[4], 'floor_share_6f_to_9f_pct'),
        cmp('10-14f', h[5], 'floor_share_10f_to_14f_pct'),
        cmp('15-19f', h[6], 'floor_share_15f_to_19f_pct'),
      ].join('  '),
  );
  if (h[3] < 3.8 || h[3] > 14) bad.push(`4-5f ${h[3].toFixed(2)} outside 3.8 to 14`);
  console.log(
    '  ' +
      [
        cmp('20 floors and more', t20, 'buildings_20f_plus_target_seikai_count', !full),
        cmp('40 and more', all.h[9], 'buildings_40f_plus_target_seikai_count', !full),
        cmp('road band of the inner city, mean floors', aF / aN, 'station_arterial_band_mean_floors'),
        `behind the road band ${(all.calmF / all.calm).toFixed(2)}`,
      ].join('  '),
  );
  console.log(
    '  ' +
      [
        cmp('mean floors 0-150 m from a local station', b[0], 'station_mean_floors_0_to_150m_local', !full),
        cmp('150-400 m', b[1], 'station_mean_floors_150_to_400m_local', !full),
        cmp('beyond 800 m of any', b[2], 'station_mean_floors_beyond_800m', !full),
        cmp('0-300 m from a hub', b[3], 'station_mean_floors_0_to_300m_hub', !full),
        cmp('300-800 m', b[4], 'station_mean_floors_300_to_800m_hub', !full),
      ].join('  '),
  );
  console.log(`  far boxes about ${(boxes / 1e6).toFixed(2)} million${boxes > 4e6 ? ' ! (limit 4)' : ''}`);
  if (boxes > 4e6) bad.push(`far boxes ${(boxes / 1e6).toFixed(2)} million, limit 4`);
  top.sort((p, q) => q[0] - p[0]);
  console.log(
    '  tallest: ' +
      top
        .slice(0, 12)
        .map((t) => `${t[0].toFixed(0)} m ${t[1]}f ${t[2]} (${t[3]}, ${t[4]}) lot ${t[5]}`)
        .join('; '),
  );
  if (top[0]?.[0] > 260) bad.push(`ordinary tower of ${top[0][0].toFixed(0)} m, limit 260`);
  const parks = ctx.has('extras_pocket.json') ? ctx.readJSON('extras_pocket.json') : [];
  console.log(
    `  neighbourhood parks ${parks.length}, ` +
      cmp('per km2', parks.length / urban, 'park_count_per_km2_tokyo', !full) +
      `, median ${med(parks.map((p) => p.area))} m2`,
  );
  if (ctx.has('special_lots.json')) {
    const c = {},
      S = ctx.readJSON('special_lots.json').lots,
      ix = index(reg);
    for (const u of S) c[u[0]] = (c[u[0]] || 0) + 1;
    const sc = S.filter((u) => u[0] === 'school'),
      D = sc.map((a) => {
        let m = 1e9;
        for (const b of sc) if (b !== a) m = Math.min(m, Math.hypot(a[1] - b[1], a[2] - b[2]));
        return m;
      });
    console.log(
      '  special lots: ' +
        Object.keys(USES)
          .map((u) => `${u} ${c[u] || 0}${ix.uses.has(u) ? '' : '*'}`)
          .join(', ') +
        '   (* = no archetype yet)',
    );
    console.log(
      `  schools: median distance to the next one ${med(D).toFixed(0)} m (700 to 900), empty lots and car parks ${((100 * ((c.vacant || 0) + (c.carpark || 0))) / n).toFixed(2)} % (2), ` +
        cmp('car parks per km2', (c.carpark || 0) / urban, 'parking_coin_lots_per_km2', !full),
    );
  }
  const never = arch.filter((a) => a && !cnt.has(a.id)).map((a) => a.id),
    rare = [...cnt].filter(([id, c]) => id && c < 30).map(([id, c]) => id + ' ' + c);
  console.log(
    `  archetypes: ${cnt.size} used, never used: ${never.join(' ') || 'none'}${rare.length ? '; under 30 times: ' + rare.join(', ') : ''}${lost.size ? '; unknown: ' + [...lost].join(' ') : ''}`,
  );
}
console.log(
  bad.length
    ? `\n${bad.length} values out of range:\n  ` + bad.slice(0, arg('all') ? 999 : 40).join('\n  ')
    : '\nall values in range',
);
process.exitCode = bad.length ? 1 : 0;
