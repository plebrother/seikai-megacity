// INDUSTRY: workshops, factories, plants, yards. Zone INDUSTRIAL, a few in PORT, the smallest workshops in POOR.
//
// How it works: each archetype has a plan(s) that lays out the lot on a Site `s` (lane, gate, front strip, main area) and registers halls, tanks, yards and machines.
// All decisions are taken in plan(), every part draws with a private stream, so lod 0, 1, 2 and far() always describe the same factory.
// Lot frame: the lane runs from the gate to the back along the side s.S (-1 left, 1 right). near = wall side towards the lane, away = the other one.
import { fitFar } from './farfit.js';
import { M, FAR } from '../../core/matids.js';
import { LAYER, BFLAG } from '../../core/constants.js';
import { Rng } from '../../core/rng.js';
import * as K from '../../core/buildkit.js';
import { mixHex } from '../../core/plantkit.js';
export const family = 'industrial';

const PI = Math.PI,
  TAU = PI * 2,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t;
const WALL = [0xf1eee6, 0xdde6ec, 0xd3e3df, 0xe9dcc6, 0xc7d8e4, 0xe6e4da, 0xcfdccf, 0xf0e2d2, 0xd9dfe4],
  ROOF = [0x7fa3c0, 0x6f9a94, 0xa9c4d8, 0xb9745e, 0x9fb4c4, 0x8fb59a, 0xcdd6dc, 0x8fa6c2];
const ACC = [0xe5522f, 0x2f7fc9, 0xf2b33c, 0x3f9a78, 0x35a3a8, 0xef8a4a, 0x5b6fb5],
  BRICK = [0xc8705a, 0xb9695a, 0xd08a68, 0xc27d62],
  STEEL = 0x8b99a8,
  PALE = 0xe9ecee,
  CONC = 0xcbd3da,
  YEL = 0xf2c33c,
  RED = 0xe5522f,
  WHITE = 0xf6f5f0,
  DARK = 0x55657e;

// ================================================================================================ rectangles
const rect = (a, b, c, d) => ({ x0: Math.min(a, c), z0: Math.min(b, d), x1: Math.max(a, c), z1: Math.max(b, d) });
const wx = (q) => q.x1 - q.x0,
  dz = (q) => q.z1 - q.z0,
  mx = (q) => (q.x0 + q.x1) / 2,
  mz = (q) => (q.z0 + q.z1) / 2;
const grow = (q, e) => ({ x0: q.x0 - e, z0: q.z0 - e, x1: q.x1 + e, z1: q.z1 + e });
/** Cuts a strip of thickness t off side f|b|l|r of q: [strip, rest]; gap metres stay free between them. */
function cut(q, side, t, gap = 0) {
  const g = t + gap,
    c = (o) => ({ ...q, ...o });
  return {
    f: [c({ z0: q.z1 - t }), c({ z1: q.z1 - g })],
    b: [c({ z1: q.z0 + t }), c({ z0: q.z0 + g })],
    l: [c({ x1: q.x0 + t }), c({ x0: q.x0 + g })],
    r: [c({ x0: q.x1 - t }), c({ x1: q.x1 - g })],
  }[side];
}
const ends = (q, s) =>
  ({
    f: [q.x0, q.z1, q.x1, q.z1],
    r: [q.x1, q.z1, q.x1, q.z0],
    b: [q.x1, q.z0, q.x0, q.z0],
    l: [q.x0, q.z0, q.x0, q.z1],
  })[s];
/** True while a very big site is drawn: rails lose their posts, ladders their rungs, yards get fewer things. Set by Site.draw. */
let coarse = false;
const slen = (q, s) => (s === 'f' || s === 'b' ? wx(q) : dz(q));
const inAxis = (mb, q, axis, fn) =>
  K.at(mb, mx(q), 0, mz(q), axis === 'x' ? 0 : PI / 2, () =>
    fn(axis === 'x' ? wx(q) : dz(q), axis === 'x' ? dz(q) : wx(q)),
  );

// ================================================================================================ walls and roofs
/** Part of a wall of q between two heights. Pattern ids go through facade(), others in metres. */
function wall(mb, q, s, y0, y1, mat, hex, bay = 4, fh = y1 - y0) {
  if (y1 - y0 < 0.05) return;
  const [a, b, c, d] = ends(q, s);
  if (mat >= 40) mb.facade(a, b, c, d, y0, y1, mat, bay, fh, hex);
  else mb.use(hex, mat).quad([a, y0, b], [c, y0, d], [c, y1, d], [a, y1, b]);
}
/**
 * Row of n gable roofs side by side, ridges along `axis`, flush with the walls of q. lights = roof lights per slope, solar = share of slopes with panels,
 * monitor = raised ridge vent, vents = turbine vents per ridge.
 */
function spanRoof(
  mb,
  q,
  y,
  {
    axis = 'x',
    n = 1,
    rise = 2,
    hex = ROOF[0],
    wallHex = WALL[0],
    wallMat = M.CORRUGATED,
    lights = 0,
    solar = 0,
    monitor = false,
    vents = 0,
    trim = PALE,
    gutter = true,
    bare = '',
  },
  seed,
  lod,
) {
  const r = new Rng(seed),
    open = (k) =>
      !bare.includes((axis === 'x' ? { l: 'l', r: 'r', f: 'f', b: 'b' } : { l: 'f', r: 'b', f: 'r', b: 'l' })[k]);
  inAxis(mb, q, axis, (w, d) => {
    // open: this side touches no other volume
    const s = d / n,
      X = w / 2,
      k = rise / (s / 2),
      top = y + rise;
    for (let i = 0; i < n; i++) {
      const z0 = -d / 2 + i * s,
        zm = z0 + s / 2,
        z1 = z0 + s,
        sun = r.chance(solar),
        v0 = r.next();
      mb.use(hex, M.ROOF_METAL).quad([-X, y, z1], [X, y, z1], [X, top, zm], [-X, top, zm]);
      mb.quad([X, y, z0], [-X, y, z0], [-X, top, zm], [X, top, zm]);
      mb.use(wallHex, wallMat).tri([X, y, z1], [X, y, z0], [X, top, zm]);
      mb.tri([-X, y, z0], [-X, y, z1], [-X, top, zm]);
      if (lod > 1) continue;
      const e = lod ? 0.12 : 0.05,
        pan = (a, b, t0, t1, side) => {
          const f = (t) => (side > 0 ? lerp(z1, zm, t) : lerp(z0, zm, t)),
            Y = (t) => y + rise * t + e,
            p = [
              [a, Y(t0), f(t0)],
              [b, Y(t0), f(t0)],
              [b, Y(t1), f(t1)],
              [a, Y(t1), f(t1)],
            ];
          if (side < 0) p.reverse();
          mb.quad(...p);
        };
      const mw = monitor ? Math.min(3.6, s * 0.2) : 0,
        tm = Math.min(1 - mw / s - 0.05, 1.08 - 0.9 / s);
      if (sun) {
        mb.use(0x5f86b8, M.SOLAR);
        const m = Math.max(1, Math.round(w / 14));
        for (let j = 0; j < m; j++)
          pan(-X + 1 + ((w - 2) * j) / m, -X + 0.4 + ((w - 2) * (j + 1)) / m, 0.12, tm - 0.05, 1);
      }
      if (lights) {
        const m = clamp(Math.round(w / lights), 1, lod ? 6 : 10),
          lw = Math.min(1.3, w * 0.08);
        mb.use(0xcfe6f0, M.GLASS);
        for (let j = 0; j < m; j++) {
          const c = -X + (w * (j + 0.5)) / m;
          if (!sun) pan(c - lw / 2, c + lw / 2, 0.16, tm - 0.08, 1);
          pan(c - lw / 2, c + lw / 2, 0.16, tm - 0.08, -1);
        }
      }
      if (monitor) {
        const l = X * 0.82,
          b = top - (k * mw) / 2 - 0.1,
          h = top + 1;
        mb.facade(-l, zm + mw / 2, l, zm + mw / 2, b, h, M.LOUVER, 3, h - b, PALE);
        mb.facade(l, zm - mw / 2, -l, zm - mw / 2, b, h, M.LOUVER, 3, h - b, PALE);
        mb.use(wallHex, wallMat).box(-l, b, zm - mw / 2, l, h, zm + mw / 2, 'xX');
        K.sweep(
          mb.use(mixHex(hex, 0xffffff, 0.2), M.ROOF_METAL),
          [
            [-l - 0.25, zm],
            [l + 0.25, zm],
          ],
          [
            [-mw / 2 - 0.35, h - 0.02],
            [0, h + 0.5],
            [mw / 2 + 0.35, h - 0.02],
          ],
          { caps: false },
        );
        if (!lod)
          K.sweep(
            mb.use(PALE),
            [
              [-l - 0.25, zm],
              [l + 0.25, zm],
            ],
            [
              [mw / 2 + 0.35, h - 0.02],
              [-mw / 2 - 0.35, h - 0.02],
            ],
            { caps: false },
          );
      }
      if (lod) continue;
      mb.use(trim, M.PLAIN);
      for (const e2 of [-1, 1])
        if (open(e2 < 0 ? 'l' : 'r')) {
          K.beam(mb, [e2 * (X + 0.05), y + 0.02, z1], [e2 * (X + 0.05), top + 0.02, zm], 0.2, 0.26, false);
          K.beam(mb, [e2 * (X + 0.05), y + 0.02, z0], [e2 * (X + 0.05), top + 0.02, zm], 0.2, 0.26, false);
        }
      if (!monitor) {
        K.sweep(
          mb.use(mixHex(hex, 0xffffff, 0.35)),
          [
            [-X - 0.1, zm],
            [X + 0.1, zm],
          ],
          [
            [-0.34, top - 0.34 * k + 0.06],
            [0, top + 0.07],
            [0.34, top - 0.34 * k + 0.06],
          ],
          { caps: false },
        );
        for (let j = 0; j < (coarse ? Math.min(vents, 1) : vents); j++)
          turbine(mb, -X + (w * (j + 0.35 + v0 * 0.3)) / vents, top - 0.1, zm);
      }
    }
    if (lod < 1 && gutter)
      for (const e of [-1, 1])
        if (open(e > 0 ? 'f' : 'b'))
          K.at(mb, 0, 0, 0, e > 0 ? 0 : PI, () => {
            mb.use(trim, M.PLAIN).box(-X + 0.07, y - 0.24, d / 2, X - 0.07, y + 0.03, d / 2 + 0.26, 'xXyYZ');
          });
  });
}
/** Spinning roof vent. */
function turbine(mb, x, y, z) {
  mb.use(0xc9d2d8, M.PLAIN).cyl(x, y, z, 0.3, 0.55, 7, { cap: false });
  mb.use(0xe3e8ec, M.METAL_PANEL).cyl(x, y + 0.55, z, 0.34, 0.28, 8, { r1: 0.46, cap: false, capBottom: true });
  mb.cyl(x, y + 0.83, z, 0.46, 0.26, 8, { r1: 0.16 });
}

// ================================================================================================ round and tall things
/** Lying cylinder from (x,y,z) towards local +z. */
function hcyl(mb, x, y, z, r, L, seg, cap = true) {
  mb.push()
    .translate(x, y, z)
    .rotateX(PI / 2);
  mb.cyl(0, 0, 0, r, L, seg, { cap, capBottom: cap });
  mb.pop();
}
const pipe = (mb, pts, r = 0.12, seg = 6) => mb.tube(pts, r, seg);
/** Standing tank or silo. roof cone | dome | flat, legs > 0 = hopper on legs, stripe = coloured band, stair = spiral stair with a rail on top. */
function tank(
  mb,
  x,
  z,
  y,
  r,
  h,
  { hex = 0xf1f3f2, roof = 'cone', stripe, legs = 0, stair = false, ribs = 0, a0 = 0 } = {},
  lod = 0,
  drop = 0,
) {
  const s =
      lod > 1 ? (r > 4 ? 7 : 5) : lod ? (coarse ? 6 : 8) : clamp(Math.round(r * (coarse ? 0.9 : 1.6)) + 10, 12, 18),
    top = y + h,
    g = lod > 1 ? -drop : y + legs,
    body = (a, b, c) => mb.use(c, M.METAL_PANEL).cyl(x, a, z, r, b - a, s, { cap: false });
  if (stripe && lod < (r > (coarse ? 6 : 4) ? 2 : 1)) {
    const a = lerp(g, top, 0.68),
      b = lerp(g, top, 0.84);
    body(g, a, hex);
    body(a, b, stripe);
    body(b, top, hex);
  } else body(g, top, hex);
  const rc = mixHex(hex, 0xffffff, 0.25),
    k = roof === 'flat' ? 0.02 : 0.26;
  mb.use(rc, M.PLAIN);
  if (lod) mb.cyl(x, top, z, r, Math.max(0.05, r * k), s, { r1: k < 0.1 ? r : 0 });
  else if (roof === 'flat') mb.cyl(x, top, z, r, 0.04, s);
  else if (roof === 'dome') mb.sphere(x, top, z, r, s, 4, { half: true, sy: 0.42 });
  else mb.cyl(x, top, z, r + 0.06, r * k, s, { r1: 0.3, capBottom: true });
  if (lod > 1) return;
  if (legs > 0) {
    const c = Math.min(legs * 0.62, r * 1.3);
    if (!lod)
      mb.use(mixHex(hex, STEEL, 0.25), M.PLAIN).cyl(x, g - c, z, r * 0.22, c, s, {
        r1: r,
        cap: false,
        capBottom: true,
      });
    else
      mb.use(hex, M.PLAIN).poly(
        Array.from({ length: 4 }, (_, i) => [
          x + Math.cos((i * TAU) / 4) * r * 0.95,
          z + Math.sin((i * TAU) / 4) * r * 0.95,
        ]),
        g,
        false,
      );
    if (lod) {
      mb.use(STEEL, M.PLAIN).cbox(x, y, z, r * 1.2, legs, r * 1.2, 'xXzZ');
      return;
    }
    const m = r > 1.6 ? 6 : 4;
    mb.use(STEEL, M.PLAIN);
    for (let i = 0; i < m; i++) {
      const a = ((i + 0.5) / m) * TAU;
      mb.cbox(x + Math.cos(a) * r * 0.92, y, z + Math.sin(a) * r * 0.92, 0.18, legs + 0.3, 0.18, 'xXzZ');
    }
    if (!lod)
      for (let i = 0; i < m; i++) {
        const a = ((i + 0.5) / m) * TAU,
          b = ((i + 1.5) / m) * TAU;
        K.beam(
          mb,
          [x + Math.cos(a) * r * 0.92, y + 0.3, z + Math.sin(a) * r * 0.92],
          [x + Math.cos(b) * r * 0.92, y + legs * 0.6, z + Math.sin(b) * r * 0.92],
          0.06,
          0.08,
          false,
        );
      }
  }
  if (lod) return;
  mb.use(mixHex(hex, STEEL, 0.4), M.PLAIN);
  for (let i = 1; i <= ribs; i++) mb.cyl(x, lerp(g, top, i / (ribs + 1)) - 0.05, z, r + 0.05, 0.1, s, { cap: false });
  if (stair) {
    const n = clamp(Math.round((top - y) / 1.6), 4, coarse ? 5 : 8),
      da = Math.min(0.5, 1.45 / (r + 0.45)),
      P = (i, rr, dy) => [
        x + Math.cos(a0 + i * da) * rr,
        lerp(y + 0.1, top, i / n) + dy,
        z + Math.sin(a0 + i * da) * rr,
      ];
    mb.use(0xd3a93a, M.PLAIN);
    for (let i = 0; i < n; i++) {
      K.beam(mb, P(i, r + 0.45, 0), P(i + 1, r + 0.45, 0), 0.72, 0.1, false);
      K.beam(mb, P(i, r + 0.8, 0.95), P(i + 1, r + 0.8, 0.95), 0.05, 0.05, false);
      K.beam(mb, P(i, r + 0.8, 0), P(i, r + 0.8, 0.95), 0.05, 0.05, false);
    }
    ringRail(mb, x, z, top + 0.05, r - 0.1, r > 5 ? 14 : 8);
  }
}
/** Light railing along a path: two flat rails seen from both sides and posts every `step` metres. */
function rails(mb, pts, y, { closed = false, hex = 0xd3a93a, step = 2.6, h = 1 } = {}) {
  mb.use(hex, M.PLAIN);
  for (const k of coarse ? [h - 0.06] : [h * 0.5, h - 0.06]) K.sheet(mb, pts, y + k, y + k + 0.06, closed);
  if (!step || coarse) return;
  const P = closed ? [...pts, pts[0]] : pts;
  for (let i = 1; i < P.length; i++) {
    const [a, b] = [P[i - 1], P[i]],
      n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let j = 0; j < n + (i === P.length - 1 && !closed ? 1 : 0); j++)
      mb.cyl(lerp(a[0], b[0], j / n), y, lerp(a[1], b[1], j / n), 0.03, h, 3, { cap: false });
  }
}
/** Round railing. */
const ringRail = (mb, x, z, y, r, n = 8, hex = 0xd3a93a, posts = true) =>
  rails(
    mb,
    Array.from({ length: (n = coarse ? Math.ceil(n * 0.7) : n) }, (_, i) => [
      x + Math.cos((i / n) * TAU) * r,
      z + Math.sin((i / n) * TAU) * r,
    ]).reverse(),
    y,
    { closed: true, hex, step: posts ? 9 : 0 },
  );
/** Ladder on a wall (wall frame, centre x = 0). */
function climb(mb, y0, y1, z, hex = STEEL) {
  mb.use(hex, M.PLAIN);
  for (const e of [-0.22, 0.22]) mb.box(e - 0.025, y0, z + 0.14, e + 0.025, y1, z + 0.19, 'xXZ');
  const n = clamp(Math.round((y1 - y0) / 0.6), 3, 18);
  for (let i = 1; i < n; i++) {
    const y = lerp(y0, y1, i / n);
    mb.box(-0.195, y, z + 0.15, 0.195, y + 0.04, z + 0.18, 'YZ');
  }
}
/** Ball tank for gas on columns. */
function ball(mb, x, z, y, r, hex, lod, drop = 0) {
  const c = y + r + 1.6;
  if (lod > 1) {
    mb.use(hex, M.PLAIN).sphere(x, c, z, r * 1.06, 5, 3);
    return;
  }
  /* few faces and a little larger, so that lod 2 has room for all of them */ mb.use(hex, M.PLAIN).sphere(
    x,
    c,
    z,
    r,
    lod ? (coarse ? 6 : 8) : 18,
    lod ? (coarse ? 4 : 5) : 10,
  );
  const n = lod ? 4 : 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU,
      X = x + Math.cos(a) * r * 0.97,
      Z = z + Math.sin(a) * r * 0.97;
    mb.use(PALE, M.PLAIN).cyl(X, y, Z, 0.16, c - y, lod ? 4 : 6, { cap: false });
    if (!lod) {
      const b = ((i + 1) / n) * TAU;
      K.beam(mb, [X, y + 0.4, Z], [x + Math.cos(b) * r * 0.97, c - 1, z + Math.sin(b) * r * 0.97], 0.05, 0.05, false);
    }
  }
  if (lod) return;
  ringRail(mb, x, z, c + r * 0.93, r * 0.38, 8);
  mb.use(PALE, M.PLAIN).cyl(x, c + r * 0.9, z, r * 0.44, 0.1 + r * 0.03, 10, { capBottom: true });
  K.beam(mb.use(0xd3a93a), [x + r + 1.6, y, z + r * 0.4], [x + r * 0.42, c + r * 0.93, z], 0.8, 0.12);
}
/** Chimney from coloured bands (cylinder pieces on top of each other, never overlapping). */
function stack(
  mb,
  x,
  z,
  y,
  r,
  h,
  { bands = [RED, WHITE], n = 7, taper = 0.72, plats = 1, seg, mat = M.PLAIN, foot = 0.12 } = {},
  lod = 0,
  drop = 0,
) {
  const s = lod > 1 ? 4 : lod ? 7 : (seg ?? 14),
    N = Math.min(n, lod > 1 ? 3 : 9),
    Y = lod > 1 ? -drop : y,
    H = y + h - Y,
    R = (t) => r * lerp(1, taper, t);
  for (let i = 0; i < N; i++)
    mb.use(bands[(N - 1 - i) % bands.length], mat).cyl(x, Y + (H * i) / N, z, R(i / N), H / N, s, {
      r1: R((i + 1) / N),
      cap: lod > 0 && i === N - 1,
    });
  if (lod) return;
  const T = y + h,
    rt = R(1);
  mb.use(0xb9c4cc, M.PLAIN).cyl(x, T - 0.3, z, rt + 0.1, 0.42, s, { cap: false, capBottom: true });
  K.sweep(
    mb,
    Array.from({ length: s }, (_, i) => [
      x + Math.cos((-i / s) * TAU) * (rt + 0.1),
      z + Math.sin((-i / s) * TAU) * (rt + 0.1),
    ]),
    [
      [-0.25, T - 0.4],
      [-0.25, T + 0.12],
      [0, T + 0.12],
    ],
    { closed: true },
  );
  mb.use(DARK, M.PLAIN).cyl(x, T - 0.5, z, rt - 0.1, 0.1, s);
  if (foot) mb.use(CONC, M.CONCRETE).cbox(x, y, z, r * 2 + 1, 0.4 + foot, r * 2 + 1);
  for (let i = 0; i < plats; i++) {
    const t = 1 - (0.12 + i * 0.36),
      rr = R(t),
      Yp = y + h * t;
    mb.use(STEEL, M.PLAIN).cyl(x, Yp, z, rr + 0.9, 0.12, 12, { capBottom: true });
    ringRail(mb, x, z, Yp + 0.12, rr + 0.85, 9, STEEL);
  }
  for (const a of [0, PI])
    mb.use(0xff5a46, M.EMISSIVE, 120).cbox(x + Math.cos(a) * (rt + 0.12), T + 0.12, z, 0.24, 0.3, 0.24);
  K.at(mb, x, 0, z, 0, () => {
    mb.use(STEEL, M.PLAIN);
    for (const e of [-0.22, 0.22]) K.beam(mb, [e, y + 2.4, r + 0.2], [e, T, rt + 0.2], 0.05, 0.05, false);
    const m = clamp(Math.round(h / 1.2), 6, 26);
    for (let i = 1; i < m; i++) {
      const t = i / m;
      mb.cbox(0, lerp(y + 2.4, T, t), lerp(r, rt, t) + 0.2, 0.44, 0.05, 0.04, 'Z');
    }
  });
}
/** Distillation column with platforms, a ladder and a riser pipe. */
function column(mb, x, z, y, r, h, { hex = 0xe3e8ec, plats = 3, a = 0 } = {}, lod = 0, drop = 0) {
  const s = lod > 1 ? 5 : lod ? 6 : coarse ? 9 : 12,
    Y = lod > 1 ? -drop : y;
  mb.use(hex, M.METAL_PANEL).cyl(x, Y, z, r, y + h - Y, s, { cap: lod > 0 });
  if (lod) return;
  mb.use(hex, M.PLAIN).sphere(x, y + h, z, r, s, 3, { half: true, sy: 0.6 });
  mb.use(CONC, M.CONCRETE).cyl(x, y, z, r + 0.35, 0.5, 10);
  if (coarse) plats = 2;
  for (let i = 1; i <= plats; i++) {
    const Yp = y + (h * i) / plats - (i === plats ? 0.9 : 0);
    mb.use(STEEL, M.PLAIN).cyl(x, Yp, z, r + 0.85, 0.1, 10, { capBottom: true });
    ringRail(mb, x, z, Yp + 0.1, r + 0.8, 8, 0xd3a93a, i === plats);
  }
  K.at(mb, x, 0, z, a, () => {
    mb.use(0xd3a93a, M.PLAIN);
    for (const e of [-0.2, 0.2]) mb.box(e - 0.03, y + 0.6, r + 0.12, e + 0.03, y + h, r + 0.18, 'xXzZ');
    const m = Math.round(h / 1.1);
    if (!coarse) for (let i = 1; i < m; i++) mb.box(-0.17, y + 0.6 + i, r + 0.13, 0.17, y + 0.65 + i, r + 0.17, 'Z');
    pipe(
      mb.use(0xb9c4cc),
      [
        [0, y + h + r * 0.5, 0],
        [0, y + h + r * 0.5 + 0.7, 0],
        [r + 0.5, y + h + r * 0.5 + 0.7, 0],
        [r + 0.5, y + 1, 0],
      ],
      0.16,
    );
  });
}
/** Conveyor gallery from a to b ([x,y,z], centre of the floor) on trestles. open = belt without housing. */
function conveyor(mb, a, b, { w = 2, h = 2, hex = 0xc7d8e4, open = false, legs = true, ground = 0 } = {}, lod = 0) {
  const o = open ? 0.35 : h;
  K.beam(mb.use(hex, open ? M.PLAIN : M.CORRUGATED), [a[0], a[1] + o / 2, a[2]], [b[0], b[1] + o / 2, b[2]], w, o);
  if (lod > 1) return;
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]),
    yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);
  if (!lod && open) {
    K.beam(mb.use(0x4f5b70), [a[0], a[1] + 0.42, a[2]], [b[0], b[1] + 0.42, b[2]], w * 0.72, 0.1);
    K.at(mb, a[0], 0, a[2], yaw, () => {
      mb.use(YEL, M.PLAIN);
      for (const e of [-1, 1]) {
        K.beam(mb, [e * (w / 2 + 0.35), a[1] + 1.2, 0], [e * (w / 2 + 0.35), b[1] + 1.2, L], 0.05, 0.05, false);
        const n = Math.max(2, Math.round(L / 2.5));
        for (let i = 0; i <= n; i++) {
          const Y = lerp(a[1], b[1], i / n);
          mb.cbox(e * (w / 2 + 0.35), Y + 0.1, (L * i) / n, 0.05, 1.08, 0.05, 'xXzZ');
        }
        K.beam(
          mb.use(STEEL),
          [e * (w / 2 + 0.35), a[1] + 0.1, 0],
          [e * (w / 2 + 0.35), b[1] + 0.1, L],
          0.5,
          0.06,
          false,
        );
        mb.use(YEL, M.PLAIN);
      }
    });
  }
  if (!lod && !open) {
    K.at(mb, a[0], 0, a[2], yaw, () => {
      mb.use(0x9cc7ea, M.GLASS);
      const n = clamp(Math.round(L / 3.5), 1, 12);
      for (const e of [-1, 1])
        for (let i = 0; i < n; i++) {
          const z0 = (L * (i + 0.25)) / n,
            z1 = (L * (i + 0.7)) / n,
            X = e * (w / 2 + 0.03),
            Y = (z) => lerp(a[1], b[1], z / L) + h * 0.45,
            p = [
              [X, Y(z0), z0],
              [X, Y(z1), z1],
              [X, Y(z1) + 0.6, z1],
              [X, Y(z0) + 0.6, z0],
            ];
          if (e > 0) p.reverse();
          mb.quad(...p);
        }
      const o2 = h / 2 - (h / 2 + 0.1) * Math.hypot(1, (b[1] - a[1]) / L);
      K.beam(mb.use(mixHex(hex, STEEL, 0.5)), [0, a[1] + o2, 0], [0, b[1] + o2, L], w * 0.8, 0.24, false);
    });
  }
  if (legs)
    K.at(mb, a[0], 0, a[2], yaw, () => {
      const n = Math.max(1, Math.round(L / (lod ? 22 : 13)));
      mb.use(STEEL, M.PLAIN);
      for (let i = 1; i <= n; i++) {
        const z = (L * (i - 0.35)) / n,
          Y = lerp(a[1], b[1], z / L) - 0.05;
        if (Y < ground + 1.4) continue;
        for (const e of [-1, 1])
          K.beam(mb, [e * (w / 2 + Y * 0.08), ground, z], [e * w * 0.42, Y, z], 0.22, 0.22, false);
        if (!lod) {
          const m = Math.max(1, Math.floor(Y / 4));
          for (let j = 1; j <= m; j++) {
            const y1 = ground + (Y * j) / (m + 0.6),
              X = lerp(w / 2 + Y * 0.08, w * 0.42, y1 / Y);
            K.beam(mb, [-X, y1, z], [X, y1, z], 0.12, 0.14, false);
          }
        }
      }
    });
}
/** Pile of bulk material: bumpy cone with a round top. */
function heap(mb, x, z, y, rx, rz, h, hex, seed, lod = 0, mat = M.SOIL) {
  const r = new Rng(seed),
    n = lod > 1 ? 5 : lod ? 7 : 13,
    T = lod
      ? [
          [1, 0],
          [0.5, 0.62],
        ]
      : [
          [1, 0],
          [0.74, 0.36],
          [0.42, 0.76],
          [0.16, 0.97],
        ],
    b = mb.nv,
    wob = Array.from({ length: 26 }, () => r.f(0.86, 1.12)),
    k = h / Math.min(rx, rz);
  mb.use(hex, mat);
  T.forEach(([t, u], j) => {
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU,
        m = t * (j ? wob[(i % n) + 13] * 0.5 + 0.5 : wob[i % n]) * 0.94,
        c = Math.cos(a),
        s = -Math.sin(a),
        X = x + c * rx * m,
        Z = z + s * rz * m;
      mb.v(X, y + h * u, Z, c * k, 1 - u * 0.2, s * k, X, Z);
    }
  });
  const c = mb.v(x, y + h, z, 0, 1, 0, x, z);
  for (let j = 0; j < T.length - 1; j++)
    for (let i = 0; i < n; i++) {
      const p = b + j * (n + 1) + i,
        q = p + n + 1;
      mb.i3(p, p + 1, q);
      mb.i3(p + 1, q + 1, q);
    }
  const l = b + (T.length - 1) * (n + 1);
  for (let i = 0; i < n; i++) mb.i3(l + i, l + i + 1, c);
}
/** Pipe rack along a line: portal frames with n pipes on each level. */
function pipeRack(
  mb,
  x0,
  z0,
  x1,
  z1,
  { h = 5, w = 3, levels = 2, n = 4, cols = [0xc9d2d8, 0xe3e8ec, 0xf2c33c, 0x8fb59a, 0xd98b66] },
  seed,
  lod,
) {
  const r = new Rng(seed);
  if (lod > 1) {
    K.onWall(mb, x0, z0, x1, z1, (L) => {
      mb.use(mixHex(cols[0], STEEL, 0.4), M.PLAIN).box(0.1, h - 1.9, -w * 0.4, L - 0.1, h, w * 0.4, 'xXyYzZ');
      for (const x of [0.2, L / 2, L - 0.2]) mb.cbox(x, 0, 0, 0.4, h - 1.9, w * 0.7, 'xXzZ');
    });
    return;
  }
  K.onWall(mb, x0, z0, x1, z1, (L) => {
    const m = Math.max(1, Math.round(L / (lod ? 30 : coarse ? 9 : 6.5)));
    mb.use(STEEL, M.PLAIN);
    for (let i = 0; i <= m; i++) {
      const x = lerp(0.2, L - 0.2, i / m);
      for (const e of [-1, 1]) mb.cbox(x, 0, (e * w) / 2, 0.24, h, 0.24, lod ? 'xXzZ' : 'xXzZY');
      if (lod) continue;
      for (let j = 0; j < levels; j++) mb.cbox(x, h - 0.35 - j * 1.5, 0, 0.18, 0.24, w - 0.24, 'xXyY');
    }
    for (let j = 0; j < levels; j++) {
      const y = h - 0.11 - j * 1.5;
      if (lod) {
        mb.use(cols[j], M.PLAIN).box(0.1, y - 0.25, -w * 0.4, L - 0.1, y + 0.2, w * 0.4, 'xXyYzZ');
        continue;
      }
      for (let i = 0; i < n; i++) {
        const R = r.pick([0.09, 0.13, 0.18, 0.24]),
          z = lerp(-w * 0.38, w * 0.38, n > 1 ? i / (n - 1) : 0.5);
        pipe(
          mb.use(r.pick(cols)),
          [
            [0, y + R, z],
            [L, y + R, z],
          ],
          R,
          6,
        );
      }
    }
  });
}
/** Open steel frame with floors, vessels, rails and zigzag stairs: process unit, batching floor. */
function frame(
  mb,
  q,
  floors,
  fh,
  { hex = STEEL, gear = 0.8, cols = [0xe3e8ec, 0xc9d2d8, 0xb5d8f2, 0xd98b66] },
  seed,
  lod,
  drop = 0,
) {
  const r = new Rng(seed),
    W = wx(q),
    D = dz(q),
    H = floors * fh;
  if (lod > 1) {
    mb.facadeBox(q.x0, q.z0, q.x1, q.z1, -drop, H, M.SCAFFOLD, 3, fh, mixHex(hex, 0xffffff, 0.35));
    mb.use(hex, M.PLAIN).box(q.x0, H, q.z0, q.x1, H, q.z1, 'Y');
    return;
  }
  const nx = Math.max(1, Math.round(W / 5)),
    nz = Math.max(1, Math.round(D / 5)),
    slab = mixHex(hex, 0xffffff, 0.25);
  mb.use(hex, M.PLAIN);
  for (let i = 0; i <= nx; i++)
    for (let j = 0; j <= nz; j++)
      if (i === 0 || j === 0 || i === nx || j === nz) {
        if (lod && (i % nx || j % nz)) continue;
        mb.cbox(
          lerp(q.x0 + 0.15, q.x1 - 0.15, i / nx),
          0,
          lerp(q.z0 + 0.15, q.z1 - 0.15, j / nz),
          0.3,
          H - 0.25,
          0.3,
          'xXzZ',
        );
      }
  for (let f = 1; f <= floors; f++) {
    const y = f * fh;
    mb.use(slab, M.METAL_PANEL).box(q.x0 - 0.1, y - 0.25, q.z0 - 0.1, q.x1 + 0.1, y, q.z1 + 0.1, 'xXyYzZ');
    if (lod || (coarse && f < floors)) continue;
    rails(mb, K.outline(grow(q, 0.05)), y, { closed: true, step: 4.5 });
  }
  for (let f = 0; f <= floors; f++)
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const on = r.chance(gear),
          k = r.next(),
          c = r.pick(cols),
          u = r.next();
        if (!on) continue;
        const s = Math.min(W / nx, D / nz),
          x = q.x0 + ((i + 0.5) * W) / nx,
          z = q.z0 + ((j + 0.5) * D) / nz,
          y = f * fh,
          room = f === floors ? 4 : fh - 0.7;
        if (lod && f < floors) continue;
        if (k < 0.45) {
          const R = s * lerp(0.2, 0.32, u),
            h = room * lerp(0.6, 0.85, u);
          mb.use(c, M.PLAIN).cyl(x, y + 0.4, z, R, h - 0.4, lod ? 6 : coarse ? 7 : 10, { cap: !!lod });
          if (!lod) {
            mb.sphere(x, y + h, z, R, coarse ? 7 : 10, 2, { half: true, sy: 0.45 });
            mb.use(hex, M.PLAIN).cbox(x, y, z, R * 1.7, 0.4, R * 1.7, 'xXzZY');
          }
        } else if (k < 0.7 && !lod) {
          const R = s * 0.17,
            l = s * 0.62;
          mb.use(hex, M.PLAIN);
          for (const e of [-1, 1]) mb.cbox(x, y, z + e * l * 0.3, R * 1.6, 0.6, 0.2, 'xXzZ');
          hcyl(mb.use(c, M.PLAIN), x, y + 0.5 + R, z - l / 2, R, l, coarse ? 7 : 10);
        } else if (!lod) {
          mb.use(c, M.METAL_PANEL).cbox(x, y, z, s * 0.5, Math.min(2, room * 0.6), s * 0.4);
          mb.use(0xb9c4cc, M.PLAIN);
          pipe(
            mb,
            [
              [x, y + 1, z],
              [x, y + room + 0.3, z],
            ],
            0.14,
          );
        }
      }
  if (lod) return;
  mb.use(hex, M.PLAIN);
  for (let f = 0; f < floors; f++) {
    const y = f * fh,
      e = f % 2;
    for (const z of [q.z0 + 0.15, q.z1 - 0.15])
      K.beam(
        mb,
        [e ? q.x1 - 0.2 : q.x0 + 0.2, y, z],
        [e ? q.x1 - W / nx : q.x0 + W / nx, y + fh - 0.3, z],
        0.12,
        0.14,
        false,
      );
  }
}

