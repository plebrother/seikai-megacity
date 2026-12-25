// Streets keep off the rivers: outside bridges and tunnels no street may run inside the strip mgL/mgR that rivers.json reserves for bed, dike and dike foot.
//   node verify/road-water.mjs [--build build/dev/x] [--base build] [--graph net.skt] [--list 12]     exit 1 when more than 0.3 % of the street length lies inside
import { makeCtx } from '../gen/lib/ctx.mjs';
import { SpatialGrid } from '../core/geo.js';
const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const ctx = makeCtx({ build: arg('build', 'build'), base: arg('base', null) }),
  rv = ctx.readJSON('rivers.json').rivers,
  G = new SpatialGrid(150),
  g = ctx.readGraph(arg('graph', 'net.skt'));
for (const r of rv)
  for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1],
      b = r.pts[i],
      m = Math.max(a.w, b.w) / 2 + Math.max(a.mgL || 0, a.mgR || 0, b.mgL || 0, b.mgR || 0);
    G.insert(
      { r, a, b },
      Math.min(a.x, b.x) - m,
      Math.min(a.z, b.z) - m,
      Math.max(a.x, b.x) + m,
      Math.max(a.z, b.z) + m,
    );
  }
const by = new Map(),
  worst = [];
let total = 0,
  inside = 0,
  wet = 0;
for (const e of g.edges) {
  if (e.dead || e.st !== 'G' || e.lvl) continue;
  const hw = e.w / 2,
    L = [];
  for (let i = 1; i < e.pts.length; i++) {
    const p = e.pts[i - 1],
      q = e.pts[i],
      l = Math.hypot(q[0] - p[0], q[2] - p[2]),
      n = Math.max(1, Math.ceil(l / 12));
    for (let k = 0; k < n; k++)
      L.push([p[0] + ((q[0] - p[0]) * (k + 0.5)) / n, p[2] + ((q[2] - p[2]) * (k + 0.5)) / n, l / n]);
  }
  let bad = 0,
    at = null,
    name = '',
    deep = 0;
  for (const [x, z, l] of L) {
    total += l;
    let d0 = 0;
    G.query(x - 1, z - 1, x + 1, z + 1, ({ r, a, b }) => {
      const dx = b.x - a.x,
        dz = b.z - a.z,
        l2 = dx * dx + dz * dz || 1,
        t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)),
        px = a.x + dx * t,
        pz = a.z + dz * t,
        side = (x - px) * dz - (z - pz) * dx > 0 ? 'mgL' : 'mgR',
        w = (a.w + (b.w - a.w) * t) / 2,
        mg = (a[side] || 0) + ((b[side] || 0) - (a[side] || 0)) * t,
        v = w + mg - (Math.hypot(x - px, z - pz) - hw);
      if (v > 1 && v > d0) {
        d0 = v;
        if (v > deep) {
          deep = v;
          at = [x, z];
          name = r.id;
        }
        if (Math.hypot(x - px, z - pz) < w) wet += l;
      }
    });
    if (d0) bad += l;
  }
  if (bad) {
    inside += bad;
    const k = e.cls;
    by.set(k, (by.get(k) || 0) + bad);
    worst.push([bad, e.id, e.cls, name, at.map((v) => +v.toFixed(0)).join(','), deep]);
  }
}
const share = inside / Math.max(1, total);
console.log(
  `streets on the ground ${(total / 1000).toFixed(0)} km, inside the strips of the rivers ${(inside / 1000).toFixed(2)} km (${(share * 100).toFixed(2)} %), centre line in the water ${(wet / 1000).toFixed(2)} km; by class ${JSON.stringify(Object.fromEntries([...by].map(([k, v]) => [k, +(v / 1000).toFixed(2)])))}`,
);
for (const [l, id, cls, r, p, d] of worst.sort((a, b) => b[0] - a[0]).slice(0, +arg('list', 12)))
  console.log(
    `  edge ${id} class ${cls}: ${l.toFixed(0)} m inside the strip of ${r}, up to ${d.toFixed(0)} m deep at ${p}`,
  );
process.exitCode = share > 0.003 ? 1 : 0;
