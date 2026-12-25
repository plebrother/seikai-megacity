// Does the camera of the film touch anything? node promo/check.mjs  -> pieces of the path inside or closer than 1.2 m to a building, under the ground, or through a roof; trees and poles near the path
import { openPage } from '../tools/lib/page.mjs';
import { make } from './film.mjs';
const f = make(),
  b = f.bake(60),
  { page, close } = await openPage('index.html?data=data&q=low', { w: 320, h: 180, timeout: 100000 });
try {
  const P = [];
  for (let i = 0; i < b.n; i++) P.push([+b.x[i].toFixed(2), +b.y[i].toFixed(2), +b.z[i].toFixed(2)]);
  const r = await page.evaluate(async (P) => {
    const W = __app.controls.world,
      out = [],
      add = (i, k, v) => {
        const l = out[out.length - 1];
        if (l && l.k === k && i - l.to <= 6) {
          l.to = i;
          l.v = Math.min(l.v, v);
        } else out.push({ from: i, to: i, k, v });
      };
    const near = P.map((p, i) => i).filter((i) => P[i][1] < 700);
    for (let a = 0; a < near.length; a += 40) await W.need(P[near[a]][0], P[near[a]][2], 60);
    for (const i of near) {
      const [x, y, z] = P[i],
        g = W.floor(x, z);
      if (y < g + 0.9) add(i, 'ground', y - g);
      const h = W.inside(x, y, z, 1.2);
      if (h !== null) add(i, 'building', h - y);
      if (i + 1 < P.length) {
        const q = P[i + 1],
          d = Math.hypot(q[0] - x, q[1] - y, q[2] - z);
        if (d > 0.3) {
          const hit = W.ray({ x, y, z }, { x: (q[0] - x) / d, y: (q[1] - y) / d, z: (q[2] - z) / d }, d);
          if (hit && hit.dist < d) add(i, 'through ' + hit.kind, hit.dist);
        }
      }
    }
    return out;
  }, P);
  const name = (i) => f.parts.filter((p) => p.t <= i / 60).pop().name;
  for (const q of r)
    console.log(
      `${(q.from / 60).toFixed(1)}-${(q.to / 60).toFixed(1)} s ${name(q.from)} ${q.k} ${q.v.toFixed(1)} at ${P[q.from].map((v) => Math.round(v)).join(',')}`,
    );
  console.log(r.length, 'places');
} finally {
  await close();
}
process.exit(0);
