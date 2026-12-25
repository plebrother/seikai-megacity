// Tools shared by the patterns grid_shitamachi and temple_town: local main street, division into quarters, a grid of rows and cross streets for one quarter.
// Everything is in plan: points [x, z]. A quarter is a polygon of 8 to 25 ha whose outline is made of main roads, local main streets, canals or water.
import { ROADS as R } from '../../core/constants.js';
import { OLD_ROADS, RAIL } from '../../plan/masterplan.js';
import { polyLen, resample, closestOnLine, inPoly, area, centroid, bbox } from '../../core/geo.js';

const STATIONS = RAIL.flatMap((l) =>
  l.kind === 'freight'
    ? []
    : (l.stations || [])
        .filter((s) => typeof s[1] === 'number')
        .map((s) => ({
          name: s[0],
          x: s[1] * 1000,
          z: s[2] * 1000,
          w: l.kind === 'tram' ? 0.4 : l.kind === 'loop' || l.kind === 'main' ? 1.3 : 1,
        })),
);
export const HALF = Math.PI / 2,
  norm = (dx, dz) => {
    const l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  },
  fold = (a, m = HALF) => a - Math.round(a / m) * m;
/** Station that serves a superblock: { x, z, name, d: distance to the outline } or null. */
export function station(sb, reach = 420) {
  let b = null,
    s = 1e9;
  const c = [...sb.poly, sb.poly[0]];
  for (const q of STATIONS) {
    if (q.x < sb.box.x0 - reach || q.x > sb.box.x1 + reach || q.z < sb.box.z0 - reach || q.z > sb.box.z1 + reach)
      continue;
    const d = inPoly(sb.poly, q.x, q.z) ? 0 : closestOnLine(c, q.x, q.z).d;
    if (d < reach && d / q.w < s) {
      s = d / q.w;
      b = { ...q, d };
    }
  }
  return b;
}
/** Distance to the main roads around the superblock. */
export const toRoad = (sb, x, z) => {
  let d = 1e9;
  for (const s of [...sb.sides, ...sb.inner]) if (s.t === 'road') d = Math.min(d, closestOnLine(s.pts, x, z).d);
  return d;
};
/** Longest stretch of an old highway that runs through the superblock and is not a main road today, drawn out to the outline; or null. */
export function oldRoad(sb, min = 220) {
  let best = null;
  for (const o of OLD_ROADS) {
    const p = resample(o.pts, 15);
    let run = [];
    const end = () => {
      if (run.length * 15 > min && (!best || run.length > best.pts.length)) best = { id: o.id, zh: o.zh, pts: run };
      run = [];
    };
    for (const q of p)
      if (
        q[0] > sb.box.x0 &&
        q[0] < sb.box.x1 &&
        q[1] > sb.box.z0 &&
        q[1] < sb.box.z1 &&
        sb.inside(q[0], q[1]) &&
        toRoad(sb, q[0], q[1]) > 46
      )
        run.push(q);
      else end();
    end();
  }
  if (!best) return null;
  const p = best.pts,
    go = (a, b) => {
      const [dx, dz] = norm(a[0] - b[0], a[1] - b[1]),
        g = near(sb, a, 110, [-dx, -dz]);
      if (g) return [g.x - g.dx * 2, g.z - g.dz * 2];
      for (let s = 10; s < 260; s += 10)
        if (!inPoly(sb.poly, a[0] + dx * s, a[1] + dz * s)) return [a[0] + dx * (s + 2), a[1] + dz * (s + 2)];
      return null;
    };
  const k = Math.min(6, p.length - 1),
    A = go(p[0], p[k]),
    B = go(p[p.length - 1], p[p.length - 1 - k]);
  best.pts = smooth([...(A ? [A] : []), ...p.filter((_, i) => i % 3 === 0), ...(B ? [B] : [])], 2);
  return best;
}
/** Bends all lines together the way old field paths run: one smooth displacement for the whole superblock, so that crossings stay crossings. It fades out towards the outline and the canals. amp: metres, wave: length of the bends.
 *  Returns the function that moves a point. */
