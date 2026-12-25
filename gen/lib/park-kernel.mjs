// Worker side of stage 76: plans one park and cuts the plan into cells of 250 m.
import { hash01, hashStr } from '../../core/rng.js';
import { inPoly, orient, lotCorners, offsetLine, bbox, signedArea, polyLen } from '../../core/geo.js';
import { HeightField } from '../../core/heightfield.js';
import { region } from '../../core/polybool.js';
import { bridge, earTin, openGround, groundAt } from '../../core/ground.js';
import { Raster } from './park-raster.mjs';
import { Plan, even } from './park-plan.mjs';
import { DESIGNS, styleOf } from './park-designs.mjs';
import { KINDS, KIND, PLANTS } from '../../src/layers/parks-kinds.js';
const r2 = (v) => Math.round(v * 100) / 100,
  C = 250;
let H = null,
  WM = null;
export function init(s) {
  H = new HeightField(s.height, s.n, 10);
  WM = s.water;
}

/** What stands around and inside the park. J: job of the stage (lists of things near the park). */
function board(J) {
  const p = J.park,
    poly = orient(p.poly || lotCorners(p.cx, p.cz, p.yaw, p.w, p.d)),
    b = bbox(poly),
    M = 96,
    R = new Raster(b.x0 - M, b.z0 - M, b.x1 + M, b.z1 + M),
    occ = new Uint8Array(R.n).fill(1),
    slope = new Float32Array(R.n),
    sea = new Uint8Array(R.n);
  R.poly(occ, poly, 0);
  for (let j = 0; j < R.nz; j++)
    for (let i = 0; i < R.nx; i++) {
      const k = j * R.nx + i,
        x = R.X(i),
        z = R.Z(j),
        s = Math.hypot(H.at(x + 5, z) - H.at(x - 5, z), H.at(x, z + 5) - H.at(x, z - 5)) / 10;
      slope[k] = s;
      if (s > 0.42) occ[k] = 8;
      const w = WM[Math.round((z + 24000) / 10) * 4801 + Math.round((x + 24000) / 10)];
      if (w) {
        occ[k] = 5;
        if (w === 1) sea[k] = 1;
      }
    }
  for (const l of J.lakes) {
    const t = new Uint8Array(R.n);
    R.poly(t, l.poly, 1, 2.6);
    for (const h of l.holes || []) {
      R.poly(t, h, 0);
      for (let i = 0; i < h.length; i++) R.seg(t, h[i], h[(i + 1) % h.length], 2.6, 1);
    }
    for (const c of l.causeways || [])
      R.poly(t, lotCorners(c.x, c.z, c.yaw, c.w - 1.5, c.len + 12), (k) => {
        t[k] = 0;
        if (occ[k] === 5 || occ[k] === 8) occ[k] = 1;
      });
    let isle = 0;
    for (let k = 0; k < R.n; k++)
      if (t[k]) {
        if (occ[k] === 0) isle++;
        occ[k] = 5;
      }
    J.wet = J.wet || isle > 300;
  }
  for (const q of J.rivers)
    for (let i = 1; i < q.length; i++)
      R.seg(occ, [q[i - 1][0], q[i - 1][1]], [q[i][0], q[i][1]], Math.max(q[i - 1][2], q[i][2]) / 2 + 3, 5);
  for (const r of J.blocks)
    R.poly(
      occ,
      r.q,
      (k) => {
        if (!r.holes.length || !r.holes.some((h) => inPoly(h, R.X(k % R.nx), R.Z((k / R.nx) | 0)))) occ[k] = 4;
      },
      0.5,
    );
  for (const l of J.lots) R.poly(occ, lotCorners(...l), 3, 1.4);
  for (const e of J.roads) {
    const v = e.v ? 9 : 2,
      r = e.r + (e.v ? 2 : 0.4);
    for (let i = 1; i < e.p.length; i++) R.seg(occ, e.p[i - 1], e.p[i], r, v);
  }
  for (const n of J.nodes) R.poly(occ, n, 2, 0.6);
  for (const q of J.rail) for (let i = 1; i < q.p.length; i++) R.seg(occ, q.p[i - 1], q.p[i], q.r, q.v ? 9 : 7);
  const pads = [];
  for (const l of J.pads) {
    const q = lotCorners(l.x, l.z, l.yaw, l.w, l.d);
    R.poly(occ, q, 6, 0.6);
    if (inPoly(poly, l.x, l.z)) pads.push(l);
  }
  for (const q of J.shut || [])
    R.poly(
      occ,
      q,
      (k) => {
        if (occ[k] < 2 || occ[k] === 8) occ[k] = 3;
      },
      0.7,
    );
  for (const q of J.foot || [])
    R.poly(occ, lotCorners(q.x, q.z, q.yaw, q.w, q.d), q.y - H.at(q.x, q.z) < 2.6 ? 2 : 9, 0.7); // stairs and columns of footbridges; free below the decks for grass only
  // small patches cut off from the rest belong to nobody
  const seen = new Int32Array(R.n),
    size = [0];
  for (let s = 0; s < R.n; s++) {
    if (seen[s] || occ[s] > 1) continue;
    const id = size.length;
    let n = 0,
      inn = 0;
    const st = [s];
    seen[s] = id;
    while (st.length) {
      const k = st.pop();
      n++;
      if (!occ[k]) inn++;
      const i = k % R.nx;
      for (const d of [i > 0 ? -1 : 0, i < R.nx - 1 ? 1 : 0, k >= R.nx ? -R.nx : 0, k < R.n - R.nx ? R.nx : 0])
        if (d && !seen[k + d] && occ[k + d] < 2) {
          seen[k + d] = id;
          st.push(k + d);
        }
    }
    size.push(inn);
  }
  // distance over free land from the park, for gates that lie a little outside
  const reach = new Float32Array(R.n).fill(1e9);
  let Q = [];
  for (let k = 0; k < R.n; k++)
    if (occ[k] === 0 && size[seen[k]] * 4 > 3000) {
      reach[k] = 0;
      Q.push(k);
    }
  while (Q.length) {
    const N = [];
    for (const k of Q) {
      const i = k % R.nx;
      for (const d of [i > 0 ? -1 : 0, i < R.nx - 1 ? 1 : 0, k >= R.nx ? -R.nx : 0, k < R.n - R.nx ? R.nx : 0])
        if (d && occ[k + d] === 1 && reach[k + d] > reach[k] + 2 && reach[k] < 90) {
          reach[k + d] = reach[k] + 2;
          N.push(k + d);
        }
    }
    Q = N;
  }
  // levelled ground of a block between the street and the park: the way crosses it as a strip of its own, straight on, at most 75 m, between the buildings
  const cand = [],
    BL = J.blocks.map((b) => ({ ...b, b: bbox(b.q) })),
    floor = (x, z) => {
      for (const b of BL)
        if (b.g && x > b.b.x0 - 1 && x < b.b.x1 + 1 && z > b.b.z0 - 1 && z < b.b.z1 + 1) {
          const h = groundAt((b.G ||= openGround({ x: b.g[0], z: b.g[1], p: b.g.slice(2) })), x, z);
          if (Number.isFinite(h)) return h;
        }
      return NaN;
    };
  function over(g) {
    /* the earth bridges of a moat lie up to 6 m below the land on both sides: there the way runs on a stone dam all the way across */ const W = 5.4,
      moat = J.lakes.some((l) =>
        (l.causeways || []).some((c) => {
          const dx = c.x - g.x,
            dz = c.z - g.z,
            s = dx * g.dx + dz * g.dz;
          return s > 0 && s < 90 && Math.abs(dx * g.dz - dz * g.dx) < c.w / 2 - 3.6;
        }),
      ),
      at = (s, u) => [g.x + g.dx * s + g.dz * u, g.z + g.dz * s - g.dx * u];
    let last = 0,
      s = 1.2;
    for (; s < 90; s += 1) {
      for (const u of [-3.4, -1.7, 0, 1.7, 3.4]) {
        const k = R.at(...at(s, u));
        if (k < 0 || (occ[k] > 1 && occ[k] !== 4 && occ[k] !== 8)) {
          if (Math.abs(u) > 2 && s > last + 2) continue;
          return;
        }
        if (occ[k] === 4) last = s;
      }
      if (last > 75) return;
      if (s - last > 13) break;
    }
    if (!last || s >= 90) return;
    let L = last + 1.4;
    while (L > 1.5 && !Number.isFinite(floor(...at(L, 0)))) L -= 0.2;
    if (L < 2) return;
    // height of the ground under the left edge, the middle and the right edge at every metre: the block as far as it goes, then the park
    const N = moat ? Math.ceil(L) + 134 : Math.min(90, Math.ceil(L) + 34),
      B = [];
    for (let i = 0; i <= N; i++) {
      const h = [-1e9, -1e9, -1e9];
      for (const e of [-0.9, -0.45, 0, 0.45, 0.9])
        for (const u of [-1, -0.5, 0, 0.5, 1]) {
          const q = at(Math.max(0.05, i + e), (u * W) / 2),
            v = floor(...q),
            y = Number.isFinite(v) ? v + 0.05 : i > 0 ? H.at(...q) + 0.09 : -1e9;
          for (const k of u < 0 ? [0, ...(u > -1 ? [1] : [])] : u > 0 ? [2, ...(u < 1 ? [1] : [])] : [1])
            h[k] = Math.max(h[k], y);
        }
      if (!i && h[1] < -1e8) h.fill(g.y + 0.02);
      const up = Math.max(0, h[1] - (h[0] + h[2]) / 2);
      B.push([h[0] + up, h[2] + up]);
    }
    if (Math.abs((B[0][0] + B[0][1]) / 2 - g.y - 0.05) > 0.34) return;
    const E = B.map((q) => q.slice()),
      M = moat ? 0.088 : 0.078;
    for (const k of [0, 1]) {
      for (let i = 1; i <= N; i++) E[i][k] = Math.max(E[i][k], E[i - 1][k] - M);
      for (let i = N - 1; i >= 0; i--) E[i][k] = Math.max(E[i][k], E[i + 1][k] - M);
    }
    for (const q of E) {
      const d = q[0] - q[1];
      if (d > 0.28) q[1] = q[0] - 0.28;
      else if (d < -0.28) q[0] = q[1] - 0.28;
    }
    if (Math.max(...E[0]) > g.y + 0.4) return; // never steeper than 7.8 %: where the ground falls away the way runs on a low dam with walls beside it
    let n = Math.ceil(L),
      top = 0;
    for (; n < N - 6; n++) {
      const e = Math.max(E[n][0] - B[n][0], E[n][1] - B[n][1]),
        rise = (H.at(...at(n + 6, 0)) + 0.16 - Math.max(...E[n])) / 6;
      if (e < 0.12 && Math.abs(rise) < 0.09) break;
    }
    if (n >= N - 6) return;
    for (let i = 0; i <= n; i++) {
      top = Math.max(top, E[i][0] - B[i][0], E[i][1] - B[i][1]);
      if (i > last)
        for (const u of [-3.4, -1.7, 0, 1.7, 3.4]) {
          const k = R.at(...at(i, u));
          if (k < 0 || (occ[k] > 1 && occ[k] !== 4 && occ[k] !== 8)) return;
        }
    }
    if (top > (moat ? 6.4 : 3.2)) return;
    const rows = [];
    for (let i = 0; i <= n; i++)
      rows.push([...at(i, 0), E[i][1], E[i][0], Math.max(0, E[i][1] - B[i][1]), Math.max(0, E[i][0] - B[i][0])]);
    const [x, z] = at(n, 0),
      y = Math.max(...E[n]),
      k = R.at(x + g.dx * 8, z + g.dz * 8);
    if (k < 0 || occ[k] > 1 || !(reach[k] < 95)) return;
    cand.push({
      ...g,
      x,
      z,
      y,
      max: Math.min(W, g.max || W),
      sx: g.x,
      sz: g.z,
      rows,
      s: g.lane * 0.5 - reach[k] / 40 - (moat ? 0 : n / 45 + top * 0.8) + hash01(g.x, g.z) * 0.4,
      far: reach[k],
    });
  }
  for (const g of J.gates) {
    const x = g.x + g.dx * 8,
      z = g.z + g.dz * 8,
      k = R.at(x, z);
    if (k < 0 || occ[k] > 1 || !(reach[k] < 95)) {
      if (k >= 0 && occ[k] === 4) over(g);
      continue;
    }
    let ok = true;
    for (let s = 2.6; s < 13 && ok; s += 1.2)
      for (const u of [-1.6, 0, 1.6]) {
        const q = R.at(g.x + g.dx * s + g.dz * u, g.z + g.dz * s - g.dx * u);
        if (q < 0 || occ[q] > 1) ok = false;
      }
    if (!ok) {
      over(g);
      continue;
    }
    const rise = (H.at(g.x + g.dx * 6, g.z + g.dz * 6) + 0.16 - g.y) / 6;
    if (Math.abs(rise) > 0.1) continue;
    cand.push({ ...g, s: g.lane * 0.5 - reach[k] / 40 - Math.abs(rise) * 2 + hash01(g.x, g.z) * 0.4, far: reach[k] });
  }
  const env = {
    id: p.id,
    kind: p.kind,
    zh: p.zh,
    poly,
    box: b,
    R,
    occ,
    slope,
    cand,
    pads,
    h: (x, z) => H.at(x, z),
    yaw: p.yaw || 0,
    w: p.w,
    d: p.d,
    cx: p.cx,
    cz: p.cz,
    seed: hashStr(p.id) % 100003,
    area_: 0,
    wet: !!J.wet,
  };
  let n = 0;
  for (let k = 0; k < R.n; k++) if (!occ[k]) n++;
  env.area_ = n * R.res * R.res;
  env.seaD = R.edt((k) => sea[k] > 0);
  return env;
}

