// Painted signs on the asphalt as real polygons: digits, 止まれ, バス専用, arrows, bicycle. Every sign is a list of convex pieces that
// never overlap, in local metres-per-unit boxes: x to the right of the driver, y ahead of him, box 0..1 x 0..1.
// Glyphs are written as strokes; the strokes are united by slicing them into thin horizontal trapezoids.

const seg = (a, b, tx, ty) => {
  // stroke piece with square ends; tx / ty = half thickness across / along the road
  let dx = b[0] - a[0],
    dy = b[1] - a[1];
  const l = Math.hypot(dx, dy) || 1;
  dx /= l;
  dy /= l;
  const ex = dx * tx,
    ey = dy * ty,
    nx = -dy * tx,
    ny = dx * ty;
  return [
    [a[0] - ex + nx, a[1] - ey + ny],
    [a[0] - ex - nx, a[1] - ey - ny],
    [b[0] + ex - nx, b[1] + ey - ny],
    [b[0] + ex + nx, b[1] + ey + ny],
  ];
};
function spans(Q, y) {
  // union of the intervals that the quads cover on the line y
  const I = [];
  for (const q of Q) {
    let a = Infinity,
      b = -Infinity;
    for (let i = 0; i < 4; i++) {
      const p = q[i],
        r = q[(i + 1) % 4];
      if ((p[1] - y) * (r[1] - y) <= 0 && p[1] !== r[1]) {
        const x = p[0] + ((r[0] - p[0]) * (y - p[1])) / (r[1] - p[1]);
        a = Math.min(a, x);
        b = Math.max(b, x);
      }
    }
    if (b > a) I.push([a, b]);
  }
  I.sort((u, v) => u[0] - v[0]);
  const o = [];
  for (const s of I) {
    const l = o[o.length - 1];
    if (l && s[0] <= l[1] + 0.004) l[1] = Math.max(l[1], s[1]);
    else o.push(s.slice());
  }
  return o;
}
function unite(strokes, tx, ty, steps) {
  const Q = [];
  for (const s of strokes) for (let i = 1; i < s.length; i++) Q.push(seg(s[i - 1], s[i], tx, ty));
  const Y = Q.flat().map((p) => p[1]),
    y0 = Math.min(...Y),
    y1 = Math.max(...Y);
  for (let i = 1; i < steps; i++) Y.push(y0 + ((y1 - y0) * i) / steps);
  Y.sort((a, b) => a - b);
  const cut = [Y[0]];
  for (const y of Y) if (y - cut[cut.length - 1] > 0.018) cut.push(y);
  cut[cut.length - 1] = y1;
  const out = [];
  let open = [];
  for (let k = 1; k < cut.length; k++) {
    const a = cut[k - 1],
      b = cut[k],
      e = (b - a) * 0.02;
    let S = spans(Q, a + e),
      T = spans(Q, b - e);
    if (S.length !== T.length || S.some((s, i) => s[1] < T[i][0] || s[0] > T[i][1])) S = T = spans(Q, (a + b) / 2);
    const now = [];
    S.forEach((s, i) => {
      const t = T[i],
        o = open.find(
          (q) =>
            Math.abs(q[3][0] - s[0]) < 0.006 &&
            Math.abs(q[2][0] - s[1]) < 0.006 &&
            Math.abs(q[1][0] - q[2][0]) + Math.abs(q[0][0] - q[3][0]) + Math.abs(t[0] - s[0]) + Math.abs(t[1] - s[1]) <
              0.012,
        );
      if (o) {
        o[2] = [o[2][0], b];
        o[3] = [o[3][0], b];
        now.push(o);
      } else {
        const q = [
          [s[0], a],
          [s[1], a],
          [t[1], b],
          [t[0], b],
        ];
        out.push(q);
        now.push(q);
      }
    });
    open = now;
  }
  return out;
}
const ring = (x, y, r, ry, n = 9) =>
  Array.from({ length: n + 1 }, (_, i) => [x + Math.cos((i / n) * 6.2832) * r, y + Math.sin((i / n) * 6.2832) * ry]);
