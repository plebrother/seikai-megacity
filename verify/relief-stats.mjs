// Measures the relief of stage 00 against the reference (docs/reference/terrain-rivers.md) and exits with 1 when a number is out of range.
//   node verify/relief-stats.mjs [--build build]
import fs from 'node:fs';
import { HM } from '../core/constants.js';
import { inPoly, closestOnLine } from '../core/geo.js';
import { Heap } from '../gen/lib/relief-erosion.mjs';
import { levelSites, siteAt, landLines } from '../gen/lib/relief-plan.mjs';
import { riverLines } from '../gen/lib/riverlines.mjs';
import * as P from '../plan/masterplan.js';

const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i < 0 ? d : process.argv[i + 1];
  },
  dir = arg('build', 'build'),
  n = HM.n,
  H = 24000;
const load = (f, T) => {
    const b = fs.readFileSync(`${dir}/${f}`);
    return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  },
  json = (f) => JSON.parse(fs.readFileSync(`${dir}/${f}`)),
  T = load('relief.f32', Float32Array),
  S = load('sea.u8', Uint8Array),
  coast = json('coast.json'),
  info = json('relief.json');
let bad = 0;
const say = (name, v, lo, hi, unit = '', d = 1) => {
  const ok = v >= lo && v <= hi;
  if (!ok) bad++;
  console.log(
    `${ok ? 'ok ' : 'BAD'} ${name.padEnd(58)} ${v.toFixed(d).padStart(8)}${unit}   (${lo} to ${hi === Infinity ? 'any' : hi}${unit})`,
  );
};
const X = (k) => (k % n) * 10 - H,
  Z = (k) => Math.floor(k / n) * 10 - H,
  at = (x, z) => T[Math.round((z + H) / 10) * n + Math.round((x + H) / 10)],
  median = (a, q = 0.5) => {
    a.sort((x, y) => x - y);
    return a[Math.floor(q * (a.length - 1))];
  };
let nan = 0;
for (let k = 0; k < T.length; k++) if (!(T[k] > -400 && T[k] < 2500)) nan++;
say('cells without a usable height', nan, 0, 0, '', 0);

// ---- regions: 1 terrace, 2 lowland, 3 mountains, 4 cape, 5 hills; 0 = sea, islands, valley floors of the big rivers
const sites = levelSites(),
  lines = landLines(sites),
  reg = new Uint8Array(n * n),
  fill = (poly, f) => {
    const m = poly.length;
    for (let j = 0; j < n; j++) {
      const z = j * 10 - H + 1e-3,
        xs = [];
      for (let i = 0, k = m - 1; i < m; k = i++) {
        const a = poly[i],
          b = poly[k];
        if (a[1] > z !== b[1] > z) xs.push(a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]));
      }
      xs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < xs.length; q += 2)
        for (
          let i = Math.max(0, Math.ceil((xs[q] + H) / 10));
          i <= Math.min(n - 1, Math.floor((xs[q + 1] + H) / 10));
          i++
        )
          f(j * n + i);
    }
  };
fill([...coast.line, [31000, -31000], [-31000, -31000]], (k) => {
  reg[k] = 2;
});
for (const u of lines.uplands)
  fill(u.poly, (k) => {
    if (reg[k]) reg[k] = 1;
  });
for (const r of lines.ranges)
  fill(r.poly, (k) => {
    if (reg[k]) reg[k] = r.id === 'nw' || r.id === 'n' ? 3 : r.id === 'w' ? (Z(k) > 4500 && X(k) > -20300 ? 4 : 3) : 5;
  });
fill(
  [
    [-20500, 5500],
    [-13200, 5500],
    [-13200, 11000],
    [-20500, 11000],
  ],
  (k) => {
    if (reg[k] === 1 || reg[k] === 2) reg[k] = 6;
  },
);
for (let k = 0; k < n * n; k++) if (S[k]) reg[k] = 0; // 6: city slope of the cape
const slope = (k) => (Math.atan(Math.hypot(T[k + 1] - T[k - 1], T[k + n] - T[k - n]) / 20) * 180) / Math.PI,
  bins = Array.from({ length: 7 }, () => new Float64Array(18)),
  inner = (k) => {
    const i = k % n,
      j = (k - i) / n;
    return i > 1 && j > 1 && i < n - 2 && j < n - 2;
  },
  over = [0, 0, 0, 0, 0, 0, 0],
  area = [0, 0, 0, 0, 0, 0, 0],
  O8 = [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1];
