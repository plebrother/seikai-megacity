// Junctions, bends and corners: everything between the trims of a node, rebuilt from the baked arms with core/junction.js.
import { ROADS as R, NODE_CTRL as K, LAYER } from '../../core/constants.js';
import { M } from '../../core/matids.js';
import { triangulate, inPoly } from '../../core/geo.js';
import { junctionLayout, onArm } from '../../core/junction.js';
import { lineOffsets } from '../../core/lanes.js';
import {
  Paint,
  WHITE,
  TACT,
  KERB,
  frameOf,
  band,
  face,
  capAt,
  part,
  at,
  flat,
  ccw,
  clip,
  minus,
  area2,
  lerp,
  mix,
  foot,
  look,
} from './roads.kit.js';
import { section, profile, turned, gutterOf, guideOf } from './roads.section.js';
import { centreStyle } from './roads.paint.js';
import { sideWall, plaza } from './roads.special.js';

const { min, max, abs, hypot, ceil, cos, sin, PI } = Math,
  Y = LAYER.SIDEWALK,
  LOW = 0.042; // lowered kerb: more than 12 mm above the stripes of a crossing
/** Polygon with one height per corner, facing up. False (and nothing drawn) when it is not simple. */
function surface(mb, P, H) {
  if (P.length < 3) return false;
  const T = triangulate(P),
    A = abs(area2(P));
  let s = 0;
  for (const [a, b, c] of T) s += abs(area2([P[a], P[b], P[c]]));
  if (abs(s - A) > 0.02 + A * 1e-3) return false;
  const b0 = mb.nv,
    up = area2(P) > 0;
  P.forEach((p, i) => mb.v(p[0], typeof H === 'number' ? H : H[i], p[1], 0, 1, 0, p[0], p[1]));
  for (const [a, b, c] of T) mb.i3(b0 + a, b0 + (up ? c : b), b0 + (up ? b : c));
  return true;
}
const near = (p, q) => hypot(p[0] - q[0], p[1] - q[1]) < 0.003,
  tidy = (P) => P.filter((p, i) => !near(p, P[(i + P.length - 1) % P.length]) || P.length < 4);

/** Junction geometry of a node on a level of detail, or null when nothing lies between its arms. */
export function layoutOf(n, lod) {
  const c = (n.lay ||= []);
  if (c[lod] === undefined)
    c[lod] = n.arms.some((a) => a.t > 0)
      ? junctionLayout(n, n.arms, { tol: lod === 0 ? 0.035 : lod === 1 ? 0.12 : 0.5 })
      : null;
  return c[lod];
}
/** Height of the road at a point of the outline: the end lines of the arms may lie a little higher or lower than the node. */
export const outlineY = (n, L) => (p) => {
  for (const a of L.arms)
    if (
      abs((p[0] - n.x) * a.dx + (p[1] - n.z) * a.dz - a.t) < 0.02 &&
      abs((p[1] - n.z) * a.dx - (p[0] - n.x) * a.dz) < a.WL + a.WR
    )
      return n.arms[a.i].yt;
  return n.y;
};

/** n: checked node record of roads.js, its arms carry e (edge or null) and yt (height of the road at the trim). */
export function drawNode(t, n, lod, out) {
  const mb = out.mesh('ground'),
    src = n.arms;
  for (const g of n.gore) gore(mb, g, n, lod);
  if (src.length === 1 && !(src[0].t > 0)) {
    const { e, end, F } = src[0];
    if (F && e.st === 'G' && lod < 2) {
      const w = e.w / 2 - (e.cls === R.STAIR ? sideWall(e.w / 2) : 0);
      mb.use(0xcbd3da, M.CONCRETE);
      capAt(mb, end ? F.S[F.S.length - 1] : F.S[0], w, -w, -0.8, 0, end ? 1 : -1);
    }
    return;
  }
  const L = layoutOf(n, lod);
  if (!L || L.poly.length < 3) return;
  const top = L.arms.reduce((p, a) => (a.cls < p.cls ? a : p)),
    C = look(t, n.x, n.z, top.cls, n.id),
    y0 = n.y,
    S = (a) => src[a.i];
  const ground = src.every((a) => a.st === 'G'),
    mall = src.filter((a) => a.cls === R.PEDESTRIAN),
    feet =
      src.every((a) => foot(a.cls)) ||
      (mall.length > 1 &&
        src.every((a) => foot(a.cls) || a.cls === R.LANE || a.cls === R.ALLEY || a.cls === R.SERVICE)), // a shopping street keeps its stones where alleys join
    stone = !feet
      ? null
      : mall.length
        ? plaza(mall.find((a) => a.e)?.e || { id: n.id, cls: R.PEDESTRIAN, nm: '' }, C)
        : [C.walk, M.PAVING, C.pat],
    black = () => (feet ? mb.use(...stone) : mb.use(C.road, M.ASPHALT));
  if (L.bend) {
    bendRoad(mb, n, L, src, C, lod, ground);
    return;
  }
  for (const a of L.arms) {
    a.O = L.O;
    a.F = frameOf(
      [
        [0, y0],
        [a.g, y0],
        [a.t, S(a).yt],
      ].map(([s, y]) => {
        const p = onArm(L.O, a, s, 0);
        return [p[0], y, p[1]];
      }),
      [0, 1, 2].map(() => [a.dz, -a.dx, 1]),
      2 * a.hw,
    );
    a.P = new Paint(mb, a.F, lod, { road: C.road, wear: C.wear });
    a.pf = profile({ cls: a.cls, w: 2 * a.hw, swL: a.swL, swR: a.swR, med: a.med, st: S(a).st }, lod);
    a.G = [gutterOf(a.cls, a.swL, S(a).st), gutterOf(a.cls, a.swR, S(a).st)];
  }
  // carriageway: one flat middle piece, straight approaches that may slope a little (paint only where it follows the same planes)
  const end = outlineY(n, L),
    warp = src.some((a) => abs(a.yt - y0) > 0.006);
  let paint = true;
  if (lod === 0 || (lod === 1 && warp)) {
    const ring = (k) => tidy(L.corners.flatMap((q) => q.path(-k * q.a.G[1], -k * q.b.G[0])));
    const fill = (k) => {
        black();
        const M_ = feet ? null : mouths(L, k);
        if (M_ && surface(mb, tidy(M_.road), y0)) {
          for (const [a, P] of M_.mouth) {
            mb.use(...paving(S(a), C));
            surface(mb, tidy(P), y0) || flat(mb, tidy(P), y0);
          }
          return true;
        }
        return surface(mb, ring(k), y0);
      },
      gut = lod === 0 && fits(L, ring) && fill(1),
      solid = gut || fill(0);
    if (!solid) {
      paint = !warp;
      surface(mb, L.poly, L.poly.map(end)) || flat(mb, L.poly, y0);
    } else
      for (const a of L.arms) {
        if (a.t - a.g < 0.01) continue;
        const A = part(a.F, a.g, a.t),
          f = foot(a.cls);
        if (gut) section(mb, A, a.pf, a.pf, C, 0, { flush: true, walk: false, cls: feet || !f ? a.cls : R.PEDESTRIAN });
        else {
          black();
          if (f && !feet) mb.use(...paving(S(a), C));
          band(mb, A, a.hw, -a.hw);
        }
      }
    if (gut) {
      mb.use(C.gutter, M.CONCRETE);
      for (const q of L.corners)
        if (q.a.G[1] + q.b.G[0] > 0) ladder(mb, q.path(0, 0), q.path(-q.a.G[1], -q.b.G[0]), y0, y0);
    }
  } else {
    black();
    surface(mb, L.poly, L.poly.map(end)) || flat(mb, L.poly, y0);
  }
  if (lod === 2) {
    mb.use(C.walk, M.PAVING, C.pat);
    for (const w of L.walks)
      surface(
        mb,
        w,
        w.map((p) => end(p) + Y),
      );
    return;
  }
  for (const q of L.corners) corner(mb, L, q, C, lod, y0, S, ground);
  for (const p of q3(L.islands, L.ring)) island(mb, p, y0, C, lod);
  if (L.ring) ringIsland(mb, L, y0, C, lod);
  for (const a of L.arms) median(mb, a, C, lod, S(a));
  if (paint) markings(mb, n, L, C, lod, through(L, S), S, y0);
}
/** Paving of a shopping street or stair where it reaches the road. */
const paving = (s, C) => (s.cls === R.PEDESTRIAN && s.e ? plaza(s.e, C) : [C.walk, M.PAVING, C.pat]);
/** The carriageway without the mouths of the pedestrian streets, whose stones go on up to the kerb line of the road: { road, mouth: [[arm, polygon]...] }
 *  or null. Outlines as in drawNode: corner after corner, k = 1 without the gutters. */
