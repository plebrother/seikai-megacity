// Elevated roads: decks with real undersides, parapets, noise walls, emergency bays, and the piers that carry them.
import { ROADS as R, ZONES as Z } from '../../core/constants.js';
import { M } from '../../core/matids.js';
import { hash01, hashN } from '../../core/rng.js';
import { inPoly } from '../../core/geo.js';
import { junctionLayout, onArm } from '../../core/junction.js';
import { planned, drawPier, deeper, knots } from './structures-viaduct-piers.js';
import {
  C,
  clamp,
  at,
  pick,
  cut,
  sweep,
  mirror,
  cap,
  local,
  extrude,
  octa,
  frame,
  frameOf,
  free,
  nearTo,
  runs,
  styleHash,
  endOf,
  HOUSING,
  isFast,
} from './structures-util.js';

export const LIP = 0.35,
  PT = 0.34; // slab edge depth, parapet thickness
const PAINT = [0xa9c4d8, 0x9dbfa2, 0xd9d3c0, 0xb7c3cc, 0x8fb3c9, 0xc6ced6, 0xd3c0a8];
const WALLS = [0xe6ebee, 0xdfe6e0, 0xe9e2d3, 0xd7e2ea];

/** Look of a road's structures. It depends on the name only, so it never changes at a joint. */
export function styleOf(e) {
  const h = (k) => hash01(styleHash(e, k)),
    wide = e.hL + e.hR,
    ramp = e.cls === R.RAMP || wide < 8.2;
  const kind = ramp ? (h(1) < 0.6 ? 'box' : 'steelbox') : ['box', 'steelbox', 'igirder', 'box'][Math.floor(h(1) * 4)],
    depth = ramp ? 1.45 : wide > 15 ? 2.35 : kind === 'igirder' ? 1.95 : 2.1;
  return {
    kind,
    depth,
    ramp,
    paint: PAINT[Math.floor(h(2) * PAINT.length)],
    rail: h(3) < 0.4 ? 'steel' : 'concrete',
    noise: Math.floor(h(4) * 3),
    panel: WALLS[Math.floor(h(5) * WALLS.length)],
    pier: ramp ? (h(6) < 0.5 ? 'round' : 'rect') : ['rect', 'flare', 'steel', 'round', 'rect'][Math.floor(h(6) * 5)],
    span: kind === 'box' ? 33 : ramp ? 30 : 39,
    trim: h(7) < 0.45 ? [0x8fc0dc, 0x9ccbb0, 0xe7c08c][Math.floor(h(8) * 3)] : 0,
  };
}
/** Offsets of the lines that rest on bearings. */
export function webs(e, st) {
  const c = (e.hL - e.hR) / 2,
    W = e.hL + e.hR;
  if (st.kind === 'box') return [c - W * 0.19, c + W * 0.19];
  if (st.kind === 'steelbox') return W > 11.5 ? [c - W * 0.27, c + W * 0.27] : W > 6 ? [c - W * 0.2, c + W * 0.2] : [c];
  const n = Math.max(2, Math.round(W / 2.7));
  return Array.from({ length: n }, (_, i) => c + (i - (n - 1) / 2) * (W / n));
}

/** Slab and girders under the ribbon of e, closed at both ends. q: places where the girder is deeper, see `spans` of gen stage 65. */
export function deck(mb, f, e, st, lod, q = null) {
  const L = e.hL,
    Rr = e.hR,
    c = (L - Rr) / 2,
    W = L + Rr,
    D = st.depth,
    last = f.p.length - 1,
    X = q && lod < 2 ? f.s.map((s) => deeper(q, s)) : null,
    vary = (P) => (X ? (i) => P(D + X[i]) : P(D)),
    of = (P, i) => (X ? P(i) : P);
  if (lod === 2) {
    mb.use(C.soffit, M.CONCRETE);
    sweep(mb, f, [
      [L + PT, -D * 0.72],
      [-Rr - PT, -D * 0.72],
    ]);
    return;
  }
  if (st.kind === 'box') {
    const a = W * 0.33,
      b = W * 0.25,
      prof = vary((D) => [
        [L, -LIP],
        [c + a, -LIP - 0.42],
        [c + b, -D],
        [c - b, -D],
        [c - a, -LIP - 0.42],
        [-Rr, -LIP],
      ]);
    mb.use(C.soffit, M.CONCRETE);
    sweep(mb, f, prof);
    for (const [i, d] of [
      [0, -1],
      [last, 1],
    ])
      cap(mb, f, i, [...of(prof, i), [-Rr, 0], [L, 0]], d);
    return;
  }
  mb.use(C.soffit, M.CONCRETE);
  sweep(mb, f, [
    [L, -LIP],
    [-Rr, -LIP],
  ]);
  for (const [i, d] of [
    [0, -1],
    [last, 1],
  ])
    cap(
      mb,
      f,
      i,
      [
        [L, 0],
        [L, -LIP],
        [-Rr, -LIP],
        [-Rr, 0],
      ],
      d,
    );
  const g = webs(e, st),
    box = st.kind === 'steelbox',
    hw = box ? clamp(W * 0.1, 0.55, 1.25) : 0.14,
    ends =
      f.L > 3
        ? [
            [0, -1],
            [last, 1],
          ]
        : [];
  mb.use(st.paint, M.PLAIN);
  if (lod === 1 && !box) {
    for (const x of [g[0], g[g.length - 1]]) {
      const q = vary((D) => [
        [x + 0.25, -LIP],
        [x + 0.25, -D],
        [x - 0.25, -D],
        [x - 0.25, -LIP],
      ]);
      sweep(mb, f, q);
      for (const [i, d] of ends) cap(mb, f, i, of(q, i), d);
    }
    return;
  }
  for (const x of g) {
    const q = vary((D) => [
      [x + hw, -LIP],
      [x + hw * (box ? 0.86 : 1), -D],
      [x - hw * (box ? 0.86 : 1), -D],
      [x - hw, -LIP],
    ]);
    sweep(mb, f, q);
    for (const [i, d] of ends) cap(mb, f, i, of(q, i), d);
    if (lod === 0 && f.L > 3) {
      const w = box ? hw * 0.86 + 0.12 : 0.34,
        q2 = vary((D) => [
          [x + w, -D - 0.002],
          [x + w, -D - 0.09],
          [x - w, -D - 0.09],
          [x - w, -D - 0.002],
        ]);
      sweep(mb, f, q2);
      for (const [i, d] of ends) cap(mb, f, i, of(q2, i), d);
    } // bottom flange
  }
  if (lod || f.L < 3) return; // cross beams between the girders, stiffeners on the outer faces
  const n = Math.max(1, Math.round(f.L / 5.5));
  for (let k = 0; k < n; k++) {
    const q = at(f, f.s[0] + ((k + 0.5) * f.L) / n);
    for (let i = 1; i < g.length; i++)
      local(mb, q, () => mb.box(g[i - 1] + hw, -LIP - (D - LIP) * 0.62, -0.13, g[i] - hw, -LIP, 0.13, 'yzZ'));
    for (const [x, s] of [
      [g[0] - hw, -1],
      [g[g.length - 1] + hw, 1],
    ])
      local(mb, q, () =>
        mb.box(Math.min(x, x + s * 0.2), -D, -0.05, Math.max(x, x + s * 0.2), -LIP, 0.05, s < 0 ? 'xzZ' : 'XzZ'),
      );
  }
}

