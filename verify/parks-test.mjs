// Checks the plans of all parks: entrances on streets, connected ways, slopes, water, trees; and the layouts of the neighbourhood parks.
// Ways are planned with at most 8 % over 6 m; measured here at other points and along the way, 9 % is the limit. Strips too narrow for a park (middle < 1.4 m from the edge) are only counted.
//   node verify/parks-test.mjs [--build build/dev/x] [--base build] [--v]
import fs from 'node:fs';
import path from 'node:path';
import { makeCtx } from '../gen/lib/ctx.mjs';
import { HeightField } from '../core/heightfield.js';
import { inPoly, lotCorners, polyLen, resample, signedArea } from '../core/geo.js';
import { KINDS, PLANTS } from '../src/layers/parks-kinds.js';
import { layout, NEED } from '../src/layers/parks-pocket.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  build = arg('build', 'build'),
  base = arg('base', 'build'),
  V = process.argv.includes('--v');
void path;
void fs;
const ctx = makeCtx({ build, base, data: 'public/data' });
if (!ctx.has('park_net.json')) {
  console.log(`no park_net.json in ${build}: run stage 76 first`);
  process.exit(1);
}
const NET = ctx.readJSON('park_net.json'),
  CELLS = ctx.readJSON('extras_parkland.json'),
  POCKET = ctx.has('extras_pocket.json') ? ctx.readJSON('extras_pocket.json') : [],
  W = ctx.has('rivers.json') ? ctx.readJSON('rivers.json') : {},
  g = ctx.readGraph('net.skt'),
  H = new HeightField(ctx.readArr('terrain.f32'), 4801, 10),
  E = new Map(g.edges.map((e) => [e.id, e]));
const F = {},
  fail = (k, t) => {
    (F[k] ||= []).push(t);
  },
  N = {};
const add = (k, n = 1) => {
  N[k] = (N[k] || 0) + n;
};
const even = (p, s) => {
    const o = [p[0]];
    for (let i = 1; i < p.length; i++) {
      const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]),
        n = Math.max(1, Math.ceil(l / s));
      for (let k = 1; k <= n; k++)
        o.push([p[i - 1][0] + ((p[i][0] - p[i - 1][0]) * k) / n, p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * k) / n]);
    }
    return o;
  },
  segD = (x, z, a, b) => {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1e-9)));
    return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
  };
