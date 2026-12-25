// 霁海环球中心 (528 m): office supertall. Core and outrigger structure: four corner supercolumns stand free in the notched
// corners, belt trusses at three refuge zones, four tiers that step back above them, and a crown of four glazed petals.
// A garden slot runs up the middle of every face and ends in the line of light of the crown (霁光, the light after rain).
// The first half of the file is the geometry kit shared by the four towers of the business centre.
import { M } from '../../core/matids.js';
import { gardenTree, hedge } from '../../core/plantkit.js';

// ================================================================================================ kit
// Plan polygons are [[x,z],...] walked with the outside on the right hand: (cos a, -sin a) with growing a.
export const TAU = Math.PI * 2;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
};
export const circle = (r, n, cx = 0, cz = 0, a0 = 0, rz = r) =>
  Array.from({ length: n }, (_, i) => {
    const a = a0 + (i / n) * TAU;
    return [cx + Math.cos(a) * r, cz - Math.sin(a) * rz];
  });
export const rect = (x0, z0, x1, z1) => [
  [x0, z1],
  [x1, z1],
  [x1, z0],
  [x0, z0],
];
export const mixPoly = (A, B, t) => A.map((p, i) => [lerp(p[0], B[i][0], t), lerp(p[1], B[i][1], t)]);
/** Mitred offset, d > 0 shrinks. */
export function inset(P, d) {
  const n = P.length,
    N = P.map((p, i) => {
      const q = P[(i + 1) % n],
        dx = q[0] - p[0],
        dz = q[1] - p[1],
        l = Math.hypot(dx, dz) || 1;
      return [-dz / l, dx / l];
    });
  return P.map((p, i) => {
    const a = N[(i + n - 1) % n],
      b = N[i],
      k = Math.max(0.3, 1 + a[0] * b[0] + a[1] * b[1]);
    return [p[0] - ((a[0] + b[0]) * d) / k, p[1] - ((a[1] + b[1]) * d) / k];
  });
}
/** Wall between polygon A at ya and B at yb (same point count). Facade materials get whole bays and floors. */
export function side(
  mb,
  A,
  ya,
  B,
  yb,
  { mat, bay = 3, nb, nf = 1, u0 = 0, v0 = 0, soft = false, open = false, skip, flip = false } = {},
) {
  const n = A.length,
    fac = mat >= 40,
    keep = [mb.id, mb.p0, mb.p1],
    H = Math.abs(yb - ya);
  let u = u0;
  if (mat !== undefined && !fac) mb.mat(mat);
  const N =
    soft &&
    A.map((p, i) => {
      const a = A[(i + n - 1) % n],
        b = A[(i + 1) % n],
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        l = Math.hypot(dx, dz) || 1,
        x = -dz / l,
        z = dx / l,
        f = flip ? -1 : 1;
      return [x * f, (f * ((p[0] - B[i][0]) * x + (p[1] - B[i][1]) * z)) / (yb - ya || 1), z * f];
    });
  for (let i = 0; i < (open ? n - 1 : n); i++) {
    const j = (i + 1) % n,
      a = A[i],
      b = A[j],
      c = B[j],
      d = B[i],
      L = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - d[0], c[1] - d[1]));
    if (L < 1e-3) continue;
    const k = fac ? nb || Math.max(1, Math.round(L / bay)) : L,
      V0 = fac ? v0 : ya,
      V1 = fac ? v0 + nf : yb;
    if (!skip || !skip(i)) {
      if (fac) mb.mat(mat, Math.min(255, Math.round((L / k) * 10)), Math.min(255, Math.round((H / nf) * 10)));
      if (soft) {
        const q = mb.v(a[0], ya, a[1], ...N[i], u, V0);
        mb.v(b[0], ya, b[1], ...N[j], u + k, V0);
        mb.v(c[0], yb, c[1], ...N[j], u + k, V1);
        mb.v(d[0], yb, d[1], ...N[i], u, V1);
        if (flip) {
          mb.i3(q, q + 2, q + 1);
          mb.i3(q, q + 3, q + 2);
        } else {
          mb.i3(q, q + 1, q + 2);
          mb.i3(q, q + 2, q + 3);
        }
      } else if (flip)
        mb.quad(
          [b[0], ya, b[1]],
          [a[0], ya, a[1]],
          [d[0], yb, d[1]],
          [c[0], yb, c[1]],
          [
            [u + k, V0],
            [u, V0],
            [u, V1],
            [u + k, V1],
          ],
        );
      else
        mb.quad(
          [a[0], ya, a[1]],
          [b[0], ya, b[1]],
          [c[0], yb, c[1]],
          [d[0], yb, d[1]],
          [
            [u, V0],
            [u + k, V0],
            [u + k, V1],
            [u, V1],
          ],
        );
    }
    u += k;
  }
  [mb.id, mb.p0, mb.p1] = keep;
}
/** Flat ring between outer polygon A and inner polygon B at height y. */
export function ring(mb, A, B, y, up = true, skip, open = false) {
  const n = A.length;
  for (let i = 0; i < (open ? n - 1 : n); i++) {
    if (skip && skip(i)) continue;
    const j = (i + 1) % n,
      a = A[i],
      b = A[j],
      c = B[j],
      d = B[i];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-3) continue;
    if (up) mb.quad([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [d[0], y, d[1]]);
    else mb.quad([d[0], y, d[1]], [c[0], y, c[1]], [b[0], y, b[1]], [a[0], y, a[1]]);
  }
}
/** Ring shaped solid between A (outer) and B (inner). faces: o outer, i inner, t top, b bottom. */
export function hoop(mb, A, B, y0, y1, faces = 'ot', { soft = false, skip, open = false } = {}) {
  if (faces.includes('o')) side(mb, A, y0, A, y1, { soft, skip, open });
  if (faces.includes('i')) side(mb, B, y0, B, y1, { soft, skip, open, flip: true });
  if (faces.includes('t')) ring(mb, A, B, y1, true, skip, open);
  if (faces.includes('b')) ring(mb, A, B, y0, false, skip, open);
}
/** Blade standing on a wall: foot (x0,z0) at y0, head (x1,z1) at y1, wall normal (nx,nz). Front, both cheeks, optional ends. */
export function blade(mb, x0, z0, y0, x1, z1, y1, nx, nz, w, dp, ends = 't') {
  const tx = (nz * w) / 2,
    tz = (-nx * w) / 2,
    P = (x, z, y, s, o) => [x + tx * s + nx * o, y, z + tz * s + nz * o];
  const a = P(x0, z0, y0, -1, 0),
    b = P(x0, z0, y0, -1, dp),
    c = P(x0, z0, y0, 1, dp),
    d = P(x0, z0, y0, 1, 0),
    A = P(x1, z1, y1, -1, 0),
    B = P(x1, z1, y1, -1, dp),
    C = P(x1, z1, y1, 1, dp),
    D = P(x1, z1, y1, 1, 0);
  mb.quad(b, c, C, B);
  mb.quad(a, b, B, A);
  mb.quad(c, d, D, C);
  if (ends.includes('t')) mb.quad(B, C, D, A);
  if (ends.includes('b')) mb.quad(a, d, c, b);
}
/** Four sided shaft between two rectangles [x0,z0,x1,z1]. */
export function shaft(mb, R0, y0, R1, y1, top = false) {
  side(mb, rect(...R0), y0, rect(...R1), y1);
  if (top) mb.poly(rect(...R1), y1);
}
/** Straight flight descending towards +z from (y1, z0) to (y0, z1). */
export function stairs(mb, x0, x1, z0, z1, y0, y1, cheek = true) {
  const n = Math.max(1, Math.round((y1 - y0) / 0.16)),
    h = (y1 - y0) / n,
    t = (z1 - z0) / n;
  for (let i = 0; i < n; i++) {
    const za = z0 + t * i,
      zb = za + t,
      y = y1 - h * i;
    mb.quad([x0, y, zb], [x1, y, zb], [x1, y, za], [x0, y, za]);
    mb.quad([x0, y - h, zb], [x1, y - h, zb], [x1, y, zb], [x0, y, zb]);
    if (cheek) {
      mb.quad([x1, y0, zb], [x1, y0, za], [x1, y, za], [x1, y, zb]);
      mb.quad([x0, y0, za], [x0, y0, zb], [x0, y, zb], [x0, y, za]);
    }
  }
}
/** Railing along points [x,y,z]: hand rail, foot rail and posts. */
export function rail(mb, pts, h = 1.1, step = 2, hex = 0xe6ebee) {
  mb.use(hex, M.METAL_PANEL);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i],
      L = Math.hypot(b[0] - a[0], b[2] - a[2]),
      n = Math.max(1, Math.round(L / step)),
      up = (p, y) => [p[0], p[1] + y, p[2]];
    mb.beam(up(a, h), up(b, h), 0.08, 0.07);
    mb.beam(up(a, h * 0.5), up(b, h * 0.5), 0.04, 0.04, false);
    for (let k = i === 1 ? 0 : 1; k <= n; k++) {
      const t = k / n;
      mb.cbox(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), 0.06, h - 0.035, 0.06, 'xXzZ');
    }
  }
}
/** Glazed entrance on a wall facing local +z at (x, z): portal frame, leaves, canopy light. */
export function doors(mb, x, z, w, h, n, y = 0, frame = 0xf4f1ea) {
  const x0 = x - w / 2,
    x1 = x + w / 2,
    p = w / n;
  mb.use(frame, M.METAL_PANEL)
    .box(x0 - 0.35, y, z, x0, y + h + 0.4, z + 0.7, 'xXYZ')
    .box(x1, y, z, x1 + 0.35, y + h + 0.4, z + 0.7, 'xXYZ')
    .box(x0, y + h, z, x1, y + h + 0.4, z + 0.7, 'yYZ');
  mb.facade(x0, z + 0.12, x1, z + 0.12, y, y + h, M.STORE_GLASS, p, h, 0x8fbbe0);
  mb.use(0xd6dde2, M.METAL_PANEL);
  for (let i = 1; i < n; i++) mb.box(x0 + p * i - 0.05, y, z + 0.12, x0 + p * i + 0.05, y + h, z + 0.22, 'xXZ');
  mb.box(x0, y + 2.4, z + 0.12, x1, y + 2.52, z + 0.3, 'yYZ');
  mb.use(0x5a6d86, M.METAL_PANEL);
  for (let i = 0; i < n; i++)
    mb.cbox(x0 + p * (i + (i % 2 ? 0.18 : 0.82)), y + 0.9, z + 0.2, 0.05, 0.7, 0.06, 'xXyYzZ');
}
/** Revolving door drum. */
export function drum(mb, x, z, r, h, y = 0) {
  mb.use(0x8fbbe0, M.STORE_GLASS, Math.round((r * TAU * 10) / 6), Math.round(h * 10)).cyl(x, y, z, r, h, 14, {
    cap: false,
    matUV: [6, 1],
  });
  mb.use(0xf4f1ea, M.METAL_PANEL).cyl(x, y + h, z, r + 0.12, 0.35, 14, { capBottom: true });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    mb.push()
      .translate(x, y, z)
      .rotateY(a)
      .box(-0.04, 0, r, 0.04, h, r + 0.05, 'xXZ')
      .pop();
  }
}
/** Plaza light: slim mast with a glowing ring head. */
export function mast(mb, x, z, h = 6, y = 0) {
  mb.use(0x8b98a8, M.METAL_PANEL)
    .cyl(x, y, z, 0.16, 0.5, 8)
    .cyl(x, y + 0.5, z, 0.07, h - 0.5, 6, { cap: false });
  mb.use(0xf4f1ea, M.METAL_PANEL).cyl(x, y + h, z, 0.42, 0.12, 12);
  mb.use(0xfff0cf, M.EMISSIVE, 70).cyl(x, y + h - 0.16, z, 0.36, 0.16, 12, { cap: false, capBottom: true });
}
export function bollardLight(mb, x, z, y = 0) {
  mb.use(0x9aa7b5, M.METAL_PANEL).cyl(x, y, z, 0.09, 0.72, 6, { cap: false });
  mb.use(0xfff0cf, M.EMISSIVE, 70).cyl(x, y + 0.72, z, 0.1, 0.14, 6);
}
/** Granite bench along local x. */
export function seat(mb, x, z, l, yaw = 0, y = 0) {
  mb.push().translate(x, y, z).rotateY(yaw);
  mb.use(0xd9d7d0, M.STONE)
    .box(-l / 2 + 0.2, 0, -0.18, -l / 2 + 0.5, 0.36, 0.18, 'xXzZ')
    .box(l / 2 - 0.5, 0, -0.18, l / 2 - 0.2, 0.36, 0.18, 'xXzZ');
  mb.use(0xb98a5e, M.WOOD).box(-l / 2, 0.36, -0.27, l / 2, 0.46, 0.27, 'xXyYzZ');
  mb.pop();
}
const LEAF = [0x6fb45c, 0x5ba35a, 0x7fbf63, 0x67ad62];
/** Low shrub. Shrubs of one bed share a colour: where crowns interpenetrate nothing can flicker. */
export function bush(mb, x, y, z, r, hex = 0x6fb45c) {
  mb.use(hex, M.LEAVES).sphere(x, y, z, r, 7, 3, { half: true, sy: 0.95 });
}
export const leaf = (rng) => rng.pick(LEAF);
/** Raised planting bed on polygon P: stone rim, soil with grass, shrubs scattered inside, none within the polygon `avoid`. */
export function bed(mb, P, y, h, rng, lod, { rim = 0xe3ded4, n = 0, grass = 0x9ccd78, r = 0.6, avoid } = {}) {
  const I = inset(P, 0.35),
    green = leaf(rng);
  mb.use(rim, M.STONE);
  hoop(mb, P, I, y, y + h, 'ot');
  if (!lod) hoop(mb, P, I, y + h - 0.12, y + h, 'i');
  mb.use(grass, M.GRASS).poly(I, y + h - (lod ? 0.1 : 0.12));
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  const J = inset(P, 0.35 + r);
  for (const p of J) {
    x0 = Math.min(x0, p[0]);
    x1 = Math.max(x1, p[0]);
    z0 = Math.min(z0, p[1]);
    z1 = Math.max(z1, p[1]);
  }
  for (let i = 0; i < n; i++) {
    const x = rng.f(x0, x1),
      z = rng.f(z0, z1),
      s = r * rng.f(0.7, 1.15);
    if (!lod && inside(J, x, z) && !(avoid && inside(avoid, x, z))) bush(mb, x, y + h - 0.16, z, s, green);
  }
}
export function inside(P, x, z) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++)
    if (P[i][1] > z !== P[j][1] > z && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0])
      c = !c;
  return c;
}
/** Pad of the landmark: paving at y = 0 with a rim down to -2, plus inlaid bands (rects) 30 mm proud. */
export function pad(mb, w, d, hex, lod, bands = [], bandHex = 0xc4cbd0) {
  mb.use(hex, M.PAVING).box(-w / 2, -2, -d / 2, w / 2, 0, d / 2, 'xXzZY');
  mb.use(bandHex, M.PAVING);
  for (const [x0, z0, x1, z1, c] of bands) {
    if (c !== undefined) mb.color(c);
    else mb.color(bandHex);
    mb.box(x0, 0, z0, x1, lod ? 0.1 : 0.03, z1, 'Y');
  }
}
/** Street tree: shared prop near by, simple crown in the far mesh. */
export function bigTree(out, mb, id, x, z, h, rng, lod, y = 0) {
  const yaw = rng.f(0, 6.28),
    s = h / 9,
    c = id === 'tree_sakura' ? 0xf7c6d6 : id === 'tree_ginkgo' ? 0x9ccf62 : rng.pick([0x6fb45c, 0x5ba35a, 0x7fbf63]);
  if (!lod) out.inst(id, x, y, z, yaw, s * rng.f(0.92, 1.08), rng.i(0, 9999));
  else mb.use(c, M.LEAVES).sphere(x, y + h * 0.62, z, h * 0.36, 5, 3, { sy: 0.95 });
}

