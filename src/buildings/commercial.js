// Shopping district buildings (zones COMMERCIAL and MIXED): department stores, vertical malls, fashion flagships, cinemas, game centres,
// karaoke towers, electronics stores, bookshops, tenant buildings, corner buildings with video walls, round corner towers.
//
// Every archetype has plan(b, rng) = all decisions about size, colour and massing (also the source of far()) and draw(b, mb, lod, rng, P).
// draw() takes its random numbers in the same order on every lod: parts get a private stream from sub(rng) and look at the lod only inside.
// Relief stands in front of the pattern walls drawn by mass(); where a front is built from geometry the box has mats f: -1 and mats2 for lod 2.
import { fitFar } from './farfit.js';
import { blindLife } from './cbd_blindwalls.js';
import { M, FAR } from '../../core/matids.js';
import { BFLAG } from '../../core/constants.js';
import { Rng } from '../../core/rng.js';
import { mixHex } from '../../core/plantkit.js';
import {
  onWall,
  onSide,
  at,
  hollow,
  disc,
  beam,
  sweep,
  strip,
  vary,
  lotBase,
  plantBed,
  trashCorner,
  pane,
  sash,
  door,
  rollerDoor,
  loadingDock,
  awning,
  planterPot,
  goods,
  cafeTables,
  shopFront,
  railing,
  fireEscape,
  acUnit,
  acColumn,
  meterBoxes,
  pipeRun,
  ductRiser,
  lampWall,
  pilasters,
  parapet,
  roofClutter,
  bladeSigns,
  billboardFrame,
  signTower,
  standSign,
  lantern,
  neonOutline,
  prop,
  massing,
  drawMass,
  chamferedCorner,
  roundedCorner,
  antenna,
} from '../../core/buildkit.js';
export const family = 'commercial';

// ---------------------------------------------------------------------------------------------- numbers, colours, sign slots
const TAU = Math.PI * 2,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t,
  sub = (rng) => new Rng(rng.uint());
const STONE = [0xf1eadb, 0xe9dfcc, 0xe6d8c2, 0xefe2cd, 0xdfe3e2, 0xead2bd],
  WHITE = [0xf4f2ec, 0xeef1f2, 0xf2ede4, 0xe6edf2, 0xf3ece2],
  PASTEL = [0xf6d9d2, 0xf7e6b8, 0xcfe6d6, 0xcfe0f2, 0xe4d8ee, 0xf3cfae, 0xbfe0e2],
  WARM = [0xd98b66, 0xc8705a, 0xe2a77a, 0xb9695a, 0xebc49a];
const POP = [0xf2b33c, 0xe8604c, 0x4f9fd8, 0x5fb89a, 0xe0789a, 0x8a7cc8, 0xef8a4a, 0x35a3a8],
  DEEP = [0x5b6fb5, 0x8c5f8e, 0x3f8f94, 0xa8505c, 0x5d7690, 0x8a6a58],
  ROOFS = [0xc3ccd2, 0xb5c0c8, 0xd3d8d8, 0x9dbfa2, 0xa9c4d8],
  GLASS = [0x9cc7ea, 0xb5d8f2, 0x8fc0e8, 0xa9d3e8, 0xc9e4f4],
  STEEL = 0x8b99a8,
  TRIM = 0xf4f2ec;
/** Atlas slots by trade (see SIGN_TRADES in src/materials/signs-names.js): [boards 4:1, blades 1:4, plates 1:1]. */
const SLOT = {
  dept: [
    [6, 24, 13],
    [25, 11],
    [30, 31, 19],
  ],
  fashion: [
    [13, 25, 33, 6, 8],
    [6, 11, 25],
    [30, 19, 12, 29],
  ],
  cinema: [[81, 84], [13], [17, 23]],
  arcade: [[82, 91, 85, 87], [5, 15, 18, 24], [23]],
  karaoke: [[80, 88, 83], [1, 30], [22]],
  elec: [
    [7, 21, 39, 37],
    [18, 24],
    [28, 17],
  ],
  books: [[1, 12, 0], [21], [13]],
  food: [
    [40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59],
    [0, 2, 3, 4, 7, 8, 9, 10, 14, 16, 17, 20, 22, 26, 29, 31],
    [7, 8, 9, 10, 11, 12, 29],
  ],
  office: [
    [60, 61, 62, 63, 64, 65, 66, 67, 69, 72, 73, 74, 75, 77, 79],
    [57, 58, 59, 60, 61, 63, 64, 65, 67, 70, 71, 72],
    [14, 15, 18, 2],
  ],
  shop: [
    [0, 1, 2, 3, 4, 5, 8, 9, 10, 13, 14, 15, 16, 18, 22, 23, 26, 30, 33, 34, 38],
    [6, 11, 15, 19, 21, 25],
    [2, 7, 8, 9, 13, 16, 17, 18, 19, 22, 29, 30],
  ],
};
const slot = (r, trade, kind = 'h') => r.pick(SLOT[trade]['hvs'.indexOf(kind)]);
const qz = (mb, x0, y0, x1, y1, z) => mb.box(x0, y0, z, x1, y1, z, 'Z');
const quadF = (mb, a, b, c, d, n) => {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
    k = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2];
  return k < 0 ? mb.quad(d, c, b, a) : mb.quad(a, b, c, d);
}; // quad turned towards n

// ---------------------------------------------------------------------------------------------- lot
/** Position of the building in the lot. left = end of the front with lobby, core or door, on corner lots the end away from the side street. q = footprint, open = sides with a street, gap = free strip at the front, sd = part of it taken by steps, back = depth of the service yard. 7 draws. */
function site(
  b,
  rng,
  { front = [0.8, 1.7], back = [1, 2.4], side = [0.225, 0.32], street = [0.8, 1.1], deep = 0.28 } = {},
) {
  const X = b.w / 2,
    Z = b.d / 2,
    R = (b.flags & BFLAG.SIDE_R) > 0,
    L = (b.flags & BFLAG.SIDE_L) > 0,
    fr = rng.f(...front),
    bk = rng.f(...back),
    gp = rng.f(...side),
    st = rng.f(...street),
    dp = rng.f(0, deep),
    coin = rng.chance(0.5),
    left = R === L ? coin : R,
    pave = rng.pick(['paving', 'plaza', 'plaza', 'stone', 'brick', 'setts']);
  const H = -Math.min(0, b.front || 0),
    sd = H > 0.3 ? Math.min((Math.ceil(H / 0.175) - 1) * 0.28 + 0.5, b.d * 0.3) : 0,
    gap = Math.max(fr, sd ? sd + 0.1 : 0),
    back1 = bk + Math.max(0, b.d - 24) * dp;
  return {
    q: { x0: -X + (L ? st : gp), x1: X - (R ? st : gp), z0: -Z + back1, z1: Z - gap },
    R,
    L,
    open: ['f', ...(R ? ['r'] : []), ...(L ? ['l'] : [])],
    gap,
    sd,
    st,
    back: back1,
    left,
    pave,
  };
}
/** Slab, steps, service yard. foot = boxes that stand on the ground. */
function ground(b, mb, lod, P, foot = [P.q], yards = []) {
  const q = P.q;
  lotBase(b, mb, lod, {
    kind: P.pave,
    footprint: foot.map(({ x0, z0, x1, z1 }) => ({ x0, z0, x1, z1 })),
    front: { kind: 'steps', x0: q.x0 + 0.5, x1: q.x1 - 0.5, maxDepth: Math.max(0.6, P.sd - 0.5) },
    yards: [{ x0: -b.w / 2, z0: -b.d / 2, x1: b.w / 2, z1: q.z0, kind: P.back > 4 ? 'asphalt' : 'concrete' }, ...yards],
  });
}
/** Small things of the street in front, and the yard behind: bins, bicycle, delivery van. */
function life(b, mb, lod, P, rng, { trade = 'food', signs = true, front = true } = {}) {
  const r = sub(rng),
    q = P.q,
    g = P.gap - P.sd,
    z = q.z1 + 0.5,
    zs = Math.min(z + 0.1, b.d / 2 - P.sd - 0.42),
    [c, a] = P.left
      ? [
          [q.x0 + 0.55, 1],
          [q.x1 - 0.55, -1],
        ]
      : [
          [q.x1 - 0.55, -1],
          [q.x0 + 0.55, 1],
        ]; // a = the end away from the main door
  const k = r.next(),
    t = r.pick(['aboard', 'aboard', 'box']),
    n = r.i(1, 3),
    s = r.uint(),
    group = trade === 'food' ? 'food' : 'shop';
  if (g > 0.95 && front) {
    if (k < 0.3 && g > 1.15) prop(mb, 'vending_machine', a[0], 0, q.z1 + 0.42, 0);
    else if (k < 0.65)
      for (let i = 0; i < n; i++) planterPot(mb, a[0] + a[1] * i * 0.62, 0, z, 0.2, new Rng(s + i), lod);
    else if (k < 0.85) prop(mb, 'bicycle_parked', a[0] + a[1] * 0.6, 0, z + 0.1, Math.PI / 2);
    if (signs)
      standSign(mb, c[0] + c[1] * 0.2, 0, zs, { kind: t, group, yaw: t === 'box' ? 0 : 0.2 }, new Rng(s + 9), lod);
  }
  const B = P.back,
    y = r.next(),
    W = q.x1 - q.x0,
    zb = -b.d / 2;
  if (B > 1.2) {
    trashCorner(mb, q.x0 + 0.1, zb + 0.15, 1.9, Math.min(1, B - 0.4), 0, {}, new Rng(s + 20), lod);
    if (y < 0.6 && W > 6) prop(mb, 'bicycle_parked', q.x1 - 2.7, 0, zb + Math.min(0.9, B / 2), 1.2);
    if (B > 3.4 && W > 14)
      prop(
        mb,
        y < 0.5 ? 'van_delivery' : 'truck_kei',
        lerp(q.x0 + 5, q.x1 - 6.5, y),
        0,
        zb + B * 0.5 + 0.1,
        Math.PI / 2,
        1,
        1 + (s % 99),
      );
  }
}
/** Facade materials per side: street sides, party walls, back. */
const sides = (P, f, party = M.PLASTER, back = M.WIN_SMALL) => ({ f, r: P.R ? f : party, l: P.L ? f : party, b: back });
/** Party walls get cheap pale paint instead of the colour of the front. */
const PARTY = [M.PLASTER, M.CONCRETE, M.CORRUGATED, M.TILE_SMALL],
  muted = (hex) => mixHex(hex, 0xeeeae2, 0.6);
/** Draws massing boxes on any lod. Boxes at y0 = 0 reach down to -drop on lod 2; mats2 replaces mats there. Returns the boxes with their walls. */
function mass(mb, b, lod, P, boxes, o = {}) {
  const lift = ((b.seed >>> 7) % 12) * 0.025,
    up = (e) => (e && typeof e === 'object' ? { ...e, h: (e.h ?? 0.9) + lift } : e);
  o = { ...o, edge: up(o.edge) };
  boxes = boxes.map((q) => (q.edge ? { ...q, edge: up(q.edge) } : q)); // two neighbours with the same storeys never have their cornices on one level
  const L = boxes.map((q) => ({
    ...q,
    y0: lod > 1 && q.y0 < 0.01 ? -b.drop : q.y0,
    mats: lod > 1 ? (q.mats2 ?? o.mats2 ?? q.mats) : q.mats,
  }));
  massing(L);
  for (const q of L) if (q.mats === undefined) q.mats = o.mats;
  const g = lod > 1 ? undefined : o.ground;
  for (const q of L) {
    q.all = q.walls;
    q.walls = q.walls.filter((w) => {
      const m = typeof q.mats === 'number' ? q.mats : (q.mats?.[w.side] ?? -1);
      if (P.open.includes(w.side) || !PARTY.includes(m)) return true;
      mb.use(muted(q.hex ?? o.hex), m);
      onWall(mb, w.x0, w.z0, w.x1, w.z1, (l) => qz(mb, 0, w.y0, l, w.y1, 0));
      return false;
    });
  }
  drawMass(mb, L, { ...o, ground: g }, lod);
  for (const q of L) q.walls = q.all;
  return L;
}
/** Runs fn(L, box, wall) in the frame of every visible wall on a street side; low: only those that stand on the ground, otherwise those above y. */
function streetWalls(mb, boxes, P, fn, { low = false, min = 1.2 } = {}) {
  for (const q of boxes)
    for (const w of q.walls)
      if (P.open.includes(w.side) && (!low || w.y0 < 0.01))
        onWall(mb, w.x0, w.z0, w.x1, w.z1, (L) => {
          if (L > min || low) fn(L, q, w);
        });
}
/** Undersides of the parts of box a that stick out beyond the boxes below. */
function under(mb, a, below, hex, mat = M.PLASTER) {
  let R = [{ x0: a.x0, z0: a.z0, x1: a.x1, z1: a.z1 }];
  for (const c of below)
    R = R.flatMap((r) => {
      if (c.x0 >= r.x1 || c.x1 <= r.x0 || c.z0 >= r.z1 || c.z1 <= r.z0) return [r];
      const o = [],
        z0 = Math.max(r.z0, c.z0),
        z1 = Math.min(r.z1, c.z1);
      if (c.z0 > r.z0) o.push({ ...r, z1: c.z0 });
      if (c.z1 < r.z1) o.push({ ...r, z0: c.z1 });
      if (c.x0 > r.x0) o.push({ x0: r.x0, x1: c.x0, z0, z1 });
      if (c.x1 < r.x1) o.push({ x0: c.x1, x1: r.x1, z0, z1 });
      return o;
    });
  mb.use(hex, mat);
  for (const r of R) mb.box(r.x0, a.y0, r.z0, r.x1, a.y0, r.z1, 'y');
}

// ---------------------------------------------------------------------------------------------- signs and screens (wall frame)
/** Lit sign box centred at (x, y) on a wall; big ones keep their colour on lod 2. neon: colour of a tube round it. */
function board(mb, kind, s, x, y, z, w, h, lod, { rim = 0xf4f1ea, d = 0.24, neon } = {}) {
  if (lod > 1) {
    if (w * h > 7) mb.sign(kind, s, x, y, z + 0.31, w, h);
    return;
  }
  if (lod) {
    mb.sign(kind, s, x, y, z + 0.16, w, h);
    return;
  }
  mb.use(rim, M.PLAIN).box(x - w / 2 - 0.08, y - h / 2 - 0.08, z, x + w / 2 + 0.08, y + h / 2 + 0.08, z + d, 'xXyYZ');
  mb.sign(kind, s, x, y, z + d + 0.035, w, h);
  if (neon) {
    const a = w / 2 + 0.16,
      c = h / 2 + 0.16,
      Z = z + d * 0.6;
    neonOutline(
      mb,
      [
        [x - a, y - c, Z],
        [x + a, y - c, Z],
        [x + a, y + c, Z],
        [x - a, y + c, Z],
      ],
      { hex: neon, closed: true, r: 0.04 },
    );
  }
}
/** Video wall in a frame on a wall. */
function screen(mb, x0, y0, x1, y1, z, lod, { d = 0.4, frame = 0x55657e } = {}) {
  const o = lod > 1 ? 0.32 : lod ? 0.17 : d + 0.035,
    m = lod ? 0 : 0.18;
  if (!lod) mb.use(frame, M.PLAIN).box(x0, y0, z, x1, y1, z + d, 'xXyYZ');
  mb.use(0xffffff, M.SCREEN).quad(
    [x0 + m, y0 + m, z + o],
    [x1 - m, y0 + m, z + o],
    [x1 - m, y1 - m, z + o],
    [x0 + m, y1 - m, z + o],
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
  );
}
/** Board on the roof edge with posts and trusses, also visible on lod 2. (x, z) = centre of the panel, y = roof. */
function roofBoard(mb, x, z, y, w, h, { yaw = 0, s = 0, kind = 'sign', legs = 1.5, hex = 0xf4f1ea } = {}, rng, lod) {
  if (lod < 2) {
    billboardFrame(mb, x, z, y, w, h, { yaw, slot: s, kind, legs, hex }, rng, lod);
    return;
  }
  rng.uint();
  at(mb, x, y, z, yaw, () => {
    mb.use(kind === 'screen' ? 0x55657e : hex, M.PLAIN).box(-w / 2, 0.6, -0.4, w / 2, legs + h, 0, 'xXYzZ');
    if (kind === 'screen')
      mb.use(0xffffff, M.SCREEN).quad(
        [-w / 2, legs, 0.31],
        [w / 2, legs, 0.31],
        [w / 2, legs + h, 0.31],
        [-w / 2, legs + h, 0.31],
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
      );
    else mb.sign('h', s, 0, legs + h / 2, 0.31, Math.min(w, h * 4.6), h);
  });
}
/** Blade signs that stay within 0.55 m beyond the lot. side: on a side street instead of the front. */
function blades(mb, P, x, y0, y1, z, { w = 0.9, side, ...o }, rng, lod) {
  bladeSigns(mb, x, y0, y1, z, { ...o, w: Math.max(0.42, Math.min(w, (side ? P.st : P.gap) + 0.36 - z)) }, rng, lod);
}
/** Horizontal disc that closes a round roof. */
const circle = (mb, x, z, r, n, y) =>
  mb.poly(
    Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * TAU) * r, z + Math.sin((i / n) * TAU) * r]),
    y,
  );
/** Hanging cloth with an emblem, upper edge y. */
function cloth(mb, x, y, w, h, hex, plate, z, lod) {
  if (lod > 1) return;
  const o = z + (lod ? 0.12 : 0.14);
  mb.use(hex, M.PLAIN);
  qz(mb, x - w / 2, y - h, x + w / 2, y, o);
  if (lod) return;
  mb.sign('s', plate, x, y - Math.min(h * 0.3, w), o + 0.035, w * 0.78, w * 0.78);
  mb.use(mixHex(hex, 0xffffff, 0.45), M.PLAIN);
  qz(mb, x - w / 2 + 0.1, y - h + 0.25, x + w / 2 - 0.1, y - h + 0.45, o + 0.035);
  mb.use(0xb9c4cc, M.PLAIN);
  for (const e of [y, y - h - 0.05]) mb.box(x - w / 2 - 0.08, e, z, x + w / 2 + 0.08, e + 0.05, o + 0.03, 'xXyYZ');
}
/** Row of light bulbs on a front at z. */
function bulbs(mb, x0, x1, y, z, lod, { step = 0.5, s = 0.13, hex = 0xfff0cc } = {}) {
  if (lod) return;
  const n = clamp(Math.round((x1 - x0) / step), 2, 40);
  mb.use(hex, M.EMISSIVE, 150);
  for (let i = 0; i < n; i++) {
    const x = lerp(x0, x1, (i + 0.5) / n);
    qz(mb, x - s / 2, y - s / 2, x + s / 2, y + s / 2, z + 0.03);
  }
}
/** Flag on a slanted pole. */
function flag(mb, x, y, z, hex, lod) {
  if (lod) return;
  const a = [x, y, z],
    c = [x, y + 1.7, z + 0.95];
  beam(mb.use(0xe9ecee, M.PLAIN), a, c, 0.05, 0.05);
  const p = [
    [x, y + 1.62, z + 0.9],
    [x + 0.05, y + 0.62, z + 0.36],
    [x + 1.1, y + 0.5, z + 0.5],
    [x + 1.05, y + 1.5, z + 0.95],
  ];
  mb.use(hex, M.PLAIN);
  mb.quad(...p);
  mb.quad(p[3], p[2], p[1], p[0]);
}

// ---------------------------------------------------------------------------------------------- ground floor pieces (wall frame, they are the wall)
/** Display window in the wall plane 0: plinth, reveal, big glass. */
function vitrine(
  mb,
  x0,
  x1,
  y0,
  y1,
  { rec = 0.3, plinth = 0.45, nx, frame = 0xc9d2d8, hex = 0xd9d2c4, mat = M.STONE, ny = 1 } = {},
  lod,
) {
  if (lod > 1) return;
  if (lod) {
    mb.facade(x0, 0, x1, 0, y0, y1, M.STORE_GLASS, 3, y1 - y0, hex);
    return;
  }
  mb.use(hex, mat);
  qz(mb, x0, y0, x1, y0 + plinth, 0);
  hollow(mb, x0, y0 + plinth, -rec, x1, y1, 0, 'xXyY');
  sash(mb, x0, y0 + plinth, x1, y1, -rec, {
    nx: nx ?? Math.max(1, Math.round((x1 - x0) / 2.2)),
    ny,
    hex: frame,
    glass: 'display',
    t: 0.07,
  });
}
/** Recessed main entrance with a row of glass doors, lit ceiling and transom. Fills x0..x1, 0..h. */
function portal(
  mb,
  x0,
  x1,
  h,
  { rec = 1.5, frame = 0xc9d2d8, hex = 0xe2dace, mat = M.STONE, doorHex = 0x8b99a8 } = {},
  lod,
) {
  if (lod > 1) return;
  if (lod) {
    mb.facade(x0, 0, x1, 0, 0, h, M.STORE_GLASS, 3, h, hex);
    return;
  }
  mb.use(hex, mat);
  hollow(mb, x0, 0, -rec, x1, h, 0, 'xXY');
  mb.use(0xd6cfc2, M.PAVING, 2).box(x0, 0, -rec, x1, 0, 0, 'Y');
  const n = clamp(Math.round((x1 - x0) / 1.7), 2, 8),
    hd = Math.min(2.5, h - 0.5);
  for (let i = 0; i < n; i++) {
    const a = lerp(x0, x1, i / n),
      c = lerp(x0, x1, (i + 1) / n);
    sash(mb, a, 0, c, hd, -rec, { t: 0.08, hex: doorHex, glass: 'display', nx: 2 });
  }
  sash(mb, x0, hd, x1, h, -rec, { t: 0.07, nx: n, hex: frame });
  mb.use(0xfff0cc, M.EMISSIVE, 150);
  const m = Math.max(2, n >> 1);
  for (let i = 0; i < m; i++) {
    const x = lerp(x0, x1, (i + 0.5) / m);
    mb.box(x - 0.5, h - 0.03, -rec * 0.62, x + 0.5, h - 0.03, -rec * 0.4, 'y');
  }
}
/** Row of display windows between piers with an entrance; the head band stays free for a sign. */
function displayRow(
  mb,
  L,
  h,
  {
    doorAt = 0.5,
    hex = 0xe2dace,
    mat = M.STONE,
    pier = 0.8,
    head = 0.9,
    bay = 5,
    frame,
    ny = 1,
    rec = 0.3,
    plinth,
    doorW = 1,
  } = {},
  lod,
) {
  if (lod > 1) return;
  if (lod) {
    mb.facade(0, 0, L, 0, 0, h, M.STORE_GLASS, bay, h, hex);
    return;
  }
  if (L < 2.4) {
    mb.use(hex, mat);
    qz(mb, 0, 0, L, h, 0);
    return;
  }
  const n = Math.max(1, Math.round(L / bay)),
    s = L / n,
    p = Math.min(pier, s * 0.3),
    k = doorAt < 0 ? -1 : clamp(Math.floor(doorAt * n), 0, n - 1),
    top = h - head;
  mb.use(hex, mat);
  qz(mb, 0, top, L, h, 0);
  for (let i = 0; i < n; i++) {
    const a = i * s + p / 2,
      c = (i + 1) * s - p / 2;
    mb.use(hex, mat);
    qz(mb, i * s, 0, a, top, 0);
    qz(mb, c, 0, (i + 1) * s, top, 0);
    if (Math.abs(i - k) < doorW && k >= 0) portal(mb, a, c, top, { hex, mat, frame }, lod);
    else vitrine(mb, a, c, 0, top, { hex, mat, frame, ny, rec, plinth }, lod);
  }
}
/** Side street front: solid pier at the street corner, so that its recesses do not cut into those of the main front; fn(L) draws the rest. */
function besideCorner(mb, side, L, h, hex, lod, fn, { mat = M.PLASTER, pier = 1.7 } = {}) {
  if (side === 'f') return fn(L);
  const p = L < pier + 2.8 ? L : pier,
    a = side === 'r' ? 0 : L - p;
  if (lod < 2) {
    mb.use(hex, mat);
    qz(mb, a, 0, a + p, h, 0);
  }
  if (L > p) at(mb, side === 'r' ? p : 0, 0, 0, 0, () => fn(L - p));
}
/** Lift and stair lobby of a tenant building: narrow recess with lift doors, lamp and directory. Fills x0..x1, 0..h. */
function lobby(
  mb,
  x0,
  x1,
  h,
  r,
  { hex = 0xe4dccb, mat = M.TILE_SMALL, accent = 0x4f9fd8, trade = 'food', floors = 5 } = {},
  lod,
) {
  const n = Math.min(floors, 7),
    S = Array.from({ length: n }, () => slot(r, r.chance(0.7) ? trade : 'office')),
    t = r.chance(0.5);
  if (lod > 1) return;
  if (lod) {
    mb.use(mixHex(hex, 0x3a4660, 0.25), M.PLAIN);
    qz(mb, x0, 0, x1, h, 0);
    return;
  }
  const w = x1 - x0,
    a = x0 + Math.min(0.75, w * 0.32),
    c = x1 - 0.12,
    y = Math.min(2.7, h - 0.5),
    rec = 1.3;
  mb.use(hex, mat);
  qz(mb, x0, 0, a, h, 0);
  qz(mb, c, 0, x1, y, 0);
  qz(mb, a, y, x1, h, 0);
  hollow(mb, a, 0, -rec, c, y, 0, 'xXYz');
  mb.use(0xcfc8ba, M.TILE_SMALL).box(a, 0, -rec, c, 0, 0, 'Y');
  mb.use(0xc3ccd4, M.METAL_PANEL);
  const lx = (a + c) / 2,
    lw = Math.min(1.1, (c - a) * 0.7);
  qz(mb, lx - lw / 2, 0.02, lx + lw / 2, 2.1, -rec + 0.04);
  mb.use(0x7d8b9c, M.PLAIN);
  mb.box(lx - 0.012, 0.02, -rec + 0.07, lx + 0.012, 2.1, -rec + 0.07, 'Z');
  mb.use(0xfff0cc, M.EMISSIVE, 170).box(lx - 0.35, y - 0.03, -0.8, lx + 0.35, y - 0.03, -0.55, 'y');
  if (t) awning(mb, a - 0.1, c + 0.1, y + 0.3, 0, { kind: 'flat', depth: 0.6, hex: accent, rods: false }, lod);
  const dw = Math.min(0.62, a - x0 - 0.08);
  if (dw > 0.4) {
    mb.use(0x55657e, M.PLAIN).box(
      (x0 + a) / 2 - dw / 2 - 0.03,
      2.05 - n * 0.2,
      0,
      (x0 + a) / 2 + dw / 2 + 0.03,
      2.1,
      0.06,
      'xXyYZ',
    );
    S.forEach((s, i) => mb.sign('h', s, (x0 + a) / 2, 1.97 - i * 0.2, 0.085, dw, dw / 4));
  }
}
/** Ground floor of several shops, optionally with a tenant lobby at one end. Returns nothing; every unit has its own trade. */
function shops(
  mb,
  L,
  h,
  P,
  rng,
  lod,
  { unit = 5, trade = 'food', lob = 0, lobLeft = false, floors = 5, front, hex, kind, open } = {},
) {
  const r = sub(rng),
    x0 = lob && lobLeft ? lob : 0,
    x1 = lob && !lobLeft ? L - lob : L,
    n = Math.max(1, Math.round((x1 - x0) / unit)),
    cut = Array.from({ length: n }, () => r.f(0.8, 1.2)),
    sum = cut.reduce((a, c) => a + c, 0),
    wall = hex ?? P.wall;
  if (lob)
    lobby(
      mb,
      lobLeft ? 0 : x1,
      lobLeft ? lob : L,
      h,
      sub(r),
      { trade, floors, hex: mixHex(wall, 0xffffff, 0.2), accent: P.acc },
      lod,
    );
  let x = x0;
  for (let i = 0; i < n; i++) {
    const w = ((x1 - x0) * cut[i]) / sum,
      t = r.chance(0.7) ? trade : r.pick(['food', 'shop', 'shop']),
      g = t === 'food' ? 'food' : t === 'arcade' || t === 'karaoke' ? 'fun' : 'shop',
      k = kind ?? (open && r.chance(open) ? 'open' : undefined),
      s = slot(r, t),
      c = r.chance(0.5) ? wall : undefined;
    const fr = front ?? clamp(P.gap - P.sd - 0.25, 0.3, 1.2);
    shopFront(
      mb,
      x,
      x + w,
      0,
      0,
      h,
      {
        group: g,
        slot: s,
        kind: k,
        hex: c,
        front: fr,
        goods: fr < 1 || i === (P.left ? n - 1 : 0) ? false : undefined,
      },
      r,
      lod,
    );
    x += w;
  }
}
/** Service side of a building: steel door, roller door, meters, ducts, pipes, air conditioners, fire escape. */
function service(mb, q, P, f0, top, floors, fh, rng, lod, { ac = 0.35, stair = true } = {}) {
  const r = sub(rng),
    k = [r.next(), r.next()],
    a = sub(r),
    e = sub(r),
    skip = 0.55 + ac * 0.45;
  onSide(mb, q, 'b', (L) => {
    // few air conditioners: 60 triangles each on a side that is rarely seen
    door(mb, 1.25, 0, 0, 0.95, 2.1, { kind: 'metal', canopy: 0.6, lamp: true }, lod);
    meterBoxes(mb, 2.7, 1.1, 0, 3, {}, lod);
    if (L > 9) rollerDoor(mb, 3.6, 3.6 + Math.min(3.6, L - 6.2), 0, 0, Math.min(3, f0 - 0.6), {}, lod);
    ductRiser(mb, 0.55, 0, 3, top - 0.3, { w: 0.55 }, lod);
    pipeRun(mb, L - 0.22, 0.1, top - 0.2, 0, { shoe: true }, lod);
    const esc = stair && P.back > 1.35 && L > 7.6 && k[0] < 0.45;
    if (esc)
      fireEscape(
        mb,
        L - 5.4,
        0,
        f0,
        floors,
        fh,
        { w: 4.2, depth: 1.1, hex: k[1] < 0.5 ? 0x55657e : 0xb9c4cc, fine: 1 },
        lod,
      );
    acColumn(mb, 1.65, 0, f0, floors, fh, { skip }, a, lod);
    if (!esc && L > 4.6) acColumn(mb, L - 1.3, 0, f0, floors, fh, { skip }, e, lod);
  });
}
/** Life on a party wall: pipes, a duct, air conditioners, now and then a painted board high up. */
function partyWalls(mb, q, P, f0, top, floors, fh, rng, lod) {
  for (const s of ['l', 'r']) {
    const r = sub(rng),
      k = r.next(),
      n = slot(r, r.chance(0.5) ? 'shop' : 'food'),
      a = sub(r);
    if (P.open.includes(s)) continue;
    onSide(mb, q, s, (L) => {
      if (P.q !== q && L < 4) return;
      pipeRun(mb, k < 0.5 ? 0.4 : L - 0.4, 0.1, top - 0.2, 0, { r: 0.045, shoe: true }, lod);
      if (k > 0.72 && L > 9 && top > 17) {
        const w = Math.min(L * 0.62, 9);
        mb.sign('h', n, L * (0.4 + k * 0.15), top - w / 8 - 1.2, lod > 1 ? 0.31 : lod ? 0.12 : 0.04, w);
      } else if (P.b)
        blindLife(
          mb,
          {
            seed: P.b.seed + (s === 'l' ? 11 : 23),
            x0: 0.75,
            x1: L - 0.75,
            y0: f0 + 0.4,
            y1: top - 0.6,
            fh,
            fy: f0,
            hex: P.wall ?? 0xe3e0d8,
          },
          lod,
        );
    });
  }
}
/** Equipment on a flat roof next to things that are already there. */
const roofStuff = (mb, q, y, rng, lod, o = {}) =>
  roofClutter(mb, q.x0, q.z0, q.x1, q.z1, y, rng, { ...o, density: (o.density ?? 0.55) * 0.75 }, lod);