const DIG = {
  0: [ring(0.5, 0.5, 0.33, 0.42, 14)],
  1: [
    [
      [0.28, 0.76],
      [0.55, 0.94],
      [0.55, 0.06],
    ],
  ],
  2: [
    [
      [0.16, 0.74],
      [0.24, 0.88],
      [0.5, 0.94],
      [0.76, 0.87],
      [0.83, 0.7],
      [0.74, 0.52],
      [0.18, 0.07],
      [0.86, 0.07],
    ],
  ],
  3: [
    [
      [0.16, 0.8],
      [0.32, 0.92],
      [0.6, 0.93],
      [0.8, 0.8],
      [0.78, 0.62],
      [0.52, 0.52],
      [0.8, 0.42],
      [0.84, 0.22],
      [0.64, 0.08],
      [0.34, 0.07],
      [0.14, 0.2],
    ],
  ],
  4: [
    [
      [0.66, 0.06],
      [0.66, 0.94],
      [0.12, 0.3],
      [0.9, 0.3],
    ],
  ],
  5: [
    [
      [0.8, 0.93],
      [0.24, 0.93],
      [0.18, 0.52],
      [0.46, 0.6],
      [0.74, 0.52],
      [0.84, 0.32],
      [0.74, 0.14],
      [0.48, 0.06],
      [0.2, 0.12],
    ],
  ],
  6: [
    [
      [0.74, 0.92],
      [0.44, 0.88],
      [0.22, 0.62],
      [0.17, 0.3],
      [0.32, 0.1],
      [0.54, 0.06],
      [0.78, 0.15],
      [0.83, 0.33],
      [0.7, 0.5],
      [0.44, 0.54],
      [0.2, 0.4],
    ],
  ],
  8: [ring(0.5, 0.29, 0.32, 0.22, 12), ring(0.5, 0.73, 0.26, 0.2, 12)],
};
const KANA = {
  '止': [
    [
      [0.52, 0.96],
      [0.52, 0.07],
    ],
    [
      [0.52, 0.58],
      [0.88, 0.58],
    ],
    [
      [0.2, 0.62],
      [0.2, 0.07],
    ],
    [
      [0.03, 0.07],
      [0.97, 0.07],
    ],
  ],
  'ま': [
    [
      [0.14, 0.82],
      [0.86, 0.82],
    ],
    [
      [0.18, 0.58],
      [0.82, 0.58],
    ],
    [
      [0.54, 0.97],
      [0.54, 0.26],
      [0.44, 0.09],
      [0.26, 0.05],
      [0.14, 0.14],
      [0.22, 0.26],
      [0.44, 0.27],
      [0.7, 0.17],
      [0.88, 0.05],
    ],
  ],
  'れ': [
    [
      [0.24, 0.96],
      [0.24, 0.04],
    ],
    [
      [0.05, 0.72],
      [0.34, 0.74],
      [0.05, 0.24],
    ],
    [
      [0.22, 0.46],
      [0.5, 0.74],
      [0.66, 0.74],
      [0.66, 0.24],
      [0.74, 0.08],
      [0.95, 0.22],
    ],
  ],
  'バ': [
    [
      [0.34, 0.7],
      [0.24, 0.36],
      [0.06, 0.1],
    ],
    [
      [0.56, 0.72],
      [0.74, 0.42],
      [0.92, 0.1],
    ],
    [
      [0.68, 0.97],
      [0.75, 0.84],
    ],
    [
      [0.86, 0.98],
      [0.93, 0.85],
    ],
  ],
  'ス': [
    [
      [0.16, 0.87],
      [0.8, 0.87],
      [0.6, 0.48],
      [0.08, 0.07],
    ],
    [
      [0.58, 0.42],
      [0.92, 0.07],
    ],
  ],
  '専': [
    [
      [0.08, 0.9],
      [0.92, 0.9],
    ],
    [
      [0.2, 0.75],
      [0.8, 0.75],
      [0.8, 0.45],
      [0.2, 0.45],
      [0.2, 0.75],
    ],
    [
      [0.2, 0.6],
      [0.8, 0.6],
    ],
    [
      [0.5, 0.99],
      [0.5, 0.45],
    ],
    [
      [0.04, 0.29],
      [0.96, 0.29],
    ],
    [
      [0.7, 0.38],
      [0.7, 0.05],
      [0.56, 0.05],
    ],
    [
      [0.26, 0.21],
      [0.36, 0.11],
    ],
  ],
  '用': [
    [
      [0.86, 0.05],
      [0.86, 0.93],
      [0.19, 0.93],
      [0.19, 0.35],
      [0.05, 0.05],
    ],
    [
      [0.19, 0.66],
      [0.86, 0.66],
    ],
    [
      [0.19, 0.38],
      [0.86, 0.38],
    ],
    [
      [0.52, 0.93],
      [0.52, 0.05],
    ],
  ],
};
const cache = new Map();
/** Pieces of a glyph in the unit box (y up = away from the driver). */
export function glyph(c) {
  let g = cache.get(c);
  if (!g) {
    const s = DIG[c];
    g = s ? unite(s, 0.105, 0.062, 11) : KANA[c] ? unite(KANA[c], 0.058, 0.052, 13) : [];
    cache.set(c, g);
  }
  return g;
}
const place = (P, x, y, w, l) => P.map((q) => q.map((p) => [x + p[0] * w, y + p[1] * l]));
/** Text across the lane (digits): centred on x = 0, starting at y = 0. */
export function word(s, w, l, gap = 0.16) {
  const n = s.length,
    W = n * w + (n - 1) * gap;
  return [...s].flatMap((c, i) => place(glyph(c), -W / 2 + i * (w + gap), 0, w, l));
}
/** Text along the lane, read from far to near like a vertical sign. */
export function column(s, w, l, gap) {
  const n = s.length;
  return [...s].flatMap((c, i) => place(glyph(c), -w / 2, (n - 1 - i) * (l + gap), w, l));
}

