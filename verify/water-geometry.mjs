// Checks the water mesh of a data set: no overlapping surfaces, no T junctions, equal levels on shared borders, banks that hold
// the water, river beds that are not above it, continuous levels.
//   node verify/water-geometry.mjs [--data public/data] [--list 8] [--fuzz 6]      --fuzz n: also n invented river systems (0 = none)
//   --build build/dev/<name>   checks the artifacts of stage 05 (rivers.json with terrain.f32 or terrain_raw.f32) instead of baked data
// Exit code 1 only for defects of the mesh itself (overlaps, cracks, NaN). Findings about the data are printed as notes for the
// owners of hydrology and terrain.
import fs from 'node:fs';
import { buildWater } from '../src/systems/water-geometry.js';
import { coplanar } from '../core/lint.js';
import { decodePack } from '../core/pack.js';
import { HeightField } from '../core/heightfield.js';
import { TILE_HB } from '../core/constants.js';
import { Rng } from '../core/rng.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  data = arg('data', 'public/data'),
  show = +arg('list', 8),
  r1 = (v) => +v.toFixed(1),
  r2 = (v) => +v.toFixed(2);
let bad = 0;
const note = (n, s, list = []) => {
  if (!n) return;
  console.log('note ' + s);
  for (const l of list.slice(0, show)) console.log('       ' + l);
};

