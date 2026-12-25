// Junctions of the ground network: angles, distances, dog-legs, number of arms, outlines that touch, arms that are not joined, crossings and medians, lanes for right turns, signals.
// Reads net.skt and junctions.skt (whole city). Only the test of medians against zebra crossings draws real tiles: 60 tiles with the most crossings of divided roads (a mesh costs 0.2 s, and the
// rule is the same line of code everywhere). Limits: docs/reference/roads.json junction_*, signal_*, right_turn_lane_*, four_way_share_*, dead_end_share_*, node_degree_mean.
//   junction_angle_deg.min = 60 is marked "low confidence, common practice": skew crossings of old highways through a grid exist everywhere. They are counted (share), the hard limit
//   for main roads is 40 degrees (docs/ARCHITECTURE.md section 9), the same as for local streets.
//   Signals nearer than 150 m to each other need a common control. All signals of the city run by one clock (core/signals.js): two of them work together when one cycle is a multiple of the other, so
//   that the offset between them stays the same; how good the green waves are is the subject of checks/signals.mjs. Angles with footways and stairs are counted apart: nobody drives round that corner;
//   the same for the feet of ramps (x.foot), which run into the trunk road like a slip road.
import fs from 'node:fs';
import path from 'node:path';
import { ROADS as R, ROAD_LIST, NODE_CTRL as C, NODE_KIND as K, TILE, WORLD } from '../../core/constants.js';
import { SpatialGrid } from '../../core/geo.js';
import { laneTurns } from '../../core/lanes.js';
import { signalPlan } from '../../core/signals.js';
import { readNet, readPack, Faults, median, r1, away, len2 } from '../lib/roadnet.mjs';
import { surfaces, lyingOn, isMain, onFoot } from '../lib/roadgeom.mjs';
import { parallel } from '../../gen/lib/parallel.mjs';
export const title = 'Junctions: angles, distances, outlines, crossings, turning lanes, signals';
const DEG = 180 / Math.PI,
  { hypot, abs, min, max } = Math,
  HARD = 40,
  DOGLEG = 15,
  FRAC = (a, b) => (b ? a / b : 0);

