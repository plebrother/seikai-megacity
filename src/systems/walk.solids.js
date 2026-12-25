// What stops and what carries a walker on a lot, read from the very triangles that are drawn: garden walls, hedges, fences, parked cars, trees and house walls
// on one side, yards, paths, squares and front steps on the other. Pure JS (worker and node).
//   lotSolids(reg, props, record) -> { s: Float32Array [u0, v0, u1, v1, top]..., f: Float32Array [u0, v0, u1, v1, y]... }
// Everything in the frame of the lot (u along the street, v towards it, y from the lot base). What cannot be reached from the edge of the lot (inside of
// houses, closed yards) is solid. A raster of 0.15 m cells (larger on very large lots) is filled, then cells of one kind are joined to rectangles.
import { MeshBuilder } from '../../core/meshbuilder.js';
import { Rng, hashStr } from '../../core/rng.js';
import { buildArchetype } from '../engine/build.js';
const { floor, ceil, min, max, abs, hypot, round, sqrt } = Math,
  CELL = 0.15,
  MOST = 160000,
  PORCH = 0.36,
  RISE = 0.3,
  HEAD = 1.75,
  NONE = -1e6,
  HIGH = 2.4;
const mb = new MeshBuilder(65536),
  kept = new Map();
let N = 0,
  M = 0,
  gu = 1,
  gv = 1,
  U0 = 0,
  V0 = 0,
  Y = new Float32Array(0),
  T = new Float32Array(0),
  K = new Uint8Array(0),
  Q = new Int32Array(0);
