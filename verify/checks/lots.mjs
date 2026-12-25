// Lots of the whole city: do they overlap roads, water, rails or each other (exact rectangles, all 2.7 million), do they reach a street, are their sizes, storeys, coverage, heights and foundations those of the reference (docs/reference/urban-form.json)?
// Judged by the zone raster at the lot. Sizes and storeys leave out lots within 45 m of another zone (a block has one zone, the raster runs through it). Values whose reference is of low confidence are reported in low_confidence and only judged when they are off by more than half.
// Coverage and floor area: boxes of the far model (footprints on the ground), share of the building land = city blocks without parks and open lots. One footprint takes 0.5 ms, so every zone is represented by 4000 lots spread evenly over the city (error about 0.5 points).
import { parallel } from '../../gen/lib/parallel.mjs';
import { loadRegistry } from '../../src/buildings/index.js';
import { ROADS as R } from '../../core/constants.js';
import {
  reader,
  DN,
  cellOf,
  zoneKey,
  ZONE_LIST,
  unpackInfo,
  sortCells,
  bands,
  sharedCopy,
  med,
  r1,
  r2,
  Faults,
} from '../lib/urban-data.mjs';
export const title = 'lots: overlaps, access, sizes, storeys, coverage, heights, foundations';
const TOL = 0.05; // metres; lots are made 0.015 smaller than their place on every side, road borders are rounded to centimetres
const OPEN = new Set(['carpark', 'vacant', 'sports', 'allotment', 'cemetery', 'garden_square']),
  BIN = [1, 2, 3, 5, 9, 14, 999],
  NAMES = ['1f', '2f', '3f', '4f_to_5f', '6f_to_9f', '10f_to_14f', '15f_plus'];