/** Escalator between two floors along x: truss, steps, glass balustrades. */
function escalator(mb, xa, ya, xb, yb, z0, z1, lod, hex = 0xb9c4cc) {
  const s = Math.sign(xb - xa),
    f = 1.1,
    p = [
      [xa, ya],
      [xa + s * f, ya],
      [xb - s * f, yb],
      [xb, yb],
    ],
    T = 0.75;
  for (let i = 0; i < 3; i++) {
    const [a, ay] = p[i],
      [c, cy] = p[i + 1],
      up = i === 1 ? [-(cy - ay) * s, Math.abs(c - a), 0] : [0, 1, 0];
    mb.use(hex, M.METAL_PANEL);
    for (const [z, n] of [
      [z1, 1],
      [z0, -1],
    ])
      quadF(mb, [a, ay - T, z], [c, cy - T, z], [c, cy + 0.12, z], [a, ay + 0.12, z], [0, 0, n]);
    quadF(
      mb,
      [a, ay - T, z0],
      [c, cy - T, z0],
      [c, cy - T, z1],
      [a, ay - T, z1],
      up.map((v) => -v),
    );
    mb.use(0x7f8c9e, M.CORRUGATED);
    quadF(mb, [a, ay + 0.02, z0], [c, cy + 0.02, z0], [c, cy + 0.02, z1], [a, ay + 0.02, z1], up);
    if (lod) continue;
    for (const z of [z0, z1]) {
      mb.use(0xb9d9ea, M.GLASS);
      for (const n of [1, -1])
        quadF(mb, [a, ay + 0.12, z], [c, cy + 0.12, z], [c, cy + 0.95, z], [a, ay + 0.95, z], [0, 0, n]);
      beam(mb.use(0x55657e, M.PLAIN), [a, ay + 0.98, z], [c, cy + 0.98, z], 0.09, 0.06, i !== 1);
    }
  }
}
/** Flat field with folds: grid of points standing out by zf(i, j); every cell is one pane of a facade pattern (lit at night). Edges stay in the wall plane. */
function foldSkin(mb, L, y0, y1, nx, ny, zf, { mat = M.CURTAIN_BLUE, hex = 0xb5d8f2, hexf } = {}) {
  const X = (i) => (L * i) / nx,
    Y = (j) => lerp(y0, y1, j / ny),
    Z = (i, j) => (i === 0 || j === 0 || i === nx || j === ny ? 0 : zf(i, j)),
    bw = clamp(Math.round((L / nx) * 10), 1, 255),
    fh = clamp(Math.round(((y1 - y0) / ny) * 10), 1, 255);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const p = [
          [i, j],
          [i + 1, j],
          [i + 1, j + 1],
          [i, j + 1],
        ].map(([u, v]) => [
          [X(u), Y(v), Z(u, v)],
          [u, v],
        ]),
        t = (a, b, c) => mb.tri(p[a][0], p[b][0], p[c][0], [p[a][1], p[b][1], p[c][1]]),
        z = p.map((q) => q[0][2]);
      mb.use(hexf ? hexf(i, j) : hex, mat, bw, fh);
      if (Math.abs(z[0] - z[2]) <= Math.abs(z[1] - z[3])) {
        t(0, 1, 2);
        t(0, 2, 3);
      } else {
        t(0, 1, 3);
        t(1, 2, 3);
      }
    }
}
/** Picture made of raised cubes; rows of text, '.' = empty, digits pick the colour. (x, y) = lower left corner, s = pixel. */
function pixels(mb, art, x, y, z, s, cols, lod) {
  const n = art.length,
    d = lod > 1 ? 0.31 : lod ? 0.12 : 0.3;
  art.forEach((row, j) => {
    for (let i = 0; i < row.length;) {
      const c = row[i];
      let k = i + 1;
      while (k < row.length && row[k] === c) k++;
      if (c !== '.') {
        const a = x + i * s,
          y0 = y + (n - 1 - j) * s;
        mb.use(cols[+c], M.EMISSIVE, 40);
        if (lod) qz(mb, a, y0, x + k * s, y0 + s, z + d);
        else mb.box(a, y0, z, x + k * s, y0 + s, z + d, 'xXyYZ');
      }
      i = k;
    }
  });
}
const ART = {
  invader: [
    '..0.....0..',
    '...0...0...',
    '..0000000..',
    '.00.000.00.',
    '00000000000',
    '0.0000000.0',
    '0.0.....0.0',
    '...00.00...',
  ],
  ghost: [
    '...0000...',
    '.00000000.',
    '.01100110.',
    '0012001200',
    '0011001100',
    '0000000000',
    '0000000000',
    '00.0000.00',
    '0...00...0',
  ],
  heart: ['.00...00.', '0110.0000', '010000000', '000000000', '.0000000.', '..00000..', '...000...', '....0....'],
  cherry: [
    '......1...',
    '.....11...',
    '....1..1..',
    '...1....1.',
    '.000...000',
    '02000.0200',
    '00000.0000',
    '.000...00.',
  ],
  mushroom: [
    '...0000...',
    '..001100..',
    '.00011000.',
    '0110000110',
    '0110000110',
    '0001111000',
    '..222222..',
    '..222222..',
    '...2222...',
  ],
};
const arch = (id, zh, o) => ({
  id: 'com_' + id,
  zh,
  zones: o.zones,
  w: o.w,
  d: o.d,
  floors: o.floors,
  floorH: o.floorH,
  int: o.int,
  ...(o.corner ? { corner: o.corner } : {}),
  build(b, mb, lod, rng) {
    const P = o.plan(b, rng);
    P.b = b;
    o.draw(b, mb, lod, rng, P);
  },
  far(b, rng) {
    const P = o.plan(b, rng),
      v = (q) => (q.x1 - q.x0) * (q.z1 - q.z0) * (q.y1 - q.y0),
      B = P.boxes
        .slice()
        .sort((a, c) => v(c) - v(a))
        .slice(0, 3);
    return {
      color: P.far ?? P.wall,
      roof: P.roof,
      fac: P.fac ?? FAR.PUNCHED,
      boxes: B.map((q) => [(q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2, q.x1 - q.x0, q.z1 - q.z0, q.y0, q.y1]),
    };
  },
});

// ============================================================================================== 1 department store
function clock(mb, x, y, z, r, lod) {
  if (lod > 1) return;
  const o = z + (lod ? 0.12 : 0.05);
  if (!lod) {
    mb.use(0x7d6e60, M.PLAIN);
    disc(mb, x, y, o, r * 1.13, 20);
  }
  mb.use(0xfffaea, M.EMISSIVE, 60);
  disc(mb, x, y, lod ? o : o + 0.035, r, lod ? 8 : 20);
  if (lod) return;
  mb.use(0x4a5670, M.PLAIN);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU,
      c = Math.cos(a) * r * 0.86,
      s = Math.sin(a) * r * 0.86,
      k = r * (i % 3 ? 0.035 : 0.06);
    qz(mb, x + c - k, y + s - k, x + c + k, y + s + k, o + 0.07);
  }
  for (const [dx, dy, w] of [
    [-0.42, 0.3, 0.05],
    [0.32, 0.62, 0.035],
  ])
    beam(mb, [x, y, o + 0.1 + w], [x + dx * r, y + dy * r, o + 0.1 + w], w * r, 0.03);
}
/** Small ferris wheel of an old rooftop amusement garden, axis along z. */
function ferris(mb, x, z, y, r, lod) {
  if (lod > 1) return;
  const cy = y + r + 1,
    n = lod ? 6 : 8,
    ring = (dz) =>
      Array.from({ length: n * 2 + 1 }, (_, i) => [
        x + Math.cos((i / n / 2) * TAU) * r,
        cy + Math.sin((i / n / 2) * TAU) * r,
        z + dz,
      ]);
  mb.use(0xfaf6ee, M.PLAIN);
  for (const e of lod ? [0] : [-0.45, 0.45]) mb.tube(ring(e), lod ? 0.12 : 0.06, 3);
  mb.use(0xe8604c, M.PLAIN);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU,
      p = [x + Math.cos(a) * r, cy + Math.sin(a) * r];
    if (!lod) beam(mb.use(0xfaf6ee, M.PLAIN), [x, cy, z], [p[0], p[1], z], 0.06, 0.06, false);
    mb.use(POP[i % POP.length], M.PLAIN).cbox(p[0], p[1] - 0.95, z, 0.8, 0.8, 0.7, 'xXyYzZ');
  }
  mb.use(0x4f9fd8, M.PLAIN);
  for (const e of [-0.75, 0.75])
    for (const s of [-1, 1]) beam(mb, [x + s * r * 0.5, y, z + e], [x, cy, z + e], 0.14, 0.14, false);
}
const department = arch('department', '百货商店', {
  zones: { COMMERCIAL: 1, MIXED: 0.2, CBD: 0.12 },
  w: [23, 62],
  d: [22, 52],
  floors: [6, 10],
  floorH: 4.4,
  int: [0.25, 1],
  plan(b, rng) {
    const stone = rng.chance(0.55),
      wall = vary(rng, rng.pick(stone ? STONE : WHITE), 0.04),
      roof = rng.pick(ROOFS),
      acc = rng.pick([0xa8505c, 0x5b6fb5, 0x3f8f94, 0xc8705a, 0x8a7cc8]),
      sg = slot(rng, 'dept'),
      S = site(b, rng, { front: [1.6, 3], back: [2.6, 5.5] }),
      q = S.q,
      W = q.x1 - q.x0,
      fh = 4.4,
      f0 = 5.4,
      H = f0 + (b.floors - 1) * fh;
    const tx = S.R ? 1 : S.L ? -1 : rng.pick([-1, 0, 1]),
      tw = clamp(W * rng.f(0.18, 0.24), 6.2, 11),
      th = H + rng.f(3.5, 9),
      attic = rng.chance(0.55),
      win = rng.pick([M.WIN_ARCH, M.CURTAIN_WARM, M.WIN_HOTEL, M.WIN_PUNCHED, M.WIN_LOFT]),
      play = rng.chance(0.4),
      dome = rng.i(0, 2),
      nb = Math.max(3, Math.round(W / rng.f(5, 7))),
      art = rng.next(),
      cx = (q.x0 + q.x1) / 2;
    const e = stone ? 0.45 : 0.7,
      tx0 = tx === 0 ? cx - tw / 2 : tx > 0 ? (S.R ? q.x1 + e : q.x1 - 0.7) - tw : S.L ? q.x0 - e : q.x0 + 0.7,
      tower = { x0: tx0, x1: tx0 + tw, z0: q.z1 - tw, z1: q.z1 + e, y0: 0, tower: true },
      P = {
        ...S,
        stone,
        wall,
        roof,
        acc,
        sg,
        fh,
        f0,
        H,
        win,
        play,
        dome,
        nb,
        art,
        tx,
        tw,
        bay: W / nb / 2,
        trim: mixHex(wall, 0xffffff, 0.5),
        fac: stone ? FAR.PUNCHED : FAR.PLAIN,
      };
    if (stone) {
      const t = attic ? H - fh : H,
        i = 1.6;
      P.boxes = [
        { ...q, y0: 0, y1: t, mats: sides(S, win), bay: P.bay },
        { ...tower, y1: th, mats: sides(S, M.STONE, M.STONE, M.STONE), hex: P.trim },
      ];
      if (attic)
        P.boxes.push({
          x0: q.x0 + i,
          x1: q.x1 - i,
          z0: q.z0 + i,
          z1: q.z1 - 2.4,
          y0: t,
          y1: H,
          mats: sides(S, M.CURTAIN_WARM, M.WIN_PUNCHED),
          bay: 3.2,
        });
    } else {
      const m = f0 + fh,
        body = {
          x0: q.x0 - (S.L ? 0.4 : 0),
          x1: q.x1 + (S.R ? 0.4 : 0),
          z0: q.z0,
          z1: q.z1 + 0.4,
          y0: m,
          y1: H,
          mats: sides(S, M.METAL_PANEL),
        };
      P.boxes = [
        body,
        { ...q, y0: 0, y1: m, mats: sides(S, M.STORE_GLASS), bay: 4 },
        {
          ...tower,
          y1: H + 2.4,
          mats: sides(S, M.CURTAIN_BLUE, M.CURTAIN_BLUE, M.METAL_PANEL),
          hex: 0xb5d8f2,
          bay: 2.4,
        },
      ];
    }
    return P;
  },
  draw(b, mb, lod, rng, P) {
    const { q, f0, fh, H } = P,
      B = mass(mb, b, lod, P, P.boxes, {
        hex: P.wall,
        roof: P.roof,
        floorH: fh,
        bay: P.bay,
        ground: { h: f0, mats: sides(P, -1, M.PLASTER, M.PLASTER) },
        edge: { kind: P.stone ? 'cornice' : 'coping', h: 1.1 },
      }),
      r = sub(rng);
    ground(
      b,
      mb,
      lod,
      P,
      P.boxes.filter((e) => e.y0 < 0.01),
    );
    if (!P.stone) under(mb, B[0], B.slice(1), 0xe9ecee, M.METAL_PANEL);
    const reach = (w) => Math.min((w.side === 'f' ? P.gap : P.st) + 0.45, 2.2),
      mat = P.stone ? M.STONE : M.METAL_PANEL,
      solo = P.tx !== 0;
    streetWalls(
      mb,
      B,
      P,
      (L, e, w) => {
        const f = w.side === 'f';
        if (L < 2.4) return displayRow(mb, L, f0, { hex: P.trim, mat }, lod);
        if (e.tower) {
          displayRow(mb, L, f0, { hex: P.trim, mat, bay: 20, pier: 1.4, doorAt: f ? 0.5 : -1, head: 1.1 }, lod);
          awning(
            mb,
            0.4,
            L - 0.4,
            f0 - 0.75,
            0,
            { kind: 'flat', depth: Math.min(1.7, reach(w) - (P.stone ? 0.45 : 0.7) - 0.05), hex: P.acc, rods: true },
            lod,
          );
          if (!P.stone) board(mb, 'h', P.sg, L / 2, f0 + 1.2, 0, Math.min(L * 0.7, 7), Math.min(L * 0.7, 7) / 4, lod);
          return;
        }
        displayRow(
          mb,
          L,
          f0,
          {
            hex: P.stone ? P.wall : 0xe3e8ec,
            mat,
            doorAt: solo && f ? 0.5 : -1,
            bay: P.bay * 2,
            pier: P.stone ? 1.1 : 0.5,
            head: 1,
            ny: P.stone ? 2 : 1,
            frame: P.stone ? 0xb98a5e : 0xc9d2d8,
          },
          lod,
        );
        awning(
          mb,
          0.5,
          L - 0.5,
          f0 - 0.55,
          0,
          {
            kind: P.stone ? 'flat' : 'glass',
            depth: reach(w) * 0.7,
            hex: P.stone ? 0xe9dfcc : 0xb5d8f2,
            rods: P.stone,
          },
          lod,
        );
      },
      { low: true },
    );
    if (P.stone) {
      streetWalls(mb, B, P, (L, e, w) => {
        if (w.y1 < f0 + 2 || (w.y1 > H + 1.5 && !e.tower)) return;
        const s = sub(r);
        if (e.tower) {
          if (L < 3) return;
          const y0 = f0 + 1.4,
            y1 = Math.min(H - 1, e.y1 - 6);
          if (lod < 2)
            for (const k of L > 7.5 ? [-1, 0, 1] : [-0.6, 0.6]) {
              const x = L / 2 + k * L * 0.24,
                c = 0.62;
              const o = lod ? 0.12 : 0.04;
              mb.facade(x - c, o, x + c, o, y0, y1, M.CURTAIN_BLUE, 1.2, fh, 0x9cc7ea);
              if (!lod) {
                mb.use(P.trim, M.STONE);
                for (const a of [x - c - 0.16, x + c]) mb.box(a, y0 - 0.2, 0, a + 0.16, y1 + 0.3, 0.2, 'xXyYZ');
                for (let y = y0 + fh; y < y1 - 1; y += fh) mb.box(x - c, y - 0.3, 0.04, x + c, y + 0.3, 0.12, 'yYZ');
              }
            }
          clock(mb, L / 2, e.y1 - 2.6, 0, Math.min(1.6, L * 0.2), lod);
          if (e.y1 - H > 5) board(mb, 'h', P.sg, L / 2, e.y1 - 5.3, 0, L * 0.82, L * 0.205, lod, { rim: P.trim });
          return;
        }
        if (e === B[2]) return;
        const n = Math.max(2, Math.round(L / P.bay / 2));
        pilasters(mb, L, f0 + 0.35, e.y1 - 0.75, 0, { n: n + 1, w: 0.8, d: 0.4, hex: P.trim, mat: M.STONE }, lod);
        for (let i = 0; i < n; i++) {
          const c = s.pick([P.acc, P.acc, 0xf6f3ea]),
            pl = slot(s, 'dept', 's'),
            on = P.art > 0.35 && i % 2 === (P.art > 0.7 ? 0 : 1);
          if (on)
            cloth(
              mb,
              ((i + 0.5) * L) / n,
              Math.min(e.y1 - 1.6, f0 + 3.4 * fh),
              Math.min(1.9, L / n - 1.5),
              Math.min(8.5, (e.y1 - f0) * 0.6),
              c,
              pl,
              0,
              lod,
            );
          if (w.side === 'f' && e.y1 > 8) flag(mb, ((i + 0.5) * L) / n, f0 + 0.3, 0.4, i % 2 ? 0xf6f3ea : P.acc, lod);
        }
        if (L > 12)
          board(mb, 'h', P.sg, L / 2, e.y1 - 2.4, 0.4, Math.min(11, L * 0.42), Math.min(11, L * 0.42) / 4, lod, {
            rim: P.trim,
          });
      });
      if (lod < 2)
        for (const s of P.open)
          onSide(mb, q, s, (L) => {
            const e = 0.55,
              f = s === 'f';
            mb.use(P.trim, M.STONE).box(f && P.L ? -e : 0, f0 - 0.09, 0, f && P.R ? L + e : L, f0 + 0.33, e, 'xXyYZ');
          }); // street sides only, the party walls carry pipes const t = B[1], c = [(t.x0 + t.x1) / 2, (t.z0 + t.z1) / 2], R = P.tw * 0.36; if (lod < 2 || P.dome) { const y = t.y1; mb.use(P.dome === 1 ? 0x7fae9e : 0x7f93a8, M.ROOF_METAL); if (P.dome === 1) mb.sphere(c[0], y + 0.02, c[1], R, lod ? 8 : 16, lod ? 3 : 6, { half: true, sy: 1.15 }); else if (P.dome === 2) mb.hip(t.x0 + 0.7, t.z0 + 0.7, t.x1 - 0.7, t.z1 - 0.7, y, P.tw * 0.62, { over: 0, th: 0.2 }); if (!lod) mb.use(0xf2c96a, M.PLAIN).cyl(c[0], y + (P.dome === 1 ? R * 1.12 : P.dome === 2 ? P.tw * 0.6 : 0), c[1], 0.09, 3.2, 6, { r1: 0.02 }); }
    } else {
      streetWalls(mb, B, P, (L, e, w) => {
        const s = sub(r);
        if (e !== B[0]) return;
        const u = P.art,
          y0 = e.y0,
          h = H - y0;
        if (L < 5) return; // blank panels: a big name, a video wall or a poster, thin light slits
        const n = Math.round(L / 1.7),
          pick = Array.from({ length: n }, () => s.next());
        if (lod < 2)
          for (let i = 1; i < n - 1; i++) {
            if (pick[i] > 0.42) continue;
            const x = (i * L) / n,
              a = y0 + 1 + pick[i] * h * 0.9,
              c = Math.min(H - 5.2, a + h * (0.25 + pick[i - 1] * 0.45));
            if (c - a < 1.5 || (u > 0.5 && Math.abs(x - L / 2) < L * 0.27)) continue;
            mb.use(0xb5d8f2, M.CURTAIN_WARM, 5, 44);
            const o = lod ? 0.12 : 0.03;
            mb.quad(
              [x - 0.22, a, o],
              [x + 0.22, a, o],
              [x + 0.22, c, o],
              [x - 0.22, c, o],
              [
                [0.2, 0.35],
                [0.8, 0.35],
                [0.8, Math.max(1, Math.round((c - a) / 4.4)) + 0.3],
                [0.2, Math.max(1, Math.round((c - a) / 4.4)) + 0.3],
              ],
            );
          }
        const bw = Math.min(L * 0.62, 17);
        board(mb, 'h', P.sg, L / 2, H - 2.9, 0, bw, bw / 4, lod, { rim: 0xf4f1ea });
        if (u > 0.5) {
          const sw = Math.min(L * 0.46, 13),
            sh = Math.min(h - 7.5, sw * 0.6);
          if (sh > 2.5) screen(mb, L / 2 - sw / 2, H - 6 - sh, L / 2 + sw / 2, H - 6, 0, lod);
        }
        if (lod < 2) {
          const o = lod ? 0.12 : 0.08;
          mb.use(P.acc, M.PLAIN).box(0, y0 + 0.02, 0, L, y0 + 0.45, o, 'xXYZ');
        }
      });
    }
    const top =
        B[B.length - 1].tower || !P.stone ? { x0: q.x0 + 0.5, x1: q.x1 - 0.5, z0: q.z0 + 0.5, z1: q.z1 - 0.5 } : B[2],
      y = P.stone && B[2] ? B[2].y1 : H,
      av = [
        { x0: B[P.stone ? 1 : 2].x0 - 0.4, x1: B[P.stone ? 1 : 2].x1 + 0.4, z0: B[P.stone ? 1 : 2].z0 - 0.4, z1: q.z1 },
      ],
      D = top.z1 - top.z0;
    if (P.play && D > 17) {
      const x = P.tx > 0 ? top.x0 + 6 : top.x1 - 6,
        z = top.z1 - 6.5,
        hit = av.some((a) => x + 5 > a.x0 && x - 5 < a.x1 && z + 1.5 > a.z0);
      if (!hit) {
        ferris(mb, x, z, y, 3.4, lod);
        av.push({ x0: x - 4.4, x1: x + 4.4, z0: z - 1.4, z1: z + 1.4 });
      }
    }
    roofStuff(mb, top, y, rng, lod, { big: true, density: 0.52, garden: P.art < 0.6, avoid: av, hex: P.wall, max: 9 });
    service(mb, q, P, f0, H - fh, b.floors - 2, fh, rng, lod, { ac: 0.75 });
    partyWalls(mb, q, P, f0, H - fh * 2, b.floors - 2, fh, rng, lod);
    life(b, mb, lod, P, rng, { trade: 'shop', signs: false });
    if (P.back > 3.5)
      onSide(mb, q, 'b', (L) => {
        if (L > 24) loadingDock(mb, L * 0.5, L * 0.5 + 7.2, 0, 0, { n: 2, depth: 1.4, dockH: 1 }, sub(r), lod);
      });
  },
});

