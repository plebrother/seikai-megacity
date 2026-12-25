// heritage-kit: parts for castles, temples and shrines. Pure JS on top of MeshBuilder, runs in workers and node.
// Everything is drawn through the current transform of `mb`; every function takes `lod` (0 = full, >= 1 = silhouette only).
//
//   curvedRoof(mb, { x, z, y, a, b, type, rise, over, ... }, lod) -> { wallTop, ridgeY, ridgeA, axis }
//       Tiled roof with concave slopes and upturned corners. a, b = half sizes of the EAVE along x and z, y = top of the eave
//       in the middle of a side. type: 'skirt' (ring roof around an upper storey, needs run), 'hip', 'pyramid', 'irimoya'
//       (hip and gable, needs inset), 'gable'. flat: true = small or distant roof, coarser mesh.
//       ceiling: true closes the roof from below: needed wherever one can stand under it (open pavilions, corridors, gates). The wall below stands `over` metres inside the eave (for 'gable' the end walls
//       stand `gs` inside) and must end at the returned wallTop. Draws tiles, ribs, ridges, soffit, rafters, gable walls.
//   gableDormer(mb, { x, z, y, yaw, hw, rise, depth, kind }, lod)     triangular ('chidori') or bow shaped ('kara') gable on a roof or porch
//   stoneWall(mb, poly, y0, y1, { batter }, lod)                      battered masonry; poly = [x,z] outline at the TOP, grows outwards going down
//   sweep(mb, pts, section, { closed, caps })                         extrudes [[s, h, hex, mat]...] along a path with mitred corners
//   bar(mb, pts, w, h, { sink })                                      ridge like bar on top of a path of [x,y,z]
//   plasterWall(mb, pts, y, { h, base, tile }, lod)                   white garden or castle wall with a small tiled roof
//   ground(mb, y, rects)                                              flat paving made of cells: later rects cut earlier ones, nothing overlaps
//   steps(mb, x0, x1, zTop, zBottom, yTop, yBottom)                   straight flight of steps going down towards +z
//   lathe, patch, post, bracket (place its foot at wallTop - bracketDrop(s, steps)), railing, latticeWindow, paperScreen, doorLeaf, plaque, glyph, prismRing
//   stoneLantern, paperLantern, postLantern, torii, rope, shachi, finial, guardian, cloudPine, farTree, barrel, basin, vermilionBridge
//   stall (festival booth), parasol (red tea umbrella with bench), banner (tall cloth on a pole), rowboat, treeRing (stone rim around a tree)
//   Night: light panes (luminance above 0.5) of latticeWindow and all paperScreens glow at night; latticeWindow({ lit: hex }) makes a dark pane glow amber.
// Roofs of real buildings: rise is about 0.5 to 0.8 of the half depth, overhang 1.2 to 3 m, lift 0.03 to 0.05 of the eave length.
import { M } from '../../core/matids.js';
import { triangulate, signedArea } from '../../core/geo.js';

/** Common colours. */
export const HC = {
  white: 0xf6f2e8,
  stone: 0xb9bfc2,
  stoneWarm: 0xcbc5b8,
  stoneDark: 0x98a2aa,
  copper: 0x7fa693,
  copperRidge: 0x5f8878,
  slate: 0x66788f,
  slateRidge: 0x54657c,
  bark: 0x9a8370,
  barkRidge: 0x77645a,
  red: 0xd2503c,
  redDark: 0xb04334,
  wood: 0xb5916c,
  woodPale: 0xd0ab7c,
  woodDark: 0x6b5346,
  ink: 0x4a4c60,
  gold: 0xe8c062,
  paper: 0xfbeecb,
  glow: 0xffe2a4,
  gravel: 0xe2ddd0,
  sand: 0xe9e2d0,
  granite: 0xd3d3cf,
  moss: 0x9ccb74,
  grass: 0xa6d27c,
  pine: 0x4b9364,
  water: 0x4ba3e2,
};
const TAU = Math.PI * 2,
  lerp = (a, b, t) => a + (b - a) * t,
  clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ------------------------------------------------------------------------------------------------ generic surfaces
/** Grid surface. f(i, j) -> [x, y, z, u, v]. The front side is the one where i runs right and j runs up. Smooth normals. */
export function patch(mb, nu, nv, f, flip = false) {
  const P = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(f(i, j));
  const at = (i, j) => P[clamp(j, 0, nv) * (nu + 1) + clamp(i, 0, nu)],
    base = mb.nv,
    k = flip ? -1 : 1;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const p = at(i, j),
        a = at(i - 1, j),
        b = at(i + 1, j),
        c = at(i, j - 1),
        d = at(i, j + 1);
      let ux = b[0] - a[0],
        uy = b[1] - a[1],
        uz = b[2] - a[2];
      const vx = d[0] - c[0],
        vy = d[1] - c[1],
        vz = d[2] - c[2];
      if (Math.hypot(ux, uy, uz) < 1e-6) {
        const q = at(i + 1, Math.max(0, j - 1)),
          r = at(i - 1, Math.max(0, j - 1));
        ux = q[0] - r[0];
        uy = q[1] - r[1];
        uz = q[2] - r[2];
      }
      mb.v(
        p[0],
        p[1],
        p[2],
        (uy * vz - uz * vy) * k,
        (uz * vx - ux * vz) * k,
        (ux * vy - uy * vx) * k,
        p[3] ?? 0,
        p[4] ?? 0,
      );
    }
  const same = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) < 1e-6,
    T = (a, b, c) => (flip ? mb.i3(a, c, b) : mb.i3(a, b, c));
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const o = base + j * (nu + 1) + i,
        q = o + nu + 1;
      if (!same(at(i, j), at(i + 1, j))) T(o, o + 1, q + 1);
      if (!same(at(i, j + 1), at(i + 1, j + 1))) T(o, q + 1, q);
    }
}
/** Solid of revolution. prof = [[radius, y], ...] from bottom to top, flat bands (smooth around). */
export function lathe(mb, cx, cz, prof, seg = 10, a0 = 0) {
  for (let k = 0; k < prof.length - 1; k++) {
    const [r0, y0] = prof[k],
      [r1, y1] = prof[k + 1],
      dr = r1 - r0,
      dy = y1 - y0,
      L = Math.hypot(dr, dy);
    if (L < 1e-5) continue;
    const base = mb.nv,
      R = Math.max(r0, r1);
    for (let i = 0; i <= seg; i++) {
      const a = a0 + (i / seg) * TAU,
        c = Math.cos(a),
        s = -Math.sin(a);
      mb.v(cx + c * r0, y0, cz + s * r0, c * dy, -dr, s * dy, a * R, y0);
      mb.v(cx + c * r1, y1, cz + s * r1, c * dy, -dr, s * dy, a * R, y1 + (Math.abs(dy) < 1e-4 ? L : 0));
    }
    for (let i = 0; i < seg; i++) {
      const q = base + i * 2;
      if (r0 > 1e-4) mb.i3(q, q + 2, q + 1);
      if (r1 > 1e-4) mb.i3(q + 1, q + 2, q + 3);
    }
  }
}
/**
 * Extrudes a cross section along a path. pts = [[x, y, z], ...]. section = [[s, h, hex, mat], ...]: s metres to the right of
 * the heading, h up, listed from the left foot over the top to the right foot; colour and material belong to the face that
 * starts at the point. caps: colour of the end faces (or false).
 */
export function sweep(mb, pts, section, { closed = false, caps } = {}) {
  const n = pts.length,
    S = [],
    dir = (a, b) => {
      const x = b[0] - a[0],
        z = b[2] - a[2],
        l = Math.hypot(x, z) || 1;
      return [x / l, z / l];
    };
  for (let i = 0; i < n; i++) {
    const p = pts[i],
      a = i || closed ? dir(pts[(i + n - 1) % n], p) : null,
      b = i < n - 1 || closed ? dir(p, pts[(i + 1) % n]) : null,
      u = a || b,
      w = b || a;
    let x = -u[1] - w[1],
      z = u[0] + w[0];
    const l = Math.hypot(x, z) || 1;
    x /= l;
    z /= l;
    const k = 1 / Math.max(0.35, x * -u[1] + z * u[0]);
    S.push([x * k, z * k]);
  }
  const P = (i, q) => [pts[i][0] + S[i][0] * q[0], pts[i][1] + q[1], pts[i][2] + S[i][1] * q[0]];
  let acc = 0;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = (i + 1) % n,
      L = Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1], pts[j][2] - pts[i][2]);
    let v = section[0][1];
    for (let k = 0; k < section.length - 1; k++) {
      const p = section[k],
        q = section[k + 1],
        l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (p[2] !== undefined && p[2] !== null) mb.use(p[2], p[3] ?? M.PLAIN);
      if (p[2] !== null)
        mb.quad(P(j, p), P(i, p), P(i, q), P(j, q), [
          [acc + L, v],
          [acc, v],
          [acc, v + l],
          [acc + L, v + l],
        ]);
      v += l;
    }
    acc += L;
  }
  if (!closed && caps !== false) {
    if (caps !== undefined) mb.use(caps, M.PLAIN);
    const poly = section.map((q) => [q[0], q[1]]);
    for (const [a, b, c] of triangulate(poly)) {
      const A = poly[a],
        B = poly[b],
        C = poly[c],
        ccw = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0,
        [q, r] = ccw ? [B, C] : [C, B];
      mb.tri(P(0, A), P(0, q), P(0, r));
      mb.tri(P(n - 1, A), P(n - 1, r), P(n - 1, q));
    }
  }
}
/** Bar with a slightly rounded top lying on a path (hip ridges, kerbs, coping). sink: how deep it is let into the surface below. */
export function bar(mb, pts, w, h, { sink = 0.06, closed = false, round = 0.25 } = {}) {
  const s = w / 2;
  sweep(
    mb,
    pts,
    [
      [-s, -sink],
      [-s, h * (1 - round)],
      [-s * 0.6, h],
      [s * 0.6, h],
      [s, h * (1 - round)],
      [s, -sink],
    ],
    { closed },
  );
}
/** Outline offset outwards by d (mitred). */
export function offsetPoly(poly, d) {
  const p = signedArea(poly) > 0 ? poly : poly.slice().reverse(),
    n = p.length;
  return p.map((q, i) => {
    const a = p[(i + n - 1) % n],
      b = p[(i + 1) % n],
      N = (u, v) => {
        const x = v[0] - u[0],
          z = v[1] - u[1],
          l = Math.hypot(x, z) || 1;
        return [z / l, -x / l];
      },
      m = N(a, q),
      o = N(q, b),
      k = 1 + m[0] * o[0] + m[1] * o[1];
    return [q[0] + ((m[0] + o[0]) / k) * d, q[1] + ((m[1] + o[1]) / k) * d];
  });
}
/** Rectangle as a polygon. */
export const rectPoly = (x0, z0, x1, z1) => [
  [x0, z0],
  [x1, z0],
  [x1, z1],
  [x0, z1],
];
/**
 * Flat ground built from rectangles [x0, z0, x1, z1, hex, mat]; a later rectangle replaces what is below it, hex null cuts a hole.
 * The first one is the outline. Output is one watertight grid, so no two pieces ever overlap.
 */
export function ground(mb, y, rects) {
  const B = rects[0],
    uniq = (a) => [...new Set(a.map((v) => +v.toFixed(3)))].sort((p, q) => p - q),
    X = uniq(rects.flatMap((r) => [clamp(r[0], B[0], B[2]), clamp(r[2], B[0], B[2])])),
    Z = uniq(rects.flatMap((r) => [clamp(r[1], B[1], B[3]), clamp(r[3], B[1], B[3])]));
  const at = (i, j) => {
      const cx = (X[i] + X[i + 1]) / 2,
        cz = (Z[j] + Z[j + 1]) / 2;
      let r = null;
      for (const q of rects) if (cx > q[0] && cx < q[2] && cz > q[1] && cz < q[3]) r = q;
      return r;
    },
    same = (a, b) => a === b || (a && b && a[4] === b[4] && a[5] === b[5]);
  for (let i = X.length - 2; i > 0; i--)
    if (Z.every((_, j) => j === Z.length - 1 || same(at(i - 1, j), at(i, j)))) X.splice(i, 1);
  for (let j = Z.length - 2; j > 0; j--)
    if (X.every((_, i) => i === X.length - 1 || same(at(i, j - 1), at(i, j)))) Z.splice(j, 1);
  for (let j = 0; j < Z.length - 1; j++)
    for (let i = 0; i < X.length - 1; i++) {
      const r = at(i, j);
      if (!r || r[4] === null) continue;
      mb.use(r[4], r[5] ?? M.PAVING).box(X[i], y - 1, Z[j], X[i + 1], y, Z[j + 1], 'Y');
    }
}
/** Straight flight of steps, going down towards +z. The sides are closed down to yBottom. */
export function steps(
  mb,
  x0,
  x1,
  zTop,
  zBottom,
  yTop,
  yBottom,
  { hex = HC.granite, mat = M.STONE, rise = 0.17, sides = 'xX' } = {},
  lod = 0,
) {
  mb.use(hex, mat);
  const n = Math.max(1, Math.round((yTop - yBottom) / rise)),
    dz = (zBottom - zTop) / n,
    dy = (yTop - yBottom) / n;
  if (lod) {
    mb.quad([x0, yBottom, zBottom], [x1, yBottom, zBottom], [x1, yTop, zTop], [x0, yTop, zTop]);
    if (sides.includes('X')) mb.tri([x1, yBottom, zBottom], [x1, yBottom, zTop], [x1, yTop, zTop]);
    if (sides.includes('x')) mb.tri([x0, yBottom, zTop], [x0, yBottom, zBottom], [x0, yTop, zTop]);
    return;
  }
  for (let i = 0; i < n; i++) {
    const y = yTop - dy * i;
    mb.box(x0, y - dy, zTop, x1, y, zTop + dz * (i + 1), 'Z' + sides);
    mb.box(x0, y - dy, zTop + dz * i, x1, y, zTop + dz * (i + 1), 'Y');
  }
}

