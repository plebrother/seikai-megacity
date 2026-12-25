// Stations: platforms against the trains that stop there, spacing, transfers, how much of the city they serve, exits; metro: depth, soil, rivers, deep basements, entrances that
// are really drawn on a sidewalk. Numbers: docs/reference/rail.json. Tools: verify/rail-kit.mjs. The entrances come from the tiles (every tile with an underground station).
// Special cases, counted instead of reported: metro stations below 58 m under a hill (up to 70 m, metro_platform_depth_hill_city_m, medium confidence); trams have no reference for
// curved stops, 300 m (short cars) is used; basements of ordinary towers are an estimate (3 levels of 4 m from 15 storeys on) and only counted, landmarks are judged.
import fs from 'node:fs';
import { ZONE_LIST, ROAD_LIST, ROADS as R, tileOf } from '../../core/constants.js';
import { formation } from '../../core/railops.js';
import { segInt } from '../../core/geo.js';
import { parallel } from '../../gen/lib/parallel.mjs';
import * as P from '../../plan/masterplan.js';
import * as K from '../rail-kit.mjs';
const { hyp, clamp, SpatialGrid } = K,
  LEVEL = 4,
  CROWN = 5.2; // metres per basement level; top of a tube above its rails (outer diameter 6.7 m, rails 1.5 m above its lowest point)
export const title = 'stations: platforms, spacing, transfers, coverage, metro depth and entrances';

