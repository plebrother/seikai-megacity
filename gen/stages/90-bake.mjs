// Stage 90 (rough v0): writes everything the browser loads into the data directory.
import fs from 'node:fs';
import { districtRuns } from '../../core/districts.js';
import { groundMarks } from '../../core/airport.js';
import path from 'node:path';
import { PNG } from 'pngjs';
import { TILE, TILES, TILE_HB, HM, LU, ZONE_LIST } from '../../core/constants.js';
import { encodePack } from '../../core/pack.js';
import { encodeFar } from '../../core/farpack.js';
import { FAR_N } from '../lib/far-kernel.mjs';
import { parallel, sharedCopy } from '../lib/parallel.mjs';
import { groundMap } from '../lib/groundmap.mjs';
import { armsOf, jointNormal } from '../lib/netfaces.mjs';
import { structureExtras } from '../../src/layers/structures-gen.js';
import * as P from '../../plan/masterplan.js';
const r4 = (v) => Math.round(v * 10000) / 10000,
  r2 = (v) => Math.round(v * 100) / 100,
  r3 = (v) => Math.round(v * 1000) / 1000;
export async function run(ctx) {
  const Tm = ctx.readArr('terrain.f32'),
    Tr = ctx.readArr('terrain_raw.f32'),
    W = ctx.readArr('water_mask.u8'),
    zo = ctx.lu(),
    di = ctx.lu('district.u16'),
    g = ctx.readGraph('net.skt'),
    Jn = ctx.readPack('junctions.skt').arrays,
    B = ctx.readPack('buildings.skt');
  const F = B.arrays.b_f32,
    U = B.arrays.b_u32,
    nb = U.length / 3,
    T = Array.from({ length: TILES * TILES }, () => ({ b: [], e: [], n: [] })),
    ti = (x, z) =>
      Math.max(0, Math.min(95, Math.floor((z + 24000) / TILE))) * TILES +
      Math.max(0, Math.min(95, Math.floor((x + 24000) / TILE)));
  for (let i = 0; i < nb; i++) T[ti(F[i * 9], F[i * 9 + 2])].b.push(i);
  for (const e of g.edges) {
    const m = e.pts[e.pts.length >> 1],
      q = e.pts.length === 2 ? [(e.pts[0][0] + e.pts[1][0]) / 2, 0, (e.pts[0][2] + e.pts[1][2]) / 2] : m;
    T[ti(q[0], q[2])].e.push(e.id);
  }
  for (const q of g.nodes) T[ti(q.x, q.z)].n.push(q.id);
  const Bl = ctx.readPack('blocks.skt').arrays,
    side = new Map();
  for (let i = 0; i < Bl.gi.length; i += 4) {
    const k = Bl.gi[i] * 2 + Bl.gi[i + 1];
    let l = side.get(k);
    if (!l) side.set(k, (l = []));
    l.push([Bl.gi[i + 2], Bl.gi[i + 3]]);
  }
  /** Stretches of a road side with a levelled block behind it: 1 = everywhere, [[from, to]...] in metres of the centre line, undefined = nowhere. */
  const beside = (e, sd) => {
    const l = side.get(e.id * 2 + sd);
    if (!l) return undefined;
    l.sort((a, b) => a[0] - b[0]);
    const o = [];
    for (const [a, b] of l) {
      const q = o[o.length - 1];
      if (q && a < q[1] + 0.3) q[1] = Math.max(q[1], b);
      else o.push([a, b]);
    }
    let L = 0;
    for (let i = 1; i < e.pts.length; i++)
      L += Math.hypot(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][2] - e.pts[i - 1][2]);
    return o.length === 1 && o[0][0] < e.ta + 0.6 && o[0][1] > L - e.tb - 0.6 ? 1 : o.map((q) => [r2(q[0]), r2(q[1])]);
  };
  const edgeOf = (e, near = false) => ({
    id: e.id,
    a: e.a,
    b: e.b,
    cls: e.cls,
    lf: e.lf,
    lb: e.lb,
    w: r2(e.w),
    swL: r2(e.swL),
    swR: r2(e.swR),
    med: r2(e.med),
    st: e.st,
    lvl: e.lvl,
    nm: e.name >= 0 ? g.names[e.name] : '',
    br: e.br,
    tw: e.twin,
    ta: r4(e.ta),
    tb: r4(e.tb),
    ja: jointNormal(g, e, true),
    jb: jointNormal(g, e, false),
    gl: near ? undefined : beside(e, 0),
    gr: near ? undefined : beside(e, 1),
    ...(e.x || {}),
    ...(near ? { na: undefined, nb: undefined } : {}),
    p: e.pts.map((q) => [r3(q[0]), r3(q[1]), r3(q[2])]),
  });
  // holes in the terrain at tunnel mouths, underpasses and bridges below a slope; near = edges of neighbouring tiles that piers and walls must know
  const HT = ctx.height('terrain.f32'),
    SX = structureExtras(
      T.map((t) => t.e.map((i) => g.edges[i])),
      (x, z) => HT.at(x, z),
    );
  ctx.log(
    'terrain openings',
    SX.reduce((s, q) => s + (q?.holes.length || 0), 0),
    'neighbour records',
    SX.reduce((s, q) => s + (q?.near.length || 0), 0),
  );
  const polyOf = (i) => {
    const a = Jn.off[i],
      b = Jn.off[i + 1],
      o = [];
    for (let k = a; k < b; k++) o.push([r3(Jn.P[k * 2]), r3(Jn.P[k * 2 + 1])]);
    return o.length ? o : null;
  };
  const X = T.map(() => null);
  for (const f of ctx.listBuild()) {
    const m = /^extras_(\w+)\.json$/.exec(f);
    if (!m) continue;
    for (const it of ctx.readJSON(f)) {
      const k = ti(it.x, it.z);
      ((X[k] ||= {})[m[1]] ||= []).push(it);
    }
  }
  // meta.nb and nb_f32: what stands just behind the border in neighbour tiles (streets, tracks, banks, lots), for layers that place things near the border
  const NB = T.map(() => ({ e: [], r: [], k: [], l: [] })),
    GAP = 14,
    r1 = (v) => Math.round(v * 10) / 10,
    c96 = (v) => Math.max(0, Math.min(TILES - 1, Math.floor((v + 24000) / TILE)));
  const reach = (own, pts, r, put) => {
    const seen = new Set([own]);
    for (let i = pts.length > 1 ? 1 : 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)],
        b = pts[i],
        x0 = c96(Math.min(a[0], b[0]) - r),
        x1 = c96(Math.max(a[0], b[0]) + r),
        z0 = c96(Math.min(a[1], b[1]) - r),
        z1 = c96(Math.max(a[1], b[1]) + r);
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++) {
          const k = z * TILES + x;
          if (!seen.has(k)) {
            seen.add(k);
            put(NB[k]);
          }
        }
    }
  };
  T.forEach((t, k) => {
    for (const i of t.e) {
      const e = g.edges[i];
      let q = null;
      reach(
        k,
        e.pts.map((p) => [p[0], p[2]]),
        e.w / 2 + Math.max(e.swL, e.swR) + GAP,
        (n) =>
          n.e.push(
            (q ||= {
              cls: e.cls,
              st: e.st,
              lvl: e.lvl,
              w: r2(e.w),
              swL: r2(e.swL),
              swR: r2(e.swR),
              p: e.pts.map((p) => p.map(r1)),
            }),
          ),
      );
    }
    for (const i of t.b) {
      const o = i * 9,
        r = Math.hypot(F[o + 4], F[o + 5]) / 2;
      reach(k, [[F[o], F[o + 2]]], r + GAP, (n) => n.l.push(F[o], F[o + 2], F[o + 3], F[o + 4], F[o + 5]));
    }
    for (const q of X[k]?.rail || [])
      if (q.p)
        reach(
          k,
          q.p.map((p) => [p[0], p[2]]),
          (q.tracks || 2) * 2.1 + GAP,
          (n) => n.r.push({ st: q.st, tracks: q.tracks, p: q.p.map((p) => p.map(r1)) }),
        );
    for (const q of X[k]?.banks || [])
      if (Array.isArray(q.p) && q.p[0]?.w)
        reach(
          k,
          q.p.map((p) => [p.x, p.z]),
          Math.max(...q.p.map((p) => p.w)) / 2 + GAP,
          (n) => n.k.push({ p: q.p.map((p) => ({ x: r1(p.x), z: r1(p.z), w: r1(p.w) })) }),
        );
  });
  const dir = path.join(ctx.data, 'tiles');
  fs.mkdirSync(dir, { recursive: true });
  const present = [];
  let bytes = 0;
  for (let tz = 0; tz < TILES; tz++)
    for (let tx = 0; tx < TILES; tx++) {
      if (!ctx.inRegion(tx * TILE - 24000, tz * TILE - 24000, (tx + 1) * TILE - 24000, (tz + 1) * TILE - 24000))
        continue; // district runs write their own tiles only
      const t = T[tz * TILES + tx],
        hb = new Float32Array(TILE_HB * TILE_HB);
      let lo = 1e9,
        hi = -1e9,
        land = 0;
      for (let j = 0; j < TILE_HB; j++)
        for (let i = 0; i < TILE_HB; i++) {
          const a = Math.min(HM.n - 1, Math.max(0, tx * 50 + i - 1)),
            b = Math.min(HM.n - 1, Math.max(0, tz * 50 + j - 1)),
            h = Tm[b * HM.n + a];
          if (W[b * HM.n + a] !== 1) land++;
          hb[j * TILE_HB + i] = h;
          lo = Math.min(lo, h);
          hi = Math.max(hi, h);
        }
      const xt = X[tz * TILES + tx];
      if (!land && !t.e.length && !t.b.length && !xt) continue;
      present.push(tz * TILES + tx);
      const s = Math.max(1e-6, (hi - lo) / 65535),
        h = new Uint16Array(hb.length);
      for (let i = 0; i < h.length; i++) h[i] = Math.round((hb[i] - lo) / s);
      const lu = new Uint8Array(25 * 25);
      for (let j = 0; j < 25; j++)
        for (let i = 0; i < 25; i++) lu[j * 25 + i] = zo.d[(tz * 25 + j) * LU.n + tx * 25 + i];
      const bf = new Float32Array(t.b.length * 9),
        bu = new Uint32Array(t.b.length * 3);
      t.b.forEach((id, k) => {
        bf.set(F.subarray(id * 9, id * 9 + 9), k * 9);
        bu.set(U.subarray(id * 3, id * 3 + 3), k * 3);
      });
      const edges = t.e.map((i) => edgeOf(g.edges[i]));
      const nodes = t.n.map((i) => {
        const q = g.nodes[i];
        return {
          id: q.id,
          x: r3(q.x),
          y: r3(q.y),
          z: r3(q.z),
          k: q.kind,
          c: q.ctrl,
          ...(q.ex || {}),
          poly: polyOf(q.id),
          arms: armsOf(g, q).map((a, i) => ({
            ...a,
            g: Bl.gn[Jn.aoff[q.id] + i] || undefined,
            w: r2(a.w),
            swL: r2(a.swL),
            swR: r2(a.swR),
            med: r2(a.med),
            t: r4(a.t),
          })),
        };
      });
      const buf = encodePack({
        meta: {
          tx,
          tz,
          h0: lo,
          hs: s,
          dg: districtRuns(di.d, LU.n, tx, tz),
          edges,
          nodes,
          holes: SX[tz * TILES + tx]?.holes || [],
          near: (SX[tz * TILES + tx]?.near || []).map((e) => edgeOf(e, true)),
          nb: { edges: NB[tz * TILES + tx].e, rail: NB[tz * TILES + tx].r, banks: NB[tz * TILES + tx].k },
          ...(xt || {}),
          ...(xt?.holes ? { holes: [...(SX[tz * TILES + tx]?.holes || []), ...xt.holes.map((q) => q.poly)] } : {}),
        },
        arrays: { h, lu, b_f32: bf, b_u32: bu, nb_f32: Float32Array.from(NB[tz * TILES + tx].l) },
      });
      bytes += buf.length;
      ctx.put(path.join(dir, `${tx}_${tz}.skt`), buf);
    }
  ctx.log('tiles', present.length, (bytes / 1e6).toFixed(0) + ' MB');
  if (process.env.TILES_ONLY && fs.existsSync(path.join(ctx.data, 'world.json'))) return; // tools/rebuild.mjs --clean 1 bakes several times; the far city follows with the last one
  const names = B.meta.archetypes,
    boxes = [];
  const step = 6000,
    jobs = [];
  for (let i = 0; i < nb; i += step) jobs.push([i, Math.min(nb, i + step)]);
  for (const R of await parallel(new URL('../lib/far-kernel.mjs', import.meta.url), jobs, {
    shared: { F: sharedCopy(F), U: sharedCopy(U), names },
  }))
    for (let k = 0; k < R.length; k += FAR_N)
      boxes.push({
        x: R[k],
        z: R[k + 1],
        y: R[k + 2],
        h: R[k + 3],
        yaw: R[k + 4],
        w: R[k + 5],
        d: R[k + 6],
        color: R[k + 7],
        roof: R[k + 8],
        fac: R[k + 9],
        shape: R[k + 10],
        imp: R[k + 11],
      });
  const far = encodePack(encodeFar(boxes));
  ctx.writeData('far.skt', far);
  ctx.log('far boxes', boxes.length, (far.length / 1e6).toFixed(0) + ' MB');
  const n50 = 961,
    h50 = new Uint16Array(n50 * n50);
  for (let j = 0; j < n50; j++)
    for (let i = 0; i < n50; i++) h50[j * n50 + i] = Math.round((Math.max(-60, Tm[j * 5 * HM.n + i * 5]) + 100) * 40);
  ctx.writeData('height50.skt', encodePack({ meta: { n: n50, res: 50, h0: -100, hs: 1 / 40 }, arrays: { h: h50 } }));
  ctx.writeJSON('ground_marks.json', groundMarks()); // runways, taxiways and aprons for the far map
  // the wide maps hardly change with one district: district runs take them from the main build
  const main = 'public/data',
    maps = ['ground.png', 'relief.png', 'height25.skt'],
    reuse =
      ctx.region &&
      path.resolve(ctx.data) !== path.resolve(main) &&
      maps.every((f) => fs.existsSync(path.join(main, f)));
  if (reuse) for (const f of maps) fs.copyFileSync(path.join(main, f), path.join(ctx.data, f));
  else await groundMap(ctx, { graph: g, zones: zo });
  const MN = 1200,
    mp = new PNG({ width: MN, height: MN });
  for (let j = 0; j < MN; j++)
    for (let i = 0; i < MN; i++) {
      const k = (j * MN + i) * 4,
        z = zo.d[j * 2 * LU.n + i * 2],
        c = z === 26 ? 0x6fb6e6 : ZONE_LIST[z].color;
      mp.data[k] = c >> 16;
      mp.data[k + 1] = (c >> 8) & 255;
      mp.data[k + 2] = c & 255;
      mp.data[k + 3] = 255;
    }
  ctx.writeData('minimap.png', PNG.sync.write(mp));
  for (const f of ctx.listBuild()) {
    const m = /^global_(\w+)\.json$/.exec(f);
    if (m) ctx.writeData(m[1] + '.json', fs.readFileSync(ctx.path(f)));
  }
  for (const f of ['rail.json', 'rivers.json', 'districts.json'])
    if (ctx.has(f)) ctx.writeData(f, fs.readFileSync(ctx.path(f)));
  ctx.writeData(
    'landmarks.json',
    JSON.stringify(
      P.LANDMARKS.map((l) => ({
        ...l,
        y:
          ctx.has('pads.json') && ctx.readJSON('pads.json')[l.id] !== undefined
            ? ctx.readJSON('pads.json')[l.id]
            : Math.max(0.3, Tm[Math.round((l.z + 24000) / 10) * HM.n + Math.round((l.x + 24000) / 10)]),
      })),
    ),
  );
  const big = g.edges
    .filter((e) => e.cls <= 1 || ((e.st === 'B' || e.st === 'V') && e.cls <= 5))
    .map((e) => ({
      id: e.id,
      cls: e.cls,
      w: r2(e.w),
      swL: e.swL,
      swR: e.swR,
      med: e.med,
      st: e.st,
      lvl: e.lvl,
      br: e.br,
      p: e.pts.map((q) => [r2(q[0]), r2(q[1]), r2(q[2])]),
    }));
  ctx.writeData('majors.json', JSON.stringify(big));
  const had = new Set(big.map((e) => e.id));
  ctx.writeData(
    'bridges.json',
    JSON.stringify(
      g.edges
        .filter((e) => e.st === 'B' && !had.has(e.id))
        .map((e) => ({
          id: e.id,
          cls: e.cls,
          w: r2(e.w),
          st: e.st,
          br: e.br,
          p: e.pts.map((q) => [r2(q[0]), r2(q[1]), r2(q[2])]),
        })),
    ),
  ); // the small ones, for the boats
  // main roads on the ground, only for the strings of lamps seen from afar at night: courses thinned out to 1.5 m
  const thin = (p, tol = 1.5) => {
    const keep = new Uint8Array(p.length),
      st = [[0, p.length - 1]];
    keep[0] = keep[p.length - 1] = 1;
    while (st.length) {
      const [a, b] = st.pop();
      let m = 0,
        k = -1;
      const A = p[a],
        B = p[b],
        l = Math.hypot(B[0] - A[0], B[2] - A[2]) || 1;
      for (let i = a + 1; i < b; i++) {
        const t = ((p[i][0] - A[0]) * (B[0] - A[0]) + (p[i][2] - A[2]) * (B[2] - A[2])) / l / l,
          d = Math.max(
            Math.abs((p[i][0] - A[0]) * (B[2] - A[2]) - (p[i][2] - A[2]) * (B[0] - A[0])) / l,
            Math.abs(A[1] + (B[1] - A[1]) * t - p[i][1]) * 0.7,
          );
        if (d > m) {
          m = d;
          k = i;
        }
      }
      if (m > tol) {
        keep[k] = 1;
        st.push([a, k], [k, b]);
      }
    }
    return p.filter((_, i) => keep[i]);
  };
  ctx.writeData(
    'mainroads.json',
    JSON.stringify(
      g.edges
        .filter((e) => !e.dead && e.st === 'G' && !(e.dist > 0) && e.cls >= 2 && e.cls <= 4)
        .map((e) => ({
          id: e.id,
          cls: e.cls,
          w: Math.round(e.w),
          st: 'G',
          p: thin(e.pts).map((q) => [Math.round(q[0]), Math.round(q[1]), Math.round(q[2])]),
        })),
    ),
  );
  ctx.writeData(
    'world.json',
    JSON.stringify({
      v: 1,
      city: P.CITY,
      archetypes: names,
      tiles: present,
      counts: { buildings: nb, farBoxes: boxes.length, edges: g.edges.length, nodes: g.nodes.length },
    }),
  );
  void Tr;
}
