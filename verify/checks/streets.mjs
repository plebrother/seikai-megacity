// Streets and blocks per pattern and per district, whole city: the numbers of verify/street-stats.mjs (ranges from docs/reference/roads.json and urban-form.json, written there as TARGET) plus what it does not see: blocks too deep, slivers, streets
// nobody lives in, side streets that follow each other too closely on trunk roads, and districts of different patterns that look the same. One district may leave its range by a quarter: a single river or railway bends the numbers of a small quarter.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ROADS as R } from '../../core/constants.js';
import { SpatialGrid, bbox, inPoly } from '../../core/geo.js';
import { reader, DN, cellOf, zoneKey, district, ZONE_LIST, med, r1, r2, r3, Faults } from '../lib/urban-data.mjs';
export const title = 'streets: patterns, depth of blocks, slivers, empty streets, side streets on trunks, look-alikes';
const HOUSES = new Set([
    'COMMERCIAL',
    'MIXED',
    'RES_MID',
    'RES_LOW',
    'OLDTOWN',
    'POOR',
    'HILLSIDE',
    'SUBURB',
    'VERTICAL',
    'HERITAGE',
    'CBD',
  ]),
  script = fileURLToPath(new URL('../street-stats.mjs', import.meta.url));
const stats = (build, by) =>
  new Promise((ok) => {
    const f = path.join(os.tmpdir(), `streets_${process.pid}_${by}.json`);
    execFile(
      process.execPath,
      ['--max-old-space-size=8000', script, '--build', build, '--by', by, '--json', f],
      { cwd: path.dirname(path.dirname(script)), maxBuffer: 1e8 },
      (e, out) => {
        let l = [];
        try {
          l = JSON.parse(fs.readFileSync(f, 'utf8'));
          fs.unlinkSync(f);
        } catch {
          /* reported below */
        }
        ok({ rows: l, out: String(out) });
      },
    );
  });
