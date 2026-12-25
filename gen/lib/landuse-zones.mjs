// Zoning of stage 10. The land between water, forest, parks and yards is cut into neighbourhoods along the grid of their district and along rivers, railways and expressways.
// Every neighbourhood gets one zone: special quarters grow from their anchor to their area target, the ordinary land is ranked by access to stations, centre, prosperity and slope
// and divided into MIXED, RES_MID, RES_LOW, SUBURB and FARM. Station cores, ribbons along old highways and waterfronts lie on top.
import { ZONES as Z } from '../../core/constants.js';
import { hash01, hashN } from '../../core/rng.js';
import { clamp, lerp, smooth } from '../../core/noise.js';
import {
  N,
  NN,
  RES,
  HALF,
  cx,
  col,
  cell,
  fillLine,
  drawLine,
  distance,
  blur,
  spread,
  half,
  leaf,
  pieces,
  absorb,
  tidy,
} from './landuse-grid.mjs';

/** Area wanted per zone in km2 (docs/reference/urban-form.json, zone_area_target_*). PARK and RIVERSIDE together are 80. */
export const TARGET = {
  CBD: 10,
  COMMERCIAL: 30,
  MIXED: 106,
  RES_HIGH: 12,
  RES_MID: 196,
  RES_LOW: 256,
  DANCHI: 25,
  OLDTOWN: 50,
  POOR: 7,
  INDUSTRIAL: 60,
  PORT: 18,
  CIVIC: 20,
  HILLSIDE: 25,
  VERTICAL: 5,
  WATERFRONT: 14,
  SUBURB: 232,
  HERITAGE: 10.6,
  TECH: 15,
};
const KM2 = 1e6 / (RES * RES),
  MIN = Math.round(4.2e4 / (RES * RES)); // cells per km2, smallest patch (4 ha)
/** Rank of the stations that lead the city. The others get theirs from the number of lines (gen/lib/landuse-nature.mjs). */
export const HUBS = {
  中央: 10,
  西京: 10,
  坂谷: 9.2,
  北苑: 9,
  鹿野: 8.4,
  鹤崎: 8.4,
  千川: 7,
  银汐: 7,
  汐见町: 7,
  鹭湾: 7,
  新仓里: 6.4,
  湾仔町: 6,
  有乐: 6,
  电气町: 6,
  汐桥: 5.6,
  新桥: 5.6,
  滨松: 5.4,
  霞城: 4.8,
  京汐桥: 4.8,
  外堀: 4.4,
  多摩见: 5.4,
  云见: 5.2,
  押川: 5.2,
  高田台: 5,
  龟泽: 4.8,
  绫川: 4.8,
  赤羽根: 4.8,
  王泽: 4.6,
  学园都市: 4.4,
  仓里: 4.4,
  田园台: 4.4,
  东川台: 4.2,
  东野: 4,
  绿之台: 4,
  松野: 4,
  荻洼: 4,
  南千川: 3.8,
  澄原: 3.6,
};
/** Where a district of a special zone runs out, its land counts as ordinary land of this height in the ranking (SUBURB 0, RES_LOW 1, RES_MID 2, MIXED 3). */
const BASE = {
  FARM: -1.05,
  SUBURB: 0,
  RES_LOW: 1,
  RES_MID: 2,
  MIXED: 3,
  CBD: 3.2,
  COMMERCIAL: 3.1,
  CIVIC: 2,
  HERITAGE: 1.5,
  OLDTOWN: 2,
  POOR: 1.6,
  DANCHI: 1.2,
  INDUSTRIAL: 1.1,
  PORT: 1.4,
  HILLSIDE: 0.9,
  VERTICAL: 3,
  WATERFRONT: 2.3,
  RES_HIGH: 2.2,
  TECH: 0.6,
  PARK: 2.4,
  RESORT: 1,
  AIRPORT: 0,
};
const ORDER = ['MIXED', 'RES_MID', 'RES_LOW', 'SUBURB'],
  ORD = new Set([...ORDER, 'FARM']),
  SIZE = {
    FARM: 34,
    SUBURB: 20,
    RES_LOW: 16,
    RES_MID: 13,
    MIXED: 9,
    CBD: 7,
    COMMERCIAL: 6,
    INDUSTRIAL: 22,
    PORT: 22,
    HILLSIDE: 11,
    TECH: 14,
    DANCHI: 12,
    OLDTOWN: 11,
  }; // hectares of a neighbourhood
const rot = (d) => {
  const a = (d.ang * Math.PI) / 180;
  return [Math.cos(a), Math.sin(a)];
};

