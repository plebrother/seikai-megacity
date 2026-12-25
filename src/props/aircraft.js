// Aircraft of the airport 霁海国际机场 (sizes in core/airport.js TYPES) in the colours of invented airlines, their landing gear as props of its own, helicopters, and the ground
// equipment of the apron. Front = +z, origin on the ground between the main wheels (aircraft), lod 0 near, 1 to 1.3 km, 2 to 4 km.
import { M } from '../../core/matids.js';
import { TYPES, FLEET } from '../../core/airport.js';
import { text } from '../../core/airport.font.js';
import { clipHalf, signedArea, triangulate } from '../../core/geo.js';
import { beam } from '../../core/buildkit.js';
const PI = Math.PI,
  W = 0xf6f7f5,
  GREY = 0xcfd6dc,
  DARK = 0x4a566c,
  METAL = 0xb9c4cc,
  GLASS = 0x4c6688,
  BELLY = 0xdde2e6,
  lerp = (a, b, t) => a + (b - a) * t;
const wave = (y0, a, h) => {
  const p = [];
  for (let i = 0; i <= 10; i++) p.push([i / 10, y0 + a * Math.sin(i * 0.62 - 0.6) + i * 0.03]);
  for (let i = 10; i >= 0; i--) p.push([i / 10, y0 + h + a * Math.sin(i * 0.62 - 0.6) + i * 0.03]);
  return p;
};
const disc = (x, y, r, n = 14) =>
    Array.from({ length: n }, (_, i) => [x + r * Math.cos((i / n) * 2 * PI), y + r * 1.0 * Math.sin((i / n) * 2 * PI)]),
  star = (x, y, r) =>
    Array.from({ length: 10 }, (_, i) => {
      const a = PI / 2 + (i * PI) / 5,
        q = i % 2 ? r * 0.42 : r;
      return [x + q * Math.cos(a), y + q * Math.sin(a)];
    });
/** Airlines: name on the fuselage, tail colour, tail pictures [hex, polygon] in fin units (x 0 front .. 1 rear, y 0 foot .. 1 top), line = band below the windows, low = lower half, rear = tail cone, eng = engines. */
const LINES = {
  sk: {
    name: 'SEIKAI',
    ink: 0x2f5fb8,
    tail: 0x2f6fd0,
    art: [
      [0x8ad2ee, wave(0.18, 0.07, 0.16)],
      [W, wave(0.44, 0.07, 0.09)],
      [0x6fbcec, wave(0.62, 0.06, 0.2)],
    ],
    line: 0x4faaec,
    eng: 0x2f6fd0,
    let: 0x8ad2ee,
  },
  ch: {
    name: 'CHIDORI',
    ink: 0xd8482c,
    tail: 0xe5522f,
    art: [
      [W, disc(0.52, 0.52, 0.27, 18)],
      [
        0xe5522f,
        [
          [0.33, 0.5],
          [0.5, 0.42],
          [0.7, 0.62],
          [0.52, 0.56],
          [0.46, 0.72],
          [0.43, 0.55],
        ],
      ],
    ],
    line: 0xe5522f,
    eng: W,
    let: 0xe5522f,
  },
  so: {
    name: 'SORA',
    ink: W,
    tail: 0x2bb0a4,
    art: [
      [0xf8d458, disc(0.5, 0.58, 0.22, 16)],
      [0x7fdccb, wave(0.12, 0.05, 0.18)],
    ],
    low: 0x46c0b2,
    side: 0x46c0b2,
    eng: 0xf8d458,
    let: 0xf8d458,
  },
  mo: {
    name: 'MOMIJI',
    ink: 0xd9702e,
    tail: 0xf08a3c,
    art: [
      [
        0xe5522f,
        [
          [-0.1, -0.1],
          [0.9, -0.1],
          [0.35, 1.1],
          [-0.1, 1.1],
        ],
      ],
      [0xfbe3b8, star(0.55, 0.52, 0.25)],
    ],
    low: 0xf4c493,
    eng: 0xe5522f,
    let: 0xf08a3c,
  },
  ho: {
    name: 'HOKUSHIN',
    ink: 0x2e4478,
    tail: 0x33497f,
    art: [
      [0xf2c33c, star(0.52, 0.6, 0.23)],
      [
        0x6f8fc8,
        [
          [-0.1, 0.02],
          [1.1, 0.2],
          [1.1, 0.3],
          [-0.1, 0.12],
        ],
      ],
    ],
    line: 0xc9a94e,
    eng: 0x33497f,
    body: 0xf3efe4,
    let: 0xf2c33c,
  },
  yu: {
    name: 'YUKUMO',
    ink: 0x7b5cb8,
    tail: 0x8e6fc8,
    art: [
      [0xf7c6d6, [...disc(0.35, 0.45, 0.13, 12)]],
      [0xfbe0e8, disc(0.62, 0.62, 0.18, 14)],
      [0xf2a9c0, wave(0.05, 0.03, 0.14)],
    ],
    line: 0xb99be4,
    eng: 0x8e6fc8,
    let: 0xf7c6d6,
  },
  sh: {
    name: 'SHIRASAGI',
    ink: 0x3f8a5e,
    tail: 0x5ba35a,
    art: [
      [
        W,
        [
          [0.12, 0.2],
          [0.4, 0.42],
          [0.8, 0.5],
          [0.52, 0.58],
          [0.44, 0.84],
          [0.34, 0.54],
        ],
      ],
    ],
    line: 0x8cc66e,
    eng: 0x5ba35a,
    let: 0x8cc66e,
  },
  kz: {
    name: 'ENYO',
    ink: 0x33497f,
    tail: 0x3d5a94,
    art: [
      [
        0xf2c33c,
        [
          [-0.1, 0.1],
          [1.1, 0.55],
          [1.1, 0.78],
          [-0.1, 0.33],
        ],
      ],
    ],
    line: 0xf2c33c,
    low: 0xc3ced8,
    eng: 0x3d5a94,
    cargo: 1,
    let: 0xf2c33c,
  },
  hk: {
    name: 'HAYATE',
    ink: 0xd8482c,
    tail: 0xf2b92e,
    art: [
      [
        0xe5522f,
        [
          [-0.1, 0.55],
          [0.9, 0.3],
          [0.9, 0.42],
          [-0.1, 0.72],
        ],
      ],
      [
        0xe5522f,
        [
          [-0.1, 0.25],
          [0.9, 0.02],
          [0.9, 0.14],
          [-0.1, 0.42],
        ],
      ],
    ],
    low: 0xf6cf5c,
    side: 0xf6cf5c,
    eng: 0xe5522f,
    cargo: 1,
    let: 0xe5522f,
  },
  a: {
    ink: 0x33497f,
    tail: 0xf2efe6,
    art: [
      [
        0x4a6fae,
        [
          [-0.1, 0.2],
          [1.1, 0.5],
          [1.1, 0.75],
          [-0.1, 0.45],
        ],
      ],
    ],
    line: 0x4a6fae,
    eng: W,
    let: 0x4a6fae,
  },
  b: {
    ink: 0x8c5f4e,
    tail: 0x8a3f3a,
    art: [
      [
        0xe2b86a,
        [
          [-0.1, 0.42],
          [1.1, 0.62],
          [1.1, 0.7],
          [-0.1, 0.5],
        ],
      ],
    ],
    line: 0x9c5248,
    eng: 0xe9e4d8,
    let: 0xe2b86a,
  },
};