// ================================================================================================ the site: one plan for every level of detail
/** Local frame of a rectangle: x along the closed side `back`, -z towards it. fn(w, d). */
const YAW = { b: 0, f: PI, l: PI / 2, r: -PI / 2 };
const inFrame = (mb, q, back, fn) =>
  K.at(mb, mx(q), 0, mz(q), YAW[back], () => (back === 'l' || back === 'r' ? fn(dz(q), wx(q)) : fn(wx(q), dz(q))));
class Site {
  constructor(b, r) {
    Object.assign(this, {
      b,
      r,
      W: b.w,
      D: b.d,
      X: b.w / 2,
      Z: b.d / 2,
      int: b.int ?? 0.5,
      drop: b.drop || 0,
      F: Math.min(0, b.front || 0),
      parts: [],
      areas: [],
      holes: [],
      solids: [],
      flats: [],
      gates: [],
      closed: r.chance(0.35),
      kind: 'asphalt',
    });
    this.wall = K.vary(r, r.pick(WALL), 0.03);
    this.roof = K.vary(r, r.pick(ROOF), 0.04);
    this.acc = r.pick(ACC);
    this.acc2 = r.pick(ACC);
    this.old = r.next() > this.int + 0.25;
    if (this.old) {
      this.wall = mixHex(this.wall, 0xb9ab98, 0.22);
      this.roof = mixHex(this.roof, 0xa07f6c, 0.25);
    }
    const H = -this.F;
    this.ramp = H > 0.3 ? clamp(H / 0.15, Math.min(H / 0.3, b.d * 0.7), Math.max(Math.min(8, b.d * 0.45), H / 0.3)) : 0; // same rule as lotBase
    this.fence = {
      kind: r.weighted(['mesh', 'metal', 'block', 'bars', 'tin'], this.old ? [4, 1, 3, 0, 1.5] : [3, 3, 2, 2, 0]),
      h: r.f(1.7, 2.1),
      hex: undefined,
    };
  }
  /** Registers a drawing with a private stream; max = last lod that shows it, v = size of things that come in numbers: lod 2 keeps the biggest ones within a budget. */
  part(fn, max = 1, v = 0, cost = 15) {
    const sd = this.r.uint();
    this.parts.push([max, (mb, lod) => fn(mb, lod, new Rng(sd)), v, cost]);
  }
  /** The same in the frame of a rectangle: fn(mb, lod, r, w, d). */
  put(q, back, fn, max = 1) {
    if (wx(q) > 0.3 && dz(q) > 0.3)
      this.part((mb, lod, r) => inFrame(mb, q, back, (w, d) => fn(mb, lod, r, w, d)), max);
  }
  solid(q, y1, hex, roof = this.roof) {
    this.solids.push({ q, y1, hex, roof });
  }
  /** Moves a stripe down until its edges are not level with a flat roof or parapet that touches the same hall. Call it while drawing, when all volumes are known. */
  bandLevel(q, y, h) {
    const g = grow(q, 0.4),
      L = this.flats
        .filter((f) => f.q !== q && f.q.x0 < g.x1 && f.q.x1 > g.x0 && f.q.z0 < g.z1 && f.q.z1 > g.z0)
        .flatMap((f) => f.ys);
    for (let i = 0; i < 30 && L.some((v) => Math.abs(y - v) < 0.04 || Math.abs(y + h - v) < 0.04); i++) y -= 0.05;
    return y;
  }
  /** Depth of an entrance at front wall z that keeps clear of the beds and bays in the front strip. */
  porch(z, want) {
    return clamp((this.stripZ ?? 99) - z - 0.2, 0.5, want);
  }
  area(q, kind, o) {
    this.areas.push({ ...q, kind, ...o });
  }
  draw(mb, lod) {
    const { b } = this;
    mb.setSeed(b.seed);
    coarse = b.w * b.d > (this.heavy ?? 7500);
    const big = (a) => !lod || wx(a) * dz(a) > 90,
      g = K.lotBase(b, mb, lod, {
        open: true,
        kind: this.kind,
        hex: this.hex,
        yards: this.areas.filter(big),
        footprint: lod ? [] : this.holes,
        front: this.gates.map(([x0, x1]) => ({ kind: 'ramp', x0, x1, maxDepth: 8 })),
      });
    if (lod < 2 && this.fence) this.drawFence(mb, lod, g.gates);
    let left = 62 + clamp((b.w * b.d) / (this.many ? 40 : 90) - 25, 0, this.many ? 260 : 25);
    /* the skyline of a works are its tanks and columns: big sites keep them */ const keep =
      lod > 1
        ? new Set(
            this.parts
              .filter((p) => p[2])
              .sort((a, c) => c[2] - a[2])
              .filter((p) => (left -= p[3]) > 0),
          )
        : null;
    for (const p of this.parts) if (lod <= p[0] && (!keep || !p[2] || keep.has(p))) p[1](mb, lod);
  }
  drawFence(mb, lod, gates) {
    const { kind, h, hex, sides = 'frbl' } = this.fence,
      { b } = this;
    let G;
    if (kind === 'tin') {
      G = K.fenceLot(mb, b, { kind: 'block', h: 0.3, gates, sides, inset: 0.3, piers: false }, lod);
      const e = 0.3,
        X = this.X - e,
        Z = this.Z - e,
        c = K.cutPath(
          [
            [-X, Z],
            [X, Z],
            [X, -Z],
            [-X, -Z],
          ],
          gates.map(([a, z]) => [a + X, z + X]),
          true,
        );
      mb.use(hex ?? 0xa9c0c8, M.CORRUGATED);
      for (const p of c.solid) K.strip(mb, p, 0.07, 0.3, h + 0.6, { closed: c.whole });
    } else if (/mesh|bars/.test(kind)) G = this.wire(mb, lod, gates);
    else G = K.fenceLot(mb, b, { kind, h, hex, gates, sides, inset: 0.3 }, lod);
    if (lod || !sides.includes('f')) return;
    const S = this.S || 1,
      F = this.F < -0.3,
      H = Math.min(1.7, h);
    for (const g of gates) {
      const L = g[1] - g[0],
        c = this.closed && !F,
        z = this.Z - 0.3;
      mb.use(CONC, M.CONCRETE);
      if (/mesh|bars|tin/.test(kind)) for (const x of g) mb.cbox(x, 0, z, 0.34, h + 0.25, 0.34);
      const x0 = c ? g[0] + 0.2 : S > 0 ? g[0] - L + 0.1 : g[1] + 0.25,
        x1 = x0 + L - 0.4;
      if (Math.max(-x0, x1) > this.X - 0.4) continue;
      K.at(mb, 0, 0, c ? z : z - 0.4, 0, function gateLeaf() {
        mb.use(0x6f8396, M.PLAIN);
        for (const y of [0.12, H - 0.08]) mb.box(x0, y, -0.03, x1, y + 0.08, 0.03, 'xXyYzZ');
        const n = clamp(Math.round((x1 - x0) / 0.3), 6, 26);
        for (let i = 0; i <= n; i++) mb.cbox(lerp(x0 + 0.03, x1 - 0.03, i / n), 0.2, 0, 0.04, H - 0.28, 0.03, 'xXzZ');
        for (const x of [x0 + 0.4, x1 - 0.4]) mb.cbox(x, 0, 0, 0.16, 0.12, 0.05, 'xXzZ');
      });
    }
  }
  /** Long wire or bar fence, posts further apart on long borders, upright bars only along the street. */
  wire(mb, lod, gates) {
    if (lod) return gates;
    const { kind, h } = this.fence,
      e = 0.3,
      X = this.X - e,
      Z = this.Z - e,
      bars = kind === 'bars',
      c = K.cutPath(
        [
          [-X, Z],
          [X, Z],
          [X, -Z],
          [-X, -Z],
        ],
        gates.map(([a, z]) => [a + X - 0.17, z + X + 0.17]),
        true,
      ),
      step = Math.max(2.5, (X + Z) / 18),
      hex = bars ? 0x6f8396 : 0x9db0b8;
    for (const p of c.solid) {
      mb.use(hex, M.MESH);
      if (!bars) K.sheet(mb, p, 0.05, h - 0.05, c.whole);
      mb.use(mixHex(hex, 0xffffff, bars ? 0 : 0.3), M.PLAIN);
      K.strip(mb, p, 0.05, h - 0.05, h, { closed: c.whole, bottom: true });
      if (bars) {
        K.strip(mb, p, 0.05, 0.12, 0.18, { closed: c.whole, bottom: true });
      }
      const P = c.whole ? [...p, p[0]] : p;
      for (let i = 1; i < P.length; i++) {
        const [a, b] = [P[i - 1], P[i]],
          L = Math.hypot(b[0] - a[0], b[1] - a[1]),
          front = a[1] > Z - 0.01 && b[1] > Z - 0.01,
          n = Math.max(1, Math.round(L / step));
        for (let j = i > 1 ? 1 : 0; j <= n; j++)
          mb.cyl(lerp(a[0], b[0], j / n), 0, lerp(a[1], b[1], j / n), 0.045, h - 0.05, 4, { cap: false });
        if (!bars) continue;
        const m = front ? clamp(Math.round(L / 0.22), 2, 80) : Math.round(L / 1.1);
        if (front)
          for (let j = 1; j < m; j++)
            mb.cyl(lerp(a[0], b[0], j / m), 0.18, lerp(a[1], b[1], j / m), 0.018, h - 0.23, 3, { cap: false });
        else {
          mb.use(hex, M.MESH);
          K.sheet(mb, [a, b], 0.2, h - 0.07);
          mb.use(hex, M.PLAIN);
        }
      }
    }
    return gates;
  }
  far() {
    const L = this.solids
        .map((o) => ({ ...o, v: wx(o.q) * dz(o.q) * (o.y1 + 4) }))
        .sort((a, b) => b.v - a.v)
        .slice(0, 3),
      m = L[0];
    return {
      color: m?.hex ?? this.wall,
      roof: m?.roof ?? this.roof,
      fac: FAR.INDUSTRIAL,
      boxes: L.map(({ q, y1 }) => [mx(q), mz(q), wx(q), dz(q), 0, y1]),
    };
  }
}
/**
 * Common ground plan. Big lots: a lane from the gate to the back on side s.S, a strip along the street (parking, green, guard house), a road behind it (apron), then `main`. Small lots: gate,
 * apron with parking beside the gate, `main` over the whole width.
 */
function layout(s, { lane = true, laneW, strip = 5.6, apron = 6.5, m = 0.9, gate, back = 0.4 } = {}) {
  const { r, W, D, X, Z } = s,
    S = (s.S = r.sign()),
    near = S > 0 ? 'r' : 'l',
    away = S > 0 ? 'l' : 'r',
    U = rect(-X + m, -Z + m, X - m, Z - m),
    big = lane && W >= 30 && D >= 34,
    k = r.f(0.9, 1.1);
  if (big) {
    const lw = laneW ?? clamp(W * 0.1 * k, 5.4, 9),
      [ln, rest] = cut(U, near, lw, 1),
      sd = D < 46 ? 2.4 : strip,
      [st, r2] = cut(rest, 'f', sd, D < 46 ? 5.2 : apron * k),
      ap = { ...rest, z1: st.z0, z0: r2.z1 };
    s.gates.push([ln.x0, ln.x1]);
    s.room = { f: 2.7 };
    s.stripZ = st.z0;
    return { U, lane: ln, strip: st, apron: ap, main: { ...r2, z0: r2.z0 + back }, S, near, away, big };
  }
  const gw = gate ?? clamp(W * 0.34 * k, 3.8, 7.5),
    [g, rest] = cut(U, near, gw, 0.6),
    ad = clamp(D * 0.24 * k, Math.max(5.6, s.ramp + 1.4), Math.max(11, s.ramp + 1.4)),
    [ap, main] = cut(U, 'f', ad);
  s.gates.push([g.x0, g.x1]);
  s.room = { f: 1.15 };
  s.stripZ = Math.max(main.z1 + 0.9, U.z1 - 5.3);
  return {
    U,
    lane: null,
    gate: { ...g, z0: main.z1 },
    strip: { ...rest, z0: Math.max(main.z1 + 0.9, U.z1 - 5.3) },
    apron: ap,
    main: { ...main, z0: main.z0 + back * 0.5 },
    S,
    near,
    away,
    big,
  };
}
/** Fills the strip along the street: guard house with barrier, name board in a green bed, car bays, bicycles. */
function frontage(s, L, { guard = L.big && s.W > 42, green = s.int * 0.5 + 0.1, trees = true, cars } = {}) {
  let a = L.strip;
  const { r } = s;
  if (!a || wx(a) < 2) return;
  const deep = dz(a) > 4.8;
  if (guard) {
    let g;
    [g, a] = cut(a, L.near, 2.8, 0.5);
    const lw = wx(L.lane),
      arm = s.ramp < 1.5;
    s.put(g, 'b', (mb, lod, q, w, d) => guardHouse(mb, lod, q, L.S, arm ? lw : 0, s.acc));
  }
  const w = deep ? clamp(wx(a) * green * r.f(0.6, 1.4), 2, 26) : wx(a);
  if ((wx(a) > 7 && r.chance(0.85)) || !deep) {
    let g;
    [g, a] = cut(a, deep && r.chance(0.5) ? L.away : L.near, Math.min(w, wx(a)), 0.6);
    s.put(g, 'b', (mb, lod, q, gw, gd) => greenBed(mb, lod, q, gw, gd, { sign: gw > 5, trees, acc: s.acc }));
  }
  if (!deep || wx(a) < 2.4) return;
  if (wx(a) > 12 && r.chance(0.6)) {
    let g;
    [g, a] = cut(a, r.chance(0.5) ? 'l' : 'r', r.f(3.4, 5.6), 0.5);
    g.z0 = g.z1 - 2;
    s.part((mb, lod, q) => K.at(mb, mx(g), 0, g.z1, PI, () => K.bikeShed(mb, -wx(g) / 2, wx(g) / 2, 0, 0, {}, q, lod)));
  }
  const n = Math.floor(wx(a) / 2.5),
    wd = n * 2.5;
  if (n)
    s.put({ x0: mx(a) - wd / 2, x1: mx(a) + wd / 2, z0: a.z0, z1: a.z1 }, 'f', (mb, lod, q, bw, d) =>
      K.parkedCars(mb, -bw / 2, bw / 2, -d / 2, 0, { fill: 0.72, cars }, q, lod),
    );
}
/** Works out which archetype functions the registry needs from one plan. */
const arch = (id, zh, zones, w, d, floors, floorH, int, plan, o = {}) => {
  const site = (b, r) => {
    const s = new Site(b, r);
    plan(s);
    return s;
  };
  return {
    id: 'ind_' + id,
    zh,
    zones,
    w,
    d,
    floors,
    floorH,
    int,
    slope: undefined,
    ...o,
    build: (b, mb, lod, rng) => site(b, rng).draw(mb, lod),
    far: (b, rng) => site(b, rng).far(),
  };
};

// ================================================================================================ yard furniture (local frame: centre, back at -z)
/** Yellow hatched keep-free area. */
function hatch(mb, x0, z0, x1, z1, hex = YEL) {
  const y = LAYER.MARKING,
    t = 0.12;
  mb.use(hex, M.PLAIN).box(x0, y, z0, x1, y, z0 + t, 'Y');
  mb.box(x0, y, z1 - t, x1, y, z1, 'Y');
  mb.box(x0, y, z0 + t, x0 + t, y, z1 - t, 'Y');
  mb.box(x1 - t, y, z0 + t, x1, y, z1 - t, 'Y');
  const D = z1 - z0 - 2 * t,
    a = x0 + t,
    b = x1 - t,
    n = Math.floor((b - a - D * 0.5) / 1.3);
  for (let i = 0; i < n; i++) {
    const x = a + 0.3 + i * 1.3;
    mb.quad([x, y, z1 - t], [x + 0.18, y, z1 - t], [x + 0.18 + D * 0.5, y, z0 + t], [x + D * 0.5, y, z0 + t]);
  }
}
function greenBed(mb, lod, r, w, d, { sign = false, trees = true, acc = RED } = {}) {
  const h = r.chance(0.35) && d < 3,
    n = trees ? clamp(Math.round(Math.max(w, d) / r.f(6, 9)), w * d > 14 ? 1 : 0, 9) : 0,
    id = r.pick(['tree_round_s', 'tree_zelkova', 'tree_camphor', 'tree_sakura', 'tree_ginkgo']),
    long = w >= d;
  K.plantBed(mb, -w / 2, -d / 2, w / 2, d / 2, 0, { hedge: h }, r, lod);
  for (let i = 0; i < n; i++) {
    const t = ((i + 0.5) / n - 0.5) * (long ? w : d) + r.f(-0.6, 0.6),
      k = r.f(0.42, 0.62);
    K.prop(mb, id, long ? t : 0, 0.1, long ? -d * 0.12 : t, r.f(0, 6), k, i + 1);
  }
  if (sign && !lod) {
    const x = r.f(-0.2, 0.2) * w,
      s = K.signSlot('h', 'industry', r);
    mb.use(0xe6e3dc, M.STONE).cbox(x, 0.14, d / 2 - 0.42, 3.2, 1.05, 0.28, 'xXzZY');
    mb.use(acc, M.PLAIN).cbox(x, 1.19, d / 2 - 0.42, 3.3, 0.1, 0.36, 'xXyYzZ');
    mb.sign('h', s, x, 0.72, d / 2 - 0.255, 2.7, 0.68);
  }
}
function guardHouse(mb, lod, r, S, lw, acc) {
  const w = 2.4,
    d = 2.6;
  mb.use(0xf1eee6, M.PLASTER).cbox(0, 0, 0, w, 2.6, d, lod ? 'xXzZ' : 'xXzZ');
  mb.use(acc, M.PLAIN).cbox(0, 2.6, 0, w + 0.7, 0.25, d + 0.7, 'xXyYzZ');
  if (lod) return;
  for (const a of [0, PI / 2, PI, -PI / 2])
    K.at(mb, 0, 0, 0, a, () => {
      if (a === (S * PI) / 2) K.door(mb, 0.7, 0, w / 2, 0.8, 2.05, { kind: 'glass' });
      K.pane(mb, -0.9, 0.95, 0.15, 2.1, (a === 0 || a === PI ? d : w) / 2 + 0.03);
    });
  if (lw) {
    K.at(mb, S * (w / 2 + 0.75), 0, 0.5, 0, () => {
      mb.use(YEL, M.PLAIN).cbox(0, 0, 0, 0.36, 1.05, 0.36);
      const up = r.chance(0.6),
        n = 6,
        L = lw - 0.8;
      mb.push()
        .translate(0, 0.9, 0.24)
        .rotateZ(up ? S * 1.25 : 0);
      for (let i = 0; i < n; i++) {
        const a = (L * i) / n,
          b = (L * (i + 1)) / n;
        mb.use(i % 2 ? WHITE : RED, M.PLAIN).box(
          S * a,
          -0.05,
          -0.03,
          S * b,
          0.05,
          0.03,
          'yYzZ' + (i === n - 1 ? (S > 0 ? 'X' : 'x') : ''),
        );
      }
      mb.pop();
    });
    K.prop(mb, 'person_guard', S * (w / 2 + 0.6), 0, -0.9, (S * PI) / 2, 1, 3);
  }
}
const WOODP = 0xd3ae82,
  SACK = [0xf4f1ea, 0xe9dcc6, 0xb5d8f2, 0xf2e4d0, 0xcfe0c8];
