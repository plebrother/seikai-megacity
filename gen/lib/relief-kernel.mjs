// Worker jobs of stage 00: `compose` rasters the plan geometry (terraces, scarps, valleys, lowland, shore, sea bed) on any grid, `range` grows a mountain range on 40 m,
// `refine` carries it to 10 m, `finish` rounds edges and cuts the sea cliffs. Shared inputs: see gen/stages/00-terrain.mjs. All grids are row major, heights in metres.
import { Noise, clamp, lerp, smooth } from '../../core/noise.js';
import { hashN } from '../../core/rng.js';
import { erode, erosionBuffers, fillPits, doubled, bendGrid, limitSlopes } from './relief-erosion.mjs';

const X0 = -27000,
  N40 = 1351,
  N100 = 541,
  MAP = -24000,
  NM = 4801;
export const M = { LAND: 0, RANGE: 2, FLOOR: 3, FILL: 4 }; // what stage 00 knows about a cell: ordinary land or sea, eroded range, fixed valley floor inside a range, reclaimed island
let N;
export function init(D) {
  N = new Noise(D.seed);
}
const tan = (deg) => Math.tan((deg * Math.PI) / 180),
  smin = (a, b, r) => {
    const h = Math.max(0, r - Math.abs(a - b)) / r;
    return Math.min(a, b) - h * h * r * 0.25;
  };
const bil = (a, n, res, x, z) => {
  const u = clamp((x - X0) / res, 0, n - 1.001),
    v = clamp((z - X0) / res, 0, n - 1.001),
    i = u | 0,
    j = v | 0,
    s = u - i,
    t = v - j,
    k = j * n + i;
  return (a[k] * (1 - s) + a[k + 1] * s) * (1 - t) + (a[k + n] * (1 - s) + a[k + n + 1] * s) * t;
};

/** Calls f(cell, distance, t along the segment, side) for the cells within `reach` metres of every segment (stride numbers each, first four are the end points). */
function stamp(S, stride, g, reach, f) {
  const { x0, z0, nx, nz, res } = g,
    x1 = x0 + (nx - 1) * res,
    z1 = z0 + (nz - 1) * res;
  for (let q = 0; q < S.length; q += stride) {
    const ax = S[q],
      az = S[q + 1],
      bx = S[q + 2],
      bz = S[q + 3],
      R = typeof reach === 'number' ? reach : reach(q);
    if (
      Math.max(ax, bx) + R < x0 ||
      Math.min(ax, bx) - R > x1 ||
      Math.max(az, bz) + R < z0 ||
      Math.min(az, bz) - R > z1
    )
      continue;
    const dx = bx - ax,
      dz = bz - az,
      l2 = dx * dx + dz * dz || 1,
      i0 = Math.max(0, Math.ceil((Math.min(ax, bx) - R - x0) / res)),
      i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx) + R - x0) / res)),
      j0 = Math.max(0, Math.ceil((Math.min(az, bz) - R - z0) / res)),
      j1 = Math.min(nz - 1, Math.floor((Math.max(az, bz) + R - z0) / res));
    for (let j = j0; j <= j1; j++) {
      const z = z0 + j * res - az;
      for (let i = i0; i <= i1; i++) {
        const x = x0 + i * res - ax;
        let t = (x * dx + z * dz) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = x - dx * t,
          pz = z - dz * t,
          d = Math.sqrt(px * px + pz * pz);
        if (d <= R) f(j * nx + i, d, t, q, x * dz - z * dx);
      }
    }
  }
}
/** Even-odd fill of a closed polygon (flat array x, z, ...): f(cell) for every sample inside. */
function fillPoly(p, g, f) {
  const { x0, z0, nx, nz, res } = g,
    n = p.length / 2,
    xs = [];
  for (let j = 0; j < nz; j++) {
    const z = z0 + j * res + 1e-4;
    xs.length = 0;
    for (let i = 0, k = n - 1; i < n; k = i++) {
      const a = p[2 * i + 1],
        b = p[2 * k + 1];
      if (a > z !== b > z) xs.push(p[2 * i] + ((p[2 * k] - p[2 * i]) * (z - a)) / (b - a));
    }
    xs.sort((a, b) => a - b);
    for (let q = 0; q + 1 < xs.length; q += 2)
      for (
        let i = Math.max(0, Math.ceil((xs[q] - x0) / res)), e = Math.min(nx - 1, Math.floor((xs[q + 1] - x0) / res));
        i <= e;
        i++
      )
        f(j * nx + i);
  }
}
/** Depth of the sea at distance d from a shore whose foot lies `dep` metres deep (0 = beach). */
function seaDepth(d, dep) {
  const far = Math.min(36, 8 * (1 - Math.exp(-d / 420)) + 0.0032 * d),
    a = d < 25 ? d * 0.06 : 1.5 + (d - 25) * 0.02,
    nat = Math.max(Math.min(a + dep * Math.min(1, d / 10), Math.max(3, far + dep)), far),
    wall = Math.max(dep, far + dep * 0.35);
  return lerp(nat, wall, smooth(2.5, 5, dep));
}

