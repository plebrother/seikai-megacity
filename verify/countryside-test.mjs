// Checks the countryside (gen/stages/78-countryside.mjs, src/layers/countryside.js) by numbers: parcels as painted, nothing on roads, tracks, water, lots, nothing floating or sunk, pylons
// clear of lots, cables high enough. With --data also what the layer builds: 200 random fields, surfaces and rows must lie above the terrain.
//   node verify/countryside-test.mjs [--build build] [--base build] [--data public/data] [--cells 500] [--v]
import fs from 'node:fs';
import { makeCtx } from '../gen/lib/ctx.mjs';
import { gather } from '../gen/lib/country-data.mjs';
import { HeightField } from '../core/heightfield.js';
import { inPoly } from '../core/geo.js';
import { Rng } from '../core/rng.js';
import * as F from '../src/layers/countryside-fields.js';
import { farmOf, fieldAt } from '../src/layers/terrain.paint.js';
import { buildProp } from '../src/engine/props.js';
import { props as CP } from '../src/props/country.js';
import { loadProps } from '../src/engine/props.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  build = arg('build', 'build'),
  data = arg('data', null),
  V = process.argv.includes('--v'),
  r = new Rng(78),
  t0 = performance.now();
const ctx = makeCtx({ build, base: arg('base', 'build'), data: data || 'public/data' });
if (!ctx.has('extras_country.json')) {
  console.log(`no extras_country.json in ${build}: run stage 78 first`);
  process.exit(1);
}
const list = (n) => {
    const a = ctx.has(n) ? ctx.readJSON(n) : [];
    return a.items || a;
  },
  CELLS = list('extras_country.json'),
  WORKS = list('extras_ctyworks.json'),
  LINES = list('extras_powerlines.json'),
  D = gather(ctx),
  T = new HeightField(D.H, 4801, 10),
  bad = {},
  num = {};
const fail = (k, t) => (bad[k] ||= []).push(t),
  add = (k, n = 1) => {
    num[k] = (num[k] || 0) + n;
  };
const tileAt = (x, z) =>
    Math.max(0, Math.min(95, Math.floor((z + 24000) / 500))) * 96 +
    Math.max(0, Math.min(95, Math.floor((x + 24000) / 500))),
  rows = (B, k) => B.ix.subarray(B.off[k], B.off[k + 1]);
const S = D.seg,
  L = D.lots,
  nw = D.water ? Math.round(Math.sqrt(D.water.length)) : 0,
  wet = (x, z) =>
    D.water &&
    D.water[
      Math.max(0, Math.min(nw - 1, Math.round((z + 24000) / 10))) * nw +
        Math.max(0, Math.min(nw - 1, Math.round((x + 24000) / 10)))
    ];
const near = (x, z, kinds) => {
  let b = 1e9,
    w = -1;
  for (const i of rows(D.segB, tileAt(x, z))) {
    const k = i * 7;
    if (!kinds.includes(S[k + 5])) continue;
    const ax = S[k],
      az = S[k + 1],
      dx = S[k + 2] - ax,
      dz = S[k + 3] - az,
      t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))),
      d = Math.hypot(x - ax - dx * t, z - az - dz * t) - (S[k + 5] === 4 ? S[k + 6] - 4 : S[k + 4]);
    if (d < b) {
      b = d;
      w = S[k + 5];
    }
  }
  return [b, w];
};
const lotGap = (x, z) => {
  let b = 1e9;
  for (const i of rows(D.lotB, tileAt(x, z))) {
    const k = i * 6,
      c = Math.cos(L[k + 2]),
      s = Math.sin(L[k + 2]),
      dx = x - L[k],
      dz = z - L[k + 1],
      u = Math.abs(dx * c - dz * s) - L[k + 3] / 2,
      v = Math.abs(dx * s + dz * c) - L[k + 4] / 2,
      d = u > 0 && v > 0 ? Math.hypot(u, v) : Math.max(u, v);
    if (d < b) b = d;
  }
  return b;
};
// 1. parcels are those of the painter
for (let n = 0; n < 60000; n++) {
  const f = r.pick(F.FARMS),
    x = f.x + r.f(-3000, 3000),
    z = f.z + r.f(-3000, 3000);
  if (farmOf(x, z) !== f.i) continue;
  const u = F.toU(f, x, z),
    v = F.toV(f, x, z),
    p = F.parcelsOf(f, Math.floor(u / F.BU), Math.floor(v / F.BV)).find(
      (q) => u > q.u0 && u < q.u1 && v > q.v0 && v < q.v1,
    );
  if (!p) continue;
  const q = fieldAt(x, z);
  add('points in parcels');
  if (q.id !== p.id || q.crop !== p.crop) fail('parcels as painted', `${x.toFixed(1)},${z.toFixed(1)}`);
}
// 2. free squares of the rows of plants
for (const c of r.shuffle(CELLS.filter((q) => q.m || q.t)).slice(0, +arg('cells', 500)))
  for (const m of [c.m, c.t]) {
    if (!m) continue;
    const M = F.openMask(m);
    for (let q = 0; q < M.length; q += 3) {
      if (!M[q]) continue;
      const x = c.x - 125 + ((q % 100) + 0.5) * F.STEP,
        z = c.z - 125 + (Math.floor(q / 100) + 0.5) * F.STEP,
        [d, k] = near(x, z, [1, 2, 3, 4, 6]);
      add('squares with plants');
      if (d < 1)
        fail(
          [
            '',
            'plants on roads',
            'plants on junctions',
            'plants on rails',
            'plants in water',
            '',
            'plants in an opening, park or path',
          ][k],
          `${x},${z} ${d.toFixed(1)}`,
        );
      if (lotGap(x, z) < 1) fail('plants on lots', `${x},${z}`);
      if (wet(x, z)) fail('plants in water', `${x},${z} mask`);
    }
  }
