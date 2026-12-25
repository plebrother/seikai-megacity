// 鹿野博物馆群 Shikano Museums: national museum (concrete halls under imperial-crown tile roofs), 旧奏鸣馆 with green copper
// domes, modern art museum (stacked boxes, ramp drum), curved glass annex, fountain square, sculpture lawns.
// The first part is a small kit of outdoor furniture and surface helpers that opera_house.js and observatory.js use too.
import { M } from '../../core/matids.js';
const PI = Math.PI,
  TAU = PI * 2,
  LEAF = [0x6fb45c, 0x5ba35a, 0x7fbf63, 0x63ab5e, 0x8cc66e],
  ROSE = [0xf7c6d6, 0xf4b6ca, 0xfbd7e2];

// ---------------------------------------------------------------- kit
/** Smooth surface P(u,v) -> [x,y,z], u and v in 0..1. Seen from the side of dP/du x dP/dv (flip for the other side).
 *  Normals use one-sided differences at the borders, so patches that meet in a crease keep it. */
export function patch(mb, P, nu, nv, { flip = false, uv, col } = {}) {
  const base = mb.nv,
    e = 2e-3,
    hi = (t) => Math.min(1, t + e),
    lo = (t) => Math.max(0, t - e);
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const u = i / nu,
        v = j / nv,
        p = P(u, v),
        a = P(hi(u), v),
        b = P(lo(u), v),
        c = P(u, hi(v)),
        d = P(u, lo(v));
      const x1 = a[0] - b[0],
        y1 = a[1] - b[1],
        z1 = a[2] - b[2],
        x2 = c[0] - d[0],
        y2 = c[1] - d[1],
        z2 = c[2] - d[2],
        s = flip ? -1 : 1,
        q = uv ? uv(u, v) : [p[0] + p[2], p[1]];
      if (col) mb.color(col(u, v));
      mb.v(p[0], p[1], p[2], s * (y1 * z2 - z1 * y2), s * (z1 * x2 - x1 * z2), s * (x1 * y2 - y1 * x2), q[0], q[1]);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const k = base + j * (nu + 1) + i,
        l = k + nu + 1;
      if (flip) {
        mb.i3(k, l, k + 1);
        mb.i3(k + 1, l, l + 1);
      } else {
        mb.i3(k, k + 1, l);
        mb.i3(k + 1, l + 1, l);
      }
    }
}
/** Square bar between two points, w sideways, h up. (Own version: MeshBuilder.beam winds its faces inwards.) */
export function bar(mb, a, b, w, h = w, ends = true) {
  const D = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    L = Math.hypot(...D);
  if (L < 1e-5) return;
  const [dx, dy, dz] = D.map((v) => v / L),
    l = Math.hypot(dx, dz),
    sx = l < 1e-4 ? 1 : -dz / l,
    sz = l < 1e-4 ? 0 : dx / l,
    u = [-sz * dy, sz * dx - sx * dz, sx * dy];
  const P = (p, s, t) => [
      p[0] + (sx * s * w + u[0] * t * h) / 2,
      p[1] + (u[1] * t * h) / 2,
      p[2] + (sz * s * w + u[2] * t * h) / 2,
    ],
    R = (p) => [P(p, -1, -1), P(p, 1, -1), P(p, 1, 1), P(p, -1, 1)],
    A = R(a),
    B = R(b);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4,
      k = i % 2 ? h : w;
    mb.quad(A[j], A[i], B[i], B[j], [
      [0, k],
      [0, 0],
      [L, 0],
      [L, k],
    ]);
  }
  if (ends) mb.quad(A[0], A[1], A[2], A[3]).quad(B[3], B[2], B[1], B[0]);
}
/** Straight stairs: top edge at (x, y+h, z), going down towards +z, n risers. Sides closed. */
export function steps(mb, x, y, z, w, h, n, run, hex, mat = M.STONE, faces = 'xXYZ') {
  mb.use(hex, mat);
  const r = h / n;
  for (let i = 0; i < n - 1; i++)
    mb.box(x - w / 2, y, z + i * run, x + w / 2, y + h - (i + 1) * r, z + (i + 1) * run, faces);
}
export function lamp(mb, x, y, z, h, style) {
  const P = 0x6b7c8c,
    L = 0xffedc4;
  mb.use(P, M.PLAIN).cyl(x, y, z, 0.17, 0.35, 8);
  if (style === 'arm') {
    mb.cyl(x, y + 0.35, z, 0.07, h - 0.35, 6).cbox(x, y + h - 0.1, z + 0.55, 0.12, 0.12, 1.2, 'xXyYzZ');
    mb.use(L, M.EMISSIVE, 60).cbox(x, y + h - 0.18, z + 0.85, 0.3, 0.08, 0.6, 'xXyzZ');
    return;
  }
  mb.cyl(x, y + 0.35, z, 0.06, h - 0.65, 6, { cap: false });
  if (style === 'globe') {
    mb.cyl(x, y + h - 0.32, z, 0.16, 0.08, 8, { capBottom: true });
    mb.use(L, M.EMISSIVE, 70).sphere(x, y + h, z, 0.27, 10, 6);
    return;
  }
  mb.use(L, M.EMISSIVE, 70).cbox(x, y + h - 0.3, z, 0.32, 0.5, 0.32, 'xXyzZ');
  mb.use(P, M.PLAIN).cyl(x, y + h + 0.2, z, 0.34, 0.24, 4, { r1: 0.04, capBottom: true });
}
export function bench(mb, x, y, z, yaw = 0, hex = 0xc79a68) {
  mb.push().translate(x, y, z).rotateY(yaw);
  mb.use(0x8794a3, M.PLAIN);
  for (const s of [-0.75, 0.75]) mb.cbox(s, 0, 0, 0.08, 0.4, 0.42, 'xXzZ');
  mb.use(hex, M.WOOD).cbox(0, 0.4, 0, 1.8, 0.07, 0.48, 'xXyYzZ');
  mb.cbox(0, 0.62, -0.24, 1.8, 0.3, 0.05, 'xXyYzZ');
  mb.pop();
}
export function bin(mb, x, y, z) {
  mb.use(0x7d95a8, M.METAL_PANEL).cyl(x, y, z, 0.26, 0.8, 8, { cap: false });
  mb.use(0x5d7488, M.PLAIN).cyl(x, y + 0.8, z, 0.3, 0.08, 8, { capBottom: true });
}
/** Railing along points; kerb > 0 adds a stone base, pane a glass colour. */
export function rail(
  mb,
  pts,
  { h = 1.05, step = 1.6, hex = 0x8b9aa8, pane, kerb = 0, kerbHex = 0xd9bfa4, bars = 1 } = {},
) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i],
      L = Math.hypot(b[0] - a[0], b[2] - a[2]),
      n = Math.max(1, Math.round(L / step)),
      at = (t, y) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + y, a[2] + (b[2] - a[2]) * t];
    if (kerb) {
      mb.use(kerbHex, M.STONE);
      bar(mb, at(0, kerb / 2), at(1, kerb / 2), 0.3, kerb);
    }
    mb.use(hex, M.PLAIN);
    for (let k = i === 1 ? 0 : 1; k <= n; k++) {
      const p = at(k / n, kerb);
      mb.cbox(p[0], p[1], p[2], 0.07, h - 0.03, 0.07, 'xXzZ');
    }
    bar(mb, at(0, kerb + h), at(1, kerb + h), 0.1, 0.07);
    if (pane) {
      mb.use(pane, M.GLASS);
      bar(mb, at(0, kerb + h * 0.5), at(1, kerb + h * 0.5), 0.03, h * 0.74, false);
    } else
      for (let q = 1; q <= bars; q++)
        bar(mb, at(0, kerb + (h * q) / (bars + 1)), at(1, kerb + (h * q) / (bars + 1)), 0.05, 0.05, false);
  }
}
const GLYPH = {
  // strokes on a 4 x 6 grid
  A: [
    [0, 0, 0, 4, 2, 6, 4, 4, 4, 0],
    [0, 2.6, 4, 2.6],
  ],
  B: [
    [0, 0, 0, 6, 3, 6, 3.6, 4.6, 3, 3.2, 0, 3.2],
    [3, 3.2, 4, 1.7, 3, 0, 0, 0],
  ],
  D: [[0, 0, 0, 6, 2.6, 6, 4, 4.4, 4, 1.6, 2.6, 0, 0, 0]],
  E: [
    [4, 0, 0, 0, 0, 6, 4, 6],
    [0, 3.1, 3, 3.1],
  ],
  G: [[4, 5, 3, 6, 1, 6, 0, 4.8, 0, 1.2, 1, 0, 4, 0, 4, 2.8, 2.2, 2.8]],
  H: [
    [0, 0, 0, 6],
    [4, 0, 4, 6],
    [0, 3, 4, 3],
  ],
  I: [[2, 0, 2, 6]],
  K: [
    [0, 0, 0, 6],
    [4, 6, 0, 2.6],
    [1.4, 3.8, 4, 0],
  ],
  M: [[0, 0, 0, 6, 2, 3, 4, 6, 4, 0]],
  N: [[0, 0, 0, 6, 4, 0, 4, 6]],
  O: [[1, 0, 0, 1.2, 0, 4.8, 1, 6, 3, 6, 4, 4.8, 4, 1.2, 3, 0, 1, 0]],
  R: [
    [0, 0, 0, 6, 3, 6, 4, 4.6, 3, 3, 0, 3],
    [2, 3, 4, 0],
  ],
  S: [[4, 5.2, 3, 6, 1, 6, 0, 4.8, 1, 3.3, 3, 2.7, 4, 1.4, 3, 0, 1, 0, 0, 0.8]],
  T: [
    [0, 6, 4, 6],
    [2, 6, 2, 0],
  ],
  U: [[0, 6, 0, 1.2, 1, 0, 3, 0, 4, 1.2, 4, 6]],
  V: [[0, 6, 2, 0, 4, 6]],
  Y: [
    [0, 6, 2, 3, 4, 6],
    [2, 3, 2, 0],
  ],
};
/** Flat stroke of width w with mitred corners through 2D points, extruded over depth d. Closed when the last point is the first. */
function stroke(mb, p, w, d) {
  const cl = p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1],
    q = cl ? p.slice(0, -1) : p,
    n = q.length,
    z = d / 2,
    N = (i) => {
      const a = q[(i + n) % n],
        c = q[(i + 1) % n],
        l = Math.hypot(c[0] - a[0], c[1] - a[1]);
      return [(a[1] - c[1]) / l, (c[0] - a[0]) / l];
    };
  const E = q.map((v, i) => {
    const e = cl || i < n - 1 ? N(i) : N(i - 1),
      a = cl || i ? N(i - 1) : e,
      l = Math.hypot(a[0] + e[0], a[1] + e[1]) || 1,
      x = (a[0] + e[0]) / l,
      y = (a[1] + e[1]) / l,
      k = w / 2 / Math.max(0.5, x * a[0] + y * a[1]);
    return [
      [v[0] + x * k, v[1] + y * k],
      [v[0] - x * k, v[1] - y * k],
    ];
  });
  const P = (i, s, f) => [...E[i][s], f * z];
  for (let i = 0; i < (cl ? n : n - 1); i++) {
    const j = (i + 1) % n;
    mb.quad(P(i, 1, 1), P(j, 1, 1), P(j, 0, 1), P(i, 0, 1))
      .quad(P(j, 1, -1), P(i, 1, -1), P(i, 0, -1), P(j, 0, -1))
      .quad(P(i, 0, 1), P(j, 0, 1), P(j, 0, -1), P(i, 0, -1))
      .quad(P(j, 1, 1), P(i, 1, 1), P(i, 1, -1), P(j, 1, -1));
  }
  if (!cl) {
    const e = n - 1;
    mb.quad(P(0, 1, -1), P(0, 1, 1), P(0, 0, 1), P(0, 0, -1)).quad(P(e, 1, 1), P(e, 1, -1), P(e, 0, -1), P(e, 0, 1));
  }
}
/** Solid letters standing at (x,y,z), centred on x, height h, depth d. */
export function letters(mb, txt, x, y, z, h, d, hex, yaw = 0, mat = M.PLAIN) {
  const k = h / 6.9,
    w = 5.9 * k,
    X = [0];
  for (let i = 1; i < txt.length; i++) X.push(X[i - 1] + w * (1 - 0.24 * ((txt[i] === 'I') + (txt[i - 1] === 'I')))); // a narrow I
  mb.push()
    .translate(x, y, z)
    .rotateY(yaw)
    .translate(-X[X.length - 1] / 2, 0, 0)
    .use(hex, mat);
  [...txt].forEach((c, i) => {
    for (const g of GLYPH[c] || []) {
      const P = [];
      for (let q = 0; q < g.length; q += 2) P.push([X[i] + (g[q] - 2) * k, (g[q + 1] + 0.45) * k]);
      stroke(mb, P, 0.9 * k, d);
    }
  });
  mb.pop();
}
/** Tree of the shared prop library on lod 0 (h = wanted height), a simple crown of the same size on lod 1. */
const TREES = {
  zelkova: [12, 0.36, 0.62, 0.78],
  ginkgo: [14, 0.2, 0.55, 1.5],
  sakura: [7, 0.5, 0.62, 0.55],
  camphor: [14, 0.42, 0.58, 0.72],
  round_s: [5.2, 0.36, 0.62, 0.9],
  pine: [9, 0.3, 0.66, 0.6],
  cedar: [17, 0.14, 0.5, 2.6],
  palm: [10, 0.28, 0.92, 0.35],
  bamboo: [9, 0.3, 0.6, 1.2],
};
export function tree(out, x, y, z, h, kind, rng, lod = 0) {
  const [H, r, cy, sy] = TREES[kind],
    k = rng.f(0.9, 1.08),
    a = rng.f(0, TAU),
    q = rng.i(0, 999);
  if (!lod) return out.inst('tree_' + kind, x, y, z, a, (h * k) / H, q);
  out
    .mesh('foliage')
    .use(
      kind === 'sakura'
        ? 0xf8d6e0
        : kind === 'pine' || kind === 'cedar'
          ? 0x4f9a68
          : kind === 'ginkgo'
            ? 0x9cc75c
            : LEAF[q % 5],
      M.LEAVES,
    )
    .sphere(x, y + h * cy, z, h * r * k, 5, 3, { sy });
}
/** Raised planter with shrubs, centre (x,z), length l along local x. */
export function planterBox(mb, x, y, z, l, yaw, rng, lod = 0, w = 1.2, hex = 0xe2d4c2) {
  mb.push().translate(x, y, z).rotateY(yaw);
  mb.use(hex, M.STONE).cbox(0, 0, 0, l, 0.5, w);
  if (lod) {
    mb.use(0x6fb45c, M.LEAVES).cbox(0, 0.5, 0, l - 0.4, 0.5, w - 0.4);
    mb.pop();
    return;
  }
  const n = Math.max(1, Math.round(l / (w * 0.6)));
  for (let i = 0; i < n; i++)
    mb.use(rng.chance(0.18) ? rng.pick(ROSE) : rng.pick(LEAF), M.LEAVES).sphere(
      -l / 2 + (l * (i + 0.5)) / n,
      0.5,
      rng.f(-0.1, 0.1) * w,
      w * rng.f(0.3, 0.42),
      6,
      3,
      { half: true, sy: 1.1 },
    );
  mb.pop();
}
export function parasolTable(mb, x, y, z, a, hex) {
  mb.push().translate(x, y, z).rotateY(a);
  mb.use(0xf2f2ee, M.PLAIN)
    .cyl(0, 0.7, 0, 0.55, 0.05, 10, { capBottom: true })
    .cyl(0, 0, 0, 0.04, 2.3, 5, { cap: false });
  mb.use(hex, M.PLAIN).cyl(0, 2.15, 0, 1.6, 0.55, 8, { r1: 0.02, cap: false, capBottom: true });
  for (let i = 0; i < 4; i++) {
    mb.push().rotateY((i * PI) / 2);
    mb.use(0xc79a68, M.WOOD).cbox(0, 0.42, 1.0, 0.42, 0.05, 0.42, 'xXyYzZ').cbox(0, 0.47, 1.19, 0.42, 0.42, 0.05);
    mb.use(0x7d8c9a, M.PLAIN);
    for (const s of [-0.17, 0.17])
      mb.cbox(s, 0, 0.83, 0.05, 0.42, 0.05, 'xXzZ').cbox(s, 0, 1.17, 0.05, 0.42, 0.05, 'xXzZ');
    mb.pop();
  }
  mb.pop();
}
export function bollards(mb, x0, z0, x1, z1, y, n) {
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n,
      z = z0 + ((z1 - z0) * i) / n;
    mb.use(0x8a97a5, M.METAL_PANEL).cyl(x, y, z, 0.11, 0.8, 8);
    mb.use(0xffedc4, M.EMISSIVE, 40).cyl(x, y + 0.8, z, 0.09, 0.08, 8);
  }
}
export function flagpole(mb, x, y, z, h, hex) {
  mb.use(0xeef1f3, M.PLAIN)
    .cyl(x, y, z, 0.22, 0.4, 8)
    .cyl(x, y + 0.4, z, 0.07, h - 0.4, 6);
  mb.use(hex, M.PLAIN).cbox(x + 0.75, y + h * 0.42, z, 1.2, h * 0.52, 0.05, 'xXyYzZ');
  mb.use(0xfaf6ee, M.PLAIN)
    .cbox(x + 0.75, y + h * 0.66, z + 0.045, 0.7, 0.7, 0.04, 'xXyYZ')
    .cbox(x + 0.75, y + h * 0.66, z - 0.045, 0.7, 0.7, 0.04, 'xXyYz');
  mb.use(0xeef1f3, M.PLAIN).cbox(x + 0.7, y + h * 0.94 + 0.02, z, 1.4, 0.07, 0.07, 'XyYzZ');
}
/** Poster stand with an abstract exhibition poster. */
export function infoBoard(mb, x, y, z, yaw, k = 0) {
  const C = [
    [0x3f7fc4, 0xf7d25a],
    [0xe2674f, 0xfbeedd],
    [0x4aa58a, 0xf7f0dc],
    [0xf4c64e, 0xd4553f],
    [0x7c6bb8, 0xf7c6d6],
  ][k % 5];
  mb.push().translate(x, y, z).rotateY(yaw);
  mb.use(0x7b8997, M.PLAIN);
  for (const s of [-0.85, 0.85]) mb.cbox(s, 0, 0, 0.12, 2.5, 0.22);
  mb.use(0xf6f3ec, M.PLAIN).cbox(0, 0.7, 0, 1.58, 1.6, 0.1, 'yYzZ');
  mb.use(C[0], M.PLAIN).cbox(0, 0.82, 0.07, 1.36, 1.36, 0.04, 'xXyYZ');
  mb.use(C[1], M.PLAIN);
  if (k % 2)
    mb.push()
      .translate(-0.1, 1.6, 0.09)
      .rotateX(PI / 2)
      .cyl(0, 0, 0, 0.42, 0.03, 14)
      .pop();
  else mb.cbox(0.2, 1.1, 0.105, 0.6, 0.8, 0.03, 'xXyYZ');
  mb.use(0xfaf6ee, M.PLAIN).cbox(-0.2, 0.92, 0.105, 0.8, 0.1, 0.03, 'xXyYZ');
  mb.pop();
}

