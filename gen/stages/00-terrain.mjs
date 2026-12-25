// Stage 00: the land without its water. In: plan/landform.js, the courses of gen/lib/riverlines.mjs. Out: relief.f32 (4801 x 4801 heights, 10 m, land and sea bed), sea.u8 (1 = sea), coast.json
// Order of work, like nature did it: fan and terrace surfaces with their scarps, lowland, river floors on a 40 m grid; mountain ranges by erosion; the drainage network of the
// terraces; the same composition on 10 m with valleys and shore; the ranges carried on to 10 m; cliffs; level sites; closed hollows filled.
import { HM } from '../../core/constants.js';
import { Noise, clamp, smooth, lerp } from '../../core/noise.js';
import { hashStr } from '../../core/rng.js';
import { inPoly, bbox, catmull, resample, closestOnLine } from '../../core/geo.js';
import { parallel, sharedArr } from '../lib/parallel.mjs';
import { Heap } from '../lib/relief-erosion.mjs';
import {
  G,
  levelSites,
  siteAt,
  riverFloors,
  terraceSurface,
  lowlandSurface,
  landLines,
  shoreLine,
  islandShapes,
  shoreSegments,
  landPolygon,
} from '../lib/relief-plan.mjs';
import { easeSlopes, rocks, drainHollows } from '../lib/relief-ease.mjs';
import { riverLines } from '../lib/riverlines.mjs';
import { drainage } from '../lib/relief-valleys.mjs';
import * as P from '../../plan/masterplan.js';

const KERNEL = new URL('../lib/relief-kernel.mjs', import.meta.url),
  flat = (p) => new Float64Array(p.flatMap((q) => [q[0], q[1]]));
const pairs = (lines, f) => {
  const o = [];
  for (const l of lines)
    for (let i = 1; i < l.length; i++) o.push(l[i - 1][0], l[i - 1][1], l[i][0], l[i][1], ...f(l[i - 1], l[i]));
  return new Float64Array(o);
};

