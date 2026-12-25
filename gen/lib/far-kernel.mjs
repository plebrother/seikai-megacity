// Far boxes of a run of buildings (worker threads of stage 90): the fit to the mesh of lod 2 costs about a third of a millisecond per lot.
import { farArchetype } from '../../src/engine/build.js';
import { loadRegistry } from '../../src/buildings/index.js';
import { ZONE_LIST, unpackInfo } from '../../core/constants.js';
import { encSize, decSize, keepFar } from '../../core/farpack.js';
export const FAR_N = 12;
let reg;
export async function init() {
  reg = await loadRegistry();
}
/** Boxes of one house in the sizes the file can hold, the biggest first. Where a smaller box shares a wall plane or the height of the roof with a bigger one that it
 *  overlaps, it gets the next smaller size (or 0.4 m less height), so no two faces lie in one plane. */
export function apart(L) {
  const B = L.map(([x, z, w, d, y0, y1]) => ({
      x,
      z,
      w: encSize(w),
      d: encSize(d),
      y0,
      y1,
      v: w * d * (y1 - y0),
    })).sort((a, b) => b.v - a.v),
    size = (q) => [decSize(q.w), decSize(q.d)];
  for (let i = 1; i < B.length; i++)
    for (let t = 0, hit = true; hit && t < 5; t++) {
      hit = false;
      const q = B[i];
      for (let k = 0; k < i; k++) {
        const p = B[k],
          [w, d] = size(q),
          [W, D] = size(p),
          dx = q.x - p.x,
          dz = q.z - p.z,
          ox = (w + W) / 2 - Math.abs(dx),
          oz = (d + D) / 2 - Math.abs(dz);
        if (ox < 0.1 || oz < 0.1 || q.y0 >= p.y1 || p.y0 >= q.y1) continue;
        const near = (c, e) => Math.min(Math.abs(c + e), Math.abs(c - e)) < 0.12;
        if (near(dx, (w - W) / 2) && q.w > 4) {
          q.w--;
          hit = true;
        }
        if (near(dz, (d - D) / 2) && q.d > 4) {
          q.d--;
          hit = true;
        }
        if (Math.abs(q.y1 - p.y1) < 0.35 && q.y1 - q.y0 > 1) {
          q.y1 = p.y1 - 0.75;
          hit = true;
        }
      }
    }
  return B.map((q) => [q.x, q.z, ...size(q), q.y0, q.y1]);
}
/** [from, to) of the building table -> 12 numbers per box: x, z, y, h, yaw, w, d, colour, roof, fac, shape, importance. */
export function job([i0, i1], { F, U, names }) {
  const o9 = [];
  for (let i = i0; i < i1; i++) {
    const o = i * 9,
      a = reg.byId.get(names[U[i * 3]]),
      inf = unpackInfo(U[i * 3 + 2]),
      b = {
        w: F[o + 4],
        d: F[o + 5],
        h: F[o + 6],
        drop: F[o + 7],
        front: F[o + 8],
        floors: inf.floors,
        seed: U[i * 3 + 1],
        zone: ZONE_LIST[inf.zone].key,
        int: inf.intensity,
      };
    const f = a && farArchetype(a, b);
    if (!f) continue;
    const yaw = F[o + 3],
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    // small parts of low buildings are left out: nobody sees them from more than a kilometre away
    let L = f.boxes || [[0, 0, b.w, b.d, 0, b.h]];
    if (L.length > 1 && b.h < 32)
      L = keepFar(
        L.map((q) => q[2] * q[3] * (q[5] - q[4])),
        L.map((q) => Math.max(q[2], q[3])),
      ).map((k) => L[k]);
    if (L.length > 1) L = apart(L);
    for (const [bx, bz, w, d, y0, y1] of L)
      o9.push(
        F[o] + bx * c + bz * s,
        F[o + 2] - bx * s + bz * c,
        F[o + 1] + (y0 > 0 ? y0 : -b.drop),
        y1 - (y0 > 0 ? y0 : -b.drop),
        yaw,
        w,
        d,
        f.color >>> 0,
        f.roof >>> 0,
        f.fac & 7,
        f.shape | 0,
        (y1 - y0) * Math.sqrt(w * d),
      );
  }
  return Float64Array.from(o9);
}