// ------------------------------------------------------------------------------------------------ roofs
const EAVE_S = [
  [-1, -0.93, -0.84, -0.72, -0.56, -0.3, 0, 0.3, 0.56, 0.72, 0.84, 0.93, 1],
  [-1, -0.72, 0.72, 1],
  [-1, 1],
  [-1, -0.9, -0.74, -0.4, 0, 0.4, 0.74, 0.9, 1],
];
/** Curved tiled roof, see the head of this file. Colours: hex tiles, ridge, soffit, fascia, gable, board, disc (tile ends, null = none). */
export function curvedRoof(mb, o, lod = 0) {
  let {
    x = 0,
    z = 0,
    y,
    a,
    b,
    type = 'hip',
    rise,
    over = 1.6,
    curve = 0.42,
    lift = 0.5,
    th = 0.3,
    inset = 3,
    run,
    gs = 0.7,
    axis = 'x',
    hex = HC.slate,
    mat = M.ROOF_TILE,
    ridge = HC.slateRidge,
    soffit = HC.white,
    fascia = soffit,
    gable = HC.white,
    board = HC.white,
    disc = null,
    rib = 0.5,
    ribH = 0.1,
    rafter = 0.6,
    rafterHex = soffit,
    rw = 0.7,
    rh = 0.8,
    hipW = 0.36,
    hipH = 0.34,
    orn = HC.gold,
    lattice = true,
    flat = false,
    soffits = true,
    ceiling = false,
  } = o;
  if (type === 'pyramid') type = 'hip';
  mb.push().translate(x, 0, z);
  if (axis === 'z') {
    mb.rotateY(Math.PI / 2);
    [a, b] = [b, a];
  }
  const A = a,
    B = b,
    D = type === 'skirt' ? run : B,
    dh = type === 'irimoya' ? inset : type === 'gable' ? 0 : D,
    a1 = A - dh,
    dl = Math.min(over * 2.4, dh > 0 ? dh : D),
    nearLod = lod === 0;
  const coarse = nearLod && flat,
    S = EAVE_S[coarse ? 3 : nearLod ? 0 : flat ? 2 : 1],
    G = S.map((s) => Math.abs(s) ** 4),
    rows = [0];
  if (dh > 0) {
    const n = nearLod ? (type === 'irimoya' ? (coarse ? 2 : 3) : coarse ? 3 : 4) : type === 'irimoya' ? 1 : 2;
    for (let i = 1; i <= n; i++) rows.push((dh * i) / n);
  }
  if (dh < D) {
    const n = nearLod ? (coarse ? 3 : type === 'gable' ? 5 : 4) : 2;
    for (let i = 1; i <= n; i++) rows.push(dh + ((D - dh) * i) / n);
  }
  const yd = (d) => {
      const q = d / D;
      return y + rise * ((1 - curve) * q + curve * q * q);
    },
    li = (g, d) => (d < dl && !(flat && !nearLod) ? lift * g * (1 - d / dl) ** 2 : 0);
  const half = (k, d) => (k & 1 ? B - d : A - Math.min(d, dh)),
    pos = (k, p, d, h) =>
      k === 0 ? [p, h, B - d] : k === 1 ? [A - d, h, -p] : k === 2 ? [-p, h, d - B] : [d - A, h, p];
  const yL = (d) => {
    let i = 0;
    while (i < rows.length - 2 && rows[i + 1] < d) i++;
    const t = clamp((d - rows[i]) / (rows[i + 1] - rows[i]), 0, 1);
    return lerp(yd(rows[i]), yd(rows[i + 1]), t);
  };
  const gI = (s) => {
    let i = 0;
    while (i < S.length - 2 && S[i + 1] < s) i++;
    return lerp(G[i], G[i + 1], clamp((s - S[i]) / (S[i + 1] - S[i]), 0, 1));
  };
  const surf = (k, p, d) => {
      const h = half(k, d);
      return yL(d) + li(gI(h > 1e-3 ? clamp(p / h, -1, 1) : 0), d);
    },
    sides = type === 'gable' ? [0, 2] : [0, 1, 2, 3],
    slope = Math.hypot(D, rise) / D;
  // tiles
  mb.use(hex, mat);
  const nS = S.length - 1;
  for (const k of sides) {
    const R =
      k & 1 ? (type === 'irimoya' ? [...rows.filter((d) => d <= dh + 1e-6), Math.min(dh + gs, D)] : rows) : rows;
    patch(mb, nS, R.length - 1, (i, j) => {
      const d = R[j],
        p = S[i] * half(k, d);
      return [...pos(k, p, d, yd(d) + li(G[i], d)), p, d * slope];
    });
  }
  // eave edge and underside
  for (const k of sides) {
    if (!nearLod && flat) continue;
    mb.use(fascia);
    patch(mb, nS, 1, (i, j) => {
      const p = S[i] * half(k, 0);
      return [...pos(k, p, 0, yd(0) + li(G[i], 0) - (j ? 0 : th)), p, j];
    });
    if (!soffits || !nearLod) continue;
    const e = Math.min(over + 0.02, D);
    mb.use(soffit);
    patch(
      mb,
      nS,
      1,
      (i, j) => {
        const d = j ? e : 0,
          p = S[i] * half(k, d);
        return [...pos(k, p, d, yd(d) + li(G[i], d) - th), p, d];
      },
      true,
    );
  }
  if (ceiling && nearLod) {
    const u = A - Math.min(over, type === 'gable' ? gs : over),
      v = B - over,
      yc = yd(over) - th;
    mb.use(soffit).quad([-u, yc, -v], [u, yc, -v], [u, yc, v], [-u, yc, v]);
  }
  const wallTop = yd(over) - th + 0.05,
    ridgeY = yd(D);
  // the soffit rises towards the corners: close the slit above the level wall top
  if (nearLod && soffits && type !== 'gable' && over < D) {
    mb.use(soffit);
    for (const k of sides)
      for (let i = 0; i < nS; i++) {
        const u = li(G[i], over) - 0.05,
          v = li(G[i + 1], over) - 0.05,
          H = half(k, over);
        if (Math.max(u, v) < 0.02) continue;
        const p = S[i] * H,
          q = S[i + 1] * H;
        mb.quad(
          pos(k, p, over, wallTop),
          pos(k, q, over, wallTop),
          pos(k, q, over, wallTop + Math.max(v, 0) + 0.01),
          pos(k, p, over, wallTop + Math.max(u, 0) + 0.01),
        );
      }
  }
  const yo = (d) => yd(d) - th + 0.05;
  // gable ends
  if (type === 'irimoya' || type === 'gable') {
    const g0 = type === 'gable' ? over : dh,
      R = [g0, ...rows.filter((d) => d > g0 + 1e-3)],
      xw = a1 - gs,
      bh = gs < 0.05 ? th - 0.05 : th + (nearLod ? 0.35 : 0.3); // gs 0: the wall itself is the end, only the slab edge is drawn
    for (const e of [1, -1]) {
      mb.use(gable);
      for (let i = 0; i < R.length - 1; i++) {
        const z0 = B - R[i],
          z1 = B - R[i + 1],
          q = [
            [xw * e, yo(R[i]), z0 * e],
            [xw * e, yo(R[i]), -z0 * e],
            [xw * e, yo(R[i + 1]), -z1 * e],
            [xw * e, yo(R[i + 1]), z1 * e],
          ];
        if (z1 > 1e-3) mb.quad(...q);
        else mb.tri(q[0], q[1], q[2]);
      }
      const RB = type === 'gable' ? rows : R;
      for (const f of [1, -1]) {
        // verge boards along both slopes: outer face, lower edge, inner face, underside of the tiles
        const nn = RB.length - 1,
          out = e * f > 0,
          P = (xx, i, h) => [xx * e, yd(RB[i]) + (type === 'gable' ? li(1, RB[i]) : 0) + h, (B - RB[i]) * f];
        mb.use(board);
        for (let i = 0; i < nn; i++) {
          const Q = (p, q, r, s) => (out ? mb.quad(p, q, r, s) : mb.quad(q, p, s, r));
          Q(P(a1, i, -bh), P(a1, i + 1, -bh), P(a1, i + 1, 0), P(a1, i, 0));
          if (!flat || nearLod) Q(P(a1 - 0.14, i, -bh), P(a1 - 0.14, i + 1, -bh), P(a1, i + 1, -bh), P(a1, i, -bh));
          if (nearLod && gs >= 0.05)
            Q(P(a1 - 0.14, i + 1, -bh), P(a1 - 0.14, i, -bh), P(a1 - 0.14, i, -th), P(a1 - 0.14, i + 1, -th));
        }
        if (nearLod && gs > 0.15) {
          mb.use(soffit);
          for (let i = 0; i < nn; i++) {
            if (RB[i] < g0 - 1e-3) continue;
            const Q = (p, q, r, s) => (out ? mb.quad(p, q, r, s) : mb.quad(q, p, s, r));
            Q(P(xw, i, -th), P(xw, i + 1, -th), P(a1 - 0.14, i + 1, -th), P(a1 - 0.14, i, -th));
          }
        }
      }
      if (nearLod) {
        const hT = ridgeY - yd(g0),
          hw = B - g0;
        if (lattice && hw > 1.4) {
          mb.use(o.latticeHex ?? HC.ink);
          const st = Math.max(0.42, hw / 14),
            base = type === 'gable' ? yo(g0) : yd(dh + gs);
          for (let p = -hw + st; p < hw - st * 0.5; p += st) {
            const top = yL(B - Math.abs(p)) - bh - 0.25;
            if (top > base + 0.3)
              mb.box((xw + 0.01) * e, base + 0.02, -p - 0.06, (xw + 0.07) * e, top, -p + 0.06, e > 0 ? 'XzZY' : 'xzZY');
          }
        }
        if (orn && hT > 0.8) {
          const s = clamp(hT * 0.16, 0.25, 0.8),
            px = a1 * e,
            py = ridgeY - bh - s * 0.2;
          mb.use(orn);
          mb.push()
            .translate(px + 0.05 * e, py, 0)
            .rotateY((e * Math.PI) / 2);
          mb.quad([-s * 0.75, 0, 0], [0, -s * 1.5, 0], [s * 0.75, 0, 0], [0, s * 0.45, 0]);
          mb.pop();
        }
      }
    }
  }
  // tile ribs, their end discs and the rafters
  if (nearLod && rib) {
    const w = Math.min(0.1, rib * 0.24);
    mb.use(hex, mat);
    for (const k of sides) {
      const H = half(k, 0),
        n = Math.max(2, Math.round((2 * H - 0.5) / rib)),
        st = (2 * H - 0.5) / n;
      for (let i = 0; i <= n; i++) {
        const p = -H + 0.25 + i * st,
          q = Math.abs(p),
          end =
            k & 1 ? Math.min(type === 'irimoya' ? dh + gs - 0.04 : D, B - q) : type === 'gable' || q <= a1 ? D : A - q;
        if (end < 0.25) continue;
        const R = rows.filter((d, j) => d < end - 0.12 && !(j & 1));
        R.push(end); // every second row: the chord stays just above the concave slope
        const V = R.map((d) => {
          const h = surf(k, p, d);
          return [pos(k, p - w, d, h - 0.03), pos(k, p, d, h + ribH), pos(k, p + w, d, h - 0.03)];
        });
        const nl = pos(k, -0.75, 0, 0),
          nr = pos(k, 0.75, 0, 0),
          c0 = pos(k, 0, 0, 0),
          L = [nl[0] - c0[0], 0.7, nl[2] - c0[2]],
          Rr = [nr[0] - c0[0], 0.7, nr[2] - c0[2]],
          base = mb.nv;
        R.forEach((d, j) => {
          const v = d * slope;
          mb.v(...V[j][0], ...L, p - w, v);
          mb.v(...V[j][1], ...L, p, v);
          mb.v(...V[j][1], ...Rr, p, v);
          mb.v(...V[j][2], ...Rr, p + w, v);
        });
        for (let j = 0; j < R.length - 1; j++) {
          const t = base + j * 4;
          mb.i3(t, t + 1, t + 5);
          mb.i3(t, t + 5, t + 4);
          mb.i3(t + 2, t + 3, t + 7);
          mb.i3(t + 2, t + 7, t + 6);
        }
        if (disc !== null) {
          mb.use(disc);
          const yy = V[0][1][1] - 0.13,
            r = Math.min(0.13, rib * 0.3),
            O = (u, v) => pos(k, p + u * r, -0.035, yy + v * r);
          mb.quad(O(-0.55, -0.9), O(0.55, -0.9), O(1.05, 0), O(-1.05, 0));
          mb.quad(O(-1.05, 0), O(1.05, 0), O(0.55, 0.9), O(-0.55, 0.9));
          mb.use(hex, mat);
        } else mb.tri(V[0][0], V[0][2], V[0][1]);
      }
    }
  }
  if (nearLod && rafter && soffits) {
    mb.use(rafterHex, M.PLAIN);
    const w = 0.055,
      h = 0.13;
    for (const k of sides) {
      const H = half(k, over),
        n = Math.max(2, Math.round((2 * half(k, 0)) / rafter)),
        st = (2 * half(k, 0) - 0.3) / n;
      for (let i = 0; i <= n; i++) {
        const p = -half(k, 0) + 0.15 + i * st,
          q = Math.abs(p),
          e = q > H - 0.1 ? over - (q - H) - 0.12 : over;
        if (e < 0.4) continue;
        const d0 = 0.12,
          Y = (d, g) => {
            const t = clamp(d / over, 0, 1);
            return (
              lerp(yd(0) + li(gI(clamp(p / half(k, 0), -1, 1)), 0), yd(over) + li(gI(clamp(p / H, -1, 1)), over), t) -
              th +
              g
            );
          };
        const P = (dp, d, g) => pos(k, p + dp, d, Y(d, g));
        mb.quad(P(w, d0, -h), P(w, e, -h), P(w, e, 0.01), P(w, d0, 0.01));
        mb.quad(P(-w, e, -h), P(-w, d0, -h), P(-w, d0, 0.01), P(-w, e, 0.01));
        mb.quad(P(-w, e, -h), P(w, e, -h), P(w, d0, -h), P(-w, d0, -h));
      }
    }
  }
  // ridges
  mb.use(ridge, M.PLAIN);
  if (dh > 0 && !(flat && lod))
    for (const sx of [1, -1])
      for (const sz of [1, -1]) {
        const R = rows.filter((d) => d <= dh + 1e-6),
          pts = R.map((d) => [(A - d) * sx, yd(d) + li(1, d), (B - d) * sz]);
        if (nearLod) bar(mb, pts, hipW, hipH);
        else {
          const s = hipW * 0.7;
          sweep(
            mb,
            pts,
            [
              [-s, -0.05],
              [0, hipH],
              [s, -0.05],
            ],
            { caps: false },
          );
        }
        if (nearLod) {
          const e = pts[0];
          mb.push().translate(e[0], e[1], e[2]).rotateY(Math.atan2(sx, sz));
          if (orn) mb.use(orn);
          if (flat) mb.cbox(0, -0.1, 0.06, hipW * 1.3, hipH * 1.5, 0.16, 'xXYzZy');
          else endTile(mb, 0, -0.12, 0.02, hipW * 1.45, hipH * 2.1, 0.16);
          mb.use(ridge);
          mb.pop();
        }
      }
  if (type !== 'skirt' && flat && !nearLod) {
    const s = rw * 0.55;
    if (a1 > 0.6)
      sweep(
        mb,
        [
          [-a1, ridgeY, 0],
          [a1, ridgeY, 0],
        ],
        [
          [-s, -0.1],
          [0, rh],
          [s, -0.1],
        ],
      );
  } else if (type !== 'skirt') {
    const n = coarse ? 4 : nearLod ? 8 : 1,
      L = a1 + (type === 'hip' ? 0.2 : 0.12),
      sag = Math.min(0.5, L * 0.03),
      R = (h, l = L) =>
        Array.from({ length: n + 1 }, (_, i) => {
          const s = -1 + (2 * i) / n;
          return [s * l, ridgeY - 0.1 + h + sag * Math.abs(s) ** 3, 0];
        });
    if (L > 0.6) {
      bar(mb, R(0), rw, rh * (nearLod ? 0.62 : 1), { sink: 0.35 + (nearLod ? sag : 0), round: nearLod ? 0.12 : 0.3 });
      if (nearLod) {
        bar(mb, R(rh * 0.6, L - 0.05), rw * 0.62, rh * 0.42, { sink: 0.02 });
        if (orn && type !== 'hip')
          for (const s of [1, -1]) {
            mb.use(orn);
            if (flat) mb.cbox(s * (L + 0.02), ridgeY - 0.25 + sag, 0, 0.2, rh * 1.25, rw * 1.35, 'xXYzZy');
            else {
              mb.push()
                .translate(s * L, ridgeY - 0.3 + sag, 0)
                .rotateY((s * Math.PI) / 2);
              endTile(mb, 0, 0, 0, rw * 1.35, rh * 1.6, 0.18);
              mb.pop();
            }
            mb.use(ridge);
          }
      }
    }
    if ((type === 'irimoya' || type === 'gable') && nearLod)
      for (const sx of [1, -1])
        for (const sz of [1, -1]) {
          const R2 = [dh + 0.09, ...rows.filter((d) => d > dh + 0.2 && d < D - rw * 0.3)],
            xx = a1 - 0.36,
            pts = R2.map((d) => [
              xx * sx,
              yd(d) + (type === 'gable' ? li(gI(xx / A), d) : 0) - (d < 0.1 ? 0.01 : 0),
              (B - d) * sz,
            ]);
          pts.push([xx * sx, yL(D - rw * 0.3), rw * 0.3 * sz]);
          bar(mb, pts, hipW, hipH);
        }
  }
  mb.pop();
  return { wallTop, ridgeY, ridgeA: a1, axis };
}
/** Shield shaped ornamental end tile, front towards +z, foot centre at (x,y,z). About 25 triangles. */
function endTile(mb, x, y, z, w, h, t) {
  const P = [
      [-0.42, 0],
      [0.42, 0],
      [0.56, 0.36],
      [0.36, 0.74],
      [0, 1],
      [-0.36, 0.74],
      [-0.56, 0.36],
    ].map(([u, v]) => [x + u * w, y + v * h]),
    n = P.length;
  for (let i = 0; i < n; i++) {
    const a = P[i],
      b = P[(i + 1) % n];
    mb.quad([a[0], a[1], z], [b[0], b[1], z], [b[0], b[1], z + t], [a[0], a[1], z + t]);
  }
  for (let i = 1; i < n - 1; i++) {
    mb.tri([...P[0], z + t], [...P[i], z + t], [...P[i + 1], z + t]);
    mb.tri([...P[0], z], [...P[i + 1], z], [...P[i], z]);
  }
}
/**
 * Dormer or porch gable whose ridge runs along local z. Front edge at (x, z) facing yaw, y = eave height, hw = half width,
 * depth = how far it runs back (let it end inside the roof or wall behind). kind 'chidori' triangular, 'kara' bow shaped.
 */
