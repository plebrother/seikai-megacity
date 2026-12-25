// Decks of the elevated walkways: links, platforms at the joints, the round bridge over a crossing and the closed tubes between towers.
// Everything is measured from the floor of the deck (y = 0). Slab 0 .. -0.45 over the full width, girders below it further in, parapets on the slab 9 cm from its edge,
// roofs: spurs to doors 2.42 to 2.53, streets 2.58 to 3.02, platforms from 3.1, so that no roof lies in the plane of another one.
import { M } from '../../core/matids.js';
import { hash01, hashN } from '../../core/rng.js';
import { signedArea, triangulate } from '../../core/geo.js';
import { cell, rectUV, canWrite } from '../../core/roadsignatlas.js';
import { sweep, rail, cap, frame } from './rail-path.js';
import { nameRow } from './rail-station.js';

const { PI, min, max, abs, hypot, ceil, floor, round, sin, cos } = Math,
  LIGHT = [0xfff4d6, M.EMISSIVE, 70];
export const SLAB = 0.45,
  EDGE = 0.09;
/** Looks 1 to 7: fas fascia, floor, rail kind, roof kind, frame colour, girder, column. */
export const STYLE = {
  1: {
    fas: [0xf1f4f6, M.METAL_PANEL],
    floor: [0xdcdad3, M.PAVING],
    rail: 'glass',
    roof: 'barrel',
    hex: 0xe9eef1,
    gird: [0xd5dde3, M.METAL_PANEL],
    col: 'round',
    chex: 0xe2e8ec,
  },
  2: {
    fas: [0xcfd4d2, M.WALL_STAIN],
    floor: [0xd8c3ae, M.TILE_SMALL],
    rail: 'wall',
    roof: 'flat',
    hex: 0xd3d8d6,
    gird: [0xbcc6cf, M.CONCRETE],
    col: 'square',
    chex: 0xcbd3da,
    plants: 1,
  },
  3: {
    fas: [0xe7ecef, M.METAL_PANEL],
    floor: [0xe4e2dc, M.PAVING],
    rail: 'full',
    roof: 'box',
    hex: 0xf0f3f5,
    gird: [0xcfd8de, M.METAL_PANEL],
    col: 'round',
    chex: 0xdde4e8,
  },
  4: {
    fas: [0xdfe4e6, M.CONCRETE],
    floor: [0xc7a67c, M.WOOD],
    rail: 'glass',
    roof: 'canopy',
    hex: 0x7f93a6,
    gird: [0xc2ccd3, M.CONCRETE],
    col: 'square',
    chex: 0xd6dde1,
    plants: 2,
  },
  5: {
    fas: [0xf5f6f4, M.METAL_PANEL],
    floor: [0xd4d9d6, M.PAVING],
    rail: 'slats',
    fins: [0.32, 0.56, 0.8],
    roof: 'wing',
    hex: 0xf3f5f5,
    gird: [0xdbe2e7, M.METAL_PANEL],
    col: 'round',
    chex: 0xe9edef,
    plants: 2,
  },
  6: {
    fas: [0xf4f2ea, M.PLASTER],
    floor: [0xc9cfc9, M.PAVING],
    rail: 'slats',
    roof: 'butterfly',
    hex: 0xf5f5f1,
    gird: [0xd9dedd, M.CONCRETE],
    col: 'round',
    chex: 0xeceee9,
  },
  7: {
    fas: [0x9dbfa2, M.PLAIN],
    floor: [0xb7bfc0, M.CONCRETE],
    rail: 'bars',
    roof: 'none',
    hex: 0x8fb697,
    gird: [0x8db094, M.PLAIN],
    col: 'steel',
    chex: 0x93b69a,
    plants: 1,
  },
};
/** A line with side vectors: v = [{ s, x, y, z, nx, nz }], d metres to the left = x + nx d. va, vb: given side vectors of the ends (joints that are not square). */
export class Way {
  constructor(p, va, vb, v = null) {
    if (!v) {
      v = [];
      let s = 0;
      const n = p.length,
        D = [];
      for (let i = 1; i < n; i++) {
        const l = hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]) || 1e-6;
        D.push([(p[i][0] - p[i - 1][0]) / l, (p[i][2] - p[i - 1][2]) / l, l]);
      }
      for (let i = 0; i < n; i++) {
        const a = D[i - 1] || D[i],
          b = D[i] || a,
          x = a[0] + b[0],
          z = a[1] + b[1],
          l2 = x * x + z * z || 1;
        if (i) s += D[i - 1][2];
        v.push({ s, x: p[i][0], y: p[i][1], z: p[i][2], nx: (2 * z) / l2, nz: (-2 * x) / l2 });
      }
      if (va) {
        v[0].nx = va[0];
        v[0].nz = va[1];
      }
      if (vb) {
        v[n - 1].nx = vb[0];
        v[n - 1].nz = vb[1];
      }
    }
    this.v = v;
    this.L = v[v.length - 1].s;
  }
  at(s) {
    const v = this.v;
    let i = 1;
    while (i < v.length - 1 && s > v[i].s) i++;
    const a = v[i - 1],
      b = v[i],
      t = (s - a.s) / (b.s - a.s || 1),
      m = (k) => a[k] + (b[k] - a[k]) * t;
    return {
      s,
      x: m('x'),
      y: m('y'),
      z: m('z'),
      nx: m('nx'),
      nz: m('nz'),
      yaw: Math.atan2(b.x - a.x, b.z - a.z),
      g: (b.y - a.y) / (b.s - a.s || 1),
    };
  }
  run(s0, s1) {
    return [this.at(s0), ...this.v.filter((q) => q.s > s0 + 0.004 && q.s < s1 - 0.004), this.at(s1)];
  }
  /** Like at(), with the side vector square to the piece (columns). */
  square(s) {
    const q = this.at(s);
    q.nx = cos(q.yaw);
    q.nz = -sin(q.yaw);
    return q;
  }
  pt(s, d, y = 0) {
    const q = this.at(s);
    return [q.x + q.nx * d, q.y + y, q.z + q.nz * d];
  }
}
/** Points that say nothing (closer than e to the line between their neighbours) are left out. */
/** A line without the points where it turns back on itself (their edges would cross the whole deck). */
export const unfolded = (p) => {
  const o = p.slice();
  for (let k = 1; k < o.length - 1; k++) {
    const [a, b, c] = [o[k - 1], o[k], o[k + 1]],
      ux = b[0] - a[0],
      uz = b[2] - a[2],
      vx = c[0] - b[0],
      vz = c[2] - b[2];
    if (ux * vx + uz * vz < 0.2 * hypot(ux, uz) * hypot(vx, vz)) {
      o.splice(k, 1);
      k = 0;
    }
  }
  return o;
};
export function lean(p, e) {
  const o = [p[0]];
  for (let i = 1, j; i < p.length; i = j) {
    j = i;
    while (j + 1 < p.length) {
      const a = o[o.length - 1],
        b = p[j + 1],
        l = hypot(b[0] - a[0], b[2] - a[2]);
      if (l < 1e-3) break;
      let ok = true;
      for (let k = i; k <= j && ok; k++) {
        const c = p[k],
          t = ((c[0] - a[0]) * (b[0] - a[0]) + (c[2] - a[2]) * (b[2] - a[2])) / (l * l);
        ok =
          t > 0 &&
          t < 1 &&
          hypot(a[0] + (b[0] - a[0]) * t - c[0], a[1] + (b[1] - a[1]) * t - c[1], a[2] + (b[2] - a[2]) * t - c[2]) < e;
      }
      if (!ok) break;
      j++;
    }
    o.push(p[j]);
    j++;
  }
  return o;
}
/** [a, b] without the intervals of `cut`. */
export const minus = (a, b, cut) => {
  const o = [];
  let s = a;
  for (const [p, q] of [...cut].sort((x, y) => x[0] - y[0])) {
    if (p > s) o.push([s, min(p, b)]);
    s = max(s, q);
    if (s >= b) break;
  }
  if (s < b) o.push([s, b]);
  return o.filter((r) => r[1] - r[0] > 0.12);
};
/** In cells with very many walkways posts, bars and ribs stand further apart (set by the layer per cell). */
let wide = 1;
export const setWide = (k) => {
  wide = k;
};
const bar = (mb, R, d, w, y0, y1, f) => rail(mb, R, d - w / 2, d + w / 2, y0, y1, f),
  ticks = (a, b, gap, u = 0) => {
    if (gap < 4.5) gap *= gap < 1 ? min(wide, 1.25) : wide;
    const o = [];
    for (let k = ceil((a + u) / gap - 1e-6); k * gap - u <= b + 1e-6; k++) o.push(k * gap - u);
    return o;
  };