// ============================================================================================== 2 vertical mall: escalator hall or planted terraces
/** Patchwork front: columns and rows of cells with different skins and depths, each cell is one brand. Fills 0..L, n floors from y0. */
function patchwork(mb, L, y0, fh, n, P, rng, lod, { trade = 'fashion', col = 6.5, calm = 0.5, proud = 0.8 } = {}) {
  const r = sub(rng),
    nc = Math.max(1, Math.round(L / col)),
    cut = Array.from({ length: nc }, () => r.f(0.7, 1.3)),
    sum = cut.reduce((a, c) => a + c, 0);
  let x = 0;
  for (let c = 0; c < nc; c++) {
    const x1 = x + (L * cut[c]) / sum;
    for (let f = 0; f < n;) {
      const k = Math.min(n - f, r.i(1, 3)),
        a = y0 + f * fh,
        e = a + k * fh,
        t = r.weighted(
          ['blue', 'grid', 'warm', 'store', 'louver', 'panel', 'white', 'screen', 'green'],
          [2, 2, 1.5, 2, 1, calm < 0.5 ? 1.8 : 0.8, 1.2, 0.5, 0.4],
        ),
        d0 = Math.min(proud, r.pick([0, 0.3, 0.55, 0.8])),
        hex = r.pick(POP),
        w = x1 - x,
        h = e - a,
        tr = r.chance(0.6) ? trade : 'shop',
        s = [slot(r, tr), slot(r, tr, 'v'), slot(r, tr, 's')],
        ft = r.pick([TRIM, TRIM, 0x7d8b9c, mixHex(hex, 0xffffff, 0.3)]);
      f += k;
      const d = lod > 1 ? 0 : t === 'screen' ? 0.3 : d0,
        wall = (m, bay, col) => mb.facade(x, d, x1, d, a, e, m, bay, fh, col);
      if (d > 0) mb.use(ft, M.METAL_PANEL).box(x, a, 0, x1, e, d, 'xXyY');
      if (t === 'screen') {
        mb.use(0x55657e, M.PLAIN);
        qz(mb, x, a, x1, e, d);
        screen(mb, x + 0.25, a + 0.25, x1 - 0.25, e - 0.25, d, lod, { d: 0.12 });
      } else if (t === 'panel' || t === 'white' || t === 'green') {
        mb.use(
          t === 'panel' ? mixHex(hex, 0xffffff, 0.12) : t === 'green' ? 0x7fbf63 : 0xf2f0ea,
          t === 'green' ? M.LEAVES : M.METAL_PANEL,
        );
        qz(mb, x, a, x1, e, d);
        const y = (a + e) / 2,
          sw = Math.min(w * 0.8, h * 2.6, 9);
        if (t !== 'green') {
          if (h > w * 1.7)
            board(mb, 'v', s[1], (x + x1) / 2, y, d, Math.min(w * 0.6, h * 0.2), Math.min(w * 0.6, h * 0.2) * 4, lod, {
              d: 0.14,
            });
          else if (w > 3.4) board(mb, 'h', s[0], (x + x1) / 2, y, d, sw, sw / 4, lod, { d: 0.14 });
          else board(mb, 's', s[2], (x + x1) / 2, y, d, w * 0.6, w * 0.6, lod, { d: 0.14 });
        }
      } else {
        wall(
          { blue: M.CURTAIN_BLUE, grid: M.CURTAIN_GRID, warm: M.CURTAIN_WARM, store: M.STORE_GLASS, louver: M.LOUVER }[
            t
          ],
          t === 'store' ? 3 : 2,
          t === 'louver' ? mixHex(hex, 0xffffff, 0.55) : t === 'warm' ? 0xf0e8da : t === 'store' ? 0xe9ecee : 0xb5d8f2,
        );
        if (!lod && d > 0.2) {
          mb.use(ft, M.PLAIN);
          for (const [p, q, u, v] of [
            [x, a, x1, a + 0.22],
            [x, e - 0.22, x1, e],
          ])
            mb.box(p, q, d, u, v, d + 0.08, 'xXyYZ');
          if (w > 4 && d0 > 0.5)
            board(
              mb,
              'h',
              s[0],
              x + w * 0.3,
              a + 0.8,
              d + 0.03,
              Math.min(3, w * 0.45),
              Math.min(3, w * 0.45) / 4,
              lod,
              { d: 0.1 },
            );
        }
      }
    }
    x = x1;
  }
}
const mall = arch('mall', '立体商场', {
  zones: { COMMERCIAL: 1, MIXED: 0.45, CBD: 0.1, VERTICAL: 0.1 },
  w: [19, 62],
  d: [20, 52],
  floors: [5, 11],
  floorH: 4.4,
  int: [0.2, 1],
  plan(b, rng) {
    const hall = rng.chance(0.62),
      wall = vary(rng, rng.pick(WHITE), 0.04),
      roof = rng.pick(ROOFS),
      acc = rng.pick(POP),
      S = site(b, rng, { front: [1.2, 2.6], back: [1.8, 4.5] }),
      q = S.q,
      W = q.x1 - q.x0,
      D = q.z1 - q.z0,
      fh = 4.4,
      f0 = 5,
      H = f0 + (b.floors - 1) * fh,
      s = S.R ? 1 : S.L ? -1 : rng.sign(),
      hw = clamp(W * rng.f(0.34, 0.46), 9.6, 14.5),
      hd = clamp(D * 0.2, 5.4, 6.6),
      k = rng.i(2, 3),
      st = rng.f(2.6, 4.2),
      wood = rng.pick([0xc79a6c, 0xb98a5e, 0xe6edf2, 0xd98b66]),
      sg = slot(rng, 'dept'),
      kind = rng.pick([M.CURTAIN_WARM, M.CURTAIN_GRID, M.CURTAIN_FINS]);
    const P = {
      ...S,
      hall,
      wall,
      roof,
      acc,
      fh,
      f0,
      H,
      s,
      hw,
      hd,
      wood,
      sg,
      fac: FAR.CURTAIN,
      far: mixHex(wall, 0x9cc7ea, hall ? 0.45 : 0.3),
    };
    if (hall) {
      const A = s > 0 ? { x0: q.x0, x1: q.x1 - hw } : { x0: q.x0 + hw, x1: q.x1 },
        h = s > 0 ? { x0: q.x1 - hw, x1: q.x1 } : { x0: q.x0, x1: q.x0 + hw },
        inner = s > 0 ? 'r' : 'l',
        zb = q.z1 - hd,
        one = sides(S, M.CURTAIN_GRID);
      P.h = h;
      P.zb = zb;
      P.boxes = [
        {
          ...A,
          z0: q.z0,
          z1: q.z1,
          y0: 0,
          y1: H,
          inner,
          mats: {
            ...one,
            f: -1,
            ...(inner === 'r' ? { l: S.L ? -1 : M.PLASTER } : { r: S.R ? -1 : M.PLASTER }),
            [inner]: M.CURTAIN_WARM,
          },
          mats2: { ...one, f: -1, ...(inner === 'r' ? { l: S.L ? -1 : M.PLASTER } : { r: S.R ? -1 : M.PLASTER }) },
          bay: 3,
        },
        { ...h, z0: q.z0, z1: zb, y0: 0, y1: H, mats: { ...one, f: M.STORE_GLASS }, bay: 4, hallBack: true },
        { ...h, z0: zb, z1: q.z1, y0: H - fh, y1: H, mats: sides(S, M.CURTAIN_BLUE), hex: 0xb5d8f2, bay: 2, lid: true },
      ];
    } else {
      const n = Math.min(k, 3) + 1,
        per = b.floors / n;
      let f = 0;
      P.boxes = [];
      for (let i = 0; i < n; i++) {
        const e = i === n - 1 ? b.floors : Math.round(per * (i + 1));
        if (e <= f) continue;
        P.boxes.push({
          x0: q.x0 + (S.L ? i * 1.6 : 0),
          x1: q.x1 - (S.R ? i * 1.6 : 0),
          z0: q.z0,
          z1: q.z1 - i * Math.min(st, (D * 0.42) / n),
          y0: f ? f0 + (f - 1) * fh : 0,
          y1: f0 + (e - 1) * fh,
          mats: sides(S, kind),
          bay: 2.6,
        });
        f = e;
      }
    }
    return P;
  },
  draw(b, mb, lod, rng, P) {
    const { q, f0, fh, H, h } = P,
      r = sub(rng),
      B = mass(mb, b, lod, P, P.boxes, {
        hex: P.wall,
        roof: P.roof,
        floorH: fh,
        ground: {
          h: f0,
          mats: { ...sides(P, -1, M.PLASTER, M.PLASTER), ...(P.hall ? { [P.boxes[0].inner]: M.STORE_GLASS } : {}) },
        },
        edge: P.hall ? { kind: 'coping', h: 1.2 } : { kind: 'rail', rail: 'glass', h: 1.1 },
      });
    ground(
      b,
      mb,
      lod,
      P,
      P.boxes.filter((e) => e.y0 < 0.01),
    );
    if (P.hall) {
      // the inner wall of block A carries plain glass, the hall shows walkways and escalators in the open air
      const e = B[0];
      for (const w of e.walls)
        if (P.open.includes(w.side) && w.side !== e.inner)
          onWall(mb, w.x0, w.z0, w.x1, w.z1, (L) => {
            displayRow(
              mb,
              L,
              f0,
              {
                hex: P.wall,
                mat: M.METAL_PANEL,
                bay: 4.6,
                pier: 0.5,
                doorAt: w.side === 'f' && L > 14 ? 0.3 : -1,
                head: 0.8,
              },
              lod,
            );
            if (lod > 1) mb.facade(0, 0, L, 0, -b.drop, f0, M.STORE_GLASS, 4, 5, P.wall);
            awning(
              mb,
              0.3,
              L - 0.3,
              f0 - 0.4,
              0,
              { kind: 'glass', depth: Math.min((w.side === 'f' ? P.gap : P.st) + 0.3, 1.6), rods: false },
              lod,
            );
            patchwork(mb, L, f0, fh, b.floors - 1, P, r, lod, { col: L > 20 ? 7.5 : 5.5, calm: b.int });
          });
      const X0 = h.x0 + (P.s > 0 ? 0 : 0.35),
        X1 = h.x1 - (P.s > 0 ? 0.35 : 0),
        zb = P.zb,
        z1 = q.z1,
        y1 = H - fh,
        side = P.s > 0 ? P.R : P.L;
      onWall(mb, h.x0, zb, h.x1, zb, (L) =>
        displayRow(mb, L, f0, { hex: P.wall, mat: M.METAL_PANEL, bay: 5, pier: 0.4, head: 0.5, doorAt: 0.5 }, lod),
      );
      under(mb, B[2], [B[0], B[1]], 0xe9ecee, M.METAL_PANEL);
      if (lod < 2) {
        if (!side)
          mb.use(P.acc, M.METAL_PANEL).box(
            P.s > 0 ? h.x1 - 0.35 : h.x0,
            0,
            zb,
            P.s > 0 ? h.x1 : h.x0 + 0.35,
            y1,
            z1,
            'xXZ',
          );
        else mb.use(0xe9ecee, M.PLAIN).cbox(P.s > 0 ? h.x1 - 0.35 : h.x0 + 0.35, 0, z1 - 0.35, 0.5, y1, 0.5, 'xXzZ');
        for (let i = 1; i < b.floors - 1; i++) {
          const y = f0 + (i - 1) * fh,
            up = i === 1 ? f0 : fh,
            a = X0 + 1.25,
            c = X1 - 1.25,
            odd = i % 2;
          mb.use(0xf0efe9, M.PLAIN).box(X0, y - 0.35, zb, X1, y, zb + 2, 'yYZ');
          for (const [p, e] of [
            [X0, a],
            [c, X1],
          ])
            mb.box(p, y - 0.35, zb + 2, e, y, zb + 4.75, p === X0 ? 'XyYZ' : 'xyYZ');
          if (!lod) {
            mb.use(0xfff0cc, M.EMISSIVE, 130).box(X0 + 0.6, y - 0.39, zb + 0.9, X1 - 0.6, y - 0.39, zb + 1.15, 'y');
            railing(
              mb,
              [
                [a, zb + 4.7],
                [a, zb + 1.95],
                [c, zb + 1.95],
                [c, zb + 4.7],
              ]
                .map(([x, z], k) => [x + (k < 2 ? -0.05 : 0.05), z])
                .slice(1, 3),
              y,
              { kind: 'glass', h: 1.05 },
              1,
            );
            for (const [p, e] of [
              [X0 + 0.05, a - 0.05],
              [c + 0.05, X1 - 0.05],
            ])
              railing(
                mb,
                [
                  [p, zb + 4.7],
                  [e, zb + 4.7],
                ],
                y,
                { kind: 'glass', h: 1.05 },
                0,
              );
          }
          const E = (dir, z) =>
            dir ? escalator(mb, a, y - up, c, y, z, z + 1.15, lod) : escalator(mb, c, y - up, a, y, z, z + 1.15, lod);
          const dz = odd * 0.06;
          E(odd, zb + 2.12 + dz);
          if (!lod && b.floors < 11) E(!odd, zb + 3.42 + dz);
        }
        mb.use(0xe9ecee, M.PLAIN);
        const nv = lod ? 3 : Math.max(4, Math.round((X1 - X0) / 2.1)),
          zf = z1 - 0.32;
        for (let i = 0; i <= nv; i++) {
          const x = lerp(X0 + 0.08, X1 - 0.08, i / nv);
          mb.box(x - 0.05, 4, zf, x + 0.05, y1, zf + 0.22, 'xXyzZ');
        }
        for (let i = 1; i < b.floors - 1; i++)
          mb.box(X0, f0 + (i - 1) * fh - 0.55, zf + 0.04, X1, f0 + (i - 1) * fh - 0.4, zf + 0.16, 'yYzZ');
        mb.use(P.acc, M.METAL_PANEL).box(X0, 3.8, zf - 0.1, X1, 4, zf + 0.42, 'yYzZ');
      }
      const bw = Math.min(P.hw * 0.86, 11);
      onWall(mb, h.x0, z1, h.x1, z1, (L) =>
        board(mb, 'h', P.sg, L / 2, H - fh / 2, 0, bw, bw / 4, lod, { neon: P.acc }),
      );
      if (lod < 2) {
        mb.use(P.acc, M.PLAIN);
        onWall(mb, h.x0, z1, h.x1, z1, (L) => mb.box(0, y1 + 0.02, 0, L, y1 + 0.35, lod ? 0.12 : 0.1, 'xXYZ'));
      }
      const hx = (h.x0 + h.x1) / 2,
        big = r.chance(0.6),
        bs = slot(r, 'fashion'),
        bk = r.chance(0.4) ? 'screen' : 'sign',
        Aw = B[0].x1 - B[0].x0,
        bbw = Math.min(Aw * 0.75, 13),
        bx = (B[0].x0 + B[0].x1) / 2;
      if (big && bbw > 5)
        roofBoard(
          mb,
          bx,
          q.z1 - 0.7,
          H,
          bbw,
          bk === 'screen' ? bbw * 0.5 : bbw / 4,
          { s: bs, kind: bk, legs: 1.6 },
          r,
          lod,
        );
      roofStuff(mb, { ...q, z1: q.z1 - (big ? 2.6 : 0) }, H, rng, lod, {
        big: true,
        density: 0.4,
        garden: r.chance(0.5),
        hex: P.wall,
        max: 8,
      });
    } else {
      streetWalls(
        mb,
        B,
        P,
        (L, e, w) => {
          const f = w.side === 'f';
          displayRow(
            mb,
            L,
            f0,
            {
              hex: P.wood,
              mat: P.wood === 0xe6edf2 ? M.METAL_PANEL : M.WOOD,
              bay: 4.4,
              pier: 0.45,
              head: 0.7,
              doorAt: f ? 0.5 : -1,
              frame: 0xf4f4f0,
            },
            lod,
          );
          board(mb, 'h', P.sg, L / 2, f0 + 0.55, 0.25, Math.min(L * 0.4, 7), Math.min(L * 0.4, 7) / 4, lod);
        },
        { low: true },
      );
      B.forEach((e, i) => {
        const last = i === B.length - 1,
          y = e.y1,
          up = B[i + 1];
        if (lod < 2)
          for (const w of e.walls)
            if (P.open.includes(w.side))
              onWall(mb, w.x0, w.z0, w.x1, w.z1, (L) => {
                mb.use(TRIM, M.PLASTER);
                const o = lod ? 0.35 : 0.3;
                for (let v = y; v > e.y0 + 1; v -= fh) mb.box(0, v - 0.55, 0, L, v - 0.02, o, 'xXyYZ');
                if (!lod) {
                  mb.use(P.wood, M.WOOD);
                  const n = Math.min(26, Math.round(L / 1.5));
                  for (let k = 1; k < n; k++) {
                    const x = (k * L) / n;
                    for (let v = y; v > Math.max(e.y0, f0 - 0.5) + 1; v -= fh)
                      if (v - fh > f0 - 1) mb.box(x - 0.05, v - fh, 0, x + 0.05, v - 0.55, 0.24, 'xXZ');
                  }
                }
              });
        const s = sub(r);
        if (last) return;
        const z0 = up.z1 + 0.35,
          z1 = e.z1 - 0.45,
          dz = z1 - z0,
          W = e.x1 - e.x0;
        if (dz > 1.2) {
          const m = Math.max(1, Math.round(W / 9));
          for (let k = 0; k < m; k++) {
            const a = e.x0 + 0.6 + (k * (W - 1.2)) / m,
              c = a + (W - 1.2) / m - 0.8,
              on = s.chance(0.75),
              t = s.i(1, 3);
            if (on)
              plantBed(
                mb,
                a,
                z1 - Math.min(1.3, dz * 0.55),
                c,
                z1,
                y,
                { trees: t, h: [1.6, 2.8], kind: s.pick(['round', 'round', 'sakura', 'column']) },
                s,
                lod,
              );
            else if (dz > 1.8) cafeTables(mb, a, z1 - 1.9, c, z1, y, {}, s, lod);
          }
        }
      });
      const t = B[B.length - 1];
      roofStuff(mb, t, H, rng, lod, { big: true, density: 0.45, garden: true, hex: P.wall, max: 7 });
    }
    service(mb, q, P, f0, H - 0.5, b.floors - 1, fh, rng, lod, { ac: 0.7 });
    partyWalls(mb, q, P, f0, P.hall ? H : B[0].y1, b.floors - 1, fh, rng, lod);
    life(b, mb, lod, P, rng, { trade: 'shop', signs: false });
  },
});

// ============================================================================================== 3 flagship with folded glass or a diamond lattice
const flagFold = arch('flag_fold', '折面玻璃旗舰店', {
  zones: { COMMERCIAL: 0.8, MIXED: 0.22, CBD: 0.1 },
  w: [8.5, 30],
  d: [12, 36],
  floors: [4, 9],
  floorH: 4.1,
  int: [0.4, 1],
  plan(b, rng) {
    const wall = vary(rng, rng.pick([0xe3e8ec, 0xf4f2ec, 0xdfe3e2, 0xd8d2c8]), 0.04),
      roof = rng.pick(ROOFS),
      glass = vary(rng, rng.pick(GLASS), 0.05),
      S = site(b, rng, { front: [0.95, 1.9] }),
      q = S.q,
      fh = 4.1,
      f0 = rng.f(4.4, 5.4),
      H = f0 + (b.floors - 1) * fh,
      kind = rng.pick(['pyramid', 'origami', 'lattice', 'crystal']),
      cell = rng.f(1.05, 1.7),
      amp = rng.f(0.3, 0.6),
      warm = rng.chance(0.3),
      attic = rng.chance(0.4),
      frame = rng.pick([0xf4f4f0, 0xe9ecee, 0xe8d3a4, 0x7d8b9c]);
    const mat = warm ? M.CURTAIN_WARM : M.CURTAIN_BLUE,
      P = {
        ...S,
        wall,
        roof,
        glass,
        fh,
        f0,
        H,
        kind,
        cell,
        amp,
        mat,
        frame,
        acc: rng.pick(DEEP),
        sg: slot(rng, 'fashion'),
        far: mixHex(glass, 0xffffff, 0.15),
        fac: FAR.CURTAIN,
      };
    P.boxes = [
      { ...q, y0: 0, y1: H, mats: sides(S, kind === 'lattice' ? mat : -1), mats2: sides(S, mat), hex: wall, bay: 2 },
    ];
    if (attic)
      P.boxes.push({
        x0: q.x0 + 1.2,
        x1: q.x1 - 1.2,
        z0: q.z0 + 1,
        z1: q.z1 - 3,
        y0: H,
        y1: H + 3.2,
        mats: sides(S, M.CURTAIN_GRID, M.WIN_PUNCHED),
        bay: 2,
      });
    return P;
  },
  draw(b, mb, lod, rng, P) {
    const { q, f0, fh, H } = P,
      r = sub(rng);
    if (lod > 1) P.boxes[0].hex = P.wall;
    const B = mass(mb, b, lod, P, P.boxes, {
      hex: P.wall,
      roof: P.roof,
      floorH: fh,
      ground: { h: f0, mats: sides(P, -1, M.PLASTER, M.PLASTER) },
      edge: { kind: 'coping', h: 1, mat: M.METAL_PANEL },
    });
    ground(b, mb, lod, P);
    for (const s of P.open) {
      const t = sub(r);
      onSide(mb, q, s, (L) => {
        const f = s === 'f',
          nx = clamp(Math.round(L / P.cell / 2) * 2, 2, 40),
          ny = Math.max(2, Math.round((H - f0) / P.cell / 1.25 / 2) * 2),
          k = P.kind,
          h = Array.from({ length: (nx + 1) * (ny + 1) }, () => t.next()),
          Z = {
            pyramid: (i, j) => (i % 2 && j % 2 ? P.amp : 0),
            origami: (i, j) => ((i + j) % 2 ? P.amp * 0.85 : 0.02),
            crystal: (i, j) => h[j * (nx + 1) + i] * P.amp * 1.15,
          }[k];
        displayRow(
          mb,
          L,
          f0,
          {
            hex: P.wall,
            mat: M.METAL_PANEL,
            bay: 3.6,
            pier: 0.3,
            head: 0.75,
            doorAt: f ? (P.left ? 0.1 : 0.9) : -1,
            frame: P.frame,
            plinth: 0.2,
            rec: 0.35,
          },
          lod,
        );
        if (lod > 1) {
          mb.facade(0, 0.3, 0, 0.3, 0, 0, P.mat);
        } else if (k !== 'lattice') {
          if (lod)
            foldSkin(
              mb,
              L,
              f0,
              H,
              clamp(Math.round(nx / 3 / 2) * 2, 2, 8),
              clamp(Math.round(ny / 3 / 2) * 2, 2, 8),
              (i, j) => (k === 'pyramid' ? (i % 2 && j % 2 ? P.amp : 0) : (i + j) % 2 ? P.amp : 0.02),
              { mat: P.mat, hex: P.glass },
            );
          else
            foldSkin(mb, L, f0, H, nx, ny, Z, {
              mat: P.mat,
              hexf: (i, j) => mixHex(P.glass, 0xffffff, h[((j >> 1) * 7 + (i >> 1) * 3) % h.length] * 0.3),
            });
        } else {
          const w = P.cell * 2.1,
            hh = P.cell * 2.6,
            sl = hh / w,
            y0 = f0 + 0.05,
            y1 = H - 0.05,
            m = lod ? 2 : 1;
          mb.use(P.frame, M.PLAIN);
          for (const d of [1, -1])
            for (let c = -Math.ceil((y1 - y0) / hh); c <= Math.ceil(L / w); c += m) {
              const X = (y) => (d > 0 ? c * w + (y - y0) / sl : L - c * w - (y - y0) / sl),
                Y = (x) => (d > 0 ? y0 + (x - c * w) * sl : y0 + (L - c * w - x) * sl);
              let a = [X(y0), y0],
                e = [X(y1), y1];
              if (d > 0) {
                if (a[0] < 0) a = [0, Y(0)];
                if (e[0] > L) e = [L, Y(L)];
              } else {
                if (a[0] > L) a = [L, Y(L)];
                if (e[0] < 0) e = [0, Y(0)];
              }
              if (e[1] - a[1] < 0.3 || a[1] > y1) continue;
              const z = d > 0 ? 0.17 : 0.22;
              beam(mb, [a[0], a[1], z], [e[0], e[1], z], 0.2, 0.17, false);
            }
        }
        if (lod < 2) {
          mb.use(P.frame, M.METAL_PANEL);
          const o = lod ? 0.2 : 0.22;
          mb.box(0, f0 - 0.16, 0, L, f0, o, 'xXyYZ');
          mb.box(0, H, 0, L, H + 0.24, o, 'xXyYZ');
        }
        const bw = Math.min(L * 0.42, 4.6);
        board(
          mb,
          'h',
          P.sg,
          f ? L * (P.left ? 0.7 : 0.3) : L / 2,
          f0 - 0.62,
          0,
          Math.min(bw, 2.8),
          Math.min(bw, 2.8) / 4,
          lod,
          { d: 0.1 },
        );
        if (f && L > 7)
          blades(
            mb,
            P,
            P.left ? L - 0.6 : 0.6,
            f0 + 0.5,
            f0 + 3.6,
            0.55,
            { group: 'shop', w: 0.75, one: true },
            r,
            lod,
          );
      });
    }
    const top = B[1] ?? B[0];
    roofStuff(mb, top, top.y1, rng, lod, {
      density: 0.5,
      home: false,
      garden: P.amp > 0.5 && !B[1],
      hex: P.wall,
      max: 7,
    });
    service(mb, q, P, f0, H, b.floors - 1, fh, rng, lod, { ac: 0.6 });
    partyWalls(mb, q, P, f0, H, b.floors - 1, fh, rng, lod);
    life(b, mb, lod, P, rng, { trade: 'shop', signs: false });
  },
});

