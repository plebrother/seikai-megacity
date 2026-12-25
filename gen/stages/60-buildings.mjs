// Stage 60: lots and buildings of every block. In: blocks.skt, net.skt, rail.json, optional hlimit.u16 (metres above ground, 65535 = free). Out: buildings.skt { b_f32, b_u32, meta.archetypes }, special_lots.json (all lots
// with a use), extras_ground.json, extras_pocket.json (neighbourhood parks). This file decides what needs the whole city: parks, schools, temples..., stations, towers. Lots are arranged by gen/lib/parcel-kernel.mjs or by
// layoutBlock() of the street pattern of the district; tables in gen/lib/lot-table.mjs.
import { ROADS as R, ZONE_LIST, packInfo, unpackInfo } from '../../core/constants.js';
import { SpatialGrid, inPoly, centroid } from '../../core/geo.js';
import { hashN, hash01, Rng } from '../../core/rng.js';
import { parallel, sharedCopy, sharedArr } from '../lib/parallel.mjs';
import { USE, closeness } from '../lib/parcel-kernel.mjs';
import { clashIndex } from '../lib/parcel-lines.mjs';
import { HEAVY, QUIET } from '../lib/parcel-rules.mjs';
import { distance } from '../lib/landuse-grid.mjs';
import { MODE } from '../lib/block-kernel.mjs';
import { PARK_DIST, PLAN, TOWERS, STATION, OPEN_USES } from '../lib/lot-table.mjs';
import { loadRegistry } from '../../src/buildings/index.js';
import { pickArchetype, fitArchetype, index } from '../../src/buildings/select.js';
import { USES } from '../../src/buildings/uses.js';
import * as P from '../../plan/masterplan.js';
const zoneKey = ZONE_LIST.map((z) => z.key);
/** Everything the workers need: { shared, jobs, A, reg, city, styles }. */
export async function prepare(ctx) {
  const g = ctx.readGraph('net.skt'),
    A = ctx.readPack('blocks.skt').arrays,
    reg = await loadRegistry(),
    nb = A.bi.length / 5,
    rail = ctx.readJSON('rail.json'),
    Z = ctx.readArr('zones.u8'),
    I = ctx.readArr('intensity.u8');
  if (reg.errors.length) ctx.log('registry errors', reg.errors);
  // ---- streets: class, open to lots, width with sidewalks, character
  const ne = g.edges.length,
    ecls = sharedArr(Uint8Array, ne),
    eopen = sharedArr(Uint8Array, ne),
    ewid = sharedArr(Float32Array, ne),
    estr = sharedArr(Uint8Array, ne),
    kinds = [''];
  for (const e of g.edges) {
    ecls[e.id] = e.cls;
    eopen[e.id] = e.st === 'G' && e.lvl === 0 && e.cls >= R.TRUNK && !e.x?.noside ? 1 : 0;
    ewid[e.id] = e.w + (e.swL || 0) + (e.swR || 0);
    const k = e.x?.kind;
    if (k) {
      let i = kinds.indexOf(k);
      if (i < 0) i = kinds.push(k) - 1;
      estr[e.id] = i;
    }
  }
  // ---- land taken by viaducts, elevated and surface railways, stations
  const obs = [],
    span = (a, b, d, kind, ext = 1) => {
      const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (l > 0.5)
        obs.push({
          x: (a[0] + b[0]) / 2,
          z: (a[2] + b[2]) / 2,
          yaw: Math.atan2(-(b[2] - a[2]), b[0] - a[0]),
          w: l + ext,
          d,
          kind,
        });
    };
  for (const e of g.edges)
    if (e.st !== 'T' && (e.lvl > 0 || e.cls <= R.RAMP || e.st === 'V'))
      for (let i = 1; i < e.pts.length; i++) span(e.pts[i - 1], e.pts[i], e.w + 3, 'road');
  for (const l of rail.lines) {
    for (let i = 1; i < l.pts.length; i++)
      if (l.st[i - 1] !== 'T' && l.kind !== 'tram')
        span(l.pts[i - 1], l.pts[i], l.kind === 'monorail' ? 8 : l.tracks * 4.4 + 4, 'rail');
    if (!['metro', 'tram'].includes(l.kind))
      for (const s of l.stations)
        if (s.name && s.kind !== 'under')
          obs.push({ x: s.x, z: s.z, yaw: s.yaw - Math.PI / 2, w: s.len + 6, d: s.width + 6, kind: 'station' });
    for (const s of l.stations)
      for (const q of s.exits || []) if (q.sq) obs.push({ x: q.x, z: q.z, yaw: q.yaw, w: 9, d: 12, kind: 'exit' });
  }
  // ---- lots, in parallel. Blocks are sorted from north to south, so neighbours share a job
  const n = 1200,
    jobs = [];
  for (let i = 0; i < nb; i += n) jobs.push({ from: i, to: Math.min(nb, i + n) });
  const pats = {},
    styles = {},
    angs = {};
  for (const d of P.DISTRICTS) {
    pats[d.id] = d.pat;
    styles[d.id] = P.STYLES?.[d.id] || d.style || '';
    angs[d.id] = d.ang || 0;
  }
  const stations = stationsOf(rail),
    shared = {
      clash: clashIndex(ctx, g, rail, ctx.readArr('terrain.f32')),
      ecls,
      eopen,
      ewid,
      estr,
      kinds,
      use: sharedArr(Uint8Array, nb),
      plan: sharedArr(Uint8Array, nb * 3),
      areas: {},
      pull: pullOf(stations),
      im: spread(Z, I),
      pats,
      styles,
      angs,
      obs,
      T: sharedCopy(ctx.readArr('terrain.f32')),
      raw: sharedCopy(ctx.readArr('terrain_raw.f32')),
      Z: sharedCopy(Z),
      I: sharedCopy(I),
      W: sharedCopy(ctx.readArr('water_mask.u8')),
      HL: ctx.has('hlimit.u16') ? sharedCopy(ctx.readArr('hlimit.u16')) : null,
    };
  for (const k of ['bi', 'bf', 'ro', 'P', 'L', 'go', 'gp']) shared[k] = sharedCopy(A[k]);
  // which blocks have room for a school or a hospital? Asked first, because outlines are irregular
  const wide = [];
  for (let k = 0; k < nb; k++) if (A.bi[k * 5 + 1] === MODE.BLOCK && A.bf[k * 4 + 2] > 3300) wide.push(k);
  const parts = [];
  for (let i = 0; i < wide.length; i += 400) parts.push({ list: wide.slice(i, i + 400) });
  const room = new Float32Array(nb * 2),
    size = await parallel(new URL('../lib/parcel-kernel.mjs', import.meta.url), parts, { shared });
  size.forEach((o, p) =>
    parts[p].list.forEach((k, i) => {
      room[k * 2] = o[i * 2];
      room[k * 2 + 1] = o[i * 2 + 1];
    }),
  );
  const city = plan(ctx, { A, nb, ecls, eopen, stations, use: shared.use, pl: shared.plan, areas: shared.areas, room });
  if (ctx.region)
    for (let k = 0; k < nb; k++)
      if (!ctx.inRegion(A.bf[k * 4], A.bf[k * 4 + 1], A.bf[k * 4], A.bf[k * 4 + 1])) shared.use[k] = USE.SKIP;
  return { shared, jobs, A, nb, reg, city, styles };
}
export async function run(ctx) {
  const { shared, jobs, A, nb, reg, city, styles } = await prepare(ctx),
    t0 = performance.now();
  const out = await parallel(new URL('../lib/parcel-kernel.mjs', import.meta.url), jobs, { shared });
  let m = 0,
    bad = 0,
    left = 0;
  for (const o of out) {
    m += o.U.length;
    bad += o.nerr;
    left += o.left;
    for (const e of o.errs.slice(0, 1)) ctx.log('LAYOUT ERROR', e);
  }
  const F = new Float32Array(m * 3),
    U = new Uint32Array(m),
    cand = [],
    loose = [];
  m = 0;
  for (const o of out) {
    F.set(o.F, m * 3);
    U.set(o.U, m);
    for (const i of o.loose) loose.push(m / 3 + i);
    const T = o.tow;
    for (let i = 0; i < T.length; i += 10)
      cand.push({
        i: m / 3 + T[i],
        zone: T[i + 1],
        p: T[i + 2],
        hl: T[i + 3],
        w: T[i + 4],
        d: T[i + 5],
        corner: !!T[i + 6],
        style: styles[T[i + 7]] || '',
        x: T[i + 8],
        z: T[i + 9],
      });
    m += o.U.length;
  }
  const area = new Float64Array(32);
  for (let k = 0; k < nb; k++)
    if (A.bi[k * 5 + 1] === MODE.BLOCK && shared.use[k] !== USE.SKIP) area[A.bi[k * 5]] += A.bf[k * 4 + 2] / 1e6;
  const nt = towers(cand, area, reg, F, U);
  m = clear(F, U, loose) * 3;
  ctx.writePack('buildings.skt', {
    meta: { archetypes: reg.list.map((a) => a.id), n: m / 3 },
    arrays: { b_f32: F.subarray(0, m * 3), b_u32: U.subarray(0, m) },
  });
  const ground = [],
    pocket = [];
  jobs.forEach((j, q) => {
    for (let k = j.from; k < j.to; k++) {
      const a = A.go[k],
        b = A.go[k + 1];
      if (b > a)
        ground.push({
          x: A.gp[a],
          z: A.gp[a + 1],
          k: out[q].kinds[k - j.from],
          zn: A.bi[k * 5],
          p: Array.from(A.gp.subarray(a + 2, b)),
        });
    }
    for (const k of out[q].parks) {
      const a = A.go[k],
        r0 = A.bi[k * 5 + 3];
      pocket.push({
        x: A.gp[a],
        z: A.gp[a + 1],
        zn: A.bi[k * 5],
        area: Math.round(A.bf[k * 4 + 2]),
        ring: Array.from({ length: A.ro[r0 + 1] - A.ro[r0] }, (_, i) => {
          const v = (A.ro[r0] + i) * 3;
          return [+A.P[v].toFixed(2), +A.P[v + 1].toFixed(2), +A.P[v + 2].toFixed(2), A.L[v / 3]];
        }),
      });
    }
  });
  ctx.writeExtras('ground', ground);
  ctx.writeExtras('pocket', pocket);
  report(ctx, {
    out,
    U: U.subarray(0, m),
    reg,
    nt,
    cand,
    city,
    left,
    bad,
    n: m / 3,
    sec: (performance.now() - t0) / 1000,
  });
}
/** Mean and spread of the prosperity raster per zone, so that a new land use plan does not shift all storeys. */
function spread(Z, I) {
  const n = new Float64Array(32),
    s = new Float64Array(32),
    q = new Float64Array(32),
    o = {};
  for (let k = 0; k < Z.length; k++) {
    const v = I[k] / 255;
    n[Z[k]]++;
    s[Z[k]] += v;
    q[Z[k]] += v * v;
  }
  zoneKey.forEach((k, i) => {
    if (n[i]) {
      const m = s[i] / n[i];
      o[k] = [m, Math.max(0.05, Math.sqrt(Math.max(0, q[i] / n[i] - m * m)))];
    }
  });
  return o;
}
/** Named stations [x, z, hub, weight]: hub from rank 4 on; rail plans without ranks: where three or more lines meet or the high speed line stops. weight: pull of the small ones by rank. */
export function stationsOf(rail) {
  const L = [],
    o = [];
  for (const l of rail.lines)
    if (!['tram', 'freight', 'mountain', 'ropeway', 'funicular'].includes(l.kind))
      for (const s of l.stations) if (s.name) L.push({ x: s.x, z: s.z, l: l.id, hsr: l.kind === 'hsr', rank: s.rank });
  L.sort((a, b) => (b.rank || 0) - (a.rank || 0));
  for (const s of L) {
    if (o.some((q) => Math.hypot(q[0] - s.x, q[1] - s.z) < 120)) continue;
    const near = L.filter((q) => Math.hypot(q.x - s.x, q.z - s.z) < 280),
      hub = s.rank ? near.some((q) => q.rank >= 4) : near.some((q) => q.hsr) || new Set(near.map((q) => q.l)).size >= 3;
    o.push([s.x, s.z, hub ? 1 : 0, hub ? 1 : ([0.5, 0.8, 1.2][s.rank - 1] ?? 1)]);
  }
  return o;
}
/** Influence of the stations on the storeys, 1200 x 1200 cells of 40 m, in standard deviations of the storey distribution. */
function pullOf(stations) {
  const o = sharedArr(Float32Array, 1440000);
  for (const [x, z, hub, wt] of stations) {
    const T = hub ? STATION.hub : STATION.local,
      R = T[T.length - 1][0],
      c = (v) => Math.floor((v + 24000) / 40);
    for (let j = Math.max(0, c(z - R)); j <= Math.min(1199, c(z + R)); j++)
      for (let i = Math.max(0, c(x - R)); i <= Math.min(1199, c(x + R)); i++) {
        const d = Math.hypot((i + 0.5) * 40 - 24000 - x, (j + 0.5) * 40 - 24000 - z);
        if (d >= R) continue;
        let k = 1;
        while (T[k][0] < d) k++;
        const v = (T[k - 1][1] + ((T[k][1] - T[k - 1][1]) * (d - T[k - 1][0])) / (T[k][0] - T[k - 1][0])) * wt;
        if (v > o[j * 1200 + i]) o[j * 1200 + i] = v;
      }
  }
  return o;
}