export async function run(ctx) {
  const n = HM.n,
    n40 = G.n40,
    sites = levelSites(),
    L = landLines(sites),
    f40 = () => sharedArr(Float32Array, n40 * n40),
    b40 = () => sharedArr(Uint8Array, n40 * n40),
    inRange = (x, z) => L.ranges.some((r) => inPoly(r.poly, x, z)),
    floors = riverFloors(inRange);
  let shore = shoreLine(() => 34),
    islands = islandShapes(shore),
    seg = shoreSegments(shore, islands);
  const isle = P.ISLANDS.filter((s) => s.kind === 'natural').map((s) => {
      const q = islands.find((i) => i.id === s.id);
      return {
        id: s.id,
        sea: true,
        front: [0, 0],
        h: s.h,
        poly: q.poly.map((p) => {
          const dx = p[0] - s.cx,
            dz = p[1] - s.cz,
            l = Math.hypot(dx, dz) || 1;
          return [p[0] + (dx / l) * 46, p[1] + (dz / l) * 46];
        }),
      };
    }),
    ranges = [...L.ranges, ...isle];
  const seaAt = (v) => P.SHORE_FORM[v].quay ?? 5,
    coastal = shore.line
      .slice(1)
      .map((p, i) => [
        p[0],
        p[1],
        shore.types[i] === 'cliff' ? 4 : shore.types[i] === 'beach' ? 4.6 : seaAt(shore.types[i]),
      ]);
  const far = new Float32Array(61 * 61);
  for (let j = 0; j < 61; j++)
    for (let i = 0; i < 61; i++) {
      let m = 1e9;
      for (let q = 0; q < seg.length; q += 12)
        m = Math.min(m, Math.hypot(seg[q] - G.x0 - i * 900, seg[q + 1] - G.x0 - j * 900));
      far[j * 61 + i] = Math.max(0, m - 2600);
    }
  const pack = (sh, is, sg) => ({
    land: flat(landPolygon(sh)),
    shore: sg,
    islands: is.map((q) => ({ id: q.id, h: q.h, natural: q.kind === 'natural', stack: !!q.stack, poly: flat(q.poly) })),
  });
  const benches = [];
  for (const f of L.floors)
    for (let i = 1; i < f.pts.length; i++) {
      const a = f.pts[i - 1],
        b = f.pts[i];
      benches.push(a[0], a[1], b[0], b[1], a[2], b[2], a[3], b[3], f.bench, L.floors.indexOf(f));
    }
  const D = {
    seed: P.CITY.seed,
    F: terraceSurface(floors, (x, z) => !inRange(x, z) && L.uplands.some((u) => inPoly(u.poly, x, z))),
    P: lowlandSurface(floors, coastal),
    far,
    lowMin: P.LOWLAND.min,
    city: P.CITY_SLOPE,
    valley: null,
    fans: null,
    ...pack(shore, islands, seg),
    uplands: L.uplands.map((u) => flat(u.poly)),
    rims: pairs(
      L.uplands.map((u) => u.rim),
      () => [],
    ),
    scarps: new Float64Array(L.scarps.flatMap((s) => [...pairs([s.pts], (a, b) => [a[2], b[2], s.sgn])])),
    forms: new Float64Array(L.forms.flatMap((f) => [...pairs([f.pts], () => [f.w, f.h])])),
    lanes: new Float64Array(P.FAIRWAYS.flatMap((f) => [...pairs([f.pts], () => [f.w, f.depth])])),
    benches: new Float64Array(benches),
    rivers: new Float64Array(
      floors.flatMap((r, id) => {
        const o = [];
        for (let i = 1; i < r.pts.length; i++) {
          const a = r.pts[i - 1],
            b = r.pts[i];
          o.push(a.x, a.z, b.x, b.z, a.y, b.y, a.h, b.h, a.l, b.l, a.r, b.r, a.lake ? 1 : 0, id);
        }
        return o;
      }),
    ),
    ranges: ranges.map((r) => ({ id: r.id, poly: flat(r.poly) })),
    crests: L.crests.map((c) => new Float64Array(c.pts.flat())),
    peaks: sites
      .filter((s) => s.kind === 'peak' && s.id !== 'lighthouse')
      .map((s) => ({ x: s.x, z: s.z, y: s.s.y, r: Math.hypot(s.u1 - s.u0, s.v1 - s.v0) / 2 + s.free })),
    b40: f40(),
    c40: f40(),
    d40: f40(),
    p40: f40(),
    z40: f40(),
    u40: f40(),
    s40: f40(),
    a40: f40(),
    k40: b40(),
    r40: b40(),
    m40: b40(),
  };
  ctx.log('surfaces ready');
  const rows = 46,
    bands = [];
  for (let j = 0; j < n40; j += rows) bands.push({ op: 'compose40', j0: j, nz: Math.min(rows, n40 - j) });
  await parallel(KERNEL, bands, { shared: D });
  const jobs = ranges
    .map((r, i) => {
      const b = bbox(r.poly),
        i0 = Math.max(0, Math.floor((b.x0 - G.x0) / 40) - 2),
        j0 = Math.max(0, Math.floor((b.z0 - G.x0) / 40) - 2),
        i1 = Math.min(n40 - 1, Math.ceil((b.x1 - G.x0) / 40) + 2),
        j1 = Math.min(n40 - 1, Math.ceil((b.z1 - G.x0) / 40) + 2);
      return {
        op: 'range',
        id: i + 1,
        sea: r.sea,
        front: r.front,
        h: r.h || 0,
        small: (i1 - i0) * (j1 - j0) < 12000,
        i0,
        j0,
        nx: i1 - i0 + 1,
        nz: j1 - j0 + 1,
      };
    })
    .sort((a, b) => b.nx * b.nz - a.nx * a.nz);
  D.e40 = seaBed(D, n40);
  ctx.log('base composed');
  await parallel(KERNEL, jobs, { shared: D });
  for (let k = 0; k < D.z40.length; k++) if (D.k40[k] !== 2 || !D.z40[k]) D.z40[k] = D.b40[k];
  // shore of the cape after its spurs and valleys, then the drainage of the terraces
  const land = (x, z) => {
    const u = clamp((x - G.x0) / 40, 0, n40 - 1.01),
      v = clamp((z - G.x0) / 40, 0, n40 - 1.01),
      k = Math.round(v) * n40 + Math.round(u);
    return D.k40[k] === 2 ? D.z40[k] : Math.max(0, D.b40[k]);
  };
  shore = shoreLine(land);
  islands = islandShapes(shore);
  seg = shoreSegments(shore, islands);
  Object.assign(D, pack(shore, islands, seg));
  const net = drainage(D, P, sites, P.CITY.seed);
  D.valley = new Float64Array([
    ...net.segs,
    ...P.VALLEYS.filter((v) => v.floor).flatMap((v, i) => [
      ...pairs([resample(catmull(v.pts, 40), 50)], (a, b) => [a[2], b[2], a[3], b[3], 0.42, 1e5 + i]),
    ]),
  ]);
  D.fans = net.fans;
  ctx.log(`ranges grown, ${net.lines.length} valleys, ${net.km.toFixed(0)} km`);
  const big = {
      ...D,
      T: sharedArr(Float32Array, n * n),
      out: sharedArr(Float32Array, n * n),
      dist: sharedArr(Float32Array, n * n),
      kind: sharedArr(Uint8Array, n * n),
      sea: sharedArr(Uint8Array, n * n),
      rid: sharedArr(Uint8Array, n * n),
      shoreT: sharedArr(Uint8Array, n * n),
    },
    tiles = [],
    S = 481;
  delete big.order;
  for (let j = 0; j < n; j += S)
    for (let i = 0; i < n; i += S)
      tiles.push({ op: 'compose', i0: i, j0: j, nx: Math.min(S, n - i), nz: Math.min(S, n - j) });
  await parallel(KERNEL, tiles, { shared: big });
  ctx.log('10 m composed');
  await parallel(
    KERNEL,
    jobs.map((j) => ({ ...j, op: 'refine' })),
    { shared: big },
  );
  ctx.log('ranges refined');
  const fin = [];
  for (let j = 0; j < n; j += 97) fin.push({ op: 'finish', j0: j, j1: Math.min(n, j + 97) });
  await parallel(KERNEL, fin, { shared: big });
  const T = big.out,
    W = big.sea;
  for (const s of sites) level(s, T, W, n);
  lakeBasin(T, n);
  gorge(T, floors, n);
  const rock = rocks(
      sites.filter((s) => s.kind === 'ledge'),
      P.LAKES.find((l) => l.dam)?.dam,
    ),
    eased = easeSlopes(T, (k) => W[k] || big.dist[k] < 160 || rock(k));
  ctx.log(`walls between surfaces turned into slopes: ${eased} cells`);
  const way = drainHollows(T, W, null, { outlets: riverCells(n) });
  if (way.cut) easeSlopes(T, (k) => W[k] || big.dist[k] < 160 || rock(k));
  ctx.log(`closed mountain valleys opened: ${way.cut}`);
  const pits = fillHollows(T, W, n);
  ctx.log(`sites levelled, hollows filled: ${pits.count} cells, deepest ${pits.deep.toFixed(1)} m`);
  for (let k = 0; k < T.length; k++)
    if (!W[k] && T[k] < 0.65 && big.dist[k] > 11) T[k] = 0.65;
    else if (!W[k] && T[k] < 0.05) T[k] = 0.05;
    else if (W[k] && T[k] > -0.15) T[k] = -0.15;
  ctx.writeArr('relief.f32', new Float32Array(T));
  ctx.writeArr('sea.u8', new Uint8Array(W));
  ctx.writeJSON('coast.json', {
    line: shore.line,
    types: shore.types,
    islands: islands.map((s) => ({ id: s.id, zh: s.zh, kind: s.kind, h: s.h, poly: s.poly })),
  });
  ctx.writeJSON('relief.json', {
    valleys: net.lines.map((l) => l.map((p) => p.map((v) => Math.round(v * 10) / 10))),
    rims: L.uplands.map((u) => ({ id: u.id, pts: u.rim.map((p) => p.slice(0, 2).map(Math.round)) })),
    scarps: L.scarps.map((s) => ({ id: s.id, pts: s.pts.map((p) => p.map(Math.round)) })),
    ranges: ranges.map((r) => ({ id: r.id, poly: r.poly.map((p) => p.slice(0, 2).map(Math.round)) })),
    islandTypes: Object.fromEntries(islands.map((s) => [s.id, s.types])),
  });
}

