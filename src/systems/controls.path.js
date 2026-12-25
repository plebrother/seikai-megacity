// Camera paths: smooth tracks made of dense samples, flight arcs and the clearance envelope that lifts a path over whatever is below it.
const { min, max, abs, hypot, sqrt, sin, cos, exp, log, PI, floor, atan2 } = Math,
  DEG = 180 / PI;
export const smooth = (t) => {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
export const smoother = (t) => {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** b moved by whole turns so that it is the closest one to a (degrees). */
export const nearTurn = (a, b) => b - Math.round((b - a) / 360) * 360;
/** Direction to a point as [yaw, pitch] in degrees. */
export const aim = (x, y, z) => [atan2(x, -z) * DEG, atan2(y, hypot(x, z)) * DEG];

/** Camera track: samples of (x, y, z, yaw, pitch, fov) at equal times, evaluated as a uniform cubic B-spline that starts and ends exactly on the first and
 *  last sample. Position, direction and their speeds are continuous by construction. */
export class Track {
  constructor(d, T) {
    this.d = d;
    this.n = d.length / 6;
    this.T = T;
  }
  at(t, o = {}) {
    const n = this.n,
      u = max(0, min(1, t / this.T)) * (n - 1),
      i = min(n - 2, floor(u)),
      f = u - i,
      g = 1 - f,
      D = this.d,
      w0 = (g * g * g) / 6,
      w1 = (3 * f * f * f - 6 * f * f + 4) / 6,
      w3 = (f * f * f) / 6,
      w2 = 1 - w0 - w1 - w3,
      v = (k) => {
        const a = D[i * 6 + k],
          b = D[i * 6 + 6 + k];
        return (
          w0 * (i ? D[i * 6 - 6 + k] : 2 * a - b) + w1 * a + w2 * b + w3 * (i < n - 2 ? D[i * 6 + 12 + k] : 2 * b - a)
        );
      };
    o.x = v(0);
    o.y = v(1);
    o.z = v(2);
    o.yaw = v(3);
    o.pitch = v(4);
    o.fov = v(5);
    return o;
  }
}
/** Gaussian blur of a list that keeps its end points (the list is mirrored through them). */
export function blur(a, sigma) {
  const r = Math.ceil(sigma * 2.6),
    n = a.length;
  if (r < 1 || n < 3) return a;
  const w = [],
    o = new Float64Array(n);
  let s = 0;
  for (let k = -r; k <= r; k++) {
    const v = exp((-k * k) / (2 * sigma * sigma));
    w.push(v);
    s += v;
  }
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let k = -r; k <= r; k++) {
      const j = i + k;
      v += w[k + r] * (j < 0 ? 2 * a[0] - a[min(n - 1, -j)] : j >= n ? 2 * a[n - 1] - a[max(0, 2 * n - 2 - j)] : a[j]);
    }
    o[i] = v / s;
  }
  return o;
}
/** Smooth curve that is at least d[i] everywhere (d >= 0, r = half width of a bump in samples). hold = true keeps both ends at zero. */
export function envelope(d, r, hold = false) {
  const n = d.length,
    o = new Float64Array(n),
    k = new Float64Array(r + 1);
  for (let i = 0; i <= r; i++) k[i] = i < r * 0.25 ? 1 : (1 + cos((PI * (i - r * 0.25)) / (r * 0.75))) / 2;
  for (let j = 0; j < n; j++)
    if (d[j] > 0) for (let i = max(0, j - r); i <= min(n - 1, j + r); i++) o[i] = max(o[i], d[j] * k[abs(i - j)]);
  const q = blur(o, r * 0.09);
  if (hold) for (let i = 0; i < n; i++) q[i] *= smoother(min(i, n - 1 - i) / max(1, min(r * 0.7, n / 4)));
  return q;
}

/** Flight from pose a to pose b { x, y, z, yaw, pitch, fov }: rises, crosses and comes down on the path that shows the ground moving at an even pace
 *  (van Wijk and Nuij, "Smooth and efficient zooming and panning"), lifted over terrain, buildings and landmarks. Out of a street and into a street it
 *  goes straight up and down between the houses. The whole way is then run through at a speed that grows with the height, so nothing ever jerks. */
