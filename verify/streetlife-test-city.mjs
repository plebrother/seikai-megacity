// The records of stage 80 for the whole city, measured on the artifacts (no baked tiles needed, about a minute):
//   node verify/streetlife-test-city.mjs [--build build] [--base build] [--extras build/dev/x]   extras: directory with the four files of another run
// widths, junctions, way round, lots, other roads, rails, piers of viaducts, ways overhead, stairs of footbridges, things of the squares, neighbours alike.
import os from 'node:os';
try {
  os.setPriority(os.constants.priority.PRIORITY_LOW);
} catch {
  /* keep */
}
import fs from 'node:fs';
import path from 'node:path';
import { makeCtx } from '../gen/lib/ctx.mjs';
import { Env, rect } from '../gen/lib/footbridge-env.mjs';
import { SpatialGrid } from '../core/geo.js';
import { laneCount, laneOffset, pointOn, wayRound } from '../core/lanes.js';

const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  build = arg('build', 'build'),
  from = arg('extras', build),
  ctx = makeCtx({ build: 'build/.tmp-x', base: `${build},${arg('base', 'build')}`, data: 'build/.tmp-data' });
const J = (k, d = build) => {
    try {
      const a = JSON.parse(fs.readFileSync(path.join(d, `extras_${k}.json`), 'utf8'));
      return Array.isArray(a) ? a : [];
    } catch {
      return [];
    }
  },
  { hypot, abs, min, max } = Math,
  bad = new Map(),
  fail = (w, x, z, v) => {
    const q = bad.get(w) || { n: 0, at: [Math.round(x), Math.round(z)], v };
    q.n++;
    bad.set(w, q);
  };
const env = new Env(ctx),
  g = env.g,
  C = J('lane_closed', from),
  B = J('kerb_busy', from),
  W = J('roadworks', from),
  K = J('kerbside', from),
  len = (p) => {
    let s = 0;
    for (let i = 1; i < p.length; i++) s += hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
    return s;
  };
const least = { left: 99, junction: 999, km: 0 },
  by = new Map();
for (const [L, ctl] of [
  [C, 1],
  [B, 0],
])
  for (const o of L) {
    let l = by.get(o.edge);
    if (!l) by.set(o.edge, (l = []));
    l.push({ ...o, ctl });
  }
for (const [id, L] of by) {
  const e = g.edges[id];
  if (!e || e.dead) {
    fail('record without its edge', L[0].x, L[0].z, id);
    continue;
  }
  const l = len(e.pts),
    x = e.x || {};
  for (const o of L) {
    const p = pointOn(e.pts, (o.s0 + o.s1) / 2),
      a = o.s0 - (e.ta || 0),
      b = l - (e.tb || 0) - o.s1,
      n = laneCount(e, o.side),
      w = wayRound(e, { ...o, lane: o.ctl ? o.lane : undefined }, (d, i) => laneOffset(e, d, i));
    least.junction = min(least.junction, a, b);
    if (min(a, b) < 5) fail('nearer than 5 m to a junction', p.x, p.z, min(a, b));
    if (x.kind || x.tram || x.lc || x.foot || e.st !== 'G' || e.lvl)
      fail('on a street that must stay free', p.x, p.z, JSON.stringify(x));
    if (n < 2) {
      least.left = min(least.left, e.w - o.w);
      if (e.w - o.w < 3.2) fail('less than 3.2 m left', p.x, p.z, e.w - o.w);
      if (w.a < (e.ta || 0) - 0.01 || w.b > l - (e.tb || 0) + 0.01) fail('way round begins in the junction', p.x, p.z);
    } else if (w.shut.length >= n) fail('no lane left', p.x, p.z);
    for (const q of L)
      if (q !== o && !(o.ctl && q.ctl) && q.s0 < o.s1 + 10 && o.s0 < q.s1 + 10)
        fail('two obstacles beside each other', p.x, p.z);
  }
}
// what stands on the ground or hangs above it
const P = new SpatialGrid(60),
  put = (x, z, r, q) => P.insert({ x, z, r, ...q }, x - r, z - r, x + r, z + r);
for (const p of J('piers'))
  for (const l of p.legs || []) if (!(l[4] & 4)) put(p.x + l[0], p.z + l[1], l[2] || 0.8, { k: 'pier', y: p.y1 });
