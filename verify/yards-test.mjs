// Yards of stage 77. Without --build: every own type at several sizes and levels: flicker lint, triangles, things outside of the yard. node verify/yards-test.mjs [--id cars] [--n 3] [--trace 1]
// With --build build: the extras: overlaps with lots, roads and each other, sizes, uses per square kilometre.
import fs from 'node:fs';
import { MeshBuilder } from '../core/meshbuilder.js';
import { coplanar } from '../core/lint.js';
import { Rng } from '../core/rng.js';
import { loadProps } from '../src/engine/props.js';
import { buildArchetype } from '../src/engine/build.js';
import { archetypes as A } from '../src/layers/yards-heavy.js';
import { archetypes as B } from '../src/layers/yards-city.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  build = arg('build');
if (!build) {
  Error.stackTraceLimit = 20;
  const from = () =>
    new Error().stack
      .split('\n')
      .slice(3)
      .filter((l) => !/meshbuilder\.js/.test(l))
      .map((l) => /([\w-]+\.m?js):(\d+):(\d+)/.exec(l))
      .filter((m) => m && !/yards-test|build\.js/.test(m[1]))
      .slice(0, 3)
      .map((m) => `${m[1]}:${m[2]}:${m[3]}`)
      .join(' < ');
  class T extends MeshBuilder {
    i3(a, b, c) {
      if (arg('trace')) (this.src ||= [])[this.ni / 3] = from();
      super.i3(a, b, c);
    }
  }
  const { defs } = await loadProps(),
    only = arg('id'),
    n = +arg('n', 4);
  let bad = 0;
  for (const a of [...A, ...B]) {
    if (only && a.id !== 'yard_' + only) continue;
    const tr = [0, 0, 0],
      pr = [0, 0, 0],
      msg = new Set();
    for (let k = 0; k < n; k++) {
      const r = new Rng(k * 77 + 5),
        f = [0, 0.18, 0.5, 1][k % 4],
        w = a.w[0] + (Math.min(a.w[1], 110) - a.w[0]) * f,
        d = a.d[0] + (Math.min(a.d[1], 74) - a.d[0]) * [0, 0.5, 0.25, 1][k % 4],
        b = {
          w,
          d,
          h: 8,
          floors: 1,
          drop: 0.6 + (k % 2),
          front: k % 2 ? -0.5 : 0,
          gate: r.f(-w / 3, w / 3),
          seed: r.uint(),
          zone: 'PORT',
          int: 0.5,
          flags: 0,
        };
      for (const lod of [0, 1, 2]) {
        const mb = new T(8192);
        let N = 0;
        mb.io =
          lod < 2
            ? {
                inst(id, x, y, z, yaw, s) {
                  const def = defs.get(id);
                  if (!def) return msg.add('unknown prop ' + id);
                  N++;
                  const m = mb.m,
                    X = m[0] * x + m[2] * z + m[3],
                    Z = m[8] * x + m[10] * z + m[11];
                  if (Math.abs(X) > w / 2 || Math.abs(Z) > d / 2)
                    msg.add(`${id} outside at ${X.toFixed(1)},${Z.toFixed(1)} of ${w.toFixed(0)}x${d.toFixed(0)}`);
                  if (
                    def.size &&
                    Math.abs(yaw % Math.PI) < 0.1 &&
                    (Math.abs(X) + def.size[0] / 2 > w / 2 + 0.05 || Math.abs(Z) + def.size[2] / 2 > d / 2 + 0.05)
                  )
                    msg.add(`${id} crosses the border of ${w.toFixed(0)}x${d.toFixed(0)}`);
                  void s;
                },
              }
            : null;
        try {
          buildArchetype(a, b, mb, lod);
        } catch (e) {
          msg.add(`lod ${lod} ${e.stack.split('\n').slice(0, 3).join(' ')}`);
          continue;
        }
        const m = mb.finish();
        if (!m) {
          msg.add('empty lod ' + lod);
          continue;
        }
        tr[lod] = Math.max(tr[lod], mb.ni / 3);
        pr[lod] = Math.max(pr[lod], N);
        if (m.pos.some((v) => !Number.isFinite(v))) msg.add('NaN lod ' + lod);
        const o = m.box;
        if (o[0] < -w / 2 - 0.62 || o[3] > w / 2 + 0.62 || o[2] < -d / 2 - 0.62 || o[5] > d / 2 + 0.62)
          msg.add(`geometry outside lod ${lod}: ${o.map((v) => v.toFixed(1))} of ${w.toFixed(0)}x${d.toFixed(0)}`);
        const c = coplanar(m, { minArea: 0.02, max: 4000 });
        if (c.pairs) {
          msg.add(`lod ${lod} ${c.pairs} pairs ${c.area.toFixed(2)} m2 at ${w.toFixed(0)}x${d.toFixed(0)}`);
          if (arg('trace'))
            for (const q of c.worst.slice(0, 4))
              msg.add(`   ${mb.src[q.ta]}  AND  ${mb.src[q.tb]} facing ${q.n} gap ${q.gap}`);
        }
      }
    }
    if (msg.size) bad++;
    console.log(
      `${msg.size ? 'FAIL' : 'ok  '} ${a.id.padEnd(15)} triangles ${tr.join(' / ')} props ${pr.slice(0, 2).join(' / ')}`,
    );
    for (const m of [...msg].slice(0, 14)) console.log('       ' + m);
  }
  console.log(bad ? `${bad} types with faults` : 'all good');
  process.exit(bad ? 1 : 0);
}
// ---- the extras of a world
const { makeCtx } = await import('../gen/lib/ctx.mjs'),
  { SpatialGrid, lotCorners } = await import('../core/geo.js'),
  ctx = makeCtx({ build, base: arg('base', null) }),
  Y = ctx.readJSON('extras_yards.json'),
  F = ctx.readPack('buildings.skt').arrays.b_f32,
  g = ctx.readGraph('net.skt');
