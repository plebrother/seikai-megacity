// Fits the far boxes of an archetype to what its own mesh of lod 2 shows, so that nothing jumps at 4.2 km: outline and heights of the boxes, mean colour of roof and walls.
// fitFar(a) wraps a.far; the boxes of the design stay one of the candidates. Costs one build of lod 2 (up to 60 triangles) per lot, only in the generator.
import { MeshBuilder } from '../../core/meshbuilder.js';
import { Rng } from '../../core/rng.js';
import { DayColors, farWall, toSrgb } from '../materials/meancolor.js';
import { LODFIT } from './lodfit.js';
import { keepFar } from '../../core/farpack.js';
// Houses and small shops (nine lots of ten) are measured on 16 x 16 cells with fewer steps: a tenth of the time, the same boxes within the width of a cell.
const raster = (n) => ({
    N: n,
    SB: new Float32Array(n * n),
    Z: new Float32Array(n * n),
    I: new Int32Array(n * n),
    Q: new Float32Array(n * n),
    G: new Float32Array(n * n),
    cu: new Float32Array(n),
    cv: new Float32Array(n),
  }),
  FINE = raster(32),
  SMALL = raster(16);
let { N, SB, Z, I, Q, G, cu, cv } = FINE;
const mb = new MeshBuilder(4096),
  SKIP = new Set([23, 26, 27]); // leaves, nets
