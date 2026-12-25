// Traffic of the airport as pure functions of time: every aircraft of a stand repeats one cycle for ever: final approach over the bay, touchdown on the outer runway, rapid exit, crossing of
// the inner runway behind a departure, taxi to the stand, pause, pushback, taxi, line-up, take-off to the east, turn over the sea. Landings and take-offs of one side come every SLOT seconds,
// so all aircraft of a side repeat the same movements in different slots. TIMETABLE says which slots a stand uses; it was searched so that nothing meets (verify/airport-traffic.mjs).
import { TYPES, STANDS, RUNWAYS, TAXI, HOLD, EXITS, rounded } from './airport.js';
export const SLOT = 120;
/** q: north -1, south 1. n: slots of the cycle, t0: clock offset of the side. */
export const SIDES = [
  { q: -1, n: 24, t0: 0 },
  { q: 1, n: 26, t0: 53 },
];
/** stand: [arrival slot, departure slot] */
export const TIMETABLE = {
  '13': [9, 20],
  '14': [23, 13],
  '17': [10, 1],
  '22': [17, 5],
  '27': [1, 19],
  '32': [8, 23],
  '37': [11, 3],
  '38': [12, 7],
  '51': [22, 17],
  '52': [4, 18],
  '53': [7, 0],
  '54': [15, 8],
  '55': [6, 22],
  '56': [0, 12],
  '58': [20, 11],
  '59': [14, 2],
  '61': [3, 15],
  '62': [19, 6],
  '63': [18, 4],
  '64': [21, 14],
  '66': [2, 16],
  '67': [16, 10],
  '801': [25, 14],
  '802': [12, 4],
  '803': [19, 6],
  '804': [1, 19],
  '806': [13, 8],
  '807': [7, 20],
  '808': [4, 17],
  '809': [14, 2],
  '810': [21, 9],
  '812': [8, 0],
  '901': [10, 22],
  '902': [15, 10],
  '904': [3, 23],
  '905': [24, 11],
  '906': [20, 15],
  '907': [16, 5],
  '908': [17, 12],
  '910': [0, 13],
  '911': [11, 24],
  '912': [2, 18],
  'C2': [18, 3],
  'C3': [5, 25],
  'C1': [6, 1],
  'C4': [22, 7],
};
export const TD = -1640,
  TAXI_V = 14,
  LANE_V = 8,
  PUSH_V = 1.7,
  WAIT = 38; // touchdown point; speeds in m/s; seconds between pushback and taxi
const line = (id) => TAXI.find((t) => t.id === id),
  tan3 = Math.tan((3 * Math.PI) / 180),
  hyp = Math.hypot;
export const flying = STANDS.filter((s) => s.fly);
export const sideOf = (s) => (s.id[0] === '8' || s.id[0] === '9' || s.id[0] === 'C' ? 1 : 0);

