// Far boxes of houses and other small buildings, fitted to what their own mesh of lod 2 shows (outline with the eaves, mean height, mean colour of roof and walls), so that nothing jumps at 4.2 km.
// Same purpose as farfit.js, made for the 2.4 million small lots of the city: a map of 20 x 20 cells, no allocation per triangle, few candidates; about 0.3 ms per lot and only in the generator.
//   archetypes.forEach(fitHouse)      a.look keeps the plain record of the design (a colour test between neighbours needs no fitting)
import { MeshBuilder } from '../../core/meshbuilder.js';
import { Rng } from '../../core/rng.js';
import { DayColors, farWall, toSrgb } from '../materials/meancolor.js';
import { LODFIT } from './lodfit.js';
import { keepFar } from '../../core/farpack.js';
const N = 20,
  NN = N * N,
  MAXT = 2048,
  mb = new MeshBuilder(4096),
  P = new Float32Array(MAXT * 9),
  NO = new Float32Array(MAXT * 3),
  C = new Float32Array(MAXT * 3),
  Z = new Float32Array(NN),
  I = new Int16Array(NN),
  H = new Float32Array(NN),
  G = new Float32Array(NN),
  S = new Float32Array(NN),
  OWN = new Int8Array(NN),
  cu = new Float32Array(N),
  cv = new Float32Array(N),
  lo = [0, 0, 0],
  hi = [0, 0, 0];
const SKIP = new Set([23, 26, 27]),
  AX = [
    [0, 2, 1, 1],
    [0, 1, 2, 1],
    [0, 1, 2, -1],
    [2, 1, 0, 1],
    [2, 1, 0, -1],
  ]; // leaves and nets; top, front, back, right, left: axes u, v, depth, sign of the depth
const byte = (v) => Math.round(Math.max(0, Math.min(1, toSrgb(v))) * 255),
  hex = (r, g, b) => (byte(r) << 16) | (byte(g) << 8) | byte(b);
