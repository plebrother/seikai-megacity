// Do the checks of relief, rivers and coast find faults? Loads the data once, plants faults in the copies in memory (nothing is written) and looks for every one of them in the report.
//   node --max-old-space-size=12000 verify/land-selftest.mjs [--build build/next] [--only terrain|rivers|coast]
import fs from 'node:fs';
import '../core/pack.js';
import { idx, n, course } from './lib/land.mjs';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  build = arg('build', 'build/next'),
  only = arg('only'),
  V = JSON.parse(fs.readFileSync(new URL('../docs/reference/terrain-rivers.json', import.meta.url), 'utf8')).values;
let bad = 0;
const report = (name, r, want) => {
  for (const [what, x, z, d = 80] of want) {
    const f = r.failures.find((q) => q.what === what && (x === undefined || Math.hypot(q.at[0] - x, q.at[1] - z) <= d));
    if (!f) bad++;
    console.log(
      name.padEnd(8),
      f ? 'found ' : 'MISSED',
      what,
      x === undefined ? '' : `at ${Math.round(x)}, ${Math.round(z)}`,
      f ? `(value ${f.value}, limit ${f.limit})` : '',
    );
  }
};
const box = (x, z, r, f) => {
  const k = idx(x, z);
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) f(k + j * n + i, i, j);
};

