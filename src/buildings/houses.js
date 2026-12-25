// Detached houses: the everyday Japanese house, 20 types from the old wooden house with a veranda to the three storey pencil house.
// How a type works: plan(c) decides the masses and queues roofs, doors, balconies and so on; House does the rest the same way on every lod: ground, fences,
// two-tone walls, windows wherever a wall is still free, air conditioners, pipes, garden. far() runs the same plan and keeps only the masses.
//  - plans are drawn with the parking space on the LEFT; every helper mirrors its input when c.m is -1, so half of the houses are the other way round.
//  - every random stream comes from c.sub(tag), so a part may draw as much as it likes without disturbing the other lods.
//  - c.keep: boxes on or in front of walls that windows, pipes and machines avoid. c.solid: occupied ground that plants avoid.
import { fitHouse } from './farhouse.js';
import { lotLife } from './houses_walls.js';
import { M, FAR } from '../../core/matids.js';
import { Rng, hashN, hashStr } from '../../core/rng.js';
import { mixHex, lump, limb, crown } from '../../core/plantkit.js';
import * as K from '../../core/buildkit.js';
export const family = 'houses';

const FL = 0.45,
  ST = 2.8,
  eave = (n) => FL + n * ST; // ground floor level above the lot, storey height, wall top of n storeys
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t;
const TAGS = new Map(),
  tagHash = (t) => {
    let h = TAGS.get(t);
    if (h === undefined) TAGS.set(t, (h = hashStr(t)));
    return h;
  };

// ------------------------------------------------------------------------------------------------ looks
const LIGHT = [
    0xf4f1ea, 0xede7db, 0xf2e4d0, 0xe9d9c3, 0xe3e8ec, 0xdce6e2, 0xd8e2ea, 0xf6e9c8, 0xefdfd4, 0xe9e2ee, 0xf3ecd9,
  ],
  WARM = [0xf2e4d0, 0xe9d9c3, 0xede7db, 0xe6d6ba, 0xdfd3bf, 0xd9cfc0, 0xe8dccb],
  PASTEL = [0xf6d9d2, 0xf7e6b8, 0xcfe6d6, 0xcfe0f2, 0xf3cfae, 0xf6efdc, 0xf4e0c0];
const DEEP = [
  0xc9a988, 0xb98f74, 0x9fb0be, 0x8fa3b8, 0xa9b8a0, 0xc98f78, 0xd9be94, 0xb7a79a, 0x9c8878, 0x7f93a8, 0xa5806a,
  0x93a59c,
];
const TILES = [
    0x5f6f88, 0x566a80, 0x6b7484, 0x7a6a78, 0x4f6a72, 0xb5614c, 0x8c5f4e, 0xa36a52, 0x6e8a78, 0x5b86b4, 0x5a7f70,
  ],
  SLATES = [0x6b7a8c, 0x7d6f68, 0x94655a, 0x64806f, 0x5d6d86, 0x8f867a, 0x5f7f9a],
  METALS = [0x7f93a8, 0x6f9a94, 0xb0705a, 0x8fa6c2, 0x6a86ac, 0x8a6f62, 0x9fb4c4, 0x6b7a8c];
/** era: wall materials [[mat, swap], weight], colours of the upper and lower storey, roof, chances. swap turns the pattern by 90 degrees (boards lying). */
const ERAS = {
  old: {
    wall: [0xb98a5e, 0xa97e57, 0xc79a6c, 0xd3ae82, 0x9f7a56],
    mats: [
      [M.WOOD, 0],
      [M.WOOD, 1],
    ],
    two: 0.7,
    low: [0xb98a5e, 0x9f7a56, 0xa97e57],
    lowMat: [
      [M.WOOD, 0],
      [M.WOOD, 1],
    ],
    hi: [0xf0e6d2, 0xf4f1ea, 0xe6d6ba, 0xe8dccb],
    roofs: TILES.slice(0, 7),
    rmat: M.ROOF_TILE,
    frames: [0x8f6a4a, 0x7d5f45, 0xa87f58],
    trims: [0x8f6a4a, 0x7d5f45],
    doors: [0x8f6a4a, 0x7d5f45],
    shut: 0.6,
    hood: 0.5,
    fences: ['wood', 'bamboo', 'hedge', 'block', 'plaster'],
    ground: ['soil', 'gravel', 'grass'],
  },
  showa: {
    wall: WARM.concat([0xdce6e2, 0xf4f1ea, 0xe3dfe0]),
    mats: [
      [M.PLASTER, 0],
      [M.PLASTER, 0],
      [M.PLASTER, 0],
      [M.TILE_SMALL, 0],
    ],
    two: 0.35,
    low: DEEP,
    lowMat: [
      [M.TILE_SMALL, 0],
      [M.BRICK, 0],
      [M.WOOD, 0],
    ],
    roofs: TILES,
    rmat: M.ROOF_TILE,
    frames: [0x7d6e60, 0xc3ccd4, 0xc3ccd4],
    trims: [0xe9ecee, 0xd9cdbb, 0x9c8878, 0xf6f4ee],
    doors: [0x8f6a4a, 0xa5806a, 0x7d8b9c, 0x6f8a78],
    shut: 0.75,
    hood: 0.35,
    fences: ['block', 'block', 'hedge', 'metal', 'bars', 'plaster', 'brick'],
    ground: ['gravel', 'grass', 'soil', 'paving'],
  },
  heisei: {
    wall: LIGHT.concat(PASTEL.slice(0, 3)),
    mats: [
      [M.BRICK, 0],
      [M.PLASTER, 0],
      [M.TILE_SMALL, 0],
      [M.WOOD, 1],
    ],
    two: 0.6,
    low: DEEP,
    lowMat: [
      [M.BRICK, 0],
      [M.BRICK, 0],
      [M.STONE, 0],
      [M.TILE_SMALL, 0],
    ],
    roofs: SLATES,
    rmat: M.ROOF_SHINGLE,
    frames: [0xf4f4f0, 0xf4f4f0, 0x7d6e60, 0xc3ccd4],
    trims: [0xf6f4ee, 0xf6f4ee, 0xe9ecee, 0x9c8878],
    doors: [0x8f6a4a, 0xb5614c, 0x5f8a78, 0x5f6f88, 0xa87f58],
    shut: 0.3,
    hood: 0.15,
    fences: ['metal', 'brick', 'hedge', 'bars', 'block', 'picket'],
    ground: ['grass', 'grass', 'paving', 'gravel'],
  },
  reiwa: {
    wall: [0xf4f1ea, 0xf6f4ee, 0xe3e8ec, 0xe9e4da, 0xd8dde2, 0x9fb0be, 0xb7b0a6, 0x8fa3b8],
    mats: [
      [M.CORRUGATED, 0],
      [M.PLASTER, 0],
      [M.PLASTER, 0],
      [M.METAL_PANEL, 0],
    ],
    two: 0.55,
    low: [0xa87f58, 0xb98a5e, 0x8c7a70, 0x7f8c9c, 0xc9a988, 0x93a59c],
    lowMat: [
      [M.WOOD, 0],
      [M.WOOD, 1],
      [M.STONE, 0],
      [M.CORRUGATED, 0],
    ],
    roofs: METALS,
    rmat: M.ROOF_METAL,
    frames: [0x55657e, 0xf4f4f0, 0x6b6a72, 0xc3ccd4],
    trims: [0x7d8b9c, 0xf6f4ee, 0x6b7a8c],
    doors: [0x8f6a4a, 0xa87f58, 0x55657e, 0xb98a5e],
    shut: 0.12,
    hood: 0.05,
    fences: ['metal', 'wood', 'hedge', 'none', 'none', 'block'],
    ground: ['grass', 'gravel', 'paving', 'concrete'],
  },
  west: {
    wall: PASTEL.concat([0xf4f1ea, 0xf2e4d0]),
    mats: [
      [M.PLASTER, 0],
      [M.PLASTER, 0],
      [M.WOOD, 1],
    ],
    two: 0.35,
    low: [0xd9b08c, 0xc98f78, 0xcdbfa8, 0xd9c6b0],
    lowMat: [
      [M.BRICK, 0],
      [M.STONE, 0],
    ],
    roofs: [0xc97b58, 0xb5614c, 0xc98a5e, 0x9a6a58, 0x6e8a78, 0x5b86b4],
    rmat: M.ROOF_TILE,
    frames: [0xf4f4f0, 0xf4f4f0, 0xa87f58],
    trims: [0xf8f6f0, 0xf6f4ee],
    doors: [0x5f8a78, 0xb5614c, 0x5b7fb0, 0x8f6a4a],
    shut: 0,
    hood: 0,
    fences: ['brick', 'picket', 'bars', 'hedge'],
    ground: ['grass', 'grass', 'paving'],
  },
};

/** Windows by role of the wall and storey, with weights. Heads line up 2 m above the floor. */
const ROLES = {
  f1: [
    ['terrace', 'waist', 'tall', 'slits', null],
    [6, 3, 1, 1, 0.7],
  ],
  f2: [
    ['waist', 'pair', 'squares', 'high', 'tall', null],
    [6, 2, 1, 0.7, 1, 0.5],
  ],
  s1: [
    ['small', 'tiny', 'slit', 'waist', null],
    [3, 3, 2, 2, 2.5],
  ],
  s2: [
    ['small', 'slit', 'waist', 'high', 'squares', null],
    [3, 2, 2, 1, 0.6, 2.5],
  ],
  b1: [
    ['small', 'tiny', 'waist', 'terrace', null],
    [3, 3, 2, 1, 1],
  ],
  b2: [
    ['small', 'waist', 'slit', null],
    [3, 3, 1, 1],
  ],
};
const WIN = {
  // [dx, w, h] of the panes; 0 = as wide as the slot allows
  terrace: [[0, 0, 2.0]],
  waist: [[0, 0, 1.1]],
  small: [[0, 0.65, 0.9]],
  tiny: [[0, 0.6, 0.5]],
  slit: [[0, 0.38, 1.25]],
  slits: [
    [-0.42, 0.36, 1.5],
    [0.42, 0.36, 1.5],
  ],
  squares: [
    [-0.72, 0.5, 0.5],
    [0, 0.5, 0.5],
    [0.72, 0.5, 0.5],
  ],
  high: [[0, 1.6, 0.45]],
  tall: [[0, 0.78, 1.35]],
  pair: [
    [-0.52, 0.72, 1.1],
    [0.52, 0.72, 1.1],
  ],
  arch: [[0, 0.85, 1.4]],
  arches: [
    [-0.62, 0.72, 1.35],
    [0.62, 0.72, 1.35],
  ],
  round: [[0, 0.7, 0.7]],
};

class House {
  constructor(b, mb, lod, rng, era) {
    Object.assign(this, {
      b,
      mb,
      lod,
      w: b.w,
      d: b.d,
      X: b.w / 2,
      Z: b.d / 2,
      F: Math.min(0, b.front || 0),
      boxes: [],
      segs: [],
      keep: [],
      solid: [],
      areas: [],
      q: [],
      late: [],
      belts: [],
      gates: [],
      trees: 0,
      fronts: [],
    });
    this.seed = b.seed;
    this.old = b.int < 0.35;
    const r = (this.r = rng),
      pickEra = Array.isArray(era) ? r.pick(era) : era,
      E = ERAS[pickEra],
      m = r.pick(E.mats),
      lm = r.pick(E.lowMat);
    this.era = pickEra;
    this.m = r.chance(0.5) ? 1 : -1;
    const two = r.chance(E.two),
      v = (list, k = 0.035) => K.vary(r, r.pick(list), k),
      wall = v(E.wall),
      low = v(E.low),
      hi = E.hi ? v(E.hi) : wall,
      roof = v(E.roofs, 0.05),
      fade = (c) => (this.old ? mixHex(c, 0xb9b8b4, 0.16) : c);
    const up = { hex: fade(E.hi && two ? hi : wall), mat: E.hi && two ? M.PLASTER : m[0], swap: m[1] };
    this.s = {
      up,
      low: two ? { hex: fade(low), mat: lm[0], swap: lm[1] } : up,
      at: r.pick([eave(1) - 0.02, eave(1) - 0.02, FL + 1]),
      belt: r.chance(0.6),
      trim: r.pick(E.trims),
      frame: r.pick(E.frames),
      roof: fade(roof),
      rmat: E.rmat,
      door: r.pick(E.doors),
      shut: r.chance(E.shut),
      hood: r.chance(E.hood),
      fence: r.pick(E.fences),
      ground: r.pick(E.ground),
      gutter: r.pick([0xe3e6e6, 0x8f7d70, 0xb9c4cc]),
      grilles: r.chance(0.5),
      rails: r.chance(0.5),
      accent: r.pick([0xe5836a, 0x5b7fb0, 0x5f8a78, 0xe2a77a, 0x8fa6c2]),
      th: E.rmat === M.ROOF_METAL ? 0.12 : 0.16,
    };
  }
  sub(tag) {
    return new Rng(hashN(this.seed, tagHash(tag)));
  }
  W(q) {
    return this.m > 0 ? q : { ...q, x0: -q.x1, x1: -q.x0 };
  }
  S(s) {
    return this.m > 0 ? s : { f: 'f', b: 'b', l: 'r', r: 'l' }[s];
  }
  // ---------------------------------------------------------------------------------------------- masses
  /** Volume of the house in plan coordinates. o: up / low = paint, at = height where low ends, win = { f, r, b, l } roles or null, far = extra height for the far box, bare: no foundation strip. */
  box(x0, z0, x1, z1, y0, y1, o = {}) {
    const q = { x0: Math.min(x0, x1), z0, x1: Math.max(x0, x1), z1, y0, y1 };
    this.boxes.push({ ...this.W(q), o, plan: q });
    if (y0 < 0.1) this.ground(q, 0.1);
    return q;
  }
  ground(q, e = 0) {
    const w = this.W(q);
    this.solid.push({ x0: w.x0 - e, z0: w.z0 - e, x1: w.x1 + e, z1: w.z1 + e });
  }
  /** Wall frame of one side of a box: start and end of the wall as in mb.facade. */
  wall(q, side) {
    const w = this.W(q),
      s = this.S(side),
      [x0, z0, x1, z1] = {
        f: [w.x0, w.z1, w.x1, w.z1],
        r: [w.x1, w.z1, w.x1, w.z0],
        b: [w.x1, w.z0, w.x0, w.z0],
        l: [w.x0, w.z0, w.x0, w.z1],
      }[s];
    return { side: s, x0, z0, x1, z1, L: Math.hypot(x1 - x0, z1 - z0), y0: q.y0, y1: q.y1 };
  }
  /** Position along a wall frame of plan coordinate v (x on front and back walls, z on side walls). */
  along(F, v) {
    const x = F.side === 'f' || F.side === 'b' ? v * this.m : v;
    return { f: x - F.x0, r: F.z0 - x, b: F.x0 - x, l: x - F.z0 }[F.side];
  }
  on(F, fn) {
    return K.onWall(this.mb, F.x0, F.z0, F.x1, F.z1, fn);
  }
  room(F, u0, u1, y0, y1, d = 0.3, back = 0.04) {
    const c = (F.x1 - F.x0) / F.L,
      s = (F.z1 - F.z0) / F.L,
      P = (u, o) => [F.x0 + c * u - s * o, F.z0 + s * u + c * o],
      p = [P(u0, -back), P(u1, -back), P(u0, d), P(u1, d)],
      X = p.map((q) => q[0]),
      Z = p.map((q) => q[1]);
    return { x0: Math.min(...X), x1: Math.max(...X), z0: Math.min(...Z), z1: Math.max(...Z), y0, y1 };
  }
  /** Is there less than 0.75 m between this wall and the edge of the lot? */
  tight(F) {
    return (F.side === 'l' || F.side === 'r' ? this.X - Math.abs(F.x0) : this.Z - Math.abs(F.z0)) < 0.75;
  }
  hit(k) {
    const e = 0.005;
    return this.keep.some(
      (o) =>
        o.x0 < k.x1 - e && o.x1 > k.x0 + e && o.z0 < k.z1 - e && o.z1 > k.z0 + e && o.y0 < k.y1 - e && o.y1 > k.y0 + e,
    );
  }
  free(x, z, r) {
    return this.solid.every((o) => x + r <= o.x0 || x - r >= o.x1 || z + r <= o.z0 || z - r >= o.z1);
  }