export function gableDormer(
  mb,
  {
    x = 0,
    z = 0,
    y,
    yaw = 0,
    hw,
    rise,
    depth,
    kind = 'chidori',
    th = 0.24,
    gs = 0.55,
    hex = HC.slate,
    mat = M.ROOF_TILE,
    ridge = HC.slateRidge,
    gable = HC.white,
    board = HC.white,
    soffit = HC.white,
    orn = HC.gold,
    wall = true,
    wallDrop = 0.6,
    lattice = false,
    rib = 0.55,
  },
  lod = 0,
) {
  mb.push().translate(x, 0, z).rotateY(yaw);
  const kara = kind === 'kara',
    n = lod ? (kara ? 6 : 2) : kara ? (hw < 3 ? 14 : 20) : 8,
    f = (u) => {
      const q = 1 - Math.abs(u);
      return kara
        ? rise * (0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, Math.abs(u) * 1.08))) ** 0.85 +
            rise * 0.1 * Math.abs(u) ** 8
        : rise * (0.62 * q + 0.38 * q * q);
    };
  const U = Array.from({ length: n + 1 }, (_, i) => -1 + (2 * i) / n),
    sl = Math.hypot(hw, rise) / hw,
    bh = th + (lod ? 0.2 : Math.min(0.35, rise * 0.14));
  mb.use(hex, mat);
  for (const [p, q] of kara
    ? [[0, n]]
    : [
        [0, n / 2],
        [n / 2, n],
      ])
    patch(mb, q - p, 1, (i, j) => {
      const u = U[p + i];
      return [u * hw, y + f(u), j ? -depth : 0, j ? depth : 0, (1 - Math.abs(u)) * hw * sl];
    });
  const strip = (h0, h1, zz, rev) => {
    for (let i = 0; i < n; i++) {
      const a = [U[i] * hw, y + f(U[i]) + h0, zz],
        b = [U[i + 1] * hw, y + f(U[i + 1]) + h0, zz],
        c = [b[0], y + f(U[i + 1]) + h1, zz],
        d = [a[0], y + f(U[i]) + h1, zz];
      rev ? mb.quad(b, a, d, c) : mb.quad(a, b, c, d);
    }
  };
  mb.use(board);
  strip(-bh, 0, 0, false);
  if (!lod) {
    strip(-bh, -th, -0.12, true);
    for (let i = 0; i < n; i++) {
      const a = [U[i] * hw, y + f(U[i]) - bh],
        b = [U[i + 1] * hw, y + f(U[i + 1]) - bh];
      mb.quad([a[0], a[1], -0.12], [b[0], b[1], -0.12], [b[0], b[1], 0], [a[0], a[1], 0]);
    }
    mb.use(soffit);
    patch(mb, n, 1, (i, j) => [U[i] * hw, y + f(U[i]) - th, j ? -(wall ? gs : depth) : -0.12, U[i] * hw, j], true);
  }
  for (const s of [1, -1]) {
    const yy = y + f(1),
      d = depth;
    mb.use(board);
    const q = [
      [s * hw, yy - th, 0],
      [s * hw, yy - th, -d],
      [s * hw, yy, -d],
      [s * hw, yy, 0],
    ];
    s > 0 ? mb.quad(...q) : mb.quad(q[1], q[0], q[3], q[2]);
  }
  if (wall) {
    mb.use(gable);
    const b = y - wallDrop;
    for (let i = 0; i < n; i++) {
      const x0 = U[i] * hw * 0.96,
        x1 = U[i + 1] * hw * 0.96;
      mb.quad([x0, b, -gs], [x1, b, -gs], [x1, y + f(U[i + 1]) - th + 0.04, -gs], [x0, y + f(U[i]) - th + 0.04, -gs]);
    }
    if (lattice && !lod) {
      mb.use(HC.ink);
      for (let p = -hw * 0.78; p <= hw * 0.78; p += hw * 0.13) {
        const t = y + f(p / hw) - bh - 0.15;
        if (t > y + 0.15) mb.box(p - 0.05, y + 0.05, -gs + 0.01, p + 0.05, t, -gs + 0.07, 'xXYZ');
      }
    }
  }
  mb.use(ridge);
  if (!lod)
    bar(
      mb,
      [
        [0, y + rise - 0.04, 0.08],
        [0, y + rise - 0.04, -depth],
      ],
      0.42,
      0.42,
    );
  else
    sweep(
      mb,
      [
        [0, y + rise, 0],
        [0, y + rise, -depth],
      ],
      [
        [-0.2, -0.05],
        [0, 0.35],
        [0.2, -0.05],
      ],
      { caps: false },
    );
  if (!lod) {
    // ribs run down the slopes, rib 0 = none
    mb.use(hex, mat);
    const w = 0.08,
      N = U.slice();
    if (rib)
      for (let zz = -0.45; zz > -depth; zz -= rib)
        for (const r of [
          [0, n / 2],
          [n / 2, n],
        ])
          for (let i = r[0]; i < r[1]; i++) {
            const a = [N[i] * hw, y + f(N[i])],
              b = [N[i + 1] * hw, y + f(N[i + 1])];
            mb.quad(
              [a[0], a[1] - 0.02, zz + w],
              [b[0], b[1] - 0.02, zz + w],
              [b[0], b[1] + 0.09, zz],
              [a[0], a[1] + 0.09, zz],
            );
            mb.quad(
              [b[0], b[1] - 0.02, zz - w],
              [a[0], a[1] - 0.02, zz - w],
              [a[0], a[1] + 0.09, zz],
              [b[0], b[1] + 0.09, zz],
            );
          }
    if (orn) {
      const s = clamp(rise * 0.2, 0.22, 0.8),
        py = y + rise - bh - s * 0.1;
      mb.use(orn).quad([-s * 0.8, py, 0.05], [0, py - s * 1.5, 0.05], [s * 0.8, py, 0.05], [0, py + s * 0.45, 0.05]);
      endTile(mb, 0, y + rise - 0.12, 0.06, 0.6, 0.86, 0.14);
    }
  }
  mb.pop();
}

