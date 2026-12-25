// Buildings: runs the archetype of every lot. The solid box (lot: 1) is only a rough one for the crowd: a walker gets the real walls, hedges and paths from
// src/systems/walk.solids.js. Archetypes place props (parked cars, trees, machines) through mb.io, see core/buildkit.js prop().
import { buildArchetype } from '../engine/build.js';
export default {
  build(t, lod, out) {
    const mb = out.mesh();
    mb.io = lod < 2 ? io(mb, out) : null;
    for (const b of t.buildings) {
      const a = t.reg.byId.get(b.arch);
      if (!a) continue;
      mb.who = b;
      mb.push().translate(b.x, b.y, b.z).rotateY(b.yaw);
      buildArchetype(a, b, mb, lod);
      mb.pop();
      if (lod === 0)
        out.block({ x: b.x, z: b.z, yaw: b.yaw, w: b.w - 1, d: b.d - 1, y0: b.y - b.drop, y1: b.y + b.h, lot: 1 });
    }
    mb.io = mb.who = null; // who: read by verify/tiles-kernel.mjs
  },
};
/** Bridge from local builder coordinates to world instances: io.inst(id, x, y, z, yaw, scale, seed). */
export function io(mb, out) {
  return {
    inst(id, x, y, z, yaw = 0, scale = 1, seed = 0) {
      const m = mb.m;
      out.inst(
        id,
        m[0] * x + m[1] * y + m[2] * z + m[3] + out.ox,
        m[4] * x + m[5] * y + m[6] * z + m[7],
        m[8] * x + m[9] * y + m[10] * z + m[11] + out.oz,
        yaw + Math.atan2(m[2], m[0]),
        scale,
        seed,
      );
    },
  };
}