/** Checks of the mesh alone. Prints one line per check (quiet: only failures) and returns the rim edges. */
function checkMesh(W, quiet) {
  const nt = W.idx.length / 3,
    nv = W.pos.length / 3,
    P = W.pos,
    I = W.idx,
    name = (t) => W.surfaces[W.tri[t]].id,
    head = (ok, s) => {
      if (!ok) bad++;
      if (!ok || !quiet) console.log((ok ? 'ok   ' : 'FAIL ') + s);
    };
  // 1. numbers
  let nan = 0;
  for (const a of [W.pos, W.flow, W.info, W.dir]) for (const v of a) if (!Number.isFinite(v)) nan++;
  head(!nan, `NaN or infinite values: ${nan}`);
  let down = 0;
  for (let t = 0; t < nt; t++) {
    const [a, b, c] = [I[t * 3] * 3, I[t * 3 + 1] * 3, I[t * 3 + 2] * 3];
    if ((P[b + 2] - P[a + 2]) * (P[c] - P[a]) - (P[b] - P[a]) * (P[c + 2] - P[a + 2]) < -1e-6) down++;
  }
  head(!down, `triangles that face down: ${down}`);
  // 2. lint: every triangle gets its own colour, so that two triangles of the same river count as well
  // (the open sea beyond 400 m triangles is a plain quadtree and is left out: the lint grid is not made for such sizes)
  {
    const size = (t) => {
        const v = [0, 1, 2].map((k) => I[t * 3 + k] * 3);
        return (
          Math.max(...v.map((i) => P[i])) -
          Math.min(...v.map((i) => P[i])) +
          Math.max(...v.map((i) => P[i + 2])) -
          Math.min(...v.map((i) => P[i + 2]))
        );
      },
      use = [];
    for (let t = 0; t < nt; t++) if (size(t) < 900) use.push(t);
    const m = use.length,
      col = new Uint8Array(m * 12),
      mat = new Uint8Array(m * 12),
      pos = new Float32Array(m * 9),
      idx = Uint32Array.from({ length: m * 3 }, (_, i) => i);
    for (let t = 0; t < m; t++)
      for (let k = 0; k < 3; k++) {
        const v = I[use[t] * 3 + k] * 3,
          o = t * 3 + k;
        for (let q = 0; q < 3; q++) pos[o * 3 + q] = P[v + q];
        col[o * 4] = t & 255;
        col[o * 4 + 1] = (t >> 8) & 255;
        col[o * 4 + 2] = (t >> 16) & 255;
      }
    const c = coplanar({ pos, idx, col, mat }, { gap: 0.012, minArea: 0.003, max: show });
    head(!c.pairs && !c.benign, `core/lint coplanar: ${c.pairs + c.benign} overlapping pairs, ${c.area} m2`);
    for (const w of c.worst) console.log('       ', JSON.stringify(w.at), w.area + ' m2', 'gap', w.gap);
  }
  // 3. any overlap in plan within 3 m of height, independent of slope
  {
    const C = 100,
      G = new Map(),
      T = [];
    for (let t = 0; t < nt; t++) {
      const v = [0, 1, 2].map((k) => I[t * 3 + k] * 3),
        p = v.map((i) => [P[i], P[i + 2]]),
        y = v.map((i) => P[i + 1]);
      T.push({ p, y0: Math.min(...y), y1: Math.max(...y) });
      const xs = p.map((q) => q[0]),
        zs = p.map((q) => q[1]);
      if (Math.max(...xs) - Math.min(...xs) > 400) {
        continue;
      }
      for (let j = Math.floor(Math.min(...zs) / C); j <= Math.floor(Math.max(...zs) / C); j++)
        for (let i = Math.floor(Math.min(...xs) / C); i <= Math.floor(Math.max(...xs) / C); i++) {
          const k = i + '|' + j;
          if (!G.has(k)) G.set(k, []);
          G.get(k).push(t);
        }
    }
    let n = 0,
      area = 0;
    const seen = new Set(),
      list = [];
    for (const c of G.values())
      for (let i = 0; i < c.length; i++)
        for (let j = i + 1; j < c.length; j++) {
          const a = T[c[i]],
            b = T[c[j]],
            k = c[i] * nt + c[j];
          if (a.y0 > b.y1 + 3 || b.y0 > a.y1 + 3 || seen.has(k)) continue;
          seen.add(k);
          const A = overlap(a.p, b.p);
          if (A > 0.02) {
            n++;
            area += A;
            list.push([A, `${name(c[i])} / ${name(c[j])} ${r2(A)} m2 at ${a.p[0].map(r1)}`]);
          }
        }
    list.sort((a, b) => b[0] - a[0]);
    head(!n, `overlaps in plan: ${n} pairs, ${r2(area)} m2`);
    for (const l of list.slice(0, show)) console.log('        ' + l[1]);
  }
  // 4. watertight: every inner edge is shared by two triangles with identical end points; what is left over is the rim of the water
  const key = (v) => P[v * 3] + ',' + P[v * 3 + 2],
    ids = new Map(),
    id = new Int32Array(nv),
    ys = [],
    steps = [],
    small = [];
  for (let v = 0; v < nv; v++) {
    const k = key(v),
      y = P[v * 3 + 1],
      l = ids.get(k) || [];
    let e = l.find((q) => Math.abs(q.y - y) < 3);
    if (!e) {
      if (l.length) steps.push(`${k} step ${r2(y - l[0].y)} m`);
      e = { y, i: ys.length };
      ys.push(y);
      l.push(e);
      ids.set(k, l);
    } else if (Math.abs(e.y - y) > 1e-3) small.push(`${k} step ${r2(e.y - y)} m`);
    id[v] = e.i;
  }
  head(!small.length, `shared border points with two different levels: ${small.length}`);
  for (const l of small.slice(0, show)) console.log('        ' + l);
  if (!quiet)
    note(
      steps.length,
      `${steps.length} shared vertices with a drop of 3 m or more between two waters (dams, falls)`,
      steps,
    );
  const E = new Map();
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      const a = I[t * 3 + k],
        b = I[t * 3 + ((k + 1) % 3)],
        i = id[a],
        j = id[b];
      if (i === j) continue;
      const e = i < j ? i * 4194304 + j : j * 4194304 + i,
        o = E.get(e);
      if (o) o.n++;
      else E.set(e, { n: 1, a, b, t });
    }
  let over = 0;
  const rim = [];
  for (const e of E.values())
    if (e.n > 2) over++;
    else if (e.n === 1) rim.push(e);
  head(!over, `edges used by more than two triangles: ${over}`);
  {
    // a rim vertex lying on another rim edge = T junction = pinhole
    const C = 50,
      G = new Map();
    for (const e of rim) {
      const x = P[e.a * 3],
        z = P[e.a * 3 + 2],
        k = Math.floor(x / C) + '|' + Math.floor(z / C);
      if (!G.has(k)) G.set(k, new Set());
      G.get(k).add(e.a);
      G.get(k).add(e.b);
    }
    let n = 0;
    const list = [];
    for (const e of rim) {
      const ax = P[e.a * 3],
        az = P[e.a * 3 + 2],
        bx = P[e.b * 3],
        bz = P[e.b * 3 + 2],
        ay = P[e.a * 3 + 1],
        l = Math.hypot(bx - ax, bz - az);
      if (l > 2000) continue;
      const s = new Set();
      for (let j = Math.floor(Math.min(az, bz) / C) - 1; j <= Math.floor(Math.max(az, bz) / C) + 1; j++)
        for (let i = Math.floor(Math.min(ax, bx) / C) - 1; i <= Math.floor(Math.max(ax, bx) / C) + 1; i++)
          for (const v of G.get(i + '|' + j) || []) s.add(v);
      for (const v of s) {
        const x = P[v * 3],
          z = P[v * 3 + 2],
          t = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (l * l);
        if (t * l < 0.005 || (1 - t) * l < 0.005 || Math.abs(P[v * 3 + 1] - ay) > 3) continue;
        const d = Math.abs((x - ax) * (bz - az) - (z - az) * (bx - ax)) / l;
        if (d < 0.003) {
          n++;
          list.push(`${r1(x)},${r1(z)} (${name(e.t)})`);
          break;
        }
      }
    }
    head(!n, `T junctions: ${n}`);
    for (const l of list.slice(0, show)) console.log('        ' + l);
  }
  return rim;
}
/** Area shared by two triangles in plan. */
function overlap(a, b) {
  const s = (q) => (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]);
  if (s(b) < 0) b = [b[0], b[2], b[1]];
  let q = a;
  for (let i = 0; i < 3 && q.length > 2; i++) {
    const o = b[i],
      e = b[(i + 1) % 3],
      nx = -(e[1] - o[1]),
      nz = e[0] - o[0],
      r = [];
    for (let j = 0; j < q.length; j++) {
      const c = q[j],
        d = q[(j + 1) % q.length],
        u = (c[0] - o[0]) * nx + (c[1] - o[1]) * nz,
        v = (d[0] - o[0]) * nx + (d[1] - o[1]) * nz;
      if (u >= 0) r.push(c);
      if (u >= 0 !== v >= 0) {
        const m = u / (u - v);
        r.push([c[0] + (d[0] - c[0]) * m, c[1] + (d[1] - c[1]) * m]);
      }
    }
    q = r;
  }
  let A = 0;
  for (let i = 1; i < q.length - 1; i++)
    A += (q[i][0] - q[0][0]) * (q[i + 1][1] - q[0][1]) - (q[i][1] - q[0][1]) * (q[i + 1][0] - q[0][0]);
  return Math.abs(A) / 2;
}

