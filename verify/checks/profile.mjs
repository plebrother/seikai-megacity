// Heights of the roads: grades, crests and sags, dips and humps, steps at nodes, level junction plates, sight over crests, stairs, height between lots and road, floods.
// Reads net.skt, rivers.json and buildings.skt, covers every edge and every lot. Limits: docs/reference/roads.json (grade_max_<v>kmh_pct: .typical normal, .max exception; "city streets 1 point
// lower in the exception"; vertical_curve_*_radius_min_<v>kmh_m; stopping_sight_distance_<v>kmh_m; superelevation_max_street_pct), terrain-rivers.json (slope streets, retaining walls, floods).
//   Legitimate special cases, counted apart: hill streets (grade_steep_hill_street_pct 10 .. 21 %, slope_street_gradient_steepest_pct up to 22 %) for streets of 30 km/h and less: a street may
//   be that steep where the land is (districts with slopes). Beside a junction cars go slowly: within 25 m of one the vertical curves of 20 km/h are enough on a main road, within 15 m on a small
//   street those of 10 km/h; not in the reference file, derived: the comfortable radius grows with the square of the speed, so a quarter of the 100 m for 20 km/h.
//   The connection of the streets behind stairs is the subject of checks/connect.mjs; here only groups of more than 300 m of streets count, as there.
import fs from 'node:fs';
import path from 'node:path';
import { ROADS as R, ROAD_LIST, ZONE_LIST } from '../../core/constants.js';
import { SpatialGrid } from '../../core/geo.js';
import { decodePack } from '../../core/pack.js';
import { readNet, readPack, Faults, median, r1, away, cars } from '../lib/roadnet.mjs';
import { isMain } from '../lib/roadgeom.mjs';
export const title = 'Profile of the roads: grades, vertical curves, junction plates, sight, stairs, lots, floods';
const { hypot, abs, min, max, floor, ceil } = Math,
  WIN = 6; // metres over which a grade is measured: shorter steps are found as steps

/** Arc positions and heights of an edge, [s, y] without repeated points. */
const line = (e) => {
  const s = [0],
    y = [e.pts[0][1]],
    P = [e.pts[0]];
  for (let i = 1; i < e.pts.length; i++) {
    const a = P[P.length - 1],
      b = e.pts[i],
      l = hypot(b[0] - a[0], b[2] - a[2]);
    if (l < 1e-3) {
      if (abs(b[1] - a[1]) > 0.02) {
        s.push(s[s.length - 1] + 1e-3);
        y.push(b[1]);
        P.push(b);
      }
      continue;
    }
    s.push(s[s.length - 1] + l);
    y.push(b[1]);
    P.push(b);
  }
  return { s, y, P, L: s[s.length - 1] };
};
const at = (l, d) => {
  const { s, y } = l;
  if (d <= 0) return y[0];
  if (d >= l.L) return y[y.length - 1];
  let a = 0,
    b = s.length - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (s[m] <= d) a = m;
    else b = m;
  }
  return y[a] + ((y[b] - y[a]) * (d - s[a])) / (s[b] - s[a] || 1);
};
const place = (l, d) => {
  const { s, P } = l;
  let i = 1;
  while (i < s.length - 1 && s[i] < d) i++;
  const f = max(0, min(1, (d - s[i - 1]) / (s[i] - s[i - 1] || 1)));
  return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * f, P[i - 1][2] + (P[i][2] - P[i - 1][2]) * f];
};

