// Near terrain: the 10 m height grid of a tile, painted by land use (terrain.paint.js).
// lod 0 and 1: borders between surfaces are cut into the triangles (crisp painted shapes), rock gets strata, t.meta.holes are cut
// out exactly. lod 2: one colour per grid point like the far map, flat 20 m blocks are merged where nothing is lost.
// Every cut lies on the plane of its triangle and depends only on the two ends of a grid edge, so neighbours fit without cracks.
import { M } from '../../core/matids.js';
import { ZONES } from '../../core/constants.js';
import { area, bbox, orient } from '../../core/geo.js';
import {
  Paint,
  FLOOR,
  CANOPY,
  ROCK_KEY,
  STRATA,
  strataWarp,
  strataColor,
  strataSeam,
  density,
  densityAt,
  shadeDense,
  BANK,
  farmOf,
  fieldBusy,
  fieldPieces,
  isField,
  terracePieces,
  terraceStep,
  terraceWarp,
  T1,
} from './terrain.paint.js';

const S = 10,
  LIP = 0.5,
  SKIRT = 14,
  EDGE = 1.1; // lip: closes pinholes between cells, skirt: covers the gap to the coarser far terrain
const Q = 8192,
  rq = (v) => Math.round(v * Q) / Q; // cut points are rounded, so both sides of an edge get the same numbers
const lerp = (a, b, t) => a + (b - a) * t,
  clamp8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

