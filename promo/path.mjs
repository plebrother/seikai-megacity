// The camera path of the promo film: ONE continuous curve from the first to the last frame.
// A state is a point that is looked at (x, y, z), the distance D to it, yaw, pitch and fov. Pieces of the path:
//   rail    camera points near the ground with speeds (walking, gliding over roofs)
//   hop     from one place to the next: straight back out of the street, over the city (van Wijk's zoom-and-pan curve), and in along the axis of the next street
//   drift   slow movement while a place is shown
// All channels are sampled at 240 Hz and smoothed with a Gaussian of local width, so that speed and acceleration never jump.
export const RAD = Math.PI / 180;
const { min, max, abs, log, exp, hypot, sin, cos, sqrt, atan2 } = Math;
const cl = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v),
  mix = (a, b, t) => a + (b - a) * t,
  sm = (t) => {
    t = cl(t);
    return t * t * t * (t * (t * 6 - 15) + 10);
  };
export const HZ = 240,
  KEYS = ['x', 'y', 'z', 'l', 'yaw', 'pitch', 'fov'];
/** State of a camera that looks at (x, y, z) from D metres. */
export const at = (x, y, z, D, yaw, pitch, fov = 50) => ({ x, y, z, l: log(D), yaw, pitch, fov });
/** State of a camera that stands at (x, y, z). */
export const eye = (x, y, z, yaw, pitch, fov = 62, D = 12) => {
  const a = yaw * RAD,
    p = pitch * RAD;
  return at(x + sin(a) * cos(p) * D, y + sin(p) * D, z - cos(a) * cos(p) * D, D, yaw, pitch, fov);
};
/** Camera position of a state. */
export const camera = (s) => {
  const D = exp(s.l),
    a = s.yaw * RAD,
    p = s.pitch * RAD;
  return {
    x: s.x - sin(a) * cos(p) * D,
    y: s.y - sin(p) * D,
    z: s.z + cos(a) * cos(p) * D,
    yaw: s.yaw,
    pitch: s.pitch,
    fov: s.fov,
  };
};

/** Monotone cubic through (t[i], v[i]). */
export function pchip(t, v) {
  const n = t.length,
    h = [],
    d = [],
    m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) {
    h[i] = max(1e-9, t[i + 1] - t[i]);
    d[i] = (v[i + 1] - v[i]) / h[i];
  }
  for (let i = 1; i < n - 1; i++)
    if (d[i - 1] * d[i] > 0) {
      const a = 2 * h[i] + h[i - 1],
        b = h[i] + 2 * h[i - 1];
      m[i] = (a + b) / (a / d[i - 1] + b / d[i]);
    }
  m[0] = n > 1 ? d[0] : 0;
  m[n - 1] = n > 1 ? d[n - 2] : 0;
  return (x) => {
    if (n === 1 || x <= t[0]) return v[0];
    if (x >= t[n - 1]) return v[n - 1];
    let a = 0,
      b = n - 1;
    while (b - a > 1) {
      const c = (a + b) >> 1;
      if (t[c] <= x) a = c;
      else b = c;
    }
    const s = (x - t[a]) / h[a],
      s2 = s * s,
      s3 = s2 * s;
    return (
      (2 * s3 - 3 * s2 + 1) * v[a] +
      (s3 - 2 * s2 + s) * h[a] * m[a] +
      (3 * s2 - 2 * s3) * v[a + 1] +
      (s3 - s2) * h[a] * m[a + 1]
    );
  };
}

/** Speed curve of a hop: soft start and end, steady in between. a: share of the time for speeding up, b: for slowing down; f0, f1: speed at the ends as a share of the full speed. */
const glide = (a, b, f0 = 0, f1 = 0) => {
  const N = 400,
    q = new Float64Array(N + 1);
  for (let i = 1; i <= N; i++) {
    const t = (i - 0.5) / N;
    q[i] = q[i - 1] + mix(f0, 1, sm(t / a)) * mix(f1, 1, sm((1 - t) / b));
  }
  const f = (t) => {
    const x = cl(t) * N,
      i = min(N - 1, x | 0);
    return mix(q[i], q[i + 1], x - i) / q[N];
  };
  f.mean = q[N] / N;
  return f;
};