export async function check({ build, data, ref, patch }) {
  const V = ref('rail').values,
    ctx = K.open(build),
    rep = new K.Report(),
    m = rep.m,
    rail = ctx.readJSON('rail.json');
  patch?.rail?.(rail);
  const L = rail.lines.map((l) => new K.Line(l)),
    H = ctx.height('terrain.f32'),
    g = ctx.readGraph('net.skt'),
    B = await K.buildings(ctx),
    water = K.waterIndex(ctx, H),
    ground = K.groundOf(H),
    S = L.flatMap((l) => l.sta.map((q, k) => ({ l, q, k }))),
    names = new Map();
  for (const s of S) (names.get(s.q.name) || names.set(s.q.name, []).get(s.q.name)).push(s);
  const count = (f) => new Set(S.filter((s) => f(s.l.kind)).map((s) => s.q.name)).size;
  for (const [what, v, q] of [
    ['number of stations', names.size, V.target_stations_total_n],
    ['stations of the loop', count((k) => k === 'loop'), V.target_loop_stations_n],
    ['metro stations', count((k) => k === 'metro'), V.target_metro_stations_n],
  ]) {
    m[what] = v;
    rep.range(what, null, v, q);
  }
  m.transferStations = [...names.values()].filter((l) => new Set(l.map((s) => s.l.id)).size > 1).length;

  // ------------------------------------------------------------------------------------------ platforms
  const wid = { side: [], island: [] };
  let straight = 0,
    edgeMax = 0;
  for (const { l, q, k } of S) {
    const G = K.GROUP[l.kind],
      at = [q.x, q.z],
      h = q.len / 2,
      plf = l.platforms(k),
      wh = `${l.id} ${q.name}`,
      axis = l.at(q.s);
    if (l.kind === 'freight') continue;
    if (hyp(axis.x - q.x, axis.z - q.z) > V.target_station_to_line_offset_m.max)
      rep.fail(
        `station beside its line: ${wh}`,
        at,
        hyp(axis.x - q.x, axis.z - q.z),
        V.target_station_to_line_offset_m.max,
        5,
      );
    if (!plf.length) rep.fail(`no platform: ${wh}`, at, 0, 1, 9);
    const train = Math.max(...[0, 1, 2, 3].map((i) => formation(l, i).reduce((s, c) => s + c.len, 0)));
    if (train > q.len + 0.5) rep.fail(`platform shorter than the train: ${wh}`, at, q.len, train, 5);
    const pl = V[`platform_length_${G}_m`];
    if (pl) rep.range(`platform length: ${wh}`, at, q.len, pl, 0.5);
    for (const p of plf) {
      const w = p.hi - p.lo,
        kind = p.side ? 'side' : 'island',
        q2 =
          V[
            `platform_width_${kind}_${{ hsr: 'hsr', tram: 'tram' }[l.kind] || (kind === 'island' && l.kind === 'metro' ? 'metro' : 'commuter')}_m`
          ];
      wid[kind].push(w);
      if (['mountain', 'funicular'].includes(l.kind) ? w < q2.min : w < q2.min - 0.01 || w > q2.max + 0.01)
        rep.fail(`platform width: ${wh} (${kind})`, at, w, `${q2.min} .. ${q2.max}`, 2);
    }
    // every running track has a platform edge at the right distance, or trains pass there
    if (l.kind !== 'monorail')
      for (const o of l.so[k])
        for (const p of plf)
          for (const d of [p.lo - o, o - p.hi])
            if (d > 0 && d < 2.2) edgeMax = Math.max(edgeMax, l.kind === 'hsr' ? 0 : d);
    // straightness: radius from the sagitta over the whole platform, for every track
    const a = l.at(q.s - h),
      b = l.at(q.s + h),
      c = hyp(b.x - a.x, b.z - a.z) || 1;
    let sag = 0;
    for (let u = -h; u <= h + 1e-6; u += h / 8) {
      const p = l.at(q.s + u);
      sag = Math.max(sag, Math.abs((p.x - a.x) * (b.z - a.z) - (p.z - a.z) * (b.x - a.x)) / c);
    }
    const r = sag < 0.02 ? 1e9 : (h * h) / 2 / sag,
      rl =
        l.kind === 'hsr'
          ? V.curve_radius_min_platform_hsr_m
          : ['metro', 'monorail', 'tram', 'mountain', 'funicular'].includes(l.kind)
            ? V.curve_radius_min_platform_short_cars_m
            : V.curve_radius_min_platform_commuter_m;
    if (r > 1e8) straight++;
    if (r < rl.min) rep.fail(`curved platform: ${wh}`, at, r, rl.min, rl.min / r);
    if (!['funicular', 'tram'].includes(l.kind)) {
      const gr =
          Math.max(
            ...Array.from({ length: 9 }, (_, i) => Math.abs(l.at(q.s - h + (i * (q.len - 0.02)) / 8 + 0.01).g)),
          ) * 1000,
        gm = l.kind === 'hsr' ? V.grade_max_platform_hsr_permil : V.grade_max_platform_commuter_permil;
      if (gr > gm.max + 0.2) rep.fail(`platform on a slope: ${wh}`, at, gr, gm.max, 2);
    }
    // nothing stands where the platforms are
    if (q.kind !== 'under' && l.kind !== 'tram') {
      const lo = Math.min(...plf.map((p) => p.lo), l.span2(q.s)[0] - 1.6),
        hi = Math.max(...plf.map((p) => p.hi), l.span2(q.s)[1] + 1.6),
        hit = new Set();
      for (let u = -h; u <= h; u += 8)
        for (const v of [lo, (lo + hi) / 2, hi]) {
          const t = l.at(q.s + u),
            n = l.norm(q.s + u),
            x = t.x + n[0] * v,
            z = t.z + n[1] * v;
          B.near(x, z, 0.3, (i) => {
            if (hit.has(i)) return;
            const b = B.get(i);
            if (b.y + b.h < t.y - 1.5 || b.y > t.y + 8) return;
            hit.add(i);
            rep.fail(`building in the station: ${wh} and ${b.id}`, [x, z], b.h, 0, 6);
          });
        }
    }
  }
  m.straightPlatforms = `${straight} of ${S.length}`;
  for (const k of ['side', 'island'])
    m[k + 'PlatformWidth'] = `${K.r1(Math.min(...wid[k]))} .. ${K.r1(Math.max(...wid[k]))}`;
  m.platformEdgeFromTrackCentre = K.r2(edgeMax);
  const ed = V.platform_edge_distance_from_track_centre_commuter_m;
  if (edgeMax > ed.max + 0.025) rep.fail('platform edge too far from the track', null, edgeMax, ed.max, 2);

  // ------------------------------------------------------------------------------------------ spacing, transfers
  const gaps = {};
  for (const l of L) {
    const q =
      V[
        `station_spacing_${{ loop: 'loop', main: 'commuter', private: 'private', metro: 'metro', hsr: 'hsr', monorail: 'monorail', tram: 'tram', mountain: 'mountain', freight: 'freight_terminal' }[l.kind]}_m`
      ];
    if (!q) continue;
    l.sta.forEach((s, i) => {
      const t = l.sta[i + 1] || (l.closed ? l.sta[0] : null);
      if (!t) return;
      const d = i + 1 < l.sta.length ? t.s - s.s : l.L - s.s + t.s;
      (gaps[l.kind] ||= []).push(d);
      rep.range(
        `station spacing: ${l.id} ${s.name} to ${t.name}`,
        [s.x, s.z],
        d,
        q,
        l.kind === 'freight' ? q.min * 0.05 : 0,
      );
    });
  }
  m.spacingMean = Object.fromEntries(
    Object.entries(gaps).map(([k, a]) => [k, Math.round(a.reduce((x, y) => x + y, 0) / a.length)]),
  );
  const axis = ({ l, q }) => [l.at(q.s - q.len / 2), l.at(q.s + q.len / 2)].map((p) => [p.x, 0, p.z]),
    between = (a, b) => {
      const A = axis(a),
        Q = axis(b);
      let d = 1e9;
      for (const [p, u] of [
        [A[0], Q],
        [A[1], Q],
        [Q[0], A],
        [Q[1], A],
      ])
        d = Math.min(d, K.toSeg(p[0], p[2], u[0], u[1]).d);
      return d;
    };
  let far = 0,
    tn = 0;
  for (const [n, l] of names)
    for (let i = 1; i < l.length; i++) {
      let d = 1e9;
      for (let j = 0; j < l.length; j++) if (j !== i) d = Math.min(d, between(l[i], l[j]));
      tn++;
      far = Math.max(far, d);
      if (d > 300) rep.fail(`transfer too long: ${n} ${l[i].l.id}`, [l[i].q.x, l[i].q.z], d, 300, d / 300);
    }
  m.longestTransfer = Math.round(far);
  m.transferPairs = tn;
  {
    let near = 0;
    const G = new SpatialGrid(300);
    for (const s of S) if (s.l.kind !== 'freight') G.insert(s, s.q.x, s.q.z, s.q.x, s.q.z);
    const done = new Set();
    for (const s of S)
      if (s.l.kind !== 'freight')
        G.query(s.q.x - 200, s.q.z - 200, s.q.x + 200, s.q.z + 200, (o) => {
          if (o.l === s.l || o.q.name === s.q.name || (o.l.kind === 'tram') !== (s.l.kind === 'tram')) return;
          const k = [o.q.name, s.q.name].sort().join();
          if (done.has(k) || between(o, s) > 100) return;
          done.add(k);
          near++;
          rep.fail(
            `two names for one place: ${s.q.name} and ${o.q.name}`,
            [s.q.x, s.q.z],
            between(o, s),
            'one name within 100 m',
            1,
          );
        });
    m.neighboursWithOtherNames = near;
  }

  // ------------------------------------------------------------------------------------------ coverage: floor space stands for people and jobs together, zone by zone
  {
    const CELL = 100,
      N = 480,
      near = new Float32Array(N * N).fill(1e9),
      near2 = new Float32Array(N * N).fill(1e9);
    for (const { l, q } of S) {
      if (l.kind === 'freight') continue;
      const r = 2600,
        c = (v) => clamp(Math.floor((v + 24000) / CELL), 0, N - 1),
        o = l.kind === 'tram' ? near2 : near;
      for (let j = c(q.z - r); j <= c(q.z + r); j++)
        for (let i = c(q.x - r); i <= c(q.x + r); i++) {
          const d = hyp((i + 0.5) * CELL - 24000 - q.x, (j + 0.5) * CELL - 24000 - q.z);
          if (d < o[j * N + i]) o[j * N + i] = d;
        }
    }
    const A = new Float64Array(32),
      C = new Float64Array(32),
      T = new Float64Array(32),
      hot = new Map(),
      dense = new Set(['CBD', 'COMMERCIAL', 'VERTICAL', 'RES_HIGH']);
    for (let i = 0; i < B.n; i++) {
      const b = B.get(i),
        z = (B.U[i * 3 + 2] >>> 8) & 255,
        k = clamp(Math.floor((b.z + 24000) / CELL), 0, N - 1) * N + clamp(Math.floor((b.x + 24000) / CELL), 0, N - 1),
        f = b.w * b.d * b.floors;
      A[z] += f;
      if (near[k] <= 800) C[z] += f;
      if (Math.min(near[k], near2[k]) <= 800) T[z] += f;
      if (dense.has(ZONE_LIST[z].key) && b.floors >= 14 && near[k] > V.station_spacing_commuter_m.max / 2) {
        const c = Math.floor(b.x / 800) + ',' + Math.floor(b.z / 800),
          o = hot.get(c) || { x: b.x, z: b.z, n: 0, d: 0 };
        o.n++;
        o.d = Math.max(o.d, near[k]);
        hot.set(c, o);
      }
    }
    const sum = (a) => a.reduce((x, y) => x + y, 0);
    m.floorSpaceWithin800m = +(sum(C) / sum(A)).toFixed(3);
    m.floorSpaceWithin800mWithTrams = +(sum(T) / sum(A)).toFixed(3);
    m.within800mByZone = Object.fromEntries(
      ZONE_LIST.filter((z) => A[z.id] > 1e5).map((z) => [z.key, +(C[z.id] / A[z.id]).toFixed(2)]),
    );
    const zo = ctx.lu('zones.u8'),
      U = ref('urban-form').values,
      dens = ZONE_LIST.map((z) => U[`population_density_${z.key.toLowerCase()}_per_km2`]?.typical || 0);
    let pn = 0,
      pa = 0;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const p = dens[zo.at((i + 0.5) * CELL - 24000, (j + 0.5) * CELL - 24000)];
        pa += p;
        if (near[j * N + i] <= 800) pn += p;
      }
    m.populationWithin800m = +(pn / pa).toFixed(3);
    m.populationMillions = K.r2((pa * CELL * CELL) / 1e12);
    m.towersBeyond2kmOfAStation = [...hot.values()].reduce((q, o) => q + o.n, 0);
    for (const o of hot.values())
      if (o.n >= 5)
        rep.fail(
          'towers without a railway: high blocks farther from a station than half the largest spacing of commuter lines',
          [o.x, o.z],
          o.d,
          V.station_spacing_commuter_m.max / 2,
          1 + o.n / 100,
        );
  }

  // ------------------------------------------------------------------------------------------ metro below the ground
  {
    const dep = [],
      pads = P.LANDMARKS.filter((q) => q.w > 0 && q.h >= 40 && !['rainbow_bridge', 'central_station'].includes(q.id)),
      prof = {};
    let shallow = 0,
      hill = 0,
      base = 0,
      rivers = 0;
    const D = V.tunnel_single_track_outer_diameter_m.typical,
      soil = V.tunnel_cover_over_crown_ratio.min * D,
      seen = new Set(),
      last = new Map();
    const once = (k, x, z) => {
      const o = last.get(k);
      if (o && hyp(o[0] - x, o[1] - z) < 150) return false;
      last.set(k, [x, z]);
      return true;
    };
    for (const l of L) {
      let mx = 0,
        sum = 0,
        n = 0;
      for (let s = 0; s < l.L; s += 10) {
        const p = l.at(s);
        if (p.st !== 'T') continue;
        const w = water.at(p.x, p.z),
          h = ground(p.x, p.z),
          d = h - p.y,
          c = w ? w.bed - p.y - CROWN : d - CROWN,
          mouth =
            !w &&
            ['at', 'before'].some((_, i) => {
              for (let u = 10; u <= 40; u += 10) if (l.at(s + (i ? -u : u)).st !== 'T') return true;
              return false;
            }); // the ground in front of a tunnel mouth is dug out on purpose
        if (l.kind === 'metro') {
          mx = Math.max(mx, d);
          sum += d;
          n++;
        }
        if (w) rivers++;
        const need = w ? D * V.tunnel_cover_over_crown_ratio.typical * 0.9 : l.kind === 'metro' ? soil : 0.8;
        if (c < need && !mouth && once(l.id + (w ? 'w' : 'g'), p.x, p.z))
          rep.fail(
            `${w ? 'tunnel too close below a river or the sea' : 'too little soil above the tunnel'}: ${l.id}`,
            [p.x, p.z],
            c,
            need,
            3 + need - c,
          );
        if (l.kind !== 'metro') continue;
        for (const q of pads) {
          const dx = p.x - q.x,
            dz = p.z - q.z,
            cs = Math.cos(q.yaw || 0),
            sn = Math.sin(q.yaw || 0);
          if (Math.abs(dx * cs - dz * sn) > q.w / 2 + 6 || Math.abs(dx * sn + dz * cs) > q.d / 2 + 6) continue;
          if (d - CROWN < 3 * LEVEL + 1 && once(l.id + q.id, p.x, p.z))
            rep.fail(
              `tunnel through the basement of a landmark: ${l.id} and ${q.id}`,
              [p.x, p.z],
              d - CROWN,
              `${3 * LEVEL + 1} (three levels)`,
              5,
            );
        }
        if (d - CROWN < 3 * LEVEL + 1)
          for (const o of [-6, 6]) {
            const nn = l.norm(s);
            B.near(p.x + nn[0] * o, p.z + nn[1] * o, 1, (i) => {
              if (seen.has(i)) return;
              seen.add(i);
              const b = B.get(i);
              if (b.floors >= 15) {
                shallow++;
              }
              const gap = b.y - b.drop - (p.y + CROWN);
              if (gap < 0.5) {
                base++;
                rep.fail(`tunnel through a foundation: ${l.id} and ${b.id}`, [p.x, p.z], gap, 0.5, 4 - gap);
              }
            });
          }
      }
      if (n) prof[l.id] = `mean ${Math.round(sum / n)} deepest ${Math.round(mx)}`;
    }
    // roads below the street: underpasses, road tunnels
    {
      const RI = K.roadIndex(g, (e) => e.st === 'T' || e.st === 'U' || e.lvl < 0);
      let n = 0;
      for (const l of L)
        if (l.kind === 'metro')
          for (let i = 1; i < l.n; i++) {
            const p = l.pts[i - 1],
              q = l.pts[i];
            RI.query(
              Math.min(p[0], q[0]),
              Math.min(p[2], q[2]),
              Math.max(p[0], q[0]),
              Math.max(p[2], q[2]),
              ({ e, a, b }) => {
                const r = segInt([p[0], p[2]], [q[0], q[2]], [a[0], a[2]], [b[0], b[2]]);
                if (!r) return;
                n++;
                const y = p[1] + (q[1] - p[1]) * r.t,
                  v = a[1] + (b[1] - a[1]) * r.u,
                  free =
                    v > y
                      ? v - 1.2 - y - CROWN
                      : y - 1.5 - (v + V.clearance_road_surface_to_rail_bridge_soffit_m.min + 1);
                if (free < 0 && once(l.id + 'road', r.x, r.z))
                  rep.fail(
                    `metro tunnel through a road tunnel or underpass: ${l.id} and ${ROAD_LIST[e.cls].key.toLowerCase()}`,
                    [r.x, r.z],
                    v - y,
                    `${CROWN + 1.2} above the rails or ${V.clearance_road_surface_to_rail_bridge_soffit_m.min + 2.5} below`,
                    6 - free,
                  );
              },
            );
          }
      m.metroCrossesUndergroundRoads = n;
    }
    for (const { l, q } of S) {
      if (l.kind !== 'metro') continue;
      const d = ground(q.x, q.z) - q.y,
        lim = V.metro_platform_depth_m,
        hl = V.metro_platform_depth_hill_city_m;
      dep.push(d);
      if (d > lim.max && d <= hl.max) hill++;
      else rep.range(`metro platform depth: ${l.id} ${q.name}`, [q.x, q.z], d, lim, 0.5);
      const w = water.at(q.x, q.z);
      if (w) rep.fail(`metro station below water: ${l.id} ${q.name}`, [q.x, q.z], w.level, 'land', 3);
      if (d - CROWN < 1.5)
        rep.fail(`metro station reaches the street: ${l.id} ${q.name}`, [q.x, q.z], d - CROWN, 1.5, 6);
    }
    Object.assign(m, {
      metroPlatformDepthMedian: K.r1(K.median(dep)),
      metroPlatformDepth: `${K.r1(Math.min(...dep))} .. ${K.r1(Math.max(...dep))}`,
      metroDepth: prof,
      metroUnderHills: hill,
      tunnelSamplesBelowWater: rivers,
      shallowTunnelBelowTowers: shallow,
      tunnelThroughFoundations: base,
    });
  }

  // ------------------------------------------------------------------------------------------ exits of the plan
  {
    const RI = K.roadIndex(g, (e) => e.st === 'G' && e.lvl === 0),
      TI = new SpatialGrid(60);
    for (const l of L)
      if (!['metro', 'tram'].includes(l.kind))
        for (let s = 0; s < l.L; s += 8) {
          const p = l.at(s);
          if (p.st !== 'T') {
            const [lo, hi] = l.span2(s),
              n = l.norm(s);
            TI.insert({ p, lo: lo - 1.9, hi: hi + 1.9, n }, p.x - 24, p.z - 24, p.x + 24, p.z + 24);
          }
        }
    const per = new Map();
    let sq = 0,
      n = 0,
      moved = 0;
    for (const { l, q } of S) {
      if (l.kind === 'tram' || l.kind === 'freight') continue;
      per.set(q.name, (per.get(q.name) || 0) + (q.exits?.length || 0));
      for (const e of q.exits || []) {
        n++;
        const wh = `${l.id} ${q.name} ${e.name}`;
        if (hyp(e.x - q.x, e.z - q.z) > q.len / 2 + 300)
          rep.fail(`exit far from its station: ${wh}`, [e.x, e.z], hyp(e.x - q.x, e.z - q.z), q.len / 2 + 300, 2);
        if (water.mask(e.x, e.z)) rep.fail(`exit in the water: ${wh}`, [e.x, e.z], 1, 0, 8);
        let onRoad = 0,
          walk = 1e9;
        RI.query(e.x - 40, e.z - 40, e.x + 40, e.z + 40, ({ e: r, a, b }) => {
          const d = K.toSeg(e.x, e.z, a, b).d,
            sw = Math.max(r.swL, r.swR);
          if (d < r.w / 2 - 0.3 && r.cls !== R.PEDESTRIAN) onRoad = Math.max(onRoad, r.w / 2 - d);
          walk = Math.min(
            walk,
            sw > 1.4 || r.cls === R.PEDESTRIAN ? Math.max(0, d - r.w / 2 - sw) : d - r.w / 2 > 0 ? d - r.w / 2 : 0,
          );
        });
        if (e.sq) {
          sq++;
          let hit = 0;
          B.near(e.x, e.z, 0.5, (i, d) => {
            if (d < 0.1) hit = B.get(i).id;
          });
          if (hit) rep.fail(`exit inside a building: ${wh}`, [e.x, e.z], hit, 'free', 3);
        } else if (walk > 32) rep.fail(`exit without a sidewalk: ${wh}`, [e.x, e.z], walk, 32, 2);
        if (onRoad > 1.5) moved++; // the drawn entrance takes the nearest free sidewalk, see below
        TI.query(e.x, e.z, e.x, e.z, ({ p, lo, hi, n: nn }) => {
          const dx = e.x - p.x,
            dz = e.z - p.z,
            v = dx * nn[0] + dz * nn[1];
          if (Math.abs(dx * nn[1] - dz * nn[0]) < 4.2 && v > lo && v < hi && p.y < ground(e.x, e.z) + 3) {
            rep.fail(`exit on the track: ${wh}`, [e.x, e.z], v, 'beside', 6);
            return true;
          }
        });
      }
    }
    for (const [name, c] of per)
      if (c < 2 || c > 30)
        rep.fail(`number of exits: ${name}`, [names.get(name)[0].q.x, names.get(name)[0].q.z], c, '2 .. 30', 4);
    m.exits = n;
    m.exitsOnSquares = sq;
    m.exitsMovedToASidewalk = moved;
  }

  // ------------------------------------------------------------------------------------------ entrances as the street layer draws them
  const under = S.filter((s) => s.q.kind === 'under' && s.l.kind !== 'tram');
  if (data && fs.existsSync(`${data}/tiles`)) {
    const tiles = new Map();
    for (const s of under) {
      const k = `${tileOf(s.q.x)}_${tileOf(s.q.z)}`;
      tiles.set(k, 1);
    }
    const list = [...tiles.keys()].filter((k) => fs.existsSync(`${data}/tiles/${k}.skt`));
    m.tilesWithoutData = tiles.size - list.length;
    const res = await parallel(new URL('../stations-kernel.mjs', import.meta.url), list, { shared: { data } });
    let groups = 0,
      items = 0;
    const have = new Set();
    for (const o of res)
      for (const q of o) {
        groups++;
        items += q.n;
        for (const s of q.names) have.add(s);
        if (q.n < 2)
          rep.fail(`metro station with fewer than two entrances: ${q.names.join(' ')}`, [q.x, q.z], q.n, 2, 6 - q.n);
        for (const b of q.bad) rep.fail(`entrance ${b.what}: ${q.names[0]}`, [b.x, b.z], b.v, b.lim, 4);
      }
    for (const s of under)
      if (!have.has(s.q.name))
        rep.fail(`underground station without any entrance: ${s.l.id} ${s.q.name}`, [s.q.x, s.q.z], 0, 2, 7);
    m.undergroundGroups = groups;
    m.entrancesPerGroup = K.r1(items / Math.max(1, groups));
  } else rep.fail('no tiles to look for entrances', null, data, 'tiles', 1);
  return rep.done();
}
