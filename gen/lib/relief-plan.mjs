// Geometry behind the relief, all derived from the plan tables: shore line and islands, terrace rims and scarps, terrace and lowland surfaces, river floors, level sites.
// Main thread only; the results are plain typed arrays that gen/lib/relief-kernel.mjs rasters.
import { catmull, resample, closestOnLine, polyLen, pointAt, segInt, inPoly, lotCorners } from '../../core/geo.js';
import { Noise, clamp, lerp, smooth } from '../../core/noise.js';
import { hash01, hashStr } from '../../core/rng.js';
import { obstacles } from './obstacles.mjs';
import { riverLines } from './riverlines.mjs';
import * as P from '../../plan/masterplan.js';

export const G = { x0: -27000, n40: 1351, n100: 541 }; // the coarse grids reach 3 km beyond the map, so that ranges and slopes do not end at its border
const N = new Noise(P.CITY.seed + 5),
  seg = (p) => p.length - 1;

// ------------------------------------------------------------------------------------------------ level sites
/** Pads, yards and large parks that need nearly level ground: [{ id, x, z, yaw, u0, u1, v0, v1, kind, tilt, free, ... }], large ones first. */
export function levelSites() {
  const out = [];
  for (const o of [
    ...obstacles().filter((q) => q.kind !== 'lake' && q.id !== 'moat'),
    ...P.LANDMARKS.filter((l) => l.id === 'sakaya_crossing').map((l) => ({ ...l, kind: 'landmark' })),
  ]) {
    const s = P.SITES[o.id] || {},
      park = o.kind === 'park';
    if (s.kind === 'none' || (park && o.w * o.d < 1e5)) continue;
    out.push({
      id: o.id,
      type: o.kind,
      x: o.x,
      z: o.z,
      yaw: o.yaw,
      u0: -o.w / 2,
      u1: o.w / 2,
      v0: s.d0 ?? -o.d / 2,
      v1: s.d1 ?? o.d / 2 + (s.f ? s.f - s.free : 0),
      kind: s.kind || 'level',
      tilt: s.tilt ?? (park ? 0.012 : o.w * o.d > 1e5 ? 0.003 : 0),
      free: s.free ?? 34,
      s,
    });
  }
  return out.sort((a, b) => (b.u1 - b.u0) * (b.v1 - b.v0) - (a.u1 - a.u0) * (a.v1 - a.v0) || (a.id < b.id ? -1 : 1));
}
/** Local coordinates of (x, z) and the distance outside the rectangle of the site (0 inside). */
export function siteAt(s, x, z) {
  const c = Math.cos(s.yaw),
    q = Math.sin(s.yaw),
    dx = x - s.x,
    dz = z - s.z,
    u = dx * c - dz * q,
    v = dx * q + dz * c;
  return { u, v, d: Math.hypot(Math.max(s.u0 - u, 0, u - s.u1), Math.max(s.v0 - v, 0, v - s.v1)) };
}

/** A line through control points with natural irregularities: `amp` metres sideways over about `wave` metres, none beside level sites. */
function natural(pts, step, amp, wave, sites, seed) {
  const l = resample(catmull(pts, step), step);
  if (!amp) return l;
  let s = 0;
  return l.map((p, i) => {
    if (i) s += Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]);
    if (!i || i === seg(l)) return p;
    const a = l[i - 1],
      b = l[i + 1],
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      q = Math.hypot(dx, dz) || 1;
    let f = 1;
    for (const o of sites) {
      const d = siteAt(o, p[0], p[1]).d;
      if (d < 260) f = Math.min(f, smooth(90, 260, d));
    }
    const o = N.fbm(s / wave, seed * 3.7, 3) * amp * 1.6 * f;
    return [p[0] - (dz / q) * o, p[1] + (dx / q) * o, ...p.slice(2)];
  });
}

// ------------------------------------------------------------------------------------------------ rivers
const DAM = P.LAKES.find((l) => l.dam)?.dam,
  LAKE = P.LAKES.find((l) => l.dam)?.level ?? 0;