/** Points every `step` metres with their distance from the start. */
function dense(p, step) {
  const o = [[p[0][0], p[0][1], 0]];
  let acc = 0;
  for (let i = 1; i < p.length; i++) {
    const l = hyp(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]),
      n = Math.max(1, Math.round(l / step));
    for (let k = 1; k <= n; k++)
      o.push([
        p[i - 1][0] + ((p[i][0] - p[i - 1][0]) * k) / n,
        p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * k) / n,
        acc + (l * k) / n,
      ]);
    acc += l;
  }
  return o;
}
/** Heading of the body when the nose wheel follows the points and the main wheels trail behind it. */
function trail(P, base, psi) {
  const o = [psi];
  for (let i = 1; i < P.length; i++) {
    const dx = P[i][0] - P[i - 1][0],
      dy = P[i][1] - P[i - 1][1],
      l = hyp(dx, dy);
    if (l > 1e-6) {
      let d = Math.atan2(dy, dx) - psi;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      psi += Math.sin(d) * (1 - Math.exp(-l / base));
    }
    o.push(psi);
  }
  return o;
}
/** Times along a path: vmax(s) speed limits, curves are slower, `stops` = [[s, wait(t) -> seconds]]. */
function timing(P, vmax, v0, v1, { acc = 0.8, dec = () => 0.8, stops = [], t0 = 0 } = {}) {
  const n = P.length,
    V = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = P[Math.max(0, i - 2)],
      b = P[i],
      c = P[Math.min(n - 1, i + 2)];
    let d = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
    d = i > 1 && i < n - 2 ? Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) : 0;
    const R = d > 0.012 ? hyp(c[0] - a[0], c[1] - a[1]) / 2 / d : 1e9;
    V[i] = Math.min(vmax(P[i][2], P[i]), Math.sqrt(1.3 * R));
  }
  const at = stops.map(([s]) => {
    let k = 0;
    while (k < n - 1 && P[k][2] < s) k++;
    return k;
  });
  at.forEach((k) => {
    V[k] = 0;
  });
  V[0] = Math.min(V[0], v0);
  V[n - 1] = Math.min(V[n - 1], v1);
  for (let i = 1; i < n; i++) V[i] = Math.min(V[i], Math.sqrt(V[i - 1] ** 2 + 2 * acc * (P[i][2] - P[i - 1][2])));
  for (let i = n - 2; i >= 0; i--)
    V[i] = Math.min(V[i], Math.sqrt(V[i + 1] ** 2 + 2 * dec(P[i][2]) * (P[i + 1][2] - P[i][2])));
  const T = [t0],
    X = [];
  for (let i = 1; i < n; i++) {
    const m = (V[i] + V[i - 1]) / 2;
    let t = T[i - 1] + (P[i][2] - P[i - 1][2]) / Math.max(0.35, m);
    T.push(t);
    const k = at.indexOf(i);
    if (k >= 0) {
      const w = stops[k][1](t);
      X.push([i, w]);
    }
  }
  return { T, X, V };
}
/** Rows of a track: t, u, v, y, heading, pitch, roll (radians; heading from +u towards +v). */
const W = 7,
  rows = (L) => Float32Array.from(L.flat());
function assemble(P, psi, tm, extra = () => [0, 0, 0]) {
  const o = [];
  let add = 0;
  for (let i = 0; i < P.length; i++) {
    const [y, p, r] = extra(i, tm.T[i]);
    o.push([tm.T[i] + add, P[i][0], P[i][1], y, psi[i], p, r]);
    const w = tm.X.find((x) => x[0] === i);
    if (w && w[1] > 0) {
      add += w[1];
      o.push([tm.T[i] + add, P[i][0], P[i][1], y, psi[i], p, r]);
    }
  }
  return o;
}

// ------------------------------------------------------------------------------------------------ in the air
const FAR = [
    [15500, 12500],
    [10500, 12500],
  ],
  OUT = [
    [6800, 2700],
    [3600, 2200],
  ]; // length of the final, length of the leg before; distance of the first turn, its radius