/** Pallets with goods: stack of n empties or one loaded pallet, 1.2 x 1. */
function pallet(mb, r, x, z, y = 0) {
  const k = r.next(),
    c = r.pick(SACK),
    h = r.f(0.7, 1.35);
  if (k < 0.3) {
    const n = r.i(4, 9);
    mb.use(WOODP, M.WOOD).cbox(x, y, z, 1.2, n * 0.15, 1);
    mb.use(0x8f6a4a, M.PLAIN);
    for (let i = 0; i < n; i += 2) mb.cbox(x, y + i * 0.15 + 0.04, z, 1.24, 0.07, 1.04, 'xXzZ');
  } else {
    mb.use(WOODP, M.WOOD).cbox(x, y, z, 1.2, 0.15, 1);
    if (k < 0.75) mb.use(c, M.PLAIN).cbox(x, y + 0.15, z, 1.1, h, 0.92);
    else
      for (const e of [-0.28, 0.28])
        for (const f of [-0.24, 0.24])
          mb.use(r.pick([0x2f7fc9, RED, 0x3f9a78, 0x8fa6c2]), M.PLAIN).cyl(x + e, y + 0.15, z + f, 0.23, 0.8, 7);
  }
}
/** name: [width, depth, draw(mb, r)] standing at the origin, front +z. */
const ITEMS = {
  pallets: [
    2.7,
    1.2,
    (mb, r) => {
      pallet(mb, r, -0.68, 0);
      pallet(mb, r, 0.68, 0);
    },
  ],
  palletsHigh: [
    2.7,
    2.4,
    (mb, r) => {
      for (const x of [-0.68, 0.68]) for (const z of [-0.6, 0.6]) pallet(mb, r, x, z);
    },
  ],
  drums: [
    2,
    1.4,
    (mb, r) => {
      const c = [0x2f7fc9, RED, 0x3f9a78, YEL, 0xb9c4cc],
        m = r.pick(c);
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 2; j++)
          if (r.chance(0.85))
            mb.use(r.chance(0.8) ? m : r.pick(c), M.METAL_PANEL).cyl(
              -0.63 + i * 0.63,
              0,
              -0.32 + j * 0.63,
              0.29,
              0.88,
              9,
            );
    },
  ],
  ibc: [
    2.4,
    1.2,
    (mb, r) => {
      for (const x of [-0.6, 0.6]) {
        mb.use(0x7d8894, M.PLAIN).cbox(x, 0, 0, 1.1, 0.14, 1);
        mb.use(0xf4f6f6, M.METAL_PANEL).cbox(x, 0.14, 0, 1.04, 1, 0.94);
        mb.use(0x4f5b70).cyl(x, 1.14, 0, 0.12, 0.05, 6);
      }
    },
  ],
  skip: [
    4.2,
    2.1,
    (mb, r) => {
      const c = r.pick([0x3f9a78, 0x2f7fc9, YEL, 0xef8a4a]),
        h = r.f(1.2, 1.9);
      mb.use(c, M.CORRUGATED);
      K.sweep(
        mb,
        K.outline({ x0: -2, z0: -1, x1: 2, z1: 1 }),
        [
          [0, h],
          [0, 0.12],
        ],
        { closed: true, caps: false },
      );
      K.sweep(
        mb.use(mixHex(c, 0xffffff, 0.2), M.PLAIN),
        K.outline({ x0: -2, z0: -1, x1: 2, z1: 1 }),
        [
          [-0.1, h - 0.4],
          [-0.1, h + 0.06],
          [0.06, h + 0.06],
          [0.06, h - 0.06],
        ],
        { closed: true, caps: false },
      );
      heap(
        mb,
        0,
        0,
        h - 0.35,
        1.9,
        0.95,
        0.6,
        r.pick([0xb39a7a, 0x9fa8b2, 0xc9b28f, 0x8f7a6a]),
        r.uint(),
        1,
        r.chance(0.4) ? M.RUST : M.SOIL,
      );
      mb.use(0xb39a7a, M.SOIL).box(-1.9, h - 0.35, -0.9, 1.9, h - 0.35, 0.9, 'Y');
    },
  ],
  gas: [
    2.2,
    1.1,
    (mb, r) => {
      mb.use(0xb9c4cc, M.PLAIN);
      for (const x of [-1, 1]) for (const z of [-0.45, 0.45]) mb.cbox(x, 0, z, 0.06, 1.9, 0.06, 'xXzZ');
      mb.cbox(0, 1.9, 0, 2.2, 0.08, 1.1, 'xXyYzZ');
      for (let i = 0; i < 6; i++) {
        const c = r.pick([0x3f9a78, 0x8fa6c2, RED, 0xf4f4f0, 0x5b6fb5]);
        mb.use(c, M.PLAIN).cyl(-0.8 + i * 0.32, 0, 0, 0.12, 1.4, 7, { cap: false });
        mb.cyl(-0.8 + i * 0.32, 1.4, 0, 0.12, 0.16, 7, { r1: 0.04 });
      }
    },
  ],
  reels: [
    3.4,
    1.4,
    (mb, r) => {
      for (let i = 0; i < 2; i++) {
        const R = r.f(0.55, 0.95),
          x = -0.95 + i * 1.95;
        hcyl(mb.use(WOODP, M.WOOD), x, R, -0.45, R, 0.12, 12);
        hcyl(mb.use(r.pick([DARK, RED, 0x2f7fc9]), M.PLAIN), x, R, -0.33, R * 0.72, 0.6, 10, false);
        hcyl(mb.use(WOODP, M.WOOD), x, R, 0.27, R, 0.12, 12);
      }
    },
  ],
  rack: [
    6.4,
    1.6,
    (mb, r) => {
      mb.use(0x2f7fc9, M.PLAIN);
      for (const x of [-2.6, 0, 2.6]) {
        mb.cbox(x, 0, 0, 0.16, 2.5, 0.16, 'xXzZY');
        for (const y of [0.35, 1.05, 1.75]) mb.cbox(x, y, 0, 0.1, 0.12, 1.5, 'xXyYzZ');
      }
      for (const y of [0.47, 1.17, 1.87])
        for (const e of [-1, 1]) {
          const c = r.pick([0x9fa8b2, 0xb9c4cc, 0xb5705a, 0x8b99a8]),
            n = r.i(1, 2),
            l = r.f(2, 3);
          for (let i = 0; i < n; i++)
            mb.use(c, r.chance(0.3) ? M.RUST : M.PLAIN).box(
              -l,
              y,
              e * (0.2 + i * 0.17),
              l,
              y + 0.1 + 0.04 * i,
              e * (0.31 + i * 0.17),
            );
        }
    },
  ],
  box20: [
    6.2,
    2.5,
    (mb, r) => {
      const c = r.pick([0xe5794f, 0x4a90d0, 0x55a58a, 0xe9ecee, 0xd9a441, 0x8c97c9]);
      container(mb, 0, 0, 0, 6.06, c);
    },
  ],
  hut: [
    5.2,
    2.5,
    (mb, r) => {
      mb.use(0xf1f2f0, M.METAL_PANEL).box(-2.5, 0.12, -1.15, 2.5, 2.6, 1.15, 'xXzZ');
      mb.use(0x8fa6c2, M.PLAIN).box(-2.6, 2.6, -1.25, 2.6, 2.75, 1.25, 'xXyYzZ');
      K.door(mb, -1.6, 0.12, 1.15, 0.85, 2.05, { kind: 'metal', hex: 0x7f93a8, step: true });
      K.windowGeo(mb, 0.4, 0.95, 1.15, 1.6, 1.1, { kind: 'sliding' });
      K.acUnit(mb, 1.9, 0.15, 1.15, { foot: true });
    },
  ],
  toilets: [
    2.4,
    1.2,
    (mb, r) => {
      const c = r.pick([0x4a90d0, 0x3f9a78, 0x8fa6c2]);
      for (const x of [-0.58, 0.58]) {
        mb.use(c, M.PLAIN).cbox(x, 0, 0, 1.05, 2.1, 1.1, 'xXzZ');
        mb.use(0xf4f6f6).cbox(x, 2.1, 0, 1.1, 0.2, 1.16, 'xXyYzZ');
        mb.use(mixHex(c, 0xffffff, 0.35)).box(x - 0.36, 0.12, 0.55, x + 0.36, 1.95, 0.585, 'xXYZ');
      }
    },
  ],
  bins: [
    3,
    1.1,
    (mb, r) => {
      const C = [0x4f9a78, 0x3f7fc4, YEL, 0x7d8894];
      for (let i = 0; i < 2; i++) {
        const x = -0.75 + i * 1.5,
          c = r.pick(C);
        mb.use(c, M.PLAIN).cbox(x, 0.15, 0, 1.3, 0.95, 0.9, 'xXyzZ');
        mb.use(mixHex(c, 0x3a4660, 0.3)).cbox(x, 1.1, 0, 1.36, 0.1, 0.98, 'xXyYzZ');
      }
    },
  ],
  smoke: [
    3.2,
    1.6,
    (mb, r) => {
      mb.use(0x8b99a8, M.PLAIN);
      for (const x of [-1.45, 1.45]) mb.cbox(x, 0, -0.65, 0.09, 2.3, 0.09, 'xXzZ');
      mb.use(0xb5d8f2, M.METAL_PANEL).box(-1.6, 2.3, -0.8, 1.6, 2.4, 0.8, 'xXyYzZ');
      mb.use(0xb98a5e, M.WOOD).box(-1.1, 0.4, -0.5, 0.5, 0.47, -0.1, 'xXyYzZ');
      mb.use(DARK, M.PLAIN);
      for (const x of [-0.9, 0.3]) mb.cbox(x, 0, -0.3, 0.06, 0.4, 0.3, 'xXzZ');
      K.prop(mb, 'vending_machine', 1.02, 0, -0.32);
      if (r.chance(0.7)) K.prop(mb, 'person_worker', -0.4, 0, 0.45, r.f(0, 6), 1, 2);
    },
  ],
  compressor: [
    2.6,
    1.6,
    (mb, r) => {
      mb.use(CONC, M.CONCRETE).cbox(0, 0, 0, 2.6, 0.15, 1.6);
      mb.use(0x9fc0b4, M.METAL_PANEL).cbox(-0.35, 0.15, 0, 1.6, 1.4, 1.2);
      mb.use(0xf4f6f6, M.PLAIN).cyl(0.88, 0.15, 0, 0.32, 1.7, 9, { cap: false });
      mb.sphere(0.88, 1.85, 0, 0.32, 9, 2, { half: true, sy: 0.5 });
      mb.facade(-1.05, 0.63, 0.35, 0.63, 0.45, 1.3, M.LOUVER, 1.4, 0.9, 0x8fb0a4);
    },
  ],
  forklift: [
    2,
    3.4,
    (mb, r) => {
      K.prop(mb, 'forklift', 0, 0, 0, r.pick([0, PI, 0.3, PI / 2]), 1, r.i(1, 99));
    },
  ],
  kei: [
    2.2,
    3.7,
    (mb, r) => {
      K.prop(mb, r.pick(['truck_kei', 'van_delivery']), 0, 0, 0.2, r.pick([0, PI]), 1, r.i(1, 99));
    },
  ],
  coils: [
    4.6,
    1.8,
    (mb, r) => {
      for (let i = 0; i < 3; i++) {
        const x = -1.5 + i * 1.5,
          R = r.f(0.55, 0.7);
        hcyl(mb.use(r.pick([0xb9c4cc, 0xc9d2d8, 0xc98a5e]), M.METAL_PANEL), x, R, -0.6, R, 1.2, 12, false);
        for (const e of [0, 1])
          K.at(mb, x, R, e ? 0.6 : -0.6, e ? 0 : PI, () => {
            K.disc(mb.use(0xa9b4bc, M.PLAIN), 0, 0, 0, R, 12);
            K.disc(mb.use(DARK, M.PLAIN), 0, 0, 0.022, R * 0.4, 8);
          });
      }
    },
  ],
  barrels: [
    2.8,
    1.5,
    (mb, r) => {
      for (let j = 0; j < 2; j++)
        for (let i = 0; i < 4 - j; i++)
          hcyl(
            mb.use(r.pick([WOODP, 0xb9c4cc, 0xc9d2d8]), M.PLAIN),
            -0.96 + i * 0.64 + j * 0.32,
            0.31 + j * 0.55,
            -0.45,
            0.3,
            0.9,
            8,
          );
    },
  ],
  kegs: [
    2.6,
    1.4,
    (mb, r) => {
      for (let i = 0; i < 5; i++)
        for (let j = 0; j < 2; j++) {
          const h = r.i(1, 3) * 0.62;
          mb.use(0xd3dade, M.METAL_PANEL).cyl(-1 + i * 0.5, 0, -0.27 + j * 0.54, 0.22, h, 7);
        }
    },
  ],
  crates: [
    2.6,
    1.3,
    (mb, r) => {
      for (let i = 0; i < 4; i++) {
        const n = r.i(2, 6),
          c = r.pick([YEL, RED, 0x3f9a78, 0x2f7fc9]);
        mb.use(c, M.CORRUGATED).cbox(-0.93 + i * 0.62, 0, 0, 0.56, n * 0.3, 0.95);
      }
    },
  ],
  tank: [
    2.2,
    2,
    (mb, r) => {
      mb.use(CONC, M.CONCRETE).cbox(0, 0, 0, 2.1, 0.2, 1.9);
      tank(mb, 0, 0, 0.2, 0.75, r.f(2.2, 3.6), { hex: r.pick([0xf1f3f2, 0xb5d8f2, 0xe9dcc6]), roof: 'dome', ribs: 2 });
    },
  ],
};
/** Standard container, base centre. */
function container(mb, x, y, z, L, hex, lod = 0) {
  mb.facadeBox(x - L / 2, z - 1.22, x + L / 2, z + 1.22, y, y + 2.59, M.CONTAINER, L, 2.59, hex);
  mb.use(mixHex(hex, 0xffffff, 0.18), M.CORRUGATED).box(
    x - L / 2,
    y + 2.59,
    z - 1.22,
    x + L / 2,
    y + 2.59,
    z + 1.22,
    'Y',
  );
}
/** Things in a row along the back of a strip. dens 0..1. */
function clutter(s, q, back, names, dens = 0.75, deep = false) {
  s.put(
    q,
    back,
    (mb, lod, r, w, d) => {
      if (lod) return;
      const rows = deep && d > 14 ? clamp(Math.floor((d - 4) / 9) + 1, 2, 5) : 1,
        gap = rows > 1 ? (d - 4) / (rows - 1) : 0,
        room = rows > 1 ? Math.min(gap - 4, 5) : d - 0.05; // a deep yard gets several rows with lanes between them
      for (let j = 0; j < rows; j++) {
        let x = -w / 2 + 0.1;
        const z = -d / 2 + 0.05 + j * gap;
        for (let k = 0; k < (coarse ? 9 : j ? 12 : 18); k++) {
          const n = r.pick(names),
            [iw, id, fn] = ITEMS[n],
            sd = r.uint(),
            on = r.chance(j ? dens * 0.7 : dens),
            g = r.f(0.2, 0.9);
          if (x + 1.6 > w / 2) break;
          if (id > room || x + iw > w / 2) {
            x += 0.5;
            continue;
          }
          if (!on) {
            x += r.f(1, 3 + j);
            continue;
          }
          K.at(mb, x + iw / 2, 0, z + id / 2, 0, () => fn(mb, new Rng(sd)));
          x += iw + g;
        }
      }
    },
    0,
  );
}
/** Parked trucks side by side, noses to the open side. */
const TRUCK = {
  truck_kei: [1.48, 3.4],
  truck_box: [2.2, 6.4],
  truck_fridge: [2.2, 6.4],
  garbage_truck: [2.15, 6.6],
  truck_flatbed: [2.5, 8],
  truck_dump: [2.5, 8],
  truck_mixer: [2.5, 8],
  truck_crane: [2.5, 11.4],
  truck_wing: [2.5, 11.9],
  truck_trailer: [2.5, 16.5],
  truck_container: [2.5, 16.5],
  truck_tanker: [2.5, 16.5],
  bus_city: [2.5, 10.5],
  bus_coach: [2.5, 12],
  bus_mini: [2.1, 7],
  bus_double: [2.5, 10.2],
};
function truckBays(s, q, back, ids, { fill = 0.6, bay = 3.6, lines = true } = {}) {
  s.put(q, back, (mb, lod, r, w, d) => {
    const L = ids.filter((i) => TRUCK[i][1] <= d - 0.2),
      n = Math.floor(w / bay + 0.01),
      g = w / Math.max(1, n);
    if (!n) return;
    for (let i = 0; i < n; i++) {
      const on = r.chance(fill),
        id = L.length ? r.pick(L) : null,
        sd = r.i(1, 999),
        j = r.f(0, 0.3),
        out = r.chance(0.6);
      if (on && id)
        K.prop(mb, id, -w / 2 + (i + 0.5) * g, 0, -d / 2 + 0.15 + j + TRUCK[id][1] / 2, out ? 0 : PI, 1, sd);
    }
    if (!lod && lines) {
      mb.use(0xf8f8f4, M.PLAIN);
      for (let i = 0; i <= n; i++) {
        const x = clamp(-w / 2 + i * g, -w / 2 + 0.06, w / 2 - 0.06);
        mb.box(x - 0.06, LAYER.MARKING, -d / 2 + 0.1, x + 0.06, LAYER.MARKING, d / 2, 'Y');
      }
    }
  });
}
/** Heaps between concrete block walls. */
function bunkers(mb, lod, r, w, d, { cols, h = 2.6, mats = [M.GRAVEL], bay = 7 }) {
  const n = Math.max(1, Math.round(w / bay)),
    g = w / n,
    t = 0.5;
  if (lod < 2) {
    mb.use(0xd3d8da, M.CONCRETE).box(-w / 2, 0, -d / 2, w / 2, h, -d / 2 + t, lod ? 'xXzZY' : 'xXzZY');
    for (let i = 0; i <= n; i++) {
      const x = clamp(-w / 2 + i * g, -w / 2 + t / 2 + 0.05, w / 2 - t / 2 - 0.05);
      mb.box(x - t / 2, 0, -d / 2 + t, x + t / 2, h - 0.35, d / 2 - (i % 2 ? 0.8 : 0.2), 'xXZY');
    }
  }
  for (let i = 0; i < n; i++) {
    const k = r.i(0, cols.length - 1),
      f = r.f(0.45, 1),
      sd = r.uint();
    if (f < 0.5) continue;
    const R = (g - t) / 2 - 0.1,
      Rz = Math.min((d - t) / 2 - 0.2, R * 1.5);
    heap(mb, -w / 2 + (i + 0.5) * g, -d / 2 + t + Rz + 0.05, 0, R, Rz, h * f, cols[k], sd, lod, mats[k % mats.length]);
  }
}
/** Weighbridge: steel deck between low ramps with a display post. */
function weighbridge(mb, lod, r, w, d) {
  if (lod) return;
  const W = Math.min(3.2, w - 1.2);
  mb.use(0xb9c4cc, M.METAL_PANEL).cbox(0, 0, 0, W, 0.12, Math.min(d - 0.6, 14), 'xXzZY');
  mb.use(YEL, M.PLAIN);
  for (const e of [-1, 1]) mb.cbox(e * (W / 2 + 0.12), 0, 0, 0.12, 0.3, Math.min(d - 0.6, 14));
  mb.use(0x7d8894).cbox(W / 2 + 0.45, 0, d * 0.2, 0.14, 2.2, 0.14, 'xXzZ');
  mb.cbox(W / 2 + 0.45, 2.2, d * 0.2, 0.5, 0.36, 0.22, 'xXyYzZ');
  mb.use(0xff8a5a, M.EMISSIVE, 140).cbox(W / 2 + 0.45, 2.26, d * 0.2 + 0.11, 0.4, 0.22, 0.03, 'Z');
}
/** Travelling gantry crane across the frame: rails along x, girder along z. */
function gantry(mb, lod, r, w, d, { h = 7, hex = 0xf2b33c } = {}) {
  const x = r.f(-0.25, 0.25) * w,
    z0 = -d / 2 + 0.6,
    z1 = d / 2 - 0.6,
    a = 1.6,
    load = r.chance(0.7),
    lz = r.f(-0.3, 0.3) * d;
  mb.use(hex, M.PLAIN);
  if (lod) {
    mb.box(x - 0.6, h, z0, x + 0.6, h + 0.9, z1, 'xXYyzZ');
    for (const z of [z0, z1]) mb.box(x - a, 0, z - 0.2, x + a, h, z + 0.2, 'zZ');
    return;
  }
  for (const z of [z0, z1]) {
    mb.use(0x7d8894, M.PLAIN).box(-w / 2 + 0.1, 0, z - 0.08, w / 2 - 0.1, 0.1, z + 0.08);
    mb.use(hex, M.PLAIN);
    for (const e of [-1, 1]) K.beam(mb, [x + e * a, 0.55, z], [x + e * 0.4, h + 0.1, z], 0.28, 0.32, false);
    mb.cbox(x, 0.12, z, a * 2 + 0.9, 0.45, 0.4, 'xXyYzZ');
    mb.cbox(x, h * 0.45, z, a * 1.35, 0.2, 0.2, 'yYzZ');
  }
  for (const e of [-0.45, 0.45]) mb.box(x + e - 0.16, h, z0 - 0.5, x + e + 0.16, h + 0.75, z1 + 0.5, 'xXyYzZ');
  mb.use(0x55657e, M.METAL_PANEL).cbox(x, h + 0.75, lz, 1.7, 0.7, 1.5, 'xXyYzZ');
  mb.use(DARK, M.PLAIN);
  const y = load ? h * 0.45 : h * 0.7;
  for (const e of [-0.12, 0.12]) mb.cbox(x + e, y, lz, 0.04, h + 0.75 - y, 0.04, 'xXzZ');
  mb.use(YEL).cbox(x, y - 0.35, lz, 0.45, 0.35, 0.3, 'xXyYzZ');
  if (load) mb.use(0xb5705a, M.RUST).cbox(x, y - 0.75, lz, Math.min(6, w * 0.4), 0.3, 0.32, 'xXyYzZ');
}
/** Grab excavator / material handler, arm towards +z rotated by yaw. */
function handler(mb, lod, r, hex = 0xef8a4a, swing = 0.9) {
  const y = r.f(-0.9, swing);
  mb.use(DARK, M.PLAIN);
  for (const e of [-1, 1]) mb.cbox(e * 1.05, 0, 0, 0.6, 0.8, 3.6);
  K.at(mb, 0, 0, 0, y, () => {
    mb.use(hex, M.PLAIN).cbox(0, 0.95, -0.7, 2.5, 1.35, 3, 'xXyYzZ');
    mb.use(0x9cc7ea, M.GLASS).cbox(-0.75, 2.3, 0.35, 0.95, 1.5, 1.3);
    mb.use(hex, M.PLAIN);
    K.beam(mb, [0.35, 2.1, 0.3], [0.35, 6.4, 2.9], 0.4, 0.55);
    K.beam(mb, [0.35, 6.3, 2.8], [0.35, 4.6, 6.2], 0.3, 0.42);
    if (lod) return;
    mb.use(0xb9c4cc);
    K.beam(mb, [0.35, 2.2, 1.1], [0.35, 4.6, 2.3], 0.14, 0.14, false);
    mb.use(DARK);
    mb.cbox(0.35, 3.1, 6.2, 0.08, 1.5, 0.08, 'xXzZ');
    mb.cyl(0.35, 2.75, 6.2, 0.75, 0.35, 10, { capBottom: true });
    mb.use(0xb5705a, M.RUST);
    for (let i = 0; i < 4; i++)
      K.at(mb, 0.35 + r.f(-0.4, 0.4), 2.4 - i * 0.12, 6.2 + r.f(-0.4, 0.4), r.f(0, 3), () =>
        mb.cbox(0, 0, 0, 0.9, 0.24, 0.3, 'xXyYzZ'),
      );
  });
}

// ================================================================================================ halls, offices
/** Wall make-ups from bottom to top: [y0, y1, material, colour, bay, storey]. */
const SKIN = {
  metal: (s, H) =>
    H < 5
      ? [
          [0, 0.9, M.CONCRETE, CONC],
          [0.9, H, M.CORRUGATED, s.wall],
        ]
      : [
          [0, 0.9, M.CONCRETE, CONC],
          [0.9, H - 2.5, M.CORRUGATED, s.wall],
          [H - 2.5, H - 1.1, M.WIN_INDUSTRIAL, s.wall, 4, 1.4],
          [H - 1.1, H, M.CORRUGATED, s.wall],
        ],
  two: (s, H) => [
    [0, 0.5, M.CONCRETE, CONC],
    [0.5, H * 0.45, M.CORRUGATED, mixHex(s.roof, s.wall, 0.35)],
    [H * 0.45, H, M.CORRUGATED, s.wall],
  ],
  panel: (s, H) => [
    [0, 0.4, M.CONCRETE, CONC],
    [0.4, H, M.METAL_PANEL, mixHex(s.wall, 0xf8f6f0, 0.4)],
  ],
  clean: (s, H) => [
    [0, 0.4, M.CONCRETE, CONC],
    [0.4, H * 0.62, M.METAL_PANEL, mixHex(s.wall, 0xf8f6f0, 0.5)],
    [H * 0.62, H, M.METAL_PANEL, mixHex(s.acc, s.wall, 0.55)],
  ],
  brick: (s, H) => {
    const c = (s.brick ??= s.r.pick(BRICK));
    return [
      [0, 0.8, M.STONE, 0xc9ced0],
      [0.8, H - 0.9, M.WIN_INDUSTRIAL, c, 3.6, 4.2],
      [H - 0.9, H, M.BRICK, c],
    ];
  },
  frame: (s, H, fh) => [[0, H, M.WIN_INDUSTRIAL, s.wall, 4.5, fh]],
  block: (s, H) => [
    [0, H * 0.55, M.BRICK, mixHex(0xe0ddd4, s.wall, 0.4)],
    [H * 0.55, Math.min(H * 0.55 + 1.6, H - 0.5), M.WIN_INDUSTRIAL, s.wall, 3, 1.6],
    [Math.min(H * 0.55 + 1.6, H - 0.5), H, M.PLASTER, s.wall],
  ],
};
/** Things on walls. Each one gets its bay: fn(mb, w free width, H wall height, r, s), wall frame with x = 0 in the middle of the bay. need = room in front. */
const WALLIT = {
  none: [0, () => {}],
  roller: [
    0.8,
    (mb, w, H, r, s) => {
      const W = Math.min(w, r.f(3.2, 4.8)),
        h = clamp(W * 1.02, 2.8, H - 1.2);
      K.rollerDoor(mb, -W / 2, W / 2, 0, 0, h, {
        hex: r.pick([0xc3ccd2, 0xd9dfe4, s.acc, 0x9fb4c4, 0x8fb59a]),
        open: r.chance(0.35) ? r.f(0.35, 0.9) : 0,
      });
      mb.use(YEL, M.PLAIN);
      for (const e of [-1, 1]) mb.cyl(e * (W / 2 + 0.22), 0, 0.5, 0.09, 1, 5);
      if (w > W + 0.9 && h < H - 1.5) K.lampWall(mb, 0, h + 0.25, 0, 'arm');
    },
  ],
  door: [
    0.6,
    (mb, w, H, r, s) => {
      K.door(mb, 0, 0, 0, 0.95, 2.1, {
        kind: 'metal',
        hex: r.pick([0x7f93a8, s.acc, 0x9fb4c4]),
        canopy: r.chance(0.6),
        lamp: true,
      });
      if (w > 3.2) K.cableBox(mb, 1.3, 0.7, 0);
    },
  ],
  louver: [
    0.1,
    (mb, w, H, r) => {
      const W = Math.min(w, r.f(1.4, 3)),
        h = r.f(0.9, 1.6),
        y = Math.min(r.f(1.2, 2.6), H - h - 0.6);
      mb.use(0xc3ccd2, M.PLAIN).box(-W / 2, y, 0, W / 2, y + h, 0.06, 'xXyY');
      mb.facade(-W / 2, 0.06, W / 2, 0.06, y, y + h, M.LOUVER, W, h, 0xc9d2d8);
    },
  ],
  window: [
    0.2,
    (mb, w, H, r) => {
      const n = w > 4 ? 2 : 1;
      for (let i = 0; i < n; i++)
        K.windowGeo(mb, (i - (n - 1) / 2) * 1.9, 1.1, 0, 1.5, 1.2, { kind: r.pick(['sliding', 'grid']) });
    },
  ],
  fans: [
    0.7,
    (mb, w, H, r) => {
      const n = w > 3.2 ? 2 : 1,
        y = Math.min(H - 1.9, 3.1);
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * 1.6;
        mb.use(0xb9c4cc, M.PLAIN).box(x - 0.55, y, 0, x + 0.55, y + 1.1, 0.35, 'xXyYZ');
        K.disc(mb.use(DARK, M.PLAIN), x, y + 0.55, 0.375, 0.42, 10);
        K.disc(mb.use(0xd3dade, M.PLAIN), x, y + 0.55, 0.4, 0.12, 6);
      }
    },
  ],
  duct: [
    0.8,
    (mb, w, H, r, s, band) => {
      let a = r.f(1.4, 2.4);
      const e = H - 0.5,
        n = clamp(Math.round((e - a) / 1.8), 1, 12),
        hit = () =>
          Array.from({ length: n }, (_, i) => lerp(a, e, (i + 1) / (n + 1))).some((v) =>
            band.some((c) => Math.abs(v - c) < 0.02 || Math.abs(v + 0.05 - c) < 0.02),
          );
      for (let i = 0; i < 9 && band && hit(); i++) a += 0.06;
      K.ductRiser(mb, 0, 0, a, e, { w: 0.6 });
      if (w > 2.4) K.vent(mb, 1, 2.2, 0, { kind: 'hood' });
    },
  ],
  pipes: [
    0.4,
    (mb, w, H, r) => {
      K.pipeRun(mb, 0, 0.1, H - 0.5, 0, {
        r: 0.07,
        n: coarse ? 1 : r.i(1, 3),
        gap: 0.24,
        hex: r.pick([0xb9c4cc, 0xd3a93a, 0x8fb59a]),
      });
      if (w > 2.6) K.meterBoxes(mb, 1.1, 1.1, 0, 2);
    },
  ],
  ac: [
    0.6,
    (mb, w, H, r) => {
      const n = clamp(Math.floor(w / 1.1), 1, 3);
      for (let i = 0; i < n; i++) K.acUnit(mb, (i - (n - 1) / 2) * 1.05, 0.12, 0, { foot: true });
      if (r.chance(0.6)) K.windowGeo(mb, 0, 1.5, 0, 1.5, 1, { kind: 'sliding' });
    },
  ],
  ladder: [
    1,
    (mb, w, H) => {
      climb(mb, 0.3, H + 0.9, 0);
    },
  ],
  silo: [
    2.4,
    (mb, w, H, r) => {
      const R = Math.min(0.95, w / 2 - 0.1),
        h = Math.min(H + 1.5, r.f(5, 7.5));
      tank(mb, 0, R + 0.25, 0, R, h, { hex: r.pick([0xf1f3f2, 0xb5d8f2, 0xe9dcc6]), legs: 1.7, ribs: 2, roof: 'cone' });
      pipe(
        mb.use(0xb9c4cc, M.PLAIN),
        [
          [R + 0.12, 0.6, R],
          [R + 0.12, h - 0.4, R],
        ],
        0.06,
        5,
      );
    },
  ],
  cyclone: [
    2.6,
    (mb, w, H, r) => {
      const y = 3.2,
        R = 0.8,
        z = 1.3;
      mb.use(STEEL, M.PLAIN);
      for (const a of [-1, 1]) for (const c of [-1, 1]) mb.cbox(a * 0.7, 0, z + c * 0.7, 0.1, y + 0.4, 0.1, 'xXzZ');
      mb.use(0xb5c4d0, M.METAL_PANEL).cyl(0, y - 1.7, z, 0.16, 1.7, 10, { r1: R, cap: false, capBottom: true });
      mb.cyl(0, y, z, R, 1.5, 10);
      mb.cyl(0, y + 1.5, z, 0.3, 0.8, 8);
      pipe(
        mb,
        [
          [R * 0.7, y + 1.1, z],
          [R * 0.7, y + 1.1, 0.02],
        ],
        0.24,
        7,
      );
      mb.use(0x4f9a78, M.PLAIN).cbox(0, 0, z, 0.9, 1, 0.9);
    },
  ],
  patch: [
    0.1,
    (mb, w, H, r, s, bd) => {
      const W = Math.min(w, r.f(1.2, 3.4)),
        h0 = r.f(1.4, 2.6),
        y = r.f(0.95, Math.max(1, H - h0 - 1)),
        h = bd && y + h0 > bd[0] - 0.05 ? bd[0] - 0.05 - y : h0;
      /* ends below the coloured band */ if (h < 0.5) return;
      mb.use(r.chance(s.old ? 0.6 : 0) ? 0xb98a6a : mixHex(s.wall, 0x8fa6c2, 0.3), s.old ? M.RUST : M.CORRUGATED).box(
        -W / 2,
        y,
        0,
        W / 2,
        y + h,
        0.04,
        'xXyYZ',
      );
    },
  ],
};
const ROLE = {
  work: [['roller', 'roller', 'door', 'window', 'fans', 'louver', 'silo', 'cyclone'], 1],
  side: [['roller', 'door', 'louver', 'duct', 'pipes', 'fans', 'ac', 'none', 'window'], 0.9],
  back: [['louver', 'duct', 'pipes', 'ac', 'fans', 'none', 'ladder', 'patch', 'door'], 0.8],
  lane: [['roller', 'door', 'louver', 'duct', 'pipes', 'fans', 'silo', 'cyclone', 'window'], 0.9],
  blank: [['none', 'none', 'none', 'louver', 'pipes', 'ladder'], 0.6],
  doors: [['roller'], 1],
  plant: [['silo', 'duct', 'pipes', 'cyclone', 'roller', 'louver'], 1],
};
const sideU = (q, side, x0, x1) =>
  ({ f: [x0 - q.x0, x1 - q.x0], b: [q.x1 - x1, q.x1 - x0], r: [q.z1 - x1, q.z1 - x0], l: [x0 - q.z0, x1 - q.z0] })[
    side
  ];
/**
 * A hall on rectangle q. skin: SKIN key or function, sides: { f: role, ... }, skip: { f: [[x0, x1], ...] } wall parts covered by something else (x on front and back, z on the sides), dock: { side, a, b, h, ids, depth } row of truck docks,
 * roof: { kind: span | saw | flat | barrel, ... }, sign: side of the name board, stripe: coloured band, piers: pilasters between the bays, fh: storey of the window pattern.
 */