const fin = (mb, R, d, w, y0, y1) =>
  sweep(mb, R, [
    [d - w / 2, y0],
    [d, y1],
    [d + w / 2, y0],
  ]); // thin rail, open only below
const sheet = (mb, R, d, y0, y1, sd) =>
  sweep(
    mb,
    R,
    sd > 0
      ? [
          [d, y1],
          [d, y0],
        ]
      : [
          [d, y0],
          [d, y1],
        ],
  );

/** Parapet along the way from s0 to s1; e = lateral place, sd = outside (1 left, -1 right). u: arc offset of the rhythm. */
export function parapet(mb, W, s0, s1, e, sd, S, lod, u = 0) {
  const R = W.run(s0, s1);
  if (S.rail === 'full') {
    mb.use(0xb9dcf2, M.GLASS);
    if (lod) {
      sheet(mb, R, e, 0, 2.62, sd);
      return;
    }
    sheet(mb, R, e, 0.16, 2.6, sd);
    mb.use(S.hex, M.METAL_PANEL);
    bar(mb, R, e, 0.16, 0, 0.18, 'tlr');
    bar(mb, R, e - sd * 0.06, 0.05, 1.0, 1.07, 'tlrb');
    bar(mb, R, e + sd * 0.02, 0.08, 1.28, 1.34, 'tlrb');
    for (const s of [s0 + 0.05, ...ticks(s0 + 0.5, s1 - 0.5, 2, u), s1 - 0.05]) {
      const q = W.at(s);
      frame(mb, q, e);
      mb.box(-0.045, 0.1, -0.035, 0.045, 2.62, 0.035, 'xXzZ');
      mb.pop();
    }
    return;
  }
  if (lod) {
    const wall = S.rail === 'wall',
      h = 1.06;
    mb.use(
      wall ? S.fas[0] : S.rail === 'glass' ? 0xc3e2f3 : S.hex,
      wall ? M.CONCRETE : S.rail === 'glass' ? M.GLASS : M.PLAIN,
    );
    if (lod === 1) {
      if (S.rail === 'glass' || wall) {
        sheet(mb, R, e, 0, h, sd);
        sheet(mb, R, e - sd * 0.12, 0, h, -sd);
      } else for (const y of [0.42, 0.98]) bar(mb, R, e, 0.06, y, y + 0.1, 'tlr');
    }
    return;
  }
  const post = (gap, w, h, faces = 'xXzZ') => {
    for (const s of [s0 + 0.06, ...ticks(s0 + gap * 0.35, s1 - gap * 0.35, gap, u), s1 - 0.06]) {
      frame(mb, W.at(s), e - sd * 0.05);
      mb.box(-w / 2, 0.02, -w / 2, w / 2, h, w / 2, faces);
      mb.pop();
    }
  };
  if (S.rail === 'glass') {
    mb.use(S.hex, M.METAL_PANEL);
    bar(mb, R, e, 0.15, 0, 0.14, 'tlrae');
    post(2.4, 0.06, 1.05, sd > 0 ? 'xzZ' : 'XzZ');
    bar(mb, R, e - sd * 0.02, 0.1, 1.04, 1.11, 'tlrbae');
    mb.use(0xc3e2f3, M.GLASS);
    sheet(mb, R, e, 0.14, 1.03, sd);
  } else if (S.rail === 'wall') {
    mb.use(S.wall ?? 0xe5d9c4, M.TILE_SMALL);
    bar(mb, R, e, 0.16, 0, 0.98, 'lrae');
    mb.use(0xe3e6e4, M.CONCRETE);
    bar(mb, R, e, 0.22, 0.95, 1.05, 'tlrbae');
    mb.use(0x8f9fae, M.PLAIN);
    bar(mb, R, e - sd * 0.22, 0.05, 0.84, 0.89, 'tlrb');
  } else if (S.rail === 'slats') {
    mb.use(S.hex, M.METAL_PANEL);
    bar(mb, R, e, 0.14, 0, 0.1, 'tlrae');
    post(2.1, 0.055, 1.06);
    for (const y of S.fins || [0.27, 0.45, 0.63, 0.81]) fin(mb, R, e, 0.04, y, y + 0.055);
    bar(mb, R, e, 0.1, 1.05, 1.11, 'tlrbae');
  } else {
    mb.use(S.hex, M.PLAIN);
    bar(mb, R, e, 0.12, 0, 0.09, 'tlrae');
    post(2.4, 0.07, 1.08);
    bar(mb, R, e, 0.05, 0.17, 0.22, 'tlrb');
    bar(mb, R, e, 0.08, 1.07, 1.14, 'tlrbae');
    for (const s of ticks(s0 + 0.2, s1 - 0.16, 0.34, u)) {
      const a = W.at(s - 0.018),
        b = W.at(s + 0.018),
        P = (q, y) => [q.x + q.nx * e, q.y + y, q.z + q.nz * e],
        c = [P(a, 0.21), P(b, 0.21), P(b, 1.08), P(a, 1.08)];
      mb.quad(...c);
      mb.quad(c[1], c[0], c[3], c[2]);
    }
  }
}
const arch = (w, y0, h, n = 8) =>
  Array.from({ length: n + 1 }, (_, i) => [-w + (2 * w * i) / n, y0 + h * sin((PI * i) / n)]);