// ---------------------------------------------------------------- grounds
export const rrect = (x0, z0, x1, z1, r, n = 4) => {
  const o = [];
  for (const [cx, cz, a] of [
    [x0 + r, z0 + r, PI],
    [x1 - r, z0 + r, 1.5 * PI],
    [x1 - r, z1 - r, 0],
    [x0 + r, z1 - r, 0.5 * PI],
  ])
    for (let i = 0; i <= n; i++) {
      const q = a + (i * PI) / 2 / n;
      o.push([cx + Math.cos(q) * r, cz + Math.sin(q) * r]);
    }
  return o;
};
const ring = (cx, cz, r0, r1, a0, a1, n) => {
  const o = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    o.push([cx + Math.cos(a) * r1, cz + Math.sin(a) * r1]);
  }
  for (let i = n; i >= 0; i--) {
    const a = a0 + ((a1 - a0) * i) / n;
    o.push([cx + Math.cos(a) * r0, cz + Math.sin(a) * r0]);
  }
  return o;
};
export const lawn = (mb, poly, h = 0.16, hex = 0x9fd07a) =>
  mb.use(0xd6d2c6, M.CONCRETE).prism(poly, 0, h, { topHex: hex, topMat: M.GRASS });
const slab = (mb, poly, h, hex, mat) => mb.use(hex, mat).prism(poly, 0, h);
function hedgeLine(mb, x0, z0, x1, z1, h = 0.9, w = 0.8) {
  mb.use(0x5fa95c, M.LEAVES);
  bar(mb, [x0, h / 2, z0], [x1, h / 2, z1], w, h);
}

// ---------------------------------------------------------------- crown roof: hip-and-gable with a concave slope and lifted corners
/** Ridge along local x, eave rectangle +-X, +-Z at height 0 (local), ridge at R. S1: depth of the hip skirt, ov: eave overhang. */
function crownRoof(mb, { X, Z, R, S1, ov, lift = 1.2, tile, wall = 0xf6f0e2, trim = 0xe9edee, wood = 0xdcbf97 }, lod) {
  const th = lod ? 0.6 : 0.45,
    V = 1.1,
    C = Math.min(X, Z) * 0.75,
    H = (s) => {
      const k = s / Z;
      return R * (0.62 * k + 0.38 * k * k);
    };
  const lf = (s, e) => {
      const a = Math.max(0, 1 - s / S1),
        b = Math.max(0, 1 - (e - s) / C);
      return lift * a * a * b * b;
    },
    len = Math.hypot(Z, R);
  const nu = lod ? 4 : 28,
    nv = lod ? 1 : 6,
    X1 = X - S1;
  mb.use(tile, M.ROOF_TILE);
  for (const q of [0, 1]) {
    // front and back
    mb.push().use(tile, M.ROOF_TILE);
    if (q) mb.rotateY(PI);
    patch(
      mb,
      (u, v) => {
        const s = v * S1,
          h = X - s,
          x = (2 * u - 1) * h;
        return [x, H(s) + lf(s, X - Math.abs(x)), Z - s];
      },
      nu,
      nv,
      { uv: (u, v) => [(2 * u - 1) * (X - v * S1), (v * S1 * len) / Z] },
    );
    patch(
      mb,
      (u, v) => {
        const s = S1 + v * (Z - S1);
        return [(2 * u - 1) * (X1 + V), H(s), Z - s];
      },
      lod ? 1 : 2,
      lod ? 2 : 8,
      { uv: (u, v) => [(2 * u - 1) * (X1 + V), ((S1 + v * (Z - S1)) * len) / Z] },
    );
    mb.pop();
    mb.use(tile, M.ROOF_TILE)
      .push()
      .rotateY(q ? -PI / 2 : PI / 2); // side skirts: local z = distance from the centre along x
    patch(
      mb,
      (u, v) => {
        const s = v * S1,
          h = Z - s,
          x = (2 * u - 1) * h;
        return [x, H(s) + lf(s, Z - Math.abs(x)), X - s];
      },
      nu,
      nv,
      { uv: (u, v) => [(2 * u - 1) * (Z - v * S1), v * S1 * 1.2] },
    );
    // gable wall and the verge that overhangs it
    const Zg = Z - S1,
      n = lod ? 2 : 12,
      yb = H(S1);
    mb.use(wall, M.PLASTER);
    for (let i = 0; i < n; i++) {
      const a = -Zg + (2 * Zg * i) / n,
        b = -Zg + (2 * Zg * (i + 1)) / n,
        ya = H(Z - Math.abs(a)) - 0.1,
        y2 = H(Z - Math.abs(b)) - 0.1;
      mb.quad([a, yb - 0.1, X1], [b, yb - 0.1, X1], [b, y2, X1], [a, ya, X1]);
    }
    mb.use(trim, M.PLAIN);
    const vz = X1 + V;
    for (const s of [-1, 1])
      patch(
        mb,
        (u, v) => {
          const x = s * Zg * (1 - u);
          return [x, H(Z - Math.abs(x)) - (1 - v) * th * 1.5, vz];
        },
        lod ? 1 : 8,
        1,
        { flip: s > 0 },
      );
    if (!lod) {
      mb.use(wood, M.WOOD);
      for (const s of [-1, 1])
        patch(
          mb,
          (u, v) => {
            const x = s * Zg * (1 - u);
            return [x, H(Z - Math.abs(x)) - th * 1.5 + 0.02, X1 + V * v];
          },
          8,
          1,
          { flip: s < 0 },
        );
      const g = Zg;
      mb.use(0xb58a5c, M.WOOD).box(-g * 0.72, yb + 0.5, X1, g * 0.72, yb + 0.85, X1 + 0.12, 'xXyYZ');
      for (let i = -4; i <= 4; i++) {
        const x = (i * g) / 6.5,
          y1 = H(Z - Math.abs(x)) - 0.7;
        if (y1 > yb + 1) mb.box(x - 0.09, yb + 0.85, X1, x + 0.09, y1, X1 + 0.1, 'xXZ');
      }
      mb.use(0xe3b85e, M.PLAIN)
        .push()
        .translate(0, R - R * 0.16 - 0.7, vz + 0.02)
        .rotateX(PI / 2)
        .cyl(0, 0, 0, Math.min(0.75, R * 0.07), 0.16, 10)
        .pop(); // gable pendant
    }
    mb.pop();
  }
  // eave edge and soffit
  mb.use(trim, M.PLAIN);
  for (let q = 0; q < 4; q++) {
    const A = q % 2 ? Z : X,
      B = q % 2 ? X : Z;
    mb.push().rotateY((q * PI) / 2);
    mb.use(trim, M.PLAIN);
    patch(
      mb,
      (u, v) => {
        const x = (2 * u - 1) * A;
        return [x, lf(0, A - Math.abs(x)) - th * (1 - v), B];
      },
      nu,
      1,
    );
    if (!lod) {
      mb.use(wood, M.WOOD);
      patch(
        mb,
        (u, v) => {
          const x = (2 * u - 1) * (A - v * ov);
          return [x, lf(0, A - Math.abs((2 * u - 1) * A)) * (1 - v) * (1 - v) - th + v * 0.25, B - v * ov];
        },
        nu,
        2,
        { flip: true, uv: (u, v) => [v * ov, u * 2 * A] },
      );
      const n = Math.round((2 * A) / 1.0);
      mb.use(0xf0dfc2, M.WOOD);
      for (let i = 1; i < n; i++) {
        const x = -A + (2 * A * i) / n;
        if (Math.abs(x) > A - ov - 0.2) continue;
        const y = lf(0, A - Math.abs(x)) - th;
        bar(mb, [x, y + 0.1, B - ov], [x, y - 0.09, B - 0.35], 0.16, 0.2);
      }
    }
    mb.pop();
  }
  // ridges: main ridge with end tiles, hips, descending verge ridges
  mb.use(trim, M.PLAIN);
  const rw = 0.45,
    ry = R - 0.15,
    xe = X1 + V + 0.15;
  mb.box(-xe, ry, -rw, xe, R + 0.55, rw, 'xXzZ');
  mb.use(tile, M.ROOF_TILE).box(
    -xe - 0.12,
    R + 0.55,
    -rw - 0.12,
    xe + 0.12,
    R + 0.8,
    rw + 0.12,
    lod ? 'xXYzZ' : 'xXyYzZ',
  );
  if (lod) return;
  for (const s of [-1, 1]) {
    // finials shaped like a deer antler, gilded
    mb.push().translate(s * (xe - 0.9), R + 0.8, 0);
    mb.use(0xe9bf62, M.PLAIN);
    const k = Math.min(1.2, R * 0.1);
    mb.tube(
      [
        [0, 0, 0],
        [s * 0.35 * k, 0.9 * k, 0],
        [0, 1.8 * k, 0],
        [-s * 0.5 * k, 2.4 * k, 0],
      ],
      0.16 * k,
      6,
    );
    mb.tube(
      [
        [s * 0.35 * k, 0.9 * k, 0],
        [s * 1.0 * k, 1.5 * k, 0],
      ],
      0.12 * k,
      5,
    );
    mb.tube(
      [
        [0.1 * s * k, 1.5 * k, 0],
        [s * 0.6 * k, 2.2 * k, 0],
      ],
      0.1 * k,
      5,
    );
    mb.pop();
    for (const t of [-1, 1]) {
      mb.use(tile, M.ROOF_TILE);
      const P = [],
        Q = [];
      for (let i = 0; i <= 8; i++) {
        const v = (S1 * i) / 8;
        P.push([s * (X - v), H(v) + lf(v, v) + 0.18, t * (Z - v)]);
      }
      for (let i = 0; i <= 6; i++) {
        const v = S1 * 0.9 + ((Z - S1 * 0.9 - 0.4) * i) / 6;
        Q.push([s * (X1 + V - 0.35), H(v) + 0.16, t * (Z - v)]);
      }
      mb.tube(P, 0.32, 6);
      mb.tube(Q, 0.26, 6);
      mb.use(trim, M.PLAIN);
      mb.sphere(P[0][0], P[0][1], P[0][2], 0.42, 8, 5);
      mb.sphere(Q[0][0], Q[0][1], Q[0][2], 0.36, 8, 5);
    }
  }
}

