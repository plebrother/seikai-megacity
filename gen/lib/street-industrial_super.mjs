// Shared tools of the street patterns industrial_super and port_yard: coast roads, belts, sites, and the arrangement of works as rows of lots around an avenue behind the gate.
import { ROADS as R, BFLAG } from '../../core/constants.js';
import {
  polyLen,
  area,
  inPoly,
  closestOnLine,
  offsetLine,
  insetParts,
  resample,
  cutPoly,
  roadHalf,
  chords,
  longAxis,
  pointAt,
  cut2,
} from './street-kit.mjs';
import { centroid } from '../../core/geo.js';
export { R, polyLen, area, inPoly, closestOnLine, offsetLine, centroid, resample, cutPoly, roadHalf, longAxis };

const HOME = new Set([
    'RES_LOW',
    'RES_MID',
    'RES_HIGH',
    'MIXED',
    'COMMERCIAL',
    'SUBURB',
    'OLDTOWN',
    'POOR',
    'DANCHI',
    'HERITAGE',
    'CIVIC',
  ]),
  WORK = new Set(['industrial_super', 'port_yard', 'none', 'airport']);
export const round = (p) => p.map((q) => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]);
/** Fewer points: everything within e metres of the straight line goes. */
export function simple(p, e = 4) {
  if (p.length < 3) return p.slice();
  const a = p[0],
    b = p[p.length - 1],
    l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let m = 0,
    k = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const d =
      l > 1
        ? Math.abs((p[i][0] - a[0]) * (b[1] - a[1]) - (p[i][1] - a[1]) * (b[0] - a[0])) / l
        : Math.hypot(p[i][0] - a[0], p[i][1] - a[1]);
    if (d > m) {
      m = d;
      k = i;
    }
  }
  return m < e ? [a, b] : [...simple(p.slice(0, k + 1), e).slice(0, -1), ...simple(p.slice(k), e)];
}
/** Direction most of the outline follows (modulo 90 degrees), nearest to the axis of the district. only(side) selects sides. */
export function axis(sb, only = (s) => s.t === 'road') {
  let c = 0,
    s = 0;
  for (const q of sb.sides)
    if (only(q))
      for (let i = 1; i < q.pts.length; i++) {
        const dx = q.pts[i][0] - q.pts[i - 1][0],
          dz = q.pts[i][1] - q.pts[i - 1][1],
          l = Math.hypot(dx, dz),
          a = Math.atan2(dz, dx) * 4;
        c += Math.cos(a) * l;
        s += Math.sin(a) * l;
      }
  if (Math.hypot(c, s) < 60) return sb.ang;
  const a = Math.atan2(s, c) / 4;
  return a + Math.round((sb.ang - a) / (Math.PI / 2)) * (Math.PI / 2);
}
/** Direction of the longest straight piece of the shore, or null. */
export function shoreAxis(sb) {
  let b = null,
    L = 160;
  for (const s of sb.sides)
    if (s.t === 'water') {
      const p = simple(s.pts, 9);
      for (let i = 1; i < p.length; i++) {
        const dx = p[i][0] - p[i - 1][0],
          dz = p[i][1] - p[i - 1][1],
          l = Math.hypot(dx, dz);
        if (l > L) {
          L = l;
          b = Math.atan2(dz, dx);
        }
      }
    }
  return b;
}
/** Is the shore of this side the sea (quays) or a river? */
export const sea = (s) => /^(sea|port|air|isl)/.test(String(s.id ?? 'sea'));