/** Curved rib under a roof in the frame of the way: underside and both flanks, the top is hidden by the panels. P from right to left. */
function rib(mb, P, w, h) {
  const z = w / 2;
  for (let i = 1; i < P.length; i++) {
    const [a, b] = P[i - 1],
      [c, d] = P[i];
    mb.quad([a, b - h, -z], [c, d - h, -z], [c, d - h, z], [a, b - h, z]);
    mb.quad([a, b - h, z], [c, d - h, z], [c, d, z], [a, b, z]);
    mb.quad([c, d - h, -z], [a, b - h, -z], [a, b, -z], [c, d, -z]);
  }
}
/** Roof from s0 to s1. ends: 'a', 'e' where it is closed by a cap. */
export function roof(mb, W, s0, s1, w, kind, S, lod, u = 0, ends = 'ae') {
  if (kind === 'none' || s1 - s0 < 0.7) return;
  const R = W.run(s0, s1),
    h = w / 2,
    low = kind === 'slab',
    y = kind === 'slab' ? 2.42 : kind === 'flat' ? 2.66 : kind === 'box' ? 2.6 : 2.58,
    t = kind === 'box' ? 0.28 : kind === 'flat' ? 0.16 : 0.11,
    a = h + (kind === 'box' || low ? 0.02 : 0.12);
  if (lod) {
    const top = kind === 'barrel' ? [0xcfe6f2, M.GLASS_ROOF] : [S.hex, M.METAL_PANEL];
    mb.use(...top);
    if (kind === 'barrel') {
      const P = arch(a, y, 0.42, lod > 1 ? 2 : 4);
      sweep(mb, R, P);
      if (lod === 1)
        sweep(
          mb,
          R,
          P.slice()
            .reverse()
            .map((q) => [q[0], q[1] - 0.12]),
        );
    } else rail(mb, R, -a, a, y, y + max(t, 0.14), lod > 1 ? 'tlr' : 'tlrb' + ends);
    if (lod === 1) {
      mb.use(S.hex, M.PLAIN);
      for (const s of ticks(s0 + 0.6, s1 - 0.4, 8, u)) {
        frame(mb, W.at(s));
        for (const x of [-1, 1])
          mb.box(x * (h - 0.17) - 0.06, 0.02, -0.06, x * (h - 0.17) + 0.06, y + 0.03, 0.06, 'xXzZ');
        mb.pop();
      }
    }
    return;
  }
  const posts = (gap, k, d, top) => {
    for (const s of ticks(s0 + 0.25, s1 - 0.25, gap, u)) {
      frame(mb, W.at(s));
      for (const x of [-1, 1]) mb.box(x * d - k / 2, 0.02, -k / 2, x * d + k / 2, top, k / 2, 'xXzZ');
      mb.pop();
    }
  };
  if (kind === 'barrel') {
    const P = arch(a, y, 0.42, 6);
    mb.use(0xd6ebf5, M.GLASS_ROOF);
    sweep(mb, R, P);
    mb.use(0xe9f4f8, M.GLASS_ROOF);
    sweep(
      mb,
      R,
      P.slice()
        .reverse()
        .map((q) => [q[0], q[1] - 0.05]),
    );
    mb.use(S.hex, M.METAL_PANEL);
    for (const x of [-1, 1]) rail(mb, R, x * a - 0.07, x * a + 0.07, y - 0.12, y + 0.02, 'tlrb' + ends);
    posts(4, 0.09, h - 0.25, y - 0.04);
    const Q = arch(a - 0.06, y - 0.04, 0.42, 6);
    for (const s of ticks(s0 + 0.25, s1 - 0.25, 4, u)) {
      frame(mb, W.at(s));
      rib(mb, Q, 0.09, 0.1);
      mb.pop();
    }
    mb.use(...LIGHT);
    for (const x of [-1, 1]) bar(mb, R, x * (h - 0.32), 0.08, y - 0.16, y - 0.11, 'lrb');
    return;
  }
  if (kind === 'butterfly' || kind === 'canopy') {
    const b = [
        [-a, y + 0.24],
        [0, y + 0.06],
        [a, y + 0.24],
      ],
      v = b.map((q) => [q[0], q[1] - 0.08]);
    mb.use(S.hex, M.METAL_PANEL);
    sweep(mb, R, b);
    sweep(mb, R, v.slice().reverse());
    for (const x of [-1, 1]) sweep(mb, R, x > 0 ? [b[2], v[2]] : [v[0], b[0]]);
    if (ends.includes('a')) for (const k of [0, 1]) cap(mb, R, 0, [b[k], b[k + 1], v[k + 1], v[k]]);
    if (ends.includes('e')) for (const k of [0, 1]) cap(mb, R, 1, [b[k], b[k + 1], v[k + 1], v[k]]);
    mb.use(kind === 'canopy' ? S.hex : 0xd9dfe2, M.PLAIN);
    posts(3.6, 0.075, h - 0.24, y + 0.11);
    mb.use(...LIGHT);
    bar(mb, R, 0, 0.1, y - 0.08, y - 0.03, 'lrb');
    return;
  }
  mb.use(kind === 'flat' ? 0xd8dcda : S.hex, kind === 'flat' ? M.CONCRETE : M.METAL_PANEL);
  rail(mb, R, -a, a, y, y + t, 'tlrb' + ends);
  if (kind === 'flat') {
    mb.use(0xd2d7d6, M.CONCRETE);
    posts(4, 0.2, h - 0.18, y - 0.14);
    for (const s of ticks(s0 + 0.25, s1 - 0.25, 4, u)) {
      frame(mb, W.at(s));
      mb.box(-h + 0.05, y - 0.16, -0.12, h - 0.05, y + 0.03, 0.12, 'xXyzZ');
      mb.pop();
    }
    mb.use(...LIGHT);
    for (const s of ticks(s0 + 1.2, s1 - 1.2, 4, u + 2)) {
      if (abs(W.at(s).g) > 0.02) continue;
      frame(mb, W.at(s));
      mb.box(-0.06, y - 0.06, -0.6, 0.06, y + 0.02, 0.6, 'xXyzZ');
      mb.pop();
    }
  } else if (kind === 'slab') {
    mb.use(S.hex, M.PLAIN);
    posts(2.4, 0.07, h - 0.24, y + 0.02);
    mb.use(...LIGHT);
    bar(mb, R, 0, 0.1, y - 0.03, y + 0.02, 'lrb');
  } else {
    mb.use(...LIGHT);
    for (const x of [-1, 1]) bar(mb, R, x * (h - 0.6), 0.1, y - 0.03, y + 0.02, 'lrb');
  }
}
/** Column under a deck: q place on the way, d lateral, g ground. half: half width of the deck (0 = platform). */
export function column(mb, out, q, d, g, half, S, lod, bare = false) {
  const x = q.x + q.nx * d,
    z = q.z + q.nz * d,
    top = q.y - SLAB + 0.03,
    bot = g - 0.35;
  if (top - bot < 1) return;
  if (lod < 2) out.block({ x, z, yaw: q.yaw, w: 0.6, d: 0.6, y0: bot, y1: q.y - 0.8 });
  frame(mb, q, d);
  mb.translate(0, bot - q.y, 0);
  const H = top - bot,
    hd = H - 0.38;
  mb.use(S.chex, S.col === 'steel' ? M.PLAIN : S.col === 'round' ? M.METAL_PANEL : M.CONCRETE);
  if (lod) {
    const r = [-0.27, 0.27].some((v) => [half - 0.43, half - 0.81].some((e) => abs(abs(d + v) - e) < 0.013))
      ? 0.245
      : 0.27;
    mb.box(-r, 0, -0.27, r, H, 0.27, 'xXzZ');
  } // never in the plane of a girder
  else if (S.col === 'round') mb.cyl(0, 0, 0, 0.28, hd + 0.02, 14, { cap: false });
  else if (S.col === 'square') {
    for (const [a, b] of [
      [0.3, 0.2],
      [0.2, 0.3],
    ])
      mb.box(-a, 0, -b, a, hd + 0.02, b, a > b ? 'xX' : 'zZ');
    for (const [i, k] of [
      [1, 1],
      [1, -1],
      [-1, -1],
      [-1, 1],
    ]) {
      const A = [i * 0.3, 0, k * 0.2],
        B = [i * 0.2, 0, k * 0.3],
        f = i * k > 0 ? [B, A] : [A, B];
      mb.quad(f[0], f[1], [f[1][0], hd + 0.02, f[1][2]], [f[0][0], hd + 0.02, f[0][2]]);
    }
  } else {
    mb.box(-0.24, 0, -0.26, 0.24, hd + 0.02, -0.21, 'xXzZ');
    mb.box(-0.24, 0, 0.21, 0.24, hd + 0.02, 0.26, 'xXzZ');
    mb.box(-0.025, 0, -0.22, 0.025, hd + 0.02, 0.22, 'xX');
  }
  if (!lod && !bare) {
    const x0 = half ? min(-half + 0.35 - d, -0.34) : -0.55,
      x1 = half ? max(half - 0.35 - d, 0.34) : 0.55,
      k = half ? 0.31 : 0.55;
    mb.box(x0, hd, -k, x1, H, k, 'xXyzZ');
  }
  if (!lod) {
    mb.use(0xe8c65a, M.PLAIN);
    mb.box(-0.32, 0.35, -0.32, 0.32, 0.62, 0.32);
  }
  mb.pop();
}
/** Board with an arrow and a name across the deck, readable from both sides. */
function board(mb, W, s, name, toStation) {
  if (typeof name !== 'string' || !name || !canWrite(name)) return;
  const q = W.at(s),
    n = name.length,
    w = 0.34 * n + 0.75;
  frame(mb, q, 0, 2.18);
  mb.use(toStation ? 0x2f6fb5 : 0x3f7f6a, M.PLAIN).box(-w / 2, 0, -0.05, w / 2, 0.44, 0.05);
  mb.use(0x9aa8b4, M.PLAIN);
  for (const x of [-w / 2 + 0.2, w / 2 - 0.2]) mb.box(x - 0.02, 0.43, -0.02, x + 0.02, 0.62, 0.02, 'xXzZ');
  for (const t of [0, PI]) {
    mb.push().rotateY(t).translate(0.22, 0, 0.075);
    nameRow(mb, name, 0.3, 0.22, '');
    const [u0, v0, u1, v1] = rectUV(cell.sign('arrow_up')),
      x = -w / 2 + 0.05;
    mb.use(0xffffff, M.ROADSIGN).quad(
      [x, 0.05, 0],
      [x + 0.34, 0.05, 0],
      [x + 0.34, 0.39, 0],
      [x, 0.39, 0],
      [
        [u0, v1],
        [u1, v1],
        [u1, v0],
        [u0, v0],
      ],
    );
    mb.pop();
  }
  mb.pop();
}