/** An invented river system: coast with a wavy shore and an island, a main river, tributaries that end in it, a stream that runs into
 *  the sea, a weir, canals that cross and share water, a moat (ring), a reservoir with a dam on the river, ponds; some broken records on top. */
function invent(seed) {
  const g = new Rng(seed),
    R = (a, b) => a + (b - a) * g.next(),
    n = 961,
    res = 50,
    w = [R(0, 6), R(0, 6), R(0, 6)],
    shoreZ = (x) => 9000 + 1800 * Math.sin(x / 5200 + w[0]) + 500 * Math.sin(x / 1300 + w[1]),
    up = (d) => 3 + d * 0.004 + Math.max(0, d - 9000) * 0.02,
    isl = [R(-9000, 9000), 15500, R(400, 1200), R(300, 900)],
    d = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = -24000 + i * res,
        z = -24000 + j * res,
        e = shoreZ(x) - z;
      d[j * n + i] =
        Math.abs(x - isl[0]) < isl[2] && Math.abs(z - isl[1]) < isl[3]
          ? 4
          : e > 0
            ? up(e)
            : Math.max(-30, -1 + e * 0.02);
    }
  const path = (x, z, dir, w0, w1, stop, wild) => {
    const p = [];
    let a = dir,
      q = R(0, 9),
      s = 0;
    for (let k = 0; k < 2400; k++) {
      const l = R(18, 45);
      a = dir + wild * Math.sin(s / 900 + q) + wild * 0.5 * Math.sin(s / 330 + q * 2);
      p.push({ x, z, s });
      if (stop(x, z)) break;
      x += Math.cos(a) * l;
      z += Math.sin(a) * l;
      s += l;
    }
    const S = p[p.length - 1].s || 1;
    let lv = Infinity;
    for (const o of p) {
      lv = Math.min(lv, Math.max(0, up(Math.max(0, shoreZ(o.x) - o.z)) - 3));
      o.level = lv;
      o.w = w0 + ((w1 - w0) * o.s) / S;
    }
    return p;
  };
  const main = path(
      R(-6000, 6000),
      -25700,
      Math.PI / 2,
      R(20, 60),
      R(120, 320),
      (x, z) => z > shoreZ(x) + 60,
      R(0.5, 1.2),
    ),
    dist = (l, x, z) => l.reduce((m, p) => Math.min(m, Math.hypot(p.x - x, p.z - z)), 1e9),
    rivers = [{ id: 'main', kind: 'river', pts: main }],
    lakes = [];
  {
    const k = Math.floor(main.length * 0.62),
      p = main[k],
      q = main[k - 1],
      l = Math.hypot(p.x - q.x, p.z - q.z);
    for (let i = 0; i < k; i++) main[i].level += 1.8;
    main.splice(k, 0, { ...p, x: p.x + ((q.x - p.x) * 2.5) / l, z: p.z + ((q.z - p.z) * 2.5) / l, level: q.level });
  } // weir
  for (let k = 0; k < 3; k++) {
    const m = main[Math.floor(main.length * R(0.2, 0.9))],
      s = g.next() < 0.5 ? -1 : 1,
      t = path(m.x + s * R(3000, 9000), m.z - R(1500, 6000), 0, 6, R(15, 60), () => false, 0).slice(0, 1),
      p = [],
      a = t[0],
      N = Math.ceil(Math.hypot(m.x - a.x, m.z - a.z) / 35);
    for (let i = 0; i <= N; i++) {
      const f = i / N,
        b = Math.sin(f * 7 + k) * 260 * Math.sin(f * Math.PI);
      p.push({
        x: a.x + (m.x - a.x) * f + b,
        z: a.z + (m.z - a.z) * f - b * 0.4,
        w: 5 + 40 * f * R(0.95, 1),
        level: m.level + (1 - f) * R(9.9, 10) + (g.next() < 0.3 ? 0.01 : 0),
      });
    }
    for (let i = 1; i < p.length; i++) p[i].level = Math.min(p[i].level, p[i - 1].level);
    rivers.push({ id: 'trib' + k, kind: k ? 'stream' : 'river', pts: p });
  }
  rivers.push({
    id: 'coastal',
    kind: 'stream',
    pts: path(
      R(9000, 15000) * (g.next() < 0.5 ? -1 : 1),
      R(-3000, 2000),
      Math.PI / 2,
      5,
      R(10, 40),
      (x, z) => z > shoreZ(x) + 20,
      0.4,
    ),
  });
  {
    const m = main[Math.floor(main.length * 0.86)],
      x1 = m.x + R(2500, 5000),
      z1 = m.z + R(-500, 500),
      c = (a, b, id, w2, lv) =>
        rivers.push({
          id,
          kind: 'canal',
          pts: Array.from({ length: 9 }, (_, i) => ({
            x: a[0] + ((b[0] - a[0]) * i) / 8,
            z: a[1] + ((b[1] - a[1]) * i) / 8,
            w: w2,
            level: lv,
          })),
        });
    c([m.x, m.z], [x1, z1], 'canal_a', 30, m.level + 0.2);
    const xc = (m.x + x1) / 2;
    c([xc, (m.z + z1) / 2 - 1500], [xc + 40, shoreZ(xc) + 80], 'canal_b', R(18, 50), 0.4);
    c([xc, (m.z + z1) / 2 - 1500], [xc + 1800, (m.z + z1) / 2 - 900], 'canal_c', 22, 0.4);
  }
  const ring = (cx, cz, rx, rz, k, wob) =>
      Array.from({ length: k }, (_, i) => {
        const a = (i / k) * Math.PI * 2,
          f = 1 + wob * Math.sin(a * 3 + seed);
        return [cx + Math.cos(a) * rx * f, cz + Math.sin(a) * rz * f];
      }),
    q = main[Math.floor(main.length * 0.3)],
    x = -9000;
  lakes.push(
    {
      id: 'moat',
      kind: 'moat',
      level: 6,
      poly: [
        [x, 0],
        [x + 500, 20],
        [x + 520, 380],
        [x - 10, 400],
      ],
      holes: [
        [
          [x + 50, 50],
          [x + 460, 60],
          [x + 470, 330],
          [x + 40, 350],
        ],
      ],
    },
    {
      id: 'pond',
      level: 12,
      poly: ring(12500, -8000, 160, 90, 28, 0.15),
      holes: [ring(12500 + R(-60, 60), -8000, 14, 11, 9, 0), ring(12700, -8000, 14, 11, 9, 0)],
    },
  );
  {
    const i0 = Math.floor(main.length * 0.3),
      lv = q.level + 14;
    for (let i = Math.max(0, i0 - 60); i < i0; i++) main[i].level = Math.max(main[i].level, lv);
    for (let i = 0; i < i0 - 60; i++) main[i].level = Math.max(main[i].level, lv);
    lakes.push({
      id: 'reservoir',
      kind: 'reservoir',
      level: lv,
      poly: ring(
        main[i0 - 26].x,
        main[i0 - 26].z,
        700,
        Math.max(300, Math.hypot(main[i0 - 26].x - q.x, main[i0 - 26].z - q.z) + 5),
        40,
        0.1,
      ),
    });
  }
  if (seed % 2)
    (rivers.push(
      { id: 'broken', kind: 'river', pts: [{ x: 1, z: NaN }] },
      { id: 'none' },
      {
        id: 'dots',
        kind: 'stream',
        pts: [
          { x: 15000, z: 0, level: 9, w: 8 },
          { x: 15000, z: 0, level: 9, w: 8 },
          { x: 15040, z: 3, w: 8 },
          { x: 15040, z: 60, level: 8, w: 400 },
          { x: 15010, z: 20, level: 8 },
        ],
      },
    ),
      lakes.push(
        {
          id: 'flat',
          level: 3,
          poly: [
            [0, 0],
            [1, 1],
          ],
        },
        { id: 'nolevel', poly: ring(0, 0, 50, 50, 8, 0) },
      ));
  return {
    H: new HeightField(d, n, res),
    R: {
      rivers,
      lakes,
      sea: { level: 0 },
      islands: [
        {
          id: 'isl',
          poly: [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ].map(([u, v]) => [isl[0] + u * isl[2], isl[1] + v * isl[3]]),
        },
      ],
      coast: Array.from({ length: 261 }, (_, i) => [-26000 + i * 200, shoreZ(-26000 + i * 200)]),
    },
    near: dist,
  };
}

