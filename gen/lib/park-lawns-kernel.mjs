// Worker side of park-lawns.mjs: the free parts of one block. Job: { R ring [x, z, y, edge], holes, lots, shapes, paved, need } -> [{ q outline, e street edge behind each side }]
import { bbox, inPoly, lotCorners } from '../../core/geo.js';
import { subtract } from '../../core/polybool.js';
/** Distance to an outline; gives up below lo. */
export const sd = (R, x, z, lo = 0) => {
  let d = 1e9;
  for (let i = 0; i < R.length; i++) {
    const a = R[i],
      b = R[(i + 1) % R.length],
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1e-9)));
    d = Math.min(d, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
    if (d < lo) return d;
  }
  return d;
};
export function job({ R, holes, lots, shapes, need }) {
  let parts;
  const all = [R, ...holes],
    out = [];
  try {
    parts = subtract([R], [...holes, ...lots.map((l) => lotCorners(l[0], l[1], l[2], l[3] + 9, l[4] + 9)), ...shapes], {
      minArea: 900,
      minHole: 1,
    });
  } catch {
    return out;
  }
  const edge = (x, z) => {
    let m = 0.12,
      id = -1;
    for (const q of all)
      for (let i = 0; i < q.length; i++) {
        const u = q[i],
          v = q[(i + 1) % q.length],
          dx = v[0] - u[0],
          dz = v[1] - u[1],
          t = Math.max(0, Math.min(1, ((x - u[0]) * dx + (z - u[1]) * dz) / (dx * dx + dz * dz || 1e-9))),
          d = Math.hypot(x - u[0] - dx * t, z - u[1] - dz * t);
        if (d < m) {
          m = d;
          id = u[3];
        }
      }
    return id;
  };
  for (const { poly: q } of parts) {
    if (q.length < 3 || q.length > 260) continue;
    const c = bbox(q);
    let m = 0;
    for (let x = c.x0 + 4; x < c.x1; x += 7)
      for (let z = c.z0 + 4; z < c.z1; z += 7) {
        const lo = Math.max(m, 9),
          d = sd(q, x, z, lo);
        if (d <= lo || !inPoly(q, x, z)) continue;
        m = d;
      }
    if (m < need) continue;
    const e = q.map((p, i) => {
      const w = q[(i + 1) % q.length];
      return edge((p[0] + w[0]) / 2, (p[1] + w[1]) / 2);
    });
    if (q.some((p, i) => e[i] >= 0 && Math.hypot(q[(i + 1) % q.length][0] - p[0], q[(i + 1) % q.length][1] - p[1]) > 4))
      out.push({ q, e });
  }
  return out;
}
