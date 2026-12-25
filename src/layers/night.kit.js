// Light as geometry: what the mesh bucket 'glow' (app.materials.glow, made by src/systems/nightlights.js) understands. Pure JS, no three.js.
// A glow vertex carries: colour = colour of the light, colour alpha = soft border (0..1), material id = kind, p0 / p1 = parameters, uv = shape.
// Landmarks and other layers may use halo(), disc(), and patch() on out.mesh('glow') as well. By day the whole bucket costs nothing.
import { lefts, len3, off3 } from '../../core/ribbon.js';
export const GLOW = {
  PLAIN: 0, // even light, strength p1
  POOL: 1, // uv: -1..1 on both axes, falls off to nothing at radius 1. p0 = 1: of a street lamp, takes the orange of the far lamps with the distance
  HALO: 2, // four vertices on one point, uv = corner; the shader turns them to the camera. p0 = radius in 5 cm
  SPILL: 3, // uv.x -1..1 along the wall, uv.y 0 at the wall .. 1 where the light ends
  HALO_FAR: 4, // like HALO, only seen from more than about 60 m: for lights whose fixture is not modelled at this place
  LAMP: 6, // street lamp: a HALO near by; from the distance where it is smaller than a few pixels it turns into the same point of light as the far lamps of
  LAMP_MAIN: 7, // src/systems/nightlights.far.js (LAMPLIGHT in nightlights.glow.js). p1 = 0.55 means "as bright as those". _MAIN: main roads, _FAST: expressways and ramps
  LAMP_FAST: 8,
  LAMP_FAR: 9, // like LAMP, only seen from more than about 60 m
  BEACON: 5, // red obstacle light, like HALO_FAR. p0 = phase of the slow pulse, 255 = steady
};
/** Height of light patches above the road surface: 65 mm above tactile paving, the highest thing on a footway. */
export const LIFT = 0.235;
const byte = (v) => Math.max(0, Math.min(255, Math.round(v)));

/** Soft ball of light around a lamp. r in metres (up to 12), k strength 0..1. */
export function halo(mb, x, y, z, r, hex, k = 0.6, kind = GLOW.HALO) {
  mb.color(hex).mat(kind, byte(r * 20), byte(k * 255));
  const a = mb.v(x, y, z, 0, 1, 0, -1, -1);
  mb.v(x, y, z, 0, 1, 0, 1, -1);
  mb.v(x, y, z, 0, 1, 0, 1, 1);
  mb.v(x, y, z, 0, 1, 0, -1, 1);
  mb.i3(a, a + 1, a + 2);
  mb.i3(a, a + 2, a + 3);
}
/** Light pool on a flat horizontal surface: polygon with radial fall-off. tri: index triples of the polygon [[x, z]...]. */
export function disc(mb, poly, tri, y, cx, cz, r, hex, k) {
  mb.color(hex).mat(GLOW.POOL, 0, byte(k * 255));
  const b = poly.map((q) => mb.v(q[0], y, q[1], 0, 1, 0, (q[0] - cx) / r, (q[1] - cz) / r));
  for (const [i, j, l] of tri) {
    const A = poly[i],
      B = poly[j],
      C = poly[l],
      up = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]) > 0;
    mb.i3(b[i], b[up ? j : l], b[up ? l : j]);
  }
}

/** Light on a flat polygon that is brightest at c and gone at the border, whatever the outline. False when c does not see the whole border. */
export function area(mb, poly, y, cx, cz, hex, k) {
  const q = [];
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length],
      ax = a[0] - cx,
      az = a[1] - cz,
      bx = b[0] - cx,
      bz = b[1] - cz,
      ang = Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
    if (Math.hypot(ax, az) < 0.5) return false;
    if (Math.abs(ang) < 1e-4) continue;
    if (q.length && sum * ang < 0) return false;
    sum += ang;
    const n = Math.ceil(Math.abs(ang) / 0.3);
    for (let j = 0; j < n; j++) q.push([ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n]);
  }
  if (Math.abs(Math.abs(sum) - Math.PI * 2) > 0.01) return false;
  mb.color(hex, 255).mat(GLOW.POOL, 0, byte(k * 255));
  const r = Math.max(6, (q.reduce((a, d) => a + Math.hypot(d[0], d[1]), 0) / q.length) * 1.15),
    ring = (f) => q.map((d) => mb.v(cx + d[0] * f, y, cz + d[1] * f, 0, 1, 0, (d[0] * f) / r, (d[1] * f) / r)),
    c = mb.v(cx, y, cz, 0, 1, 0, 0, 0),
    v = ring(0.62);
  mb.color(hex, 0);
  const o = ring(1),
    n = q.length,
    up = (a, b, d) => (sum > 0 ? mb.i3(a, b, d) : mb.i3(a, d, b));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    up(c, v[j], v[i]);
    up(v[i], v[j], o[j]);
    up(v[i], o[j], o[i]);
  }
  return true;
}