/** Depth of a rectangle with the same area and outline. */
export const depthOf = (area, per) => {
  const h = per / 4,
    t = h * h - area;
  return t > 0 ? h - Math.sqrt(t) : h;
};
export async function check({ build, ref, log }) {
  const X = reader(build),
    V = ref('urban-form').values,
    faults = new Faults(),
    M = {},
    runs = Promise.all([stats(build, 'pat'), stats(build, 'district')]),
    g = X.graph('net.skt'),
    B = X.pack('blocks.skt').arrays,
    Z = X.arr('zones.u8'),
    D = X.arr('district.u16'),
    { b_f32: F } = X.pack('buildings.skt').arrays,
    pocket = X.has('extras_pocket.json') ? X.json('extras_pocket.json') : [],
    sp = X.has('special_lots.json') ? X.json('special_lots.json').lots : [],
    n = F.length / 9;
  log('read');
  // proof with planted faults: PLANT=1 blows one block of houses up to three times its size and takes all lots away around the middle of the city
  if (process.env.PLANT) {
    const k = Array.from({ length: B.bi.length / 5 }, (_, i) => i).find(
        (i) => B.bi[i * 5 + 1] === 0 && zoneKey[B.bi[i * 5]] === 'RES_LOW' && B.bf[i * 4 + 2] > 3000,
      ),
      r = B.bi[k * 5 + 3];
    for (let i = B.ro[r]; i < B.ro[r + 1]; i++)
      for (const c of [0, 1]) B.P[i * 3 + c] = B.bf[k * 4 + c] + (B.P[i * 3 + c] - B.bf[k * 4 + c]) * 3;
    B.bf[k * 4 + 2] *= 9;
    for (let i = 0; i < n; i++) if (Math.hypot(F[i * 9] - 3000, F[i * 9 + 2] - 9000 + 12000) < 400) F[i * 9] = 23990;
    log('planted at', Math.round(B.bf[k * 4]), Math.round(B.bf[k * 4 + 1]), 'and 3000 -3000');
  }
  // ---- blocks: depth, slivers
  const nb = B.bi.length / 5,
    big = new SpatialGrid(200),
    parks = new Set(pocket.map((p) => `${Math.round(p.x)},${Math.round(p.z)}`)),
    Q = {},
    per = new Map();
  for (const [u, x, z, w, d] of sp) if (w * d > 1500) big.insert([x, z], x, z, x, z);
  let slivers = 0,
    islands = 0,
    banks = 0,
    count = 0,
    deepA = 0,
    allA = 0;
  const at = (k) => [B.bf[k * 4], B.bf[k * 4 + 1]];
  const SG = new SpatialGrid(400);
  for (const q of X.has('superblocks.json') ? X.json('superblocks.json') : []) {
    const b = bbox(q.poly);
    SG.insert({ poly: q.poly, d: q.d, pat: q.pat }, b.x0, b.z0, b.x1, b.z1);
  }
  const own = (x, z) => {
      let r = null;
      SG.query(x, z, x, z, (q) => {
        if (!r && inPoly(q.poly, x, z)) r = q;
      });
      return r;
    },
    dv = (d, pat) => {
      const k = d + ' ' + pat;
      let v = per.get(k);
      if (!v)
        per.set(
          k,
          (v = {
            d,
            pat,
            len: [],
            dep: [],
            dir: new Float64Array(18),
            w: [],
            l: 0,
            deg: [0, 0, 0, 0],
            seg: [],
            bend: 0,
            long: 0,
            x: 0,
            z: 0,
            n: 0,
          }),
        );
      return v;
    };
  for (let k = 0; k < nb; k++) {
    if (B.bi[k * 5 + 1] !== 0) continue;
    const z = zoneKey[B.bi[k * 5]],
      r = B.bi[k * 5 + 3],
      a = B.ro[r],
      b = B.ro[r + 1],
      S = B.bf[k * 4 + 2];
    let p = 0,
      edge = 0,
      ux = 0,
      uz = 0,
      best = 0;
    for (let i = a; i < b; i++) {
      const j = i + 1 < b ? i + 1 : a,
        dx = B.P[j * 3] - B.P[i * 3],
        dz = B.P[j * 3 + 1] - B.P[i * 3 + 1],
        l = Math.hypot(dx, dz);
      p += l;
      if (B.L[i] <= -2) edge += l;
      if (l > best) {
        best = l;
        ux = dx / l;
        uz = dz / l;
      }
    }
    const dep = depthOf(S, p),
      len = S / Math.max(1, dep);
    count++;
    allA += S;
    if (S < 120) islands++;
    else if (dep < 6 && edge > p * 0.15) banks++; /* verge between a road and a railway, a river, a park */
    else if (dep < 6) {
      slivers++;
      const [x, y] = at(k);
      faults.add(
        'strip between two streets, too thin for a house',
        x,
        y,
        `${Math.round(S)} m2, ${r1(dep)} m deep, ${z}`,
        '6 m',
        5 + S / 100,
      );
    }
    const lim = V[`block_depth_${z.toLowerCase()}_m`]?.max;
    if (lim && HOUSES.has(z)) {
      const q = (Q[z] ||= { n: 0, deep: 0, dep: [], len: [] });
      q.n++;
      q.dep.push(dep);
      q.len.push(len);
      const [x, y] = at(k);
      if (dep > lim * 1.15) {
        let special = false;
        const ring = Array.from({ length: b - a }, (_, i) => [B.P[(a + i) * 3], B.P[(a + i) * 3 + 1]]),
          bb = bbox(ring);
        big.query(bb.x0, bb.z0, bb.x1, bb.z1, (q) => {
          if (!special && inPoly(ring, q[0], q[1])) special = true;
        });
        if (!special && !parks.has(`${Math.round(x)},${Math.round(y)}`)) {
          q.deep++;
          deepA += S;
          faults.add(
            'block deeper than allowed',
            x,
            y,
            `${r1(dep)} m, ${z}`,
            lim + ' m',
            15 + (20 * (dep - lim)) / lim,
          );
        }
      }
    }
    const [x, y] = at(k),
      o = own(x, y);
    if (o && S > 200) {
      const v = dv(o.d, o.pat);
      v.len.push(len);
      v.dep.push(dep);
      v.x += x;
      v.z += y;
      v.n++;
    }
  }
  M.blocks = count;
  M.traffic_islands_below_120_m2_per_1000 = r2((1000 * islands) / count);
  /* where streets meet at sharp angles, drawn as green or paving */ M.verges_beside_rail_water_or_park = banks;
  M.thin_strips_per_1000 = r2((1000 * slivers) / count);
  if (slivers / count > 0.01) faults.add('thin strips per 1000 blocks', 0, 0, M.thin_strips_per_1000, 10, 70);
  M.too_deep_share_of_block_land_pct = r2((100 * deepA) / allA);
  if (deepA / allA > 0.02)
    faults.add('land in blocks that are too deep, %', 0, 0, M.too_deep_share_of_block_land_pct, 2, 70);
  M.depth_median = Object.fromEntries(
    Object.entries(Q).map(([z, q]) => {
      const m = med(q.dep),
        v = V[`block_depth_${z.toLowerCase()}_m`];
      if (m < v.min || m > v.max)
        faults.add('median depth of the blocks of a zone', 0, 0, `${z} ${r1(m)}`, `${v.min} to ${v.max}`, 60);
      return [z, `${r1(m)} (${q.deep} of ${q.n} too deep)`];
    }),
  );
  log('blocks');
  // ---- streets without any lot: 5 m raster of the lots, samples every 10 m on both sides
  const N = 9600,
    occ = new Uint8Array(N * N),
    ix = (v) => Math.min(N - 1, Math.max(0, Math.floor((v + 24000) / 5)));
  for (let i = 0; i < n; i++) {
    const o = i * 9,
      x = F[o],
      z = F[o + 2],
      c = Math.cos(F[o + 3]),
      s = Math.sin(F[o + 3]),
      w = F[o + 4],
      d = F[o + 5],
      nu = Math.max(1, Math.ceil(w / 4)),
      nv = Math.max(1, Math.ceil(d / 4));
    for (let q = 0; q <= nv; q++)
      for (let p = 0; p <= nu; p++) {
        const u = (p / nu - 0.5) * w,
          v = (q / nv - 0.5) * d;
        occ[ix(z - u * s + v * c) * N + ix(x + u * c + v * s)] = 1;
      }
  }
  for (const [, x, z, w, d] of sp) {
    const r = Math.min(w, d) / 2;
    for (let v = -r; v <= r; v += 4) for (let u = -r; u <= r; u += 4) occ[ix(z + v) * N + ix(x + u)] = 1;
  }
  for (const p of pocket) {
    const b = bbox(p.ring);
    for (let z = b.z0; z <= b.z1; z += 5) for (let x = b.x0; x <= b.x1; x += 5) occ[ix(z) * N + ix(x)] = 1;
  }
  let bare = 0,
    total = 0,
    bareN = 0;
  const deg = new Map(),
    arms = new Map(),
    minor = (e) => e.cls >= R.STREET && e.cls !== R.MOUNTAIN && e.cls !== R.INDUSTRIAL;
  for (const e of g.edges)
    if (!e.dead && e.lvl === 0 && e.st !== 'T' && e.cls > R.RAMP)
      for (const q of [e.a, e.b]) {
        deg.set(q, (deg.get(q) || 0) + 1);
        (arms.get(q) || arms.set(q, []).get(q)).push(e);
      }
  for (const e of g.edges) {
    if (e.dead || e.lvl !== 0 || e.st !== 'G' || e.cls <= R.RAMP) continue;
    const l = g.length(e),
      P = e.pts,
      mid = P[P.length >> 1],
      o = minor(e) ? own(mid[0], mid[2]) : null;
    if (o) {
      const v = dv(o.d, o.pat);
      v.l += l;
      v.w.push(e.w);
      v.seg.push(l);
      for (let i = 1; i < P.length; i++) {
        const dx = P[i][0] - P[i - 1][0],
          dz = P[i][2] - P[i - 1][2],
          q = Math.hypot(dx, dz);
        let a = Math.atan2(dz, dx);
        a -= Math.floor(a / Math.PI) * Math.PI;
        v.dir[Math.min(17, Math.floor((a / Math.PI) * 18))] += q;
      }
      if (l > 60) {
        v.long++;
        if (l > 1.01 * Math.hypot(P[0][0] - P[P.length - 1][0], P[0][2] - P[P.length - 1][2])) v.bend++;
      }
    }
    if (!minor(e) || l < 45 || e.x?.kind === 'greenway' || e.x?.kind === 'promenade') continue;
    let hit = 0,
      land = 0,
      m = 0;
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1],
        b = P[i],
        q = Math.hypot(b[0] - a[0], b[2] - a[2]);
      for (let s = 5; s < q; s += 10)
        for (const sd of [1, -1]) {
          const h = e.w / 2 + (sd > 0 ? e.swL : e.swR) + 5,
            x = a[0] + ((b[0] - a[0]) * s) / q + (sd * (b[2] - a[2]) * h) / q,
            z = a[2] + ((b[2] - a[2]) * s) / q - (sd * (b[0] - a[0]) * h) / q;
          m++;
          if (ZONE_LIST[Z[cellOf(x, z)]].urban) land++;
          const p = ix(z) * N + ix(x);
          if (occ[p] || occ[p + 1] || occ[p - 1] || occ[p + N] || occ[p - N]) hit++;
        }
    }
    if (land < m * 0.6) continue;
    total += l;
    if (!hit) {
      bare += l;
      bareN++;
      faults.add(
        'street without any lot',
        mid[0],
        mid[2],
        Math.round(l) + ' m, ' + zoneKey[Z[cellOf(mid[0], mid[2])]],
        'lots on one side',
        10 + l / 40,
      );
    }
  }
  M.minor_streets_km = Math.round(total / 1000);
  M.streets_without_lots_pct = r2((100 * bare) / total);
  M.streets_without_lots = bareN;
  if (bare / total > 0.02)
    faults.add('streets without any lot, % of the length', 0, 0, M.streets_without_lots_pct, 2, 70);
  log('streets');
  // ---- side streets on trunk roads: two mouths on one side closer than 30 m (junction_spacing_local_m.min)
  {
    const lim = 30;
    let near = 0,
      pairs = 0;
    const seg = [],
      side = (e, q) => {
        const p = e.a === q ? e.pts : e.pts.slice().reverse();
        return [p[1][0] - p[0][0], p[1][2] - p[0][2]];
      };
    for (const e of g.edges) {
      if (e.dead || e.cls !== R.TRUNK || e.lvl !== 0 || e.st !== 'G') continue;
      const l = g.length(e);
      if ((deg.get(e.a) || 0) < 3 || (deg.get(e.b) || 0) < 3) continue;
      seg.push(l);
      if (l >= lim) continue;
      const P = e.pts,
        dx = P[P.length - 1][0] - P[0][0],
        dz = P[P.length - 1][2] - P[0][2],
        sg = (q) =>
          new Set(
            (arms.get(q) || []).filter(minor).map((a) => {
              const [u, v] = side(a, q);
              return Math.sign(dx * v - dz * u);
            }),
          );
      const A = sg(e.a),
        C = sg(e.b);
      pairs++;
      if ([...A].some((s) => C.has(s))) {
        near++;
        faults.add('side streets crowd on a trunk road', P[0][0], P[0][2], r1(l) + ' m', lim + ' m', 20 + lim - l);
      }
    }
    M.trunk_junction_spacing_median_m = Math.round(med(seg));
    M.trunk_mouths_closer_than_30_m = near;
  }
  // ---- junctions per district
  for (const [q, k] of deg) {
    const v = g.nodes[q],
      A = arms.get(q);
    if (k === 2 || !A.every(minor)) continue;
    const o = own(v.x, v.z);
    if (o) dv(o.d, o.pat).deg[k === 1 ? 0 : k === 3 ? 1 : k === 4 ? 2 : 3]++;
  }
  // ---- look-alikes: distance of the vectors in standard deviations
  const L = [];
  for (const v of per.values()) {
    const t = v.deg.reduce((a, b) => a + b, 0),
      s = v.dir.reduce((a, b) => a + b, 0);
    if (v.n < 60 || v.l < 6000 || t < 40) continue;
    let h = 0;
    for (const q of v.dir) if (q) h -= (q / s) * Math.log(q / s);
    L.push({
      ...v,
      f: [
        Math.log(med(v.len)),
        Math.log(med(v.dep)),
        h / Math.log(18),
        v.deg[0] / t,
        (v.deg[2] + v.deg[3]) / t,
        med(v.w),
        v.w.filter((q) => q < 4.5).length / v.w.length,
        Math.log(med(v.seg)),
        v.bend / Math.max(1, v.long),
      ],
    });
  }
  const K = L[0]?.f.length || 0,
    sd = Array.from({ length: K }, (_, i) => {
      const a = L.map((v) => v.f[i]),
        m = a.reduce((p, q) => p + q, 0) / a.length;
      return Math.sqrt(a.reduce((p, q) => p + (q - m) ** 2, 0) / a.length) || 1;
    }),
    far = (a, b) => Math.sqrt(a.f.reduce((s, v, i) => s + ((v - b.f[i]) / sd[i]) ** 2, 0) / K),
    other = [],
    same = [];
  for (let i = 0; i < L.length; i++)
    for (let j = 0; j < i; j++)
      if (L[i].d !== L[j].d) (L[i].pat === L[j].pat ? same : other).push([far(L[i], L[j]), L[i], L[j]]);
  other.sort((a, b) => a[0] - b[0]);
  const LIM = 0.4,
    alike = other.filter((q) => q[0] < LIM);
  M.districts_compared = L.length;
  M.distance_same_pattern_median = r2(med(same.map((q) => q[0])));
  M.distance_other_pattern_median = r2(med(other.map((q) => q[0])));
  M.look_alikes = alike.length;
  for (const [d, a, b] of alike)
    faults.add(
      'districts of different patterns look the same',
      a.x / a.n,
      a.z / a.n,
      `${a.d} ${district.get(a.d)?.zh} ${a.pat} / ${b.d} ${district.get(b.d)?.zh} ${b.pat}: ${r2(d)}`,
      LIM,
      40 + (LIM - d) * 40,
    );
  if (M.distance_same_pattern_median > M.distance_other_pattern_median)
    faults.add(
      'patterns do not differ more than districts of one pattern',
      0,
      0,
      M.distance_same_pattern_median,
      M.distance_other_pattern_median,
      80,
    );
  log('vectors');
  // ---- numbers of street-stats
  const [p, d] = await runs,
    src = fs.readFileSync(script, 'utf8'),
    T = new Function(
      src
        .slice(
          src.indexOf('export const TARGET = ') + 7,
          src.indexOf('\n};', src.indexOf('export const TARGET = ')) + 3,
        )
        .replace('const TARGET =', 'return'),
    )(),
    out = [];
  if (!p.rows.length) faults.add('street-stats gave no result', 0, 0, p.out.slice(-200), '', 99);
  for (const r of p.rows)
    for (const [k, [lo, hi]] of Object.entries(T[r.pat] || {}))
      if (r.km2 > 0.3 && (r[k] < lo || r[k] > hi)) {
        out.push(`${r.pat} ${k} ${r3(r[k])}`);
        faults.add('pattern out of range', 0, 0, `${r.pat} ${k} ${r3(r[k])}`, `${lo} to ${hi}`, 65);
      }
  let dn = 0,
    dc = 0;
  for (const r of d.rows)
    for (const [k, [lo, hi]] of Object.entries(T[r.pat] || {}))
      if (r.km2 > 0.8) {
        dc++;
        if (r[k] < lo * 0.75 - 0.02 || r[k] > hi * 1.25 + 0.02) {
          dn++;
          const v = per.get(r.key.split(' ')[0] + ' ' + r.pat);
          faults.add(
            'district out of range',
            v ? v.x / v.n : 0,
            v ? v.z / v.n : 0,
            `${r.key} ${k} ${r3(r[k])}`,
            `${lo} to ${hi}, a quarter more allowed`,
            25,
          );
        }
      }
  M.patterns_out_of_range = out;
  M.district_values_out_of_range = `${dn} of ${dc}`;
  // self test: a block of 200 x 100 m is 100 m deep, a strip of 60 x 2 m is a sliver
  if (Math.abs(depthOf(20000, 600) - 100) > 0.01 || depthOf(120, 124) > 2.01)
    faults.add('depth formula wrong', 0, 0, depthOf(20000, 600), 100, 999);
  M.faults = faults.n;
  const soft = new Set([
    'strip between two streets, too thin for a house',
    'block deeper than allowed',
    'street without any lot',
    'district out of range',
    'side streets crowd on a trunk road',
    'districts of different patterns look the same',
  ]);
  return { pass: !Object.keys(faults.n).some((k) => !soft.has(k)) && near10(M), metrics: M, failures: faults.list() };
}
/** Single places are tolerated in small number: a city of 48 km has odd corners. */
const near10 = (M) => M.trunk_mouths_closer_than_30_m <= 25 && M.look_alikes <= 3;