/** Floors the relief keeps for the rivers: per river the points { x, z, y (floor height), h (half width of the water), l, r (flat width left and right), lake }. */
export function riverFloors(inRange) {
  return riverLines()
    .filter((r) => r.kind !== 'canal')
    .map((r) => {
      const p = r.pts,
        out = [];
      let i0 = -1,
        i1 = -1; // stretch below the reservoir: from its upper end down to the dam
      if (DAM) {
        let best = 400;
        p.forEach((q, i) => {
          const d = Math.hypot(q.x - DAM.x, q.z - DAM.z);
          if (d < best) {
            best = d;
            i1 = i;
          }
        });
        if (i1 >= 0) {
          i0 = i1;
          while (i0 > 0 && p[i0 - 1].level < LAKE + 0.6) i0--;
        }
      }
      const len = (a, b) => {
          let s = 0;
          for (let i = a + 1; i <= b; i++) s += Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z);
          return s;
        },
        L = i1 > i0 ? len(i0, i1) : 1,
        foot = P.SITES.dam.floor;
      let run = 0;
      for (let i = 0; i < p.length; i++) {
        const q = p[i],
          lake = i1 >= 0 && i >= i0 && i <= i1,
          mt = inRange(q.x, q.z);
        if (i > i0 && lake) run += Math.hypot(q.x - p[i - 1].x, q.z - p[i - 1].z);
        const wide = r.kind === 'stream' ? clamp(40 + q.w * 4, 60, 130) : clamp(30 + q.w * 4.2, 70, 620),
          def = mt ? clamp(q.w * 0.5, 8, 34) : wide,
          dg = DAM ? Math.hypot(q.x - DAM.x, q.z - DAM.z) : 1e9,
          gorge = i1 >= 0 ? smooth(250, 1300, dg) : 1;
        const low = q.crestL !== undefined && q.crestL !== null && q.cs !== 'trench';
        let y = q.level + (low || q.fh === undefined ? P.LOWLAND.over : q.fh);
        if (lake) y = Math.min(LAKE - 1.5, q.lake ? q.bed : lerp(LAKE - 1.5, foot, run / L));
        else if (i > i1 && i1 >= 0 && dg < 900) y = Math.max(foot, y);
        const t = run / L,
          w = lake ? 30 + 230 * smooth(0.06, 0.42, t) * (1 - smooth(0.66, 0.9, t)) : q.w / 2;
        out.push({
          mt,
          x: q.x,
          z: q.z,
          y,
          h: w,
          l: (q.flL ?? def) * (mt ? gorge : 1),
          r: (q.flR ?? def) * (mt ? gorge : 1),
          lake,
          low,
        });
      }
      for (let i = 1; i < out.length; i++) out[i].y = Math.min(out[i].y, out[i - 1].y); // never uphill
      return { id: r.id, kind: r.kind, pts: r.arm ? [] : straighten(out) };
    });
}

/** Valley of a small winding stream: a calmer line whose floor is wide enough for every bend, so that the valley sides do not copy the bends. */
function straighten(p) {
  const n = p.length,
    s = [0];
  for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z));
  const win = p.map((q, i) =>
    q.mt || q.lake || q.h > 23 ? 0 : clamp(q.h * 32, 170, 420) * Math.min(1, Math.min(s[i], s[n - 1] - s[i]) / 400),
  );
  for (let k = 0; k < 2; k++) {
    for (let i = 1; i < n; i++) win[i] = Math.min(win[i], win[i - 1] + (s[i] - s[i - 1]) * 0.6);
    for (let i = n - 2; i >= 0; i--) win[i] = Math.min(win[i], win[i + 1] + (s[i + 1] - s[i]) * 0.6);
  }
  const mean = (i, f) => {
    let a = 0,
      w = 0;
    const W = win[i];
    if (W < 1) return f(i);
    for (let d = -1; d <= 1; d += 2)
      for (let j = d < 0 ? i : i + 1; j >= 0 && j < n && Math.abs(s[j] - s[i]) < W; j += d) {
        const g = 1 - Math.abs(s[j] - s[i]) / W;
        a += g * f(j);
        w += g;
      }
    return a / w;
  };
  const c = p.map((q, i) => [mean(i, (j) => p[j].x), mean(i, (j) => p[j].z)]),
    e = p.map((q, i) => {
      const a = c[Math.max(0, i - 2)],
        b = c[Math.min(n - 1, i + 2)],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        o = ((q.x - c[i][0]) * (b[1] - a[1]) - (q.z - c[i][1]) * (b[0] - a[0])) / l;
      return [q.h + q.l + o, q.h + q.r - o];
    });
  const top = (i, v) => {
      let m = e[i][v];
      for (let d = -1; d <= 1; d += 2)
        for (let j = i; j >= 0 && j < n && Math.abs(s[j] - s[i]) < win[i] * 0.8; j += d) m = Math.max(m, e[j][v]);
      return m;
    },
    L = p.map((_, i) => top(i, 0)),
    R = p.map((_, i) => top(i, 1));
  return p.map((q, i) => ({
    ...q,
    x: c[i][0],
    z: c[i][1],
    l: mean(i, (j) => L[j]) - q.h,
    r: mean(i, (j) => R[j]) - q.h,
  }));
}

