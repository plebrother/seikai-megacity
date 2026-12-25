// Water and reserved land as polygons, for clipping superblocks and lots. Pure functions of rivers.json and the obstacles.
import { offsetLine, bbox, signedArea, lotCorners, dist2, area } from '../../core/geo.js';
import { insetParts, unite } from '../../core/polybool.js';
import { obstacles } from './corridors.mjs';
const pos = (p) => (signedArea(p) < 0 ? p.slice().reverse() : p),
  neg = (p) => pos(p).slice().reverse();
/** Strip kept free on each side of the water line, by kind (metres), for streets. Rivers, streams and canals carry their own margins per point, mgL and mgR
 *  (outside the toe of the dike, behind wall and path, beside the concrete of a trench): `river` only says how much more than 12 m, that is than lots, is wanted. */
export const MARGIN = { river: 16, canal: 5, stream: 5, sea: 14, lake: 12 };
/** Loops of wide water that no minor street crosses: sea, rivers with their dikes, lakes, moats. Pass them with one set number to core/polybool `region`; islands,
 *  castle grounds and earth bridges are negative loops. Each: { pts, kind, id, b (bbox) }. */
export function wideWater(rv, m = MARGIN) {
  const out = [],
    put = (pts, kind, id) => out.push({ pts, kind, id, b: bbox(pts) }),
    c = offsetLine(rv.coast, m.sea);
  put(pos([...c, [c[c.length - 1][0], 40000], [c[0][0], 40000]]), 'sea', 'sea');
  for (const q of rv.islands || []) for (const p of insetParts(pos(q.poly), m.sea)) put(neg(p.poly), 'sea', q.id);
  for (const r of rv.rivers) if (r.kind === 'river') strips(r, m.river - 12, (p) => put(p, 'river', r.id));
  for (const l of rv.lakes) {
    put(grow(pos(l.poly), m.lake), 'lake', l.id);
    for (const h of l.holes || []) for (const p of insetParts(pos(h), m.lake, 400)) put(neg(p.poly), 'lake', l.id);
    for (const k of l.causeways || []) put(neg(lotCorners(k.x, k.z, k.yaw, k.w, k.len + 2 * m.lake)), 'lake', l.id);
  }
  return out;
}
/** Convex outline of a few points, positive signed area. */
function hull(p) {
  const s = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    half = (l) => {
      const h = [];
      for (const q of l) {
        while (
          h.length > 1 &&
          (h[h.length - 1][0] - h[h.length - 2][0]) * (q[1] - h[h.length - 1][1]) -
            (h[h.length - 1][1] - h[h.length - 2][1]) * (q[0] - h[h.length - 1][0]) <=
            0
        )
          h.pop();
        h.push(q);
      }
      h.pop();
      return h;
    };
  return pos([...half(s), ...half(s.reverse())]);
}
/** Outline moved outwards by d metres (all parts of it that stay land inside are closed up). */
const grow = (p, d) =>
  unite([
    p,
    ...p.map((a, i) => {
      const b = p[(i + 1) % p.length],
        l = dist2(a, b) || 1,
        x = ((b[0] - a[0]) / l) * d,
        z = ((b[1] - a[1]) / l) * d,
        u = 0.4;
      return [
        [a[0] - x * u + z, a[1] - z * u - x],
        [b[0] + x * u + z, b[1] + z * u - x],
        [b[0] + x * u - z, b[1] + z * u + x],
        [a[0] - x * u - z, a[1] - z * u + x],
      ];
    }),
  ]).reduce((a, q) => (area(q.poly) > area(a) ? q.poly : a), []);
/** Short convex pieces along a river: their union is right in every bend, also where the margin is wider than the bend. */
function strips(r, more, put) {
  const p = r.pts,
    n = p.length,
    side = (i) => {
      const a = p[Math.max(0, i - 1)],
        b = p[Math.min(n - 1, i + 1)],
        l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      return [1, -1].map((k) => {
        const h = (p[i].w / 2 + more + ((k > 0 ? p[i].mgL : p[i].mgR) ?? 10)) * k;
        return [p[i].x + ((b.z - a.z) / l) * h, p[i].z - ((b.x - a.x) / l) * h];
      });
    },
    E = p.map((_, i) => side(i));
  for (let i = 0; i < n - 1;) {
    let j = i + 1;
    while (j < n - 1 && Math.hypot(p[j + 1].x - p[i].x, p[j + 1].z - p[i].z) < 80) j++;
    if (!(p[i].lake && p[j].lake)) put(hull(E.slice(i, j + 1).flat()));
    i = j;
  }
}
/** Canals and streams: narrow water that streets run along and cross on bridges, one entry per stretch with the same banks. [{ id, kind, pts: [[x, z]..], w: [width per point,
 *  with the strip that lots leave free], half (largest half width + margin) }] */
export function narrowWater(rv) {
  const out = [];
  for (const r of rv.rivers) {
    if (r.kind === 'river' || r.arm) continue;
    const p = r.pts,
      mg = (q) => Math.min(q.mgL ?? 5, q.mgR ?? 5);
    for (let a = 0; a < p.length - 1;) {
      let b = a + 1;
      while (b < p.length - 1 && p[b].cs === p[a].cs) b++;
      const q = p.slice(a, b + 1);
      if (!p[a].lake)
        out.push({
          id: r.id,
          kind: r.kind,
          pts: q.map((v) => [v.x, v.z]),
          w: q.map((v) => v.w + 2 * Math.min(mg(v), mg(p[a])) - 2.4),
          half: Math.max(...q.map((v) => v.w / 2 + Math.min(mg(v), mg(p[a])))),
        });
      a = b;
    }
  }
  return out;
}
/** Land that streets go around: { pts, kind: 'park' | 'landmark' | 'yard', id, b }. */
export const reserved = (grow = 0) =>
  obstacles()
    .filter((o) => o.kind !== 'lake')
    .map((o) => {
      const pts = o.poly ? pos(o.poly) : pos(lotCorners(o.x, o.z, o.yaw, o.w + 2 * grow, o.d + 2 * grow));
      return { pts, kind: o.kind, id: o.id, b: bbox(pts) };
    });
export const touches = (a, b, m = 0) => a.x0 - m <= b.x1 && a.x1 + m >= b.x0 && a.z0 - m <= b.z1 && a.z1 + m >= b.z0;