/** Slab, side faces, underside and girders from a to b. */
function body(mb, W, a, b, w, S, lod, girders = true) {
  const h = w / 2,
    R = W.run(a, b);
  if (lod > 1) {
    mb.use(S.fas[0], S.fas[1]);
    sweep(mb, R, [
      [-h, -0.6],
      [-h, 0],
    ]);
    sweep(mb, R, [
      [h, 0],
      [h, -0.6],
    ]);
    sweep(mb, R, [
      [h, -0.6],
      [-h, -0.6],
    ]);
    mb.use(...S.floor);
    sweep(mb, R, [
      [-h, 0],
      [h, 0],
    ]);
    return;
  }
  mb.use(...S.fas);
  sweep(mb, R, [
    [-h, -SLAB],
    [-h, 0],
  ]);
  sweep(mb, R, [
    [h, 0],
    [h, -SLAB],
  ]);
  mb.use(...S.gird);
  sweep(mb, R, [
    [h, -SLAB],
    [-h, -SLAB],
  ]);
  if (girders && b - a > 1.6) {
    const i = lod ? 0.41 : 0.35,
      G = W.run(a + i, b - i);
    for (const x of [-1, 1]) rail(mb, G, x * (h - 0.62) - 0.19, x * (h - 0.62) + 0.19, -0.76, -SLAB + 0.02, 'lrbae');
  }
}
/** Stairs between points of a sloping part: treads, risers and strings on both sides. */
export function steps(mb, W, a, b, x0, x1, hex, S, lod, string = true, inLink = false) {
  const A = W.at(a + 1e-4),
    B = W.at(b - 1e-4),
    dy = B.y - A.y,
    n = max(1, round(abs(dy) / 0.155)),
    up = dy > 0,
    R0 = W.run(a, b),
    floorOf = (q) => q.y;
  if (string) {
    mb.use(...S.fas);
    for (const e of [x0, x1]) {
      const k = e === x0 ? 1 : -1,
        x = inLink ? e - k * 0.03 : e;
      rail(mb, R0, min(x, x + k * 0.13), max(x, x + k * 0.13), -SLAB, 0.24, 'tlrae');
    }
  }
  if (!inLink) {
    mb.use(S.gird[0], M.CONCRETE);
    sweep(mb, R0, [
      [x1, -SLAB + 0.001],
      [x0, -SLAB + 0.001],
    ]);
  }
  if (lod) {
    mb.use(hex, M.CONCRETE);
    sweep(mb, R0, [
      [x0 + 0.1, 0.05],
      [x1 - 0.1, 0.05],
    ]);
    return;
  }
  void floorOf;
  for (let i = 0; i < n; i++) {
    const s0 = a + ((b - a) * i) / n,
      s1 = a + ((b - a) * (i + 1)) / n,
      y = A.y + (dy * (up ? i + 1 : i)) / n,
      R = W.run(s0, s1).map((q) => ({ ...q, y }));
    mb.use(i % 2 ? hex : hex - 0x060606, M.PAVING);
    sweep(mb, R, [
      [x0 + 0.1, 0],
      [x1 - 0.1, 0],
    ]);
    mb.use(0xa9b0b4, M.CONCRETE);
    const yr = abs(dy) / n;
    if (up)
      cap(mb, [R[0], R[R.length - 1]], 0, [
        [x0 + 0.1, -yr],
        [x0 + 0.1, 0],
        [x1 - 0.1, 0],
        [x1 - 0.1, -yr],
      ]);
    else
      cap(mb, [R[0], R[R.length - 1]], 1, [
        [x0 + 0.1, -yr],
        [x0 + 0.1, 0],
        [x1 - 0.1, 0],
        [x1 - 0.1, -yr],
      ]);
  }
}

