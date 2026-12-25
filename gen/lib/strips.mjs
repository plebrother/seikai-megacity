// Land that railways and expressways take at or near ground level. Streets, blocks and lots stay out of these strips; streets cross ground track only at
// level crossings (gen/stages/40-streets.mjs makes them for minor streets, stage 22 for main roads).
import { ROADS as R } from '../../core/constants.js';
import { bbox, signedArea, SpatialGrid, segInt } from '../../core/geo.js';
import { kindOf, trackOffsets, stationOffsets, spread } from '../../src/layers/rail-geom.js';
/** A deck whose surface is closer than this to the ground leaves no room for a street or a building below. */
export const LOW = { rail: 7, way: 6.6 };
export const LABEL = { rail: -7, way: -8 };
const lineLen = (l) => {
  let s = 0;
  for (let i = 1; i < l.pts.length; i++) s += Math.hypot(l.pts[i][0] - l.pts[i - 1][0], l.pts[i][2] - l.pts[i - 1][2]);
  return s;
};
/** Half width of the railway land at arc position s of a line of rail.json: tracks, formation, fence, platforms. */
export function railHalf(l, s, L = lineLen(l)) {
  const k = kindOf(l.kind),
    o = trackOffsets(l.kind, l.tracks),
    h = o[0] + k.out + 0.5;
  let m = h;
  for (const q of l.stations || []) {
    let u = s - q.s;
    if (l.closed) u -= Math.round(u / L) * L;
    const f = spread(q, u);
    if (f > 0)
      m = Math.max(
        m,
        h +
          (Math.max(
            stationOffsets(l.kind, l.tracks, q)[0] + k.out + 0.5,
            Math.abs(u) < (q.len || 200) / 2 + 12 ? (q.width || 18) / 2 + 1.2 : 0,
          ) -
            h) *
            f,
        Math.abs(u) < (q.len || 200) / 2 + 12 ? (q.width || 18) / 2 + 1.2 : 0,
      );
  }
  return m;
}
/** Straight track behind the platforms of a terminus, same rule as annotate() in src/layers/rail-geom.js, at least 2.5 m of clearance: [{ p: [far end, end of the line], i: its span }]. */
function tails(l, L) {
  if (l.closed) return [];
  let t0 = 0,
    t1 = 0;
  for (const s of l.stations || [])
    if (s.name) {
      const need = Math.max(20, Math.min(440, s.len || 200)) / 2 + 16;
      t0 = Math.max(t0, need - s.s);
      t1 = Math.max(t1, need - L + s.s);
    }
  const n = l.pts.length - 1;
  return [
    [t0, l.pts[0], l.pts[1], 0],
    [t1, l.pts[n], l.pts[n - 1], n - 1],
  ].map(([t, a, b, i]) => {
    const k = (t + 2.5) / (Math.hypot(a[0] - b[0], a[2] - b[2]) || 1);
    return { p: [[a[0] + (a[0] - b[0]) * k, a[1], a[2] + (a[2] - b[2]) * k], a], i };
  });
}
/** Polygon around a run of points with a half width per point. */
function hull(p, h) {
  const L = [],
    Q = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[Math.max(0, i - 1)],
      b = p[i],
      c = p[Math.min(p.length - 1, i + 1)];
    let ux = b[0] - a[0],
      uz = b[2] - a[2],
      vx = c[0] - b[0],
      vz = c[2] - b[2],
      ul = Math.hypot(ux, uz),
      vl = Math.hypot(vx, vz);
    if (!ul) {
      ux = vx;
      uz = vz;
      ul = vl;
    }
    if (!vl) {
      vx = ux;
      vz = uz;
      vl = ul;
    }
    ux /= ul || 1;
    uz /= ul || 1;
    vx /= vl || 1;
    vz /= vl || 1;
    let x = ux + vx,
      z = uz + vz;
    const m = Math.hypot(x, z) || 1;
    x /= m;
    z /= m;
    const k = Math.min(1.6, 1 / Math.max(0.3, x * ux + z * uz)) * h[i];
    L.push([b[0] + z * k, b[2] - x * k]);
    Q.push([b[0] - z * k, b[2] + x * k]);
  }
  const o = [...L, ...Q.reverse()];
  return signedArea(o) < 0 ? o.reverse() : o;
}
/** Outline of a merge area, widened by d metres: [[x, z]...] counter clockwise. Needle points of the tapers are not drawn out. */
function widen(P, d) {
  let q = P.map((p) => [p[0], p[1]]);
  q = q.filter((p, i) => Math.hypot(p[0] - q[(i + 1) % q.length][0], p[1] - q[(i + 1) % q.length][1]) > 0.05);
  if (q.length < 3) return null;
  if (signedArea(q) < 0) q.reverse();
  const n = q.length;
  const o = q.map((p, i) => {
    const a = q[(i + n - 1) % n],
      b = q[(i + 1) % n],
      ul = Math.hypot(p[0] - a[0], p[1] - a[1]),
      vl = Math.hypot(b[0] - p[0], b[1] - p[1]),
      ux = (p[0] - a[0]) / ul,
      uz = (p[1] - a[1]) / ul,
      vx = (b[0] - p[0]) / vl,
      vz = (b[1] - p[1]) / vl;
    let x = uz + vz,
      z = -(ux + vx);
    const m = Math.hypot(x, z);
    if (m < 0.2) return [p[0] + (ux - vx) * d * 0.5, p[1] + (uz - vz) * d * 0.5];
    x /= m;
    z /= m;
    const k = Math.min(1.6, 1 / Math.max(0.3, x * uz - z * ux)) * d;
    return [p[0] + x * k, p[1] + z * k];
  });
  return signedArea(o) > 0 ? o : q;
}
const cutRuns = (n, ok, max = 6) => {
  const o = [];
  for (let i = 0; i < n;) {
    if (!ok(i)) {
      i++;
      continue;
    }
    let j = i + 1;
    while (j < n && j - i < max && ok(j)) j++;
    o.push([i, j]);
    i = j;
  }
  return o;
};
/** [{ pts, b, kind: 'rail', id: line, lab, axis: [[x, y, z]...], half, st, sp }] in pieces of up to 6 spans. rail: contents of rail.json, H: height field of the natural terrain.
 *  all = false: only land that streets cannot pass (track on the ground, in cuttings, on low decks); true: also the land below high decks, where nothing may be built. */
