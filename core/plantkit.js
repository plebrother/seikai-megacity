// Plant geometry. Upper part: building blocks for tree and shrub props (src/props/trees.js, plants.js). Lower part: small plants drawn
// straight into a building or landmark mesh (yards, planters, roof gardens), cheap and flicker free.
// Street trees and forests are props; use those from layers and landmarks through out.inst.
import { M } from './matids.js';
import { Rng } from './rng.js';
const GREEN = [0x6fb45c, 0x5ba35a, 0x7fbf63, 0x4f9a5f, 0x8cc66e],
  PINK = [0xf7c6d6, 0xf2a9c0, 0xfbd7e2];
/** Mix of two 0xrrggbb colours. */
export function mixHex(a, b, t) {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const c = (s) => {
    const p = (a >> s) & 255;
    return Math.round(p + (((b >> s) & 255) - p) * t) << s;
  };
  return c(16) | c(8) | c(0);
}
/** Wind weight of a point y metres above the root, stored in p0 (src/systems/foliage.js bends the vertex by it). Same function for wood and leaves, so nothing separates. */
export const swayAt = (y) => (y <= 0.3 ? 0 : Math.min(255, Math.round((y - 0.3) * 19)));

/**
 * One rounded crown mass: a closed, bumpy ellipsoid without seam. 2 * seg * (rings - 1) triangles (open: seg fewer, no underside).
 * o: seg, rings, rough (bump height), rng (shape), low / top colours blended over the height range y0..y1, core [x,y,z,k] bends the
 * normals towards those of the whole crown so that neighbouring masses share one lit and one shaded side, root = ground height for the sway.
 * lat: latitudes (radians) of the rings instead of an even division (rings is ignored). A high last ring makes a crown of few triangles round instead of pyramid shaped.
 * Returns at(dx,dy,dz) -> { p, n, hex }: the surface point in that direction.
 */
