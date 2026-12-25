// Space of the elevated walkways for all other layers: extras sky_clear of stage 70, boxes { cx, cz, yaw, w, d, y0, y1 } around decks with their roofs, stairs, lifts and columns.
// Used through footClear() of footbridges-geom.js, so that whatever keeps clear of footbridges keeps clear of the walkways as well. Pure numbers.
const CACHE = new WeakMap(),
  C = 16;
function index(all) {
  let G = CACHE.get(all);
  if (G) return G;
  G = new Map();
  CACHE.set(all, G);
  for (const b of all) {
    if (!Number.isFinite(b?.cx + b.cz + b.w + b.d + b.y0)) continue;
    const q = {
        x: b.cx,
        z: b.cz,
        w: b.w / 2,
        d: b.d / 2,
        y0: b.y0,
        y1: b.y1 ?? 1e9,
        s: Math.sin(b.yaw || 0),
        c: Math.cos(b.yaw || 0),
      },
      r = Math.hypot(q.w, q.d) + 9;
    for (let j = Math.floor((q.z - r) / C); j <= Math.floor((q.z + r) / C); j++)
      for (let i = Math.floor((q.x - r) / C); i <= Math.floor((q.x + r) / C); i++) {
        const k = i * 8192 + j;
        let l = G.get(k);
        if (!l) G.set(k, (l = []));
        l.push(q);
      }
  }
  return G;
}
/** Lowest underside of a walkway over (x, z) within r metres (at most 9), as a height; Infinity where the sky is free. base: things that end below it do not count. */
export function skyFloor(meta, x, z, r = 0, base = -1e9) {
  const all = meta?.sky_clear;
  if (!Array.isArray(all) || !all.length) return Infinity;
  let y = Infinity;
  for (const b of index(all).get(Math.floor(x / C) * 8192 + Math.floor(z / C)) || []) {
    if (b.y0 >= y || b.y1 < base) continue;
    const dx = x - b.x,
      dz = z - b.z;
    if (Math.abs(dx * b.s + dz * b.c) < b.d + r && Math.abs(dx * b.c - dz * b.s) < b.w + r) y = b.y0;
  }
  return y;
}
/** Highest top of the walkways over (x, z) that overlap the heights y0..y1, -Infinity where there is none. */
export function skyTop(meta, x, z, y0, y1, r = 0) {
  const all = meta?.sky_clear;
  let y = -Infinity;
  if (!Array.isArray(all) || !all.length) return y;
  for (const b of index(all).get(Math.floor(x / C) * 8192 + Math.floor(z / C)) || []) {
    if (b.y0 >= y1 || b.y1 <= y0 || b.y1 <= y) continue;
    const dx = x - b.x,
      dz = z - b.z;
    if (Math.abs(dx * b.s + dz * b.c) < b.d + r && Math.abs(dx * b.c - dz * b.s) < b.w + r) y = b.y1;
  }
  return y;
}
/** Largest scale up to s at which a tree of height h and crown radius r (at scale 1) with its foot on (x, y, z) stays out of the walkways, 0 = no room. */
export function skyFit(meta, x, z, y, h, r, s) {
  const all = meta?.sky_clear;
  if (!Array.isArray(all) || !all.length) return s;
  for (const b of index(all).get(Math.floor(x / C) * 8192 + Math.floor(z / C)) || []) {
    if (y > b.y1 || y + h * s < b.y0) continue;
    const dx = x - b.x,
      dz = z - b.z,
      u = Math.abs(dx * b.s + dz * b.c) - b.d,
      v = Math.abs(dx * b.c - dz * b.s) - b.w,
      d = u > 0 && v > 0 ? Math.hypot(u, v) : Math.max(u, v, 0);
    if (d >= r * s) continue;
    s = Math.max(d / r, (b.y0 - y) / h);
    if (s < 0.42) return 0;
  }
  return s;
}
/** Do the vertices of mesh builder mb from number n on (they are relative to ox, oz) reach into a walkway? */
export function skyHit(meta, mb, n, ox, oz) {
  if (!meta?.sky_clear?.length) return false;
  for (let i = n; i < mb.nv; i++)
    if (skyClear(meta, mb.pos[i * 3] + ox, mb.pos[i * 3 + 2] + oz, mb.pos[i * 3 + 1])) return true;
  return false;
}
/** Does something at (x, z) with radius r and its top at height `top` reach into a walkway? */
export const skyClear = (meta, x, z, top, r = 0) => top > skyFloor(meta, x, z, r);