/** Height and kind of every sample of the grid g, before the ranges are eroded. */
function compose(g, D, coarse) {
  const { x0, z0, nx, nz, res } = g,
    n = nx * nz,
    y = new Float32Array(n),
    kind = new Uint8Array(n),
    sea = new Uint8Array(n).fill(1),
    up = new Uint8Array(n),
    dR = new Float32Array(n).fill(1e6),
    dS = new Float32Array(n).fill(1e6),
    sS = new Int32Array(n).fill(-1),
    tS = new Float32Array(n),
    V = new Float32Array(n).fill(1e6),
    cs = new Float32Array(n),
    dc = new Float32Array(n).fill(1e6),
    form = new Float32Array(n),
    isl = new Int16Array(n).fill(-1);
  const wide = coarse ? 2600 : 240,
    L = D.valley,
    sd = D.shore;
  for (const p of D.uplands)
    fillPoly(p, g, (k) => {
      up[k] = 1;
    });
  fillPoly(D.land, g, (k) => {
    sea[k] = 0;
  });
  D.islands.forEach((q, i) =>
    fillPoly(q.poly, g, (k) => {
      sea[k] = 0;
      isl[k] = i;
    }),
  );
  stamp(D.rims, 4, g, 130, (k, d) => {
    if (d < dR[k]) dR[k] = d;
  });
  const scarp = (d, h, sgn, w) => sgn * 0.5 * h * Math.exp(-d / 1900) * (2 * smooth(-0.5, 0.5, d / w) - 1); // half the step on each side of the line, fading into the surface
  if (!coarse)
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) cs[j * nx + i] = bil(D.c40, N40, 40, x0 + i * res, z0 + j * res);
  stamp(D.scarps, 7, g, coarse ? 4200 : 240, (k, d, t, q, s) => {
    if (d >= dc[k]) return;
    dc[k] = d;
    const h = lerp(D.scarps[q + 4], D.scarps[q + 5], t),
      i = k % nx,
      w = clamp(h * 2.7 * (1 + 0.45 * N.s2((x0 + i * res) / 420, (z0 + ((k - i) / nx) * res) / 420)), 14, 62);
    cs[k] = scarp(d, h, (s < 0 ? 1 : -1) * D.scarps[q + 6], w);
  });
  stamp(
    D.forms,
    6,
    g,
    (q) => D.forms[q + 4] * 1.3,
    (k, d, t, q) => {
      const w = D.forms[q + 4],
        h = D.forms[q + 5],
        v =
          h > 0
            ? h * (1 - smooth(w * 0.18, w * 0.62, d))
            : h * (1 - smooth(w * 0.2, w * 0.5, d)) +
              0.75 * smooth(w * 0.42, w * 0.62, d) * (1 - smooth(w * 0.68, w * 1.25, d));
      if (Math.abs(v) > Math.abs(form[k])) form[k] = v;
    },
  );
  // valleys and river floors: everything above a floor plus its side slope is cut away
  const side = (x, z) => 0.4 * (1 + 0.42 * N.s2(x / 520 + 40, z / 520)),
    wall = (e, s) => (e <= 0 ? 0 : e < 14 ? (s * e * e) / 28 : s * (e - 7)),
    at = (k) => {
      const i = k % nx;
      return [x0 + i * res, z0 + ((k - i) / nx) * res];
    };
  const least = coarse ? 30 : 14,
    dN = new Float32Array(n).fill(1e6),
    qN = new Int32Array(n),
    tN = new Float32Array(n),
    sN = new Uint8Array(n),
    R = D.rivers,
    floor = new Float32Array(n).fill(-1e6),
    inR = new Uint8Array(n);
  D.ranges.forEach((r, i) =>
    fillPoly(r.poly, g, (k) => {
      if (!inR[k]) inR[k] = i + 1;
    }),
  );
  /** Line by line (their number is the last entry of every segment): f(cell, q, t, d, side) once per cell, for the nearest segment of that line. */
  const byLine = (S, stride, reach, f) => {
    for (let a = 0; a < S.length;) {
      let b = a;
      while (b < S.length && S[b + stride - 1] === S[a + stride - 1]) b += stride;
      const cells = [],
        from = a;
      stamp(
        S.subarray(a, b),
        stride,
        g,
        (q) => reach(from + q),
        (k, d, t, q, s) => {
          if (d >= dN[k]) return;
          if (dN[k] > 1e5) cells.push(k);
          dN[k] = d;
          qN[k] = from + q;
          tN[k] = t;
          sN[k] = s > 0 ? 1 : 0;
        },
      );
      for (const k of cells) {
        f(k, qN[k], tN[k], dN[k], sN[k]);
        dN[k] = 1e6;
      }
      a = b;
    }
  };
  if (L)
    byLine(
      L,
      10,
      (q) => Math.max(L[q + 6], L[q + 7]) + 110,
      (k, q, t, d) => {
        const h = lerp(L[q + 6], L[q + 7], t),
          e = d - h,
          f = lerp(L[q + 4], L[q + 5], t) + Math.min(d, h) * 0.004,
          p = at(k),
          v = e < 0 ? f : f + wall(e, L[q + 8] * side(p[0], p[1]) * 2.5);
        if (v < V[k]) V[k] = v;
      },
    );
  byLine(
    R,
    14,
    (q) => R[q + 6] + Math.max(R[q + 8], R[q + 9], R[q + 10], R[q + 11], least) + 130,
    (k, q, t, d, s) => {
      const h = lerp(R[q + 6], R[q + 7], t),
        e = d - h,
        fl = Math.max(least - h, s ? lerp(R[q + 8], R[q + 9], t) : lerp(R[q + 10], R[q + 11], t)),
        f = lerp(R[q + 4], R[q + 5], t) + Math.max(0, Math.min(e, fl)) * 0.002;
      if (e <= fl) {
        if (f > floor[k]) floor[k] = f;
        if (f < V[k]) V[k] = f;
        if (inR[k]) kind[k] = M.FLOOR;
        return;
      }
      const p = at(k),
        v = f + wall(e - fl, side(p[0], p[1]) * 1.1);
      if (v < V[k]) V[k] = v;
    },
  );
  const B = D.benches,
    bf = new Float32Array(n).fill(1e6);
  byLine(
    B,
    10,
    (q) => Math.max(B[q + 6], B[q + 7], least) + B[q + 8] + 24,
    (k, q, t, d) => {
      const w = Math.max(least, lerp(B[q + 6], B[q + 7], t)),
        e = d - w,
        f = lerp(B[q + 4], B[q + 5], t),
        b = B[q + 8] * smooth(40, 80, w);
      if (e > (b ? b + 16 : 0)) return;
      const v = f + (b ? 6 * smooth(0, 13, e) + Math.max(0, e - 13) * 0.02 : 0);
      if (v < bf[k]) {
        bf[k] = v;
        kind[k] = M.FLOOR;
        V[k] = v;
      }
    },
  );
  const low = new Float32Array(n).fill(1e6);
  byLine(
    B,
    10,
    (q) => 1000 + B[q + 7],
    (k, q, t, d) => {
      const v = lerp(B[q + 4], B[q + 5], t) + 5 + 0.1 * Math.max(0, d - lerp(B[q + 6], B[q + 7], t));
      if (v < low[k]) low[k] = v;
    },
  ); // the city slope comes down towards the valleys of the range
  stamp(sd, 12, g, wide, (k, d, t, q) => {
    if (d < dS[k]) {
      dS[k] = d;
      sS[k] = q;
      tS[k] = t;
    }
  });
  const C = D.city,
    Cf = C.form,
    cityH = (d) => {
      let i = 1;
      while (i < Cf.length - 1 && d > Cf[i][0]) i++;
      const a = Cf[i - 1],
        b = Cf[i];
      return lerp(a[1], b[1], smooth(a[0], b[0], d) * 0.4 + clamp((d - a[0]) / (b[0] - a[0]), 0, 1) * 0.6);
    };
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        x = x0 + i * res,
        z = z0 + j * res;
      let ds = dS[k],
        q = sS[k];
      if (sea[k]) {
        let dep = q >= 0 ? lerp(sd[q + 6], sd[q + 7], tS[k]) : 6;
        if (!coarse && ds > 200) {
          const a = bil(D.d40, N40, 40, x, z),
            b = bil(D.p40, N40, 40, x, z),
            f = smooth(200, 240, ds);
          ds = ds > 239 ? a : lerp(ds, a, f);
          dep = ds > 239 ? b : lerp(dep, b, f);
        }
        if (coarse) {
          D.d40[g.k0 + k] = ds > 1e5 ? wide + bil(D.far, 61, 900, x, z) : ds;
          D.p40[g.k0 + k] = Math.max(0.01, dep);
        }
        y[k] = -seaDepth(ds > 1e5 ? wide : ds, dep);
        if (!coarse && ds > 220) y[k] = lerp(y[k], bil(D.e40, N40, 40, x, z), smooth(220, 700, ds));
        if (inR[k]) kind[k] ||= M.RANGE;
        continue;
      }
      if (coarse) {
        D.d40[g.k0 + k] = Math.min(ds, wide);
        D.p40[g.k0 + k] = 0;
      }
      if (!coarse && ds > 239) ds = bil(D.d40, N40, 40, x, z);
      if (isl[k] >= 0) {
        const s = D.islands[isl[k]];
        if (!s.natural) {
          kind[k] = M.FILL;
          const f = Math.floor(q / 12) >= 0 && q >= 0 && sd[q + 8] === 0 ? Math.min(s.h, beach(dS[k], s.h)) : s.h;
          y[k] = f;
          continue;
        }
        if (s.stack) {
          y[k] = Math.min(s.h, 1 + dS[k] * 1.7) + N.s2(x / 14, z / 14) * 1.2;
          kind[k] = M.FILL;
          continue;
        }
        if (kind[k] !== M.FLOOR) kind[k] = M.RANGE;
        y[k] = kind[k] === M.FLOOR ? bf[k] : 1;
        continue;
      }
      // terrace level, city slope of the cape
      let hi = bil(D.F, N100, 100, x, z) + cs[k] + N.fbm(x / 460, z / 460, 3) * 1.3;
      if (D.fans) hi += bil(D.fans, N40, 40, x, z);
      const wc =
        (1 - smooth(C.x1 - C.fade, C.x1 + C.fade * 0.6, x)) * (1 - smooth(2050, 2550, ds)) * (z > 5500 ? 1 : 0);
      if (wc > 0) {
        let c = cityH(Math.max(0, ds + N.fbm(x / 700, z / 700, 3) * 95 * smooth(260, 700, ds)));
        c =
          6 +
          (c - 6) *
            (c < 6
              ? 1
              : lerp(C.ends[0], 1, smooth(C.x0 - 300, C.x0 + 900, x)) *
                lerp(C.ends[1], 1, 1 - smooth(C.x1 - 1900, C.x1 - 200, x)));
        c = smin(c, Math.max(3.4, low[k]), 14);
        const s = C.step,
          u = c / s,
          b = Math.floor(u),
          f = u - b,
          st = s * (b + (f < C.tread ? (f / C.tread) * 0.24 : 0.24 + 0.76 * smooth(C.tread, 1, f)));
        c = lerp(c, st, 0.5 * smooth(9, 24, c) * (1 - smooth(170, 240, c)));
        hi = lerp(hi, c, wc);
      }
      if (V[k] < 1e5) hi = V[k] <= floor[k] + 0.01 && kind[k] === M.FLOOR ? V[k] : smin(hi, V[k], 3.2);
      if (kind[k] === M.FLOOR && bf[k] < 1e5) hi = bf[k];
      let lo = Math.max(D.lowMin, bil(D.P, N100, 100, x, z) + form[k] + N.fbm(x / 340, z / 340, 3) * 0.28);
      if (floor[k] > -1e5 && floor[k] > lo && lo > floor[k] - 6) lo = floor[k];
      const drop = Math.max(0, hi - lo),
        w = clamp(drop * 2.7 * (1 + 0.45 * N.s2(x / 380 - 20, z / 380)), 14, 66),
        u = Math.max(smooth(-0.5, 0.5, ((up[k] ? 1 : -1) * dR[k]) / w), wc, inR[k] ? 1 : 0);
      let v = lo + (hi - lo) * u;
      if (inR[k] && kind[k] !== M.FLOOR) kind[k] = M.RANGE;
      if (coarse) D.m40[g.k0 + k] = kind[k] === M.FLOOR || floor[k] > -1e5 ? 2 : wc > 0.5 ? 3 : u > 0.5 ? 1 : 0;
      if (floor[k] > -1e5 && v < floor[k] && u > 0.5) v = floor[k];
      // the last metres to the shore
      if (q >= 0 && dS[k] < 240 && !(kind[k] === M.RANGE)) {
        const t = sd[q + 8],
          e = dS[k];
        if (t === 3) v = lerp(Math.min(v, sd[q + 4] + e * 0.02), v, smooth(70, 230, e));
        else if (t === 0) v = lerp(beach(e, 9), v, smooth(85, 180, e));
        else if (t === 1) v = lerp(Math.min(0.5 + e * 0.42, 7 + N.s2(x / 40, z / 40) * 2.5), v, smooth(60, 150, e));
      }
      y[k] = v;
    }
  stamp(
    D.lanes,
    6,
    g,
    (q) => D.lanes[q + 4] / 2 + 240,
    (k, d, t, q) => {
      if (!sea[k]) return;
      const v = -(D.lanes[q + 5] - Math.max(0, d - D.lanes[q + 4] / 2) * 0.065);
      if (v < y[k]) y[k] = Math.max(v, y[k] - Math.max(0, (dS[k] - 4) * 0.5));
    },
  );
  return { y, kind, sea, dS, sS, cs };
}
/** Beach profile: foreshore 1:14, dry sand with a low berm, then the dune up to `top`. */
const beach = (e, top) => Math.min(top, e < 32 ? e * 0.07 : e < 85 ? 2.24 + (e - 32) * 0.013 : 2.93 + (e - 85) * 0.03);

