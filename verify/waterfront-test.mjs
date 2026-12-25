// Checks the works between land and water (extras wfront, wfitem, wfdrape, holes) against the real city data.
//   node verify/waterfront-test.mjs [--build build/dev/<name>] [--base build] [--rect x0,z0,x1,z1]   exit code 1 when a check fails
// 1 freeboard: wall tops lie at least the reference height above the water   2 feet lie below the bed    3 pieces of one wall meet exactly, also over tile borders
// 4 no wall or paving in a carriageway, on a track, in a building; none through a deck   5 works stand on free ground, level steps at the water steps   6 dike paths above the terrain, shore covered
import { makeCtx } from '../gen/lib/ctx.mjs';
import { Env } from '../gen/lib/waterfront-env.mjs';
import { shoreLines } from '../gen/lib/waterfront-shore.mjs';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  R = arg('rect')?.split(',').map(Number) || null,
  build = arg('build', 'build');
const ctx = await makeCtx({
    build,
    base: arg('base', 'build'),
    data: 'public/data',
    region: R && { x0: R[0], z0: R[1], x1: R[2], z1: R[3] },
  }),
  W = ctx.readJSON('extras_wfront.json'),
  I = ctx.readJSON('extras_wfitem.json'),
  D = ctx.readJSON('extras_wfdrape.json'),
  rv = ctx.readJSON('rivers.json');
let bad = 0;
const check = (name, list, n, limit = 0) => {
    const ok = list.length <= limit;
    if (!ok) bad++;
    console.log(
      `${ok ? 'ok  ' : 'FAIL'} ${name}: ${list.length} of ${n}${
        list.length
          ? '   e.g. ' +
            list
              .slice(0, 4)
              .map((v) => v.join(' '))
              .join(' | ')
          : ''
      }`,
    );
  },
  f1 = (v) => Math.round(v * 100) / 100;
const N = 750,
  near = new Uint8Array(N * N),
  cl = (v) => Math.max(0, Math.min(N - 1, Math.floor((v + 24000) / 64)));
for (const o of [...W, ...I])
  for (let j = cl(o.z - 90); j <= cl(o.z + 90); j++)
    for (let i = cl(o.x - 90); i <= cl(o.x + 90); i++) near[j * N + i] = 1;
const env = new Env(ctx, (x0, z0, x1, z1) => {
    for (let j = cl(z0); j <= cl(z1); j++) for (let i = cl(x0); i <= cl(x1); i++) if (near[j * N + i]) return true;
    return false;
  }),
  T = env.T;
const MIN = { C: 0.95, T: 1.45, W: 1.5, S: 0.95, P: 1.75, Q: 1.95, A: 2.95, M: 1.9, F: 2.95 },
  free = [],
  foot = [],
  road = [],
  pierce = [],
  width = [],
  ends = new Map(),
  split = [],
  fill = [];
let nf = 0,
  n = 0,
  nu = 0,
  km = 0;
