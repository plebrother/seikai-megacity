// Helpers for things swept along 3D polylines [[x,y,z],...] (roads, rails, walls).
export function len3(p) {
  let s = 0;
  for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
  return s;
}
/** Part of the polyline between horizontal arc positions s0 and s1. */
export function cut3(p, s0, s1) {
  const out = [];
  let acc = 0;
  const at = (i, t) => p[i - 1].map((v, d) => v + (p[i][d] - v) * t);
  for (let i = 1; i < p.length; i++) {
    const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
    if (l < 1e-9) continue;
    const a = acc,
      b = acc + l;
    if (b >= s0 && !out.length) out.push(at(i, Math.max(0, (s0 - a) / l)));
    if (b >= s1) {
      out.push(at(i, Math.max(0, Math.min(1, (s1 - a) / l))));
      return out;
    }
    if (out.length && b > s0 + 1e-6) out.push(p[i].slice());
    acc = b;
  }
  if (out.length === 1) out.push(p[p.length - 1].slice());
  return out;
}
/** Per point left normals [nx,nz,miterScale] in plan. ja / jb: left normals to use at the first / last point (edge fields
 *  ja, jb), so that two ribbons meeting at a plain joint share exactly the same end points. Always pass them. */
export function lefts(p, ja, jb) {
  const n = p.length,
    o = [];
  for (let i = 0; i < n; i++) {
    const a = p[Math.max(0, i - 1)],
      b = p[i],
      c = p[Math.min(n - 1, i + 1)];
    let ax = b[0] - a[0],
      az = b[2] - a[2],
      cx = c[0] - b[0],
      cz = c[2] - b[2];
    let la = Math.hypot(ax, az),
      lc = Math.hypot(cx, cz);
    if (la < 1e-9) {
      ax = cx;
      az = cz;
      la = lc;
    }
    if (lc < 1e-9) {
      cx = ax;
      cz = az;
      lc = la;
    }
    ax /= la;
    az /= la;
    cx /= lc;
    cz /= lc;
    let nx = az + cz,
      nz = -ax - cx;
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    o.push([nx, nz, 1 / Math.max(0.4, nx * az - nz * ax)]);
  }
  const fix = (i, q, k) => {
    const a = p[i],
      b = p[k],
      dx = (b[0] - a[0]) * (k > i ? 1 : -1),
      dz = (b[2] - a[2]) * (k > i ? 1 : -1),
      l = Math.hypot(dx, dz) || 1;
    o[i] = [q[0], q[1], 1 / Math.max(0.4, (q[0] * dz - q[1] * dx) / l)];
  };
  if (ja && n > 1) fix(0, ja, 1);
  if (jb && n > 1) fix(n - 1, jb, n - 2);
  return o;
}
/** Normals for the drawable part of a tile edge (between its trims). Returns { p, n, L } or null when nothing is left. */
export function edgeRibbon(e) {
  const L = len3(e.p);
  if (L - e.ta - e.tb < 0.5) return null;
  const p = e.ta || e.tb ? cut3(e.p, e.ta, L - e.tb) : e.p;
  const n = lefts(p, e.ta ? null : e.ja, e.tb ? null : e.jb);
  if (e.ta) n[0] = armNormal(e.p[0], e.p[1]);
  if (e.tb) n[n.length - 1] = armNormal(e.p[e.p.length - 2], e.p[e.p.length - 1]);
  return { p, n, L: L - e.ta - e.tb };
}
/** At a junction the ribbon ends square to the arm as the junction polygon knows it, even when a bend sits right at the trim. */
const armNormal = (a, b) => {
  const dx = b[0] - a[0],
    dz = b[2] - a[2],
    l = Math.hypot(dx, dz) || 1;
  return [dz / l, -dx / l, 1];
};
/** Point i moved left by d (negative = right) and up by dy. */
export const off3 = (p, L, i, d, dy = 0) => [
  p[i][0] + L[i][0] * d * L[i][2],
  p[i][1] + dy,
  p[i][2] + L[i][1] * d * L[i][2],
];
/** Flat strip between lateral offsets dL (left, larger) and dR, facing up. uv in metres (u across, v along). */
export function strip(mb, p, dL, dR, dy = 0, L = lefts(p)) {
  let s = 0;
  for (let i = 1; i < p.length; i++) {
    const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
    if (l < 1e-6) continue;
    mb.quad(off3(p, L, i - 1, dR, dy), off3(p, L, i, dR, dy), off3(p, L, i, dL, dy), off3(p, L, i - 1, dL, dy), [
      [dR, s],
      [dR, s + l],
      [dL, s + l],
      [dL, s],
    ]);
    s += l;
  }
}
/** Vertical wall along lateral offset d from y0 to y1 (relative), facing left (side=1) or right (side=-1). */
export function wall(mb, p, d, y0, y1, side, L = lefts(p)) {
  let s = 0;
  for (let i = 1; i < p.length; i++) {
    const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
    if (l < 1e-6) continue;
    const a = off3(p, L, i - 1, d, y0),
      b = off3(p, L, i, d, y0),
      c = off3(p, L, i, d, y1),
      e = off3(p, L, i - 1, d, y1);
    const uv = [
      [s, y0],
      [s + l, y0],
      [s + l, y1],
      [s, y1],
    ];
    if (side > 0) mb.quad(b, a, e, c, [uv[1], uv[0], uv[3], uv[2]]);
    else mb.quad(a, b, c, e, uv);
    s += l;
  }
}