export function lump(mb, x, y, z, rx, ry, rz, o = {}) {
  const {
      seg = 7,
      rings = 5,
      rough = 0.16,
      rng,
      low = 0x3f8a5e,
      top = 0x8cc66e,
      y0 = y - ry,
      y1 = y + ry,
      core = null,
      open = false,
      root = 0,
      mat = M.LEAVES,
      lat = null,
    } = o,
    B = [],
    a0 = rng ? rng.f(0, 6.283) : 0;
  if (rng)
    for (let i = 0; i < 6; i++) {
      const a = rng.f(0, 6.283),
        v = rng.f(-0.5, 0.95),
        c = Math.sqrt(1 - v * v);
      B.push([Math.cos(a) * c, v, Math.sin(a) * c]);
    }
  const at = (dx, dy, dz) => {
    let m = -0.4;
    for (const b of B) m = Math.max(m, dx * b[0] + dy * b[1] + dz * b[2]);
    const f = B.length ? 1 + rough * (Math.max(0, m) ** 3 * 1.6 - 0.75) : 1,
      p = [x + dx * rx * f, y + dy * ry * f, z + dz * rz * f];
    let n = [dx / rx, dy / ry, dz / rz],
      l = Math.hypot(...n);
    n = n.map((v) => v / l);
    if (core) {
      const q = [p[0] - core[0], p[1] - core[1], p[2] - core[2]],
        w = Math.hypot(...q) || 1,
        k = core[3];
      n = n.map((v, i) => v * (1 - k) + (q[i] / w) * k);
      l = Math.hypot(...n) || 1;
      n = n.map((v) => v / l);
    }
    return { p, n, hex: mixHex(low, top, ((p[1] - y0) / (y1 - y0 || 1)) * 0.8 + 0.22 * n[1] + 0.06) };
  };
  const put = (dx, dy, dz) => {
    const q = at(dx, dy, dz);
    mb.use(q.hex, mat, swayAt(q.p[1] - root));
    return mb.v(...q.p, ...q.n, q.p[0] + q.p[2] * 0.5, q.p[1] + q.p[2] * 0.3);
  };
  const R = [];
  let bottom = -1;
  if (!open) bottom = put(0, -1, 0);
  const nr = lat ? lat.length + 1 : rings;
  for (let j = 1; j < nr; j++) {
    const v = lat ? lat[j - 1] : -Math.PI / 2 + (Math.PI * j) / rings,
      c = Math.cos(v),
      s = Math.sin(v),
      r = [];
    for (let i = 0; i < seg; i++) {
      const a = a0 + ((i + j * 0.5) / seg) * 6.28319;
      r.push(put(Math.cos(a) * c, s, -Math.sin(a) * c));
    }
    R.push(r);
  }
  const tip = put(0, 1, 0),
    last = R[R.length - 1];
  for (let i = 0; i < seg; i++) {
    const k = (i + 1) % seg;
    if (!open) mb.i3(bottom, R[0][k], R[0][i]);
    mb.i3(last[i], last[k], tip);
    for (let j = 1; j < R.length; j++) {
      const a = R[j - 1],
        b = R[j];
      mb.i3(a[i], a[k], b[i]);
      mb.i3(a[k], b[k], b[i]);
    }
  }
  return at;
}
/** Leaf-shaped spike on a crown surface point q = { p, n, hex }: three triangles that share the crown normal, so only the outline changes. */
export function leafTuft(mb, q, size, rng, root = 0, hex = q.hex) {
  const n = q.n,
    h = Math.abs(n[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0];
  let s = [h[1] * n[2] - h[2] * n[1], h[2] * n[0] - h[0] * n[2], h[0] * n[1] - h[1] * n[0]];
  const l = Math.hypot(...s);
  s = s.map((v) => v / l);
  const u = [n[1] * s[2] - n[2] * s[1], n[2] * s[0] - n[0] * s[2], n[0] * s[1] - n[1] * s[0]],
    a = rng.f(0, 6.283),
    P = (r, b, o) => [0, 1, 2].map((i) => q.p[i] + s[i] * Math.cos(b) * r + u[i] * Math.sin(b) * r + n[i] * o);
  const T = P(size * 0.95, a, size * 0.42),
    C = [P(size * 0.55, a + 1.5, -size * 0.16), P(size * 0.55, a - 1.5, -size * 0.16), P(size * 0.25, a, -size * 0.2)];
  mb.use(hex, M.LEAVES, swayAt(q.p[1] - root));
  const id = [T, ...C].map((p) => mb.v(...p, ...n, p[0] + p[2] * 0.5, p[1] + p[2] * 0.3)),
    tri = (i, j, k) => {
      const A = [T, ...C],
        e = A[j].map((v, m) => v - A[i][m]),
        f = A[k].map((v, m) => v - A[i][m]),
        c = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]],
        m = [0, 1, 2].map((d) => (A[i][d] + A[j][d] + A[k][d]) / 3 - (T[d] + C[0][d] + C[1][d] + C[2][d]) / 4);
      if (c[0] * m[0] + c[1] * m[1] + c[2] * m[2] > 0) mb.i3(id[i], id[j], id[k]);
      else mb.i3(id[i], id[k], id[j]);
    };
  tri(0, 1, 2);
  tri(0, 2, 3);
  tri(0, 3, 1);
}
/** Blossom on a surface point: a shallow five sided cup, 5 triangles. */
export function blossom(mb, q, r, rng, hex, root = 0) {
  const n = q.n,
    s = unit(cross(Math.abs(n[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0], n)),
    u = cross(n, s),
    a = rng.f(0, 6.283),
    at = (b, k, o) => [0, 1, 2].map((i) => q.p[i] + (s[i] * Math.cos(b) + u[i] * Math.sin(b)) * k + n[i] * o);
  mb.use(hex, M.LEAVES, swayAt(q.p[1] - root));
  const c = mb.v(...at(0, 0, r * 0.62), ...n, 0, 0),
    e = [0, 1, 2, 3, 4].map((i) => {
      const b = a + i * 1.25664;
      return mb.v(
        ...at(b, r, -r * 0.12),
        ...n.map((v, k) => v + (s[k] * Math.cos(b) + u[k] * Math.sin(b)) * 0.5),
        i,
        1,
      );
    });
  for (let i = 0; i < 5; i++) mb.i3(c, e[i], e[(i + 1) % 5]);
}
/** Several masses [[x,y,z,rx,ry,rz], ...] as one crown. o like lump, plus puffs (small masses on the outline), tufts (count), tuft (size), k (how much the masses share one shading, 0..1). */
export function crown(mb, L, o = {}) {
  let y0 = 1e9,
    y1 = -1e9,
    X = 0,
    Y = 0,
    Z = 0,
    W = 0;
  for (const q of L) {
    y0 = Math.min(y0, q[1] - q[4]);
    y1 = Math.max(y1, q[1] + q[4]);
    const w = q[3] * q[4] * q[5];
    W += w;
    X += q[0] * w;
    Y += q[1] * w;
    Z += q[2] * w;
  }
  const core = [X / W, Y / W - (y1 - y0) * 0.12, Z / W, o.k ?? 0.42],
    A = L.map((q) => lump(mb, ...q, { y0, y1, core, ...o })),
    g = o.rng,
    S = L.slice();
  for (let i = 0, t = 0; i < (o.puffs || 0) && t < 200; t++) {
    const e = S[t % L.length],
      a = g.f(0, 6.283),
      v = g.f(-0.35, 0.75),
      r = Math.sqrt(1 - v * v),
      p = A[t % L.length](Math.cos(a) * r, v, Math.sin(a) * r).p,
      k = g.f(0.3, 0.42);
    if (
      S.some(
        (f) => f !== e && ((p[0] - f[0]) / f[3]) ** 2 + ((p[1] - f[1]) / f[4]) ** 2 + ((p[2] - f[2]) / f[5]) ** 2 < 1.1,
      )
    )
      continue;
    const q = [
      e[0] + (p[0] - e[0]) * 0.86,
      e[1] + (p[1] - e[1]) * 0.86,
      e[2] + (p[2] - e[2]) * 0.86,
      e[3] * k,
      e[4] * k,
      e[5] * k,
    ];
    S.push(q);
    A.push(lump(mb, ...q, { y0, y1, core, ...o, seg: 6, rings: 4 }));
    L = S;
    i++;
  }
  for (let i = 0, t = 0; i < (o.tufts || 0) && t < 400; t++) {
    const c = t % L.length,
      a = g.f(0, 6.283),
      v = g.f(-0.55, 0.8),
      r = Math.sqrt(1 - v * v),
      q = A[c](Math.cos(a) * r, v, Math.sin(a) * r);
    if (
      L.some(
        (e, j) =>
          j !== c &&
          ((q.p[0] - e[0]) / e[3]) ** 2 + ((q.p[1] - e[1]) / e[4]) ** 2 + ((q.p[2] - e[2]) / e[5]) ** 2 < 1.05,
      )
    )
      continue;
    leafTuft(mb, q, (o.tuft || 0.5) * g.f(0.75, 1.25), g, o.root);
    i++;
  }
  return A;
}
/** Tapered branch or trunk along points, radius r0 to r1, open ends (they sit in the ground or in the crown). seg * 2 * (points - 1) triangles. */
export function limb(mb, pts, r0, r1, seg = 6, hex = 0x8f6a4a, { root = 0, mat = M.WOOD } = {}) {
  const n = pts.length,
    R = [];
  let px = null;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)],
      b = pts[Math.min(n - 1, i + 1)],
      t = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    if (!px) px = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const s = unit(cross(t, px)),
      u = cross(s, t),
      r = r0 + ((r1 - r0) * i) / (n - 1),
      q = [];
    px = u;
    mb.use(hex, mat, swayAt(pts[i][1] - root));
    for (let k = 0; k < seg; k++) {
      const w = (k / seg) * 6.28319,
        c = Math.cos(w),
        d = Math.sin(w),
        N = [s[0] * c + u[0] * d, s[1] * c + u[1] * d, s[2] * c + u[2] * d];
      q.push(mb.v(pts[i][0] + N[0] * r, pts[i][1] + N[1] * r, pts[i][2] + N[2] * r, ...N, w * r, pts[i][1]));
    }
    R.push(q);
  }
  for (let i = 1; i < n; i++)
    for (let k = 0; k < seg; k++) {
      const l = (k + 1) % seg;
      mb.i3(R[i - 1][k], R[i][k], R[i - 1][l]);
      mb.i3(R[i - 1][l], R[i][k], R[i][l]);
    }
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  unit = (a) => {
    const l = Math.hypot(...a) || 1;
    return a.map((v) => v / l);
  };

