// Railways above and below ground as geometry: curves, grades, vertical curves, track distances, bridges and crossings with roads, level crossings, land and buildings beside
// the track, yards, line ends. Numbers come from docs/reference/rail.json (and roads.json for free heights over roads). Reader and measuring tools: verify/rail-kit.mjs.
// Special cases, counted in the metrics instead of reported: tracks that spread around an island platform are station throats and are measured as turnouts (curve_radius_min_siding_m),
// high speed track within 10 km of a station runs below 200 km/h (note of speed_max_hsr_kmh) and is measured as station approach. Trams have no reference for curved stops: 300 m, the
// value for short cars. timetable.mjs checks that the speed fits every radius.
import { segInt, inPoly } from '../../core/geo.js';
import { ROAD_LIST, ROADS as R, DECK } from '../../core/constants.js';
import * as P from '../../plan/masterplan.js';
import { formation } from '../../core/railops.js';
import * as K from '../rail-kit.mjs';
const { hyp, SpatialGrid } = K;
export const title = 'railways: alignment, clearances, level crossings, yards';
/** One failure per place: repeated finds of the same kind on one line within 80 m count once, the worst stays. */
class Places {
  constructor(rep) {
    this.rep = rep;
    this.m = new Map();
  }
  add(what, x, z, value, limit, sev) {
    const l = this.m.get(what) || [];
    if (!l.length) this.m.set(what, l);
    const o = l.find((q) => hyp(q.x - x, q.z - z) < 80);
    if (!o) l.push({ x, z, value, limit, sev });
    else if (sev > o.sev) Object.assign(o, { x, z, value, limit, sev });
  }
  flush() {
    for (const [w, l] of this.m) for (const o of l) this.rep.fail(w, [o.x, o.z], o.value, o.limit, o.sev);
  }
}