// ============================================================================================== 4 flagship with a skin: blades, waves, portholes, floating frames
const flagSkin = arch('flag_skin', '表皮旗舰店', {
  zones: { COMMERCIAL: 0.85, MIXED: 0.35, CBD: 0.08, WATERFRONT: 0.08 },
  w: [7, 30],
  d: [12, 36],
  floors: [4, 9],
  floorH: 4,
  int: [0.3, 1],
  plan(b, rng) {
    const kind = rng.pick(['blades', 'waves', 'holes', 'frames']),
      wall = vary(
        rng,
        rng.pick(
          kind === 'holes' ? [...PASTEL, 0xf4f2ec, 0xe8604c, 0x35a3a8] : [0xf4f2ec, 0xeef1f2, 0xf2ede4, 0xead2bd],
        ),
        0.04,
      ),
      roof = rng.pick(ROOFS),
      skin = rng.pick([0xf6f4ee, 0xf6f4ee, 0xe8d3a4, 0xc79a6c, 0xdfe6ec, 0xd98b66]),
      S = site(b, rng, { front: [0.95, 1.8] }),
      q = S.q,
      fh = 4,
      f0 = rng.f(4.2, 5.2),
      H = f0 + (b.floors - 1) * fh,
      up = kind === 'blades' || kind === 'waves' ? rng.f(0.5, 2) : rng.f(0, 0),
      ph = rng.f(0, TAU),
      k1 = rng.f(0.25, 0.6),
      k2 = rng.f(0.12, 0.3),
      glass = vary(rng, rng.pick(GLASS), 0.05);
    const front =
        kind === 'blades'
          ? M.CURTAIN_GRID
          : kind === 'waves'
            ? M.CURTAIN_BLUE
            : kind === 'holes'
              ? M.METAL_PANEL
              : M.PLASTER,
      P = {
        ...S,
        kind,
        wall,
        roof,
        skin,
        fh,
        f0,
        H,
        up,
        ph,
        k1,
        k2,
        glass,
        acc: rng.pick(POP),
        sg: slot(rng, 'fashion'),
        pl: slot(rng, 'fashion', 's'),
        front,
        far: kind === 'holes' || kind === 'frames' ? wall : mixHex(skin, 0x9cc7ea, 0.35),
        fac: kind === 'blades' ? FAR.FINS : kind === 'waves' ? FAR.RIBBON : FAR.PUNCHED,
      };
    P.boxes = [
      {
        ...q,
        y0: 0,
        y1: H,
        mats: sides(S, kind === 'blades' || kind === 'waves' ? -1 : front),
        mats2: sides(
          S,
          kind === 'blades'
            ? M.CURTAIN_FINS
            : kind === 'waves'
              ? M.WIN_RIBBON
              : kind === 'holes'
                ? M.WIN_SMALL
                : M.WIN_PUNCHED,
        ),
        bay: kind === 'holes' ? 1.8 : 2.4,
      },
    ];
    return P;
  },
  draw(b, mb, lod, rng, P) {
    const { q, f0, fh, H, kind } = P,
      r = sub(rng),
      glassy = kind === 'blades' || kind === 'waves',
      B = mass(mb, b, lod, P, P.boxes, {
        hex: lod > 1 ? P.far : P.wall,
        roof: P.roof,
        floorH: fh,
        ground: { h: f0, mats: sides(P, -1, M.PLASTER, M.PLASTER), hex: P.wall },
        edge: { kind: 'coping', h: 0.9, hex: P.wall },
      });
    ground(b, mb, lod, P);
    for (const s of P.open) {
      const t = sub(r);
      onSide(mb, q, s, (L) => {
        const f = s === 'f',
          T = H + (Math.abs(P.up - 0.9) < 0.05 ? 1 : P.up),
          wave = (x, y) => 0.5 + 0.5 * Math.sin(x * P.k1 + P.ph + Math.sin(y * P.k2 + P.ph) * 2.1),
          A = 0.24,
          D = 0.36;
        displayRow(
          mb,
          L,
          f0,
          {
            hex: kind === 'holes' ? mixHex(P.wall, 0xffffff, 0.3) : P.wall,
            mat: M.PLASTER,
            bay: 4,
            pier: 0.4,
            head: 0.8,
            doorAt: f ? (P.left ? 0.1 : 0.9) : -1,
            frame: 0xf4f4f0,
            plinth: 0.25,
          },
          lod,
        );
        if (glassy && lod < 2) mb.facade(0, 0, L, 0, f0, H, P.front, 2.4, fh, P.glass);
        if (kind === 'blades' && lod < 2) {
          const n = clamp(Math.round(L / (lod ? 2.2 : 0.62)), 3, 44),
            m = lod ? 1 : clamp(Math.round((T - f0) / 3.2), 3, 9),
            w = lod ? 0.2 : 0.07;
          mb.use(P.skin, M.PLAIN);
          for (let i = 0; i <= n; i++) {
            const x = lerp(w / 2, L - w / 2, i / n);
            for (let j = 0; j < m; j++) {
              const y = lerp(f0 + 0.15, T, j / m),
                y1 = lerp(f0 + 0.15, T, (j + 1) / m),
                d = A + D * wave(x, y),
                e = A + D * wave(x, y1),
                a = x - w / 2,
                c = x + w / 2,
                z = 0;
              mb.quad([a, y, d], [c, y, d], [c, y1, e], [a, y1, e]);
              mb.quad([a, y, z], [a, y, d], [a, y1, e], [a, y1, z]);
              mb.quad([c, y, d], [c, y, z], [c, y1, z], [c, y1, e]);
              if (j === m - 1) mb.quad([a, y1, e], [c, y1, e], [c, y1, z], [a, y1, z]);
              if (y1 > H + 0.1 && !lod) mb.quad([c, Math.max(y, H), z], [a, Math.max(y, H), z], [a, y1, z], [c, y1, z]);
            }
          }
          mb.use(P.wall, M.METAL_PANEL).box(0, f0 - 0.15, 0, L, f0 + 0.1, 0.3, 'xXyYZ');
        }
        if (kind === 'waves' && lod < 2) {
          const step = lod ? 2.6 : clamp((T - f0) / 26, 0.8, 1.3),
            n = Math.floor((T - f0 - 0.1) / step),
            m = lod ? 2 : clamp(Math.round(L / 1.1), 4, 18),
            th = lod ? 0.3 : 0.13;
          mb.use(P.skin, M.PLAIN);
          for (let j = 0; j <= n; j++) {
            /* clear of the coping */ const y9 = f0 + j * step,
              y = Math.abs(y9 - H - 0.82) < 0.09 ? y9 - 0.2 : y9;
            for (let i = 0; i < m; i++) {
              const a = (i * L) / m,
                c = ((i + 1) * L) / m,
                d = A + D * wave(a, y),
                e = A + D * wave(c, y);
              mb.quad([a, y, d], [c, y, e], [c, y + th, e], [a, y + th, d]);
              mb.quad([a, y + th, d], [c, y + th, e], [c, y + th, 0], [a, y + th, 0]);
              mb.quad([a, y, 0], [c, y, 0], [c, y, e], [a, y, d]);
              if (i === 0) mb.quad([a, y, 0], [a, y, d], [a, y + th, d], [a, y + th, 0]);
              if (i === m - 1) mb.quad([c, y, e], [c, y, 0], [c, y + th, 0], [c, y + th, e]);
            }
          }
          if (!lod && P.up > 0.9) {
            const n2 = Math.round(L / 2.5);
            mb.use(STEEL, M.PLAIN);
            for (let i = 0; i <= n2; i++)
              mb.cbox(lerp(0.3, L - 0.3, i / n2), H + 0.9, -0.12, 0.08, P.up - 0.8, 0.08, 'xXzZY');
          }
        }
        if (kind === 'holes' && lod < 2) {
          const g = lod ? 3.2 : Math.max(1.35, Math.sqrt((L * (H - f0)) / 170)),
            nx = Math.max(1, Math.round((L - 0.6) / g)),
            ny = Math.round((H - f0 - 0.6) / g),
            sg = lod ? 6 : 12;
          for (let j = 0; j < ny; j++)
            for (let i = 0; i < nx; i++) {
              const x = 0.3 + ((i + (j % 2 ? 0.75 : 0.25)) * (L - 0.6)) / nx,
                y = f0 + 0.3 + ((j + 0.5) * (H - f0 - 0.6)) / ny,
                v = wave(x * 1.3, y * 1.5),
                R = g * (0.16 + 0.27 * v),
                c = t.next();
              if (R < 0.26 && !lod) {
                mb.use(mixHex(P.wall, 0x3a4660, 0.25), M.PLAIN);
                disc(mb, x, y, 0.035, R, 8);
                continue;
              }
              if (!lod) {
                mb.use(mixHex(P.wall, 0xffffff, 0.55), M.PLAIN);
                disc(mb, x, y, 0.035, R * 1.12, sg);
              }
              porthole(mb, x, y, lod ? 0.12 : 0.07, R, sg, c < 0.12 ? mixHex(P.acc, 0xffffff, 0.3) : P.glass);
            }
        }
        if (kind === 'frames') {
          const n = Math.max(1, Math.round(L / 3.1)),
            F = b.floors - 1;
          for (let j = 0; j < F; j++)
            for (let i = 0; i < n; i++) {
              const w = (L / n) * t.f(0.42, 0.8),
                h = fh * t.f(0.4, 0.8),
                x = ((i + 0.5) * L) / n + (L / n - w - 0.4) * t.f(-0.5, 0.5),
                y = f0 + (j + 0.5) * fh + (fh - h - 0.4) * t.f(-0.5, 0.5),
                d = t.pick([0.18, 0.35, 0.55]),
                c = t.chance(0.2) ? P.acc : P.skin,
                on = t.chance(0.9),
                pl = t.chance(0.16);
              if (lod > 1 || !on || (lod && (i + j) % 2)) continue;
              const a = x - w / 2,
                e = x + w / 2,
                y0 = y - h / 2,
                y1 = y + h / 2;
              if (lod) {
                mb.use(P.glass, M.GLASS);
                qz(mb, a, y0, e, y1, 0.14);
                continue;
              }
              mb.use(c, M.PLAIN).box(a, y0, 0, e, y1, d, 'xXyY');
              sash(mb, a, y0, e, y1, d, { t: 0.13, rec: 0.12, hex: c, nx: w > 1.8 ? 2 : 1, glass: P.glass });
              if (pl && w > 1) mb.sign('s', P.pl, x, y, d + 0.04, Math.min(w, h) * 0.5);
            }
        }
        const bw = Math.min(L * 0.5, 4);
        board(
          mb,
          'h',
          P.sg,
          f ? L * (P.left ? 0.62 : 0.38) : L / 2,
          f0 - 0.42,
          0,
          Math.min(bw, 2.7),
          Math.min(bw, 2.7) / 4,
          lod,
          { d: 0.1 },
        );
        if (f && kind !== 'frames' && L > 8)
          board(mb, 's', P.pl, P.left ? 1.5 : L - 1.5, H - 1.9, glassy ? 0.62 : 0.05, 2, 2, lod, { rim: P.acc });
      });
    }
    roofStuff(mb, q, H, rng, lod, { density: 0.5, home: false, garden: P.ph > 4, hex: P.wall, max: 7 });
    service(mb, q, P, f0, H, b.floors - 1, fh, rng, lod, { ac: 0.6 });
    partyWalls(mb, q, P, f0, H, b.floors - 1, fh, rng, lod);
    life(b, mb, lod, P, rng, { trade: 'shop', signs: false });
  },
});
/** Round window: one lit cell of a curtain wall pattern on a disc. */
function porthole(mb, x, y, z, r, n, hex) {
  mb.use(hex, M.CURTAIN_BLUE, clamp(Math.round(r * 25), 1, 255), clamp(Math.round(r * 25), 1, 255));
  const k = mb.nv,
    u = Math.round(x * 3),
    v = Math.round(y * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU,
      c = Math.cos(a),
      s = Math.sin(a);
    mb.v(x + c * r, y + s * r, z, 0, 0, 1, u + 0.5 + c * 0.4, v + 0.55 + s * 0.4);
  }
  for (let i = 1; i < n - 1; i++) mb.i3(k, k + i, k + i + 1);
}

// ============================================================================================== 5 flagship of stacked, shifted cubes
const flagCubes = arch('flag_cubes', '叠盒旗舰店', {
  zones: { COMMERCIAL: 0.8, MIXED: 0.4, WATERFRONT: 0.1 },
  w: [9, 40],
  d: [13, 42],
  floors: [4, 9],
  floorH: 4,
  int: [0.35, 1],
  plan(b, rng) {
    const wall = vary(rng, rng.pick(WHITE), 0.03),
      roof = rng.pick(ROOFS),
      S = site(b, rng, { front: [1.4, 2.4], back: [1.2, 2.6] }),
      q = S.q,
      W = q.x1 - q.x0,
      D = q.z1 - q.z0,
      fh = 4,
      f0 = 4.6,
      H = f0 + (b.floors - 1) * fh,
      acc = rng.pick([...POP, ...WARM]),
      k = clamp(Math.round(b.floors / rng.f(1.5, 2.4)), 3, 5),
      skins = rng.shuffle([
        [M.CURTAIN_BLUE, 0xb5d8f2, 2],
        [M.LOUVER, wall, 3],
        [M.CURTAIN_GRID, 0xc9e4f4, 2],
        [M.CURTAIN_FINS, 0xf0ece2, 1.6],
        [M.METAL_PANEL, acc, 3],
        [M.WIN_LOFT, 0xf0e8da, 4],
        [M.WOOD_LATTICE, 0xd3ae82, 2],
        [M.CURTAIN_WARM, 0xf2ede4, 2.4],
      ]),
      sgn = rng.sign(),
      zu = Math.max(0.6, rng.f(0.02, 0.06) * D); // zu: the backs step so that no two neighbours are flush
    const P = {
      ...S,
      wall,
      roof,
      fh,
      f0,
      H,
      acc,
      sg: slot(rng, 'fashion'),
      fac: FAR.CURTAIN,
      far: mixHex(wall, 0x9cc7ea, 0.3),
      boxes: [],
    };
    let y = 0,
      f = 0;
    for (let i = 0; i < k; i++) {
      const last = i === k - 1,
        n = last ? b.floors - f : Math.max(1, Math.round((b.floors - f) / (k - i) + rng.f(-0.6, 0.6))),
        h = f === 0 ? f0 + (n - 1) * fh : n * fh,
        s = i % 2 ? sgn : -sgn,
        lo = i === 0 ? 1 : 0,
        a = Math.max(0.65, rng.f(0.04, 0.16) * W),
        zf = rng.f(0, 1),
        sk = skins[i % skins.length];
      if (n < 1) break;
      P.boxes.push({
        x0: q.x0 + (s < 0 ? 0 : a) + lo * 0.3,
        x1: q.x1 - (s > 0 ? 0 : a) - lo * 0.3,
        z0: q.z0 + (i ? (last ? 3 : 2 - (i % 2)) * zu : 0),
        z1: q.z1 + (i === 0 ? -0.7 : i % 2 ? 0.75 - zf * 0.3 : -0.5 - zf * Math.min(2.6, D * 0.12)),
        y0: y,
        y1: y + h,
        sk,
        hex: i === 0 ? 0xe9ecee : sk[1],
        mats: i === 0 ? sides(S, M.STORE_GLASS) : sides({ R: true, L: true }, sk[0]),
        bay: i === 0 ? 3.4 : sk[2],
      });
      y += h;
      f += n;
      if (f >= b.floors) break;
    }
    return P;
  },
  draw(b, mb, lod, rng, P) {
    const { q, f0, fh } = P,
      r = sub(rng),
      B = mass(mb, b, lod, P, P.boxes, {
        hex: P.wall,
        roof: P.roof,
        floorH: fh,
        ground: { h: f0, mats: sides(P, -1, M.PLASTER, M.PLASTER), hex: 0xe9ecee },
        edge: { kind: 'rail', rail: 'glass', h: 1.05, hex: 0xe9ecee, mat: M.METAL_PANEL },
      });
    ground(b, mb, lod, P, [P.boxes[0]]);
    B.forEach((e, i) => {
      const s = sub(r),
        up = B[i + 1];
      if (i) under(mb, e, [B[i - 1]], mixHex(P.wall, 0xc79a6c, i % 2 ? 0.5 : 0), i % 2 ? M.WOOD : M.PLASTER);
      if (i)
        for (const w of e.walls)
          onWall(mb, w.x0, w.z0, w.x1, w.z1, (L) => {
            if (lod > 1 || L < 1) return;
            const t = mixHex(e.hex, 0xffffff, 0.6),
              o = lod ? 0.12 : 0.1;
            mb.use(t, M.PLAIN);
            mb.box(0, e.y0, 0, L, e.y0 + 0.3, o, 'xXyYZ');
            mb.box(0, e.y1 - 0.32, 0, L, e.y1 - 0.03, o, 'xXyYZ');
            if (!lod) {
              mb.box(0, e.y0 + 0.3, 0, 0.22, e.y1 - 0.32, o, 'XZ');
              mb.box(L - 0.22, e.y0 + 0.3, 0, L, e.y1 - 0.32, o, 'xZ');
            }
          });
      const lit = s.chance(0.6),
        pl = slot(s, 'fashion', 's'),
        ps = s.next(),
        tr = s.i(1, 3);
      if (i && lit)
        onWall(mb, e.x0, e.z1, e.x1, e.z1, (L) => {
          const h = e.y1 - e.y0,
            a = Math.min(h * 0.5, L * 0.25, 2.6);
          if (e.sk[0] === M.METAL_PANEL)
            board(
              mb,
              'h',
              P.sg,
              L / 2,
              (e.y0 + e.y1) / 2,
              0,
              Math.min(L * 0.62, h * 2.4),
              Math.min(L * 0.62, h * 2.4) / 4,
              lod,
              { d: 0.12 },
            );
          else if (ps < 0.5) {
            let x = ps < 0.25 ? 1 + a / 2 : L - 1 - a / 2;
            const lo = B[i - 1],
              l = a / 2 + 0.08;
            if ([lo.x0, lo.x1].some((v) => [x - l, x + l].some((u) => Math.abs(e.x0 + u - v) < 0.22)))
              x += ps < 0.25 ? 0.4 : -0.4;
            /* not in the plane of the glass railing on the cube below */ board(
              mb,
              's',
              pl,
              x,
              (e.y0 + e.y1) / 2,
              0,
              a,
              a,
              lod,
              { rim: P.acc },
            );
          }
        });
      if (up) {
        const z0 = up.z1 + 0.35,
          z1 = e.z1 - 0.4;
        if (z1 - z0 > 0.8)
          plantBed(
            mb,
            e.x0 + 0.5,
            z1 - Math.min(1.4, z1 - z0),
            e.x1 - 0.5,
            z1,
            e.y1,
            { trees: tr, h: [1.6, 2.6] },
            s,
            lod,
          );
        for (const [a, c] of [
          [e.x0 + 0.4, up.x0 - 0.3],
          [up.x1 + 0.3, e.x1 - 0.4],
        ])
          if (c - a > 0.7)
            plantBed(mb, a, e.z0 + 1, c, Math.min(up.z1, e.z1) - 0.6, e.y1, { trees: 2, h: [1.5, 2.4] }, s, lod);
      }
    });
    streetWalls(
      mb,
      B,
      P,
      (L, e, w) => {
        const f = w.side === 'f';
        displayRow(
          mb,
          L,
          f0,
          {
            hex: 0xe3e8ec,
            mat: M.METAL_PANEL,
            bay: 3.6,
            pier: 0.18,
            head: 0.5,
            doorAt: f ? (P.left ? 0.2 : 0.8) : -1,
            frame: 0xf4f4f0,
            plinth: 0.12,
            rec: 0.2,
          },
          lod,
        );
        if (f)
          board(
            mb,
            'h',
            P.sg,
            L * (P.left ? 0.7 : 0.3),
            f0 - 0.27 - 0.02,
            0,
            Math.min(1.8, L * 0.3),
            Math.min(1.8, L * 0.3) / 4,
            lod,
            { d: 0.08 },
          );
      },
      { low: true },
    );
    if (!lod && B[1]) {
      mb.use(0xe9ecee, M.PLAIN);
      for (const x of [B[0].x0 + 0.5, B[0].x1 - 0.5]) {
        const z = B[1].z1 - 0.5;
        if (z - B[0].z1 > 0.5 && z < b.d / 2 - P.sd) mb.cyl(x, 0, z, 0.16, B[1].y0, 10, { cap: false });
      }
      mb.use(0xfff0cc, M.EMISSIVE, 140);
      const n = Math.round((q.x1 - q.x0) / 3),
        z = B[0].z1 + 0.35;
      if (B[1].z1 - B[0].z1 > 0.7)
        for (let i = 0; i < n; i++) {
          const x = lerp(B[0].x0 + 0.8, B[0].x1 - 0.8, (i + 0.5) / n);
          if (x > B[1].x0 + 0.4 && x < B[1].x1 - 0.4)
            mb.box(x - 0.3, B[1].y0 - 0.03, z, x + 0.3, B[1].y0 - 0.03, z + 0.18, 'y');
        }
    }
    const t = B[B.length - 1];
    roofStuff(mb, t, t.y1, rng, lod, { density: 0.4, home: false, garden: true, hex: P.wall, max: 6 });
    service(mb, B[0], P, f0, B[0].y1, Math.max(0, Math.round((B[0].y1 - f0) / fh)), fh, rng, lod, { stair: false });
    life(b, mb, lod, P, rng, { trade: 'shop', signs: false });
  },
});