export default {
  lods: [0, 1, 2],
  build(t, lod, out) {
    const mb = out.mesh('ground'),
      n = Math.round(t.size / S),
      holes = lod < 2 ? holesOf(t) : [],
      pad = lod < 2 ? 1 : 0,
      w = n + 1 + 2 * pad,
      H = t.h;
    const paint = new Paint(t.zone).bounds(t.x0, t.z0, t.x1, t.z1),
      N = w * w,
      mode = lod === 2 ? CANOPY : FLOOR;
    mb.setSeed(0);
    waysOf(t, w, pad, paint);
    const Y = new Float64Array(N),
      K = new Float64Array(N),
      C = new Float32Array(N * 3),
      MT = new Uint8Array(N),
      G = new Float32Array(N * 2),
      CV = new Float32Array(N);
    const dens =
        lod === 2
          ? density(
              t.buildings.map((b) => [b.x, b.z, b.w * b.d, b.h]),
              t.ox,
              t.oz,
            )
          : null,
      X = (i) => t.x0 + (i - pad) * S,
      Zz = (j) => t.z0 + (j - pad) * S;
    for (let j = 0; j < w; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i,
          x = X(i),
          z = Zz(j),
          y = (Y[k] = H.at(x, z)),
          gx = (H.at(x + S, z) - H.at(x - S, z)) / (2 * S),
          gz = (H.at(x, z + S) - H.at(x, z - S)) / (2 * S);
        const cv = (H.at(x + S, z) + H.at(x - S, z) + H.at(x, z + S) + H.at(x, z - S)) / 4 - y;
        paint.at(x, z, y, gx, gz, mode, (CV[k] = cv));
        if (dens) shadeDense(paint, densityAt(dens, x - t.ox, z - t.oz));
        G[k * 2] = gx;
        G[k * 2 + 1] = gz;
        K[k] = paint.key;
        MT[k] = paint.mat;
        C[k * 3] = paint.r;
        C[k * 3 + 1] = paint.g;
        C[k * 3 + 2] = paint.b;
      }
    const put = (x, y, z, r, g, b, mat, gx, gz) => {
      mb.r = clamp8(r);
      mb.g = clamp8(g);
      mb.b = clamp8(b);
      mb.a = 255;
      mb.mat(mat);
      return mb.v(x, y, z, -gx, 1, -gz, x, z);
    };
    const vid = new Int32Array(N).fill(-1),
      vert = (k) => {
        if (vid[k] >= 0) return vid[k];
        const i = k % w,
          j = (k / w) | 0;
        return (vid[k] = put(X(i), Y[k], Zz(j), C[k * 3], C[k * 3 + 1], C[k * 3 + 2], MT[k], G[k * 2], G[k * 2 + 1]));
      };
    if (lod === 2) {
      merged(mb, n, w, Y, C, vert);
      skirts(t, n, w, 0, Y, C, MT, put, mb, SKIRT, holes);
      return;
    }

    // --- lod 0 and 1
    const farm = farmland(K, G, N, w, X, Zz),
      fine = shores(t, w, X, Zz, Y, paint),
      near = cutQuads(holes, K, w, X, Zz, farm, fine),
      polys = [],
      pt = (k) => {
        const i = k % w,
          j = (k / w) | 0;
        return [X(i), Y[k], Zz(j), C[k * 3], C[k * 3 + 1], C[k * 3 + 2], G[k * 2], G[k * 2 + 1]];
      };
    // where the surface changes between two grid points (always walked in the same direction, so both triangles agree)
    const cuts = new Map(),
      cutAt = (a, b) => {
        if (a > b) [a, b] = [b, a];
        const id = a * N + b;
        let c = cuts.get(id);
        if (c) return c;
        const A = pt(a),
          B = pt(b);
        let lo = 0,
          hi = 1;
        for (let s = 0; s < 6; s++) {
          const m = (lo + hi) / 2;
          paint.at(
            lerp(A[0], B[0], m),
            lerp(A[2], B[2], m),
            lerp(A[1], B[1], m),
            lerp(A[6], B[6], m),
            lerp(A[7], B[7], m),
            mode,
            lerp(CV[a], CV[b], m),
          );
          if (paint.key === K[a]) lo = m;
          else hi = m;
        }
        const f = Math.min(0.94, Math.max(0.06, (lo + hi) / 2));
        c = A.map((v, i) => lerp(v, B[i], f));
        c[0] = rq(c[0]);
        c[2] = rq(c[2]);
        cuts.set(id, c);
        return c;
      };
    // the colour runs 0.62 of the way towards its own side; farmland is sharp: no water of a paddy fades into a meadow
    let sharp = 0;
    const side = (p, k) => {
      const q = p.slice();
      for (let c = 0; c < 3; c++) q[3 + c] = lerp(p[3 + c], C[k * 3 + c], sharp ? 1 : 0.62);
      return q;
    };
    // the part of a triangle on the side of the fields: parcels up to a grass bank along the border p - q; A and B are the corners beyond p and q
    const back = (p, a) => {
      const l = Math.hypot(a[0] - p[0], a[2] - p[2]),
        f = Math.min(0.5, EDGE / (l || 1)),
        v = p.map((x, i) => lerp(x, a[i], f));
      v[0] = rq(v[0]);
      v[2] = rq(v[2]);
      return v;
    };
    const rim = (poly, k, cell) => fields(poly, farm[k], cell, polys),
      grassy = (poly, cell) =>
        terracePieces(0, true, poly, split, (R, c) =>
          polys.push({
            p: R.map((v) => {
              const o = v.slice(0, 8);
              o[3] = c.r;
              o[4] = c.g;
              o[5] = c.b;
              return o;
            }),
            mat: c.mat,
            cell,
          }),
        );
    const add = (p, k, cell) => {
      if (cell >= 0 && farm && farm[k]) {
        rim(p, k, cell);
        return;
      }
      if (K[k] === ROCK_KEY) strata(p, cell, polys);
      else polys.push({ p, mat: MT[k], cell });
    };
    // three points of the border between a and b - c inside of the triangle, or null where the straight line p - q is as good
    const curve = (a, b, c, p, q) => {
      const A = pt(a),
        B = pt(b),
        D = pt(c),
        o = [];
      let dev = 0;
      for (const t of [0.25, 0.5, 0.75]) {
        const E = B.map((v, i) => lerp(v, D[i], t)),
          cv = lerp(CV[b], CV[c], t);
        let lo = 0,
          hi = 1;
        for (let s = 0; s < 5; s++) {
          const m = (lo + hi) / 2;
          paint.at(
            lerp(A[0], E[0], m),
            lerp(A[2], E[2], m),
            lerp(A[1], E[1], m),
            lerp(A[6], E[6], m),
            lerp(A[7], E[7], m),
            mode,
            lerp(CV[a], cv, m),
          );
          if (paint.key === K[a]) lo = m;
          else hi = m;
        }
        const f = Math.min(0.92, Math.max(0.08, (lo + hi) / 2)),
          v = A.map((x, i) => lerp(x, E[i], f));
        v[0] = rq(v[0]);
        v[2] = rq(v[2]);
        o.push(v);
      }
      const T = (u, v, w) => (v[2] - u[2]) * (w[0] - u[0]) - (v[0] - u[0]) * (w[2] - u[2]),
        L = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1;
      for (const v of o) dev = Math.max(dev, Math.abs(T(p, q, v)) / L);
      if (dev < 0.35) return null;
      const [x, y, z] = o;
      for (const [u, v, w] of [
        [B, x, p],
        [B, y, x],
        [B, D, y],
        [D, z, y],
        [D, q, z],
        [A, p, x],
        [A, x, y],
        [A, y, z],
        [A, z, q],
      ])
        if (T(u, v, w) < 0.02) return null;
      return o;
    };
    const triangle = (a, b, c, cell) => {
      // corners counter-clockwise from above
      const ka = K[a],
        kb = K[b],
        kc = K[c];
      if (cell >= 0 && farm && farm[a] && farm[a] === farm[b] && farm[b] === farm[c]) {
        fields([pt(a), pt(b), pt(c)], farm[a], cell, polys);
        return;
      }
      if (
        cell >= 0 &&
        farm &&
        farm[a] &&
        farm[b] &&
        farm[c] &&
        bySlope([pt(a), pt(b), pt(c)], [farm[a], farm[b], farm[c]], cell, polys)
      )
        return;
      if (ka === kb && kb === kc) {
        if (cell < 0 && ka !== ROCK_KEY) mb.i3(vert(a), vert(b), vert(c));
        else add([pt(a), pt(b), pt(c)], a, cell);
        return;
      }
      sharp = farm && (farm[a] || farm[b] || farm[c]);
      if (ka !== kb && kb !== kc && ka !== kc) {
        const p = cutAt(a, b),
          q = cutAt(b, c),
          r = cutAt(c, a),
          g = p.map((v, i) => (v + q[i] + r[i]) / 3);
        add([pt(a), side(p, a), side(g, a), side(r, a)], a, cell);
        add([pt(b), side(q, b), side(g, b), side(p, b)], b, cell);
        add([pt(c), side(r, c), side(g, c), side(q, c)], c, cell);
        return;
      }
      if (ka === kc) [a, b, c] = [b, c, a];
      else if (ka === kb) [a, b, c] = [c, a, b]; // now a is the odd one
      const p = cutAt(a, b),
        q = cutAt(a, c),
        fa = cell >= 0 && farm && farm[a],
        fb = cell >= 0 && farm && farm[b] && farm[b] === farm[c] && farm[b];
      if (!lod && K[a] !== ROCK_KEY && K[b] !== ROCK_KEY) {
        const m = curve(a, b, c, p, q);
        if (m) {
          // the border bends inside of the triangle
          const A = pt(a),
            B = pt(b),
            D = pt(c),
            L = [p, ...m, q],
            [x, y, z] = m;
          for (let i = 0; i < 4; i++) {
            const u = L[i],
              v = L[i + 1];
            if (fa && !(farm[b] || farm[c])) {
              const u2 = back(u, A),
                v2 = back(v, A);
              rim([A, u2, v2], a, cell);
              grassy([u2, u, v, v2], cell);
            } else if (fa || i === 0) add(fa ? [A, side(u, a), side(v, a)] : [A, ...L.map((o) => side(o, a))], a, cell);
          }
          if (fb && !farm[a]) {
            for (const [E, u, v] of [
              [B, x, p],
              [B, y, x],
              [D, z, y],
              [D, q, z],
            ]) {
              const u2 = back(u, E),
                v2 = back(v, E);
              rim([E, u2, v2], b, cell);
              grassy([u2, u, v, v2], cell);
            }
            const e = back(y, B),
              f = back(y, D);
            rim([B, D, f, e], b, cell);
            grassy([e, f, y], cell);
          } else
            for (const [k, E, u, v] of [
              [b, B, x, p],
              [b, B, y, x],
              [b, B, D, y],
              [c, D, z, y],
              [c, D, q, z],
            ])
              add([E, u === D ? D : side(u, b), side(v, b)], u === D ? b : k, cell);
          return;
        }
      }
      if (fa && !(farm[b] || farm[c])) {
        const p2 = back(p, pt(a)),
          q2 = back(q, pt(a));
        rim([pt(a), p2, q2], a, cell);
        grassy([p2, p, q, q2], cell);
      } else add([pt(a), side(p, a), side(q, a)], a, cell);
      if (fb && !farm[a]) {
        const p2 = back(p, pt(b)),
          q2 = back(q, pt(c));
        rim([p2, pt(b), pt(c), q2], b, cell);
        grassy([p, p2, q2, q], cell);
      } else add([side(p, b), pt(b), pt(c), side(q, c)], b, cell);
    };
    const own = (i, j) => i >= pad && j >= pad && i < n + pad && j < n + pad;
    for (let j = 0; j < n + 2 * pad; j++)
      for (let i = 0; i < n + 2 * pad; i++) {
        const k = j * w + i,
          nr = near[k];
        if (!nr && !own(i, j)) continue;
        const cell = nr ? k : -1;
        if (fine && fine[k]) {
          shoreQuad(k, w, X(i), Zz(j), Y, G, H, paint, mode, polys);
          continue;
        }
        triangle(k, k + w, k + w + 1, cell);
        triangle(k, k + w + 1, k + 1, cell);
      }
    cutHoles(polys, holes);
    weld(polys);
    for (const q of polys) if (q.cell < 0 || own(q.cell % w, (q.cell / w) | 0)) emit(mb, q, put);
    skirts(t, n, w, pad, Y, C, MT, put, mb, LIP, holes);
  },
};

