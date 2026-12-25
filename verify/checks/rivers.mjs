// Every river, stream, canal and lake over its whole length: 362 km, 15700 cross-sections, all crossings, all lots. Numbers: docs/reference/terrain-rivers.json.
import { DECK, zoneOf } from '../../core/constants.js';
import { inPoly, segInt } from '../../core/geo.js';
import { reader, Faults, course, onLine, inMap, at, quant, Grid, idx, n, RES, H, r1, r2, r3 } from '../lib/land.mjs';
export const title =
  'Rivers: levels, gradients, bends, junctions, valleys, dikes, lakes, crossings, nothing built in the water';
const DEG = 180 / Math.PI;

export function load(build) {
  const R = reader(build);
  return {
    raw: R.arr('terrain_raw.f32'),
    T: R.arr('terrain.f32'),
    W: R.arr('water_mask.u8'),
    rivers: R.json('rivers.json'),
    edges: R.net().edges,
    rail: R.json('rail.json').lines,
    lots: R.pack('buildings.skt').arrays,
  };
}
export const check = async ({ build, ref, log }) => analyse(load(build), ref('terrain-rivers').values, log);

/** Catchment in km2 at every node of a 40 m grid: the land is flooded from the sea and the border, water runs back the way the flood came. River courses are cut in first. */
function catchments(raw, C) {
  const m = 1201,
    h = new Float32Array(m * m),
    to = new Int32Array(m * m).fill(-1),
    A = new Float32Array(m * m).fill(0.0016),
    order = [],
    B = [];
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) h[j * m + i] = raw[Math.min(n - 1, j * 4) * n + Math.min(n - 1, i * 4)];
  for (const c of C)
    if (c.r.kind !== 'canal')
      c.p.forEach((q, i) => {
        if (!i || !inMap(q.x, q.z)) return;
        const a = c.p[i - 1],
          l = Math.max(1, Math.ceil((c.s[i] - c.s[i - 1]) / 15));
        for (let t = 0; t <= l; t++) {
          const k =
            Math.round((a.z + ((q.z - a.z) * t) / l + H) / 40) * m + Math.round((a.x + ((q.x - a.x) * t) / l + H) / 40);
          if (k >= 0 && k < m * m) h[k] = Math.min(h[k], a.level + ((q.level - a.level) * t) / l - 3);
        }
      });
  const seen = new Uint8Array(m * m),
    put = (k, y) => {
      const b = Math.max(0, Math.floor((y + 45) * 20));
      (B[b] ||= []).push(k);
    };
  for (let k = 0; k < m * m; k++) {
    const i = k % m;
    if (i === 0 || i === m - 1 || k < m || k >= m * m - m || h[k] < -3.5) {
      seen[k] = 1;
      put(k, h[k]);
    }
  }
  for (let b = 0; b < B.length; b++) {
    const l = B[b];
    if (l)
      for (let q = 0; q < l.length; q++) {
        const k = l[q];
        order.push(k);
        for (const o of [1, -1, m, -m, m + 1, m - 1, 1 - m, -m - 1]) {
          const u = k + o;
          if (u < 0 || u >= m * m || seen[u]) continue;
          seen[u] = 1;
          to[u] = k;
          put(u, Math.max(h[u], b / 20 - 45));
        }
      }
  }
  for (let q = order.length - 1; q >= 0; q--) if (to[order[q]] >= 0) A[to[order[q]]] += A[order[q]];
  return (x, z) => {
    const i = Math.round((x + H) / 40),
      j = Math.round((z + H) / 40);
    let v = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) v = Math.max(v, A[(j + b) * m + i + a] || 0);
    return v;
  };
}

/** Level of the river at the foot of a dam. */
const C0 = (RV, l) => {
  let b = l.level,
    d0 = 1e9;
  for (const r of RV.rivers)
    for (const q of r.pts) {
      const d = Math.hypot(q.x - l.dam.x, q.z - l.dam.z);
      if (!q.lake && q.level < l.level - 5 && d < d0) {
        d0 = d;
        b = q.level;
      }
    }
  return b;
};

