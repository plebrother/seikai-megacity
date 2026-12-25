// Shared tools of the structures layer: road frames, profile sweeps, small solids and what lies around in the tile.
// Lateral offsets d are metres left of the a->b heading (negative = right), heights are relative to the road surface.
import { edgeRibbon } from '../../core/ribbon.js';
import { triangulate, inPoly } from '../../core/geo.js';
import { ROADS as R, ZONES as Z, TILE, roadWidth, ROAD_LIST } from '../../core/constants.js';
import { openGround, groundAt } from '../../core/ground.js';
import { hashStr, hashN } from '../../core/rng.js';

export const C = {
  concrete: 0xcbd3da,
  parapet: 0xdde2e5,
  soffit: 0xc0c9d2,
  pier: 0xc6ced6,
  foot: 0xb4bec8,
  dark: 0x7d8a9b,
  steel: 0xb3c0cc,
  white: 0xf4f5f3,
  yellow: 0xf2c33c,
  asphalt: 0x8f97a3,
  glass: 0xbfe2ee,
  green: 0x3f9a6a,
  stone: 0xc9c6bb,
  stoneD: 0xb0aea6,
  red: 0xd2452f,
};
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------------------------------------------ frames
// A frame is a chain of cross sections: position p, lateral vector v (left, mitred) and arc position s. p + v * d is linear
// between sections, so everything placed with it sits exactly on the edge of the road ribbon.
export function frameOf(p, n) {
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]));
  return { p, v: n.map((q) => [q[0] * q[2], q[1] * q[2]]), s, L: s[s.length - 1] };
}
export function frame(e) {
  const rb = edgeRibbon(e);
  return rb && rb.p.length > 1 ? frameOf(rb.p, rb.n) : null;
}
/** Section at arc position s. Outside [0, L] the last chord is prolonged. */
export function at(f, s) {
  const n = f.p.length;
  let i = 1;
  while (i < n - 1 && f.s[i] < s) i++;
  const l = f.s[i] - f.s[i - 1] || 1,
    k = (s - f.s[i - 1]) / l,
    c = clamp(k, 0, 1),
    a = f.p[i - 1],
    b = f.p[i],
    A = f.v[i - 1],
    B = f.v[i],
    dx = (b[0] - a[0]) / l,
    dz = (b[2] - a[2]) / l;
  return {
    s,
    x: a[0] + (b[0] - a[0]) * k,
    y: a[1] + (b[1] - a[1]) * k,
    z: a[2] + (b[2] - a[2]) * k,
    vx: lerp(A[0], B[0], c),
    vz: lerp(A[1], B[1], c),
    dx,
    dz,
    gy: (b[1] - a[1]) / l,
    yaw: Math.atan2(dx, dz),
  };
}
export const pos = (f, s, d, dy = 0) => {
  const q = at(f, s);
  return [q.x + q.vx * d, q.y + dy, q.z + q.vz * d];
};
/** Frame with sections at the given arc positions (sorted, within the frame). */
export function pick(f, list) {
  const q = list.map((s) => at(f, s));
  return {
    p: q.map((a) => [a.x, a.y, a.z]),
    v: q.map((a) => [a.vx, a.vz]),
    s: list.slice(),
    L: list[list.length - 1] - list[0],
    s0: list[0],
  };
}
/** Part between s0 and s1: keeps the original sections, adds more so that none is longer than `step`, plus the positions in `extra`. */
export function cut(f, s0 = 0, s1 = f.L, step = 1e9, extra = []) {
  const k = [s0, s1, ...f.s, ...extra].filter((s) => s >= s0 - 1e-6 && s <= s1 + 1e-6).sort((a, b) => a - b),
    o = [];
  for (const s of k) {
    if (o.length && s - o[o.length - 1] < 0.02) {
      if (s === s1) o[o.length - 1] = o.length > 1 ? s1 : o[o.length - 1];
      continue;
    }
    if (o.length) {
      const a = o[o.length - 1],
        n = Math.ceil((s - a) / step);
      for (let i = 1; i < n; i++) o.push(a + ((s - a) * i) / n);
    }
    o.push(s);
  }
  if (o.length < 2) o.push(s1 > o[0] ? s1 : o[0] + 0.02);
  return pick(f, o);
}