// ------------------------------------------------------------------------------------------------ masonry and walls
/**
 * Battered castle masonry with a concave face. poly = outline at the top (y1), foot at y0 stands `batter` metres outside.
 * skip: indices of edges without a wall (edge i runs from poly[i] to poly[i+1] AFTER the outline was made clockwise from above).
 */
export function stoneWall(
  mb,
  poly,
  y0,
  y1,
  { batter = (y1 - y0) * 0.3, curve = 1.7, hex = HC.stone, corner = HC.stoneWarm, accents = true, skip = [] } = {},
  lod = 0,
) {
  const p = signedArea(poly) > 0 ? poly : poly.slice().reverse(),
    n = p.length,
    H = y1 - y0,
    nr = lod ? (H > 5 ? 2 : 1) : clamp(Math.round(H / 1.1), 2, 9),
    ring = Array.from({ length: nr + 1 }, (_, j) => offsetPoly(p, batter * (1 - j / nr) ** curve)),
    Y = (j) => y0 + (H * j) / nr;
  const at = (i, t, h, out) => {
    const q = clamp(h * nr, 0, nr),
      j = Math.min(nr - 1, Math.floor(q)),
      f = q - j,
      k = (i + 1) % n,
      L = (r) => [lerp(ring[r][i][0], ring[r][k][0], t), lerp(ring[r][i][1], ring[r][k][1], t)],
      a = L(j),
      b = L(j + 1),
      dx = p[k][0] - p[i][0],
      dz = p[k][1] - p[i][1],
      l = Math.hypot(dx, dz);
    return [lerp(a[0], b[0], f) + (dz / l) * out, y0 + h * H, lerp(a[1], b[1], f) - (dx / l) * out];
  };
  for (let i = 0; i < n; i++) {
    if (skip.includes(i)) continue;
    const k = (i + 1) % n,
      L = Math.hypot(p[k][0] - p[i][0], p[k][1] - p[i][1]);
    mb.use(hex, M.TATAMI_STONE);
    patch(mb, 1, nr, (s, j) => {
      const q = ring[j][s ? i : k];
      return [q[0], Y(j), q[1], (s ? 1 : 0) * L, Y(j)];
    });
    if (lod || !accents) continue;
    // long and short corner blocks, alternating from course to course
    const nc = Math.max(3, Math.round(H / 0.85)),
      block = (t0, t1, h0, h1, o, faces) => {
        const f = (t, h, e) => at(i, t, h, e),
          a = f(t1, h0, o),
          b = f(t0, h0, o),
          c = f(t0, h1, o),
          d = f(t1, h1, o);
        mb.quad(a, b, c, d);
        mb.quad(d, c, f(t0, h1, 0), f(t1, h1, 0));
        if (faces.includes('l')) mb.quad(b, f(t0, h0, 0), f(t0, h1, 0), c);
        if (faces.includes('r')) mb.quad(f(t1, h0, 0), a, d, f(t1, h1, 0));
      };
    for (const e of [0, 1]) {
      const q = e ? k : i,
        u = p[(q + n - 1) % n],
        w = p[(q + 1) % n],
        cr = (p[q][0] - u[0]) * (w[1] - p[q][1]) - (p[q][1] - u[1]) * (w[0] - p[q][0]);
      if (cr <= 0) continue;
      for (let c = 0; c < nc; c++) {
        const len = Math.min(0.4, ((c + e) % 2 ? 1.9 : 0.95) / L),
          h0 = (c + 0.03) / nc,
          h1 = (c + 0.97) / nc;
        mb.use(c % 3 ? corner : 0xd6d0c4);
        block(e ? 1 - len : -0.05 / L, e ? 1 + 0.05 / L : len, h0, h1, 0.05, e ? 'l' : 'r');
      }
    }
  }
}
/** Free standing wall with a stone foot, plaster panel and tiled cap. pts = [[x, z], ...]. loops: loopholes every n metres. */
export function plasterWall(
  mb,
  pts,
  y,
  {
    h = 2.3,
    w = 0.42,
    hex = HC.white,
    foot = HC.stoneDark,
    tile = HC.slate,
    ridge = HC.slateRidge,
    closed = false,
    loops = 0,
    stripes = 0,
    ribs = 0.6,
  } = {},
  lod = 0,
) {
  const s = w / 2,
    f = 0.45,
    e = s + 0.42,
    P = pts.map((q) => [q[0], y, q[1]]),
    S = [
      [-s - 0.06, 0, foot, M.STONE],
      [-s - 0.06, f, foot, M.STONE],
      [-s, f + 0.05, hex, M.PLASTER],
      [-s, h, HC.white],
      [-e, h - 0.02, ridge],
      [-e, h + 0.12, tile, M.ROOF_TILE],
      [-0.13, h + 0.52, ridge],
      [-0.13, h + 0.68, ridge],
      [0.13, h + 0.68, ridge],
      [0.13, h + 0.52, tile, M.ROOF_TILE],
      [e, h + 0.12, ridge],
      [e, h - 0.02, HC.white],
      [s, h, hex, M.PLASTER],
      [s, f + 0.05, foot, M.STONE],
      [s + 0.06, f, foot, M.STONE],
      [s + 0.06, 0],
    ];
  sweep(
    mb,
    P,
    lod
      ? [
          [-s, 0, hex],
          [-s, h, null],
          [-e, h, tile, M.ROOF_TILE],
          [0, h + 0.6, tile, M.ROOF_TILE],
          [e, h, null],
          [s, h, hex],
          [s, 0],
        ]
      : S,
    { closed, caps: lod ? false : hex },
  );
  if (lod) return;
  for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    mb.push().translate(a[0], y, a[1]).rotateY(yaw);
    if (stripes) {
      mb.use(0xe4dccb);
      for (let k = 0; k < stripes; k++) {
        const yy = 0.75 + ((h - 0.9) * k) / stripes;
        for (const q of [1, -1])
          mb.box(0.4, yy, q * (s - 0.01), L - 0.4, yy + 0.09, q * (s + 0.025), q > 0 ? 'ZyY' : 'zyY');
      }
    }
    if (loops) {
      mb.use(HC.ink);
      const n = Math.floor((L - 2) / loops);
      for (let k = 0; k < n; k++) {
        const x = (L - (n - 1) * loops) / 2 + k * loops;
        for (const q of [1, -1]) {
          const zz = q * (s + 0.025),
            t = k % 3;
          if (t === 1)
            q > 0
              ? mb.tri([x - 0.2, 1.05, zz], [x + 0.2, 1.05, zz], [x, 1.42, zz])
              : mb.tri([x + 0.2, 1.05, zz], [x - 0.2, 1.05, zz], [x, 1.42, zz]);
          else {
            const hw = t ? 0.17 : 0.09,
              y0 = t ? 1.08 : 0.95,
              y1 = t ? 1.42 : 1.6;
            q > 0
              ? mb.quad([x - hw, y0, zz], [x + hw, y0, zz], [x + hw, y1, zz], [x - hw, y1, zz])
              : mb.quad([x + hw, y0, zz], [x - hw, y0, zz], [x - hw, y1, zz], [x + hw, y1, zz]);
          }
        }
      }
    }
    // short tile ribs on the cap
    mb.use(tile, M.PLAIN);
    for (let x = 0.3; x < L - 0.2; x += ribs)
      for (const q of [1, -1]) {
        const p = [x, h + 0.54, q * 0.12],
          r = [x, h + 0.15, q * (e + 0.02)];
        for (const d of [0.07, -0.07]) {
          const A = [p[0] + d, p[1] - 0.03, p[2]],
            B = [r[0] + d, r[1] - 0.03, r[2]],
            A1 = [p[0], p[1] + 0.05, p[2]],
            B1 = [r[0], r[1] + 0.05, r[2]];
          d * q > 0 ? mb.quad(B, A, A1, B1) : mb.quad(A, B, B1, A1);
        }
      }
    mb.pop();
  }
}

// ------------------------------------------------------------------------------------------------ timber
/** Round timber column on a stone base. */
export function post(mb, x, y, z, r, h, hex = HC.red, lod = 0, base = true) {
  if (lod) {
    mb.use(hex).cyl(x, y, z, r, h, 5, { cap: false });
    return;
  }
  if (base) mb.use(HC.stoneWarm, M.STONE).cyl(x, y - 0.02, z, r * 1.6, 0.17, 12, { r1: r * 1.35 });
  mb.use(hex, M.PLAIN).cyl(x, y + (base ? 0.15 : 0), z, r, h - (base ? 0.15 : 0), 12, { r1: r * 0.94, cap: false });
}
/** Bracket cluster on a column head, facing yaw. s = size (1 = 1.2 m high), steps = arms outwards. Returns nothing, top is at y + 1.2 s. */
export function bracket(mb, x, y, z, yaw, s = 1, steps = 1, hex = HC.red, tip = HC.gold, corner = false) {
  mb.push().translate(x, y, z).rotateY(yaw).scale(s).use(hex);
  mb.cbox(0, 0, 0, 0.62, 0.32, 0.62, 'xXzZy');
  const cup = (cx, cy, cz) => mb.cbox(cx, cy, cz, 0.36, 0.22, 0.34, 'xXzZy');
  mb.cbox(0, 0.3, 0, 2.1, 0.26, 0.24, 'xXYzZy');
  for (const q of [-0.87, 0.87]) cup(q, 0.57, 0);
  for (let i = 1; i <= steps; i++) {
    const o = i * 0.72,
      yy = 0.32 + (i - 1) * 0.42;
    mb.use(hex).box(-0.13, yy, 0, 0.13, yy + 0.26, o + 0.3, 'xXYy');
    mb.use(tip).box(-0.13, yy, o + 0.28, 0.13, yy + 0.26, o + 0.3, 'Z');
    mb.use(hex);
    cup(0, yy + 0.26, o);
    if (!corner) {
      mb.cbox(0, yy + 0.47, o, 1.9 - i * 0.12, 0.24, 0.22, 'xXYzZy');
      for (const q of [-0.72, 0.72]) cup(q, yy + 0.7, o);
    }
  }
  mb.pop();
}
/** Height to keep free below a roof's wallTop so that a bracket of this size and reach stays under the falling soffit (slope = eave pitch). */
export const bracketDrop = (s, steps, slope = 0.42) =>
  s * (0.32 + 0.42 * (steps - 1) + 0.94 + steps * 0.72 * slope + 0.12);
