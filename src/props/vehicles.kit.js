// Geometry kit for vehicles.js and trucks.js: lofted shells, projected panels, wheels, limbs.
//
// Flicker safety: a body is ONE closed surface whose faces get different styles (paint, glass, lamps), so windows never lie
// on top of a wall. Everything that is added later is a solid `panel` standing at least 20 mm proud of the surface it is cast on.
// Ink lines (door gaps, bonnet) are made by giving neighbouring faces different seeds: the outline pass draws a line between
// different ids, no geometry needed.
// Tint: painted faces are white with vertex alpha 255. Everything that keeps its own colour carries alpha 254 (invisible
// difference) so that a material can skip the instance tint there; without that the colours below still read when tinted.
import { M } from '../../core/matids.js';

const KEEP = 254;
export const paint = (seed = 10, c = 0xffffff) => ({ c, s: seed, m: M.PLAIN, p: 0, a: 255 });
export const plain = (c, seed = 0, m = M.PLAIN, p = 0) => ({ c, s: seed, m, p, a: KEEP });
export const S = {
  glass: plain(0x8fc4e8, 130, M.GLASS),
  glassDark: plain(0x5f8fbe, 130, M.GLASS),
  dark: plain(0x4a5463, 160),
  trim: plain(0x586373, 160),
  under: plain(0x3f4958, 160),
  tyre: plain(0x414a58, 40),
  rim: plain(0xd3dae0, 70),
  rimGap: plain(0x6b7685, 70),
  steel: plain(0xaab5bf, 70),
  chrome: plain(0xdfe6eb, 70),
  white: plain(0xf6f4ee, 100),
  head: plain(0xfff4dc, 200, M.EMISSIVE, 70),
  tail: plain(0xf0392f, 200, M.EMISSIVE, 45),
  blink: plain(0xffa533, 220, M.EMISSIVE, 35),
  reverse: plain(0xf4f2ea, 220),
  plate: plain(0xf7f6ec, 230),
  plateKei: plain(0xf6cf45, 230),
  plateBiz: plain(0x3f8f63, 230),
  amber: plain(0xffb648, 210, M.EMISSIVE, 90),
  blue: plain(0x4a90ff, 210, M.EMISSIVE, 90),
  red: plain(0xff3b30, 210, M.EMISSIVE, 90),
  yellow: plain(0xf4c63d, 90),
  orange: plain(0xef8a3c, 90),
  redPaint: plain(0xe0463a, 90),
  bluePaint: plain(0x3f7fd0, 90),
  greenPaint: plain(0x4fa877, 90),
  wood: plain(0xb98a5e, 60),
  skin: plain(0xf2cba8, 20),
  hair: plain(0x5a4a48, 60),
  cloth: plain(0x55688a, 30),
  shoe: plain(0x4a4f5c, 90),
};
export const set = (mb, s) => mb.color(s.c, s.a).mat(s.m, s.p, 0).setSeed(s.s);

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
};
export const lerp = (a, b, t) => a + (b - a) * t;
/** Smooth piecewise interpolation through [[x, y]...] sorted by x. */
export function curve(P, x) {
  if (x <= P[0][0]) return P[0][1];
  for (let i = 1; i < P.length; i++)
    if (x <= P[i][0]) {
      const t = (x - P[i - 1][0]) / (P[i][0] - P[i - 1][0]);
      return lerp(P[i - 1][1], P[i][1], t * t * (3 - 2 * t) * 0.5 + t * 0.5);
    }
  return P[P.length - 1][1];
}

/**
 * Surface through a grid of points P[k][i]; a face is P[k][i], P[k][i+1], P[k+1][i+1], P[k+1][i] (counter-clockwise from outside).
 * style(k, i) returns the style of a face or null for none. Normals are smooth except across edges sharper than `crease` degrees.
 */