for (const o of J('ssplace')) put(o.x, o.z, o.r || 1, { k: 'thing of a square' });
const over = new SpatialGrid(60);
for (const k of ['sky_clear', 'foot_clear'])
  for (const o of J(k)) {
    const x = o.cx ?? o.x,
      z = o.cz ?? o.z,
      r = hypot(o.w, o.d) / 2;
    over.insert(
      { q: rect(x, z, Math.sin(o.yaw), Math.cos(o.yaw), o.d / 2, o.w / 2), y: o.y0 ?? o.y, k },
      x - r,
      z - r,
      x + r,
      z + r,
    );
  }
const reach = (q, x, z) => {
    const dx = x - q.x,
      dz = z - q.z;
    return hypot(max(0, abs(dx * q.ux + dz * q.uz) - q.a), max(0, abs(dx * q.uz - dz * q.ux) - q.b));
  },
  meet = (p, q) => {
    for (const [X, Z] of [
      [p.ux, p.uz],
      [p.uz, -p.ux],
      [q.ux, q.uz],
      [q.uz, -q.ux],
    ]) {
      const w = (o) => o.a * abs(o.ux * X + o.uz * Z) + o.b * abs(o.uz * X - o.ux * Z);
      if (abs((p.x - q.x) * X + (p.z - q.z) * Z) >= w(p) + w(q)) return false;
    }
    return true;
  };
const HIGH = { bus: 3.7, truck: 3.3, removal: 3.3, food: 3.2, gtruck: 3, plaza: 3.2 },
  seen = {};
for (const [L, works] of [
  [W, 1],
  [K, 0],
])
  for (const r of L) {
    const ux = Math.sin(r.yaw),
      uz = Math.cos(r.yaw),
      v0 = works ? r.c : r.h - r.w,
      v1 = works ? r.t : r.h,
      plaza = r.k === 'plaza',
      q = plaza
        ? rect(r.x, r.z, ux, uz, r.L / 2, r.w / 2)
        : works && r.k === 3
          ? rect(r.x, r.z, ux, uz, r.L / 2, r.c)
          : rect(r.x + (uz * (v0 + v1)) / 2, r.z - (ux * (v0 + v1)) / 2, ux, uz, r.L / 2, max(0.1, (v1 - v0) / 2)),
      n = works ? 'works: ' : r.k + ': ';
    if (r.k === 'school') continue;
    const e = g.edges[r.e];
    if (!plaza && (!e || e.dead)) {
      fail('record without its street', r.x, r.z);
      continue;
    }
    if (env.lot(q, 0)) fail(n + 'inside a lot', q.x, q.z);
    if (env.road(q, plaza ? 0.2 : -0.4, (o) => o === e || o.id === r.e)) fail(n + 'on another road', q.x, q.z);
    if (env.track(q, 0.2)) fail(n + 'on a track', q.x, q.z);
    P.query(q.x - 60, q.z - 60, q.x + 60, q.z + 60, (o) => {
      if (reach(q, o.x, o.z) < o.r - 0.02) {
        if (o.k === 'pier') fail(n + 'at a pier', o.x, o.z);
        else if (plaza && reach(q, o.x, o.z) < o.r - 0.5) fail(n + 'in a ' + o.k, o.x, o.z);
      }
    });
    const top = r.y + (works ? (r.k === 3 ? 22 : 3.2) : HIGH[r.k] || 2.3);
    over.query(q.x - 60, q.z - 60, q.x + 60, q.z + 60, (o) => {
      if (o.y < top + 0.1 && meet(q, o.q))
        fail(
          n + 'under or in ' + (o.k === 'sky_clear' ? 'a walkway' : 'a footbridge'),
          q.x,
          q.z,
          +(o.y - r.y).toFixed(1),
        );
    });
    if (!works && r.i) {
      let a = null;
      for (const i of r.i)
        if (/^(car_|taxi|truck_kei)/.test(i[0])) {
          if (a && a[0] === i[0] && a[4] % 8 === i[4] % 8 && !/^taxi/.test(i[0]))
            fail('two cars alike', q.x, q.z, i[0]);
          a = i;
        }
    }
    const zn = works ? 'works' : r.k;
    seen[zn] = (seen[zn] || 0) + 1;
  }
console.log(
  JSON.stringify({
    closed: C.length,
    busy: B.length,
    works: W.length,
    groups: K.length,
    left: +least.left.toFixed(2),
    junction: +least.junction.toFixed(1),
  }),
);
console.log(JSON.stringify(seen));
for (const [w, q] of [...bad].sort((a, b) => b[1].n - a[1].n))
  console.log(
    'FAIL',
    w,
    'x' + q.n,
    JSON.stringify(q.at),
    q.v === undefined ? '' : typeof q.v === 'number' ? q.v.toFixed(2) : q.v,
  );
console.log(bad.size ? 'FAILED' : 'PASS');
process.exit(bad.size ? 1 : 0);
