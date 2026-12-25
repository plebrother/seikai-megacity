// What stage 10 knows about the land before it plans anything: water, height, slope, scarps, banks, forest, and the lines that cut the city (rails, expressways).
import { HM } from '../../core/constants.js';
import { clamp, lerp } from '../../core/noise.js';
import { N, NN, cell, fillPoly, fillLine, drawLine, distance, blur, pieces } from './landuse-grid.mjs';
import { expresswayLines, railLines } from './corridors.mjs';

export const SLOPE_FOREST = 0.4; // tan of 22 degrees
/** Flood plains left open as retention basins, the river banks widen here: [x, z, half length along the river, width on the left, width on the right] in metres. */
const BASINS = [
  [14900, -14600, 1900, 640, 260],
  [14200, -6400, 1300, 200, 480],
  [14300, -300, 1000, 380, 180],
  [13600, 9800, 1300, 160, 340],
  [-6500, -12300, 1500, 460, 200],
  [-3700, -8600, 1100, 120, 330],
  [-10200, -16100, 900, 260, 120],
  [15500, -20600, 1500, 200, 420],
];

/** Rasters of the land: wat (0 land, 1 sea, 2 river or stream, 3 lake, 4 canal), y height, sl mean slope (tan) over about 140 m, steep (raw slope), wide (rivers of 40 m and more, lakes, sea). */
export function relief(ctx) {
  const T = ctx.readArr('terrain_raw.f32'),
    W = ctx.readArr('water_mask.u8'),
    n = HM.n,
    wat = new Uint8Array(NN),
    y = new Float32Array(NN),
    raw = new Float32Array(NN);
  for (let j = 0, k = 0; j < N; j++)
    for (let i = 0; i < N; i++, k++) {
      const o = (2 * j + 1) * n + 2 * i + 1,
        a = Math.max(0, 2 * i - 1),
        b = Math.min(n - 1, 2 * i + 3),
        c = Math.max(0, 2 * j - 1),
        d = Math.min(n - 1, 2 * j + 3),
        r = (2 * j + 1) * n;
      wat[k] = W[o];
      y[k] = T[o];
      raw[k] = Math.hypot(T[r + b] - T[r + a], T[d * n + 2 * i + 1] - T[c * n + 2 * i + 1]) / 40;
    }
  const sl = blur(raw, 3, wat);
  return { T, W, wat, y, raw, sl };
}
/** Width of the open strip beside a river (m): what the river plan keeps free (mgL, mgR: high-water bed and dike, riverside walk), otherwise by size. */
function bank(r, p, side) {
  const own = side < 0 ? p.mgL : p.mgR;
  if (Number.isFinite(own)) return p.w < 18 && own < 26 ? 0 : clamp(own + 8, 24, 420);
  if (r.kind !== 'river') return p.w > 18 ? 30 : 0;
  const w = clamp(p.w * 0.95, 34, 150);
  return r.id === 'sumikawa' ? lerp(40, w, clamp((Math.hypot(p.x + 1500, p.z - 3500) - 5500) / 3500, 0, 1)) : w;
}
/** Cells of the river banks (1) between the water and the levee, wide in the retention basins. */
export function banks(rv, wat) {
  const on = new Uint8Array(NN),
    near = new Float32Array(NN),
    own = new Uint8Array(NN);
  for (const r of rv.rivers) {
    if (r.kind === 'canal') continue;
    const n = r.pts.length,
      W = [-1, 1].map((side) => {
        let w = r.pts.map((p) => {
          let w = bank(r, p, side);
          if (r.kind === 'river')
            for (const b of BASINS) {
              const q = Math.hypot(p.x - b[0], p.z - b[1]) / b[2];
              if (q < 1.25) w = Math.max(w, b[side < 0 ? 3 : 4] * clamp((1.25 - q) * 2.4, 0, 1));
            }
          return w;
        });
        for (let q = 0; q < 4; q++)
          w = w.map(
            (v, i) =>
              (w[Math.max(0, i - 5)] +
                w[Math.max(0, i - 2)] +
                2 * v +
                w[Math.min(n - 1, i + 2)] +
                w[Math.min(n - 1, i + 5)]) /
              6,
          );
        return w;
      });
    if (!W[0].some((w, i) => w || W[1][i])) continue;
    near.fill(1e9);
    for (let i = 1; i < n; i++) {
      const a = r.pts[i - 1],
        b = r.pts[i],
        dx = b.x - a.x,
        dz = b.z - a.z,
        l2 = dx * dx + dz * dz || 1,
        far = Math.max(a.w, b.w) / 2 + Math.max(W[0][i - 1], W[0][i], W[1][i - 1], W[1][i]); // every cell belongs to the piece of river that is nearest
      fillLine(
        [
          [a.x, a.z],
          [b.x, b.z],
        ],
        far,
        (k, x, z, d) => {
          if (d >= near[k]) return;
          near[k] = d;
          if (wat[k]) return;
          const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / l2, 0, 1),
            w = W[(x - a.x) * dz - (z - a.z) * dx > 0 ? 0 : 1];
          const h = lerp(w[i - 1], w[i], t),
            u = h > 1 && d <= lerp(a.w, b.w, t) / 2 + h;
          own[k] = u ? 1 : 0;
        },
      );
    }
    for (let k = 0; k < NN; k++)
      if (own[k]) {
        on[k] = 1;
        own[k] = 0;
      }
  }
  return on;
}
/** Land that stays wild: steeper than 22 degrees or high in the ranges; in patches of at least 12 ha, without small holes. low(k) = height limit of settlement. */
export function wild(y, sl, wat, limit) {
  const m = new Float32Array(NN);
  for (let k = 0; k < NN; k++) m[k] = !wat[k] && (sl[k] > SLOPE_FOREST || y[k] > limit(k)) ? 1 : 0;
  const b = blur(m, 4, wat),
    f = new Uint8Array(NN);
  for (let k = 0; k < NN; k++) f[k] = !wat[k] && (b[k] > 0.5 || sl[k] > SLOPE_FOREST * 1.12) ? 1 : 0;
  for (const v of [1, 0]) {
    const key = new Uint8Array(NN);
    for (let k = 0; k < NN; k++) key[k] = !wat[k] && f[k] === v ? 1 : 0;
    const P = pieces(key),
      a = new Int32Array(P.n + 1);
    for (let k = 0; k < NN; k++) a[P.id[k]]++;
    for (let k = 0; k < NN; k++) if (P.id[k] && a[P.id[k]] < (v ? 220 : 300)) f[k] = 1 - v;
  }
  return f;
}
/** Slopes that nobody farms: woods between the fields, outlines follow the shape of the land. */
export function woodland(y, sl, wat) {
  const m = new Float32Array(NN);
  for (let k = 0; k < NN; k++) m[k] = clamp((sl[k] - 0.1) / 0.16, 0, 1) + clamp((y[k] - 170) / 200, 0, 0.4);
  const b = blur(m, 7, wat),
    f = new Uint8Array(NN);
  for (let k = 0; k < NN; k++) f[k] = b[k] > 0.42 ? 1 : 0;
  return f;
}
/** Lines that divide quarters: railways on the surface, expressways. wall = cells they run through, dRail and dExp = distance to them, dFreight = distance to freight lines and yards. */
export function corridors(P) {
  const wall = new Uint8Array(NN),
    rail = new Uint8Array(NN),
    exp = new Uint8Array(NN),
    fr = new Uint8Array(NN),
    rl = railLines(60).filter((r) => r.kind !== 'metro' && r.kind !== 'tram'),
    xl = expresswayLines(60);
  for (const r of rl)
    drawLine(r.pts, (k) => {
      rail[k] = 1;
      if (r.kind !== 'monorail') wall[k] = 1;
      if (r.kind === 'freight') fr[k] = 1;
    });
  for (const x of xl)
    drawLine(x.pts, (k) => {
      exp[k] = 1;
      wall[k] = 1;
    });
  for (const q of P.RAILYARDS) fr[cell(q.x, q.z)] = 1;
  return { wall, dRail: distance(rail), dExp: distance(exp), dFreight: distance(fr) };
}
/** Stations: names at one place joined, with a rank 0..10 from the lines that meet there. */
export function stations(P, hubs) {
  const V = {
      loop: 2.6,
      hsr: 2.2,
      main: 1.9,
      private: 1.5,
      metro: 0.9,
      monorail: 0.7,
      tram: 0,
      mountain: 0.4,
      freight: 0,
    },
    S = [];
  for (const r of P.RAIL) {
    if (!V[r.kind]) continue;
    for (const [zh, X, Z] of r.stations) {
      if (!zh) continue;
      const x = X * 1000,
        z = Z * 1000;
      let s = S.find((q) => Math.hypot(q.x - x, q.z - z) < (q.zh === zh ? 700 : 260));
      if (!s) S.push((s = { zh, x, z, w: 0, kinds: new Set(), n: 0 }));
      if (!s.kinds.has(r.id)) {
        s.kinds.add(r.id);
        s.w += V[r.kind];
        s.n++;
        if (V[r.kind] > 1 && s.n > 1 && ![...s.kinds].some((q) => q === 'loop')) {
          s.x = s.x * 0.7 + x * 0.3;
          s.z = s.z * 0.7 + z * 0.3;
        }
      }
    }
  }
  for (const s of S) {
    const h = hubs[s.zh];
    s.rank = Math.min(10, h ? Math.max(h, s.w * 0.8) : s.w * 0.75);
    s.hub = h >= 8;
  }
  return S.sort((a, b) => b.rank - a.rank || a.x - b.x || a.z - b.z);
}
