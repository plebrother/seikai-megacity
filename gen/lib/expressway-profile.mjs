// Long profiles of expressways and ramps: the smoothest line between lower and upper bounds that keeps grade and vertical radius.
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const band = (n, d0, d1, d2) => {
  // LDL' of a symmetric matrix with two side diagonals
  const D = new Float64Array(n),
    a = new Float64Array(n),
    b = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let d = d0[i];
    if (i > 0) d -= a[i - 1] * a[i - 1] * D[i - 1];
    if (i > 1) d -= b[i - 2] * b[i - 2] * D[i - 2];
    D[i] = d;
    a[i] = i + 1 < n ? (d1[i] - (i > 0 ? b[i - 1] * a[i - 1] * D[i - 1] : 0)) / d : 0;
    b[i] = i + 2 < n ? d2[i] / d : 0;
  }
  return (r) => {
    for (let i = 0; i < n; i++) {
      if (i > 0) r[i] -= a[i - 1] * r[i - 1];
      if (i > 1) r[i] -= b[i - 2] * r[i - 2];
    }
    for (let i = n - 1; i >= 0; i--) {
      r[i] /= D[i];
      if (i + 1 < n) r[i] -= a[i] * r[i + 1];
      if (i + 2 < n) r[i] -= b[i] * r[i + 2];
    }
    return r;
  };
};
/** Heights on an even grid of step h. lo, hi, want: arrays (lo = hi fixes a point), pull: weight towards want per point, g: largest grade (number or array per
 *  span), crest / sag: vertical radii in metres (number or array per inner point). Returns { y, off: largest violation of lo / hi, grade } (ADMM, every step solves a banded system). */
export function solveProfile({
  h,
  lo,
  hi,
  want,
  pull,
  g = 0.05,
  crest = 1400,
  sag = 1000,
  it = 1500,
  closed = 0,
  start = null,
}) {
  const n = lo.length,
    all = (v, f) => {
      const o = new Float64Array(n);
      for (let i = 0; i < n; i++) o[i] = f(typeof v === 'number' ? v : v[i]);
      return o;
    },
    G = all(g, (v) => v * h),
    C = all(crest, (v) => (h * h) / v),
    S = all(sag, (v) => (h * h) / v),
    P = all(pull, (v) => v);
  const r0 = 0.02,
    r1 = 1.2,
    r2 = 24,
    w2 = 6,
    d0 = new Float64Array(n),
    d1 = new Float64Array(n),
    d2 = new Float64Array(n);
  for (let i = 0; i < n; i++) d0[i] = r0 + P[i] + (lo[i] === hi[i] ? 50 : 0);
  for (let i = 0; i + 1 < n; i++) {
    d0[i] += r1;
    d0[i + 1] += r1;
    d1[i] -= r1;
  }
  for (let i = 0; i + 2 < n; i++) {
    const k = w2 + r2;
    d0[i] += k;
    d0[i + 1] += 4 * k;
    d0[i + 2] += k;
    d1[i] -= 2 * k;
    d1[i + 1] -= 2 * k;
    d2[i] += k;
  }
  const solve = band(n, d0, d1, d2),
    y = Float64Array.from(start || want),
    z0 = new Float64Array(n),
    u0 = new Float64Array(n),
    z1 = new Float64Array(n),
    u1 = new Float64Array(n),
    z2 = new Float64Array(n),
    u2 = new Float64Array(n),
    R = new Float64Array(n),
    om = 1.6;
  for (let i = 0; i < n; i++) {
    z0[i] = cl(y[i], lo[i], hi[i]);
    if (i + 1 < n) z1[i] = cl(y[i + 1] - y[i], -G[i], G[i]);
    if (i + 2 < n) z2[i] = cl(y[i] - 2 * y[i + 1] + y[i + 2], -C[i + 1], S[i + 1]);
  }
  for (let k = 0; k < it; k++) {
    for (let i = 0; i < n; i++) R[i] = P[i] * want[i] + r0 * (z0[i] - u0[i]) + (lo[i] === hi[i] ? 50 * lo[i] : 0);
    for (let i = 0; i + 1 < n; i++) {
      const v = r1 * (z1[i] - u1[i]);
      R[i] -= v;
      R[i + 1] += v;
    }
    for (let i = 0; i + 2 < n; i++) {
      const v = r2 * (z2[i] - u2[i]);
      R[i] += v;
      R[i + 1] -= 2 * v;
      R[i + 2] += v;
    }
    solve(R);
    for (let i = 0; i < n; i++) y[i] = R[i];
    for (let i = 0; i < n; i++) {
      const a = om * y[i] + (1 - om) * z0[i];
      z0[i] = cl(a + u0[i], lo[i], hi[i]);
      u0[i] += a - z0[i];
      if (i + 1 < n) {
        const b = om * (y[i + 1] - y[i]) + (1 - om) * z1[i];
        z1[i] = cl(b + u1[i], -G[i], G[i]);
        u1[i] += b - z1[i];
      }
      if (i + 2 < n) {
        const c = om * (y[i] - 2 * y[i + 1] + y[i + 2]) + (1 - om) * z2[i];
        z2[i] = cl(c + u2[i], -C[i + 1], S[i + 1]);
        u2[i] += c - z2[i];
      }
    }
    if (k % 40 === 39) {
      let m = 0;
      for (let i = 0; i < n; i++) {
        m = Math.max(m, Math.abs(y[i] - z0[i]));
        if (i + 1 < n) m = Math.max(m, 25 * Math.abs(y[i + 1] - y[i] - z1[i]));
        if (i + 2 < n) m = Math.max(m, 60 * Math.abs(y[i] - 2 * y[i + 1] + y[i + 2] - z2[i]));
      }
      if (m < 0.03) break;
    } // settled
  }
  let off = 0,
    grade = 0,
    at = 0;
  for (let i = 0; i < n; i++) {
    const v = Math.max(lo[i] - y[i], y[i] - hi[i]);
    if (v > off) {
      off = v;
      at = i;
    }
    if (i) grade = Math.max(grade, Math.abs(y[i] - y[i - 1]) / h);
  }
  void closed;
  return { y, off, at, grade };
}
/** Quick test without vertical curves: can a line with grade g pass between the bounds? Returns the tightened bounds or null. */
export function reach(lo, hi, h, g) {
  const n = lo.length,
    a = Float64Array.from(lo),
    b = Float64Array.from(hi),
    q = g * h;
  for (let i = 1; i < n; i++) {
    a[i] = Math.max(a[i], a[i - 1] - q);
    b[i] = Math.min(b[i], b[i - 1] + q);
  }
  for (let i = n - 2; i >= 0; i--) {
    a[i] = Math.max(a[i], a[i + 1] - q);
    b[i] = Math.min(b[i], b[i + 1] + q);
  }
  for (let i = 0; i < n; i++) if (a[i] > b[i] + 0.02) return null;
  return { lo: a, hi: b };
}