function approach(side) {
  const { q } = SIDES[side],
    v = 1300 * q,
    [F, B] = FAR[side],
    R = 2600,
    u0 = TD - F,
    p = rounded(
      [
        [u0, v + B],
        [u0, v],
        [TD, v],
      ],
      R,
    ),
    D = dense(p, 90),
    L = D[D.length - 1][2],
    o = [];
  let t = 0;
  for (let i = D.length - 1; i >= 0; i--) {
    const d = L - D[i][2],
      h = d < 500 ? (tan3 * d * d) / 1000 : tan3 * (d - 250),
      sp = (x) => 70 + Math.min(20, Math.max(0, x - 600) / 500);
    if (i < D.length - 1) t -= (D[i + 1][2] - D[i][2]) / sp(d);
    const a = D[Math.max(0, i - 1)],
      b = D[Math.min(D.length - 1, i + 1)],
      turn = p.length > 3 && D[i][0] < u0 + R && D[i][1] < v + R;
    o.unshift([
      t,
      D[i][0],
      D[i][1],
      Math.min(h, 900),
      Math.atan2(b[1] - a[1], b[0] - a[0]),
      d < 700 ? 0.045 + 0.045 * (1 - d / 700) : 0.045,
      turn ? 0.3 : 0,
    ]);
  }
  for (let i = 1; i < o.length - 1; i++)
    o[i][6] = (o[Math.max(0, i - 4)][6] + o[i][6] + o[Math.min(o.length - 1, i + 4)][6]) / 3;
  return o;
}
function climb(side, ty) {
  const { q } = SIDES[side],
    v = 920 * q,
    [U, R] = OUT[side],
    p = rounded(
      [
        [-1960, v],
        [U + R, v],
        [U + R, v + 17000],
      ],
      R,
    ),
    D = dense(p, 60),
    a = ty.code === 'E' ? 2 : 2.25,
    vr = ty.vr,
    sl = (vr * vr) / (2 * a),
    o = [];
  let t = 0,
    y = 0,
    sp = 0;
  for (let i = 0; i < D.length; i++) {
    const s = D[i][2],
      ds = i ? s - D[i - 1][2] : 0;
    if (s <= sl) t = Math.sqrt((2 * s) / a);
    else {
      sp = Math.min(118, vr + (s - sl) * 0.006);
      t += ds / sp;
    }
    const g = s > sl ? Math.min(0.135, (s - sl) / 4200) * (y > 2000 ? Math.max(0, (2500 - y) / 500) : 1) : 0;
    y += g * ds;
    const b = D[Math.min(D.length - 1, i + 1)],
      c = D[Math.max(0, i - 1)],
      rot = Math.max(0, Math.min(1, (s - sl + 130) / 260)),
      turn = D[i][0] > U && D[i][1] < v + R;
    o.push([
      t,
      D[i][0],
      D[i][1],
      y,
      Math.atan2(b[1] - c[1], b[0] - c[0]),
      rot * (0.17 - Math.min(0.06, Math.max(0, s - sl) / 40000)),
      turn ? 0.36 : 0,
    ]);
  }
  for (let i = o.length - 5; i > 4; i--) o[i][6] = (o[i - 4][6] + o[i][6] + o[i + 4][6]) / 3;
  return o;
}