/** Lofted body. st: stations [z, half width, height above the middle, depth below it, height of the middle], tail to nose. n facets, one of them centred on the horizontal. paint(deg, zm, k) -> [hex, material, bays] of a facet. */
function loft(mb, st, n, paint, capTail = true) {
  const A = Array.from({ length: n }, (_, j) => ((j - 0.5) / n) * 2 * PI),
    P = (s, a) => {
      const c = Math.cos(a),
        q = Math.sin(a);
      return [s[1] * c, s[4] + (q > 0 ? s[2] : s[3]) * q, s[0]];
    };
  for (let k = 0; k + 1 < st.length; k++) {
    const s = st[k],
      t = st[k + 1],
      dr = (s[2] + s[3] + 2 * s[1] - t[2] - t[3] - 2 * t[1]) / 4 / Math.max(0.05, t[0] - s[0]);
    for (let j = 0; j < n; j++) {
      const a = A[j],
        b = A[(j + 1) % n],
        deg = Math.round((((a + PI / n) * 180) / PI + 360) % 360),
        [hex, mat = M.PLAIN, bays] = paint(deg, (s[0] + t[0]) / 2, k);
      mb.use(hex, mat, bays ? 9 : 0, bays ? 9 : 0);
      const N = (q) => [Math.cos(q), Math.sin(q), dr],
        [p0, p1, p2, p3] = [P(s, a), P(t, a), P(t, b), P(s, b)],
        na = N(a),
        nb = N(b),
        v = bays ? 1 : 0;
      const i = mb.v(...p0, ...na, 0, 0),
        i1 = mb.v(...p1, ...na, bays || 0, 0),
        i2 = mb.v(...p2, ...nb, bays || 0, v),
        i3 = mb.v(...p3, ...nb, 0, v);
      if (t[1] > 0.02) mb.i3(i, i2, i1);
      if (s[1] > 0.02) mb.i3(i, i3, i2);
    }
  }
  if (capTail && st[0][1] > 0.02) {
    const s = st[0];
    mb.use(DARK);
    const c = mb.v(0, s[4], s[0], 0, 0, -1);
    const r = A.map((a) => mb.v(...P(s, a), 0, 0, -1));
    for (let j = 0; j < n; j++) mb.i3(c, r[(j + 1) % n], r[j]);
  }
}
/** Wing, tailplane or fin through sections [span, height, leading edge z, chord, thickness]; s = side (1 = +x). up: the span goes along y (fin). */
const PROF = [
    [0, 0],
    [0.1, 0.5],
    [0.4, 0.62],
    [1, 0.04],
    [1, -0.04],
    [0.45, -0.34],
    [0.1, -0.34],
  ],
  PLAIN = [
    [0, 0],
    [0.3, 0.5],
    [1, 0],
    [0.3, -0.5],
  ];