/** Handrail along a path: posts, two rails, optional post caps. */
export function railing(
  mb,
  pts,
  { h = 1.0, every = 1.8, hex = HC.red, cap = null, r = 0.06, low = true } = {},
  lod = 0,
) {
  if (lod) return;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i],
      b = pts[i + 1],
      L = Math.hypot(b[0] - a[0], b[2] - a[2]),
      n = Math.max(1, Math.round(L / every)),
      q = (t, u) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) + u, lerp(a[2], b[2], t)];
    mb.use(hex);
    mb.beam(q(0, h - 0.06), q(1, h - 0.06), r * 2.1, r * 1.8);
    mb.beam(q(0, h * 0.62), q(1, h * 0.62), r * 1.1, r * 1.3);
    if (low) mb.beam(q(0, h * 0.2), q(1, h * 0.2), r * 1.1, r * 1.5);
    for (let k = i ? 1 : 0; k <= n; k++) {
      const p = q(k / n, 0),
        big = k === 0 || k === n;
      mb.use(hex).cbox(
        p[0],
        p[1],
        p[2],
        r * (big ? 2.8 : 1.7),
        big ? h + 0.12 : h - 0.12,
        r * (big ? 2.8 : 1.7),
        'xXzZY',
      );
      if (big && cap)
        lathe(
          mb.use(cap),
          p[0],
          p[2],
          [
            [r * 1.6, p[1] + h + 0.12],
            [r * 1.5, p[1] + h + 0.2],
            [r * 1.9, p[1] + h + 0.3],
            [r * 1.1, p[1] + h + 0.42],
            [0, p[1] + h + 0.52],
          ],
          8,
        );
    }
  }
}
/** Barred window standing off a wall. (x0,z0)-(x1,z1) with the outside on the right. The pane lights up at night. */
export function latticeWindow(
  mb,
  x0,
  z0,
  x1,
  z1,
  y0,
  y1,
  { frame = HC.woodDark, bars = HC.white, pane = HC.ink, lit = null, n, simple = false } = {},
  lod = 0,
) {
  const L = Math.hypot(x1 - x0, z1 - z0),
    H = y1 - y0,
    yaw = Math.atan2(-(z1 - z0), x1 - x0),
    glow = lit !== null || 0.3 * (pane >> 16) + 0.59 * ((pane >> 8) & 255) + 0.11 * (pane & 255) > 128,
    glass = () => mb.use(lit ?? pane, glow ? M.EMISSIVE : M.PLAIN);
  mb.push().translate(x0, y0, z0).rotateY(yaw);
  if (lod) {
    glass().quad([0, 0, 0.12], [L, 0, 0.12], [L, H, 0.12], [0, H, 0.12]);
    mb.pop();
    return;
  }
  if (simple) {
    mb.use(frame).box(-0.12, -0.12, 0, L + 0.12, H + 0.12, 0.06, 'xXyYZ');
    glass().quad([0, 0, 0.09], [L, 0, 0.09], [L, H, 0.09], [0, H, 0.09]);
    mb.use(bars);
    for (let i = 1; i < (n ?? 5); i++) mb.cbox((L * i) / (n ?? 5), 0, 0.12, 0.1, H, 0.06, 'xXZ');
    mb.pop();
    return;
  }
  glass().quad([0, 0, 0.03], [L, 0, 0.03], [L, H, 0.03], [0, H, 0.03]);
  mb.use(frame);
  const f = 0.13;
  mb.box(-f, -f, 0, L + f, 0, 0.16, 'xXYyZ')
    .box(-f, H, 0, L + f, H + f, 0.16, 'xXYyZ')
    .box(-f, 0, 0, 0, H, 0.14, 'xXZ')
    .box(L, 0, 0, L + f, H, 0.14, 'xXZ');
  mb.use(bars);
  const k = n ?? Math.max(2, Math.round(L / 0.32));
  for (let i = 1; i < k; i++) mb.cbox((L * i) / k, 0, 0.08, 0.085, H, 0.05, 'xXZ');
  mb.pop();
}
/** Row of paper sliding screens (shoji) with dark frames; glows warm at night. Outside on the right of 0 -> 1. */
export function paperScreen(
  mb,
  x0,
  z0,
  x1,
  z1,
  y0,
  y1,
  { panel = 1.8, frame = HC.woodDark, paper = 0xe9d9b0, bars = true } = {},
  lod = 0,
) {
  const L = Math.hypot(x1 - x0, z1 - z0),
    H = y1 - y0,
    yaw = Math.atan2(-(z1 - z0), x1 - x0),
    o = lod ? 0.12 : 0.05;
  mb.push()
    .translate(x0, y0, z0)
    .rotateY(yaw)
    .use(paper, M.EMISSIVE, 0)
    .quad([0, 0, o], [L, 0, o], [L, H, o], [0, H, o]);
  if (lod) {
    mb.pop();
    return;
  }
  const n = Math.max(1, Math.round(L / panel));
  mb.use(frame);
  for (let i = 0; i <= n; i++) mb.cbox((L * i) / n, 0, 0.09, 0.13, H, 0.12, 'xXZ');
  mb.box(0, 0, 0, L, 0.12, 0.12, 'YZ').box(0, H - 0.1, 0, L, H, 0.12, 'yZ');
  if (bars)
    for (let i = 0; i < n; i++) {
      const a = (L * i) / n + 0.065,
        w = L / n - 0.13;
      for (const q of [0.36, 0.68]) mb.box(a, H * q, 0, a + w, H * q + 0.035, 0.085, 'yYZ');
      mb.cbox(a + w / 2, 0.12, 0.07, 0.035, H - 0.22, 0.04, 'xXZ');
    }
  mb.pop();
}
/** Heavy double door with studs and iron bands, outside on the right of 0 -> 1. */
export function doorLeaf(
  mb,
  x0,
  z0,
  x1,
  z1,
  y0,
  y1,
  { hex = HC.woodDark, metal = HC.gold, frame = HC.woodDark } = {},
  lod = 0,
) {
  const L = Math.hypot(x1 - x0, z1 - z0),
    H = y1 - y0,
    yaw = Math.atan2(-(z1 - z0), x1 - x0);
  mb.push().translate(x0, y0, z0).rotateY(yaw).use(hex, M.WOOD);
  if (lod) {
    mb.quad([0, 0, 0.12], [L, 0, 0.12], [L, H, 0.12], [0, H, 0.12]);
    mb.pop();
    return;
  }
  mb.box(0.02, 0, 0, L / 2 - 0.02, H, 0.1, 'xXYZ').box(L / 2 + 0.02, 0, 0, L - 0.02, H, 0.1, 'xXYZ');
  mb.use(metal);
  for (const q of [0.16, 0.5, 0.84])
    mb.box(0.12, H * q, 0.1, L / 2 - 0.12, H * q + 0.12, 0.135, 'xXyYZ').box(
      L / 2 + 0.12,
      H * q,
      0.1,
      L - 0.12,
      H * q + 0.12,
      0.135,
      'xXyYZ',
    );
  for (const sx of [0.25, 0.75])
    for (const q of [0.33, 0.67])
      for (const d of [-0.12, 0.12]) mb.cbox(L * (sx + d), H * q, 0.13, 0.16, 0.16, 0.06, 'xXyYZ');
  mb.use(frame)
    .box(-0.2, 0, -0.05, 0, H + 0.2, 0.2, 'xXYZ')
    .box(L, 0, -0.05, L + 0.2, H + 0.2, 0.2, 'xXYZ')
    .box(0, H, -0.05, L, H + 0.2, 0.2, 'yYZ');
  mb.pop();
}
/** Name board with raised strokes. text: glyph keys, vertical = stacked. Facing yaw, centre (x,y,z). */
export function plaque(
  mb,
  x,
  y,
  z,
  w,
  h,
  text,
  { yaw = 0, hex = HC.ink, frame = HC.gold, ink = HC.gold, vertical = h > w, tilt = 0 } = {},
  lod = 0,
) {
  mb.push().translate(x, y, z).rotateY(yaw).rotateX(tilt);
  mb.use(frame).cbox(0, -h / 2, 0, w, h, 0.14, 'xXyYzZ');
  if (!lod) {
    mb.use(hex).quad(
      [-w / 2 + 0.09, -h / 2 + 0.09, 0.1],
      [w / 2 - 0.09, -h / 2 + 0.09, 0.1],
      [w / 2 - 0.09, h / 2 - 0.09, 0.1],
      [-w / 2 + 0.09, h / 2 - 0.09, 0.1],
    );
    const n = text.length,
      s = vertical ? Math.min(w * 0.72, ((h - 0.2) / n) * 0.86) : Math.min(h * 0.72, ((w - 0.2) / n) * 0.86);
    [...text].forEach((c, i) => {
      const q = (i - (n - 1) / 2) * (vertical ? (h - 0.2) / n : (w - 0.2) / n),
        cx = vertical ? 0 : q,
        cy = vertical ? -q : 0;
      glyph(mb, c, (u, v) => [cx + (u - 0.5) * s, cy + (v - 0.5) * s, 0.13], ink, 0.085);
    });
  }
  mb.pop();
}
// Brush strokes of the few characters written on lanterns and boards, unit square, y up.
const GLYPH = {
  霁: [
    '.2,.97 .8,.97',
    '.5,.97 .5,.64',
    '.1,.74 .1,.86 .9,.86 .9,.74',
    '.27,.76 .38,.74',
    '.27,.66 .38,.64',
    '.62,.76 .73,.74',
    '.62,.66 .73,.64',
    '.5,.58 .5,.5',
    '.14,.48 .86,.48',
    '.3,.46 .5,.34 .84,.2',
    '.7,.46 .5,.34 .16,.2',
    '.36,.26 .34,.1 .24,.01',
    '.64,.26 .64,.01',
  ],
  云: ['.2,.84 .8,.84', '.06,.56 .94,.56', '.5,.55 .2,.14 .78,.2', '.66,.36 .84,.06'],
  见: ['.24,.92 .24,.34', '.24,.92 .76,.92 .76,.34', '.5,.76 .48,.42 .3,.16 .1,.06', '.58,.4 .58,.1 .9,.1 .92,.24'],
  門: [
    '.1,.94 .1,.04',
    '.1,.94 .42,.94 .42,.6 .1,.6',
    '.1,.77 .42,.77',
    '.9,.94 .9,.04 .78,.1',
    '.9,.94 .58,.94 .58,.6 .9,.6',
    '.58,.77 .9,.77',
  ],
  寺: [
    '.5,.98 .5,.62',
    '.24,.82 .76,.82',
    '.06,.6 .94,.6',
    '.1,.38 .92,.38',
    '.68,.54 .68,.06 .54,.1',
    '.3,.28 .4,.14',
  ],
  神: [
    '.24,.96 .32,.84',
    '.08,.76 .42,.76 .06,.34',
    '.26,.52 .26,.02',
    '.32,.5 .44,.36',
    '.54,.78 .54,.3',
    '.54,.78 .92,.78 .92,.3',
    '.54,.54 .92,.54',
    '.54,.3 .92,.3',
    '.73,.98 .73,.02',
  ],
  宫: [
    '.5,.99 .5,.88',
    '.08,.7 .1,.86 .92,.86 .88,.7',
    '.28,.72 .72,.72 .72,.48 .28,.48 .28,.72',
    '.18,.34 .82,.34 .82,.04 .18,.04 .18,.34',
    '.5,.48 .46,.34',
  ],
  城: [
    '.18,.9 .18,.24',
    '.04,.62 .34,.62',
    '.02,.2 .36,.3',
    '.42,.74 .96,.74',
    '.44,.74 .42,.36 .32,.06',
    '.44,.5 .62,.5 .6,.24',
    '.68,.96 .74,.4 .94,.06 .98,.24',
    '.88,.56 .64,.1',
    '.82,.94 .92,.84',
  ],
  海: [
    '.1,.92 .2,.82',
    '.04,.66 .16,.56',
    '.06,.08 .22,.4',
    '.46,.96 .32,.7',
    '.4,.84 .94,.84',
    '.46,.68 .88,.68 .84,.08 .72,.1',
    '.46,.68 .4,.22 .92,.22',
    '.3,.45 .98,.45',
    '.62,.62 .68,.52',
    '.6,.4 .66,.28',
  ],
  福: [
    '.2,.96 .28,.84',
    '.06,.76 .38,.76 .04,.36',
    '.22,.52 .22,.02',
    '.28,.5 .4,.36',
    '.46,.92 .94,.92',
    '.54,.8 .86,.8 .86,.62 .54,.62 .54,.8',
    '.48,.48 .92,.48 .92,.04 .48,.04 .48,.48',
    '.7,.48 .7,.04',
    '.48,.26 .92,.26',
  ],
  祭: [
    '.36,.98 .1,.62',
    '.3,.86 .48,.86 .1,.46',
    '.56,.9 .84,.9 .6,.6',
    '.56,.8 .92,.48',
    '.28,.5 .72,.5',
    '.12,.34 .88,.34',
    '.5,.34 .5,.02 .4,.06',
    '.3,.24 .16,.08',
    '.7,.24 .86,.08',
  ],
};
/** Draws one character with flat strokes. map(u, v) -> [x, y, z] places the unit square, w = stroke width in units. */
export function glyph(mb, ch, map, hex, w = 0.1, div = 0) {
  const g = GLYPH[ch];
  if (!g) return;
  mb.use(hex, M.PLAIN);
  for (const st of g) {
    const p = st.split(' ').map((q) => q.split(',').map(Number));
    for (let i = 0; i < p.length - 1; i++) {
      let [ax, ay] = p[i],
        [bx, by] = p[i + 1];
      const dx = bx - ax,
        dy = by - ay,
        l = Math.hypot(dx, dy),
        ex = (dx / l) * w * 0.45,
        ey = (dy / l) * w * 0.45,
        nx = (-dy / l) * w * 0.5,
        ny = (dx / l) * w * 0.5;
      ax -= ex;
      ay -= ey;
      bx += ex;
      by += ey;
      const n = div ? Math.max(1, Math.ceil(l * div)) : 1; // div: pieces per unit, for curved surfaces
      for (let k = 0; k < n; k++) {
        const px = lerp(ax, bx, k / n),
          py = lerp(ay, by, k / n),
          qx = lerp(ax, bx, (k + 1) / n),
          qy = lerp(ay, by, (k + 1) / n);
        mb.quad(map(px - nx, py - ny), map(qx - nx, qy - ny), map(qx + nx, qy + ny), map(px + nx, py + ny));
      }
    }
  }
}