  // ---------------------------------------------------------------------------------------------- roofs (local rectangles, no mirroring below the public functions)
  /** One roof plane: convex polygon [[x,z,tag]] (tag of the edge that starts there: 'e' eave with gutter, 'v' other visible edge), through o at height y, rising with slope k along the unit vector u. */
  plane(P, o, u, y, k, S = {}) {
    const { mb, lod } = this,
      th = lod > 1 ? 0 : (S.th ?? this.s.th),
      n = P.length,
      Y = (x, z) => y + k * ((x - o[0]) * u[0] + (z - o[1]) * u[1]),
      l = Math.hypot(1, k);
    let a = 0;
    for (let i = 0; i < n; i++) {
      const q = P[(i + 1) % n];
      a += P[i][0] * q[1] - q[0] * P[i][1];
    }
    if (a > 0)
      P = P.map((_, i) => {
        const p = P[n - 1 - i],
          t = P[(2 * n - 2 - i) % n];
        return [p[0], p[1], t[2]];
      });
    mb.use(S.hex ?? this.s.roof, S.mat ?? this.s.rmat);
    let b = mb.nv;
    for (const [x, z] of P)
      mb.v(
        x,
        Y(x, z) + th,
        z,
        -k * u[0],
        1,
        -k * u[1],
        (z - o[1]) * u[0] - (x - o[0]) * u[1],
        ((x - o[0]) * u[0] + (z - o[1]) * u[1]) * l,
      );
    for (let i = 1; i < n - 1; i++) mb.i3(b, b + i, b + i + 1);
    if (lod > 1) return;
    const trim = S.trim ?? this.s.trim;
    for (let i = 0; i < n; i++) {
      const p = P[i],
        q = P[(i + 1) % n];
      if (!p[2]) continue;
      const yp = Y(p[0], p[1]),
        yq = Y(q[0], q[1]);
      mb.use(trim, M.PLAIN).quad([p[0], yp, p[1]], [q[0], yq, q[1]], [q[0], yq + th, q[1]], [p[0], yp + th, p[1]]);
      if (p[2] === 'e' && !lod && S.gutter !== false) {
        const L = Math.hypot(q[0] - p[0], q[1] - p[1]),
          tx = (q[0] - p[0]) / L,
          tz = (q[1] - p[1]) / L,
          ox = -tz * 0.07,
          oz = tx * 0.07,
          i = 0.025;
        K.beam(
          mb.use(this.s.gutter, M.PLAIN),
          [p[0] + ox + tx * i, yp + th * 0.4, p[1] + oz + tz * i],
          [q[0] + ox - tx * i, yq + th * 0.4, q[1] + oz - tz * i],
          0.1,
          0.1,
        );
      }
    }
    if (lod) return;
    mb.use(
      S.soffit ?? (this.era === 'old' ? 0xa87f58 : mixHex(trim, 0xf4f1ea, 0.5)),
      this.era === 'old' ? M.WOOD : M.PLAIN,
    );
    b = mb.nv;
    for (const [x, z] of P) mb.v(x, Y(x, z), z, k * u[0], -1, k * u[1], x, z);
    for (let i = 1; i < n - 1; i++) mb.i3(b, b + i + 1, b + i);
  }
  /** Flat plate lying on a roof plane (solar panels, roof window): s along the eave, t uphill in plan metres, h above the tiles. */
  plate(o, u, y, k, s0, s1, t0, t1, h, hex, mat) {
    const { mb, lod } = this,
      Y0 = this.s.th,
      P = (s, t, e) => [o[0] - u[1] * s + u[0] * t, y + k * t + Y0 + e, o[1] + u[0] * s + u[1] * t],
      q = [P(s0, t0, h), P(s1, t0, h), P(s1, t1, h), P(s0, t1, h)],
      l = (t1 - t0) * Math.hypot(1, k);
    if (lod > 1) return;
    mb.use(hex, mat).quad(...q, [
      [0, 0],
      [s1 - s0, 0],
      [s1 - s0, l],
      [0, l],
    ]);
    if (lod) return;
    mb.use(0xdfe5ea, M.PLAIN);
    const g = [P(s0, t0, 0.01), P(s1, t0, 0.01), P(s1, t1, 0.01), P(s0, t1, 0.01)];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      mb.quad(g[i], g[j], q[j], q[i]);
    }
  }
  /** Vertical polygon in the plane x = const looking along s * x, points [[z,y]...]. */
  end(x, s, pts, paint) {
    const { mb } = this;
    let a = 0;
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      a += p[0] * q[1] - q[0] * p[1];
    });
    if (a * s > 0) pts = pts.slice().reverse();
    mb.use(paint.hex, this.lod > 1 && paint.mat === M.WOOD ? M.PLASTER : paint.mat);
    const b = mb.nv;
    for (const [z, y] of pts) mb.v(x, y, z, s, 0, 0, paint.swap ? y : -z * s, paint.swap ? z : y);
    for (let i = 1; i < pts.length - 1; i++) mb.i3(b, b + i, b + i + 1);
  }
  frame(q, yaw, fn) {
    const t = Math.abs(Math.sin(yaw)) > 0.5,
      w = q.x1 - q.x0,
      d = q.z1 - q.z0;
    return K.at(this.mb, (q.x0 + q.x1) / 2, 0, (q.z0 + q.z1) / 2, yaw, () => fn(t ? d : w, t ? w : d));
  }
  ridge(x0, x1, z, y, kind = this.s.rmat) {
    if (this.lod) return;
    const { mb } = this,
      tile = kind === M.ROOF_TILE;
    mb.use(mixHex(this.s.roof, 0x3a4660, 0.18), M.PLAIN);
    if (!tile) {
      x0 -= 0.03;
      x1 += 0.03;
      K.sweep(
        mb,
        [
          [x0, z],
          [x1, z],
        ],
        [
          [-0.17, -0.05],
          [0, 0.07],
          [0.17, -0.05],
        ],
        { y, caps: false },
      );
      return;
    }
    x0 -= 0.05;
    x1 += 0.05;
    K.sweep(
      mb,
      [
        [x0, z],
        [x1, z],
      ],
      [
        [-0.17, -0.12],
        [-0.11, 0.16],
        [0.11, 0.16],
        [0.17, -0.12],
      ],
      { y },
    );
    for (const x of [x0, x1]) mb.cbox(x, y - 0.17, z, 0.15, 0.45, 0.4, 'xXyYzZ');
  }
  /** Overhangs of a roof over the box q (lot coordinates) so that eaves with their gutters stay inside the lot: [front, back, right, left] seen in the frame turned by yaw. */
  over(q, yaw, e, v, gutter = true) {
    const k = Math.round(yaw / (Math.PI / 2)),
      D = [this.Z - q.z1, this.X - q.x1, q.z0 + this.Z, q.x0 + this.X],
      g = gutter ? 0.17 : 0.06,
      at = (i) => D[(((k + i) % 4) + 4) % 4];
    return [
      Math.min(e[0], Math.max(0.05, at(0) - g)),
      Math.min(e[1], Math.max(0.05, at(2) - g)),
      Math.min(v, Math.max(0.04, at(1) - 0.06)),
      Math.min(v, Math.max(0.04, at(3) - 0.06)),
    ];
  }
  /** Gable roof. o: axis of the ridge, eo / vo overhang at eaves and gables, at = place of the ridge (0.5 middle), paint of the gable walls, solar share, vent. */
  gable(p, y, k, o = {}) {
    this.q.push(() => this._gable(this.W(p), y, k, o));
    const D = o.axis === 'z' ? p.x1 - p.x0 : p.z1 - p.z0;
    return y + k * D * (o.at ?? 0.5);
  }
  _gable(
    q,
    y,
    k,
    { axis = 'x', eo = 0.55, vo = 0.4, at = 0.5, paint = this.s.up, solar, vent = true, canopy, hex, mat, gutter } = {},
  ) {
    const [ef, eb, vr, vl] = canopy
      ? [eo, eo, vo, vo]
      : this.over(q, axis === 'z' ? Math.PI / 2 : 0, [eo, eo], vo, gutter !== false);
    this.frame(q, axis === 'z' ? Math.PI / 2 : 0, (L, D) => {
      const zr = D / 2 - D * at,
        R = y + k * D * at,
        kb = (k * at) / (1 - at),
        a = -L / 2 - vl,
        b = L / 2 + vr,
        S = { hex, mat, gutter };
      this.plane(
        [
          [a, D / 2 + ef, 'e'],
          [b, D / 2 + ef, 'v'],
          [b, zr],
          [a, zr, 'v'],
        ],
        [0, D / 2],
        [0, -1],
        y,
        k,
        S,
      );
      this.plane(
        [
          [b, -D / 2 - eb, 'e'],
          [a, -D / 2 - eb, 'v'],
          [a, zr],
          [b, zr, 'v'],
        ],
        [0, -D / 2],
        [0, 1],
        y,
        kb,
        S,
      );
      for (const s of canopy ? [-1] : [-1, 1]) {
        this.end(
          (s * L) / 2,
          s,
          [
            [D / 2, y],
            [zr, R],
            [-D / 2, y],
          ],
          paint,
        );
        if (vent && !this.lod && D > 3.6)
          K.at(this.mb, (s * L) / 2, 0, zr, (s * Math.PI) / 2, () => {
            this.mb.use(this.s.trim, M.PLAIN).box(-0.26, R - 0.95, 0, 0.26, R - 0.6, 0.05, 'xXyYZ');
            this.mb.use(mixHex(this.s.trim, 0x55657e, 0.4), M.PLAIN);
            for (const e of [0, 1, 2])
              this.mb.box(-0.21, R - 0.9 + e * 0.1, 0.072, 0.21, R - 0.86 + e * 0.1, 0.072, 'Z');
          });
      }
      if (canopy) this.ridge(a, b - 0.12, zr, R + this.s.th, M.ROOF_METAL);
      else this.ridge(a, b, zr, R + this.s.th, mat);
      if (solar) this.solar([0, D / 2], [0, -1], y, k, L, D * at, solar);
    });
  }
  solar(o, u, y, k, L, D, share) {
    const n = Math.floor((L * share) / 1.02),
      t = Math.hypot(1, k),
      m = Math.max(0, Math.floor(((D - 0.7) * t) / 1.7));
    if (n < 1 || m < 1) return;
    const w = n * 1.02,
      h = (Math.min(m, 3) * 1.7) / t,
      t0 = Math.max(0.3, (D - h) / 2);
    this.plate(o, u, y, k, -w / 2, w / 2, t0, t0 + h, 0.12, 0x4f78b0, M.SOLAR);
  }
  /** The same overhang on all four sides, as wide as the narrowest gap to the lot border allows. */
  around(q, eo) {
    return Math.min(eo, Math.max(0.05, Math.min(this.Z - q.z1, this.X - q.x1, q.z0 + this.Z, q.x0 + this.X) - 0.17));
  }
  /** Hipped roof, a pyramid on a square. */
  hip(p, y, k, o = {}) {
    this.q.push(() => this._hip(this.W(p), y, k, o));
    return y + (k * Math.min(p.x1 - p.x0, p.z1 - p.z0)) / 2;
  }
  _hip(q, y, k, { eo = 0.55, solar, hex, mat } = {}) {
    eo = this.around(q, eo);
    const turn = q.z1 - q.z0 > q.x1 - q.x0;
    this.frame(q, turn ? Math.PI / 2 : 0, (L, D) => {
      const X = L / 2 + eo,
        Z = D / 2 + eo,
        r = X - Z,
        y0 = y - eo * k,
        R = y0 + Z * k,
        S = { hex, mat },
        t = r > 0.05;
      for (const s of [1, -1]) {
        this.plane(
          t
            ? [
                [-X * s, Z * s, 'e'],
                [X * s, Z * s],
                [r * s, 0],
                [-r * s, 0],
              ]
            : [
                [-X * s, Z * s, 'e'],
                [X * s, Z * s],
                [0, 0],
              ],
          [0, Z * s],
          [0, -s],
          y0,
          k,
          S,
        );
        this.plane(
          [
            [X * s, Z * s, 'e'],
            [X * s, -Z * s],
            [r * s, 0],
          ],
          [X * s, 0],
          [-s, 0],
          y0,
          k,
          S,
        );
      }
      if (this.lod) return;
      const T = this.s.th,
        c = mixHex(this.s.roof, 0x3a4660, 0.18),
        w = this.s.rmat === M.ROOF_TILE ? [0.2, 0.18] : [0.16, 0.08];
      if (t) this.ridge(-r, r, 0, R + T);
      this.mb.use(c, M.PLAIN);
      for (const a of [-1, 1])
        for (const b of [-1, 1])
          K.beam(this.mb, [a * (X - 0.04), y0 + 0.04 * k + T, b * (Z - 0.04)], [a * r, R + T, 0], ...w);
      if (!t) this.mb.cyl(0, R + T, 0, 0.13, 0.32, 6, { r1: 0.05 });
      if (solar) this.solar([0, D / 2], [0, -1], y, k, L - D * 0.55, D / 2, solar);
    });
  }
  /** Hip-and-gable roof (irimoya): hips below, a small gable above. g = share of the half depth where the gable stands. */
  irimoya(p, y, k, o = {}) {
    this.q.push(() => this._iri(this.W(p), y, k, o));
    return y + (k * Math.min(p.x1 - p.x0, p.z1 - p.z0)) / 2;
  }
  _iri(q, y, k, { eo = 0.8, g = 0.42, paint = { hex: 0xf4f1ea, mat: M.PLASTER } } = {}) {
    eo = this.around(q, eo);
    const turn = q.z1 - q.z0 > q.x1 - q.x0;
    this.frame(q, turn ? Math.PI / 2 : 0, (L, D) => {
      const X = L / 2 + eo,
        Z = D / 2 + eo,
        e = Z * g,
        V = 0.35,
        y0 = y - eo * k,
        R = y0 + Z * k,
        xr = X - e;
      for (const s of [1, -1]) {
        this.plane(
          [
            [-X * s, Z * s, 'e'],
            [X * s, Z * s],
            [xr * s, (Z - e) * s, 'v'],
            [xr * s, 0],
            [-xr * s, 0, 'v'],
            [-xr * s, (Z - e) * s],
          ],
          [0, Z * s],
          [0, -s],
          y0,
          k,
        );
        this.plane(
          [
            [X * s, Z * s, 'e'],
            [X * s, -Z * s],
            [(xr - V) * s, -(Z - e - V) * s],
            [(xr - V) * s, (Z - e - V) * s],
          ],
          [X * s, 0],
          [-s, 0],
          y0,
          k,
        );
        const h = y0 + (e + V) * k;
        this.end(
          (xr - V) * s,
          s,
          [
            [Z - e - V, h],
            [0, R],
            [-(Z - e - V), h],
          ],
          paint,
        );
      }
      if (this.lod) return;
      const T = this.s.th;
      this.ridge(-xr, xr, 0, R + T);
      this.mb.use(mixHex(this.s.roof, 0x3a4660, 0.18), M.PLAIN);
      for (const a of [-1, 1])
        for (const b of [-1, 1])
          K.beam(
            this.mb,
            [a * (X - 0.04), y0 + 0.04 * k + T, b * (Z - 0.04)],
            [a * xr, y0 + e * k + T, b * (Z - e)],
            0.2,
            0.18,
          );
      for (const s of [-1, 1])
        K.at(this.mb, (xr - V) * s, 0, 0, (s * Math.PI) / 2, () => {
          this.mb.use(0x8f6a4a, M.WOOD);
          const h = R - 0.75;
          if ((Z - e) * k > 1) {
            this.mb.box(-0.4, h - 0.35, 0, 0.4, h, 0.05, 'xXyYZ');
            this.mb.use(0xf0e6d2, M.PLAIN);
            for (let i = -2; i < 3; i++)
              this.mb.box(i * 0.15 - 0.04, h - 0.3, 0.072, i * 0.15 + 0.04, h - 0.05, 0.072, 'Z');
          }
        });
    });
  }
  /** Single slope rising towards side `high`, with the wall parts below it. */
  shed(p, y, k, o = {}) {
    this.q.push(() => this._shed(this.W(p), y, k, { ...o, high: this.S(o.high || 'b') }));
    const s = 'lr'.includes(o.high || 'b');
    return y + k * (s ? p.x1 - p.x0 : p.z1 - p.z0);
  }
  _shed(q, y, k, { high, eo = 0.45, vo = 0.35, ho = eo, paint = this.s.up, solar, glass, hex, mat } = {}) {
    const yw = { b: 0, f: Math.PI, l: Math.PI / 2, r: -Math.PI / 2 }[high],
      [ef, eb, vr, vl] = this.over(q, yw, [eo, ho], vo);
    this.frame(q, yw, (L, D) => {
      const a = -L / 2 - vl,
        b = L / 2 + vr,
        H = y + k * D,
        S = { hex, mat };
      this.plane(
        [
          [a, D / 2 + ef, 'e'],
          [b, D / 2 + ef, 'v'],
          [b, -D / 2 - eb, 'v'],
          [a, -D / 2 - eb, 'v'],
        ],
        [0, D / 2],
        [0, -1],
        y,
        k,
        S,
      );
      for (const s of [-1, 1])
        this.end(
          (s * L) / 2,
          s,
          [
            [D / 2, y],
            [-D / 2, H],
            [-D / 2, y],
          ],
          paint,
        );
      this.mb.use(paint.hex, paint.mat).box(-L / 2, y, -D / 2, L / 2, H, -D / 2, 'z');
      if (glass && !this.lod && H - y > 0.75)
        K.at(this.mb, 0, 0, -D / 2, Math.PI, () => {
          const h = Math.min(0.6, H - y - 0.3),
            n = Math.max(1, Math.floor(L / 1.9));
          for (let i = 0; i < n; i++)
            K.windowGeo(
              this.mb,
              (i - (n - 1) / 2) * 1.8,
              H - h - 0.18,
              0,
              1.5,
              h,
              { kind: 'fixed', hex: this.s.frame, sill: false },
              0,
            );
        });
      if (solar) this.solar([0, D / 2], [0, -1], y, k, L, D, solar);
    });
  }
  /** Lean-to over a one storey part p that touches a higher wall on side `high`. free: which ends (seen from the low side: left, right) stand free. */
  pent(p, y, k, high = 'b', { eo = 0.45, vo = 0.25, free = [1, 1], paint = this.s.low, hex, mat } = {}) {
    const s = 'lr'.includes(high),
      d = s ? p.x1 - p.x0 : p.z1 - p.z0,
      w = this.W(p);
    this.keep.push({
      x0: w.x0 - 0.25,
      x1: w.x1 + 0.25,
      z0: w.z0 - 0.25,
      z1: w.z1 + 0.25,
      y0: y - 0.35,
      y1: y + k * d + 0.36,
    });
    const f = this.m > 0 ? free : [free[1], free[0]];
    this.q.push(() => {
      this.frame(w, { b: 0, f: Math.PI, l: Math.PI / 2, r: -Math.PI / 2 }[this.S(high)], (L, D) => {
        const a = -L / 2 - vo * f[0],
          b = L / 2 + vo * f[1];
        this.plane(
          [
            [a, D / 2 + eo, 'e'],
            [b, D / 2 + eo, f[1] ? 'v' : ''],
            [b, -D / 2],
            [a, -D / 2, f[0] ? 'v' : ''],
          ],
          [0, D / 2],
          [0, -1],
          y,
          k,
          { hex, mat },
        );
        if (paint)
          for (const t of [0, 1])
            if (f[t])
              this.end(
                ((t ? 1 : -1) * L) / 2,
                t ? 1 : -1,
                [
                  [D / 2, y],
                  [-D / 2, y + k * D],
                  [-D / 2, y],
                ],
                paint,
              );
        if (!this.lod)
          this.mb
            .use(mixHex(this.s.roof, 0x3a4660, 0.12), M.PLAIN)
            .box(
              a - 0.03 * f[0],
              y + k * D + this.s.th - 0.05,
              -D / 2,
              b + 0.03 * f[1],
              y + k * D + this.s.th + 0.1,
              -D / 2 + 0.1,
              'xXYZ',
            );
      });
    });
  }
  /** Tiled skirt roof all round between a ground floor box O and the smaller upper box I; sides without a step stay open. h = rise at the wall. */
  skirt(O, I, y, h, { over = 0.5 } = {}) {
    const o = this.W(O),
      i = this.W(I);
    this.keep.push(
      ...[
        [o.x0, i.z1, o.x1, o.z1],
        [o.x0, o.z0, o.x1, i.z0],
        [o.x0, o.z0, i.x0, o.z1],
        [i.x1, o.z0, o.x1, o.z1],
      ]
        .filter((q) => q[2] - q[0] > 0.05 && q[3] - q[1] > 0.05)
        .map((q) => ({
          x0: q[0] - 0.4,
          z0: q[1] - 0.4,
          x1: q[2] + 0.4,
          z1: q[3] + 0.4,
          y0: y - 0.35,
          y1: y + h + 0.2,
        })),
    );
    this.q.push(() => {
      const G = [o.z1 - i.z1, o.x1 - i.x1, i.z0 - o.z0, i.x0 - o.x0].map((g) => (g > 0.05 ? g : 0)),
        used = G.filter((g) => g),
        R = [this.Z - o.z1, this.X - o.x1, o.z0 + this.Z, o.x0 + this.X].map((m) => Math.max(0.02, m - 0.06)),
        f = Math.min(over / (used.reduce((a, g) => a + g, 0) / used.length), ...G.map((g, i) => (g ? R[i] / g : 9))),
        E = { x0: o.x0 - G[3] * f, x1: o.x1 + G[1] * f, z0: o.z0 - G[2] * f, z1: o.z1 + G[0] * f },
        v = Math.min(0.28, ...R.filter((_, i) => !G[i])),
        P = (s) =>
          ({
            f: [
              [E.x0 - (G[3] ? 0 : v), E.z1, 'e'],
              [E.x1 + (G[1] ? 0 : v), E.z1, G[1] ? '' : 'v'],
              [G[1] ? i.x1 : E.x1 + v, i.z1],
              [G[3] ? i.x0 : E.x0 - v, i.z1, G[3] ? '' : 'v'],
            ],
            r: [
              [E.x1, E.z1 + (G[0] ? 0 : v), 'e'],
              [E.x1, E.z0 - (G[2] ? 0 : v), G[2] ? '' : 'v'],
              [i.x1, G[2] ? i.z0 : E.z0 - v],
              [i.x1, G[0] ? i.z1 : E.z1 + v, G[0] ? '' : 'v'],
            ],
            b: [
              [E.x1 + (G[1] ? 0 : v), E.z0, 'e'],
              [E.x0 - (G[3] ? 0 : v), E.z0, G[3] ? '' : 'v'],
              [G[3] ? i.x0 : E.x0 - v, i.z0],
              [G[1] ? i.x1 : E.x1 + v, i.z0, G[1] ? '' : 'v'],
            ],
            l: [
              [E.x0, E.z0 - (G[2] ? 0 : v), 'e'],
              [E.x0, E.z1 + (G[0] ? 0 : v), G[0] ? '' : 'v'],
              [i.x0, G[0] ? i.z1 : E.z1 + v],
              [i.x0, G[2] ? i.z0 : E.z0 - v, G[2] ? '' : 'v'],
            ],
          })[s];
      const at = { f: [0, o.z1], r: [o.x1, 0], b: [0, o.z0], l: [o.x0, 0] },
        up = { f: [0, -1], r: [-1, 0], b: [0, 1], l: [1, 0] };
      'frbl'.split('').forEach((s, n) => {
        if (G[n]) this.plane(P(s), at[s], up[s], y, h / G[n]);
      });
      // closing triangles where the skirt ends flush with the upper wall
      const tri = (n, m, side) => {
          if (!G[n] || G[m]) return;
          const z =
            n === 0
              ? [
                  [o.z1, y],
                  [i.z1, y + h],
                  [i.z1, y],
                ]
              : [
                  [o.z0, y],
                  [i.z0, y + h],
                  [i.z0, y],
                ];
          this.end(side > 0 ? o.x1 : o.x0, side, z, this.s.low);
        },
        tri2 = (n, m, dir) => {
          if (!G[n] || G[m]) return;
          const Z = dir > 0 ? o.z1 : o.z0,
            a = n === 1 ? [o.x1, i.x1] : [o.x0, i.x0],
            p = [
              [a[0], y, Z],
              [a[1], y + h, Z],
              [a[1], y, Z],
            ];
          if (a[0] > a[1] !== dir > 0) p.reverse();
          this.mb.use(this.s.low.hex, this.s.low.mat).tri(...p);
        };
      tri(0, 1, 1);
      tri(0, 3, -1);
      tri(2, 1, 1);
      tri(2, 3, -1);
      tri2(1, 0, 1);
      tri2(3, 0, 1);
      tri2(1, 2, -1);
      tri2(3, 2, -1);
      if (!this.lod) {
        this.mb.use(mixHex(this.s.roof, 0x3a4660, 0.18), M.PLAIN);
        const T = this.s.th;
        for (const [n, m, X, x, Zz, z] of [
          [0, 1, E.x1, i.x1, E.z1, i.z1],
          [0, 3, E.x0, i.x0, E.z1, i.z1],
          [2, 1, E.x1, i.x1, E.z0, i.z0],
          [2, 3, E.x0, i.x0, E.z0, i.z0],
        ])
          if (G[n] && G[m]) K.beam(this.mb, [X, y - h * f + T, Zz], [x, y + h + T, z], 0.17, 0.15);
      }
    });
  }
  /** Flat roof with a light edge. */
  flat(p, y, o = {}) {
    this.q.push(() =>
      K.parapet(this.mb, this.W(p), y, { kind: 'coping', h: 0.35, hex: this.s.up.hex, roof: 0xc3ccd2, ...o }, this.lod),
    );
    return y + 0.35;
  }

  // ---------------------------------------------------------------------------------------------- parts on walls
  /** Terrace on a one storey part: floor, parapet or railing along the sides named in `sides`. */
  deck(p, y, sides, { kind = 'wall', hex = this.s.low.hex, h = 1.1, doors, life = 0.6 } = {}) {
    const w = this.W(p),
      e = kind === 'wall' ? 0.05 : 0.09,
      r = this.sub('deck' + y + p.x0),
      set = new Set([...sides].map((s) => this.S(s)));
    this.keep.push({ x0: w.x0 - 0.1, x1: w.x1 + 0.1, z0: w.z0 - 0.1, z1: w.z1 + 0.1, y0: y - 0.3, y1: y + 1.3 });
    this.q.push(() => {
      const { mb, lod } = this;
      mb.use(0xcfd4d2, M.ROOF_FLAT).box(w.x0, y, w.z0, w.x1, y, w.z1, 'Y');
      if (lod > 1) return;
      const C = { l: [w.x0 + e, w.z0], f: [w.x0 + e, w.z1 - e], r: [w.x1 - e, w.z1 - e], b: [w.x1 - e, w.z0] },
        order = ['l', 'f', 'r'],
        ends = {
          l: [
            [w.x0 + e, w.z0],
            [w.x0 + e, w.z1 - e],
          ],
          f: [
            [w.x0 + e, w.z1 - e],
            [w.x1 - e, w.z1 - e],
          ],
          r: [
            [w.x1 - e, w.z1 - e],
            [w.x1 - e, w.z0],
          ],
        };
      let run = [];
      const runs = [run];
      for (const s of order) {
        if (set.has(s)) {
          if (!run.length) run.push(...ends[s]);
          else run.push(ends[s][1]);
        } else if (run.length) runs.push((run = []));
      }
      for (const p2 of runs)
        if (p2.length)
          K.railing(
            mb,
            p2,
            y + (kind === 'wall' ? 0 : 0.02),
            { kind, h, hex: kind === 'wall' || kind === 'panel' ? hex : undefined },
            lod,
          );
      if (lod) return;
      const L = w.x1 - w.x0;
      if (r.chance(life) && L > 1.8) K.laundry(mb, w.x0 + 0.35, w.x1 - 0.35, y + 1.85, lerp(w.z0, w.z1, 0.55), r);
      if (set.has('f') && r.chance(0.35) && L > 2)
        this.futon(lerp(w.x0, w.x1, 0.3), lerp(w.x0, w.x1, 0.3) + 1.1, y + h, w.z1 - e, r);
    });
  }
  /** Bedding hung over a railing. */
  futon(x0, x1, y, z, r) {
    const { mb } = this,
      c = r.pick([0xf6f3ea, 0xf2c9cf, 0xcfe0f2, 0xf2e2b8]),
      t = 0.15;
    mb.use(c, M.PLAIN)
      .box(x0, y + 0.01, z - t, x1, y + 0.07, z + t, 'Y')
      .box(x0, y - 0.75, z + t, x1, y + 0.07, z + t, 'Z')
      .box(x0, y - 0.75, z - t, x1, y + 0.07, z - t, 'z')
      .box(x0, y - 0.75, z + t - 0.05, x0, y + 0.07, z + t, 'x')
      .box(x1, y - 0.75, z + t - 0.05, x1, y + 0.07, z + t, 'X');
  }
  /** Depth of something standing out from wall F, moved so that its front, a coping 3 cm before it and the railing 7 cm behind it lie in no wall of another box. */
  clearOf(F, d) {
    const k = { f: 'z1', b: 'z0', r: 'x1', l: 'x0' }[F.side],
      s = F.side === 'f' || F.side === 'r' ? 1 : -1,
      p = k[0] === 'z' ? F.z0 : F.x0;
    for (const q of this.boxes) {
      const o = s * (this.W(q)[k] - p) - d;
      if (o > -0.08 && o < 0.052) return o > -0.015 ? d + o + 0.085 : d + o - 0.055;
    }
    return d;
  }
  /** Depth of a sign on wall F whose face lies in no front of a balcony. */
  signDepth(F, d) {
    const at = (G) => (G.side === 'f' || G.side === 'b' ? G.z0 : G.x0),
      s = F.side === 'f' || F.side === 'r' ? 1 : -1,
      bad = (e) =>
        this.fronts.some(([G, h]) => {
          const o = G.side === F.side ? s * (at(G) - at(F)) + this.clearOf(G, h) - e : 9;
          return (o > -0.022 && o < 0.044) /* box and sign on it */ || Math.abs(o + 0.03) < 0.022;
        });
    return [d, d + 0.06, d - 0.05, d + 0.12].find((e) => !bad(e)) ?? d;
  }
  /** Balcony hanging on a wall between plan coordinates a and b, with window doors, laundry, bedding, sometimes a plastic roof. */
  balcony(q, side, a, b, n = 1, { depth = 1.1, kind, hex, th = 0.16 } = {}) {
    const F = this.wall(q, side),
      v = [this.along(F, a), this.along(F, b)].sort((s, t) => s - t),
      [u0, u1] = v,
      y = eave(n) + 0.02,
      r = this.sub('balcony' + side + n),
      rail =
        kind ??
        r.pick(
          this.era === 'reiwa'
            ? ['wall', 'glass', 'slats', 'panel']
            : this.era === 'old'
              ? ['wood', 'bars']
              : ['wall', 'wall', 'bars', 'slats', 'panel'],
        ),
      col = hex ?? (r.chance(0.5) ? this.s.low.hex : mixHex(this.s.up.hex, 0xffffff, 0.3)),
      roof = r.chance(this.old ? 0.45 : 0.22),
      L = u1 - u0,
      two = L > 4.2,
      ac = r.chance(0.45) && L > 2.2,
      dw = Math.min(L - 0.5, two ? 1.7 : 2.4, ac ? L - 1.2 : 9);
    if (L < 1.6) return;
    for (const c of two ? [0.26, 0.74] : ac ? [(0.22 + dw / 2) / L] : [0.5])
      this.window(
        F,
        u0 + L * c,
        y + 0.03,
        dw,
        2.0,
        {
          sill: false,
          balcony: true,
          span: two
            ? c < 0.5
              ? [u0 + 0.2, u0 + L / 2 - 0.42]
              : [u0 + L / 2 + 0.42, u1 - 0.2]
            : [u0 + 0.2, ac ? u1 - 0.95 : u1 - 0.2],
        },
        true,
      );
    this.keep.push(this.room(F, u0 - 0.1, u1 + 0.1, y - 0.3, y + 2.15, depth + 0.1));
    this.fronts.push([F, depth]);
    this.q.push(() => {
      depth = this.clearOf(F, depth);
      this.on(F, () => {
        const { mb, lod } = this;
        K.balcony(
          mb,
          u0,
          u1,
          0,
          y,
          { depth, rail, hex: /wall|panel/.test(rail) ? col : undefined, slab: 0xdfe3e4, th, far: true },
          lod,
        );
        if (lod) return;
        if (r.chance(0.6)) K.laundry(mb, u0 + 0.2, Math.min(u1 - 0.2, u0 + 3), y + 1.95, depth - 0.35, r);
        if (r.chance(0.3) && L > 2) this.futon(u1 - 1.5, u1 - 0.4, y + 1.1, depth - 0.07, r);
        if (ac) K.acUnit(mb, two ? L * 0.5 + u0 : u1 - 0.55, y, 0.05, { foot: true, w: 0.7 });
        if (roof) {
          mb.use(0xb7d2e6, M.GLASS);
          const A = [u0 - 0.05, y + 2.45, 0.02],
            B = [u1 + 0.05, y + 2.45, 0.02],
            C = [u1 + 0.05, y + 2.2, depth + 0.1],
            D = [u0 - 0.05, y + 2.2, depth + 0.1];
          mb.quad(D, C, B, A);
          mb.quad(A, B, C, D);
          mb.use(this.s.trim, M.PLAIN);
          K.beam(mb, [D[0], D[1] - 0.03, D[2] - 0.05], [C[0], C[1] - 0.03, C[2] - 0.05], 0.05, 0.06);
          for (const x of [u0 + 0.06, u1 - 0.06]) mb.cbox(x, y + 1.1, depth - 0.07, 0.05, 1.06, 0.05, 'xXzZ');
        }
      });
    });
  }
  /** Front door with steps, canopy and lamp. kind of canopy: 'slab' | 'pent' | 'gable' | 'glass' | 'none'. Adds the path to the street. */
  entry(q, side, x, { kind, d = 1.1, path = true, door, w, over = false, fit = 9 } = {}) {
    const F = this.wall(q, side),
      u = this.along(F, x),
      r = this.sub('entry' + side + Math.round(x * 4)),
      era = this.era,
      dk =
        door ??
        (era === 'old'
          ? 'lattice'
          : era === 'showa'
            ? r.pick(['lattice', 'panel', 'panel', 'glass'])
            : era === 'reiwa'
              ? r.pick(['flat', 'panel', 'panel'])
              : 'panel'),
      W = Math.min(fit, w ?? (dk === 'lattice' ? 1.65 : 0.95)),
      can =
        kind ??
        r.pick(
          {
            old: ['pent', 'gable'],
            showa: ['pent', 'slab', 'slab', 'gable'],
            heisei: ['gable', 'slab', 'glass', 'gable'],
            reiwa: ['slab', 'glass', 'slab'],
            west: ['gable', 'pent', 'slab'],
          }[era],
        ),
      side2 = W < 1.2 && !over && r.chance(0.5),
      hw = Math.min(W / 2 + 0.42, fit / 2 - 0.02),
      hex = this.s.door;
    const room = side === 'f' ? this.Z - F.z0 : 9;
    d = Math.max(
      0.63,
      Math.min(
        d,
        room - 0.75,
        side === 'f' && this.F < -0.3 ? room - (Math.ceil(-this.F / 0.175) - 1) * 0.2 - 0.45 : 9,
      ),
    ); // on a raised lot the steps from the street end before the porch
    const st = room - d > 0.8 ? 0.34 : 0;
    this.keep.push(
      this.room(F, u - hw - 0.03, u + hw + 0.03, 0, 1, d + st + 0.1),
      this.room(F, u - hw - 0.15, u + hw + (side2 ? 0.35 : 0.15), 0, can === 'gable' ? 3.75 : 3.15, d),
    );
    const g = this.room(F, u - hw, u + hw, 0, 1, d + st + 0.06);
    this.solid.push(g);
    if (path && side === 'f') {
      const X = x * this.m,
        z = F.z0 + d + st + 0.02;
      if (this.Z - z > 0.15) this.path = { x0: X - 0.62, x1: X + 0.62, z0: z, z1: this.Z };
    }
    this.q.push(() =>
      this.on(F, () => {
        const { mb, lod } = this;
        if (lod > 1) return;
        const l0 = side === 'f' ? Math.max(u - hw, -this.X + 0.38 - F.x0) : u - hw,
          l1 = side === 'f' ? Math.min(u + hw, this.X - 0.38 - F.x0) : u + hw;
        /* the steps end before the garden wall */ const tile = r.pick([
          [0xd8cdbb, M.TILE_SMALL],
          [0xcfd4d6, M.CONCRETE],
          [0xcdbba6, M.TILE_SMALL],
          [0xc9ced0, M.STONE],
        ]);
        mb.use(...tile);
        if (lod)
          mb.box(
            l0,
            0,
            0,
            l1,
            0.36,
            Math.min(d + 0.2, room - 0.35),
            'xXYZ',
          ); /* behind the garden fence, not in its plane */
        else {
          const m = st ? 0.155 : 0;
          mb.box(l0, m, 0, l1, 0.36, d, 'xXYZ');
          if (st) mb.box(l0, 0, 0, l1, m, d + st, 'xXZ').box(l0, m, d, l1, m, d + st, 'Y');
        }
        K.door(
          mb,
          u,
          0.36,
          0,
          W,
          2.08,
          { kind: dk, hex, frame: era === 'old' ? undefined : this.s.frame, lamp: !side2 && !over },
          lod,
        );
        if (over && !lod) K.lampWall(mb, u, 2.55, 0, 'box');
        if (!lod && side2) {
          K.pane(mb, u + W / 2 + 0.16, 0.5, u + W / 2 + 0.36, 2.36, 0.05);
          K.lampWall(mb, u - W / 2 - 0.27, 2.1, 0, 'box');
        }
        if (!lod) mb.use(0x55657e, M.PLAIN).box(u - W / 2 - 0.34, 1.5, 0, u - W / 2 - 0.2, 1.7, 0.05, 'xXyYZ');
        const y = 2.75,
          D = d - 0.05;
        if (can === 'slab') {
          mb.use(this.s.trim, M.PLASTER).box(u - hw, y, 0, u + hw, y + 0.15, D, 'xXyYZ');
          if (!lod && r.chance(0.35))
            mb.use(this.s.low.hex, this.s.low.mat).box(
              u - hw + 0.03,
              0.36,
              D - 0.4,
              u - hw + 0.15,
              y,
              D - 0.04,
              'xXzZ',
            );
        } else if (can === 'glass') K.awning(mb, u - hw, u + hw, y + 0.05, 0, { kind: 'glass', depth: D }, lod);
        else if (can === 'pent') {
          const p = { x0: u - hw - 0.05, x1: u + hw + 0.05, z0: 0, z1: D - 0.1 };
          K.at(mb, (p.x0 + p.x1) / 2, 0, D / 2 - 0.05, 0, () => {
            const l = (p.x1 - p.x0) / 2,
              e = D / 2 - 0.05;
            this.plane(
              [
                [-l, e + 0.12, 'e'],
                [l, e + 0.12, 'v'],
                [l, -e],
                [-l, -e, 'v'],
              ],
              [0, e],
              [0, -1],
              y,
              0.42,
              { gutter: false },
            );
          });
          if (!lod) {
            mb.use(0x8f6a4a, M.WOOD);
            for (const s of [u - hw + 0.05, u + hw - 0.05])
              K.beam(mb, [s, y - 0.5, 0.02], [s, y - 0.02, D - 0.3], 0.07, 0.07);
          }
        } else if (can === 'gable') {
          this._gable({ x0: u - hw, x1: u + hw, z0: 0.03, z1: D - 0.1 }, y, 0.5, {
            axis: 'z',
            eo: 0.1,
            vo: 0.02,
            vent: false,
            gutter: false,
            canopy: true,
            paint: { hex: mixHex(this.s.trim, 0xf4f1ea, 0.5), mat: M.PLASTER },
          });
          if (!lod) {
            const wood = era === 'old' || r.chance(0.5);
            mb.use(wood ? 0xa87f58 : 0xf4f1ea, wood ? M.WOOD : M.PLAIN);
            for (const s of [-1, 1]) mb.cbox(u + s * (hw - 0.09), 0.36, D - 0.2, 0.12, y - 0.36, 0.12, 'xXzZ');
          }
        }
        if (!lod && r.chance(0.6)) K.planterPot(mb, u + hw - 0.2, 0.36, d - 0.25, 0.15, r);
      }),
    );
  }
  /** Window at u on a wall frame, sill height y. Returns false when the place is taken. force: skip the test. */
  window(F, u, y, w, h, o = {}, force = false) {
    const r = this.sub('win' + F.side + Math.round(F.x0 * 8 + F.z0 * 3) + '|' + Math.round(u * 8 + y * 64)),
      shut = this.s.shut && !o.kind && h > 1 && w > 1.1,
      sw = clamp(w * 0.27, 0.36, 0.5),
      left = r.chance(0.5),
      R = (a, b) => this.room(F, a, b, y - 0.14, y + h + 0.1);
    if (!force && (u - w / 2 < 0.12 || u + w / 2 > F.L - 0.12 || this.hit(R(u - w / 2 - 0.1, u + w / 2 + 0.1))))
      return false;
    const box =
      shut &&
      [left ? -1 : 1, left ? 1 : -1].find((s) => {
        const a = u + s * (w / 2 + 0.05),
          e = u + s * (w / 2 + 0.1 + sw),
          k = R(Math.min(a, e), Math.max(a, e));
        return Math.min(a, e) > (o.span?.[0] ?? 0.05) && Math.max(a, e) < (o.span?.[1] ?? F.L - 0.05) && !this.hit(k);
      });
    this.keep.push(
      box
        ? R(u - w / 2 - (box < 0 ? sw + 0.1 : 0.05), u + w / 2 + (box > 0 ? sw + 0.1 : 0.05))
        : R(u - w / 2 - 0.09, u + w / 2 + 0.09),
    );
    const tight = y < 1.9 && this.tight(F),
      up = y > 2.6,
      wood = this.era === 'old',
      opt = {
        kind: o.kind ?? (wood && w > 0.9 ? 'grid' : w > 1.1 ? 'sliding' : r.pick(['fixed', 'casement', 'sash'])),
        nx: w < 1.1 && !o.kind ? 1 : wood && w > 0.9 ? Math.max(2, Math.round(w / 0.8)) : w > 2.2 ? 4 : undefined,
        ny: wood && w > 0.9 ? (h > 1.5 ? 3 : 2) : undefined,
        hex: this.s.frame,
        sill: h > 1.8 ? false : undefined,
        ...o,
      };
    if ((h > 1.9 && !up) || tight) opt.sill = false;
    if (!o.balcony && !o.kind && !tight) {
      if (up && h > 1 && h < 1.5 && w > 1 && this.s.rails) {
        opt.grille = this.s.frame;
        opt.grilleH = 0.42;
      } else if (!up && h < 1 && this.s.grilles) opt.grille = 0xb9c4cc;
      if (this.s.hood && w > 0.6) {
        opt.hood = 'flat';
        opt.hoodHex = wood ? 0x8f6a4a : this.s.trim;
      } else if (this.era === 'west' && h > 0.8 && h < 1.6) {
        opt.trim = 0xf8f6f0;
        if (r.chance(0.35) && w < 1.7 && !this.hit(R(u - w / 2 - 0.8, u + w / 2 + 0.8))) opt.shutters = this.s.accent;
        else if (r.chance(0.35) && !this.hit(this.room(F, u - w / 2, u + w / 2, y - 0.6, y - 0.16))) {
          opt.flowers = true;
          this.keep.push(this.room(F, u - w / 2, u + w / 2, y - 0.6, y));
        }
      }
    }
    if (opt.shutters !== undefined) this.keep.push(R(u - w / 2 - 0.75, u + w / 2 + 0.75));
    else if (opt.trim !== undefined) this.keep.push(R(u - w / 2 - 0.24, u + w / 2 + 0.24));
    const blind = !up && !o.kind && w > 1.2 && r.chance(this.era === 'reiwa' ? 0.03 : 0.13);
    this.late.push(() =>
      this.on(F, () => {
        const { mb, lod } = this;
        if (lod && w * h < (F.side === 'f' ? 0.45 : 0.8)) return;
        K.windowGeo(mb, u, y, 0, w, h, opt, lod);
        if (lod) return;
        if (box)
          K.shutterBox(mb, box < 0 ? u - w / 2 - 0.05 - sw : u + w / 2 + 0.05, y + 0.02, 0, sw, h - 0.02, {
            hex: wood ? 0xb98a5e : mixHex(this.s.frame, 0xe9ecec, 0.55),
          });
        if (blind)
          mb.use(0xdcc48e, M.WOOD).box(u - w / 2 + 0.02, y + h * 0.3, 0.11, u + w * 0.12, y + h + 0.03, 0.14, 'xXyYZ');
      }),
    );
    return true;
  }
  /** Bay window on a wall at plan coordinate x. */
  bay(q, side, x, { w = 1.9, h = 1.65, kind } = {}) {
    const F = this.wall(q, side),
      u = this.along(F, x),
      r = this.sub('bay' + side),
      k = kind ?? r.pick(['box', 'canted']),
      y = FL + 0.45,
      R = this.room(F, u - w / 2 - 0.15, u + w / 2 + 0.15, y - 0.2, y + h + 0.65, 0.6);
    const P = this.park && this.W(this.park);
    if (
      u - w / 2 < 0.2 ||
      u + w / 2 > F.L - 0.2 ||
      this.hit(R) ||
      (P && R.x0 < P.x1 && R.x1 > P.x0 && R.z1 > P.z0 - 0.1)
    )
      return;
    this.keep.push(R);
    this.solid.push(R);
    this.q.push(() =>
      this.on(F, () =>
        K.bayWindow(
          this.mb,
          u,
          y,
          0,
          w,
          h,
          {
            kind: k,
            d: k === 'box' ? 0.4 : 0.55,
            wall: mixHex(this.s.up.hex, 0xf8f6f0, 0.4),
            hex: this.s.frame,
            roof: this.s.roof,
            sill: 0.35,
            ny: this.era === 'west' ? 2 : 1,
          },
          this.lod,
        ),
      ),
    );
  }
  /** Car door of a built-in garage; y = height of the garage floor. */
  garage(q, x0, x1, y, { kind = 'garage', h = 2.2 } = {}) {
    const F = this.wall(q, 'f'),
      a = this.along(F, x0),
      b = this.along(F, x1),
      u0 = Math.min(a, b) + 0.03,
      u1 = Math.max(a, b) - 0.03,
      r = this.sub('garage'),
      open = r.chance(0.25),
      hex = r.pick([0xd9dee2, 0xc3ccd2, 0xb98a5e, 0xcfc4b4, 0x9fb0be]);
    this.keep.push(this.room(F, u0 - 0.1, u1 + 0.1, y, y + h + 0.35, 0.4));
    this.q.push(() =>
      this.on(F, () => {
        const { mb, lod } = this;
        if (lod > 1) return;
        if (kind === 'garage' && !open)
          K.door(mb, (u0 + u1) / 2, y, 0, u1 - u0, h, { kind: 'garage', hex, frame: this.s.trim }, lod);
        else K.rollerDoor(mb, u0, u1, y, 0, h + 0.2, { hex, open: open ? 0.75 : 0 }, lod);
      }),
    );
  }

  // ---------------------------------------------------------------------------------------------- site
  /** Splits the lot into parking and house. modes: 'corner' car in the front corner, 'side' car beside the house, 'across' car along the street, 'none'. Returns { mode, E: envelope of the house, nx, nz: corner of the notch for the car, px, z }. */
  site({
    modes = ['corner', 'side', 'across', 'none'],
    maxW = 10,
    maxD = 9.5,
    minW = 5.2,
    front = [1.2, 2.2],
    gap,
  } = {}) {
    const { w, d, X, Z } = this,
      r = this.r,
      H = -this.F,
      need =
        H > 0.3
          ? clamp(
              (Math.ceil(H / 0.175) - 1) * (H > 1 ? 0.2 : 0.22) + (H > 1 ? 1.05 : 0.3),
              1.2,
              H > 1 ? Math.min(6.2, d * 0.48) : Math.min(4, d * 0.32),
            )
          : 0,
      /* steps and porch before the door */ g = gap ?? (w < 7.4 ? 0.55 : r.f(0.65, 0.95)),
      gb = r.f(0.7, 1.1),
      sb = Math.max(need, Math.min(r.f(...front), d * 0.2));
    let L = modes.filter((m) =>
      m === 'corner'
        ? d >= 10 && w >= 6.7
        : m === 'side'
          ? w >= minW + 3.7
          : m === 'across'
            ? w >= 8 && d >= 9.8
            : true,
    );
    if (!L.length) L = ['none'];
    const mode = r.pick(L),
      dbl = mode !== 'across' && w > 14.5 && r.chance(0.5),
      pw = dbl ? 5.1 : Math.min(2.75, w * 0.4),
      E = { x0: -X + g, x1: X - g, z0: -Z + gb, z1: Z - sb },
      S = { mode, E, px0: -X + 0.3, px1: -X + 0.3 + pw, pz: Z - 5.3, n: dbl ? 2 : 1 };
    if (mode === 'side') E.x0 = S.px1 + 0.35;
    else if (mode === 'across') {
      S.px1 = S.px0 + 5;
      S.pz = Z - 2.45;
      E.z1 = Z - Math.max(2.85, H > 1 ? need : 0);
    }
    S.nx = mode === 'corner' ? S.px1 + 0.35 : E.x0;
    S.nz = mode === 'corner' ? Z - 5.65 : E.z1;
    const mw = maxW * r.f(0.9, 1),
      md = maxD * r.f(0.9, 1);
    if (E.x1 - E.x0 > mw) {
      const o = E.x1 - E.x0 - mw;
      if (mode === 'none' && r.chance(0.5)) {
        E.x0 += o / 2;
        E.x1 -= o / 2;
        S.nx = E.x0;
      } else E.x1 -= o;
    }
    if (E.z1 - E.z0 > md) {
      const o = E.z1 - E.z0 - md;
      if (mode === 'none' || mode === 'side') {
        const k = r.f(0.25, 0.85);
        E.z1 -= o * k;
        E.z0 += o * (1 - k);
        S.nz = E.z1;
      } else E.z0 += Math.min(o, Math.max(0, S.nz - 3.6 - E.z0));
    }
    if (mode !== 'none') this.park = { x0: S.px0, x1: S.px1, z0: S.pz, z1: Z, across: mode === 'across', n: S.n };
    this.siteS = S;
    return S;
  }
  /** Rectangular upper block plus one storey parts, for all types with a simple body: { up, low: [{ q, high }], door: [box name, side, x] }. */
  body(S, { ext = 0.6, p = [0.95, 1.8] } = {}) {
    const { E, nx, nz, mode } = S,
      r = this.r,
      k = r.next(),
      t = r.f(...p),
      e = r.f(1.9, 2.9);
    if (mode === 'corner') {
      const A = nz - E.z0;
      if (A >= 5 || E.x1 - nx < 3) {
        const f = Math.min(E.z1 - nz, e);
        return {
          up: { ...E, z1: nz },
          low: f > 0.9 && E.x1 - nx > 2 ? [{ x0: nx, x1: E.x1, z0: nz, z1: nz + f, high: 'b' }] : [],
          dx: Math.min(nx + 1.15, E.x1 - 1),
        };
      }
      return {
        up: { x0: nx, x1: E.x1, z0: E.z0, z1: E.z1 },
        low: nx - E.x0 > 1 && A > 1.2 ? [{ x0: E.x0, x1: nx, z0: E.z0, z1: nz, high: 'r' }] : [],
        dx: nx + 1.15,
      };
    }
    const dx =
      mode === 'across'
        ? clamp(S.px1 + 1.1, E.x0 + 1, E.x1 - 0.95)
        : k < 0.5
          ? E.x0 + 1.2
          : clamp(lerp(E.x0, E.x1, r.f(0.35, 0.8)), E.x0 + 1.2, E.x1 - 1.1);
    if (r.next() > ext || E.z1 - E.z0 - t < 4.6) return { up: { ...E }, low: [], dx };
    return { up: { ...E, z1: E.z1 - t }, low: [{ x0: E.x0, x1: E.x1, z0: E.z1 - t, z1: E.z1, high: 'b' }], dx };
  }
  /** Builds the boxes of body() with n storeys, the door on the part that reaches the street and perhaps a balcony. low: roof of the one storey parts, 'pent' | 'deck'; balc = chance of a balcony where the front goes up straight. */
  stack(B, n, { low = 'pent', k = 0.4, o, kind, rail, balc = 0.6, door } = {}) {
    const r = this.r,
      A = this.box(B.up.x0, B.up.z0, B.up.x1, B.up.z1, 0, eave(n), o),
      L = B.low.map((q) => {
        const lowBox = this.box(q.x0, q.z0, q.x1, q.z1, 0, eave(1), { ...o, far: 0, up: this.s.low });
        if (low === 'pent')
          this.pent(lowBox, eave(1), Math.min(k, 1.15 / (q.high === 'b' ? q.z1 - q.z0 : q.x1 - q.x0)), q.high);
        else this.deckOn(lowBox, A, q.high, rail);
        return { ...lowBox, high: q.high };
      });
    const f = L.find((q) => q.high === 'b') || A,
      x = clamp(B.dx, f.x0 + 0.95, f.x1 - 0.95),
      has = r.chance(balc),
      all = r.chance(0.5),
      dep = r.f(0.9, 1.3);
    let can = f === A ? kind : (kind ?? r.pick(['none', 'slab', 'none']));
    if (f === A && has && n > 1) {
      const a = x + 1.25,
        b = A.x1 - 0.15,
        a2 = A.x0 + 0.15,
        b2 = x - 1.25;
      if (all || (b - a < 2.1 && b2 - a2 < 2.1)) {
        can = 'none';
        this.balcony(A, 'f', A.x0 + 0.12, A.x1 - 0.12, 1, { depth: Math.max(dep, 1), kind: rail });
      } else if (b - a >= 2.1) this.balcony(A, 'f', a, b, 1, { depth: dep, kind: rail });
      else this.balcony(A, 'f', a2, b2, 1, { depth: dep, kind: rail });
    }
    this.entry(f, 'f', x, { kind: can, door });
    return { A, L, front: f, dx: x };
  }
  /** Roof terrace on a low part next to the higher box A, with doors in the wall behind it. */
  deckOn(q, A, high, rail) {
    const F = this.wall(A, { b: 'f', r: 'l', l: 'r' }[high]),
      c = high === 'b' ? (q.x0 + q.x1) / 2 : (q.z0 + q.z1) / 2,
      l = high === 'b' ? q.x1 - q.x0 : q.z1 - q.z0;
    this.deck(q, eave(1), high === 'b' ? 'lfr' : high === 'r' ? 'lf' : 'fr', {
      kind: rail ?? this.r.pick(['wall', 'wall', 'slats', 'bars', 'glass']),
    });
    this.window(
      F,
      this.along(F, c),
      eave(1) + 0.1,
      Math.min(l - 0.7, 1.75),
      1.98,
      { sill: false, balcony: true },
      true,
    );
  }

  // ---------------------------------------------------------------------------------------------- drawing
  draw() {
    const { mb, lod } = this;
    this.boxes = this.boxes.filter((q) => !q.o.ghost);
    K.massing(this.boxes);
    if (lod < 2) this.lot();
    this.walls();
    for (const f of this.q) f();
    if (lod > 1) return;
    for (const s of this.segs) this.autoWindows(s);
    for (const f of this.late) f();
    for (const [F, y] of this.belts) this.belt(F, y);
    if (!lod) this.utilities();
    this.garden();
  }
  far() {
    const L = this.boxes
      .map((q) => ({
        v: (q.x1 - q.x0) * (q.z1 - q.z0) * (q.y1 - q.y0),
        a: [
          (q.x0 + q.x1) / 2,
          (q.z0 + q.z1) / 2,
          q.x1 - q.x0,
          q.z1 - q.z0,
          Math.max(0, q.y0 > 1 ? q.y0 : 0),
          q.y1 + (q.o.far || 0),
        ],
      }))
      .sort((a, b) => b.v - a.v)
      .slice(0, 3)
      .map((q) => q.a.map((v) => +v.toFixed(3)));
    return { color: this.s.up.hex, roof: this.s.roof, fac: FAR.HOUSE, boxes: L };
  }
  /** Trim board along a wall at height y, interrupted where windows and other parts sit. */
  belt(F, y) {
    const c = (F.x1 - F.x0) / F.L,
      s = (F.z1 - F.z0) / F.L,
      R = this.room(F, 0, F.L, y - 0.1, y + 0.1, 0.1),
      cut = this.keep
        .filter((o) => o.x0 < R.x1 && o.x1 > R.x0 && o.z0 < R.z1 && o.z1 > R.z0 && o.y0 < R.y1 && o.y1 > R.y0)
        .map((o) => [o.x0, o.x1].flatMap((x) => [o.z0, o.z1].map((z) => (x - F.x0) * c + (z - F.z0) * s)))
        .map((u) => [Math.min(...u), Math.max(...u)])
        .sort((a, b) => a[0] - b[0]);
    let a = 0;
    cut.push([F.L, F.L]);
    this.on(F, () => {
      this.mb.use(this.s.trim, M.PLAIN);
      for (const [p, q] of cut) {
        if (p - a > 0.8) this.mb.box(a, y - 0.08, 0, Math.min(p, F.L), y + 0.08, 0.035, 'xXyYZ');
        a = Math.max(a, q);
      }
    });
  }
  strip(F, y0, y1, p) {
    if (y1 - y0 < 0.02) return;
    const { mb } = this,
      a = F.x0 + F.z0,
      uv = p.swap
        ? [
            [y0, a],
            [y0, a + F.L],
            [y1, a + F.L],
            [y1, a],
          ]
        : [
            [a, y0],
            [a + F.L, y0],
            [a + F.L, y1],
            [a, y1],
          ];
    mb.use(p.hex, p.mat).quad([F.x0, y0, F.z0], [F.x1, y0, F.z1], [F.x1, y1, F.z1], [F.x0, y1, F.z0], uv);
  }
  walls() {
    const { mb, lod, s } = this,
      base = { hex: 0xc6cbcc, mat: M.CONCRETE };
    this.boxes.forEach((q, bi) => {
      const o = q.o,
        up = o.up ?? s.up,
        low = o.low ?? s.low,
        at = clamp(o.at ?? s.at, FL, q.y1);
      q.walls.forEach((F, si) => {
        F.L = Math.hypot(F.x1 - F.x0, F.z1 - F.z0);
        const role =
            o.win === null
              ? null
              : o.win && F.side in o.win
                ? o.win[F.side]
                : F.side === 'f'
                  ? 'f'
                  : F.side === 'b'
                    ? 'b'
                    : 's',
          foot = q.y0 < 0.1 && F.y0 < 0.1;
        if (o.shop && F.side === 'f') {
          if (lod > 1) {
            this.strip(F, -this.b.drop, 0, base);
            mb.facade(F.x0, F.z0, F.x1, F.z1, 0, F.y1, M.SHOPFRONT, 4, F.y1, up.hex);
          } else
            for (const [a, e] of o.shop)
              this.strip({ ...F, x0: F.x0 + a, x1: F.x0 + e, L: e - a }, 0, F.y1, o.shopPaint ?? low);
          return;
        }
        if (lod > 1) {
          const y = foot ? FL : F.y0;
          if (foot) this.strip(F, -this.b.drop, FL, base);
          const pat = role === null || F.L < 1.6 ? M.PLASTER : role === 's' ? M.WIN_SMALL : M.WIN_DOUBLE,
            m = eave(1),
            cut = foot && low.hex !== up.hex && at > m - 0.1 ? Math.min(m, F.y1) : y;
          for (const [a, e, c] of [
            [y, cut, low],
            [cut, F.y1, up],
          ])
            if (e - a > 0.1) mb.facade(F.x0, F.z0, F.x1, F.z1, a, e, pat, 2.7, ST, c.hex);
          return;
        }
        const y0 = foot && !o.bare ? FL - 0.02 : F.y0;
        if (foot && !o.bare) this.strip(F, F.y0, Math.min(y0, F.y1), base);
        const split = low === up || low.hex === up.hex ? y0 : clamp(at, y0, F.y1);
        this.strip(F, y0, split, low);
        this.strip(F, split, F.y1, up);
        if (!lod && s.belt && at > F.y0 + 0.3 && at < F.y1 - 0.3 && F.L > 0.5) this.belts.push([F, at]);
        if (role) this.segs.push({ F, role, id: bi * 16 + si });
      });
    });
  }
  autoWindows({ F, role, id }) {
    for (let n = 0; n < 3; n++) {
      const fy = eave(n);
      if (fy < F.y0 - 0.4 || fy + 2.1 > F.y1 + 0.05 || F.L < 1.1) continue;
      const r = this.sub(`auto${id}|${n}`),
        k = Math.max(1, Math.round(F.L / r.f(role === 's' ? 2.9 : 2.2, role === 's' ? 4.3 : 3.1))),
        s = F.L / k,
        [ids, wt] = ROLES[role + (n ? 2 : 1)],
        west = this.era === 'west',
        reg = role === 'f' && r.chance(0.35) ? r.weighted(ids, wt) : undefined;
      for (let i = 0; i < k; i++) {
        let t = reg ?? r.weighted(ids, wt);
        const c = s * (i + 0.5) + r.f(-0.15, 0.15),
          ww = r.pick(role === 'f' ? [1.65, 1.65, 2.5, 1.2] : [1.65, 1.2, 0.9]);
        if (!t) continue;
        if (west && (t === 'pair' || t === 'slits')) t = 'arches';
        else if (west && t === 'tall') t = 'arch';
        else if (t === 'squares' && r.chance(0.2)) t = 'round';
        const fit = (T) =>
          WIN[T].every(([dx, w, h]) => {
            const W = w || clamp(Math.min(s - 0.35, ww), 0.6, 2.5);
            return (
              !this.hit(this.room(F, c + dx - W / 2 - 0.12, c + dx + W / 2 + 0.12, fy + 2 - h - 0.15, fy + 2.1)) &&
              c + dx - W / 2 > 0.15 &&
              c + dx + W / 2 < F.L - 0.15
            );
          });
        if (!fit(t)) t = ['waist', 'small', 'slit'].find((q) => q !== t && fit(q));
        if (!t) continue;
        for (const [dx, w, h] of WIN[t])
          this.window(
            F,
            c + dx,
            fy + 2 - h + (t === 'terrace' ? 0.02 : 0),
            w || clamp(Math.min(s - 0.35, ww), 0.6, 2.5),
            h,
            /arch|round/.test(t) ? { kind: t === 'round' ? 'round' : 'arch', trim: 0xf8f6f0 } : {},
          );
      }
    }
  }
  /** Air conditioners, water heater, meters, rain pipes: only what finds a free place. */
  utilities() {
    const r = this.sub('util'),
      { mb } = this,
      P = this.park && this.W(this.park),
      S = r.shuffle(this.segs.map((s) => s.F).filter((F) => F.L > 1.4)),
      low = S.filter((F) => F.y0 < 0.1),
      side = low.filter((F) => F.side !== 'f'),
      put = (L, u0, u1, y0, y1, d, fn, n = 1) => {
        for (const F of L) {
          for (const c of [r.f(0.5, 0.95), r.f(0.1, 0.5)]) {
            const m = (u1 - u0) / 2,
              u = clamp(F.L * c, m + 0.1, F.L - m - 0.1);
            if (F.L < 2 * m + 0.2 || F.y1 < y1) continue;
            const k = this.room(F, u + u0, u + u1, y0, y1, d);
            if (this.hit(k) || (y0 < 1.6 && P && k.x0 < P.x1 && k.x1 > P.x0 && k.z0 < P.z1 && k.z1 > P.z0)) continue;
            if (y0 < 1.6 && (Math.max(-k.x0, k.x1) > this.X - 0.36 || Math.max(-k.z0, k.z1) > this.Z - 0.36)) continue;
            this.keep.push(k);
            if (y0 < 0.5) this.solid.push(k);
            this.on(F, () => fn(u, F));
            if (--n < 1) return true;
          }
        }
        return false;
      };
    const ac = r.i(1, 3);
    for (let i = 0; i < ac; i++) {
      const H = r.chance(0.6) ? 2.35 : 5.1;
      put(i ? side : low.slice(), -0.5, 0.62, 0, H, 0.45, (u) => {
        K.acUnit(mb, u, 0, 0.04, { foot: true });
        mb.use(0xe3e4de, M.PLAIN).box(u + 0.47, 0.35, 0, u + 0.55, H - 0.1, 0.07, 'xXyYZ');
      }) || put(S, -0.5, 0.5, eave(1) + 0.15, eave(1) + 0.85, 0.5, (u) => K.acUnit(mb, u, eave(1) + 0.2, 0));
    }
    if (r.chance(0.3))
      put(side, -0.55, 0.55, 0, 1.95, 0.75, (u) => {
        mb.use(0xdfe3e2, M.PLAIN).box(u - 0.5, 0.08, 0.06, u + 0.1, 1.85, 0.7, 'xXYZz');
        mb.use(0xaab4be, M.PLAIN).box(u - 0.44, 0.5, 0.721, u + 0.04, 0.53, 0.721, 'Z');
      });
    else
      put(side, -0.3, 0.3, 0.9, 1.95, 0.3, (u) => {
        mb.use(0xe3e6e4, M.PLAIN).box(u - 0.23, 1.2, 0, u + 0.23, 1.85, 0.24, 'xXyYZ');
        mb.use(0x7f8b99, M.PLAIN).box(u - 0.1, 1.62, 0.262, u + 0.1, 1.74, 0.262, 'Z');
        mb.use(0xb9c4cc, M.PLAIN)
          .box(u - 0.12, 0.05, 0, u - 0.06, 1.2, 0.06, 'xXZ')
          .box(u + 0.03, 0.05, 0, u + 0.09, 1.2, 0.06, 'xXZ');
      });
    if (this.b.zone !== 'RES_MID' && r.chance(this.old ? 0.5 : 0.22))
      put(side, -0.45, 0.45, 0, 1.6, 0.5, (u) => {
        mb.use(0xb9c0c4, M.PLAIN);
        for (const s of [-0.21, 0.21])
          mb.cyl(u + s, 0.02, 0.26, 0.17, 1.1, 8, { r1: 0.15 }).cyl(u + s, 1.12, 0.26, 0.07, 0.14, 6);
        mb.use(0x7f8b99, M.PLAIN).box(u - 0.42, 0.85, 0.02, u + 0.42, 0.89, 0.05, 'yYZ');
      });
    put(low, -0.22, 0.22, 1.35, 1.95, 0.2, (u) => K.meterBoxes(mb, u, 1.45, 0, 1));
    if (this.old) put(low, -0.35, 0.35, 0.9, 2.2, 0.25, (u) => K.cableBox(mb, u, 1.1, 0, { up: 0.8 }));
    for (const F of low) {
      const v = r.i(0, 1);
      for (const e of r.chance(0.7) ? [v] : [v, 1 - v]) {
        const u = e ? F.L - 0.14 : 0.14,
          k = this.room(F, u - 0.09, u + 0.09, 0, F.y1, 0.2);
        if (F.L < 2.4 || this.hit(k)) continue;
        this.keep.push(k);
        this.solid.push(this.room(F, u - 0.1, u + 0.1, 0, 1, 0.36));
        this.on(F, () => K.pipeRun(mb, u, 0.02, F.y1 - 0.12, 0, { r: 0.035, hex: this.s.gutter, shoe: true }));
      }
    }
    for (let i = r.i(0, 3); i > 0; i--) {
      const y = r.pick([FL + 2.1, eave(1) + 2.15]);
      put(S, -0.14, 0.14, y, y + 0.3, 0.2, (u) => K.vent(mb, u, y + 0.02, 0, { w: 0.22 }));
    }
  }

  // ---------------------------------------------------------------------------------------------- ground
  lot() {
    const { b, X, Z, mb, lod, s } = this,
      r = this.sub('lot'),
      P = this.park && this.W(this.park),
      hole = this.boxes.filter((q) => q.y0 < 0.1).map(({ x0, z0, x1, z1 }) => ({ x0, z0, x1, z1 })),
      A = [...this.areas.map((q) => ({ ...q, ...this.W(q) }))],
      slope = this.F < -0.3,
      front = [];
    const conc = r.pick(['concrete', 'concrete', 'asphalt', 'gravel', 'brick']);
    if (P) {
      A.push({ x0: P.x0 < -X + 0.4 ? -X : P.x0, x1: P.x1 > X - 0.4 ? X : P.x1, z0: P.z0, z1: Z, kind: conc });
      if (conc === 'concrete' && !lod && !slope && !P.across) {
        const m = (P.x0 + P.x1) / 2;
        A.push({
          x0: m - 0.35,
          x1: m + 0.35,
          z0: P.z0 + 0.6,
          z1: Z - 0.6,
          kind: r.pick(['grass', 'gravel', 'concrete']),
        });
      }
      this.solid.push({ x0: P.x0 - 0.2, x1: P.x1 + 0.1, z0: P.z0, z1: Z });
      front.push({ kind: 'sunk', x0: P.x0, x1: P.x1, depth: Z - P.z0 });
    }
    const w = this.path;
    let stones = false;
    if (w) {
      const pk = this.era === 'old' ? 'step' : r.pick(['paving', 'brick', 'stone', 'tile', 'step', 'concrete']);
      stones = pk === 'step';
      if (!stones) A.push({ ...w, kind: pk });
      this.solid.push({ ...w, x0: w.x0 - 0.1, x1: w.x1 + 0.1 });
      if (this.extraGate !== false)
        front.push({ kind: 'auto', x0: w.x0, x1: w.x1, maxDepth: Math.max(1, Z - w.z0 - 0.85) });
    }
    for (const g of this.gates) {
      const q = this.W(g);
      front.push({ kind: 'auto', maxDepth: 1.2, ...q });
      this.solid.push({ x0: q.x0 - 0.1, x1: q.x1 + 0.1, z0: Z - 1.4, z1: Z });
    }
    if (this.trueGarage) {
      const g = this.W(this.trueGarage);
      front.push({ kind: 'sunk', x0: g.x0, x1: g.x1, depth: Z - g.z0 });
      A.push({ ...g, z1: Z, kind: 'concrete' });
      this.solid.push({ ...g, z1: Z });
    }
    front.sort((p, q) => (q.kind === 'sunk') - (p.kind === 'sunk'));
    const ret = lotLife(b, mb, lod, {
        kind: s.ground,
        yards: A,
        footprint: hole,
        front: slope ? front : front.map((g) => ({ ...g, kind: 'none' })),
        rampHex: 0xc3c8ca,
      }),
      pit = (q) =>
        slope && ret.stairs.some((g) => g.kind === 'sunk' && g.x0 < (q.x0 + q.x1) / 2 && g.x1 > (q.x0 + q.x1) / 2);
    this.py = P && pit(P) ? ret.streetY : 0;
    if (stones && !lod && w) {
      const n = Math.max(1, Math.round((w.z1 - w.z0) / 0.62));
      mb.use(0xb9c0c2, M.STONE);
      if (!slope)
        for (let i = 0; i < n; i++)
          K.at(
            mb,
            (w.x0 + w.x1) / 2 + r.f(-0.12, 0.12),
            0,
            w.z1 - (w.z1 - w.z0) * ((i + 0.5) / n),
            r.f(-0.25, 0.25),
            () => mb.cyl(0, 0, 0, 0.29, 0.07, 6),
          );
    }
    // gates that nearly touch become one opening
    const G = ret.gates.map((g) => g.slice()).sort((p, q) => p[0] - q[0]),
      M2 = [];
    for (const g of G) {
      const l = M2[M2.length - 1];
      if (l && g[0] - l[1] < 0.75) l[1] = Math.max(l[1], g[1]);
      else M2.push(g);
    }
    for (const g of M2) {
      if (g[0] < -X + 0.7) g[0] = -X + 0.2;
      if (g[1] > X - 0.7) g[1] = X - 0.2;
    }
    this.fences(M2, r, slope);
    if (P) this.cars(P, this.sub('cars'), slope);
  }
  fences(G, r, slope) {
    const { b, mb, lod, s, X, Z } = this,
      f = this.fence || {},
      kind = f.kind ?? s.fence,
      old = this.era === 'old' || this.era === 'showa',
      h =
        f.h ??
        {
          block: old ? r.f(1.2, 1.6) : 0.9,
          brick: r.f(0.8, 1.2),
          plaster: 1.6,
          wood: r.f(1.1, 1.6),
          bamboo: 1.5,
          hedge: ((y) => (y > 1.36 && y < 1.44 ? y + 0.09 : y))(r.f(0.9, 1.5)) /* not level with the window sills */,
          metal: r.f(0.9, 1.3),
          bars: r.f(1, 1.3),
          picket: 0.9,
        }[kind] ??
        1,
      hex =
        f.hex ??
        (kind === 'brick'
          ? r.pick([0xc98468, 0xd9b08c, 0xcdbba6])
          : kind === 'metal' || kind === 'bars'
            ? r.pick([0x8b99a8, 0x7d6e60, 0xf4f4f0, 0x6f7f92])
            : undefined);
    const back = r.chance(0.6),
      other = r.pick(['block', 'block', 'mesh', 'metal']),
      same = old || r.chance(0.4),
      e = kind === 'plaster' ? 0.36 : 0.27 /* the coping stays inside the lot */,
      open = kind === 'none' || this.shopfront,
      pier = !slope && /block|brick|stone|metal|bars|plaster/.test(kind);
    if (f.none) return this.post(G, r, null, slope);
    // side and back fence of another kind: a line of its own that ends just behind the front fence, or beside the front wall when the front is open
    const sides = (zf, z1 = -Z + e) =>
      K.fence(
        mb,
        [
          [X - e, zf],
          [X - e, z1],
          [-X + e, z1],
          [-X + e, zf],
        ],
        0,
        { kind: other, h: 1.12 },
        lod,
      );
    if (open) {
      sides(this.shopfront ?? Z - 0.4);
      return this.post(G, r, null, slope);
    }
    if (slope) G = G.map(([p, q]) => [p - 0.045, q + 0.045]);
    else if (!pier) this.post(G, r, 'gap', slope);
    const own = [];
    if (pier && kind === 'bars')
      G = G.map((g) =>
        g.map((x, i) => {
          if (Math.abs(x) > X - 0.8) return x;
          own.push(x);
          return x + (i ? 0.2 : -0.2);
        }),
      );
    for (const x of lod ? [] : own) {
      mb.use(0xd3d8da, M.PLASTER).cbox(x, 0, Z - e, 0.3, h + 0.12, 0.3, 'xXzZ');
      mb.use(0xe3e6e6, M.CONCRETE).cbox(x, h + 0.12, Z - e, 0.38, 0.06, 0.38, 'xXyYzZ');
    }
    let gates;
    if (same)
      gates = K.fenceLot(
        mb,
        b,
        { inset: e, piers: pier && kind !== 'bars', kind, h, hex, sides: back || !G.length ? 'frbl' : 'frb', gates: G },
        lod,
      );
    else {
      gates = K.fenceLot(mb, b, { inset: e, piers: pier && kind !== 'bars', kind, h, hex, sides: 'f', gates: G }, lod);
      sides(Z - e - ({ hedge: 0.4, plaster: 0.38, stone: 0.3, brick: 0.3 }[kind] ?? 0.24));
    }
    if (lod) return;
    if (pier) this.post(own.length ? G.map((g) => [g[0] + 0.2, g[1] - 0.2]) : G, r, h, slope);
    const leaf = r.chance(0.55),
      swing = r.chance(0.3) && this.path?.z1 - this.path?.z0 > 0.9 ? 0.8 : 0,
      gk = this.era === 'old' ? 'wood' : r.pick(['bars', 'slats', 'bars']);
    const at = (x) => own.some((o) => Math.abs(o - x) < 0.25);
    for (let g of gates) {
      const c = this.hinge;
      if (own.length) g = { ...g, x0: g.x0 + (at(g.x0) ? 0.1 : 0), x1: g.x1 - (at(g.x1) ? 0.1 : 0) };
      if (c && g.x0 < c[0] && g.x1 > c[0]) g = c[1] > 0 ? { ...g, x1: c[0] } : { ...g, x0: c[0] };
      const w = Math.abs(g.x1 - g.x0);
      if (w < 2 && leaf && kind !== 'hedge' && kind !== 'picket')
        K.gate(
          mb,
          g,
          0,
          {
            kind: gk,
            h: Math.min(h, 1.2),
            hex: gk === 'wood' ? 0xa87f58 : r.pick([0x6f7f92, 0x8b99a8, 0x7d6e60]),
            open: swing,
          },
          lod,
        );
    }
  }
  /** Name plate, letter box and intercom at the gate. on: height of a fence with piers (they hang on the pier), 'gap' = a post of its own in a gap that is added to the opening, null = no front fence. */
  post(G, r, on, slope) {
    const { mb, lod, X, Z } = this,
      w = this.path,
      wide = r.chance(0.5),
      a = wide ? 0.32 : 0.18,
      c = r.pick([0xe9e4da, this.s.low.hex, 0xb98a5e, 0xc9ced0]),
      box = r.pick([0xb5614c, 0x8b99a8, 0xe9ecee, 0x4f6a72]);
    if (!w || slope) return;
    const m = (w.x0 + w.x1) / 2,
      g = G.find((q) => q[0] <= m && q[1] >= m);
    let x,
      z = Z - 0.27,
      y = 0;
    const right = g ? g[1] - m <= m - g[0] : w.x1 + 0.5 < X;
    if (typeof on === 'number') {
      if (!g || on < 0.8) return;
      x = right ? g[1] : g[0];
      if (Math.abs(x) > X - 0.4) return;
      const p = this.fence?.kind ?? this.s.fence;
      z += /brick|stone|plaster/.test(p) ? 0.13 : p === 'bars' ? 0.07 : 0.06;
      y = Math.min(on, 1.28) - 1.12;
      if (lod) return;
      z += 0.085;
    } else {
      if (on === 'gap') {
        if (!g) return;
        x = right ? g[1] + a : g[0] - a;
        if (Math.abs(x) > X - a - 0.3) return;
        this.hinge = right ? [g[1] - 0.12, 1] : [g[0] + 0.12, -1];
        if (right) g[1] += 2 * a + 0.03;
        else g[0] -= 2 * a + 0.03;
      } else {
        x = right ? w.x1 + a + 0.08 : w.x0 - a - 0.08;
        if (Math.abs(x) > X - a - 0.05 || !this.free(x, z, a)) return;
      }
      this.solid.push({ x0: x - a, x1: x + a, z0: z - 0.15, z1: z + 0.15 });
      if (lod) return;
      mb.use(c, c === 0xb98a5e ? M.WOOD : M.PLASTER).cbox(x, 0, z, a * 2, 1.35, 0.16);
      z += 0.08;
    }
    mb.use(0xf8f6f0, M.PLAIN).box(x - 0.12, y + 1.12, z, x + 0.12, y + 1.22, z + 0.03, 'xXyYZ');
    mb.use(0x4a5a74, M.PLAIN).box(x - 0.08, y + 1.15, z + 0.052, x + 0.08, y + 1.19, z + 0.052, 'Z');
    mb.use(box, M.PLAIN).box(x - 0.13, y + 0.72, z, x + 0.13, y + 0.98, z + 0.1, 'xXyYZ');
  }
  cars(P, r, slope) {
    const { mb, lod, Z } = this,
      y = this.py,
      roof = r.chance(this.b.w > 8 ? 0.42 : 0.3) && !slope,
      n = P.n,
      kind = r.pick(
        this.era === 'old' ? ['flat', 'arc'] : ['arc', 'arc', 'flat', this.era === 'reiwa' ? 'wood' : 'arc'],
      );
    if (roof && this.noCarport !== true)
      K.carport(
        mb,
        P.x0 + 0.075 /* its posts stand clear of a porch pier and of the end of the garden wall */,
        P.z0 + 0.12,
        P.x1 - 0.02,
        P.across ? Z - 0.3 : Math.min(Z - 0.35, P.z0 + 4.9),
        0,
        { kind, h: 2.2, posts: P.across ? 'both' : 'left' },
        lod,
      );
    for (let i = 0; i < n; i++) {
      const w = (P.x1 - P.x0) / n,
        x = P.x0 + w * (i + 0.5),
        id = r.weighted(
          ['car_kei', 'car_compact', 'car_wagon', 'car_sedan', 'car_suv', 'truck_kei', 'car_sport'],
          [5, 4, 3, P.across ? 1.5 : 3, P.across ? 2 : 3, 0.5, 0.3],
        ),
        on = r.chance(0.72),
        out = r.chance(0.7),
        sd = r.i(1, 9999),
        k = r.next();
      if (on)
        K.prop(
          mb,
          id,
          P.across ? (P.x0 + P.x1) / 2 : x,
          y,
          P.across ? P.z0 + 1.15 : P.z0 + 2.65,
          P.across ? (out ? 1 : -1) * (Math.PI / 2) : out ? 0 : Math.PI,
          1,
          sd,
        );
      else
        for (let j = 0; j < (k < 0.6 ? 2 : 1); j++)
          K.prop(mb, 'bicycle_parked', x - 0.5 + j * 0.65, y, P.z0 + 1.2, k * 0.5, 1, sd + j);
      if (!lod && !P.across) {
        mb.use(0xdde2e5, M.CONCRETE);
        for (const e of [-0.42, 0.42]) mb.cbox(x + e, y, P.z0 + 0.4, 0.5, 0.1, 0.13);
      }
    }
  }
  garden() {
    const { X, Z, mb, lod } = this,
      r = this.sub('garden'),
      g = this.green ?? {},
      jp = this.era === 'old' || this.era === 'showa';
    let trees = g.trees ?? r.i(this.w * this.d > 130 ? 1 : 0, this.w * this.d > 190 ? 3 : 2),
      shrubs = (g.shrubs ?? r.i(2, 6)) + Math.floor((this.w * this.d) / 90),
      pots = g.pots ?? r.i(0, this.old ? 5 : 3),
      lantern = jp && r.chance(0.3),
      rocks = jp ? r.i(0, 2) : 0,
      bikes = r.i(0, 2);
    if (r.chance(jp ? 0.3 : 0.14) && this.w * this.d > 120)
      this.place(2.5, 1.7, r, (x, z) => this.vegetables(x, z, r.uint()), 0.4);
    if (r.chance(0.5))
      this.place(
        1.9,
        0.9,
        r,
        (x, z) =>
          K.gardenShed(
            mb,
            x - 0.8,
            z - 0.35,
            1.6,
            0.72,
            0,
            { h: 1.75, hex: [0xcfd9d2, 0xc9b9a4, 0xb9c4cc][r.i(0, 2)] },
            lod,
          ),
        0.45,
      );
    if (r.chance(0.35)) this.place(2.7, 1.2, r, (x, z) => K.laundryFrame(mb, x - 1.1, x + 1.1, z, 0, r, lod), 0.5);
    for (let i = this.w * this.d > 150 ? 2 : 1; i > 0; i--)
      if (r.chance(jp ? 0.25 : 0.4))
        this.place(2.2, 1.3, r, (x, z) => K.plantBed(mb, x - 1, z - 0.55, x + 1, z + 0.55, 0, {}, r, lod), 0.4);
    const n = Math.max(2, Math.floor(this.w / 1.15)),
      m = Math.max(2, Math.floor(this.d / 1.15)),
      C = [];
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++)
        C.push([
          lerp(-X + 0.55, X - 0.55, (i + r.f(0.2, 0.8)) / n),
          lerp(-Z + 0.55, Z - 0.55, (j + r.f(0.2, 0.8)) / m),
        ]);
    r.shuffle(C).sort((a, b) => (b[1] > -Z * 0.2 ? 1 : 0) - (a[1] > -Z * 0.2 ? 1 : 0)); // the side that people see first
    const take = (x, z, a) => this.solid.push({ x0: x - a, x1: x + a, z0: z - a, z1: z + a });
    for (const [x, z] of C) {
      const edge = Math.min(X - Math.abs(x), Z - Math.abs(z));
      if (trees > 0) {
        let h = r.f(2.8, 4.6);
        const k =
          g.tree ??
          r.weighted(
            ['round', 'niwaki', 'persimmon', 'column', 'sakura'],
            jp ? [3, 4, 2, 0.6, 0.5] : [5, 0.6, 0.5, 2, 0.5],
          );
        if (
          edge > (k === 'niwaki' ? 1.6 : k === 'column' ? 1.25 : h * 0.5 - 0.5) &&
          this.free(x, z, h * 0.12 + 0.55) &&
          (/niwaki|column/.test(k) ||
            [1, 0.8, 0.65].some((q) => {
              const e = h * q * 0.47;
              return (
                this.boxes.every((o) => o.y0 > h * q || x + e < o.x0 || x - e > o.x1 || z + e < o.z0 || z - e > o.z1) &&
                (h *= q)
              );
            }))
        ) {
          this.tree(x, z, h, k, r);
          take(x, z, 0.75);
          trees--;
          continue;
        }
      }
      if (shrubs > 0) {
        const a = r.f(0.3, 0.52);
        if (edge > a + 0.15 && this.free(x, z, a)) {
          K.at(mb, 0, 0, 0, 0, () => this.bush(x, z, a, r));
          take(x, z, a);
          shrubs--;
          continue;
        }
      }
      if (bikes > 0 && this.free(x, z, 0.75) && edge > 0.9) {
        K.prop(mb, 'bicycle_parked', x, 0, z, r.f(-0.4, 0.4), 1, r.i(1, 999));
        take(x, z, 0.5);
        bikes--;
        continue;
      }
      if (this.free(x, z, 0.25) && edge > 0.45) {
        if (lantern) {
          this.lantern(x, z);
          lantern = false;
        } else if (rocks > 0) {
          rocks--;
          const a = r.f(0.25, 0.42);
          if (!lod)
            lump(mb, x, 0.06, z, a * 1.3, a * 0.75, a, {
              seg: 6,
              rings: 3,
              rng: new Rng(r.uint()),
              low: 0x9aa4ab,
              top: 0xc3cacc,
              open: true,
              mat: M.STONE,
            });
        } else if (pots > 0) {
          K.planterPot(mb, x, 0, z, r.f(0.13, 0.22), r, lod);
          pots--;
        } else continue;
        take(x, z, 0.3);
      }
    }
  }
  /** Tries to find room for a w x d object on open ground, back half of the lot first. */
  place(w, d, r, fn, edge) {
    for (let i = 0; i < 14; i++) {
      const x = r.f(-this.X + w / 2 + edge, this.X - w / 2 - edge),
        z = i < 8 ? r.f(-this.Z + d / 2 + edge, 0) : r.f(-this.Z + d / 2 + edge, this.Z - d / 2 - edge);
      if (w / 2 + edge > this.X) return;
      if (
        this.solid.some(
          (o) =>
            x + w / 2 > o.x0 - 0.12 && x - w / 2 < o.x1 + 0.12 && z + d / 2 > o.z0 - 0.12 && z - d / 2 < o.z1 + 0.12,
        )
      )
        continue;
      this.solid.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
      fn(x, z);
      return;
    }
  }
  bush(x, z, a, r) {
    const c = r.pick([0x6fb45c, 0x5ba35a, 0x7fbf63, 0x8cc66e]),
      fl = r.chance(0.22) ? r.pick([0xf2a9c0, 0xf4e6f0, 0x9fb4e8, 0xf0a08a]) : null,
      g = new Rng(r.uint());
    if (this.lod) return;
    lump(this.mb, x, a * 0.25, z, a, a * 0.85, a, {
      seg: 7,
      rings: 4,
      rng: g,
      open: true,
      low: mixHex(c, 0x2f7a62, 0.45),
      top: fl ? mixHex(c, fl, 0.75) : c,
    });
  }
  /** Kitchen garden: a bed of soil with rows of greens and a few canes. */
  vegetables(x, z, seed) {
    const { mb, lod } = this,
      r = new Rng(seed);
    mb.use(0xb0906e, M.SOIL).cbox(x, 0, z, 2.3, 0.1, 1.5, 'xXYzZ');
    if (lod) return;
    for (let i = 0; i < 3; i++) {
      const Z = z - 0.48 + i * 0.48,
        tall = r.chance(0.4),
        h = tall ? 0.75 : r.f(0.16, 0.3),
        c = r.pick([0x7fbf63, 0x8cc66e, 0x5ba35a, 0x9fce74]);
      mb.use(c, M.LEAVES);
      for (let k = 0; k < 4; k++) mb.cyl(x - 0.84 + k * 0.56, 0.1, Z, tall ? 0.15 : 0.2, h, 5, { r1: 0.07 });
      if (tall) {
        mb.use(0xb98a5e, M.WOOD);
        for (let k = 0; k < 4; k++) mb.cbox(x - 0.84 + k * 0.56 + 0.17, 0.1, Z, 0.03, 1.15, 0.03, 'xXYzZ');
      }
    }
  }
  lantern(x, z) {
    if (this.lod) return;
    const { mb } = this;
    mb.use(0xb9c0c2, M.STONE)
      .cbox(x, 0, z, 0.42, 0.14, 0.42)
      .cbox(x, 0.14, z, 0.17, 0.62, 0.17, 'xXzZ')
      .cbox(x, 0.76, z, 0.4, 0.09, 0.4, 'xXyYzZ');
    mb.use(0xf6e3b4, M.EMISSIVE, 50).cbox(x, 0.85, z, 0.26, 0.24, 0.26, 'xXzZ');
    mb.use(0xaab2b6, M.STONE).cyl(x, 1.09, z, 0.36, 0.2, 4, {
      r1: 0.05,
      a0: Math.PI / 4,
      a1: Math.PI * 2.25,
      capBottom: true,
    });
  }
  tree(x, z, h, kind, r) {
    const { mb, lod } = this,
      g = new Rng(r.uint());
    if (kind === 'niwaki') {
      // cloud-pruned garden pine
      const a = g.f(0, 6.28),
        H = h * 0.86,
        bend = [
          [x, -0.1, z],
          [x + Math.cos(a) * 0.3, H * 0.35, z + Math.sin(a) * 0.3],
          [x - Math.cos(a) * 0.12, H * 0.68, z - Math.sin(a) * 0.12],
          [x + Math.cos(a) * 0.1, H * 0.93, z + Math.sin(a) * 0.1],
        ];
      if (lod) {
        lump(mb, x, H * 0.72, z, 0.95, H * 0.3, 0.95, { seg: 5, rings: 3, rng: g, low: 0x3f8a5e, top: 0x6fae66 });
        return;
      }
      limb(mb, bend, 0.11, 0.05, 5, 0x8f6a4a);
      const n = 4;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1),
          b = a + i * 2.3,
          R = lerp(0.72, 0.42, t),
          o = i === n - 1 ? 0.05 : lerp(0.62, 0.35, t),
          yy = H * lerp(0.42, 1, t);
        lump(mb, x + Math.cos(b) * o, yy, z + Math.sin(b) * o, R, 0.27, R * 0.9, {
          seg: 9,
          rings: 4,
          rng: new Rng(g.uint()),
          rough: 0.12,
          low: 0x3f7f5c,
          top: 0x6fae66,
        });
      }
      return;
    }
    if (lod || kind === 'column')
      return K.yardTree(mb, x, 0, z, h, { kind: kind === 'persimmon' ? 'round' : kind }, g, lod);
    const pink = kind === 'sakura',
      R = h * 0.36,
      y = h - R * 0.8,
      a = g.f(0, 6.28),
      c = g.pick([0x8cc66e, 0x7fbf63, 0xa6d27c, 0x6fb45c]),
      L = [[x, y, z, R * 0.9, R * 0.78, R * 0.9]];
    for (let i = 0; i < 2; i++) {
      const b = a + 2.6 * i + g.f(-0.4, 0.4),
        e = R * g.f(0.45, 0.6),
        q = e + R * g.f(0.12, 0.2);
      L.push([x + Math.cos(b) * e, y - R * g.f(0.22, 0.45), z + Math.sin(b) * e, q, q * 0.8, q]);
    }
    limb(
      mb,
      [
        [x, -0.02, z],
        [x + Math.cos(a) * 0.08, (y - R * 0.5) * 0.6, z + Math.sin(a) * 0.08],
        [x, y - R * 0.5, z],
      ],
      0.05 + h * 0.012,
      0.045,
      6,
    );
    const at = crown(mb, L, {
      seg: 8,
      rings: 5,
      rng: g,
      low: pink ? 0xe79ab8 : mixHex(c, 0x2f7a62, 0.6),
      top: pink ? 0xfbdde6 : c,
    });
    if (kind === 'persimmon') {
      mb.use(0xef8a3c, M.PLAIN);
      for (let i = 0; i < 15; i++) {
        const b = g.f(0, 6.28),
          v = g.f(-0.6, 0.5),
          r2 = Math.sqrt(1 - v * v),
          { p, n } = at[i % 3](Math.cos(b) * r2, v, Math.sin(b) * r2);
        if (
          L.some(
            (q, j) => j !== i % 3 && Math.hypot((p[0] - q[0]) / q[3], (p[1] - q[1]) / q[4], (p[2] - q[2]) / q[5]) < 1.3,
          )
        )
          continue;
        mb.sphere(p[0] + n[0] * 0.05, p[1] + n[1] * 0.05, p[2] + n[2] * 0.05, 0.085, 5, 3);
      }
    }
  }
  /** Things on the ridge: aerial, dish, solar water heater. y = height at (x, z). */
  aerial(p, y, axis = 'x') {
    const r = this.sub('aerial'),
      w = this.W(p),
      k = r.next(),
      t = r.f(0.15, 0.3) + (r.chance(0.5) ? 0.55 : 0),
      x = axis === 'x' ? lerp(w.x0, w.x1, t) : (w.x0 + w.x1) / 2,
      z = axis === 'z' ? lerp(w.z0, w.z1, t) : (w.z0 + w.z1) / 2;
    if (k < (this.era === 'reiwa' ? 0.15 : 0.62))
      this.q.push(() => K.antenna(this.mb, x, z, y, { h: r.f(1.6, 2.4), yaw: r.f(-0.6, 0.6) }, this.lod));
  }
}