/** Districts over the whole land: Uint16Array of district ids and arrival (1 = the radius of the district). */
export function districts(P, R, C, fixed, isl) {
  const land = P.DISTRICTS.filter((d) => d.zone !== 'AIRPORT' && d.zone !== 'RESORT'),
    big = new Uint8Array(NN);
  for (let k = 0; k < NN; k++) big[k] = R.wat[k] === 1 ? 1 : 0;
  const closed = half(big, Uint8Array, (a, b, c, d) => a + b + c + d > 2),
    ci = half(isl, Uint8Array, (a, b, c, d) => a + b + c + d > 0);
  for (let k = 0; k < closed.length; k++) if (ci[k]) closed[k] = 1;
  const cost = new Float32Array(NN);
  for (let k = 0; k < NN; k++)
    cost[k] =
      (R.wat[k] === 2 ? 300 : R.wat[k] ? 90 : 0) +
      (C.wall[k] ? 190 : 0) +
      (R.raw[k] > 0.22 ? 60 : 0) +
      (fixed[k] === Z.FOREST ? 60 : fixed[k] === Z.PARK || fixed[k] === Z.RIVERSIDE ? 12 : 0);
  const extra = half(cost, Float32Array, (a, b, c, d) => Math.max(a, b, c, d) * 0.6 + (a + b + c + d) * 0.1),
    S = spread(land, {
      extra,
      closed,
      tmax: (d) => (ORD.has(d.zone) ? Infinity : d.zone === 'HILLSIDE' ? 1.35 : 1.18),
    });
  const D = new Uint16Array(NN),
    T = new Float32Array(NN).fill(9),
    n = N / 2,
    near = (x, z) => {
      let b = 0,
        m = Infinity;
      for (const d of P.DISTRICTS) {
        const q = Math.hypot(x - d.x, z - d.z) / d.r;
        if (q < m) {
          m = q;
          b = d.id;
        }
      }
      return b;
    };
  for (let j = 0, k = 0; j < N; j++)
    for (let i = 0; i < N; i++, k++) {
      const q = (j >> 1) * n + (i >> 1);
      if (isl[k]) {
        if (R.wat[k] !== 1) {
          D[k] = near(cx(i), cx(j));
          T[k] = 0.5;
        }
      } else if (S.L[q]) {
        D[k] = land[S.L[q] - 1].id;
        T[k] = S.T[q];
      } else if (R.wat[k] !== 1) {
        D[k] = near(cx(i), cx(j));
      }
    }
  return { D, T };
}

/** A = access to stations 0..1 (peaks at stations by rank), W = the same with a reach of kilometres (how far a suburb spreads), G = nearness of the big centres 0..1. */
const ACCESS = 0.115; // mean over the 518 km2 with the best service
export function access(S) {
  const A = new Float32Array(NN),
    G = new Float32Array(NN),
    W = new Float32Array(NN);
  for (const s of S) {
    const l = 230 + 72 * s.rank,
      a = 0.24 + 0.076 * s.rank,
      r = l * 3.2;
    for (let j = col(s.z - r); j <= col(s.z + r); j++)
      for (let i = col(s.x - r); i <= col(s.x + r); i++) {
        const k = j * N + i,
          q = Math.hypot(cx(i) - s.x, cx(j) - s.z) / l;
        if (q < 3.2) A[k] = 1 - (1 - A[k]) * (1 - a * Math.exp(-(q ** 1.3)) * (1 - (q / 3.2) ** 4));
      }
  }
  // the same share of the city is close to a station whether the plan names 100 or 350 of them: the field is stretched to a fixed mean
  const at = [];
  for (let j = 0; j < N; j += 12)
    for (let i = 0; i < N; i += 12) {
      const v = A[j * N + i];
      if (v > 0.02) at.push(v);
    }
  at.sort((a, b) => b - a);
  const far = at.concat(new Array(Math.max(0, 9000 - at.length)).fill(0)).slice(0, 9000),
    mean = (g) => far.reduce((q, v) => q + 1 - (1 - v) ** g, 0) / far.length;
  let g0 = 0.15,
    g1 = 2.5;
  for (let q = 0; q < 16; q++) {
    const g = (g0 + g1) / 2;
    if (mean(g) > ACCESS) g1 = g;
    else g0 = g;
  }
  const gain = (g0 + g1) / 2,
    m1 = mean(1);
  for (let k = 0; k < NN; k++) if (A[k]) A[k] = 1 - (1 - A[k]) ** gain;
  const H = S.filter((s) => s.hub),
    M = 8,
    m = N / M,
    g = new Float32Array((m + 1) * (m + 1)),
    ge = g.slice();
  for (let j = 0; j <= m; j++)
    for (let i = 0; i <= m; i++) {
      const x = -HALF + i * M * RES,
        z = -HALF + j * M * RES;
      let q = 0.75 * Math.exp(-Math.hypot(x + 1800, z - 2600) / 9000),
        e = 0;
      for (const s of S)
        e = Math.max(
          e,
          (0.55 + 0.045 * s.rank) * Math.exp(-((Math.hypot(x - s.x, z - s.z) / (1500 + 330 * s.rank)) ** 1.4)),
        );
      for (const s of H)
        q = Math.max(q, (0.55 + 0.045 * (s.rank - 5)) * Math.exp(-Math.hypot(x - s.x, z - s.z) / 6500));
      g[j * (m + 1) + i] = q;
      ge[j * (m + 1) + i] = e;
    }
  for (let j = 0, k = 0; j < N; j++)
    for (let i = 0; i < N; i++, k++) {
      const a = (i / M) | 0,
        b = (j / M) | 0,
        u = i / M - a,
        v = j / M - b,
        o = b * (m + 1) + a;
      const L = (h) => (h[o] * (1 - u) + h[o + 1] * u) * (1 - v) + (h[o + m + 1] * (1 - u) + h[o + m + 2] * u) * v;
      G[k] = L(g);
      W[k] = L(ge);
    }
  return { A, G, W, gain, m1 };
}