/** Leads both ends of a line to a place where a main road may have a junction (not at a bridge head, not at a corner). */
export function ends(sb, line, reach = 190) {
  let p = line;
  for (let k = 0; k < 2; k++) {
    const a = p[0];
    let b = null;
    if (!sb.sides.some((s) => s.t === 'land' && closestOnLine(s.pts, a[0], a[1]).d < 2)) {
      for (const s of [...sb.sides, ...sb.inner]) {
        if (s.t !== 'road' || !s.open) continue;
        const L = polyLen(s.pts),
          lo = (s.c0 ?? 20) + 3,
          hi = L - (s.c1 ?? 20) - 3;
        if (hi < lo) continue;
        const c = closestOnLine(s.pts, a[0], a[1]);
        if (c.d > reach) continue;
        const q = pointAt(s.pts, Math.max(lo, Math.min(hi, c.s))),
          d = Math.hypot(q.x - a[0], q.z - a[1]);
        if (!b || d < b.d) b = { d, q };
      }
      if (!b && reach > 100) {
        const w = along(sb, a);
        if (w) {
          p = [...w, ...p];
          p = p.slice().reverse();
          continue;
        }
      }
    }
    if (b && b.d > 2.5 && b.d < reach) {
      const r = resample(p, 12),
        keep = r.filter(
          (v, i) =>
            i > r.length * 0.6 ||
            (Math.hypot(v[0] - b.q.x, v[1] - b.q.z) > Math.max(24, b.d * 0.7) &&
              Math.hypot(v[0] - a[0], v[1] - a[1]) > (reach > 100 ? b.d * 0.45 : -1)),
        );
      p = [[b.q.x, b.q.z], ...simple(keep.length > 1 ? keep : r.slice(-2), 2.5)];
    }
    p = square(sb, p).slice().reverse();
  }
  return p;
}
/** Start of a line on a main road that it would meet at a flat angle: the last 34 m turn and meet the road squarely. */
function square(sb, p) {
  let r = null;
  for (const s of [...sb.sides, ...sb.inner]) {
    if (s.t !== 'road' || !s.open) continue;
    const c = closestOnLine(s.pts, p[0][0], p[0][1]);
    if (c.d < 3 && (!r || c.d < r.d)) r = { s, d: c.d };
  }
  if (!r) return p;
  const q = resample(p, 6),
    L = polyLen(r.s.pts),
    g = Math.min(q.length - 1, 4),
    far = closestOnLine(r.s.pts, q[g][0], q[g][1]).d;
  if (far > g * 6 * 0.8) return p;
  for (let i = 2; i < q.length - 2 && i < 40; i++) {
    const c = closestOnLine(r.s.pts, q[i][0], q[i][1]);
    if (c.d < 34) continue;
    if (c.s < (r.s.c0 ?? 20) + 3 || c.s > L - (r.s.c1 ?? 20) - 3) return p;
    const f = pointAt(r.s.pts, c.s);
    return [[f.x, f.z], ...simple(q.slice(i), 2)];
  }
  return p;
}
/** Way from a point beside a bridge approach (a main road without junctions) along that road to the first place where it may have a junction. */
function along(sb, a) {
  const P = sb.poly,
    n = P.length,
    O = sb.sides.filter((s) => s.t === 'road' && s.open).map((s) => ({ s, L: polyLen(s.pts) })),
    W = sb.sides.filter((s) => s.t === 'water');
  let i0 = -1,
    d = 60;
  for (let i = 0; i < n; i++) {
    const e = Math.hypot(P[i][0] - a[0], P[i][1] - a[1]);
    if (e < d) {
      d = e;
      i0 = i;
    }
  }
  if (i0 < 0) return null;
  let best = null;
  for (const k of [1, -1]) {
    const w = [];
    let L = 0;
    for (let j = 0; j < n && L < 700; j++) {
      const q = P[(i0 + k * j + n * 2) % n];
      if (j) {
        const o = w[w.length - 1];
        if (W.some((s) => closestOnLine(s.pts, (o[0] + q[0]) / 2, (o[1] + q[1]) / 2).d < 0.5)) break;
        L += Math.hypot(q[0] - o[0], q[1] - o[1]);
      }
      w.push(q);
      const g = O.find(({ s, L: T }) => {
        const c = closestOnLine(s.pts, q[0], q[1]);
        return c.d < 0.5 && c.s > (s.c0 ?? 20) + 3 && c.s < T - (s.c1 ?? 20) - 3;
      });
      if (g) {
        if (!best || L < best.L) best = { L, w };
        break;
      }
    }
  }
  if (!best || best.w.length < 2 || best.L < 30) return null;
  const m = simple(inset(sb, resample(best.w, 12), 20), 3);
  m[m.length - 1] = best.w[best.w.length - 1];
  return m.length > 2 || best.L > 40 ? m.reverse() : null;
}

