// Kernel of verify/access.mjs: one block at a time. The land between the lots is a raster; from the streets along the block a walker (1.1 m of room) and a car (2.6 m) fill it.
const { floor, ceil, min, max, sin, cos, hypot, sqrt, abs } = Math,
  N = 9;
let S;
export const init = (s) => {
  S = s;
};
/** Class of every lot of the blocks [from, to): 0 front on a street, 1 a car gets to the front, 2 only a walker gets there, 3 a walker reaches another side but not the front, 4 shut in on all sides. gap: metres of free land before the front (to the next lot or border). */
export function job({ from, to }) {
  const cls = [],
    gap = [];
  for (let k = from; k < to; k++) {
    const o = land(k);
    if (o)
      for (const q of o.lots) {
        const [c, f] = o.judge(q);
        cls.push(q.n, c);
        gap.push(f);
      }
  }
  return { cls: Int32Array.from(cls), gap: Float32Array.from(gap) };
}
/** One block: its lots, the land a walker and a car can reach, and questions about them. */
export function land(k) {
  const l0 = S.lo[k],
    l1 = S.lo[k + 1];
  if (l1 === l0) return null;
  const r0 = S.bi[k * 5 + 3],
    r1 = S.bi[k * 5 + 4];
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  const E = [];
  for (let r = r0; r < r1; r++) {
    const a = S.ro[r],
      b = S.ro[r + 1];
    for (let i = a; i < b; i++) {
      const j = i + 1 < b ? i + 1 : a;
      E.push([S.P[i * 3], S.P[i * 3 + 1], S.P[j * 3], S.P[j * 3 + 1], S.L[i]]);
      x0 = min(x0, S.P[i * 3]);
      x1 = max(x1, S.P[i * 3]);
      z0 = min(z0, S.P[i * 3 + 1]);
      z1 = max(z1, S.P[i * 3 + 1]);
    }
  }
  const g = max(0.3, min(1, sqrt((x1 - x0) * (z1 - z0)) / 650)),
    W = ceil((x1 - x0) / g) + 1,
    H = ceil((z1 - z0) / g) + 1,
    M = new Uint8Array(W * H),
    at = (x, z) => {
      const i = floor((x - x0) / g),
        j = floor((z - z0) / g);
      return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i;
    };
  for (let j = 0; j < H; j++) {
    const z = z0 + (j + 0.5) * g,
      X = [];
    for (const e of E) if (e[1] > z !== e[3] > z) X.push(e[0] + ((z - e[1]) * (e[2] - e[0])) / (e[3] - e[1]));
    X.sort((a, b) => a - b);
    for (let q = 1; q < X.length; q += 2)
      for (let i = max(0, ceil((X[q - 1] - x0) / g - 0.5)); i < W && x0 + (i + 0.5) * g < X[q]; i++) M[j * W + i] = 1;
  }
  const lots = [];
  for (let i = l0; i < l1; i++) {
    const n = S.ord[i],
      o = n * N;
    lots.push({ n, x: S.F[o], z: S.F[o + 2], yaw: S.F[o + 3], w: S.F[o + 4], d: S.F[o + 5] });
  }
  // streets: cells beside the outline where a street or a street corner runs along it
  const seeds = [];
  for (const [ax, az, bx, bz, l] of E) {
    if (l < -1) continue;
    const L = hypot(bx - ax, bz - az),
      m = ceil(L / (g * 0.7)) || 1,
      nx = -(bz - az) / (L || 1),
      nz = (bx - ax) / (L || 1);
    for (let q = 0; q <= m; q++)
      for (const e of [0.2, 0.5, 0.9]) {
        const c = at(ax + ((bx - ax) * q) / m + nx * e, az + ((bz - az) * q) / m + nz * e);
        if (c >= 0 && M[c]) seeds.push(c);
      }
  }
  const fillFrom = (r) => {
    const B = M.slice();
    for (const q of lots) {
      const c = cos(q.yaw),
        s = sin(q.yaw),
        hu = q.w / 2 + r,
        hv = q.d / 2 + r,
        R = hypot(hu, hv);
      for (let j = max(0, floor((q.z - R - z0) / g)); j <= min(H - 1, (q.z + R - z0) / g); j++)
        for (let i = max(0, floor((q.x - R - x0) / g)); i <= min(W - 1, (q.x + R - x0) / g); i++) {
          const dx = x0 + (i + 0.5) * g - q.x,
            dz = z0 + (j + 0.5) * g - q.z;
          if (abs(dx * c - dz * s) < hu && abs(dx * s + dz * c) < hv) B[j * W + i] = 0;
        }
    }
    const Q = new Int32Array(W * H);
    let e = 0;
    for (const c of seeds)
      if (B[c] === 1) {
        B[c] = 2;
        Q[e++] = c;
      }
    for (let h = 0; h < e; h++) {
      const c = Q[h],
        i = c % W;
      if (i && B[c - 1] === 1) {
        B[c - 1] = 2;
        Q[e++] = c - 1;
      }
      if (i < W - 1 && B[c + 1] === 1) {
        B[c + 1] = 2;
        Q[e++] = c + 1;
      }
      if (c >= W && B[c - W] === 1) {
        B[c - W] = 2;
        Q[e++] = c - W;
      }
      if (c + W < B.length && B[c + W] === 1) {
        B[c + W] = 2;
        Q[e++] = c + W;
      }
    }
    return B;
  };
  const foot = fillFrom(0.55),
    car = fillFrom(1.3),
    street = (x, z) => {
      let d = 1e9;
      for (const [ax, az, bx, bz, l] of E) {
        if (l < -1) continue;
        const ex = bx - ax,
          ez = bz - az,
          t = max(0, min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))),
          q = hypot(ax + ex * t - x, az + ez * t - z);
        if (q < d) d = q;
      }
      return d;
    };
  /** Is any cell before a side of a lot reached? k: 0 front, 1 right, 2 back, 3 left */
  const side = (B, q, k, r) => {
    const c = cos(q.yaw),
      s = sin(q.yaw),
      len = k % 2 ? q.d : q.w,
      out = k % 2 ? q.w / 2 : q.d / 2,
      m = max(2, ceil(len / (g * 0.8)));
    for (let i = 0; i <= m; i++) {
      const a = -len / 2 + min(0.5, len * 0.2) + ((len - 2 * min(0.5, len * 0.2)) * i) / m;
      for (const e of [r + g * 0.6, r + g * 1.4, r + 0.5 + g]) {
        const v = out + e,
          u = k === 0 ? [a, v] : k === 1 ? [v, a] : k === 2 ? [a, -v] : [-v, a],
          w = at(q.x + u[0] * c + u[1] * s, q.z - u[0] * s + u[1] * c);
        if (w >= 0 && B[w] === 2) return true;
      }
    }
    return false;
  };
  /** Free metres from a point in a direction up to the next foreign lot or the border of the block. */
  const ahead = (q, x, z, dx, dz) => {
    for (let e = 0.1; e < 12; e += g * 0.5) {
      const w = at(x + dx * e, z + dz * e);
      if (
        w < 0 ||
        !M[w] ||
        lots.some(
          (p) =>
            p !== q &&
            ((ex, ez, pc, ps) => abs(ex * pc - ez * ps) < p.w / 2 && abs(ex * ps + ez * pc) < p.d / 2)(
              x + dx * e - p.x,
              z + dz * e - p.z,
              cos(p.yaw),
              sin(p.yaw),
            ),
        )
      )
        return e;
    }
    return 12;
  };
  const judge = (q) => {
    const c = cos(q.yaw),
      s = sin(q.yaw),
      fx = q.x + (s * q.d) / 2,
      fz = q.z + (c * q.d) / 2,
      near = min(
        street(fx, fz),
        street(fx + c * q.w * 0.35, fz - s * q.w * 0.35),
        street(fx - c * q.w * 0.35, fz + s * q.w * 0.35),
      );
    const f = ahead(q, fx, fz, s, c),
      own = near < 2.2;
    return [
      own
        ? 0
        : side(car, q, 0, 1.3)
          ? 1
          : side(foot, q, 0, 0.55)
            ? 2
            : [1, 2, 3].some((k) => side(foot, q, k, 0.55)) ||
                [1, 2, 3].some((k) => {
                  const o = k === 2 ? [0, -q.d / 2] : [((k === 1 ? 1 : -1) * q.w) / 2, 0];
                  return street(q.x + o[0] * c + o[1] * s, q.z - o[0] * s + o[1] * c) < 2.2;
                })
              ? 3
              : 4,
      f,
    ];
  };
  return { lots, foot, car, side, street, ahead, judge };
}
