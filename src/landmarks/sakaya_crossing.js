// 坂谷十字路口: the stage around the scramble crossing. Roads (|x| or |z| < EDGE) belong to the road layers and stay free;
// this file builds the four corners. It also exports the small modelling kit shared by sakaya_sky, niji_mall and giant_robot.
import { M } from '../../core/matids.js';
import { gardenTree as tree0, shrub, planter, lump } from '../../core/plantkit.js';
import { halo, disc, GLOW } from '../layers/night.kit.js';

// ================================================================================================ kit
const { sin, cos, PI, hypot, max, min, round, abs } = Math;
export const TAU = PI * 2;
export const COL = {
  white: 0xf4f3ee,
  cream: 0xf2e9d8,
  steel: 0xdfe6ea,
  grey: 0xc3ccd2,
  dark: 0x4a566c,
  frame: 0x5f6d84,
  coral: 0xf0705a,
  blue: 0x3f86d8,
  sky: 0xa9d3e8,
  glass: 0xb5d8f2,
  wood: 0xc89b6c,
  green: 0x5fae66,
  warm: 0xffe2a8,
  stone: 0xd9d4c8,
  pave: 0xe0d9cc,
  pave2: 0xcfd3d6,
};

/** Gives this builder a beam() whose faces look outwards (the one in core/meshbuilder.js is wound inside out). Call once per build. */
export function solidBeams(mb) {
  mb.beam = function (a, b, w, h = w, ends = true) {
    const L = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (L < 1e-5) return this;
    const dx = (b[0] - a[0]) / L,
      dy = (b[1] - a[1]) / L,
      dz = (b[2] - a[2]) / L,
      l = hypot(dx, dz),
      sx = l < 1e-4 ? 1 : -dz / l,
      sz = l < 1e-4 ? 0 : dx / l;
    const ux = -sz * dy,
      uy = sz * dx - sx * dz,
      uz = sx * dy,
      P = (p, s, u) => [
        p[0] + (sx * s * w) / 2 + (ux * u * h) / 2,
        p[1] + (uy * u * h) / 2,
        p[2] + (sz * s * w) / 2 + (uz * u * h) / 2,
      ],
      R = (p) => [P(p, -1, -1), P(p, 1, -1), P(p, 1, 1), P(p, -1, 1)],
      A = R(a),
      B = R(b);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4,
        q = i % 2 ? h : w;
      this.quad(A[j], A[i], B[i], B[j], [
        [0, q],
        [0, 0],
        [L, 0],
        [L, q],
      ]);
    }
    if (ends) {
      this.quad(...A);
      this.quad(B[3], B[2], B[1], B[0]);
    }
    return this;
  };
}
/** Splits a convex [x, z] polygon at the line a -> b: [part on its left in (x, z), part on its right]. */
function split(p, a, b) {
  const L = [],
    R = [],
    nx = a[1] - b[1],
    nz = b[0] - a[0],
    q = p.map((v) => {
      const d = ((v[0] - a[0]) * nx + (v[1] - a[1]) * nz) / hypot(nx, nz);
      return abs(d) < 1e-6 ? 0 : d;
    });
  p.forEach((v, i) => {
    const j = (i + 1) % p.length,
      w = p[j],
      d = q[i],
      e = q[j];
    if (d >= 0) L.push(v);
    if (d <= 0) R.push(v);
    if (d * e < 0) {
      const t = d / (d - e),
        c = [v[0] + (w[0] - v[0]) * t, v[1] + (w[1] - v[1]) * t];
      L.push(c);
      R.push(c);
    }
  });
  const ok = (r) => (r.length > 2 && abs(turn(r)) > 1e-5 ? r : null);
  return [ok(L), ok(R)];
}
const turn = (p) =>
  p.reduce((s, a, i) => {
    const b = p[(i + 1) % p.length];
    return s + a[0] * b[1] - b[0] * a[1];
  }, 0);
const box2 = (p) =>
  p.reduce((b, [x, z]) => [min(b[0], x), min(b[1], z), max(b[2], x), max(b[3], z)], [1e9, 1e9, -1e9, -1e9]);
/**
 * Floor laid as one flat mosaic at height y: a checkerboard of cells over the convex polygon base, cut out where convex pattern pieces [polygon, colour,
 * material] lie. Nothing overlaps and nothing stands proud, because a step of a few centimetres throws a broken shadow line that crawls when the camera moves.
 * dark(x, z) must hold at all four corners of a dark cell. Pattern pieces must not overlap each other.
 */
export function mosaic(
  mb,
  base,
  y,
  step,
  hex,
  hexB,
  dark = () => true,
  patterns = [],
  { ox = 0, oz = 0, mat = M.PAVING } = {},
) {
  const B = turn(base) < 0 ? base.slice().reverse() : base,
    b = box2(B),
    P = patterns.map(([p, c, m = M.PAVING]) => {
      const q = turn(p) < 0 ? p.slice().reverse() : p;
      return { q, c, m, b: box2(q) };
    });
  const fan = (p, c, m) => {
    mb.use(c, m);
    const f = mb.nv;
    for (const [x, z] of p) mb.v(x, y, z, 0, 1, 0, x, z);
    for (let i = 1; i < p.length - 1; i++) mb.i3(f, f + i + 1, f + i);
  };
  for (let j = Math.floor((b[1] - oz) / step + 1e-6); oz + j * step < b[3] - 1e-6; j++)
    for (let i = Math.floor((b[0] - ox) / step + 1e-6); ox + i * step < b[2] - 1e-6; i++) {
      const x0 = ox + i * step,
        z0 = oz + j * step,
        x1 = ox + (i + 1) * step,
        z1 = oz + (j + 1) * step,
        c = (i + j) % 2 === 0 && dark(x0, z0) && dark(x1, z0) && dark(x0, z1) && dark(x1, z1) ? hexB : hex;
      let cell = [
        [x0, z0],
        [x1, z0],
        [x1, z1],
        [x0, z1],
      ];
      for (let k = 0; k < B.length && cell; k++) cell = split(cell, B[k], B[(k + 1) % B.length])[0];
      if (!cell) continue;
      let rest = [cell];
      for (const p of P) {
        if (p.b[0] >= x1 || p.b[2] <= x0 || p.b[1] >= z1 || p.b[3] <= z0) continue;
        const next = [];
        for (let r of rest) {
          for (let k = 0; k < p.q.length && r; k++) {
            const [inn, out] = split(r, p.q[k], p.q[(k + 1) % p.q.length]);
            if (out) next.push(out);
            r = inn;
          }
          if (r) fan(r, p.c, p.m);
        }
        rest = next;
      }
      for (const r of rest) fan(r, c, mat);
    }
}
/** Convex pieces of a ring (or of its part from a0 to a1) for mosaic(). */
export const ringPieces = (r1, r0, n, cx, cz, hex, mat, a0 = 0, a1 = TAU) =>
  Array.from({ length: n }, (_, i) => {
    const P = (r, k) => {
      const a = a0 + ((a1 - a0) * k) / n;
      return [cx + cos(a) * r, cz - sin(a) * r];
    };
    return [[P(r1, i), P(r1, i + 1), P(r0, i + 1), P(r0, i)], typeof hex === 'function' ? hex(i) : hex, mat];
  });
/** Runs fn in a local frame. */
export const at = (mb, x, y, z, yaw, fn) => {
  mb.push().translate(x, y, z);
  if (yaw) mb.rotateY(yaw);
  fn();
  mb.pop();
};
/** Prop instance through the current (yaw + translation) frame of mb. */
export function inst(out, mb, id, x, y, z, yaw = 0, scale = 1, seed = 0) {
  const m = mb.m;
  out.inst(
    id,
    m[0] * x + m[1] * y + m[2] * z + m[3],
    m[4] * x + m[5] * y + m[6] * z + m[7],
    m[8] * x + m[9] * y + m[10] * z + m[11],
    yaw + Math.atan2(m[2], m[10]),
    scale,
    seed,
  );
}

/** Circle as [x,z] polygon, counter-clockwise seen from above (the order every kit function expects). */
export const circle = (r, n, cx = 0, cz = 0, a0 = 0, rz = r) =>
  Array.from({ length: n }, (_, i) => {
    const a = a0 + (i / n) * TAU;
    return [cx + cos(a) * r, cz - sin(a) * rz];
  });
export const rect = (x0, z0, x1, z1) => [
  [x0, z1],
  [x1, z1],
  [x1, z0],
  [x0, z0],
];
/** Rounded rectangle; r may be one number or [front-right, back-right, back-left, front-left]. Always 4 * (n + 1) points. */
export function rrect(x0, z0, x1, z1, r = 3, n = 6) {
  const R = Array.isArray(r) ? r : [r, r, r, r],
    C = [
      [x1, z1, -1, -1, -PI / 2],
      [x1, z0, -1, 1, 0],
      [x0, z0, 1, 1, PI / 2],
      [x0, z1, 1, -1, PI],
    ],
    p = [];
  C.forEach(([x, z, sx, sz, a], k) => {
    for (let i = 0; i <= n; i++) {
      const q = a + (i / n) * (PI / 2);
      p.push([x + sx * R[k] + cos(q) * R[k], z + sz * R[k] - sin(q) * R[k]]);
    }
  });
  return p;
}
export const ringAt = (poly, y) => poly.map(([x, z]) => [x, y, z]);
/** Flat shaded skin through rings of 3D points (same count, counter-clockwise seen from the last ring). */
export function loft(mb, rings, { cap0 = true, cap1 = true, closed = true } = {}) {
  const n = rings[0].length,
    D = (a, b) => hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 1e-3;
  for (let j = 0; j < rings.length - 1; j++)
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const k = (i + 1) % n,
        a = rings[j][i],
        b = rings[j][k],
        c = rings[j + 1][k],
        d = rings[j + 1][i],
        e0 = D(a, b),
        e1 = D(c, d);
      if (e0 && e1) mb.quad(a, b, c, d);
      else if (e0) mb.tri(a, b, c);
      else if (e1) mb.tri(a, c, d);
    }
  const fan = (r, rev) => {
    for (let i = 1; i < n - 1; i++)
      if (D(r[0], r[i]) && D(r[i], r[i + 1]) && D(r[0], r[i + 1]))
        rev ? mb.tri(r[0], r[i + 1], r[i]) : mb.tri(r[0], r[i], r[i + 1]);
  };
  if (cap0) fan(rings[0], true);
  if (cap1) fan(rings[rings.length - 1], false);
  return mb;
}
/** Smooth shaded skin through rows of points. */
export function skin(mb, rows, closed = true, uv) {
  const J = rows.length,
    n = rows[0].length,
    base = mb.nv,
    w = closed ? n + 1 : n,
    d = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  for (let j = 0; j < J; j++)
    for (let i = 0; i < w; i++) {
      const g = (q, k) => rows[max(0, min(J - 1, q))][closed ? (k + n * 4) % n : max(0, min(n - 1, k))],
        e = d(g(j, i + 1), g(j, i - 1)),
        f = d(g(j + 1, i), g(j - 1, i)),
        p = g(j, i);
      mb.v(
        p[0],
        p[1],
        p[2],
        e[1] * f[2] - e[2] * f[1],
        e[2] * f[0] - e[0] * f[2],
        e[0] * f[1] - e[1] * f[0],
        uv ? (uv[0] * i) / (w - 1) : p[0] + p[2],
        uv ? (uv[1] * j) / (J - 1) : p[1],
      );
    }
  for (let j = 0; j < J - 1; j++)
    for (let i = 0; i < w - 1; i++) {
      const a = base + j * w + i,
        b = a + 1,
        c = b + w,
        e = a + w;
      mb.i3(a, b, c);
      mb.i3(a, c, e);
    }
  return mb;
}
/** Organic limb: stations [x, y, z, radius, sideways flattening]. */
export function limb(mb, st, seg = 10) {
  const rows = st.map(([x, y, z, r, f = 1], j) => {
    const a = st[max(0, j - 1)],
      b = st[min(st.length - 1, j + 1)];
    let t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = hypot(...t);
    t = t.map((v) => v / l);
    let s = [t[2], 0, -t[0]];
    const q = hypot(s[0], s[2]);
    s = q < 1e-3 ? [1, 0, 0] : s.map((v) => v / q);
    const u = [t[1] * s[2] - t[2] * s[1], t[2] * s[0] - t[0] * s[2], t[0] * s[1] - t[1] * s[0]];
    return Array.from({ length: seg }, (_, i) => {
      const c = cos((i / seg) * TAU) * r * f,
        e = sin((i / seg) * TAU) * r;
      return [x + s[0] * c + u[0] * e, y + s[1] * c + u[1] * e, z + s[2] * c + u[2] * e];
    });
  });
  return skin(mb, rows);
}
/** Ring shaped slab between two polygons of equal count. faces: o outer, i inner, t top, b bottom. */
export function ringSlab(mb, outer, inner, y0, y1, faces = 'otb') {
  const n = outer.length;
  for (let i = 0; i < n; i++) {
    const k = (i + 1) % n,
      a = outer[i],
      b = outer[k],
      c = inner[i],
      d = inner[k],
      e0 = hypot(a[0] - b[0], a[1] - b[1]) > 1e-3,
      e1 = hypot(c[0] - d[0], c[1] - d[1]) > 1e-3;
    if (faces.includes('o') && e0) mb.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]);
    if (faces.includes('i') && e1) mb.quad([d[0], y0, d[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [d[0], y1, d[1]]);
    if (!e0 && !e1) continue;
    if (faces.includes('t'))
      e0 && e1
        ? mb.quad([a[0], y1, a[1]], [b[0], y1, b[1]], [d[0], y1, d[1]], [c[0], y1, c[1]])
        : e0
          ? mb.tri([a[0], y1, a[1]], [b[0], y1, b[1]], [d[0], y1, d[1]])
          : mb.tri([a[0], y1, a[1]], [d[0], y1, d[1]], [c[0], y1, c[1]]);
    if (faces.includes('b'))
      e0 && e1
        ? mb.quad([c[0], y0, c[1]], [d[0], y0, d[1]], [b[0], y0, b[1]], [a[0], y0, a[1]])
        : e0
          ? mb.tri([d[0], y0, d[1]], [b[0], y0, b[1]], [a[0], y0, a[1]])
          : mb.tri([c[0], y0, c[1]], [d[0], y0, d[1]], [a[0], y0, a[1]]);
  }
  return mb;
}
/** Planar quad with a facade pattern: a,b bottom left/right, c,d top right/left; whole bays and floors are counted from (s0, v0). */
export function glassQuad(mb, a, b, c, d, matId, bay, fh, hex, y0 = 0) {
  mb.color(hex);
  const sid = [mb.id, mb.p0, mb.p1];
  mb.mat(matId, min(255, round(bay * 10)), min(255, round(fh * 10)));
  let dx = b[0] - a[0],
    dz = b[2] - a[2];
  if (hypot(dx, dz) < 0.01) {
    dx = c[0] - d[0];
    dz = c[2] - d[2];
  }
  const l = hypot(dx, dz);
  dx /= l;
  dz /= l;
  const mx = (hypot(b[0] - a[0], b[2] - a[2]) > 0.01 ? a[0] + b[0] : c[0] + d[0]) / 2,
    mz = (hypot(b[0] - a[0], b[2] - a[2]) > 0.01 ? a[2] + b[2] : c[2] + d[2]) / 2;
  const U = (p) => [((p[0] - mx) * dx + (p[2] - mz) * dz) / bay + 200, (p[1] - y0) / fh],
    e0 = hypot(b[0] - a[0], b[2] - a[2]) > 0.01,
    e1 = hypot(c[0] - d[0], c[2] - d[2]) > 0.01;
  if (e0 && e1) mb.quad(a, b, c, d, [U(a), U(b), U(c), U(d)]);
  else if (e0) mb.tri(a, b, c, [U(a), U(b), U(c)]);
  else if (e1) mb.tri(a, c, d, [U(a), U(c), U(d)]);
  [mb.id, mb.p0, mb.p1] = sid;
  return mb;
}
/** Video wall from (x0,z0) to (x1,z1), outside on the right hand (like facade()). u range allows several panels to share one picture. */
export function screen(mb, x0, z0, x1, z1, y0, y1, u0 = 0, u1 = 1) {
  mb.use(0xffffff, M.SCREEN).quad(
    [x0, y0, z0],
    [x1, y0, z1],
    [x1, y1, z1],
    [x0, y1, z0],
    [
      [u0, 0],
      [u1, 0],
      [u1, 1],
      [u0, 1],
    ],
  );
  return mb;
}