/** Roads along the water: off(side) = distance of the road centre from the shore. Returns { lines: [points], inner: [polygons behind those roads] }. */
export function coast(sb, off, minArea = 6000) {
  const W = sb.sides.filter((s) => s.t === 'water'),
    n = sb.poly.length,
    D = new Float64Array(n);
  if (!W.length) return { lines: [], inner: [sb.poly] };
  let any = false;
  for (let i = 0; i < n; i++) {
    const a = sb.poly[i],
      b = sb.poly[(i + 1) % n],
      x = (a[0] + b[0]) / 2,
      z = (a[1] + b[1]) / 2;
    for (const s of W)
      if (closestOnLine(s.pts, x, z).d < 0.05) {
        D[i] = off(s);
        any = true;
        break;
      }
  }
  if (!any) return { lines: [], inner: [sb.poly] };
  let P = [];
  try {
    P = insetParts(sb.poly, (i) => D[i], minArea);
  } catch {
    P = [];
  }
  if (!P.length) return { lines: [], inner: [sb.poly] };
  const lines = [];
  for (const { poly, src } of P) {
    const m = poly.length,
      on = (i) => D[src[(i + m) % m]] > 0;
    let k0 = 0;
    while (k0 < m && on(k0)) k0++;
    if (k0 === m) {
      lines.push([...poly, poly[0]]);
      continue;
    }
    let cur = null;
    for (let k = 1; k <= m; k++) {
      const i = (k0 + k) % m;
      if (on(i) && k < m) {
        if (!cur) cur = [poly[i]];
        cur.push(poly[(i + 1) % m]);
      } else if (cur) {
        if (polyLen(cur) > 45) lines.push(simple(cur, 3));
        cur = null;
      }
    }
  }
  // the outline of the inset polygon closes with a cap towards the shore: cut it off and lead the road straight on to the main road or the border
  const far = (l) => {
    const dd = Math.max(...W.map(off)),
      ok = (q) => !W.some((s) => closestOnLine(s.pts, q[0], q[1]).d < Math.min(off(s), dd) - 1);
    let r = resample(l, 8);
    while (r.length > 2 && !ok(r[0])) r.shift();
    while (r.length > 2 && !ok(r[r.length - 1])) r.pop();
    if (r.length < 4) return null;
    r = simple(r, 3);
    for (let k = 0; k < 2; k++) {
      const a = r[r.length - 1],
        b = r[r.length - 2],
        n = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1,
        d = [(a[0] - b[0]) / n, (a[1] - b[1]) / n],
        near = sb.sides.some((s) => s.t !== 'water' && closestOnLine(s.pts, a[0], a[1]).d < 2);
      if (!near)
        for (let t = 4; t <= 150; t += 4)
          if (!sb.inside(a[0] + d[0] * t, a[1] + d[1] * t)) {
            r = [...r, [a[0] + d[0] * (t + 1), a[1] + d[1] * (t + 1)]];
            break;
          }
      r = r.reverse();
    }
    return r;
  };
  return {
    lines: lines
      .map(far)
      .filter(Boolean)
      .map((l) => ends(sb, l)),
    inner: P.map((q) => q.poly),
  };
}

