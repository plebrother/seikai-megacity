// Residential towers of 14 to 50 floors: Tokyo bay "tower mansions". Zones RES_HIGH, WATERFRONT, a few in MIXED and CBD.
//
// How a building is made: decide(b, rng) turns the lot into plain data D without drawing, so every lod and far() agree:
//   D = { c: colours, L: layout of the lot (front yard, side strip, podium), T: [towers], extra(mb, lod) }
// draw() puts it together: ground() yard, podium() or lobby() at the foot, shell() for every tower, crown() on the last one.
//
// A tower T has a plan (closed path, outside on the right, see core/buildkit.js outline()), and every edge of it a kind:
//   'B' continuous balcony (real slabs and rails on lod 0, the wall stands T.dep behind the plan line), 'W' wall with windows, 'S' closed side wall, 'N' nothing (covered by something else).
import { fitFar } from './farfit.js';
import { M, FAR } from '../../core/matids.js';
import { BFLAG } from '../../core/constants.js';
import { Rng } from '../../core/rng.js';
import { mixHex } from '../../core/plantkit.js';
import {
  outline,
  sweep,
  strip,
  sheet,
  onWall,
  at,
  beam,
  vary,
  lotBase,
  yards,
  fenceLot,
  fence,
  shopFront,
  entrance,
  rollerDoor,
  loadingDock,
  trashCorner,
  bikeShed,
  meterBoxes,
  parapet,
  roofClutter,
  helipad,
  hipRoof,
  barrelRoof,
  parkedCars,
  prop,
  chamferedCorner,
  roundedCorner,
  pilasters,
  lampWall,
  standSign,
  signSlot,
  lightningRod,
  antenna,
} from '../../core/buildkit.js';
export const family = 'res_tower';

const TAU = Math.PI * 2,
  FH = 3.2,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t;
const boxPlan = (q) => outline(q),
  grow = (q, e) => ({ x0: q.x0 - e, z0: q.z0 - e, x1: q.x1 + e, z1: q.z1 + e }),
  wide = (q) => q.x1 - q.x0,
  deep = (q) => q.z1 - q.z0;

// ================================================================================================ colours
const WALL = {
  white: [0xf4f1ea, 0xeff1f0, 0xe3e8ec, 0xd8e2ea, 0xf2ece0, 0xe6ebe8],
  warm: [0xf2e4d0, 0xe9d9c3, 0xebc49a, 0xe2b594],
  brick: [0xd9a083, 0xc98f7c, 0xd0a68c, 0xdfb595, 0xc9988a],
  cool: [0xcfdce8, 0xc3d3e2, 0xd8e2ea],
};
const GLASS = [0xa9d3ee, 0x9cc7ea, 0xb5d8f2, 0x8fc0e6, 0xbfe3ec, 0xa5dbe0, 0xc9e4f4],
  ACC = [0x86a3c6, 0x9db0c9, 0xc9a288, 0xcf9482, 0xa9c4be, 0x7c98ba, 0xdcb893, 0xaab5c3, 0x9dbbd6, 0xb7aea4],
  ROOF = [0xc3ccd2, 0xb5c0c8, 0xd3d8d8, 0x9dbfa2, 0xa9c4d8];
/** Always 20 numbers from rng. Low intensity looks sun-bleached and stained. */
function colours(rng, group, int) {
  const wall0 = rng.pick(WALL[rng.pick(group)]),
    glass = vary(rng, rng.pick(GLASS), 0.04),
    accent = vary(rng, rng.pick(ACC), 0.05),
    roof = vary(rng, rng.pick(ROOF), 0.04),
    w = vary(rng, wall0, 0.03),
    old = clamp((0.4 - int) * 0.6, 0, 0.2),
    k = rng.next();
  const wall = mixHex(w, 0xb9b4a8, old);
  return {
    wall,
    slab: k < 0.7 ? mixHex(wall, 0xf6f5f0, 0.7) : mixHex(wall, 0xc9d2da, 0.3),
    glass: mixHex(mixHex(glass, 0xf4f8fa, 0.22), 0xc3ccc8, old),
    accent,
    roof,
    trim: rng.pick([0xf6f4ee, 0xe9ecee, 0xdfe6ea]),
    dark: rng.pick([0x6f7f98, 0x7d8894, 0x8a7a6c]),
    base: mixHex(wall, accent, 0.35),
    stone: rng.pick([0xc9ced0, 0xd2c6b4, 0xb9b2aa, 0xaebac6]),
  };
}

// ================================================================================================ plans and walls
/** Edges of a closed path with direction d, outer normal n; vertex i is the start of edge i. */
function edges(P) {
  const E = P.map((a, i) => {
    const b = P[(i + 1) % P.length],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]),
      dx = (b[0] - a[0]) / l,
      dz = (b[1] - a[1]) / l;
    return { i, a, b, l, dx, dz, nx: -dz, nz: dx, mx: (a[0] + b[0]) / 2, mz: (a[1] + b[1]) / 2 };
  });
  E.forEach((e, i) => {
    const p = E[(i + E.length - 1) % E.length],
      dot = p.dx * e.dx + p.dz * e.dz;
    e.p = p;
    p.q = e;
    e.convex = p.dx * e.dz - p.dz * e.dx < 0;
    e.smooth = dot > 0.85;
    e.square = Math.abs(dot) < 0.08;
    const m = Math.hypot(p.nx + e.nx, p.nz + e.nz);
    e.na = e.smooth ? [(p.nx + e.nx) / m, (p.nz + e.nz) / m] : null;
  });
  return E;
}
/** Start point of edge e when the line of the edge before is moved in by a and its own by b. */
function meet(e, a, b) {
  const p = e.p,
    det = p.nx * e.nz - p.nz * e.nx;
  if (Math.abs(det) < 0.03) {
    const s = (a + b) / 2;
    return [e.a[0] - e.nx * s, e.a[1] - e.nz * s];
  }
  return [e.a[0] + (b * p.nz - a * e.nz) / det, e.a[1] + (a * e.nx - b * p.nx) / det];
}
const insetPlan = (P, d) => edges(P).map((e) => meet(e, d, d));
/** Vertical wall from A to B (outside on the right) with the normals of a curved wall. */
function wall(mb, A, B, y0, y1, na, nb, uv) {
  const l = Math.hypot(B[0] - A[0], B[1] - A[1]);
  if (l < 0.02 || y1 - y0 < 0.01) return;
  const n = [-(B[1] - A[1]) / l, (B[0] - A[0]) / l],
    a = na || n,
    b = nb || n,
    [u0, v0, u1, v1] = uv || [0, y0, l, y1];
  const i = mb.v(A[0], y0, A[1], a[0], 0, a[1], u0, v0);
  mb.v(B[0], y0, B[1], b[0], 0, b[1], u1, v0);
  mb.v(B[0], y1, B[1], b[0], 0, b[1], u1, v1);
  mb.v(A[0], y1, A[1], a[0], 0, a[1], u0, v1);
  mb.i3(i, i + 1, i + 2);
  mb.i3(i, i + 2, i + 3);
}
/** Facade pattern on such a wall; k shifts the window numbers, so that the lights differ from side to side. */
function fac(mb, A, B, y0, y1, id, bay, nf, hex, k = 0, na, nb) {
  const l = Math.hypot(B[0] - A[0], B[1] - A[1]),
    n = Math.max(1, Math.round(l / bay));
  mb.color(hex).mat(id, Math.min(255, Math.round((l / n) * 10)), Math.min(255, Math.round(((y1 - y0) / nf) * 10)));
  wall(mb, A, B, y0, y1, na, nb, [k * 16, 0, k * 16 + n, nf]);
  return n;
}
const flat = (mb, a, b, c, d, y, up) =>
  up
    ? mb.quad([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [d[0], y, d[1]])
    : mb.quad([d[0], y, d[1]], [c[0], y, c[1]], [b[0], y, b[1]], [a[0], y, a[1]]); // a-b outer edge, c-d inner edge
const mid = (A, B, t) => [lerp(A[0], B[0], t), lerp(A[1], B[1], t)];
const RED = [0xf4f4f0, 0xf4f4f0, 0x9cc7ea, 0xf2a9c0, 0xf7e07a, 0xe5836a, 0x8fc6a8, 0x7f93c4],
  LEAF = [0x6fb45c, 0x5ba35a, 0x8cc66e, 0x7fbf63];

/**
 * The storeys of one tower from T.y0 up. T: plan(lod), kind(edge), n storeys of FH, c colours, dep balcony depth, rail 'glass' | 'milk' | 'wall' | 'split' | 'slat' with low / lowRail for the storeys below,
 * mat facade behind the balconies, matW, matS, bay, part (bays per flat), cols { at: 'corner' | 'bay' | 'both', every, w, out, hex, up }, belt { every, h, out, hex }, over = its underside is visible, life, seed.
 */
function shell(mb, T, lod, foot) {
  const { y0, c, dep = 1.5, bay = 3, part = 3 } = T,
    n = T.n + (lod > 1 && T.lift ? 1 : 0),
    y1 = y0 + T.n * FH + (lod > 1 ? (T.lift ?? 0) : 0),
    E = edges(T.plan(lod)),
    side = T.side ?? c.wall,
    isB = (e) => e.k === 'B',
    th = 0.3,
    t = 0.26,
    s = 0.1;
  for (const e of E) e.k = T.kind ? T.kind(e) : 'B';
  const solid = lod && (T.rail === 'split' ? panels(T) > 0.5 : T.rail !== 'glass');
  const seed0 = mb.seed,
    seedB = solid ? railSeed(seed0, T.rail === 'slat') : seed0;
  if (lod)
    for (const e of E) {
      if (e.k === 'N') continue;
      mb.setSeed(isB(e) ? seedB : seed0);
      const m = isB(e)
        ? solid
          ? M.BALCONY_RAIL
          : M.BALCONY_GLASS
        : e.k === 'W'
          ? (T.matW ?? M.WIN_HOTEL)
          : (T.matS ?? M.WIN_SMALL);
      fac(
        mb,
        e.a,
        e.b,
        y0,
        y1,
        m,
        isB(e) ? bay * 1.3 : e.k === 'S' ? 5 : bay,
        n,
        isB(e)
          ? T.rail === 'milk'
            ? mixHex(c.glass, 0xf4f8f8, 0.75)
            : T.rail === 'slat'
              ? mixHex(c.slab, c.dark, 0.5)
              : lod > 1
                ? frameHex(T)
                : c.slab
          : side,
        e.i + 1,
        e.na,
        e.q.na,
      );
      if (foot !== undefined) fac(mb, e.a, e.b, foot, y0, M.CURTAIN_WARM, 5, 1, c.trim, e.i, e.na, e.q.na);
    }
  mb.setSeed(seed0);
  if (lod > 1) return;
  const cols = T.cols,
    r = new Rng(T.seed);
  if (cols) {
    const w = cols.w ?? 0.9,
      o = cols.out ?? 0.18,
      top = y1 + (/frame|fins/.test(T.cr?.k) ? 1.02 : (cols.up ?? 1.3));
    mb.use(cols.hex ?? c.wall, M.PLASTER);
    for (const e of E) {
      if (cols.at !== 'bay' && !e.smooth && e.convex && (isB(e) || isB(e.p))) {
        const [x, z] = meet(e, w / 2 - o, w / 2 - o);
        if (e.square)
          at(mb, x, 0, z, Math.atan2(-e.dz, e.dx), () => mb.box(-w / 2, y0, -w / 2, w / 2, top, w / 2, 'xXzZY'));
        else mb.cyl(x, y0, z, w / 2, top - y0, lod ? 5 : 9);
      }
      if (cols.at !== 'corner' && isB(e) && e.l > 5)
        onWall(mb, ...e.a, ...e.b, (L) => {
          const nb = Math.max(2, Math.round(L / (bay * (cols.every ?? 2)))),
            v = w * 0.8;
          for (let i = 1; i < nb; i++)
            mb.box((L * i) / nb - v / 2, y0, lod ? 0 : o - w, (L * i) / nb + v / 2, top, o, lod ? 'xXZY' : 'xXzZY');
        });
    }
  }
  if (T.belt) {
    const { every, h = 0.7, out = 0.3, hex = c.trim } = T.belt;
    mb.use(hex, M.PLASTER);
    for (let k = every; k < n; k += every)
      sweep(
        mb,
        T.plan(lod),
        lod
          ? [
              [out, h],
              [out, 0],
            ]
          : [
              [0, h],
              [out, h],
              [out, 0],
              [0, 0],
            ],
        { closed: true, y: y0 + k * FH - h * 0.6 },
      );
  }
  if (T.stripe)
    for (const e of E)
      if (!isB(e) && e.k !== 'N' && e.l > 5)
        onWall(mb, ...e.a, ...e.b, (L) => {
          const w = T.stripe.w ?? 2.4,
            x = L * (T.stripe.at ?? 0.5);
          mb.use(T.stripe.hex ?? c.accent, M.TILE_SMALL).box(x - w / 2, y0, 0, x + w / 2, y1, 0.12, 'xXZ');
        });
  if (lod) return;
  // lod 0. Offset of a balcony line at the start / end of edge e: it follows the neighbour's balcony, or stops at the inner side of the neighbour's wall
  const off = (e, nb, v) => (isB(nb) ? v : e.convex ? t : 0),
    A = (e, v) => meet(e, off(e, e.p, v), v),
    B = (e, v) => meet(e.q, v, off(e.q, e.q, v));
  for (const e of E) {
    if (e.k === 'N') {
      /* covered */
    } else if (!isB(e))
      fac(
        mb,
        e.a,
        e.b,
        y0,
        y1,
        e.k === 'W' ? (T.matW ?? M.WIN_HOTEL) : (T.matS ?? M.WIN_SMALL),
        e.k === 'S' ? 5 : bay,
        n,
        side,
        e.i + 1,
        e.na,
        e.q.na,
      );
    if (isB(e) !== isB(e.p)) {
      mb.use(side, M.PLASTER);
      const a = isB(e) ? (e.convex ? t : 0) : dep,
        b = isB(e) ? dep : e.convex ? t : 0,
        I = meet(e, a, b),
        J = isB(e) ? meet(e, a, 0) : meet(e, 0, b);
      if (isB(e)) {
        wall(mb, e.a, J, y0, y1);
        wall(mb, J, I, y0, y1);
      } else {
        wall(mb, I, J, y0, y1);
        wall(mb, J, e.a, y0, y1);
      }
    }
  }
  for (const e of E) {
    if (!isB(e)) continue;
    const I = [A(e, dep), B(e, dep)],
      O = [A(e, 0), B(e, 0)],
      lI = Math.hypot(I[1][0] - I[0][0], I[1][1] - I[0][1]),
      na = e.na,
      nz = e.q.na,
      nb = Math.max(1, Math.round(lI / bay));
    if (lI > 0.1) fac(mb, ...I, y0, y1, T.mat ?? M.WIN_HOTEL, bay, n, T.inner ?? c.wall, e.i + 1, na, nz);
    mb.use(c.trim, M.PLAIN);
    for (let j = part; j < nb; j += part) {
      const w = mid(...I, j / nb),
        d = dep - s - 0.2 - (T.wave ? 1.75 : 0),
        u = (w[0] - e.a[0]) * e.dx + (w[1] - e.a[1]) * e.dz,
        cb =
          cols && cols.at !== 'corner' && e.l > 5 ? e.l / Math.max(2, Math.round(e.l / (bay * (cols.every ?? 2)))) : 0;
      if (cb && Math.abs(u / cb - Math.round(u / cb)) * cb < 0.9) continue;
      const o = [w[0] + e.nx * d, w[1] + e.nz * d];
      wall(mb, w, o, y0, y1 - 0.4);
      wall(mb, o, w, y0, y1 - 0.4);
    }
    mb.use(c.slab, M.PLASTER);
    wall(mb, ...O, y1 - 0.45, y1, na, nz);
    flat(mb, ...O, I[1], I[0], y1 - 0.45, false);
    for (let k = 0; k < n; k++) {
      const y = y0 + k * FH,
        wv = (g) => wave(T.wave, g.i, k),
        Ak = T.wave ? (g, v) => meet(g, v + wv(g), v + wv(g)) : A,
        Bk = T.wave ? (g, v) => meet(g.q, v + wv(g.q), v + wv(g.q)) : B,
        S = [Ak(e, s), Bk(e, s)];
      if (k || T.over) {
        mb.use(T.bandHex?.(k) ?? c.slab, M.PLASTER);
        wall(mb, ...S, y - th, y, na, nz);
        mb.use(c.slab, M.PLASTER);
        flat(mb, ...S, I[1], I[0], y, true);
        if (k) flat(mb, ...S, I[1], I[0], y - th, false);
      }
      rail(mb, e, Ak, Bk, y, k, T, s, na, nz);
    }
    const life = T.life ?? 0.3;
    let sail = -9;
    for (let k = 0; k < Math.min(n, 16); k++)
      for (let j = 0; j < nb; j++) {
        const q = r.next(),
          v = r.next(),
          h = r.pick(RED),
          f = r.pick(LEAF);
        if (q > life * 0.4 || k * 99 + j === sail + 1) continue;
        if (v >= 0.85) sail = k * 99 + j;
        const y = y0 + k * FH,
          w = mid(...I, (j + 0.3 + v * 0.4) / nb),
          d = dep - 0.6,
          x = w[0] + e.nx * d,
          z = w[1] + e.nz * d; // laundry, plants and sun sails above the rail
        if (v < 0.4)
          at(mb, x, y, z, Math.atan2(e.nx, e.nz), () => {
            mb.use(h, M.PLAIN).box(-0.75, 1.2, 0, -0.2, 2, 0, 'Z');
            mb.use(r.pick(RED), M.PLAIN).box(-0.1, 1.32, 0, 0.35, 2, 0, 'Z');
            mb.use(r.pick(RED), M.PLAIN).box(0.42, 1.12, 0, 0.8, 2, 0, 'Z');
          });
        else if (v < 0.85) mb.use(f, M.LEAVES).cyl(x, y + 0.9, z, 0.3, r.f(0.7, 1.2), 5, { r1: 0.03, cap: false });
        else
          at(mb, w[0], y, w[1], Math.atan2(e.nx, e.nz), () =>
            mb
              .use(h, M.PLAIN)
              .quad([-1.1, 1.75, dep - 0.35], [1.1, 1.75, dep - 0.35], [1.1, 2.7, 0.08], [-1.1, 2.7, 0.08]),
          );
      }
  }
  if (T.over) {
    mb.use(mixHex(c.trim, 0xffffff, 0.3), M.METAL_PANEL).poly(
      outline(E.map((e) => meet(e, isB(e.p) ? s : 0, isB(e) ? s : 0))),
      y0 - (E.some(isB) ? th : 0),
      false,
    );
    if (E.some((e) => !isB(e) && e.k !== 'N')) {
      mb.use(side, M.PLASTER);
      for (const e of E) if (!isB(e) && e.k !== 'N') wall(mb, e.a, e.b, y0 - th, y0);
    }
  }
}
/** M.BALCONY_RAIL draws bars or solid rails depending on a hash of the seed (facades.glsl.js, h42(..).x < 0.42 = bars). Next seed after s that gives the wanted kind. */
function railSeed(s, bars) {
  const fr = (v) => v - Math.floor(v),
    h = (sd) => {
      const a = sd * 1.37 + M.BALCONY_RAIL,
        b = sd + 0.5,
        q = [fr(a * 0.1031), fr(b * 0.103), fr(a * 0.0973), fr(b * 0.1099)],
        d = q[0] * (q[3] + 33.33) + q[1] * (q[2] + 33.33) + q[2] * (q[0] + 33.33) + q[3] * (q[1] + 33.33);
      return fr((q[0] + q[1] + 2 * d) * (q[2] + d));
    };
  for (let i = 0; i < 256; i++) {
    const t = (s + i * 37) & 255,
      v = h(t);
    if (bars ? v < 0.38 : v > 0.46) return t;
  }
  return s;
}
/** Colour of the balcony fronts from far away: the slabs, mixed with the lattice of columns and belts if there is one. */
const frameHex = (T) => (T.belt && T.cols?.at === 'both' ? mixHex(T.c.slab, T.cols.hex, 0.6) : T.c.slab);
/** Share of solid panels in the rails of a tower with a 'split' pattern, on the edges as lod 0 has them. */
function panels(T) {
  let a = 0,
    n = 0;
  for (const e of edges(T.plan(0))) {
    if (T.kind && T.kind(e) !== 'B') continue;
    const m = Math.max(1, Math.round(e.l / T.bay));
    for (let k = 0; k < 6; k++)
      for (let j = 0; j < m; j++) {
        n++;
        if (T.pat(j, k, e.i, m)) a++;
      }
  }
  return a / (n || 1);
}
/** How far the slab of storey k stays behind the plan line at vertex i, 0 to 1.7 m, for undulating balconies. w = [waves round the plan, shift per storey, phase, second wave, its shift]; plans of 24 points. */
const wave = (w, i, k) => {
  const a = (i / 24) * TAU;
  return 0.85 * (1 + 0.62 * Math.sin(a * w[0] + k * w[1] + w[2]) + 0.38 * Math.sin(a * w[3] + k * w[4]));
};
/** Balcony rail of storey k on edge e. */
function rail(mb, e, A, B, y, k, T, s, na, nz) {
  const c = T.c,
    kind = k < (T.low ?? 0) ? T.lowRail : T.rail,
    near = k < 3 || k === T.n - 1,
    h = 1.12;
  if (kind === 'wall') {
    const a = A(e, s + 0.02),
      b = B(e, s + 0.02),
      a1 = A(e, s + 0.16),
      b1 = B(e, s + 0.16);
    mb.use(T.railHex?.(k) ?? c.wall, M.PLASTER);
    wall(mb, a, b, y, y + h, na, nz);
    flat(mb, a, b, b1, a1, y + h, true);
    if (near) wall(mb, b1, a1, y, y + h);
    return;
  }
  const a = A(e, s + 0.07),
    b = B(e, s + 0.07),
    g = kind === 'milk' ? mixHex(c.glass, 0xf4f8f8, 0.6) : c.glass;
  if (kind === 'slat') {
    mb.use(c.dark, M.PLAIN);
    for (let i = 0; i < 4; i++) wall(mb, a, b, y + 0.12 + i * 0.25, y + 0.24 + i * 0.25, na, nz);
  } else if (kind === 'split') {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]),
      m = Math.max(1, Math.round(l / (T.bay ?? 3))),
      f = (j) => T.pat(j, k, e.i, m);
    for (let j = 0; j < m;) {
      let i = j + 1;
      const v = f(j);
      while (i < m && f(i) === v) i++;
      mb.use(v ? (v === 2 ? c.accent : c.wall) : g, v ? M.PLASTER : M.GLASS);
      wall(mb, mid(a, b, j / m), mid(a, b, i / m), y + 0.03, y + h - 0.05, na, nz);
      j = i;
    }
  } else {
    mb.use(g, M.GLASS);
    wall(mb, a, b, y + 0.03, y + h - (k < 16 || near ? 0.05 : 0), na, nz);
    if (near) wall(mb, b, a, y + 0.03, y + h - 0.05);
  }
  if (k >= 16 && !near && kind !== 'slat') return;
  const p = A(e, s + 0.03),
    q = B(e, s + 0.03);
  mb.use(c.trim, M.PLAIN);
  wall(mb, p, q, y + h - 0.06, y + h, na, nz);
  if (k < 14) flat(mb, p, q, B(e, s + 0.11), A(e, s + 0.11), y + h, true);
}