let nt = 0;
const memo = new DayColors();
/** Triangles of the mesh into P (corners), NO (normals), C (colours by day); bounds into lo, hi. */
function read() {
  nt = 0;
  lo[0] = lo[2] = 1e9;
  lo[1] = 0;
  hi[0] = hi[1] = hi[2] = -1e9;
  const p = mb.pos,
    ix = mb.idx,
    M = mb.mat4,
    K = mb.col;
  for (let i = 0; i < mb.ni && nt < MAXT; i += 3) {
    const m = ix[i] * 4;
    if (SKIP.has(M[m])) continue;
    const o = nt * 9;
    for (let j = 0; j < 3; j++) {
      const v = ix[i + j] * 3;
      for (let e = 0; e < 3; e++) P[o + j * 3 + e] = p[v + e];
    }
    const x1 = P[o + 3] - P[o],
      y1 = P[o + 4] - P[o + 1],
      z1 = P[o + 5] - P[o + 2],
      x2 = P[o + 6] - P[o],
      y2 = P[o + 7] - P[o + 1],
      z2 = P[o + 8] - P[o + 2],
      nx = y1 * z2 - z1 * y2,
      ny = z1 * x2 - x1 * z2,
      nz = x1 * y2 - y1 * x2,
      l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (l < 1e-6) continue;
    NO[nt * 3] = nx / l;
    NO[nt * 3 + 1] = ny / l;
    NO[nt * 3 + 2] = nz / l;
    for (let j = 0; j < 9; j += 3)
      for (let e = 0; e < 3; e++) {
        const q = P[o + j + e];
        if (e !== 1 && q < lo[e]) lo[e] = q;
        if (q > hi[e]) hi[e] = q;
      }
    const c = memo.get(M, K, m);
    C[nt * 3] = c[0];
    C[nt * 3 + 1] = c[1];
    C[nt * 3 + 2] = c[2];
    nt++;
  }
}
/** Draws the triangles along one axis into Z (depth) and I (triangle); returns the area of a cell. */
function view([au, av, aw, sg]) {
  Z.fill(-1e9);
  I.fill(-1);
  const ou = lo[au],
    ov = lo[av],
    su = (hi[au] - ou) / N,
    sv = (hi[av] - ov) / N;
  for (let t = 0; t < nt; t++) {
    if (NO[t * 3 + aw] * sg < 0.02) continue;
    const o = t * 9,
      U0 = (P[o + au] - ou) / su - 0.5,
      U1 = (P[o + 3 + au] - ou) / su - 0.5,
      U2 = (P[o + 6 + au] - ou) / su - 0.5,
      V0 = (P[o + av] - ov) / sv - 0.5,
      V1 = (P[o + 3 + av] - ov) / sv - 0.5,
      V2 = (P[o + 6 + av] - ov) / sv - 0.5,
      den = (U1 - U0) * (V2 - V0) - (U2 - U0) * (V1 - V0);
    if (Math.abs(den) < 1e-9) continue;
    const k = 1 / den,
      D0 = P[o + aw] * sg,
      D1 = P[o + 3 + aw] * sg - D0,
      D2 = P[o + 6 + aw] * sg - D0,
      u0 = Math.max(0, Math.ceil(Math.min(U0, U1, U2))),
      u1 = Math.min(N - 1, Math.floor(Math.max(U0, U1, U2))),
      v0 = Math.max(0, Math.ceil(Math.min(V0, V1, V2))),
      v1 = Math.min(N - 1, Math.floor(Math.max(V0, V1, V2))),
      fu = (V2 - V0) * k,
      fv = -(U2 - U0) * k,
      gu = -(V1 - V0) * k,
      gv = (U1 - U0) * k;
    for (let v = v0; v <= v1; v++)
      for (let u = u0; u <= u1; u++) {
        const f = (u - U0) * fu + (v - V0) * fv,
          g = (u - U0) * gu + (v - V0) * gv;
        if (f < -1e-6 || g < -1e-6 || f + g > 1.000001) continue;
        const d = D0 + f * D1 + g * D2,
          j = v * N + u;
        if (d > Z[j]) {
          Z[j] = d;
          I[j] = t;
        }
      }
  }
  return su * sv;
}
/** First and last row of a count that is filled to the share s of the fullest one. */
function ends(c, s) {
  let m = 0;
  for (let i = 0; i < N; i++) if (c[i] > m) m = c[i];
  m *= s;
  let a = 0,
    z = N - 1;
  while (a < z && c[a] < m) a++;
  while (z > a && c[z] < m) z--;
  return [a, z + 1];
}
/** Outline [u0, u1, v0, v1], height of the top 3 %, mean height and number of cells of a height map. */
function shape(A) {
  cu.fill(0);
  cv.fill(0);
  let n = 0,
    s = 0;
  for (let j = 0; j < NN; j++)
    if (A[j] > 0) {
      S[n++] = A[j];
      s += A[j];
      cu[j % N]++;
      cv[(j / N) | 0]++;
    }
  if (!n) return null;
  S.subarray(0, n).sort();
  return {
    e: [...ends(cu, 0.25), ...ends(cv, 0.25)],
    top: S[n - 1 - Math.floor(n * 0.03)],
    low: S[Math.floor(n * 0.03)],
    mean: s / n,
    n,
  };
}
/** Cells [u0, u1, v0, v1] whose middle lies in a box. */
const range = (q) => [
  Math.max(0, Math.ceil(q[0] - 0.5)),
  Math.min(N, Math.ceil(q[1] - 0.5)),
  Math.max(0, Math.ceil(q[2] - 0.5)),
  Math.min(N, Math.ceil(q[3] - 0.5)),
];
/** Outlines of the separate bodies of the height map (cells that touch), the largest volume first. */
const SEEN = new Uint8Array(NN),
  STK = new Int16Array(NN * 4);