export function warp(sb, lines, amp, wave = 260) {
  const { rng } = sb,
    F = [1, 1.9].flatMap((k) =>
      [0, 1].map((ax) => {
        const a = rng.f(0, 6.283);
        return {
          x: (Math.cos(a) * k * 6.283) / wave,
          z: (Math.sin(a) * k * 6.283) / wave,
          p: rng.f(0, 6.283),
          ax,
          m: amp * (k === 1 ? 0.8 : 0.22),
        };
      }),
    ),
    S = [...sb.sides, ...sb.inner]
      .map((s) => [s.pts, bbox(s.pts), 0])
      .concat(sb.canals.map((c) => [c.pts, bbox(c.pts), c.half + 8])),
    M = 60;
  const mv = (q) => {
    let d = M;
    for (const [p, b, h] of S) {
      if (q[0] < b.x0 - M || q[0] > b.x1 + M || q[1] < b.z0 - M || q[1] > b.z1 + M) continue;
      d = Math.min(d, closestOnLine(p, q[0], q[1]).d - h);
    }
    if (d < 6) return q;
    const f = Math.min(1, (d - 6) / (M - 6)),
      o = [0, 0];
    for (const w of F) o[w.ax] += Math.sin(q[0] * w.x + q[1] * w.z + w.p) * w.m;
    return [q[0] + o[0] * f * f * (3 - 2 * f), q[1] + o[1] * f * f * (3 - 2 * f)];
  };
  for (const l of lines) {
    const L = polyLen(l.pts);
    l.pts = (L > 24 ? resample(l.pts, L / Math.ceil(L / 16)) : l.pts).map(mv);
  }
  return mv;
}
/** Streets that meet a steep bank: some climb it as stairs, the others end there with room for both directions. */
export function slopes(sb, lines, share = 0.38, lim = 0.16) {
  for (const l of lines) {
    if (l.cls < R.STREET || l.cls === R.STAIR || l.stairs !== undefined || l.pr >= 45) continue;
    const L = polyLen(l.pts),
      n = Math.max(2, Math.ceil(L / 10)),
      p = resample(l.pts, L / n);
    let a = sb.hs(...p[0]),
      hit = false;
    for (let i = 1; i < p.length && !hit; i++) {
      const h = sb.hs(...p[i]);
      hit = Math.abs(h - a) > (lim * L) / n;
      a = h;
    }
    if (!hit) continue;
    if (l.cls === R.LANE && l.lf === 1 && l.lb === 0) {
      l.lb = 1;
      l.w = Math.max(l.w, 4.2);
    }
    l.stairs = sb.rng.chance(share);
  }
}
/** Nearest gate within d metres, optionally one that points in the direction dir. */
export function near(sb, p, d, dir = null) {
  let b = null;
  for (const g of sb.gates) {
    const q = Math.hypot(g.x - p[0], g.z - p[1]);
    if (q < d && (!dir || g.dx * dir[0] + g.dz * dir[1] > 0.6)) {
      d = q;
      b = g;
    }
  }
  return b;
}
export function smooth(p, it = 1) {
  for (let k = 0; k < it; k++) {
    const o = [p[0]];
    for (let i = 1; i < p.length - 1; i++)
      o.push([0, 1].map((q) => p[i - 1][q] * 0.25 + p[i][q] * 0.5 + p[i + 1][q] * 0.25));
    o.push(p[p.length - 1]);
    p = o;
  }
  return p;
}
/** Street across the superblock from the gate nearest to a place (or the best gate of all) to a gate on the far side. bend: 0..1. */
export function mainLine(sb, kit, from = null, { bend = 0.3, min = 200, max = 1100 } = {}) {
  const G = sb.gates;
  if (G.length < 2) return null;
  const S = from
    ? G.slice()
        .sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z))
        .slice(0, 3)
    : G.length > 24
      ? G.filter((_, i) => i % 3 === 0)
      : G;
  let best = null;
  S.forEach((a, r) => {
    for (const b of G) {
      const l = Math.hypot(b.x - a.x, b.z - a.z);
      if (l < min || l > max || a.side === b.side) continue;
      const ux = (b.x - a.x) / l,
        uz = (b.z - a.z) / l,
        f = a.dx * ux + a.dz * uz,
        g = -(b.dx * ux + b.dz * uz);
      if (f < 0.62 || g < 0.62) continue;
      let out = 0;
      for (let t = 0.15; t < 0.9; t += 0.15) if (!sb.inside(a.x + ux * l * t, a.z + uz * l * t)) out++;
      if (out) continue;
      const al = Math.abs(ux * sb.u[0] + uz * sb.u[1]),
        v =
          Math.min(l, 700) *
          f *
          g *
          (0.75 + 0.5 * Math.max(al, Math.sqrt(1 - al * al))) *
          (1 - 0.18 * (from ? r : 0)) *
          (a.cls === R.COLLECTOR || b.cls === R.COLLECTOR ? 1.1 : 1);
      if (!best || v > best.v) best = { v, a, b };
    }
  });
  if (!best) return null;
  const { a, b } = best;
  return {
    a,
    b,
    pts: kit.hermite(
      [a.x - a.dx * 2, a.z - a.dz * 2],
      mix(a, b, bend),
      [b.x - b.dx * 2, b.z - b.dz * 2],
      mix(b, a, bend),
      0.33,
      14,
    ),
  };
}
const mix = (a, b, k) => {
  const [x, z] = norm(b.x - a.x, b.z - a.z);
  return norm(a.dx * k + x * (1 - k), a.dz * k + z * (1 - k));
};
/** Splits a line at the arc lengths S: [[pts], ...]. */
export function split(kit, pts, S) {
  const L = polyLen(pts),
    o = [];
  let a = 0;
  for (const s of [...S.filter((v) => v > 1 && v < L - 1), L]) {
    o.push(kit.cut2(pts, a, s));
    a = s;
  }
  return o;
}