function hall(
  s,
  q,
  {
    H = 6,
    skin = 'metal',
    fh = 4.5,
    roof = {},
    sides = {},
    skip = {},
    dock,
    sign,
    stripe,
    piers,
    bay = 5.6,
    max = 2,
  } = {},
) {
  const bands = typeof skin === 'function' ? skin(s, H, fh) : SKIN[skin](s, H, fh),
    R = { kind: 'span', hex: s.roof, ...roof },
    sd = s.r.uint(),
    rise = R.rise ?? (R.kind === 'flat' ? 0.9 : 2),
    top = bands[bands.length - 1],
    main = bands.reduce((a, c) => (c[1] - c[0] > a[1] - a[0] ? c : a)),
    sk = { f: [], r: [], b: [], l: [] };
  for (const k in skip) for (const [a, c] of skip[k]) sk[k].push(sideU(q, k, a, c));
  R.bare = [...'frbl'].filter((k) => sk[k].some(([a, c]) => a < 0.3 && c > slen(q, k) - 0.3)).join('');
  if (!q || wx(q) < 1 || dz(q) < 1) return;
  const SL = sign ? slen(q, sign) : 0,
    sw = Math.min(clamp(SL * 0.34, 2.6, 9), H * 0.8),
    sy0 = H - sw / 4 - 0.35,
    bh = Math.min(0.7, H * 0.09),
    bandY = () => s.bandLevel(q, stripe === true ? H * 0.8 : stripe, bh);
  if (dock && dock.side === 'f' && s.stripZ !== undefined)
    dock = {
      ...dock,
      room: Math.min(dock.room ?? 99, s.stripZ - q.z1),
      ...(s.stripZ < q.z1 + 2.2 ? { depth: 0 } : {}),
    }; // the strip along the street starts there
  if (R.kind === 'flat') s.flats.push({ q, ys: [H, H + rise - 0.08, H + rise] });
  s.holes.push(q);
  s.solid(q, H + rise * (R.kind === 'flat' ? 1 : 0.55), main[3], R.hex);
  if (dock)
    sk[dock.side].push([sideU(q, dock.side, dock.a, dock.b)[0] - 0.3, sideU(q, dock.side, dock.a, dock.b)[1] + 1.9]);
  s.part((mb, lod) => {
    for (const k of 'frbl')
      if (lod > 1) wall(mb, q, k, -s.drop, H, main[2], main[3], main[4] ?? 5, main[5] ?? 5);
      else for (const [y0, y1, m, h, by, f] of bands) wall(mb, q, k, y0, y1, m, h, by, f ?? y1 - y0);
    roofOn(
      mb,
      q,
      H,
      { ...R, rise, avoid: s.chims, wallHex: top[3], wallMat: top[2] >= 40 ? M.PLASTER : top[2] },
      sd,
      lod,
    );
    if (stripe && lod < 2) K.bands(mb, q, [bandY()], { h: bh, d: lod ? 0.2 : 0.09, hex: s.acc, mat: M.PLAIN }, 0);
  }, max);
  const X = { f: s.Z - q.z1, b: q.z0 + s.Z, l: q.x0 + s.X, r: s.X - q.x1 };
  for (const k of 'frbl') {
    const role = ROLE[sides[k] ?? 'blank'],
      room = (s.room?.[k] ?? X[k]) - 0.3;
    s.part((mb, lod, r) => {
      if (lod && !role[0].includes('roller')) return;
      K.onSide(mb, q, k, (L) => {
        const n = clamp(Math.round(L / bay), 1, piers ? 20 : 11),
          p = L / n;
        if (piers && !lod) {
          mb.use(mixHex(main[3], 0xffffff, 0.12), main[2] >= 40 ? M.PLASTER : main[2]);
          for (let i = 0; i <= n; i++) {
            const x = clamp(i * p, 0.29, L - 0.29);
            if (!sk[k].some(([u, v]) => v > x - 0.4 && u < x + 0.4))
              mb.box(x - 0.25, 0, 0, x + 0.25, H - 0.05, 0.16, 'xXYZ');
          }
        }
        for (let i = 0; i < n; i++) {
          const pick = r.pick(role[0]),
            name = k === sign && /silo|cyclone|ladder/.test(pick) ? 'door' : pick,
            top2 = k !== sign ? H : name === 'roller' ? sy0 + 0.55 : sy0 - 0.1,
            on = r.chance(role[1]),
            sd2 = r.uint(),
            a = i * p,
            c = a + p;
          if (
            !on ||
            (coarse && i % 3 === 2 && !lod && name !== 'roller') ||
            sk[k].some(([u, v]) => v > a + 0.1 && u < c - 0.1)
          )
            continue;
          const [need, fn] = WALLIT[name];
          if (
            need > room ||
            (lod && name !== 'roller') ||
            (/roller|door/.test(name) &&
              s.chims?.some((h) => {
                const [x, z] = {
                    f: [q.x0 + a + p / 2, q.z1 + 1],
                    b: [q.x1 - a - p / 2, q.z0 - 1],
                    l: [q.x0 - 1, q.z0 + a + p / 2],
                    r: [q.x1 + 1, q.z1 - a - p / 2],
                  }[k],
                  e = k === 'f' || k === 'b' ? [2, 1] : [1, 2];
                return h.x0 < x + e[0] && h.x1 > x - e[0] && h.z0 < z + e[1] && h.z1 > z - e[1];
              }))
          )
            continue;
          const q2 = new Rng(sd2);
          if (lod) {
            const W = Math.min(p - 0.9, q2.f(3.2, 4.8));
            K.rollerDoor(
              mb,
              a + p / 2 - W / 2,
              a + p / 2 + W / 2,
              0,
              0,
              clamp(W * 1.02, 2.8, top2 - 1.2),
              { hex: q2.pick([0xc3ccd2, 0xd9dfe4, s.acc, 0x9fb4c4, 0x8fb59a]) },
              1,
            );
            continue;
          }
          K.at(mb, a + p / 2, 0, 0, 0, () =>
            fn(mb, p - (piers ? 1.15 : 0.9), top2, q2, s, stripe ? [bandY(), bandY() + bh] : null),
          );
        }
      });
    });
  }
  if (dock)
    s.part((mb, lod, r) =>
      K.onSide(mb, q, dock.side, () => {
        const [u0, u1] = sideU(q, dock.side, dock.a, dock.b),
          L = u1 - u0,
          n = Math.max(1, Math.round(L / 4.2)),
          dp = dock.depth ?? 1.6;
        if (L < 3.4) return;
        K.loadingDock(
          mb,
          u0,
          u1,
          0,
          0,
          { n, depth: dp, dockH: 1.1, doorH: Math.min(3, H - 1.8), canopyHex: mixHex(s.roof, 0xffffff, 0.2) },
          r,
          lod,
        );
        const ids = (dock.ids ?? ['truck_box', 'truck_wing', 'truck_fridge']).filter(
          (i) => TRUCK[i][1] < (dock.room ?? 99) - dp - 0.3,
        );
        for (let i = 0; i < n; i++) {
          const on = r.chance(0.5),
            id = ids.length ? r.pick(ids) : null,
            t = r.i(1, 999);
          if (on && id) K.prop(mb, id, u0 + ((i + 0.5) * L) / n, 0, dp + 0.2 + TRUCK[id][1] / 2, 0, 1, t);
          if (!lod && !on && r.chance(0.6) && L > 6)
            K.at(mb, u0 + ((i + 0.5) * L) / n - 0.4, 1.1, 0.95, 0, () => pallet(mb, r, 0, 0, 0));
        }
      }),
    );
  if (sign)
    s.part((mb, lod, r) =>
      K.onSide(mb, q, sign, (L) => {
        const w = sw,
          h = w / 4;
        let y = sy0;
        if (y < 2.6) return;
        if (stripe) {
          const e = bandY();
          while (Math.abs(y - e) < 0.03 || Math.abs(y + h - e - bh) < 0.03) y -= 0.04;
        }
        K.fasciaSign(
          mb,
          L * r.pick([0.3, 0.5, 0.7]),
          y,
          0,
          w,
          h,
          { group: 'industry', lamps: r.chance(0.5), d: piers ? 0.26 : 0.14 },
          r,
          lod,
        );
      }),
    );
}
/** Small ridge skylight with a kerb. */
function ridge(mb, x0, z0, x1, z1, y, lod) {
  const X = x1 - x0 > z1 - z0,
    h = 0.7,
    k = 0.35,
    a = y + k,
    cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2;
  if (!lod) mb.use(0xe3e8ec, M.PLAIN).box(x0, y, z0, x1, a, z1, 'xXzZ');
  else {
    mb.use(0xcfe6f0, M.GLASS).box(x0, y, z0, x1, a, z1, 'xXzZY');
    return;
  }
  mb.use(0xcfe6f0, M.GLASS);
  if (X) {
    mb.quad([x0, a, z1], [x1, a, z1], [x1, a + h, cz], [x0, a + h, cz]);
    mb.quad([x1, a, z0], [x0, a, z0], [x0, a + h, cz], [x1, a + h, cz]);
    mb.tri([x1, a, z1], [x1, a, z0], [x1, a + h, cz]);
    mb.tri([x0, a, z0], [x0, a, z1], [x0, a + h, cz]);
  } else {
    mb.quad([x1, a, z1], [x1, a, z0], [cx, a + h, z0], [cx, a + h, z1]);
    mb.quad([x0, a, z0], [x0, a, z1], [cx, a + h, z1], [cx, a + h, z0]);
    mb.tri([x0, a, z1], [x1, a, z1], [cx, a + h, z1]);
    mb.tri([x1, a, z0], [x0, a, z0], [cx, a + h, z0]);
  }
}
/** Rows of solar panels on a flat roof. */
function solar(mb, q, y, lod) {
  const n = clamp(Math.floor(dz(q) / 2.6), 1, lod ? 5 : 12),
    p = dz(q) / n,
    l = Math.min(p * 0.72, 4);
  for (let i = 0; i < n; i++) {
    const a = q.z0 + i * p + 0.1,
      b = a + l,
      t = y + 0.3 + l * 0.22,
      u = y + 0.3;
    mb.use(0x5f86b8, M.SOLAR).quad([q.x0, u, b], [q.x1, u, b], [q.x1, t, a], [q.x0, t, a]);
    if (lod) continue;
    mb.use(0xb9c4cc, M.PLAIN).box(q.x0, y, a, q.x1, t, a, 'z');
    mb.box(q.x0, y, b, q.x1, u, b, 'Z');
    for (const [x, e] of [
      [q.x0, -1],
      [q.x1, 1],
    ]) {
      const P = [
        [x, y, b],
        [x, y, a],
        [x, t, a],
        [x, u, b],
      ];
      mb.quad(...(e > 0 ? P : P.reverse()));
    }
  }
}
function roofOn(mb, q, H, R, seed, lod) {
  const r = new Rng(seed),
    { kind, rise, hex, wallHex, wallMat } = R;
  if (kind === 'span')
    return spanRoof(mb, q, H, { ...R, n: lod > 1 ? Math.min(R.n || 1, 4) : R.n || 1 }, r.uint(), lod);
  if (kind === 'saw') {
    K.sawtooth(
      mb,
      q.x0,
      q.z0,
      q.x1,
      q.z1,
      H,
      {
        n: clamp(Math.round((R.axis === 'z' ? dz(q) : wx(q)) / (R.step ?? 6)), 2, 14),
        rise,
        axis: R.axis || 'x',
        hex,
        wall: wallHex,
      },
      lod,
    );
    return;
  }
  if (kind === 'barrel') {
    K.barrelRoof(
      mb,
      q.x0,
      q.z0,
      q.x1,
      q.z1,
      H,
      { rise, axis: R.axis || 'x', hex, wall: wallHex, ribs: 6, over: R.bare ? 0 : 0.25 },
      lod,
    );
    return;
  }
  K.parapet(
    mb,
    q,
    H,
    { kind: R.edge ?? 'coping', h: rise, hex: wallHex, mat: wallMat, roof: hex, roofMat: R.mat ?? M.ROOF_FLAT },
    lod,
  );
  if (lod > 1) return;
  let I = grow(q, -1.1),
    g = R.gear ?? ['sky', 'plant'];
  for (const a of R.avoid || [])
    if (a.x0 < I.x1 && a.x1 > I.x0 && a.z0 < I.z1 && a.z1 > I.z0) {
      if (a.z1 - I.z0 < I.z1 - a.z0) I = { ...I, z0: a.z1 };
      else I = { ...I, z1: a.z0 };
    }
  /* a chimney stands in the roof */ if (wx(I) < 2.5 || dz(I) < 2.5) return;
  for (let i = 0; i < g.length; i++) {
    const last = i === g.length - 1,
      X = wx(I) > dz(I);
    let c = I;
    if (!last) {
      const f = r.f(0.35, 0.6);
      [c, I] = cut(I, X ? r.pick(['l', 'r']) : r.pick(['f', 'b']), (X ? wx(I) : dz(I)) * f, 0.8);
    }
    if (wx(c) < 2 || dz(c) < 2) continue;
    if (g[i] === 'solar') solar(mb, c, H, lod);
    else if (g[i] === 'sky') {
      const m = clamp(Math.floor(wx(c) / 6), 1, 6),
        n = clamp(Math.floor(dz(c) / 8), 1, 4);
      if (lod && m * n > 6) continue;
      for (let a = 0; a < m; a++)
        for (let b = 0; b < n; b++) {
          const x = lerp(c.x0, c.x1, (a + 0.5) / m),
            z = lerp(c.z0, c.z1, (b + 0.5) / n),
            l = Math.min(5, (dz(c) / n) * 0.7);
          ridge(mb, x - 0.8, z - l / 2, x + 0.8, z + l / 2, H, lod);
        }
    } else if (g[i] === 'stacks') {
      const m = clamp(Math.round(wx(c) / 4), 1, 6);
      for (let a = 0; a < m; a++) {
        const x = lerp(c.x0, c.x1, (a + 0.5) / m),
          z = lerp(c.z0 + 0.8, c.z1 - 0.8, r.next()),
          h = r.f(1.6, 4),
          R2 = r.f(0.25, 0.55);
        mb.use(0xc9d2d8, M.METAL_PANEL).cyl(x, H, z, R2, h, lod ? 5 : 9, { cap: !!lod });
        if (!lod) {
          mb.cyl(x, H + h, z, R2 + 0.22, 0.3, 10, { r1: 0.05, capBottom: true });
          mb.cbox(x, H, z, R2 * 2.6, 0.35, R2 * 2.6);
        }
      }
    } else if (!lod || (wx(c) * dz(c) > 200 && !coarse))
      K.roofClutter(
        mb,
        c.x0,
        c.z0,
        c.x1,
        c.z1,
        H,
        r,
        { rig: false, big: wx(c) * dz(c) > 90, density: 0.7, home: false, hex: wallHex, margin: 0.2, max: 4 },
        lod,
      );
  }
}
/** Office wing with entrance on its side `face`. floors at 3.4 m. */
function office(s, q, floors, { face = 'f', fh = 3.4, back, style, y1, room = 3 } = {}) {
  if (!q || wx(q) < 3 || dz(q) < 3) return;
  const { r } = s,
    H = floors * fh + 0.5,
    st = style ?? r.pick(['ribbon', 'punched', 'glass', 'tile']),
    mat = { ribbon: M.WIN_RIBBON, punched: M.WIN_PUNCHED, glass: M.CURTAIN_GRID, tile: M.WIN_BAND_BRICK }[st],
    hex = { ribbon: 0xf1eee6, punched: s.wall, glass: 0xb5d8f2, tile: 0xe2a77a }[st],
    edge = r.pick(['coping', 'curb', 'rail']),
    solid = r.chance(0.4),
    shift = r.f(0.3, 0.7);
  const dp = face === 'f' ? s.porch(q.z1, Math.min(room - 0.6, 2.2)) : Math.min(room - 0.6, 2.2);
  s.flats.push({
    q,
    ys: [
      H,
      H + 0.72,
      H + 0.8,
      ...(edge === 'rail'
        ? [0.28, 0.95, 1, 0.352, 0.387, 0.525, 0.56, 0.698, 0.733, 0.87, 0.905].map((v) => H + v)
        : []),
    ],
  });
  s.holes.push(q);
  s.solid(q, H + 0.8, hex, 0xc3ccd2);
  s.part((mb, lod, e) => {
    for (const k of 'frbl') {
      if (lod > 1) wall(mb, q, k, -s.drop, H, k === back ? M.PLASTER : mat, hex, 3.2, fh);
      else {
        wall(mb, q, k, 0, 0.5, M.STONE, 0xd3d8da);
        wall(mb, q, k, 0.5, H, k === back ? M.PLASTER : k === face || !solid ? mat : M.WIN_SMALL, hex, 3.2, fh);
      }
    }
    K.parapet(mb, q, H, { kind: edge, h: s.bandLevel(q, H + 0.8, -0.08) - H, hex, roof: 0xc3ccd2 }, lod);
    /* the coping is never level with the roof of the hall behind */ if (lod < 2)
      K.roofClutter(mb, q.x0, q.z0, q.x1, q.z1, H, e, { rig: false, density: 0.6, hex, home: false, max: 4 }, lod);
  }, 2);
  s.part((mb, lod, e) =>
    K.onSide(mb, q, face, (L) => {
      const w = clamp(L * 0.3, 2.2, 5);
      K.entrance(
        mb,
        clamp(L * shift, w / 2 + 0.7, L - w / 2 - 0.7),
        0,
        0,
        {
          kind: L > 9 && room > 3.5 && dp > 1.6 ? 'lobby' : 'apartment',
          w: L > 9 ? w : 2.2,
          h: Math.min(3.4, H - 1),
          depth: dp,
          accent: s.acc,
          sign: true,
          group: 'industry',
          plants: dp > 1.7,
        },
        e,
        lod,
      );
    }),
  );
}

// ================================================================================================ plant
/** Bunded group of tanks filling a rectangle: rows of n tanks. */
function tankGroup(
  s,
  q,
  {
    rMax = 8,
    h = [6, 12],
    hexes = [0xf1f3f2],
    roof,
    bund = true,
    stair = true,
    stripe,
    gap = 1.6,
    max = 2,
    fill = 0.92,
    ribs = 1,
  } = {},
) {
  const { r } = s,
    I = grow(q, bund ? -1.1 : -0.3),
    R0 = Math.min(rMax * r.f(0.85, 1), wx(I) / 2, dz(I) / 2);
  if (R0 < 0.8) return;
  const nx = Math.max(1, Math.floor((wx(I) + gap) / (2 * R0 + gap))),
    nz = Math.max(1, Math.floor((dz(I) + gap) / (2 * R0 + gap))),
    px = wx(I) / nx,
    pz = dz(I) / nz;
  if (bund) {
    s.area(q, 'concrete', { hex: 0xc4ccd0 });
    s.part((mb, lod) => {
      if (lod) return;
      K.strip(mb.use(0xd3d8da, M.CONCRETE), K.outline(grow(q, -0.2)), 0.25, 0, 0.8, { closed: true });
      K.at(mb, mx(q), 0, q.z1 - 0.2, 0, () => {
        mb.use(YEL, M.PLAIN);
        for (const e of [-1, 1]) for (const z of [-0.6, 0.6]) mb.cbox(e * 0.55, 0, z, 0.06, 1.7, 0.06, 'xXzZ');
        mb.use(STEEL).cbox(0, 0.85, 0, 1.2, 0.08, 1.4, 'xXyYzZ');
      });
    });
  }
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const on = r.chance(fill) || nx * nz < 3,
        k = r.f(0.86, 1),
        H = r.f(...h),
        hex = r.pick(hexes),
        rf = roof ?? r.pick(['cone', 'dome', 'flat']),
        sr = stripe && r.chance(0.6) ? s.acc : undefined,
        a0 = r.f(0, 6);
      if (!on) continue;
      const x = I.x0 + (i + 0.5) * px,
        z = I.z0 + (j + 0.5) * pz,
        R = R0 * k;
      if (R > 3)
        s.solid({ x0: x - R * 0.88, x1: x + R * 0.88, z0: z - R * 0.88, z1: z + R * 0.88 }, H + R * 0.1, hex, hex);
      s.part(
        (mb, lod) =>
          tank(mb, x, z, 0, R, H, { hex, roof: rf, stripe: sr, stair: stair && R > 1.6, ribs, a0 }, lod, s.drop),
        max,
        R * R * H,
        R > 4 ? 21 : 15,
      );
    }
}
/** Row of silos on legs with a filling bridge. */
function siloRow(s, q, { R, h, hexes, legs = 3, along } = {}) {
  const { r } = s,
    X = (along ?? (wx(q) >= dz(q) ? 'x' : 'z')) === 'x',
    L = X ? wx(q) : dz(q),
    W = X ? dz(q) : wx(q),
    rr = Math.min(R, W / 2 - 0.2, L / 2 - 0.2),
    n = clamp(Math.floor(L / (2 * rr + 0.35)), 1, 8),
    p = Math.min(L / n, 2 * rr + 1.2),
    hex = r.pick(hexes ?? [0xf1f3f2, 0xe3e8ec, 0xb5d8f2]),
    st = r.chance(0.6) ? s.acc : undefined,
    c = X ? mx(q) : mz(q),
    o = X ? mz(q) : mx(q);
  for (let i = 0; i < n; i++) {
    const u = c + (i - (n - 1) / 2) * p;
    s.part(
      (mb, lod) =>
        tank(mb, X ? u : o, X ? o : u, 0, rr, h, { hex, legs, roof: 'cone', stripe: st, ribs: 1 }, lod, s.drop),
      2,
      rr * rr * h * (i % 2 ? 1 : 0.4),
    );
  }
  const l = ((n - 1) * p) / 2,
    P = (u) => (X ? [u, o] : [o, u]);
  s.solid(
    X
      ? { x0: c - l - rr, x1: c + l + rr, z0: o - rr, z1: o + rr }
      : { x0: o - rr, x1: o + rr, z0: c - l - rr, z1: c + l + rr },
    h,
    hex,
    hex,
  );
  if (n > 1)
    s.part((mb, lod) => {
      const y = h + rr * 0.26 + 0.15,
        a = P(c - l - 0.6),
        b = P(c + l + 0.6);
      K.beam(mb.use(STEEL, M.PLAIN), [a[0], y, a[1]], [b[0], y, b[1]], 0.9, 0.14);
      if (lod) return;
      K.onWall(mb, ...a, ...b, (len) => {
        for (const e of [-0.42, 0.42])
          rails(
            mb,
            [
              [0.1, e],
              [len - 0.1, e],
            ],
            y + 0.07,
          );
      });
    });
}
const chimney = (s, x, z, r, h, o = {}) =>
  (s.chims ||= []).push({ x0: x - r - 1.1, x1: x + r + 1.1, z0: z - r - 1.1, z1: z + r + 1.1 }) &&
  s.part((mb, lod) => stack(mb, x, z, 0, r, h, o, lod, s.drop), 2);
/** Chimney with a painted pattern: kind 0 diagonal, 1 checks, 2 waves, 3 colour scale. */
function patterned(mb, x, z, r, h, cols, kind, lod, drop) {
  const S = lod > 1 ? 5 : lod ? 8 : 16,
    N = lod > 1 ? 4 : lod ? 7 : 14,
    Y0 = lod > 1 ? -drop : 0,
    H = h - Y0,
    R = (t) => r * lerp(1, 0.78, t);
  for (let j = 0; j < N; j++) {
    const y0 = Y0 + (H * j) / N,
      y1 = Y0 + (H * (j + 1)) / N,
      a = R(j / N),
      b = R((j + 1) / N);
    for (let i = 0; i < S; i++) {
      const w = Math.round(Math.sin((i / S) * TAU * 2) * 1.6 + 2),
        k =
          kind === 0
            ? i + j
            : kind === 1
              ? ((i >> (lod ? 0 : 1)) + j) * 1
              : kind === 2
                ? j + w
                : Math.floor((j / N) * cols.length);
      mb.use(cols[k % cols.length], M.PLAIN);
      const A = (i / S) * TAU,
        B = ((i + 1) / S) * TAU,
        V = (q, y, rr) => mb.v(x + Math.cos(q) * rr, y, z - Math.sin(q) * rr, Math.cos(q), 0.02, -Math.sin(q), 0, y),
        p0 = V(A, y0, a),
        p1 = V(B, y0, a),
        p2 = V(B, y1, b),
        p3 = V(A, y1, b);
      mb.i3(p0, p1, p2);
      mb.i3(p0, p2, p3);
    }
  }
  mb.use(DARK, M.PLAIN).cyl(x, h, z, R(1), 0.02, S);
  if (lod) return;
  mb.use(0xe3e8ec, M.PLAIN).cyl(x, h - 0.6, z, R(1) + 0.18, 0.62, S, { cap: false, capBottom: true });
  K.sweep(
    mb,
    Array.from({ length: S }, (_, i) => [
      x + Math.cos((-i / S) * TAU) * (R(1) + 0.18),
      z + Math.sin((-i / S) * TAU) * (R(1) + 0.18),
    ]),
    [
      [-0.4, h],
      [-0.4, h + 0.25],
      [0, h + 0.25],
      [0, h],
    ],
    { closed: true },
  );
  for (const t of [0.55, 0.9]) {
    mb.use(0xe3e8ec, M.PLAIN).cyl(x, h * t, z, R(t) + 1, 0.15, S, { capBottom: true });
    ringRail(mb, x, z, h * t + 0.15, R(t) + 0.92, 10, 0xe3e8ec);
  }
  mb.use(CONC, M.CONCRETE).cyl(x, 0, z, r + 0.7, 0.5, S);
  for (const a of [0, PI])
    mb.use(0xff5a46, M.EMISSIVE, 120).cbox(x + Math.cos(a) * (R(1) + 0.02), h + 0.25, z, 0.26, 0.32, 0.26);
}
/** Row of cooling towers in a louvred basin. */
const coolers = (s, q) =>
  s.put(q, 'b', (mb, lod, r, w, d) => {
    const along = w >= d,
      L = along ? w : d,
      W = Math.min(along ? d : w, 5.2),
      n = clamp(Math.floor(L / (W + 0.3)), 1, 5),
      k = r.pick(['box', 'round']);
    if (!lod) mb.use(CONC, M.CONCRETE).cbox(0, 0, 0, along ? n * (W + 0.3) : W, 0.3, along ? W : n * (W + 0.3));
    for (let i = 0; i < n; i++) {
      const u = (i - (n - 1) / 2) * (W + 0.3);
      K.coolingTower(
        mb,
        along ? u : 0,
        along ? 0 : u,
        0.3,
        { r: (W * 0.46) / (k === 'box' ? 0.95 : 1), h: W * 1.05, kind: k, hex: 0xe3e8ec },
        lod,
      );
    }
  });
/** Transformer 5 x 3.6 m on its pad, bushings on top. */
function trafo(mb, lod, r, k = 1) {
  mb.use(CONC, M.CONCRETE).cbox(0, 0, 0, 5.2 * k, 0.25, 3.6 * k);
  mb.use(0x9fbab2, M.METAL_PANEL).cbox(0, 0.25, 0, 3 * k, 2.5 * k, 1.7 * k);
  const T = 0.25 + 2.5 * k;
  if (lod) return;
  for (const e of [-1, 1])
    for (let i = 0; i < 5; i++)
      mb.use(0x8fb0a8, M.PLAIN).box(
        e * 1.52 * k,
        0.6,
        (i - 2) * 0.32 * k - 0.05,
        e * 2.2 * k,
        0.4 + 2.1 * k,
        (i - 2) * 0.32 * k + 0.05,
        e > 0 ? 'XyYzZ' : 'xyYzZ',
      );
  hcyl(mb.use(0xb5ccc4, M.PLAIN), -1.1 * k, T + 0.75, -0.8 * k, 0.32 * k, 1.6 * k, 9);
  mb.use(0x9fbab2).cbox(-1.1 * k, T, 0, 0.2, 0.5, 0.3, 'xXzZ');
  for (let i = 0; i < 3; i++) {
    const x = (-0.15 + i * 0.6) * k;
    mb.use(0xb5705a, M.PLAIN).cyl(x, T, 0.3 * k, 0.16 * k, 1.1 * k, 7, { r1: 0.08 * k });
    for (let j = 1; j < 4; j++) mb.cyl(x, T + j * 0.25 * k, 0.3 * k, 0.24 * k, 0.05, 7, { capBottom: true });
    mb.use(0xd3a93a).cyl(x, T + 1.1 * k, 0.3 * k, 0.05, 0.25, 5);
  }
}
/** Steel portal of a switchyard along x with three insulator strings. */
function portal(mb, lod, x0, x1, z, H, hex = 0xb9c4cc) {
  mb.use(hex, M.PLAIN);
  if (lod) {
    for (const x of [x0, x1]) mb.cbox(x, 0, z, 0.35, H, 0.35, 'xXzZ');
    mb.box(x0, H - 0.5, z - 0.2, x1, H, z + 0.2, 'xXyYzZ');
    return;
  }
  for (const x of [x0, x1]) {
    for (const a of [-1, 1])
      for (const c of [-1, 1])
        K.beam(mb, [x + a * 0.5, 0, z + c * 0.5], [x + a * 0.16, H, z + c * 0.16], 0.09, 0.09, false);
    for (let i = 0; i < 5; i++) {
      const y = (H * i) / 5,
        y2 = (H * (i + 1)) / 5,
        w = lerp(0.5, 0.16, i / 5),
        w2 = lerp(0.5, 0.16, (i + 1) / 5),
        e = i % 2 ? 1 : -1;
      for (const c of [-1, 1]) K.beam(mb, [x - e * w, y, z + c * w], [x + e * w2, y2, z + c * w2], 0.06, 0.06, false);
    }
  }
  for (const [y, e] of [
    [H, 0.18],
    [H, -0.18],
    [H - 0.6, 0],
  ])
    mb.box(x0 - 0.3, y - 0.05, z + e - 0.05, x1 + 0.3, y + 0.05, z + e + 0.05, 'xXyYzZ');
  const n = Math.max(2, Math.round((x1 - x0) / 1.4));
  for (let i = 0; i < n; i++) {
    const a = lerp(x0, x1, i / n),
      b = lerp(x0, x1, (i + 1) / n),
      t = i % 2;
    K.beam(mb, [a, t ? H : H - 0.6, z], [b, t ? H - 0.6 : H, z], 0.05, 0.05, false);
  }
  for (let i = 0; i < 3; i++) {
    const x = lerp(x0, x1, (i + 0.8) / 3.6),
      y = H - 0.65;
    mb.use(0xb5705a, M.PLAIN).cyl(x, y - 1.2, z, 0.05, 1.2, 5, { cap: false });
    for (let j = 0; j < 4; j++) mb.cyl(x, y - 0.25 - j * 0.28, z, 0.17, 0.06, 7, { capBottom: true });
    mb.use(hex);
  }
}
/** Open basin with walls of height h, water, dividers and walkways. */
function basin(mb, lod, w, d, { h = 1.2, cells = 3, hex = 0x7cc4e8, walk = true } = {}) {
  const t = 0.35,
    X = w / 2,
    Z = d / 2,
    I = (a) => [
      [-X + a, Z - a],
      [X - a, Z - a],
      [X - a, -Z + a],
      [-X + a, -Z + a],
    ];
  mb.use(0xd8dee0, M.CONCRETE);
  K.strip(mb, I(t / 2), t, 0, h, { closed: true });
  mb.use(hex, M.WATER_STILL).box(-X + t, h - 0.3, -Z + t, X - t, h - 0.3, Z - t, 'Y');
  const n = Math.max(1, cells),
    g = (w - t) / n;
  mb.use(0xd8dee0, M.CONCRETE);
  for (let i = 1; i < n; i++) {
    const x = -X + t / 2 + i * g;
    mb.box(x - 0.13, h - 0.3, -Z + t, x + 0.13, h - 0.03, Z - t, 'xXY');
  }
  if (lod || !walk) return;
  mb.use(0xc9d2d8, M.METAL_PANEL).box(-X + 0.05, h + 0.05, -0.5, X - 0.05, h + 0.17, 0.5, 'xXyYzZ');
  for (const e of [-0.46, 0.46])
    rails(
      mb,
      [
        [-X + 0.1, e],
        [X - 0.1, e],
      ],
      h + 0.17,
      { hex: 0xf2f2ee, step: 3.4 },
    );
  mb.use(0x8b99a8, M.PLAIN);
  for (let i = 0; i < n; i++) mb.cbox(-X + t / 2 + (i + 0.5) * g, h + 0.17, 0, 0.5, 0.8, 0.5);
  for (const z of [-Z * 0.55, Z * 0.55])
    for (let i = 0; i < n * 2 && i < 12; i++) {
      const x = -X + t / 2 + ((i + 0.5) * g) / 2;
      mb.use(0xc3e2f2, M.PLAIN).box(x - 0.06, h - 0.27, z - Z * 0.3, x + 0.06, h - 0.24, z + Z * 0.3, 'Y');
    }
}
/** Round settling tank with a bridge. */
function clarifier(mb, lod, r, R, h = 1.4) {
  if (lod > 1) {
    mb.use(0xd8dee0, M.CONCRETE).cyl(0, -1, 0, R, h + 1, 6, { cap: false });
    mb.use(0x7cc4e8, M.WATER_STILL).poly(
      Array.from({ length: 6 }, (_, i) => [Math.cos((-i / 6) * TAU) * R, Math.sin((-i / 6) * TAU) * R]),
      h,
    );
    return;
  }
  const s = lod ? 12 : 26,
    P = (q) => Array.from({ length: s }, (_, i) => [Math.cos((-i / s) * TAU) * q, Math.sin((-i / s) * TAU) * q]),
    a = r.f(0, 6);
  mb.use(0xd8dee0, M.CONCRETE);
  K.strip(mb, P(R - 0.2), 0.4, 0, h, { closed: true });
  mb.use(0x7cc4e8, M.WATER_STILL).poly(P(R - 0.4), h - 0.35);
  mb.use(0xd8dee0, M.CONCRETE).cyl(0, h - 0.35, 0, 1.1, 0.7, lod ? 6 : 12);
  K.at(mb, 0, 0, 0, a, () => {
    mb.use(0xb9c4cc, M.METAL_PANEL).box(-0.6, h + 0.4, 0, 0.6, h + 0.6, R + 0.1, 'xXyYzZ');
    if (lod) return;
    for (const e of [-0.55, 0.55])
      rails(
        mb,
        [
          [e, 0.1],
          [e, R],
        ],
        h + 0.6,
        { hex: 0xf2f2ee },
      );
    mb.use(0x2f7fc9, M.PLAIN).cbox(0, h + 0.6, 0.6, 0.8, 0.9, 0.8);
    mb.use(DARK).cbox(0, h, R - 0.2, 0.9, 0.4, 0.3, 'xXzZ');
  });
  if (!lod) {
    mb.use(0xa9d7ea, M.PLAIN);
    K.strip(mb, P(R - 1.1), 0.18, h - 0.35, h - 0.27, { closed: true });
  }
}
/** Elevated water tower with a round tank. */
function waterTower(mb, lod, x, z, H, R, hex, acc, drop) {
  const s = lod > 1 ? 5 : lod ? 9 : 20,
    c = R * 0.34,
    y0 = lod > 1 ? -drop : 0;
  mb.use(0xe3e8ec, M.CONCRETE).cyl(x, y0, z, c, H - R * 0.9 - y0, s, { cap: false });
  mb.use(hex, M.PLAIN).cyl(x, H - R * 0.9, z, c, R * 0.7, s, { r1: R, cap: false });
  mb.cyl(x, H - R * 0.2, z, R, R * 0.35, s, { cap: false });
  mb.use(acc, M.PLAIN).cyl(x, H + R * 0.15, z, R, R * 0.16, s, { cap: false });
  mb.use(mixHex(hex, 0xffffff, 0.4), M.PLAIN).cyl(x, H + R * 0.31, z, R, R * 0.36, s, { r1: R * 0.12 });
  if (lod) return;
  ringRail(mb, x, z, H + R * 0.31, R - 0.12, 14, 0xe3e8ec);
  K.at(mb, x, 0, z, 0, () => K.door(mb, 0, 0, c + 0.02, 0.9, 2.1, { kind: 'metal' }));
}
/** Roof on columns, open on all sides or closed at the back. */
function openShed(
  mb,
  lod,
  w,
  d,
  H,
  {
    hex = 0xa9c4d8,
    wall = 0xdde6ec,
    back = false,
    n = 1,
    rise = 1.6,
    drop = 0,
    solarRoof = 0,
    axis = 'x',
    seed = 1,
  } = {},
) {
  const q = { x0: -w / 2, x1: w / 2, z0: -d / 2, z1: d / 2 };
  spanRoof(mb, q, H, { axis, n, rise, hex, wallHex: wall, solar: solarRoof, lights: solarRoof ? 0 : 9 }, seed, lod);
  mb.use(mixHex(wall, 0x8fa6c2, 0.3), M.PLAIN).box(q.x0, H, q.z0, q.x1, H, q.z1, 'y');
  const m = Math.max(1, Math.round(w / (lod ? 14 : 7)));
  mb.use(STEEL, M.PLAIN);
  for (let i = 0; i <= m; i++)
    for (const z of [q.z0 + 0.3, q.z1 - 0.3])
      mb.cbox(
        lerp(q.x0 + 0.3, q.x1 - 0.3, i / m),
        lod > 1 ? -drop : 0,
        z,
        0.32,
        H + (lod > 1 ? drop : 0),
        0.32,
        'xXzZ',
      );
  if (lod) {
    if (back && lod < 2) mb.use(wall, M.CORRUGATED).box(q.x0, 0, q.z0, q.x1, H, q.z0, 'zZ');
    return;
  }
  for (let i = 0; i <= m; i++) mb.cbox(lerp(q.x0 + 0.3, q.x1 - 0.3, i / m), H - 0.5, 0, 0.22, 0.46, d - 0.92, 'xXy');
  if (back) {
    mb.use(wall, M.CORRUGATED).box(q.x0, 0, q.z0, q.x1, H, q.z0, 'z');
    mb.box(q.x0, 0, q.z0 + 0.08, q.x1, H, q.z0 + 0.08, 'Z');
  }
}
/** Flattened cars piled up. */
function carPile(mb, lod, r, w, d) {
  const n = Math.max(1, Math.floor(w / 2.2)),
    m = Math.max(1, Math.floor(d / 4.2));
  if (lod > 1) {
    const N = clamp(Math.round(w / 6), 1, 7),
      T = new Float32Array(N),
      C = new Float32Array(N);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const h = r.i(1, 5),
          k = Math.min(N - 1, Math.floor(((i + 0.5) * N) / n));
        T[k] += h;
        C[k]++;
        for (let q = 0; q < h * 4; q++) r.next();
      }
    for (let i = 0; i < N; i++)
      mb.use([0x8fa6c2, 0xb9826a, 0xb9c4cc][i % 3], M.RUST).box(
        -w / 2 + (i * w) / N,
        0,
        -d / 2 + 0.15,
        -w / 2 + ((i + 1) * w) / N - 0.4,
        (0.85 * T[i]) / Math.max(1, C[i]) + 0.45,
        d / 2 - 0.15,
      );
    return;
  }
  /* blocks of stacks */ for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const h = r.i(1, 5),
        x = -w / 2 + ((i + 0.5) * w) / n,
        z = -d / 2 + ((j + 0.5) * d) / m;
      if (lod) {
        mb.use(r.pick([0x8fa6c2, 0xb9826a, 0xb9c4cc]), M.RUST).cbox(x, 0, z, 1.8, h * 0.85, 3.9);
        for (let k = 1; k < h * 4; k++) r.next();
        continue;
      }
      for (let k = 0; k < h; k++) {
        const c = r.pick([0xe9ecee, 0xb9c4cc, 0x4a90d0, 0xc8504a, 0x55657e, 0xe0b04a, 0x7fae8a]),
          dx = r.f(-0.12, 0.12),
          dz2 = r.f(-0.15, 0.15),
          y = k * 0.85;
        mb.use(c, r.chance(0.3) ? M.RUST : M.PLAIN).cbox(x + dx, y + 0.1, z + dz2, 1.7, 0.45, 3.8, 'xXyYzZ');
        mb.use(0x6f7f96, M.PLAIN).cbox(x + dx, y + 0.55, z + dz2 - 0.2, 1.45, 0.28, 1.9, 'xXzZY');
      }
    }
}

