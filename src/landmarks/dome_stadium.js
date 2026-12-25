// 彩桥巨蛋 Saikyou Dome: air-supported cable-net dome (type: Japanese baseball domes). Rounded-square plan, inclined compression ring
// that is low behind home plate (south) and high in the outfield (north), quilted white membrane between two crossing sets of cables,
// raking concrete frames around the concourse deck, and a facade of fins that runs once through the rainbow around the building.
// The file also exports `kit`, the small modelling helpers shared with the other landmarks of the same author.
import { M } from '../../core/matids.js';
import { triangulate, signedArea } from '../../core/geo.js';
import { Rng, hashN } from '../../core/rng.js';
import { gardenTree, shrub, planter, hedge } from '../../core/plantkit.js';
import { halo, disc, GLOW } from '../layers/night.kit.js';

// ------------------------------------------------------------------------------------------------ kit
const TAU = Math.PI * 2,
  { sin, cos, abs, min, max, hypot, sqrt, atan2, PI } = Math;
const mix = (a, b, t) => a + (b - a) * t,
  sat = (t) => max(0, min(1, t)),
  smooth = (a, b, t) => {
    t = sat((t - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
const mixHex = (a, b, t) =>
  (Math.round(mix(a >> 16, b >> 16, t)) << 16) |
  (Math.round(mix((a >> 8) & 255, (b >> 8) & 255, t)) << 8) |
  Math.round(mix(a & 255, b & 255, t));
/** Superellipse ring around (cx,cz). p(a,d) = point at angle a (0 east, counter-clockwise from above) moved d metres outwards along the normal. */
function oval(ax, az, n, cx = 0, cz = 0) {
  const base = (a) => {
    const c = cos(a),
      s = sin(a),
      r = (abs(c / ax) ** n + abs(s / az) ** n) ** (-1 / n);
    return [c * r, -s * r];
  };
  const nrm = (a) => {
    const [x, z] = base(a),
      u = (Math.sign(x) * abs(x / ax) ** (n - 1)) / ax,
      v = (Math.sign(z) * abs(z / az) ** (n - 1)) / az,
      l = hypot(u, v);
    return [u / l, v / l];
  };
  const S = 2880,
    acc = [0];
  let q = base(0);
  for (let i = 1; i <= S; i++) {
    const b = base((i / S) * TAU);
    acc.push(acc[i - 1] + hypot(b[0] - q[0], b[1] - q[1]));
    q = b;
  }
  const o = {
    len: acc[S],
    cx,
    cz,
    nrm,
    p: (a, d = 0) => {
      const b = base(a),
        m = nrm(a);
      return [cx + b[0] + m[0] * d, cz + b[1] + m[1] * d];
    },
  };
  /** n + 1 angles with equal arc length, starting east */
  o.angles = (N, off = 0) => {
    const out = [];
    let k = 0;
    for (let i = 0; i <= N; i++) {
      let t = ((i + off) / N) * acc[S],
        w = 0;
      while (t > acc[S]) {
        t -= acc[S];
        w = TAU;
        k = 0;
      }
      while (k < S - 1 && acc[k + 1] < t) k++;
      out.push(w + ((k + (t - acc[k]) / (acc[k + 1] - acc[k])) / S) * TAU);
    }
    return out;
  };
  o.ring = (A, d, y) =>
    A.map((a) => {
      const e = o.p(a, d);
      return [e[0], typeof y === 'function' ? y(a, e[0], e[1]) : y, e[1]];
    });
  o.frame = (mb, a, d = 0) => {
    const e = o.p(a, d),
      m = nrm(a);
    return mb.push().translate(e[0], 0, e[1]).rotateY(atan2(m[0], m[1]));
  }; // local +z points outwards
  return o;
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Surface between ring A and ring B (same length). Front side: outside when walking i -> i+1 with the outside on the right and B above A;
 *  so profiles run outside bottom -> up -> inwards on top -> down inside. bays/floors: facade uv, else metres. skip(i) leaves a segment out,
 *  col(i) colours single segments. */
function strip(mb, A, B, { smooth: sm = true, bays = 0, floors = 1, skip, col, i0 = 0, i1 = A.length - 1 } = {}) {
  const n = A.length,
    closed = hypot(...sub(A[0], A[n - 1])) < 1e-3,
    N = [];
  let L = [0];
  for (let i = 0; i < n; i++) {
    const a = i ? i - 1 : closed ? n - 2 : 0,
      b = i < n - 1 ? i + 1 : closed ? 1 : n - 1;
    let v = crs(sub(A[b], A[a]), sub(B[i], A[i]));
    if (hypot(...v) < 1e-9) v = crs(sub(B[b], B[a]), sub(B[i], A[i]));
    N.push(v);
    if (i) L.push(L[i - 1] + (hypot(...sub(A[i], A[i - 1])) + hypot(...sub(B[i], B[i - 1]))) / 2);
  }
  const T = L[n - 1],
    sid = [mb.id, mb.p0, mb.p1];
  if (bays) {
    const h = hypot(...sub(B[0], A[0]));
    mb.mat(mb.id, min(255, Math.round((T / bays) * 10)), min(255, Math.round((h / floors) * 10)));
  }
  const wall = abs(B[0][1] - A[0][1]) > hypot(B[0][0] - A[0][0], B[0][2] - A[0][2]) * 0.4;
  const V = (P, i, top, nn) => {
    const u = bays ? (L[i] / T) * bays : L[i],
      w = bays ? top * floors : wall ? P[i][1] : top * hypot(...sub(B[i], A[i]));
    return mb.v(P[i][0], P[i][1], P[i][2], nn[0], nn[1], nn[2], u, w);
  };
  let pa = -1,
    pb = -1;
  const share = sm && !col;
  for (let i = i0; i < i1; i++) {
    if (skip?.(i)) {
      pa = -1;
      continue;
    }
    if (col) mb.color(col(i));
    const f = sm ? null : crs(sub(A[i + 1], A[i]), sub(B[i], A[i]));
    if (!share || pa < 0) {
      pa = V(A, i, 0, f || N[i]);
      pb = V(B, i, 1, f || N[i]);
    }
    const qa = V(A, i + 1, 0, f || N[i + 1]),
      qb = V(B, i + 1, 1, f || N[i + 1]);
    mb.i3(pa, qa, qb);
    mb.i3(pa, qb, pb);
    pa = qa;
    pb = qb;
  }
  [mb.id, mb.p0, mb.p1] = sid;
  return mb;
}
/** Sweeps a profile [[d, y], ...] around an oval; y values may be functions of the angle. */
function loft(mb, O, A, prof, opt) {
  const R = prof.map(([d, y]) => O.ring(A, d, y));
  for (let k = 0; k < R.length - 1; k++) strip(mb, R[k], R[k + 1], opt);
  return mb;
}
/** Plate of thickness th (along local x) with outline [[z, y], ...]. caps: 'xX' sides, edges: emit the rim. */
function plate(mb, poly, th, { x = 0, caps = 'xX', rim = true, skip } = {}) {
  const p = signedArea(poly) < 0 ? poly.slice().reverse() : poly,
    x0 = x - th / 2,
    x1 = x + th / 2,
    T = triangulate(p);
  for (const c of caps) {
    const s = c === 'X' ? 1 : -1,
      X = s > 0 ? x1 : x0,
      b = mb.nv;
    for (const q of p) mb.v(X, q[1], q[0], s, 0, 0, q[0], q[1]);
    for (const [i, j, k] of T) s > 0 ? mb.i3(b + i, b + k, b + j) : mb.i3(b + i, b + j, b + k);
  }
  if (rim)
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length];
      if (skip?.(a, b)) return;
      mb.quad([x0, a[1], a[0]], [x1, a[1], a[0]], [x1, b[1], b[0]], [x0, b[1], b[0]]);
    });
  return mb;
}
/** Straight stair in the local frame: goes down along +z from (y1, z0) to (y0, z1). Solid sides. */
function stairs(mb, x0, x1, z0, z1, y1, y0, n, hex, { sides = 'xX', side = hex, step = true } = {}) {
  const r = (y1 - y0) / n,
    t = (z1 - z0) / n;
  mb.use(hex, M.STONE);
  if (step)
    for (let i = 0; i < n; i++) {
      const y = y1 - r * (i + 1),
        z = z0 + t * i;
      mb.quad([x0, y, z], [x1, y, z], [x1, y + r, z], [x0, y + r, z]);
      if (i < n - 1) mb.quad([x0, y, z + t], [x1, y, z + t], [x1, y, z], [x0, y, z]);
    }
  else mb.quad([x0, y0, z1 - t], [x1, y0, z1 - t], [x1, y1, z0], [x0, y1, z0]);
  if (sides) {
    const W = 0.35;
    mb.use(side, M.CONCRETE);
    for (const s of sides) {
      const X = s === 'x' ? x0 - W / 2 : x1 + W / 2;
      mb.push().translate(X, 0, 0);
      plate(
        mb,
        [
          [z0 - 0.02, y0],
          [z1 + 0.3, y0],
          [z1 + 0.3, y0 + 0.35],
          [z0 - 0.02, y1 + 0.35],
        ],
        W,
      );
      mb.pop();
    }
  }
  return mb;
}
/** Railing along points [x,y,z]: posts, top rail and either bars or a pale glass panel. */
function railing(mb, pts, { h = 1.1, gap = 2, hex = 0xf4f5f2, glass = 0, mid = 2, closed = false } = {}) {
  const P = closed ? [...pts, pts[0]] : pts;
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i],
      b = P[i + 1],
      L = hypot(...sub(b, a));
    if (L < 0.05) continue;
    const k = max(1, Math.round(L / gap)),
      up = (p, y) => [p[0], p[1] + y, p[2]],
      at = (t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
    mb.use(hex, M.PLAIN).beam(up(a, h), up(b, h), 0.08, 0.06, false);
    if (!glass)
      for (let m = 1; m <= mid; m++) mb.beam(up(a, (h * m) / (mid + 1)), up(b, (h * m) / (mid + 1)), 0.03, 0.03, false);
    for (let j = 0; j < k; j++) {
      const q = at(j / k);
      mb.cbox(q[0], q[1], q[2], 0.06, h - 0.03, 0.06, 'xXzZ');
    }
    if (glass)
      mb.use(glass, M.GLASS).beam(up(at(0.06 / L), h * 0.5), up(at(1 - 0.06 / L), h * 0.5), 0.02, h * 0.78, false);
  }
  return mb;
}
const CLOTH = [0xf4f1ea, 0x6d9fd8, 0xe58a7a, 0xf3cf6b, 0x8cc3a0, 0xb9a3dc, 0x5f78a8, 0xf0b7c6, 0xe8e2d2],
  TROUS = [0x5a6e92, 0x8792a6, 0xc9b99a, 0x4e5f7e, 0xa78f78];
