// Horizontal alignment of the railway: tangents, transition curves and arcs from the paths of plan/rail.js, bundles of parallel lines, stations on straights.
// Pure function of the plan, so any stage may ask for it (also stages that run before stage 22):
//   alignRails() -> [{ ...plan line, P: Float64Array [x, z]... every DS metres, S: arc length per point, L, str: [[s0, s1]...] straights, sta: [{ name, s, len, width, platform, ... }], warn: [] }]
import * as PLAN from '../../plan/rail.js';
import { trackOffsets, stationOffsets, kindOf } from '../../src/layers/rail-geom.js';
export const DS = 5;
/** r: usual radius, big: curves grow up to this where the tangents are long, rmin: smallest allowed, ls: transition length, len / width / platform: usual station, off: platforms stay on a straight that is this much longer. */
export const ALIGN = {
  loop: { big: 900, r: 500, rmin: 300, ls: 70, len: 220, w: 30 },
  main: { big: 2200, r: 700, rmin: 300, ls: 80, len: 220, w: 18, w4: 30 },
  hsr: { r: 3000, rmin: 600, ls: 160, len: 410, w: 24 },
  private: { big: 1000, r: 450, rmin: 200, ls: 60, len: 180, w: 17 },
  metro: { big: 700, r: 350, rmin: 160, ls: 40, len: 160, w: 18 },
  monorail: { big: 500, r: 200, rmin: 100, ls: 30, len: 95, w: 15 },
  freight: { big: 1200, r: 500, rmin: 300, ls: 60, len: 400, w: 16 },
  mountain: { r: 160, rmin: 100, ls: 20, len: 60, w: 13 },
  funicular: { r: 400, rmin: 200, ls: 20, len: 36, w: 10 },
  tram: { r: 40, rmin: 25, ls: 0, len: 32, w: 9 },
};
export const alignOf = (k) => ALIGN[k] || ALIGN.main;
const hyp = Math.hypot,
  lerp = (a, b, t) => a + (b - a) * t;

