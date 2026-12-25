// 霁海中央站 Seikai Central Station: red brick and white stone, two copper domes, a clock-towered middle hall and the
// station square (taxi loop, bus terminal, fountain). Local +z = square (west), the rail layer draws the platforms behind -z.
// The upper half of this file is a small masonry kit (walls with real openings, mitred mouldings, ground grid, glyphs)
// that diet.js and campus_clock.js share.
import { M } from '../../core/matids.js';
import { hashN } from '../../core/rng.js';

// ------------------------------------------------------------------------------------------------ masonry kit
const TAU = Math.PI * 2;
/** Runs fn(L) in a wall frame: x along the wall from (x0,z0) to (x1,z1), y up, +z out of the wall (right hand side, as mb.facade). */
export function onWall(mb, x0, z0, x1, z1, fn) {
  mb.push()
    .translate(x0, 0, z0)
    .rotateY(Math.atan2(z0 - z1, x1 - x0));
  fn(Math.hypot(x1 - x0, z1 - z0));
  mb.pop();
}
const nextSeed = (mb) => {
  mb.winCount = (mb.winCount || 0) + 1;
  return hashN(mb.winCount, 77) & 255;
};
/** Point i of n on an arch over [cx-r, cx+r] springing at sp, offset outwards by e: half ellipse, or lancet when pointed. */
function archPt(cx, r, sp, rise, i, n, e = 0, pointed = false) {
  if (!pointed) {
    const t = (Math.PI * i) / n;
    return [cx + (r + e) * Math.cos(t), sp + (rise + e) * Math.sin(t)];
  }
  const s = i <= n / 2 ? 1 : -1,
    u = s > 0 ? i / (n / 2) : (n - i) / (n / 2),
    R = 2 * r + e,
    f = u * Math.acos(r / R);
  return [cx - s * r + s * R * Math.cos(f), sp + (rise / (1.732 * r)) * R * Math.sin(f)];
}
/** Outline of an opening, counter-clockwise from the lower left corner. rise 0 = flat head, w/2 = round arch. */
export function outline(a, b, c, d, rise, n, pointed) {
  const p = [
    [a, c],
    [b, c],
  ];
  if (!rise)
    return p.concat([
      [b, d],
      [a, d],
    ]);
  for (let i = 0; i <= n; i++) p.push(archPt((a + b) / 2, (b - a) / 2, d - rise, rise, i, n, 0, pointed));
  return p;
}
/** Convex outline as one glass cell at depth z; the window pattern makes it light up as a whole at night. */
export function pane(mb, pts, z, hex, mat = M.CURTAIN_GRID) {
  let x0 = 1e9,
    x1 = -1e9,
    y0 = 1e9,
    y1 = -1e9;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const w = x1 - x0,
    h = y1 - y0,
    s = mb.seed;
  mb.setSeed(nextSeed(mb)).use(hex, mat, Math.min(255, Math.round(w * 10)), Math.min(255, Math.round(h * 10)));
  const k = mb.nv;
  for (const [x, y] of pts) mb.v(x, y, z, 0, 0, 1, 0.002 + (0.996 * (x - x0)) / w, 0.002 + (0.996 * (y - y0)) / h);
  for (let i = 1; i < pts.length - 1; i++) mb.i3(k, k + i, k + i + 1);
  mb.setSeed(s);
}
/**
 * One wall bay [x0,x1] x [y0,y1] with a real opening, in the wall frame. S: wall style { hex, mat, trim, glass, sash }.
 * o: { w, c, d, rise, cx, rev (depth), mx, my (panes), trim (width of the surround), quoin (alternating stone blocks),
 *      pointed (lancet arch), sill, key, hood ('tri' | 'arc' | 'flat'), door, sash, n }
 */
export function bay(mb, x0, x1, y0, y1, o, S) {
  const cx = o.cx ?? (x0 + x1) / 2,
    w = Math.min(o.w, x1 - x0 - 0.3),
    a = cx - w / 2,
    b = cx + w / 2,
    { c, d } = o,
    rise = Math.min(o.rise || 0, d - c),
    n = o.n || (w > 3 ? 16 : 10),
    rev = o.rev ?? 0.32,
    p = outline(a, b, c, d, rise, n, o.pointed),
    sp = d - rise;
  // wall ring around the opening: only shared vertices, no T-junctions
  mb.use(S.hex, S.mat);
  const B = mb.nv,
    V = (x, y) => mb.v(x, y, 0, 0, 0, 1, x, y);
  V(x0, y0);
  V(x1, y0);
  V(x1, y1);
  V(x0, y1);
  for (const q of p) V(q[0], q[1]);
  const P = (i) => B + 4 + (i % p.length),
    q4 = (e, f, g, h) => {
      mb.i3(e, f, g);
      mb.i3(e, g, h);
    };
  if (c > y0 + 1e-3) q4(B, B + 1, P(1), P(0));
  q4(B + 1, B + 2, P(2), P(1));
  if (!rise) {
    q4(B + 2, B + 3, P(3), P(2));
    q4(B + 3, B, P(0), P(3));
  } else {
    const h = n >> 1;
    for (let i = 0; i < h; i++) mb.i3(B + 2, P(3 + i), P(2 + i));
    mb.i3(B + 2, B + 3, P(2 + h));
    for (let i = h; i < n; i++) mb.i3(B + 3, P(3 + i), P(2 + i));
    q4(B + 3, B, P(0), P(2 + n));
  }
  const T = o.trimHex ?? S.trim;
  mb.use(o.revHex ?? T, M.STONE);
  for (let i = o.door ? 1 : 0; i < p.length; i++) {
    const e = p[i],
      f = p[(i + 1) % p.length];
    if (Math.hypot(e[0] - f[0], e[1] - f[1]) > 1e-3)
      mb.quad([e[0], e[1], 0], [f[0], f[1], 0], [f[0], f[1], -rev], [e[0], e[1], -rev]);
  }
  pane(mb, p, -rev, o.glass ?? S.glass, o.glassMat);
  const cr = w / 2,
    top = (x) =>
      !rise
        ? d
        : o.pointed
          ? sp + (rise / (0.866 * w)) * Math.sqrt(Math.max(0, w * w - (Math.abs(x - cx) + cr) ** 2))
          : sp + rise * Math.sqrt(Math.max(0, 1 - ((x - cx) / cr) ** 2)),
    th = o.bar ?? 0.1;
  mb.use(o.sash ?? S.sash);
  for (let i = 1; i < (o.mx || 1); i++) {
    const x = a + (w * i) / o.mx;
    mb.box(x - th / 2, c, -rev, x + th / 2, top(x) - 0.02, -rev + 0.1, 'xXZ');
  }
  const ys = [];
  for (let i = 1; i < (o.my || 1); i++) ys.push(c + ((sp - c) * i) / o.my);
  if (rise > 0.5) ys.push(sp);
  for (const y of ys) mb.box(a, y - th / 2, -rev, b, y + th / 2, -rev + 0.07, 'yYZ');
  if (o.fan)
    for (let i = 1; i < o.fan; i++) {
      const t = (Math.PI * i) / o.fan;
      mb.push().translate(cx, sp, -rev).rotateZ(t);
      const l = 1 / Math.hypot(Math.cos(t) / cr, Math.sin(t) / rise);
      mb.box(l * 0.34, -th / 2, 0, l - 0.03, th / 2, 0.04, 'yYZ');
      mb.pop();
    }
  if (o.trim) surround(mb, p, cx, sp, rise, n, o, T);
  if (o.sill) mb.use(T, M.STONE).box(a - (o.trim || 0) - 0.12, c - 0.24, 0, b + (o.trim || 0) + 0.12, c, 0.26);
  if (o.key) {
    const kw = 0.2 + w * 0.05,
      kh = (o.trim || 0.3) + 0.28;
    mb.use(T, M.STONE).quad(
      [cx - kw * 0.7, d - 0.04, 0.2],
      [cx + kw * 0.7, d - 0.04, 0.2],
      [cx + kw, d + kh, 0.2],
      [cx - kw, d + kh, 0.2],
    );
    mb.quad([cx + kw * 0.7, d - 0.04, 0.2], [cx + kw * 0.7, d - 0.04, 0], [cx + kw, d + kh, 0], [cx + kw, d + kh, 0.2]);
    mb.quad([cx - kw * 0.7, d - 0.04, 0], [cx - kw * 0.7, d - 0.04, 0.2], [cx - kw, d + kh, 0.2], [cx - kw, d + kh, 0]);
    mb.quad([cx - kw, d + kh, 0.2], [cx + kw, d + kh, 0.2], [cx + kw, d + kh, 0], [cx - kw, d + kh, 0]);
    mb.quad(
      [cx - kw * 0.7, d - 0.04, 0],
      [cx + kw * 0.7, d - 0.04, 0],
      [cx + kw * 0.7, d - 0.04, 0.2],
      [cx - kw * 0.7, d - 0.04, 0.2],
    );
  }
  if (o.hood) {
    const y = d + (o.trim || 0) + 0.12,
      h = w / 2 + (o.trim || 0) + 0.25;
    mb.use(T, M.STONE).box(cx - h, y, 0, cx + h, y + 0.18, 0.42, 'xXyYZ');
    if (o.hood !== 'flat')
      pediment(
        mb,
        cx,
        y + 0.18,
        h - 0.06,
        o.hood === 'tri' ? h * 0.42 : h * 0.36,
        0,
        0.34,
        o.hood === 'tri' ? 2 : 8,
        T,
      );
  }
}
/** Stone surround standing 7 cm proud. quoin = alternating stone and brick, the brick being the wall itself. */
function surround(mb, p, cx, sp, rise, n, o, hex) {
  const t = o.trim,
    out = o.out ?? 0.07,
    a = p[0][0],
    b = p[1][0],
    c = p[0][1],
    d = o.d;
  mb.use(hex, M.STONE);
  const seg = (P0, P1, Q1, Q0) => {
    // inner edge P0->P1, outer edge Q0->Q1, counter-clockwise P0 Q0 Q1 P1
    const f = [Q0, Q1, P1, P0];
    mb.quad(...f.map((q) => [q[0], q[1], out]));
    for (let i = 0; i < 4; i++) {
      const u = f[i],
        v = f[(i + 1) % 4];
      mb.quad([v[0], v[1], out], [u[0], u[1], out], [u[0], u[1], 0], [v[0], v[1], 0]);
    }
  };
  const top = rise ? sp : d + t;
  if (o.quoin) {
    const h = 0.5;
    let i = 0;
    for (let y = c; y < sp - 0.1; y += h, i++) {
      if (i & 1) continue;
      const y1 = Math.min(sp, y + h),
        e = t + (i & 2 ? 0.16 : 0);
      mb.box(b, y, 0, b + e, y1, out, 'xXyYZ');
      mb.box(a - e, y, 0, a, y1, out, 'xXyYZ');
    }
  } else {
    mb.box(b, c, 0, b + t, top, out, 'xXYZ');
    mb.box(a - t, c, 0, a, top, out, 'xXYZ');
  }
  const r = (b - a) / 2;
  if (!rise) {
    if (o.quoin) mb.box(a - t, d, 0, b + t, d + t, out, 'xXyYZ');
    else mb.box(a, d, 0, b, d + t, out, 'yYZ');
    return;
  }
  const m = o.quoin ? 2 * Math.round((o.vous || n) / 2) + 1 : n,
    at = (i, e) => archPt(cx, r, sp, rise, i, m, e, o.pointed);
  if (o.quoin) {
    for (let i = 0; i < m; i += 2) seg(at(i, 0), at(i + 1, 0), at(i + 1, t), at(i, t));
    return;
  }
  for (let i = 0; i < m; i++) {
    const A = at(i, 0),
      Bq = at(i + 1, 0),
      C = at(i + 1, t),
      D = at(i, t);
    mb.quad([D[0], D[1], out], [C[0], C[1], out], [Bq[0], Bq[1], out], [A[0], A[1], out]);
    mb.quad([D[0], D[1], 0], [C[0], C[1], 0], [C[0], C[1], out], [D[0], D[1], out]);
    mb.quad([Bq[0], Bq[1], 0], [A[0], A[1], 0], [A[0], A[1], out], [Bq[0], Bq[1], out]);
  }
}
/** Solid triangle (n = 2) or curved gable with its base centre at (cx,y), standing from z0 to z1. */
export function pediment(mb, cx, y, hw, h, z0, z1, n, hex, mat = M.STONE, back = false) {
  const p = [];
  for (let i = 0; i <= n; i++) {
    const t = (Math.PI * i) / n;
    p.push(n === 2 ? [cx + hw * (1 - i), y + (i === 1 ? h : 0)] : [cx + hw * Math.cos(t), y + h * Math.sin(t)]);
  }
  mb.use(hex, mat);
  const fan = (z, s) => {
    const k = mb.nv;
    for (const q of p) mb.v(q[0], q[1], z, 0, 0, s, q[0], q[1]);
    for (let i = 1; i < n; i++) s > 0 ? mb.i3(k, k + i, k + i + 1) : mb.i3(k, k + i + 1, k + i);
  };
  fan(z1, 1);
  if (back) fan(z0, -1);
  for (let i = 0; i < n; i++) {
    const e = p[i],
      f = p[i + 1];
    mb.quad([e[0], e[1], z1], [e[0], e[1], z0], [f[0], f[1], z0], [f[0], f[1], z1]);
  }
}
/** n equal bays along a wall of length L (from x = s), rows bottom to top: { y0, y1, ...opening } or an array of openings used in turn. */
export function grid(mb, s, L, n, rows, S) {
  for (const r of rows)
    for (let i = 0; i < n; i++) {
      const o = r.alt ? { ...r, ...r.alt[i % r.alt.length] } : r;
      bay(mb, s + (L * i) / n, s + (L * (i + 1)) / n, r.y0, r.y1, o, S);
    }
}
/** Horizontal stone stripes on the piers between openings. */
export function stripes(mb, s, L, n, ys, w, hex, h = 0.28, out = 0.035) {
  mb.use(hex, M.STONE);
  for (const y of ys)
    for (let i = 0; i <= n; i++) {
      const c = s + (L * i) / n,
        a = i ? c - L / n / 2 + w / 2 : s,
        b = i < n ? c + L / n / 2 - w / 2 : s + L;
      if (b - a > 0.15) mb.box(a, y, 0, b, y + h, out, 'xXyYZ');
    }
}
/**
 * Sweeps a profile [[offset, y, hex?, mat?], ...] along an outline of [x,z] points with mitred corners. The outside is on the
 * right when walking the outline (front wall left to right). Profile order: underside, outward, up, back inward.
 * smooth rounds the profile (domes), the corners stay sharp.
 */