/** Rounded square of small tiles in the axes of the district around a place: the shape of a centre. put(k) for every cell. */
function tiles(x, z, r, d, seed, put, asp = 1.25) {
  const [c, w] = rot(d),
    tu = clamp(r * 0.42, 70, 130),
    tv = tu * 0.72,
    R = r * 1.5;
  for (let j = col(z - R); j <= col(z + R); j++)
    for (let i = col(x - R); i <= col(x + R); i++) {
      const dx = cx(i) - x,
        dz = cx(j) - z,
        a = Math.round((dx * c + dz * w) / tu),
        b = Math.round((-dx * w + dz * c) / tv),
        u = Math.abs(a * tu) / Math.sqrt(asp),
        v = Math.abs(b * tv) * Math.sqrt(asp);
      if ((0.55 * Math.max(u, v) + 0.45 * Math.hypot(u, v)) * (0.86 + 0.34 * hash01(seed, a, b)) <= r) put(j * N + i);
    }
}

export function zoning(P, R, C, fixed, woods, D, T, S, acc, rv, log) {
  const byId = new Map(P.DISTRICTS.map((d) => [d.id, d])),
    free = new Uint8Array(NN),
    dSea = distance(R.wat.map((v) => (v === 1 ? 1 : 0)));
  for (let k = 0; k < NN; k++) free[k] = !fixed[k] && D[k] ? 1 : 0;
  const road = new Uint8Array(NN);
  for (const q of P.OLD_ROADS)
    drawLine(q.pts, (k) => {
      road[k] = 1;
    });
  const dOld = distance(road);
  // ---- neighbourhoods
  const key = new Int32Array(NN),
    ax = new Map(P.DISTRICTS.map((d) => [d.id, rot(d)]));
  for (let j = 0, k = 0; j < N; j++)
    for (let i = 0; i < N; i++, k++) {
      if (!free[k]) continue;
      const d = byId.get(D[k]),
        [c, w] = ax.get(d.id),
        x = cx(i) - d.x,
        z = cx(j) - d.z;
      key[k] =
        (hashN(leaf(d.id * 97, x * c + z * w, -x * w + z * c, (SIZE[d.zone] ?? 10) * 1e4), d.id) & 0x3fffffff) | 1;
    }
  const wall = new Uint8Array(NN);
  for (let k = 0; k < NN; k++) wall[k] = C.wall[k] || (R.wat[k] && R.wat[k] !== 1) ? 1 : 0;
  const Q = pieces(key, wall),
    n = Q.n,
    id = Q.id,
    di = new Uint16Array(n + 1);
  for (let k = 0; k < NN; k++) di[id[k]] = D[k];
  di[0] = 0;
  absorb(
    id,
    n,
    Math.round(5.2e4 / (RES * RES)),
    (a, b, l) => l * (di[a] === di[b] ? 4 : byId.get(di[a])?.zone === byId.get(di[b])?.zone ? 1.5 : 1),
  );
  const ar = new Int32Array(n + 1),
    f = {
      t: new Float64Array(n + 1),
      a: new Float64Array(n + 1),
      g: new Float64Array(n + 1),
      s: new Float64Array(n + 1),
      y: new Float64Array(n + 1),
      x: new Float64Array(n + 1),
      z: new Float64Array(n + 1),
      sea: new Float64Array(n + 1),
      fr: new Float64Array(n + 1),
      old: new Float64Array(n + 1),
      w: new Float64Array(n + 1),
      ov: new Int32Array(n + 1),
    };
  for (let j = 0, k = 0; j < N; j++)
    for (let i = 0; i < N; i++, k++) {
      const p = id[k];
      if (!p) continue;
      ar[p]++;
      f.t[p] += T[k];
      f.a[p] += acc.A[k];
      f.g[p] += acc.G[k];
      f.s[p] += R.sl[k];
      f.y[p] += R.y[k];
      f.x[p] += cx(i);
      f.z[p] += cx(j);
      f.sea[p] += dSea[k];
      f.fr[p] += C.dFreight[k];
      f.old[p] += dOld[k];
      f.w[p] += acc.W[k];
    }
  const L = [];
  for (let p = 1; p <= n; p++)
    if (ar[p]) {
      for (const q of ['t', 'a', 'g', 's', 'y', 'x', 'z', 'sea', 'fr', 'old', 'w']) f[q][p] /= ar[p];
      L.push(p);
    }
  const dz = (p) => byId.get(di[p]);
  const zone = new Uint8Array(n + 1),
    used = {},
    set = (p, z) => {
      zone[p] = Z[z];
      used[z] = (used[z] || 0) + (ar[p] - f.ov[p]) / KM2;
    };
  // ---- special quarters: from the anchor outwards until the area target is reached; small islands of the same kind are kept back for the housing areas
  const rnd = (p, s) => hash01(s, Math.round(f.x[p] / 50), Math.round(f.z[p] / 50));
  // what draws a quarter to one side: old towns follow the highway, poor quarters the freight lines, works the shore and the tracks, homes on slopes the slope
  const lean = (z, p) =>
    z === 'OLDTOWN'
      ? -0.38 * Math.exp(-f.old[p] / 260)
      : z === 'POOR'
        ? -0.3 * Math.exp(-f.fr[p] / 500)
        : z === 'INDUSTRIAL' || z === 'PORT'
          ? -0.25 * Math.exp(-f.sea[p] / 700) - 0.15 * Math.exp(-f.fr[p] / 500)
          : z === 'HILLSIDE'
            ? -1.2 * Math.min(0.25, f.s[p]) + (f.s[p] < 0.07 ? 0.5 : 0)
            : z === 'COMMERCIAL' || z === 'CBD'
              ? -0.35 * f.a[p]
              : 0;
  const LOOSE = {
    CBD: 0.15,
    COMMERCIAL: 0.25,
    VERTICAL: 0.2,
    OLDTOWN: 0.75,
    DANCHI: 0.8,
    TECH: 0.7,
    INDUSTRIAL: 0.35,
    PORT: 0.2,
    RES_HIGH: 0.5,
  }; // how much a quarter mixes with ordinary housing at its rim
  const KEEP = { DANCHI: 5, RES_HIGH: 1.2, CIVIC: 2.6, HILLSIDE: 11, WATERFRONT: 6.5, HERITAGE: 1, COMMERCIAL: 18.5 };
  for (const z of [
    'CBD',
    'COMMERCIAL',
    'CIVIC',
    'HERITAGE',
    'VERTICAL',
    'RES_HIGH',
    'WATERFRONT',
    'PORT',
    'INDUSTRIAL',
    'POOR',
    'OLDTOWN',
    'DANCHI',
    'TECH',
    'HILLSIDE',
  ]) {
    const w = TARGET[z] - (KEEP[z] || 0),
      c = L.filter(
        (p) =>
          dz(p).zone === z &&
          !zone[p] &&
          f.s[p] < (z === 'HILLSIDE' ? 0.4 : z === 'VERTICAL' ? 0.34 : z === 'POOR' ? 0.24 : 0.13) &&
          (z !== 'PORT' || f.sea[p] < 2300),
      );
    const at = new Map(c.map((p) => [p, f.t[p] * (1 + (LOOSE[z] ?? 0.4) * (rnd(p, 8) - 0.5)) + lean(z, p)]));
    c.sort((p, q) => at.get(p) - at.get(q) || p - q);
    for (const p of c) {
      if ((used[z] || 0) >= w) break;
      set(p, z);
    }
  }
  // ---- islands of special use inside ordinary housing, well apart from each other
  const scatter = (z, km2, gap, score) => {
    const c = L.filter((p) => !zone[p] && ORD.has(dz(p).zone) && f.s[p] < 0.09 && f.w[p] > 0.42)
        .map((p) => [p, score(p)])
        .filter((q) => q[1] > 0)
        .sort((a, b) => b[1] - a[1] || a[0] - b[0]),
      put = [];
    let s = 0;
    for (const [p] of c) {
      if (s >= km2) break;
      const A = ar[p] / KM2;
      if (A > 0.62 || A < 0.055 || put.some((q) => Math.hypot(f.x[p] - f.x[q], f.z[p] - f.z[q]) < gap)) continue;
      put.push(p);
      s += A;
      set(p, z);
    }
    return put;
  };
  const hous = (p) => dz(p).zone !== 'FARM' && dz(p).p < 0.8;
  scatter('RES_HIGH', KEEP.RES_HIGH, 2600, (p) =>
    dz(p).zone !== 'SUBURB' && dz(p).p > 0.55 && f.a[p] > 0.3 && f.a[p] < 0.75 && ar[p] < 300 ? 0.4 + rnd(p, 1) : 0,
  );
  scatter('CIVIC', KEEP.CIVIC, 3600, (p) => (hous(p) && f.a[p] < 0.4 && f.a[p] > 0.06 && ar[p] < 450 ? rnd(p, 2) : 0));
  scatter('DANCHI', KEEP.DANCHI, 2100, (p) =>
    hous(p) && f.a[p] < 0.34 && f.g[p] < 0.5 && ar[p] > 170 ? rnd(p, 3) + 0.4 * (0.6 - dz(p).p) : 0,
  );
  scatter('HERITAGE', KEEP.HERITAGE, 4200, (p) =>
    dz(p).zone !== 'FARM' && f.a[p] < 0.5 && ar[p] < 420 ? rnd(p, 4) + (f.s[p] > 0.03 && f.s[p] < 0.09 ? 0.6 : 0) : 0,
  );
  // ---- inhabited slopes
  {
    const c = L.filter(
      (p) =>
        !zone[p] &&
        f.s[p] > 0.095 &&
        f.s[p] < 0.4 &&
        (dz(p).zone === 'FARM' || dz(p).zone === 'SUBURB' ? f.w[p] > 0.42 && ar[p] > 40 : f.g[p] > 0.03) &&
        f.y[p] < 210,
    )
      .map((p) => [
        p,
        f.s[p] * 2 +
          0.5 * f.a[p] +
          0.8 * f.g[p] +
          (f.z[p] > 0 && f.x[p] < -13000 ? 0.4 : 0) -
          (dz(p).zone === 'FARM' ? 0.8 : 0),
      ])
      .sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    for (const [p] of c) {
      if ((used.HILLSIDE || 0) >= TARGET.HILLSIDE) break;
      set(p, 'HILLSIDE');
    }
  }

  // ---- what lies on top of the ordinary land: station centres, old highways, water fronts. o: 1 COMMERCIAL, 2 MIXED, 3 WATERFRONT
  const HARD = new Set(
      ['CBD', 'COMMERCIAL', 'HERITAGE', 'VERTICAL', 'INDUSTRIAL', 'PORT', 'RESORT', 'AIRPORT'].map((q) => Z[q]),
    ),
    SOFT = new Set(
      ['OLDTOWN', 'DANCHI', 'TECH', 'CIVIC', 'RES_HIGH', 'POOR', 'HILLSIDE', 'WATERFRONT'].map((q) => Z[q]),
    ),
    o = new Uint8Array(NN),
    over = (k, hard) => {
      const p = id[k];
      if (!p || R.sl[k] > 0.2) return false;
      const q = zone[p];
      return !HARD.has(q) && (hard || !SOFT.has(q));
    };
  for (const r of P.OLD_ROADS)
    fillLine(r.pts, r.w, (k) => {
      if ((over(k) || (id[k] && zone[id[k]] === Z.OLDTOWN && R.sl[k] < 0.2)) && f.w[id[k]] > 0.42) o[k] = 2;
    });
  const can = new Uint8Array(NN);
  rv.rivers
    .filter((r) => r.kind === 'canal')
    .forEach((r, i) => {
      const pts = r.pts.map((p) => [p.x, p.z]),
        at = (s) => {
          const q = s / 520,
            a = Math.floor(q),
            t = smooth(0.3, 0.7, q - a);
          return 210 * Math.max(0, lerp(hash01(i, a, 5), hash01(i, a + 1, 5), t) - 0.16);
        };
      fillLine(pts, at, (k) => {
        can[k] = 1;
      });
    }); // warehouses and quays: deep in some stretches, absent in others
  {
    let left = (TARGET.WATERFRONT - (used.WATERFRONT || 0)) * KM2;
    const c = [];
    for (let k = 0; k < NN; k++)
      if (over(k) && R.y[k] < 14) {
        const x = -HALF + (k % N) * RES,
          bay = dSea[k] < 340 && x > -9500 && x < 9000 && C.dRail[k] > 30;
        if (can[k] || bay) c.push([k, bay ? dSea[k] : 40 + 0.02 * Math.hypot(x - 4000, cx((k / N) | 0) - 7500)]);
      }
    c.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    for (const [k] of c) {
      if (left-- <= 0) break;
      o[k] = 3;
    }
  }
  const st = S.filter((s) => {
      const k = cell(s.x, s.z);
      return D[k] && dz(id[k] || 1);
    }).map((s) => ({ ...s, d: byId.get(D[cell(s.x, s.z)]) })),
    belt = new Uint8Array(NN);
  const need = (TARGET.COMMERCIAL - (used.COMMERCIAL || 0)) * KM2;
  let lo = 0.55,
    hi = 1.6,
    core = null;
  for (let it = 0; it < 7; it++) {
    const g = (lo + hi) / 2;
    core = new Uint8Array(NN);
    let c = 0;
    for (const s of st) {
      const r =
        g * (34 + 35 * s.rank) * (s.d.zone === 'FARM' ? 0 : s.d.zone === 'SUBURB' || s.d.zone === 'POOR' ? 0.85 : 1);
      if (r < 104) continue;
      tiles(s.x, s.z, r, s.d, hashN(s.rank * 100, Math.round(s.x)), (k) => {
        if (!core[k] && over(k, true)) {
          core[k] = 1;
          c++;
        }
      });
    }
    if (c > need) hi = g;
    else lo = g;
  }
  const gc = (lo + hi) / 2;
  for (let b = Math.min(1.1, gc), n = Infinity; n > 30 * KM2; b *= 0.9) {
    belt.fill(0);
    n = 0;
    for (const s of st)
      tiles(
        s.x,
        s.z,
        Math.max(120, (90 + 74 * s.rank) * b),
        s.d,
        hashN(7, Math.round(s.x)),
        (k) => {
          if (!belt[k] && over(k)) {
            belt[k] = 1;
            n++;
          }
        },
        1.4,
      );
    if (b < 0.4) break;
  }
  for (const s of st)
    if (s.d.zone !== 'FARM')
      tiles(s.x, s.z, 140, s.d, hashN(9, Math.round(s.x)), (k) => {
        if (over(k, true)) belt[k] = 1;
      }); // the station front, also in old towns and estates
  for (let k = 0; k < NN; k++) {
    if (belt[k] && o[k] !== 3) o[k] = 2;
    if (core[k]) o[k] = 1;
    else if (o[k] === 2 && acc.A[k] > 0.62 && over(k)) o[k] = 1;
  }
  for (let k = 0; k < NN; k++) if (o[k]) f.ov[id[k]]++;
  let on = [0, 0, 0, 0];
  for (let k = 0; k < NN; k++) on[o[k]]++;
  log(
    'centre factor',
    gc.toFixed(2),
    'on top: commercial',
    (on[1] / KM2).toFixed(1),
    'mixed',
    (on[2] / KM2).toFixed(1),
    'waterfront',
    (on[3] / KM2).toFixed(1),
    'pieces',
    L.length,
  );

  // ---- the ordinary land by rank
  const rank = L.filter((p) => !zone[p])
    .map((p) => {
      const d = dz(p),
        s =
          BASE[d.zone] +
          1.75 * f.a[p] +
          1.5 * (f.g[p] - 0.38) +
          0.7 * (d.p - 0.6) * (d.zone === 'RES_LOW' ? -0.8 : 1) -
          7 * Math.max(0, f.s[p] - 0.05) -
          (f.y[p] > 130 ? 0.6 : 0) +
          (BASE[d.zone] < 0.95
            ? 2.6 * (f.w[p] - 0.45) + 0.35 * Math.exp(-f.old[p] / 500) + (rnd(p, 5) - 0.5) * 0.42
            : (rnd(p, 5) - 0.5) * 0.85);
      return [p, s];
    })
    .sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  {
    let q = 0,
      left = 0;
    const quota = ORDER.map((z) => (TARGET[z] - (z === 'MIXED' ? on[2] / KM2 : 0)) * KM2);
    left = quota[0];
    for (const [p] of rank) {
      const A = ar[p] - f.ov[p];
      while (q < 4 && left <= 0) {
        q++;
        left += q < 4 ? quota[q] : 0;
      }
      if (q > 3 || f.s[p] > 0.2) {
        zone[p] = Z.FARM;
        continue;
      }
      zone[p] = Z[ORDER[q]];
      left -= A;
    }
  }
  // ---- villages: a hamlet every two kilometres or so in the open country, on flat ground near water and roads
  {
    const c = L.filter((p) => zone[p] === Z.FARM && f.s[p] < 0.09 && f.y[p] < 330)
        .map((p) => [p, rnd(p, 6) + 1.5 * f.a[p] - 4 * f.s[p]])
        .sort((a, b) => b[1] - a[1] || a[0] - b[0]),
      put = [];
    for (const [p] of c) {
      if (put.some((q) => Math.hypot(f.x[p] - f.x[q], f.z[p] - f.z[q]) < 1900)) continue;
      put.push(p);
    }
    const vil = new Uint8Array(NN);
    for (const p of put)
      tiles(
        f.x[p],
        f.z[p],
        125 + 70 * rnd(p, 7),
        dz(p),
        p,
        (k) => {
          if (id[k] && zone[id[k]] === Z.FARM && !woods[k]) vil[k] = 1;
        },
        2.2,
      );
    for (let k = 0; k < NN; k++) if (vil[k]) o[k] = 4;
    log('villages', put.length);
  }
  const out = new Uint8Array(NN),
    dist = new Uint16Array(NN),
    OZ = [0, Z.COMMERCIAL, Z.MIXED, Z.WATERFRONT, Z.SUBURB];
  for (let k = 0; k < NN; k++) {
    const p = id[k];
    dist[k] = p ? di[p] : D[k];
    const q = fixed[k] || (p ? OZ[o[k]] || zone[p] : 0);
    out[k] = q === Z.FARM && woods[k] ? Z.FOREST : q;
  }
  return { zones: clean(out, R.wat), dist, piece: id, gc };
}
const NOT = new Set([Z.WATER, Z.NONE, Z.PARK, Z.RAILYARD, Z.AIRPORT, Z.RIVERSIDE]);
/** No patch below 4 ha, no threads: streams and canals do not separate, they are laid over the result. */
export function clean(a, wat) {
  const b = a.slice(),
    thin = [];
  for (let k = 0; k < NN; k++)
    if (wat[k] && wat[k] !== 1) {
      b[k] = Z.WATER;
      thin.push(k);
    }
  // small water takes the zone beside it while patches are counted
  for (let pass = 0; pass < 2; pass++)
    for (const k of thin)
      if (b[k] === Z.WATER) {
        const c = [k - 1, k + 1, k - N, k + N]
          .map((q) => b[q])
          .find((v) => v && v !== Z.WATER && v !== Z.RIVERSIDE && v !== Z.PARK);
        if (c) b[k] = c;
      }
  const t = tidy(b, MIN, (v) => !NOT.has(v));
  for (let k = 0; k < NN; k++) if (wat[k]) t[k] = Z.WATER;
  return enclosed(tidy(t, MIN, (v) => !NOT.has(v)));
}
/** Slivers shut in by parks and banks join them. */
function enclosed(z) {
  const key = new Int32Array(NN);
  for (let k = 0; k < NN; k++) key[k] = NOT.has(z[k]) ? 0 : z[k] + 1;
  const Q = pieces(key),
    n = new Int32Array(Q.n + 1),
    nb = new Map();
  for (let k = 0; k < NN; k++) n[Q.id[k]]++;
  for (let k = N; k < NN - N; k++) {
    const p = Q.id[k];
    if (!p || n[p] >= MIN) continue;
    for (const q of [k - 1, k + 1, k - N, k + N])
      if (Q.id[q] !== p && z[q] !== Z.WATER) {
        const c = nb.get(p) || {};
        c[z[q]] = (c[z[q]] || 0) + 1;
        nb.set(p, c);
      }
  }
  for (let k = 0; k < NN; k++) {
    const c = nb.get(Q.id[k]);
    if (!c || n[Q.id[k]] >= MIN) continue;
    const b = Object.entries(c).sort((a, q) => q[1] - a[1] || a[0] - q[0]);
    z[k] = +b[0][0] === Z.AIRPORT ? z[k] : +b[0][0];
  }
  return z;
}