export function surf(mb, P, style, { closed = true, crease = 38, ridge = false } = {}) {
  const K = P.length - 1,
    N = P[0].length,
    n = closed ? N : N - 1,
    lim = Math.cos((crease * Math.PI) / 180),
    F = [],
    cache = new Map();
  for (let k = 0; k < K; k++) {
    F.push([]);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % N;
      F[k].push(cross(sub(P[k + 1][j], P[k][i]), sub(P[k + 1][i], P[k][j])));
    }
  }
  const face = (k, i) => (k < 0 || k >= K || (!closed && (i < 0 || i >= n)) ? null : F[k][(i + n) % n]);
  const vert = (k, i, s, u) => {
    let x = 0,
      y = 0,
      z = 0;
    for (const f of [face(k - 1, i - 1), face(k - 1, i), face(k, i - 1), face(k, i)])
      if (f && dot(unit(f), u) > lim) {
        x += f[0];
        y += f[1];
        z += f[2];
      }
    if (ridge && k === K) x = 0;
    const q = unit([x, y, z]),
      key = `${k},${i % N},${q.map((v) => Math.round(v * 60)).join()}`;
    let m = cache.get(s);
    if (!m) cache.set(s, (m = new Map()));
    let v = m.get(key);
    if (v === undefined) {
      const p = P[k][i % N];
      m.set(key, (v = mb.v(p[0], p[1], p[2], q[0], q[1], q[2], p[0] + p[2], p[1])));
    }
    return v;
  };
  for (let k = 0; k < K; k++)
    for (let i = 0; i < n; i++) {
      const s = style(k, i);
      if (!s) continue;
      const u = unit(F[k][i]);
      if (!u[0] && !u[1] && !u[2]) continue;
      set(mb, s);
      const j = i + 1,
        C = [P[k][i], P[k][j % N], P[k + 1][j % N], P[k + 1][i]],
        id = [vert(k, i, s, u), vert(k, j, s, u), vert(k + 1, j, s, u), vert(k + 1, i, s, u)];
      const t = (a, b, c) => {
          const q = cross(sub(C[b], C[a]), sub(C[c], C[a]));
          if (Math.hypot(...q) > 2e-6) mb.i3(id[a], id[b], id[c]);
        },
        d = (a, b) => Math.hypot(...sub(C[a], C[b]));
      if (d(0, 2) <= d(1, 3)) {
        t(0, 1, 2);
        t(0, 2, 3);
      } else {
        t(0, 1, 3);
        t(1, 2, 3);
      }
    }
  return mb;
}

/**
 * Mirror-symmetric body. plan: right half of the outline as { x, z, ... } from the front to the rear (x = 0 at an end closes it with a
 * point, otherwise with a flat face). rings: functions (p, i) -> [x, y, z], bottom to top; p also carries the outward normal nx, nz.
 * style(k, i, side) is asked per face: k ring band, i half-plan segment (-1 = flat front, n-1 = flat rear), side +1 / -1.
 * cap: 'ridge' = the last ring lies on the centre line, 'bridge' = strips between both sides (style k = 'cap'), 'none'.
 */
