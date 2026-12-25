// 海虹大桥 Kaikou Bridge: double-deck suspension bridge, spans 402 + 900 + 402 m between two anchorages.
// Local frame: z = s along the axis of bridgeDeck(), x across, y shifted so that heights below are heights above the sea.
// Load path: decks -> cross frames every 7.5 m -> two stiffening trusses -> hangers every 15 m -> cables -> towers and anchorages.
// The road surface itself belongs to the road layers; nothing here is above it inside |x| < 13.9 and the plate stays 0.45 m below.
import { M } from '../../core/matids.js';
import { signedArea } from '../../core/geo.js';
import { planter } from '../../core/plantkit.js';
import { MAIN_BRIDGE as B, bridgeDeck } from '../../plan/masterplan.js';

const WHITE = 0xf5f4ef,
  SOFT = 0xe6ecf1,
  STEEL = 0xd0dbe5,
  SHADE = 0xb9c8d6,
  CONC = 0xe2e6e8,
  CONC2 = 0xcfd7dd,
  CONC3 = 0xb4c0ca,
  RAIL = 0xf0f3f5;
const T = B.tower,
  END = B.half,
  AN = 850,
  XC = 14.9,
  TOP = 124.5,
  MID = B.yMid + 4.2,
  YA = 38.6; // AN front of the anchorage, XC cable and truss plane
const D = (s) => bridgeDeck(s).y;
const K = (TOP - MID) / (T * T),
  LS = AN + 2 - T; // the side spans get the curvature of the main span: equal horizontal pull on the tower
const cable = (s) => {
  const a = Math.abs(s);
  if (a <= T) return MID + K * a * a;
  const t = (a - T) / LS;
  return TOP + (YA - TOP) * t - K * LS * LS * t * (1 - t);
};
const HUE = [0xef6a5c, 0xf79a4c, 0xf5d24e, 0x6fce80, 0x52b8ec, 0x6f86ee, 0xb27ce6];
const hue = (t) => {
  const q = Math.max(0, Math.min(0.9999, t)) * (HUE.length - 1),
    i = q | 0,
    f = q - i,
    m = (sh) => Math.round(((HUE[i] >> sh) & 255) * (1 - f) + ((HUE[i + 1] >> sh) & 255) * f);
  return (m(16) << 16) | (m(8) << 8) | m(0);
};
export const range = (a, b, st) => {
  const n = Math.max(1, Math.round((b - a) / st));
  return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
};
export const lerp = (a, b, t) => a + (b - a) * t;

/** Box section swept along the deck: x0..x1 across, a..b relative to the road surface. faces as in box(). */
function run(mb, S, x0, x1, a, b, faces = 'xXyY', f = D) {
  const n = S.length - 1;
  for (let i = 0; i < n; i++) {
    const p = S[i],
      q = S[i + 1],
      P = f(p),
      Q = f(q);
    if (faces.includes('Y')) mb.quad([x0, Q + b, q], [x1, Q + b, q], [x1, P + b, p], [x0, P + b, p]);
    if (faces.includes('y')) mb.quad([x0, P + a, p], [x1, P + a, p], [x1, Q + a, q], [x0, Q + a, q]);
    if (faces.includes('X')) mb.quad([x1, Q + a, q], [x1, P + a, p], [x1, P + b, p], [x1, Q + b, q]);
    if (faces.includes('x')) mb.quad([x0, P + a, p], [x0, Q + a, q], [x0, Q + b, q], [x0, P + b, p]);
    if (i === 0 && faces.includes('z')) mb.quad([x1, P + a, p], [x0, P + a, p], [x0, P + b, p], [x1, P + b, p]);
    if (i === n - 1 && faces.includes('Z')) mb.quad([x0, Q + a, q], [x1, Q + a, q], [x1, Q + b, q], [x0, Q + b, q]);
  }
}
/** Walls between two rings of [x,z] points at heights y0 and y1 (same count). */
export function loft(mb, A, y0, Z, y1, cap = false) {
  const n = A.length,
    pos = signedArea(A) > 0;
  let u = 0;
  for (let k = 0; k < n; k++) {
    const i = pos ? (k + 1) % n : k,
      j = pos ? k : (k + 1) % n,
      l = Math.hypot(A[i][0] - A[j][0], A[i][1] - A[j][1]);
    mb.quad(
      [A[i][0], y0, A[i][1]],
      [A[j][0], y0, A[j][1]],
      [Z[j][0], y1, Z[j][1]],
      [Z[i][0], y1, Z[i][1]],
      [
        [u, y0],
        [u + l, y0],
        [u + l, y1],
        [u, y1],
      ],
    );
    u += l;
  }
  if (cap) mb.poly(Z, y1);
}
export const rect = (cx, cz, hx, hz, c = 0) =>
  c
    ? [
        [cx - hx + c, cz - hz],
        [cx + hx - c, cz - hz],
        [cx + hx, cz - hz + c],
        [cx + hx, cz + hz - c],
        [cx + hx - c, cz + hz],
        [cx - hx + c, cz + hz],
        [cx - hx, cz + hz - c],
        [cx - hx, cz - hz + c],
      ]
    : [
        [cx - hx, cz - hz],
        [cx + hx, cz - hz],
        [cx + hx, cz + hz],
        [cx - hx, cz + hz],
      ];
export function round(cx, cz, hx, hz, r, n = 5) {
  const o = [];
  [
    [1, 1, 0],
    [-1, 1, 1],
    [-1, -1, 2],
    [1, -1, 3],
  ].forEach(([sx, sz, q]) => {
    for (let i = 0; i <= n; i++) {
      const a = ((q + i / n) * Math.PI) / 2;
      o.push([cx + sx * (hx - r) + Math.cos(a) * r, cz + sz * (hz - r) + Math.sin(a) * r]);
    }
  });
  return o;
}
// Stroke font for the few names the three infrastructure landmarks carry: polylines on a 10 x 10 grid, y up.
const WATER = '1,9 2.3,8|.4,6.4 1.7,5.4|.5,.5 2.4,4',
  EARTH = '.4,6.4 3.6,6.4|2,9.4 2,1.5|.2,1 3.9,2',
  ALTAR = '1.6,9.8 2.4,8.8|.5,7.6 3.6,7.6 .4,3.6|2.1,5.6 2.1,.2|2.6,4.8 3.6,3.8';