// Hand drawn stroke letters on a 10 x 10 grid (y down): lists of x0,y0,x1,y1.
const RAIN = [
    1, 0.5, 9, 0.5, 5, 0.5, 5, 3.6, 1, 1.6, 9, 1.6, 1, 1.6, 1, 3, 9, 1.6, 9, 3, 2.5, 2.5, 4, 2.5, 6, 2.5, 7.5, 2.5, 2.5,
    3.4, 4, 3.4, 6, 3.4, 7.5, 3.4,
  ],
  KING = [0.4, 1, 3.8, 1, 0.6, 4.5, 3.6, 4.5, 0.3, 8.4, 4, 7.8, 2.1, 1, 2.1, 8.1];
const GLYPH = {
  霁: [...RAIN, 5, 4.1, 5, 4.9, 1, 5, 9, 5, 2.6, 5.4, 7.8, 7.3, 7.4, 5.2, 2, 7.4, 3.6, 7.2, 2.6, 10, 6.6, 7.2, 6.6, 10],
  海: [
    1, 1, 2.2, 2, 0.5, 3.8, 1.7, 4.8, 0.5, 9.5, 2.2, 6.5, 4.2, 0.4, 3, 3, 3.9, 1.5, 9.2, 1.5, 4, 3.2, 8.5, 3.2, 4, 3.2,
    3.5, 8, 8.5, 3.2, 8, 9.6, 2.8, 5.6, 9.8, 5.6, 3.5, 8, 9.6, 8, 5.9, 3.8, 6.4, 5, 5.7, 6.2, 6.2, 7.4, 8, 9.6, 6.9,
    9.3,
  ],
  环: [...KING, 4.6, 1, 9.8, 1, 7.4, 1, 4.6, 5.8, 7, 3.2, 7, 9.8, 7.5, 3.8, 9.8, 6.6],
  球: [
    ...KING,
    4.6,
    2.5,
    9.8,
    2.5,
    7.1,
    0.4,
    7.1,
    9.6,
    7.1,
    9.6,
    6,
    9.1,
    5,
    4,
    6,
    5.2,
    4.6,
    8.4,
    6.6,
    6.5,
    9.1,
    3.8,
    7.5,
    5.4,
    7.3,
    5,
    9.8,
    8.6,
    8.3,
    0.4,
    9.2,
    1.4,
  ],
  中: [1, 2.5, 9, 2.5, 1, 2.5, 1, 6.9, 9, 2.5, 9, 6.9, 1, 6.7, 9, 6.7, 5, 0, 5, 10],
  心: [
    1.5, 4.4, 0.6, 7.6, 3.3, 3.4, 3.6, 8.6, 3.5, 8.8, 7.9, 9.1, 7.9, 9.1, 8.1, 7.2, 4.6, 1.4, 5.8, 3.3, 7.8, 3.4, 9.5,
    6.3,
  ],
  晴: [
    0.5, 1, 3.5, 1, 0.5, 1, 0.5, 9.2, 3.5, 1, 3.5, 9.2, 0.5, 5, 3.5, 5, 0.5, 9, 3.5, 9, 4.5, 1, 9.8, 1, 4.8, 2.6, 9.4,
    2.6, 4.3, 4.2, 10, 4.2, 7.1, 0, 7.1, 4.2, 5.2, 5.5, 9, 5.5, 5.2, 5.5, 5, 10, 9, 5.5, 9, 10, 5.2, 7, 9, 7, 5.2, 8.5,
    9, 8.5,
  ],
  岚: [
    5, 0, 5, 3, 1.5, 1, 1.5, 3, 8.5, 1, 8.5, 3, 1.4, 3, 8.6, 3, 2, 4.4, 7.8, 4.4, 2, 4.4, 1.8, 7.5, 1.8, 7.5, 0.6, 10,
    7.8, 4.4, 8, 8, 8, 8, 9.4, 10, 9.4, 10, 9.9, 8.6, 3.3, 5.5, 6.5, 9.2, 6.5, 5.5, 3.1, 9.4,
  ],
  大: [0.8, 3.5, 9.2, 3.5, 5, 0.3, 5, 3.8, 5, 3.6, 0.8, 9.7, 5, 3.6, 9.2, 9.7],
  厦: [
    1, 0.7, 9.6, 0.7, 1, 0.7, 0.9, 6, 0.9, 6, 0.1, 9.8, 2.5, 2.1, 9.4, 2.1, 6, 2.1, 5.6, 3.1, 3.5, 3.1, 8.4, 3.1, 3.5,
    3.1, 3.5, 6, 8.4, 3.1, 8.4, 6, 3.5, 4.1, 8.4, 4.1, 3.5, 5, 8.4, 5, 3.5, 6, 8.4, 6, 5, 6.1, 2.5, 8.3, 4.5, 7, 8, 7,
    8, 7, 2.8, 10, 4.4, 7.7, 9.7, 10,
  ],
  瑞: [
    ...KING,
    7,
    0.2,
    7,
    3,
    4.8,
    1,
    4.8,
    3,
    9.3,
    1,
    9.3,
    3,
    4.7,
    3,
    9.4,
    3,
    4.4,
    4.3,
    9.9,
    4.3,
    7,
    4.3,
    6.6,
    5.6,
    4.8,
    5.6,
    9.4,
    5.6,
    4.8,
    5.6,
    4.8,
    9.9,
    9.4,
    5.6,
    9.4,
    9.9,
    6.3,
    5.6,
    6.3,
    9.3,
    7.9,
    5.6,
    7.9,
    9.3,
  ],
  穗: [
    3.3, 0.4, 0.8, 1.4, 0.3, 3.2, 4, 3.2, 2.1, 1, 2.1, 9.9, 2.1, 3.4, 0.2, 7, 2.2, 3.8, 3.9, 6, 4.6, 1.2, 9.9, 1.2, 7.2,
    0, 7.2, 6, 5.2, 2.4, 9.2, 2.4, 5.2, 2.4, 5.2, 4.9, 9.2, 2.4, 9.2, 4.9, 5.2, 3.6, 9.2, 3.6, 5.2, 4.8, 9.2, 4.8, 4.5,
    6, 9.9, 6, 4.9, 7.2, 4.4, 9, 5.8, 7, 6, 9.4, 6, 9.4, 8.4, 9.6, 8.4, 9.6, 8.5, 8.4, 7, 6.8, 7.6, 7.9, 9, 7, 9.9, 8.7,
  ],
  旋: [
    2, 0, 2.4, 1.2, 0.2, 2, 4.4, 2, 1.8, 2, 1.6, 6, 1.6, 6, 0.2, 9.7, 1.7, 4.6, 3.8, 4.6, 3.8, 4.6, 3.5, 9.5, 3.5, 9.5,
    2.5, 9, 5.7, 0.2, 4.7, 2.6, 5.3, 1.6, 9.9, 1.6, 4.9, 3.4, 9.5, 3.4, 9.5, 3.4, 8.9, 4.7, 7.2, 3.4, 7.2, 8.9, 7.2,
    5.9, 9.4, 5.9, 5.5, 5.4, 4.3, 9.9, 5.2, 7.4, 7.2, 9, 7.2, 9, 9.9, 9.7,
  ],
  塔: [
    0.3, 3.5, 3.6, 3.5, 2, 0.8, 2, 8, 0.2, 8.7, 3.8, 7.5, 4.2, 1.5, 9.9, 1.5, 5.7, 0.4, 5.7, 2.6, 8.3, 0.4, 8.3, 2.6, 7,
    2.7, 4, 5.7, 7, 2.7, 9.9, 5.5, 5.6, 5.4, 8.5, 5.4, 5, 6.8, 9, 6.8, 5, 6.8, 5, 9.9, 9, 6.8, 9, 9.9, 5, 9.6, 9, 9.6,
  ],
  都: [
    1, 1.8, 4.8, 1.8, 2.9, 0.3, 2.9, 3.6, 0.2, 3.6, 5.8, 3.6, 5.3, 1, 0.3, 6.5, 1.8, 5.3, 4.9, 5.3, 1.8, 5.3, 1.8, 9.8,
    4.9, 5.3, 4.9, 9.8, 1.8, 7.4, 4.9, 7.4, 1.8, 9.5, 4.9, 9.5, 6.9, 0.8, 6.9, 10, 6.9, 0.8, 9.3, 0.8, 9.3, 0.8, 8.2,
    3.8, 8.2, 3.8, 9.7, 6, 9.7, 6, 9, 7.7, 9, 7.7, 7.9, 7.4,
  ],
  厅: [1, 1, 9.7, 1, 1, 1, 0.9, 6, 0.9, 6, 0, 9.8, 2.6, 3.3, 9.7, 3.3, 6.3, 3.3, 6.3, 9.5, 6.3, 9.5, 4.9, 9],
  A: [1, 10, 5, 0, 5, 0, 9, 10, 2.6, 6.5, 7.4, 6.5],
  B: [
    1, 0, 1, 10, 1, 0, 6.5, 0, 6.5, 0, 8, 2.4, 8, 2.4, 6.5, 4.8, 1, 4.8, 6.5, 4.8, 6.5, 4.8, 9, 7.4, 9, 7.4, 6.5, 10,
    6.5, 10, 1, 10,
  ],
  C: [9, 1.5, 6.5, 0, 6.5, 0, 3, 0, 3, 0, 1, 3, 1, 3, 1, 7, 1, 7, 3, 10, 3, 10, 6.5, 10, 6.5, 10, 9, 8.5],
  E: [1, 0, 1, 10, 1, 0, 8.5, 0, 1, 5, 7, 5, 1, 10, 8.5, 10],
  G: [9, 1.5, 6.5, 0, 6.5, 0, 3, 0, 3, 0, 1, 3, 1, 3, 1, 7, 1, 7, 3, 10, 3, 10, 9, 10, 9, 10, 9, 5.5, 9, 5.5, 5.5, 5.5],
  H: [1, 0, 1, 10, 9, 0, 9, 10, 1, 5, 9, 5],
  I: [5, 0, 5, 10],
  K: [1, 0, 1, 10, 8.5, 0, 1, 6, 3.5, 4, 9, 10],
  L: [1, 0, 1, 10, 1, 10, 8.5, 10],
  M: [0.5, 10, 0.5, 0, 0.5, 0, 5, 6.5, 5, 6.5, 9.5, 0, 9.5, 0, 9.5, 10],
  N: [1, 10, 1, 0, 1, 0, 9, 10, 9, 10, 9, 0],
  O: [3, 0, 7, 0, 7, 0, 9, 3, 9, 3, 9, 7, 9, 7, 7, 10, 7, 10, 3, 10, 3, 10, 1, 7, 1, 7, 1, 3, 1, 3, 3, 0],
  P: [1, 10, 1, 0, 1, 0, 7, 0, 7, 0, 9, 2.7, 9, 2.7, 7, 5.4, 7, 5.4, 1, 5.4],
  R: [1, 10, 1, 0, 1, 0, 7, 0, 7, 0, 9, 2.5, 9, 2.5, 7, 5, 7, 5, 1, 5, 5, 5, 9, 10],
  S: [
    9, 1.4, 7, 0, 7, 0, 3, 0, 3, 0, 1, 2.5, 1, 2.5, 3, 4.8, 3, 4.8, 7, 5.2, 7, 5.2, 9, 7.5, 9, 7.5, 7, 10, 7, 10, 3, 10,
    3, 10, 1, 8.6,
  ],
  T: [0.5, 0, 9.5, 0, 5, 0, 5, 10],
  U: [1, 0, 1, 7, 1, 7, 3, 10, 3, 10, 7, 10, 7, 10, 9, 7, 9, 7, 9, 0],
  V: [0.5, 0, 5, 10, 5, 10, 9.5, 0],
  W: [0.2, 0, 2.6, 10, 2.6, 10, 5, 3, 5, 3, 7.4, 10, 7.4, 10, 9.8, 0],
  Z: [1, 0, 9, 0, 9, 0, 1, 10, 1, 10, 9, 10],
};
/** Raised letters facing yaw, centred on (cx, base y, cz). Chinese glyphs are square, Latin ones narrower. vertical stacks them. */
export function letters(
  mb,
  str,
  cx,
  y,
  cz,
  size,
  { yaw = 0, hex = 0xfff4dc, depth = 0.18, glow = 90, weight = 0.095, vertical = false, back = 0 } = {},
) {
  const adv = [...str].map((c) => (c === ' ' ? 0.45 : c < '\x7f' ? 0.72 : 1.16)),
    W = adv.reduce((a, b) => a + b, 0) * size;
  let u = -W / 2,
    k = 0;
  mb.push().translate(cx, y, cz).rotateY(yaw).use(hex, M.EMISSIVE, glow);
  for (const c of str) {
    const g = GLYPH[c],
      lat = c < '\x7f',
      gw = (lat ? 0.52 : 1) * size,
      ox = vertical ? -gw / 2 : u + (adv[k] * size - gw) / 2,
      oy = vertical ? (str.length - 1 - k) * size * 1.18 : 0,
      t = size * weight * (lat ? 1.15 : g && g.length > 60 ? 0.78 : 1);
    if (g)
      for (let i = 0; i < g.length; i += 4) {
        let ax = ox + (g[i] / 10) * gw,
          ay = oy + size * (1 - g[i + 1] / 10),
          bx = ox + (g[i + 2] / 10) * gw,
          by = oy + size * (1 - g[i + 3] / 10);
        const l = Math.hypot(bx - ax, by - ay) || 1,
          dx = (bx - ax) / l,
          dy = (by - ay) / l,
          h = t / 2,
          z0 = back,
          z1 = back + depth;
        ax -= dx * h;
        ay -= dy * h;
        bx += dx * h;
        by += dy * h;
        const A = [ax + dy * h, ay - dx * h],
          B = [bx + dy * h, by - dx * h],
          C = [bx - dy * h, by + dx * h],
          D = [ax - dy * h, ay + dx * h],
          q = (p, z) => [p[0], p[1], z];
        mb.quad(q(A, z1), q(B, z1), q(C, z1), q(D, z1));
        for (const [p, r] of [
          [A, B],
          [B, C],
          [C, D],
          [D, A],
        ])
          mb.quad(q(p, z0), q(r, z0), q(r, z1), q(p, z1));
      }
    u += adv[k++] * size;
  }
  mb.pop();
}
/** Name wall: low granite slab with the letters on its front (local +z). */
export function nameWall(mb, x, z, w, h, zh, en, { yaw = 0, hex = 0xe9e3d6, ink = 0x3f5f8c } = {}) {
  mb.push().translate(x, 0, z).rotateY(yaw);
  mb.use(0xb8c0c6, M.STONE).box(-w / 2 - 0.3, 0, -0.75, w / 2 + 0.3, 0.3, 0.75);
  mb.use(hex, M.STONE).box(-w / 2, 0.3, -0.4, w / 2, h, 0.4);
  letters(mb, zh, 0, h * 0.44, 0.4, Math.min(h * 0.42, (w * 0.8) / (zh.length * 1.16)), {
    hex: ink,
    depth: 0.07,
    glow: 0,
  });
  letters(mb, en, 0, h * 0.2, 0.4, h * 0.13, { hex: ink, depth: 0.05, glow: 0 });
  mb.pop();
}
/** Aviation light. */
export function beacon(mb, x, y, z, r = 0.35) {
  mb.use(0xe5522f, M.EMISSIVE, 160).cyl(x, y, z, r, r * 2.2, 6);
}
/** Roof machinery: cooling towers, ducts, plant boxes inside a rectangle. */
export function plant(mb, x0, z0, x1, z1, y, rng, n = 8) {
  const nx = Math.max(1, Math.round((x1 - x0) / 5)),
    nz = Math.max(1, Math.round((z1 - z0) / 5)),
    cx = (x1 - x0) / nx,
    cz = (z1 - z0) / nz;
  let k = 0;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      if (k >= n || rng.chance(0.2)) continue;
      k++;
      const x = x0 + cx * (i + 0.5),
        z = z0 + cz * (j + 0.5),
        t = rng.i(0, 2);
      if (t === 0) {
        mb.use(0xe3e8ec, M.METAL_PANEL).cbox(x, y, z, cx * 0.7, 2.2, cz * 0.7);
        mb.use(0x9fb0bf, M.CORRUGATED).cyl(x, y + 2.2, z, Math.min(cx, cz) * 0.28, 0.6, 10);
      } else if (t === 1) {
        mb.use(0xd3dade, M.CORRUGATED).cbox(x, y + 0.3, z, cx * 0.75, 1.5, cz * 0.5, 'xXyYzZ');
        mb.use(0xaab6c0, M.METAL_PANEL)
          .cbox(x - cx * 0.25, y, z, 0.2, 0.3, cz * 0.45, 'xXzZ')
          .cbox(x + cx * 0.25, y, z, 0.2, 0.3, cz * 0.45, 'xXzZ');
      } else {
        mb.use(0xc9d2d8, M.METAL_PANEL).cyl(x, y, z, Math.min(cx, cz) * 0.3, 2.6, 10);
      }
    }
}
/** Window cleaning crane on a roof: slewing column, jib, cradle ropes. */
export function gantry(mb, x, y, z, yaw, reach, hex = 0xe8eef2) {
  mb.push().translate(x, y, z).rotateY(yaw);
  mb.use(0xc3ccd4, M.METAL_PANEL).cbox(0, 0, 0, 3.2, 1, 3.2);
  mb.use(hex, M.METAL_PANEL).cbox(0, 1, 0, 1.6, 3.4, 1.6, 'xXzZY');
  mb.beam([0, 4.9, -reach * 0.35], [0, 6.2, reach], 0.8, 1);
  mb.use(0xe5522f, M.METAL_PANEL).cbox(0, 4.5, -reach * 0.35 - 0.6, 1.4, 1.8, 1.2, 'xXyYzZ');
  mb.pop();
}