export function analyse(D, V, log = () => {}) {
  const F = new Faults(),
    M = {},
    { raw, T, W } = D,
    RV = D.rivers,
    C = RV.rivers.map(course),
    by = new Map(C.map((c) => [c.r.id, c])),
    works = [
      ...RV.structures,
      ...RV.lakes
        .filter((l) => l.dam)
        .map((l) => ({
          kind: 'dam',
          x: l.dam.x,
          z: l.dam.z,
          w: l.dam.width,
          h: 54,
          level: l.level,
          level2: C0(RV, l),
        })),
    ],
    tamed = [];
  M.water = {
    rivers: C.filter((c) => c.r.kind === 'river').length,
    streams: C.filter((c) => c.r.kind === 'stream' && !c.r.arm).length,
    side_arms: C.filter((c) => c.r.arm).length,
    canals: C.filter((c) => c.r.kind === 'canal').length,
    km: Math.round(C.reduce((a, c) => a + c.len, 0) / 1000),
    lakes: RV.lakes.length,
  };
  for (const w of works)
    if (w.kind === 'dam')
      w.river = C.reduce(
        (a, c) => {
          const d = onLine(c.p, w.x, w.z).d;
          return d < a[0] ? [d, c.r.id] : a;
        },
        [1e9],
      )[1];
  const drops = new Map();
  for (const w of works)
    if (w.level - w.level2 > 0.3 && w.h && w.river) (drops.get(w.river) || drops.set(w.river, []).get(w.river)).push(w);
  // ---------------------------------------------------------------- long profile
  const G = {};
  let uphill = 0,
    steps = 0;
  const profile = {};
  for (const c of C) {
    const { r, p, s } = c;
    for (let i = 1; i < p.length; i++) {
      const d = p[i - 1].level - p[i].level;
      if (d < -0.005) {
        uphill++;
        F.add('water runs uphill', p[i].x, p[i].z, r3(-d), 0.005, -d * 1e4, { river: r.id });
      }
      const l = s[i] - s[i - 1];
      if (l > 40.5) F.add('river points too far apart', p[i].x, p[i].z, r1(l), 40, l, { river: r.id });
      if (d > 0.7 && d / l > 0.35 && !works.some((w) => Math.hypot(w.x - p[i].x, w.z - p[i].z) < 60 + l)) {
        steps++;
        F.add('drop without a weir, lock, fall or dam', p[i].x, p[i].z, r2(d), 0.7, d, { river: r.id });
      }
    }
    if (r.kind === 'canal' || r.arm) continue;
    // reaches with the same cross-section; falls and the dam are places, not slope. Which reference applies: gorge = mountain, fan = fan, below 1.2 m = tidal, else middle; side rivers may be steeper
    const fan = p.findLastIndex((q) => q.cs === 'fan'),
      cls = p.map((q, i) =>
        q.lake
          ? 'lake'
          : q.level < 1.2
            ? 'tidal'
            : q.cs === 'fan'
              ? 'fan'
              : q.cs === 'gorge' || i < fan
                ? r.kind === 'stream' || p[0].w < 11
                  ? 'torrent'
                  : 'mountain'
                : r.joins || r.kind === 'stream'
                  ? 'tributary'
                  : 'middle',
      ),
      fell = (drops.get(r.id) || [])
        .filter((w) => /dam|fall/.test(w.kind))
        .map((w) => [onLine(p, w.x, w.z).i, w.level - w.level2]);
    for (let a = 0; a < p.length - 1;) {
      let b = a + 1;
      while (b < p.length - 1 && cls[b] === cls[a]) b++;
      const len = s[b] - s[a],
        big = fell.reduce((v, q) => v + (q[0] >= a && q[0] < b ? q[1] : 0), 0),
        g = ((p[a].level - p[b].level - big) / len) * 1000,
        k = cls[a],
        q = p[(a + b) >> 1];
      const lim = {
        mountain: [V.river_gradient_mountain_permille.min, V.river_gradient_mountain_permille.max],
        fan: [V.river_gradient_fan_permille.min, V.river_gradient_fan_permille.max],
        middle: [V.river_gradient_middle_permille.min, V.river_gradient_fan_permille.max],
        tidal: [0, V.river_gradient_tidal_permille.max],
        tributary: [V.small_urban_river_gradient_permille.min, V.river_gradient_mountain_permille.max],
        torrent: [V.river_gradient_mountain_permille.min, 360],
        lake: [0, 0.2],
      }[k]; // torrent: brooks in the mountains, no number in the reference; above 20 degrees (360) no brook but a gully. The last metres of a brook above the sea may be steep: the reference speaks of big rivers
      if (len > 25 * q.w && len > 400) {
        (G[k] ||= []).push([r.id, r2(g), r1(len / 1000)]);
        if (k === 'tidal' && r.kind === 'stream') tamed.push(`${r.id} ${r2(g)}`);
        else if (g < lim[0] || g > lim[1])
          F.add(
            'gradient outside the reference',
            q.x,
            q.z,
            r2(g),
            lim.join(' to ') + ' per mille',
            1e3 * Math.max(lim[0] / Math.max(g, 1e-3), g / lim[1]),
            { river: r.id, reach: k, km: r1(len / 1000) },
          );
      }
      a = b;
    }
    // concave: area below the profile (length and height as 0..1) less than half, falls and the dam taken out
    const y = p.map((q) => q.level);
    for (const [o, h] of fell) for (let i = 0; i <= o; i++) y[i] -= h;
    let ar = 0;
    for (let i = 1; i < p.length; i++) ar += ((y[i] + y[i - 1]) / 2 - y[p.length - 1]) * (s[i] - s[i - 1]);
    const cv = ar / (c.len * (y[0] - y[p.length - 1]));
    profile[r.id] = r2(cv);
    if (cv > 0.5 && c.len > 3000)
      F.add('long profile is not concave', p[p.length >> 1].x, p[p.length >> 1].z, r2(cv), 0.5, cv * 1e3, {
        river: r.id,
      });
    // kinks: a stretch more than 2.5 times as steep as the one above it. Stretches of 1.5 km, on big rivers 4 km: their weirs stand 2 to 3 km apart
    const lv = (q) => {
      let i = 1;
      while (i < p.length - 1 && s[i] < q) i++;
      const t = Math.max(0, Math.min(1, (q - s[i - 1]) / (s[i] - s[i - 1] || 1)));
      return y[i - 1] + (y[i] - y[i - 1]) * t;
    };
    const wm = quant(
        p.map((q) => q.w),
        0.5,
      ),
      nw = p.filter((q, i) => i && p[i - 1].level - q.level > 0.5 && p[i - 1].level - q.level < 4).length,
      st = wm > 60 ? 4000 : Math.max(1500, Math.min(4000, (1.3 * c.len) / (nw + 1)));
    let last = -1e9;
    for (let q = st; q + st < c.len; q += 250) {
      const u = ((lv(q - st) - lv(q)) / st) * 1e3,
        d = ((lv(q) - lv(q + st)) / st) * 1e3;
      if (d > 1.5 && d > 2.5 * Math.max(0.3, u) && q - last > 1500) {
        last = q;
        let i = 1;
        while (s[i] < q) i++;
        if (!p.slice(Math.max(0, i - 60), i + 60).some((v) => v.lake))
          F.add(
            'the river becomes steeper downstream',
            p[i].x,
            p[i].z,
            `${r1(u)} then ${r1(d)} per mille`,
            'factor 2.5',
            d / Math.max(0.3, u),
            { river: r.id },
          );
      }
    }
  }
  M.brooks_near_the_sea = tamed.join(', ');
  M.uphill = uphill;
  M.unexplained_drops = steps;
  M.gradient_permille = Object.fromEntries(
    Object.entries(G).map(([k, l]) => [k, l.map((q) => q.slice(0, 2).join(' ')).join(', ')]),
  );
  M.concavity_below_0_5 = profile;
  {
    const f = by.get('sumikawa'),
      t = (id) => {
        const c = by.get(id);
        if (!c) return 0;
        const i = c.p.findIndex((q) => q.level < 1.2);
        return i < 0 ? 0 : r1((c.len - c.s[i]) / 1000);
      };
    if (f)
      M.tidal_reach_km = {
        sumikawa: t('sumikawa'),
        azuma: t('azuma'),
        reference: `${V.river_tidal_reach_length_km.min} to ${V.river_tidal_reach_length_km.max}, two rivers of Tokyo: information only`,
      };
  }
  // ---------------------------------------------------------------- width against catchment
  {
    const A = catchments(raw, C),
      L = [];
    let shrink = 0,
      brooks = 0;
    for (const c of C) {
      const { r, p, s } = c;
      if (r.arm || r.kind === 'canal') continue;
      const w = p.map((q, i) => {
        let v = 0,
          l = 0;
        for (const d of [-1, 1])
          for (let j = i; p[j] && Math.abs(s[j] - s[i]) < 8 * q.w; j += d) {
            v += p[j].w;
            l++;
          }
        return v / l;
      });
      let hi = 0;
      p.forEach((q, i) => {
        hi = Math.max(hi, w[i]);
        if (w[i] < 0.85 * hi && !q.lake) {
          if (w[i] === Math.min(...w.slice(Math.max(0, i - 25), i + 26))) {
            if (hi < 15) brooks++;
            else
              (shrink++,
                F.add('river becomes narrower downstream', q.x, q.z, r1(w[i]), r1(hi), 100 * (hi / w[i]), {
                  river: r.id,
                }));
          }
          hi = Math.max(w[i], hi * 0.995);
        }
        if (Math.max(Math.abs(p[0].x), Math.abs(p[0].z)) < H - 200 && !(i % 12) && inMap(q.x, q.z, 50))
          L.push([Math.log(A(q.x, q.z)), Math.log(w[i]), w[i]]);
      });
    }
    const fit = (l) => {
      const m = l.length,
        a = l.reduce((v, q) => v + q[0], 0) / m,
        b = l.reduce((v, q) => v + q[1], 0) / m,
        xy = l.reduce((v, q) => v + (q[0] - a) * (q[1] - b), 0),
        xx = l.reduce((v, q) => v + (q[0] - a) ** 2, 0),
        yy = l.reduce((v, q) => v + (q[1] - b) ** 2, 0);
      return { exponent: r2(xy / xx), correlation: r2(xy / Math.sqrt(xx * yy)), sections: m };
    };
    M.width_by_catchment = {
      ...fit(L.filter((q) => q[0] > Math.log(0.5))),
      reference: V.hydraulic_geometry_width_exponent.typical,
      narrower_downstream: shrink,
      brooks_that_wobble: brooks,
    }; // below 15 m the 10 m grid decides how wide a brook comes out: counted, no fault. // rivers whose source lies on the map; brooks are never drawn narrower than 10 m, which flattens the exponent
    if (M.width_by_catchment.correlation < 0.6)
      F.add('width does not follow the catchment', 0, 0, M.width_by_catchment.correlation, 0.6, 1e5);
  }
  log('profiles');
  // ---------------------------------------------------------------- plan: sinuosity, waves, bends
  M.plan = {};
  for (const c of C) {
    const { r, p, s } = c;
    if (r.arm || r.kind === 'canal') continue;
    const kind = p.map((q) =>
        q.lake
          ? 'lake'
          : q.cs === 'wall' ||
              q.cs === 'mouth' ||
              q.cs === 'trench' ||
              q.cs === 'canal' ||
              (q.cs === 'levee' && q.level < 6)
            ? 'city'
            : q.cs === 'gorge'
              ? 'gorge'
              : 'free',
      ),
      R = [];
    const pos = (q) => {
      let a = 0,
        b = p.length - 1;
      while (b - a > 1) {
        const m = (a + b) >> 1;
        if (s[m] <= q) a = m;
        else b = m;
      }
      const t = (q - s[a]) / (s[b] - s[a] || 1);
      return [p[a].x + (p[b].x - p[a].x) * t, p[a].z + (p[b].z - p[a].z) * t, p[a].w];
    };
    for (let a = 0; a < p.length - 1;) {
      let b = a + 1;
      while (b < p.length - 1 && kind[b] === kind[a]) b++;
      const len = s[b] - s[a],
        w = quant(
          p.slice(a, b + 1).map((q) => q.w),
          0.5,
        );
      if (len > 25 * w && len > 600 && kind[a] !== 'lake') {
        const st = Math.max(8, w / 4),
          m = Math.floor(len / st),
          P = Array.from({ length: m + 1 }, (_, i) => pos(s[a] + i * st)); // turning points: the direction swings by more than 20 degrees between them
        const hd = [];
        for (let i = 0, o = 0; i < m; i++) {
          let h = Math.atan2(P[i + 1][1] - P[i][1], P[i + 1][0] - P[i][0]);
          if (i) {
            while (h - o > Math.PI) h -= 2 * Math.PI;
            while (h - o < -Math.PI) h += 2 * Math.PI;
          }
          o = h;
          hd.push(h);
        }
        const X = [];
        let e = 0,
          dir = 0;
        for (let i = 1; i < m; i++) {
          if (dir >= 0 ? hd[i] > hd[e] : hd[i] < hd[e]) e = i;
          else if (Math.abs(hd[i] - hd[e]) > 0.35) {
            X.push(e);
            dir = dir < 0 ? 1 : dir > 0 ? -1 : hd[i] > hd[e] ? 1 : -1;
            e = i;
          }
        }
        const wave = [];
        for (let i = 2; i < X.length; i++)
          wave.push(Math.hypot(P[X[i]][0] - P[X[i - 2]][0], P[X[i]][1] - P[X[i - 2]][1]) / P[X[i]][2]);
        const q = 4,
          rad = [];
        for (let i = q; i + q < P.length; i += 2) {
          const u = P[i - q],
            v = P[i],
            z = P[i + q],
            an = Math.abs(
              Math.atan2(
                (v[0] - u[0]) * (z[1] - v[1]) - (v[1] - u[1]) * (z[0] - v[0]),
                (v[0] - u[0]) * (z[0] - v[0]) + (v[1] - u[1]) * (z[1] - v[1]),
              ),
            );
          rad.push([(q * st) / Math.max(1e-4, an) / v[2], v]);
        }
        let chord = 0;
        const seg = Math.max(1, Math.round(len / (30 * w)));
        for (let i = 0; i < seg; i++) {
          const u = pos(s[a] + (len * i) / seg),
            v = pos(s[a] + (len * (i + 1)) / seg);
          chord += Math.hypot(v[0] - u[0], v[1] - u[1]);
        }
        const sin = len / chord,
          tight = rad.reduce((v, t) => (t[0] < v[0] ? t : v), [1e9]),
          mid = P[P.length >> 1],
          what = kind[a],
          wl = quant(wave, 0.5),
          bends = (X.length * w) / len; // chord over 30 widths: the wandering of the valley itself is not a bend of the river
        R.push(`${what} ${r1(len / 1000)} km sin ${r2(sin)} wave ${r1(wl)} bend ${r1(tight[0])}`);
        if (tight[0] < 1.5)
          F.add('bend tighter than 1.5 widths', tight[1][0], tight[1][1], r2(tight[0]), 1.5, 100 / tight[0], {
            river: r.id,
          });
        if (what === 'free' && !(sin >= 1.05 && sin <= V.river_sinuosity_natural_meandering.max))
          F.add(
            'free river without bends',
            mid[0],
            mid[1],
            r2(sin),
            '1.05 to ' + V.river_sinuosity_natural_meandering.max,
            500,
            { river: r.id },
          ); // section 6 of the reference text
        if (what === 'city' && !(sin <= V.river_sinuosity_city_ratio.max))
          F.add('city river winds too much', mid[0], mid[1], r2(sin), V.river_sinuosity_city_ratio.max, 500, {
            river: r.id,
          });
        if (what === 'free' && bends * 15 < 1)
          F.add('fewer than one bend in 15 widths', mid[0], mid[1], r1(1 / bends), 15, 500, { river: r.id });
        if (
          what === 'free' &&
          wave.length > 6 &&
          !(wl >= V.meander_wavelength_to_width_ratio.min * 0.9 && wl <= V.meander_wavelength_to_width_ratio.max * 1.1)
        )
          F.add(
            'wave length of the bends',
            mid[0],
            mid[1],
            r1(wl),
            `${V.meander_wavelength_to_width_ratio.min} to ${V.meander_wavelength_to_width_ratio.max} widths, 10 % for the measurement`,
            400,
            { river: r.id },
          );
      }
      a = b;
    }
    M.plan[r.id] = R.join('; ');
  }
  // ---------------------------------------------------------------- junctions, mouths, canals
  M.junctions = {};
  for (const c of C) {
    const { r, p, dir } = c,
      e = p[p.length - 1],
      b = p[0];
    if (r.joins) {
      const o = by.get(r.joins);
      if (!o) {
        F.add('joins a river that does not exist', e.x, e.z, r.joins, '', 1e5);
        continue;
      }
      const q = onLine(o.p, e.x, e.z),
        A = o.p[q.i],
        B = o.p[Math.min(o.p.length - 1, q.i + 1)],
        lv = A.level + (B.level - A.level) * q.t;
      if (q.d > A.w / 2)
        F.add('side river ends before the main river', e.x, e.z, r1(q.d), r1(A.w / 2), 1e3 + q.d, { river: r.id });
      if (Math.abs(lv - e.level) > 0.05)
        F.add('levels differ where rivers meet', e.x, e.z, r3(e.level - lv), 0.05, 1e3 * Math.abs(lv - e.level), {
          river: r.id,
        });
      if (r.kind !== 'canal' && !r.arm && o.r.kind !== 'canal') {
        let i = p.length - 1;
        while (i > 0 && c.len - c.s[i] < o.p[q.i].w / 2 + 2 * e.w) i--;
        const u = [e.x - p[i].x, e.z - p[i].z],
          v = o.dir[q.i],
          an = Math.acos((u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) || 1)) * DEG;
        M.junctions[r.id] = Math.round(an);
        if (an < 30 || an > V.river_junction_angle_deg.max)
          F.add('junction angle', e.x, e.z, Math.round(an), '30 to 90', Math.abs(an - 60), { river: r.id });
      }
    } else if (inMap(e.x, e.z, 100)) {
      if (Math.abs(e.level) > 0.005) F.add('mouth above or below the sea', e.x, e.z, e.level, 0, 1e4, { river: r.id });
      if (W[idx(e.x, e.z)] !== 1) F.add('river ends on land', e.x, e.z, W[idx(e.x, e.z)], 1, 1e4, { river: r.id });
    }
    if (r.from) {
      const o = by.get(r.from),
        q = onLine(o.p, b.x, b.z),
        A = o.p[q.i],
        B = o.p[Math.min(o.p.length - 1, q.i + 1)],
        lv = A.level + (B.level - A.level) * q.t;
      if (q.d > A.w / 2)
        F.add('canal or side arm begins outside its river', b.x, b.z, r1(q.d), r1(A.w / 2), 1e3, { river: r.id });
      if (Math.abs(lv - b.level) > 0.05)
        F.add('levels differ where a canal begins', b.x, b.z, r3(b.level - lv), 0.05, 1e3 * Math.abs(lv - b.level), {
          river: r.id,
        });
    }
    if (r.kind === 'canal')
      for (let i = 1; i < p.length; i++) {
        const d = p[i - 1].level - p[i].level;
        if (
          Math.abs(d) > 0.004 &&
          !works.some((w) => /lock|gate/.test(w.kind) && Math.hypot(w.x - p[i].x, w.z - p[i].z) < 60)
        )
          F.add('canal is not level', p[i].x, p[i].z, r3(d), '0 or a lock', 1e3 * Math.abs(d), { river: r.id });
      }
  }
  log('plan');
  // ---------------------------------------------------------------- cross-sections. Not judged: the crest of a weir (its body stands in the water, S.at_a_drop) and the ramp of 300 m on which a dike begins or runs into the lower bank of a canal
  const S = { sections: 0, dry: 0, buried: 0, bed_above_water: 0, rim_low: 0, beside: 0 },
    land = [],
    cap = {},
    wallH = [],
    canalH = [],
    bedW = [],
    walk = (c, i, sd) => {
      const q = c.p[i],
        [dx, dz] = c.dir[i];
      return (e) => [q.x + dz * sd * (q.w / 2 + e), q.z - dx * sd * (q.w / 2 + e)];
    };
  const near = (q, k, d) =>
      (drops.get(k) || []).some((w) => Math.hypot(w.x - q.x, w.z - q.z) < d + (w.kind === 'fall' ? 45 : 0)),
    other = new Grid(200);
  C.forEach((c, a) => {
    for (let i = 1; i < c.p.length; i++) other.add([a, i], c.p[i - 1].x, c.p[i - 1].z, c.p[i].x, c.p[i].z, 60);
  });
  const wetAt = (x, z) => {
      const k = Math.floor((z + H) / RES) * n + Math.floor((x + H) / RES);
      return W[k] || W[k + 1] || W[k + n] || W[k + n + 1];
    },
    wetNear = (x, z, not) =>
      wetAt(x, z) ||
      other.at(x, z).some(
        ([a, i]) =>
          a !== not &&
          (() => {
            const u = C[a].p[i - 1],
              v = C[a].p[i],
              dx = v.x - u.x,
              dz = v.z - u.z,
              t = Math.max(0, Math.min(1, ((x - u.x) * dx + (z - u.z) * dz) / (dx * dx + dz * dz || 1)));
            return Math.hypot(x - u.x - dx * t, z - u.z - dz * t) < u.w / 2 + 14;
          })(),
      );
  const ends = C.flatMap((c, i) =>
    c.r.arm
      ? []
      : [
          ...(c.r.joins ? [[c.p[c.p.length - 1].x, c.p[c.p.length - 1].z, i]] : []),
          ...(c.r.from ? [[c.p[0].x, c.p[0].z, i]] : []),
        ],
  );
  C.forEach((c, id) => {
    const { r, p } = c;
    let bad = {};
    const hit = (k, i, v, l, sc, x) => {
      const b = bad[k];
      if (b && c.s[i] - b.s < 120) {
        b.s = c.s[i];
        if (sc > b.f.score) Object.assign(b.f, { value: v, score: sc, at: [Math.round(p[i].x), Math.round(p[i].z)] });
        return;
      }
      F.add(k, p[i].x, p[i].z, v, l, sc, { river: r.id, cs: p[i].cs, ...x });
      bad[k] = { s: c.s[i], f: F.l[F.l.length - 1] };
    }; // one entry for a stretch, with its worst place
    for (let i = 0; i < p.length; i++) {
      const q = p[i];
      if (!inMap(q.x, q.z, 40) || q.lake) continue;
      S.sections++;
      const drop = near(q, r.id, 24),
        mid = [0, 0.25, -0.25].map((f) => [q.x + c.dir[i][1] * q.w * f, q.z - c.dir[i][0] * q.w * f]);
      const a = Math.min(...mid.map((m) => at(raw, ...m))),
        b = Math.min(...mid.map((m) => at(T, ...m)));
      const tol = i ? (p[i - 1].level - q.level) / Math.max(1, c.s[i] - c.s[i - 1]) : 0;
      /* a torrent falls this much per metre, the grid cannot say more */ if (
        a > q.level - 0.05 &&
        (near(q, r.id, 12) || a < q.level + tol)
      )
        S.at_a_drop = (S.at_a_drop || 0) + 1;
      else if (a > q.level - 0.05) {
        S.dry++;
        hit('river bed above the water', i, r2(a - q.level), -0.05, a - q.level + 1);
      } else if (b > q.level - 0.05) {
        S.buried++;
        hit('finished terrain covers the river', i, r2(b - q.level), -0.05, b - q.level + 1);
      }
      if (q.bed > q.level - 0.1) S.bed_above_water++;
      if (q.cs === 'wall') bedW.push(at(raw, q.x, q.z));
      if (
        drop ||
        (r.joins && c.len - c.s[i] < 260) ||
        (r.from && c.s[i] < 260) ||
        ends.some(
          (e) => e[2] !== id && Math.abs(e[0] - q.x) < 400 && Math.hypot(e[0] - q.x, e[1] - q.z) < q.w / 2 + 240,
        )
      )
        continue; // the dikes are open where rivers and canals meet
      // a torrent that winds: ground beside it belongs to the nearest reach, which may lie metres lower: heights are measured from the water there
      const fallen = (() => {
        const a = Math.max(0, i - 8),
          l = p.slice(a, i + 25);
        if (q.level - (p[i + 8] ?? q).level < 2.5) return () => 0;
        return (x, z) => {
          const o = onLine(l, x, z),
            u = l[o.i],
            v = l[o.i + 1] ?? u;
          return Math.max(0, q.level - (u.level + (v.level - u.level) * o.t));
        };
      })();
      for (const [sd, key] of [
        [1, 'L'],
        [-1, 'R'],
      ]) {
        const P = walk(c, i, sd),
          fl = q['fl' + key] ?? 12,
          cr = q['crest' + key],
          diked = q.cs === 'levee' || q.cs === 'wall' || q.cs === 'mouth',
          reach = diked ? fl + 55 : Math.max(30, fl + 40);
        let rim = -1e9,
          rimT = -1e9,
          lowest = 1e9,
          wet = false,
          inland = [],
          re = 0;
        for (let e = 4; e <= reach + 260; e += 6) {
          const [x, z] = P(e);
          if (!inMap(x, z, 20)) break;
          if (e > 14 && wetNear(x, z, id)) {
            wet = true;
            break;
          }
          const dn = fallen(x, z),
            h = at(raw, x, z) + dn;
          if (e <= reach) {
            if (h > rim) {
              rim = h;
              re = e;
            }
            rimT = Math.max(rimT, at(T, x, z) + dn);
          } else inland.push(h);
          if (!diked && r.kind !== 'canal' && e > 14 && e < Math.max(fl, 60))
            lowest = Math.min(lowest, h + (tol > 0.05 ? tol * e : 0));
        } // on the inner side of a bend of a torrent the ground falls with the water: at e metres it may be as low as the water e metres downstream
        if (wet && rim < q.level + 0.6) continue; // another water lies there: its own section looks at the bank
        if (!diked && !r.from && c.s[i] < 30) continue;
        /* the spring */ const need = diked ? q.level + 3 : q.level + V.levee_freeboard_q0_200_m.min;
        if (
          diked &&
          rim < need &&
          c.p.some((v, j) => Math.abs(c.s[j] - c.s[i]) < 300 && !/levee|wall|mouth/.test(v.cs))
        )
          S.dike_starts = (S.dike_starts || 0) + 1;
        else if (rim < need) {
          S.rim_low++;
          hit(
            diked ? 'dike or wall too low' : 'no bank above the water',
            i,
            r2(rim - q.level),
            r2(need - q.level),
            need - rim,
            { side: key },
          );
        } else if (rimT < need - 0.35)
          hit(
            diked ? 'gap in the finished dike' : 'finished bank too low',
            i,
            r2(rimT - q.level),
            r2(need - q.level),
            need - rimT,
            { side: key },
          ); // 0.35: terrain lies this much below the roads that cover it
        if (lowest < q.level - 0.5 - 10 * tol) {
          // one cell of the grid along a torrent
          S.beside++;
          hit(
            'land beside the river lies below its water, no dike',
            i,
            r2(lowest - q.level),
            r2(-0.5 - 10 * tol),
            q.level - lowest,
            { side: key },
          );
        }
        if (diked && cr && inland.length > 12 && q['bank' + key] !== 'super') {
          const v = cr - quant(inland.slice(8, 24), 0.5);
          if (q.cs === 'levee' && q.w > 60 && r.kind === 'river') land.push(v);
        }
        if (q.cs === 'trench' && cr) wallH.push(cr - q.bed);
        if (r.kind === 'canal' && cr) canalH.push(cr - q.level);
      }
      // Flood that fits between the dikes with the freeboard of the reference: Manning with the slope of the crowns (channel n 0.03, grass 0.04; the roughness is known to 10 % at best).
      // Rivers narrower than the big ones of the reference carry less, by the square of the width.
      if (q.cs === 'levee' && q.w > 60 && !(i % 20)) {
        let j = i;
        while (j < p.length - 1 && c.s[j] - c.s[i] < 3000 && p[j + 1].cs === 'levee') j++;
        if (c.s[j] - c.s[i] > 1500) {
          const g = Math.max(1e-4, (q.crestL - p[j].crestL) / (c.s[j] - c.s[i])),
            hw = Math.min(q.crestL, q.crestR) - V.levee_freeboard_q2000_5000_m.min,
            d1 = hw - q.bed,
            d2 = hw - q.level - q.fh,
            Q = ((q.w * d1 ** (5 / 3)) / 0.03 + ((q.flL + q.flR) * d2 ** (5 / 3)) / 0.04) * Math.sqrt(g);
          (cap[r.id] ||= []).push(Q);
          const want =
            V.design_discharge_big_river_m3s.min * Math.min(1, (q.w / V.river_low_water_channel_width_big_m.min) ** 2);
          if (Q < want * 0.9) hit('dikes do not hold the design flood', i, Math.round(Q), Math.round(want), want - Q);
        }
      }
    }
  });
  const three = (a) => (a.length ? [0.05, 0.5, 0.95].map((q) => r1(quant(a, q))).join(' ') : '-');
  M.sections = S;
  M.dike_above_land_m = three(land);
  M.flood_capacity_m3s = Object.fromEntries(Object.entries(cap).map(([k, a]) => [k, three(a.map(Math.round))]));
  M.trench_bed_to_street_m = three(wallH);
  M.canal_wall_above_water_m = three(canalH);
  M.walled_river_bed_level_m = three(bedW);
  const med = (what, a, k) => {
    const v = quant(a, 0.5),
      q = V[k];
    if (a.length && !(v >= q.min && v <= q.max)) F.add(what, 0, 0, r2(v), `${q.min} to ${q.max} (${k})`, 1e4);
  };
  med('dikes above the land', land, 'levee_height_above_land_big_m');
  med('walls of the small urban rivers', wallH, 'small_urban_river_wall_height_m');
  med('canal walls above the water', canalH, 'canal_wall_above_water_m');
  med('bed of the walled river', bedW, 'walled_river_bed_level_m');
  log('sections');
  // ---------------------------------------------------------------- lakes
  M.lakes = {};
  for (const l of RV.lakes) {
    const thru = C.find((c) => !c.r.arm && c.p.some((q) => q.lake) && l.kind === 'reservoir'),
      start = C.find(
        (c) =>
          onLine(
            [...l.poly, l.poly[0]].map((q) => ({ x: q[0], z: q[1] })),
            c.p[0].x,
            c.p[0].z,
          ).d < 150 && c.p[0].level <= l.level + 0.05,
      ),
      ctr = l.poly.reduce((a, q) => [a[0] + q[0] / l.poly.length, a[1] + q[1] / l.poly.length], [0, 0]);
    let low = 1e9,
      name = '';
    for (const c of C)
      for (const q of c.p)
        if (q.level < l.level - 0.1) {
          const d = Math.hypot(q.x - ctr[0], q.z - ctr[1]);
          if (d < low) {
            low = d;
            name = c.r.id;
          }
        }
    const o = thru
      ? 'river ' + thru.r.id
      : start
        ? 'stream ' + start.r.id
        : l.kind === 'oxbow'
          ? 'ground water'
          : low < 1e8
            ? `pipe of ${Math.round(low)} m to ${name}`
            : '';
    M.lakes[l.id] = o;
    if (!o) F.add('lake without outlet', ctr[0], ctr[1], l.id, 'a river or lower water', 1e3); // ponds and moats of a city drain through pipes, old river arms through the gravel
    let open = 0;
    const P = l.poly;
    for (let i = 0; i < P.length; i++) {
      const a = P[i],
        b = P[(i + 1) % P.length],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
        N = [(b[1] - a[1]) / L, -(b[0] - a[0]) / L],
        sg = inPoly(P, m[0] + N[0] * 2, m[1] + N[1] * 2) ? -1 : 1;
      let hi = -1e9;
      for (let e = 4; e <= 40; e += 4) {
        const x = m[0] + N[0] * sg * e,
          z = m[1] + N[1] * sg * e;
        if (W[idx(x, z)]) {
          hi = 1e9;
          break;
        }
        hi = Math.max(hi, at(T, x, z));
      }
      if (hi < l.level + 0.2 && !(l.dam && Math.hypot(m[0] - l.dam.x, m[1] - l.dam.z) < l.dam.width / 2 + 30)) {
        open++;
        F.add('shore of a lake below its water', m[0], m[1], r2(hi - l.level), 0.2, l.level - hi + 1, { lake: l.id });
      }
    }
  }
  // ---------------------------------------------------------------- crossings, and what stands or runs in the water
  const seg = new Grid(120);
  C.forEach((c, a) => {
    for (let i = 1; i < c.p.length; i++)
      seg.add([a, i], c.p[i - 1].x, c.p[i - 1].z, c.p[i].x, c.p[i].z, c.p[i].w / 2 + 6);
  });
  const K = { bridges: 0, tunnels: 0, on_the_ground: 0, too_low: 0 };
  const water = (x, z, m = 1) => {
    for (const [a, i] of seg.at(x, z)) {
      const u = C[a].p[i - 1],
        v = C[a].p[i],
        dx = v.x - u.x,
        dz = v.z - u.z,
        t = Math.max(0, Math.min(1, ((x - u.x) * dx + (z - u.z) * dz) / (dx * dx + dz * dz || 1)));
      if (!u.lake && Math.hypot(x - u.x - dx * t, z - u.z - dz * t) < (u.w + (v.w - u.w) * t) / 2 - m)
        return { id: C[a].r.id, y: u.level + (v.level - u.level) * t };
    }
    const k = W[idx(x, z)];
    if (k === 3)
      for (const l of RV.lakes)
        if (
          Math.abs(l.poly[0][0] - x) < 5000 &&
          inPoly(l.poly, x, z) &&
          !(l.holes || []).some((h) => inPoly(h, x, z)) &&
          !(l.causeways || []).some((q) => {
            const c = Math.cos(q.yaw),
              s = Math.sin(q.yaw),
              X = x - q.x,
              Z = z - q.z;
            return Math.abs(X * c - Z * s) < q.w / 2 && Math.abs(X * s + Z * c) < q.len / 2 + 6;
          })
        )
          return { id: l.id, y: l.level };
    return null;
  };
  const over = new Map(),
    line = (pts, st, deck, name, main) => {
      let last = '',
        wetRun = 0,
        wx = null;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1],
          b = pts[i],
          s = st(i - 1),
          done = new Set(),
          L = Math.hypot(b[0] - a[0], b[2] - a[2]);
        if (s === 'G' || s === 'U') {
          const m = Math.max(1, Math.ceil(L / 6));
          for (let t = 0; t < m; t++) {
            const x = a[0] + ((b[0] - a[0]) * (t + 0.5)) / m,
              z = a[2] + ((b[2] - a[2]) * (t + 0.5)) / m,
              w = W[idx(x, z)] || seg.at(x, z).length ? water(x, z) : null;
            if (w) {
              wetRun += L / m;
              wx = [x, z, w.id];
            }
          }
        }
        const cells = new Set();
        for (let t = 0; t <= L; t += 60)
          for (const q of seg.at(a[0] + ((b[0] - a[0]) * t) / (L || 1), a[2] + ((b[2] - a[2]) * t) / (L || 1)))
            cells.add(q);
        for (const q of cells) {
          const [k, j] = q;
          if (done.has(q)) continue;
          done.add(q);
          const u = C[k].p[j - 1],
            v = C[k].p[j];
          if (C[k].r.arm || u.lake) continue;
          const h = segInt([a[0], a[2]], [b[0], b[2]], [u.x, u.z], [v.x, v.z]);
          if (!h) continue;
          const key = C[k].r.id + Math.round(C[k].s[j] / 60);
          if (key === last) continue;
          last = key;
          const x = h.x ?? h[0] ?? u.x,
            z = h.z ?? h[1] ?? u.z,
            t = L ? Math.min(1, Math.hypot(x - a[0], z - a[2]) / L) : 0,
            y = a[1] + (b[1] - a[1]) * t;
          if (s === 'T') {
            K.tunnels++;
            if (y > u.bed - 3)
              F.add('tunnel too close below a river bed', x, z, r1(y - u.bed), -3, 100 + y - u.bed, {
                road: name,
                river: C[k].r.id,
              });
            continue;
          }
          if (s === 'G' || s === 'U') {
            K.on_the_ground++;
            F.add(
              'crosses a river on the ground',
              x,
              z,
              `${name} at ${r1(y - u.level)} m above the water`,
              'bridge',
              1e3 - (y - u.level),
              { river: C[k].r.id },
            );
            continue;
          }
          K.bridges++;
          (over.get(C[k].r.id) || over.set(C[k].r.id, []).get(C[k].r.id)).push([C[k].s[j], main]);
          const thick = Math.min(deck, Math.max(0.5, 0.06 * u.w)),
            diked = u.cs === 'levee' || u.cs === 'wall' || u.cs === 'mouth',
            hw = diked
              ? Math.min(u.crestL, u.crestR) - V.levee_freeboard_q2000_5000_m.min
              : u.cs === 'trench'
                ? u.bed + 3.4
                : C[k].r.kind === 'canal' || u.cs === 'canal'
                  ? u.level + 0.4
                  : u.level + u.fh,
            low = y - thick - hw; // high water: dike minus freeboard, 3.4 m of flood in a concrete channel (small_urban_river_wall_height_m), the flat ground beside a natural river
          if (low < V.bridge_underside_above_high_water_m.min) {
            K.too_low++;
            F.add(
              'bridge too low above high water',
              x,
              z,
              r1(low),
              V.bridge_underside_above_high_water_m.min,
              10 - low,
              { road: name, river: C[k].r.id, cs: u.cs },
            );
          }
        }
      }
      if (wetRun > 6) {
        K.metres_in_water = (K.metres_in_water || 0) + Math.round(wetRun);
        F.add('runs on the ground in the water', wx[0], wx[1], `${name} ${Math.round(wetRun)} m`, 0, wetRun, {
          river: wx[2],
        });
      }
    };
  for (const e of D.edges)
    line(
      e.pts,
      () => e.st,
      e.cls === 1 ? DECK.ramp : e.cls >= 11 ? DECK.walkway : DECK.road,
      'road class ' + e.cls,
      e.cls >= 2 && e.cls <= 5,
    );
  for (const l of D.rail)
    line(l.pts, (i) => l.st[i], /tram|mono/.test(l.id) ? DECK.tram : DECK.rail, 'railway ' + l.id, false);
  const space = (id, ok, f) => {
    const c = by.get(id);
    if (!c) return NaN;
    const L = c.p.reduce((v, q, i) => v + (i && ok(q) ? c.s[i] - c.s[i - 1] : 0), 0),
      idxOf = (s) => {
        let i = 0;
        while (i < c.p.length - 1 && c.s[i] < s) i++;
        return c.p[i];
      },
      l = (over.get(id) || [])
        .filter((q) => f(q) && ok(idxOf(q[0])))
        .map((q) => q[0])
        .sort((a, b) => a - b)
        .filter((v, i, a) => !i || v - a[i - 1] > 70);
    return r2(L / 1000 / Math.max(1, l.length));
  }; // the two carriageways of a road count once
  K.km_between_road_bridges = {
    sumikawa_walled: space(
      'sumikawa',
      (q) => q.cs === 'wall' || q.cs === 'mouth',
      (q) => q[1],
    ),
    sumikawa_dikes: space(
      'sumikawa',
      (q) => q.cs === 'levee',
      () => true,
    ),
    azuma_dikes: space(
      'azuma',
      (q) => q.cs === 'levee',
      () => true,
    ),
  };
  M.crossings = K;
  for (const [k, v, q] of [
    ['sumikawa_walled', K.km_between_road_bridges.sumikawa_walled, V.bridge_spacing_walled_river_road_km],
    ['sumikawa_dikes', K.km_between_road_bridges.sumikawa_dikes, V.bridge_spacing_big_river_all_km],
    ['azuma_dikes', K.km_between_road_bridges.azuma_dikes, V.bridge_spacing_big_river_all_km],
  ])
    if (v < q.min * 0.7 || v > q.max * 1.3)
      F.add('distance between bridges', 0, 0, v, `${q.min} to ${q.max} km, 30 % either way`, 1e3, { reach: k }); // section 6 of the reference text
  {
    const f = D.lots.b_f32,
      u = D.lots.b_u32,
      B = { count: 0, m: f.length / 9 };
    for (let i = 0; i < f.length; i += 9) {
      const x = f[i],
        z = f[i + 2],
        c = Math.cos(f[i + 3]),
        s = Math.sin(f[i + 3]),
        w = f[i + 4] / 2 - 0.3,
        d = f[i + 5] / 2 - 0.3;
      let hit = null;
      for (const [a, b] of [
        [0, 0],
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        const X = x + a * w * c + b * d * s,
          Z = z - a * w * s + b * d * c,
          k = W[idx(X, Z)];
        if (k === 1 ? at(raw, X, Z) < -0.4 : k || seg.at(X, Z).length) {
          const q = k === 1 ? { id: 'sea' } : water(X, Z, 0.5);
          if (q) {
            hit = q;
            break;
          }
        }
      }
      if (hit) {
        B.count++;
        F.add(
          'building lot in the water',
          x,
          z,
          zoneOf((u[(i / 9) * 3 + 2] >>> 8) & 255).key,
          'dry',
          f[i + 4] * f[i + 5],
          { water: hit.id },
        );
      }
    }
    M.lots_in_water = `${B.count} of ${B.m}`;
  }
  log('crossings');
  M.faults = F.count;
  return { pass: F.n === 0, metrics: M, failures: F.list() };
}