/** plant({ g, J }): changes the data in memory before the test (verify/roads-selftest.mjs). */
export async function check({ build, data, ref, plant }) {
  const F = new Faults(),
    ro = ref('roads').values,
    g = readNet(build),
    J = readPack(build, 'junctions.skt').arrays,
    E = g.edges,
    N = g.nodes,
    poly = (n) => J.off[n.id + 1] > J.off[n.id],
    key = (e) => ROAD_LIST[e.cls].key;
  plant?.({ g, J });
  const L = Float32Array.from(E, (e) => len2(e.pts));
  const ground = (e) => e.lvl === 0 && e.cls >= R.TRUNK,
    arms = N.map((n) => n.edges.map((i) => E[i])),
    names = (n) => arms[n.id].map(key).join('+'),
    M = {};
  const isJ = Uint8Array.from(N, (n) =>
      arms[n.id].length > 2 && arms[n.id].every((e) => e.cls >= R.RAMP) && n.kind !== K.MERGE && n.kind !== K.DIVERGE
        ? 1
        : 0,
    ),
    dirs = (n) => arms[n.id].map((e) => away(e, e.a === n.id));

  // ---- angles between neighbouring arms, number of arms
  let skew = 0,
    mains = 0,
    sharp = 0,
    sharpFoot = 0,
    slip = 0;
  const count = {};
  for (const n of N) {
    const A = arms[n.id];
    if (!A.every(ground)) continue;
    count[A.length] = (count[A.length] || 0) + 1;
    if (!isJ[n.id]) continue;
    const D = dirs(n),
      big = A.filter((e) => isMain(e)).length > 2;
    if (big) mains++;
    let least = 180;
    const o = A.map((e, i) => [Math.atan2(D[i][1], D[i][0]), e]).sort((p, q) => p[0] - q[0]);
    o.forEach(([f, e], i) => {
      const [f2, e2] = o[(i + 1) % o.length],
        d = (i + 1 < o.length ? f2 - f : f2 + 2 * Math.PI - f) * DEG,
        both = isMain(e) && isMain(e2);
      if (both && big && !e.x?.foot && !e2.x?.foot) least = min(least, d);
      if (d < HARD && (onFoot(e.cls) || onFoot(e2.cls))) sharpFoot++;
      else if (d < HARD && (e.x?.foot || e2.x?.foot)) slip++;
      else if (d < HARD) {
        if (!both) sharp++;
        F.add(
          both ? 'main roads meet too sharply' : 'streets meet too sharply',
          n.x,
          n.z,
          r1(d),
          HARD,
          (HARD / max(d, 1)) * (both ? 5 : 1),
          `${key(e)} ${key(e2)}`,
        );
      }
    });
    if (least < ro.junction_angle_deg.min) skew++;
  }
  const tot = Object.values(count).reduce((a, b) => a + b, 0) - (count[2] || 0),
    all3 = tot - (count[1] || 0);
  Object.assign(M, {
    nodes: count,
    three_way_share: r1(FRAC(count[3], tot), 3),
    four_way_share: r1(FRAC(count[4], tot), 3),
    dead_end_share: r1(FRAC(count[1], tot), 3),
    node_degree_mean: r1(Object.entries(count).reduce((s, [k, v]) => s + (k === '2' ? 0 : k * v), 0) / tot, 2),
    junctions: all3,
    main_junctions: mains,
    main_below_60deg_pct: r1(100 * FRAC(skew, mains)),
    side_streets_below_40deg: sharp,
    footways_below_40deg: sharpFoot,
    ramp_feet_below_40deg: slip,
  });
  const range = (what, v, a, b) => {
    if (v < a || v > b) F.add(what, 0, 0, r1(v, 3), v < a ? a : b, 1e3);
  };
  range('share of four-way junctions', M.four_way_share, ro.four_way_share_tokyo.min, ro.four_way_share_grid_city.max);
  range('share of dead ends', M.dead_end_share, ro.dead_end_share_tokyo.min, ro.dead_end_share_london.max);
  range('mean number of arms', M.node_degree_mean, ro.node_degree_mean.min, ro.node_degree_mean.max);

  // ---- distance to the next junction along the same road, by class; junctions that a car can turn at
  const go = (n, e) => {
      let s = 0,
        v = n,
        f = e;
      for (let k = 0; k < 400; k++) {
        s += L[f.id];
        v = N[f.a === v.id ? f.b : f.a];
        if (isJ[v.id] || arms[v.id].length !== 2) return [s, v, f];
        f = arms[v.id][0] === f ? arms[v.id][1] : arms[v.id][0];
      }
      return [s, v, f];
    },
    gap = {},
    short = {};
  for (const n of N)
    if (isJ[n.id])
      for (const e of arms[n.id]) {
        if (onFoot(e.cls) || !ground(e)) continue;
        const [s, v, f] = go(n, e);
        if (!isJ[v.id] || v.id < n.id || (v === n && f !== e)) continue;
        const k = key(e);
        (gap[k] ||= []).push(s);
        if (e.cls <= R.COLLECTOR && isMain(e)) {
          const t = (e.a === n.id ? e.ta : e.tb) + (f.a === v.id ? f.ta : f.tb);
          if (s - t < 2) short[k] = (short[k] || 0) + 1;
        }
      }
  const lim = {
    TRUNK: ro.junction_spacing_trunk_m,
    BOULEVARD: ro.junction_spacing_trunk_m,
    AVENUE: ro.junction_spacing_avenue_m,
    COLLECTOR: ro.junction_spacing_avenue_m,
    STREET: ro.junction_spacing_local_m,
    LANE: ro.junction_spacing_local_m,
  };
  M.spacing_median_m = Object.fromEntries(
    Object.entries(gap)
      .filter((q) => q[1].length > 50)
      .map(([k, l]) => [k, r1(median(l), 0)]),
  );
  M.spacing_below_minimum_pct = Object.fromEntries(
    Object.entries(lim)
      .filter(([k]) => gap[k])
      .map(([k, q]) => [k, r1((100 * gap[k].filter((s) => s < q.min).length) / gap[k].length)]),
  );
  M.main_roads_without_room_between_two_junctions = short;
  // the reference counts junctions at which a car can turn in every direction (a signal or a third main arm); side streets of a main road are left in, left out
  const straight = (v, f) => {
      const d = away(f, f.a === v.id);
      let b = null,
        bd = -0.8;
      for (const q of arms[v.id]) {
        if (q === f || !ground(q)) continue;
        const u = away(q, q.a === v.id),
          c = u[0] * d[0] + u[1] * d[1];
        if (c < bd) {
          bd = c;
          b = q;
        }
      }
      return b;
    },
    full = (n) => n.ctrl === C.SIGNAL || arms[n.id].filter((e) => isMain(e) && !e.x?.foot && ground(e)).length > 2,
    turn1 = {};
  for (const n of N)
    if (isJ[n.id] && full(n))
      for (const e of arms[n.id]) {
        if (!isMain(e) || !ground(e) || e.cls > R.COLLECTOR || e.x?.foot) continue;
        let s = 0,
          v = n,
          f = e;
        for (let k = 0; k < 200; k++) {
          s += L[f.id];
          v = N[f.a === v.id ? f.b : f.a];
          if (isJ[v.id] && full(v)) break;
          const o = straight(v, f);
          if (!o) {
            v = null;
            break;
          }
          f = o;
        }
        if (v && v.id > n.id) (turn1[key(e)] ||= []).push(s);
      }
  M.spacing_of_full_junctions_m = Object.fromEntries(Object.entries(turn1).map(([k, l]) => [k, r1(median(l), 0)]));
  for (const [k, l] of Object.entries(turn1))
    if (l.length > 50) range(`median distance between full junctions, ${k}`, median(l), lim[k].min, 1e9);
  const every = Object.values(gap).flat();
  M.segment_median_m = r1(median(every));
  range(
    'median length of a street between two junctions',
    M.segment_median_m,
    ro.street_segment_length_median_m.min,
    ro.street_segment_length_median_m.max,
  );

  // ---- dog-legs: two streets that reach a road from opposite sides a few metres apart
  const legs = {};
  for (const e of E) {
    if (!ground(e) || onFoot(e.cls) || L[e.id] >= DOGLEG || !isJ[e.a] || !isJ[e.b]) continue;
    const side = (v) => {
        const me = away(e, e.a === v),
          l = arms[v].filter((f) => f !== e),
          on = l.filter((f) => {
            const d = away(f, f.a === v);
            return d[0] * me[0] + d[1] * me[1] < -0.8;
          }),
          off = l.filter((f) => !on.includes(f));
        if (!on.length || off.length !== 1) return 0;
        const d = away(off[0], off[0].a === v),
          sg = e.a === v ? 1 : -1;
        return Math.sign((d[0] * me[1] - d[1] * me[0]) * sg);
      },
      a = side(e.a),
      b = side(e.b);
    if (!a || !b || a === b) continue;
    const k = isMain(e) ? 'main' : 'local';
    legs[k] = (legs[k] || 0) + 1;
    F.add(
      'two junctions on opposite sides too close',
      (N[e.a].x + N[e.b].x) / 2,
      (N[e.a].z + N[e.b].z) / 2,
      r1(L[e.id]),
      DOGLEG,
      (DOGLEG / max(1, L[e.id])) * (isMain(e) ? 4 : 1),
      key(e),
    );
  }
  M.dog_legs_below_15m = legs;

  // ---- outlines and arms
  const { shared } = surfaces(g, J),
    laps = await lyingOn(shared, 6);
  let touch = 0,
    inside = 0;
  for (const q of laps) {
    if (q.a[0] < 0 && q.b[0] < 0) {
      touch++;
      F.add('two junctions overlap', q.x, q.z, r1(q.area, 2), 0, q.area, `${names(N[q.a[1]])} x ${names(N[q.b[1]])}`);
    } else if (q.a[0] < 0 || q.b[0] < 0) inside++;
  }
  M.junctions_that_overlap = touch;
  M.junctions_with_a_road_in_them = inside;
  let loose = 0,
    joined = 0;
  for (const n of N)
    for (const e of arms[n.id]) {
      const st = e.a === n.id,
        p = st ? e.pts[0] : e.pts[e.pts.length - 1],
        t = st ? e.ta : e.tb,
        fast = e.cls <= R.RAMP;
      if (!fast && hypot(p[0] - n.x, p[2] - n.z) > 0.01) {
        loose++;
        F.add('edge does not start at its node', n.x, n.z, r1(hypot(p[0] - n.x, p[2] - n.z), 2), 0.01, 50, key(e));
      }
      if (abs(p[1] - n.y) > 0.02) {
        loose++;
        F.add('edge and node differ in height', n.x, n.z, r1(p[1] - n.y, 2), 0.02, 50 + abs(p[1] - n.y), key(e));
      }
      if (!poly(n)) {
        if (t > 0.01) {
          loose++;
          F.add('trimmed edge at a node without outline', n.x, n.z, r1(t, 2), 0, 50 + t, key(e));
        }
        if (n.edges.length > 2 && !fast && n.kind !== K.MERGE && n.kind !== K.DIVERGE) {
          loose++;
          F.add('junction without outline', n.x, n.z, n.edges.length, 0, 60, names(n));
        }
        continue;
      }
      const d = away(e, st),
        q = [n.x + d[0] * t, n.z + d[1] * t],
        has = (u) => {
          const x = q[0] - d[1] * u,
            z = q[1] + d[0] * u;
          for (let i = J.off[n.id]; i < J.off[n.id + 1]; i++)
            if (hypot(J.P[i * 2] - x, J.P[i * 2 + 1] - z) < 0.03) return true;
          return false;
        };
      joined++;
      if (!has(e.w / 2) || !has(-e.w / 2)) {
        loose++;
        F.add('road does not end at the outline of its junction', n.x, n.z, 1, 0, 40, `${key(e)} of ${names(n)}`);
      }
    }
  M.arms_checked = joined;
  M.loose_arms = loose;

  // ---- signals and lanes
  const S = N.filter((n) => n.ctrl === C.SIGNAL),
    V = (n) => arms[n.id].filter((e) => !onFoot(e.cls)),
    SG = new SpatialGrid(200);
  for (const n of S) SG.insert(n, n.x, n.z, n.x, n.z);
  let few = 0,
    walk = 0;
  for (const n of S)
    if (V(n).length < 3) {
      if (n.edges.length > 2) {
        walk++;
        continue;
      }
      /* signal of a footway */ few++;
      F.add('signal without a junction', n.x, n.z, V(n).length, 3, 20, names(n));
    }
  // where the reference wants one: peak flow of the main road above 300 vehicles per hour in both directions, that is where a road of at least four lanes meets another main road
  let want = 0,
    miss = 0;
  for (const n of N) {
    if (!isJ[n.id] || !arms[n.id].every(ground)) continue;
    const A = arms[n.id].filter((e) => isMain(e) && !e.x?.foot && e.cls <= R.COLLECTOR);
    if (A.length < 3 || !A.some((e) => e.lf + e.lb >= 4)) continue;
    want++;
    if (n.ctrl === C.SIGNAL) continue;
    let near = false;
    SG.query(n.x - 150, n.z - 150, n.x + 150, n.z + 150, (q) => {
      if (hypot(q.x - n.x, q.z - n.z) < ro.signal_spacing_m.min) near = true;
    });
    if (near) continue;
    miss++;
    F.add('main roads cross without a signal', n.x, n.z, 0, 1, 15, names(n));
  }
  // next signal along the road
  const plans = new Map(),
    cycle = (n) => {
      let c = plans.get(n.id);
      if (c) return c;
      c = signalPlan({
        id: n.id,
        x: n.x,
        z: n.z,
        scramble: n.ex?.scramble,
        arms: arms[n.id].map((e) => {
          const st = e.a === n.id,
            [dx, dz] = away(e, st);
          return { dx, dz, cls: e.cls, w: e.w, t: st ? e.ta : e.tb, li: st ? e.lb : e.lf, lo: st ? e.lf : e.lb };
        }),
      }).cycle;
      plans.set(n.id, c);
      return c;
    };
  const pairs = new Map();
  for (const n of S)
    for (const e of arms[n.id]) {
      if (!ground(e)) continue;
      let s = 0,
        v = n,
        f = e;
      for (let k = 0; k < 60 && s < ro.signal_spacing_m.typical; k++) {
        s += L[f.id];
        v = N[f.a === v.id ? f.b : f.a];
        if (v.ctrl === C.SIGNAL) break;
        const o = straight(v, f);
        if (!o) break;
        f = o;
      }
      if (v !== n && v.ctrl === C.SIGNAL) {
        const k = min(n.id, v.id) * 1e6 + max(n.id, v.id);
        if (!pairs.has(k) || pairs.get(k)[2] > s) pairs.set(k, [n, v, s]);
      }
    }
  let tight = 0,
    linked = 0;
  for (const [a, b, s] of pairs.values()) {
    if (s >= 150) continue;
    const p = cycle(a),
      q = cycle(b);
    if (max(p, q) % min(p, q) === 0) {
      linked++;
      continue;
    }
    tight++;
    F.add(
      'signals closer than 150 m without a common control',
      a.x,
      a.z,
      r1(s, 0),
      150,
      150 / s,
      `cycles ${p} and ${q} s, ${names(a)} and ${names(b)}`,
    );
  }
  let town = 0;
  {
    const seen = new Set();
    for (const n of N) if (isJ[n.id]) seen.add(Math.floor(n.x / 500) * 1000 + Math.floor(n.z / 500));
    town = seen.size * 0.25;
  }
  Object.assign(M, {
    signals: S.length,
    signals_per_km2_of_town: r1(S.length / town),
    signals_without_junction: few,
    signals_for_footways: walk,
    main_crossings: want,
    main_crossings_without_signal: miss,
    signal_pairs_below_150m: tight + linked,
    with_common_control: linked,
  });
  range('signals per km2', M.signals_per_km2_of_town, ro.signal_density_per_km2.min, ro.signal_density_per_km2.max);
  // a trunk needs a lane of its own for right turns at a signal: either the lane next to the median serves nothing else or a pocket is there (edge field x.rt = metres)
  let turn = 0,
    own = 0;
  const lone = {};
  for (const n of S) {
    if (n.edges.length < 3) continue;
    const A = arms[n.id],
      D = dirs(n);
    A.forEach((e, i) => {
      if (e.cls !== R.TRUNK && e.cls !== R.BOULEVARD) return;
      const st = e.a === n.id,
        li = st ? e.lb : e.lf;
      let m = 0;
      A.forEach((f, j) => {
        if (i === j || onFoot(f.cls) || !((f.a === n.id ? f.lf : f.lb) > 0)) return;
        const c = -(D[i][0] * D[j][0] + D[i][1] * D[j][1]),
          s = D[i][0] * D[j][1] - D[i][1] * D[j][0],
          t = Math.atan2(s, c);
        if (abs(t) < 0.65) m |= 2;
        else if (abs(t) < 2.9) m |= t > 0 ? 1 : 4;
      });
      if (!li || !(m & 4) || m === 4) return;
      turn++;
      if (laneTurns(li, li - 1, m) === 4 || (e.x?.rt || 0) >= ro.right_turn_lane_length_m.min) own++;
      else {
        lone[li] = (lone[li] || 0) + 1;
        F.add('no lane for right turns on a trunk road', n.x, n.z, li, 3, 2 + li, `${key(e)} ${g.names[e.name] || ''}`);
      }
    });
  }
  Object.assign(M, {
    trunk_approaches_with_right_turn: turn,
    with_lane_of_its_own: own,
    without_by_number_of_lanes: lone,
  });

  // ---- raised medians must leave the zebra crossings free: on the drawn meshes
  const by = new Map();
  for (const n of N) {
    if (!poly(n) || !n.ctrl || !arms[n.id].some((e) => e.med > 0.3 && e.cls <= R.BOULEVARD)) continue;
    const tx = Math.floor((n.x + WORLD.half) / TILE),
      tz = Math.floor((n.z + WORLD.half) / TILE),
      k = `${tx}_${tz}`;
    (by.get(k) || by.set(k, []).get(k)).push(n.id);
  }
  const T = [...by]
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 60)
      .map(([k]) => ({ file: path.resolve(data, 'tiles', k + '.skt'), plant: plant ? 5 : 0 }))
      .filter((t) => fs.existsSync(t.file)),
    out = await parallel(new URL('../lib/crossing-kernel.mjs', import.meta.url), T, { threads: 6 });
  let zebra = 0;
  for (const r of out) {
    zebra += r.n;
    for (const b of r.bad)
      F.add('raised median on a zebra crossing', b[0], b[1], r1(b[2], 2), 0, 30 + b[2], 'm2 of the crossing');
  }
  M.zebras_over_divided_roads_drawn = zebra;
  return { pass: !F.l.length, metrics: { ...M, faults: F.n }, failures: F.list(plant ? 1e9 : 200) };
}