function foil(mb, S, s, hex, { prof = PROF, up = false, tip = true, under = hex } = {}) {
  const P = (q, p) => {
      const o = q[4] * p[1],
        z = q[2] - q[3] * p[0];
      return up ? [s * o, q[1], z] : [s * q[0], q[1] + o, z];
    },
    n = prof.length,
    f = up ? -1 : 1,
    put = (a, b, c, d) => (s * f > 0 ? mb.quad(a, b, c, d) : mb.quad(b, a, d, c));
  for (let k = 0; k + 1 < S.length; k++)
    for (let j = 0; j < n; j++) {
      const p = prof[j],
        q = prof[(j + 1) % n];
      if (Math.abs(p[1] - q[1]) < 0.09 && p[0] === q[0]) continue;
      mb.color(p[1] + q[1] < 0 ? under : hex);
      put(P(S[k], p), P(S[k + 1], p), P(S[k + 1], q), P(S[k], q));
    }
  if (tip) {
    const L = S[S.length - 1],
      R = prof.map((p) => P(L, p));
    mb.color(hex);
    for (const [a, b, c] of triangulate(prof)) s * f > 0 ? mb.tri(R[a], R[b], R[c]) : mb.tri(R[a], R[c], R[b]);
  }
}
/** Engine: nacelle from z1 (intake) back to z0. */
function engine(mb, x, y, z0, z1, r, hex, lod, hub = METAL) {
  if (lod === 2) return;
  const n = lod ? 6 : 14,
    L = z1 - z0,
    ring = (a, b, c, nz) => {
      const base = mb.nv;
      mb.color(c);
      for (let i = 0; i <= n; i++) {
        const q = (i / n) * 2 * PI,
          u = Math.cos(q),
          v = Math.sin(q);
        mb.v(x + u * a[1], y + v * a[1], a[0], u * (nz < 0 ? -1 : 1), v * (nz < 0 ? -1 : 1), 0);
        mb.v(x + u * b[1], y + v * b[1], b[0], u * (nz < 0 ? -1 : 1), v * (nz < 0 ? -1 : 1), 0);
      }
      for (let i = 0; i < n; i++) {
        const k = base + i * 2;
        nz < 0
          ? (mb.i3(k, k + 1, k + 2), mb.i3(k + 1, k + 3, k + 2))
          : (mb.i3(k, k + 2, k + 1), mb.i3(k + 1, k + 2, k + 3));
      }
    };
  const face = (z, r1, c, s) => {
    mb.color(c);
    const o = mb.v(x, y, z, 0, 0, s),
      b = mb.nv;
    for (let i = 0; i <= n; i++) {
      const q = (i / n) * 2 * PI;
      mb.v(x + Math.cos(q) * r1, y + Math.sin(q) * r1, z, 0, 0, s);
    }
    for (let i = 0; i < n; i++) s > 0 ? mb.i3(o, b + i, b + i + 1) : mb.i3(o, b + i + 1, b + i);
  };
  mb.mat(M.PLAIN);
  if (lod) {
    ring([z0, r * 0.62], [z1, r], hex, 1);
    face(z1, r, DARK, 1);
    return;
  }
  ring([z0 + L * 0.28, r * 0.86], [z0 + L * 0.62, r], hex, 1);
  ring([z0 + L * 0.62, r], [z1 - L * 0.07, r * 0.96], hex, 1);
  ring([z1 - L * 0.07, r * 0.96], [z1, r * 0.86], METAL, 1);
  ring([z1, r * 0.86], [z1 - L * 0.16, r * 0.78], GREY, -1);
  face(z1 - L * 0.16, r * 0.78, DARK, 1);
  mb.color(hub);
  const o = mb.v(x, y, z1 - L * 0.02, 0, 0, 1),
    b = mb.nv;
  for (let i = 0; i <= 8; i++) {
    const q = (i / 8) * 2 * PI;
    mb.v(x + Math.cos(q) * r * 0.26, y + Math.sin(q) * r * 0.26, z1 - L * 0.159, Math.cos(q), Math.sin(q), 0.6);
  }
  for (let i = 0; i < 8; i++) mb.i3(o, b + i, b + i + 1);
  face(z0 + L * 0.28, r * 0.86, DARK, -1);
  ring([z0, r * 0.4], [z0 + L * 0.279, r * 0.62], METAL, 1);
  face(z0, r * 0.4, DARK, -1);
}
const conv = (p, q) => {
  let r = signedArea(p) < 0 ? p.slice().reverse() : p;
  const c = signedArea(q) < 0 ? q.slice().reverse() : q;
  for (let i = 0; i < c.length && r.length > 2; i++) {
    const a = c[i],
      b = c[(i + 1) % c.length];
    r = clipHalf(r, a[0], a[1], -(b[1] - a[1]), b[0] - a[0]);
  }
  return r;
};
/** Fin with the picture of the airline on both sides. F: [z of the front foot, z of the rear foot, z front top, z rear top, y foot, y top, thickness]. */
function fin(mb, F, a, lod) {
  const [z0, z1, z2, z3, y0, y1, th] = F,
    q = [
      [z0, y0],
      [z1, y0],
      [z3, y1],
      [z2, y1],
    ],
    h = th / 2;
  mb.use(a.tail);
  if (lod === 2) {
    mb.tri([0.05, y0, z0], [0.05, y0, z1], [0.05, y1, z3])
      .tri([0.05, y0, z0], [0.05, y1, z3], [0.05, y1, z2])
      .tri([-0.05, y0, z1], [-0.05, y0, z0], [-0.05, y1, z3])
      .tri([-0.05, y0, z0], [-0.05, y1, z2], [-0.05, y1, z3]);
    return;
  }
  const e = (z0 - z1) * 0.09,
    I = [
      [z0 - e, y0],
      [z1 + e, y0],
      [z3 + e * 0.6, y1],
      [z2 - e * 0.6, y1],
    ];
  for (const s of [1, -1]) {
    const Q = (a1, b, c, d) => (s > 0 ? mb.quad(a1, b, c, d) : mb.quad(b, a1, d, c)),
      X = (p, x) => [s * x, p[1], p[0]];
    Q(X(I[0], h), X(I[1], h), X(I[2], h), X(I[3], h));
    Q(X(q[0], 0), X(I[0], h), X(I[3], h), X(q[3], 0));
    Q(X(I[1], h), X(q[1], 0), X(q[2], 0), X(I[2], h));
    let k = 0;
    for (const [hex, p0] of lod ? a.art.slice(0, 2) : a.art) {
      k++;
      const p = lod && p0.length > 12 ? p0.filter((_, i) => i % (p0.length > 20 ? 5 : 2) === 0) : p0;
      const map = p.map(([x, y]) => {
          const t = Math.max(-0.2, Math.min(1.2, y)),
            f = lerp(I[0][0], I[3][0], t),
            r = lerp(I[1][0], I[2][0], t);
          return [lerp(f, r, x), lerp(y0, y1, y)];
        }),
        c = conv(map, I);
      if (c.length < 3) continue;
      mb.color(hex);
      const x = h + (lod ? 0.1 : 0.035) * k;
      for (const [i, j, l] of triangulate(c)) {
        const T = [c[i], c[j], c[l]].map((m) => X(m, x)),
          pos = signedArea([c[i], c[j], c[l]]) > 0;
        pos === s > 0 ? mb.tri(T[0], T[2], T[1]) : mb.tri(...T);
      }
    }
  }
  mb.color(a.tail).quad([h, y1, z2 - e * 0.6], [h, y1, z3 + e * 0.6], [-h, y1, z3 + e * 0.6], [-h, y1, z2 - e * 0.6]);
}
/** r radius, cy height of the middle, nl / tl lengths of nose and tail cone, wing: sections, eng: [x, y, z0, z1, r], fin, stab */
const SP = {
  nb: {
    r: 1.98,
    cy: 3.75,
    nl: 5.4,
    tl: 11.5,
    wing: [
      [1.5, 2.75, 6.2, 8.2, 1.05],
      [6.4, 3.05, 3.3, 4.9, 0.7],
      [16.4, 3.75, -1.9, 1.75, 0.3],
      [17.5, 4.5, -2.9, 1.2, 0.2],
      [17.9, 6.1, -3.9, 0.7, 0.12],
    ],
    eng: [[5.75, 1.72, 2.9, 7.6, 1.12]],
    fin: [-13.2, -19.6, -18.7, -20.7, 5.2, 11.8, 0.42],
    stab: [
      [0.9, 4.6, -15.6, 4, 0.45],
      [6.2, 5.2, -18.9, 1.5, 0.2],
    ],
    bays: 26,
  },
  wb: {
    r: 2.86,
    cy: 5.35,
    nl: 7.6,
    tl: 18.5,
    wing: [
      [2.2, 3.9, 13.4, 13.2, 1.7],
      [9.6, 4.5, 8.2, 8, 1.05],
      [26.5, 6.4, -1.9, 2.6, 0.42],
      [29.2, 7.2, -4.2, 1.6, 0.3],
      [30.1, 8.5, -5.8, 0.9, 0.16],
    ],
    eng: [[9.7, 2.75, 6.6, 13.4, 1.72]],
    fin: [-21.2, -31.4, -29.6, -33.2, 7.5, 17.1, 0.62],
    stab: [
      [1.5, 6.4, -24.6, 6.6, 0.7],
      [9.8, 7.3, -30.2, 2.2, 0.28],
    ],
    bays: 44,
  },
  wl: {
    r: 3.08,
    cy: 5.6,
    nl: 8.2,
    tl: 20,
    wing: [
      [2.4, 4.1, 15.2, 14.6, 1.85],
      [10.2, 4.8, 9.6, 8.8, 1.15],
      [29.6, 7.1, -2.6, 2.6, 0.42],
      [32.3, 7.9, -5.6, 1, 0.2],
    ],
    eng: [[10, 2.9, 8, 15.6, 1.98]],
    fin: [-24.4, -35.6, -33.6, -37.7, 8, 18.6, 0.66],
    stab: [
      [1.6, 6.6, -28.2, 7.2, 0.75],
      [10.7, 7.7, -34.4, 2.4, 0.3],
    ],
    bays: 54,
  },
  jb: {
    r: 3.25,
    cy: 5.7,
    nl: 8.6,
    tl: 19,
    hump: [6, 1.75],
    wing: [
      [2.5, 4.2, 14.4, 14.4, 1.9],
      [11.6, 5, 7.4, 8.4, 1.1],
      [29.6, 7.2, -6.4, 3, 0.45],
      [31.6, 8, -8.6, 1.9, 0.3],
      [32.1, 9.7, -10.2, 0.9, 0.16],
    ],
    eng: [
      [11.6, 2.75, 6.6, 12.4, 1.35],
      [20.6, 3.7, -1.4, 4.4, 1.35],
    ],
    fin: [-23.4, -35.4, -33.2, -37.4, 8.2, 19.5, 0.7],
    stab: [
      [1.6, 6.8, -26.6, 7.6, 0.75],
      [11, 7.9, -33.4, 2.5, 0.3],
    ],
    bays: 48,
  },
  tp: {
    r: 1.42,
    cy: 2.35,
    nl: 3.6,
    tl: 8.6,
    wing: [
      [0.1, 3.86, 1.6, 2.6, 0.45],
      [4.4, 3.88, 1.6, 2.6, 0.42],
      [13.4, 4.12, 0.7, 1.35, 0.2],
    ],
    prop: [4.1, 3.5, -1.8, 3.4, 0.62],
    fin: [-9.6, -14.2, -12.4, -14.8, 3.2, 7.3, 0.34],
    stab: [
      [0.08, 7.42, -12, 2.4, 0.24],
      [3.7, 7.42, -12.9, 1.3, 0.14],
    ],
    bays: 18,
  },
  bj: {
    r: 1.12,
    cy: 1.95,
    nl: 3.4,
    tl: 6.2,
    wing: [
      [0.8, 1.4, 1.6, 4.4, 0.42],
      [3.4, 1.62, -0.9, 2.4, 0.28],
      [9.3, 2.15, -4.1, 0.9, 0.12],
      [9.9, 3.3, -5.2, 0.5, 0.08],
    ],
    eng: [[1.98, 2.5, -7.2, -3.2, 0.62]],
    fin: [-4.8, -8.6, -8.2, -10.1, 2.8, 6.3, 0.26],
    stab: [
      [0.05, 6.42, -7.9, 2.2, 0.2],
      [3.7, 6.42, -9.3, 0.9, 0.1],
    ],
    bays: 9,
  },
};
function plane(ty, al, mb, lod) {
  const s = SP[ty],
    t = TYPES[ty],
    a = LINES[al],
    z1 = t.nose,
    z0 = z1 - t.len,
    { r, cy } = s,
    body = a.body || W,
    hump = s.hump,
    top = (z) => (hump && z > hump[0] - 5 ? r + hump[1] * Math.min(1, Math.max(0, (z - hump[0] + 5) / 5)) : r);
  // fuselage: tail cone with a rising underside, tube, nose
  const tail = z0 + s.tl,
    nose = z1 - s.nl,
    st = [],
    T1 = lod === 2 ? [0, 1] : lod ? (hump ? [0, 1] : [0, 0.45, 1]) : [0, 0.12, 0.3, 0.52, 0.76, 1],
    N1 = lod === 2 ? [1] : lod ? [0.55, 1] : [0.2, 0.38, 0.52, 0.66, 0.8, 0.91, 0.975, 1];
  for (const k of T1) {
    const f = lerp(0.09, 1, Math.sin((k * PI) / 2) ** 0.92);
    st.push([lerp(z0, tail, k), r * f, r * lerp(0.13, 1, f), r * f, cy + (1 - f) * r * 0.72]);
  }
  const mid = lod === 2 ? [] : hump ? (lod ? [hump[0] - 1] : [hump[0] - 5, hump[0] - 2.5, hump[0]]) : [];
  for (const z of mid) st.push([z, r, top(z), r, cy]);
  st.push([nose, r, top(nose), r, cy]);
  for (const k of N1) {
    const f = Math.sqrt(Math.max(0, 1 - k ** 2.15)),
      fw = Math.max(k === 1 ? (lod === 2 ? 0.3 : 0) : 0, f),
      tp = hump ? lerp(top(nose), r * 0.95, Math.min(1, k * 1.15)) : r;
    st.push([
      lerp(nose, z1, k),
      r * fw,
      tp * Math.max(0, 1 - k ** (hump ? 2.3 : 1.75)) ** 0.62 + (k === 1 && lod === 2 ? 0.3 : 0),
      r * fw,
      cy - r * 0.12 * k * k,
    ]);
  }
  const wz0 = tail - s.tl * 0.12,
    wz1 = nose,
    cab = (z) => z > wz0 && z < wz1,
    nn = lod === 2 ? 4 : lod ? 8 : 16,
    zc = z1 - s.nl * 0.62,
    ck0 = z1 - s.nl * 0.36,
    ck1 = z1 - s.nl * (hump ? 0.17 : 0.18);
  void zc;
  loft(
    mb,
    st,
    nn,
    (deg, z, k) => {
      const el = deg > 180 ? deg - 360 : deg,
        ab = el > 90 ? 180 - el : el < -90 ? -180 - el : el; // height angle of the facet, -90 belly .. 90 top
      if (a.tail && z < z0 + s.tl * 0.5 && lod < 2)
        return [a.side ? a.side : lerpHex(a.tail, body, z < z0 + s.tl * 0.32 ? 0 : 0)];
      if (!lod && z > ck0 && z < ck1 && ab > (hump ? 60 : 20) && ab < (hump ? 85 : 62)) return [GLASS, M.GLASS];
      if (lod === 1 && k === st.length - 2 - 0 && ab > 30 && ab < 80 && z > nose) return [GLASS, M.GLASS];
      if (lod < 2 && Math.abs(ab - (lod ? 45 : 22.5)) < 3 && cab(z) && !a.cargo && lod === 0) {
        const p = st[k],
          q = st[k + 1];
        return [a.side || body, M.WIN_PUNCHED, Math.max(1, Math.round((q[0] - p[0]) / ((nose - wz0) / s.bays)))];
      }
      if (ab < -30) return [a.low || BELLY];
      if (ab < 10)
        return [a.line && ab > -30 && cab(z) ? (ab < -10 ? a.line : body) : a.low && ab < -5 ? a.low : a.side || body];
      return [a.side && ab < 50 ? a.side : body];
    },
    lod < 2,
  );
  if (hump && !lod && !a.cargo)
    for (const x of [1, -1]) {
      const y = cy + r + 0.55,
        n = 14;
      mb.use(body, M.WIN_PUNCHED, 9, 9);
      const X = r * 0.86 + 0.04,
        zz = [hump[0] + 1, nose - 0.4];
      x > 0
        ? mb.quad(
            [X, y - 0.45, zz[1]],
            [X, y - 0.45, zz[0]],
            [X - 0.28, y + 0.45, zz[0]],
            [X - 0.28, y + 0.45, zz[1]],
            [
              [0, 0],
              [n, 0],
              [n, 1],
              [0, 1],
            ],
          )
        : mb.quad(
            [-X, y - 0.45, zz[0]],
            [-X, y - 0.45, zz[1]],
            [-X + 0.28, y + 0.45, zz[1]],
            [-X + 0.28, y + 0.45, zz[0]],
            [
              [0, 0],
              [n, 0],
              [n, 1],
              [0, 1],
            ],
          );
    }
  // wings, tailplane, fin
  const tipHex = a.let || a.tail,
    cut = (S) =>
      lod === 2 ? [S[0], S[Math.min(S.length - 1, 2)]] : lod ? S.filter((_, i) => i < 3 || i === S.length - 1) : S,
    pr = lod ? PLAIN : PROF;
  for (const x of [1, -1]) {
    const S = cut(s.wing),
      n = s.wing.length > 3 && lod < 2 ? S.length - 1 : S.length;
    mb.use(GREY, M.PLAIN);
    if (lod === 2) {
      const [p, q] = S,
        P = (o, k) => [x * o[0], o[1], o[2] - o[3] * k],
        A = P(p, 0),
        B = P(q, 0),
        C = P(q, 1),
        D = P(p, 1);
      x > 0 ? mb.quad(A, B, C, D) : mb.quad(B, A, D, C);
      mb.color(0xbcc6ce);
      x > 0 ? mb.quad(B, A, D, C) : mb.quad(A, B, C, D);
      const [e, f] = s.stab,
        E = P(e, 0),
        G = P(f, 0),
        H = P(f, 1),
        K = P(e, 1);
      mb.color(GREY);
      x > 0 ? mb.quad(E, G, H, K) : mb.quad(G, E, K, H);
      continue; // from below nobody sees the small tailplane at this distance
    }
    foil(mb, S.slice(0, n), x, 0xdbe1e6, { prof: pr, tip: n === S.length, under: 0xc3ccd4 });
    if (n < S.length) foil(mb, S.slice(n - 1), x, tipHex, { prof: pr });
    foil(mb, s.stab, x, 0xe3e8ec, { prof: PLAIN, under: 0xcbd3da });
    if (!lod && ty !== 'bj' && ty !== 'tp')
      for (const [u, len] of [
        [s.wing[1][0] * 0.82, 0.75],
        [lerp(s.wing[1][0], s.wing[2][0], 0.3), 0.6],
        [lerp(s.wing[1][0], s.wing[2][0], 0.62), 0.5],
      ]) {
        const k = u < s.wing[1][0] ? [0, 1] : [1, 2],
          A = s.wing[k[0]],
          B = s.wing[k[1]],
          f = (u - A[0]) / (B[0] - A[0]),
          y = lerp(A[1], B[1], f),
          ze = lerp(A[2] - A[3], B[2] - B[3], f),
          h = (r * 0.12 * len) / 0.6;
        mb.use(0xcfd6dc, M.PLAIN).box(
          x * u - 0.14 * r * 0.5,
          y - h * 2.4,
          ze - r * 0.35,
          x * u + 0.14 * r * 0.5,
          y - h * 0.9,
          ze + r * len * 1.3,
          'xXyzZ',
        );
      }
    for (const [ex, ey, e0, e1, er] of s.eng || []) {
      engine(mb, x * ex, ey, e0, e1, er, a.eng, lod);
      mb.use(0xd3dade, M.PLAIN);
      if (ty === 'bj') {
        if (!lod)
          mb.box(
            Math.min(x * (r * 0.72), x * (ex - er * 0.9)),
            ey - 0.14,
            lerp(e0, e1, 0.35),
            Math.max(x * (r * 0.72), x * (ex - er * 0.9)),
            ey + 0.14,
            lerp(e0, e1, 0.8),
            'yYzZ',
          );
      } else if (!lod) {
        const i = ex < s.wing[1][0] ? 0 : 1,
          A = s.wing[i],
          B = s.wing[i + 1],
          f = (ex - A[0]) / (B[0] - A[0]),
          y = lerp(A[1], B[1], f),
          zl = lerp(A[2], B[2], f),
          w = er * 0.13;
        beam(
          mb,
          [x * ex, ey + er * 0.86, e1 - (e1 - e0) * 0.42],
          [x * ex, y - er * 0.42, zl - 1.4],
          w * 2,
          er * 0.75,
          false,
        );
      }
    }
    if (s.prop) {
      const [px, py, p0, p1, pr1] = s.prop;
      if (lod) mb.use(a.eng).box(x * px - pr1, py - pr1 * 1.1, p0, x * px + pr1, py + pr1 * 0.6, p1);
      else {
        mb.push().translate(x * px, 0, 0);
        loft(
          mb,
          [
            [p0, pr1 * 0.3, pr1 * 0.3, pr1 * 0.3, py + 0.1],
            [p0 + 1.6, pr1, pr1 * 0.9, pr1, py],
            [p1 - 1.2, pr1, pr1, pr1 * 1.15, py],
            [p1, pr1 * 0.62, pr1 * 0.62, pr1 * 0.62, py],
          ],
          10,
          () => [a.eng],
        );
        loft(
          mb,
          [
            [p1 + 0.005, 0.36, 0.36, 0.36, py],
            [p1 + 0.7, 0, 0, 0, py],
          ],
          8,
          () => [METAL],
          false,
        );
        mb.use(DARK, M.PLAIN);
        for (let i = 0; i < 6; i++) {
          const q = (i * PI) / 3 + 0.3,
            c = Math.cos(q),
            n1 = Math.sin(q);
          beam(mb, [c * 0.3, py + n1 * 0.3, p1 + 0.25], [c * 1.95, py + n1 * 1.95, p1 + 0.25], 0.22, 0.07);
        }
        mb.pop();
      }
    }
  }
  if (ty === 'tp' && !lod) mb.use(0xe3e8ec).cbox(0, cy + r * 0.93, 0.2, 1.7, 0.36, 3.4, 'xXzZ');
  fin(mb, s.fin, a, lod);
  if (lod) return;
  // wing box under the fuselage, doors, title, cockpit frame
  if (ty !== 'tp') {
    const b = s.wing[0];
    loft(
      mb,
      [
        [b[2] - b[3] - r * 1.1, 0.02, 0.02, 0.02, cy - r * 0.9],
        [b[2] - b[3], r * 0.86, r * 0.2, r * 0.5, cy - r * 0.66],
        [b[2] - r * 0.2, r * 0.86, r * 0.2, r * 0.5, cy - r * 0.66],
        [b[2] + r * 1.1, 0.02, 0.02, 0.02, cy - r * 0.9],
      ],
      10,
      () => [BELLY],
      false,
    );
  }
  const ap = r * Math.cos(PI / 16);
  if (a.name && ty !== 'bj') {
    const q = text(a.name, 0.16),
      h = r * 0.36,
      w = q.w * h * 1.12,
      zt = Math.min(nose - (ty === 'tp' ? 0.6 : 1.4) - (hump ? 9 : 0) - 0.4, nose - 1) - (hump ? 0 : 0);
    for (const x of [1, -1]) {
      const g = hump ? 45 : 45,
        c = Math.cos((g * PI) / 180),
        n = Math.sin((g * PI) / 180),
        P = ([u, v]) => {
          const d = (v - 0.5) * h,
            z = x > 0 ? zt - u * h * 1.12 : zt - w + u * h * 1.12;
          return [x * (c * (ap + 0.03) - n * d), cy + n * (ap + 0.03) + c * d, z];
        };
      mb.use(a.ink, M.PLAIN);
      for (const [i, j, k] of q.tris) mb.tri(P(i), P(j), P(k));
    }
  }
  if (ty !== 'bj')
    for (const x of [1, -1])
      for (const z of [nose - r * 0.2, lerp(tail, nose, 0.5) + r * 3, tail - r * 0.1 + 0.4]) {
        const X = ap + 0.03,
          h = r * 0.18,
          d = 0.42;
        mb.use(lerpHex(a.side || body, 0x8b99a8, 0.35), M.PLAIN);
        x > 0
          ? mb.quad([X, cy - h, z + d], [X, cy - h, z - d], [X, cy + h, z - d], [X, cy + h, z + d])
          : mb.quad([-X, cy - h, z - d], [-X, cy - h, z + d], [-X, cy + h, z + d], [-X, cy + h, z - d]);
      }
}
const lerpHex = (a, b, t) =>
  [16, 8, 0].reduce((o, s) => o | (Math.round(lerp((a >> s) & 255, (b >> s) & 255, t)) << s), 0);