const AX = [
  [0, 2, 1, 1],
  [0, 1, 2, 1],
  [0, 1, 2, -1],
  [2, 1, 0, 1],
  [2, 1, 0, -1],
]; // top, front, back, right, left: axes u, v, depth, sign of the depth
/** Draws the mesh along one axis into Z (depth) and I (triangle). */
function view(T, [au, av, aw, sg], lo, hi) {
  Z.fill(-1e9);
  I.fill(-1);
  const su = (hi[au] - lo[au]) / N,
    sv = (hi[av] - lo[av]) / N,
    p = mb.pos,
    ix = mb.idx;
  for (const t of T) {
    if (t.n[aw] * sg < 0.02) continue;
    const a = ix[t.i] * 3,
      b = ix[t.i + 1] * 3,
      c = ix[t.i + 2] * 3,
      U0 = (p[a + au] - lo[au]) / su - 0.5,
      U1 = (p[b + au] - lo[au]) / su - 0.5,
      U2 = (p[c + au] - lo[au]) / su - 0.5,
      V0 = (p[a + av] - lo[av]) / sv - 0.5,
      V1 = (p[b + av] - lo[av]) / sv - 0.5,
      V2 = (p[c + av] - lo[av]) / sv - 0.5,
      den = (U1 - U0) * (V2 - V0) - (U2 - U0) * (V1 - V0);
    if (Math.abs(den) < 1e-9) continue;
    const k = 1 / den,
      D0 = p[a + aw] * sg,
      D1 = p[b + aw] * sg - D0,
      D2 = p[c + aw] * sg - D0,
      u0 = Math.max(0, Math.ceil(Math.min(U0, U1, U2))),
      u1 = Math.min(N - 1, Math.floor(Math.max(U0, U1, U2))),
      v0 = Math.max(0, Math.ceil(Math.min(V0, V1, V2))),
      v1 = Math.min(N - 1, Math.floor(Math.max(V0, V1, V2)));
    for (let v = v0; v <= v1; v++)
      for (let u = u0; u <= u1; u++) {
        const f = ((u - U0) * (V2 - V0) - (U2 - U0) * (v - V0)) * k,
          g = ((U1 - U0) * (v - V0) - (u - U0) * (V1 - V0)) * k;
        if (f < -1e-6 || g < -1e-6 || f + g > 1.000001) continue;
        const d = D0 + f * D1 + g * D2,
          j = v * N + u;
        if (d > Z[j]) {
          Z[j] = d;
          I[j] = t.k;
        }
      }
  }
  return su * sv;
}
/** Outline (first and last row that is filled to a quarter of the fullest one), height of the top 3 % and mean height of a height map. */
function shape(H) {
  cu.fill(0);
  cv.fill(0);
  let n = 0,
    s = 0;
  for (let j = 0; j < N * N; j++)
    if (H[j] > 0) {
      SB[n++] = H[j];
      s += H[j];
      cu[j % N]++;
      cv[(j / N) | 0]++;
    }
  if (!n) return null;
  const ex = (c) => {
    const m = Math.max(...c) * 0.25;
    let a = 0,
      z = N - 1;
    while (a < z && c[a] < m) a++;
    while (z > a && c[z] < m) z--;
    return [a, z + 1];
  };
  SB.subarray(0, n).sort();
  return { x: ex(cu), z: ex(cv), top: SB[n - 1 - Math.min(n - 1, Math.floor(n * 0.03))], mean: s / n, n };
}
/** Colours of lod 1 and 2 follow the level before them: the measured table is laid over the vertices that a.build has drawn. Lamps, signs, water, leaves and nets keep theirs. */
const KEEP = new Set([19, 20, 21, 22, 23, 25, 26, 27, 32, 33, 35]);
function fitColours(a) {
  const build = a.build;
  a.build = function (b, mb, lod, rng) {
    const T = lod && LODFIT[a.id],
      w = T && T[lod * 2 - 2],
      r = T && T[lod * 2 - 1];
    if (!w && !r) return build.call(this, b, mb, lod, rng);
    const n0 = mb.nv,
      y0 = mb.m[7] + 1.2,
      res = build.call(this, b, mb, lod, rng);
    for (let v = n0; v < mb.nv; v++) {
      const y = mb.nor[v * 4 + 1],
        f = y > 60 ? r : y > -60 ? w : 0;
      if (!f || KEEP.has(mb.mat4[v * 4]) || (f === r && mb.pos[v * 3 + 1] < y0)) continue;
      for (let k = 0; k < 3; k++)
        mb.col[v * 4 + k] = Math.max(0, Math.min(255, (mb.col[v * 4 + k] * f[0]) / 100 + f[k + 1]));
    }
    return res;
  };
}
export function fitFar(a) {
  fitColours(a);
  const far = a.far;
  a.far = function (b, rng) {
    const f = far.call(this, b, rng);
    if (!f) return f;
    ({ N, SB, Z, I, Q, G, cu, cv } = b.h < 14 && b.w * b.d < 500 ? SMALL : FINE);
    const sd = b.seed >>> 0;
    mb.reset();
    mb.stack.length = 0;
    mb.use(0xffffff, 0).setSeed(sd & 255);
    a.build({ ...b, floorH: a.floorH, seed: sd }, mb, 2, new Rng(sd));
    if (!mb.ni) return f;
    const T = [],
      lo = [1e9, 0, 1e9],
      hi = [-1e9, -1e9, -1e9],
      p = mb.pos,
      memo = new DayColors(),
      C = [];
    for (let i = 0; i < mb.ni; i += 3) {
      const A = mb.idx[i],
        B = mb.idx[i + 1],
        D = mb.idx[i + 2],
        m = A * 4;
      if (SKIP.has(mb.mat4[m])) continue;
      const x1 = p[B * 3] - p[A * 3],
        y1 = p[B * 3 + 1] - p[A * 3 + 1],
        z1 = p[B * 3 + 2] - p[A * 3 + 2],
        x2 = p[D * 3] - p[A * 3],
        y2 = p[D * 3 + 1] - p[A * 3 + 1],
        z2 = p[D * 3 + 2] - p[A * 3 + 2],
        n = [y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2],
        l = Math.hypot(...n);
      if (l < 1e-6) continue;
      if (Math.max(p[A * 3 + 1], p[B * 3 + 1], p[D * 3 + 1]) > 0.3)
        /* the slab of an open lot does not count */ for (const v of [A, B, D])
          for (const e of [0, 1, 2]) {
            const q = p[v * 3 + e];
            if (e !== 1 && q < lo[e]) lo[e] = q;
            if (q > hi[e]) hi[e] = q;
          }
      T.push({ i, k: T.length, n: n.map((v) => v / l) });
      C.push(memo.get(mb.mat4, mb.col, m));
    }
    const X = b.w / 2 + 0.5,
      D = b.d / 2 + 0.5;
    lo[0] = Math.max(lo[0], -X);
    hi[0] = Math.min(hi[0], X);
    lo[2] = Math.max(lo[2], -D);
    hi[2] = Math.min(hi[2], D);
    if (!(hi[0] - lo[0] > 0.5 && hi[2] - lo[2] > 0.5 && hi[1] > 0.5)) return f;
    // from above: roof colour and height map
    const ca = view(T, AX[0], lo, hi),
      su = (hi[0] - lo[0]) / N,
      sv = (hi[2] - lo[2]) / N,
      hs = (SB.set(Z), SB.sort()),
      top = Math.max(0, hs[N * N - 1 - Math.min(N * N - 1, Math.floor(1.2 / ca))]),
      hc = top > 3.6 ? 2.2 : top * 0.6,
      rc = [0, 0, 0];
    let rn = 0,
      gn = 0,
      body = 0;
    const gc = [0, 0, 0],
      eu = Math.max(1, Math.round(0.4 / su)),
      ev = Math.max(1, Math.round(0.4 / sv));
    Q.fill(0);
    for (let j = 0; j < N * N; j++)
      if (I[j] >= 0) {
        gn++;
        const c = C[I[j]],
          u = j % N,
          v = (j / N) | 0;
        for (let k = 0; k < 3; k++) gc[k] += c[k];
        if (
          u >= eu &&
          u < N - eu &&
          v >= ev &&
          v < N - ev &&
          Math.min(Z[j], Z[j - eu], Z[j + eu], Z[j - ev * N], Z[j + ev * N]) > Math.max(hc, 2.2)
        )
          body += ca;
      }
    for (let j = 0; j < N * N; j++)
      if (Z[j] > hc) {
        Q[j] = Z[j];
        rn++;
        const c = C[I[j]];
        for (let k = 0; k < 3; k++) rc[k] += c[k];
      }
    const out = { ...f };
    if (body <= Math.max(9, 0.08 * b.w * b.d) && !(f.boxes?.[0]?.[5] > 2.6)) {
      const c = gc.map((v) => Math.round(clamp01(toSrgb(v / Math.max(1, gn))) * 255));
      out.roof = (c[0] << 16) | (c[1] << 8) | c[2];
      out.boxes = (f.boxes || []).slice(0, 1);
      return out;
    }
    /* open lot: a slab in the mean colour of the ground */ if (rn) {
      const c = rc.map((v) => Math.round(clamp01(toSrgb(v / rn)) * 255));
      out.roof = (c[0] << 16) | (c[1] << 8) | c[2];
    }
    const S = shape(Q);
    if (S) {
      const s = boxes(Q, S, f, b, lo, su, sv);
      if (s) out.boxes = s;
    }
    // from the four sides: colour of the walls
    const wc = [0, 0, 0];
    let wa = 0;
    for (let e = 1; e < 5; e++) {
      const A = view(T, AX[e], lo, hi),
        dy = (hi[1] - lo[1]) / N;
      for (let j = 0; j < N * N; j++) {
        const t = I[j];
        if (t < 0 || (((j / N) | 0) + 0.5) * dy < hc || Math.abs(T[t].n[AX[e][2]]) < 0.75) continue;
        wa += A;
        for (let k = 0; k < 3; k++) wc[k] += C[t][k] * A;
      }
    }
    if (wa > 2) {
      const c = wc.map((v) => v / wa);
      for (const fac of [f.fac ?? 0, 0]) {
        const g = farWall(fac, 0),
          w = farWall(fac, 0xffffff),
          r = c.map((v, k) => (v - g[k]) / Math.max(0.05, w[k] - g[k]));
        if (fac && r.some((v) => v < -0.02 || v > 1.1)) continue;
        const h = r.map((v) => Math.round(clamp01(toSrgb(v)) * 255));
        out.fac = fac;
        out.color = (h[0] << 16) | (h[1] << 8) | h[2];
        break;
      }
    }
    return out;
  };
  return a;
}
const clamp01 = (v) => Math.max(0, Math.min(1, v));
/** Up to three boxes for the height map: those of the design with the heights and edges of the mesh, or steps cut out of the map; the smallest jump wins. */
function boxes(H, S, f, b, lo, su, sv) {
  const inR = (q, j) => {
      const x = (j % N) + 0.5,
        z = ((j / N) | 0) + 0.5;
      return x > q[0] && x < q[1] && z > q[2] && z < q[3];
    },
    E = [S.x[0], S.x[1], S.z[0], S.z[1]],
    keep = (L) =>
      L.length < 2 || b.h >= 32
        ? L
        : keepFar(
            L.map((q) => (q[1] - q[0]) * (q[3] - q[2]) * su * sv * q[4]),
            L.map((q) => Math.max((q[1] - q[0]) * su, (q[3] - q[2]) * sv)),
          ).map((k) => L[k]);
  /** heights from the cells a box owns (those no higher box covers) */
  const heights = (R) => {
    const own = new Int8Array(N * N).fill(-1);
    for (let k = R.length - 1; k >= 0; k--) for (let j = 0; j < N * N; j++) if (own[j] < 0 && inR(R[k], j)) own[j] = k;
    const s = R.map(() => 0),
      n = R.map(() => 0);
    for (let j = 0; j < N * N; j++)
      if (own[j] >= 0 && H[j] > 0) {
        s[own[j]] += H[j];
        n[own[j]]++;
      }
    return R.map((q, k) => [...q.slice(0, 4), n[k] ? s[k] / n[k] : 0]).filter((q) => q[4] > 0);
  };
  const lx = Math.max(0.6, 0.04 * (E[1] - E[0]) * su),
    lz = Math.max(0.6, 0.04 * (E[3] - E[2]) * sv),
    lt = Math.max(0.6, 0.04 * S.top),
    lm = Math.max(0.6, 0.04 * S.mean);
  let best = null,
    bs = 1e9;
  const test = (R) => {
    const L = keep(heights(R));
    if (!L.length) return;
    G.fill(0);
    for (const q of L) for (let j = 0; j < N * N; j++) if (q[4] > G[j] && inR(q, j)) G[j] = q[4];
    const g = shape(G);
    if (!g) return;
    let e = 0;
    for (let j = 0; j < N * N; j++) e += Math.abs(G[j] - H[j]);
    const o = (d, l) => Math.max(0, Math.abs(d) / l - 0.6),
      s =
        o((g.x[0] - E[0]) * su, lx) +
        o((g.x[1] - E[1]) * su, lx) +
        o((g.z[0] - E[2]) * sv, lz) +
        o((g.z[1] - E[3]) * sv, lz) +
        0.5 * o(g.top - S.top, lt) +
        o(g.mean - S.mean, lm) +
        (2 * e) / (S.mean * S.n) +
        0.12 * (L.length - 1);
    if (s < bs) {
      bs = s;
      best = L;
    }
  };
  const D = (f.boxes || [])
    .map(([x, z, w, d, , y1]) => [
      (x - w / 2 - lo[0]) / su,
      (x + w / 2 - lo[0]) / su,
      (z - d / 2 - lo[2]) / sv,
      (z + d / 2 - lo[2]) / sv,
      y1,
    ])
    .sort((p, q) => p[4] - q[4]);
  if (D.length) {
    test(D);
    const m = [
      Math.min(...D.map((q) => q[0])),
      Math.max(...D.map((q) => q[1])),
      Math.min(...D.map((q) => q[2])),
      Math.max(...D.map((q) => q[3])),
    ];
    test(D.map((q) => q.map((v, k) => (k < 4 && Math.abs(v - m[k]) < 0.5 ? E[k] : v))));
  }
  const rect = (t, W) => {
    cu.fill(0);
    cv.fill(0);
    let n = 0;
    for (let j = 0; j < N * N; j++)
      if (H[j] > t && inR(W, j)) {
        cu[j % N]++;
        cv[(j / N) | 0]++;
        n++;
      }
    if (!n) return null;
    const ex = (c) => {
      const m = Math.max(...c) * 0.4;
      let a = 0,
        z = N - 1;
      while (c[a] < m) a++;
      while (c[z] < m) z--;
      return [a, z + 1];
    };
    return [...ex(cu), ...ex(cv), 0];
  };
  const lv = [],
    sorted = Array.from(H)
      .filter((v) => v > 0)
      .sort((p, q) => p - q);
  const ns = N < 32 ? 5 : 9;
  for (let k = 1; k < ns; k++) {
    const v = sorted[Math.floor((sorted.length * k) / ns)];
    if (!lv.length || v - lv[lv.length - 1] > 0.6) lv.push(v);
  }
  const cuts = lv.slice(0, -1).map((v, k) => (v + lv[k + 1]) / 2);
  test([[...E, 0]]);
  cuts.forEach((t, i) => {
    const U = rect(t, E);
    if (!U) return;
    test([[...E, 0], U]);
    for (let j = i + 1; j < cuts.length; j += cuts.length > 4 ? 2 : 1) {
      const V = rect(cuts[j], U);
      if (V) test([[...E, 0], U, V]);
    }
  });
  // exact edges: the rows of the map are 1/32 of the plan wide, vertices of the mesh within three quarters of a row are the true edge
  return (
    best &&
    best.map(([x0, x1, z0, z1, h]) => {
      const s = (v, k, u, c) => {
          const w = lo[k] + v * u;
          let r = w,
            d = u * 0.75;
          for (const e of c)
            if (Math.abs(e - w) < d) {
              d = Math.abs(e - w);
              r = e;
            }
          return r;
        },
        a = s(x0, 0, su, VX()),
        c = s(x1, 0, su, VX()),
        e = s(z0, 2, sv, VZ()),
        g = s(z1, 2, sv, VZ());
      return [(a + c) / 2, (e + g) / 2, Math.max(0.5, c - a), Math.max(0.5, g - e), 0, h];
    })
  );
}
const VX = () => axis(0),
  VZ = () => axis(2);
let AN = -1,
  AC = {};
const axis = (k) => {
  if (AN !== mb.nv + mb.pos[0] + mb.pos[mb.nv * 3 - 1]) {
    AN = mb.nv + mb.pos[0] + mb.pos[mb.nv * 3 - 1];
    AC = {};
  }
  if (!AC[k]) {
    const s = new Set();
    for (let i = 0; i < mb.nv; i++) s.add(mb.pos[i * 3 + k]);
    AC[k] = [...s];
  }
  return AC[k];
};
