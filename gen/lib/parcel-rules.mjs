// Rules of stage 60 that look past one lot: which quarter a lot really lies in, what may stand beside homes, how high a house may be at a lane, and which types a row has had already. Used by parcel-kernel.mjs.
import { ZONE_LIST, BFLAG } from '../../core/constants.js';
const set = (s) => new Set(s.split(' '));
/** Homes that noise and danger keep away from, and the distances in metres (verify/checks/zoning.mjs measures the same). */
export const QUIET = set('HILLSIDE RES_LOW RES_MID SUBURB HERITAGE DANCHI RES_HIGH'),
  HEAVY = { tanks: 150, bulk: 100, containers: 80 };
/** Quarters without towers, and those where the road plane is judged. */
export const FLAT = set('RES_LOW SUBURB HERITAGE OLDTOWN FARM'),
  CALM = set('RES_LOW SUBURB RES_MID HILLSIDE OLDTOWN');
const LOW = set('RES_LOW SUBURB HILLSIDE HERITAGE'),
  TOWNLESS = set('INDUSTRIAL PORT'),
  INNER_TOWN = set('CBD COMMERCIAL VERTICAL MIXED RES_HIGH WATERFRONT RES_MID OLDTOWN');
/** Zones a lot belongs to: that of its block, and that of the raster where it is the same for 60 m around. zo: raster. */
export function places(zo, zone, x, z) {
  const k = zo.at(x, z),
    key = ZONE_LIST[k].key;
  return key !== zone &&
    [
      [60, 0],
      [-60, 0],
      [0, 60],
      [0, -60],
    ].every(([p, q]) => zo.at(x + p, z + q) === k)
    ? [zone, key]
    : [zone];
}
/** Zone whose houses are built on a lot: works in a quarter of homes become shops and halls of a small town, homes among works the workshop houses of an old town, farmyards in the town what the town has. */
export function own(zone, at) {
  if (TOWNLESS.has(zone) && at.some((z) => QUIET.has(z))) return 'MIXED';
  if (LOW.has(zone) && at.some((z) => TOWNLESS.has(z))) return 'OLDTOWN';
  if (LOW.has(zone) && at.some((z) => z === 'CBD' || z === 'VERTICAL')) return 'MIXED';
  if (zone === 'FARM') {
    const t = at.find((z) => INNER_TOWN.has(z));
    if (t) return t;
  }
  return zone;
}
/** Is there a quiet home nearer than the distance a yard has to keep? */
export function nearHomes(zo, use, x, z) {
  const r = HEAVY[use] + 45;
  for (let a = -r; a <= r; a += 20)
    for (let b = -r; b <= r; b += 20)
      if (a * a + b * b <= r * r && QUIET.has(ZONE_LIST[zo.at(x + a, z + b)].key)) return true;
  return false;
}
/** Highest house at a lane: 1.25 times the way from its back to the other side of the street, as the road plane of the law with the setback of a slim house. */
export const laneCap = (l, at) =>
  l.side && !(l.flags & BFLAG.INNER) && at.some((z) => CALM.has(z)) ? 1.25 * (l.side.W + 3 + l.d) + 1.8 : 1e9;
/** Types that would make three alike in a row or a row A B A B. next(n, dir): the house beside n on its left (-1) or right (1), so far built, or null. l: the lot as { x, z, yaw, w, d }. */
export function rhythm(l, next, out) {
  const L1 = next(l, -1),
    R1 = next(l, 1),
    L2 = L1 && next(L1, -1),
    R2 = R1 && next(R1, 1),
    id = (n) => n?.a.id;
  if (L1 && L2 && id(L1) === id(L2)) out.add(id(L1));
  if (R1 && R2 && id(R1) === id(R2)) out.add(id(R1));
  if (L1 && R1 && id(L1) === id(R1)) out.add(id(L1));
  if (L2) {
    const L3 = next(L2, -1);
    if (L3 && id(L3) === id(L1)) out.add(id(L2));
  }
  if (R2) {
    const R3 = next(R2, 1);
    if (R3 && id(R3) === id(R1)) out.add(id(R2));
  }
  if (L1 && R1) {
    if (L2 && id(L1) === id(R1)) out.add(id(L2));
    if (R2 && id(L1) === id(R1)) out.add(id(R2));
  }
  return out;
}
/** How a district likes its walls: 0 no preference, 1 warm (cream, brick), 2 cool (white, blue grey). */
export const tone = (dist) => (((dist * 2654435761) >>> 0) >>> 9) % 3;
export const inTone = (t, c) => {
  const d = (c >> 16) - (c & 255);
  return t === 1 ? d > 14 : t === 2 ? d < 10 : true;
};