function mouths(L, k) {
  const A = L.arms,
    n = A.length,
    P = L.corners.map((q) => q.path(-k * q.a.G[1], -k * q.b.G[0])),
    mouth = [];
  for (let i = 0; i < n; i++) {
    const a = A[i],
      j = (i + n - 1) % n,
      q = L.corners[i],
      p = L.corners[j];
    if (!foot(a.cls) || n < 3 || foot(q.b.cls) || foot(p.a.cls) || q.kind !== 'fillet' || p.kind !== 'fillet') continue;
    const u = onArm(L.O, a, q.k[0], a.hw),
      v = onArm(L.O, a, p.k[1], -a.hw),
      l = hypot(u[0] - v[0], u[1] - v[1]),
      nx = (v[1] - u[1]) / l,
      nz = (u[0] - v[0]) / l,
      up = nx * a.dx + nz * a.dz > 0 ? 1 : -1,
      D = (z) => up * ((z[0] - u[0]) * nx + (z[1] - u[1]) * nz) - 0.03;
    if (!(l > 0.5)) continue;
    // walk from the arm along both kerbs until they reach the line between the two street corners
    const cut = (Q) => {
        if (!(D(Q[0]) > 0)) return null;
        for (let m = 1; m < Q.length; m++) {
          const d1 = D(Q[m]),
            d0 = D(Q[m - 1]);
          if (d1 <= 0) {
            const f = d0 / (d0 - d1);
            return [m, [lerp(Q[m - 1][0], Q[m][0], f), lerp(Q[m - 1][1], Q[m][1], f)]];
          }
        }
        return null;
      },
      r = cut(P[i]),
      s = cut(P[j].slice().reverse());
    if (!r || !s) continue;
    const e = P[j].length - s[0];
    mouth.push([a, [s[1], ...P[j].slice(e), ...P[i].slice(0, r[0]), r[1]]]);
    P[i] = [r[1], ...P[i].slice(r[0])];
    P[j] = [...P[j].slice(0, e), s[1]];
  }
  return mouth.length ? { road: P.flat(), mouth } : null;
}
const q3 = (I, ring) => (ring ? I.slice(0, -1) : I);