/** Flight from a to b. o: rho (how high it goes), near (from here on the camera moves along its axis), air (pitch in the middle), ref, refA, refB (distance where the air pitch is reached: small = steeply up out of the street), up / down (shares of the time for speeding up and slowing down);
 *  v0, v1: speed (m/s) of the camera when it leaves a and when it reaches b (T, the seconds of the flight, comes from Film.hop); ma, mb: movement of the start and of the goal, [x, y, z] at t = 0..1 relative to a and b; fwd: climbs out of the street forwards (2 = goes on in the direction of a) instead of back along the axis */
export function hop(a, b, o = {}) {
  const rho = o.rho ?? 1.3,
    Da0 = exp(a.l),
    Db0 = exp(b.l),
    Da = max(Da0, o.nearA ?? o.near ?? 150),
    Db = max(Db0, o.nearB ?? o.near ?? 150),
    k = 1.6,
    w0 = Da * k,
    w1 = Db * k,
    dx = b.x - a.x,
    dz = b.z - a.z,
    u1 = max(1, hypot(dx, dz)),
    air = o.air ?? -38;
  const S1 = log(Da / Da0) / rho,
    S3 = log(Db / Db0) / rho,
    r2 = rho * rho,
    b0 = (w1 * w1 - w0 * w0 + r2 * r2 * u1 * u1) / (2 * w0 * r2 * u1),
    b1 = (w1 * w1 - w0 * w0 - r2 * r2 * u1 * u1) / (2 * w1 * r2 * u1),
    r0 = log(-b0 + sqrt(b0 * b0 + 1)),
    r1 = log(-b1 + sqrt(b1 * b1 + 1)),
    S2 = (r1 - r0) / rho,
    S = S1 + S2 + S3,
    fwd = o.fwd ?? 0,
    CAP = o.cap ?? 150;
  let E = glide(o.up ?? 0.35, o.down ?? 0.45);
  if (o.v0 || o.v1)
    for (let i = 0; i < 8; i++)
      E = glide(
        o.up ?? 0.35,
        o.down ?? 0.45,
        o.v0 ? min(0.9, (o.v0 * E.mean * o.T) / (abs(fwd - 1) * rho * Da0 * S)) : 0,
        o.v1 ? min(0.9, (o.v1 * E.mean * o.T) / (rho * Db0 * S)) : 0,
      );
  const hx = sin(a.yaw * RAD),
    hz = -cos(a.yaw * RAD);
  const top = u1 > 2 ? w0 * Math.cosh(r0) : max(w0, w1),
    refA = max(o.refA ?? o.ref ?? 400, Da0 * 2),
    refB = max(o.refB ?? o.ref ?? 400, Db0 * 2),
    wt = (D, D0, ref) => 1 - sm(log(max(1, D / D0)) / log(ref / D0));
  const f = (t) => {
    const s = E(t) * S;
    let D, u, q;
    if (s < S1) {
      D = Da0 * exp(rho * s);
      u = 0;
      q = 0;
    } else if (s > S1 + S2) {
      D = Db0 * exp(rho * (S - s));
      u = 1;
      q = 1;
    } else {
      const v = s - S1;
      D = (w0 * Math.cosh(r0)) / Math.cosh(rho * v + r0) / k;
      u = cl(((w0 / r2) * (Math.cosh(r0) * Math.tanh(rho * v + r0) - Math.sinh(r0))) / u1);
      q = v / S2;
    }
    const e = sm(q),
      ey = sm(cl(o.turn ? (q - o.turn[0]) / (o.turn[1] - o.turn[0]) : q)),
      pa = (a.pitch - air) * wt(D, Da0, refA) * (1 - e),
      pb = (b.pitch - air) * wt(D, Db0, refB) * e;
    const on = fwd ? fwd * CAP * (1 - exp((Da0 - D) / CAP)) * (1 - e) * (s > S1 + S2 ? 0 : 1) : 0;
    const p = o.ma?.(t),
      r = o.mb?.(t),
      X = (p?.[0] ?? 0) * (1 - e) + (r?.[0] ?? 0) * e,
      Y = (p?.[1] ?? 0) * (1 - e) + (r?.[1] ?? 0) * e,
      Z = (p?.[2] ?? 0) * (1 - e) + (r?.[2] ?? 0) * e;
    return {
      x: a.x + dx * u + hx * on + X,
      y: mix(a.y, b.y, e) + Y,
      z: a.z + dz * u + hz * on + Z,
      l: log(D),
      yaw: mix(a.yaw, b.yaw, ey),
      pitch: air + pa + pb,
      fov: mix(a.fov, b.fov, e),
    };
  };
  f.end = b;
  f.S = S;
  f.top = top / k;
  return f;
}
/** From a to b, all channels at an even pace (or eased). */
export function drift(a, b, o = {}) {
  const f = (t) => {
    const e = o.ease ? sm(t) : t,
      s = {};
    for (const k of KEYS) s[k] = mix(a[k], b[k], e);
    return s;
  };
  f.end = b;
  return f;
}