// ------------------------------------------------------------------------------------------------ plants for yards
const shade = (c) => mixHex(c, 0x2f7a62, 0.45),
  shadeP = (c) => mixHex(c, 0xc98ab4, 0.4);
/** Garden tree with its trunk base at (x,y,z). kind: 'round' | 'sakura' | 'pine' | 'column'. About 70 to 120 triangles on lod 0, 20 on lod 1. */
export function gardenTree(mb, x, y, z, h, rng, lod = 0, kind = 'round') {
  const c = kind === 'sakura' ? rng.pick(PINK) : kind === 'pine' ? 0x3f8a5e : rng.pick(GREEN),
    r = h * (kind === 'column' ? 0.17 : kind === 'pine' ? 0.24 : 0.32),
    a = rng.f(0, 6.28),
    k = rng.f(0.85, 1.1),
    low = kind === 'sakura' ? shadeP(c) : shade(c);
  if (lod === 0)
    limb(
      mb,
      [
        [x, y - 0.15, z],
        [x + Math.cos(a) * h * 0.02, y + h * 0.5, z + Math.sin(a) * h * 0.02],
      ],
      h * 0.03 + 0.03,
      h * 0.018 + 0.02,
      5,
      0x8f6a4a,
      { root: y },
    );
  if (kind === 'pine' || kind === 'column') {
    mb.use(c, M.LEAVES);
    const n = lod ? 1 : 3;
    for (let i = 0; i < n; i++)
      mb.cyl(x, y + h * (0.22 + 0.24 * i), z, r * (1.15 - 0.28 * i), h * (n === 1 ? 0.78 : 0.34), lod ? 5 : 7, {
        r1: n === 1 || i === 2 ? 0.02 : r * 0.35,
        cap: false,
        a0: a,
        a1: a + 6.28319,
      });
    if (!lod)
      for (let i = 0; i < n; i++)
        mb.cyl(x, y + h * (0.19 + 0.24 * i), z, 0.02, h * 0.03, 7, {
          r1: r * (1.15 - 0.28 * i),
          cap: false,
          a0: a,
          a1: a + 6.28319,
        });
    return;
  } // the tiers are flat cones underneath, never a level face
  const g = { rng: new Rng(Math.round(a * 1e6)), low, top: c, root: y }; // own stream: the caller's draws must not depend on the lod
  if (lod) {
    lump(mb, x, y + h * 0.66, z, r * 1.1 * k, r * 1.02 * k, r * 1.1 * k, { ...g, seg: 5, rings: 3 });
    return;
  }
  crown(
    mb,
    [
      [x, y + h * 0.7, z, r * k, r * 0.92 * k, r * k],
      [x + Math.cos(a) * r * 0.62, y + h * 0.57, z + Math.sin(a) * r * 0.62, r * 0.68, r * 0.58, r * 0.68],
    ],
    { ...g, seg: 7, rings: 4 },
  );
}
/** Round shrub sitting in the ground. */
export function shrub(mb, x, y, z, r, rng, lod = 0) {
  if (lod > 1) return;
  const c = rng.pick(GREEN);
  lump(mb, x, y + r * 0.25, z, r, r * 0.8, r, {
    low: shade(c),
    top: c,
    seg: lod ? 4 : 6,
    rings: 3,
    open: true,
    root: y,
  });
}
/** Clipped hedge box between two points, standing on height y. */
export function hedge(mb, x0, z0, x1, z1, y, h = 1.1, w = 0.6, hex = 0x5ba35a) {
  mb.use(hex, M.LEAVES).beam([x0, y + h / 2 - 0.05, z0], [x1, y + h / 2 - 0.05, z1], w, h + 0.1);
}
/** Planter box with shrubs along local x, centre (x,z), length l. */
export function planter(mb, x, y, z, l, rng, lod = 0, d = 0.6, h = 0.45, hex = 0xd9d4cc) {
  mb.use(hex, M.CONCRETE).cbox(x, y, z, l, h, d);
  mb.use(rng.pick(GREEN), M.LEAVES);
  if (lod) {
    mb.cbox(x, y + h, z, l - 0.16, 0.4, d - 0.16);
    return;
  }
  const n = Math.max(1, Math.round(l / 0.7));
  for (let i = 0; i < n; i++)
    mb.sphere(x - l / 2 + (l * (i + 0.5)) / n, y + h - 0.02, z, Math.min(0.36, d * 0.45) * rng.f(0.85, 1.1), 5, 3, {
      half: true,
    });
}