// ============================================================================================== 6 cinema: art deco picture house or multiplex
const cinema = arch('cinema', '影城', {
  zones: { COMMERCIAL: 0.45, MIXED: 0.14 },
  w: [15, 62],
  d: [18, 52],
  floors: [4, 8],
  floorH: 4.3,
  int: [0.1, 1],
  plan(b, rng) {
    const deco = rng.chance(0.45),
      wall = vary(
        rng,
        rng.pick(
          deco
            ? [0xf0e3cf, 0xf6d9d2, 0xcfe6d6, 0xf3cfae, 0xe9dfcc]
            : [0xdfe3ea, 0xf2ede4, 0xe09a86, 0xa3b3dc, 0xcf8f8a, 0xe6d8c2],
        ),
        0.04,
      ),
      roof = rng.pick(ROOFS),
      acc = rng.pick([0xa8505c, 0xe8604c, 0x3f8f94, 0xf2b33c, 0x5b6fb5]),
      S = site(b, rng, { front: [1.5, 2.6], back: [2, 4] }),
      q = S.q,
      W = q.x1 - q.x0,
      D = q.z1 - q.z0,
      fh = 4.3,
      f0 = 5,
      H = f0 + (b.floors - 1) * fh,
      cx = (q.x0 + q.x1) / 2,
      m = Math.min(f0 + fh, H - fh),
      u = rng.next(),
      side = S.R ? 1 : S.L ? -1 : rng.sign();
    const P = { ...S, deco, wall, roof, acc, fh, f0, H, m, u, side, sg: slot(rng, 'cinema'), fac: FAR.PLAIN };
    if (deco) {
      const tw = clamp(W * 0.26, 3.6, 7),
        h1 = H - fh * 0.8;
      P.boxes = [
        { ...q, y0: 0, y1: h1, mats: sides(S, M.PLASTER), f: 1 },
        {
          x0: cx - tw / 2,
          x1: cx + tw / 2,
          z0: q.z1 - 4,
          z1: q.z1 + 0.5,
          y0: 0,
          y1: H + 3.5,
          mats: sides({ R: 1, L: 1 }, M.PLASTER, 0, M.PLASTER),
          hex: mixHex(wall, 0xffffff, 0.45),
          fin: true,
        },
      ];
      if (D > 24)
        P.boxes.push({
          x0: q.x0 + 1.5,
          x1: q.x1 - 1.5,
          z0: q.z0 + 1.5,
          z1: q.z0 + D * 0.55,
          y0: h1,
          y1: h1 + fh * 0.9,
          mats: M.CORRUGATED,
          hex: mixHex(wall, 0x9fb4c4, 0.4),
        });
    } else {
      const cut = q.x0 + W * (side > 0 ? 0.42 : 0.58),
        hi = [q.x0 - (S.L ? 0.4 : 0), cut],
        lo = [cut, q.x1 + (S.R ? 0.4 : 0)];
      if (side > 0) {
        hi.splice(0, 2, cut, lo[1]);
        lo.splice(0, 2, q.x0 - (S.L ? 0.4 : 0), cut);
      }
      P.boxes = [
        {
          x0: hi[0],
          x1: hi[1],
          z0: q.z0,
          z1: q.z1 + 0.55,
          y0: m,
          y1: H,
          mats: sides({ R: 1, L: 1 }, M.METAL_PANEL),
          hall: 1,
        },
        {
          x0: lo[0],
          x1: lo[1],
          z0: q.z0,
          z1: q.z1 - 1.2,
          y0: m,
          y1: H - fh * (b.floors > 5 ? 1.5 : 0.7),
          mats: sides({ R: 1, L: 1 }, M.CORRUGATED),
          hex: mixHex(wall, 0xe9ecee, 0.55),
          hall: 2,
        },
        { ...q, y0: 0, y1: m, mats: sides(S, M.STORE_GLASS), hex: 0xf0ece2, bay: 3.4 },
      ];
    }
    return P;
  },
  draw(b, mb, lod, rng, P) {
    const { q, f0, fh, H, m } = P,
      r = sub(rng),
      B = mass(mb, b, lod, P, P.boxes, {
        hex: P.wall,
        roof: P.roof,
        floorH: fh,
        ground: { h: f0, mats: sides(P, -1, M.PLASTER, M.PLASTER) },
        edge: { kind: P.deco ? 'cornice' : 'coping', h: 1 },
      });
    ground(
      b,
      mb,
      lod,
      P,
      P.boxes.filter((e) => e.y0 < 0.01),
    );
    const poster = (mb2, x, y, z, w, s) => {
      if (lod) return;
      const h = w * 1.4;
      mb.use(0x55657e, M.PLAIN).box(x - w / 2 - 0.08, y, z, x + w / 2 + 0.08, y + h + 0.16, z + 0.12, 'xXyYZ');
      mb.use(s.pick(POP), M.EMISSIVE, 40);
      qz(mb, x - w / 2, y + 0.08, x + w / 2, y + h + 0.08, z + 0.15);
      mb.sign('s', slot(s, 'cinema', 's'), x, y + h * 0.6, z + 0.185, w * 0.8, w * 0.8);
      mb.sign('h', slot(s, 'fashion'), x, y + 0.25, z + 0.185, w * 0.86, w * 0.215);
    };
    streetWalls(
      mb,
      B,
      P,
      (L, e, w) => {
        const s = sub(r),
          f = w.side === 'f';
        if (e.fin && !f) return L > 0.05 && lod < 2 && (mb.use(e.hex, M.PLASTER), qz(mb, 0, 0, L, f0, 0));
        displayRow(
          mb,
          L,
          f0,
          {
            hex: P.deco ? mixHex(P.wall, P.acc, 0.35) : 0xe3e0d8,
            mat: P.deco ? M.TILE_SMALL : M.METAL_PANEL,
            bay: e.fin ? 20 : 3.8,
            pier: e.fin ? 0.5 : P.deco ? 1.45 : 0.6,
            head: 0.9,
            doorAt: f && !(P.deco && !e.fin) ? 0.5 : -1,
            doorW: 1.6,
            frame: P.deco ? 0xc79a6c : 0xc9d2d8,
          },
          lod,
        );
        const n = Math.max(1, Math.round(L / 3.8));
        if (!e.fin && P.deco) for (let i = 1; i < Math.min(n, 5); i++) poster(mb, (i * L) / n, 1.1, 0.02, 1.05, s);
      },
      { low: true, min: 0 },
    );
    if (lod < 2)
      onSide(mb, q, 'f', (L) => {
        // marquee: lit box with bulbs on its edge
        const mw = P.deco ? Math.min(L * 0.7, 12) : Math.min(L * 0.8, 20),
          d = Math.min(P.gap + 0.5, 2.6),
          y = f0 - 0.55,
          h = P.deco ? 1.25 : 0.7,
          a = L / 2 - mw / 2,
          c = L / 2 + mw / 2,
          z = P.deco ? 0.5 : 0;
        mb.use(P.acc, M.PLAIN).box(a, y, z, c, y + h, d, 'xXyYZ');
        if (!lod) {
          mb.use(0xfffaf0, M.EMISSIVE, 90);
          if (P.deco) {
            qz(mb, a + 0.25, y + 0.25, c - 0.25, y + h - 0.25, d + 0.035);
            for (const k of mw > 9 ? [-1, 0, 1] : [0])
              mb.sign(
                'h',
                k ? (k > 0 ? 92 : 84) : P.sg,
                L / 2 + k * mw * 0.31,
                y + h / 2,
                d + 0.07,
                (h - 0.55) * 4,
                h - 0.55,
              );
          }
          mb.use(0xfff0cc, M.EMISSIVE, 150);
          for (let i = 0; i < 4; i++) {
            const x = lerp(a + 0.9, c - 0.9, i / 3);
            mb.box(x - 0.45, y - 0.03, z + 0.4, x + 0.45, y - 0.03, d - 0.4, 'y');
          }
          bulbs(mb, a, c, y + 0.12, d, lod, { step: 0.42 });
          bulbs(mb, a, c, y + h - 0.12, d, lod, { step: 0.42 });
        }
      });
    if (P.deco) {
      const t = B[1],
        L = t.x1 - t.x0;
      onWall(mb, t.x0, t.z1, t.x1, t.z1, (W) => {
        const w = Math.min(W * 0.52, (t.y1 - f0 - 3) / 4);
        board(mb, 'v', SLOT.cinema[1][0], W / 2, f0 + 1.3 + w * 2, 0, w, w * 4, lod, {
          rim: P.acc,
          d: 0.35,
          neon: 0xffc86a,
        });
        if (lod < 2) {
          mb.use(P.acc, M.PLASTER);
          const o = lod ? 0.12 : 0.18;
          for (const k of [0.06, 0.13])
            for (const x of [W * k, W * (1 - k)])
              mb.box(x - 0.09, f0 + 0.9, 0, x + 0.09, t.y1 - 0.4 - k * 6, o, 'xXyYZ');
        }
      });
      if (lod < 2) {
        mb.use(P.acc, M.PLAIN).cbox((t.x0 + t.x1) / 2, t.y1, (t.z0 + t.z1) / 2, L * 0.5, 0.8, 2.2, 'xXzZY');
        mb.cbox((t.x0 + t.x1) / 2, t.y1 + 0.8, (t.z0 + t.z1) / 2, L * 0.28, 0.8, 1.3, 'xXzZY');
        if (!lod) mb.cyl((t.x0 + t.x1) / 2, t.y1 + 1.6, (t.z0 + t.z1) / 2, 0.08, 2.6, 6, { r1: 0.02 });
      }
      for (const w of B[0].walls)
        if (P.open.includes(w.side) && w.side !== 'b')
          onWall(mb, w.x0, w.z0, w.x1, w.z1, (W) => {
            const y1 = B[0].y1;
            if (lod > 1 || W < 2) return;
            mb.use(P.acc, M.PLASTER);
            for (let i = 0; i < 3; i++) {
              const y = y1 - 1.1 - i * 0.55;
              mb.box(0, y, 0, W, y + 0.22, lod ? 0.12 : 0.14, 'xXyYZ');
            }
            const n = Math.max(1, Math.round(W / 3.4));
            for (let i = 0; i < n; i++) {
              const x = ((i + 0.5) * W) / n,
                y = f0 + 1.9,
                h = Math.max(2, y1 - y - 3.6);
              if (P.u < 0.4) {
                porthole(mb, x, y + h * 0.5, lod ? 0.12 : 0.08, 0.75, lod ? 6 : 14, 0xc9e4f4);
                if (!lod) {
                  mb.use(P.acc, M.PLAIN);
                  disc(mb, x, y + h * 0.5, 0.04, 0.95, 16);
                }
              } else {
                mb.use(0xc9e4f4, M.CURTAIN_BLUE, 9, 40);
                const o = lod ? 0.12 : 0.04;
                mb.quad(
                  [x - 0.45, y, o],
                  [x + 0.45, y, o],
                  [x + 0.45, y + h, o],
                  [x - 0.45, y + h, o],
                  [
                    [0, 0],
                    [1, 0],
                    [1, Math.max(1, Math.round(h / 3))],
                    [0, Math.max(1, Math.round(h / 3))],
                  ],
                );
                if (!lod) {
                  mb.use(P.acc, M.PLASTER).box(x - 0.62, y + h, 0, x + 0.62, y + h + 0.16, 0.35, 'xXyYZ');
                }
              }
            }
          });
    } else {
      const e = B[0],
        f = B[1];
      for (const c of [e, f]) under(mb, c, [B[2]], 0xe9ecee, M.METAL_PANEL);
      onWall(mb, e.x0, e.z1, e.x1, e.z1, (L) => {
        const h = e.y1 - e.y0,
          sw = Math.min(L * 0.78, 15),
          sh = Math.min(h * 0.5, sw * 0.55);
        if (P.u < 0.55) screen(mb, L / 2 - sw / 2, e.y0 + 1, L / 2 + sw / 2, e.y0 + 1 + sh, 0, lod);
        else {
          const n = Math.max(2, Math.round(L / 3.6)),
            w = (L * 0.86) / n - 0.35;
          for (let i = 0; i < n; i++) {
            const x = L * 0.07 + (i + 0.5) * ((L * 0.86) / n),
              c = POP[(i * 3 + b.seed) % POP.length];
            if (lod > 1) continue;
            mb.use(mixHex(c, 0xffffff, 0.15), M.EMISSIVE, 30).box(
              x - w / 2,
              e.y0 + 0.9,
              0,
              x + w / 2,
              e.y0 + 0.9 + sh,
              lod ? 0.12 : 0.1,
              lod ? 'Z' : 'xXyYZ',
            );
            if (!lod) {
              mb.sign(
                's',
                SLOT.shop[2][(i * 5 + b.seed) % 12],
                x,
                e.y0 + 0.9 + sh * 0.58,
                0.14,
                Math.min(w, sh) * 0.72,
                Math.min(w, sh) * 0.72,
              );
            }
          }
        }
        const y = e.y0 + sh + 1.6,
          bw = Math.min(L * 0.84, (e.y1 - y - 0.6) * 4, 13);
        board(mb, 'h', P.sg, L / 2, y + bw / 8 + 0.2, 0, bw, bw / 4, lod, { rim: P.acc, neon: 0xffc86a });
      });
      onWall(mb, f.x0, f.z1, f.x1, f.z1, (L) => {
        if (lod < 2) {
          mb.use(P.acc, M.PLASTER);
          const o = lod ? 0.12 : 0.05;
          for (let i = 0; i < 3; i++) mb.box(0, f.y0 + 1.2 + i * 1.1, 0, L, f.y0 + 1.6 + i * 1.1, o, 'Z');
        }
        const w = Math.min(1.5, L * 0.2, (f.y1 - f.y0 - 1) / 4);
      });
      if (lod < 2) {
        const ts = Math.min(2.2, B[2].z1 - f.z1);
      }
      if (!lod)
        railing(
          mb,
          [
            [f.x0 + 0.2, q.z1 - 0.15],
            [f.x1 - 0.2, q.z1 - 0.15],
          ],
          m,
          { kind: 'glass', h: 1.36 /* always over the coping */ },
        );
      onSide(mb, q, P.side > 0 ? 'f' : 'f', (L) => {
        const x = P.side > 0 ? 0.55 : L - 0.55;
        blades(mb, P, x, m + 1.2, Math.min(H - 1, m + 8.5), -1.2, { group: 'fun', w: 1.15 }, r, lod);
      });
    }
    const t = B[0];
    roofStuff(
      mb,
      { x0: Math.max(t.x0, q.x0) + 0.3, x1: Math.min(t.x1, q.x1) - 0.3, z0: t.z0, z1: t.z1 - (P.deco ? 4.4 : 0.4) },
      t.y1,
      rng,
      lod,
      { big: true, density: 0.45, avoid: P.deco && B[2] ? [B[2]] : [], hex: P.wall, max: 6 },
    );
    service(mb, q, P, f0, P.deco ? B[0].y1 : m, Math.max(1, P.deco ? b.floors - 2 : 1), fh, rng, lod, {
      ac: 0.8,
      stair: P.deco,
    });
    partyWalls(mb, q, P, f0, P.deco ? B[0].y1 : m, 2, fh, rng, lod);
    life(b, mb, lod, P, rng, { trade: 'food', signs: false });
  },
});

// ============================================================================================== 7 game centre
function claw(mb, x, z, hex, lod) {
  if (lod) return;
  mb.use(hex, M.PLAIN).cbox(x, 0, z, 0.86, 0.85, 0.86, 'xXzZ');
  mb.use(0xd9eef8, M.GLASS).cbox(x, 0.85, z, 0.8, 0.85, 0.8, 'xXzZ');
  mb.use(mixHex(hex, 0xffffff, 0.4), M.EMISSIVE, 120).cbox(x, 1.7, z, 0.9, 0.3, 0.9, 'xXyYzZ');
  mb.use(0xfff0cc, M.PLAIN);
  qz(mb, x - 0.3, 0.45, x + 0.3, 0.72, z + 0.45);
}
/** Rooftop figure of a game centre: capsule machine, bowling pin, dice, joystick. */
function giant(mb, x, z, y, kind, s, hex, lod) {
  const g = lod > 1 ? 6 : lod ? 9 : 18;
  if (kind === 0) {
    mb.use(hex, M.PLAIN).cyl(x, y, z, s * 0.62, s * 0.62, g, { r1: s * 0.52 });
    mb.use(0xf4f1ea, M.PLAIN).cyl(x, y + s * 0.62, z, s * 0.85, s * 0.18, g);
    mb.use(0xd9eef8, M.GLASS).sphere(x, y + s * 1.62, z, s * 0.95, g, lod ? 5 : 9);
    mb.use(hex, M.PLAIN).cyl(x, y + s * 2.46, z, s * 0.42, s * 0.24, g, { capBottom: true });
    if (!lod)
      for (let i = 0; i < 12; i++) {
        const a = i * 2.4,
          k = s * 0.97;
        mb.use(POP[i % POP.length], M.PLAIN).sphere(
          x + Math.cos(a) * k * 0.86,
          y + s * (1.12 + (i % 4) * 0.19),
          z + Math.sin(a) * k * 0.86,
          s * 0.2,
          7,
          5,
        );
      }
  } else if (kind === 1) {
    const p = [
      [0.5, 0],
      [0.72, 0.9],
      [0.62, 1.5],
      [0.3, 2.1],
      [0.27, 2.4],
      [0.4, 2.85],
      [0.32, 3.2],
      [0.05, 3.35],
    ];
    for (let i = 0; i < p.length - 1; i++)
      mb.use(i === 3 ? hex : 0xf8f6f0, M.PLAIN).cyl(
        x,
        y + p[i][1] * s,
        z,
        p[i][0] * s,
        (p[i + 1][1] - p[i][1]) * s,
        g,
        { r1: p[i + 1][0] * s, cap: i === p.length - 2 },
      );
  } else if (kind === 2) {
    const a = s * 1.7,
      c = a / 2;
    at(mb, x, y + 0.3, z, 0.5, () => {
      mb.use(0x7d8894, M.PLAIN).cbox(0, -0.3, 0, a * 0.5, 0.3, a * 0.5, 'xXzZ');
      mb.use(hex, M.PLAIN).box(-c, 0, -c, c, a, c, 'xXyYzZ');
      if (lod) return;
      mb.use(0xfaf6ee, M.PLAIN);
      const dots = {
        f: [[0.5, 0.5]],
        r: [
          [0.25, 0.25],
          [0.75, 0.75],
          [0.5, 0.5],
        ],
        b: [
          [0.25, 0.25],
          [0.75, 0.75],
          [0.25, 0.75],
          [0.75, 0.25],
        ],
        l: [
          [0.25, 0.25],
          [0.75, 0.75],
        ],
      };
      for (const f in dots)
        onSide(mb, { x0: -c, x1: c, z0: -c, z1: c }, f, (L) => {
          for (const [u, v] of dots[f]) disc(mb, u * L, v * a, 0.035, a * 0.1, 10);
        });
    });
  } else {
    mb.use(0x7d8894, M.PLAIN).cbox(x, y, z, s * 1.6, s * 0.5, s * 1.4, 'xXzZY');
    beam(mb.use(0xe9ecee, M.PLAIN), [x, y + s * 0.5, z], [x + s * 0.35, y + s * 2.1, z], s * 0.22, s * 0.22, false);
    mb.use(hex, M.PLAIN).sphere(x + s * 0.4, y + s * 2.4, z, s * 0.48, g, lod ? 5 : 9);
    if (!lod) mb.use(0xf2b33c, M.EMISSIVE, 90).cyl(x - s * 0.5, y + s * 0.5, z + s * 0.35, s * 0.18, s * 0.14, 10);
  }
}
const arcade = arch('arcade', '电玩中心', {
  zones: { COMMERCIAL: 0.75, MIXED: 0.3 },
  w: [7.5, 34],
  d: [12, 38],
  floors: [4, 8],
  floorH: 3.8,
  int: [0.05, 0.95],
  plan(b, rng) {
    const style = rng.pick(['checker', 'stripes', 'pixel', 'pixel']),
      hue = rng.i(0, POP.length - 1),
      wall = vary(
        rng,
        rng.pick([mixHex(POP[hue], 0xffffff, 0.35), 0xf4f1ea, mixHex(POP[hue], 0xffffff, 0.6), 0xb5abdc]),
        0.04,
      ),
      roof = rng.pick(ROOFS),
      S = site(b, rng, { front: [1, 1.8] }),
      q = S.q,
      fh = 3.8,
      f0 = 4.6,
      H = f0 + (b.floors - 1) * fh,
      fin = rng.f(1.4, 3.4);
    return {
      ...S,
      style,
      wall,
      roof,
      acc: POP[hue],
      c2: POP[(hue + 3) % 8],
      c3: POP[(hue + 5) % 8],
      fh,
      f0,
      H,
      fin,
      sg: slot(rng, 'arcade'),
      vs: slot(rng, 'arcade', 'v'),
      fig: rng.i(0, 3),
      art: rng.pick(Object.keys(ART)),
      on: rng.chance(0.7),
      boxes: [{ ...q, y0: 0, y1: H, mats: sides(S, M.METAL_PANEL), hex: wall }],
      fac: FAR.PLAIN,
    };
  },
  draw(b, mb, lod, rng, P) {
    const { q, f0, fh, H } = P,
      r = sub(rng),
      B = mass(mb, b, lod, P, P.boxes, {
        hex: P.wall,
        roof: P.roof,
        floorH: fh,
        ground: { h: f0, mats: sides(P, -1, M.PLASTER, M.PLASTER) },
        edge: { kind: 'plain', h: 1, hex: P.wall },
      });
    ground(b, mb, lod, P);
    for (const s of P.open) {
      const t = sub(r);
      onSide(mb, q, s, (L) => {
        const f = s === 'f',
          top = f0 - 1.05,
          rec = 2.1,
          F = b.floors - 1,
          n = clamp(Math.floor((L - 1.8) / 1.02), 1, 22),
          C = Array.from({ length: 26 }, () => [t.pick(POP), t.chance(0.82), t.next()]);
        if (lod < 2) {
          if (lod) mb.facade(0, 0, L, 0, 0, f0, M.STORE_GLASS, 3, f0, P.acc);
          else if (!f)
            displayRow(mb, L, f0, { hex: P.acc, mat: M.METAL_PANEL, bay: 4, pier: 0.8, head: 1.05, doorAt: -1 }, lod);
          else {
            mb.use(P.acc, M.METAL_PANEL);
            qz(mb, 0, top, L, f0, 0);
            qz(mb, 0, 0, 0.35, top, 0);
            qz(mb, L - 0.35, 0, L, top, 0);
            hollow(mb, 0.35, 0, -rec, L - 0.35, top, 0, 'xXY');
            mb.use(0xdfe3ee, M.PAVING, 2).box(0.35, 0, -rec, L - 0.35, 0, 0, 'Y');
            mb.use(0xf3e6d8, M.EMISSIVE, 45);
            qz(mb, 0.35, 0, L - 0.35, top, -rec);
            mb.use(0xfff0cc, M.EMISSIVE, 170);
            for (let i = 0; i < Math.round(L / 2.4); i++) {
              const x = ((i + 0.5) * L) / Math.round(L / 2.4);
              mb.box(x - 0.6, top - 0.03, -1.4, x + 0.6, top - 0.03, -1.15, 'y');
            }
            const gap = P.left ? 0.28 : 0.72;
            for (let i = 0; i < n; i++) {
              const x = 0.9 + ((i + 0.5) * (L - 1.8)) / n;
              if (Math.abs(x / L - gap) * L < 1.15) continue;
              if (C[i][1]) claw(mb, x, -0.55 - (C[i][2] < 0.3 ? 0.25 : 0), C[i][0], lod);
              if (C[i][2] > 0.25) {
                mb.use(C[(i + 7) % 26][0], M.EMISSIVE, 70);
                qz(mb, x - 0.42, 1.35, x + 0.42, 2.25, -rec + 0.04);
                mb.use(0x55657e, M.PLAIN).cbox(x, 0, -rec + 0.35, 0.8, 1.25, 0.62, 'xXYZ');
              }
            }
          }
          bulbs(mb, 0.3, L - 0.3, top + 0.12, 0, lod, { step: 0.4 });
        }
        if (P.style === 'checker') {
          const nx = Math.max(2, Math.round(L / 2.4)),
            ny = F * 2;
          for (let j = 0; j < ny; j++)
            for (let i = 0; i < nx; i++) {
              const k = t.next(),
                c = t.pick([P.acc, P.c2, P.c3, 0xf6f3ea]);
              if (k > 0.4 || lod > 1 || (lod && k > 0.22)) continue;
              const a = (i * L) / nx,
                y = f0 + (j * fh) / 2,
                d = lod ? 0.12 : k < 0.15 ? 0.22 : 0.05;
              mb.use(k < 0.09 ? 0xc9e4f4 : c, k < 0.09 ? M.GLASS : M.METAL_PANEL).box(
                a + 0.06,
                y + 0.06,
                0,
                a + L / nx - 0.06,
                y + fh / 2 - 0.06,
                d,
                lod ? 'Z' : 'xXyYZ',
              );
            }
        } else if (P.style === 'stripes') {
          if (lod < 2)
            for (let i = 0; i < F; i++) {
              const y = f0 + i * fh,
                o = lod ? 0.12 : 0.05;
              mb.use([P.acc, P.c2, P.c3, 0xf6f3ea][i % 4], M.METAL_PANEL);
              qz(mb, 0, y + 0.1, L, y + 1.3, o);
              mb.facade(0, o, L, o, y + 1.3, y + fh - 0.4, M.CURTAIN_BLUE, 2.2, 3, 0xb5d8f2);
              if (!lod) {
                mb.use([P.c2, P.c3, P.acc][i % 3], M.NEON);
                mb.box(0.05, y + 1.2, o, L - 0.05, y + 1.3, o + 0.08, 'xXyYZ');
              }
            }
        } else if (lod < 2)
          for (const [x, w] of [0, 1].map((k) => {
            const v = Math.min(1.3, L * 0.2 - 0.1);
            return [k ? L - 0.12 - v : 0.12, v];
          }))
            mb.facade(
              x,
              lod ? 0.12 : 0.04,
              x + w,
              lod ? 0.12 : 0.04,
              f0 + 0.3,
              H - 0.6,
              M.CURTAIN_BLUE,
              1.3,
              fh,
              0xc9e4f4,
            );
        const bw = Math.min(L * 0.82, 10.5),
          base = P.style === 'stripes' ? 0.15 : 0.24;
        board(mb, 'h', P.sg, L / 2, H - bw / 8 - 0.55, base, bw, bw / 4, lod, { neon: 0xff6fae, rim: 0xf4f1ea });
        const A = ART[P.art],
          aw = A[0].length,
          room = H - bw / 4 - 1.6 - f0,
          px = Math.min((L * (P.style === 'pixel' ? 0.56 : 0.3)) / aw, (room * 0.8) / A.length, 0.72);
        if (P.style === 'pixel' && room > 2.5)
          pixels(
            mb,
            A,
            L / 2 - (aw * px) / 2,
            f0 + (room - A.length * px) / 2 + 0.3,
            0,
            px,
            [P.c2, 0xfaf6ee, P.c3],
            lod,
          );
        else if (f && L > 9) {
          const w = Math.min(1.3, room / 4.4);
          if (w > 0.5)
            board(mb, 'v', P.vs, P.left ? L - 1.2 - w / 2 : 1.2 + w / 2, f0 + 0.4 + w * 2, 0.24, w, w * 4, lod, {
              neon: 0x6fe7f2,
            });
        }
        const fw = Math.min(L * 0.6, (f0 - top - 0.25) * 4, 3.4);
        board(mb, 'h', P.sg, L / 2, (top + f0) / 2 + 0.08, 0, fw, fw / 4, lod, { d: 0.12 });
        if (f && L > 8)
          blades(
            mb,
            P,
            P.left ? 0.35 : L - 0.35,
            f0 + 0.57,
            Math.min(H - 1, f0 + 7),
            0.05,
            { group: 'fun', w: 1 },
            t,
            lod,
          );
      });
    }
    const W = q.x1 - q.x0,
      s = clamp(W * 0.13, 1.25, 2.4),
      gx = P.left ? q.x0 + s * 1.3 + 0.6 : q.x1 - s * 1.3 - 0.6,
      gz = q.z1 - s * 1.2 - 0.6;
    if (P.on) giant(mb, gx, gz, H, P.fig, s, P.c2, lod);
    roofStuff(mb, q, H, rng, lod, {
      density: 0.6,
      home: false,
      avoid: P.on ? [{ x0: gx - s * 1.3, x1: gx + s * 1.3, z0: gz - s * 1.3, z1: gz + s * 1.3 }] : [],
      hex: mixHex(P.wall, 0xffffff, 0.5),
      max: 7,
    });
    service(mb, q, P, f0, H, b.floors - 1, fh, rng, lod);
    partyWalls(mb, q, P, f0, H, b.floors - 1, fh, rng, lod);
    life(b, mb, lod, P, rng, { trade: 'food' });
  },
});