/** Camera points [x, y, z, speed, yaw | null, pitch, fov?]: null looks along the way. D: distance of the point that is handed on to the next piece. */
export function rail(P, o = {}) {
  const D =
      typeof o.D === 'object'
        ? (q) => exp(mix(log(o.D[0]), log(o.D[1]), sm((q - (o.from ?? 0)) / (1 - (o.from ?? 0)))))
        : () => o.D ?? 10,
    L = o.look ?? 8,
    n = P.length,
    g = [0];
  for (let i = 1; i < n; i++)
    g[i] = g[i - 1] + hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]);
  const cr = (c) => {
    const v = P.map((p) => p[c]),
      m = v.map((_, i) =>
        i === 0
          ? (v[1] - v[0]) / (g[1] - g[0])
          : i === n - 1
            ? (v[n - 1] - v[n - 2]) / (g[n - 1] - g[n - 2])
            : (((v[i] - v[i - 1]) / (g[i] - g[i - 1])) * (g[i + 1] - g[i]) +
                ((v[i + 1] - v[i]) / (g[i + 1] - g[i])) * (g[i] - g[i - 1])) /
              (g[i + 1] - g[i - 1]),
      );
    return (s) => {
      if (s <= 0) return v[0];
      if (s >= g[n - 1]) return v[n - 1];
      let i = 0;
      while (g[i + 1] < s) i++;
      const h = g[i + 1] - g[i],
        t = (s - g[i]) / h,
        t2 = t * t,
        t3 = t2 * t;
      return (
        (2 * t3 - 3 * t2 + 1) * v[i] +
        (t3 - 2 * t2 + t) * h * m[i] +
        (3 * t2 - 2 * t3) * v[i + 1] +
        (t3 - t2) * h * m[i + 1]
      );
    };
  };
  const X = cr(0),
    Y = pchip(
      g,
      P.map((p) => p[1]),
    ),
    Z = cr(2),
    end = g[n - 1],
    V = pchip(
      g,
      P.map((p) => p[3]),
    ),
    ya = [];
  for (let i = 0; i < n; i++) {
    let y = P[i][4];
    if (y == null) {
      const s = min(end - 0.5, g[i]),
        q = min(end, s + L);
      y = atan2(X(q) - X(s), -(Z(q) - Z(s))) / RAD;
    }
    if (i) y += 360 * Math.round((ya[i - 1] - y) / 360);
    ya[i] = y;
  }
  const W = pchip(g, ya),
    Q = pchip(
      g,
      P.map((p) => p[5] ?? 0),
    ),
    F = pchip(
      g,
      P.map((p) => p[6] ?? o.fov ?? 62),
    ),
    M = 4000,
    tt = new Float64Array(M + 1);
  for (let i = 1; i <= M; i++) tt[i] = tt[i - 1] + end / M / max(0.15, V(((i - 0.5) / M) * end));
  const T = tt[M];
  const f = (t) => {
    const q = cl(t) * T;
    let a = 0,
      b = M;
    while (b - a > 1) {
      const c = (a + b) >> 1;
      if (tt[c] <= q) a = c;
      else b = c;
    }
    const s = ((a + (q - tt[a]) / (tt[a + 1] - tt[a])) / M) * end;
    return eye(X(s), Y(s), Z(s), W(s), Q(s), F(s), D(cl(t)));
  };
  f.end = f(1);
  f.T = T;
  f.len = end;
  f.when = (i) => {
    let a = 0;
    while (a < M && (a / M) * end < g[i]) a++;
    return tt[a];
  };
  return f;
}

