// Plan of the roads: smallest curve radius by class, kinks, changes of width without a taper, and the exact polygon test: no two pieces of road (carriageways, sidewalks, junctions) of the
// same level may lie on each other anywhere in the city. Reads net.skt and junctions.skt only, covers every edge.
//   Limits: docs/reference/roads.json. curve_radius_min_<v>kmh_m.min is the lowest value that is allowed in special cases, .typical the normal standard; v = design speed of the class.
//   Within 40 m of a junction a local street is driven at 20 km/h: there the radius of 20 km/h is enough (streets swing round to meet the other road at a good angle).
//   Special cases that are legitimate and counted apart: right-angled corners of local streets (a corner, not a curve), hairpins of mountain roads (hairpin_centreline_radius_m, low confidence).
import { ROADS as R, ROAD_LIST } from '../../core/constants.js';
import { readNet, readPack, Faults, median, r1 } from '../lib/roadnet.mjs';
import { surfaces, lyingOn, ribbon, isMain, onFoot } from '../lib/roadgeom.mjs';
export const title = 'Plan of the roads: radii, kinks, widths, no road lies on another one';
const DEG = 180 / Math.PI,
  KINK = 8,
  { hypot, abs, min, max, atan2 } = Math;

/** Bends of a line of points [x, z]: at every vertex the angle between the chords of w metres before and behind it. A circle of radius R gives w / R, a kink its own angle, and points that
 *  lie a few centimetres off the line give nothing. Returns [{ s, turn (rad), r: w / turn, x, z }] for all vertices. */
export function bendsOf(p, w) {
  const n = p.length,
    s = [0];
  for (let i = 1; i < n; i++) s.push(s[i - 1] + hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const L = s[n - 1],
    o = [];
  let ia = 1,
    ib = 1;
  const at = (d, i) => {
    const f = (d - s[i - 1]) / (s[i] - s[i - 1] || 1);
    return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f];
  };
  for (let i = 1; i < n - 1; i++) {
    const a = max(0, s[i] - w),
      b = min(L, s[i] + w);
    while (s[ia] < a) ia++;
    while (ib < n - 1 && s[ib] < b) ib++;
    const A = at(a, ia),
      B = at(b, ib),
      ux = p[i][0] - A[0],
      uz = p[i][1] - A[1],
      vx = B[0] - p[i][0],
      vz = B[1] - p[i][1],
      la = s[i] - a,
      lb = b - s[i];
    if (min(la, lb) < 0.3) continue;
    const t = abs(atan2(ux * vz - uz * vx, ux * vx + uz * vz));
    o.push({ s: s[i], turn: t, r: (la + lb) / 2 / max(t, 1e-6), x: p[i][0], z: p[i][1] });
  }
  return o;
}
/** Kinks of a line: angles of more than `lim` degrees that are not just the steps with which a curve is drawn. An arc drawn with n steps differs from the curve by a few centimetres; where the
 *  polyline runs more than `off` metres beside the arc that touches the middles of its two neighbouring pieces, the road really has a corner there. */