/** Person, 1.5 to 1.8 m, about 50 triangles. */
function person(mb, x, y, z, yaw, rng, sit = false) {
  const s = rng.f(0.9, 1.06),
    c = rng.pick(CLOTH),
    t = rng.pick(TROUS),
    hair = rng.pick([0x55423c, 0x46506a, 0x8a6a4c, 0x6a5148]),
    sk = rng.f(0, 1) < 0.35;
  mb.push().translate(x, y, z).rotateY(yaw).scale(s);
  const b = sit ? 0.42 : 0.78;
  if (sit) mb.use(t).box(-0.17, 0.3, -0.1, 0.17, 0.46, 0.38).box(-0.16, 0, 0.26, 0.16, 0.3, 0.38, 'xXzZ');
  else if (sk)
    mb.use(t)
      .cyl(0, 0.35, 0, 0.22, 0.48, 6, { r1: 0.14, cap: false })
      .use(0xf0cdb4)
      .cbox(0, 0, 0, 0.2, 0.35, 0.12, 'xXzZ');
  else mb.use(t).box(-0.15, 0, -0.09, -0.02, 0.8, 0.09, 'xXzZ').box(0.02, 0, -0.07, 0.15, 0.8, 0.11, 'xXzZ');
  mb.use(c)
    .cyl(0, b, 0, 0.2, 0.62, 6, { r1: 0.15 })
    .box(-0.29, b + 0.08, -0.06, -0.205, b + 0.58, 0.06)
    .box(0.205, b + 0.08, -0.06, 0.29, b + 0.58, 0.06);
  mb.use(0xf3d2ba).sphere(0, b + 0.76, 0.015, 0.125, 6, 4);
  mb.use(hair)
    .sphere(0, b + 0.835, -0.03, 0.135, 6, 3, { half: true })
    .box(-0.11, b + 0.72, -0.15, 0.11, b + 0.85, -0.05, 'xXyz');
  mb.pop();
}
// Light at night goes to the bucket 'glow'. Builders set mb.light = out.mesh('glow') on lod 0; without it only the lit surfaces remain.
/** Round pool of light on level ground at height y. */
function pool(gl, x, y, z, r, hex = 0xffd9a0, k = 0.3) {
  const n = 14,
    P = [],
    T = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    P.push([x + cos(a) * r, z - sin(a) * r]);
    if (i > 1) T.push([0, i - 1, i]);
  }
  disc(gl, P, T, y, x, z, r, hex, k);
}
/** Sheet of light in front of a lit surface: rings of points of equal length, alpha per ring (0 = fades out), seen from above. */
function veil(gl, rings, alpha, hex, k) {
  let prev = -1;
  rings.forEach((R, j) => {
    const b = gl.nv;
    gl.color(hex, Math.round(alpha[j] * 255)).mat(GLOW.PLAIN, 0, Math.round(k * 255));
    for (const p of R) gl.v(p[0], p[1], p[2], 0, 1, 0);
    if (prev >= 0) {
      const Q = rings[j - 1],
        t = (a, b2, c, i, l, m) => {
          const f = (b2[2] - a[2]) * (c[0] - a[0]) - (b2[0] - a[0]) * (c[2] - a[2]);
          if (abs(f) > 1e-5) f > 0 ? gl.i3(i, l, m) : gl.i3(i, m, l);
        };
      for (let i = 0; i < R.length - 1; i++) {
        t(Q[i], Q[i + 1], R[i + 1], prev + i, prev + i + 1, b + i + 1);
        t(Q[i], R[i + 1], R[i], prev + i, b + i + 1, b + i);
      }
    }
    prev = b;
  });
}
/** Lamp post with a lit head. */
function lamp(mb, x, z, y = 0, h = 5.2, hex = 0xe8ecef) {
  mb.use(hex, M.PLAIN)
    .cyl(x, y, z, 0.16, 0.5, 6, { r1: 0.12 })
    .cyl(x, y + 0.5, z, 0.07, h - 0.5, 6, { r1: 0.05, cap: false })
    .cyl(x, y + h + 0.3, z, 0.34, 0.1, 8, { r1: 0.1, capBottom: true });
  mb.use(0xfff0c8, M.EMISSIVE, 60).cyl(x, y + h, z, 0.16, 0.3, 8, { r1: 0.24, cap: false, capBottom: true });
  if (mb.light) {
    halo(mb.light, x, y + h + 0.1, z, 2.2, 0xffd89a, 0.55);
    pool(mb.light, x, y + 0.08, z, h * 0.85, 0xffd39a, 0.3);
  }
}
function flag(mb, x, z, y, h, hex, w = 1.8, dir = 0) {
  mb.use(0xe8ecef).cyl(x, y, z, 0.08, h, 6, { r1: 0.05 });
  mb.push()
    .translate(x, y + h, z)
    .rotateY(dir)
    .use(hex);
  const n = 4,
    f = (i) => 0.12 * sin(i * 1.7) * (i / n);
  for (let i = 0; i < n; i++) {
    const a = 0.06 + (w * i) / n,
      b = 0.06 + (w * (i + 1)) / n,
      p = [a, -w * 0.66, f(i)],
      q = [b, -w * 0.66 - 0.05 * i, f(i + 1)],
      r = [b, -0.1 - 0.05 * i, f(i + 1)],
      s = [a, -0.1, f(i)];
    mb.quad(p, q, r, s);
    mb.quad(q, p, s, r);
  }
  mb.pop();
}
function bench(mb, x, z, yaw, y = 0, l = 1.8) {
  mb.push()
    .translate(x, y, z)
    .rotateY(yaw)
    .use(0xb98a5e, M.WOOD)
    .box(-l / 2, 0.4, -0.22, l / 2, 0.47, 0.22, 'xXYyzZ')
    .box(-l / 2, 0.55, -0.27, l / 2, 0.9, -0.22, 'xXYyzZ')
    .use(0x8b98a8)
    .box(-l / 2 + 0.2, 0, -0.2, -l / 2 + 0.28, 0.4, 0.2, 'xXzZ')
    .box(l / 2 - 0.28, 0, -0.2, l / 2 - 0.2, 0.4, 0.2, 'xXzZ')
    .pop();
}
const FAR_TREE = {
  sakura: [[0xfbdfe8, 0xf7cfdc, 0xf9d8e2], 0xdcb8d2, 0.43],
  pine: [[0x5a9d6c], 0x3a7a5e, 0.29],
  round: [[0x8cc870, 0x7dbd68, 0x97cf7a], 0x56a068, 0.37],
};
/** Tree of height h: shared prop on lod 0 (small ones are drawn into the mesh), one lump of the same size and colour in the far view. Its variation hangs
 *  on the position, so both levels agree and the caller's random stream is left alone. kind: round | sakura | pine. */