const GLYPH = {
  海:
    WATER +
    '|4.2,10 3.2,7.6|4,8.6 9.4,8.6|4.5,6.8 3.8,1.6 9,1.6|4.5,6.8 8.8,6.8 8.4,.5 7.2,.4|2.9,4.2 9.9,4.2|6.2,6.3 6.7,5.2|6,3.6 6.5,2.6',
  虹: '.8,7.6 4.4,7.6 4.4,4.6 .8,4.6 .8,7.6|2.6,9.8 2.6,1.1|.5,.9 4.4,1.5|3.7,2.9 4.7,.8|5.6,8.6 9.6,8.6|7.6,8.6 7.6,1.2|5.2,1.2 10,1.2',
  大: '.6,6.6 9.4,6.6|5,9.8 4.8,5.6 3.2,2.4 .6,.4|5.1,6.2 6.8,2.6 9.6,.4',
  桥: '.4,7.2 4,7.2|2.2,10 2.2,.2|2.1,6.8 .3,3.2|2.4,5.6 3.7,4|9,9.7 5,8.7|4.4,6.8 9.9,6.8|7.1,9.1 6.4,6 4.2,3.8|7.4,6.6 9.9,4|6,4.2 5.9,2 5,.2|8.2,4.4 8.2,.2',
  澄:
    WATER +
    '|4.2,9.4 6.4,9.4 3.6,5.8|9.4,9.6 7.4,8|7,9.4 9.9,5.8|5,6.2 8.4,6.2|5,4.8 8.4,4.8 8.4,3 5,3 5,4.8|5.4,2.4 6,1.2|8,2.4 7.4,1.2|4,.5 9.6,.5',
  川: '1.6,9.4 1.5,4 .6,.6|5,9 5,1.4|8.6,9.6 8.6,.2',
  坝: EARTH + '|5,3 5,9.4 9.2,9.4 9.2,3|7.1,7.6 7,4 4.4,.3|7.3,2.6 9.6,.3',
  泊: WATER + '|6.8,10 6,8.2|4.4,.7 4.4,8 9.2,8 9.2,.7 4.4,.7|4.4,4.4 9.2,4.4',
  岛: '5,10 4.2,8.8|2,4.8 2,8.6 7.8,8.6 7.6,6.2|4.4,7.4 5.2,6.4|2,4.8 9,4.8 8.6,.6 7.2,.5|1.4,3 1.4,1 6.4,1 6.4,3|3.9,3.9 3.9,1',
  灯: '.6,7 1.1,5|4,7.4 3.2,5.4|2.3,9.8 2.2,5 .4,.4|2.4,4 3.9,1.6|4.6,8.4 9.8,8.4|7.4,8.4 7.4,.6 6,1',
  塔:
    EARTH +
    '|4,8.8 9.8,8.8|5.6,9.8 5.6,7.8|8.2,9.8 8.2,7.8|6.9,7.6 4,4.6|6.9,7.6 9.9,4.6|5.6,4.6 8.2,4.6|5,3.2 8.8,3.2 8.8,.4 5,.4 5,3.2',
  神: ALTAR + '|4.8,2.8 4.8,8 9.4,8 9.4,2.8 4.8,2.8|4.8,5.4 9.4,5.4|7.1,10 7.1,.2',
  社: ALTAR + '|5.2,6.4 9.4,6.4|7.3,9.6 7.3,.8|4.6,.8 9.9,.8',
};
/** Raised lettering centred at (x,y,z) facing yaw; vertical = one character below the other. */
export function text(mb, str, x, y, z, size, yaw, hex, vertical = false, mat = M.EMISSIVE) {
  mb.push().translate(x, y, z).rotateY(yaw).use(hex, mat);
  const n = str.length,
    w = size * 0.05,
    t = size * 0.06 + 0.03,
    k = size / 10;
  [...str].forEach((ch, i) => {
    const o = (i - (n - 1) / 2) * size * 1.18,
      ox = (vertical ? 0 : o) - size / 2,
      oy = (vertical ? -o : 0) - size / 2;
    for (const line of GLYPH[ch].split('|')) {
      const P = line.split(' ').map((p) => p.split(',').map(Number));
      for (let j = 1; j < P.length; j++) {
        const a = P[j - 1],
          b = P[j],
          l = Math.hypot(b[0] - a[0], b[1] - a[1]),
          dx = ((b[0] - a[0]) / l) * w,
          dy = ((b[1] - a[1]) / l) * w,
          A = [ox + a[0] * k - dx, oy + a[1] * k - dy],
          B = [ox + b[0] * k + dx, oy + b[1] * k + dy],
          q = [
            [A[0] + dy, A[1] - dx],
            [B[0] + dy, B[1] - dx],
            [B[0] - dy, B[1] + dx],
            [A[0] - dy, A[1] + dx],
          ];
        mb.quad(...q.map((p) => [p[0], p[1], t]));
        for (let e = 0; e < 4; e++) {
          const c = q[e],
            d = q[(e + 1) % 4];
          mb.quad([d[0], d[1], t], [c[0], c[1], t], [c[0], c[1], 0], [d[0], d[1], 0]);
        }
      }
    }
  });
  mb.pop();
}
/** Straight rectangular bar without end caps, w horizontal, h vertical. */
export function bar(mb, a, b, w, h = w) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
    d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L, (b[2] - a[2]) / L],
    q = Math.hypot(d[0], d[2]),
    r = q < 1e-4 ? [1, 0] : [-d[2] / q, d[0] / q],
    u = q < 1e-4 ? [0, 0, d[1]] : [-r[1] * d[1], q, r[0] * d[1]];
  const P = (p, i, j) => [
      p[0] + (r[0] * i * w) / 2 + (u[0] * j * h) / 2,
      p[1] + (u[1] * j * h) / 2,
      p[2] + (r[1] * i * w) / 2 + (u[2] * j * h) / 2,
    ],
    C = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
  for (let k = 0; k < 4; k++) {
    const [i, j] = C[k],
      [m, n] = C[(k + 1) % 4];
    mb.quad(P(a, m, n), P(a, i, j), P(b, i, j), P(b, m, n));
  }
}
/** Clipped hedge along x or z between two points, standing on y. */
export function hedge(mb, x0, z0, x1, z1, y, h = 1, w = 0.7) {
  mb.use(0x64ab5c, M.LEAVES).box(
    Math.min(x0, x1) - w / 2,
    y,
    Math.min(z0, z1) - w / 2,
    Math.max(x0, x1) + w / 2,
    y + h,
    Math.max(z0, z1) + w / 2,
  );
}
// Trees and shrubs are the shared props on lod 0 (placed through the current transform) and plain crowns of the same size on lod 1.
const TREE = {
  sakura: ['tree_sakura', 7, 0.62, 0.62, 0.55, 0xfadbe5],
  round: ['tree_round_s', 5.2, 0.33, 0.64, 0.95, 0x6fb45c],
  pine: ['tree_pine', 9, 0.32, 0.68, 0.62, 0x4b9364],
  zelkova: ['tree_zelkova', 12.4, 0.42, 0.62, 0.72, 0x64b055],
};
function put(out, mb, id, x, y, z, yaw, k, seed) {
  const m = mb.m;
  out.inst(
    id,
    m[0] * x + m[1] * y + m[2] * z + m[3],
    m[4] * x + m[5] * y + m[6] * z + m[7],
    m[8] * x + m[9] * y + m[10] * z + m[11],
    yaw + Math.atan2(m[2], m[0]),
    k,
    seed,
  );
}
export function tree(out, mb, x, y, z, h, kind, rng, lod = 0) {
  const [id, H, r, cy, sy, hex] = TREE[kind],
    yaw = rng.f(0, 6.28),
    seed = rng.i(0, 999);
  if (!lod) return put(out, mb, id, x, y, z, yaw, h / H, seed);
  mb.use(hex, M.LEAVES)
    .sphere(x, y + h * cy, z, h * r, 6, 4, { sy })
    .use(0x8f6a4a, M.WOOD)
    .cbox(x, y, z, h * 0.05, h * 0.5, h * 0.05, 'xXzZ');
}
export const bush = (out, mb, x, y, z, r, rng) =>
  put(out, mb, rng.next() < 0.3 ? 'bush_b' : 'bush_a', x, y - 0.03, z, rng.f(0, 6.28), r * 1.2, rng.i(0, 999));
/** Railing along straight pieces between [x,y,z] points: posts, hand rail, lower rails (parts of h; thinner ones shimmer). */
export function railing(mb, P, step = 2.4, h = 1.1, hex = RAIL, rails = [0.62, 0.3]) {
  mb.use(hex, M.PLAIN);
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1],
      b = P[i],
      l = Math.hypot(b[0] - a[0], b[2] - a[2]),
      n = Math.max(1, Math.round(l / step)),
      up = (p, d) => [p[0], p[1] + d, p[2]];
    for (let k = i === 1 ? 0 : 1; k <= n; k++) {
      const t = k / n,
        x = lerp(a[0], b[0], t),
        y = lerp(a[1], b[1], t),
        z = lerp(a[2], b[2], t);
      mb.cbox(x, y, z, 0.09, h - 0.05, 0.09, 'xXzZ');
    }
    bar(mb, up(a, h), up(b, h), 0.13, 0.1);
    for (const k of rails) bar(mb, up(a, h * k), up(b, h * k), 0.07, 0.07);
  }
}
export const lampPost = (mb, x, y, z, h = 4.2) => {
  mb.use(0xf0f2f2, M.PLAIN).cyl(x, y, z, 0.09, h, 6, { r1: 0.06, cap: false }).cbox(x, y, z, 0.34, 0.3, 0.34);
  mb.use(0xfff1cf, M.EMISSIVE, 20).cyl(x, y + h, z, 0.2, 0.42, 8, { r1: 0.26, capBottom: true });
  mb.use(0x6f8296, M.PLAIN).cyl(x, y + h + 0.42, z, 0.34, 0.16, 8, { r1: 0.05, capBottom: true });
};