// ================================================================================================ crowns
const LIT = 0xffeccb;
/** Roof of the highest tower: machine rooms, screens, lights. T.cr = { k: kind, h, b: box of the machine room }. Kinds: hat screen frame glass drum step heli hip arc fins pair. */
function crown(mb, T, lod, rng) {
  const r = new Rng(rng.uint()),
    { c, cr } = T,
    y = T.y0 + T.n * FH,
    P = T.plan(lod),
    q = cr.b,
    tall = cr.k === 'screen' || cr.k === 'glass',
    h = cr.h,
    W = wide(q),
    D = deep(q),
    mat = M.METAL_PANEL,
    body = cr.hex ?? mixHex(c.wall, c.accent, 0.25);
  const room = (g, y0, y1, id = M.LOUVER, hex = body) =>
      mb.facadeBox(g.x0, g.z0, g.x1, g.z1, y0, y1, id, 3, y1 - y0, hex),
    cap = (g, yy) => mb.use(c.roof, M.ROOF_FLAT).box(g.x0, yy, g.z0, g.x1, yy, g.z1, 'Y');
  if (lod > 1) {
    const Y = tall ? y + h : y;
    if (tall)
      mb.use(cr.k === 'glass' ? c.glass : body, cr.k === 'glass' ? M.GLASS : mat).prism(P, y, Y, { top: false });
    mb.use(c.roof, M.ROOF_FLAT).poly(P, Y);
    if (!tall) {
      const e = cr.k === 'hip' ? h * 0.5 : h;
      room(q, y, y + e, M.LOUVER);
      if (cr.k === 'hip') mb.use(cr.hex, M.ROOF_METAL).hip(q.x0, q.z0, q.x1, q.z1, y + e, h - e, { over: 0 });
      else mb.use(cr.k === 'hat' ? c.trim : c.roof, M.ROOF_FLAT).box(q.x0, y + e, q.z0, q.x1, y + e, q.z1, 'Y');
    }
    return;
  }
  const edge = tall ? null : (cr.edge ?? 'coping');
  let used = [{ ...grow(q, 0.4) }];
  if (edge) parapet(mb, P, y, { kind: edge, h: 1.15, hex: c.wall, roof: c.roof, rail: 'glass' }, lod);
  if (cr.k === 'screen') {
    parapet(mb, P, y, { kind: 'louver', h, t: 0.3, hex: body, roof: c.roof }, lod);
    mb.use(LIT, M.EMISSIVE, 70);
    sweep(
      mb,
      P,
      [
        [0.1, h - 0.5],
        [0.24, h - 0.5],
        [0.24, h - 0.95],
        [0.1, h - 0.95],
      ],
      { closed: true, y },
    );
    used = [];
  }
  if (cr.k === 'glass') {
    parapet(mb, P, y, { kind: 'curb', hex: c.trim, roof: c.roof }, lod);
    const G = insetPlan(P, 0.12);
    mb.use(mixHex(c.glass, 0xffffff, 0.2), M.GLASS);
    sheet(mb, G, y + 0.28, y + h - 0.2, true);
    mb.use(c.trim, M.PLAIN);
    strip(mb, G, 0.3, y + h - 0.2, y + h, { closed: true, bottom: true });
    for (const e of edges(G))
      onWall(mb, ...e.a, ...e.b, (L) => {
        const n = Math.max(1, Math.round(L / (lod ? 9 : 3)));
        for (let i = 0; i < n; i++)
          mb.box((L * i) / n - 0.06, y + 0.28, 0.02, (L * i) / n + 0.06, y + h - 0.2, 0.14, 'xXZ');
      });
  }
  if (cr.k === 'glass' || cr.k === 'frame') {
    room(q, y, y + h * 0.75);
    cap(q, y + h * 0.75);
    mb.use(LIT, M.EMISSIVE, 60);
    sweep(
      mb,
      boxPlan(q),
      [
        [0.05, 0.5],
        [0.2, 0.5],
        [0.2, 0.1],
        [0.05, 0.1],
      ],
      { closed: true, y },
    );
  }
  if (cr.k === 'frame') {
    const G = insetPlan(P, 0.45),
      w = 0.7;
    mb.use(c.trim, M.PLASTER);
    strip(mb, G, w, y + h - 0.8, y + h, { closed: true, bottom: true });
    for (const e of edges(G))
      onWall(mb, ...e.a, ...e.b, (L) => {
        const n = e.l > 9 ? Math.max(1, Math.round(L / 6.5)) : 1;
        for (let i = e.smooth && n < 2 && e.i % 2 ? 1 : 0; i < n; i++)
          mb.box(
            (L * i) / n - w / 2 + 0.05,
            y + 1.04,
            -w / 2 + 0.05,
            (L * i) / n + w / 2 - 0.05,
            y + h - 0.8,
            w / 2 - 0.05,
            'xXzZ',
          );
      });
    mb.use(LIT, M.EMISSIVE, 70);
    sweep(
      mb,
      G,
      [
        [-w / 2 - 0.02, -0.55],
        [-w / 2 - 0.02, -0.25],
      ],
      { closed: true, y: y + h },
    );
  }
  if (cr.k === 'hat') {
    room(q, y, y + h - 0.9, M.CURTAIN_BLUE, c.glass);
    const g = grow(q, 1.6);
    mb.use(LIT, M.EMISSIVE, 70).box(q.x0 - 0.5, y + h - 0.93, q.z0 - 0.5, q.x1 + 0.5, y + h - 0.93, q.z1 + 0.5, 'y');
    mb.use(c.trim, mat).box(g.x0, y + h - 0.9, g.z0, g.x1, y + h, g.z1, 'xXyYzZ');
    used = [grow(g, 0.3)];
    if (!lod) lightningRod(mb, (g.x0 + g.x1) / 2, g.z0 + 1.6, y + h, 5);
  }
  if (cr.k === 'drum') {
    const cx = (q.x0 + q.x1) / 2,
      cz = (q.z0 + q.z1) / 2,
      R = Math.min(W, D) / 2,
      sg = lod ? 10 : 28;
    mb.use(body, mat).cyl(cx, y, cz, R, h * 0.7, sg, { cap: false });
    mb.use(LIT, M.EMISSIVE, 70).cyl(cx, y + h * 0.7, cz, R * 0.92, 0.5, sg, { cap: false });
    mb.use(c.trim, mat).cyl(cx, y + h * 0.7 + 0.5, cz, R + 1.2, 0.4, sg, { capBottom: true });
    mb.use(c.wall, mat).cyl(cx, y + h * 0.7 + 0.9, cz, R * 0.5, h * 0.3 - 0.9 + 1.2, sg >> 1);
    if (!lod) antenna(mb, cx, cz, y + h + 1.2, { kind: 'whip', h: 5 });
    used = [{ x0: cx - R - 1.6, x1: cx + R + 1.6, z0: cz - R - 1.6, z1: cz + R + 1.6 }];
  }
  if (cr.k === 'step') {
    const g = grow(q, -Math.min(W, D) * 0.16),
      a = h * 0.55;
    room(q, y, y + a, M.WIN_RIBBON, c.wall);
    parapet(mb, q, y + a, { hex: c.wall, roof: c.roof, h: 0.8 }, lod);
    room(g, y + a, y + h);
    cap(g, y + h);
    mb.use(LIT, M.EMISSIVE, 70);
    sweep(
      mb,
      boxPlan(g),
      [
        [0.04, -0.3],
        [0.22, -0.3],
        [0.22, -0.65],
        [0.04, -0.65],
      ],
      { closed: true, y: y + h },
    );
    if (!lod) lightningRod(mb, (g.x0 + g.x1) / 2, (g.z0 + g.z1) / 2, y + h, 5);
  }
  if (cr.k === 'arc') {
    const e = h * 0.55,
      ax = W > D ? 'x' : 'z';
    mb.facadeBox(q.x0, q.z0, q.x1, q.z1, y, y + e, M.CURTAIN_WARM, 3, e, c.wall);
    barrelRoof(
      mb,
      q.x0,
      q.z0,
      q.x1,
      q.z1,
      y + e,
      {
        rise: h - e,
        axis: ax,
        hex: mixHex(c.accent, 0xf4f4f0, 0.4),
        wall: c.wall,
        over: 0.7,
        seg: lod ? 4 : 12,
        ribs: lod ? 0 : 4,
      },
      lod,
    );
    used = [grow(q, 1)];
  }
  if (cr.k === 'pair') {
    const x = lerp(q.x0, q.x1, 0.42),
      a = { ...q, x1: x - 0.7 },
      g = { ...q, x0: x + 0.7, z0: lerp(q.z0, q.z1, 0.18) };
    for (const [v, H, hx] of [
      [a, h, body],
      [g, h * 0.68, c.wall],
    ]) {
      mb.facadeBox(v.x0, v.z0, v.x1, v.z1, y, y + H - 0.8, M.LOUVER, 3, H - 0.8, hx);
      mb.use(hx, mat).box(v.x0, y + H - 0.8, v.z0, v.x1, y + H, v.z1);
      mb.use(LIT, M.EMISSIVE, 70);
      sweep(
        mb,
        boxPlan(v),
        [
          [0.04, 0.55],
          [0.18, 0.55],
          [0.18, 0.2],
          [0.04, 0.2],
        ],
        { closed: true, y: y + H - 0.8 },
      );
    }
    mb.use(c.glass, M.GLASS).box(x - 0.7, y, q.z0 + D * 0.3, x + 0.7, y + h * 0.6, q.z1 - D * 0.2, 'zZY');
    if (!lod) lightningRod(mb, (a.x0 + a.x1) / 2, (a.z0 + a.z1) / 2, y + h, 5);
  }
  if (cr.k === 'fins') {
    room(q, y, y + h * 0.6);
    cap(q, y + h * 0.6);
    mb.use(LIT, M.EMISSIVE, 60);
    sweep(
      mb,
      boxPlan(q),
      [
        [0.05, 0.5],
        [0.2, 0.5],
        [0.2, 0.1],
        [0.05, 0.1],
      ],
      { closed: true, y },
    );
    mb.use(c.trim, M.PLASTER);
    for (const e of edges(insetPlan(P, 0.35)))
      onWall(mb, ...e.a, ...e.b, (L) => {
        const n = Math.max(1, Math.round(L / (lod ? 7 : 2.4)));
        for (let i = 0; i < n; i++)
          mb.box((L * (i + 0.5)) / n - 0.13, y + 1.04, -0.5, (L * (i + 0.5)) / n + 0.13, y + h, 0.3);
      });
  }
  if (cr.k === 'heli') {
    room(q, y, y + h - 1.2);
    cap(q, y + h - 1.2);
    helipad(
      mb,
      (q.x0 + q.x1) / 2,
      (q.z0 + q.z1) / 2,
      y + h - 1.2,
      { s: Math.min(W, D) + 1.5, h: 1.2, hex: 0x8fb59a },
      lod,
    );
    used = [grow(q, 1.2)];
  }
  if (cr.k === 'hip') {
    room(q, y, y + h * 0.5, M.WIN_ARCH, c.wall);
    if (lod) mb.use(cr.hex, M.ROOF_METAL).hip(q.x0, q.z0, q.x1, q.z1, y + h * 0.5, h * 0.5, { over: 0.8 });
    else hipRoof(mb, q.x0, q.z0, q.x1, q.z1, y + h * 0.5, h * 0.5, { over: 0.8, hex: cr.hex, mat: M.ROOF_METAL }, lod);
    used = [grow(q, 1.1)];
  }
  const rb = T.rb;
  roofClutter(
    mb,
    rb.x0,
    rb.z0,
    rb.x1,
    rb.z1,
    y,
    r,
    {
      big: true,
      density: 0.32,
      avoid: used,
      margin: tall ? 1 : 0.9,
      house: false,
      solar: cr.solar,
      max: 5,
      hex: c.wall,
    },
    lod,
  );
  if (!lod && y > 58) {
    const Y = y + (tall ? h : edge === 'rail' ? 1.3 : 1.16);
    mb.use(0xf0503a, M.EMISSIVE, 150);
    const E = edges(insetPlan(P, tall ? 0.15 : 0.12)),
      st = Math.max(1, Math.round(E.length / 4));
    if (cr.k !== 'frame' && edge !== 'rail')
      for (let i = 0; i < E.length; i += st) if (E[i].convex) mb.cbox(E[i].a[0], Y, E[i].a[1], 0.24, 0.4, 0.24);
  }
}