/** Polygon of points of intersection [[x, z, r]...] in metres to a dense centre line: clothoid, arc, clothoid at every corner. */
export function curveLine(V, o, closed, warn, id) {
  const n = V.length,
    dir = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]),
    wrap = (a) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI,
    C = [];
  for (let i = 0; i < n; i++) {
    if (!closed && (i === 0 || i === n - 1)) {
      C.push(null);
      continue;
    }
    const a = V[(i + n - 1) % n],
      b = V[i],
      c = V[(i + 1) % n],
      h0 = dir(a, b),
      d = wrap(dir(b, c) - h0),
      D = Math.abs(d);
    const la = hyp(b[0] - a[0], b[1] - a[1]),
      lb = hyp(c[0] - b[0], c[1] - b[1]),
      r0 = b[2] || o.r;
    C.push(
      D < 1e-4
        ? null
        : {
            d,
            D,
            h0,
            r: o.big && !b[3] ? Math.max(r0, Math.min(o.big, (0.17 * Math.min(la, lb)) / Math.tan(D / 2))) : r0,
            la,
            lb,
          },
    );
  }
  const geom = (c) => {
    c.ls = Math.min(o.ls * (b2(c.r, o) ? 1.6 : 1), c.r * c.D * 0.5);
    const p = (c.ls * c.ls) / (24 * c.r),
      q = c.ls / 2 - c.ls ** 3 / (240 * c.r * c.r);
    c.T = (c.r + p) * Math.tan(c.D / 2) + q;
  };
  C.forEach((c) => c && geom(c)); // shrink radii where two curves do not fit on one tangent
  for (let it = 0; it < 40; it++) {
    let ok = true;
    const m = closed ? n : n - 1;
    for (let i = 0; i < m; i++) {
      const a = C[i],
        b = C[(i + 1) % n],
        l = hyp(V[(i + 1) % n][0] - V[i][0], V[(i + 1) % n][1] - V[i][1]),
        t = (a?.T || 0) + (b?.T || 0) + 12;
      if (t > l) {
        ok = false;
        const f = Math.max(0.8, (l / t) * 0.99);
        if (a && (!b || a.T > b.T * 0.6)) {
          a.r *= f;
          geom(a);
        }
        if (b && (!a || b.T > a.T * 0.6)) {
          b.r *= f;
          geom(b);
        }
      }
    }
    if (ok) break;
  }
  C.forEach((c, i) => {
    if (c && c.r < o.rmin * 0.999)
      warn.push(`${id}: radius ${c.r.toFixed(0)} at ${V[i][0].toFixed(0)},${V[i][1].toFixed(0)}`);
  });
  const out = [],
    put = (x, z) => {
      const l = out[out.length - 1];
      if (!l || hyp(l[0] - x, l[1] - z) > 0.4) out.push([x, z]);
    },
    first = closed ? [(V[0][0] + V[n - 1][0]) / 2, (V[0][1] + V[n - 1][1]) / 2] : V[0];
  put(first[0], first[1]);
  for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {
    const c = C[i],
      b = V[i];
    if (!c) {
      continue;
    }
    const cs = Math.cos(c.h0),
      sn = Math.sin(c.h0),
      x0 = b[0] - cs * c.T,
      z0 = b[1] - sn * c.T,
      h1 = c.h0 + c.d,
      x1 = b[0] + Math.cos(h1) * c.T,
      z1 = b[1] + Math.sin(h1) * c.T,
      lc = Math.max(0, c.r * c.D - c.ls),
      L = lc + 2 * c.ls,
      m = Math.max(4, Math.ceil(L / 2)),
      dl = L / m,
      pts = [[x0, z0]],
      sg = Math.sign(c.d);
    let h = c.h0,
      x = x0,
      z = z0;
    const k = (l) => ((c.ls && l < c.ls ? l / c.ls : c.ls && l > L - c.ls ? (L - l) / c.ls : 1) / c.r) * sg;
    for (let j = 0; j < m; j++) {
      const l = j * dl,
        ha = h,
        hb = h + ((k(l) + 4 * k(l + dl / 2) + k(l + dl)) / 6) * dl,
        hm = h + (((k(l) + k(l + dl / 2)) / 2) * dl) / 2;
      x += ((Math.cos(ha) + 4 * Math.cos(hm) + Math.cos(hb)) / 6) * dl;
      z += ((Math.sin(ha) + 4 * Math.sin(hm) + Math.sin(hb)) / 6) * dl;
      h = hb;
      pts.push([x, z]);
    }
    const ex = x1 - x,
      ez = z1 - z;
    pts.forEach((p, j) => put(p[0] + (ex * j) / m, p[1] + (ez * j) / m));
  }
  const e = closed ? first : V[n - 1];
  if (closed) {
    while (out.length > 2 && hyp(out[out.length - 1][0] - e[0], out[out.length - 1][1] - e[1]) < 0.4) out.pop();
    out.push(e.slice());
  } else put(e[0], e[1]);
  return even(out);
}
/** Radius that a line really has beside a corner of its polygon. */
function curveR(l, x, z) {
  const { P } = l,
    i = project(l, x, z).i,
    w = 6;
  if (i < w || i > P.length - w - 2) return 0;
  const a = P[i - w],
    b = P[i],
    c = P[i + w];
  let d = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
  d -= Math.round(d / 6.2831853) * 6.2831853;
  return Math.abs(d) < 1e-3 ? 0 : (w * DS) / Math.abs(d);
}
const b2 = (r, o) => r > o.r * 1.5;
/** Points at a constant distance of about DS along a polyline; positions between vertices of the fine curve are linear (error below a millimetre). */
export function even(p, ds = DS) {
  const S = [0];
  for (let i = 1; i < p.length; i++) S.push(S[i - 1] + hyp(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const L = S[S.length - 1],
    n = Math.max(2, Math.round(L / ds)),
    o = [];
  for (let i = 0, j = 0; i <= n; i++) {
    const s = (L * i) / n;
    while (j < p.length - 2 && S[j + 1] < s) j++;
    const t = Math.max(0, Math.min(1, (s - S[j]) / (S[j + 1] - S[j] || 1)));
    o.push([lerp(p[j][0], p[j + 1][0], t), lerp(p[j][1], p[j + 1][1], t)]);
  }
  return o;
}
export function arcs(p) {
  const S = new Float64Array(p.length);
  for (let i = 1; i < p.length; i++) S[i] = S[i - 1] + hyp(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return S;
}
/** Closest point of a dense line: { s, d (signed, + left of the direction), i, dx, dz }. from / to limit the arc range. */
export function project(l, x, z, from = -1, to = 1e9) {
  let b = { d: 1e9, s: 0, i: 0 },
    bd = 1e9;
  const { P, S } = l;
  for (let i = 1; i < P.length; i++) {
    if (S[i] < from || S[i - 1] > to) continue;
    const ax = P[i - 1][0],
      az = P[i - 1][1],
      dx = P[i][0] - ax,
      dz = P[i][1] - az,
      l2 = dx * dx + dz * dz || 1e-9,
      t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)),
      qx = x - ax - dx * t,
      qz = z - az - dz * t,
      d = hyp(qx, qz);
    if (d < bd) {
      bd = d;
      const m = Math.sqrt(l2);
      b = { d: (qx * dz - qz * dx) / m >= 0 ? d : -d, s: S[i - 1] + m * t, i: i - 1, dx: dx / m, dz: dz / m };
    }
  }
  return b;
}
/** Position and heading at arc position s. */
export function at(l, s) {
  const { P, S } = l,
    n = P.length,
    L = S[n - 1];
  if (l.closed) s = ((s % L) + L) % L;
  let a = 0,
    b = n - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (S[m] <= s) a = m;
    else b = m;
  }
  const k = (s - S[a]) / (S[a + 1] - S[a] || 1),
    dx = P[a + 1][0] - P[a][0],
    dz = P[a + 1][1] - P[a][1],
    m = hyp(dx, dz) || 1;
  return { x: P[a][0] + dx * k, z: P[a][1] + dz * k, dx: dx / m, dz: dz / m, i: a };
}
/** Straight parts: heading changes by less than 1 mrad over 20 m. */
function straights(l) {
  const { P, S, closed } = l,
    n = P.length,
    w = 2,
    o = [],
    h = (i) => Math.atan2(P[i + 1][1] - P[i][1], P[i + 1][0] - P[i][0]),
    H = P.slice(1).map((_, i) => h(i)),
    get = (i) => (closed ? H[(i + H.length) % H.length] : H[Math.max(0, Math.min(H.length - 1, i))]);
  let a = -1;
  for (let i = 0; i < n; i++) {
    let d = get(i + w - 1) - get(i - w);
    d -= Math.round(d / 6.2831853) * 6.2831853;
    const ok = Math.abs(d) < 1e-3;
    if (ok && a < 0) a = i;
    if (a >= 0 && (!ok || i === n - 1)) {
      const b = ok ? i : i - 1;
      if (S[b] - S[a] > 40) o.push([S[a], S[b]]);
      a = -1;
    }
  }
  return o;
}