/** Straight flight in the local frame: starts at z = 0, climbs towards -z. */
export function stairs(mb, w, n, rise, run, hex = COL.stone, mat = M.CONCRETE) {
  mb.use(hex, mat);
  for (let i = 0; i < n; i++) {
    const z1 = -i * run,
      z0 = z1 - run,
      y = (i + 1) * rise;
    mb.quad([-w / 2, y - rise, z1], [w / 2, y - rise, z1], [w / 2, y, z1], [-w / 2, y, z1]);
    mb.box(-w / 2, 0, z0, w / 2, y, z1, 'xXY');
  }
  return mb;
}
/** Railing along 3D points at floor height. glass: pane height, 0 = bars. */
export function railing(
  mb,
  pts,
  { h = 1.1, post = 2, hex = COL.steel, t = 0.06, glass = 0, bars = 2, closed = false } = {},
) {
  const P = closed ? [...pts, pts[0]] : pts,
    up = (p, y) => [p[0], p[1] + y, p[2]];
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i],
      b = P[i + 1],
      L = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (L < 0.05) continue;
    const n = max(1, round(L / post));
    mb.use(hex, M.PLAIN).beam(up(a, h), up(b, h), t * 1.5, t);
    for (let k = i ? 1 : 0; k <= (closed && i === P.length - 2 ? n - 1 : n); k++) {
      const f = k / n;
      mb.cbox(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, t, h - t / 2, t, 'xXzZ');
    }
    if (glass)
      mb.use(COL.glass, M.GLASS).beam(up(a, h - glass / 2 - 0.08), up(b, h - glass / 2 - 0.08), 0.03, glass, false);
    else
      for (let k = 1; k <= bars; k++)
        mb.beam(up(a, (h * k) / (bars + 1)), up(b, (h * k) / (bars + 1)), t * 0.6, t * 0.6, false);
  }
  return mb;
}
/** Light at night goes to the bucket 'glow'. Builders set mb.light = out.mesh('glow') on lod 0; the frame of mb applies. */
function shine(mb, fn) {
  const g = mb.light;
  if (!g) return;
  g.m = mb.m.slice();
  fn(g);
  g.identity();
}
export const glowBall = (mb, x, y, z, r, hex = 0xffd9a0, k = 0.5) => shine(mb, (g) => halo(g, x, y, z, r, hex, k));
/** Overlapping patches of light each get their own height, 14 mm apart. */
const layer = (g) => 0.08 + 0.014 * (g.level = ((g.level ?? 0) + 1) % 17);
export const glowPool = (mb, x, y, z, r, hex = 0xffd9a0, k = 0.3) =>
  shine(mb, (g) =>
    disc(
      g,
      circle(r, 16, x, z),
      Array.from({ length: 14 }, (_, i) => [0, i + 1, i + 2]),
      y + layer(g),
      x,
      z,
      r,
      hex,
      k,
    ),
  );
/** Light falling out of a shop front that stands at z, x0 to x1, onto the ground in front of it. */
export const glowSpill = (mb, x0, x1, z, d, hex = 0xffdca8, k = 0.4, y = 0) =>
  shine(mb, (g) => {
    const Y = y + layer(g);
    g.color(hex)
      .mat(GLOW.SPILL, 0, round(k * 255))
      .quad(
        [x0, Y, z + d],
        [x1, Y, z + d],
        [x1, Y, z],
        [x0, Y, z],
        [
          [-1, 1],
          [1, 1],
          [1, 0],
          [-1, 0],
        ],
      );
  });
export function lamp(mb, x, y, z, h = 6, hex = COL.white, arms = 1, yaw = 0) {
  at(mb, x, y, z, yaw, () => {
    mb.use(COL.frame, M.PLAIN).cyl(0, 0, 0, 0.16, 0.5, 8);
    mb.use(hex, M.PLAIN).cyl(0, 0.5, 0, 0.075, h - 0.5, 7, { r1: 0.05 });
    for (let i = 0; i < arms; i++)
      at(mb, 0, 0, 0, (i / arms) * TAU, () => {
        mb.use(hex, M.PLAIN).tube(
          [
            [0, h - 0.9, 0],
            [0, h - 0.35, 0.25],
            [0, h - 0.1, 0.8],
          ],
          0.035,
          5,
        );
        mb.cyl(0, h - 0.16, 1.05, 0.34, 0.14, 12, { r1: 0.2 });
        mb.use(0xfff2cf, M.EMISSIVE, 60).cyl(0, h - 0.22, 1.05, 0.28, 0.05, 12, { cap: false, capBottom: true });
        glowBall(mb, 0, h - 0.3, 1.05, 1.9);
        if (!i) glowPool(mb, 0, 0, arms > 1 ? 0 : 1.05, h * 0.95, 0xffd9a0, 0.34);
      });
  });
}
/** Low bollard light. */
export function bollardLight(mb, x, y, z) {
  mb.use(COL.steel, M.PLAIN).cyl(x, y, z, 0.09, 0.6, 8, { cap: false });
  mb.use(0xfff0c8, M.EMISSIVE, 60).cyl(x, y + 0.6, z, 0.09, 0.16, 8, { cap: false });
  mb.use(COL.steel, M.PLAIN).cyl(x, y + 0.76, z, 0.12, 0.06, 8, { capBottom: true });
  glowBall(mb, x, y + 0.68, z, 0.7, 0xffe2b0, 0.4);
  glowPool(mb, x, y, z, 1.5, 0xffe2b0, 0.3);
}
export function bench(mb, x, y, z, yaw = 0, l = 1.8, back = true) {
  at(mb, x, y, z, yaw, () => {
    mb.use(COL.frame)
      .cbox(-l * 0.36, 0, 0, 0.08, 0.4, 0.42, 'xXzZ')
      .cbox(l * 0.36, 0, 0, 0.08, 0.4, 0.42, 'xXzZ');
    mb.use(COL.wood, M.WOOD);
    for (let i = 0; i < 3; i++) mb.cbox(0, 0.4, -0.17 + i * 0.17, l, 0.05, 0.13, 'xXyYzZ');
    if (back) {
      mb.use(COL.frame)
        .cbox(-l * 0.36, 0.45, -0.27, 0.06, 0.42, 0.05)
        .cbox(l * 0.36, 0.45, -0.27, 0.06, 0.42, 0.05);
      mb.use(COL.wood, M.WOOD)
        .cbox(0, 0.62, -0.22, l, 0.1, 0.05, 'xXyYzZ')
        .cbox(0, 0.77, -0.22, l, 0.1, 0.05, 'xXyYzZ');
    }
  });
}
/** Round bench with a planted middle and a street tree (prop) or shrubs. */
export function treeRing(out, mb, x, y, z, r, rng, id, scale = 1) {
  mb.use(COL.stone, M.STONE);
  ringSlab(mb, circle(r, 20, x, z), circle(r - 0.5, 20, x, z), y, y + 0.48, 'oit');
  mb.use(COL.wood, M.WOOD);
  ringSlab(mb, circle(r + 0.06, 20, x, z), circle(r - 0.42, 20, x, z), y + 0.52, y + 0.6, 'oitb');
  mb.use(0x8fc46c, M.GRASS).poly(circle(r - 0.5, 20, x, z), y + 0.34);
  const n = round(r * 3.4);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rng.f(0, 0.3);
    shrub(mb, x + cos(a) * (r - 1), y + 0.34, z + sin(a) * (r - 1), rng.f(0.28, 0.42), rng);
  }
  if (id) inst(out, mb, id, x, y + 0.3, z, rng.f(0, 6), scale, rng.i(0, 9));
}
/** Table with chairs and a parasol. */
export function parasol(mb, x, y, z, rng, hex = COL.coral) {
  mb.use(COL.white)
    .cyl(x, y, z, 0.03, 2.35, 5, { cap: false })
    .cyl(x, y + 0.72, z, 0.42, 0.04, 10, { capBottom: true });
  mb.use(hex, M.PLAIN)
    .cyl(x, y + 2.05, z, 1.35, 0.42, 8, { r1: 0.03, cap: false })
    .cyl(x, y + 1.93, z, 1.35, 0.12, 8, { cap: false });
  mb.use(0xfff6ea).cyl(x, y + 1.93, z, 1.33, 0.02, 8, { cap: false, capBottom: true });
  const n = rng.i(2, 4),
    a0 = rng.f(0, 6);
  for (let i = 0; i < n; i++)
    at(mb, x + sin(a0 + (i / n) * TAU) * 0.8, y, z + cos(a0 + (i / n) * TAU) * 0.8, a0 + (i / n) * TAU + PI, () => {
      mb.use(COL.wood).cbox(0, 0.42, 0, 0.4, 0.05, 0.4, 'xXyYzZ').cbox(0, 0.47, -0.18, 0.4, 0.42, 0.04);
      mb.use(COL.frame).cbox(-0.16, 0, 0, 0.04, 0.42, 0.34, 'xXzZ').cbox(0.16, 0, 0, 0.04, 0.42, 0.34, 'xXzZ');
    });
}
const CLOTH = [0xf4f1ea, 0x5b86c4, 0xe8715f, 0xf2c45a, 0x7fbfa8, 0xa88fd0, 0xf0a3bd, 0x55627c],
  HAIR = [0x3e3a4a, 0x5a4638, 0x8a6a4a, 0x46506a],
  SHOE = [0xf4f1ea, 0x4a566c, 0x8f6a4a];
