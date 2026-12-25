// Long things of the countryside that follow the ground: rows of plants, flumes, ways, sheets of water, cables.
import { M } from '../../core/matids.js';
import { half } from './parks-drape.js';
const shade = (hex, k) => {
  const c = (s) => Math.min(250, Math.round(((hex >> s) & 255) * k)) << s;
  return c(16) | c(8) | c(0);
};
export { shade };
/** Profile of a row: faces [o0, y0, no0, ny0, hex0, o1, y1, no1, ny1, hex1] from left to right. */
export const PROF = {
  ridge: (b, h, lo, hi) => [
    [-b, -0.14, -0.8, 0.6, lo, 0, h, -0.25, 1, hi],
    [0, h, 0.25, 1, hi, b, -0.14, 0.8, 0.6, lo],
  ],
  furrow: (b, h, lo, hi) => [
    [-b, -0.14, -0.16, 1, lo, 0, h, 0, 1, hi],
    [0, h, 0, 1, hi, b, -0.14, 0.16, 1, lo],
  ],
  hedge: (b, h, lo, hi) => [
    [-b, -0.16, -1, 0.15, lo, -b * 0.66, h, -0.4, 1, hi],
    [-b * 0.66, h, -0.4, 1, hi, b * 0.66, h, 0.4, 1, hi],
    [b * 0.66, h, 0.4, 1, hi, b, -0.16, 1, 0.15, lo],
  ],
  slab: (b, h, lo, hi) => [
    [-b, -0.14, -1, 0.1, lo, -b + 0.07, h, -1, 0.1, hi],
    [-b + 0.07, h, 0, 1, hi, b - 0.07, h, 0, 1, hi],
    [b - 0.07, h, 1, 0.1, hi, b, -0.14, 1, 0.1, lo],
  ],
};
/**
 * Extrudes a profile along the line x = X + dx * s, z = Z + dz * s from s0 to s1; heights follow the terrain, sections every `every` metres at fixed places (so that pieces of
 * neighbouring cells meet). taper0, taper1: the end sinks into the ground over 0.4 m.
 */