export function shell(mb, { plan, rings, style, crease, cap = 'bridge' }) {
  const n = plan.length;
  plan.forEach((p, i) => {
    const a = plan[Math.max(0, i - 1)],
      b = plan[Math.min(n - 1, i + 1)];
    let x = -(b.z - a.z),
      z = b.x - a.x;
    if (p.x === 0) {
      x = 0;
      z = i ? -1 : 1;
    }
    const l = Math.hypot(x, z) || 1;
    p.nx = x / l;
    p.nz = z / l;
  });
  const c0 = plan[0].x === 0,
    c1 = plan[n - 1].x === 0,
    idx = [];
  for (let i = 0; i < n; i++) idx.push([i, 1]);
  for (let i = c1 ? n - 2 : n - 1; i >= (c0 ? 1 : 0); i--) idx.push([i, -1]);
  const half = rings.map((r) => plan.map((p, i) => r(p, i))),
    P = half.map((h) => idx.map(([i, s]) => [h[i][0] * s, h[i][1], h[i][2]])),
    N = idx.length;
  const seg = idx.map(([i, s], q) => {
    const [j, t] = idx[(q + 1) % N];
    return s > 0 && t > 0
      ? [i, 1]
      : s < 0 && t < 0
        ? [j, -1]
        : s > 0
          ? c1
            ? [j, -1]
            : [n - 1, 1]
          : c0
            ? [j, -1]
            : [-1, 1];
  });
  surf(mb, P, (k, i) => style(k, seg[i][0], seg[i][1]), { crease, ridge: cap === 'ridge' });
  if (cap === 'bridge') {
    const T = half[half.length - 1];
    for (let i = 0; i < n - 1; i++) {
      const s = style('cap', i, 1),
        a = T[i],
        b = T[i + 1];
      if (!s) continue;
      set(mb, s);
      if (a[0] < 1e-6) mb.tri(a, b, [-b[0], b[1], b[2]]);
      else if (b[0] < 1e-6) mb.tri(a, b, [-a[0], a[1], a[2]]);
      else mb.quad(a, b, [-b[0], b[1], b[2]], [-a[0], a[1], a[2]]);
    }
  }
  return mb;
}
/** Half plan of a box with rounded vertical edges, ends at z0 (rear) and z1 (front), half width w, corner radius r in `seg` steps. */
export function boxPlan(w, z0, z1, r = 0.1, seg = 1, mid = []) {
  const o = [],
    arc = (cz, a0) => {
      for (let i = 0; i <= seg; i++) {
        const a = a0 - (i / seg) * (Math.PI / 2);
        o.push({ x: w - r + r * Math.cos(a), z: cz + r * Math.sin(a) });
      }
    };
  arc(z1 - r, Math.PI / 2);
  for (const m of mid) o.push(typeof m === 'number' ? { x: w, z: m } : { x: w, ...m });
  arc(z0 + r, 0);
  return o;
}
/** Box with rounded vertical and upper edges. style: one style or (k, i, side) => style. floor: also close the bottom. */
export function rbox(mb, x0, y0, z0, x1, y1, z1, r, style, { floor = false, seg = 1 } = {}) {
  const f = typeof style === 'function' ? style : () => style,
    cx = (x0 + x1) / 2,
    w = (x1 - x0) / 2,
    plan = boxPlan(w, z0, z1, r, seg),
    out = (d, y) => (p) => [p.x + p.nx * d, y, p.z + p.nz * d];
  const inset = (p) => [Math.min(p.x, w - r * 0.7), y1, Math.max(z0 + r * 0.7, Math.min(z1 - r * 0.7, p.z))];
  mb.push().translate(cx, 0, 0);
  shell(mb, { plan, rings: [out(0, y0), out(0, y1 - r * 0.7), inset], style: f });
  if (floor) {
    set(mb, f('floor', 0, 1) || S.under);
    for (let i = 0; i < plan.length - 1; i++) {
      const a = plan[i],
        b = plan[i + 1];
      mb.quad([-a.x, y0, a.z], [-b.x, y0, b.z], [b.x, y0, b.z], [a.x, y0, a.z]);
    }
  }
  mb.pop();
  return mb;
}

/** Nearest hit of a ray with the triangles emitted so far (from index `from`), with the smooth normal there. */
function cast(mb, o, d, from = 0, to = mb.ni) {
  const P = mb.pos,
    I = mb.idx;
  let best = 1e9,
    n = null;
  for (let t = from; t < to; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3,
      ex = P[b] - P[a],
      ey = P[b + 1] - P[a + 1],
      ez = P[b + 2] - P[a + 2],
      fx = P[c] - P[a],
      fy = P[c + 1] - P[a + 1],
      fz = P[c + 2] - P[a + 2];
    const hx = d[1] * fz - d[2] * fy,
      hy = d[2] * fx - d[0] * fz,
      hz = d[0] * fy - d[1] * fx,
      det = ex * hx + ey * hy + ez * hz;
    if (det < 1e-9) continue; // front faces only
    const sx = o[0] - P[a],
      sy = o[1] - P[a + 1],
      sz = o[2] - P[a + 2],
      u = (sx * hx + sy * hy + sz * hz) / det;
    if (u < -1e-4 || u > 1.0001) continue;
    const qx = sy * ez - sz * ey,
      qy = sz * ex - sx * ez,
      qz = sx * ey - sy * ex,
      v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
    if (v < -1e-4 || u + v > 1.0001) continue;
    const w = (fx * qx + fy * qy + fz * qz) / det;
    if (w <= 0 || w >= best) continue;
    best = w;
    const N = mb.nor,
      A = I[t] * 4,
      B = I[t + 1] * 4,
      C = I[t + 2] * 4,
      g = 1 - u - v;
    n = unit([0, 1, 2].map((q) => N[A + q] * g + N[B + q] * u + N[C + q] * v));
  }
  return n ? { t: best, n } : null;
}
/**
 * Panel (lamp, plate, handle, grille, logo...) that follows the surface below it, `off` metres proud, with a rim down to the surface.
 * c: centre near the surface, yaw: direction it faces (0 = +z, PI/2 = +x), cols: [[u, v0, v1]...] from left to right seen from outside.
 */