// ------------------------------------------------------------------------------------------------ surfaces
/** Thin plate spline through [x, z, h]: a smooth surface with little curvature. Returns f(x, z). */
function plate(pts, soft = 1e-3) {
  const n = pts.length,
    S = 1e4,
    U = (r2) => (r2 < 1e-12 ? 0 : r2 * Math.log(r2) * 0.5),
    m = n + 3,
    A = Array.from({ length: m }, () => new Float64Array(m + 1)),
    X = pts.map((p) => [p[0] / S, p[1] / S]);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) A[i][j] = U((X[i][0] - X[j][0]) ** 2 + (X[i][1] - X[j][1]) ** 2) + (i === j ? soft : 0);
    A[i][n] = A[n][i] = 1;
    A[i][n + 1] = A[n + 1][i] = X[i][0];
    A[i][n + 2] = A[n + 2][i] = X[i][1];
    A[i][m] = pts[i][2];
  }
  for (let c = 0; c < m; c++) {
    let p = c;
    for (let i = c + 1; i < m; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
    [A[c], A[p]] = [A[p], A[c]];
    for (let i = c + 1; i < m; i++) {
      const f = A[i][c] / A[c][c];
      if (f) for (let j = c; j <= m; j++) A[i][j] -= f * A[c][j];
    }
  }
  const w = new Float64Array(m);
  for (let i = m - 1; i >= 0; i--) {
    let s = A[i][m];
    for (let j = i + 1; j < m; j++) s -= A[i][j] * w[j];
    w[i] = s / A[i][i];
  }
  return (x, z) => {
    const a = x / S,
      b = z / S;
    let s = w[n] + w[n + 1] * a + w[n + 2] * b;
    for (let i = 0; i < n; i++) s += w[i] * U((a - X[i][0]) ** 2 + (b - X[i][1]) ** 2);
    return s;
  };
}
/** Height of the terraces (fan surface) on the 100 m grid, lifted to broad swells where a stream of the plan would otherwise run on top of the land. `upland(x, z)`: is it terrace? */
export function terraceSurface(floors, upland) {
  const n = G.n100,
    a = new Float32Array(new SharedArrayBuffer(n * n * 4)),
    f = plate(P.TERRACE_LEVELS),
    lift = new Float32Array(n * n),
    at = (v) => Math.round((v - G.x0) / 100);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++)
      a[j * n + i] = clamp(f(clamp(G.x0 + i * 100, -24500, 24500), clamp(G.x0 + j * 100, -23500, 11000)), 14, 132);
  for (const r of floors)
    r.pts.forEach((p, q) => {
      if (q % 6 || p.lake || p.low || Math.abs(p.x) > 26000 || Math.abs(p.z) > 26000 || !upland(p.x, p.z)) return;
      const need = p.y + 7.5 - a[at(p.z) * n + at(p.x)];
      if (need < 0) return;
      const R = 900 + need * 45,
        c = Math.ceil(R / 100);
      for (let j = Math.max(0, at(p.z) - c); j <= Math.min(n - 1, at(p.z) + c); j++)
        for (let i = Math.max(0, at(p.x) - c); i <= Math.min(n - 1, at(p.x) + c); i++) {
          const v = need * (1 - smooth(R * 0.12, R, Math.hypot(G.x0 + i * 100 - p.x, G.x0 + j * 100 - p.z)));
          if (v > lift[j * n + i]) lift[j * n + i] = v;
        }
    });
  for (let k = 0; k < n * n; k++) a[k] += lift[k];
  return a;
}
/** Height of the lowland on the 100 m grid: a membrane that hangs between the rivers, the shore and the levels of the plan. */
export function lowlandSurface(floors, coast) {
  const n = G.n100,
    a = new Float32Array(new SharedArrayBuffer(n * n * 4)),
    fix = new Uint8Array(n * n),
    w = new Float32Array(n * n),
    t = new Float32Array(n * n),
    at = (v) => Math.round((v - G.x0) / 100),
    L = P.LOWLAND;
  for (const e of P.LOWLAND_LEVELS)
    for (let j = at(e[1]) - 12; j <= at(e[1]) + 12; j++)
      for (let i = at(e[0]) - 12; i <= at(e[0]) + 12; i++) {
        if (i < 0 || j < 0 || i >= n || j >= n) continue;
        const q = 0.14 * Math.exp(-((((i - at(e[0])) ** 2 + (j - at(e[1])) ** 2) * 1e4) / 4.5e5));
        w[j * n + i] += q;
        t[j * n + i] += q * e[2];
      }
  for (const r of floors)
    for (const p of r.pts) {
      if (p.lake || Math.abs(p.x) > 27000 || Math.abs(p.z) > 27000) continue;
      const R = p.h + Math.min(260, Math.max(p.l, p.r));
      for (let j = at(p.z - R); j <= at(p.z + R); j++)
        for (let i = at(p.x - R); i <= at(p.x + R); i++)
          if (
            i >= 0 &&
            j >= 0 &&
            i < n &&
            j < n &&
            Math.hypot(G.x0 + i * 100 - p.x, G.x0 + j * 100 - p.z) <= Math.max(R, 72)
          ) {
            const k = j * n + i;
            a[k] = fix[k] ? Math.min(a[k], p.y) : p.y;
            fix[k] = 1;
          }
    }
  for (const p of coast) {
    const k = clamp(at(p[1]), 0, n - 1) * n + clamp(at(p[0]), 0, n - 1);
    if (!fix[k]) {
      a[k] = p[2];
      fix[k] = 1;
    }
  }
  for (let k = 0; k < n * n; k++) if (!fix[k]) a[k] = w[k] > 0.02 ? t[k] / w[k] : 6;
  for (let step = 32; step >= 1; step >>= 1)
    for (let it = 0; it < (step === 1 ? 160 : 60); it++)
      for (let j = 0; j < n; j += step)
        for (let i = 0; i < n; i += step) {
          // coarse to fine relaxation
          const k = j * n + i;
          if (fix[k]) continue;
          const s =
              (a[k - (i >= step ? step : 0)] +
                a[k + (i + step < n ? step : 0)] +
                a[k - (j >= step ? step * n : 0)] +
                a[k + (j + step < n ? step * n : 0)]) /
              4,
            q = w[k] * step * step;
          a[k] = (s + q * (w[k] ? t[k] / w[k] : 0)) / (1 + q);
          if (step > 1 && it === 59)
            for (let v = 0; v < step && j + v < n; v++)
              for (let u = 0; u < step && i + u < n; u++) {
                const m = (j + v) * n + i + u;
                if (!fix[m]) a[m] = a[k];
              }
        }
  for (let k = 0; k < n * n; k++) a[k] = Math.max(L.min, a[k]);
  return a;
}