/** Pointed leaf outline, tip to tip along local x. */
export function leafPoly(x, z, len, wid, yaw = 0, n = 9) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    P = [],
    put = (u, v) => P.push([x + u * c + v * s, z - u * s + v * c]);
  for (let i = 0; i < n; i++) {
    const t = i / n;
    put(len * (t - 0.5), (wid / 2) * Math.pow(Math.sin(Math.PI * t), 0.8) * (1 - 0.25 * t));
  }
  for (let i = 0; i < n; i++) {
    const t = 1 - i / n;
    put(len * (t - 0.5), (-wid / 2) * Math.pow(Math.sin(Math.PI * t), 0.8) * (1 - 0.25 * t));
  }
  return P;
}
/** Natural rock. */
export function rock(mb, x, y, z, r, hex = 0xb4bcc2) {
  mb.push()
    .translate(x, y, z)
    .rotateY(x * 3.1 + z)
    .scale(1.3, 0.8, 0.9);
  mb.use(hex, M.STONE).sphere(0, 0, 0, r, 6, 3, { half: true });
  mb.pop();
}
// ---------------------------------------------------------------- life on the squares (lod 0 only)
/** Cafe table with parasol and three chairs. */
export function parasol(mb, x, z, hex, y = 0, yaw = 0) {
  mb.push().translate(x, y, z).rotateY(yaw);
  mb.use(0xe8eef2, M.METAL_PANEL)
    .cyl(0, 0, 0, 0.3, 0.07, 10)
    .cyl(0, 0.07, 0, 0.035, 2.5, 6, { cap: false })
    .cyl(0, 0.7, 0, 0.48, 0.05, 14, { capBottom: true });
  mb.use(hex, M.PLAIN).cyl(0, 2.2, 0, 1.55, 0.5, 8, { r1: 0.05, cap: false, capBottom: true });
  mb.use(0xf4f1ea, M.PLAIN).cyl(0, 2.62, 0, 0.09, 0.14, 6);
  for (let i = 0; i < 3; i++) {
    mb.push()
      .rotateY((i * TAU) / 3 + 0.4)
      .translate(0, 0, 0.95);
    mb.use(0xc99a6a, M.WOOD)
      .box(-0.22, 0.42, -0.22, 0.22, 0.47, 0.22, 'xXyYzZ')
      .box(-0.22, 0.47, 0.17, 0.22, 0.88, 0.21, 'xXzZY');
    mb.use(0x8b98a8, M.METAL_PANEL)
      .box(-0.2, 0, -0.18, -0.16, 0.42, 0.18, 'xXzZ')
      .box(0.16, 0, -0.18, 0.2, 0.42, 0.18, 'xXzZ');
    mb.pop();
  }
  mb.pop();
}
/** Coffee or snack kiosk, 3.4 m wide, counter towards local +z. */
export function kiosk(mb, x, z, yaw, hex, slot) {
  mb.push().translate(x, 0, z).rotateY(yaw);
  mb.use(0xc99a6a, M.WOOD).box(-1.7, 0, -1.2, 1.7, 2.6, 0.7, 'xXzZ');
  mb.use(0xf4f1ea, M.METAL_PANEL)
    .box(-2, 2.6, -1.5, 2, 2.8, 1.4, 'xXyYzZ')
    .box(-1.55, 0.95, 0.7, 1.55, 1.05, 1.15, 'xXyYZ');
  mb.use(0xffe9c0, M.EMISSIVE, 50).quad([-1.4, 1.15, 0.74], [1.4, 1.15, 0.74], [1.4, 2.15, 0.74], [-1.4, 2.15, 0.74]);
  mb.use(0x8f6a4a, M.WOOD)
    .box(-1.5, 1.05, 0.7, -1.4, 2.25, 0.82, 'xXZY')
    .box(1.4, 1.05, 0.7, 1.5, 2.25, 0.82, 'xXZY')
    .box(-0.04, 1.15, 0.74, 0.04, 2.15, 0.82, 'xXZ');
  for (let i = 0; i < 6; i++) {
    const a = -1.8 + i * 0.6;
    mb.use(i % 2 ? 0xf6f3ea : hex, M.PLAIN);
    mb.quad([a, 2.2, 1.95], [a + 0.6, 2.2, 1.95], [a + 0.6, 2.56, 0.76], [a, 2.56, 0.76]);
    mb.quad([a + 0.6, 2.17, 1.95], [a, 2.17, 1.95], [a, 2.53, 0.76], [a + 0.6, 2.53, 0.76]);
  }
  mb.use(hex, M.PLAIN).box(-1.5, 2.8, 0.7, 1.5, 3.55, 0.85, 'xXYzZ');
  mb.sign('h', slot, 0, 3.175, 0.88, 2.6, 0.65);
  mb.use(0xe3e8ec, M.METAL_PANEL).cbox(-0.8, 2.8, -0.7, 0.9, 0.6, 0.8);
  for (const [dx, c] of [
    [-0.9, 0xe0785a],
    [-0.55, 0xf2c14e],
    [0.7, 0x6fb48a],
    [1, 0x5f9fd6],
  ])
    mb.use(c, M.PLAIN).cyl(dx, 1.05, 0.98, 0.07, 0.2, 7);
  mb.use(0x5a6d86, M.PLAIN).box(1.9, 0, 1.2, 2.5, 1, 1.26, 'xXYzZ');
  mb.sign('s', 22, 2.2, 0.6, 1.29, 0.5, 0.5);
  mb.pop();
}
/** Way-finding pylon with a lit map on both sides. */
export function totem(mb, x, z, yaw = 0, hex = 0x3f6fae, slot = 3) {
  mb.push().translate(x, 0, z).rotateY(yaw);
  mb.use(0xb8c0c6, M.STONE).box(-0.62, 0, -0.3, 0.62, 0.16, 0.3);
  mb.use(hex, M.METAL_PANEL).box(-0.45, 0.16, -0.13, 0.45, 2.7, 0.13);
  for (const s of [0, Math.PI]) {
    mb.push().rotateY(s);
    mb.use(0xeaf5ea, M.EMISSIVE, 60).box(-0.36, 0.85, 0.13, 0.36, 1.85, 0.16, 'xXyYZ');
    for (const [a, b, c, d, k] of [
      [-0.3, 1.3, 0.05, 1.4, 0x8fbbe0],
      [-0.05, 0.92, 0.04, 1.27, 0x9ccd78],
      [0.12, 1.05, 0.3, 1.7, 0xe9d9c3],
      [-0.3, 1.5, 0.04, 1.75, 0xe9d9c3],
    ])
      mb.use(k, M.PLAIN).quad([a, b, 0.18], [c, b, 0.18], [c, d, 0.18], [a, d, 0.18]);
    mb.sign('s', slot, 0, 2.25, 0.16, 0.6, 0.6);
    mb.pop();
  }
  mb.pop();
}
/** Pole with a long cloth banner. */
export function banner(mb, x, z, hex, y = 0, h = 6.5, yaw = 0) {
  mb.push().translate(x, y, z).rotateY(yaw);
  mb.use(0xe8eef2, M.METAL_PANEL)
    .cyl(0, 0, 0, 0.2, 0.3, 8)
    .cyl(0, 0.3, 0, 0.07, h - 0.3, 6)
    .box(0.05, h - 0.35, -0.03, 1.35, h - 0.28, 0.03, 'XyYzZ');
  mb.use(hex, M.PLAIN).box(0.15, h - 3.6, -0.025, 1.25, h - 0.35, 0.025, 'xXyzZ');
  mb.use(0xf6f3ea, M.PLAIN);
  for (const s of [0, Math.PI]) {
    mb.push()
      .translate(0.7, h - 1.3, 0)
      .rotateY(s);
    circle(0.32, 12).forEach((a, i, C) => {
      const b = C[(i + 1) % 12];
      mb.tri([0, 0, 0.05], [b[0], b[1], 0.05], [a[0], a[1], 0.05]);
    });
    mb.pop();
  }
  mb.pop();
}
/** Inlaid paving strips along z between two z values, `skip(x, z)` keeps them clear of other inlays. */
export function strips(mb, x0, x1, step, w, z0, z1, hex, skip) {
  mb.use(hex, M.PAVING);
  for (let x = x0; x <= x1; x += step)
    if (!skip || !skip(x, (z0 + z1) / 2)) mb.box(x - w / 2, 0, z0, x + w / 2, 0.03, z1, 'Y');
}