/** Cuts the superblock along lines (local main streets) and canals, then into quarters of about tu x tv. Returns { quarters: [poly], lines }. cls(area of the piece that is cut, depth) -> attributes of the border street. */
export function quarters(
  sb,
  kit,
  cuts,
  { tu = 380, tv = 300, bend = 0.12, regular = 1, jitter = 0.2, ang = sb.ang, border },
) {
  let P = [sb.poly];
  const lines = [];
  const cut = (pts) => {
    P = P.flatMap((p) => {
      const c = kit.cutPoly(p, pts);
      return c.parts.length > 1 ? c.parts : [p];
    });
  };
  for (const c of cuts) cut(c);
  for (const c of sb.canals)
    if (c.pts.length > 1) {
      const n = c.pts.length,
        a = norm(c.pts[0][0] - c.pts[1][0], c.pts[0][1] - c.pts[1][1]),
        b = norm(c.pts[n - 1][0] - c.pts[n - 2][0], c.pts[n - 1][1] - c.pts[n - 2][1]);
      cut([
        [c.pts[0][0] + a[0] * 5, c.pts[0][1] + a[1] * 5],
        ...c.pts,
        [c.pts[n - 1][0] + b[0] * 5, c.pts[n - 1][1] + b[1] * 5],
      ]);
    }
  const out = [];
  for (const p of P) {
    if (area(p) < 900) continue;
    const r = kit.subdivide(sb, { tu, tv, ang, regular, jitter, bend }, p);
    for (const l of r.lines) lines.push({ ...border(l.a, polyLen(l.pts)), pts: l.pts });
    out.push(...r.blocks);
  }
  return { quarters: out, lines };
}