// ================================================================================================ plans
const YARDS = ['pallets', 'palletsHigh', 'drums', 'bins', 'ibc', 'box20', 'smoke', 'forklift', 'crates', 'toilets'],
  METALY = ['rack', 'coils', 'gas', 'skip', 'reels', 'pallets', 'rack', 'forklift', 'compressor', 'barrels', 'hut'],
  FOODY = ['pallets', 'crates', 'crates', 'palletsHigh', 'bins', 'forklift', 'tank', 'smoke'],
  BULKY = ['skip', 'hut', 'drums', 'toilets', 'barrels', 'box20', 'tank', 'kei'];
/** Lane surface: keep-free hatches in front of docks, weighbridge far enough from the gate. */
function lanes(s, L, { weigh = false } = {}) {
  if (weigh && L.lane && dz(L.lane) > s.ramp + 32) {
    const z = L.lane.z1 - s.ramp - 16;
    s.put({ ...L.lane, z0: z - 8, z1: z + 8 }, 'b', weighbridge);
  }
}
/** Splits a rectangle along its longer side into n parts with a gap; shares are random unless even. */
function split(r, q, n, gap, even = 0.25) {
  const X = wx(q) >= dz(q),
    L = (X ? wx(q) : dz(q)) - gap * (n - 1),
    k = Array.from({ length: n }, () => 1 + r.f(-even, even)),
    S = k.reduce((a, b) => a + b, 0);
  let u = X ? q.x0 : q.z0;
  return k.map((v) => {
    const l = (L * v) / S,
      o = X ? { ...q, x0: u, x1: u + l } : { ...q, z0: u, z1: u + l };
    u += l + gap;
    return o;
  });
}
/** Lays a small office wing against the front of the main area: returns [office rect or null, rest]. */
function wing(s, M, L, floors, { p = 0.8, w = 9 } = {}) {
  const { r } = s,
    on = r.chance(p),
    side = r.chance(0.65) ? L.near : L.away,
    wd = clamp(w * r.f(0.8, 1.25), 6, wx(M) * 0.5);
  if (!on || wx(M) < 16 || dz(M) < 9) return [null, M];
  const [o, rest] = cut(M, side, wd, 0);
  return [o, rest, side];
}

/** Workshop: sawtooth, gable or lean roofs over one or two bays, shutters to the apron, yard behind or beside. */
function planWorkshop(s) {
  const { r, b } = s,
    L = layout(s, { lane: s.W > 36, back: r.f(0.4, 2.6) }),
    H = (b.floors > 1 ? 7.6 : 5) + r.f(0, 1.4),
    kind = r.pick(['saw', 'saw', 'span', 'span', 'barrel']),
    axis = r.pick(['x', 'z']);
  let M = L.main;
  frontage(s, L);
  s.kind = r.chance(0.5) ? 'concrete' : 'asphalt';
  let yard = null;
  if (wx(M) > 26 && r.chance(0.55)) [yard, M] = cut(M, L.away, clamp(wx(M) * 0.22, 3.4, 9), 0.6);
  const [o, hallQ, side] = wing(s, M, L, 2, { p: 0.6, w: 8 });
  M = hallQ;
  const skin = r.pick(s.old ? ['metal', 'block', 'two', 'brick'] : ['metal', 'two', 'panel', 'metal', 'block']),
    nS = clamp(Math.round((axis === 'x' ? dz(M) : wx(M)) / r.f(9, 14)), 1, 6),
    front = o ? { [side === 'l' ? 'l' : 'r']: 1 } : {};
  hall(s, M, {
    H,
    skin,
    roof: {
      kind,
      axis,
      n: nS,
      rise: kind === 'saw' ? r.f(1.7, 2.6) : r.f(1.3, 2.4),
      step: r.f(5, 8),
      lights: r.pick([0, 7, 10]),
      monitor: r.chance(0.35),
      vents: r.i(0, 2),
    },
    sides: { f: 'work', [L.near]: L.lane ? 'lane' : 'blank', [L.away]: yard ? 'back' : 'blank', b: 'back' },
    skip: front.l ? { l: [[M.z0, M.z1]] } : front.r ? { r: [[M.z0, M.z1]] } : {},
    sign: 'f',
    piers: skin === 'brick',
  });
  if (o) {
    const oq = { ...o, z0: Math.max(o.z0, o.z1 - 11) };
    if (oq.z0 - o.z0 > 2.2) clutter(s, { ...o, z1: oq.z0 - 0.4 }, side, METALY, 0.7);
    office(s, oq, b.floors > 1 ? 2 : r.i(1, 2), { back: side === 'l' ? 'r' : 'l' });
  }
  if (yard)
    (clutter(s, yard, 'b', METALY, 0.8),
      wx(yard) > 5 && dz(yard) > 12 && clutter(s, { ...yard, z1: yard.z1, z0: yard.z0 + 4 }, L.away, METALY, 0.7));
  if (L.lane && dz(M) > 14)
    clutter(
      s,
      { ...L.lane, x0: L.S > 0 ? L.lane.x1 - 1.7 : L.lane.x0, x1: L.S > 0 ? L.lane.x1 : L.lane.x0 + 1.7, z1: M.z1 - 1 },
      L.near,
      METALY,
      0.55,
    );
}
/** Town workshop: shutter below, office or flat above, low shed behind. */
function planTown(s) {
  const { r, b, D } = s,
    fl = clamp(b.floors, 2, 4),
    fh = 3,
    g = 3.8,
    side = s.W > 11 ? r.f(1.5, 2.6) : 0,
    S = (s.S = r.sign()),
    ap = clamp(Math.max(D * 0.16, s.ramp + 0.6), 1.4, 7),
    x0 = -s.X + 0.5,
    x1 = s.X - 0.5,
    q = S > 0 ? rect(x0, -s.Z + 0.5, x1 - side, s.Z - ap) : rect(x0 + side, -s.Z + 0.5, x1, s.Z - ap);
  s.kind = 'concrete';
  s.gates.push([-s.X + 1, s.X - 1]);
  s.fence = { ...s.fence, kind: r.pick(['block', 'mesh']), h: 1.6, sides: 'rbl' };
  const deep = clamp(dz(q) * r.f(0.5, 0.75), 6.5, 13),
    [f, back] = dz(q) - deep > 4 ? cut(q, 'f', deep) : [q, null],
    hex = s.wall,
    H = g + (fl - 1) * fh,
    mat = r.pick([M.WIN_PUNCHED, M.WIN_DOUBLE, M.WIN_RIBBON, M.WIN_INDUSTRIAL]),
    roof = r.pick(['flat', 'flat', 'gable', 'lean']),
    sk = r.f(0.62, 0.8),
    body = r.pick([M.PLASTER, M.CORRUGATED, M.TILE_SMALL]),
    home = r.chance(0.5),
    low = mixHex(hex, s.roof, 0.3);
  s.holes.push(f);
  s.solid(f, H + 0.8, hex, roof === 'flat' ? 0xc3ccd2 : s.roof);
  s.part((mb, lod, e) => {
    const w = wx(f);
    if (lod > 1) {
      mb.facadeBox(
        f.x0,
        f.z0,
        f.x1,
        f.z1,
        -s.drop,
        H,
        { f: mat, b: M.WIN_SMALL, l: M.WIN_SMALL, r: M.WIN_SMALL },
        3,
        fh,
        hex,
      );
    } else {
      mb.facadeBox(
        f.x0,
        f.z0,
        f.x1,
        f.z1,
        g,
        H,
        { f: mat, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL },
        2.8,
        fh,
        hex,
      );
      for (const k of 'frbl') wall(mb, f, k, 0, g, body, low);
      K.bands(mb, f, [g - 0.12], { h: 0.24, d: 0.08, hex: 0xe9ecee }, lod);
    }
    if (roof === 'flat') {
      K.parapet(mb, f, H, { kind: e.pick(['coping', 'rail', 'curb']), h: 0.9, hex }, lod);
      K.roofClutter(mb, f.x0, f.z0, f.x1, f.z1, H, e, { rig: false, density: 0.7, hex }, lod);
    } else if (roof === 'gable')
      spanRoof(mb, f, H, { axis: 'z', rise: w * 0.16, hex: s.roof, wallHex: hex, wallMat: M.PLASTER }, 5, lod);
    else K.leanTo(mb, f.x0, f.z0, f.x1, f.z1, H, { rise: 1.3, high: 'b', over: 0.3, hex: s.roof, wall: hex }, lod);
  }, 2);
  s.part((mb, lod, e) =>
    K.onSide(mb, f, 'f', (w) => {
      const W = w * sk - 0.6,
        a = S > 0 ? 0.35 : w - 0.35 - W,
        d = S > 0 ? (w + a + W) / 2 : a / 2,
        n = W > 7 ? 2 : 1;
      for (let i = 0; i < n; i++)
        K.rollerDoor(
          mb,
          a + (i * W) / n + 0.05,
          a + ((i + 1) * W) / n - 0.05,
          0,
          0,
          g - 1.05,
          {
            hex: e.pick([0xc3ccd2, s.acc, 0x9fb4c4]),
            open: e.chance(0.45) ? e.f(0.4, 0.92) : 0,
            graffiti: s.old && e.chance(0.4),
          },
          lod,
        );
      if (Math.min(w - d, d) > 0.55 && !lod) {
        K.door(mb, d, 0, 0, 0.9, 2.1, { kind: home ? 'panel' : 'glass', canopy: true, lamp: true });
        K.mailboxes(mb, d + (S > 0 ? 0.75 : -0.75), 1.2, 0, 1);
      }
      K.fasciaSign(
        mb,
        w * 0.5,
        g + 0.1,
        0,
        Math.min(w * 0.62, 5),
        0.8,
        { group: 'industry', lamps: e.chance(0.4) },
        e,
        lod,
      );
      if (home && !lod && fl > 2 && w > 5)
        K.balconyStack(
          mb,
          w * 0.2,
          w * 0.8,
          0,
          g + fh,
          fl - 2,
          fh,
          { units: 1, life: 0.9, rail: e.pick(['bars', 'panel', 'wall']) },
          e,
          lod,
        );
      else if (!lod) K.acColumn(mb, w * 0.9, 0, g + 0.85, fl - 1, fh, {}, e, lod);
    }),
  );
  if (back) {
    const h = r.f(3.4, 4.4);
    hall(s, back, {
      H: h,
      skin: r.pick(['metal', 'two']),
      roof: { kind: 'span', axis: r.pick(['x', 'z']), n: wx(back) > 14 ? 2 : 1, rise: 1.1, lights: 5 },
      sides: { [S > 0 ? 'r' : 'l']: side > 2 ? 'side' : 'blank', b: 'blank' },
      skip: { f: [[back.x0, back.x1]] },
    });
  }
  if (side) {
    const lane = S > 0 ? rect(q.x1 + 0.1, q.z0, x1, q.z1 - 1) : rect(x0, q.z0, q.x0 - 0.1, q.z1 - 1),
      fire = side > 1.75 && dz(f) > 8 && fl > 2;
    clutter(
      s,
      {
        ...lane,
        z1: fire ? f.z0 : lane.z1 - 1,
        x0: S > 0 ? lane.x1 - 1.45 : lane.x0,
        x1: S > 0 ? lane.x1 : lane.x0 + 1.45,
      },
      S > 0 ? 'r' : 'l',
      ['pallets', 'drums', 'gas', 'bins', 'ibc'],
      0.6,
    );
    if (fire)
      s.part((mb, lod) =>
        K.onSide(mb, f, S > 0 ? 'r' : 'l', (l) => K.fireEscape(mb, l / 2 - 2.1, 0, g, fl - 1, fh, { depth: 1.1 }, lod)),
      );
    else
      s.part((mb, lod, e) =>
        K.onSide(mb, f, S > 0 ? 'r' : 'l', (l) => {
          if (lod) return;
          K.pipeRun(mb, l * 0.2, 0.1, H - 0.3, 0, { n: 2 });
          K.acColumn(mb, l * 0.7, 0, g + 0.85, fl - 1, fh, {}, e);
        }),
      );
  }
  if (ap > 3.2)
    s.part((mb, lod, e) => {
      if (e.chance(0.8))
        K.prop(
          mb,
          e.pick(['truck_kei', 'van_delivery', 'car_kei']),
          S * -0.2 * s.W,
          0,
          s.Z - ap / 2 - (ap > 5.6 ? 0.2 : 0),
          ap > 5.6 ? 0 : PI / 2,
          1,
          7,
        );
    });
}
/** Metalworks: long halls with several ridges, steel yard under a gantry crane, racks and coils. */
function planMetal(s) {
  const { r, b } = s,
    L = layout(s, { back: 0.6 }),
    H = 6.2 + b.floors * 1.5 + r.f(0, 1);
  let M = L.main;
  frontage(s, L);
  lanes(s, L, { weigh: s.W > 60 });
  s.kind = 'concrete';
  s.hex = 0xc9cfd3;
  const brand = r.pick(['metal', 'two', 'panel', 'brick']);
  const yardW = clamp(wx(M) * r.f(0.22, 0.34), 9, 26);
  let yard = null;
  if (wx(M) > 30) [yard, M] = cut(M, r.chance(0.5) ? L.away : L.near, yardW, 0.9);
  const parts = split(r, M, clamp(Math.round(Math.max(wx(M), dz(M)) / r.f(34, 60)), 1, 3), 5.5);
  parts.forEach((q, i) => {
    const [o, m, side] = i ? [null, q] : wing(s, q, L, 2, { p: 0.55, w: 9 }),
      axis = r.pick(['x', 'z']),
      n = clamp(Math.round((axis === 'x' ? dz(m) : wx(m)) / r.f(12, 18)), 1, 5),
      h = H + (i ? r.f(-1.2, 1.5) : 0);
    hall(s, m, {
      H: h,
      skin: r.chance(0.7) ? brand : 'metal',
      roof: {
        n,
        axis,
        rise: r.f(1.5, 2.6),
        monitor: r.chance(0.6),
        lights: r.pick([0, 8]),
        hex: i ? mixHex(s.roof, 0xffffff, 0.2) : s.roof,
        solar: r.chance(0.3) ? 0.7 : 0,
        vents: 2,
      },
      sides: { f: 'doors', l: 'side', r: 'side', b: 'back' },
      skip: side ? { [side]: [[m.z0, m.z1]] } : {},
      sign: i ? null : 'f',
      piers: brand === 'brick',
      stripe: r.chance(0.4),
    });
    if (o) {
      const oq = { ...o, z0: Math.max(o.z0, o.z1 - 13) };
      office(s, oq, r.i(2, 3), { back: side === 'l' ? 'r' : 'l' });
      if (oq.z0 - o.z0 > 3) clutter(s, { ...o, z1: oq.z0 - 0.5 }, 'b', METALY);
    }
  });
  if (yard) {
    const X = dz(yard) > wx(yard);
    if (wx(yard) > 9 && dz(yard) > 16 && r.chance(0.8)) {
      const g = { ...yard, z1: yard.z1 - 1 },
        back = X ? 'l' : 'b',
        o = { h: r.f(6.5, 8.5), hex: r.pick([0xf2b33c, 0x2f7fc9, 0xef8a4a]) };
      s.put(g, back, (mb, lod, e, w, d) => gantry(mb, lod, e, w, d, o));
      const inn = grow(g, X ? -1.6 : -1.6);
      clutter(s, inn, X ? 'l' : 'b', ['rack', 'coils', 'rack', 'barrels'], 0.85);
      if (Math.min(wx(inn), dz(inn)) > 9)
        clutter(
          s,
          X ? { ...inn, x0: inn.x1 - 2.2 } : { ...inn, z0: inn.z1 - 2.2 },
          X ? 'r' : 'f',
          ['rack', 'coils', 'reels', 'forklift'],
          0.7,
        );
    } else {
      clutter(s, yard, L.away === 'l' ? 'l' : 'r', METALY, 0.85);
    }
  }
  if (L.big && dz(L.main) > 24)
    clutter(
      s,
      { x0: L.S > 0 ? L.U.x1 - 1.7 : L.U.x0, x1: L.S > 0 ? L.U.x1 : L.U.x0 + 1.7, z0: L.U.z0, z1: L.U.z0 + 14 },
      L.near,
      METALY,
      0.5,
    );
}
/** Multi-storey factory: printing plant, clothing, electronics. Concrete or brick frame, lift tower, stairs outside, docks below. */
function planLoft(s) {
  const { r, b } = s,
    fl = clamp(b.floors, 3, 6),
    fh = 4.2,
    H = fl * fh,
    L = layout(s, { back: r.f(0.5, 3) });
  let M = L.main;
  frontage(s, L, { green: s.int * 0.4 + 0.1 });
  const brick = r.chance(0.35),
    hex = brick ? r.pick(BRICK) : s.wall,
    style = r.pick([0, 0, 1, 2]);
  let low = null;
  if (dz(M) > 34) [low, M] = cut(M, 'b', dz(M) * r.f(0.35, 0.5), 0);
  else if (wx(M) > 44) [low, M] = cut(M, r.chance(0.5) ? 'l' : 'r', wx(M) * r.f(0.3, 0.45), 0);
  const T = clamp(Math.min(wx(M), dz(M)) * 0.3, 4, 7),
    tq = r.chance(0.5) ? 'l' : 'r',
    mat = [M_IND, M_LOFT, M_RIB][style];
  const [tw, body] = wx(M) > 18 ? cut(M, tq, T, 0) : [null, M],
    skin = () => [
      [0, 0.6, M.CONCRETE, CONC],
      [0.6, H, mat, hex, 4.4, fh],
    ],
    gear = r.pick([['plant'], ['sky', 'plant'], ['solar', 'plant']]),
    docks = Math.min(wx(body) * 0.6, 17),
    dx = body.x0 + 0.5 + r.next() * (wx(body) - docks - 2.6);
  hall(s, body, {
    H,
    skin,
    fh,
    roof: { kind: 'flat', gear, edge: r.pick(['coping', 'plain', 'rail']) },
    sides: { l: 'back', r: 'back', b: 'back', f: 'blank' },
    skip: {
      ...(tw ? { [tq]: [[M.z0, M.z1]] } : {}),
      ...(low ? { b: [[M.x0, M.x1]], l: [[M.z0, M.z1]], r: [[M.z0, M.z1]] } : {}),
    },
    dock: wx(body) > 9 ? { side: 'f', a: dx, b: dx + docks, room: dz(L.apron) + 2, depth: r.pick([0, 1.6]) } : null,
    piers: brick && style === 0,
    bay: 4.4 * Math.max(1, Math.round(wx(body) / 4.4)) > 0 ? 4.4 : 5,
    sign: null,
  });
  s.part((mb, lod, e) =>
    K.onSide(mb, body, 'f', (w) =>
      K.fasciaSign(mb, w * 0.5, H - 1.35, 0, Math.min(w * 0.4, 8), 1.2, { group: 'industry', d: 0.26 }, e, lod),
    ),
  );
  if (tw) {
    const h = H + r.f(2.5, 4),
      t = { ...tw, z1: tw.z1 - r.f(0.4, 1.2), z0: Math.max(tw.z0, tw.z1 - r.f(8, 12)) },
      k = r.pick([M.WIN_SMALL, M.CURTAIN_GRID, M.PLASTER]),
      c = r.pick([hex, 0xf1eee6, mixHex(s.acc, 0xffffff, 0.35)]);
    s.holes.push(t);
    s.solid(t, h, c);
    s.part((mb, lod, e) => {
      for (const f of 'frbl') {
        if (f === (tq === 'l' ? 'r' : 'l')) {
          wall(mb, t, f, H + 0.2, h, M.PLASTER, c);
          continue;
        }
        wall(mb, t, f, lod > 1 ? -s.drop : 0, h, f === 'f' ? k : M.PLASTER, c, 3, fh);
      }
      K.parapet(mb, t, h, { kind: 'coping', h: 0.7, hex: c }, lod);
      if (!lod) {
        K.waterTank(mb, mx(t), mz(t), h, { kind: e.pick(['panel', 'round']), w: 2.2 }, lod);
      }
      K.onSide(mb, t, 'f', (w) =>
        K.entrance(
          mb,
          w / 2,
          0,
          0,
          {
            kind: 'apartment',
            w: 1.9,
            accent: s.acc,
            group: 'industry',
            sign: true,
            depth: s.porch(t.z1, 1.4),
            plants: false,
          },
          e,
          lod,
        ),
      );
    }, 2);
    if (t.z0 - tw.z0 > 2.6) clutter(s, { ...tw, z1: t.z0 - 0.5 }, tq, YARDS, 0.7);
  }
  if (low) {
    const h = r.f(5.5, 7.5),
      D = dz(low) > wx(low);
    hall(s, low, {
      H: h,
      skin: r.pick(['metal', 'two', 'panel']),
      roof: {
        kind: r.pick(['saw', 'span', 'flat']),
        axis: D ? 'z' : 'x',
        n: clamp(Math.round(Math.min(wx(low), dz(low)) / 14), 1, 3),
        rise: 1.8,
        lights: 8,
      },
      sides: { l: low.x1 < 0 && !low.x0 ? 'blank' : 'side', r: 'side', b: 'back', f: 'work' },
      skip: low.z1 < M.z0 + 0.1 ? { f: [[low.x0, low.x1]] } : { [low.x1 < M.x0 + 0.1 ? 'r' : 'l']: [[low.z0, low.z1]] },
    });
  }
  if (L.lane)
    clutter(
      s,
      {
        ...L.lane,
        x0: L.S > 0 ? L.lane.x1 - 1.7 : L.lane.x0,
        x1: L.S > 0 ? L.lane.x1 : L.lane.x0 + 1.7,
        z1: L.main.z1 - 3,
      },
      L.near,
      YARDS,
      0.5,
    );
}
const M_IND = M.WIN_INDUSTRIAL,
  M_LOFT = M.WIN_LOFT,
  M_RIB = M.WIN_RIBBON;