/** Do the gutters and the plate inside them add up to the whole junction? (Where arms stand close together the inner line can cross a gutter: then the plate goes up to the kerb.) */
function fits(L, ring) {
  const A = (P) => abs(area2(P)),
    all = A(ring(0));
  let g = 0;
  for (const q of L.corners) {
    if (q.a.G[1] + q.b.G[0] <= 0) continue;
    const f = q.path(0, 0),
      n = q.path(-q.a.G[1], -q.b.G[0]);
    for (let i = 1; i < f.length; i++) g += abs(area2([n[i - 1], n[i], f[i]])) + abs(area2([n[i - 1], f[i], f[i - 1]]));
  }
  return abs(all - A(ring(1)) - g) < 0.02 + all * 5e-5;
}
/** Quads between two lines of the same length; far = the line on the left when walking along both. */
function ladder(mb, far, nearer, yf, yn, use) {
  const h = (y, i) => (typeof y === 'number' ? y : y[i]);
  for (let i = 1; i < far.length; i++) {
    if (use && !use(i)) continue;
    const a = nearer[i - 1],
      b = nearer[i],
      c = far[i],
      d = far[i - 1],
      s = area2([a, b, c]),
      r = area2([a, c, d]);
    if (abs(s) + abs(r) < 2e-4) continue;
    const A = [a[0], h(yn, i - 1), a[1]],
      B = [b[0], h(yn, i), b[1]],
      Q = [c[0], h(yf, i), c[1]],
      D = [d[0], h(yf, i - 1), d[1]],
      uv = (p) => [p[0], p[2]];
    if (s < -1e-4) mb.tri(A, B, Q, [uv(A), uv(B), uv(Q)]);
    if (r < -1e-4) mb.tri(A, Q, D, [uv(A), uv(Q), uv(D)]);
  }
}
/** Wall below a line, visible from the road (side -1) or from the lots (side 1). */
function curtain(mb, P, y0, y1, side) {
  const h = (y, i) => (typeof y === 'number' ? y : y[i]);
  let s = 0;
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1],
      b = P[i],
      l = hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.004) continue;
    const A = [a[0], h(y0, i - 1), a[1]],
      B = [b[0], h(y0, i), b[1]],
      Q = [b[0], h(y1, i), b[1]],
      D = [a[0], h(y1, i - 1), a[1]],
      u = [
        [s, A[1]],
        [s + l, B[1]],
        [s + l, Q[1]],
        [s, D[1]],
      ];
    if (side < 0) mb.quad(A, B, Q, D, u);
    else mb.quad(B, A, D, Q, [u[1], u[0], u[3], u[2]]);
    s += l;
  }
}