/** Usable holes that touch the cell (with its one sample border), as positive area polygons. */
function holesOf(t) {
  const o = [];
  for (const h of Array.isArray(t.meta?.holes) ? t.meta.holes : []) {
    const p = Array.isArray(h) ? h : h?.poly;
    if (
      !Array.isArray(p) ||
      p.length < 3 ||
      !p.every((q) => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])) ||
      area(p) < 0.05
    )
      continue;
    const b = bbox(p);
    if (b.x1 < t.x0 - S || b.x0 > t.x1 + S || b.z1 < t.z0 - S || b.z0 > t.z1 + S) continue;
    o.push({ p: orient(p.map((q) => [rq(q[0]), rq(q[1])])), b });
  }
  return o;
}
/** Grid quads touched by a hole or by rock strata, and their neighbours: these get the border points of each other's cuts. */
function cutQuads(holes, K, w, X, Zz, farm, fine) {
  const m = new Uint8Array(w * w),
    x0 = X(0),
    z0 = Zz(0),
    mark = (i0, j0, i1, j1) => {
      for (let j = Math.max(0, j0); j <= Math.min(w - 2, j1); j++)
        for (let i = Math.max(0, i0); i <= Math.min(w - 2, i1); i++) m[j * w + i] = 1;
    };
  for (const { b } of holes)
    mark(
      Math.floor((b.x0 - x0) / S) - 1,
      Math.floor((b.z0 - z0) / S) - 1,
      Math.floor((b.x1 - x0) / S) + 1,
      Math.floor((b.z1 - z0) / S) + 1,
    );
  for (let j = 0; j < w; j++)
    for (let i = 0; i < w; i++) if (K[j * w + i] === ROCK_KEY) mark(i - 2, j - 2, i + 1, j + 1);
  if (fine)
    for (let k = 0; k < fine.length; k++)
      if (fine[k]) mark((k % w) - 1, ((k / w) | 0) - 1, (k % w) + 1, ((k / w) | 0) + 1);
  if (farm)
    for (let j = 0; j < w - 1; j++)
      for (let i = 0; i < w - 1; i++) {
        const k = j * w + i,
          a = farm[k],
          b = farm[k + w + 1],
          q = (a ? 1 : 0) + (b ? 1 : 0) + (farm[k + 1] ? 1 : 0) + (farm[k + w] ? 1 : 0);
        if (q && q < 4) {
          mark(i - 1, j - 1, i + 1, j + 1);
          continue;
        }
        if ((a && farm[k + 1] === a && b === a) || (b && farm[k + w] === b && a === b)) {
          if (a > TERRACE || fieldBusy(a - 1, X(i), Zz(j), S)) mark(i - 1, j - 1, i + 1, j + 1);
        }
        if (
          a &&
          b &&
          ((farm[k + 1] && (farm[k + 1] !== a || b !== a)) || (farm[k + w] && (farm[k + w] !== a || b !== a)))
        )
          mark(i - 1, j - 1, i + 1, j + 1);
      }
  return m;
}
/** Quads on the bank of a pond, lake or moat (standing water, no river and no sea). Their banks fall by 2 or 3 m within one step of the grid, so the
 *  water line on the plain triangles is a row of straight teeth. They get a grid of 2.5 m on a smooth surface through the same grid points. Null without. */