// ------------------------------------------------------------------------------------------------ links
/** Moves the end b of the way from a by j = [on, up, left]: found by gen/lib/skywalk-fit.mjs, so that no part of the door lies in a plane of the house. */
function nudge(a, b, j) {
  if (!j) return;
  const l = hypot(b[0] - a[0], b[2] - a[2]) || 1,
    x = (b[0] - a[0]) / l,
    z = (b[2] - a[2]) / l;
  b[0] += x * j[0] + z * j[2];
  b[1] += j[1];
  b[2] += z * j[0] - x * j[2];
}
/** The terraces of the podium houses (src/buildings/vertical_podium.js) have a gate of two leaves in their railing where a walkway may dock, drawn shut.
 *  Where a walkway arrives (d: record of skydoors) both leaves are taken out of the mesh of the house. They are boxes 12 to 16 cm behind the front, from 0.12 to 1.1 m
 *  above the terrace, that begin 3 cm beside the middle of the gate; nothing else has these measures, so the railing beside the gate stays. */
export function openGate(mb, ox, oz, d) {
  if (!mb.idx || !d.n) return 0;
  const P = mb.pos,
    I = mb.idx,
    x = (d.dx ?? d.x) - ox,
    z = (d.dz ?? d.z) - oz,
    y0 = d.y,
    [nx, nz] = d.n,
    E = 0.014,
    T = [],
    L = [0, 0, 0];
  const side = (i) => {
    const y = P[i + 1] - y0;
    if (abs(y - 0.12) > E && abs(y - 1.1) > E) return -1;
    const a = P[i] - x,
      b = P[i + 2] - z,
      w = a * nx + b * nz;
    if (abs(w + 0.16) > E && abs(w + 0.12) > E) return -1;
    const q = abs(a * nz - b * nx);
    return q < 6 ? q : -1;
  };
  let W = 0;
  for (let t = 0; t < mb.ni; t += 3) {
    if (I[t] === I[t + 1]) continue;
    let k = 0;
    for (; k < 3; k++) if ((L[k] = side(I[t + k] * 3)) < 0) break;
    if (k < 3) continue;
    T.push([t, ...L]);
    if (min(...L) < 0.03 + E) W = max(W, ...L);
  }
  let n = 0;
  for (const [t, ...q] of T)
    if (q.every((v) => abs(v - 0.03) < E || abs(v - W) < E)) {
      I[t + 1] = I[t + 2] = I[t];
      n++;
    }
  return n;
}
export function link(mb, out, it, lod) {
  let S = STYLE[it.d] || STYLE[1];
  const spur = it.t === 2,
    w = it.w,
    h = w / 2,
    p = unfolded(it.p),
    n = p.length;
  if (n < 2) return;
  const kind = spur ? (S.roof === 'none' && it.d === 7 ? 'none' : 'slab') : S.roof,
    dr = it.dr;
  if (spur && S.rail === 'full') S = { ...S, rail: 'glass' };
  const P = lean(p, lod > 1 ? 0.12 : lod ? 0.04 : 0.006).map((q) => q.slice()),
    m = P.length;
  if (dr) {
    const a = P[m - 2],
      b = P[m - 1],
      l = hypot(b[0] - a[0], b[2] - a[2]) || 1,
      e = dr.k === 'terrace' ? -0.012 : 0.05;
    b[0] += ((b[0] - a[0]) / l) * e;
    b[2] += ((b[2] - a[2]) / l) * e;
    nudge(a, b, it.j);
  }
  if (lod) for (const i of [0, 1]) if (it.e[i] === 's') P[i ? m - 1 : 0][1] -= 0.03; // the thinned line of the deck it leaves may reach a little under it
  const W = new Way(P, it.va, it.vb),
    L = W.L,
    u = it.u || 0,
    V = W.v,
    seg = [];
  for (let i = 1; i < V.length; i++) seg.push([V[i - 1].s, V[i].s, (V[i].y - V[i - 1].y) / (V[i].s - V[i - 1].s)]);
  const stair = seg.filter((q) => abs(q[2]) > 0.2),
    flat = minus(0, L, stair);
  body(mb, W, 0, L, w, stair.length && lod < 2 ? { ...S } : S, lod);
  mb.use(...S.floor);
  if (lod < 2)
    for (const [a, b] of flat) {
      const R = W.run(a, b);
      if (lod || spur)
        sweep(mb, R, [
          [-h, 0],
          [h, 0],
        ]);
      else {
        sweep(mb, R, [
          [-h, 0],
          [-0.75, 0],
        ]);
        mb.use(0xe9c95c, M.PLAIN);
        sweep(mb, R, [
          [-0.75, 0],
          [-0.45, 0],
        ]);
        mb.use(...S.floor);
        sweep(mb, R, [
          [-0.45, 0],
          [h, 0],
        ]);
      }
    }
  if (lod < 2) for (const [a, b] of stair) steps(mb, W, a, b, -h, h, 0xd3d6d6, S, lod, true, true);
  const free = [minus(0, L, it.o?.[0] || []), minus(0, L, it.o?.[1] || [])],
    end = dr ? L - (dr.k === 'terrace' ? 0.4 : 0.34) : L;
  if (lod < 2)
    for (const i of [0, 1])
      for (const [a, b] of free[i])
        parapet(
          mb,
          W,
          a,
          min(
            b,
            end + (dr && dr.k !== 'terrace' ? 0.02 : 0.04),
          ) /* the last post stands in the middle of the edge of the portal */,
          (i ? -1 : 1) * (h - EDGE),
          i ? -1 : 1,
          S,
          lod,
          u,
        );
  const r0 = it.e[0] === 'c' ? 0 : it.e[0] === 's' ? 0.28 : 0.1,
    r1 =
      it.e[1] === 'c'
        ? L
        : dr
          ? dr.k === 'hall'
            ? L - max(0.3, (dr.cov || 0) + 0.3)
            : end + 0.03
          : L - (it.e[1] === 's' ? 0.28 : 0.1),
    caps = (it.e[0] === 'c' ? '' : 'a') + (it.e[1] === 'c' ? '' : 'e');
  if (kind === 'canopy') {
    for (const s of ticks(r0 - 7, r1, 15, u)) {
      const a = max(r0, s),
        b = min(r1, s + 8);
      if (b - a > 2.5) roof(mb, W, a, b, min(w, 4), kind, S, lod, u);
    }
  } else if (r1 > r0) roof(mb, W, r0, r1, w, kind, S, lod, u, caps);
  for (const c of it.c || []) column(mb, out, W.square(c[0]), c[1], c[2], h, S, lod, c[3] === 2);
  if (lod === 0) {
    for (let i = 1; i < V.length; i++) {
      const a = i === 1 && it.e[0] === 's' ? on(V[0], V[1], out.reach?.(it, V[0]) ?? 1.6) : V[i - 1],
        b = i === V.length - 1 && it.e[1] === 's' ? on(V[i], V[i - 1], out.reach?.(it, V[i]) ?? 1.6) : V[i],
        q = (r, d) => [r.x + r.nx * d, r.y, r.z + r.nz * d];
      const l = hypot(a.x - b.x, a.z - b.z),
        n = l > w * 0.98 ? 1 : 1 + 2 * ceil((w - 0.4) / max(0.3, l * 0.85) / 2 - 0.5),
        g = (2 * h - 0.4) / n;
      for (let k = 0; k < n; k++) {
        const d = -h + 0.2 + k * g;
        out.walk([q(a, d), q(b, d), q(b, d + g), q(a, d + g)]);
      }
    }
  } // the crowd walks along the longer side: short pieces are cut into lanes
  if (dr && lod < 2) portal(mb, W, L, w, dr, S, lod, it.s);
  if (lod || spur) {
    if (!lod && S.plants && L > 9) things(out, W, it, S, free, 3);
    return;
  }
  if (L > 11) {
    for (const s of ticks(4, L - 4, 38, u + 19))
      if (abs(W.at(s).g) < 0.09) board(mb, W, s, it.nm && hash01(it.s, round(s)) < 0.6 ? it.nm : it.to || it.nm, false);
  }
  things(out, W, it, S, free);
}
/** Point a moved m metres away from b: walkways that end at the side of another one reach its middle, so that people find the way on. */
const on = (a, b, m) => {
  const l = hypot(a.x - b.x, a.z - b.z) || 1;
  return { ...a, x: a.x + ((a.x - b.x) / l) * m, z: a.z + ((a.z - b.z) / l) * m };
};
/** Planters on the parapet, benches, plants and lamps on open decks. */
function things(out, W, it, S, free, from = 2) {
  const h = it.w / 2,
    u = it.u || 0,
    wide = it.w > 3.9,
    put = (id, s, d, y, turn, sc = 1) => {
      const q = W.at(s);
      out.inst(id, q.x + q.nx * d, q.y + y, q.z + q.nz * d, q.yaw + turn, sc, hashN(it.s, round(s * 10)) & 255);
    };
  const flatAt = (s) => abs(W.at(s).g) < 0.06;
  for (const i of [0, 1]) {
    const sd = i ? -1 : 1,
      lush = S.plants === 1 ? hash01(it.s, 3 + i) < 0.75 : 0;
    for (const [a, b] of free[i]) {
      if (b - a < 4) continue;
      if (lush)
        for (const s of ticks(a + 0.9, b - 0.9, 1.6, u))
          if (hash01(it.s, round((s + u) * 3), i) < 0.86 && s > from)
            put(
              hash01(it.s, floor((s + u) / 24)) < 0.7 ? 'sky_flowers' : 'sky_flowers_w',
              s,
              sd * (h - EDGE),
              0,
              sd > 0 ? PI / 2 : -PI / 2,
            );
      if (S.plants === 2 && wide)
        for (const s of ticks(a + 1.5, b - 1.5, 5, u)) {
          if (!flatAt(s)) continue;
          const k = hash01(it.s, round((s + u) * 2), 7 + i);
          if (k < 0.45) put('sky_bed', s, sd * (h - 0.52), 0, sd > 0 ? -PI / 2 : PI / 2);
          else if (k < 0.72) put('sky_bench', s, sd * (h - 0.55), 0, sd > 0 ? -PI / 2 : PI / 2);
        }
    }
  }
  if (it.w > 6)
    for (const s of ticks(2.5, W.L - 2.5, 7.5, u))
      if (flatAt(s) && ![0, 1].some((i) => (it.o?.[i] || []).some((q) => s > q[0] - 1 && s < q[1] + 1))) {
        const roofed = (((s + u + 7) % 15) + 15) % 15 < 9;
        put('sky_tree', s, (hash01(it.s, round(s)) < 0.5 ? 1 : -1) * (roofed ? 2.75 : 1.2), 0, 0, 1.15);
      }
  if (S.roof === 'none' || S.roof === 'canopy')
    for (const [a, b] of free[1])
      for (const s of ticks(a + 1, b - 1, 14, u + 5)) put('sky_lamp', s, -(h - 0.26), 0, PI / 2);
  if (it.d === 3) for (const s of ticks(3, W.L - 3, 17, u)) if (flatAt(s)) put('sky_ac', s, 0, 2.88, 0);
  if (it.d !== 3 && S.roof !== 'none')
    for (const [a, b] of free[0])
      for (const s of ticks(a + 2, b - 2, 21, u + 8))
        if (hash01(it.s, round(s + u)) < 0.5) put('sky_ad', s, h - 0.3, 0, -PI / 2);
}
/** Frame with glass doors where a walkway enters a building: hides the joint with the wall, whatever the wall looks like. */
function portal(mb, W, L, w, dr, S, lod, seed) {
  const out = dr.k === 'terrace' ? 0.1 : 0,
    s1 = L - out,
    s0 = s1 - 0.38,
    h = w / 2,
    q = W.at((s0 + s1) / 2),
    t = (s1 - s0) / 2;
  frame(mb, q);
  mb.use(S.hex === 0x8fb697 ? 0xe6ebee : S.hex, M.METAL_PANEL);
  for (const x of [-1, 1])
    mb.box(
      min(x * (h + 0.06), x * (h - 0.3)),
      -0.02,
      -t,
      max(x * (h + 0.06), x * (h - 0.3)),
      2.4,
      t,
      x < 0 ? 'xXzZ' : 'xXzZ',
    );
  mb.box(-h - 0.06, 2.36, -t - 0.06, h + 0.06, 2.86, t, 'xXyYzZ');
  if (dr.k !== 'terrace') mb.use(0xcdd6dc, M.PLAIN).box(-h + 0.29, 0, -t + 0.1, h - 0.29, 0.03, t - 0.05, 'Yz');
  mb.use(0xa9d2ec, M.GLASS);
  const a = h - 0.29,
    z = t - 0.16;
  mb.quad([a, 0.03, z], [-a, 0.03, z], [-a, 2.38, z], [a, 2.38, z]);
  if (dr.k === 'terrace') mb.quad([-a, 0.03, z + 0.08], [a, 0.03, z + 0.08], [a, 2.38, z + 0.08], [-a, 2.38, z + 0.08]);
  if (!lod) {
    mb.use(0x7b8b99, M.PLAIN);
    for (const x of [-a + 0.03, -a / 2, 0, a / 2, a - 0.03])
      mb.box(x - 0.025, 0.03, z - 0.05, x + 0.025, 2.38, z + 0.02, 'xXz');
    mb.box(-a, 1.0, z - 0.04, a, 1.05, z + 0.01, 'yYz');
    mb.push().rotateY(PI);
    mb.sign('h', (seed >>> 3) % 128, 0, 2.61, t + 0.09, min(1.7, w - 0.8), 0.4);
    mb.pop();
    mb.use(...LIGHT).box(-a, 2.33, -t + 0.08, a, 2.37, -t + 0.16, 'xXyzZ');
  }
  mb.pop();
  if (dr.k === 'terrace' && lod === 0) {
    frame(mb, W.at(L - 0.02));
    mb.use(0xb9c4cc, M.METAL_PANEL).box(-h + 0.32, -0.02, -0.2, h - 0.32, 0.03, 0.3, 'xXYzZ');
    mb.pop();
  }
}