/** What borders the side of an elevated edge at section s: { none } another carriageway, { gap } a narrow slot, or {} open air. */
function sideAt(A, e, f, side, s) {
  for (const o of Array.isArray(e.op) ? e.op : [])
    if (o[0] === side && s > o[1] - e.ta - 0.01 && s < o[2] - e.ta + 0.01) return { none: true };
  const q = at(f, s),
    h = side > 0 ? e.hL : e.hR;
  let best = null;
  if (A.covered(e, q.x + q.vx * side * (h + 0.2), q.z + q.vz * side * (h + 0.2), q.y)) return { none: true };
  for (const o of A.across(q, h + 16)) {
    if (o.e === e || Math.abs(o.y - q.y) > 1.6 || Math.abs(o.cos) < 0.85) continue;
    const g = side > 0 ? o.a - h : -o.b - h;
    if ((side > 0 ? o.d > 0 : o.d < 0) && g > -2.5 && (!best || g < best.g)) best = { g, e: o.e };
  }
  return !best
    ? {}
    : best.g < 0.16
      ? { none: true }
      : best.g < 2 * PT + 0.12
        ? { gap: best.g, near: best.g }
        : { near: best.g };
}
/** Splits a side into ranges of one treatment. */
export function sideRanges(A, e, f, side) {
  const cuts = new Set([0, f.L]);
  for (const o of Array.isArray(e.op) ? e.op : [])
    if (o[0] === side) for (const s of [o[1] - e.ta, o[2] - e.ta]) if (s > 0.05 && s < f.L - 0.05) cuts.add(s);
  const k = [...cuts].sort((a, b) => a - b),
    o = [];
  for (let i = 1; i < k.length; i++) {
    const n = Math.max(1, Math.ceil((k[i] - k[i - 1]) / 6));
    for (let j = 0; j < n; j++) {
      const a = k[i - 1] + ((k[i] - k[i - 1]) * j) / n,
        b = k[i - 1] + ((k[i] - k[i - 1]) * (j + 1)) / n,
        u = sideAt(A, e, f, side, (a + b) / 2),
        t = u.none ? 'none' : u.gap ? 'slot' : u.near !== undefined && u.near < 9 ? 'inner' : 'open',
        l = o[o.length - 1];
      if (l && l.t === t) {
        l.s1 = b;
        if (u.gap) l.gap = Math.min(l.gap, u.gap);
      } else o.push({ s0: a, s1: b, t, gap: u.gap });
    }
  }
  return o;
}