// ------------------------------------------------------------------------------------------------- tower
const Y0 = 9.2,
  YT = 121,
  legX = (y) => lerp(19.9, 14.9, (y - 8) / 118),
  legW = (y) => lerp(2.9, 1.7, (y - 8) / 118),
  legD = (y) => lerp(4.3, 2.7, (y - 8) / 118);
const TIERS = [
  [Y0, 50, 0],
  [50, 87, 0.22],
  [87, YT, 0.44],
]; // each tier steps in by the third number
/** Leg section at height y: chamfered rectangle with a groove on both broad faces (it holds the light strip). */
function legRing(sx, y, ins, grow = 0) {
  const cx = sx * legX(y),
    w = legW(y) - ins + grow,
    d = legD(y) - ins * 1.4 + grow,
    c = 0.5,
    g = w * 0.3,
    q = grow ? 0 : 0.42;
  const h = [
    [-w, -d + c],
    [-w + c, -d],
    [-g, -d],
    [-g, -d + q],
    [g, -d + q],
    [g, -d],
    [w - c, -d],
    [w, -d + c],
  ];
  if (!q) h.splice(2, 4);
  return [...h, ...h.map(([a, b]) => [-a, -b])].map(([a, b]) => [cx + a, b]);
}
/** Portal: a beam between the legs with an elliptic soffit, springing at ys, crown yc, top yt, half thickness hz. */
function portal(mb, ys, yc, yt, hz, rise, lod, arcs) {
  const n = lod ? 3 : 14,
    X = legX(ys) - legW(ys) + 0.5,
    P = [];
  for (let i = -n; i <= n; i++) {
    const a = ((i / n) * Math.PI) / 2;
    P.push([Math.sin(a), Math.cos(a)]);
  }
  const lo = (p, o = 0) => [p[0] * (X + o), ys + (yc - ys + o) * p[1]],
    hi = (p) => [p[0] * X, yt + rise * p[1]];
  mb.use(WHITE, M.PLAIN);
  for (let i = 1; i < P.length; i++) {
    const a = lo(P[i - 1]),
      b = lo(P[i]),
      c = hi(P[i]),
      d = hi(P[i - 1]);
    mb.quad([a[0], a[1], hz], [b[0], b[1], hz], [c[0], c[1], hz], [d[0], d[1], hz])
      .quad([b[0], b[1], -hz], [a[0], a[1], -hz], [d[0], d[1], -hz], [c[0], c[1], -hz])
      .quad([a[0], a[1], -hz], [b[0], b[1], -hz], [b[0], b[1], hz], [a[0], a[1], hz])
      .quad([d[0], d[1], hz], [c[0], c[1], hz], [c[0], c[1], -hz], [d[0], d[1], -hz]);
  }
  mb.use(0xe9effb, M.EMISSIVE, 0);
  for (let i = 2; i < P.length - 1; i++) {
    const a = lo(P[i - 1], -0.1),
      b = lo(P[i], -0.1),
      w = hz * 0.42;
    mb.quad([a[0], a[1], -w], [b[0], b[1], -w], [b[0], b[1], w], [a[0], a[1], w]);
  }
  const q = lod ? 0.2 : 0.14;
  (arcs || []).forEach(([o0, o1, hex]) => {
    mb.use(hex, M.EMISSIVE, 0);
    for (const s of [1, -1])
      for (let i = 1; i < P.length; i++) {
        let a = lo(P[i - 1], o0),
          b = lo(P[i], o0),
          c = lo(P[i], o1),
          d = lo(P[i - 1], o1);
        const ym = (a[1] + b[1]) / 2;
        if (Math.max(Math.abs(c[0]), Math.abs(d[0])) > legX(ym) - legW(ym) + 0.7) continue;
        const z = s * (hz + q);
        if (s < 0) [a, b, c, d] = [b, a, d, c];
        mb.quad([a[0], a[1], z], [b[0], b[1], z], [c[0], c[1], z], [d[0], d[1], z]);
        if (lod) continue;
        const w = s * (hz - 0.05),
          e = (p, r) =>
            s > 0
              ? mb.quad([p[0], p[1], w], [r[0], r[1], w], [r[0], r[1], z], [p[0], p[1], z])
              : mb.quad([p[0], p[1], w], [r[0], r[1], w], [r[0], r[1], z], [p[0], p[1], z]);
        e(a, b);
        e(c, d);
      }
  });
}
function tower(mb, lod) {
  const yd = D(T);
  // pier in the sea: caisson, plinth, one pedestal per leg
  mb.use(CONC3, M.CONCRETE);
  const n = lod ? 2 : 6,
    o0 = round(0, 0, 34, 19, 12, n),
    o1 = round(0, 0, 31.5, 16.5, 10.5, n);
  loft(mb, o0, -34, o0, 1.4);
  mb.use(CONC2, M.CONCRETE);
  loft(mb, o0, 1.4, round(0, 0, 33.4, 18.4, 11.4, n), 3.4, true);
  mb.use(CONC, M.CONCRETE);
  loft(mb, o1, 3.4, o1, 5.2, true);
  for (const sx of [-1, 1]) {
    const cx = sx * legX(8);
    mb.use(CONC, M.CONCRETE);
    loft(mb, rect(cx, 0, 5.6, 7.4, 1.2), 5.2, rect(cx, 0, 4.0, 5.6, 0.9), 9.6, true);
    for (const [a, b, ins] of TIERS) {
      mb.use(WHITE, M.PLAIN);
      const g = lod ? 1e-3 : 0,
        A = legRing(sx, a, ins, g),
        Z = legRing(sx, b, ins, g);
      loft(mb, A, a, Z, b, true); // any growth leaves out the groove
      if (!lod) {
        // splice bands of the steel boxes and the light strip in the groove
        mb.use(SOFT, M.PLAIN);
        for (let y = a + 9; y < b - 4; y += 9)
          loft(mb, legRing(sx, y, ins, 0.03), y, legRing(sx, y + 0.35, ins, 0.03), y + 0.35, false);
        mb.use(0xf4f7ff, M.EMISSIVE, 0);
        for (const s of [1, -1]) {
          const y0 = Math.max(a + 1.6, 12),
            y1 = b - 1.6,
            z = (y) => s * (legD(y) - ins * 1.4 - 0.42 + 0.06),
            w = 0.46,
            x0 = sx * legX(y0),
            x1 = sx * legX(y1);
          const q = [
            [x0 - w, y0, z(y0)],
            [x0 + w, y0, z(y0)],
            [x1 + w, y1, z(y1)],
            [x1 - w, y1, z(y1)],
          ];
          if (s > 0) mb.quad(...q);
          else mb.quad(q[1], q[0], q[3], q[2]);
        }
      } else {
        mb.use(0xf4f7ff, M.EMISSIVE, 0);
        for (const s of [1, -1]) {
          const y0 = Math.max(a + 2, 12),
            y1 = b - 2,
            z = (y) => s * (legD(y) - ins * 1.4 + 0.12),
            w = 0.8,
            x0 = sx * legX(y0),
            x1 = sx * legX(y1);
          const q = [
            [x0 - w, y0, z(y0)],
            [x0 + w, y0, z(y0)],
            [x1 + w, y1, z(y1)],
            [x1 - w, y1, z(y1)],
          ];
          if (s > 0) mb.quad(...q);
          else mb.quad(q[1], q[0], q[3], q[2]);
        }
      }
    }
    // light strips on the outer faces and the lantern of the saddle house: seen from the city, which looks at the bridge from the side
    const pr = lod ? 0.14 : 0.08;
    mb.use(0xf4f7ff, M.EMISSIVE, 0);
    for (const [a, b, ins] of TIERS) {
      const y0 = Math.max(a + 2, 12),
        y1 = b - 2,
        x = (y) => sx * (legX(y) + legW(y) - ins + pr),
        w = lod ? 0.7 : 0.42,
        q = [
          [x(y0), y0, w],
          [x(y0), y0, -w],
          [x(y1), y1, -w],
          [x(y1), y1, w],
        ];
      mb.quad(...(sx > 0 ? q : [q[1], q[0], q[3], q[2]]));
    }
    const lan = (y) => rect(sx * XC, 0, 2.5 - (y - 120.6) / 23 + 0.07, 5 - (y - 120.6) / 11.5 + 0.07, lod ? 0 : 0.6);
    mb.use(0xffe3b0, M.EMISSIVE, 30);
    loft(mb, lan(122.6), 122.6, lan(124.4), 124.4);
    if (!lod)
      for (const y of [50, 87]) {
        mb.use(SOFT, M.PLAIN);
        const i = y === 50 ? 0 : 0.22;
        loft(mb, legRing(sx, y - 0.9, i, 0.12), y - 0.9, legRing(sx, y - 0.3, i, 0.5), y - 0.3);
        loft(mb, legRing(sx, y - 0.3, i, 0.5), y - 0.3, legRing(sx, y + 0.5, i, 0.5), y + 0.5, true);
      }
    // saddle house: the cable runs over the leg inside it
    mb.use(WHITE, M.PLAIN);
    loft(mb, rect(sx * XC, 0, 2.5, 5.0, 0.6), YT - 0.4, rect(sx * XC, 0, 2.3, 4.6, 0.6), 125.2, true);
    mb.use(SHADE, M.PLAIN);
    loft(mb, rect(sx * XC, 0, 2.0, 4.0, 0.5), 125.2, rect(sx * XC, 0, 1.0, 2.2, 0.4), 126.4, true);
    if (!lod) {
      mb.use(SOFT, M.PLAIN);
      loft(mb, rect(sx * XC, 0, 2.9, 5.4, 0.7), YT - 0.7, rect(sx * XC, 0, 2.9, 5.4, 0.7), YT - 0.1, true);
      mb.poly(rect(sx * XC, 0, 2.9, 5.4, 0.7), YT - 0.7, false);
      mb.use(0x7f93a8, M.PLAIN).cbox(sx * XC - 1.7, YT - 0.1, 4.97, 0.9, 1.5, 0.1, 'xXYZ');
    }
    mb.use(0xd8e0e6, M.PLAIN).cyl(sx * XC, 126.4, 0, 0.12, 4.2, 5, { r1: 0.06, cap: false });
    mb.use(0xf2604c, M.EMISSIVE, 120).sphere(sx * XC, 130.6, 0, lod ? 0.6 : 0.42, lod ? 4 : 8, lod ? 2 : 6);
  }
  mb.use(0xfff0d0, M.EMISSIVE, 0);
  {
    const g = lod ? 0.16 : 0.07,
      r = round(0, 0, 31.5 + g, 16.5 + g, 10.5 + g, n);
    loft(mb, r, 4.35, r, 4.75);
  }
  const arcs = [
    [1.0, 1.7, HUE[0]],
    [2.1, 2.8, HUE[2]],
    [3.2, 3.9, HUE[4]],
  ];
  portal(mb, 97, 110.8, 118.2, 1.95, 1.3, lod, arcs);
  portal(mb, 64, 74.5, 79.4, 2.1, 0.8, lod, lod ? [] : [arcs[2]]);
  portal(mb, 16, 27.4, yd - 11, 2.6, 0, lod);
  if (lod) return;
  // bearings between the lower strut and the bottom chords, wind shoes beside them
  mb.use(CONC3, M.PLAIN);
  for (const sx of [-1, 1]) {
    mb.cbox(sx * XC, yd - 11.3, 0, 1.5, 1.0, 2.2).cbox(sx * XC, yd - 10.3, 0, 0.9, 0.86, 1.4);
  }
  // walkway on the top portal
  railing(mb, [
    [-11.9, 119.0, 1.7],
    [-6, 119.35, 1.7],
    [0, 119.45, 1.7],
    [6, 119.35, 1.7],
    [11.9, 119.0, 1.7],
  ]);
  railing(mb, [
    [-11.9, 119.0, -1.7],
    [-6, 119.35, -1.7],
    [0, 119.45, -1.7],
    [6, 119.35, -1.7],
    [11.9, 119.0, -1.7],
  ]);
  // viewing balconies around the legs, reached from the footway
  const yf = yd - 8.2;
  for (const sx of [-1, 1]) {
    const R = (a, z0, b, z1, f) => mb.box(Math.min(sx * a, sx * b), yf - 0.35, z0, Math.max(sx * a, sx * b), yf, z1, f);
    mb.use(0xe9dcc6, M.PAVING);
    R(15.45, 4.35, 24.6, 9.2, 'xXyYZz');
    R(15.45, -9.2, 24.6, -4.35, 'xXyYzZ');
    R(21.7, -4.35, 24.6, 4.35, 'xXyY');
    for (const s of [-1, 1]) mb.use(STEEL, M.PLAIN).box(sx * 13.9, yf - 0.06, s * 4.6, sx * 15.45, yf, s * 7.2, 'Yy');
    mb.use(SOFT, M.PLAIN);
    for (const z of [-8.4, -5.0, 5.0, 8.4]) {
      bar(mb, [sx * 24.3, yf - 0.55, z], [sx * 19.4, yf - 5.6, z * 0.36], 0.35, 0.45);
      mb.box(sx * 15.6, yf - 0.9, z - 0.2, sx * 24.4, yf - 0.36, z + 0.2, 'xXyzZ');
    }
    railing(
      mb,
      [
        [sx * 15.6, yf, 9.05],
        [sx * 24.45, yf, 9.05],
        [sx * 24.45, yf, -9.05],
        [sx * 15.6, yf, -9.05],
      ],
      1.8,
    );
    for (const z of [-6.8, 6.8]) {
      mb.use(0xb98a5e, M.WOOD)
        .cbox(sx * 20, yf + 0.42, z, 2.4, 0.08, 0.5)
        .use(0x7d8d9e, M.PLAIN)
        .cbox(sx * 19.1, yf, z, 0.1, 0.42, 0.4, 'xXzZ')
        .cbox(sx * 20.9, yf, z, 0.1, 0.42, 0.4, 'xXzZ');
      lampPost(mb, sx * 23.6, yf, z * 1.25, 3);
      mb.use(0x5f86b8, M.PLAIN)
        .cyl(sx * 23.6, yf, z * 0.5, 0.09, 1.15, 6)
        .cbox(sx * 23.6, yf + 1.15, z * 0.5, 0.5, 0.28, 0.24, 'xXyYzZ');
    }
    // plinth life: door, stair, railing, fenders, ladder, bollards
    mb.use(0x6d8097, M.PLAIN).cbox(sx * legX(8), 5.2, 6.95, 1.1, 2.2, 1.2, 'xXYZ');
  }
  const edge = round(0, 0, 32.6, 17.6, 11, 5).map(([x, z]) => [x, 3.4, z]);
  railing(mb, [...edge, edge[0]], 2.6);
  mb.use(0x55677c, M.PLAIN);
  for (const [x, z] of round(0, 0, 34.35, 19.35, 12.35, 3)) mb.cbox(x, -1.2, z, 0.9, 3.6, 0.9);
  for (const x of [-18, -13.5, -9, -4.5, 4.5, 9, 13.5, 18])
    for (const s of [-1, 1]) mb.cbox(x, -1.2, s * 19.3, 0.8, 3.6, 0.7);
  mb.use(0xf2c33c, M.PLAIN);
  for (const s of [-1, 1]) {
    mb.cbox(s * 0.35, -0.8, 19.22, 0.1, 5.3, 0.12).cbox(s * 26, 3.4, 8, 0.5, 0.7, 0.5);
  }
  for (let y = -0.4; y < 4; y += 0.4) mb.cbox(0, y, 19.22, 0.6, 0.06, 0.08);
  for (const [sx, sz, c] of [
    [-1, 1, 0x4fc08a],
    [1, 1, 0xf2604c],
    [-1, -1, 0x4fc08a],
    [1, -1, 0xf2604c],
  ]) {
    mb.use(0xf5f4ef, M.PLAIN)
      .cyl(sx * 24, 3.4, sz * 14, 0.16, 3.4, 6)
      .use(c, M.EMISSIVE, 90)
      .cyl(sx * 24, 6.8, sz * 14, 0.3, 0.55, 8);
  }
  mb.use(0xf1ece0, M.PLASTER)
    .cbox(0, 5.2, -6, 7, 3.1, 4.6)
    .use(0x8fb6cf, M.ROOF_METAL)
    .cbox(0, 8.3, -6, 7.8, 0.3, 5.4, 'xXyYzZ')
    .use(0x6d8097, M.PLAIN)
    .cbox(-1.6, 5.2, -3.66, 1.1, 2.1, 0.08, 'xXYZ')
    .use(0x9cc7ea, M.GLASS)
    .cbox(1.4, 6.3, -3.66, 1.8, 1.1, 0.08, 'xXyYZ');
  mb.use(0xe8b23a, M.PLAIN).cyl(27, 3.4, -8, 0.22, 4.4, 6);
  bar(mb, [27, 7.6, -8], [33.6, 9.2, -12], 0.24, 0.3);
}