export function panel(mb, c, yaw, cols, st, { off = 0.026, rim, from = 0, bow = 0, rows = 2, deep = 0.16 } = {}) {
  const N = [Math.sin(yaw), 0, Math.cos(yaw)],
    U = [N[2], 0, -N[0]],
    end = mb.ni,
    far = 1.5,
    m = cols.length - 1;
  const at = (u, v) => {
    const h = cast(
      mb,
      [c[0] + U[0] * u + N[0] * far, c[1] + v, c[2] + U[2] * u + N[2] * far],
      [-N[0], 0, -N[2]],
      from,
      end,
    );
    return { u, v, d: h && h.t < far + 0.9 ? far - h.t : null, n: h?.n || N };
  }; // d: distance of the body in front of c
  const R = [];
  for (let k = 0; k < rows; k++) R.push(cols.map(([u, a, b]) => at(u, lerp(a, b, k / (rows - 1)))));
  const known = R.flat().filter((q) => q.d !== null),
    base = known.length ? known.reduce((t, q) => t + q.d, 0) / known.length : 0,
    front = known.reduce((t, q) => Math.max(t, q.d), -9);
  for (const q of R.flat()) {
    q.d ??= base;
    if (q.d < front - deep) {
      q.d = front - deep;
      q.n = N;
    }
  } // a lamp may not creep back over the bonnet
  const pos = (q, o) => [
    c[0] + U[0] * q.u + N[0] * q.d + q.n[0] * o,
    c[1] + q.v + q.n[1] * o,
    c[2] + U[2] * q.u + N[2] * q.d + q.n[2] * o,
  ];
  // a body crease between the sample points must not pierce the flat facets of the panel: raise the panel until it clears it
  let lift = 0;
  for (let k = 0; k < rows - 1; k++)
    for (let i = 0; i < m; i++)
      for (const [s, t] of [
        [0.5, 0.25],
        [0.5, 0.5],
        [0.5, 0.75],
        [0, 0.3],
        [0, 0.5],
        [0, 0.7],
      ]) {
        const mix = (f) => lerp(lerp(R[k][i][f], R[k][i + 1][f], s), lerp(R[k + 1][i][f], R[k + 1][i + 1][f], s), t),
          h = at(mix('u'), mix('v'));
        if (h.d !== null) lift = Math.max(lift, h.d + 0.016 - (mix('d') + off));
      }
  const O = R.map((r) => r.map((q, i) => pos(q, off + lift + bow * Math.sin((Math.PI * i) / m)))),
    T = rows - 1,
    B = [R[0], R[T]].map((r) => r.map((q) => pos(q, -0.012)));
  surf(mb, O, () => st, { closed: false, crease: 50 });
  set(mb, rim || st);
  for (let i = 0; i < m; i++) {
    mb.quad(B[0][i], B[0][i + 1], O[0][i + 1], O[0][i]);
    mb.quad(O[T][i], O[T][i + 1], B[1][i + 1], B[1][i]);
  }
  for (let k = 0; k < T; k++) {
    const b0 = pos(R[k][0], -0.012),
      b1 = pos(R[k + 1][0], -0.012),
      e0 = pos(R[k][m], -0.012),
      e1 = pos(R[k + 1][m], -0.012);
    mb.quad(b1, b0, O[k][0], O[k + 1][0]);
    mb.quad(O[k + 1][m], O[k][m], e0, e1);
  }
  return mb;
}
/** Point `off` in front of the surface at (u, v) of the plane through c that faces yaw (see panel). */
export function onSurface(mb, c, yaw, u, v, off, from = 0) {
  const N = [Math.sin(yaw), 0, Math.cos(yaw)],
    o = [c[0] + N[2] * u + N[0] * 1.5, c[1] + v, c[2] - N[0] * u + N[2] * 1.5],
    h = cast(mb, o, [-N[0], 0, -N[2]], from),
    t = (h ? h.t : 1.5) - off;
  return [o[0] - N[0] * t, o[1], o[2] - N[2] * t];
}
/** Both sides of the car: fn(sx) with sx = +1 and -1. */
export const both = (fn) => {
  fn(1);
  fn(-1);
};
/** Columns for panel(): rectangle with cut corners, n inner steps for curved surfaces; skew raises the right end. */
export function pill(w, h, r = 0, n = 1, skew = 0) {
  const o = [];
  r = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3);
  const add = (u, a, b) => o.push([u, a + (skew * u) / w, b + (skew * u) / w]);
  if (r > 0) add(-w / 2, -h / 2 + r, h / 2 - r);
  for (let i = 0; i <= n; i++) {
    const u = -w / 2 + Math.max(r, 0) + ((w - 2 * Math.max(r, 0)) * i) / n;
    add(u, -h / 2, h / 2);
  }
  if (r > 0) add(w / 2, -h / 2 + r, h / 2 - r);
  return o;
}
export const mirrorCols = (cols, sx) => (sx > 0 ? cols : cols.map(([u, a, b]) => [-u, a, b]).reverse());