// ================================================================================================ layout of the lot
/**
 * Front yard, side strip (garden, playground, cars, parking tower), podium box q and its units. o: podium = chance of a podium (else the tower stands on columns above a glass lobby),
 * minW = width the building needs, loop = chance of a pick-up loop, strip = false: no side strip. Always the same number of draws.
 */
function layout(b, rng, c, { podium: pp = 0.6, minW = 27, loop: lp = 0.55, pf = [1, 3], strip: sp = 0.9 } = {}) {
  const r = Array.from({ length: 24 }, () => rng.next()),
    X = b.w / 2,
    Z = b.d / 2,
    F = Math.min(0, b.front || 0),
    need = F < -0.3 ? -F / 0.3 + 0.6 : 0,
    loop = b.w >= 42 && b.d >= 40 && r[0] < lp;
  const fs = Math.min(Math.max(clamp(b.d * lerp(0.13, 0.2, r[1]), 4.8, 10), need, loop ? 11.4 : 0), b.d * 0.34),
    bm = b.d < 36 ? 2.2 : lerp(2.4, 5, r[2]),
    m = b.w < 30 ? 1.2 : 2.2,
    spare = b.w - 2 * m - minW,
    sw = spare >= 7.6 && r[3] < sp ? clamp(lerp(7.6, 17, r[4]), 7.6, spare) : 0;
  const sr = b.flags & BFLAG.SIDE_R,
    sl = b.flags & BFLAG.SIDE_L,
    side = sr && !sl ? -1 : sl && !sr ? 1 : r[5] < 0.5 ? -1 : 1,
    q = { x0: -X + m + (side < 0 ? sw : 0), x1: X - m - (side > 0 ? sw : 0), z0: -Z + bm, z1: Z - fs };
  const pod = r[6] < pp,
    g = lerp(4.6, 5.6, r[7]),
    nf = Math.round(lerp(pf[0], pf[1], r[8])),
    ph = pod ? g + (nf - 1) * 3.9 : lerp(6.6, 9, r[7]);
  return {
    r,
    X,
    Z,
    F,
    fs,
    bd: Math.min(2.4, fs - (pod ? 2.9 : 1.2)),
    bm,
    sw,
    side,
    q,
    pod,
    g,
    nf,
    ph,
    loop,
    need,
    sl,
    sr,
    m,
    strip: sw
      ? { x0: side < 0 ? -X + 0.6 : q.x1 + 1, x1: side < 0 ? q.x0 - 1 : X - 0.6, z0: -Z + 0.6, z1: Z - 0.6 }
      : null,
    tree: ['tree_zelkova', 'tree_ginkgo', 'tree_camphor', 'tree_round_s', 'tree_sakura'][Math.floor(r[9] * 5)],
    pave: ['paving', 'plaza', 'brick', 'stone', 'plaza'][Math.floor(r[10] * 5)],
    use: r[11],
    shops: r[12] < 0.72,
    up: [M.STORE_GLASS, M.CURTAIN_WARM, M.LOUVER, M.PARKING_DECK, M.WIN_RIBBON, M.CURTAIN_FINS][Math.floor(r[13] * 6)],
    fence: ['hedge', 'hedge', 'bars', 'metal', 'pipe'][Math.floor(r[14] * 5)],
    seed: Math.floor(r[15] * 4e9),
    c,
  };
}
/** Box w x d inside q; ax, az 0..1 = position. */
const place = (q, w, d, ax = 0.5, az = 0.5) => {
  w = Math.min(w, wide(q));
  d = Math.min(d, deep(q));
  const x0 = lerp(q.x0, q.x1 - w, ax),
    z0 = lerp(q.z0, q.z1 - d, az);
  return { x0, z0, x1: x0 + w, z1: z0 + d };
};
/** Area for the tower: the podium roof without a margin, or all of q. */
const site = (L, i = 1.4) => (L.pod ? { x0: L.q.x0 + i, z0: L.q.z0 + 1, x1: L.q.x1 - i, z1: L.q.z1 - i } : { ...L.q });
/** Splits the podium front into garage, lobby and shop units; sets the openings of the lot (gates). lx = x of the lobby. */
function units(L, lx) {
  const { q, r } = L,
    U = [];
  L.lx = lx;
  L.gates = [];
  if (L.pod) {
    const W = wide(q),
      lw = clamp(W * 0.26, 5, 9),
      garage = L.use > 0.55 || !L.sw,
      ge = L.side < 0 ? 1 : -1,
      gx = ge > 0 ? q.x1 - 5.4 : q.x0;
    let a = q.x0,
      e = q.x1;
    if (garage && W > 20) {
      U.push(['garage', gx, gx + 5.4]);
      if (ge > 0) e = gx;
      else a = gx + 5.4;
    } else;
    const c = clamp(lx, a + lw / 2, e - lw / 2);
    L.lx = c;
    U.push(['lobby', c - lw / 2, c + lw / 2]);
    for (const [s, t] of [
      [a, c - lw / 2],
      [c + lw / 2, e],
    ]) {
      const l = t - s;
      if (l < 0.05) continue;
      if (l < 3) {
        U.push(['wall', s, t]);
        continue;
      }
      const n = Math.max(1, Math.round(l / lerp(5, 7.5, r[16])));
      for (let i = 0; i < n; i++) U.push([L.shops ? 'shop' : 'lounge', lerp(s, t, i / n), lerp(s, t, (i + 1) / n)]);
    }
    U.sort((s, t) => s[1] - t[1]);
    if (garage && W > 20) L.drive = [gx + 0.4, gx + 5];
  }
  L.units = U;
  if (L.loop) {
    const w = clamp((wide(q) - 4) / 2, 7, 9.5),
      x = clamp(L.lx, -L.X + w + 3, L.X - w - 3);
    L.lp = [
      [x - w - 2.1, x - w + 2.1],
      [x + w - 2.1, x + w + 2.1],
    ];
    if (L.drive && L.lp.some((g) => g[0] < L.drive[1] + 0.6 && g[1] > L.drive[0] - 0.6)) {
      L.lp = null;
      L.loop = false;
    }
  }
  if (L.strip) {
    L.mod = L.use < 0.3 && L.sw >= 11.4 ? 'cars' : L.use < 0.48 ? 'ptower' : L.use < 0.76 ? 'play' : 'garden';
    if (L.mod === 'cars' || L.mod === 'ptower') {
      const s = L.strip,
        m = L.mod === 'cars' ? (L.side > 0 ? s.x0 + 2.75 : s.x1 - 2.75) : (s.x0 + s.x1) / 2;
      L.drive2 = [m - 2.2, m + 2.2];
    }
  }
  const G = [];
  if (L.lp) G.push(...L.lp.map((g) => ({ kind: 'ramp', x0: g[0], x1: g[1], maxDepth: 4.8, rail: false })));
  for (const d of [L.drive, L.drive2]) if (d) G.push({ kind: 'ramp', x0: d[0], x1: d[1], maxDepth: 4.8, rail: false });
  const w = L.lp ? 1.8 : 3.4,
    free = (x) => G.every((g) => x + w / 2 < g.x0 - 0.4 || x - w / 2 > g.x1 + 0.4),
    px = [L.lx, L.lx - 3, L.lx + 3, L.lx - 6, L.lx + 6, L.lx - 10, L.lx + 10].find(
      (x) => free(x) && Math.abs(x) < L.X - 2.2,
    );
  if (px !== undefined) {
    L.path = [px - w / 2, px + w / 2];
    G.push({ kind: 'steps', x0: L.path[0], x1: L.path[1], maxDepth: 3.4 });
  }
  L.gates = G.sort((s, t) => s.x0 - t.x0);
  return L;
}
const inBox = (x, z, q, m = 0) => x > q.x0 - m && x < q.x1 + m && z > q.z0 - m && z < q.z1 + m;
/** Raised bed: kerb, lawn, clipped hedge, a few low cushions, trees as props. */
function bed(mb, x0, z0, x1, z1, y, { tree, every = 8, hedge = true, s = 1 }, r, lod) {
  const w = x1 - x0,
    d = z1 - z0,
    n = Math.max(1, Math.round(Math.max(w, d) / every)),
    k = [r.next(), r.next(), r.next()],
    f = r.pick([0xf2a9c0, 0xf7e07a, 0xf6f4ee, 0xc9a0e0, 0x8cc66e]);
  if (w < 0.6 || d < 0.6 || lod > 1) return;
  const lx = w >= d;
  mb.use(0x8cc66e, M.GRASS).box(x0, y, z0, x1, y + 0.3, z1, lod ? 'xXzZY' : 'Y');
  if (!lod) strip(mb.use(0xdde2e5, M.CONCRETE), outline({ x0, z0, x1, z1 }), 0.18, y, y + 0.4, { closed: true });
  if (tree)
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      prop(
        mb,
        tree,
        lx ? lerp(x0, x1, t) : (x0 + x1) / 2,
        y + 0.25,
        lx ? (z0 + z1) / 2 : lerp(z0, z1, t),
        i * 1.7 + k[0] * 6,
        s * lerp(0.85, 1.05, (i * 0.37 + k[1]) % 1),
        i + 1,
      );
    }
  if (lod || Math.min(w, d) < 0.9) return;
  if (hedge) {
    mb.use(0x5ba35a, M.LEAVES);
    const e = 0.35;
    if (lx) mb.box(x0 + e, y + 0.3, z0 + 0.25, x1 - e, y + 0.95, z0 + 0.7);
    else mb.box(x0 + 0.25, y + 0.3, z0 + e, x0 + 0.7, y + 0.95, z1 - e);
  }
  const m = clamp(Math.round(Math.max(w, d) / 3), 1, 6);
  mb.use(f, M.LEAVES);
  for (let i = 0; i < m; i++) {
    const t = (i + 0.3 + k[2] * 0.4) / m;
    mb.sphere(lx ? lerp(x0, x1, t) : x1 - 0.5, y + 0.28, lx ? z1 - 0.5 : lerp(z0, z1, t), 0.32, 6, 3, {
      half: true,
      sy: 0.8,
    });
  }
}
/** Garden lamp, 3.4 m. */
function lamp(mb, x, y, z, lod) {
  if (lod) return;
  mb.use(0x8b99a8, M.PLAIN).cyl(x, y, z, 0.055, 3, 5, { cap: false });
  mb.use(LIT, M.EMISSIVE, 120).cyl(x, y + 3, z, 0.17, 0.34, 6, { capBottom: true });
  mb.use(0x8b99a8, M.PLAIN).cyl(x, y + 3.34, z, 0.26, 0.08, 6, { capBottom: true });
}
/** Round lawns with a tree, a seat ring and cushions, wherever q has room beside the tower plans PP (paths); keep = boxes that stay free. */
function islands(mb, q, PP, y, keep, tree, sc, r, lod) {
  const D = [],
    dist = (x, z) =>
      Math.min(
        ...PP.map((P) => {
          let m = 1e9,
            c = 0;
          for (const e of edges(P)) {
            const t = clamp((x - e.a[0]) * e.dx + (z - e.a[1]) * e.dz, 0, e.l);
            m = Math.min(m, Math.hypot(x - e.a[0] - e.dx * t, z - e.a[1] - e.dz * t));
            if (e.a[1] > z !== e.b[1] > z && x < e.a[0] + ((z - e.a[1]) / (e.b[1] - e.a[1])) * (e.b[0] - e.a[0]))
              c ^= 1;
          }
          return c ? 0 : m;
        }),
      );
  for (let i = 0; i < 90 && D.length < 7; i++) {
    const x = r.f(q.x0, q.x1),
      z = r.f(q.z0, q.z1),
      v = r.next(),
      id = r.pick([tree, 'tree_round_s', tree]),
      f = r.pick([0xf2a9c0, 0xf7e07a, 0xf6f4ee, 0x5ba35a]);
    let R = Math.min(3.6, dist(x, z) - 1.6, x - q.x0 - 0.3, q.x1 - x - 0.3, z - q.z0 - 0.3, q.z1 - z - 0.3);
    for (const d of D) R = Math.min(R, Math.hypot(d[0] - x, d[1] - z) - d[2] - 1.6);
    for (const k of keep)
      R = Math.min(R, Math.hypot(Math.max(k.x0 - x, 0, x - k.x1), Math.max(k.z0 - z, 0, z - k.z1)) - 0.5);
    if (R < 1.1 || (i < 30 && R < 2)) continue;
    D.push([x, z, R]);
    const n = lod ? 8 : 14;
    mb.use(0xdde2e5, M.STONE).cyl(x, y, z, R, 0.42, n, { cap: false });
    mb.use(0xdde2e5, M.STONE);
    if (!lod) {
      const k = mb.nv;
      for (let j = 0; j <= n; j++) {
        const a = (j / n) * TAU;
        for (const g of [R, R - 0.35]) mb.v(x + Math.cos(a) * g, y + 0.42, z - Math.sin(a) * g, 0, 1, 0, a, g);
      }
      for (let j = 0; j < n; j++) {
        mb.i3(k + j * 2, k + j * 2 + 2, k + j * 2 + 1);
        mb.i3(k + j * 2 + 1, k + j * 2 + 2, k + j * 2 + 3);
      }
    }
    const k = mb.use(0x8cc66e, M.GRASS).nv,
      g = lod ? R : R - 0.35;
    for (let j = 0; j < n; j++) {
      const a = (j / n) * TAU;
      mb.v(x + Math.cos(a) * g, y + (lod ? 0.42 : 0.3), z - Math.sin(a) * g, 0, 1, 0, Math.cos(a) * g, Math.sin(a) * g);
    }
    for (let j = 1; j < n - 1; j++) mb.i3(k, k + j, k + j + 1);
    prop(mb, id, x, y + 0.25, z, v * 6, id === 'tree_round_s' ? 0.9 : sc, i + 1);
    if (!lod && R > 1.6) {
      mb.use(f, M.LEAVES);
      for (let j = 0; j < 3; j++) {
        const a = v * 6 + j * 2.1;
        mb.sphere(x + Math.cos(a) * (R - 0.95), y + 0.28, z + Math.sin(a) * (R - 0.95), 0.36, 6, 3, {
          half: true,
          sy: 0.8,
        });
      }
    }
  }
}
function playground(mb, q, y, r, lod) {
  const cx = (q.x0 + q.x1) / 2,
    cz = (q.z0 + q.z1) / 2,
    c = r.pick([0xe5522f, 0x2f7fc9, 0xf2b33c, 0x3f9a78]),
    c2 = r.pick([0xf2b33c, 0x5bb0d8, 0xef8a4a, 0x8cc66e]);
  if (lod) {
    if (lod < 2) mb.use(c, M.PLAIN).cbox(cx, y, cz + 1.5, 1.6, 2.6, 1.6);
    return;
  }
  at(mb, cx, y, cz + Math.min(2, deep(q) * 0.2), r.pick([0, Math.PI]), () => {
    mb.use(0xb98a5e, M.WOOD).box(-0.9, 1.35, -0.9, 0.9, 1.5, 0.9, 'xXyYzZ');
    for (const [x, z] of [
      [-0.8, -0.8],
      [0.8, -0.8],
      [0.8, 0.8],
      [-0.8, 0.8],
    ])
      mb.use(c, M.PLAIN).cyl(x, 0, z, 0.08, 2.9, 6, { cap: false });
    mb.use(c2, M.PLAIN).cyl(0, 2.85, 0, 1.45, 1, 4, {
      r1: 0.05,
      capBottom: true,
      a0: Math.PI / 4,
      a1: Math.PI / 4 + TAU,
    }); // hut
    mb.use(c2, M.METAL_PANEL);
    const z0 = -0.35,
      z1 = 0.35,
      a = [0.9, 1.5],
      e = [3, 0.25];
    mb.quad([a[0], a[1], z1], [e[0], e[1], z1], [e[0], e[1], z0], [a[0], a[1], z0]);
    mb.quad([a[0], a[1] - 0.08, z0], [e[0], e[1] - 0.08, z0], [e[0], e[1] - 0.08, z1], [a[0], a[1] - 0.08, z1]);
    mb.use(c, M.PLAIN);
    for (const z of [z0 - 0.04, z1 + 0.04]) beam(mb, [a[0], a[1] + 0.12, z], [e[0], e[1] + 0.12, z], 0.08, 0.36);
    mb.cbox(2.85, 0, 0, 0.1, 0.18, 0.6);
    for (let i = 0; i < 4; i++)
      mb.use(0xb98a5e, M.WOOD).box(
        -1.9 + i * 0.25,
        0.2 + i * 0.33,
        -0.4,
        -1.65 + i * 0.25,
        0.28 + i * 0.33,
        0.4,
        'xXyYzZ',
      );
  });
  if (deep(q) > 8.5)
    at(mb, cx, y, q.z0 + 1.9, 0, () => {
      mb.use(c, M.PLAIN);
      const s = Math.min(1.9, wide(q) / 2 - 1);
      for (const x of [-s, s]) {
        beam(mb, [x, 0, -0.8], [x, 2.3, 0], 0.09);
        beam(mb, [x, 0, 0.8], [x, 2.3, 0], 0.09);
      }
      beam(mb, [-s, 2.32, 0], [s, 2.32, 0], 0.1);
      for (const x of [-s / 2, s / 2]) {
        mb.use(0x7d8894, M.PLAIN);
        for (const d of [-0.22, 0.22]) mb.cyl(x + d, 0.5, 0, 0.018, 1.78, 3, { cap: false });
        mb.use(c2, M.PLAIN).cbox(x, 0.44, 0, 0.5, 0.06, 0.22, 'xXyYzZ');
      }
    });
  for (const [x, z, h] of [
    [q.x0 + 1.2, q.z1 - 1.2, c2],
    [q.x1 - 1.2, q.z1 - 1.6, c],
  ]) {
    mb.use(0x7d8894, M.PLAIN).cyl(x, y, z, 0.09, 0.42, 6, { cap: false });
    mb.use(h, M.PLAIN).cbox(x, y + 0.4, z, 0.3, 0.38, 0.8, 'xXyYzZ');
    mb.cbox(x, y + 0.78, z + 0.28, 0.24, 0.3, 0.24, 'xXYzZ');
  }
}
/** Mechanical parking tower: closed box with a gate, 7 x 8 m, height h. */
function parkTower(mb, x, z1, c, h, r, lod, foot = 0) {
  const w = 7,
    d = 7.6,
    X0 = x - w / 2,
    X1 = x + w / 2,
    z0 = z1 - d,
    hex = mixHex(c.wall, c.accent, r.pick([0, 0.25, 0.6])),
    s = c.accent;
  mb.use(hex, M.METAL_PANEL).box(X0, foot, z0, X1, h, z1, lod ? 'xXzZY' : 'xXzZ');
  if (lod > 1) return;
  if (lod) {
    mb.use(s, M.METAL_PANEL).box(x - 0.7, 5, z1, x + 0.7, h - 2, z1 + 0.12, 'xXyYZ');
    return;
  }
  parapet(mb, { x0: X0, z0, x1: X1, z1 }, h, { h: 0.7, hex, mat: M.METAL_PANEL, roof: c.roof }, 0);
  mb.use(s, M.METAL_PANEL);
  for (const k of [-2.2, 2.2]) mb.box(x + k - 0.35, 4.4, z1, x + k + 0.35, h - 1, z1 + 0.1, 'xXyYZ');
  rollerDoor(mb, x - 1.7, x + 1.7, 0, z1, 2.5, { hex: 0xd3dade, open: r.pick([0, 0, 0.6]) });
  mb.use(0xe5a33c, M.PLAIN).box(x - 2.1, 2.9, z1, x + 2.1, 3.15, z1 + 0.5, 'xXyYZ');
  const Y = h - 6.4;
  mb.use(0x3f7fc4, M.EMISSIVE, 60).box(x - 1.3, Y, z1, x + 1.3, Y + 3.4, z1 + 0.14, 'xXyYZ');
  mb.use(0xf8f6f0, M.EMISSIVE, 90);
  const p = (a, b, e, f) => mb.box(x + a, Y + b, z1 + 0.14, x + e, Y + f, z1 + 0.19, 'xXyYZ');
  p(-0.7, 0.5, -0.25, 2.9);
  p(-0.25, 2.5, 0.75, 2.9);
  p(-0.25, 1.3, 0.75, 1.7);
  p(0.35, 1.7, 0.75, 2.5); // the letter P
  // sides and back: steel frame showing as bands, louvres of the lift shaft, one coloured panel
  mb.use(mixHex(hex, 0x6f7f98, 0.3), M.METAL_PANEL);
  const q = [
    [X1, z1 - 0.05],
    [X1, z0],
    [X0, z0],
    [X0, z1 - 0.05],
  ];
  for (let v = 6; v < h - 3; v += 6)
    sweep(
      mb,
      q,
      [
        [0, 0.22],
        [0.06, 0.22],
        [0.06, 0],
        [0, 0],
      ],
      { y: v },
    );
  for (const [A, B, w0, m] of [
    [[X0, z0], [X0, z1], 0.62, 1],
    [[X1, z1], [X1, z0], 0.38, 1],
    [[X1, z0], [X0, z0], 0.5, 0],
  ])
    onWall(mb, ...A, ...B, (l) => {
      const u = l * w0;
      if (m) mb.use(s, M.METAL_PANEL).box(u - 0.9, h - 5.4, 0, u + 0.9, h - 1.2, 0.12, 'xXyYZ');
      else
        mb.facade(
          u - 1.1,
          0.12,
          u + 1.1,
          0.12,
          6.5,
          h - 1.5,
          M.LOUVER,
          2.2,
          (h - 8) / Math.round((h - 8) / 3),
          0xc3ccd2,
        );
    });
}