// ------------------------------------------------------------------------------------------------ platforms
export function hub(mb, out, it, lod) {
  let q = it.q,
    o = it.o || [];
  const n = q.length,
    S0 = STYLE[it.d] || STYLE[1],
    S = S0.rail === 'full' ? { ...S0, rail: 'glass' } : S0,
    y = it.y;
  if (n < 3) return;
  const cw = signedArea(q) > 0; // positive = clockwise seen from above
  if (lod > 1) {
    mb.use(S.fas[0], S.fas[1]).prism(q, y - 0.6, y, { bottom: true, topHex: S.floor[0], topMat: S.floor[1] });
    return;
  }
  mb.use(...S.fas).prism(q, y - SLAB, y, { topHex: S.floor[0], topMat: S.floor[1] });
  mb.use(...S.gird).poly(q, y - SLAB, false);
  const c = [it.x, it.z],
    small = q.map((p) => [c[0] + (p[0] - c[0]) * 0.66, c[1] + (p[1] - c[1]) * 0.66]);
  if (!it.m) mb.prism(small, y - 0.72, y - SLAB + 0.02, { top: false, bottom: true });
  if (lod === 0) {
    for (const [a, b, e] of triangulate(q)) out.walk([a, b, e].map((i) => [q[i][0], y, q[i][1]]));
    for (const v of o) {
      const a = q[v[0]],
        b = q[(v[0] + 1) % n],
        L = hypot(b[0] - a[0], b[1] - a[1]) || 1,
        t = (v[1] + min(v[2], L)) / 2 / L,
        x = a[0] + (b[0] - a[0]) * t,
        z = a[1] + (b[1] - a[1]) * t,
        R = it.m ? out.round?.(it) : null,
        rd = R ? hypot(x - R.x, z - R.z) : 0;
      if (R && rd < R.r + 0.7) continue;
      const T = R ? [R.x + ((x - R.x) / rd) * (R.r - R.w / 2), R.z + ((z - R.z) / rd) * (R.r - R.w / 2)] : c,
        l = hypot(x - T[0], z - T[1]);
      if (l < 0.6) continue;
      const ux = (x - T[0]) / l,
        uz = (z - T[1]) / l,
        w = max(0.45, min(1, l * 0.3)),
        P = (m, d) => [T[0] + ux * m + uz * d, y, T[1] + uz * m - ux * d];
      out.walk([P(0, -w), P(l, -w), P(l, w), P(0, w)]);
    }
  } // ways of the crowd from every opening to the middle, or to the line of the round bridge
  // parapets: pieces of the outline between the openings, as lines with the platform on their right hand
  const lens = q.map((p, i) => hypot(q[(i + 1) % n][0] - p[0], q[(i + 1) % n][1] - p[1])),
    S1 = [];
  for (let i = 0; i < n; i++) {
    const op = o.filter((v) => v[0] === i).map((v) => [v[1] - 0.02, min(v[2], lens[i]) + 0.02]),
      pt = (s) => {
        const a = q[i],
          b = q[(i + 1) % n],
          t = lens[i] ? s / lens[i] : 0;
        return [a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t];
      };
    let s = 0;
    const R = [];
    for (const [a, b] of [...op].sort((p, r) => p[0] - r[0])) {
      if (a > s + 0.01) R.push([s, a]);
      s = max(s, b);
    }
    if (s < lens[i] - 0.01) R.push([s, lens[i]]);
    for (const [a, b] of R) S1.push({ a: pt(a), b: pt(b), i, s0: a < 0.02, s1: b > lens[i] - 0.02 });
  }
  const chains = [];
  for (const s of S1) {
    const l = chains[chains.length - 1];
    if (l && l.last.s1 && s.s0 && l.last.i === s.i - 1) {
      l.p.push(s.b);
      l.last = s;
    } else chains.push({ p: [s.a, s.b], first: s, last: s });
  }
  if (chains.length > 1) {
    const a = chains[0],
      b = chains[chains.length - 1];
    if (a.first.s0 && a.first.i === 0 && b.last.s1 && b.last.i === n - 1) {
      a.p = [...b.p, ...a.p.slice(1)];
      a.first = b.first;
      chains.pop();
    }
  }
  const P = [];
  for (const ch of chains) {
    const p = (cw ? ch.p : ch.p.slice().reverse()).filter(
      (v, i, A) => !i || hypot(v[0] - A[i - 1][0], v[2] - A[i - 1][2]) > 0.02,
    );
    if (p.length < 2) continue;
    const W = new Way(p);
    if (W.L < 0.15) continue;
    const ok = W.v.every((v) => hypot(v.nx, v.nz) < 2.4);
    if (ok) parapet(mb, W, 0, W.L, -EDGE, 1, S, lod);
    for (const v of W.v) P.push([v.x - v.nx * 0.25, v.z - v.nz * 0.25]);
  }
  for (const k of it.c || []) column(mb, out, { x: k[0], y, z: k[1], nx: 1, nz: 0, yaw: 0 }, 0, k[2], 0, S, lod);
  if (S.roof === 'none' || S.roof === 'canopy' || S.roof === 'wing') {
    if (!lod && S.plants === 2 && it.w > 5.5) out.inst('sky_tree', it.x, y, it.z, 0, 1, it.s & 255);
    return;
  }
  const lift = it.m ? 2.41 : 3.1 + (it.s % 4) * 0.055,
    big = it.m ? q : outset(q, 0.3);
  if (!big) return;
  mb.use(S.roof === 'flat' ? 0xdadedc : S.hex, S.roof === 'flat' ? M.CONCRETE : M.METAL_PANEL).prism(
    big,
    y + lift,
    y + lift + (it.m ? 0.1 : 0.17),
    { bottom: true },
  );
  if (lod) return;
  mb.use(S.hex, M.PLAIN);
  const seen = [];
  for (const p of P) {
    if (seen.some((r) => hypot(r[0] - p[0], r[1] - p[1]) < 1.3)) continue;
    seen.push(p);
    mb.box(p[0] - 0.05, y + 0.02, p[1] - 0.05, p[0] + 0.05, y + lift + 0.02, p[1] + 0.05, 'xXzZ');
  }
  if (!it.m)
    mb.use(...LIGHT).box(it.x - 0.45, y + lift - 0.05, it.z - 0.45, it.x + 0.45, y + lift + 0.02, it.z + 0.45, 'xXyzZ');
}
/** Polygon grown by d, corners cut so that they do not run away. */
function outset(poly, d) {
  const p = signedArea(poly) < 0 ? poly.slice().reverse() : poly,
    n = p.length,
    o = [];
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 1) % n],
      b = p[i],
      c = p[(i + 1) % n],
      l1 = hypot(b[0] - a[0], b[1] - a[1]) || 1,
      l2 = hypot(c[0] - b[0], c[1] - b[1]) || 1,
      n1 = [(b[1] - a[1]) / l1, -(b[0] - a[0]) / l1],
      n2 = [(c[1] - b[1]) / l2, -(c[0] - b[0]) / l2],
      x = n1[0] + n2[0],
      z = n1[1] + n2[1],
      k = max(0.7, (x * x + z * z) / 2);
    o.push([b[0] + (x / k) * d, b[1] + (z / k) * d]);
  }
  return signedArea(o) > 0 ? o : null;
}