/** How far the strip between the lines p, q (heights H) has to rise so that it stays `gap` above the polygon X = [[[x, z], y]...]; corners of the tip of uneven roads slope their own way. */
function above(X, p, q, H, gap) {
  const T = triangulate(X.map((v) => v[0])).map((t) => t.map((k) => X[k])),
    at = (x, z) => {
      for (const [a, b, c] of T) {
        const d = area2([a[0], b[0], c[0]]);
        if (abs(d) < 1e-6) continue;
        const o = [x, z],
          u = area2([o, b[0], c[0]]) / d,
          v = area2([a[0], o, c[0]]) / d;
        if (u > -1e-3 && v > -1e-3 && u + v < 1.001) return a[1] * u + b[1] * v + c[1] * (1 - u - v);
      }
      return -1e9;
    };
  let up = 0;
  for (let i = 1; i < p.length; i++)
    for (let j = 0; j <= 4; j++)
      for (const k of [0, 0.5, 1]) {
        const f = j / 4,
          m = (d) => lerp(lerp(p[i - 1][d], p[i][d], f), lerp(q[i - 1][d], q[i][d], f), k);
        up = max(up, at(m(0), m(1)) + gap - lerp(H[i - 1], H[i], f));
      }
  return min(up, 0.05);
}
/** Crossing in the middle of the junction that ends at the straight kerb q: where it meets the kerb, measured along both arms. */
function opposite(L, q) {
  if (!L.core || q.kind !== 'sweep' || q.a.swR <= 0 || q.b.swL <= 0) return [];
  const { ux, uz, wid } = L.core,
    { a, b } = q,
    nx = -a.dz,
    nz = a.dx,
    c = ux * nx + uz * nz;
  if (abs(c) < 0.5) return [];
  const h = min(a.hw, b.hw) / c,
    x = ux * h,
    z = uz * h,
    w = wid / 2 / abs(c); // the corner lies to the right of a
  return [
    [a, true],
    [b, false],
  ].map(([arm, first]) => {
    const s = x * arm.dx + z * arm.dz;
    return { arm, c: [s - w, s + w], first };
  });
}
/** Sidewalk around the corner q, from the trim of arm a to the trim of arm b: kerb with lowered crossings, ramps, warning pads, paving. */
function corner(mb, L, q, C, lod, y0, S, ground) {
  const { a, b } = q,
    sa = a.swR,
    sb = b.swL,
    O = L.O,
    G = ground ? -0.8 : null,
    fil = q.kind === 'fillet',
    skirt = (P, H) => {
      if (G !== null) {
        mb.use(C.gutter, M.CONCRETE);
        curtain(
          mb,
          P,
          H.map((v) => v - 0.8),
          H,
          1,
        );
      }
    };
  if (q.kind === 'bad' || (sa <= 0 && sb <= 0)) {
    const P =
        q.kind === 'bad'
          ? [onArm(O, a, a.t, a.hw), onArm(O, b, b.t, -b.hw)]
          : [onArm(O, a, a.t, a.hw), ...q.path(0, 0), onArm(O, b, b.t, -b.hw)],
      H = P.map((_, i) => (i === 0 ? S(a).yt : i === P.length - 1 ? S(b).yt : y0));
    skirt(P, H);
    return;
  }
  // where only one road has a sidewalk it runs out in a tip on the other one: every line behind the kerb ends in that point
  const ea = !fil || sa > 0,
    eb = !fil || sb > 0,
    lim = (d, s) => (fil && s <= 0 ? d : min(d, s)),
    line = (d) => {
      const da = lim(d, sa),
        db = lim(d, sb),
        o = q.path(da, db, fil);
      if (!ea) o[0] = q.apex;
      if (!eb) o[o.length - 1] = q.apex;
      if (ea) o.unshift(onArm(O, a, a.t, a.hw + da));
      if (eb) o.push(onArm(O, b, b.t, -b.hw - db));
      return o;
    };
  const steep = [a, b].some((z) => abs(S(z).yt - y0) > 0.02 + 0.5 * (z.t - z.g)); // broken heights: no tactile paving, it would sink in
  const K0 = line(0),
    n0 = K0.length,
    half = n0 >> 1,
    room = q.room,
    zones = [
      a.cross && sa > 0 && { arm: a, c: a.cross, first: true },
      b.cross && sb > 0 && { arm: b, c: b.cross, first: false },
      ...opposite(L, q),
    ].filter(Boolean),
    RP = min(1, room * 0.6);
  // in a needle corner a line far behind the kerb would run back over itself: nothing is laid along such a line
  const along = (z, p) => (p[0] - O.x) * z.arm.dx + (p[1] - O.z) * z.arm.dz,
    folds = (P, at = half) =>
      P.some(
        (p, i) =>
          i > 0 &&
          (i <= at
            ? along({ arm: a }, p) > along({ arm: a }, P[i - 1]) + 1e-3
            : along({ arm: b }, p) < along({ arm: b }, P[i - 1]) - 1e-3),
      ),
    ramp = lod === 0 && zones.length > 0 && room > 1.05 && !folds(line(RP));
  // places where every line gets an extra point: [index of the segment, fraction]
  const cuts = [];
  if (ramp)
    for (const z of zones)
      for (const s of [z.c[0] - 0.6, z.c[0], z.c[1], z.c[1] + 0.6])
        for (let i = z.first ? 1 : half + 1; i < (z.first ? half + 1 : n0); i++) {
          const u = along(z, K0[i - 1]),
            v = along(z, K0[i]);
          if ((u - s) * (v - s) < 0 && abs(u - s) > 1e-3 && abs(v - s) > 1e-3) {
            cuts.push([i, (u - s) / (u - v)]);
            break;
          }
        }
  cuts.sort((p, r) => p[0] - r[0] || p[1] - r[1]);
  const more = (P) => {
    const o = [P[0]];
    let k = 0;
    for (let i = 1; i < P.length; i++) {
      for (; k < cuts.length && cuts[k][0] === i; k++) {
        const f = cuts[k][1];
        o.push(P[i].length ? P[i].map((v, d) => lerp(P[i - 1][d], v, f)) : lerp(P[i - 1], P[i], f));
      }
      o.push(P[i]);
    }
    return o;
  };
  const base = more(K0.map((_, i) => [ea && i === 0 ? S(a).yt : eb && i === n0 - 1 ? S(b).yt : y0])).map((v) => v[0]),
    k0 = more(K0),
    idx = more(K0.map((_, i) => [i])).map((v) => v[0]),
    n = k0.length,
    inZ = (z, i) => (z.first ? idx[i] <= half : idx[i] >= half);
  const h = k0.map((p, i) => {
      let v = 1;
      if (ramp)
        for (const z of zones)
          if (inZ(z, i)) {
            const s = along(z, p),
              d = max(z.c[0] - s, s - z.c[1], 0);
            v = min(v, d / 0.6);
          }
      return LOW + (Y - LOW) * min(1, v);
    }),
    plus = (k) => base.map((v, i) => v + (typeof k === 'number' ? k : k[i])),
    top = plus(ramp ? h : Y),
    high = plus(Y);
  // the paving that fills the tip of a rounded corner: one polygon, whose slopes are its own
  const tip = (inner) => {
    const E = [];
    if (sb > 0) E.push([onArm(O, b, b.t, -b.WL), S(b).yt + Y]);
    E.push([q.apex, y0 + Y]);
    if (sa > 0) E.push([onArm(O, a, a.t, a.WR), S(a).yt + Y]);
    return {
      E,
      X: [...inner.map((p, i) => [p, high[i]]), ...E].filter(
        (v, i, A) => !near(v[0], A[(i + A.length - 1) % A.length][0]),
      ),
    };
  };
  mb.use(C.kerb, M.CONCRETE);
  curtain(mb, k0, base, top, -1);
  let inner = k0;
  if (lod === 0 && room > 0.4 && !folds(line(KERB))) {
    const k1 = more(line(KERB));
    ladder(mb, k1, k0, top, top);
    inner = k1;
  }
  if (ramp) {
    const r = more(line(RP));
    mb.use(C.walk, M.PAVING, C.pat);
    ladder(mb, r, inner, high, top);
    inner = r;
    if (room > RP + 0.85 && !steep && !folds(line(RP + 0.63))) {
      mb.use(TACT, M.PAVING);
      const p0 = more(line(RP + 0.03)),
        p1 = more(line(RP + 0.63)),
        T0 = plus(LAYER.TACTILE),
        up = fil ? above(tip(r).X, p0, p1, T0, LAYER.TACTILE - Y) : 0,
        TY = up > 1e-4 ? T0.map((v) => v + up) : T0;
      for (const z of zones)
        ladder(mb, p1, p0, TY, TY, (i) => {
          if (!inZ(z, i) || !inZ(z, i - 1)) return false;
          const s = (along(z, k0[i - 1]) + along(z, k0[i])) / 2;
          return s > z.c[0] && s < z.c[1];
        });
    }
  }
  mb.use(C.walk, M.PAVING, C.pat);
  if (fil) {
    const { E, X } = tip(inner);
    surface(
      mb,
      X.map((v) => v[0]),
      X.map((v) => v[1]),
    );
    if (sa > 0) skirt([E[E.length - 1][0], q.apex], [E[E.length - 1][1], y0 + Y]);
    if (sb > 0) skirt([q.apex, E[0][0]], [y0 + Y, E[0][1]]);
  } else {
    const o = more([onArm(O, a, a.t, a.WR), ...q.outer, onArm(O, b, b.t, -b.WL)]);
    ladder(mb, o, inner, high, high);
    skirt(o, high);
  }
  // tactile guide lines: around the corner when both roads have one, otherwise up to the end of the straight part
  if (lod || steep) return;
  const ga = guideOf(sa),
    gb = guideOf(sb),
    TY = plus(LAYER.TACTILE);
  if (!ga && !gb) return;
  mb.use(TACT, M.PAVING);
  if (
    ga &&
    gb &&
    max(ga, gb) + 0.25 < room &&
    !folds([onArm(O, a, a.t, 0), ...q.path(ga + 0.15, gb + 0.15), onArm(O, b, b.t, 0)])
  ) {
    const g = (o) =>
      more([onArm(O, a, a.t, a.hw + ga + o), ...q.path(ga + o, gb + o), onArm(O, b, b.t, -b.hw - gb - o)]);
    ladder(mb, g(0.15), g(-0.15), TY, TY);
  } else
    for (const [z, g, s] of [
      [a, ga, -1],
      [b, gb, 1],
    ])
      if (g && z.t - z.g > 0.3)
        band(mb, part(z.F, z.g, z.t), s * (z.hw + g) + 0.15, s * (z.hw + g) - 0.15, LAYER.TACTILE);
}