// ------------------------------------------------------------------------------------------------ geometry
const P3 = (f, i, q) => [f.p[i][0] + f.v[i][0] * q[0], f.p[i][1] + q[1], f.p[i][2] + f.v[i][1] * q[0]];
/** Sweeps a profile [[d, y]...] (or a function section -> profile) along a frame. Looking along the heading the profile runs
 *  counter-clockwise around the solid: up on the right side, left over the top, down on the left side, back underneath. */
export function sweep(mb, f, prof) {
  const fn = typeof prof === 'function',
    P = fn ? f.p.map((_, i) => prof(i)) : null,
    m = (fn ? P[0] : prof).length;
  for (let i = 1; i < f.p.length; i++) {
    const s0 = f.s[i - 1],
      s1 = f.s[i];
    if (s1 - s0 < 1e-3) continue;
    const A = fn ? P[i - 1] : prof,
      B = fn ? P[i] : prof;
    for (let k = 1; k < m; k++) {
      const a = A[k - 1],
        b = A[k],
        c = B[k - 1],
        d = B[k];
      if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 1e-3 && Math.abs(c[0] - d[0]) + Math.abs(c[1] - d[1]) < 1e-3)
        continue;
      const j = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]) ? 1 : 0;
      mb.quad(P3(f, i - 1, a), P3(f, i, c), P3(f, i, d), P3(f, i - 1, b), [
        [s0, a[j]],
        [s1, c[j]],
        [s1, d[j]],
        [s0, b[j]],
      ]);
    }
  }
}
/** Rectangular bar along the frame, dR < dL. faces: l r t b (left, right, top, bottom), e = both end caps. */
export function bar(mb, f, dR, dL, y0, y1, faces = 'lrtb') {
  if (faces.includes('r'))
    sweep(mb, f, [
      [dR, y0],
      [dR, y1],
    ]);
  if (faces.includes('t'))
    sweep(mb, f, [
      [dR, y1],
      [dL, y1],
    ]);
  if (faces.includes('l'))
    sweep(mb, f, [
      [dL, y1],
      [dL, y0],
    ]);
  if (faces.includes('b'))
    sweep(mb, f, [
      [dL, y0],
      [dR, y0],
    ]);
  if (faces.includes('e')) {
    const q = [
      [dR, y0],
      [dR, y1],
      [dL, y1],
      [dL, y0],
    ];
    cap(mb, f, 0, q, -1);
    cap(mb, f, f.p.length - 1, q, 1);
  }
}
/** Profile of the left side ([outward distance, y] beyond offset `base`) turned into sweep order for side 1 (left) or -1 (right). */
export const mirror = (prof, side, base) =>
  side > 0 ? prof.map((q) => [base + q[0], q[1]]) : prof.map((q) => [-base - q[0], q[1]]).reverse();
