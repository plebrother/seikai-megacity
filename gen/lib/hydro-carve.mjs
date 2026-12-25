// Cuts the river system into the height grid. Heights near the water line are linear in the distance from the edge, so that the 10 m grid crosses
// the water level where the width `w` says. Three passes over all rivers: dikes, flat ground beside the water, channels.
import { HM, WORLD } from '../../core/constants.js';
import { clamp, lerp } from '../../core/noise.js';
import { SLOPE } from './riverlines.mjs';
const n = HM.n,
  H = WORLD.half,
  RES = HM.res,
  CREST = 10; // the crown takes a full cell on the grid, so that no node row misses it
export const HALF_MIN = 5.7; // half width of the narrowest channel the grid can hold
export const cellOf = (x, z) => Math.round((z + H) / RES) * n + Math.round((x + H) / RES);
export const at = (T, x, z) => {
  const u = clamp((x + H) / RES, 0, n - 1.001),
    v = clamp((z + H) / RES, 0, n - 1.001),
    i = u | 0,
    j = v | 0,
    a = u - i,
    b = v - j,
    k = j * n + i;
  return a >= b
    ? T[k] * (1 - a) + T[k + 1] * (a - b) + T[k + n + 1] * b
    : T[k] * (1 - b) + T[k + n] * (b - a) + T[k + n + 1] * a;
}; // the surface that is drawn

const reach = (p) => {
  const cs = p.cs;
  return cs === 'levee' || cs === 'wall' || cs === 'mouth'
    ? Math.max(p.flL, p.flR) + 24 + (p.bankL === 'super' || p.bankR === 'super' ? 330 : 48)
    : cs === 'trench' || cs === 'canal'
      ? 46
      : Math.max(p.flL, p.flR) + (cs === 'gorge' ? 90 : 120);
};
/** Cells near a river: { k, d (metres from the water's edge, negative in the water), i (segment), t, right (1 = right bank) }. */
export function field(r, near) {
  const P = r.pts,
    K = [],
    D = new Map();
  let cap = 1 << 14,
    k = new Int32Array(cap),
    I = new Int32Array(cap),
    T = new Float32Array(cap),
    S = new Uint8Array(cap),
    m = 0;
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1],
      b = P[i],
      R = Math.max(a.w, b.w) / 2 + Math.max(reach(a), reach(b)) + 12,
      dx = b.x - a.x,
      dz = b.z - a.z,
      l2 = dx * dx + dz * dz || 1;
    const i0 = Math.max(0, Math.ceil((Math.min(a.x, b.x) - R + H) / RES)),
      i1 = Math.min(n - 1, Math.floor((Math.max(a.x, b.x) + R + H) / RES)),
      j0 = Math.max(0, Math.ceil((Math.min(a.z, b.z) - R + H) / RES)),
      j1 = Math.min(n - 1, Math.floor((Math.max(a.z, b.z) + R + H) / RES));
    for (let j = j0; j <= j1; j++)
      for (let q = i0; q <= i1; q++) {
        const x = q * RES - H - a.x,
          z = j * RES - H - a.z,
          t = clamp((x * dx + z * dz) / l2, 0, 1),
          d = Math.hypot(x - dx * t, z - dz * t) - lerp(a.w, b.w, t) / 2;
        if (d > R) continue;
        const c = j * n + q,
          o = near[c];
        let u;
        if (o < 0) {
          if (m === cap) {
            cap *= 2;
            const g = (A) => {
              const B = new A.constructor(cap);
              B.set(A);
              return B;
            };
            k = g(k);
            I = g(I);
            T = g(T);
            S = g(S);
          }
          u = m++;
          k[u] = c;
          near[c] = u;
        } else {
          u = o;
          if (d >= E[u]) continue;
        }
        E[u] = d;
        I[u] = i - 1;
        T[u] = t;
        S[u] = dx * z - dz * x > 0 ? 1 : 0;
      }
  }
  const e = E.slice(0, m);
  for (let u = 0; u < m; u++) near[k[u]] = -1;
  return { r, m, k: k.subarray(0, m), e, i: I.subarray(0, m), t: T.subarray(0, m), right: S.subarray(0, m) };
}
const E = new Float32Array(6e6);