/** Standing visitor, 1.55 to 1.8 m, about 250 triangles. Poses: relaxed, looking at a phone, waving, hand on a shoulder bag. */
export function person(mb, x, y, z, yaw, rng) {
  const s = rng.f(0.92, 1.06),
    a = rng.pick(CLOTH),
    b = rng.pick(CLOTH),
    h = rng.pick(HAIR),
    shoe = rng.pick(SHOE),
    skirt = rng.chance(0.4),
    pose = rng.i(0, 5),
    step = rng.f(0.02, 0.09),
    long = skirt || rng.chance(0.25),
    skinC = 0xf5d8c4;
  mb.push().translate(x, y, z).rotateY(yaw).scale(s);
  const oval = (Y, rx, rz, n = 8, dz = 0) => circle(rx, n, 0, dz, 0, rz).map(([u, v]) => [u, Y, v]);
  for (const k of [-1, 1]) {
    const f = k * step;
    mb.use(skirt ? skinC : b).cyl(k * 0.085, 0.07, f, 0.05, 0.76, 6, { r1: 0.082, cap: false });
    mb.use(shoe).cbox(k * 0.088, 0, f + 0.045, 0.1, 0.08, 0.25);
  }
  mb.use(b);
  if (skirt) skin(mb, [oval(0.5, 0.25, 0.2), oval(0.76, 0.18, 0.14), oval(0.98, 0.135, 0.1)]);
  else skin(mb, [oval(0.76, 0.1, 0.08), oval(0.8, 0.168, 0.115), oval(0.98, 0.14, 0.1)]);
  mb.use(a);
  skin(mb, [
    oval(0.9, 0.158, 0.118),
    oval(1.06, 0.148, 0.108),
    oval(1.24, 0.19, 0.12),
    oval(1.36, 0.17, 0.095),
    oval(1.42, 0.06, 0.055),
  ]);
  for (const k of [-1, 1]) {
    // shoulder, elbow, wrist
    const up =
      pose === 1 && k > 0
        ? [
            [0.27, 1.12, 0.02],
            [0.12, 1.2, 0.27],
          ]
        : pose === 2 && k > 0
          ? [
              [0.36, 1.42, 0.02],
              [0.33, 1.7, 0.05],
            ]
          : pose === 3 && k < 0
            ? [
                [0.27, 1.1, 0.02],
                [0.17, 1.2, 0.16],
              ]
            : [
                [0.25, 1.09, -0.02],
                [0.24, 0.86, 0.06],
              ];
    const P = [[k * 0.17, 1.35, 0], ...up.map(([u, v, q]) => [k * u, v, q])];
    mb.use(a).tube(P, 0.047, 6);
    mb.use(skinC).sphere(P[2][0], P[2][1], P[2][2], 0.05, 6, 4);
    if (pose === 1 && k > 0) mb.use(0x4a566c).cbox(0.1, 1.23, 0.32, 0.08, 0.15, 0.015, 'xXyYzZ');
  }
  if (pose >= 3) {
    mb.use(rng.pick(CLOTH));
    mb.cbox(
      pose === 3 ? -0.25 : 0,
      pose === 3 ? 0.72 : 0.98,
      pose === 3 ? 0.02 : -0.185,
      pose === 3 ? 0.09 : 0.27,
      pose === 3 ? 0.24 : 0.36,
      pose === 3 ? 0.28 : 0.14,
      'xXyYzZ',
    );
  }
  mb.use(skinC).cyl(0, 1.38, 0.005, 0.05, 0.1, 6, { cap: false }).sphere(0, 1.55, 0.012, 0.112, 9, 7, { sy: 1.12 });
  mb.use(0x46506a);
  for (const k of [-1, 1]) mb.box(k * 0.045 - 0.012, 1.53, 0.12, k * 0.045 + 0.012, 1.57, 0.127, 'Z');
  mb.use(h).push().translate(0, 1.575, -0.008).rotateX(-0.32);
  mb.sphere(0, 0, 0, 0.133, 9, 4, { half: true, sy: 0.95 });
  mb.pop();
  skin(mb, [
    oval(long ? 1.26 : 1.46, long ? 0.1 : 0.09, 0.05, 7, -0.075),
    oval(1.5, 0.122, 0.085, 7, -0.045),
    oval(1.6, 0.128, 0.1, 7, -0.03),
  ]);
  mb.pop();
}
/** Air handling units and small roof plant. */
export function roofUnit(mb, x, y, z, w, d, h, yaw = 0) {
  at(mb, x, y, z, yaw, () => {
    mb.use(COL.grey, M.PLAIN)
      .cbox(-w * 0.35, 0, 0, 0.2, 0.3, d * 0.9, 'xXzZ')
      .cbox(w * 0.35, 0, 0, 0.2, 0.3, d * 0.9, 'xXzZ');
    mb.use(0xe4e8ea, M.PLAIN).cbox(0, 0.3, 0, w, h, d, 'xXyYzZ');
    mb.use(0xb9c4cc, M.LOUVER).facade(
      -w / 2 + 0.15,
      d / 2 + 0.03,
      w / 2 - 0.15,
      d / 2 + 0.03,
      0.5,
      h + 0.1,
      M.LOUVER,
      1,
      0.8,
    );
    const n = max(1, round(w / 1.7));
    for (let i = 0; i < n; i++) {
      const X = -w / 2 + (w * (i + 0.5)) / n;
      mb.use(0xa9b4bd).cyl(X, h + 0.3, 0, min(w / n, d) * 0.38, 0.22, 10);
      mb.use(0x6d7888).cyl(X, h + 0.52, 0, min(w / n, d) * 0.3, 0.03, 10);
    }
  });
}
export function mast(mb, x, y, z, h, red = true) {
  const n = red ? 5 : 1;
  for (let i = 0; i < n; i++) {
    mb.use(red && i % 2 === 0 ? 0xe5522f : COL.white).cyl(x, y + (h * i) / n, z, 0.2 - (0.13 * i) / n, h / n, 6, {
      r1: 0.2 - (0.13 * (i + 1)) / n,
      cap: i === n - 1,
    });
  }
  mb.use(0xff5a48, M.EMISSIVE, 120).sphere(x, y + h + 0.15, z, 0.2, 6, 4);
}

/** Garden tree; lod 1 is one low crown in the same colours. */
export function gardenTree(mb, x, y, z, h, rng, lod = 0, kind = 'round') {
  if (!lod) return tree0(mb, x, y, z, h, rng, 0, kind);
  const p = kind === 'sakura';
  lump(mb, x, y + h * 0.62, z, h * 0.36, h * 0.34, h * 0.36, {
    seg: 5,
    rings: 3,
    low: p ? 0xe7b3cb : 0x4f9a5f,
    top: p ? 0xf9d3df : 0x86c46a,
  });
}

/** Far version of the prop trees placed with treeRing or inst: rows of [x, z, prop id]. Same place, size and colours as src/props/trees.js. */
const FAR_TREE = {
  tree_zelkova: [9, 4.6, 3.2, 0x45935c, 0x93cf6c],
  tree_ginkgo: [8.2, 2.9, 5.4, 0x6fa54c, 0xbfdf70],
  tree_sakura: [5.2, 4.2, 2.1, 0xeec4d4, 0xfdeaf0],
  tree_camphor: [8.9, 6.4, 4.3, 0x3d8a5e, 0x85c86c],
};
export function farTrees(mb, rows, y = 0, k = 1) {
  for (const [x, z, id] of rows) {
    if (id === 'tree_palm') {
      mb.use(0xb6a083, M.WOOD).cyl(x, y, z, 0.24, 8 * k, 3, { cap: false, r1: 0.14 });
      mb.use(0x6aae62, M.LEAVES).cyl(x + 0.5, y + 6.7 * k, z, 2.9 * k, 1.9 * k, 6, {
        r1: 0.4,
        cap: true,
        capBottom: true,
      });
      continue;
    }
    const [h, r, ry, low, top] = FAR_TREE[id];
    mb.use(0x8c7868, M.WOOD).cyl(x, y, z, 0.32, (h - ry * 0.7) * k, 3, { cap: false });
    lump(mb, x, y + h * k, z, r * k, ry * k, r * k, { seg: 7, rings: 4, low, top });
  }
}