/** Rings (first outer, then holes) to points and triangles in centimetres around (X, Z). */
function mesh(poly, holes, X, Z) {
  const cm = (q) => [Math.round((q[0] - X) * 100), Math.round((q[1] - Z) * 100), 0],
    out = [];
  let r = poly.map(cm);
  r = r.filter((q, i) => {
    const a = r[(i + r.length - 1) % r.length];
    return q[0] !== a[0] || q[1] !== a[1];
  });
  if (r.length < 3) return null;
  const hs = holes
    .map((h) =>
      h.map(cm).filter((q, i, l) => {
        const a = l[(i + l.length - 1) % l.length];
        return q[0] !== a[0] || q[1] !== a[1];
      }),
    )
    .filter((h) => h.length > 2);
  if (hs.length) r = join(r, hs);
  const T = earTin(r);
  for (const q of r) out.push(q[0], q[1]);
  return T.length ? [out, T] : null;
}
/** Holes joined to the outline by slits, like bridge() of core/ground.js but quick for many holes: nearest visible corner, holes from left to right. */
function join(ring, holes) {
  if (holes.length < 3 && ring.length < 60) return bridge(ring, holes);
  let R = ring.slice();
  const L = holes
    .map((h) => {
      let k = 0;
      h.forEach((q, i) => {
        if (q[0] < h[k][0]) k = i;
      });
      return [h, k];
    })
    .sort((a, b) => a[0][a[1]][0] - b[0][b[1]][0]);
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]),
    hit = (a, b, c, d) => o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
  L.forEach(([h, k], n) => {
    const p = h[k],
      c = R.map((q, j) => [(q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2, j]).sort((a, b) => a[0] - b[0]),
      rest = L.slice(n).map((e) => e[0]);
    let at = -1;
    for (const [, j] of c) {
      const q = R[j];
      if ([R, ...rest].some((l) => l.some((a, m) => hit(p, q, a, l[(m + 1) % l.length])))) continue;
      const a = R[(j + R.length - 1) % R.length],
        b = R[(j + 1) % R.length],
        convex = o(a, q, b) > 0,
        inn = convex ? o(a, q, p) >= 0 && o(q, b, p) >= 0 : !(o(b, q, p) > 0 && o(q, a, p) > 0);
      if (inn) {
        at = j;
        break;
      }
    }
    if (at < 0) at = c[0][1];
    const w = [...h.slice(k), ...h.slice(0, k + 1)];
    R = [...R.slice(0, at + 1), ...w, ...R.slice(at)];
  });
  return R;
}
/** Convex pieces of a pond outline with islands, slightly overlapping, for the holes in the terrain. */
function convex(poly, holes) {
  const r = holes.length
      ? bridge(
          poly.map((q) => [q[0], q[1], 0]),
          holes.map((h) => (signedArea(h) > 0 ? h.slice().reverse() : h).map((q) => [q[0], q[1], 0])),
        )
      : poly.map((q) => [q[0], q[1], 0]),
    T = earTin(r),
    key = (i) => `${r[i][0].toFixed(3)},${r[i][1].toFixed(3)}`,
    id = new Map(),
    P = [],
    vid = r.map((q, i) => {
      const k = key(i);
      if (!id.has(k)) {
        id.set(k, P.length);
        P.push([q[0], q[1]]);
      }
      return id.get(k);
    });
  let L = [];
  for (let i = 0; i < T.length; i += 3) {
    const t = [vid[T[i]], vid[T[i + 1]], vid[T[i + 2]]];
    if (new Set(t).size === 3) L.push(t);
  }
  const cr = (a, b, c) => (P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[b][1] - P[a][1]) * (P[c][0] - P[a][0]);
  for (let again = true; again;) {
    again = false;
    const E = new Map();
    L.forEach((l, i) => l.forEach((a, k) => E.set(a * 10000 + l[(k + 1) % l.length], [i, k])));
    outer: for (let i = 0; i < L.length; i++)
      for (let k = 0; k < L[i].length; k++) {
        const l = L[i],
          a = l[k],
          b = l[(k + 1) % l.length],
          e = E.get(b * 10000 + a);
        if (!e || e[0] === i) continue;
        const m = L[e[0]],
          j = e[1],
          n = [
            ...l.slice(k + 1),
            ...l.slice(0, k + 1),
            ...m.slice(j + 2 > m.length ? (j + 2) % m.length : j + 2),
            ...(j + 2 > m.length ? [] : m.slice(0, j)),
          ];
        const q = [...new Set(n)];
        if (q.length !== l.length + m.length - 2 || q.length > 14) continue;
        if (q.some((_, s) => cr(q[s], q[(s + 1) % q.length], q[(s + 2) % q.length]) <= 1e-4)) continue;
        L[i] = q;
        L.splice(e[0], 1);
        again = true;
        break outer;
      }
  }
  const E = new Set();
  for (const l of L) l.forEach((a, k) => E.add(a * 10000 + l[(k + 1) % l.length]));
  return L.map((l) =>
    l.map((v, k) => {
      const a = l[(k + l.length - 1) % l.length],
        b = l[(k + 1) % l.length],
        e = E.has(v * 10000 + a) ? 0.04 : 0,
        f = E.has(b * 10000 + v) ? 0.04 : 0,
        n = (p, q) => {
          const x = P[q][0] - P[p][0],
            z = P[q][1] - P[p][1],
            d = Math.hypot(x, z) || 1;
          return [z / d, -x / d];
        },
        u = n(a, v),
        w = n(v, b),
        s = 1 + Math.max(-0.5, u[0] * w[0] + u[1] * w[1]);
      return [r2(P[v][0] + (u[0] * e + w[0] * f) / s), r2(P[v][1] + (u[1] * e + w[1] * f) / s)];
    }),
  );
}
const box4 = (x0, z0, x1, z1) => [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
  ],
  meets = (a, b, m = 0) => a.x0 - m < b.x1 && a.x1 + m > b.x0 && a.z0 - m < b.z1 && a.z1 + m > b.z0,
  disc = (c, r, n = 10) =>
    Array.from({ length: n }, (_, i) => [
      c[0] + Math.cos((i / n) * 6.28319) * r,
      c[1] + Math.sin((i / n) * 6.28319) * r,
    ]);