function tree(out, mb, x, y, z, h, _rng, lod, kind = 'round') {
  const r = new Rng(hashN(Math.round(x * 8) + 9000, Math.round(z * 8) + 9000));
  if (lod) {
    // three rings are enough from a kilometre away; pads with triangles to spare set mb.fineTrees
    const [top, low, w] = FAR_TREE[kind],
      c = r.pick(top),
      q = h * w * r.f(0.92, 1.08),
      a0 = r.f(0, TAU),
      n = mb.fineTrees ? 8 : 5,
      prof = mb.fineTrees
        ? [
            [0.24, 0.5, -0.8, 0],
            [0.38, 0.93, -0.2, 0.3],
            [0.62, 1, 0.3, 0.7],
            [0.84, 0.66, 1, 1],
            [0.95, 0.02, 2, 1],
          ]
        : [
            [0.24, 0.78, 0, 0.1],
            [0.72, 0.84, 0.6, 0.9],
            [0.95, 0.02, 2, 1],
          ];
    if (mb.fineTrees) mb.use(0x8f6a4a, M.PLAIN).cyl(x, y, z, h * 0.035, h * 0.4, 4, { cap: false });
    const b1 = mb.nv;
    mb.mat(M.LEAVES);
    for (const [t, s, ny, k] of prof) {
      mb.color(mixHex(low, c, k));
      for (let i = 0; i <= n; i++) {
        const a = a0 + (i / n) * TAU;
        mb.v(x + cos(a) * q * s, y + h * t, z - sin(a) * q * s, cos(a), ny, -sin(a), i, t * 4);
      }
    }
    for (let j = 0; j < prof.length - 1; j++)
      for (let i = 0; i < n; i++) {
        const k = b1 + j * (n + 1) + i,
          l = k + n + 1;
        mb.i3(k, k + 1, l);
        if (j < prof.length - 2) mb.i3(k + 1, l + 1, l);
      }
    return;
  }
  if (h < 4.4) return gardenTree(mb, x, y, z, h, r, 0, kind);
  const [id, H] =
    kind === 'sakura'
      ? ['tree_sakura', 9.2]
      : kind === 'pine'
        ? ['tree_pine', 9.1]
        : h < 6.2
          ? ['tree_round_s', 5.2]
          : r.chance(0.25)
            ? ['tree_camphor', 14]
            : ['tree_zelkova', 12.5];
  out.inst(id, x, y - 0.03, z, r.f(0, TAU), h / H, r.i(0, 255));
}
/** Raised planting bed: kerb and grass or soil, polygon [x,z]. */
function bed(mb, poly, y = 0, h = 0.22, hex = 0xa6d27c, mat = M.GRASS) {
  mb.use(0xdde2e5, M.CONCRETE).prism(poly, y, y + h, { topHex: hex, topMat: mat });
}
const rect = (x0, z0, x1, z1) => [
  [x0, z0],
  [x1, z0],
  [x1, z1],
  [x0, z1],
];
/** Flat ground patch [x,z] at height y (single face). */
const patch = (mb, poly, y, hex, mat = M.PAVING) => mb.use(hex, mat).poly(poly, y);
/** Pad slab: top at y = 0, rim down to -2. */
const pad = (mb, w, d, hex, mat = M.PAVING) => mb.use(hex, mat).box(-w / 2, -2, -d / 2, w / 2, 0, d / 2);
// Stroke font on a 10 x 10 grid (Latin 6 wide): every glyph is a list of polylines "x,y x,y ...".
const G = {
  彩: '1,9 5.2,9.6|1.3,8.2 1.9,7.2|3,8.4 3.2,7.4|5.4,8.6 4.7,7.3|.5,6 6,6|3.2,7 3.2,.3|3,6 .4,2.2|3.4,6 5.8,3|9,9.4 6.6,7|9.3,6.4 6.4,3.8|9.7,3.4 6,.4',
  桥: '.4,7.2 4,7.2|2.2,9.8 2.2,.2|2.1,6.8 .3,3.6|2.4,6 3.8,4.4|8.8,9.7 5.2,8.8|4.4,7 9.9,7|7,9.1 4.4,4.4|7.2,7 9.9,4.6|6.1,4.6 5,.3|8.2,4.8 8.2,.1',
  巨: '9,9.4 1.5,9.4 1.5,.6 9.2,.6|1.5,6.8 7.8,6.8 7.8,3.4 1.5,3.4',
  蛋: '1,9.5 8.8,9.5 8,8|5,9.5 5,5.8|5,7.6 7.8,7.6|2.8,8.4 .6,5.4|2.6,7 5,5.7 9.6,5.5|2.2,4.8 7.8,4.8 7.8,2.7 2.2,2.7 2.2,4.8|5,5.2 5,.6|1,.5 8.8,.8|7.6,1.8 9,.1',
  国: '.8,9.4 9.2,9.4 9.2,.4 .8,.4 .8,9.4|2.6,7.4 7.4,7.4|3,4.9 7,4.9|2.4,2.2 7.6,2.2|5,7.4 5,2.2|6.2,3.9 7,3.1',
  立: '5,9.8 5.4,8.6|1.4,7.8 8.6,7.8|3,6.4 3.9,1.8|7.2,6.4 5.9,1|.6,.8 9.4,.8',
  竞: '5,9.9 5,9|1.4,8.9 8.6,8.9|3.2,8.3 3.7,7.3|6.8,8.3 6.2,7.3|.6,6.9 9.4,6.9|2.4,5.8 7.6,5.8 7.6,3.6 2.4,3.6 2.4,5.8|4,3.4 3.2,1.6 .8,.3|6,3.4 6,.6 9.2,.6 9.2,1.8',
  技: '.4,7.2 3.8,7.2|2.2,9.7 2.2,.5 1.2,1|.4,3.6 3.9,4.8|4.6,7.6 9.8,7.6|7.2,9.8 7.2,5.4|5,5.2 8.9,5.2 7.4,2.2 4.2,.2|5.6,4.4 7.4,2 9.9,.3',
  场: '.4,6.4 3.8,6.4|2.1,9.4 2.1,1.9|.3,1.3 3.9,2.4|4.6,9 8.4,9 5.2,5.8 9.4,5.8 8.6,.6 7.4,.9|6.8,5.6 4.2,1.4|8,5.6 5.8,.8',
  岭: '.6,7.4 .6,3.2 4,3.2 4,7.4|2.3,9.4 2.3,3.2|7.1,9.8 4.6,6|7.1,9.4 9.8,6.2|6.8,6.9 7.5,6|5.2,4.8 9,4.8 7.2,2|6,2.8 7.8,.5',
  顶: '.4,8.6 4.2,8.6|2.4,8.6 2.4,.8 1.2,1.2|4.8,9.2 9.8,9.2|7.2,9.2 6.8,7.4|5.4,2.2 5.4,7.4 9.2,7.4 9.2,2.2|7.3,6.2 7,2.6 4.8,.2|7.8,2 9.6,.3',
  时: '.6,8.8 3.8,8.8 3.8,1.2 .6,1.2 .6,8.8|.6,5 3.8,5|4.6,7 9.8,7|8.2,9.6 8.2,.4 6.9,.9|5.4,5.2 6.4,3.6',
  钟: '2,9.8 .5,6.6|1.6,8.2 4,8.2|1,5.8 3.8,5.8|.6,3.8 4,3.8|2.3,5.8 2.3,.8 4,2|5,3.6 5,7.6 9.6,7.6 9.6,3.6 5,3.6|7.3,9.8 7.3,.2',
  0: '1.6,0 0,2.4 0,7.6 1.6,10 4.4,10 6,7.6 6,2.4 4.4,0 1.6,0',
  1: '1,8 3.2,10 3.2,0',
  2: '0,8 1.6,10 4.6,10 6,8.2 6,6.6 0,0 6,0',
  3: '0,9 1.6,10 4.6,10 6,8.4 6,6.6 4.4,5.3 2.4,5.3|4.4,5.3 6,3.8 6,1.6 4.6,0 1.4,0 0,1.2',
  4: '4.6,0 4.6,10 0,3 6,3',
  5: '5.6,10 .6,10 .4,5.6 4.2,6 6,4.4 6,1.8 4.6,0 1.4,0 0,1.2',
  6: '5.4,9 4,10 1.6,10 0,7.6 0,2 1.6,0 4.4,0 6,1.8 6,4 4.4,5.6 0,5',
  7: '0,10 6,10 2.4,0',
  8: '1.6,5.3 .4,6.8 .4,8.6 1.8,10 4.2,10 5.6,8.6 5.6,6.8 4.4,5.3 1.6,5.3 0,3.6 0,1.6 1.6,0 4.4,0 6,1.6 6,3.6 4.4,5.3',
  9: '.6,1 2,0 4.4,0 6,2.4 6,8 4.4,10 1.6,10 0,8.2 0,6 1.6,4.4 6,5',
  C: '6,8.4 4.4,10 1.6,10 0,7.6 0,2.4 1.6,0 4.6,0 6,1.6',
  G: '6,8.4 4.4,10 1.6,10 0,7.6 0,2.4 1.6,0 4.6,0 6,1.6 6,4.6 3.4,4.6',
  H: '0,0 0,10|6,0 6,10|0,5 6,5',
  R: '0,0 0,10 4.6,10 6,8.4 6,6.6 4.6,5.1 0,5.1|3,5.1 6,0',
  A: '0,0 3,10 6,0|1.2,3.6 4.8,3.6',
  D: '0,0 0,10 3.4,10 6,7 6,3 3.4,0 0,0',
  E: '6,10 0,10 0,0 6,0|0,5.2 5,5.2',
  I: '3,0 3,10',
  K: '0,0 0,10|6,10 0,4.4|2,6 6,0',
  L: '0,10 0,0 6,0',
  M: '0,0 0,10 3,4 6,10 6,0',
  N: '0,0 0,10 6,0 6,10',
  O: '1.6,0 0,2.4 0,7.6 1.6,10 4.4,10 6,7.6 6,2.4 4.4,0 1.6,0',
  P: '0,0 0,10 4.6,10 6,8.4 6,6.4 4.6,4.8 0,4.8',
  S: '6,8.6 4.6,10 1.4,10 0,8.4 0,6.8 1.4,5.4 4.6,4.8 6,3.4 6,1.6 4.6,0 1.4,0 0,1.4',
  T: '0,10 6,10|3,10 3,0',
  W: '0,10 1.4,0 3,7 4.6,0 6,10',
  U: '0,10 0,2 1.6,0 4.4,0 6,2 6,10',
  Y: '0,10 3,5 6,10|3,5 3,0',
};
/** Letters in the local xy plane, centred on x = cx, base at y, front face at z + depth, reading along +x. back: also closed behind (free-standing
 *  signs); flat: only the front, for the far view. */