/** Everything on the ground outside the building. */
function ground(mb, b, D, lod) {
  const { L, c } = D,
    { q, X, Z, strip: s } = L,
    r = new Rng(L.seed),
    Y = [],
    zf = L.q.z1,
    drv = (g, z0, k = 'asphalt') => Y.push({ x0: g[0], x1: g[1], z0, z1: Z, kind: k });
  Y.push({ x0: -X, x1: X, z0: -Z, z1: q.z0, kind: 'concrete' });
  const dk = L.loop && L.r[17] < 0.5 ? 'setts' : 'asphalt',
    dz = [zf + 2.4, zf + 6.8];
  let gar = null;
  if (s) {
    const zb = s.z0,
      ze = s.z1;
    if (L.mod === 'cars') Y.push({ x0: s.x0 - 0.4, x1: s.x1, z0: zb + 2, z1: ze - 1.4, kind: 'asphalt' });
    else if (L.mod === 'ptower') {
      gar = { x0: s.x0, x1: s.x1, z0: zb, z1: Math.min(ze - 7, zb + Math.max(0, deep(s) - 21)) };
      L.pz = gar.z1 + 8.2;
      Y.push({ x0: s.x0, x1: s.x1, z0: gar.z1, z1: ze - 1, kind: 'concrete' });
    } else gar = { ...s, z1: Z - 1 - Math.max(0.6, L.bd) };
    if (gar && deep(gar) > 3) Y.push({ ...gar, kind: 'grass' });
    else gar = null;
  }
  if (L.drive) drv(L.drive, zf);
  if (L.drive2) drv(L.drive2, L.mod === 'ptower' ? L.pz : Z - 3);
  if (L.lp) {
    Y.push({ x0: L.lp[0][0], x1: L.lp[1][1], z0: dz[0], z1: dz[1], kind: dk });
    for (const g of L.lp) Y.push({ x0: g[0], x1: g[1], z0: dz[1], z1: Z, kind: dk });
  }
  let pg = null,
    path = null;
  if (gar) {
    const w = wide(gar),
      d = deep(gar);
    if (L.mod === 'play' && d > 9) {
      pg = { x0: gar.x0 + 0.7, x1: gar.x1 - 0.7, z1: gar.z1 - 1, z0: gar.z1 - Math.min(13, d * 0.6) };
      Y.push({
        ...pg,
        kind: L.r[18] < 0.5 ? 'court' : 'sand',
        hex: L.r[18] < 0.5 ? r.pick([0xe0a080, 0x8fc0a8, 0xd8b48a]) : undefined,
      });
    }
    const px = L.side < 0 ? gar.x1 - 1.9 : gar.x0 + 0.5;
    path = { x0: px, x1: px + 1.4, z0: gar.z0 + 1.5, z1: gar.z1 };
    if (!pg && w > 5) Y.push({ ...path, kind: 'plaza' });
    else path = null;
  }
  const T = D.T.map((t) => t.bb),
    lawn = [];
  if (!L.pod) {
    const x0 = Math.min(...T.map((t) => t.x0)),
      x1 = Math.max(...T.map((t) => t.x1));
    for (const [a, e] of [
      [q.x0, x0 - 1.8],
      [x1 + 1.8, q.x1],
    ])
      if (e - a > 3) lawn.push({ x0: a, x1: e, z0: q.z0 + 1, z1: zf - 1 });
    for (const l of lawn) Y.push({ ...l, kind: 'grass' });
  }
  const lot = lotBase(b, mb, lod, {
    kind: L.pave,
    yards: Y,
    footprint: L.pod ? [q] : [],
    front: L.gates,
    wall: mixHex(c.stone, 0xc4ccd0, 0.5),
  });
  if (lod > 1) return;
  // boundary
  const sides = (L.sr ? '' : 'r') + 'b' + (L.sl ? '' : 'l');
  fenceLot(mb, b, { kind: L.fence, h: L.fence === 'pipe' ? 0.9 : 1.25, sides, inset: 0.35 }, lod);
  // planting along the street between the gates
  const bd = L.bd,
    G = lot.gates.map((g) => [g[0] - 0.4, g[1] + 0.4]).sort((u, v) => u[0] - v[0]);
  let x = -X + 0.7;
  const run = [];
  for (const g of [...G, [X - 0.7, X]]) {
    if (g[0] - x > 1.4) run.push([x, g[0]]);
    x = Math.max(x, g[1]);
  }
  if (bd > 0.8)
    for (const [a, e] of run) {
      const n = L.pod && L.shops ? Math.max(1, Math.round((e - a) / 7)) : 1;
      for (let i = 0; i < n; i++) {
        const u = lerp(a, e, i / n) + (i ? 0.9 : 0),
          v = lerp(a, e, (i + 1) / n) - (i < n - 1 ? 0.9 : 0);
        bed(
          mb,
          u,
          Z - 0.3 - bd,
          v,
          Z - 0.3,
          0,
          { tree: L.tree, every: 8, hedge: r.chance(0.7), s: L.tree === 'tree_round_s' ? 1 : 0.72 },
          r,
          lod,
        );
        if (v - u > 3.4 && n > 1 && L.fs > 6) prop(mb, 'bench', (u + v) / 2, 0, Z - 0.3 - bd - 0.5, Math.PI);
      }
    }
  if (L.lp) {
    const a = L.lp[0][1] + 0.5,
      e = L.lp[1][0] - 0.5,
      z1 = Z - 0.5 - Math.max(bd, 0),
      z0 = dz[1] + 0.4;
    if (z1 - z0 > 1.2 && L.path)
      for (const [u, v] of [
        [a, L.path[0] - 0.5],
        [L.path[1] + 0.5, e],
      ])
        if (v - u > 2) bed(mb, u, z0, v, z1, 0, { tree: null }, r, lod);
    prop(mb, 'taxi', L.lx + r.f(-3, 3), 0, dz[0] + 1.1, Math.PI / 2, 1, 3);
    if (r.chance(0.6)) prop(mb, 'car_wagon', L.lp[1][0] + 1, 0, dz[1] + 2.4, Math.PI, 1, 5);
  }
  // name stone of the building beside the path
  if (!lod && L.path) {
    const nx = L.path[1] + 1.7 < X - 1 ? L.path[1] + 1.7 : L.path[0] - 1.7,
      nz = Z - 0.55 - Math.max(0, bd) - (L.lp ? 0 : 0.45);
    if (
      (nz - 0.4 > zf + 2.7 || Math.abs(nx - L.lx) > 6.5) &&
      !lot.stairs.some((g) => g.depth > 0.5 + bd && nx > g.x0 - 1.3 && nx < g.x1 + 1.3)
    ) {
      mb.use(c.stone, M.STONE).box(nx - 1.1, 0, nz - 0.35, nx + 1.1, 1.05, nz);
      mb.sign('h', signSlot('h', 'office', r), nx, 0.62, nz + 0.025, 1.8);
    }
  }
  for (const x2 of [L.lx - 5, L.lx + 5])
    if (Math.abs(x2) < X - 1.5 && !lot.stairs.some((g) => x2 > g.x0 - 0.4 && x2 < g.x1 + 0.4))
      lamp(mb, x2, 0, zf + 1.7, lod);
  // side strip
  if (gar) {
    const n = Math.round((wide(gar) * deep(gar)) / 34);
    for (let i = 0; i < n; i++) {
      const tx = r.f(gar.x0 + 1.6, gar.x1 - 1.6),
        tz = r.f(gar.z0 + 2.2, gar.z1 - 2),
        id = r.pick([L.tree, 'tree_sakura', 'tree_round_s', 'tree_round_s']);
      if ((pg && inBox(tx, tz, pg, 1.4)) || (path && inBox(tx, tz, path, 1))) continue;
      prop(mb, id, tx, 0, tz, r.f(0, 6), id === 'tree_round_s' ? r.f(0.8, 1.1) : r.f(0.6, 0.85), i + 1);
    }
    for (let i = 0; i < 5; i++) {
      const bx = r.f(gar.x0 + 0.8, gar.x1 - 0.8),
        bz = r.f(gar.z0 + 1, gar.z1 - 1);
      if ((!pg || !inBox(bx, bz, pg, 0.8)) && (!path || !inBox(bx, bz, path, 0.7)))
        prop(mb, r.chance(0.5) ? 'bush_a' : 'bush_b', bx, 0, bz, i);
    }
    if (path) {
      prop(
        mb,
        'bench',
        L.side < 0 ? path.x0 - 0.6 : path.x1 + 0.6,
        0,
        lerp(path.z0, path.z1, 0.6),
        L.side < 0 ? Math.PI / 2 : -Math.PI / 2,
      );
      lamp(mb, L.side < 0 ? path.x0 - 0.5 : path.x1 + 0.5, 0, lerp(path.z0, path.z1, 0.3), lod);
    }
    if (pg) {
      playground(mb, pg, 0, r, lod);
      if (!lod)
        fence(
          mb,
          [
            [pg.x0 - 0.3, pg.z0 - 0.3],
            [pg.x0 - 0.3, pg.z1 + 0.3],
            [pg.x1 + 0.3, pg.z1 + 0.3],
            [pg.x1 + 0.3, pg.z0 - 0.3],
          ],
          0,
          { kind: 'pipe', h: 0.8, gates: [[deep(pg) + 1.4, deep(pg) + 3]] },
          lod,
        );
      prop(mb, 'bench', pg.x1 - 0.8, 0, (pg.z0 + pg.z1) / 2, -Math.PI / 2);
    }
  }
  if (s && L.mod === 'ptower') parkTower(mb, (s.x0 + s.x1) / 2, L.pz, c, L.pth, r, lod);
  if (s && L.mod === 'cars') {
    const ix = L.side > 0 ? s.x1 - 0.3 : s.x0 + 0.3,
      len = deep(s) - 5.4;
    at(mb, ix, 0, (s.z0 + 2 + s.z1 - 1.4) / 2, L.side > 0 ? -Math.PI / 2 : Math.PI / 2, () =>
      parkedCars(mb, -len / 2, len / 2, 0, 0, { fill: 0.72 }, r, lod),
    );
  }
  if (!L.pod && !lawn.length)
    islands(
      mb,
      { x0: q.x0, x1: q.x1, z0: q.z0 + 0.5, z1: zf - 0.5 },
      D.T.filter((t) => t.y0 === L.ph).map((t) => t.plan(0)),
      0,
      [
        L.path && { x0: L.path[0] - 1, x1: L.path[1] + 1, z0: 0, z1: Z },
        L.lp && { x0: -X, x1: X, z0: dz[0] - 3, z1: Z },
      ].filter(Boolean),
      L.tree,
      0.7,
      r,
      lod,
    );
  // service yard at the back
  if (L.bm > 2.1 && lod < 2) {
    const xs = q.x0 + 1,
      w = Math.min(12, wide(q) * 0.4);
    bikeShed(mb, xs, xs + w, -Z + 0.6, 0, { depth: 1.5, fill: 0.7 }, r, lod);
    trashCorner(mb, q.x1 - 4.5, -Z + 0.6, 3.6, 1.4, 0, {}, r, lod);
  }
  for (const l of lawn) {
    const n = Math.round((wide(l) * deep(l)) / 45);
    for (let i = 0; i < n; i++)
      prop(
        mb,
        r.pick([L.tree, 'tree_sakura', 'tree_round_s']),
        r.f(l.x0 + 1, l.x1 - 1),
        0,
        lerp(l.z0 + 1.5, l.z1 - 1.5, (i + r.next()) / n),
        i,
        0.7,
        i + 1,
      );
    if (!lod) strip(mb.use(0xdde2e5, M.CONCRETE), outline(l), 0.16, 0, 0.12, { closed: true });
  }
}