/** Half width that a line needs: open track with its walls, or a station. */
export const openHalf = (kind, tracks) => trackOffsets(kind, tracks)[0] + 2.5;
export const staHalf = (kind, tracks, q) =>
  Math.max(q.width / 2, stationOffsets(kind, tracks, q)[0] + (q.platform === 'island' ? kindOf(kind).out : 0)) + 0.4;

const box = (a, w, closed) => {
  const n = a.length,
    h = Math.max(1, Math.round(w / 2)),
    o = new Float64Array(n),
    at = (i) => (closed ? a[((i % (n - 1)) + n - 1) % (n - 1)] : a[Math.max(0, Math.min(n - 1, i))]);
  let s = 0;
  for (let i = -h; i <= h; i++) s += at(i);
  for (let i = 0; i < n; i++) {
    o[i] = s / (2 * h + 1);
    s += at(i + h + 1) - at(i - h);
  }
  return o;
};
const dilate = (a, w, closed) => {
  const n = a.length,
    h = Math.round(w),
    o = new Float64Array(n),
    at = (i) => (closed ? a[((i % (n - 1)) + n - 1) % (n - 1)] : i < 0 || i >= n ? -1e9 : a[i]);
  for (let i = 0; i < n; i++) {
    let m = -1e9;
    for (let k = -h; k <= h; k += 2) m = Math.max(m, at(i + k));
    o[i] = Math.max(m, at(i + h), a[i]);
  }
  return o;
};
const EASE = 230; // metres of the two moving averages that bring a line from its open position to the wide one beside a station