/** Japanese number plate (330 x 165 mm) with a hint of characters. */
export function numberPlate(mb, c, yaw, st = S.plate, off = 0.03) {
  panel(mb, c, yaw, pill(0.33, 0.165), st, { off, rim: S.trim });
  const n = mb.ni;
  panel(
    mb,
    [c[0], c[1] - 0.018, c[2]],
    yaw,
    pill(0.24, 0.06),
    st === S.plateBiz ? S.white : st === S.plateKei ? S.dark : S.greenPaint,
    { off: 0.02, from: n - 30 },
  );
}
/** Flat slab on the side sx of a body whose wall is at |x| = w, `off` proud. */
export function slab(mb, sx, w, y0, y1, z0, z1, st, off = 0.03, sink = 0.01) {
  set(mb, st);
  sx > 0 ? mb.box(w - sink, y0, z0, w + off, y1, z1, 'XyYzZ') : mb.box(-w - off, y0, z0, -w + sink, y1, z1, 'xyYzZ');
  return mb;
}

/**
 * Body of buses, vans and lorry cabs, lofted bottom to top.
 * h: { w, z0, z1, H, sill, bow, cr, rr, arches: [{ z, r, ra }], marks: [[z, tag]...] front to rear (a tag holds until the next mark),
 *      rings: [[band, y]...] (band names the faces above that height, the first y is the sill), lean: [[y, dz]...] front inclination,
 *      tw: half width at the roof, ty: height where the taper starts, style(band, tag, side) }.
 * Tags given by the hull itself: 'front', 'fc' (front corner), 'rc', 'rear'. Bands given by the hull: 'edge', 'roof'.
 */