/** Two to four storeys with shops, lobby and garage under the tower; garden on its roof. */
function podium(mb, b, D, lod) {
  const { L, c } = D,
    { q, g, ph, nf } = L,
    r = new Rng(L.seed ^ 0x5a5a),
    z = q.z1,
    base = c.base,
    up = nf > 1 ? L.up : 0,
    sideM = up === M.STORE_GLASS ? M.CURTAIN_WARM : up,
    uh = nf > 1 ? (ph - g) / (nf - 1) : 1,
    sg = (f) => (f ? M.SHOPFRONT : M.WIN_SMALL);
  if (lod > 1) {
    mb.facadeBox(
      q.x0,
      q.z0,
      q.x1,
      q.z1,
      -b.drop,
      g,
      { f: M.SHOPFRONT, r: sg(L.sr), l: sg(L.sl), b: M.WIN_SMALL },
      6,
      g + b.drop,
      base,
    );
    if (nf > 1) mb.facadeBox(q.x0, q.z0, q.x1, q.z1, g, ph, sideM, 4, uh, c.wall);
    mb.use(L.r[19] < 0.6 ? 0x9dcf76 : c.roof, M.ROOF_FLAT).box(q.x0, ph, q.z0, q.x1, ph, q.z1, 'Y');
    return;
  }
  mb.facadeBox(q.x0, q.z0, q.x1, q.z1, 0, g, { r: sg(L.sr), l: sg(L.sl), b: lod ? M.WIN_SMALL : -1 }, 6, g, base);
  if (nf > 1) mb.facadeBox(q.x0, q.z0, q.x1, q.z1, g, ph, { f: up, r: sideM, l: sideM, b: M.WIN_SMALL }, 4, uh, c.wall);
  const grp = r.pick(['food', 'shop', 'clinic', 'food', 'shop']),
    quad = (x0, x1, y0, y1, hex, m) => mb.use(hex, m).box(x0, y0, z, x1, y1, z, 'Z');
  for (const [k, x0, x1] of L.units) {
    const w = x1 - x0;
    if (k === 'shop')
      shopFront(
        mb,
        x0,
        x1,
        0,
        z,
        g,
        {
          group: r.chance(0.5) ? grp : r.pick(['food', 'shop', 'clinic', 'office']),
          front: 1.1,
          hex: r.chance(0.6) ? base : undefined,
        },
        r,
        lod,
      );
    else if (k === 'lounge') {
      fac(mb, [x0, z], [x1, z], 0, g, M.CURTAIN_WARM, 4, 1, c.glass, 2);
      r.next();
    } else if (k === 'garage') {
      if (lod) {
        mb.facade(x0, z, x1, z, 0, g, M.SHUTTER, 6, g, base);
        continue;
      }
      quad(x0, x0 + 0.9, 0, 3, base, M.TILE_SMALL);
      quad(x1 - 0.9, x1, 0, 3, base, M.TILE_SMALL);
      quad(x0, x1, 3, g, base, M.TILE_SMALL);
      mb.use(base, M.PLAIN);
      quad(x0 + 0.9, x1 - 0.9, 0, 3, base, M.PLAIN);
      rollerDoor(mb, x0 + 0.9, x1 - 0.9, 0, z, 2.9, { hex: 0xc9d2d8, open: 0 });
      mb.use(0xe5a33c, M.EMISSIVE, 60).box(x0 + 1.4, 3.25, z, x0 + 1.8, 3.65, z + 0.2, 'xXyYZ');
      mb.use(0x3f7fc4, M.EMISSIVE, 50).box(x1 - 1.9, 3.2, z, x1 - 1.2, 3.9, z + 0.12, 'xXyYZ');
    } else if (k === 'wall') quad(x0, x1, 0, g, c.stone, M.STONE);
    else {
      quad(x0, x1, 0, g, c.stone, M.STONE);
      entrance(
        mb,
        (x0 + x1) / 2,
        0,
        z,
        { kind: 'lobby', w: w - 1.4, h: g - 0.7, depth: 2, accent: c.accent, hex: c.trim },
        r,
        lod,
      );
      if (L.lp) {
        const d1 = z + 7.2,
          Y = g - 0.1;
        mb.use(c.trim, M.METAL_PANEL).box(x0 - 0.4, Y, z + 0.02, x1 + 0.4, Y + 0.45, d1, 'xXyYZ');
        for (const x of [x0 + 0.2, x1 - 0.2]) mb.use(c.stone, M.STONE).cbox(x, 0, d1 - 0.45, 0.6, Y, 0.6, 'xXzZ');
        mb.use(LIT, M.EMISSIVE, 90);
        for (const t of [0.25, 0.5, 0.75])
          mb.box(lerp(x0, x1, t) - 0.5, Y - 0.025, z + 2.6, lerp(x0, x1, t) + 0.5, Y - 0.025, z + 5.8, 'y');
      }
    }
  }
  const o = lod ? 0.2 : 0.32;
  mb.use(c.trim, M.PLASTER);
  sweep(
    mb,
    outline(q),
    [
      [0, 0.4],
      [o, 0.4],
      [o, 0],
      [0, 0],
    ],
    { closed: true, y: L.lp ? g + 0.4 : g },
  );
  if (!lod) {
    mb.push()
      .translate((q.x0 + q.x1) / 2, 0, q.z0)
      .rotateY(Math.PI);
    const w = wide(q) / 2,
      Q = (a, e, y0, y1, h, m) => mb.use(h, m).box(a, y0, 0, e, y1, 0, 'Z');
    Q(-w, w, 0, g, base, M.TILE_SMALL);
    mb.use(0xb9c4cc, M.LOUVER, 30, 24);
    for (let i = 0; i < 3; i++) {
      const a = -w + 1.5 + i * 3.4;
      if (a + 2.6 < w - 7) mb.facade(a, 0.05, a + 2.6, 0.05, 2.5, 3.9, M.LOUVER, 2.6, 1.4, 0xc3ccd2);
    }
    if (w > 9) rollerDoor(mb, w - 5.6, w - 2.4, 0, 0, 2.9, { hex: 0xc3ccd2 });
    meterBoxes(mb, -w + 1.6, 1.1, 0, 5);
    lampWall(mb, w - 1.4, 2.8, 0, 'box');
    mb.pop();
  }
  // roof garden round the foot of the tower
  const tb = D.T.map((t) => t.bb),
    X0 = Math.min(...tb.map((t) => t.x0)),
    X1 = Math.max(...tb.map((t) => t.x1)),
    Z1 = Math.max(...tb.map((t) => t.z1)),
    kind = ['wood', 'paving', 'plaza'][Math.floor(L.r[20] * 3)];
  yards(
    mb,
    q.x0,
    q.z0,
    q.x1,
    q.z1,
    ph,
    [],
    { kind, hex: kind === 'wood' ? 0xdcc09a : undefined },
    lod || !D.T[0].rect || D.T.length > 1 ? [] : [D.T[0].bb],
  );
  parapet(
    mb,
    q,
    ph,
    { kind: L.r[21] < 0.6 ? 'rail' : 'coping', rail: 'glass', h: 1.1, hex: c.wall, surface: false },
    lod,
  );
  if (D.T.length < 2 && !D.T[0].rect) islands(mb, grow(q, -0.7), [D.T[0].plan(0)], ph, [], 'tree_round_s', 0.9, r, lod);
  const tr = L.r[22] < 0.5 ? 'tree_round_s' : 'tree_sakura',
    sc = tr === 'tree_sakura' ? 0.6 : 0.9;
  for (const [x0, x1, z0, z1] of D.T.length < 2 && !D.T[0].rect
    ? []
    : [
        [q.x0 + 0.8, X0 - 1.2, q.z0 + 1, q.z1 - 1],
        [X1 + 1.2, q.x1 - 0.8, q.z0 + 1, q.z1 - 1],
        [X0, X1, Z1 + 1.4, q.z1 - 0.8],
      ]) {
    const w = x1 - x0,
      d = z1 - z0;
    if (w < 1.1 || d < 1.1) continue;
    if (Math.min(w, d) < 4.5)
      bed(mb, x0, z0, x1, z1, ph, { tree: Math.min(w, d) > 1.8 ? tr : null, every: 7, s: sc }, r, lod);
    else if (w < d) {
      bed(mb, x0, z0, x0 + 2, z1, ph, { tree: tr, every: 7, s: sc }, r, lod);
      bed(mb, x1 - 1.6, z0 + d * 0.3, x1, z1 - d * 0.2, ph, { tree: null }, r, lod);
      prop(mb, 'bench', x0 + 2.7, ph, (z0 + z1) / 2, Math.PI / 2);
      prop(mb, tr, (x0 + x1) / 2 + 0.6, ph - 0.1, z1 - 2, 1, sc);
    } else bed(mb, x0, z1 - 2, x1, z1, ph, { tree: tr, every: 7, s: sc }, r, lod);
  }
}
/** Tower on columns: glass lobby set back under the first storey. */
function lobby(mb, b, D, T, lod, main) {
  const { c, L } = D,
    h = T.y0 - 0.3,
    P = T.plan(lod),
    ins = T.lob ?? 2.6,
    r = new Rng(T.seed ^ 77),
    G = insetPlan(P, ins),
    E = edges(G),
    sc = (e) => e.mz * 0.5 + Math.min(e.l, 8) - Math.abs(e.mx - L.lx) * 0.6;
  if (lod) {
    for (const e of E) fac(mb, e.a, e.b, 0, h, M.CURTAIN_WARM, 5, 1, c.trim, e.i, e.na, e.q.na);
    mb.use(c.trim, M.PLASTER).poly(P, h, false);
  }
  const f = E.filter((e) => e.nz > 0.45 && e.l > 2.6).sort((u, v) => sc(v) - sc(u))[0];
  if (!lod)
    for (const e of E) {
      const stone = e !== f && r.chance(0.35) && !e.smooth;
      if (stone) {
        mb.use(c.stone, M.STONE);
        wall(mb, e.a, e.b, 0, h);
      } else fac(mb, e.a, e.b, 0, h, M.CURTAIN_WARM, 4, 1, c.trim, e.i, e.na, e.q.na);
    }
  if (main && f && !lod)
    onWall(mb, ...f.a, ...f.b, (l) => {
      const w = Math.min(7.5, l - 0.9);
      entrance(
        mb,
        l / 2,
        0,
        0.03,
        {
          kind: 'lobby',
          w,
          h: Math.min(h - 0.4, 5.5),
          depth: Math.max(0.8, ins - 1.58),
          accent: c.accent,
          hex: c.trim,
        },
        r,
        lod,
      );
    });
  const w = 0.95;
  mb.use(T.cols?.hex ?? c.stone, M.STONE);
  for (const e of edges(insetPlan(P, 0.75))) {
    const n = Math.max(1, Math.round(e.l / 7.5));
    if (e.smooth && e.i % 2) continue;
    onWall(mb, ...e.a, ...e.b, (l) => {
      for (let i = 0; i < n; i++) {
        const x = (l * i) / n;
        if (e.smooth || !e.square) mb.cyl(x, 0, 0, w / 2, h, lod ? 4 : 9, { cap: false });
        else mb.box(x - w / 2, 0, -w / 2, x + w / 2, h, w / 2, 'xXzZ');
      }
    });
  }
  if (!lod) {
    mb.use(LIT, M.EMISSIVE, 90);
    for (const e of edges(insetPlan(P, 1.65)))
      onWall(mb, ...e.a, ...e.b, (l) => {
        const n = Math.floor(l / 5);
        for (let i = 0; i < n; i++)
          mb.box((l * (i + 0.5)) / n - 0.35, h - 0.025, -0.12, (l * (i + 0.5)) / n + 0.35, h - 0.025, 0.12, 'y');
      });
  }
}

// ================================================================================================ assembly
const bbox = (P) => ({
  x0: Math.min(...P.map((p) => p[0])),
  x1: Math.max(...P.map((p) => p[0])),
  z0: Math.min(...P.map((p) => p[1])),
  z1: Math.max(...P.map((p) => p[1])),
});
/** Fills in what every tower needs. t: { q (box) or plan, ... } */
function tower(D, rng, t) {
  const { L, c } = D,
    k = [rng.next(), rng.next(), rng.next(), rng.next(), rng.next(), rng.next()],
    seed = rng.uint(),
    T = {
      y0: L.ph,
      over: !L.pod,
      c,
      rail: 'glass',
      dep: lerp(1.35, 1.75, k[0]),
      bay: lerp(2.7, 3.5, k[1]),
      part: k[2] < 0.5 ? 2 : 3,
      mat: k[3] < 0.6 ? M.WIN_HOTEL : M.WIN_DOUBLE,
      life: lerp(0.65, 0.15, D.int),
      seed,
      rect: !!t.q && !t.plan,
      ...t,
    };
  T.plan ||= () => boxPlan(T.q);
  T.bb = bbox(T.plan(0));
  T.rb ||= grow(T.bb, -0.3);
  return T;
}
/** Machine room box on the roof box, w and d as shares. */
const machine = (rb, u, v, ax = 0.5, az = 0.4) => place(grow(rb, -2.2), wide(rb) * u, deep(rb) * v, ax, az);
const pats = [
  (j) => (j % 3 === 1 ? 1 : 0),
  (j, k) => ((j + k) % 3 === 0 ? 1 : 0),
  (j, k, i) => ((j * 7 + k * 13 + i * 5 + ((j * k) % 5)) % 7 < 2 ? 1 : 0),
  (j, k, i, m) => (j === 0 || j === m - 1 ? 1 : 0),
  (j) => (j % 4 === 2 ? 2 : 0),
  (j, k, i) => ((j * 5 + k * 3 + i) % 11 === 0 ? 2 : (j + (k >> 1)) % 2 ? 1 : 0),
];
/** Rail style of a tower: some mix of glass, frosted glass, solid panels. */
function rails(rng, int, bias = 'glass') {
  const k = rng.next(),
    p = rng.pick(pats),
    n = rng.i(2, 9),
    l = rng.pick(['wall', 'milk', 'split']),
    low = rng.chance(0.4);
  const rail = k < 0.34 ? bias : k < 0.62 ? 'split' : k < 0.78 ? 'milk' : k < 0.93 || int < 0.45 ? 'wall' : 'slat';
  return { rail, pat: p, ...(low ? { low: n, lowRail: l } : {}) };
}
function base(b, rng, group, o) {
  const c = colours(rng, group, b.int),
    L = layout(b, rng, c, o);
  return { c, L, int: b.int ?? 0.6, T: [] };
}
const storeys = (b, L) => Math.max(8, Math.round((b.floors * FH - L.ph) / FH));

