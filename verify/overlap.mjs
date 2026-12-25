// Buildings that stand in one another: every landmark against the houses of the city, compared as filled plans every 3 m of height (raster 0.4 m, outer row of cells ignored: walls that touch are no overlap).
//   node --max-old-space-size=8000 verify/overlap.mjs [--data public/data] [--only id,id] [--min 4]      prints pairs with their overlapping floor area; writes build/overlap.json
import fs from 'node:fs';
import { parseTile, tileView, buildArchetype, buildLandmark } from '../src/engine/build.js';
import { loadRegistry } from '../src/buildings/index.js';
import { MeshBuilder } from '../core/meshbuilder.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  data = arg('data', 'public/data'),
  only = arg('only')?.split(','),
  least = +arg('min', 4),
  G = 0.4,
  STEP = 3,
  reg = await loadRegistry(),
  world = JSON.parse(fs.readFileSync(data + '/world.json', 'utf8')),
  T = new Map();
const tile = (i, j) => {
  const k = `${i}_${j}`;
  if (!T.has(k)) {
    const f = `${data}/tiles/${k}.skt`;
    T.set(k, fs.existsSync(f) ? tileView(parseTile(fs.readFileSync(f)), 0, -1, world.archetypes).buildings : []);
  }
  return T.get(k);
};
/** World triangles of a mesh in local coordinates, without the glowing planes. */
const toWorld = (P, I, x, y, z, yaw) => {
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    O = new Float32Array(I.length * 3);
  for (let i = 0; i < I.length; i++) {
    const p = I[i] * 3;
    O[i * 3] = x + P[p] * c + P[p + 2] * s;
    O[i * 3 + 1] = y + P[p + 1];
    O[i * 3 + 2] = z - P[p] * s + P[p + 2] * c;
  }
  return O;
};
/** Filled plan of a triangle soup at a height, in cells of a frame { x0, z0, W, H }: 1 inside, 0 outside. */
function plan(O, h, f) {
  const { x0, z0, W, H } = f,
    M = new Uint8Array(W * H);
  let any = false;
  for (let t = 0; t < O.length; t += 9) {
    const a = O[t + 1] - h,
      b = O[t + 4] - h,
      c = O[t + 7] - h;
    if ((a > 0 && b > 0 && c > 0) || (a <= 0 && b <= 0 && c <= 0)) continue;
    const q = [];
    for (const [i, j, u, v] of [
      [0, 3, a, b],
      [3, 6, b, c],
      [6, 0, c, a],
    ])
      if (u > 0 !== v > 0) {
        const k = u / (u - v);
        q.push(O[t + i] + (O[t + j] - O[t + i]) * k, O[t + i + 2] + (O[t + j + 2] - O[t + i + 2]) * k);
      }
    if (q.length < 4) continue;
    const n = Math.ceil(Math.hypot(q[2] - q[0], q[3] - q[1]) / (G * 0.45)) || 1;
    for (let k = 0; k <= n; k++) {
      const i = Math.floor((q[0] + ((q[2] - q[0]) * k) / n - x0) / G),
        j = Math.floor((q[1] + ((q[3] - q[1]) * k) / n - z0) / G);
      if (i > 0 && j > 0 && i < W - 1 && j < H - 1) {
        M[j * W + i] = 1;
        any = true;
      }
    }
  }
  if (!any) return null;
  const Q = new Int32Array(W * H);
  let e = 0;
  const go = (c) => {
    if (!M[c]) {
      M[c] = 2;
      Q[e++] = c;
    }
  };
  go(0);
  for (let k = 0; k < e; k++) {
    const c = Q[k],
      i = c % W;
    if (i) go(c - 1);
    if (i < W - 1) go(c + 1);
    if (c >= W) go(c - W);
    if (c + W < M.length) go(c + W);
  }
  for (let c = 0; c < M.length; c++) M[c] = M[c] === 2 ? 0 : 1;
  return M;
}
const mb = new MeshBuilder(1 << 16),
  out = [],
  L = JSON.parse(fs.readFileSync(data + '/landmarks.json', 'utf8')).filter((l) => !only || only.includes(l.id)),
  t0 = Date.now();