// ------------------------------------------------------------------------------------------------ terraces, valleys, ranges
export function landLines(sites) {
  const uplands = P.UPLANDS.map((u, i) => {
    const rim = natural(u.rim, 60, 42, 620, sites, 11 + i);
    return { id: u.id, rim, poly: [...rim, ...u.back] };
  });
  const scarps = P.SCARPS.map((s, i) => ({
    id: s.id,
    sgn: s.up === 'R' ? 1 : -1,
    pts: natural(s.pts, 80, 55, 800, sites, 31 + i),
  }));
  const ranges = P.RANGES.map((r, i) => {
    const f = natural(r.front, 90, r.id.startsWith('hill') ? 60 : 130, 900, sites, 51 + i);
    let poly = f;
    if (r.river) {
      const l = riverLines().find((q) => q.id === r.river).pts,
        e = f[f.length - 1];
      let k = 0,
        b = 1e18;
      l.forEach((p, q) => {
        const d = (p.x - e[0]) ** 2 + (p.z - e[1]) ** 2;
        if (d < b) {
          b = d;
          k = q;
        }
      });
      poly = [
        ...f,
        ...l
          .slice(0, k + 1)
          .reverse()
          .map((p) => [p.x, p.z]),
        [l[0].x, -31000],
        ...r.back,
      ];
    }
    return { id: r.id, sea: !!r.sea, front: r.rise, poly };
  });
  const crests = [...P.RIDGES, ...P.SPURS].map((r) => ({ id: r.id, pts: resample(catmull(r.pts, 200), 200) }));
  const forms = P.LOWLAND_FORMS.map((f) => ({ ...f, pts: resample(catmull(f.pts, 60), 80) }));
  const floors = P.RANGE_VALLEYS.map((v) => ({ id: v.id, bench: v.bench || 0, pts: resample(catmull(v.pts, 60), 50) }));
  return { uplands, scarps, ranges, crests, forms, floors };
}

