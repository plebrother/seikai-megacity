// Countryside: rows of plants on the parcels that terrain.paint.js draws, things of farms, forest and summits, ponds, terraces of quarries and cemeteries, trails, power lines.
// Everything stands where gen/stages/78-countryside.mjs found free ground (extras country, ctyworks, powerlines, see its header).
import { M } from '../../core/matids.js';
import { hash01, hashN } from '../../core/rng.js';
import { CROPS } from '../../core/crops.js';
import { props as COUNTRY } from '../props/country.js';
import { BANK, farmOf, fieldAt } from './terrain.paint.js';
import * as F from './countryside-fields.js';
import { PROF, row, tuft, grass, lay, clipBox, cable, shade } from './countryside-lines.js';
const S = F.STEP,
  BIG = new Set([
    'cty_mast',
    'cty_ropestn',
    'cty_ropetower',
    'cty_crusher',
    'cty_cone',
    'cty_substation',
    'cty_pole',
    'cty_teafac',
    ...Object.keys(F.ARMS).filter((k) => /_[pt]\d/.test(k)),
  ]);
const shown = (id, lod) =>
  lod === 2 ? BIG.has(id) : lod === 0 || !id.startsWith('cty_') || (COUNTRY[id]?.maxLod ?? 2) >= 1;

export default {
  lods: [0, 1, 2],
  build(t, lod, out) {
    for (const c of t.meta.country || []) {
      if (!t.inCell(c.x, c.z)) continue;
      const x0 = c.x - 125,
        z0 = c.z - 125;
      things(c, x0, z0, lod, out);
      if (lod === 0) {
        if (c.m) fields(t, c, x0, z0, out);
        if (c.t) terraces(t, c, x0, z0, out);
      }
    }
    for (const w of t.meta.ctyworks || []) {
      if (!t.inCell(w.x, w.z)) continue;
      if (w.k === 'pond') pond(w, lod, out);
      else if (w.k === 'bench') bench(w, lod, out);
      else if (w.k === 'way' && lod < 2) way(t, w, lod, out);
      else if (w.k === 'water' && lod === 0) water(t, w, out);
    }
    if (lod < 2) for (const c of t.meta.powerlines || []) if (t.inCell(c.x, c.z)) line(c, lod, out);
  },
};
function things(c, x0, z0, lod, out) {
  const o = c.o || [];
  for (let i = 0; i + 6 < o.length; i += 7) {
    const T = F.THINGS[o[i]];
    if (!T || !shown(T[0], lod)) continue;
    const x = x0 + o[i + 1] / 100,
      z = z0 + o[i + 2] / 100,
      y = o[i + 3] / 100,
      yaw = o[i + 4] / 1000,
      s = o[i + 5] / 100;
    out.inst(T[0], x, y, z, yaw, s, o[i + 6]);
    if (lod === 0 && T[3] > 0) solid(out, T, x, y, z, yaw, s);
  }
}
/** Solid part for walking people. The view deck and the open sheds stay free, big frames are solid only at their feet. */
function solid(out, T, x, y, z, yaw, s) {
  const put = (u, v, w, d, h) => {
    const c = Math.cos(yaw),
      n = Math.sin(yaw);
    out.block({ x: x + u * c + v * n, z: z - u * n + v * c, yaw, w, d, y0: y - 0.5, y1: y + h });
  };
  if (/_[pt]\d/.test(T[0])) {
    const b = T[1] / 2 - 0.5;
    for (const u of [-b, b]) for (const v of [-b, b]) put(u, v, 1.1, 1.1, 3);
  } else if (T[0] === 'cty_ropestn') put(0, -6, 12, 8, 7);
  else if (T[0] === 'cty_mast') put(0, 0, 5.2, 5.2, 6);
  else if (T[0] === 'cty_teafac') {
    put(-2, -1.45, 18, 8.1, 7);
    put(9.7, -1.5, 5, 6.2, 3);
  } else if (T[0] === 'cty_shed_b') {
    put(0, -2.8, 8.6, 0.2, 3);
    put(-4.2, 0, 0.2, 5.6, 3);
    put(4.2, 0, 0.2, 5.6, 3);
  } else put(0, 0, T[1] * s, T[2] * s, T[3]);
}

