// Writes marks.json for the music: the turning points of the film, and what the camera does (how fast things rush by, height, turning): node promo/music/marks.mjs
import fs from 'node:fs';
import { make } from '../film.mjs';
const f = make(),
  F = 60,
  b = f.bake(F),
  M = Object.fromEntries(Object.entries(f.mark).map(([k, v]) => [k, +(typeof v === 'number' ? v : v[0]).toFixed(3)])),
  U = f.under,
  L = [];
for (let i = 0; i < b.n; i += 3) {
  const j = Math.min(b.n - 1, i + 1),
    a = Math.max(0, i - 1),
    dt = (j - a) / F,
    v = Math.hypot(b.x[j] - b.x[a], b.y[j] - b.y[a], b.z[j] - b.z[a]) / dt;
  L.push([
    +(i / F).toFixed(3),
    +v.toFixed(1),
    +b.y[i].toFixed(1),
    +b.D[i].toFixed(1),
    +((b.yaw[j] - b.yaw[a]) / dt).toFixed(1),
    +((b.pitch[j] - b.pitch[a]) / dt).toFixed(1),
  ]);
}
fs.writeFileSync(
  'promo/music/marks.json',
  JSON.stringify({
    T: b.n / F,
    marks: M,
    under: Array.from({ length: 40 }, (_, i) => {
      try {
        return +(M.under + U.when(i)).toFixed(2);
      } catch {
        return null;
      }
    }).filter((x) => x !== null && Number.isFinite(x)),
    events: f.events,
    path: L,
  }),
);