export function sweep(mb, line, prof, { closed = true, smooth = false, skip } = {}) {
  const n = line.length,
    E = closed ? n : n - 1,
    N = [],
    Mv = [];
  for (let i = 0; i < E; i++) {
    const a = line[i],
      b = line[(i + 1) % n],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    N.push([-(b[1] - a[1]) / l, (b[0] - a[0]) / l, l]);
  }
  for (let i = 0; i < n; i++) {
    const p = closed ? N[(i + E - 1) % E] : N[Math.max(0, i - 1)],
      q = closed ? N[i % E] : N[Math.min(E - 1, i)],
      k = 1 + p[0] * q[0] + p[1] * q[1];
    Mv.push([(p[0] + q[0]) / k, (p[1] + q[1]) / k]);
  }
  const K = prof.length,
    acc = [0],
    sn = [];
  for (let k = 1; k < K; k++) {
    const l = Math.hypot(prof[k][0] - prof[k - 1][0], prof[k][1] - prof[k - 1][1]);
    acc.push(acc[k - 1] + l);
    sn.push([(prof[k][1] - prof[k - 1][1]) / (l || 1), -(prof[k][0] - prof[k - 1][0]) / (l || 1)]);
  }
  const vn = prof.map((_, k) => {
    const a = sn[Math.max(0, k - 1)],
      b = sn[Math.min(K - 2, k)];
    return [a[0] + b[0], a[1] + b[1]];
  });
  for (let i = 0; i < E; i++) {
    if (skip?.(i)) continue;
    const j = (i + 1) % n,
      A = line[i],
      B = line[j],
      ma = Mv[i],
      mm = Mv[j],
      [nx, nz, l] = N[i],
      tx = nz,
      tz = -nx,
      ua = ma[0] * tx + ma[1] * tz,
      ub = mm[0] * tx + mm[1] * tz;
    for (let k = 0; k < K - 1; k++) {
      const p = prof[k],
        q = prof[k + 1];
      if (q[2] !== undefined) mb.color(q[2]);
      if (q[3] !== undefined) mb.mat(q[3]);
      if (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) < 1e-4) continue;
      const na = smooth ? vn[k] : sn[k],
        nb = smooth ? vn[k + 1] : sn[k],
        v0 = Math.abs(sn[k][0]) > 0.99 ? p[1] : acc[k],
        v1 = Math.abs(sn[k][0]) > 0.99 ? q[1] : acc[k + 1];
      const o = mb.nv;
      mb.v(A[0] + ma[0] * p[0], p[1], A[1] + ma[1] * p[0], nx * na[0], na[1], nz * na[0], ua * p[0], v0);
      mb.v(B[0] + mm[0] * p[0], p[1], B[1] + mm[1] * p[0], nx * na[0], na[1], nz * na[0], l + ub * p[0], v0);
      mb.v(B[0] + mm[0] * q[0], q[1], B[1] + mm[1] * q[0], nx * nb[0], nb[1], nz * nb[0], l + ub * q[0], v1);
      mb.v(A[0] + ma[0] * q[0], q[1], A[1] + ma[1] * q[0], nx * nb[0], nb[1], nz * nb[0], ua * q[0], v1);
      mb.i3(o, o + 1, o + 2);
      mb.i3(o, o + 2, o + 3);
    }
  }
}
/** Outline of a rectangle for sweep. */
export const ring4 = (x0, z0, x1, z1) => [
  [x0, z1],
  [x1, z1],
  [x1, z0],
  [x0, z0],
];
/** Regular polygon for sweep, r = distance to the flat sides, the first side faces +z. */
export const ringN = (cx, cz, r, n) =>
  Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / n + (TAU * i) / n;
    return [cx + (Math.sin(a) * r) / Math.cos(Math.PI / n), cz + (Math.cos(a) * r) / Math.cos(Math.PI / n)];
  });
/** Round body from a profile [[r,y,hex?],...] with smooth normals around, and along the profile when smooth. */
export function lathe(mb, cx, cz, prof, seg, smooth = false) {
  const K = prof.length,
    sn = [];
  for (let k = 1; k < K; k++) {
    const dr = prof[k][0] - prof[k - 1][0],
      dy = prof[k][1] - prof[k - 1][1],
      l = Math.hypot(dr, dy) || 1;
    sn.push([dy / l, -dr / l, l]);
  }
  let acc = 0;
  for (let k = 0; k < K - 1; k++) {
    const p = prof[k],
      q = prof[k + 1];
    if (q[2] !== undefined) mb.color(q[2]);
    const f = (i) => {
        if (!smooth) return sn[k];
        const a = sn[Math.max(0, i - 1)],
          b = sn[Math.min(K - 2, i)];
        return [a[0] + b[0], a[1] + b[1]];
      },
      na = f(k),
      nb = f(k + 1),
      o = mb.nv,
      R = Math.max(p[0], q[0]);
    for (let i = 0; i <= seg; i++) {
      const t = (TAU * i) / seg,
        s = Math.sin(t),
        c = Math.cos(t);
      mb.v(cx + s * p[0], p[1], cz + c * p[0], s * na[0], na[1], c * na[0], t * R, acc);
      mb.v(cx + s * q[0], q[1], cz + c * q[0], s * nb[0], nb[1], c * nb[0], t * R, acc + sn[k][2]);
    }
    for (let i = 0; i < seg; i++) {
      const e = o + i * 2;
      if (p[0] > 1e-3) mb.i3(e, e + 2, e + 1);
      if (q[0] > 1e-3) mb.i3(e + 1, e + 2, e + 3);
    }
    acc += sn[k][2];
  }
}
/** Flat ring or disc lying at height y. */
export function annulus(mb, cx, cz, r0, r1, y, seg = 32, a0 = 0, a1 = TAU) {
  const o = mb.nv;
  for (let i = 0; i <= seg; i++) {
    const t = a0 + ((a1 - a0) * i) / seg,
      s = Math.sin(t),
      c = Math.cos(t);
    mb.v(cx + s * r0, y, cz + c * r0, 0, 1, 0, cx + s * r0, cz + c * r0);
    mb.v(cx + s * r1, y, cz + c * r1, 0, 1, 0, cx + s * r1, cz + c * r1);
  }
  for (let i = 0; i < seg; i++) {
    const e = o + i * 2;
    mb.i3(e + 1, e + 3, e + 2);
    if (r0 > 1e-3) mb.i3(e, e + 1, e + 2);
  }
}
/** Ring facing +z in the wall frame, front at z, side walls back to z - th. */
export function ringXY(mb, cx, cy, r0, r1, z, th, seg = 24) {
  const o = mb.nv;
  for (let i = 0; i <= seg; i++) {
    const t = (TAU * i) / seg,
      c = Math.cos(t),
      s = Math.sin(t);
    mb.v(cx + c * r0, cy + s * r0, z, 0, 0, 1, c * r0, s * r0);
    mb.v(cx + c * r1, cy + s * r1, z, 0, 0, 1, c * r1, s * r1);
    mb.v(cx + c * r1, cy + s * r1, z, c, s, 0, t * r1, 0);
    mb.v(cx + c * r1, cy + s * r1, z - th, c, s, 0, t * r1, th);
  }
  for (let i = 0; i < seg; i++) {
    const e = o + i * 4;
    if (r0 > 1e-3) mb.i3(e, e + 1, e + 4);
    mb.i3(e + 1, e + 5, e + 4);
    if (th) {
      mb.i3(e + 3, e + 7, e + 2);
      mb.i3(e + 2, e + 7, e + 6);
    }
  }
}
/** Clock on a wall: luminous face, bronze ring, twelve marks and hands. */
export function clock(mb, cx, cy, r, z = 0, lod = 0, rim = 0x6e8a78) {
  mb.use(0xfff6df, M.EMISSIVE, 60);
  ringXY(mb, cx, cy, 0, r * 0.9, z + 0.08, 0, lod ? 12 : 28);
  mb.use(rim);
  ringXY(mb, cx, cy, r * 0.88, r, z + 0.2, 0.2, lod ? 12 : 28);
  if (lod) return;
  mb.use(0x3a4660);
  for (let i = 0; i < 12; i++) {
    mb.push()
      .translate(cx, cy, z)
      .rotateZ((TAU * i) / 12);
    const w = i % 3 ? 0.03 : 0.055;
    mb.box(-w * r, r * 0.7, 0.08, w * r, r * 0.83, 0.11, 'xXyYZ');
    mb.pop();
  }
  for (const [t, l, w, y] of [
    [-TAU * (10.15 / 12), 0.48, 0.05, 0.14],
    [-TAU * (9 / 60), 0.7, 0.035, 0.18],
  ]) {
    mb.push().translate(cx, cy, z).rotateZ(t);
    mb.box(-w * r, -r * 0.12, y - 0.03, w * r, l * r, y, 'xXyYZ');
    mb.pop();
  }
}
/** Flight of steps rising towards -z: full width x0..x1, from (zf, y0) to y1. */
export function steps(mb, x0, x1, zf, y0, y1, n, run, hex = 0xe3e0d8, sides = 'xX') {
  mb.use(hex, M.STONE);
  for (let i = 0; i < n; i++)
    mb.box(x0, y0, zf - run * (i + 1), x1, y0 + ((y1 - y0) * (i + 1)) / n, zf - run * i, 'YZ' + sides);
}
/** Railing or balustrade along x in the wall frame, posts every `step` metres. */
export function balustrade(
  mb,
  x0,
  x1,
  y,
  z,
  hex,
  { h = 1, step = 0.55, w = 0.2, post = 4.4, th = 0.34, lod = 0 } = {},
) {
  mb.use(hex, M.STONE);
  if (lod) {
    mb.box(x0, y, z - th / 2, x1, y + h, z + th / 2, 'zZYxX');
    return;
  }
  mb.box(x0, y, z - th / 2, x1, y + 0.16, z + th / 2, 'zZYxX');
  mb.box(x0, y + h - 0.17, z - th / 2, x1, y + h, z + th / 2, 'zZyYxX');
  const np = Math.max(1, Math.round((x1 - x0) / post)),
    L = (x1 - x0) / np;
  for (let i = 0; i <= np; i++) {
    const p = x0 + L * i,
      a = Math.max(x0 + 0.01, p - 0.24),
      b = Math.min(x1 - 0.01, p + 0.24);
    mb.box(a, y + 0.16, z - th / 2 + 0.03, b, y + h - 0.17, z + th / 2 - 0.03, 'xXzZ');
  }
  for (let i = 0; i < np; i++) {
    const n = Math.floor((L - 0.6) / step);
    for (let k = 0; k < n; k++) {
      const p = x0 + L * i + L / 2 + (k - (n - 1) / 2) * step;
      mb.box(p - w / 2, y + 0.16, z - w / 2, p + w / 2, y + h - 0.17, z + w / 2, 'xXzZ');
    }
  }
}
/** Classical column with base and capital. */
export function column(mb, x, y, z, r, h, hex, lod = 0, order = 'plain') {
  mb.use(hex, M.STONE);
  const s = lod ? 6 : 14;
  if (lod) {
    mb.cyl(x, y, z, r, h, s, { cap: false });
    return;
  }
  mb.cbox(x, y, z, r * 2.7, r * 0.45, r * 2.7);
  lathe(
    mb,
    x,
    z,
    [
      [r * 1.3, y + r * 0.45],
      [r * 1.3, y + r * 0.75],
      [r * 1.06, y + r * 0.95],
      [r, y + r * 1.05],
      [r, y + h * 0.35],
      [r * 0.86, y + h - r * 1.3],
      [r * 1.0, y + h - r * 1.2],
      [r * 1.0, y + h - r * 1.05],
      [r * 0.88, y + h - r * 1.0],
      [r * (order === 'leaf' ? 1.25 : 1.2), y + h - r * 0.35],
    ],
    s,
  );
  mb.cbox(x, y + h - r * 0.35, z, r * 2.6, r * 0.35, r * 2.6, 'xXzZy');
}
/**
 * Ground made of axis aligned rectangles [x0,z0,x1,z1,y,hex,mat]; later ones win, y = null leaves a hole (under buildings).
 * Every spot is covered exactly once and height steps get a kerb face, so nothing can overlap. The far level merges cells and drops kerbs.
 */
