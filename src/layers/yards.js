// Yards on land that no lot has taken (extras `yards` of gen stage 77): container parks, new cars, timber, steel, sidings, solar fields, markets, playgrounds ...
// Every item is built like a lot of src/buildings: either by an archetype of the building library that makes open lots (car parks, tank farms, sports grounds) or by one of yards-heavy.js / yards-city.js.
import { buildArchetype } from '../engine/build.js';
import { io } from './buildings.js';
import { ZONE_LIST } from '../../core/constants.js';
import { archetypes as HEAVY } from './yards-heavy.js';
import { archetypes as CITY } from './yards-city.js';
import { turnings } from './yards-turn.js';
import { between } from './yards-between.js';
export const OWN = new Map([...HEAVY, ...CITY].map((a) => [a.id, a]));
/** Record of an item in the form of a building of the tile. */
export const record = (q) => ({
  x: q.x,
  y: q.y,
  z: q.z,
  yaw: q.a,
  w: q.w,
  d: q.d,
  h: 8,
  drop: q.p,
  front: q.r,
  gate: q.g || 0,
  arch: q.k,
  seed: q.s,
  floors: q.f || 1,
  zone: ZONE_LIST[q.zn].key,
  int: q.i,
  flags: q.o ? 0 : 64,
});
export default {
  lods: [0, 1, 2],
  build(t, lod, out) {
    const L = (t.meta.yards || []).filter((q) => t.inCell(q.x, q.z));
    turnings(t, lod, out);
    between(t, lod, out);
    if (!L.length) return;
    const mb = out.mesh();
    mb.io = lod < 2 ? io(mb, out) : null;
    for (const q of L) {
      const own = OWN.get(q.k),
        a = own || t.reg?.byId.get(q.k);
      if (!a) continue;
      const b = record(q);
      mb.push().translate(b.x, b.y, b.z).rotateY(b.yaw);
      buildArchetype(a, b, mb, lod);
      mb.pop();
      if (lod === 0) {
        if (q.v) {
          const c = Math.cos(b.yaw),
            s = Math.sin(b.yaw),
            P = (u, v) => [b.x + u * c + v * s, b.y, b.z - u * s + v * c],
            w = b.w / 2,
            d = b.d / 2;
          out.walk([P(-w, d), P(w, d), P(w, -d), P(-w, -d)]);
        } else out.block({ x: b.x, z: b.z, yaw: b.yaw, w: b.w - 1, d: b.d - 1, y0: b.y - b.drop, y1: b.y + 3 });
      }
    }
    mb.io = null;
  },
};
