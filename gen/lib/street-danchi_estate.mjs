// Shared tools of the planned quarters (patterns danchi_estate and campus): a superblock is cut into neighbourhoods along streets that would be there anyway, every neighbourhood gets a plan of its
// own (estate, campus, ordinary town), and in the end all large pieces are cut by footpaths and receive dead-end courts.
//   neighbourhoods(sb, o, lines) -> [poly]        pieces of about o.tu x o.tv metres; canals are borders, too
//   labels(sb, P) -> per segment of P { k: 'road' | 'own' | 'bar' | 'land', s }      what runs along the border
//   doors(sb, P, L) -> [{ x, z, nx, nz, w, main }]   good places for streets on the border, nx, nz points inwards
//   town(sb, P, L, zone) -> lines                 an ordinary quarter (pattern organic_tokyo) in this piece
//   faces(P, lines) -> [poly]                     blocks inside P
//   dress(sb, P, lines, o) -> { lines, blocks }   footpaths through large blocks, dead ends with parking courts
import { ROADS as R, ZONE_LIST } from '../../core/constants.js';
import {
  polyLen,
  pointAt,
  resample,
  dist2,
  inPoly,
  closestOnLine,
  area,
  centroid,
  bbox,
  offsetLine,
} from '../../core/geo.js';
import { planarize, facesOf } from '../../core/planar.js';
import { hash01 } from '../../core/rng.js';
import { cutPoly, chords, longAxis, extent, subdivide, insetParts, hermite, roadHalf } from './street-kit.mjs';
import * as organic from '../streets/organic_tokyo.mjs';
import { city } from './street-organic_tokyo-city.mjs';

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  PI = Math.PI,
  HA = 1e4;
export {
  polyLen,
  pointAt,
  resample,
  dist2,
  inPoly,
  closestOnLine,
  area,
  centroid,
  bbox,
  offsetLine,
  longAxis,
  extent,
  chords,
  cutPoly,
  subdivide,
  insetParts,
  hermite,
  hash01,
  R,
};

// ---------------------------------------------------------------- kinds of streets
const tr = (tree, kind) => (tree || kind ? { x: { ...(kind ? { kind } : {}), ...(tree ? { tree } : {}) } } : {});
export const collector = (tree) => ({ cls: R.COLLECTOR, w: 8, sw: 3.5, pr: 34, ...tr(tree) });
export const street = (w = 6, sw = 2, tree, pr = 26) => ({ cls: R.STREET, w, sw, lf: 1, lb: 1, pr, ...tr(tree) });
export const lane = (w = 5.2, sw = 0, pr = 14, tree) => ({ cls: R.LANE, w, sw, lf: 1, lb: 1, pr, ...tr(tree) });
export const path = (w = 3.2, kind = 'greenway', tree, pr = 12) => ({
  cls: R.PEDESTRIAN,
  w,
  lf: 0,
  lb: 0,
  sw: 0,
  pr,
  ...tr(tree, kind),
});

// ---------------------------------------------------------------- stations near a place
export function stations(sb, m = 260) {
  const b = sb.box,
    o = [];
  let C;
  try {
    C = city();
  } catch {
    return o;
  }
  for (const s of C.stations) {
    if (s.x < b.x0 - m || s.x > b.x1 + m || s.z < b.z0 - m || s.z > b.z1 + m) continue;
    let d = 1e9;
    for (const q of sb.sides) if (q.pts.length > 1) d = Math.min(d, closestOnLine(q.pts, s.x, s.z).d);
    if (sb.inside(s.x, s.z)) d = -d;
    if (d < m) o.push({ x: s.x, z: s.z, rank: s.rank || 1, d, name: s.name || '' });
  }
  return o.sort((p, q) => q.rank - p.rank || p.d - q.d);
}