export async function check({ build, ref, patch }) {
  const V = ref('rail').values,
    RV = ref('roads').values,
    ctx = K.open(build),
    rep = new K.Report(),
    pl = new Places(rep),
    rail = ctx.readJSON('rail.json'),
    m = rep.m;
  patch?.rail?.(rail);
  const L = rail.lines.map((l) => new K.Line(l)),
    H = ctx.height('terrain.f32'),
    g = ctx.readGraph('net.skt');
  patch?.net?.(g);
  const water = K.waterIndex(ctx, H),
    B = await K.buildings(ctx);
  m.lines = L.length;
  m.km = Math.round(L.reduce((s, l) => s + l.L, 0) / 1000);
  const kmst = {};
  for (const l of L)
    for (let i = 1; i < l.n; i++) kmst[l.st[i - 1]] = (kmst[l.st[i - 1]] || 0) + (l.S[i] - l.S[i - 1]) / 1000;
  m.kmByStructure = Object.fromEntries(Object.entries(kmst).map(([k, v]) => [k, Math.round(v)]));

  // ------------------------------------------------------------------------------------------ alignment
  const rmin = {},
    gmax = {},
    vmin = {};
  let throats = 0;
  for (const l of L) {
    const G = K.GROUP[l.kind],
      w = l.kind === 'tram' ? 12 : ['mountain', 'monorail', 'metro'].includes(l.kind) ? 30 : 50,
      z = l.closed ? 0 : w,
      best = (o, v, lo) => {
        if (o[l.kind] === undefined || (lo ? v < o[l.kind] : v > o[l.kind])) o[l.kind] = Math.round(v);
      };
    for (let i = 1; i < l.n; i++) {
      const d = l.S[i] - l.S[i - 1],
        p = l.pts[i];
      if (d < 0.05 || d > 60) pl.add(`gap: ${l.id}`, p[0], p[2], d, '0.05 .. 60 m between points', d);
    }
    if (
      l.closed &&
      hyp(l.pts[0][0] - l.pts[l.n - 1][0], l.pts[0][1] - l.pts[l.n - 1][1], l.pts[0][2] - l.pts[l.n - 1][2]) > 0.05
    )
      rep.fail(`gap: ${l.id} loop is not closed`, [l.pts[0][0], l.pts[0][2]], 1, 0, 9);
    const c = l.kind === 'funicular' ? null : l.kind === 'hsr' ? null : V[`curve_radius_min_${G}_m`];
    for (let s = z; s < l.L - z; s += 10) {
      const a = l.at(s - w),
        b = l.at(s),
        d = l.at(s + w),
        r = K.radius(a, b, d),
        near = l.sta.some((q) => Math.abs(l.near(s - q.s)) < 10000),
        cc = l.kind === 'hsr' ? (near ? V.curve_radius_min_hsr_station_approach_m : V.curve_radius_min_hsr_m) : c;
      if (r < 1e8) best(rmin, r, 1);
      if (cc && r < cc.min * 0.98) pl.add(`radius: ${l.id}`, b.x, b.z, r, cc.min, cc.min / r);
      const g1 = (b.y - a.y) / w,
        g2 = (d.y - b.y) / w,
        gr =
          V[`grade_max_${{ loop: 'commuter', main: 'commuter', mountain: 'mountain_adhesion' }[l.kind] || G}_permil`],
        rv = Math.abs(g2 - g1) < 1e-5 ? 1e9 : w / Math.abs(g2 - g1),
        vr = V[`vertical_curve_radius_min_${G === 'private' || G === 'freight' ? 'commuter' : G}_m`];
      best(gmax, Math.abs(g2) * 1000);
      if (gr && Math.abs(g2) * 1000 > gr.max + 0.6)
        pl.add(`grade: ${l.id}`, b.x, b.z, Math.abs(g2) * 1000, gr.max, (Math.abs(g2) * 1000) / gr.max);
      if (vr) {
        best(vmin, rv, 1);
        if (rv < vr.min * 0.98) pl.add(`vertical curve: ${l.id}`, b.x, b.z, rv, vr.min, vr.min / rv);
      }
    }
    // every track, with the spread at the island platforms
    if (l.kind !== 'funicular')
      for (let i = 0; i < l.off.length; i++)
        for (let s = 30, w2 = l.kind === 'tram' ? 12 : 26; s < l.L - 30; s += 5) {
          const r = K.radius(l.track(i, s - w2), l.track(i, s), l.track(i, s + w2)),
            moving =
              Math.abs(l.lat(i, s + w2) - l.lat(i, s - w2)) > 0.02 ||
              Math.abs(l.lat(i, s + w2) + l.lat(i, s - w2) - 2 * l.lat(i, s)) > 0.002,
            lim = moving
              ? V.curve_radius_min_siding_m.min
              : l.kind === 'hsr'
                ? V.curve_radius_min_hsr_station_approach_m.min
                : V[`curve_radius_min_${G}_m`].min;
          if (moving) throats++;
          if (r < lim * 0.93) {
            const p = l.track(i, s);
            pl.add(`radius: ${l.id} track ${i + 1}`, p.x, p.z, r, lim, lim / r);
          }
        }
    // distance of the tracks of one line
    const sp =
      V[`track_spacing_${{ metro: 'metro', hsr: 'hsr', monorail: 'monorail', tram: 'tram' }[l.kind] || 'commuter'}_m`];
    if (l.off.length > 1)
      for (let s = 0; s < l.L; s += 25)
        for (let i = 1; i < l.off.length; i++) {
          const d = l.lat(i - 1, s) - l.lat(i, s);
          if (d < sp.min - 0.005) {
            const p = l.at(s);
            pl.add(`tracks too close: ${l.id}`, p.x, p.z, d, sp.min, sp.min / d);
          }
        }
  }
  Object.assign(m, { smallestRadius: rmin, steepestPermil: gmax, smallestVerticalCurve: vmin, throatSamples: throats });

  // ------------------------------------------------------------------------------------------ line ends, yards
  for (const l of L)
    if (!l.closed)
      for (const e of [0, 1]) {
        const p = l.pts[e ? l.n - 1 : 0];
        if (Math.max(Math.abs(p[0]), Math.abs(p[2])) > 23400) continue;
        const q = l.sta[e ? l.sta.length - 1 : 0],
          d = q ? (e ? l.L - q.s : q.s) - q.len / 2 : 1e9;
        if (d < 0 || d > 260)
          rep.fail(
            `line end: ${l.id} ${e ? 'last' : 'first'} point`,
            [p[0], p[2]],
            d,
            '0 .. 260 m behind the platform (turnback track)',
            5,
          );
      }
  const sets = new Set();
  m.yards = (rail.yards || []).length;
  for (const y of rail.yards || []) {
    const l = L.find((q) => q.id === y.line);
    if (!l) {
      rep.fail(`yard: ${y.id} belongs to no line`, [y.x, y.z], y.line, 'line', 9);
      continue;
    }
    sets.add(l.kind);
    let join = 0;
    const onLine = (p) => {
      let d = 1e9;
      for (let s = 0; s < l.L; s += 4) {
        const q = l.at(s);
        if (Math.abs(q.x - p[0]) + Math.abs(q.z - p[2]) > 60) continue;
        for (let i = 0; i < l.off.length; i++) {
          const t = l.track(i, s),
            f = (p[0] - t.x) * t.dx + (p[2] - t.z) * t.dz;
          if (Math.abs(f) < 4)
            d = Math.min(d, hyp(p[0] - t.x - t.dx * f, p[2] - t.z - t.dz * f) + Math.abs(p[1] - t.y));
        }
      }
      return d;
    };
    for (const [k, t] of y.tracks.entries()) {
      const a = onLine(t[0]),
        b = onLine(t[t.length - 1]);
      if (Math.min(a, b) < 0.4) join++;
      if (k === 0 && Math.min(a, b) >= 0.4)
        rep.fail(`yard: ${y.id} lead does not start on the line`, [t[0][0], t[0][2]], Math.min(a, b), 0.4, 8);
      let gr = 0,
        r = 1e9,
        off = 0;
      for (let i = 1; i < t.length; i++) {
        const d = hyp(t[i][0] - t[i - 1][0], t[i][2] - t[i - 1][2]);
        if (d > 2) gr = Math.max(gr, Math.abs(t[i][1] - t[i - 1][1]) / d);
        if (i > 1) {
          const q = (v) => ({ x: v[0], z: v[2] });
          r = Math.min(r, K.radius(q(t[i - 2]), q(t[i - 1]), q(t[i])));
        }
      }
      if (k && Math.min(a, b) >= 0.4) {
        off = 1e9;
        for (const u of y.tracks)
          if (u !== t)
            for (let i = 1; i < u.length; i++) {
              const s = K.toSeg(t[0][0], t[0][2], u[i - 1], u[i]);
              off = Math.min(off, s.d + Math.abs(s.y - t[0][1]));
            }
      }
      if (off > 0.4) rep.fail(`yard: ${y.id} track ${k} hangs on nothing`, [t[0][0], t[0][2]], off, 0.4, 7);
      if (
        gr * 1000 > (k ? V.grade_max_yard_permil.max : V.grade_max_commuter_permil.max) + 0.6 &&
        !(k && Math.min(a, b) < 0.4)
      )
        rep.fail(
          `yard: ${y.id} track ${k} too steep`,
          [t[0][0], t[0][2]],
          gr * 1000,
          k ? V.grade_max_yard_permil.max : V.grade_max_commuter_permil.max,
          4,
        );
      if (r < V.curve_radius_min_siding_m.min)
        rep.fail(`yard: ${y.id} track ${k} too tight`, [t[0][0], t[0][2]], r, V.curve_radius_min_siding_m.min, 3);
    }
    if (!join) rep.fail(`yard: ${y.id} is not connected`, [y.x, y.z], 0, 1, 9);
    const long = Math.max(
        ...y.tracks.map((t) => {
          let s = 0;
          for (let i = 1; i < t.length; i++) s += hyp(t[i][0] - t[i - 1][0], t[i][2] - t[i - 1][2]);
          return s;
        }),
      ),
      train = formation(l, 0).reduce((s, c) => s + c.len, 0);
    if (long < train) rep.fail(`yard: ${y.id} shorter than a train`, [y.x, y.z], long, train, 4);
    let up = 0,
      n = 0,
      worst = 0;
    const c = Math.cos(y.yaw),
      sn = Math.sin(y.yaw);
    for (let u = -y.w / 2 + 6; u < y.w / 2; u += 12)
      for (let v = -y.d / 2 + 6; v < y.d / 2; v += 12) {
        const h = H.at(y.x + u * c + v * sn, y.z - u * sn + v * c) - y.y;
        n++;
        if (h > 0.02) {
          up++;
          worst = Math.max(worst, h);
        }
      }
    if (up / n > 0.02)
      rep.fail(
        `yard: ${y.id} share under the terrain (up to ${worst.toFixed(1)} m)`,
        [y.x, y.z],
        up / n,
        0.02,
        2 + worst,
      );
  }
  m.kindsWithoutYard = [...new Set(L.map((l) => l.kind))].filter(
    (k) => !sets.has(k) && !['tram', 'funicular', 'mountain', 'freight'].includes(k),
  ); // told, not judged: the reference has no rule how many lines need a depot of their own

  // ------------------------------------------------------------------------------------------ rail and rail
  const RT = new SpatialGrid(80);
  for (const l of L)
    for (let i = 1; i < l.n; i++) {
      const a = l.pts[i - 1],
        b = l.pts[i],
        r = l.kind === 'metro' ? 22 : 40;
      RT.insert(
        { l, i, a, b },
        Math.min(a[0], b[0]) - r,
        Math.min(a[2], b[2]) - r,
        Math.max(a[0], b[0]) + r,
        Math.max(a[2], b[2]) + r,
      );
    }
  let side = 1e9;
  const free = (k) =>
    (k === 'hsr'
      ? V.clearance_rail_top_to_bridge_soffit_hsr_m.min
      : k === 'monorail'
        ? 4.3
        : V.clearance_rail_top_to_bridge_soffit_commuter_m.min) + DECK.rail; // 4.3 without a contact wire: note of structure_gauge_height_commuter_m
  for (const l of L)
    for (let s = 0; s < l.L; s += 10) {
      const p = l.at(s),
        [lo, hi] = l.span2(s),
        n = l.norm(s);
      RT.query(p.x, p.z, p.x, p.z, ({ l: o, i, a, b }) => {
        if (o === l || o.id < l.id || (l.kind === 'tram' && o.kind === 'tram')) return;
        const dx = b[0] - a[0],
          dz = b[2] - a[2],
          u = ((p.x - a[0]) * dx + (p.z - a[2]) * dz) / (dx * dx + dz * dz || 1);
        if (u < 0 || u > 1) return;
        const q = K.toSeg(p.x, p.z, a, b),
          dy = p.y - q.y,
          [l2, h2] = o.span2(o.S[i - 1] + (o.S[i] - o.S[i - 1]) * u),
          left = (a[0] + dx * u - p.x) * n[0] + (a[2] + dz * u - p.z) * n[1] > 0,
          same = (dx * n[1] - dz * n[0]) * -1 > 0,
          gap = q.d - (left ? hi : -lo) - (left === same ? -l2 : h2),
          mt = (l.kind === 'metro') + (o.kind === 'metro'),
          wh = `${l.id} and ${o.id}`;
        if (mt) {
          const need =
            mt === 2
              ? V.tunnel_crossing_rail_level_difference_m.min
              : V.tunnel_single_track_outer_diameter_m.typical + 2;
          if (Math.abs(dy) < need && gap < V.tunnel_single_track_outer_diameter_m.min) {
            if (mt === 1 && (l.kind === 'metro' ? p.st : o.st[i - 1]) !== 'T') return;
            pl.add(`tunnels touch: ${wh}`, p.x, p.z, Math.abs(dy), need, need / Math.max(0.5, Math.abs(dy)));
          }
          return;
        }
        if (Math.abs(dy) < 4) {
          if (gap > 0) side = Math.min(side, gap);
          const need = V.track_spacing_commuter_m.min;
          if (gap < need) pl.add(`two lines in one place: ${wh}`, p.x, p.z, gap, need, 9 - gap);
        } else if (gap < 3) {
          const need = free(dy > 0 ? o.kind : l.kind);
          if (Math.abs(dy) < need)
            pl.add(`rail bridge too low: ${wh}`, p.x, p.z, Math.abs(dy), need, need / Math.abs(dy));
        }
      });
    }
  m.closestTracksOfTwoLines = K.r2(side);

  // ------------------------------------------------------------------------------------------ rail and roads: every edge of the finished network
  const RI = K.roadIndex(g, () => true),
    foot = (c) => c === R.PEDESTRIAN || c === R.STAIR,
    small = (c) => c === R.LANE || c === R.ALLEY || c === R.SERVICE,
    lc = [],
    perKm = {},
    angles = [];
  let under = 0,
    over = 0,
    G0 = 0;
  for (const l of L) {
    if (l.kind === 'metro') continue;
    const lcs = [];
    for (let i = 1; i < l.n; i++) {
      const a = l.pts[i - 1],
        b = l.pts[i],
        st = l.st[i - 1];
      if (st === 'G' && l.kind !== 'tram') G0 += (l.S[i] - l.S[i - 1]) / 1000;
      RI.query(
        Math.min(a[0], b[0]),
        Math.min(a[2], b[2]),
        Math.max(a[0], b[0]),
        Math.max(a[2], b[2]),
        ({ e, a: p, b: q, s: s1, l: el }) => {
          const r = segInt([a[0], a[2]], [b[0], b[2]], [p[0], p[2]], [q[0], q[2]]);
          if (!r) return;
          const y = a[1] + (b[1] - a[1]) * r.t,
            v = p[1] + (q[1] - p[1]) * r.u,
            dy = y - v,
            cls = ROAD_LIST[e.cls].key.toLowerCase(),
            lx = b[0] - a[0],
            lz = b[2] - a[2],
            ex = q[0] - p[0],
            ez = q[2] - p[2],
            sin = Math.abs(lx * ez - lz * ex) / ((hyp(lx, lz) || 1) * (hyp(ex, ez) || 1)),
            s = l.S[i - 1] + (l.S[i] - l.S[i - 1]) * r.t;
          if (l.kind === 'tram') {
            if (e.x?.tram || Math.abs(dy) < 1) return;
            const need = dy < 0 ? RV.clearance_over_tram_m.min + DECK.road : RV.clearance_road_m.min + DECK.tram;
            if (Math.abs(dy) < need)
              pl.add(
                `bridge over a tram too low: ${l.id} and ${cls}`,
                r.x,
                r.z,
                Math.abs(dy),
                need,
                need / Math.abs(dy),
              );
            return;
          }
          if (Math.abs(dy) < 2.5 && e.st !== 'T') {
            const ang = (Math.asin(Math.min(1, sin)) * 180) / Math.PI,
              w = `level crossing: ${l.id} and ${cls}`;
            lc.push(cls);
            angles.push(ang);
            lcs.push(s);
            if (Math.abs(dy) > 0.12)
              pl.add(`${w}, road not at rail height`, r.x, r.z, Math.abs(dy), 0.12, 4 + Math.abs(dy));
            if (st !== 'G') pl.add(`${w}, track is ${st}`, r.x, r.z, st, 'G', 5);
            if (ang < V.level_crossing_angle_deg.min - 0.5)
              pl.add(`${w}, angle`, r.x, r.z, ang, V.level_crossing_angle_deg.min, 45 / ang);
            if (e.cls <= R.TRUNK || l.kind === 'loop' || l.kind === 'hsr')
              pl.add(`${w}, not allowed there`, r.x, r.z, cls, 'grade separated', 8);
            if (!e.x?.lc?.length) pl.add(`${w}, without barriers`, r.x, r.z, 0, 'x.lc', 6);
            if (l.sta.some((t) => Math.abs(l.near(t.s - s)) < t.len / 2))
              pl.add(`${w}, inside a platform`, r.x, r.z, 0, 'outside', 6);
            const d = Math.min(s1 + el * r.u - (e.ta || 0), e.len - s1 - el * r.u - (e.tb || 0)) * sin,
              need = Math.max(...l.span2(s).map(Math.abs)) + V.structure_gauge_half_width_commuter_m.min;
            if (d < need) pl.add(`${w}, junction on the track`, r.x, r.z, d, need, 5 + need - d);
            return;
          }
          if (dy > 0) {
            under++;
            if (e.st === 'T') return;
            const need =
              (foot(e.cls) ? RV.clearance_footway_m : small(e.cls) ? RV.clearance_minor_road_m : RV.clearance_road_m)
                .min + DECK.rail;
            if (dy < need - 0.05)
              pl.add(`rail bridge too low over a road: ${l.id} and ${cls}`, r.x, r.z, dy, need, need / dy);
          } else {
            over++;
            if (st === 'T') {
              if (-dy < V.structure_gauge_height_commuter_m.min + 1.5)
                pl.add(
                  `road cuts into a tunnel: ${l.id} and ${cls}`,
                  r.x,
                  r.z,
                  -dy,
                  V.structure_gauge_height_commuter_m.min + 1.5,
                  3,
                );
              return;
            }
            const need = free(l.kind) - DECK.rail + (foot(e.cls) ? DECK.walkway : DECK.road);
            if (-dy < need - 0.05)
              pl.add(`road bridge too low over rail: ${l.id} and ${cls}`, r.x, r.z, -dy, need, need / -dy);
          }
        },
      );
    }
    if (lcs.length) {
      lcs.sort((a, b) => a - b);
      perKm[l.id] = lcs.length;
    }
  }
  const q = V.target_level_crossings_n;
  m.levelCrossings = lc.length;
  m.levelCrossingsPerSurfaceKm = K.r2(lc.length / Math.max(0.1, G0));
  m.levelCrossingAngleMedian = Math.round(K.median(angles));
  m.levelCrossingsByRoad = lc.reduce((o, k) => ((o[k] = (o[k] || 0) + 1), o), {});
  m.levelCrossingsByLine = perKm;
  m.roadsBelowRail = under;
  m.roadsAboveRail = over;
  if (lc.length < q.min || lc.length > q.max)
    rep.fail('level crossings: number (reference of low confidence)', null, lc.length, `${q.min} .. ${q.max}`, 1);
  const spac = V.level_crossing_spacing_on_surface_line_m;
  m.levelCrossingReferenceSpacing = `${spac.min} .. ${spac.max} in dense quarters`;
  // a street that ends in the track bed or runs along inside it
  {
    const TB = new SpatialGrid(60);
    for (const l of L) {
      if (l.kind === 'metro' || l.kind === 'tram') continue;
      for (let s = 0; s < l.L; s += 6) {
        const p = l.at(s);
        if (p.st === 'T') continue;
        const [lo, hi] = l.span2(s),
          n = l.norm(s);
        TB.insert(
          { l, s, x: p.x, y: p.y, z: p.z, lo: lo - 1.9, hi: hi + 1.9, n, dx: -n[1], dz: n[0] },
          p.x - 26,
          p.z - 26,
          p.x + 26,
          p.z + 26,
        );
      }
    }
    let km = 0;
    for (const e of g.edges) {
      if (e.st === 'T' || e.lvl < 0) continue;
      const half = e.w / 2,
        P0 = e.pts;
      let acc = 0;
      for (let i = 1; i < P0.length; i++) {
        const a = P0[i - 1],
          b = P0[i],
          d = hyp(b[0] - a[0], b[2] - a[2]) || 1e-6,
          nx = (b[2] - a[2]) / d,
          nz = -(b[0] - a[0]) / d,
          k = Math.max(1, Math.ceil(d / 4));
        km += d / 1000;
        for (let j = 0; j < k; j++) {
          const t = (j + 0.5) / k,
            x = a[0] + (b[0] - a[0]) * t,
            y = a[1] + (b[1] - a[1]) * t,
            z = a[2] + (b[2] - a[2]) * t;
          acc += d / k;
          for (const o of [half, -half, 0]) {
            const px = x + nx * o,
              pz = z + nz * o;
            TB.query(px, pz, px, pz, (c) => {
              const u = (px - c.x) * c.dx + (pz - c.z) * c.dz;
              if (Math.abs(u) > 3.2) return;
              const v = (px - c.x) * c.n[0] + (pz - c.z) * c.n[1];
              if (v < c.lo + 0.1 || v > c.hi - 0.1) return;
              const dy = c.y - y;
              if (
                dy > RV.clearance_footway_m.min + DECK.rail - 0.3 ||
                dy < -V.structure_gauge_height_commuter_m.min ||
                e.x?.lc?.length
              )
                return;
              pl.add(
                `road in the track bed: ${c.l.id} and ${ROAD_LIST[e.cls].key.toLowerCase()}`,
                px,
                pz,
                Math.min(v - c.lo, c.hi - v),
                0,
                3 + Math.min(v - c.lo, c.hi - v),
              );
              return true;
            });
          }
        }
      }
    }
    m.roadKmTested = Math.round(km);
  }

  // ------------------------------------------------------------------------------------------ land, water, landmarks, buildings
  let holes = [];
  try {
    holes = ctx.readJSON('extras_holes.json');
  } catch {
    /* none cut */
  }
  const HG = new SpatialGrid(100);
  for (const h of holes) {
    let x0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      z1 = -1e9;
    for (const [x, z] of h.poly) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    HG.insert(h, x0, z0, x1, z1);
  }
  const cutAt = (x, z) => HG.query(x, z, x, z, (h) => inPoly(h.poly, x, z)),
    pads = P.LANDMARKS.filter((p) => p.w > 0 && p.id !== 'rainbow_bridge' && p.id !== 'central_station'),
    seen = new Set();
  let hv = []; // rainbow_bridge carries a line on its lower deck, the station is built around the tracks
  for (const l of L) {
    if (l.kind === 'metro') continue;
    for (let s = 0; s < l.L; s += 6) {
      const p = l.at(s),
        n = l.norm(s),
        [lo, hi] = l.span2(s),
        w = water.at(p.x, p.z),
        h = p.y - H.at(p.x, p.z);
      if (p.st === 'T') {
        if (w && p.y > w.bed - V.tunnel_single_track_outer_diameter_m.typical * V.tunnel_cover_over_crown_ratio.min - 6)
          pl.add(`tunnel too high below water: ${l.id}`, p.x, p.z, w.bed - p.y, 9.4, 3);
        continue;
      }
      if (w && w.kind !== 4 && l.kind !== 'tram' && p.y - w.level < 1.5 + DECK.rail)
        pl.add(`track too low over water: ${l.id}`, p.x, p.z, p.y - w.level, 1.5 + DECK.rail, 4);
      if (l.kind !== 'tram') {
        if (p.st === 'V' && !w && l.kind !== 'funicular') hv.push(h);
        for (const o of [lo - 1.2, 0, hi + 1.2]) {
          const x = p.x + n[0] * o,
            z = p.z + n[1] * o,
            over2 = H.at(x, z) - p.y;
          if (over2 > -0.15 && over2 < 60 && !cutAt(x, z))
            pl.add(`terrain stands in the track: ${l.id} (${p.st})`, x, z, over2, -0.15, 2 + over2);
        }
      }
      for (const q2 of pads) {
        const c = Math.cos(q2.yaw || 0),
          sn = Math.sin(q2.yaw || 0),
          dx = p.x - q2.x,
          dz = p.z - q2.z,
          a = q2.w / 2 + hi + 1.9 - Math.abs(dx * c - dz * sn),
          b = q2.d / 2 + hi + 1.9 - Math.abs(dx * sn + dz * c);
        if (a > 0 && b > 0)
          pl.add(`line through a landmark: ${l.id} and ${q2.id}`, p.x, p.z, Math.min(a, b), 0, 5 + Math.min(a, b));
      }
      for (const o of l.off.length > 2 ? [lo, (lo + hi) / 2, hi] : [lo, hi]) {
        const x = p.x + n[0] * o,
          z = p.z + n[1] * o;
        B.near(
          x,
          z,
          V[l.kind === 'hsr' ? 'structure_gauge_half_width_hsr_m' : 'structure_gauge_half_width_commuter_m'].min,
          (i, d) => {
            const k = l.id + i;
            if (seen.has(k)) return;
            const b = B.get(i);
            if (p.y + 4.3 < b.y - b.drop || p.y - 1 > b.y + b.h) return;
            seen.add(k);
            pl.add(
              `lot in the clearance of the track: ${l.id} and ${b.id}`,
              x,
              z,
              d,
              V.structure_gauge_half_width_commuter_m.min,
              6 - d,
            );
          },
        );
      }
    }
  }
  m.viaductHeightMedian = K.r2(K.median(hv));
  const hq = V.viaduct_rail_height_above_ground_commuter_m;
  if (m.viaductHeightMedian < hq.min || m.viaductHeightMedian > hq.max)
    rep.fail('viaducts: median height', null, m.viaductHeightMedian, `${hq.min} .. ${hq.max}`, 1);
  // tram track lies in its street, at street height
  {
    const TI = K.roadIndex(g, (e) => e.x?.tram, 60);
    for (const l of L)
      if (l.kind === 'tram')
        for (let s = 6; s < l.L - 6; s += 6) {
          const p = l.at(s);
          let d = 1e9,
            dy = 0,
            hw = 0;
          TI.query(p.x - 25, p.z - 25, p.x + 25, p.z + 25, ({ e, a, b }) => {
            const q2 = K.toSeg(p.x, p.z, a, b);
            if (q2.d < d) {
              d = q2.d;
              dy = q2.y - p.y;
              hw = e.w / 2;
            }
          });
          if (d + 3.2 > hw + 0.3) {
            const n = g.nodes && nodeNear(g, p.x, p.z);
            if (!n) pl.add(`tram outside its street: ${l.id}`, p.x, p.z, d, hw - 3.2, 3 + Math.min(20, d));
          } else if (dy > 0.35 && dy < 1)
            m.tramLiftedToStreet =
              (m.tramLiftedToStreet || 0) +
              1; /* the track layer and the trams follow a street that lies higher, tramTrack in src/layers/rail-cross.js */
          else if (Math.abs(dy) > 0.35)
            pl.add(`tram not at street height: ${l.id}`, p.x, p.z, dy, 0.35, 2 + Math.abs(dy));
        }
  }
  // tile pieces cover every span once
  try {
    const pc = ctx.readJSON('extras_rail.json'),
      n = new Map();
    for (const q2 of pc) n.set(q2.line, (n.get(q2.line) || 0) + q2.p.length - (q2.pre ? 1 : 0) - (q2.post ? 1 : 0) - 1);
    for (const l of L)
      if (n.get(l.id) !== l.n - 1)
        rep.fail(`pieces: ${l.id} is not drawn completely`, [l.pts[0][0], l.pts[0][2]], n.get(l.id) || 0, l.n - 1, 7);
  } catch (e) {
    rep.fail('pieces: extras_rail.json missing', null, e.message, '', 9);
  }
  pl.flush();
  return rep.done();
}
/** A tram may leave the roadway of its edge inside the paved area of a junction. */
let NG = null,
  NGg = null;
function nodeNear(g, x, z) {
  if (NGg !== g) {
    NGg = g;
    NG = new SpatialGrid(60);
    for (const e of g.edges)
      if (e.x?.tram)
        for (const i of [e.a, e.b]) {
          const n = g.nodes[i];
          if (!n.tm) {
            n.tm = Math.max(...n.edges.map((k) => g.edges[k]).map((q) => (q.a === i ? q.ta : q.tb) || 0)) + 4;
            NG.insert(n, n.x - n.tm, n.z - n.tm, n.x + n.tm, n.z + n.tm);
          }
        }
  }
  return NG.query(x, z, x, z, (n) => hyp(n.x - x, n.z - z) < n.tm);
}
