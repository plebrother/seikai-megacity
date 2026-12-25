// Worker side of stage 55: heights of the terrain grid for a band of rows. Under roads, sidewalks and block grounds the terrain stays below the
// paved surface everywhere, also between the grid points; beyond them it blends back into the natural relief.
import { HM, LAYER } from '../../core/constants.js';
let S = null;
export function init(sh) {
  S = sh;
}
const FADE = 34,
  CELL_D = 14.2; // a triangle of the terrain grid reaches this far from its corners
export function job(q) {
  return q.fix ? settle(q) : fit(q);
}
/** Lowest height of the plane piece (corners A, B, C with y = pl(x, z)) inside the 20 m square around a grid point, Infinity when it does not reach in there. */
const CL = [new Float64Array(24), new Float64Array(24)];
function lowest(x, z, ax, az, bx, bz, cx, cz, y0, gx, gz) {
  let P = CL[0],
    Q = CL[1],
    n = 3;
  P[0] = ax - x;
  P[1] = az - z;
  P[2] = bx - x;
  P[3] = bz - z;
  P[4] = cx - x;
  P[5] = cz - z;
  for (let s = 0; s < 4; s++) {
    const k = s >> 1,
      g = s & 1 ? -1 : 1;
    let m = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n,
        a = 10 - g * P[i * 2 + k],
        b = 10 - g * P[j * 2 + k];
      if (a >= 0) {
        Q[m * 2] = P[i * 2];
        Q[m * 2 + 1] = P[i * 2 + 1];
        m++;
      }
      if (a >= 0 !== b >= 0) {
        const t = a / (a - b);
        Q[m * 2] = P[i * 2] + (P[j * 2] - P[i * 2]) * t;
        Q[m * 2 + 1] = P[i * 2 + 1] + (P[j * 2 + 1] - P[i * 2 + 1]) * t;
        m++;
      }
    }
    if (!m) return Infinity;
    [P, Q] = [Q, P];
    n = m;
  }
  let y = Infinity;
  for (let i = 0; i < n; i++) y = Math.min(y, y0 + gx * (P[i * 2] + x - ax) + gz * (P[i * 2 + 1] + z - az));
  return y;
}
/** Last pass, exact: where a triangle of the terrain grid still reaches above a piece of block ground, its corners go down, first those hidden under blocks.
 *  Heights only fall, so one pass over all pieces is enough. Rows of quads j0 .. j1 - 1; bands that share a row of points must not run at the same time. */
const GAP = 0.15,
  DEEP = 5,
  A = new Float64Array(48),
  B = new Float64Array(48);