export function hull(mb, h) {
  const { w, z0, z1, H, bow = 0.08, cr = 0.12, rr = 0.12, tw = w, ty = 0, crown = 0.03, lz = 0.8, crear = 0.07 } = h,
    sill = h.rings[0][1],
    side = [];
  const tagAt = (z) => {
      let t = h.marks[0]?.[1] || 'side';
      for (const [mz, tg] of h.marks) if (z <= mz + 1e-6) t = tg;
      return t;
    },
    A = h.arches || [];
  for (const a of A)
    for (const p of arch(a.z, a.r, a.ra, sill, h.an || 5)) side.push({ x: w, z: p.z, lo: p.lo, tag: p.tag });
  for (const [z] of h.marks)
    if (z < z1 - bow - cr && z > z0 + crear && !side.some((p) => Math.abs(p.z - z) < 0.02)) {
      const a = A.find((q) => Math.abs(z - q.z) < q.ra);
      side.push({
        x: w,
        z,
        lo: a ? a.r + Math.sqrt(Math.max(0, a.ra ** 2 - (z - a.z) ** 2)) : sill,
        tag: a ? 'arch' : 'side',
      });
    }
  side.sort((a, b) => b.z - a.z);
  for (const p of side) p.t2 = tagAt(p.z);
  const plan = [
    { x: 0, z: z1, t2: 'front' },
    { x: w * 0.6, z: z1 - bow * 0.35, t2: 'front' },
    { x: w - cr, z: z1 - bow, t2: 'fc' },
    { x: w, z: z1 - bow - cr, t2: tagAt(z1 - bow - cr) },
    ...side,
    { x: w, z: z0 + crear, t2: 'rc' },
    { x: w - crear, z: z0, t2: 'rear' },
  ].map((p) => ({ lo: sill, ...p }));
  const shift = (y) => (h.lean ? curve(h.lean, y) : 0),
    wx = (y) => lerp(1, tw / w, Math.min(1, Math.max(0, (y - ty) / (H - ty))));
  const at = (p, y, d = 0) => [
    Math.max(0, p.x * wx(y) - Math.abs(p.nx) * d),
    y,
    p.z - p.nz * d + shift(y) * Math.max(0, (p.z - (z1 - lz)) / lz),
  ];
  const R = h.rings.map(
      ([, y], k) =>
        (p) =>
          at(p, Math.max(y, p.lo + k * 0.035)),
    ),
    e = (p) => at(p, H - crown, rr);
  const ends = [z1 - bow - rr + shift(H) - 0.02, z0 + rr + 0.02];
  R.push(
    (p) => at(p, H - rr * 0.75),
    e,
    (p) => {
      const q = e(p);
      return [0, H - crown + crown * Math.max(0, Math.min(1, (ends[0] - q[2]) / 0.5, (q[2] - ends[1]) / 0.4)), q[2]];
    },
  );
  const band = [...h.rings.map((r) => r[0]), 'edge', 'roof'];
  shell(mb, {
    plan,
    rings: R,
    cap: 'ridge',
    crease: h.crease || 42,
    style: (k, i, s) => h.style(band[k], i === plan.length - 1 ? 'rear' : plan[i].t2, s),
  });
  liner(mb, plan, (p) => at(p, p.lo), 0.32);
  return plan;
}

/** lod 2 of a box vehicle in 24 triangles: lower body, window band and roof band without overlapping planes. */
export function farBody(mb, w, y0, by, wy, H, z0, z1, low, glass, roof) {
  set(mb, low).box(-w, y0, z0, w, by, z1, 'xXZ').box(-w, y0, z0, w, H, z0, 'z');
  set(mb, glass).box(-w, by, z0, w, wy, z1, 'xXZ');
  set(mb, roof).box(-w, wy, z0, w, H, z1, 'xXZY');
}

/** Road wheel touching y = 0: outer face at x (side = +1 / -1 looks outwards), width w. style: 'star' | 'steel' | 'cap' | 'dual'. */
export function wheel(mb, x, z, r, w, side, { seg = 12, kind = 'star', rim = 0.66, hub = S.rim } = {}) {
  const deep = kind === 'dual' ? 0.11 : kind === 'steel' ? 0.05 : 0.03,
    prof = [
      [-w, r],
      [0, r],
      [0, r * rim],
      [-deep, r * (kind === 'dual' ? 0.42 : 0.24)],
      [-deep + 0.02, 0],
    ];
  const P = prof.map(([d, q]) => {
    const o = [];
    for (let i = 0; i < seg; i++) {
      const a = -Math.PI / 2 + side * (i / seg) * Math.PI * 2;
      o.push([x + side * d, r + Math.sin(a) * q, z - Math.cos(a) * q]);
    }
    return o;
  });
  return surf(
    mb,
    P,
    (k, i) =>
      k === 0 && i > seg * 0.3 && i < seg * 0.7
        ? null
        : k < 2
          ? S.tyre
          : k === 2
            ? kind === 'star'
              ? (i >> 1) % 2
                ? S.rimGap
                : hub
              : kind === 'steel'
                ? i % 3
                  ? hub
                  : S.rimGap
                : hub
            : kind === 'dual'
              ? S.steel
              : hub,
    { crease: 40 },
  );
}
/** Wheel for lod 1: a disc and its tread below the body. */
export function wheelFar(mb, x, z, r, w, side, tread = true, seg = 6) {
  const p = [];
  for (let i = 0; i < seg; i++) {
    const a = -Math.PI / 2 + side * (i / seg) * Math.PI * 2;
    p.push([r + Math.sin(a) * r, z - Math.cos(a) * r]);
  }
  set(mb, S.tyre);
  for (let i = 1; i < seg - 1; i++) mb.tri([x, ...p[0]], [x, ...p[i]], [x, ...p[i + 1]]);
  if (tread)
    for (const i of [0, seg - 1]) {
      const a = p[i],
        b = p[(i + 1) % seg];
      mb.quad([x - side * w, ...a], [x - side * w, ...b], [x, ...b], [x, ...a]);
    }
}
/** Outline points of a wheel arch between sill height ys and the circle ra around (z, r); from the front edge to the rear edge. */
export function arch(z, r, ra, ys, n = 6) {
  const a0 = Math.asin(Math.max(-0.95, Math.min(0.95, (ys - r) / ra))),
    o = [];
  for (let i = 0; i <= n; i++) {
    const a = lerp(a0, Math.PI - a0, i / n);
    o.push({ z: z + Math.cos(a) * ra, lo: r + Math.sin(a) * ra, tag: i < n ? 'arch' : 'after' });
  }
  return o;
}
/** Dark inside of the wheel arches of a shell whose bottom ring is ring0(p): strip going inwards. */
export function liner(mb, plan, ring0, depth = 0.3) {
  for (let i = 0; i < plan.length - 1; i++)
    if (plan[i].tag === 'arch') {
      const a = ring0(plan[i], i),
        b = ring0(plan[i + 1], i + 1);
      set(mb, S.under);
      both((s) => {
        const q = [
          [a[0] * s, a[1], a[2]],
          [(a[0] - depth) * s, a[1], a[2]],
          [(b[0] - depth) * s, b[1], b[2]],
          [b[0] * s, b[1], b[2]],
        ];
        if (s < 0) q.reverse();
        mb.quad(...q);
      });
    }
}