/** Raised median of an arm from its rounded nose to the trim. */
function median(mb, a, C, lod, s) {
  const m = a.med > 0.3 && !s.flush ? a.med / 2 : 0;
  a.nose = a.t;
  if (!m) return;
  const s0 = max(a.g, a.cross ? a.cross[1] + 0.7 : a.clear + 0.5),
    len = min(m, 1.6),
    s1 = s0 + len,
    q = at(a.F, a.t),
    grass = a.med >= 2.4 && s.st === 'G',
    fill = () => (grass ? mb.use(0xa9d083, M.GRASS) : mb.use(mix(C.kerb, 0xd8cdbf, 0.4), M.PAVING, 1));
  mb.use(C.kerb, M.CONCRETE);
  if (a.t - s1 < 0.15) {
    capAt(mb, q, m, -m, 0, Y, -1);
    return;
  }
  a.nose = s0;
  const S = part(a.F, s1, a.t),
    n = lod ? 4 : 10,
    e = at(a.F, s1),
    P = [],
    I = [];
  for (let i = 0; i <= n; i++) {
    const f = -PI / 2 + (PI * i) / n,
      w = max(0, m - KERB);
    P.push(onArm(a.O, a, s1 - cos(f) * len, sin(f) * m));
    I.push(onArm(a.O, a, s1 - cos(f) * (len - KERB), sin(f) * w));
  }
  curtain(mb, P, e.y, e.y + Y, -1);
  face(mb, S, m, 0, Y, 1);
  face(mb, S, -m, 0, Y, -1);
  if (lod || m < 0.5) {
    fill();
    surface(mb, P, e.y + Y);
    band(mb, S, m, -m, Y);
    return;
  }
  ladder(mb, I, P, e.y + Y, e.y + Y);
  band(mb, S, m, m - KERB, Y);
  band(mb, S, KERB - m, -m, Y);
  fill();
  surface(mb, I, e.y + Y);
  band(mb, S, m - KERB, KERB - m, Y);
}
/** Triangular traffic island: kerb, stone border, paving. */
function island(mb, P0, y, C, lod) {
  const P = ccw(P0).reverse(),
    n = P.length;
  mb.use(C.kerb, M.CONCRETE);
  curtain(mb, [...P, P[0]], y, y + Y, -1);
  const c = [0, 1].map((k) => P.reduce((s, p) => s + p[k], 0) / n),
    I = P.map((p) => {
      const d = hypot(p[0] - c[0], p[1] - c[1]) || 1,
        k = max(0.3, 1 - 0.35 / d);
      return [lerp(c[0], p[0], k), lerp(c[1], p[1], k)];
    });
  if (lod) {
    surface(mb, P, y + Y);
    return;
  }
  ladder(mb, [...I, I[0]], [...P, P[0]], y + Y, y + Y);
  mb.use(0xa9d083, M.GRASS);
  surface(mb, I, y + Y);
}
/** Middle of a roundabout: a paved apron for long vehicles and a planted mound. */
function ringIsland(mb, L, y, C, lod) {
  const { ri } = L.ring,
    n = lod ? 16 : 36,
    circ = (r) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const f = (-i / n) * PI * 2;
        return [L.O.x + cos(f) * r, L.O.z + sin(f) * r];
      }),
    a = circ(ri),
    b = circ(max(0.6, ri - 1.5)),
    c = circ(max(0.4, ri - 1.7)),
    d = circ(max(0.2, ri * 0.45));
  mb.use(C.kerb, M.CONCRETE);
  curtain(mb, a, y, y + 0.08, -1);
  mb.use(0xcf9f86, M.PAVING, 1);
  ladder(mb, b, a, y + 0.12, y + 0.08);
  mb.use(C.kerb, M.CONCRETE);
  curtain(mb, b, y + 0.12, y + 0.35, -1);
  ladder(mb, c, b, y + 0.35, y + 0.35);
  mb.use(0x9ccb78, M.GRASS);
  ladder(mb, d, c, y + 0.75, y + 0.35);
  mb.use(0x8cc66e, M.GRASS);
  surface(mb, d.slice(0, -1), y + 0.75);
}

/** The road that runs straight on through a junction without signals: { a, b, F, free: [left, right] } or null. */
function through(L, S) {
  if (L.ctrl === K.SIGNAL || L.ring || L.n < 3 || L.core) return null;
  const A = L.arms,
    m = A.filter((a) => !a.minor && !foot(a.cls) && !a.cross && a.li + a.lo > 0);
  if (m.length !== 2) return null;
  const [a, b] = m,
    phi = Math.acos(max(-1, min(1, -(a.dx * b.dx + a.dz * b.dz))));
  if (phi > 0.8) return null;
  const k = max(1, ceil(phi / 0.1)),
    O = L.O,
    p = onArm(O, a, a.g, 0),
    q = onArm(O, b, b.g, 0),
    pts = [],
    nor = [],
    add = (x, z, y, hx, hz) => {
      const l = hypot(hx, hz) || 1;
      pts.push([x, y, z]);
      nor.push([hz / l, -hx / l, 1]);
    },
    y = a.F.S[0].y;
  const e = onArm(O, a, a.t, 0);
  if (a.t - a.g > 0.01) add(e[0], e[1], S(a).yt, -a.dx, -a.dz);
  for (let i = 0; i <= k; i++) {
    const t = i / k,
      u = 1 - t;
    add(
      u * u * p[0] + 2 * u * t * O.x + t * t * q[0],
      u * u * p[1] + 2 * u * t * O.z + t * t * q[1],
      y,
      u * (O.x - p[0]) + t * (q[0] - O.x),
      u * (O.z - p[1]) + t * (q[1] - O.z),
    );
    if (i === 0) {
      nor[nor.length - 1] = [-a.dz, a.dx, 1];
    }
    if (i === k) nor[nor.length - 1] = [b.dz, -b.dx, 1];
  }
  const z = onArm(O, b, b.t, 0);
  if (b.t - b.g > 0.01) add(z[0], z[1], S(b).yt, b.dx, b.dz);
  const i = A.indexOf(a),
    j = A.indexOf(b),
    n = L.n;
  return { a, b, F: frameOf(pts, nor, 2 * a.hw), free: [j === (i + 1) % n, i === (j + 1) % n] };
}
/** Pseudo edge that leaves the node along arm a: what core/lanes.js needs to place lines. */
const asEdge = (a, s) => ({
  cls: a.cls,
  w: 2 * a.hw,
  med: s.flush ? 0 : a.med,
  lf: a.lo,
  lb: a.li,
  pl: s.e ? (s.end ? s.e.pr : s.e.pl) : 0,
  pr: s.e ? (s.end ? s.e.pl : s.e.pr) : 0,
  id: s.e?.id ?? 0,
  nm: s.e?.nm ?? '',
});