/** Closes a section: polygon [[d, y]...] at section i, facing along (dir 1) or against (-1) the heading. */
/** out: metres the end face stands in front of the section (keeps it out of the plane of a wall that begins there). */
export function cap(mb, f, i, poly, dir, out = 0) {
  const j = i > 0 ? i : 1,
    hx = f.p[j][0] - f.p[j - 1][0],
    hz = f.p[j][2] - f.p[j - 1][2],
    Q = poly.map((q) => P3(f, i, q));
  if (out) {
    const l = (Math.hypot(hx, hz) || 1) / (out * dir);
    for (const q of Q) {
      q[0] += hx / l;
      q[2] += hz / l;
    }
  }
  for (const [a, b, c] of triangulate(poly)) {
    const A = Q[a],
      B = Q[b],
      D = Q[c],
      ny = (B[1] - A[1]) * (D[2] - A[2]) - (B[2] - A[2]) * (D[1] - A[1]),
      nz = (B[0] - A[0]) * (D[1] - A[1]) - (B[1] - A[1]) * (D[0] - A[0]),
      u = [a, b, c].map((k) => poly[k]);
    if ((ny * hx + nz * hz) * dir > 0) mb.tri(A, B, D, u);
    else mb.tri(A, D, B, [u[0], u[2], u[1]]);
  }
}
/** Runs fn in a local system at section q: +x = left, +z = heading, y = 0 at height y (default road surface). */
export function local(mb, q, fn, y = q.y, d = 0) {
  mb.push()
    .translate(q.x + q.vx * d, y, q.z + q.vz * d)
    .rotateY(q.yaw);
  fn();
  mb.pop();
}
/** Prism along local z from an (x, y) outline that runs counter-clockwise seen from +z. skip(k): leaves out the rim face of edge k. */
export function extrude(mb, pts, z0, z1, { front = true, back = true, skip } = {}) {
  if (front || back)
    for (const [a, b, c] of triangulate(pts)) {
      const A = pts[a],
        B = pts[b],
        D = pts[c],
        pos_ = (B[0] - A[0]) * (D[1] - A[1]) - (B[1] - A[1]) * (D[0] - A[0]) > 0,
        [p, q, r] = pos_ ? [A, B, D] : [A, D, B];
      if (front) mb.tri([p[0], p[1], z1], [q[0], q[1], z1], [r[0], r[1], z1]);
      if (back) mb.tri([p[0], p[1], z0], [r[0], r[1], z0], [q[0], q[1], z0]);
    }
  for (let k = 0; k < pts.length; k++) {
    if (skip?.(k)) continue;
    const a = pts[k],
      b = pts[(k + 1) % pts.length];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-3) continue;
    mb.quad([a[0], a[1], z1], [a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1]);
  }
}
/** Member in the vertical plane of the road: path [[s, y]...] (y above the road), between offsets d0 < d1, thickness h (number or fn(j)). */
export function member(mb, f, path, d0, d1, h, { ends = true, faces = 'lrtb' } = {}) {
  const n = path.length,
    H = typeof h === 'function' ? h : () => h,
    Q = path.map((q, j) => {
      const a = path[Math.max(0, j - 1)],
        b = path[Math.min(n - 1, j + 1)];
      let ts = b[0] - a[0],
        ty = b[1] - a[1];
      const l = Math.hypot(ts, ty) || 1;
      ts /= l;
      ty /= l;
      const k = H(j) / 2,
        base = at(f, q[0]).y,
        yy = (s) => base + (at(f, s).y - base);
      const T = [q[0] - ty * k, q[1] + ts * k],
        B = [q[0] + ty * k, q[1] - ts * k],
        w = (o, d) => {
          const g = at(f, o[0]);
          return [g.x + g.vx * d, yy(o[0]) + o[1], g.z + g.vz * d];
        };
      return { T0: w(T, d0), T1: w(T, d1), B0: w(B, d0), B1: w(B, d1), s: q[0] + q[1] * 0.001, k };
    });
  let acc = 0;
  for (let j = 1; j < n; j++) {
    const a = Q[j - 1],
      b = Q[j],
      l = Math.hypot(path[j][0] - path[j - 1][0], path[j][1] - path[j - 1][1]),
      u0 = acc,
      u1 = (acc += l),
      W = d1 - d0,
      uv = (w0, w1) => [
        [u0, w0],
        [u1, w0],
        [u1, w1],
        [u0, w1],
      ];
    if (faces.includes('t')) mb.quad(a.T0, b.T0, b.T1, a.T1, uv(0, W));
    if (faces.includes('b')) mb.quad(a.B1, b.B1, b.B0, a.B0, uv(W, 0));
    if (faces.includes('l')) mb.quad(a.T1, b.T1, b.B1, a.B1, uv(a.k, -a.k));
    if (faces.includes('r')) mb.quad(a.B0, b.B0, b.T0, a.T0, uv(-a.k, a.k));
  }
  if (ends) {
    const a = Q[0],
      b = Q[n - 1];
    mb.quad(a.B1, a.B0, a.T0, a.T1);
    mb.quad(b.B0, b.B1, b.T1, b.T0);
  }
}
/** Vertical prism with chamfered corners (half sizes a, b; chamfer c) in local space, optionally tapered to a1, b1 at the top. */
export function octa(mb, cx, cz, a, b, c, y0, y1, { a1 = a, b1 = b, top = false } = {}) {
  const ring = (p, q) => {
      const k = Math.min(c, p * 0.8, q * 0.8);
      return [
        [-p + k, q],
        [p - k, q],
        [p, q - k],
        [p, -q + k],
        [p - k, -q],
        [-p + k, -q],
        [-p, -q + k],
        [-p, q - k],
      ];
    },
    A = ring(a, b),
    B = ring(a1, b1);
  let u = 0;
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8,
      p = A[i],
      q = A[j],
      r = B[j],
      s = B[i],
      l = Math.hypot(p[0] - q[0], p[1] - q[1]);
    mb.quad(
      [cx + p[0], y0, cz + p[1]],
      [cx + q[0], y0, cz + q[1]],
      [cx + r[0], y1, cz + r[1]],
      [cx + s[0], y1, cz + s[1]],
      [
        [u, y0],
        [u + l, y0],
        [u + l, y1],
        [u, y1],
      ],
    );
    u += l;
  }
  if (top)
    for (let i = 1; i < 7; i++)
      mb.tri(
        [cx + B[0][0], y1, cz + B[0][1]],
        [cx + B[i][0], y1, cz + B[i][1]],
        [cx + B[i + 1][0], y1, cz + B[i + 1][1]],
      );
}