/** Triangles of a prop (the plain version for the distance is enough) or null. */
function shape(props, id) {
  let g = kept.get(id);
  if (g !== undefined) return g;
  const d = props?.get(id);
  g = null;
  if (d)
    try {
      for (const lod of [1, 0]) {
        const m = new MeshBuilder(1024);
        d.build(m, lod, new Rng(hashStr(id)));
        if (m.ni) {
          g = { p: m.pos.slice(0, m.nv * 3), i: m.idx.slice(0, m.ni) };
          break;
        }
      }
    } catch {
      g = null;
    }
  kept.set(id, g);
  return g;
}
/** One triangle: pass 0 collects floors, pass 1 obstacles above them. */
function tri(pass, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const lo = min(ay, by, cy),
    hi = max(ay, by, cy);
  if (lo > HEAD + PORCH) return;
  const ux = bx - ax,
    uy = by - ay,
    uz = bz - az,
    vx = cx - ax,
    vy = cy - ay,
    vz = cz - az,
    nx = uy * vz - uz * vy,
    ny = uz * vx - ux * vz,
    nz = ux * vy - uy * vx,
    l = sqrt(nx * nx + ny * ny + nz * nz);
  if (l < 1e-7) return;
  const f = ny / l;
  if (abs(f) < 0.25) {
    // upright: a line in the plan
    if (!pass) return;
    let px = ax,
      pz = az,
      qx = bx,
      qz = bz,
      m = hypot(bx - ax, bz - az);
    const a = hypot(cx - bx, cz - bz),
      b = hypot(ax - cx, az - cz);
    if (a > m) {
      m = a;
      px = bx;
      pz = bz;
      qx = cx;
      qz = cz;
    }
    if (b > m) {
      m = b;
      px = cx;
      pz = cz;
      qx = ax;
      qz = az;
    }
    const n = ceil(m / (min(gu, gv) * 0.5)) || 1;
    for (let k = 0; k <= n; k++) {
      const i = floor((px + ((qx - px) * k) / n - U0) / gu),
        j = floor((pz + ((qz - pz) * k) / n - V0) / gv);
      if (i >= 0 && j >= 0 && i < N && j < M) mark(j * N + i, lo, hi);
    }
    return;
  }
  if (!pass && (f < 0.64 || lo > PORCH || abs(ny) < 0.16)) return;
  const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
  if (abs(d) < 1e-9) return;
  const e = pass ? 0.5 : 0.02,
    i0 = max(0, ceil((min(ax, bx, cx) - U0) / gu - 0.5 - e)),
    i1 = min(N - 1, floor((max(ax, bx, cx) - U0) / gu - 0.5 + e)),
    j0 = max(0, ceil((min(az, bz, cz) - V0) / gv - 0.5 - e)),
    j1 = min(M - 1, floor((max(az, bz, cz) - V0) / gv - 0.5 + e)),
    g = pass ? -0.02 : -1e-3;
  for (let j = j0; j <= j1; j++) {
    const z = V0 + (j + 0.5) * gv;
    for (let i = i0; i <= i1; i++) {
      const x = U0 + (i + 0.5) * gu,
        p = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d,
        q = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d,
        r = 1 - p - q;
      if (p < g || q < g || r < g) continue;
      const y = p * ay + q * by + r * cy,
        c = j * N + i;
      if (pass) mark(c, y, y);
      else if (y <= PORCH && y > Y[c]) Y[c] = y;
    }
  }
}
const mark = (c, lo, hi) => {
  const y = Y[c] > NONE ? Y[c] : 0;
  if (hi > y + RISE && lo < y + HEAD) {
    K[c] = 1;
    if (hi > T[c]) T[c] = hi;
  }
};
/** Joins cells of one class (cls(c) >= 0, anyone may cover -2) to rectangles: greedy, along u first. */
function join(cls, out, val) {
  const done = K2.fill(0, 0, N * M);
  for (let j = 0; j < M; j++)
    for (let i = 0; i < N; i++) {
      const c = j * N + i,
        a = cls(c);
      if (done[c] || a < 0) continue;
      const fits = (q) => !done[q] && (cls(q) === a || cls(q) === -2);
      let e = i + 1;
      while (e < N && fits(j * N + e)) e++;
      let last = e - 1;
      while (last > i && cls(j * N + last) === -2) last--;
      e = last + 1;
      let h = j + 1;
      for (; h < M; h++) {
        let ok = true,
          own = false;
        for (let q = h * N + i; q < h * N + e; q++) {
          if (!fits(q)) {
            ok = false;
            break;
          }
          if (cls(q) === a) own = true;
        }
        if (!ok || !own) break;
      }
      for (let y = j; y < h; y++) for (let q = y * N + i; q < y * N + e; q++) done[q] = 1;
      out.push(U0 + i * gu, V0 + j * gv, U0 + e * gu, V0 + h * gv, val(a));
    }
}
let K2 = new Uint8Array(0);
export function lotSolids(reg, props, b) {
  const a = reg.byId.get(b.arch);
  if (!a) return null;
  const P = [];
  mb.reset();
  mb.io = {
    inst(id, x, y, z, yaw = 0, scale = 1) {
      const m = mb.m;
      P.push(
        id,
        m[0] * x + m[1] * y + m[2] * z + m[3],
        m[4] * x + m[5] * y + m[6] * z + m[7],
        m[8] * x + m[9] * y + m[10] * z + m[11],
        yaw + Math.atan2(m[2], m[0]),
        scale,
      );
    },
  };
  buildArchetype(a, b, mb, 0);
  mb.io = null;
  const g = max(CELL, sqrt((b.w * b.d) / MOST));
  N = max(4, ceil(b.w / g));
  M = max(4, ceil(b.d / g));
  gu = b.w / N;
  gv = b.d / M;
  U0 = -b.w / 2;
  V0 = -b.d / 2;
  const n = N * M;
  if (Y.length < n) {
    Y = new Float32Array(n);
    T = new Float32Array(n);
    K = new Uint8Array(n);
    K2 = new Uint8Array(n);
    Q = new Int32Array(n);
  }
  Y.fill(NONE, 0, n);
  T.fill(0, 0, n);
  K.fill(0, 0, n);
  const p = mb.pos,
    I = mb.idx;
  for (let pass = 0; pass < 2; pass++) {
    for (let t = 0; t < mb.ni; t += 3) {
      const i = I[t] * 3,
        j = I[t + 1] * 3,
        k = I[t + 2] * 3;
      tri(pass, p[i], p[i + 1], p[i + 2], p[j], p[j + 1], p[j + 2], p[k], p[k + 1], p[k + 2]);
    }
    if (!pass)
      for (let r = 0; r < 2; r++)
        for (let j = 0; j < M; j++)
          for (let i = 0; i < N; i++) {
            const c = j * N + i;
            if (Y[c] > NONE) continue;
            const v = max(
              i ? Y[c - 1] : NONE,
              i < N - 1 ? Y[c + 1] : NONE,
              j ? Y[c - N] : NONE,
              j < M - 1 ? Y[c + N] : NONE,
            );
            if (v > NONE) Y[c] = v;
          }
  } // seams between two slabs
  for (let o = 0; o < P.length; o += 6) {
    const q = shape(props, P[o]);
    if (!q || abs(P[o + 1]) > b.w || abs(P[o + 3]) > b.d) continue;
    const c = Math.cos(P[o + 4]) * P[o + 5],
      s = Math.sin(P[o + 4]) * P[o + 5],
      X = (i) => P[o + 1] + q.p[i] * c + q.p[i + 2] * s,
      H = (i) => P[o + 2] + q.p[i + 1] * P[o + 5],
      Z = (i) => P[o + 3] - q.p[i] * s + q.p[i + 2] * c;
    for (let t = 0; t < q.i.length; t += 3) {
      const i = q.i[t] * 3,
        j = q.i[t + 1] * 3,
        k = q.i[t + 2] * 3;
      tri(1, X(i), H(i), Z(i), X(j), H(j), Z(j), X(k), H(k), Z(k));
    }
  }
  // from the edge of the lot inwards: K 0 free but not reached, 1 obstacle, 2 reached
  let e = 0;
  const go = (c) => {
    if (!K[c]) {
      K[c] = 2;
      Q[e++] = c;
    }
  };
  for (let i = 0; i < N; i++) {
    go(i);
    go((M - 1) * N + i);
  }
  for (let j = 0; j < M; j++) {
    go(j * N);
    go(j * N + N - 1);
  }
  for (let h = 0; h < e; h++) {
    const c = Q[h],
      i = c % N;
    if (i) go(c - 1);
    if (i < N - 1) go(c + 1);
    if (c >= N) go(c - N);
    if (c < n - N) go(c + N);
  }
  for (let c = 0; c < n; c++)
    if (!K[c]) {
      let h = 0,
        t = Infinity,
        up = 0,
        near = 0;
      e = 0;
      K[c] = 3;
      Q[e++] = c;
      for (; h < e; h++) {
        const q = Q[h],
          i = q % N;
        for (const [ok, w] of [
          [i > 0, q - 1],
          [i < N - 1, q + 1],
          [q >= N, q - N],
          [q < n - N, q + N],
        ]) {
          if (!ok) continue;
          if (!K[w]) {
            K[w] = 3;
            Q[e++] = w;
          } else if (K[w] === 1) {
            near++;
            if (T[w] > HIGH) up++;
            t = min(t, max(T[w], RISE));
          }
        }
      }
      if (up * 2 >= near) t = b.h;
      for (h = 0; h < e; h++) T[Q[h]] = t;
    } // inside of a house: as high as it, closed yard: as high as its fence
  const S = [],
    F = [],
    step = (c) => (T[c] > HIGH ? 99 : round(max(T[c], (Y[c] > NONE ? Y[c] : 0) + 0.5) / 0.25));
  join(
    (c) => (K[c] & 1 ? step(c) : -1),
    S,
    (v) => (v === 99 ? max(b.h, HIGH) : v * 0.25),
  );
  join(
    (c) => (K[c] & 1 ? -2 : Y[c] > NONE ? round((Y[c] + 60) / 0.02) : -1),
    F,
    (v) => v * 0.02 - 60,
  );
  return { s: Float32Array.from(S), f: Float32Array.from(F) };
}
