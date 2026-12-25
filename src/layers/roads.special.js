// Streets for people: shopping streets with stone and tile patterns, and stairs with landings, side walls and handrails.
import { LAYER } from '../../core/constants.js';
import { M } from '../../core/matids.js';
import { band, face, capAt, part, at, pos, clamp, lerp, mix, tone, streetHash, TACT } from './roads.kit.js';

// field colour, second colour, accent, border stone, paving pattern of the field
const TILES = {
    COMMERCIAL: [
      [0xe6d6c2, 0xd9a78c, 0xc8705a, 0xc9ccd0, 1],
      [0xdfe0de, 0xb9c9d6, 0x8fb2cc, 0xc3c9ce, 2],
      [0xeadfcd, 0xcfc3b2, 0xb98f74, 0xc8c2b8, 0],
    ],
    OLDTOWN: [
      [0xd8c8b2, 0xc3ab90, 0xa9805f, 0xbdb6aa, 1],
      [0xcfcac0, 0xb7b1a6, 0x9d9488, 0xb4b0a8, 3],
    ],
    HERITAGE: [
      [0xcfc7b8, 0xbab09e, 0x9f8f7c, 0xb3ada0, 3],
      [0xd9d1c1, 0xc2b7a4, 0xa99a84, 0xb7b0a3, 0],
    ],
    RESORT: [
      [0xf0dfcb, 0xe7b9a3, 0x7fc0cf, 0xd3cdc4, 1],
      [0xe9e6dc, 0xa8d2d8, 0xf0b98d, 0xcfd2d2, 0],
    ],
    WATERFRONT: [
      [0xdfe4e4, 0xb4cdd6, 0x86b1c4, 0xc4ced3, 2],
      [0xe2d5c1, 0xc7ae8f, 0x9b7f63, 0xc8ccce, 1],
    ],
  },
  PLAINTILE = [
    [0xdedad0, 0xc9c6bd, 0xb7a08d, 0xc4c6c6, 0],
    [0xdad9d6, 0xc3c8cc, 0xa3b3bf, 0xc0c5c8, 1],
    [0xe0d3c1, 0xccb59d, 0xb48a70, 0xc3bfb7, 1],
  ];

// streets with a character of their own (edge field kind): [field, second colour, accent, border stone, pattern of the field]
const KIND = {
  yokocho: [0xb9b0a5, 0xa29a92, 0x8f8880, 0xa9a7a4, 3],
  mews: [0xc4bbae, 0xb0a698, 0xd3cec4, 0xb9b5ad, 3],
  market: [0xd3ccbe, 0xc3bcb0, 0xe0dacd, 0xb8b9b8, 0],
  sando: [0xdcd6c8, 0xc3b8a4, 0xb4a78f, 0xb9b4aa, 2],
  greenway: [0xd2b79a, 0xc4a78a, 0xa9d083, 0xcfccc2, 1],
  promenade: [0xe6e1d5, 0xc9d6dc, 0xc09a70, 0xd2d6d7, 2],
};
/** Stones of a shopping street: the same along its whole name. */
const stones = (e, C) => {
  const list = TILES[C.key] || PLAINTILE;
  return KIND[e.kind] || list[Math.floor(streetHash(e, 11) * list.length)];
};
/** Paving [colour, material, pattern] of a place where shopping streets meet. */
export const plaza = (e, C) => {
  const T = stones(e, C);
  return [mix(mix(T[0], T[1], 0.3), 0xb9b6ae, C.old * 0.5), M.PAVING, T[4]];
};
/** Stripes along a street of half width h, for the kinds and for everything too narrow for a mosaic: [outer, inner, colour, material, pattern]
 *  for the left half (the right one is its mirror image, inner = 0 joins them), cross: [distance, width, colour] of bands across the field. */