// ---------------------------------------------------------------------------------------------------------- fields
const FLOWER = [0xf2a9c0, 0xf6d24a, 0xc79be0, 0xf8f0f0, 0xf08a6a, 0x9fa6ea];
function fields(t, c, x0, z0, out) {
  const m = F.openMask(c.m),
    H = t.h,
    mb = out.mesh(),
    N = F.CELLN,
    ok = (x, z) => {
      const i = Math.floor((x - x0) / S),
        j = Math.floor((z - z0) / S);
      return i >= 0 && j >= 0 && i < N && j < N && m[j * N + i] === 1;
    },
    inC = (x, z) => x >= x0 && z >= z0 && x < x0 + 250 && z < z0 + 250;
  mb.setSeed(0);
  const farms = F.farmsIn(farmOf, x0, z0, x0 + 250, z0 + 250),
    many = farms.length > 1;
  let load = 0; // triangles of the crops that stand plant by plant: a cell full of them gets wider spacing
  for (const f of farms)
    F.blocksIn(f, x0, z0, x0 + 250, z0 + 250, (bu, bv) => {
      for (const p of F.parcelsOf(f, bu, bv)) {
        const w = { flooded: 0.3, greens: 0.55, orchard: 2.7, fallow: 1 }[p.name] ?? 0.24;
        let k = 0;
        for (let a = 0.1; a < 1; a += 0.2)
          for (let b = 0.125; b < 1; b += 0.25)
            if (
              ok(
                F.toX(f, p.u0 + (p.u1 - p.u0) * a, p.v0 + (p.v1 - p.v0) * b),
                F.toZ(f, p.u0 + (p.u1 - p.u0) * a, p.v0 + (p.v1 - p.v0) * b),
              )
            )
              k++;
        load += (k / 20) * (p.u1 - p.u0) * (p.v1 - p.v0) * w;
      }
    });
  const thin = Math.sqrt(Math.min(2.4, Math.max(1, load / 15000)));
  for (const f of farms)
    F.blocksIn(f, x0, z0, x0 + 250, z0 + 250, (bu, bv) => {
      const free = (x, z) => ok(x, z) && (!many || farmOf(x, z) === f.i),
        run = (t0, a0, a1, b, copse, cb) => {
          // free stretches of the line across = b between a0 and a1
          const dx = t0 ? -f.s : f.c,
            dz = t0 ? f.c : f.s,
            X = t0 ? F.toX(f, b, 0) : F.toX(f, 0, b),
            Z = t0 ? F.toZ(f, b, 0) : F.toZ(f, 0, b);
          let s = null,
            open = true;
          const k0 = Math.floor(a0 / S),
            k1 = Math.ceil(a1 / S);
          for (let k = k0; k <= k1; k++) {
            const a = Math.max(a0, k * S),
              e = Math.min(a1, (k + 1) * S),
              mid = (a + e) / 2,
              x = X + dx * mid,
              z = Z + dz * mid;
            let g = e > a && free(x, z);
            if (g && copse) {
              const u = (t0 ? b : mid) - bu * F.BU,
                v = (t0 ? mid : b) - bv * F.BV;
              if (u < 38 && v < 32) g = false;
            }
            if (g) {
              if (s === null) {
                s = a;
                open = k > k0 && !inC(X + dx * (mid - S), Z + dz * (mid - S));
              }
            } else if (s !== null) {
              cb(X, Z, dx, dz, s, Math.min(a1, k * S), !open, k > k1 - 1 || inC(x, z));
              s = null;
            }
          }
        };
      const B = F.blockOf(f, bu, bv);
      if (B.ditch) {
        const v = bv * F.BV + (F.DITCH[0] + F.DITCH[1]) / 2;
        run(0, bu * F.BU + F.TRACK, (bu + 1) * F.BU - F.VERGE, v, B.copse, (X, Z, dx, dz, s, e) =>
          flume(out.mesh('ground'), H, X, Z, dx, dz, s, e),
        );
      }
      for (const p of F.parcelsOf(f, bu, bv)) {
        const w = p.t,
          a0 = w ? p.v0 : p.u0,
          a1 = w ? p.v1 : p.u1,
          b0 = w ? p.u0 : p.v0,
          b1 = w ? p.u1 : p.v1,
          st = F.stateOf(p, f),
          base = CROPS[p.crop][1],
          tone = 0.95 + (p.id % 17) * 0.006,
          h = (k) => hash01(p.id, k, 9);
        if (st === 'stubble' || st === 'vine' || st === 'net') continue;
        if (st === 'house' || st === 'solar') continue;
        const rows = (gap, prof, mat, o = {}) => {
          const n = Math.floor((b1 - b0 - 1.2) / gap),
            off = (b1 - b0 - (n - 1) * gap) / 2;
          for (let i = 0; i < n; i++) {
            const P = typeof prof === 'function' ? prof(i, n) : prof;
            if (P)
              run(w, a0 + 0.8, a1 - 0.8, b0 + off + i * gap, B.copse, (X, Z, dx, dz, s, e, ta, tb) => {
                if (e - s > 1.2) row(mb, H, X, Z, dx, dz, s, e, P, mat, o.every || 10, ta, tb, o.wide);
              });
          }
        };
        const dots = (gap, step, jit, cb) => {
          const n = Math.floor((b1 - b0 - 1.2) / gap),
            off = (b1 - b0 - (n - 1) * gap) / 2;
          for (let i = 0; i < n; i++)
            for (let k = Math.ceil((a0 + 1) / step); k * step < a1 - 1; k++) {
              const q = hashN(p.id, i, k),
                a = k * step + ((q & 255) / 255 - 0.5) * jit,
                b = b0 + off + i * gap + (((q >>> 8) & 255) / 255 - 0.5) * jit * 0.4,
                x = w ? F.toX(f, b, a) : F.toX(f, a, b),
                z = w ? F.toZ(f, b, a) : F.toZ(f, a, b);
              if (!free(x, z)) continue;
              if (B.copse) {
                const u = (w ? b : a) - bu * F.BU,
                  v = (w ? a : b) - bv * F.BV;
                if (u < 38 && v < 32) continue;
              }
              cb(x, z, q, i, k);
            }
        };
        switch (p.name) {
          case 'rice':
            rows(1.9, PROF.ridge(0.46, 0.34, shade(base, 0.8 * tone), shade(base, 1.05 * tone)), M.LEAVES);
            break;
          case 'flooded':
            rows(1.6, PROF.ridge(0.12, 0.27, 0x6fae58, 0x9ad86c), M.LEAVES);
            break;
          case 'wheat':
            rows(4.1, PROF.slab(1.86, 0.72, shade(base, 0.8), shade(base, 1.03 * tone)), M.GRASS, { wide: true });
            break;
          case 'rape':
            rows(4.1, PROF.slab(1.86, 0.95, 0x9fc060, shade(base, 1.02)), M.GRASS, { wide: true });
            break;
          case 'soil':
            rows(2.3, PROF.furrow(0.95, 0.13, shade(base, 0.9), shade(base, 1.05)), M.SOIL);
            break;
          case 'tea':
            rows(1.95, PROF.hedge(0.76, 0.82, shade(base, 0.66), shade(base, 1.03 * tone)), M.LEAVES);
            break;
          case 'flowers': {
            const g = 2 + (p.id % 3);
            rows(
              1.5,
              (i) => {
                const x = FLOWER[(Math.floor(i / g) + p.id) % FLOWER.length];
                return PROF.ridge(0.5, 0.4, shade(base, 0.62), x);
              },
              M.LEAVES,
            );
            break;
          }
          case 'fallow':
            dots(4.2 * thin, 4.6 * thin, 3.6, (x, z, q) => {
              if (!(q & 3)) return;
              grass(
                mb,
                x,
                H.at(x, z),
                z,
                0.3 + (q & 15) * 0.012,
                0.42 + ((q >>> 4) & 15) * 0.03,
                q & 7,
                5 + ((q >>> 8) & 1),
                shade(base, 0.86),
                shade(base, 1.12),
                (q >>> 10) % 5 ? 0 : [0xf7f3e6, 0xf2c94c, 0xe7a9cf][p.id % 3],
              );
            });
            break;
          case 'orchard':
            dots(5.3, 5.6, 0.7, (x, z, q) =>
              out.inst('cty_fruit', x, H.at(x, z), z, (q & 255) / 40, 0.84 + ((q >>> 16) & 31) / 100, p.id % 4),
            );
            break;
          case 'greens': {
            const k = p.id % 6;
            if (k === 0)
              dots(1.7 * thin, 1.7 * thin, 0.12, (x, z, q) =>
                tuft(mb, x, H.at(x, z), z, 0.46, 0.34, q & 7, 0x78b483, 0xb4dca6),
              );
            else if (k === 1) rows(1.25, PROF.ridge(0.24, 0.5, 0x5f9f62, 0x8fcf82), M.LEAVES);
            else if (k === 2) rows(2.2, PROF.hedge(0.5, 1.85, 0x5f9f50, 0x9ccc66), M.LEAVES);
            else if (k === 3) {
              rows(1.7, PROF.hedge(0.52, 0.16, 0x7f8794, 0x949ca8), M.PLAIN);
              dots(1.7, 1.9 * thin, 0.1, (x, z, q) =>
                tuft(mb, x, H.at(x, z) + 0.17, z, 0.36, 0.42, q & 7, 0x5fa855, 0x98d070),
              );
            } else
              rows(1.55, PROF.ridge(0.55, 0.3 + h(3) * 0.25, shade(base, 0.78), shade(base, 1.12 * tone)), M.LEAVES);
            break;
          }
          default:
        }
      }
    });
}
/** Concrete flume with running water, 1.1 m wide. */
const C1 = 0xd3d4cf,
  C2 = 0xc3c6c4,
  FLUME = [
    [-0.55, -0.3, -1, 0, C2, -0.55, 0.34, -1, 0, C1],
    [-0.55, 0.34, 0, 1, C1, -0.41, 0.34, 0, 1, C1],
    [-0.41, 0.34, 1, 0, C1, -0.41, 0.14, 1, 0, C2],
    [0.41, 0.14, -1, 0, C2, 0.41, 0.34, -1, 0, C1],
    [0.41, 0.34, 0, 1, C1, 0.55, 0.34, 0, 1, C1],
    [0.55, 0.34, 1, 0, C1, 0.55, -0.3, 1, 0, C2],
  ],
  FLOW = [[-0.41, 0.19, 0, 1, 0x7cc8e6, 0.41, 0.19, 0, 1, 0x7cc8e6]];
