// Shapes of footbridges and underpasses shared by the generator (gen/stages/72-footbridges.mjs), the layer and the test. Pure numbers, no drawing.
//
// RECORD t.meta.footbridges (all plan coordinates in metres relative to x, z; heights absolute):
//   { x, z, id, k: 'road' | 'ring' | 'cross' | 'land' | 'rail' | 'water' | 'cut', ds: design (DESIGNS), y: walking surface, t: depth to the underside, c: clear height below, zn: zone id,
//     int: 0..1, nm: name, sd: seed, o: outline of the deck [[x, z]...] (positive area), h?: holes (negative), sp: clear spans [[ax, az, bx, bz, w, over]...] (over 1 = traffic below),
//     st: stairs [[x, z, dx, dz, w, foot height, bits]...] (middle of the top edge, direction down; bits 1 = groove for bicycles, 2 = roof, 4 = paved foot on open ground),
//     co: columns [[x, z, ground, half width of the head, ux, uz]...], li: lifts [[x, z, dx, dz, w, d, ground]...] (dx, dz from the deck outwards), sr: spiral ramps [[x, z, dx, dz, side, w, r, ground]...]
//     (start point, heading, 1 = turns left), fr: folded ramps [[x, z, dx, dz, sx, sz, length, w, pitch, ground]...], net: 1 = safety nets, p: axis for walkers [[x, y, z]...] in world coordinates, w }
//   k 'under': { x, z, id, k, ux, uz (unit axis along the road; v = left of it), f: floor, ce: ceiling, rm: rooms [[u0, v0, u1, v1]...], en: entrances [[u0, u1, v0, v1, ground]...] (stairs climb from u0 to u1, all in u, v), nm, zn, int, sd }
import { skyClear } from './skywalks-clear.js';
export const DESIGNS = ['girder', 'concrete', 'arch', 'truss', 'cable', 'red', 'glass', 'cover', 'pony'];
export const RISE = 0.15,
  TREAD = 0.3,
  LAND = 1.2,
  MAX = 20,
  SLOPE = 1 / 12;