/** Sea bed on the 40 m grid without the creases between the influence of neighbouring shores. */
function seaBed(D, n) {
  let a = new Float32Array(n * n),
    w = new Float32Array(n * n);
  for (let k = 0; k < n * n; k++)
    if (D.p40[k] > 0) {
      a[k] = D.b40[k];
      w[k] = 1;
    }
  const pass = (src, step, r) => {
    const o = new Float32Array(n * n),
      other = step === 1 ? n : 1;
    for (let q = 0; q < n; q++) {
      let s = 0;
      for (let i = -r; i < n; i++) {
        if (i + r < n) s += src[q * other + (i + r) * step];
        if (i - r > 0) s -= src[q * other + (i - r - 1) * step];
        if (i >= 0) o[q * other + i * step] = s;
      }
    }
    return o;
  };
  for (let it = 0; it < 3; it++) {
    a = pass(pass(a, 1, 6), n, 6);
    w = pass(pass(w, 1, 6), n, 6);
    for (let k = 0; k < n * n; k++) {
      const q = Math.max(w[k], 1e-6);
      a[k] = w[k] > 1e-6 ? a[k] / q : 0;
      w[k] = D.p40[k] > 0 && w[k] > 1e-6 ? 1 : 0;
      if (it < 2) a[k] *= w[k];
    }
  }
  const e = sharedArr(Float32Array, n * n);
  e.set(a);
  return e;
}
/** Level ground for one site: a plane through the natural surface; outside the free margin the land may leave it by `s` metres per metre. */
function level(site, T, W, n) {
  const s = site.s,
    R = Math.hypot(site.u1 - site.u0, site.v1 - site.v0) / 2 + 330,
    i0 = Math.max(0, Math.floor((site.x - R + 24000) / 10)),
    i1 = Math.min(n - 1, Math.ceil((site.x + R + 24000) / 10)),
    j0 = Math.max(0, Math.floor((site.z - R + 24000) / 10)),
    j1 = Math.min(n - 1, Math.ceil((site.z + R + 24000) / 10));
  const each = (f) => {
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * n + i;
        if (!W[k]) f(k, siteAt(site, -24000 + i * 10, -24000 + j * 10));
      }
  };
  if (site.kind === 'gorge') return;
  let m = 0,
    y = 0;
  const cu = (site.u0 + site.u1) / 2,
    cv = (site.v0 + site.v1) / 2;
  each((k, q) => {
    if (q.d < 15) {
      m++;
      y += T[k];
    }
  });
  if (!m) return;
  y /= m;
  let gu = 0,
    gv = 0,
    su = 0,
    sv = 0;
  if (site.tilt) {
    each((k, q) => {
      if (q.d < 15) {
        const u = q.u - cu,
          v = q.v - cv;
        gu += u * (T[k] - y);
        su += u * u;
        gv += v * (T[k] - y);
        sv += v * v;
      }
    });
    gu /= su || 1;
    gv /= sv || 1;
    const g = Math.hypot(gu, gv);
    if (g > site.tilt) {
      gu *= site.tilt / g;
      gv *= site.tilt / g;
    }
  }
  if (site.kind === 'peak') {
    const a = [];
    each((k, q) => {
      if (q.d < 20) a.push(T[k]);
    });
    a.sort((p, q) => p - q);
    y = a[Math.floor(a.length * 0.8)];
  } else if (s.y !== undefined && site.kind !== 'level') y = s.y;
  const steep = site.kind === 'peak' || site.kind === 'ledge' ? 0.62 : site.kind === 'knoll' ? 0.16 : 0.24,
    free = site.free; // a peak is cut down to a platform, not built up
  each((k, q) => {
    const e = Math.max(0, q.d - free);
    if (site.kind === 'ledge' && q.v > site.v1) {
      const f = q.v - site.v1,
        a = Math.max(0, Math.abs(q.u) - (site.u1 + 16)),
        lo = y - s.fall * smooth(0, 24, f) - Math.max(0, f - 24) * 0.62;
      T[k] = clamp(
        T[k],
        lo - a * 0.62 - Math.max(0, f - 60),
        y - s.fall * smooth(2, 26, f) - Math.max(0, f - 26) * 0.18 + a * 0.62,
      );
      return;
    }
    const p =
        y +
        gu * clamp(q.u - cu, site.u0 - cu - 40, site.u1 - cu + 40) +
        gv * clamp(q.v - cv, site.v0 - cv - 40, site.v1 - cv + 40),
      t = T[k] - p,
      lim = e * steep * smooth(-30, 60, e) + Math.max(0, e - 110) ** 2 * 0.012;
    T[k] = p + (Math.abs(t) <= lim ? t : Math.sign(t) * lim);
  });
}
/** The basin of the reservoir as stage 05 floods it (same numbers as reservoir() in hydro-lakes.mjs), with banks that run on at the slope of a hillside: where its flat floor
 *  widens suddenly the cut would otherwise end in a wall. */