function stripes(kind, T, h, C, hash) {
  const P = M.PAVING,
    G = M.GRASS,
    b = clamp(h * 0.14, 0.12, 0.4),
    field = (o, i) => [o, i, T[0], P, T[4]],
    edge = [h, h - b, T[3], P, 0],
    drain = [0x8a94a1, M.PLAIN, 0];
  if (kind === 'yokocho') return { rows: [edge, field(h - b, 0.09), [0.09, 0, ...drain]], cross: [5.4, 0.35, T[2]] }; // a gutter along the middle
  if (kind === 'mews') return { rows: [edge, field(h - b, 0.34), [0.34, 0.09, T[2], P, 0], [0.09, 0, ...drain]] };
  if (kind === 'market') {
    const a = Math.min(clamp(h * 0.4, 0.9, 1.6), (h - b) * 0.6);
    return {
      rows: [edge, [h - b, h - b - 0.18, ...drain], field(h - b - 0.18, a), [a, 0, T[2], P, 1]],
      cross: [7.5, 0.4, T[1]],
    };
  } // stalls stand on the field, people walk on the light aisle
  if (kind === 'sando') {
    const a = clamp(h * 0.5, 0.7, 2.6);
    return {
      rows:
        h > 1.4
          ? [edge, [h - b, a + 0.25, T[1], P, 3], [a + 0.25, a, T[2], P, 0], field(a, 0)]
          : [edge, field(h - b, 0)],
    };
  } // big slabs in the middle, setts beside them
  if (kind === 'greenway') {
    const a = h < 1.8 ? h : clamp(h * 0.55, 1.2, 2.2);
    return { rows: [...(h - a > 0.4 ? [[h, a, T[2], G, 0]] : []), [a, a - 0.12, T[3], P, 0], field(a - 0.12, 0)] };
  }
  if (kind === 'promenade' && h > 1.8) {
    const w = clamp(h * 0.22, 0.7, 1.8),
      o = h - b - clamp(h * 0.12, 0.3, 1.4);
    return {
      rows: [
        edge,
        field(h - b, o),
        [o, o - w, T[2], M.WOOD, 0],
        [o - w, o - w - 0.15, T[1], P, 0],
        field(o - w - 0.15, 0),
      ],
      cross: [9, 0.3, T[1]],
    };
  }
  return { rows: [edge, field(h - b, 0)], cross: [hash < 0.5 ? 4.2 : 6.4, 0.3, T[2]] };
}
function striped(mb, F, lod, T, h, C, kind, hash, col) {
  const { rows, cross } = stripes(kind, T, h, C, hash),
    L = F.L,
    inner = rows.length - 1,
    field = rows.findIndex((r) => r[2] === T[0]); // cross bands interrupt the field only
  rows.forEach(([o, i, c, mat, p], k) => {
    const grass = mat === M.GRASS,
      use = (q) => (grass ? mb.use(q, mat) : mb.use(mat === M.PLAIN ? q : col(q), mat, mat === M.PAVING ? p : 0)),
      put = (S) => {
        if (k === inner && i === 0) band(mb, S, o, -o);
        else {
          band(mb, S, o, i);
          band(mb, S, -i, -o);
        }
      };
    if (!cross || k !== field || lod || L < 2) {
      use(c);
      put(F.S);
      return;
    }
    const n = Math.max(1, Math.round(L / cross[0])),
      u = L / n;
    for (let j = 0; j < n; j++) {
      use(c);
      put(part(F, j * u, (j + 1) * u - cross[1]));
      mb.use(col(cross[2]), M.PAVING, 0);
      put(part(F, (j + 1) * u - cross[1], (j + 1) * u));
    }
  });
}
/** Paving of a shopping street: laid as one mosaic, every stone field has its own colour, nothing lies on top of anything else. */
export function pedestrian(mb, e, F, C, lod, skirt) {
  const T = stones(e, C),
    style = Math.floor(streetHash(e, 12) * 4),
    h = e.w / 2,
    L = F.L,
    w = C.old * 0.5,
    col = (c) => mix(tone(c, 1), 0xb9b6ae, w),
    put = (c, p, s0, s1, d1, d0, y = 0, mat = M.PAVING) => {
      mb.use(col(c), mat, p);
      band(mb, part(F, s0, s1), d1, d0, y);
    };
  if (skirt && lod < 2) {
    mb.use(C.gutter, M.CONCRETE);
    face(mb, F.S, h, -0.8, 0, 1);
    face(mb, F.S, -h, -0.8, 0, -1);
  }
  if (lod === 2) {
    put(T[0], T[4], 0, L, h, -h);
    return;
  }
  if (KIND[e.kind] || h < 2.2) {
    striped(mb, F, lod, T, h, C, e.kind, streetHash(e, 13), col);
    return;
  }
  const b = Math.min(0.5, h * 0.18),
    dr = lod || e.kind === 'arcade' ? 0 : 0.16,
    k = h - b - dr; // border stones, slot drain, field
  for (const s of [1, -1]) {
    const o = (x, y) => (s > 0 ? [x, y] : [-y, -x]);
    put(T[3], 0, 0, L, ...o(h, h - b));
    if (dr) {
      const n = Math.max(1, Math.round(L / 1.2));
      put(0x8a94a1, 0, 0, L, ...o(h - b, k), 0, M.PLAIN);
      if (L < 160)
        for (let i = 0; i < n; i++) {
          const s0 = (L * (i + 0.06)) / n,
            s1 = (L * (i + 0.94)) / n;
          mb.use(0x5b677a, M.PLAIN);
          band(mb, part(F, s0, s1), ...o(h - b - 0.05, k + 0.05), LAYER.PATCH);
        }
    }
  }
  const tact = k > 2.2 && !lod ? (style === 1 ? k * 0.62 : k * 0.5) : 0,
    unit = [6, 4.8, 9, 5.4][style],
    n = Math.max(1, Math.round(L / unit)),
    u = L / n;
  if (lod) {
    const m = Math.max(1, Math.round(L / 24));
    for (let i = 0; i < m; i++)
      put(i % 2 ? mix(T[0], T[1], 0.45) : mix(T[0], T[1], 0.25), T[4], (L * i) / m, (L * (i + 1)) / m, k, -k);
    return;
  }
  for (let i = 0; i < n; i++) {
    const a = i * u,
      z = a + u;
    if (style === 0) {
      const c = Math.min(0.9, u * 0.2);
      put(T[1], 0, a, a + c, k, -k);
      const d = k * 0.42;
      put(T[0], T[4], a + c, z, k, d);
      put(T[0], T[4], a + c, z, -d, -k);
      const m = (a + c + z) / 2,
        q = Math.min(0.75, d * 0.7);
      put(T[0], T[4], a + c, m - q, d, -d);
      put(T[0], T[4], m + q, z, d, -d);
      put(T[0], T[4], m - q, m + q, d, q);
      put(T[0], T[4], m - q, m + q, -q, -d);
      put(T[2], 0, m - q, m + q, q, -q);
    } // cross bands with a square stone in between
    else if (style === 1) {
      const d = k * 0.3;
      put(T[0], T[4], a, z, k, d);
      put(T[0], T[4], a, z, -d, -k);
      const v = u / 3;
      for (let j = 0; j < 3; j++) put(j % 3 === i % 3 ? T[2] : T[1], 0, a + j * v, a + (j + 1) * v, d, -d);
    } // carpet along the middle
    else if (style === 2) {
      const m = Math.max(2, Math.round((2 * k) / 2.4)),
        d = (2 * k) / m,
        v = u / 3;
      for (let j = 0; j < 3; j++)
        for (let c = 0; c < m; c++) {
          const q = (i * 3 + j + c) % 4;
          put(
            q === 0 ? T[1] : q === 2 ? mix(T[0], T[1], 0.35) : T[0],
            T[4],
            a + j * v,
            a + (j + 1) * v,
            k - c * d,
            k - (c + 1) * d,
          );
        }
    } // big chequered plates
    else {
      const r = Math.min(0.35, k * 0.1),
        d = k * 0.5;
      put(i % 2 ? T[0] : mix(T[0], T[1], 0.3), T[4], a, z - 0.3, k, d + r);
      put(i % 2 ? T[0] : mix(T[0], T[1], 0.3), T[4], a, z - 0.3, -d - r, -k);
      put(T[2], 0, a, z - 0.3, d + r, d);
      put(T[2], 0, a, z - 0.3, -d, -d - r);
      put(i % 2 ? mix(T[0], T[1], 0.55) : T[1], T[4], a, z - 0.3, d, -d);
      put(T[3], 0, z - 0.3, z, k, -k);
    } // three aisles with accent lines
  }
  if (tact) {
    mb.use(TACT, M.PAVING);
    band(mb, F.S, tact + 0.15, tact - 0.15, 0.018);
  }
}

