// 霁海都 SEIKAI master plan: expressway routes. Metres (x east, z SOUTH, y up). Import from plan/masterplan.js, which collects all parts.
// A route is a chain of intersection points [x km, z km, curve radius m]: straights joined by arcs with easing curves. `pts` is the true centre line,
// a point about every 50 m, so that everybody (trunk roads below, signs, minimap) works with the alignment that is built.
/** Straights and arcs through intersection points [[x, z, R]...] (metres), a point every `step` metres, bends eased in over about `ease` metres.
 *  R shrinks where two bends would not fit between their points. A closed line repeats its first point. */
export function alignment(pi, closed = false, step = 12.5, ease = 60) {
  const n = pi.length,
    at = (i) => pi[((i % n) + n) % n],
    T = [],
    U = (a, b) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, l];
    };
  for (let i = 0; i < n; i++) {
    if (!closed && (!i || i === n - 1)) {
      T.push(null);
      continue;
    }
    const u = U(at(i - 1), at(i)),
      v = U(at(i), at(i + 1)),
      a = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
    T.push({ u, v, a, t: Math.abs(Math.tan(a / 2)) * (at(i)[2] || 300) });
  }
  for (let i = 0; i < n - (closed ? 0 : 1); i++) {
    const p = T[i],
      q = T[(i + 1) % n],
      l = U(at(i), at(i + 1))[2] - 2,
      s = (p ? p.t : 0) + (q ? q.t : 0);
    if (s > l) {
      if (p) p.t *= l / s;
      if (q) q.t *= l / s;
    }
  }
  const raw = [],
    put = (x, z) => {
      const q = raw[raw.length - 1];
      if (!q || Math.hypot(q[0] - x, q[1] - z) > 1e-6) raw.push([x, z]);
    };
  for (let i = 0; i < n; i++) {
    const c = T[i],
      p = at(i);
    if (!c || Math.abs(c.a) < 1e-5) {
      put(p[0], p[1]);
      continue;
    }
    const R = c.t / Math.abs(Math.tan(c.a / 2)),
      sg = Math.sign(c.a),
      x0 = p[0] - c.u[0] * c.t,
      z0 = p[1] - c.u[1] * c.t,
      cx = x0 - c.u[1] * R * sg,
      cz = z0 + c.u[0] * R * sg,
      m = Math.max(1, Math.ceil((R * Math.abs(c.a)) / 4)),
      h = Math.atan2(z0 - cz, x0 - cx);
    for (let k = 0; k <= m; k++) put(cx + Math.cos(h + (c.a * k) / m) * R, cz + Math.sin(h + (c.a * k) / m) * R);
  }
  if (closed) raw.push(raw[0].slice());
  // even spacing of about 4 m, then the running mean over `ease` metres turns the jumps of curvature into clothoids
  const even = (p, d) => {
    let L = 0;
    const S = [0];
    for (let i = 1; i < p.length; i++) S.push((L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])));
    const m = Math.max(1, Math.round(L / d)),
      o = [];
    let k = 1;
    for (let i = 0; i <= m; i++) {
      const s = (L * i) / m;
      while (k < p.length - 1 && S[k] < s) k++;
      const t = (s - S[k - 1]) / (S[k] - S[k - 1] || 1);
      o.push([p[k - 1][0] + (p[k][0] - p[k - 1][0]) * t, p[k - 1][1] + (p[k][1] - p[k - 1][1]) * t]);
    }
    return o;
  };
  const f = even(raw, 4),
    m = f.length - (closed ? 1 : 0),
    w = Math.round(ease / 8),
    o = [];
  for (let i = 0; i < m; i++) {
    const h = closed ? w : Math.min(w, i, m - 1 - i);
    let x = 0,
      z = 0;
    for (let k = -h; k <= h; k++) {
      const q = f[(((i + k) % m) + m) % m];
      x += q[0];
      z += q[1];
    }
    o.push([x / (2 * h + 1), z / (2 * h + 1)]);
  }
  if (closed) o.push(o[0].slice());
  return even(o, step);
}
// v design speed km/h, g largest grade, lanes per direction, ends: what happens at the first and last point: 'edge' of the map, 'tee' [route it ends on], 'land'.
// tunnel: stretches [[x, z], [x, z]] km under ground. up: rank at crossings, the route with the higher number passes above.
const X = (id, zh, lanes, v, up, ends, pi, o = {}) => ({
  id,
  zh,
  lanes,
  v,
  up,
  ends,
  closed: false,
  elevated: true,
  g: v > 70 ? 0.04 : 0.05,
  ...o,
  pi: pi.map((p) => [p[0] * 1000, p[1] * 1000, p[2] || 400]),
  get pts() {
    const p = alignment(this.pi, this.closed, 50);
    Object.defineProperty(this, 'pts', { value: p, enumerable: true });
    return p;
  },
});
export const EXPRESSWAYS = [
  // inner ring: outer moat of the castle, Kasumijo, tower park, west bank of the Sumikawa
  X(
    'C1',
    '都心环状线',
    2,
    60,
    1,
    [],
    [
      [-4.62, 2.2, 220],
      [-3.3, 2.12, 600],
      [-1.9, 2.28, 500],
      [-0.75, 2.95, 320],
      [0.36, 3.05, 190],
      [0.42, 4.6, 700],
      [0.28, 5.7, 600],
      [0.42, 6.85, 180],
      [-0.9, 6.93, 500],
      [-3.1, 6.8, 300],
      [-4.15, 6.3, 260],
      [-4.8, 5.45, 280],
      [-4.66, 4.1, 700],
    ],
    { closed: true },
  ),
  X(
    'C2',
    '中央环状线',
    3,
    60,
    3,
    ['tee', 'tee'],
    [
      [-12.35, 9.25, 300],
      [-12.45, 7.6, 500],
      [-12.12, 5.2, 700],
      [-12.1, 2.6, 900],
      [-12.72, -0.2, 800],
      [-12.2, -3.6, 700],
      [-10.3, -7.2, 600],
      [-7.9, -9.25, 600],
      [-2.4, -9.0, 900],
      [3.6, -7.55, 900],
      [8.3, -5.75, 700],
      [11.7, -1.9, 600],
      [12.05, 1.8, 900],
      [11.5, 6.2, 900],
      [11.72, 9.6, 800],
      [11.05, 12.4, 600],
      [11.1, 14.64, 300],
    ],
    {
      tunnelWest: true,
      tunnel: [
        [
          [-12.5, -1.5],
          [-9.7, -7.7],
        ],
      ],
    },
  ),
  X(
    'C3',
    '外郭环状线',
    3,
    80,
    2,
    ['tee', 'tee'],
    [
      [-19.05, 8.42, 400],
      [-19.5, 5.6, 1200],
      [-19.6, 3.0, 1400],
      [-19.36, 1.1, 1500],
      [-19.8, -1.9, 1300],
      [-17.1, -5.1, 1100],
      [-16.4, -8.4, 1200],
      [-13.3, -11.45, 1100],
      [-9.2, -12.75, 1500],
      [0.8, -12.8, 2500],
      [8.2, -11.75, 2000],
      [15.4, -9.8, 1500],
      [19.7, -4.9, 1200],
      [20.9, 1.0, 1800],
      [20.45, 9.0, 1500],
      [18.9, 14.4, 1200],
      [17.95, 17.96, 600],
    ],
    {
      g: 0.05,
      elevated: false,
      tunnel: [
        [
          [-19.13, 7.75],
          [-19.76, 3.72],
        ],
      ],
    },
  ),
  X(
    'B',
    '湾岸线',
    3,
    80,
    0,
    ['edge', 'edge'],
    [
      [-24.3, 6.62, 800],
      [-21.4, 7.5, 1500],
      [-19.0, 8.42, 1500],
      [-16.3, 9.62, 900],
      [-13.75, 10.07, 620],
      [-11.2, 8.45, 700],
      [-8.7, 8.18, 1200],
      [-4.15, 9.25, 2500],
      [1.2, 10.7, 3000],
      [5.0, 11.5, 2000],
      [8.6, 13.0, 1800],
      [12.7, 15.75, 2500],
      [16.2, 17.4, 2500],
      [20.4, 18.72, 3000],
      [24.3, 19.72, 800],
    ],
  ),
  X(
    'R1',
    '南名高速',
    2,
    80,
    2,
    ['tee', 'edge'],
    [
      [-4.76, 4.95, 300],
      [-7.0, 5.3, 600],
      [-9.3, 5.72, 700],
      [-12.1, 4.95, 800],
      [-14.2, 3.7, 900],
      [-16.3, 2.35, 900],
      [-18.0, 1.7, 1200],
      [-20.6, 1.5, 1500],
      [-24.3, 0.95, 800],
    ],
    {
      g: 0.05,
      tunnel: [
        [
          [-20.6, 1.5],
          [-23.6, 1.05],
        ],
      ],
      elevated: false,
    },
  ),
  X(
    'R2',
    '中央高速',
    2,
    80,
    2,
    ['tee', 'edge'],
    [
      [-4.62, 2.72, 300],
      [-6.4, 2.3, 500],
      [-8.5, 0.75, 500],
      [-10.6, 0.22, 700],
      [-12.7, 0.2, 900],
      [-14.9, -0.26, 1200],
      [-19.7, -0.95, 1200],
      [-21.7, -2.8, 1200],
      [-24.3, -6.3, 800],
    ],
    { g: 0.05, elevated: false },
  ),
  X(
    'R3',
    '关越高速',
    2,
    80,
    2,
    ['tee', 'edge'],
    [
      [-3.55, 2.15, 300],
      [-3.72, 0.7, 400],
      [-5.05, -1.9, 600],
      [-6.3, -4.7, 700],
      [-8.05, -7.3, 600],
      [-8.15, -10.6, 900],
      [-8.95, -13.0, 800],
      [-13.3, -14.7, 1500],
      [-17.0, -18.4, 2000],
      [-20.3, -24.3, 800],
    ],
    {
      g: 0.05,
      tunnel: [
        [
          [-13.55, -14.85],
          [-19.35, -22.7],
        ],
      ],
      elevated: false,
    },
  ),
  X(
    'R4',
    '东北高速',
    3,
    80,
    2,
    ['tee', 'edge'],
    [
      [-1.62, 2.3, 300],
      [-1.5, 1.32, 295],
      [0.5, 1.02, 400],
      [2.05, -0.35, 500],
      [2.42, -3.6, 700],
      [3.75, -6.2, 600],
      [3.6, -9.2, 900],
      [3.45, -12.3, 1500],
      [3.7, -18.0, 2500],
      [4.7, -24.3, 800],
    ],
    { g: 0.05, elevated: false },
  ),
  X(
    'R5',
    '常东高速',
    2,
    80,
    2,
    ['tee', 'edge'],
    [
      [0.4, 4.05, 300],
      [2.5, 3.95, 400],
      [4.3, 2.42, 400],
      [8.2, 2.28, 900],
      [12.0, 1.35, 900],
      [14.6, 0.05, 800],
      [17.0, -1.55, 900],
      [19.2, -1.75, 1200],
      [24.3, -5.0, 800],
    ],
    { g: 0.05, elevated: false },
  ),
  X(
    'R6',
    '东关高速',
    3,
    80,
    2,
    ['tee', 'edge'],
    [
      [0.3, 5.78, 300],
      [2.1, 5.93, 600],
      [5.2, 6.12, 900],
      [8.6, 6.85, 900],
      [11.6, 7.45, 1200],
      [14.2, 8.15, 900],
      [16.6, 9.75, 800],
      [20.2, 10.45, 1200],
      [24.3, 12.3, 800],
    ],
    { g: 0.05, elevated: false },
  ),
  X(
    'A1',
    '机场线',
    2,
    60,
    1,
    ['tee', 'land'],
    [
      [8.2, 12.8, 300],
      [8.46, 14.2, 500],
      [8.7, 15.5, 600],
      [8.36, 17.0, 420],
      [7.4, 17.8, 420],
      [6.58, 17.95, 210],
      [6.45, 17.3, 100],
    ],
  ),
  X(
    'N1',
    '虹岛线',
    2,
    60,
    1,
    ['tee', 'land'],
    [
      [-6.47, 8.72, 300],
      [-6.2517, 9.2898, 900],
      [-5.7083, 11.1102, 700],
      [-5.4, 11.72, 400],
      [-5.34, 11.95, 300],
    ],
  ),
];
/** Short connections between two routes without a number and a sign of their own. Not in EXPRESSWAYS, because signs and shields count that table. */
export const EXPRESSWAY_LINKS = [
  X(
    'L1',
    '汐见线',
    2,
    60,
    1,
    ['tee', 'tee'],
    [
      [-1.62, 6.9, 300],
      [-1.62, 8.0, 400],
      [-1.98, 9.0, 500],
      [-2.1, 9.82, 300],
    ],
  ),
];