/** Splits steep parts of the ways off as stairs. */
function steps(P) {
  for (const p of P.paths) {
    const e = even(p.pts, 3),
      m = 2 * (e.length - 1),
      f = m > 0 ? even(p.pts, polyLen(p.pts) / m) : e,
      h = f.map((q) => H.at(q[0], q[1])),
      n = f.length - 1,
      sl = f.map((_, i) => {
        const a = Math.max(0, i - 2),
          b = Math.min(n, i + 2);
        return b > a ? Math.abs(h[b] - h[a]) / Math.max(0.5, Math.hypot(f[b][0] - f[a][0], f[b][1] - f[a][1])) : 0;
      }),
      bad = e.map((_, i) => Math.max(sl[Math.max(0, 2 * i - 1)] ?? 0, sl[2 * i] ?? 0, sl[2 * i + 1] ?? 0) > 0.08);
    p.parts = [];
    if (!bad.some(Boolean)) {
      p.parts.push(p.pts);
      continue;
    }
    let i = 0;
    while (i < e.length - 1) {
      const s = bad[i] || bad[i + 1];
      let j = i + 1;
      while (j < e.length - 1 && (bad[j] || bad[j + 1]) === s) j++;
      const q = e.slice(i, j + 1);
      if (s) P.stairs.push({ w: p.w, k: p.k, p: q.map((v) => v.map(r2)) });
      else p.parts.push(q);
      i = j;
    }
  }
}
/** Ribbon of a line: outline polygon. */
const ribbon = (p, w) => {
  const l = offsetLine(p, w / 2),
    r = offsetLine(p, -w / 2);
  return orient([...l, ...r.reverse()]);
};