const lineD = (p, x, z) => {
  let d = 1e9;
  for (let i = 1; i < p.length; i++) d = Math.min(d, segD(x, z, p[i - 1], p[i]));
  return d;
};
let worst = 0;
for (const P of NET) {
  add('parks');
  add('gates', P.gates.length);
  add('ways', P.paths.length);
  add('km', P.paths.reduce((s, p) => s + polyLen(p.pts), 0) / 1000);
  if (P.gates.length < (P.area < 400 ? 1 : 2))
    fail('entrances', `${P.id}: ${P.gates.length} entrances of ${P.cand} places`);
  for (const q of P.gates) {
    let hit = null;
    const dx = q.p[0] - q.x,
      dz = q.p[1] - q.z,
      l2 = dx * dx + dz * dz || 1,
      r = q.w / 2 - 0.15;
    for (const c of CELLS) {
      if (Math.abs(c.x - q.x) > 300 || Math.abs(c.z - q.z) > 300) continue;
      for (const [k, L] of c.l || [])
        for (let i = 2; i < L.length && !hit; i += 2) {
          const ax = c.x + L[i - 2] / 100,
            az = c.z + L[i - 1] / 100,
            bx = c.x + L[i] / 100,
            bz = c.z + L[i + 1] / 100,
            n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5));
          for (let j = 0; j <= n; j++) {
            const x = ax + ((bx - ax) * j) / n,
              z = az + ((bz - az) * j) / n,
              t = Math.max(0, Math.min(1, ((x - q.x) * dx + (z - q.z) * dz) / l2));
            if (Math.hypot(x - q.x - dx * t, z - q.z - dz * t) < r) hit = k;
          }
        }
      if (hit) break;
    }
    if (hit) fail('gate shut', `${P.id}: ${hit} across the entrance ${q.x},${q.z}`);
  }
  for (const q of P.gates) {
    if (q.foot !== undefined) {
      add('gates at footbridges');
      continue;
    }
    const e = E.get(q.edge);
    if (!e) {
      fail('gate on street', `${P.id}: edge ${q.edge} is gone`);
      continue;
    }
    const d = lineD(
        e.pts.map((v) => [v[0], v[2]]),
        q.x,
        q.z,
      ),
      w = e.w / 2 + Math.max(e.swL || 0, e.swR || 0);
    if (d > w + 0.6)
      fail('gate on street', `${P.id}: gate at ${q.x},${q.z} is ${(d - w).toFixed(1)} m from its street`);
    const r = Math.abs(H.at(q.p[0], q.p[1]) + 0.16 - q.y) / 6;
    if (q.rows) {
      add('gates behind levelled ground');
      const L = Math.hypot(q.rows[0][0] - q.rows.at(-1)[0], q.rows[0][1] - q.rows.at(-1)[1]) / (q.rows.length - 1);
      for (let i = 3; i < q.rows.length; i++)
        if (Math.abs(q.rows[i][2] + q.rows[i][3] - q.rows[i - 3][2] - q.rows[i - 3][3]) / 2 > 0.1 * 3 * L) {
          fail('gate approach', `${P.id}: steep at ${q.x},${q.z}`);
          break;
        }
    }
    if (r > 0.125) fail('gate ramp', `${P.id}: ramp at ${q.x},${q.z} ${(r * 100).toFixed(0)} %`);
  }
  // ways hang together, bridges and squares included, and every gate reaches them
  const L = [
      ...P.paths.map((p) => ({ p: even(p.pts, 1.5), w: p.w, id: p.id })),
      ...P.bridges.map((b) => ({ p: even([b.a, b.b], 1.5), w: b.w, id: 'b' })),
    ],
    up = L.map((_, i) => i),
    root = (i) => {
      while (up[i] !== i) i = up[i] = up[up[i]];
      return i;
    },
    m = new Map();
  L.forEach((l, i) =>
    l.p.forEach((q) => {
      const k = Math.floor(q[0] / 10) * 1e5 + Math.floor(q[1] / 10);
      (m.get(k) || m.set(k, []).get(k)).push([q[0], q[1], i]);
    }),
  );
  for (const [k, a] of m)
    for (const d of [0, 1, 1e5, 1e5 + 1, 1e5 - 1])
      for (const p of a)
        for (const q of m.get(k + d) || [])
          if (
            p[2] !== q[2] &&
            root(p[2]) !== root(q[2]) &&
            Math.hypot(p[0] - q[0], p[1] - q[1]) < (L[p[2]].w + L[q[2]].w) / 2
          )
            up[root(p[2])] = root(q[2]);
  for (const A of P.areas) {
    let f = -1;
    L.forEach((l, i) => {
      if (l.p.some((q) => inPoly(A, q[0], q[1]))) {
        if (f < 0) f = root(i);
        else up[root(i)] = root(f);
      }
    });
  }
  const parts = new Map();
  L.forEach((l, i) => {
    const r = root(i);
    parts.set(r, (parts.get(r) || 0) + polyLen(l.p));
  });
  const main = [...parts].sort((a, b) => b[1] - a[1])[0];
  for (const [r, l] of parts)
    if (r !== main?.[0]) {
      const has = P.gates.some((q) => {
        const i = L.findIndex((e) => e.id === q.path);
        return i >= 0 && root(i) === r;
      });
      (has ? add : fail)(
        has ? 'separate parts with a gate' : 'connected',
        has ? 1 : `${P.id}: ${l.toFixed(0)} m of ways hang on nothing`,
      );
    }
  for (const q of P.gates)
    if (!P.paths.some((p) => p.id === q.path)) fail('connected', `${P.id}: gate at ${q.x},${q.z} leads nowhere`);
  // slopes of everything that is not a stair, water
  const lakes = (W.lakes || []).filter((l) => l?.poly?.length > 2);
  for (const p of P.paths) {
    const q = resample(p.pts, polyLen(p.pts) / Math.max(1, Math.round(polyLen(p.pts) / 3))),
      wet = [];
    {
      const f = resample(p.pts, polyLen(p.pts) / Math.max(1, Math.round(polyLen(p.pts) / 1.5)));
      for (let i = 0; i + 3 < f.length; i += 3)
        if (
          Math.abs(H.at(f[i + 3][0], f[i + 3][1]) - H.at(f[i][0], f[i][1])) > 0.1 * polyLen(f.slice(i, i + 4)) &&
          !P.stairs.some((t) => lineD(t.p, f[i + 1][0], f[i + 1][1]) < 3)
        )
          add('bumps shorter than 5 m and steeper than 10 % (not a failure)');
    }
    for (let i = 0; i < q.length; i++) {
      const [x, z] = q[i];
      if (i + 2 < q.length) {
        const s = Math.abs(H.at(q[i + 2][0], q[i + 2][1]) - H.at(x, z)) / (polyLen(q.slice(i, i + 3)) || 1);
        if (s > 0.09 && !P.stairs.some((t) => lineD(t.p, q[i + 1][0], q[i + 1][1]) < 2.5)) {
          worst = Math.max(worst, s);
          fail('slope', `${P.id}: way ${p.id} ${(s * 100).toFixed(0)} % at ${x.toFixed(0)},${z.toFixed(0)}`);
        }
      }
      if (P.ponds.some((w) => inPoly(w.p, x, z) && !w.holes.some((h) => inPoly(h, x, z)))) wet.push(q[i]);
      if (
        lakes.some(
          (l) =>
            inPoly(l.poly, x, z) &&
            !(l.holes || []).some((h) => inPoly(h, x, z)) &&
            !(l.causeways || []).some((c) => inPoly(lotCorners(c.x, c.z, c.yaw, c.w + 1, c.len + 8), x, z)),
        )
      )
        wet.push(q[i]);
    }
    if (wet.length)
      fail('water', `${P.id}: way ${p.id} in water at ${wet[0].map((v) => v.toFixed(0))} (${wet.length} places)`);
  }
  for (const b of P.builds)
    if (P.ponds.some((w) => inPoly(w.p, b.x, b.z) && !w.holes.some((h) => inPoly(h, b.x, b.z))))
      fail('water', `${P.id}: ${b.t} in a pond`);
}
// plants: none on a way or in a pond, not too many per cell
let nearest = 9;
const ponds = new Map(NET.map((p) => [p.id, p.ponds])),
  count = new Map();