// ================================================================================================ the tower
const GL = 0x93c8f0,
  WH = 0xf4f1ea,
  GOLD = 0xecd5a6,
  SL = 3.4,
  RC = 2; // slot half width and depth
/** Notched square: half size a, corner notch n, garden slot in the middle of each face. 7 points a side. */
function plan(a, n) {
  const c = a - n,
    S = [
      [-c, c],
      [-c, a],
      [-SL, a],
      [-SL, a - RC],
      [SL, a - RC],
      [SL, a],
      [c, a],
    ],
    P = [];
  for (let k = 0; k < 4; k++)
    for (const [x, z] of S) P.push(k === 0 ? [x, z] : k === 1 ? [z, -x] : k === 2 ? [-x, -z] : [-z, x]);
  return P;
}
const TIERS = [
  [26, 150, 31, 30, 5],
  [158, 274, 27, 26, 5.2],
  [282, 378, 22.9, 21.9, 5.4],
  [386, 458, 18.8, 18, 5.6],
];
const faceOf = (i) => i % 7;
function tower(mb, lod, rng) {
  const L0 = lod === 0;
  TIERS.forEach(([y0, y1, a0, a1, n], t) => {
    const A = plan(a0, n),
      B = plan(a1, n),
      nf = Math.round((y1 - y0) / 4),
      v = t * 40;
    mb.setSeed(20).color(L0 ? GL : 0xaed3f0);
    side(mb, A, y0, B, y1, {
      mat: M.CURTAIN_BLUE,
      bay: 3,
      nf,
      v0: v,
      skip: (i) => {
        const f = faceOf(i);
        return f >= 2 && f <= 4;
      },
    });
    mb.color(0xc9e6f6);
    side(mb, A, y0, B, y1, {
      mat: M.CURTAIN_GRID,
      bay: 2.3,
      nf,
      v0: v,
      skip: (i) => {
        const f = faceOf(i);
        return f < 2 || f > 4;
      },
    });
    // supercolumn in each notch
    mb.use(WH, M.STONE);
    for (let k = 0; k < 4; k++) {
      mb.push().rotateY((k * Math.PI) / 2);
      const q = (a) => {
        const c = a - n;
        return [c - 0.4, c - 0.4, c + n * 0.74, c + n * 0.74];
      };
      shaft(mb, q(a0), y0, q(a1), y1 + 1.6, true);
      mb.pop();
    }
    // vertical blades and floor edges
    const deep = L0 ? 0.55 : 0.6;
    mb.use(WH, M.METAL_PANEL);
    A.forEach((p, i) => {
      const f = faceOf(i);
      if (f !== 1 && f !== 5) return;
      const j = (i + 1) % 28,
        q = A[j],
        P = B[i],
        Q = B[j],
        L = Math.hypot(q[0] - p[0], q[1] - p[1]),
        nb = Math.round(L / 3),
        dx = (q[0] - p[0]) / L,
        dz = (q[1] - p[1]) / L,
        step = L0 ? 1 : nb;
      for (let k = 0; k <= nb; k += step) {
        const s = k / nb,
          e = k === 0 || k === nb ? (k ? -0.3 : 0.3) : 0,
          big = k === 0 || k === nb;
        blade(
          mb,
          lerp(p[0], q[0], s) + dx * e,
          lerp(p[1], q[1], s) + dz * e,
          y0,
          lerp(P[0], Q[0], s) + dx * e,
          lerp(P[1], Q[1], s) + dz * e,
          y1,
          -dz,
          dx,
          big ? 0.6 : 0.2,
          big ? deep + 0.25 : deep,
          'tb',
        );
      }
    });
    if (L0) {
      mb.use(0xdfeaf2, M.METAL_PANEL);
      for (let k = 1; k < nf; k++) {
        const y = y0 + (y1 - y0) * (k / nf),
          P = mixPoly(A, B, k / nf),
          O = inset(P, -0.16);
        hoop(mb, O, P, y - 0.28, y + 0.28, 'otb');
      }
    }
    // light lines in the slot corners
    mb.setSeed(21).use(0xfff3d6, M.EMISSIVE, 60);
    for (let k = 0; k < 4; k++) {
      mb.push().rotateY((k * Math.PI) / 2);
      const w = L0 ? 0.25 : 0.6;
      for (const s of [-1, 1])
        blade(mb, s * (SL - 0.4), a0 - RC, y0, s * (SL - 0.4), a1 - RC, y1, 0, 1, w, L0 ? 0.3 : 0.35, 't');
      mb.pop();
    }
    // sky gardens in the slots
    if (L0)
      for (let k = 0; k < 4; k++) {
        mb.push().rotateY((k * Math.PI) / 2);
        const N = Math.round((y1 - y0) / 12);
        for (let g = 0; g < N; g++) {
          const s = g / N,
            y = y0 + 0.6 + (y1 - y0) * s,
            a = lerp(a0, a1, s) - RC;
          mb.use(WH, M.CONCRETE)
            .box(-SL + 0.02, y - 0.4, a, SL - 0.02, y, a + RC + 0.5, 'yYZ')
            .box(-SL + 0.02, y, a + RC + 0.2, SL - 0.02, y + 0.7, a + RC + 0.44, 'zYZ');
          const g1 = leaf(rng);
          for (let q = 0; q < 3; q++) bush(mb, -2 + q * 2 + rng.f(-0.3, 0.3), y + 0.1, a + 1.25, rng.f(0.75, 1.1), g1);
        }
        mb.pop();
      }
    // terrace, cornice, refuge zone with belt truss
    mb.setSeed(22);
    const C = inset(B, -0.75),
      I = inset(B, 0.35);
    mb.use(0xc9d3d6, M.ROOF_FLAT).poly(I, y1);
    mb.use(WH, M.METAL_PANEL);
    hoop(mb, C, I, y1 - 0.7, y1 + 1.3, 'ot');
    if (L0) ring(mb, C, B, y1 - 0.7, false);
    if (L0) hoop(mb, I, I, y1, y1 + 1.3, 'i');
    if (t === 3) return;
    const N = TIERS[t + 1],
      E = plan(N[2] - 1.4, N[4]),
      T = plan(N[2], N[4]),
      z = N[0];
    mb.color(0xb9cddd);
    side(mb, E, y1, E, z, { mat: M.LOUVER, bay: 2.8, nf: 2, v0: 0 });
    mb.use(WH, M.CONCRETE);
    ring(mb, T, E, z, false);
    mb.use(WH, M.METAL_PANEL);
    for (let k = 0; k < 4; k++) {
      mb.push().rotateY((k * Math.PI) / 2);
      mb.use(WH, M.METAL_PANEL);
      const zz = N[2] - 1.4,
        c = N[2] - N[4];
      shaft(mb, [c - 0.4, c - 0.4, c + 3.4, c + 3.4], y1, [c - 0.4, c - 0.4, c + 3.4, c + 3.4], z);
      for (const s of [-1, 1]) {
        const xa = SL,
          xb = c,
          xm = (xa + xb) / 2,
          Z = zz + (L0 ? 0.35 : 0.42),
          w = 0.7;
        for (const [p, q] of [
          [xa, xm],
          [xb, xm],
        ])
          mb.beam([s * p, y1 + 0.2, Z], [s * q, z - 0.3, Z], 0.6, w, false);
        if (L0) mb.beam([s * xa, (y1 + z) / 2, zz + 0.1], [s * xb, (y1 + z) / 2, zz + 0.1], 0.3, 0.4, false);
      }
      if (L0) {
        const e = lerp(a1, N[2] - 1.4, 0.5);
        for (let q = -3; q <= 3; q++) {
          if (!q) continue;
          const x = q * (c / 3.4);
          if (q % 2) gardenTree(mb, x, y1, e, rng.f(3.6, 5), rng, 0, rng.chance(0.3) ? 'sakura' : 'round');
          else {
            mb.use(0xd9d4cc, M.CONCRETE).cbox(x, y1, e + 0.4, 3.4, 0.5, 1);
            const g = leaf(rng);
            for (let u = 0; u < 3; u++) bush(mb, x - 1.1 + u * 1.1, y1 + 0.45, e + 0.4, 0.55, g);
          }
        }
      }
      mb.pop();
    }
  });
  crown(mb, lod, rng);
}
/** Four petals: glazed screens whose top edge is an arch, leaning in, open at the corners; a lantern floor stands inside. */
function crown(mb, lod, rng) {
  const L0 = lod === 0,
    Y = 458,
    a = 18,
    W = 12.2,
    n = L0 ? 16 : 8,
    m = L0 ? 8 : 2,
    top = (x) => 526.5 - 31 * Math.pow(Math.abs(x) / W, 2.5),
    zAt = (y) => a - 0.9 - 4.2 * Math.pow((y - Y) / 70, 1.7);
  mb.setSeed(24);
  for (let k = 0; k < 4; k++) {
    mb.push().rotateY((k * Math.PI) / 2);
    const P = (i, j, o) => {
        const x = -W + (2 * W * i) / n,
          y = Y + ((top(x) - Y) * j) / m;
        return [x, y, zAt(y) + o];
      },
      rows = 16;
    mb.color(0xfaf0d6).mat(M.CURTAIN_WARM, 14, 43);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const u0 = (i * 16) / n,
          u1 = ((i + 1) * 16) / n,
          v0 = (j * rows) / m,
          v1 = ((j + 1) * rows) / m;
        mb.quad(P(i, j, 0), P(i + 1, j, 0), P(i + 1, j + 1, 0), P(i, j + 1, 0), [
          [u0, v0],
          [u1, v0],
          [u1, v1],
          [u0, v1],
        ]);
        mb.quad(P(i + 1, j, -0.5), P(i, j, -0.5), P(i, j + 1, -0.5), P(i + 1, j + 1, -0.5), [
          [u1, v0],
          [u0, v0],
          [u0, v1],
          [u1, v1],
        ]);
      }
    mb.use(WH, M.METAL_PANEL);
    const F = (i, e, w) => {
      const x = -W + (2 * W * i) / n + e;
      for (let j = 0; j < m; j++) {
        const y0 = Y + ((top(x) - Y) * j) / m,
          y1 = Y + ((top(x) - Y) * (j + 1)) / m;
        blade(mb, x, zAt(y0), y0, x, zAt(y1), y1, 0, 1, w, w > 0.4 ? 1 : 0.7, j === m - 1 ? 't' : '');
      }
    };
    if (L0) for (let i = 1; i < n; i++) F(i, 0, i === n / 2 ? 0.01 : 0.24);
    // rim that follows the arch and runs down both edges
    mb.use(GOLD, M.EMISSIVE, 6);
    for (let i = 0; i < n; i++) {
      const p = P(i, m, -0.25),
        q = P(i + 1, m, -0.25);
      mb.beam([p[0], p[1] + 0.5, p[2]], [q[0], q[1] + 0.5, q[2]], L0 ? 1.7 : 1.9, 1.3, i === 0 || i === n - 1);
    }
    for (const s of [-1, 1])
      for (let j = 0; j < m; j++) {
        const p = P(s < 0 ? 0 : n, j, -0.25),
          q = P(s < 0 ? 0 : n, j + 1, -0.25);
        mb.beam([p[0] + s * 0.4, p[1], p[2]], [q[0] + s * 0.4, q[1], q[2]], 0.9, 1.9, false);
      }
    if (L0) beacon(mb, 0, 527.6, zAt(526) - 0.3, 0.3);
    // line of light in the axis
    mb.use(0xfff0c4, M.EMISSIVE, 130);
    for (let j = 0; j < m; j++) {
      const y0 = Y + 1.4 + ((top(0) - Y - 2.4) * j) / m,
        y1 = Y + 1.4 + ((top(0) - Y - 2.4) * (j + 1)) / m;
      blade(mb, 0, zAt(y0), y0, 0, zAt(y1), y1, 0, 1, 1.1, 0.95, j === m - 1 ? 't' : j ? '' : 'b');
    }
    if (L0) {
      mb.use(0xe6eef2, M.METAL_PANEL);
      for (let r = 1; r < 6; r++) {
        const y = Y + r * 10;
        const x = W * Math.pow(Math.max(0, (526.5 - y - 1) / 31), 1 / 2.5);
        const X = Math.min(W - 0.5, x);
        mb.box(-X, y - 0.2, zAt(y) - 0.02, X, y + 0.2, zAt(y) + 0.42, 'yYZ');
        mb.beam([-X, y, zAt(y) - 0.8], [X, y, zAt(y) - 0.8], 0.4, 0.5, false);
      }
      for (const x of [-7, 0, 7]) {
        mb.beam([x, 474, zAt(474) - 0.6], [x, 474, 9.6], 0.4, 0.5, false);
        if (x === 0) mb.beam([x, 492, zAt(492) - 0.6], [x, 492, 9.6], 0.4, 0.5, false);
      }
    }
    mb.pop();
  }
  // lantern
  mb.setSeed(25).color(0xe6f2f8);
  mb.facadeBox(-9.6, -9.6, 9.6, 9.6, Y, 498.5, M.CURTAIN_WARM, 2.4, 4.5, 0xf6e7c2, 60);
  mb.use(WH, M.CONCRETE);
  const R = rect(-9.6, -9.6, 9.6, 9.6),
    O = inset(R, -0.7);
  hoop(mb, O, R, 497.5, 499.1, 'ob');
  mb.use(0xcfd8dc, M.ROOF_FLAT).poly(O, 499.1);
  mb.color(0xd3dde4).facadeBox(-5.6, -5.6, 5.6, 5.6, 499.1, 512.6, M.CURTAIN_WARM, 2.3, 4.5, 0xf6e7c2, 80);
  mb.use(GOLD, M.EMISSIVE, 6);
  hoop(mb, rect(-6.1, -6.1, 6.1, 6.1), rect(-5.6, -5.6, 5.6, 5.6), 512, 513.2, 'ob');
  mb.use(0xc3ccd2, M.ROOF_FLAT).poly(rect(-6.1, -6.1, 6.1, 6.1), 513.2);
  if (L0) {
    plant(mb, -9, -9.4, 9, -6.2, 499.1, rng, 4);
    plant(mb, -9, 6.2, 9, 9.4, 499.1, rng, 4);
    gantry(mb, 0, 513.2, 0, 0.785, 8);
    mb.use(0xe8eef2, M.METAL_PANEL).cyl(-4, 513.2, -4, 0.12, 9, 6).cyl(4.4, 513.2, -4, 0.1, 7, 6);
    beacon(mb, -4, 522.2, -4);
  }
}
function base(mb, lod) {
  const L0 = lod === 0,
    H = 26,
    A = plan(31, 5);
  mb.setSeed(30);
  // lobby: cable net glass 18 m high behind a colonnade, transfer band above
  const G = plan(28.4, 5);
  mb.color(0xbfe0f4);
  side(mb, G, 0, G, 21, { mat: M.CURTAIN_GRID, bay: 2.6, nf: 7, v0: 200 });
  mb.use(WH, M.STONE);
  const O = inset(A, -0.5);
  hoop(mb, O, G, 21, H, 'otb');
  for (let k = 0; k < 4; k++) {
    mb.push().rotateY((k * Math.PI) / 2);
    mb.setSeed(31).use(WH, M.STONE);
    // the supercolumns spread like roots
    shaft(mb, [25.4, 25.4, 34.4, 34.4], 0, [25.6, 25.6, 31.4, 31.4], 20);
    shaft(mb, [25.6, 25.6, 31.4, 31.4], 20, [25.6, 25.6, 29.7, 29.7], 60, true);
    mb.use(0xb7c3cc, M.STONE).box(24.9, 0, 24.9, 34.9, 0.7, 34.9);
    mb.use(WH, M.STONE);
    for (const x of [-21, -13, -6.2, 6.2, 13, 21])
      if (L0) {
        mb.cyl(x, 0.5, 30.2, 0.75, 20.5, 14, { cap: false });
        mb.use(0xb7c3cc, M.STONE).cbox(x, 0, 30.2, 2.2, 0.5, 2.2);
        mb.use(WH, M.STONE);
      } else mb.cbox(x, 0, 30.2, 1.4, 21, 1.4, 'xXzZ');
    if (L0) {
      mb.use(GOLD, M.METAL_PANEL);
      for (let x = -25; x <= 25; x += 1.25)
        if (Math.abs(x) > 0.1) mb.cbox(x, 21.6, 31.5 + 0.2, 0.14, 3.8, 0.4, 'xXyYZ');
      mb.use(0xe8f0f4, M.METAL_PANEL);
      for (const y of [6, 12, 18])
        for (const s of [-1, 1]) mb.box(s * SL, y - 0.12, 28.4, s * 23.4, y + 0.12, 28.75, 'yYZ');
    }
    // entrance in the slot axis
    if (L0) {
      const z = 26.4;
      doors(mb, 0, z, 5.4, 4.2, 4);
      drum(mb, -7.5, 30.2, 1.6, 3);
      drum(mb, 7.5, 30.2, 1.6, 3);
      mb.use(WH, M.METAL_PANEL);
      const y = 5.4;
      mb.box(-10.5, y, 28.6, 10.5, y + 0.5, 37.2, 'xXyYZ');
      mb.use(0xfff0cf, M.EMISSIVE, 60);
      for (let q = -4; q <= 4; q++) mb.box(q * 2.2 - 0.3, y - 0.06, 31.8, q * 2.2 + 0.3, y - 0.02, 36.6, 'y');
      mb.use(GOLD, M.METAL_PANEL).box(-10.8, y - 0.1, 37.2, 10.8, y + 0.7, 37.5, 'xXyYZ');
      for (const s of [-1, 1]) mb.beam([s * 8.6, y + 0.5, 36.4], [s * 8.6, 13, 30.6], 0.16, 0.16, false);
      if (k === 0) letters(mb, '霁海环球中心', 0, y + 0.75, 37.3, 1.5, { depth: 0.2, hex: 0x5f9fe8, glow: 40 });
    } else mb.use(WH, M.METAL_PANEL).box(-10.8, 5.3, 28.4, 10.8, 6.1, 37.5, 'xXyYZ');
    mb.pop();
  }
}
function galleria(mb, lod, rng) {
  // four storey shopping wing with a roof garden, linked to the tower at two levels
  const L0 = lod === 0,
    x0 = -57,
    x1 = -35,
    z0 = -46,
    z1 = 32;
  mb.setSeed(40);
  mb.color(0xf2e8d8);
  mb.facadeBox(x0, z0, x1, z1, 0, 5, M.STORE_GLASS, 4.4, 5, 0xf2e8d8);
  const P = rect(x0, z0, x1, z1),
    O = inset(P, -0.9);
  mb.use(WH, M.STONE);
  hoop(mb, O, P, 5, 5.7, 'otb');
  mb.facadeBox(x0 + 1.2, z0 + 1.2, x1 - 1.2, z1 - 1.2, 5.7, 18, M.CURTAIN_WARM, 3, 4.1, 0xe9d9c3, 3);
  mb.use(WH, M.STONE).poly(P, 5.7);
  const T = inset(P, 0.2),
    I = inset(P, 0.7);
  hoop(mb, T, I, 17.2, 19.2, 'ot');
  hoop(mb, T, I, 18, 19.2, 'i');
  ring(mb, T, inset(P, 1.2), 17.2, false);
  mb.use(0xb9cfae, M.ROOF_FLAT).poly(I, 18);
  mb.use(0xe3cba6, M.WOOD);
  const nz = L0 ? 34 : 0;
  for (let i = 0; i <= nz; i++) {
    const z = z0 + 1.6 + ((z1 - z0 - 3.2) * i) / nz;
    if (!L0) break;
    mb.box(x1 - 1.2, 6.2, z - 0.1, x1 - 0.7, 17, z + 0.1, 'yYXzZ');
    mb.box(x0 + 0.7, 6.2, z - 0.1, x0 + 1.2, 17, z + 0.1, 'yYxzZ');
  }
  // links over the lane
  for (const z of [-22, 6]) {
    mb.color(0xcfe8f6);
    mb.facade(-35, z + 2.4, -25.4, z + 2.4, 8.2, 12, M.CURTAIN_GRID, 1.9, 3.8);
    mb.facade(-25.4, z - 2.4, -35, z - 2.4, 8.2, 12, M.CURTAIN_GRID, 1.9, 3.8);
    mb.use(WH, M.METAL_PANEL)
      .box(-35.6, 7.6, z - 2.6, -25, 8.2, z + 2.6, 'yzZ')
      .box(-35.6, 12, z - 2.6, -25, 12.5, z + 2.6, 'YzZ');
  }
  if (!L0) {
    mb.use(0x6fb45c, M.LEAVES);
    for (let i = 0; i < 6; i++) mb.sphere(-46 + (i % 2) * 9 - 4, 20.4, z0 + 8 + i * 12, 2.6, 5, 3);
    return;
  }
  // roof garden: beds, pergola, paths, stair head
  for (let i = 0; i < 6; i++) {
    const z = z0 + 5 + i * 12.6;
    bed(mb, rect(x0 + 2.4, z, x0 + 8.4, z + 9), 18, 0.55, rng, 0, { n: 14 });
    bed(mb, rect(x1 - 7.8, z, x1 - 2.2, z + 9), 18, 0.55, rng, 0, { n: 12 });
    gardenTree(mb, x0 + 5.4, 18.4, z + rng.f(2, 7), rng.f(4, 5.5), rng, 0, i % 3 === 1 ? 'sakura' : 'round');
    gardenTree(mb, x1 - 5, 18.4, z + rng.f(2, 7), rng.f(3.6, 5), rng, 0, i % 3 === 2 ? 'column' : 'round');
    if (i % 2) seat(mb, -46, z + 4, 2.6, Math.PI / 2, 18);
  }
  mb.use(0xf4f1ea, M.WOOD);
  for (let i = 0; i <= 10; i++) {
    const z = -20 + i * 1.8;
    mb.box(-48.4, 20.8, z - 0.1, -43, 21, z + 0.1, 'xXyYzZ');
    if (i % 5 === 0) for (const x of [-48, -43.4]) mb.cbox(x, 18, z, 0.2, 2.8, 0.2, 'xXzZ');
  }
  mb.color(0xe3e8ec).facadeBox(-49, 24, -43, 30, 18, 21.4, M.WIN_SMALL, 3, 3.4);
  mb.use(0xc3ccd2, M.ROOF_FLAT).box(-49.3, 21.4, 23.7, -42.7, 21.8, 30.3, 'xXyYzZ');
  // shop fronts to the street side and awnings
  for (let i = 0; i < 9; i++) {
    const z = z0 + 6 + i * 8.2;
    mb.use([0xe0785a, 0x5f9fd6, 0xf2c14e, 0x6fb48a][i % 4], M.PLAIN);
    mb.quad([x0 - 1.5, 3.2, z - 2], [x0 - 1.5, 3.2, z + 2], [x0 - 0.02, 4.1, z + 2], [x0 - 0.02, 4.1, z - 2]);
    mb.quad([x0 - 1.5, 3.17, z + 2], [x0 - 1.5, 3.17, z - 2], [x0 - 0.02, 4.07, z - 2], [x0 - 0.02, 4.07, z + 2]);
    mb.sign('h', 40 + i * 7, x1 + 0.12, 4.35, z, 3.6, 0.9, Math.PI / 2);
  }
  for (let i = 0; i < 8; i++) {
    const z = z0 + 9 + i * 8.8;
    mb.use(0xe3ded4, M.STONE).cbox(-32.6, 0, z, 1.2, 0.6, 3.2);
    const g = leaf(rng);
    for (let k = 0; k < 3; k++) bush(mb, -32.6, 0.55, z - 1 + k, 0.55, g);
    mb.bladeSign('v', 11 + i * 9, x1 + 0.95, 7.9, z + 3.4, 0.9, 3.4, 0.3);
    mb.use(0xc3ccd4, M.METAL_PANEL).box(x1 - 1.2, 9.2, z + 3.36, x1 + 0.8, 9.28, z + 3.44, 'yYzZ');
  }
  doors(mb, -46, z1, 5, 3.4, 4);
  mb.sign('h', 12, -46, 7.6, z1 - 1.05, 8, 2);
}
function grounds(mb, lod, rng, out) {
  const L0 = lod === 0;
  mb.setSeed(50); // tower axis at x 6, z -8
  const bands = [];
  for (let i = 0; i < 6; i++) bands.push([-58, 30.6 + i * 4 + (i ? 0 : 0.6), 58, 31.9 + i * 4, 0xcfd4d6]);
  pad(mb, 120, 110, 0xe3ddd1, lod, L0 ? bands.slice(1) : [bands[2], bands[4]]);
  // back lane: drop off with canopy, taxis
  mb.use(0x9aa1ab, M.ASPHALT).box(-34, 0, -54, 59, lod ? 0.1 : 0.04, -47, lod ? 'Y' : 'xXzZY');
  mb.use(WH, M.METAL_PANEL).box(-6, 5.2, -53.6, 18, 5.8, -42.5, 'xXyYzZ');
  for (const x of [-4, 6, 16]) mb.use(0xc3ccd4, M.METAL_PANEL).cbox(x, 0.04, -46.2, 0.5, 5.16, 0.5, 'xXzZ');
  if (L0) {
    mb.use(0xf8f8f4, M.PLAIN);
    for (let x = -30; x < 57; x += 6) mb.box(x, 0.04, -50.6, x + 3, 0.075, -50.45, 'Y');
    for (const x of [-10, -2, 25]) out.inst('taxi', x, 0.04, -52.2, Math.PI / 2, 1, 3 + x);
    out.inst('car_sedan', 38, 0.04, -48.8, -Math.PI / 2, 1, 7);
    for (let x = -30; x <= 54; x += 3) bollardLight(mb, x, -46.4);
    mb.use(0xfff0cf, M.EMISSIVE, 60);
    for (let i = 0; i < 5; i++) mb.box(-3.5 + i * 4.6, 5.14, -52, -2.5 + i * 4.6, 5.17, -44, 'y');
  }
  // east garden: water with stepping stones and birch-like trees
  const pool = [
    [46, 20],
    [57, 20],
    [57, -40],
    [49, -40],
    [46, -24],
    [48, -8],
    [45, 6],
  ];
  mb.use(0xe9e4d8, M.STONE);
  const pin = inset(pool, 0.5);
  hoop(mb, pool, pin, 0, 0.5, L0 ? 'ot' : 't');
  if (L0) hoop(mb, pin, pin, 0.32, 0.5, 'i');
  mb.use(0x6fbcec, M.WATER_STILL).poly(pin, 0.32);
  if (L0) {
    mb.use(0xd8d5cc, M.STONE);
    for (let i = 0; i < 9; i++) mb.cyl(47.6 + i * 1.1, 0.32, -14 + (i % 2) * 0.8, 0.55, 0.16, 10);
    mb.use(0xf4fbff, M.PLAIN);
    for (let i = 0; i < 7; i++) mb.cyl(52 + (i % 2), 0.32, -34 + i * 7.6, 0.09, 1.6 + (i % 3) * 0.6, 5, { r1: 0.02 });
    for (let i = 0; i < 8; i++) seat(mb, 43.4, -36 + i * 7, 2.4, Math.PI / 2);
  }
  for (let i = 0; i < 8; i++)
    bigTree(out, mb, i % 3 === 1 ? 'tree_sakura' : 'tree_zelkova', 57.9, -42 + i * 9, rng.f(7, 9), rng, lod);
  // front plaza: fountain ring, tree rows in beds, name wall, sculpture
  const f = circle(7.5, L0 ? 40 : 14, 6, 41),
    g = inset(f, 0.6);
  mb.use(0xe9e4d8, M.STONE);
  hoop(mb, f, g, 0, 0.55, L0 ? 'ot' : 't', { soft: true });
  if (L0) hoop(mb, g, g, 0.36, 0.55, 'i', { soft: true });
  mb.use(0x6fbcec, M.WATER_STILL).poly(g, 0.36);
  // sculpture: a ring of light over the water, the sun breaking through
  const S = [];
  const sn = L0 ? 44 : 14;
  for (let i = 0; i <= sn; i++) {
    const a = (i / sn) * TAU;
    S.push([6 + Math.cos(a) * 4.2, 5.1 + Math.sin(a) * 4.2, 41 + Math.sin(a) * 1.1]);
  }
  mb.use(GOLD, M.METAL_PANEL).tube(S, 0.34, L0 ? 8 : 4);
  mb.use(0xb7c3cc, M.STONE).cyl(6, 0.36, 40, 0.9, 0.7, 10);
  if (L0) {
    mb.use(0xf4fbff, M.PLAIN);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      mb.cyl(6 + Math.cos(a) * 5.7, 0.36, 41 + Math.sin(a) * 5.7, 0.08, 1.5, 5, { r1: 0.02 });
    }
  }
  for (const [x, w] of [
    [-50, 12],
    [-33, 12],
    [-16, 12],
    [28, 12],
    [45, 12],
  ]) {
    bed(mb, rect(x, 45.6, x + w, 50.6), 0, 0.5, rng, lod, { n: 16 });
    for (const t of [0.22, 0.78]) bigTree(out, mb, 'tree_zelkova', x + w * t, 48.1, rng.f(8, 10), rng, lod, 0.38);
    if (L0) {
      seat(mb, x + 3, 45, 2.4);
      seat(mb, x + 9, 45, 2.4);
    }
  }
  if (L0) {
    nameWall(mb, -19, 40, 13, 3, '霁海环球中心', 'SEIKAI GLOBAL CENTER');
    for (let i = 0; i < 4; i++)
      strips(mb, -55, 57, 5.6, 0.45, 35.9 + i * 4, 38.6 + i * 4, 0xd2c3a8, (x, z) => Math.hypot(x - 6, z - 41) < 9); // cross joints between the bands
    // cafe on the west side of the square, stalls, way-finding, banners along the kerb
    kiosk(mb, -40, 41.6, 0.35, 0x3f8f7a, 22);
    for (const [x, z, c] of [
      [-34.5, 43.2, 0],
      [-31, 40.6, 1],
      [-35.2, 39, 1],
      [-45.4, 43.4, 1],
      [-47, 40, 0],
    ])
      parasol(mb, x, z, c ? 0xf4f1ea : 0x5fae96, 0, x);
    kiosk(mb, 51, 40.6, -0.5, 0xe0785a, 9);
    for (const [x, z, c] of [
      [47, 43, 0],
      [55.4, 42.8, 1],
      [46, 39, 1],
    ])
      parasol(mb, x, z, c ? 0xf4f1ea : 0xef9a6e, 0, x);
    totem(mb, -9.5, 44, 0.2);
    totem(mb, 23.5, 36, -0.4);
    for (let i = 0; i < 9; i++) if (i !== 5) banner(mb, -51.4 + i * 12, 51.6, [0x3f7fcf, 0x3fa58f, 0xef8a5a][i % 3]);
    for (let x = -54; x <= 54; x += 12) {
      mast(mb, x, 52.6);
      if (x < 54) mast(mb, x + 6, 36.2, 5);
    }
    for (let i = 0; i < 24; i++) {
      const x = -57 + i * 5;
      if (Math.abs(x - 6) > 9) out.inst('bollard', x, 0, 54.3);
    }
    for (const [x, z] of [
      [20, 45],
      [-4, 45],
      [40, 33],
      [-24, 34],
    ])
      out.inst('bin', x, 0, z);
    // flag poles
    for (let i = 0; i < 5; i++) {
      const x = 30 + i * 2.6;
      mb.use(0xe8eef2, M.METAL_PANEL).cyl(x, 0, 38, 0.07, 11, 6);
      mb.use([0x3f7fcf, 0xf4f1ea, 0xe5522f, 0xf4f1ea, 0x3fa58f][i], M.PLAIN).box(
        x + 0.07,
        8.9,
        37.97,
        x + 2.2,
        10.6,
        38.03,
        'XyYzZ',
      );
    }
    hedge(mb, -57, 33.6, -49, 33.6, 0, 0.9, 0.8);
    for (let i = 0; i < 12; i++) out.inst('bicycle_parked', -56 + i * 0.7, 0, 38.5, 0, 1, i);
  }
}
export default {
  build(mb, lod, rng, { out }) {
    grounds(mb, lod, rng, out);
    galleria(mb, lod, rng);
    mb.push().translate(6, 0, -8);
    base(mb, lod);
    tower(mb, lod, rng);
    mb.pop();
    out.block({ x: 6, z: -8, yaw: 0, w: 58, d: 58, y0: 0, y1: 460 });
    out.block({ x: -46, z: -7, yaw: 0, w: 22, d: 78, y0: 0, y1: 18 });
  },
};