/** Spreads parks and special lots over the city: the best blocks first, at the distances of PLAN and PARK_DIST. Fills use (USE per block), pl (up to three PLAN numbers per block) and areas (free data of the street patterns). room: largest lot of the big blocks. */
function plan(ctx, { A, nb, ecls, eopen, stations, use, pl, areas, room }) {
  const B = new Array(nb),
    sg = new SpatialGrid(500),
    ss = new SpatialGrid(600),
    count = {};
  for (const s of stations) ss.insert(s, s[0], s[1], s[0], s[1]);
  const dist = new Map(P.DISTRICTS.map((d) => [d.id, d]));
  for (let k = 0; k < nb; k++) {
    if (A.bi[k * 5 + 1] !== MODE.BLOCK) continue;
    const r = A.bi[k * 5 + 3],
      a = A.ro[r],
      b = A.ro[r + 1],
      S = A.bf[k * 4 + 2];
    let per = 0,
      main = 0,
      calm = 0;
    for (let i = a; i < b; i++) {
      const j = i + 1 < b ? i + 1 : a,
        l = Math.hypot(A.P[i * 3] - A.P[j * 3], A.P[i * 3 + 1] - A.P[j * 3 + 1]),
        e = A.L[i];
      per += l;
      if (e < 0 || !eopen[e]) continue;
      if (ecls[e] <= R.COLLECTOR || ecls[e] === R.INDUSTRIAL) main += l * (ecls[e] <= R.AVENUE ? 1 : 0.6);
      else calm += l;
    }
    if (main + calm < 8) continue;
    const h = per / 4,
      t = h * h - S,
      dep = t > 0 ? h - Math.sqrt(t) : h;
    let st = 1e4;
    const x = A.bf[k * 4],
      z = A.bf[k * 4 + 1];
    ss.query(x - 900, z - 900, x + 900, z + 900, (s) => {
      st = Math.min(st, Math.hypot(s[0] - x, s[1] - z));
    });
    const D = dist.get(A.bi[k * 5 + 2]);
    B[k] = {
      k,
      x,
      z,
      zone: zoneKey[A.bi[k * 5]],
      S,
      dep,
      main,
      calm,
      st,
      left: S * 0.95,
      n: 0,
      rw: room[k * 2],
      rd: room[k * 2 + 1],
      style: P.STYLES?.[D?.id] || '',
    };
  }
  // ships need 9 m of water: container yards lie within 1400 m of it, the rest of the port gets sheds and lorries
  const sea = ctx.has('relief.f32') ? ctx.readArr('relief.f32') : null,
    deep = (x, z) => {
      if (!sea) return true;
      for (let r = 100; r <= 1400; r += 100)
        for (let a = 0; a < 24; a++) {
          const i = Math.round((x + r * Math.cos(a * 0.2618) + 24000) / 10),
            j = Math.round((z + r * Math.sin(a * 0.2618) + 24000) / 10);
          if (i >= 0 && j >= 0 && i < 4801 && j < 4801 && sea[j * 4801 + i] < -9) return true;
        }
      return false;
    };
  const put = (b, t) => {
      const q = PLAN[t];
      pl[b.k * 3 + b.n++] = t + 1;
      b.left -= q.part === 1 ? 1e12 : Math.max(q.A[0] * 0.7, q.w * q.d2 * 1.15);
      if (q.part === 1) use[b.k] = USE.INSTITUTION;
      count[q.use] = (count[q.use] || 0) + 1;
      sg.insert({ x: b.x, z: b.z, t }, b.x, b.z, b.x, b.z);
    },
    far = (x, z, d, t) => !sg.query(x - d, z - d, x + d, z + d, (q) => q.t === t && Math.hypot(q.x - x, q.z - z) < d);
  // wishes of the street patterns: areas of a superblock; an area with `use` reserves the block at its place
  if (ctx.has('superblocks.json')) {
    const L = ctx.readJSON('superblocks.json').filter((s) => s.areas?.length);
    if (L.length) {
      const bg = new SpatialGrid(400);
      const farm = new SpatialGrid(400);
      for (const b of B) if (b) bg.insert(b, b.x, b.z, b.x, b.z);
      for (let k = 0; k < nb; k++)
        if (A.bi[k * 5 + 1] === MODE.FARM)
          farm.insert(
            { k, x: A.bf[k * 4], z: A.bf[k * 4 + 1] },
            A.bf[k * 4],
            A.bf[k * 4 + 1],
            A.bf[k * 4],
            A.bf[k * 4 + 1],
          );
      for (const s of L) {
        let x0 = 1e9,
          z0 = 1e9,
          x1 = -1e9,
          z1 = -1e9;
        for (const p of s.poly) {
          x0 = Math.min(x0, p[0]);
          x1 = Math.max(x1, p[0]);
          z0 = Math.min(z0, p[1]);
          z1 = Math.max(z1, p[1]);
        }
        const mine = [];
        bg.query(x0, z0, x1, z1, (b) => {
          if (inPoly(s.poly, b.x, b.z)) {
            mine.push(b);
            areas[b.k] = s.areas;
          }
        });
        farm.query(x0, z0, x1, z1, (b) => {
          if (inPoly(s.poly, b.x, b.z)) areas[b.k] = s.areas;
        }); // farmland gets its areas too
        for (const a of s.areas) {
          const t = a.use ? PLAN.findIndex((q) => q.use === a.use) : -1;
          if (t < 0) continue;
          const c = a.poly ? centroid(a.poly) : [a.x, a.z],
            inB = (b) => {
              const r = A.bi[b.k * 5 + 3],
                i0 = A.ro[r];
              return inPoly(
                Array.from({ length: A.ro[r + 1] - i0 }, (_, i) => [A.P[(i0 + i) * 3], A.P[(i0 + i) * 3 + 1]]),
                c[0],
                c[1],
              );
            },
            b =
              mine.find((q) => Math.hypot(q.x - c[0], q.z - c[1]) < 260 && inB(q)) ||
              mine.sort((p, q) => Math.hypot(p.x - c[0], p.z - c[1]) - Math.hypot(q.x - c[0], q.z - c[1]))[0];
          if (b && b.n < 3 && b.left > PLAN[t].A[0] * 0.8 && b.dep >= PLAN[t].dep * 0.8) put(b, t);
        }
      }
    }
  }
  // yards with danger or dust keep their distance from homes: metres from the middle of a block, less half of its size
  const quiet = distance(Uint8Array.from(ctx.readArr('zones.u8'), (v) => (QUIET.has(zoneKey[v]) ? 1 : 0))),
    calm = (b, use) =>
      !HEAVY[use] ||
      quiet[Math.floor((b.z + 24000) / 20) * 2400 + Math.floor((b.x + 24000) / 20)] >
        HEAVY[use] + 45 + 0.35 * Math.sqrt(Math.min(b.S, 4e4));
  // the places around stations
  const front = PLAN.findIndex((q) => q.use === 'station_front'),
    byX = new SpatialGrid(300);
  for (const b of B) if (b) byX.insert(b, b.x, b.z, b.x, b.z);
  for (const s of stations) {
    const l = [];
    byX.query(s[0] - 420, s[1] - 420, s[0] + 420, s[1] + 420, (b) => {
      const d = Math.hypot(b.x - s[0], b.z - s[1]);
      if (d < 420 && b.S > 600 && b.dep > 16 && !b.n && !['INDUSTRIAL', 'PORT', 'FARM', 'PARK'].includes(b.zone))
        l.push([d - b.main * 0.6, b]);
    });
    l.sort((p, q) => p[0] - q[0]);
    for (const [, b] of l.slice(0, s[2] ? 6 : 3)) put(b, front);
  }
  PLAN.forEach((q, t) => {
    if (t === front) return;
    const L = [],
      r = USES[q.use].r,
      site = r[0] >= 50 && r[2] >= 45;
    for (const b of B) {
      if (!b || b.n > 2) continue;
      const d = typeof q.d === 'number' ? q.d : q.d[b.zone];
      if (
        !d ||
        b.left < q.A[0] * 0.9 ||
        b.S < q.A[0] ||
        b.S > q.A[2] ||
        b.dep < q.dep ||
        (q.style && q.style !== b.style) ||
        (q.must && b.main < 18) ||
        (site && (b.rw < r[0] || b.rd < r[2])) ||
        (q.use === 'containers' && !deep(b.x, b.z)) ||
        !calm(b, q.use)
      )
        continue;
      const s =
        b.S <= q.A[1]
          ? 0.35 + (0.65 * (b.S - q.A[0])) / (q.A[1] - q.A[0] || 1)
          : Math.max(0.3, 1 - (0.5 * Math.log(b.S / q.A[1])) / Math.log(4));
      L.push([
        s +
          (q.on === 'main' ? Math.min(0.4, b.main / 100) : q.on === 'calm' ? (b.main > 5 ? -0.12 : 0.1) : 0) +
          (q.near ? 0.9 * Math.exp(-b.st / 260) : 0) +
          hash01(b.k, t, 31) * 0.45,
        b,
        d,
      ]);
    }
    L.sort((p, r) => r[0] - p[0] || p[1].k - r[1].k);
    for (const [, b, d] of L) if (far(b.x, b.z, d, t)) put(b, t);
  });
  // neighbourhood parks: whole small blocks
  const pk = [];
  for (const b of B)
    if (b && !b.n && PARK_DIST[b.zone] && b.S > 450 && b.S < 7000)
      pk.push([hash01(b.k, 77) + (b.S < 2600 ? 0.5 : 0) + (b.S > 800 ? 0.2 : 0) + (b.main > 30 ? -0.35 : 0), b]);
  pk.sort((p, q) => q[0] - p[0] || p[1].k - q[1].k);
  let parks = 0;
  for (const [, b] of pk)
    if (far(b.x, b.z, PARK_DIST[b.zone], 999)) {
      use[b.k] = USE.PARK;
      sg.insert({ x: b.x, z: b.z, t: 999 }, b.x, b.z, b.x, b.z);
      parks++;
    }
  return { count, parks };
}