export function railStrips(rail, H, all = false) {
  const o = [];
  for (const l of rail.lines) {
    if (l.kind === 'metro' || l.kind === 'tram') continue;
    const n = l.pts.length - 1,
      L = lineLen(l),
      S = [0];
    for (let i = 1; i <= n; i++)
      S.push(S[i - 1] + Math.hypot(l.pts[i][0] - l.pts[i - 1][0], l.pts[i][2] - l.pts[i - 1][2]));
    const low = (i) => {
        const p = l.pts[i];
        return p[1] - Math.max(0, H.at(p[0], p[2])) < LOW.rail;
      },
      ok = (i) => {
        const c = l.st[i];
        return (
          (all && c !== 'T') ||
          c === 'G' ||
          c === 'U' ||
          ((c === 'V' || c === 'B') && l.kind !== 'monorail' && (low(i) || low(i + 1)))
        );
      };
    for (const [a, b] of cutRuns(n, ok)) {
      const p = l.pts.slice(a, b + 1),
        h = p.map((_, i) => railHalf(l, S[a + i], L)),
        pts = hull(p, h);
      o.push({
        pts,
        b: bbox(pts),
        kind: 'rail',
        id: l.id,
        lab: LABEL.rail,
        axis: p,
        half: Math.max(...h),
        st: l.st[a],
        sp: l.st.slice(a, b),
      }); /* sp: structure of every span, a piece may begin on the ground and end on a viaduct */
    }
    for (const { p, i } of tails(l, L))
      if (ok(i)) {
        const h = railHalf(l, i ? L : 0, L),
          pts = hull(p, [h, h]);
        o.push({ pts, b: bbox(pts), kind: 'rail', id: l.id, lab: LABEL.rail, axis: p, half: h, st: l.st[i] });
      }
  }
  return o;
}
/** The same for every road that is not part of the ground network: expressways, ramps, underpasses (lvl -1) and the approaches of overpasses (lvl 1). */
export function wayStrips(g, H, all = false) {
  const o = [];
  for (const e of g.edges) {
    if (e.dead || (e.lvl === 0 && e.cls >= R.TRUNK) || e.st === 'T') continue;
    const low = (i) => {
        const p = e.pts[i];
        return p[1] - Math.max(0, H.at(p[0], p[2])) < LOW.way;
      },
      h0 = e.w / 2 + (e.cls <= 1 && e.twin >= 0 ? 1.7 : 0.8); // the 1.4 m between the two carriageways belong to them
    for (const [a, b] of cutRuns(
      e.pts.length - 1,
      (i) => all || e.st === 'G' || e.st === 'U' || low(i) || low(i + 1),
    )) {
      const p = e.pts.slice(a, b + 1),
        pts = hull(
          p,
          p.map(() => h0 + Math.max(e.swL, e.swR)),
        );
      o.push({
        pts,
        b: bbox(pts),
        kind: 'way',
        id: 'w' + e.id,
        lab: LABEL.way,
        axis: p,
        half: h0 + Math.max(e.swL, e.swR),
        st: e.st,
      });
    }
  }
  for (const n of g.nodes)
    for (const P of n.ex?.gore || []) {
      const s = n.edges.map((i) => g.edges[i]?.st);
      if (s.every((c) => c === 'T')) continue;
      if (!all && !P.some((p) => p[2] - Math.max(0, H.at(p[0], p[1])) < LOW.way)) continue;
      const pts = widen(P, 0.8);
      if (pts)
        o.push({
          pts,
          b: bbox(pts),
          kind: 'way',
          id: 'm' + n.id,
          lab: LABEL.way,
          axis: [],
          half: 0,
          st: s.every((c) => c === 'G') ? 'G' : 'V',
        });
    } // merge and diverge areas between the carriageways
  return o;
}
/** Index of the ground track of all lines, for finding where a road crosses it. */
export function trackIndex(rail) {
  const G = new SpatialGrid(100);
  for (const l of rail.lines) {
    if (l.kind === 'metro' || l.kind === 'tram' || l.kind === 'monorail') continue;
    for (let i = 1; i < l.pts.length; i++)
      if (l.st[i - 1] === 'G') {
        const a = l.pts[i - 1],
          b = l.pts[i];
        G.insert(
          { l, i, a, b },
          Math.min(a[0], b[0]),
          Math.min(a[2], b[2]),
          Math.max(a[0], b[0]),
          Math.max(a[2], b[2]),
        );
      }
  }
  return G;
}
/** Level crossings on a plan line [[x, z]...]: [[s0, s1, rail height]...] where the roadway lies level with the rails. half: half width of the road with sidewalks. */
export function crossRanges(p, half, G) {
  const o = [];
  let s = 0;
  for (let k = 1; k < p.length; k++) {
    const a = p[k - 1],
      b = p[k],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
    G.query(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), (t) => {
      const r = segInt(a, b, [t.a[0], t.a[2]], [t.b[0], t.b[2]]);
      if (!r) return;
      const dx = t.b[0] - t.a[0],
        dz = t.b[2] - t.a[2],
        d = Math.hypot(dx, dz) || 1,
        sin = Math.max(0.35, Math.abs(((b[0] - a[0]) * dz - (b[1] - a[1]) * dx) / (l * d))),
        h = (trackOffsets(t.l.kind, t.l.tracks)[0] + 2.4 + half * Math.sqrt(1 - Math.min(1, sin * sin))) / sin;
      o.push([s + l * r.t - h, s + l * r.t + h, t.a[1] + (t.b[1] - t.a[1]) * r.u]);
    });
    s += l;
  }
  o.sort((x, y) => x[0] - y[0]);
  const m = [];
  for (const q of o) {
    const c = m[m.length - 1];
    if (c && q[0] < c[1] + 4) {
      c[1] = Math.max(c[1], q[1]);
      c[2] = (c[2] + q[2]) / 2;
    } else m.push(q);
  }
  return m;
}