export function arc(world, a, b, seconds) {
  const D = hypot(b.x - a.x, b.z - a.z),
    K = 2.1,
    R = 1.25,
    N = 160,
    pts = [],
    floor0 = (p) => world.floor(p.x, p.z),
    shaft = (p) => {
      const t = world.top(p.x, p.z, 26);
      return D > 30 && t > p.y - 4 ? { x: p.x, y: t + 14, z: p.z } : null;
    },
    up = shaft(a),
    down = shaft(b),
    A = up || a,
    B = down || b,
    g0 = floor0(a),
    g1 = floor0(b);
  const h0 = max(4, A.y - g0),
    h1 = max(4, B.y - g1),
    w0 = h0 * K,
    w1 = h1 * K,
    R2 = R * R;
  let S, fu, fw;
  if (D < 0.05 * min(w0, w1) + 0.5) {
    const k = log(w1 / w0);
    S = max(abs(k) / R, hypot(D, B.y - A.y) / max(w0, w1), 1e-6);
    fu = (s) => s / S;
    fw = (s) => h0 * exp((k * s) / S);
  } else {
    const q = R2 * R2 * D * D,
      b0 = (w1 * w1 - w0 * w0 + q) / (2 * w0 * R2 * D),
      b1 = (w1 * w1 - w0 * w0 - q) / (2 * w1 * R2 * D),
      r0 = -Math.asinh(b0),
      r1 = -Math.asinh(b1),
      c0 = Math.cosh(r0),
      s0 = Math.sinh(r0);
    S = (r1 - r0) / R;
    fu = (s) => (w0 / R2 / D) * (c0 * Math.tanh(R * s + r0) - s0);
    fw = (s) => (h0 * c0) / Math.cosh(R * s + r0);
  }
  const X = new Float64Array(N + 1),
    Y = new Float64Array(N + 1),
    Z = new Float64Array(N + 1),
    d = new Float64Array(N + 1),
    e0 = A.y - g0 - h0,
    e1 = B.y - g1 - h1;
  let top = 0;
  for (let i = 0; i <= N; i++) {
    const s = (i / N) * S,
      u = i === N ? 1 : fu(s),
      h = i === N ? h1 : fw(s);
    X[i] = a.x + (b.x - a.x) * u;
    Z[i] = a.z + (b.z - a.z) * u;
    Y[i] = g0 + (g1 - g0) * u + h + e0 + (e1 - e0) * u;
    top = max(top, h);
  }
  clearance(world, X, Y, Z, d, { m: 12, r: 8, g: 2 });
  const L = envelope(d, 26, true),
    climb = (p, q, last) => {
      for (let i = 0; i < 24; i++) {
        const t = (last ? i + 1 : i) / 24;
        pts.push([p.x, p.y + (q.y - p.y) * t, p.z]);
      }
    };
  if (up) climb(a, up, false);
  for (let i = 0; i <= N; i++) pts.push([X[i], Y[i] + L[i], Z[i]]);
  if (down) climb(down, b, true);
  const C = [0];
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1],
      q = pts[i],
      h = max(5, (p[1] + q[1]) / 2 - world.floor((p[0] + q[0]) / 2, (p[2] + q[2]) / 2));
    C.push(C[i - 1] + hypot((R * hypot(q[0] - p[0], q[2] - p[2])) / K, (q[1] - p[1]) / R) / h);
  }
  const sum = C[C.length - 1] || 1e-6,
    yaw = nearTurn(a.yaw, b.yaw),
    turn = hypot(yaw - a.yaw, b.pitch - a.pitch),
    T = seconds > 0 ? seconds : max(0.5, min(10, 0.55 + sum + turn / 160)),
    n = max(24, Math.ceil(T * 24)),
    Q = [0, 1, 2].map(() => new Float64Array(n + 1)),
    P = new Float64Array((n + 1) * 6),
    dip = 34 * smooth((top / max(h0, h1) - 1) / 5);
  let k = 1;
  for (let i = 0; i <= n; i++) {
    const c = smoother(i / n) * sum;
    while (k < pts.length - 1 && C[k] < c) k++;
    const t = max(0, min(1, (c - C[k - 1]) / (C[k] - C[k - 1] || 1)));
    for (let j = 0; j < 3; j++) Q[j][i] = pts[k - 1][j] + (pts[k][j] - pts[k - 1][j]) * t;
  }
  const V = Q.map((q) => blur(q, min(3, n / 16)));
  for (let i = 0; i <= n; i++) {
    const e = smoother(i / n),
      o = i * 6;
    P[o] = V[0][i];
    P[o + 1] = V[1][i];
    P[o + 2] = V[2][i];
    P[o + 3] = a.yaw + (yaw - a.yaw) * e;
    P[o + 4] = max(-88, a.pitch + (b.pitch - a.pitch) * e - dip * sin(PI * e) ** 2);
    P[o + 5] = a.fov + (b.fov - a.fov) * e;
  }
  return new Track(P, T);
}
/** Writes into d how much every sample must rise: m metres above roofs within r metres, g metres above the ground. Near both ends the demands fade away. */
export function clearance(world, X, Y, Z, d, { m = 10, r = 6, g = 3 } = {}, ends = true) {
  const n = X.length;
  for (let i = 0; i < n; i++) {
    const k = ends ? smooth(min(i, n - 1 - i) / (n * 0.12)) : 1,
      q = k * r,
      t = world.top(X[i], Z[i], q),
      f = world.floor(X[i], Z[i]);
    d[i] = max(0, f + g * max(0.5, k) - Y[i], t > -1e8 && t > Y[i] - m ? t + m * k - Y[i] : 0);
  }
  return d;
}