/** Section of a parapet. It ends in a drip nose 3 cm (dn) below the slab: it may overlap a neighbouring slab at a gore, never in one plane. */
const parapet = (o, y0, t, top, dn = 0.03) => [
  [o, y0 - 0.05],
  [o + 0.05, y0 + top],
  [o + t, y0 + top],
  [o + t, -LIP - dn],
  [o, -LIP - dn],
  [o, -LIP],
];
/** Edge of a deck: parapet or curb with rails, noise wall, lamp brackets. base(i) = extra outward shift of section i (emergency bay). */
export function edgeWall(mb, f, e, side, r, st, A, lod, { bay, housing = true } = {}) {
  if (r.t === 'none') return;
  const h = side > 0 ? e.hL : e.hR,
    y0 = side > 0 ? e.yL : e.yR,
    g = cut(f, r.s0, r.s1, 60, bay ? bay.k : []),
    sh = (s) => (bay ? bay.at(s) : 0),
    O = (fn) => (i) => mirror(fn(sh(g.s[i])), side, h),
    last = g.p.length - 1;
  if (r.t === 'slot') {
    const t = Math.max(0.05, r.gap / 2 - 0.004);
    mb.use(C.parapet, M.CONCRETE);
    sweep(
      mb,
      g,
      mirror(
        lod === 2
          ? [
              [0, 0],
              [0, 0.95],
              [t, 0.95],
            ]
          : [
              [0, y0 - 0.05],
              [0, 0.95],
              [t, 0.95],
            ],
        side,
        h,
      ),
    );
    mb.use(C.soffit, M.CONCRETE);
    sweep(
      mb,
      g,
      mirror(
        [
          [t, -LIP],
          [0, -LIP],
        ],
        side,
        h,
      ),
    );
    return;
  }
  const wall =
    isFast(e) && housing && r.t === 'open' && !(e.cls === R.RAMP && e.st === 'G')
      ? runs(g.L, 20, (s) => HOUSING.has(zoneBeside(A, f, r.s0 + s, side, h + 28)), 55).map(([a, b]) => [
          r.s0 + a,
          r.s0 + b,
        ])
      : [];
  if (lod === 2) {
    mb.use(C.parapet, M.CONCRETE);
    sweep(
      mb,
      g,
      O((o) => [
        [o, 0],
        [o, 0.95],
        [o + PT, 0.95],
        [o + PT, -st.depth * 0.72],
      ]),
    );
    for (const [a, b] of wall) {
      mb.use(C.glass, M.GLASS);
      const w = cut(f, a, b);
      sweep(
        mb,
        w,
        mirror(
          [
            [0.17, 0.95],
            [0.12, 3.3],
          ],
          side,
          h,
        ),
      );
      sweep(
        mb,
        w,
        mirror(
          [
            [0.12, 3.3],
            [0.17, 0.95],
          ],
          side,
          h,
        ),
      );
    }
    return;
  }
  const steel = st.rail === 'steel' && !wall.length,
    top = steel ? 0.34 : 0.92,
    t = steel ? 0.46 : PT;
  mb.use(C.parapet, M.CONCRETE);
  sweep(
    mb,
    g,
    O((o) => parapet(o, y0, t, top)),
  );
  for (const [i, d] of [
    [0, -1],
    [last, 1],
  ])
    cap(mb, g, i, mirror(parapet(sh(g.s[i]), y0, t, top).slice(0, 5), side, h), d);
  if (steel) rails(mb, g, side, h, y0, sh, lod);
  else if (lod === 0 && r.t === 'open' && !wall.length) {
    mb.use(0xd5dee5, M.PLAIN);
    sweepBar(mb, g, side, h, (o) => o + 0.13, 0.1, 1.09, 1.19, sh);
    posts(mb, g, side, h, sh, 2.6, 0.18, 0.05, 0.92, 1.09, 0.05);
  }
  if (st.trim && lod === 0 && r.t === 'open') {
    mb.use(st.trim, M.PLAIN);
    sweep(
      mb,
      g,
      O((o) => [
        [o + t + 0.03, 0.3],
        [o + t + 0.03, 0.08],
      ]),
    );
  }
  for (const [a, b] of wall) noiseWall(mb, cut(f, a, b), side, h, st, lod);
  if (lod === 0 && r.t === 'open' && side > 0 && isFast(e)) {
    mb.use(C.parapet, M.CONCRETE);
    for (const k of lampSpots(e, f.L)) {
      const o = sh(k) + t;
      if (k < r.s0 + 0.4 || k > r.s1 - 0.4 || sh(k) > 0.01) continue;
      local(mb, at(f, k), () => {
        extrudeX(mb, h + o, h + sh(k) + 0.88, side, [
          [0.24, -0.1],
          [0.24, 0.86],
          [-0.24, 0.86],
          [-0.24, -0.1],
        ]);
      });
    }
  } // brackets for lamp posts
}
/** Arc positions of the expressway lamps on the left side, the rule of src/layers/furniture.js. */
export function lampSpots(e, L) {
  const n = Math.max(L > 9 ? 1 : 0, Math.round(L / (e.cls === R.RAMP ? 34 : 42)));
  return Array.from({ length: n }, (_, k) => ((k + 0.5) * L) / n);
}
/** Lamp bracket solid on the outer face: full height outside, tapering to the slab below. */
function extrudeX(mb, x0, x1, side, q) {
  const a = Math.min(x0, x1),
    b = Math.max(x0, x1),
    z = q[0][0],
    y1 = q[1][1],
    y0 = q[0][1];
  mb.box(a, y0, -z, b, y1, z, side > 0 ? 'XYzZ' : 'xYzZ');
  const xi = side > 0 ? a : b,
    xo = side > 0 ? b : a,
    yb = y0 - 0.3,
    P = [
      [xi, yb, z],
      [xi, yb, -z],
      [xo, y0, -z],
      [xo, y0, z],
    ];
  if (side > 0) {
    mb.quad(P[0], P[1], P[2], P[3]);
    mb.tri([xi, yb, z], [xo, y0, z], [xi, y0, z]);
    mb.tri([xi, yb, -z], [xi, y0, -z], [xo, y0, -z]);
  } else {
    mb.quad(P[3], P[2], P[1], P[0]);
    mb.tri([xi, yb, z], [xi, y0, z], [xo, y0, z]);
    mb.tri([xi, yb, -z], [xo, y0, -z], [xi, y0, -z]);
  }
}
const zoneBeside = (A, f, s, side, d) => {
  const q = at(f, s);
  return A.zone(q.x + q.vx * side * d, q.z + q.vz * side * d);
};
/** Square rail following the side: o(shift) = inner outward distance, w = width. */
function sweepBar(mb, g, side, h, o, w, y0, y1, sh) {
  sweep(mb, g, (i) => {
    const a = o(sh(g.s[i]));
    return mirror(
      [
        [a, y0],
        [a, y1],
        [a + w, y1],
        [a + w, y0],
        [a, y0],
      ],
      side,
      h,
    );
  });
}
function posts(mb, g, side, h, sh, step, o, hw, y0, y1, hz) {
  const n = Math.max(1, Math.round(g.L / step));
  for (let i = 0; i < n; i++) {
    const s = g.s[0] + ((i + 0.5) * g.L) / n;
    local(mb, at(g, s), () => {
      const x = side * (h + sh(s) + o);
      mb.box(x - hw, y0, -hz, x + hw, y1, hz, 'xXzZ');
    });
  }
}
/** Steel barrier on a curb: posts and three rails, the usual Japanese bridge type. */
export function rails(mb, g, side, h, y0, sh, lod, col = 0xe3e8ea) {
  mb.use(col, M.PLAIN);
  for (const y of lod ? [0.78] : [0.52, 0.8, 1.08])
    sweepBar(mb, g, side, h, (o) => o + 0.13, lod ? 0.14 : 0.1, y0 + y, y0 + y + (lod ? 0.36 : 0.12), sh);
  if (!lod) posts(mb, g, side, h, sh, 2, 0.29, 0.06, y0 + 0.3, y0 + 1.14, 0.05);
}
/** Bent flat post in the section plane: follows the points [x, y], half width hw across them, half depth hz along the road. The foot stays open. */
function post(mb, P, hw, hz) {
  const N = P.map((_, i) => {
    const a = P[Math.max(0, i - 1)],
      b = P[Math.min(P.length - 1, i + 1)],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [((b[1] - a[1]) / l) * hw, ((a[0] - b[0]) / l) * hw];
  });
  extrude(
    mb,
    [
      ...P.map((p, i) => [p[0] + N[i][0], p[1] + N[i][1]]),
      ...P.map((p, i) => [p[0] - N[i][0], p[1] - N[i][1]]).reverse(),
    ],
    -hz,
    hz,
    { skip: (k) => k === 2 * P.length - 1 },
  );
}
/** Noise barrier on top of the parapet. Style 0 curved translucent, 1 metal below and glass above, 2 tall metal with a glass band. */
function noiseWall(mb, w, side, h, st, lod) {
  const y = 0.92,
    lo = st.noise === 0 ? 1.35 : st.noise === 1 ? 2.1 : 1.9,
    path =
      st.noise === 0
        ? [
            [0.17, lo],
            [0.17, 2.7],
            [0.02, 3.3],
            [-0.32, 3.8],
          ]
        : st.noise === 1
          ? [
              [0.17, lo],
              [0.17, 3.7],
            ]
          : [
              [0.17, lo],
              [0.17, 3.0],
            ],
    last = w.p.length - 1;
  const both = (p) => {
    sweep(mb, w, mirror(p, side, h));
    sweep(mb, w, mirror(p.slice().reverse(), side, h));
  };
  const metal = (y0, y1) => {
    const q = [
      [0.12, y0],
      [0.12, y1],
      [0.23, y1],
      [0.23, y0],
    ];
    mb.use(st.panel, M.METAL_PANEL);
    sweep(mb, w, mirror(q, side, h));
    if (!lod)
      for (const [i, d] of [
        [0, -1],
        [last, 1],
      ])
        cap(mb, w, i, mirror(q, side, h), d);
  };
  metal(y, lo);
  mb.use(C.glass, M.GLASS);
  both(path);
  if (st.noise === 2) metal(3.0, 4.1);
  if (lod) return;
  mb.use(st.noise === 0 ? 0xdfe7ec : 0xc4d0d8, M.PLAIN); // posts wrap the panels, a cap rail closes the top
  const n = Math.max(1, Math.round(w.L / 5)),
    P = [[0.17, y], ...path.slice(1), ...(st.noise === 2 ? [[0.17, 4.16]] : [])];
  if (w.L > 0.45)
    for (let i = 0; i <= n; i++)
      local(mb, at(w, w.s[0] + clamp((i * w.L) / n, 0.2, w.L - 0.2)), () =>
        post(
          mb,
          P.map(([o, v]) => [side * (h + o), v]),
          0.13,
          0.065,
        ),
      );
  if (st.noise !== 2) {
    const [o, yt] = path[path.length - 1];
    sweep(
      mb,
      w,
      mirror(
        [
          [o - 0.07, yt - 0.03],
          [o - 0.07, yt + 0.07],
          [o + 0.07, yt + 0.07],
          [o + 0.07, yt - 0.03],
          [o - 0.07, yt - 0.03],
        ],
        side,
        h,
      ),
    );
  }
}