for (const c of CELLS) {
  const G = new Map(),
    put = (k, s) => (G.get(k) || G.set(k, []).get(k)).push(s);
  for (const [ki, w, P] of c.g || [])
    for (let i = 2; i < P.length; i += 2) {
      const a = [P[i - 2] / 100, P[i - 1] / 100],
        b = [P[i] / 100, P[i + 1] / 100];
      for (let x = Math.floor(Math.min(a[0], b[0]) / 10) - 1; x <= Math.max(a[0], b[0]) / 10 + 1; x++)
        for (let z = Math.floor(Math.min(a[1], b[1]) / 10) - 1; z <= Math.max(a[1], b[1]) / 10 + 1; z++)
          put(x * 1000 + z, [a, b, w / 20]);
      void ki;
    }
  const T = c.t || [];
  const k = `${c.x},${c.z}`;
  count.set(k, (count.get(k) || 0) + T.length / 4);
  add('plants', T.length / 4);
  for (let i = 0; i < T.length; i += 4) {
    const x = T[i + 1] / 100,
      z = T[i + 2] / 100,
      bush = PLANTS[T[i]][2];
    let d = 9;
    for (const [a, b, r] of G.get(Math.floor(x / 10) * 1000 + Math.floor(z / 10)) || [])
      d = Math.min(d, segD(x, z, a, b) - r);
    if (!bush) nearest = Math.min(nearest, d);
    if (d < (bush ? 0.2 : 0.45))
      fail(
        'tree on way',
        `${c.id}: ${PLANTS[T[i]][0]} at ${(c.x + x).toFixed(1)},${(c.z + z).toFixed(1)} ${d.toFixed(2)} m from a way`,
      );
    if (
      (ponds.get(c.id) || []).some(
        (w) => inPoly(w.p, c.x + x, c.z + z) && !w.holes.some((h) => inPoly(h, c.x + x, c.z + z)),
      )
    )
      fail('water', `${c.id}: plant in a pond`);
  }
}
for (const [k, n] of count) if (n > 1800) fail('plants per cell', `${k}: ${n}`);
// works of the waterfront and stairs of footbridges: no way, plant or thing on them
{
  const rd = (n) => (ctx.has(n) ? ctx.readJSON(n) : []),
    G = new Map(),
    put = (q) => {
      const x0 = Math.min(...q.map((e) => e[0])),
        x1 = Math.max(...q.map((e) => e[0])),
        z0 = Math.min(...q.map((e) => e[1])),
        z1 = Math.max(...q.map((e) => e[1]));
      for (let i = Math.floor(x0 / 25); i <= x1 / 25; i++)
        for (let j = Math.floor(z0 / 25); j <= z1 / 25; j++) {
          const k = i * 65537 + j;
          (G.get(k) || G.set(k, []).get(k)).push(q);
        }
    },
    on = (x, z) => (G.get(Math.floor(x / 25) * 65537 + Math.floor(z / 25)) || []).some((q) => inPoly(q, x, z));
  for (const q of rd('extras_wfkeep.json')) put(lotCorners(q.x, q.z, q.a, q.w, q.d));
  for (const q of rd('extras_wfdrape.json'))
    if (q.k !== 'bar' && q.k !== 'line') {
      const o = [];
      for (let i = 0; i < q.p.length; i += 2) o.push([q.x + q.p[i] / 100, q.z + q.p[i + 1] / 100]);
      put(o);
    }
  for (const q of rd('extras_foot_clear.json'))
    if (q.y - H.at(q.x, q.z) < 2.4) put(lotCorners(q.x, q.z, q.yaw, q.w, q.d));
  for (const P of NET)
    for (const p of P.paths)
      if (even(p.pts, 1.5).some((q) => on(q[0], q[1]))) fail('way on works', `${P.id} way ${p.id}`);
  for (const c of CELLS) {
    const T = c.t || [];
    for (let i = 0; i < T.length; i += 4)
      if (on(c.x + T[i + 1] / 100, c.z + T[i + 2] / 100))
        fail('plant on works', `${c.id} ${c.x + T[i + 1] / 100},${c.z + T[i + 2] / 100}`);
    for (const [id, q] of Object.entries(c.p || {}))
      for (let i = 0; i < q.length; i += 4)
        if (on(c.x + q[i] / 100, c.z + q[i + 1] / 100))
          fail('thing on works', `${c.id} ${id} ${c.x + q[i] / 100},${c.z + q[i + 1] / 100}`);
  }
}
// neighbourhood parks
const LOTS = new Map(
    (ctx.has('extras_pocket_lots.json') ? ctx.readJSON('extras_pocket_lots.json') : []).map((q) => [
      `${q.x},${q.z},${q.n ?? ''}`,
      q.l,
    ]),
  ),
  kinds = {};
