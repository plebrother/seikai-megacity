// Open spaces, landmark pads and yards that roads have to go around. Pure function of the master plan.
import * as P from '../../plan/masterplan.js';
import { inPoly, closestOnLine } from '../../core/geo.js';
/** Open spaces and landmark pads that streets have to go around: oriented rectangles { id, kind, x, z, yaw, w, d }. A park may have a free outline: then
 *  `poly` [[x, z]...] is its true border and the rectangle encloses it. */
export function obstacles() {
  const o = [];
  for (const l of P.LANDMARKS) {
    if (['sakaya_crossing', 'rainbow_bridge'].includes(l.id)) continue;
    const m = l.id === 'clock_street' ? 8 : 0;
    /* its lanes keep half their width away */ o.push({
      id: l.id,
      kind: 'landmark',
      x: l.x,
      z: l.z,
      yaw: l.yaw,
      w: l.w + m,
      d: l.d + m,
    });
  }
  for (const p of P.PARKS)
    o.push({
      id: p.id,
      kind: 'park',
      x: p.cx,
      z: p.cz,
      yaw: p.yaw,
      w: p.w,
      d: p.d,
      ...(p.poly ? { poly: p.poly } : {}),
    });
  const m = P.LAKES.filter((l) => l.ring)
    .map((l) => l.ring)
    .sort((a, b) => b.rx * b.rz - a.rx * a.rz)[0];
  if (m) o.push({ id: 'moat', kind: 'park', x: m.cx, z: m.cz, yaw: 0, w: 2 * m.rx + m.w, d: 2 * m.rz + m.w });
  for (const l of P.LAKES) if (l.cx) o.push({ id: l.id, kind: 'lake', x: l.cx, z: l.cz, yaw: l.yaw, w: l.w, d: l.d });
  for (const y of P.RAILYARDS) o.push({ id: y.id, kind: 'yard', x: y.x, z: y.z, yaw: y.yaw, w: y.w, d: y.d });
  return o;
}
/** Is (x,z) inside the obstacle o enlarged by m metres? */
export const inBox = (o, x, z, m = 0) => {
  const c = Math.cos(o.yaw),
    s = Math.sin(o.yaw),
    dx = x - o.x,
    dz = z - o.z;
  return (
    Math.abs(dx * c - dz * s) < o.w / 2 + m &&
    Math.abs(dx * s + dz * c) < o.d / 2 + m &&
    (!o.poly || inPoly(o.poly, x, z) || (m > 0 && closestOnLine([...o.poly, o.poly[0]], x, z).d < m))
  );
};