for (const r of W) {
  if ('LNKBOD'.includes(r.t)) continue;
  const p = r.p;
  let prev = null;
  for (let i = 0; i + 7 < p.length; i += 8) {
    n++;
    const a = p[i + 2] / 1000,
      x = r.x + p[i] / 100,
      z = r.z + p[i + 1] / 100,
      nx = Math.cos(a),
      nz = Math.sin(a),
      lv = p[i + 3] / 100,
      ft = p[i + 4] / 100,
      y = p[i + 5] / 100,
      B = p[i + 6] / 100;
    if (prev) km += Math.hypot(x - prev[0], z - prev[1]) / 1000;
    prev = [x, z];
    if (!r.u && y - lv < MIN[r.t] - 0.02) free.push([r.t, f1(x), f1(z), f1(y - lv)]);
    if (r.u) nu++;
    if (r.t !== 'F' && ft > Math.max(Math.min(lv - 0.8, T.at(x - nx * 3, z - nz * 3) - 0.3), lv - 19.9))
      foot.push([r.t, f1(x), f1(z), f1(ft - lv)]);
    if (!(B >= 0.25 && B < 9.2)) width.push([r.t, f1(x), f1(z), B]);
    for (const e of [0.1, B * 0.5, B - 0.06]) {
      const u = x + nx * e,
        v = z + nz * e;
      for (const o of env.things(u, v, u, v)) {
        if (!env.on(o, u, v, -0.15)) continue;
        if (!o.up)
          road.push([
            r.t + (r.u ? 'u' : ''),
            f1(u),
            f1(v),
            'kind',
            o.k ?? o.kind ?? '?',
            'e',
            f1(e),
            'B',
            f1(B),
            [0.3, 0.5, 1, 2].filter((m) => env.on(o, u, v, -m)).pop() ?? 0.15,
          ]);
        else if (env.y(o, u, v) - o.D < y && env.y(o, u, v) > lv)
          pierce.push([r.t + (r.u ? 'u' : ''), f1(u), f1(v), f1(env.y(o, u, v) - o.D - y)]);
      }
    }
  }
  // ground behind the wall (port aprons, fills): off everything, above the water
  if (r.e)
    for (let i = 0; i + 15 < p.length; i += 8) {
      const k = (i / 8) * 3,
        pos = (j, e) => {
          const a = p[j + 2] / 1000;
          return [r.x + p[j] / 100 + Math.cos(a) * e, r.z + p[j + 1] / 100 + Math.sin(a) * e];
        },
        B0 = p[i + 6],
        B1 = p[i + 14],
        E0 = Math.max(B0, r.e[k]),
        E1 = Math.max(B1, r.e[k + 3]);
      if (E0 <= B0 && E1 <= B1) continue;
      for (const [E, B, y, j] of [
        [E0, B0, r.e[k + 1], i],
        [E1, B1, r.e[k + 4], i + 8],
      ])
        if (E > B && y < p[j + 3] + 25) {
          const q = pos(j, E / 100 + 0.3);
          if (!env.things(...q, ...q).some((o) => !o.up && env.on(o, ...q, 0.2)))
            fill.push(['low', ...pos(j, E / 100).map(f1), y / 100]);
        }
      /* a road may lie as low */ const n = Math.ceil((Math.max(E0, E1) - Math.min(B0, B1)) / 300);
      for (let u = 1; u <= n; u++)
        for (const t of [0, 0.33, 0.67]) {
          nf++;
          const a = pos(i, (B0 + ((E0 - B0) * u) / n) / 100 - 0.05),
            b = pos(i + 8, (B1 + ((E1 - B1) * u) / n) / 100 - 0.05),
            x = a[0] + (b[0] - a[0]) * t,
            z = a[1] + (b[1] - a[1]) * t;
          if (env.things(x, z, x, z).some((o) => !o.up && env.on(o, x, z, -0.15))) fill.push([r.t, f1(x), f1(z)]);
        }
    }
  // both ends of a piece either end the wall (a, b) or continue in another piece with the same cross-section
  const m = p.length / 8 - 1;
  for (const [i, flag] of [
    [0, r.a],
    [m, r.b],
  ])
    if (!flag) {
      const k = [Math.round((r.x * 100 + p[i * 8]) / 2), Math.round((r.z * 100 + p[i * 8 + 1]) / 2)].join('_');
      const l = ends.get(k) || [];
      l.push({ r, s: p.slice(i * 8 + 3, i * 8 + 7) });
      ends.set(k, l);
    }
}
const all = [...ends.entries()],
  find = (k) => {
    const [a, b] = k.split('_').map(Number);
    let c = [];
    for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) c = c.concat(ends.get(`${a + i}_${b + j}`) || []);
    return c;
  };