for (let k = 0; k < n * n; k++) {
  if (!reg[k] || !inner(k)) continue;
  const s = slope(k),
    r = reg[k];
  area[r]++;
  bins[r][Math.min(17, Math.floor(s / 5))]++;
  if (s > 8) over[r]++;
}
const NAME = ['', 'terraces', 'lowland', 'mountains', 'cape', 'hills', 'city slope'];
console.log('share of the area by slope, steps of 5 deg');
for (let r = 1; r < 7; r++)
  console.log(
    `   ${NAME[r].padEnd(11)} ${(area[r] / 1e4).toFixed(0).padStart(4)} km2  ${[...bins[r]]
      .slice(0, 12)
      .map((v) => ((v / area[r]) * 100).toFixed(1).padStart(5))
      .join('')}`,
  );
const share = (r, a, b = 18) => {
    let s = 0;
    for (let q = a; q < b; q++) s += bins[r][q];
    return (s / area[r]) * 100;
  },
  mode = (r) => {
    const m = new Float64Array(60);
    for (let k = 0; k < n * n; k += 3) if (reg[k] === r && inner(k)) m[Math.min(59, Math.round(slope(k)))]++;
    let b = 0,
      v = 0;
    for (let q = 5; q < 55; q++) {
      const s = m[q - 2] + m[q - 1] + m[q] + m[q + 1] + m[q + 2];
      if (s > v) {
        v = s;
        b = q;
      }
    }
    return b;
  };

say('terraces: area steeper than 8 deg', (over[1] / area[1]) * 100, 3, 15, ' %');
const cells = [],
  dens = [0, 0];
for (let j = 0; j + 50 < n; j += 50)
  for (let i = 0; i + 50 < n; i += 50) {
    let lo = 1e9,
      hi = -1e9,
      m = 0;
    for (let v = 0; v <= 50; v += 2)
      for (let u = 0; u <= 50; u += 2) {
        const k = (j + v) * n + i + u;
        if (reg[k] !== 1) continue;
        m++;
        lo = Math.min(lo, T[k]);
        hi = Math.max(hi, T[k]);
      }
    if (m > 600) cells.push(hi - lo);
  }
say('terraces: relief in 500 m cells, median', median(cells), 10, 25, ' m');
say('terraces: relief in 500 m cells, upper decile', median(cells, 0.9), 12, 40, ' m');
let km = 0;
const count = (x, z) =>
  Math.abs(x) < H && Math.abs(z) < H && reg[Math.round((z + H) / 10) * n + Math.round((x + H) / 10)] === 1;
for (const l of info.valleys)
  for (let i = 1; i < l.length; i++)
    if (count(l[i][0], l[i][1])) km += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]) / 1000;
for (const r of riverLines())
  if (!r.arm && r.kind !== 'canal')
    for (let i = 1; i < r.pts.length; i++)
      if (count(r.pts[i].x, r.pts[i].z))
        km += Math.hypot(r.pts[i].x - r.pts[i - 1].x, r.pts[i].z - r.pts[i - 1].z) / 1000;
say('terraces: valleys per km2', km / (area[1] / 1e4), 0.5, 1, ' km', 2);
const low = [];
for (let k = 0; k < n * n; k += 3)
  if (reg[k] === 2 && Z(k) > 2500 && X(k) > -2500 && X(k) < 14500 && T[k] > 0.6) low.push(T[k]);
say('lowland of the bay: median height', median(low), 1, 3, ' m', 2);
say('lowland of the bay: 95 % lie below', median(low, 0.95), 2, 6, ' m', 2);
say('mountains: most frequent slope', mode(3), 30, 38, ' deg', 0);
say('mountains: steeper than 45 deg', share(3, 9), 0, 3, ' %', 2);
say('mountains: steeper than 30 deg', share(3, 6), 25, 80, ' %');
say('cape: steeper than 15 deg', share(4, 3), 60, 100, ' %');
say('cape: steeper than 45 deg', share(4, 9), 0, 3, ' %', 2);
let top = 0;
for (let k = 0; k < n * n; k++) if (reg[k] === 4) top = Math.max(top, T[k]);
say('cape: highest point', top, 450, 560, ' m', 0);
const front = [];
for (const [x, z, dx, dz] of [
  [-17.8, -11.95, -0.5, -0.87],
  [-16, -12.45, -0.5, -0.87],
  [-12.6, -14.9, -0.85, -0.5],
  [-6.4, -19, 0.1, -1],
]) {
  let m = 0;
  for (let q = 1500; q <= 2700; q += 50)
    for (let w = -600; w <= 600; w += 50) m = Math.max(m, at(x * 1000 + dx * q + dz * w, z * 1000 + dz * q - dx * w));
  front.push(m - at(x * 1000, z * 1000));
}
say(
  'front of the ranges: rise within 2.7 km, mean of 4 profiles',
  front.reduce((a, b) => a + b) / 4,
  250,
  700,
  ' m',
  0,
);

