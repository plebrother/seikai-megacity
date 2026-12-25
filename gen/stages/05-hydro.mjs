// Stage 05: puts the water into the relief. Courses come from gen/lib/riverlines.mjs, cross-sections from hydro-carve.mjs, standing water from hydro-lakes.mjs.
// In: relief.f32, sea.u8, coast.json. Out: terrain_raw.f32, water_mask.u8 (1 sea, 2 river or stream, 3 lake, 4 canal), water_level.f32 (NaN on land), rivers.json,
// extras banks (river pieces), hydroworks (weirs, gates, pumps, locks, stones, jetties), bars (gravel), coast
import { HM, WORLD } from '../../core/constants.js';
import { Noise, clamp } from '../../core/noise.js';
import { Rng, hashN, hashStr } from '../../core/rng.js';
import { bbox, inPoly, segInt, closestOnLine } from '../../core/geo.js';
import { riverLines } from '../lib/riverlines.mjs';
import { carve, settle, cellOf } from '../lib/hydro-carve.mjs';
import { reservoir, dig, pondShape, moatShape, causeway, crescent, landAround } from '../lib/hydro-lakes.mjs';
import { structures, bars, arcs, dirAt } from '../lib/hydro-works.mjs';
import { obstacles, inBox } from '../lib/obstacles.mjs';
import { drainHollows, easeSlopes, rocks } from '../lib/relief-ease.mjs';
import * as P from '../../plan/masterplan.js';