/** A road axis prepared for patches: points, arc positions, mitred left normals; pools stay between the arc positions lo and hi. */
export function axis(p, ja, jb) {
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]));
  return { p, s, n: lefts(p, ja, jb), L: len3(p), lo: 0, hi: len3(p) };
}
/** Point and left normal at arc position s. */
function station(ax, s) {
  let i = 1;
  while (i < ax.s.length - 1 && ax.s[i] < s) i++;
  const l = ax.s[i] - ax.s[i - 1] || 1,
    t = Math.max(0, Math.min(1, (s - ax.s[i - 1]) / l)),
    a = ax.p[i - 1],
    b = ax.p[i];
  if (t <= 1e-6) return { p: a, n: ax.n[i - 1] };
  if (t >= 1 - 1e-6) return { p: b, n: ax.n[i] };
  return {
    p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
    n: [(b[2] - a[2]) / l, -(b[0] - a[0]) / l, 1],
  };
}
/**
 * Patch of light on the road axis from arc s0 to s1 between the lateral offsets of `cols` = [[offset, v, alpha]...] from left (large) to right. u0, u1: uv
 * along the road at both ends. It takes over every vertex of the axis in between, so it lies parallel to the road surface on slopes and in bends.
 */
export function patch(mb, ax, s0, s1, cols, u0, u1, hex, kind, k, { p0 = 0, lift = LIFT } = {}) {
  if (!(s1 - s0 > 0.05)) return;
  const S = [s0];
  for (const s of ax.s) if (s > s0 + 0.05 && s < s1 - 0.05) S.push(s);
  S.push(s1);
  let prev = -1;
  const n = cols.length;
  for (const s of S) {
    const q = station(ax, s),
      u = u0 + ((u1 - u0) * (s - s0)) / (s1 - s0),
      base = mb.nv;
    for (const [d, v, a] of cols) {
      const w = off3([q.p], [q.n], 0, d, lift);
      mb.color(hex, byte(a * 255)).mat(kind, p0, byte(k * 255));
      mb.v(w[0], w[1], w[2], 0, 1, 0, u, v);
    }
    if (prev >= 0)
      for (let c = 1; c < n; c++) {
        const A = prev + c,
          B = base + c,
          C = base + c - 1,
          D = prev + c - 1;
        mb.i3(A, B, C);
        mb.i3(A, C, D);
      }
    prev = base;
  }
}
/**
 * Elliptic pool around arc s, offset d, radii rs along and rd across, kept between the borders lo < hi (walls) and the ends of the axis. Where a border
 * cuts the pool the light fades out over the last bit, so no hard edge shows on open ground.
 */
export function pool(mb, ax, s, d, rs, rd, lo, hi, hex, k, fine = true, p0 = 0) {
  if (s < ax.lo - 2.5 || s > ax.hi + 2.5) return;
  const m0 = Math.min(rs * 0.6, (ax.hi - ax.lo) / 2);
  s = Math.max(ax.lo + m0, Math.min(ax.hi - m0, s)); // beside the end of the road the pool moves in a little and stays soft
  const a = Math.min(rs, s - ax.lo),
    b = Math.min(rs, ax.hi - s),
    l = Math.max(lo, d - rd),
    h = Math.min(hi, d + rd);
  if (a < 0 || b < 0 || a + b < 0.6 || h - l < 0.4) return;
  const m = Math.min(0.7, (h - l) * 0.25),
    cl = l > d - rd + 0.05,
    ch = h < d + rd - 0.05,
    at = (o, f) => [o, (o - d) / rd, f],
    cols =
      fine && (cl || ch)
        ? [at(h, ch ? 0 : 1), ...(ch ? [at(h - m, 1)] : []), ...(cl ? [at(l + m, 1)] : []), at(l, cl ? 0 : 1)]
        : [at(h, 1), at(l, 1)];
  if (a > 0.3) patch(mb, ax, s - a, s, cols, -1, 0, hex, GLOW.POOL, k, { p0 });
  if (b > 0.3) patch(mb, ax, s, s + b, cols, 0, 1, hex, GLOW.POOL, k, { p0 });
}
