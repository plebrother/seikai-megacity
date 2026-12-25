// Drainage network of the terraces: water is routed over the 40 m surface from the rivers and the lowland upwards; where enough of it gathers, a valley has cut in.
// Gives the valley floors (centre line, floor height, half width) and the gravel fans where streams leave the ranges.
import { chaikin, resample, catmull } from '../../core/geo.js';
import { Noise, clamp, smooth } from '../../core/noise.js';
import { Heap, offsets } from './relief-erosion.mjs';
import { siteAt } from './relief-plan.mjs';

const X0 = -27000,
  n = 1351,
  RES = 40,
  cellOf = (x, z) => clamp(Math.round((z - X0) / RES), 0, n - 1) * n + clamp(Math.round((x - X0) / RES), 0, n - 1);
/** D: shared 40 m arrays (b40 composed heights, k40 kinds, m40 1 upland 2 river floor 3 city slope, z40 eroded ranges). Returns { segs, lines, fans, km }. */
export function drainage(D, plan, sites, seed) {
  const N = new Noise(seed + 9),
    T = n * n,
    S = new Float32Array(T),
    O = offsets(n),
    rcv = new Int32Array(T),
    order = new Int32Array(T),
    A = new Float32Array(T),
    seen = new Uint8Array(T),
    range = new Uint8Array(T);
  for (let k = 0; k < T; k++) {
    const i = k % n,
      x = X0 + i * RES,
      z = X0 + ((k - i) / n) * RES;
    range[k] = D.k40[k] === 2 && D.b40[k] > 0 ? 1 : 0;
    S[k] = range[k]
      ? D.z40[k]
      : D.b40[k] + (D.m40[k] ? N.fbm(x / 1500, z / 1500, 3) * 6 + N.fbm(x / 420, z / 420, 2) * 1.6 : 0);
  }
  for (const s of sites) {
    const R = Math.hypot(s.u1 - s.u0, s.v1 - s.v0) / 2 + 260;
    for (let z = s.z - R; z <= s.z + R; z += RES)
      for (let x = s.x - R; x <= s.x + R; x += RES) {
        const k = cellOf(x, z),
          d = siteAt(s, X0 + (k % n) * RES, X0 + Math.floor(k / n) * RES).d;
        if (!range[k] && D.m40[k] === 1) S[k] = Math.max(S[k], D.b40[k] + 9 * (1 - smooth(60, 260, d)));
      }
  } // valleys go around pads and parks
  const wish = new Map();
  for (const v of plan.VALLEYS)
    for (const p of resample(catmull(v.pts, 40), 30)) {
      const k = cellOf(p[0], p[1]);
      if (D.m40[k] === 1) {
        S[k] -= 13;
        wish.set(k, v.id);
      }
    }
  const base = (k) => !range[k] && D.m40[k] !== 1 && (D.m40[k] !== 3 || D.b40[k] < 7.5);
  const heads = plan.VALLEYS.map((v) => cellOf(...v.pts[v.pts.length - 1]));
  let S1 = S;
  for (let round = 0; round < 4; round++) {
    // every round deepens the lines found so far, so that neighbours join them
    const h = new Heap(1 << 18);
    seen.fill(0);
    let m = 0;
    A.fill(0);
    for (let k = 0; k < T; k++) {
      const i = k % n,
        j = (k - i) / n;
      if (i === 0 || j === 0 || i === n - 1 || j === n - 1) {
        seen[k] = 1;
        h.push(S1[k], k);
        rcv[k] = k;
      } else if (base(k)) {
        seen[k] = 1;
        rcv[k] = k;
        for (let o = 0; o < 8; o++)
          if (!base(k + O[o])) {
            h.push(S1[k], k);
            break;
          }
      }
    }
    const lev = S1.slice();
    while (h.n) {
      const k = h.pop();
      order[m++] = k;
      const i = k % n,
        j = (k - i) / n;
      if (i === 0 || j === 0 || i === n - 1 || j === n - 1) {
        for (let o = 0; o < 8; o++) {
          const q = k + O[o];
          if (q >= 0 && q < T && Math.abs((q % n) - i) < 2 && !seen[q]) {
            seen[q] = 1;
            rcv[q] = k;
            lev[q] = Math.max(lev[q], lev[k]);
            h.push(lev[q], q);
          }
        }
        continue;
      }
      for (let o = 0; o < 8; o++) {
        const q = k + O[o];
        if (seen[q]) continue;
        seen[q] = 1;
        rcv[q] = k;
        lev[q] = Math.max(lev[q], lev[k]);
        h.push(lev[q], q);
      }
    }
    for (let q = 0; q < m; q++) A[order[q]] = 1.6e-3;
    for (const k of heads) A[k] += 0.5;
    for (let q = m - 1; q >= 0; q--) {
      const k = order[q],
        r = rcv[k];
      if (r !== k) A[r] += A[k];
    } // km2
    if (round < 3) {
      S1 = S.slice();
      for (let k = 0; k < T; k++) if (!base(k) && !range[k]) S1[k] -= 3.2 * Math.log2(1 + A[k] / 0.12);
    } else D.order = order.subarray(0, m);
  }
  // gravel fans
  const fans = new Float32Array(new SharedArrayBuffer(T * 4));
  for (let k = 0; k < T; k++) {
    const r = rcv[k];
    if (!range[k] || range[r] || r === k || A[k] < 0.4 || D.b40[r] < 8 || D.k40[r] === 3) continue;
    const R = Math.min(1100, 260 + 270 * Math.sqrt(A[k])),
      H = (R * 0.04) / (1 + A[k] / 9),
      c = Math.ceil(R / RES),
      i = r % n,
      j = (r - i) / n;
    for (let v = -c; v <= c; v++)
      for (let u = -c; u <= c; u++) {
        const q = (j + v) * n + i + u,
          d = Math.hypot(u, v) * RES;
        if (q < 0 || q >= T || d >= R) continue;
        fans[q] = Math.max(fans[q], H * (1 - d / R) ** 1.4);
      }
  }
  // valley lines: from every mouth up the larger branch, side valleys afterwards
  const need = (k) => {
      const x = X0 + (k % n) * RES,
        z = X0 + Math.floor(k / n) * RES;
      return D.m40[k] === 3 ? 0.16 : 1.0 * (1 + 0.55 * N.s2(x / 2600, z / 2600));
    },
    chan = new Uint8Array(T);
  for (let k = 0; k < T; k++) if (!range[k] && !base(k) && rcv[k] !== k && (A[k] > need(k) || wish.has(k))) chan[k] = 1;
  const near = new Float32Array(T).fill(1e6);
  for (let k = 0; k < T; k++) if (range[k]) near[k] = 0;
  for (let k = n + 1; k < T; k++)
    near[k] = Math.min(near[k], near[k - 1] + RES, near[k - n] + RES, near[k - n - 1] + 57);
  for (let k = T - n - 2; k >= 0; k--)
    near[k] = Math.min(near[k], near[k + 1] + RES, near[k + n] + RES, near[k + n + 1] + 57);
  const kids = new Map(),
    starts = [];
  for (let k = 0; k < T; k++)
    if (chan[k]) {
      if (chan[rcv[k]]) {
        const a = kids.get(rcv[k]);
        if (a) a.push(k);
        else kids.set(rcv[k], [k]);
      } else starts.push([k, -1]);
    }
  starts.sort((a, b) => A[b[0]] - A[a[0]] || a[0] - b[0]);
  const floor = new Float32Array(T).fill(NaN),
    lines = [],
    segs = [],
    edge = (k) => {
      const i = k % n;
      return i < 73 || i > n - 74 || k < 73 * n || k > T - 73 * n;
    };
  while (starts.length) {
    const [k0, from] = starts.shift(),
      cells = [];
    let k = k0;
    for (;;) {
      cells.push(k);
      const c = kids.get(k);
      if (!c) break;
      c.sort((a, b) => wish.has(b) - wish.has(a) || A[b] - A[a] || a - b);
      for (const s of c.slice(1)) starts.push([s, k]);
      k = c[0];
    }
    if (cells.length * RES < 320 && !cells.some((c) => wish.has(c))) continue;
    const r = rcv[k0],
      pts = [],
      city = D.m40[k0] === 3;
    let f = from >= 0 && floor[from] === floor[from] ? floor[from] : D.b40[r] + (D.m40[r] === 2 ? 0 : 0.25),
      last = from >= 0 ? from : r;
    const P = (c, w) => [X0 + (c % n) * RES, X0 + Math.floor(c / n) * RES, f, w];
    if (from < 0) {
      const r2 = rcv[r];
      pts.push(P(r2 !== r ? r2 : r, 60));
    }
    pts.push(P(last, 60));
    for (const c of cells) {
      const d = (Math.abs(c - last) === 1 || Math.abs(c - last) === n ? 1 : 1.414) * RES,
        a = A[c],
        deep =
          clamp(5 + 3.5 * Math.log2(Math.max(1, a / 0.3)), 4.5, 21) *
          (city ? 0.7 : 1) *
          (0.2 + 0.8 * smooth(150, 2600, near[c])),
        top = D.b40[c] + fans[c];
      f = clamp(top - deep, f + 0.0012 * d, f + (city ? 0.16 : 0.019) * d);
      floor[c] = f;
      pts.push(P(c, clamp(34 + 23 * Math.log2(1 + a / 0.3), 40, 150) * (city ? 0.3 : 1)));
      last = c;
    }
    const l = resample(chaikin(resample(pts, 95), 2), 55);
    lines.push(l);
    let hidden = 0;
    for (const c of cells) hidden += edge(c);
    if (hidden === cells.length) continue;
    const s = 0.4 * (0.75 + 0.5 * (((k0 * 2654435761) >>> 0) / 4294967296));
    for (let i = 1; i < l.length; i++)
      segs.push(
        l[i - 1][0],
        l[i - 1][1],
        l[i][0],
        l[i][1],
        l[i - 1][2],
        l[i][2],
        l[i - 1][3],
        l[i][3],
        s,
        lines.length,
      );
  }
  let km = 0;
  for (const l of lines)
    for (let i = 1; i < l.length; i++)
      if (Math.abs(l[i][0]) < 24000 && Math.abs(l[i][1]) < 24000)
        km += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]) / 1000;
  return { segs: new Float64Array(segs), lines, fans, km };
}