function shores(t, w, X, Zz, Y, paint) {
  let any = false;
  const x0 = X(0),
    z0 = Zz(0),
    x1 = X(w - 1),
    z1 = Zz(w - 1);
  for (let z = z0; z <= z1 && !any; z += 20)
    for (let x = x0; x <= x1; x += 20)
      if (t.zone(x, z) === ZONES.WATER) {
        any = true;
        break;
      }
  if (!any) return null;
  const m = new Uint8Array(w * w),
    B = (t.meta.banks || [])
      .flatMap((b) => b.p || b.pts || [b])
      .map((p) => (Array.isArray(p) ? [p[0], p.length > 2 ? p[2] : p[1], 40] : [p.x, p.z, (p.w || 20) / 2 + 45]))
      .filter((p) => Number.isFinite(p[0] + p[1] + p[2]));
  any = false;
  for (let j = 0; j < w - 1; j++)
    for (let i = 0; i < w - 1; i++) {
      const k = j * w + i,
        a = Y[k],
        b = Y[k + 1],
        c = Y[k + w],
        d = Y[k + w + 1],
        lo = Math.min(a, b, c, d),
        hi = Math.max(a, b, c, d);
      if (hi - lo < 0.45 || hi - lo > 7) continue;
      const x = X(i) + 5,
        z = Zz(j) + 5;
      let wet = false;
      for (const [u, v] of NEAR9)
        if (t.zone(x + u * 20, z + v * 20) === ZONES.WATER) {
          wet = true;
          break;
        }
      if (
        !wet ||
        (lo < 9 && paint.shore(x, z)) ||
        [
          [0, 0],
          [10, 0],
          [0, 10],
          [10, 10],
        ].some(([u, v]) => paint.road(X(i) + u, Zz(j) + v) < 1.5) ||
        B.some((p) => Math.abs(p[0] - x) < p[2] && Math.abs(p[1] - z) < p[2])
      )
        continue;
      m[k] = 1;
      any = true;
    }
  return any ? m : null;
}
const NEAR9 = [
    [0, 0],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ],
  FINE = 4;