function bodies() {
  SEEN.fill(0);
  const L = [];
  for (let i = 0; i < NN; i++) {
    if (SEEN[i] || !(H[i] > 0)) continue;
    let n = 1,
      a = N,
      c = 0,
      d = N,
      e = 0,
      v = 0;
    STK[0] = i;
    SEEN[i] = 1;
    while (n) {
      const j = STK[--n],
        u = j % N,
        w = (j / N) | 0;
      v += H[j];
      if (u < a) a = u;
      if (u + 1 > c) c = u + 1;
      if (w < d) d = w;
      if (w + 1 > e) e = w + 1;
      if (u && !SEEN[j - 1] && H[j - 1] > 0) {
        SEEN[j - 1] = 1;
        STK[n++] = j - 1;
      }
      if (u < N - 1 && !SEEN[j + 1] && H[j + 1] > 0) {
        SEEN[j + 1] = 1;
        STK[n++] = j + 1;
      }
      if (w && !SEEN[j - N] && H[j - N] > 0) {
        SEEN[j - N] = 1;
        STK[n++] = j - N;
      }
      if (w < N - 1 && !SEEN[j + N] && H[j + N] > 0) {
        SEEN[j + N] = 1;
        STK[n++] = j + N;
      }
    }
    L.push([a, c, d, e, v]);
  }
  return L.sort((p, q) => q[4] - p[4]);
}
/** Cells of a rectangle that hold nothing. */
const waste = ([a, c, d, e]) => {
  let n = 0;
  for (let v = d; v < e; v++) for (let u = a; u < c; u++) if (!(H[v * N + u] > 0)) n++;
  return n;
};
/** Outline of what stands in a rectangle, or null. */
function hull(a, c, d, e) {
  let x0 = N,
    x1 = 0,
    z0 = N,
    z1 = 0;
  for (let v = d; v < e; v++)
    for (let u = a; u < c; u++)
      if (H[v * N + u] > 0) {
        if (u < x0) x0 = u;
        if (u >= x1) x1 = u + 1;
        if (v < z0) z0 = v;
        if (v >= z1) z1 = v + 1;
      }
  return x1 ? [x0, x1, z0, z1] : null;
}
/** Wings at right angles (L, U and T plans of one height): the straight cut that leaves the least empty ground in the two outlines. */
function split([a, c, d, e]) {
  let best = null,
    m = 1e9;
  for (let ax = 0; ax < 2; ax++)
    for (let k = (ax ? d : a) + 2; k < (ax ? e : c) - 1; k++) {
      const p = ax ? hull(a, c, d, k) : hull(a, k, d, e),
        q = ax ? hull(a, c, k, e) : hull(k, c, d, e);
      if (!p || !q) continue;
      const n = (p[1] - p[0]) * (p[3] - p[2]) + (q[1] - q[0]) * (q[3] - q[2]);
      if (n < m) {
        m = n;
        best = [p, q];
      }
    }
  return best;
}
/** Up to three boxes: those of the design with the heights and edges of the mesh, one box, or one or two steps cut out of the height map; the smallest jump wins.
 *  A further box costs `more`: a step in the roof of a small low house is less than a pixel at 4 km, and the city has 2.4 million of them. */
