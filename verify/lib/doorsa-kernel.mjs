// Kernel of verify/checks/doorsa.mjs. The doors are judged by judge() of doors-kernel.mjs, but on the lot together with the real ground under it; the foundations have their own test here.
import { mesh, judge, doors, init as init0 } from './doors-kernel.mjs';
import { lotOf } from './lods-kernel.mjs';
import { at } from './land.mjs';
import { openGround, groundAt } from '../../core/ground.js';
export const init = init0;
/** Height of the real ground in the frame of the lot: the surface of its block (it = item of blocks.skt), or the open terrain where the block has none (it = null) or the lot reaches over its border. */
const groundOf = (Tm, b, it) => {
  const c = Math.cos(b.yaw),
    s = Math.sin(b.yaw),
    G = it && openGround(it);
  return (x, z) => {
    const X = b.x + x * c + z * s,
      Z = b.z - x * s + z * c,
      y = G ? groundAt(G, X, Z) : null;
    return (y === null || !isFinite(y) || y < -1e8 ? at(Tm, X, Z) : y) - b.y;
  };
};
/** The lot with the ground under it as triangles of one metre. */
function withGround({ P, T, n }, b, g) {
  for (let t = 0; t < n; t++)
    if (T[t] && T[t] < 8) {
      const o = t * 9,
        u = [P[o + 3] - P[o], P[o + 5] - P[o + 2]],
        v = [P[o + 6] - P[o], P[o + 8] - P[o + 2]];
      if (
        Math.max(P[o + 1], P[o + 4], P[o + 7]) - Math.min(P[o + 1], P[o + 4], P[o + 7]) < 0.01 &&
        Math.abs(u[0] * v[1] - u[1] * v[0]) < 0.12
      ) {
        P[o + 3] = P[o + 6] = P[o];
        P[o + 4] = P[o + 7] = P[o + 1];
        P[o + 5] = P[o + 8] = P[o + 2];
      }
    } // the narrow tops of handles, bars and letter boxes of a door are no floor
  const W = Math.ceil(b.w),
    D = Math.ceil(b.d),
    Q = new Float32Array((n + W * D * 2) * 9),
    U = new Uint8Array(n + W * D * 2);
  Q.set(P.subarray(0, n * 9));
  U.set(T.subarray(0, n));
  let o = n * 9;
  const X = (i) => (i / W - 0.5) * b.w,
    Z = (j) => (j / D - 0.5) * b.d,
    v = (i, j) => {
      const x = X(i),
        z = Z(j);
      Q[o++] = x;
      Q[o++] = g(x, z);
      Q[o++] = z;
    };
  for (let j = 0; j < D; j++)
    for (let i = 0; i < W; i++) {
      v(i, j);
      v(i, j + 1);
      v(i + 1, j);
      v(i + 1, j);
      v(i, j + 1);
      v(i + 1, j + 1);
    }
  return { P: Q, T: U, n: n + W * D * 2 };
}
/** Walls (triangles at least 2 m tall with a level lower edge of 1.2 m or more) that end above the ground although nothing carries or closes them: no floor, roof or underside at the lower edge, no wall that goes on below it, and one can look under it from outside. Only lower edges up to 1.2 m over the base of the lot: what begins higher up belongs to upper storeys and roofs. */
export function hanging({ P, M, n }, b, g, lim) {
  // M: materials; leaves (23) are no wall
  const V = [],
    HZ = [];
  let worst = { h: 0 };
  for (let t = 0; t < n; t++) {
    if (M?.[t] === 23) continue;
    const o = t * 9,
      x1 = P[o + 3] - P[o],
      y1 = P[o + 4] - P[o + 1],
      z1 = P[o + 5] - P[o + 2],
      x2 = P[o + 6] - P[o],
      y2 = P[o + 7] - P[o + 1],
      z2 = P[o + 8] - P[o + 2],
      nx = y1 * z2 - z1 * y2,
      ny = z1 * x2 - x1 * z2,
      nz = x1 * y2 - y1 * x2,
      l = Math.hypot(nx, ny, nz);
    if (l < 1e-6) continue;
    (Math.abs(ny) < 0.2 * l ? V : HZ).push([
      o,
      nx / l,
      nz / l,
      Math.min(P[o + 1], P[o + 4], P[o + 7]),
      Math.max(P[o + 1], P[o + 4], P[o + 7]),
      l / 2,
    ]);
  }
  const over = (o, x, z) => {
    const x0 = P[o],
      z0 = P[o + 2],
      ax = P[o + 3] - x0,
      az = P[o + 5] - z0,
      bx = P[o + 6] - x0,
      bz = P[o + 8] - z0,
      d = ax * bz - bx * az;
    if (Math.abs(d) < 1e-7) return null;
    const f = ((x - x0) * bz - bx * (z - z0)) / d,
      h = (ax * (z - z0) - (x - x0) * az) / d;
    return f < -0.02 || h < -0.02 || f + h > 1.02
      ? null
      : P[o + 1] + f * (P[o + 4] - P[o + 1]) + h * (P[o + 7] - P[o + 1]);
  };
  const seg = (o, x, z, y) => {
    for (const [a, c] of [
      [0, 3],
      [3, 6],
      [6, 0],
    ]) {
      const dx = P[o + c] - P[o + a],
        dz = P[o + c + 2] - P[o + a + 2],
        q = dx * dx + dz * dz;
      if (q < 0.04) continue;
      const k = Math.max(0, Math.min(1, ((x - P[o + a]) * dx + (z - P[o + a + 2]) * dz) / q));
      if (Math.hypot(P[o + a] + dx * k - x, P[o + a + 2] + dz * k - z) < 0.3) return true;
    }
    return false;
  };
  // can one look under the edge from outside? Eight level rays from just below it: one that leaves the lot without meeting a wall or a flight of steps is enough
  const open = (x, z, y) => {
    for (let a = 0; a < 8; a++) {
      const dx = Math.cos(a * 0.7854 + 0.1),
        dz = Math.sin(a * 0.7854 + 0.1);
      const hit = ([p, , , y0, y1]) => y0 < y && y1 > y && cross(p, x, z, dx, dz, y);
      if (!V.some(hit) && !HZ.some(hit)) return true;
    }
    return false;
  };
  const cross = (o, x, z, dx, dz, y) => {
    const q = [];
    for (const [a, c] of [
      [0, 3],
      [3, 6],
      [6, 0],
    ]) {
      const ya = P[o + a + 1],
        yc = P[o + c + 1];
      if (ya < y === yc < y) continue;
      const k = (y - ya) / (yc - ya);
      q.push([P[o + a] + (P[o + c] - P[o + a]) * k, P[o + a + 2] + (P[o + c + 2] - P[o + a + 2]) * k]);
    }
    if (q.length < 2) return false;
    const [A, B] = q,
      ex = B[0] - A[0],
      ez = B[1] - A[1],
      d = dx * ez - dz * ex;
    if (Math.abs(d) < 1e-9) return false;
    const t = ((A[0] - x) * ez - (A[1] - z) * ex) / d,
      u = ((A[0] - x) * dz - (A[1] - z) * dx) / d;
    return t > 0.001 && u > -0.01 && u < 1.01;
  };
  for (const [o, nx, nz, lo, hi] of V) {
    if (hi - lo < 2 || lo > 1.2) continue;
    for (const [a, c] of [
      [0, 3],
      [3, 6],
      [6, 0],
    ]) {
      if (P[o + a + 1] > lo + 0.02 || P[o + c + 1] > lo + 0.02) continue;
      const L = Math.hypot(P[o + c] - P[o + a], P[o + c + 2] - P[o + a + 2]);
      if (L < 1.2) continue;
      for (const k of [0.25, 0.5, 0.75]) {
        const x = P[o + a] + (P[o + c] - P[o + a]) * k,
          z = P[o + a + 2] + (P[o + c + 2] - P[o + a + 2]) * k;
        if (Math.abs(x) > b.w / 2 + 0.3 || Math.abs(z) > b.d / 2 + 0.3) continue;
        let G = z > b.d / 2 - 0.3 ? Math.min(b.front, g(x, z)) : g(x, z);
        if (lo - G < lim || lo - G <= worst.h) continue;
        for (const [p, , , y0, y1] of HZ)
          if (y1 > G && y0 < lo) {
            const y = over(p, x + nx * 0.05, z + nz * 0.05);
            if (y !== null && y > G && y < lo + 0.01) G = y;
          }
        /* the surface of the lot below the edge */ const h = lo - G;
        if (h < lim || h <= worst.h) continue;
        if (
          HZ.some(
            ([p, , , y0, y1]) =>
              y0 < lo + 0.6 &&
              y1 > lo - 0.3 &&
              [0.06, -0.06, -0.3].some((e) => {
                const y = over(p, x + nx * e, z + nz * e);
                return y !== null && y > lo - 0.3 && y < lo + 0.6;
              }),
          )
        )
          continue; // a floor, a roof or an underside at the lower edge
        if (V.some(([p, , , y0, y1]) => p !== o && y0 < lo - 0.1 && y1 > lo - 0.1 && seg(p, x, z, lo))) continue;
        if (!open(x, z, lo - Math.min(0.3, h * 0.5))) continue;
        if (
          h < 3.5 &&
          [a, c].every((e) =>
            V.some(
              ([p, , , y0, y1]) => p !== o && y0 < G + 0.2 && y1 > lo - 0.05 && seg(p, P[o + e], P[o + e + 2], lo),
            ),
          )
        )
          continue;
        /* an opening between two walls or pillars that stand on the ground */ worst = { h, x, z, y: lo };
      }
    }
  }
  return worst;
}
export function job(J, sh) {
  const R = [];
  for (const [k, i] of J.lots.entries()) {
    const b = lotOf(sh, i),
      g = groundOf(sh.Tm, b, J.items[k]);
    try {
      const m = mesh(b, 0),
        mg = withGround({ ...m, P: m.P.slice() }, b, g),
        { out, s } = judge(b, mg);
      for (const lod of [0, 1, 2]) {
        const k = hanging(lod ? mesh(b, lod) : m, b, g, lod ? 0.5 : 0.1);
        if (k.h)
          out.push({
            kind: `wall ends above the ground, lod ${lod}`,
            what: `at ${k.x.toFixed(1)}, ${k.z.toFixed(1)}, lower edge ${k.y.toFixed(2)}`,
            v: k.h,
          });
      }
      let hi = -1e9,
        lo = 1e9;
      for (const u of [-0.5, 0, 0.5])
        for (const v of [-0.5, 0, 0.5]) {
          const h = g(u * b.w, v * b.d);
          hi = Math.max(hi, h);
          lo = Math.min(lo, h);
        }
      if (!s.ground && s.dock + s.upper === 0) s.none = 1;
      const r = {
        id: J.id,
        i,
        at: [b.x, b.z],
        size: `${b.w.toFixed(1)}x${b.d.toFixed(1)} front ${b.front.toFixed(2)} drop ${b.drop.toFixed(2)} flags ${b.flags}`,
        lo,
        hi,
        out,
        s,
      };
      R.push(r);
      if (J.plant) {
        // three faults on a copy in memory: doors 0.9 m higher, a wall along the street, everything below -0.05 m taken away (on a lot whose ground falls away)
        const raise = { ...mg, P: mg.P.slice() };
        for (let t = 0; t < mg.n; t++) if (mg.T[t] && mg.T[t] < 8) for (const k of [1, 4, 7]) raise.P[t * 9 + k] += 0.9;
        const z = b.d / 2 - 0.1,
          X = b.w / 2 + 1.6,
          wall = [-X, -5, z, X, -5, z, X, 4, z, -X, -5, z, X, 4, z, -X, 4, z],
          P = new Float32Array(mg.n * 9 + 18),
          T = new Uint8Array(mg.n + 2);
        P.set(mg.P);
        P.set(wall, mg.n * 9);
        T.set(mg.T);
        const cut = { ...m, P: m.P.slice() };
        for (let t = 0; t < m.n; t++) {
          const ys = [1, 4, 7].map((k) => m.P[t * 9 + k]);
          if (Math.max(...ys) < 0.5) for (let k = 0; k < 9; k++) cut.P[t * 9 + k] = 0;
          else for (const k of [1, 4, 7]) if (cut.P[t * 9 + k] < 0) cut.P[t * 9 + k] = 0;
        }
        const c = (x, k) => x.out.filter((o) => o.kind.startsWith(k)).length,
          now = c(r, 'door in the air');
        r.plant = {
          raised: s.ground ? ((q) => c(q, 'door in the air') > now || q.s.reached < s.reached)(judge(b, raise)) : null,
          walled:
            s.reached && !doors(m).some((d) => d.hi[2] > b.d / 2 - 1.5)
              ? judge({ ...b, flags: 0 }, { P, T, n: mg.n + 2 }).s.reached === 0
              : null,
          cut: lo < -1.2 ? hanging(cut, b, g, 0.1).h > 0.1 : null,
        };
      }
    } catch (e) {
      R.push({
        id: J.id,
        i,
        at: [b.x, b.z],
        size: '',
        out: [{ kind: 'thrown', what: String(e).slice(0, 80), v: 1 }],
        s: {},
      });
    }
  }
  return R;
}
