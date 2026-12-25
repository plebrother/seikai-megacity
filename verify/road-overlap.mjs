// Streets that lie on top of each other: two edges of about the same height whose carriageways overlap away from their common junction.
//   node verify/road-overlap.mjs [--build build] [--base build] [--graph net.skt] [--list 12] [--min 4]     exit 1 when there are any
import { makeCtx } from '../gen/lib/ctx.mjs';
import { SpatialGrid } from '../core/geo.js';
const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
export function overlaps(g, { min = 4, dy = 1.2 } = {}) {
  const G = new SpatialGrid(40),
    S = [],
    step = 3;
  for (const e of g.edges) {
    if (e.dead) continue;
    const L = [0];
    for (let i = 1; i < e.pts.length; i++)
      L.push(L[i - 1] + Math.hypot(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][2] - e.pts[i - 1][2]));
    const T = L[L.length - 1],
      a = e.ta || 0,
      b = T - (e.tb || 0);
    if (b - a < 2) continue;
    for (let i = 1; i < e.pts.length; i++) {
      const p = e.pts[i - 1],
        q = e.pts[i],
        l = L[i] - L[i - 1];
      if (l < 1e-6 || L[i] < a || L[i - 1] > b) continue;
      const n = Math.max(1, Math.ceil(l / step));
      for (let k = 0; k < n; k++) {
        const s = L[i - 1] + ((k + 0.5) * l) / n;
        if (s < a + 0.5 || s > b - 0.5) continue;
        const t = (k + 0.5) / n,
          o = {
            e: e.id,
            x: p[0] + (q[0] - p[0]) * t,
            y: p[1] + (q[1] - p[1]) * t,
            z: p[2] + (q[2] - p[2]) * t,
            dx: (q[0] - p[0]) / l,
            dz: (q[2] - p[2]) / l,
            h: e.w / 2,
            l: l / n,
            s,
            T,
          };
        S.push(o);
        G.insert(o, o.x, o.z, o.x, o.z);
      }
    }
  }
  const P = new Map();
  for (const o of S)
    G.query(o.x - 20, o.z - 20, o.x + 20, o.z + 20, (c) => {
      if (c.e <= o.e || Math.abs(c.y - o.y) > dy) return;
      const across = Math.abs((c.x - o.x) * o.dz - (c.z - o.z) * o.dx),
        cos = Math.abs(o.dx * c.dx + o.dz * c.dz),
        ch =
          c.h * cos +
          (c.l / 2) *
            Math.sqrt(
              Math.max(0, 1 - cos * cos),
            ) /* how far the piece of c reaches across o: its half width counts only when both run the same way */,
        along = Math.abs((c.x - o.x) * o.dx + (c.z - o.z) * o.dz);
      if (along > step * 0.75 || across > o.h + ch - 0.25) return;
      const k = o.e + '|' + c.e,
        r = P.get(k) || P.set(k, { a: o.e, b: c.e, m: 0, deep: 0, at: null, dir: 0, seen: new Set() }).get(k);
      if (!r.seen.has(o.s)) {
        r.seen.add(o.s);
        r.m += o.l;
      }
      const d = o.h + ch - across;
      if (d > r.deep) {
        r.deep = d;
        r.at = [o.x, o.y, o.z];
        r.dir = Math.abs(o.dx * c.dx + o.dz * c.dz);
      }
    });
  return [...P.values()].filter((r) => r.m >= min).sort((a, b) => b.m * b.deep - a.m * a.deep);
}
if (process.argv[1]?.endsWith('road-overlap.mjs')) {
  const ctx = makeCtx({ build: arg('build', 'build'), base: arg('base', null) }),
    g = ctx.readGraph(arg('graph', 'net.skt')),
    l = overlaps(g, { min: +arg('min', 4) });
  console.log(
    `pairs of streets that lie on top of each other: ${l.length}, ${l.reduce((s, r) => s + r.m, 0).toFixed(0)} m`,
  );
  for (const r of l.slice(0, +arg('list', 12))) {
    const f = (i) => {
      const e = g.edges[i];
      return `${i} (class ${e.cls} ${e.st}${e.lvl} w ${e.w.toFixed(1)} nodes ${e.a} ${e.b})`;
    };
    console.log(
      `  ${f(r.a)} and ${f(r.b)}: ${r.m.toFixed(0)} m, ${r.deep.toFixed(1)} m deep, angle ${((Math.acos(Math.min(1, r.dir)) * 180) / Math.PI).toFixed(0)} degrees, at ${r.at.map((v) => v.toFixed(1))}`,
    );
  }
  process.exitCode = l.length ? 1 : 0;
}