// ---------------------------------------------------------------- walls
/** Framed window standing off a wall in the local wall frame (x along the wall, +z outside). */
function win(mb, x, y, w, h, { bars = 0, hood = false, frame = 0xf6ecd9, rail: tr = true } = {}) {
  mb.facade(
    x - w / 2,
    0.05,
    x + w / 2,
    0.05,
    y,
    y + h,
    M.CURTAIN_WARM,
    Math.max(0.8, w / 2),
    Math.max(1.2, h / 3),
    0x9cc3e4,
  );
  mb.use(frame, M.STONE);
  const t = 0.22,
    d = 0.24;
  mb.box(x - w / 2 - t, y, 0, x - w / 2, y + h, d, 'xXZ')
    .box(x + w / 2, y, 0, x + w / 2 + t, y + h, d, 'xXZ')
    .box(x - w / 2 - t, y + h, 0, x + w / 2 + t, y + h + t * 1.3, d, 'xXyYZ')
    .box(x - w / 2 - t - 0.1, y - 0.24, 0, x + w / 2 + t + 0.1, y, d + 0.14, 'xXyYZ');
  if (hood) mb.box(x - w / 2 - 0.5, y + h + 0.42, 0, x + w / 2 + 0.5, y + h + 0.7, 0.5, 'xXyYZ');
  mb.use(0xd9c7a6, M.PLAIN);
  for (let i = 1; i <= bars; i++) {
    const q = x - w / 2 + (w * i) / (bars + 1);
    mb.box(q - 0.09, y, 0.05, q + 0.09, y + h, 0.16, 'xXZ');
  }
  if (tr) mb.box(x - w / 2, y + h * 0.62, 0.05, x + w / 2, y + h * 0.62 + 0.12, 0.18, 'yYZ');
}
/** Museum wall from (x0,z0) to (x1,z1), outside on the right. rows: [[y, h, w, bars]] */
function hallWall(mb, x0, z0, x1, z1, y0, y1, rows, bay, lod, { hex = 0xf5dcae, base = true, band = [] } = {}) {
  if (lod) {
    mb.facade(x0, z0, x1, z1, y0, y1, M.WIN_PUNCHED, bay, 6, hex);
    return;
  }
  const L = Math.hypot(x1 - x0, z1 - z0),
    n = Math.max(1, Math.round(L / bay));
  mb.push()
    .translate((x0 + x1) / 2, 0, (z0 + z1) / 2)
    .rotateY(Math.atan2(-(z1 - z0) / L, (x1 - x0) / L));
  mb.use(hex, M.TILE_SMALL).quad([-L / 2, y0, 0], [L / 2, y0, 0], [L / 2, y1, 0], [-L / 2, y1, 0]);
  const px = 0.42;
  mb.use(0xfbe9c8, M.STONE);
  for (let i = 0; i <= n; i++) {
    const x = -L / 2 + (L * i) / n,
      a = i === 0 ? x : x - px,
      b = i === n ? x : x + px;
    mb.box(a, y0 + (base ? 1.1 : 0), 0, b, y1 - 1.0, 0.34, 'xXZ');
    mb.box(a - (i ? 0.12 : 0), y1 - 1.55, 0.34, b + (i < n ? 0.12 : 0), y1 - 1.0, 0.56, 'xXyZ');
  }
  if (base) {
    mb.use(0xc9bda9, M.STONE).box(-L / 2, y0, 0, L / 2, y0 + 1.1, 0.5, 'xXYZ');
  }
  for (const y of band) mb.use(0xfbe9c8, M.STONE).box(-L / 2, y, 0, L / 2, y + 0.4, 0.46, 'xXyYZ');
  // bracket frieze below the eaves
  mb.use(0xc99f6d, M.WOOD).box(-L / 2, y1 - 1.0, 0, L / 2, y1 - 0.62, 0.62, 'xXyYZ');
  const k = Math.round(L / 1.5);
  mb.use(0xf0dfc2, M.WOOD);
  for (let i = 0; i < k; i++) {
    const x = -L / 2 + (L * (i + 0.5)) / k;
    mb.box(x - 0.24, y1 - 0.62, 0, x + 0.24, y1 - 0.3, 0.8, 'xXZ');
    mb.box(x - 0.48, y1 - 0.3, 0, x + 0.48, y1, 1.05, 'xXyZ');
  }
  mb.use(0xffe3b0, M.EMISSIVE, 20).box(-L / 2, y1 - 1.8, 0, L / 2, y1 - 1.72, 0.6, 'yYZ'); // light line below the frieze
  for (let i = 0; i < n; i++) {
    const x = -L / 2 + (L * (i + 0.5)) / n;
    for (const [y, h, w, bars, hood] of rows) win(mb, x, y, Math.min(w, L / n - 1.5), h, { bars, hood });
  }
  mb.pop();
}

function nationalMuseum(mb, lod) {
  const TILE = 0x5f8290,
    P = 1.6;
  mb.push().translate(25, 0, -88);
  // stone terrace with stairs, ramps and a balustrade
  mb.use(0xd8ccb8, M.STONE).box(-74, 0, -31, 74, P, 26);
  if (!lod) mb.use(0xe9dfcd, M.STONE).box(-74.3, P - 0.3, 26, 74.3, P + 0.02, 26.3, 'xXyYZ');
  if (!lod) {
    steps(mb, 0, 0, 38.0, 26, P, 10, 0.38, 0xe9dfcd);
    mb.use(0xd8ccb8, M.STONE).box(-13, 0, 26.3, 13, P, 38, 'xXY');
    for (const s of [-1, 1]) {
      mb.use(0xe1d5c2, M.STONE).box(s * 13, 0, 26.3, s * 15, P + 0.8, 41.6, 'xXYZ');
      mb.use(0xb9c0c2, M.STONE)
        .cyl(s * 14, P + 0.8, 40.2, 0.9, 0.5, 10)
        .cyl(s * 14, P + 1.3, 40.2, 0.3, 1.5, 8);
      mb.use(0xffe9bd, M.EMISSIVE, 60).cyl(s * 14, P + 2.8, 40.2, 0.5, 0.7, 6);
      mb.use(0xb9c0c2, M.STONE).cyl(s * 14, P + 3.5, 40.2, 1.1, 0.6, 6, { r1: 0.15, capBottom: true });
      steps(mb, s * 57, 0, 26.3, 9, P, 10, 0.36, 0xe9dfcd);
    }
    const B = (x0, x1) => {
      const n = Math.round((x1 - x0) / 1.0);
      mb.use(0xf0e6d4, M.STONE)
        .box(x0, P + 0.85, 25.3, x1, P + 1.05, 25.8, 'xXyYzZ')
        .box(x0, P, 25.35, x1, P + 0.15, 25.75);
      for (let i = 0; i <= n; i++) {
        const x = x0 + 0.15 + ((x1 - x0 - 0.3) * i) / n,
          big = i % 6 === 0;
        mb.cbox(x, P + 0.15, 25.55, big ? 0.5 : 0.2, big ? 1.1 : 0.7, big ? 0.6 : 0.2, big ? 'xXYzZ' : 'xXzZ');
      }
    };
    for (const s of [-1, 1]) {
      const q = [
        [15.2, 52.2],
        [61.8, 73.8],
      ];
      for (const [a, b] of q) s > 0 ? B(a, b) : B(-b, -a);
    }
  } else mb.use(0xe9dfcd, M.STONE).box(-13, 0, 26, 13, P * 0.6, 40, 'xXYZ');
  const low = [
      [2.9, 4.6, 2.6, 0, true],
      [9.2, 3.6, 2.4, 2, false],
    ],
    hi = [
      [2.9, 5.0, 2.8, 0, true],
      [9.8, 4.6, 2.6, 2, false],
      [16.4, 2.2, 2.6, 3, false],
    ],
    W = (a, b, c, d, y0, y1, r, bay = 4.8, o) => hallWall(mb, a, b, c, d, y0, y1, r, bay, lod, o);
  // central hall 48 x 46, eaves at 21.6
  const E = 21.6;
  for (const s of [1, -1]) {
    mb.push();
    if (s < 0) mb.rotateY(PI);
    const zf = s > 0 ? 20 : 26;
    W(-24, zf, 24, zf, P, E, hi, 4.8, { band: [8.6, 15.2] });
    mb.pop();
  }
  for (const s of [1, -1]) {
    const x = s * 24,
      f = (a, b, y0, r, base) =>
        s > 0
          ? W(x, b, x, a, y0, E, r, 4.6, { base, band: base ? [8.6, 15.2] : [] })
          : W(x, a, x, b, y0, E, r, 4.6, { base, band: base ? [8.6, 15.2] : [] });
    f(11.7, 20, P, hi, true);
    f(-26, -16.7, P, hi, true);
    f(-16.7, 11.7, 14, [[17.0, 1.9, 2.6, 3, false]], false);
  }
  mb.push().translate(0, E, -3);
  crownRoof(mb, { X: 28.4, Z: 27.4, R: 10.6, S1: 9, ov: 4.4, lift: 1.7, tile: TILE }, lod);
  mb.pop();
  // wings, eaves at 14.4; their gable roof runs into both neighbours
  const e = 14.4,
    hz = 14.5,
    cz = -2.5;
  for (const s of [1, -1]) {
    W(s > 0 ? 24 : -49, 12, s > 0 ? 49 : -24, 12, P, e, low, 5.2, { band: [8.0] });
    W(s > 0 ? 49 : -24, -17, s > 0 ? 24 : -49, -17, P, e, low, 5.2, { band: [8.0] });
    const x0 = s > 0 ? 24 : -56,
      x1 = s > 0 ? 56 : -24,
      ov = 2.6,
      D = hz + ov,
      R = 6.6,
      H = (q) => R * (0.62 * q + 0.38 * q * q);
    for (const t of [0, 1]) {
      mb.push().translate((x0 + x1) / 2, e, cz);
      if (t) mb.rotateY(PI);
      const w = (x1 - x0) / 2;
      mb.use(TILE, M.ROOF_TILE);
      patch(mb, (u, v) => [(2 * u - 1) * w, H(v), D * (1 - v)], 1, lod ? 2 : 8, {
        uv: (u, v) => [u * 2 * w, v * 18.4],
      });
      mb.use(0xe9edee, M.PLAIN).quad([-w, -0.45, D], [w, -0.45, D], [w, 0, D], [-w, 0, D]);
      if (!lod) {
        mb.use(0xc9a77d, M.WOOD).quad([w, -0.45, D], [-w, -0.45, D], [-w, -0.2, D - ov], [w, -0.2, D - ov]);
        mb.use(0xf0dfc2, M.WOOD);
        for (let i = 0; i < 26; i++) {
          const x = -w + 0.6 + i * 1.2;
          bar(mb, [x, -0.32, D - ov], [x, -0.53, D - 0.3], 0.16, 0.2);
        }
      }
      mb.pop();
    }
    mb.use(0xe9edee, M.PLAIN).box(x0, e + R - 0.1, cz - 0.4, x1, e + R + 0.45, cz + 0.4, 'zZ');
    mb.use(TILE, M.ROOF_TILE).box(x0, e + R + 0.45, cz - 0.5, x1, e + R + 0.65, cz + 0.5, 'yYzZ');
  }
  // end pavilions 20 x 44, ridge towards the forecourt
  const e2 = 17.2;
  for (const s of [1, -1]) {
    const a = s > 0 ? 49 : -69,
      b = a + 20,
      r = [
        [2.9, 5.0, 2.6, 0, true],
        [9.6, 4.6, 2.4, 2, false],
      ],
      o = { band: [8.4] };
    W(a, 20, b, 20, P, e2, r, 5, o);
    W(b, -25, a, -25, P, e2, r, 5, o);
    const out = (z0, z1, y0, q, base) =>
      s > 0 ? W(b, z1, b, z0, y0, e2, q, 5, base) : W(a, z0, a, z1, y0, e2, q, 5, base);
    out(-25, 20, P, r, o);
    const inn = (z0, z1) => (s > 0 ? W(a, z0, a, z1, P, e2, r, 4.6, o) : W(b, z1, b, z0, P, e2, r, 4.6, o));
    inn(12, 20);
    inn(-25, -17); // the inner side is covered by the wing between z -17 and 12
    mb.use(0xf5dcae, M.TILE_SMALL);
    if (s > 0) mb.quad([a, e, -17], [a, e, 12], [a, e2, 12], [a, e2, -17]);
    else mb.quad([b, e, 12], [b, e, -17], [b, e2, -17], [b, e2, 12]);
    mb.push()
      .translate((a + b) / 2, e2, -2.5)
      .rotateY(PI / 2);
    crownRoof(mb, { X: 26, Z: 13.4, R: 7.4, S1: 5, ov: 3.4, lift: 1.3, tile: TILE }, lod);
    mb.pop();
  }
  // carriage porch
  mb.push().translate(0, P, 26);
  if (lod) mb.use(0xe6d3b2, M.STONE).box(-8, 0, -6, 8, 8, 6, 'xXZ');
  else {
    for (const x of [-7, -2.6, 2.6, 7])
      for (const z of [-0.5, 6.6]) {
        mb.use(0xcfc2ad, M.STONE).cbox(x, 0, z, 1.5, 0.6, 1.5);
        mb.use(0xf0e2c8, M.STONE).cbox(x, 0.6, z, 1.05, 6.4, 1.05, 'xXzZ');
        mb.use(0xc99f6d, M.WOOD).cbox(x, 7.0, z, 1.9, 0.5, 1.9, 'xXyzZ');
      }
    mb.use(0xe2c79c, M.WOOD)
      .box(-8.2, 7.5, -6, 8.2, 8.4, -5, 'y')
      .box(-8.2, 7.5, 5.9, 8.2, 8.4, 7.3, 'xXyZz')
      .box(-8.2, 7.5, -6, -6.8, 8.4, 5.9, 'xXy')
      .box(6.8, 7.5, -6, 8.2, 8.4, 5.9, 'xXy');
    mb.use(0xd9bd92, M.WOOD).quad([-6.8, 8.2, -5], [6.8, 8.2, -5], [6.8, 8.2, 5.9], [-6.8, 8.2, 5.9]);
    // bronze doors
    for (const x of [-4.8, 0, 4.8]) {
      mb.use(0x9a7350, M.WOOD).box(x - 1.5, 0, -5.6, x + 1.5, 4.6, -5.35, 'xXYZ');
      mb.use(0xd9b069, M.PLAIN);
      for (const q of [-0.72, 0.72]) {
        mb.box(x + q - 0.6, 0.3, -5.35, x + q + 0.6, 2.0, -5.3, 'xXyYZ');
        mb.box(x + q - 0.6, 2.3, -5.35, x + q + 0.6, 4.2, -5.3, 'xXyYZ');
      }
    }
    mb.use(0xffe9bd, M.EMISSIVE, 60).cyl(0, 6.6, 2.6, 0.55, 0.9, 6, { capBottom: true });
    mb.use(0x8f6a4a, M.PLAIN).cyl(0, 7.5, 2.6, 0.06, 0.7, 5, { cap: false });
  }
  mb.translate(0, 8.5, 0.6).rotateY(PI / 2);
  crownRoof(mb, { X: 8.6, Z: 10.6, R: 4.6, S1: 3, ov: 2.2, lift: 0.8, tile: TILE }, lod);
  mb.pop();
  mb.pop();
}