// ---- shore: rise over the first metres of land, by kind
const kinds = {};
const L = coast.line;
for (let i = 1; i < L.length; i++) {
  const a = L[i - 1],
    b = L[i],
    l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (l < 25 || Math.abs(a[0]) > 23700 || Math.abs(b[0]) > 23700) continue;
  const nx = (b[1] - a[1]) / l,
    nz = -(b[0] - a[0]) / l,
    x = (a[0] + b[0]) / 2,
    z = (a[1] + b[1]) / 2,
    q = (kinds[coast.types[i - 1]] ||= { near: [], far: [], sea: [] });
  q.near.push(at(x + nx * 15, z + nz * 15));
  q.far.push(at(x + nx * 35, z + nz * 35));
  q.sea.push(-at(x - nx * 40, z - nz * 40));
}
for (const t in kinds) {
  const q = kinds[t];
  if (t === 'beach') {
    say('beach: fall of the foreshore, 1 in', 20 / Math.max(0.01, median(q.far) - median(q.near)), 10, 30, '', 0);
    say('beach: depth 40 m out', median(q.sea), 0.5, 3, ' m');
  } else if (t === 'cliff') say('cliff: height 35 m from the water', median(q.far), 12, 60, ' m');
  else if (t !== 'rock') {
    say(`${t}: height behind the quay`, median(q.near), 2.5, 3.6, ' m', 2);
    say(`${t}: depth in front of it`, median(q.sea), 4, 16, ' m');
  }
}

// ---- level sites, closed hollows, reservoir, lowest land, rivers
let worst = 0,
  name = '',
  off = 0;