function draw(D, b, mb, lod) {
  const { L } = D,
    r = new Rng(L.seed ^ 0x1234);
  L.pth ??= clamp(b.floors * FH * 0.45, 20, 42);
  if (lod < 2) ground(mb, b, D, lod);
  else if (L.mod === 'ptower' && L.strip) {
    const s = L.strip;
    L.pz = Math.min(s.z1 - 7, s.z0 + Math.max(0, deep(s) - 21)) + 8.2;
    parkTower(mb, (s.x0 + s.x1) / 2, L.pz, D.c, L.pth, r.fork(1), lod, -b.drop);
  }
  if (L.pod) podium(mb, b, D, lod);
  let m = true;
  for (const T of D.T) {
    const low = !L.pod && T.y0 === L.ph;
    if (low && lod < 2) lobby(mb, b, D, T, lod, m);
    m = false;
    shell(mb, T, lod, low && lod > 1 ? -b.drop : undefined);
    if (T.cr) crown(mb, T, lod, r);
    else {
      const y = T.y0 + T.n * FH;
      if (lod > 1) mb.use(D.c.roof, M.ROOF_FLAT).poly(T.plan(lod), y + (T.lift ?? 0));
      else
        parapet(
          mb,
          T.plan(lod),
          y,
          {
            kind: T.edge ?? 'rail',
            rail: 'glass',
            h: 1.15,
            hex: D.c.wall,
            roof: T.deck ?? D.c.roof,
            roofMat: T.deck ? M.WOOD : M.ROOF_FLAT,
          },
          lod,
        );
      T.terrace?.(mb, lod, y);
    }
  }
  D.extra?.(mb, lod, r);
}
function far(D, b) {
  const { L, c } = D,
    R = [];
  if (D.T.length > 1 && !D.stack) for (const T of D.T.slice(0, 2)) R.push([T, T.y0 + T.n * FH]);
  else {
    const t = D.T,
      l = t[t.length - 1];
    if (D.stack && t.length > 1) {
      const m = t[(t.length - 1) >> 1];
      R.push([t[0], m.y0 + m.n * FH], [l, l.y0 + l.n * FH]);
    } else R.push([l, l.y0 + l.n * FH]);
  }
  const B = R.map(([T, y]) => {
    const k = T.fill ?? 1,
      q = T.fbb ?? T.bb;
    return [
      (q.x0 + q.x1) / 2,
      (q.z0 + q.z1) / 2,
      wide(q) * k,
      deep(q) * k,
      0,
      y + (T.cr && /screen|glass/.test(T.cr.k) ? T.cr.h : 0.8),
    ];
  });
  if (L.pod) B.push([(L.q.x0 + L.q.x1) / 2, (L.q.z0 + L.q.z1) / 2, wide(L.q), deep(L.q), 0, L.ph]);
  if (D.fbox) B.push(D.fbox);
  else {
    const l = D.T[D.T.length - 1];
    if (l.cr && B.length < 3 && !/screen|glass/.test(l.cr.k)) {
      const q = l.cr.b,
        y = l.y0 + l.n * FH;
      B.push([(q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2, wide(q), deep(q), y, y + l.cr.h]);
    }
  }
  return {
    color: mixHex(frameHex(D.T[0]), c.glass, D.T[0].rail === 'wall' ? 0 : 0.18),
    roof: c.roof,
    fac: FAR.BALCONY,
    boxes: B.slice(0, 3),
  };
}
const Zn = (high, water = 0, mixed = 0, cbd = 0) => ({
  RES_HIGH: high,
  ...(water && { WATERFRONT: water }),
  ...(mixed && { MIXED: mixed }),
  ...(cbd && { CBD: cbd }),
});
const make = (id, zh, meta, decide) => ({
  id: 'rt_' + id,
  zh,
  floorH: FH,
  slope: false,
  ...meta,
  build(b, mb, lod, rng) {
    draw(decide({ ...b, int: b.int ?? 0.6 }, rng), b, mb, lod);
  },
  far(b, rng) {
    return far(decide({ ...b, int: b.int ?? 0.6 }, rng), b);
  },
});

/** Points of an arc band (curved slab) in box q: front bulge f (sagitta, negative = hollow), thickness t. m segments. */
function arcPlan(q, t, f, m) {
  const W = wide(q) / 2,
    g = Math.abs(f),
    a = Math.asin(W / ((W * W) / 2 / g + g / 2)),
    out = f > 0,
    r1 = W / Math.sin(a) - (out ? 0 : t),
    r2 = r1 + (out ? -t : t),
    k = out ? 1 : -1,
    cx = (q.x0 + q.x1) / 2,
    cz = out ? q.z1 - r1 : q.z1 + r1 * Math.cos(a),
    A = [],
    B = [];
  for (let i = 0; i <= m; i++) {
    const w = lerp(-a, a, i / m);
    A.push([cx + Math.sin(w) * r1, cz + k * Math.cos(w) * r1]);
    B.push([cx + Math.sin(w) * r2, cz + k * Math.cos(w) * r2]);
  }
  return outline([...A, ...B.reverse()]);
}
/** Star with three wings of width w and length l from the centre; a = direction of the first wing. */
function starPlan(cx, cz, w, l, a) {
  const P = [];
  for (let i = 0; i < 3; i++) {
    const t = a + (i * TAU) / 3,
      d = [Math.cos(t), Math.sin(t)],
      n = [-d[1], d[0]],
      g = t + TAU / 6;
    P.push(
      [cx + d[0] * l - (n[0] * w) / 2, cz + d[1] * l - (n[1] * w) / 2],
      [cx + d[0] * l + (n[0] * w) / 2, cz + d[1] * l + (n[1] * w) / 2],
      [cx + (Math.cos(g) * w) / Math.sqrt(3), cz + (Math.sin(g) * w) / Math.sqrt(3)],
    );
  }
  return outline(P);
}
const ovalPlan = (q, m, k = 2) =>
  outline(
    Array.from({ length: m }, (_, i) => {
      const a = ((i + 0.5) / m) * TAU,
        c = Math.cos(a),
        s = Math.sin(a),
        e = 2 / k;
      return [
        (q.x0 + q.x1) / 2 + (Math.sign(c) * Math.abs(c) ** e * wide(q)) / 2,
        (q.z0 + q.z1) / 2 + (Math.sign(s) * Math.abs(s) ** e * deep(q)) / 2,
      ];
    }),
  );
/** Flat upright plate standing across the front, thickness x0..x1, outline [[z, y], ...] (convex). */
function plate(mb, x0, x1, prof) {
  mb.push()
    .translate(x0, 0, 0)
    .rotateZ(-Math.PI / 2);
  mb.prism(
    prof.map(([z, y]) => [-y, z]),
    0,
    x1 - x0,
    { bottom: true },
  );
  mb.pop();
}
/** Greenery and a pergola on a roof terrace: strips between the box o and the smaller box i standing on it. */
function terrace(mb, o, i, y, r, lod, c) {
  const R = [
    [o.x0 + 0.7, i.z1 + 0.6, o.x1 - 0.7, o.z1 - 0.7],
    [o.x0 + 0.7, i.z0, i.x0 - 0.6, i.z1 - 0.2],
    [i.x1 + 0.6, i.z0, o.x1 - 0.7, i.z1 - 0.2],
  ];
  for (const [x0, z0, x1, z1] of R) {
    const w = x1 - x0,
      d = z1 - z0,
      k = r.next();
    if (Math.min(w, d) < 1) continue;
    const lx = w > d,
      m = Math.min(1.5, Math.min(w, d));
    if (lx)
      bed(
        mb,
        x0,
        z1 - m,
        x0 + w * lerp(0.45, 1, k),
        z1,
        y,
        { tree: 'tree_round_s', every: 5, s: 0.75, hedge: false },
        r,
        lod,
      );
    else
      bed(
        mb,
        x0 > i.x0 ? x1 - m : x0,
        z0,
        x0 > i.x0 ? x1 : x0 + m,
        z1,
        y,
        { tree: 'tree_round_s', every: 6, s: 0.7, hedge: false },
        r,
        lod,
      );
    if (!lod && Math.min(w, d) > 3.2 && Math.max(w, d) > 6) {
      const px = lx ? x1 - 3 : x0 + 0.4,
        pz = z0 + 0.2;
      mb.use(c.trim, M.PLAIN);
      for (const [a, b] of [
        [0, 0],
        [2.4, 0],
        [0, 1.8],
        [2.4, 1.8],
      ])
        mb.box(px + a, y, pz + b, px + a + 0.12, y + 2.3, pz + b + 0.12, 'xXzZ');
      for (let j = 0; j < 6; j++)
        mb.box(px - 0.1 + j * 0.5, y + 2.3, pz - 0.15, px + j * 0.5, y + 2.42, pz + 2.1, 'xXyYzZ');
    }
  }
}

export const archetypes = [
  make(
    'frame',
    '角柱方塔',
    { zones: Zn(1, 0.3, 0, 0.12), w: [34, 75], d: [30, 60], floors: [18, 50], int: [0.05, 1] },
    (b, rng) => {
      const D = base(b, rng, ['white', 'white', 'cool'], { podium: 0.6, minW: 28 }),
        { L, c } = D,
        s = site(L),
        k = [rng.next(), rng.next(), rng.next(), rng.next()],
        w = lerp(25, 38, k[0]),
        q = place(s, w, w * lerp(0.85, 1.1, k[1]), k[2] * 0.6 + 0.2, 0.6),
        R = rails(rng, b.int),
        hex = rng.pick([c.wall, c.trim, c.trim, c.accent, c.dark]),
        every = rng.i(2, 3),
        cr = rng.pick(['frame', 'fins', 'screen', 'hat', 'pair', 'frame']),
        belt = rng.chance(0.35);
      units(L, (q.x0 + q.x1) / 2);
      D.T = [
        tower(D, rng, {
          q,
          n: storeys(b, L),
          ...R,
          cols: { at: rng.pick(['both', 'corner', 'both']), every, w: lerp(0.8, 1.2, k[3]), out: 0.3, hex, up: 1.35 },
          belt: belt ? { every: rng.i(6, 10), hex: c.trim, out: 0.45 } : null,
          cr: { k: cr, h: lerp(5, 8, k[1]), b: machine(q, 0.55, 0.5) },
        }),
      ];
      return D;
    },
  ),
  make(
    'octagon',
    '八角塔',
    { zones: Zn(0.9, 0.3), w: [36, 75], d: [32, 60], floors: [20, 50], int: [0.05, 1] },
    (b, rng) => {
      const D = base(b, rng, ['white', 'cool', 'warm'], { podium: 0.5, minW: 30 }),
        { L, c } = D,
        s = site(L),
        k = [rng.next(), rng.next(), rng.next()],
        w = Math.min(lerp(28, 40, k[0]), wide(s), deep(s) * 1.15),
        q = place(s, w, w * 0.95, 0.5, 0.6),
        m = Math.min(wide(q), deep(q)),
        ch = m * lerp(0.18, 0.29, k[1]),
        win = rng.chance(0.45),
        plan = () => chamferedCorner(q, ch, ['fl', 'fr', 'br', 'bl']),
        R = rails(rng, b.int, rng.pick(['glass', 'milk']));
      units(L, 0.5 * (q.x0 + q.x1));
      const diag = (e) => Math.abs(e.nx) > 0.2 && Math.abs(e.nz) > 0.2,
        cr = rng.pick(['drum', 'heli', 'step', 'drum', 'glass']);
      D.T = [
        tower(D, rng, {
          q,
          plan,
          n: storeys(b, L),
          ...R,
          kind: (e) => (win && diag(e) ? 'W' : 'B'),
          matW: rng.pick([M.WIN_HOTEL, M.CURTAIN_BLUE, M.WIN_RIBBON]),
          side: rng.pick([c.wall, c.accent, c.wall]),
          cols: win ? null : { at: 'corner', w: 1, out: 0.3, hex: rng.pick([c.trim, c.accent]) },
          belt: rng.chance(0.5) ? { every: rng.i(5, 9), out: 0.3, h: 0.8, hex: rng.pick([c.trim, c.accent]) } : null,
          rb: grow(q, -ch * 0.62),
          fill: 0.92,
          cr: {
            k: cr,
            h: lerp(6, 9, k[2]),
            b: machine(grow(q, -ch * 0.5), 0.8, 0.8, 0.5, 0.5),
            edge: cr === 'heli' ? 'rail' : 'coping',
          },
        }),
      ];
      return D;
    },
  ),
  make(
    'star',
    '三翼塔',
    { zones: Zn(0.9, 0.2), w: [44, 75], d: [40, 60], floors: [22, 50], int: [0.3, 1] },
    (b, rng) => {
      const D = base(b, rng, ['white', 'cool', 'white', 'warm'], { podium: 0.35, minW: 38, strip: 0.6 }),
        { L, c } = D,
        s = site(L, 0.8),
        k = [rng.next(), rng.next(), rng.next()],
        up = rng.chance(0.5),
        w = clamp(Math.min(wide(s), deep(s)) * lerp(0.3, 0.36, k[0]), 9, 14),
        l = Math.min((deep(s) - 0.433 * w) / 1.5, (wide(s) - w / 2) / 1.732, 27),
        a = up ? Math.PI / 2 : -Math.PI / 2,
        dz = up
          ? (deep(s) - (l * 1.5 + w * 0.433)) / 2 + l * 0.5 + w * 0.433
          : (deep(s) - (l * 1.5 + w * 0.433)) / 2 + l,
        cx = (s.x0 + s.x1) / 2,
        cz = s.z0 + dz;
      const P = starPlan(cx, cz, w, l, a),
        end = rng.pick(['W', 'W', 'S', 'B']),
        R = rails(rng, b.int),
        h = w * 0.42;
      units(L, cx);
      D.T = [
        tower(D, rng, {
          plan: () => P,
          n: storeys(b, L),
          ...R,
          kind: (e) => (end !== 'B' && e.l < w * 1.02 && e.l > w * 0.98 && e.convex ? end : 'B'),
          side: rng.pick([c.wall, c.accent, c.base]),
          stripe: end === 'S' ? { w: w * 0.3, hex: rng.pick([c.accent, c.trim]) } : null,
          matW: rng.pick([M.WIN_HOTEL, M.CURTAIN_BLUE]),
          lob: 2.4,
          belt: rng.chance(0.4) ? { every: rng.i(7, 11), out: 0.3, hex: c.trim } : null,
          rb: { x0: cx - w * 0.5, x1: cx + w * 0.5, z0: cz - w * 0.5, z1: cz + w * 0.5 },
          fill: 0.8,
          cr: {
            k: rng.pick(['drum', 'step', 'drum']),
            h: lerp(6, 10, k[1]),
            b: { x0: cx - h, x1: cx + h, z0: cz - h, z1: cz + h },
          },
        }),
      ];
      return D;
    },
  ),
  make(
    'curve',
    '弧形板塔',
    { zones: Zn(0.9, 0.35), w: [44, 75], d: [30, 60], floors: [16, 42], int: [0.15, 1] },
    (b, rng) => {
      const D = base(b, rng, ['white', 'white', 'cool'], { podium: 0.5, minW: 40, strip: 0.5 }),
        { L, c } = D,
        s = site(L, 1.8),
        k = [rng.next(), rng.next(), rng.next(), rng.next()],
        W = Math.min(wide(s), lerp(38, 58, k[0])),
        t = clamp(deep(s) * 0.55, 10.5, 15.5),
        hollow = rng.chance(0.4),
        f = Math.min(deep(s) - t, W * lerp(0.1, 0.2, k[1])) * (hollow ? -1 : 1),
        q = place(s, W, deep(s), 0.5, 1),
        back = rng.chance(0.5),
        plan = (lod) => arcPlan(q, t, f, [12, 7, 4][lod]),
        g = Math.abs(f),
        rad = ((W * W) / 4 / g + g) / 2,
        mz = q.z1 - (hollow ? (g * (rad - t)) / rad : 0.6) - t / 2;
      units(L, (q.x0 + q.x1) / 2);
      const cx = (q.x0 + q.x1) / 2,
        hb = Math.min(t * 0.3, 4),
        R = rails(rng, b.int),
        bb = bbox(plan(0));
      D.T = [
        tower(D, rng, {
          plan,
          n: storeys(b, L),
          ...R,
          kind: (e) => (!e.smooth && !e.q.smooth ? 'S' : e.nz > 0 ? 'B' : back ? 'B' : 'W'),
          matW: M.WIN_DOUBLE,
          matS: rng.pick([M.WIN_SMALL, M.WIN_PUNCHED]),
          side: rng.pick([c.wall, c.accent, c.base]),
          stripe: { w: t * 0.28, hex: rng.pick([c.trim, c.accent]), at: 0.5 },
          belt: rng.chance(0.3) ? { every: rng.i(4, 8), out: 0.35, hex: c.trim } : null,
          rb: { x0: cx - W * 0.3, x1: cx + W * 0.3, z0: mz - t * 0.28, z1: mz + t * 0.28 },
          fill: 1,
          lob: 2.5,
          cr: {
            k: rng.pick(['hat', 'glass', 'arc', 'arc', 'pair']),
            h: lerp(4.6, 7, k[2]),
            b: { x0: cx - W * 0.17, x1: cx + W * 0.17, z0: mz - hb, z1: mz + hb },
          },
        }),
      ];
      D.T[0].fbb = { ...bb, z0: mz - t * 0.6, z1: mz + t * 0.6 };
      return D;
    },
  ),
  make(
    'twin',
    '双子塔天桥',
    { zones: Zn(0.9, 0.2, 0, 0.1), w: [54, 75], d: [30, 60], floors: [22, 50], int: [0.45, 1] },
    (b, rng) => {
      const D = base(b, rng, ['white', 'cool', 'white'], { podium: 0.75, minW: 50, strip: 0.5, pf: [2, 3] }),
        { L, c } = D,
        s = site(L, 1.4),
        k = [rng.next(), rng.next(), rng.next(), rng.next()],
        gap = lerp(8, 12, k[0]),
        w = Math.min((wide(s) - gap) / 2, 25),
        d = Math.min(deep(s), lerp(20, 30, k[1])),
        cx = (s.x0 + s.x1) / 2,
        sh = Math.min(deep(s) - d, 7) * (k[2] < 0.5 ? 1 : 0),
        z = lerp(s.z0, s.z1 - d - sh, 0.5),
        lo = rng.pick([0, 1]),
        deck = rng.chance(0.35),
        n = storeys(b, L),
        n2 = deck ? n : n - rng.i(3, Math.max(4, Math.round(n * 0.22))),
        R = rails(rng, b.int),
        hex = rng.pick([c.trim, c.accent]),
        cr = deck ? null : rng.pick(['frame', 'glass', 'screen']),
        y0 = L.ph,
        two = rng.chance(0.45),
        at0 = rng.f(0.55, 0.72);
      units(L, cx);
      const Q = [
          { x0: cx - gap / 2 - w, x1: cx - gap / 2, z0: z, z1: z + d },
          { x0: cx + gap / 2, x1: cx + gap / 2 + w, z0: z + sh, z1: z + sh + d },
        ],
        N = lo ? [n2, n] : [n, n2],
        cols = rng.chance(0.6) ? { at: 'corner', w: 0.9, out: 0.2, hex } : null,
        S = rng.pick([M.WIN_HOTEL, M.WIN_PUNCHED]);
      D.T = Q.map((q, i) =>
        tower(D, rng, {
          q,
          n: N[i],
          ...R,
          kind: (e) => ((i ? e.nx < -0.9 : e.nx > 0.9) ? 'W' : 'B'),
          matW: S,
          side: c.wall,
          cols,
          cr: cr
            ? { k: cr, h: lerp(4, 6.5, k[3]), b: machine(q, 0.6, 0.6) }
            : { k: 'hat', h: 5, b: machine(q, 0.6, 0.6) },
        }),
      );
      if (deck)
        for (const T of D.T) {
          T.cr = null;
          T.edge = 'curb';
        }
      const z0 = Math.max(Q[0].z0, Q[1].z0) + 2,
        z1 = Math.min(Q[0].z1, Q[1].z1) - 2,
        zc = (z0 + z1) / 2,
        bw = Math.min(5.5, z1 - z0),
        xa = Q[0].x1,
        xb = Q[1].x0;
      D.extra = (mb, lod, r) => {
        const m = Math.min(...N),
          hs = two ? [Math.round(m * 0.35), Math.round(m * 0.72)] : [Math.round(m * at0)];
        for (const f of hs) {
          const y = y0 + f * FH,
            a = zc - bw / 2,
            e = zc + bw / 2;
          mb.facade(xa, e, xb, e, y, y + FH + 0.6, M.CURTAIN_BLUE, 2.4, FH + 0.6, c.glass);
          mb.facade(xb, a, xa, a, y, y + FH + 0.6, M.CURTAIN_BLUE, 2.4, FH + 0.6, c.glass);
          if (lod > 1) {
            mb.use(c.trim, M.PLAIN).box(xa, y, a, xb, y + FH + 0.6, e, 'yY');
            continue;
          }
          for (const [u, v] of [
            [y - 0.7, y],
            [y + FH + 0.6, y + FH + 1],
          ])
            mb.use(c.trim, M.METAL_PANEL).box(xa, u, a - 0.3, xb, v, e + 0.3, 'yYzZ');
          mb.use(LIT, M.EMISSIVE, 60).box(xa + 0.6, y - 0.73, zc - 0.5, xb - 0.6, y - 0.73, zc + 0.5, 'y');
          if (!lod) {
            mb.use(c.trim, M.PLAIN);
            for (const zz of [e + 0.18, a - 0.18]) {
              beam(mb, [xa, y, zz], [(xa + xb) / 2, y + FH + 0.6, zz], 0.22);
              beam(mb, [(xa + xb) / 2, y + FH + 0.6, zz], [xb, y, zz], 0.22);
            }
          }
        }
        if (deck) {
          const y = y0 + n * FH + 3.4,
            q = grow(
              bbox([
                [Q[0].x0, Q[0].z0],
                [Q[1].x1, Q[1].z1],
                [Q[0].x0, Q[0].z1],
                [Q[1].x1, Q[1].z0],
              ]),
              0.5,
            ),
            P = roundedCorner(q, Math.min(9, deep(q) * 0.4), ['fl', 'fr', 'br', 'bl'], lod ? 2 : 5);
          for (const p of Q) {
            const g = grow(p, -3);
            mb.facadeBox(g.x0, g.z0, g.x1, g.z1, y - 3.4, y, M.CURTAIN_BLUE, 3, 3.4, c.glass);
          }
          mb.use(c.trim, M.METAL_PANEL).prism(P, y, y + 1.3, { bottom: true, topHex: 0x9dcf76, topMat: M.GRASS });
          if (lod < 2) {
            parapet(mb, P, y + 1.3, { kind: 'rail', rail: 'glass', h: 1, hex: c.trim, surface: false }, lod);
            mb.use(0x7cc4e8, M.WATER_STILL).box(cx - gap, y + 1.36, zc - 1.6, cx + gap, y + 1.36, zc + 1.6, 'Y');
            if (!lod)
              strip(
                mb.use(0xdde2e5, M.STONE),
                outline({ x0: cx - gap, x1: cx + gap, z0: zc - 1.6, z1: zc + 1.6 }),
                0.5,
                y + 1.3,
                y + 1.5,
                { closed: true },
              );
            const e = grow(q, -3);
            for (let i = 0; i < 9; i++)
              prop(
                mb,
                r.pick(['tree_round_s', 'tree_palm', 'tree_round_s']),
                lerp(e.x0 + 2, e.x1 - 2, (i + 0.5) / 9),
                y + 1.25,
                i % 2 ? e.z0 + 1 : e.z1 - 1,
                i,
                0.75,
                i,
              );
            mb.use(LIT, M.EMISSIVE, 70);
            sweep(
              mb,
              P,
              [
                [0.08, 0.35],
                [0.08, 0.1],
              ]
                .reverse()
                .map(([o, v]) => [o, v]),
              { closed: true, y },
            );
          }
        }
      };
      return D;
    },
  ),
  make(
    'slab',
    '板式塔楼',
    { zones: Zn(1, 0.35, 0.1), w: [38, 75], d: [30, 60], floors: [14, 32], int: [0.05, 0.85] },
    (b, rng) => {
      const D = base(b, rng, ['white', 'warm', 'white', 'cool'], { podium: 0.45, minW: 32, loop: 0.3 }),
        { L, c } = D,
        s = site(L, 1.4),
        k = [rng.next(), rng.next(), rng.next(), rng.next()],
        W = Math.min(wide(s), lerp(34, 56, k[0])),
        d = clamp(deep(s) * 0.62, 11, 16),
        q0 = place(s, W, d, 0.5, 0.72),
        split = rng.f(0.4, 0.62),
        jog = Math.min(2.6, deep(s) - d) * 0.8,
        n = storeys(b, L),
        n2 = Math.max(6, n - rng.i(2, 7)),
        flip = rng.chance(0.5),
        x = lerp(q0.x0, q0.x1, split),
        g = 4.4,
        R = rails(rng, b.int, b.int < 0.4 ? 'wall' : 'glass'),
        core = rng.pick([c.accent, c.wall, c.trim, c.base]),
        side = rng.pick([c.wall, c.accent, c.wall]),
        sw = rng.f(1.6, 3),
        up = rng.f(4, 8),
        ck = rng.pick([
          ['step', 'pair'],
          ['pair', 'pair'],
          ['arc', 'arc'],
          ['hat', 'step'],
        ]);
      units(L, x);
      const Q = [
          { ...q0, x1: x - g / 2, z0: q0.z0 - (flip ? jog : 0), z1: q0.z1 - (flip ? jog : 0) },
          { ...q0, x0: x + g / 2 },
        ],
        N = flip ? [n2, n] : [n, n2],
        back = rng.chance(0.65);
      D.T = Q.map((q, i) =>
        tower(D, rng, {
          q,
          n: N[i],
          ...R,
          kind: (e) =>
            e.nz > 0.9 ? 'B' : e.nz < -0.9 ? (back ? 'W' : 'B') : (i ? e.nx < -0.9 : e.nx > 0.9) ? 'W' : 'S',
          matW: back ? M.GALLERY : M.WIN_DOUBLE,
          matS: M.WIN_SMALL,
          side,
          stripe: { w: sw, at: i ? 0.4 : 0.6, hex: rng.pick([c.accent, c.trim]) },
          bandHex: undefined,
          edge: 'coping',
          cr: { k: i ? ck[0] : ck[1], h: 4.8, b: machine(q, 0.34, 0.5) },
        }),
      );
      const zz = [q0.z0 + 1.2 - (flip ? jog : 0) * 0.4, q0.z1 - 2.4 - jog],
        X = [x - g / 2, x + g / 2],
        tp = L.ph + Math.max(...N) * FH + up,
        y0 = L.pod ? L.ph : 0;
      D.extra = (mb, lod) => {
        const f0 = lod > 1 && !L.pod ? -b.drop : y0;
        mb.use(core, M.TILE_SMALL).box(X[0], f0, zz[0], X[1], tp, zz[1], 'xXYzZ');
        if (lod > 1) return;
        const nn = Math.round((tp - 6 - L.ph) / FH);
        mb.facade(
          X[0] + 0.9,
          zz[1] + 0.12,
          X[1] - 0.9,
          zz[1] + 0.12,
          L.ph,
          L.ph + nn * FH,
          M.CURTAIN_BLUE,
          1.6,
          FH,
          c.glass,
        );
        if (!lod)
          mb.use(c.trim, M.PLAIN)
            .box(X[0] + 0.7, L.ph, zz[1], X[0] + 0.9, L.ph + nn * FH, zz[1] + 0.3, 'xXYZ')
            .box(X[1] - 0.9, L.ph, zz[1], X[1] - 0.7, L.ph + nn * FH, zz[1] + 0.3, 'xXYZ');
        mb.use(LIT, M.EMISSIVE, 60).box(X[0] + 0.6, tp - 1.9, zz[1], X[1] - 0.6, tp - 1.2, zz[1] + 0.14, 'xXyYZ');
      };
      return D;
    },
  ),
  make(
    'terraced',
    '退台塔',
    { zones: Zn(0.9, 0.35, 0.05), w: [36, 75], d: [32, 60], floors: [16, 44], int: [0.1, 1] },
    (b, rng) => {
      const D = base(b, rng, ['white', 'warm', 'white'], { podium: 0.7, minW: 30 }),
        { L, c } = D,
        s = site(L),
        k = [rng.next(), rng.next(), rng.next()],
        q = place(s, lerp(28, 42, k[0]), lerp(24, 38, k[1]), rng.f(0.2, 0.8), 0.6),
        n = storeys(b, L),
        m = wide(q) > 27 && deep(q) > 24 ? rng.i(2, 3) : 1,
        st = [],
        lean = rng.pick([-1, 1]),
        R = rails(rng, b.int, rng.pick(['glass', 'split'])),
        first = lerp(0.5, 0.72, k[2]),
        cr = rng.pick(['hat', 'step', 'frame', 'arc', 'fins']);
      let g = q,
        y = L.ph,
        left = n;
      units(L, (q.x0 + q.x1) / 2);
      D.stack = true;
      for (let i = 0; i <= m; i++) {
        const last = i === m,
          f = last ? left : Math.max(3, i ? rng.i(3, 6) : Math.round(n * first));
        if (!last && left - f < 3) {
          continue;
        }
        const a = rng.f(3, 5),
          T = tower(D, rng, {
            q: g,
            y0: y,
            n: f,
            over: !i && !L.pod,
            ...R,
            deck: 0xdcc09a,
            edge: 'rail',
            cols: i || rng.chance(0.4) ? null : { at: 'corner', w: 0.9, out: 0.2, hex: c.trim, up: 1.2 },
          });
        const nx = {
            x0: g.x0 + (lean < 0 ? a : 1.3),
            x1: g.x1 - (lean > 0 ? a : 1.3),
            z0: g.z0 + 1.2,
            z1: g.z1 - rng.f(2.6, 3.8),
          },
          o = g,
          sd = rng.uint();
        if (!last) T.terrace = (mb, lod, yy) => terrace(mb, o, nx, yy, new Rng(sd), lod, c);
        else T.cr = { k: cr, h: 5.5, b: machine(g, 0.55, 0.5) };
        D.T.push(T);
        y += f * FH;
        left -= f;
        g = nx;
      }
      return D;
    },
  ),
  make(
    'round',
    '圆塔',
    { zones: Zn(0.7, 0.3, 0, 0.1), w: [34, 62], d: [34, 60], floors: [20, 48], int: [0.35, 1] },
    (b, rng) => {
      const D = base(b, rng, ['white', 'cool', 'white'], { podium: 0.65, minW: 28 }),
        { L, c } = D,
        s = site(L),
        k = [rng.next(), rng.next(), rng.next()],
        w = Math.min(lerp(25, 36, k[0]), deep(s) * 1.25),
        q = place(s, w, Math.min(w * lerp(0.8, 1, k[1]), deep(s)), 0.5, 0.6),
        e = rng.pick([2, 2, 2.6, 3.2]),
        plan = (lod) => ovalPlan(q, [20, 12, 8][lod], e),
        i = Math.min(wide(q), deep(q)) * (e > 2.5 ? 0.1 : 0.16),
        R = rails(rng, b.int, rng.pick(['glass', 'glass', 'milk'])),
        be = rng.i(3, 10);
      if (R.rail === 'split') R.pat = pats[rng.i(1, 2)];
      units(L, (q.x0 + q.x1) / 2);
      D.T = [
        tower(D, rng, {
          plan,
          n: storeys(b, L),
          ...R,
          part: 1,
          belt: rng.chance(0.6) ? { every: be, out: 0.3, h: 0.8, hex: rng.pick([c.trim, c.accent, c.trim]) } : null,
          rb: grow(q, -i),
          fill: 0.88,
          lob: 2.6,
          cr: {
            k: rng.pick(['drum', 'glass', 'heli', 'drum', 'screen']),
            h: lerp(5, 8.5, k[2]),
            b: machine(grow(q, -i), 0.85, 0.85, 0.5, 0.5),
          },
        }),
      ];
      return D;
    },
  ),
  make(
    'pencil',
    '铅笔塔',
    { zones: Zn(0.8, 1, 0.2, 0.03), w: [19, 46], d: [20, 60], floors: [14, 32], int: [0.05, 1] },
    (b, rng) => {
      const D = base(b, rng, ['white', 'warm', 'cool', 'brick'], { podium: 0.4, minW: 16, loop: 0.25, pf: [1, 2] }),
        { L, c } = D,
        s = site(L, 1),
        k = [rng.next(), rng.next(), rng.next()],
        q = place(s, lerp(15, 23, k[0]), lerp(16, 25, k[1]), rng.pick([0.15, 0.5, 0.85]), 0.7),
        sd = rng.pick(['S', 'W', 'S']),
        R = rails(rng, b.int, b.int < 0.4 ? 'wall' : 'glass'),
        round = rng.chance(0.35),
        plan = round ? (lod) => roundedCorner(q, 4.2, ['fl', 'fr'], [4, 2, 1][lod]) : null,
        wing = !round && rng.chance(0.5);
      units(L, (q.x0 + q.x1) / 2);
      D.T = [
        tower(D, rng, {
          q,
          ...(plan && { plan }),
          rect: !plan,
          n: storeys(b, L),
          ...R,
          part: 2,
          kind: (e) => (e.nz > 0.05 && (round || e.nz > 0.9) ? 'B' : e.nz < -0.9 ? 'B' : sd),
          matW: rng.pick([M.WIN_PUNCHED, M.WIN_HOTEL]),
          side: rng.pick([c.wall, c.wall, c.accent]),
          stripe: { w: rng.f(1.4, 3.2), at: rng.f(0.3, 0.7), hex: rng.pick([c.accent, c.trim, c.base]) },
          cols: round
            ? null
            : { at: 'bay', every: 2, w: 0.8, out: 0.25, hex: rng.pick([c.trim, c.accent, c.wall]), up: 1.3 },
          cr: {
            k: rng.pick(['step', 'hat', 'frame', 'pair', 'fins', 'arc']),
            h: lerp(4.4, 6.5, k[2]),
            b: machine(q, 0.55, 0.45),
          },
        }),
      ];
      if (wing) {
        const x = rng.pick([0, 1]) ? q.x1 : q.x0 - 0.7,
          h = rng.f(3, 7),
          T = D.T[0],
          hx = rng.pick([c.accent, c.trim, c.base]);
        T.kind = ((f) => (e) => ((x === q.x1 ? e.nx > 0.9 : e.nx < -0.9) ? 'N' : f(e)))(T.kind);
        T.cols = T.cols && { ...T.cols, at: 'bay' };
        D.extra = (mb, lod) =>
          mb
            .use(hx, M.TILE_SMALL)
            .box(
              x,
              L.pod ? L.ph : lod > 1 ? -b.drop : 0,
              q.z0 - 0.5,
              x + 0.7,
              T.y0 + T.n * FH + h,
              L.pod ? Math.min(q.z1 + 0.9, L.q.z1 - 0.5) : q.z1 + 0.9,
              'xXYzZ',
            );
      }
      return D;
    },
  ),
  make(
    'grid',
    '白格框架塔',
    { zones: Zn(0.9, 0.3, 0.05, 0.15), w: [34, 72], d: [30, 60], floors: [16, 46], int: [0.15, 1] },
    (b, rng) => {
      const D = base(b, rng, ['white', 'white', 'white', 'warm'], { podium: 0.55, minW: 28 }),
        { L, c } = D,
        s = site(L),
        k = [rng.next(), rng.next(), rng.next(), rng.next()],
        q = place(s, lerp(26, 42, k[0]), lerp(22, 34, k[1]), rng.f(0.2, 0.8), 0.6),
        every = rng.pick([2, 3, 3, 4]),
        hex = rng.pick([c.trim, c.wall, c.accent, c.trim]),
        n0 = storeys(b, L),
        n = Math.round(n0 / every) * every,
        sd = rng.chance(0.3);
      units(L, (q.x0 + q.x1) / 2);
      D.T = [
        tower(D, rng, {
          q,
          n,
          rail: rng.pick(['split', 'glass', 'split']),
          pat: rng.pick([pats[2], pats[5], pats[1]]),
          dep: 1.9,
          bay: 3.1,
          kind: (e) => (sd && Math.abs(e.nx) > 0.9 ? 'W' : 'B'),
          matW: M.WIN_HOTEL,
          side: c.wall,
          cols: { at: 'both', every: 2, w: 1.15, out: 0.55, hex, up: 0 },
          belt: { every, out: 0.42, h: 0.95, hex },
          edge: 'coping',
          cr: { k: rng.pick(['frame', 'pair', 'screen', 'fins']), h: every === 2 ? 6.4 : 5, b: machine(q, 0.6, 0.5) },
        }),
      ];
      D.T[0].cols.up = D.T[0].cr.k === 'screen' ? 0.35 : 1.4;
      return D;
    },
  ),
  make(
    'stack',
    '错位叠塔',
    { zones: Zn(0.7, 0.35, 0, 0.1), w: [36, 66], d: [34, 60], floors: [18, 46], int: [0.45, 1] },
    (b, rng) => {
      const D = base(b, rng, ['white', 'cool', 'warm'], { podium: 0.55, minW: 31 }),
        { L, c } = D,
        s = site(L, 1),
        k = [rng.next(), rng.next()],
        q = place(s, lerp(29, 40, k[0]), lerp(26, 38, k[1]), 0.5, 0.5),
        n = storeys(b, L),
        m = clamp(Math.round(n / rng.i(6, 11)), 2, 5),
        sh = [Math.min(3.4, wide(q) * 0.11), Math.min(3.2, deep(q) * 0.11)],
        R = rails(rng, b.int),
        al = rng.chance(0.5),
        hexs = [c.wall, rng.pick([c.accent, c.base, c.wall])];
      units(L, (q.x0 + q.x1) / 2);
      D.stack = true;
      let y = L.ph,
        left = n,
        px = rng.pick([0, 1]),
        pz = rng.pick([0, 1]);
      const ne = [];
      for (let i = 0; i < m; i++) {
        const f = i === m - 1 ? left : Math.max(3, Math.round(left / (m - i)) - 1 + rng.i(-1, 1)),
          g = {
            x0: q.x0 + (px ? sh[0] : 0),
            x1: q.x1 - (px ? 0 : sh[0]),
            z0: q.z0 + (pz ? sh[1] : 0),
            z1: q.z1 - (pz ? 0 : sh[1]),
          },
          cc = al ? { ...c, wall: hexs[i % 2], slab: i % 2 ? mixHex(hexs[1], 0xf6f5f0, 0.35) : c.slab } : c,
          T = tower(D, rng, {
            q: g,
            y0: y,
            n: f,
            over: i > 0 || !L.pod,
            ...R,
            c: cc,
            edge: 'rail',
            deck: 0xdcc09a,
            cols: null,
            cr:
              i === m - 1
                ? { k: rng.pick(['frame', 'hat', 'glass', 'fins', 'pair']), h: 5.5, b: machine(g, 0.55, 0.5) }
                : null,
          });
        D.T.push(T);
        y += f * FH;
        left -= f + 1;
        if (i < m - 1) {
          ne.push([y, grow({ x0: q.x0 + sh[0], x1: q.x1 - sh[0], z0: q.z0 + sh[1], z1: q.z1 - sh[1] }, -1.6)]);
          y += FH + 0.3;
          if (rng.chance(0.5)) px = 1 - px;
          else pz = 1 - pz;
          if (rng.chance(0.3)) {
            px = 1 - px;
          }
        }
        if (left < 3) {
          T.cr ||= { k: 'hat', h: 5, b: machine(g, 0.55, 0.5) };
          break;
        }
      }
      if (!D.T[D.T.length - 1].cr) {
        const T = D.T[D.T.length - 1];
        T.cr = { k: 'hat', h: 5, b: machine(T.q, 0.55, 0.5) };
      }
      while (ne.length >= D.T.length) ne.pop();
      ne.forEach((_, i) => {
        D.T[i].lift = FH + 0.3;
      });
      D.extra = (mb, lod) => {
        if (lod < 2)
          for (const [yy, g] of ne)
            mb.facadeBox(g.x0, g.z0, g.x1, g.z1, yy, yy + FH + (lod ? 0.3 : 0), M.CURTAIN_BLUE, 3, FH, c.glass);
      };
      return D;
    },
  ),
  make(
    'sail',
    '帆形塔',
    { zones: Zn(0.6, 0.5, 0, 0.1), w: [36, 70], d: [30, 58], floors: [22, 50], int: [0.5, 1] },
    (b, rng) => {
      const D = base(b, rng, ['white', 'white', 'cool'], { podium: 0.5, minW: 31 }),
        { L, c } = D,
        s = site(L, 2),
        k = [rng.next(), rng.next(), rng.next(), rng.next()],
        q0 = place(s, lerp(27, 38, k[0]), lerp(20, 28, k[1]), 0.5, 0.7),
        bulge = Math.min(4.5, deep(q0) * 0.18),
        n = storeys(b, L),
        hi = rng.pick([0, 1]),
        R = rails(rng, b.int, 'glass'),
        hex = rng.pick([c.trim, c.trim, c.accent]),
        y1 = L.ph + n * FH,
        H = [lerp(10, 18, k[2]), lerp(2.2, 6, k[3])],
        q = { ...q0 },
        plan = (lod) => {
          const m = [8, 5, 3][lod],
            P = [];
          for (let i = 0; i <= m; i++) {
            const t = i / m;
            P.push([lerp(q.x0, q.x1, t), q.z1 - bulge + bulge * 4 * t * (1 - t)]);
          }
          return outline([...P, [q.x1, q.z0], [q.x0, q.z0]]);
        };
      units(L, (q.x0 + q.x1) / 2);
      D.T = [
        tower(D, rng, {
          plan,
          n,
          ...R,
          kind: (e) => (Math.abs(e.nx) > 0.9 ? 'N' : 'B'),
          rb: { x0: q.x0 + 1.4, x1: q.x1 - 1.4, z0: q.z0, z1: q.z1 - bulge },
          lob: 2.4,
          cr: { k: rng.pick(['step', 'pair', 'arc']), h: 4.8, b: machine(grow(q, -1), 0.5, 0.45, 0.5, 0.3) },
        }),
      ];
      const y0 = L.pod ? L.ph : 0,
        th = 0.8,
        zf = q.z1 - bulge + 1,
        zb = L.q.z0 <= q.z0 - 0.3 ? Math.max(q.z0 - 0.7, L.q.z0) : q.z0 + 0.02;
      D.fbox = [hi ? q.x1 + th / 2 : q.x0 - th / 2, lerp(zf, zb, 0.68), th, (zf - zb) * 0.64, y1, y1 + H[0] * 0.9];
      D.extra = (mb, lod) => {
        for (const i of [0, 1]) {
          const h = H[i ^ hi],
            f0 = lod > 1 && !L.pod ? -b.drop : y0,
            m = [9, 4, 2][lod],
            P = [
              [zb, f0],
              [zf, f0],
            ],
            x0 = i ? q.x1 : q.x0 - th;
          for (let j = 0; j <= m; j++) {
            const t = j / m;
            P.push([lerp(zf, zb, t), y1 + 1.4 + (h - 1.4) * Math.sin((t * Math.PI) / 2)]);
          }
          mb.use(hex, M.PLASTER);
          plate(mb, x0, x0 + th, P);
          if (lod > 1) continue;
          mb.use(LIT, M.EMISSIVE, 60).box(x0 + th * 0.3, y0 + 3, zf, x0 + th * 0.7, y1, zf + 0.12, 'xXyYZ');
          if (!lod) {
            mb.use(mixHex(hex, c.accent, 0.35), M.TILE_SMALL);
            const X = i ? x0 + th : x0 - 0.1;
            for (let j = 0; j < 3; j++) {
              const z = lerp(zb, zf, 0.2 + j * 0.12);
              mb.box(X, y0 + 4, z, X + 0.1, y1 - 2 - j * 7, z + 0.5, i ? 'XyYzZ' : 'xyYzZ');
            }
          }
        }
      };
      return D;
    },
  ),
  make(
    'brick',
    '红砖尖顶塔',
    { zones: Zn(0.8, 0.2, 0.05), w: [34, 66], d: [30, 60], floors: [14, 34], int: [0.05, 0.8] },
    (b, rng) => {
      const D = base(b, rng, ['brick', 'brick', 'warm'], { podium: 0.6, minW: 27, loop: 0.35 }),
        { L, c } = D,
        s = site(L),
        k = [rng.next(), rng.next(), rng.next()],
        q = place(s, lerp(24, 36, k[0]), lerp(20, 30, k[1]), rng.f(0.2, 0.8), 0.6),
        ch = lerp(2.6, 4.5, k[2]),
        bev = rng.chance(0.6),
        plan = bev ? () => chamferedCorner(q, ch, ['fl', 'fr', 'br', 'bl']) : null,
        two = rng.chance(0.6),
        cr = rng.pick(['hip', 'hip', 'step', 'arc']),
        cu = rng.pick([0x8fbfae, 0x7fae9f, 0x9a7a6c, 0x6f86a8]);
      c.slab = mixHex(c.wall, 0xf6f0e4, two ? 0.75 : 0.2);
      units(L, (q.x0 + q.x1) / 2);
      D.T = [
        tower(D, rng, {
          q,
          ...(plan && { plan }),
          rect: !plan,
          n: storeys(b, L),
          rail: rng.pick(['wall', 'wall', 'split']),
          pat: pats[0],
          railHex: two ? () => mixHex(c.wall, 0xf6f0e4, 0.8) : undefined,
          kind: (e) => (Math.abs(e.nx) > 0.2 && Math.abs(e.nz) > 0.2 ? 'W' : Math.abs(e.nx) > 0.9 && !bev ? 'S' : 'B'),
          matW: M.WIN_HOTEL,
          matS: M.WIN_SMALL,
          side: c.wall,
          stripe: bev ? null : { w: 3, at: 0.5, hex: mixHex(c.wall, 0xf6f0e4, 0.7) },
          cols: { at: 'bay', every: rng.i(2, 3), w: 0.9, out: 0.22, hex: c.wall, up: 1.5 },
          belt: { every: rng.i(5, 9), out: 0.36, h: 0.8, hex: mixHex(c.wall, 0xf6f0e4, 0.85) },
          edge: 'cornice',
          rb: plan ? grow(q, -ch * 0.7) : undefined,
          fill: 0.97,
          cr: {
            k: cr,
            h: lerp(8, 12, k[0]),
            hex: cu,
            b: machine(grow(q, bev ? -1.5 : 0), 0.62, 0.62, 0.5, 0.5),
            edge: 'coping',
          },
        }),
      ];
      if (!D.T[0].rb) D.T[0].rb = grow(q, -0.3);
      return D;
    },
  ),
  make(
    'wave',
    '波浪阳台塔',
    { zones: Zn(0.6, 0.45, 0, 0.08), w: [36, 66], d: [34, 60], floors: [18, 46], int: [0.5, 1] },
    (b, rng) => {
      const D = base(b, rng, ['white'], { podium: 0.6, minW: 31 }),
        { L, c } = D,
        s = site(L, 3),
        k = [rng.next(), rng.next(), rng.next()],
        q = place(s, lerp(26, 35, k[0]), lerp(23, 31, k[1]), 0.5, 0.5),
        wv = [rng.i(2, 3), rng.f(0.16, 0.34) * rng.sign(), rng.f(0, 6), rng.i(3, 5), rng.f(-0.12, 0.12)];
      units(L, (q.x0 + q.x1) / 2);
      D.T = [
        tower(D, rng, {
          plan: (lod) => ovalPlan(lod ? grow(q, -0.85) : q, [24, 12, 8][lod], 4),
          n: storeys(b, L),
          rail: 'glass',
          wave: wv,
          dep: 3.1,
          bay: 3,
          part: 1,
          rb: grow(q, -2),
          lob: 3,
          fill: 0.97,
          cr: {
            k: rng.pick(['glass', 'hat', 'drum']),
            h: lerp(5, 7, k[2]),
            b: machine(grow(q, -1), 0.6, 0.6, 0.5, 0.5),
          },
        }),
      ];
      return D;
    },
  ),
];
archetypes.forEach(fitFar); // far boxes follow the mesh of lod 2