/** Distance of a street from the border it runs along: the kernel takes streets less than 9 m from the outline for doubles of it. */
const RIM = 10;
/** Line d metres inside the superblock along a piece of its outline (rings of holes run the other way round). */
const inset = (sb, p, d) => {
  const A = offsetLine(p, -d),
    B = offsetLine(p, d),
    n = (l) => {
      const r = resample(l, 20);
      return r.reduce((s, q) => s + (sb.inside(q[0], q[1]) ? 1 : 0), 0) / r.length;
    };
  return n(A) >= n(B) ? A : B;
};
/** The two long sides of a strip (a closed outline), without its tips where ramps come down. */
function halves(p) {
  if (p.length < 5 || Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) > 60) return [p];
  const q = p.slice(0, -1),
    n = q.length;
  let b = [0, 1],
    d = 0;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const l = Math.hypot(q[i][0] - q[j][0], q[i][1] - q[j][1]);
      if (l > d) {
        d = l;
        b = [i, j];
      }
    }
  return [q.slice(b[0], b[1] + 1), [...q.slice(b[1]), ...q.slice(0, b[0] + 1)]]
    .filter((r) => polyLen(r) > 130)
    .map((r) => cut2(r, 28, polyLen(r) - 28));
}
/** Streets along borders of land, parks, landmark pads and canals. belt: width of a green strip towards housing and fields, 0 = none. */
export function rims(sb, { belt = 0, canal = { cls: R.STREET, sw: 1.5 } } = {}) {
  const lines = [],
    areas = [],
    wet = sb.sides.filter((q) => q.t === 'water').map((q) => q.pts),
    road = [...sb.sides, ...sb.inner].filter((q) => q.t === 'road').map((q) => simple(q.pts, 0.5));
  const put = (l, p, d, w = 0) => {
    let run = [];
    const end = () => {
      if (polyLen(run) > 45) lines.push({ ...l, pts: ends(sb, simple(run, 1), 60) });
      run = [];
    };
    for (const q of resample(inset(sb, p, d), 10))
      if (
        sb.inside(q[0], q[1]) &&
        !road.some((k) => closestOnLine(k, q[0], q[1]).d < 24) &&
        !(w && wet.some((k) => closestOnLine(k, q[0], q[1]).d < w))
      )
        run.push(q);
      else end();
    end();
  }; // a main road along the border already does the same service
  for (const s of sb.sides) {
    const L = polyLen(s.pts);
    if (L < 50) continue;
    const p = () => simple(resample(s.pts, 14), 2.5);
    if (s.t === 'land' && s.edge) {
      const hw = roadHalf(R.STREET);
      put({ cls: R.STREET, pr: 40, x: { tree: 'camphor' } }, p(), RIM);
      if (belt && L > 130 && !WORK.has(s.id)) {
        const q = inset(sb, p(), RIM + hw + 2 + belt);
        lines.push({ cls: R.PEDESTRIAN, w: 4, sw: 0, pts: q, pr: 35, x: { kind: 'greenway' } });
        areas.push({ type: 'belt', d: belt, pts: round(simple(inset(sb, p(), RIM + hw + belt / 2), 4)) });
      }
    } else if (s.t === 'landmark') put({ cls: R.INDUSTRIAL, pr: 42 }, p(), roadHalf(R.INDUSTRIAL) + 3, 34);
    else if (s.t === 'yard' && L > 120) put({ cls: R.INDUSTRIAL, pr: 38 }, p(), roadHalf(R.INDUSTRIAL) + 3);
    // the side road of an expressway or railway: closes the blocks along the strip
    else if ((s.t === 'way' && L > 170) || (s.t === 'rail' && L > 200)) {
      let H = halves(p());
      if (H.length > 1 && !(s.t === 'way' && sb.area > 4e5) && !sb.sides.some((q) => q.t === 'yard'))
        H = [sb.rng.pick(H)];
      for (const h of H) put({ cls: R.STREET, w: 6.5, sw: 1.5, pr: 24 }, h, RIM);
    } else if (s.t === 'park') put({ cls: R.STREET, pr: 40 }, p(), RIM);
  }
  for (const c of sb.canals)
    for (const k of [1, -1]) {
      let run = [];
      const end = () => {
        if (polyLen(run) > 60) lines.push({ ...canal, pts: run, pr: 45 });
        run = [];
      };
      for (const q of offsetLine(c.pts, k * (c.half + roadHalf(canal.cls) + 0.6)))
        if (sb.inside(q[0], q[1])) run.push(q);
        else end();
      end();
    }
  return { lines, areas };
}
/** Lorry roads on rolling land: no stairs, and a class with a higher limit where the land rises faster than an industrial road may. */
export function graded(sb, lines) {
  for (const l of lines) {
    l.stairs = false;
    if (l.cls !== R.INDUSTRIAL && l.cls !== R.STREET) continue;
    const p = resample(l.pts, 12);
    let m = 0;
    for (let i = 2; i < p.length; i++)
      m = Math.max(m, Math.abs(sb.hs(p[i][0], p[i][1]) - sb.hs(p[i - 2][0], p[i - 2][1])) / 24);
    if (m > (l.cls === R.INDUSTRIAL ? 0.055 : 0.12)) {
      l.w ??= l.cls === R.INDUSTRIAL ? 10 : 6;
      l.sw ??= 2;
      l.cls = R.COLLECTOR;
    }
  }
  return lines;
}
/** The land between the canals: streets do not cross them, the main roads have the bridges. */
export function banks(sb, polys) {
  let P = polys;
  for (const c of sb.canals) {
    if (polyLen(c.pts) < 80) continue;
    P = P.flatMap((p) => {
      if (!c.pts.some((q) => inPoly(p, q[0], q[1]))) return [p];
      try {
        const r = cutPoly(p, c.pts).parts.filter((q) => area(q) > 3000);
        return r.length ? r : [p];
      } catch {
        return [p];
      }
    });
  }
  return P;
}

