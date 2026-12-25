// Finds the free land between streets, lots, tracks and water: 4 m raster of the whole city, connected places, rectangles in them (yards-kernel.mjs).
import { ZONES as Z } from '../../core/constants.js';
import { LANDMARKS } from '../../plan/masterplan.js';
import { SpatialGrid, bbox, inPoly } from '../../core/geo.js';
import { parallel, sharedArr, sharedCopy } from './parallel.mjs';
import { gather, NT } from './country-data.mjs';
import { C, N, BUSY, CORE, MINE } from './yards-kernel.mjs';
const URL_K = new URL('./yards-kernel.mjs', import.meta.url),
  ix = (v) => Math.max(0, Math.min(N - 1, Math.floor((v + 24000) / C)));
/** 1 heavy, 2 city, 3 estate, 0 not our business (parks, farms, water, airfield, railway land). */
export const USE = new Uint8Array(32);
for (const k of ['PORT', 'INDUSTRIAL']) USE[Z[k]] = 1;
for (const k of [
  'CBD',
  'COMMERCIAL',
  'MIXED',
  'RES_HIGH',
  'RES_MID',
  'RES_LOW',
  'OLDTOWN',
  'POOR',
  'CIVIC',
  'HILLSIDE',
  'VERTICAL',
  'WATERFRONT',
  'SUBURB',
  'RESORT',
  'HERITAGE',
  'TECH',
])
  USE[Z[k]] = 2;