function lakeBasin(T, n) {
  const lk = P.LAKES.find((l) => l.dam);
  if (!lk) return;
  const L = riverLines()
      .flatMap((r) => r.pts)
      .filter((p) => p.lake),
    line = L.map((p) => [p.x, p.z]),
    N = new Noise(hashStr(lk.id)),
    b = bbox(line),
    M = 1300;
  const i0 = Math.max(0, Math.round((b.x0 - M + 24000) / 10)),
    j0 = Math.max(0, Math.round((b.z0 - M + 24000) / 10)),
    w = Math.min(n - 1, Math.round((b.x1 + M + 24000) / 10)) - i0 + 1,
    h = Math.min(n - 1, Math.round((b.z1 + M + 24000) / 10)) - j0 + 1,
    E = new Float32Array(w * h).fill(1e9),
    S = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = (i + i0) * 10 - 24000,
        z = (j + j0) * 10 - 24000,
        k = j * w + i;
      S[k] = 6.6 + 2 * N.fbm(x / 160 + 31, z / 160, 3);
      const q = closestOnLine(line, x, z);
      if (q.d > 760) continue;
      const bed = lerp(L[q.i].bed, L[Math.min(L.length - 1, q.i + 1)].bed, q.t),
        t = (q.i + q.t) / (L.length - 1),
        flat =
          24 +
          300 *
            smooth(0.08, 0.42, t) *
            (1 - smooth(0.7, 0.92, t)) *
            clamp(0.75 + 1.3 * N.fbm(x / 520, z / 520, 3), 0.2, 1.3);
      E[k] = bed + Math.max(0, q.d - flat) * 0.58 + Math.max(0, q.d - flat - (lk.level - bed) / 0.58) * 0.12;
    }
  const pass = (k, o, c) => {
      E[k] = Math.min(E[k], E[k + o] + S[k] * c);
    },
    R = Math.SQRT2; // lower envelope with limited slope
  for (let r = 0; r < 2; r++) {
    for (let j = 1; j < h - 1; j++)
      for (let i = 1; i < w - 1; i++) {
        const k = j * w + i;
        pass(k, -1, 1);
        pass(k, -w, 1);
        pass(k, -w - 1, R);
        pass(k, -w + 1, R);
      }
    for (let j = h - 2; j > 0; j--)
      for (let i = w - 2; i > 0; i--) {
        const k = j * w + i;
        pass(k, 1, 1);
        pass(k, w, 1);
        pass(k, w + 1, R);
        pass(k, w - 1, R);
      }
  }
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = (j + j0) * n + i + i0;
      T[k] = Math.min(T[k], E[j * w + i]);
    }
}
/** The rock gorge at the dam: a trough with walls that meet the crest of the dam and rise above it. */
function gorge(T, floors, n) {
  const D = P.LAKES.find((l) => l.dam)?.dam,
    s = P.SITES.dam;
  if (!D) return;
  const c = Math.cos(D.yaw),
    q = Math.sin(D.yaw);
  for (let j = Math.floor((D.z - 700 + 24000) / 10); j <= (D.z + 700 + 24000) / 10; j++)
    for (let i = Math.floor((D.x - 700 + 24000) / 10); i <= (D.x + 700 + 24000) / 10; i++) {
      const dx = -24000 + i * 10 - D.x,
        dz = -24000 + j * 10 - D.z,
        u = dx * c - dz * q,
        v = dx * q + dz * c,
        k = j * n + i,
        a = Math.abs(u),
        w = 1 - smooth(110, 420, Math.abs(v));
      if (w <= 0 || a > 520) continue;
      const y = s.floor + 4 * smooth(26, 70, a) + Math.max(0, a - s.half) * s.side,
        lo = a < 195 ? y : Math.min(y, s.top),
        hi = y + Math.max(0, a - 195) * 0.42 + Math.max(0, a - 330) * 2,
        t = clamp(T[k], lo, hi);
      T[k] = lerp(T[k], t, t > T[k] ? 1 - smooth(60, 170, Math.abs(v)) : w); // exact where the dam stands, further up the rock keeps its own shape
    }
}
/** 1 on every node a river or canal of the plan runs over. */
function riverCells(n) {
  const o = new Uint8Array(n * n);
  for (const r of riverLines())
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1],
        b = r.pts[i],
        m = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 8);
      for (let q = 0; q <= m; q++) {
        const u = Math.round((lerp(a.x, b.x, q / m) + 24000) / 10),
          v = Math.round((lerp(a.z, b.z, q / m) + 24000) / 10);
        if (u > 0 && v > 0 && u < n - 1 && v < n - 1) o[v * n + u] = 1;
      }
    }
  return o;
}
/** Fills closed hollows of the land up to their outlet: water runs off to the sea, the border of the map and the rivers and canals of the plan. A cell inside a hollow
 *  needs no heap, only the rising front does. */