// 3. things: footprints on free ground, foot of the model below the ground, body above it
const { defs } = await loadProps(),
  low = {},
  foot = (id) => {
    if (low[id] === undefined) {
      const p = buildProp(CP[id] || defs.get(id), id, 0).pos;
      let y = 0;
      for (let i = 1; i < p.length; i += 3) y = Math.min(y, p[i]);
      low[id] = y;
    }
    return low[id];
  };
const BENCH = WORKS.filter((w) => w.k === 'bench').map((w) => {
    const p = [];
    for (let i = 0; i < w.p.length; i += 2) p.push([w.x + w.p[i] / 100, w.z + w.p[i + 1] / 100]);
    return { y: w.y, p, x: w.x, z: w.z };
  }),
  SINK = {
    cty_view: 3.6,
    cty_ropestn: 11,
    cty_ropetower: 3,
    cty_mast: 3.6,
    cty_hut: 1.4,
    cty_net: 1.6,
    cty_vine: 1.6,
    cty_solar: 1,
    cty_teafac: 0.9,
    cty_tunnel: 0.75,
    cty_glass: 0.75,
    cty_substation: 1.7,
    cty_cablehead: 1.2,
  };
const all = [];
for (const c of CELLS) {
  const o = c.o || [];
  if (o.length % 7) fail('lists', `${c.x},${c.z}`);
  for (let i = 0; i + 6 < o.length; i += 7) {
    const q = F.THINGS[o[i]];
    if (!q) {
      fail('lists', 'unknown thing');
      continue;
    }
    all.push({
      id: q[0],
      x: c.x - 125 + o[i + 1] / 100,
      y: o[i + 3] / 100,
      z: c.z - 125 + o[i + 2] / 100,
      yaw: o[i + 4] / 1000,
      w: q[1],
      d: q[2],
      k: o[i + 5] / 100,
    });
  }
}
const pt = (t, u, v) => [
    t.x + u * Math.cos(t.yaw) + v * Math.sin(t.yaw),
    t.z - u * Math.sin(t.yaw) + v * Math.cos(t.yaw),
  ],
  corners = (t, g = 0) =>
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([a, b]) => pt(t, a * (t.w / 2 - g), b * (t.d / 2 - g))),
  hang = new Set(['cty_cabin']);
let sunk = 0,
  up = 0;