/** Run through a street. L: points [x, y, z] on the road. o: h height, a, b: from and to (metres along L), v: speed or [[metres, speed]...], side: metres to the right (number or [[metres, right]...]),
 *  up: extra height [[metres, m]...], turn: degrees off the way [[metres, degrees]...], pitch (number or list), fov, D, look: how far ahead the camera looks. */
export function street(L, o = {}) {
  const g = [0];
  for (let i = 1; i < L.length; i++) g[i] = g[i - 1] + hypot(L[i][0] - L[i - 1][0], L[i][2] - L[i - 1][2]);
  const X = pchip(
      g,
      L.map((p) => p[0]),
    ),
    Y = pchip(
      g,
      L.map((p) => p[1]),
    ),
    Z = pchip(
      g,
      L.map((p) => p[2]),
    ),
    end = g[g.length - 1],
    a = o.a ?? 0,
    b = min(end, o.b ?? end),
    n = max(3, Math.round((b - a) / 9)) + 1;
  const val = (v, d) =>
      v == null
        ? () => d
        : typeof v === 'number'
          ? () => v
          : pchip(
              v.map((q) => a + q[0]),
              v.map((q) => q[1]),
            ),
    V = val(o.v, 15),
    S = val(o.side, 0),
    U = val(o.up, 0),
    W = val(o.turn, 0),
    Q = val(o.pitch, 0),
    F = val(o.fov, 64),
    ahead = o.look ?? 16,
    soft = (f, s) => {
      let v = 0,
        w = 0;
      for (let d = -9; d <= 9; d += 3) {
        const k = exp((-d * d) / 50);
        v += k * f(cl(s + d, 0, end));
        w += k;
      }
      return v / w;
    };
  const dir = (s) => {
      const u = max(0, min(end - 1, s)),
        w = min(end, u + ahead);
      return [soft(X, w) - soft(X, u), soft(Z, w) - soft(Z, u)];
    },
    P = [];
  for (let i = 0; i < n; i++) {
    const s = a + ((b - a) * i) / (n - 1),
      [dx, dz] = dir(s),
      l = hypot(dx, dz) || 1,
      r = S(s);
    P.push([
      soft(X, s) - (dz / l) * r,
      soft(Y, s) + (o.h ?? 2.8) + U(s),
      soft(Z, s) + (dx / l) * r,
      V(s),
      atan2(dx, -dz) / RAD + W(s),
      Q(s),
      F(s),
    ]);
  }
  const f = rail(P, { D: o.D ?? 12 });
  f.start = f(0);
  f.v0 = V(a);
  f.v1 = V(b);
  return f;
}