function dome(mb, x, y, z, r, sy, hex, lod, ribs = 12) {
  const n = lod ? 8 : 28;
  mb.use(hex, M.PLAIN).sphere(x, y, z, r, n, lod ? 3 : 9, { half: true, sy });
  if (lod) return;
  mb.use(0x8cc4ae, M.PLAIN);
  for (let i = 0; i < ribs; i++) {
    const a = (i * TAU) / ribs,
      P = [];
    for (let k = 0; k <= 7; k++) {
      const v = (k / 7) * PI * 0.46;
      P.push([
        x + Math.cos(a) * Math.cos(v) * r * 1.005,
        y + Math.sin(v) * r * sy * 1.005,
        z + Math.sin(a) * Math.cos(v) * r * 1.005,
      ]);
    }
    mb.tube(P, r * 0.022 + 0.03, 4);
  }
  mb.use(0xf0e6d4, M.STONE).cyl(x, y + r * sy - 0.15, z, r * 0.2, r * 0.3, 10, { cap: false });
  mb.use(hex, M.PLAIN).sphere(x, y + r * sy + r * 0.3 - 0.15, z, r * 0.25, 10, 4, { half: true, sy: 1.2 });
  mb.use(0xe9bf62, M.PLAIN).cyl(x, y + r * sy * 1.0 + r * 0.55, z, 0.08, r * 0.35, 6, { r1: 0.02 });
}
function archWin(mb, x, y, w, h) {
  const r = w / 2,
    n = 8,
    z = 0.06;
  mb.color(0x9cc3e4).mat(M.CURTAIN_WARM, 9, 12);
  const U = (a, b) => [(a - x) / 0.9, (b - y) / 1.2];
  const P = [
    [x - r, y],
    [x + r, y],
  ];
  for (let i = 0; i <= n; i++) {
    const a = (i * PI) / n;
    P.push([x + Math.cos(a) * r, y + h - r + Math.sin(a) * r]);
  }
  for (let i = 1; i < P.length - 1; i++)
    mb.tri([...P[0], z], [...P[i], z], [...P[i + 1], z], [U(...P[0]), U(...P[i]), U(...P[i + 1])]);
  mb.use(0xf6efe0, M.STONE);
  mb.box(x - r - 0.25, y, 0, x - r, y + h - r, 0.22, 'xXZ')
    .box(x + r, y, 0, x + r + 0.25, y + h - r, 0.22, 'xXZ')
    .box(x - r - 0.4, y - 0.25, 0, x + r + 0.4, y, 0.36, 'xXyYZ');
  for (let i = 0; i < n; i++) {
    const a = (i * PI) / n,
      b = ((i + 1) * PI) / n,
      f = (q, k, d) => [x + Math.cos(q) * (r + k), y + h - r + Math.sin(q) * (r + k), d];
    mb.quad(f(a, 0, 0.22), f(a, 0.28, 0.22), f(b, 0.28, 0.22), f(b, 0, 0.22))
      .quad(f(a, 0.28, 0), f(b, 0.28, 0), f(b, 0.28, 0.22), f(a, 0.28, 0.22))
      .quad(f(b, 0, 0.05), f(a, 0, 0.05), f(a, 0, 0.22), f(b, 0, 0.22));
  }
  mb.cbox(x, y + h - 0.1, 0.24, 0.36, 0.6, 0.2, 'xXyYZ');
}
/** 旧奏鸣馆: former concert hall of the academy, granite with verdigris domes. */
function oldHall(mb, lod) {
  const G = 0x7dbca4,
    S = 0xefe6d6;
  mb.push().translate(-112, 0, -82);
  mb.use(0xcfc4b2, M.STONE).box(-26, 0, -15, 26, 1.2, 15);
  const Y = 1.2,
    T = 13.2;
  const wall = (x0, z0, x1, z1, n, top = T) => {
    if (lod) {
      mb.facade(x0, z0, x1, z1, Y, top, M.WIN_ARCH, 4, 6, S);
      return;
    }
    const L = Math.hypot(x1 - x0, z1 - z0);
    mb.push()
      .translate((x0 + x1) / 2, 0, (z0 + z1) / 2)
      .rotateY(Math.atan2(-(z1 - z0) / L, (x1 - x0) / L));
    mb.use(S, M.STONE).quad([-L / 2, Y, 0], [L / 2, Y, 0], [L / 2, top, 0], [-L / 2, top, 0]);
    mb.use(0xdccfba, M.STONE)
      .box(-L / 2, Y, 0, L / 2, Y + 0.9, 0.3, 'xXYZ')
      .box(-L / 2, Y + 5.9, 0, L / 2, Y + 6.3, 0.34, 'xXyYZ')
      .box(-L / 2 - 0.5, top - 0.7, 0, L / 2 + 0.5, top, 0.6, 'xXyYZ')
      .box(-L / 2, top - 1.3, 0, L / 2, top - 0.9, 0.2, 'xXyYZ');
    for (let i = 0; i < n; i++) {
      const x = -L / 2 + (L * (i + 0.5)) / n;
      archWin(mb, x, Y + 1.6, 1.7, 3.6);
      archWin(mb, x, Y + 7.2, 1.5, 3.2);
    }
    mb.use(0xf6efe0, M.STONE);
    for (let i = 0; i <= n; i++) {
      const x = Math.max(-L / 2 + 0.3, Math.min(L / 2 - 0.3, -L / 2 + (L * i) / n));
      mb.box(x - 0.28, Y + 0.9, 0, x + 0.28, Y + 5.9, 0.24, 'xXZ').box(
        x - 0.24,
        Y + 6.3,
        0,
        x + 0.24,
        top - 1.3,
        0.2,
        'xXZ',
      );
    }
    mb.pop();
  };
  // main block with projecting centre and corner pavilions
  wall(-15.5, 11, -6, 11, 3);
  wall(6, 11, 15.5, 11, 3);
  wall(-6, 13, 6, 13, 3, 15);
  wall(15.5, -11, -15.5, -11, 9);
  for (const s of [-1, 1]) {
    const a = s < 0 ? -24 : 15.5,
      b = a + 8.5;
    wall(a, 12.6, b, 12.6, 2, 14.4);
    wall(b, -12.6, a, -12.6, 2, 14.4);
    wall(s < 0 ? a : b, s < 0 ? -12.6 : 12.6, s < 0 ? a : b, s < 0 ? 12.6 : -12.6, 6, 14.4);
    mb.use(S, M.STONE);
    const i = s < 0 ? b : a;
    if (s < 0)
      mb.quad([i, Y, 12.6], [i, Y, 11], [i, 14.4, 11], [i, 14.4, 12.6])
        .quad([i, Y, -11], [i, Y, -12.6], [i, 14.4, -12.6], [i, 14.4, -11])
        .quad([i, T, 11], [i, T, -11], [i, 14.4, -11], [i, 14.4, 11]);
    else
      mb.quad([i, Y, 11], [i, Y, 12.6], [i, 14.4, 12.6], [i, 14.4, 11])
        .quad([i, Y, -12.6], [i, Y, -11], [i, 14.4, -11], [i, 14.4, -12.6])
        .quad([i, T, -11], [i, T, 11], [i, 14.4, 11], [i, 14.4, -11]);
    const c = (a + b) / 2;
    mb.use(0xc8d2d0, M.ROOF_FLAT).box(a, 14.4, -12.6, b, 14.4, 12.6, 'Y');
    for (const z of [-7.6, 7.6]) {
      mb.use(S, M.STONE).cyl(c, 14.4, z, 3.5, 1.6, lod ? 8 : 20, { cap: false });
      mb.use(0xf6efe0, M.STONE).cyl(c, 16, z, 3.8, 0.3, lod ? 8 : 20, { capBottom: !lod });
      dome(mb, c, 16.3, z, 3.3, 1.0, G, lod, 8);
    }
  }
  mb.use(S, M.STONE)
    .quad([-6, Y, 11], [-6, Y, 13], [-6, 15, 13], [-6, 15, 11])
    .quad([6, Y, 13], [6, Y, 11], [6, 15, 11], [6, 15, 13])
    .quad([-6, T, 5], [-6, T, 11], [-6, 15, 11], [-6, 15, 5])
    .quad([6, T, 11], [6, T, 5], [6, 15, 5], [6, 15, 11])
    .quad([6, T, 5], [-6, T, 5], [-6, 15, 5], [6, 15, 5]);
  mb.use(0xc8d2d0, M.ROOF_FLAT).box(-15.5, T, -11, 15.5, T, 11, 'Y').box(-6, 15, 5, 6, 15, 13, 'Y');
  mb.use(S, M.STONE)
    .cyl(0, T, -1, 7.6, 1.6, lod ? 10 : 32, { cap: false })
    .cyl(0, T + 1.6, -1, 6.8, 3.0, lod ? 10 : 32, { cap: false });
  mb.use(0xf6efe0, M.STONE).cyl(0, T + 4.6, -1, 7.3, 0.4, lod ? 10 : 32, { capBottom: !lod });
  dome(mb, 0, T + 5, -1, 6.7, 1.02, G, lod, 16);
  if (!lod) {
    mb.use(0xf6efe0, M.STONE);
    for (let i = 0; i < 24; i++) {
      const a = (i * TAU) / 24;
      mb.use(0xffe3b0, M.EMISSIVE, 20)
        .push()
        .rotateY(a)
        .translate(0, T + 4.44, 6.2)
        .cbox(0, 0, 0, 0.9, 0.1, 0.12, 'xXyYzZ')
        .pop();
    }
    mb.use(0xf6efe0, M.STONE);
    for (let i = 0; i < 16; i++) {
      const a = (i * TAU) / 16;
      mb.push()
        .translate(Math.cos(a) * 7.0, T + 1.6, -1 + Math.sin(a) * 7.0)
        .rotateY(-a + PI / 2)
        .cbox(0, 0, 0, 0.4, 3.0, 0.5, 'xXzZ')
        .pop();
      mb.push()
        .translate(0, T + 1.9, -1)
        .rotateY(a + PI / 16);
      mb.color(0x9cc3e4).mat(M.CURTAIN_WARM, 9, 12);
      mb.quad(
        [-0.7, 0, 6.84],
        [0.7, 0, 6.84],
        [0.7, 2.2, 6.84],
        [-0.7, 2.2, 6.84],
        [
          [0, 0],
          [2, 0],
          [2, 2],
          [0, 2],
        ],
      );
      mb.pop();
    }
    // portico with four columns and a pediment
    for (const x of [-4.6, -1.7, 1.7, 4.6])
      mb.use(0xf6efe0, M.STONE)
        .cyl(x, Y, 17.2, 0.62, 0.4, 14)
        .cyl(x, Y + 0.4, 17.2, 0.46, 5.4, 14, { r1: 0.4, cap: false })
        .cbox(x, Y + 5.8, 17.2, 1.1, 0.4, 1.1, 'xXyzZ');
    mb.use(0xcfc4b2, M.STONE).box(-6, 0, 15, 6, 1.2, 18.4, 'xXY');
    steps(mb, 0, 0, 18.4, 12, 1.2, 8, 0.36, 0xe1d7c6);
    mb.use(S, M.STONE).box(-5.8, Y + 6.2, 13.4, 5.8, Y + 7.2, 18, 'xXyZ');
    mb.use(G, M.ROOF_METAL).gable(-5.6, 13.2, 5.6, 17.8, Y + 7.2, 2.0, { axis: 'z', over: 0.35, gableHex: 0xf6efe0 });
    mb.use(0x8f6a4a, M.WOOD).box(-1.3, Y, 13, 1.3, Y + 3.4, 13.45, 'xXYZ');
    mb.use(0xf6efe0, M.STONE);
    for (const [x0, z0, x1, z1] of [
      [-15.5, 10.7, -6, 10.7],
      [6, 10.7, 15.5, 10.7],
      [-15.5, -10.7, 15.5, -10.7],
    ]) {
      mb.box(x0, T + 0.75, z0 - 0.2, x1, T + 0.95, z1 + 0.2, 'yYzZ');
      for (let x = x0 + 0.4; x < x1; x += 0.8) mb.cbox(x, T, z0, 0.18, 0.75, 0.2, 'xXzZ');
    }
  }
  mb.pop();
}