export function job(J) {
  const t0 = performance.now(),
    P = new Plan(board(J)),
    style = styleOf(P);
  let err = null,
    m = 0;
  {
    const O = P.rim();
    for (let k = 0; k < O.length; k++) if (P.occ[k] === 0) m = Math.max(m, O[k]);
  }
  P.reach = m;
  try {
    DESIGNS[style](P);
  } catch (e) {
    err = `${P.id} ${style}: ${e.stack?.split('\n').slice(0, 4).join(' ')}`;
  }
  P.prune();
  steps(P);
  const { cells, lost } = cut(P),
    holes = [];
  for (const w of P.ponds) for (const q of convex(w.p, w.holes)) holes.push(q);
  const marks = [];
  const mark = (poly, kind, color) =>
    marks.push({ poly: poly.map((q) => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]), kind, color });
  for (const l of [0, 1, 2])
    for (const a of P.areas) {
      const k = KINDS[KIND[a.k]];
      if (!k.mark || (l === 2) !== k.lv > 4 || (l === 0) !== (k.lv === 0)) continue;
      if (Math.abs(signedArea(a.p)) > 90) mark(a.p, k.mark, k.hex[0]);
    }
  for (const w of P.ponds) {
    mark(w.p, 'water', 0x5fb4ea);
    for (const h of w.holes) mark(h, 'lawn', 0x9fce78);
  }
  for (const p of P.paths) if (p.w >= 2.8) mark(ribbon(p.pts, p.w), 'path', KINDS[KIND[p.k]].hex[0]);
  return {
    id: P.id,
    zh: P.zh,
    style,
    err,
    ms: Math.round(performance.now() - t0),
    cells,
    holes,
    marks,
    lost,
    net: {
      id: P.id,
      zh: P.zh,
      kind: P.kind,
      style,
      area: Math.round(P.area_),
      poly: P.poly,
      cand: P.cand.length,
      gates: P.gates.map((g) => ({
        x: r2(g.sx ?? g.x),
        z: r2(g.sz ?? g.z),
        y: r2(g.y),
        ...(g.rows
          ? {
              rows: g.rows.map((q) => q.map(r2)),
              over: orient(
                ribbon(
                  [
                    [g.sx, g.sz],
                    [g.x, g.z],
                  ],
                  g.w + 1,
                ),
              ).map((q) => q.map(r2)),
            }
          : {}),
        dx: r2(g.dx),
        dz: r2(g.dz),
        w: g.w,
        p: g.p,
        main: g.main,
        edge: g.e,
        foot: g.foot,
        path: g.path,
      })),
      paths: P.paths.map((p) => ({ id: p.id, cls: p.cls, k: p.k, w: p.w, pts: p.pts })),
      bridges: P.bridges,
      shut: (P.shut || []).map((w) => w.map((q) => q.map(r2))),
      ponds: P.ponds.map((w) => ({
        p: w.p.map((q) => q.map(r2)),
        holes: w.holes.map((h) => h.map((q) => q.map(r2))),
        lv: w.lv,
      })),
      stairs: P.stairs,
      builds: P.builds.map((b) => ({ t: b.t, x: r2(b.x), z: r2(b.z), yaw: r2(b.yaw), w: b.w, d: b.d })),
      areas: P.areas.filter((a) => a.pass).map((a) => a.p.map((q) => q.map(r2))),
      n: { plants: P.plants.length, props: P.props.length, areas: P.areas.length, lines: P.lines.length },
    },
  };
}