// ============================================================================================== 8 karaoke tower
const karaoke = arch('karaoke', '歌厅塔楼', {
  zones: { COMMERCIAL: 0.7, MIXED: 0.35, VERTICAL: 0.08 },
  w: [5, 18],
  d: [12, 30],
  floors: [5, 12],
  floorH: 3.3,
  int: [0, 0.9],
  plan(b, rng) {
    const hue = rng.i(0, 7),
      wall = vary(
        rng,
        rng.pick([0xf2ede4, 0xe4d8ee, 0xb3a8dc, 0x9fb0dc, 0xf6d9d2, 0xa9bccd, mixHex(POP[hue], 0xffffff, 0.45)]),
        0.04,
      ),
      roof = rng.pick(ROOFS),
      S = site(b, rng, { front: [0.95, 1.5] }),
      q = S.q,
      W = q.x1 - q.x0,
      fh = 3.3,
      f0 = 4,
      H = f0 + (b.floors - 1) * fh,
      kind = rng.pick(['frame', 'bubbles', 'steps', 'keys']),
      lw = clamp(W * 0.28, 1.5, 3),
      P = {
        ...S,
        wall,
        roof,
        acc: POP[hue],
        c2: POP[(hue + 2) % 8],
        hue,
        fh,
        f0,
        H,
        kind,
        lw,
        sg: slot(rng, 'karaoke'),
        vs: slot(rng, 'karaoke', 'v'),
        fac: FAR.PUNCHED,
      };
    const lx = S.left ? [q.x0, q.x0 + lw] : [q.x1 - lw, q.x1];
    P.boxes = [
      {
        x0: S.left ? q.x0 + lw : q.x0,
        x1: S.left ? q.x1 : q.x1 - lw,
        z0: q.z0,
        z1: q.z1,
        y0: 0,
        y1: H,
        mats: sides(S, M.PLASTER),
        mats2: sides(S, M.WIN_PUNCHED),
        main: true,
      },
      {
        x0: lx[0],
        x1: lx[1],
        z0: q.z0,
        z1: q.z1 - 0.35,
        y0: 0,
        y1: H + 2.6,
        mats: sides(S, M.CURTAIN_GRID, M.PLASTER),
        hex: mixHex(wall, 0xe9ecee, 0.6),
        bay: 1.5,
        shaft: true,
      },
    ];
    return P;
  },
  draw(b, mb, lod, rng, P) {
    const { q, f0, fh, H } = P,
      r = sub(rng),
      F = b.floors - 1,
      B = mass(mb, b, lod, P, P.boxes, {
        hex: P.wall,
        roof: P.roof,
        floorH: fh,
        bay: 2.4,
        ground: { h: f0, mats: sides(P, -1, M.PLASTER, M.PLASTER) },
        edge: { kind: 'coping', h: 1 },
      });
    ground(b, mb, lod, P, P.boxes);
    const col = (i) => POP[(P.hue + i) % 8];
    streetWalls(
      mb,
      B,
      P,
      (L, e, w) => {
        const t = sub(r);
        if (e.shaft)
          return lobby(
            mb,
            0,
            L,
            f0,
            t,
            { hex: mixHex(P.acc, 0xffffff, 0.4), accent: P.acc, trade: 'karaoke', floors: b.floors },
            lod,
          );
        if (L < 2.2) {
          if (lod < 2) {
            mb.use(P.wall, M.PLASTER);
            qz(mb, 0, 0, L, f0, 0);
          }
          return;
        }
        besideCorner(mb, w.side, L, f0, P.wall, lod, (l) =>
          shopFront(
            mb,
            0,
            l,
            0,
            0,
            f0,
            {
              group: 'fun',
              slot: P.sg,
              kind: 'glass',
              hex: mixHex(P.acc, 0xffffff, 0.35),
              awning: false,
              goods: false,
              front: 0.6,
            },
            t,
            lod,
          ),
        );
      },
      { low: true },
    );
    for (const w of B[0].walls) {
      if (!P.open.includes(w.side) || w.y1 < f0 + 1) continue;
      onWall(mb, w.x0, w.z0, w.x1, w.z1, (L) => {
        const t = sub(r),
          f = w.side === 'f',
          n = Math.max(1, Math.round(L / 2.3)),
          kinds = Array.from({ length: F * n }, () => [t.next(), t.next()]);
        if (lod > 1) return;
        for (let j = 0; j < F; j++) {
          const y = f0 + j * fh;
          for (let i = 0; i < n; i++) {
            const [u, v] = kinds[j * n + i],
              s = L / n,
              x = (i + 0.5) * s,
              c = col(i + j * (P.kind === 'steps' ? 1 : 3)),
              lit = mixHex(c, 0xffffff, 0.55);
            if (lod) {
              if (P.kind === 'keys') continue;
              mb.use(lit, M.CURTAIN_BLUE, 15, 15);
              mb.quad(
                [x - s * 0.34, y + 0.9, 0.12],
                [x + s * 0.34, y + 0.9, 0.12],
                [x + s * 0.34, y + 2.5, 0.12],
                [x - s * 0.34, y + 2.5, 0.12],
                [
                  [j, i],
                  [j + 1, i],
                  [j + 1, i + 1],
                  [j, i + 1],
                ],
              );
              continue;
            }
            if (P.kind === 'bubbles') {
              const R = Math.min(s * 0.36, 1.05) * (0.7 + 0.3 * u);
              mb.use(c, M.PLAIN);
              disc(mb, x + (v - 0.5) * 0.2, y + fh * 0.5, 0.05, R * 1.16, 14);
              porthole(mb, x + (v - 0.5) * 0.2, y + fh * 0.5, 0.09, R, 14, lit);
            } else if (P.kind === 'keys') {
              if (i) continue;
              const m = Math.max(4, Math.round(L / 0.62));
              mb.facade(0, 0.03, L, 0.03, y + 0.7, y + 2.7, M.CURTAIN_BLUE, 1.9, 2, 0xc9e4f4);
              for (let k = 0; k < m; k++) {
                const a = (k * L) / m;
                if (j % 2 === 0 && (k % 7 === 2 || k % 7 === 6)) continue;
                mb.use(k % 7 === 3 ? c : 0xf8f6f0, M.PLAIN).box(
                  a + 0.03,
                  y + 2.7,
                  0,
                  a + L / m - 0.03,
                  y + fh + 0.55 > H ? H - 0.02 : y + fh + 0.55,
                  0.16,
                  'xXyYZ',
                );
              }
            } else {
              const hw = Math.min(s * 0.38, s / 2 - 0.46),
                step = P.kind === 'steps' ? ((i + j) % 2 ? 0.45 : 0.12) : 0.16;
              mb.use(c, M.PLAIN).box(x - hw - 0.1, y + 0.75, 0, x + hw + 0.1, y + 2.75, step, 'xXyY');
              sash(mb, x - hw - 0.1, y + 0.75, x + hw + 0.1, y + 2.75, step, {
                t: 0.12,
                rec: 0.08,
                hex: c,
                glass: lit,
                nx: s > 2.6 ? 2 : 1,
              });
            }
          }
          if (P.kind !== 'keys' && !lod) {
            mb.use(col(j), M.NEON);
            mb.box(0.06, y + 0.12, 0, L - 0.06, y + 0.2, 0.1, 'xXyYZ');
          }
        }
        if (f && P.kind === 'frame') {
          const d = 0.5;
          mb.use(P.acc, M.METAL_PANEL);
          for (const [a, c] of [
            [0, 0.32],
            [L - 0.32, L],
          ])
            mb.box(a, f0, 0, c, H + 0.9, d, 'xXyYZ');
          mb.box(0.32, H + 0.3, 0, L - 0.32, H + 0.9, d, 'yYZ');
          if (!lod)
            neonOutline(
              mb,
              [
                [0.16, f0 + 0.1, d + 0.06],
                [0.16, H + 0.72, d + 0.06],
                [L - 0.16, H + 0.72, d + 0.06],
                [L - 0.16, f0 + 0.1, d + 0.06],
              ],
              { hex: mixHex(P.c2, 0xffffff, 0.3), r: 0.05 },
            );
        }
      });
    }
    onWall(mb, B[1].x0, B[1].z1, B[1].x1, B[1].z1, (L) => {
      const w = Math.min(L * 0.72, (H - f0 - 1) / 4, 2);
      board(mb, 'v', P.vs, L / 2, H + 1.4 - w * 2, 0, w, w * 4, lod, { d: 0.5, neon: 0xff6fae });
      const y1 = H + 1 - w * 4;
      blades(
        mb,
        P,
        P.left ? 0.25 : L - 0.25,
        f0 + 0.4,
        Math.min(y1 - 0.3, f0 + 7),
        0,
        { group: 'fun', w: 0.85 },
        r,
        lod,
      );
    });
    const W = q.x1 - q.x0,
      tx = P.left ? q.x1 - 1.7 : q.x0 + 1.7,
      tz = q.z1 - 1.7,
      tower = r.chance(0.6) && W > 6,
      h = r.f(5, 7.5),
      bw = Math.min(W * 0.6, 7);
    if (tower) {
      signTower(mb, tx, tz, H, { w: 1.5, h, group: 'fun', neon: P.acc, faces: 'frl' }, r, lod);
      if (lod > 1) {
        mb.use(0xe9ecee, M.PLAIN).cbox(tx, H, tz, 1.5, h + 1.2, 1.5, 'xXYzZ');
        mb.sign('v', P.vs, tx, H + 1.2 + h / 2, tz + 1.06, 1.4, 5.4);
      }
    } else if (bw > 3)
      roofBoard(mb, P.left ? q.x1 - bw / 2 - 0.4 : q.x0 + bw / 2 + 0.4, q.z1 - 0.6, H, bw, bw / 4, { s: P.sg }, r, lod);
    roofStuff(mb, P.boxes[0], H, rng, lod, {
      density: 0.7,
      avoid: tower ? [{ x0: tx - 1, x1: tx + 1, z0: tz - 1, z1: tz + 1 }] : [{ ...P.boxes[0], z0: q.z1 - 2.6 }],
      hex: P.wall,
      house: false,
      max: 5,
    });
    service(mb, q, P, f0, H, F, fh, rng, lod, { ac: 0.15 });
    partyWalls(mb, q, P, f0, H, F, fh, rng, lod);
    life(b, mb, lod, P, rng, { trade: 'food' });
  },
});

// ============================================================================================== 9 electronics store: the facade is one big sign
const electronics = arch('electronics', '电器量贩店', {
  zones: { COMMERCIAL: 0.7, MIXED: 0.4 },
  w: [11, 62],
  d: [14, 52],
  floors: [4, 9],
  floorH: 4,
  int: [0.1, 1],
  plan(b, rng) {
    const pal = rng.pick([
        [0xf2c33c, 0xe5522f, 0x4f7fd0],
        [0x4f7fd0, 0xf2c33c, 0xf6f3ea],
        [0xe8604c, 0xf6f3ea, 0xf2c33c],
        [0xf6f3ea, 0xe8604c, 0x4f7fd0],
        [0x5fb89a, 0xf2c33c, 0xf6f3ea],
        [0xef8a4a, 0xf6f3ea, 0x5b6fb5],
      ]),
      wall = vary(rng, pal[0], 0.04),
      roof = rng.pick(ROOFS),
      S = site(b, rng, { front: [1, 2], back: [1.6, 3.6] }),
      q = S.q,
      fh = 4,
      f0 = 4.8,
      H = f0 + (b.floors - 1) * fh,
      lay = rng.pick(['bands', 'grid', 'stairs']),
      P = {
        ...S,
        pal,
        wall,
        roof,
        acc: pal[1],
        fh,
        f0,
        H,
        lay,
        sg: slot(rng, 'elec'),
        fac: FAR.PLAIN,
        back2: mixHex(wall, 0xf0ece2, 0.7),
      };
    P.boxes = [
      {
        ...q,
        y0: 0,
        y1: H,
        mats: sides(S, lay === 'bands' ? M.WIN_RIBBON : M.METAL_PANEL, M.CORRUGATED),
        hex: lay === 'bands' ? 0xeef1f2 : wall,
      },
    ];
    if (rng.chance(0.4))
      P.boxes.push({
        x0: q.x0 + 2,
        x1: q.x1 - 2,
        z0: q.z0 + 1.5,
        z1: q.z1 - 5,
        y0: H,
        y1: H + 3.4,
        mats: M.PARKING_DECK,
        hex: 0xe3e6e6,
        bay: 5,
      });
    return P;
  },
  draw(b, mb, lod, rng, P) {
    const { q, f0, fh, H } = P,
      r = sub(rng),
      F = b.floors - 1,
      B = mass(mb, b, lod, P, P.boxes, {
        hex: P.wall,
        roof: P.roof,
        floorH: fh,
        ground: { h: f0, mats: sides(P, -1, M.PLASTER, M.PLASTER) },
        edge: { kind: 'plain', h: 1.1 },
      });
    ground(b, mb, lod, P);
    if (lod < 2)
      for (const s of ['l', 'r'])
        if (!P.open.includes(s))
          onSide(mb, q, s, (L) => {
            mb.use(P.acc, M.PLAIN);
            qz(mb, 0, H - 3.2, L, H - 2.2, lod ? 0.12 : 0.04);
          });
    for (const s of P.open) {
      const t = sub(r);
      onSide(mb, q, s, (L) => {
        const f = s === 'f',
          top = f0 - 0.95,
          rec = 2.4,
          n = Math.max(1, Math.round(L / 6)),
          G = Array.from({ length: n * 2 + 2 }, () => [t.next(), t.uint()]);
        if (lod === 1) mb.facade(0, 0, L, 0, 0, f0, M.SHOPFRONT, 4, f0, P.acc);
        else if (!lod && !f)
          besideCorner(
            mb,
            s,
            L,
            f0,
            P.acc,
            lod,
            (l) => displayRow(mb, l, f0, { hex: P.acc, mat: M.PLAIN, bay: 5, pier: 0.9, head: 0.95, doorAt: -1 }, lod),
            { mat: M.PLAIN, pier: 2.8 },
          );
        else if (!lod) {
          mb.use(P.acc, M.PLAIN);
          qz(mb, 0, top, L, f0, 0);
          hollow(mb, 0, 0, -rec, L, top, 0, 'xXY');
          mb.use(0xe9e6df, M.PAVING, 2).box(0, 0, -rec, L, 0, 0, 'Y');
          mb.use(0xe9ecee, M.PLAIN);
          for (let i = 0; i <= n; i++) {
            const x = clamp((i * L) / n, 0.34, L - 0.34);
            mb.box(x - 0.3, 0, -0.75, x + 0.3, top, -0.05, 'xXzZ');
          }
          for (let i = 0; i < n; i++) {
            const a = (i * L) / n + 0.45,
              c = ((i + 1) * L) / n - 0.45;
            if (G[i][0] < 0.35 || i === (P.left ? 0 : n - 1))
              for (let k = 0; k < 2; k++)
                sash(mb, lerp(a - 0.45, c + 0.45, k / 2), 0, lerp(a - 0.45, c + 0.45, (k + 1) / 2), top, -rec, {
                  nx: 2,
                  glass: 'display',
                  hex: 0xc9d2d8,
                });
            else {
              mb.facade(a - 0.45, -rec, c + 0.45, -rec, 0, top, M.SHOPFRONT, 3, top, 0xf0ece2);
              goods(mb, a, c, 0, -1.6, { kind: G[i][0] < 0.7 ? 'boxes' : 'tables', d: 0.8 }, new Rng(G[i][1]), lod);
              mb.sign(
                'h',
                slot(new Rng(G[i][1] + 5), 'elec'),
                (a + c) / 2,
                2.75,
                -0.8,
                Math.min(2.4, c - a),
                Math.min(2.4, c - a) / 4,
              );
            }
          }
          mb.use(0xfff0cc, M.EMISSIVE, 170);
          for (let i = 0; i < n * 2; i++) {
            const x = ((i + 0.5) * L) / n / 2;
            mb.box(x - 0.7, top - 0.03, -1.5, x + 0.7, top - 0.03, -1.25, 'y');
          }
        }
        const w0 = Math.min(L * 0.5, 0.75 * 4);
        board(mb, 'h', P.sg, L / 2, top + 0.48, 0, w0, w0 / 4, lod, { d: 0.12 });
        if (P.lay === 'bands') {
          for (let j = 0; j < F; j++) {
            const y = f0 + j * fh,
              m = Math.max(1, Math.round(L / 7.5)),
              c = P.pal[j % 3],
              o = lod > 1 ? 0.31 : lod ? 0.12 : 0.4;
            if (lod) {
              mb.use(c, M.PLAIN);
              if (lod < 2 || j % 2 === 0) qz(mb, 0, y - 0.1, L, y + 1.35, o);
            } else mb.use(c, M.PLAIN).box(0, y - 0.1, 0, L, y + 1.35, o, 'xXyYZ');
            for (let i = 0; i < m; i++) {
              const sl = slot(t, t.chance(0.35) ? 'elec' : 'shop'),
                w = Math.min(L / m - 0.8, 4.9),
                k = t.next();
              if (lod < 1 && k < 0.85) mb.sign('h', sl, ((i + 0.5) * L) / m, y + 0.62, o + 0.04, w, w / 4);
            }
          }
        } else {
          const cols = P.lay === 'grid' ? Math.max(2, Math.round(L / 5.2)) : Math.max(2, Math.round(L / 6.5)),
            cw = L / cols,
            rows = Math.max(1, Math.floor((H - f0 - 1) / 2)),
            rh = (H - f0 - 0.4) / rows;
          for (let j = 0; j < rows; j++)
            for (let i = 0; i < cols; i++) {
              const k = t.next(),
                sl = slot(t, t.chance(0.25) ? 'elec' : t.chance(0.35) ? 'arcade' : 'shop'),
                c = P.pal[(i + j * (P.lay === 'stairs' ? 1 : 2)) % 3],
                y = f0 + 0.2 + j * rh,
                x = i * cw,
                head = j === rows - 1 || j === rows - 2;
              if (head && rows > 3) continue;
              if (lod > 1) {
                const w = Math.min(cw - 0.3, rh * 3.6);
                if ((i * 3 + j * 2) % Math.max(4, Math.ceil((rows * cols) / 9)) === 0)
                  mb.sign('h', sl, x + cw / 2, y + rh / 2, 0.31, w, w / 4);
                continue;
              }
              const d = lod ? 0.12 : P.lay === 'stairs' ? 0.12 + ((i + j) % 3) * 0.14 : 0.12;
              if (k < 0.2) {
                mb.facade(
                  x + 0.15,
                  lod ? 0.12 : 0.04,
                  x + cw - 0.15,
                  lod ? 0.12 : 0.04,
                  y + 0.1,
                  y + rh - 0.1,
                  M.CURTAIN_BLUE,
                  1.6,
                  2,
                  0xc9e4f4,
                );
                continue;
              }
              mb.use(c, M.PLAIN).box(x + 0.1, y + 0.08, 0, x + cw - 0.1, y + rh - 0.08, d, lod ? 'Z' : 'xXyYZ');
              const w = Math.min(cw - 0.5, (rh - 0.4) * 4);
              if (lod < 1 || k > 0.7) mb.sign('h', sl, x + cw / 2, y + rh / 2, d + (lod ? 0.12 : 0.04), w, w / 4);
            }
          if (rows > 3) {
            const w = Math.min(L * 0.94, (rh * 2 - 0.5) * 4.4),
              h = Math.min(w / 4, rh * 2 - 0.4);
            board(mb, 'h', P.sg, L / 2, H - 0.3 - rh, 0, w, h, lod, { neon: 0xffc86a, d: 0.4 });
          }
        }
        if (P.lay === 'bands') {
          const w = Math.min(L * 0.7, 14);
          board(mb, 'h', P.sg, L / 2, H - 0.7, 0.42, w, w / 4, lod, { neon: 0xffc86a, d: 0.35 });
        }
        const vw = Math.min(1.5, (H - f0 - 2) / 4.6),
          v1 = slot(t, 'elec', 'v'),
          sc = t.chance(0.5);
        if (f && L > 12) {
          if (sc && P.lay === 'bands' && F > 3) {
            const sw = Math.min(L * 0.4, 9),
              x = P.left ? L * 0.3 : L * 0.7;
            screen(mb, x - sw / 2, f0 + fh * 1.05, x + sw / 2, f0 + fh * 1.05 + sw * 0.55, 0.42, lod);
          }
          blades(mb, P, P.left ? L - 0.35 : 0.35, f0 + 0.5, H - 1.6, 0.42, { group: 'shop', w: vw * 0.75 }, t, lod);
        }
      });
    }
    const W = q.x1 - q.x0,
      k = Math.max(1, Math.round(W / 14)),
      bw = Math.min(W / k - 1, 13),
      bh = r.f(0.27, 0.5),
      up = r.chance(0.85);
    if (up && bw > 4)
      for (let i = 0; i < k; i++)
        roofBoard(
          mb,
          lerp(q.x0, q.x1, (i + 0.5) / k),
          q.z1 - 0.7,
          H,
          bw,
          bw * bh,
          { s: i % 2 ? slot(r, 'arcade') : P.sg, kind: bh > 0.4 ? 'screen' : 'sign', legs: 1.6 },
          r,
          lod,
        );
    if (P.R && r.chance(0.7))
      roofBoard(
        mb,
        q.x1 - 0.7,
        (q.z0 + q.z1) / 2,
        H,
        Math.min(9, (q.z1 - q.z0) * 0.5),
        2.4,
        { s: P.sg, yaw: Math.PI / 2 },
        r,
        lod,
      );
    else if (P.L && r.chance(0.7))
      roofBoard(
        mb,
        q.x0 + 0.7,
        (q.z0 + q.z1) / 2,
        H,
        Math.min(9, (q.z1 - q.z0) * 0.5),
        2.4,
        { s: P.sg, yaw: -Math.PI / 2 },
        r,
        lod,
      );
    const t = B[1] ?? q;
    roofStuff(
      mb,
      { ...t, ...(B[1] ? {} : { z1: q.z1 - 2.8, x0: q.x0 + (P.L ? 2.4 : 0), x1: q.x1 - (P.R ? 2.4 : 0) }) },
      B[1] ? B[1].y1 : H,
      rng,
      lod,
      { big: true, density: 0.6, hex: P.back2, max: 7 },
    );
    service(mb, q, P, f0, H, F, fh, rng, lod, { ac: 0.4 });
    partyWalls(mb, q, P, f0, H - 3.4, F, fh, rng, lod);
    life(b, mb, lod, P, rng, { trade: 'shop' });
  },
});

// ============================================================================================== 10 bookstore: shelves, brick arches or woven lattice
const books = arch('books', '书店', {
  zones: { COMMERCIAL: 0.5, MIXED: 0.6, WATERFRONT: 0.05 },
  w: [6, 32],
  d: [12, 34],
  floors: [4, 7],
  floorH: 3.9,
  int: [0.1, 1],
  plan(b, rng) {
    const kind = rng.pick(['shelf', 'shelf', 'arches', 'weave']),
      wall = vary(
        rng,
        rng.pick(
          kind === 'arches'
            ? WARM
            : kind === 'weave'
              ? [0xf4f2ec, 0xeef1f2]
              : [0xd3ae82, 0xc79a6c, 0xe6d8c2, 0xf2ede4, 0xb98a5e],
        ),
        0.05,
      ),
      roof = rng.pick(ROOFS),
      S = site(b, rng, { front: [1, 2.2] }),
      q = S.q,
      D = q.z1 - q.z0,
      fh = 3.9,
      f0 = 4.4,
      H = f0 + (b.floors - 1) * fh,
      set = kind === 'shelf' && b.floors > 4 && D > 13 && rng.chance(0.6) ? rng.f(2.4, 3.4) : 0,
      P = {
        ...S,
        kind,
        wall,
        roof,
        acc: rng.pick([0x5f8a78, 0xa8505c, 0x4a5a94, 0xb5745c, 0x3f8f94]),
        fh,
        f0,
        H,
        set,
        sg: slot(rng, 'books'),
        pal: rng.i(0, 7),
        fac: FAR.PUNCHED,
      };
    const f = kind === 'arches' ? M.BRICK : kind === 'weave' ? M.CURTAIN_WARM : M.WIN_LOFT,
      m = {
        mats: sides(S, f, kind === 'arches' ? M.BRICK : M.PLASTER),
        mats2: sides(
          S,
          kind === 'arches' ? M.WIN_ARCH : kind === 'weave' ? M.CURTAIN_GRID : M.WIN_LOFT,
          kind === 'arches' ? M.BRICK : M.PLASTER,
        ),
        bay: 2.6,
      },
      h = set ? H - fh : H;
    P.boxes = [{ ...q, y0: 0, y1: h, ...m }];
    if (set) P.boxes.push({ ...q, z1: q.z1 - set, y0: h, y1: H, mats: sides(S, M.CURTAIN_WARM), bay: 2.6 });
    return P;
  },
  draw(b, mb, lod, rng, P) {
    const { q, f0, fh, H, kind } = P,
      r = sub(rng),
      shelf = kind === 'shelf',
      B = mass(
        mb,
        b,
        lod,
        P,
        P.boxes.map((e, i) => (shelf && i === 0 ? { ...e, mats: sides(P, lod === 0 ? -1 : M.WIN_LOFT) } : e)),
        {
          hex: P.wall,
          roof: P.roof,
          floorH: fh,
          ground: { h: f0, mats: sides(P, -1, M.PLASTER, M.PLASTER) },
          edge: { kind: kind === 'arches' ? 'cornice' : P.set ? 'rail' : 'coping', rail: 'glass', h: 1 },
        },
      );
    ground(b, mb, lod, P);
    const SP = [0xe8604c, 0x4f7fd0, 0xf2c33c, 0x5fb89a, 0xf6f3ea, 0x8a7cc8, 0xc8705a, 0x3f8f94];
    streetWalls(
      mb,
      B,
      P,
      (L, e, w) => {
        const t = sub(r),
          f = w.side === 'f',
          h = e.y1;
        if (f && L > 9) {
          const c = P.left ? [0, 3.6] : [L - 3.6, L];
          shopFront(
            mb,
            c[0],
            c[1],
            0,
            0,
            f0,
            {
              kind: 'cafe',
              group: 'shop',
              slot: t.pick([3, 9, 34]),
              hex: P.wall,
              accent: P.acc,
              front: P.gap - P.sd - 0.2,
            },
            t,
            lod,
          );
          shopFront(
            mb,
            P.left ? 3.6 : 0,
            P.left ? L : L - 3.6,
            0,
            0,
            f0,
            { kind: 'glass', slot: P.sg, hex: P.wall, goods: 'books', awning: 'flat', front: P.gap - P.sd - 0.2 },
            t,
            lod,
          );
        } else
          besideCorner(mb, w.side, L, f0, P.wall, lod, (l) =>
            shopFront(
              mb,
              0,
              l,
              0,
              0,
              f0,
              {
                kind: 'glass',
                slot: P.sg,
                hex: P.wall,
                goods: f ? 'books' : false,
                awning: f ? 'slope' : false,
                accent: P.acc,
                front: f ? P.gap - P.sd - 0.2 : 0.6,
              },
              t,
              lod,
            ),
          );
        const n = Math.max(1, Math.round(L / (kind === 'arches' ? 3 : 2.5))),
          F = Math.round((h - f0) / fh),
          s = L / n,
          U = Array.from({ length: n * F }, () => [t.next(), t.uint()]);
        if (shelf && !lod) {
          const d = 0.55,
            th = 0.2,
            wood = mixHex(P.wall, 0xffffff, 0.18);
          mb.use(wood, M.WOOD);
          for (let j = 0; j <= F; j++) {
            const y = f0 + j * fh;
            mb.box(0, y === f0 ? y : y - th, 0, L, y === f0 ? y + th : y, 0.06, 'xXyYZ');
          }
          for (let i = 0; i <= n; i++) {
            const x = clamp(i * s, th / 2, L - th / 2);
            mb.box(x - th / 2, f0 + th, -0.02, x + th / 2, h - th, 0.02, 'Z');
          }
          for (let j = 0; j < F; j++)
            for (let i = 0; i < n; i++) {
              const [u, v] = U[j * n + i],
                a = i * s + (i ? th / 2 : th),
                c = (i + 1) * s - (i < n - 1 ? th / 2 : th),
                y0 = f0 + j * fh + (j ? 0 : th),
                y1 = f0 + (j + 1) * fh - th,
                g = new Rng(v),
                mid = (y0 + y1) / 2;
              if (!f && i === (w.side === 'r' ? 0 : n - 1)) {
                mb.use(wood, M.WOOD);
                qz(mb, a, y0, c, y1, 0);
                continue;
              }
              mb.use(mixHex(wood, 0x8f6a4a, 0.3), M.WOOD);
              hollow(mb, a, y0, -d, c, y1, 0, 'xXyY');
              if (u < 0.5) {
                sash(mb, a, y0, c, y1, -d, { nx: 2, hex: 0xf4f4f0, glass: 'store' });
              } else {
                sash(mb, a, mid, c, y1, -d, { nx: 2, hex: 0xf4f4f0 });
                mb.use(mixHex(wood, 0x8f6a4a, 0.45), M.WOOD);
                qz(mb, a, y0, c, mid, -d);
                mb.box(a, mid - 0.1, -d, c, mid, -0.04, 'yYZ');
                let x = a + 0.05;
                while (x < c - 0.35) {
                  const bw = g.f(0.16, 0.42),
                    hh = (mid - 0.1 - y0) * g.f(0.62, 0.95);
                  mb.use(g.chance(0.75) ? SP[(P.pal + g.i(0, 3)) % 8] : g.pick(SP), M.PLAIN).box(
                    x,
                    y0,
                    -d,
                    Math.min(x + bw, c - 0.03),
                    y0 + hh,
                    -d + 0.36,
                    'xXYZ',
                  );
                  x += bw + (g.chance(0.15) ? 0.3 : 0.015);
                }
              }
            }
        }
        if (kind === 'arches' && lod < 2) {
          for (let j = 0; j < F; j++)
            for (let i = 0; i < n; i++) {
              const x = (i + 0.5) * s,
                y = f0 + j * fh + 0.75,
                ww = s * 0.62,
                hh = fh - 1.35;
              if (lod) {
                mb.use(0xc9e4f4, M.GLASS);
                qz(mb, x - ww / 2, y, x + ww / 2, y + hh, 0.12);
                continue;
              }
              arched(mb, x, y, ww, hh, j < F - 1 || i % 2 === 0, 0xf4efe4);
            }
          mb.use(0xf0e6d4, M.STONE);
          for (let j = 0; j < F; j++)
            mb.box(0, f0 + j * fh - 0.02, 0, L, f0 + j * fh + 0.25, lod ? 0.12 : 0.18, 'xXyYZ');
        }
        if (kind === 'weave' && lod < 2) {
          const c = lod ? fh : fh / 2,
            nx = Math.max(2, Math.round(L / c / 1.1)),
            ny = Math.round((h - f0) / c),
            sx = L / nx,
            sy = (h - f0) / ny,
            o = lod ? 0.12 : 0.26,
            tt = lod ? 0.35 : 0.24;
          mb.use(P.wall, M.PLAIN);
          for (let j = 0; j <= ny; j++)
            mb.box(0, f0 + j * sy - (j ? tt : 0), 0, L, f0 + j * sy + (j ? 0 : tt), o, lod ? 'Z' : 'xXyYZ');
          for (let j = 0; j < ny; j++)
            for (let i = 0; i <= nx; i++) {
              const x = (i + (j % 2 ? 0.5 : 0)) * sx;
              if (x > L + 0.01) continue;
              mb.box(
                Math.max(0, x - tt / 2),
                f0 + j * sy + (j ? 0 : tt),
                0,
                Math.min(L, x + tt / 2),
                f0 + (j + 1) * sy - tt,
                o - (lod ? 0 : 0.03),
                lod ? 'Z' : 'xXZ',
              );
            }
        }
        const bw = Math.min(L * 0.6, 6.5);
        if (e.y1 - f0 > fh && (f || L > 8)) {
          const y = e.y1 - bw / 8 - 0.7;
          board(mb, 'h', P.sg, L / 2, y, shelf ? 0.07 : 0.27, bw, bw / 4, lod, { rim: 0xf4efe4 });
        }
        if (f)
          blades(
            mb,
            P,
            P.left ? L - 0.3 : 0.3,
            f0 + 0.5,
            f0 + 4.4,
            kind === 'weave' ? 0.27 : 0.07,
            { group: 'shop', w: 0.8 },
            t,
            lod,
          );
      },
      { low: true },
    );
    if (P.set) {
      const h = H - fh,
        z1 = q.z1 - 0.4,
        z0 = q.z1 - P.set + 0.3;
      cafeTables(mb, q.x0 + 0.6, z0, lerp(q.x0, q.x1, 0.6), z1, h, {}, r, lod);
      plantBed(mb, lerp(q.x0, q.x1, 0.66), z1 - 1.1, q.x1 - 0.5, z1, h, { trees: 1, h: [1.8, 2.6] }, r, lod);
    }
    roofStuff(mb, B[B.length - 1], H, rng, lod, { density: 0.55, garden: P.pal > 4, hex: P.wall, home: false, max: 6 });
    service(mb, q, P, f0, H, b.floors - 1, fh, rng, lod, { ac: 0.45 });
    partyWalls(mb, q, P, f0, P.set ? H - fh : H, b.floors - 1, fh, rng, lod);
    life(b, mb, lod, P, rng, { front: false });
  },
});
/** Arched window on a brick wall: stone surround, lit glass, bars. */
function arched(mb, x, y, w, h, arch, hex) {
  const n = 8,
    v = arch ? Math.min(w / 2, h * 0.4) : 0,
    P = (k, e) => {
      const p = [
        [x - w / 2 - e, y],
        [x + w / 2 + e, y],
      ];
      if (!v) {
        p.push([x + w / 2 + e, y + h + e], [x - w / 2 - e, y + h + e]);
        return p;
      }
      for (let i = 0; i <= n; i++) {
        const a = (Math.PI * i) / n;
        p.push([x + Math.cos(a) * (w / 2 + e), y + h - v + Math.sin(a) * (v + e)]);
      }
      return p;
    },
    I = P(0, 0),
    O = P(0, 0.16);
  mb.use(0xc9e4f4, M.CURTAIN_BLUE, 18, 26);
  const k = mb.nv,
    u = Math.round(x * 2),
    t = Math.round(y * 2);
  for (const [a, c] of I)
    mb.v(a, c, 0.03, 0, 0, 1, u + 0.12 + ((a - x + w / 2) / w) * 0.76, t + 0.15 + ((c - y) / h) * 0.8);
  for (let i = 1; i < I.length - 1; i++) mb.i3(k, k + i, k + i + 1);
  mb.use(hex, M.STONE);
  for (let i = 1; i < I.length; i++) {
    const j = (i + 1) % I.length;
    mb.quad([...O[i], 0.12], [...O[j], 0.12], [...I[j], 0.12], [...I[i], 0.12]);
    mb.quad([...O[i], 0], [...O[j], 0], [...O[j], 0.12], [...O[i], 0.12]);
    mb.quad([...I[j], 0.03], [...I[i], 0.03], [...I[i], 0.12], [...I[j], 0.12]);
  }
  mb.box(x - w / 2 - 0.22, y - 0.14, 0, x + w / 2 + 0.22, y, 0.2, 'xXyYZ');
  mb.use(0xf4f4f0, M.PLAIN);
  mb.box(x - 0.03, y, 0.03, x + 0.03, y + h, 0.08, 'xXZ');
  mb.box(x - w / 2, y + h - v - 0.03, 0.03, x + w / 2, y + h - v + 0.03, 0.07, 'yYZ');
}