function markings(mb, n, L, C, lod, T, S, y0) {
  const sig = L.ctrl === K.SIGNAL,
    N = L.arms.length,
    bars = (P, s0, s1, r, d = 0) => {
      const k = Math.floor((2 * r + 0.45) / 0.9),
        w = k * 0.9 - 0.45;
      for (let i = 0; i < k; i++) P.rect(s0, s1, d - w / 2 + i * 0.9, d - w / 2 + i * 0.9 + 0.45, WHITE);
    };
  L.arms.forEach((a, k) => {
    if (foot(a.cls)) return;
    const P = a.P,
      s = S(a),
      e = asEdge(a, s),
      ln = lineOffsets(e),
      t = a.t,
      ban = s.ban || [],
      ok = (d) => !ban.some((b) => d > b[0] - 0.1 && d < b[1] + 0.1),
      isT = T && (T.a === a || T.b === a);
    if (a.cross && P.free(a.cross[0], a.cross[1], -a.hw, a.hw)) {
      const r = a.hw - 0.52;
      if (lod === 0) bars(P, a.cross[0], a.cross[1], r);
      else {
        P.use(mix(WHITE, C.road, 0.5));
        P.rect(a.cross[0], a.cross[1], -r, r, mix(WHITE, C.road, 0.5));
      }
      P.used.push([a.cross[0], a.cross[1], -a.hw, a.hw]);
    }
    if (a.stop) {
      const st = L.stops.find((q) => q.arm === a.i);
      if (P.take(a.stop[0], a.stop[1], -st.u1, -st.u0)) {
        const k = lod ? 0.06 : 0;
        /* lines are drawn wider there */ P.rect(a.stop[0], a.stop[1], -st.u1 + k, -st.u0 - k, WHITE);
      }
    }
    const s0 = a.cross
        ? a.cross[1] + 0.35
        : a.stop
          ? a.stop[0]
          : max(a.g, a.clear + 0.3, L.core ? (a.over || 0) + 0.4 : 0),
      sIn = a.stop ? a.stop[1] + 0.08 : s0,
      c = ln.centre[0] ?? 0,
      right = max(sIn, L.corners[k].fa),
      left = max(s0, L.corners[(k + N - 1) % N].fb);
    if (L.ring && a.li)
      for (let d = c - 0.3; d - 0.45 > -a.hw + 0.4; d -= 0.75) {
        const u = Math.sqrt(max(0, L.ring.ro ** 2 - min(abs(d), abs(d - 0.45)) ** 2)) + 0.1;
        if (u + 0.6 < (a.cross ? a.cross[0] : a.t) && P.take(u, u + 0.4, d - 0.45, d))
          P.rect(u, u + 0.4, d - 0.45, d, WHITE);
      } // give way line along the circle
    for (const d of ln.edge) {
      if (!ok(d) || (isT && T.free[d > 0 === (T.b === a) ? 0 : 1])) continue;
      const u = d > 0 ? left : right;
      if (t - u > 0.25) P.line(d, u, t, 0.15);
    }
    for (const d of ln.median) if (ok(d) && t - a.nose > 0.3) P.line(d, max(a.nose, d < 0 ? sIn : 0), t, 0.15);
    if (!isT)
      for (const d of ln.centre) {
        if (!ok(d) || t - s0 < 0.3) continue;
        const [col, w, dashed] = centreStyle(e, L.ctrl, false);
        if (!dashed || t - s0 < 3) P.line(d, s0, t, w, col);
        else P.dash(d, s0, t, 3, 3, w, col);
      }
    for (const d of ln.lane) {
      const u = d < c || !a.lo ? sIn : s0;
      if (ok(d) && t - u > 0.3) P.line(d, u, t, 0.15);
    }
  });
  if (T) {
    // lines of the main road run on past the side streets
    const { a, b, F, free } = T,
      P = new Paint(mb, F, lod, { road: C.road, wear: C.wear }),
      A = lineOffsets(asEdge(a, S(a))),
      B = lineOffsets(asEdge(b, S(b))),
      join = (u, v, f) => {
        if (u === undefined || v === undefined) return;
        const d = abs(u - v) < 0.01 ? u : (q) => lerp(u, v, q.f);
        f(d);
      },
      st = centreStyle(asEdge(a, S(a)), L.ctrl, false),
      bn = [...(S(a).ban || []), ...(S(b).ban || [])].length;
    if (!bn && A.centre.length && B.centre.length)
      join(-A.centre[0], B.centre[0], (d) =>
        st[2] ? P.dash(d, 0, F.L, 3, 3, st[1], st[0]) : P.line(d, 0, F.L, st[1], st[0]),
      );
    if (free[0])
      join(
        neg(A.edge.find((d) => d < 0)),
        B.edge.find((d) => d > 0),
        (d) => P.line(d, 0, F.L, 0.15),
      );
    if (free[1])
      join(
        neg(A.edge.find((d) => d > 0)),
        B.edge.find((d) => d < 0),
        (d) => P.line(d, 0, F.L, 0.15),
      );
  }
  const my = y0 + LAYER.MARKING,
    ink = (c, k = 0) => mb.use(mix(c, C.road, min(0.9, C.wear + k)), M.PLAIN);
  if (L.core) {
    const { x, z, ux, uz, len, wid } = L.core,
      k = Math.floor((len - 1.6 + 0.45) / 0.9),
      w = k * 0.9 - 0.45,
      p = (s, u) => [x + ux * s - uz * u, z + uz * s + ux * u];
    ink(WHITE, lod ? 0.5 : 0);
    if (lod) flat(mb, [p(-w / 2, -wid / 2), p(w / 2, -wid / 2), p(w / 2, wid / 2), p(-w / 2, wid / 2)], my);
    else
      for (let i = 0; i < k; i++) {
        const s = -w / 2 + i * 0.9;
        flat(mb, [p(s, -wid / 2), p(s + 0.45, -wid / 2), p(s + 0.45, wid / 2), p(s, wid / 2)], my);
      }
  }
  if (L.diagonals.length) scramble(mb, L, my, lod, ink);
  if (
    lod === 0 &&
    !sig &&
    !L.ring &&
    !L.core &&
    !T &&
    N > 2 &&
    L.arms.every((a) => a.cls >= R.STREET && !foot(a.cls) && a.t > 2.4)
  ) {
    // small crossing: a cross or T of lines in the middle
    const th = min(...L.corners.map((q) => q.th)),
      s0 = 0.075 / Math.tan(min(th, 2.2) / 2) + 0.004;
    if (s0 < 0.4) {
      ink(WHITE);
      const mid = [];
      for (const a of L.arms) {
        flat(
          mb,
          [
            onArm(L.O, a, s0, -0.075),
            onArm(L.O, a, 0.95, -0.075),
            onArm(L.O, a, 0.95, 0.075),
            onArm(L.O, a, s0, 0.075),
          ],
          my,
        );
        mid.push(onArm(L.O, a, s0, -0.075), onArm(L.O, a, s0, 0.075));
      }
      surface(mb, tidy(mid), my);
    }
  }
  if (L.ring) {
    const r = L.ring,
      k = lod ? 28 : 64,
      c = (i, d) => {
        const f = (i / k) * PI * 2;
        return [L.O.x + cos(f) * d, L.O.z + sin(f) * d];
      };
    ink(WHITE, lod ? 0.4 : 0);
    for (let i = 0; i < k; i++) {
      flat(mb, [c(i, r.ri + 0.4), c(i + 1, r.ri + 0.4), c(i + 1, r.ri + 0.55), c(i, r.ri + 0.55)], my);
      if (r.lanes > 1 && i % 2)
        flat(
          mb,
          [
            c(i, (r.ri + r.ro) / 2 - 0.08),
            c(i + 1, (r.ri + r.ro) / 2 - 0.08),
            c(i + 1, (r.ri + r.ro) / 2 + 0.08),
            c(i, (r.ri + r.ro) / 2 + 0.08),
          ],
          my,
        );
    }
  }
}
const neg = (v) => (v === undefined ? v : -v);