/** Emergency bay on the left of an expressway, in the gap between two lamps: outward shift along s, or null. */
function bayOf(A, e, f, ranges) {
  const n = lampSpots(e, f.L).length;
  if (
    e.cls !== R.EXPRESSWAY ||
    f.L < 90 ||
    hashN(e.id, 77) % 4 ||
    n % 2 ||
    f.L / n < 38.5 ||
    ranges.some((r) => r.t !== 'open')
  )
    return null;
  const m = f.L / 2,
    a = m - 18.8,
    b = m + 18.8,
    w = 2.9;
  if (A.across(at(f, m), e.hL + 14).some((o) => o.e !== e && o.d > 0 && o.a < e.hL + 9 && o.y < at(f, m).y + 6))
    return null;
  return { a, b, w, k: [a, a + 9, b - 9, b], at: (s) => w * clamp(Math.min(s - a, b - s) / 9, 0, 1) };
}
export function viaduct(t, A, e, out, lod) {
  const f0 = frame(e);
  if (!f0) return;
  const sp = planned(t.meta, 'e', e.id),
    mb = out.mesh(),
    st = styleOf(e),
    gy = (s) => {
      const q = at(f0, s),
        g = A.ground(q.x, q.z);
      return g.sure ? q.y - g.y : 99;
    };
  // where the deck comes down to the ground it turns into a walled embankment
  const low = runs(f0.L, 6, (s) => gy(s) < st.depth + 1.1),
    full = low.length === 1 && low[0][1] - low[0][0] > f0.L - 0.1;
  const parts = [];
  if (full) parts.push([0, f0.L, 1]);
  else {
    let s = 0;
    for (const [a, b] of low) {
      if (a > s + 0.5) parts.push([s, a, 0]);
      parts.push([a, b, 1]);
      s = b;
    }
    if (s < f0.L - 0.5) parts.push([s, f0.L, 0]);
  }
  const sides = { 1: sideRanges(A, e, f0, 1), [-1]: sideRanges(A, e, f0, -1) },
    bay = low.length ? null : bayOf(A, e, f0, sides[1]);
  for (const [a, b, solid] of parts) {
    const f = cut(f0, a, b, 60, [...(bay ? bay.k : []), ...(sp && lod < 2 ? knots(sp.q, f0.L) : [])]);
    if (!solid) {
      deck(mb, f, e, st, lod, sp?.q);
      if (bay) bayDeck(mb, f, e, bay, lod);
    } else
      for (const side of [1, -1])
        for (const r of sides[side]) {
          if (r.t !== 'open' && r.t !== 'inner') continue;
          const s0 = Math.max(a, r.s0),
            s1 = Math.min(b, r.s1);
          if (s1 - s0 > 0.3) embank(mb, A, f0, side, s0, s1, side > 0 ? e.hL : e.hR, lod);
        }
    if (lod < 2 && !solid)
      for (const [s, dir] of [
        [a, 1],
        [b, -1],
      ]) {
        const end = s === 0 ? endOf(A, e, 0) : s === f0.L ? endOf(A, e, 1) : null;
        if (end === null || end === 'land') abutment(mb, A, f0, e, s, dir, st.depth);
      }
  }
  for (const side of [1, -1])
    for (const r of sides[side]) edgeWall(mb, f0, e, side, r, st, A, lod, { bay: side > 0 ? bay : null });
  if (lod === 0) {
    joints(mb, f0, e);
    noses(mb, A, f0, e, sides, st);
    walk(out, f0, e);
    if (bay) bayFittings(mb, f0, e, bay);
  }
  if (sp) for (const p of sp.d || []) drawPier(mb, out, p, lod, A);
  else piers(t, A, e, f0, st, mb, out, lod, (s) => !parts.some(([a, b, solid]) => solid && s > a - 5 && s < b + 5));
}
function bayDeck(mb, f, e, bay, lod) {
  const g = cut(f, bay.a, bay.b, 60, bay.k),
    h = e.hL;
  mb.use(C.asphalt, M.ASPHALT);
  sweep(mb, g, (i) => [
    [h, 0],
    [h + bay.at(g.s[i]), 0],
  ]);
  if (lod === 2) return;
  mb.use(C.soffit, M.CONCRETE);
  sweep(mb, g, (i) => [
    [h + bay.at(g.s[i]), -LIP],
    [h, -LIP],
  ]);
  if (!lod)
    for (let v = bay.a + 4.5, n = Math.max(1, Math.round(f.L / 5.5)); v < bay.b - 4; v += 3) {
      const z = ((Math.floor((v / f.L) * n) + 0.5) * f.L) / n,
        s = Math.abs(z - v) < 0.35 ? z : v,
        w = bay.at(s);
      /* right on a stiffener of deck(), never beside it */ local(mb, at(f, s), () =>
        extrude(
          mb,
          [
            [h - 2.2, -LIP],
            [h - 2.2, -LIP - 0.95],
            [h + w, -LIP - 0.12],
            [h + w, -LIP],
          ],
          -0.14,
          0.14,
          { skip: (k) => k === 3 || k === 0 },
        ),
      );
    }
}
function bayFittings(mb, f, e, bay) {
  const h = e.hL + bay.w,
    q = at(f, (bay.a + bay.b) / 2);
  local(mb, q, () => {
    mb.use(C.green, M.PLAIN)
      .box(h - 0.55, 0, -0.35, h - 0.05, 1.75, 0.35, 'xYzZ')
      .use(C.white, M.PLAIN)
      .box(h - 0.585, 1.05, -0.22, h - 0.55, 1.5, 0.22, 'xyYzZ')
      .use(0x2f6fd0, M.PLAIN)
      .box(h + 0.1, 1.95, -0.7, h + 0.16, 2.95, 0.7)
      .use(C.steel, M.PLAIN)
      .box(h + 0.17, 0.92, -0.05, h + 0.27, 2.9, 0.05);
  });
  mb.use(C.white, M.PLAIN);
  for (const s of [bay.a + 9, bay.b - 9]) {
    const g = pick(f, [s - 0.075, s + 0.075]);
    sweep(mb, g, [
      [e.hL + 0.15, 0.028],
      [h - 0.2, 0.028],
    ]);
  }
}
/** Steel expansion joints across the roadway at both ends of the deck chain and over the piers of long edges. */
function joints(mb, f, e) {
  mb.use(0x6d7a8a, M.PLAIN);
  const n = Math.max(1, Math.round(f.L / 80));
  for (let i = 0; i < n; i++) {
    const s = ((i + 0.5) * f.L) / n;
    sweep(mb, cut(f, s - 0.18, s + 0.18), [
      [-e.w / 2 + 0.02, 0.012],
      [e.w / 2 - 0.02, 0.012],
    ]);
  }
}
/** Crash cushions where a barrier starts between two carriageways. */
function noses(mb, A, f, e, sides) {
  if (e.cls !== R.EXPRESSWAY) return;
  for (const side of [1, -1]) {
    const r = sides[side];
    for (let i = 1; i < r.length; i++) {
      const a = r[i - 1],
        b = r[i];
      if ((a.t === 'none') === (b.t === 'none')) continue;
      const s = a.s1,
        dir = a.t === 'none' ? -1 : 1,
        h = side > 0 ? e.hL : e.hR;
      local(mb, at(f, s), () => {
        for (let k = 0; k < 3; k++) {
          const z = dir * (0.32 + k * 0.62);
          mb.use(k % 2 ? 0x3a4660 : C.yellow, M.PLAIN).cyl(side * (h + 0.2), 0, z, 0.29, 0.85, 10);
        }
      });
    }
  }
}
export function walk(out, f, e) {
  for (let i = 1; i < f.p.length; i++) {
    const P = (j, d, y) => [f.p[j][0] + f.v[j][0] * d, f.p[j][1] + y, f.p[j][2] + f.v[j][1] * d];
    out.walk([P(i - 1, -e.hR, e.yR), P(i, -e.hR, e.yR), P(i, e.hL, e.yL), P(i - 1, e.hL, e.yL)]);
  }
}