/** What lies around a place: shares 0..1 of housing and sea within r metres, and closeness to an expressway. */
export function around(sb, x, z, r = 330) {
  let home = 0,
    shore = 0,
    n = 0;
  for (const f of [0.55, 1])
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.2832,
        px = x + Math.cos(a) * r * f,
        pz = z + Math.sin(a) * r * f;
      if (Math.abs(px) > 23900 || Math.abs(pz) > 23900) continue;
      n++;
      if (sb.water(px, pz)) shore++;
      else if (HOME.has(sb.zoneAt(px, pz))) home++;
    }
  let way = 1e9;
  for (const s of sb.sides) if (s.t === 'way') way = Math.min(way, closestOnLine(s.pts, x, z).d);
  return { home: home / (n || 1), shore: shore / (n || 1), way: way < 380 ? 1 : 0 };
}
/** Chord through the middle of the longest side of a polygon, straight inwards: { a, dir, L }. */
export function deep(poly, t = 0.5) {
  let k = -1,
    L = 0;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(poly[(i + 1) % n][0] - poly[i][0], poly[(i + 1) % n][1] - poly[i][1]);
    if (l > L) {
      L = l;
      k = i;
    }
  }
  const a = poly[k],
    b = poly[(k + 1) % n],
    x = a[0] + (b[0] - a[0]) * t,
    z = a[1] + (b[1] - a[1]) * t,
    dx = -(b[1] - a[1]) / L,
    dz = (b[0] - a[0]) / L,
    c = chords(poly, x + dx * 0.5, z + dz * 0.5, dx, dz).find((q) => q.t0 < 0.1 && q.t1 > 0);
  return c ? { a: [x - dx, z - dz], dir: [dx, dz], L: c.t1, W: L } : null;
}

/** Streets end 15 m before the strip of a ramp when they would run into it; those that pass it stay whole. Also cuts the bits of the cross streets that would run on between a street along the border and the border itself: the kernel contracts them and pulls the street into the border. */
export function trim(sb, rim, l) {
  const W = (rim._w ??= rim.map((r) => ({
      r: r.pts,
      b: sb.sides
        .filter((s) => s.t !== 'road' && s.t !== 'water')
        .map((s) => simple(s.pts, 0.5))
        .filter((s) => r.pts.some((q) => closestOnLine(s, q[0], q[1]).d < 13)),
    }))),
    ways = (sb._ways ??= sb.sides.filter((k) => k.t === 'way').map((k) => simple(k.pts, 0.5))),
    at = (q) =>
      ways.some((k) => closestOnLine(k, q[0], q[1]).d < 15) && !W.some((w) => closestOnLine(w.r, q[0], q[1]).d < 13),
    bad = (q) =>
      W.some((w) => closestOnLine(w.r, q[0], q[1]).d < 13 && w.b.some((s) => closestOnLine(s, q[0], q[1]).d < 8.6));
  if (!W.length && !ways.length) return [l];
  const p = resample(l.pts, 5),
    out = [];
  let run = [];
  const end = () => {
    if (run.length > 4) out.push({ ...l, pts: l.pts.length === 2 ? [run[0], run[run.length - 1]] : run });
    run = [];
  };
  let any = false;
  const F = p.map((q) => bad(q));
  for (let i = 0; i < p.length; i++) {
    if (F[i] || !at(p[i])) continue;
    let e = i,
      hit = false;
    while (e < p.length && at(p[e])) {
      hit ||= !sb.inside(p[e][0], p[e][1]);
      e++;
    }
    if (hit) for (let k = i; k < e; k++) F[k] = true;
    i = e;
  }
  p.forEach((q, i) => {
    if (F[i]) {
      any = true;
      end();
    } else run.push(q);
  });
  if (!any) return [l];
  end();
  return out;
}
/** Is there room for streets at all, or only for one row of lots along the main road? */
export const thin = (sb) => {
  let L = 0;
  for (const s of sb.sides) L += polyLen(s.pts);
  return (2 * sb.area) / (L || 1) < 36;
};
/** First cut of the land into sites; sites that stay above `max` are cut again (blocks above 40 ha would count as open land in stage 55). */
export function sites(sb, kit, poly, tu, tv, o, max = 23e4) {
  const lines = [],
    out = [];
  let Q = [[poly, tu, tv]];
  for (let r = 0; r < 6 && Q.length; r++) {
    const N = [];
    for (const [p, a, b] of Q) {
      const k = kit.subdivide(sb, { regular: 1, bend: 0, ...o, tu: a, tv: b }, p);
      lines.push(...k.lines);
      for (const q of k.blocks)
        if (area(q) > max && r < 5) N.push([q, a * 0.72, b * 0.72]);
        else out.push(q);
    }
    Q = N;
  }
  return { lines, blocks: out };
}