/** Scramble crossing: bars along the diagonals, cut where they would run over the paint of an arm (zebra, stop line, lanes), a kerb or another diagonal. */
function scramble(mb, L, y, lod, ink) {
  const block = L.arms.map((a) => {
    const s = min(a.cross ? a.cross[0] : a.stop ? a.stop[0] : max(a.g, a.clear + 0.3), a.t) - 0.4,
      w = a.hw + 0.3;
    return ccw([onArm(L.O, a, s, -w), onArm(L.O, a, a.t, -w), onArm(L.O, a, a.t, w), onArm(L.O, a, s, w)]);
  });
  ink(WHITE, lod ? 0.5 : 0);
  L.diagonals.forEach((D, j) => {
    const p = (s, u) => [D.x + D.ux * s - D.uz * u, D.z + D.uz * s + D.ux * u],
      w = D.wid / 2,
      r = D.len / 2 - 1.2,
      step = lod ? 1e9 : 0.9,
      wide = lod ? 2 * r : 0.45,
      n = lod ? 1 : Math.floor((2 * r) / step),
      s0 = -((n - 1) * step + wide) / 2 || -r;
    for (let i = 0; i < n; i++) {
      const a = lod ? -r : s0 + i * step,
        b = a + wide;
      let Q = null;
      for (const f of [1, 0.75, 0.5, 0.25]) {
        const q = [p(a, -w * f), p(b, -w * f), p(b, w * f), p(a, w * f)];
        if (lod || (q.every((v) => inPoly(L.poly, v[0], v[1])) && !L.poly.some((v) => inPoly(q, v[0], v[1])))) {
          Q = q;
          break;
        }
      }
      if (!Q) continue;
      let parts = [Q];
      for (const B of block) parts = parts.flatMap((v) => minus(v, B));
      for (const v of parts) if (abs(area2(v)) > 0.03) flat(mb, v, y);
    }
    block.push(ccw([p(-r - 0.2, -w - 0.2), p(r + 0.2, -w - 0.2), p(r + 0.2, w + 0.2), p(-r - 0.2, w + 0.2)]));
  });
}

