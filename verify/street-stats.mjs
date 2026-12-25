// Numbers of the street network and the blocks per street pattern, beside the ranges of the reference notes (docs/reference/roads.json, urban-form.json).
//   node verify/street-stats.mjs [--build build/dev/<name>] [--rect x0,z0,x1,z1] [--pat organic_tokyo] [--by pat|district] [--json out.json]
// Exits with 1 when a pattern with more than 0.3 km2 of land is out of range (marked with !). Region runs: only what lies well inside the region counts, because the
// surroundings of a region keep their main roads only. Takes about 5 s for the whole city.
import os from 'node:os';
try {
  os.setPriority(os.constants.priority[process.env.HEAVY_FIRST ? 'PRIORITY_BELOW_NORMAL' : 'PRIORITY_LOW']);
} catch {
  /* keep the normal one */
}
import fs from 'node:fs';
import { makeCtx } from '../gen/lib/ctx.mjs';
import { LU, ROADS as R } from '../core/constants.js';
import { SpatialGrid, bbox, inPoly } from '../core/geo.js';
import * as P from '../plan/masterplan.js';

const A = process.argv.slice(2),
  arg = (k, d) => {
    const i = A.indexOf('--' + k);
    return i >= 0 ? A[i + 1] : d;
  };
const build = arg('build', 'build'),
  by = arg('by', 'pat'),
  only = arg('pat', ''),
  rect = arg('rect')?.split(',').map(Number),
  ctx = makeCtx({ build, base: 'build', data: 'build/.tmp-data' });

/** Target ranges [low, high]. den: street length km per km2 of quarter; area: share of road land (kerb to kerb and sidewalks); four, dead: share of all nodes with four arms / one arm;
 *  seg: median length between nodes, m; blk: median block area, m2; thin: share of street length with a carriageway below 4.5 m; bend: share of streets longer than 60 m that are not straight.
 *  Sources: roads.json road_density_*, road_area_ratio_*, four_way_share_*, dead_end_share_*, street_segment_length_median_m; urban-form.json block_*; wider where a pattern is a special case. */