/** Heights of a stair along its axis: flights of steps with landings, always at or a little above the line of the edge. */
function flights(F) {
  const up = F.S[F.S.length - 1].y >= F.S[0].y ? 1 : -1,
    S = up > 0 ? F.S : F.S.slice().reverse(),
    L = F.L,
    A = (s) => (up > 0 ? s : L - s),
    o = [],
    line = (s) => at(F, A(s)).y,
    y0 = S[0].y,
    H = S[S.length - 1].y - y0; // s runs uphill
  if (H < 0.12 || L < 0.6) return null;
  const n = Math.max(1, Math.round(H / 0.16)),
    rise = H / n,
    tr = Math.min(0.34, (L * 0.96) / n),
    lead = 0.34;
  let s = 0,
    y = y0;
  o.push({ s: 0, y });
  for (let i = 0; i < n; i++) {
    const next = y + rise;
    let q = o.length > 1 ? o[o.length - 1].s + tr : Math.min(tr, L * 0.02);
    if (next - line(Math.min(L, q)) > lead && i) {
      let a = q,
        b = L;
      for (let k = 0; k < 24; k++) {
        const m = (a + b) / 2;
        if (next - line(m) > rise + 0.02) a = m;
        else b = m;
      }
      q = Math.min(b, L - (n - 1 - i) * tr - 0.02);
    }
    s = Math.max(q, o[o.length - 1].s + 0.05);
    if (s > L - 0.02) s = L - 0.02 * (n - i);
    y = next;
    o.push({ s, y });
  }
  return { steps: o, A, up, rise, L };
}
/** Thickness of the side walls of a stair that is 2 h wide. */
export const sideWall = (h) => Math.min(0.28, h * 0.25);
/** Places where a stair that goes over a ridge or through a hollow turns from up to down, in metres along its axis. */
function turns(F, tol = 0.35) {
  const o = [];
  let dir = 0,
    hi = F.S[0],
    lo = F.S[0];
  for (const q of F.S) {
    if (dir <= 0 && q.y > lo.y + tol) {
      if (dir) o.push(lo.s);
      dir = 1;
      hi = q;
    }
    if (dir >= 0 && q.y < hi.y - tol) {
      if (dir) o.push(hi.s);
      dir = -1;
      lo = q;
    }
    if (q.y > hi.y) hi = q;
    if (q.y < lo.y) lo = q;
  }
  return o.filter((s) => s > 0.8 && s < F.L - 0.8);
}
export function stair(mb, solid, e, F, C, lod, out) {
  const T = lod ? [] : turns(F),
    c = [0, ...T, F.L];
  if (!T.length) {
    stairRun(mb, solid, e, F, C, lod, out);
    return;
  }
  for (let i = 1; i < c.length; i++)
    stairRun(
      mb,
      solid,
      e,
      { ...F, S: part(F, c[i - 1], c[i]).map((q) => ({ ...q, s: q.s - c[i - 1] })), L: c[i] - c[i - 1] },
      C,
      lod,
      out,
    );
}
function stairRun(mb, solid, e, F, C, lod, out) {
  const h = e.w / 2,
    W = sideWall(h),
    k = h - W,
    T = flights(F),
    stone = mix([0xcfcfc9, 0xd3cabb, 0xc9ced0][Math.floor(streetHash(e, 21) * 3)], 0xb5b3aa, C.old),
    wallC = tone(stone, 0.94);
  if (!T || lod) {
    const lift = T ? 0.12 : 0;
    mb.use(tone(stone, 0.97), M.PAVING);
    band(mb, F.S, k, -k, lift);
    for (const s of [1, -1]) {
      mb.use(wallC, M.CONCRETE);
      band(mb, F.S, s > 0 ? h : -k, s > 0 ? k : -h, lift + 0.2);
      if (lod < 2) {
        face(mb, F.S, s * h, -0.8, lift + 0.2, s);
        face(mb, F.S, s * k, lift, lift + 0.2, -s);
      }
    }
    if (lod < 2)
      for (const [q, d] of [
        [F.S[0], -1],
        [F.S[F.S.length - 1], 1],
      ])
        for (const s of [1, -1]) capAt(mb, q, s > 0 ? h : -k, s > 0 ? k : -h, -0.3, lift + 0.2, d);
    if (!lod)
      out.walk([
        pos(F.S[0], k, lift),
        pos(F.S[0], -k, lift),
        pos(F.S[F.S.length - 1], -k, lift),
        pos(F.S[F.S.length - 1], k, lift),
      ]);
    return;
  }
  const { steps, A, up, L } = T,
    abs = (y) => (q) => y - q.y,
    seg = (a, b) => (up > 0 ? part(F, A(a), A(b)) : part(F, A(b), A(a)));
  steps.forEach((p, i) => {
    const s1 = i < steps.length - 1 ? steps[i + 1].s : L,
      landing = s1 - p.s > 0.6;
    mb.use(landing ? stone : i % 2 ? tone(stone, 1.03) : tone(stone, 1), landing ? M.PAVING : M.CONCRETE);
    band(mb, seg(p.s, s1), k, -k, abs(p.y));
    if (i) {
      const q = at(F, A(p.s)),
        y0 = steps[i - 1].y - q.y,
        y1 = p.y - q.y;
      mb.use(tone(stone, 0.86), M.CONCRETE);
      capAt(mb, q, k, -k, y0, y1, -up);
    }
  });
  // walkable planes: one per flight and one per landing
  for (let i = 0; i < steps.length;) {
    let j = i;
    while (j < steps.length - 1 && steps[j + 1].s - steps[j].s <= 0.6) j++;
    const e1 = j < steps.length - 1 ? steps[j + 1].s : L;
    if (j > i) {
      const a = at(F, A(steps[i].s)),
        b = at(F, A(steps[j].s));
      out.walk([
        pos(a, k, steps[i].y - a.y),
        pos(a, -k, steps[i].y - a.y),
        pos(b, -k, steps[j].y - b.y),
        pos(b, k, steps[j].y - b.y),
      ]);
    }
    const a = at(F, A(steps[j].s)),
      b = at(F, A(e1));
    if (e1 - steps[j].s > 0.1)
      out.walk([
        pos(a, k, steps[j].y - a.y),
        pos(a, -k, steps[j].y - a.y),
        pos(b, -k, steps[j].y - b.y),
        pos(b, k, steps[j].y - b.y),
      ]);
    i = j + 1;
  }
  // side walls follow the slope above the highest step
  const top = 0.52;
  for (const s of [1, -1]) {
    mb.use(wallC, M.CONCRETE);
    band(mb, F.S, s > 0 ? h : -k, s > 0 ? k : -h, top);
    face(mb, F.S, s * h, -0.8, top, s);
    face(mb, F.S, s * k, -0.02, top, -s);
    for (const [q, d] of [
      [F.S[0], -1],
      [F.S[F.S.length - 1], 1],
    ])
      capAt(mb, q, s > 0 ? h : -k, s > 0 ? k : -h, -0.3, top, d);
  }
  // handrails on the walls, and one in the middle of wide stairs
  const steel = streetHash(e, 22) < 0.5 ? 0x9fb0bd : 0x6f9a86,
    rails = [k + 0.07, -k - 0.07];
  if (k > 2.1) rails.push(0);
  if (L < 1.6) return;
  solid.use(steel, M.PLAIN);
  const m = Math.max(1, Math.ceil((L - 0.5) / 1.8)),
    Q = Array.from({ length: m + 1 }, (_, i) => at(F, 0.25 + ((L - 0.5) * i) / m));
  for (const d of rails) {
    const y0 = d ? top - 0.02 : 0.1,
      y1 = d ? top + 0.62 : 1.25,
      mid = lerp(y0, y1, 0.55);
    Q.forEach((q, i) => {
      const p = pos(q, d);
      solid.cyl(p[0], p[1] + y0, p[2], 0.022, y1 - y0, 6, { cap: false });
      if (i) {
        solid.beam(pos(Q[i - 1], d, y1), pos(q, d, y1), 0.05, 0.05);
        solid.beam(pos(Q[i - 1], d, mid), pos(q, d, mid), 0.03, 0.03);
      }
    });
  }
}