if (!only || only === 'terrain') {
  const m = await import('./checks/terrain.mjs'),
    D = m.load(build),
    R = (D.raw = new Float32Array(D.raw)),
    T = (D.T = new Float32Array(D.T)),
    dry = (x, z, r) => {
      let ok = true;
      box(x, z, r, (k) => {
        if (D.W[k]) ok = false;
      });
      return ok;
    };
  // dry places in the lowland, a row of candidates 1 km apart, far from water
  const P = [];
  for (let z = -8000; z < 9000 && P.length < 6; z += 900)
    for (let x = -7000; x < 20000 && P.length < 6; x += 1100)
      if (dry(x, z, 14) && R[idx(x, z)] < 25 && P.every((p) => Math.hypot(p[0] - x, p[1] - z) > 2500)) P.push([x, z]);
  const [a, b, c] = P,
    dikes = D.rivers.rivers.flatMap((r) => r.pts.filter((q) => /levee|wall|mouth|canal|trench/.test(q.cs)));
  let d = null;
  for (let x = -14000; x < 16000 && !d; x += 700)
    for (let z = -14000; z < -6000 && !d; z += 700)
      if (
        dry(x, z, 14) &&
        R[idx(x, z)] > 20 &&
        P.every((p) => Math.hypot(p[0] - x, p[1] - z) > 1500) &&
        dikes.every((q) => Math.hypot(q.x - x, q.z - z) > 1800)
      )
        d = [x, z]; // a hollow behind a dike would be a polder
  R[idx(...a)] += 12;
  R[idx(...b)] -= 12;
  box(...c, 6, (k, i) => {
    if (i >= 0) R[k] += 14;
  }); // spike, pit, wall
  box(...d, 6, (k) => {
    R[k] -= 9;
  }); // hollow of 1.7 ha
  const e = D.edges.find(
      (q) =>
        q.st === 'G' &&
        q.cls === 6 &&
        q.pts.length > 3 &&
        dry(q.pts[1][0], q.pts[1][2], 6) &&
        P.every((p) => Math.hypot(p[0] - q.pts[1][0], p[1] - q.pts[1][2]) > 600),
    ),
    E = [e.pts[1][0], e.pts[1][2]];
  box(...E, 1, (k) => {
    T[k] = R[k] - 34;
  }); // cutting of 34 m
  const lot = (D.lots.b_f32 = new Float32Array(D.lots.b_f32));
  let li = 0;
  while (((D.lots.b_u32[li * 3 + 2] >>> 8) & 255) === 15) li++;
  lot[li * 9 + 7] = 25; // lot with a wall of 25 m
  report('terrain', m.analyse(D, V), [
    ['spike of the relief', ...a],
    ['pit of the relief', ...b],
    ['natural slope above 45 degrees outside the ranges', ...c, 120],
    ['hollow without outlet', ...d, 160],
    ['cutting deeper than 30 m', ...E, 60],
    ['retaining wall of a lot higher than 10 m', lot[li * 9], lot[li * 9 + 2]],
  ]);
}
if (!only || only === 'rivers') {
  const m = await import('./checks/rivers.mjs'),
    D = m.load(build),
    r = (id) => D.rivers.rivers.find((q) => q.id === id).pts;
  D.raw = new Float32Array(D.raw);
  D.T = new Float32Array(D.T);
  const s = r('sumikawa'),
    i = s.findIndex((q) => q.cs === 'levee') + 150;
  for (let j = i; j < i + 6; j++) s[j].level += 1.5; // water that rises on its way
  const a = r('azuma'),
    k = a.findIndex((q) => q.cs === 'levee') + 260,
    q = a[k];
  for (let e = -30; e <= 30; e += 5)
    for (let o = -a[k].w / 2; o <= a[k].w / 2; o += 5) {
      const [dx, dz] = course({ pts: a }).dir[k];
      D.raw[idx(q.x + dx * e + dz * o, q.z + dz * e - dx * o)] = q.level + 2;
    } // river bed filled up
  const y = a[k + 220],
    [dx, dz] = course({ pts: a }).dir[k + 220];
  for (let e = -60; e <= 60; e += 5)
    for (let o = y.w / 2 + 6; o < y.w / 2 + 420; o += 5)
      D.raw[idx(y.x + dx * e + dz * o, y.z + dz * e - dx * o)] = y.level + 0.3; // gap in a dike
  const br = D.edges.find((e) => e.st === 'B' && e.cls === 4 && e.pts.some((p) => D.W[idx(p[0], p[2])] === 2)),
    bp = br.pts.find((p) => D.W[idx(p[0], p[2])] === 2);
  for (const p of br.pts) p[1] -= 9; // bridge under water
  const t = r('aotaki'),
    ti = 60,
    tc = course({ pts: t }).dir[ti],
    tq = t[ti];
  for (let e = -80; e <= 80; e += 5)
    for (let o = 24; o <= 60; o += 5)
      for (const sd of [1, -1])
        D.raw[idx(tq.x + tc[0] * e + tc[1] * sd * o, tq.z + tc[1] * e - tc[0] * sd * o)] = tq.level - 40; // torrent that hangs above a gully
  report('rivers', m.analyse(D, V), [
    ['land beside the river lies below its water, no dike', tq.x, tq.z, 150],
    ['water runs uphill', s[i].x, s[i].z, 200],
    ['river bed above the water', q.x, q.z, 150],
    ['dike or wall too low', y.x, y.z, 200],
    ['bridge too low above high water', bp[0], bp[2], 150],
  ]);
}
if (!only || only === 'coast') {
  const m = await import('./checks/coast.mjs'),
    D = m.load(build);
  D.raw = new Float32Array(D.raw);
  D.T = new Float32Array(D.T);
  const C = D.rivers.coast,
    ty = D.rivers.coastTypes,
    find = (t) => {
      let b = -1,
        l = 0;
      for (let i = 0; i < ty.length; i++) {
        const L = Math.hypot(C[i + 1][0] - C[i][0], C[i + 1][1] - C[i][1]);
        if (ty[i] === t && L > l && Math.abs(C[i][0]) < 21000) {
          l = L;
          b = i;
        }
      }
      return [(C[b][0] + C[b + 1][0]) / 2, (C[b][1] + C[b + 1][1]) / 2];
    };
  const q = find('reclaimed');
  box(...q, 9, (k) => {
    if (!D.W[k]) D.T[k] = 0.05;
  }); // ground sunk to the sea level behind a quay
  const b = find('beach');
  box(...b, 14, (k) => {
    if (!D.W[k]) D.raw[k] += 6;
  }); // beach like a step
  const t = D.rivers.islands.find((s) => s.id === 'tomari'),
    c = t.poly.reduce((a, p) => [a[0] + p[0] / t.poly.length, a[1] + p[1] / t.poly.length], [0, 0]);
  D.edges.push({
    cls: 6,
    st: 'G',
    w: 6,
    pts: [
      [c[0], 20, c[1]],
      [c[0] + 30, 20, c[1]],
    ],
  }); // street on an island without any way to it
  report('coast', m.analyse(D, V), [
    ['quay at a wrong height', ...q, 260],
    ['ground in the plane of the sea', ...q, 260],
    ['beach steeper than sand can lie', ...b, 300],
    ['island that nobody can reach', t.poly[0][0], t.poly[0][1]],
  ]);
}
console.log(bad ? bad + ' planted faults were missed' : 'every planted fault was found');
process.exitCode = bad ? 1 : 0;