export function kinksOf(p, lim = KINK, off = 0.05) {
  const n = p.length,
    keep = new Uint8Array(n),
    st = [[0, n - 1]];
  keep[0] = keep[n - 1] = 1;
  while (st.length) {
    const [i, j] = st.pop(),
      dx = p[j][0] - p[i][0],
      dz = p[j][1] - p[i][1],
      l = hypot(dx, dz) || 1;
    let m = -1,
      w = 0.02;
    for (let k = i + 1; k < j; k++) {
      const d = abs((p[k][0] - p[i][0]) * dz - (p[k][1] - p[i][1]) * dx) / l;
      if (d > w) {
        w = d;
        m = k;
      }
    }
    if (m > 0) {
      keep[m] = 1;
      st.push([i, m], [m, j]);
    }
  }
  const q = [],
    S = [0];
  let s = 0;
  for (let i = 0; i < n; i++) {
    if (i) s += hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    if (keep[i]) {
      S[q.length] = s;
      q.push(p[i]);
    }
  }
  const o = [];
  for (let i = 1; i < q.length - 1; i++) {
    const ux = q[i][0] - q[i - 1][0],
      uz = q[i][1] - q[i - 1][1],
      vx = q[i + 1][0] - q[i][0],
      vz = q[i + 1][1] - q[i][1],
      t = abs(atan2(ux * vz - uz * vx, ux * vx + uz * vz)),
      l = min(hypot(ux, uz), hypot(vx, vz), 20) / 2;
    if (t * DEG > lim && l * Math.tan(min(t, 3) / 4) > off)
      o.push({ s: S[i], turn: t, r: l / t, x: q[i][0], z: q[i][1] });
  }
  return o;
}
/** The worst place of every group of neighbouring bends (closer than gap metres). */
const peaks = (l, gap) => {
  const o = [];
  for (const b of l) {
    const q = o[o.length - 1];
    if (q && b.s - q.end < gap) {
      q.end = b.s;
      if (b.r < q.b.r) q.b = b;
    } else o.push({ b, end: b.s });
  }
  return o.map((q) => q.b);
};
/** Change of heading between s - w and s + w. */
function turnWithin(p, at, w) {
  let s = 0,
    t = 0;
  for (let i = 1; i < p.length - 1; i++) {
    s += hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    if (abs(s - at) > w) continue;
    const a = p[i - 1],
      b = p[i],
      c = p[i + 1],
      ux = b[0] - a[0],
      uz = b[1] - a[1],
      vx = c[0] - b[0],
      vz = c[1] - b[1];
    t += atan2(ux * vz - uz * vx, ux * vx + uz * vz);
  }
  return abs(t);
}
/** plant({ g, J }): changes the data in memory before the test (verify/roads-selftest.mjs shows with it that the check finds faults). */
export async function check({ build, ref, plant }) {
  const F = new Faults(),
    ro = ref('roads').values,
    g = readNet(build),
    J = readPack(build, 'junctions.skt').arrays,
    E = g.edges,
    N = g.nodes,
    poly = (n) => J.off[n.id + 1] > J.off[n.id],
    key = (e) => ROAD_LIST[e.cls].key;
  plant?.({ g, J });
  const radius = (e) => {
    const v = ROAD_LIST[e.cls].v;
    if (e.cls === R.EXPRESSWAY)
      return { ...ro.expressway_radius_inner_city_m, typical: ro.curve_radius_min_60kmh_m.typical };
    if (e.cls === R.RAMP) return ro.ramp_radius_min_m;
    if (e.x?.foot) return ro.curve_radius_min_20kmh_m;
    /* foot of a ramp: the car has nearly stopped */ if (e.cls === R.MOUNTAIN)
      return { ...ro.curve_radius_min_30kmh_m, min: ro.curve_radius_min_20kmh_m.min };
    return v < 20 ? null : ro[`curve_radius_min_${v}kmh_m`];
  };
  const local = (e) => e.cls >= R.STREET && e.cls !== R.MOUNTAIN && e.cls !== R.INDUSTRIAL,
    hair = ro.hairpin_centreline_radius_m.min,
    km = {},
    tight = {},
    small = {},
    kinks = {};
  let corners = 0,
    hairpins = 0,
    feet = 0,
    approach = 0;

  // ---- curves and kinks inside the edges
  for (const e of E) {
    const p = ribbon(g, e, poly);
    if (!p) continue;
    const k = key(e),
      lim = radius(e),
      foot = onFoot(e.cls),
      what = `${k} ${g.names[e.name] || ''}`;
    let L = 0;
    for (let i = 1; i < p.length; i++) L += hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    km[k] = (km[k] || 0) + L / 1000;
    if (p.length < 3) continue;
    const sharp = peaks(kinksOf(p), 2);
    for (const b of sharp) {
      if (foot) {
        feet++;
        continue;
      }
      if (local(e) && b.turn * DEG > 45) {
        corners++;
        continue;
      }
      kinks[k] = (kinks[k] || 0) + 1;
      F.add('kink', b.x, b.z, r1(b.turn * DEG), KINK, b.turn * (isMain(e) ? 4 : 1), what);
    }
    if (foot || !lim) continue;
    const w = local(e) ? 5 : 12,
      C = bendsOf(p, w),
      hot = C.filter((b) => b.r < lim.min * 0.95);
    for (const b of C) if (b.r < lim.typical) small[k] = (small[k] || 0) + 0.012;
    for (const b of peaks(hot, w * 2)) {
      if (sharp.some((q) => abs(q.s - b.s) < w)) continue;
      const slow = local(e) && ((b.s < 40 && poly(N[e.a])) || (L - b.s < 40 && poly(N[e.b])));
      if (slow && b.r >= ro.curve_radius_min_20kmh_m.min * 0.95) {
        approach++;
        continue;
      }
      if (local(e) && turnWithin(p, b.s, 9) * DEG > 45) {
        corners++;
        continue;
      }
      if (e.cls === R.MOUNTAIN && b.r < 25) {
        hairpins++;
        if (b.r < hair * 0.95) F.add('hairpin too tight', b.x, b.z, r1(b.r), hair, 1 + hair / b.r);
        continue;
      }
      tight[k] = (tight[k] || 0) + 1;
      F.add('curve too tight', b.x, b.z, r1(b.r), lim.min, (lim.min / b.r) * (isMain(e) ? 2 : 1), what);
    }
  }
  // ---- joints of two edges: kinks where nothing is drawn between them, bends, widths
  let bends = 0,
    jumps = 0,
    tapers = [];
  for (const n of N) {
    if (n.edges.length !== 2 || n.kind === 3 || n.kind === 4) continue;
    const [e, f] = n.edges.map((i) => E[i]);
    if (e === f) continue;
    const d = [e, f].map((q) => {
        const st = q.a === n.id,
          p = q.pts,
          a = st ? p[0] : p[p.length - 1],
          b = st ? p[1] : p[p.length - 2],
          l = hypot(b[0] - a[0], b[2] - a[2]) || 1;
        return [(b[0] - a[0]) / l, (b[2] - a[2]) / l, st ? q.ta : q.tb];
      }),
      turn = Math.PI - Math.acos(max(-1, min(1, d[0][0] * d[1][0] + d[0][1] * d[1][1]))),
      what = `${key(e)} ${key(f)}`,
      dw = abs(e.w - f.w),
      lim = radius(e) && radius(f) ? (radius(e).min < radius(f).min ? radius(e) : radius(f)) : null;
    if (onFoot(e.cls) || onFoot(f.cls)) continue;
    if (!poly(n)) {
      if (turn * DEG > KINK && !(local(e) && local(f) && turn * DEG > 45)) {
        kinks[key(e)] = (kinks[key(e)] || 0) + 1;
        F.add('kink', n.x, n.z, r1(turn * DEG), KINK, turn * 3, what + ' at a joint');
      }
      const taper = Math.max(0, ...(n.ex?.gore || []).flat().map((p) => Math.hypot(p[0] - n.x, p[1] - n.z)));
      if (dw > 0.06 && !(e.cls <= R.RAMP && f.cls <= R.RAMP && taper >= 60)) {
        /* a drawn taper of the expressways (node.ex.gore) takes the step */ jumps++;
        F.add('width jumps', n.x, n.z, r1(dw, 2), 0, dw, what);
      }
      continue;
    }
    const t = d[0][2] + d[1][2];
    if (dw > 0.06) tapers.push(t / (dw / 2));
    const r = min(d[0][2], d[1][2]) / Math.tan(max(turn, 1e-4) / 2);
    if (turn * DEG < 4) continue;
    if (local(e) && local(f) && turn * DEG > 45) {
      corners++;
      continue;
    }
    bends++;
    if (lim && !(e.cls === R.MOUNTAIN && turn * DEG > 100) && r < lim.min * 0.97 && turn * DEG > KINK) {
      tight[key(e)] = (tight[key(e)] || 0) + 1;
      F.add('bend too tight', n.x, n.z, r1(r), lim.min, (lim.min / r) * (isMain(e) ? 2 : 1), what);
    }
  }
  // ---- exact polygons
  const { shared, fold } = surfaces(g, J),
    laps = await lyingOn(shared, 6),
    name = ([e, n]) =>
      e >= 0
        ? `${key(E[e])}${isMain(E[e]) ? '' : ' (minor)'} ${E[e].st}`
        : `junction ${N[n].edges.map((i) => key(E[i])).join('+')}`;
  for (const q of laps)
    F.add(
      q.black > 0.05 ? 'carriageways lie on each other' : 'sidewalk lies on another road',
      q.x,
      q.z,
      r1(q.area, 2),
      0,
      q.area + q.black * 10,
      `${name(q.a)} x ${name(q.b)}`,
    );
  let folds = 0;
  for (const f of fold) {
    folds++;
    F.add(
      'inner side of a bend folds over',
      f.x,
      f.z,
      r1(f.by, 2),
      0,
      f.by * (f.k ? 0.3 : 1),
      `${key(f.e)}${f.k ? ' sidewalk' : ''}`,
    );
  }
  const total = Object.values(km).reduce((a, b) => a + b, 0),
    S = {
      ribbon_km: r1(total, 0),
      kinks,
      kinks_of_footways: feet,
      corners_local: corners,
      curves_before_junctions: approach,
      hairpins,
      bends_main: bends,
      tighter_than_minimum: tight,
      below_normal_standard_pct: Object.fromEntries(Object.entries(small).map(([k, v]) => [k, r1((100 * v) / km[k])])),
      width_jumps: jumps,
      tapers: tapers.length,
      taper_ratio_median: r1(median(tapers) || 0),
      overlapping_pairs: laps.length,
      overlap_m2: r1(laps.reduce((s, q) => s + q.area, 0)),
      carriageway_pairs: laps.filter((q) => q.black > 0.05).length,
      carriageway_m2: r1(laps.reduce((s, q) => s + q.black, 0)),
      folds,
    };
  return { pass: !F.l.length, metrics: { ...S, faults: F.n }, failures: F.list(plant ? 1e9 : 200) };
}
