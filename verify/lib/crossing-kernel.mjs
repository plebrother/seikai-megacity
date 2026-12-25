// Worker of verify/checks/junctions.mjs: draws the roads of a tile and measures how much of every zebra crossing of a divided road is covered by something raised (median, island).
import fs from 'node:fs';
import { parseTile, tileView, buildCell, loadLayers } from '../../src/engine/build.js';
import { junctionLayout, onArm } from '../../core/junction.js';
let L;
export async function init() {
  L = (await loadLayers(['roads'])).layers;
}
/** Area of a triangle inside a convex polygon given counter-clockwise in (x, z). */
function inside(t, q) {
  let o = t;
  for (let i = 0; i < q.length && o.length; i++) {
    const a = q[i],
      b = q[(i + 1) % q.length],
      d = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]),
      r = [];
    o.forEach((p, k) => {
      const c = o[(k + 1) % o.length],
        u = d(p),
        v = d(c);
      if (u >= 0) r.push(p);
      if (u >= 0 !== v >= 0) {
        const f = u / (u - v);
        r.push([p[0] + (c[0] - p[0]) * f, p[1] + (c[1] - p[1]) * f]);
      }
    });
    o = r;
  }
  let A = 0;
  o.forEach((p, i) => {
    const c = o[(i + 1) % o.length];
    A += p[0] * c[1] - c[0] * p[1];
  });
  return Math.abs(A) / 2;
}
/** plant: the crossings are looked for so many metres further out, where the median stands (self test). */
export function job({ file, plant = 0 }) {
  const t = parseTile(fs.readFileSync(file)),
    Z = [];
  for (const n of t.meta.nodes) {
    if (!n.c || !n.arms.some((a) => a.med > 0.3)) continue;
    const J = junctionLayout(n, n.arms);
    for (const a of J.arms) {
      if (!a.cross || !(a.med > 0.3)) continue;
      const u = a.hw - 0.8,
        q = [
          onArm(n, a, a.cross[0] + plant, -u),
          onArm(n, a, a.cross[1] + plant, -u),
          onArm(n, a, a.cross[1] + plant, u),
          onArm(n, a, a.cross[0] + plant, u),
        ];
      let A = 0;
      q.forEach((p, i) => {
        const c = q[(i + 1) % 4];
        A += p[0] * c[1] - c[0] * p[1];
      });
      if (A < 0) q.reverse();
      Z.push({
        q,
        y: n.y,
        x: n.x,
        z: n.z,
        a: 0,
        b: [
          Math.min(...q.map((p) => p[0])),
          Math.min(...q.map((p) => p[1])),
          Math.max(...q.map((p) => p[0])),
          Math.max(...q.map((p) => p[1])),
        ],
      });
    }
  }
  if (!Z.length) return { n: 0, bad: [] };
  for (let q = 0; q < 4; q++) {
    const m = buildCell(tileView(t, 0, q, []), L, {}).meshes.ground;
    if (!m) continue;
    for (let i = 0; i < m.idx.length; i += 3) {
      if (m.nor[m.idx[i] * 4 + 1] < 100) continue;
      const p = [0, 1, 2].map((j) => {
          const v = m.idx[i + j] * 3;
          return [m.pos[v] + t.ox, m.pos[v + 2] + t.oz, m.pos[v + 1]];
        }),
        x0 = Math.min(p[0][0], p[1][0], p[2][0]),
        x1 = Math.max(p[0][0], p[1][0], p[2][0]),
        z0 = Math.min(p[0][1], p[1][1], p[2][1]),
        z1 = Math.max(p[0][1], p[1][1], p[2][1]);
      for (const c of Z)
        if (
          x0 < c.b[2] &&
          x1 > c.b[0] &&
          z0 < c.b[3] &&
          z1 > c.b[1] &&
          Math.min(p[0][2], p[1][2], p[2][2]) > c.y + 0.06 &&
          Math.max(p[0][2], p[1][2], p[2][2]) < c.y + 1
        )
          c.a += inside(p, c.q);
    }
  }
  return { n: Z.length, bad: Z.filter((c) => c.a > 0.02).map((c) => [c.x, c.z, c.a]) };
}
