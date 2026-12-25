// Last corrections of the finished terrain (stage 55): no bare wall of earth beside a cut or a bank, no ground inside a low bridge deck.
import { HM } from '../../core/constants.js';
const n = HM.n,
  h = 24000,
  RES = HM.res,
  O = [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1];
/** Ground below the decks of low viaducts stays under the track bed or roadway: `need` metres below the deck line within half + 8 m. Only lowers. Returns the number of nodes changed. */
export function underDecks(T, LO, W, strips) {
  let c = 0;
  for (const s of strips) {
    const need = s.kind === 'rail' ? 0.8 : 0.4,
      R = s.half + 8;
    for (let i = 1; i < s.axis.length; i++) {
      const st = s.sp ? s.sp[i - 1] : s.st;
      if (st !== 'V' && st !== 'B') continue;
      const a = s.axis[i - 1],
        b = s.axis[i],
        dx = b[0] - a[0],
        dz = b[2] - a[2],
        l2 = dx * dx + dz * dz || 1,
        i0 = Math.max(0, Math.ceil((Math.min(a[0], b[0]) - R + h) / RES)),
        i1 = Math.min(n - 1, Math.floor((Math.max(a[0], b[0]) + R + h) / RES)),
        j0 = Math.max(0, Math.ceil((Math.min(a[2], b[2]) - R + h) / RES)),
        j1 = Math.min(n - 1, Math.floor((Math.max(a[2], b[2]) + R + h) / RES));
      for (let j = j0; j <= j1; j++)
        for (let q = i0; q <= i1; q++) {
          const x = q * RES - h - a[0],
            z = j * RES - h - a[2],
            u = (x * dx + z * dz) / l2,
            t = Math.max(0, Math.min(1, u));
          if (Math.hypot(x - dx * t, z - dz * t) > R || (u < 0 && i === 1) || (u > 1 && i === s.axis.length - 1))
            continue;
          const k = j * n + q,
            y = a[1] + (b[1] - a[1]) * t - need;
          if (W[k]) continue;
          if (y < LO[k]) LO[k] = y;
          if (T[k] > y) {
            T[k] = y;
            c++;
          }
        }
    }
  }
  return c;
}
/** Spreads steps of more than `tan` (rise per metre) that a cut or a bank made: the natural ground above a cut is taken down, the ground at the foot of a bank is filled up (never into a road
 *  or block: LO is the highest value a node may have). dir 1: banks, before the last pass of ground-kernel.mjs; dir -1: cuts, after it. Steep land that nobody touched stays. */
export function easeMade(T, T0, W, LO, IN, dir, tan = 1.22) {
  const Q = [],
    step = O.map((_, i) => (dir > 0 ? Math.max(tan, 1.42) : tan) * RES * (i < 4 ? 1 : Math.SQRT2)),
    touched = new Set();
  for (let k = n + 1; k < n * n - n - 1; k++) if (!W[k] && (dir > 0 ? T[k] > T0[k] + 1 : T[k] < T0[k] - 0.3)) Q.push(k);
  const keen = O.map((_, i) => 1.42 * RES * (i < 4 ? 1 : Math.SQRT2)); // where the hillside itself is about as steep as a cut may be, the cut would climb it to the top: there it stands steeper, like rock
  for (let p = 0; p < Q.length; p++) {
    const k = Q[p],
      i = k % n;
    if (i < 1 || i > n - 2 || k < n || k >= n * n - n) continue;
    for (let o = 0; o < 8; o++) {
      const q = k + O[o];
      if (W[q]) continue;
      if (dir > 0) {
        const y = Math.min(T[k] - step[o], LO[q]);
        if (IN[q] || y <= T[q] + 0.02) continue;
        T[q] = y;
      } else {
        const y = T[k] + (T0[q] - T0[k] > step[o] * 0.62 ? keen[o] : step[o]);
        if (T[q] <= y + 0.02) continue;
        T[q] = y;
      }
      touched.add(q);
      Q.push(q);
    }
  }
  if (dir < 0)
    for (let k = n + 1; k < n * n - n - 1; k++) {
      if (W[k] || IN[k] || T[k] < T0[k] + 1) continue;
      let hi = -1e9;
      for (const o of O) if (T[k + o] > hi) hi = T[k + o];
      if (T[k] > hi + 1.5) {
        T[k] = Math.max(T0[k], hi + 0.5);
        touched.add(k);
      }
    } // a single heap between two roads
  return touched.size;
}