// Stroke lettering: polylines on a 4 x 6 (Latin) or 10 x 10 (Chinese) grid, y up.
const F = {
  A: [
    [0, 0, 0, 4.5, 1, 6, 3, 6, 4, 4.5, 4, 0],
    [0, 2.6, 4, 2.6],
  ],
  B: [
    [0, 0, 0, 6, 3, 6, 4, 5, 4, 4, 3, 3.1, 0, 3.1],
    [3, 3.1, 4, 2.2, 4, 1, 3, 0, 0, 0],
  ],
  C: [[4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0, 3, 0, 4, 1]],
  D: [[0, 0, 0, 6, 2.8, 6, 4, 4.8, 4, 1.2, 2.8, 0, 0, 0]],
  E: [
    [4, 6, 0, 6, 0, 0, 4, 0],
    [0, 3, 3.2, 3],
  ],
  F: [
    [4, 6, 0, 6, 0, 0],
    [0, 3, 3.2, 3],
  ],
  G: [[4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0, 3, 0, 4, 1, 4, 2.8, 2.4, 2.8]],
  H: [
    [0, 0, 0, 6],
    [4, 0, 4, 6],
    [0, 3, 4, 3],
  ],
  I: [[2, 0, 2, 6]],
  J: [[4, 6, 4, 1, 3, 0, 1, 0, 0, 1]],
  K: [
    [0, 0, 0, 6],
    [4, 6, 0, 2.6],
    [1.3, 3.7, 4, 0],
  ],
  L: [[0, 6, 0, 0, 4, 0]],
  M: [[0, 0, 0, 6, 2, 3, 4, 6, 4, 0]],
  N: [[0, 0, 0, 6, 4, 0, 4, 6]],
  O: [[1, 0, 0, 1, 0, 5, 1, 6, 3, 6, 4, 5, 4, 1, 3, 0, 1, 0]],
  P: [[0, 0, 0, 6, 3, 6, 4, 5, 4, 3.6, 3, 2.7, 0, 2.7]],
  R: [
    [0, 0, 0, 6, 3, 6, 4, 5, 4, 3.8, 3, 2.9, 0, 2.9],
    [2.2, 2.9, 4, 0],
  ],
  S: [[4, 5, 3, 6, 1, 6, 0, 5, 0, 4, 1, 3.1, 3, 2.9, 4, 2, 4, 1, 3, 0, 1, 0, 0, 1]],
  T: [
    [0, 6, 4, 6],
    [2, 6, 2, 0],
  ],
  U: [[0, 6, 0, 1, 1, 0, 3, 0, 4, 1, 4, 6]],
  V: [[0, 6, 2, 0, 4, 6]],
  X: [
    [0, 0, 4, 6],
    [0, 6, 4, 0],
  ],
  Y: [
    [0, 6, 2, 3, 4, 6],
    [2, 3, 2, 0],
  ],
  2: [[0, 5, 1, 6, 3, 6, 4, 5, 4, 4, 0, 0, 4, 0]],
  4: [[3, 0, 3, 6, 0, 2, 4, 2]],
  5: [[4, 6, 0, 6, 0, 3.4, 3, 3.4, 4, 2.6, 4, 1, 3, 0, 1, 0, 0, 1]],
  6: [[4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0, 3, 0, 4, 1, 4, 2.4, 3, 3.3, 0, 3.3]],
  9: [[0, 1, 1, 0, 3, 0, 4, 1, 4, 5, 3, 6, 1, 6, 0, 5, 0, 3.6, 1, 2.7, 4, 2.7]],
  0: [[1, 0, 0, 1, 0, 5, 1, 6, 3, 6, 4, 5, 4, 1, 3, 0, 1, 0]],
  1: [[0.8, 5, 2, 6, 2, 0]],
  3: [
    [0, 5, 1, 6, 3, 6, 4, 5, 4, 4, 3, 3, 4, 2, 4, 1, 3, 0, 1, 0, 0, 1],
    [1.6, 3, 3, 3],
  ],
  7: [[0, 6, 4, 6, 1.6, 0]],
  8: [[1, 3, 0, 4, 0, 5, 1, 6, 3, 6, 4, 5, 4, 4, 3, 3, 1, 3, 0, 2, 0, 1, 1, 0, 3, 0, 4, 1, 4, 2, 3, 3]],
};
const K = {
  坂: [
    [0.5, 7, 4, 7],
    [2.2, 9.6, 2.2, 2.2],
    [0, 1.7, 4.3, 2.7],
    [4.8, 9.1, 9.5, 9.4],
    [5.2, 9.1, 5, 4, 3.9, 0],
    [5.1, 6.4, 8.8, 6.4, 7.6, 3, 4.8, 0],
    [5.9, 5, 9.8, 0],
  ],
  谷: [
    [3.8, 9.8, 1.2, 6.9],
    [6.2, 9.8, 9, 6.9],
    [5, 8, 3, 5, 0.2, 3.3],
    [5, 8, 7, 5, 9.8, 3.3],
    [2.8, 3.7, 7.2, 3.7, 7.2, 0.3, 2.8, 0.3, 2.8, 3.7],
  ],
  天: [
    [1.2, 8.8, 8.8, 8.8],
    [0.4, 5.5, 9.6, 5.5],
    [5, 8.8, 4.6, 4.5, 0.5, 0.2],
    [5.1, 5.3, 9.5, 0.2],
  ],
  空: [
    [5, 10, 5, 8.9],
    [0.8, 7, 0.8, 8.8, 9.2, 8.8, 9.2, 7],
    [3.8, 8, 1.6, 5.4],
    [6.2, 8, 6.2, 6.2, 8.6, 5.8],
    [2, 4.2, 8, 4.2],
    [5, 4.2, 5, 0.5],
    [0.6, 0.5, 9.4, 0.5],
  ],
  虹: [
    [0.5, 7.7, 4.3, 7.7, 4.3, 4.5, 0.5, 4.5, 0.5, 7.7],
    [2.4, 9.7, 2.4, 1.2],
    [0.2, 0.9, 4.2, 1.6],
    [3.6, 2.8, 4.6, 0.5],
    [5.4, 8.5, 9.4, 8.5],
    [7.4, 8.5, 7.4, 1],
    [5.2, 1, 9.8, 1],
  ],
  岛: [
    [5.2, 10, 4.4, 8.7],
    [2.2, 3.2, 2.2, 8.5, 7.8, 8.5, 7.8, 6.1, 6.6, 6.1],
    [4.6, 7.5, 5.4, 6.5],
    [2.2, 4.8, 9, 4.8, 9, 0.2, 7.8, 0.2],
    [4.6, 3.8, 4.6, 1],
    [1.6, 3, 1.6, 1, 7.4, 1, 7.4, 3],
  ],
  机: [
    [0.3, 7.1, 4.6, 7.1],
    [2.5, 9.8, 2.5, 0],
    [2.5, 6.8, 0.3, 2.9],
    [2.6, 5.8, 4.2, 4.2],
    [5.9, 9, 5.9, 4, 4.8, 0.2],
    [5.9, 9, 8.4, 9, 8.4, 0.8, 9.8, 0.8, 9.8, 2.6],
  ],
  神: [
    [2, 9.9, 2.8, 8.9],
    [0.5, 7.7, 4, 7.7, 0.3, 3.7],
    [2.3, 5.4, 2.3, 0],
    [2.8, 5, 4.1, 3.8],
    [5, 8.1, 9.4, 8.1, 9.4, 3.1, 5, 3.1, 5, 8.1],
    [5, 5.6, 9.4, 5.6],
    [7.2, 9.9, 7.2, 0],
  ],
};
/** Raised letters on the local plane z = 0, facing +z, centred on x, base line at y. vertical stacks the characters downwards from y + n*h. */
export function letters(
  mb,
  str,
  x,
  y,
  z,
  h,
  { t = h * 0.17, depth = 0.12, hex = COL.white, mat = M.PLAIN, p0 = 0, vertical = false, gap = 0.22 } = {},
) {
  const ch = [...str],
    wid = (c) => (K[c] ? h : c === ' ' ? h * 0.4 : ((h * 4) / 6) * 0.92),
    step = h * gap;
  let X = x - (vertical ? h / 2 : (ch.reduce((s, c) => s + wid(c), 0) + step * (ch.length - 1)) / 2),
    Y = y + (vertical ? (ch.length - 1) * h * 1.16 : 0);
  for (const c of ch) {
    const cj = K[c],
      G = cj || F[c] || [],
      sx = cj ? h / 10 : wid(c) / 4,
      sy = cj ? h / 10 : h / 6;
    for (const p of G)
      for (let i = 0; i < p.length - 2; i += 2) {
        const x0 = X + p[i] * sx,
          y0 = Y + p[i + 1] * sy,
          x1 = X + p[i + 2] * sx,
          y1 = Y + p[i + 3] * sy,
          l = hypot(x1 - x0, y1 - y0),
          ux = (((x1 - x0) / l) * t) / 2,
          uy = (((y1 - y0) / l) * t) / 2,
          n = p.length;
        const joint = (a, b, c) => {
            const d0 = [(p[b] - p[a]) * sx, (p[b + 1] - p[a + 1]) * sy],
              d1 = [(p[c] - p[b]) * sx, (p[c + 1] - p[b + 1]) * sy],
              k = min(1, max(-1, (d0[0] * d1[0] + d0[1] * d1[1]) / (hypot(...d0) * hypot(...d1))));
            return min(1, Math.tan(Math.acos(k) / 2));
          },
          ring = p[0] === p[n - 2] && p[1] === p[n - 1]; // mitred corners, square ends
        const e0 = i ? joint(i - 2, i, i + 2) : ring ? joint(n - 4, 0, 2) : 0.6,
          e1 = i + 4 < n ? joint(i, i + 2, i + 4) : ring ? joint(i, 0, 2) : 0.6;
        const q = [
          [x0 - ux * e0 + uy, y0 - uy * e0 - ux],
          [x1 + ux * e1 + uy, y1 + uy * e1 - ux],
          [x1 + ux * e1 - uy, y1 + uy * e1 + ux],
          [x0 - ux * e0 - uy, y0 - uy * e0 + ux],
        ];
        mb.use(hex, mat, p0).quad(...q.map(([a, b]) => [a, b, z + depth]));
        if (mat !== M.PLAIN) mb.use(0xe6e4de);
        for (let k = 0; k < 4; k++) {
          const a = q[k],
            b = q[(k + 1) % 4];
          mb.quad([a[0], a[1], z], [b[0], b[1], z], [b[0], b[1], z + depth], [a[0], a[1], z + depth]);
        }
      }
    if (vertical) Y -= h * 1.16;
    else X += wid(c) + step;
  }
  return mb;
}
/** Row of glass doors facing +z in the local frame, frame depth 0.3 in front of the wall plane z. */
export function doors(mb, x, y, z, n, w = 1.1, h = 2.5, hex = COL.steel) {
  const W = n * w;
  mb.use(0xfff0cc, M.EMISSIVE, 50).box(
    x - W / 2 + 0.1,
    y + h + 0.03,
    z + 0.22,
    x + W / 2 - 0.1,
    y + h + 0.12,
    z + 0.25,
    'xXyYZ',
  );
  mb.use(hex, M.PLAIN)
    .box(x - W / 2 - 0.15, y, z, x - W / 2, y + h + 0.15, z + 0.22, 'xXZY')
    .box(x + W / 2, y, z, x + W / 2 + 0.15, y + h + 0.15, z + 0.22, 'xXZY')
    .box(x - W / 2, y + h, z, x + W / 2, y + h + 0.15, z + 0.22, 'yYZ');
  mb.use(0x9cc7e4, M.GLASS).box(x - W / 2, y + 0.03, z, x + W / 2, y + h, z + 0.12, 'Z'); // one pane: gaps between leaves would alias from afar
  for (let i = 0; i < n; i++) {
    const X = x - W / 2 + i * w;
    if (i && i % 2 === 0) mb.use(hex, M.PLAIN).box(X - 0.06, y, z + 0.12, X + 0.06, y + h, z + 0.18, 'xXZ');
    mb.use(COL.frame).box(
      X + (i % 2 ? 0.1 : w - 0.15),
      y + 0.8,
      z + 0.12,
      X + (i % 2 ? 0.15 : w - 0.1),
      y + 1.5,
      z + 0.18,
      'xXyYZ',
    );
  }
}
/** Shop fronts along local x at wall plane z: awnings, boards, blade signs, planters. The glass wall itself is a facade pattern. */
export function shopRow(mb, x0, x1, z, rng, { y = 0, h = 4.6, w = 5, awn = true, lod = 0 } = {}) {
  const n = max(1, round((x1 - x0) / w)),
    s = (x1 - x0) / n;
  glowSpill(mb, x0 - 1, x1 + 1, z + 0.3, 4.5, 0xffdca8, 0.42, y);
  for (let i = 0; i < n; i++) {
    const a = x0 + i * s,
      c = a + s / 2,
      hex = rng.pick([COL.coral, 0xf6f0e2, COL.blue, 0x6fbf9a, 0xf2c45a, 0x8a6bc0]),
      k = rng.i(0, 127);
    mb.use(0xe9e6df).box(a - 0.14, y, z, a + 0.14, y + h, z + 0.3, 'xXZY');
    mb.use(COL.frame).box(a + 0.2, y + h - 1.25, z, a + s - 0.2, y + h - 0.1, z + 0.16, 'xXyYZ');
    mb.sign('h', k, c, y + h - 0.675, z + 0.2, min(s - 0.6, 4.2), 1.0);
    if (lod) continue;
    if (awn && rng.chance(0.6)) {
      mb.use(hex);
      const Y = y + h - 1.5;
      mb.quad(
        [a + 0.4, Y - 0.55, z + 1.4],
        [a + s - 0.4, Y - 0.55, z + 1.4],
        [a + s - 0.4, Y, z + 0.02],
        [a + 0.4, Y, z + 0.02],
      );
      mb.use(0xfff8ee).quad(
        [a + 0.4, Y - 0.04, z + 0.02],
        [a + s - 0.4, Y - 0.04, z + 0.02],
        [a + s - 0.4, Y - 0.59, z + 1.4],
        [a + 0.4, Y - 0.59, z + 1.4],
      );
      mb.use(hex).box(a + 0.4, Y - 0.85, z + 1.4, a + s - 0.4, Y - 0.55, z + 1.44, 'xXyZz');
    }
    doors(
      mb,
      c + (rng.chance(0.5) ? 1 : -1) * s * 0.18,
      y,
      z,
      2,
      0.95,
      2.3,
      rng.pick([COL.steel, COL.frame, COL.wood]),
    );
    if (rng.chance(0.5)) planter(mb, c - s * 0.3, y, z + 0.75, 1.2, rng, 0, 0.45, 0.4);
    if (rng.chance(0.4)) mb.bladeSign('s', rng.i(0, 31), a + 0.35, y + h + 0.9, z + 0.75, 0.9, 0.9, 0.16);
  }
}
export { shrub, planter };

// ================================================================================================ the crossing
const EDGE = 19,
  END = 59.9; // corner lots reach from the road corridor to the pad edge
const lotPoly = () => {
  const p = [
    [29, EDGE],
    [END, EDGE],
    [END, END],
    [EDGE, END],
    [EDGE, 29],
  ];
  for (let i = 1; i < 8; i++) {
    const a = PI - (i / 8) * (PI / 2);
    p.push([29 + cos(a) * 10, 29 - sin(a) * 10]);
  }
  return p;
}; // round kerb towards the junction
const IN = (5 * PI) / 4; // yaw looking from a corner lot at the middle of the crossing

/** Outlines of the four corner lots as [x, z] in pad coordinates. No street, ordinary lot or river may reach into them. */
export const cornerLots = () =>
  [0, 1, 2, 3].map((k) => {
    const c = round(cos((k * PI) / 2)),
      s = round(sin((k * PI) / 2));
    return lotPoly().map(([x, z]) => [x * c + z * s, z * c - x * s]);
  });
function corner(mb, k, fn) {
  mb.push().rotateY((k * PI) / 2);
  fn();
  mb.pop();
}
function ground(mb, hex, lod, step, hexB, dark, patterns = []) {
  const p = lotPoly();
  mb.use(COL.grey, M.CONCRETE).prism(p, -2, 0, { top: false });
  if (lod) {
    mb.use(hex, M.PAVING).poly(p, 0);
    return;
  }
  const inner = p.map(([x, z]) => [41 + (x - 41) * 0.975, 41 + (z - 41) * 0.975]); // darker kerb band following the road edge
  mosaic(
    mb,
    p,
    0,
    step,
    hex,
    hexB,
    dark,
    [
      ...p.map((a, i) => {
        const j = (i + 1) % p.length;
        return [[a, p[j], inner[j], inner[i]], 0xb9b4aa];
      }),
      ...patterns,
    ],
    { ox: 19, oz: 19 },
  );
}

/** Sitting fox, about 1.7 m, looking along +z. */
function fox(mb, hex = 0xc98a52) {
  const S = 14;
  mb.use(hex, M.PLAIN);
  limb(
    mb,
    [
      [0, 0.02, -0.42, 0.02],
      [0, 0.06, -0.4, 0.3],
      [0, 0.26, -0.3, 0.4],
      [0, 0.55, -0.14, 0.36, 0.95],
      [0, 0.82, 0.02, 0.29, 0.95],
      [0, 1.02, 0.1, 0.2, 0.95],
      [0, 1.2, 0.14, 0.15],
      [0, 1.3, 0.16, 0.03],
    ],
    S,
  ); // body
  for (const s of [-1, 1]) {
    limb(
      mb,
      [
        [s * 0.15, 0.78, 0.2, 0.03],
        [s * 0.15, 0.68, 0.22, 0.11],
        [s * 0.145, 0.35, 0.27, 0.075],
        [s * 0.14, 0.1, 0.29, 0.07],
        [s * 0.14, 0.05, 0.31, 0.08],
        [s * 0.14, 0.05, 0.42, 0.065],
        [s * 0.14, 0.04, 0.47, 0.01],
      ],
      9,
    ); // front legs
    limb(
      mb,
      [
        [s * 0.3, 0.5, -0.32, 0.03],
        [s * 0.32, 0.38, -0.22, 0.18, 0.7],
        [s * 0.33, 0.2, -0.06, 0.17, 0.7],
        [s * 0.31, 0.08, 0.08, 0.09],
        [s * 0.3, 0.05, 0.22, 0.07],
        [s * 0.3, 0.04, 0.28, 0.01],
      ],
      9,
    ); // haunches
    limb(
      mb,
      [
        [s * 0.13, 1.5, 0.12, 0.085, 1.0],
        [s * 0.155, 1.6, 0.11, 0.07, 0.8],
        [s * 0.18, 1.73, 0.09, 0.035, 0.7],
        [s * 0.19, 1.8, 0.08, 0.004],
      ],
      7,
    ); // ears
  }
  limb(
    mb,
    [
      [0, 1.4, -0.06, 0.02],
      [0, 1.42, -0.01, 0.15],
      [0, 1.42, 0.12, 0.205, 1.08],
      [0, 1.38, 0.26, 0.16, 1.05],
      [0, 1.33, 0.36, 0.09],
      [0, 1.31, 0.5, 0.055],
      [0, 1.31, 0.56, 0.01],
    ],
    S,
  ); // head and muzzle
  mb.use(0x4a4654)
    .sphere(0, 1.33, 0.56, 0.035, 7, 5)
    .sphere(-0.1, 1.45, 0.29, 0.028, 6, 4)
    .sphere(0.1, 1.45, 0.29, 0.028, 6, 4);
  mb.use(hex);
  limb(
    mb,
    [
      [0.02, 0.12, -0.66, 0.03],
      [0.2, 0.12, -0.68, 0.13],
      [0.45, 0.13, -0.5, 0.17],
      [0.6, 0.13, -0.18, 0.17],
      [0.6, 0.14, 0.12, 0.14],
      [0.52, 0.15, 0.32, 0.08],
    ],
    10,
  );
  mb.use(0xf0d9b4);
  limb(
    mb,
    [
      [0.55, 0.15, 0.24, 0.112],
      [0.48, 0.155, 0.38, 0.08],
      [0.4, 0.16, 0.48, 0.01],
    ],
    10,
  ); // tail with a pale tip
  mb.use(COL.coral);
  limb(
    mb,
    [
      [0, 1.1, 0.105, 0.195],
      [0, 1.17, 0.13, 0.185],
    ],
    S,
  );
  mb.beam([0.06, 1.1, 0.3], [0.1, 0.86, 0.34], 0.1, 0.03); // scarf, always repaired by the neighbours
}