// ============================================================================================== 11 restaurant building: one tenant per floor
const FLOORSKIN = [
  [M.CURTAIN_BLUE, 0xc9e4f4],
  [M.CURTAIN_GRID, 0xe9ecee],
  [M.WIN_LOFT, 0x8a6a58],
  [M.WOOD_LATTICE, 0xb98a5e],
  [M.CURTAIN_WARM, 0xf2ede4],
  [M.STORE_GLASS, 0xe9ecee],
];
const tenants = arch('tenants', '餐饮杂居楼', {
  zones: { COMMERCIAL: 1.1, MIXED: 0.9, VERTICAL: 0.1 },
  w: [6.5, 26],
  d: [12, 32],
  floors: [4, 10],
  floorH: 3.5,
  int: [0, 1],
  plan(b, rng) {
    const wall = vary(rng, rng.pick([...WHITE, ...STONE, ...PASTEL, ...WARM]), 0.05),
      roof = rng.pick(ROOFS),
      S = site(b, rng, { front: [0.95, 1.7] }),
      q = S.q,
      W = q.x1 - q.x0,
      fh = 3.5,
      f0 = 3.9,
      H = f0 + (b.floors - 1) * fh,
      kind = rng.pick(['bands', 'bands', 'terrace', 'stair']),
      core = clamp(W * 0.26, 2.1, 3.2),
      beer = b.floors > 4 && q.z1 - q.z0 > 12 && rng.chance(0.4),
      h = beer ? H - fh : H,
      cx = S.left ? [q.x0, q.x0 + core] : [q.x1 - core, q.x1],
      rec = kind === 'terrace' ? 1.35 : 0;
    const P = {
        ...S,
        kind,
        wall,
        roof,
        acc: rng.pick(POP),
        core,
        beer,
        fh,
        f0,
        H,
        h,
        rec,
        fac: FAR.RIBBON,
        coreHex: mixHex(wall, rng.pick([0x5d7690, 0xffffff, 0xb9695a]), 0.35),
      },
      m = {
        mats: sides(S, M.PLASTER, rng.pick([M.PLASTER, M.TILE_SMALL, M.PLASTER])),
        mats2: sides(S, M.WIN_RIBBON),
        bay: 2.8,
      };
    P.boxes = [
      {
        x0: S.left ? cx[1] : q.x0,
        x1: S.left ? q.x1 : cx[0],
        z0: q.z0,
        z1: q.z1 - rec,
        y0: 0,
        y1: h,
        ...m,
        main: true,
      },
      {
        x0: cx[0],
        x1: cx[1],
        z0: q.z0,
        z1: q.z1 + (rec ? 0 : -0.3),
        y0: 0,
        y1: H + 2.4,
        mats: sides(S, M.TILE_SMALL, M.PLASTER),
        mats2: sides(S, M.WIN_SMALL, M.PLASTER),
        hex: P.coreHex,
        core: true,
      },
    ];
    if (beer) P.boxes.push({ ...P.boxes[0], main: false, z1: q.z0 + (q.z1 - q.z0) * 0.5, y0: h, y1: H });
    return P;
  },
  draw(b, mb, lod, rng, P) {
    const { q, f0, fh, H, h } = P,
      r = sub(rng),
      F = Math.round((h - f0) / fh),
      B = mass(mb, b, lod, P, P.boxes, {
        hex: P.wall,
        roof: P.roof,
        floorH: fh,
        ground: { h: f0, mats: sides(P, -1, M.PLASTER, M.PLASTER) },
        edge: { kind: P.beer ? 'rail' : 'coping', h: 1.05 },
      });
    ground(b, mb, lod, P, P.boxes.slice(0, 2));
    const A = B[0],
      C = B[1];
    const T = Array.from({ length: F }, () => ({
      skin: r.pick(FLOORSKIN),
      c: r.pick(POP),
      s: slot(r, r.chance(0.72) ? 'food' : r.pick(['shop', 'office', 'karaoke'])),
      v: r.next(),
      u: r.uint(),
    }));
    streetWalls(
      mb,
      B,
      P,
      (L, e, w) => {
        const t = sub(r),
          f = w.side === 'f';
        if (e.core) {
          if (f)
            lobby(mb, 0, L, f0, t, { hex: mixHex(P.coreHex, 0xffffff, 0.3), accent: P.acc, floors: b.floors }, lod);
          else if (lod < 2) {
            mb.use(P.coreHex, M.TILE_SMALL);
            qz(mb, 0, 0, L, f0, 0);
          }
          return;
        }
        if (L < 2.4) {
          if (lod < 2) {
            mb.use(P.wall, M.PLASTER);
            qz(mb, 0, 0, L, f0, 0);
          }
          return;
        }
        besideCorner(mb, w.side, L, f0, P.wall, lod, (l) =>
          shops(mb, l, f0, P, t, lod, { unit: 5.5, trade: 'food', front: f ? undefined : 0.5, open: 0.1 }),
        );
      },
      { low: true, min: 0 },
    );
    const wide = A.x1 - A.x0,
      side = P.R ? 'r' : 'l';
    if (lod < 2)
      for (const w of A.walls) {
        if (!P.open.includes(w.side) || w.y1 < f0 + 1) continue;
        onWall(mb, w.x0, w.z0, w.x1, w.z1, (L) => {
          const f = w.side === 'f';
          T.forEach((t, j) => {
            const y = f0 + j * fh,
              o = lod ? 0.12 : 0.05,
              sb = 0.85;
            if (L < 2) return;
            mb.facade(0.25, o, L - 0.25, o, y + sb, y + fh - 0.1, t.skin[0], 2.2, fh - sb - 0.1, t.skin[1]);
            const cl = t.v < 0.3 ? 0xf6f3ea : t.v < 0.8 ? t.c : mixHex(P.wall, 0xffffff, 0.4);
            if (lod) {
              mb.use(cl, M.PLAIN);
              qz(mb, 0, y - 0.05, L, y + sb - 0.02, 0.12);
              if (f) {
                const sw = Math.min(L * 0.7, 2.9);
                mb.sign('h', t.s, L / 2, y + 0.4, 0.24, sw, sw / 4);
              }
              return;
            }
            mb.use(P.wall, M.PLASTER);
            for (const x of [0, L - 0.25]) mb.box(x, y + sb, 0, x + 0.25, y + fh - 0.05, 0.16, 'xXZ');
            if (P.kind !== 'terrace' || !f) {
              mb.use(cl, M.PLAIN).box(0.03, y - 0.05, 0, L - 0.03, y + sb, 0.22, 'xXyYZ');
              const n = Math.max(1, Math.floor(L / 6.5)),
                sw = Math.min((L / n) * 0.8, 3);
              for (let i = 0; i < n; i++) mb.sign('h', t.s, ((i + 0.5) * L) / n, y + 0.4, 0.26, sw, sw / 4);
              if (t.v > 0.55) lampWall(mb, L * 0.12, y + sb + 0.1, 0.05, 'globe', {}, lod);
            }
            if (!f) return;
            const g = new Rng(t.u);
            if (P.kind !== 'terrace' && t.v < 0.22)
              for (let i = 0; i < Math.min(8, Math.floor((L - 1.3) / 1.3)); i++)
                lantern(
                  mb,
                  0.6 + i * 1.3,
                  y + fh - 0.25,
                  0.42,
                  0.16,
                  { arm: 0.05, hex: t.v < 0.1 ? 0xe5482f : 0xf6e3b8 },
                  lod,
                );
            else if (P.kind !== 'terrace' && t.v > 0.78)
              awning(
                mb,
                0.3,
                L - 0.3,
                y + fh - 0.15,
                0.05,
                { depth: 0.5, drop: 0.35, hex: t.c, stripes: g.chance(0.5) },
                lod,
              );
          });
        });
      }
    if (P.kind === 'terrace') {
      const x0 = A.x0 + 0.03,
        x1 = A.x1 - 0.03;
      T.forEach((t, j) => {
        const y = f0 + j * fh,
          g = new Rng(t.u),
          kind = g.pick(['glass', 'bars', 'slats', 'wall']);
        if (lod > 1) return;
        mb.use(mixHex(P.wall, 0xffffff, 0.4), M.PLASTER).box(x0, y - 0.28, A.z1, x1, y, q.z1 + 0.1, 'xXyYZ');
        railing(
          mb,
          [
            [x0 + 0.08, A.z1 + 0.08],
            [x0 + 0.08, q.z1],
            [x1 - 0.08, q.z1],
            [x1 - 0.08, A.z1 + 0.08],
          ].slice(P.left ? 1 : 0, P.left ? 4 : 3),
          y,
          { kind, h: 1.05, hex: kind === 'wall' ? t.c : undefined },
          lod,
        );
        onWall(mb, x0, q.z1 + 0.1, x1, q.z1 + 0.1, (L) => {
          const sw = Math.min(L * 0.62, 3);
          board(mb, 'h', t.s, P.left ? sw / 2 + 0.4 : L - sw / 2 - 0.4, y + 0.42, 0, sw, sw / 4, lod, { d: 0.1 });
        });
        if (!lod) {
          if (g.chance(0.6) && j)
            cafeTables(mb, x0 + 0.3, A.z1 + 0.3, x1 - 0.3, q.z1 - 0.1, y, { umbrella: false }, g, lod);
          else for (let i = 0; i < 3; i++) planterPot(mb, lerp(x0 + 0.6, x1 - 0.6, i / 2), y, q.z1 - 0.35, 0.2, g, lod);
          if (g.chance(0.5)) bulbs(mb, x0 + 0.3, x1 - 0.3, y - 0.36 + 0.22, q.z1 + 0.1, lod, { step: 0.8, s: 0.1 });
        }
      });
    }
    onWall(mb, C.x0, C.z1, C.x1, C.z1, (L) => {
      const bw = Math.min(L * 0.62, 1.7),
        n = Math.min(T.length, 9),
        top = H + 1.9,
        z = 0;
      if (P.kind === 'stair' && lod < 2) {
        // stair window up the whole core
        const o = lod ? 0.12 : 0.05;
        mb.facade(L * 0.12, o, L * 0.45, o, f0 + 0.4, top - 0.4, M.CURTAIN_BLUE, 1, fh, 0xc9e4f4);
        if (!lod) {
          mb.use(P.acc, M.PLAIN);
          for (let y = f0 + 0.4; y < top - 1; y += fh / 2) mb.box(L * 0.12, y, 0.05, L * 0.45, y + 0.12, 0.13, 'xXyYZ');
        }
      }
      const x = P.kind === 'stair' ? L * 0.74 : L / 2,
        w = P.kind === 'stair' ? Math.min(L * 0.42, 1.2) : bw,
        sh = w / 4 + 0.2,
        y0 = f0 + 1;
      if (lod < 2) {
        const y1 = y0 + n * sh + 0.15;
        if (!lod) mb.use(0xf4f4f0, M.PLAIN).box(x - w / 2 - 0.1, y0 - 0.15, z, x + w / 2 + 0.1, y1, 0.2, 'xXyYZ');
        T.slice(0, n).forEach((t, j) => mb.sign('h', t.s, x, y0 + (j + 0.5) * sh, lod ? 0.12 : 0.235, w, w / 4));
        const v = slot(r, 'food', 'v'),
          vh = Math.min(top - y1 - 0.8, w * 4);
        if (vh > w * 2.5) board(mb, 'v', v, x, top - 0.3 - vh / 2, 0, vh / 4, vh, lod, { d: 0.3, neon: 0xffc86a });
      } else r.next();
    });
    onSide(mb, q, 'f', (L) =>
      blades(
        mb,
        P,
        P.left ? L - 0.35 : 0.35,
        f0 + 0.5,
        h - 0.6,
        P.rec ? 0.1 : 0.22,
        { group: 'food', w: clamp(wide * 0.12, 0.7, 1.2) },
        r,
        lod,
      ),
    );
    if (P.open.includes(side))
      onSide(mb, q, side, (L) =>
        blades(
          mb,
          P,
          side === 'r' ? L * 0.62 : L * 0.38,
          f0 + 0.5,
          Math.min(h - 0.6, f0 + 9),
          0.22,
          { group: 'food', w: 0.9, side: true },
          r,
          lod,
        ),
      );
    if (P.beer) {
      const D = B[2],
        z0 = D.z1 + 0.5,
        z1 = A.z1 - 0.7;
      cafeTables(mb, A.x0 + 0.7, z0 + 0.6, A.x1 - 0.7, z1, h, {}, r, lod);
      onWall(mb, D.x0, D.z1, D.x1, D.z1, (L) => {
        if (lod < 2) {
          mb.facade(
            0.4,
            lod ? 0.12 : 0.04,
            L - 0.4,
            lod ? 0.12 : 0.04,
            h + 0.02,
            H - 0.7,
            M.STORE_GLASS,
            2.4,
            2.8,
            P.acc,
          );
          bulbs(mb, 0.3, L - 0.3, H - 0.35, 0, lod);
        }
      });
      if (!lod)
        for (let i = 0; i < 3; i++) {
          const x = lerp(A.x0 + 0.5, A.x1 - 0.5, i / 2),
            a = [x, H - 0.2, D.z1 + 0.05],
            c = [x, h + 2.7, A.z1 - 0.35];
          mb.use(STEEL, M.PLAIN).cyl(x, h, A.z1 - 0.35, 0.04, 2.75, 5);
          beam(mb, a, c, 0.025, 0.025, false);
          mb.use(0xfff0cc, M.EMISSIVE, 150);
          for (let k = 1; k < 7; k++)
            mb.cbox(x, lerp(a[1], c[1], k / 7) - 0.16, lerp(a[2], c[2], k / 7), 0.12, 0.14, 0.12, 'xXyzZ');
        }
    }
    const top = P.beer ? B[2] : A,
      y = P.beer ? H : h,
      bw = Math.min(wide - 0.8, 9),
      bb = r.chance(0.45) && !P.beer && bw > 4,
      s = slot(r, 'food');
    if (bb) roofBoard(mb, (A.x0 + A.x1) / 2, A.z1 - 0.6, y, bw, bw / 4, { s, legs: 1.3 }, r, lod);
    roofStuff(mb, { ...top, z1: top.z1 - (bb ? 2.4 : 0) }, y, rng, lod, {
      density: 0.8,
      home: b.int < 0.4,
      house: false,
      hex: P.wall,
      max: 7,
    });
    service(mb, q, P, f0, h, F, fh, rng, lod, { ac: 0.1 });
    partyWalls(mb, q, P, f0, h, F, fh, rng, lod);
    life(b, mb, lod, P, rng, { trade: 'food' });
  },
});

// ============================================================================================== 12 pencil building on a narrow lot
const pencil = arch('pencil', '铅笔楼', {
  zones: { COMMERCIAL: 1, MIXED: 1, OLDTOWN: 0.04, VERTICAL: 0.08 },
  w: [4.8, 11],
  d: [11, 28],
  floors: [3, 9],
  floorH: 3.3,
  int: [0, 1],
  plan(b, rng) {
    const wall = vary(rng, rng.pick([...WHITE, ...STONE, ...PASTEL, ...WARM, 0xcfd4d6]), 0.05),
      roof = rng.pick(ROOFS),
      S = site(b, rng, { front: [0.6, 1.4], side: [0.225, 0.27] }),
      q = S.q,
      fh = 3.3,
      f0 = 3.6,
      kind = rng.pick(['frame', 'balcony', 'tile', 'glass', 'slant']),
      room = kind === 'balcony' ? Math.max(0, 1.3 - S.gap) : 0;
    q.z1 -= room;
    S.gap += room; // balconies need a deeper strip
    const D = q.z1 - q.z0,
      nb = b.floors > 4 && D > 12 ? rng.i(0, 2) : 0,
      step = rng.f(1.3, 2),
      H = f0 + (b.floors - 1) * fh,
      face = {
        frame: M.CURTAIN_GRID,
        balcony: M.WIN_LOFT,
        tile: M.TILE_SMALL,
        glass: M.CURTAIN_BLUE,
        slant: M.CURTAIN_WARM,
      }[kind],
      P = {
        ...S,
        kind,
        wall,
        roof,
        acc: rng.pick(POP),
        fh,
        f0,
        H,
        nb,
        fac: kind === 'glass' ? FAR.CURTAIN : FAR.PUNCHED,
        trade: rng.pick(['food', 'shop', 'office']),
        h: H - nb * fh,
      };
    const m = {
      mats: sides(S, face, rng.pick([M.PLASTER, M.PLASTER, M.CONCRETE, M.BRICK])),
      mats2: sides(S, kind === 'tile' ? M.WIN_PUNCHED : face),
      bay: kind === 'balcony' ? 3 : 1.7,
    };
    P.boxes = [{ ...q, y0: 0, y1: P.h, ...m }];
    for (let i = 0; i < nb; i++)
      P.boxes.push({ ...q, z1: q.z1 - (i + 1) * step, y0: P.h + i * fh, y1: P.h + (i + 1) * fh, ...m });
    return P;
  },
  draw(b, mb, lod, rng, P) {
    const { q, f0, fh, H, h, kind } = P,
      r = sub(rng),
      F = Math.round((h - f0) / fh),
      glass = kind === 'glass' || kind === 'frame',
      B = mass(mb, b, lod, P, P.boxes, {
        hex: P.wall,
        roof: P.roof,
        floorH: fh,
        ground: { h: f0, mats: sides(P, -1, M.PLASTER, M.PLASTER) },
        edge: { kind: P.nb ? 'rail' : r.pick(['plain', 'coping', 'cornice']), h: 1 },
      });
    ground(b, mb, lod, P);
    const T = Array.from({ length: F }, () => ({
      s: slot(r, r.chance(0.6) ? P.trade : 'office'),
      c: r.pick(POP),
      v: r.next(),
      w: r.next(),
      u: r.uint(),
    }));
    streetWalls(
      mb,
      B,
      P,
      (L, e, w) => {
        const f = w.side === 'f',
          t = sub(r);
        besideCorner(mb, w.side, L, f0, P.wall, lod, (l) =>
          shops(mb, l, f0, P, t, lod, {
            unit: f ? 20 : 6,
            trade: P.trade === 'office' ? 'shop' : P.trade,
            lob: f ? clamp(l * 0.3, 1.35, 2) : 0,
            lobLeft: P.left,
            floors: b.floors,
            front: f ? undefined : 0.4,
            open: 0.2,
          }),
        );
      },
      { low: true, min: 0 },
    );
    for (const s of P.open)
      onSide(mb, q, s, (L) => {
        const f = s === 'f';
        if (lod > 1) return;
        if (kind === 'frame') {
          const o = lod ? 0.2 : 0.38,
            fr = mixHex(P.wall, 0xffffff, 0.35);
          mb.use(fr, M.PLASTER);
          for (const [a, c] of [
            [0, 0.35],
            [L - 0.35, L],
          ])
            mb.box(a, f0, 0, c, h + 0.6, o, 'xXyYZ');
          for (let j = 0; j <= F; j++)
            mb.box(0.35, f0 + j * fh, 0, L - 0.35, f0 + j * fh + (j === F ? 0.6 : 0.32), o - 0.06, 'yYZ');
        }
        if (kind === 'glass' && !lod) {
          mb.use(TRIM, M.PLAIN);
          for (let j = 0; j <= F; j++)
            mb.box(0, f0 + j * fh - 0.1, 0, L, f0 + j * fh + 0.12, j % 2 ? 0.14 : 0.3, 'xXyYZ');
        }
        if (kind === 'slant') {
          const n = F,
            c = mixHex(P.wall, P.acc, 0.25);
          T.forEach((t, j) => {
            const d0 = 0.15,
              d1 = lod ? 0.2 : 0.5,
              y = f0 + j * fh,
              up = j % 2;
            const a = up ? d0 : d1,
              e = up ? d1 : d0;
            mb.use(c, M.PLASTER);
            mb.quad([0, y, a], [L, y, a], [L, y + 0.95, e], [0, y + 0.95, e]);
            mb.quad([0, y + 0.95, e], [L, y + 0.95, e], [L, y + 0.95, 0], [0, y + 0.95, 0]);
            mb.quad([0, y, 0], [L, y, 0], [L, y, a], [0, y, a]);
            mb.quad([0, y, 0], [0, y, a], [0, y + 0.95, e], [0, y + 0.95, 0]);
            mb.quad([L, y, a], [L, y, 0], [L, y + 0.95, 0], [L, y + 0.95, e]);
          });
        }
        if (kind === 'tile') {
          const n = Math.max(1, Math.round(L / 2.4));
          T.forEach((t, j) => {
            for (let i = 0; i < n; i++) {
              const x = ((i + 0.5) * L) / n,
                w = Math.min((L / n) * 0.7, 2) * (t.v < 0.5 ? 1 : 0.7),
                y = f0 + j * fh + 0.8;
              if (lod) {
                mb.use(0xc9e4f4, M.CURTAIN_BLUE, 15, 15);
                mb.quad(
                  [x - w / 2, y, 0.12],
                  [x + w / 2, y, 0.12],
                  [x + w / 2, y + 1.7, 0.12],
                  [x - w / 2, y + 1.7, 0.12],
                  [
                    [i, j],
                    [i + 1, j],
                    [i + 1, j + 1],
                    [i, j + 1],
                  ],
                );
              } else {
                mb.use(TRIM, M.PLAIN).box(x - w / 2 - 0.1, y - 0.1, 0, x + w / 2 + 0.1, y + 1.8, 0.12, 'xXyY');
                sash(mb, x - w / 2 - 0.1, y - 0.1, x + w / 2 + 0.1, y + 1.8, 0.12, {
                  t: 0.1,
                  rec: 0.07,
                  nx: t.w < 0.5 ? 2 : 1,
                });
              }
            }
          });
        }
        if (kind === 'balcony' && f) {
          T.forEach((t, j) => {
            const y = f0 + j * fh,
              g = new Rng(t.u),
              k = g.pick(['bars', 'glass', 'wall', 'slats']);
            mb.use(mixHex(P.wall, 0xffffff, 0.4), M.PLASTER).box(0.12, y - 0.16, 0, L - 0.12, y + 0.02, 0.8, 'xXyYZ');
            railing(
              mb,
              [
                [0.18, 0.05],
                [0.18, 0.72],
                [L - 0.18, 0.72],
                [L - 0.18, 0.05],
              ],
              y + 0.02,
              { kind: k, h: 1.05 },
              lod,
            );
            if (!lod && t.v < 0.6) {
              planterPot(mb, 0.55, y + 0.02, 0.4, 0.17, g, lod);
              planterPot(mb, 1.05, y + 0.02, 0.42, 0.14, g, lod);
            } else if (!lod) acUnit(mb, L - 0.8, y + 0.02, 0.05, { foot: true }, lod);
          });
        }
        const z = { frame: 0.38, balcony: 0.8, tile: 0.02, glass: 0.31, slant: 0.5 }[
          f || kind !== 'balcony' ? kind : 'tile'
        ];
        if (f) {
          T.forEach((t, j) => {
            if (t.v > 0.78 || kind === 'balcony') return;
            const sw = Math.min(L * 0.5, 2),
              y = f0 + j * fh + (kind === 'slant' ? 0.48 : kind === 'tile' ? 0.34 : kind === 'frame' ? 0.16 : 0.42),
              zz = kind === 'slant' ? 0.4 : kind === 'frame' ? 0.32 : kind === 'glass' ? 0.3 : 0;
            if (kind === 'frame') mb.sign('h', t.s, L / 2, y + 0.55, lod ? 0.32 : 0.44, sw, sw / 4);
            else
              board(mb, 'h', t.s, L * (P.left ? 0.6 : 0.4), y, zz, sw * 0.9, sw * 0.225, lod, {
                d: kind === 'slant' ? 0.14 : 0.1,
              });
          });
        }
        if (f || L > 9)
          blades(
            mb,
            P,
            f ? (P.left ? 0 : L) + (P.left ? 1 : -1) * (kind === 'tile' ? 0.13 : 0.26) : L * 0.5,
            f0 + 0.4,
            Math.min(h - 0.4, f0 + F * 2.4),
            z,
            { group: P.trade, w: clamp(L * 0.11, 0.6, 0.85), side: !f },
            r,
            lod,
          );
      });
    B.forEach((e, i) => {
      const up = B[i + 1];
      if (!up) return;
      const z0 = up.z1 + 0.25,
        z1 = e.z1 - 0.35,
        s = sub(r);
      if (z1 - z0 > 0.5) plantBed(mb, e.x0 + 0.5, z1 - 0.6, lerp(e.x0, e.x1, 0.6), z1, e.y1, {}, s, lod);
    });
    const t = B[B.length - 1];
    roofStuff(mb, t, H, rng, lod, { density: 0.9, home: true, hex: P.wall, max: 6 });
    service(mb, q, P, f0, h, F, fh, rng, lod, { ac: 0.2 });
    partyWalls(mb, q, P, f0, h, F, fh, rng, lod);
    life(b, mb, lod, P, rng, { trade: P.trade === 'food' ? 'food' : 'shop' });
  },
});

