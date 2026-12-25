// Letters and digits as flat polygons (runway numbers, stand numbers, taxiway signs, titles on aircraft): strokes that are united to one outline, so no two faces overlap.
import { region } from './polybool.js';
import { signedArea, triangulate } from './geo.js';
const arc = (cx, cy, rx, ry, a0, a1, n = 6) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });
// box 0..1 high, 0..W wide; the lines are the middle of the strokes
const O = [arc(0.3, 0.68, 0.24, 0.26, 0, 180).concat(arc(0.3, 0.32, 0.24, 0.26, 180, 360), [[0.54, 0.68]])],
  bowl = (y0, y1, w = 0.24) => arc(0.3, (y0 + y1) / 2, w, (y1 - y0) / 2, -90, 90);
const F = {
  0: O,
  O,
  1: [
    [
      [0.14, 0.74],
      [0.3, 0.94],
      [0.3, 0.06],
    ],
  ],
  2: [
    arc(0.3, 0.68, 0.24, 0.26, 170, -30).concat([
      [0.06, 0.06],
      [0.56, 0.06],
    ]),
  ],
  3: [arc(0.3, 0.72, 0.22, 0.22, 150, -90), arc(0.3, 0.28, 0.24, 0.22, 90, -150)],
  4: [
    [
      [0.44, 0.06],
      [0.44, 0.94],
      [0.06, 0.3],
      [0.58, 0.3],
    ],
  ],
  5: [
    [
      [0.52, 0.94],
      [0.12, 0.94],
      [0.1, 0.52],
    ].concat(arc(0.3, 0.32, 0.24, 0.26, 130, -150)),
  ],
  6: [[[0.44, 0.94]].concat(arc(0.3, 0.32, 0.24, 0.26, 160, 520, 12))],
  7: [
    [
      [0.06, 0.94],
      [0.54, 0.94],
      [0.22, 0.06],
    ],
  ],
  8: [arc(0.3, 0.73, 0.2, 0.21, 0, 360, 10), arc(0.3, 0.29, 0.24, 0.23, 0, 360, 10)],
  9: [[[0.16, 0.06]].concat(arc(0.3, 0.68, 0.24, 0.26, -20, 340, 12))],
  A: [
    [
      [0.04, 0.06],
      [0.3, 0.94],
      [0.56, 0.06],
    ],
    [
      [0.14, 0.34],
      [0.46, 0.34],
    ],
  ],
  B: [
    [
      [0.1, 0.06],
      [0.1, 0.94],
      [0.3, 0.94],
    ].concat(arc(0.3, 0.73, 0.2, 0.21, 90, -90)),
    [
      [0.1, 0.52],
      [0.3, 0.52],
    ].concat(arc(0.3, 0.29, 0.24, 0.23, 90, -90), [[0.1, 0.06]]),
  ],
  C: [arc(0.32, 0.5, 0.26, 0.44, 50, 310, 9)],
  D: [
    [
      [0.1, 0.06],
      [0.1, 0.94],
      [0.26, 0.94],
    ].concat(arc(0.26, 0.5, 0.28, 0.44, 90, -90, 8), [[0.1, 0.06]]),
  ],
  E: [
    [
      [0.54, 0.94],
      [0.1, 0.94],
      [0.1, 0.06],
      [0.54, 0.06],
    ],
    [
      [0.1, 0.5],
      [0.46, 0.5],
    ],
  ],
  F: [
    [
      [0.54, 0.94],
      [0.1, 0.94],
      [0.1, 0.06],
    ],
    [
      [0.1, 0.5],
      [0.46, 0.5],
    ],
  ],
  G: [
    arc(0.32, 0.5, 0.26, 0.44, 50, 330, 9).concat([
      [0.55, 0.46],
      [0.36, 0.46],
    ]),
  ],
  H: [
    [
      [0.1, 0.06],
      [0.1, 0.94],
    ],
    [
      [0.54, 0.06],
      [0.54, 0.94],
    ],
    [
      [0.1, 0.5],
      [0.54, 0.5],
    ],
  ],
  I: [
    [
      [0.3, 0.06],
      [0.3, 0.94],
    ],
  ],
  K: [
    [
      [0.1, 0.06],
      [0.1, 0.94],
    ],
    [
      [0.54, 0.94],
      [0.12, 0.44],
    ],
    [
      [0.26, 0.6],
      [0.56, 0.06],
    ],
  ],
  L: [
    [
      [0.1, 0.94],
      [0.1, 0.06],
      [0.54, 0.06],
    ],
  ],
  M: [
    [
      [0.06, 0.06],
      [0.06, 0.94],
      [0.32, 0.4],
      [0.58, 0.94],
      [0.58, 0.06],
    ],
  ],
  N: [
    [
      [0.1, 0.06],
      [0.1, 0.94],
      [0.52, 0.06],
      [0.52, 0.94],
    ],
  ],
  P: [
    [
      [0.1, 0.06],
      [0.1, 0.94],
      [0.3, 0.94],
    ].concat(bowl(0.46, 0.94).reverse(), [[0.1, 0.46]]),
  ],
  Q: [
    ...O,
    [
      [0.36, 0.26],
      [0.58, 0.04],
    ],
  ],
  R: [
    [
      [0.1, 0.06],
      [0.1, 0.94],
      [0.3, 0.94],
    ].concat(bowl(0.46, 0.94).reverse(), [[0.1, 0.46]]),
    [
      [0.28, 0.46],
      [0.56, 0.06],
    ],
  ],
  S: [arc(0.3, 0.72, 0.23, 0.22, 30, 270).concat(arc(0.3, 0.28, 0.24, 0.22, 90, -150))],
  T: [
    [
      [0.04, 0.94],
      [0.56, 0.94],
    ],
    [
      [0.3, 0.94],
      [0.3, 0.06],
    ],
  ],
  U: [
    [
      [0.08, 0.94],
      [0.08, 0.32],
    ].concat(arc(0.31, 0.32, 0.23, 0.26, 180, 360), [[0.54, 0.94]]),
  ],
  V: [
    [
      [0.04, 0.94],
      [0.3, 0.06],
      [0.56, 0.94],
    ],
  ],
  Y: [
    [
      [0.04, 0.94],
      [0.3, 0.5],
      [0.56, 0.94],
    ],
    [
      [0.3, 0.5],
      [0.3, 0.06],
    ],
  ],
  '-': [
    [
      [0.1, 0.5],
      [0.5, 0.5],
    ],
  ],
  '>': [
    [
      [0.02, 0.5],
      [0.56, 0.5],
    ],
    [
      [0.32, 0.78],
      [0.58, 0.5],
      [0.32, 0.22],
    ],
  ],
};
const cache = new Map();
/** Flat triangles [[x, y] x 3] (counter-clockwise, y up) of one letter in a box of height 1; t = stroke width. */
export function glyph(c, t = 0.13) {
  const key = c + t;
  let g = cache.get(key);
  if (g) return g;
  const S = F[c];
  if (!S) {
    cache.set(key, []);
    return [];
  }
  const L = [],
    h = t / 2;
  const put = (p) => L.push({ pts: signedArea(p) < 0 ? p.slice().reverse() : p });
  for (const s of S)
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1],
        b = s[i],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 1e-6) continue;
      const dx = ((b[0] - a[0]) / l) * h,
        dy = ((b[1] - a[1]) / l) * h,
        e = 0.42,
        ax = i > 1 ? dx * e : 0,
        ay = i > 1 ? dy * e : 0,
        bx = i < s.length - 1 ? dx * e : 0,
        by = i < s.length - 1 ? dy * e : 0;
      put([
        [a[0] - ax - dy, a[1] - ay + dx],
        [a[0] - ax + dy, a[1] - ay - dx],
        [b[0] + bx + dy, b[1] + by - dx],
        [b[0] + bx - dy, b[1] + by + dx],
      ]);
    }
  g = [];
  for (const r of region(L, (w) => w[0] > 0, { minArea: 1e-4, tidy: 0.004, jitter: 1e-7 })) {
    const p = bridge(
      r.poly,
      r.holes.filter((q) => Math.abs(signedArea(q)) > 2e-3),
    );
    for (const [a, b, d] of triangulate(p))
      g.push(signedArea([p[a], p[b], p[d]]) > 0 ? [p[a], p[b], p[d]] : [p[a], p[d], p[b]]);
  }
  cache.set(key, g);
  return g;
}
/** One simple outline (positive area) from a polygon and its holes: every hole is joined by a double edge. */
export function bridge(poly, holes) {
  let p = poly.slice();
  const H = holes
    .map((h) => (signedArea(h) > 0 ? h.slice().reverse() : h.slice()))
    .map((h) => {
      let k = 0;
      h.forEach((q, i) => {
        if (q[0] > h[k][0]) k = i;
      });
      return { h, k, x: h[k][0] };
    })
    .sort((a, b) => b.x - a.x);
  for (const { h, k } of H) {
    // ray to the right from the outermost point of the hole, then the visible corner with the smallest angle
    const [x, y] = h[k];
    let best = Infinity,
      e = -1;
    for (let i = 0; i < p.length; i++) {
      const a = p[i],
        b = p[(i + 1) % p.length];
      if (a[1] > y === b[1] > y) continue;
      const X = a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
      if (X >= x - 1e-9 && X < best) {
        best = X;
        e = i;
      }
    }
    if (e < 0) continue;
    const a = p[e],
      b = p[(e + 1) % p.length];
    let m = a[0] > b[0] ? e : (e + 1) % p.length;
    const M = p[m],
      T = [[x, y], [best, y], M],
      s = signedArea(T) > 0 ? 1 : -1;
    let ang = Infinity;
    p.forEach((q, i) => {
      if (i === m || q[0] < x) return;
      const c = (u, v, w) => ((v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0])) * s;
      if (c(T[0], T[1], q) >= 0 && c(T[1], T[2], q) >= 0 && c(T[2], T[0], q) >= 0) {
        const g = Math.abs(q[1] - y) / Math.max(1e-9, q[0] - x);
        const u = p[(i + p.length - 1) % p.length],
          w = p[(i + 1) % p.length],
          ok =
            (w[0] - q[0]) * (y - q[1]) - (w[1] - q[1]) * (x - q[0]) >= 0 ||
            (q[0] - u[0]) * (y - q[1]) - (q[1] - u[1]) * (x - q[0]) >= 0;
        if (ok && g < ang) {
          ang = g;
          m = i;
        }
      }
    });
    p = [...p.slice(0, m + 1), ...h.slice(k), ...h.slice(0, k + 1), ...p.slice(m)];
  }
  return p;
}
/** Text as triangles, starting at x = 0; step = distance of two letters. Returns { tris, w }. */
export function text(s, t = 0.13, step = 0.74) {
  const tris = [];
  let x = 0;
  for (const c of s) {
    if (c !== ' ') for (const q of glyph(c, t)) tris.push(q.map((p) => [p[0] + x, p[1]]));
    x += c === ' ' ? step * 0.6 : step;
  }
  return { tris, w: Math.max(0, x - step + 0.6) };
}