/** All lines of the plan. */
export function alignRails(R = PLAN.RAIL, BUNDLES = PLAN.RAIL_BUNDLES || []) {
  const km = (p) => [p[0] * 1000, p[1] * 1000, p[2], p[3]],
    out = [],
    by = new Map();
  for (const r of R) {
    if (!r.path) continue;
    const o = alignOf(r.kind),
      l = { ...r, tracks: r.tracks || 2, warn: [], fol: [] };
    let V = [];
    for (const q of r.path) {
      if (Array.isArray(q)) {
        V.push(km(q));
        continue;
      }
      // follow another line: its tangents and curves are taken over at a constant distance, the exact distance is set below
      const p = by.get(q.on),
        a = project(p, q.from[0] * 1000, q.from[1] * 1000),
        b = project(p, q.to[0] * 1000, q.to[1] * 1000),
        back = b.s < a.s,
        bun = BUNDLES.find((w) => w.on === q.on && w.side === q.side) || { order: [r.id] },
        f = { p, a, b, back, side: q.side, bun, r: [q.r0, q.r1] };
      f.off = bundleOffset(p, bun, l, f, by, R);
      l.fol.push(f);
      const pt = (s) => {
          const c = at(p, s),
            d = f.off[c.i] * q.side;
          return [c.x + c.dz * d, c.z - c.dx * d];
        },
        sa = Math.min(a.s, b.s),
        sb = Math.max(a.s, b.s),
        W = [],
        mid = p.pis.filter((c) => c.s > sa + 1 && c.s < sb - 1).sort((u, v) => (back ? v.s - u.s : u.s - v.s)); // corners of the parent in between; a bundle never runs over the seam of a closed line
      const hold = (e, dir) => {
          const v = f.off[at(p, e).i];
          let s = e;
          while (
            Math.abs(s - e) < 900 &&
            s + dir * DS > 0 &&
            s + dir * DS < p.L &&
            Math.abs(f.off[at(p, s + dir * DS).i] - v) < 0.05 &&
            !p.pis.some((c) => Math.abs(c.s - s) < DS)
          )
            s += dir * DS;
          return s;
        },
        ha = hold(a.s, back ? -1 : 1),
        hb = hold(b.s, back ? 1 : -1),
        far = Math.abs(ha - a.s) + Math.abs(hb - b.s) < Math.abs(a.s - b.s) - 30;
      W.push([...pt(a.s), q.r0]);
      if (far) W.push([...pt(ha), 5000]);
      for (const c of mid) {
        const d = f.off[Math.min(p.P.length - 1, Math.round(c.s / DS))] * q.side,
          t = c.turn;
        W.push([
          c.x + (c.nx * d) / Math.max(0.3, Math.cos(t / 2)),
          c.z + (c.nz * d) / Math.max(0.3, Math.cos(t / 2)),
          Math.max(60, c.r + d * Math.sign(t)),
        ]);
      }
      if (far) W.push([...pt(hb), 5000]);
      W.push([...pt(b.s), q.r1]);
      f.v0 = V.length;
      V.push(...W);
      f.v1 = V.length - 1;
    }
    // corners with their normals for lines that follow this one
    let P = curveLine(V, o, !!r.closed, l.warn, r.id);
    l.P = P;
    l.S = arcs(P);
    l.L = l.S[P.length - 1];
    l.closed = !!r.closed;
    for (const f of l.fol) replace(l, f, V);
    l.pis = corners(l, V, o);
    l.str = straights(l);
    place(l, r, o);
    out.push(l);
    by.set(r.id, l);
  }
  for (const l of out) trim(l);
  return out;
}
/** Lines that do not leave the map end one turnback behind the platform of their last station. */
const EDGE = 23400,
  TAIL = 26;