/** Retired green tram, 11.6 m along local x, used as the tourist information. */
function tram(mb, rng, lod) {
  const L = 5.8,
    W = 1.22,
    green = 0x5faa62,
    cream = 0xf3ead0,
    belt = 0.95;
  const plan = (o, y) => {
    const p = [],
      w = W + o;
    for (const [sx, a0] of [
      [1, -PI / 2],
      [-1, PI / 2],
    ])
      for (let i = 0; i <= 6; i++) {
        const a = a0 + (i / 6) * PI;
        p.push([sx * (L - 0.9) + cos(a) * (0.9 + o), y, -sin(a) * w]);
      }
    return p;
  };
  if (lod) {
    mb.use(green);
    loft(mb, [plan(0, 0), plan(0, 1.75)], { cap0: false, cap1: false });
    mb.use(cream);
    loft(mb, [plan(0, 1.75), plan(0, 2.72)], { cap0: false, cap1: false });
    mb.use(green);
    loft(mb, [plan(0, 2.72), plan(-0.5, 3.2)], { cap0: false });
    return;
  }
  mb.use(0x9a8f84, M.GRAVEL).box(-7.6, 0, -1.7, 7.6, 0.12, 1.7, 'xXYzZ');
  mb.use(0x8a6e58, M.WOOD);
  for (let i = 0; i < 17; i++) mb.cbox(-7.2 + i * 0.9, 0.12, 0, 0.24, 0.08, 2.4);
  mb.use(0xa8b0b8);
  for (const z of [-0.72, 0.72]) mb.box(-7.5, 0.2, z - 0.05, 7.5, 0.34, z + 0.05);
  mb.use(COL.dark);
  for (const x of [-3.3, 3.3]) {
    mb.box(x - 1.3, 0.5, -0.95, x + 1.3, 0.86, 0.95);
    for (const dx of [-0.75, 0.75])
      for (const s of [-1, 1]) {
        mb.push()
          .translate(x + dx, 0.7, s * 0.72)
          .rotateX(PI / 2);
        mb.use(0x7d8896).cyl(0, -0.07, 0, 0.36, 0.14, 14, { capBottom: true });
        mb.pop();
        mb.use(COL.dark);
      }
  }
  mb.setSeed(31).use(green);
  loft(mb, [plan(-0.03, 0.72), plan(0, 0.8), plan(0, 0.8 + belt)], { cap1: false });
  mb.setSeed(77).use(cream);
  loft(mb, [plan(0, 0.8 + belt), plan(0, 2.72)], { cap0: false, cap1: false });
  mb.setSeed(31).use(green);
  loft(mb, [plan(0.05, 2.72), plan(0.05, 2.86), plan(-0.25, 3.12), plan(-0.7, 3.24)], { cap1: true });
  mb.use(0xe8c84a);
  ringSlab(
    mb,
    plan(0.03, 0).map((q) => [q[0], q[2]]),
    plan(0, 0).map((q) => [q[0], q[2]]),
    1.62,
    1.7,
    'otb',
  );
  const win = (x0, x1, y0, y1, s, hex = 0xb4d8ea) => {
    mb.use(COL.white);
    const z = s * (W + 0.02),
      f = s > 0 ? 'xXyYZ' : 'xXyYz';
    mb.box(x0, y0, s * W, x1, y1, z + s * 0.03, f);
    mb.use(hex, M.EMISSIVE).box(
      x0 + 0.06,
      y0 + 0.06,
      z + s * 0.03,
      x1 - 0.06,
      y1 - 0.06,
      z + s * 0.05,
      s > 0 ? 'Z' : 'z',
    );
  };
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) win(-3.15 + i * 0.92, -3.15 + i * 0.92 + 0.78, 1.8, 2.6, s);
    for (const x of [-4.3, 3.55]) {
      win(x, x + 0.75, 0.86, 2.62, s, 0xa9d3e8);
    }
  }
  for (const e of [-1, 1])
    at(mb, e * (L - 0.02), 0, 0, (e * PI) / 2, () => {
      for (const x of [-0.42, 0.42]) {
        mb.use(COL.white).cbox(x, 1.78, 0.02, 0.7, 0.86, 0.06, 'xXyYZ');
        mb.use(0xb4d8ea, M.EMISSIVE).cbox(x, 1.83, 0.08, 0.6, 0.76, 0.02, 'Z');
      }
      mb.use(cream).cbox(0, 1.36, -0.05, 0.4, 0.34, 0.16);
      mb.push()
        .translate(0, 1.53, 0.1)
        .rotateX(PI / 2);
      mb.use(0xfff3c8, M.EMISSIVE, 50).cyl(0, 0, 0, 0.14, 0.06, 12);
      mb.pop();
      mb.use(COL.frame).cbox(0, 0.62, -0.1, 1.9, 0.14, 0.34, 'xXyYZ');
      mb.use(0x2f4a78).cbox(0, 2.74, -0.1, 1.3, 0.3, 0.16, 'xXyYZ');
      letters(mb, 'SAKAYA', 0, 2.82, 0.06, 0.14, { depth: 0.02, hex: 0xffffff });
    });
  mb.use(0xcfd6da).cbox(0, 3.24, 0, 3.4, 0.16, 0.8);
  for (const x of [-4, 4]) mb.cbox(x, 3.24, 0, 0.7, 0.2, 0.7);
  mb.use(COL.frame);
  mb.beam([-0.6, 3.4, 0], [0.7, 4.0, 0], 0.07)
    .beam([0.7, 4.0, 0], [-0.3, 4.6, 0], 0.07)
    .beam([-0.3, 4.62, -0.9], [-0.3, 4.62, 0.9], 0.08);
  at(mb, 3.92, 0, W + 0.1, 0, () => stairs(mb.translate(0, 0, 1.0), 1.3, 3, 0.26, 0.32, COL.wood, M.WOOD)); // boarding step
  void rng;
}

/** Two-storey police box with a round corner and the red lamp. */
function koban(mb, lod) {
  const p = rrect(-3.4, -2.6, 3.4, 2.6, [2.2, 0.3, 0.3, 0.3], 5),
    q = rrect(-3.7, -2.9, 3.7, 2.9, [2.5, 0.3, 0.3, 0.3], 5);
  mb.use(COL.cream, M.TILE_SMALL).prism(p, 0, 6.4, { top: false });
  mb.use(0x5f6f88, M.PLAIN);
  ringSlab(
    mb,
    q,
    p.map(([x, z]) => [x * 0.5, z * 0.5]),
    6.4,
    6.8,
    'otb',
  );
  mb.poly(
    p.map(([x, z]) => [x * 0.5, z * 0.5]),
    6.8,
  );
  mb.use(0x3a5f9e);
  ringSlab(mb, q, p, 3.0, 3.5, 'otb');
  if (lod) return;
  doors(mb, -0.6, 0, 2.6, 2, 1.0, 2.3);
  mb.use(COL.white).box(-3.1, 0.9, 2.6, -1.9, 2.3, 2.66, 'xXyYZ');
  mb.use(0xb9dcea, M.EMISSIVE).box(-3.0, 1.0, 2.66, -2.0, 2.2, 2.68, 'Z');
  mb.use(0xfff6e0, M.EMISSIVE, 60).cbox(-0.6, 2.94, 2.75, 1.8, 0.05, 0.12, 'xXyzZ');
  letters(mb, 'KOBAN', -0.9, 3.08, 2.9, 0.34, { hex: 0xffffff, depth: 0.04 });
  for (const x of [-2.6, -0.9]) {
    mb.use(COL.white).box(x, 4.3, 2.6, x + 1.2, 5.6, 2.66, 'xXyYZ');
    mb.use(0xc4e2ec, M.EMISSIVE).box(x + 0.08, 4.38, 2.66, x + 1.12, 5.52, 2.68, 'Z');
  }
  mb.use(COL.steel).cyl(0.75, 2.6, 2.78, 0.05, 0.4, 6);
  mb.use(0xff4b3e, M.EMISSIVE, 140).sphere(1.0, 2.72, 2.95, 0.17, 10, 6);
  mb.use(COL.white).box(3.4, 0.9, -1.8, 3.5, 2.2, 0, 'XyYzZ');
  mb.use(0xf2ead6).box(3.5, 1.0, -1.7, 3.52, 2.1, -0.95, 'X').box(3.5, 1.0, -0.85, 3.52, 2.1, -0.1, 'X');
  roofUnit(mb, -1.4, 6.8, -1, 1.6, 0.9, 0.9);
  mast(mb, 2.2, 6.8, -1.8, 4, false);
}

/** Covered entrance of the underground station: the flight disappears behind the flood step. */
function subway(mb, rng, lod) {
  if (lod) {
    mb.use(COL.glass, M.GLASS).cbox(0, 0, 0, 3.6, 3.2, 8);
    return;
  }
  const w = 1.8,
    h = 3;
  mb.use(COL.stone, M.STONE)
    .box(-w - 0.15, 0, -4.2, -w + 0.15, 0.95, 4, 'xXYZz')
    .box(w - 0.15, 0, -4.2, w + 0.15, 0.95, 4, 'xXYZz')
    .box(-w + 0.15, 0, -4.2, w - 0.15, 0.95, -3.9, 'YZz');
  mb.use(0xcfcac0, M.PAVING)
    .box(-w + 0.15, 0, 2.7, w - 0.15, 0.17, 3.6, 'YZ')
    .box(-w + 0.15, 0, -1.2, w - 0.15, 0.34, 2.7, 'YZ');
  // lift lobby behind the flood step
  mb.use(0xe9e3d6, M.TILE_SMALL).box(-w + 0.15, 0.34, -1.5, w - 0.15, h - 0.19, -1.2, 'Z');
  for (const x of [-0.78, 0.78]) {
    mb.use(COL.steel).box(x - 0.62, 0.34, -1.2, x + 0.62, 2.52, -1.1, 'xXYZ');
    for (const k of [-1, 1])
      mb.use(0xb9d6e4, M.EMISSIVE).box(x + k * 0.27 - 0.24, 0.4, -1.1, x + k * 0.27 + 0.24, 2.42, -1.07, 'xXYZ');
    mb.use(0xff8a5c, M.EMISSIVE, 90).cbox(x, 2.6, -1.18, 0.3, 0.09, 0.05, 'xXyYZ');
  }
  mb.use(COL.blue).cbox(0, 1.3, -1.18, 0.16, 0.34, 0.06, 'xXyYZ');
  mb.use(0xf1b13b)
    .box(-0.04, 1.2, 0.4, 0.04, 1.27, 3.4, 'xXyYzZ')
    .box(-0.04, 0.05, 3.32, 0.04, 1.2, 3.4, 'xXzZ')
    .box(-0.04, 0.34, 0.4, 0.04, 1.2, 0.48, 'xXzZ');
  mb.use(COL.glass, M.GLASS);
  for (const s of [-1, 1]) mb.beam([s * w, 1.88, -4.05], [s * w, 1.88, 3.9], 0.05, 1.8, true);
  mb.box(-w + 0.06, 0.96, -4.03, w - 0.06, 2.77, -3.99, 'zZ');
  mb.use(COL.white);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) mb.cbox(s * w, 0.95, -4 + i * 1.97, 0.12, 1.86, 0.12, 'xXzZ');
  mb.box(-w - 0.4, 2.81, -4.5, w + 0.4, 3.02, 4.6, 'xXyYzZ');
  mb.use(0xf1b13b).box(-w - 0.4, 3.02, 4.2, w + 0.4, 3.62, 4.5, 'xXYzZ');
  letters(mb, 'METRO', -0.35, 3.14, 4.5, 0.36, { hex: 0x3a4d74, depth: 0.03 });
  mb.use(0x3a4d74);
  mb.push()
    .translate(1.55, 3.32, 4.5)
    .rotateX(PI / 2);
  mb.cyl(0, 0, 0, 0.21, 0.03, 16);
  mb.pop();
  letters(mb, '2', 1.55, 3.2, 4.53, 0.24, { hex: 0xffffff, depth: 0.02 });
  mb.use(0xfff4d6, M.EMISSIVE, 60);
  for (const s of [-1, 1]) mb.box(s * 1.1 - 0.09, 2.75, -3.6, s * 1.1 + 0.09, 2.81, 3.8, 'xXyzZ');
  mb.use(0xfff4d6, M.EMISSIVE, 60).box(-w - 0.1, 3.0, 4.5, w + 0.1, 3.05, 4.54, 'xXyYZ');
  mb.use(COL.steel).cyl(w + 1.1, 0, 3.8, 0.07, 3.6, 7);
  mb.use(0xf1b13b);
  mb.push()
    .translate(w + 1.1, 4.0, 3.75)
    .rotateX(PI / 2);
  mb.cyl(0, 0, 0, 0.55, 0.14, 18, { capBottom: true });
  mb.pop();
  letters(mb, 'S', w + 1.1, 3.75, 3.89, 0.5, { hex: 0xffffff, depth: 0.03 });
  void rng;
}
function clockPost(mb, x, z) {
  mb.use(COL.dark).cyl(x, 0, z, 0.22, 0.6, 10).cyl(x, 0.6, z, 0.08, 3.9, 8);
  mb.use(0x3f6f62).cbox(x, 4.5, z, 1.1, 1.1, 0.36, 'xXyYzZ');
  for (const s of [1, -1])
    at(mb, x, 5.05, z, s > 0 ? 0 : PI, () => {
      mb.push()
        .translate(0, 0, 0.18)
        .rotateX(PI / 2);
      mb.use(0xfdf8ea, M.EMISSIVE, 40).cyl(0, 0, 0, 0.45, 0.04, 20);
      mb.pop();
      mb.use(COL.dark)
        .box(-0.025, -0.02, 0.25, 0.025, 0.36, 0.27, 'xXyYZ')
        .box(-0.02, -0.025, 0.28, 0.25, 0.025, 0.3, 'xXyYZ');
    });
}

const onLot = (x, z) =>
  x > EDGE + 1.6 && z > EDGE + 1.6 && x < END - 1 && z < END - 1 && (x > 29 || z > 29 || hypot(x - 29, z - 29) < 8.6);