export function ground(mb, rects, lod = 0, rim = -2, kerb = 0xdde2e5) {
  const u = (k) => [...new Set(rects.flatMap((r) => [r[k], r[k + 2]]))].sort((a, b) => a - b),
    X = u(0),
    Z = u(1),
    nx = X.length - 1,
    nz = Z.length - 1,
    C = new Array(nx * nz).fill(null);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = (X[i] + X[i + 1]) / 2,
        z = (Z[j] + Z[j + 1]) / 2;
      for (const r of rects) if (x > r[0] && x < r[2] && z > r[1] && z < r[3]) C[j * nx + i] = r;
    }
  const at = (i, j) => (i < 0 || j < 0 || i >= nx || j >= nz ? undefined : C[j * nx + i]);
  if (lod) {
    const done = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const c = at(i, j);
        if (!c || c[4] === null || done[j * nx + i]) continue;
        let e = i + 1,
          f = j + 1;
        const free = (p, q) => at(p, q) === c && !done[q * nx + p];
        while (e < nx && free(e, j)) e++;
        for (; f < nz; f++) {
          let ok = true;
          for (let p = i; p < e && ok; p++) ok = free(p, f);
          if (!ok) break;
        }
        for (let q = j; q < f; q++) for (let p = i; p < e; p++) done[q * nx + p] = 1;
        mb.use(c[5], c[6]).box(X[i], c[4], Z[j], X[e], c[4], Z[f], 'Y');
      }
    mb.use(kerb, M.CONCRETE).box(X[0], rim, Z[0], X[nx], 0, Z[nz], 'xXzZ');
    return;
  }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const c = at(i, j);
      if (!c || c[4] === null) continue;
      const a = [X[i], Z[j]],
        b = [X[i + 1], Z[j + 1]];
      mb.use(c[5], c[6]).box(a[0], c[4], a[1], b[0], c[4], b[1], 'Y');
      const side = (n, f) => {
        const y = n === undefined ? rim : n === null || n[4] === null ? c[4] : n[4];
        if (y < c[4] - 1e-3)
          (c[4] - y < 0.07 ? mb.use(c[5], c[6]) : mb.use(kerb, M.CONCRETE)).box(a[0], y, a[1], b[0], c[4], b[1], f);
      };
      side(at(i - 1, j), 'x');
      side(at(i + 1, j), 'X');
      side(at(i, j - 1), 'z');
      side(at(i, j + 1), 'Z');
    }
}
/** Rounded rectangle [x,z] points. */
export function roundRect(x0, z0, x1, z1, r, n = 4) {
  const p = [];
  for (const [cx, cz, a] of [
    [x1 - r, z1 - r, 0],
    [x1 - r, z0 + r, 1],
    [x0 + r, z0 + r, 2],
    [x0 + r, z1 - r, 3],
  ])
    for (let i = 0; i <= n; i++) {
      const t = ((a + i / n) * Math.PI) / 2;
      p.push([cx + r * Math.sin(t), cz + r * Math.cos(t)]);
    }
  return p;
}
/** Raised bed or traffic island: kerb ring and a top surface inside it. */
export function island(mb, poly, y0, y1, hex, mat, kerb = 0xdde2e5, kw = 0.22, sink = 0.06) {
  mb.use(kerb, M.CONCRETE);
  sweep(mb, poly, [
    [0, y0],
    [0, y1],
    [-kw, y1],
    [-kw, y1 - sink],
  ]);
  mb.use(hex, mat);
  const q = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[(i + n - 1) % n],
      b = poly[i],
      c = poly[(i + 1) % n],
      d1 = norm(b[0] - a[0], b[1] - a[1]),
      d2 = norm(c[0] - b[0], c[1] - b[1]),
      n1 = [-d1[1], d1[0]],
      n2 = [-d2[1], d2[0]],
      k = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    q.push([b[0] - (kw * (n1[0] + n2[0])) / k, b[1] - (kw * (n1[1] + n2[1])) / k]);
  }
  mb.poly(q, y1 - sink);
}
const norm = (x, y) => {
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
};
/** Quarter fillet that rounds the outer corner of a road: kerb corner at (x,z), arc towards (sx,sz). */
export function fillet(mb, x, z, sx, sz, r, y, hex, mat, y0 = 0) {
  const c = [x + sx * r, z + sz * r],
    arc = [];
  for (let i = 0; i <= 5; i++) {
    const t = (Math.PI / 2) * (i / 5);
    arc.push([c[0] - sx * r * Math.cos(t), c[1] - sz * r * Math.sin(t)]);
  }
  mb.use(hex, mat);
  const flip = sx * sz > 0;
  for (let i = 0; i < 5; i++) {
    const a = arc[i],
      b = arc[i + 1];
    flip ? mb.tri([x, y, z], [a[0], y, a[1]], [b[0], y, b[1]]) : mb.tri([x, y, z], [b[0], y, b[1]], [a[0], y, a[1]]);
  }
  mb.use(0xdde2e5, M.CONCRETE);
  for (let i = 0; i < 5; i++) {
    const a = arc[i],
      b = arc[i + 1];
    flip
      ? mb.quad([b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], y, a[1]], [b[0], y, b[1]])
      : mb.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y, b[1]], [a[0], y, a[1]]);
  }
}
// Raised letters: strokes on a 10 x 10 grid.
const GLYPH = {
  霁: '1,10,9,10 .5,8.6,9.5,8.6 .5,8.6,.5,7.2 9.5,8.6,9.5,7.2 5,10,5,6.4 2,7.6,3.6,7.3 2,6.6,3.6,6.3 6.4,7.6,8,7.3 6.4,6.6,8,6.3 1,5.1,9,5.1 7.4,5,2,2.2 2.8,5,8.6,2.2 3.6,2.6,2.6,0 6.6,2.6,6.6,0',
  海: '.8,9.4,2,8.4 .2,6.6,1.5,5.6 .4,.6,2,3.8 4.3,10,3,7.4 3.8,8.6,9.6,8.6 4.3,7,9,7 4.3,7,3.6,1.6 3.6,1.6,9.4,1.6 9,7,8.5,.2 2.8,4.3,10,4.3 6,6.4,6.7,5.3 5.7,3.7,6.4,2.5',
  中: '1.2,7.6,8.8,7.6 1.2,7.6,1.2,3.2 8.8,7.6,8.8,3.2 1.2,3.8,8.8,3.8 5,10,5,0',
  央: '2,8,8,8 2,8,2,4.6 8,8,8,4.6 .4,4.6,9.6,4.6 5,10,5,4.6 5,4.6,1,.2 5,4.6,9,.2',
  站: '2.4,10,2.4,8.6 .3,8.1,4.6,8.1 1.3,6.6,1.8,3 3.8,6.6,3.1,3 .2,1.5,4.8,2.2 7,10,7,5 7,7.6,9.8,7.6 5.4,5,9.4,5 5.4,5,5.4,0 9.4,5,9.4,0 5.4,.8,9.4,.8',
  大: '.6,6.6,9.4,6.6 5,10,5,6.6 5,6.6,1,.2 5,6.6,9,.2',
  讲: '1,9.6,2.2,8.6 .3,6.4,2.2,6.4 2.2,6.4,2.2,1 2.2,1,3.5,2.2 4.2,7.4,9.6,7.4 3.8,4.2,10,4.2 5.8,9.8,5.6,4.2 5.6,4.2,4.2,.2 8.2,9.8,8.2,0',
  堂: '5,10,5,8.4 2.2,9.7,3,8.6 7.8,9.7,7,8.6 .8,8,9.2,8 .8,8,.8,6.8 9.2,8,9.2,6.8 3,6.5,7,6.5 3,4.9,7,4.9 3,6.5,3,4.9 7,6.5,7,4.9 2,3,8,3 5,4.4,5,.5 .8,.5,9.2,.5',
  学: '1.8,9.8,2.6,8.4 5,10,5,8.6 8.2,9.8,7.2,8.4 .8,8,9.2,8 .8,8,.8,6.6 9.2,8,9.2,6.6 3,6.2,7.4,6.2 7.4,6.2,5.2,4.8 5.2,4.8,5.2,.6 5.2,.6,3.8,.6 .8,3.4,9.2,3.4',
  国: '1,9.4,9,9.4 1,.6,9,.6 1,9.4,1,.6 9,9.4,9,.6 2.6,7.6,7.4,7.6 3,5.2,7,5.2 2.4,2.4,7.6,2.4 5,7.6,5,2.4 6,4.4,6.9,3.5',
  会: '5,10,.6,6 5,10,9.4,6 3,6,7,6 1.4,4,8.6,4 4.4,4,2.2,1 2.2,1,7.4,1.4 6.4,2.8,8.2,.2',
  地: '.2,6.6,3.8,6.6 2,9.6,2,2.2 0,1.6,4,2.6 4.4,5,9.2,6.8 9.2,6.8,9,3 6.9,9.8,6.9,2.6 4.9,8.2,4.9,.8 4.9,.8,9.7,.8 9.7,.8,9.7,2.3',
  铁: '1.6,10,.2,7.4 1.2,8,4,8 .7,5.6,3.9,5.6 2.2,8,2.2,1 2.2,1,3.9,2 5.8,9.4,4.9,7 5.4,7.8,9.6,7.8 4.6,4.8,10,4.8 7.4,10,7.4,4.8 7.4,4.8,4.8,.2 7.4,4.8,10,.2',
};
/** Text of raised strokes centred at (cx,cy) in the wall frame; spacing in glyph widths. */
export function glyphs(mb, text, cx, cy, size, hex, { z = 0, th = 0.12, gap = 1.25, mat = M.EMISSIVE, w = 0.11 } = {}) {
  mb.use(hex, mat, 70);
  [...text].forEach((ch, i) => {
    const ox = cx + (i - (text.length - 1) / 2) * size * gap - size / 2;
    (GLYPH[ch] || '').split(' ').forEach((s, k) => {
      const [a, b, c, d] = s.split(',').map((v) => (+v / 10) * size);
      const l = Math.hypot(c - a, d - b);
      if (!l) return;
      mb.push()
        .translate(ox + a, cy - size / 2 + b, z)
        .rotateZ(Math.atan2(d - b, c - a));
      const t = th - (k % 5) * 0.013;
      mb.box(-size * w * 0.45, (-size * w) / 2, 0, l + size * w * 0.45, (size * w) / 2, t, 'xXyYZ');
      mb.pop();
    });
  });
}
/** Cast iron candelabra with 1, 3 or 5 globes. */
export function candelabra(mb, x, y, z, h = 5.2, globes = 5, hex = 0x5f7f78, lod = 0) {
  if (lod) return;
  mb.use(hex);
  lathe(
    mb,
    x,
    z,
    [
      [0.34, y],
      [0.34, y + 0.3],
      [0.2, y + 0.5],
      [0.2, y + 0.95],
      [0.11, y + 1.1],
      [0.075, y + h - 0.7],
      [0.15, y + h - 0.6],
      [0.06, y + h - 0.45],
      [0.06, y + h - 0.12],
    ],
    8,
  );
  const G = (gx, gy, gz, r) => mb.use(0xfff3d2, M.EMISSIVE, 90).sphere(gx, gy, gz, r, 8, 6);
  G(x, y + h, z, 0.26);
  for (let i = 1; i < globes; i++) {
    const a = (TAU * i) / (globes - 1),
      s = Math.sin(a),
      c = Math.cos(a);
    mb.use(hex).tube(
      [
        [x, y + h - 0.95, z],
        [x + s * 0.45, y + h - 1.05, z + c * 0.45],
        [x + s * 0.68, y + h - 0.75, z + c * 0.68],
      ],
      0.035,
      4,
    );
    G(x + s * 0.68, y + h - 0.56, z + c * 0.68, 0.2);
  }
}
/** Bench with back rest along local x. */
export function bench(mb, x, y, z, yaw = 0, l = 1.8) {
  mb.push().translate(x, y, z).rotateY(yaw);
  mb.use(0xb98a5e, M.WOOD)
    .box(-l / 2, 0.4, -0.22, l / 2, 0.46, 0.22, 'xXyYzZ')
    .box(-l / 2, 0.6, -0.3, l / 2, 0.9, -0.24, 'xXyYzZ');
  mb.use(0x5f6f88);
  for (const s of [-1, 1])
    mb.box(s * l * 0.4 - 0.04, 0, -0.29, s * l * 0.4 + 0.04, 0.399, 0.16, 'xXzZ').box(
      s * l * 0.4 - 0.04,
      0.47,
      -0.34,
      s * l * 0.4 + 0.04,
      0.88,
      -0.301,
      'xXzY',
    );
  mb.pop();
}
/** Blossom clumps at [x,z] points. */
export function flowers(mb, pts, y, rng, cols, r = 0.36) {
  for (const [x, z] of pts)
    mb.use(rng.pick(cols), M.LEAVES).sphere(x + rng.f(-0.1, 0.1), y, z + rng.f(-0.1, 0.1), r * rng.f(0.8, 1.15), 6, 3, {
      half: true,
      sy: 0.85,
    });
}
/** Round flower bed: clipped hedge ring and three rings of blossom. */
export function flowerRound(mb, cx, y, cz, R, rng, cols) {
  mb.use(0x4f9a5f, M.LEAVES);
  lathe(
    mb,
    cx,
    cz,
    [
      [R, y],
      [R, y + 0.5],
      [R - 0.4, y + 0.5],
      [R - 0.4, y + 0.12],
    ],
    28,
  );
  mb.use(0x7fbf63, M.LEAVES);
  annulus(mb, cx, cz, 0, R - 0.4, y + 0.12, 20);
  [
    [R * 0.7, 0],
    [R * 0.45, 1],
    [R * 0.17, 2],
  ].forEach(([q, k]) => {
    const n = Math.max(3, Math.round((q * TAU) / 0.72));
    flowers(
      mb,
      Array.from({ length: n }, (_, i) => [cx + Math.sin((TAU * i) / n) * q, cz + Math.cos((TAU * i) / n) * q]),
      y + 0.08 + k * 0.05,
      rng,
      [cols[k % cols.length], cols[(k + 1) % cols.length]],
      0.36 + k * 0.05,
    );
  });
}
/** Tree that is a shared prop near by and a cheap painted crown on the far level. */
export function tree(mb, out, id, x, y, z, rng, lod, scale = 1, hex = 0x6fb45c, h = 9) {
  const yaw = rng.f(0, 6.28),
    s = scale * rng.f(0.88, 1.12),
    seed = rng.uint();
  if (!lod) {
    out.inst(id, x, y, z, yaw, s, seed & 0xffff);
    return;
  }
  mb.use(hex, M.LEAVES);
  const k = h * s;
  if (id === 'tree_ginkgo' || id === 'tree_cedar')
    mb.cyl(x, y + k * 0.2, z, k * 0.26, k * 0.8, 5, { r1: k * 0.05, cap: false });
  else mb.sphere(x, y + k * 0.6, z, k * 0.45, 5, 3, { sy: id === 'tree_pine' ? 0.5 : 0.8 });
}
/** Fluttering flag on a pole. */
export function flagpole(mb, x, y, z, h, hex, lod = 0) {
  if (lod) return;
  mb.use(0xe8ecee)
    .cyl(x, y, z, 0.11, h, 6, { r1: 0.06 })
    .sphere(x, y + h + 0.1, z, 0.16, 6, 4);
  mb.use(hex);
  const a = [
    [0, 0],
    [0.8, 0.18],
    [1.6, -0.1],
    [2.4, 0.12],
  ];
  for (let i = 0; i < 3; i++) {
    const [p, q] = a[i],
      [r, s] = a[i + 1],
      t = y + h - 0.2,
      b = t - 1.5,
      A = [x + 0.08 + p, b, z + q],
      B = [x + 0.08 + r, b, z + s],
      C = [x + 0.08 + r, t, z + s],
      D = [x + 0.08 + p, t, z + q];
    mb.quad(A, B, C, D);
    mb.quad(B, A, D, C);
  }
}

// ------------------------------------------------------------------------------------------------ the station
const BRICK = 0xcf7860,
  STONE = 0xf2ebdc,
  SLATE = 0x66788f,
  COPPER = 0x86bba6,
  COPPER_D = 0x6fa693,
  GRANITE = 0xc9c6c0,
  GL = 0xa9cfe6;
const S = { hex: BRICK, mat: M.BRICK, trim: STONE, glass: GL, sash: 0xf3f1ea };
const Y0 = 0.15,
  FL = 0.6,
  E1 = 6.2,
  E2 = 11,
  E3 = 15.2,
  CORN = 16.4,
  ZF = -27,
  ZB = -49,
  ZC = -38,
  DX = 104,
  AP = 17;
const CORNICE = (y, k = 1) => [
  [0, y],
  [0.18 * k, y],
  [0.18 * k, y + 0.42],
  [0.5 * k, y + 0.7],
  [0.72 * k, y + 0.78],
  [0.72 * k, y + 1.08],
  [0.05, y + 1.2],
];
const band = (y, h, out = 0.14) => [
  [0, y],
  [out, y],
  [out, y + h],
  [0, y + h + 0.03],
];
const ROWS = [
  {
    y0: Y0,
    y1: E1,
    w: 2.1,
    c: 1.75,
    d: 5.15,
    rise: 1.05,
    mx: 2,
    my: 2,
    trim: 0.34,
    quoin: true,
    vous: 8,
    sill: true,
    key: true,
  },
  {
    y0: E1,
    y1: E2,
    w: 1.75,
    c: 7.25,
    d: 9.75,
    mx: 2,
    my: 3,
    trim: 0.26,
    sill: true,
    alt: [{ hood: 'tri' }, { hood: 'arc' }],
  },
  { y0: E2, y1: E3, w: 1.7, c: 11.95, d: 14.25, rise: 0.5, mx: 2, my: 2, trim: 0.26, quoin: true, vous: 6, sill: true },
];
const STRIPE_Y = [2.6, 3.5, 4.4, 7.9, 8.8, 12.5, 13.3];