// ------------------------------------------------------------------------------------------------ tubes
/** Is a tunnel edge of a main road the covered part of an underpass? It gets a flat concrete box: CLEAR.road + DECK.road leave no height for a vault. */
export const isBox = (e) => e.cls >= R.TRUNK && e.lvl < 0;
/** Clear section of a tube: half widths left and right, springing height, crown height. Expressway vaults are flat enough to pass below a street as well. */
export const bore = (e, box = isBox(e)) => {
  const w = (h, sw) => h + (sw > 0 ? 0.05 : box ? 0.35 : 0.85),
    o = { l: w(e.hL, e.swL), r: w(e.hR, e.swR) };
  return box
    ? { ...o, y: 5.25, top: 5.25, box }
    : { ...o, y: 3.1, top: clamp((e.hL + e.hR) * 0.28 + 3.4, 5.4, e.cls <= R.RAMP ? 6.1 : 8.4), box };
};
export const WALL = 0.5,
  ROOF = 0.55; // thickness of the shell beside and above the lining

// ------------------------------------------------------------------------------------------------ surroundings
const ok1 = (v) => Number.isFinite(v) && Math.abs(v) < 1e5,
  fin = (q) => Array.isArray(q) && ok1(q[0]) && ok1(q[1]) && ok1(q[2]),
  list = (v) => (Array.isArray(v) ? v : []),
  num = (v, lo = 0, hi = 1e5) => (Number.isFinite(v) ? clamp(v, lo, hi) : 0);
/** Copy of an edge with every field this layer needs, or null when the record is unusable. */
export function sane(e) {
  if (!e || !Array.isArray(e.p) || e.p.length < 2 || !e.p.every(fin) || !ROAD_LIST[e.cls]) return null;
  const vec = (v) => (Array.isArray(v) && ok1(v[0]) && ok1(v[1]) && Math.hypot(v[0], v[1]) > 0.5 ? v : undefined),
    w = num(e.w, 0, 90) > 0.5 ? num(e.w, 0, 90) : roadWidth(e.cls, num(e.lf, 0, 6), num(e.lb, 0, 6), num(e.med, 0, 40)),
    text = (v) => (typeof v === 'string' ? v : '');
  const o = {
    ...e,
    w,
    swL: num(e.swL, 0, 30),
    swR: num(e.swR, 0, 30),
    med: num(e.med, 0, 40),
    ta: num(e.ta),
    tb: num(e.tb),
    lvl: num(e.lvl, -3, 4),
    br: text(e.br),
    nm: text(e.nm),
    id: num(e.id, 0, 4e9),
    ja: vec(e.ja),
    jb: vec(e.jb),
    op: list(e.op).filter((q) => Array.isArray(q) && q.slice(0, 3).every(Number.isFinite)),
  };
  o.hL = w / 2 + o.swL;
  o.hR = w / 2 + o.swR;
  o.yL = o.swL > 0 ? 0.15 : 0;
  o.yR = o.swR > 0 ? 0.15 : 0;
  return o;
}
/** The same for a node: finite position, usable arms, polygons of at least three corners. */
function saneNode(n) {
  if (!n || !ok1(n.x) || !ok1(n.y) || !ok1(n.z)) return null;
  const ring = (p) => list(p).length > 2 && p.every((q) => Array.isArray(q) && ok1(q[0]) && ok1(q[1]));
  return {
    ...n,
    poly: ring(n.poly) ? n.poly : null,
    gore: list(n.gore).filter(ring),
    arms: list(n.arms)
      .filter(
        (a) => a && ok1(a.dx) && ok1(a.dz) && Math.hypot(a.dx, a.dz) > 0.5 && num(a.w, 0, 90) > 0.5 && ROAD_LIST[a.cls],
      )
      .map((a) => ({
        ...a,
        w: num(a.w, 0, 90),
        swL: num(a.swL, 0, 30),
        swR: num(a.swR, 0, 30),
        t: num(a.t, 0, 300),
        med: num(a.med, 0, 40),
        st: typeof a.st === 'string' ? a.st : '',
      })),
  };
}
/** A node whose own edges all end somewhere else is a data error: nothing may be built around it. */
const placed = (n, byId) => {
  const own = n.arms.filter((a) => byId.has(a.e));
  return (
    !own.length ||
    own.some((a) => {
      const p = byId.get(a.e).p,
        q = a.end ? p[p.length - 1] : p[0];
      return Math.hypot(q[0] - n.x, q[2] - n.z) < a.t + 12 && Math.abs(q[1] - n.y) < 8;
    })
  );
};
const segDist = (x, z, a, b) => {
  const dx = b[0] - a[0],
    dz = b[2] - a[2],
    l2 = dx * dx + dz * dz || 1,
    t = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / l2, 0, 1),
    px = a[0] + dx * t,
    pz = a[2] + dz * t;
  return [Math.hypot(x - px, z - pz), a[1] + (b[1] - a[1]) * t];
};
const cache = new WeakMap();
/** Everything the piers and walls must know about the tile. Built from tile-wide data only, so that every level of detail and
 *  every quadrant comes to the same result. t.meta.near may hold edges of neighbour tiles (same format), they are respected too. */