/** Food factory: white hygienic boxes, silos for flour or sugar, docks, steam. */
function planFood(s) {
  const { r, b } = s,
    L = layout(s, { back: 0.6 });
  let M = L.main;
  frontage(s, L, { green: 0.35 });
  lanes(s, L);
  const H = 6 + b.floors * 1.8 + r.f(0, 1),
    side = r.chance(0.5) ? L.near : L.away,
    sw = clamp(wx(M) * 0.16, 4.2, 8);
  let si;
  [si, M] = cut(M, side, sw, 0.7);
  const hs = H + r.f(3, 7),
    [a, c] = dz(si) > 26 ? cut(si, r.chance(0.5) ? 'f' : 'b', dz(si) * 0.55, 1.2) : [si, null];
  siloRow(s, grow(a, -0.3), { R: r.f(1.7, 3), h: hs, legs: r.pick([0, 3, 3.6]) });
  if (c)
    r.chance(0.5)
      ? clutter(s, c, side, FOODY, 0.85)
      : tankGroup(s, c, { rMax: 2.2, h: [3, 6], bund: false, stair: false });
  const cl = side === 'l' ? M.x0 : M.x1;
  s.part((mb, lod) => {
    if (lod) return;
    const zz = mz(a),
      y = H - 1.4,
      x2 = side === 'l' ? a.x1 - 0.9 : a.x0 + 0.9;
    pipe(
      mb.use(0xd3dade, M.METAL_PANEL),
      [
        [x2, y, zz],
        [cl + (side === 'l' ? -0.02 : 0.02), y, zz],
      ],
      0.2,
      7,
    );
    pipe(
      mb,
      [
        [x2, y, zz + 0.7],
        [cl + (side === 'l' ? -0.02 : 0.02), y, zz + 0.7],
      ],
      0.14,
      6,
    );
  });
  const parts = split(r, M, clamp(Math.round(Math.max(wx(M), dz(M)) / 48), 1, 3), 0),
    X = wx(M) >= dz(M);
  parts.forEach((q, i) => {
    const h = H + [0, -1.7, 1.6][i % 3],
      w = X ? wx(q) : wx(M),
      front = X || i === parts.length - 1,
      dk = front && w > 14,
      dl = Math.min(w * 0.5, 22),
      da = q.x0 + 1 + r.next() * (w - dl - 4);
    hall(s, q, {
      H: h,
      skin: r.pick(['clean', 'panel', 'clean']),
      roof: {
        kind: 'flat',
        gear: r.pick([
          ['solar', 'plant'],
          ['plant', 'stacks'],
          ['sky', 'stacks', 'plant'],
          ['stacks', 'solar'],
        ]),
        hex: r.pick([0xd3dade, 0xc3ccd2, 0xa9c4d8]),
      },
      sides: { f: 'side', l: q.x0 < M.x0 + 0.1 ? 'back' : 'blank', r: q.x1 > M.x1 - 0.1 ? 'back' : 'blank', b: 'back' },
      skip: X
        ? { l: i ? [[q.z0, q.z1]] : [], r: i < parts.length - 1 ? [[q.z0, q.z1]] : [] }
        : { f: i < parts.length - 1 ? [[q.x0, q.x1]] : [], b: i ? [[q.x0, q.x1]] : [] },
      dock:
        dk && i % 2 === 0
          ? { side: 'f', a: da, b: da + dl, room: dz(L.apron) + 5, ids: ['truck_fridge', 'truck_box', 'truck_wing'] }
          : null,
      stripe: r.chance(0.5),
      sign: front ? 'f' : null,
    });
  });
  if (L.lane)
    clutter(
      s,
      { ...L.lane, x0: L.S > 0 ? L.lane.x1 - 1.6 : L.lane.x0, x1: L.S > 0 ? L.lane.x1 : L.lane.x0 + 1.6, z1: M.z1 - 2 },
      L.near,
      FOODY,
      0.5,
    );
}
/** One cell of a process plant. */
function cell(s, q, kind) {
  const { r } = s;
  if (wx(q) < 5 || dz(q) < 5) return clutter(s, q, 'b', ['ibc', 'drums', 'tank'], 0.8);
  if (kind === 'unit') {
    const X = wx(q) >= dz(q),
      [f, c] =
        Math.max(wx(q), dz(q)) > 13
          ? cut(q, X ? r.pick(['l', 'r']) : r.pick(['f', 'b']), clamp(Math.max(wx(q), dz(q)) * 0.5, 7, 22), 1.6)
          : [q, null],
      I = grow(f, -0.6),
      n = r.i(2, 4),
      fh = r.f(3.6, 4.4);
    s.solid(I, n * fh, mixHex(STEEL, 0xffffff, 0.35));
    s.part(
      (mb, lod, e) => frame(mb, I, n, fh, { hex: STEEL, gear: s.W * s.D > 9000 ? 0.45 : 0.6 }, e.uint(), lod, s.drop),
      2,
    );
    if (c) cell(s, c, 'columns');
    return;
  }
  if (kind === 'columns') {
    const X = wx(q) >= dz(q),
      n = clamp(Math.floor((X ? wx(q) : dz(q)) / 5), 1, 4);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n,
        R = r.f(0.7, Math.min(1.5, Math.min(wx(q), dz(q)) * 0.2)),
        h = r.f(11, 25),
        x = X ? lerp(q.x0, q.x1, t) : mx(q),
        z = X ? mz(q) : lerp(q.z0, q.z1, t),
        a = r.pick([0, PI, PI / 2]),
        hex = r.pick([0xe3e8ec, 0xc9d2d8, 0xf1f3f2, 0xd9e6ee]);
      s.part((mb, lod) => column(mb, x, z, 0, R, h, { hex, plats: r2(h), a }, lod, s.drop), 2, R * R * h);
    }
    return;
  }
  if (kind === 'tanks')
    return tankGroup(s, q, {
      rMax: r.f(3.5, 7),
      h: [6, 11],
      hexes: [0xf1f3f2, 0xe3e8ec, 0xd9e6ee, 0xe9dcc6],
      stripe: true,
    });
  if (kind === 'coolers') return coolers(s, grow(q, -0.8));
  if (kind === 'balls') {
    const R = Math.min(wx(q), dz(q)) * 0.36,
      n = clamp(Math.floor(Math.max(wx(q), dz(q)) / (R * 2.7)), 1, 3),
      X = wx(q) >= dz(q);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n,
        x = X ? lerp(q.x0, q.x1, t) : mx(q),
        z = X ? mz(q) : lerp(q.z0, q.z1, t),
        k = Math.min(R, 7.5);
      s.solid({ x0: x - k, x1: x + k, z0: z - k, z1: z + k }, k * 2 + 1.6, 0xf1f3f2, 0xf1f3f2);
      s.part((mb, lod) => ball(mb, x, z, 0, k, i % 2 ? 0xe6ede9 : 0xf1f3f2, lod, s.drop), 2, k ** 3 * 2, 36);
    }
    return;
  }
  if (kind === 'heater') {
    const w = Math.min(8, wx(q) - 1),
      d = Math.min(6, dz(q) - 1),
      h = r.f(7, 10),
      x = mx(q),
      z = mz(q);
    s.solid({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 }, h, 0xc9d2d8);
    s.part((mb, lod) => {
      mb.use(0xc9d2d8, M.METAL_PANEL).cbox(
        x,
        lod > 1 ? -s.drop : 1.6,
        z,
        w,
        h - (lod > 1 ? -s.drop : 1.6),
        d,
        lod > 1 ? 'xXzZY' : 'xXyzZY',
      );
      if (!lod) {
        mb.use(STEEL, M.PLAIN);
        for (const a of [-1, 1])
          for (const c of [-1, 1]) mb.cbox(x + a * w * 0.42, 0, z + c * d * 0.42, 0.35, 1.6, 0.35, 'xXzZ');
        for (let i = 0; i < 4; i++)
          pipe(
            mb.use(0xd3a93a),
            [
              [x - w / 2 - 0.3, 2.4 + i * 1.1, z - d * 0.4],
              [x - w / 2 - 0.3, 2.4 + i * 1.1, z + d * 0.4],
            ],
            0.09,
            5,
          );
      }
    }, 2);
    chimney(s, x, z, 0.9, h + r.f(9, 16), {
      bands: r.pick([[RED, WHITE], [0xd3dade], [0x6fa3cf, WHITE]]),
      n: 7,
      foot: 0,
      plats: 1,
    });
    return;
  }
  if (kind === 'hall')
    return hall(s, grow(q, -0.7), {
      H: r.f(5, 7.5),
      skin: r.pick(['metal', 'two', 'panel']),
      roof: { n: 1, axis: wx(q) > dz(q) ? 'x' : 'z', rise: 1.6, monitor: r.chance(0.5) },
      sides: { f: 'plant', l: 'side', r: 'side', b: 'back' },
    });
  clutter(
    s,
    grow(q, -0.4),
    'b',
    ['ibc', 'drums', 'tank', 'compressor', 'skip', 'box20', 'box20', 'pallets', 'reels'],
    0.85,
    true,
  );
}
const r2 = (h) => (h > 18 ? 4 : 3);
/** Chemical plant: pipe rack through the middle, process units, columns, bunds, cooling towers, flare. */
function planChem(s) {
  const { r, b } = s,
    L = layout(s, { back: 0.5, apron: 6 }),
    M0 = L.main;
  frontage(s, L);
  lanes(s, L, { weigh: true });
  s.kind = 'concrete';
  s.hex = 0xc6cdd2;
  s.heavy = 4200;
  const [o, M] = wx(M0) > 38 ? cut(M0, L.away, clamp(wx(M0) * 0.16, 9, 16), 4.2) : [null, M0];
  if (o) {
    const oq = { ...o, z0: Math.max(o.z0, o.z1 - r.f(10, 15)) };
    office(s, oq, r.i(1, 3), { style: 'ribbon' });
    const rest = { ...o, z1: oq.z0 - 4 };
    if (dz(rest) > 8) cell(s, rest, r.pick(['tanks', 'coolers', 'hall']));
  }
  const deep = dz(M) > 26,
    rw = 3.4,
    cz = deep ? lerp(M.z0, M.z1, r.f(0.42, 0.58)) : 0,
    rows = deep
      ? [
          { ...M, z0: cz + rw / 2 + 1.2 },
          { ...M, z1: cz - rw / 2 - 1.2 },
        ]
      : [M];
  if (deep) {
    const h = r.f(5, 6.5),
      sd = r.uint();
    s.part((mb, lod) => pipeRack(mb, M.x0, cz, M.x1, cz, { h, w: rw, levels: 2, n: wx(M) > 90 ? 4 : 5 }, sd, lod), 2);
  }
  const kinds = ['unit', 'tanks', 'columns', 'heater', 'unit', 'coolers', 'tanks', 'balls', 'hall', 'yard'];
  let k = r.i(0, 9);
  for (const row of rows) {
    const n = clamp(Math.round(wx(row) / r.f(24, 36)), 1, 6);
    const g = 3,
      w = (wx(row) - g * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      const x = row.x0 + i * (w + g);
      cell(s, { ...row, x0: x, x1: x + w }, kinds[k++ % kinds.length]);
    }
  }
}
/** Steel mill: very high long halls with roof monitors, chimneys, ore heaps, a conveyor, a yard crane. */
function planSteel(s) {
  const { r, b } = s,
    L = layout(s, { laneW: 8, back: 0.8, apron: 8 });
  let M = L.main;
  frontage(s, L);
  lanes(s, L, { weigh: true });
  s.kind = 'concrete';
  s.hex = 0xc3c9cc;
  const H = clamp(b.h * 0.9, 12, 24),
    body = r.pick([0xb9d0de, 0xd9c9b0, 0xc7d6cf, 0xb7c6d8]),
    roofC = r.pick([0x7fa3c0, 0xb9745e, 0x8fa6c2]),
    dark = mixHex(body, 0x6f87a8, 0.35),
    X = wx(M) >= dz(M),
    sh = clamp((X ? wx(M) : dz(M)) * 0.22, 14, 34);
  const [yard, rest] = cut(M, X ? L.away : 'b', sh, 5);
  const skin = (_, h) => [
      [0, 1.2, M.CONCRETE, CONC],
      [1.2, h * 0.52, M.CORRUGATED, dark],
      [h * 0.52, h * 0.64, M.WIN_INDUSTRIAL, body, 5, h * 0.12],
      [h * 0.64, h, M.CORRUGATED, body],
    ],
    n = clamp(Math.round((X ? dz(rest) : wx(rest)) / 26), 1, 4),
    w = (X ? dz(rest) : wx(rest)) / n;
  for (let i = 0; i < n; i++) {
    const q = X
        ? { ...rest, z0: rest.z0 + i * w, z1: rest.z0 + (i + 1) * w }
        : { ...rest, x0: rest.x0 + i * w, x1: rest.x0 + (i + 1) * w },
      h = H * [1, 0.78, 0.92, 0.7][(i + (b.seed & 1)) % 4],
      cutA = X ? r.f(0, 0.18) * wx(rest) : r.f(0, 0.18) * dz(rest),
      qq = X ? (r.chance(0.5) ? { ...q, x0: q.x0 + cutA } : { ...q, x1: q.x1 - cutA }) : { ...q, z1: q.z1 - cutA };
    const in1 = i > 0,
      in2 = i < n - 1;
    hall(s, qq, {
      H: h,
      skin,
      roof: {
        axis: X ? 'x' : 'z',
        n: 1,
        rise: h * 0.16,
        monitor: true,
        hex: i % 2 ? mixHex(roofC, 0xffffff, 0.18) : roofC,
        lights: 14,
      },
      sides: { f: 'doors', l: 'doors', r: 'doors', b: 'back' },
      bay: 11,
      skip: X
        ? { b: in1 ? [[q.x0 - 99, q.x1 + 99]] : [], f: in2 ? [[q.x0 - 99, q.x1 + 99]] : [] }
        : { l: in1 ? [[q.z0 - 99, q.z1 + 99]] : [], r: in2 ? [[q.z0 - 99, q.z1 + 99]] : [] },
    });
  }
  const [hq, cq] =
      (X ? dz(yard) : wx(yard)) > 34 ? cut(yard, X ? 'b' : 'l', (X ? dz(yard) : wx(yard)) * 0.45, 4) : [yard, null],
    cols = [0xa8705a, 0x7d8290, 0xc9a27c],
    bk = X ? L.away : 'b';
  s.put(
    hq,
    bk,
    (mb, lod, e, w2, d) =>
      bunkers(mb, lod, e, w2, Math.min(d - 4, 18), { cols, h: 3.4, bay: 13, mats: [M.SOIL, M.GRAVEL, M.SAND] }),
    1,
  );
  let fr = X ? 0.72 : 0.75;
  const hd = X ? wx(hq) : dz(hq);
  for (const e of [0.2, 0.8]) if (Math.abs((hd + Math.min(hd - 4, 18)) / 2 - e - fr * hd - 1.8) < 0.05) fr -= 0.02; // hopper face never level with the bunker walls
  const cxs = X ? (L.S > 0 ? rest.x0 : rest.x1) : mx(rest),
    czs = X ? mz(hq) : rest.z0,
    from = [X ? lerp(hq.x0, hq.x1, L.S > 0 ? fr : 1 - fr) : mx(hq), 1.2, X ? mz(hq) : lerp(hq.z0, hq.z1, fr)],
    hh = H * 0.55;
  s.part((mb, lod) => {
    const to = X ? [cxs, hh, clamp(czs, rest.z0 + 3, rest.z1 - 3)] : [cxs, hh, czs];
    conveyor(mb, from, to, { w: 2.2, h: 2.2, hex: 0xb7c6d8 }, lod);
    if (!lod) mb.use(STEEL, M.PLAIN).cbox(from[0], 0, from[2], 3.6, 1.1, 3.6, 'xXzZY');
  }, 2);
  if (cq) {
    const g = grow(cq, -0.6),
      bk2 = wx(g) > dz(g) ? 'b' : 'l',
      o = { h: 9, hex: 0xf2b33c };
    if (Math.min(wx(g), dz(g)) > 10) s.put(g, bk2, (mb, lod, e, w2, d) => gantry(mb, lod, e, w2, d, o), 2);
    clutter(s, grow(g, -1.6), bk2, ['coils', 'coils', 'rack', 'barrels'], 0.9);
  }
  const nc = r.i(1, 3),
    band = r.pick([
      [RED, WHITE],
      [0xd9b69a, 0xcda483],
      [0x7fa3c0, WHITE],
    ]),
    g5 = X ? { x: L.S > 0 ? yard.x1 + 2.5 : yard.x0 - 2.5, z: 0 } : null;
  for (let i = 0; i < nc; i++) {
    const h = clamp(H * r.f(1.6, 2.1), 24, 45),
      x = X ? g5.x : lerp(M.x0 + 4, M.x1 - 4, (i + 0.15) / nc),
      z = X ? lerp(rest.z0 + 4, rest.z1 - 4, (i + 0.12) / nc) : yard.z1 + 2.5;
    chimney(s, x, z, 1.5, h, { bands: band, n: 9, taper: 0.7, plats: 2 });
  }
}
/** Brewery: copper kettles behind a glazed front, fermenters outside, brick or white brew house, bottling hall. */
function planBrew(s) {
  const { r, b } = s,
    L = layout(s, { back: 0.6 });
  let M = L.main;
  frontage(s, L, { green: 0.5 });
  const H = 8 + b.floors * 1.6 + r.f(0, 1),
    brick = r.chance(0.6),
    c = brick ? r.pick(BRICK) : 0xf1eee6,
    tw = clamp(wx(M) * 0.18, 4.4, 10);
  let tk;
  [tk, M] = cut(M, r.chance(0.5) ? L.away : L.near, tw, 0.8);
  const tz = dz(tk) > 24 ? cut(tk, 'f', dz(tk) * 0.6, 1.2) : [tk, null];
  siloRow(s, grow(tz[0], -0.2), {
    R: r.f(1.8, 2.4),
    h: H + r.f(2, 5),
    hexes: [0xdde3e6, 0xcfd8dd],
    legs: 2.4,
    along: 'z',
  });
  if (tz[1]) clutter(s, tz[1], 'b', ['kegs', 'kegs', 'crates', 'pallets', 'barrels'], 0.9);
  const sh = clamp(wx(M) * r.f(0.35, 0.5), 10, 26),
    sd = clamp(dz(M) * 0.4, 7, 13),
    left = r.chance(0.5),
    [col, side] = cut(M, left ? 'l' : 'r', sh, 0),
    [show, behind] = cut(col, 'f', sd, 0),
    n = clamp(Math.floor(sh / 5), 2, 5);
  s.holes.push(show);
  s.solid(show, H + 0.9, c, 0xc3ccd2);
  s.part((mb, lod, e) => showcase(mb, lod, e, show, H, n, c, brick, s), 2);
  const skin = (_, h) => [
      [0, 0.8, M.STONE, 0xc9ced0],
      [0.8, h - 0.8, brick ? M.WIN_INDUSTRIAL : M.WIN_ARCH, c, 4, 4.4],
      [h - 0.8, h, brick ? M.BRICK : M.PLASTER, c],
    ],
    skip = { [left ? 'l' : 'r']: [[show.z0, show.z1]] };
  if (dz(behind) > 3)
    hall(s, behind, {
      H: H + 1.8,
      skin,
      roof: { kind: 'flat', gear: ['stacks', 'plant'] },
      sides: { b: 'back', l: 'back', r: 'back' },
      skip: { f: [[behind.x0, behind.x1]], [left ? 'r' : 'l']: [[behind.z0, behind.z1]] },
    });
  if (wx(side) > 5) {
    const h = Math.max(5.5, H - r.f(2.05, 3.4)),
      dl = Math.min(wx(side) * 0.6, 18),
      a = side.x0 + 0.5 + r.next() * Math.max(0, wx(side) - dl - 3);
    hall(s, side, {
      H: h,
      skin: r.chance(0.5) ? skin : 'panel',
      roof: {
        kind: r.pick(['saw', 'span', 'flat']),
        n: clamp(Math.round(dz(side) / 14), 1, 3),
        rise: 1.8,
        hex: brick ? 0xb5614c : s.roof,
        gear: ['solar', 'plant'],
      },
      sides: { f: 'doors', b: 'back', l: 'back', r: 'back' },
      skip: { ...skip, [left ? 'l' : 'r']: [[side.z0, side.z1]] },
      dock: dl > 5 ? { side: 'f', a, b: a + dl, room: dz(L.apron) + 5, depth: 1.6 } : null,
      sign: 'f',
    });
  }
  if (dz(behind) > 7)
    chimney(s, mx(behind) + r.f(-0.25, 0.25) * wx(behind), behind.z0 + 1.6, 0.95, H + r.f(9, 15), {
      bands: brick ? [mixHex(c, 0xffffff, 0.1), c] : [0xe3e8ec, s.acc],
      n: brick ? 4 : 8,
      mat: brick ? M.BRICK : M.PLAIN,
      foot: 0,
      plats: 0,
    });
  if (L.lane)
    clutter(
      s,
      { ...L.lane, x0: L.S > 0 ? L.lane.x1 - 1.6 : L.lane.x0, x1: L.S > 0 ? L.lane.x1 : L.lane.x0 + 1.6, z1: M.z1 - 2 },
      L.near,
      ['kegs', 'crates', 'pallets', 'barrels'],
      0.6,
    );
}
/** Room open to the front behind a steel and glass frame, with copper kettles inside. */
function showcase(mb, lod, r, q, H, n, hex, brick, s) {
  const mat = brick ? M.BRICK : M.PLASTER,
    w = wx(q),
    d = dz(q),
    COP = 0xd08c5c,
    h1 = H - 1.2,
    col = r.pick([COP, 0xc97f52, 0xd99a68]);
  for (const k of 'rbl') wall(mb, q, k, lod > 1 ? -s.drop : 0, H, mat, hex);
  K.parapet(mb, q, H, { kind: 'coping', h: 0.9, hex }, lod);
  if (lod > 1) {
    wall(mb, q, 'f', -s.drop, H, M.STORE_GLASS, 0xe2b896, 4, H);
    return;
  }
  if (lod) {
    wall(mb, q, 'f', h1, H, mat, hex);
    K.at(mb, mx(q), 0, q.z1, 0, () => {
      mb.use(0xf2e4d0, M.EMISSIVE, 20).box(-w / 2 + 0.3, 0.3, -2.5, w / 2 - 0.3, h1, -2.5, 'Z');
      K.hollow(mb.use(0xe2d8c8, M.PLAIN), -w / 2 + 0.3, 0.3, -2.5, w / 2 - 0.3, h1, 0, 'xXyY');
      mb.use(hex, mat);
      for (const e of [-1, 1]) mb.cbox(e * (w / 2 - 0.15), 0.3, 0, 0.3, h1 - 0.3, 0, 'Z');
      mb.box(-w / 2, 0, 0, w / 2, 0.3, 0, 'Z');
      for (let i = 0; i < n; i++)
        mb.use(col, M.PLAIN).cyl(-w / 2 + ((i + 0.5) * w) / n, 0, -1.2, Math.min(1.1, (w / n) * 0.36), h1 * 0.6, 7, {
          r1: 0.4,
        });
    });
    return;
  }
  K.at(mb, mx(q), 0, q.z1, 0, () => {
    const D = Math.min(d - 0.4, 6),
      t = 0.3,
      X = w / 2 - t;
    mb.use(hex, mat).box(-w / 2, h1, 0, w / 2, H, 0, 'Z');
    mb.box(-w / 2, 0, 0, -X, h1, 0, 'Z');
    mb.box(X, 0, 0, w / 2, h1, 0, 'Z');
    mb.use(0xf2e6d4, M.PLASTER);
    K.hollow(mb, -X, 0.25, -D, X, h1, 0, 'xXz');
    mb.use(0xe9e4da, M.PLAIN);
    K.hollow(mb, -X, 0.25, -D, X, h1, 0, 'Y');
    K.hollow(mb.use(0xe2d8c8, M.TILE_SMALL), -X, 0.25, -D, X, h1, 0, 'y');
    mb.use(0xd3d8da, M.STONE).box(-X, 0, 0, X, 0.25, 0, 'Z');
    mb.use(0xfff0cc, M.EMISSIVE, 120);
    for (let i = 0; i < n; i++) mb.cbox(-X + ((i + 0.5) * 2 * X) / n, h1 - 0.12, -D * 0.2, 1.6, 0.06, 0.3, 'xXyzZ');
    const R = Math.min(D * 0.36, (X / n) * 0.8, 2.2);
    for (let i = 0; i < n; i++) {
      const x = -X + ((i + 0.5) * 2 * X) / n,
        z = -D * 0.52,
        y = 0.25,
        hb = h1 * 0.3;
      mb.use(col, M.METAL_PANEL).cyl(x, y, z, R, hb, 16, { cap: false });
      mb.use(col, M.PLAIN).sphere(x, y + hb, z, R, 16, 4, { half: true, sy: 0.6 });
      mb.use(mixHex(col, 0xffffff, 0.35)).cyl(x, y + hb - 0.06, z, R + 0.05, 0.14, 16, { capBottom: true });
      mb.use(col).cyl(x, y + hb + R * 0.52, z, R * 0.3, h1 * 0.22, 12, { r1: R * 0.13, cap: false });
      mb.cyl(x, y + hb + R * 0.52 + h1 * 0.22, z, R * 0.13, h1 - (hb + R * 0.52 + h1 * 0.22) - 0.25, 10, {
        cap: false,
      });
      mb.use(0xe2c36a).cbox(x, y + hb * 0.55, z + R, 0.5, 0.5, 0.1, 'xXyYZ');
    }
    mb.use(0x55657e, M.PLAIN);
    const m = Math.max(3, Math.round((2 * X) / 2.2)),
      v = Math.max(2, Math.round((h1 - 0.25) / 2.6));
    for (let i = 0; i <= m; i++)
      mb.cbox(clamp(-X + (i * 2 * X) / m, -X + 0.04, X - 0.04), 0.25, -0.12, 0.08, h1 - 0.25, 0.14, 'xXzZ');
    for (let j = 0; j <= v; j++)
      mb.box(
        -X,
        clamp(0.25 + (j * (h1 - 0.25)) / v, 0.25, h1 - 0.07),
        -0.16,
        X,
        clamp(0.25 + (j * (h1 - 0.25)) / v, 0.25, h1 - 0.07) + 0.07,
        -0.08,
        'yYzZ',
      );
    K.fasciaSign(mb, 0, h1 + 0.12, 0, Math.min(w * 0.7, 7), 1, { group: 'industry', lamps: true }, r);
  });
}
/** Concrete mixing plant: silo cluster over a batching tower, aggregate bays, conveyor, mixer trucks. */
function planConcrete(s) {
  const { r, b } = s,
    L = layout(s, { laneW: s.W > 40 ? 7 : undefined, back: 0.4, gate: 7 }),
    M = L.main;
  s.kind = 'concrete';
  s.hex = 0xc9ccc9;
  frontage(s, L, { green: 0.15, trees: false });
  lanes(s, L, { weigh: true });
  const T = clamp(b.h * 0.9, 13, 24),
    X = wx(M) >= dz(M) * 0.8,
    [bay, rest] = cut(M, 'b', clamp(dz(M) * 0.42, 6, 15), 0.8),
    cols = [0xc2b8a5, 0xa9adb0, 0xd8c39a, 0x9a9590];
  const left = r.chance(0.5),
    [tq, yd] = cut(rest, left ? 'l' : 'r', clamp(wx(rest) * 0.3, 7, 12), 1.2);
  let bq = bay,
    sil = null;
  if (wx(bay) > 22) [sil, bq] = cut(bay, left ? 'l' : 'r', clamp(wx(bay) * 0.22, 5, 9), 0.8);
  s.put(
    bq,
    'b',
    (mb, lod, e, w, d) =>
      bunkers(mb, lod, e, w, d, { cols, h: 3, bay: 6.5, mats: [M.GRAVEL, M.GRAVEL, M.SAND, M.SOIL] }),
    1,
  );
  if (sil) siloRow(s, sil, { R: 1.8, h: T * 0.75, legs: 4, hexes: [0xf1f3f2, 0xe3e8ec] });
  const t = {
      x0: mx(tq) - 3,
      x1: mx(tq) + 3,
      z0: Math.max(tq.z0, tq.z1 - 9),
      z1: Math.max(tq.z0, tq.z1 - 9) + Math.min(7, dz(tq)),
    },
    hex = r.pick([0x7fb2e0, 0xf1eee6, 0xe2a77a, 0x8fc0a4, 0xf0c869]),
    y0 = 4.8,
    y1 = T * 0.62;
  s.solid(t, T, hex, hex);
  s.part((mb, lod, e) => {
    mb.use(STEEL, M.PLAIN);
    if (lod > 1) {
      mb.use(hex, M.CORRUGATED).box(t.x0, -s.drop, t.z0, t.x1, y1, t.z1);
      for (const a of [-1, 1]) mb.use(WHITE, M.PLAIN).cyl(mx(t) + a * 1.5, y1, mz(t), 1.45, T - y1, 6);
      return;
    }
    for (const x of [t.x0 + 0.25, t.x1 - 0.25])
      for (const z of [t.z0 + 0.25, t.z1 - 0.25]) mb.cbox(x, 0, z, 0.45, y0, 0.45, 'xXzZ');
    mb.use(hex, M.CORRUGATED).box(t.x0, y0, t.z0, t.x1, y1, t.z1, 'xXyYzZ');
    if (!lod) {
      mb.use(STEEL).cyl(mx(t), 3.3, mz(t), 0.4, 1.5, 9, { r1: 1.1, cap: false, capBottom: true });
      K.onSide(mb, t, 'f', (w) => {
        K.fasciaSign(mb, w / 2, y1 - 1.5, 0, w * 0.8, 1.2, { group: 'industry' }, e, 0);
        K.windowGeo(mb, w / 2, y0 + 0.8, 0, 2, 1.1, { kind: 'fixed' });
      });
      K.onSide(mb, t, left ? 'l' : 'r', (w) => K.at(mb, w / 2, 0, 0, 0, () => climb(mb, 0.3, y1 + 0.9, 0)));
      rails(mb, K.outline(grow(t, -0.08)), y1, { closed: true });
    }
    const R = Math.min(1.35, wx(t) / 4 - 0.12, dz(t) / 4 - 0.12);
    for (const a of [-1, 1])
      for (const c of [-1, 1])
        tank(
          mb,
          mx(t) + a * (R + 0.08),
          mz(t) + c * (R + 0.08),
          y1,
          R,
          T - y1 - (a > 0 && c > 0 ? 0 : 0.8),
          { hex: WHITE, legs: 1.6, ribs: 1, stripe: s.acc },
          Math.max(lod, 0),
        );
    if (!lod) K.prop(mb, 'truck_mixer', mx(t), 0, mz(t) + 0.6, 0, 1, 3);
  }, 2);
  const to = [left ? t.x1 - 0.02 : t.x0 + 0.02, y1 - 2.4, mz(t)],
    from = [clamp(left ? t.x1 + 16 : t.x0 - 16, bq.x0 + 2.5, bq.x1 - 2.5), 2.6, bay.z1 - 0.6];
  s.part((mb, lod) => conveyor(mb, from, to, { w: 1.3, open: true, hex: 0x8fa6c2 }, lod));
  const hz = { ...yd, z1: yd.z1 - 0.5, z0: Math.max(yd.z0 + 3, yd.z1 - 9) };
  if (wx(yd) > 9) {
    const [tr, ot] = cut(hz, left ? 'r' : 'l', clamp(wx(yd) * 0.6, 4, 30), 1);
    truckBays(s, tr, 'f', ['truck_mixer', 'truck_mixer', 'truck_mixer', 'truck_dump'], { fill: 0.7 });
    if (wx(ot) > 5.4) clutter(s, ot, 'f', ['hut', 'tank', 'drums', 'kei'], 0.95);
  }
}
/** Data hall: closed boxes with louvre bands, chillers behind screens, generators with exhausts, double fence. */
function planData(s) {
  const { r, b } = s,
    L = layout(s, { back: 1.2, apron: 7 });
  let M = L.main;
  s.fence = { kind: 'bars', h: 2.3 };
  frontage(s, L, { green: 0.6 });
  const fh = 5.2,
    H = clamp(b.floors, 1, 5) * fh + 1,
    X = wx(M) >= dz(M),
    gw = clamp((X ? wx(M) : dz(M)) * 0.15, 6, 11);
  let gen;
  [gen, M] = cut(M, X ? L.near : 'b', gw, 1);
  const c1 = r.pick([0xe3e8ec, 0xf1eee6, 0xd3dfe8, 0xdde6e2]),
    c2 = mixHex(r.pick([0x5b86b8, 0x6f8fa8, s.acc, 0x5f7f9a]), 0xffffff, 0.2),
    style = r.i(0, 2),
    n = clamp(Math.round(Math.max(wx(M), dz(M)) / 55), 1, 3);
  const [o, body] = wx(M) > 30 ? cut(M, L.away, clamp(wx(M) * 0.18, 9, 16), 0) : [null, M];
  if (o)
    office(s, { ...o, z0: Math.max(o.z0, o.z1 - r.f(14, 22)) }, clamp(b.floors, 2, 3), {
      style: 'glass',
      back: L.away === 'l' ? 'r' : 'l',
      fh: 3.8,
    });
  if (o && dz(o) > 27) {
    const q = { ...o, z1: o.z1 - 24 };
    s.put(q, 'b', (mb, lod, e, w, d) => greenBed(mb, lod, e, w, d));
  }
  split(r, body, n, 4.5, 0.1).forEach((q, i) => {
    const h = H - (i % 2) * fh * 0.4,
      skin = () => {
        const B = [[0, 1, M.CONCRETE, CONC]];
        let y = 1;
        const f = Math.max(1, Math.round((h - 1) / fh));
        for (let k = 0; k < f; k++) {
          const a = y + (h - 1) / f;
          if (style === 0) B.push([y, a - 1.4, M.METAL_PANEL, c1], [a - 1.4, a, M.LOUVER, c2, 3, 1.4]);
          else if (style === 1) B.push([y, a, k % 2 ? M.METAL_PANEL : M.CURTAIN_FINS, k % 2 ? c2 : c1, 4, fh]);
          else B.push([y, a, M.METAL_PANEL, k % 2 ? c1 : mixHex(c1, c2, 0.4)]);
          y = a;
        }
        return B;
      };
    hall(s, q, {
      H: h,
      skin,
      roof: { kind: 'flat', rise: 2.6, edge: 'louver', gear: [], hex: 0xd3dade },
      sides: { f: 'blank', l: 'blank', r: 'blank', b: 'back' },
      skip: o ? { [L.away]: [[o.z0, o.z1]] } : {},
      sign: i || style === 1 ? null : 'f',
      stripe: null,
    });
    const I = grow(q, -2.4);
    s.part((mb, lod) => {
      if (lod || wx(I) < 4 || dz(I) < 4) return;
      const a = clamp(Math.floor(wx(I) / 7), 1, 7),
        c = clamp(Math.floor(dz(I) / 6.5), 1, 4);
      for (let u = 0; u < a; u++)
        for (let v = 0; v < c; v++) {
          if (a * c > 14 && (u + v) % 2) continue;
          K.chiller(
            mb,
            lerp(I.x0, I.x1, (u + 0.5) / a),
            lerp(I.z0, I.z1, (v + 0.5) / c),
            h,
            { w: 5, d: 2.2, h: 1.9 },
            lod,
          );
        }
    });
  });
  const bk = X ? L.near : 'b';
  s.put(gen, bk, (mb, lod, e, w, d) => {
    const k = clamp(Math.floor(w / 4.4), 1, 9),
      g = w / k,
      l = Math.min(d - 1, 7);
    for (let i = 0; i < k; i++) {
      const x = -w / 2 + (i + 0.5) * g;
      mb.use(mixHex(c1, 0xffffff, 0.3), M.METAL_PANEL).cbox(x, 0.3, 0, 2.7, 2.9, l);
      if (lod) continue;
      mb.use(CONC, M.CONCRETE).cbox(x, 0, 0, 3.1, 0.3, l + 0.4);
      mb.facade(x - 1.2, l / 2 + 0.04, x + 1.2, l / 2 + 0.04, 0.6, 2.9, M.LOUVER, 2.4, 2.3, 0x9fb0be);
      mb.use(0xb9c4cc, M.PLAIN).cyl(x, 3.2, -l * 0.25, 0.28, 2.6, 8, { cap: false });
      mb.use(DARK).cyl(x, 5.7, -l * 0.25, 0.28, 0.02, 8);
      mb.use(0x8b99a8).cbox(x, 3.2, l * 0.2, 1.7, 0.6, 1.7, 'xXzZY');
    }
  });
}
/** Waste-to-energy plant: high bunker and boiler house in playful colours, patterned chimney, ramp for the lorries. */
function planWaste(s) {
  const { r, b } = s,
    L = layout(s, { laneW: 8, back: 1, apron: 8, strip: 6.5 }),
    M = L.main;
  frontage(s, L, { green: 0.85 });
  lanes(s, L, { weigh: true });
  const H = clamp(b.h * 0.95, 20, 38),
    c1 = r.pick([0xf1eee6, 0xe3eef4, 0xf2e4d0, 0xe6ede4]),
    pal = r.pick([
      [0x5fa8dc, 0xf2c33c, 0xef8a4a],
      [0x7fc09a, 0xf2e08a, 0x5fa8dc],
      [0xe88a9a, 0xf2c33c, 0x7fb2e0],
      [0x5b86b8, 0x9cc7ea, 0xf4f4f0],
    ]),
    X = r.chance(0.5),
    w = wx(M),
    d = dz(M),
    left = L.S > 0;
  const cx = [0.24, 0.62, 1].map((t) => lerp(M.x0, M.x1, left ? 1 - t : t)),
    Q = (a, c, z0, z1) => ({ x0: Math.min(a, c), x1: Math.max(a, c), z0, z1 }),
    start = left ? M.x1 : M.x0,
    tip = Q(start, cx[0], M.z0, M.z1 - d * 0.18),
    bunk = Q(cx[0], cx[1], M.z0, M.z1 - d * r.f(0, 0.12)),
    turb = Q(cx[1], cx[2], M.z0 + d * 0.28, M.z1 - d * 0.1),
    hs = [H * 0.42, H, H * 0.62],
    mats = r.pick([
      [M.METAL_PANEL, M.METAL_PANEL],
      [M.METAL_PANEL, M.WIN_RIBBON],
    ]);
  void X;
  [tip, bunk, turb].forEach((q, i) => {
    const h = hs[i],
      round = i === 1 && Math.min(wx(q), dz(q)) > 14 && r.chance(0.6),
      R = Math.min(wx(q), dz(q)) * 0.22,
      cs = r.pick([
        ['fl', 'fr'],
        ['fl', 'br'],
        ['fr', 'bl'],
      ]),
      P = round ? K.roundedCorner(q, R, cs, 6) : null,
      sk = r.chance(0.5);
    s.solid(q, h, c1, pal[0]);
    if (!round) s.holes.push(q);
    const sd = r.uint();
    s.part((mb, lod) => {
      const e = new Rng(sd),
        y = lod > 1 ? -s.drop : 0,
        my = h * 0.5;
      if (P && lod < 2) {
        mb.use(c1, M.METAL_PANEL).prism(P, 0, h, { top: false });
        K.parapet(mb, P, h, { kind: 'plain', h: 1, hex: c1, mat: M.METAL_PANEL, roof: 0xb5c0c8 }, lod);
      } else {
        for (const k of 'frbl') {
          wall(mb, q, k, y, my, M.METAL_PANEL, i === 2 ? mixHex(pal[1], c1, 0.45) : c1, 6, 6);
          wall(mb, q, k, my, h, i === 2 && sk ? M.WIN_RIBBON : M.METAL_PANEL, c1, 6, 6);
        }
        K.parapet(
          mb,
          q,
          h,
          { kind: 'plain', h: 1, hex: c1, mat: M.METAL_PANEL, roof: i === 2 ? 0x9dbfa2 : 0xb5c0c8 },
          lod,
        );
      }
      if (lod < 2)
        for (const k of i === 1 ? 'fbrl' : 'f')
          K.onSide(mb, q, k, (len) => {
            const a = P ? R + 0.6 : 0.8,
              g = 3.4,
              nx = Math.floor((len - 2 * a) / g),
              y0 =
                i === 1
                  ? hs[k === 'l' || k === 'r' ? 0 : 1] * (k === 'l' || k === 'r' ? 1 : 0.12) + 8.5
                  : i
                    ? 6.4
                    : 6.6,
              ny = Math.floor((h - y0 - 0.6) / g),
              dn = lod ? 0.16 : 0.05;
            if (k === 'l' || k === 'r') {
              if (y0 < hs[2] + 2 && (k === 'l') === left) return;
            }
            for (let u = 0; u < nx; u++)
              for (let v = 0; v < ny; v++) {
                const on = e.next(),
                  c = e.pick(pal),
                  t = e.f(0.55, 0.95);
                if (on > (lod ? 0.22 : 0.36)) continue;
                const x = a + (u + 0.5) * g,
                  Y = y0 + (v + 0.5) * g,
                  z = g * t * 0.5;
                mb.use(c, on < 0.08 ? M.GLASS : M.PLAIN).box(x - z, Y - z, 0, x + z, Y + z, dn, lod ? 'Z' : 'xXyYZ');
              }
          });
    }, 2);
  });
  s.part((mb, lod, e) => {
    if (lod) return;
    K.onSide(mb, turb, 'f', (len) => {
      K.entrance(
        mb,
        len * 0.5,
        0,
        0,
        { kind: 'lobby', w: Math.min(6, len * 0.5), h: 4, accent: pal[2], group: 'industry' },
        e,
        lod,
      );
    });
    K.roofClutter(
      mb,
      turb.x0,
      turb.z0,
      turb.x1,
      turb.z1,
      hs[2],
      e,
      { rig: false, big: true, density: 0.8, hex: c1, home: false, max: 4 },
      lod,
    );
    K.roofClutter(
      mb,
      tip.x0,
      tip.z0,
      tip.x1,
      tip.z1,
      hs[0],
      e,
      { rig: false, big: true, density: 0.5, hex: c1, home: false, max: 3 },
      lod,
    );
  });
  {
    const rl = d * 0.18 - 1;
    s.part((mb, lod) =>
      K.onSide(mb, tip, 'f', (len) => {
        const nD = clamp(Math.floor(len / 5), 1, 6);
        for (let i = 0; i < nD; i++)
          K.rollerDoor(
            mb,
            ((i + 0.5) * len) / nD - 1.9,
            ((i + 0.5) * len) / nD + 1.9,
            0,
            0,
            Math.min(5.2, hs[0] - 1.4),
            { hex: i % 2 ? 0xd9dfe4 : pal[0], open: i % 3 === 1 ? 0.85 : 0 },
            lod,
          );
        if (rl > 7 && !lod) K.prop(mb, 'garbage_truck', (1.5 * len) / nD, 0, 4.2, PI, 1, 4);
      }),
    );
  }
  const kind = r.i(0, 3),
    ch = Math.min(H * 1.75, 62),
    tr = { x: mx(turb), z: M.z0 + d * 0.13 },
    cR = clamp(d * 0.05, 1.7, 2.8),
    cc = r.chance(0.5) ? pal : [pal[0], WHITE, pal[1], WHITE];
  s.part((mb, lod) => {
    patterned(mb, tr.x, tr.z, cR, ch, cc, kind, lod, s.drop);
    if (lod < 2) {
      const xx = left ? bunk.x0 : bunk.x1;
      K.beam(
        mb.use(0xb9c4cc, M.METAL_PANEL),
        [xx, 7, tr.z],
        [tr.x + (left ? cR : -cR) * 0.9, 7, tr.z],
        2.4,
        2.6,
        false,
      );
    }
  }, 2);
}
/** Cold store: tall closed white box, docks with shelters along the front, condensers on the roof. */
function planCold(s) {
  const { r, b } = s,
    wide = s.D > 60,
    L = layout(s, { back: 0.7, apron: wide ? r.f(12, 17) : 7 }),
    M = L.main;
  frontage(s, L, { green: 0.3 });
  const H = clamp(b.h, 8, 30) + r.f(-1, 1.5),
    [o, body, side] = wing(s, M, L, 2, { p: 0.75, w: 11 }),
    n = clamp(Math.round(wx(body) / 70), 1, 2),
    blue = r.pick([0x5fa8dc, 0x3f7fc4, 0x4fb0b8, s.acc]),
    w0 = r.pick([0xf4f3ee, 0xeaf1f5, 0xf2ede2]);
  split(r, body, n, 0, 0.15).forEach((q, i, A) => {
    if (wx(body) < dz(body)) {
      q = body;
      if (i) return;
    }
    const h = Math.max(7, H * (i ? r.f(0.65, 0.85) : 1)),
      lo = Math.min(5.6, h * 0.45),
      st = r.i(0, 2),
      skin = () =>
        st === 0
          ? [
              [0, lo, M.METAL_PANEL, mixHex(blue, 0xffffff, 0.55)],
              [lo, h, M.METAL_PANEL, w0],
            ]
          : st === 1
            ? [
                [0, lo, M.METAL_PANEL, w0],
                [lo, h - 3, M.METAL_PANEL, w0],
                [h - 3, h, M.METAL_PANEL, blue],
              ]
            : [
                [0, lo, M.CONCRETE, 0xd3d8da],
                [lo, h * 0.8, M.METAL_PANEL, w0],
                [h * 0.8, h, M.METAL_PANEL, mixHex(blue, w0, 0.6)],
              ],
      dl = Math.min(wx(q) - 4.5, 62),
      a = q.x0 + 1 + r.next() * Math.max(0, wx(q) - dl - 3.4),
      last = i === A.length - 1;
    hall(s, q, {
      H: h,
      skin,
      roof: {
        kind: 'flat',
        gear: r.pick([
          ['solar', 'plant'],
          ['plant', 'solar'],
          ['plant', 'stacks'],
        ]),
        edge: 'plain',
        hex: 0xd3dade,
      },
      sides: { f: 'blank', l: 'blank', r: 'blank', b: 'back' },
      skip: {
        l: i || (o && side === 'l') ? [[q.z0, q.z1]] : [],
        r: !last || (o && side === 'r') ? [[q.z0, q.z1]] : [],
      },
      dock:
        dl > 3.6
          ? {
              side: 'f',
              a,
              b: a + dl,
              room: dz(L.apron) + 1.5,
              depth: r.pick([0, 0, 1.6]),
              ids: ['truck_fridge', 'truck_fridge', 'truck_wing', 'truck_trailer', 'truck_container'],
            }
          : null,
    });
    s.part((mb, lod, e) =>
      K.onSide(mb, q, 'f', (len) => {
        const w = clamp(len * 0.3, 3, dl > 3.6 ? clamp((h - 5.7) * 4, 3, 12) : 12);
        /* above the canopy of the docks */ K.fasciaSign(
          mb,
          len * 0.5,
          h - w / 4 - 0.9,
          0,
          w,
          w / 4,
          { group: 'industry' },
          e,
          lod,
        );
        if (!lod && h > 13)
          for (let k = 1; k < 4; k++) {
            const x = (len * k) / 4;
            mb.use(k % 2 ? blue : mixHex(blue, 0xffffff, 0.4), M.PLAIN).box(
              x - 0.45,
              7.4,
              0,
              x + 0.45,
              h - w / 4 - 1.6,
              0.05,
              'xXyYZ',
            );
          }
      }),
    );
  });
  if (o) {
    const oq = { ...o, z0: Math.max(o.z0, o.z1 - 12) };
    office(s, oq, r.i(2, 3), { back: side === 'l' ? 'r' : 'l' });
    if (oq.z0 - o.z0 > 5) coolers(s, { ...o, z1: oq.z0 - 1, z0: Math.max(o.z0, oq.z0 - 24) });
  }
  if (L.lane && dz(M) > 20)
    clutter(
      s,
      { ...L.lane, x0: L.S > 0 ? L.lane.x1 - 1.6 : L.lane.x0, x1: L.S > 0 ? L.lane.x1 : L.lane.x0 + 1.6, z1: M.z1 - 2 },
      L.near,
      FOODY,
      0.45,
    );
}
/** Recycling yard: sorting shed open to the yard, bays with paper, plastic, wood, glass, a grab, skips. */
function planRecycle(s, scrap = false) {
  const { r, b } = s,
    L = layout(s, { back: 0.3, strip: 5.4, gate: 6.5 }),
    M = L.main;
  s.kind = 'concrete';
  s.hex = 0xc3c4c0;
  if (scrap || r.chance(0.5))
    s.fence = { kind: 'tin', h: r.f(2, 2.8), hex: r.pick([0x9fb8c4, 0xb9c4b4, 0xc9b59a, 0x8fa6c2]) };
  frontage(s, L, { green: 0.12, trees: !scrap });
  lanes(s, L, { weigh: true });
  const X = wx(M) > dz(M) * 0.8,
    [sh, yd] = cut(M, X ? L.away : 'b', clamp((X ? wx(M) : dz(M)) * 0.36, 6, 34), 0.8),
    H = r.f(6, 8.5),
    sd = r.uint(),
    cols = scrap ? [0xa8745c, 0x9aa3ad, 0xb58a6a, 0x8f959c] : [0xd8c7a4, 0xbfd6e4, 0xb98a5e, 0xa7cdb8, 0xc9b0a0],
    mats = scrap ? [M.RUST, M.GRAVEL, M.RUST, M.GRAVEL] : [M.GRAVEL, M.GRAVEL, M.SOIL, M.GRAVEL, M.GRAVEL],
    hexR = s.roof;
  const q = grow(sh, -0.35),
    bk = X ? L.away : 'b';
  s.solid(q, H + 1, s.wall);
  s.put(
    q,
    bk,
    (mb, lod, e, w, d) => {
      openShed(mb, lod, w, d, H, {
        hex: hexR,
        wall: s.wall,
        back: true,
        n: 1,
        drop: s.drop,
        seed: sd,
        solarRoof: s.int > 0.6 ? 0.6 : 0,
      });
      const I = [w - 1.6, d - 1.6];
      if (lod < 2) K.at(mb, 0, 0, 0.2, 0, () => bunkers(mb, lod, e, I[0], I[1], { cols, h: 2.6, bay: 7, mats }));
      if (!lod)
        K.onWall(mb, -w / 2, d / 2, w / 2, d / 2, () =>
          mb.use(s.wall, M.CORRUGATED).box(0, H - 1.4, 0.02, w, H - 0.3, 0.1, 'xXyYzZ'),
        );
      if (!lod) K.fasciaSign(mb, 0, H - 1.3, d / 2 + 0.1, Math.min(w * 0.6, 7), 0.9, { group: 'industry' }, e, 0);
    },
    2,
  );
  const Y = grow(yd, -0.3),
    h = Math.min(wx(Y), dz(Y));
  if (h < 5) {
    clutter(s, Y, wx(Y) > dz(Y) ? 'b' : L.near, BULKY, 0.85);
    return;
  }
  const [st, mid] = cut(Y, wx(Y) > 12 ? 'b' : 'l', clamp(h * 0.4, 2.6, 9), 0.6);
  if (scrap && dz(st) > 4 && wx(st) > 4) {
    s.put(st, 'b', (mb, lod, e, w, d) => carPile(mb, lod, e, w, d - 0.3), 2);
    s.solid({ ...st, x0: st.x0 + 0.5 }, 2.4, 0xa9a3a0, 0xa9a3a0);
  } else if (dz(st) > 4.6 && wx(st) > 5)
    s.put(st, 'b', (mb, lod, e, w, d) => bunkers(mb, lod, e, w, d, { cols, h: 2.4, bay: 7, mats }));
  else clutter(s, st, wx(Y) > 12 ? 'b' : 'l', BULKY, 0.9);
  if (Math.min(wx(mid), dz(mid)) > 8.5) {
    const x = lerp(mid.x0 + 4, mid.x1 - 4, r.f(0.2, 0.8)),
      z = mid.z0 + 7 < mid.z1 - 1 ? mid.z0 + 7 : mz(mid),
      c = r.pick([0xef8a4a, YEL, 0x3f9a78]);
    if (z - 7 > mid.z0 - 6.5) s.part((mb, lod, e) => K.at(mb, x, 0, z, PI, () => handler(mb, lod, e, c)));
    const rest = x > mx(mid) ? { ...mid, x1: x - 4.5 } : { ...mid, x0: x + 4.5 };
    if (wx(rest) > 5) clutter(s, { ...rest, z0: Math.max(rest.z0, rest.z1 - 3) }, 'f', BULKY, 0.8);
    if (dz(mid) > 16 && wx(rest) > 9) {
      const p = { ...rest, z1: rest.z1 - 4, z0: rest.z0 + 0.5 };
      s.part(
        (mb, lod, e) =>
          heap(
            mb,
            mx(p),
            mz(p),
            0,
            Math.min(wx(p) / 2 - 1, 7),
            Math.min(dz(p) / 2 - 1, 7),
            e.f(2.4, 4.2),
            cols[e.i(0, cols.length - 1)],
            e.uint(),
            lod,
            mats[0],
          ),
        2,
      );
    }
  } else clutter(s, mid, 'f', BULKY, 0.8);
}
/** Trading estate: terraces of small units, each with its own shutter, office door, colour and forecourt. */
function planUnits(s) {
  const { r, b } = s,
    L = layout(s, { back: 0.5, apron: 7 }),
    M = L.main;
  frontage(s, L, { green: 0.25 });
  const fl = clamp(b.floors, 1, 3),
    H = [6, 7.6, 10.6][fl - 1],
    deep = dz(M) > 40,
    rows = deep ? [cut(M, 'f', (dz(M) - 13) / 2, 13)[0], cut(M, 'b', (dz(M) - 13) / 2, 13)[0]] : [M],
    roof = r.pick(['span', 'flat', 'lean', 'barrel']),
    base = r.pick(['two', 'panel', 'metal']);
  rows.forEach((row, ri) => {
    const face = ri || !deep ? 'f' : r.chance(0.5) ? 'f' : 'b',
      n = clamp(Math.round(wx(row) / r.f(9, 13)), 1, 14),
      w = wx(row) / n,
      q0 = face === 'f' ? { ...row, z1: row.z1 - 0.2 } : row;
    let stag = r.chance(0.45);
    s.solid(q0, H + 1, s.wall);
    if (!stag) s.holes.push(q0);
    for (let i = 0; i < n; i++) {
      const q = { ...q0, x0: q0.x0 + i * w, x1: q0.x0 + (i + 1) * w };
      if (stag && i % 2) face === 'f' ? (q.z1 -= 1.5) : (q.z0 += 1.5);
      const c = r.chance(0.45) ? s.wall : r.pick(WALL),
        acc = r.pick(ACC),
        h = H + (stag && i % 2 ? 0.7 : 0),
        own = r.uint(),
        body = SKIN[base]({ ...s, wall: c, roof: acc, acc }, h, 4);
      s.part((mb, lod) => {
        const e = new Rng(own);
        if (lod > 1) {
          if (i) return;
          const Q = q0;
          for (const k of 'frbl') wall(mb, Q, k, -s.drop, H, M.CORRUGATED, s.wall);
          mb.use(s.roof, M.ROOF_METAL).box(Q.x0, H, Q.z0, Q.x1, H, Q.z1, 'Y');
          return;
        }
        for (const k of 'fb' + (i === 0 || stag ? 'l' : '') + (i === n - 1 || stag ? 'r' : ''))
          for (const [y0, y1, m, hx, by, f] of body) wall(mb, q, k, y0, y1, m, hx, by, f ?? y1 - y0);
        if (roof === 'span')
          spanRoof(
            mb,
            q,
            h,
            { axis: 'z', n: 1, rise: 1.5, hex: s.roof, wallHex: c, lights: lod ? 0 : 9, gutter: false },
            own,
            lod,
          );
        else if (roof === 'barrel')
          K.barrelRoof(
            mb,
            q.x0 + 0.12,
            q.z0,
            q.x1 - 0.12,
            q.z1,
            h,
            { axis: 'z', rise: 1.4, hex: s.roof, wall: c, over: 0 },
            lod,
          );
        else if (roof === 'lean')
          K.leanTo(
            mb,
            q.x0,
            q.z0,
            q.x1,
            q.z1,
            h,
            { rise: 1.4, high: face === 'f' ? 'f' : 'b', over: 0, hex: s.roof, wall: c, wallMat: M.CORRUGATED },
            lod,
          );
        else {
          K.parapet(mb, q, h, { kind: 'plain', h: 0.8, hex: c, mat: M.CORRUGATED }, lod);
          if (!lod && e.chance(0.7)) K.chiller(mb, mx(q), mz(q), h, { w: 3, d: 1.5 });
        }
        K.onSide(mb, q, face, (len) => {
          const W = Math.min(4.4, len * 0.5),
            a = e.chance(0.5) ? 0.6 : len - 0.6 - W,
            d = a > len / 2 - W / 2 ? a / 2 : (a + W + len) / 2;
          K.rollerDoor(mb, a, a + W, 0, 0, Math.min(4.3, h - 1.6), { hex: acc, open: e.chance(0.3) ? 0.88 : 0 }, lod);
          if (lod) return;
          const f2 = Math.min(d, len - d) > 1;
          if (f2) {
            K.door(mb, d, 0, 0, 0.95, 2.1, { kind: 'glass', canopy: true, hex: acc });
            if (h > 6.4) K.windowGeo(mb, d, 3.6, 0, Math.min(2.2, Math.min(d, len - d) * 1.5), 1.3, { kind: 'fixed' });
          }
          K.fasciaSign(
            mb,
            a + W / 2,
            Math.min(4.3, h - 1.6) + 0.35,
            0,
            Math.min(W, 3.6),
            0.75,
            { group: 'industry' },
            e,
            0,
          );
        });
        if (!lod)
          K.onSide(mb, q, face === 'f' ? 'b' : 'f', (len) => {
            if (face !== 'f' || q.z0 + b.d / 2 > 1.4)
              /* no door onto the fence */ K.door(mb, len * 0.3, 0, 0, 0.95, 2.1, { kind: 'metal' });
            K.vent(mb, len * 0.7, 2.6, 0, { kind: 'grille', w: 0.7 });
          });
      }, 2);
    }
  });
  if (deep) {
    const y = { ...M, z0: rows[1].z1 + 0.5, z1: rows[0].z0 - 0.5 };
    s.put({ ...y, z0: mz(y) - 2.6, z1: mz(y) + 2.6 }, 'b', (mb, lod, e, w) => {
      const n = Math.floor((w - 4) / 2.5);
      if (n > 1) K.parkedCars(mb, -n * 1.25, n * 1.25, -2.5, 0, { fill: 0.55, stops: false }, e, lod);
    });
  }
}
/** Old brick mill: three or four floors of tall windows, stair tower with a pointed roof, round chimney, weaving sheds. */
function planMill(s) {
  const { r, b } = s,
    L = layout(s, { back: 0.6, strip: 6.5 });
  let M = L.main;
  s.fence = { kind: 'brick', h: 1.5 };
  frontage(s, L, { green: 0.55 });
  const c = r.pick(BRICK),
    pale = 0xe6dccb,
    fl = clamp(b.floors, 2, 5),
    fh = 4.3,
    H = fl * fh + 0.8,
    D = clamp(dz(M) * 0.45, 8, 17),
    long = dz(M) > 20,
    [bar, back] = long ? cut(M, r.chance(0.7) ? 'f' : 'b', D, 0) : [M, null],
    tl = r.chance(0.5),
    T = 5.4,
    win = r.pick([M.WIN_ARCH, M.WIN_INDUSTRIAL, M.WIN_ARCH]),
    roofC = r.pick([0x5f6f88, 0xb5614c, 0x7a6a78, 0x6e8a78]),
    bx = { ...bar, z1: bar.z1 - 1.2 };
  const skin = (_, h) => [
      [0, 1, M.STONE, 0xc9c4ba],
      [1, h - 0.7, win, c, 3.4, fh],
      [h - 0.7, h, M.BRICK, mixHex(c, 0xffffff, 0.12)],
    ],
    front = bar.z1 > M.z1 - 0.1;
  hall(s, bx, {
    H,
    skin,
    roof: {
      kind: 'span',
      axis: 'x',
      n: dz(bx) > 14 ? 2 : 1,
      rise: Math.min(3.2, dz(bx) * 0.24),
      hex: roofC,
      lights: 7,
      vents: 0,
    },
    sides: { f: 'blank', l: 'blank', r: 'blank', b: back && !front ? 'blank' : 'blank' },
    skip: { f: [[M.x0, M.x1]], ...(back ? { b: [[M.x0, M.x1]] } : {}) },
  });
  s.part((mb, lod) =>
    K.bands(
      mb,
      bx,
      Array.from({ length: fl - 1 }, (_, i) => 1 + ((i + 1) * (H - 1.7)) / fl - 0.12),
      { h: 0.24, d: lod ? 0.15 : 0.08, hex: pale, mat: M.STONE },
      lod,
    ),
  );
  const wide = back && wx(back) > 26,
    cyL = r.chance(0.5),
    cyW = wide ? clamp(wx(back) * 0.3, 8, 18) : 0,
    tx =
      !front && wide
        ? cyL
          ? back.x0 + cyW / 2
          : back.x1 - cyW / 2
        : tl
          ? bx.x0 + r.f(0.12, 0.3) * wx(bx)
          : bx.x1 - r.f(0.12, 0.3) * wx(bx),
    t = { x0: tx - T / 2, x1: tx + T / 2, z0: bx.z1 - T + 1.2, z1: bx.z1 + 1.2 },
    th = H + r.f(4, 7),
    top = r.i(0, 2);
  s.solid(t, th, c, roofC);
  s.part((mb, lod, e) => {
    const y = lod > 1 ? -s.drop : 0;
    wall(mb, t, 'f', y, th, win, c, 2.7, fh);
    for (const k of 'lr') {
      K.onSide(mb, t, k, (len) => {
        const A = k === 'r' ? 0 : len - 1.2;
        mb.use(c, M.BRICK).box(A, y, 0, A + 1.2, H - 0.3, 0, 'Z');
      });
      wall(mb, t, k, H - 0.3, th, M.BRICK, c);
    }
    wall(mb, t, 'b', H, th, M.BRICK, c);
    if (top)
      mb.use(roofC, M.ROOF_TILE).hip(t.x0, t.z0, t.x1, t.z1, th, top > 1 ? 4.4 : 2.4, { over: lod > 1 ? 0 : 0.4 });
    else K.parapet(mb, t, th, { kind: 'crenel', h: 1.2, hex: c, mat: M.BRICK }, lod);
    if (lod) return;
    K.onSide(mb, t, 'f', () => {
      if (front || wide)
        K.entrance(
          mb,
          T / 2,
          0,
          0,
          {
            kind: 'apartment',
            w: 2,
            accent: 0x6b4f3a,
            group: 'old',
            sign: true,
            depth: front ? s.porch(t.z1, 1.2) : 1.2,
          },
          e,
          0,
        );
      if (th - H > 3) {
        K.disc(mb.use(pale, M.STONE), T / 2, th - 1.9, 0.06, 1.15, 16);
        K.disc(mb.use(0xf8f4ea, M.EMISSIVE, 30), T / 2, th - 1.9, 0.09, 0.95, 16);
        mb.use(0x3f4b66, M.PLAIN);
        mb.box(T / 2 - 0.04, th - 1.9, 0.13, T / 2 + 0.04, th - 1.2, 0.13, 'Z');
        mb.box(T / 2, th - 1.94, 0.16, T / 2 + 0.5, th - 1.86, 0.16, 'Z');
      }
    });
  }, 2);
  if (back) {
    const [cy, shed] = wide ? cut(back, cyL ? 'l' : 'r', cyW, 0.6) : [null, back],
      hS = r.f(5, 6.5);
    hall(s, shed, {
      H: hS,
      skin: (_, h) => [
        [0, 0.7, M.STONE, 0xc9c4ba],
        [0.7, h, M.WIN_ARCH, c, 4, h - 0.7],
      ],
      roof: { kind: 'saw', step: 6, rise: 2.2, axis: r.pick(['x', 'z']), hex: roofC },
      sides: { b: 'back', l: 'side', r: 'side', f: 'work' },
      skip: { [front ? 'f' : 'b']: [[shed.x0, shed.x1]] },
    });
    if (cy) {
      const ch = { x: mx(cy), z: front ? cy.z0 + 3.4 : cy.z1 - 3.4 };
      chimney(s, ch.x, ch.z, 1.7, H + r.f(12, 20), {
        bands: [c, mixHex(c, 0xffffff, 0.08), c, pale],
        n: 7,
        mat: M.BRICK,
        taper: 0.62,
        plats: 0,
      });
      const g = front ? { ...cy, z0: cy.z0 + 6.5, z1: cy.z1 - 1.5 } : { ...cy, z0: cy.z0 + 3, z1: cy.z1 - 6.5 };
      if (dz(g) > 3) s.put(grow(g, -0.5), 'b', (mb, lod, e, w, d) => greenBed(mb, lod, e, w, d));
    }
  }
  if (L.lane)
    clutter(
      s,
      { ...L.lane, x0: L.S > 0 ? L.lane.x1 - 1.6 : L.lane.x0, x1: L.S > 0 ? L.lane.x1 : L.lane.x0 + 1.6, z1: M.z1 - 5 },
      L.near,
      ['reels', 'crates', 'pallets', 'bins'],
      0.5,
    );
}

