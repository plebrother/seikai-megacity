// Can everybody get home? Looks at every lot of the city: does its front stand on a street, is there a way to it between the other lots for a car or a walker, or is it shut in?
//   node --max-old-space-size=10000 verify/access.mjs [--build build] [--threads 20] [--near x,z,r] [--doors 20000]      writes <build>/access.json (summary, examples) and access.u8 (class of every lot)
// --doors n: builds n lots for real and looks at their doors, garages, parked cars and shop fronts as well.
// Classes: 0 front on a street, 1 a car gets to the front, 2 only a walker gets there, 3 the front is blocked, another side can be reached on foot, 4 shut in on all sides.
import fs from 'node:fs';
import { parallel, sharedCopy } from '../gen/lib/parallel.mjs';
import { readPack } from './lib/roadnet.mjs';
import { ZONE_LIST, unpackInfo, BFLAG } from '../core/constants.js';
import { inPoly } from '../core/geo.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  build = arg('build', 'build'),
  t0 = Date.now(),
  B = readPack(build, 'blocks.skt').arrays,
  G = readPack(build, 'buildings.skt'),
  F = G.arrays.b_f32,
  U = G.arrays.b_u32,
  n = U.length / 3,
  nb = B.bi.length / 5,
  names = G.meta.archetypes;
// ---- which block does a lot stand in?
const C = 100,
  NC = 480,
  cells = new Map(),
  box = new Float64Array(nb * 4);
for (let k = 0; k < nb; k++) {
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  const r = B.bi[k * 5 + 3];
  for (let i = B.ro[r]; i < B.ro[r + 1]; i++) {
    x0 = Math.min(x0, B.P[i * 3]);
    x1 = Math.max(x1, B.P[i * 3]);
    z0 = Math.min(z0, B.P[i * 3 + 1]);
    z1 = Math.max(z1, B.P[i * 3 + 1]);
  }
  box.set([x0, z0, x1, z1], k * 4);
  for (let j = Math.floor((z0 + 24000) / C); j <= (z1 + 24000) / C; j++)
    for (let i = Math.floor((x0 + 24000) / C); i <= (x1 + 24000) / C; i++) {
      const c = j * NC + i;
      let l = cells.get(c);
      if (!l) cells.set(c, (l = []));
      l.push(k);
    }
}
const ring = new Map(),
  poly = (k) => {
    let p = ring.get(k);
    if (!p) {
      const r = B.bi[k * 5 + 3];
      p = [];
      for (let i = B.ro[r]; i < B.ro[r + 1]; i++) p.push([B.P[i * 3], B.P[i * 3 + 1]]);
      ring.set(k, p);
    }
    return p;
  },
  own = new Int32Array(n).fill(-1),
  cnt = new Uint32Array(nb + 1);
for (let i = 0; i < n; i++) {
  const x = F[i * 9],
    z = F[i * 9 + 2];
  for (const k of cells.get(Math.floor((z + 24000) / C) * NC + Math.floor((x + 24000) / C)) || [])
    if (x > box[k * 4] && x < box[k * 4 + 2] && z > box[k * 4 + 1] && z < box[k * 4 + 3] && inPoly(poly(k), x, z)) {
      own[i] = k;
      cnt[k + 1]++;
      break;
    }
}
for (let k = 0; k < nb; k++) cnt[k + 1] += cnt[k];
const ord = new Uint32Array(cnt[nb]),
  pos = cnt.slice();