/** Wall from the deck edge down to the ground, for the low end of a ramp. */
export function embank(mb, A, f, side, s0, s1, h, lod) {
  const g = cut(f, s0, s1, 10),
    lo = g.p.map((_, i) => {
      const q = at(f, g.s[i]),
        x = q.x + q.vx * side * (h + 0.8),
        z = q.z + q.vz * side * (h + 0.8);
      return Math.min(-0.9, A.ground(x, z).y - q.y - 0.9);
    });
  mb.use(C.concrete, M.WALL_STAIN);
  sweep(mb, g, (i) =>
    mirror(
      [
        [PT - 0.08, -LIP + 0.001],
        [PT - 0.08, lo[i]],
      ],
      side,
      h,
    ),
  );
}
/** Abutment: the wall that ends a deck at s, open air lies in direction dir. */
export function abutment(
  mb,
  A,
  f,
  e,
  s,
  dir,
  D,
  { a = PT - 0.1, hex = C.concrete, mat = M.WALL_STAIN, shelf = true } = {},
) {
  const q = at(f, s + dir * 1.1),
    L = e.hL + a,
    Rr = e.hR + a,
    gr = (d) => A.ground(q.x + q.vx * d, q.z + q.vz * d).y,
    y0 = Math.min(gr(0), gr(L), gr(-Rr), q.y - D) - 1.6;
  mb.use(hex, mat);
  local(mb, at(f, s), () => {
    const y = (v) => v - at(f, s).y,
      z0 = dir > 0 ? 0 : -1.1,
      z1 = dir > 0 ? 1.1 : 0;
    mb.box(-Rr, y(y0), z0, L, -LIP - 0.002, z1, dir > 0 ? 'xXZ' : 'xXz');
    if (shelf)
      mb.use(C.parapet, M.CONCRETE).box(
        -Rr + 0.4,
        -D - 0.75,
        dir > 0 ? 1.1 : -1.75,
        L - 0.4,
        -D - 0.25,
        dir > 0 ? 1.75 : -1.1,
        dir > 0 ? 'xXyYZ' : 'xXyYz',
      );
    for (const [d, sg] of [
      [L, 1],
      [-Rr, -1],
    ]) {
      const p = at(f, s - dir * 3.5),
        g = A.ground(p.x + p.vx * (d + sg), p.z + p.vz * (d + sg)).y;
      if (g < p.y - 1) {
        mb.use(hex, mat);
        const za = dir > 0 ? -5 : 0,
          zb = dir > 0 ? 0 : 5,
          x0 = sg > 0 ? d - 0.5 : d,
          x1 = sg > 0 ? d : d + 0.5;
        mb.box(x0, y(Math.min(g, y0 + 1.6)) - 1.2, za, x1, -0.42, zb, (sg > 0 ? 'X' : 'x') + (dir > 0 ? 'z' : 'Z'));
      }
    }
  });
}

/** Abutments of decks that belong to a neighbour tile: the node lies here, so only this tile knows the ground. */
export function abutNode(A, n, out, lod) {
  const arms = (n.arms || []).filter((a) => Number.isFinite(a.dx + a.dz + a.w));
  if (lod === 2 || !arms.some((a) => 'GTU'.includes(a.st || '-'))) return;
  for (const a of arms) {
    if ((a.st !== 'V' && a.st !== 'B') || A.own.has(a.e)) continue;
    const s = a.t > 0 ? a.t : 0,
      v = [a.dz, -a.dx, 1],
      e = { hL: a.w / 2 + (a.swL || 0), hR: a.w / 2 + (a.swR || 0) };
    abutment(
      out.mesh(),
      A,
      frameOf(
        [
          [n.x, n.y, n.z],
          [n.x + a.dx * 40, n.y, n.z + a.dz * 40],
        ],
        [v, v],
      ),
      e,
      s,
      1,
      2.1,
      { shelf: false },
    );
  }
}
/** A deck that simply ends (road under construction, pier head): a closed end with a striped barrier. */
export function openEnd(A, n, out, lod) {
  const a = n.arms[0];
  if (n.arms.length !== 1 || (a.st !== 'V' && a.st !== 'B') || Math.max(Math.abs(n.x), Math.abs(n.z)) > 23900) return;
  const e = { hL: a.w / 2 + a.swL, hR: a.w / 2 + a.swR },
    mb = out.mesh(),
    w = PT + 0.05;
  local(mb, { x: n.x, y: n.y, z: n.z, vx: a.dz, vz: -a.dx, yaw: Math.atan2(a.dx, a.dz) }, () => {
    // +z runs along the deck
    mb.use(C.parapet, M.CONCRETE).box(-e.hR - w, -LIP - 0.05, -0.3, e.hL + w, 1.02, 0.12, 'xXyYzZ');
    if (lod) return;
    const m = Math.max(2, Math.round((e.hL + e.hR) / 1.1)),
      W = (e.hL + e.hR - 0.6) / m;
    for (let i = 0; i < m; i++)
      mb.use(i % 2 ? 0xe8604a : C.white, M.PLAIN).box(
        -e.hR + 0.3 + i * W,
        0.42,
        0.12,
        -e.hR + 0.3 + (i + 1) * W,
        0.84,
        0.16,
        (i ? '' : 'x') + (i < m - 1 ? '' : 'X') + 'yYZ',
      );
    mb.use(C.yellow, M.PLAIN);
    for (const k of [0.12, 0.88]) mb.cyl(-e.hR + (e.hL + e.hR) * k, 1.02, -0.09, 0.09, 0.34, 8);
  });
}