export const TARGET = {
  grid_cbd: {
    den: [12, 24],
    area: [0.2, 0.34],
    four: [0.3, 0.75],
    dead: [0, 0.05],
    seg: [55, 130],
    blk: [3000, 12000],
    thin: [0, 0.15],
    bend: [0, 0.3],
  },
  grid_commercial: {
    den: [18, 34],
    area: [0.2, 0.36],
    four: [0.28, 0.7],
    dead: [0, 0.07],
    seg: [40, 85],
    blk: [1000, 4500],
    thin: [0.05, 0.5],
    bend: [0, 0.4],
  },
  organic_tokyo: {
    den: [18, 32],
    area: [0.13, 0.26],
    four: [0.12, 0.3],
    dead: [0.05, 0.17],
    seg: [35, 75],
    blk: [1200, 5000],
    thin: [0.3, 0.85],
    bend: [0.25, 1],
  },
  grid_shitamachi: {
    den: [20, 34],
    area: [0.16, 0.28],
    four: [0.25, 0.6],
    dead: [0.02, 0.12],
    seg: [35, 75],
    blk: [1000, 4000],
    thin: [0.3, 0.85],
    bend: [0, 0.35],
  },
  hillside_contour: {
    den: [10, 26],
    area: [0.1, 0.24],
    four: [0.03, 0.2],
    dead: [0.08, 0.3],
    seg: [40, 95],
    blk: [1500, 7000],
    thin: [0.3, 0.95],
    bend: [0.45, 1],
  },
  danchi_estate: {
    den: [7, 17],
    area: [0.09, 0.22],
    four: [0.05, 0.35],
    dead: [0.05, 0.3],
    seg: [50, 140],
    blk: [7000, 40000],
    thin: [0, 0.6],
    bend: [0.1, 1],
  },
  industrial_super: {
    den: [4, 12],
    area: [0.07, 0.2],
    four: [0.1, 0.65],
    dead: [0, 0.25],
    seg: [120, 340],
    blk: [20000, 120000],
    thin: [0, 0.25],
    bend: [0, 0.4],
  },
  port_yard: {
    den: [3, 11],
    area: [0.05, 0.2],
    four: [0.05, 0.6],
    dead: [0, 0.3],
    seg: [150, 450],
    blk: [30000, 250000],
    thin: [0, 0.25],
    bend: [0, 0.4],
  },
  suburb_loop: {
    den: [14, 26],
    area: [0.13, 0.24],
    four: [0.04, 0.22],
    dead: [0.08, 0.3],
    seg: [40, 90],
    blk: [1800, 7000],
    thin: [0.1, 0.85],
    bend: [0.35, 1],
  },
  radial_garden: {
    den: [14, 26],
    area: [0.14, 0.27],
    four: [0.1, 0.4],
    dead: [0, 0.12],
    seg: [45, 95],
    blk: [1800, 7000],
    thin: [0.1, 0.8],
    bend: [0.35, 1],
  },
  london_crescent: {
    den: [10, 22],
    area: [0.14, 0.28],
    four: [0.05, 0.25],
    dead: [0.08, 0.3],
    seg: [45, 105],
    blk: [2500, 11000],
    thin: [0.05, 0.6],
    bend: [0.2, 1],
  },
  vertical_ladder: {
    den: [14, 34],
    area: [0.18, 0.38],
    four: [0.25, 0.7],
    dead: [0.02, 0.16],
    seg: [35, 90],
    blk: [1500, 5500],
    thin: [0.05, 0.6],
    bend: [0, 0.45],
  },
  waterfront_canal: {
    den: [9, 20],
    area: [0.14, 0.3],
    four: [0.15, 0.6],
    dead: [0, 0.14],
    seg: [55, 130],
    blk: [4000, 20000],
    thin: [0, 0.4],
    bend: [0, 0.6],
  },
  campus: {
    den: [6, 18],
    area: [0.08, 0.22],
    four: [0.08, 0.45],
    dead: [0.02, 0.3],
    seg: [60, 180],
    blk: [8000, 60000],
    thin: [0, 0.6],
    bend: [0.1, 1],
  },
  temple_town: {
    den: [14, 28],
    area: [0.12, 0.25],
    four: [0.12, 0.45],
    dead: [0.05, 0.2],
    seg: [35, 85],
    blk: [1800, 9000],
    thin: [0.3, 0.9],
    bend: [0.05, 0.8],
  },
  slum_maze: {
    den: [26, 46],
    area: [0.13, 0.28],
    four: [0.1, 0.32],
    dead: [0.1, 0.32],
    seg: [20, 50],
    blk: [450, 2500],
    thin: [0.55, 1],
    bend: [0.1, 1],
  },
  farm_rural: {
    den: [2, 9],
    area: [0.015, 0.09],
    four: [0.08, 0.5],
    dead: [0.03, 0.3],
    seg: [90, 340],
    blk: [20000, 140000],
    thin: [0.1, 0.95],
    bend: [0.05, 1],
  },
  resort_loop: {
    den: [5, 15],
    area: [0.08, 0.25],
    four: [0.05, 0.4],
    dead: [0.02, 0.25],
    seg: [60, 190],
    blk: [8000, 70000],
    thin: [0, 0.5],
    bend: [0.3, 1],
  },
};
const FMT = {
  den: (v) => v.toFixed(1),
  area: (v) => (v * 100).toFixed(0) + '%',
  four: (v) => (v * 100).toFixed(0) + '%',
  dead: (v) => (v * 100).toFixed(0) + '%',
  seg: (v) => v.toFixed(0) + 'm',
  blk: (v) => v.toFixed(0),
  thin: (v) => (v * 100).toFixed(0) + '%',
  bend: (v) => (v * 100).toFixed(0) + '%',
};
const med = (a) => (a.length ? a.sort((x, y) => x - y)[a.length >> 1] : 0);