/** Straight wall with the standard three storeys. */
function wall(mb, x0, z0, x1, z1, n, lod, rows = ROWS) {
  onWall(mb, x0, z0, x1, z1, (L) => {
    if (lod) {
      mb.use(BRICK);
      mb.facade(0, 0, L, 0, Y0, E3, M.WIN_ARCH, L / n, 5, BRICK);
      mb.use(STONE, M.STONE);
      for (const [y, h] of [
        [E1 - 0.3, 0.7],
        [E2 - 0.3, 0.5],
      ])
        mb.box(0, y, 0, L, y + h, 0.2, 'yYZ');
      mb.box(0, E3, 0, L, CORN, 0.7, 'yYZ');
      mb.use(GRANITE, M.STONE).box(0, Y0, 0, L, 1.35, 0.22, 'YZ');
      return;
    }
    grid(mb, 0, L, n, rows, S);
    stripes(mb, 0, L, n, STRIPE_Y, 3.0, STONE);
  });
}
/** Dormer standing in the steep part of a mansard, front plane at local z = 0 of the wall frame. */
function dormer(mb, cx, y, w, h, dep, kind, lod) {
  const a = cx - w / 2,
    b = cx + w / 2,
    r = kind === 'tri' ? h * 0.36 : w * 0.42;
  mb.use(STONE, M.STONE);
  if (lod) {
    mb.box(a, y, -dep, b, y + h, 0, 'xXZ');
    pediment(mb, cx, y + h, w / 2 + 0.15, r, -dep, 0.1, kind === 'tri' ? 2 : 4, COPPER, M.PLAIN);
    return;
  }
  bay(
    mb,
    a,
    b,
    y,
    y + h,
    { w: w - 0.8, c: y + 0.45, d: y + h - 0.15, rise: kind === 'tri' ? 0 : (w - 0.8) / 2, mx: 2, my: 2, rev: 0.2 },
    { ...S, hex: STONE, mat: M.STONE },
  );
  mb.use(STONE, M.STONE)
    .box(a, y, -dep, b, y + h, 0, 'xX')
    .box(a - 0.1, y - 0.18, -0.2, b + 0.1, y, 0.16, 'xXyYZ');
  pediment(mb, cx, y + h, w / 2 + 0.28, r + 0.14, -dep, 0.28, kind === 'tri' ? 2 : 10, COPPER, M.ROOF_METAL);
  pediment(mb, cx, y + h + 0.08, w / 2 - 0.08, r - 0.12, 0.28, 0.33, kind === 'tri' ? 2 : 10, STONE);
}
/** Mansard roof between two gable planes along x, over the depth zb..zf. */
function mansard(mb, xa, xb, zf, zb, lod, y0 = CORN, y1 = 21.4, y2 = 23.4) {
  const zm = (zf + zb) / 2,
    f = [
      [zf - 0.5, y0],
      [zf - 2.9, y1],
    ],
    L = xb - xa,
    T = 0.35;
  mb.use(SLATE, M.ROOF_SHINGLE);
  const strip = (z0, a, z1, b) => {
    const s = Math.hypot(z1 - z0, b - a),
      uv = [
        [0, 0],
        [L, 0],
        [L, s],
        [0, s],
      ];
    mb.quad([xa, a, z0], [xb, a, z0], [xb, b, z1], [xa, b, z1], uv);
    const m = (z) => 2 * zm - z;
    mb.quad([xb, a, m(z0)], [xa, a, m(z0)], [xa, b, m(z1)], [xb, b, m(z1)], uv);
  };
  strip(...f[0], ...f[1]);
  mb.use(COPPER, M.ROOF_METAL);
  strip(f[1][0] + 0.18, y1, f[1][0] + 0.18, y1 + T);
  strip(f[1][0] + 0.18, y1 + T, zm, y2);
  if (!lod) {
    mb.use(COPPER_D);
    for (const s of [1, -1]) {
      const z = zm + s * (f[1][0] + 0.18 - zm);
      mb.box(xa, y1 - 0.02, Math.min(z, z - s * 0.18), xb, y1, Math.max(z, z - s * 0.18), 'y');
    }
    mb.box(xa, y2 - 0.08, zm - 0.22, xb, y2 + 0.24, zm + 0.22, 'zZY');
    for (let x = xa + 1.2; x < xb - 1; x += 1.4)
      mb.box(x - 0.07, y2 + 0.24, zm - 0.07, x + 0.07, y2 + 0.72, zm + 0.07, 'xXzZY');
  }
}
function chimney(mb, x, z, y0, y1, lod) {
  mb.use(BRICK, M.BRICK).cbox(x, y0, z, 2.2, y1 - y0, 1.3, lod ? 'xXzZY' : 'xXzZ');
  if (lod) return;
  mb.use(STONE, M.STONE).cbox(x, y1, z, 2.6, 0.4, 1.7, 'xXzZyY');
  mb.cbox(x, y1 - 1.6, z, 2.3, 0.3, 1.4, 'xXzZyY');
  mb.use(0xb9695a);
  for (const d of [-0.65, 0, 0.65]) mb.cyl(x + d, y1 + 0.4, z, 0.2, 0.7, 7, { r1: 0.16 });
}