function flume(mb, H, X, Z, dx, dz, s, e) {
  if (e - s < 4) return;
  row(mb, H, X, Z, dx, dz, s, e, FLUME, M.CONCRETE, 10, false, false);
  row(mb, H, X, Z, dx, dz, s, e, FLOW, M.WATER_STILL, 10, false, false);
  for (const [q, d] of [
    [s, -1],
    [e, 1],
  ]) {
    const x = X + dx * q,
      z = Z + dz * q,
      y = H.at(x, z),
      a = [x - dz * 0.55 * d, z + dx * 0.55 * d],
      b = [x + dz * 0.55 * d, z - dx * 0.55 * d];
    mb.use(C1, M.CONCRETE).quad(
      [a[0], y - 0.3, a[1]],
      [b[0], y - 0.3, b[1]],
      [b[0], y + 0.33, b[1]],
      [a[0], y + 0.33, a[1]],
    );
  }
}
function water(t, w, out) {
  const f = F.FARMS[w.f];
  if (!f) return;
  const [u0, u1, v0, v1] = w.r,
    q = clipBox(
      [
        [u0, v0],
        [u1, v0],
        [u1, v1],
        [u0, v1],
      ].map(([u, v]) => [F.toX(f, u, v), F.toZ(f, u, v)]),
      w.x - 125,
      w.z - 125,
      w.x + 125,
      w.z + 125,
    );
  if (q.length < 3) return;
  const mb = out.mesh('ground');
  mb.use([0x9ad4e6, 0x8fcbe4, 0xa6d9e2][w.id % 3], M.WATER_STILL).setSeed(0);
  lay(mb, t.h, q, 0.05);
}
/** Rows on terraces follow the contour lines, exactly where the terrain draws the steps. */
function terraces(t, c, x0, z0, out) {
  const m = F.openMask(c.t),
    H = t.h,
    mb = out.mesh(),
    N = F.CELLN,
    G = 26,
    Y = new Float64Array(G * G),
    W = new Float64Array(G * G),
    K = new Float64Array(G * G);
  mb.setSeed(0);
  for (let j = 0; j < G; j++)
    for (let i = 0; i < G; i++) {
      const x = x0 + i * 10,
        z = z0 + j * 10,
        k = j * G + i;
      Y[k] = H.at(x, z);
      W[k] = Y[k] + F.terraceWarp(x, z);
      K[k] = F.terraceStep(Math.hypot(H.at(x + 10, z) - H.at(x - 10, z), H.at(x, z + 10) - H.at(x, z - 10)) / 20);
    }
  for (let j = 0; j < 25; j++)
    for (let i = 0; i < 25; i++) {
      if (!m[(j * 4 + 1) * N + i * 4 + 1] && !m[(j * 4 + 2) * N + i * 4 + 2] && !m[(j * 4 + 3) * N + i * 4 + 3])
        continue;
      const k = j * G + i;
      for (const T of [
        [k, k + G + 1, k + 1],
        [k, k + G, k + G + 1],
      ]) {
        const st = K[T[0]];
        if (!st || K[T[1]] !== st || K[T[2]] !== st) continue;
        const nr = st > 3 ? 8 : 6,
          v = T.map((q) => W[q] / st),
          lo = Math.min(...v),
          hi = Math.max(...v),
          P = T.map((q) => [x0 + (q % G) * 10, z0 + ((q / G) | 0) * 10]);
        for (let n = Math.floor(lo); n <= hi; n++)
          for (let r = 0; r < nr; r++) {
            const L = n + BANK + ((1 - BANK) * (r + 0.5)) / nr;
            if (L <= lo || L >= hi) continue;
            const E = [];
            for (let a = 0; a < 3 && E.length < 2; a++) {
              const b = (a + 1) % 3;
              if (v[a] < L !== v[b] < L) {
                const s = (L - v[a]) / (v[b] - v[a]);
                E.push([P[a][0] + (P[b][0] - P[a][0]) * s, P[a][1] + (P[b][1] - P[a][1]) * s]);
              }
            }
            if (E.length < 2) continue;
            const [a, b] = E,
              l = Math.hypot(b[0] - a[0], b[1] - a[1]);
            if (l < 0.35) continue;
            const x = (a[0] + b[0]) / 2,
              z = (a[1] + b[1]) / 2;
            if (!m[Math.min(N - 1, Math.floor((z - z0) / S)) * N + Math.min(N - 1, Math.floor((x - x0) / S))]) continue;
            const q = fieldAt(x, z, L * st - F.terraceWarp(x, z), st > 3 ? 0.2 : 0.1),
              hex = CROPS[q.crop][1],
              name = NAMES[q.crop];
            const p =
              name === 'tea'
                ? PROF.hedge(0.72, 0.8, shade(hex, 0.66), shade(hex, 1.03))
                : name === 'orchard'
                  ? null
                  : name === 'fallow'
                    ? null
                    : name === 'flooded'
                      ? PROF.ridge(0.3, 0.3, 0x7fbb62, 0xa9db74)
                      : (name === 'soil' ? PROF.furrow : PROF.ridge)(
                          0.5,
                          name === 'soil' ? 0.12 : 0.36,
                          shade(hex, 0.82),
                          shade(hex, 1.05),
                        );
            if (p)
              row(
                mb,
                H,
                a[0],
                a[1],
                (b[0] - a[0]) / l,
                (b[1] - a[1]) / l,
                0,
                l,
                p,
                name === 'soil' ? M.SOIL : M.LEAVES,
                99,
                false,
                false,
              );
            else if (name === 'orchard' && r % 2 && hashN(x * 10, z * 10) % 5 < 2)
              out.inst('cty_fruit', x, H.at(x, z) - 0.05, z, x % 6, 0.85, q.id % 4);
          }
      }
    }
}
import { CROP_NAMES as NAMES } from '../../core/crops.js';