export const opens = (p) => Math.abs(p[0]) > EDGE || Math.abs(p[1]) > EDGE;
function trim(l) {
  if (l.closed || !l.sta.length) return;
  const n = l.P.length - 1,
    a = l.sta[0],
    b = l.sta[l.sta.length - 1],
    lo = opens(l.P[0]) ? 0 : Math.max(0, Math.round(((a.s - a.len / 2 - TAIL) / l.L) * n)),
    hi = opens(l.P[n]) ? n : Math.min(n, Math.round(((b.s + b.len / 2 + TAIL) / l.L) * n));
  l.open0 = opens(l.P[0]);
  l.open1 = opens(l.P[n]);
  if (lo === 0 && hi === n) return;
  const s0 = l.S[lo];
  l.P = l.P.slice(lo, hi + 1);
  l.S = arcs(l.P);
  l.L = l.S[l.P.length - 1];
  for (const q of l.sta) q.s -= s0;
  l.str = l.str.map(([u, v]) => [Math.max(0, u - s0), Math.min(l.L, v - s0)]).filter(([u, v]) => v - u > 40);
}
/** Corner list of a line: position of the corner, unit normal of the bisector (left), turn angle (+ = to the right, x east z south), radius. */
function corners(l, V, o) {
  const n = V.length,
    C = [];
  for (let i = 0; i < n; i++) {
    if (!l.closed && (i === 0 || i === n - 1)) continue;
    const a = V[(i + n - 1) % n],
      b = V[i],
      c = V[(i + 1) % n],
      la = hyp(b[0] - a[0], b[1] - a[1]) || 1,
      lb = hyp(c[0] - b[0], c[1] - b[1]) || 1,
      ax = (b[0] - a[0]) / la,
      az = (b[1] - a[1]) / la,
      bx = (c[0] - b[0]) / lb,
      bz = (c[1] - b[1]) / lb,
      mx = ax + bx,
      mz = az + bz,
      m = hyp(mx, mz) || 1,
      turn = Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
    if (Math.abs(turn) < 1e-4) continue;
    C.push({
      x: b[0],
      z: b[1],
      nx: mz / m,
      nz: -mx / m,
      turn,
      r: curveR(l, b[0], b[1]) || b[2] || o.r,
      s: project(l, b[0], b[1]).s,
    });
  }
  return C;
}
/** Distance of a following line from its parent at every point of the parent: half widths of everything in between, wide beside stations, eased over a few hundred metres. */
function bundleOffset(p, bun, me, f, by, all) {
  const n = p.P.length,
    k = bun.order.indexOf(me.id),
    W = new Float64Array(n),
    own = (id) => (id === me.id ? me : by.get(id)),
    D = Math.round(EASE / DS) + 2;
  const plan = (line) => {
    const o = alignOf(line.kind);
    return (line.stations || [])
      .filter((s) => s[0])
      .map((s) => ({ ...staSpec(line, s, o), q: project(p, s[1] * 1000, s[2] * 1000) }))
      .filter((s) => Math.abs(s.q.d) < 170)
      .map((s) => ({ ...s, s: s.q.s }));
  };
  const hub = [
    ...p.sta.map((q) => [q.s, q.len]),
    ...all
      .filter((r) => r.path?.some((q) => q.on === p.id))
      .flatMap((r) => plan({ ...r, tracks: r.tracks || 2 }).map((q) => [q.s, q.len])),
  ]; // the longest platform of a hub decides how long everything stays apart
  const half = (line, q, sa, sb) => {
    const h = new Float64Array(n),
      op = openHalf(line.kind, line.tracks || 2);
    for (let i = 0; i < n; i++) if (sa === null || (p.S[i] >= sa && p.S[i] <= sb)) h[i] = op;
    const [ra, rb] = f.back ? [f.b.s, f.a.s] : [f.a.s, f.b.s];
    for (const st of q) {
      if (st.s < ra - 150 || st.s > rb + 150) continue;
      const w = staHalf(line.kind, line.tracks || 2, st),
        r = Math.max(st.len, ...hub.filter((u) => Math.abs(u[0] - st.s) < 200).map((u) => u[1])) / 2 + 70;
      for (let i = 0; i < n; i++) {
        let u = p.S[i] - st.s;
        if (p.closed) u -= Math.round(u / p.L) * p.L;
        if (Math.abs(u) <= r) h[i] = Math.max(h[i], w);
      }
    }
    return h;
  };
  const add = (h, f2) => {
    const d = dilate(h, D, p.closed);
    for (let i = 0; i < n; i++) W[i] += d[i] * f2;
  };
  add(half(p, p.sta, null), 1);
  for (let j = 0; j < k; j++) {
    const o = own(bun.order[j]);
    if (!o) continue;
    for (const g of o.fol)
      if (g.p === p && g.side === f.side) add(half(o, plan(o), Math.min(g.a.s, g.b.s), Math.max(g.a.s, g.b.s)), 2);
  }
  add(half(me, plan(me), null), 1);
  const o = box(box(W, EASE / DS, p.closed), EASE / DS, p.closed);
  // a line that leaves or joins between two widths keeps the wide distance of the station up to there
  for (const [e, dir] of [
    [f.a, f.back ? -1 : 1],
    [f.b, f.back ? 1 : -1],
  ]) {
    const i0 = Math.round((e.s / p.L) * (n - 1)),
      get = (i) => o[Math.max(0, Math.min(n - 1, i))],
      flat = Math.max(...Array.from({ length: 23 }, (_, j) => Math.abs(get(i0 + dir * j * 4) - get(i0)))) < 0.02;
    if (flat) continue;
    let i = i0;
    while (get(i + dir) > get(i) + 1e-6 && Math.abs(i - i0) < 160) i += dir;
    const v = get(i);
    for (let j = i; j !== i0 - dir * 60; j -= dir) if (j >= 0 && j < n) o[j] = Math.max(o[j], v);
  }
  return o;
}
/** Puts the following part of a line at its exact, varying distance from the parent. */
function replace(l, f, V) {
  const { p } = f,
    A = V[f.v0],
    B = V[f.v1],
    first = f.v0 === 0,
    last = f.v1 === V.length - 1;
  let a = first ? 0 : project(l, A[0], A[1]).s,
    b = last ? l.L : project(l, B[0], B[1]).s;
  const clear = (s, dir) => {
    for (let i = 0; i < 400; i++, s += dir * DS) {
      const c = at(l, s),
        q = project(p, c.x, c.z),
        e = f.off[q.i] * f.side;
      if (Math.abs(q.d - e) < 0.6 && Math.abs(q.dx * c.dz - q.dz * c.dx) < 0.004) return s;
    }
    l.warn.push(`${l.id}: no clean start beside ${p.id}`);
    return s;
  };
  if (!first) a = clear(a, 1);
  if (!last) b = clear(b, -1);
  const pa = at(l, a),
    pb = at(l, b),
    qa = project(p, pa.x, pa.z),
    qb = project(p, pb.x, pb.z);
  const s0 = qa.s,
    s1 = qb.s;
  const n = Math.max(2, Math.round(Math.abs(s1 - s0) / DS)),
    N = p.P.length - 1,
    mid = [];
  for (let i = 0; i <= n; i++) {
    const c = at(p, lerp(s0, s1, i / n)),
      t = Math.max(0, Math.min(1, hyp(c.x - p.P[c.i][0], c.z - p.P[c.i][1]) / DS)),
      h0 = nrm(p, c.i),
      h1 = nrm(p, c.i + 1),
      nx = lerp(h0[0], h1[0], t),
      nz = lerp(h0[1], h1[1], t),
      d = lerp(f.off[c.i], f.off[Math.min(N, c.i + 1)], t) * f.side;
    mid.push([c.x + nx * d, c.z + nz * d]);
  }
  // whatever small step is left at the joints fades out over 60 m
  const fix = (q, e, k) => {
    const dx = q.x - e[0],
      dz = q.z - e[1];
    for (let i = 0; i < mid.length; i++) {
      const t = Math.max(0, 1 - (k ? mid.length - 1 - i : i) / 12),
        w = t * t * (3 - 2 * t);
      mid[i][0] += dx * w;
      mid[i][1] += dz * w;
    }
  };
  if (!first) fix(pa, mid[0].slice(), 0);
  if (!last) fix(pb, mid[mid.length - 1].slice(), 1);
  const P = [
    ...(first ? [] : l.P.filter((_, i) => l.S[i] < a - 1)),
    ...mid,
    ...(last ? [] : l.P.filter((_, i) => l.S[i] > b + 1)),
  ];
  l.P = even(P);
  l.S = arcs(l.P);
  l.L = l.S[l.P.length - 1];
}
/** Normal (left) at a vertex. */
function nrm(l, i) {
  const { P } = l,
    n = P.length;
  let a = P[i - 1],
    b = P[i + 1];
  if (l.closed) {
    a = P[i ? i - 1 : n - 2];
    b = P[i < n - 1 ? i + 1 : 1];
  }
  a ||= P[i];
  b ||= P[i];
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    m = hyp(dx, dz) || 1;
  return [dz / m, -dx / m];
}
/** Station record from the plan entry [name, x km, z km, { len, w, p: 'island' | 'side', sub, y }]. */
export function staSpec(r, s, o = alignOf(r.kind)) {
  const q = s[3] || {};
  return {
    name: s[0],
    len: q.len ?? r.len ?? o.len,
    width: q.w ?? r.w ?? ((r.tracks || 2) > 2 ? o.w4 || o.w : o.w),
    platform:
      r.kind === 'tram' || r.kind === 'mountain' || r.kind === 'funicular' || (r.tracks || 2) < 2
        ? 'side'
        : (q.p ?? r.p ?? 'side'),
    plan: q,
  };
}
/** Slides every station along its line until the platform and 50 m on both sides are straight. */
function place(l, r, o) {
  l.sta = [];
  const E = l.kind === 'tram' || l.kind === 'mountain' || l.kind === 'funicular' ? 6 : l.kind === 'monorail' ? 20 : 50,
    cl = l.closed ? l.L : 0,
    S = l.str.slice();
  if (cl && S.length > 1 && S[0][0] < 1 && S[S.length - 1][1] > l.L - 1) {
    const a = S.shift(),
      b = S.pop();
    S.push([b[0], a[1] + l.L]);
  }
  let prev = -1;
  for (const s of r.stations || []) {
    if (!s[0]) continue;
    const q = staSpec(r, s, o),
      c = project(l, s[1] * 1000, s[2] * 1000),
      need = q.len / 2 + E;
    let best = null,
      bd = 420;
    for (const [a, b] of S)
      for (const w of cl ? [0, cl] : [0]) {
        const ea = !cl && a < 1 ? 0 : need,
          eb = !cl && b > l.L - 1 ? 0 : need,
          lo = a + Math.max(ea, a < 1 && !cl ? q.len / 2 + 20 : 0),
          hi = b - Math.max(eb, b > l.L - 1 && !cl ? q.len / 2 + 20 : 0);
        if (hi < lo - 0.5) continue;
        const v = Math.max(lo, Math.min(Math.max(lo, hi), c.s + w)),
          d = Math.abs(v - c.s - w);
        if (d < bd) {
          bd = d;
          best = v;
        }
      }
    if (best === null) {
      l.warn.push(`${l.id}: no straight for ${s[0]}`);
      best = c.s;
      q.bent = 1;
    } else if (bd > 250) l.warn.push(`${l.id}: ${s[0]} moved ${bd.toFixed(0)} m`);
    if (cl) best = ((best % cl) + cl) % cl;
    if (Math.abs(c.d) > 150) l.warn.push(`${l.id}: ${s[0]} lies ${Math.abs(c.d).toFixed(0)} m beside the line`);
    if (best <= prev && !cl) l.warn.push(`${l.id}: ${s[0]} out of order`);
    prev = best;
    const e = at(l, best);
    l.sta.push({ ...q, s: best, x: e.x, z: e.z, yaw: Math.atan2(e.dx, e.dz) });
  }
  if (cl) l.sta.sort((a, b) => a.s - b.s);
}