/** Wing between x = xa and xb: front and back walls, cornices, parapet, mansard with dormers. */
function wing(mb, xa, xb, n, lod, cut = []) {
  wall(mb, xa, ZF, xb, ZF, n, lod);
  wall(mb, xb, ZB, xa, ZB, n, lod);
  for (const [p, q] of [
    [
      [xa, ZF],
      [xb, ZF],
    ],
    [
      [xb, ZB],
      [xa, ZB],
    ],
  ]) {
    const L = [p, q],
      o = { closed: false };
    if (lod) {
      mb.use(STONE, M.STONE);
      sweep(
        mb,
        L,
        [
          [0, CORN - 0.05],
          [0.72, CORN - 0.05],
          [-0.4, CORN + 0.02],
        ],
        o,
      );
      continue;
    }
    mb.use(GRANITE, M.STONE);
    sweep(
      mb,
      L,
      [
        [0.22, Y0],
        [0.22, 1.15],
        [0, 1.3],
      ],
      o,
    );
    mb.use(STONE, M.STONE);
    sweep(mb, L, band(5.75, 0.62), o);
    sweep(mb, L, band(10.75, 0.42), o);
    sweep(mb, L, CORNICE(E3), o);
    sweep(
      mb,
      L,
      [
        [0.05, CORN],
        [0.05, CORN + 0.2],
        [-0.42, CORN + 0.2],
        [-0.42, CORN - 0.1],
      ],
      o,
    );
  }
  if (!lod)
    for (const [x0, z0, x1, z1] of [
      [xa, ZF, xb, ZF],
      [xb, ZB, xa, ZB],
    ])
      onWall(mb, x0, z0, x1, z1, (L) => {
        mb.use(STONE, M.STONE);
        const m = Math.round(((L / n) * n) / 0.9);
        for (let i = 0; i < m; i++) {
          const x = (L * (i + 0.5)) / m;
          mb.box(x - 0.14, E3 + 0.43, 0.18, x + 0.14, E3 + 0.69, 0.46, 'xXyZ');
        }
        balustrade(mb, 0.1, L - 0.1, CORN + 0.2, -0.18, STONE, { h: 0.85, step: 0.62, w: 0.22, post: L / n });
      });
  mansard(mb, xa, xb, ZF, ZB, lod);
  for (let i = 0; i < n; i++) {
    if (lod && i & 1) continue;
    const x = xa + ((xb - xa) * (i + 0.5)) / n;
    if (cut.some(([a, b]) => x > a - 1.2 && x < b + 1.2)) continue;
    onWall(mb, xa, ZF - 0.95, xb, ZF - 0.95, () =>
      dormer(mb, x - xa, CORN + 0.7, 1.9, 2.1, 2.2, i & 1 ? 'arc' : 'tri', lod),
    );
    onWall(mb, xb, ZB + 0.95, xa, ZB + 0.95, () =>
      dormer(mb, xb - x, CORN + 0.7, 1.9, 2.1, 2.2, i & 1 ? 'arc' : 'tri', lod),
    );
  }
}
/** Small projecting gabled pavilion that breaks the long wing, front (dir 1) or back (dir -1). */
function pavilion(mb, cx, w, dir, lod) {
  const z = dir > 0 ? ZF : ZB,
    p = 1.5 * dir,
    a = cx - (w / 2) * dir,
    b = cx + (w / 2) * dir,
    H = 18.2;
  const line = [
      [a, z],
      [a, z + p],
      [b, z + p],
      [b, z],
    ],
    o = { closed: false };
  onWall(mb, a, z + p, b, z + p, (L) => {
    if (lod) {
      mb.facade(0, 0, L, 0, Y0, H, M.WIN_ARCH, 3.3, 5, BRICK);
      pediment(mb, L / 2, H, L / 2 + 0.5, 4.2, -4, 0.4, 6, COPPER, M.ROOF_METAL);
      pediment(mb, L / 2, H + 0.2, L / 2 - 0.4, 3.4, 0.4, 0.5, 6, BRICK, M.BRICK);
      return;
    }
    bay(
      mb,
      0,
      L,
      Y0,
      E1,
      { w: 4.6, c: FL, d: 5.35, rise: 1.9, mx: 4, my: 1, fan: 6, door: true, trim: 0.45, key: true, n: 16 },
      S,
    );
    grid(
      mb,
      0,
      L,
      3,
      [
        { ...ROWS[1], alt: null, hood: 'flat', w: 1.6 },
        { ...ROWS[2], y1: H, w: 1.6, d: 14.9, rise: 0.8 },
      ],
      S,
    );
    stripes(mb, 0, L, 1, [1.9, 2.8, 3.7, 4.6], 6.2, STONE);
    stripes(mb, 0, L, 3, [7.9, 8.8, 12.5, 13.3, 14.1], 2.5, STONE);
    pediment(mb, L / 2, H, L / 2 + 0.3, 4.15, -4, 0.1, 14, COPPER, M.ROOF_METAL);
    pediment(mb, L / 2, H, L / 2 + 0.55, 4.4, -0.5, 0.42, 14, STONE, M.STONE, true);
    pediment(mb, L / 2, H + 0.2, L / 2 - 0.35, 3.5, 0.42, 0.47, 14, BRICK, M.BRICK);
    mb.use(STONE, M.STONE);
    ringXY(mb, L / 2, H + 1.75, 0.95, 1.35, 0.6, 0.13, 18);
    pane(mb, outline(L / 2 - 0.95, L / 2 + 0.95, H + 1.74, H + 2.7, 0.95, 8), 0.52, GL);
    pane(
      mb,
      [
        [L / 2 - 0.95, H + 1.75],
        [L / 2 - 0.67, H + 1.08],
        [L / 2, H + 0.8],
        [L / 2 + 0.67, H + 1.08],
        [L / 2 + 0.95, H + 1.75],
      ],
      0.52,
      GL,
    );
    mb.use(STONE, M.STONE);
    lathe(
      mb,
      L / 2,
      -0.05,
      [
        [0.42, H + 4.3],
        [0.5, H + 4.7],
        [0.2, H + 4.9],
        [0.42, H + 5.3],
        [0.3, H + 5.7],
        [0, H + 6.3],
      ],
      8,
    );
  });
  mb.use(BRICK, M.BRICK);
  for (const [e, f] of [
    [line[0], line[1]],
    [line[2], line[3]],
  ])
    mb.quad([e[0], Y0, e[1]], [f[0], Y0, f[1]], [f[0], H, f[1]], [e[0], H, e[1]]);
  if (lod) return;
  mb.use(GRANITE, M.STONE);
  const half = (s) =>
    s < 0 ? [line[0], line[1], [cx - 2.9 * dir, z + p]] : [[cx + 2.9 * dir, z + p], line[2], line[3]];
  for (const s of [-1, 1])
    sweep(
      mb,
      half(s),
      [
        [0.24, Y0],
        [0.24, 1.17],
        [0, 1.32],
      ],
      o,
    );
  mb.use(STONE, M.STONE);
  sweep(mb, line, band(5.95, 0.5, 0.2), o);
  sweep(mb, line, band(10.7, 0.46, 0.18), o);
  sweep(mb, line, CORNICE(H - 0.95, 0.75), o);
  onWall(mb, a, z + p, b, z + p, (L) => steps(mb, L / 2 - 2.9, L / 2 + 2.9, 1.2, Y0, FL, 3, 0.4));
}
/** Octagonal entrance hall with its copper dome. */
function dome(mb, cx, lod) {
  const P = ringN(cx, ZC, AP, 8),
    F = (i) => [P[i], P[(i + 1) % 8]],
    inner = [2, 6]; // sides 2 and 6 are covered by the wings
  for (let i = 0; i < 8; i++) {
    const [p, q] = F(i),
      hidden = inner.includes(i),
      diag = i & 1,
      near = diag && (i === 1 || i === 5); // near: the visible part of a diagonal is its first 8.5 m
    onWall(mb, p[0], p[1], q[0], q[1], (L) => {
      if (hidden) {
        mb.use(BRICK, M.BRICK).box(0, CORN - 0.6, 0, L, CORN, 0, 'Z');
        return;
      }
      if (lod) {
        mb.facade(0, 0, L, 0, diag ? Y0 : E2, E3, M.WIN_ARCH, diag ? 4.6 : 2.8, 5, BRICK);
        if (!diag) {
          mb.use(BRICK, M.BRICK).box(0, Y0, 0, L, E2, 0, 'Z');
          pane(mb, outline(L / 2 - 4, L / 2 + 4, FL, 10, 4, 8), 0.15, 0xc5dcea);
        }
        return;
      }
      if (!diag) {
        bay(
          mb,
          0,
          L,
          Y0,
          E2,
          {
            w: 7.4,
            c: FL,
            d: 9.7,
            rise: 3.7,
            mx: 6,
            my: 2,
            fan: 10,
            door: true,
            trim: 0.62,
            out: 0.16,
            key: true,
            n: 24,
            rev: 0.7,
            bar: 0.13,
          },
          S,
        );
        grid(mb, 0, L, 5, [{ ...ROWS[2], w: 1.5, quoin: false, d: 14.4, rise: 0.75 }], S);
        stripes(mb, 0, L, 1, [1.8, 2.7, 3.6, 4.5, 5.4, 7.2, 8.1, 9], 9.2, STONE);
        stripes(mb, 0, L, 5, [12.5, 13.3], 2.2, STONE);
        mb.use(STONE, M.STONE);
        for (const s of [-1, 1]) {
          mb.use(GRANITE, M.STONE).cbox(L / 2 + s * 5.4, FL - 0.45, 0.35, 1.0, 1.2, 0.7, 'xXZY');
          column(mb, L / 2 + s * 5.4, 1.35, 0.42, 0.36, 8.6, STONE, 0);
        }
        mb.use(STONE, M.STONE).box(L / 2 - 6.1, 9.95, 0, L / 2 + 6.1, 10.7, 0.95, 'xXyYZ');
        for (let k = 1; k < 6; k += 2)
          mb.use(0x8f6a4a, M.WOOD).box(
            L / 2 - 3.7 + (7.4 * k) / 6 - 1.02,
            1.6,
            -0.6,
            L / 2 - 3.7 + (7.4 * k) / 6 + 1.02,
            1.72,
            -0.55,
            'yYZxX',
          );
        steps(mb, L / 2 - 6.1, L / 2 + 6.1, 2.7, Y0, FL, 3, 0.4);
        mb.use(0xe3e0d8, M.STONE)
          .box(L / 2 - 6.1, FL, 0, L / 2 + 6.1, FL, 1.5, 'Y')
          .box(L / 2 - 6.1, Y0, 0, L / 2 + 6.1, FL, 1.5, 'xX');
      } else {
        const cxx = near ? 4.6 : L - 4.6;
        for (const r of ROWS)
          bay(
            mb,
            0,
            L,
            r.y0,
            r.y1,
            {
              ...r,
              cx: cxx,
              w: r.y0 < 1 ? 2.6 : 2.3,
              rise: r.rise ? (r.y0 < 1 ? 1.3 : 0.6) : 0,
              d: r.d,
              hood: r.alt ? 'tri' : 0,
              mx: 3,
            },
            S,
          );
        mb.use(STONE, M.STONE);
        for (const y of STRIPE_Y)
          for (const [a, b] of near
            ? [
                [0.2, 2.6],
                [6.6, 8.4],
              ]
            : [
                [L - 2.6, L - 0.2],
                [L - 8.4, L - 6.6],
              ])
            mb.box(a, y, 0, b, y + 0.28, 0.035, 'xXyYZ');
      }
    });
  }
  // mouldings; the first storey bands only where the walls are visible
  const vis = (i) => inner.includes(i);
  mb.use(STONE, M.STONE);
  if (!lod) {
    mb.use(GRANITE, M.STONE);
    sweep(
      mb,
      P,
      [
        [0.26, Y0],
        [0.26, 1.2],
        [0, 1.36],
      ],
      { skip: (i) => i === 0 || i === 4 || vis(i) },
    );
    mb.use(STONE, M.STONE);
    sweep(mb, P, band(5.9, 0.55, 0.18), { skip: (i) => i === 0 || i === 4 || vis(i) });
    sweep(mb, P, band(10.72, 0.5, 0.2), { skip: vis });
    sweep(mb, P, CORNICE(E3 + 0.05, 1.25));
  } else {
    sweep(mb, P, [
      [0, E3],
      [0.85, E3 + 0.2],
      [0.85, CORN],
      [0, CORN + 0.1],
    ]);
    sweep(
      mb,
      P,
      [
        [0, E2 - 0.3],
        [0.2, E2 - 0.3],
        [0.2, E2 + 0.3],
        [0, E2 + 0.3],
      ],
      { skip: vis },
    );
  }
  mb.use(COPPER, M.ROOF_METAL);
  sweep(mb, P, [
    [0.05, CORN + 0.05],
    [-1.45, CORN + 0.6],
  ]);
  // attic drum, one storey, with a big lunette dormer on every side
  const D = ringN(cx, ZC, AP - 1.4, 8),
    YA = 21.6;
  for (let i = 0; i < 8; i++) {
    const p = D[i],
      q = D[(i + 1) % 8];
    onWall(mb, p[0], p[1], q[0], q[1], (L) => {
      if (lod) {
        mb.use(BRICK, M.BRICK).box(0, CORN + 0.4, 0, L, YA, 0, 'Z');
        mb.use(GL, M.GLASS).box(L / 2 - 2.6, 18, 0, L / 2 + 2.6, 20.6, 0.12, 'xXYZ');
        return;
      }
      bay(
        mb,
        0,
        L,
        CORN + 0.4,
        YA,
        { w: 5.6, c: 17.9, d: 20.7, rise: 2.8, mx: 4, fan: 8, trim: 0.5, key: true, n: 20, out: 0.12 },
        S,
      );
      stripes(mb, 0, L, 1, [17.9, 18.8, 19.7], 7.2, STONE);
    });
  }
  mb.use(STONE, M.STONE);
  sweep(
    mb,
    D,
    lod
      ? [
          [0, YA],
          [0.8, YA + 0.3],
          [0.8, YA + 0.8],
          [0, YA + 0.9],
        ]
      : CORNICE(YA, 1.15),
  );
  // dome: bell curve over the octagon
  const y = YA + 1.0,
    dp = [
      [0.55, y],
      [0.5, y + 0.45],
      [-0.25, y + 0.9],
      [-0.35, y + 2.4],
      [-0.95, y + 4.6],
      [-2.1, y + 6.8],
      [-3.9, y + 8.9],
      [-6.2, y + 10.7],
      [-8.8, y + 12],
      [-10.9, y + 12.7],
      [-11.7, y + 12.9],
    ].filter((_, i) => !lod || [0, 2, 4, 6, 8, 10].includes(i));
  mb.use(COPPER, M.ROOF_METAL);
  sweep(mb, D, dp, { smooth: true });
  const k = Math.cos(Math.PI / 8);
  if (!lod)
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI / 8 + (TAU * i) / 8,
        R = AP - 1.4;
      mb.use(COPPER_D);
      mb.tube(
        dp.slice(1).map(([o, yy]) => [cx + (Math.sin(a) * (R + o)) / k, yy + 0.02, ZC + (Math.cos(a) * (R + o)) / k]),
        0.26,
        6,
      );
    }
  for (let i = 0; i < 8; i++) {
    const a = (TAU * i) / 8;
    mb.push()
      .translate(cx, 0, ZC)
      .rotateY(a)
      .translate(0, 0, AP - 1.45);
    dormer(mb, 0, y + 1.4, 2.3, 2.2, 3.4, 'arc', lod);
    mb.pop();
    if (lod) continue;
    mb.push()
      .translate(cx, 0, ZC)
      .rotateY(a)
      .translate(0, y + 7.7, AP - 4.25)
      .rotateX(-0.72);
    mb.use(STONE, M.STONE);
    ringXY(mb, 0, 0, 0.55, 0.85, 0.35, 0.8, 14);
    mb.use(0x7fb2e0, M.GLASS);
    ringXY(mb, 0, 0, 0, 0.6, 0.22, 0, 14);
    mb.pop();
  }
  // lantern
  const yl = y + 12.9,
    Q = ringN(cx, ZC, AP - 1.4 - 11.7, 8);
  mb.use(STONE, M.STONE);
  sweep(mb, Q, [
    [0, yl - 0.05],
    [0.35, yl + 0.1],
    [0.35, yl + 0.5],
    [-3.5, yl + 0.5],
  ]);
  if (lod) {
    mb.use(GL, M.CURTAIN_GRID, 20, 30);
    mb.cyl(cx, yl + 0.5, ZC, 2.3, 3.2, 8, { cap: false, matUV: [8, 1] });
  } else {
    const R = ringN(cx, ZC, 2.3, 8);
    for (let i = 0; i < 8; i++) {
      const p = R[i],
        q = R[(i + 1) % 8];
      onWall(mb, p[0], p[1], q[0], q[1], (L) =>
        bay(
          mb,
          0,
          L,
          yl + 0.5,
          yl + 3.7,
          { w: 1.25, c: yl + 0.8, d: yl + 3.3, rise: 0.62, rev: 0.18, mx: 2, my: 2, n: 8 },
          { ...S, hex: STONE, mat: M.STONE },
        ),
      );
      const g = ringN(cx, ZC, 3.55, 8),
        e = g[i],
        f = g[(i + 1) % 8];
      mb.use(STONE, M.STONE).cbox(e[0], yl + 0.5, e[1], 0.3, 1, 0.3);
      mb.beam([e[0], yl + 1.32, e[1]], [f[0], yl + 1.32, f[1]], 0.12, 0.14, false);
      mb.beam([e[0], yl + 0.9, e[1]], [f[0], yl + 0.9, f[1]], 0.08, 0.1, false);
    }
    sweep(mb, R, CORNICE(yl + 3.7, 0.6));
  }
  mb.use(COPPER, M.ROOF_METAL);
  lathe(
    mb,
    cx,
    ZC,
    [
      [2.95, yl + 4.4],
      [2.75, yl + 5.2],
      [2.1, yl + 6.2],
      [1.0, yl + 7.0],
      [0.35, yl + 7.7],
    ],
    lod ? 8 : 20,
    true,
  );
  mb.use(0xe9c46a);
  lathe(
    mb,
    cx,
    ZC,
    [
      [0.35, yl + 7.7],
      [0.5, yl + 8.0],
      [0.16, yl + 8.4],
      [0.1, yl + 9.1],
      [0, yl + 10.2],
    ],
    lod ? 5 : 10,
  );
  // round corner shafts with pinnacles hide the eight arrises
  for (let i = 0; i < 8; i++) {
    const a = -Math.PI / 8 + (TAU * i) / 8,
      r = (AP + 0.1) / k,
      x = cx + Math.sin(a) * r,
      z = ZC + Math.cos(a) * r,
      low = i === 0 || i === 1 || i === 4 || i === 5,
      b = low ? Y0 : CORN; // the four arrises next to the wings start above their roofs
    if (lod) {
      mb.use(0xdf9c86, M.BRICK).cyl(x, b, z, 1.05, 19.4 - b, 6, { cap: false });
      mb.use(COPPER).cyl(x, 19.4, z, 1.25, 3.2, 6, { r1: 0, cap: false });
      continue;
    }
    mb.use(BRICK, M.BRICK).cyl(x, b, z, 0.98, 19.4 - b, 14, { cap: false });
    mb.use(STONE, M.STONE);
    const bn = (y1, h, e = 0.14) =>
      lathe(
        mb,
        x,
        z,
        [
          [0.98, y1],
          [0.98 + e, y1],
          [0.98 + e, y1 + h],
          [0.98, y1 + h],
        ],
        14,
      );
    if (low) {
      lathe(
        mb,
        x,
        z,
        [
          [1.24, b],
          [1.24, 1.25],
          [0.98, 1.45],
        ],
        14,
      );
      for (const yy of [2.6, 3.5, 4.4, 7.9, 8.8, 9.7, 12.5, 13.3]) bn(yy, 0.28, 0.04);
      bn(5.88, 0.6, 0.22);
      bn(10.7, 0.55, 0.24);
      bn(E3 + 0.1, 0.9, 0.62);
    }
    for (const yy of [17.3, 18.1]) bn(yy, 0.25, 0.04);
    lathe(
      mb,
      x,
      z,
      [
        [0.98, 19.2],
        [1.32, 19.4],
        [1.32, 19.75],
        [1.1, 19.8],
      ],
      14,
    );
    mb.use(COPPER, M.ROOF_METAL);
    lathe(
      mb,
      x,
      z,
      [
        [1.24, 19.78],
        [1.2, 20.3],
        [0.85, 21.2],
        [0.4, 21.9],
        [0.12, 22.6],
      ],
      14,
      true,
    );
    mb.use(0xe9c46a);
    lathe(
      mb,
      x,
      z,
      [
        [0.12, 22.6],
        [0.24, 22.85],
        [0.05, 23.1],
        [0, 24],
      ],
      6,
    );
  }
}
/** End pavilion with a tall hipped mansard. sgn = -1 north end, 1 south end. */
function endPavilion(mb, sgn, lod) {
  const x0 = sgn > 0 ? 148 : -164,
    x1 = x0 + 16,
    z0 = -51.5,
    z1 = -24.5,
    H = 17.2,
    R = ring4(x0, z0, x1, z1),
    rows = [ROWS[0], ROWS[1], { ...ROWS[2], y1: H, d: 14.6, rise: 0.85 }];
  const W = [
      [x0, z1, x1, z1, 4],
      [x1, z1, x1, z0, 7],
      [x1, z0, x0, z0, 4],
      [x0, z0, x0, z1, 7],
    ],
    innerSide = sgn > 0 ? 3 : 1;
  W.forEach(([a, b, c, d, n], i) => {
    if (i === innerSide) {
      mb.use(BRICK, M.BRICK);
      onWall(mb, a, b, c, d, (L) =>
        mb
          .box(0, Y0, 0, 2.5, H, 0, 'Z')
          .box(L - 2.5, Y0, 0, L, H, 0, 'Z')
          .box(2.5, 15, 0, L - 2.5, H, 0, 'Z'),
      );
      return;
    }
    if (lod) onWall(mb, a, b, c, d, (L) => mb.facade(0, 0, L, 0, Y0, H, M.WIN_ARCH, L / n, 5.6, BRICK));
    else
      onWall(mb, a, b, c, d, (L) => {
        grid(mb, 0, L, n, rows, S);
        stripes(mb, 0, L, n, STRIPE_Y, 3, STONE);
      });
  });
  mb.use(STONE, M.STONE);
  if (lod) {
    sweep(mb, R, [
      [0, H - 0.3],
      [0.8, H],
      [0.8, H + 0.8],
      [-0.5, H + 0.9],
    ]);
    sweep(
      mb,
      R,
      [
        [0, E1 - 0.3],
        [0.2, E1 - 0.3],
        [0.2, E1 + 0.3],
        [0, E1 + 0.3],
      ],
      { skip: (i) => i === innerSide },
    );
  } else {
    const sk = { skip: (i) => i === innerSide };
    mb.use(GRANITE, M.STONE);
    sweep(
      mb,
      R,
      [
        [0.26, Y0],
        [0.26, 1.2],
        [0, 1.36],
      ],
      sk,
    );
    mb.use(STONE, M.STONE);
    sweep(mb, R, band(5.8, 0.56, 0.17), sk);
    sweep(mb, R, band(10.78, 0.4, 0.17), sk);
    sweep(mb, R, CORNICE(H, 1.1));
    sweep(mb, R, [
      [0.05, H + 1.2],
      [0.05, H + 1.45],
      [-0.5, H + 1.45],
      [-0.5, H + 1.1],
    ]);
    mb.use(STONE, M.STONE);
    for (const [x, z] of R)
      lathe(
        mb,
        x + (x < (x0 + x1) / 2 ? 0.35 : -0.35),
        z + (z < ZC ? 0.35 : -0.35),
        [
          [0.45, H + 1.45],
          [0.45, H + 2.1],
          [0.2, H + 2.2],
          [0.42, H + 2.7],
          [0, H + 3.5],
        ],
        8,
      );
  }
  const yb = H + 1.1;
  mb.use(SLATE, M.ROOF_SHINGLE);
  sweep(
    mb,
    R,
    lod
      ? [
          [-0.5, yb],
          [-3.6, yb + 7],
        ]
      : [
          [-0.5, yb],
          [-1.5, yb + 1.6],
          [-2.6, yb + 4],
          [-3.6, yb + 7],
        ],
    { smooth: true },
  );
  mb.use(COPPER, M.ROOF_METAL);
  sweep(mb, R, [
    [-3.6, yb + 6.95],
    [-3.35, yb + 7],
    [-3.35, yb + 7.4],
    [-3.7, yb + 7.4],
    [-7.99, yb + 8.4],
  ]);
  W.forEach(([a, b, c, d, n]) =>
    onWall(mb, a, b, c, d, (L) => {
      mb.push().translate(0, 0, -1.25);
      const m = n === 4 ? 2 : 4;
      for (let k = 0; k < m; k++)
        dormer(
          mb,
          (L * (k + 0.5)) / m + (n === 4 ? (k ? -1 : 1) * 0.6 : (1.5 - k) * 0.9),
          yb + 0.9,
          2.1,
          2.4,
          2.4,
          k & 1 ? 'arc' : 'tri',
          lod,
        );
      mb.pop();
    }),
  );
  if (!lod) {
    mb.use(COPPER_D);
    const C = ring4(x0 + 3.8, z0 + 3.8, x1 - 3.8, z1 - 3.8);
    C.forEach((p, i) => {
      const q = C[(i + 1) % 4],
        L = Math.hypot(q[0] - p[0], q[1] - p[1]),
        m = Math.round(L / 1.1);
      mb.beam([p[0], yb + 8.25, p[1]], [q[0], yb + 8.25, q[1]], 0.08, 0.1);
      for (let k = 0; k < m; k++) {
        const t = k / m;
        mb.cbox(p[0] + (q[0] - p[0]) * t, yb + 7.35, p[1] + (q[1] - p[1]) * t, 0.1, k ? 1.1 : 1.7, 0.1, 'xXzZY');
      }
    });
  }
}
/** Middle hall: great arched window between two clock towers, copper barrel roof, stone porch. */
function centre(mb, lod) {
  const zf = -20,
    zb = -52,
    hw = 23,
    tw = 7,
    H = 20;
  // front and back walls between the towers
  onWall(mb, -16, zf - 0.8, 16, zf - 0.8, (L) => {
    if (lod) {
      mb.facade(0, 0, L, 0, Y0, E1, M.WIN_ARCH, 6, 6, BRICK);
      mb.use(BRICK, M.BRICK).box(0, E1, 0, L, H, 0, 'Z');
      mb.use(STONE, M.STONE);
      pediment(mb, L / 2, 7, 8.4, 12, 0, 0.2, 10, STONE);
      pane(mb, outline(L / 2 - 7.5, L / 2 + 7.5, 7.4, 18.4, 7.5, 10), 0.32, GL);
      return;
    }
    grid(
      mb,
      0,
      L,
      5,
      [
        {
          y0: Y0,
          y1: E1,
          w: 3.6,
          c: FL,
          d: 5.3,
          rise: 1.6,
          mx: 4,
          my: 1,
          fan: 5,
          door: true,
          trim: 0.4,
          key: true,
          n: 14,
          rev: 0.6,
        },
      ],
      S,
    );
    bay(
      mb,
      6.2,
      L - 6.2,
      E1,
      H,
      {
        w: 15,
        c: 7.5,
        d: 18.6,
        rise: 7.5,
        mx: 10,
        my: 3,
        fan: 14,
        trim: 0.9,
        out: 0.22,
        key: true,
        n: 32,
        rev: 0.9,
        sill: true,
        bar: 0.16,
      },
      S,
    );
    for (const s of [0, L - 6.2]) {
      bay(
        mb,
        s,
        s + 6.2,
        E1,
        13.4,
        { w: 2.2, c: 7.6, d: 11.8, rise: 1.1, mx: 2, my: 4, trim: 0.4, quoin: true, sill: true, key: true },
        S,
      );
      bay(mb, s, s + 6.2, 13.4, H, { w: 2.2, c: 14.6, d: 17.6, mx: 2, my: 3, trim: 0.32, sill: true, hood: 'arc' }, S);
      stripes(mb, s, 6.2, 1, [8.4, 9.3, 10.2, 11.1, 12, 15, 15.9, 16.8], 3.6, STONE);
    }
    for (const x of [6.2, L - 6.2]) {
      mb.use(STONE, M.STONE).box(x - 0.5, E1 + 0.4, 0, x + 0.5, H, 0.3, 'xXZ');
    }
  });
  onWall(mb, 16, zb, -16, zb, (L) => {
    if (lod) {
      mb.facade(0, 0, L, 0, Y0, H, M.WIN_ARCH, 6, 6.6, BRICK);
      return;
    }
    grid(
      mb,
      0,
      L,
      5,
      [
        { ...ROWS[0], w: 3.2, c: FL, door: true, rise: 1.6, mx: 3 },
        { y0: E1, y1: H, w: 3.6, c: 7.4, d: 17.4, rise: 1.8, mx: 3, my: 5, trim: 0.4, sill: true, key: true, n: 12 },
      ],
      S,
    );
    stripes(mb, 0, L, 5, [8.4, 9.6, 10.8, 12, 13.2, 14.4], 4.6, STONE);
  });
  // side returns
  for (const s of [-1, 1]) {
    onWall(mb, s * hw, s > 0 ? -27.2 : zb + 0, s * hw, s > 0 ? zb : -27.2, (L) => {
      mb.use(BRICK, M.BRICK);
      if (s > 0) mb.box(0, CORN - 0.7, 0, L, H, 0, 'Z').box(L - 3, Y0, 0, L, CORN - 0.7, 0, 'Z');
      else mb.box(0, CORN - 0.7, 0, L, H, 0, 'Z').box(0, Y0, 0, 3, CORN - 0.7, 0, 'Z');
    });
  }
  onWall(mb, hw, zb, 16, zb, (L) =>
    lod
      ? mb.facade(0, 0, L, 0, Y0, H, M.WIN_PUNCHED, 3.5, 5, BRICK)
      : (grid(mb, 0, L, 2, [ROWS[0], ROWS[1], { ...ROWS[2], y1: H }], S), 0),
  );
  onWall(mb, -16, zb, -hw, zb, (L) =>
    lod
      ? mb.facade(0, 0, L, 0, Y0, H, M.WIN_PUNCHED, 3.5, 5, BRICK)
      : (grid(mb, 0, L, 2, [ROWS[0], ROWS[1], { ...ROWS[2], y1: H }], S), 0),
  );
  // cornice, low roofs, barrel roof
  mb.use(STONE, M.STONE);
  const top = [
      [hw, -27.2],
      [hw, zb],
      [-hw, zb],
      [-hw, -27.2],
    ],
    ft = [
      [-16, zf - 0.8],
      [16, zf - 0.8],
    ];
  sweep(mb, top, CORNICE(H - 0.2, 1.1), { closed: false });
  sweep(mb, ft, CORNICE(H - 0.2, 1.1), { closed: false });
  if (!lod) {
    sweep(mb, ft, band(5.85, 0.6, 0.2), { closed: false });
    sweep(
      mb,
      [
        [hw, zb],
        [-hw, zb],
      ],
      band(5.85, 0.6, 0.2),
      { closed: false },
    );
  }
  mb.use(0x9dbfa2, M.ROOF_FLAT)
    .box(-hw + 0.02, H + 0.98, zb + 0.02, -13.6, H + 0.98, -27.2, 'Y')
    .box(13.6, H + 0.98, zb + 0.02, hw - 0.02, H + 0.98, -27.2, 'Y')
    .box(-13.6, H + 0.98, zb + 0.02, 13.6, H + 0.98, zb + 1, 'Y')
    .box(-13.6, H + 0.98, zf - 2, 13.6, H + 0.98, zf - 0.85, 'Y')
    .box(-16, H + 0.98, -27.2, -13.6, H + 0.98, zf - 0.85, 'Y')
    .box(13.6, H + 0.98, -27.2, 16, H + 0.98, zf - 0.85, 'Y');
  const rx = 13.6,
    ry = 9.2,
    y = H + 0.98,
    n = lod ? 10 : 28;
  pediment(mb, 0, y, rx, ry, zb + 1, zf - 2, n, COPPER, M.ROOF_METAL, true);
  mb.push().translate(0, 0, zf - 2);
  mb.use(STONE, M.STONE);
  {
    const arc = (r, k) =>
        Array.from({ length: n + 1 }, (_, i) => {
          const t = (Math.PI * i) / n;
          return [(rx + r) * Math.cos(t), y + (ry + r) * Math.sin(t) + k];
        }),
      a = arc(0.45, 0),
      b = arc(-0.9, 0);
    for (let i = 0; i < n; i++) {
      mb.quad(
        [a[i][0], a[i][1], 0.5],
        [a[i + 1][0], a[i + 1][1], 0.5],
        [b[i + 1][0], b[i + 1][1], 0.5],
        [b[i][0], b[i][1], 0.5],
      );
      mb.quad(
        [a[i][0], a[i][1], 0.5],
        [a[i][0], a[i][1], -0.6],
        [a[i + 1][0], a[i + 1][1], -0.6],
        [a[i + 1][0], a[i + 1][1], 0.5],
      );
      if (!lod)
        mb.quad(
          [b[i][0], b[i][1], 0.1],
          [b[i][0], b[i][1], 0.5],
          [b[i + 1][0], b[i + 1][1], 0.5],
          [b[i + 1][0], b[i + 1][1], 0.1],
        );
    }
  }
  pediment(mb, 0, y, rx - 0.9, ry - 0.9, 0, 0.1, n, BRICK, M.BRICK);
  clock(mb, 0, y + 4.5, 2.7, 0.12, lod);
  if (!lod) {
    mb.use(STONE, M.STONE);
    ringXY(mb, 0, y + 4.5, 2.75, 3.25, 0.34, 0.24, 32);
    for (let i = 1; i < 12; i++) {
      if (i === 6) continue;
      const t = (Math.PI * i) / 12;
      mb.push()
        .translate(0, y, 0.1)
        .rotateZ(t - Math.PI / 2);
      const l = 1 / Math.hypot(Math.cos(t) / (rx - 0.9), Math.sin(t) / (ry - 0.9));
      const s = i > 3 && i < 9 ? 8.0 - Math.abs(i - 6) * 0.35 : 5.4;
      if (l - s > 0.4) mb.box(-0.2, s, 0, 0.2, l - 0.02, 0.05, 'xXyZ');
      mb.pop();
    }
  }
  mb.pop();
  if (!lod) {
    mb.use(COPPER_D);
    for (let z = zb + 5; z < zf - 5; z += 4.2) {
      const q = Array.from({ length: 21 }, (_, i) => {
        const t = (Math.PI * i) / 20;
        return [(rx + 0.05) * Math.cos(t), y + (ry + 0.05) * Math.sin(t), z];
      });
      mb.tube(q, 0.13, 5);
    }
    mb.use(STONE, M.STONE).box(-1.1, y + ry - 0.1, zb + 6, 1.1, y + ry + 0.8, zf - 6, 'xXzZ');
    mb.use(COPPER, M.ROOF_METAL).box(-1.4, y + ry + 0.8, zb + 5.7, 1.4, y + ry + 1.05, zf - 5.7, 'xXzZyY');
  }
  // clock towers
  for (const s of [-1, 1]) {
    const cx = s * 19.5,
      x0 = cx - tw / 2,
      x1 = cx + tw / 2,
      z1 = zf,
      z0 = zf - tw - 0.2,
      T = ring4(x0, z0, x1, z1),
      HT = 27.5;
    T.forEach((p, i) => {
      const q = T[(i + 1) % 4],
        hid = i === 2 || (s > 0 ? i === 3 : i === 1);
      onWall(mb, p[0], p[1], q[0], q[1], (L) => {
        if (lod) {
          mb.use(BRICK, M.BRICK).box(0, hid ? H - 1 : Y0, 0, L, HT, 0, 'Z');
          if (!hid) {
            mb.use(GL, M.GLASS).box(L / 2 - 0.9, 2, 0, L / 2 + 0.9, 18.5, 0.12, 'xXYZ');
          }
          clock(mb, L / 2, 24.6, 1.7, 0.02, 1);
          return;
        }
        if (hid) {
          mb.use(BRICK, M.BRICK).box(0, i === 2 ? CORN : Y0, 0, L, HT, 0, 'Z');
          if (i !== 2) mb.use(STONE, M.STONE);
          clock(mb, L / 2, 24.6, 1.75, 0.05);
          return;
        }
        grid(
          mb,
          0,
          L,
          1,
          [
            { ...ROWS[0], w: 2.2 },
            { ...ROWS[1], alt: null, hood: 'tri', w: 1.9 },
            { ...ROWS[2], y1: 15.6, w: 1.9 },
            {
              y0: 15.6,
              y1: 21.4,
              w: 1.6,
              c: 16.9,
              d: 20.4,
              rise: 0.8,
              mx: 2,
              my: 3,
              trim: 0.3,
              quoin: true,
              sill: true,
            },
          ],
          S,
        );
        mb.use(BRICK, M.BRICK).box(0, 21.4, 0, L, HT, 0, 'Z');
        stripes(mb, 0.95, L - 1.9, 1, [2.6, 3.5, 4.4, 7.9, 8.8, 12.5, 13.3, 17.6, 18.5, 19.4], 3.05, STONE);
        mb.use(STONE, M.STONE);
        ringXY(mb, L / 2, 24.6, 1.76, 2.15, 0.16, 0.16, 28);
        clock(mb, L / 2, 24.6, 1.75, 0.05);
        mb.use(STONE, M.STONE);
        for (const y1 of [22.3, 26.5]) mb.box(1, y1, 0, L - 1, y1 + 0.26, 0.05, 'yYZ');
      });
    });
    mb.use(STONE, M.STONE);
    if (!lod) {
      for (const [x, z] of T)
        mb.cbox(x + (x < cx ? 0.36 : -0.36), Y0, z + (z < (z0 + z1) / 2 ? 0.36 : -0.36), 1.0, HT - Y0, 1.0, 'xXzZ');
      for (const [yy, h, o] of [
        [5.9, 0.55, 0.26],
        [10.72, 0.46, 0.24],
        [15.35, 0.5, 0.3],
        [21.2, 0.45, 0.28],
      ])
        sweep(mb, T, band(yy, h, o));
      mb.use(GRANITE, M.STONE);
      sweep(mb, T, [
        [0.34, Y0],
        [0.34, 1.2],
        [0, 1.4],
      ]);
      mb.use(STONE, M.STONE);
    }
    sweep(
      mb,
      T,
      lod
        ? [
            [0, HT],
            [0.8, HT + 0.4],
            [0.8, HT + 0.9],
            [0, HT + 1],
          ]
        : CORNICE(HT, 1.15),
    );
    mb.use(0xd9d2c2, M.ROOF_FLAT);
    sweep(mb, T, [
      [0.05, HT + 1.2],
      [-1.2, HT + 1.25],
    ]);
    const B0 = HT + 1.2,
      B = ring4(cx - 2.6, (z0 + z1) / 2 - 2.6, cx + 2.6, (z0 + z1) / 2 + 2.6),
      zc = (z0 + z1) / 2;
    B.forEach((p, i) => {
      const q = B[(i + 1) % 4];
      onWall(mb, p[0], p[1], q[0], q[1], (L) => {
        if (lod) {
          mb.use(STONE, M.STONE).box(0, B0, 0, L, B0 + 4.6, 0, 'Z');
          mb.use(0x5e8fc2, M.GLASS).box(L / 2 - 1.2, B0 + 0.8, 0, L / 2 + 1.2, B0 + 3.9, 0.1, 'xXYZ');
        } else
          bay(
            mb,
            0,
            L,
            B0,
            B0 + 4.6,
            { w: 2.6, c: B0 + 0.8, d: B0 + 4.0, rise: 1.3, rev: 0.45, mx: 2, my: 2, trim: 0.3, key: true, sill: true },
            { ...S, hex: STONE, mat: M.STONE },
          );
      });
    });
    mb.use(STONE, M.STONE);
    sweep(
      mb,
      B,
      lod
        ? [
            [0, B0 + 4.6],
            [0.6, B0 + 5],
            [0, B0 + 5.2],
          ]
        : CORNICE(B0 + 4.6, 0.8),
    );
    if (!lod)
      for (const [x, z] of T) {
        const px = x + (x < cx ? 0.45 : -0.45),
          pz = z + (z < zc ? 0.45 : -0.45);
        lathe(
          mb,
          px,
          pz,
          [
            [0.42, B0],
            [0.42, B0 + 1.1],
            [0.2, B0 + 1.25],
            [0.45, B0 + 1.8],
            [0.1, B0 + 2.8],
            [0, B0 + 3.2],
          ],
          8,
        );
      }
    const y2 = B0 + 5.7,
      C = B;
    mb.use(COPPER, M.ROOF_METAL);
    sweep(
      mb,
      C,
      [
        [0.45, y2],
        [0.1, y2 + 0.5],
        [-0.35, y2 + 1.4],
        [-0.75, y2 + 2.6],
        [-1.35, y2 + 3.7],
        [-2.1, y2 + 4.6],
        [-2.35, y2 + 5.6],
        [-2.42, y2 + 6.4],
      ].filter((_, i) => !lod || !(i & 1) || i === 7),
      { smooth: true },
    );
    mb.use(0xe9c46a);
    lathe(
      mb,
      cx,
      zc,
      [
        [0.18, y2 + 6.3],
        [0.34, y2 + 6.7],
        [0.08, y2 + 7],
        [0, y2 + 8.2],
      ],
      6,
    );
  }
  // stone porch with five arches, a balcony on top, and the station name
  const pz = -12.5,
    px = 17.5,
    PH = 6.6;
  if (lod) {
    mb.use(STONE, M.STONE).box(-px, Y0, zf - 0.8, px, PH + 1, pz, 'xXYZ');
    mb.use(0x9db4cf);
    for (let i = -2; i < 3; i++) mb.box(i * 7 - 2.4, 0.6, pz, i * 7 + 2.4, 5, pz + 0.12, 'xXYZ');
    return;
  }
  const PS = { hex: STONE, mat: M.STONE, trim: 0xe3dac8, glass: GL, sash: STONE },
    open = (L, m) => {
      for (let i = 0; i < m; i++) arch(mb, (L * i) / m, (L * (i + 1)) / m, FL, PH, L / m - 1.7, 5.3, 1.55, 0.9, PS);
    };
  mb.use(0xe3e0d8, M.PAVING)
    .box(-px - 0.3, FL, zf - 0.8, px + 0.3, FL, pz + 0.3, 'Y')
    .box(-px - 0.3, Y0, zf + 0.02, px + 0.3, FL, pz + 0.3, 'xX');
  onWall(mb, -px, pz, px, pz, (L) => {
    open(L, 5);
  });
  onWall(mb, px, pz, px, zf, (L) => open(L, 1));
  onWall(mb, -px, zf, -px, pz, (L) => open(L, 1));
  mb.use(0xf0ead9, M.PLASTER).box(-px + 0.9, 5.72, zf - 0.8, px - 0.9, PH, pz - 0.9, 'y');
  mb.use(STONE, M.STONE);
  const PL = [
    [-px, zf],
    [-px, pz],
    [px, pz],
    [px, zf],
  ];
  sweep(mb, PL, CORNICE(PH - 0.2, 0.9), { closed: false });
  mb.use(0xcfc9bb, M.ROOF_FLAT).box(-px + 0.02, PH + 0.98, zf - 0.78, px - 0.02, PH + 0.98, pz - 0.02, 'Y');
  onWall(mb, -px, pz, px, pz, (L) => {
    balustrade(mb, 0.1, L - 0.1, PH + 0.98, -0.3, STONE, { h: 1.05, post: L / 5 });
    mb.use(STONE, M.STONE).box(L / 2 - 6.4, PH + 0.99, 0.02, L / 2 + 6.4, PH + 3.3, 0.35, 'xXyYzZ');
    glyphs(mb, '霁海中央站', L / 2, PH + 2.15, 1.7, 0xc89a3c, { z: 0.35, gap: 1.38 });
  });
  onWall(mb, px, pz, px, zf, (L) => balustrade(mb, 0.5, L - 0.1, PH + 0.98, -0.3, STONE, { h: 1.05 }));
  onWall(mb, -px, zf, -px, pz, (L) => balustrade(mb, 0.1, L - 0.5, PH + 0.98, -0.3, STONE, { h: 1.05 }));
  steps(mb, -px - 0.3, px + 0.3, pz + 1.5, Y0, FL, 3, 0.4);
  for (let i = 0; i < 5; i++) {
    const x = -px + 7 * (i + 0.5);
    mb.use(0x5f7f78).cyl(x, 4.6, pz - 4, 0.03, 1.3, 5, { cap: false });
    mb.use(0xfff3d2, M.EMISSIVE, 90).sphere(x, 4.4, pz - 4, 0.34, 10, 7);
  }
}
/** Free-standing arch bay: wall ring front and back with a deep reveal, no glass. th = thickness towards -z. */
export function arch(mb, x0, x1, y0, y1, w, d, rise, th, S, back = true, pointed = false) {
  const cx = (x0 + x1) / 2,
    n = 14,
    a = cx - w / 2,
    b = cx + w / 2,
    sp = d - rise,
    p = [[b, y0]];
  for (let i = 0; i <= n; i++) p.push(archPt(cx, w / 2, sp, rise, i, n, 0, pointed));
  p.push([a, y0]);
  mb.use(S.hex, S.mat);
  for (const z of back ? [0, -th] : [0]) {
    const s = z ? -1 : 1,
      B = mb.nv,
      V = (x, y) => mb.v(x, y, z, 0, 0, s, s * x, y),
      t3 = (e, f, g) => (s > 0 ? mb.i3(e, f, g) : mb.i3(e, g, f));
    V(x0, y0);
    V(x1, y0);
    V(x1, y1);
    V(x0, y1);
    for (const q of p) V(q[0], q[1]);
    const P = (i) => B + 4 + i,
      h = n >> 1;
    t3(B + 1, B + 2, P(1));
    t3(B + 1, P(1), P(0));
    for (let i = 0; i < h; i++) t3(B + 2, P(2 + i), P(1 + i));
    t3(B + 2, B + 3, P(1 + h));
    for (let i = h; i < n; i++) t3(B + 3, P(2 + i), P(1 + i));
    t3(B + 3, B, P(n + 1));
    t3(B, P(n + 2), P(n + 1));
  }
  mb.use(S.trim, S.mat);
  for (let i = 0; i < p.length - 1; i++) {
    const e = p[i],
      f = p[i + 1];
    if (Math.hypot(e[0] - f[0], e[1] - f[1]) > 1e-3)
      mb.quad([e[0], e[1], 0], [f[0], f[1], 0], [f[0], f[1], -th], [e[0], e[1], -th]);
  }
  const o = (e, i) => archPt(cx, w / 2, sp, rise, i, n, e, pointed);
  for (let i = 0; i < n; i++) {
    const A = o(0, i),
      Bq = o(0, i + 1),
      C = o(0.35, i + 1),
      D = o(0.35, i);
    mb.quad([D[0], D[1], 0.07], [C[0], C[1], 0.07], [Bq[0], Bq[1], 0.07], [A[0], A[1], 0.07]);
    mb.quad([D[0], D[1], 0], [C[0], C[1], 0], [C[0], C[1], 0.07], [D[0], D[1], 0.07]);
    mb.quad([Bq[0], Bq[1], 0], [A[0], A[1], 0], [A[0], A[1], 0.07], [Bq[0], Bq[1], 0.07]);
  }
  mb.box(a - 0.5, sp - 0.3, 0, a, sp, 0.12, 'xXyYZ').box(b, sp - 0.3, 0, b + 0.5, sp, 0.12, 'xXyYZ');
}