for (const s of sites) {
  if (['gorge', 'ledge', 'peak', 'knoll'].includes(s.kind)) continue;
  const R = Math.hypot(s.u1 - s.u0, s.v1 - s.v0) / 2 + 40,
    h = [];
  for (let z = s.z - R; z <= s.z + R; z += 10)
    for (let x = s.x - R; x <= s.x + R; x += 10) {
      const k = Math.round((z + H) / 10) * n + Math.round((x + H) / 10);
      if (siteAt(s, X(k), Z(k)).d > 20 || S[k] || S[k + 1] || S[k - 1] || S[k + n] || S[k - n]) continue;
      h.push(Math.tan((slope(k) * Math.PI) / 180) * 100);
    }
  if (!h.length) continue;
  const m = median(h, 0.98);
  if (m > 2) {
    off++;
    console.log(`   ${s.id}: ${m.toFixed(1)} %`);
  }
  if (m > worst) {
    worst = m;
    name = s.id;
  }
}
say(`level sites: steepest ground (98 %, ${name})`, worst, 0, 2, ' %', 2);
const lake = P.LAKES.find((l) => l.dam),
  D = lake.dam,
  dam = (x, z) => {
    const c = Math.cos(D.yaw),
      s = Math.sin(D.yaw),
      u = (x - D.x) * c - (z - D.z) * s,
      v = (x - D.x) * s + (z - D.z) * c;
    return Math.abs(u) < D.width / 2 + 5 && Math.abs(v) < 12;
  };
{
  const seen = new Uint8Array(n * n),
    start = Math.round((lake.seed[1] + H) / 10) * n + Math.round((lake.seed[0] + H) / 10),
    Q = [];
  for (const [i, j] of [
    [0, 0],
    [1, 1],
  ])
    Q.push(start + j * n + i);
  for (const p of riverLines().find((r) => r.id === 'sumikawa').pts)
    if (p.lake && Math.hypot(p.x - D.x, p.z - D.z) > 60)
      Q.push(Math.round((p.z + H) / 10) * n + Math.round((p.x + H) / 10));
  let m = 0,
    out = 0;
  for (const k of Q) seen[k] = 1;
  for (let h = 0; h < Q.length && !out; h++) {
    const k = Q[h],
      x = X(k),
      z = Z(k);
    if (T[k] < lake.level) m++;
    if (z > D.z + 250 || Math.abs(x) > H - 20 || z < -H + 20) {
      if (z > D.z + 250) out = 1;
      continue;
    }
    for (let o = 0; o < 4; o++) {
      const q = k + O8[o];
      if (!seen[q] && T[q] < 153 && !dam(X(q), Z(q))) {
        seen[q] = 1;
        Q.push(q);
      }
    }
  }
  say('reservoir: leaks below 153 m past the dam', out, 0, 0, '', 0);
  say('reservoir: water surface', m / 1e4, 0.5, 4, ' km2', 2);
}
{
  // hollows: priority flood from the sea, the map edge and the rivers and canals that stage 05 cuts in
  const F = T.slice(),
    seen = new Uint8Array(n * n),
    h = new Heap(1 << 20);
  for (let k = 0; k < n * n; k++) if (S[k] || !inner(k)) seen[k] = 1;
  for (const r of riverLines())
    for (let i = 1; i < r.pts.length; i++)
      for (let q = 0; q <= 8; q++) {
        const x = r.pts[i - 1].x + ((r.pts[i].x - r.pts[i - 1].x) * q) / 8,
          z = r.pts[i - 1].z + ((r.pts[i].z - r.pts[i - 1].z) * q) / 8;
        if (Math.max(Math.abs(x), Math.abs(z)) < H - 30)
          seen[Math.round((z + H) / 10) * n + Math.round((x + H) / 10)] = 1;
      }
  for (let k = 0; k < n * n; k++) if (seen[k] && inner(k) ? O8.some((o) => !seen[k + o]) : !inner(k)) h.push(T[k], k);
  while (h.n) {
    const k = h.pop(),
      i = k % n;
    for (let o = 0; o < 8; o++) {
      const q = k + O8[o];
      if (q < 0 || q >= n * n || seen[q] || Math.abs((q % n) - i) > 1) continue;
      seen[q] = 1;
      if (F[q] < F[k]) F[q] = F[k];
      h.push(F[q], q);
    }
  }
  let m = 0,
    deep = 0,
    w = 0;
  for (let k = 0; k < n * n; k++) {
    const d = F[k] - T[k];
    if (d > 1) m++;
    if (d > deep) {
      deep = d;
      w = k;
    }
  }
  say('closed hollows deeper than 1 m, cells', m, 0, 0, '', 0);
  if (deep > 0.5) console.log(`   deepest ${deep.toFixed(1)} m at ${X(w)}, ${Z(w)}`);
}
{
  let lo = 1e9,
    m = 0;
  for (let k = 0; k < n * n; k++)
    if (!S[k] && inner(k) && T[k] < 0.6) {
      let near = false;
      for (let v = -2; v <= 2 && !near; v++)
        for (let u = -2; u <= 2; u++)
          if (S[k + v * n + u]) {
            near = true;
            break;
          }
      if (!near) {
        m++;
        lo = Math.min(lo, T[k]);
      }
    }
  say('land below 0.6 m away from the shore, cells', m, 0, 0, '', 0);
}
{
  let m = 0,
    all = 0,
    w = '';
  for (const r of riverLines()) {
    if (r.arm || r.kind === 'canal') continue;
    for (let i = 4; i < r.pts.length - 4; i += 4) {
      const p = r.pts[i],
        dx = r.pts[i + 1].x - r.pts[i - 1].x,
        dz = r.pts[i + 1].z - r.pts[i - 1].z,
        l = Math.hypot(dx, dz) || 1;
      if (Math.max(Math.abs(p.x), Math.abs(p.z)) > 23700 || p.lake) continue;
      all++;
      for (const [g, f] of [
        [1, p.flL],
        [-1, p.flR],
      ]) {
        let t = -1e9;
        for (const d of [10, 25, 50, 80, 120]) {
          const e = g * (p.w / 2 + f + d);
          t = Math.max(t, at(p.x + (dz / l) * e, p.z - (dx / l) * e));
        }
        if (t < p.level + 0.3 && t > 0.7) {
          m++;
          w = `${r.id} ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`;
        }
      }
    }
  }
  say(`rivers above their banks (${w || 'none'})`, (m / all) * 50, 0, 1, ' %', 2);
}
console.log(bad ? `${bad} numbers out of range` : 'all numbers in range');
process.exit(bad ? 1 : 0);