function text(
  mb,
  str,
  cx,
  y,
  z,
  h,
  { th = 0.13, depth = 0.25, gap = 0.22, vertical = false, back = false, flat = false } = {},
) {
  const k = h / 10,
    wd = (c) => (c === ' ' ? 4 : /[A-Z0-9]/.test(c) ? 6 : 10) * k,
    tot = [...str].reduce((s, c) => s + wd(c) + gap * h, -gap * h),
    t = (th * h) / 2;
  let x = cx - tot / 2,
    Y = y;
  const z1 = z + depth;
  for (const c of str) {
    const ox = vertical ? cx - h / 2 : x;
    if (G[c])
      for (const pl of G[c].split('|')) {
        const p = pl.split(' ').map((q) => q.split(',').map(Number));
        for (let i = 0; i < p.length - 1; i++) {
          let ax = ox + p[i][0] * k,
            ay = Y + p[i][1] * k,
            bx = ox + p[i + 1][0] * k,
            by = Y + p[i + 1][1] * k;
          const L = hypot(bx - ax, by - ay),
            dx = ((bx - ax) / L) * t,
            dy = ((by - ay) / L) * t;
          ax -= dx * 0.9;
          ay -= dy * 0.9;
          bx += dx * 0.9;
          by += dy * 0.9;
          const q = [
            [ax + dy, ay - dx],
            [bx + dy, by - dx],
            [bx - dy, by + dx],
            [ax - dy, ay + dx],
          ];
          mb.quad(...q.map((e) => [e[0], e[1], z1]));
          if (back) mb.quad(...q.map((e) => [e[0], e[1], z]).reverse());
          if (!flat)
            for (let j = 0; j < 4; j++) {
              const e = q[j],
                f = q[(j + 1) % 4];
              mb.quad([e[0], e[1], z], [f[0], f[1], z], [f[0], f[1], z1], [e[0], e[1], z1]);
            }
        }
      }
    if (vertical) Y -= h * (1 + gap);
    else x += wd(c) + gap * h;
  }
  return mb;
}
export const kit = {
  tree,
  stall,
  TAU,
  mix,
  sat,
  smooth,
  mixHex,
  oval,
  strip,
  loft,
  plate,
  stairs,
  railing,
  person,
  lamp,
  pool,
  veil,
  halo,
  flag,
  bench,
  bed,
  rect,
  patch,
  pad,
  text,
  CLOTH,
};

// ------------------------------------------------------------------------------------------------ dome
const RB = [0xf08a8a, 0xf6ae6a, 0xf3d873, 0x9ad48a, 0x74c8dc, 0x7ea2e6, 0xb596e0, 0xf08a8a],
  rainbow = (t) => {
    t = (t - Math.floor(t)) * 7;
    const i = Math.floor(t);
    return mixHex(RB[i], RB[i + 1], t - i);
  };
const A = 98,
  N = 3.2,
  CZ = -16,
  WHITE = 0xf6f6f2,
  CONC = 0xe3e7ea,
  DECK = 4.6;
const ringY = (z) => 21.5 - 4.5 * ((z - CZ) / A),
  ry = (dy) => (a, x, z) => ringY(z) + dy;