// ------------------------------------------------------------------------------------------------- spans
function decks(mb, lod) {
  const S = lod ? range(-END, END, 63) : range(-END, END, 19),
    ST = lod ? range(-AN - 5, AN + 5, 71) : range(-AN - 5, AN + 5, 15);
  mb.use(STEEL, M.PLAIN);
  run(mb, S, -13.9, 13.9, -0.75, -0.45, lod ? 'Yy' : 'xXyYzZ');
  for (const sx of [-1, 1]) {
    // truss chords
    const a = sx * XC - 0.4,
      b = sx * XC + 0.4;
    mb.use(WHITE, M.PLAIN);
    run(mb, ST, a, b, -1.35, -0.25, lod ? 'xXY' : 'xXyY');
    run(mb, ST, a, b, -9.4, -8.3, lod ? 'xXy' : 'xXyY');
    const o = sx * (XC + 0.4),
      h = lod ? 0.17 : 0.1;
    mb.use(0xfff4dc, M.EMISSIVE, 0);
    run(
      mb,
      ST,
      Math.min(o, o + sx * h),
      Math.max(o, o + sx * h),
      lod ? -1.25 : -1.02,
      lod ? -0.4 : -0.6,
      sx > 0 ? (lod ? 'X' : 'XyY') : lod ? 'x' : 'xyY',
    );
  }
  if (lod) {
    mb.use(SHADE, M.PLAIN);
    run(mb, S, -13.9, 13.9, -9.0, -8.3, 'Yy');
    mb.use(SOFT, M.PLAIN);
    const N = 38,
      st = 22.5; // one flat bar per panel, seen from both sides
    for (const sx of [-1, 1])
      for (let i = -N; i < N; i++) {
        const s0 = i * st,
          s1 = s0 + st,
          up = i & 1,
          y0 = D(s0) + (up ? -8.4 : -1.2),
          y1 = D(s1) + (up ? -1.2 : -8.4),
          w = 0.55,
          x = sx * XC,
          q = [
            [x, y0, s0 - w],
            [x, y0, s0 + w],
            [x, y1, s1 + w],
            [x, y1, s1 - w],
          ];
        const f = up ? q : [q[1], q[0], q[3], q[2]].reverse();
        mb.quad(...f);
        mb.quad(f[3], f[2], f[1], f[0]);
      }
    return;
  }
  // stringers, floor beams, posts of the cross frames
  const L = range(-END, END, 38);
  mb.use(SHADE, M.PLAIN);
  for (const x of [-11, -7.4, -3.7, 0, 3.7, 7.4, 11]) run(mb, L, x - 0.2, x + 0.2, -1.4, -0.75, 'xXy');
  const N = Math.floor(END / 7.5);
  for (let i = -N; i <= N; i++) {
    const s = i * 7.5,
      y = D(s);
    mb.use(SOFT, M.PLAIN)
      .box(-14.5, y - 2.3, s - 0.14, 14.5, y - 0.82, s + 0.14, 'zZ')
      .box(-14.5, y - 2.42, s - 0.34, 14.5, y - 2.3, s + 0.34, 'yYzZ');
    for (const k of [-1, 1])
      mb.box(k * 5.0, y - 9.3, s - 0.14, k * 14.5, y - 8.5, s + 0.14, k > 0 ? 'xYyzZ' : 'XYyzZ').box(
        k * 5.02,
        y - 8.5,
        s - 0.17,
        k * 5.36,
        y - 2.42,
        s + 0.17,
        'xXzZ',
      );
    mb.box(-5, y - 9.3, s - 0.14, 5, y - 9.06, s + 0.14, 'yYzZ');
  }
  // truss web: verticals at every node, diagonals falling and rising, gussets at the hanger nodes
  const NT = 114;
  for (const sx of [-1, 1])
    for (let i = -NT; i <= NT; i++) {
      const x = sx * XC,
        s = i * 7.5,
        y = D(s);
      mb.use(WHITE, M.PLAIN).box(x - 0.24, y - 8.3, s - 0.2, x + 0.24, y - 1.35, s + 0.2, 'xXzZ');
      if (i < NT) {
        const e = i & 1 ? [-8.6, -1.0] : [-1.0, -8.6];
        bar(mb, [x, y + e[0], s], [x, D(s + 7.5) + e[1], s + 7.5], 0.38, 0.5);
      }
      if (!(i & 1)) {
        mb.box(x - 0.31, y - 2.1, s - 0.8, x + 0.31, y - 1.35, s + 0.8, 'xXyzZ');
        mb.box(x - 0.31, y - 8.3, s - 0.8, x + 0.31, y - 7.55, s + 0.8, 'xXYzZ');
      }
    }
  mb.use(STEEL, M.PLAIN);
  for (let s = -855; s < 855; s += 15) {
    const a = D(s),
      b = D(s + 15);
    bar(mb, [-14.4, a - 9.0, s], [14.4, b - 9.0, s + 15], 0.36, 0.2);
    bar(mb, [14.4, a - 8.98, s], [-14.4, b - 8.98, s + 15], 0.3, 0.1);
  }
  // lower deck: guideway beams with power rails, service walk, footways, pipes
  const G = range(-END, END, 19);
  for (const sx of [-1, 1]) {
    const x = sx * 1.85;
    mb.use(CONC, M.CONCRETE);
    run(mb, G, x - 0.42, x + 0.42, -9.06, -8.0, 'xXyYzZ');
    mb.use(0xe88f4c, M.PLAIN);
    run(mb, L, x + sx * 0.42 - 0.07, x + sx * 0.42 + 0.07, -8.62, -8.46, 'xXyY');
    mb.use(SHADE, M.PLAIN);
    run(mb, L, sx > 0 ? 3.9 : -4.8, sx > 0 ? 4.8 : -3.9, -9.05, -8.96, 'xXyY');
    const f = (a, b) => (sx > 0 ? [a, b] : [-b, -a]);
    mb.use(0x9cc3dc, M.COURT);
    run(mb, G, ...f(8.4, 10.5), -8.45, -8.2, sx > 0 ? 'xY' : 'XY');
    mb.use(0xf8f8f4, M.PLAIN);
    run(mb, G, ...f(10.5, 10.65), -8.45, -8.2, 'Y');
    mb.use(0xe9dcc6, M.PAVING);
    run(mb, G, ...f(10.65, 13.9), -8.45, -8.2, sx > 0 ? 'XY' : 'xY');
    mb.use(SHADE, M.PLAIN);
    run(mb, G, ...f(8.4, 13.9), -8.45, -8.2, 'yzZ');
    const yy = (d) => (s) => [d[0], D(s) + d[1], s],
      P = range(-END, END, 38);
    mb.use(sx > 0 ? 0xa9d0c4 : 0x9fc4e0, M.PLAIN)
      .tube(P.map(yy([sx * 6.35, -8.06])), 0.42, 8)
      .use(0xe9edf0, M.PLAIN)
      .tube(P.map(yy([sx * 7.5, -8.2])), 0.27, 6);
    // footway railings; open beside the towers for the viewing balconies
    const rails = (xr, A) => {
      for (const [a, b] of A) {
        mb.use(RAIL, M.PLAIN);
        const q = range(a, b, 19);
        run(mb, q, xr - 0.06, xr + 0.06, -7.16, -7.08);
        run(mb, q, xr - 0.022, xr + 0.022, -7.5, -7.455);
        run(mb, q, xr - 0.022, xr + 0.022, -7.85, -7.805);
        for (const s of range(a, b, 3.75)) {
          const y = D(s);
          mb.box(xr - 0.045, y - 8.2, s - 0.045, xr + 0.045, y - 7.16, s + 0.045, 'xXzZ');
        }
      }
    };
    rails(sx * 8.5, [[-END, END]]);
    rails(sx * 13.75, [
      [-END, -T - 7.2],
      [-T - 4.6, -T + 4.6],
      [-T + 7.2, T - 7.2],
      [T - 4.6, T + 4.6],
      [T + 7.2, END],
    ]);
    mb.use(0xfff0d0, M.EMISSIVE, 40);
    for (let s = -937.5; s <= 938; s += 15) {
      const y = D(s + 3.75);
      mb.cbox(sx * 11.2, y - 2.2, s + 3.75, 0.36, 0.16, 1.5, 'xXyzZ');
    }
    mb.use(SHADE, M.PLAIN);
    run(mb, L, ...f(11.0, 11.4), -2.0, -1.9, 'xXyY'); // tray the lamps hang from
  }
  // navigation marks under the middle of the main span, bench groups on the footway
  mb.use(0xf5f4ef, M.PLAIN);
  for (const s of [-60, 0, 60])
    for (const sx of [-1, 1]) {
      const y = D(s);
      mb.box(sx * 15.34, y - 9.2, s - 0.9, sx * 15.5, y - 7.6, s + 0.9, 'xXyYzZ');
      mb.use(s ? 0xf2604c : 0x4fc08a, M.EMISSIVE, 110)
        .box(sx * 15.5, y - 8.8, s - 0.4, sx * 15.62, y - 8.0, s + 0.4, sx > 0 ? 'XyYzZ' : 'xyYzZ')
        .use(0xf5f4ef, M.PLAIN);
    }
  for (let s = -405; s <= 405; s += 90)
    for (const sx of [-1, 1]) {
      const y = D(s) - 8.2,
        x = sx * 13.2;
      mb.use(0xb98a5e, M.WOOD)
        .cbox(x, y + 0.4, s, 0.5, 0.08, 2.2)
        .use(0x7d8d9e, M.PLAIN)
        .cbox(x, y, s - 0.8, 0.4, 0.4, 0.1, 'xXzZ')
        .cbox(x, y, s + 0.8, 0.4, 0.4, 0.1, 'xXzZ');
    }
}
function cables(mb, lod) {
  const S = lod
    ? [...range(-AN - 2, -T, 57), ...range(-T, T, 50).slice(1), ...range(T, AN + 2, 57).slice(1)]
    : [-AN - 2, ...range(-840, 840, 15), AN + 2];
  for (const sx of [-1, 1]) {
    const x = sx * XC;
    mb.use(WHITE, M.PLAIN).tube(
      S.map((s) => [x, cable(s), s]),
      lod ? 0.6 : 0.46,
      lod ? 4 : 9,
    );
    const st = lod ? 45 : 15;
    for (let s = lod ? -810 : -840; s <= 840; s += st) {
      const c = cable(s),
        y = D(s),
        t = (s + AN) / (2 * AN);
      if (Math.abs(Math.abs(s) - T) < 6) continue;
      if (lod) {
        mb.use(SOFT, M.PLAIN).box(x - 0.16, y - 0.3, s - 0.17, x + 0.16, c, s + 0.17, 'xXzZ');
        continue;
      }
      const k = (cable(s + 0.5) - cable(s - 0.5)) * 0.55;
      mb.use(SOFT, M.PLAIN);
      bar(mb, [x, c - k, s - 0.55], [x, c + k, s + 0.55], 1.12, 1.12);
      for (const d of [-0.24, 0.24]) mb.box(x - 0.07, y - 0.25, s + d - 0.07, x + 0.07, c - 0.4, s + d + 0.07, 'xXzZ');
      mb.use(STEEL, M.PLAIN).cbox(x, y - 0.25, s, 0.5, 0.75, 0.95, 'xXYzZ');
      mb.use(hue(t), M.EMISSIVE, 20).cyl(x, c + 0.6, s, 0.6, 1.0, 8, { r1: 0.44 });
    }
    // light points between the hangers: a rainbow along the cable
    if (!lod)
      for (let i = 1; i < S.length; i++) {
        const p = S[i - 1],
          q = S[i],
          a = cable(p),
          b = cable(q);
        if (Math.abs((p + q) / 2) > AN - 8) continue;
        mb.use(hue((p + q + 2 * AN) / (4 * AN)), M.EMISSIVE, 0);
        run(mb, [p, q], x - 0.24, x + 0.24, 0.43, 1.16, 'xXY', (z) => (z === p ? a : b));
      }
    if (!lod)
      for (let s = -832.5; s <= 833; s += 15) {
        mb.use(hue((s + AN) / (2 * AN)), M.EMISSIVE, 20).cyl(x, cable(s) + 0.4, s, 0.5, 1.0, 8, { r1: 0.36 });
      }
    else
      for (let i = 1; i < S.length; i++) {
        const p = S[i - 1],
          q = S[i],
          a = cable(p),
          b = cable(q),
          z = 0.72;
        mb.use(hue((p + q + 2 * AN) / (4 * AN)), M.EMISSIVE, 0)
          .quad([x + z, a - 0.5, p], [x + z, a + 0.6, p], [x + z, b + 0.6, q], [x + z, b - 0.5, q])
          .quad([x - z, a - 0.5, p], [x - z, b - 0.5, q], [x - z, b + 0.6, q], [x - z, a + 0.6, p]);
      }
  }
}