// ------------------------------------------------------------------------------------------------ objects
/** Granite lantern, about 2 m high at s = 1; the light box glows at night. */
export function stoneLantern(mb, x, y, z, s = 1, lod = 0, hex = 0xc9cbc6) {
  if (lod) return;
  const P = (l) => l.map(([r, h]) => [r * s, y + h * s]),
    H = [x, z];
  mb.use(hex, M.STONE);
  lathe(
    mb,
    ...H,
    P([
      [0.46, -0.05],
      [0.46, 0.16],
      [0.3, 0.26],
      [0.17, 0.34],
      [0.15, 1.02],
      [0.22, 1.08],
      [0.38, 1.2],
      [0.38, 1.28],
      [0, 1.28],
    ]),
    6,
  );
  mb.use(HC.glow, M.EMISSIVE, 20);
  lathe(
    mb,
    ...H,
    P([
      [0.24, 1.29],
      [0.24, 1.6],
    ]),
    6,
  );
  mb.use(hex, M.STONE);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    mb.cbox(
      x + Math.cos(a) * 0.25 * s,
      y + 1.28 * s,
      z - Math.sin(a) * 0.25 * s,
      0.075 * s,
      0.33 * s,
      0.075 * s,
      'xXzZ',
    );
  }
  lathe(
    mb,
    ...H,
    P([
      [0.26, 1.6],
      [0.56, 1.64],
      [0.56, 1.7],
      [0.3, 1.82],
      [0.12, 1.94],
      [0.1, 1.97],
      [0.14, 2.06],
      [0, 2.24],
    ]),
    6,
  );
}
/** Hanging paper lantern: centre (x,y,z), radius r, height h. ch: character on front and back. */
export function paperLantern(
  mb,
  x,
  y,
  z,
  r,
  h,
  {
    hex = 0xe2483a,
    cap = HC.ink,
    ch = null,
    ink = HC.ink,
    yaw = 0,
    day = 26,
    gold = null,
    ribs = Math.max(4, Math.round(h / 0.22)),
  } = {},
  lod = 0,
) {
  const seg = lod ? 6 : r > 0.8 ? 28 : r > 0.25 ? 12 : 8,
    R = (t) => r * (0.66 + 0.34 * Math.sin(Math.PI * clamp(t, 0, 1)) ** 0.55),
    n = lod ? 2 : ribs,
    hh = h * 0.84,
    y0 = y - hh / 2,
    prof = [];
  for (let i = 0; i < n; i++) {
    prof.push([R(i / n) - 0.0, y0 + (hh * i) / n]);
    if (!lod) prof.push([R((i + 0.5) / n) + 0.012 + r * 0.012, y0 + (hh * (i + 0.5)) / n]);
  }
  prof.push([R(1), y0 + hh]);
  lathe(mb.use(hex, M.EMISSIVE, day), x, z, prof, seg);
  mb.use(cap);
  const c = R(0);
  if (lod) return;
  if (r < 0.3) {
    for (const [a, b] of [
      [y0 - h * 0.08, y0 + 0.01],
      [y0 + hh - 0.01, y0 + hh + h * 0.08],
    ])
      mb.cyl(x, a, z, c * 1.04, b - a, 6, { capBottom: true });
    return;
  }
  lathe(
    mb,
    x,
    z,
    [
      [0, y0 - h * 0.08],
      [c * 1.04, y0 - h * 0.08],
      [c * 1.04, y0 + 0.01],
      [c * 0.8, y0 + 0.01],
    ],
    seg,
  );
  lathe(
    mb,
    x,
    z,
    [
      [c * 0.8, y0 + hh - 0.01],
      [c * 1.04, y0 + hh - 0.01],
      [c * 1.04, y0 + hh + h * 0.08],
      [0, y0 + hh + h * 0.08],
    ],
    seg,
  );
  if (gold) {
    mb.use(gold);
    lathe(
      mb,
      x,
      z,
      [
        [c * 1.07, y0 - h * 0.05],
        [c * 1.07, y0 - h * 0.02],
      ],
      seg,
    );
    lathe(
      mb,
      x,
      z,
      [
        [c * 1.07, y0 + hh + h * 0.02],
        [c * 1.07, y0 + hh + h * 0.05],
      ],
      seg,
    );
  }
  if (ch) {
    const k = [...ch].length,
      s = Math.min(hh / k, r * 1.5);
    [...ch].forEach((q, i) => {
      for (const f of [0, Math.PI])
        glyph(
          mb,
          q,
          (u, v) => {
            const yy = y + ((k - 1) / 2 - i) * s * 1.02 + (v - 0.5) * s * 0.86,
              a = yaw + f + ((u - 0.5) * s * 0.92) / r,
              rr = R((yy - y0) / hh) + 0.05 + r * 0.02;
            return [x + Math.sin(a) * rr, yy, z + Math.cos(a) * rr];
          },
          ink,
          0.095,
          r > 0.4 ? 8 : 4,
        );
    });
  }
}
/** Wooden lamp post with a small roof and paper box, about 2.4 m high. */
export function postLantern(mb, x, y, z, { h = 2.3, hex = HC.woodDark, roof = HC.slateRidge, s = 1 } = {}, lod = 0) {
  if (lod) return;
  mb.use(hex, M.PLAIN)
    .cbox(x, y - 0.05, z, 0.16 * s, h - 0.6, 0.16 * s, 'xXzZ')
    .cbox(x, y + h - 0.66, z, 0.52 * s, 0.07, 0.52 * s, 'xXzZyY');
  mb.use(HC.glow, M.EMISSIVE, 30).cbox(x, y + h - 0.59, z, 0.38 * s, 0.5, 0.38 * s, 'xXzZ');
  mb.use(hex);
  for (const [i, j] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ])
    mb.cbox(x + i * 0.2 * s, y + h - 0.59, z + j * 0.2 * s, 0.05, 0.5, 0.05, 'xXzZ');
  lathe(
    mb.use(roof),
    x,
    z,
    [
      [0.2 * s, y + h - 0.12],
      [0.5 * s, y + h - 0.1],
      [0.5 * s, y + h - 0.04],
      [0, y + h + 0.24],
    ],
    4,
    Math.PI / 4,
  );
}
/** Torii across local x. w = clear span between column axes, h = height of the top beam. */
export function torii(
  mb,
  x,
  y,
  z,
  { w = 8, h = 8, r = w * 0.05, hex = HC.wood, top = hex, crest = HC.gold, text = null, base = true } = {},
  lod = 0,
) {
  mb.push().translate(x, y, z);
  const n = lod ? 2 : r < 0.25 ? 6 : 14,
    L = w / 2 + r * 6,
    lean = w * 0.022,
    sg = lod ? 5 : r < 0.25 ? 8 : 16,
    y1 = h - r * 2.3;
  for (const s of [1, -1]) {
    mb.use(hex);
    tubeLean(mb, s * (w / 2 + lean), 0, s * (w / 2 - lean * 0.4), y1, r * 1.04, r * 0.92, sg);
    if (base)
      mb.use(HC.stoneDark, M.STONE).cyl(s * (w / 2 + lean), -0.05, 0, r * 1.55, 0.05 + r * 0.9, sg, { r1: r * 1.4 });
    if (!lod) mb.use(crest).cyl(s * (w / 2 + lean * 0.86), r * 2.2, 0, r * 1.12, r * 0.5, sg, { capBottom: true });
  }
  const cv = (s) => r * 1.5 * Math.abs(s) ** 2.4,
    path = (yy, l) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const s = -1 + (2 * i) / n;
        return [s * l, yy + cv(s), 0];
      });
  mb.use(hex);
  sweep(mb, path(y1, L - r * 1.4), [
    [-r * 0.85, -0.02],
    [-r * 0.85, r * 1.1],
    [r * 0.85, r * 1.1],
    [r * 0.85, -0.02],
    [-r * 0.85, -0.02],
  ]);
  mb.use(top);
  sweep(mb, path(y1 + r * 1.1, L), [
    [-r * 0.75, 0.01],
    [-r * 1.25, r * 0.9],
    [0, r * 1.35],
    [r * 1.25, r * 0.9],
    [r * 0.75, 0.01],
    [-r * 0.75, 0.01],
  ]);
  const yn = h * 0.71;
  mb.use(hex).box(-w / 2 - r * 3, yn, -r * 0.42, w / 2 + r * 3, yn + r * 1.35, r * 0.42, 'xXyYzZ');
  if (lod) {
    mb.pop();
    return;
  }
  for (const s of [1, -1])
    for (const q of [1, -1])
      mb.use(top).cbox((s * w) / 2 + q * r * 1.55, yn + r * 1.35, 0, r * 0.7, r * 0.42, r * 0.6, 'xXYzZ');
  mb.use(hex).box(-r * 0.6, yn + r * 1.35, -r * 0.4, r * 0.6, y1 + 0.1, r * 0.4, 'xXzZ');
  if (crest !== null)
    for (const s of [-1, 0, 1]) {
      if (!s && text) continue;
      for (const f of [1, -1]) {
        mb.push().translate(s * L * 0.5, y1 + r * 0.55 + cv(0.5) * Math.abs(s), f * (r * 0.85 + 0.03));
        if (f < 0) mb.rotateY(Math.PI);
        disc(mb.use(crest), 0, 0, 0, r * 0.42, 10);
        mb.pop();
      }
    }
  if (text)
    for (const f of [0, Math.PI])
      plaque(
        mb,
        0,
        yn + r * 1.35 + (y1 - yn - r * 1.35) * 0.5,
        f ? -r * 0.62 : r * 0.62,
        r * 2.1,
        y1 - yn - r * 1.1,
        text,
        { yaw: f },
        lod,
      );
  mb.pop();
}
function tubeLean(mb, x0, y0, x1, y1, r0, r1, seg) {
  const b = mb.nv;
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * TAU,
      c = Math.cos(a),
      s = -Math.sin(a);
    mb.v(x0 + c * r0, y0, s * r0, c, 0, s, a * r0, y0);
    mb.v(x1 + c * r1, y1, s * r1, c, 0, s, a * r0, y1);
  }
  for (let i = 0; i < seg; i++) {
    const k = b + i * 2;
    mb.i3(k, k + 2, k + 1);
    mb.i3(k + 1, k + 2, k + 3);
  }
}
/** Flat disc facing +z. */
export function disc(mb, x, y, z, r, seg = 12) {
  const c = mb.v(x, y, z, 0, 0, 1);
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * TAU;
    mb.v(x + Math.cos(a) * r, y + Math.sin(a) * r, z, 0, 0, 1);
  }
  for (let i = 0; i < seg; i++) mb.i3(c, c + 1 + i, c + 2 + i);
  return mb;
}
/** Straw rope with paper streamers between two points; sag in metres. */
export function rope(mb, a, b, r = 0.18, sag = 0.4, n = 4, lod = 0) {
  if (lod) return;
  const P = Array.from({ length: 17 }, (_, i) => {
    const t = i / 16;
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - sag * 4 * t * (1 - t), lerp(a[2], b[2], t)];
  });
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]),
    dx = (b[0] - a[0]) / L,
    dz = (b[2] - a[2]) / L;
  mb.use(0xe3cf94);
  for (let i = 0; i < 16; i++) {
    const t = (i + 0.5) / 16,
      k = 0.55 + 0.45 * Math.sin(Math.PI * t);
    mb.tube([P[i], P[i + 1]], r * k, 7);
  }
  for (let i = 1; i <= n; i++) {
    const p = P[Math.round((16 * i) / (n + 1))];
    mb.use(0xf8f6f0);
    let y = p[1] - r * 0.7;
    for (let k = 0; k < 3; k++) {
      const o = (k - 1) * 0.13,
        w = 0.12;
      for (const f of [1, -1]) {
        const X = (u) => [p[0] + dx * (o + u * w * f) + dz * 0.012 * f, p[2] + dz * (o + u * w * f) - dx * 0.012 * f],
          l = X(-1),
          q = X(1);
        mb.quad([l[0], y - 0.27, l[1]], [q[0], y - 0.27, q[1]], [q[0], y, q[1]], [l[0], y, l[1]]);
      }
      y -= 0.27;
    }
  }
}
/** Golden dolphin-fish on a ridge end: s = height, tail up, head looking towards local -x (rotate with yaw). */
export function shachi(mb, x, y, z, yaw, s = 2.4, lod = 0, hex = HC.gold) {
  mb.push().translate(x, y, z).rotateY(yaw).scale(s).use(hex);
  const C = [
    [0.05, 0.16, 0.17],
    [0.2, 0.2, 0.19],
    [0.36, 0.34, 0.16],
    [0.42, 0.52, 0.12],
    [0.36, 0.7, 0.075],
    [0.24, 0.84, 0.04],
  ];
  if (lod) {
    for (let i = 0; i < 5; i += 2) {
      const a = C[i],
        b = C[Math.min(5, i + 2)];
      mb.beam([a[0] - 0.2, a[1] - 0.06, 0], [b[0] - 0.2, b[1] - 0.06, 0], a[2] * 1.5, a[2] * 1.7);
    }
    mb.pop();
    return;
  }
  const seg = 8,
    base = mb.nv;
  C.forEach(([px, py, r], i) => {
    const a = C[Math.max(0, i - 1)],
      b = C[Math.min(5, i + 1)],
      tx = b[0] - a[0],
      ty = b[1] - a[1],
      l = Math.hypot(tx, ty),
      nx = -ty / l,
      ny = tx / l;
    for (let k = 0; k <= seg; k++) {
      const q = (k / seg) * TAU,
        c = Math.cos(q),
        d = Math.sin(q);
      mb.v(px - 0.2 + nx * c * r, py - 0.06 + ny * c * r, d * r * 0.75, nx * c, ny * c, d);
    }
  });
  for (let i = 0; i < 5; i++)
    for (let k = 0; k < seg; k++) {
      const a = base + i * (seg + 1) + k,
        b = a + seg + 1;
      mb.i3(a, a + 1, b);
      mb.i3(a + 1, b + 1, b);
    }
  const fin = (a, b, c) => {
    mb.tri(a, b, c);
    mb.tri(a, c, b);
  };
  mb.sphere(-0.2, 0.12, 0, 0.19, 8, 5, { sy: 0.85 });
  fin([0.05, 0.75, 0], [-0.16, 1.0, 0.14], [0.02, 0.84, 0.02]);
  fin([0.05, 0.75, 0], [-0.16, 1.0, -0.14], [0.02, 0.84, -0.02]);
  fin([0.04, 0.76, 0], [0.24, 0.98, 0], [0.12, 0.72, 0]);
  fin([0.18, 0.4, 0], [0.4, 0.5, 0], [0.24, 0.6, 0]);
  fin([0.05, 0.16, 0.1], [0.2, 0.02, 0.32], [0.24, 0.26, 0.1]);
  fin([0.05, 0.16, -0.1], [0.24, 0.26, -0.1], [0.2, 0.02, -0.32]);
  mb.pop();
}
/** Pagoda spire (sorin): total height h above y. */
export function finial(mb, x, y, z, h, lod = 0, hex = HC.gold) {
  const q = h / 14,
    P = (l) => l.map(([r, t]) => [r * q, y + t * q]);
  mb.use(hex);
  if (lod) {
    lathe(
      mb,
      x,
      z,
      P([
        [0.8, 0],
        [0.5, 2],
        [0.75, 3],
        [0.55, 9.5],
        [0.05, 14],
      ]),
      5,
    );
    return;
  }
  lathe(
    mb,
    x,
    z,
    P([
      [1.0, -0.4],
      [1.0, 0.7],
      [0.75, 0.75],
      [0.7, 1.3],
      [0.9, 1.35],
      [0.45, 1.75],
      [0.12, 1.9],
      [0.12, 11.4],
      [0.3, 11.55],
      [0.42, 11.9],
      [0.25, 12.3],
      [0.1, 12.5],
      [0.32, 12.9],
      [0.3, 13.2],
      [0, 14],
    ]),
    12,
  );
  for (let i = 0; i < 9; i++) {
    const yy = 2.3 + i * 0.82,
      r = 1.0 - i * 0.045;
    lathe(
      mb,
      x,
      z,
      P([
        [r * 0.72, yy],
        [r, yy],
        [r, yy + 0.24],
        [r * 0.72, yy + 0.24],
        [r * 0.72, yy],
      ]),
      14,
    );
    for (const a of [0, Math.PI / 2])
      mb.push()
        .translate(x, y + (yy + 0.06) * q, z)
        .rotateY(a)
        .cbox(0, 0, 0, r * 1.5 * q, 0.1 * q, 0.1 * q, 'yYzZ')
        .pop();
  }
  for (let k = 0; k < 4; k++) {
    mb.push()
      .translate(x, y, z)
      .rotateY((k * Math.PI) / 2);
    const a = [0.12 * q, 9.8 * q, 0],
      b = [0.95 * q, 10.4 * q, 0],
      c = [0.55 * q, 11.2 * q, 0],
      d = [0.12 * q, 11.5 * q, 0];
    mb.quad(a, b, c, d);
    mb.quad(d, c, b, a);
    mb.pop();
  }
}
/** Seated guardian beast on a plinth, facing local +z. */
export function guardian(mb, x, y, z, yaw, s = 1, lod = 0, hex = 0xbfc6c4) {
  if (lod) return;
  mb.push().translate(x, y, z).rotateY(yaw).scale(s);
  mb.use(HC.stoneWarm, M.STONE)
    .cbox(0, -0.05, 0, 1.5, 0.35, 2.0)
    .cbox(0, 0.3, 0, 1.15, 0.9, 1.6)
    .cbox(0, 1.2, 0, 1.35, 0.16, 1.85, 'xXYzZy');
  mb.use(hex, M.STONE);
  const Y = 1.36;
  mb.sphere(0, Y + 0.38, -0.42, 0.42, 10, 6, { sy: 0.95 });
  mb.sphere(0, Y + 0.78, 0.02, 0.36, 10, 6, { sy: 1.35 });
  mb.sphere(0, Y + 1.36, 0.22, 0.33, 10, 6);
  mb.cbox(0, Y + 1.12, 0.5, 0.32, 0.26, 0.24, 'xXYyZ');
  for (const q of [1, -1]) {
    mb.cyl(q * 0.2, Y, 0.38, 0.13, 0.95, 8, { r1: 0.11, cap: false });
    mb.cbox(q * 0.2, Y, 0.47, 0.26, 0.15, 0.36, 'xXYzZ');
    mb.sphere(q * 0.3, Y + 0.16, -0.05, 0.2, 7, 4);
    mb.cyl(q * 0.22, Y + 1.56, 0.12, 0.1, 0.24, 5, { r1: 0.02, cap: false });
    mb.sphere(q * 0.3, Y + 1.28, 0.08, 0.17, 6, 4);
  }
  mb.sphere(0, Y + 0.95, -0.72, 0.2, 7, 5, { sy: 1.8 });
  mb.pop();
}
/** Trained pine with flat needle pads, trunk foot at (x,y,z). About 300 triangles. */
export function cloudPine(mb, x, y, z, h, rng, lod = 0) {
  const a = rng.f(0, TAU),
    n = 5,
    R = [],
    c = rng.pick([0x4b9364, 0x569e62, 0x438a62]);
  let px = x,
    pz = z;
  const T = [[x, y - 0.2, z]];
  for (let i = 1; i <= n; i++) {
    const b = a + i * 2.3 + rng.f(-0.4, 0.4);
    px += Math.cos(b) * h * 0.09;
    pz += Math.sin(b) * h * 0.09;
    T.push([px, y + (h * 0.9 * i) / n, pz]);
    R.push([b + 2.6 + rng.f(-0.5, 0.5), rng.f(0.85, 1.15)]);
  }
  if (lod) {
    mb.use(c, M.LEAVES);
    farBlob(mb, x, y + h * 0.62, z, h * 0.42, 0.8);
    return;
  }
  mb.use(0x8a6650, M.WOOD).tube(T, h * 0.028 + 0.05, 6);
  mb.use(c, M.LEAVES);
  for (let i = 1; i <= n; i++) {
    const r = h * (0.3 - 0.035 * i) * R[i - 1][1],
      q = R[i - 1][0],
      d = i === n ? 0 : h * 0.2,
      X = T[i][0] + Math.cos(q) * d,
      Z = T[i][2] + Math.sin(q) * d,
      Y = T[i][1] + h * 0.02;
    if (d) {
      mb.use(0x8a6650).tube(
        [
          [T[i][0], T[i][1] - h * 0.05, T[i][2]],
          [X, Y, Z],
        ],
        h * 0.014 + 0.02,
        5,
      );
      mb.use(c, M.LEAVES);
    }
    mb.sphere(X, Y, Z, r, 9, 5, { sy: 0.42 });
    mb.sphere(X + Math.cos(q + 1.9) * r * 0.6, Y - r * 0.1, Z + Math.sin(q + 1.9) * r * 0.6, r * 0.66, 7, 4, {
      sy: 0.42,
    });
  }
}
function farBlob(mb, x, y, z, r, sy) {
  mb.sphere(x, y, z, r, 5, 3, { sy });
}
/** Cheap crown for lod 1: 20 triangles. */
export function farTree(mb, x, y, z, h, hex = 0x6fb45c, w = 0.42) {
  mb.use(hex, M.LEAVES);
  farBlob(mb, x, y + h * 0.58, z, h * w, 0.95);
}
/** Straw wrapped sake barrel lying in a rack, face towards +z. */
export function barrel(mb, x, y, z, r, len, hex, band, ch, lod = 0) {
  mb.push()
    .translate(x, y, z)
    .rotateX(Math.PI / 2);
  mb.use(0xeadfbd);
  lathe(
    mb,
    0,
    0,
    [
      [r * 0.93, 0],
      [r, len * 0.25],
      [r, len * 0.75],
      [r * 0.93, len],
    ],
    lod ? 6 : 12,
  );
  mb.pop();
  mb.push().translate(x, y, z + len);
  disc(mb.use(hex), 0, 0, 0, r * 0.93, lod ? 6 : 12);
  if (!lod) {
    mb.use(band);
    mb.quad(
      [-r * 0.62, r * 0.42, 0.03],
      [r * 0.62, r * 0.42, 0.03],
      [r * 0.5, r * 0.62, 0.03],
      [-r * 0.5, r * 0.62, 0.03],
    );
    mb.quad(
      [-r * 0.5, -r * 0.7, 0.03],
      [r * 0.5, -r * 0.7, 0.03],
      [r * 0.62, -r * 0.5, 0.03],
      [-r * 0.62, -r * 0.5, 0.03],
    );
    glyph(mb, ch, (u, v) => [(u - 0.5) * r * 0.95, (v - 0.5) * r * 0.85, 0.03], band, 0.13);
  }
  mb.pop();
}
/** Purification pavilion with a stone basin, ladles and an open roof. Footprint about 7 x 5 m. */
export function basin(
  mb,
  x,
  y,
  z,
  yaw,
  {
    hex = HC.woodDark,
    tile = HC.slate,
    ridge = HC.slateRidge,
    mat = M.ROOF_TILE,
    w = 6.4,
    d = 4.4,
    orn = HC.gold,
  } = {},
  lod = 0,
) {
  mb.push().translate(x, y, z).rotateY(yaw);
  curvedRoof(
    mb,
    {
      y: 3.9,
      a: w / 2 + 1.1,
      b: d / 2 + 1.1,
      type: 'irimoya',
      inset: 1.7,
      rise: 1.9,
      over: 1.1,
      lift: 0.3,
      hex: tile,
      ridge,
      mat,
      soffit: hex,
      board: hex,
      gable: hex,
      rw: 0.5,
      rh: 0.5,
      hipW: 0.26,
      hipH: 0.24,
      orn,
      lattice: false,
      disc: null,
      rib: 0.45,
      flat: true,
      ceiling: true,
    },
    lod,
  );
  for (const i of [1, -1])
    for (const j of [1, -1]) post(mb, i * (w / 2 - 0.2), 0, j * (d / 2 - 0.2), 0.16, 4.0, hex, lod);
  if (!lod) {
    mb.use(hex);
    for (const j of [1, -1])
      mb.box(-w / 2 + 0.2, 3.35, j * (d / 2 - 0.2) - 0.1, w / 2 - 0.2, 3.65, j * (d / 2 - 0.2) + 0.1, 'yYzZ');
    for (const i of [1, -1])
      mb.box(i * (w / 2 - 0.2) - 0.1, 3.36, -d / 2 + 0.3, i * (w / 2 - 0.2) + 0.1, 3.64, d / 2 - 0.3, 'xXyY');
  }
  mb.use(HC.stoneDark, M.STONE).box(-w * 0.32, 0, -0.75, w * 0.32, 0.8, 0.75, 'xXzZ');
  if (lod) {
    mb.pop();
    return;
  }
  const a = w * 0.32;
  mb.use(0xb4bcbc, M.STONE)
    .box(-a, 0, 0.55, a, 0.8, 0.75, 'Y')
    .box(-a, 0, -0.75, a, 0.8, -0.55, 'Y')
    .box(-a, 0, -0.55, -a + 0.2, 0.8, 0.55, 'Y')
    .box(a - 0.2, 0, -0.55, a, 0.8, 0.55, 'Y');
  mb.use(0x8ad2ee, M.WATER_STILL).box(-a + 0.2, 0, -0.55, a - 0.2, 0.7, 0.55, 'Y');
  mb.use(HC.woodPale);
  for (const j of [0.35, -0.35]) mb.beam([-a - 0.1, 0.86, j], [a + 0.1, 0.86, j], 0.07, 0.07);
  for (let i = 0; i < 6; i++) {
    const X = -a + 0.5 + (i * (2 * a - 1)) / 5;
    mb.beam([X, 0.93, 0.62], [X, 0.93, -0.3], 0.035, 0.035);
    mb.cyl(X, 0.88, -0.34, 0.07, 0.12, 6, { capBottom: true });
  }
  mb.use(0x8a9aa0).cyl(-a + 0.4, 0.8, 0, 0.09, 0.55, 8);
  mb.beam([-a + 0.4, 1.25, 0], [-a + 0.85, 1.2, 0], 0.1, 0.1);
  mb.pop();
}
/** Arched timber bridge along z between zA (+z end) and zB, deck width w, abutment heights yA and yB, camber c. Returns y(z). */
export function vermilionBridge(
  mb,
  x,
  zA,
  zB,
  yA,
  yB,
  { w = 5, c = 1.6, hex = HC.red, deck = HC.woodPale, foot = 0, cap = HC.gold, piers = 3 } = {},
  lod = 0,
) {
  const n = lod ? 4 : 24,
    Y = (t) => lerp(yA, yB, t) + c * 4 * t * (1 - t),
    Z = (t) => lerp(zA, zB, t),
    P = (dx, dy) => Array.from({ length: n + 1 }, (_, i) => [x + dx, Y(i / n) + dy, Z(i / n)]);
  sweep(
    mb,
    P(0, 0),
    [
      [-w / 2, -0.35, hex],
      [-w / 2, 0, deck, M.WOOD],
      [w / 2, 0, hex],
      [w / 2, -0.35, hex],
      [-w / 2, -0.35],
    ],
    { caps: false },
  );
  if (lod) {
    for (const s of [1, -1])
      sweep(
        mb,
        P(s * (w / 2 - 0.12), 0),
        [
          [-0.12, 0.7, hex],
          [-0.12, 1.1, hex],
          [0.12, 1.1, hex],
          [0.12, 0.7],
        ],
        { caps: false },
      );
    return Y;
  }
  for (const s of [1, -1]) {
    const q = Array.from({ length: 9 }, (_, i) => [x + s * (w / 2 - 0.14), Y(i / 8), Z(i / 8)]);
    railing(mb, q, { h: 1.15, every: Math.abs(zB - zA) / 8 / 2, hex, cap, r: 0.075 });
  }
  for (let i = 1; i <= piers; i++) {
    const t = i / (piers + 1);
    for (const s of [1, -1]) mb.use(hex).cyl(x + s * w * 0.36, foot, Z(t), 0.2, Y(t) - 0.3 - foot, 10, { cap: false });
    mb.use(hex).box(x - w / 2 + 0.1, Y(t) - 0.8, Z(t) - 0.17, x + w / 2 - 0.1, Y(t) - 0.45, Z(t) + 0.17, 'xXyYzZ');
    mb.box(
      x - w * 0.36,
      lerp(foot, Y(t), 0.35),
      Z(t) - 0.08,
      x + w * 0.36,
      lerp(foot, Y(t), 0.35) + 0.2,
      Z(t) + 0.08,
      'yYzZ',
    );
  }
  return Y;
}
/** Ring of flat stones or planks around a polygon (pond edge): inner outline poly, width w, top y, foot y0. */
export function prismRing(mb, poly, w, y0, y1) {
  const a = offsetPoly(poly, 0),
    b = offsetPoly(poly, w),
    n = a.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    mb.quad([b[j][0], y0, b[j][1]], [b[i][0], y0, b[i][1]], [b[i][0], y1, b[i][1]], [b[j][0], y1, b[j][1]]);
    mb.quad([a[i][0], y0, a[i][1]], [a[j][0], y0, a[j][1]], [a[j][0], y1, a[j][1]], [a[i][0], y1, a[i][1]]);
    mb.quad([b[j][0], y1, b[j][1]], [b[i][0], y1, b[i][1]], [a[i][0], y1, a[i][1]], [a[j][0], y1, a[j][1]]);
  }
}
/** Festival booth, front +z, footprint w x 2.3 m: striped tent roof, lit sign board, counter with goods. About 150 triangles. */
export function stall(mb, x, y, z, yaw, rng, { w = 3, hex = 0xe45a48, alt = 0xf8f4ea, slot = 40 } = {}, lod = 0) {
  const d = 1.15,
    s = w / 2,
    eave = 2.25,
    top = 3.0,
    goods = rng.pick([
      [0xf2a9c0, 0xf7e3b0, 0x9fd0a8],
      [0xe9c06a, 0xc98a5a, 0xf0e2c0],
      [0x7fb2e0, 0xe2604c, 0xf4f1ea],
      [0xf0b64a, 0xd98b66, 0x8cc66e],
    ]),
    hs = Array.from({ length: 5 }, () => rng.f(0.08, 0.32));
  mb.push().translate(x, y, z).rotateY(yaw);
  if (lod) {
    mb.use(hex)
      .quad([-s, eave, d], [s, eave, d], [s, top, 0], [-s, top, 0])
      .quad([s, eave, -d], [-s, eave, -d], [-s, top, 0], [s, top, 0]);
    mb.use(0xd9c7a8).box(-s + 0.2, 0, -d + 0.2, s - 0.2, 0.9, d - 0.2, 'xXYzZ');
    mb.pop();
    return;
  }
  mb.use(0xe8e6e0);
  for (const i of [1, -1])
    for (const j of [1, -1]) mb.cbox(i * (s - 0.1), 0, j * (d - 0.1), 0.07, eave + 0.02, 0.07, 'xXzZ');
  const n = 6,
    a = s + 0.12,
    b = d + 0.12;
  for (let i = 0; i < n; i++) {
    const p = -a + (2 * a * i) / n,
      q = p + (2 * a) / n;
    mb.use(i & 1 ? alt : hex);
    mb.quad([p, eave, b], [q, eave, b], [q, top, 0], [p, top, 0]).quad(
      [q, eave, -b],
      [p, eave, -b],
      [p, top, 0],
      [q, top, 0],
    );
    mb.quad([p, eave - 0.24, b], [q, eave - 0.24, b], [q, eave, b], [p, eave, b]).quad(
      [q, eave - 0.24, -b],
      [p, eave - 0.24, -b],
      [p, eave, -b],
      [q, eave, -b],
    );
  }
  mb.use(alt);
  for (const [u, v] of [
    [b, 1],
    [-b, -1],
  ])
    mb.quad([a * v, eave - 0.02, u], [-a * v, eave - 0.02, u], [-a * v, top - 0.02, 0], [a * v, top - 0.02, 0]);
  mb.tri([a, eave, b], [a, eave, -b], [a, top, 0]).tri([-a, eave, -b], [-a, eave, b], [-a, top, 0]);
  mb.use(HC.woodPale, M.WOOD).box(-s + 0.16, 0, 0.35, s - 0.16, 0.82, d - 0.18, 'xXYzZ');
  mb.use(hex).box(-s + 0.14, 0.3, d - 0.18, s - 0.14, 0.78, d - 0.14, 'xXyYZ');
  goods
    .concat(goods)
    .slice(0, 5)
    .forEach((c, i) => {
      const u = -s + 0.3 + (i * (w - 0.6)) / 5;
      mb.use(c).box(u, 0.82, 0.45, u + (w - 0.6) / 5 - 0.1, 0.82 + hs[i], d - 0.3, 'xXYzZ');
    });
  mb.use(HC.woodDark).box(-s + 0.3, eave - 0.42, b + 0.03, s - 0.3, eave + 0.16, b + 0.08, 'xXyYz');
  mb.sign('h', slot, 0, eave - 0.13, b + 0.1, w - 0.62, 0.54);
  mb.use(HC.glow, M.EMISSIVE, 60);
  for (const q of [-1, 1]) mb.cbox(q * s * 0.45, eave - 0.3, 0.1, 0.16, 0.2, 0.16, 'xXyzZ');
  mb.pop();
}
/** Large paper umbrella over a felt covered bench. */
export function parasol(mb, x, y, z, yaw, { hex = 0xd9483a, r = 1.5, bench = true } = {}, lod = 0) {
  if (lod) return;
  mb.push().translate(x, y, z).rotateY(yaw);
  mb.use(HC.woodDark).cyl(0, 0, 0, 0.04, 2.75, 6);
  const o = [0, 0];
  lathe(
    mb.use(hex),
    ...o,
    [
      [r, 2.05],
      [r, 2.14],
      [r * 0.72, 2.36],
    ],
    14,
  );
  lathe(
    mb.use(0xf8f1e2),
    ...o,
    [
      [r * 0.72, 2.36],
      [r * 0.6, 2.44],
    ],
    14,
  );
  lathe(
    mb.use(hex),
    ...o,
    [
      [r * 0.6, 2.44],
      [0.06, 2.78],
      [0, 2.9],
    ],
    14,
  );
  lathe(
    mb.use(0xe9b7a0),
    ...o,
    [
      [0, 2.7],
      [r, 2.05],
    ],
    14,
  );
  if (bench) {
    mb.use(HC.wood).box(-1.0, 0.32, 0.25, 1.0, 0.4, 1.05, 'xXyzZ');
    for (const i of [1, -1]) for (const j of [0.32, 0.98]) mb.cbox(i * 0.9, 0, j, 0.08, 0.32, 0.08, 'xXzZ');
    mb.use(hex).box(-0.86, 0.4, 0.23, 0.86, 0.43, 1.07, 'xXYzZ');
  }
  mb.pop();
}
/** Tall cloth banner on a pole, cloth along local +x. ch: glyph key or null for a white crest. */
export function banner(mb, x, y, z, yaw, { h = 5, w = 0.85, hex = 0xe2604c, ink = 0xf6f2e8, ch = null } = {}, lod = 0) {
  if (lod) return;
  mb.push().translate(x, y, z).rotateY(yaw).use(HC.woodDark).cyl(0, 0, 0, 0.05, h, 6);
  mb.beam([0, h - 0.2, 0], [w + 0.15, h - 0.2, 0], 0.05);
  const y0 = h * 0.32,
    y1 = h - 0.25;
  for (const f of [0, Math.PI]) {
    mb.push()
      .translate(0.1 + w / 2, 0, 0)
      .rotateY(f)
      .use(hex);
    mb.quad([-w / 2, y0, 0.012], [w / 2, y0, 0.012], [w / 2, y1, 0.012], [-w / 2, y1, 0.012]);
    const s = w * 0.72;
    if (ch) glyph(mb, ch, (u, v) => [(u - 0.5) * s, y1 - 0.12 - s + v * s, 0.036], ink, 0.12);
    else
      mb.use(ink).quad(
        [-s / 3, y1 - 0.75, 0.036],
        [s / 3, y1 - 0.75, 0.036],
        [s / 3, y1 - 0.75 + s * 0.67, 0.036],
        [-s / 3, y1 - 0.75 + s * 0.67, 0.036],
      );
    mb.use(ink).quad(
      [-w / 2 + 0.06, y0 + 0.15, 0.036],
      [w / 2 - 0.06, y0 + 0.15, 0.036],
      [w / 2 - 0.06, y0 + 0.4, 0.036],
      [-w / 2 + 0.06, y0 + 0.4, 0.036],
    );
    mb.pop();
  }
  mb.pop();
}
/** Wooden rowing boat of length L along local z, water line at y. */
export function rowboat(mb, x, y, z, yaw, { L = 5.2, hex = 0xb07a4e, roof = null } = {}, lod = 0) {
  mb.push().translate(x, y, z).rotateY(yaw);
  const n = lod ? 3 : 8,
    W = (t) => 0.78 * (1 - Math.abs(t) ** 2.6) + 0.05,
    H = (t) => 0.42 + 0.3 * t * t,
    at = (g, y0) => (i, j) => {
      const t = -1 + (2 * i) / n,
        q = j - 1.5,
        e = Math.abs(q) > 1;
      return [Math.sign(q) * (W(t) - g) * (e ? 1 : 0.72), e ? H(t) : y0, (t * L) / 2 - Math.sign(t) * g, i, j];
    };
  mb.use(hex, M.WOOD);
  patch(mb, n, 3, at(0, -0.15));
  if (!lod) {
    mb.use(HC.woodPale, M.WOOD);
    patch(mb, n, 3, at(0.07, 0.08), true);
    mb.use(HC.woodDark);
    for (const s of [1, -1])
      patch(
        mb,
        n,
        1,
        (i, j) => {
          const t = -1 + (2 * i) / n,
            w = W(t) - (j ? 0 : 0.07);
          return [s * w, H(t), (t * L) / 2 - (j ? 0 : Math.sign(t) * 0.07), i, j];
        },
        s < 0,
      );
    mb.use(HC.wood);
    for (const q of [-0.45, 0.05, 0.5]) mb.cbox(0, 0.28, (q * L) / 2, W(q) * 1.6, 0.05, 0.26, 'yYzZ');
    for (const s of [1, -1]) mb.beam([s * 0.55, 0.5, -0.9], [s * 1.15, 0.12, 1.1], 0.05, 0.08);
  }
  if (roof !== null) {
    const Y = 1.85;
    mb.use(roof).quad([-0.95, Y, 1.5], [0.95, Y, 1.5], [0.95, Y, -1.5], [-0.95, Y, -1.5]);
    if (!lod) {
      mb.quad([-0.95, Y - 0.02, -1.5], [0.95, Y - 0.02, -1.5], [0.95, Y - 0.02, 1.5], [-0.95, Y - 0.02, 1.5]);
      mb.use(HC.woodDark);
      for (const i of [1, -1]) for (const j of [1, -1]) mb.cbox(i * 0.6, 0.45, j * 1.3, 0.06, Y - 0.47, 0.06, 'xXzZ');
    }
  }
  mb.pop();
}
/** Round stone rim with soil for a tree on a paved court; plant the tree at y + 0.3. */
export function treeRing(mb, x, y, z, r = 1.6, lod = 0, fill = 0x9ccb74) {
  if (lod) return;
  lathe(
    mb.use(HC.granite, M.STONE),
    x,
    z,
    [
      [r, y],
      [r, y + 0.4],
      [r - 0.28, y + 0.4],
      [r - 0.28, y + 0.25],
    ],
    14,
  );
  mb.use(fill, M.GRASS).cyl(x, y + 0.2, z, r - 0.27, 0.12, 14);
}