let tb = 0;
for (const [k] of all) {
  const c = find(k);
  if (c.length < 2) {
    split.push([c[0].r.t, c[0].r.x, c[0].r.z, 'open end']);
    continue;
  }
  const [a, b] = c;
  if (Math.floor(a.r.x / 500) !== Math.floor(b.r.x / 500) || Math.floor(a.r.z / 500) !== Math.floor(b.r.z / 500)) tb++;
  if (a.s.some((v, i) => Math.abs(v - b.s[i]) > 1))
    split.push([a.r.t, a.r.x, a.r.z, 'step', a.s.join('/'), b.s.join('/')]);
}
console.log(
  `walls ${f1(km)} km, ${W.length} pieces, ${n} stations (${nu} below bridges), ${tb} joints at tile borders`,
);
check('wall top above the water by the reference height', free, n);
check('wall foot below the bed', foot, n);
check('width of the paving', width, n);
check('pieces of a wall meet', split, all.length);
check('no wall or paving on roads, lots, tracks', road, n * 3, 2);
check('ground behind the walls free and dry', fill, nf, 3);
check('no wall through a deck', pierce, n * 3);
// ---- single works
const stand = [],
  step = [],
  deck = [];
for (const o of I) {
  const c = Math.cos(o.a),
    s = Math.sin(o.a),
    at = (u, v) => [o.x + u * c + v * s, o.z - u * s + v * c];
  const box = { pump: [o.w, o.d], market: [30, 12], hut: [2.6, 2.6], guard: [2, 2], shower: [2.4, 2] }[o.k];
  if (box) {
    for (const [u, v] of [
      [0, 0],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ]) {
      const [x, z] = at((u * box[0]) / 2, (v * box[1]) / 2);
      if (env.things(x, z, x, z).some((q) => !q.up && env.on(q, x, z, -0.1))) {
        stand.push([o.k, f1(o.x), f1(o.z)]);
        break;
      }
    }
    if (o.k !== 'pump' && o.k !== 'market' && Math.abs(T.at(o.x, o.z) - o.y) > 0.1)
      stand.push([o.k, 'height', f1(o.x), f1(o.z)]);
  }
  if (['jetty', 'pier', 'boathouse', 'wstair', 'bstair', 'floodgate'].includes(o.k) && !o.lo) {
    const L = o.len && o.k !== 'floodgate' ? o.len : 3;
    for (let v = 0.5; v <= L; v += 3) {
      const [x, z] = at(0, v);
      if (env.things(x, z, x, z).some((q) => q.up && env.on(q, x, z, 0) && env.y(q, x, z) - q.D < o.y + 1.8)) {
        deck.push([o.k, f1(o.x), f1(o.z)]);
        break;
      }
    }
  }
}
const steps = [];
for (const r of rv.rivers || [])
  for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1],
      b = r.pts[i];
    if (!r.arm && a.level - b.level > 0.35 && Math.hypot(a.x - b.x, a.z - b.z) < 4)
      steps.push([(a.x + b.x) / 2, (a.z + b.z) / 2, a.level, b.level]);
  }
const works = I.filter((o) => ['weir', 'drop', 'sabo', 'fall', 'lock', 'floodgate'].includes(o.k));
for (const [x, z, a, b] of steps) {
  if (Math.max(Math.abs(x), Math.abs(z)) > 24000 || (R && (x < R[0] || x > R[2] || z < R[1] || z > R[3]))) continue;
  if (!works.some((o) => Math.hypot(o.x - x, o.z - z) < 3.5 && Math.abs(o.l1 - a) < 0.12 && Math.abs(o.l2 - b) < 0.12))
    step.push([f1(x), f1(z), f1(a), f1(b)]);
}
check('buildings of the shore on free ground', stand, I.length);
check('jetties, piers, stairs clear of bridges', deck, I.length);
const posts = I.filter((o) =>
  [
    'jetty',
    'pier',
    'bstair',
    'boathouse',
    'wstair',
    'tstair',
    'pump',
    'market',
    'crane',
    'hut',
    'guard',
    'golf',
  ].includes(o.k),
)
  .filter((o) => {
    const L = o.len && ['jetty', 'pier'].includes(o.k) ? o.len : 0;
    for (let v = 0; v <= L; v += 2) if (env.stands(o.x + Math.sin(o.a) * v, o.z + Math.cos(o.a) * v, 0.4)) return true;
    return false;
  })
  .map((o) => [o.k, f1(o.x), f1(o.z)]);