/** A river that runs into the sea ends 30 to 90 m beyond the real coast line. */
function toSea(r, coast, S) {
  if (r.joins) return;
  const p = r.pts,
    wet = (q) => Math.abs(q.x) < WORLD.half && Math.abs(q.z) < WORLD.half && S[cellOf(q.x, q.z)] === 1;
  if (Math.abs(p[p.length - 1].x) > WORLD.half) return;
  let i = p.length >> 1;
  for (let hit = false; i < p.length && !hit; i++)
    for (let j = 1; j < coast.length && !hit; j++)
      hit = !!segInt([p[i - 1].x, p[i - 1].z], [p[i].x, p[i].z], coast[j - 1], coast[j]);
  if (i < p.length) p.length = i;
  const last = p[p.length - 1],
    [dx, dz] = dirAt(p, p.length - 1),
    e = clamp(last.w * 0.4, 30, 90);
  for (let g = 0; g < 40; g++) {
    const q = p[p.length - 1],
      d = Math.min(36, e);
    p.push({ ...q, x: +(q.x + dx * d).toFixed(2), z: +(q.z + dz * d).toFixed(2) });
    const a = p[p.length - 1];
    if (wet(a) && closestOnLine(coast, a.x, a.z).d > e * 0.6) break;
  }
}
/** Brooks that run into the reservoir reach its level at the shore. */
function toLake(r, lake) {
  const ring = [...lake.poly, lake.poly[0]],
    main = r.pts.some((q) => q.lake),
    p = main ? r.pts.slice(0, r.pts.findIndex((q, i) => q.lake && !r.pts[i + 1].lake) + 1) : r.pts,
    i = p.findIndex((q) => inPoly(lake.poly, q.x, q.z) || closestOnLine(ring, q.x, q.z).d < q.w / 2 + 4);
  if (i < 1 || (!main && !inPoly(lake.poly, p[p.length - 1].x, p[p.length - 1].z))) return;
  const s = arcs(p),
    h = Math.max(0, p[i - 1].level - lake.level - 0.05),
    R = Math.max(300, h * 30);
  p.forEach((q, k) => {
    const d = k >= i ? q.level - lake.level : h * clamp(1 - (s[i - 1] - s[k]) / R, 0, 1);
    q.level = +(q.level - d).toFixed(3);
    if (k < i || !main) q.bed = +(q.bed - d).toFixed(2);
    if (k >= i) q.lake = 1;
    if (k) q.level = Math.min(q.level, p[k - 1].level);
  });
}
/** Old loops of the free rivers, outside the dikes: { poly, level }. */
function oxbows(rivers, T, W, OB) {
  const out = [],
    CAP = { sumikawa: 3, azuma: 5, ayase: 2 };
  for (const r of rivers) {
    if (!CAP[r.id]) continue;
    const p = r.pts,
      s = arcs(p),
      rng = new Rng(hashN(P.CITY.seed, hashStr(r.id + 'oxbow'))),
      cand = [];
    let n = 0;
    for (let i = 20; i < p.length - 20; i++) {
      const q = p[i],
        sd = q.flL > q.flR ? 1 : -1;
      if ((q.cs !== 'levee' && q.cs !== 'valley') || q.level < 6 || q.w < 20) continue;
      const [dx, dz] = dirAt(p, i);
      for (const k of [sd, -sd]) {
        const w = clamp(q.w * 0.5, 22, 46),
          R = w * 2.3,
          mg = k > 0 ? q.mgL : q.mgR,
          d = q.w / 2 + mg + 24 + R * 0.55,
          X = dz * k,
          Z = -dx * k;
        cand.push({
          i,
          s: s[i],
          x: q.x + X * d,
          z: q.z + Z * d,
          dir: Math.atan2(Z, X) + rng.f(-0.5, 0.5),
          R,
          w,
          o: rng.next(),
        });
      }
    }
    cand.sort((a, b) => a.o - b.o);
    const used = [];
    for (const c of cand) {
      if (n >= CAP[r.id]) break;
      if (used.some((v) => Math.abs(v - c.s) < 2600)) continue;
      const poly = crescent(c.x, c.z, c.dir, c.R, c.w, new Rng(hashN(c.i, hashStr(r.id)))),
        g = landAround(T, poly, 14),
        b = bbox(poly);
      if (
        g[g.length - 1] - g[0] > 7 ||
        g[g.length >> 1] - g[2] > 2.2 ||
        landAround(T, poly, 70)[2] <
          g[Math.floor(g.length * 0.15)] -
            2.4 /* no pond on the edge of a step: the land 70 m away would lie below its water */ ||
        poly.some((q) => Math.abs(q[0]) > 23800 || W[cellOf(q[0], q[1])]) ||
        OB.some((o) => [...poly, [c.x, c.z]].some((q) => inBox(o, q[0], q[1], 30))) ||
        rivers.some((v) =>
          v.pts.some(
            (q) =>
              q.x > b.x0 - 400 &&
              q.x < b.x1 + 400 &&
              q.z > b.z0 - 400 &&
              q.z < b.z1 + 400 &&
              poly.some((u) => {
                const D = Math.hypot(u[0] - q.x, u[1] - q.z) - q.w / 2;
                return D < Math.min(q.mgL, q.mgR) || D < 26;
              }),
          ),
        )
      )
        continue;
      used.push(c.s);
      n++;
      out.push({
        id: `oxbow_${r.id}_${n}`,
        zh: ['三日月池', '古川池', '芦苇池', '旧河道', '蛙声池'][(n + r.id.length) % 5],
        kind: 'oxbow',
        river: r.id,
        level: +(g[Math.floor(g.length * 0.15)] - 0.9).toFixed(2),
        poly,
      });
    }
  }
  return out;
}