// ------------------------------------------------------------------------------------------------ round bridge
export function ring(mb, out, it, lod) {
  const S = STYLE[5],
    K = (it.K || 64) >> lod,
    w = it.w || 4,
    rc = it.r - w / 2,
    T = 2 * PI,
    v = Array.from({ length: K + 1 }, (_, i) => {
      const a = (i / K) * T;
      return { s: rc * a, x: it.x + cos(a) * rc, y: it.y, z: it.z + sin(a) * rc, nx: cos(a), nz: sin(a) };
    }),
    W = new Way(null, null, null, v),
    L = W.L,
    h = w / 2;
  const op = [];
  for (const [lo, hi] of it.o || []) {
    const k = floor(lo / T) * T,
      a = (lo - k) * rc,
      b = (hi - k) * rc;
    if (b > L) op.push([a, L], [0, b - L]);
    else op.push([a, b]);
  }
  const R = W.run(0, L);
  if (lod > 1) {
    body(mb, W, 0, L, w, S, lod);
    return;
  }
  mb.use(...S.fas);
  sweep(mb, R, [
    [-h, -SLAB],
    [-h, 0],
  ]);
  sweep(mb, R, [
    [h, 0],
    [h, -SLAB],
  ]);
  mb.use(...S.gird);
  sweep(mb, R, [
    [h, -SLAB],
    [-h, -SLAB],
  ]);
  sweep(mb, R, [
    [0.85, -SLAB + 0.02],
    [0.6, -0.76],
    [-0.6, -0.76],
    [-0.85, -SLAB + 0.02],
  ]);
  mb.use(...S.floor);
  sweep(mb, R, [
    [-h, 0],
    [-0.15, 0],
  ]);
  mb.use(0xe9c95c, M.PLAIN);
  sweep(mb, R, [
    [-0.15, 0],
    [0.15, 0],
  ]);
  mb.use(...S.floor);
  sweep(mb, R, [
    [0.15, 0],
    [h, 0],
  ]);
  for (const [a, b] of minus(0, L, op)) parapet(mb, W, a, b, h - EDGE, 1, S, lod);
  parapet(mb, W, 0, L, -(h - EDGE), -1, S, lod);
  const y = 2.72,
    P = [
      [-h - 0.1, y],
      [h - 0.75, y + 0.24],
    ],
    Q = P.map((q) => [q[0], q[1] - 0.1]);
  mb.use(S.hex, M.METAL_PANEL);
  const O = new Way(
    null,
    null,
    null,
    v.filter((_, i) => !(i & 1)),
  ).run(0, L);
  sweep(mb, O, P);
  sweep(mb, O, [Q[1], Q[0]]);
  sweep(mb, O, [P[1], Q[1]]);
  sweep(mb, O, [Q[0], P[0]]); // the roof has half as many corners
  if (!lod) {
    for (let i = 0; i < K; i += 4) {
      const s = (i / K) * L;
      frame(mb, W.at(s), -(h - 0.22));
      mb.box(-0.06, 0.02, -0.06, 0.06, y - 0.04, 0.06, 'xXzZ');
      mb.pop();
      mb.beam(W.pt(s, -h + 0.2, y - 0.13), W.pt(s, h - 1, y + 0.08), 0.08, 0.1);
    }
    mb.use(...LIGHT);
    bar(mb, O, 0.2, 0.1, y - 0.03, y + 0.03, 'lrb');
    for (let i = 4; i <= K; i += 4) {
      const a = v[i - 4],
        b = v[i],
        g = (r, d) => [r.x + r.nx * d, r.y, r.z + r.nz * d];
      out.walk([g(a, -h + 0.45), g(b, -h + 0.45), g(b, h), g(a, h)]);
    }
    /* longer than wide: the crowd walks along the longer side */ for (let i = 1; i < 16; i += 2)
      if (hash01(it.s, i) < 0.6) {
        const q = W.at((i / 16) * L);
        if (!op.some(([a, b]) => q.s > a - 1.5 && q.s < b + 1.5))
          out.inst('sky_bench', q.x + q.nx * (h - 0.55), q.y, q.z + q.nz * (h - 0.55), q.yaw - PI / 2, 1, i);
      }
  }
  for (const c of it.c || []) {
    const a = Math.atan2(c[1] - it.z, c[0] - it.x),
      d = hypot(c[0] - it.x, c[1] - it.z) - rc;
    column(
      mb,
      out,
      { x: it.x + cos(a) * rc, y: it.y, z: it.z + sin(a) * rc, nx: cos(a), nz: sin(a), yaw: -a },
      d,
      c[2],
      h,
      S,
      lod,
    );
  }
}