// ------------------------------------------------------------------------------------------------ special parts of some types
/** Gable wing in front of a main roof whose ridge runs along x: q = wing, k its slope, y wall top, zA front wall of the main block, kA slope of the main roof there. */
function wingRoof(c, q, y, k, zA, kA, { eo = 0.5, vo = 0.35, paint = c.s.up } = {}) {
  const w = c.W(q);
  c.q.push(() => {
    const e = eo,
      v = vo,
      h = (w.x1 - w.x0) / 2,
      xm = (w.x0 + w.x1) / 2,
      zr = zA - (h * k) / kA - 0.05,
      ze = zA + (e * k) / kA - 0.05,
      R = y + h * k;
    for (const s of [-1, 1]) {
      const X = xm + s * (h + e);
      c.plane(
        [
          [X, w.z1 + v, 'v'],
          [xm, w.z1 + v],
          [xm, zr],
          [X, ze, 'e'],
        ],
        [xm + s * h, 0],
        [-s, 0],
        y,
        k,
      );
    }
    K.at(c.mb, 0, 0, 0, Math.PI / 2, () => c.ridge(-w.z1 - v, -zr, xm, R + c.s.th));
    c.mb.use(paint.hex, c.lod > 1 && paint.mat === M.WOOD ? M.PLASTER : paint.mat).tri(
      [w.x0, y, w.z1],
      [w.x1, y, w.z1],
      [xm, R, w.z1],
      paint.swap
        ? [
            [y, w.x0],
            [y, w.x1],
            [R, xm],
          ]
        : [
            [w.x0, y],
            [w.x1, y],
            [xm, R],
          ],
    );
  });
}
/** Gambrel roof (steep below, flat above) holding a whole storey. Returns the ridge height. Dormers sit on the eave sides when the ridge runs along x. */
function gambrel(c, p, y, { axis = 'x', h = 2.25, run = 0.95, k = 0.42, dormers = 2 } = {}) {
  const D0 = axis === 'z' ? p.x1 - p.x0 : p.z1 - p.z0,
    w = c.W(p),
    ks = h / run,
    top = y + h + (D0 / 2 - run) * k,
    r = c.sub('gambrel'),
    paint = c.s.up;
  c.q.push(() =>
    c.frame(w, axis === 'z' ? Math.PI / 2 : 0, (L, D) => {
      const e = 1,
        a = -L / 2 - 0.35 * e,
        b = L / 2 + 0.35 * e,
        eo = 0.16 * e,
        f = 0.18 * e,
        Z = D / 2,
        zm = Z - run;
      for (const s of [1, -1]) {
        c.plane(
          [
            [a * s, (Z + eo) * s, 'e'],
            [b * s, (Z + eo) * s, 'v'],
            [b * s, zm * s],
            [a * s, zm * s, 'v'],
          ],
          [0, Z * s],
          [0, -s],
          y,
          ks,
          { th: 0.12 },
        );
        c.plane(
          [
            [a * s, (zm + f) * s, 'v'],
            [b * s, (zm + f) * s, 'v'],
            [b * s, 0],
            [a * s, 0, 'v'],
          ],
          [0, zm * s],
          [0, -s],
          y + h + 0.1 * e,
          k,
          { th: 0.12 },
        );
        c.end(
          (s * L) / 2,
          s,
          [
            [Z, y],
            [zm, y + h],
            [0, top],
            [-zm, y + h],
            [-Z, y],
          ],
          paint,
        );
      }
      c.ridge(a, b, 0, top + 0.22 * e);
      if (axis === 'x' && c.lod < 2)
        for (const s of [0, Math.PI]) {
          const n = Math.min(dormers, Math.floor((L - 0.6) / 2));
          for (let i = 0; i < n; i++)
            K.at(c.mb, 0, 0, 0, s, () => {
              const x = (L * (i + 0.5)) / n - L / 2,
                t = 0.32;
              K.dormer(
                c.mb,
                x,
                y + ks * t,
                Z - t + 0.05,
                1.35,
                1.25,
                {
                  k: ks,
                  kind: 'shed',
                  wall: mixHex(paint.hex, 0xf8f6f0, 0.5),
                  roof: c.s.roof,
                  hex: c.s.frame,
                  over: 0.14,
                },
                c.lod,
              );
            });
        }
    }),
  );
  return top;
}
/** Long glazed veranda front between plan coordinates a and b: sliding doors side by side, sill board in front. */
function veranda(c, q, a, b, { bench = true } = {}) {
  const F = c.wall(q, 'f'),
    v = [c.along(F, a), c.along(F, b)].sort((s, t) => s - t),
    n = Math.max(1, Math.round((v[1] - v[0]) / 1.85)),
    s = (v[1] - v[0]) / n;
  for (let i = 0; i < n; i++)
    c.window(F, v[0] + s * (i + 0.5), FL + 0.02, s - 0.12, 2.0, { sill: false, balcony: true }, true);
  if (!bench) return;
  const g = c.room(F, v[0], v[1], 0, 0.5, 1.04);
  c.solid.push(g);
  c.q.push(() =>
    c.on(F, () => {
      if (c.lod > 1) return;
      const { mb } = c;
      mb.use(0xb08858, M.WOOD).box(v[0], 0.32, 0.02, v[1], 0.4, 0.52, c.lod ? 'YZ' : 'xXyYZ');
      if (!c.lod) {
        for (let x = v[0] + 0.1; x < v[1]; x += 1.6) mb.box(x, 0, 0.38, x + 0.09, 0.32, 0.47, 'xXzZ');
        mb.use(0xb9c0c2, M.STONE).box((v[0] + v[1]) / 2 - 0.45, 0, 0.62, (v[0] + v[1]) / 2 + 0.45, 0.17, 0.98);
      }
    }),
  );
}
/** Roofed garden gate over the path. */
function roofGate(c) {
  const w = c.path;
  if (!w) return;
  c.q.push(() => {
    if (c.lod > 1) return;
    const { mb } = c,
      z = c.Z - 0.42,
      a = w.x0 - 0.18,
      b = w.x1 + 0.18;
    mb.use(0x8f6a4a, M.WOOD);
    for (const x of [a, b]) mb.cbox(x, 0, z, 0.17, 2.15, 0.17, 'xXzZ');
    if (!c.lod) mb.box(a - 0.2, 2.15, z - 0.07, b + 0.2, 2.32, z + 0.07, 'xXyzZ');
    c._gable({ x0: a - 0.15, x1: b + 0.15, z0: z - 0.42, z1: z + 0.3 }, 2.32, 0.55, {
      eo: 0.12,
      vo: 0.18,
      vent: false,
      gutter: false,
      mat: M.ROOF_TILE,
      paint: { hex: 0xf0e6d2, mat: M.PLASTER },
    });
  });
}
/** Brick chimney through a roof at plan point (x, z): from y0 below the tiles to y1. */
function stack(c, x, z, y0, y1) {
  const r = c.sub('chimney'),
    hex = r.pick([0xb9695a, 0xc98468, 0xe6dfd2]);
  c.q.push(() => K.chimney(c.mb, x * c.m, z, y0, y1 - y0, { w: 0.7, d: 0.55, hex, pots: 1 }, c.lod));
}
/** Longer side of a box as ridge direction, turned now and then. */
const along = (c, q, turn = 0.25) => (q.x1 - q.x0 > q.z1 - q.z0 !== c.r.chance(turn) ? 'x' : 'z');