/** Open land may reach around built blocks: a farmhouse gives way where its lot meets another one. loose: lots on open land. Closes the gaps in F and U and returns the number of lots left. */
function clear(F, U, loose) {
  const C = 80,
    N = 600,
    cells = new Map(),
    key = (x, z) => Math.floor((z + 24000) / C) * N + Math.floor((x + 24000) / C),
    drop = new Set(),
    L = new Set(loose),
    n = U.length / 3,
    box = (i) => ({ x: F[i * 9], z: F[i * 9 + 2], yaw: F[i * 9 + 3], w: F[i * 9 + 4], d: F[i * 9 + 5] });
  for (const i of loose) {
    const k = key(F[i * 9], F[i * 9 + 2]);
    for (const q of [-N - 1, -N, -N + 1, -1, 0, 1, N - 1, N, N + 1]) {
      const c = cells.get(k + q);
      if (c) c.push(i);
      else cells.set(k + q, [i]);
    }
  }
  for (let i = 0; i < n; i++) {
    const c = cells.get(key(F[i * 9], F[i * 9 + 2]));
    if (c)
      for (const j of c)
        if (j !== i && !drop.has(j) && !drop.has(i) && (!L.has(i) || i < j) && meet(box(i), box(j))) drop.add(j);
  }
  let m = 0;
  for (let i = 0; i < n; i++) {
    if (drop.has(i)) continue;
    if (m !== i) {
      F.copyWithin(m * 9, i * 9, i * 9 + 9);
      U.copyWithin(m * 3, i * 3, i * 3 + 3);
    }
    m++;
  }
  return m;
}
/** Do two rectangles overlap? */
function meet(a, b) {
  for (const q of [a, b])
    for (const t of [q.yaw, q.yaw + Math.PI / 2]) {
      const c = Math.cos(t),
        s = Math.sin(t),
        r = (p) =>
          (p.w / 2) * Math.abs(Math.cos(p.yaw) * c + Math.sin(p.yaw) * s) +
          (p.d / 2) * Math.abs(Math.sin(p.yaw) * c - Math.cos(p.yaw) * s);
      if (Math.abs((a.x - b.x) * c - (a.z - b.z) * s) >= r(a) + r(b)) return false;
    }
  return true;
}