// ================================================================================================ special lots
/** Bus depot. kind 0: workshop hall with tall doors and open rows; 1: rows under a solar canopy, two-storey crew house. */
function planDepot(s, kind) {
  const { r, b } = s,
    L = layout(s, { laneW: 9, back: 0.6, apron: 9, strip: 5.6, gate: 8 });
  let M = L.main;
  s.fence = { kind: r.pick(['mesh', 'bars']), h: 1.9 };
  frontage(s, L, { green: 0.35 });
  const liv = r.pick([['bus_city'], ['bus_city', 'bus_city', 'bus_mini'], ['bus_city', 'bus_coach', 'bus_double']]),
    X = wx(M) > dz(M) * 1.1;
  const [hq, yd] = cut(M, X ? L.away : 'b', clamp((X ? wx(M) : dz(M)) * r.f(0.3, 0.4), 13, 30), 12),
    H = kind ? r.f(6, 7) : r.f(6.6, 8.5),
    face = X ? L.near : 'f';
  const [o, wk] =
      kind || Math.max(wx(hq), dz(hq)) > 30
        ? cut(hq, X ? 'f' : L.near, clamp((X ? dz(hq) : wx(hq)) * 0.34, 8, 18), 0)
        : [null, hq],
    cover = X ? 'f' : L.near;
  hall(s, wk, {
    H,
    skin: r.pick(['panel', 'two', 'clean', 'metal']),
    roof: {
      kind: r.pick(['span', 'flat', 'barrel']),
      axis: X ? 'z' : 'x',
      n: 2,
      rise: 2,
      gear: ['solar', 'plant'],
      solar: 0.5,
    },
    sides: { [face]: 'doors', b: 'back' },
    skip: o ? { [cover]: [[-999, 999]] } : {},
    bay: 6,
    sign: o ? null : 'f',
    stripe: true,
  });
  if (o) office(s, o, clamp(b.floors, 2, 3), { face, back: X ? 'b' : L.near === 'r' ? 'l' : 'r' });
  if (wx(yd) < 6 || dz(yd) < 6) return;
  const wz = dz(yd),
    rowD = 11.6,
    nR = clamp(Math.floor((wz + 7) / (rowD + 7)), 1, 5),
    gap = nR > 1 ? (wz - nR * rowD) / (nR - 1) : 0;
  if (wz < rowD)
    return truckBays(s, yd, 'b', ['bus_mini', ...(wz > 10.8 ? ['bus_city'] : [])], { fill: 0.7, bay: 3.5 });
  for (let i = 0; i < nR; i++) {
    const z0 = yd.z0 + i * (rowD + gap),
      q = { ...yd, z0, z1: z0 + rowD },
      wash = i === nR - 1 && nR > 1 && wx(yd) > 26 && r.chance(0.8),
      [w, p] = wash ? cut(q, 'r', 6, 2) : [null, q];
    truckBays(s, p, i % 2 ? 'f' : 'b', liv, { fill: r.f(0.5, 0.8), bay: 3.5 });
    if (kind || (i === 0 && r.chance(0.5))) {
      const hx = r.pick([0xa9c4d8, 0xe3e8ec, s.roof]);
      s.solid(p, 5.4, hx, hx);
      s.put(
        p,
        'b',
        (mb, lod, e, W, d) => {
          const cy = 4.6;
          mb.use(hx, M.METAL_PANEL).box(-W / 2, cy, -d / 2, W / 2, cy + 0.4, d / 2, 'xXyYzZ');
          mb.use(PALE, M.PLAIN);
          const m = Math.max(1, Math.round(W / (lod ? 21 : 10.5)));
          if (lod < 2)
            for (let k = 0; k <= m; k++)
              mb.cbox(clamp(-W / 2 + (k * W) / m, -W / 2 + 0.3, W / 2 - 0.3), 0, -d / 2 + 0.4, 0.4, cy, 0.4, 'xXzZ');
          else mb.box(-W / 2, -s.drop, -d / 2 + 0.2, W / 2, cy, -d / 2 + 0.6, 'xXzZ');
          if (lod < 2 && kind)
            solar(mb, { x0: -W / 2 + 0.8, x1: W / 2 - 0.8, z0: -d / 2 + 0.8, z1: d / 2 - 0.6 }, cy + 0.4, lod);
        },
        2,
      );
    }
    if (w)
      s.put(w, 'b', (mb, lod, e, W, d) => {
        const a = 4.3;
        mb.use(0x5fa8dc, M.PLAIN);
        for (const z of [-2.5, 0.5]) {
          for (const x of [-a / 2, a / 2]) mb.cbox(x, 0, z, 0.4, 4.4, 0.6, 'xXzZ');
          mb.box(-a / 2 - 0.2, 4.4, z - 0.3, a / 2 + 0.2, 4.8, z + 0.3, 'xXyYzZ');
          if (!lod)
            for (const x of [-a / 2 + 0.55, a / 2 - 0.55]) {
              mb.use(e.pick([RED, 0x2f7fc9]), M.LEAVES).cyl(x, 0.3, z, 0.38, 3.8, 9);
              mb.use(0x5fa8dc, M.PLAIN);
            }
        }
        if (!lod) hatch(mb, -W / 2 + 0.3, d / 2 - 3, W / 2 - 0.3, d / 2 - 0.4, 0x7cc4e8);
      });
  }
}
/** Open-air substation: portals, busbars, transformers between fire walls, switch house. */
function planYardStation(s) {
  const { r } = s,
    L = layout(s, { lane: false, back: 0.3, gate: 4.2 });
  s.kind = 'gravel';
  s.fence = { kind: 'mesh', h: 2.3 };
  const M = L.main,
    g = { ...L.gate, z1: s.Z, z0: M.z1 };
  s.area(g, 'asphalt');
  if (wx(L.strip) > 5)
    s.put({ ...L.strip, z0: Math.max(L.strip.z0, L.strip.z1 - 2.2) }, 'b', (mb, lod, e, w, d) =>
      greenBed(mb, lod, e, w, d, { trees: false }),
    );
  const [hq, y] = cut(M, wx(M) > 30 ? L.away : 'b', clamp((wx(M) > 30 ? wx(M) : dz(M)) * 0.28, 4.5, 11), 1.4);
  hall(
    s,
    { ...hq, z1: hq.z1 - 0.3 },
    {
      H: r.f(4, 5.2),
      skin: r.pick(['panel', 'block', 'two']),
      roof: { kind: r.pick(['flat', 'span']), axis: wx(hq) > dz(hq) ? 'x' : 'z', n: 1, rise: 0.9, gear: ['plant'] },
      sides: { f: 'side', l: 'back', r: 'back' },
      sign: null,
    },
  );
  const td = Math.min(6.4, dz(y) * 0.4),
    [tr, sw] = cut(y, 'f', td, 0.6),
    n = clamp(Math.floor(wx(tr) / 6.6), 1, 4),
    k = Math.min(1, (td - 0.8) / 3.8, (wx(tr) / n - 1) / 5.2);
  s.put(tr, 'b', (mb, lod, e, w, d) => {
    const p = w / n;
    for (let i = 0; i < n; i++) K.at(mb, -w / 2 + (i + 0.5) * p, 0, 0, 0, () => trafo(mb, lod, e, k));
    mb.use(0xd3d8da, M.CONCRETE);
    for (let i = 1; i < n; i++) mb.cbox(-w / 2 + i * p, 0, 0, 0.3, 4.4 * k + 0.6, d - 0.6);
  });
  const H = r.f(7, 10),
    rows = clamp(Math.floor(dz(sw) / 5), 1, 5),
    zs = Array.from({ length: rows }, (_, i) => (rows === 1 ? mz(sw) : lerp(sw.z0 + 1, sw.z1 - 1, i / (rows - 1)))),
    x0 = sw.x0 + 0.9,
    x1 = sw.x1 - 0.9,
    spans = wx(sw) > 24 ? 2 : 1;
  s.solid({ x0, x1, z0: sw.z0, z1: sw.z1 }, H * 0.5, 0xb9c4cc, 0xc9cfd3);
  s.part((mb, lod) => {
    if (lod > 1) {
      for (const z of zs) {
        mb.use(0xb9c4cc, M.PLAIN).box(x0, H - 0.5, z - 0.2, x1, H, z + 0.2, 'xXyYzZ');
        for (const x of [x0, x1]) mb.cbox(x, 0, z, 0.4, H, 0.4, 'xXzZ');
      }
      return;
    }
    zs.forEach((z) => {
      for (let j = 0; j < spans; j++) {
        const a = lerp(x0, x1, j / spans) + (j ? 0.9 : 0),
          c = lerp(x0, x1, (j + 1) / spans) - (j < spans - 1 ? 0.9 : 0);
        portal(mb, lod, a, c, z, H);
        if (lod)
          for (let i = 0; i < 3; i++) {
            const x = lerp(a, c, (i + 0.8) / 3.6),
              n = zs.indexOf(z),
              z2 = zs[n + 1];
            if (z2 - z >= 2.4) mb.use(0xa88a84, M.PLAIN).cbox(x, 0, (z + z2) / 2, 0.4, 3.45, 1.5, 'xXzZY');
          }
      }
    });
    if (lod) return;
    mb.use(0x7d8894, M.PLAIN);
    for (let j = 0; j < spans; j++) {
      const a = lerp(x0, x1, j / spans) + (j ? 0.9 : 0),
        c = lerp(x0, x1, (j + 1) / spans) - (j < spans - 1 ? 0.9 : 0);
      for (let i = 0; i < 3; i++) {
        const x = lerp(a, c, (i + 0.8) / 3.6);
        if (rows > 1)
          mb.tube(
            [
              [x, H - 1.88, zs[0]],
              [x, H - 1.88, zs[rows - 1]],
            ],
            0.035,
            4,
          );
        for (let q = 0; q < rows - 1; q++) {
          const z = (zs[q] + zs[q + 1]) / 2;
          if (zs[q + 1] - zs[q] < 2.4) continue;
          mb.use(STEEL, M.PLAIN).cbox(x, 0, z, 0.3, 2.1, 0.3, 'xXzZ');
          mb.cbox(x, 2.1, z, 0.35, 0.15, 1.7, 'xXyYzZ');
          mb.use(0xb5705a);
          for (const e of [-0.65, 0.65]) mb.cyl(x, 2.25, z + e, 0.11, 1.15, 6, { r1: 0.07 });
          mb.use(0x7d8894).box(x - 0.03, 3.4, z - 0.7, x + 0.03, 3.46, z + 0.7, 'xXyYzZ');
          K.beam(mb, [x, 3.45, z], [x, H - 1.9, z], 0.03, 0.03, false);
        }
      }
    }
  }, 2);
}
/** Indoor substation of the inner city: closed building with louvres and transformer cells open to the sky. */
function planHouseStation(s) {
  const { r, b } = s,
    L = layout(s, { lane: false, back: 0.5, gate: 4 }),
    M = L.main;
  s.fence = { kind: 'metal', h: 1.8 };
  frontage(s, L, { green: 0.7 });
  const fl = clamp(b.floors, 2, 4),
    fh = 4.4,
    H = fl * fh,
    hexes = r.pick([
      [0xe9dcc6, 0xb9695a],
      [0xdfe6ea, 0x8fa6c2],
      [0xf1eee6, 0x9fb59a],
    ]),
    [cq, m] = cut(M, wx(M) > 19 ? L.near : 'f', clamp(wx(M) > 19 ? wx(M) * 0.34 : 5, 5, 13), 0),
    skin = () => {
      const B = [[0, 1, M.STONE, 0xc9ced0]];
      for (let i = 0; i < fl; i++) {
        const a = 1 + ((H - 1) * i) / fl,
          c = 1 + ((H - 1) * (i + 1)) / fl;
        B.push(
          [a, c - 1.5, M.TILE_SMALL, hexes[0]],
          [c - 1.5, c, i % 2 ? M.LOUVER : M.TILE_SMALL, i % 2 ? hexes[1] : hexes[0], 2.4, 1.5],
        );
      }
      return B;
    };
  const side = wx(M) > 19 ? L.near : 'f';
  hall(s, m, {
    H,
    skin,
    roof: { kind: 'flat', gear: ['plant'], edge: 'coping' },
    sides: { f: 'side', l: 'back', r: 'back', b: 'back' },
    skip: { [side]: [[-999, 999]], ...(side !== 'f' ? { f: [[mx(m) - 2.2, mx(m) + 2.2]] } : {}) },
  });
  if (side !== 'f')
    s.part((mb, lod, e) =>
      K.onSide(mb, m, 'f', (w) =>
        K.entrance(
          mb,
          w * 0.5,
          0,
          0,
          { kind: 'apartment', w: 2, accent: hexes[1], group: 'industry', sign: true, depth: 0.8 },
          e,
          lod,
        ),
      ),
    );
  const h = 5.6,
    W = grow(cq, -0.02),
    n = clamp(Math.round((side === 'f' ? wx(W) : dz(W)) / 6.5), 1, 5);
  s.solid(cq, h, hexes[0]);
  s.put(
    W,
    side === 'f' ? 'b' : side === 'r' ? 'l' : 'r',
    (mb, lod, e, w, d) => {
      const t = 0.35,
        y = lod > 1 ? -s.drop : 0;
      mb.use(hexes[0], M.TILE_SMALL);
      if (lod > 1) {
        mb.box(-w / 2, y, -d / 2 + 0.05, w / 2, h, d / 2);
        return;
      }
      mb.box(-w / 2, 0, -d / 2 + 0.05, -w / 2 + t, h, d / 2);
      mb.box(w / 2 - t, 0, -d / 2 + 0.05, w / 2, h, d / 2);
      const p = w / n;
      for (let i = 1; i < n; i++) mb.cbox(-w / 2 + i * p, 0, 0, t, h - 0.4, d - 0.3);
      const kk = Math.min(1, (p - 0.8) / 5.2, (d - 1.4) / 3.6);
      for (let i = 0; i < n; i++) K.at(mb, -w / 2 + (i + 0.5) * p, 0, -0.3, 0, () => trafo(mb, lod, e, kk));
      if (lod) return;
      mb.use(0x9db0b8, M.MESH);
      for (let i = 0; i < n; i++)
        mb.box(
          -w / 2 + i * p + t / 2 + 0.02,
          0.1,
          d / 2 - 0.2,
          -w / 2 + (i + 1) * p - t / 2 - 0.02,
          3,
          d / 2 - 0.2,
          'zZ',
        );
    },
    2,
  );
}
/** Waterworks. kind 0: rectangular basins and filter hall, lawns; 1: round settling tanks, covered reservoir, water tower. */
function planWater(s, kind) {
  const { r, b } = s,
    L = layout(s, { laneW: 6, back: 0.4, apron: 6, strip: 6 }),
    M = L.main;
  s.kind = 'grass';
  s.fence = { kind: r.pick(['bars', 'mesh', 'metal']), h: 1.9 };
  s.area({ ...L.lane, z1: s.Z }, 'asphalt');
  s.area({ ...L.apron, x1: L.S > 0 ? L.lane.x0 : L.apron.x1, x0: L.S > 0 ? L.apron.x0 : L.lane.x1 }, 'asphalt');
  s.area(L.strip, 'asphalt');
  frontage(s, L, { green: 0.7 });
  const [hq, rest] = cut(M, 'f', clamp(dz(M) * 0.26, 9, 18), 3),
    [hall1, o] = cut(hq, r.chance(0.5) ? 'l' : 'r', wx(hq) * r.f(0.55, 0.7), 3),
    tile = r.chance(0.5),
    H = r.f(6.5, 8.5);
  hall(s, hall1, {
    H,
    skin: tile
      ? (_, h) => [
          [0, 0.8, M.STONE, 0xc9ced0],
          [0.8, h - 0.7, M.WIN_ARCH, 0xd98b66, 4.2, h - 1.5],
          [h - 0.7, h, M.BRICK, 0xe2a77a],
        ]
      : 'frame',
    fh: H,
    roof: {
      kind: r.pick(['span', 'flat', 'barrel']),
      axis: 'x',
      rise: 2,
      n: 1,
      gear: ['sky', 'solar'],
      hex: tile ? 0x5f8f8a : s.roof,
    },
    sides: { b: 'back', f: 'side' },
    sign: 'f',
  });
  office(s, { ...o, z0: o.z1 - Math.min(dz(o), 11) }, 2, { style: tile ? 'tile' : 'ribbon', room: 3.6 });
  const T = kind && wx(rest) > 50 ? 14 : 0,
    [tw, area] = T ? cut(rest, r.chance(0.5) ? 'l' : 'r', T, 3) : [null, rest];
  if (tw) {
    const h = r.f(24, 34),
      R = 5.6,
      hx = r.pick([0xf1f3f2, 0xb5d8f2, 0xe9dcc6]),
      tz = tw.z1 - 8;
    s.solid({ x0: mx(tw) - 5, x1: mx(tw) + 5, z0: tz - 5, z1: tz + 5 }, h + 2, hx, hx);
    s.part((mb, lod) => waterTower(mb, lod, mx(tw), tz, h, R, hx, s.acc2, s.drop), 2);
    if (tz - 9 > tw.z0) s.put({ ...tw, z1: tz - 8 }, 'b', (mb, lod, e, w, d) => greenBed(mb, lod, e, w, d));
  }
  if (kind) {
    const R0 = clamp(Math.min(wx(area) / 2, dz(area)) / 2 - 1.2, 5, 15),
      nx = Math.max(1, Math.floor(wx(area) / (2 * R0 + 3))),
      nz = Math.max(1, Math.floor((dz(area) + 3) / (2 * R0 + 3)));
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const x = lerp(area.x0, area.x1, (i + 0.5) / nx),
          z = lerp(area.z0, area.z1, (j + 0.5) / nz),
          h = r.f(1.1, 1.8);
        s.solid({ x0: x - R0 * 0.9, x1: x + R0 * 0.9, z0: z - R0 * 0.9, z1: z + R0 * 0.9 }, h, 0xd8dee0, 0x7cc4e8);
        s.part((mb, lod, e) => K.at(mb, x, 0, z, 0, () => clarifier(mb, lod, e, R0 - 0.1, h)), 2, R0, 24);
      }
  } else {
    const nx = Math.max(1, Math.round(wx(area) / r.f(24, 34))),
      nz = Math.max(1, Math.round(dz(area) / r.f(20, 34)));
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const g = 3,
          w = (wx(area) - g * (nx - 1)) / nx,
          d = (dz(area) - g * (nz - 1)) / nz,
          x0 = area.x0 + i * (w + g),
          z0 = area.z0 + j * (d + g),
          q = { x0, x1: x0 + w, z0, z1: z0 + d },
          h = r.f(1, 1.7),
          c = r.i(2, 6),
          lawn = (i + j * 2 + (b.seed & 3)) % 5 === 4;
        if (lawn) {
          s.solid(q, 2, 0xa6d27c, 0xa6d27c);
          s.put(q, 'b', (mb, lod, e, W, D) => {
            K.sweep(
              mb.use(0xa6d27c, M.GRASS),
              K.outline({ x0: -W / 2, x1: W / 2, z0: -D / 2, z1: D / 2 }),
              [
                [-2.6, 1.8],
                [0, 0.02],
              ],
              { closed: true, caps: false },
            );
            mb.box(-W / 2 + 2.6, 1.8, -D / 2 + 2.6, W / 2 - 2.6, 1.8, D / 2 - 2.6, 'Y');
            if (!lod)
              for (let k = 0; k < 6; k++)
                mb.use(0xe3e8ec, M.PLAIN).cyl(
                  lerp(-W / 2 + 4, W / 2 - 4, ((k % 3) + 0.5) / 3),
                  1.8,
                  (k > 2 ? 1 : -1) * D * 0.2,
                  0.25,
                  0.9,
                  8,
                );
          });
          continue;
        }
        s.solid(q, h, 0xd8dee0, 0x7cc4e8);
        s.put(
          q,
          w >= d ? 'b' : 'l',
          (mb, lod, e, W, D) => {
            if (lod > 1) {
              mb.use(0xd8dee0, M.CONCRETE).box(-W / 2, -s.drop, -D / 2, W / 2, h, D / 2, 'xXzZ');
              mb.use(0x7cc4e8, M.WATER_STILL).box(-W / 2, h, -D / 2, W / 2, h, D / 2, 'Y');
              return;
            }
            basin(mb, lod, W, D, { h, cells: c });
          },
          2,
        );
      }
  }
}
/** Oil depot: big floating-roof and cone tanks behind bunds, pump house, loading rack for tankers. */
function planTanks(s, kind) {
  const { r } = s,
    L = layout(s, { laneW: 8, back: 0.3, apron: 7, strip: 6 }),
    M = L.main;
  s.many = true;
  s.kind = 'concrete';
  s.hex = 0xc9cdc9;
  s.fence = { kind: 'mesh', h: 2.3 };
  frontage(s, L, { green: 0.4 });
  lanes(s, L, { weigh: true });
  const X = wx(M) > dz(M),
    [sv, rest] = cut(M, X ? L.near : 'f', clamp((X ? wx(M) : dz(M)) * 0.2, 9, 22), 4),
    rk = X ? cut(sv, 'f', clamp(dz(sv) * 0.55, 10, 22), 2) : cut(sv, L.near, clamp(wx(sv) * 0.55, 14, 40), 3);
  {
    const q = grow(rk[0], -0.3),
      along = dz(q) > 14 && wx(q) < 22,
      H = 5.6;
    s.solid(q, H + 0.8, s.acc);
    s.put(
      q,
      along ? 'b' : L.near,
      (mb, lod, e, w, d) => {
        const Y = lod > 1 ? -s.drop : 0;
        mb.use(0xf1f3f2, M.METAL_PANEL).box(-w / 2, H, -d / 2, w / 2, H + 0.8, d / 2, 'yYxXzZ');
        mb.use(s.acc, M.PLAIN);
        if (lod > 1) {
          mb.cbox(0, Y, 0, w * 0.5, H - Y, 0.6, 'zZ');
          return;
        }
        for (const x of [-w / 2 + 0.6, 0, w / 2 - 0.6])
          for (const z of [-d / 2 + 0.8, d / 2 - 0.8]) mb.cbox(x, Y, z, 0.4, H - Y, 0.4, 'xXzZ');
        K.sweep(
          mb,
          K.outline({ x0: -w / 2, x1: w / 2, z0: -d / 2, z1: d / 2 }),
          [
            [0.06, H + 0.6],
            [0.06, H + 0.3],
          ],
          { closed: true, caps: false },
        );
        const n = w > 10 ? 2 : 1;
        for (let i = 0; i < n; i++)
          if (d > 17 && e.chance(0.85))
            K.prop(mb, 'truck_tanker', n > 1 ? (i ? w / 4 : -w / 4) : (w / 4) * 0.9, 0, 0, i ? PI : 0, 1, i + 1);
        if (lod) return;
        mb.use(CONC, M.CONCRETE).cbox(-0.0, 0, 0, 1.1, 0.25, d * 0.6);
        for (let i = 0; i < 4; i++) {
          const z = (i - 1.5) * d * 0.14;
          mb.use(e.pick([RED, YEL, 0x2f7fc9, 0x3f9a78]), M.PLAIN).cbox(0, 0.25, z, 0.7, 1.7, 0.7);
          pipe(
            mb.use(0xb9c4cc),
            [
              [0, 1.95, z],
              [0, H - 0.6, z],
              [0, H - 0.02, z],
            ],
            0.1,
            6,
          );
        }
      },
      2,
    );
  }
  if (rk[1] && Math.min(wx(rk[1]), dz(rk[1])) > 5)
    hall(s, grow(rk[1], -0.6), {
      H: r.f(4, 5.4),
      skin: r.pick(['panel', 'two', 'block']),
      roof: { kind: r.pick(['span', 'flat']), axis: wx(rk[1]) > dz(rk[1]) ? 'x' : 'z', rise: 1, gear: ['plant'] },
      sides: { f: 'side', l: 'side', r: 'side', b: 'back' },
    });
  const white = [0xf1f3f2, 0xeef0ea, 0xe3ecf0, 0xe9e4d4];
  if (!kind) {
    const n = clamp(Math.round(Math.max(wx(rest), dz(rest)) / r.f(34, 52)), 1, 4);
    split(r, rest, n, 4.6, 0.35).forEach((q, i) =>
      tankGroup(s, q, {
        rMax: i % 2 ? r.f(4.5, 7) : r.f(10, 18),
        h: i % 2 ? [8, 13] : [11, 16],
        hexes: white,
        stripe: i % 2 === 0,
        roof: i % 2 ? undefined : r.pick(['flat', 'cone', 'dome']),
        fill: 0.95,
        gap: i % 2 ? 2 : 4,
      }),
    );
  } else {
    const X2 = wx(rest) >= dz(rest),
      [g, blt] = cut(rest, X2 ? L.away : 'b', (X2 ? wx(rest) : dz(rest)) * r.f(0.55, 0.68), 4),
      R = clamp(Math.min(wx(g), dz(g)) * 0.36, 3.5, 9),
      nx = Math.max(1, Math.floor(wx(g) / (2.6 * R))),
      nz = Math.max(1, Math.floor(dz(g) / (2.6 * R))),
      hx = r.pick([0xf1f3f2, 0xdfeae6, 0xd9e6ee]);
    s.area(g, 'gravel');
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const x = lerp(g.x0, g.x1, (i + 0.5) / nx),
          z = lerp(g.z0, g.z1, (j + 0.5) / nz);
        s.solid({ x0: x - R * 0.9, x1: x + R * 0.9, z0: z - R * 0.9, z1: z + R * 0.9 }, 2 * R + 1.6, hx, hx);
        s.part((mb, lod) => ball(mb, x, z, 0, R, hx, lod, s.drop), 2, R ** 3, 20);
      }
    if (Math.min(wx(blt), dz(blt)) > 7) {
      s.area(blt, 'gravel');
      s.put(
        grow(blt, -0.8),
        wx(blt) > dz(blt) ? 'b' : 'l',
        (mb, lod, e, w, d) => {
          const n = clamp(Math.floor(w / 4.4), 1, 8),
            p = Math.min(5.4, w / n),
            l = Math.min(d - 1, 18),
            R2 = 1.6;
          if (lod > 1) {
            mb.use(hx, M.CORRUGATED).cbox(0, 0.8, 0, n * p - 1, 3, l, 'xXzZY');
            return;
          }
          for (let i = 0; i < n; i++) {
            const x = (i - (n - 1) / 2) * p;
            hcyl(mb.use(hx, M.METAL_PANEL), x, 2.4, -l / 2, R2, l, lod ? 7 : 14);
            if (lod) continue;
            mb.use(CONC, M.CONCRETE);
            for (const z of [-l * 0.3, l * 0.3]) mb.cbox(x, 0, z, 2.4, 1.6, 0.6, 'xXzZ');
            mb.use(s.acc, M.PLAIN);
            hcyl(mb, x, 2.4, -0.4, R2 + 0.04, 0.8, 14, false);
            mb.use(0xd3a93a).cbox(x, 3.98, l * 0.2, 0.7, 0.5, 0.7);
          }
          if (!lod)
            pipe(
              mb.use(0xd3a93a),
              [
                [-w / 2 + 0.3, 0.9, l / 2 + 0.3],
                [w / 2 - 0.3, 0.9, l / 2 + 0.3],
              ],
              0.14,
              6,
            );
        },
        2,
      );
    }
  }
}
/** Car breaker: long aisles of flattened cars, crusher, grab, tin fence, office containers. */
function planBreaker(s) {
  const { r } = s,
    L = layout(s, { back: 0.2, strip: 5.4, gate: 6 }),
    M = L.main;
  s.kind = r.pick(['soil', 'concrete']);
  s.fence = { kind: 'tin', h: r.f(2.2, 2.9), hex: r.pick([0x9fb8c4, 0xb58f6f, 0xa9b8a0, 0x8fa6c2]) };
  const st = L.strip;
  if (wx(st) > 6)
    clutter(s, { ...st, z0: st.z1 - Math.min(dz(st), 3) }, 'f', ['hut', 'skip', 'box20', 'barrels', 'kei'], 0.95);
  const [bk, m1] = cut(M, 'b', clamp(dz(M) * 0.38, 4.6, 14), clamp(dz(M) * 0.08, 0.8, 5)),
    [sd, mid] = wx(m1) > 13 ? cut(m1, L.away, clamp(wx(m1) * 0.32, 4.4, 14), 0.8) : [null, m1];
  s.solid(bk, 3, 0x9fa3a8, 0xb0a49c);
  s.put(bk, 'b', (mb, lod, e, w, d) => carPile(mb, lod, e, w, d), 2);
  if (sd) {
    if (r.chance(0.5) && dz(sd) > 6) s.put(sd, L.away, (mb, lod, e, w, d) => carPile(mb, lod, e, w, d), 2);
    else
      s.put(
        sd,
        L.away,
        (mb, lod, e, w, d) => {
          openShed(mb, lod, w, d, 5.2, { back: true, hex: s.roof, wall: s.wall, rise: 1.2 });
          if (lod < 2)
            K.at(mb, 0, 0, 0, 0, () =>
              bunkers(mb, lod, e, w - 1.6, d - 1.6, {
                cols: [0xb58a6a, 0x9aa3ad, 0xa8745c],
                h: 1.8,
                bay: 6,
                mats: [M.RUST, M.GRAVEL, M.RUST],
              }),
            );
        },
        2,
      );
  }
  if (Math.min(wx(mid), dz(mid)) > 8.8) {
    const c = r.pick([0xef8a4a, YEL, 0x2f7fc9]),
      z = Math.min(mid.z1 - 1.9, mid.z0 + 8);
    s.part((mb, lod, e) => K.at(mb, mid.x0 + 4.2, 0, z, PI, () => handler(mb, lod, e, c, 0.4)));
    const q = { ...mid, x0: mid.x0 + 8.6 };
    if (wx(q) > 5) {
      s.put({ ...q, z0: q.z0, z1: Math.min(q.z1, q.z0 + 4.5) }, 'b', (mb, lod, e, w, d) => {
        const W = Math.min(w, 6.5);
        mb.use(0x3f9a78, M.METAL_PANEL).cbox(0, 0, 0, W, 0.9, 3);
        mb.box(-W / 2, 0.9, -1.5, W / 2, 2.4, -1.2, 'xXYzZ');
        mb.box(-W / 2, 0.9, 1.2, W / 2, 2.4, 1.5, 'xXYzZ');
        if (lod) return;
        mb.use(YEL, M.PLAIN).cbox(W * 0.1, 2.4, 0, 1.4, 1.1, 3.1, 'xXyYzZ');
        mb.use(0xb9826a, M.RUST).cbox(-W * 0.2, 0.9, 0, 1.6, 0.8, 1.8);
      });
      if (dz(q) > 9) clutter(s, { ...q, z0: q.z1 - 3 }, 'f', ['skip', 'barrels', 'drums', 'gas', 'skip', 'kei'], 0.85);
    }
  } else clutter(s, mid, L.near, ['skip', 'barrels', 'drums', 'gas', 'compressor'], 0.85);
}