/** Modern art museum: glass ground floor on columns, concrete gallery box, white top box with north lights, red ramp drum. */
function modernMuseum(mb, lod) {
  mb.push().translate(-124, 0, 40);
  const CON = 0xd6dad6,
    WHITE = 0xf4f2ec,
    RED = 0xe2674f;
  mb.use(0xddd8cc, M.PAVING).box(-34, 0, -29, 34, 0.18, 27);
  mb.facadeBox(-24, -20, 22, 17, 0.18, 5.4, M.STORE_GLASS, 3, 5.2, 0xbfdcec); // lobby
  if (!lod) {
    mb.use(0xeceee9, M.CONCRETE);
    for (let i = 0; i < 9; i++)
      for (const z of [-25, 22.5]) mb.cyl(-30 + i * 7.5, 0.18, z, 0.42, 5.22, 12, { cap: false });
    for (let i = 1; i < 6; i++)
      for (const x of [-30, 30]) mb.cyl(x, 0.18, -25 + i * 7.9, 0.42, 5.22, 12, { cap: false });
    mb.use(RED, M.PLAIN).box(-9, 3.6, 17.02, 9, 3.95, 27.8, 'xXyYzZ');
    mb.use(0x5e86a8, M.GLASS).box(-3.2, 0.18, 17.05, 3.2, 3.2, 18.2, 'xXYZ');
    mb.use(0xf4f2ec, M.PLAIN);
    for (const x of [-3.2, -1.1, 1.1, 3.2]) mb.cbox(x, 0.18, 18.24, 0.12, 3.02, 0.12, 'xXzZ');
  }
  // gallery box: precast panels with deep joints, one long window, one tall window
  mb.use(CON, M.CONCRETE).box(-34, 5.4, -29, 34, 13.4, 27, lod ? 'xXYzZ' : 'xXyYzZ');
  if (!lod) {
    for (const [w, d, r] of [
      [68, 27, 0],
      [68, 29, PI],
      [56, 34, PI / 2],
      [56, 34, -PI / 2],
    ]) {
      mb.push()
        .translate(0, 0, r === PI / 2 || r === -PI / 2 ? -1 : 0)
        .rotateY(r);
      const n = Math.round(w / 3.4);
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (w * (i + 0.5)) / n;
        if (r === 0 && x > -28 && x < 6) {
          mb.use(i % 3 ? 0xe2e5e0 : 0xcfd4d0, M.CONCRETE)
            .box(x - 1.52, 5.55, d, x + 1.52, 6.9, d + 0.18, 'xXyYZ')
            .box(x - 1.52, 10.6, d, x + 1.52, 13.25, d + 0.18, 'xXyYZ');
          continue;
        }
        mb.use(i % 3 ? 0xe2e5e0 : 0xcfd4d0, M.CONCRETE).box(x - 1.52, 5.55, d, x + 1.52, 13.25, d + 0.18, 'xXyYZ');
      }
      mb.pop();
    }
    mb.facade(-27.6, 27.06, 5.4, 27.06, 7.1, 10.4, M.CURTAIN_WARM, 2.7, 3.3, 0x9cc7e4);
    mb.use(0xf4f2ec, M.PLAIN)
      .box(-28, 6.9, 27, 5.8, 7.1, 28.3, 'xXyYZ')
      .box(-28, 10.4, 27, 5.8, 10.6, 28.3, 'xXyYZ')
      .box(-28, 7.1, 27, -27.7, 10.4, 28.3, 'xXZ')
      .box(5.5, 7.1, 27, 5.8, 10.4, 28.3, 'xXZ');
  } else mb.facade(-27.6, 27.12, 5.4, 27.12, 7.1, 10.4, M.CURTAIN_WARM, 2.7, 3.3, 0x9cc7e4);
  // top box, shifted, on a recessed neck; saw-tooth north lights
  mb.use(0x8fa0ae, M.METAL_PANEL).box(-22, 13.4, -26, 26, 14.2, 10, 'xXzZ');
  mb.use(WHITE, M.METAL_PANEL).box(-28, 14.2, -32, 32, 21.4, 14, lod ? 'xXYzZ' : 'xXyYzZ');
  if (!lod) {
    mb.use(0xe3e5e2, M.PLAIN);
    for (let i = 1; i < 12; i++) {
      mb.box(-28 + i * 5 - 0.05, 14.4, 14, -28 + i * 5 + 0.05, 21.2, 14.06, 'xXZ');
      mb.box(-28 + i * 5 - 0.05, 14.4, -32.06, -28 + i * 5 + 0.05, 21.2, -32, 'xXz');
    }
    mb.facade(10, 14.08, 28, 14.08, 15.4, 20.2, M.CURTAIN_WARM, 2.25, 2.4, 0x9cc7e4);
    mb.use(0x6f7f90, M.PLAIN)
      .box(9.7, 15.1, 14, 28.3, 15.4, 14.5, 'xXyYZ')
      .box(9.7, 20.2, 14, 28.3, 20.5, 14.5, 'xXyYZ');
    letters(mb, 'MODERN', -12, 16.6, 14.12, 2.6, 0.24, RED, 0, M.EMISSIVE);
  }
  for (let i = 0; i < 7; i++) {
    const x0 = -25,
      x1 = 29,
      z = -30.5 + i * 6.2;
    mb.use(0xe9ece9, M.ROOF_METAL).quad([x0, 21.4, z + 5.6], [x1, 21.4, z + 5.6], [x1, 24.2, z], [x0, 24.2, z]);
    mb.use(0xa9d8f0, M.GLASS_ROOF).quad([x1, 21.4, z], [x0, 21.4, z], [x0, 24.2, z], [x1, 24.2, z]);
    mb.use(0xe3e5e2, M.PLASTER)
      .tri([x1, 21.4, z + 5.6], [x1, 21.4, z], [x1, 24.2, z])
      .tri([x0, 21.4, z], [x0, 21.4, z + 5.6], [x0, 24.2, z]);
  }
  // sculpture terrace on the gallery box
  if (!lod) {
    rail(
      mb,
      [
        [33.7, 13.4, 14.4],
        [33.7, 13.4, 26.7],
        [-33.7, 13.4, 26.7],
        [-33.7, 13.4, -20],
      ],
      { pane: 0xbfe0f0, hex: 0xf4f2ec },
    );
    mb.use(0xf4c64e, M.PLAIN).tube(
      [
        [-20, 13.4, 21],
        [-18, 16.6, 20],
        [-14, 17.4, 21],
        [-11, 15, 22],
        [-10, 13.4, 21],
      ],
      0.35,
      8,
    );
    mb.use(0x4a90d0, M.PLAIN).sphere(6, 14.6, 20, 1.2, 14, 9);
    mb.use(0xe2674f, M.PLAIN).cyl(14, 13.4, 21, 1.1, 2.6, 4, { r1: 0.05 });
  }
  // ramp drum
  mb.translate(41, 0, 22);
  const seg = lod ? 10 : 36;
  mb.use(RED, M.PLASTER).cyl(0, 0, 0, 5.2, 17.6, seg);
  mb.use(0xf4f2ec, M.PLAIN);
  if (!lod) mb.cyl(0, 17.6, 0, 5.6, 0.4, seg, { capBottom: true });
  const n = lod ? 24 : 110,
    turns = 2.25,
    A = (u) => u * turns * TAU + PI * 0.5,
    y = (u) => 0.1 + u * 13.4,
    RA = (r0, r1, dy0, dy1, flip) =>
      patch(
        mb,
        (u, v) => {
          const r = r0 + (r1 - r0) * v,
            a = A(u);
          return [Math.cos(a) * r, y(u) + dy0 + (dy1 - dy0) * v, Math.sin(a) * r];
        },
        n,
        1,
        { flip, uv: (u, v) => [u * turns * TAU * 7, v * 2.6] },
      );
  mb.use(0xdad9d2, M.PAVING);
  RA(5.2, 8.4, 0, 0, true);
  mb.use(WHITE, M.PLASTER);
  RA(8.4, 8.4, -0.45, 1.05, true);
  RA(8.2, 8.2, 0, 1.05, false);
  if (!lod) {
    RA(5.2, 8.4, -0.45, -0.45, false);
    RA(8.2, 8.4, 1.05, 1.05, true);
  }
  mb.pop();
}