// ------------------------------------------------------------------------------------------------ piers
/** Decks carried together at section q: { list, a, b, own } (own = this edge is responsible), or null. */
function group(A, e, q) {
  const all = A.across(q),
    i0 = all.findIndex((o) => o.e === e);
  if (i0 < 0) return { list: [{ e, d: 0, a: -e.hR, b: e.hL, y: q.y }], a: -e.hR, b: e.hL, own: true, under: [] };
  const flat = (o, p) => Math.abs(o.y - p.y) < 0.9 && Math.abs(o.cos) > 0.955,
    same = (o, p) => flat(o, p) && o.a - p.b < 7.5 && o.e.st === 'V',
    L = [all[i0]];
  for (let i = i0 + 1; i < all.length; i++) if (same(all[i], L[L.length - 1])) L.push(all[i]);
  for (let i = i0 - 1; i >= 0; i--)
    if (flat(all[i], L[0]) && L[0].a - all[i].b < 7.5 && all[i].e.st === 'V') L.unshift(all[i]);
  const a = L[0].a,
    b = L[L.length - 1].b,
    hit = (o) => o.b > a + 1 && o.a < b - 1 && Math.abs(o.cos) > 0.955 && o.e.st === 'V',
    dy = (o) => q.y - o.y;
  if (all.some((o) => hit(o) && dy(o) < -4 && dy(o) > -12)) return null; // hangs in the frame of the deck above
  return {
    list: L,
    a,
    b,
    own: L.every((o) => o.e === e || o.e.id > e.id),
    under: all.filter((o) => hit(o) && dy(o) > 4 && dy(o) < 12),
  };
}
/** Pier places of an edge: [{ s, q, g, cols, r }]. The same on every level of detail. */
export function pierSpots(A, e, f = frame(e), st = styleOf(e), ok = () => true) {
  if (!f) return [];
  if (f.piers) return f.piers;
  const o = [],
    n = Math.max(f.L > 14 ? 1 : 0, Math.round(f.L / st.span)),
    sp = f.L / (n || 1);
  for (let k = 0; k < n; k++) {
    const s0 = (k + 0.5) * sp;
    if (!ok(s0)) continue;
    const q0 = at(f, s0),
      g0 = group(A, e, q0);
    if (!g0 || !g0.own) continue;
    const { near, polys } = nearTo(A, q0.x, q0.z, 60);
    let best = null;
    for (const ds of [0, 2, -2, 4, -4, 6.5, -6.5, 9, -9, 12, -12, 15, -15]) {
      if (Math.abs(ds) > sp * 0.42 || s0 + ds < 1.5 || s0 + ds > f.L - 1.5) continue;
      const q = ds ? at(f, s0 + ds) : q0,
        g = ds ? group(A, e, q) : g0;
      if (!g || !g.own) continue;
      const n1 = Math.hypot(q.vx, q.vz),
        nx = q.vx / n1,
        nz = q.vz / n1,
        c = (g.a + g.b) / 2,
        hs = (g.b - g.a) / 2,
        big = clamp(0.62 + hs * 0.075, 0.8, 1.6),
        thin = clamp(0.5 + hs * 0.05, 0.62, 1.15),
        under = g.under.length ? [Math.min(...g.under.map((u) => u.a)), Math.max(...g.under.map((u) => u.b))] : null,
        test = (d, r) =>
          free(near, polys, q.x + nx * d, q.z + nz * d, r, g.under.length ? Math.min(...g.under.map((u) => u.y)) : q.y);
      let cand = null;
      const base = Math.abs(ds) * 0.13,
        put = (cost, cols, r) => {
          if (!cand || cost < cand.cost) cand = { cost, cols, r, s: s0 + ds, q, g, under };
        };
      if (!under) {
        for (let d = 0; d <= hs * 0.3; d += 0.5)
          for (const x of d ? [c + d, c - d] : [c])
            if (test(x, big)) put(base + d * 0.7 + (hs > 10.5 && st.pier !== 'flare' ? 0.9 : 0), [x], big);
        if (hs > 6.5) {
          const w = hs * 0.56;
          if (test(c - w, thin) && test(c + w, thin)) put(base + 0.6, [c - w, c + w], thin);
        }
      }
      if (!cand || under) {
        const lo = under ? Math.min(under[0], g.a + 1) - thin - 0.75 : c - hs * 0.3,
          hi = under ? Math.max(under[1], g.b - 1) + thin + 0.75 : c + hs * 0.3;
        let l = null,
          r = null;
        for (let d = 0; d < hs + 15 && l === null; d += 0.5) if (test(lo - d, thin)) l = lo - d;
        for (let d = 0; d < hs + 15 && r === null; d += 0.5) if (test(hi + d, thin)) r = hi + d;
        if (l !== null && r !== null && r - l < 2 * hs + (under ? 26 : 19))
          put(base + 1.6 + Math.max(0, r - l - 2 * hs) * 0.22, [l, r], thin);
      }
      if (cand && (!best || cand.cost < best.cost)) best = cand;
      if (best && best.cost < 0.75 + base * 0.2) break;
    }
    if (best) o.push(best);
  }
  return (f.piers = o);
}
function piers(t, A, e, f, st, mb, out, lod, ok) {
  for (const p of pierSpots(A, e, f, st, ok)) pier(A, mb, out, p, st, lod);
}

