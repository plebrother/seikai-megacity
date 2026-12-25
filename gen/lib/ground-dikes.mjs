// Where the finished terrain must keep its height: dikes and flood walls. Used by stage 55.
import { HM } from '../../core/constants.js';
const n = HM.n,
  h = 24000;
/** Marks in DK the grid nodes that carry a dike or flood wall (more than 2.3 m above the water, within 48 m behind the flood plain). Returns near(x, z): is a marked node within about 40 m? */
export function dikes(rivers, T0, W, DK) {
  const C = 32,
    N = 1500,
    near = new Uint8Array(N * N),
    wall = (p) => p.cs === 'levee' || p.cs === 'wall' || p.cs === 'mouth';
  for (const r of rivers)
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1],
        b = r.pts[i];
      if (!wall(a) || !wall(b)) continue;
      const R = Math.max(a.w, b.w) / 2 + Math.max(a.flL, a.flR, b.flL, b.flR) + 48,
        dx = b.x - a.x,
        dz = b.z - a.z,
        l2 = dx * dx + dz * dz || 1;
      for (
        let j = Math.max(0, Math.ceil((Math.min(a.z, b.z) - R + h) / 10));
        j <= Math.min(n - 1, (Math.max(a.z, b.z) + R + h) / 10);
        j++
      )
        for (
          let q = Math.max(0, Math.ceil((Math.min(a.x, b.x) - R + h) / 10));
          q <= Math.min(n - 1, (Math.max(a.x, b.x) + R + h) / 10);
          q++
        ) {
          const k = j * n + q;
          if (W[k] || DK[k]) continue;
          const x = q * 10 - h - a.x,
            z = j * 10 - h - a.z,
            t = Math.max(0, Math.min(1, (x * dx + z * dz) / l2)),
            right = dx * z - dz * x > 0,
            e = Math.hypot(x - dx * t, z - dz * t) - (a.w + (b.w - a.w) * t) / 2,
            fl = right ? Math.max(a.flR, b.flR) : Math.max(a.flL, b.flL);
          if (
            (right ? a.bankR : a.bankL) === 'super' ||
            e < 2 ||
            e > fl + 48 ||
            T0[k] < a.level + (b.level - a.level) * t + 2.3
          )
            continue;
          DK[k] = 1;
          const u = Math.floor((q * 10) / C),
            v = Math.floor((j * 10) / C);
          for (let y = -1; y <= 1; y++)
            for (let w = -1; w <= 1; w++)
              near[Math.max(0, Math.min(N - 1, v + y)) * N + Math.max(0, Math.min(N - 1, u + w))] = 1;
        }
    }
  return (x, z) =>
    near[
      Math.max(0, Math.min(N - 1, Math.floor((z + h) / C))) * N + Math.max(0, Math.min(N - 1, Math.floor((x + h) / C)))
    ] === 1;
}