/** Glass annex: a thin white roof on needle columns over a concave glass front, timber treasury inside, water in front. */
function glassAnnex(mb, lod) {
  const cx = 62,
    cz = -66,
    a0 = -0.86,
    a1 = 0.86,
    n = lod ? 8 : 40,
    P = (r, a) => [cx + Math.cos(a) * r, cz + Math.sin(a) * r],
    A = (i) => a0 + ((a1 - a0) * i) / n;
  const arc = (r, y0, y1, inward, mat, bay, fl, hex) => {
    for (let i = 0; i < n; i++) {
      const p = P(r, A(i)),
        q = P(r, A(i + 1)),
        L = Math.hypot(p[0] - q[0], p[1] - q[1]),
        k = Math.max(1, Math.round(L / bay)),
        f = Math.max(1, Math.round((y1 - y0) / fl));
      if (mat >= 40) mb.color(hex).mat(mat, (L / k) * 10, ((y1 - y0) / f) * 10);
      else mb.use(hex, mat);
      const u = [
          [i * k, 0],
          [i * k + k, 0],
          [i * k + k, f],
          [i * k, f],
        ],
        U =
          mat >= 40
            ? u
            : [
                [i * L, y0],
                [i * L + L, y0],
                [i * L + L, y1],
                [i * L, y1],
              ];
      if (inward) mb.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], U);
      else mb.quad([q[0], y0, q[1]], [p[0], y0, p[1]], [p[0], y1, p[1]], [q[0], y1, q[1]], U);
    }
  };
  const RN = (r0, r1, k = n) => ring(cx, cz, r0, r1, a0 - (r1 > 78 ? 0.03 : 0), a1 + (r1 > 78 ? 0.03 : 0), k);
  slab(mb, ring(cx, cz, 48, 79, a0 - 0.02, a1 + 0.02, n), 0.6, 0xe6e4dc, M.STONE);
  arc(54, 0.6, 12, true, M.CURTAIN_GRID, 2.2, 3.8, 0xb5dcf2);
  arc(76, 0.6, 3.6, false, M.STONE, 0, 0, 0xe3d3bb);
  arc(76, 3.6, 5.2, false, M.CURTAIN_GRID, 2.2, 1.6, 0xb5dcf2);
  arc(76, 5.2, 12, false, M.WOOD, 0, 0, 0xcfa679);
  for (const [a, s] of [
    [a0, 1],
    [a1, -1],
  ]) {
    const p = P(54, a),
      q = P(76, a);
    s > 0
      ? mb.facade(p[0], p[1], q[0], q[1], 0.6, 12, M.CURTAIN_GRID, 2.2, 3.8, 0xb5dcf2)
      : mb.facade(q[0], q[1], p[0], p[1], 0.6, 12, M.CURTAIN_GRID, 2.2, 3.8, 0xb5dcf2);
  }
  const roof = ring(cx, cz, 49.5, 80, a0 - 0.045, a1 + 0.045, n);
  mb.use(0xf6f5f0, M.METAL_PANEL).prism(roof, 12, 12.55, { bottom: !lod, topHex: 0xe7ecee });
  mb.use(0xa3cf83, M.GRASS).prism(ring(cx, cz, 60, 74, a0 + 0.04, a1 - 0.04, lod ? 6 : 24), 12.55, 12.8, {
    sideHex: 0xd6d2c6,
    sideMat: M.CONCRETE,
  });
  if (lod) {
    mb.use(0x79c8ea, M.WATER_STILL).poly(ring(cx, cz, 37, 46, a0 + 0.1, a1 - 0.1, 6), 0.4);
    return;
  }
  for (let i = 0; i <= 14; i++) {
    const a = a0 + 0.02 + ((a1 - a0 - 0.04) * i) / 14,
      p = P(50.6, a);
    mb.use(0xf4f5f3, M.METAL_PANEL).cyl(p[0], 0.6, p[1], 0.14, 11.4, 8, { cap: false });
  }
  for (let i = 0; i <= n; i++) {
    const a = A(i),
      p = P(53.6, a);
    mb.use(0xe9eef0, M.PLAIN)
      .push()
      .translate(p[0], 0, p[1])
      .rotateY(-a - PI / 2)
      .cbox(0, 0.6, 0, 0.08, 11.4, 0.7, 'xXzZ')
      .pop();
  } // glass fins
  for (let i = 0; i < 5; i++) {
    const a = a0 + 0.2 + i * 0.33,
      q = ring(cx, cz, 62, 72, a - 0.05, a + 0.05, 3);
    mb.use(0xf0f2f0, M.PLAIN).prism(q, 12.8, 13.5, { top: false });
    mb.use(0xa9d8f0, M.GLASS_ROOF).poly(q, 13.45);
  } // roof lights
  for (let i = 0; i < 70; i++) {
    const a = a0 + 0.02 + ((a1 - a0 - 0.04) * (i + 0.5)) / 70,
      p = P(76.12, a);
    mb.use(i % 2 ? 0xb98a5e : 0xc49568, M.WOOD)
      .push()
      .translate(p[0], 0, p[1])
      .rotateY(PI / 2 - a)
      .cbox(0, 5.3, 0, 0.35, 6.6, 0.3, 'xXyYZ')
      .pop();
  } // timber screen
  // curved water basin, crossed by the entrance bridge
  mb.use(0xd8d6cd, M.STONE);
  const pool = (b0, b1) => {
    mb.use(0xd8d6cd, M.STONE)
      .prism(ring(cx, cz, 46, 46.6, b0, b1, 20), 0, 0.5)
      .prism(ring(cx, cz, 36.4, 37, b0, b1, 20), 0, 0.5);
    for (const [b, s] of [
      [b0, 0.013],
      [b1, -0.013],
    ])
      mb.prism([P(37, b), P(46, b), P(46, b + s), P(37, b + s)], 0, 0.5);
    mb.use(0x79c8ea, M.WATER_STILL).poly(ring(cx, cz, 37, 46, b0 + 0.013, b1 - 0.013, 20), 0.36);
  };
  pool(a0 + 0.06, -0.07);
  pool(0.07, a1 - 0.06);
  mb.use(0xefece4, M.PAVING).prism([P(36.4, -0.062), P(48, -0.047), P(48, 0.047), P(36.4, 0.062)], 0, 0.3);
  mb.push()
    .translate(...[P(54, 0)[0], 0.6, P(54, 0)[1]])
    .rotateY(-PI / 2);
  mb.use(0x5e86a8, M.GLASS).box(-2.2, 0, 0.1, 2.2, 3, 1.6, 'xXYZ');
  mb.use(0xf4f5f3, M.PLAIN).box(-2.7, 3, 0.75, 2.7, 3.25, 3.0, 'xXyYzZ');
  for (const x of [-2.2, -0.75, 0.75, 2.2]) mb.cbox(x, 0, 1.64, 0.1, 3, 0.1, 'xXzZ');
  mb.pop();
}

// ---------------------------------------------------------------- square, gardens
const FX = 25,
  FZ = 68;
