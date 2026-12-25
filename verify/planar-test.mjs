// Tests of core/planar.js: Euler formula, areas and noding on simple and random networks.
import { planarize, facesOf, pruneDangles } from '../core/planar.js';
import { Rng } from '../core/rng.js';
import { signedArea } from '../core/geo.js';
let bad = 0;
const ok = (c, s) => {
  if (!c) bad++;
  console.log((c ? 'ok   ' : 'FAIL ') + s);
};
const grid = [];
for (let i = 0; i <= 4; i++) {
  grid.push(
    {
      pts: [
        [i * 100, -20],
        [i * 100, 420],
      ],
    },
    {
      pts: [
        [-20, i * 100],
        [420, i * 100],
      ],
    },
  );
}
let g = planarize(grid, { endSnap: 0 });
ok(g.nodes.length === 25 + 20, `grid nodes ${g.nodes.length}`);
let f = facesOf(g);
ok(f.length === 16 && Math.abs(f.reduce((s, q) => s + q.area, 0) - 160000) < 1, `grid faces ${f.length}`);
pruneDangles(g, 30);
ok(g.edges.filter((e) => !e.dead).length === 40, 'pruned to 40 edges');
g = planarize(
  [
    {
      pts: [
        [0, 0],
        [100, 0],
        [100, 100],
        [0, 100],
        [0, 0],
      ],
      pr: 5,
    },
    {
      pts: [
        [50, 4],
        [50, 97],
      ],
    },
  ],
  { endSnap: 8 },
);
f = facesOf(g);
ok(f.length === 2 && Math.abs(f[0].area - 5000) < 1, `end snapping splits the square: ${f.map((q) => q.area)}`);
for (let t = 0; t < 40; t++) {
  const r = new Rng(t),
    L = [
      {
        pts: [
          [0, 0],
          [1000, 0],
          [1000, 1000],
          [0, 1000],
          [0, 0],
        ],
        pr: 9,
      },
    ];
  for (let i = 0; i < 40; i++) {
    const p = [[r.f(20, 980), r.f(20, 980)]];
    for (let k = 0; k < r.i(1, 5); k++) {
      const q = p[p.length - 1];
      p.push([Math.max(5, Math.min(995, q[0] + r.f(-300, 300))), Math.max(5, Math.min(995, q[1] + r.f(-300, 300)))]);
    }
    L.push({ pts: p });
  }
  g = planarize(L, { snap: 1, endSnap: 6 });
  f = facesOf(g, { minArea: 0 });
  const S = f.reduce((s, q) => s + signedArea(q.poly) - q.holes.reduce((a, h) => a + h.area, 0), 0);
  let cross = 0;
  const E = g.edges;
  for (let i = 0; i < E.length; i++)
    for (let j = i + 1; j < E.length; j++) {
      const A = E[i].pts,
        B = E[j].pts;
      for (let a = 1; a < A.length; a++)
        for (let b = 1; b < B.length; b++) {
          const p = A[a - 1],
            q = A[a],
            u = B[b - 1],
            v = B[b],
            d1 = (q[0] - p[0]) * (u[1] - p[1]) - (q[1] - p[1]) * (u[0] - p[0]),
            d2 = (q[0] - p[0]) * (v[1] - p[1]) - (q[1] - p[1]) * (v[0] - p[0]),
            d3 = (v[0] - u[0]) * (p[1] - u[1]) - (v[1] - u[1]) * (p[0] - u[0]),
            d4 = (v[0] - u[0]) * (q[1] - u[1]) - (v[1] - u[1]) * (q[0] - u[0]),
            k = 30;
          if (
            d1 * d2 < 0 &&
            d3 * d4 < 0 &&
            Math.min(Math.abs(d1), Math.abs(d2)) > k &&
            Math.min(Math.abs(d3), Math.abs(d4)) > k
          ) {
            const t2 = d3 / (d3 - d4),
              x = p[0] + (q[0] - p[0]) * t2,
              z = p[1] + (q[1] - p[1]) * t2;
            if (![p, q, u, v].some((w) => Math.hypot(w[0] - x, w[1] - z) < 2))
              cross++; /* two nodes a little more than `snap` apart may leave a crossing right beside them */
          }
        }
    }
  if (Math.abs(S - 1e6) > 3000 || cross) ok(false, `random ${t}: area ${S.toFixed(0)}, crossings ${cross}`);
}
console.log(bad ? `${bad} problems` : 'planar ok');
process.exitCode = bad ? 1 : 0;