function stationSquare(mb, lod, rng, out) {
  ground(mb, 0xe6ddcd, lod, 1.5, 0xdccfbb, (x, z) => onLot(x, z) && hypot(x - 34, z - 34) > 9.5, [
    ...ringPieces(9.4, 8.2, 40, 34, 34, 0xd3c4ae),
    ...ringPieces(6.6, 5.2, 40, 34, 34, 0xefc9b4), // paving rings and blue tiles around the statue
    ...Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * TAU,
        c = cos(a),
        q = sin(a);
      return [
        [
          [-0.35, -0.35],
          [0.35, -0.35],
          [0.35, 0.35],
          [-0.35, 0.35],
        ].map(([u, v]) => [34 + q * 7.4 + u * c + v * q, 34 + c * 7.4 - u * q + v * c]),
        COL.blue,
      ];
    }),
  ]);
  if (lod) {
    farTrees(mb, [
      [43.5, 47, 'tree_zelkova'],
      [36.5, 50, 'tree_sakura'],
      [52, 41, 'tree_zelkova'],
      [44, 33.5, 'tree_sakura'],
    ]);
    mb.use(COL.stone).cyl(33, 0, 33, 2.2, 1, 8);
    mb.use(0xc98a52).cyl(33, 1, 33, 0.7, 1.8, 6, { r1: 0.2 });
  } else {
    mb.use(0xb9b2a8, M.STONE).cyl(34, 0, 34, 2.5, 0.35, 24).cyl(34, 0.35, 34, 1.9, 0.3, 24);
    mb.use(0xcac3b8, M.STONE);
    at(mb, 34, 0.65, 34, IN, () => {
      loft(
        mb,
        [
          ringAt(rect(-1.05, -1.1, 1.05, 1.1), 0),
          ringAt(rect(-0.85, -0.95, 0.85, 0.95), 0.25),
          ringAt(rect(-0.8, -0.9, 0.8, 0.9), 1.15),
          ringAt(rect(-0.92, -1.02, 0.92, 1.02), 1.25),
          ringAt(rect(-0.92, -1.02, 0.92, 1.02), 1.4),
        ],
        { cap0: false },
      );
      mb.use(0x8f7a52).cbox(0, 0.5, 0.93, 1.0, 0.42, 0.05, 'xXyYZ');
      letters(mb, 'KOKO', 0, 0.62, 0.99, 0.2, { hex: 0xfff0c0, depth: 0.02 });
      mb.translate(0, 1.4, 0).scale(1.35);
      fox(mb);
    });
    for (let i = 0; i < 4; i++) {
      const a = IN + PI + (i - 1.5) * 0.62;
      at(mb, 34 + sin(a) * 5.9, 0, 34 + cos(a) * 5.9, a + PI, () => bench(mb, 0, 0, 0, 0, 2));
    }
    for (let i = 0; i < 4; i++) bollardLight(mb, 34 + cos((i / 4) * TAU) * 3.1, 0, 34 + sin((i / 4) * TAU) * 3.1);
    clockPost(mb, 26.5, 41);
    lamp(mb, 45, 0, 40, 6.5, COL.white, 2, 0.8);
    lamp(mb, 24, 0, 33.5, 5.5, COL.white, 1, -1);
    lamp(mb, 42, 0, 22.5, 5.5, COL.white, 1, PI);
    lamp(mb, 40, 0, 56, 5.5, COL.white, 2, 0);
    for (let i = 0; i < 7; i++) person(mb, 34 + rng.f(-7, 7), 0, 26 + rng.f(-1.5, 2.5), rng.f(0, 6), rng);
    for (let i = 0; i < 5; i++) person(mb, 28 + rng.f(-3, 2), 0, 38 + rng.f(-3, 6), rng.f(0, 6), rng);
  }
  at(mb, 50, 0, 27.2, 0, () => tram(mb, rng, lod));
  at(mb, 53.5, 0, 54.5, PI + 0.0, () => koban(mb, lod));
  at(mb, 25.5, 0, 52, PI, () => subway(mb, rng, lod));
  if (!lod) {
    treeRing(out, mb, 43.5, 0, 47, 2.3, rng, 'tree_zelkova');
    treeRing(out, mb, 36.5, 0, 50, 2.1, rng, 'tree_sakura');
    treeRing(out, mb, 52, 0, 41, 2.3, rng, 'tree_zelkova');
    treeRing(out, mb, 44, 0, 33.5, 1.8, rng, 'tree_sakura');
    for (let i = 0; i < 4; i++) {
      inst(out, mb, 'vending_machine', 47 + i * 1.15, 0, 57.6, PI, 1, i);
    }
    for (let i = 0; i < 9; i++) inst(out, mb, 'bicycle_parked', 32 + i * 0.62, 0, 57.4, PI, 1, i);
    inst(out, mb, 'postbox', 47.6, 0, 52, PI);
    inst(out, mb, 'bin', 40.5, 0, 38.5, 0);
    for (let i = 0; i < 5; i++) planter(mb, 46 + i * 3, 0, 20.4, 2.4, rng, 0, 0.7, 0.45, COL.stone);
    at(mb, 20.4, 0, 0, PI / 2, () => {
      for (let i = 0; i < 2; i++) planter(mb, -34.5 - i * 3.2, 0, 0, 2.4, rng, 0, 0.7, 0.45, COL.stone);
    });
    at(mb, 45.5, 0, 53.5, PI, () => {
      mb.use(COL.steel).cbox(-1.1, 0, 0, 0.1, 2.3, 0.1).cbox(1.1, 0, 0, 0.1, 2.3, 0.1);
      mb.use(COL.blue).cbox(0, 0.8, 0, 2.1, 1.4, 0.08, 'xXyYzZ');
      mb.use(0xf3efe0).cbox(0, 0.88, 0.05, 1.9, 1.1, 0.03, 'Z');
      mb.use(0xa6d27c).cbox(-0.4, 1.1, 0.08, 0.6, 0.5, 0.02, 'Z');
      mb.use(0xf2a07a).cbox(0.45, 1.0, 0.08, 0.5, 0.7, 0.02, 'Z');
    }); // area map
  } else
    for (const [x, z, s] of [
      [43.5, 47, 0],
      [36.5, 50, 1],
      [52, 41, 0],
      [44, 33.5, 1],
    ])
      gardenTree(mb, x, 0, z, 8, rng, 1, s ? 'sakura' : 'round');
}

/** Department store of three stacked, slightly shifted drums. */
function drumStore(mb, lod, rng) {
  ground(mb, 0xdfe0de, lod, 1.2, 0xced5d8, (x, z) => onLot(x, z) && hypot(x - 41, z - 41) > 16.6);
  const N = lod ? 20 : 48,
    X = 41,
    Z = 41;
  at(mb, X, 0, Z, IN, () => {
    const D = [
        [0, 0, 16.4, 0, 14.4, 0xf6f0e6],
        [1.7, 0.9, 15.6, 14.4, 28.8, 0xbfe0f4],
        [-1.3, 1.4, 13.8, 28.8, 43.2, 0xf6f0e6],
      ],
      fh = 4.8;
    D.forEach(([x, z, r, y0, y1, hex], k) => {
      mb.setSeed(40 + k * 60);
      const c = circle(r, N, x, z),
        f = round((y1 - y0) / fh),
        b = k ? 0 : 1;
      if (b) mb.prism(c, y0, y0 + fh, { top: false, sideMat: M.STORE_GLASS, bay: 2.2, floorH: fh, sideHex: 0xcfe4f0 });
      mb.prism(c, y0 + b * fh, y1, {
        top: false,
        sideMat: k === 1 ? M.CURTAIN_GRID : M.WIN_PUNCHED,
        bay: 2.1,
        floorH: fh,
        sideHex: hex,
      });
      mb.use(k === 2 ? 0xb5c0c8 : 0xd8c6a8, k === 2 ? M.ROOF_FLAT : M.WOOD).poly(circle(r, N, x, z), y1);
      if (k) mb.use(0xe8e4dc).poly(c, y0, false);
      if (lod) {
        mb.use(COL.white);
        ringSlab(mb, circle(r + 0.4, N, x, z), c, y1 - 0.5, y1 + 0.9, 'ot');
        return;
      }
      for (let i = b; i <= f; i++) {
        const y = y0 + i * fh,
          top = i === f;
        mb.use(COL.white, M.PLAIN);
        ringSlab(
          mb,
          circle(r + (top ? 0.55 : 0.3), N, x, z),
          circle(r - (top ? 0.25 : 0), N, x, z),
          y - 0.45,
          y + (top ? 0.5 : 0.35),
          top ? 'oitb' : 'otb',
        );
      }
      mb.use(k === 1 ? 0xeaf3f7 : 0xf2dcc6, M.PLAIN);
      for (let i = 0; i < N; i += k === 1 ? 1 : 2) {
        const a = (i / N) * TAU;
        at(mb, x, 0, z, a, () =>
          mb.box(-0.13, y0 + b * fh + 0.35, r - 0.12, 0.13, y1 - 0.45, r + (k === 1 ? 0.42 : 0.24), 'xXZ'),
        );
      }
      railing(
        mb,
        circle(r + 0.1, 30, x, z).map(([a, c2]) => [a, y1 + 0.5, c2]),
        { h: 0.75, glass: 0.55, post: 3.4, closed: true, hex: COL.white },
      );
    });
    if (lod) {
      mb.use(COL.coral).cbox(5, 43.2, -9, 6.4, 3.6, 4.4);
      for (const [a, c] of [
        [-10, 0],
        [-5.8, 1],
        [-1.6, 0],
        [2.6, 1],
        [6.8, 0],
      ])
        gardenTree(mb, a, 43.2, -4.5, 3.6, rng, 1, c ? 'sakura' : 'round');
      for (const a of [0.6, 1.3, 1.9]) gardenTree(mb, 1.7 + sin(a) * 14.4, 28.8, 0.9 + cos(a) * 14.4, 3.2, rng, 1);
      mb.use(COL.white);
      ringSlab(mb, circle(18.8, N), circle(16.42, N), 4.2, 5, 'otb');
    }
    // terraces left free by the shifted drums, roof cafe
    if (!lod) {
      for (let i = 0; i < 9; i++) {
        const a = 2.3 + i * 0.28;
        shrub(mb, sin(a) * 15.6, 14.45, cos(a) * 15.6, 0.5, rng);
      }
      for (let i = 0; i < 9; i++) {
        const a = 0.2 + i * 0.27;
        shrub(mb, 1.7 + sin(a) * 14.7, 28.85, 0.9 + cos(a) * 14.7, 0.5, rng);
      }
      for (const a of [0.6, 1.3, 1.9])
        gardenTree(mb, 1.7 + sin(a) * 14.4, 28.8, 0.9 + cos(a) * 14.4, 3.2, rng, 0, 'round');
      for (let i = 0; i < 8; i++)
        parasol(mb, -1.3 + rng.f(-7, 7), 43.2, 6.2 + rng.f(-3, 4), rng, [COL.coral, 0xfff2dc, COL.blue][i % 3]);
      for (let i = 0; i < 5; i++) gardenTree(mb, -10 + i * 4.2, 43.2, -4.5, 3.6, rng, 0, i % 2 ? 'sakura' : 'round');
      planter(mb, -1.5, 43.2, -5.5, 18, rng, 0, 1.4, 0.6);
      for (let i = 0; i < 6; i++) person(mb, -1.3 + rng.f(-10, 10), 43.2, 9.5 + rng.f(-1, 1), rng.f(0, 6), rng);
      mb.use(COL.cream).cbox(5, 43.2, -9, 6, 3.4, 4);
      mb.use(COL.coral).cbox(5, 46.6, -9, 6.6, 0.25, 4.6, 'xXyYzZ');
      roofUnit(mb, -4, 43.2, -9.2, 5, 2.4, 1.8);
    }
    // curved video band around the middle drum
    const r = 16.35,
      n = lod ? 6 : 20;
    mb.use(COL.dark);
    const A0 = -0.95,
      A1 = 0.62,
      P = (a, q = r) => [1.7 + sin(a) * q, 0.9 + cos(a) * q];
    for (let i = 0; i < n; i++) {
      const a = P(A0 + ((A1 - A0) * i) / n),
        b = P(A0 + ((A1 - A0) * (i + 1)) / n);
      screen(mb, a[0], a[1], b[0], b[1], 17.2, 26.2, i / n, (i + 1) / n);
    }
    if (!lod) {
      mb.use(COL.dark);
      const O = [],
        I = [];
      for (let i = 0; i <= n; i++) {
        O.push(P(A0 + ((A1 - A0) * i) / n, r + 0.12));
        I.push(P(A0 + ((A1 - A0) * i) / n, r - 0.7));
      }
      for (const [y0, y1] of [
        [16.7, 17.2],
        [26.2, 26.7],
      ])
        for (let i = 0; i < n; i++) {
          const [a, b, c, d] = [O[i], O[i + 1], I[i + 1], I[i]];
          mb.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]);
          mb.quad([a[0], y1, a[1]], [b[0], y1, b[1]], [c[0], y1, c[1]], [d[0], y1, d[1]]);
          mb.quad([d[0], y0, d[1]], [c[0], y0, c[1]], [b[0], y0, b[1]], [a[0], y0, a[1]]);
        }
      for (const a of [A0, A1]) {
        const p = P(a, r - 0.25);
        at(mb, p[0], 0, p[1], a, () => mb.cbox(0, 16.7, 0, 0.5, 10, 0.86, 'xXyYzZ'));
      }
    }
    // coral sign fin with the name of the quarter
    mb.setSeed(9);
    at(mb, -16.6, 0, 6.8, -0.55, () => {
      mb.use(COL.coral, M.METAL_PANEL).box(-2.6, 9.2, -1.2, 2.6, 41, 0, 'xXyYzZ');
      mb.use(COL.white);
      if (!lod) mb.box(-2.75, 41, -1.35, 2.75, 41.5, 0.15, 'xXyYzZ').box(-2.75, 8.8, -1.35, 2.75, 9.2, 0.15, 'xXyYzZ');
      letters(mb, '坂谷', 0, 30.4, 0, 4.0, {
        vertical: true,
        depth: lod ? 0.35 : 0.25,
        hex: 0xfffaf0,
        mat: M.EMISSIVE,
        p0: 90,
      });
      if (!lod)
        letters(mb, 'DRUM', 0, 14, 0, 2.2, {
          vertical: true,
          depth: 0.2,
          hex: 0xfffaf0,
          mat: M.EMISSIVE,
          p0: 90,
          t: 0.36,
        });
      mb.use(COL.steel);
      for (const y of [12, 22, 34]) mb.box(0.6, y, -4.4, 1.2, y + 0.5, -1.2, 'xXyY');
    });
    // service core behind
    mb.setSeed(200);
    mb.facadeBox(
      -5.2,
      -20.9,
      5.2,
      -14.6,
      0,
      49,
      { f: -1, b: M.WIN_SMALL, l: M.PLASTER, r: M.PLASTER },
      3,
      4.8,
      0xe3ddd0,
    );
    mb.use(0xe3ddd0, M.PLASTER).box(-5.2, 43.2, -20.9, 5.2, 49, -14.6, 'Z');
    mb.use(0xb5c0c8, M.ROOF_FLAT).box(-5.2, 0, -20.9, 5.2, 49, -14.6, 'Y');
    if (!lod) {
      mb.use(COL.white);
      ringSlab(mb, rect(-5.4, -21.1, 5.4, -14.4), rect(-4.9, -20.6, 4.9, -14.9), 49.02, 50.1, 'oitb');
      mast(mb, 3.6, 49, -18, 9);
      mb.use(0xe8ece9).cyl(-2, 49.6, -18, 1.5, 2.6, 14);
      for (const [a, b] of [
        [-3, -19],
        [-1, -19],
        [-3, -17],
        [-1, -17],
      ])
        mb.use(COL.frame).cbox(a, 49, b, 0.15, 0.6, 0.15);
      at(mb, 0, 0, -20.9, PI, () => {
        mb.use(0xb9c2c8, M.SHUTTER).box(-4.6, 0, 0, -1.2, 4, 0.06, 'xXYZ').box(-0.6, 0, 0, 2.8, 4, 0.06, 'xXYZ');
        mb.use(0x8fa0b0).box(3.4, 0, 0, 4.6, 2.2, 0.06, 'xXYZ');
      });
    }
    // entrance towards the crossing
    if (!lod) {
      mb.use(COL.white);
      const c0 = circle(19.2, 48),
        c1 = circle(16.42, 48);
      for (let i = 27; i < 45; i++) {
        const [a, b, c, d] = [c0[i], c0[i + 1], c1[i + 1], c1[i]];
        mb.quad([a[0], 4.35, a[1]], [b[0], 4.35, b[1]], [b[0], 4.75, b[1]], [a[0], 4.75, a[1]]);
        mb.quad([a[0], 4.75, a[1]], [b[0], 4.75, b[1]], [c[0], 4.75, c[1]], [d[0], 4.75, d[1]]);
        mb.quad([d[0], 4.35, d[1]], [c[0], 4.35, c[1]], [b[0], 4.35, b[1]], [a[0], 4.35, a[1]]);
      }
      for (const q of [27, 45]) {
        const a = c0[q],
          b = c1[q];
        q === 27
          ? mb.quad([b[0], 4.35, b[1]], [a[0], 4.35, a[1]], [a[0], 4.75, a[1]], [b[0], 4.75, b[1]])
          : mb.quad([a[0], 4.35, a[1]], [b[0], 4.35, b[1]], [b[0], 4.75, b[1]], [a[0], 4.75, a[1]]);
      }
      for (const a of [-0.9, -0.45, 0.45, 0.9]) {
        mb.use(COL.white).cyl(sin(a) * 18.6, 0, cos(a) * 18.6, 0.16, 4.35, 8, { cap: false });
      }
      for (const a of [-0.42, -0.14, 0.14, 0.42]) at(mb, 0, 0, 0, a, () => doors(mb, 0, 0, 16.36, 3, 1.1, 2.7));
      at(mb, 0, 0, 0, 0, () => {
        mb.use(COL.white, M.METAL_PANEL).box(-5.4, 4.75, 17.8, 5.4, 6.45, 18.05, 'xXYzZ');
        glowSpill(mb, -6, 6, 16.6, 6, 0xffdca8, 0.45);
        letters(mb, 'SAKAYA DRUM', 0, 5.05, 18.05, 1.1, { hex: COL.coral, mat: M.EMISSIVE, p0: 60, depth: 0.16 });
      });
      for (let i = 0; i < 10; i++) {
        const a = 0.98 + i * 0.44;
        if (a > 5.3) break;
        if (abs(a - PI) < 0.55) continue;
        at(mb, 0, 0, 0, a, () => {
          mb.sign('h', rng.i(0, 127), 0, 3.95, 16.75, 3.4, 0.85);
          mb.use(COL.frame).box(-1.8, 3.45, 16.2, 1.8, 4.45, 16.7, 'xXyYZ');
          if (i % 2) planter(mb, 0, 0, 17.6, 2.6, rng, 0, 0.7, 0.5);
        });
      }
    }
  });
  if (lod) return;
  for (const [x, z] of [
    [27, 27],
    [24, 36],
    [36, 24],
  ])
    lamp(mb, x, 0, z, 5.5, COL.white, 2, IN);
  for (let i = 0; i < 8; i++) person(mb, 28 + rng.f(-3, 3), 0, 28 + rng.f(-3, 3), rng.f(0, 6), rng);
}