// ------------------------------------------------------------------------------------------------ types
const T = (id, zh, era, o, plan) => ({
  id: 'house_' + id,
  zh,
  floorH: 2.9,
  floors: [2, 2],
  int: [0, 1],
  ...o,
  build(b, mb, lod, rng) {
    const c = new House(b, mb, lod, rng, era);
    plan(c);
    c.draw();
  },
  far(b, rng) {
    const c = new House(b, null, 2, rng, era);
    plan(c);
    return c.far();
  },
});

export const archetypes = [
  T(
    'tile_gable',
    '瓦顶双坡两层宅',
    'showa',
    {
      w: [7, 16],
      d: [10, 21],
      int: [0.1, 0.8],
      zones: { RES_LOW: 1, SUBURB: 0.7, RES_MID: 0.35, HILLSIDE: 0.5, OLDTOWN: 0.12, FARM: 0.2 },
    },
    (c) => {
      const S = c.site({ maxW: 9.4, maxD: 8.4 }),
        B = c.body(S),
        k = c.r.f(0.42, 0.56),
        ax = along(c, B.up),
        { A } = c.stack(B, 2, { low: c.r.chance(0.75) ? 'pent' : 'deck', k: 0.38, o: { far: 0.8 } });
      const y = c.gable(A, eave(2), k, { axis: ax, eo: c.r.f(0.45, 0.65), solar: c.r.chance(0.14) ? 0.6 : 0 });
      c.aerial(A, y, ax);
    },
  ),
  T(
    'hip_skirt',
    '重檐四坡瓦顶宅',
    'showa',
    {
      w: [9, 19],
      d: [10.4, 22],
      int: [0.12, 0.9],
      zones: { RES_LOW: 0.8, SUBURB: 0.9, RES_MID: 0.15, HILLSIDE: 0.45, FARM: 0.4 },
    },
    (c) => {
      const S = c.site({ modes: ['side', 'across', 'none'], maxW: 11, maxD: 9, minW: 6, front: [1.5, 3.2] }),
        { E } = S,
        r = c.r,
        g = r.f(1, 1.5),
        g2 = r.f(0.9, 1.3),
        sides = r.pick(['fr', 'fl', 'frl', 'f']),
        dx =
          S.mode === 'across'
            ? clamp(S.px1 + 1.1, E.x0 + 1, E.x1 - 1)
            : lerp(E.x0 + 1.2, E.x1 - 1.2, r.pick([0.05, 0.5, 0.95]));
      const I = {
          x0: E.x0 + (sides.includes('l') ? g2 : 0),
          x1: E.x1 - (sides.includes('r') ? g2 : 0),
          z0: E.z0,
          z1: E.z1 - g,
        },
        O = c.box(E.x0, E.z0, E.x1, E.z1, 0, eave(1), { up: c.s.low }),
        U = c.box(I.x0, I.z0, I.x1, I.z1, eave(1), eave(2), { low: c.s.up, far: 0.7 });
      c.skirt(O, U, eave(1), 0.42 * g, { over: 0.55 });
      const y = c.hip(U, eave(2), r.f(0.4, 0.52), { solar: r.chance(0.12) ? 0.7 : 0 });
      c.entry(O, 'f', dx, { kind: 'none', d: 0.9 });
      c.bay(O, 'f', dx > (E.x0 + E.x1) / 2 ? E.x0 + 1.9 : E.x1 - 1.9);
      if (r.chance(0.5)) c.aerial(U, y);
    },
  ),
  T(
    'irimoya',
    '歇山顶大宅',
    'showa',
    {
      w: [10.5, 19],
      d: [13, 24],
      floors: [1, 2],
      int: [0.35, 1],
      zones: { RES_LOW: 0.22, SUBURB: 0.4, HILLSIDE: 0.35, HERITAGE: 0.12, FARM: 0.6 },
    },
    (c) => {
      const s = c.s,
        r = c.r;
      s.roof = K.vary(r, r.pick(TILES.slice(0, 5)), 0.04);
      s.up = { hex: K.vary(r, r.pick([0xf4f1ea, 0xf0e6d2, 0xf6efdc, 0xe9d9c3]), 0.03), mat: M.PLASTER };
      s.low = r.chance(0.6) ? { hex: r.pick([0xb98a5e, 0xa87f58, 0x9f7a56]), mat: M.WOOD } : s.up;
      s.at = FL + 1;
      s.door = 0x8f6a4a;
      s.trim = r.pick([0x9c8878, 0xf0ece2]);
      s.ground = r.pick(['gravel', 'gravel', 'grass']);
      c.fence = { kind: r.pick(['plaster', 'plaster', 'hedge', 'stone', 'bamboo']), h: undefined };
      if (c.fence.kind === 'stone') c.fence.h = 0.9;
      c.green = { trees: r.i(2, 3), shrubs: 6, tree: r.pick(['niwaki', undefined]) };
      const S = c.site({ modes: ['side', 'none', 'none'], maxW: 12.5, maxD: 9.4, minW: 7, front: [2.6, 4.6] }),
        { E } = S,
        n = c.b.floors,
        right = r.chance(0.5),
        dx = right ? E.x1 - 1.6 : E.x0 + 1.6,
        O = c.box(E.x0, E.z0, E.x1, E.z1, 0, eave(1), { at: FL + 1, far: n > 1 ? 0 : 1.6 });
      if (n > 1) {
        const g = r.f(1.3, 1.7),
          U = c.box(E.x0 + g, E.z0 + g * 0.8, E.x1 - g, E.z1 - g, eave(1), eave(2) - 0.2, { low: s.up, far: 1 });
        c.skirt(O, U, eave(1), 0.44 * g, { over: 0.75 });
        c.irimoya(U, eave(2) - 0.2, r.f(0.5, 0.6), { eo: 0.75 });
      } else c.irimoya(O, eave(1), r.f(0.5, 0.62), { eo: 0.95, g: r.f(0.38, 0.5) });
      c.entry(O, 'f', dx, { kind: 'none', door: 'lattice', d: 1.1 });
      veranda(c, O, right ? E.x0 + 0.4 : E.x0 + 3, right ? E.x1 - 3 : E.x1 - 0.4);
      if (r.chance(0.65) && c.F > -0.3) roofGate(c);
    },
  ),
  T(
    'engawa',
    '缘侧木造平房',
    'old',
    {
      w: [8, 19.5],
      d: [10, 22],
      floors: [1, 1],
      int: [0, 0.6],
      zones: { RES_LOW: 0.35, SUBURB: 0.3, HILLSIDE: 0.4, OLDTOWN: 0.2, HERITAGE: 0.15, POOR: 0.15, FARM: 0.8 },
    },
    (c) => {
      const S = c.site({ modes: ['side', 'none', 'none'], maxW: 11, maxD: 7.6, minW: 5.6, front: [2, 4.5] }),
        { E } = S,
        r = c.r,
        d = 1.15,
        right = r.chance(0.5),
        wy = 3.85,
        k = r.f(0.48, 0.58),
        A = c.box(E.x0, E.z0, E.x1, E.z1 - d, 0, wy, { at: FL + 1.9, win: { f: null }, far: 0.9 }),
        ex = right ? [E.x0, E.x1 - 2.6] : [E.x0 + 2.6, E.x1];
      const V = c.box(ex[0], E.z1 - d, ex[1], E.z1, 0, 2.62, {
        win: { f: null },
        low: { hex: c.s.low.hex, mat: M.WOOD },
        up: { hex: c.s.low.hex, mat: M.WOOD },
      });
      c.pent(V, 2.62, 0.3, 'b', { eo: 0.5, free: right ? [1, 1] : [1, 1] });
      veranda(c, V, ex[0] + 0.12, ex[1] - 0.12);
      const y = c.gable(A, wy, k, { eo: 0.6, vo: 0.45 });
      c.entry(A, 'f', right ? E.x1 - 1.3 : E.x0 + 1.3, { kind: 'gable', d: 1.35, door: 'lattice' });
      c.aerial(A, y);
      if (S.mode === 'none' && c.X - E.x1 > 1.9) {
        const L = c.box(E.x1, E.z0 + 0.3, E.x1 + 1.4, E.z0 + 3.1, 0, 2.5, {
          up: { hex: 0x9fb0a8, mat: M.CORRUGATED },
          low: { hex: 0x9fb0a8, mat: M.CORRUGATED },
          win: { f: null },
        });
        c.pent(L, 2.5, 0.28, 'l', {
          eo: 0.2,
          hex: 0x8a9aa6,
          mat: M.ROOF_METAL,
          paint: { hex: 0x9fb0a8, mat: M.CORRUGATED },
        });
      }
      c.green = { trees: 2, tree: r.pick(['persimmon', 'niwaki', undefined]), shrubs: 5, pots: r.i(1, 4) };
    },
  ),
  T(
    'showa_narrow',
    '昭和窄木楼',
    'showa',
    {
      w: [5.4, 9.2],
      d: [9, 18],
      int: [0, 0.5],
      zones: { RES_LOW: 0.7, OLDTOWN: 0.4, POOR: 0.35, RES_MID: 0.5, HILLSIDE: 0.35, MIXED: 0.06 },
    },
    (c) => {
      const r = c.r,
        s = c.s,
        tin = { hex: K.vary(r, r.pick([0x9fb4c4, 0xb9a48c, 0x8fa89c, 0xc3b8a6, 0x8fa3b8]), 0.05), mat: M.CORRUGATED };
      if (r.chance(0.5)) s.low = tin;
      s.rails = true;
      s.at = eave(1);
      const S = c.site({
          modes: c.w < 7 ? ['none'] : ['none', 'none', 'corner'],
          maxW: 7.4,
          maxD: 9.5,
          front: [1, 1.9],
          gap: Math.max(0.48, Math.min(0.6, c.w * 0.08)),
        }),
        { E } = S,
        B = c.body(S, { ext: 0.75, p: [0.9, 1.5] }),
        low = B.low[0]?.high === 'b' && r.chance(0.35) ? 'deck' : 'pent',
        { A } = c.stack(B, 2, { low, k: 0.36, rail: 'bars', balc: 0.7, o: { far: 0.8 } });
      const ax = E.x1 - E.x0 < 6.2 || r.chance(0.7) ? 'z' : 'x',
        y = c.gable(A, eave(2), r.f(0.38, 0.52), { axis: ax, eo: 0.42, vo: 0.35, paint: r.chance(0.4) ? tin : s.up });
      c.aerial(A, y, ax);
      c.fence = r.chance(0.55) ? { none: true } : { kind: r.pick(['block', 'metal', 'block']) };
      c.green = { trees: r.i(0, 1), shrubs: 2, pots: r.i(4, 7) };
    },
  ),
  T(
    'cross_gable',
    '丁字双坡郊区宅',
    'heisei',
    { w: [8.4, 17], d: [10.4, 22], int: [0.3, 1], zones: { RES_LOW: 1, SUBURB: 1, RES_MID: 0.3, HILLSIDE: 0.45 } },
    (c) => {
      const S = c.site({ modes: ['corner', 'side', 'across', 'none'], maxW: 9.6, maxD: 9, minW: 6.4 }),
        { E } = S,
        r = c.r,
        cor = S.mode === 'corner',
        ww = Math.max(2.9, (E.x1 - E.x0) * r.f(0.42, 0.55)),
        wx = cor ? Math.max(S.nx, E.x1 - 5.2) : E.x1 - ww,
        zA = cor ? S.nz : Math.max(E.z0 + 3.6, E.z1 - r.f(1.3, 2.6)),
        kA = r.f(0.45, 0.62),
        D = zA - E.z0,
        right = r.chance(0.5) && !cor;
      const x0 = right ? E.x0 : wx,
        x1 = right ? E.x0 + ww : E.x1;
      const A = c.box(E.x0, E.z0, E.x1, zA, 0, eave(2), { far: 0.9 }),
        B = c.box(x0, zA, x1, E.z1, 0, eave(2), { up: r.chance(0.4) ? c.s.low : undefined, far: 0.6 }),
        kB = Math.min(kA * 1.15, (kA * D * 0.92) / (x1 - x0)),
        y = c.gable(A, eave(2), kA, { solar: r.chance(0.16) ? 0.45 : 0, eo: 0.5 });
      wingRoof(c, B, eave(2), kB, zA, kA, { paint: B.o?.up ?? c.s.up });
      const gapL = right ? E.x1 - x1 : x0 - E.x0;
      if (cor || gapL < 2) {
        c.entry(B, 'f', clamp(x0 + 1.1, x0 + 0.95, x1 - 0.95));
        if (gapL > 1.6) c.balcony(A, 'f', E.x0 + 0.15, x0 - 0.1, 1, { depth: 1.05 });
      } else {
        const a = right ? x1 : E.x0,
          b = right ? E.x1 : x0;
        c.entry(A, 'f', S.mode === 'across' ? clamp(S.px1 + 1.1, a + 0.95, b - 0.95) : (a + b) / 2, {
          kind: 'none',
          d: Math.min(1.1, E.z1 - zA),
        });
        c.balcony(A, 'f', a + 0.1, b - 0.1, 1, { depth: Math.min(1.25, E.z1 - zA - 0.1) });
        c.bay(B, 'f', (x0 + x1) / 2);
      }
    },
  ),
  T(
    'shed_roof',
    '单坡屋顶新宅',
    'reiwa',
    {
      w: [7, 16],
      d: [10, 20],
      int: [0.35, 1],
      zones: { RES_LOW: 0.8, SUBURB: 0.7, RES_MID: 0.4, HILLSIDE: 0.5, MIXED: 0.06 },
    },
    (c) => {
      const S = c.site({ maxW: 9, maxD: 8.6 }),
        B = c.body(S, { ext: 0.45 }),
        r = c.r,
        hi = r.pick(['b', 'l', 'r', 'f', 'b']),
        { A } = c.stack(B, 2, { low: r.chance(0.65) ? 'deck' : 'pent', k: 0.2, balc: 0.7, o: { far: 0.7 } }),
        run = 'lr'.includes(hi) ? A.x1 - A.x0 : A.z1 - A.z0;
      c.shed(A, eave(2), Math.min(r.f(0.16, 0.34), 2.1 / run), {
        high: hi,
        eo: r.f(0.3, 0.6),
        solar: r.chance(0.5) ? r.f(0.6, 0.95) : 0,
        glass: r.chance(0.6),
      });
    },
  ),
  T(
    'twin_shed',
    '错坡高窗住宅',
    ['reiwa', 'heisei'],
    { w: [7.4, 16], d: [11, 20], int: [0.35, 1], zones: { RES_LOW: 0.55, SUBURB: 0.6, RES_MID: 0.3, HILLSIDE: 0.4 } },
    (c) => {
      const S = c.site({ maxW: 9, maxD: 9, modes: ['side', 'across', 'none', 'corner'] }),
        { E } = S,
        r = c.r,
        cor = S.mode === 'corner',
        x0 = cor ? S.nx : E.x0,
        zm = lerp(E.z0, E.z1, r.f(0.42, 0.58)),
        k1 = r.f(0.2, 0.32),
        d1 = E.z1 - zm,
        d2 = zm - E.z0,
        H1 = eave(2) + k1 * d1,
        k2 = (H1 - eave(2) + 0.95) / d2,
        dx = S.mode === 'across' ? clamp(S.px1 + 1.1, x0 + 1, E.x1 - 1) : x0 + 1.15,
        A = c.box(x0, zm, E.x1, E.z1, 0, eave(2), { far: 0.5 }),
        R = c.box(x0, E.z0, E.x1, zm, 0, eave(2), { far: 0.9, up: r.chance(0.5) ? c.s.low : undefined });
      c.shed(A, eave(2), k1, { high: 'b', ho: -0.02, solar: r.chance(0.45) ? 0.7 : 0 });
      c.shed(R, eave(2), k2, { high: 'f', glass: true, ho: 0.3, paint: R.o?.up });
      if (cor && x0 - E.x0 > 1 && S.nz - E.z0 > 1.4) {
        const L = c.box(E.x0, E.z0, x0, S.nz, 0, eave(1), { up: c.s.low });
        if (S.nz <= zm || r.chance(0.6)) c.deckOn(L, { ...R, z1: Math.max(zm, S.nz) }, 'r');
        else c.pent(L, eave(1), 0.3, 'r');
      }
      const wide = E.x1 - x0 - 2.5 > 2.1;
      c.entry(A, 'f', dx, wide ? {} : { kind: 'none' });
      if (r.chance(0.75)) c.balcony(A, 'f', wide ? dx + 1.25 : x0 + 0.12, E.x1 - 0.12, 1, { depth: r.f(0.9, 1.2) });
    },
  ),
  T(
    'narrow3',
    '三层狭地住宅',
    ['reiwa', 'heisei', 'heisei', 'showa'],
    {
      w: [5.2, 9.6],
      d: [9.5, 19],
      floors: [3, 3],
      int: [0.25, 1],
      zones: { RES_LOW: 0.55, RES_MID: 1, HILLSIDE: 0.3, MIXED: 0.12, OLDTOWN: 0.1 },
    },
    (c) => {
      const S = c.site({ modes: ['none'], maxW: 6.6, maxD: 10.5, front: [1.15, 1.9], gap: 0.5 }),
        { E } = S,
        r = c.r,
        s = c.s,
        W = E.x1 - E.x0,
        gx = [E.x0 + 0.2, E.x0 + 0.2 + Math.min(2.7, W - 1.75)],
        set = r.chance(0.55),
        n = 3;
      s.shut = false;
      s.at = r.pick([eave(1), eave(2)]);
      c.trueGarage = { x0: gx[0], x1: gx[1], z0: E.z1 };
      c.noCarport = true;
      const A = c.box(E.x0, E.z0, E.x1, E.z1, 0, eave(set ? 2 : n));
      c.garage(A, gx[0], gx[1], c.F < -0.3 ? c.F : 0, { kind: r.pick(['garage', 'roller']) });
      c.path = null;
      const ex = Math.min((gx[1] + E.x1) / 2 + 0.08, E.x1 - 0.8);
      c.entry(A, 'f', ex, { kind: 'none', d: 0.8, over: true, fit: 2 * (ex - gx[1] - 0.13) });
      let U = A;
      if (set) {
        const dz = r.f(1.1, 1.8),
          ds = { x0: E.x0, x1: E.x1, z0: E.z1 - dz, z1: E.z1, y0: 0, y1: eave(2) };
        U = c.box(E.x0, E.z0, E.x1, E.z1 - dz, eave(2), eave(3), { low: s.up, far: 0.4 });
        c.deck(ds, eave(2), 'lfr', { kind: r.pick(['wall', 'slats', 'glass', 'panel']), hex: s.up.hex });
        const F = c.wall(U, 'f');
        c.window(F, F.L * 0.5, eave(2) + 0.1, Math.min(2.4, W - 1), 1.98, { sill: false, balcony: true }, true);
      }
      if (r.chance(0.8))
        c.balcony(A, 'f', E.x0 + 0.1, r.chance(0.6) ? E.x1 - 0.1 : lerp(E.x0, E.x1, 0.62), 1, {
          depth: r.f(0.7, 0.95),
        });
      const roof = r.pick(['shed', 'gz', 'flat', 'hip', 'gx']),
        y = eave(3);
      if (roof === 'shed') c.shed(U, y, 0.18, { high: r.pick(['b', 'l', 'r', 'f']), eo: 0.25, vo: 0.2 });
      else if (roof === 'flat') c.flat(U, y, { h: 0.5 });
      else if (roof === 'hip') c.hip(U, y, 0.36, { eo: 0.35 });
      else c.gable(U, y, r.f(0.36, 0.7), { axis: roof[1], eo: 0.3, vo: 0.25 });
      c.green = { trees: 0, shrubs: 2, pots: r.i(1, 4) };
      c.fence = { none: r.chance(0.6), kind: 'block' };
    },
  ),
  T(
    'flat_prefab',
    '平顶预制板宅',
    'showa',
    {
      w: [7.5, 16],
      d: [10, 21],
      floors: [2, 3],
      int: [0.15, 0.8],
      zones: { RES_LOW: 0.4, SUBURB: 0.4, RES_MID: 0.6, HILLSIDE: 0.45 },
    },
    (c) => {
      const r = c.r,
        s = c.s;
      s.up = {
        hex: K.vary(r, r.pick([0xe3e8ec, 0xf4f1ea, 0xe9e0d0, 0xd8e2dc, 0xf2e4d0]), 0.03),
        mat: r.pick([M.METAL_PANEL, M.CONCRETE, M.PLASTER]),
      };
      s.low = r.chance(0.5) ? s.up : { hex: K.vary(r, r.pick(DEEP), 0.04), mat: M.METAL_PANEL };
      s.belt = true;
      s.trim = r.pick([0xf6f4ee, 0x8fa3b8, 0xc98f78, 0x9c8878]);
      s.at = eave(1);
      s.hood = r.chance(0.6);
      const S = c.site({ maxW: 9, maxD: 8.6 }),
        B = c.body(S, { ext: 0.35 }),
        n = c.b.floors,
        { A } = c.stack(B, n, {
          low: 'deck',
          rail: r.pick(['bars', 'wall', 'panel']),
          kind: 'slab',
          balc: 0.85,
          o: { far: 0.4 },
        }),
        y = eave(n),
        k = r.pick(['eaves', 'rail', 'curb']);
      if (k === 'eaves') {
        const w = c.W(A),
          o = r.f(0.35, 0.6);
        c.q.push(() => {
          c.mb.use(s.trim, M.PLASTER).box(w.x0 - o, y - 0.02, w.z0 - o, w.x1 + o, y + 0.24, w.z1 + o, 'xXyzZ');
          c.mb.use(0xc3ccd2, M.ROOF_FLAT).box(w.x0 - o, y, w.z0 - o, w.x1 + o, y + 0.24, w.z1 + o, 'Y');
        });
      } else c.flat(A, y, k === 'rail' ? { kind: 'rail', h: 1.1, rail: 'bars', hex: s.up.hex } : { h: 0.45 });
      const w = c.W(A),
        yt = y + (k === 'eaves' ? 0.24 : 0),
        lf = r.chance(0.5),
        sol = r.chance(0.3),
        rr = c.sub('roof');
      c.q.push(() => {
        if (sol) K.solarArray(c.mb, w.x0 + 1, w.z0 + 1, w.x1 - 1, w.z0 + 2.8, yt, {}, c.lod);
        if (lf) K.laundryFrame(c.mb, w.x0 + 1, w.x0 + 3.4, w.z1 - 1.4, yt, rr, c.lod);
        K.antenna(c.mb, w.x1 - 0.8, w.z0 + 0.7, yt, { h: 2.6 }, c.lod);
      });
    },
  ),
  T(
    'two_family',
    '二世代住宅',
    ['heisei', 'heisei', 'reiwa', 'showa'],
    {
      w: [9.6, 19],
      d: [11.5, 22],
      int: [0.25, 0.95],
      zones: { RES_LOW: 0.45, SUBURB: 0.5, RES_MID: 0.35, HILLSIDE: 0.25 },
    },
    (c) => {
      const S = c.site({
          modes: ['across', 'none', 'side', 'across'],
          maxW: 12,
          maxD: 9.6,
          minW: 7,
          front: [1.6, 2.4],
        }),
        { E } = S,
        r = c.r,
        n = Math.max(2, c.b.floors),
        stair = E.z1 - E.z0 > 6.4 && E.x1 - E.x0 > 7.4;
      if (stair) E.x1 -= 1.15;
      const y2 = eave(1) + 0.02,
        A = c.box(E.x0, E.z0, E.x1, E.z1, 0, eave(n), { far: 0.8, win: { r: stair ? 's' : 's' } }),
        dx = S.mode === 'across' ? clamp(S.px1 + 1.1, E.x0 + 1, E.x1 - 1) : E.x0 + 1.3;
      if (stair) {
        const m = Math.ceil(y2 / 0.185),
          run = m * 0.27,
          z = E.z1 - 0.1,
          zt = z - run,
          x = E.x1 + 0.52,
          F = c.wall(A, 'r'),
          u = [c.along(F, z + 0.2), c.along(F, zt - 1.25)].sort((a, b) => a - b);
        c.keep.push(c.room(F, u[0], u[1], 0, y2 + 2.6, 1.1));
        c.ground({ x0: E.x1, x1: E.x1 + 1.1, z0: zt - 1.25, z1: z + 0.7 });
        const doorAt = c.along(F, zt - 0.6),
          hex = r.pick([0x8b99a8, 0xf4f4f0, 0x7d6e60]);
        c.gates.push({ x0: E.x1, x1: E.x1 + 1.05 });
        c.areas.push({ x0: E.x1, x1: E.x1 + 1.05, z0: z, z1: c.Z, kind: 'paving' });
        c.q.push(() => {
          const { mb, lod } = c;
          if (lod > 1) return;
          K.straightStair(
            mb,
            x * c.m,
            z,
            0,
            y2,
            { w: 0.9, n: m, tread: 0.27, hex: 0xc9cfd2, rail: 'both', railHex: hex, back: false },
            lod,
          );
          const l = { x0: E.x1 + 0.02, x1: E.x1 + 1.02, z0: zt - 1.2, z1: zt },
            w = c.W(l);
          mb.use(0xc9cfd2, M.CONCRETE).box(w.x0, y2 - 0.16, w.z0, w.x1, y2, w.z1, 'xXyYzZ');
          mb.use(hex, M.PLAIN);
          if (!lod) {
            const e = c.m > 0 ? w.x1 - 0.06 : w.x0 + 0.06,
              i = c.m > 0 ? w.x0 + 0.03 : w.x1 - 0.03;
            mb.cbox(e, 0, w.z0 + 0.08, 0.1, y2 - 0.16, 0.1, 'xXzZ');
            K.railing(
              mb,
              [
                [e, w.z1 - 0.03],
                [e, w.z0 + 0.06],
                [i, w.z0 + 0.06],
              ],
              y2,
              { kind: 'bars', hex },
              lod,
            );
          }
          c.on(F, () => {
            K.door(
              mb,
              doorAt,
              y2,
              0,
              0.88,
              2.05,
              { kind: 'flat', hex: c.s.door, lamp: true, canopy: 0.8, canopyHex: c.s.trim },
              lod,
            );
          });
        });
        c.entry(A, 'f', dx);
        if (r.chance(0.8)) {
          if (E.x1 - dx > 3.4) c.balcony(A, 'f', dx + 1.3, E.x1 - 0.15, 1, { depth: 1.2 });
          else c.balcony(A, 'f', E.x0 + 0.15, dx - 1.25, 1, { depth: 1.2 });
        }
      } else {
        c.entry(A, 'f', dx, { kind: 'slab', w: 0.92 });
        const x2 = dx + 2.15 < E.x1 - 0.9 ? dx + 2.15 : E.x0 + 0.95;
        if (Math.abs(x2 - dx) > 2 && !(S.mode === 'across' && x2 < S.px1))
          c.entry(A, 'f', x2, { kind: 'slab', path: false, w: 0.92 });
        if (n > 1) c.balcony(A, 'f', E.x0 + 0.15, E.x1 - 0.15, n - 1, { depth: 1.05 });
      }
      const y = r.chance(0.5)
        ? c.hip(A, eave(n), r.f(0.36, 0.5), { solar: r.chance(0.3) ? 0.8 : 0 })
        : c.gable(A, eave(n), r.f(0.36, 0.52), { axis: 'x', solar: r.chance(0.3) ? 0.7 : 0 });
      if (r.chance(0.4)) c.aerial(A, y);
    },
  ),
  T(
    'workshop',
    '前店后厂作坊宅',
    'showa',
    {
      w: [8, 19],
      d: [11, 22],
      int: [0, 0.6],
      zones: { RES_LOW: 0.22, SUBURB: 0.12, RES_MID: 0.35, OLDTOWN: 0.12, POOR: 0.1, HILLSIDE: 0.08, INDUSTRIAL: 0.05 },
    },
    (c) => {
      const r = c.r,
        s = c.s,
        tin = K.vary(r, r.pick([0x9fb4c4, 0xb9c8c0, 0xc9bda8, 0x8fa3b8, 0xd3dade, 0x9db8a6]), 0.05);
      s.low = { hex: tin, mat: M.CORRUGATED };
      s.at = eave(1);
      s.ground = 'concrete';
      if (r.chance(0.5)) {
        s.rmat = M.ROOF_METAL;
        s.roof = K.vary(r, r.pick(METALS), 0.05);
        s.th = 0.12;
      }
      const { X, Z } = c,
        g = 0.55,
        E = { x0: -X + g, x1: X - g, z0: -Z + 0.8, z1: Z - Math.max(1.6, Math.min(c.d * 0.3, r.f(2.6, 5.2))) },
        W = E.x1 - E.x0;
      if (W > 11) E.x1 -= W - 11;
      if (E.z1 - E.z0 > 11) E.z0 = E.z1 - 11;
      const dU = Math.min(E.z1 - E.z0, r.f(5, 6.6)),
        at = r.chance(0.5) ? E.z1 : E.z0 + dU,
        u = { x0: E.x0, x1: r.chance(0.6) ? E.x1 : E.x0 + (E.x1 - E.x0) * 0.68, z0: at - dU, z1: at },
        dw = Math.min(3.4, E.x1 - E.x0 - 3.2),
        L = c.box(E.x0, E.z0, E.x1, E.z1, 0, eave(1) + 0.15, { up: s.low, low: s.low, win: { f: null } }),
        U = c.box(u.x0, u.z0, u.x1, u.z1, eave(1) + 0.15, eave(2) + 0.1, { low: s.up, far: 0.7 });
      c.garage(L, E.x0 + 0.35, E.x0 + 0.35 + dw, 0, { kind: 'roller', h: 2.55 });
      c.extraGate = false;
      c.fence = { none: true };
      c.entry(L, 'f', E.x1 - 1.05, { kind: 'slab', d: 0.9, path: false, door: 'panel' });
      const F = c.wall(L, 'f'),
        rr = c.sub('work'),
        xm = E.x0 + 0.35 + dw / 2;
      c.gates = [{ x0: E.x0, x1: E.x1 }];
      c.q.push(() => {
        const { mb, lod } = c;
        mb.use(0xb9c0c4, M.ROOF_FLAT);
        for (const q of L ? c.boxes.find((b) => b.plan === L).roofs : [])
          mb.box(q.x0, L.y1, q.z0, q.x1, L.y1, q.z1, 'Y');
        if (lod > 1) return;
        c.on(F, () =>
          K.fasciaSign(
            mb,
            c.along(F, xm),
            2.82,
            0,
            Math.min(2.4, dw),
            0.5,
            { group: 'industry', hex: 0xf4f1ea, d: c.signDepth(F, 0.14) },
            rr,
            lod,
          ),
        );
      });
      c.solid.push(c.W({ x0: E.x0, x1: E.x1, z0: E.z1, z1: Z }));
      if (E.z1 < Z - 3.7)
        c.q.push(
          () =>
            c.lod < 2 &&
            rr.chance(0.8) &&
            K.prop(
              c.mb,
              rr.pick(['truck_kei', 'truck_kei', 'van_delivery', 'car_kei']),
              xm * c.m,
              0,
              E.z1 + 2.05,
              rr.chance(0.5) ? 0 : Math.PI,
              1,
              rr.i(1, 999),
            ),
        );
      c.q.push(() => {
        if (c.lod) return;
        const { mb } = c,
          x = E.x0 + dw + 0.75,
          a = rr.i(0, 2),
          z = E.z1;
        if (E.x1 - x < 3.2) return;
        if (a === 0)
          for (let i = 0; i < 3; i++) {
            mb.use(rr.pick([0x5b86b4, 0xb5614c, 0xd3b04c]), M.PLAIN)
              .cyl((x + i * 0.31 * 2) * c.m, 0, z + 0.36, 0.28, 0.88, 10)
              .cyl((x + i * 0.62) * c.m, 0.4, z + 0.36, 0.295, 0.05, 10, { capBottom: true });
          }
        else if (a === 1)
          for (let i = 0; i < 5; i++) {
            mb.use(0xc79a6c, M.WOOD).cbox((x + 0.5) * c.m, i * 0.15, z + 0.62, 1.1, 0.11, 1.05, 'xXyYzZ');
          }
        else {
          mb.use(0x8b99a8, M.PLAIN);
          for (let i = 0; i < 5; i++)
            K.beam(
              mb,
              [(x + 0.1 + i * 0.13) * c.m, 0.06, z + 0.75],
              [(x + 0.2 + i * 0.13) * c.m, 2.6, z + 0.1],
              0.07,
              0.07,
            );
        }
      });
      if (u.z1 === E.z1 || r.chance(0.5)) c.balcony(U, 'f', u.x0 + 0.3, u.x1 - 0.3, 1, { depth: 1, kind: 'bars' });
      c.gable(U, eave(2) + 0.1, r.f(0.34, 0.48), { axis: r.pick(['x', 'z']), eo: 0.4, vo: 0.3 });
      c.green = { trees: 0, shrubs: 1, pots: r.i(2, 5) };
    },
  ),
  T(
    'shop',
    '街角小店住宅',
    ['showa', 'heisei', 'west', 'showa'],
    {
      w: [6, 15],
      d: [10, 21],
      int: [0.1, 0.95],
      zones: { RES_LOW: 0.2, SUBURB: 0.14, RES_MID: 0.55, HILLSIDE: 0.1, OLDTOWN: 0.1 },
      slope: false,
    },
    (c) => {
      const { X, Z } = c,
        r = c.r,
        s = c.s,
        g = 0.5,
        E = { x0: -X + g, x1: X - g, z0: -Z + 0.8, z1: Z - r.f(1.1, 1.7) },
        lot = E.x1 - E.x0;
      if (lot > 9.5) E.x1 = E.x0 + r.f(8, 9.5);
      if (E.z1 - E.z0 > 11) E.z0 = E.z1 - r.f(8.5, 11);
      const f = r.f(0.9, 1.6),
        home = 1.95,
        W = E.x1 - E.x0,
        back = r.chance(0.55),
        balc = !back && r.chance(0.6),
        trade = r.pick([
          ['shop', 'open', 11],
          ['shop', 'cafe', 9],
          ['shop', 'cafe', 22],
          ['shop', 'glass', 2],
          ['shop', 'glass', 28],
          ['shop', 'glass', 8],
          ['shop', 'glass', 14],
          ['shop', 'glass', 16],
          ['old', 'old', undefined],
          ['old', 'old', undefined],
          ['office', 'glass', 60],
          ['office', 'glass', 67],
          ['food', 'restaurant', 41],
          ['food', 'restaurant', 48],
          ['shop', 'glass', 1],
        ]);
      const L = c.box(E.x0, E.z0, E.x1, E.z1, 0, eave(1), { win: { f: null }, bare: true, up: s.low, shop: [] }),
        rec = c.boxes[c.boxes.length - 1],
        U = c.box(E.x0, E.z0, E.x1, back ? E.z1 - f : E.z1, eave(1), eave(2), { low: s.up, far: 0.7 }),
        xs = E.x1 - home,
        w0 = E.x0 * c.m,
        a = c.m > 0 ? [xs - E.x0, W] : [0, home];
      rec.o.shop = [a];
      c.shopfront = E.z1 - 0.2;
      c.path = null;
      void w0;
      const F = c.wall(L, 'f'),
        rr = c.sub('shop'),
        u0 = Math.min(c.along(F, E.x0), c.along(F, xs)),
        u1 = Math.max(c.along(F, E.x0), c.along(F, xs));
      c.keep.push(c.room(F, u0, u1, 0, eave(1), 1.2));
      const blade = !back && !balc && rr.chance(0.7);
      if (blade)
        for (const u of [u0 + 0.2, u1 - 0.2]) c.keep.push(c.room(F, u - 0.35, u + 0.35, eave(1) - 0.6, eave(2), 1.1));
      c.entry(L, 'f', E.x1 - home / 2, { kind: 'none', d: 0.75, path: false, w: 0.9 });
      c.solid.push(c.W({ x0: -X, x1: X, z0: E.z1, z1: Z }));
      c.extraGate = false;
      if (c.F < -0.3) c.gates.push({ x0: Math.min(E.x0, xs) + 0.5, x1: Math.max(E.x0, xs) - 0.5, z0: E.z1, z1: Z });
      s.ground = r.pick(['paving', 'concrete', 'gravel']);
      c.areas.push({ x0: -X, x1: X, z0: E.z1, z1: Z, kind: r.pick(['paving', 'brick', 'stone', 'setts']) });
      c.q.push(() =>
        c.on(F, () =>
          K.shopFront(
            c.mb,
            u0,
            u1,
            0,
            0,
            eave(1),
            {
              group: trade[0],
              kind: trade[1],
              goods: trade[1] === 'cafe' && Z - E.z1 < 1.6 ? false : undefined,
              slot: trade[2],
              front: Z - E.z1 - 0.45,
              hex: s.low.hex,
              blade,
            },
            rr,
            c.lod,
          ),
        ),
      );
      if (back)
        c.pent(L.z1 - U.z1 > 0.1 ? { x0: E.x0, x1: E.x1, z0: U.z1, z1: E.z1 } : L, eave(1), 0.36, 'b', { eo: 0.3 });
      else if (balc) c.balcony(U, 'f', E.x0 + 0.05, E.x1 - 0.05, 1, { depth: 0.85, th: 0.24 });
      const y = eave(2),
        k = r.next();
      if (k < 0.4) c.gable(U, y, r.f(0.4, 0.55), { axis: along(c, U, 0.4), eo: 0.42, vo: 0.32 });
      else if (k < 0.7) c.hip(U, y, r.f(0.4, 0.5), { eo: 0.45 });
      else if (k < 0.88) c.flat(U, y, { kind: r.pick(['coping', 'cornice']), h: 0.8 });
      else c.shed(U, y, 0.16, { high: 'f', eo: 0.3 });
      if (X - E.x1 > 1.7 && r.chance(0.7))
        c.q.push(
          () =>
            c.lod < 2 &&
            K.prop(
              c.mb,
              rr.pick(['vending_machine', 'vending_blue', 'vending_old']),
              (E.x1 + 0.75) * c.m,
              0,
              E.z1 - 0.62,
              0,
              1,
              3,
            ),
        );
      c.green = { trees: r.i(0, 1), shrubs: 2, pots: 3 };
    },
  ),
  T(
    'western',
    '洋风橙瓦宅',
    'west',
    { w: [8, 17], d: [10.5, 22], int: [0.4, 1], zones: { RES_LOW: 0.6, SUBURB: 0.65, HILLSIDE: 0.6, RES_MID: 0.12 } },
    (c) => {
      const S = c.site({ maxW: 9.6, maxD: 8.8, front: [1.6, 3] }),
        r = c.r,
        B = c.body(S, { ext: 0.5 }),
        { A, front, dx } = c.stack(B, 2, {
          low: r.chance(0.7) ? 'deck' : 'pent',
          rail: r.pick(['bars', 'wall', 'bars']),
          kind: r.pick(['gable', 'slab', 'gable']),
          k: 0.36,
          balc: 0.45,
          o: { far: 0.8 },
        }),
        hip = r.chance(0.55),
        y = eave(2),
        ax = along(c, A),
        k = r.f(0.42, 0.6);
      if (hip) c.hip(A, y, k, { eo: 0.5 });
      else c.gable(A, y, k, { axis: ax, eo: 0.42, vo: 0.3 });
      const D = Math.min(A.x1 - A.x0, A.z1 - A.z0) / 2;
      if (r.chance(0.45)) stack(c, lerp(A.x0, A.x1, r.pick([0.22, 0.78])), A.z0 + 1.1, y + 0.2, y + k * D + 0.75);
      c.bay(front, 'f', dx < (front.x0 + front.x1) / 2 ? front.x1 - 1.4 : front.x0 + 1.4, { kind: 'canted' });
      c.green = { trees: r.i(1, 3), shrubs: 6, tree: r.pick([undefined, 'column', 'round']) };
    },
  ),
  T(
    'gambrel',
    '折线屋顶谷仓宅',
    ['west', 'heisei'],
    {
      w: [7.4, 16],
      d: [10.5, 21],
      int: [0.25, 0.95],
      zones: { RES_LOW: 0.4, SUBURB: 0.55, HILLSIDE: 0.4, RES_MID: 0.12, FARM: 0.2 },
    },
    (c) => {
      const S = c.site({ maxW: 8.8, maxD: 8.4, modes: ['side', 'corner', 'none', 'across'] }),
        r = c.r,
        { E } = S,
        cor = S.mode === 'corner',
        q = cor ? { x0: S.nz - E.z0 >= 5 ? E.x0 : S.nx, x1: E.x1, z0: E.z0, z1: S.nz - E.z0 >= 5 ? S.nz : E.z1 } : E,
        ax = r.chance(0.55) ? 'z' : 'x',
        y = eave(1) + 0.1;
      c.s.rmat = M.ROOF_SHINGLE;
      c.s.roof = K.vary(r, r.pick(SLATES.concat([0xb5614c, 0x5b86b4])), 0.05);
      const A = c.box(q.x0, q.z0, q.x1, q.z1, 0, y, { far: 2.6 }),
        dx = S.mode === 'across' ? clamp(S.px1 + 1.1, q.x0 + 1, q.x1 - 1) : q.x0 + 1.3,
        D = ax === 'z' ? q.x1 - q.x0 : q.z1 - q.z0,
        run = Math.min(1, D * 0.16);
      gambrel(c, A, y, { axis: ax, run, h: 2.2, k: r.f(0.34, 0.5), dormers: r.i(2, 3) });
      c.entry(A, 'f', dx, { kind: r.pick(['slab', 'glass', 'pent']) });
      for (const sd of ax === 'z' ? ['f', 'b'] : ['l', 'r']) {
        const F = c.wall(A, sd),
          n = F.L > 6 && r.chance(0.6) ? 2 : 1;
        for (let i = 0; i < n; i++)
          c.window(
            F,
            F.L * (n > 1 ? 0.33 + 0.34 * i : 0.5),
            y + 0.75,
            sd === 'f' ? 1.4 : 0.9,
            1.15,
            { trim: 0xf8f6f0 },
            true,
          );
        if (r.chance(0.5)) c.window(F, F.L / 2, y + 2.25, 0.6, 0.6, { kind: 'round', trim: 0xf8f6f0 }, true);
      }
      c.bay(A, 'f', q.x1 - 1.6);
      c.green = { trees: r.i(1, 2), shrubs: 5 };
    },
  ),
  T(
    'bungalow',
    '新式平房',
    ['heisei', 'reiwa', 'reiwa'],
    {
      w: [9.5, 19.5],
      d: [10.4, 22],
      floors: [1, 1],
      int: [0.12, 1],
      zones: { RES_LOW: 0.3, SUBURB: 0.55, HILLSIDE: 0.4, FARM: 0.4 },
    },
    (c) => {
      const S = c.site({
          modes: ['side', 'none', 'corner', 'across'],
          maxW: 13,
          maxD: 9.8,
          minW: 6,
          front: [1.8, 3.4],
        }),
        { E } = S,
        r = c.r,
        cor = S.mode === 'corner',
        k = r.f(0.32, 0.5),
        zA = cor ? S.nz : E.z1 - r.f(1.5, 2.6),
        y1 = eave(1) + 0.05,
        L = r.chance(0.6) || cor;
      c.s.at = r.pick([FL + 1, y1]);
      if (L && zA - E.z0 > 3.6) {
        const wx = cor ? S.nx : lerp(E.x0, E.x1, r.f(0.48, 0.62)),
          A = c.box(E.x0, E.z0, E.x1, zA, 0, y1, { far: 0.9 }),
          B = c.box(wx, zA, E.x1, E.z1, 0, y1, { far: 0.6, up: r.chance(0.4) ? c.s.low : undefined });
        c.gable(A, y1, k, { eo: 0.65, solar: r.chance(0.35) ? 0.4 : 0 });
        wingRoof(c, B, y1, Math.min(k, (k * (zA - E.z0) * 0.92) / (E.x1 - wx)), zA, k, { eo: 0.6 });
        if (cor) c.entry(B, 'f', wx + 1.15);
        else {
          c.entry(A, 'f', Math.max(wx - 1.05, S.mode === 'across' ? Math.min(S.px1 + 1.1, wx - 0.95) : -99), {
            kind: 'none',
            d: 0.9,
          });
          if (wx - 2.1 - E.x0 > 2) veranda(c, A, E.x0 + 0.25, wx - 2.1);
        }
      } else {
        const A = c.box(E.x0, E.z0, E.x1, E.z1, 0, y1, { far: 1 }),
          dx =
            S.mode === 'across'
              ? clamp(S.px1 + 1.1, E.x0 + 1, E.x1 - 1)
              : lerp(E.x0 + 1.2, E.x1 - 1.2, r.pick([0, 0.4])),
          t = r.pick(['hip', 'shed', 'gable']);
        if (t === 'hip') c.hip(A, y1, k, { eo: 0.75, solar: r.chance(0.4) ? 0.6 : 0 });
        else if (t === 'shed') c.shed(A, y1, 0.18, { high: 'f', eo: 0.6, glass: true, solar: 0 });
        else c.gable(A, y1, k, { eo: 0.7, solar: r.chance(0.4) ? 0.7 : 0 });
        c.entry(A, 'f', dx, { kind: t === 'shed' ? 'slab' : 'none', d: 0.95 });
        if (E.x1 - dx > 3.6) veranda(c, A, dx + 1.3, E.x1 - 0.4);
      }
      c.green = { trees: r.i(1, 3), shrubs: 6 };
    },
  ),
  T(
    'piloti',
    '架空车库住宅',
    ['reiwa', 'heisei', 'showa'],
    {
      w: [7.4, 14],
      d: [10.4, 20],
      floors: [2, 3],
      int: [0.3, 1],
      zones: { RES_LOW: 0.35, RES_MID: 0.5, SUBURB: 0.2, HILLSIDE: 0.55 },
    },
    (c) => {
      const { X, Z } = c,
        r = c.r,
        s = c.s,
        g = 0.6,
        E = { x0: -X + g, x1: Math.min(X - g, -X + g + 10), z0: -Z + 0.9, z1: Z - r.f(0.9, 1.5) },
        n = c.b.floors,
        W = E.x1 - E.x0,
        cars = W > 7.2 ? 2 : 1,
        pw = Math.min(cars * 2.65, W - 1.9),
        zc = Z - 5.7;
      if (E.z1 - E.z0 > 11.5) E.z0 = E.z1 - 11.5;
      if (zc - E.z0 < 2.8) E.z0 = Math.max(-Z + 0.6, zc - 2.8);
      const yb = eave(1) - 0.32,
        px = E.x0 + 0.12;
      c.park = { x0: px, x1: px + pw, z0: zc + 0.25, z1: Z, n: cars };
      c.noCarport = true;
      const A = c.box(E.x0, E.z0, E.x1, zc, 0, yb, { up: s.low, low: s.low }),
        U = c.box(E.x0, E.z0, E.x1, E.z1, yb, eave(n), { low: s.up, up: s.up, far: 0.4 }),
        core =
          r.chance(0.5) && W - pw > 2.2
            ? c.box(px + pw + 0.35, zc, E.x1, E.z1 - 1.2, 0, yb, { up: s.low, low: s.low, win: { f: null } })
            : null,
        dx = (px + pw + 0.3 + E.x1) / 2;
      c.entry(core ?? A, 'f', dx, { kind: 'none', d: core ? 0.95 : 1 });
      c.q.push(() => {
        const { mb, lod } = c,
          u = c.W({ x0: E.x0, x1: E.x1, z0: zc, z1: E.z1 }),
          hole = core && c.W(core);
        mb.use(0xe6e4dc, M.PLAIN);
        if (hole) {
          mb.box(u.x0, yb, u.z0, u.x1, yb, u.z1, 'y');
        } else mb.box(u.x0, yb, u.z0, u.x1, yb, u.z1, 'y');
        if (lod > 1) return;
        const col = r2.pick([0xf4f1ea, 0xb9c4cc, s.low.hex]),
          xs = core ? [E.x0 + 0.14] : [E.x0 + 0.14, E.x1 - 0.14];
        for (const x of cars > 1 && !core ? [...xs] : xs)
          for (const z of [E.z1 - 0.16])
            mb.use(col, M.PLASTER).cbox(
              x * c.m,
              x === xs[0] && c.F < -0.3 ? c.F : 0,
              z,
              0.24,
              yb - (x === xs[0] && c.F < -0.3 ? c.F : 0),
              0.24,
              'xXzZ',
            );
        if (!lod) {
          mb.use(0xfff0cc, M.EMISSIVE, 90);
          mb.box((dx - 0.2) * c.m - 0.2, yb - 0.03, zc + 1.2, (dx - 0.2) * c.m + 0.2, yb - 0.03, zc + 1.4, 'y');
        }
      });
      const r2 = c.sub('piloti');
      if (r.chance(0.65))
        c.balcony(U, 'f', E.x0 + (r.chance(0.5) ? 0.1 : W * 0.35), E.x1 - 0.1, n - 1, {
          depth: Math.min(0.9, Z - E.z1 - 0.1),
        });
      const y = eave(n),
        t = r.pick(['shed', 'flat', 'gable', 'hip', 'shed']);
      if (t === 'shed')
        c.shed(U, y, Math.min(0.2, 1.7 / W), { high: r.pick(['l', 'r', 'b']), solar: r.chance(0.5) ? 0.7 : 0 });
      else if (t === 'flat') c.flat(U, y, { h: 0.5 });
      else if (t === 'hip') c.hip(U, y, 0.4, { eo: 0.45 });
      else c.gable(U, y, r.f(0.36, 0.5), { axis: along(c, U), eo: 0.4 });
      c.green = { trees: 1, shrubs: 3, pots: 2 };
    },
  ),
  T(
    'pyramid',
    '攒尖顶方宅',
    ['heisei', 'showa', 'heisei'],
    {
      w: [7.6, 16],
      d: [10.4, 21],
      int: [0.25, 0.95],
      zones: { RES_LOW: 0.7, SUBURB: 0.7, RES_MID: 0.3, HILLSIDE: 0.4 },
    },
    (c) => {
      const S = c.site({ maxW: 8.4, maxD: 8.8 }),
        r = c.r,
        B = c.body(S, { ext: 0.7 }),
        u = B.up,
        w = u.x1 - u.x0,
        d = u.z1 - u.z0;
      if (w > d && w - d < 2.2 && !B.low.length) u.x1 = u.x0 + d;
      const k = r.f(0.42, 0.58),
        low = r.pick(['pent', 'pent', 'deck']),
        { A } = c.stack(B, 2, { low, k: 0.38, balc: 0.75, o: { far: 0.9 } });
      const y = c.hip(A, eave(2), k, { eo: r.f(0.5, 0.75), solar: r.chance(0.2) ? 0.6 : 0 });
      if (r.chance(0.35)) c.aerial(A, y);
    },
  ),
  T(
    'big_roof',
    '大坡屋顶宅',
    ['heisei', 'showa', 'reiwa', 'west'],
    { w: [7.4, 16], d: [11, 21], int: [0.25, 1], zones: { RES_LOW: 0.55, SUBURB: 0.65, HILLSIDE: 0.5, RES_MID: 0.12 } },
    (c) => {
      const S = c.site({ maxW: 9, maxD: 9.2, modes: ['side', 'none', 'across', 'corner'] }),
        r = c.r,
        { E } = S,
        cor = S.mode === 'corner',
        x0 = cor ? S.nx : E.x0,
        back = r.chance(0.6),
        D = E.z1 - E.z0,
        k = clamp(r.f(0.55, 0.75), 0, (ST + 1.6) / (D - 1.2)),
        hiY = eave(2),
        loY = eave(1) - 0.1,
        zr = (() => {
          const dz = (D - (hiY - loY) / k) / 2;
          return clamp(dz, 1, D * 0.4);
        })(),
        ks = (hiY - loY + zr * 0.55) / (D - zr),
        yr = hiY + zr * 0.55; // short side: slope 0.55 over zr, long side: ks down to one storey
      const A = c.box(x0, E.z0, E.x1, E.z1, 0, loY, { far: 1.2 }),
        s = back ? 1 : -1,
        zh = back ? E.z1 : E.z0,
        zl = back ? E.z0 : E.z1,
        dx = S.mode === 'across' ? clamp(S.px1 + 1.1, x0 + 1, E.x1 - 1) : x0 + 1.2,
        H = { x0, x1: E.x1, z0: E.z0, z1: E.z1, y0: loY, y1: hiY },
        w = c.W(H),
        up = c.s.up;
      c.boxes.push({
        ...w,
        z0: Math.min(zh, zh - s * D * 0.55),
        z1: Math.max(zh, zh - s * D * 0.55),
        y0: loY,
        y1: hiY,
        o: { far: 0.6, ghost: true },
      });
      c.q.push(() => {
        const L = c.lod > 1 ? 0 : 0.36,
          e = c.lod > 1 ? 0 : 0.5,
          a = w.x0 - L,
          b = w.x1 + L,
          z = zh - s * zr;
        c.plane(
          [
            [a, zh + s * e, 'e'],
            [b, zh + s * e, 'v'],
            [b, z],
            [a, z, 'v'],
          ].map((p, i, l) => (s > 0 ? p : [l[((5 - i) % 4) ^ 0][0], l[(5 - i) % 4][1], ['', 'v', 'e', 'v'][i]])),
          [0, zh],
          [0, -s],
          hiY,
          0.55,
        );
        c.plane(
          s > 0
            ? [
                [b, zl - e, 'e'],
                [a, zl - e, 'v'],
                [a, z],
                [b, z, 'v'],
              ]
            : [
                [a, zl + e, 'e'],
                [b, zl + e, 'v'],
                [b, z],
                [a, z, 'v'],
              ],
          [0, zl],
          [0, s],
          loY,
          ks,
        );
        c.ridge(a, b, z, yr + c.s.th);
        for (const t of [-1, 1])
          c.end(
            t < 0 ? w.x0 : w.x1,
            t,
            [
              [zh, loY],
              [zh, hiY],
              [z, yr],
              [zl, loY],
            ],
            up,
          );
        if (c.lod > 1)
          c.mb.facade(
            ...(s > 0 ? [w.x0, zh, w.x1, zh] : [w.x1, zh, w.x0, zh]),
            loY,
            hiY,
            M.WIN_DOUBLE,
            2.7,
            ST,
            up.hex,
          );
        else
          c.strip(
            s > 0
              ? { x0: w.x0, z0: zh, x1: w.x1, z1: zh, L: w.x1 - w.x0 }
              : { x0: w.x1, z0: zh, x1: w.x0, z1: zh, L: w.x1 - w.x0 },
            loY,
            hiY,
            up,
          );
        if (c.lod < 2)
          c.segs.push({ F: { ...c.wall(H, back ? 'f' : 'b'), y0: loY, y1: hiY }, role: back ? 'f' : 'b', id: 900 });
        if (c.lod < 2 && r2.chance(0.6) && !back)
          for (const q of [0.3, 0.7])
            c.plate(
              [0, zl],
              [0, s],
              loY,
              ks,
              s * lerp(w.x0, w.x1, q) - 0.4,
              s * lerp(w.x0, w.x1, q) + 0.4,
              2.2,
              3.1,
              0.07,
              0x9cc7ea,
              M.GLASS,
            );
      });
      const r2 = c.sub('big');
      for (const sd of ['l', 'r']) {
        const F = c.wall({ ...H, y0: 0 }, sd),
          zz = zh - s * Math.max(1.3, zr);
        c.window(F, c.along(F, zz), eave(1) + 0.75, r.pick([0.65, 0.9, 0.4]), 1.1, {}, true);
      }
      c.entry(A, 'f', dx, back ? {} : { kind: 'none', d: 0.9 });
      if (back && E.x1 - dx > 3.4 && r.chance(0.7)) c.balcony({ ...H, y0: 0 }, 'f', dx + 1.25, E.x1 - 0.12, 1, {});
      if (!back) c.bay(A, 'f', E.x1 - 1.6);
      if (cor && S.nz - E.z0 > 1.6 && x0 - E.x0 > 1.2) {
        const q = c.box(E.x0, E.z0, x0, Math.min(S.nz, E.z0 + 4), 0, 2.75, { up: c.s.low, win: { r: null } });
        c.pent(q, 2.75, 0.16, 'r', { eo: 0.3 });
      }
    },
  ),
  T(
    'twin_gable',
    '双山墙并列小宅',
    ['heisei', 'showa', 'west', 'reiwa'],
    {
      w: [9, 16.5],
      d: [10.4, 20],
      int: [0.15, 0.85],
      zones: { RES_LOW: 0.4, SUBURB: 0.3, RES_MID: 0.4, HILLSIDE: 0.2 },
    },
    (c) => {
      const r = c.r,
        { X, Z } = c,
        S = c.site({ modes: ['none', 'across'], maxW: 11.4, maxD: 9, front: [1.5, 2.8] }),
        { E } = S,
        xm = (E.x0 + E.x1) / 2,
        step = r.chance(0.6) ? r.f(0.5, 1.4) : 0.35,
        k = r.f(0.5, 0.85),
        alt = r.chance(0.6) ? c.s.low : undefined,
        H = [
          [E.x0, xm, E.z1],
          [xm, E.x1, E.z1 - step],
        ];
      H.forEach(([a, b, z], i) => {
        const q = c.box(a, E.z0 + (i ? 0 : 0.4), b, z, 0, eave(2) - (i ? 0.12 : 0), {
            far: 1,
            up: i ? alt : undefined,
            win: { [c.S(i ? 'l' : 'r')]: null },
          }),
          hw = (b - a) / 2;
        c.gable(q, q.y1, k, { axis: 'z', eo: 0.0, vo: 0.4, paint: i && alt ? alt : c.s.up, gutter: false });
        const dx = i ? a + 1.05 : b - 1.05;
        c.path = null;
        c.entry(q, 'f', S.mode === 'across' && !i ? b - 1.05 : dx, {
          kind: r.pick(['slab', 'gable', 'pent']),
          d: 0.95,
          w: 0.9,
          door: r.pick(['panel', 'panel', 'glass', 'flat']),
          path: !(S.mode === 'across' && !i),
        });
        if (!i && c.path)
          (c.gates.push({
            x0: Math.min(c.path.x0 * c.m, c.path.x1 * c.m),
            x1: Math.max(c.path.x0 * c.m, c.path.x1 * c.m),
            z0: 0,
            z1: 0,
          }),
            c.areas.push({
              x0: Math.min(c.path.x0 * c.m, c.path.x1 * c.m),
              x1: Math.max(c.path.x0 * c.m, c.path.x1 * c.m),
              z0: c.path.z0,
              z1: c.path.z1,
              kind: 'paving',
            }));
        const o = i ? [b - 2.4, b - 0.15] : [a + 0.15, a + 2.4];
        if (b - a > 4.4) c.balcony(q, 'f', o[0], o[1], 1, { depth: 0.9 });
      });
    },
  ),
];
archetypes.forEach(fitHouse); // far boxes and the colours of the simpler levels follow the mesh