// ---------------------------------------------------------------- pieces
/** o: { tu, tv, regular, jitter, bend, spec(A) -> street, max: pieces up to this area stay whole } */
export function neighbourhoods(sb, o, lines, first = [sb.poly]) {
  let Q = first;
  for (const c of sb.canals) {
    const n = [];
    for (const p of Q) {
      const k = cutPoly(p, resample(c.pts, 20));
      if (k.parts.length > 1 && k.parts.every((q) => area(q) > 1500)) n.push(...k.parts);
      else n.push(p);
    }
    Q = n;
  }
  const out = [];
  for (const p of Q) {
    if (area(p) < (o.max ?? o.tu * o.tv * 1.6)) {
      out.push(p);
      continue;
    }
    const r = subdivide(sb, { ang: sb.ang, regular: 0.6, jitter: 0.12, bend: 0.4, cls: () => R.STREET, ...o }, p);
    for (const l of r.lines) {
      const k = o.spec(l.a);
      lines.push(
        k.cls === R.COLLECTOR && climb(sb, l.pts) > 0.13
          ? { ...street(7, 3.5, k.x?.tree, 32), name: k.name, pts: l.pts, own: 1 }
          : { ...k, pts: l.pts, own: 1 },
      );
    }
    out.push(...r.blocks);
  }
  return out;
}
/** Dense copy of a ring: no segment longer than step metres, no point twice. */
export function dense(P, step = 14) {
  const o = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[i],
      b = P[(i + 1) % P.length],
      l = dist2(a, b);
    if (l < 0.05) continue;
    const n = Math.ceil(l / step);
    for (let k = 0; k < n; k++) o.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return o;
}
export function labels(sb, P) {
  const S = sb.sides.map((s) => ({ s, b: bbox(s.pts) })),
    own = { k: 'own' },
    made = new Map();
  return P.map((a, i) => {
    const b = P[(i + 1) % P.length],
      x = (a[0] + b[0]) / 2,
      z = (a[1] + b[1]) / 2;
    let best = null,
      m = 2.2;
    for (const q of S) {
      if (x < q.b.x0 - 3 || x > q.b.x1 + 3 || z < q.b.z0 - 3 || z > q.b.z1 + 3) continue;
      const c = closestOnLine(q.s.pts, x, z);
      if (c.d < m) {
        m = c.d;
        best = q.s;
      }
    }
    if (!best) {
      for (const c of sb.canals)
        if (closestOnLine(c.pts, x, z).d < 4) return made.get(c) || (made.set(c, { k: 'bar', s: c }), made.get(c));
      return own;
    }
    let l = made.get(best);
    if (!l)
      made.set(
        best,
        (l = {
          k: best.t === 'road' ? (best.open ? 'road' : 'wall') : best.t === 'land' && !best.edge ? 'land' : 'bar',
          s: best,
        }),
      );
    return l;
  });
}
/** Runs of equal label: [{ lab, pts, L }] around the ring, neighbours share their end points. */
export function runs(P, L) {
  const n = P.length;
  let k0 = 0;
  while (k0 < n && L[k0] === L[(k0 + n - 1) % n]) k0++;
  if (k0 === n) return [{ lab: L[0], pts: [...P, P[0]], L: polyLen([...P, P[0]]) }];
  const o = [];
  let c = null;
  for (let k = 0; k < n; k++) {
    const i = (k0 + k) % n;
    if (!c || c.lab !== L[i]) o.push((c = { lab: L[i], pts: [P[i]] }));
    c.pts.push(P[(i + 1) % n]);
  }
  for (const r of o) r.L = polyLen(r.pts);
  return o;
}
export function doors(sb, P, L, gap = 70) {
  const o = [],
    add = (r, s, w, main) => {
      if (s < 24 || s > r.L - 24) return;
      const q = pointAt(r.pts, s),
        a = pointAt(r.pts, s - 4),
        b = pointAt(r.pts, s + 4),
        l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      o.push({
        x: q.x,
        z: q.z,
        nx: -(b.z - a.z) / l,
        nz: (b.x - a.x) / l,
        w,
        main,
        cls: r.lab.s?.cls ?? R.STREET,
        run: r,
      });
    };
  for (const r of runs(P, L)) {
    if (r.L < 60 || r.lab.k === 'wall') continue;
    if (r.lab.k === 'road') {
      let n = 0;
      for (const g of sb.gates) {
        const c = closestOnLine(r.pts, g.x, g.z);
        if (c.d < 1.5) {
          add(r, c.s, 1, 1);
          n++;
        }
      }
      if (!n) add(r, r.L / 2, 0.8, 1);
    } else {
      const k = Math.max(1, Math.round(r.L / (gap * 1.6)));
      for (let i = 0; i < k; i++)
        add(r, (r.L * (i + 0.5)) / k, r.lab.k === 'own' ? 0.75 : r.lab.k === 'land' ? 0.35 : 0.2, 0);
    }
  }
  return o;
}
/** n doors far from each other, the best first. */
export function spread(D, n, apart = 90, score = (d) => d.w) {
  const o = [],
    C = D.slice();
  while (o.length < n && C.length) {
    let b = null;
    for (const d of C) {
      const m = o.reduce((q, e) => Math.min(q, Math.hypot(e.x - d.x, e.z - d.z)), 1e9);
      if (m < apart) continue;
      const v = score(d) * (o.length ? Math.min(3, m / 200) : 1);
      if (!b || v > b.v) b = { v, d };
    }
    if (!b) break;
    o.push(b.d);
    C.splice(C.indexOf(b.d), 1);
  }
  return o;
}
export function shares(sb, P) {
  const b = bbox(P),
    st = Math.max(16, Math.sqrt(area(P)) / 16),
    o = {};
  let n = 0;
  for (let z = b.z0 + st / 2; z < b.z1; z += st)
    for (let x = b.x0 + st / 2; x < b.x1; x += st)
      if (inPoly(P, x, z)) {
        const k = sb.zoneAt(x, z);
        o[k] = (o[k] || 0) + 1;
        n++;
      }
  for (const k in o) o[k] /= n;
  o.n = n;
  return o;
}
export const URBAN = new Set(ZONE_LIST.filter((z) => z.urban).map((z) => z.key));
/** The most frequent zone among those of a list. */
export const topZone = (S, list, other) => {
  let b = other,
    m = 0;
  for (const k of list)
    if ((S[k] || 0) > m) {
      m = S[k];
      b = k;
    }
  return b;
};