// ------------------------------------------------------------------------------------------------ shore
const sagArc = (a, b, sag, step) => {
  const n = Math.max(6, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)),
    dx = b[0] - a[0],
    dz = b[1] - a[1],
    l = Math.hypot(dx, dz),
    o = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      s = sag * (1 - (2 * t - 1) ** 2) * (1 + 0.25 * (0.5 - t));
    o.push([a[0] + dx * t + (dz / l) * s, a[1] + dz * t - (dx / l) * s]);
  }
  return o;
};
/** The shore from west to east: { line: [[x, z]], types: [per segment], tall: [per segment, height of the land behind it] }. `land(x, z)`: height of the eroded cape, for its headlands and coves. */
export function shoreLine(land) {
  const line = [],
    types = [],
    tall = [],
    guide = resample(catmull(P.COAST, 60), 40),
    put = (p, t, h = 0) => {
      if (line.length) {
        types.push(t);
        tall.push(h);
      }
      line.push([Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]);
    };
  for (const s of P.SHORE) {
    if (s.pts) {
      for (const p of s.pts) put(p, s.t);
      continue;
    }
    if (s.arc) {
      for (const p of sagArc(...s.arc, s.sag, 60)) put(p, s.t);
      continue;
    }
    const g = guide.filter((p) => p[0] >= s.spurs[0] && p[0] <= s.spurs[1]),
      nm = (i) => {
        const a = g[Math.max(0, i - 2)],
          b = g[Math.min(seg(g), i + 2)],
          l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
      }; // unit vector towards the land
    let h = g.map((p, i) => {
      const [nx, nz] = nm(i);
      let m = 0;
      for (const d of [-60, 0, 60, 120, 180]) m += land(p[0] + nx * d, p[1] + nz * d);
      return m / 5;
    });
    const ease = (a, r) =>
      a.map((_, i) => {
        let q = 0,
          c = 0;
        for (let k = -r; k <= r; k++)
          if (a[i + k] !== undefined) {
            const w = 1 - Math.abs(k) / (r + 1);
            q += a[i + k] * w;
            c += w;
          }
        return q / c;
      });
    h = ease(h, 3);
    const o = ease(
        h.map((v, i) => clamp((v - 34) * 3.4, -170, 190) + N.fbm(g[i][0] / 230, 4.4, 3) * 34),
        2,
      ),
      end = (i) => smooth(0, 9, i) * smooth(0, 9, seg(g) - i);
    g.forEach((p, i) => {
      const [nx, nz] = nm(i),
        q = -o[i] * end(i);
      put([p[0] + nx * q, p[1] + nz * q], h[i] > 24 ? 'cliff' : h[i] > 13 ? 'rock' : 'beach', h[i]);
    });
  }
  return openMouths({ line, types, tall });
}
/** Cuts the mouths of rivers and canals into the shore: as wide as the water there, 90 m deep. */
function openMouths(s) {
  for (const r of riverLines()) {
    const p = r.pts,
      e = p[p.length - 1],
      b = pointAt(
        p.map((q) => [q.x, q.z]),
        Math.max(0, polyLen(p.map((q) => [q.x, q.z])) - 160),
      ),
      l = Math.hypot(e.x - b.x, e.z - b.z);
    if (l < 1) continue;
    const dx = (e.x - b.x) / l,
      dz = (e.z - b.z) / l,
      h = e.w / 2;
    const cut = (o) => {
      const x = e.x + dz * o,
        z = e.z - dx * o;
      for (let i = 1; i < s.line.length; i++) {
        const q = segInt([x - dx * 420, z - dz * 420], [x + dx * 420, z + dz * 420], s.line[i - 1], s.line[i]);
        if (q) return { i, p: [q.x, q.z] };
      }
      return null;
    };
    const L = cut(h),
      R = cut(-h);
    if (!L || !R) continue;
    const [a, c, sa, sc] =
      L.i < R.i ||
      (L.i === R.i &&
        Math.hypot(L.p[0] - s.line[L.i - 1][0], L.p[1] - s.line[L.i - 1][1]) <
          Math.hypot(R.p[0] - s.line[L.i - 1][0], R.p[1] - s.line[L.i - 1][1]))
        ? [L, R, h, -h]
        : [R, L, -h, h];
    const mid = [e.x, e.z],
      m = Math.min(...[a, c].map((q) => (q.p[0] - mid[0]) * dx + (q.p[1] - mid[1]) * dz)) - 90,
      inner = (o) => [e.x + dz * o + dx * m, e.z - dx * o + dz * m],
      t = s.types[a.i - 1],
      rd = (q) => q.map((v) => Math.round(v * 10) / 10);
    const ins = [a.p, inner(sa), inner(sc), c.p].map(rd);
    s.line.splice(a.i, c.i - a.i, ...ins);
    s.types.splice(a.i - 1, c.i - a.i + 1, t, t, t, t, s.types[c.i - 1]);
    s.tall.splice(a.i - 1, c.i - a.i + 1, 0, 0, 0, 0, 0);
  }
  return s;
}
/** Outlines of the islands: [{ id, zh, kind, h, poly, types: [per edge] }]. Natural ones get headlands and a cove, small rocks stand off the cliffs. */
export function islandShapes(shore) {
  const out = P.ISLANDS.map((s) => {
    const c = Math.cos(s.yaw),
      q = Math.sin(s.yaw),
      W = ([u, v]) => [Math.round((s.cx + u * c + v * q) * 10) / 10, Math.round((s.cz - u * q + v * c) * 10) / 10],
      poly = [],
      types = [],
      put = (p, t) => {
        poly.push(W(p));
        types.push(t);
      },
      wall = s.id === 'port_a' || s.zone === 'PORT' ? 'industrial' : 'reclaimed';
    if (s.out)
      for (const p of s.out) {
        if (p.arc) for (const a of sagArc(p.arc[1], p.arc[0], p.sag, 50).reverse()) put(a, p.t);
        else put(p, wall);
      }
    else if (s.kind === 'natural') {
      const n = 72,
        f = s.cove;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2,
          d = Math.atan2(Math.sin(a - f.a), Math.cos(a - f.a)) / f.w,
          cv = Math.exp(-(d ** 4)),
          k = 1 + N.fbm(Math.cos(a) * 1.9 + 9, Math.sin(a) * 1.9, 3) * 0.26 - f.depth * cv;
        put([(Math.cos(a) * s.w * k) / 2, (Math.sin(a) * s.d * k) / 2], cv > 0.5 ? 'beach' : 'cliff');
      }
    } else {
      const a = s.w / 2,
        b = s.d / 2,
        t = s.cut || 0;
      for (const p of [
        [-a, -b + t],
        [-a + t, -b],
        [a - t, -b],
        [a, -b + t],
        [a, b - t],
        [a - t, b],
        [-a + t, b],
        [-a, b - t],
      ])
        put(p, wall);
    }
    return { id: s.id, zh: s.zh, kind: s.kind, h: s.h, poly, types, cx: s.cx, cz: s.cz };
  });
  let last = -1e9;
  shore.types.forEach((t, i) => {
    const a = shore.line[i],
      b = shore.line[i + 1],
      r = hash01(i, 77);
    if (t !== 'cliff' || shore.tall[i] < 48 || a[0] - last < 420 || r < 0.55 || a[0] < -24600) return;
    last = a[0];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]),
      nx = -(b[1] - a[1]) / l,
      nz = (b[0] - a[0]) / l,
      m = 1 + (r > 0.8 ? 1 : 0);
    for (let k = 0; k < m; k++) {
      const d = 48 + 60 * hash01(i, k, 5) + k * 46,
        R = 13 + 12 * hash01(i, k, 9),
        cx = a[0] + nx * d + (hash01(i, k, 3) - 0.5) * 60,
        cz = a[1] + nz * d,
        poly = [],
        types = [];
      for (let e = 0; e < 9; e++) {
        const w = (e / 9) * Math.PI * 2,
          q = R * (0.8 + 0.4 * hash01(i, k, e, 21));
        poly.push([Math.round((cx + Math.cos(w) * q) * 10) / 10, Math.round((cz + Math.sin(w) * q) * 10) / 10]);
        types.push('cliff');
      }
      if (closestOnLine(shore.line, cx, cz).d > R + 14)
        out.push({
          id: `rock_${i}_${k}`,
          zh: '礁岩',
          kind: 'natural',
          h: Math.round(7 + 13 * hash01(i, k, 11)),
          poly,
          types,
          cx,
          cz,
          stack: 1,
        });
    }
  });
  return out;
}
/** Shore segments for the kernel, 12 numbers each: ax, az, bx, bz, quay a, quay b, depth a, depth b, type (0 beach, 1 rock, 2 cliff, 3 built), land height behind, 0, island number (-1 = mainland). */
export function shoreSegments(shore, islands) {
  const S = P.SHORE_FORM,
    T = { beach: 0, rock: 1, cliff: 2 },
    out = [],
    add = (l, types, tall, isl, dp, h0) => {
      const n = types.length,
        cum = [0];
      for (let i = 0; i < n; i++) {
        const a = l[i],
          b = l[(i + 1) % l.length];
        cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
      }
      const dep = (s) => {
        let w = 0,
          v = 0;
        for (let q = -150; q <= 150; q += 50) {
          let e = s + q,
            i;
          if (isl >= 0) e = ((e % cum[n]) + cum[n]) % cum[n];
          let lo = 0,
            hi = n;
          while (hi - lo > 1) {
            i = (lo + hi) >> 1;
            if (cum[i] <= e) lo = i;
            else hi = i;
          }
          w++;
          v += dp && types[lo] === 'industrial' ? dp : S[types[lo]].depth;
        }
        return v / w;
      };
      for (let i = 0; i < n; i++) {
        const a = l[i],
          b = l[(i + 1) % l.length],
          L = cum[i + 1] - cum[i],
          m = Math.max(1, Math.round(L / 90)),
          f = S[types[i]],
          q = h0 || f.quay || 0;
        for (let k = 0; k < m; k++) {
          const s = k / m,
            t = (k + 1) / m;
          out.push(
            lerp(a[0], b[0], s),
            lerp(a[1], b[1], s),
            lerp(a[0], b[0], t),
            lerp(a[1], b[1], t),
            q,
            q,
            dep(cum[i] + L * s),
            dep(cum[i] + L * t),
            T[types[i]] ?? 3,
            tall?.[i] || 0,
            0,
            isl,
          );
        }
      }
    };
  add(shore.line, shore.types, shore.tall, -1);
  islands.forEach((q, i) =>
    add(q.poly, q.types, null, i, P.ISLANDS.find((s) => s.id === q.id)?.depth, q.kind === 'reclaimed' ? q.h : 0),
  );
  return new Float64Array(out);
}
export const landPolygon = (shore) => [...shore.line, [31000, -31000], [-31000, -31000]];
export { inPoly, lotCorners, hashStr };