// ---------------------------------------------------------------------------------------------- the data set
const build = arg('build', ''),
  R = JSON.parse(fs.readFileSync((build || data) + '/rivers.json', 'utf8'));
let H50,
  full = null;
if (build) {
  const f = ['terrain.f32', 'terrain_raw.f32'].map((n) => build + '/' + n).find((n) => fs.existsSync(n)),
    b = fs.readFileSync(f),
    d = new Float32Array(b.buffer, b.byteOffset, b.length / 4),
    n = Math.round(Math.sqrt(d.length)),
    m = (n - 1) / 5 + 1;
  full = new HeightField(d, n, 10);
  H50 = new HeightField(
    Float32Array.from({ length: m * m }, (_, i) => d[Math.floor(i / m) * 5 * n + (i % m) * 5]),
    m,
    50,
  );
  console.log('terrain ' + f);
} else {
  const p50 = decodePack(fs.readFileSync(data + '/height50.skt'));
  H50 = new HeightField(
    Float32Array.from(p50.arrays.h, (v) => p50.meta.h0 + v * p50.meta.hs),
    p50.meta.n,
    p50.meta.res,
  );
}
const tiles = new Map();
function H10(x, z) {
  if (full) return full.at(x, z);
  const tx = Math.floor((x + 24000) / 500),
    tz = Math.floor((z + 24000) / 500),
    k = tx + '_' + tz;
  let t = tiles.get(k);
  if (t === undefined) {
    const f = `${data}/tiles/${k}.skt`;
    t = null;
    if (fs.existsSync(f)) {
      const { meta, arrays: A } = decodePack(fs.readFileSync(f));
      t = new HeightField(
        Float32Array.from(A.h, (v) => meta.h0 + v * meta.hs),
        TILE_HB,
        10,
        tx * 500 - 24010,
        tz * 500 - 24010,
      );
    }
    tiles.set(k, t);
  }
  return t ? t.at(x, z) : H50.at(x, z);
}
const t0 = performance.now(),
  W = buildWater(R, H50),
  ms = performance.now() - t0,
  P = W.pos,
  name = (t) => W.surfaces[W.tri[t]].id;