export async function run(ctx) {
  const n = HM.n,
    N = new Noise(P.CITY.seed + 5),
    T = ctx.readArr('relief.f32'),
    W = ctx.readArr('sea.u8'),
    L = new Float32Array(n * n).fill(NaN),
    shore = ctx.readJSON('coast.json'),
    coast = shore.line,
    OB = obstacles();
  for (let k = 0; k < W.length; k++) if (W[k]) L[k] = 0;
  const rivers = riverLines().map((r) => ({ ...r, pts: r.pts.map((p) => ({ ...p })) })),
    by = new Map(rivers.map((r) => [r.id, r]));
  for (const r of rivers) toSea(r, coast, W);
  const lakes = [],
    lake = reservoir(
      T,
      W,
      L,
      P.LAKES.find((l) => l.dam),
      by.get('sumikawa'),
    );
  if (lake.raised) ctx.log(`reservoir: ${lake.raised} gaps in the rim closed`);
  delete lake.raised;
  lakes.push(lake);
  for (const r of rivers) toLake(r, lake);
  carve(T, W, L, rivers, N);
  {
    const d = drainHollows(T, W, L),
      f = drainHollows(T, W, L, { dig: false }),
      rock = rocks(
        P.LANDMARKS.filter((l) => P.SITES[l.id]?.kind === 'ledge'),
        lake.dam,
      ),
      s = easeSlopes(T, (k) => W[k] || T[k] < 40 || rock(k));
    ctx.log(
      `hollows: ${d.cut} opened by a valley, ${d.filled + f.filled} small ones filled; walls turned into slopes: ${s} cells`,
    );
  }
  settle(rivers, T);
  ctx.log(
    'rivers',
    rivers.length,
    'points',
    rivers.reduce((s, r) => s + r.pts.length, 0),
  );
  for (const l of P.LAKES) {
    if (l.ring) {
      const m = moatShape(l);
      dig(T, W, L, m.poly, m.holes, l.level, { depth: 2.4, slope: 0.7, lo: 2, hi: 6.5, back: 0.4, reach: 46 });
      for (const c of m.causeways) causeway(T, W, L, c, l.level);
      lakes.push({
        id: l.id,
        zh: l.zh,
        kind: l.kind,
        level: l.level,
        poly: m.poly,
        holes: m.holes,
        causeways: m.causeways.map((c) => ({ ...c, x: +c.x.toFixed(2), z: +c.z.toFixed(2), yaw: +c.yaw.toFixed(4) })),
      });
    } else if (l.cx) {
      const poly = pondShape(l);
      dig(T, W, L, poly, [], l.level, { slope: 0.2, lo: 0.6, hi: 1.6, back: 0.22, reach: 70 });
      lakes.push({ id: l.id, zh: l.zh, kind: l.kind, level: l.level, poly });
    }
  }
  for (const o of oxbows(rivers, T, W, OB)) {
    dig(T, W, L, o.poly, [], o.level, { depth: 1.6, slope: 0.22, lo: 0.6, hi: 1.8, back: 0.25, reach: 30 });
    lakes.push(o);
  }
  const works = structures(rivers),
    gravel = bars(rivers),
    bk = [];
  for (const r of rivers) {
    const p = r.pts,
      s = arcs(p);
    for (let i = 0; i < p.length - 1;) {
      let j = i + 1;
      while (j < p.length - 1 && s[j + 1] - s[i] < 170) j++;
      const m = p[(i + j) >> 1],
        x = Math.abs(m.x),
        z = Math.abs(m.z);
      if (x < WORLD.half + 300 && z < WORLD.half + 300)
        bk.push({
          x: m.x,
          z: m.z,
          river: r.id,
          kind: r.kind,
          p: p.slice(Math.max(0, i - 1), Math.min(p.length, j + 2)),
          pre: i > 0 ? 1 : 0,
          post: j < p.length - 1 ? 1 : 0,
        });
      i = j;
    }
  }
  ctx.writeExtras('banks', bk);
  ctx.writeExtras('hydroworks', works);
  ctx.writeExtras('bars', gravel); // banks: same pre / post convention as rail pieces, the extra points only give the tangents
  const cs = [];
  for (let i = 0; i < coast.length - 1; i++) {
    const a = coast[i],
      b = coast[i + 1],
      x = (a[0] + b[0]) / 2;
    if (Math.abs(x) < 24000) cs.push({ x, z: (a[1] + b[1]) / 2, type: shore.types[i], p: [a, b] });
  }
  ctx.writeExtras('coast', cs);
  ctx.writeArr('terrain_raw.f32', T);
  ctx.writeArr('water_mask.u8', W);
  ctx.writeArr('water_level.f32', L);
  ctx.writeJSON('rivers.json', {
    rivers: rivers.map(({ works: w, belts: b, ...r }) => r),
    lakes,
    sea: { level: 0 },
    coast,
    coastTypes: shore.types,
    islands: shore.islands,
    structures: works,
  });
  ctx.log('lakes', lakes.length, 'works', works.length, 'bars', gravel.length);
}