function fillHollows(T, W, n) {
  const O = [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1],
    seen = new Uint8Array(n * n),
    h = new Heap(1 << 20),
    Q = new Int32Array(1 << 22);
  let count = 0,
    deep = 0;
  for (let k = 0; k < n * n; k++) {
    const i = k % n;
    if (W[k] || i === 0 || i === n - 1 || k < n || k >= n * (n - 1)) seen[k] = 1;
  }
  const river = riverCells(n);
  for (let k = 0; k < n * n; k++) if (river[k]) seen[k] = 1;
  for (let j = 1; j < n - 1; j++)
    for (let i = 1; i < n - 1; i++) {
      const k = j * n + i;
      if (seen[k]) continue;
      for (let o = 0; o < 8; o++) {
        const q = k + O[o];
        if (seen[q] === 1) {
          seen[q] = 2;
          h.push(T[q], q);
        }
      }
    }
  const visit = (k, y) => {
    let m = 0;
    Q[m++] = k;
    while (m) {
      const c = Q[--m];
      for (let o = 0; o < 8; o++) {
        const q = c + O[o];
        if (q < 0 || q >= n * n || seen[q]) continue;
        seen[q] = 2;
        if (T[q] <= y) {
          if (T[q] < y - 0.02) {
            count++;
            deep = Math.max(deep, y - T[q]);
          }
          T[q] = y;
          if (m < Q.length) Q[m++] = q;
          else h.push(y, q);
        } else h.push(T[q], q);
      }
    }
  };
  while (h.n) {
    const y = h.top;
    visit(h.pop(), y);
  }
  return { count, deep };
}