for (let i = 0; i < n; i++) if (own[i] >= 0) ord[pos[own[i]]++] = i;
const lost = own.reduce((s, k) => s + (k < 0 ? 1 : 0), 0);
console.log(`${n} lots in ${nb} blocks, ${lost} outside of any block, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
const jobs = [];
let a = 0;
for (let k = 0, s = 0; k < nb; k++) {
  s += (box[k * 4 + 2] - box[k * 4]) * (box[k * 4 + 3] - box[k * 4 + 1]) + 2000;
  if (s > 4e6 || k === nb - 1) {
    jobs.push({ from: a, to: k + 1 });
    a = k + 1;
    s = 0;
  }
}
const sh = {
    bi: sharedCopy(B.bi),
    ro: sharedCopy(B.ro),
    P: sharedCopy(B.P),
    L: sharedCopy(B.L),
    F: sharedCopy(F),
    lo: sharedCopy(cnt),
    ord: sharedCopy(ord),
  },
  R = await parallel(new URL('./lib/access-kernel.mjs', import.meta.url), jobs, {
    shared: sh,
    threads: +arg('threads', 20),
  }),
  cls = new Uint8Array(n).fill(255),
  gap = new Float32Array(n);
for (const r of R)
  for (let i = 0; i < r.gap.length; i++) {
    cls[r.cls[i * 2]] = r.cls[i * 2 + 1];
    gap[r.cls[i * 2]] = r.gap[i];
  }
fs.writeFileSync(build + '/access.u8', cls);
const sum = {},
  zone = {},
  type = {},
  inner = { yes: [0, 0, 0, 0, 0], no: [0, 0, 0, 0, 0] },
  wall = [0, 0, 0, 0, 0];
for (let i = 0; i < n; i++) {
  const c = cls[i];
  if (c > 4) continue;
  const q = unpackInfo(U[i * 3 + 2]),
    z = ZONE_LIST[q.zone].key,
    t = names[U[i * 3]];
  (zone[z] ||= [0, 0, 0, 0, 0])[c]++;
  (type[t] ||= [0, 0, 0, 0, 0])[c]++;
  inner[q.flags & BFLAG.INNER ? 'yes' : 'no'][c]++;
  sum[c] = (sum[c] || 0) + 1;
  if (c && gap[i] < 1.6) wall[c]++;
}
const pct = (l) => {
  const s = l.reduce((p, q) => p + q, 0);
  return l.map((v) => `${v} (${((100 * v) / s).toFixed(1)}%)`).join('  ');
};
console.log('all    ', pct([0, 1, 2, 3, 4].map((c) => sum[c] || 0)));
console.log('INNER  ', pct(inner.yes));
console.log('others ', pct(inner.no));
console.log('less than 1.6 m before the front:', wall.join(' '));
for (const [z, l] of Object.entries(zone).sort((p, q) => q[1][3] + q[1][4] - p[1][3] - p[1][4]))
  console.log(z.padEnd(12), pct(l));
if (arg('near')) {
  const [x, z, r] = arg('near').split(',').map(Number);
  for (let i = 0; i < n; i++)
    if (Math.hypot(F[i * 9] - x, F[i * 9 + 2] - z) < r)
      console.log(
        cls[i],
        names[U[i * 3]],
        F[i * 9].toFixed(1),
        F[i * 9 + 2].toFixed(1),
        'gap',
        gap[i].toFixed(1),
        unpackInfo(U[i * 3 + 2]).flags & 64 ? 'INNER' : '',
      );
}
const O = { lots: n, classes: sum, inner, wall, zone, type };
if (arg('doors')) {
  const m = +arg('doors'),
    pick = [[], [], [], [], []],
    many = [0, 1, 2, 3, 4].map((c) => sum[c] || 1);
  for (let i = 0; i < n; i++)
    if (cls[i] < 5) {
      const h = Math.imul(i ^ (i >>> 13), 2654435761) >>> 0;
      if (h / 4294967296 < m / 5 / many[cls[i]]) pick[cls[i]].push(i);
    }
  const by = new Map();
  for (const i of pick.flat()) {
    const l = by.get(own[i]);
    if (l) l.push(i);
    else by.set(own[i], [i]);
  }
  const dj = [...by].map(([k, want]) => ({ k, want })),
    X = (
      await parallel(new URL('./lib/access-doors-kernel.mjs', import.meta.url), dj, {
        shared: { ...sh, U: sharedCopy(U), names },
        threads: +arg('threads', 20),
      })
    ).flat();
  const est = (f) =>
      [0, 1, 2, 3, 4].map((c) => {
        const l = X.filter((q) => q[1] === c);
        return Math.round((l.filter(f).length / Math.max(1, l.length)) * (sum[c] || 0));
      }),
    line = (t, f) => {
      const e = est(f);
      (O.doors ||= {})[t] = e;
      console.log(
        t.padEnd(58),
        'about',
        e.reduce((p, q) => p + q, 0),
        ' by class',
        e.join(' '),
      );
    };
  console.log(X.length, 'lots built');
  line('lots with a garage door', (q) => q[4]);
  line('garage door, no way for a car to the front', (q) => q[4] && !q[8]);
  line('parked car on the lot', (q) => q[7]);
  line('parked car, no way for a car to the front', (q) => q[7] && !q[8]);
  line('shop front', (q) => q[5]);
  line('shop front that does not stand on a street', (q) => q[5] && q[1]);
  line('loading dock, no way for a car to the front', (q) => q[6] && !q[8]);
  line('a door with less than 1.3 m to the neighbour', (q) => q[3]);
  line('no side of the lot can be reached', (q) => !q[9]);
  line('main door on a side nobody reaches', (q) => q[10] === 1);
}
fs.writeFileSync(build + '/access.json', JSON.stringify(O));
console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`);