/** Do two rectangles [x, z, yaw, w, d] overlap by more than e metres? */
const hit = (a, b, e) => {
  for (const q of [a, b])
    for (const t of [q[2], q[2] + Math.PI / 2]) {
      const ux = Math.cos(t),
        uz = -Math.sin(t),
        pr = (r) => {
          let lo = 1e9,
            hi = -1e9;
          for (const [x, z] of lotCorners(...r)) {
            const v = x * ux + z * uz;
            lo = Math.min(lo, v);
            hi = Math.max(hi, v);
          }
          return [lo, hi];
        },
        [p, r] = pr(a),
        [s, u] = pr(b);
      if (Math.min(r, u) - Math.max(p, s) < e) return false;
    }
  return true;
};
const G = new SpatialGrid(200),
  rec = (y) => [y.x, y.z, y.a, y.w, y.d],
  bad = { lot: 0, road: 0, yard: 0, lost: 0 },
  ex = [],
  say = (k, y, m) => {
    bad[k]++;
    if (ex.length < 12) ex.push(`${k} ${y.k} ${y.x},${y.z} ${m}`);
  };
Y.forEach((y, i) => {
  const r = Math.hypot(y.w, y.d) / 2;
  y.n = i;
  G.insert(y, y.x - r, y.z - r, y.x + r, y.z + r);
  if (!Number.isFinite(y.y + y.w + y.d + y.p + y.r)) say('lost', y, 'number');
});
for (let i = 0; i < F.length; i += 9) {
  const q = [F[i], F[i + 2], F[i + 3], F[i + 4], F[i + 5]],
    r = Math.hypot(q[3], q[4]) / 2;
  G.query(q[0] - r, q[1] - r, q[0] + r, q[1] + r, (y) => {
    if (hit(rec(y), q, 0.05)) say('lot', y, `lot at ${q[0].toFixed(1)},${q[1].toFixed(1)}`);
  });
}
for (const e of g.edges) {
  if (e.dead || e.st === 'T') continue;
  const w = e.w + 2 * Math.max(e.swL || 0, e.swR || 0);
  for (let i = 1; i < e.pts.length; i++) {
    const a = e.pts[i - 1],
      b = e.pts[i],
      l = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (l < 0.1) continue;
    const q = [(a[0] + b[0]) / 2, (a[2] + b[2]) / 2, Math.atan2(b[0] - a[0], b[2] - a[2]), w, l],
      r = Math.hypot(l, w) / 2;
    G.query(q[0] - r, q[1] - r, q[0] + r, q[1] + r, (y) => {
      if (hit(rec(y), q, 0.05)) say('road', y, `edge ${e.id} ${e.st}`);
    });
  }
}
for (const y of Y) {
  const r = Math.hypot(y.w, y.d) / 2;
  G.query(y.x - r, y.z - r, y.x + r, y.z + r, (q) => {
    if (q.n > y.n && hit(rec(y), rec(q), 0.02)) say('yard', y, `${q.k} ${q.x},${q.z}`);
  });
}
const n = {};
for (const y of Y) n[y.k] = (n[y.k] || 0) + 1;
console.log(
  `${Y.length} yards, ${(Y.reduce((s, y) => s + y.w * y.d, 0) / 1e6).toFixed(2)} km2, ${Object.keys(n).length} types, reached from a street ${Y.filter((y) => y.o).length}`,
);
console.log('faults', JSON.stringify(bad), ex.join('\n'));
process.exit(Object.values(bad).some(Boolean) ? 1 : 0);