// ------------------------------------------------------------------------------------------------ on the ground
/** Stand: place where the nose wheel stops, point of the lane beside it, direction of the nose after pushback. */
function berth(s) {
  const t = TYPES[s.type],
    k = t.nose - t.ng,
    N = [s.u - s.d[0] * k, s.v - s.d[1] * k],
    l = line(s.lane).pts,
    vert = l[0][0] === l[1][0];
  return {
    t,
    N,
    P: vert ? [l[0][0], N[1]] : [N[0], l[0][1]],
    out: vert ? [0, -1] : [-1, 0],
    vert,
    R: t.code === 'E' ? 28 : 24,
  };
}
/** Arrival: t = 0 at touchdown. `open` = time (modulo SLOT) from which the inner runway may be crossed, null: do not wait. */
export function arrival(s, open) {
  const side = sideOf(s),
    { q } = SIDES[side],
    b = berth(s),
    x = EXITS.find((e) => e.id === (q < 0 ? 'A7' : 'F7')).pts,
    far = b.vert || s.lane === 'M1' ? null : line('M6').pts[0][0],
    c = 660 * q,
    k = b.R;
  const way = q < 0 ? [[b.P[0], c], b.P] : s.lane === 'M1' ? [[160, c], [160, 200], b.P] : [[far, c], [far, 520], b.P];
  let p = [
    [TD, 1300 * q],
    ...x.slice(1, -1),
    ...rounded(
      [x[x.length - 1], [760, 1110 * q], [760, c], ...way, b.N],
      [39.9, 39.9, ...way.slice(0, -1).map(() => 38), k],
    ),
  ];
  const D = dense(p, 4),
    exit = 1690 + 330,
    len = D[D.length - 1][2],
    iH = D.findIndex((d) => d[0] > 755 && q * d[1] < 920 + HOLD),
    iC = D.findIndex((d) => d[0] > 700 && q * d[1] < c * q + 30),
    sH = D[iH][2],
    sX = D[iC][2];
  let wait = 0;
  const lane =
      way.length > 2
        ? D.findIndex((d) => (far ? Math.abs(d[0] - far) < 3 : Math.abs(d[0] - 160) < 3) && q * d[1] < 600)
        : D.findIndex((d) => Math.abs(d[0] - b.P[0]) < 3 && Math.abs(d[1]) < 600 && d[0] < 700),
    sL = lane < 0 ? len : D[lane][2];
  const tm = timing(
    D,
    (z) => (z < 1700 ? 70 : z < exit ? 24 : z > len - 40 ? 3.2 : z > sL ? LANE_V : z > sH && z < sX ? 10 : TAXI_V),
    70,
    0,
    {
      dec: (z) => (z < exit ? 1.6 : 0.8),
      stops: [[sH, (t) => (wait = open === null ? 0 : (((open - t) % SLOT) + SLOT) % SLOT)]],
    },
  );
  const psi = trail(D, TYPES[s.type].ng, 0),
    g = assemble(D, psi, tm, (i, t) => [0, Math.max(0, 0.09 * (1 - t / 5)), 0]),
    air = approach(side);
  air.pop();
  return { rows: rows([...air, ...g]), hold: tm.T[iH], wait, touch: air.length };
}
/** Departure: t = 0 when the take-off run starts. */
export function departure(s) {
  const side = sideOf(s),
    { q } = SIDES[side],
    b = berth(s),
    back = b.R + b.t.ng + 8,
    S0 = [b.P[0] - b.out[0] * back, b.P[1] - b.out[1] * back],
    e = 740 * q,
    dir0 = Math.atan2(b.out[1], b.out[0]);
  const F = dense(rounded([S0, b.P, b.N], b.R), 2),
    h = trail(F, b.t.ng, dir0);
  let end = Math.atan2(s.d[1], s.d[0]);
  end = h[h.length - 1] + Math.atan2(Math.sin(end - h[h.length - 1]), Math.cos(end - h[h.length - 1]));
  h.forEach((_, i) => {
    const w = i / (h.length - 1);
    h[i] += (end - h[h.length - 1]) * w ** 6 * (i < h.length - 1 ? 1 : 0);
  });
  h[h.length - 1] = end;
  const L = F[F.length - 1][2],
    back2 = F.map((f, i) => [f[0], f[1], L - f[2], h[i]]).reverse(),
    tp = timing(back2, () => PUSH_V, 0.3, 0.3, { acc: 0.15, dec: () => 0.15 }),
    push = assemble(
      back2,
      back2.map((x) => x[3]),
      tp,
    ),
    tE = push[push.length - 1][0] + WAIT;
  const via =
      q < 0
        ? [[S0[0], e]]
        : s.lane === 'M1'
          ? [
              [-1480, 200],
              [-1480, e],
            ]
          : [
              [-980, 520],
              [-980, e],
            ],
    D = dense(rounded([S0, ...via, [-2025, e], [-2025, 920 * q], [-1960, 920 * q]], 39.9), 4),
    iH = D.findIndex((d) => d[0] < -2015 && q * d[1] > 920 - HOLD),
    sl = via.length > 1 ? 40 : 0;
  const lim = (z, d) => (Math.abs(d[1]) < 600 && !(Math.abs(d[0] + 1480) < 45) ? LANE_V : d[0] < -2000 ? 9 : TAXI_V),
    tm = timing(D, lim, 0, 0, { t0: tE, stops: [[D[iH][2], () => 14]] }),
    psi = trail(D, b.t.ng, push[push.length - 1][4]),
    go = assemble(D, psi, tm),
    t1 = go[go.length - 1][0] + 9;
  void sl;
  for (const r of [...push, ...go]) r[0] -= t1;
  const air = climb(side, b.t);
  return { rows: rows([...push, ...go, ...air]), pushed: push[push.length - 1][0], ground: push.length + go.length };
}
export const span = (r) => [r[0], r[r.length - W]];
/** Reads a track at time t into o = { u, v, y, psi, pitch, roll, w: speed }. */
export function sample(r, t, o) {
  let a = 0,
    b = r.length / W - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (r[m * W] <= t) a = m;
    else b = m;
  }
  const i = a * W,
    j = b * W,
    d = r[j] - r[i],
    k = d > 1e-6 ? Math.max(0, Math.min(1, (t - r[i]) / d)) : 0;
  let h = r[j + 4] - r[i + 4];
  if (h > Math.PI) h -= 2 * Math.PI;
  else if (h < -Math.PI) h += 2 * Math.PI;
  o.u = r[i + 1] + (r[j + 1] - r[i + 1]) * k;
  o.v = r[i + 2] + (r[j + 2] - r[i + 2]) * k;
  o.y = r[i + 3] + (r[j + 3] - r[i + 3]) * k;
  o.psi = r[i + 4] + h * k;
  o.pitch = r[i + 5] + (r[j + 5] - r[i + 5]) * k;
  o.roll = r[i + 6] + (r[j + 6] - r[i + 6]) * k;
  o.w = d > 1e-6 ? hyp(r[j + 1] - r[i + 1], r[j + 2] - r[i + 2]) / d : 0;
  return o;
}
/** Crossing: the tail of a departure is past the crossing and high enough 52 s after the start of its run. */
export const OPEN = 52;
/** Offset of the landings to the take-offs of a side, so that an aircraft that has landed waits about ten seconds before it may cross. */
export const LAND = SIDES.map((_, i) => {
  const s = flying.find((f) => sideOf(f) === i),
    h = arrival(s, null).hold;
  return (((OPEN - 10 - h) % SLOT) + SLOT) % SLOT;
});
/** All flights: { stand, side, prop, type, A, D (tracks), ta, td (clock times of touchdown and start of the run), T cycle }. */
export function flights(table = TIMETABLE) {
  return flying
    .filter((s) => table[s.id])
    .map((s) => {
      const side = sideOf(s),
        S = SIDES[side],
        [a, d] = table[s.id];
      return {
        stand: s,
        side,
        prop: s.prop,
        type: s.type,
        A: arrival(s, OPEN - LAND[side]).rows,
        D: departure(s).rows,
        ta: S.t0 + a * SLOT + LAND[side],
        td: S.t0 + d * SLOT,
        T: S.n * SLOT,
      };
    });
}
const mod = (x, m) => ((x % m) + m) % m;
/** Where a flight is at clock time t: fills o and returns 1 landing side, 2 at the stand, 3 departing, 0 away. */
export function locate(f, t, o) {
  const [a0, a1] = (f.spanA ||= span(f.A)),
    [d0, d1] = (f.spanD ||= span(f.D)),
    x = mod(t - f.ta - a0, f.T) + a0;
  if (x <= a1) {
    sample(f.A, x, o);
    return 1;
  }
  const y = mod(t - f.td - d0, f.T) + d0;
  if (y <= d1) {
    sample(f.D, y, o);
    return 3;
  }
  const stay = mod(f.td + d0 - (f.ta + a1), f.T);
  if (mod(t - f.ta - a1, f.T) < stay) {
    sample(f.D, d0, o);
    o.w = 0;
    return 2;
  }
  return 0;
}
/** Origin of the aircraft (between the main wheels) from a track point (nose wheel). */
export const origin = (f, o) => {
  const g = TYPES[f.type].ng;
  return [o.u - Math.cos(o.psi) * g, o.v - Math.sin(o.psi) * g];
};
void RUNWAYS;