export function row(mb, H, X, Z, dx, dz, s0, s1, prof, mat, every, taper0, taper1, wide = false) {
  const S = [s0];
  if (taper0) S.push(s0 + 0.4);
  for (let k = Math.floor(s0 / every) + 1; k * every < s1 - 0.45; k++) if (k * every > s0 + 0.45) S.push(k * every);
  if (taper1) S.push(s1 - 0.4);
  S.push(s1);
  const ox = -dz,
    oz = dx,
    n = S.length;
  for (const f of prof) {
    let pa = -1,
      pb = -1;
    for (let i = 0; i < n; i++) {
      const s = S[i],
        q = (i === 0 && taper0) || (i === n - 1 && taper1) ? 0 : 1,
        x = X + dx * s,
        z = Z + dz * s,
        c = wide ? 0 : H.at(x, z),
        ax = x + ox * f[0],
        az = z + oz * f[0],
        bx = x + ox * f[5],
        bz = z + oz * f[5];
      const ya = wide ? H.at(ax, az) : c,
        yb = wide ? H.at(bx, bz) : c,
        t = q ? 1 : 0;
      mb.use(f[4], mat);
      const a = mb.v(ax, ya + (t ? f[1] : Math.min(f[1], -0.1)), az, ox * f[2], f[3], oz * f[2], s, f[0]);
      mb.use(f[9], mat);
      const b = mb.v(bx, yb + (t ? f[6] : Math.min(f[6], -0.1)), bz, ox * f[7], f[8], oz * f[7], s, f[5]);
      if (i) {
        mb.i3(pa, a, b);
        mb.i3(pa, b, pb);
      }
      pa = a;
      pb = b;
    }
  }
}
/** Small plant: pyramid with three sides. */
export function tuft(mb, x, y, z, r, h, a, lo, hi, mat = M.LEAVES) {
  mb.use(hi, mat);
  const t = mb.v(x, y + h, z, 0, 1, 0, x, z),
    V = [];
  mb.use(lo, mat);
  for (let i = 0; i < 3; i++) {
    const b = a + i * 2.0944,
      c = Math.cos(b),
      s = Math.sin(b);
    V.push(mb.v(x + c * r, y - 0.05, z - s * r, c * 0.7, 0.7, -s * 0.7, x + c * r, z - s * r));
  }
  for (let i = 0; i < 3; i++) mb.i3(t, V[i], V[(i + 1) % 3]);
}
/** Clump of wild grass: n bent blades that lean outwards, each seen from both sides; with `bloom` the tips of some carry a dot of colour. */
export function grass(mb, x, y, z, r, h, a, n, lo, hi, bloom = 0) {
  for (let i = 0; i < n; i++) {
    const b = a + i * 2.4,
      k = 0.55 + 0.45 * (((i * 7 + 3) % 5) / 4),
      c = Math.cos(b),
      s = Math.sin(b),
      w = 0.09 + 0.025 * (i % 3),
      e = r * 0.3,
      H = h * k,
      P = (o, u, v, hex) => {
        mb.use(hex, M.GRASS);
        return mb.v(x + c * o - s * u, v, z - s * o - c * u, c * 0.5, 0.8, -s * 0.5, u, v);
      };
    const p = P(e, -w, y - 0.05, lo),
      q = P(e, w, y - 0.05, lo),
      m = P(e + r * 0.45, -w * 0.8, y + H * 0.62, hi),
      o = P(e + r * 0.45, w * 0.8, y + H * 0.62, hi),
      t = P(e + r * 1.1, 0, y + H, hi);
    mb.i3(p, q, o);
    mb.i3(p, o, m);
    mb.i3(m, o, t);
    mb.i3(q, p, o);
    mb.i3(o, p, m);
    mb.i3(o, m, t);
    if (bloom && i % 3 === 0) {
      const T = [x + c * (e + r * 0.95), y + H + 0.03, z - s * (e + r * 0.95)];
      mb.use(bloom, M.LEAVES).cyl(T[0], T[1] - 0.05, T[2], 0.02, 0.07, 5, { r1: 0.07, capBottom: false });
    }
  }
}
/** A convex piece of surface that lies `lift` above the drawn terrain (10 m grid, every quad split from (i, j) to (i + 1, j + 1)). */
export function lay(mb, H, q, lift, S = 10) {
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (const p of q) {
    x0 = Math.min(x0, p[0]);
    x1 = Math.max(x1, p[0]);
    z0 = Math.min(z0, p[1]);
    z1 = Math.max(z1, p[1]);
  }
  for (let j = Math.floor(z0 / S); j * S < z1 - 1e-6; j++)
    for (let i = Math.floor(x0 / S); i * S < x1 - 1e-6; i++) {
      let c = q;
      for (const [a, b, d] of [
        [1, 0, -i * S],
        [-1, 0, (i + 1) * S],
        [0, 1, -j * S],
        [0, -1, (j + 1) * S],
      ]) {
        c = half(c, a, b, d);
        if (c.length < 3) break;
      }
      if (c.length < 3) continue;
      const e = i * S - j * S;
      for (const s of [1, -1]) {
        const p = half(c, s, -s, -s * e);
        if (p.length < 3) continue;
        let A = 0;
        for (let k = 0; k < p.length; k++) {
          const u = p[k],
            v = p[(k + 1) % p.length];
          A += u[0] * v[1] - v[0] * u[1];
        }
        if (Math.abs(A) < 2e-4) continue;
        const P = A > 0 ? p.slice().reverse() : p;
        const h00 = H.at(i * S, j * S),
          h11 = H.at((i + 1) * S, (j + 1) * S),
          hm = s > 0 ? H.at((i + 1) * S, j * S) : H.at(i * S, (j + 1) * S),
          gx = s > 0 ? (hm - h00) / S : (h11 - hm) / S,
          gz = s > 0 ? (h11 - hm) / S : (hm - h00) / S;
        const id = P.map(([x, z]) => mb.v(x, h00 + gx * (x - i * S) + gz * (z - j * S) + lift, z, -gx, 1, -gz, x, z));
        for (let k = 1; k + 1 < id.length; k++) mb.i3(id[0], id[k], id[k + 1]);
      }
    }
}
export function clipBox(q, x0, z0, x1, z1) {
  for (const [a, b, d] of [
    [1, 0, -x0],
    [-1, 0, x1],
    [0, 1, -z0],
    [0, -1, z1],
  ]) {
    q = half(q, a, b, d);
    if (q.length < 3) return [];
  }
  return q;
}
/** Hanging cable for the mesh bucket 'wire' (src/systems/furniture_wires.js keeps it one pixel wide): part f0..f1 of the span a -> b with sag in the middle. r = radius in mm, far = 1: seen as far as lod 1 is drawn. */
export function cable(mb, a, b, sag, f0, f1, r, hex, far = 0) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    dz = b[2] - a[2],
    l = Math.hypot(dx, dz) || 1,
    n = Math.max(2, Math.ceil(((f1 - f0) * l) / (far ? 30 : 13))),
    sx = dz / l,
    sz = -dx / l,
    R = r / 1000,
    V = [];
  mb.color(hex).mat(M.PLAIN, r, far);
  for (let i = 0; i <= n; i++) {
    const u = f0 + ((f1 - f0) * i) / n;
    for (const [s, c] of [
      [0, 1],
      [0.866, -0.5],
      [-0.866, -0.5],
    ])
      V.push(
        mb.v(
          a[0] + dx * u + sx * s * R,
          a[1] + dy * u - sag * 4 * u * (1 - u) + c * R,
          a[2] + dz * u + sz * s * R,
          sx * s,
          c,
          sz * s,
        ),
      );
  }
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      const p = i * 3 + k,
        q = i * 3 + ((k + 1) % 3);
      mb.i3(V[p], V[q], V[p + 3]);
      mb.i3(V[q], V[q + 3], V[p + 3]);
    }
}