const crom = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
function shoreQuad(k, w, x0, z0, Y, G, H, paint, mode, polys) {
  const R = [-1, 0, 1, 2].map((v) => [-1, 0, 1, 2].map((u) => H.at(x0 + u * S, z0 + v * S))),
    q4 = [R[1][1], R[1][2], R[2][1], R[2][2]],
    lo = Math.min(...q4),
    hi = Math.max(...q4),
    P = [],
    n = FINE + 1;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const u = i / FINE,
        v = j / FINE,
        r = R.map((q) => crom(q[0], q[1], q[2], q[3], u));
      let y = crom(r[0], r[1], r[2], r[3], v);
      y = y < lo ? lo : y > hi ? hi : y;
      if (!(i % FINE) && !(j % FINE)) y = R[1 + j / FINE][1 + i / FINE];
      else if (!(i % FINE)) {
        const a = R[1][1 + i / FINE],
          b = R[2][1 + i / FINE];
        y = Math.max(Math.min(a, b), Math.min(Math.max(a, b), y));
      } else if (!(j % FINE)) {
        const a = R[1 + j / FINE][1],
          b = R[1 + j / FINE][2];
        y = Math.max(Math.min(a, b), Math.min(Math.max(a, b), y));
      } // both sides of a grid line agree
      const x = x0 + u * S,
        z = z0 + v * S,
        L = (c) =>
          lerp(lerp(G[k * 2 + c], G[(k + 1) * 2 + c], u), lerp(G[(k + w) * 2 + c], G[(k + w + 1) * 2 + c], u), v),
        gx = L(0),
        gz = L(1);
      paint.at(x, z, y, gx, gz, mode, 0);
      P.push({ v: [x, y, z, paint.r, paint.g, paint.b, gx, gz], mat: paint.mat });
    }
  const tri = (a, b, c) =>
    polys.push({ p: [P[a].v, P[b].v, P[c].v], mat: P[a].mat === P[b].mat ? P[a].mat : P[c].mat, cell: k });
  for (let j = 0; j < FINE; j++)
    for (let i = 0; i < FINE; i++) {
      const a = j * n + i,
        b = a + 1,
        c = a + n,
        d = c + 1;
      if (Math.abs(P[a].v[1] - P[d].v[1]) < Math.abs(P[b].v[1] - P[c].v[1])) {
        tri(a, c, d);
        tri(a, d, b);
      } else {
        tri(a, c, b);
        tri(b, c, d);
      }
    }
}
/** Kind of farmland per grid point: 0 = none, 1 + farm district on flat land, TERRACE + 1 or 2 on terraces. Null without fields. */
const TERRACE = 1000;
function farmland(K, G, N, w, X, Zz) {
  let o = null;
  for (let k = 0; k < N; k++)
    if (isField(K[k])) {
      const st = terraceStep(Math.hypot(G[k * 2], G[k * 2 + 1]));
      (o ||= new Uint16Array(N))[k] = st ? TERRACE + (st > 3 ? 2 : 1) : 1 + farmOf(X(k % w), Zz((k / w) | 0));
    }
  return o;
}
/** Farmland inside one triangle: fields, banks and tracks with exact borders. */
function fields(p, kind, cell, polys) {
  const put = (P, c) => {
    if (area2(P) > 1e-6)
      polys.push({
        p: P.map((v) => {
          const q = v.slice(0, 8);
          q[3] = c.r;
          q[4] = c.g;
          q[5] = c.b;
          return q;
        }),
        mat: c.mat,
        cell,
      });
  };
  if (kind < TERRACE) return fieldPieces(kind - 1, p, split, put);
  const st = kind > TERRACE + 1 ? 4.5 : 2.2;
  slices(
    p,
    (x, y, z) => (y + terraceWarp(x, z)) / st,
    () => BANK,
    (P, k, up) => terracePieces(k, !up, P, split, put),
  );
}
/** Triangle whose corners differ in slope: cut exactly where the slope passes the limits of the terraces, with a strip of grass on the side of
 *  the flat fields. False when its corners belong to two farm districts. */