// ------------------------------------------------------------------------------------------------ ranges
/** Height the range should reach at (x, z), from its crest lines. */
function crest(D, x, z) {
  let b = 0;
  for (const c of D.crests) {
    let m = 1e18,
      q = 0;
    for (let i = 0; i < c.length; i += 4) {
      const d = (c[i] - x) ** 2 + (c[i + 1] - z) ** 2;
      if (d < m) {
        m = d;
        q = i;
      }
    }
    const t = Math.sqrt(m) / c[q + 3];
    if (t < 1) b = Math.max(b, c[q + 2] * (1 - t) ** 1.12);
  }
  return b;
}
function maxFilter(a, nx, nz, r) {
  const b = new Float32Array(a.length),
    c = new Float32Array(a.length);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      let m = 0;
      for (let q = Math.max(0, i - r); q <= Math.min(nx - 1, i + r); q++) if (a[j * nx + q] > m) m = a[j * nx + q];
      b[j * nx + i] = m;
    }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      let m = 0;
      for (let q = Math.max(0, j - r); q <= Math.min(nz - 1, j + r); q++) if (b[q * nx + i] > m) m = b[q * nx + i];
      c[j * nx + i] = m;
    }
  return c;
}
function blur(a, nx, nz, r) {
  let s = a;
  for (let p = 0; p < 2; p++) {
    const b = new Float32Array(a.length),
      c = new Float32Array(a.length);
    for (let j = 0; j < nz; j++) {
      let t = 0,
        m = 0;
      for (let i = -r; i < nx; i++) {
        if (i + r < nx) {
          t += s[j * nx + i + r];
          m++;
        }
        if (i - r > 0) {
          t -= s[j * nx + i - r - 1];
          m--;
        }
        if (i >= 0) b[j * nx + i] = t / m;
      }
    }
    for (let i = 0; i < nx; i++) {
      let t = 0,
        m = 0;
      for (let j = -r; j < nz; j++) {
        if (j + r < nz) {
          t += b[(j + r) * nx + i];
          m++;
        }
        if (j - r > 0) {
          t -= b[(j - r - 1) * nx + i];
          m--;
        }
        if (j >= 0) c[j * nx + i] = t / m;
      }
    }
    s = c;
  }
  return s;
}
/** Steps from every cell with a = 1 to the next one with a = 0 (chamfer distance). */
function edge(a, nx, nz) {
  const w = new Float32Array(a.length);
  for (let k = 0; k < w.length; k++) w[k] = a[k] ? 1e4 : 0;
  const f = (k, o) => {
    const m = Math.min(w[k - o] + 1, w[k - o * nx] + 1, w[k - o * (nx + 1)] + 1.4, w[k - o * (nx - 1)] + 1.4);
    if (m < w[k]) w[k] = m;
  };
  for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) f(j * nx + i, 1);
  for (let j = nz - 2; j > 0; j--) for (let i = nx - 2; i > 0; i--) f(j * nx + i, -1);
  return w;
}
/** Lowest land beside the rivers of the plan: a stream may not run on top of a wall, the land has to rise from it first. Raises z on the grid g. */
function banks(z, act, g, D, own) {
  const R = D.rivers;
  stamp(R, 14, g, 420, (k, d, t, q) => {
    if (!act[k] || R[q + 12] || !own(R[q], R[q + 1])) return;
    const y = lerp(R[q + 4], R[q + 5], t) + 0.3 * Math.min(d, 90) - 0.62 * Math.max(0, d - 90);
    if (z[k] < y) z[k] = y;
  });
}
const ER = 0.25,
  KS = 135,
  angle = (rise) => 15 + 21 * smooth(30, 300, rise),
  dice = (g, n, tag) => {
    const r = new Uint32Array(n);
    for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) r[j * g.nx + i] = hashN(g.i0 + i, g.j0 + j, tag);
    return r;
  };