// ------------------------------------------------------------------------------------------------ the square
const PAVE = 0xe2d8c8,
  PAVE2 = 0xd3cfc9,
  ROAD = 0x8f97a3,
  MARK = 0xf8f8f4,
  LAWN = 0x9fd077;
function lane(mb, x0, z0, x1, z1) {
  mb.use(MARK).box(x0, 0.028, z0, x1, 0.028, z1, 'Y');
}
function shelter(mb, x, y, z, l) {
  // glass bus shelter, open towards +z
  mb.push().translate(x, y, z);
  mb.use(0xe8ecee);
  const n = Math.max(2, Math.round(l / 5));
  for (let i = 0; i <= n; i++) {
    const p = -l / 2 + 0.3 + ((l - 0.6) * i) / n;
    mb.box(p - 0.07, 0, -0.57, p + 0.07, 2.62, -0.43, 'xXzZ');
    mb.beam([p, 2.68, -0.5], [p, 2.82, 1.5], 0.1, 0.12);
  }
  mb.use(0xb5d8f2, M.GLASS_ROOF).box(-l / 2, 2.89, -0.9, l / 2, 2.98, 1.8, 'xXzZyY');
  mb.use(0xb5d8f2, M.GLASS);
  for (let i = 0; i < n; i++) {
    const a = -l / 2 + 0.5 + ((l - 0.6) * i) / n,
      b = a + (l - 0.6) / n - 0.4;
    mb.box(a, 0.35, -0.53, b, 2.3, -0.47, 'xXyYzZ');
  }
  for (let i = 0; i < n; i += 2) bench(mb, -l / 2 + 0.3 + ((l - 0.6) * (i + 0.5)) / n, 0, 0.1, 0, 2.4);
  mb.use(0x3f7fc0).cyl(l / 2 + 0.9, 0, 0.7, 0.05, 2.9, 6);
  mb.use(0xf7f5ee).box(l / 2 + 0.45, 1.2, 0.76, l / 2 + 1.35, 2.7, 0.82, 'xXyYzZ');
  mb.use(0x3f7fc0).box(l / 2 + 0.52, 1.95, 0.82, l / 2 + 1.28, 2.62, 0.85, 'xXyYZ');
  mb.use(0xf7f5ee).box(l / 2 + 0.64, 2.12, 0.85, l / 2 + 1.16, 2.5, 0.875, 'xXyYZ');
  mb.use(0x3f7fc0).box(l / 2 + 0.7, 2.28, 0.875, l / 2 + 1.1, 2.43, 0.9, 'xXyYZ');
  mb.use(0x8f97a3);
  for (let i = 0; i < 4; i++) mb.box(l / 2 + 0.55, 1.32 + i * 0.15, 0.82, l / 2 + 1.25, 1.38 + i * 0.15, 0.835, 'Z');
  mb.pop();
}
function square(mb, out, rng, lod) {
  const T = [-158, -4, -54, 52],
    B = [54, -4, 158, 52]; // taxi and bus yards
  const g = [
    [-170, -65, 170, 65, Y0, PAVE, M.PAVING],
    lod ? [-164, -49, 164, -27, null] : [-164, -51, 164, -26, null],
    [-23, -52, 23, -20.8, null],
  ];
  if (!lod) g.push([-121, -55, -87, -21, null], [87, -55, 121, -21, null]);
  if (!lod)
    for (const [x0, x1] of [
      [-170, -164],
      [164, 170],
    ])
      g.push([x0, -65, x1, -10, 0.1, LAWN, M.GRASS]);
  else g.push([-170, -65, -164, -10, Y0, LAWN, M.GRASS], [164, -65, 170, -10, Y0, LAWN, M.GRASS]);

  for (const Y of [T, B]) g.push([...Y, 0, ROAD, M.ASPHALT]);
  for (const [a, b] of [
    [-146, -138],
    [-74, -66],
    [66, 74],
    [138, 146],
  ])
    g.push([a, 52, b, 65, 0, ROAD, M.ASPHALT]);
  g.push([-46, -4, 46, 52, Y0, PAVE2, M.PAVING]);
  ground(mb, g, lod);
  if (lod) {
    mb.use(LAWN, M.GRASS).box(-146, 0, 8, -66, 0.3, 40);
    mb.use(0xb5d8f2, M.GLASS_ROOF);
    for (const z of [8, 21, 34]) mb.box(72, 2.8, z - 1.5, 142, 3, z + 1.2, 'xXzZY');
    for (let i = 0; i < 8; i++)
      for (const [x, z] of [
        [-138 + i * 9.5, 24],
        [-160 + i * 15, 60.5],
        [40 + i * 17, 60.5],
      ])
        if (Math.abs(x + 142) > 6 && Math.abs(Math.abs(x) - 70) > 5)
          tree(mb, out, 'tree_zelkova', x, Y0, z, rng, 1, 1, 0x6fb45c, 13);
    for (const s of [-1, 1])
      for (const [x, z] of [
        [27, 3.5],
        [36, 37],
      ])
        tree(mb, out, 'tree_zelkova', s * x, Y0, z, rng, 1, 1, 0x6fb45c, 13);
    for (const s of [-1, 1])
      for (const z of [6, 20, 34, 48]) tree(mb, out, 'tree_ginkgo', s * 49, Y0, z, rng, 1, 0.95, 0x9cc95a, 11);
    for (const s of [-1, 1])
      for (const z of [6, 36]) mb.use(LAWN, M.GRASS).box(s * 29 - 11, 0.15, z - 6, s * 29 + 11, 0.4, z + 6);
    mb.use(0xe8e4da, M.STONE).cyl(0, Y0, 22, 11, 0.7, 14, { cap: false });
    mb.use(0x6fbcec, M.WATER_STILL).cyl(0, Y0, 22, 10.4, 0.55, 14);
  } else {
    // aprons: the holes are rectangles, the octagons and the gaps beside the projections are paved here
    for (const cx of [-DX, DX]) {
      const P = ringN(cx, ZC, AP, 8),
        C = [
          [cx + AP, ZC + AP],
          [cx + AP, ZC - AP],
          [cx - AP, ZC - AP],
          [cx - AP, ZC + AP],
        ];
      for (const [c, i] of [
        [0, 1],
        [1, 3],
        [2, 5],
        [3, 7],
      ]) {
        const p = P[i],
          q = P[(i + 1) % 8],
          k = C[c];
        mb.use(PAVE, M.PAVING).poly([p, k, q], Y0);
      }
    }
    for (const [x0, x1] of [
      [-148, -121],
      [-87, -23],
      [23, 87],
      [121, 148],
    ])
      mb.use(PAVE, M.PAVING).box(x0, Y0, ZF, x1, Y0, -26, 'Y').box(x0, Y0, -51, x1, Y0, ZB, 'Y');
    for (const Y of [T, B])
      for (const [x, sx] of [
        [Y[0], 1],
        [Y[2], -1],
      ])
        for (const [z, sz] of [
          [Y[1], 1],
          [Y[3], -1],
        ])
          fillet(mb, x, z, sx, sz, 6, Y0, PAVE, M.PAVING);
    // taxi yard: ring road around a planted island, waiting lanes
    island(mb, roundRect(-146, 8, -66, 40, 5), 0, 0.3, LAWN, M.GRASS);
    for (let x = -150; x < -62; x += 6) {
      lane(mb, x, 1.93, x + 3, 2.07);
      lane(mb, x, 45.93, x + 3, 46.07);
    }
    lane(mb, -153.0, 10, -152.85, 38);
    lane(mb, -59.15, 10, -59, 38);
    for (let i = 0; i < 9; i++) {
      lane(mb, -140 + i * 7, 3.6, -139.85 + i * 7, 6.2);
      out.inst(rng.chance(0.8) ? 'taxi' : 'car_sedan', -136.5 + i * 7, 0, 4.9, Math.PI / 2, 1, i);
    }
    for (let i = 0; i < 5; i++) out.inst('taxi', -128 + i * 8.5, 0, -1.6, Math.PI / 2, 1, i + 3);
    for (let i = 0; i < 7; i++)
      out.inst(rng.pick(['taxi', 'car_compact', 'car_suv', 'taxi']), -138 + i * 9.5, 0, 43, -Math.PI / 2, 1, i * 7);
    for (let i = 0; i < 6; i++) tree(mb, out, 'tree_zelkova', -138 + i * 13, 0.2, 24, rng, 0, 1.1);
    for (let i = 0; i < 24; i++)
      out.inst(i % 3 ? 'bush_a' : 'bush_b', -143 + (i % 12) * 6.8, 0.22, i < 12 ? 11 : 37, rng.f(0, 6), 1, i);
    for (const x of [-131.5, -118.5, -105.5, -92.5, -79.5])
      flowerRound(mb, x, 0.24, 24, 2.4, rng, [0xf2a9c0, 0xfbe0e8, 0xffe08a]);
    // bus terminal: three boarding islands
    [8, 21, 34].forEach((z, k) => {
      island(mb, roundRect(68, z - 1.9, 144, z + 1.9, 1.7), 0, 0.18, PAVE2, M.PAVING, 0xdde2e5, 0.2, 0.0001);
      for (let i = 0; i < 3; i++) shelter(mb, 81 + i * 25, 0.18, z - 0.6, 15);
      for (let i = 0; i < 3; i++) {
        mb.use(0xf0ce4a).box(74 + i * 25, 0.21, z + 1.35, 90 + i * 25, 0.21, z + 1.62, 'Y');
        if (rng.chance(0.72))
          out.inst(
            rng.chance(0.3) ? 'bus_coach' : 'bus_city',
            82 + i * 25 + rng.f(-1, 1),
            0,
            z + 4.1,
            -Math.PI / 2,
            1,
            k * 3 + i,
          );
      }
      for (let x = 62; x < 150; x += 6) lane(mb, x, z + 6.4, x + 3, z + 6.55);
    });
    for (const [a, b] of [
      [-146, -138],
      [-74, -66],
      [66, 74],
      [138, 146],
    ]) {
      for (let x = a + 0.6; x < b - 0.4; x += 1) lane(mb, x, 56, x + 0.5, 59.5);
      lane(mb, (a + b) / 2 - 0.08, 60.5, (a + b) / 2 + 0.08, 64.5);
    }
    // paving pattern and fountain on the axis
    mb.use(0xcfc6b8, M.PAVING);
    for (let x = -160; x <= 160; x += 10) {
      if (Math.abs(x) > 24 && Math.abs(Math.abs(x) - DX) > 9)
        mb.box(x - 0.3, Y0 + 0.04, -20.2, x + 0.3, Y0 + 0.04, -7.6, 'Y');
      if (![-142, -70, 70, 142].some((q) => Math.abs(q - x) < 5) && Math.abs(x) > 15.5)
        mb.box(x - 0.3, Y0 + 0.04, 53, x + 0.3, Y0 + 0.04, 63.2, 'Y');
    }
    for (const s of [-1, 1]) mb.box(s * 94 - 74, Y0 + 0.04, -7.4, s * 94 + 74, Y0 + 0.04, -6.9, 'Y');
    mb.use(0xcfd3d6, M.PAVING);
    annulus(mb, 0, 22, 15, 17, Y0 + 0.04, 48);
    mb.use(0xb9a28c, M.PAVING);
    annulus(mb, 0, 22, 19, 19.8, Y0 + 0.04, 48);
    mb.use(0xd9b69a, M.PAVING);
    for (const s of [-1, 1])
      for (const [z0, z1] of [
        [-10.5, 0],
        [44, 64],
      ])
        mb.box(s * 7 - 0.6, Y0 + 0.04, z0, s * 7 + 0.6, Y0 + 0.04, z1, 'Y').box(
          s * 14 - 0.3,
          Y0 + 0.04,
          z0,
          s * 14 + 0.3,
          Y0 + 0.04,
          z1,
          'Y',
        );
    mb.use(0xe8e4da, M.STONE);
    lathe(
      mb,
      0,
      22,
      [
        [11.4, Y0],
        [11.4, Y0 + 0.35],
        [11, Y0 + 0.4],
        [11, Y0 + 0.75],
        [10.2, Y0 + 0.75],
        [10.2, Y0 + 0.2],
      ],
      48,
    );
    mb.use(0x6fbcec, M.WATER_STILL).cyl(0, Y0 + 0.4, 22, 10.2, 0.08, 48);
    mb.use(0xe8e4da, M.STONE);
    lathe(
      mb,
      0,
      22,
      [
        [1.7, Y0 + 0.4],
        [1.5, 1.6],
        [0.8, 2],
        [0.8, 2.5],
        [4.2, 3.2],
        [4.4, 3.5],
        [4.1, 3.5],
        [3.9, 3.3],
        [0, 3.3],
      ],
      32,
    );
    lathe(
      mb,
      0,
      22,
      [
        [0.55, 3.3],
        [0.4, 4.6],
        [1.9, 5.1],
        [2, 5.35],
        [1.8, 5.35],
        [0, 5.15],
      ],
      24,
    );
    mb.use(COPPER);
    lathe(
      mb,
      0,
      22,
      [
        [0.35, 5.15],
        [0.2, 6],
        [0.5, 6.4],
        [0.2, 6.9],
        [0, 7.6],
      ],
      12,
    );
    mb.use(0x8ad2ee, M.WATER_STILL);
    annulus(mb, 0, 22, 0.6, 3.9, 3.42, 32);
    mb.use(0xe6f6fd);
    for (let i = 0; i < 16; i++) {
      const a = (TAU * i) / 16,
        s = Math.sin(a),
        c = Math.cos(a),
        q = [];
      for (let k = 0; k <= 9; k++) {
        const t = k / 9,
          r = 9.4 - 4.4 * t;
        q.push([s * r, 0.65 + 3.4 * 4 * t * (1 - t) * 0.75 + t * 0.2, 22 + c * r]);
      }
      mb.tube(q, 0.035, 4);
    }
    for (let i = 0; i < 12; i++) {
      const a = (TAU * i) / 12 + 0.1,
        s = Math.sin(a),
        c = Math.cos(a);
      mb.tube(
        [
          [s * 4.35, 3.45, 22 + c * 4.35],
          [s * 4.7, 3.2, 22 + c * 4.7],
          [s * 4.95, 2.2, 22 + c * 4.95],
          [s * 5.05, 0.64, 22 + c * 5.05],
        ],
        0.06,
        4,
      );
    }
    for (let i = 0; i < 8; i++) {
      const a = (TAU * (i + 0.5)) / 8;
      bench(mb, Math.sin(a) * 13.4, Y0, 22 + Math.cos(a) * 13.4, a, 2.2);
    }
    // lawns, trees, lamps
    for (const s of [-1, 1])
      for (const z of [6, 36]) {
        const p = roundRect(s * 32 - 11, z - 7, s * 32 + 11, z + 7, 3);
        island(mb, p, Y0, Y0 + 0.42, LAWN, M.GRASS, 0xe8e4da, 0.45);
        for (const [dx, dz] of [
          [-6, -2.5],
          [6, 2.5],
        ])
          tree(mb, out, 'tree_zelkova', s * 32 + dx, Y0 + 0.3, z + dz, rng, 0, 1);
        flowers(
          mb,
          Array.from({ length: 45 }, (_, i) => [s * 32 - 8 + (i % 15) * 1.14, z - 0.7 + Math.floor(i / 15) * 0.7]),
          Y0 + 0.34,
          rng,
          z > 20 ? [0xf2a9c0, 0xfbe0e8] : [0xffe08a, 0xf28f6a],
          0.42,
        );
      }
    for (const x of [-49, 49]) for (let z = 2; z < 52; z += 8) tree(mb, out, 'tree_ginkgo', x, Y0, z, rng, 0, 0.9);
    for (let x = -160; x <= 160; x += 9)
      if (![-142, -70, 70, 142].some((q) => Math.abs(q - x) < 7) && Math.abs(x) > 18) {
        tree(mb, out, 'tree_zelkova', x, Y0, 60.5, rng, 0, 0.95);
      }
    for (const x of [-10.5, 10.5]) for (let z = -8; z < 64; z += 9) if (Math.abs(z - 22) > 15) candelabra(mb, x, Y0, z);
    for (let x = -150; x <= 150; x += 15) if (Math.abs(x) > 26) candelabra(mb, x, Y0, -9, 5.4, 3);
    for (const x of [-22, 22]) for (const z of [14, 30]) candelabra(mb, x, Y0, z, 5.2, 3);
    for (const [i, h] of [0xe8483f, 0xf7f5ee, 0x1f6fd6].entries())
      for (const s of [-1, 1]) flagpole(mb, s * (20 + i * 3), Y0, -8, 11, h); // flags in front of the porch
    for (let x = -52; x <= 52; x += 2) if (Math.abs(x) > 1) mb.use(0x5f6f88).cyl(x, Y0, 64, 0.09, 0.8, 7);
    // underground entrances, police box, information pylon, ventilation tower, bicycle parking
    for (const s of [-1, 1]) {
      mb.push().translate(s * 36, Y0, 53);
      mb.use(0xe8e4da, M.STONE)
        .box(-1.9, 0, -4, -1.6, 1.1, 4)
        .box(1.6, 0, -4, 1.9, 1.1, 4)
        .box(-1.6, 0, -4, 1.6, 1.1, -3.7, 'zZY');
      mb.use(0x4f5b74).box(-1.6, 0.03, -3.7, 1.6, 0.03, 0.6, 'Y');
      mb.use(0xc3ccd2, M.STONE);
      for (let i = 0; i < 7; i++) mb.box(-1.6, 0.03, 0.6 + i * 0.4, 1.6, 0.05 + i * 0.013, 1 + i * 0.4, 'YZ');
      mb.use(0x3a6ea8);
      for (const [x, z] of [
        [-1.75, -3.8],
        [1.75, -3.8],
        [-1.75, 3.8],
        [1.75, 3.8],
      ])
        mb.box(x - 0.07, 1.1, z - 0.07, x + 0.07, 2.7, z + 0.07, 'xXzZ');
      pediment(mb, 0, 2.7, 2.2, 0.7, -4.2, 4.3, 12, 0x9cc7ea, M.GLASS_ROOF, true);
      mb.use(0x3a6ea8).box(-1.55, 2.02, 3.86, 1.55, 2.68, 3.94, 'xXyYzZ');
      glyphs(mb, '地铁', 0, 2.35, 0.44, 0xf8f8f4, { z: 3.94, th: 0.08, gap: 1.6 });
      mb.pop();
    }
    mb.push().translate(-49.5, Y0, -8);
    mb.use(BRICK, M.BRICK).cbox(0, 0, 0, 5, 3.2, 4, 'xXzZ');
    mb.use(STONE, M.STONE).cbox(0, 3.2, 0, 5.6, 0.35, 4.6, 'xXzZy');
    mb.use(COPPER, M.ROOF_METAL).hip(-2.6, -2.1, 2.6, 2.1, 3.55, 1.5, { over: 0, th: 0.12 });
    mb.use(0xe8483f, M.EMISSIVE, 90).sphere(0, 3, 2.35, 0.2, 8, 6);
    onWall(mb, -2.5, 2, 2.5, 2, () => {
      mb.use(0xf3f1ea).box(1.4, 0, 0, 3.6, 2.45, 0.05, 'xXYZ');
      pane(
        mb,
        [
          [1.55, 0.1],
          [3.45, 0.1],
          [3.45, 2.3],
          [1.55, 2.3],
        ],
        0.09,
        GL,
      );
    });
    mb.pop();
    mb.use(0x3a6ea8).box(46.6, Y0, -8.4, 48.2, 4.6, -7.9);
    for (const [z, a] of [
      [-7.9, 0],
      [-8.4, Math.PI],
    ]) {
      mb.push().translate(47.4, 0, z).rotateY(a);
      [...'中央站'].forEach((c, i) => glyphs(mb, c, 0, 3.8 - i * 1.15, 0.85, 0xf8f8f4, { th: 0.08 }));
      mb.use(0xf0ce4a).box(-0.6, 0.7, 0, 0.6, 0.85, 0.03, 'xXyYZ');
      mb.pop();
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i < 16; i++) out.inst('bicycle_parked', s * 166, Y0, 6 + i * 0.7, (Math.PI / 2) * s, 1, i);
      mb.push().translate(s * 166, Y0, 11.2);
      mb.use(0xe8ecee);
      for (const z of [-5.6, 0, 5.6]) mb.box(-1.05, 0, z - 0.06, -0.93, 2.3, z + 0.06, 'xXzZ');
      mb.use(0xa9c4d8, M.ROOF_METAL).box(-1.3, 2.3, -6.2, 1.3, 2.42, 6.2, 'xXzZyY');
      mb.pop();
      for (let z = -60; z < -12; z += 8) tree(mb, out, 'tree_round_s', s * 167, 0.1, z, rng, 0, 1);
    }
    for (const [x, z] of [
      [-52, 8],
      [-52, 30],
      [52, 8],
      [52, 30],
      [-20, 50],
      [20, 50],
    ])
      out.inst('vending_machine', x, Y0, z, x < 0 ? Math.PI / 2 : -Math.PI / 2, 1, 2);
    for (const s of [-1, 1])
      for (let i = 0; i < 5; i++) {
        out.inst('bin', s * (56 + i * 22), Y0, -9.6, 0, 1, i);
        bench(mb, s * (60 + i * 22), Y0, -11.5, 0, 2.2);
      }
  }
}
/** Light canopy along the track side; the rest of that strip stays open for the rail layer. */
function rearCanopy(mb, lod) {
  for (const [a, b] of [
    [-86, -24],
    [24, 86],
    [122, 147],
    [-147, -122],
  ]) {
    const zi = ZB - 0.35,
      zo = -59.5;
    mb.use(0xb5d8f2, M.GLASS_ROOF);
    mb.quad([b, 5.0, zo], [a, 5.0, zo], [a, 5.6, zi], [b, 5.6, zi]);
    if (lod) continue;
    mb.quad([a, 4.92, zo], [b, 4.92, zo], [b, 5.52, zi], [a, 5.52, zi]);
    mb.use(0xf3f1ea).box(a, 4.85, zo - 0.2, b, 5.12, zo, 'xXzZyY');
    const n = Math.round((b - a) / 6.2);
    for (let i = 0; i <= n; i++) {
      const x = a + 0.3 + ((b - a - 0.6) * i) / n;
      mb.use(COPPER_D).cyl(x, Y0, zo + 1.4, 0.16, 4.62, 8, { cap: false });
      mb.use(0xf3f1ea).beam([x, 4.82, zo + 0.02], [x, 5.4, zi], 0.14, 0.2, false);
    }
    for (let x = a + 5; x < b - 4; x += 12.4) bench(mb, x, Y0, -51.5, Math.PI, 2);
  }
}
export default {
  build(mb, lod, rng, { out }) {
    mb.winCount = 0;
    mb.setSeed(0);
    wing(mb, -90.9, -23, 15, lod, [[-61, -51]]);
    wing(mb, 23, 90.9, 15, lod, [[51, 61]]);
    wing(mb, 117.1, 148, 7, lod);
    wing(mb, -148, -117.1, 7, lod);
    for (const s of [-1, 1]) {
      for (const d of [1, -1]) pavilion(mb, s * 56, 10, d, lod);
      dome(mb, s * DX, lod);
      endPavilion(mb, s, lod);
      for (const x of [30, 46, 66, 82, 125, 141]) chimney(mb, s * x, ZC + (x % 4 ? 2 : -2), 22, 26, lod);
    }
    centre(mb, lod);
    rearCanopy(mb, lod);
    square(mb, out, rng, lod);
  },
};