const PIER = [C.pier, 0xbfc9d3, 0xd0d5d6];
/** Draws one pier: columns, crosshead(s), bearings, feet, pipes. */
export function pier(A, mb, out, p, st, lod, { hex, mat = M.CONCRETE } = {}) {
  const { q, g, cols, r } = p,
    steel = st.pier === 'steel',
    col = hex ?? (steel ? st.paint : PIER[hashN(Math.round(q.x), Math.round(q.z)) % 3]),
    hm = steel ? M.PLAIN : mat,
    wide = g.b - g.a,
    low = Math.min(...g.list.map((o) => o.y - styleOf(o.e).depth)) - q.y,
    top = low - 0.24,
    clear = p.under ? top - 4.7 - Math.max(...g.under.map((u) => u.y)) + q.y : 9,
    hc = Math.max(0.8, Math.min(clamp(0.9 + wide * 0.05, 1.05, 2), clear)), // 4.7 m of headroom over the lower deck
    half = clamp(r * 1.05, 0.7, 1.25),
    dn = Math.hypot(q.vx, q.vz),
    U = { ...q, vx: q.vx / dn, vz: q.vz / dn };
  const two = cols.length > 1,
    x0 = two ? Math.min(cols[0] - r, g.a + 0.5) : g.a + 0.45,
    x1 = two ? Math.max(cols[1] + r, g.b - 0.5) : g.b - 0.45,
    feet = cols.map((d) => ({ d, ...A.ground(U.x + U.vx * d, U.z + U.vz * d) }));
  local(mb, U, () => {
    mb.setSeed(hashN(Math.round(q.x), 3) & 255).use(col, hm);
    if (lod === 2) {
      mb.box(x0, top - hc * 0.9, -half, x1, low, half, 'xXyzZ');
      for (const c of feet)
        mb.box(c.d - r, c.y - q.y - (c.sure ? 1 : 6), -half * 0.9, c.d + r, top - hc * 0.9, half * 0.9, 'xXzZ');
      return;
    }
    // crosshead
    const beamAt = (yt, xa, xb, h) => {
      const k = Math.min(1.1, h * 0.45),
        out2 = [
          [xa, yt],
          [xa, yt - h + k],
        ];
      if (two) out2.push([xa + k * 0.8, yt - h], [xb - k * 0.8, yt - h]);
      else
        out2.push(
          [Math.max(xa + 0.1, cols[0] - r * (st.pier === 'flare' ? 2.3 : 1.15)), yt - h],
          [Math.min(xb - 0.1, cols[0] + r * (st.pier === 'flare' ? 2.3 : 1.15)), yt - h],
        );
      out2.push([xb, yt - h + k], [xb, yt]);
      extrude(mb, out2, -half * 1.12, half * 1.12);
    };
    const h1 = two ? hc : hc * 1.25;
    beamAt(top, x0, x1, h1);
    const lower = p.under ? Math.min(...g.under.map((u) => u.y - styleOf(u.e).depth)) - q.y - 0.24 : null;
    if (lower !== null) beamAt(lower, x0, x1, hc);
    if (steel && !lod) {
      mb.use(col, M.PLAIN);
      for (let x = x0 + 1.4; x < x1 - 1; x += 1.7)
        for (const s of [1, -1])
          if (s < 0 || Math.abs(x - cols[0] - r * 0.35) > 0.3)
            mb.box(
              x - 0.05,
              top - hc + 0.55,
              s > 0 ? half * 1.12 : -half * 1.12 - 0.09,
              x + 0.05,
              top - 0.06,
              s > 0 ? half * 1.12 + 0.09 : -half * 1.12,
              s > 0 ? 'xXyYZ' : 'xXyYz',
            );
      mb.use(col, hm);
    }
    // columns
    feet.forEach((c, i) => {
      const yb = c.y - q.y - (c.sure ? 1.1 : 7),
        yt = top - h1 + (two ? 0.02 : 0),
        y1 = c.y - q.y,
        water = A.water(U.x + U.vx * c.d, U.z + U.vz * c.d),
        a = r,
        b = half;
      mb.use(col, hm);
      if (st.pier === 'round' && !two) mb.cyl(c.d, yb, 0, r * 0.98, yt - yb, lod ? 10 : 20, { cap: false });
      else if (st.pier === 'round') mb.cyl(c.d, yb, 0, r, yt - yb, lod ? 10 : 18, { cap: false });
      else if (st.pier === 'flare' && !two) {
        const yk = Math.max(yb + 1, yt - Math.min(4.2, (yt - y1) * 0.45));
        octa(mb, c.d, 0, a, b, 0.35, yb, yk);
        octa(mb, c.d, 0, a, b, 0.35, yk, yt, { a1: Math.min(r * 2.3, wide / 2 - 0.6), b1: b });
      } else octa(mb, c.d, 0, a, b, steel ? 0.06 : 0.28, yb, yt);
      if (lod) return;
      if (water && c.y < water.level) {
        const w = water.level + 0.7 - q.y;
        mb.use(C.foot, M.CONCRETE);
        octa(mb, c.d, 0, a + 1.3, b + 1.3, 0.9, yb, w, { top: true });
      } else if (c.sure) {
        const on = c.road ? 0.15 : 0,
          base = y1 + on;
        mb.use(C.foot, M.CONCRETE);
        octa(mb, c.d, 0, a + 0.42, b + 0.42, 0.42, base - 0.6, base + 0.36, { top: true });
        octa(mb, c.d, 0, a + 0.24, b + 0.24, 0.34, base + 0.36, base + 1.05, { a1: a + 0.02, b1: b + 0.02 }); // kerb and tapered foot
        if (c.road && c.road.d < c.road.e.w / 2 + 2.2) {
          mb.use(C.yellow, M.PLAIN);
          for (let k = 0; k < 3; k++) {
            const y = base + 1.15 + k * 0.42;
            octa(mb, c.d, 0, a + 0.035, b + 0.035, 0.3, y, y + 0.2, { top: false });
          }
        }
      }
      if (i === 0) {
        mb.use(0x9aa8b5, M.PLAIN);
        const zf = b + 0.11,
          xf = c.d + a * 0.35,
          yh = top - h1 * 0.5;
        mb.box(xf - 0.09, y1 + 1.1, zf - 0.09, xf + 0.09, yh, zf + 0.09 + (half * 1.12 - b), 'xXyZ');
      }
      out.block({
        x: U.x + U.vx * c.d,
        z: U.z + U.vz * c.d,
        yaw: U.yaw,
        w: 2 * a + 0.8,
        d: 2 * b + 0.8,
        y0: c.y - 1,
        y1: c.y + 3,
      });
    });
    if (lod) return;
    // bearings, one row for every deck
    mb.use(0x8794a3, M.PLAIN);
    const bears = (list, yt) => {
      for (const o of list) {
        const so = styleOf(o.e),
          yb = o.y - so.depth - (so.kind === 'box' ? 0 : 0.09) - q.y,
          c = o.d,
          fw = (o.cos ?? 1) > 0 ? 1 : -1;
        for (const w of webs(o.e, so)) mb.box(c + fw * w - 0.42, yt, -0.36, c + fw * w + 0.42, yb, 0.36, 'xXzZ');
      }
    };
    bears(g.list, top);
    if (lower !== null) bears(g.under, lower);
  });
}

// ------------------------------------------------------------------------------------------------ gores and elevated junctions
const near2 = (P, a, b) => {
  let m = 1e9;
  for (let i = 0; i < P.length; i++) {
    const p = P[i],
      q = P[(i + 1) % P.length],
      dx = q[0] - p[0],
      dz = q[1] - p[1],
      l = dx * dx + dz * dz || 1,
      k = clamp(((a - p[0]) * dx + (b - p[1]) * dz) / l, 0, 1);
    m = Math.min(m, Math.hypot(a - p[0] - dx * k, b - p[1] - dz * k));
  }
  return m;
};
/** Deck under the taper and gore polygons of a merge or diverge, with a parapet along the edges that border nothing. */
export function gores(A, n, out, lod) {
  if (!Array.isArray(n.gore)) return;
  const arms = (n.arms || []).map((a) => A.byId.get(a.e));
  if (!(n.arms || []).some((a) => a.st === 'V' || a.st === 'B')) return;
  const mb = out.mesh(),
    sure = arms.every(Boolean),
    G = n.gore.filter(
      (p) => Array.isArray(p) && p.length > 2 && p.every((q) => Array.isArray(q) && Number.isFinite(q[0] + q[1])),
    );
  G.forEach((poly, gi) => {
    const P = poly.map((q) => [q[0], q[1]]),
      Y = (x, z) => {
        let b = 1e9,
          y = n.y;
        poly.forEach((q) => {
          const d = Math.hypot(q[0] - x, q[1] - z);
          if (d < b) {
            b = d;
            y = q[2] ?? n.y;
          }
        });
        return y;
      };
    mb.use(C.soffit, M.CONCRETE).poly(P, (x, z) => Y(x, z) - LIP, false);
    if (lod < 2) mb.use(C.asphalt, M.ASPHALT).poly(P, (x, z) => Y(x, z) - 0.06); // safety floor, hidden under the asphalt of the roads layer
    for (let i = 0; i < P.length; i++) {
      const a = P[i],
        b = P[(i + 1) % P.length],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 0.4) continue;
      const mx = (a[0] + b[0]) / 2,
        mz = (a[1] + b[1]) / 2;
      let shared = G.some((o, k) => k !== gi && near2(o, mx, mz) < 0.12);
      for (const { e, f } of A.decks) {
        if (shared) break;
        const B = f.box;
        if (mx < B[0] || mx > B[2] || mz < B[1] || mz > B[3]) continue;
        for (let j = 1; j < f.p.length && !shared; j++) {
          const p = f.p[j - 1],
            q = f.p[j],
            dx = q[0] - p[0],
            dz = q[2] - p[2],
            L = Math.hypot(dx, dz) || 1,
            s = ((mx - p[0]) * dx + (mz - p[2]) * dz) / L;
          if (s < -0.3 || s > L + 0.3) continue;
          const d = ((mx - p[0]) * dz - (mz - p[2]) * dx) / L;
          if (d < e.hL + 0.3 && d > -e.hR - 0.3) shared = true;
        }
      }
      if (shared) continue;
      const ya = Y(...a),
        yb = Y(...b),
        pos_ = inPoly(P, mx + ((b[1] - a[1]) / l) * 0.05, mz - ((b[0] - a[0]) / l) * 0.05); // is the inside on the left of a -> b
      const [p, q, yp, yq] = pos_ ? [b, a, yb, ya] : [a, b, ya, yb],
        F = {
          p: [
            [p[0], yp, p[1]],
            [q[0], yq, q[1]],
          ],
          v: [
            [(q[1] - p[1]) / l, -(q[0] - p[0]) / l],
            [(q[1] - p[1]) / l, -(q[0] - p[0]) / l],
          ],
          s: [0, l],
          L: l,
        }; // outside is left now
      const prof = sure
        ? parapet(0, 0, PT, 0.97, 0.06)
        : [
            [0, -0.04],
            [PT, -0.04],
            [PT, -LIP - 0.06],
            [0, -LIP - 0.06],
            [0, -LIP],
          ];
      mb.use(C.parapet, M.CONCRETE);
      sweep(mb, F, prof);
      if (lod < 2) {
        cap(mb, F, 0, prof.slice(0, 5), -1);
        cap(mb, F, 1, prof.slice(0, 5), 1);
      }
      if (sure && lod === 0 && l < 4)
        local(mb, at(F, l / 2), () => {
          mb.use(C.yellow, M.PLAIN)
            .cyl(-0.45, 0, 0, 0.34, 0.95, 12)
            .use(0x3a4660, M.PLAIN)
            .cyl(-1.2, 0, 0, 0.3, 0.9, 12);
        });
    }
  });
}
/** Outer border of a junction, sidewalks included, exactly as core/junction.js lays it out: { ring, paths, arm }. One path between each two neighbouring
 *  arms in ascending angle (clockwise on the map), from the right side of arm a to the left side of arm b: { path, y0, a, b }. */
