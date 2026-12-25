// Last corrections of the height grid: no wall of earth steeper than 43 degrees where two surfaces of the relief meet, no valley without a way out.
import { HM, WORLD } from '../../core/constants.js';
import { Heap, offsets } from './relief-erosion.mjs';
const n = HM.n,
  H = WORLD.half,
  RES = HM.res;
export const TAN_MAX = 0.92; // rise per metre

/** Lowers every cell to the slope `tan` above its lowest neighbours (lower envelope, eight directions). free(k) = 1: the cell keeps its height (rock at the shore, dam, waterfall).
 *  `floor`: no cell is lowered below it. Returns the number of cells changed. */
export function easeSlopes(T, free, tan = TAN_MAX, floor = -1e9, [i0, j0, i1, j1] = [0, 0, n - 1, n - 1]) {
  const O = offsets(n),
    S = O.map((o, i) => tan * RES * (i < 4 ? 1 : Math.SQRT2)),
    DI = [1, -1, 0, 0, 1, -1, 1, -1],
    DJ = [0, 0, 1, -1, 1, 1, -1, -1],
    changed = new Set();
  let hit = 0;
  const visit = (i, j) => {
    const k = j * n + i,
      edge = i === 0 || j === 0 || i === n - 1 || j === n - 1;
    let y = T[k];
    for (let o = 0; o < 8; o++) {
      if (edge && (i + DI[o] < 0 || j + DJ[o] < 0 || i + DI[o] >= n || j + DJ[o] >= n)) continue;
      const q = T[k + O[o]] + S[o];
      if (q < y) y = q;
    }
    if (y < floor) y = floor;
    if (y < T[k] - 0.01 && !free(k)) {
      T[k] = y;
      changed.add(k);
      hit++;
    }
  };
  for (let r = 0; r < 12; r++) {
    hit = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) visit(i, j);
    for (let j = j1; j >= j0; j--) for (let i = i1; i >= i0; i--) visit(i, j);
    if (!hit) break;
  }
  return changed.size;
}
/** Places whose steep rock is wanted, for `free`: the gorge at the dam and the ledge of the waterfall. */
export function rocks(ledges, dam) {
  const a = ledges.map((s) => [s.x, s.z, 260]);
  if (dam) a.push([dam.x, dam.z, 560]);
  return (k) => {
    const x = (k % n) * RES - H,
      z = ((k / n) | 0) * RES - H;
    for (const q of a) if (Math.abs(x - q[0]) < q[2] && Math.abs(z - q[1]) < q[2]) return true;
    return false;
  };
}

/** Gives every closed hollow above `from` metres a way out: a small one is filled to its rim, a larger one gets a valley (sides 1 : 1.7) down to the next lower ground or water.
 *  Lowland behind dikes is left alone, pumps and sluices drain it. outlets: marks more nodes where water leaves (rivers that are not cut in yet). */
export function drainHollows(T, W, L, { from = 60, dig = true, outlets = null } = {}) {
  const N = n * n,
    O = offsets(n),
    F = new Float32Array(N),
    back = new Int32Array(N).fill(-1),
    seen = new Uint8Array(N),
    h = new Heap(1 << 20);
  for (let k = 0; k < N; k++) {
    const i = k % n;
    if (W[k] || T[k] < from || (outlets && outlets[k]) || i === 0 || i === n - 1 || k < n || k >= N - n) {
      seen[k] = 1;
      F[k] = !L || Number.isNaN(L[k]) ? T[k] : Math.max(T[k], L[k]);
    }
  }
  for (let k = 0; k < N; k++) if (seen[k] && O.some((o) => k + o >= 0 && k + o < N && !seen[k + o])) h.push(F[k], k);
  while (h.n) {
    const k = h.pop();
    for (const o of O) {
      const q = k + o;
      if (q < 0 || q >= N || seen[q]) continue;
      seen[q] = 1;
      back[q] = k;
      F[q] = Math.max(T[q], F[k]);
      h.push(F[q], q);
    }
  }
  const done = new Uint8Array(N),
    low = [];
  let filled = 0,
    cut = 0;
  for (let k = 0; k < N; k++) {
    if (done[k] || back[k] < 0 || F[k] - T[k] < 0.4) continue;
    const Q = [k];
    done[k] = 1;
    let b = k;
    for (let i = 0; i < Q.length; i++) {
      const c = Q[i];
      if (T[c] < T[b]) b = c;
      for (const o of O) {
        const q = c + o;
        if (q > 0 && q < N && !done[q] && F[q] - T[q] > 0.02) {
          done[q] = 1;
          Q.push(q);
        }
      }
    }
    low.push({ b, y: T[b], deep: F[b] - T[b], Q });
  }
  for (const v of low.sort((p, q) => p.y - q.y || p.b - q.b)) {
    const way = [v.b];
    let c = v.b,
      end = NaN;
    while (back[c] >= 0) {
      c = back[c];
      way.push(c);
      const y = W[c] ? (L ? L[c] : 0) + 0.4 : T[c];
      if (W[c] || back[c] < 0 || y < v.y - 0.3) {
        end = y;
        break;
      }
    }
    if (!dig || v.deep < 2.5 || !(end < v.y - 0.2) || way.length > 150) {
      for (const k of v.Q) if (!W[k] && T[k] < F[k]) T[k] = F[k];
      filled++;
      continue;
    }
    const m = way.length - 1,
      R = 14;
    cut++; // the bottom keeps its height, the way falls evenly to the end
    way.forEach((k, s) => {
      const y = v.y + ((end - v.y) * s) / m;
      for (let j = -R; j <= R; j++)
        for (let i = -R; i <= R; i++) {
          const q = k + j * n + i,
            d = Math.hypot(i, j) * RES;
          if (q < 0 || q >= N || W[q] || d > R * RES) continue;
          const t = y + Math.max(0, d - 8) * 0.58;
          if (t < T[q]) T[q] = t;
        }
    });
  }
  return { filled, cut };
}