/** Glass corner block with the giant screen. */
function screenHouse(mb, lod, rng, out) {
  ground(mb, 0xdcdfe2, lod, 1.2, 0xcdd3d9, (x, z) => onLot(x, z) && x + z < 57.6);
  const fh = 4.6,
    F2 = 8,
    H = fh * F2,
    P = [
      [37, 21.4],
      [58.4, 21.4],
      [58.4, 58.4],
      [21.4, 58.4],
      [21.4, 37],
    ],
    wall = 0xdcebf4;
  mb.setSeed(120);
  const side = (a, b, y0, y1, m, bay, f, hex) => mb.facade(b[0], b[1], a[0], a[1], y0, y1, m, bay, f, hex); // P runs clockwise from above, walls need the outside on the right
  for (let i = 0; i < 4; i++) {
    const back = i === 1 || i === 2;
    side(P[i], P[i + 1], 0, fh, back ? M.WIN_SMALL : M.STORE_GLASS, 3.2, fh, back ? 0xe6e2d8 : wall);
    side(P[i], P[i + 1], fh, H, back ? M.WIN_PUNCHED : M.CURTAIN_GRID, 3, fh, back ? 0xe6e2d8 : wall);
  }
  side(P[4], P[0], 0, fh * 2, M.STORE_GLASS, 3.2, fh, 0xe2f0f8);
  side(P[4], P[0], fh * 2, H, M.CURTAIN_BLUE, 2.8, fh, 0xb5d8f2);
  mb.use(0xb5c0c8, M.ROOF_FLAT).poly(P, H);
  const W = 11.03,
    front = (fn) => at(mb, 29.2, 0, 29.2, IN, fn); // local plane z = 0 is the front wall
  front(() => {
    const z = lod ? 0.5 : 0.62;
    mb.use(COL.white, M.METAL_PANEL).box(-9.4, 11, 0, 9.4, 34.6, z - 0.12, 'xXyYZ');
    screen(mb, -8.8, z, 8.8, z, 11.6, 34);
  });
  if (lod) {
    mb.use(0x6fb98a, M.COURT).box(44.5, H, 24.5, 57, H + 0.3, 42.5, 'xXYzZ');
    mb.use(COL.cream).cbox(42, H, 42, 6.4, 3.6, 5.4);
    mb.use(0xe4e8ea).cbox(50, H, 50, 7, 2.6, 3).cbox(41, H, 52, 5, 2.3, 2.6);
    mb.use(COL.coral).box(37.5, 3.2, 20.9, 58, 4.4, 21.4, 'xXyYz').box(20.9, 3.2, 37.5, 21.4, 4.4, 58, 'xyYzZ');
    mb.use(COL.white);
    for (const y of [H])
      loft(mb, [ringAt(P.slice().reverse(), y), ringAt(P.slice().reverse(), y + 1.1)], { cap0: false, cap1: false });
    front(() => {
      mb.use(COL.blue).box(-7, H + 1.4, -1.6, 7, H + 7.4, -1, 'xXyYzZ');
      letters(mb, '坂谷', 0, H + 2.2, -1, 4.4, { depth: 0.35, hex: 0xffffff, mat: M.EMISSIVE, p0: 90, gap: 0.3 });
    });
    return;
  }
  const off = (d) =>
    P.map((p, i) => {
      const a = P[(i + 4) % 5],
        b = P[(i + 1) % 5],
        n = (u, v) => {
          const l = hypot(v[0] - u[0], v[1] - u[1]);
          return [(v[1] - u[1]) / l, -(v[0] - u[0]) / l];
        },
        m = n(a, p),
        q = n(p, b),
        k = d / (1 + m[0] * q[0] + m[1] * q[1]);
      return [p[0] + (m[0] + q[0]) * k, p[1] + (m[1] + q[1]) * k];
    }).reverse();
  for (let i = 1; i < F2; i++) {
    mb.use(COL.white);
    ringSlab(mb, off(i === 1 ? 0.5 : 0.3), off(0), i * fh - 0.25, i * fh + 0.2, 'otb');
  }
  ringSlab(mb, off(0.45), off(-0.3), H - 0.3, H + 1.1, 'oitb');
  for (const [a, b] of [
    [
      [37, 21.4],
      [58.4, 21.4],
    ],
    [
      [21.4, 58.4],
      [21.4, 37],
    ],
  ]) {
    const n = 7,
      yaw = a[1] === b[1] ? PI : -PI / 2;
    for (let i = 1; i < n; i++)
      at(mb, a[0] + ((b[0] - a[0]) * i) / n, 0, a[1] + ((b[1] - a[1]) * i) / n, yaw, () =>
        mb.use(COL.white).box(-0.1, fh + 0.2, 0, 0.1, H - 0.3, 0.45, 'xXZ'),
      );
  }
  at(mb, 47.7, 0, 21.4, PI, () => {
    shopRow(mb, -10.4, 10, 0, rng, { h: fh - 0.3, w: 5.1 });
    mb.bladeSign('v', 12, 9.0, 21, 1.5, 2.2, 8.8, 0.35);
    mb.bladeSign('v', 33, 1.4, 15, 1.3, 1.8, 7.2, 0.35);
  });
  at(mb, 21.4, 0, 47.7, -PI / 2, () => {
    shopRow(mb, -10, 10.4, 0, rng, { h: fh - 0.3, w: 5.1 });
    mb.bladeSign('v', 51, -9.0, 21, 1.5, 2.2, 8.8, 0.35);
    mb.bladeSign('v', 70, 1.5, 15, 1.3, 1.8, 7.2, 0.35);
  });
  front(() => {
    // first floor cafe behind glass, looking down on the crossing
    mb.use(COL.frame);
    for (let i = -4; i <= 4; i++) mb.box(i * 2.6 - 0.06, 0.1, 0, i * 2.6 + 0.06, 9, 0.16, 'xXZ');
    mb.use(COL.white).box(-11.4, 4.1, 0.02, 11.4, 5.2, 1.9, 'xXyYZ');
    letters(mb, 'CAFE LOOKOUT', 0, 4.31, 1.9, 0.68, { hex: COL.coral, mat: M.EMISSIVE, p0: 60, depth: 0.08 });
    glowSpill(mb, -10, 10, 0.4, 5, 0xffdca8, 0.4);
    doors(mb, -2.2, 0, 0.16, 3);
    doors(mb, 2.2, 0, 0.16, 3);
    mb.use(COL.frame);
    for (const x of [-7.6, 7.6]) mb.box(x - 1.7, 0.7, 0.16, x + 1.7, 3.6, 0.3, 'xXyYZ');
    mb.sign('h', 40, -7.6, 3.1, 0.33, 3.0, 0.75);
    mb.sign('h', 81, 7.6, 3.1, 0.33, 3.0, 0.75);
    screen(mb, -9.1, 0.33, -6.1, 0.33, 0.9, 2.6);
    screen(mb, 6.1, 0.33, 9.1, 0.33, 0.9, 2.6);
    mb.use(COL.frame);
    for (const x of [-6, 0, 6]) mb.beam([x, H, -2.6], [x, H + 7, -1.7], 0.25).cbox(x, H, -1.7, 0.25, 7.4, 0.25);
    mb.use(COL.blue).box(-7, H + 1.4, -1.5, 7, H + 7.4, -1.1, 'xXyYzZ');
    letters(mb, '坂谷', 0, H + 2.2, -1.1, 4.4, { depth: 0.22, hex: 0xffffff, mat: M.EMISSIVE, p0: 90, gap: 0.3 });
  });
  roofUnit(mb, 50, H, 50, 7, 3, 2.2);
  roofUnit(mb, 41, H, 52, 5, 2.6, 2); // rooftop futsal court under a net
  mb.use(0x6fb98a, M.COURT).box(44.5, H, 24.5, 57, H + 0.1, 42.5, 'xXzZ');
  mosaic(
    mb,
    rect(44.5, 24.5, 57, 42.5),
    H + 0.1,
    3,
    0x6fb98a,
    0x79c293,
    undefined,
    [
      ...[
        [45.2, 25.2, 56.3, 25.32],
        [45.2, 41.7, 56.3, 41.82],
        [45.2, 25.32, 45.32, 41.7],
        [56.18, 25.32, 56.3, 41.7],
        [45.32, 33.4, 48.87, 33.52],
        [48.87, 33.4, 52.63, 33.52],
        [52.63, 33.4, 56.18, 33.52],
      ].map(([a, b, c, d]) => [rect(a, b, c, d), 0xf8f8f4, M.PLAIN]),
      ...ringPieces(2, 1.88, 12, 50.75, 33.46, 0xf8f8f4, M.PLAIN, 0.036, PI - 0.036),
      ...ringPieces(2, 1.88, 12, 50.75, 33.46, 0xf8f8f4, M.PLAIN, PI + 0.036, TAU - 0.036),
    ],
    { ox: 44.5, oz: 24.5, mat: M.COURT },
  );
  mb.use(COL.steel);
  for (const z of [24.6, 28.6, 32.6, 36.6, 40.6, 42.4])
    for (const x of [44.6, 56.9]) mb.cbox(x, H, z, 0.12, 4.2, 0.12, 'xXYzZ');
  for (const y of [1.4, 2.8, 4.1])
    for (const [a, b] of [
      [
        [44.6, 24.6],
        [56.9, 24.6],
      ],
      [
        [44.6, 42.4],
        [56.9, 42.4],
      ],
      [
        [44.6, 24.6],
        [44.6, 42.4],
      ],
      [
        [56.9, 24.6],
        [56.9, 42.4],
      ],
    ])
      mb.beam([a[0], H + y, a[1]], [b[0], H + y, b[1]], 0.07, 0.07);
  for (let i = 0; i < 6; i++) person(mb, 46.5 + (i % 3) * 4 + rng.f(-1, 1), H + 0.1, 28 + i * 2.2, rng.f(0, 6), rng);
  for (const z of [25.4, 41.6]) {
    mb.use(COL.coral);
    mb.cbox(49.3, H + 0.1, z, 0.12, 2, 0.12)
      .cbox(52.2, H + 0.1, z, 0.12, 2, 0.12)
      .box(49.24, H + 2.1, z - 0.06, 52.26, H + 2.22, z + 0.06, 'xXyYzZ');
  }
  mb.use(COL.cream, M.PLASTER).cbox(42, H, 42, 6, 3.4, 5);
  mb.use(COL.grey).cbox(42, H + 3.4, 42, 6.5, 0.25, 5.5, 'xXyYzZ');
  mast(mb, 55, H, 55, 12);
  for (let i = 0; i < 6; i++) person(mb, 27 + rng.f(-4, 3), 0, 27 + rng.f(-3, 4), rng.f(0, 6), rng);
  lamp(mb, 31.5, 0, 22.5, 5.5, COL.white, 2, IN);
  lamp(mb, 22.5, 0, 31.5, 5.5, COL.white, 2, IN);
  treeRing(out, mb, 25.6, 0, 25.6, 1.6, rng, null);
}