export function nodeRing(n) {
  if (n.rg !== undefined) return n.rg;
  n.rg = null;
  if (!n.poly || n.arms.length < 2) return null;
  const L = junctionLayout(n, n.arms);
  if (L.poly.length < 3) return null;
  const arm = L.arms,
    B = L.bend,
    ring = [],
    paths = [],
    side = (g, u, v) =>
      B.rows
        .map((p) => {
          const d = (u + (v - u) * p[4]) * g;
          return [p[0] + p[2] * d, p[1] + p[3] * d];
        })
        .slice(1, -1),
    join = (P) => P.filter((q, i) => !i || Math.hypot(q[0] - P[i - 1][0], q[1] - P[i - 1][1]) > 0.05);
  arm.forEach((a, k) => {
    const b = arm[(k + 1) % arm.length],
      q = L.corners[k],
      walk = a.WR > a.hw || b.WL > b.hw,
      mid = B
        ? a === B.a
          ? side(1, a.WR, b.WL)
          : side(-1, b.WL, a.WR).reverse()
        : q.kind === 'bad'
          ? []
          : q.kind === 'fillet'
            ? walk
              ? [q.apex]
              : q.path(0, 0).slice(1, -1)
            : q.outer.slice(1, -1);
    const path = join([onArm(L.O, a, a.t, a.WR), ...mid, onArm(L.O, b, b.t, -b.WL)]);
    paths.push({ path, y0: walk ? 0.15 : 0, a: n.arms[a.i], b: n.arms[b.i] });
    ring.push(onArm(L.O, a, a.t, -a.WL), ...path.slice(0, -1));
  });
  return (n.rg = { ring: join(ring), paths, arm });
}
/** Two-section frame along u -> w at height y, left = away from the junction. */
export const sideFrame = (u, w, y) => {
  const l = Math.hypot(w[0] - u[0], w[1] - u[1]),
    v = [(w[1] - u[1]) / l, -(w[0] - u[0]) / l];
  return {
    p: [
      [u[0], y, u[1]],
      [w[0], y, w[1]],
    ],
    v: [v, v],
    s: [0, l],
    L: l,
  };
};
/** Slab, parapets and column under a junction polygon that hangs in the air. */
export function nodeDeck(A, n, out, lod) {
  const g = nodeRing(n);
  if (!g || n.arms.some((a) => a.st === 'G' || a.st === 'T' || a.st === 'U')) return;
  const gd = A.ground(n.x, n.z),
    wat = A.water(n.x, n.z);
  if (n.y - gd.y < 2 && !wat) return;
  const mb = out.mesh(),
    D = 1.2;
  for (const { path, y0 } of g.paths)
    for (let i = 1; i < path.length; i++) {
      if (Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]) < 0.05) continue;
      const F = sideFrame(path[i - 1], path[i], n.y),
        x = parapet(0, y0, PT, 0.95);
      mb.use(C.parapet, M.CONCRETE);
      sweep(mb, F, x);
      if (lod < 2) {
        cap(mb, F, 0, x.slice(0, 5), -1);
        cap(mb, F, 1, x.slice(0, 5), 1);
      }
    }
  mb.use(C.soffit, M.CONCRETE).poly(g.ring, n.y - LIP, false);
  if (lod === 2) return;
  const sp = planned(A.meta, 'n', n.id),
    col = sp?.d?.[0];
  if (sp && !col) return;
  const a = g.arm[0],
    r = Math.min(6, 0.8 * Math.max(...g.arm.map((q) => Math.max(q.WL, q.WR)))),
    { near } = nearTo(A, n.x, n.z, 60);
  if (
    !col &&
    !free(
      near,
      A.polys.filter((p) => Math.abs(p.y - n.y) > 2.5),
      n.x,
      n.z,
      1.5,
      n.y,
    )
  )
    return;
  const yb = (col ? col.y0 : gd.y) - n.y - (gd.sure || col ? 1.2 : 6),
    yaw = Math.atan2(a.dx, a.dz),
    ex = col ? col.x - n.x : 0,
    ez = col ? col.z - n.z : 0,
    cx = ex * Math.cos(yaw) - ez * Math.sin(yaw),
    cz = ex * Math.sin(yaw) + ez * Math.cos(yaw);
  local(mb, { x: n.x, y: n.y, z: n.z, vx: a.dz, vz: -a.dx, yaw }, () => {
    mb.use(C.concrete, M.CONCRETE);
    octa(mb, 0, 0, r * 0.75, r * 0.75, 1.4, -D, -LIP, { a1: r, b1: r });
    mb.poly(
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([u, v]) => [u * r * 0.745, v * r * 0.745]),
      -D,
      false,
    )
      .use(C.pier, M.CONCRETE)
      .cyl(cx, yb, cz, 1.4, -D - yb, lod ? 10 : 20, { cap: false });
    if (wat && !lod) {
      mb.use(C.foot, M.CONCRETE);
      octa(mb, cx, cz, 2.6, 2.6, 1, yb, wat.level + 0.6 - n.y, { top: true });
    } else if (!lod) {
      mb.use(C.foot, M.CONCRETE).cyl(cx, yb, cz, 1.8, 1.55, 20);
    }
  });
  if (!lod) out.block({ x: n.x + ex, z: n.z + ez, yaw: 0, w: 3.2, d: 3.2, y0: n.y + yb, y1: n.y + yb + 5 });
}