/** Grows range r on the 40 m grid from the composed base; writes heights and catchments into the shared 40 m arrays. */
function range(r, D) {
  const { i0, j0, nx, nz } = r,
    n = nx * nz,
    z = new Float32Array(n),
    act = new Uint8Array(n),
    up = new Float32Array(n),
    E = new Float32Array(n),
    base = new Float32Array(n),
    sc = new Float32Array(n),
    inside = new Uint8Array(n),
    dx = 40;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        K = (j0 + j) * N40 + i0 + i,
        x = X0 + (i0 + i) * 40,
        w = X0 + (j0 + j) * 40,
        b = D.b40[K];
      base[k] = r.sea && b < 0 ? 0 : b;
      act[k] = i > 0 && j > 0 && i < nx - 1 && j < nz - 1 && D.k40[K] === M.RANGE && D.r40[K] === r.id ? 1 : 0;
      inside[k] = D.r40[K] === r.id ? 1 : 0;
    }
  const dE = edge(inside, nx, nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        x = X0 + (i0 + i) * 40,
        w = X0 + (j0 + j) * 40;
      E[k] = act[k]
        ? Math.max(
            base[k] + 18 + Math.min(r.front[1], r.front[0] * dE[k] * 40) * (1 + 0.5 * N.fbm(x / 1300, w / 1300, 2)),
            r.h || crest(D, x, w),
          )
        : 0;
    }
  const g = { x0: X0 + i0 * 40, z0: X0 + j0 * 40, nx, nz, res: 40 };
  {
    const R = D.rivers;
    stamp(R, 14, g, 1500, (k, d, t, q) => {
      if (!act[k] || !inside[Math.round((R[q + 1] - g.z0) / 40) * nx + Math.round((R[q] - g.x0) / 40)]) return;
      const y =
        Math.max(R[q + 12] ? 152 : 0, lerp(R[q + 4], R[q + 5], t)) +
        0.42 * Math.min(d, 420) -
        0.36 * Math.max(0, d - 420);
      if (y > E[k]) E[k] = y;
    });
  } // rivers of the plan run between shoulders
  const rise = new Float32Array(n);
  for (let k = 0; k < n; k++) rise[k] = act[k] ? E[k] - base[k] : 0;
  const tgt = blur(maxFilter(rise, nx, nz, 6), nx, nz, 6);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (!act[k]) {
        z[k] = base[k];
        continue;
      }
      const x = X0 + (i0 + i) * 40,
        w = X0 + (j0 + j) * 40;
      up[k] = (ER * KS * Math.max(24, rise[k])) / 1000;
      sc[k] = tan(angle(tgt[k]) + N.fbm(x / 1500, w / 1500, 3) * 4);
      z[k] = base[k] + rise[k] * (0.4 + 0.5 * N.fbm(x / 800, w / 800, 4)) + 4;
    }
  const ro = dice(r, n, 40),
    buf = erosionBuffers(n),
    tag = r.id * 13.7;
  let u = up,
    Z = z;
  const own = (x, w) => inside[Math.round((w - g.z0) / 40) * nx + Math.round((x - g.x0) / 40)] === 1;
  for (let q = 0; q < 15; q++) {
    banks(Z, act, g, D, own);
    if (q < 9) fillPits(Z, act, nx, nz, 0.02);
    erode({ z: Z, act, up: u, sc, ro, er: ER, a0: 24000, nx, nz, dx, its: 10, buf });
    if (q === 5 || q === 9)
      Z = bendGrid(Z, act, nx, nz, 9, (i, j) => [
        N.fbm((i0 + i) / 22 + tag, (j0 + j) / 22, 2) * 5,
        N.fbm((i0 + i) / 22 - tag, (j0 + j) / 22 + 5, 2) * 5,
      ]);
    if (q > 2 && q < 13) {
      const h = new Float32Array(n);
      for (let k = 0; k < n; k++) h[k] = act[k] ? Math.max(0, Z[k] - base[k]) : 0;
      const got = blur(maxFilter(h, nx, nz, 6), nx, nz, 6),
        f = new Float32Array(n);
      for (let k = 0; k < n; k++) f[k] = act[k] ? u[k] * clamp(tgt[k] / Math.max(8, got[k]), 0.6, 1.7) ** 0.75 : u[k];
      const s = blur(f, nx, nz, 3);
      for (let k = 0; k < n; k++) if (act[k]) f[k] = s[k];
      u = f;
    }
  }
  for (const p of D.peaks)
    if (p.x > X0 + i0 * 40 && p.z > X0 + j0 * 40 && p.x < X0 + (i0 + nx) * 40 && p.z < X0 + (j0 + nz) * 40)
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++) {
          const k = j * nx + i;
          if (act[k])
            Z[k] = Math.max(
              Z[k],
              p.y - Math.max(0, Math.hypot(X0 + (i0 + i) * 40 - p.x, X0 + (j0 + j) * 40 - p.z) - p.r) * 0.6,
            );
        }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        K = (j0 + j) * N40 + i0 + i;
      if (act[k]) {
        D.z40[K] = Z[k];
        D.u40[K] = u[k];
        D.s40[K] = sc[k];
        D.a40[K] = buf.A[k];
      }
    }
}
/** Carries range r from 40 m to 10 m and writes it into the map. */
function refine(r, D) {
  const lo = Math.floor((MAP - X0) / 40) - 5,
    hi = N40 - 1 - lo;
  let i0 = Math.max(r.i0, lo),
    j0 = Math.max(r.j0, lo),
    i1 = Math.min(r.i0 + r.nx - 1, hi),
    j1 = Math.min(r.j0 + r.nz - 1, hi),
    nx = i1 - i0 + 1,
    nz = j1 - j0 + 1,
    dx = 40;
  if (nx < 4 || nz < 4) return 0;
  const cut = (a) => {
    const o = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) o[j * nx + i] = a[(j0 + j) * N40 + i0 + i];
    return o;
  };
  let z = cut(D.z40),
    up = cut(D.u40),
    sc = cut(D.s40),
    act = null,
    buf;
  const cx = nx,
    cz = nz,
    low = cut(D.b40),
    goal = blur(z, cx, cz, 7),
    gain = up;
  let fine = 1;
  for (let k = 0; k < z.length; k++) if (r.sea && z[k] < 0) z[k] = 0;
  for (const [rounds, a0, amp] of [
    [4, 9000, 4.5],
    [3, 4200, 1.8],
  ]) {
    fine *= 2;
    z = doubled(z, nx, nz);
    sc = doubled(sc, nx, nz);
    nx = 2 * nx - 1;
    nz = 2 * nz - 1;
    dx /= 2;
    i0 *= 2;
    j0 *= 2;
    const n = nx * nz,
      st = dx / 10,
      ix = (i0 * dx + X0 - MAP) / 10,
      jz = (j0 * dx + X0 - MAP) / 10;
    act = new Uint8Array(n);
    buf = null;
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const I = ix + i * st,
          J = jz + j * st,
          k = j * nx + i;
        if (I < 0 || J < 0 || I >= NM || J >= NM) continue;
        const K = J * NM + I;
        if (i > 0 && j > 0 && i < nx - 1 && j < nz - 1 && D.kind[K] === M.RANGE && D.rid[K] === r.id) act[k] = 1;
        else if (D.kind[K] !== M.RANGE) z[k] = r.sea ? Math.max(0, D.T[K]) : D.T[K];
      }
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        if (!act[k]) continue;
        const x = (i0 + i) * dx + X0,
          w = (j0 + j) * dx + X0;
        z[k] += N.fbm(x / 130, w / 130, 2) * amp * clamp((sc[k] - 0.3) * 4, 0.12, 1);
        if (sc[k] <= 0) sc[k] = tan(17);
        sc[k] *= 1 + 0.16 * N.fbm(x / 260, w / 260, 3);
      }
    const bend = dx === 20 ? 3.2 : 1.6;
    z = bendGrid(z, act, nx, nz, 12, (i, j) => {
      const x = ((i0 + i) * dx) / (dx * 17),
        w = ((j0 + j) * dx) / (dx * 17);
      return [N.s2(x + 7, w) * bend, N.s2(x - 9, w + 3) * bend];
    });
    fillPits(z, act, nx, nz, 0.01);
    const ro = dice({ i0, j0, nx, nz }, n, dx),
      g = { x0: i0 * dx + X0, z0: j0 * dx + X0, nx, nz, res: dx },
      own = (x, w) => {
        const u = Math.round((x - X0) / 40),
          v = Math.round((w - X0) / 40);
        return u >= 0 && v >= 0 && u < N40 && v < N40 && D.r40[v * N40 + u] === r.id;
      };
    for (let q = 0; q < rounds; q++) {
      // finer channels wear the land down further: the uplift follows until the mean height is that of the 40 m stage
      up = gain;
      let a = cx,
        b = cz;
      for (let f = 1; f < fine; f *= 2) {
        up = doubled(up, a, b);
        a = 2 * a - 1;
        b = 2 * b - 1;
      }
      banks(z, act, g, D, own);
      buf = erode({ z, act, up, sc, ro, er: ER, a0: r.small ? a0 / 3 : a0, nx, nz, dx, its: 6, buf });
      const c = new Float32Array(cx * cz);
      for (let v = 0; v < cz; v++) for (let u = 0; u < cx; u++) c[v * cx + u] = z[v * fine * nx + u * fine];
      const got = blur(c, cx, cz, 7);
      for (let k = 0; k < c.length; k++)
        gain[k] =
          Math.max(0.3, gain[k]) * clamp((goal[k] - low[k] + 6) / Math.max(6, got[k] - low[k] + 6), 0.7, 1.6) ** 1.3;
    }
    for (const q of [8, 80]) {
      fillPits(z, act, nx, nz, 0.02);
      erode({
        z,
        act,
        up: up.map((v) => v / q),
        sc,
        ro,
        er: ER / q,
        a0: r.small ? a0 / 3 : a0,
        nx,
        nz,
        dx,
        its: 5,
        buf,
      });
    } // small steps to the same balance: no cell is left behind its neighbours
    limitSlopes({ z, act, sc, nx, nz, dx });
    fillPits(z, act, nx, nz, 0.02);
  }
  const I0 = i0 + (X0 - MAP) / 10,
    J0 = j0 + (X0 - MAP) / 10;
  for (let j = 1; j < nz - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (!act[k]) continue;
      D.T[(J0 + j) * NM + I0 + i] = Math.min(
        z[k] + 0.5,
        (z[k] * 4 +
          (z[k - 1] + z[k + 1] + z[k - nx] + z[k + nx]) * 2 +
          z[k - nx - 1] +
          z[k - nx + 1] +
          z[k + nx - 1] +
          z[k + nx + 1]) /
          16,
      );
    } // rounds the ridges, keeps the streams
  return nx * nz;
}