// ---------------------------------------------------------------- ordinary town
export function town(sb, P, L, zone, no = 0) {
  const sides = [],
    conv = (l, pts) => {
      const s = l.s;
      if (l.k === 'road' || l.k === 'wall')
        return { ...s, pts, c0: Math.max(16, Math.min(s.c0 ?? 20, 40)), c1: Math.max(16, Math.min(s.c1 ?? 20, 40)) };
      if (l.k === 'land') return { ...s, pts };
      return { t: 'road', cls: R.STREET, w: 6, open: true, pts, c0: 16, c1: 16 };
    };
  for (const r of runs(P, L)) sides.push(conv(r.lab, r.pts));
  const holes = sb.holes.filter((h) => inPoly(P, h[0][0], h[0][1]));
  for (const h of holes) sides.push({ t: 'road', cls: R.STREET, w: 6, open: true, pts: [...h, h[0]], c0: 5, c1: 5 });
  const gates = [];
  for (const g of sb.gates) {
    const i = sides.findIndex((s) => s.t === 'road' && s.e !== undefined && closestOnLine(s.pts, g.x, g.z).d < 1.5);
    if (i >= 0) gates.push({ ...g, side: i });
  }
  const q = {
    ...sb,
    id: sb.id * 16 + no,
    poly: P,
    holes,
    sides,
    gates,
    inner: [],
    canals: [],
    zone,
    area: area(P),
    box: bbox(P),
    inside: (x, z) => inPoly(P, x, z) && !holes.some((h) => inPoly(h, x, z)),
  };
  try {
    const o = organic.generate(q);
    return { lines: o.lines.map((l) => ({ ...l, pr: (l.pr ?? 0) * 0.6 })), areas: o.areas || [] };
  } catch {
    return {
      lines: subdivide(sb, { tu: 110, tv: 46, ang: sb.ang, regular: 0.5, jitter: 0.2, bend: 0.4 }, P).lines.map(
        (l) => ({ ...l, w: l.cls === R.LANE ? 5 : undefined }),
      ),
      areas: [],
    };
  }
}