for (const t of all) {
  add('things');
  if (hang.has(t.id)) continue;
  const P = [[0, 0]];
  for (let a = -1; a <= 1; a += 2 / Math.max(2, Math.ceil(t.w / 3)))
    for (let b = -1; b <= 1.001; b += 2 / Math.max(2, Math.ceil(t.d / 3)))
      P.push([a * (t.w / 2) * 0.98, b * (t.d / 2) * 0.98]);
  const bench = BENCH.find(
    (b) => Math.abs(b.x - t.x) < 200 && Math.abs(b.z - t.z) < 200 && Math.abs(b.y - t.y) < 0.3 && inPoly(b.p, t.x, t.z),
  );
  let hi = -1e9,
    lo = 1e9;
  for (const [a, b] of P) {
    const [x, z] = pt(t, a, b),
      [d, k] = near(x, z, [1, 2, 3, 4, 6]);
    if (d < 0)
      fail(
        `thing on ${['', 'road', 'junction', 'rail', 'water', '', 'opening, park or path'][k]}`,
        `${t.id} ${x.toFixed(1)},${z.toFixed(1)} ${d.toFixed(1)}`,
      );
    if (near(x, z, [5])[0] < 0) fail('thing below a deck', `${t.id} ${x.toFixed(1)},${z.toFixed(1)}`);
    if (lotGap(x, z) < 0) fail('thing in a lot', `${t.id} ${x.toFixed(1)},${z.toFixed(1)}`);
    if (wet(x, z)) fail('thing in water', `${t.id} ${x.toFixed(1)},${z.toFixed(1)}`);
    const h = T.at(x, z);
    hi = Math.max(hi, h);
    lo = Math.min(lo, h);
  }
  if (/_[pt]\d/.test(t.id)) {
    const q = T.at(t.x, t.z);
    void q;
    for (const c of corners(t, 0.6)) {
      const h = T.at(...c) - t.y;
      if (h > 0.5) fail('pylon foot in the ground', `${t.id} ${t.x.toFixed(0)},${t.z.toFixed(0)} ${h.toFixed(2)}`);
      if (h < -6.4) fail('pylon floats', `${t.id} ${t.x.toFixed(0)},${t.z.toFixed(0)} ${h.toFixed(2)}`);
    }
    const g = Math.min(...corners(t).map((c) => lotGap(...c)), lotGap(t.x, t.z));
    num['least distance pylon to lot'] = Math.min(num['least distance pylon to lot'] ?? 1e9, g);
    if (g < 4) fail('pylon close to a lot', `${t.x.toFixed(0)},${t.z.toFixed(0)} ${g.toFixed(1)}`);
    continue;
  }
  if (bench) {
    if (hi > bench.y + 0.02)
      fail('ground above a terrace', `${t.id} ${t.x.toFixed(1)},${t.z.toFixed(1)} ${(hi - bench.y).toFixed(2)}`);
    continue;
  }
  const f = foot(t.id) * t.k;
  if (lo < t.y + f - 0.01) {
    fail('thing floats', `${t.id} ${t.x.toFixed(1)},${t.z.toFixed(1)} ${(t.y + f - lo).toFixed(2)}`);
    up++;
  }
  if (hi > t.y + (SINK[t.id] ?? 0.62)) {
    fail('thing sinks', `${t.id} ${t.x.toFixed(1)},${t.z.toFixed(1)} ${(hi - t.y).toFixed(2)}`);
    sunk++;
  }
}
{
  const G = new Map();
  all.forEach((t, i) => {
    if (hang.has(t.id)) return;
    const k = Math.floor(t.x / 60) + '_' + Math.floor(t.z / 60);
    (G.get(k) || G.set(k, []).get(k)).push(i);
  });
  const sep = (a, b) => {
    const A = corners(a, 0.06),
      B = corners(b, 0.06);
    for (const y of [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2]) {
      const c = Math.cos(y),
        s = -Math.sin(y),
        q = (P) => P.map((p) => p[0] * c + p[1] * s),
        m = q(A),
        n = q(B);
      if (Math.max(...m) <= Math.min(...n) || Math.max(...n) <= Math.min(...m)) return true;
    }
    return false;
  };
  all.forEach((t, i) => {
    if (hang.has(t.id)) return;
    const a = Math.floor(t.x / 60),
      b = Math.floor(t.z / 60);
    for (let u = -1; u <= 1; u++)
      for (let v = -1; v <= 1; v++)
        for (const j of G.get(a + u + '_' + (b + v)) || [])
          if (
            j > i &&
            Math.hypot(all[j].x - t.x, all[j].z - t.z) < (Math.hypot(t.w, t.d) + Math.hypot(all[j].w, all[j].d)) / 2 &&
            !sep(t, all[j])
          )
            fail('things in one another', `${t.id} ${all[j].id} ${t.x.toFixed(1)},${t.z.toFixed(1)}`);
  });
}
// 4. cables
let least = 1e9,
  leastLot = 1e9,
  leastG = 1e9;