/** Runs f(cell, e, a, b, t, right) for every cell of a field, e measured from the edge of the channel on the grid. */
const each = (F, f) => {
  const P = F.r.pts;
  for (let u = 0; u < F.m; u++) {
    const a = P[F.i[u]],
      b = P[F.i[u] + 1],
      t = F.t[u];
    f(F.k[u], F.e[u], a, b, t, F.right[u]);
  }
};

/** Keeps narrow water open: the quads are cut from (i, j) to (i + 1, j + 1), so a brook that runs across that direction is dammed up by the edges between its
 *  banks. Lowers the nearest node where the ground on the centre line is too high. Under a fall the rock stays behind the water. */
function open(T, W, L, r) {
  const P = r.pts,
    c = r.kind === 'canal' ? 4 : 2;
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1],
      b = P[i],
      l = Math.hypot(b.x - a.x, b.z - a.z),
      fall = a.level - b.level > l;
    if (a.lake || (a.w > 18 && !fall)) continue;
    for (let s = fall ? -12 : 0; s <= l; s += 1.5)
      for (let o = fall ? -a.w / 2 - 2 : 0; o <= (fall ? a.w / 2 + 2 : 0); o += 3) {
        const t = s / l,
          X = (b.x - a.x) / l,
          Z = (b.z - a.z) / l,
          x = (a.x + X * s + Z * o + H) / RES,
          z = (a.z + Z * s - X * o + H) / RES,
          I = Math.floor(x),
          J = Math.floor(z);
        if (I < 0 || J < 0 || I > n - 2 || J > n - 2) break;
        const u = x - I,
          v = z - J,
          k = J * n + I,
          y = fall ? lerp(a.level, b.level, clamp(t, 0, 1)) : lerp(a.up6, b.up6, t),
          Q =
            u >= v
              ? [
                  [k, 1 - u],
                  [k + 1, u - v],
                  [k + n + 1, v],
                ]
              : [
                  [k, 1 - v],
                  [k + n, v - u],
                  [k + n + 1, u],
                ];
        if (Q.some(([q]) => W[q] === 1 || W[q] === 3)) continue;
        let over = Q.reduce((m, [q, g]) => m + T[q] * g, 0) - (y - 0.35);
        Q.sort((p, q) => q[1] - p[1]);
        for (const [q, g] of Q) {
          if (over <= 0 || g < 0.1) break;
          const d = Math.min(over / g, Math.max(0, T[q] - (y - 2.2)));
          T[q] -= d;
          over -= d * g;
          if (T[q] < y - 0.05) {
            W[q] = c;
            L[q] = Number.isNaN(L[q]) ? y : Math.min(L[q], y);
          }
        }
      }
  }
}
export function carve(T, W, L, rivers, N) {
  for (const r of rivers) {
    const P = r.pts;
    let s = 0,
      j = 0;
    const S = P.map((p, i) => (s += i ? Math.hypot(p.x - P[i - 1].x, p.z - P[i - 1].z) : 0));
    for (const [key, D] of [
      ['up', 14],
      ['up6', 6],
    ]) {
      j = 0;
      P.forEach((p, i) => {
        while (j < i && S[j + 1] < S[i] - D) j++;
        const y =
          i > j ? lerp(P[j].level, P[j + 1].level, clamp((S[i] - D - S[j]) / (S[j + 1] - S[j]), 0, 1)) : p.level;
        Object.defineProperty(p, key, { value: y - p.level > 0.6 ? y : p.level, enumerable: false });
      });
    }
  } // up, up6: level 14 and 6 m upstream where a drop lies between: the banks go down behind the weir, not beside it
  const near = new Int32Array(n * n).fill(-1),
    F = rivers.map((r) => field(r, near)),
    B = rivers.flatMap((r) => (r.belts || []).filter((b) => b.length > 3).map((pts) => field({ pts }, near))),
    diked = new Uint8Array(n * n),
    xz = (k) => [(k % n) * RES - H, ((k / n) | 0) * RES - H];
  // ------------------------------------------------------------------------------------------------ dikes, flood walls, super levees
  for (const f of [...F, ...B]) {
    const first = f.r.pts[0],
      last = f.r.pts[f.r.pts.length - 1];
    each(f, (k, e, a, b, t, right) => {
      const belt = !f.r.id;
      if (belt ? (a === first && t <= 0) || (b === last && t >= 1) : a.cs !== 'wall' && a.cs !== 'mouth') return;
      if (W[k] || a.crestL === null) return;
      if (belt && e < 0) {
        diked[k] = 1;
        return;
      }
      const q = b.crestL === null ? a : b,
        y = lerp(a.level, b.level, t),
        fl = right ? lerp(a.flR, q.flR, t) : lerp(a.flL, q.flL, t);
      if (e < fl) return;
      const cr = lerp(a.crestL, q.crestL, t),
        wall = a.cs !== 'levee',
        e2 = fl + (wall ? 3 : SLOPE * (cr - y - lerp(a.fh, q.fh, t))),
        e3 = e2 + CREST,
        sup = (right ? a.bankR : a.bankL) === 'super';
      if (e < e2) {
        T[k] = lerp(y + lerp(a.fh, q.fh, t), cr, (e - fl) / (e2 - fl));
        return;
      }
      const o = e - e3,
        h = o <= 0 ? cr : sup ? cr - Math.min(o, 210) / 30 - Math.max(0, o - 210) / 9 : cr - o / (wall ? 2 : SLOPE);
      T[k] = clamp(T[k], h, cr + Math.max(0, o) * 0.6);
    });
  }
  // ------------------------------------------------------------------------------------------------ flat ground beside the water: brooks first, the big river has the last word
  const rank = (r) =>
    (r.kind === 'canal' ? 0 : r.kind === 'stream' ? 1 : 2) * 1e4 + r.pts.reduce((s, p) => s + p.w, 0) / r.pts.length;
  F.sort((p, q) => rank(p.r) - rank(q.r));
  for (const f of F)
    each(f, (k, e, a, b, t, right) => {
      if (W[k] || a.lake) return;
      const cs = a.cs,
        y = lerp(a.level, b.level, t),
        w = lerp(a.w, b.w, t),
        g = e + Math.min(0, w / 2 - HALF_MIN);
      if (g <= 0) return; // g: from the edge of the channel on the grid
      const fl = right ? lerp(a.flR, b.flR, t) : lerp(a.flL, b.flL, t),
        ot = right ? lerp(a.flL, b.flL, t) : lerp(a.flR, b.flR, t),
        fh = lerp(a.fh, b.fh, t),
        h = T[k];
      if (cs === 'trench') {
        const lo = y + 3.6,
          hi = y + 6.8;
        T[k] =
          g < 10 ? y + Math.min(clamp(h, lo, hi) - y, 0.8 * g) : clamp(h, lo - (g - 10) * 0.3, hi + (g - 10) * 0.3);
        return;
      }
      if (cs === 'canal') {
        const lo = Math.max(y + 1.6, Math.min(y + 2.4, 2.2)),
          hi = y + 3.4;
        T[k] =
          g < 10 ? y + Math.min(clamp(h, lo, hi) - y, 0.6 * g) : clamp(h, lo - (g - 10) * 0.2, hi + (g - 10) * 0.3);
        return;
      }
      const share = fl / Math.max(1, fl + ot),
        bar = clamp((share - 0.55) / 0.3, 0, 1),
        nat = cs !== 'levee' && cs !== 'wall' && cs !== 'mouth',
        s = w < 15 ? 0.8 : nat || cs === 'levee' ? lerp(0.4, 0.24, bar) : 0.3; // inner side of a bend: flat gravel bar
      if (cs === 'levee' ? diked[k] : e < fl) {
        const [x, z] = xz(k),
          up = Math.max(lerp(a.up, b.up, t), y) - y,
          u = cs === 'wall' || cs === 'mouth' ? 0 : clamp(g / 40, 0, 1) * 0.35 * N.s2(x / 55, z / 55);
        T[k] = y + Math.min(fh + u + up + (nat ? Math.max(0, e - 30) * 0.012 : 0), (up > 0.3 ? 0.8 : s) * g);
      } else if (nat) {
        const o = e - fl;
        T[k] = Math.max(
          clamp(h, y + fh - o * 0.35, y + fh + o * (cs === 'gorge' ? 1.15 : 0.7)),
          Math.min(y + fh, y + s * g),
        );
      }
    });
  // ------------------------------------------------------------------------------------------------ channels
  for (const f of F) {
    const c = f.r.kind === 'canal' ? 4 : 2;
    each(f, (k, e, a, b, t) => {
      if (a.lake || W[k] === 3) return;
      const w = lerp(a.w, b.w, t),
        g = e + Math.min(0, w / 2 - HALF_MIN);
      if (g > 0) return;
      const y = lerp(a.level, b.level, t);
      T[k] = Math.min(
        W[k] === 1 ? T[k] : W[k] ? T[k] : 1e9,
        y -
          Math.min(
            Math.max(w > 15 ? 2.4 : 1.6, y - lerp(a.bed, b.bed, t)),
            (w <= 15 ? 0.8 : a.cs === 'canal' || a.cs === 'trench' ? 0.6 : 0.45) * -g,
          ),
      );
      if (W[k] === 1) return;
      if (g < 0) {
        W[k] = c;
        L[k] = y;
      }
    });
  }
  for (const r of rivers) open(T, W, L, r);
  return F;
}
/** After carving: width of the brooks, crest and margin of every point as they really came out (streets start outside the toe of the dike). */
export function settle(rivers, T) {
  for (const r of rivers) {
    if (r.kind === 'canal') continue;
    const P = r.pts,
      V = P.map((p, i) => {
        const a = P[Math.max(0, i - 1)],
          b = P[Math.min(P.length - 1, i + 1)],
          l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        if (p.lake || p.w > 24) return p.w;
        let m = 0;
        for (const sd of [1, -1]) {
          let e = p.w / 2 - 2;
          while (e < p.w / 2 + 7 && at(T, p.x + ((b.z - a.z) / l) * sd * e, p.z - ((b.x - a.x) / l) * sd * e) < p.level)
            e += 0.5;
          m = Math.max(m, e);
        }
        return Math.max(p.w, Math.min(15, 2 * (m - 3)));
      });
    P.forEach((p, i) => {
      p.w = +Math.max(V[i], ((V[i - 1] ?? V[i]) + (V[i + 1] ?? V[i])) / 2).toFixed(1);
    });
  }
  for (const r of rivers)
    r.pts.forEach((p, i) => {
      const a = r.pts[Math.max(0, i - 1)],
        b = r.pts[Math.min(r.pts.length - 1, i + 1)],
        l = Math.hypot(b.x - a.x, b.z - a.z) || 1,
        X = (b.z - a.z) / l,
        Z = -(b.x - a.x) / l,
        H2 = Math.max(p.w / 2, HALF_MIN);
      if (p.lake) return;
      for (const [s, sd] of [
        ['L', 1],
        ['R', -1],
      ]) {
        const h = (e) => at(T, p.x + X * sd * (H2 + e), p.z + Z * sd * (H2 + e)),
          key = 'crest' + s;
        if (p.cs === 'trench' || p.cs === 'canal')
          p[key] = +clamp((h(9) + h(13)) / 2, p.level + 1.4, p.level + 7).toFixed(2);
        else if (p.cs === 'levee' || p.cs === 'wall' || p.cs === 'mouth') {
          const wall = p.cs !== 'levee',
            e2 = p['fl' + s] + (wall ? 3 : SLOPE * (p[key] - p.level - p.fh)) + 6;
          if (p['bank' + s] === 'super') {
            p['mg' + s] = Math.round(e2 + 5);
            continue;
          }
          let e = e2 + 2;
          for (; e < e2 + 40; e += 2) if (h(e + 6) > h(e) - 1.2) break;
          p['mg' + s] = Math.round(e + 6);
        }
      }
    });
}