// ---------------------------------------------------------------- lots
const mainn = (s) =>
  s.open
    ? ({
        [R.TRUNK]: 1.2,
        [R.BOULEVARD]: 1.2,
        [R.AVENUE]: 1.3,
        [R.COLLECTOR]: 1.3,
        [R.INDUSTRIAL]: 1.5,
        [R.STREET]: 0.8,
      }[s.cls] ?? 0.3)
    : 0;
/** Side of the block with the gate: long and on a good road. */
export const gateSide = (b) =>
  b.sides.filter((s) => s.open && s.L > 30).sort((p, q) => q.L * mainn(q) - p.L * mainn(p))[0] || null;
export const facing = (b, s) => {
  const p = b.at(s, s.L * 0.1),
    q = b.at(s, s.L * 0.9);
  return Math.atan2(q[1] - p[1], -(q[0] - p[0]));
};
/** Site of generate() a block belongs to. */
export function siteOf(b) {
  const c = centroid(b.poly);
  let best = null,
    d = 1e9;
  for (const a of b.areas)
    if (a.type === 'site') {
      if (inPoly(a.poly, c[0], c[1])) return a;
      const e = Math.hypot(a.poly[0][0] - c[0], a.poly[0][1] - c[1]);
      if (e < d) {
        d = e;
        best = a;
      }
    }
  return d < 260 ? best : null;
}
export const inBelt = (b) =>
  b.areas.some(
    (a) =>
      a.type === 'belt' &&
      b.thick < a.d + 12 &&
      b.thick > 8 &&
      b.poly.every((p) => closestOnLine(a.pts, p[0], p[1]).d < a.d * 0.5 + 16),
  );