function settle(q) {
  return lower(q, S.TS) + (S.XS ? lower(q, S.XS) : 0);
}
function lower({ j0, j1 }, TS) {
  const { T, W, IN } = S,
    n = HM.n,
    h = 24000,
    Z0 = j0 * 10 - h,
    Z1 = j1 * 10 - h;
  let hits = 0;
  for (let s = 0; s < TS.length; s += 9) {
    const az = TS[s + 1],
      bz = TS[s + 4],
      cz = TS[s + 7],
      z0 = Math.min(az, bz, cz),
      z1 = Math.max(az, bz, cz);
    if (z0 >= Z1 || z1 <= Z0) continue;
    const ax = TS[s],
      ay = TS[s + 2],
      bx = TS[s + 3],
      by = TS[s + 5],
      cx = TS[s + 6],
      cy = TS[s + 8],
      D = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    if (Math.abs(D) < 0.02) continue;
    const gx = ((by - ay) * (cz - az) - (cy - ay) * (bz - az)) / D,
      gz = ((cy - ay) * (bx - ax) - (by - ay) * (cx - ax)) / D,
      at = (x, z) => ay + gx * (x - ax) + gz * (z - az);
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) + h) / 10)),
      i1 = Math.min(n - 2, Math.floor((Math.max(ax, bx, cx) + h) / 10)),
      J0 = Math.max(j0, Math.floor((z0 + h) / 10)),
      J1 = Math.min(j1 - 1, n - 2, Math.floor((z1 + h) / 10));
    for (let j = J0; j <= J1; j++)
      for (let i = i0; i <= i1; i++)
        for (let up = 0; up < 2; up++) {
          // the two triangles of a quad: (k, k + 1, k + n + 1) and (k, k + n, k + n + 1)
          const x = i * 10 - h,
            z = j * 10 - h,
            k = j * n + i,
            K = [k, up ? k + n : k + 1, k + n + 1],
            Y = [at(x, z), up ? at(x, z + 10) : at(x + 10, z), at(x + 10, z + 10)];
          if (T[K[0]] <= Y[0] - GAP && T[K[1]] <= Y[1] - GAP && T[K[2]] <= Y[2] - GAP) continue;
          let P = A,
            Q = B,
            m = 3;
          [
            [ax, az],
            [bx, bz],
            [cx, cz],
          ].forEach(([u, v], q) => {
            const a = (u - x) / 10,
              b = (v - z) / 10;
            P[q * 3] = 1 - (up ? b : a);
            P[q * 3 + 1] = up ? b - a : a - b;
            P[q * 3 + 2] = up ? a : b;
          }); // weights of the three corners
          for (let e = 0; e < 3 && m; e++) {
            let o = 0;
            for (let q = 0; q < m; q++) {
              const r = (q + 1) % m,
                a = P[q * 3 + e],
                b = P[r * 3 + e];
              if (a >= 0) {
                for (let c = 0; c < 3; c++) Q[o * 3 + c] = P[q * 3 + c];
                o++;
              }
              if (a >= 0 !== b >= 0) {
                const t = a / (a - b);
                for (let c = 0; c < 3; c++) Q[o * 3 + c] = P[q * 3 + c] + (P[r * 3 + c] - P[q * 3 + c]) * t;
                o++;
              }
            }
            [P, Q] = [Q, P];
            m = o;
          }
          for (let q = 0; q < m; q++) {
            const w = [P[q * 3], P[q * 3 + 1], P[q * 3 + 2]],
              y = w[0] * Y[0] + w[1] * Y[1] + w[2] * Y[2] - GAP,
              over = () => w[0] * T[K[0]] + w[1] * T[K[1]] + w[2] * T[K[2]] - y;
            let v = over();
            if (v <= 1e-3) continue;
            hits++;
            let w2 = 0;
            for (let c = 0; c < 3; c++) if (IN[K[c]] && !W[K[c]]) w2 += w[c] * w[c];
            if (w2 > 1e-4) {
              for (let c = 0; c < 3; c++)
                if (IN[K[c]] && !W[K[c]])
                  T[K[c]] = Math.max(Math.min(T[K[c]], y - DEEP), T[K[c]] - (v * w[c]) / w2 - 0.002);
              v = over();
            }
            if (v > 1e-3) for (let c = 0; c < 3; c++) if (!W[K[c]] && T[K[c]] > y) T[K[c]] = y;
          }
        }
  }
  return hits;
}
function fit({ j0, j1 }) {
  let wet = 0;
  const { T0, W, T, LO, RS, TS, BL, IN, DK } = S,
    n = HM.n,
    h = 24000,
    m = (j1 - j0) * n,
    sY = new Float32Array(m),
    sW = new Float32Array(m),
    lo = new Float32Array(m).fill(1e9),
    dm = new Float32Array(m).fill(1e9),
    kd = new Uint8Array(m),
    inn = new Float32Array(m).fill(1e9),
    Z0 = j0 * 10 - h,
    Z1 = (j1 - 1) * 10 - h;
  for (let s = 0; s < RS.length; s += 8) {
    const az = RS[s + 1],
      bz = RS[s + 4],
      c = RS[s + 6],
      kind = RS[s + 7],
      Q = c + (kind === 1 ? CELL_D : FADE);
    if (Math.min(az, bz) - Q > Z1 || Math.max(az, bz) + Q < Z0) continue;
    const ax = RS[s],
      ay = RS[s + 2],
      bx = RS[s + 3],
      by = RS[s + 5],
      dx = bx - ax,
      dz = bz - az,
      l2 = dx * dx + dz * dz || 1,
      i0 = Math.max(0, Math.floor((Math.min(ax, bx) - Q + h) / 10)),
      i1 = Math.min(n - 1, Math.ceil((Math.max(ax, bx) + Q + h) / 10)),
      J0 = Math.max(j0, Math.floor((Math.min(az, bz) - Q + h) / 10)),
      J1 = Math.min(j1 - 1, Math.ceil((Math.max(az, bz) + Q + h) / 10));
    for (let j = J0; j <= J1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = i * 10 - h - ax,
          z = j * 10 - h - az,
          t = Math.max(0, Math.min(1, (x * dx + z * dz) / l2)),
          d = Math.max(0, Math.hypot(x - dx * t, z - dz * t) - c);
        if (d > FADE) continue;
        const k = (j - j0) * n + i,
          y = ay + (by - ay) * t + LAYER.TERRAIN_UNDER_ROAD;
        if (d < (kind === 1 || DK[j * n + i] ? 1.5 : CELL_D) && y < lo[k]) lo[k] = y;
        if (kind === 1) continue;
        const w = 1 / (d * d + 6);
        sY[k] += y * w;
        sW[k] += w;
        if (d < dm[k]) {
          dm[k] = d;
          kd[k] = kind;
        }
      }
  }
  const UB = -0.25;
  for (let s = 0; s < TS.length; s += 9) {
    const az = TS[s + 1],
      bz = TS[s + 4],
      cz = TS[s + 7],
      z0 = Math.min(az, bz, cz),
      z1 = Math.max(az, bz, cz);
    if (z0 - CELL_D > Z1 || z1 + CELL_D < Z0) continue;
    const ax = TS[s],
      ay = TS[s + 2],
      bx = TS[s + 3],
      by = TS[s + 5],
      cx = TS[s + 6],
      cy = TS[s + 8],
      D = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    if (Math.abs(D) < 0.02) continue;
    const gx = ((by - ay) * (cz - az) - (cy - ay) * (bz - az)) / D,
      gz = ((cy - ay) * (bx - ax) - (by - ay) * (cx - ax)) / D,
      sl = Math.hypot(gx, gz),
      y0 = Math.min(ay, by, cy),
      small = Math.max(ay, by, cy) - y0 < sl * CELL_D,
      sg = D > 0 ? 1 : -1;
    // small: a grid point near a short steep piece goes down to its lowest place within the squares around the point (a long sliver runs from the foot to the top of a slope), which is as safe as following its slope 14 m beyond the edge and does not dig a pit there
    const E = [
      [ax, az, bx, bz],
      [bx, bz, cx, cz],
      [cx, cz, ax, az],
    ].map(([px, pz, qx, qz]) => {
      const l = Math.hypot(qx - px, qz - pz) || 1;
      return [px, pz, (-(qz - pz) / l) * sg, ((qx - px) / l) * sg];
    });
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - 10 + h) / 10)),
      i1 = Math.min(n - 1, Math.ceil((Math.max(ax, bx, cx) + 10 + h) / 10)),
      J0 = Math.max(j0, Math.floor((z0 - 10 + h) / 10)),
      J1 = Math.min(j1 - 1, Math.ceil((z1 + 10 + h) / 10));
    for (let j = J0; j <= J1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = i * 10 - h,
          z = j * 10 - h;
        let d = 1e9;
        for (const e of E) d = Math.min(d, (x - e[0]) * e[2] + (z - e[1]) * e[3]);
        if (d < -CELL_D) continue;
        const k = (j - j0) * n + i;
        if (small) {
          const v = Math.max(y0, lowest(x, z, ax, az, bx, bz, cx, cz, ay, gx, gz)) + UB;
          if (v < lo[k]) lo[k] = v;
          if (d >= -1e-3 && v < inn[k]) inn[k] = v;
          continue;
        }
        let y = ay + gx * (x - ax) + gz * (z - az);
        if (d >= -1e-3) {
          if (y + UB < inn[k]) inn[k] = y + UB;
          continue;
        }
        if (y + UB >= lo[k] || DK[j * n + i]) continue;
        y = Math.max(y, lowest(x, z, ax, az, bx, bz, cx, cz, ay, gx, gz));
        if (y + UB < lo[k]) lo[k] = y + UB;
      }
  } // outside the piece: its slope goes on, but no deeper than the piece itself gets near this point; the last pass takes care of the rest
  // the bank of a river or canal keeps its height beside a road: filled up it would close the narrow channel on the 10 m grid
  const shore = (q) => {
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const w = W[q + b * n + a];
        if (w === 2 || w === 4) return true;
      }
    return false;
  };
  for (let k = 0; k < m; k++) {
    const q = j0 * n + k;
    let y = T0[q];
    if (!W[q]) {
      if (inn[k] < 1e8) y = Math.min(inn[k], lo[k]);
      else {
        if (sW[k]) {
          const f = dm[k] < 9 ? 1 : 1 - (dm[k] - 9) / (FADE - 9);
          let v = sY[k] / sW[k];
          const up = v - y;
          if (up > 4 && !kd[k]) v = Math.max(y, v - Math.max(0, dm[k] - 0.5) * 0.85 * Math.min(1, (up - 4) / 4));
          /* a high bank starts to fall at the edge of the road, whose wall holds the rest (structures-earth.js) */ if (
            v > y ||
            !DK[q]
          )
            y += (v - y) * f * f * (3 - 2 * f); /* a dike keeps its height beside a road */
        }
        const fl = Math.min(BL[q] + 0.35, T0[q]);
        if (y < fl) y = fl;
        /* natural ground below a weir or a waterfall lies lower than the water above it: only what a road took away comes back */ if (
          y > T0[q] &&
          dm[k] > 1 &&
          shore(q)
        ) {
          y = T0[q];
          if (lo[k] > y) lo[k] = y;
        }
        if (lo[k] < y) y = lo[k];
      }
      if (y < BL[q]) wet++;
    }
    T[q] = y;
    LO[q] = Math.min(inn[k], lo[k]);
    IN[q] = inn[k] < 1e8 ? 1 : 0;
  }
  return wet;
}