/** Round limb or pipe through [x, y, z, r] points with closed, slightly rounded ends. twist: turn of each ring in radians (spirals). */
export function limb(mb, pts, st, seg = 6, ends = true, twist = 0) {
  const at = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))],
    R = [];
  let ref = null;
  pts.forEach((p, i) => {
    const t = unit(sub(at(i + 1), at(i - 1)));
    let s = ref
      ? sub(
          ref,
          t.map((v) => v * dot(ref, t)),
        )
      : cross(Math.abs(t[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], t);
    s = unit(s);
    ref = s;
    const u = cross(t, s);
    const ring = (r, d) => {
      const o = [];
      for (let k = 0; k < seg; k++) {
        const a = (k / seg) * Math.PI * 2 + i * twist,
          c = Math.cos(a) * r,
          e = Math.sin(a) * r;
        o.push([0, 1, 2].map((q) => p[q] + s[q] * c + u[q] * e + t[q] * d));
      }
      return o;
    };
    if (i === 0 && ends) R.push(ring(1e-4, -p[3] * 0.5));
    R.push(ring(p[3], 0));
    if (i === pts.length - 1 && ends) R.push(ring(1e-4, p[3] * 0.5));
  });
  return surf(mb, R, typeof st === 'function' ? st : () => st, { crease: 80 });
}
/** Ellipsoid blob. */
export function blob(mb, x, y, z, rx, ry, rz, st, seg = 8, rings = 5) {
  const P = [];
  for (let k = 0; k <= rings; k++) {
    const v = -Math.PI / 2 + (Math.PI * k) / rings,
      c = Math.max(1e-4, Math.cos(v)),
      o = [];
    for (let i = 0; i < seg; i++) {
      const a = Math.PI / 2 - (i / seg) * Math.PI * 2;
      o.push([x + Math.cos(a) * c * rx, y + Math.sin(v) * ry, z + Math.sin(a) * c * rz]);
    }
    P.push(o);
  }
  return surf(mb, P, typeof st === 'function' ? st : () => st, { crease: 75 });
}
/** Two-wheeler wheel: tyre ring with hub, plane x = const, touching y = 0. */
export function ringWheel(mb, x, z, r, t, seg = 14, disc = null) {
  const P = [],
    q = 4;
  for (let k = 0; k <= seg; k++) {
    const a = (k / seg) * Math.PI * 2 - Math.PI / 2,
      o = [];
    for (let i = 0; i < q; i++) {
      const b = (i / q) * Math.PI * 2,
        m = r - t + Math.cos(b) * t;
      o.push([x + Math.sin(b) * t, r + Math.sin(a) * m, z + Math.cos(a) * m]);
    }
    P.push(o);
  }
  surf(mb, P, () => S.tyre, { crease: 100 });
  if (disc) {
    const d = r - t * 1.6;
    set(mb, disc);
    for (const s of [1, -1])
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2,
          b = ((i + 1) / 8) * Math.PI * 2,
          p = (w, m) => [
            x + s * m,
            r + Math.sin(w) * d * (m > 0.02 ? 0.02 : 1),
            z + Math.cos(w) * d * (m > 0.02 ? 0.02 : 1),
          ];
        const T = [p(a, 0.03), p(b, 0.004), p(a, 0.004)];
        if (s < 0) T.reverse();
        mb.tri(...T);
      }
  }
}
/** Seated rider. J: joints { hip, chest, head, hand:[x,y,z] (mirrored), knee, foot }. */
export function rider(mb, J, { top = paint(20), legs = S.cloth, helmet = null, lod = 0, pack = null } = {}) {
  const [hx, hy, hz] = J.hip,
    c = J.chest,
    seg = 6;
  limb(
    mb,
    [
      [0, hy, hz, 0.15],
      [0, (hy + c[1]) / 2, (hz + c[2]) / 2, 0.155],
      [0, c[1], c[2], 0.17],
      [0, c[1] + 0.13, c[2] + 0.02, 0.08],
    ],
    top,
    8,
  );
  both((s) => {
    limb(
      mb,
      [
        [hx * s, hy - 0.02, hz + 0.02, 0.095],
        [J.knee[0] * s, J.knee[1], J.knee[2], 0.07],
        [J.foot[0] * s, J.foot[1] + 0.08, J.foot[2] - 0.05, 0.05],
      ],
      legs,
      seg,
    );
    limb(
      mb,
      [
        [J.foot[0] * s, J.foot[1] + 0.045, J.foot[2] - 0.1, 0.045],
        [J.foot[0] * s, J.foot[1] + 0.035, J.foot[2] + 0.13, 0.035],
      ],
      S.shoe,
      4,
    );
    const e = J.elbow || [0.3, (c[1] + J.hand[1]) / 2 - 0.04, (c[2] + J.hand[2]) / 2 - 0.06];
    limb(
      mb,
      [
        [0.17 * s, c[1] + 0.05, c[2], 0.06],
        [e[0] * s, e[1], e[2], 0.05],
        [J.hand[0] * s, J.hand[1], J.hand[2], 0.04],
      ],
      (k) => (k === 3 ? S.skin : top),
      seg - 1,
    );
  });
  const h = J.head;
  blob(mb, 0, h[1], h[2], 0.105, 0.125, 0.115, S.skin, 8, 5);
  if (helmet) {
    const st = typeof helmet === 'object' && helmet.full ? helmet.full : helmet;
    blob(
      mb,
      0,
      h[1] + (helmet.full ? 0.02 : 0.055),
      h[2] - 0.012,
      0.145,
      helmet.full ? 0.16 : 0.115,
      0.155,
      helmet.full ? (k, i) => (k === 2 && (i === 0 || i === 7 || i === 1 || i === 6) ? S.glassDark : st) : st,
      8,
      5,
    );
  } else blob(mb, 0, h[1] + 0.045, h[2] - 0.034, 0.128, 0.125, 0.126, S.hair, 8, 5);
  if (pack) rbox(mb, -0.15, hy + 0.12, c[2] - 0.34, 0.15, c[1] + 0.14, c[2] - 0.17, 0.04, pack, { floor: true });
}
/** Rider for lod 1: three simple solids. */
export function riderFar(mb, J, top = paint(20), helmet = S.hair, legs = S.cloth) {
  const [, hy, hz] = J.hip,
    c = J.chest;
  set(mb, legs).beam([0, hy - 0.02, hz], [0, J.foot[1] + 0.06, J.foot[2]], 0.34, 0.16);
  set(mb, top).beam([0, hy, hz], [0, c[1] + 0.12, c[2]], 0.38, 0.24);
  set(mb, helmet).cbox(0, J.head[1] - 0.13, J.head[2], 0.24, 0.27, 0.25);
}