USE[Z.DANCHI] = 3;
export async function findYards(ctx, { ground, keep = [], squares = [] }) {
  const read = (n, f) => {
      try {
        return ctx.has(n) ? ctx.readJSON(n) : f;
      } catch {
        return f;
      }
    },
    t0 = performance.now(),
    D = gather(ctx),
    sec = () => ((performance.now() - t0) / 1000).toFixed(1),
    Bl = ctx.readPack('blocks.skt').arrays,
    mask = sharedArr(Uint8Array, N * N);
  // the countryside keeps 8 m from the pad of a landmark, a yard may come close to its fence
  for (const l of LANDMARKS)
    if (l.w && l.d)
      for (let i = 0; i < D.lots.length; i += 6)
        if (
          Math.abs(D.lots[i] - l.x) < 0.01 &&
          Math.abs(D.lots[i + 1] - l.z) < 0.01 &&
          Math.abs(D.lots[i + 3] - l.w - 16) < 0.01
        ) {
          D.lots[i + 3] = l.w + 2;
          D.lots[i + 4] = l.d + 2;
        }
  const kind = sharedArr(Uint8Array, Bl.bi.length / 5).fill(9),
    key = new Map(ground.map((g) => [`${g.x},${g.z}`, g]));
  for (let k = 0; k < kind.length; k++)
    if (Bl.go[k + 1] > Bl.go[k]) {
      const g = key.get(`${Bl.gp[Bl.go[k]]},${Bl.gp[Bl.go[k] + 1]}`);
      if (g) kind[k] = g.k;
    } // the lawns of stage 76 have a shifted key: they stay 9 = taken
  const shared = {
      ...D,
      graph: null,
      roads: null,
      mask,
      use: sharedCopy(USE),
      kind,
      go: sharedCopy(Bl.go),
      gp: sharedCopy(Bl.gp),
    },
    box = ctx.region,
    on = [];
  for (let t = 0; t < NT * NT; t++) {
    const x = (t % NT) * 500 - 24000,
      z = Math.floor(t / NT) * 500 - 24000;
    if (!box || ctx.inRegion(x, z, x + 500, z + 500)) on.push(t);
  }
  ctx.log(`yards: obstacles read in ${sec()} s`);
  await parallel(
    URL_K,
    on.map((tile) => ({ t: 'mark', tile })),
    { shared },
  );
  // what stage 74 to 76 have laid out, squares in front of stations, land whose ground is a lawn or lies under a viaduct
  const fill = (P) => {
      let a = 1e9,
        b = -1e9;
      for (const p of P) {
        a = Math.min(a, p[1]);
        b = Math.max(b, p[1]);
      }
      for (let j = ix(a - 2); j <= ix(b + 2); j++) {
        const z = (j + 0.5) * C - 24000,
          X = [];
        for (let i = 0; i < P.length; i++) {
          const p = P[i],
            q = P[(i + 1) % P.length];
          if (p[1] > z !== q[1] > z) X.push(p[0] + ((z - p[1]) * (q[0] - p[0])) / (q[1] - p[1]));
        }
        X.sort((p, q) => p - q);
        for (let i = 0; i + 1 < X.length; i += 2)
          for (let k = ix(X[i] - 2); k <= ix(X[i + 1] + 2); k++) mask[j * N + k] = BUSY;
      }
    },
    disc = (x, z, r) => {
      for (let j = ix(z - r); j <= ix(z + r); j++)
        for (let i = ix(x - r); i <= ix(x + r); i++)
          if (Math.hypot((i + 0.5) * C - 24000 - x, (j + 0.5) * C - 24000 - z) < r) mask[j * N + i] = BUSY;
    };
  for (const q of read('extras_pocket.json', [])) if (q?.ring?.length > 2) fill(q.ring);
  for (const [x, z, r] of squares) disc(x, z, r);
  for (const q of read('extras_wfront.json', [])) {
    const n = q?.t === 'D' ? 6 : 8;
    if (!q?.p) continue;
    let a = null;
    for (let i = 0; i + n <= q.p.length; i += n) {
      const k = q.p[i + 2] / 1000,
        w = n === 6 ? 3 : Math.max(q.p[i + 6], q.e?.[(i / n) * 3] ?? 0) / 100,
        p = [q.x + q.p[i] / 100, q.z + q.p[i + 1] / 100, Math.cos(k), Math.sin(k), w];
      if (a)
        for (let s = 0; s <= 1; s += 0.25) {
          const v = Math.max(a[4], w);
          for (let e = 0; e <= v; e += 4)
            disc(
              a[0] + (p[0] - a[0]) * s + (a[2] + (p[2] - a[2]) * s) * e,
              a[1] + (p[1] - a[1]) * s + (a[3] + (p[3] - a[3]) * s) * e,
              5.5,
            );
        }
      a = p;
    }
  }
  for (const q of keep) disc(q[0], q[1], q[2]);
  // tiles next to the region have not been marked: nothing may reach into them
  if (box) {
    const own = new Set(on);
    for (let t = 0; t < NT * NT; t++)
      if (!own.has(t)) {
        const i = t % NT,
          j = Math.floor(t / NT);
        if (![-1, 0, 1].some((a) => [-1, 0, 1].some((b) => own.has((j + b) * NT + i + a)))) continue;
        for (let v = j * 125; v < j * 125 + 125; v++) mask.fill(BUSY, v * N + i * 125, v * N + i * 125 + 125);
      }
  }
  // dead ends of streets that stop in the open
  const deg = new Map(),
    g = D.graph;
  for (const e of g?.edges || []) if (!e.dead) for (const n of [e.a, e.b]) deg.set(n, (deg.get(n) || 0) + 1);
  const ends = [];
  for (const e of g?.edges || [])
    if (!e.dead && e.st === 'G' && e.lvl === 0 && [5, 6, 7, 10].includes(e.cls))
      for (const [n, a, b] of [
        [e.a, e.pts[0], e.pts[1]],
        [e.b, e.pts[e.pts.length - 1], e.pts[e.pts.length - 2]],
      ])
        if (deg.get(n) === 1 && ctx.inRegion(a[0], a[2])) {
          const l = Math.hypot(a[0] - b[0], a[2] - b[2]) || 1;
          ends.push({ x: a[0], z: a[2], dx: (a[0] - b[0]) / l, dz: (a[2] - b[2]) / l, w: e.w, id: e.id });
        }
  const packs = [];
  for (let i = 0; i < ends.length; i += 400) packs.push({ t: 'end', list: ends.slice(i, i + 400) });
  const inPark = (() => {
    const G = new SpatialGrid(60);
    for (const q of read('extras_pocket.json', []))
      if (q?.ring?.length > 2) {
        const b = bbox(q.ring);
        G.insert(q.ring, b.x0, b.z0, b.x1, b.z1);
      }
    return (x, z, r) => {
      let hit = false;
      G.query(x - r, z - r, x + r, z + r, (R) => {
        if (hit) return;
        if (inPoly(R, x, z)) {
          hit = true;
          return;
        }
        for (let i = 0; i < R.length; i++) {
          const a = R[i],
            b = R[(i + 1) % R.length],
            dx = b[0] - a[0],
            dz = b[1] - a[1],
            t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
          if (Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) < r) {
            hit = true;
            return;
          }
        }
      });
      return hit;
    };
  })(); // a turning place never cuts into a pocket park
  const turns = (await parallel(URL_K, packs, { shared }))
    .flat()
    .filter((t) => t && mask[ix(t.z) * N + ix(t.x)] !== BUSY && !inPark(t.x, t.z, t.r + 0.4));
  for (const t of turns) disc(t.x, t.z, t.r + 3);
  ctx.log(`yards: ${turns.length} turning places at ${ends.length} dead ends, ${sec()} s`);
  const cores = await parallel(
    URL_K,
    on.map((tile) => ({ t: 'core', tile })),
    { shared },
  );
  let nc = 0;
  for (const a of cores)
    for (const k of a) {
      mask[k] = CORE;
      nc++;
    }
  ctx.log(`yards: raster in ${sec()} s, ${((nc * C * C) / 1e6).toFixed(1)} km2 with room around`);
  const jobs = [];
  for (const a of cores)
    for (const s of a) {
      if (mask[s] !== CORE) continue;
      const cells = [s];
      mask[s] = MINE;
      let i0 = N,
        j0 = N,
        i1 = 0,
        j1 = 0;
      const see = (k) => {
        const i = k % N,
          j = Math.floor(k / N);
        i0 = Math.min(i0, i);
        i1 = Math.max(i1, i);
        j0 = Math.min(j0, j);
        j1 = Math.max(j1, j);
      };
      for (let q = 0; q < cells.length; q++) {
        const k = cells[q];
        see(k);
        for (const e of [k - 1, k + 1, k - N, k + N])
          if (mask[e] === CORE) {
            mask[e] = MINE;
            cells.push(e);
          }
      }
      const h = USE[D.zones[Math.floor((Math.floor(s / N) * C) / 20) * 2400 + Math.floor(((s % N) * C) / 20)]];
      let from = 0;
      for (let r = 0; r < (h === 1 ? 4 : 3); r++) {
        const end = cells.length;
        for (let q = from; q < end; q++)
          for (const e of [cells[q] - 1, cells[q] + 1, cells[q] - N, cells[q] + N])
            if (mask[e] === 0) {
              mask[e] = MINE;
              cells.push(e);
              see(e);
            }
        from = end;
      }
      if (i1 - i0 < 700 && j1 - j0 < 700)
        jobs.push({ t: 'fit', cells: Uint32Array.from(cells), box: [i0, j0, i1, j1], h });
    }
  jobs.sort((a, b) => b.cells.length - a.cells.length);
  const list = (await parallel(URL_K, jobs, { shared })).flat();
  ctx.log(`yards: ${list.length} rectangles in ${jobs.length} places, ${sec()} s`);
  return { list, turns, Bl, kind, D };
}
