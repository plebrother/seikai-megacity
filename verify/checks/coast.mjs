// Shore of the whole map: beaches, cliffs, quays, low ground behind them, islands, shape of the coast line. Reference: docs/reference/terrain-rivers.json.
import { inPoly } from '../../core/geo.js';
import { reader, Faults, patches, quadSlope, at, idx, quant, inMap, n, RES, H, X, Z, r1, r2 } from '../lib/land.mjs';
export const title = 'Coast: beaches, cliffs, quays, low ground, islands, shape of the shore';

export function load(build) {
  const R = reader(build);
  return {
    raw: R.arr('terrain_raw.f32'),
    T: R.arr('terrain.f32'),
    W: R.arr('water_mask.u8'),
    rivers: R.json('rivers.json'),
    types: R.json('relief.json').islandTypes,
    edges: R.net().edges,
    rail: R.json('rail.json').lines,
    lots: R.pack('buildings.skt').arrays,
  };
}
export const check = async ({ build, ref, log }) => analyse(load(build), ref('terrain-rivers').values, log);

export function analyse(D, V, log = () => {}) {
  const F = new Faults(),
    M = {},
    { raw, T, W } = D,
    N = n * n,
    RV = D.rivers;
  // ---------------------------------------------------------------- profiles across the shore every 40 m: e < 0 at sea, e > 0 on land
  const lines = [
    { id: 'mainland', p: RV.coast, t: RV.coastTypes, open: true },
    ...RV.islands.map((s) => ({
      id: s.id,
      p: [...s.poly, s.poly[0]],
      t: D.types[s.id] || [],
      kind: s.kind,
      stack: s.id.startsWith('rock_'),
    })),
  ];
  const beach = { fore: [], below: [], width: [], n: 0 },
    cliff = [],
    quay = {},
    depth = {},
    len = {},
    rivers = RV.rivers
      .filter((r) => !r.joins || r.kind === 'canal')
      .flatMap((r) => r.pts.filter((_, i) => !(i % 4)).map((q) => [q.x, q.z, q.w / 2 + 40])),
    mouth = (x, z) => rivers.some((q) => Math.abs(q[0] - x) < q[2] && Math.abs(q[1] - z) < q[2]);
  let last = null,
    ends = 0;
  const hit = (k, x, z, v, l, sc, o) => {
    if (last && last.what === k && Math.hypot(last.at[0] - x, last.at[1] - z) < 260) {
      if (sc > last.score) Object.assign(last, { value: v, score: sc, at: [Math.round(x), Math.round(z)] });
      return;
    }
    F.add(k, x, z, v, l, sc, o);
    last = F.l[F.l.length - 1];
  }; // one entry for a stretch
  for (const l of lines)
    for (let i = 1; i < l.p.length; i++) {
      const a = l.p[i - 1],
        b = l.p[i],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]),
        t = l.t[i - 1];
      if (L < 1) continue;
      const N0 = [(b[1] - a[1]) / L, -(b[0] - a[0]) / L];
      for (let s = Math.min(20, L / 2); s < L; s += 40) {
        const x = a[0] + ((b[0] - a[0]) * s) / L,
          z = a[1] + ((b[1] - a[1]) * s) / L;
        if (!inMap(x, z, 260) || mouth(x, z)) continue;
        len[t] = (len[t] || 0) + Math.min(40, L);
        const w = (e) => W[idx(x + N0[0] * e, z + N0[1] * e)] === 1,
          sg = w(25) && !w(-25) ? -1 : w(-25) && !w(25) ? 1 : 0;
        if (!sg) continue;
        const P = (e) => [x + N0[0] * sg * e, z + N0[1] * sg * e],
          h = (A, e) => at(A, ...P(e)),
          o = { shore: l.id, type: t };
        if (t === 'beach') {
          beach.n++;
          let up = 0;
          while (up < 90 && h(raw, up) < 1.5) up += 2;
          let dn = 0;
          while (dn > -60 && h(raw, dn) > -0.5) dn -= 2;
          const f = 2 / Math.max(2, up - dn);
          beach.fore.push(f);
          beach.below.push((h(raw, -30) - h(raw, -110)) / 80);
          let wd = 0;
          while (wd < 200 && h(raw, wd) < 2.4) wd += 5;
          beach.width.push(wd); // sand from the water line to the crest of the berm
          if (!l.kind && f > V.beach_foreshore_slope_ratio.max * 1.05)
            hit('beach steeper than sand can lie', x, z, r2(f), V.beach_foreshore_slope_ratio.max, f, o);
          if (f < V.beach_artificial_slope_above_low_water_ratio.min)
            hit(
              'beach flatter than any beach',
              x,
              z,
              r2(f),
              V.beach_artificial_slope_above_low_water_ratio.min,
              1 - f,
              o,
            );
        } else if (t === 'cliff') {
          let top = 0;
          for (let e = 5; e <= 160; e += 5) top = Math.max(top, h(raw, e));
          if (!l.stack) cliff.push(top);
          if (!l.stack && l.t[i - 2] === t && l.t[i] === t && top < V.rocky_coast_cliff_height_m.min)
            hit('cliff lower than 5 m', x, z, r1(top), V.rocky_coast_cliff_height_m.min, 9 - top, o);
        } else if (t === 'wall' || t === 'reclaimed' || t === 'industrial') {
          let lo = 1e9,
            inner = [];
          for (let e = 12; e <= 60; e += 6) {
            const [u, v] = P(e),
              k = Math.floor((v + H) / RES) * n + Math.floor((u + H) / RES);
            if (W[k] || W[k + 1] || W[k + n] || W[k + n + 1]) break;
            inner.push(h(T, e));
          }
          if (inner.length < 4) continue;
          if (l.t[i] === 'beach' || l.t[i - 2] === 'beach')
            if (L < 40) {
              ends++;
              continue;
            }
          /* the short wall at the end of a quay with the sand of a beach behind it */ const y = quant(inner, 0.5);
          lo = Math.min(...inner);
          (quay[t] ||= []).push(y);
          const d = -h(raw, -30);
          (depth[t] ||= []).push(d);
          // the quay itself is an edge of the outline, the grid shows the ground behind it: low terraces by the water are allowed above the highest spring tide
          if (lo < V.tide_high_water_springs_m.max + 0.2)
            hit(
              'ground behind the quay below the spring tide',
              x,
              z,
              r1(lo),
              r2(V.tide_high_water_springs_m.max + 0.2),
              9 - lo,
              o,
            );
          if (y < V.reclaimed_land_height_m.min - 0.4 || y > 7)
            hit('quay at a wrong height', x, z, r1(y), `${V.reclaimed_land_height_m.min} to 7`, Math.abs(y - 4), o); // 0.4: the terrain lies this much below the paving of quays and yards; upper limit: seawall_top_height_m
          if (d < (t === 'industrial' ? 4.5 : 1.5))
            hit('water in front of the quay too shallow', x, z, r1(d), t === 'industrial' ? 4.5 : 1.5, 9 - d, o); // 4.5 m: berths of the reference
        }
      }
    }
  const q3 = (l) => [0.05, 0.5, 0.95].map((q) => r2(quant(l, q))).join(' '),
    tab = (o) => Object.fromEntries(Object.entries(o).map(([k, l]) => [k, q3(l)]));
  M.length_km = Object.fromEntries(Object.entries(len).map(([k, v]) => [k, r1(v / 1000)]));
  M.beach = {
    profiles: beach.n,
    'foreshore_slope_p5_p50_p95': q3(beach.fore),
    below_low_water: q3(beach.below),
    width_m: q3(beach.width),
  };
  M.cliff_height_m = q3(cliff);
  M.ground_behind_quays_m = tab(quay);
  M.short_walls_beside_a_beach = ends;
  M.depth_30_m_off_the_quay_m = tab(depth);
  const m = quant(beach.fore, 0.5),
    rng = (what, v, a, b) => {
      if (!(v >= a && v <= b)) F.add(what, 0, 0, r2(v), a + ' to ' + b, 1e5);
    };
  rng('typical slope of the beaches', m, V.beach_foreshore_slope_ratio.min, V.beach_foreshore_slope_ratio.max);
  rng(
    'typical slope of the sea bed off the beaches',
    quant(beach.below, 0.5),
    V.beach_artificial_slope_below_low_water_ratio.min * 0.6,
    V.beach_foreshore_slope_ratio.max,
  );
  rng('typical width of the beaches', quant(beach.width, 0.5), V.beach_width_m.min, V.beach_width_m.max);
  rng('typical height of the cliffs', quant(cliff, 0.5), V.rocky_coast_cliff_height_m.min, 140); // low confidence for cliffs: the cape is a mountain that falls into the sea, higher than the coasts of the reference
  log('profiles');
  // ---------------------------------------------------------------- ground the spring tide reaches: flood from the sea over nodes below high water. The foreshore (first 40 m) is meant to be wet.
  const tide = V.tide_high_water_springs_m.max,
    d = new Uint8Array(N).fill(255),
    Q = [];
  for (let k = 0; k < N; k++)
    if (W[k] === 1) {
      d[k] = 0;
      Q.push(k);
    }
  const mark = new Uint8Array(N),
    flat = new Uint8Array(N);
  let below = 0,
    dry = 0;
  for (let h = 0; h < Q.length; h++) {
    const k = Q[h],
      i = k % n;
    for (const o of [i ? -1 : 0, i < n - 1 ? 1 : 0, -n, n]) {
      const q = k + o;
      if (!o || q < 0 || q >= N || d[q] !== 255 || W[q] || T[q] >= tide) continue;
      d[q] = Math.min(254, d[k] + 1);
      Q.push(q);
      if (d[q] > 4) mark[q] = 1;
    }
  }
  for (let k = 0; k < N; k++) {
    if (W[k]) continue;
    if (T[k] < 0) {
      below++;
      if (d[k] === 255) dry++;
    }
  }
  M.land_below_sea_level_ha = r1(below / 100);
  M.of_it_dry_behind_walls_ha = r1(dry / 100);
  let wet = 0;
  for (const p of patches(mark)) {
    wet += p.m;
    F.add('land the spring tide floods', X(p.k), Z(p.k), p.m * 100 + ' m2', tide, p.m);
  }
  M.flooded_at_spring_tide_ha = r1(wet / 100);
  // ground that lies in the plane of the sea or of a river flickers: quads with all corners within 12 cm of the water beside them
  let flick = 0;
  for (let j = 1; j < n - 1; j++)
    for (let i = 1; i < n - 1; i++) {
      const k = j * n + i;
      if (
        Math.abs(T[k]) > 0.12 ||
        Math.abs(T[k + 1]) > 0.12 ||
        Math.abs(T[k + n]) > 0.12 ||
        Math.abs(T[k + n + 1]) > 0.12
      )
        continue;
      let s = 0;
      for (let b = -2; b <= 3 && !s; b++)
        for (let a = -2; a <= 3; a++) {
          const q = k + b * n + a;
          if (q >= 0 && q < N && W[q] === 1) {
            s = 1;
            break;
          }
        }
      if (s) {
        flat[k] = 1;
        flick++;
      }
    }
  M.quads_in_the_plane_of_the_sea = flick;
  for (const p of patches(flat))
    F.add('ground in the plane of the sea', X(p.k), Z(p.k), p.m * 100 + ' m2', '0.12 m apart', p.m);
  // nodes of the sea mask that stand above the water and land nodes under it beside the shore line
  let wrong = 0;
  for (let k = 0; k < N; k++)
    if (W[k] === 1 && T[k] > -0.05) {
      wrong++;
      hit('sea without water: the ground stands above it', X(k), Z(k), r2(T[k]), -0.05, T[k] + 1);
    }
  M.sea_nodes_above_water = wrong;
  log('low ground');
  // ---------------------------------------------------------------- islands: whatever is inhabited has a bridge, a tunnel or a landing place
  M.islands = {};
  const f = D.lots.b_f32,
    jet = RV.structures.filter((s) => s.kind === 'jetty');
  for (const s of RV.islands) {
    if (s.id.startsWith('rock_')) continue;
    const b = s.poly.reduce(
        (q, p) => [Math.min(q[0], p[0]), Math.min(q[1], p[1]), Math.max(q[2], p[0]), Math.max(q[3], p[1])],
        [1e9, 1e9, -1e9, -1e9],
      ),
      box = (x, z) => x > b[0] - 5 && x < b[2] + 5 && z > b[1] - 5 && z < b[3] + 5,
      on = (x, z) => box(x, z) && inPoly(s.poly, x, z);
    let roads = 0,
      links = 0,
      rail = 0,
      lots = 0;
    for (const e of D.edges) {
      const a = e.pts[0],
        c = e.pts[e.pts.length - 1],
        i = on(a[0], a[2]),
        j = on(c[0], c[2]);
      if (i || j) roads++;
      if (i !== j) links++;
    }
    for (const l of D.rail)
      for (let i = 1; i < l.pts.length; i++)
        if (on(l.pts[i - 1][0], l.pts[i - 1][2]) !== on(l.pts[i][0], l.pts[i][2])) rail++;
    for (let i = 0; i < f.length / 9; i++) if (on(f[i * 9], f[i * 9 + 2])) lots++;
    const landing = jet.filter((q) => q.x > b[0] - 80 && q.x < b[2] + 80 && q.z > b[1] - 80 && q.z < b[3] + 80).length;
    M.islands[s.id] = { roads, road_links: links, rail_links: rail, buildings: lots, landings: landing };
    if (!links && !rail && !landing && (roads || lots))
      F.add('island that nobody can reach', s.poly[0][0], s.poly[0][1], s.id, 'bridge, tunnel or landing', 1e4);
    if (!links && !roads && !lots) M.islands[s.id].note = 'uninhabited, no access needed';
  }
  log('islands');
  // ---------------------------------------------------------------- shape: a natural shore winds (headlands, bays), reclaimed ground may be straight
  {
    const runs = [];
    let i0 = 0;
    const nat = (i) => /cliff|rock|beach/.test(RV.coastTypes[i]),
      C = RV.coast,
      inside = (p) => inMap(p[0], p[1], 0);
    for (let i = 1; i <= RV.coastTypes.length; i++)
      if (i === RV.coastTypes.length || nat(i) !== nat(i0)) {
        const p = C.slice(i0, i + 1).filter(inside);
        i0 = i;
        if (p.length < 4) continue;
        let L = 0;
        for (let q = 1; q < p.length; q++) L += Math.hypot(p[q][0] - p[q - 1][0], p[q][1] - p[q - 1][1]);
        if (L < 1500) continue;
        const a = p[0],
          b = p[p.length - 1],
          c = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
          off = p.map((q) => ((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])) / c);
        let heads = 0;
        let ext = off[0],
          dir = 1;
        for (const v of off) {
          if (dir > 0 ? v > ext : v < ext) ext = v;
          else if (Math.abs(v - ext) > 40) {
            heads++;
            dir = -dir;
            ext = v;
          }
        }
        runs.push({
          from: a.map(Math.round),
          to: b.map(Math.round),
          natural: nat(i - 1),
          km: r1(L / 1000),
          length_to_chord: r2(L / c),
          largest_offset_m: Math.round(Math.max(...off) - Math.min(...off)),
          turns: heads,
        });
        if (nat(i - 1) && L > 2500 && Math.max(...off) - Math.min(...off) < 0.05 * c)
          F.add('natural coast as straight as a wall', a[0], a[1], r2(L / c), 'bays of 5 % of the length', L);
      }
    M.stretches = runs;
  }
  M.faults = F.count;
  return { pass: F.n === 0, metrics: M, failures: F.list() };
}