/** Two arms: the road bends, may change its width, and paints a hatched taper where a median begins. */
function bendRoad(mb, n, L, src, C, lod, ground) {
  const { rows, a, b } = L.bend,
    Sa = src[a.i],
    Sb = src[b.i],
    S = [];
  let s = 0;
  rows.forEach((r, i) => {
    if (i) s += hypot(r[0] - rows[i - 1][0], r[1] - rows[i - 1][1]);
    S.push({
      x: r[0],
      y: i === 0 ? Sa.yt : i === rows.length - 1 ? Sb.yt : n.y,
      z: r[1],
      vx: r[2],
      vz: r[3],
      s,
      f: r[4],
    });
  });
  const E = (q, o) => ({ cls: q.cls, w: 2 * q.hw, swL: q.swL, swR: q.swR, med: o.flush ? 0 : q.med, st: o.st }),
    pa = turned(profile(E(a, Sa), lod)),
    pb = profile(E(b, Sb), lod),
    F = { S, L: s },
    cls = min(a.cls, b.cls),
    taper = abs(pa.m - pb.m) > 0.4;
  section(mb, S, pa, pb, C, lod, { cls, st: ground ? 'G' : 'V', skirt: ground, flush: taper });
  if (lod === 2 || foot(cls)) return;
  if (taper)
    for (const [q, p, d] of [
      [S[0], pa, 1],
      [S[S.length - 1], pb, -1],
    ])
      if (p.m > 0) {
        mb.use(C.kerb, M.CONCRETE);
        capAt(mb, q, p.m, -p.m, 0, Y, d);
      }
  const P = new Paint(mb, F, lod, { road: C.road, wear: C.wear }),
    A = lineOffsets(asEdge(a, Sa)),
    B = lineOffsets(asEdge(b, Sb)),
    laid = [],
    go = (u, v, w, col, dash) => {
      // from offset u to offset v; left out where it would cross or touch a line that is there already
      if (
        u === undefined ||
        v === undefined ||
        laid.some(([p, q]) => (u - p) * (v - q) <= 0 || min(abs(u - p), abs(v - q)) < 0.3)
      )
        return;
      laid.push([u, v]);
      const d = abs(u - v) < 0.01 ? u : (q) => lerp(u, v, q.f);
      if (dash) P.dash(d, 0, s, 3, 3, w, col);
      else P.line(d, 0, s, w, col);
    };
  if (Sa.ban?.length || Sb.ban?.length) return;
  go(
    neg(A.edge.find((d) => d < 0)),
    B.edge.find((d) => d > 0),
    0.15,
    WHITE,
  );
  go(
    neg(A.edge.find((d) => d > 0)),
    B.edge.find((d) => d < 0),
    0.15,
    WHITE,
  );
  const st = centreStyle(asEdge(a, Sa), 0, false);
  if (A.centre.length && B.centre.length) go(-A.centre[0], B.centre[0], st[1], st[0], st[2]);
  const mA = pa.m > 0 ? pa.m + 0.2 : 0,
    mB = pb.m > 0 ? pb.m + 0.2 : 0;
  if (mA || mB) for (const k of [1, -1]) go(k * max(mA, 0.16), k * max(mB, 0.16), 0.15, WHITE);
  const cA = -(A.centre[0] ?? 0),
    cB = B.centre[0] ?? 0,
    both = (e) => e.lo > 0 && e.li > 0;
  for (const g of both(a) || both(b) ? [1, -1] : [0]) {
    const side = (l, c) => l.filter((d) => !g || (d - c) * g > 0).sort((p, q) => p - q),
      u = side(A.lane.map(neg), cA),
      v = side(B.lane, cB);
    if (u.length === v.length) u.forEach((d, i) => go(d, v[i], 0.15, WHITE, true));
  } // lane lines never change the side of the centre line
  if (!taper) return;
  const w = (q) => lerp(mA, mB, q.f);
  for (let k = -8; k * 1.8 < s; k++) {
    const x = k * 1.8,
      H = 12,
      bar = [
        [x, -H],
        [x + 0.6, -H],
        [x + 0.6 + 2 * H, H],
        [x + 2 * H, H],
      ];
    for (let i = 1; i < S.length; i++) {
      const p = S[i - 1],
        q = S[i],
        u = w(p) - 0.2,
        v = w(q) - 0.2;
      if (u < 0.05 && v < 0.05) continue;
      const c = clip(
        ccw(bar),
        ccw([
          [p.s, -max(u, 0.01)],
          [q.s, -max(v, 0.01)],
          [q.s, max(v, 0.01)],
          [p.s, max(u, 0.01)],
        ]),
      );
      if (c) P.poly(c, WHITE);
    }
  }
}

/** Taper or gore of a motorway: asphalt between two carriageways with a hatched nose. */
function gore(mb, G, n, lod) {
  const P = G.map((p) => [p[0], p[1]]),
    H = G.map((p) => p[2] ?? n.y),
    road = 0x8b94a2;
  mb.use(road, M.ASPHALT);
  if (!surface(mb, P, H) || lod === 2) return;
  let A = 0,
    dir = [1, 0];
  for (let i = 0; i < P.length; i++) {
    const a = P[i],
      b = P[(i + 1) % P.length],
      l = hypot(b[0] - a[0], b[1] - a[1]);
    if (l > A) {
      A = l;
      dir = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    }
  }
  if (abs(area2(P)) / 2 / A < 0.5) return; // a sliver
  const T = triangulate(P),
    sv = P.map((p) => p[0] * dir[0] + p[1] * dir[1]),
    dv = P.map((p) => p[1] * dir[0] - p[0] * dir[1]),
    s0 = min(...sv),
    s1 = max(...sv),
    d0 = min(...dv),
    d1 = max(...dv),
    W = d1 - d0,
    X = (s, d) => [s * dir[0] - d * dir[1], s * dir[1] + d * dir[0]];
  mb.use(mix(WHITE, road, lod ? 0.45 : 0.06), M.PLAIN);
  const step = lod ? 4 : 2.4,
    wide = lod ? 1.2 : 0.6;
  const steep = (i, j, k) => {
    const u = [P[j][0] - P[i][0], H[j] - H[i], P[j][1] - P[i][1]],
      v = [P[k][0] - P[i][0], H[k] - H[i], P[k][1] - P[i][1]],
      x = u[1] * v[2] - u[2] * v[1],
      y = u[2] * v[0] - u[0] * v[2],
      z = u[0] * v[1] - u[1] * v[0];
    return hypot(x, z) > 0.7 * abs(y);
  }; // the step between two decks of different height is no place for paint
  for (let s = s0 - W; s < s1; s += step) {
    const bar = ccw([X(s, d0), X(s + wide, d0), X(s + wide + W, d1), X(s + W, d1)]);
    for (const [i, j, k] of T) {
      const tri = ccw([P[i], P[j], P[k]]),
        c = clip(bar, tri);
      if (!c) continue;
      const det = (P[j][0] - P[i][0]) * (P[k][1] - P[i][1]) - (P[k][0] - P[i][0]) * (P[j][1] - P[i][1]) || 1;
      if (steep(i, j, k)) continue;
      const y = (x, z) => {
        const u = ((x - P[i][0]) * (P[k][1] - P[i][1]) - (P[k][0] - P[i][0]) * (z - P[i][1])) / det,
          v = ((P[j][0] - P[i][0]) * (z - P[i][1]) - (x - P[i][0]) * (P[j][1] - P[i][1])) / det;
        return H[i] + (H[j] - H[i]) * u + (H[k] - H[i]) * v + LAYER.MARKING;
      };
      flat(mb, c, y);
    }
  }
}