/** Straight pieces of everything a lot may not touch: [ax, az, bx, bz, half width a, half width b, kind 1 drawn ribbon of a road | 2 rail | 3 river | 4 whole course of a road, only for the question whether a lot reaches a street]. Elevated decks count where they hang lower than 5 m above the ground of the lot. */
/** Course of the drawn ribbon of an edge: between the two junction polygons (trims ta, tb), which are looked at by themselves. */
function drawn(e, g) {
  const L = g.length(e),
    a = e.ta || 0,
    b = L - (e.tb || 0);
  if (b - a < 0.05) return [];
  const o = [],
    P = e.pts;
  let s = 0;
  for (let i = 1; i < P.length; i++) {
    const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]),
      at = (t) => [
        P[i - 1][0] + ((P[i][0] - P[i - 1][0]) * t) / l,
        P[i - 1][1],
        P[i - 1][2] + ((P[i][2] - P[i - 1][2]) * t) / l,
      ];
    if (l > 0 && s + l > a && s < b) {
      if (!o.length) o.push(at(Math.max(0, a - s)));
      o.push(at(Math.min(l, b - s)));
    }
    s += l;
  }
  return o;
}
export function linear({ g, rail, rivers, T }) {
  const L = [],
    ids = [],
    h = (x, z) => T[Math.round((z + 24000) / 10) * 4801 + Math.round((x + 24000) / 10)];
  for (const e of g.edges) {
    if (e.dead || e.st === 'T' || e.lvl > 0 || e.st === 'V') continue;
    for (let i = 1; i < e.pts.length; i++) {
      L.push(e.pts[i - 1][0], e.pts[i - 1][2], e.pts[i][0], e.pts[i][2], e.w / 2, e.w / 2, 4);
      ids.push(e.id);
    }
    const p = drawn(e, g),
      hw = Math.min(e.w / 2 + (e.swL || 0), e.w / 2 + (e.swR || 0)),
      same = Math.abs((e.swL || 0) - (e.swR || 0)) < 0.05;
    for (let i = 1; i < p.length; i++) {
      let ax = p[i - 1][0],
        az = p[i - 1][2],
        bx = p[i][0],
        bz = p[i][2];
      const l = Math.hypot(bx - ax, bz - az);
      if (l < 0.01) continue;
      let H = hw;
      if (!same) {
        const s = ((e.swR || 0) - (e.swL || 0)) / 2,
          nx = -(bz - az) / l,
          nz = (bx - ax) / l;
        H = (e.w + (e.swL || 0) + (e.swR || 0)) / 2;
        ax += nx * s;
        bx += nx * s;
        az += nz * s;
        bz += nz * s;
      }
      L.push(ax, az, bx, bz, H, H, 1);
      ids.push(e.id);
    }
  }
  for (const l of rail.lines) {
    if (l.kind === 'tram' || l.kind === 'ropeway' || l.kind === 'monorail') continue;
    const w = (l.tracks * 4.2) / 2 - 0.6;
    for (let i = 1; i < l.pts.length; i++) {
      const s = l.st[i - 1],
        a = l.pts[i - 1],
        b = l.pts[i];
      if (s === 'T' || s === 'B' || (s === 'V' && (a[1] + b[1]) / 2 - h((a[0] + b[0]) / 2, (a[2] + b[2]) / 2) > 5))
        continue;
      L.push(a[0], a[2], b[0], b[2], w, w, 2);
      ids.push(-1);
    }
  }
  for (const r of rivers.rivers)
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1],
        b = r.pts[i];
      if (Math.max(Math.abs(a.x), Math.abs(a.z)) > 24000) continue;
      L.push(a.x, a.z, b.x, b.z, a.w / 2, b.w / 2, 3);
    }
  const o = Float32Array.from(L);
  o.id = ids;
  return o;
}
/** Overlaps and missing access of a set of lots; also used by the self test with planted faults. */
export async function touch({ F, U, seg, W, J }) {
  const n = U.length / 3,
    C = 40,
    G = sortCells(n, C, (i) => [F[i * 9], F[i * 9 + 2], F[i * 9], F[i * 9 + 2]]),
    m = seg.length / 7,
    SG = sortCells(m, C, (i) => {
      const o = i * 7,
        h = seg[o + 4];
      return [
        Math.min(seg[o], seg[o + 2]) - h,
        Math.min(seg[o + 1], seg[o + 3]) - h,
        Math.max(seg[o], seg[o + 2]) + h,
        Math.max(seg[o + 1], seg[o + 3]) + h,
      ];
    });
  let maxr = 0;
  for (let i = 0; i < n; i++) maxr = Math.max(maxr, Math.hypot(F[i * 9 + 4], F[i * 9 + 5]) / 2);
  const shared = {
    F,
    U,
    ...G,
    seg: sharedCopy(seg),
    sstart: SG.start,
    sorder: SG.order,
    water: W,
    wn: 4801,
    jo: J ? sharedCopy(J.off) : null,
    jp: J ? sharedCopy(J.P) : null,
    js: J
      ? sortCells(J.off.length - 1, C, (i) => {
          let a = 1e9,
            b = 1e9,
            c = -1e9,
            d = -1e9;
          for (let k = J.off[i]; k < J.off[i + 1]; k++) {
            a = Math.min(a, J.P[k * J.n]);
            c = Math.max(c, J.P[k * J.n]);
            b = Math.min(b, J.P[k * J.n + 1]);
            d = Math.max(d, J.P[k * J.n + 1]);
          }
          return a > c ? [-23999, -23999, -23999, -23999] : [a, b, c, d];
        })
      : null,
    jn: J?.n || 2,
    tol: TOL,
    maxr: Math.min(maxr, 130),
  };
  const out = await parallel(
    new URL('../lib/urban-kernel.mjs', import.meta.url),
    bands(G.CN, 60).map((b) => ({ kind: 'overlap', ...b })),
    { shared },
  );
  const M = {};
  for (const o of out) for (const k in o.M) M[k] = (M[k] || 0) + o.M[k];
  return { M, bad: out.flatMap((o) => o.bad).sort((a, b) => b[3] - a[3]), far: out.flatMap((o) => o.far) };
}
export async function check({ build, ref, log }) {
  const X = reader(build),
    V = ref('urban-form').values,
    Rd = ref('roads').values || ref('roads'),
    { meta, arrays } = X.pack('buildings.skt'),
    F = sharedCopy(arrays.b_f32),
    U = sharedCopy(arrays.b_u32),
    n = U.length / 3,
    g = X.graph('net.skt'),
    T = X.arr('terrain.f32'),
    Z = X.arr('zones.u8'),
    W = sharedCopy(X.arr('water_mask.u8')),
    blocks = X.pack('blocks.skt').arrays,
    Jn = X.pack('junctions.skt').arrays,
    J = { off: Jn.off, P: Jn.P, n: 2 },
    faults = new Faults(),
    M = { lots: n, low_confidence: [] };
  const reg = await loadRegistry(),
    A = meta.archetypes.map((id) => reg.byId.get(id)),
    name = (i) => meta.archetypes[U[i * 3]],
    at = (i) => [F[i * 9], F[i * 9 + 2]];
  log('read');
  // ---- overlaps, access
  const seg = linear({ g, rail: X.json('rail.json'), rivers: X.json('rivers.json'), T }),
    O = await touch({ F, U, seg, W, J });
  log('overlaps');
  const KIND = [
    'two lots overlap',
    'lot on a road',
    'lot on a railway',
    'lot in a river or canal',
    'lot in the sea',
    'lot on a junction',
  ];
  Object.assign(M, {
    overlaps: {
      lots: O.M.lot,
      roads: O.M.road,
      junctions: O.M.junction,
      rails: O.M.rail,
      rivers: O.M.river,
      sea: O.M.mask,
    },
  });
  const dep = { below_10_cm: 0, below_50_cm: 0, more: 0 };
  for (const [k, i, j, v] of O.bad) {
    faults.add(
      KIND[k],
      ...at(i),
      r2(v) + (k === 4 ? ' corners' : ' m'),
      k === 4 ? 0 : TOL + ' m',
      100 + Math.min(v, 60),
      { lot: name(i), ...(k === 1 && j >= 0 ? { edge: seg.id[j] } : {}) },
    );
    if (k === 1) dep[v < 0.1 ? 'below_10_cm' : v < 0.5 ? 'below_50_cm' : 'more']++;
  }
  M.overlaps_with_roads_listed = dep;
  M.front_without_street = O.M.none;
  for (const [i, d] of O.far)
    if (zoneKey[unpackInfo(U[i * 3 + 2]).zone] !== 'FARM' || d > 24)
      /* farmhouses stand behind the edge of their field, at the end of a farm track */ faults.add(
        'front far from any street',
        ...at(i),
        r1(d) + ' m',
        '8 m',
        20 + Math.min(30, d / 10),
        { lot: name(i) },
      );
  {
    let k = 0;
    for (const a of A) if (!a) k++;
    if (k) faults.add('unknown types', 0, 0, k, 0, 99);
  }
  // self test: a lot is laid over its neighbour, one onto a trunk road; both have to be found
  {
    const e = g.edges.find(
        (q) => q.cls === R.TRUNK && q.lvl === 0 && q.st === 'G' && q.pts.length > 2 && Math.abs(q.pts[1][0]) < 20000,
      ),
      P = e.pts[1],
      f = sharedCopy(
        new Float32Array([
          1000,
          0,
          1000,
          0.3,
          10,
          14,
          6,
          1,
          0,
          1006,
          0,
          1003,
          0.3,
          10,
          14,
          6,
          1,
          0,
          P[0],
          0,
          P[2],
          0,
          9,
          9,
          6,
          1,
          0,
        ]),
      ),
      t = await touch({ F: f, U: sharedCopy(new Uint32Array(9)), seg, W });
    M.self_test = t.M.lot === 1 && t.M.road >= 1 ? 'planted overlaps found' : 'FAILED';
    if (M.self_test === 'FAILED')
      faults.add('the check does not find planted overlaps', 0, 0, JSON.stringify(t.M), '', 999);
  }
  // ---- zones: sizes, storeys, coverage
  const zi = (x, z) => Z[cellOf(x, z)],
    row = () => ({ n: 0, all: 0, a: [], fl: 0, h: new Float64Array(7), foot: 0, gfa: 0, land: 0, inner: 0 }),
    Q = zoneKey.map(row),
    net = new Float64Array(32),
    km = new Float64Array(32);
  for (const v of Z) km[v] += 4e-4;
  for (let k = 0; k < blocks.bi.length / 5; k++)
    if (blocks.bi[k * 5 + 1] === 0) net[blocks.bi[k * 5]] += blocks.bf[k * 4 + 2];
  if (X.has('extras_pocket.json')) for (const p of X.json('extras_pocket.json')) net[p.zn] -= p.area;
  if (X.has('special_lots.json'))
    for (const [u, x, z, w, d] of X.json('special_lots.json').lots) if (OPEN.has(u)) net[zi(x, z)] -= w * d;
  const H = { tall_for_street: 0, judged: 0, deep: 0, sunk: 0, steep: 0 },
    drops = [],
    small = [0, 0],
    lowrise = [0, 0];
  const lvl = (x, z) => T[Math.round((z + 24000) / 10) * 4801 + Math.round((x + 24000) / 10)];
  // inside the zone DANCHI some neighbourhoods stay ordinary town with houses (real estates are islands between older housing): counted by themselves, the reference speaks of estates
  const TW = [0, 0],
    TOWN = new Set(['RES_LOW', 'RES_MID', 'SUBURB'].map((q) => zoneKey.indexOf(q))),
    dz = zoneKey.indexOf('DANCHI'),
    town = (i) => zi(...at(i)) === dz && TOWN.has(unpackInfo(U[i * 3 + 2]).zone),
    SZ = 4000,
    cz = new Uint32Array(32),
    pick = Array.from({ length: 32 }, () => []);
  for (let i = 0; i < n; i++) {
    const a = A[U[i * 3]];
    if (a && !(a.use && OPEN.has(a.use)) && !town(i)) cz[zi(...at(i))]++;
  }
  {
    const seen = new Uint32Array(32);
    for (let i = 0; i < n; i++) {
      const a = A[U[i * 3]];
      if (!a || (a.use && OPEN.has(a.use)) || town(i)) continue;
      const k = zi(...at(i)),
        st = Math.max(1, cz[k] / SZ);
      if (Math.floor(seen[k]++ / st) !== Math.floor((seen[k] - 2) / st)) pick[k].push(i);
    }
  }
  const jobs = [];
  pick.forEach((l, k) => {
    for (let i = 0; i < l.length; i += 700) jobs.push({ kind: 'foot', k, list: l.slice(i, i + 700) });
  });
  (
    await parallel(new URL('../lib/urban-kernel.mjs', import.meta.url), jobs, {
      shared: { F, U, ids: meta.archetypes },
    })
  ).forEach((r, j) => {
    const q = Q[jobs[j].k],
      f = cz[jobs[j].k] / pick[jobs[j].k].length;
    q.foot += r[0] * f;
    q.gfa += r[1] * f;
  });
  log('footprints');
  const wide = roadsNear(g);
  for (let i = 0; i < n; i++) {
    const o = i * 9,
      [x, z] = at(i),
      a = A[U[i * 3]],
      inf = unpackInfo(U[i * 3 + 2]),
      k = zi(x, z),
      q = Q[k],
      w = F[o + 4],
      d = F[o + 5],
      h = F[o + 6],
      drop = F[o + 7];
    if (!a || (a.use && OPEN.has(a.use))) continue;
    if (town(i)) {
      TW[0]++;
      TW[1] += w * d;
      continue;
    }
    q.all++;
    q.land += w * d;
    if (inf.flags & 64) q.inner++;
    if (
      [
        [45, 0],
        [-45, 0],
        [0, 45],
        [0, -45],
      ].every(([p, r]) => zi(x + p, z + r) === k)
    ) {
      q.n++;
      q.a.push(w * d);
      q.fl += inf.floors;
      q.h[BIN.findIndex((b) => inf.floors <= b)]++;
    }
    const urban = ZONE_LIST[k].urban;
    if (drop > 0) drops.push(drop);
    if (urban && drop > 6 && w < 40) {
      H.deep++;
      faults.add('foundation deeper than two storeys', x, z, r1(drop) + ' m', '6 m', 10 + drop, { lot: a.id });
    }
    if (F[o + 8] < -3 && !(inf.flags & 64) && urban) {
      H.sunk++;
      faults.add('floor high above the street', x, z, r1(-F[o + 8]) + ' m', '3 m', 8 - F[o + 8], { lot: a.id });
    }
    if (['RES_LOW', 'SUBURB', 'RES_MID', 'HILLSIDE', 'OLDTOWN'].includes(zoneKey[k]) && !a.use && !a.style) {
      lowrise[0]++;
      if (inf.flags & 64) lowrise[1]++;
      if (inf.floors < 20 && h > 12 && !(inf.flags & 64)) {
        const wr = wide(x + (Math.sin(F[o + 3]) * d) / 2, z + (Math.cos(F[o + 3]) * d) / 2);
        if (wr) {
          H.judged++;
          if (h > 1.25 * (wr + 3 + d) + 3) {
            H.tall_for_street++;
            faults.add(
              'house too high for its street',
              x,
              z,
              `${r1(h)} m at ${r1(wr)} m`,
              'road plane 1.25',
              5 + h / wr,
              { lot: a.id },
            );
          }
        }
      }
    }
    if (k === 8 || k === 9) {
      small[0]++;
      if (w * d < 50) small[1]++;
    }
  }
  log('lots');
  const cmp = (what, v, key, z, tag) => {
    const q = V[key];
    if (!q) return null;
    const ok = v >= q.min && v <= q.max,
      low = q.confidence === 'low',
      far = v < q.min * 0.5 || v > q.max * 1.5;
    if (!ok) {
      if (low && !far) M.low_confidence.push(`${z} ${what} ${r1(v)} (${q.min} to ${q.max})`);
      else
        faults.add(
          `${z} ${what}`,
          0,
          0,
          r1(v),
          `${q.min} to ${q.max} (typical ${q.typical})`,
          60 + 30 * Math.min(1, Math.abs(Math.log(Math.max(v, 1e-3) / (v < q.min ? q.min : q.max || 1e-3)))),
          { key },
        );
    }
    return `${r1(v)}${ok ? '' : '!'}`;
  };
  M.town_inside_estate_zone = { lots: TW[0], share_of_land_pct: r1(((TW[1] / 0.6) * 1e-4) / (km[dz] || 1)) };
  if (TW[1] / 0.6 > 0.3e6 * km[dz])
    faults.add('too much ordinary town in the estates, %', 0, 0, M.town_inside_estate_zone.share_of_land_pct, 30, 60);
  km[dz] -= TW[1] / 0.6e6;
  net[dz] -= TW[1] / 0.78; // lots are 60 % of the ground with its streets, 78 % of the blocks
  M.zones = {};
  let E = 0,
    B = 0;
  zoneKey.forEach((z, i) => {
    const q = Q[i],
      k = z.toLowerCase();
    if (!q.n || km[i] < 1 || !V['floors_mean_' + k]) return;
    const o = (M.zones[z] = {});
    o.per_km2 = cmp('buildings per km2', q.all / km[i], 'buildings_per_km2_' + k, z);
    o.lot = cmp('median lot, m2', med(q.a), `lot_area_${k}_m2`, z);
    o.floors = cmp('mean storeys', q.fl / q.n, 'floors_mean_' + k, z);
    if (net[i] > 5e5) {
      o.coverage = cmp('coverage, %', (100 * q.foot) / net[i], `coverage_net_${k}_pct`, z);
      o.floor_area = cmp('floor area, %', (100 * q.gfa) / net[i], `far_net_${k}_pct`, z);
      o.used = r1((100 * q.land) / net[i]);
      E += Math.max(0, net[i] - q.land);
      B += net[i];
    }
    if (V[`floor_share_${k}_1f_pct`])
      o.shares = NAMES.map((m, j) => cmp(m + ', %', (100 * q.h[j]) / q.n, `floor_share_${k}_${m}_pct`, z)).join(' ');
  });
  M.land_between_lots_pct = r1((100 * E) / (B || 1));
  M.height_rules = H;
  const s = drops.sort((a, b) => a - b);
  M.foundation_m = {
    median: r2(s[s.length >> 1] || 0),
    p99: r2(s[Math.floor(s.length * 0.99)] || 0),
    worst: r1(s[s.length - 1] || 0),
  };
  M.behind_others_pct = cmp(
    'lots behind others, %',
    (100 * lowrise[1]) / (lowrise[0] || 1),
    'lot_flag_share_low_rise_pct',
    'low quarters',
  );
  M.old_quarters_below_50_m2_pct = r1((100 * small[1]) / (small[0] || 1));
  if (n > 2.75e6) faults.add('number of lots', 0, 0, n, 2.75e6, 98);
  M.faults = faults.n;
  const O2 = O.M,
    hard = O2.lot + O2.road + O2.junction + O2.rail + O2.river + O2.mask;
  return { pass: !hard && !faults.l.some((f) => f.key), metrics: M, failures: faults.list() };
}
/** Width between the house fronts of the street nearest to a place (within 9 m of its border), 0 without any. */
function roadsNear(g) {
  const C = 40,
    m = new Map();
  for (const e of g.edges)
    if (e.lvl === 0 && e.st === 'G' && !e.dead) {
      const W = e.w + (e.swL || 0) + (e.swR || 0);
      for (let i = 1; i < e.pts.length; i++) {
        const a = e.pts[i - 1],
          b = e.pts[i];
        for (let z = Math.floor((Math.min(a[2], b[2]) - 24) / C); z <= (Math.max(a[2], b[2]) + 24) / C; z++)
          for (let x = Math.floor((Math.min(a[0], b[0]) - 24) / C); x <= (Math.max(a[0], b[0]) + 24) / C; x++) {
            const k = z * 8192 + x;
            let l = m.get(k);
            if (!l) m.set(k, (l = []));
            l.push([a[0], a[2], b[0], b[2], W]);
          }
      }
    }
  return (x, z) => {
    let best = 9,
      w = 0;
    for (const [ax, az, bx, bz, W] of m.get(Math.floor(z / C) * 8192 + Math.floor(x / C)) || []) {
      const dx = bx - ax,
        dz = bz - az,
        t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))),
        d = Math.hypot(ax + dx * t - x, az + dz * t - z) - W / 2;
      if (d < best) {
        best = d;
        w = W;
      }
    }
    return w;
  };
}