export function measure() {
  const g = ctx.readGraph(ctx.has('net.skt') ? 'net.skt' : 'net_raw.skt'),
    dist = ctx.readArr('district.u16'),
    byId = new Map(P.DISTRICTS.map((d) => [d.id, d])),
    B = ctx.readPack('blocks.skt').arrays;
  let box = rect;
  if (!box && build !== 'build') {
    const X = [],
      Z = [];
    for (let i = 0; i < B.bi.length / 5; i++)
      if (B.bi[i * 5 + 1] === 0) {
        X.push(B.bf[i * 4]);
        Z.push(B.bf[i * 4 + 1]);
      }
    const m = (a, f) => a.reduce((p, q) => f(p, q));
    if (X.length && m(X, Math.max) - m(X, Math.min) < 20000)
      box = [m(X, Math.min) + 40, m(Z, Math.min) + 40, m(X, Math.max) - 40, m(Z, Math.max) - 40];
  }
  // streets, junctions and blocks inside a superblock count for the pattern that drew them: the borders of the raster of districts are not the borders of the superblocks. Main roads and what lies outside count by the raster
  const SG = new SpatialGrid(400);
  for (const q of ctx.has('superblocks.json') ? ctx.readJSON('superblocks.json') : []) {
    const b = bbox(q.poly);
    SG.insert(q, b.x0, b.z0, b.x1, b.z1);
  }
  const own = (x, z) => {
    let r = null;
    SG.query(x, z, x, z, (q) => {
      if (!r && inPoly(q.poly, x, z) && !q.holes.some((h) => inPoly(h, x, z))) r = q;
    });
    return r;
  };
  const key = (x, z, side = true) => {
    if (box && (x < box[0] || x > box[2] || z < box[1] || z > box[3])) return null;
    const i = Math.max(0, Math.min(LU.n - 1, Math.floor((x + 24000) / LU.res))),
      j = Math.max(0, Math.min(LU.n - 1, Math.floor((z + 24000) / LU.res))),
      o = side ? own(x, z) : null,
      d = byId.get(o ? o.d : dist[j * LU.n + i]),
      pat = o ? o.pat : d?.pat;
    if (!d || (only && pat !== only)) return null;
    return by === 'pat' ? pat : `${d.id} ${d.zh} ${pat}`;
  };
  const S = new Map(),
    at = (k) => {
      let s = S.get(k);
      if (!s)
        S.set(
          k,
          (s = {
            pat: k.split(' ').pop(),
            len: 0,
            road: 0,
            block: 0,
            blocks: 0,
            n1: 0,
            n3: 0,
            n4: 0,
            n5: 0,
            seg: [],
            blk: [],
            depth: [],
            thin: 0,
            minor: 0,
            long: 0,
            bent: 0,
            sharp: 0,
            corner: 0,
            cls: {},
          }),
        );
      return s;
    };
  const E = g.edges.filter((e) => !e.dead && e.cls !== R.EXPRESSWAY && e.cls !== R.RAMP && e.lvl <= 0 && e.st !== 'T'),
    deg = new Map(),
    dir = new Map(),
    add = (n, d) => {
      deg.set(n, (deg.get(n) || 0) + 1);
      (dir.get(n) || dir.set(n, []).get(n)).push(d);
    };
  for (const e of E) {
    const p = e.pts,
      l = g.length(e),
      m = p[p.length >> 1],
      k = key(m[0], m[2], e.dist > 0),
      q = p.length,
      u = (a, b) => Math.atan2(p[b][2] - p[a][2], p[b][0] - p[a][0]);
    add(e.a, u(0, Math.min(q - 1, 1)));
    add(e.b, u(q - 1, Math.max(0, q - 2)));
    if (!k) continue;
    const s = at(k);
    s.len += l;
    s.road += l * (e.w + e.swL + e.swR);
    s.cls[e.cls] = (s.cls[e.cls] || 0) + l;
    s.seg.push(l);
    if (e.cls >= R.STREET && e.cls !== R.MOUNTAIN && e.cls !== R.INDUSTRIAL) {
      s.minor += l;
    }
    if (e.w < 4.5) s.thin += l;
    if (l > 60) {
      s.long++;
      if (l > 1.01 * Math.hypot(p[0][0] - p[q - 1][0], p[0][2] - p[q - 1][2])) s.bent++;
    }
  }
  for (const [n, d] of deg) {
    const v = g.nodes[n],
      k = key(v.x, v.z);
    if (!k || d === 2) continue;
    const s = at(k);
    if (d === 1) s.n1++;
    else if (d === 3) s.n3++;
    else if (d === 4) s.n4++;
    else s.n5++;
    const a = dir
      .get(n)
      .slice()
      .sort((x, y) => x - y);
    for (let i = 0; i < a.length; i++) {
      let w = a[(i + 1) % a.length] - a[i];
      if (w <= 0) w += 2 * Math.PI;
      if (a.length > 2) {
        s.corner++;
        if (w < 0.7) s.sharp++;
      }
    }
  }
  for (let i = 0; i < B.bi.length / 5; i++) {
    const mode = B.bi[i * 5 + 1];
    if (mode === 1) continue;
    const x = B.bf[i * 4],
      z = B.bf[i * 4 + 1],
      a = B.bf[i * 4 + 2],
      k = key(x, z);
    if (!k) continue;
    const s = at(k);
    s.block += a;
    /* 0 city block, 2 farmland */ s.blocks++;
    if (a > 200) s.blk.push(a);
  }
  const out = [];
  for (const [k, s] of S) {
    const land = s.block + s.road,
      n = s.n1 + s.n3 + s.n4 + s.n5 || 1;
    out.push({
      key: k,
      pat: s.pat,
      km2: land / 1e6,
      den: s.len / 1000 / (land / 1e6 || 1),
      area: s.road / (land || 1),
      four: (s.n4 + s.n5) / n,
      dead: s.n1 / n,
      five: s.n5 / n,
      seg: med(s.seg),
      blk: med(s.blk),
      p90: s.blk.length ? s.blk[Math.floor(s.blk.length * 0.9)] : 0,
      thin: s.thin / (s.len || 1),
      bend: s.bent / (s.long || 1),
      sharp: s.sharp / (s.corner || 1),
      blocks: s.blocks,
      cls: s.cls,
    });
  }
  return out.sort((a, b) => b.km2 - a.km2);
}
const rows = measure(),
  F = Object.keys(FMT);