/** Membrane: cable grid turned by 45 degrees, every cell puffs up between the cables. */
function membrane(mb, lod, gl) {
  const cs = 14,
    S = lod ? 2 : 4,
    K = 11,
    IN = A - 0.8,
    q2 = Math.SQRT1_2;
  const se = (x, z) => (abs(x) ** N + abs(z) ** N) ** (1 / N) / IN;
  const crown = (r2) => 37.5 * (1 - r2) ** 0.9,
    blend = (x, z, s) => {
      const c = hypot(x, z) / IN;
      return mix(c * c, s * s, s ** 5);
    };
  {
    // the cloth lets the light of the field through: a veil just above the puffs, fading towards the ring
    const n = lod ? 24 : 72,
      m = lod ? 6 : 13,
      up = lod ? 4 : 1.7,
      rings = [],
      al = [];
    for (let j = 0; j <= m; j++) {
      const s = max(0.004, (j / m) * 0.985);
      rings.push(
        Array.from({ length: n + 1 }, (_, i) => {
          const a = (i / n) * TAU,
            k = s / se(cos(a), -sin(a)),
            x = cos(a) * k,
            z = -sin(a) * k;
          return [x, ringY(z + CZ) - 0.5 + crown(blend(x, z, s)) + up, z + CZ];
        }),
      );
      al.push(1 - 0.75 * (j / m) ** 3);
    }
    veil(gl, rings, al, 0xffe2b4, 0.58);
  }
  const P = (p, q, u, v, amp = 0.7) => {
    let x = (p + q) * q2,
      z = (q - p) * q2,
      s = se(x, z);
    if (s > 1) {
      x /= s;
      z /= s;
      s = 1;
    }
    return [
      x,
      ringY(z + CZ) -
        0.5 +
        crown(blend(x, z, s)) +
        amp * min(1, (1 - s) * 9) * max(0, sin(PI * u) * sin(PI * v)) ** 0.62,
      z + CZ,
      s,
    ];
  };
  mb.setSeed(11);
  for (let i = -K; i < K; i++)
    for (let j = -K; j < K; j++) {
      const at = (u, v) => P((i + u) * cs, (j + v) * cs, u, v),
        g = [],
        e = 0.012;
      let all = true;
      for (let b = 0; b <= S; b++)
        for (let a = 0; a <= S; a++) {
          const q = at(a / S, b / S);
          g.push(q);
          if (q[3] < 1) all = false;
        }
      if (all) continue;
      mb.use(mixHex(0xf8f7f2, 0xeaeff2, ((i * 7 + j * 13) & 3) / 3), M.PLAIN);
      const b0 = mb.nv;
      for (let b = 0; b <= S; b++)
        for (let a = 0; a <= S; a++) {
          const u = max(e, min(1 - e, a / S)),
            v = max(e, min(1 - e, b / S)),
            k = g[b * (S + 1) + a],
            F = (du, dv) => {
              const p = (i + u + du) * cs,
                q = (j + v + dv) * cs,
                x = (p + q) * q2,
                z = (q - p) * q2,
                m = se(x, z),
                f = m > 0.985 ? 0.985 / m : 1;
              return P(p * f, q * f, u + du, v + dv, lod ? 0.25 : 0.7);
            };
          const o = F(0, 0),
            n = crs(sub(F(0, 0.01), o), sub(F(0.01, 0), o)),
            up = n[1] < 0 ? -1 : 1;
          mb.v(k[0], k[1], k[2], n[0] * up, n[1] * up, n[2] * up, k[0], k[2]);
        }
      for (let b = 0; b < S; b++)
        for (let a = 0; a < S; a++) {
          const o = b * (S + 1) + a,
            c = [o, o + 1, o + S + 2, o + S + 1];
          for (const [x, y, z] of [
            [c[0], c[1], c[2]],
            [c[0], c[2], c[3]],
          ]) {
            const X = g[x],
              Y = g[y],
              Z = g[z];
            if (X[3] >= 1 && Y[3] >= 1 && Z[3] >= 1) continue;
            const f = (Y[2] - X[2]) * (Z[0] - X[0]) - (Y[0] - X[0]) * (Z[2] - X[2]);
            if (abs(f) < 1e-4) continue;
            f > 0 ? mb.i3(b0 + x, b0 + y, b0 + z) : mb.i3(b0 + x, b0 + z, b0 + y);
          }
        }
    }
  mb.setSeed(12).use(lod ? 0xc9d6e2 : 0xb4c8da, M.PLAIN); // cables in the valleys; the far view gets flat bands wide enough to survive as a tone
  if (lod) {
    for (let k = -8; k <= 8; k += 1)
      for (const s of [0, 1]) {
        let L = [];
        for (let t = -9; t <= 9; t += 1.5) {
          const a = k * cs,
            b = t * cs,
            r = s ? P(a, b, 0, 0) : P(b, a, 0, 0);
          if (r[3] < 0.995) L.push(r);
        }
        const o = 0.55 * q2;
        for (let i = 0; i < L.length - 1; i++) {
          const a = L[i],
            b = L[i + 1],
            w = s ? -1 : 1,
            y = 0.45,
            Q = (p, e) => [p[0] + e * o, p[1] + y, p[2] - e * o * -w];
          const q = [Q(a, 1), Q(b, 1), Q(b, -1), Q(a, -1)],
            up = (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][2] - q[0][2]) > 0;
          mb.quad(...(up ? q : q.reverse()));
        }
      }
    return;
  }
  for (let k = -K + 1; k < K; k++)
    for (const s of [0, 1]) {
      const L = [];
      for (let t = -44; t <= 44; t++) {
        const a = k * cs,
          b = (t * cs) / 4,
          r = s ? P(a, b, 0, 0) : P(b, a, 0, 0);
        if (r[3] < 0.995) L.push([r[0], r[1] + 0.06, r[2]]);
      }
      if (L.length > 2) mb.tube(L, 0.2, 5);
    }
}
/** Spiral ramp tower: core, helical parapet and roof disc. */
function rampTower(mb, x, z, lod, toYaw) {
  const R = 8.2,
    H = 17.5,
    n = lod ? 10 : 28;
  mb.setSeed(40)
    .use(0xeceff0, M.CONCRETE)
    .cyl(x, 0, z, 2.6, H + 3, lod ? 8 : 14);
  if (lod) {
    mb.use(0xe6eaec, M.PARKING_DECK, 52, 44)
      .cyl(x, 0, z, R, H, n, { cap: false, matUV: [10, 4] })
      .mat(M.PLAIN);
    mb.use(0x8fb7dc).cyl(x, H, z, R + 0.5, 0.8, n);
    return;
  }
  const turns = 3,
    seg = turns * n,
    B = (i) => (i / n) * TAU + toYaw,
    y = (i) => 0.25 + (i / seg) * (H - 4.4),
    c = (i, r, dy) => [x + cos(B(i)) * r, y(i) + dy, z - sin(B(i)) * r],
    line = (r, dy, off = 0) => {
      const L = [];
      for (let i = 0; i <= seg; i++) L.push(c(i, r, dy + off));
      return L;
    };
  mb.use(0xe6eaec, M.CONCRETE);
  strip(mb, line(R, -0.35), line(R, 1.1));
  strip(mb, line(R, 1.1), line(R - 0.22, 1.1));
  strip(mb, line(R - 0.22, 1.1), line(R - 0.22, 0));
  mb.use(0xc6cfd6);
  strip(mb, line(R - 0.22, 0), line(2.6, 0));
  mb.use(0xd2d9de);
  strip(mb, line(2.6, -0.35), line(R, -0.35));
  mb.use(0xdfe4e7, M.CONCRETE);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.2;
    mb.cbox(x + cos(a) * (R + 0.42), 0, z - sin(a) * (R + 0.42), 0.55, H, 0.55, 'xXzZ');
  }
  mb.use(0xa9c8e4, M.ROOF_METAL)
    .cyl(x, H, z, R + 0.95, 0.35, n, { capBottom: true, cap: false })
    .cyl(x, H + 0.35, z, R + 0.95, 1.6, n, { r1: 2.9, cap: false });
  mb.use(0xfff0c8, M.EMISSIVE, 40).cyl(x, H - 0.3, z, 5, 0.12, 16, { cap: false, capBottom: true });
}
/** Food or merchandise stall with an awning, counter towards local +z. */
function stall(mb, x, z, yaw, hex, rng) {
  mb.push().translate(x, 0, z).rotateY(yaw).setSeed(rng.i(80, 99));
  mb.use(0xf4f1ea, M.PLASTER)
    .box(-1.7, 0.15, -1, 1.7, 2.5, 0.6, 'xXzY')
    .box(-1.7, 0.15, 0.6, 1.7, 1, 0.62, 'Z')
    .use(hex)
    .box(-1.74, 0.3, -1.04, 1.74, 0.85, 0.45, 'xXyYz')
    .use(0x7f8ca2)
    .box(-1.55, 0, -0.9, 1.55, 0.15, 0.5, 'xXzZ')
    .use(0xd3ae82, M.WOOD)
    .box(-1.8, 1, 0.5, 1.8, 1.07, 1.05)
    .use(0xf6dcae, M.EMISSIVE, 50)
    .box(-1.6, 1.07, 0.3, 1.6, 2.2, 0.31, 'Z');
  for (let i = 0; i < 6; i++) {
    const a = -1.95 + i * 0.65,
      b = a + 0.65;
    mb.use(i & 1 ? 0xfafaf5 : hex)
      .quad([a, 2.2, 1.7], [b, 2.2, 1.7], [b, 2.62, 0.4], [a, 2.62, 0.4])
      .quad([a, 1.95, 1.7], [b, 1.95, 1.7], [b, 2.2, 1.7], [a, 2.2, 1.7])
      .quad([b, 2.18, 1.69], [a, 2.18, 1.69], [a, 2.6, 0.41], [b, 2.6, 0.41]);
  }
  mb.sign('h', rng.pick([4, 17, 42, 98, 103]), 0, 2.95, 0.55, 2.4)
    .use(0x9fb0c0)
    .box(-1.25, 2.6, 0.45, 1.25, 3.3, 0.52, 'xXYz');
  mb.pop();
}