function bySlope(p, kinds, cell, polys) {
  const flat = kinds.filter((k) => k < TERRACE),
    base = flat[0];
  if (flat.some((k) => k !== base)) return false;
  let rest = p.map((v) => [...v, Math.hypot(v[6], v[7])]);
  for (const [lim, kind] of [
    [T1 - 0.007, base],
    [T1, 0],
    [1e9, TERRACE + 1],
  ]) {
    const [P, up] = cutF(rest, lim);
    if (P.length > 2 && area2(P) > 1e-6) {
      const q = P.map((v) => v.slice(0, 8));
      if (kind) fields(q, kind, cell, polys);
      else
        terracePieces(0, true, q, split, (R, c) =>
          polys.push({
            p: R.map((v) => {
              const o = v.slice(0, 8);
              o[3] = c.r;
              o[4] = c.g;
              o[5] = c.b;
              return o;
            }),
            mat: c.mat,
            cell,
          }),
        );
    }
    rest = up;
    if (rest.length < 3) break;
  }
  return true;
}
/** Tells the painter how far the roads are and where tracks and decks want gravel: distances on the grid of the terrain, linear in between. */
function waysOf(t, w, pad, paint) {
  const x0 = t.x0 - pad * S,
    z0 = t.z0 - pad * S,
    R = 34,
    D = new Float32Array(w * w).fill(99),
    V = new Float32Array(w * w).fill(99);
  let any = false;
  const seg = (A, ax, az, bx, bz, h) => {
    if (!Number.isFinite(ax + az + bx + bz + h)) return;
    const r = A === D ? R + h : 12 + h,
      i0 = Math.max(0, Math.ceil((Math.min(ax, bx) - r - x0) / S)),
      i1 = Math.min(w - 1, Math.floor((Math.max(ax, bx) + r - x0) / S)),
      j0 = Math.max(0, Math.ceil((Math.min(az, bz) - r - z0) / S)),
      j1 = Math.min(w - 1, Math.floor((Math.max(az, bz) + r - z0) / S)),
      dx = bx - ax,
      dz = bz - az,
      l2 = dx * dx + dz * dz || 1;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = x0 + i * S - ax,
          z = z0 + j * S - az,
          q = Math.max(0, Math.min(1, (x * dx + z * dz) / l2)),
          d = Math.hypot(x - dx * q, z - dz * q) - h,
          k = j * w + i;
        if (d < A[k]) {
          A[k] = d;
          any = true;
        }
      }
  };
  for (const e of [...(t.meta.edges || []), ...(t.meta.nb?.edges || [])]) {
    if (!(e?.p?.length > 1) || e.st === 'T') continue;
    const up = e.st === 'V' || e.st === 'B';
    for (let i = 1; i < e.p.length; i++) {
      const a = e.p[i - 1],
        b = e.p[i];
      if (up) {
        if (a[1] - t.h.at(a[0], a[2]) < 30) seg(V, a[0], a[2], b[0], b[2], (e.w || 6) / 2 + 1);
      } else seg(D, a[0], a[2], b[0], b[2], (e.w || 6) / 2 + Math.max(e.swL || 0, e.swR || 0));
    }
  }
  for (const r of [...(t.meta.rail || []), ...(t.meta.nb?.rail || [])])
    if (r?.p?.length > 1 && r.st !== 'T' && r.kind !== 'tram' && r.kind !== 'metro')
      for (let i = 1; i < r.p.length; i++)
        seg(
          V,
          r.p[i - 1][0],
          r.p[i - 1].length > 2 ? r.p[i - 1][2] : r.p[i - 1][1],
          r.p[i][0],
          r.p[i].length > 2 ? r.p[i][2] : r.p[i][1],
          (r.tracks || 2) * 2.1 + 4,
        );
  if (!any) {
    paint.ways(
      () => 99,
      () => 99,
    );
    return;
  }
  const at = (A) => (x, z) => {
    const u = Math.max(0, Math.min(w - 1.001, (x - x0) / S)),
      v = Math.max(0, Math.min(w - 1.001, (z - z0) / S)),
      i = u | 0,
      j = v | 0,
      a = u - i,
      b = v - j,
      k = j * w + i;
    return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + w] * (1 - a) + A[k + w + 1] * a) * b;
  };
  paint.ways(at(D), at(V));
}
/** Splits a convex piece by the line a -> b of a positive polygon: [inner part, outer part]. */
function split(p, a, b) {
  const nx = -(b[1] - a[1]),
    nz = b[0] - a[0],
    l = Math.hypot(nx, nz) || 1,
    d = p.map((q) => ((q[0] - a[0]) * nx + (q[2] - a[1]) * nz) / l),
    I = [],
    O = [],
    eps = 1e-4;
  for (let i = 0; i < p.length; i++) {
    const j = (i + 1) % p.length,
      c = p[i],
      q = p[j],
      e = d[i],
      f = d[j];
    if (e > -eps) I.push(c);
    if (e < eps) O.push(c);
    if ((e > eps && f < -eps) || (e < -eps && f > eps)) {
      const fwd = c[0] < q[0] || (c[0] === q[0] && c[2] < q[2]),
        A = fwd ? c : q,
        B = fwd ? q : c,
        s = fwd ? e / (e - f) : f / (f - e),
        v = A.map((x, k) => lerp(x, B[k], s));
      v[0] = rq(v[0]);
      v[2] = rq(v[2]);
      I.push(v);
      O.push(v);
    }
  }
  return [I, O];
}
const area2 = (p) => {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length];
    s += a[0] * b[2] - b[0] * a[2];
  }
  return Math.abs(s) / 2;
};
function cutHoles(polys, holes) {
  for (const { p: h, b } of holes)
    for (let k = polys.length - 1; k >= 0; k--) {
      const q = polys[k];
      if (q.cell < 0) continue;
      let x0 = 1e9,
        x1 = -1e9,
        z0 = 1e9,
        z1 = -1e9;
      for (const v of q.p) {
        x0 = Math.min(x0, v[0]);
        x1 = Math.max(x1, v[0]);
        z0 = Math.min(z0, v[2]);
        z1 = Math.max(z1, v[2]);
      }
      if (x0 >= b.x1 || x1 <= b.x0 || z0 >= b.z1 || z1 <= b.z0) continue;
      let rest = q.p;
      const parts = [];
      for (let i = 0; i < h.length && rest.length; i++) {
        const [I, O] = split(rest, h[i], h[(i + 1) % h.length]);
        if (O.length > 2 && area2(O) > 1e-7) parts.push(O);
        rest = I.length > 2 && area2(I) > 1e-7 ? I : [];
      }
      if (!rest.length) continue; // the hole does not reach this piece, keep it whole
      polys.splice(k, 1);
      for (const p of parts) polys.push({ p, mat: q.mat, cell: q.cell });
    }
}
/** Merges corner points closer than 3 mm and puts them into the edges of the neighbouring pieces (no T-junctions). */
function weld(polys) {
  const B = new Map(),
    key = (x, z) => x * 100003 + z,
    P = polys.filter((q) => q.cell >= 0),
    g = (v) => Math.floor(v / 4),
    W = 0.003;
  const find = (v) => {
    for (let x = g(v[0] - W); x <= g(v[0] + W); x++)
      for (let z = g(v[2] - W); z <= g(v[2] + W); z++)
        for (const r of B.get(key(x, z)) || []) if (Math.abs(r[0] - v[0]) < W && Math.abs(r[2] - v[2]) < W) return r;
    const k = key(g(v[0]), g(v[2])),
      r = [v[0], v[1], v[2]];
    if (!B.has(k)) B.set(k, []);
    B.get(k).push(r);
    return r;
  };
  for (const q of P) {
    const o = [];
    for (const v of q.p) {
      const r = find(v),
        l = o[o.length - 1];
      if (l && l[0] === r[0] && l[2] === r[2]) continue;
      const c = v.slice();
      c[0] = r[0];
      c[1] = r[1];
      c[2] = r[2];
      o.push(c);
    }
    while (o.length > 1 && o[0][0] === o[o.length - 1][0] && o[0][2] === o[o.length - 1][2]) o.pop();
    q.p = o;
  }
  for (const q of P) {
    const o = [];
    for (let i = 0; i < q.p.length; i++) {
      const a = q.p[i],
        b = q.p[(i + 1) % q.p.length],
        dx = b[0] - a[0],
        dz = b[2] - a[2],
        l = Math.hypot(dx, dz),
        on = [];
      o.push(a);
      for (let x = g(Math.min(a[0], b[0]) - W); x <= g(Math.max(a[0], b[0]) + W); x++)
        for (let z = g(Math.min(a[2], b[2]) - W); z <= g(Math.max(a[2], b[2]) + W); z++)
          for (const v of B.get(key(x, z)) || []) {
            const s = ((v[0] - a[0]) * dx + (v[2] - a[2]) * dz) / l,
              d = Math.abs((v[0] - a[0]) * dz - (v[2] - a[2]) * dx) / l;
            if (d < W && s > 0.001 && s < l - 0.001) on.push([s / l, v]);
          }
      on.sort((u, v) => u[0] - v[0]);
      for (const [s, v] of on) {
        const p = a.map((c, k) => lerp(c, b[k], s));
        p[0] = v[0];
        p[1] = v[1];
        p[2] = v[2];
        o.push(p);
      }
    }
    q.p = o;
  }
}
/** Cuts a convex piece where its ninth value reaches lv: [below, above]. */
function cutF(P, lv) {
  const A = [],
    B = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[i],
      b = P[(i + 1) % P.length],
      da = a[8] - lv,
      db = b[8] - lv;
    if (da <= 0) A.push(a);
    if (da >= 0) B.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const lo = da < 0 ? a : b,
        up = da < 0 ? b : a,
        s = (lv - lo[8]) / (up[8] - lo[8]),
        q = lo.map((v, k) => lerp(v, up[k], s));
      q[0] = rq(q[0]);
      q[2] = rq(q[2]);
      q[8] = lv;
      A.push(q);
      B.push(q);
    }
  }
  return [A, B];
}
/** Slices a piece along the levels of f(x, y, z), taken as linear between its corners: at every whole k and at k + part(k).
 *  put(piece, k, above k + part?) */