/** Pocket plaza with three slim media towers and a pavilion with a green roof. */
function mediaPlaza(mb, lod, rng, out) {
  ground(mb, 0xe3dccf, lod, 1.8, 0xd3cbbd, onLot);
  const T = [
    [29.5, 29.5, 30, 2.7, COL.white],
    [25.4, 40.5, 23, 2.2, COL.coral],
    [40.5, 25.4, 36, 2.4, COL.blue],
  ];
  T.forEach(([x, z, h, r, hex], k) =>
    at(mb, x, 0, z, IN, () => {
      // triangular shaft, two printed sides look at the crossing
      mb.setSeed(k * 70 + 11);
      const p = (q, y) =>
        ringAt(
          [
            [-q, 0.45 * q],
            [q, 0.45 * q],
            [0.12 * q, -1.1 * q],
            [-0.12 * q, -1.1 * q],
          ],
          y,
        );
      mb.use(COL.stone, M.STONE).cyl(0, 0, 0, r * 1.45, 0.5, lod ? 8 : 24);
      mb.use(COL.white, M.METAL_PANEL);
      loft(mb, [p(r, 0.5), p(r, h)], { cap0: false });
      const Z = 0.45 * r;
      // coloured louvres on the two sides that look away from the crossing
      const TINT = [
        [0x4fb7e8, 0x2f7fd6, 0x8fd6ee],
        [0xf0705a, 0xf6a04d, 0xf7c95c],
        [0x56c6b4, 0x3a8fdc, 0xa9dc7c],
      ][k];
      for (const s of [-1, 1])
        at(mb, s * 0.56 * r, 0, -0.325 * r, s * 2.087, () => {
          if (lod) {
            for (let i = 0; i < 6; i++) {
              const y = 5 + ((h - 7) * i) / 6;
              mb.use(TINT[(i + (s > 0 ? 1 : 0)) % 3]).box(
                -0.74 * r,
                y,
                0,
                0.74 * r,
                y + ((h - 7) / 6) * 0.72,
                0.15,
                'xXYyZ',
              );
            }
            return;
          }
          const m = Math.floor((h - 7) / 0.8);
          for (let i = 0; i < m; i++) {
            const y = 5 + i * 0.8,
              u = 0.5 + 0.5 * sin(i * 0.42 + k * 2 + s);
            mb.use(TINT[Math.floor(i / 4 + (s > 0 ? 1 : 0)) % 3]).box(
              -0.8 * r,
              y,
              0.02,
              (-0.3 + 1.1 * u) * r,
              y + 0.42,
              0.24,
              'xXYyZ',
            );
          }
        });
      if (lod) {
        screen(mb, -r * 0.9, Z + 0.3, r * 0.9, Z + 0.3, 5, h - 1.5);
        mb.use(hex);
        loft(mb, [p(r * 1.05, h), p(r * 1.05, h + 1.6)], { cap0: false });
        return;
      }
      mb.use(COL.dark).box(-r * 0.94, 4.6, Z, r * 0.94, h - 1.2, Z + 0.16, 'xXyYZ');
      screen(mb, -r * 0.88, Z + 0.2, r * 0.88, Z + 0.2, 5, h - 1.6);
      mb.use(hex);
      loft(mb, [p(r * 1.06, h), p(r * 1.06, h + 1.4)]);
      loft(mb, [p(r * 1.05, 3.6), p(r * 1.05, 4.2)]);
      letters(mb, ['SKY', 'SORA', 'NEO'][k], 0, 2.35, Z, 0.85, {
        mat: M.EMISSIVE,
        p0: 50,
        hex: k ? hex : COL.blue,
        depth: 0.1,
      });
      const R0 = r * 1.45,
        np = k === 0 ? 4 : 3;
      mb.use(0xfff0cc, M.EMISSIVE, 50);
      ringSlab(mb, circle(R0 + 0.03, 24), circle(R0 - 0.1, 24), 0.3, 0.4, 'otb');
      mb.use(COL.wood, M.WOOD);
      ringSlab(mb, circle(R0 + 0.1, 24), circle(R0 - 0.45, 24), 0.55, 0.63, 'oitb');
      for (let i = 0; i < np; i++) {
        const u = (i - (np - 1) / 2) * 1.14;
        mb.use(COL.frame).cbox(u, 0.85, Z + 0.03, 1.04, 1.24, 0.06, 'xXyYZ');
        mb.sign('s', (k * 7 + i * 3) % 32, u, 1.47, Z + 0.085, 0.94, 1.12);
      }
      mb.use(COL.grey)
        .box(-r * 0.985, 0.62, Z, r * 0.985, 0.7, Z + 0.05, 'xXyYZ')
        .box(-r * 0.985, 2.2, Z, r * 0.985, 2.26, Z + 0.05, 'xXyYZ');
      mb.use(hex, M.NEON)
        .cbox(-r - 0.02, 4.4, Z - 0.1, 0.12, h - 5.2, 0.12, 'xXyYzZ')
        .cbox(r + 0.02, 4.4, Z - 0.1, 0.12, h - 5.2, 0.12, 'xXyYzZ');
      for (let i = 0; i < 3; i++) {
        mb.use(COL.steel).cyl(-r * 0.6 + i * r * 0.6, h + 1.4, 0, 0.05, 1.2 + i * 0.5, 5);
      }
    }),
  );
  // pavilion: curved green roof you can sit on
  mb.setSeed(180);
  const X0 = 40,
    X1 = 58.6,
    Z0 = 40,
    Z1 = 58.6,
    n = lod ? 3 : 10;
  mb.use(COL.white);
  at(mb, 50.2, 0, 50.2, IN, () => {
    const w = 10.2,
      f = (t) => 1.2 + 6.2 * sin(min(1, t * 1.02) * PI * 0.62),
      D = 12,
      rows = Array.from({ length: n + 1 }, (_, i) => [8.6 - (D * i) / n, f(i / n)]),
      L = (a, b, y0) => [
        [-w, a, y0],
        [w, b, y0],
      ];
    void L;
    for (let i = 0; i < n; i++) {
      const [z1, y1] = rows[i],
        [z0, y0] = rows[i + 1],
        g = i < 2 ? COL.stone : 0x9ccf78;
      mb.use(g, i < 2 ? M.PAVING : M.GRASS).quad([-w, y1, z1], [w, y1, z1], [w, y0, z0], [-w, y0, z0]);
      mb.use(COL.white).quad([w, 0, z1], [w, 0, z0], [w, y0, z0], [w, y1, z1]);
      mb.quad([-w, 0, z0], [-w, 0, z1], [-w, y1, z1], [-w, y0, z0]);
    }
    mb.use(COL.white).box(-w, 0, 8.6 - D, w, f(0), 8.6, 'Z');
    mb.facade(w, 8.6 - D, -w, 8.6 - D, 0, f(1), M.STORE_GLASS, 3, 3.6, 0xcfe4f0);
    if (lod) return;
    for (const s of [-1, 1]) {
      mb.use(COL.white);
      for (let i = 0; i < n; i++)
        mb.beam([s * w, rows[i][1] + 0.08, rows[i][0]], [s * w, rows[i + 1][1] + 0.08, rows[i + 1][0]], 0.4, 0.34);
      at(mb, s * w, 0, 1.4, (s * PI) / 2, () => {
        mb.use(0x9cc7e4, M.GLASS).box(-3.6, 0.1, 0.04, 3.4, 3.0, 0.1, 'xXyYZ');
        mb.use(COL.frame);
        for (let i = 0; i <= 5; i++) mb.box(-3.6 + i * 1.4 - 0.05, 0, 0.1, -3.6 + i * 1.4 + 0.05, 3.1, 0.18, 'xXYZ');
        doors(mb, 0, 0, 0.18, 2);
        mb.sign('h', 60 + s, 0, 3.55, 0.16, 3.2, 0.8);
      });
    }
    for (let i = 0; i < 3; i++) {
      const z = 10.1 - i * 0.5,
        y = (i + 1) * 0.42;
      mb.use(COL.stone, M.STONE).box(-w + 0.4, 0, 8.6, w - 0.4, y, z, 'xXYZ');
      mb.use(COL.wood, M.WOOD);
      for (let k = 0; k < 4; k++)
        mb.box(-w + 1 + k * 4.8, y, z - 0.46, -w + 4.6 + k * 4.8, y + 0.06, z - 0.06, 'xXYzZ');
    } // seat steps
    for (let i = 0; i < 7; i++) {
      const t = rng.f(0.45, 0.85),
        x = rng.f(-8, 8);
      gardenTree(mb, x, f(t) - 0.1, 8.6 - D * t, rng.f(2.6, 4), rng, 0, rng.chance(0.4) ? 'sakura' : 'round');
    }
    for (let i = 0; i < 10; i++) {
      const t = rng.f(0.25, 0.9);
      shrub(mb, rng.f(-9, 9), f(t), 8.6 - D * t, 0.4, rng);
    }
    for (let i = 0; i < 6; i++) person(mb, rng.f(-8, 8), 0, 11 + rng.f(0, 3), rng.f(0, 6), rng);
    for (let i = 0; i < 5; i++) parasol(mb, -7 + i * 3.5, 0, 13.6, rng, [COL.coral, COL.blue, 0xf2c45a][i % 3]);
  });
  void X0;
  void X1;
  void Z0;
  void Z1;
  if (lod) {
    farTrees(mb, [
      [34, 53, 'tree_zelkova'],
      [53, 34, 'tree_zelkova'],
      [24.5, 52, 'tree_sakura'],
      [52, 24.5, 'tree_sakura'],
    ]);
    return;
  }
  treeRing(out, mb, 34, 0, 53, 2, rng, 'tree_zelkova');
  treeRing(out, mb, 53, 0, 34, 2, rng, 'tree_zelkova');
  treeRing(out, mb, 24.5, 0, 52, 1.8, rng, 'tree_sakura');
  treeRing(out, mb, 52, 0, 24.5, 1.8, rng, 'tree_sakura');
  for (const [x, z] of [
    [33, 40],
    [40, 33],
    [28, 55],
    [55, 28],
  ])
    lamp(mb, x, 0, z, 5.5, COL.white, 2, IN);
  for (const [x, z, a] of [
    [29, 47, 1],
    [47, 29, 0.6],
    [23, 34, -1.57],
    [34, 23, PI],
  ])
    bench(mb, x, 0, z, a, 2);
}

export default {
  build(mb, lod, rng, { out }) {
    solidBeams(mb);
    mb.light = lod ? null : out.mesh('glow');
    corner(mb, 1, () => stationSquare(mb, lod, rng.fork('square'), out)); // +x -z: towards the station
    corner(mb, 2, () => drumStore(mb, lod, rng.fork('drum')));
    corner(mb, 3, () => screenHouse(mb, lod, rng.fork('screen'), out));
    corner(mb, 0, () => mediaPlaza(mb, lod, rng.fork('media'), out));
  },
};