// ---------------------------------------------------------------------------------------------------------- works
/** Irrigation pond behind a low dam of earth, all above the ground: outline w x d, ground between lo and hi. */
function pond(w, lod, out) {
  const mb = out.mesh('ground'),
    n = lod === 2 ? 1 : lod ? 2 : 5,
    level = w.hi + 0.35,
    top = w.hi + 0.85,
    foot = w.lo - 0.35,
    c = Math.cos(w.yaw),
    s = Math.sin(w.yaw),
    ring = (ins, y) => {
      const P = [],
        X = w.w / 2 - ins,
        Z = w.d / 2 - ins,
        r = Math.max(0.6, 5.2 - ins);
      for (const [sx, sz, a0] of [
        [1, 1, 0],
        [-1, 1, Math.PI / 2],
        [-1, -1, Math.PI],
        [1, -1, Math.PI * 1.5],
      ])
        for (let i = 0; i <= n; i++) {
          const a = a0 + (i / n) * (Math.PI / 2),
            u = sx * (X - r) + Math.cos(a) * r,
            v = sz * (Z - r) + Math.sin(a) * r;
          P.push([w.x + u * c + v * s, y, w.z - u * s + v * c]);
        }
      return P;
    };
  const run = top - foot,
    R = [ring(0, foot), ring(run * 1.05, top), ring(run * 1.05 + 1.3, top), ring(run * 1.05 + 1.3 + 1.1, level - 0.35)],
    hex = [
      [0x8cbd69, 0x9bc873],
      [0xc9b98e, 0xc9b98e],
      [0x8fae6c, 0xa3a884],
    ];
  mb.setSeed(0);
  for (let k = 0; k < 3; k++) {
    const A = R[k],
      B = R[k + 1],
      m = A.length;
    mb.use(hex[k][lod ? 0 : 0], k === 1 ? M.SOIL : M.GRASS);
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      mb.quad(A[j], A[i], B[i], B[j]);
    }
  }
  const p = ring(run * 1.05 + 1.3 + 0.62, level),
    mid = [w.x, level, w.z];
  mb.use(0x5fb0dc, M.WATER_STILL);
  for (let i = 0; i < p.length; i++) mb.tri(p[(i + 1) % p.length], p[i], mid);
  if (lod) return;
  const cb = out.mesh();
  cb.push().translate(w.x, 0, w.z).rotateY(w.yaw);
  cb.use(0xcfd0ca, M.CONCRETE)
    .box(w.w / 2 - run * 1.05 - 2.1, level - 0.6, -1.2, w.w / 2 - run * 1.05 + 0.4, top + 0.22, -0.8, 'xXYzZ')
    .box(w.w / 2 - run * 1.05 - 2.1, level - 0.6, 0.8, w.w / 2 - run * 1.05 + 0.4, top + 0.22, 1.2, 'xXYzZ');
  cb.use(0x4f8fc0, M.PLAIN).box(
    w.w / 2 - run * 1.05 - 0.9,
    level - 0.5,
    -0.8,
    w.w / 2 - run * 1.05 - 0.82,
    top + 0.45,
    0.8,
    'xXY',
  );
  cb.pop();
  for (let i = 0; i < 26; i++) {
    const a = hash01(w.s, i, 1) * 6.283,
      P = ring(run * 1.05 + 1.3 + 0.75, level),
      k = Math.floor((a / 6.283) * P.length),
      q = P[k],
      r = P[(k + 1) % P.length],
      u = hash01(w.s, i, 2);
    if (hash01(w.s, k, 3) < 0.45) continue;
    tuft(
      cb,
      q[0] + (r[0] - q[0]) * u,
      level - 0.1,
      q[2] + (r[2] - q[2]) * u,
      0.24,
      1 + hash01(w.s, i, 4) * 0.7,
      a,
      0x7fae5a,
      0xb9d684,
    );
  }
}
const ROCK = [0xc6c0b4, 0xb9b3aa, 0xd0c8b8, 0xbdb6ac];
/** One step of a quarry (rock) or of a cemetery on a slope (stone): level top, front wall down to the step below. */
function bench(w, lod, out) {
  const mb = out.mesh('ground'),
    P = [];
  for (let i = 0; i + 1 < w.p.length; i += 2) P.push([w.x + w.p[i] / 100, w.z + w.p[i + 1] / 100]);
  const n = w.n,
    m = P.length;
  if (m !== n * 2) return;
  const front = P.slice(0, n),
    back = P.slice(n).reverse(),
    rock = w.q === 'rock';
  mb.setSeed(w.i * 20);
  let A = 0;
  for (let i = 0; i < m; i++) {
    const a = P[i],
      b = P[(i + 1) % m];
    A += a[0] * b[1] - b[0] * a[1];
  }
  const flip = A > 0; // walls: outside is on the right hand when the outline runs clockwise seen from above
  const wall = (a, b, y0, y1, mat) => {
    if (y1 - y0 < 0.05) return;
    const L = rock && lod < 2 ? Math.max(1, Math.round((y1 - y0) / 2.7)) : 1;
    for (let k = 0; k < L; k++) {
      const c = y0 + ((y1 - y0) * k) / L,
        d = y0 + ((y1 - y0) * (k + 1)) / L;
      if (rock) mb.use(ROCK[(k + w.i) % 4], M.PLAIN);
      else mb.use(0xc3c0b4, mat);
      flip
        ? mb.quad([b[0], c, b[1]], [a[0], c, a[1]], [a[0], d, a[1]], [b[0], d, b[1]])
        : mb.quad([a[0], c, a[1]], [b[0], c, b[1]], [b[0], d, b[1]], [a[0], d, a[1]]);
    }
  };
  mb.use(rock ? 0xd3cab8 : 0xd6d2c4, rock ? M.GRAVEL : M.PAVING);
  for (let i = 1; i < n; i++) {
    const q = [front[i - 1], front[i], back[i], back[i - 1]].map(([x, z]) => [x, w.y, z]);
    flip ? mb.quad(q[3], q[2], q[1], q[0]) : mb.quad(q[0], q[1], q[2], q[3]);
    if (lod === 0) {
      if (rock) q.quiet = 1;
      /* nobody goes for a walk in a quarry */ out.walk(q);
    }
  }
  const low = w.b === null || w.b === undefined ? w.y0 : w.b - 0.25;
  for (let i = 1; i < n; i++) wall(front[i - 1], front[i], low, w.y, M.TATAMI_STONE);
  wall(front[n - 1], back[n - 1], w.y0, w.y, M.TATAMI_STONE);
  wall(back[0], front[0], w.y0, w.y, M.TATAMI_STONE);
  if (w.last) for (let i = n - 1; i > 0; i--) wall(back[i], back[i - 1], w.y0, w.y, M.TATAMI_STONE);
  if (!w.st || lod) return;
  const c = [(front[0][0] + front[n - 1][0]) / 2, (front[0][1] + front[n - 1][1]) / 2],
    d = [(back[0][0] + back[n - 1][0]) / 2 - c[0], (back[0][1] + back[n - 1][1]) / 2 - c[1]],
    cb = out.mesh();
  if (w.b === null || w.b === undefined) return; // stairs up from the step below
  const k = Math.max(3, Math.ceil((w.y - w.b) / 0.19)),
    T = 0.3;
  cb.push().translate(c[0], w.b, c[1]).rotateY(Math.atan2(-d[0], -d[1]));
  const H = w.y - w.b;
  for (let i = 0; i < k - 1; i++) {
    const y = (H * (i + 1)) / k,
      z1 = (k - 1 - i) * T;
    cb.use(0xdad7cc, M.STONE).box(-1.2, i ? (H * i) / k - 0.04 : -0.1, 0.0, 1.2, y, z1, 'xXYZ');
  }
  for (const x of [-1.35, 1.35])
    cb.use(0xb9b5a8, M.STONE).box(x - 0.13, -0.1, 0.0, x + 0.13, 0.5, (k - 1) * T + 0.1, 'xXYZ');
  cb.pop();
  const l = Math.hypot(d[0], d[1]) || 1,
    ux = d[0] / l,
    uz = d[1] / l,
    e = (k - 1) * T;
  out.walk([
    [c[0] - uz * 1.2 - ux * e, w.b, c[1] + ux * 1.2 - uz * e],
    [c[0] + uz * 1.2 - ux * e, w.b, c[1] - ux * 1.2 - uz * e],
    [c[0] + uz * 1.2, w.y, c[1] - ux * 1.2],
    [c[0] - uz * 1.2, w.y, c[1] + ux * 1.2],
  ]);
}
const WAY = { trail: [0xcdb48c, M.SOIL, 0.064], gravel: [0xd3cbb6, M.GRAVEL, 0.082], stone: [0xd3cfc2, M.PAVING, 0.1] }; // above the water of the paddies (0.05)
function way(t, w, lod, out) {
  const [hex, mat, lift] = WAY[w.q] || WAY.trail,
    P = [];
  for (let i = 0; i + 1 < w.p.length; i += 2) P.push([w.x + w.p[i] / 100, w.z + w.p[i + 1] / 100]);
  const n = P.length;
  if (n < 2) return;
  const mb = out.mesh('ground'),
    N = P.map((_, i) => {
      const a = P[Math.max(0, i - 1)],
        b = P[i],
        c = P[Math.min(n - 1, i + 1)],
        u = [b[0] - a[0], b[1] - a[1]],
        v = [c[0] - b[0], c[1] - b[1]],
        lu = Math.hypot(...u) || 1,
        lv = Math.hypot(...v) || 1,
        x = (i ? -u[1] / lu : 0) + (i < n - 1 ? -v[1] / lv : 0),
        z = (i ? u[0] / lu : 0) + (i < n - 1 ? v[0] / lv : 0),
        l = Math.hypot(x, z) || 1;
      return [x / l, z / l];
    });
  mb.use(hex, mat).setSeed(0);
  const h = w.w / 2;
  for (let i = w.a; i < n - 1 - w.b; i++) {
    const a = P[i],
      b = P[i + 1],
      p = N[i],
      q = N[i + 1],
      c = clipBox(
        [
          [a[0] - p[0] * h, a[1] - p[1] * h],
          [b[0] - q[0] * h, b[1] - q[1] * h],
          [b[0] + q[0] * h, b[1] + q[1] * h],
          [a[0] + p[0] * h, a[1] + p[1] * h],
        ],
        w.x - 125,
        w.z - 125,
        w.x + 125,
        w.z + 125,
      );
    if (c.length > 2) lay(mb, t.h, c, lod ? 0.12 : lift);
  }
}
function line(c, lod, out) {
  const A = F.THINGS[c.a[4]]?.[0],
    B = F.THINGS[c.b[4]]?.[0],
    a = F.ARMS[A],
    b = F.ARMS[B];
  if (!a || !b) return;
  const mb = out.mesh('wire'),
    pole = a.length === 4,
    l = Math.hypot(c.b[0] - c.a[0], c.b[2] - c.a[2]),
    sag = F.sagOf(l, pole),
    P = (e, [o, y]) => [e[0] + Math.cos(e[3]) * o, e[1] + y, e[2] - Math.sin(e[3]) * o];
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const earth = i === a.length - 1 && a.length !== 2;
    cable(
      mb,
      P(c.a, a[i]),
      P(c.b, b[i]),
      sag * (earth ? 0.8 : 1),
      c.f[0],
      c.f[1],
      pole ? 11 : earth ? 12 : a.length === 2 ? 26 : 24,
      a.length === 2 ? 0x5b6675 : 0x66727f,
      lod,
    );
  }
}