/** Prosperity and density 0..1: level of the quarter, falling a little from its anchor, peaks at stations, a step between neighbourhoods. */
export function intensity(P, R, zones, dist, T, piece, acc, S) {
  const byId = new Map(P.DISTRICTS.map((d) => [d.id, d])),
    I = new Float32Array(NN),
    skip = new Uint8Array(NN),
    peak = new Float32Array(NN);
  const top = [
    ...S.filter((s) => s.rank >= 6).map((s) => [s.x, s.z, 260 + 26 * s.rank, s.hub ? 1 : 0.62]),
    ...P.LANDMARKS.filter((l) => l.zone === 'CBD' || l.id === 'sakaya_sky' || l.id === 'sky_spire').map((l) => [
      l.x,
      l.z,
      420,
      1,
    ]),
  ];
  for (const [x, z, r, m] of top)
    for (let j = col(z - r * 2.6); j <= col(z + r * 2.6); j++)
      for (let i = col(x - r * 2.6); i <= col(x + r * 2.6); i++) {
        const q = Math.hypot(cx(i) - x, cx(j) - z) / r;
        if (q < 2.6) peak[j * N + i] = Math.max(peak[j * N + i], m * Math.exp(-q * q * 0.9));
      }
  const front = new Float32Array(NN);
  for (const s of S)
    if (s.rank < 6)
      for (let j = col(s.z - 420); j <= col(s.z + 420); j++)
        for (let i = col(s.x - 420); i <= col(s.x + 420); i++)
          front[j * N + i] = Math.max(
            front[j * N + i],
            (0.09 + 0.014 * s.rank) * Math.exp(-(((cx(i) - s.x) ** 2 + (cx(j) - s.z) ** 2) / 190 ** 2)),
          );
  const F = {
    [Z.CBD]: (p, a, t, h) => 0.62 * p + 0.38 * h,
    [Z.COMMERCIAL]: (p, a) => 0.07 + 0.74 * p + 0.42 * a,
    [Z.VERTICAL]: (p, a, t, h) => 0.66 * p + 0.34 * Math.max(h, a),
    [Z.RES_HIGH]: (p, a, t) => Math.max(0.55, p) + 0.12 * a - 0.12 * t,
    [Z.MIXED]: (p, a) => 0.74 * p + 0.4 * a,
    [Z.POOR]: (p, a, t) => 0.12 + 0.1 * t + 0.1 * a,
    [Z.FARM]: () => 0.14,
    [Z.SUBURB]: (p, a) => Math.min(0.66, 0.84 * p + 0.36 * a),
    [Z.RES_LOW]: (p, a) => 0.86 * p + 0.3 * a,
    [Z.HILLSIDE]: (p, a) => 0.94 * p + 0.15 * a,
    [Z.DANCHI]: (p, a) => 0.86 * p + 0.3 * a,
    [Z.INDUSTRIAL]: (p) => p,
    [Z.PORT]: (p) => p,
  };
  for (let k = 0; k < NN; k++) {
    const d = byId.get(dist[k]),
      q = zones[k];
    if (!d || q === Z.WATER) {
      skip[k] = 1;
      continue;
    }
    if (q === Z.FOREST || q === Z.PARK || q === Z.RIVERSIDE || q === Z.RAILYARD) {
      I[k] = d.p * (q === Z.FOREST ? 0.25 : 0.7);
      skip[k] = 1;
      continue;
    }
    const t = Math.min(1.3, T[k]),
      f = F[zones[k]],
      step = piece[k] ? (hash01(piece[k], 77) - 0.5) * 0.13 : 0,
      p = d.p * (ORD.has(d.zone) ? 1 - 0.05 * t : 1 - 0.16 * t * t);
    const v = clamp(
      (f ? f(p, acc.A[k], t, peak[k]) : 0.82 * p + 0.34 * acc.A[k]) + step * (0.4 + p) + front[k],
      0.04,
      1,
    );
    I[k] = q === Z.COMMERCIAL || q === Z.MIXED || q === Z.CIVIC || q === Z.CBD ? v + (1 - v) * 0.62 * peak[k] : v;
  }
  const out = blur(blur(I, 2, skip), 1, skip);
  for (let k = 0; k < NN; k++) if (skip[k]) out[k] = I[k];
  return out;
}