/** The tall buildings of the city. Workers list lots where a tower may stand with a score; here the best of every zone get 20 floors and more, few of them 40 and more, none above 258 m. */
function towers(C, area, reg, F, U) {
  const T = TOWERS,
    bias = { CBD: 0.9, VERTICAL: 0.7, RES_HIGH: 0.1, WATERFRONT: 0, COMMERCIAL: 0.1, CIVIC: -0.3 },
    sum = area.reduce((s, v) => s + v, 0),
    want = {};
  let total = 0;
  for (const [z, d] of Object.entries(T.per)) total += want[z] = area[zoneKey.indexOf(z)] * d;
  const k = sum > 300 ? T.total / total : 1;
  for (const z in want) want[z] = Math.round(want[z] * k);
  total = Math.round(total * k);
  for (const c of C) c.key = zoneKey[c.zone];
  C.sort((a, b) => b.p - a.p || a.i - b.i);
  const pick = [],
    rest = [],
    got = {};
  for (const c of C) {
    if ((got[c.key] = got[c.key] || 0) < want[c.key]) {
      got[c.key]++;
      pick.push(c);
    } else rest.push(c);
  }
  const v = (c) => c.p + (bias[c.key] ?? -0.8);
  rest.sort((a, b) => v(b) - v(a) || a.i - b.i);
  while (pick.length < total && rest.length) pick.push(rest.shift());
  pick.sort((a, b) => v(b) - v(a) || a.i - b.i);
  const n = pick.length,
    n40 = Math.round((n * T.over40) / T.total),
    high = pick.filter((c) => c.hl > 165 && c.w * c.d > 1300 && Math.min(c.w, c.d) > 33).slice(0, n40),
    H = new Set(high),
    low = pick.filter((c) => !H.has(c)),
    done = [],
    used = new Map();
  let made = 0,
    tall = 0;
  /** Archetype for a tower lot, the types used least so far first: { a, w, d }. Lots nothing fits on are built over in part. */
  const full = Object.fromEntries(['CBD', 'COMMERCIAL'].map((z) => [z, closeness('CBD', [0.75, 2.2], index(reg))])); // in the business centre towers on a podium that fills the lot come first
  const choose = (lot, near, rng) => {
    const wish = full[lot.zone];
    const min = lot.fl >= 40 ? 40 : 20,
      Z = [...new Set([lot.zone, 'CBD', 'RES_HIGH', 'VERTICAL'])];
    for (const fit of [false, true])
      for (const zone of Z) {
        let best = null;
        for (let t = 0; t < 8; t++) {
          const q = { ...lot, zone, prefer: wish },
            r = fit ? fitArchetype(reg, q, rng) : { a: pickArchetype(reg, q, rng, near), w: lot.w, d: lot.d };
          if (!r?.a || r.a.floors[1] < min) continue;
          const n = ((used.get(r.a.id) || 0) + 1) / (wish?.get(r.a.id) ?? 0.5) + (near.has(r.a.id) ? 1e6 : 0);
          if (!best || n < best.n) best = { ...r, n };
        }
        if (best) return best;
      }
    return null;
  };
  const build = (c, fl) => {
    const inf = unpackInfo(U[c.i * 3 + 2]),
      rng = new Rng(hashN(Math.round(c.x), Math.round(c.z), 5)),
      zone =
        zoneKey[inf.zone] === 'MIXED' || zoneKey[inf.zone] === 'COMMERCIAL'
          ? c.w > 40
            ? 'CBD'
            : zoneKey[inf.zone]
          : zoneKey[inf.zone],
      near = new Set(done.filter((q) => Math.hypot(q.x - c.x, q.z - c.z) < 170).map((q) => q.a)),
      top = Math.min(258, c.hl);
    fl = Math.min(fl, Math.floor(top / 3.2));
    if (fl < 20) return;
    const lot = { zone, w: c.w, d: c.d, int: inf.intensity, corner: c.corner, style: c.style, fl, maxH: top },
      q = choose(lot, near, rng);
    if (!q) return;
    const { a } = q,
      o = c.i * 9;
    const f = Math.max(a.floors[0], Math.min(fl, a.floors[1], Math.floor((top + 0.4) / a.floorH)));
    if (f < 20) return;
    if (q.w < c.w || q.d < c.d) {
      const k = (F[o + 5] - q.d) / 2;
      F[o] += Math.sin(F[o + 3]) * k;
      F[o + 2] += Math.cos(F[o + 3]) * k;
      F[o + 4] = q.w;
      F[o + 5] = q.d;
    }
    F[o + 6] = f * a.floorH;
    used.set(a.id, (used.get(a.id) || 0) + 1);
    U[c.i * 3] = reg.list.indexOf(a);
    U[c.i * 3 + 2] = packInfo(f, zoneKey.indexOf(zone), Math.round(inf.intensity * 255), inf.flags);
    done.push({ x: c.x, z: c.z, a: a.id });
    made++;
    if (f >= 40) tall++;
  };
  high.forEach((c, i) => build(c, 40 + Math.round(23 * (1 - i / high.length) ** 1.9)));
  low.forEach((c, i) => {
    const t = i / low.length;
    build(c, t < 0.27 ? 39 - Math.floor((t / 0.27) * 10) : 29 - Math.floor(((t - 0.27) / 0.73) ** 0.8 * 10));
  });
  for (const c of rest) {
    if (made >= total) break;
    build(c, 20 + (hashN(c.i) % 6));
  }
  return { made, tall, wanted: total };
}
function report(ctx, { out, U, reg, nt, cand, city, left, bad, n, sec }) {
  const uses = {},
    sp = [];
  for (const o of out)
    for (const u of o.uses) {
      uses[u[0]] = (uses[u[0]] || 0) + 1;
      sp.push(u);
    }
  const ix = index(reg),
    miss = Object.keys(uses).filter((u) => !ix.uses.has(u)),
    none = {};
  for (const o of out)
    for (const [z, [k, ex]] of Object.entries(o.none)) {
      const q = (none[z] ||= [0, ex]);
      q[0] += k;
    }
  const cnt = new Uint32Array(reg.list.length);
  for (let i = 0; i < U.length; i += 3) cnt[U[i]]++;
  const never = reg.list.filter((a, i) => !cnt[i]).map((a) => a.id);
  ctx.writeJSON('special_lots.json', {
    fields: ['use', 'x', 'z', 'w', 'd'],
    lots: sp,
    planned: city.count,
    open: [...OPEN_USES],
  });
  if (bad) ctx.log('blocks with layout errors', bad);
  ctx.log(
    `buildings ${n}, towers ${nt.made} of ${nt.wanted} (40 floors and more: ${nt.tall}) from ${cand.length} possible lots, parks ${city.parks}, open ground ${(left / 1e6).toFixed(1)} km2, lots in ${sec.toFixed(1)}s`,
  );
  ctx.log(
    'special lots placed / planned:',
    Object.entries(uses)
      .sort((a, b) => b[1] - a[1])
      .map(([u, k]) => `${u} ${k}${city.count[u] ? '/' + city.count[u] : ''}`)
      .join(', '),
  );
  const lost = Object.keys(USES).filter((u) => !uses[u]);
  if (lost.length) ctx.log('uses without any lot:', lost.join(' '));
  if (miss.length) ctx.log('uses without archetype:', miss.join(' '));
  if (Object.keys(none).length)
    ctx.log(
      'lots without choice, left open:',
      Object.entries(none)
        .map(([z, [k, ex]]) => `${z} ${k} (${ex.join(' ')})`)
        .join(', '),
    );
  ctx.log(never.length ? `archetypes never chosen (${never.length}): ${never.join(' ')}` : 'every archetype is used');
}