// ------------------------------------------------------------------------------------------------- anchorage (z = |s|, 838 .. 950)
const HX0 = 13.98,
  HX1 = 25,
  roofY = (z) => (z <= 864 ? 44 : 30.2 + 13.8 * (0.5 + 0.5 * Math.cos(Math.min(1, (z - 864) / 80) * Math.PI)));
function anchorage(mb, lod, rng, out) {
  const Z1 = 946,
    YP = 14,
    YG = 4.2,
    xs = (sx, a, b) => (sx > 0 ? [a, b] : [-b, -a]);
  // artificial island with a rounded nose
  const isl = (o, y0, y1, cap) => {
    const nose = [];
    const n = lod ? 4 : 12;
    for (let i = 0; i <= n; i++) {
      const a = Math.PI + (i / n) * Math.PI;
      nose.push([Math.cos(a) * (36 + o), 858 + Math.sin(a) * (26 + o)]);
    }
    const P = [...nose, [36 + o, END - 0.5], [-36 - o, END - 0.5]];
    return [P, y0, y1, cap];
  };
  const [p0] = isl(1.2),
    [p1] = isl(0);
  mb.use(CONC3, M.CONCRETE);
  loft(mb, p0, -42, p0, 1.2, true);
  mb.use(CONC2, M.CONCRETE);
  loft(mb, p1, 1.2, p1, YG);
  mb.use(0xe3dbcb, M.PAVING).poly(p1, YG);
  // podium with battered faces
  mb.use(CONC, M.CONCRETE);
  loft(mb, rect(0, 898, 28, 48.5), YG, rect(0, 898, 26.4, 47.2), YP - 0.8);
  mb.use(SOFT, M.CONCRETE);
  loft(mb, rect(0, 898, 26.9, 47.7), YP - 0.8, rect(0, 898, 26.9, 47.7), YP, true);
  if (!lod) mb.poly(rect(0, 898, 26.9, 47.7), YP - 0.8, false);
  const RZ = lod ? [AN, 864, 878, 894, 912, 930, Z1] : [AN, 864, ...range(868, 944, 4), Z1];
  for (const sx of [-1, 1]) {
    const [a, b] = xs(sx, HX0, HX1);
    mb.use(CONC, M.CONCRETE);
    for (let i = 1; i < RZ.length; i++) {
      const z0 = RZ[i - 1],
        z1 = RZ[i],
        h0 = roofY(z0),
        h1 = roofY(z1);
      mb.quad([b, YP, z1], [b, YP, z0], [b, h0, z0], [b, h1, z1]).quad(
        [a, YP, z0],
        [a, YP, z1],
        [a, h1, z1],
        [a, h0, z0],
      );
      const G =
        lod || i < 2
          ? [[HX0, HX1, i < 2 ? 0xe9dcc6 : 0x9ccb82, i < 2 ? M.PAVING : M.GRASS]]
          : [
              [HX0, 16.4, 0xe9dcc6, M.PAVING],
              [16.4, 23.4, 0x9ccb82, M.GRASS],
              [23.4, HX1, 0xc3d0d8, M.GRAVEL],
            ];
      for (const [p, q, c, m] of G) {
        const [u, v] = xs(sx, p, q);
        mb.use(c, m).quad([u, h1, z1], [v, h1, z1], [v, h0, z0], [u, h0, z0]);
      }
      mb.use(i & 1 || lod ? CONC : SOFT, M.CONCRETE);
    }
    mb.quad([a, YP, Z1], [b, YP, Z1], [b, roofY(Z1), Z1], [a, roofY(Z1), Z1]).quad(
      [b, YP, AN],
      [a, YP, AN],
      [a, 44, AN],
      [b, 44, AN],
    );
    // hood around the cable
    const cx = sx * XC,
      [h0, h1] = xs(sx, HX0 + 0.12, 17.6);
    mb.use(SOFT, M.PLAIN);
    loft(
      mb,
      rect((h0 + h1) / 2, 848.6, (h1 - h0) / 2, 2.6, 0.5),
      YA - 2.4,
      rect((h0 + h1) / 2, 848.9, (h1 - h0) / 2, 2.1, 0.5),
      YA + 2.6,
      true,
    );
    mb.poly(rect((h0 + h1) / 2, 848.6, (h1 - h0) / 2, 2.6, 0.5), YA - 2.4, false);
    if (!lod) {
      mb.push()
        .translate(cx, cable(845.4), 845.4)
        .rotateX(Math.PI / 2 + 0.075)
        .use(0x8fa3b6, M.PLAIN)
        .cyl(0, -0.9, 0, 0.95, 1.6, 12, { capBottom: true })
        .pop();
    }
    // outer face: fins that follow the wave of the roof, ribbon windows of the gallery between them
    const [o0, o1] = xs(sx, HX1, HX1 + (lod ? 0.5 : 0.6)),
      F = lod ? range(AN + 0.8, Z1 - 0.8, 24) : range(AN + 0.8, Z1 - 0.8, 6.75);
    mb.use(WHITE, M.CONCRETE);
    for (const z of F) {
      const h = roofY(z) + 0.9;
      mb.box(o0, YP, z - 0.55, o1, h, z + 0.55, sx > 0 ? 'XYzZ' : 'xYzZ');
      if (!lod) mb.box(sx * HX1, roofY(z) - 0.2, z - 0.55, sx * (HX1 - 0.5), h, z + 0.55, sx > 0 ? 'xYzZ' : 'XYzZ');
    }
    const wall = (za, zb, y0, y1, mat, bay, fl, hex) =>
      sx > 0
        ? mb.facade(HX1 + 0.1, zb, HX1 + 0.1, za, y0, y1, mat, bay, fl, hex)
        : mb.facade(-HX1 - 0.1, za, -HX1 - 0.1, zb, y0, y1, mat, bay, fl, hex);
    if (!lod) {
      for (let i = 1; i < F.length; i++) {
        const za = F[i - 1] + 0.75,
          zb = F[i] - 0.75;
        wall(za, zb, 18, 22, M.STORE_GLASS, 1.7, 4, 0xe6ecf1);
        if (roofY(zb) > 31) wall(za, zb, 24, 28, M.WIN_RIBBON, 1.7, 4, 0xe6ecf1);
        if (i <= 3) wall(za, zb, 31, 39, M.CURTAIN_GRID, 1.7, 4, 0xe6ecf1);
      }
    } else {
      wall(AN + 3, Z1 - 3, 18, 22, M.WIN_RIBBON, 3.4, 4, 0xe6ecf1);
    }
    if (!lod) {
      // roof edge: parapet and the public terrace at the high end
      railing(
        mb,
        [
          [sx * (HX0 + 0.35), 44, 863.4],
          [sx * (HX0 + 0.35), 44, 850.4],
          [sx * 24.2, 44, 850.4],
          [sx * 24.2, 44, 863.4],
          [sx * (HX0 + 0.35), 44, 863.4],
        ],
        1.8,
      );
      mb.use(0xf1ece0, M.PLASTER)
        .cbox(sx * 21.6, 44, 860.6, 3.4, 2.9, 4, 'xXYzZ')
        .use(0x6d8097, M.GLASS)
        .cbox(sx * 21.6, 44.05, 858.55, 1.5, 2.1, 0.1, 'xXYz')
        .use(0xb5614c, M.ROOF_METAL)
        .cbox(sx * 21.6, 46.9, 860.6, 4, 0.25, 4.6, 'xXyYzZ');
      for (const z of [852.2, 855.4])
        for (const x of [16.6, 20.2])
          mb.use(0xb98a5e, M.WOOD)
            .cbox(sx * x, 44.42, z + 0.8, 1.9, 0.08, 0.5, 'xXyYzZ')
            .use(0x7d8d9e, M.PLAIN)
            .cbox(sx * x, 44, z + 0.8, 1.4, 0.42, 0.3, 'xXzZ');
      for (const x of [15.4, 18.4, 21.8])
        mb.use(0x5f86b8, M.PLAIN)
          .cyl(sx * x, 44, 851, 0.09, 1.15, 6)
          .cbox(sx * x, 45.15, 851, 0.26, 0.28, 0.5, 'xXyYzZ');
      lampPost(mb, sx * 19, 44, 862.4, 3);
      lampPost(mb, sx * 15, 44, 857, 3);
      for (const x of [HX0 + 0.35, 23.4])
        railing(
          mb,
          range(863.4, 944, 6.2).map((z) => [sx * x, roofY(z), z]),
          2.1,
        );
      for (let z = 868; z < 943; z += 2.6) {
        const x = 17.2 + rng.f(0, 5.4);
        if (rng.next() < 0.22)
          tree(
            out,
            mb,
            sx * Math.min(x, 21),
            roofY(z) - 0.1,
            z,
            3 + rng.f(0, 1.2),
            rng.next() < 0.5 ? 'sakura' : 'round',
            rng,
          );
        else bush(out, mb, sx * x, roofY(z) - 0.08, z, 0.5 + rng.f(0, 0.4), rng);
      }
      // concentric arcs on the front, like the portals
      const cY = 17.5,
        cX = sx * 21,
        arc = (r0, r1, hex) => {
          mb.use(hex, M.EMISSIVE, 0);
          const n = 14;
          for (let i = 0; i < n; i++) {
            const A = (Math.PI * i) / n,
              C = (Math.PI * (i + 1)) / n,
              p = (r, t) => [cX + Math.cos(t) * r, cY + Math.sin(t) * r, AN - 0.12];
            mb.quad(p(r1, A), p(r0, A), p(r0, C), p(r1, C));
          }
        };
      arc(1.0, 1.5, HUE[4]);
      arc(1.9, 2.4, HUE[2]);
      arc(2.8, 3.3, HUE[0]);
      // doors from the footway into the gallery
      for (const z of [884, 906]) {
        const y = D(z) - 8.2,
          ix = sx * HX0;
        mb.use(0x7d93aa, M.PLAIN)
          .box(ix, y + 0.05, z - 1.6, ix - sx * 0.06, y + 2.7, z + 1.6, sx > 0 ? 'xYzZ' : 'XYzZ')
          .use(0x9cc7ea, M.GLASS)
          .box(ix - sx * 0.06, y + 0.1, z - 1.35, ix - sx * 0.1, y + 2.4, z + 1.35, sx > 0 ? 'x' : 'X');
      }
      // lift and stair tower from the quay to the footway level and the terrace
      const x0 = sx * (HX1 + 0.6),
        x1 = sx * 31.5,
        zA = 872.2,
        zB = 880.2;
      mb.use(0xe6ecf1, M.PLAIN);
      const fb = (y0, y1, m) =>
        mb.facadeBox(
          Math.min(x0, x1),
          zA,
          Math.max(x0, x1),
          zB,
          y0,
          y1,
          sx > 0 ? { f: m, b: m, r: m } : { f: m, b: m, l: m },
          1.6,
          4,
          0xe6ecf1,
        );
      mb.use(CONC, M.CONCRETE).box(x0, YG, zA - 0.25, x1 + sx * 0.25, YG + 0.6, zB + 0.25, 'xXYzZ');
      fb(YG + 0.6, 40.6, M.CURTAIN_GRID);
      mb.use(WHITE, M.PLAIN);
      for (const [x, z] of [
        [x1, zA],
        [x1, zB],
      ])
        mb.cbox(x, YG + 0.6, z, 0.6, 37, 0.6);
      for (let y = 12.6; y < 40; y += 8) mb.box(x0, y, zA - 0.18, x1 + sx * 0.18, y + 0.4, zB + 0.18, 'xXyYzZ');
      mb.box(x0, 40.6, zA - 0.6, x1 + sx * 0.6, 41.1, zB + 0.6, 'xXyYzZ');
      mb.use(0x5d7590, M.GLASS)
        .box(x1, YG + 0.6, 874.6, x1 + sx * 0.12, YG + 3.2, 877.8, sx > 0 ? 'XYzZ' : 'xYzZ')
        .use(WHITE, M.PLAIN)
        .box(x1, YG + 3.5, 873.4, x1 + sx * 3, YG + 3.75, 879, 'xXyYzZ');
      mb.use(CONC2, M.PAVING).box(x1 + sx * 0.25, YG, 874.2, x1 + sx * 1.7, YG + 0.3, 878.2, 'xXYzZ');
      for (const z of [873.8, 878.6]) mb.use(WHITE, M.PLAIN).cyl(x1 + sx * 2.7, YG, z, 0.12, 3.5, 6, { cap: false });
      text(mb, '海虹大桥', x1 + sx * 0.1, YG + 4.9, 876.2, 1.3, (sx * Math.PI) / 2, 0x3f7fc4);
      text(mb, '海虹', sx * (HX1 + 0.02), 41.45, 861.1, 1.9, (sx * Math.PI) / 2, 0x3f7fc4, true);
      // pilasters of the podium
      mb.use(SOFT, M.CONCRETE);
      for (let z = 853; z < 946; z += 6.75)
        if (Math.abs(z - 876) > 5)
          loft(mb, rect(sx * 27.95, z, 0.55, 0.7), YG, rect(sx * 26.5, z, 0.42, 0.7), YP - 0.82);
      // promenade on the quay
      for (let z = 862; z < 946; z += 12)
        if (Math.abs(z - 876) > 5) {
          lampPost(mb, sx * 34.4, YG, z);
        }
      for (let z = 886; z < 942; z += 11) {
        planter(mb, sx * 30.6, YG, z + 3, 1.6, rng, 0, 1.6, 0.5);
        tree(out, mb, sx * 30.6, YG + 0.4, z + 3, 4.6 + rng.f(0, 1.4), rng.next() < 0.6 ? 'sakura' : 'round', rng);
        mb.use(0xb98a5e, M.WOOD)
          .cbox(sx * 32.6, YG + 0.42, z - 1, 0.5, 0.08, 2.2)
          .use(0x7d8d9e, M.PLAIN)
          .cbox(sx * 32.6, YG, z - 1, 0.36, 0.42, 1.7, 'xXzZ');
      }
      for (let i = 0; i < 9; i++) bush(out, mb, sx * (29.1 + rng.f(0, 0.5)), YG, 856 + i * 1.55, 0.7, rng);
    } else {
      mb.use(0xb6d0e4, M.PLAIN).box(sx * (HX1 + 0.5), YG, 872.2, sx * 31.5, 41, 880.2, 'xXYzZ');
      mb.use(0x7fbf63, M.LEAVES).box(sx * 28.6, YG + 0.5, 888, sx * 31.4, YG + 4.6, 940, 'xXYzZ');
    }
  }
  // relief between the houses: transverse frames that carry the decks through the anchorage
  if (lod) return;
  mb.use(CONC2, M.CONCRETE);
  for (const z of [862, 885, 908, 931]) {
    const y = D(z) - 9.42;
    for (const x of [-10.5, 0, 10.5]) mb.cbox(x, YP, z, 1.6, y - YP - 0.9, 1.6, 'xXzZ');
    mb.box(-HX0, y - 0.9, z - 1.1, HX0, y, z + 1.1, 'yYzZ');
  }
  // nose of the island: planted plaza, flag masts, railing, stairs to the water
  const e = p1.slice(0, -2).map(([x, z]) => [x * 0.985, YG, 858 + (z - 858) * 0.985]);
  railing(mb, [[35.4, YG, END - 1], ...e.slice().reverse(), [-35.4, YG, END - 1]], 2.6);
  mb.use(CONC, M.CONCRETE)
    .cyl(0, YG, 844, 6.2, 0.5, 24, { cap: false })
    .use(0x8cc66e, M.GRASS)
    .cyl(0, YG + 0.42, 844, 5.8, 0.01, 24)
    .use(CONC, M.CONCRETE)
    .cyl(0, YG + 0.43, 844, 1.4, 1.3, 16);
  mb.use(WHITE, M.PLAIN);
  for (const x of [-0.7, 0, 0.7])
    mb.tube(
      Array.from({ length: 11 }, (_, i) => {
        const a = (Math.PI * i) / 10;
        return [Math.cos(a) * (3 + x), YG + 1.4 + Math.sin(a) * (3.4 + x), 844 + x * 0.1];
      }),
      0.16,
      6,
    );
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * 6.283;
    bush(out, mb, Math.cos(a) * 4.4, YG + 0.43, 844 + Math.sin(a) * 4.4, 0.6, rng);
  }
  for (const [x, z] of [
    [-14, 843],
    [14, 843],
    [-22, 850],
    [22, 850],
  ]) {
    planter(mb, x, YG, z, 2, rng, 0, 2, 0.5);
    tree(out, mb, x, YG + 0.4, z, 6.4, 'pine', rng);
  }
  for (const x of [-26, -10, 10, 26]) lampPost(mb, x, YG, 858 - Math.sqrt(Math.max(0, 1 - (x / 34) ** 2)) * 23.6);
}

export default {
  build(mb, lod, rng, { landmark, out }) {
    const y0 = landmark.y ?? 0;
    mb.setSeed(37).push().translate(0, -y0, 0);
    decks(mb, lod);
    cables(mb, lod);
    for (const s of [-T, T]) {
      mb.push().translate(0, 0, s);
      tower(mb, lod);
      mb.pop();
    }
    anchorage(mb, lod, rng, out);
    mb.push().rotateY(Math.PI);
    anchorage(mb, lod, rng, out);
    mb.pop();
    mb.pop();
    if (!lod)
      for (const k of [-1, 1])
        for (let s = -END; s < END; s += 50) {
          const a = D(s) - 8.2 - y0,
            b = D(s + 50) - 8.2 - y0;
          out.walk([
            [k * 8.6, a, s],
            [k * 13.7, a, s],
            [k * 13.7, b, s + 50],
            [k * 8.6, b, s + 50],
          ]);
        }
  },
};
