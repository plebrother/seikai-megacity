// Life on the retaining walls of lots that lie above their street or above the slope: weep pipes with a streak under them and plants that hang down from the garden.
//   lotLife(b, mb, lod, o) = lotBase() of the kit and wallLife() on it;   wallLife(mb, b, result of lotBase, lod) draws only on lod 0, on the front between the stairs, on both sides and at the back, with a random stream of its own.
import { onWall, ivy, lotBase } from '../../core/buildkit.js';
import { M } from '../../core/matids.js';
import { Rng, hashN } from '../../core/rng.js';
const GREEN = [0x8cc66e, 0x7fbf63, 0x9ccf74, 0x6fb45c],
  BLOOM = [0xf2a9c0, 0xc9b0ea, 0xf0c25a];
export function wallLife(mb, b, base, lod, { sides = true, dense = 1 } = {}) {
  const drop = b.drop || 0,
    F = Math.min(0, b.front || 0),
    X = b.w / 2,
    Z = b.d / 2;
  if (lod || drop < 1.3) return;
  const r = new Rng(hashN(b.seed >>> 0, 4711));
  const big = b.w * b.d > 900,
    huge = b.w * b.d > 1300;
  let left = huge ? 0 : big ? 2 : 4,
    pipes = huge ? 4 : 10; // at most so many plants and pipes on the front, fewer on every other wall
  /** One stretch of wall (frame of onWall: x along, z out), visible from y0 to 0. */
  const run = (x0, z0, x1, z1, H) => {
    if (H < 1.1) return;
    onWall(mb, x0, z0, x1, z1, (L) => {
      if (L < 1.4) return;
      const own = [],
        plants = Math.round((L / 5.5) * dense * r.f(0.5, 1.5));
      let u = 0.35 + r.f(0, 2.4);
      for (let i = 0; i < plants && left > 0 && u < L - 1.2; i++) {
        const w = Math.min(r.f(1, 3.2), L - 0.3 - u);
        if (w < 0.8) break;
        const h = Math.min(H * 0.8, r.f(0.6, 1.9)),
          bloom = r.chance(0.22);
        ivy(mb, u, u + w, -0.03 - h, -0.03, 0.045, { hang: true, hex: bloom ? r.pick(BLOOM) : r.pick(GREEN) }, r, 0);
        left--;
        own.push([u - 0.2, u + w + 0.2, h]);
        u += w + r.f(1.2, 5);
      }
      const step = r.f(1.9, 2.5),
        rows = H > 2.7 ? [0.42, 1.95] : [0.42];
      for (const [k, up] of rows.entries())
        for (let x = step * (k ? 1 : 0.5); x < L - 0.3 && pipes > 0; x += step) {
          const y = -H + up;
          if (own.some((o) => x > o[0] && x < o[1] && y > -o[2] - 0.3)) continue;
          pipes--;
          mb.use(0x7f8b99, M.PLAIN).box(x - 0.045, y, 0, x + 0.045, y + 0.09, 0.06, 'xXyYZ');
          if (r.chance(0.7)) {
            const l = Math.min(up - 0.06, r.f(0.25, 0.8)),
              q = 0.05 + r.f(0, 0.05);
            mb.use(0xa3adb8, M.CONCRETE).quad(
              [x - q, y - l, 0.024],
              [x + q, y - l, 0.024],
              [x + 0.04, y - 0.005, 0.024],
              [x - 0.04, y - 0.005, 0.024],
            );
          }
        }
    });
  };
  let x = -X + 0.12;
  const S = (base?.stairs || []).slice().sort((p, q) => p.x0 - q.x0);
  for (const g of S) {
    if (F < -1) run(x, Z, g.x0 - 0.06, Z, -F);
    x = g.x1 + 0.06;
  }
  if (F < -1) run(x, Z, X - 0.12, Z, -F);
  if (sides)
    for (const s of [1, -1, 0]) {
      left = big ? (s && !huge ? 1 : 0) : 2;
      pipes = huge ? 2 : big ? 4 : 6;
      if (!s) run(X - 0.12, -Z, -X + 0.12, -Z, drop * 0.75);
      else s > 0 ? run(X, Z - 0.12, X, -Z + 0.12, drop * 0.75) : run(-X, -Z + 0.12, -X, Z - 0.12, drop * 0.75);
    }
}
/** lotBase() of the kit with living walls. */
export function lotLife(b, mb, lod, o) {
  const r = lotBase(b, mb, lod, o);
  if (mb && !lod) wallLife(mb, b, r, lod);
  return r;
}