console.log(
  `${W.surfaces.length} surfaces, ${P.length / 3} vertices, ${W.idx.length / 3} triangles, built in ${ms.toFixed(0)} ms`,
);
for (const w of W.warnings) console.log('note ' + w);
const rim = checkMesh(W, false);
// findings about the data: rim of the water that is not covered by terrain, dry rivers, uphill stretches
{
  let len = 0,
    open = 0;
  const list = [],
    len50 = { all: 0, open: 0 };
  for (const e of rim) {
    const ax = P[e.a * 3],
      az = P[e.a * 3 + 2],
      bx = P[e.b * 3],
      bz = P[e.b * 3 + 2],
      x = (ax + bx) / 2,
      z = (az + bz) / 2,
      l = Math.hypot(ax - bx, az - bz),
      y = (P[e.a * 3 + 1] + P[e.b * 3 + 1]) / 2;
    if (Math.abs(x) > 23990 || Math.abs(z) > 23990) continue;
    len += l;
    const d = y - H10(x, z);
    if (d > 0.02) {
      open += l;
      list.push([d * l, `${name(e.t)} ${r1(x)},${r1(z)}: ground ${r2(d)} m below the water over ${r1(l)} m`]);
    }
    len50.all += l;
    if (y - H50.at(x, z) > 0.02) len50.open += l;
  }
  list.sort((a, b) => b[0] - a[0]);
  note(
    open,
    `water rim above the ground (visible edge) on the 10 m grid: ${(open / 1000).toFixed(2)} of ${(len / 1000).toFixed(0)} km; on the 50 m grid ${(len50.open / 1000).toFixed(2)} km`,
    list.map((l) => l[1]),
  );
}
for (const r of W.rivers) {
  let len = 0,
    dry = 0,
    dry50 = 0,
    up = 0,
    at = null;
  for (let i = 1; i < r.P.length; i++) {
    const a = r.P[i - 1],
      b = r.P[i],
      l = b.s - a.s;
    if (Math.abs(b.x) > 23990 || Math.abs(b.z) > 23990 || Math.abs(a.x) > 23990 || Math.abs(a.z) > 23990) continue;
    if (b.y > a.y + 0.02) up += l;
    for (let q = 0; q < 4; q++) {
      const t = (q + 0.5) / 4,
        x = a.x + (b.x - a.x) * t,
        z = a.z + (b.z - a.z) * t,
        y = a.y + (b.y - a.y) * t;
      len += l / 4;
      if (H10(x, z) > y - 0.05) {
        dry += l / 4;
        at ??= [r1(x), r1(z)];
      }
      if (H50.at(x, z) > y - 0.05) dry50 += l / 4;
    }
  }
  const e = r.P[r.P.length - 1];
  console.log(
    `     ${String(r.id).padEnd(12)} ${r.kind.padEnd(7)} ${(len / 1000).toFixed(1).padStart(5)} km, level ${r2(r.P[0].y)} -> ${r2(e.y)}, bed above water on ${((dry / len) * 100).toFixed(1)} % (10 m grid)${at ? ' first at ' + at : ''}, ${((dry50 / len) * 100).toFixed(1)} % (50 m grid)${up ? `, runs uphill on ${up.toFixed(0)} m` : ''}${e.sea ? ', reaches the sea' : ''}`,
  );
}
// ---------------------------------------------------------------------------------------------- invented data
for (let i = 1; i <= +arg('fuzz', 6); i++) {
  const o = invent(i),
    was = bad,
    w = buildWater(o.R, o.H);
  checkMesh(w, true);
  console.log(
    `${bad === was ? 'ok   ' : 'FAIL '}invented rivers ${i}: ${w.surfaces.length} surfaces, ${w.idx.length / 3} triangles`,
  );
  if (process.argv.includes('--verbose')) for (const m of w.warnings) console.log('       ' + m);
}
process.exitCode = bad ? 1 : 0;