let bad = 0;
console.log(`${ctx.has('net.skt') ? 'net.skt' : 'net_raw.skt'} of ${build}`);
console.log(
  'pattern'.padEnd(by === 'pat' ? 18 : 34),
  'km2'.padStart(6),
  ...F.map((f) => f.padStart(8)),
  'p90 blk'.padStart(8),
  '<40deg'.padStart(7),
  '  lengths by class (km)',
);
for (const r of rows) {
  const T = TARGET[r.pat],
    big = r.km2 > 0.3;
  const c = F.map((f) => {
    const o = T && (r[f] < T[f][0] || r[f] > T[f][1]);
    if (o && big) bad++;
    return ((o ? '!' : '') + FMT[f](r[f])).padStart(8);
  });
  console.log(
    r.key.padEnd(by === 'pat' ? 18 : 34),
    r.km2.toFixed(2).padStart(6),
    ...c,
    r.p90.toFixed(0).padStart(8),
    (r.sharp * 100).toFixed(1).padStart(6) + '%',
    '  ' +
      Object.entries(r.cls)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([k, v]) => `${Object.keys(R).find((q) => R[q] === +k)} ${(v / 1000).toFixed(1)}`)
        .join(', '),
  );
  if (T && (only || rows.length < 4))
    console.log(
      '   target'.padEnd(by === 'pat' ? 18 : 34),
      ''.padStart(6),
      ...F.map((f) => `${FMT[f](T[f][0])}-${FMT[f](T[f][1])}`.padStart(8)),
    );
}
if (arg('json')) fs.writeFileSync(arg('json'), JSON.stringify(rows, null, 1));
console.log(bad ? `${bad} values out of range (!)` : 'all values in range');
process.exit(bad ? 1 : 0);