function slices(p, level, part, put) {
  const f = p.map((v) => level(v[0], v[1], v[2])),
    hi = Math.max(...f);
  let rest = p.map((v, i) => [...v, f[i]]);
  const give = (P, k, up) => {
    if (P.length > 2 && area2(P) > 1e-6) put(P, k, up);
  };
  for (let k = Math.floor(Math.min(...f)); k <= hi && rest.length > 2; k++) {
    const sm = part(k),
      [a, d] = cutF(rest, k + 1);
    if (sm < 1) {
      const [b, c] = cutF(a, k + sm);
      give(b, k, false);
      give(c, k, true);
    } else give(a, k, false);
    rest = d;
  }
}
/** Rock: coloured layers. */
function strata(p, cell, polys) {
  slices(
    p,
    (x, y, z) => (y + strataWarp(x, z)) / STRATA,
    strataSeam,
    (P, k, dark) => {
      const c = strataColor(k, dark),
        m = 0.5;
      polys.push({
        p: P.map((v) => {
          const q = v.slice(0, 8);
          q[3] = lerp(v[3], c >> 16, m);
          q[4] = lerp(v[4], (c >> 8) & 255, m);
          q[5] = lerp(v[5], c & 255, m);
          return q;
        }),
        mat: M.PLAIN,
        cell,
      });
    },
  );
}
/** Triangulates a piece that is convex but for points in the middle of its edges (up to 3 mm off the line after welding).
 *  Of all triangulations it takes the one whose worst triangle is best: no edge point is lost, so the fit to the neighbour stays. */