export default {
  build(mb, lod, rng, { out }) {
    const O = oval(A, A, N, 0, CZ),
      seg = lod ? 40 : 144,
      An = O.angles(seg),
      front = (x, z) => z > 60 && abs(x) < 35.5,
      hi = !lod;
    mb.setSeed(1);
    pad(mb, 260, 260, 0xe4e0d6);
    mb.light = lod ? null : out.mesh('glow');
    membrane(mb, lod, out.mesh('glow'));

    // --- bowl: ground floor, concourse deck, gate storey, rainbow facade, compression ring
    const mid = (i) => O.p((An[i] + An[i + 1]) / 2),
      north = (i) => mid(i)[1] < CZ - 70 && abs(mid(i)[0]) < 60,
      south = (i) => {
        const p = mid(i);
        return front(p[0], p[1]);
      };
    mb.setSeed(2).use(0xe9e2d4, M.SHOPFRONT);
    strip(mb, O.ring(An, 6, 0), O.ring(An, 6, DECK - 0.6), { bays: seg * 1, skip: (i) => north(i) || south(i) });
    mb.use(0xcfd6db, M.SHUTTER);
    strip(mb, O.ring(An, 6, 0), O.ring(An, 6, DECK - 0.6), { bays: seg, skip: (i) => !north(i) });
    mb.setSeed(3).use(CONC, M.CONCRETE);
    loft(
      mb,
      O,
      An,
      [
        [6, DECK - 0.6],
        [9, DECK - 0.6],
        [9, DECK],
      ],
      { skip: south },
    );
    mb.use(0xe2d8c8, M.PAVING);
    loft(mb, O, An, [
      [9, DECK],
      [0, DECK],
    ]);
    mb.setSeed(4).use(0xf0ece2, M.STORE_GLASS);
    loft(
      mb,
      O,
      An,
      [
        [0, DECK],
        [0, 8.1],
      ],
      { bays: 144, floors: 1 },
    );
    mb.setSeed(5).use(0xdbe8f1, M.CURTAIN_GRID);
    loft(
      mb,
      O,
      An,
      [
        [0, 8.1],
        [0, ry(-2.7)],
      ],
      { bays: seg, floors: 3, col: (i) => mixHex(0xf1f5f8, rainbow((An[i] + An[i + 1]) / 2 / TAU + 0.25), 0.62) },
    );
    mb.setSeed(6).use(WHITE, M.METAL_PANEL);
    loft(mb, O, An, [
      [0, ry(-2.7)],
      [1.4, ry(-2.7)],
      [2.7, ry(-2)],
      [2.7, ry(-0.3)],
      [2.1, ry(0.15)],
      [-0.5, ry(0.15)],
      [-1, ry(-1.4)],
    ]);
    mb.setSeed(7).use(0xffffff, M.NEON);
    {
      const bow = (i) => rainbow((An[i] + An[i + 1]) / 2 / TAU + 0.25);
      loft(
        mb,
        O,
        An,
        lod
          ? [
              [2.85, ry(-1.7)],
              [2.85, ry(-0.8)],
            ]
          : [
              [2.76, ry(-1.4)],
              [2.76, ry(-0.95)],
            ],
        { col: bow },
      );
    } // rainbow line on the ring
    if (hi) {
      mb.use(0xf3f5f4, M.PLAIN);
      loft(mb, O, An, [
        [0, 8.1],
        [2.6, 8.35],
        [2.6, 8.6],
        [0, 8.6],
      ]);
    }
    const nf = lod ? 40 : 216,
      Af = O.angles(nf, 0.5);
    for (let i = 0; i < nf; i++) {
      // fins: one rainbow around the building, starting at the main entrance
      const a = Af[i],
        c = rainbow((a / TAU + 0.25) % 1),
        p = O.p(a),
        y1 = ringY(p[1]) - 2.75;
      O.frame(mb, a);
      mb.setSeed(20 + (i % 3)).use(c, M.PLAIN);
      if (lod) {
        const w = O.len / nf;
        mb.box(-w * 0.24, 8.7, 0.3, w * 0.24, y1, 0.9, 'xXZ');
      } else {
        mb.box(-0.17, 8.62, 0.05, 0.17, y1, 1.25, 'xXZ');
        mb.use(mixHex(c, 0xffffff, 0.3), M.NEON).box(-0.07, 10.6, 1.3, 0.07, y1 - 1.2, 1.42, 'xXYyZ');
      }
      mb.pop();
    }
    const nb = 36,
      Ab = O.angles(nb, 0.5);
    for (let i = 0; i < nb; i++) {
      const a = Ab[i],
        p = O.p(a, 6.8),
        y = ringY(p[1]);
      if (front(p[0], p[1])) continue;
      O.frame(mb, a);
      mb.setSeed(30).use(0xeef0ee, M.CONCRETE); // raking frames carry the ring
      plate(
        mb,
        [
          [5.6, DECK],
          [7.9, DECK],
          [2.75, y - 0.7],
          [2.75, y - 1.95],
          [1.5, y - 2.68],
        ],
        lod ? 1.6 : 0.95,
        { skip: (u, v) => u[1] === v[1] && u[1] === DECK },
      );
      if (hi) {
        mb.use(CONC, M.CONCRETE).box(-0.7, DECK, 5.1, 0.7, DECK + 0.5, 8.3, 'xXzZY');
        mb.use(0xfff0c8, M.EMISSIVE, 40).box(-0.25, DECK + 0.6, 8.1, 0.25, DECK + 0.72, 8.25, 'xXYyZz');
      }
      mb.pop();
    }

    // --- main entrance hall with floating roof, platform and grand stair (south)
    const PZ = 100.5,
      wallZ = O.p(-PI / 2)[1];
    mb.setSeed(50)
      .use(0xe2d8c8, M.PAVING)
      .box(-36, 0, 88.6, 36, DECK + 0.05, PZ, 'xXY')
      .box(-36, 0, 98, -24.1, DECK + 0.05, PZ, 'Z')
      .box(24.1, 0, 98, 36, DECK + 0.05, PZ, 'Z');
    mb.setSeed(51);
    mb.facadeBox(
      -29,
      80,
      29,
      92,
      DECK + 0.05,
      15.2,
      { f: M.CURTAIN_GRID, l: M.CURTAIN_GRID, r: M.CURTAIN_GRID },
      2.4,
      3.5,
      0xdcebf5,
    );
    mb.setSeed(52);
    {
      const nx = lod ? 8 : 26,
        T = (z, dy) => {
          const L = [];
          for (let i = 0; i <= nx; i++) {
            const x = mix(-40, 40, i / nx);
            L.push([x, 17.6 - 2.1 * (x / 40) ** 2 + dy, z + (z > 90 ? -3.5 * (x / 40) ** 2 : 0)]);
          }
          return L;
        };
      const f0 = T(103, -0.55),
        f1 = T(103, 0),
        b1 = T(83.4, 0.9),
        b0 = T(83.4, 0.2);
      mb.use(WHITE, M.METAL_PANEL);
      strip(mb, f0, f1);
      strip(mb, f1, b1);
      mb.use(0xd9b98c, M.WOOD);
      strip(mb, b0, f0);
      mb.use(WHITE);
      mb.quad(b0[0], f0[0], f1[0], b1[0]);
      mb.quad(f0[nx], b0[nx], b1[nx], f1[nx]);
      for (const s of [-1, 1])
        for (const x of [10, 24, 36]) {
          const y = 17.6 - 2.1 * (x / 40) ** 2 - 0.45;
          if (lod) {
            mb.use(WHITE).cbox(s * x, DECK, 98, 0.7, y - DECK - 0.1, 0.7, 'xXzZ');
            continue;
          }
          mb.use(WHITE, M.PLAIN).cyl(s * x, DECK + 0.05, 98, 0.42, 7, 10, { r1: 0.34 });
          for (const [dx, dz] of [
            [-3, -3.4],
            [3, -3.4],
            [-3, 2.6],
            [3, 2.6],
          ])
            mb.beam(
              [s * x, DECK + 7, 98],
              [s * x + dx, 17.6 - 2.1 * ((s * x + dx) / 40) ** 2 - 0.42 + (dz < 0 ? 0.13 : -0.02), 98 + dz],
              0.22,
            );
        }
      mb.setSeed(53).use(0x3f6fb4, M.EMISSIVE);
      if (hi) {
        text(mb, '彩桥巨蛋', 0, 18.2, 99.4, 4.4, { depth: 0.45, th: 0.12, back: true });
        mb.use(0xe0685c).box(-13, 17.75, 99.5, 13, 18.0, 99.8, 'xXYzZ');
      } else text(mb, '彩桥巨蛋', 0, 18.2, 99.4, 4.4, { depth: 0.45, th: 0.15, flat: true });
    }
    if (hi) {
      // hall front: portal frames, doors, posters
      mb.setSeed(54);
      for (let i = 0; i <= 8; i++) {
        const x = -29 + i * 7.25;
        mb.use(WHITE).box(x - 0.2, DECK + 0.05, 92.0, x + 0.2, 15.2, 92.45, 'xXZ');
      }
      for (let i = 0; i < 8; i++) {
        const x = -29 + 7.25 * (i + 0.5);
        mb.use(rainbow(i / 8)).box(x - 2.5, DECK + 3.1, 92.05, x + 2.5, DECK + 3.7, 93.4);
        mb.use(0x7fb2e0, M.GLASS)
          .box(x - 2.3, DECK + 0.1, 92.05, x - 0.05, DECK + 2.9, 92.2, 'xXYZ')
          .box(x + 0.05, DECK + 0.1, 92.05, x + 2.3, DECK + 2.9, 92.2, 'xXYZ');
        mb.use(0xf8f6f0, M.EMISSIVE, 60);
        text(mb, `GATE ${i + 1}`, x, DECK + 3.2, 93.4, 0.4, { depth: 0.05 });
      }
      for (const s of [-1, 1]) {
        mb.setSeed(55)
          .use(0x6f86a8)
          .box(s * 47 - 8.3, DECK + 3.6, 90.6, s * 47 + 8.3, DECK + 12.2, 91.3, 'xXYyzZ');
        mb.use(0xffffff, M.SCREEN).setSeed(60 + s);
        mb.quad(
          [s * 47 - 8, DECK + 3.9, 91.34],
          [s * 47 + 8, DECK + 3.9, 91.34],
          [s * 47 + 8, DECK + 11.9, 91.34],
          [s * 47 - 8, DECK + 11.9, 91.34],
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
        );
        mb.setSeed(55)
          .use(CONC, M.CONCRETE)
          .box(s * 47 - 6, 0, 90.65, s * 47 - 5, DECK + 3.6, 91.25, 'xXzZ')
          .box(s * 47 + 5, 0, 90.65, s * 47 + 6, DECK + 3.6, 91.25, 'xXzZ');
      }
    }
    mb.setSeed(56);
    stairs(mb, -24, 24, PZ, 110, DECK + 0.05, 0, 28, 0xece7dc, { step: hi });
    if (hi) {
      for (const x of [-12, 0, 12]) {
        mb.use(0xb9c6d1).beam([x, DECK + 1, PZ - 0.2], [x, 1, 110], 0.08, 0.08);
        for (let i = 0; i <= 6; i++) {
          const t = i / 6;
          mb.cbox(x, DECK * (1 - t) + 0.02, mix(PZ - 0.2, 110, t), 0.07, 0.96, 0.07, 'xXzZ');
        }
      }
      for (const s of [-1, 1])
        for (const x of [27, 30.4]) {
          mb.setSeed(57)
            .push()
            .translate(s * x, 0, 0);
          plate(
            mb,
            [
              [PZ - 1.4, DECK + 0.06],
              [PZ - 1.4, DECK + 1.1],
              [PZ + 0.2, DECK + 1.1],
              [110.4, 1.05],
              [112.2, 1.05],
              [112.2, 0.02],
              [109.9, 0.02],
              [PZ, DECK - 0.4],
            ],
            0.16,
            { x: -1.15 },
          );
          plate(
            mb,
            [
              [PZ - 1.4, DECK + 0.06],
              [PZ - 1.4, DECK + 1.1],
              [PZ + 0.2, DECK + 1.1],
              [110.4, 1.05],
              [112.2, 1.05],
              [112.2, 0.02],
              [109.9, 0.02],
              [PZ, DECK - 0.4],
            ],
            0.16,
            { x: 1.15 },
          );
          mb.use(0x7d8ea4, M.CORRUGATED).quad(
            [-1.06, 0.12, 110.6],
            [1.06, 0.12, 110.6],
            [1.06, DECK + 0.12, PZ - 0.2],
            [-1.06, DECK + 0.12, PZ - 0.2],
          );
          mb.pop();
        }
      railing(
        mb,
        [
          [-36, DECK + 0.05, 91.5],
          [-36, DECK + 0.05, PZ - 0.1],
          [-32.4, DECK + 0.05, PZ - 0.1],
        ],
        { glass: 0xbfdcf0 },
      );
      railing(
        mb,
        [
          [32.4, DECK + 0.05, PZ - 0.1],
          [36, DECK + 0.05, PZ - 0.1],
          [36, DECK + 0.05, 91.5],
        ],
        { glass: 0xbfdcf0 },
      );
      const R = O.ring(An, 8.75, DECK);
      for (let i = 0; i < seg; i++) {
        const m = [(R[i][0] + R[i + 1][0]) / 2, (R[i][2] + R[i + 1][2]) / 2];
        if ((m[1] > 60 && abs(m[0]) < 36) || (abs(m[0]) > 95 && abs(m[1] - CZ) < 10.2)) continue;
        railing(mb, [R[i], R[i + 1]], { glass: 0xbfdcf0, gap: 2.3 });
      }
    }
    // side stairs east and west, dock canopy north
    for (const s of [-1, 1]) {
      mb.push()
        .translate(0, 0, CZ)
        .rotateY((s * PI) / 2);
      mb.setSeed(58);
      stairs(mb, -10, 10, 106.9, 116, DECK, 0, 28, 0xece7dc, { step: hi });
      if (hi) for (const x of [-3.4, 3.4]) mb.use(0xb9c6d1).beam([x, DECK + 1, 106.8], [x, 1, 116], 0.08, 0.08);
      mb.pop();
    }
    for (const [x, z] of [
      [92, -109],
      [-92, -109],
      [94, 78],
      [-94, 78],
    ]) {
      rampTower(mb, x, z, lod, atan2(-(CZ - z), -x));
      const L = hypot(x, z - CZ),
        ux = -x / L,
        uz = (CZ - z) / L;
      mb.setSeed(41)
        .use(CONC, M.CONCRETE)
        .beam([x + ux * 7.6, 13.7, z + uz * 7.6], [x + ux * 25, 13.7, z + uz * 25], 4, 0.5, false);
      if (hi)
        for (const s of [-1.9, 1.9]) {
          const q = (t) => [x + ux * t - uz * s, 13.95, z + uz * t + ux * s];
          railing(mb, [q(8.4), q(20)], { glass: 0xbfdcf0 });
        }
    }

    if (lod) {
      // far view: greens and paving tones only
      for (const s of [-1, 1])
        for (const [x, z] of [
          [123, -98],
          [123, -76],
          [123, -54],
          [123, 18],
          [123, 44],
          [56, 122],
          [70, 122],
          [90, 106],
          [94, 121],
          [108, 113],
          [118, 99],
          [121, 121],
        ])
          tree(out, mb, s * x, 0, z, 9, rng, 1, z > 100 ? 'sakura' : 'round');
      for (let i = 0; i < 3; i++) {
        const r = 19.9 - i * 1.3,
          n = 10,
          c = [RB[0], RB[2], RB[5]][i],
          R2 = (q, z) =>
            Array.from({ length: n + 1 }, (_, j) => {
              const a = (j / n) * PI;
              return [cos(a) * q, 0.2 + sin(a) * q * 0.78, z];
            });
        mb.use(c, M.NEON);
        const u = R2(r + 0.6, 122),
          v = R2(r - 0.6, 122);
        strip(mb, u, v);
        strip(mb, v, u);
      }
      mb.use(0xffffff, M.SCREEN);
      for (const s of [-1, 1])
        mb.quad(
          [s * 47 - 8, 8.5, 91.3],
          [s * 47 + 8, 8.5, 91.3],
          [s * 47 + 8, 16.5, 91.3],
          [s * 47 - 8, 16.5, 91.3],
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
        );
      patch(mb, rect(-116, -128, 116, -121), 0.1, 0xa4a9b0, M.ASPHALT);
      for (const s of [-1, 1])
        (patch(mb, rect(min(s * 119, s * 128), -110, max(s * 119, s * 128), 56), 0.1, 0xa6d27c, M.GRASS),
          patch(
            mb,
            [
              [84, 100],
              [100, 92],
              [127, 92],
              [127, 127],
              [84, 127],
            ].map(([x, z]) => [x * s, z]),
            0.1,
            0xa6d27c,
            M.GRASS,
          ),
          patch(mb, rect(min(s * 50, s * 78), 118, max(s * 50, s * 78), 127), 0.1, 0xa6d27c, M.GRASS));
      for (let i = 0; i < 7; i++)
        patch(mb, rect(-21 + i * 6 + 0.4, 110.5, -15 + i * 6 - 0.4, 129), 0.1, mixHex(RB[i], 0xf0ece2, 0.45));
      return;
    }

    // --- near view only: roof kit, plaza, planting, people
    mb.setSeed(70)
      .use(0xdfe6ea, M.METAL_PANEL)
      .cyl(0, 58.3, CZ, 3.2, 0.9, 24)
      .use(0xc3ced8)
      .cyl(0, 59.2, CZ, 1.6, 0.7, 16)
      .use(0xe5522f)
      .cyl(0, 59.9, CZ, 0.09, 2.1, 6)
      .use(0xff7a5a, M.EMISSIVE, 120)
      .sphere(0, 62, CZ, 0.22, 8, 5);
    for (let i = 0; i < 24; i++) {
      const a = O.angles(24, 0.5)[i],
        p = O.p(a, 1.2),
        y = ringY(p[1]) + 0.15;
      flag(mb, p[0], p[1], y, 4.2, rainbow(a / TAU + 0.25), 1.7, 0.5);
    }
    for (let i = -3; i <= 3; i++) {
      const z = O.p(PI / 2, 0)[1];
      mb.setSeed(71)
        .use(0xd5dde2, M.METAL_PANEL)
        .cbox(i * 11, ringY(z) + 0.17, z - 0.9, 6, 2.1, 2.6, 'xXYzZ');
      mb.use(0x8797ab, M.LOUVER).box(
        i * 11 - 2.6,
        ringY(z) + 0.5,
        z - 2.26,
        i * 11 + 2.6,
        ringY(z) + 1.95,
        z - 2.22,
        'z',
      );
    } // blowers keep the roof inflated
    // gate portals on the deck
    const Ag = O.angles(24, 0.25);
    Ag.slice(0, 24).forEach((a, i) => {
      const p = O.p(a);
      if (front(p[0], p[1])) return;
      O.frame(mb, a);
      mb.setSeed(72)
        .use(rainbow(a / TAU + 0.25))
        .box(-2.4, DECK, 0.04, -2, 7.7, 1.5, 'xXZ')
        .box(2, DECK, 0.04, 2.4, 7.7, 1.5, 'xXZ')
        .box(-2.4, 7.2, 0.04, 2.4, 7.72, 1.62, 'xXYyZ');
      mb.use(0x6f9cc8, M.GLASS).box(-1.9, DECK + 0.02, 0.05, 1.9, 7.1, 0.12, 'Z');
      mb.use(0xf8f6f0, M.EMISSIVE, 60);
      text(mb, String(i + 9), 0, 7.28, 1.62, 0.36, { depth: 0.05 });
      mb.pop();
    });
    // service road and docks (north)
    patch(mb, rect(-128, -129, 128, -121.5), 0.03, 0xa4a9b0, M.ASPHALT);
    mb.use(0xf8f8f4);
    for (let x = -120; x < 120; x += 6) mb.box(x, 0.03, -125.3, x + 3, 0.055, -125.15, 'Y');
    mb.setSeed(73)
      .use(0xc6d2db, M.ROOF_METAL)
      .box(-56, 4.75, -127.5 + 7, 56, 5, -118.7, 'xXYyzZ');
    for (let x = -50; x <= 50; x += 12.5) {
      mb.use(CONC).cbox(x, 0, -120.2, 0.3, 4.75, 0.3, 'xXzZ');
    }
    for (const [k, x, y] of [
      ['truck_box', -40, 1],
      ['truck_trailer', -12, 1],
      ['truck_box', 14, 1],
      ['van_delivery', 38, 1],
    ])
      out.inst(k, x, 0.03, -124.6, (PI / 2) * y, 1, x & 7);
    // plaza (south): rainbow rays run from the stair to the park, the arch stands over them
    for (let i = 0; i < 7; i++) {
      const a = -21 + i * 6,
        k = 1.62;
      patch(
        mb,
        [
          [a + 0.3, 110.6],
          [a + 5.7, 110.6],
          [(a + 5.7) * k, 129.6],
          [(a + 0.3) * k, 129.6],
        ],
        0.03,
        mixHex(RB[i], 0xf4efe4, 0.42),
      );
    }
    mb.setSeed(74);
    for (let i = 0; i < 7; i++) {
      const r = 20.5 - i * 0.62,
        L = [];
      for (let j = 0; j <= 36; j++) {
        const a = (j / 36) * PI;
        L.push([cos(a) * r, 0.2 + sin(a) * r * 0.78, 122]);
      }
      mb.use(RB[i], M.NEON).tube(L, 0.24, 7);
    }
    for (const s of [-1, 1]) {
      mb.use(CONC, M.STONE).box(s * 18.6 - 3, 0, 120.6, s * 18.6 + 3, 0.75, 123.4);
      mb.use(0xb9c6d1).box(s * 18.6 - 2.4, 0.75, 121.9, s * 18.6 + 2.4, 1.1, 122.1, 'xXYzZ');
    }
    // giant baseball sculpture and ticket kiosks
    mb.setSeed(75)
      .use(CONC, M.STONE)
      .cyl(-46, 0, 113, 2.6, 0.5, 20)
      .cyl(-46, 0.5, 113, 1.5, 0.6, 16)
      .use(0xf8f6f0)
      .sphere(-46, 3.5, 113, 2.5, 24, 14);
    {
      mb.use(0xd8574a);
      for (const s of [-1, 1]) {
        const L = [];
        for (let i = 0; i <= 20; i++) {
          const a = -1.9 + (3.8 * i) / 20,
            x = s * (1.25 - 0.5 * cos(a * 0.9)),
            r = sqrt(max(0.1, 6.3 - x * x));
          L.push([-46 + x, 3.5 + sin(a) * r, 113 + cos(a) * r]);
        }
        mb.tube(L, 0.06, 5);
      }
    }
    for (const s of [-1, 1])
      for (const x of [58, 66, 74]) {
        const c = rainbow(x / 60 + s * 0.2);
        mb.setSeed(76)
          .use(0xf4f1ea, M.PLASTER)
          .cbox(s * x, 0, 108, 4, 2.7, 2.6, 'xXzZ')
          .use(c, M.ROOF_METAL)
          .cbox(s * x, 2.7, 108.4, 5, 0.3, 4.2, 'xXYyzZ');
        mb.use(0x8fc0e8, M.GLASS)
          .box(s * x - 1.5, 1.05, 109.3, s * x + 1.5, 2.1, 109.36, 'xXYyZ')
          .use(0xd9d4cc)
          .box(s * x - 1.7, 0.9, 109.3, s * x + 1.7, 1.02, 109.75, 'xXYyZ');
        mb.use(0x3f6fb4, M.EMISSIVE);
        text(mb, 'TICKET', s * x, 2.25, 109.31, 0.36, { depth: 0.05 });
      }
    // beds and trees: groves at the plaza corners, rows along both sides
    for (const s of [-1, 1]) {
      const m = (p) => p.map(([x, z]) => [x * s, z]);
      bed(
        mb,
        m([
          [84, 100],
          [100, 92],
          [127, 92],
          [127, 127],
          [84, 127],
        ]),
      );
      bed(
        mb,
        m([
          [50, 118],
          [78, 118],
          [78, 127],
          [50, 127],
        ]),
      );
      for (const [z0, z1] of [
        [-110, -40],
        [8, 58],
      ]) {
        bed(mb, m(rect(119.5, z0, 127.5, z1)));
        hedge(mb, s * 127, z0 + 0.6, s * 127, z1 - 0.6, 0.22, 0.9, 0.6);
        for (let z = z0 + 5; z < z1; z += 9.5) tree(out, mb, s * 123.4, 0.22, z, rng.f(7.5, 9.8), rng, 0);
        for (let i = 0; i < 12; i++)
          shrub(
            mb,
            s * rng.f(120.4, 122),
            0.22,
            mix(z0 + 1.5, z1 - 1.5, (i + rng.f(0.35, 0.65)) / 12),
            rng.f(0.45, 0.8),
            rng,
          );
      }
      for (const [x, z] of [
        [90, 104],
        [97, 98],
        [106, 96],
        [115, 99],
        [122, 105],
        [112, 108],
        [100, 109],
        [92, 116],
        [103, 119],
        [113, 118],
        [122, 116],
        [96, 124],
        [109, 125],
        [120, 124],
      ])
        tree(out, mb, s * x, 0.22, z, rng.f(6.8, 9.5), rng, 0, z > 112 || x < 95 ? 'sakura' : 'round');
      for (const x of [54, 61, 68, 75]) tree(out, mb, s * x, 0.22, 122.6, rng.f(6, 7.5), rng, 0, 'sakura');
      for (let i = 0; i < 14; i++)
        shrub(mb, s * (51 + i * 1.95), 0.22, i & 1 ? rng.f(118.8, 120.4) : rng.f(124.6, 126.3), rng.f(0.35, 0.6), rng);
      for (const x of [44, 82]) for (const z of [112, 127]) lamp(mb, s * x, z);
      for (const z of [-100, -76, -52, 2, 26, 50]) lamp(mb, s * 118.3, z);
      for (const x of [31, 36, 41]) flag(mb, s * x, 127, 0, 10, rainbow(x / 30 + s * 0.13), 2.6, 0.4);
      for (let i = 0; i < 4; i++) {
        bench(mb, s * (53 + i * 7), 116.9, PI, 0);
      }
      for (const z of [-94, -70, -48, 16, 40]) bench(mb, s * 118.6, z, (-s * PI) / 2, 0);
      for (const z of [93.6, 97.2]) {
        mb.setSeed(77);
        planter(mb, s * 33.9, DECK + 0.05, z, 2.6, rng, 0, 1.1, 0.5);
      }
      // side lanes: ring path, stalls with queues, bicycle stands
      patch(mb, m(rect(108.6, -118, 109.2, 60)), 0.03, 0xf0ce4a);
      for (const z of [-92, -76, -60, 18, 32, 46])
        stall(mb, s * 114.4, z, (-s * PI) / 2, rainbow(z / 90 + s * 0.1), rng);
      for (let i = 0; i < 22; i++)
        person(
          mb,
          s * rng.f(110, 112.4),
          0,
          rng.pick([-92, -76, -60, 18, 32, 46]) + rng.gauss(0, 2.4),
          rng.f(0, 6),
          rng,
        );
      for (let i = 0; i < 24; i++) out.inst('bicycle_parked', s * 116.8, 0, -36 + i * 0.62, (s * PI) / 2, 1, i);
    }
    mb.setSeed(78).use(0x9fb0c0);
    for (let x = -76; x <= 76; x += 2) if (abs(x) > 28.5 || x % 4 === 0) mb.cyl(x, 0, 129.3, 0.1, 0.8, 6);
    // people: arriving on the plaza, on the stair, on the deck
    for (let i = 0; i < 70; i++) {
      const x = rng.gauss(0, 24),
        z = rng.f(111.5, 128);
      if (abs(abs(x) - 18.6) < 3.6 && abs(z - 122) < 2.2) continue;
      if (abs(x) > 49) continue;
      person(mb, x, 0.03, z, rng.chance(0.7) ? PI + rng.f(-0.5, 0.5) : rng.f(0, 6), rng);
    }
    for (let i = 0; i < 26; i++) {
      const k = rng.i(1, 26),
        x = rng.f(-23, 23);
      if (abs(abs(x) - 12) < 0.5 || abs(x) < 0.5) continue;
      person(mb, x, (DECK + 0.05) * (1 - k / 28), PZ + (9.5 * (k - 0.5)) / 28, rng.chance(0.75) ? PI : 0, rng);
    }
    for (let i = 0; i < 60; i++) {
      const a = rng.f(0, TAU),
        p = O.p(a, rng.f(2.6, 4.8));
      if (p[1] > 78 && abs(p[0]) < 32) continue;
      person(mb, p[0], DECK, p[1], a + rng.f(0, 3), rng);
    }
    for (let i = 0; i < 16; i++) person(mb, rng.f(-28, 28), DECK + 0.05, rng.f(94, 97), rng.f(0, 6), rng);
  },
};