// ================================================================================================ registry
const all = [0, 1];
export const archetypes = [
  arch('workshop', '锯齿顶车间', { INDUSTRIAL: 1, POOR: 0.1 }, [18, 62], [20, 62], [1, 2], 5, all, planWorkshop),
  arch('town', '街道小工场', { INDUSTRIAL: 0.8, POOR: 0.35 }, [8, 30], [11, 38], [2, 4], 3.2, all, planTown),
  arch('metal', '金属加工厂', { INDUSTRIAL: 1, PORT: 0.15 }, [26, 200], [28, 150], [1, 2], 5.5, all, planMetal),
  arch('loft', '多层厂房', { INDUSTRIAL: 0.8 }, [18, 95], [20, 85], [3, 6], 4.2, all, planLoft),
  arch('food', '食品工厂', { INDUSTRIAL: 0.8, PORT: 0.15 }, [30, 200], [30, 150], [1, 3], 5, [0.2, 1], planFood),
  arch('chem', '化工厂', { INDUSTRIAL: 0.9, PORT: 0.15 }, [45, 200], [38, 150], [1, 3], 5, all, planChem),
  arch('steel', '钢铁厂', { INDUSTRIAL: 0.6, PORT: 0.08 }, [60, 200], [55, 150], [2, 4], 6, [0, 0.9], planSteel),
  arch('brew', '啤酒厂', { INDUSTRIAL: 0.45 }, [28, 130], [28, 110], [1, 3], 5, [0.2, 1], planBrew),
  arch(
    'concrete',
    '混凝土搅拌站',
    { INDUSTRIAL: 0.5, PORT: 0.12 },
    [26, 110],
    [28, 100],
    [3, 4],
    5,
    [0, 0.8],
    planConcrete,
  ),
  arch('data', '数据中心', { INDUSTRIAL: 0.45 }, [38, 200], [34, 150], [1, 4], 5.2, [0.45, 1], planData),
  arch('waste', '垃圾焚烧发电厂', { INDUSTRIAL: 0.22 }, [70, 200], [60, 150], [4, 6], 6, [0.2, 1], planWaste),
  arch('cold', '冷库', { INDUSTRIAL: 0.7, PORT: 0.25 }, [26, 200], [30, 150], [1, 4], 6, [0.2, 1], planCold),
  arch('recycle', '资源回收站', { INDUSTRIAL: 0.5, PORT: 0.08 }, [22, 110], [24, 100], [1, 1], 7, [0, 0.8], (s) =>
    planRecycle(s),
  ),
  arch('units', '标准厂房街区', { INDUSTRIAL: 0.8 }, [24, 160], [22, 110], [1, 3], 4.5, [0.1, 1], planUnits),
  arch('mill', '红砖老纺织厂', { INDUSTRIAL: 0.4 }, [28, 130], [26, 110], [2, 5], 4.3, all, planMill),
  arch('depot', '公交停车场', {}, [45, 120], [35, 90], [1, 2], 5, all, (s) => planDepot(s, 0), { use: 'busdepot' }),
  arch('depot_solar', '光伏公交总站', {}, [45, 120], [35, 90], [2, 3], 3.5, all, (s) => planDepot(s, 1), {
    use: 'busdepot',
  }),
  arch('substation', '露天变电站', {}, [20, 60], [18, 50], [1, 1], 5, all, planYardStation, { use: 'substation' }),
  arch('substation_house', '室内变电站', {}, [20, 60], [18, 50], [2, 4], 4.4, all, planHouseStation, {
    use: 'substation',
  }),
  arch('waterworks', '自来水厂', {}, [60, 150], [50, 120], [1, 2], 6, all, (s) => planWater(s, 0), {
    use: 'waterworks',
  }),
  arch('waterworks_round', '圆池净水厂', {}, [60, 150], [50, 120], [1, 2], 6, all, (s) => planWater(s, 1), {
    use: 'waterworks',
  }),
  arch('tanks', '油库', {}, [40, 160], [35, 120], [1, 2], 6, all, (s) => planTanks(s, 0), { use: 'tanks' }),
  arch('tanks_gas', '液化气球罐站', {}, [40, 160], [35, 120], [1, 2], 6, all, (s) => planTanks(s, 1), { use: 'tanks' }),
  arch('scrap', '废金属回收场', {}, [20, 70], [20, 60], [1, 1], 6, all, (s) => planRecycle(s, true), { use: 'scrap' }),
  arch('breaker', '汽车拆解场', {}, [20, 70], [20, 60], [1, 1], 5, all, planBreaker, { use: 'scrap' }),
];
archetypes.forEach(fitFar); // far boxes follow the mesh of lod 2