/** Steps of a stair of height H: { n, r (riser), run, parts: [[z0, y0, z1, y1, risers]...] } with y measured down from the top; risers 0 = landing. */
export function flights(H) {
  const n = Math.max(1, Math.round(H / RISE), Math.ceil(H / 0.164)),
    r = H / n,
    k = Math.ceil(n / MAX),
    parts = [];
  let z = 0,
    y = 0,
    left = n;
  for (let i = 0; i < k; i++) {
    const m = Math.round(left / (k - i));
    left -= m;
    parts.push([z, y, z + (m - 1) * TREAD, y + m * r, m]);
    z += (m - 1) * TREAD;
    y += m * r;
    if (i < k - 1) {
      parts.push([z, y, z + LAND, y, 0]);
      z += LAND;
    }
  }
  return { n, r, run: z, parts };
}
/** How far below the top the walking line is at distance z from the top edge. */
export function dropAt(F, z) {
  let d = 0;
  for (const [z0, y0, z1, y1, m] of F.parts) {
    if (z < z0) break;
    d = m ? Math.min(y1, y0 + (Math.floor((z - z0) / TREAD + 1e-6) + 1) * F.r) : y0;
  }
  return d;
}
/** Folded ramp as plates: [[x0, z0, y0, x1, z1, y1, w, kind]...], kind 0 = slope, 1 = landing (its axis runs across the legs). f: entry of `fr`, Y: deck height. */
export function foldPlates([x, z, dx, dz, sx, sz, a, w, pitch, yg], Y) {
  const H = Y - yg,
    n = foldLegs(H, a),
    o = [],
    first = a + 2.2,
    L = Array.from({ length: n }, (_, i) => (i === 0 ? first : a)),
    sum = L.reduce((s, v) => s + v, 0);
  let u = 0,
    y = Y;
  for (let i = 0; i < n; i++) {
    const dir = i % 2 ? -1 : 1,
      u1 = u + dir * L[i],
      y1 = y - (H * L[i]) / sum,
      c = i * pitch;
    o.push([x + dx * u + sx * c, z + dz * u + sz * c, y, x + dx * u1 + sx * c, z + dz * u1 + sz * c, y1, w, 0]);
    if (i < n - 1) {
      const m = u1 + dir * (w / 2),
        c0 = c - w / 2,
        c1 = c + pitch + w / 2;
      o.push([x + dx * m + sx * c0, z + dz * m + sz * c0, y1, x + dx * m + sx * c1, z + dz * m + sz * c1, y1, w, 1]);
    }
    u = u1;
    y = y1;
  }
  return o;
}
export const foldLegs = (H, a) => Math.max(1, Math.ceil((H / SLOPE - 2.2) / a - 0.02));
/** Spiral ramp: centre, start angle and total angle. Points: centre + r * (cos, sin)(a0 + s * i). */
export function spiral([x, z, dx, dz, side, w, r, yg], Y) {
  const cx = x + dz * side * r,
    cz = z - dx * side * r,
    a0 = Math.atan2(z - cz, x - cx),
    A = (Y - yg) / SLOPE / r;
  return {
    cx,
    cz,
    a0,
    turn: -side,
    A,
    r,
    w,
    yg,
    at: (q) => {
      const a = a0 - side * A * q;
      return [cx + Math.cos(a) * r, Y + (yg - Y) * q, cz + Math.sin(a) * r, Math.cos(a), Math.sin(a)];
    },
  };
}
/** Outline moved inwards by d (corner by corner, works for holes as well: interior of the deck on the left in x, z). */
export function insetRing(p, d) {
  const n = p.length,
    o = [];
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 1) % n],
      b = p[i],
      c = p[(i + 1) % n],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      m = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1,
      n1 = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l],
      n2 = [-(c[1] - b[1]) / m, (c[0] - b[0]) / m],
      x = n1[0] + n2[0],
      z = n1[1] + n2[1],
      q = Math.max(0.35, (x * x + z * z) / 2);
    o.push([b[0] + (x * d) / q, b[1] + (z * d) / q]);
  }
  return o;
}
/** Openings of the railing: for every outline edge the intervals [t0, t1] (0..1) where a stair, ramp or lift joins. */
export function gates(rec) {
  const G = [];
  for (const [x, z, dx, dz, w] of rec.st || []) G.push([x, z, dx, dz, w]);
  for (const [x, z, dx, dz, w] of rec.li || []) G.push([x, z, dx, dz, Math.min(1.5, w - 0.3)]);
  for (const [x, z, dx, dz, , w] of rec.sr || []) G.push([x, z, dx, dz, w]);
  for (const [x, z, dx, dz, , , , w] of rec.fr || []) G.push([x, z, dx, dz, w]);
  return [rec.o, ...(rec.h || [])].map((p) =>
    p.map((a, i) => {
      const b = p[(i + 1) % p.length],
        ex = b[0] - a[0],
        ez = b[1] - a[1],
        l = Math.hypot(ex, ez) || 1,
        o = [];
      for (const [x, z, dx, dz, w] of G) {
        if (Math.abs((dx * ex + dz * ez) / l) > 0.12) continue;
        const s = ((x - a[0]) * ex + (z - a[1]) * ez) / l,
          d = Math.abs((x - a[0]) * ez - (z - a[1]) * ex) / l;
        if (d < 0.12 && s > -0.1 && s < l + 0.1) o.push([Math.max(0, (s - w / 2) / l), Math.min(1, (s + w / 2) / l)]);
      }
      return o.sort((q, r) => q[0] - r[0]);
    }),
  );
}

const CLEAR_CACHE = new WeakMap();
/** For other layers: does something at (x, z) with radius r and its top at height `top` reach into the space of a footbridge or underpass (extras foot_clear) or of an elevated walkway (sky_clear)? */
export function footClear(meta, x, z, top, r = 0) {
  if (skyClear(meta, x, z, top, r)) return true;
  const all = meta?.foot_clear;
  if (!Array.isArray(all) || !all.length) return false;
  let L = CLEAR_CACHE.get(all);
  if (!L) CLEAR_CACHE.set(all, (L = all.map((b) => ({ ...b, s: Math.sin(b.yaw), c: Math.cos(b.yaw) }))));
  return L.some((b) => {
    const dx = x - b.x,
      dz = z - b.z;
    return top > b.y && Math.abs(dx * b.s + dz * b.c) < b.d / 2 + r && Math.abs(dx * b.c - dz * b.s) < b.w / 2 + r;
  });
}