function emit(mb, { p, mat }, put) {
  const n = p.length,
    id = p.map((v) => put(v[0], v[1], v[2], v[3], v[4], v[5], mat, v[6], v[7]));
  if (n < 3) return;
  const shape = (a, b, c) => {
    const ar = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
      e = Math.max(
        (b[0] - a[0]) ** 2 + (b[2] - a[2]) ** 2,
        (c[0] - b[0]) ** 2 + (c[2] - b[2]) ** 2,
        (c[0] - a[0]) ** 2 + (c[2] - a[2]) ** 2,
      );
    return ar / (e || 1);
  };
  if (n === 3) {
    if (shape(p[0], p[1], p[2]) > 1e-9) mb.i3(id[0], id[1], id[2]);
    return;
  }
  const Q = new Float64Array(n * n).fill(1e9),
    T = new Uint8Array(n * n); // best worst shape of the part i..j and its middle corner
  for (let d = 2; d < n; d++)
    for (let i = 0; i + d < n; i++) {
      const j = i + d;
      let q = -1e9,
        t = i + 1;
      for (let k = i + 1; k < j; k++) {
        const m = Math.min(Q[i * n + k], Q[k * n + j]);
        if (m <= q) continue;
        const s = Math.min(m, shape(p[i], p[k], p[j]));
        if (s > q) {
          q = s;
          t = k;
        }
      }
      Q[i * n + j] = q;
      T[i * n + j] = t;
    }
  const go = (i, j) => {
    if (j - i < 2) return;
    const k = T[i * n + j];
    if (shape(p[i], p[k], p[j]) > 1e-9) mb.i3(id[i], id[k], id[j]);
    go(i, k);
    go(k, j);
  };
  go(0, n - 1);
}
/** lod 2: 20 m blocks that are flat in height and colour become two triangles. A border point stays when either side needs it. */
function merged(mb, n, w, Y, C, vert) {
  const m = n >> 1,
    ok = new Uint8Array(m * m),
    near = (k, a, b) =>
      Math.abs(Y[k] * 2 - Y[a] - Y[b]) < 0.1 &&
      Math.abs(C[k * 3] * 2 - C[a * 3] - C[b * 3]) < 15 &&
      Math.abs(C[k * 3 + 2] * 2 - C[a * 3 + 2] - C[b * 3 + 2]) < 19;
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const a = 2 * j * w + 2 * i,
        b = a + 2,
        c = a + 2 * w,
        d = c + 2;
      ok[j * m + i] =
        near(a + 1, a, b) && near(a + w, a, c) && near(b + w, b, d) && near(c + 1, c, d) && near(a + w + 1, a, d)
          ? 1
          : 0;
    }
  const good = (i, j) => i >= 0 && j >= 0 && i < m && j < m && ok[j * m + i];
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const k = 2 * j * w + 2 * i;
      if (!ok[j * m + i]) {
        for (const q of [k, k + 1, k + w, k + w + 1]) {
          mb.i3(vert(q), vert(q + w), vert(q + w + 1));
          mb.i3(vert(q), vert(q + w + 1), vert(q + 1));
        }
        continue;
      }
      const L = [k];
      if (!good(i - 1, j)) L.push(k + w);
      L.push(k + 2 * w);
      if (!good(i, j + 1)) L.push(k + 2 * w + 1);
      L.push(k + 2 * w + 2);
      if (!good(i + 1, j)) L.push(k + w + 2);
      L.push(k + 2);
      if (!good(i, j - 1)) L.push(k + 1);
      if (L.length === 4) {
        mb.i3(vert(L[0]), vert(L[1]), vert(L[2]));
        mb.i3(vert(L[0]), vert(L[2]), vert(L[3]));
      } else {
        const c = vert(k + w + 1);
        for (let q = 0; q < L.length; q++) mb.i3(c, vert(L[q]), vert(L[(q + 1) % L.length]));
      }
    }
}
/** Curtain along the border of the cell, facing outwards, lit like the ground above it. */
function skirts(t, n, w, pad, Y, C, MT, put, mb, depth, holes) {
  const at = (i, j) => (j + pad) * w + i + pad,
    seg = (i0, j0, i1, j1) => {
      const a = at(i0, j0),
        b = at(i1, j1),
        P = [t.x0 + i0 * S, t.z0 + j0 * S],
        R = [t.x0 + i1 * S, t.z0 + j1 * S],
        nx = (P[1] - R[1]) / S,
        nz = (R[0] - P[0]) / S;
      for (const [u, v] of outside(P, R, holes)) {
        const q = (f, dy) =>
            put(
              lerp(P[0], R[0], f),
              lerp(Y[a], Y[b], f) - dy,
              lerp(P[1], R[1], f),
              ...[0, 1, 2].map((c) => lerp(C[a * 3 + c], C[b * 3 + c], f)),
              MT[a],
              -nx,
              -nz,
            ),
          A = q(u, depth),
          B = q(v, depth),
          D = q(v, 0),
          E = q(u, 0);
        mb.i3(A, B, D);
        mb.i3(A, D, E);
      }
    };
  for (let i = 0; i < n; i++) {
    seg(i, n, i + 1, n);
    seg(i + 1, 0, i, 0);
    seg(n, i + 1, n, i);
    seg(0, i, 0, i + 1);
  }
}
/** Parts of the segment P-R (0..1) that lie outside all holes. */
function outside(P, R, holes) {
  let L = [[0, 1]];
  for (const { p } of holes) {
    let a = 0,
      b = 1;
    for (let i = 0; i < p.length; i++) {
      const u = p[i],
        v = p[(i + 1) % p.length],
        nx = -(v[1] - u[1]),
        nz = v[0] - u[0],
        d0 = (P[0] - u[0]) * nx + (P[1] - u[1]) * nz,
        d1 = (R[0] - u[0]) * nx + (R[1] - u[1]) * nz;
      if (d0 <= 0 && d1 <= 0) {
        b = -1;
        break;
      }
      if (d0 < 0) a = Math.max(a, d0 / (d0 - d1));
      else if (d1 < 0) b = Math.min(b, d0 / (d0 - d1));
    }
    if (b - a > 1e-4)
      L = L.flatMap(([s, e]) =>
        b <= s || a >= e
          ? [[s, e]]
          : [
              [s, Math.max(s, a)],
              [Math.min(e, b), e],
            ].filter((q) => q[1] - q[0] > 1e-3),
      );
  }
  return L;
}