// ---------------------------------------------------------------- blocks, footpaths, dead ends
export function faces(P, lines, minArea = 60) {
  return facesOf(
    planarize([{ pts: [...P, P[0]], pr: 99 }, ...lines.map((l) => ({ pts: l.pts, pr: 1 }))], { snap: 1.5, endSnap: 9 }),
    { minArea },
  ).map((f) => f.poly);
}
/** Straight or slightly bent line through c in direction a, from border to border of P (null when shorter than min). over: metres beyond the border. */
export function through(P, c, a, { min = 40, over = 2, bend = 0 } = {}) {
  const dx = Math.cos(a),
    dz = Math.sin(a),
    C = chords(P, c[0], c[1], dx, dz).find((q) => q.t0 <= 1 && q.t1 >= -1);
  if (!C || C.t1 - C.t0 < min) return null;
  const A = [c[0] + dx * (C.t0 - over), c[1] + dz * (C.t0 - over)],
    B = [c[0] + dx * (C.t1 + over), c[1] + dz * (C.t1 + over)],
    l = dist2(A, B);
  if (!bend) return resample([A, B], 14);
  const n = Math.max(2, Math.round(l / 14)),
    o = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      e = Math.sin(t * PI) * bend;
    o.push([A[0] + (B[0] - A[0]) * t - dz * e, A[1] + (B[1] - A[1]) * t + dx * e]);
  }
  return o;
}
/** Smooth closed line through a polygon. */
export function smooth(P, step = 40, rounds = 2) {
  let q = resample([...P, P[0]], step);
  q.pop();
  for (let r = 0; r < rounds; r++) {
    const o = [];
    for (let i = 0; i < q.length; i++) {
      const a = q[i],
        b = q[(i + 1) % q.length];
      o.push(
        [a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25],
        [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75],
      );
    }
    q = o;
  }
  const o = resample([...q, q[0]], 13);
  o[o.length - 1] = o[0];
  return o;
}
/** Largest climb of a line between points 24 m apart. */
export function climb(sb, pts) {
  const L = polyLen(pts);
  let m = 0,
    h = null;
  for (let s = 0; s <= L; s += 12) {
    const q = pointAt(pts, s),
      y = sb.hs(q.x, q.z);
    if (h !== null) m = Math.max(m, Math.abs(y - h) / 12);
    h = y;
  }
  return m;
}
/** o: { tu, tv: size of the blocks between footpaths, max: blocks up to this area stay whole, foot() -> kind of path, dead: share of the blocks with a dead end, court() -> kind of dead end, regular } */
export function dress(sb, P, lines, o) {
  const F = faces(P, lines),
    extra = [],
    blocks = [],
    { rng } = sb;
  for (const f of F) {
    if (area(f) <= (o.max ?? o.tu * o.tv * 1.5)) {
      blocks.push(f);
      continue;
    }
    const r = subdivide(
      { ...sb, gates: [] },
      {
        tu: o.tu,
        tv: o.tv,
        ang: o.ang ?? sb.ang,
        regular: o.regular ?? 0.4,
        jitter: 0.14,
        bend: o.bend ?? 0.45,
        cls: () => R.PEDESTRIAN,
      },
      f,
    );
    for (const l of r.lines) extra.push({ ...o.foot(l), pts: l.pts });
    blocks.push(...r.blocks);
  }
  const cars = lines.filter((l) => l.cls !== R.PEDESTRIAN && l.cls !== R.STAIR).map((l) => ({ l, b: bbox(l.pts) })),
    deads = [];
  for (const f of blocks) {
    const A = area(f);
    if (A < (o.deadMin ?? 8500) || !rng.chance(o.dead ?? 0.5)) continue;
    const n = f.length,
      c = centroid(f);
    let best = null; // the side towards a car street, the stretch nearest to the middle of the block
    const S = [];
    for (let i = 0; i < n; i++) {
      const a = f[i],
        b = f[(i + 1) % n],
        x = (a[0] + b[0]) / 2,
        z = (a[1] + b[1]) / 2,
        l = dist2(a, b);
      if (l < 1) continue;
      const car = cars.some(
        (q) =>
          x > q.b.x0 - 3 && x < q.b.x1 + 3 && z > q.b.z0 - 3 && z < q.b.z1 + 3 && closestOnLine(q.l.pts, x, z).d < 2,
      );
      S.push({ x, z, l, nx: -(b[1] - a[1]) / l, nz: (b[0] - a[0]) / l, car });
    }
    const P1 = [...f, f[0]],
      corner = f
        .map((q, i) => {
          const a = f[(i + n - 1) % n],
            b = f[(i + 1) % n],
            u = Math.atan2(q[1] - a[1], q[0] - a[0]),
            v = Math.atan2(b[1] - q[1], b[0] - q[0]);
          let t = v - u;
          t -= Math.round(t / (2 * PI)) * 2 * PI;
          return Math.abs(t) > 0.5 ? q : null;
        })
        .filter(Boolean);
    for (const s of S) {
      if (!s.car) continue;
      const dx = c[0] - s.x,
        dz = c[1] - s.z,
        v = dx * s.nx + dz * s.nz,
        u = Math.abs(dx * -s.nz + dz * s.nx),
        k = corner.reduce((m, q) => Math.min(m, Math.hypot(q[0] - s.x, q[1] - s.z)), 1e9);
      if (v < 24 || k < 28) continue;
      const w = u + rng.f(0, 22);
      if (!best || w < best.w) best = { s, v, w };
    }
    if (!best) continue;
    const { s } = best,
      C = chords(f, s.x + s.nx * 6, s.z + s.nz * 6, s.nx, s.nz).find((q) => q.t0 <= 1 && q.t1 >= -1);
    if (!C) continue;
    const deep = C.t1 + 6,
      len = clamp(deep * rng.f(0.5, 0.68), 34, Math.min(92, deep - 27));
    if (len < 32) continue;
    let ex = s.x + s.nx * len,
      ez = s.z + s.nz * len;
    if (closestOnLine(P1, ex, ez).d < 19) continue;
    const t = rng.f(-0.12, 0.12) * len;
    const line = resample(
      [
        [s.x - s.nx * 1.5, s.z - s.nz * 1.5],
        [s.x + s.nx * len * 0.45, s.z + s.nz * len * 0.45],
        [ex - s.nz * t, ez + s.nx * t],
      ],
      9,
    );
    if (climb(sb, line) > 0.13) continue;
    const spec = o.court ? o.court() : lane(5.5, 0, 16);
    deads.push([ex, ez]);
    extra.push({ ...spec, pts: line, dead: 1 });
  }
  return { lines: extra, blocks, deads };
}
/** Short outline for the areas of the superblock (docs: read again by layoutBlock). */
export function outline(P, step = 26) {
  const o = [];
  let acc = 1e9;
  for (let i = 0; i < P.length; i++) {
    const a = P[(i + P.length - 1) % P.length],
      b = P[i],
      c = P[(i + 1) % P.length];
    acc += dist2(a, b);
    let t = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
    t -= Math.round(t / (2 * PI)) * 2 * PI;
    if (Math.abs(t) > 0.3 || acc > step) {
      o.push([Math.round(b[0] * 10) / 10, Math.round(b[1] * 10) / 10]);
      acc = 0;
    }
  }
  return o;
}
/** A few bridges over the canals: near the middle of long stretches, ends 60 m from the water. */
export function bridges(sb, lines, every = 300) {
  for (const c of sb.canals) {
    const L = polyLen(c.pts);
    let last = -1e9;
    for (let s = 50; s < L - 40; s += 10) {
      if (s - last < every) continue;
      const q = pointAt(c.pts, s),
        a = pointAt(c.pts, s - 6),
        b = pointAt(c.pts, s + 6),
        l = Math.hypot(b.x - a.x, b.z - a.z) || 1,
        nx = -(b.z - a.z) / l,
        nz = (b.x - a.x) / l,
        h = c.half + 16,
        A = [q.x - nx * h, q.z - nz * h],
        B = [q.x + nx * h, q.z + nz * h];
      if (!sb.inside(...A) || !sb.inside(...B) || !sb.ok(...A) || !sb.ok(...B)) continue;
      last = s;
      lines.push({ ...street(6, 2, null, 30), pts: resample([A, B], 8) });
    }
  }
}
/** Open land (mode 1) also holds forest and banks: lots whose middle or corners lie there go. */
export function keepUrban(b) {
  b.lots = b.lots.filter((l) => {
    const c = Math.cos(l.yaw),
      s = Math.sin(l.yaw),
      hw = l.w / 2,
      hd = l.d / 2;
    return [
      [0, 0],
      [hw, hd],
      [hw, -hd],
      [-hw, hd],
      [-hw, -hd],
    ].every(([u, v]) => URBAN.has(b.zoneAt(l.x + u * c + v * s, l.z - u * s + v * c)));
  });
}
/** Streets of two neighbourhoods that reach their common border almost at the same place: the weaker one bends over its last 60 m and meets the other one exactly, or keeps 27 m away from it (T junctions).
 *  Without this the crossings on the border would get small jogs. borders: lines with own = 1. */