// ------------------------------------------------------------------------------------------------ tubes between towers
export function tube(mb, out, it, lod) {
  const S = STYLE[3],
    a = it.p[0],
    b = it.p[1],
    l = hypot(b[0] - a[0], b[2] - a[2]) || 1,
    e = 0.05 / l,
    P = [
      [a[0] - (b[0] - a[0]) * e, a[1], a[2] - (b[2] - a[2]) * e],
      [b[0] + (b[0] - a[0]) * e, b[1], b[2] + (b[2] - a[2]) * e],
    ],
    W = (nudge(P[1].slice(), P[0], it.ja), nudge(P[0].slice(), P[1], it.jb), new Way(P)),
    w = it.w,
    h = w / 2,
    L = W.L;
  body(mb, W, 0, L, w, S, lod);
  if (lod > 1) {
    mb.use(0xb9dcf2, M.GLASS);
    const R = W.run(0, L);
    sweep(mb, R, [
      [-h, 0],
      [-h, 2.9],
      [h, 2.9],
      [h, 0],
    ]);
    return;
  }
  mb.use(...S.floor);
  sweep(mb, W.run(0, L), [
    [-h, 0],
    [h, 0],
  ]);
  for (const sd of [1, -1]) parapet(mb, W, 0, L, sd * (h - EDGE), sd, S, lod);
  roof(mb, W, 0, L, w, 'box', S, lod, 0, '');
  for (const c of it.c || []) column(mb, out, W.square(c[0]), c[1], c[2], h, S, lod);
  if (lod) return;
  for (const end of [0, 1]) {
    const q = W.at(end ? L - 0.16 : 0.16);
    frame(mb, q);
    mb.use(S.hex, M.METAL_PANEL);
    for (const x of [-1, 1])
      mb.box(min(x * (h + 0.09), x * (h - 0.24)), -0.52, -0.2, max(x * (h + 0.09), x * (h - 0.24)), 2.95, 0.2, 'xXzZ');
    mb.box(-h - 0.09, 2.54, -0.17, h + 0.09, 3.02, 0.17);
    mb.pop();
  }
  mb.use(S.hex, M.METAL_PANEL);
  const n = max(2, round(L / 5));
  for (let i = 0; i < n; i++)
    for (const sd of [1, -1]) {
      const s0 = 0.4 + ((L - 0.8) * i) / n,
        s1 = 0.4 + ((L - 0.8) * (i + 1)) / n;
      mb.beam(
        W.pt(s0, sd * (h + 0.02), i % 2 ? 2.5 : 0.05),
        W.pt(s1, sd * (h + 0.02), i % 2 ? 0.05 : 2.5),
        0.09,
        0.09,
        false,
      );
    }
  const q = W.at(L / 2);
  out.inst('sky_ac', q.x, q.y + 2.88, q.z, q.yaw, 1, it.s & 255);
  out.walk([W.pt(0, -h + 0.2), W.pt(L, -h + 0.2), W.pt(L, h - 0.2), W.pt(0, h - 0.2)]);
}
