// Ground between the lots: one closed surface per block (extras `ground`, made by gen stage 55 / 60), triangulated exactly like in the generator.
// Its border runs along the outer line of the sidewalks; a skirt closes the small step down to roads without sidewalk and to quays.
import { ZONES as Z } from '../../core/constants.js';
import { M } from '../../core/matids.js';
import { openGround } from '../../core/ground.js';
/** Kinds: 0 pale paving, 1 asphalt yard, 2 industrial concrete, 3 earth and gravel, 4 lawn, 5 planted, 6 traffic island, 7 neighbourhood park, 8 below a viaduct. */
export const GROUND = [
  { hex: [0xdcdcd8, 0xd6d9dc, 0xe0dcd4], mat: M.PAVING },
  { hex: [0xb9bec6, 0xb3b9c2, 0xc0c2c6], mat: M.ASPHALT },
  { hex: [0xc6cad0, 0xbfc4cb, 0xcbccca], mat: M.CONCRETE },
  { hex: [0xc9bfa9, 0xc2b8a4, 0xcfc6b2], mat: M.GRAVEL },
  { hex: [0x9fcb74, 0x96c46e, 0xa8cf7c], mat: M.GRASS },
  { hex: [0x8bbd66, 0x93c26c, 0x84b662], mat: M.GRASS },
  { hex: [0xc9ced4, 0xa9cb80, 0xc4c9cf], mat: M.CONCRETE },
  { hex: [0xd8c9a4, 0xa4cd79, 0xd2c39e], mat: M.GRAVEL },
  { hex: [0xb4b9c0, 0xafb5bd, 0xbabdc2], mat: M.CONCRETE },
];
export default {
  lods: [0, 1, 2],
  build(t, lod, out) {
    const mb = out.mesh('ground');
    for (const it of t.meta.ground || []) {
      if (!t.inCell(it.x, it.z)) continue;
      const { P, Y, T } = openGround(it),
        k = GROUND[it.k] || GROUND[1],
        v = Math.abs((it.x * 7 + it.z * 13) | 0) % 3;
      mb.use(k.hex[v], it.k === 6 && v === 1 ? M.GRASS : it.k === 7 && v === 1 ? M.GRASS : k.mat);
      const id = P.map((p, i) => mb.v(p[0], Y[i], p[1], 0, 1, 0, p[0], p[1]));
      for (let i = 0; i < T.length; i += 3) mb.i3(id[T[i]], id[T[i + 2]], id[T[i + 1]]);
      if (lod < 2) {
        // the skirt leans 12 cm inwards: the back wall of the sidewalk stands on the same line and must not share its plane
        mb.use(0xc3c7cc, M.CONCRETE);
        const n = P.length,
          foot = P.map((p, i) => {
            const a = P[(i + n - 1) % n],
              b = P[(i + 1) % n],
              q = (u, v) => {
                const l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1;
                return [-(v[1] - u[1]) / l, (v[0] - u[0]) / l];
              },
              s = q(a, p),
              e = q(p, b),
              x = s[0] + e[0],
              z = s[1] + e[1],
              l = Math.hypot(x, z),
              v = l < 0.35 ? s : [x / l, z / l];
            return [p[0] + v[0] * 0.12, Y[i] - 0.5, p[1] + v[1] * 0.12];
          });
        for (let i = 0; i < n; i++) {
          const a = P[i],
            j = (i + 1) % n,
            b = P[j];
          if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 0.01) continue;
          mb.quad(foot[j], foot[i], [a[0], Y[i], a[1]], [b[0], Y[j], b[1]]);
        }
      }
      if (lod === 0)
        for (let i = 0; i < T.length; i += 3) out.walk([T[i], T[i + 2], T[i + 1]].map((q) => [P[q][0], Y[q], P[q][1]]));
    }
    void Z;
  },
};