/** Main directions of a quarter: angle in (-45, 45] degrees that most of its outline follows; the axis of the district counts like `prior` of the outline. */
export function axisOf(sb, q, prior = 0.3) {
  const E = [];
  let T = 0;
  for (let i = 0; i < q.length; i++) {
    const a = q[i],
      b = q[(i + 1) % q.length],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > 1) {
      E.push([fold(Math.atan2(b[1] - a[1], b[0] - a[0]) - sb.ang), l]);
      T += l;
    }
  }
  let best = 0,
    bs = -1;
  for (const c of [0, ...E.filter((e) => e[1] > 25 || E.length < 40).map((e) => e[0])]) {
    let s = c === 0 ? prior * T : 0;
    for (const [a, l] of E) {
      const d = Math.abs(fold(a - c));
      if (d < 0.14) s += l * (1 - d / 0.2);
    }
    if (s > bs) {
      bs = s;
      best = c;
    }
  }
  let s = 0,
    w = 0;
  for (const [a, l] of E) {
    const d = fold(a - best);
    if (Math.abs(d) < 0.08) {
      s += d * l;
      w += l;
    }
  }
  return sb.ang + best + (w && best ? s / w : 0);
}

/** Fills a quarter with rows (long streets along u) and cross streets.
 *  o: { ang: direction of the long streets, len: [min, max] block length, dep: () -> depth of the next row, aligned: share of cross streets that go on straight, merge: share of blocks joined with the one behind, skip: share of missing cross streets,
 *       row(k, n), col(k, n): street attributes (one: one-way lane), alley(cell) -> street or null; cell: { d, l, line(u0, v0, u1, v1, attr), rng, big } }
 *  Returns lines. Cells tell where the blocks lie: { u0, u1, v0, v1, big, pt(u, v) }. */