/** Line without the points it can do without (tolerance e). */
function thin(p, e) {
  if (p.length < 3) return p;
  const a = p[0],
    b = p[p.length - 1],
    dx = b[0] - a[0],
    dz = b[1] - a[1],
    l = dx * dx + dz * dz;
  let m = -1,
    k = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const t = l ? Math.max(0, Math.min(1, ((p[i][0] - a[0]) * dx + (p[i][1] - a[1]) * dz) / l)) : 0,
      d = Math.hypot(p[i][0] - a[0] - dx * t, p[i][1] - a[1] - dz * t);
    if (d > m) {
      m = d;
      k = i;
    }
  }
  return m > e ? [...thin(p.slice(0, k + 1), e).slice(0, -1), ...thin(p.slice(k), e)] : [a, b];
}
/** The same for a closed outline. */
const slim = (p, e) => {
  if (p.length < 9) return p;
  let k = 1;
  for (let i = 1; i < p.length; i++)
    if (Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]) > Math.hypot(p[k][0] - p[0][0], p[k][1] - p[0][1])) k = i;
  const q = [...thin(p.slice(0, k + 1), e).slice(0, -1), ...thin([...p.slice(k), p[0]], e).slice(0, -1)];
  return q.length > 2 ? q : p;
};
/** The plan in cells of 250 m, ready for the layer. */
function cut(P) {
  const cells = new Map(),
    at = (x, z) => {
      const i = Math.floor((x + 24000) / C),
        j = Math.floor((z + 24000) / C),
        k = j * 1000 + i;
      let c = cells.get(k);
      if (!c)
        cells.set(
          k,
          (c = {
            x: i * C - 24000 + C / 2,
            z: j * C - 24000 + C / 2,
            id: P.id,
            s: [],
            f: [],
            w: [],
            e: [],
            l: [],
            t: [],
            p: {},
            b: [],
            g: [],
            a: [],
            n: [],
            c: [],
            st: [],
          }),
        );
      return c;
    },
    cm = (c, q) => [Math.round((q[0] - c.x) * 100), Math.round((q[1] - c.z) * 100)];
  const A = P.areas.map((a) => ({
      k: KIND[a.k],
      p: slim(a.p, 0.05),
      h: (a.holes || []).map((h) => (signedArea(h) > 0 ? h.slice().reverse() : h)),
      b: bbox(a.p),
    })),
    B = [],
    Fw = [],
    ends = P.bridges.flatMap((b) => [b.a, b.b]),
    sills = P.gates.filter((g) => g.p).map((g) => g.p),
    near = (l, q, r) => l.some((e) => Math.hypot(e[0] - q[0], e[1] - q[1]) < r);
  for (const p of P.paths)
    for (const u of p.parts) {
      const q = thin(u, 0.05),
        k = KIND[p.k],
        n = q.length;
      for (let i = 0; i < n - 1; i += 6) {
        const s = q.slice(Math.max(0, i - (i ? 1 : 0)), Math.min(n, i + 7));
        if (polyLen(s) < 0.2) continue;
        const r = ribbon(s, p.w);
        B.push({ k, p: r, b: bbox(r), way: 1 });
      }
      for (const e of [q[0], q[n - 1]])
        if (!near(ends, e, 0.8) && !near(sills, e, 0.4)) {
          const r = disc(e, p.w / 2);
          B.push({ k, p: r, b: bbox(r), way: 1 });
        }
    }
  for (const p of P.paths) {
    const k = KIND[p.k];
    if (KINDS[k].far < 0 || p.w < 2.8) continue;
    const q = thin(p.pts, 0.8);
    for (let i = 0; i < q.length - 1; i += 5) {
      const r = ribbon(q.slice(Math.max(0, i - (i ? 1 : 0)), i + 6), p.w);
      Fw.push({ k, p: r, b: bbox(r) });
    }
    for (const e of [q[0], q[q.length - 1]]) {
      const r = disc(e, p.w * 0.45, 6);
      Fw.push({ k, p: r, b: bbox(r) });
    }
  }
  const lv = (k) => KINDS[k].lv,
    nL = 1 + Math.max(...KINDS.map((k) => k.lv)),
    i0 = Math.floor((P.box.x0 - 96 + 24000) / C),
    i1 = Math.floor((P.box.x1 + 96 + 24000) / C),
    j0 = Math.floor((P.box.z0 - 96 + 24000) / C),
    j1 = Math.floor((P.box.z1 + 96 + 24000) / C),
    wat = P.ponds.map((w) => ({ p: w.p, b: bbox(w.p), w }));
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const x0 = i * C - 24000,
        z0 = j * C - 24000,
        cb = { x0, z0, x1: x0 + C, z1: z0 + C },
        sq = box4(x0, z0, x0 + C, z0 + C);
      const a = A.filter((q) => meets(q.b, cb)),
        w = B.filter((q) => meets(q.b, cb)),
        ws = wat.filter((q) => meets(q.b, cb));
      if (!a.length && !w.length && !ws.length) continue;
      const c = at(x0 + 1, z0 + 1);
      for (let l = 0; l < nL; l++) {
        const jobs = [];
        for (const k of new Set(w.filter((q) => lv(q.k) === l).map((q) => q.k)))
          jobs.push({ k, L: w.filter((q) => q.k === k).map((q) => ({ p: q.p, h: [] })) });
        jobs.sort((p, q) => q.k - p.k);
        const ar = a.filter((q) => lv(q.k) === l);
        for (let q = ar.length - 1; q >= 0; q--) jobs.push({ k: ar[q].k, L: [{ p: ar[q].p, h: ar[q].h }], b: ar[q].b });
        const taken = l === 0 ? ws.map((q) => ({ p: q.p, b: q.b, h: [] })) : [];
        for (const J of jobs) {
          const jb = J.b || cb,
            T = taken.filter((t) => meets(t.b, jb)),
            inside = J.b && J.b.x0 >= x0 && J.b.x1 <= x0 + C && J.b.z0 >= z0 && J.b.z1 <= z0 + C;
          let parts;
          if (inside && !T.length) parts = [{ poly: J.L[0].p, holes: J.L[0].h }];
          else
            parts = region(
              [
                ...J.L.flatMap((q) => [{ pts: q.p, set: 0 }, ...q.h.map((h) => ({ pts: h, set: 0 }))]),
                { pts: sq, set: 1 },
                ...T.flatMap((t) => [{ pts: t.p, set: 2 }, ...t.h.map((h) => ({ pts: h, set: 2 }))]),
              ],
              (v) => v[0] > 0 && v[1] > 0 && !(v[2] > 0),
              { minArea: 0.02, minHole: J.b ? 0.02 : 0.4 },
            );
          for (const q of parts) {
            const M = mesh(q.poly, q.holes, c.x, c.z);
            if (M) c.s.push([J.k, M[0], M[1]]);
          }
          if (J.b) taken.push({ p: J.L[0].p, h: J.L[0].h, b: J.b });
          else for (const q of J.L) taken.push({ p: q.p, h: [], b: bbox(q.p) });
        }
      }
      const fw = Fw.filter((q) => meets(q.b, cb));
      for (const k of new Set(fw.map((q) => q.k)))
        for (const q of region(
          [...fw.filter((e) => e.k === k).map((e) => ({ pts: e.p, set: 0 })), { pts: sq, set: 1 }],
          (v) => v[0] > 0 && v[1] > 0,
          { minArea: 6, minHole: 30 },
        )) {
          const M = mesh(q.poly, q.holes, c.x, c.z);
          if (M) c.f.push([k, M[0], M[1]]);
        }
      for (const { w: W } of ws) {
        for (const q of region(
          [{ pts: W.p, set: 0 }, ...W.holes.map((h) => ({ pts: orient(h), set: 2 })), { pts: sq, set: 1 }],
          (v) => v[0] > 0 && v[1] > 0 && !(v[2] > 0),
          { minArea: 0.05 },
        )) {
          const M = mesh(q.poly, q.holes, c.x, c.z);
          if (M) c.w.push([Math.round(W.lv * 100), M[0], M[1]]);
        }
      }
    }
  // shores: outline of ponds with the water on the left
  for (const W of P.ponds)
    for (const l of [W.p, ...W.holes.map((h) => orient(h).slice().reverse())]) {
      const p = W.formal ? l : even([...l, l[0]], 3.2).slice(0, -1),
        n = p.length,
        off = (d) =>
          p.map((q, i) => {
            const a = p[(i + n - 1) % n],
              b = p[(i + 1) % n],
              u = [b[0] - a[0], b[1] - a[1]],
              ul = Math.hypot(...u) || 1,
              e = [q[0] - a[0], q[1] - a[1]],
              el = Math.hypot(...e) || 1,
              f = [-e[1] / el, e[0] / el],
              g = [-u[1] / ul, u[0] / ul],
              k = d / Math.max(0.5, f[0] * g[0] + f[1] * g[1]);
            return [q[0] + g[0] * k, q[1] + g[1] * k];
          }),
        O = off(-0.45),
        I = off(W.formal ? 0.12 : 0.2),
        D = off(W.formal ? 0.2 : 1.3);
      for (let i = 0; i < n; i++) {
        const k = (i + 1) % n,
          c = at((p[i][0] + p[k][0]) / 2, (p[i][1] + p[k][1]) / 2);
        c.e.push([
          Math.round(W.lv * 100),
          W.edge === 'stone' ? 2 : W.edge === 'rock' ? 1 : 0,
          ...cm(c, O[i]),
          ...cm(c, O[k]),
          ...cm(c, I[i]),
          ...cm(c, I[k]),
          ...cm(c, D[i]),
          ...cm(c, D[k]),
        ]);
      }
    }
  for (const l of P.lines) {
    const p = even(l.p, 5);
    let run = [p[0]],
      c = null;
    const flush = () => {
      if (c && run.length > 1) c.l.push([l.k, run.flatMap((q) => cm(c, q))]);
    };
    const src = l.p.length < 3 && polyLen(l.p) < 5 ? l.p : keepCorners(l.p, 5);
    run = [src[0]];
    for (let i = 1; i < src.length; i++) {
      const m = at((src[i][0] + src[i - 1][0]) / 2, (src[i][1] + src[i - 1][1]) / 2);
      if (c && m !== c) {
        flush();
        run = [src[i - 1]];
      }
      c = m;
      run.push(src[i]);
    }
    flush();
  }
  let lost = 0;
  const cnt = new Map();
  for (const q of P.plants.sort((a, b) => a[0] - b[0])) {
    const k = P.R.at(q[1], q[2]);
    if (k < 0 || P.occ[k] || P.use[k] === 2 || P.pathGap(q[1], q[2]) < (PLANTS[q[0]][2] ? 0.35 : 0.6)) {
      lost++;
      continue;
    }
    const c = at(q[1], q[2]),
      n = cnt.get(c) || 0;
    if (n >= 1750) {
      lost++;
      continue;
    }
    cnt.set(c, n + 1);
    c.t.push(q[0], ...cm(c, [q[1], q[2]]), Math.round(q[3] * 100));
  }
  for (const q of P.props) {
    const c = at(q[1], q[2]);
    (c.p[q[0]] ||= []).push(...cm(c, [q[1], q[2]]), Math.round(q[3] * 100), Math.round((q[4] ?? 1) * 100));
  }
  for (const q of P.boards) {
    const c = at(q[1], q[2]);
    c.n.push([q[0], ...cm(c, [q[1], q[2]]), Math.round(q[3] * 100)]);
  }
  for (const b of P.builds) at(b.x, b.z).b.push({ ...b, x: r2(b.x), z: r2(b.z), yaw: Math.round(b.yaw * 1e4) / 1e4 });
  for (const b of P.bridges) at(b.x, b.z).c.push(b);
  for (const s of P.stairs) {
    const m = s.p[s.p.length >> 1],
      c = at(m[0], m[1]);
    c.st.push([KIND[s.k], s.w, s.p.flatMap((q) => cm(c, q))]);
  }
  for (const g of P.gates)
    if (g.p && g.w) {
      const c = at(g.x, g.z);
      c.a.push([
        KIND[g.k],
        Math.round(g.w * 100),
        ...cm(c, [g.x, g.z]),
        ...cm(c, g.p),
        Math.round(g.y * 100),
        Math.round((g.cut || 0) * 100),
      ]);
      if (g.rows) {
        const o = at(g.sx, g.sz);
        (o.k ||= []).push([
          KIND[g.k],
          Math.round(g.w * 100),
          g.rows.flatMap((q) => [...cm(o, q), ...q.slice(2).map((v) => Math.round(v * 100))]),
        ]);
      }
    }
  for (const p of P.paths)
    for (const s of p.parts) {
      let run = [s[0]],
        c = null;
      const flush = () => {
        if (c && run.length > 1) c.g.push([KIND[p.k], Math.round(p.w * 10), run.flatMap((q) => cm(c, q))]);
      };
      for (let i = 1; i < s.length; i++) {
        const m = at((s[i][0] + s[i - 1][0]) / 2, (s[i][1] + s[i - 1][1]) / 2);
        if (c && m !== c) {
          flush();
          run = [s[i - 1]];
        }
        c = m;
        run.push(s[i]);
      }
      flush();
    }
  const out = [];
  for (const c of cells.values()) {
    for (const k of Object.keys(c)) if (Array.isArray(c[k]) && !c[k].length) delete c[k];
    if (c.p && !Object.keys(c.p).length) delete c.p;
    if (Object.keys(c).length > 3) out.push(c);
  }
  return { cells: out, lost };
}
/** Even steps, but every corner stays. */
function keepCorners(p, step) {
  const o = [p[0]];
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1],
      b = p[i],
      n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 1; k <= n; k++) o.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return o;
}