for (const it of POCKET) {
  const L = layout(it, { lots: LOTS.get(`${it.x},${it.z},${it.n ?? ''}`) }),
    A = Math.abs(signedArea(it.ring.map((q) => [q[0], q[1]]))),
    R = it.ring.map((q) => [q[0], q[1]]),
    street = it.ring.some(
      (q, i) => q[3] >= 0 && Math.hypot(R[(i + 1) % R.length][0] - q[0], R[(i + 1) % R.length][1] - q[1]) > 3.4,
    );
  kinds[L.kind] = (kinds[L.kind] || 0) + 1;
  add('neighbourhood parks');
  {
    const W = L.floor.filter((f) => f[0] === 'path' || f[0] === 'ring').map((f) => f[1]);
    for (const q of [...L.things, ...L.trees])
      if (q[0] !== 'park_gatebars' && W.some((w) => inPoly(w, q[1], q[2])))
        fail('thing on a way', `${it.x},${it.z}: ${q[0]}`);
  }
  if (L.kind === 'strip') {
    add('strips without room');
    continue;
  }
  if (!street) add('neighbourhood parks without a street side');
  else if (!L.gates.length) fail('small park entrance', `${it.x},${it.z} ${A.toFixed(0)} m2`);
  else if (A >= 400 && L.gates.length < 2) add('neighbourhood parks with one entrance only');
  if (!L.things.length) add('neighbourhood parks without things');
  for (const q of [...L.things, ...L.trees])
    if (!inPoly(R, q[1], q[2])) fail('outside', `${q[0]} at ${q[1].toFixed(1)},${q[2].toFixed(1)}`);
  const T = L.things.filter((q) => NEED[q[0]]);
  for (let i = 0; i < T.length; i++)
    for (const q of L.trees)
      if (!q[0].startsWith('bush') && Math.hypot(q[1] - T[i][1], q[2] - T[i][2]) < NEED[T[i][0]] * T[i][4] * 0.8)
        fail('tree in a thing', `${q[0]} in ${T[i][0]} at ${q[1].toFixed(1)},${q[2].toFixed(1)}`);
}
for (const k in N) N[k] = Math.round(N[k]);
console.log(JSON.stringify(N));
console.log('layouts', JSON.stringify(kinds));
console.log(
  `cells ${CELLS.length}, most plants in one ${Math.max(0, ...count.values())}, trunk nearest to a way ${nearest.toFixed(2)} m`,
);
const n = Object.values(F).reduce((s, a) => s + a.length, 0);
for (const [k, a] of Object.entries(F))
  console.log(`FAIL ${k}: ${a.length}\n   ${a.slice(0, V ? 40 : 5).join('\n   ')}`);
console.log(n ? `${n} problem(s)` : 'all good');
void KINDS;
void worst;
process.exit(n ? 1 : 0);