export function fillGrid(sb, kit, q0, o) {
  const q = slim(q0),
    { rng } = sb,
    lines = [],
    cells = [],
    ux = Math.cos(o.ang),
    uz = Math.sin(o.ang),
    U = (p) => p[0] * ux + p[1] * uz,
    V = (p) => -p[0] * uz + p[1] * ux,
    pt = (u, v) => [u * ux - v * uz, u * uz + v * ux],
    n = q.length,
    uv = q.map((p) => [U(p), V(p)]);
  // where the outline runs along the rows the first row starts there, so that no strips are left over
  const edge = (i, dim) => {
    let lo = 1e9,
      hi = -1e9;
    for (const p of uv) {
      lo = Math.min(lo, p[dim]);
      hi = Math.max(hi, p[dim]);
    }
    const T = [0, 0],
      S = [0, 0];
    for (let k = 0; k < n; k++) {
      const a = uv[k],
        b = uv[(k + 1) % n],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (Math.abs(b[dim] - a[dim]) > 0.2 * l) continue;
      const m = (a[dim] + b[dim]) / 2;
      for (const e of [0, 1])
        if (Math.abs(m - (e ? hi : lo)) < (hi - lo) * 0.28) {
          T[e] += l;
          S[e] += l * m;
        }
    }
    const W = (() => {
      let a = 1e9,
        b = -1e9;
      for (const p of uv) {
        a = Math.min(a, p[1 - dim]);
        b = Math.max(b, p[1 - dim]);
      }
      return b - a;
    })();
    return [T[0] > W * 0.35 ? S[0] / T[0] : lo, T[1] > W * 0.35 ? S[1] / T[1] : hi, lo, hi];
  };
  const [v0, v1, vl, vh] = edge(0, 1),
    [u0, u1, ul, uh] = edge(0, 0),
    main = (u, v) => {
      const p = pt(u, v);
      let b = 1e9;
      for (const s of sb.sides) b = Math.min(b, closestOnLine(s.pts, p[0], p[1]).d);
      return b < 6 ? (o.margin ?? 6) : 0;
    },
    um = (u0 + u1) / 2,
    vm = (v0 + v1) / 2,
    V0 = v0 + main(um, v0),
    V1 = v1 - main(um, v1),
    U0 = u0 + main(u0, vm),
    U1 = u1 - main(u1, vm);
  // streets that already end at the outline from the other side go on here as true crossings instead of a jog of a few metres
  const X = o.ends || [],
    hit = X.filter((p) => closestOnLine([...q, q[0]], p[0], p[1]).d < 7).map((p) => [U(p), V(p)]),
    cross = (w, dim) => {
      const r = [];
      for (let i = 0; i < n; i++) {
        const a = uv[i],
          b = uv[(i + 1) % n];
        if (a[dim] > w !== b[dim] > w)
          r.push(a[1 - dim] + ((b[1 - dim] - a[1 - dim]) * (w - a[dim])) / (b[dim] - a[dim]));
      }
      return r;
    },
    snap = (w, dim, r = 17) => {
      const c = cross(w, dim);
      let b = w,
        d = r;
      for (const h of hit) {
        const e = Math.abs(h[dim] - w);
        if (e < d && c.some((k) => Math.abs(k - h[1 - dim]) < 14)) {
          d = e;
          b = h[dim];
        }
      }
      return b;
    };
  // rows
  const D = [];
  let sum = 0;
  while (sum < V1 - V0 && D.length < 60) {
    const d = o.dep(D.length);
    D.push(d);
    sum += d;
  }
  if (D.length > 1 && sum - (V1 - V0) > D[D.length - 1] * 0.5) sum -= D.pop();
  if (!D.length) return { lines, cells };
  const f = (V1 - V0) / sum,
    R0 = [V0];
  for (const d of D) R0.push(R0[R0.length - 1] + d * f);
  const nr = D.length;
  for (let i = 1; i < nr; i++) {
    const w = snap(R0[i], 1);
    if (w - R0[i - 1] > 33 && (i === nr - 1 ? V1 : R0[i + 1]) - w > 30) R0[i] = w;
  }
  R0[0] = vl;
  R0[nr] = vh;
  // cross streets: one set of places for a group of rows, the next group may be shifted
  const nc = Math.max(1, Math.round((U1 - U0) / rng.f(o.len[0], o.len[1]))),
    base = [];
  for (let k = 1; k < nc; k++) base.push(snap(U0 + ((U1 - U0) * (k + rng.f(-0.1, 0.1))) / nc, 0, 21));
  const L = (U1 - U0) / nc,
    C = [];
  let cur = base;
  for (let i = 0; i < nr; i++) {
    if (i && !rng.chance(o.aligned)) {
      const s = rng.f(0.2, 0.42) * L * rng.sign();
      cur =
        cur === base || rng.chance(0.5)
          ? base.map((c) => snap(c + s, 0)).filter((c) => c > U0 + L * 0.4 && c < U1 - L * 0.4)
          : base;
    }
    C.push(cur);
  }
  const ok = (a, b) => inPoly(q, ...a) && inPoly(q, ...b),
    whole = (a, b, c, d) =>
      ok(pt(a, c), pt(b, d)) && ok(pt(a, d), pt(b, c)) && inPoly(q, ...pt((a + b) / 2, (c + d) / 2)),
    gone = Array.from({ length: nr + 1 }, () => []),
    lost = new Set();
  for (let i = 0; i < nr; i++) {
    const c = [ul, ...C[i], uh];
    for (let j = 0; j + 1 < c.length; j++)
      cells.push({
        i,
        j,
        u0: Math.max(c[j], U0),
        u1: Math.min(c[j + 1], U1),
        v0: Math.max(R0[i], V0),
        v1: Math.min(R0[i + 1], V1),
        n: 1,
        pt,
        ux,
        uz,
      });
  }
  for (const c of cells) {
    c.whole = whole(c.u0 + 8, c.u1 - 8, c.v0 + 8, c.v1 - 8);
    c.l = c.u1 - c.u0;
    c.d = c.v1 - c.v0;
  }
  const by = new Map(cells.map((c) => [c.i + '/' + c.j, c]));
  for (const c of cells) {
    if (c.dead || c.n > 1 || !rng.chance(o.merge)) continue;
    const e = by.get(c.i + 1 + '/' + c.j);
    if (!e || e.dead || e.n > 1 || C[c.i] !== C[c.i + 1] || !c.whole || !e.whole || c.d + e.d > (o.maxDep ?? 110))
      continue;
    gone[c.i + 1].push([c.u0 - 1, c.u1 + 1]);
    c.v1 = e.v1;
    c.d = c.v1 - c.v0;
    c.n = 2;
    e.dead = 1;
  }
  for (const c of cells) {
    if (c.dead || c.n > 1 || !rng.chance(o.skip)) continue;
    const e = by.get(c.i + '/' + (c.j + 1));
    if (!e || e.dead || e.n > 1 || !c.whole || !e.whole) continue;
    lost.add(c.i + '/' + c.j);
    c.u1 = e.u1;
    c.l = c.u1 - c.u0;
    c.n = 3;
    e.dead = 1;
  }
  // ends that stop short of a main road met at a flat angle go back to the last street they cross
  const back = (e, o1, dim, near) => {
    let b = null,
      d = 1e9;
    for (const c of near) {
      const s = (o1 - e) * Math.sign(o1 - e),
        t = (c - e) * Math.sign(o1 - e);
      if (t > -4 && t < s - 12 && t < d) {
        d = t;
        b = c;
      }
    }
    return b;
  };
  const push = (a, b, dim, w, at, near) => {
    const p = dim ? [a, w, b, w] : [w, a, w, b],
      k = dim ? 0 : 1;
    for (const r of clear(q, uv, p, dim)) {
      if (r[4]) {
        const c = back(r[k], r[k + 2], dim, near);
        if (c === null) continue;
        r[k] = c;
      }
      if (r[5]) {
        const c = back(r[k + 2], r[k], dim, near);
        if (c === null) continue;
        r[k + 2] = c;
      }
      const l = Math.hypot(r[2] - r[0], r[3] - r[1]);
      if (l < 14) continue;
      const { one, ...kk } = at,
        pts = [pt(r[0], r[1]), pt(r[2], r[3])];
      if (one < 0) pts.reverse();
      lines.push({ ...kk, pts });
    }
  };
  for (let i = 1; i < nr; i++) {
    const at = o.row(i, nr),
      g = gone[i].sort((a, b) => a[0] - b[0]);
    let a = ul - 3;
    for (const h of [...g, [uh + 3, 0]]) {
      if (h[0] - a > 12) push(a, h[0] + (h[1] ? 1 : 0), 1, R0[i], at, [...C[i - 1], ...C[i]]);
      a = Math.max(a, h[1] - 1);
    }
  }
  const Q = new Map();
  for (let i = 0; i < nr; i++)
    C[i].forEach((c, j) => {
      if (lost.has(i + '/' + j)) return;
      const k = c.toFixed(1);
      (Q.get(k) || Q.set(k, []).get(k)).push([R0[i], R0[i + 1], j, c]);
    });
  for (const l of Q.values())
    for (let a = 0; a < l.length;) {
      let b = a;
      while (b + 1 < l.length && Math.abs(l[b + 1][0] - l[b][1]) < 0.1) b++;
      push(
        l[a][0] - (a || l[a][0] === vl ? 3 : 0),
        l[b][1] + (l[b][1] === vh ? 3 : 0),
        0,
        l[a][3],
        o.col(l[a][2], nc),
        R0,
      );
      a = b + 1;
    }
  // alleys: junctions stay 17 m away from the cross streets and from each other
  const used = R0.map(() => []);
  C.forEach((c, i) => {
    used[i].push(...c);
    used[i + 1].push(...c);
  });
  for (const c of cells) {
    if (c.dead || !c.whole) continue;
    const k1 = R0.findIndex((v) => v >= c.v1 - 8),
      free = (u, side) => {
        const s = side ? used[k1 < 0 ? nr : k1] : used[c.i];
        const p = pt(u, side ? c.v1 : c.v0);
        return (
          !s.some((w) => Math.abs(w - u) < 17) &&
          !X.some((e) => {
            const h = Math.hypot(e[0] - p[0], e[1] - p[1]);
            return h < 24 && Math.abs(U(e) - u) > 1.5 && Math.abs(U(e) - u) < 17;
          })
        );
      },
      mark = (u, side) => used[side ? (k1 < 0 ? nr : k1) : c.i].push(u);
    o.alley?.({
      ...c,
      rng,
      free,
      mark,
      line: (a, b, e, g, at) => lines.push({ ...at, pts: [pt(a, b), pt(e, g)] }),
      path: (P, at) => lines.push({ ...at, pts: P.map(([a, b]) => pt(a, b)) }),
    });
  }
  if (o.ends)
    for (const l of lines)
      for (const p of [l.pts[0], l.pts[l.pts.length - 1]])
        if (closestOnLine([...q, q[0]], p[0], p[1]).d < 5) o.ends.push(p);
  return { lines, cells: cells.filter((c) => !c.dead) };
}
/** Outline without points on straight stretches. */
export function slim(q) {
  const o = [];
  const n = q.length;
  for (let i = 0; i < n; i++) {
    const a = o.length ? o[o.length - 1] : q[(i + n - 1) % n],
      b = q[i],
      c = q[(i + 1) % n],
      l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    if (
      Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / l > 0.6 ||
      Math.hypot(b[0] - a[0], b[1] - a[1]) > 120
    )
      o.push(b);
  }
  return o.length > 2 ? o : q;
}
/** Parts of an axis-parallel piece p = [u0, v0, u1, v1] inside the quarter that do not run close beside its outline. */
function clear(q, uv, p, dim) {
  const n = uv.length,
    w = dim ? p[1] : p[0],
    k = dim ? 0 : 1,
    a = dim ? p[0] : p[1],
    b = dim ? p[2] : p[3],
    X = [];
  for (let i = 0; i < n; i++) {
    const s = uv[i],
      t = uv[(i + 1) % n];
    if (s[1 - k] > w === t[1 - k] > w) continue;
    X.push(s[k] + ((t[k] - s[k]) * (w - s[1 - k])) / (t[1 - k] - s[1 - k]));
  }
  X.sort((s, t) => s - t);
  const out = [],
    M = 17;
  for (let i = 0; i + 1 < X.length; i += 2) {
    const A = Math.max(a, X[i] - 2),
      B = Math.min(b, X[i + 1] + 2);
    if (B - A < 14) continue;
    let cut = [[A, B, 0, 0]];
    for (let e = 0; e < n; e++) {
      const s = uv[e],
        t = uv[(e + 1) % n],
        du = t[k] - s[k],
        dv = t[1 - k] - s[1 - k];
      if (Math.abs(dv) > 0.5 * Math.abs(du)) continue;
      const f = (h) => (Math.abs(dv) < 1e-6 ? null : s[k] + (du * (h - s[1 - k])) / dv);
      let lo = Math.min(s[k], t[k]),
        hi = Math.max(s[k], t[k]);
      const d0 = s[1 - k] - w,
        d1 = t[1 - k] - w;
      if ((d0 > M && d1 > M) || (d0 < -M && d1 < -M)) continue;
      const r = [f(w - M), f(w + M)].filter((v) => v !== null).sort((x, y) => x - y);
      if (r.length === 2) {
        lo = Math.max(lo, r[0]);
        hi = Math.min(hi, r[1]);
      }
      if (hi - lo < 3) continue;
      cut = cut.flatMap(([x, y, s0, s1]) =>
        hi <= x || lo >= y
          ? [[x, y, s0, s1]]
          : [
              [x, lo, s0, 1],
              [hi, y, 1, s1],
            ].filter((c) => c[1] - c[0] > 14),
      );
    }
    for (const [x, y, s0, s1] of cut) out.push([...(dim ? [x, w, y, w] : [w, x, w, y]), s0, s1]);
  }
  return out;
}
export { centroid, bbox, area, polyLen, resample, closestOnLine, inPoly };
