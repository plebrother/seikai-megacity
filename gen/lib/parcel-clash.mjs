// The last look at a lot before it is built: does it reach into the drawn ribbon of a road, a junction or a river? Outlines of blocks and the finished network differ by some metres at a few places of the city;
// there the lot becomes narrower or shallower. Geometry as in verify/checks/lots.mjs, so that the check and the generator speak of the same lines.
const C = 40,
  TOL = 0.04;
const pts = (l) => {
  const c = Math.cos(l.yaw),
    s = Math.sin(l.yaw),
    o = [[l.x, l.z]],
    a = l.w / 2 - 0.01,
    b = l.d / 2 - 0.01,
    K = [
      [-a, b],
      [a, b],
      [a, -b],
      [-a, -b],
    ];
  for (let i = 0; i < 4; i++) {
    const [p, q] = K[i],
      [r, t] = K[(i + 1) % 4],
      n = Math.max(1, Math.ceil(Math.hypot(r - p, t - q)));
    for (let k = 0; k < n; k++) {
      const u = p + ((r - p) * k) / n,
        v = q + ((t - q) * k) / n;
      o.push([l.x + u * c + v * s, l.z - u * s + v * c]);
    }
  }
  return o;
};
/** Distance between a rectangle and a piece of a line, 0 when they touch. */
function reach(l, c, s, X, Z, ax, az, dx, dz) {
  const px = ax - l.x,
    pz = az - l.z,
    A = px * c - pz * s,
    B = px * s + pz * c,
    u = dx * c - dz * s,
    v = dx * s + dz * c,
    f = (t) => Math.hypot(Math.max(0, Math.abs(A + u * t) - X), Math.max(0, Math.abs(B + v * t) - Z));
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 24; i++) {
    const a = lo + (hi - lo) / 3,
      b = hi - (hi - lo) / 3;
    if (f(a) <= f(b)) hi = b;
    else lo = a;
  }
  return Math.min(f((lo + hi) / 2), f(0), f(1));
}
/** Metres by which a lot reaches into something, 0 = free. */
export function clash(I, l) {
  const r = Math.hypot(l.w, l.d) / 2,
    at = (v) => Math.min(I.S.CN - 1, Math.max(0, Math.floor((v + 24000) / C))),
    x0 = at(l.x - r),
    x1 = at(l.x + r),
    z0 = at(l.z - r),
    z1 = at(l.z + r),
    { seg, jo, jp } = I;
  let m = 0,
    P = null;
  const cl = Math.cos(l.yaw),
    sl = Math.sin(l.yaw),
    hw = l.w / 2,
    hd = l.d / 2;
  for (let z = z0; z <= z1; z++)
    for (let x = x0; x <= x1; x++) {
      const k = z * I.S.CN + x;
      for (let e = I.S.start[k]; e < I.S.start[k + 1]; e++) {
        const o = I.S.order[e] * 7,
          ax = seg[o],
          az = seg[o + 1],
          dx = seg[o + 2] - ax,
          dz = seg[o + 3] - az,
          h = Math.min(seg[o + 4], seg[o + 5]),
          L2 = dx * dx + dz * dz || 1,
          t = Math.max(0, Math.min(1, ((l.x - ax) * dx + (l.z - az) * dz) / L2));
        if (Math.hypot(ax + dx * t - l.x, az + dz * t - l.z) > r + h) continue;
        if (seg[o + 6] === 3) {
          const d = h - reach(l, cl, sl, hw, hd, ax, az, dx, dz);
          if (d > m) m = d;
          continue;
        } // rivers have round joints
        const L = Math.sqrt(L2),
          mx = ax + dx / 2 - l.x,
          mz = az + dz / 2 - l.z;
        if (
          hw * Math.abs((cl * -dz - sl * dx) / L) +
            hd * Math.abs((sl * -dz + cl * dx) / L) +
            h -
            Math.abs((mx * -dz + mz * dx) / L) <=
          m
        )
          continue;
        let d = 1e9;
        for (const [ux, uz] of [
          [cl, -sl],
          [sl, cl],
          [dx / L, dz / L],
          [-dz / L, dx / L],
        ]) {
          const own = hw * Math.abs(cl * ux - sl * uz) + hd * Math.abs(sl * ux + cl * uz),
            his = (L / 2) * Math.abs((dx * ux + dz * uz) / L) + h * Math.abs((-dz * ux + dx * uz) / L);
          d = Math.min(d, own + his - Math.abs(mx * ux + mz * uz));
          if (d <= m) break;
        }
        if (d > m) m = d;
      }
      for (let e = I.J.start[k]; e < I.J.start[k + 1]; e++) {
        const v = I.J.order[e],
          a = jo[v],
          b = jo[v + 1];
        if (
          b - a < 3 ||
          l.x + r < I.jb[v * 4] ||
          l.x - r > I.jb[v * 4 + 2] ||
          l.z + r < I.jb[v * 4 + 1] ||
          l.z - r > I.jb[v * 4 + 3]
        )
          continue;
        P ||= pts(l);
        for (const [X, Y] of P) {
          let ins = false,
            d = 1e9;
          for (let q = a, p = b - 1; q < b; p = q++) {
            const ax = jp[p * 2],
              az = jp[p * 2 + 1],
              bx = jp[q * 2],
              bz = jp[q * 2 + 1];
            if (az > Y !== bz > Y && X < ax + ((Y - az) * (bx - ax)) / (bz - az)) ins = !ins;
            const dx = bx - ax,
              dz = bz - az,
              t = Math.max(0, Math.min(1, ((X - ax) * dx + (Y - az) * dz) / (dx * dx + dz * dz || 1)));
            d = Math.min(d, Math.hypot(ax + dx * t - X, az + dz * t - Y));
          }
          if (ins && d > m) m = d;
        }
      }
    }
  return m;
}
/** Makes a lot smaller until it is free: the side that costs least ground gives way. Changes l; false = nothing useful is left. */
export function dodge(I, l) {
  if (clash(I, l) <= TOL) return true;
  let best = null;
  for (const [ax, k] of [
    ['d', 1],
    ['d', -1],
    ['w', 1],
    ['w', -1],
  ])
    for (let c = 0.2; c < l[ax] * 0.62; c += 0.2) {
      const q = { ...l, [ax]: l[ax] - c },
        s = (k * c) / 2,
        u = ax === 'd' ? [Math.sin(l.yaw), Math.cos(l.yaw)] : [Math.cos(l.yaw), -Math.sin(l.yaw)];
      q.x -= u[0] * s;
      q.z -= u[1] * s;
      if (clash(I, q) > TOL) continue;
      const A = q.w * q.d;
      if (q.w >= 4.6 && q.d >= 8 && (!best || A > best.A)) best = { A, q };
      break;
    }
  if (!best) return false;
  Object.assign(l, { x: best.q.x, z: best.q.z, w: best.q.w, d: best.q.d });
  return true;
}
