// Streets that lie on top of each other: finds pairs of ground edges whose ribbons (carriageway, or carriageway and sidewalks) overlap away from their junctions.
import { SpatialGrid } from '../../core/geo.js';
/** ribbons: [{ id, p: [[x, z]...] (without the parts inside junctions), hl, hr: half widths to the left and right }]. Left of the direction p[0] -> p[1] is (dz, -dx).
 *  only: optional Set of ids, pairs without one of them are skipped. pair(a, b): optional test of two ids. Returns [{ a, b, m: metres of overlap, deep, x, z }], worst first. */
export function clashes(ribbons, { only = null, slack = 0.25, min = 1.5, pair = null } = {}) {
  const G = new SpatialGrid(60),
    R = new Map();
  let W = 0;
  for (const r of ribbons) {
    R.set(r.id, r);
    W = Math.max(W, r.hl, r.hr);
    for (let i = 1; i < r.p.length; i++) {
      const a = r.p[i - 1],
        b = r.p[i],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 1e-6) continue;
      const h = Math.max(r.hl, r.hr),
        s = { id: r.id, a, b, l, ux: (b[0] - a[0]) / l, uz: (b[1] - a[1]) / l, hl: r.hl, hr: r.hr };
      G.insert(
        s,
        Math.min(a[0], b[0]) - h,
        Math.min(a[1], b[1]) - h,
        Math.max(a[0], b[0]) + h,
        Math.max(a[1], b[1]) + h,
      );
    }
  }
  const out = new Map();
  for (const r of ribbons) {
    if (only && !only.has(r.id)) continue;
    for (let i = 1; i < r.p.length; i++) {
      const a = r.p[i - 1],
        b = r.p[i],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 1e-6) continue;
      const h = Math.max(r.hl, r.hr),
        s = { a, b, l, ux: (b[0] - a[0]) / l, uz: (b[1] - a[1]) / l, hl: r.hl, hr: r.hr };
      G.query(
        Math.min(a[0], b[0]) - h,
        Math.min(a[1], b[1]) - h,
        Math.max(a[0], b[0]) + h,
        Math.max(a[1], b[1]) + h,
        (t) => {
          if (t.id === r.id || (only?.has(t.id) ? t.id < r.id : !only && t.id < r.id)) return;
          const o =
            overlap(s, t, slack) ||
            overlap(t, s, slack); /* a street that ends beside the axis of a wide road is only seen from its own side */
          if (!o || (pair && !pair(r.id, t.id))) return;
          const k = r.id < t.id ? r.id + '|' + t.id : t.id + '|' + r.id,
            q =
              out.get(k) ||
              out.set(k, { a: Math.min(r.id, t.id), b: Math.max(r.id, t.id), m: 0, deep: 0, x: 0, z: 0 }).get(k);
          q.m += o.m;
          if (o.deep > q.deep) {
            q.deep = o.deep;
            q.x = o.x;
            q.z = o.z;
          }
        },
      );
    }
  }
  return [...out.values()].filter((q) => q.m >= min).sort((p, q) => q.m * q.deep - p.m * p.deep || p.a - q.a);
}
/** Overlap of two straight ribbons: length measured along s, greatest depth and where. */
function overlap(s, t, slack) {
  const n = Math.max(1, Math.ceil(s.l / 2));
  let m = 0,
    deep = 0,
    x = 0,
    z = 0;
  // quick exit: both ends of t on one side of s, too far away
  const d0 = (t.a[0] - s.a[0]) * s.uz - (t.a[1] - s.a[1]) * s.ux,
    d1 = (t.b[0] - s.a[0]) * s.uz - (t.b[1] - s.a[1]) * s.ux,
    ht = Math.max(t.hl, t.hr);
  if (Math.min(d0, d1) > s.hl + ht || Math.max(d0, d1) < -s.hr - ht) return null;
  for (let k = 0; k < n; k++) {
    const u = ((k + 0.5) * s.l) / n,
      px = s.a[0] + s.ux * u,
      pz = s.a[1] + s.uz * u,
      ex = px - t.a[0],
      ez = pz - t.a[1],
      along = ex * t.ux + ez * t.uz;
    if (along < 0 || along > t.l) continue;
    const side = ex * t.uz - ez * t.ux /* > 0: the point lies left of t */,
      dist = Math.abs(side),
      cos = Math.abs(s.ux * t.ux + s.uz * t.uz);
    if (cos < 0.5) {
      if (dist < (side > 0 ? t.hl : t.hr) - slack) {
        m += s.l / n;
        if (deep < 3) {
          deep = 3;
          x = px;
          z = pz;
        }
      }
      continue;
    }
    const q = (t.a[0] + t.ux * along - px) * s.uz - (t.a[1] + t.uz * along - pz) * s.ux,
      d = (side > 0 ? t.hl : t.hr) + (q > 0 ? s.hl : s.hr) - dist - slack;
    if (d <= 0) continue;
    m += s.l / n;
    if (d > deep) {
      deep = d;
      x = px;
      z = pz;
    }
  }
  return m ? { m, deep, x, z } : null;
}
/** Polyline [[x, z]...] without `a` metres at the start and `b` at the end; null when nothing is left. */
export function cut(p, a, b) {
  let L = 0;
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push((L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])));
  if (L - a - b < 0.5) return null;
  const at = (d) => {
    let i = 1;
    while (i < p.length - 1 && s[i] < d) i++;
    const t = (d - s[i - 1]) / (s[i] - s[i - 1] || 1);
    return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t];
  };
  const o = [at(a)];
  for (let i = 1; i < p.length - 1; i++) if (s[i] > a + 0.01 && s[i] < L - b - 0.01) o.push(p[i]);
  o.push(at(L - b));
  return o;
}