for (const c of LINES) {
  const A = F.ARMS[F.THINGS[c.a[4]]?.[0]],
    B = F.ARMS[F.THINGS[c.b[4]]?.[0]];
  if (!A || !B) {
    fail('lists', 'cable without arms');
    continue;
  }
  add('cable pieces');
  const l = Math.hypot(c.b[0] - c.a[0], c.b[2] - c.a[2]),
    rope = A.length === 2,
    sag = F.sagOf(l, A.length === 4),
    n = Math.max(2, Math.ceil(((c.f[1] - c.f[0]) * l) / 4)),
    P = (e, q) => [e[0] + Math.cos(e[3]) * q[0], e[1] + q[1], e[2] - Math.sin(e[3]) * q[0]];
  for (const w of [0, 1, 2, 3].filter((k) => k < Math.min(A.length, B.length))) {
    const a = P(c.a, A[w]),
      b = P(c.b, B[w]);
    for (let i = 0; i <= n; i++) {
      const s = c.f[0] + ((c.f[1] - c.f[0]) * i) / n,
        x = a[0] + (b[0] - a[0]) * s,
        z = a[2] + (b[2] - a[2]) * s,
        y = a[1] + (b[1] - a[1]) * s - sag * 4 * s * (1 - s),
        h = T.at(x, z),
        end = Math.min(s, 1 - s) * l;
      if (!rope) leastG = Math.min(leastG, y - h);
      if (y - h < (rope ? 3 : 6))
        fail('cable near the ground', `${x.toFixed(0)},${z.toFixed(0)} ${(y - h).toFixed(1)}`);
      for (const j of rows(D.segB, tileAt(x, z))) {
        const k = j * 7,
          kd = S[k + 5];
        if (kd === 4) continue;
        const dx = S[k + 2] - S[k],
          dz = S[k + 3] - S[k + 1],
          t = Math.max(0, Math.min(1, ((x - S[k]) * dx + (z - S[k + 1]) * dz) / (dx * dx + dz * dz || 1)));
        if (Math.hypot(x - S[k] - dx * t, z - S[k + 1] - dz * t) > S[k + 4]) continue;
        const g = y - Math.max(h, kd === 5 || kd === 1 ? S[k + 6] : h);
        least = Math.min(least, g);
        if (g < 8) fail('cable low above a road', `${x.toFixed(0)},${z.toFixed(0)} ${g.toFixed(1)} kind ${kd}`);
      }
      for (const j of rows(D.lotB, tileAt(x, z))) {
        const k = j * 6,
          cs = Math.cos(L[k + 2]),
          sn = Math.sin(L[k + 2]),
          dx = x - L[k],
          dz = z - L[k + 1];
        if (Math.abs(dx * cs - dz * sn) > L[k + 3] / 2 || Math.abs(dx * sn + dz * cs) > L[k + 4] / 2) continue;
        const g = y - h - L[k + 5];
        leastLot = Math.min(leastLot, g);
        if (g < 3) fail('cable low above a roof', `${x.toFixed(0)},${z.toFixed(0)} ${g.toFixed(1)}`);
      }
      void end;
    }
  }
}
num['least height of a cable above roads'] = +least.toFixed(1);
num['above roofs'] = +leastLot.toFixed(1);
num['above the ground'] = +leastG.toFixed(1);
// 5. trails, ponds
for (const w of WORKS) {
  add(w.k);
  if (w.k === 'way')
    for (let i = 0; i + 1 < w.p.length; i += 2) {
      const x = w.x + w.p[i] / 100,
        z = w.z + w.p[i + 1] / 100;
      if (lotGap(x, z) < w.w / 2) fail('way through a lot', `${x.toFixed(1)},${z.toFixed(1)}`);
      if (wet(x, z)) fail('way through water', `${x.toFixed(1)},${z.toFixed(1)}`);
      if (near(x, z, [3, 4])[0] < 0) fail('way on rails or river', `${x.toFixed(1)},${z.toFixed(1)}`);
    }
  if (w.k === 'pond')
    for (let a = -1; a <= 1; a += 0.25)
      for (let b = -1; b <= 1; b += 0.25) {
        const [x, z] = pt(w, (a * w.w) / 2, (b * w.d) / 2),
          h = T.at(x, z),
          [d, k] = near(x, z, [1, 2, 3, 4]);
        if (h > w.hi + 0.02 || h < w.lo - 0.02) fail('pond does not fit the ground', `${x.toFixed(0)},${z.toFixed(0)}`);
        if (d < 0) fail('pond on ' + ['', 'road', 'junction', 'rail', 'river'][k], `${x.toFixed(0)},${z.toFixed(0)}`);
        if (lotGap(x, z) < 0) fail('pond on a lot', `${x.toFixed(0)},${z.toFixed(0)}`);
      }
}
// 6. what the layer builds
if (data) {
  const { loadLayers, parseTile, tileView, buildCell } = await import('../src/engine/build.js'),
    { loadRegistry } = await import('../src/buildings/index.js'),
    world = JSON.parse(fs.readFileSync(data + '/world.json', 'utf8')),
    Y = (await loadLayers(['countryside'])).layers,
    reg = await loadRegistry();
  let left = 200,
    below = 0,
    seen = 0,
    worst = 0;
  const tiles = world.tiles.slice();
  for (let i = tiles.length - 1; i > 0; i--) {
    const j = r.i(0, i);
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }
  for (const k of tiles) {
    if (left <= 0) break;
    const t = parseTile(fs.readFileSync(`${data}/tiles/${k % 96}_${Math.floor(k / 96)}.skt`));
    for (const q of [0, 3]) {
      const v = tileView(t, 0, q, world.archetypes),
        R = buildCell(v, Y, reg);
      R.errors.forEach((e) => fail('layer errors', e.split('\n')[0]));
      if (!R.meshes.city && !R.meshes.ground) continue;
      const parcels = new Set();
      for (const [b, m] of Object.entries(R.meshes)) {
        if (b === 'wire') continue;
        for (let i = 0; i < m.idx.length; i += 3) {
          const p = [0, 1, 2].map((j) => {
              const a = m.idx[i + j] * 3;
              return [m.pos[a] + t.ox, m.pos[a + 1], m.pos[a + 2] + t.oz];
            }),
            top = [0, 1, 2].filter((j) => p[j][1] - t.h.at(p[j][0], p[j][2]) > 0.02),
            ny = Math.abs((p[1][2] - p[0][2]) * (p[2][0] - p[0][0]) - (p[1][0] - p[0][0]) * (p[2][2] - p[0][2])),
            nl = Math.hypot(
              (p[1][1] - p[0][1]) * (p[2][2] - p[0][2]) - (p[1][2] - p[0][2]) * (p[2][1] - p[0][1]),
              ny,
              (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[1][1] - p[0][1]) * (p[2][0] - p[0][0]),
            );
          const o = farmOf(p[0][0], p[0][2]);
          if (F.FARMS[o]) parcels.add(fieldAt(p[0][0], p[0][2]).id);
          const probe = (x, y, z) => {
            seen++;
            const g = t.h.at(x, z) - y;
            if (g > -0.004) {
              below++;
              if (g > worst) worst = g;
              if (g > 0.03)
                fail('terrain above a surface or row', `${x.toFixed(1)},${z.toFixed(1)} ${g.toFixed(2)} ${b}`);
            }
          };
          if (top.length === 3 && ny / nl > 0.85)
            for (const [u, w] of [
              [1 / 3, 1 / 3],
              [0.5, 0],
              [0, 0.5],
              [0.5, 0.5],
              [0.2, 0.2],
              [0.6, 0.2],
              [0.2, 0.6],
            ])
              probe(...[0, 1, 2].map((c) => p[0][c] + (p[1][c] - p[0][c]) * u + (p[2][c] - p[0][c]) * w));
          else if (top.length === 2) {
            const [a, c] = top.map((j) => p[j]);
            for (const s of [0.25, 0.5, 0.75]) probe(...[0, 1, 2].map((e) => a[e] + (c[e] - a[e]) * s));
          }
        }
      }
      left -= parcels.size;
      add('fields built', parcels.size);
    }
  }
  num['points on surfaces and rows'] = seen;
  num['of these below the terrain'] = below;
  num['deepest (m)'] = +worst.toFixed(3);
}
console.log(
  Object.entries(num)
    .map(([k, v]) => `${k} ${typeof v === 'number' ? +v.toFixed(3) : v}`)
    .join(', '),
);
const K = Object.entries(bad);
for (const [k, v] of K) console.log(`FAIL ${k}: ${v.length}  ${v.slice(0, V ? 40 : 5).join(' | ')}`);
console.log(`${K.length ? K.length + ' problems' : 'all good'} in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
process.exitCode = K.length ? 1 : 0;
