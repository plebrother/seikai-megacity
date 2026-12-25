// Moves the end of a street to another place without a hook at its end.
import { polyLen, dist2, pointAt } from '../../core/geo.js';
/** The start of the line p [[x, z], ...] goes to (x, z). The street swings over a stretch two and a half times as long as the way of its end, and still arrives in its old direction. The other end stays. */
export function moveStart(p, x, z) {
  const dx = x - p[0][0],
    dz = z - p[0][1],
    D = Math.hypot(dx, dz),
    L = polyLen(p),
    last = p[p.length - 1],
    short = (q) => {
      while (q.length > 2 && dist2(q[1], [x, z]) < 9) q.splice(1, 1);
      q[0] = [x, z];
      return q;
    };
  if (D < 4) return short(p.slice());
  if (L < D * 1.3 + 4) return [[x, z], last];
  const R = Math.min(L, Math.max(24, D * 2.6)),
    soft = R > D * 2.2,
    n = Math.max(2, Math.ceil(R / 5)),
    o = [];
  for (let i = 0; i <= n; i++) {
    const s = (R * i) / n,
      u = 1 - i / n,
      f = soft ? u * u * (3 - 2 * u) : u,
      q = pointAt(p, s);
    if (i && s < 8 && i < n) continue;
    o.push([q.x + dx * f, q.z + dz * f]);
  }
  o[0] = [x, z];
  if (R >= L - 0.01) o[o.length - 1] = last.slice();
  else {
    let s = 0;
    for (let i = 1; i < p.length; i++) {
      s += dist2(p[i - 1], p[i]);
      if (s > R + 2 || (i === p.length - 1 && s > R)) o.push(p[i].slice());
    }
  }
  return o;
}