// ------------------------------------------------------------------------------------------------ jobs
export function job(j, D) {
  if (j.op === 'compose40') {
    const g = { x0: X0, z0: X0 + j.j0 * 40, nx: N40, nz: j.nz, res: 40, k0: j.j0 * N40 },
      c = compose(g, D, true),
      k0 = g.k0;
    D.b40.set(c.y, k0);
    D.k40.set(c.kind, k0);
    D.c40.set(c.cs, k0);
    D.ranges.forEach((r, i) =>
      fillPoly(r.poly, g, (k) => {
        if (!D.r40[k0 + k]) D.r40[k0 + k] = i + 1;
      }),
    );
    return;
  }
  if (j.op === 'range') return range(j, D);
  if (j.op === 'refine') return refine(j, D);
  if (j.op === 'compose') {
    const g = { x0: MAP + j.i0 * 10, z0: MAP + j.j0 * 10, nx: j.nx, nz: j.nz, res: 10 },
      c = compose(g, D, false),
      id = new Uint8Array(g.nx * g.nz);
    D.ranges.forEach((r, i) =>
      fillPoly(r.poly, g, (k) => {
        if (!id[k]) id[k] = i + 1;
      }),
    );
    for (let v = 0; v < j.nz; v++) {
      const a = v * j.nx,
        b = a + j.nx,
        K = (j.j0 + v) * NM + j.i0;
      D.T.set(c.y.subarray(a, b), K);
      D.kind.set(c.kind.subarray(a, b), K);
      D.sea.set(c.sea.subarray(a, b), K);
      D.rid.set(id.subarray(a, b), K);
      for (let u = 0; u < j.nx; u++) {
        const q = c.sS[a + u];
        D.dist[K + u] = Math.min(250, c.dS[a + u]);
        D.shoreT[K + u] = q < 0 ? 9 : D.shore[q + 8];
      }
    }
    return;
  }
  if (j.op === 'finish') {
    // rounds creases of one cell and cuts cliffs, coves and rocky shores into the eroded ranges
    const T = D.T,
      O = D.out,
      K = D.kind,
      S = D.sea;
    for (let v = j.j0; v < j.j1; v++)
      for (let u = 0; u < NM; u++) {
        const k = v * NM + u;
        let y = T[k];
        if (S[k]) {
          O[k] =
            K[k] === M.RANGE
              ? -seaDepth(D.dist[k] >= 250 ? bil(D.d40, N40, 40, MAP + u * 10, MAP + v * 10) : D.dist[k], 3)
              : y;
          continue;
        }
        if (u > 0 && v > 0 && u < NM - 1 && v < NM - 1 && K[k] !== M.FILL && D.dist[k] > 26)
          y = Math.min(
            T[k] + (K[k] === M.RANGE ? 0.4 : 9),
            (T[k] * 4 +
              (T[k - 1] + T[k + 1] + T[k - NM] + T[k + NM]) * 2 +
              T[k - NM - 1] +
              T[k - NM + 1] +
              T[k + NM - 1] +
              T[k + NM + 1]) /
              16,
          );
        if (K[k] === M.RANGE || (K[k] === M.FLOOR && D.dist[k] < 240)) {
          const e = D.dist[k],
            t = D.shoreT[k];
          if (e < 240) {
            const x = MAP + u * 10,
              z = MAP + v * 10,
              r = N.s2(x / 60, z / 60);
            if (t === 2) y = Math.min(y, 1.2 + e * (1.45 + 0.4 * r));
            else if (t === 1) y = Math.min(y, 0.5 + e * (0.62 + 0.2 * r));
            else if (t === 0) y = Math.min(y, e < 60 ? beach(e, 9) : 2.6 + (e - 60) * (K[k] === M.FLOOR ? 0.05 : 0.5));
          }
          y += K[k] === M.RANGE ? N.fbm(x0r(u) / 75, x0r(v) / 75, 2) * 0.9 : 0;
        }
        O[k] = y;
      }
  }
}
const x0r = (u) => MAP + u * 10;