/** Lot between u0..u1 and v0..v1 in the frame of yaw, turned to a street when one runs along it. Lots of a composition are `fixed`: the works roads between them stay free. */
export function cell(b, yaw, u0, u1, v0, v1, o = {}) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    u = (u0 + u1) / 2,
    v = (v0 + v1) / 2,
    w = u1 - u0 - 0.03,
    d = v1 - v0 - 0.03;
  if (w < 8 || d < 8) return null;
  const x = u * c + v * s,
    z = -u * s + v * c;
  let best = null;
  for (const k of [0, 2, 1, 3]) {
    const q = { x, z, yaw: yaw + (k * Math.PI) / 2, w: k % 2 ? d : w, d: k % 2 ? w : d };
    if (k % 2 && (o.keep || q.d > (o.dmax ?? 150) || q.w < (o.wmin ?? 24))) continue;
    const f = b.frontage(q, 12),
      val = (f ? 1 + mainn(f.side) : 0) - k * 0.12;
    if (!best || val > best.val + 0.05) best = { val, q, f };
  }
  const { keep, dmax, wmin, ...opt } = o;
  void keep;
  void dmax;
  void wmin;
  return b.put(best.q, {
    ...(best.f || { flags: BFLAG.INNER }),
    fixed: 1,
    maxFront: 5,
    maxDrop: 10,
    zone: b.zone,
    tab: b.zone,
    ...opt,
  });
}
/** Works or terminal as one drawing. rows: [{ d: depth, gap: road behind it, next(i, rng, L) -> { w, gap?, skip?, ...options of put } }], scaled to the depth of the block. aves: works avenues { at: 0..1, w } that no lot blocks. */
export function compose(b, yaw, rows, { margin = 6, aves = [{ at: 0.5, w: 14 }], stretch = [0.8, 1.25] } = {}) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    { rng } = b;
  let v0 = 1e9,
    v1 = -1e9,
    a0 = 1e9,
    a1 = -1e9,
    n = 0;
  for (const p of b.poly) {
    const v = p[0] * s + p[1] * c,
      u = p[0] * c - p[1] * s;
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
    a0 = Math.min(a0, u);
    a1 = Math.max(a1, u);
  }
  const V = v1 - v0 - 2 * margin,
    T = [];
  let sum = 0;
  for (const r of rows) {
    if (sum + r.d * stretch[0] > V) continue;
    T.push(r);
    sum += r.d + r.gap;
  }
  if (!T.length) return 0;
  sum -= T[T.length - 1].gap;
  const f = Math.max(stretch[0], Math.min(stretch[1], V / sum)),
    cuts = aves.map((a) => [a0 + (a1 - a0) * a.at - a.w / 2, a0 + (a1 - a0) * a.at + a.w / 2]);
  let v = v1 - margin;
  T.forEach((r) => {
    const d = Math.min(r.max ?? 150, r.d * f);
    for (const g of b.band(yaw, v - d, v, 24)) {
      let S = [[g[0] + (margin < 5 ? 2 : 4), g[1] - (margin < 5 ? 2 : 4)]];
      for (const k of cuts)
        S = S.flatMap((q) =>
          k[1] <= q[0] || k[0] >= q[1]
            ? [q]
            : [
                [q[0], k[0]],
                [k[1], q[1]],
              ],
        ).filter((q) => q[1] - q[0] > 22);
      for (const q of S) n += line(b, yaw, q[0], q[1], v - d, v, r);
    }
    v -= d + r.gap * (f > 1 ? 1 : f);
  });
  void rng;
  return n;
}
/** Fills one stretch of a row with cells of the wished widths. */
function line(b, yaw, u0, u1, v0, v1, r) {
  const { rng } = b,
    L = u1 - u0,
    C = [];
  let sum = 0;
  for (let i = 0; i < 40 && sum < L * 0.93; i++) {
    const k = r.next(i, rng, L - sum);
    if (!k) break;
    const w = Math.min(k.w, 200),
      g = k.gap ?? r.side ?? 10;
    if (sum + w > L * 1.12) {
      if (L - sum > 26 && L - sum > w * 0.5) {
        C.push([L - sum, 0, k]);
        sum = L;
      }
      break;
    }
    C.push([w, g, k]);
    sum += w + g;
  }
  if (!C.length) {
    const k = r.next(0, rng, L);
    if (!k) return 0;
    C.push([L, 0, k]);
    sum = L;
  } else sum -= C[C.length - 1][1];
  const G = C.slice(0, -1).reduce((t, q) => t + q[1], 0),
    f = Math.max(0.7, Math.min(1.3, (L - G) / (sum - G || 1)));
  let u = u0,
    n = 0;
  for (const [w, g, { w: _w, gap: _g, skip, d, ...o }] of C) {
    void _w;
    void _g;
    const e = Math.min(u1, u + Math.min(200, w * f));
    if (!skip && cell(b, yaw, u, e, d ? Math.max(v0, v1 - d) : v0, v1, o)) n++;
    u = e + g;
  }
  return n;
}
/** Rests of a site: the largest free rectangles become yards. pick(rng, w, d) -> options of put or null (stays an open yard). */
export function rests(b, pick, { min = 26, max = 150, count = 6, off = 5 } = {}) {
  let n = 0;
  for (const q of b.voids(min + off * 2, max + off * 2, count)) {
    const w = q.w - off * 2,
      d = q.d - off * 2;
    if (w < 8 || d < 8) continue;
    const o = pick(b.rng, w, d);
    if (!o) continue;
    const { w: W = 200, d: D = 150, ...opt } = o,
      a = Math.min(w, W),
      e = Math.min(d, D),
      s = (d - e) / 2,
      p = { x: q.x + Math.sin(q.yaw) * s, z: q.z + Math.cos(q.yaw) * s, yaw: q.yaw, w: a, d: e },
      f = b.frontage(p, 12);
    if (
      b.put(p, {
        ...(f || { flags: BFLAG.INNER }),
        fixed: 1,
        maxFront: 5,
        maxDrop: 10,
        zone: b.zone,
        tab: b.zone,
        ...opt,
      })
    )
      n++;
  }
  return n;
}