export function meetEnds(sb, lines, cross = 0.45) {
  const ends = new Map(),
    B = lines.filter((l) => l.own).map((l) => ({ l, b: bbox(l.pts), L: polyLen(l.pts) }));
  if (!B.length) return;
  for (const l of lines) {
    const n = l.pts.length;
    if (n < 2 || dist2(l.pts[0], l.pts[n - 1]) < 1) continue;
    for (const e of [0, 1]) {
      const p = l.pts[e ? n - 1 : 0];
      for (const q of B) {
        if (q.l === l || p[0] < q.b.x0 - 4 || p[0] > q.b.x1 + 4 || p[1] < q.b.z0 - 4 || p[1] > q.b.z1 + 4) continue;
        const c = closestOnLine(q.l.pts, p[0], p[1]);
        if (c.d > 3.5) continue;
        let k = e ? n - 2 : 1;
        while (k > 0 && k < n - 1 && dist2(l.pts[k], p) < 8) k += e ? -1 : 1;
        const a = pointAt(q.l.pts, Math.max(0, c.s - 3)),
          b = pointAt(q.l.pts, Math.min(q.L, c.s + 3)),
          v = l.pts[k],
          side = Math.sign((b.x - a.x) * (v[1] - p[1]) - (b.z - a.z) * (v[0] - p[0]));
        (ends.get(q) || ends.set(q, []).get(q)).push({ l, e, s: c.s, side, pr: (l.pr ?? 0) + (l.own ? 50 : 0) });
        break;
      }
    }
  }
  const bend = (q, o, to) => {
    const a = pointAt(q.l.pts, o.s),
      b = pointAt(q.l.pts, to),
      dx = b.x - a.x,
      dz = b.z - a.z,
      L = polyLen(o.l.pts),
      T = Math.min(60, L * 0.6),
      P = resample(o.l.pts, Math.max(2, Math.min(12, L / 4)));
    let acc = 0;
    if (o.e) P.reverse();
    const r = P.map((p, i) => {
      if (i) acc += dist2(P[i - 1], p);
      const t = Math.max(0, 1 - acc / T),
        f = t * t * (3 - 2 * t);
      return [p[0] + dx * f, p[1] + dz * f];
    });
    o.l.pts = o.e ? r.reverse() : r;
    o.s = to;
  };
  for (const [q, l] of ends) {
    l.sort((a, b) => b.pr - a.pr || a.s - b.s);
    const done = [];
    for (const o of l) {
      let m = null;
      for (const d of done)
        if (d.side !== o.side && Math.abs(d.s - o.s) < 25 && (!m || Math.abs(d.s - o.s) < Math.abs(m.s - o.s))) m = d;
      if (m) {
        const d = o.s - m.s,
          far = m.s + (d >= 0 ? 27 : -27);
        let to = m.s;
        if (
          Math.abs(d) > 7 &&
          hash01(Math.round(o.s * 10), Math.round(m.s), 3) > cross &&
          far > 24 &&
          far < q.L - 24 &&
          done.every((e) => e === m || Math.abs(e.s - far) > 20)
        )
          to = far;
        if (Math.abs(d) > 0.3 && done.every((e) => e.side !== o.side || Math.abs(e.s - to) > 18)) bend(q, o, to);
      }
      done.push(o);
    }
  }
}
/** The kernel draws a street along water, parks, pads and railways. Lines stop there: a short piece on to the barrier itself would pull that street into the barrier and delete it. Returns the new list. */
export function stopAtEdges(sb, lines, cls = R.STREET) {
  const hw = roadHalf(cls),
    B = sb.sides
      .filter((s) => s.t !== 'road' && (s.t !== 'land' || s.edge) && polyLen(s.pts) > 50)
      .map((s) => ({ s, b: bbox(s.pts), d: hw + (s.t === 'park' ? 1 : 2) - 0.6 }));
  if (!B.length) return lines;
  const out = [];
  for (const l of lines) {
    const b = bbox(l.pts),
      near = B.filter((q) => b.x0 < q.b.x1 + 8 && b.x1 > q.b.x0 - 8 && b.z0 < q.b.z1 + 8 && b.z1 > q.b.z0 - 8);
    if (!near.length) {
      out.push(l);
      continue;
    }
    const L = polyLen(l.pts),
      p = resample(l.pts, L / Math.max(2, Math.ceil(L / 4))),
      bad = p.map(
        (q) =>
          !sb.inside(q[0], q[1]) ||
          near.some(
            (w) =>
              q[0] > w.b.x0 - 8 &&
              q[0] < w.b.x1 + 8 &&
              q[1] > w.b.z0 - 8 &&
              q[1] < w.b.z1 + 8 &&
              closestOnLine(w.s.pts, q[0], q[1]).d < w.d,
          ),
      );
    // ends on main roads lie a little outside: they stay
    const road = (q) =>
      sb.sides.some((s) => s.t === 'road' && closestOnLine(s.pts, q[0], q[1]).d < 4) &&
      !near.some((w) => closestOnLine(w.s.pts, q[0], q[1]).d < w.d);
    for (const i of [0, p.length - 1]) if (bad[i] && road(p[i])) bad[i] = false;
    if (!bad.some(Boolean)) {
      out.push(l);
      continue;
    }
    let run = [];
    const end = () => {
      if (run.length > 1 && polyLen(run) > 14) out.push({ ...l, pts: run });
      run = [];
    };
    p.forEach((q, i) => (bad[i] ? end() : run.push(q)));
    end();
  }
  return out;
}