function boxes(s, f, b, su, sv, cap = 1e9) {
  // cap: limit of the penalty for one edge; a gate at the street is no reason to fill a whole precinct
  const E = s.e,
    cell = su * sv,
    lx = Math.max(0.6, 0.04 * (E[1] - E[0]) * su),
    lz = Math.max(0.6, 0.04 * (E[3] - E[2]) * sv),
    lt = Math.max(0.6, 0.04 * s.top),
    lm = Math.max(0.6, 0.04 * s.mean),
    over = (d, l) => Math.min(cap, Math.max(0, Math.abs(d) / l - 0.6)),
    more =
      0.12 + 0.45 * Math.max(0, Math.min(1, (14 - s.top) / 6)) * Math.max(0, Math.min(1, (300 - s.n * cell) / 120));
  let best = null,
    bs = 1e9;
  const test = (R) => {
    // R: lowest box first; a cell belongs to the last box that holds it
    OWN.fill(-1);
    const g = R.map(range);
    g.forEach(([a, c, d, e], k) => {
      for (let v = d; v < e; v++) for (let u = a; u < c; u++) OWN[v * N + u] = k;
    });
    const sum = [0, 0, 0],
      num = [0, 0, 0];
    for (let j = 0; j < NN; j++)
      if (OWN[j] >= 0 && H[j] > 0) {
        sum[OWN[j]] += H[j];
        num[OWN[j]]++;
      }
    let L = [];
    R.forEach((q, k) => {
      if (num[k]) L.push({ q, g: g[k], h: sum[k] / num[k] });
    });
    if (!L.length) return;
    if (L.length > 1 && b.h < 32)
      L = keepFar(
        L.map(({ q, h }) => (q[1] - q[0]) * (q[3] - q[2]) * cell * h),
        L.map(({ q }) => Math.max((q[1] - q[0]) * su, (q[3] - q[2]) * sv)),
      ).map((k) => L[k]);
    G.fill(0);
    for (const {
      g: [a, c, d, e],
      h,
    } of L)
      for (let v = d; v < e; v++) for (let u = a; u < c; u++) if (h > G[v * N + u]) G[v * N + u] = h;
    let err = 0;
    for (let j = 0; j < NN; j++) err += Math.abs(G[j] - H[j]);
    const t = shape(G);
    if (!t) return;
    const r =
      over((t.e[0] - E[0]) * su, lx) +
      over((t.e[1] - E[1]) * su, lx) +
      over((t.e[2] - E[2]) * sv, lz) +
      over((t.e[3] - E[3]) * sv, lz) +
      0.5 * over(t.top - s.top, lt) +
      over(t.mean - s.mean, lm) +
      (2 * err) / (s.mean * s.n) +
      more * (L.length - 1);
    if (r < bs) {
      bs = r;
      best = L;
    }
  };
  test([E]);
  let W = null;
  if (bs > 0.35 && (W = bodies()).length > 1 && cap > 1.5) {
    cap = 1.5;
    best = null;
    bs = 1e9;
    test([E]);
  }
  if (bs > 0.12) {
    const D = (f.boxes || [])
      .slice(0, 3)
      .map(([x, z, w, d, , y1]) => [
        (x - w / 2 - lo[0]) / su,
        (x + w / 2 - lo[0]) / su,
        (z - d / 2 - lo[2]) / sv,
        (z + d / 2 - lo[2]) / sv,
        y1,
      ])
      .sort((p, q) => p[4] - q[4]);
    if (D.length > 1) {
      const m = [0, 1, 2, 3].map((k) => (k & 1 ? Math.max : Math.min)(...D.map((q) => q[k])));
      test(D.map((q) => q.map((v, k) => (k < 4 && Math.abs(v - m[k]) < 0.5 ? E[k] : v))));
    }
    const rect = (t, W) => {
      cu.fill(0);
      cv.fill(0);
      let n = 0;
      const [a, c, d, e] = range(W);
      for (let v = d; v < e; v++)
        for (let u = a; u < c; u++)
          if (H[v * N + u] > t) {
            cu[u]++;
            cv[v]++;
            n++;
          }
      return n ? [...ends(cu, 0.4), ...ends(cv, 0.4)] : null;
    };
    shape(H);
    const lv = [];
    for (let k = 1; k < 7; k++) {
      const v = S[Math.floor((s.n * k) / 7)];
      if (!lv.length || v - lv[lv.length - 1] > 0.6) lv.push(v);
    }
    const cuts = lv.slice(1).map((v, k) => (v + lv[k]) / 2);
    let bi = -1;
    const step = (i) => {
      const U = rect(cuts[i], E);
      if (U) {
        const was = bs;
        test([E, U]);
        if (bs < was) bi = i;
      }
    };
    for (let i = 0; i < cuts.length; i++) step(i);
    if (bs > 0.35 && cuts.length > 1)
      for (let i = 0; i < cuts.length - 1; i++) {
        const U = rect(cuts[i], E);
        for (let j = i + 1; U && j < cuts.length; j++) {
          const V = rect(cuts[j], U);
          if (V) test([E, U, V]);
        }
      }
    if (bs > 0.35) {
      if (W?.length > 1) {
        test(W.slice(0, 2));
        test(W.slice(0, 3));
      }
      if (bs > 0.35) {
        const C = split([0, N, 0, N]);
        if (C) {
          test(C);
          const k = waste(C[0]) > waste(C[1]) ? 0 : 1,
            D = split(C[k]);
          if (D) test([...D, C[1 - k]]);
        }
      }
    }
    void bi;
  } // several halls or slabs with a yard between them
  // exact edges: the vertices of the mesh within three quarters of a cell are the true edge
  const snap = (v, k, u) => {
    const w = lo[k] + v * u;
    let r = w,
      d = u * 0.75;
    for (let i = 0; i < nt * 9; i += 3) {
      const e = Math.abs(P[i + k] - w);
      if (e < d) {
        d = e;
        r = P[i + k];
      }
    }
    return r;
  };
  return (
    best &&
    best.map(({ q, h }) => {
      const a = snap(q[0], 0, su),
        c = snap(q[1], 0, su),
        e = snap(q[2], 2, sv),
        g = snap(q[3], 2, sv);
      return [(a + c) / 2, (e + g) / 2, Math.max(0.5, c - a), Math.max(0.5, g - e), 0, h];
    })
  );
}
/** Colours of lod 1 and 2 follow the level before them: the measured table (tools/lodfit.mjs) is laid over the vertices that a.build has drawn. Lamps, signs, water, leaves and nets keep theirs. */
const KEEP = new Set([19, 20, 21, 22, 23, 25, 26, 27, 32, 33, 35]);
function fitColours(a) {
  const build = a.build;
  a.build = function (b, m, lod, rng) {
    const T = lod && LODFIT[a.id],
      w = T && T[lod * 2 - 2],
      r = T && T[lod * 2 - 1],
      fr = T && T[3 + lod];
    if (!w && !r && !fr) return build.call(this, b, m, lod, rng);
    const zx = m.m[2] * 0.75,
      zy = m.m[6] * 0.75,
      zz = m.m[10] * 0.75,
      n0 = m.nv,
      y0 = m.m[7] + 1.2,
      res = build.call(this, b, m, lod, rng);
    for (let v = n0; v < m.nv; v++) {
      const y = m.nor[v * 4 + 1],
        f = y > 60 ? r : y > -60 ? (fr && m.nor[v * 4] * zx + y * zy + m.nor[v * 4 + 2] * zz > 71 ? fr : w) : 0;
      if (!f || KEEP.has(m.mat4[v * 4]) || (f === r && m.pos[v * 3 + 1] < y0)) continue;
      for (let k = 0; k < 3; k++)
        m.col[v * 4 + k] = Math.max(0, Math.min(255, (m.col[v * 4 + k] * f[0]) / 100 + f[k + 1]));
    }
    return res;
  };
}
export function fitHouse(a) {
  fitColours(a);
  const far = a.far;
  a.look = far;
  a.far = function (b, rng) {
    const f = far.call(this, b, rng);
    if (!f) return f;
    const sd = b.seed >>> 0;
    mb.reset();
    mb.stack.length = 0;
    mb.use(0xffffff, 0).setSeed(sd & 255);
    a.build({ ...b, floorH: a.floorH, seed: sd }, mb, 2, new Rng(sd));
    read();
    if (!nt) return f;
    const X = b.w / 2 + 0.5,
      D = b.d / 2 + 0.5;
    lo[0] = Math.max(lo[0], -X);
    hi[0] = Math.min(hi[0], X);
    lo[2] = Math.max(lo[2], -D);
    hi[2] = Math.min(hi[2], D);
    if (!(hi[0] - lo[0] > 0.5 && hi[2] - lo[2] > 0.5)) return f;
    hi[1] = Math.max(hi[1], 0.6); // a bare lawn keeps its own colour too
    const ca = view(AX[0]),
      su = (hi[0] - lo[0]) / N,
      sv = (hi[2] - lo[2]) / N,
      eu = Math.max(1, Math.round(0.4 / su)),
      ev = Math.max(1, Math.round(0.4 / sv)) * N,
      out = { ...f };
    S.set(Z);
    S.sort();
    const top = Math.max(0, S[NN - 1 - Math.min(NN - 1, Math.floor(1.2 / ca))]),
      hc = top > 3.6 ? 2.6 : top * 0.6,
      hb = Math.max(hc, 2.6);
    let r0 = 0,
      r1 = 0,
      r2 = 0,
      rn = 0,
      g0 = 0,
      g1 = 0,
      g2 = 0,
      gn = 0,
      body = 0;
    H.fill(0);
    for (let j = 0; j < NN; j++) {
      const t = I[j] * 3;
      if (t < 0) continue;
      g0 += C[t];
      g1 += C[t + 1];
      g2 += C[t + 2];
      gn++;
      if (Z[j] <= hc) continue;
      H[j] = Z[j];
      r0 += C[t];
      r1 += C[t + 1];
      r2 += C[t + 2];
      rn++;
      const u = j % N;
      if (
        u >= eu &&
        u < N - eu &&
        j >= ev &&
        j < NN - ev &&
        Z[j] > hb &&
        Z[j - eu] > hb &&
        Z[j + eu] > hb &&
        Z[j - ev] > hb &&
        Z[j + ev] > hb
      )
        body += ca;
    }
    const open = body <= Math.max(9, 0.08 * b.w * b.d),
      hall = open && rn > 0 && (f.boxes?.[0]?.[5] ?? 0) > 2.6;
    /* a hall in a wide yard keeps the look of its own roof and walls */ if (open)
      out.boxes = (f.boxes || []).slice(0, 1);
    if (open && !hall) {
      if (gn) out.roof = hex(g0 / gn, g1 / gn, g2 / gn);
      return out;
    } // open lot: a slab in the mean colour of the ground
    if (rn) out.roof = hex(r0 / rn, r1 / rn, r2 / rn);
    const s = open && !hall ? null : shape(H);
    if (s) out.boxes = boxes(s, f, b, su, sv, open ? 2.5 : undefined) || out.boxes;
    // walls: from the four sides, above fences and cars
    const w = [0, 0, 0];
    let wa = 0;
    for (let e = 1; e < 5; e++) {
      const A = view(AX[e]),
        dy = (hi[1] - lo[1]) / N,
        ax = AX[e][2];
      for (let j = Math.max(0, Math.ceil(hc / dy - 0.5)) * N; j < NN; j++) {
        const t = I[j] * 3;
        if (t < 0 || Math.abs(NO[t + ax]) < 0.75) continue;
        wa += A;
        w[0] += C[t] * A;
        w[1] += C[t + 1] * A;
        w[2] += C[t + 2] * A;
      }
    }
    if (wa > 2)
      for (const fac of [f.fac ?? 0, 0]) {
        const g = farWall(fac, 0),
          q = farWall(fac, 0xffffff),
          r = w.map((v, k) => (v / wa - g[k]) / Math.max(0.05, q[k] - g[k]));
        if (fac && r.some((v) => v < -0.02 || v > 1.1)) continue;
        out.fac = fac;
        out.color = hex(r[0], r[1], r[2]);
        break;
      }
    return out;
  };
  return a;
}