/** Collects the pieces. add(name, seconds, piece, { soft }): soft = width of the smoothing in seconds. */
export class Film {
  constructor(first) {
    this.s = first;
    this.t = 0;
    this.parts = [];
    this.mark = {};
    this.hours = [];
    this.events = [];
    this.rates = [];
  }
  add(name, T, f, o = {}) {
    this.mark[name] = this.t;
    this.parts.push({ name, t: this.t, T, f, soft: o.soft ?? 0.35 });
    this.t += T;
    this.s = f.end;
    return this;
  }
  hop(name, T, b, o = {}) {
    return this.add(name, T, hop(this.s, b, { ...o, T }), o);
  }
  drift(name, T, d, o = {}) {
    const a = this.s,
      b = { ...a };
    for (const k in d)
      if (k === 'D') b.l = log(d.D);
      else if (k === 'zoom') b.l = a.l + log(d.zoom);
      else if (k === 'go') {
        const y = a.yaw * RAD;
        b.x += sin(y) * d.go;
        b.z -= cos(y) * d.go;
      } else if (k === 'side') {
        const y = a.yaw * RAD;
        b.x += cos(y) * d.side;
        b.z += sin(y) * d.side;
      } else b[k] = a[k] + d[k];
    return this.add(name, T, drift(a, b, o), o);
  }
  hour(name, dt, h) {
    this.hours.push([this.mark[name] + dt, h]);
    return this;
  }
  /** The program's clock shows T (seconds) dt after the beginning of a piece and runs with this pace (1 = as in life) there. Between two such points it changes smoothly. */
  time(name, dt, T, pace = 1) {
    this.rates.push([this.mark[name] + dt, T, pace]);
    this.rates.sort((p, q) => p[0] - q[0]);
    return this;
  }
  clock(t) {
    const R = this.rates,
      n = R.length;
    if (!n) return t;
    if (t <= R[0][0]) return R[0][1] + (t - R[0][0]) * R[0][2];
    if (t >= R[n - 1][0]) return R[n - 1][1] + (t - R[n - 1][0]) * R[n - 1][2];
    let i = 0;
    while (R[i + 1][0] < t) i++;
    const [t0, a, u] = R[i],
      [t1, b, v] = R[i + 1],
      h = t1 - t0,
      x = (t - t0) / h,
      x2 = x * x,
      x3 = x2 * x;
    return (2 * x3 - 3 * x2 + 1) * a + (x3 - 2 * x2 + x) * h * u + (3 * x2 - 2 * x3) * b + (x3 - x2) * h * v;
  }
  on(name, dt, what, ...arg) {
    this.events.push({ t: this.mark[name] + dt, what, arg });
    return this;
  }
  /** Frames: { n, fps, x, y, z, yaw, pitch, fov, hour, D } as typed arrays. */
  bake(fps = 60) {
    const N = Math.ceil(this.t * HZ),
      raw = KEYS.map(() => new Float64Array(N + 1)),
      wid = new Float64Array(N + 1);
    let p = 0;
    for (let i = 0; i <= N; i++) {
      const t = min(this.t, i / HZ);
      while (p < this.parts.length - 1 && t >= this.parts[p].t + this.parts[p].T) p++;
      const q = this.parts[p],
        s = q.f(cl((t - q.t) / q.T));
      KEYS.forEach((k, j) => {
        raw[j][i] = s[k];
      });
      wid[i] = q.soft;
    }
    let wide = wid;
    for (let pass = 0; pass < 3; pass++) {
      const w = Math.round(0.24 * HZ),
        o = new Float64Array(N + 1);
      let sum = 0,
        c = 0;
      for (let i = 0; i <= N + w; i++) {
        if (i <= N) {
          sum += wide[i];
          c++;
        }
        if (i - 2 * w - 1 >= 0) {
          sum -= wide[i - 2 * w - 1];
          c--;
        }
        if (i - w >= 0 && i - w <= N) o[i - w] = sum / c;
      }
      wide = o;
    } // three times: a kink in the width would be a jump in the speed of the camera
    const n = Math.floor(this.t * fps),
      out = { n, fps };
    for (const k of ['x', 'y', 'z', 'yaw', 'pitch', 'fov', 'hour', 'D', 'clock']) out[k] = new Float64Array(n);
    const H = pchip(
      this.hours.map((q) => q[0]),
      this.hours.map((q) => q[1]),
    );
    for (let i = 0; i < n; i++) {
      const c = (i / fps) * HZ,
        sg = wide[min(N, Math.round(c))] * HZ,
        r = Math.ceil(3 * sg),
        s = {};
      let sw = 0;
      const acc = new Array(KEYS.length).fill(0);
      for (let j = Math.floor(c) - r; j <= c + r; j++) {
        const w = exp(-((j - c) ** 2) / (2 * sg * sg)),
          q = j < 0 ? 0 : j > N ? N : j;
        sw += w;
        for (let k = 0; k < acc.length; k++) acc[k] += w * raw[k][q];
      }
      KEYS.forEach((k, j) => {
        s[k] = acc[j] / sw;
      });
      const q = camera(s);
      out.x[i] = q.x;
      out.y[i] = q.y;
      out.z[i] = q.z;
      out.yaw[i] = q.yaw;
      out.pitch[i] = q.pitch;
      out.fov[i] = q.fov;
      out.D[i] = exp(s.l);
      out.hour[i] = H(i / fps);
      out.clock[i] = this.clock(i / fps);
    }
    return out;
  }
}