SP.nl = {
  ...SP.nb,
  fin: [-16.3, -22.7, -21.8, -23.8, 5.2, 11.9, 0.42],
  stab: [
    [0.9, 4.6, -18.7, 4, 0.45],
    [6.2, 5.2, -22, 1.5, 0.2],
  ],
  bays: 33,
};
/** Landing gear: a prop of its own, so that aircraft in the air can leave it out. */
function gear(ty, mb, lod) {
  if (lod) {
    if (lod === 1) {
      mb.use(DARK);
      for (const [x, z, y] of [
        [0, TYPES[ty].ng, 1.6],
        [SP[ty].r * 1.2, 0, 1.8],
        [-SP[ty].r * 1.2, 0, 1.8],
      ])
        mb.cbox(x, 0, z, SP[ty].r * 0.4, y, SP[ty].r * 0.5, 'xXzZ');
    }
    return;
  }
  const s = SP[ty],
    k = s.r,
    big = k > 2.5,
    y = ty === 'tp' ? 1.35 : s.cy - k * 0.8,
    wheel = (x, z, r, w) => {
      mb.use(0x59647a, M.PLAIN)
        .push()
        .translate(x - w / 2, r, z)
        .rotateZ(-PI / 2);
      mb.cyl(0, 0, 0, r, w, 12, { capBottom: true });
      mb.pop();
      mb.use(METAL).push().translate(x, r, z);
      for (const q of [1, -1])
        mb.push()
          .translate(q * (w / 2 + 0.02), 0, 0)
          .rotateZ((-q * PI) / 2)
          .cyl(0, 0, 0, r * 0.45, 0.02, 8)
          .pop();
      mb.pop();
    };
  const nr = Math.max(0.3, k * 0.19),
    mr = Math.max(0.36, k * 0.23),
    X = ty === 'tp' ? 1.9 : ty === 'bj' ? 1.7 : k * 1.72;
  for (const q of [1, -1]) wheel(q * nr * 0.7, TYPES[ty].ng, nr, nr * 0.62);
  mb.use(0xe3e8ec, M.PLAIN).cyl(0, nr, TYPES[ty].ng, k * 0.06, y - nr + k * 0.2, 6, { cap: false });
  beam(mb, [0, nr * 1.8, TYPES[ty].ng], [0, y + k * 0.1, TYPES[ty].ng - k * 0.7], k * 0.06);
  for (const q of [1, -1]) {
    for (const z of big ? [-mr * 1.12, mr * 1.12] : [0])
      for (const e of [-1, 1]) wheel(q * X + e * mr * 0.72, z, mr, mr * 0.78);
    mb.use(0xe3e8ec, M.PLAIN);
    if (big) mb.box(q * X - 0.12, mr - 0.12, -mr * 1.1, q * X + 0.12, mr + 0.12, mr * 1.1);
    mb.cyl(q * X, mr, 0, k * 0.085, y - mr + k * 0.25, 7, { cap: false });
    beam(mb, [q * X, mr * 2, 0.02], [q * k * 0.7, y + k * 0.1, 0.02], k * 0.06);
  }
}
// ---------------------------------------------------------------------------------------------- helicopter
function heli(mb, lod, hex, two) {
  if (lod === 2) {
    mb.use(hex).box(-0.9, 0.7, -2, 0.9, 2.4, 3.6).box(-0.2, 1.7, -8.2, 0.2, 2.1, -2, 'xXyYz');
    return;
  }
  const n = lod ? 6 : 14;
  loft(
    mb,
    [
      [-3.1, 0.3, 0.3, 0.3, 2.15],
      [-2.2, 0.8, 0.62, 0.8, 1.85],
      [-1, 1.06, 0.85, 0.98, 1.65],
      [1.4, 1.08, 0.9, 0.98, 1.65],
      [2.5, 1.0, 0.75, 0.9, 1.55],
      [3.5, 0.68, 0.36, 0.62, 1.4],
      [4.3, 0.02, 0.02, 0.02, 1.25],
    ].filter((_, i) => !lod || i % 2 === 0),
    n,
    (deg, z) => {
      const el = deg > 180 ? deg - 360 : deg,
        ab = el > 90 ? 180 - el : el < -90 ? -180 - el : el;
      return z > 1.4 && z < 3.6 && ab > -12 && ab < 85
        ? [0x5e86b0, M.GLASS]
        : z > -1.2 && z < 1.5 && ab > 0 && ab < 40
          ? [0x6f96bd, M.GLASS]
          : ab < -20
            ? [two]
            : [hex];
    },
  );
  mb.use(hex, M.PLAIN);
  if (lod) {
    mb.box(-0.16, 1.95, -8, 0.16, 2.35, -2.6, 'xXyYz')
      .box(-0.06, 2.35, -8.2, 0.06, 3.5, -7.3)
      .box(-0.5, 2.5, -1.6, 0.5, 3.05, 1.1, 'xXYzZ');
    return;
  }
  loft(
    mb,
    [
      [-8.3, 0.12, 0.12, 0.12, 2.35],
      [-2.9, 0.29, 0.29, 0.29, 2.15],
    ],
    8,
    () => [hex],
  );
  mb.use(two, M.PLAIN);
  foil(
    mb,
    [
      [0, 2.42, -7.1, 1.1, 0.14],
      [0, 3.75, -7.9, 0.7, 0.1],
    ],
    1,
    two,
    { prof: PLAIN, up: true },
  );
  foil(
    mb,
    [
      [0, 2.42, -7.1, 1.1, 0.14],
      [0, 3.75, -7.9, 0.7, 0.1],
    ],
    -1,
    two,
    { prof: PLAIN, up: true, tip: false },
  );
  for (const s of [1, -1]) {
    foil(
      mb,
      [
        [0.2, 2.3, -6.3, 0.7, 0.08],
        [1.3, 2.3, -6.4, 0.55, 0.06],
      ],
      s,
      two,
      { prof: PLAIN },
    );
    mb.use(DARK, M.PLAIN).tube(
      [
        [s * 1.12, 0.35, 3.1],
        [s * 1.12, 0.09, 2.6],
        [s * 1.12, 0.09, -1.9],
      ],
      0.07,
      6,
    );
    for (const z of [1.5, -1]) beam(mb, [s * 1.12, 0.12, z], [s * 0.55, 0.85, z], 0.07);
  }
  mb.use(hex, M.PLAIN);
  loft(
    mb,
    [
      [-2.1, 0.22, 0.2, 0.05, 2.5],
      [-1.2, 0.55, 0.52, 0.1, 2.52],
      [0.7, 0.55, 0.5, 0.1, 2.5],
      [1.5, 0.05, 0.05, 0.05, 2.5],
    ],
    8,
    (d) => [d === 45 || d === 135 ? DARK : hex],
  );
  mb.use(METAL).cyl(0, 3, -0.3, 0.13, 0.42, 8);
  mb.use(DARK)
    .push()
    .translate(0.2, 3.1, -7.75)
    .rotateZ(-PI / 2)
    .cyl(0, 0, 0, 0.1, 0.16, 6)
    .pop();
}
const rotor = (mb, lod) => {
  mb.use(0x6a7488, M.PLAIN);
  if (lod < 2) mb.cyl(0, 0, 0, 0.28, 0.16, 6);
  for (let i = 0; i < 4; i++) {
    mb.push()
      .rotateY((i * PI) / 2)
      .box(-0.17, 0.05, 0.27, 0.17, 0.1, 5.4, 'xXyYZ')
      .pop();
  }
};
// ---------------------------------------------------------------------------------------------- ground equipment
const wheels = (mb, x, zs, r = 0.35) => {
  mb.use(0x4a566c, M.PLAIN);
  for (const z of zs)
    for (const s of [1, -1])
      mb.push()
        .translate(s > 0 ? x - 0.1 : -x - 0.14, r, z)
        .rotateZ(-PI / 2)
        .cyl(0, 0, 0, r, 0.24, 8, { capBottom: true })
        .pop();
};
const cab = (mb, x0, x1, y, z0, z1, hex) => {
  mb.use(hex, M.PLAIN)
    .box(x0, y, z0, x1, y + 0.85, z1)
    .use(0x6f96bd, M.GLASS)
    .box(x0 + 0.08, y + 0.85, z0 + 0.1, x1 - 0.08, y + 1.5, z1 - 0.22, 'xXzZ')
    .use(hex)
    .box(x0, y + 1.5, z0, x1, y + 1.62, z1 - 0.12, 'xXyYzZ');
};
const uld = (mb, x, y, z, hex, f = 'xXYzZ') => {
  mb.use(hex, M.METAL_PANEL).box(x - 0.95, y, z - 0.8, x + 0.95, y + 1.55, z + 0.8, f);
};
const GSE = {
  gse_dolly: (mb, lod, rng) => {
    for (let i = 0; i < 4; i++) {
      const z = 4.6 - i * 3.1;
      if (lod) {
        mb.use(0xc9d6e2).box(-0.95, 0.5, z - 1.3, 0.95, 2, z + 1.3);
        continue;
      }
      mb.use(0x7f93a8, M.PLAIN).box(-0.9, 0.42, z - 1.25, 0.9, 0.55, z + 1.25, 'xXyYzZ');
      wheels(mb, 0.92, [z - 0.8, z + 0.8], 0.24);
      mb.use(DARK).box(-0.05, 0.44, z + 1.25, 0.05, 0.52, z + 1.85, 'xXyYZ');
      if (rng.chance(0.75)) {
        mb.use(rng.pick([0xe5522f, 0x4faaec, 0x59647a, 0xf2c33c, 0x8cc66e]), M.PLAIN).box(
          -0.7,
          0.56,
          z - 1.1,
          0.55,
          1.05,
          z - 0.2,
        );
        mb.use(rng.pick([0x7f93a8, 0xb9795a, 0x2f6fd0, 0xd9d4cc]), M.PLAIN).box(
          -0.55,
          0.56,
          z - 0.1,
          0.7,
          1.2,
          z + 1.05,
        );
      }
      mb.use(0xe9edf0).box(-0.9, 1.75, z - 1.25, 0.9, 1.81, z + 1.25, 'xXyYzZ');
      for (const s of [1, -1])
        for (const e of [1, -1])
          mb.box(s * 0.85 - 0.03, 0.55, z + e * 1.2 - 0.03, s * 0.85 + 0.03, 1.75, z + e * 1.2 + 0.03, 'xXzZ');
    }
  },
  gse_uld: (mb, lod, rng) => {
    for (let i = 0; i < 4; i++) {
      const z = 3.5 - i * 2.2;
      if (lod) {
        mb.use(0xd3dade).box(-0.95, 0.4, z - 0.85, 0.95, 2.05, z + 0.85);
        continue;
      }
      mb.use(0xf2c33c, M.PLAIN).box(-1.05, 0.38, z - 0.95, 1.05, 0.5, z + 0.95, 'xXyYzZ');
      wheels(mb, 0.98, [z - 0.55, z + 0.55], 0.2);
      uld(mb, 0, 0.51, z, rng.pick([0xdfe5ea, 0xcfd8df, 0xe5e9ec, 0x9fc4e4]));
    }
  },
  gse_loader: (mb, lod) => {
    mb.use(0xf4f4ee, M.PLAIN).box(-1.7, 0.5, -4.2, 1.7, 1.1, 3.4, 'xXyYzZ');
    if (lod) {
      mb.box(-1.6, 4.2, -3.8, 1.6, 4.5, 4.2, 'xXyYzZ');
      return;
    }
    wheels(mb, 1.62, [-3, 2.2], 0.42);
    for (const s of [1, -1]) {
      mb.use(0x7f93a8);
      beam(mb, [s * 1.3, 1.1, -3.4], [s * 1.3, 4.18, 3], 0.18, 0.22);
      beam(mb, [s * 1.08, 1.1, 3], [s * 1.08, 4.18, -3.4], 0.18, 0.22);
    }
    mb.use(0xe3e8ec).box(-1.6, 4.2, -3.8, 1.6, 4.5, 4.4, 'xXyYzZ');
    mb.use(0xb9c4cc);
    for (let i = 0; i < 9; i++) mb.box(-1.4, 4.5, -3.5 + i * 0.85, 1.4, 4.56, -3.2 + i * 0.85);
    mb.use(0xf2c33c);
    for (const s of [1, -1]) mb.box(s * 1.56 - 0.04, 4.5, -3.8, s * 1.56 + 0.04, 5.4, 2, 'xXYzZ');
    uld(mb, 0, 4.57, -1.6, 0xdfe5ea);
  },
  gse_belt: (mb, lod) => {
    mb.use(0xf4f4ee, M.PLAIN).box(-0.95, 0.4, -3.4, 0.95, 0.95, 1.8, 'xXyYzZ');
    if (!lod) wheels(mb, 0.92, [-2.5, 1], 0.34);
    beam(mb.use(0x59647a), [0.3, 1.1, -4], [0.3, 2.9, 4], 0.75, 0.14);
    if (lod) return;
    mb.use(0xf2c33c);
    for (const x of [-0.12, 0.72]) beam(mb, [x, 1.28, -4], [x, 3.08, 4], 0.06, 0.12);
    mb.use(0xf4f4ee).box(-0.9, 0.95, -0.6, -0.25, 1.6, 0.4);
    mb.use(0xb9795a).push().translate(0.3, 2.2, 0.6).rotateX(-0.22).box(-0.3, 0, -0.4, 0.3, 0.42, 0.4).pop();
  },
  gse_stairs: (mb, lod) => {
    mb.use(0xf4f4ee, M.PLAIN).box(-1.05, 0.45, -3.6, 1.05, 0.95, 2.4, 'xXyYzZ');
    if (lod) {
      beam(mb, [0, 1, -3.4], [0, 3.4, 2.2], 1.6, 0.2);
      return;
    }
    wheels(mb, 1, [-2.6, 1.4], 0.36);
    cab(mb, -1.02, 1.02, 0.96, 1.2, 2.4, 0x4faaec);
    const n = 13;
    mb.use(0xdfe5ea);
    for (let i = 0; i < n; i++)
      mb.box(-0.8, 1.1 + i * 0.2, -4.4 + i * 0.36, 0.8, 1.28 + i * 0.2, -4.02 + i * 0.36, 'xXyYzZ');
    mb.box(-0.95, 3.55, 0.35, 0.95, 3.7, 2.4, 'xXyYzZ');
    mb.use(0x7f93a8);
    for (const s of [1, -1]) {
      beam(mb, [s * 0.88, 1.9, -4.3], [s * 0.88, 4.7, 0.4], 0.06, 0.08);
      mb.box(s * 0.88 - 0.04, 3.7, 0.36, s * 0.88 + 0.04, 4.72, 0.44, 'xXzZ')
        .box(s * 0.88 - 0.04, 3.7, 2.2, s * 0.88 + 0.04, 4.72, 2.28)
        .box(s * 0.7 - 0.05, 0.96, 0.6, s * 0.7 + 0.05, 3.54, 0.7, 'xXzZ');
      beam(mb, [s * 0.88, 4.68, 0.45], [s * 0.88, 4.68, 2.2], 0.06, 0.08);
    }
  },
  gse_cater: (mb, lod) => {
    mb.use(0xe3e8ec, M.PLAIN).box(-1.15, 0.55, -3.6, 1.15, 0.85, 3.2, 'xXyYzZ');
    mb.use(0xf4f4ee, M.METAL_PANEL).box(-1.2, 3.2, -3.5, 1.2, 5.4, 2.1, 'xXyYzZ');
    if (lod) return;
    wheels(mb, 1.1, [-2.4, 2.4], 0.46);
    cab(mb, -1.1, 1.1, 0.86, 2.2, 3.9, 0xf4f4ee);
    for (const s of [1, -1]) {
      mb.use(0x7f93a8);
      beam(mb, [s * 0.95, 0.9, -3], [s * 0.95, 3.18, 1.6], 0.14, 0.18);
      beam(mb, [s * 0.75, 0.9, 1.6], [s * 0.75, 3.18, -3], 0.14, 0.18);
      mb.use(0x4faaec, M.PLAIN);
      s > 0
        ? mb.quad([1.23, 3.7, 1.8], [1.23, 3.7, -3.2], [1.23, 4.3, -3.2], [1.23, 4.9, 1.8])
        : mb.quad([-1.23, 3.7, -3.2], [-1.23, 3.7, 1.8], [-1.23, 4.9, 1.8], [-1.23, 4.3, -3.2]);
    }
    mb.use(0xcfd6dc).box(-1, 3.24, 2.12, 1, 3.36, 3.7, 'xXyYZ');
  },
  gse_gpu: (mb, lod) => {
    mb.use(0xf2c33c, M.PLAIN).box(-0.75, 0.4, -1.3, 0.75, 1.6, 1.3, 'xXyYzZ');
    if (lod) return;
    wheels(mb, 0.72, [-0.8, 0.8], 0.28);
    mb.use(DARK)
      .box(-0.5, 0.7, 1.32, 0.5, 1.3, 1.34, 'Z')
      .box(-0.05, 0.45, 1.3, 0.05, 0.55, 2.3, 'xXyYZ')
      .cyl(0.4, 1.6, -0.8, 0.07, 0.4, 6);
  },
  gse_bus: (mb, lod) => {
    mb.use(0xf4f4ee, M.PLAIN)
      .box(-1.55, 0.35, -6.4, 1.55, 1.15, 6.4, 'xXyzZ')
      .use(0x6f96bd, M.GLASS)
      .box(-1.55, 1.15, -6.4, 1.55, 2.5, 6.4, 'xXzZ')
      .use(0x4faaec, M.PLAIN)
      .box(-1.58, 2.5, -6.43, 1.58, 2.95, 6.43, 'xXyYzZ');
    if (lod) return;
    wheels(mb, 1.58, [-4.2, 4.2], 0.45);
    mb.use(0x4faaec);
    for (const s of [1, -1])
      for (const z of [-3, 0, 3])
        mb.box(s * 1.56 - 0.02, 0.5, z - 0.75, s * 1.56 + 0.02, 2.4, z - 0.68, 'xXzZ').box(
          s * 1.56 - 0.02,
          0.5,
          z + 0.68,
          s * 1.56 + 0.02,
          2.4,
          z + 0.75,
          'xXzZ',
        );
  },
};
export const props = {};
for (const [ty, L] of Object.entries(FLEET))
  for (const al of L)
    props[`ac_${ty}_${al}`] =
      ty === 'he'
        ? {
            build: (mb, lod) => heli(mb, lod, al === 'r' ? 0xe5522f : 0xf4f6f4, al === 'r' ? W : 0x2f6fd0),
            cast: true,
            size: [2.4, 3.9, 13],
          }
        : {
            build: (mb, lod) => plane(ty === 'wf' ? 'wb' : ty, al, mb, lod),
            cast: true,
            size: [
              TYPES[ty === 'wf' ? 'wb' : ty].span,
              TYPES[ty === 'wf' ? 'wb' : ty].h,
              TYPES[ty === 'wf' ? 'wb' : ty].len,
            ],
          };
for (const ty of Object.keys(SP))
  props['gear_' + ty] = { build: (mb, lod) => gear(ty, mb, lod), cast: true, maxLod: 1 };
props.heli_rotor = { build: rotor, cast: true };
for (const [k, f] of Object.entries(GSE)) props[k] = { build: f, cast: true, maxLod: 1 };
