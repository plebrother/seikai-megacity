// Kernel of tools/lodfit.mjs: fits the colours of lod 1 to lod 0 and those of lod 2 to lod 1 for one archetype.
import * as K from '../../verify/lib/lods-kernel.mjs';
import { LODFIT } from '../../src/buildings/lodfit.js';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const init = K.init;
/** Mean of the four walls in proportion to their area. */
const walls = (m) => {
  const c = [0, 0, 0];
  let A = 0;
  for (const w of Object.values(m.wall))
    if (w) {
      A += w[3];
      for (let k = 0; k < 3; k++) c[k] += w[k] * w[3];
    }
  return A > 4 ? c.map((v) => v / A) : null;
};
export function job(J, s) {
  const L = J.lots.map((i) => K.lotOf(s, i)),
    M = (lod) =>
      L.map((b) => {
        const m = K.meshMeasure(b, lod);
        return m && { w: walls(m), r: m.roof, f: m.wall.f };
      }),
    fit = J.front ? [0, 0, 0, 0, 0, 0] : [0, 0, 0, 0],
    set = () => {
      LODFIT[J.id] = fit;
    };
  delete LODFIT[J.id];
  const score = [];
  let ref = M(0);
  for (const lod of [1, 2]) {
    let now = M(lod);
    const err = (N, k) => {
      let e = 0,
        n = 0;
      N.forEach((q, i) => {
        if (q?.[k] && ref[i]?.[k]) {
          const d = dist(q[k], ref[i][k]);
          e += Math.max(0, d - 0.05) + 0.15 * d;
          n++;
        }
      });
      return n ? e / n : 0;
    };
    for (const [k, slot] of [
      ['w', lod * 2 - 2],
      ['r', lod * 2 - 1],
    ]) {
      const P = now.map((q, i) => [q?.[k], ref[i]?.[k]]).filter((p) => p[0] && p[1]);
      if (P.length < 3) continue;
      const ma = [0, 1, 2].map((c) => P.reduce((a, p) => a + p[0][c], 0) / P.length),
        mb = [0, 1, 2].map((c) => P.reduce((a, p) => a + p[1][c], 0) / P.length);
      let xy = 0,
        xx = 0;
      for (const p of P)
        for (let c = 0; c < 3; c++) {
          xy += (p[0][c] - ma[c]) * (p[1][c] - mb[c]);
          xx += (p[0][c] - ma[c]) ** 2;
        }
      const e0 = err(now, k);
      let best = e0,
        keep = 0;
      for (const g of [...new Set([1, clamp((xy + 0.02) / (xx + 0.02), 0.35, 1.15)])]) {
        let o = [0, 1, 2].map((c) => (mb[c] - g * ma[c]) * 255);
        for (let it = 0; it < 3; it++) {
          fit[slot] = [Math.round(g * 100), ...o.map((v) => Math.round(clamp(v, -90, 190)))];
          set();
          const N = M(lod),
            e = err(N, k);
          if (e < best - 0.004) {
            best = e;
            keep = fit[slot];
          }
          const d = [0, 1, 2].map((c) => {
            let a = 0,
              n = 0;
            N.forEach((q, i) => {
              if (q?.[k] && ref[i]?.[k]) {
                a += ref[i][k][c] - q[k][c];
                n++;
              }
            });
            return a / n;
          });
          o = o.map((v, c) => v + d[c] * 255 * 1.3);
        }
      }
      fit[slot] = keep;
      set();
      score.push([+e0.toFixed(3), +best.toFixed(3)]);
    }
    if (J.front) {
      // the street front has its own look (shop windows, signs, balconies): a correction of its own instead of the one of all walls, where that is clearly nearer
      const slot = 3 + lod,
        a0 = M(lod),
        e0 = err(a0, 'f');
      fit[slot] = [100, 0, 0, 0];
      set();
      const raw = M(lod),
        P = raw.map((q, i) => [q?.f, ref[i]?.f]).filter((p) => p[0] && p[1]);
      let best = e0,
        keep = 0;
      if (P.length >= 3) {
        const ma = [0, 1, 2].map((c) => P.reduce((a, p) => a + p[0][c], 0) / P.length),
          mb = [0, 1, 2].map((c) => P.reduce((a, p) => a + p[1][c], 0) / P.length);
        let xy = 0,
          xx = 0;
        for (const p of P)
          for (let c = 0; c < 3; c++) {
            xy += (p[0][c] - ma[c]) * (p[1][c] - mb[c]);
            xx += (p[0][c] - ma[c]) ** 2;
          }
        const g = clamp((xy + 0.02) / (xx + 0.02), 0.35, 1.15);
        let o = [0, 1, 2].map((c) => (mb[c] - g * ma[c]) * 255);
        for (let it = 0; it < 4; it++) {
          fit[slot] = [Math.round(g * 100), ...o.map((v) => Math.round(clamp(v, -110, 190)))];
          set();
          const N = M(lod),
            e = err(N, 'f');
          if (e < best - 0.006) {
            best = e;
            keep = fit[slot];
          }
          const d = [0, 1, 2].map((c) => {
            let a = 0,
              n = 0;
            N.forEach((q, i) => {
              if (q?.f && ref[i]?.f) {
                a += ref[i].f[c] - q.f[c];
                n++;
              }
            });
            return n ? a / n : 0;
          });
          o = o.map((v, c) => v + d[c] * 255 * 1.3);
        }
      }
      fit[slot] = keep;
      set();
      score.push([+e0.toFixed(3), +best.toFixed(3)]);
    }
    ref = M(lod);
  }
  return { id: J.id, fit: fit.some(Boolean) ? fit : null, score };
}