for (const l of L) {
  const r = await buildLandmark(l, 0),
    m = Object.entries(r.meshes || {})
      .filter(([b, q]) => q && b !== 'glow' && b !== 'water' && b !== 'foliage')
      .map(([, q]) => toWorld(q.pos, q.idx, l.x, l.y, l.z, l.yaw || 0));
  const O = new Float32Array(m.reduce((s, q) => s + q.length, 0));
  let o = 0;
  for (const q of m) {
    O.set(q, o);
    o += q.length;
  }
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (let i = 0; i < O.length; i += 3)
    if (O[i + 1] > l.y + 1) {
      x0 = Math.min(x0, O[i]);
      x1 = Math.max(x1, O[i]);
      z0 = Math.min(z0, O[i + 2]);
      z1 = Math.max(z1, O[i + 2]);
    }
  if (x1 < x0) continue;
  const near = [];
  for (let j = Math.floor((z0 - 60 + 24000) / 500); j <= Math.floor((z1 + 60 + 24000) / 500); j++)
    for (let i = Math.floor((x0 - 60 + 24000) / 500); i <= Math.floor((x1 + 60 + 24000) / 500); i++)
      for (const b of tile(i, j)) {
        const R = Math.hypot(b.w, b.d) / 2;
        if (b.x + R > x0 && b.x - R < x1 && b.z + R > z0 && b.z - R < z1) near.push(b);
      }
  const hits = [],
    sorted = [];
  for (let t = 0; t < O.length; t += 9) sorted.push(t);
  for (const b of near) {
    const a = reg.byId.get(b.arch);
    if (!a) continue;
    mb.reset();
    mb.io = { inst() {} };
    try {
      buildArchetype(a, b, mb, 0);
    } finally {
      mb.io = null;
    }
    const Q = toWorld(mb.pos, mb.idx.subarray(0, mb.ni), b.x, b.y, b.z, b.yaw),
      R = Math.hypot(b.w, b.d) / 2 + 1.5,
      f = { x0: b.x - R, z0: b.z - R, W: Math.ceil((2 * R) / G), H: Math.ceil((2 * R) / G) }; // the frame of the house is enough: only the triangles of the landmark that come into it count, closed by the walk around its border
    const part = [];
    for (const t of sorted) {
      const ax = Math.min(O[t], O[t + 3], O[t + 6]),
        bx = Math.max(O[t], O[t + 3], O[t + 6]),
        az = Math.min(O[t + 2], O[t + 5], O[t + 8]),
        bz = Math.max(O[t + 2], O[t + 5], O[t + 8]);
      if (bx > b.x - 90 && ax < b.x + 90 && bz > b.z - 90 && az < b.z + 90) part.push(t);
    }
    if (!part.length) continue;
    const S = new Float32Array(part.length * 9);
    part.forEach((t, i) => S.set(O.subarray(t, t + 9), i * 9));
    const big = { x0: b.x - 100, z0: b.z - 100, W: Math.ceil(200 / G), H: Math.ceil(200 / G) };
    let worst = 0,
      at = 0,
      sum = 0;
    for (let h = b.y + 1.3; h < b.y + b.h - 0.4; h += STEP) {
      const A = plan(Q, h, f);
      if (!A) continue;
      const B = plan(S, h, big);
      if (!B) continue;
      let n = 0;
      const di = (f.x0 - big.x0) / G,
        dj = (f.z0 - big.z0) / G;
      for (let j = 1; j < f.H - 1; j++)
        for (let i = 1; i < f.W - 1; i++) {
          const c = j * f.W + i;
          if (!A[c] || !A[c - 1] || !A[c + 1] || !A[c - f.W] || !A[c + f.W]) continue;
          const u = Math.round(i + di),
            v = Math.round(j + dj),
            w = v * big.W + u;
          if (B[w] && B[w - 1] && B[w + 1] && B[w - big.W] && B[w + big.W]) n++;
        }
      const s = n * G * G;
      sum += s;
      if (s > worst) {
        worst = s;
        at = h;
      }
    }
    if (worst >= least)
      hits.push({
        arch: b.arch,
        x: +b.x.toFixed(1),
        z: +b.z.toFixed(1),
        w: +b.w.toFixed(1),
        d: +b.d.toFixed(1),
        h: +b.h.toFixed(1),
        area: Math.round(worst),
        at: +(at - b.y).toFixed(1),
        floors: Math.round(sum),
      });
  }
  hits.sort((p, q) => q.area - p.area);
  out.push({ id: l.id, near: near.length, reach: [Math.round(x1 - x0), Math.round(z1 - z0)], hits });
  console.log(
    `${l.id.padEnd(18)} plan ${l.w} x ${l.d}, drawn over ${Math.round(x1 - x0)} x ${Math.round(z1 - z0)} m, ${near.length} houses near, ${hits.length} stand in it${
      hits.length
        ? ': ' +
          hits
            .slice(0, 6)
            .map((q) => `${q.arch} ${q.x},${q.z} ${q.area} m2`)
            .join(' | ')
        : ''
    }`,
  );
}
fs.writeFileSync('build/overlap.json', JSON.stringify(out));
console.log(
  `${out.reduce((s, q) => s + q.hits.length, 0)} houses in ${out.filter((q) => q.hits.length).length} landmarks, ${((Date.now() - t0) / 1000).toFixed(0)} s`,
);