check('no column of a bridge or stair in the works', posts, I.length);
check('every step of the water has its weir or lock', step, steps.length);
const low = [],
  dr = [];
let nd = 0;
for (const r of W)
  if (r.t === 'D') {
    const p = r.p;
    for (let i = 0; i + 5 < p.length; i += 6) {
      nd++;
      const a = p[i + 2] / 1000,
        x = r.x + p[i] / 100,
        z = r.z + p[i + 1] / 100,
        y = p[i + 3] / 100;
      for (const e of [-1.8, 0, 1.8]) {
        const u = x + Math.cos(a) * e,
          v = z + Math.sin(a) * e;
        if (T.at(u, v) > y - 0.015) low.push([f1(u), f1(v), f1(T.at(u, v) - y)]);
        if (env.things(u, v, u, v).some((o) => !o.up && env.on(o, u, v, -0.1))) low.push([f1(u), f1(v), 'road']);
      }
    }
  }
check('dike path above the terrain and off the roads', low, nd * 3);
for (const d of D) {
  const p = d.p;
  let x = 0,
    z = 0;
  for (let i = 0; i < p.length; i += 2) {
    x += p[i];
    z += p[i + 1];
  }
  x = d.x + (x / p.length) * 0.02;
  z = d.z + (z / p.length) * 0.02;
  if (env.things(x, z, x, z).some((o) => !o.up && env.on(o, x, z, -0.3))) dr.push([d.k, f1(x), f1(z)]);
}
check('areas on the terrain off the roads and lots', dr, D.length);
// ---- every town shore has its wall: length of wall lines that stay open although nothing stands there
const cover = [],
  G = new Set();
for (const r of W)
  if (!'LNKBOD'.includes(r.t))
    for (let i = 0; i + 15 < r.p.length; i += 8)
      for (let k = 0; k <= 4; k++) {
        const x = r.x + (r.p[i] + ((r.p[i + 8] - r.p[i]) * k) / 4) / 100,
          z = r.z + (r.p[i + 1] + ((r.p[i + 9] - r.p[i + 1]) * k) / 4) / 100;
        G.add(Math.floor(x / 4) + '_' + Math.floor(z / 4));
      }
const S = shoreLines(rv, (a, b, c, d) => ctx.inRegion(a, b, c, d));
let all2 = 0;
for (const l of S.lines)
  for (let s = 5; s < l.L - 5; s += 10) {
    const q = l.at(s);
    if (
      'LNKBO-'.includes(q.ty) ||
      l.wet(s) ||
      l.wet(s - 4) ||
      l.wet(s + 4) ||
      Math.max(Math.abs(q.x), Math.abs(q.z)) > 23900 ||
      (R && (q.x < R[0] || q.x > R[2] || q.z < R[1] || q.z > R[3]))
    )
      continue;
    all2++;
    const i = Math.floor(q.x / 4),
      j = Math.floor(q.z / 4);
    let hit = false;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (G.has(i + a + '_' + (j + b))) hit = true;
    if (!hit) {
      const p = env.probe(q, -1.5, 3, 2);
      if (!p.hit) cover.push([q.ty, f1(q.x), f1(q.z)]);
    }
  }
check('shores that need a wall have one', cover, all2, Math.ceil(all2 * 0.004));
console.log(bad ? `${bad} check(s) failed` : 'all checks passed');
process.exit(bad ? 1 : 0);