// ============================================================================================== corner buildings: plans with a cut or rounded corner
/** Edges of a plan polygon in facade order with the side they belong to ('c' = the corner piece). */
const edges = (p) =>
  p
    .map((a, i) => {
      const c = p[(i + 1) % p.length],
        x = -(c[1] - a[1]),
        z = c[0] - a[0],
        L = Math.hypot(x, z),
        nx = x / L,
        nz = z / L;
      return { a, c, L, side: nz > 0.999 ? 'f' : nz < -0.999 ? 'b' : nx > 0.999 ? 'r' : nx < -0.999 ? 'l' : 'c' };
    })
    .filter((e) => e.L > 0.02);
/** Corner lot: the lab and the checks give no street side, then the right one is taken. */
const cornerSite = (b, rng, o) => {
  const S = site({ ...b, flags: (b.flags || 0) & (BFLAG.SIDE_L | BFLAG.SIDE_R) ? b.flags : BFLAG.SIDE_R }, rng, o);
  return { ...S, cs: S.R ? 'r' : 'l', cn: S.R ? 'fr' : 'fl', left: S.R };
};
/** Walls of a plan polygon between y0 and y1. mats as in sides() plus c. */
function polyWalls(mb, poly, y0, y1, mats, bay, fh, hex) {
  for (const e of edges(poly)) {
    const m = mats[e.side];
    if (m === undefined || m < 0) continue;
    if (m >= 40) mb.facade(...e.a, ...e.c, y0, y1, m, e.side === 'c' && e.L < 3 ? e.L : bay, fh, hex);
    else {
      mb.use(PARTY.includes(m) ? muted(hex) : hex, m);
      onWall(mb, ...e.a, ...e.c, (L) => qz(mb, 0, y0, L, y1, 0));
    }
  }
}
/** Slab with the footprint left open except for the square at the corner. */
const cornerGround = (b, mb, lod, P, c) => {
  const { q } = P;
  ground(
    b,
    mb,
    lod,
    P,
    P.R && P.cs === 'r'
      ? [
          { ...q, x1: q.x1 - c },
          { ...q, x0: q.x1 - c, z1: q.z1 - c },
        ]
      : [
          { ...q, x0: q.x0 + c },
          { ...q, x1: q.x0 + c, z1: q.z1 - c },
        ],
  );
};

// ============================================================================================== 13 corner building with video wall and roof billboards
const videoCorner = arch('video_corner', '街角大屏楼', {
  zones: { COMMERCIAL: 2.2, MIXED: 0.7 },
  w: [10, 60],
  d: [13, 50],
  floors: [5, 11],
  floorH: 4,
  int: [0.2, 1],
  corner: 'only',
  plan(b, rng) {
    const wall = vary(rng, rng.pick(WHITE), 0.04),
      roof = rng.pick(ROOFS),
      S = cornerSite(b, rng, { front: [1.1, 2], street: [1, 1.5] }),
      q = S.q,
      m = Math.min(q.x1 - q.x0, q.z1 - q.z0),
      fh = 4,
      f0 = 5,
      H = f0 + (b.floors - 1) * fh,
      c = clamp(m * rng.f(0.26, 0.4), 3, 9.5),
      kind = rng.pick(['patch', 'glass', 'ribbon']),
      scr = rng.pick(['wide', 'tall', 'two']),
      up = rng.pick([0, 0.6, 2, 2.4]),
      nb = rng.i(1, 3);
    return {
      ...S,
      wall,
      roof,
      acc: rng.pick(POP),
      fh,
      f0,
      H,
      c,
      kind,
      scr,
      up,
      nb,
      sg: slot(rng, 'dept'),
      s2: slot(rng, 'fashion'),
      s3: slot(rng, 'elec'),
      boxes: [{ ...q, y0: 0, y1: H }],
      fac: kind === 'ribbon' ? FAR.RIBBON : FAR.CURTAIN,
      far: mixHex(wall, 0x9cc7ea, 0.35),
    };
  },
  draw(b, mb, lod, rng, P) {
    const { q, f0, fh, H, c } = P,
      r = sub(rng),
      poly = chamferedCorner(q, c, [P.cn]),
      m = { patch: M.CURTAIN_GRID, glass: M.CURTAIN_BLUE, ribbon: M.WIN_RIBBON }[P.kind],
      hex = P.kind === 'glass' ? 0xb5d8f2 : P.wall;
    cornerGround(b, mb, lod, P, c);
    polyWalls(
      mb,
      poly,
      lod > 1 ? -b.drop : 0,
      f0,
      lod > 1 ? { ...sides(P, M.STORE_GLASS), c: M.STORE_GLASS } : sides(P, -1),
      4,
      f0,
      P.wall,
    );
    polyWalls(mb, poly, f0, H, { ...sides(P, P.kind === 'patch' ? -1 : m), c: M.METAL_PANEL }, 3, fh, hex);
    parapet(mb, poly, H, { kind: 'coping', h: 1.2, hex: P.wall, roof: P.roof }, lod);
    for (const e of edges(poly)) {
      if (e.side !== 'c' && !P.open.includes(e.side)) continue;
      const t = sub(r);
      onWall(mb, ...e.a, ...e.c, (L) => {
        const F = b.floors - 1,
          deep = Math.min(e.side === 'f' ? P.gap + 0.4 : P.st + 0.4, 1.8);
        if (e.side === 'c') {
          if (lod < 2) {
            const w = Math.min(L * 0.72, 8),
              a = (L - w) / 2,
              top = f0 - 0.9;
            if (lod) mb.facade(0, 0, L, 0, 0, f0, M.STORE_GLASS, 3, f0, P.wall);
            else {
              mb.use(P.wall, M.METAL_PANEL);
              qz(mb, 0, 0, a, top, 0);
              qz(mb, L - a, 0, L, top, 0);
              qz(mb, 0, top, L, f0, 0);
              mb.push().translate(0, 0.03, 0);
              portal(mb, a, L - a, top - 0.03, { rec: 1.1, mat: M.METAL_PANEL, hex: P.wall }, lod);
              mb.pop();
            }
            mb.use(P.acc, M.METAL_PANEL).box(0.1, f0 - 0.5, 0, L - 0.1, f0 - 0.1, 1.2, 'xXyYZ');
            if (!lod) bulbs(mb, 0.2, L - 0.2, f0 - 0.3, 1.2, lod);
          }
          const w = L - 0.6,
            h0 = f0 + 0.7,
            h1 = H + P.up,
            z = 0,
            b0 = Math.min(w / 4, 2.4),
            bh = Math.abs(P.up - b0 - 1.41) < 0.04 ? b0 + 0.1 : b0 /* clear of the coping */,
            room = h1 - h0 - bh - 0.7;
          let low = h0;
          if (P.scr === 'tall' && room < w * 2.6) screen(mb, 0.3, h0, L - 0.3, h0 + room, z, lod);
          else if (P.scr === 'two' && room > w * 1.15) {
            const h = Math.min(room / 2 - 0.2, w * 0.62);
            screen(mb, 0.3, h1 - bh - 0.7 - h, L - 0.3, h1 - bh - 0.7, z, lod);
            screen(mb, 0.3, h1 - bh - 1.1 - 2 * h, L - 0.3, h1 - bh - 1.1 - h, z, lod);
            low = h1 - bh - 1.6 - 2 * h;
          } else {
            const h = Math.min(room, w * 0.75);
            screen(mb, 0.3, h1 - bh - 0.7 - h, L - 0.3, h1 - bh - 0.7, z, lod);
            low = h1 - bh - 1.2 - h;
          }
          if (low - h0 > 2) {
            const o = lod > 1 ? 0.3 : lod ? 0.12 : 0.05;
            mb.facade(0.4, o, L - 0.4, o, h0, low, M.CURTAIN_BLUE, 1.8, fh, 0xb5d8f2);
            if (!lod) {
              mb.use(P.acc, M.PLAIN);
              for (const x of [0.2, L - 0.4]) mb.box(x, h0, 0, x + 0.2, low, 0.18, 'xXyYZ');
            }
          }
          board(mb, 'h', P.sg, L / 2, h1 - bh / 2 - 0.25, 0, bh * 4 - 0.3, bh - 0.08, lod, { neon: P.acc, d: 0.4 });
          if (h1 > H + 1.25 && lod < 2) {
            mb.use(P.acc, M.METAL_PANEL).box(0.2, H + 1.22, -0.5, L - 0.2, h1 + 0.1, -0.02, 'xXyYzZ');
          }
          return;
        }
        displayRow(
          mb,
          L,
          f0,
          { hex: P.wall, mat: M.METAL_PANEL, bay: 4.4, pier: 0.4, head: 0.9, doorAt: -1, frame: 0xf4f4f0 },
          lod,
        );
        awning(
          mb,
          0.3,
          L - 0.3,
          f0 - 0.2,
          0,
          {
            kind: P.kind === 'glass' ? 'glass' : 'flat',
            depth: deep * 0.7,
            hex: P.kind === 'glass' ? 0xb5d8f2 : P.acc,
            rods: false,
          },
          lod,
        );
        if (P.kind === 'patch') patchwork(mb, L, f0, fh, F, P, t, lod, { col: 6, calm: b.int, proud: 0.4 });
        else if (lod < 2) {
          mb.use(TRIM, M.PLASTER);
          if (!lod) for (let j = 1; j <= F; j++) mb.box(0, f0 + j * fh - 0.28, 0, L, f0 + j * fh, 0.18, 'xXyYZ');
          const n = Math.max(1, Math.floor(L / 7));
          for (let i = 0; i < n; i++) {
            const x = ((i + 0.5) * L) / n,
              k = t.next(),
              y = f0 + fh * (1 + Math.floor(k * Math.max(1, F - 3))),
              w = Math.min((L / n) * 0.76, 7),
              sl = slot(t, t.pick(['fashion', 'food', 'elec', 'shop']));
            board(mb, 'h', sl, x, y + w / 8 - 0.1, 0.18, w, w / 4, lod);
          }
        }
        const nearEnd = (e.side === 'f') === (P.cs === 'r');
        blades(
          mb,
          P,
          nearEnd ? L - 0.45 : 0.45,
          f0 + 0.6,
          Math.min(H - 0.8, f0 + 14),
          P.kind === 'patch' ? 0.45 : 0.2,
          { group: 'shop', w: 1.2, side: e.side !== 'f' },
          t,
          lod,
        );
      });
    }
    const D = P.cs === 'r' ? 1 : -1,
      W = q.x1 - q.x0,
      Z = q.z1 - q.z0,
      cw = Math.min(c * 1.3, 11),
      av = [],
      ex = (x0, x1, z0, z1) => av.push({ x0, x1, z0, z1 }),
      kx = D > 0 ? q.x1 : q.x0,
      front = [Math.min(W - c - 1.5, 12), Math.min(Z - c - 1.5, 12)],
      sc = r.chance(0.35);
    if (P.up < 1.2) {
      const k = c / 2 + 0.55;
      roofBoard(
        mb,
        kx - D * k,
        q.z1 - k,
        H,
        cw,
        sc ? cw * 0.5 : cw / 3.4,
        { yaw: (D * Math.PI) / 4, s: P.s2, kind: sc ? 'screen' : 'sign', legs: 2 },
        r,
        lod,
      );
      ex(kx - (D > 0 ? c + 2.4 : 0), kx + (D > 0 ? 0 : c + 2.4), q.z1 - c - 2.4, q.z1);
    }
    if (P.nb > 1 && front[0] > 5) {
      const x = D > 0 ? q.x0 + front[0] / 2 + 0.4 : q.x1 - front[0] / 2 - 0.4;
      roofBoard(mb, x, q.z1 - 0.7, H, front[0], front[0] / 3.6, { s: P.s3, legs: 1.6 }, r, lod);
      ex(x - front[0] / 2, x + front[0] / 2, q.z1 - 2.6, q.z1);
    }
    if (P.nb > 2 && front[1] > 5) {
      const z = q.z0 + front[1] / 2 + 0.6;
      roofBoard(mb, kx - D * 0.7, z, H, front[1], front[1] / 4, { s: P.sg, yaw: (D * Math.PI) / 2, legs: 1.6 }, r, lod);
      ex(D > 0 ? kx - 2.6 : kx, D > 0 ? kx : kx + 2.6, z - front[1] / 2, z + front[1] / 2);
    }
    ex(kx - (D > 0 ? c : 0), kx + (D > 0 ? 0 : c), q.z1 - c, q.z1);
    roofStuff(mb, q, H, rng, lod, { big: true, density: 0.52, avoid: av, hex: P.wall, max: 7 });
    service(mb, q, P, f0, H, b.floors - 1, fh, rng, lod, { ac: 0.55 });
    partyWalls(mb, q, P, f0, H, b.floors - 1, fh, rng, lod);
  },
});

// ============================================================================================== 14 corner building with a round glass tower
const roundCorner = arch('round_corner', '圆角塔楼', {
  zones: { COMMERCIAL: 1.7, MIXED: 0.9, WATERFRONT: 0.1 },
  w: [9, 50],
  d: [12, 46],
  floors: [5, 12],
  floorH: 3.9,
  int: [0.15, 1],
  corner: 'only',
  plan(b, rng) {
    const kind = rng.pick(['rings', 'brick', 'white', 'glass']),
      wall = vary(rng, rng.pick(kind === 'brick' ? [...WARM, 0xe9d9c3] : [...WHITE, ...STONE]), 0.04),
      roof = rng.pick(ROOFS),
      S = cornerSite(b, rng, { front: [1, 1.9], street: [0.9, 1.4] }),
      q = S.q,
      m = Math.min(q.x1 - q.x0, q.z1 - q.z0),
      fh = 3.9,
      f0 = 4.8,
      H = f0 + (b.floors - 1) * fh,
      R = clamp(m * rng.f(0.34, 0.48), 3, 9),
      crown = rng.pick(['drum', 'dome', 'disc', 'sign']),
      dh = rng.f(3.4, 7),
      step = b.floors > 6 && rng.chance(0.45),
      D = S.cs === 'r' ? 1 : -1,
      cx = (D > 0 ? q.x1 : q.x0) - D * R,
      cz = q.z1 - R,
      low = step ? H - 2 * fh : H;
    return {
      ...S,
      kind,
      wall,
      roof,
      acc: rng.pick([...POP, ...DEEP]),
      fh,
      f0,
      H,
      R,
      crown,
      dh,
      D,
      cx,
      cz,
      low,
      sg: slot(rng, 'fashion'),
      fac: kind === 'brick' ? FAR.PUNCHED : kind === 'glass' ? FAR.CURTAIN : FAR.RIBBON,
      far: kind === 'glass' ? mixHex(wall, 0x9cc7ea, 0.6) : wall,
      boxes: [
        { ...q, y0: 0, y1: low },
        {
          x0: cx - R * 0.85,
          x1: cx + R * 0.85,
          z0: cz - R * 0.85,
          z1: cz + R * 0.85,
          y0: low,
          y1: H + (crown === 'sign' ? 1 : dh),
        },
      ],
    };
  },
  draw(b, mb, lod, rng, P) {
    const { q, f0, fh, H, R, D, cx, cz, low } = P,
      r = sub(rng),
      seg = lod > 1 ? 3 : lod ? 5 : clamp(Math.round(R * 1.7), 8, 14),
      poly = roundedCorner(q, R, [P.cn], seg),
      wm = { rings: M.WIN_RIBBON, brick: M.WIN_ARCH, white: M.WIN_HOTEL, glass: M.CURTAIN_GRID }[P.kind],
      Fl = Math.round((low - f0) / fh),
      gl = 0xb5d8f2,
      rr = R - 0.55;
    cornerGround(b, mb, lod, P, R);
    const curve = P.kind === 'brick' ? M.WIN_ARCH : M.CURTAIN_BLUE,
      ch = P.kind === 'brick' ? P.wall : gl;
    const yb = lod > 1 ? -b.drop : f0;
    polyWalls(mb, poly, yb, low, sides(P, wm), 2.8, fh, P.wall);
    polyWalls(mb, poly, yb, low, { c: curve }, 2, fh, ch);
    if (lod < 2)
      polyWalls(
        mb,
        poly,
        0,
        f0,
        { f: -1, c: -1, r: P.R ? -1 : M.PLASTER, l: P.L ? -1 : M.PLASTER, b: M.PLASTER },
        3,
        f0,
        P.wall,
      );
    parapet(mb, poly, low, { kind: P.kind === 'brick' ? 'cornice' : 'coping', h: 1, hex: P.wall, roof: P.roof }, lod);
    const wrap = [],
      E = edges(poly);
    for (const e of E)
      if (e.side === 'c' || P.open.includes(e.side)) {
        if (!wrap.length) wrap.push(e.a);
        wrap.push(e.c);
      }
    const path =
      P.R && P.L
        ? null
        : P.cs === 'l'
          ? (() => {
              const i = E.findIndex((e) => e.side === 'l'),
                o = [];
              for (let k = 0; k < E.length; k++) {
                const e = E[(i + k) % E.length];
                if (e.side !== 'c' && !P.open.includes(e.side)) break;
                if (!o.length) o.push(e.a);
                o.push(e.c);
              }
              return o;
            })()
          : wrap;
    if (lod < 2 && path) {
      const o = lod ? 0.12 : { rings: 0.4, brick: 0.16, white: 0.2, glass: 0.14 }[P.kind],
        bh = { rings: 0.75, brick: 0.3, white: 0.35, glass: 0.22 }[P.kind],
        c = P.kind === 'brick' ? 0xf0e6d4 : mixHex(P.wall, 0xffffff, 0.35);
      mb.use(c, P.kind === 'brick' ? M.STONE : M.PLAIN);
      for (let j = 0; j < Fl; j++)
        if (!lod || j % 2 === 0)
          sweep(
            mb,
            path,
            [
              [0, bh],
              [o, bh],
              [o, 0],
              [0, 0],
            ],
            { y: f0 + j * fh },
          );
      if (!lod && P.kind === 'rings') {
        mb.use(P.acc, M.NEON);
        for (let j = 1; j < Fl; j += 2)
          sweep(
            mb,
            path,
            [
              [o, 0.42],
              [o + 0.05, 0.42],
              [o + 0.05, 0.34],
              [o, 0.34],
            ],
            { y: f0 + j * fh, caps: false },
          );
      }
    }
    if (lod < 2)
      for (const e of E) {
        if (e.side !== 'c' && !P.open.includes(e.side)) continue;
        onWall(mb, ...e.a, ...e.c, (L) => {
          const top = f0 - 0.8,
            hex = P.kind === 'brick' ? 0xf0e6d4 : P.wall,
            mat = P.kind === 'brick' ? M.STONE : M.TILE_SMALL;
          if (e.side !== 'c') {
            displayRow(
              mb,
              L,
              f0,
              { hex, mat, bay: 4.2, pier: 0.6, head: 0.8, doorAt: -1, frame: P.kind === 'brick' ? 0xb98a5e : 0xf4f4f0 },
              lod,
            );
            return;
          }
          if (lod) {
            mb.facade(0, 0, L, 0, 0, f0, M.STORE_GLASS, 3, f0, hex);
            return;
          }
          mb.use(hex, mat);
          qz(mb, 0, top, L, f0, 0);
          const mid = E.filter((u) => u.side === 'c'),
            k = Math.abs(mid.indexOf(e) - (mid.length - 1) / 2) < 1.6;
          if (k) {
            sash(mb, 0, 0, L, 2.4, 0, { hex: 0x8b99a8, glass: 'display', t: 0.08 });
            sash(mb, 0, 2.4, L, top, 0, { hex: 0xf4f4f0 });
          } else {
            mb.use(hex, mat);
            qz(mb, 0, 0, L, 0.3, 0);
            sash(mb, 0, 0.3, L, top, 0, { hex: 0xf4f4f0, glass: 'display' });
          }
        });
      }
    if (lod < 2) {
      const a = [],
        n = lod ? 4 : seg,
        A0 = D > 0 ? 0 : Math.PI / 2;
      for (let i = 0; i <= n; i++) {
        const t = A0 + (1 - i / n) * (Math.PI / 2);
        a.push([cx + Math.cos(t) * R, cz + Math.sin(t) * R]);
      }
      mb.use(P.acc, M.METAL_PANEL);
      sweep(
        mb,
        a,
        [
          [0, f0 - 0.1],
          [1, f0 - 0.1],
          [1, f0 - 0.45],
          [0, f0 - 0.45],
          [0, f0 - 0.1],
        ].slice(0, 4),
      );
    }
    if (H > low + 1) {
      mb.use(ch, curve, 20, 39).cyl(cx, low, cz, rr, H - low, lod > 1 ? 8 : lod ? 10 : 24, {
        cap: false,
        matUV: [Math.round(rr * 3), 2],
      });
      circle(mb.use(P.roof, M.ROOF_FLAT), cx, cz, rr, lod > 1 ? 8 : lod ? 10 : 24, H);
      if (!lod) {
        mb.use(mixHex(P.wall, 0xffffff, 0.35), M.PLAIN);
        for (const y of [low + fh, H - 0.35]) mb.cyl(cx, y - 0.15, cz, rr + 0.25, 0.3, 24, { capBottom: true });
      }
    }
    const g = lod > 1 ? 7 : lod ? 10 : 24,
      y = H,
      c0 = rr - 0.7,
      white = mixHex(P.wall, 0xffffff, 0.4);
    let hi = y;
    if (P.crown === 'drum') {
      mb.use(gl, M.CURTAIN_BLUE, 20, 35).cyl(cx, y, cz, c0, P.dh, g, {
        matUV: [Math.round(c0 * 3), Math.max(1, Math.round(P.dh / 3.5))],
        cap: false,
      });
      mb.use(white, M.PLAIN).cyl(cx, y + P.dh, cz, c0 + 0.3, 0.5, g, { capBottom: true });
      hi = y + P.dh + 0.5;
    } else if (P.crown === 'dome') {
      mb.use(white, M.PLASTER).cyl(cx, y, cz, c0, 1.6, g, { cap: false });
      mb.use(r.pick([0x7fae9e, 0x7f93a8, 0xb5745c]), M.ROOF_METAL).sphere(
        cx,
        y + 1.6,
        cz,
        c0 + 0.15,
        g,
        lod > 1 ? 3 : lod ? 4 : 8,
        { half: true, sy: 0.85 },
      );
      if (!lod) mb.use(0xf2c96a, M.PLAIN).cyl(cx, y + 1.5 + c0 * 0.85, cz, 0.1, 3, 6, { r1: 0.02 });
      hi = 0;
    } else if (P.crown === 'disc') {
      mb.use(0x7d8b9c, M.PLAIN).cyl(cx, y, cz, c0 * 0.5, P.dh * 0.6, g, { cap: false });
      mb.use(P.acc, M.PLAIN).cyl(cx, y + P.dh * 0.6, cz, R * 0.92, 0.6, g, { capBottom: true });
      hi = y + P.dh * 0.6 + 0.6;
    } else {
      const w = Math.min(R * 1.5, 9);
      roofBoard(
        mb,
        cx + D * R * 0.45,
        cz + R * 0.45,
        y,
        w,
        w / 3.4,
        { yaw: (D * Math.PI) / 4, s: P.sg, legs: 1.5 },
        r,
        lod,
      );
      hi = 0;
    }
    if (hi && !lod) antenna(mb, cx, cz, hi, { kind: 'whip', h: 4 }, lod);
    // name on the curve, one board in the middle; blades where the straight fronts begin
    const aw = Math.min(R * 0.8, 4.6),
      k = R * 0.7071;
    onWall(
      mb,
      cx + D * k - (aw / 2) * 0.7071,
      cz + k + D * (aw / 2) * 0.7071,
      cx + D * k + (aw / 2) * 0.7071,
      cz + k - D * (aw / 2) * 0.7071,
      (L) => {
        board(mb, 'h', P.sg, L / 2, low - aw / 8 - 0.5, 0.3, aw, aw / 4, lod, { d: 0.25, neon: P.acc });
        if (lod < 2 && Fl > 4)
          board(mb, 'v', slot(r, 'fashion', 'v'), L / 2, f0 + fh * 1.5 + 1.4, 0.45, 1.4, 5.6, lod, { d: 0.25 });
        else r.next();
      },
    );
    for (const e of E)
      if (e.side !== 'c' && P.open.includes(e.side) && e.L > 5)
        onWall(mb, ...e.a, ...e.c, (L) => {
          const t = sub(r),
            z = lod ? 0.12 : 0.42,
            near = (e.side === 'f') === D > 0;
          blades(mb, P, near ? L - 0.6 : 0.6, f0 + 1, Math.min(low - 1, f0 + 9), z, { group: 'shop', w: 1 }, t, lod);
          const s = slot(t, t.pick(['fashion', 'food'])),
            w = Math.min(L * 0.4, 6),
            x = near ? w / 2 + 0.8 : L - w / 2 - 0.8;
          if (w > 2) board(mb, 'h', s, x, low - 1 - w / 8, z, w, w / 4, lod);
        });
    roofStuff(mb, q, low, rng, lod, {
      big: Fl > 6,
      density: 0.6,
      home: false,
      avoid: [{ x0: cx - R - 0.4, x1: cx + R + 0.4, z0: cz - R - 0.4, z1: cz + R + 0.4 }],
      hex: P.wall,
      max: 7,
    });
    service(mb, q, P, f0, low, Fl, fh, rng, lod, { ac: 0.5 });
    partyWalls(mb, q, P, f0, low, Fl, fh, rng, lod);
  },
});

export const archetypes = [
  department,
  mall,
  flagFold,
  flagSkin,
  flagCubes,
  cinema,
  arcade,
  karaoke,
  electronics,
  books,
  tenants,
  pencil,
  videoCorner,
  roundCorner,
];
archetypes.forEach(fitFar); // far boxes follow the mesh of lod 2