function fountain(mb, lod) {
  mb.push().translate(FX, 0, FZ);
  const n = lod ? 14 : 48,
    R = 14;
  mb.use(0xe6ddcf, M.STONE).prism(
    ring(0, 0, R, R + 1.1, 0, TAU, n)
      .slice(0, 0)
      .concat(rrect(-R - 1.1, -R - 1.1, R + 1.1, R + 1.1, R + 1.09, lod ? 4 : 12)),
    0,
    lod ? 0.4 : 0.02,
  );
  if (lod) {
    mb.use(0x79c8ea, M.WATER_STILL).cyl(0, 0.4, 0, R, 0.12, n);
    mb.use(0xf2fbff, M.PLAIN).cyl(0, 0.5, 0, 1.0, 8, 5, { r1: 0.1 });
    mb.pop();
    return;
  }
  const tube = (r0, r1, y0, y1, hex) => {
    mb.use(hex, M.STONE).cyl(0, y0, 0, r1, y1 - y0, n, { cap: false });
    patch(
      mb,
      (u, v) => {
        const a = -u * TAU,
          r = r1 + (r0 - r1) * v;
        return [Math.cos(a) * r, y1, Math.sin(a) * r];
      },
      n,
      1,
    );
    patch(
      mb,
      (u, v) => {
        const a = -u * TAU;
        return [Math.cos(a) * r0, y1 - (y1 - y0) * v, Math.sin(a) * r0];
      },
      n,
      1,
    );
  };
  tube(R, R + 0.9, 0.02, 0.6, 0xece4d7);
  mb.use(0x79c8ea, M.WATER_STILL).cyl(0, 0.38, 0, R, 0.02, n);
  mb.use(0xf4eee3, M.STONE).cyl(0, 0.4, 0, 1.4, 2.2, 16, { r1: 0.7, cap: false });
  for (const [r, y] of [
    [4.6, 2.2],
    [2.5, 4.6],
  ]) {
    mb.use(0xece4d7, M.STONE).cyl(0, y, 0, r * 0.28, 0.75, n, { r1: r, cap: false, capBottom: true });
    tube(r - 0.3, r, y + 0.75, y + 0.95, 0xf4eee3);
    mb.use(0x9bdcf4, M.WATER_STILL).cyl(0, y + 0.84, 0, r - 0.3, 0.02, n);
    mb.use(0xe4f6fd, M.PLAIN);
    for (let i = 0; i < 16; i++) {
      const a = (i * TAU) / 16,
        P = [0, 1, 2, 3].map((k) => [
          Math.cos(a) * (r + 0.05 + k * 0.17),
          y + 0.98 - (k * k * (y + 0.6)) / 9.4,
          Math.sin(a) * (r + 0.05 + k * 0.17),
        ]);
      mb.tube(P, 0.07, 4);
    }
  }
  mb.use(0xf4eee3, M.STONE).cyl(0, 3, 0, 0.55, 1.6, 12, { cap: false });
  mb.use(0xf2fbff, M.PLAIN);
  mb.cyl(0, 5.4, 0, 0.3, 4.4, 8, { r1: 0.06 });
  for (let i = 0; i < 6; i++) {
    const a = (i * TAU) / 6;
    mb.tube(
      [0, 1, 2, 3, 4, 5].map((k) => {
        const t = k / 5;
        return [Math.cos(a) * t * 1.7, 5.5 + 3.2 * t * (1 - t) * 3.2, Math.sin(a) * t * 1.7];
      }),
      0.08,
      4,
    );
  }
  for (let i = 0; i < 20; i++) {
    const a = ((i + 0.5) * TAU) / 20;
    mb.use(0xe4f6fd, M.PLAIN).tube(
      [0, 1, 2, 3, 4, 5, 6].map((k) => {
        const t = k / 6,
          r = R - 0.8 - t * 6.5;
        return [Math.cos(a) * r, 0.42 + 4 * 3.4 * t * (1 - t), Math.sin(a) * r];
      }),
      0.08,
      4,
    );
    mb.cyl(Math.cos(a) * (R - 7.3), 0.41, Math.sin(a) * (R - 7.3), 0.5, 0.05, 8, { r1: 0.25 });
  }
  for (let i = 0; i < 12; i++) {
    const a = (i * TAU) / 12;
    mb.use(0xffedc4, M.EMISSIVE, 30).cyl(Math.cos(a) * (R - 0.5), 0.41, Math.sin(a) * (R - 0.5), 0.2, 0.06, 8);
  }
  mb.pop();
}
/** Bronze sika deer, about 1 m at the shoulder at k = 1. */
function deer(mb, x, z, yaw, k, y, hex, antlers) {
  mb.push().translate(x, y, z).rotateY(yaw).scale(k);
  mb.use(hex, M.PLAIN);
  mb.push().translate(0, 0.95, 0).scale(0.24, 0.27, 0.62).sphere(0, 0, 0, 1, 12, 8).pop();
  for (const [a, b, f] of [
    [-0.13, 0.42, 0.05],
    [0.13, 0.42, -0.08],
    [-0.13, -0.42, -0.06],
    [0.13, -0.42, 0.08],
  ])
    mb.tube(
      [
        [a, 0.9, b],
        [a, 0.45, b + f],
        [a, 0, b + f * 0.4],
      ],
      0.05,
      6,
    );
  mb.tube(
    [
      [0, 1.02, 0.45],
      [0, 1.35, 0.66],
      [0, 1.58, 0.72],
    ],
    0.11,
    8,
  );
  mb.push().translate(0, 1.64, 0.82).rotateX(0.35).scale(0.1, 0.11, 0.22).sphere(0, 0, 0, 1, 10, 6).pop();
  mb.tube(
    [
      [0, 1.05, -0.58],
      [0, 0.95, -0.72],
    ],
    0.05,
    5,
  );
  for (const s of [-1, 1]) {
    mb.tube(
      [
        [s * 0.07, 1.7, 0.72],
        [s * 0.2, 1.78, 0.68],
      ],
      0.035,
      4,
    );
    if (antlers) {
      mb.tube(
        [
          [s * 0.05, 1.72, 0.74],
          [s * 0.2, 2.0, 0.6],
          [s * 0.3, 2.32, 0.62],
          [s * 0.24, 2.58, 0.72],
        ],
        0.03,
        5,
      );
      mb.tube(
        [
          [s * 0.2, 2.0, 0.6],
          [s * 0.2, 2.14, 0.82],
        ],
        0.024,
        4,
      );
      mb.tube(
        [
          [s * 0.3, 2.32, 0.62],
          [s * 0.42, 2.5, 0.5],
        ],
        0.022,
        4,
      );
    }
  }
  mb.pop();
}
function sculptures(mb) {
  const plinth = (x, z, w, h, y = 0.16) => {
    mb.use(0xd9dcd9, M.STONE).cbox(x, y, z, w, h, w);
    return y + h;
  };
  // deer family on a granite rock, theme of the park
  mb.use(0xb9c2c6, M.STONE).cyl(-42, 0.16, 92, 3.6, 0.7, 9, { r1: 3.0 });
  deer(mb, -42.6, 92.2, 0.4, 1.9, 0.84, 0xa9805a, true);
  deer(mb, -40.9, 91.0, -0.7, 1.45, 0.84, 0xb58a62, false);
  deer(mb, -43.4, 90.4, 1.6, 1.0, 0.84, 0xc39a70, false);
  let y = plinth(-72, 100, 3, 0.5);
  mb.use(0xe2674f, M.PLAIN);
  for (let i = 0; i < 3; i++) {
    mb.push()
      .translate(-72, y + 0.0, 100)
      .rotateY(i * 1.05);
    const P = [];
    for (let k = 0; k <= 24; k++) {
      const a = (k / 24) * TAU;
      P.push([Math.sin(a) * 2.2, 2.3 + Math.cos(a) * 2.2, 0]);
    }
    mb.tube(P, 0.2, 7);
    mb.pop();
  }
  y = plinth(-104, 104, 2.6, 0.4);
  for (let i = 0; i < 6; i++) {
    mb.push()
      .translate(-104, y + i * 1.12, 104)
      .rotateY(i * 0.32);
    mb.use([0xf4c64e, 0x4a90d0, 0xf4f2ec, 0xe2674f, 0x4aa58a, 0xf4c64e][i], M.PLAIN).cbox(
      0,
      0,
      0,
      1.7 - i * 0.12,
      1.1,
      1.7 - i * 0.12,
      'xXYzZy',
    );
    mb.pop();
  }
  y = plinth(-146, 100, 3.4, 0.4);
  mb.use(0xb9714e, M.RUST);
  for (let i = 0; i < 5; i++)
    mb.push()
      .translate(-147.4 + i * 0.7, y, 100)
      .rotateY(0.5)
      .cbox(0, 0, 0, 0.14, 2.2 + i * 0.75, 2.4, 'xXYzZ')
      .pop();
  y = plinth(-58, -34, 2.4, 0.8);
  mb.use(0xa6b4b8, M.PLAIN).tube(
    [
      [-58, y, -34],
      [-57.6, y + 1.2, -34],
      [-58.5, y + 2.2, -33.8],
      [-57.7, y + 3.4, -34.1],
      [-58, y + 4.6, -34],
    ],
    0.38,
    8,
  );
  y = plinth(-150, -38, 2.6, 0.5);
  mb.use(0xeef3f5, M.METAL_PANEL).sphere(-150, y + 1.7, -38, 1.7, 20, 12);
  y = plinth(150, 28, 3, 0.4);
  mb.use(0xf4c64e, M.PLAIN);
  for (const s of [-1, 1])
    mb.tube(
      [
        [150 + s * 2.2, y - 0.4, 28],
        [150 + s * 1.9, y + 2.6, 28 + s * 0.6],
        [150, y + 4.2, 28 + s * 0.2],
      ],
      0.28,
      8,
    );
  mb.use(0x4a90d0, M.PLAIN).sphere(150, y + 1.4, 28, 0.9, 14, 9);
}
function pavilionCafe(mb, x, z, lod, rng) {
  mb.push().translate(x, 0, z);
  const n = lod ? 10 : 32;
  mb.use(0xe6ddcf, M.PAVING).cyl(0, 0, 0, 12.5, 0.2, n);
  for (let i = 0; i < n; i++) {
    const a = (i * TAU) / n,
      b = ((i + 1) * TAU) / n,
      p = [Math.cos(b) * 6.4, Math.sin(b) * 6.4],
      q = [Math.cos(a) * 6.4, Math.sin(a) * 6.4];
    mb.facade(p[0], p[1], q[0], q[1], 0.2, 4.2, M.STORE_GLASS, 1.4, 4, 0xe9d2b0);
  }
  mb.use(0xc79a68, M.WOOD).cyl(0, 4.2, 0, 9, 0.35, n, { capBottom: !lod, cap: false });
  mb.use(0xa3cf83, M.GRASS).cyl(0, 4.55, 0, 9, 1.0, n, { r1: 3 });
  mb.use(0xf4f2ec, M.PLAIN).cyl(0, 5.5, 0, 1.3, 1.0, 12);
  if (!lod) {
    for (let i = 0; i < 12; i++) {
      const a = (i * TAU) / 12;
      mb.use(0xb98a5e, M.WOOD).cyl(Math.cos(a) * 8.3, 0.2, Math.sin(a) * 8.3, 0.12, 4, 6, { cap: false });
    }
    for (let i = 0; i < 8; i++) {
      const a = 0.3 + (i * TAU) / 8;
      parasolTable(mb, Math.cos(a) * 10.8, 0.2, Math.sin(a) * 10.8, a, rng.pick([0xf7f4ee, 0xf2a58e, 0xf4c64e]));
    }
  }
  mb.pop();
}
/** Street side of the square: name wall, clipped cones in tubs along the axis; tree seats and paving rings around the café. */
function forecourtSouth(mb, rng, out) {
  mb.push().translate(-50, 0, 125.9);
  mb.use(0xd9ccb7, M.STONE).box(-15.5, 0, -0.45, 15.5, 0.5, 0.75);
  mb.use(0xf3ead9, M.STONE).box(-15, 0.5, -0.3, 15, 2.1, 0.3);
  mb.use(0xb7a98f, M.STONE).box(-15.2, 2.1, -0.45, 15.2, 2.25, 0.45, 'xXyYzZ');
  letters(mb, 'SHIKANO MUSEUMS', 0, 0.72, 0.36, 1.15, 0.11, 0x3f7a86);
  mb.use(0xffe9bd, M.EMISSIVE, 40).box(-14, 0.5, 0.52, 14, 0.56, 0.62);
  mb.pop();
  planterBox(mb, -46, 0, 124.5, 19, 0, rng, 0, 1.4);
  const cone = (x, z, h) => {
    mb.use(0xe4d6c0, M.STONE).cbox(x, 0, z, 1.5, 0.8, 1.5);
    mb.use(0xcdbb9f, M.STONE).cbox(x, 0.8, z, 1.7, 0.1, 1.7, 'xXyYzZ');
    mb.use(0x5fa95c, M.LEAVES).cyl(x, 0.9, z, 0.62, h, 10, { r1: 0.06 });
  };
  for (const z of [109.5, 114.5, 119.5, 124.5]) for (const s of [-1, 1]) cone(FX + s * 9.4, z, 2.3);
  for (const z of [15.5, 40.5]) for (const s of [-1, 1]) cone(FX + s * 9.4, z, 2.0);
  const C = [136, 61],
    band = (r0, r1, hex) => {
      for (const h of [0, 1])
        slab(mb, ring(C[0], C[1], r0, r1, h * PI + 0.004, h * PI + PI - 0.004, 30), 0.04, hex, M.PAVING);
    };
  band(13.4, 14.2, 0xc9b69c);
  band(14.5, 15.7, 0xf2e6d2);
  band(16.0, 16.5, 0xc9b69c);
  for (const [x, z] of [
    [110, 53],
    [110, 69],
    [162, 53],
    [162, 69],
    [-106, 71],
    [-140, 71],
  ]) {
    mb.use(0xe4d6c0, M.STONE).cbox(x, 0, z, 3.2, 0.42, 3.2);
    mb.use(0xc79a68, M.WOOD).cbox(x, 0.42, z, 3.5, 0.08, 3.5, 'xXyYzZ');
    mb.use(0x9a7f62, M.SOIL).cbox(x, 0.5, z, 1.6, 0.05, 1.6);
    tree(out, x, 0.5, z, rng.f(5.2, 6.4), 'round_s', rng);
  }
}
/** Walk surfaces and solid volumes for walk mode, in pad coordinates. */
function walkMap(out) {
  const W = (x0, z0, x1, z1, y0, y1 = y0) =>
      out.walk([
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y1, z1],
        [x0, y1, z1],
      ]),
    B = (x, z, w, d, y1, yaw = 0) => out.block({ x, z, yaw, w, d, y0: 0, y1 });
  W(-49, -119, 99, -62, 1.6);
  W(12, -62, 38, -50, 1.6);
  W(12, -50, 38, -46.6, 1.6, 0);
  for (const s of [-1, 1]) W(25 + s * 57 - 4.5, -61.7, 25 + s * 57 + 4.5, -58.4, 1.6, 0);
  W(-138, -97, -86, -67, 1.2);
  W(-118, -67, -106, -63.6, 1.2);
  W(-118, -63.6, -106, -61, 1.2, 0);
  B(25, -91, 48, 46, 30);
  B(25, -90.5, 98, 29, 20);
  for (const s of [-1, 1]) B(25 + s * 59, -90.5, 20, 45, 24);
  B(-112, -82, 48, 25, 24);
  B(-125, 38.5, 46, 37, 21);
  B(-83, 62, 10, 10, 18);
  B(136, 61, 11, 11, 5);
  for (let i = -2; i <= 2; i++) {
    const a = i * 0.33;
    B(62 + Math.cos(a) * 65, -66 + Math.sin(a) * 65, 22, 22, 12, -a);
  }
}
function grounds(mb, lod, rng, out) {
  // lawns (raised kerb, never overlapping), left to right, back to front
  const L = [
    rrect(-176, -62, -60, 4, 8),
    rrect(-41, -40, 1, 6, 4),
    rrect(49, -40, 91, 6, 4),
    rrect(-176, 82, -62, 116, 7),
    rrect(102, 14, 174, 42, 7),
    rrect(102, 80, 174, 116, 7),
    rrect(-176, -118, -142, -68, 6),
    rrect(-82, -118, -58, -68, 6),
    rrect(150, -112, 175, -18, 6),
    rrect(-52, 18, -32, 112, 6),
    rrect(80, 18, 97, 112, 6),
    rrect(-176, 14, -163, 74, 5),
    rrect(-56, -118, -51, -42, 2.4),
  ];
  for (let i = 0; i < 4; i++)
    L.push(ring(FX, FZ, 24, 38, (i * PI) / 2 + 0.16, ((i + 1) * PI) / 2 - 0.16, lod ? 4 : 14));
  for (const p of L) lawn(mb, p);
  const T = (k, x, z, h, y = 0.16) => tree(out, x, y, z, h, k, rng, lod);
  for (let i = 0; i < 9; i++)
    for (const s of [0, 1]) T('zelkova', FX + (s ? 47 : -47), 24 + i * 11.5, rng.f(11, 14), 0); // avenue on both sides of the square
  for (let i = 0; i < 4; i++)
    for (const t of [0.3, 0.75, 1.2]) {
      const a = (i * PI) / 2 + t + 0.02;
      T(i % 2 ? 'sakura' : 'round_s', FX + Math.cos(a) * 32, FZ + Math.sin(a) * 32, rng.f(6, 7.5));
    }
  T('camphor', -20, -18, 16);
  T('camphor', 70, -16, 15);
  if (!lod) {
    T('pine', -34, -33, 7);
    T('pine', 84, -33, 7.4);
    T('pine', -34, -2, 6.6);
    T('pine', 84, -1, 6.8);
  }
  for (let i = 0; i < (lod ? 7 : 13); i++) T('ginkgo', -170 + i * (lod ? 18 : 9), -57, rng.f(11, 14));
  const S = 10;
  for (let i = 0; i < S; i++) {
    T('sakura', 108 + (i * 62) / (S - 1), 85 + (i % 2) * 24, rng.f(7, 9));
    if (!lod || i % 2) T('sakura', 110 + i * 6.6, 20 + ((i * 7) % 3) * 9, rng.f(7, 8.6));
  }
  for (const [x, z, k, h] of [
    [-168, 88, 'camphor', 10],
    [-160, 110, 'zelkova', 12],
    [-130, 110, 'round_s', 7],
    [-120, 89, 'sakura', 7.5],
    [-88, 110, 'zelkova', 11],
    [-66, 88, 'round_s', 7],
    [-160, -78, 'camphor', 11],
    [-150, -96, 'zelkova', 13],
    [-166, -108, 'cedar', 11],
    [-70, -80, 'camphor', 10],
    [-68, -100, 'zelkova', 12],
    [-76, -112, 'cedar', 10],
    [160, -104, 'zelkova', 12],
    [164, -84, 'camphor', 11],
    [158, -62, 'sakura', 8],
    [166, -46, 'camphor', 10],
    [158, -28, 'zelkova', 12],
    [-168, -44, 'zelkova', 13],
    [-168, -18, 'camphor', 11],
    [-68, -14, 'round_s', 9],
    [-120, -30, 'camphor', 13],
  ])
    T(k, x, z, h);
  for (const [x, z, k, h] of [
    [-46, 26, 'camphor', 11],
    [-38, 38, 'round_s', 6],
    [-46, 50, 'zelkova', 12],
    [-37, 62, 'sakura', 7],
    [-47, 72, 'camphor', 12],
    [-38, 104, 'zelkova', 11],
    [-170, 22, 'bamboo', 9],
    [-169, 34, 'bamboo', 8.5],
    [-170, 47, 'bamboo', 9.5],
    [-169, 62, 'zelkova', 11],
    [-148, -8, 'camphor', 12],
    [-130, -48, 'zelkova', 12],
    [-96, -46, 'camphor', 11],
    [-80, -36, 'sakura', 8],
    [-104, -4, 'zelkova', 11],
  ])
    T(k, x, z, h);
  for (let i = 0; i < 9; i++) T('ginkgo', 88.5, 25 + i * 10, rng.f(10, 13));
  // reflecting pond in front of the national museum
  const pr = rrect(8, -30, 42, -6, 5, lod ? 1 : 5);
  mb.use(0xdfd8ca, M.STONE).prism(rrect(7.2, -30.8, 42.8, -5.2, 5.7, lod ? 1 : 5), 0, 0.3, { top: false });
  mb.use(0xe9e2d5, M.STONE).poly(rrect(7.2, -30.8, 42.8, -5.2, 5.7, lod ? 1 : 5), 0.28);
  mb.use(0x79c8ea, M.WATER_STILL).poly(pr, 0.32);
  fountain(mb, lod);
  pavilionCafe(mb, 136, 61, lod, rng);
  if (lod) return;
  walkMap(out);
  mb.use(0xf2fbff, M.PLAIN);
  for (const x of [16, 25, 34])
    mb.cyl(x, 0.33, -18, 0.2, 3, 7, { r1: 0.05 }).cyl(x, 0.34, -18, 1.0, 0.05, 10, { r1: 0.6 });
  for (let i = 0; i < 9; i++) {
    mb.use(i % 3 ? 0x6fb45c : 0xf4b6ca, M.LEAVES).cyl(
      10.5 + rng.f(0, 4),
      0.33,
      -28 + i * 2.4,
      rng.f(0.35, 0.6),
      0.05,
      7,
    );
  }
  // paving pattern of the square: radial strips and rings
  const axis = (z0, z1) => {
    const n = Math.round((z1 - z0) / 5.6),
      l = (z1 - z0) / n;
    for (const s of [-1, 1]) mb.use(0xc9b69c, M.PAVING, 3).box(FX + s * 6.3, 0, z0, FX + s * 7.3, 0.05, z1);
    for (let i = 0; i < n; i++) {
      const a = z0 + i * l + 0.25,
        b = z0 + (i + 1) * l - 0.25,
        c = (a + b) / 2;
      mb.use(i % 2 ? 0xe6d3b8 : 0xf4ebdc, M.PAVING, 2)
        .box(FX - 6, 0, a, FX - 2.6, 0.05, b)
        .box(FX + 2.6, 0, a, FX + 6, 0.05, b);
      mb.use(i % 2 ? 0xf4ebdc : 0xd9c2a4, M.PAVING, 2).box(FX - 2.3, 0, a, FX + 2.3, 0.05, b);
      mb.use(i % 2 ? 0x8fb7c4 : 0xe0896c, M.PAVING, 3).prism(
        [
          [FX, c - 1.6],
          [FX + 1.6, c],
          [FX, c + 1.6],
          [FX - 1.6, c],
        ],
        0.05,
        0.08,
      );
    }
  };
  axis(12.8, 44);
  axis(106.6, 127);
  axis(-4.4, 11.2);
  forecourtSouth(mb, rng, out);
  mb.use(0xdccdb4, M.PAVING); // main axis
  for (let i = 0; i < 6; i++)
    for (const s of [-1, 1]) mb.box(FX + s * 42.2 - 0.6, 0, 24 + i * 17, FX + s * 42.2 + 0.6, 0.04, 36 + i * 17);
  for (let i = 0; i < 12; i++) {
    mb.box(-170 + i * 9.6, 0, 119.4, -164 + i * 9.6, 0.04, 125);
    if (i < 7) mb.box(104 + i * 9.6, 0, 44, 110 + i * 9.6, 0.04, 44.5);
  }
  mb.use(0xcfc3b0, M.PAVING);
  for (let i = 0; i < 24; i++) {
    mb.push()
      .translate(FX, 0, FZ)
      .rotateY((i * TAU) / 24);
    if (Math.abs((i * 15) % 90) !== 45) mb.box(-0.25, 0, 16.6, 0.25, 0.04, 22.6);
    mb.pop();
  }
  mb.use(0xe3ded2, M.GRAVEL).box(-46, 0, -43.8, 96, 0.05, -41.2);
  // fence and main gate of the national museum: few, wide bars, a fine picket fence would shimmer
  const fence = (x0, x1, z) => {
    mb.use(0xe0d6c4, M.STONE).box(x0, 0, z - 0.3, x1, 0.9, z + 0.3);
    const n = Math.round((x1 - x0) / 1.25);
    mb.use(0x5f7384, M.PLAIN);
    for (let i = 1; i < n; i++) mb.cbox(x0 + ((x1 - x0) * i) / n, 0.9, z, 0.12, 1.15, 0.12, 'xXzZ');
    for (const y of [1.2, 1.62, 2.05]) mb.box(x0, y, z - 0.08, x1, y + 0.1, z + 0.08, 'yYzZ');
    for (let x = x0; x <= x1 + 0.1; x += (x1 - x0) / Math.round((x1 - x0) / 10)) {
      mb.use(0xeadfcd, M.STONE).cbox(x, 0, z, 1.0, 2.5, 1.0);
      mb.cbox(x, 2.5, z, 1.3, 0.25, 1.3, 'xXyYzZ');
    }
  };
  fence(-48, 15, 12);
  fence(35, 98, 12);
  for (const x of [16.6, 33.4]) {
    mb.use(0xeadfcd, M.STONE).cbox(x, 0, 12, 2, 4, 2);
    mb.use(0xf4ead9, M.STONE).cbox(x, 4, 12, 2.6, 0.4, 2.6, 'xXyYzZ');
    mb.use(0xffe9bd, M.EMISSIVE, 60).sphere(x, 5, 12, 0.6, 12, 8);
  }
  for (const x of [11.5, 38.5]) {
    mb.push()
      .translate(x, 0, 17.5)
      .rotateY(x < 25 ? 0.5 : -0.5);
    mb.use(0xf0e2c8, M.PLASTER).cbox(0, 0, 0, 3, 2.8, 2.4, 'xXzZ');
    mb.use(0x5f8290, M.ROOF_TILE).hip(-1.5, -1.2, 1.5, 1.2, 2.8, 1.0, { over: 0.5 });
    mb.facade(-1, 1.24, 1, 1.24, 1, 2.3, M.CURTAIN_WARM, 1, 1.3, 0x9cc3e4);
    mb.use(0xd9c7a6, M.WOOD).box(-1.2, 0.8, 1.2, 1.2, 0.95, 1.6, 'xXyYZ');
    mb.pop();
  } // ticket booths
  letters(mb, 'SHIKANO', -4, 0.3, 22, 1.5, 0.4, 0xf4ead9);
  mb.use(0xb7a98f, M.STONE).box(-9.5, 0, 21.2, 1.5, 0.3, 22.8);
  sculptures(mb);
  // clipped hedges and flower beds along the formal lawns
  for (const [x0, x1] of [
    [-37, -3],
    [53, 87],
  ]) {
    hedgeLine(mb, x0, -39.2, x1, -39.2, 0.7, 0.7);
    hedgeLine(mb, x0, 5.2, x1, 5.2, 0.7, 0.7);
    for (let x = x0 + 2; x < x1; x += 3.4) {
      out.inst('flowerbed', x, 0.16, -37.4, 0, 1, Math.round(x));
      out.inst('flowerbed', x, 0.16, 3.4, 0, 1, Math.round(x) + 5);
    }
  }
  for (let i = 0; i < 4; i++)
    for (let k = 0; k < 7; k++) {
      const a = (i * PI) / 2 + 0.3 + k * 0.16;
      out.inst('flowerbed', FX + Math.cos(a) * 25.6, 0.16, FZ + Math.sin(a) * 25.6, -a - PI / 2, 1, i + k * 3);
    }
  for (let i = 0; i < 26; i++) {
    const x = -172 + i * 4.3;
    out.inst('bush_a', x, 0.16, -2 + (i % 3), i, 1, i);
  }
  for (const [x, z] of [
    [-44, 32],
    [-36, 46],
    [-48, 60],
    [-36, 78],
    [-48, 100],
    [84, 32],
    [93, 52],
    [84, 74],
    [93, 96],
    [-168, -90],
    [-152, -72],
    [160, -70],
    [168, -96],
    [-72, -72],
    [-70, -92],
  ])
    out.inst('bush_b', x, 0.16, z, x, 1.1, Math.abs(x) | 0);
  // furniture
  for (let i = 0; i < 16; i++) {
    const a = ((i + 0.5) * TAU) / 16;
    if (i % 4 === 0 || i % 4 === 3) {
      lamp(mb, FX + Math.cos(a) * 21.5, 0, FZ + Math.sin(a) * 21.5, 4.6, 'lantern');
      continue;
    }
    bench(mb, FX + Math.cos(a) * 22.6, 0, FZ + Math.sin(a) * 22.6, -a - PI / 2);
  }
  for (let i = 0; i < 8; i++)
    for (const s of [-1, 1]) {
      lamp(mb, FX + s * 42.5, 0, 22 + i * 13, 4.6, 'lantern');
      if (i % 2) bench(mb, FX + s * 50.5, 0, 24 + i * 12.6, (-s * PI) / 2);
    }
  for (const [x, z] of [
    [-46, -30],
    [-46, -8],
    [96, -30],
    [96, -8],
    [4.5, -36],
    [45.5, -36],
    [4.5, -2],
    [45.5, -2],
    [-84, 78],
    [-110, 78],
    [-140, 78],
    [-164, 78],
    [100, 47],
    [118, 76],
    [150, 76],
    [-112, -58],
    [-84, -62],
    [-140, -62],
    [100, 116],
    [-58, 116],
    [-57, 60],
    [-57, 30],
  ])
    lamp(mb, x, 0, z, 4.4, 'lantern');
  for (const [x, z, a] of [
    [-46.5, -20, PI / 2],
    [96.5, -20, -PI / 2],
    [-100, 79.6, PI],
    [-130, 79.6, PI],
    [112, 45, 0],
    [160, 45, 0],
    [112, 77, PI],
    [160, 77, PI],
    [-100, 7.5, 0],
    [-150, 7.5, 0],
  ])
    bench(mb, x, 0, z, a);
  for (const [x, z] of [
    [-46.5, -17],
    [96.5, -23],
    [-97, 79.6],
    [115, 45],
    [-24, 60],
    [74, 84],
  ])
    bin(mb, x, 0, z);
  for (const [x, z, a, k] of [
    [5, 20, 0, 1],
    [45, 20, 0, 3],
    [-58, 48, PI / 2, 2],
    [-58, 52, PI / 2, 4],
    [103, 58, -PI / 2, 0],
    [-14, 118, 0, 1],
    [64, 118, 0, 2],
    [96, -56, -PI / 2, 5],
  ])
    infoBoard(mb, x, 0, z, a, k);
  for (let i = 0; i < 8; i++) {
    flagpole(mb, -92 + i * 4.6, 0, 74.5, 8, [0xe2674f, 0x4a90d0, 0xf4c64e, 0x4aa58a][i % 4]);
  }
  for (const [x, z, l] of [
    [-104, -64.8, 12],
    [-120, -64.8, 12],
    [-14, 16.4, 8],
    [58, 16.4, 8],
  ])
    planterBox(mb, x, 0, z, l, 0, rng, 0, 1.6);
  hedgeLine(mb, -178.6, -128, -178.6, 118, 1.3, 1.0);
  hedgeLine(mb, 178.6, -128, 178.6, 118, 1.3, 1.0);
  hedgeLine(mb, -178, -128.6, 178, -128.6, 1.6, 1.0);
  hedgeLine(mb, -178, 128.6, -74, 128.6, 1.0, 1.0);
  hedgeLine(mb, 102, 128.6, 178, 128.6, 1.0, 1.0);
  bollards(mb, -70, 128.8, 98, 128.8, 0, 56);
  // service yard and staff parking behind the annex and the museum
  mb.use(0xa3a9b2, M.ASPHALT).box(-52, 0, -127.4, 146, 0.05, -121.2);
  mb.use(0xf8f8f4, M.PLAIN);
  for (let i = 0; i < 14; i++) mb.box(104 + i * 2.7, 0.05, -126.8, 104.12 + i * 2.7, 0.08, -122);
  for (let i = 0; i < 9; i++)
    out.inst(
      ['car_compact', 'car_wagon', 'van_delivery', 'car_kei', 'car_sedan'][i % 5],
      105.4 + i * 2.7 + (i > 4 ? 2.7 : 0),
      0.05,
      -124.3,
      i % 3 ? PI : 0,
      1,
      i * 5 + 1,
    );
  out.inst('truck_box', -30, 0.05, -124.4, PI / 2, 1, 4);
  for (let i = 0; i < 26; i++) out.inst('bicycle_parked', 104 + i * 0.65, 0, 121.5, 0, 1, i);
  for (let i = 0; i < 3; i++) out.inst('vending_machine', 98 + i * 1.2, 0, 125.4, PI, 1, i);
}

export default {
  build(mb, lod, rng, { out }) {
    mb.setSeed(91);
    mb.use(0xe9e1d2, M.PAVING).box(-180, 0, -130, 180, 0, 130, 'Y');
    mb.use(0xc9c2b4, M.STONE).box(-180, -2, -130, 180, 0, 130, 'xXzZ');
    nationalMuseum(mb, lod);
    oldHall(mb, lod);
    modernMuseum(mb, lod);
    glassAnnex(mb, lod);
    grounds(mb, lod, rng, out);
  },
};