/** Lane arrow, 5 m long. turns: 1 left, 2 straight, 4 right. */
export function arrow(turns) {
  const P = [],
    h = 0.09,
    side = (s) => {
      const q = (x, y) => [s * x, y],
        f = (p) => (s < 0 ? p : p.reverse());
      P.push(
        f([q(h, 1.35), q(h, 1.85), q(0.52, 2.95), q(0.52, 2.45)].reverse()),
        f([q(0.52, 2.05), q(0.52, 3.35), q(1.05, 2.7)]),
      );
    };
  const top = turns & 2 ? 3.5 : 1.85;
  P.push([
    [-h, 0],
    [h, 0],
    [h, top],
    [-h, top],
  ]);
  if (turns & 2)
    P.push([
      [-0.42, 3.5],
      [0.42, 3.5],
      [0, 5],
    ]);
  if (turns & 1) side(-1);
  if (turns & 4) side(1);
  return P;
}
/** Bicycle seen from the side, drawn across the lane, w metres wide, l long. */
export function bicycle(w, l) {
  let g = cache.get('bike');
  if (!g)
    cache.set(
      'bike',
      (g = unite(
        [
          ring(0.22, 0.3, 0.19, 0.22, 10),
          ring(0.78, 0.3, 0.19, 0.22, 10),
          [
            [0.22, 0.3],
            [0.38, 0.68],
            [0.66, 0.68],
            [0.48, 0.3],
            [0.22, 0.3],
          ],
          [
            [0.48, 0.3],
            [0.36, 0.8],
          ],
          [
            [0.28, 0.82],
            [0.44, 0.82],
          ],
          [
            [0.78, 0.3],
            [0.64, 0.86],
            [0.78, 0.9],
          ],
        ],
        0.028,
        0.03,
        14,
      )),
    );
  return place(g, -w / 2, 0, w, l);
}
export const chevron = (w, l) => [
  [
    [-w / 2, 0],
    [0, l * 0.5],
    [0, l],
    [-w / 2, l * 0.5],
  ],
  [
    [0, l * 0.5],
    [w / 2, 0],
    [w / 2, l * 0.5],
    [0, l],
  ],
];
export const triangleDown = (w, l) => [
  [
    [-w / 2, l],
    [0, 0],
    [0, l * 0.16],
    [-w / 2 + 0.24, l * 0.93],
  ],
  [
    [0, 0],
    [w / 2, l],
    [w / 2 - 0.24, l * 0.93],
    [0, l * 0.16],
  ],
  [
    [-w / 2, l],
    [-w / 2 + 0.24, l * 0.93],
    [w / 2 - 0.24, l * 0.93],
    [w / 2, l],
  ],
];
