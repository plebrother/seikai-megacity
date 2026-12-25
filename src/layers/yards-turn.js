// Turning places at dead ends of streets that stop in the middle of a block (extras `yardturn`): a round of asphalt on the ground of the block, an island with a tree, bollards.
import { M } from '../../core/matids.js';
import { orient } from '../../core/geo.js';
import { half } from './parks-drape.js';
const TAU = Math.PI * 2;
/** Item: { x, z, r, a (direction out of the street), g: [ground triangles x, y, z ...] relative to x, z in cm }. */
export function turnings(t, lod, out) {
  for (const q of t.meta.yardturn || []) {
    if (!t.inCell(q.x, q.z)) continue;
    const n = lod ? 14 : 28,
      T = [];
    for (let i = 0; i < q.g.length; i += 9)
      T.push([0, 3, 6].map((k) => [q.x + q.g[i + k] / 100, q.g[i + k + 1] / 100, q.z + q.g[i + k + 2] / 100]));
    const at = (x, z) => {
      for (const [a, b, c] of T) {
        const d = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]),
          u = ((b[0] - x) * (c[2] - z) - (b[2] - z) * (c[0] - x)) / d,
          v = ((c[0] - x) * (a[2] - z) - (c[2] - z) * (a[0] - x)) / d;
        if (u > -1e-6 && v > -1e-6 && u + v < 1 + 1e-6) return u * a[1] + v * b[1] + (1 - u - v) * c[1];
      }
      return NaN;
    };
    const ring = (r) =>
        orient(
          Array.from({ length: n }, (_, i) => [q.x + Math.cos((i / n) * TAU) * r, q.z + Math.sin((i / n) * TAU) * r]),
        ),
      mb = out.mesh('ground'),
      lay = (P, up) => {
        for (const [a, b, c] of T) {
          const s = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
          if (Math.abs(s) < 1e-4) continue;
          let p = P;
          for (const [e, f] of s > 0
            ? [
                [a, b],
                [b, c],
                [c, a],
              ]
            : [
                [a, c],
                [c, b],
                [b, a],
              ])
            if (p.length > 2) p = half(p, -(f[2] - e[2]), f[0] - e[0], (f[2] - e[2]) * e[0] - (f[0] - e[0]) * e[2]);
          if (p.length < 3) continue;
          const Y = (x, z) => {
              const u = ((b[0] - x) * (c[2] - z) - (b[2] - z) * (c[0] - x)) / s,
                v = ((c[0] - x) * (a[2] - z) - (c[2] - z) * (a[0] - x)) / s;
              return u * a[1] + v * b[1] + (1 - u - v) * c[1];
            },
            id = p.map((e) => mb.v(e[0], Y(e[0], e[1]) + up, e[1], 0, 1, 0, e[0], e[1]));
          for (let i = 1; i + 1 < id.length; i++) mb.i3(id[0], id[i + 1], id[i]);
        }
      };
    mb.use(0x9aa1ab, M.ASPHALT);
    lay(ring(q.r), [0.035, 0.12, 0.42][lod]);
    if (lod === 2) continue;
    mb.use(0x8cc66e, M.GRASS);
    lay(ring(1.9), lod ? 0.3 : 0.16);
    if (lod) {
      out.inst('tree_round_s', q.x, (at(q.x, q.z) || 0) + 0.1, q.z, 0, 1, 1);
      continue;
    }
    const b = out.mesh('city');
    b.use(0xdde2e5, M.CONCRETE);
    for (let i = 0; i < 20; i++) {
      const P = (k, r) => {
          const a = (k / 20) * TAU,
            x = q.x + Math.cos(a) * r,
            z = q.z + Math.sin(a) * r;
          return [x, at(x, z), z];
        },
        a0 = P(i, 2.1),
        a1 = P(i + 1, 2.1),
        c0 = P(i, 1.86),
        c1 = P(i + 1, 1.86),
        u = (p, h) => [p[0], p[1] + h, p[2]];
      if (![a0, a1, c0, c1].every((p) => Number.isFinite(p[1]))) continue;
      b.quad(u(a1, 0), u(a0, 0), u(a0, 0.22), u(a1, 0.22));
      b.quad(u(a1, 0.22), u(a0, 0.22), u(c0, 0.22), u(c1, 0.22));
      b.quad(u(c0, 0.1), u(c1, 0.1), u(c1, 0.22), u(c0, 0.22));
    }
    const y = at(q.x, q.z);
    out.inst('tree_round_s', q.x, y + 0.1, q.z, 0, 1.05, 1);
    for (let i = 0; i < 11; i++) {
      const a = q.a - 1.9 + (i / 10) * 3.8,
        x = q.x + Math.sin(a) * (q.r + 0.3),
        z = q.z + Math.cos(a) * (q.r + 0.3),
        h = at(x, z);
      if (Number.isFinite(h)) out.inst('bollard', x, h, z, 0, 1, 0);
    }
  }
}