export function around(t) {
  let A = cache.get(t.meta);
  if (A) return A;
  const edges = [],
    byId = new Map();
  for (const r of [...list(t.meta.edges), ...list(t.meta.near)]) {
    const e = sane(r);
    if (e && !byId.has(e.id)) {
      byId.set(e.id, e);
      edges.push(e);
    }
  }
  const nodes = list(t.meta.nodes)
      .map(saneNode)
      .filter((n) => n && placed(n, byId)),
    node = new Map(nodes.map((n) => [n.id, n])),
    banks = list(t.meta.banks)
      .filter((r) => list(r?.p).length > 1)
      .map((r) => r.p.filter((q) => q && ok1(q.x) && ok1(q.z) && ok1(q.w) && ok1(q.level))),
    H = t.h,
    x0 = t.ox - 10,
    z0 = t.oz - 10,
    x1 = t.ox + TILE + 10,
    z1 = t.oz + TILE + 10;
  const up = edges.filter((e) => e.st === 'V' || e.st === 'B'),
    low = edges.filter((e) => e.st === 'G' || e.st === 'U'),
    decks = up.map((e) => ({ e, f: frame(e) })).filter((q) => q.f);
  for (const q of decks) q.f.box = boxOf(q.f, 30);
  const obst = [],
    tubes = edges
      .filter((e) => e.st === 'T')
      .map((e) => ({ b: bore(e), f: frame(e) }))
      .filter((q) => q.f);
  for (const e of edges)
    for (let i = 1; i < e.p.length; i++)
      obst.push({
        a: e.p[i - 1],
        b: e.p[i],
        e,
        half: e.w / 2,
        ext: Math.max(e.hL, e.hR),
        tube: e.st === 'T',
        up: e.st === 'V' || e.st === 'B',
        cut: e.st === 'U',
      });
  for (const n of nodes)
    for (const a of n.arms)
      if (!byId.has(a.e) && a.st !== 'T')
        obst.push({
          a: [n.x, n.y, n.z],
          b: [n.x + a.dx * 70, n.y, n.z + a.dz * 70],
          e: a,
          half: a.w / 2,
          ext: a.w / 2 + Math.max(a.swL, a.swR),
          up: a.st === 'V' || a.st === 'B',
          cut: a.st === 'U',
        }); // roads that the neighbour tile owns: their first metres are known from the arm
  for (const r of list(t.meta.rail)) {
    if (!r || !Array.isArray(r.p) || r.st === 'T') continue;
    const h = (num(r.tracks, 0, 12) || 2) * 2 + 1.2;
    for (let i = 1; i < r.p.length; i++)
      if (fin(r.p[i]) && fin(r.p[i - 1]))
        obst.push({ a: r.p[i - 1], b: r.p[i], half: h, ext: h, up: r.st !== 'G', rail: true });
  }
  const polys = nodes.filter((n) => n.poly).map((n) => ({ poly: n.poly, y: n.y, x: n.x, z: n.z }));
  const yards = list(t.meta.ground)
    .filter((g) => g && ok1(g.x) && ok1(g.z) && list(g.p).length > 8 && g.p.every(ok1))
    .map((g) => {
      let a = 1e9,
        b = 1e9,
        c = -1e9,
        d = -1e9;
      for (let i = 0; i < g.p.length; i += 3) {
        const x = g.x + g.p[i] / 100,
          z = g.z + g.p[i + 1] / 100;
        a = Math.min(a, x);
        b = Math.min(b, z);
        c = Math.max(c, x);
        d = Math.max(d, z);
      }
      return { g, a, b, c, d, o: null };
    });
  const inside = (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1;
  A = {
    meta: t.meta,
    edges,
    byId,
    own: new Set(list(t.meta.edges).map((e) => e?.id)),
    node,
    decks,
    obst,
    polys,
    inside,
    height: (x, z) => H.at(x, z),
    /** Height of the paved or planted block ground at (x, z), NaN where there is none. */
    yard(x, z) {
      for (const q of yards) {
        if (x < q.a || x > q.c || z < q.b || z > q.d) continue;
        const y = groundAt((q.o ||= openGround(q.g)), x, z);
        if (Number.isFinite(y)) return y;
      }
      return NaN;
    },
    /** Ground under (x, z): { y, sure, road }. Outside the height samples of the tile the nearest ground road is the best guess. */
    ground(x, z) {
      let road = null,
        bd = 1e9;
      for (const e of low)
        for (let i = 1; i < e.p.length; i++) {
          const [d, y] = segDist(x, z, e.p[i - 1], e.p[i]);
          if (d < bd) {
            bd = d;
            road = { y, d, e };
          }
        }
      if (inside(x, z)) {
        let y = H.at(x, z);
        const on = road && road.e.st === 'G' && bd < Math.max(road.e.hL, road.e.hR);
        if (on) y = Math.max(y, road.y);
        else {
          const b = this.yard(x, z);
          if (b > y) y = b;
        }
        return { y, sure: true, road: on ? road : null };
      }
      return { y: road && bd < 90 ? road.y - 0.35 : H.at(clamp(x, x0, x1), clamp(z, z0, z1)), sure: false, road: null };
    },
    /** Water at (x, z): { level, dx, dz } or null; dx, dz = stream direction (0, 0 when standing). */
    water(x, z) {
      let b = null,
        bd = 1e9;
      for (const r of banks)
        for (let i = 1; i < r.length; i++) {
          const p = r[i - 1],
            q = r[i],
            dx = q.x - p.x,
            dz = q.z - p.z,
            l = Math.hypot(dx, dz) || 1,
            k = clamp(((x - p.x) * dx + (z - p.z) * dz) / (l * l), 0, 1),
            d = Math.hypot(x - p.x - dx * k, z - p.z - dz * k) - lerp(p.w, q.w, k) / 2;
          if (d < bd) {
            bd = d;
            b = { level: lerp(p.level, q.level, k), dx: dx / l, dz: dz / l };
          }
        }
      if (b && bd < 3) return b;
      if (!inside(x, z)) return null;
      const h = H.at(x, z);
      if (h < -0.4) return { level: 0, dx: 0, dz: 0 };
      if (t.zone(x, z) === Z.WATER) return { level: Math.max(0, h + 1.2), dx: 0, dz: 0 };
      return null;
    },
    /** Height of the roof of a tunnel tube at (x, z), -1e9 where there is none: walls and piers end on it. */
    tubeTop(x, z) {
      let y = -1e9;
      for (const { b, f } of tubes)
        for (let i = 1; i < f.p.length; i++) {
          const p = f.p[i - 1],
            q = f.p[i],
            dx = q[0] - p[0],
            dz = q[2] - p[2],
            l = Math.hypot(dx, dz) || 1,
            s = ((x - p[0]) * dx + (z - p[2]) * dz) / l;
          if (s < -1 || s > l + 1) continue;
          const w = ((x - p[0]) * dz - (z - p[2]) * dx) / l;
          if (w < b.l + WALL && w > -b.r - WALL)
            y = Math.max(y, p[1] + ((q[1] - p[1]) * clamp(s, 0, l)) / l + b.top + ROOF);
        }
      return y;
    },
    zone: (x, z) => t.zone(clamp(x, t.ox + 1, t.ox + TILE - 1), clamp(z, t.oz + 1, t.oz + TILE - 1)),
    /** Is there a deck of another edge (not e) at the height y around (x, z)? */
    covered(e, x, z, y) {
      return decks.some(({ e: o, f }) => {
        const B = f.box;
        if (o === e || x < B[0] || x > B[2] || z < B[1] || z > B[3]) return false;
        for (let i = 1; i < f.p.length; i++) {
          const a = f.p[i - 1],
            b = f.p[i],
            dx = b[0] - a[0],
            dz = b[2] - a[2],
            l = Math.hypot(dx, dz) || 1,
            s = ((x - a[0]) * dx + (z - a[2]) * dz) / l;
          if (s < 0 || s > l) continue;
          const w = ((x - a[0]) * dz - (z - a[2]) * dx) / l;
          if (w < o.hL - 0.05 && w > 0.05 - o.hR && Math.abs(a[1] + ((b[1] - a[1]) * s) / l - y) < 1.4) return true;
        }
        return false;
      });
    },
    /** Decks met by the lateral line through section q: [{ e, d (centre offset), a, b (interval), y, cos }] sorted by offset. */
    across(q, reach = 45) {
      const n = Math.hypot(q.vx, q.vz) || 1,
        nx = q.vx / n,
        nz = q.vz / n,
        o = [];
      for (const { e, f } of decks) {
        const B = f.box;
        if (q.x < B[0] - reach || q.x > B[2] + reach || q.z < B[1] - reach || q.z > B[3] + reach) continue;
        for (let i = 1; i < f.p.length; i++) {
          const a = f.p[i - 1],
            b = f.p[i],
            ha = (a[0] - q.x) * nz * -1 + (a[2] - q.z) * nx,
            hb = (b[0] - q.x) * nz * -1 + (b[2] - q.z) * nx;
          if (ha * hb > 0 || ha === hb) continue;
          const k = ha / (ha - hb);
          if (k === 1 && i < f.p.length - 1) continue;
          const x = lerp(a[0], b[0], k),
            z = lerp(a[2], b[2], k),
            d = (x - q.x) * nx + (z - q.z) * nz;
          if (Math.abs(d) > reach) continue;
          const l = f.s[i] - f.s[i - 1] || 1,
            cos = ((b[0] - a[0]) * nz * -1 + (b[2] - a[2]) * nx) / l,
            w = 1 / Math.max(0.3, Math.abs(cos));
          const fw = cos > 0;
          o.push({
            e,
            d,
            a: d - (fw ? e.hR : e.hL) * w,
            b: d + (fw ? e.hL : e.hR) * w,
            y: lerp(a[1], b[1], k),
            cos,
            s: lerp(f.s[i - 1], f.s[i], k),
          });
          break;
        }
      }
      return o.sort((a, b) => a.d - b.d);
    },
    holes: list(t.meta.holes)
      .map((h) => (Array.isArray(h) ? h : h?.poly || h?.p))
      .filter((h) => list(h).length > 2 && h.every((q) => Array.isArray(q) && ok1(q[0]) && ok1(q[1]))),
  };
  cache.set(t.meta, A);
  return A;
}
function boxOf(f, m) {
  let a = 1e9,
    b = 1e9,
    c = -1e9,
    d = -1e9;
  for (const p of f.p) {
    a = Math.min(a, p[0]);
    b = Math.min(b, p[2]);
    c = Math.max(c, p[0]);
    d = Math.max(d, p[2]);
  }
  return [a - m, b - m, c + m, d + m];
}

/** What an end of an edge rests on: 'land' (ground road, trench or tunnel goes on), 'air' (another deck goes on), 'end' (nothing) or '' (the node belongs to another tile). */
export function endOf(A, e, end) {
  const n = A.node.get(end ? e.b : e.a);
  if (!n) return '';
  const arms = n.arms.filter((a) => a.e !== e.id);
  return !arms.length ? 'end' : arms.some((a) => 'GTU'.includes(a.st || '-')) ? 'land' : 'air';
}
/** Is the side of a ground road at arc position s (from the start of the drawn part) bordered by a levelled block? Contract of gen stage 55: gl / gr = 1 or [[from, to]...] along the centre line. */
export const levelled = (e, side, s) => {
  const g = side > 0 ? e.gl : e.gr;
  return (
    g === 1 || (Array.isArray(g) && g.some((q) => Array.isArray(q) && s + e.ta > q[0] - 0.4 && s + e.ta < q[1] + 0.4))
  );
};
const RIBS = new Set(['arch', 'truss', 'cable']); // bridges with something standing beside the deck
/** Can a column of half size r stand at (x, z) below height y? Carriageways, tracks, lower decks and junctions are taboo, wide medians are not. */
export function free(near, polys, x, z, r, y) {
  for (const o of near) {
    const [d, oy] = segDist(x, z, o.a, o.b);
    if (oy > (o.rail ? y + 1 : y - 2.5)) continue;
    if (o.tube) {
      if (d < o.ext + r + 1.6) return false;
    } else if (o.up || o.rail) {
      if (d < o.ext + r + (RIBS.has(o.e?.br) ? 2.2 : 0.7)) return false;
    } else if (o.cut) {
      if (d < o.ext + r + 1.6) return false;
    } else if (d < o.half + r + 0.35 && !(o.e.med >= 2 && d < o.e.med / 2 - r - 0.12)) return false;
  }
  for (const q of polys) if (inPoly(q.poly, x, z) || edgeDist(q.poly, x, z) < r + 0.35) return false;
  return true;
}
const edgeDist = (P, x, z) => {
  let b = 1e9;
  for (let i = 0; i < P.length; i++) {
    const a = P[i],
      c = P[(i + 1) % P.length];
    b = Math.min(b, segDist(x, z, [a[0], 0, a[1]], [c[0], 0, c[1]])[0]);
  }
  return b;
};
export const nearTo = (A, x, z, r) => ({
  near: A.obst.filter((o) => segDist(x, z, o.a, o.b)[0] < r + o.ext),
  polys: A.polys.filter((q) => Math.hypot(q.x - x, q.z - z) < r + 30),
});

/** Test (x, z, r) => is the place within r of the corridor of another ground road or of a junction? ids: edges that do not count. */
export function roadTest(A, f, ids) {
  const B = boxOf(f, 14),
    own = new Set(ids),
    near = A.obst.filter(
      (o) =>
        !o.up &&
        !o.rail &&
        !o.tube &&
        !own.has(typeof o.e.e === 'number' ? o.e.e : o.e.id) &&
        Math.max(o.a[0], o.b[0]) + o.ext > B[0] &&
        Math.min(o.a[0], o.b[0]) - o.ext < B[2] &&
        Math.max(o.a[2], o.b[2]) + o.ext > B[1] &&
        Math.min(o.a[2], o.b[2]) - o.ext < B[3],
    ),
    polys = A.polys.filter((q) => q.x > B[0] - 30 && q.x < B[2] + 30 && q.z > B[1] - 30 && q.z < B[3] + 30);
  return (x, z, r) =>
    near.some((o) => segDist(x, z, o.a, o.b)[0] < o.ext + r) || polys.some((q) => inPoly(q.poly, x, z));
}
/** Runs of true in a boolean test sampled along [0, L]: [[s0, s1]...], ends snapped to the sampling. */
export function runs(L, step, test, min = 0) {
  const n = Math.max(1, Math.round(L / step)),
    o = [];
  let a = -1;
  for (let i = 0; i <= n; i++) {
    const on = i < n && test(((i + 0.5) * L) / n);
    if (on && a < 0) a = i;
    if (!on && a >= 0) {
      if (((i - a) * L) / n >= min || (a === 0 && i === n)) o.push([(a * L) / n, (i * L) / n]);
      a = -1;
    }
  }
  return o;
}
/** Stable number for a named road (style choice), independent of tiles. */
export const styleHash = (e, tag) => hashN(hashStr(e.nm || 'x' + e.cls), tag);
export const HOUSING = new Set([
  Z.RES_HIGH,
  Z.RES_MID,
  Z.RES_LOW,
  Z.DANCHI,
  Z.OLDTOWN,
  Z.HILLSIDE,
  Z.SUBURB,
  Z.VERTICAL,
  Z.MIXED,
  Z.CIVIC,
]);
export const WILD = new Set([Z.NONE, Z.PARK, Z.FOREST, Z.FARM, Z.RIVERSIDE, Z.WATER]);
export const isFast = (e) => e.cls === R.EXPRESSWAY || e.cls === R.RAMP;
/** Colour of laid turf that suits the ground the terrain layer paints around (x, z). */
export const grass = (A, x, z) => (A.zone(x, z) === Z.FOREST ? 0x74ac62 : 0xa0ca78);