/** plant({ g, J }): changes the data in memory before the test (verify/roads-selftest.mjs). */
export async function check({ build, ref, plant }) {
  const F = new Faults(),
    ro = ref('roads').values,
    tr = ref('terrain-rivers').values,
    pv = ref('pedestrian-vertical').values,
    g = readNet(build),
    J = readPack(build, 'junctions.skt').arrays,
    E = g.edges,
    N = g.nodes,
    key = (e) => ROAD_LIST[e.cls].key,
    M = {};
  plant?.({ g, J });
  const L = E.map(line);
  const isJ = Uint8Array.from(N, (n) => (n.edges.length > 2 ? 1 : 0)),
    nm = (e) => `${key(e)}${isMain(e) ? '' : ' (minor)'} ${e.st} ${g.names[e.name] || ''}`.trim();

  // ---- grades
  const v = (e) =>
      e.cls === R.EXPRESSWAY ? 60 : e.cls === R.RAMP ? 0 : e.cls === R.MOUNTAIN ? 30 : max(20, ROAD_LIST[e.cls].v),
    hill = max(ro.grade_steep_hill_street_pct.max, tr.slope_street_gradient_steepest_pct.max);
  const limit = (e) => {
    if (e.cls === R.STAIR)
      return [100 * pv.stair_sustained_slope_ratio.typical, 100 * pv.stair_sustained_slope_ratio.max];
    if (e.cls === R.RAMP || e.x?.foot) return [ro.ramp_grade_max_pct.typical, ro.ramp_grade_max_pct.max];
    const q = ro[`grade_max_${v(e)}kmh_pct`],
      city = e.cls >= R.TRUNK && e.cls !== R.MOUNTAIN ? 1 : 0;
    if (e.st === 'T' || e.st === 'U') return [ro.underpass_grade_max_pct.typical, ro.underpass_grade_max_pct.max];
    return [q.typical, q.max - city];
  };
  const small = (e) => e.cls >= R.STREET && e.cls !== R.MOUNTAIN && e.cls !== R.INDUSTRIAL && e.cls !== R.STAIR,
    top = {},
    over = {},
    normal = {},
    km = {};
  let hills = 0,
    hillKm = 0,
    steepStairs = 0;
  for (const e of E) {
    const l = L[e.id],
      k = key(e),
      a = e.ta,
      b = l.L - e.tb,
      [nor, exc] = limit(e);
    km[k] = (km[k] || 0) + l.L;
    if (b - a < 1) continue;
    let worst = 0,
      where = a,
      long = 0;
    const w = min(WIN, b - a),
      n = max(1, ceil((b - a - w) / 2));
    for (let i = 0; i <= n; i++) {
      const d = a + ((b - a - w) * i) / n,
        q = (100 * abs(at(l, d + w) - at(l, d))) / w;
      if (q > worst) {
        worst = q;
        where = d + w / 2;
      }
      if (q > nor + 0.3) long += (b - a) / (n + 1);
    }
    // a rise that is squeezed into less than the window (up to 30 cm: a ramp of a kerb or a gutter, no more)
    top[k] = max(top[k] || 0, worst);
    normal[k] = (normal[k] || 0) + long;
    if (abs(at(l, b) - at(l, a)) < 0.3 && b - a < 3) continue;
    if (small(e)) {
      if (worst > exc + 0.3) {
        hills++;
        hillKm += long;
      }
      if (worst <= hill + 0.3) continue;
    } else if (worst <= exc + 0.3) continue;
    if (e.cls === R.STAIR) steepStairs++;
    over[k] = (over[k] || 0) + 1;
    const p = place(l, where);
    F.add(
      'too steep',
      p[0],
      p[1],
      r1(worst),
      small(e) ? hill : exc,
      (worst / (small(e) ? hill : exc)) * (isMain(e) || e.cls < R.TRUNK ? 3 : 1),
      nm(e),
    );
  }
  const share = Object.fromEntries(Object.entries(normal).map(([k, q]) => [k, r1((100 * q) / km[k])]));
  Object.assign(M, {
    steepest_pct: Object.fromEntries(Object.entries(top).map(([k, q]) => [k, r1(q)])),
    above_normal_grade_pct_of_length: share,
    too_steep: over,
    hill_streets: hills,
    hill_streets_km: r1(hillKm / 1000),
  });
  // hill streets belong on slopes: in the whole city they are a few per cent
  const loc = km.STREET + km.LANE + km.ALLEY;
  M.hill_streets_pct_of_local_length = r1((100 * hillKm) / loc, 2);

  // ---- vertical curves, humps and dips. Change of grade between the 10 m before and behind a point, turned into a radius
  // Along whole roads: plain joints (two arms, no junction outline) do not end a road
  const plain = (n) => N[n].edges.length === 2 && J.off[n + 1] === J.off[n],
    used = new Uint8Array(E.length),
    slope = (e) => e.cls !== R.STAIR && e.cls !== R.PEDESTRIAN;
  const next = (v, e) => {
    if (!plain(v)) return null;
    const f = E[N[v].edges[0] === e.id ? N[v].edges[1] : N[v].edges[0]];
    return f === e || used[f.id] || !slope(f) || f.cls < R.TRUNK !== e.cls < R.TRUNK ? null : f;
  };
  const crest = {},
    sag = {},
    tightV = {};
  let humps = 0,
    runs = 0;
  for (const e0 of E) {
    if (used[e0.id] || !slope(e0)) continue;
    used[e0.id] = 1;
    const run = [[e0, 1]];
    for (let v = e0.b, e = e0, f; (f = next(v, e)); e = f) {
      used[f.id] = 1;
      run.push([f, f.a === v]);
      v = f.a === v ? f.b : f.a;
    }
    for (let v = e0.a, e = e0, f; (f = next(v, e)); e = f) {
      used[f.id] = 1;
      run.unshift([f, f.b === v]);
      v = f.b === v ? f.a : f.b;
    }
    runs++;
    const l = { s: [], y: [], P: [], L: 0 },
      own = [];
    for (const [e, st] of run) {
      const q = L[e.id],
        n = q.s.length;
      for (let i = 0; i < n; i++) {
        const k = st ? i : n - 1 - i;
        if (i || !l.s.length) {
          l.s.push(l.L + (st ? q.s[k] : q.L - q.s[k]));
          l.y.push(q.y[k]);
          l.P.push(q.P[k]);
          own.push(e);
        }
      }
      l.L += q.L;
    }
    const [ef, sf] = run[0],
      [el, sl] = run[run.length - 1],
      va = sf ? ef.a : ef.b,
      vb = sl ? el.b : el.a,
      ta = sf ? ef.ta : ef.tb,
      tb = sl ? el.tb : el.ta,
      W = 10;
    if (l.L - ta - tb < 8) continue;
    let bad = null;
    for (let i = 0; i < l.s.length; i++) {
      const d = l.s[i],
        w = min(W, d, l.L - d);
      if (w < 5 || d < ta - 0.1 || d > l.L - tb + 0.1) continue;
      const e = own[i],
        g0 = (at(l, d) - at(l, d - w)) / w,
        g1 = (at(l, d + w) - at(l, d)) / w,
        k = g1 - g0;
      if (abs(k) < 0.004) continue;
      const r = w / abs(k),
        big = isMain(e) || e.cls < R.TRUNK,
        m = min(isJ[va] ? d - ta : 1e9, isJ[vb] ? l.L - tb - d : 1e9),
        sp = e.cls === R.EXPRESSWAY ? 60 : e.cls === R.RAMP ? ro.ramp_design_speed_kmh.min : big ? v(e) : 20,
        kind = k < 0 ? 'crest' : 'sag',
        key20 = ro[`vertical_curve_${kind}_radius_min_20kmh_m`].min,
        lim = big
          ? m < 25
            ? key20
            : ro[`vertical_curve_${kind}_radius_min_${sp}kmh_m`].min
          : m < 15
            ? key20 / 4
            : key20,
        T = k < 0 ? crest : sag;
      T[key(e)] = min(T[key(e)] ?? 1e9, r);
      if (r < lim * 0.95 && (!bad || lim / r > bad.q)) bad = { q: lim / r, r, lim, d, k, e, big };
    }
    if (bad) {
      tightV[key(bad.e)] = (tightV[key(bad.e)] || 0) + 1;
      const p = place(l, bad.d);
      F.add(
        bad.k < 0 ? 'crest too sharp' : 'sag too sharp',
        p[0],
        p[1],
        r1(bad.r, 0),
        bad.lim,
        bad.q * (bad.big ? 2 : 1),
        nm(bad.e),
      );
    }
    if (isMain(e0) || e0.cls < R.TRUNK) {
      const y = [];
      for (let d = ta; d <= l.L - tb; d += 5) y.push(at(l, d));
      for (let i = 4; i < y.length - 4; i++) {
        const h = y[i] - (y[i - 4] + y[i + 4]) / 2,
          a = y[i] - y[i - 4],
          b = y[i] - y[i + 4];
        if (a * b > 0 && min(abs(a), abs(b)) > 0.35 && abs(h) > 0.35) {
          humps++;
          const p = place(l, ta + i * 5);
          F.add(h > 0 ? 'hump' : 'dip', p[0], p[1], r1(min(abs(a), abs(b)), 2), 0.35, 1 + min(abs(a), abs(b)), nm(e0));
          i += 8;
        }
      }
    }
  }
  M.vertical_curves_too_sharp = tightV;
  M.smallest_crest_radius_m = Object.fromEntries(Object.entries(crest).map(([k, q]) => [k, r1(q, 0)]));
  M.humps_and_dips = humps;

  // ---- steps at nodes, plates of junctions: level from the node to the trims, at most the crossfall a street may have
  const fall = ro.superelevation_max_street_pct.max;
  let steps = 0,
    plates = 0,
    tilt = 0;
  for (const n of N) {
    const real = n.kind !== 3 && n.kind !== 4;
    let worst = 0;
    for (const i of n.edges) {
      const e = E[i],
        l = L[i],
        st = e.a === n.id,
        y0 = st ? l.y[0] : l.y[l.y.length - 1],
        t = st ? e.ta : e.tb;
      if (abs(y0 - n.y) > 0.02) {
        steps++;
        F.add('step at a node', n.x, n.z, r1(y0 - n.y, 2), 0.02, 5 + abs(y0 - n.y), nm(e));
      }
      if (t > 0.5 && real) {
        const q = (100 * abs(at(l, st ? t : l.L - t) - n.y)) / t;
        if (q > worst) worst = q;
      }
    }
    if (n.edges.length > 1 && n.edges.some((i) => (E[i].a === n.id ? E[i].ta : E[i].tb) > 0)) {
      plates++;
      if (worst > tilt) tilt = worst;
      if (worst > fall)
        F.add(
          'junction plate steeper than the crossfall of a street',
          n.x,
          n.z,
          r1(worst),
          fall,
          worst / fall,
          n.edges.map((i) => key(E[i])).join('+'),
        );
    }
  }
  for (const e of E) {
    const l = L[e.id];
    for (let i = 1; i < l.s.length; i++) {
      const d = l.s[i] - l.s[i - 1],
        h = abs(l.y[i] - l.y[i - 1]);
      if (h > (e.cls === R.STAIR ? 0.4 : 0.2) && h > 0.75 * d) {
        steps++;
        F.add('step inside a road', l.P[i][0], l.P[i][2], r1(h, 2), 0.2, 4 + h, nm(e));
        break;
      }
    }
  }
  Object.assign(M, { steps, junction_plates: plates, steepest_plate_pct: r1(tilt, 2) });

  // ---- sight over crests on the main roads: eye 1.2 m, object 0.1 m above the road, along the straightest way through the junctions
  const isBig = (e) => (isMain(e) || e.cls < R.TRUNK) && !e.x?.foot && e.cls !== R.SERVICE,
    STEP = 5;
  let blind = 0,
    looked = 0;
  const onward = (n, e) => {
    const d = away(e, e.a === n),
      l = N[n].edges.map((i) => E[i]).filter((f) => f !== e && isBig(f));
    let b = null,
      bd = -0.75;
    for (const f of l) {
      const u = away(f, f.a === n),
        c = u[0] * d[0] + u[1] * d[1];
      if (c < bd) {
        bd = c;
        b = f;
      }
    }
    return b;
  };
  for (const e of E) {
    if (!isBig(e) || (e.cls < R.TRUNK && !e.lf)) continue;
    const sp = e.cls === R.RAMP ? ro.ramp_design_speed_kmh.typical : v(e),
      D = ro[`stopping_sight_distance_${sp}kmh_m`].min;
    if (D === undefined) continue;
    for (const dir of e.lb ? [1, -1] : [1]) {
      const Y = [];
      let f = e,
        n = dir > 0 ? e.a : e.b,
        s = 0,
        far = 0;
      for (let k = 0; k < 12 && s < L[e.id].L + D + STEP; k++) {
        const l = L[f.id],
          st = f.a === n;
        for (; far < s + l.L; far += STEP) Y.push(at(l, st ? far - s : l.L - (far - s)));
        s += l.L;
        n = st ? f.b : f.a;
        const o = onward(n, f);
        if (!o) break;
        f = o;
      }
      const m = floor(L[e.id].L / STEP),
        q = D / STEP;
      let worst = D,
        wi = 0;
      for (let i = 0; i <= m && i < Y.length; i++) {
        looked++;
        const eye = Y[i] + 1.2;
        let lo = -1e9;
        for (let j = 1; j <= q && i + j < Y.length; j++) {
          const o = (Y[i + j] + 0.1 - eye) / j;
          if (o < lo) {
            if (j * STEP < worst) {
              worst = j * STEP;
              wi = i;
            }
            break;
          }
          lo = max(lo, (Y[i + j] - eye) / j);
        }
      }
      if (worst < D) {
        blind++;
        const p = place(L[e.id], dir > 0 ? wi * STEP : L[e.id].L - wi * STEP);
        F.add('no sight over a crest', p[0], p[1], worst, D, D / worst, nm(e));
      }
    }
  }
  M.places_without_sight = blind;
  M.sight_points = looked;

  // ---- stairs: nothing that cars need may hang on a stair alone
  const uf = Int32Array.from(N, (_, i) => i),
    root = (i) => {
      while (uf[i] !== i) {
        uf[i] = uf[uf[i]];
        i = uf[i];
      }
      return i;
    };
  for (const e of E) if (cars(e)) uf[root(e.a)] = root(e.b);
  const km1 = new Map();
  for (const e of E)
    if (cars(e)) {
      const r = root(e.a);
      km1.set(r, (km1.get(r) || 0) + L[e.id].L);
    }
  const mainRoot = [...km1].sort((a, b) => b[1] - a[1])[0][0];
  const cut = new Map();
  let stairs = 0;
  for (const e of E) {
    if (e.cls !== R.STAIR) continue;
    stairs++;
    for (const n of [e.a, e.b]) if (N[n].edges.some((i) => cars(E[i])) && root(n) !== mainRoot) cut.set(root(n), n);
  }
  let behind = 0;
  for (const [r, n] of cut) {
    const k = km1.get(r);
    behind += k;
    if (k > 300)
      F.add(
        'streets that cars can only reach by a stair (m)',
        N[n].x,
        N[n].z,
        r1(k, 0),
        300,
        k / 300,
        N[n].edges.map((i) => key(E[i])).join('+'),
      );
  }
  M.km_of_streets_behind_stairs = r1(behind / 1000);
  M.stairs = stairs;
  M.streets_behind_stairs = cut.size;

  // ---- lots beside the road: base of the lot against the road in front of it
  const G = new SpatialGrid(40);
  for (const e of E) {
    if (e.lvl !== 0 || e.st === 'T' || e.cls < R.TRUNK) continue;
    const p = e.pts,
      h = e.w / 2 + max(e.swL, e.swR);
    for (let i = 1; i < p.length; i++)
      G.insert(
        { e, a: p[i - 1], b: p[i], h },
        min(p[i - 1][0], p[i][0]) - h - 4,
        min(p[i - 1][2], p[i][2]) - h - 4,
        max(p[i - 1][0], p[i][0]) + h + 4,
        max(p[i - 1][2], p[i][2]) + h + 4,
      );
  }
  const f = path.join(build, 'buildings.skt');
  if (fs.existsSync(f)) {
    const { b_f32: B, b_u32: U } = decodePack(fs.readFileSync(f)).arrays,
      dh = [],
      by = {},
      wall = tr.retaining_wall_height_concrete_m.typical,
      step = tr.retaining_wall_step_between_lots_m.max;
    let away_ = 0,
      high = 0;
    const cand = [];
    for (let i = 0; i < B.length; i += 9) {
      const c = Math.cos(B[i + 3]),
        s = Math.sin(B[i + 3]),
        z = B[i + 5] / 2 + 0.5,
        x = B[i] + s * z,
        zz = B[i + 2] + c * z;
      let best = null;
      G.query(x, zz, x, zz, (t) => {
        const dx = t.b[0] - t.a[0],
          dz = t.b[2] - t.a[2],
          l2 = dx * dx + dz * dz || 1,
          u = max(0, min(1, ((x - t.a[0]) * dx + (zz - t.a[2]) * dz) / l2)),
          d = hypot(x - t.a[0] - dx * u, zz - t.a[2] - dz * u) - t.h;
        if (d < 4 && (!best || d < best.d)) best = { d, y: t.a[1] + (t.b[1] - t.a[1]) * u, e: t.e };
      });
      if (!best) {
        away_++;
        continue;
      }
      const h = B[i + 1] - best.y;
      dh.push(abs(h));
      if (abs(h) > step) {
        high++;
        const zk = ZONE_LIST[(U[(i / 9) * 3 + 2] >>> 8) & 255]?.key;
        by[zk] = (by[zk] || 0) + 1;
        if (abs(h) > wall) cand.push([x, zz, h, zk]);
      }
    }
    M.lots = B.length / 9;
    M.lots_without_road_in_front = away_;
    M.lot_height_median_m = r1(median(dh), 2);
    M.lot_height_99pct_m = r1(median(dh, 0.99), 2);
    M.lots_more_than_3m_off_the_road = high;
    M.by_zone = by;
    if (M.lot_height_99pct_m > step)
      F.add('lots stand too high or low beside their road (99th percentile)', 0, 0, M.lot_height_99pct_m, step, 1e3);
    for (const [x, z, h, zk] of cand) F.add('lot far above or below its road', x, z, r1(h), wall, abs(h) / wall, zk);
  }

  // ---- floods: a road on the ground in the bed of a river or beside open water lies above the design flood. Diked and walled rivers: top of the dike less its freeboard. Small rivers in a trench:
  // 3.4 m of water in the bed (note of small_urban_river_wall_height_m). Natural banks: the height of the high-water bed, which a flood covers (river_high_water_bed_height_above_water_m)
  const rv = JSON.parse(
      fs.readFileSync(
        ['build', build]
          .map((b) => path.join(b, 'rivers.json'))
          .filter((p) => fs.existsSync(p))
          .pop(),
        'utf8',
      ),
    ),
    W = new SpatialGrid(120);
  for (const r of rv.rivers)
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1],
        b = r.pts[i],
        m = max(a.w, b.w) / 2 + 12;
      W.insert({ r, a, b }, min(a.x, b.x) - m, min(a.z, b.z) - m, max(a.x, b.x) + m, max(a.z, b.z) + m);
    }
  let low = 0,
    lowest = 1e9;
  for (const e of E) {
    if (e.lvl !== 0 || (e.st !== 'G' && e.st !== 'B') || e.cls < R.TRUNK) continue;
    const l = L[e.id];
    let bad = null;
    for (let d = min(6, l.L / 2); d < l.L; d += 12) {
      const p = place(l, d),
        y = at(l, d);
      lowest = min(lowest, y);
      W.query(p[0], p[1], p[0], p[1], ({ r, a, b }) => {
        const dx = b.x - a.x,
          dz = b.z - a.z,
          t = max(0, min(1, ((p[0] - a.x) * dx + (p[1] - a.z) * dz) / (dx * dx + dz * dz || 1))),
          q = hypot(p[0] - a.x - dx * t, p[1] - a.z - dz * t),
          w = (a.w + (b.w - a.w) * t) / 2;
        if (q > w + 10) return;
        const lv = a.level + (b.level - a.level) * t,
          top = min(a.crestL ?? 1e9, a.crestR ?? 1e9, b.crestL ?? 1e9, b.crestR ?? 1e9),
          hw =
            a.cs === 'trench' || a.cs === 'canal'
              ? min(top - 0.6, a.cs === 'canal' ? lv + 0.3 : a.bed + 3.4)
              : top < 1e9
                ? min(
                    top - tr.levee_freeboard_q0_200_m.min,
                    lv + min(a.fh || 0, b.fh || 0) + tr.river_high_water_bed_height_above_water_m.min,
                  )
                : lv + min(a.fh || 9, b.fh || 9, tr.river_high_water_bed_height_above_water_m.min);
        if (y < hw - 0.05 && (!bad || hw - y > bad.h)) bad = { h: hw - y, p, r: r.id, in: q < w };
      });
    }
    if (bad) {
      low++;
      F.add(
        'road below the flood level of a river',
        bad.p[0],
        bad.p[1],
        r1(-bad.h, 2),
        0,
        1 + bad.h,
        `${nm(e)} at ${bad.r}${bad.in ? ' (in the river bed)' : ''}`,
      );
    }
  }
  M.roads_below_flood_level = low;
  M.lowest_road_m = r1(lowest);
  return { pass: !F.l.length, metrics: { ...M, faults: F.n }, failures: F.list(plant ? 1e9 : 200) };
}
