// Office blocks of the inner city, 4 to 20 floors, on lots from 5 m (pencil buildings) to 130 m (office complexes with plaza and car park).
// Every archetype is a plan (all decisions, footprint, boxes) and a detail function. The plan feeds lod 0, 1, 2 and far(), so the levels always agree.
//   boxes: for massing() of the kit. Those with `g` are ground floors, g[side] = what stands behind that side:
//          'mix' shops, lobby, services | 'lobby' | 'hall' glazed hall | 'serv' blind service wall | 'plain' bare wall | 'none' drawn by the archetype
//   Wall ornaments work in the wall frame of the kit (x along the wall, y up, +z outwards) and stand at least 3 cm in front of the pattern.
import { fitFar } from './farfit.js';
import { blindLife } from './cbd_blindwalls.js';
import { M, FAR } from '../../core/matids.js';
import { Rng } from '../../core/rng.js';
import { mixHex } from '../../core/plantkit.js';
import {
  onWall,
  onSide,
  at,
  sweep,
  strip,
  hollow,
  disc,
  beam,
  sash,
  lotBase,
  shopFront,
  awning,
  rollerDoor,
  door,
  windowGeo,
  parapet,
  roofClutter,
  massing,
  drawMass,
  railing,
  exteriorStair,
  fireEscape,
  acColumn,
  pipeRun,
  ductRiser,
  meterBoxes,
  cableBox,
  vent,
  ladder,
  lampWall,
  planterPot,
  plantBed,
  yardTree,
  parkedCars,
  bikeShed,
  trashCorner,
  cafeTables,
  prop,
  fasciaSign,
  bladeSigns,
  roofSign,
  billboardFrame,
  standSign,
  signSlot,
  banner,
  mansard,
  waterTank,
  vary,
} from '../../core/buildkit.js';
export const family = 'cbd_offices';

const cl = (v, a, b) => (v < a ? a : v > b ? b : v),
  lp = (a, b, t) => a + (b - a) * t,
  bays = (L, bay) => Math.max(1, Math.round(L / bay)),
  CORNER = 1,
  SIDE_L = 16,
  SIDE_R = 32;
const LIGHT = [0xf4f1ea, 0xede7db, 0xe3e8ec, 0xd8e2ea, 0xf2e4d0, 0xe9d9c3, 0xdce6e2, 0xcfdce8],
  BRICK = [0xd98b66, 0xc8705a, 0xe2a77a, 0xb9695a],
  TILE = [0xebc49a, 0xe2a77a, 0xd98b66, 0xe9d9c3, 0xf2e4d0, 0xc9b8a6, 0xc7cfd4, 0xdce6e2, 0xb98f7c, 0xa9b9c8],
  GLASS = [0x9cc7ea, 0xb5d8f2, 0x7fb2e0, 0xa9d3e8, 0xc9e4f4, 0x5e8fc2, 0x8fcfd6],
  STONE = [0xe9e2d2, 0xddd6c8, 0xd3d6d6, 0xc9ced2, 0xe6d6c4],
  ROOF = [0xc3ccd2, 0xb5c0c8, 0xd3d8d8, 0x9dbfa2, 0xa9c4d8],
  ACC = [0xe5522f, 0x2f7fc9, 0xf2b33c, 0x3f9a78, 0x5b6fb5, 0x35a3a8],
  METAL = [0xe9ecee, 0xc3ccd4, 0x8b99a8, 0x6f7f92, 0xb9a48c];

// ================================================================================================ plan helpers
/** Footprint q of the building on its lot and what is left over: fz, bz free depth in front and behind, gl, gr free width left and right, sl, sr: a street runs there. Large lots get a car park beside or behind the building. */
function site(b, r, { maxW = 60, maxD = 34, front = [0.5, 1.4], back = [0.8, 2.8], gap = [0.3, 0.5] } = {}) {
  const narrow = b.w < Math.ceil(-(b.front || 0) / 0.175) * 0.27 + 1.75,
    kf = r.f(...front),
    kb = r.f(...back),
    kg = r.f(...gap),
    u = r.next(),
    v = r.next(),
    H = Math.max(0, -(b.front || 0)),
    sl = !!(b.flags & SIDE_L),
    sr = !!(b.flags & SIDE_R) || (!!(b.flags & CORNER) && !sl);
  let fz = Math.max(
      kf * (b.d > 28 ? 1.4 : 1),
      H > 0.9 && narrow
        ? Math.min(Math.ceil(H / 0.175) * 0.2 + 1.1, b.d * 0.32)
        : H > 0.9 && b.d > 14
          ? 2.7
          : H > 0.3
            ? 1.5
            : 0,
    ) /* stairs from the street with 1.3 m of terrace behind them; no flight along the street on a narrow lot */,
    bz = Math.min(kb, b.d * 0.17),
    gl = kg + (sl ? 0.35 : 0),
    gr = kg + (sr ? 0.35 : 0);
  const ew = b.w - gl - gr - maxW,
    ed = b.d - fz - bz - maxD,
    left = sl === sr ? u < 0.5 : sr;
  if (ew > 5.5 || (ed > 7 && b.w > 28)) {
    if (left) gl += Math.max(ew, 6);
    else gr += Math.max(ew, 6);
  } else if (ew > 0) {
    gl += ew / 2;
    gr += ew / 2;
  }
  if (ed > 0) {
    fz += Math.min(ed > 4 ? ed * lp(0.2, 0.6, v) : ed, 18);
    bz = b.d - fz - maxD;
  }
  return { q: { x0: -b.w / 2 + gl, x1: b.w / 2 - gr, z0: -b.d / 2 + bz, z1: b.d / 2 - fz }, fz, bz, gl, gr, sl, sr, H };
}
/** Box with moved sides: [front, right, back, left] inwards. */
const inset = (q, f, r = f, b = r, l = r) => ({ x0: q.x0 + l, x1: q.x1 - r, z0: q.z0 + b, z1: q.z1 - f });
const wx = (q) => q.x1 - q.x0,
  dz = (q) => q.z1 - q.z0;
/** What stands behind the sides of a ground floor: shops where a street is, services elsewhere. */
const gsides = (s, f = 'mix', side = 'mix') => ({
  f,
  l: s.sl ? side : s.gl > 3 ? 'hall' : 'serv',
  r: s.sr ? side : s.gr > 3 ? 'hall' : 'serv',
  b: 'serv',
});
/** Wall materials: street sides like the front, sides with some distance get windows, party walls are blind. */
const wsides = (s, front, open, blind, back = open) => ({
  f: front,
  l: s.sl ? front : s.gl > 2 ? open : blind,
  r: s.sr ? front : s.gr > 2 ? open : blind,
  b: back,
});
const worn = (hex, b, k = 0.22) => mixHex(hex, 0xc0b9ac, (1 - b.int) * k);
/** Path along contiguous sides of a box in the order l f r b, outside on the right; all four = closed. */
function sidePath(q, sides) {
  const P = [
      [q.x0, q.z0],
      [q.x0, q.z1],
      [q.x1, q.z1],
      [q.x1, q.z0],
    ],
    i = 'lfrb'.indexOf(sides[0]),
    n = sides.length;
  return { pts: Array.from({ length: n === 4 ? 4 : n + 1 }, (_, k) => P[(i + k) % 4]), closed: n === 4 };
}
/** Sides that show a rich facade: front plus street or free sides. */
const rich = (s) => (s.sl || s.gl > 2 ? 'l' : '') + 'f' + (s.sr || s.gr > 2 ? 'r' : '');

// ================================================================================================ ornaments
/** Projecting ledges round the given sides of a box or along a path. ys = lower edges, h high, d deep. */
function ledges(mb, q, sides, ys, h, d, hex, mat, lod) {
  if (lod > 1) return;
  const { pts, closed } = Array.isArray(q) ? { pts: q, closed: false } : sidePath(q, sides);
  mb.use(hex, mat);
  for (const y of ys)
    sweep(
      mb,
      pts,
      [
        [0, h],
        [d, h],
        [d, 0],
        [0, 0],
      ],
      { closed, y },
    );
}
const levels = (y0, n, fh, off = 0) => Array.from({ length: Math.max(0, n) }, (_, i) => y0 + i * fh + off);
/** Upright strips on the bay lines of a wall of length L; every = only each n-th line. */
function piers(
  mb,
  L,
  y0,
  y1,
  nb,
  { every = 1, w = 0.4, d = 0.15, hex, mat = M.PLAIN, ends = true, faces = 'xXZyY' },
  lod,
) {
  if (lod > 1) return;
  mb.use(hex, mat);
  for (let i = 0; i <= nb; i += every) {
    if (!ends && (i === 0 || i === nb)) continue;
    const x = cl((L * i) / nb, w / 2 + 0.02, L - w / 2 - 0.02);
    mb.box(x - w / 2, y0, 0, x + w / 2, y1, d, faces);
  }
}
/** Red triangles on the windows the fire brigade enters through. */
function rescue(mb, L, nb, y0, n, fh, lod) {
  if (lod) return;
  mb.use(0xe0402f, M.PLAIN);
  const x = ((Math.floor(nb / 2) + 0.5) * L) / nb;
  for (let i = 1; i < n; i++) {
    const y = y0 + (i + 0.62) * fh;
    mb.tri([x - 0.13, y + 0.2, 0.035], [x, y, 0.035], [x + 0.13, y + 0.2, 0.035]);
  }
}
/** Blade signs on the wall z, hung on an upright rail that clears ledges and piers of depth `reach`; never wider than the room above the pavement allows. */
function blade(mb, b, x, y0, y1, z, reach, group, r, lod) {
  const f = z + reach + 0.05,
    w = Math.min(0.85, b.d / 2 + 0.5 - f - 0.16);
  if (w < 0.45 || y1 - y0 < 1) {
    r.uint();
    return;
  }
  if (!lod) mb.use(0x7d8894, M.PLAIN).box(x - 0.09, y0, z, x + 0.09, y1 - 0.04, f, 'xXZ');
  bladeSigns(mb, x, y0, y1, f, { group, w }, r, lod);
}
/** Keeps the machines of the roof away from a rectangle on box e. */
const reserve = (e, x0, z0, x1, z1) => {
  (e.avoid ??= []).push({ x0, z0, x1, z1 });
};
/** Company name on posts behind the front parapet of box e. */
function roofName(mb, e, x, w, o, r, lod) {
  const z = e.z1 - 0.8;
  reserve(e, x - w / 2 - 0.2, z - 1.7, x + w / 2 + 0.2, e.z1);
  roofSign(mb, x, z, e.y1, w, { legs: Math.max(0.9, (e.edge?.h ?? 0) + 0.55), ...o }, r, lod);
}
/** Lit vertical glass strip (stairwell, lift lobby) standing 12 cm out of a wall. */
function glassStrip(mb, x0, x1, y0, y1, fh, hex, frame, lod) {
  if (lod > 1) return;
  mb.use(frame, M.PLAIN).box(x0, y0, 0, x1, y1, 0.12, 'xXyY');
  mb.facade(x0, 0.12, x1, 0.12, y0, y1, M.CURTAIN_GRID, x1 - x0, fh, hex);
}
/** Underside of a box that hangs over the box s below it. */
function soffit(mb, q, s, hex, lod) {
  if (lod > 1) return;
  mb.use(hex, M.METAL_PANEL);
  const y = q.y0,
    a = Math.max(q.z0, s.z0),
    c = Math.min(q.z1, s.z1);
  if (q.z1 > s.z1 + 0.02) mb.box(q.x0, y, s.z1, q.x1, y, q.z1, 'y');
  if (q.z0 < s.z0 - 0.02) mb.box(q.x0, y, q.z0, q.x1, y, s.z0, 'y');
  if (q.x0 < s.x0 - 0.02) mb.box(q.x0, y, a, s.x0, y, c, 'y');
  if (q.x1 > s.x1 + 0.02) mb.box(s.x1, y, a, q.x1, y, c, 'y');
}
/** Classical column with base and capital. */
function column(mb, x, y, z, h, rad, hex, lod) {
  mb.use(hex, M.STONE);
  if (lod) {
    mb.cbox(x, y, z, rad * 1.8, h, rad * 1.8, 'xXzZ');
    return;
  }
  mb.cbox(x, y, z, rad * 2.8, rad * 0.5, rad * 2.8);
  mb.cyl(x, y + rad * 0.5, z, rad * 1.18, rad * 0.35, 12);
  mb.use(hex, M.PLASTER).cyl(x, y + rad * 0.85, z, rad, h - rad * 1.75, 12, { r1: rad * 0.84, cap: false });
  mb.use(hex, M.STONE).cyl(x, y + h - rad * 0.9, z, rad * 0.86, rad * 0.45, 12, {
    r1: rad * 1.25,
    cap: false,
    capBottom: false,
  });
  mb.cbox(x, y + h - rad * 0.45, z, rad * 2.7, rad * 0.45, rad * 2.7, 'xXyzZ');
}
const LIT = [22, 63, 86, 90, 114, 181, 222];
/** Draws ground floor glass with a seed whose storey 0 is lit in the evening, in a warm tone (curtain walls light up storey by storey, see facades.glsl.js). */
function litHall(mb, draw) {
  const s = mb.seed;
  mb.setSeed(LIT[s % LIT.length]);
  draw();
  mb.setSeed(s);
}
/** Facade along a curved path with smooth normals; whole bays run round the curve. */
function curveWall(mb, pts, y0, y1, mat, bay, fh, hex) {
  const S = [0];
  for (let i = 1; i < pts.length; i++)
    S.push(S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = S[S.length - 1],
    fac = mat >= 40,
    nb = fac ? bays(L, bay) : L,
    nf = fac ? bays(y1 - y0, fh) : y1 - y0,
    v0 = fac ? 0 : y0;
  mb.use(
    hex,
    mat,
    fac ? cl(Math.round((L / nb) * 10), 1, 255) : 0,
    fac ? cl(Math.round(((y1 - y0) / nf) * 10), 1, 255) : 0,
  );
  let k = -1;
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)],
      c = pts[Math.min(pts.length - 1, i + 1)],
      x = c[0] - a[0],
      z = c[1] - a[1],
      u = (S[i] / L) * nb,
      j = mb.v(p[0], y0, p[1], -z, 0, x, u, v0);
    mb.v(p[0], y1, p[1], -z, 0, x, u, v0 + nf);
    if (k >= 0) {
      mb.i3(k, j, j + 1);
      mb.i3(k, j + 1, k + 1);
    }
    k = j;
  });
}

// ================================================================================================ ground floors (wall frame)
/** Order and width of the units along a street wall of length L. o: lift, bank, ramp, service, lobby (false = shops only), grand. */
function units(L, r, o) {
  const F = [],
    S = [],
    u = r.next(),
    v = r.next(),
    k = r.f(5, 8.5),
    jit = Array.from({ length: 12 }, () => r.f(0.8, 1.25));
  let rest = L;
  const add = (kind, w) => {
    if (rest - w < 0) return;
    F.push([kind, w]);
    rest -= w;
  };
  if (o.lobby !== false) add('lobby', L < 7 ? cl(L * 0.38, 1.7, 2.5) : cl(L * lp(0.2, 0.34, v), 2.8, o.grand ? 12 : 7));
  if (o.lift && L > 9) add('lift', 3.4);
  if (o.ramp && !o.corner && L > 16) add('ramp', 4.4);
  if (o.bank && rest > 9) add('bank', cl(rest * 0.55, 7, 15));
  if (o.service && L > 11) add('serv', lp(1.6, 3.4, v));
  const n = rest < 2.3 ? 0 : cl(Math.round(rest / k), 1, 12);
  if (!n) {
    if (F.length) F[0][1] += rest;
    else S.push(['shop', rest]);
  } else {
    const w = jit.slice(0, n),
      sum = w.reduce((a, c) => a + c, 0);
    for (const j of w) S.push(['shop', (rest * j) / sum]);
  }
  const lob = F.filter((e) => e[0] === 'lobby'),
    big = F.filter((e) => e[0] === 'bank'),
    end = F.filter((e) => /lift|ramp|serv/.test(e[0])),
    list = [...big, ...S];
  list.splice(u < 0.35 ? 0 : u < 0.65 ? list.length >> 1 : list.length, 0, ...lob);
  const all = u < 0.35 ? [...list, ...end] : [...end, ...list];
  let x = 0;
  return all.map(([kind, w]) => {
    const e = { kind, x0: x, x1: x + w };
    x += w;
    return e;
  });
}
const flat = (mb, c, x0, y0, x1, y1) => {
  if (x1 - x0 > 0.02 && y1 - y0 > 0.02) mb.use(c.hex, c.mat).box(x0, y0, 0, x1, y1, 0, 'Z');
};
/** Entrance hall: recess with stone reveals, lit ceiling, glass front with doors, sometimes a revolving door, a canopy and the company name. */
function lobby(mb, x0, x1, h, c, r, lod) {
  const w = x1 - x0,
    small = w < 2.8,
    rec = small ? 0.7 : Math.min(c.deep * 0.3, c.corner ? 1.15 : 9, r.f(1.2, 2.6)),
    v = r.next(),
    t = r.next(),
    off = r.pick([0, 0, 0.5, -0.5]),
    slot = signSlot('h', 'office', r),
    s = new Rng(r.uint()),
    can = small ? (v < 0.5 ? 'flat' : null) : v < 0.45 ? 'flat' : v < 0.7 ? 'glass' : null;
  const pw = cl(w * 0.07, 0.14, 0.55),
    oh = Math.min(h - 1.15, small ? 2.55 : h > 5 ? 4.2 : 3.2),
    a = x0 + pw,
    e = x1 - pw,
    W = e - a,
    dep = Math.min(c.front, small ? 0.8 : 1.8) + 0.1;
  if (lod) {
    litHall(mb, () => mb.facade(x0, 0, x1, 0, 0, h, M.CURTAIN_GRID, 2.2, h, 0xb5d8f2));
    if (can && !small) mb.use(0xdfe3e5, M.METAL_PANEL).box(a, oh + 0.05, 0, e, oh + 0.3, dep, 'xXyYZ');
    return;
  }
  flat(mb, c, x0, 0, a, oh);
  flat(mb, c, e, 0, x1, oh);
  flat(mb, c, x0, oh, x1, h);
  mb.use(c.stone, M.STONE);
  hollow(mb, a, 0, -rec, e, oh, 0, 'xX');
  mb.use(mixHex(c.stone, 0xffffff, 0.3), M.TILE_SMALL);
  hollow(mb, a, 0, -rec, e, oh, 0, 'y');
  mb.use(0xf4f1ea, M.PLAIN);
  hollow(mb, a, 0, -rec, e, oh, 0, 'Y');
  mb.use(0xfff0cc, M.EMISSIVE, 140);
  const nl = Math.max(1, Math.round(W / 1.8));
  for (let i = 0; i < nl; i++)
    mb.cbox(a + ((i + 0.5) * W) / nl, oh - 0.03, -rec / 2, Math.min(0.9, W * 0.4), 0, 0.14, 'y');
  const dw = small ? Math.min(1.1, W * 0.75) : 1.9,
    hd = 2.3,
    dx = lp(a, e, 0.5) - dw / 2 + off * (W - dw) * 0.8,
    fr = c.frame,
    nx = (l) => Math.max(1, Math.round(l / 1.5)),
    top = oh - hd > 0.25;
  for (const [p, q] of [
    [a, dx],
    [dx + dw, e],
  ])
    if (q - p > 0.12) sash(mb, p, 0, q, oh, -rec, { hex: fr, nx: nx(q - p), ny: oh > 3.6 ? 2 : 1 });
    else if (q - p > 0.01) {
      mb.use(fr, M.PLAIN).box(p, 0, -rec, q, oh, -rec, 'Z');
    }
  for (let i = 0; i < (small ? 1 : 2); i++) {
    const m = small ? dw : dw / 2;
    sash(mb, dx + i * m, 0, dx + (i + 1) * m, hd, -rec, { t: 0.08, hex: c.accent });
  }
  if (top) sash(mb, dx, hd, dx + dw, oh, -rec, { hex: fr });
  mb.use(0xd3dade, M.PLAIN);
  for (const i of small ? [dw - 0.14] : [dw / 2 - 0.13, dw / 2 + 0.13])
    mb.box(dx + i - 0.02, 0.8, -rec, dx + i + 0.02, 1.4, -rec + 0.07, 'xXyYZ');
  if (W > 6 && rec > 1.9 && t < 0.5) {
    const cx = dx > a + W / 2 - dw / 2 ? a + 1.3 : e - 1.3;
    mb.use(0xb9d9ea, M.GLASS).cyl(cx, 0.02, -rec + 0.7, 1, 2.3, 12, { cap: false });
    mb.use(fr, M.PLAIN).cyl(cx, 2.32, -rec + 0.7, 1.06, 0.25, 12, { capBottom: true });
  }
  if (W > 7)
    for (const k of [0.3, 0.7]) mb.use(c.stone, M.STONE).cyl(lp(a, e, k), 0, -0.45, 0.24, oh, 12, { cap: false });
  if (can)
    awning(mb, a - 0.05, e + 0.05, oh + 0.3, 0, {
      kind: can,
      depth: dep,
      hex: can === 'flat' ? s.pick([0xdfe3e5, 0x8b99a8, 0xf4f1ea]) : undefined,
      rods: h > oh + 1.2 && t > 0.5,
    });
  const sw = Math.min(W * 0.9, 4, (h - oh - 0.76) * 3.8);
  if (sw > 1 && !(h > oh + 1.2 && t > 0.5 && can)) mb.sign('h', slot, (a + e) / 2, oh + 0.36 + sw / 8, 0.04, sw);
  if (pw > 0.3) {
    mb.use(0xc9a86a, M.METAL_PANEL).box(x1 - pw * 0.85, 1.3, 0, x1 - pw * 0.15, 1.75, 0.03, 'xXyYZ');
  }
  if (!small) for (const x of [a + 0.4, e - 0.4]) planterPot(mb, x, 0, -0.45, 0.24, s);
}
/** Garage lift: wide shutter with warning lamps, mirror and tariff plate. */
function parkLift(mb, x0, x1, h, c, r, lod) {
  flat(mb, c, x0, 0, x1, h);
  const op = r.chance(0.3) ? 0.75 : 0,
    hex = r.pick([0xc3ccd2, 0x9fb4c4, 0xd6cdb8]),
    dh = Math.min(2.9, h - 0.6);
  const m = (x0 + x1) / 2;
  x0 = Math.max(x0, m - 1.7);
  x1 = Math.min(x1, m + 1.7);
  rollerDoor(mb, x0 + 0.35, x1 - 0.35, 0, 0, dh, { hex, open: op }, lod);
  if (lod) return;
  mb.use(0xf2c33c, M.PLAIN);
  for (const x of [x0 + 0.12, x1 - 0.26]) mb.box(x, 0, 0, x + 0.14, 1, 0.1, 'xXYZ');
  mb.use(0x2f7fc9, M.EMISSIVE, 90).box(x0 + 0.35, dh + 0.1, 0, x0 + 0.85, dh + 0.42, 0.12, 'xXyYZ');
  for (const [i, k] of [0xe5482f, 0x3fb878].entries()) {
    mb.use(k, M.EMISSIVE, 120);
    disc(mb, x1 - 0.6 - i * 0.3, dh + 0.26, 0.05, 0.11, 8);
  }
  mb.use(0xe58a2f, M.PLAIN);
  disc(mb, x0 + 0.18, 2.3, 0.2, 0.2, 9);
  beam(mb, [x0 + 0.18, 2.3, 0], [x0 + 0.18, 2.3, 0.18], 0.04, 0.04, false);
}
/** Way down to the garage: ramp inside the house, barrier, height bar. Needs a hole in the lot slab (the footprint). */
function garageRamp(mb, x0, x1, h, c, r, lod) {
  const a = x0 + 0.4,
    e = x1 - 0.4,
    oh = 2.7,
    D = Math.min(c.deep * 0.5, 6),
    low = D * 0.17,
    open = r.chance(0.4);
  if (lod) {
    flat(mb, c, x0, oh, x1, h);
    flat(mb, c, x0, 0, a, oh);
    flat(mb, c, e, 0, x1, oh);
    mb.use(0x8792a4, M.PLAIN).box(a, 0, 0, e, oh, 0, 'Z');
    return;
  }
  flat(mb, c, x0, 0, a, oh);
  flat(mb, c, e, 0, x1, oh);
  flat(mb, c, x0, oh, x1, h);
  mb.use(0xc3c8cc, M.CONCRETE).quad([a, 0, 0], [e, 0, 0], [e, -low, -D], [a, -low, -D]);
  mb.use(0xd3d8da, M.CONCRETE);
  hollow(mb, a, -low, -D, e, oh, 0, 'xXY');
  mb.use(0x7d889c, M.PLAIN);
  hollow(mb, a, -low, -D, e, oh, 0, 'z');
  mb.use(0xfff0cc, M.EMISSIVE, 130);
  for (const z of [0.25, 0.7]) mb.cbox((a + e) / 2, oh - 0.03, -D * z, 1.4, 0, 0.16, 'y');
  for (let i = 0; i < 6; i++) {
    mb.use(i % 2 ? 0x55657e : 0xf2c33c, M.PLAIN);
    const s = (e - a) / 6;
    mb.box(a + i * s, oh - 0.32, 0.03, a + (i + 1) * s, oh - 0.1, 0.08, 'yYzZ' + (i === 0 ? 'x' : i === 5 ? 'X' : ''));
  }
  mb.use(0xf2f2ee, M.PLAIN).cbox(a + 0.3, 0, -0.5, 0.3, 1, 0.3);
  mb.use(0xe5522f, M.PLAIN);
  if (open) mb.box(a + 0.26, 1, -0.54, a + 0.34, 2.6, -0.46, 'xXzZ');
  else mb.box(a + 0.45, 0.85, -0.54, e - 0.2, 0.95, -0.46, 'XyYzZ');
}
/** Bank hall: tall display glass between stone piers. */
function bankHall(mb, x0, x1, h, c, r, lod) {
  const slot = signSlot('h', 'office', r),
    n = Math.max(2, Math.round((x1 - x0) / 2.6)),
    low = r.f(0.35, 0.7),
    sb = Math.min(1, h * 0.2),
    s = (x1 - x0) / n,
    dr = r.i(0, n - 1);
  if (lod) {
    mb.facade(x0, 0, x1, 0, 0, h, M.STORE_GLASS, 2.6, h, c.stone);
    return;
  }
  const cs = { hex: c.stone, mat: M.STONE },
    p = 0.28,
    y1 = h - sb;
  flat(mb, cs, x0, y1, x1, h);
  for (let i = 0; i < n; i++) {
    const a = x0 + i * s,
      q = i === dr;
    flat(mb, cs, a, 0, a + p, y1);
    flat(mb, cs, a + s - p, 0, a + s, y1);
    mb.use(c.stone, M.STONE);
    hollow(mb, a + p, 0, -0.35, a + s - p, y1, 0, 'xXY');
    if (!q) {
      mb.box(a + p, 0, -0.35, a + s - p, low, 0, 'YZ');
    } else mb.box(a + p, 0, -0.35, a + s - p, 0, 0, 'Y');
    if (q) {
      const m = (a + p + a + s - p) / 2;
      for (const [u, v] of [
        [a + p, m],
        [m, a + s - p],
      ])
        sash(mb, u, 0, v, 2.3, -0.35, { t: 0.08, hex: c.accent });
      sash(mb, a + p, 2.3, a + s - p, y1, -0.35, { hex: c.frame, glass: 'display' });
    } else sash(mb, a + p, low, a + s - p, y1, -0.35, { hex: c.frame, glass: 'display', ny: 2 });
  }
  fasciaSign(
    mb,
    (x0 + x1) / 2,
    y1 + 0.12,
    0,
    Math.min((sb - 0.24) * 4.4, x1 - x0 - 0.6),
    sb - 0.24,
    { slot, group: 'office', hex: c.accent },
    r,
    lod,
  );
}
/** Blind wall with a steel door, vents, meters and cable boxes. skip, tail: metres kept free at the start and the end, tight: only an alley in front. */
function service(mb, x0, x1, h, c, r, lod, front = false, skip = 0, tail = 0, tight = false) {
  flat(mb, c, x0, 0, x1, h);
  x1 -= tail;
  const L = x1 - x0 - skip,
    v = r.next(),
    u = r.next(),
    g = r.chance(0.4),
    s = new Rng(r.uint());
  if (lod) return;
  let x = x0 + 0.4 + skip;
  const put = (w, fn) => {
    if (x + w > x1 - 0.25) return;
    fn(x + w / 2);
    x += w + s.f(0.5, front ? 0.6 : 2.6);
  };
  if (tight) {
    put(0.6, (X) => vent(mb, X, 2.6, 0, { kind: 'round', w: 0.4 }));
    put(0.7, (X) => vent(mb, X, 2.4, 0, { kind: 'grille', w: 0.6 }));
    if (g) put(0.6, (X) => cableBox(mb, X, 0.8, 0, {}));
    put(0.6, (X) => vent(mb, X, 0.4, 0, { kind: 'grille', w: 0.55 }));
    return;
  } // no room to open a door towards the neighbour
  put(1, (X) => {
    door(mb, X, 0, 0, 0.9, 2.05, { kind: 'metal', hex: s.pick([0x9fb4c4, 0xb9c4bc, 0xc9b8a6]) });
    lampWall(mb, X, 2.4, 0, 'tube');
  });
  if (L < 2.2) return;
  put(0.7, (X) => vent(mb, X, 2.5, 0, { kind: v < 0.5 ? 'grille' : 'hood', w: 0.6 }));
  put(1.7, (X) => meterBoxes(mb, X, 1.2, 0, 4 + Math.round(u * 1)));
  put(0.6, (X) => cableBox(mb, X, 0.8, 0, {}));
  if (L > 9 && g) put(3, (X) => rollerDoor(mb, X - 1.4, X + 1.4, 0, 0, 2.5, {}));
  put(0.6, (X) => vent(mb, X, 0.4, 0, { kind: 'grille', w: 0.55 }));
  put(0.6, (X) => vent(mb, X, 2.7, 0, { kind: 'round', w: 0.4 }));
}
/** All ground floor walls of the plan. Returns the units of the street front in lot coordinates: [{ kind, x0, x1, z }]. */
function groundFloor(mb, b, p, r, lod) {
  const c = p.c,
    info = [],
    G = p.grounds ?? p.boxes.filter((e) => e.g);
  let lob = true;
  for (const g of G) {
    for (const w of g.walls) {
      const rr = new Rng(r.uint()),
        kind = g.g[w.side] ?? 'serv',
        h = w.y1;
      if (kind === 'none') continue;
      if (kind === 'plain') {
        onWall(mb, w.x0, w.z0, w.x1, w.z1, (L) => flat(mb, c, 0, 0, L, h));
        continue;
      }
      onWall(mb, w.x0, w.z0, w.x1, w.z1, (L) => {
        const S = p.s,
          corner = S.sl || S.sr,
          up = p.body ?? p.q,
          over = up.z1 - g.z1,
          /* depth of the arcade, its columns stand in the outer metre */ deep =
            w.side === 'f' || w.side === 'b' ? dz(g) : wx(g),
          C = {
            ...c,
            deep,
            corner,
            front:
              w.side !== 'f'
                ? 0.55
                : over > 0.5
                  ? Math.max(0.15, over - 1)
                  : p.s.H > 0.3
                    ? 0.25
                    : cl(b.d / 2 - w.z1 - 0.3, 0.2, 3),
          };
        if (kind === 'serv' || L < 1.5) {
          const back = w.side === 'b',
            gap = w.side === 'l' ? S.gl : S.gr;
          return service(
            mb,
            0,
            L,
            h,
            C,
            rr,
            lod,
            false,
            back ? Math.max(0, w.x0 - p.back.x1) + (p.stairB ? 5.6 : 0) : 0.35,
            back ? Math.max(0, p.back.x0 - w.x1) + 1.9 : 0.35,
            !back && gap < 1.1,
          );
        }
        if (kind === 'hall') {
          litHall(mb, () => mb.facade(0, 0, L, 0, 0, h, M.CURTAIN_GRID, 3, h, 0xb5d8f2));
          return;
        }
        // recesses of two street fronts would meet inside the corner: the side front starts behind a solid pier
        const pier =
            corner && (w.side === 'l' || w.side === 'r') && L > 4 && G.some((e) => /mix|lobby/.test(e.g.f)) ? 1.3 : 0,
          U =
            kind === 'lobby' || kind === 'lift' || kind === 'bank'
              ? [{ kind, x0: 0, x1: L }]
              : units(L - pier, rr, {
                  ...p.want,
                  corner,
                  lobby: lob && (w.side === 'f' || !G.some((e) => /mix|lobby/.test(e.g.f))),
                });
        const hs = Math.min(h - 0.25, 4.3);
        if (pier) {
          const a = w.side === 'l' ? L - pier : 0;
          flat(mb, C, a, 0, a + pier, h);
          if (w.side === 'r')
            for (const e of U) {
              e.x0 += pier;
              e.x1 += pier;
            }
          if (!lod) mb.sign('s', signSlot('s', 'shop', new Rng(b.seed)), a + pier / 2, 1.75, 0.04, 0.8, 0.8);
        }
        for (const e of U) {
          const q = new Rng(rr.uint());
          if (e.kind === 'lobby') {
            lobby(mb, e.x0, e.x1, h, C, q, lod);
            lob = false;
          } else if (e.kind === 'lift') parkLift(mb, e.x0, e.x1, h, C, q, lod);
          else if (e.kind === 'ramp') garageRamp(mb, e.x0, e.x1, h, C, q, lod);
          else if (e.kind === 'bank') bankHall(mb, e.x0, e.x1, h, C, q, lod);
          else if (e.kind === 'serv') service(mb, e.x0, e.x1, h, C, q, lod, true);
          else {
            const own = q.chance(0.45),
              grp = q.pick(p.want?.groups ?? ['shop', 'shop', 'food', 'food', 'clinic', 'office']);
            shopFront(
              mb,
              e.x0,
              e.x1,
              0,
              0,
              hs,
              {
                group: grp,
                front: C.front,
                hex: own ? undefined : C.hex,
                kind: grp === 'office' || grp === 'clinic' ? 'glass' : undefined,
                goods: C.front < 1.4 ? (own ? 'flowers' : false) : undefined,
              },
              q,
              lod,
            );
            flat(mb, C, e.x0, hs, e.x1, h);
          }
          if (w.side === 'f') info.push({ kind: e.kind, x0: w.x0 + e.x0, x1: w.x0 + e.x1, z: w.z1 });
        }
      });
    }
    g.walls = [];
  }
  return info;
}

// ================================================================================================ lot, roofs, far levels
/** Garden court between wings: beds with trees on a grid of paths, one field with a basin or cafe tables. */
function court(mb, R, r, lod) {
  const w = R.x1 - R.x0 - 4,
    d = R.z1 - R.z0 - 2,
    s = new Rng(r.uint());
  if (w < 4 || d < 4) return;
  const nx = cl(Math.round(w / 12), 1, 4),
    nz = cl(Math.round(d / 9), 1, 3),
    pick = s.i(0, nx * nz - 1),
    kind = s.pick(['round', 'sakura', 'round', 'column']),
    cafe = s.chance(0.5);
  for (let i = 0; i < nx * nz; i++) {
    const u = new Rng(s.uint()),
      a = R.x0 + 2 + ((i % nx) * w) / nx,
      c = R.z0 + 1 + (Math.floor(i / nx) * d) / nz,
      q = [a + 1, c + 1, a + w / nx - 1, c + d / nz - 1];
    if (i !== pick || nx * nz === 1) {
      plantBed(mb, ...q, 0, { trees: 1 + u.i(0, 1), kind, h: [3.6, 6] }, u, lod);
      if (w / nx > 6) prop(mb, 'bench', (q[0] + q[2]) / 2, 0, q[3] + 0.5);
    } else if (cafe) cafeTables(mb, ...q, 0, {}, u, lod);
    else basin(mb, (q[0] + q[2]) / 2, (q[1] + q[3]) / 2, Math.min(8, q[2] - q[0]), Math.min(4, q[3] - q[1]), u, lod);
  }
}
/** Water basin with three coloured steles. */
function basin(mb, x, z, w, d, r, lod) {
  const hex = r.pick(ACC),
    o = r.pick([0, 0.9]);
  mb.use(0xd3d6d6, M.STONE);
  strip(mb, outlineOf(x - w / 2, z - d / 2, x + w / 2, z + d / 2), 0.35, 0, 0.42, { closed: true });
  mb.use(0x7cc4e8, M.WATER_STILL).box(x - w / 2, 0.3, z - d / 2, x + w / 2, 0.3, z + d / 2, 'Y');
  if (!lod) {
    mb.use(hex, M.PLAIN);
    for (let i = 0; i < 3; i++) mb.cyl(x + (i - 1) * 0.9, 0.3, z, 0.16, 2.4 + ((i * 2) % 3) * o + i * (0.9 - o), 9);
  }
}
/** Rows of parked cars with aisles in a rectangle, seen from its long side. */
function carPark(mb, R, r, lod) {
  const w = R.x1 - R.x0,
    d = R.z1 - R.z0,
    turn = d > w,
    W = (turn ? d : w) - 1.2,
    D = (turn ? w : d) - 0.6;
  if (D < 5.3 || W < 5) return;
  at(mb, (R.x0 + R.x1) / 2, 0, (R.z0 + R.z1) / 2, turn ? (R.x0 < 0 ? Math.PI / 2 : -Math.PI / 2) : 0, () => {
    let z = -D / 2,
      up = true;
    for (let i = 0; i < 8; i++) {
      if (up ? z + 5 > D / 2 : z + 11 > D / 2) break;
      const f = r.f(0.35, 0.85);
      if (up) {
        parkedCars(mb, -W / 2, W / 2, z, 0, { fill: f }, r, lod);
        z += 5;
      } else {
        parkedCars(mb, -W / 2, W / 2, z + 11, 0, { dir: -1, fill: f }, r, lod);
        z += 11.4;
      }
      up = !up;
    }
  });
}
/** Flag poles in front of a head office. */
function flags(mb, x, z, n, r, lod) {
  const s = new Rng(r.uint());
  if (lod) return;
  for (let i = 0; i < n; i++) {
    const X = x + i * 1.5,
      h = 8,
      c = s.pick(ACC);
    mb.use(0xdfe5ea, M.PLAIN).cyl(X, 0, z, 0.06, h, 6, { r1: 0.035 });
    mb.cbox(X, 0, z, 0.4, 0.12, 0.4);
    mb.use(i ? c : 0xf4f4f0, M.PLAIN);
    for (const k of [0, 1]) {
      const a = [X + 0.06, h - 1.15, z],
        e = [X + 1.3, h - 1.3, z + 0.18],
        f = [X + 1.3, h - 0.3, z + 0.18],
        g = [X + 0.06, h - 0.15, z];
      k ? mb.quad(e, a, g, f) : mb.quad(a, e, f, g);
    }
  }
}
/** Everything on the lot outside the walls: slab with steps, car park, plaza or forecourt, back yard. */
function outdoors(mb, b, p, info, r, lod) {
  const { s, q } = p,
    X = b.w / 2,
    Z = b.d / 2,
    side =
      s.gl > 5 ? { x0: -X, x1: q.x0 - 0.5, z0: -Z, z1: Z } : s.gr > 5 ? { x0: q.x1 + 0.5, x1: X, z0: -Z, z1: Z } : null,
    rear = s.bz > 9 ? { x0: -X, x1: X, z0: -Z, z1: q.z0 - 1.5 } : null,
    plaza = s.fz > 5,
    cars = !!rear || r.chance(0.7),
    pave = p.pave ?? r.pick(['paving', 'stone', 'plaza', 'brick']),
    yards = [];
  if (plaza) yards.push({ x0: -X, x1: X, z0: q.z1, z1: Z, kind: 'plaza' });
  if (rear) yards.push({ ...rear, kind: 'asphalt' });
  if (side) yards.push({ ...side, kind: cars ? 'asphalt' : 'paving' });
  const lob = info.find((e) => e.kind === 'lobby'),
    G = [],
    mid = lob ? (lob.x0 + lob.x1) / 2 : 0,
    gw = lob ? Math.min(lob.x1 - lob.x0, 4.5) / 2 : 1;
  const deep = Math.max(0.9, s.fz - 1.3);
  /* 1.3 m behind the stairs keep the terrace in one piece */ if (lob)
    G.push({ x0: mid - gw, x1: mid + gw, maxDepth: deep });
  else if (s.H > 0.3) {
    const e = info.find((e) => e.kind === 'bank') || info.find((e) => e.kind === 'shop') || { x0: q.x0, x1: q.x1 },
      m = (e.x0 + e.x1) / 2;
    G.push({ x0: m - 1.4, x1: m + 1.4, maxDepth: deep });
  }
  const far = info.filter((e) => e.kind === 'shop' && Math.abs((e.x0 + e.x1) / 2 - mid) > 6)[0];
  if (far) {
    const m = (far.x0 + far.x1) / 2;
    G.push({ x0: m - 1.2, x1: m + 1.2, maxDepth: deep });
  }
  if (side) {
    const m = (side.x0 + side.x1) / 2;
    G.push({ kind: cars ? 'ramp' : 'steps', x0: m - 1.9, x1: m + 1.9, maxDepth: 12 });
  }
  const lot = lotBase(b, mb, lod, {
    kind: pave,
    footprint:
      p.foot ??
      (p.grounds ?? p.boxes.filter((e) => e.g || e.y0 < 0.1)).map((e) => ({ x0: e.x0, x1: e.x1, z0: e.z0, z1: e.z1 })),
    yards,
    front: G,
  });
  if (rear) carPark(mb, { ...rear, x0: rear.x0 + (side && side.x0 < 0 ? 0 : 0.5), x1: rear.x1 - 0.5 }, r, lod);
  if (side && cars)
    carPark(
      mb,
      { ...side, z0: rear ? rear.z1 + 4 : side.z0 + 0.5, z1: Z - (s.H > 0.3 ? Math.max(4, s.H / 0.15) : 3) },
      r,
      lod,
    );
  if (side && !cars) {
    const w = side.x1 - side.x0;
    plantBed(
      mb,
      side.x0 + 0.8,
      -Z + 1.2,
      side.x0 + 0.8 + Math.min(2.4, w * 0.4),
      Z - 4,
      0,
      { trees: Math.min(6, Math.floor(b.d / 6)), h: [3.2, 5] },
      r,
      lod,
    );
    if (b.d > 16) bikeShed(mb, side.x1 - 2.2, side.x1 - 0.2 + 0.0, 0, 0, { depth: 1.8 }, r, lod);
  }
  const free = (a, e) => lot.stairs.every((g) => e < g.x0 - 0.2 || a > g.x1 + 0.2),
    z1 = q.z1;
  if (plaza) {
    // trees on both sides of the way to the door, benches, basin or art, flags
    const f = s.fz,
      zc = (z1 + Z) / 2,
      xa = side && side.x0 < 0 ? side.x1 + 0.6 : -X + 0.8,
      xe = side && side.x0 > 0 ? side.x0 - 0.6 : X - 0.8,
      kind = r.i(0, 3),
      tk = r.pick(['round', 'round', 'sakura', 'column']);
    for (const [a, e] of [
      [xa, mid - 3.2],
      [mid + 3.2, xe],
    ]) {
      const L = e - a,
        u = new Rng(r.uint());
      if (L < 3) continue;
      const n = Math.max(1, Math.round(L / 9));
      for (let i = 0; i < n; i++) {
        const c = a + (L / n) * i + 0.5,
          g = a + (L / n) * (i + 1) - 0.5,
          zb = Z - 1.3,
          za = Z - Math.min(f * 0.45, 4.2);
        if (!free(c, g) || g - c < 1.5) continue;
        plantBed(
          mb,
          c,
          za,
          g,
          zb,
          0,
          { trees: Math.max(1, Math.round((g - c) / 4)), kind: tk, h: [3.6, 5.1], hedge: u.chance(0.3) },
          u,
          lod,
        );
        if (f > 7) for (const k of [0.3, 0.7]) prop(mb, 'bench', lp(c, g, k), 0, za - 0.6, Math.PI);
      }
    }
    if (f > 9 && kind < 2) {
      const x = lp(mid, xa + xe < 2 * mid ? xa : xe, 0.5),
        w = Math.min(8, X * 0.4),
        d = Math.min(3, f * 0.25),
        zz = z1 + f * 0.32,
        S = new Rng(r.uint());
      if (free(x - w / 2, x + w / 2)) basin(mb, x, zz, w, d, S, lod);
    }
    const te = Math.min(z1 + 5, Z - Math.min(f * 0.45, 4.2) - 1.1);
    if (kind === 2 && te - z1 > 3.4 && mid - 3 - xa > 2 && free(xa, Math.min(xa + 7, mid - 3)))
      cafeTables(mb, xa, z1 + 1.6, Math.min(xa + 7, mid - 3), te, 0, {}, r, lod);
    const fx = f > 9 && kind < 2 && xa + xe >= 2 * mid ? mid - 8 : mid + 4;
    if (f > 7 && free(fx - 0.5, fx + 5) && fx > xa && fx + 5 < xe) flags(mb, fx, z1 + f * 0.42, 3, r, lod);
  } else
    for (const e of info) {
      const u = new Rng(r.uint()),
        w = e.x1 - e.x0;
      if (!free(e.x0, e.x1) || s.fz < 0.7) continue; // between wall and pavement
      if (e.kind === 'serv') {
        if (u.chance(0.7) && w > 2.6) prop(mb, 'vending_machine', e.x1 - 0.62, 0, z1 + 0.45);
      } else if (e.kind === 'lobby' && s.fz > 1.2 && w > 4) {
        for (const x of [e.x0 + 0.5, e.x1 - 0.5]) if (u.chance(0.6)) plantBox(mb, x, Z - 0.5, 0.9, u, lod);
      } else if (e.kind === 'bank' && s.fz > 1) {
        plantBox(mb, lp(e.x0, e.x1, 0.5), z1 + 0.42, w * 0.5, u, lod);
      } else if (e.kind === 'shop' && s.fz > 2.3) {
        if (u.chance(0.5)) standSign(mb, e.x1 - 0.6, 0, z1 + 1.65, { kind: u.chance(0.6) ? 'aboard' : 'box' }, u, lod);
        if (u.chance(0.35)) for (let i = 0; i < 3; i++) prop(mb, 'bicycle_parked', e.x0 + 0.8 + i * 0.6, 0, Z - 1, 0.2);
      }
    }
  if (!rear && s.bz > 1.9 && !p.stairB) {
    trashCorner(mb, q.x0 + 0.3, -Z + 0.2, Math.min(2.6, wx(q) * 0.4), 1.4, 0, {}, r, lod);
    if (wx(q) > 9.5) bikeShed(mb, q.x1 - 3.8, q.x1 - 0.4, -Z + 0.3, 0, { depth: Math.min(1.8, s.bz - 0.5) }, r, lod);
  }
}
const outlineOf = (x0, z0, x1, z1) => [
  [x0, z1],
  [x1, z1],
  [x1, z0],
  [x0, z0],
];
/** Pair of glass doors of width x0..x1 in front of a glass wall (wall frame). */
function sash2(mb, x0, x1, h, hex) {
  const m = (x0 + x1) / 2;
  mb.use(hex, M.PLAIN).box(x0, 0, 0, x1, h, 0.15, 'xXY');
  for (const [a, e] of [
    [x0, m],
    [m, x1],
  ])
    sash(mb, a, 0, e, h, 0.15, { t: 0.09, hex, nx: 2 });
}
const tank = (mb, x, z, y, w, lod, kind = 'panel') =>
  waterTank(mb, x, z, y, { kind, w, h: w * 0.85, legs: kind === 'wood' ? 1.4 : 0.5 }, lod);
/** Rectangular planter with shrubs. */
function plantBox(mb, x, z, l, r, lod) {
  const c = r.pick([0xe6dfd2, 0x8b99a8, 0xc98468, 0xd3d6d6]),
    g = r.pick([0x6fb45c, 0x5ba35a, 0x8cc66e]);
  if (lod) return;
  mb.use(c, M.CONCRETE).cbox(x, 0, z, l, 0.5, 0.55);
  mb.use(g, M.LEAVES);
  const n = Math.max(1, Math.round(l / 0.5));
  for (let i = 0; i < n; i++) mb.sphere(x + ((i + 0.5) / n - 0.5) * l, 0.48, z, 0.27, 6, 3, { half: true, sy: 1.25 });
}
/** The part of the back that is one flat wall from the ground up: { x0, x1, z0, H }. Everything that hangs on the back stays on it. */
function backWall(p) {
  const A = p.boxes.filter((e) => !e.g && !e.solidCore && Math.abs(e.z0 - p.q.z0) < 0.05),
    B = A.filter((e) => e.y0 <= p.gh + 0.1).sort((a, c) => wx(c) - wx(a))[0];
  if (!B) return { ...p.q, H: p.H };
  let { x0, x1, y1: H } = B;
  for (let i = 0; i < 6; i++) {
    const e = A.find((o) => Math.abs(o.y0 - H) < 0.05 && Math.min(o.x1, x1) - Math.max(o.x0, x0) > wx(B) * 0.7);
    if (!e) break;
    x0 = Math.max(x0, e.x0);
    x1 = Math.min(x1, e.x1);
    H = e.y1;
  }
  return { ...p.q, x0, x1, H };
}
/** Paint, stairwell windows or a board on a blind side wall: on the largest box whose side lies in the plane of the wall. Runs in the wall frame of side k of box e. */
function sideLife(mb, b, p, e, k, lod) {
  const X = k === 'l' ? 'x0' : 'x1',
    D = dz(e),
    F = p.boxes
      .filter(
        (o) =>
          !o.g &&
          !o.solidCore &&
          Math.abs(o[X] - e[X]) < 0.05 &&
          !(typeof o.mats === 'object' && o.mats[k] >= 40 && o.mats[k] !== M.WIN_SMALL),
      )
      .sort((a, c) => dz(c) * (c.y1 - c.y0) - dz(a) * (a.y1 - a.y0))[0];
  if (!F) return;
  const z0 = Math.max(F.z0, e.z0),
    z1 = Math.min(F.z1, e.z1),
    a = k === 'l' ? z0 - e.z0 : e.z1 - z1,
    y0 = Math.max(F.y0, p.gh) + 0.4;
  blindLife(
    mb,
    {
      seed: b.seed + (k === 'l' ? 11 : 23),
      x0: a + 0.6,
      x1: Math.min(D, a + z1 - z0) - 0.6,
      y0,
      y1: F.y1 - 0.7,
      fh: p.fh,
      fy: p.gh,
      hex: p.wall,
    },
    lod,
  );
}
/** Back wall: escape stair with a door on every landing when the yard is deep enough, air conditioners, ducts, drain pipes. */
function backLife(mb, b, p, r, lod) {
  const { s } = p,
    q = p.back,
    H = q.H,
    n = Math.max(1, Math.round((H - p.gh) / p.fh)),
    L = wx(q),
    u = r.next(),
    old = b.int < 0.6,
    hex = r.pick([0x8b99a8, 0xb9c4bc, 0xa87f6a, 0xdfe3e5]),
    sh = (H - p.fh) / n;
  onSide(mb, q, 'b', () => {
    let x = 0.5;
    if (p.stairB) {
      exteriorStair(
        mb,
        0.4,
        0,
        0,
        n,
        sh,
        { rail: u < 0.4 && n < 8 ? 'bars' : u < 0.7 ? 'panel' : 'mesh', hex, fine: 1 },
        lod,
      );
      for (let i = 1; i <= n; i++) door(mb, 0.96, i * sh, 0, 0.8, 2, { kind: 'metal', hex: 0x9fb4c4 }, lod);
      x = 5.6;
    }
    if (L - x > 1.6) {
      ductRiser(mb, L - 0.7, 0, 2.4, H - 0.75, { w: 0.55 }, lod);
      x += 0.6;
      if (L - x > 2.8) acColumn(mb, x + 0.4, 0, p.gh + 0.6, n, p.fh, { skip: old ? 0.15 : 0.55 }, r, lod);
      if (L - x > 5.6) acColumn(mb, x + 2.8, 0, p.gh + 0.6, n, p.fh, { skip: old ? 0.25 : 0.7 }, r, lod);
      pipeRun(mb, L - 1.4, 0, H - 0.25, 0, { n: 2 }, lod);
    }
  });
  const e = p.body ?? p.q,
    g = (p.grounds ?? p.boxes.filter((o) => o.g))[0],
    open = g && e.z1 - g.z1 > 0.4; // a pipe never stands free under an overhang
  for (const k of 'lr')
    if ((k === 'l' ? s.gl : s.gr) < 2 && !(k === 'l' ? s.sl : s.sr) && !p.freeSide?.includes(k))
      onSide(mb, e, k, (D) => {
        pipeRun(mb, k === 'l' ? D - 0.3 : 0.3, open ? p.gh + 0.05 : 0.1, H - 0.3, 0, { shoe: !open }, lod);
        sideLife(mb, b, p, e, k, lod);
      });
}
/** Equipment on the roofs: `deck` of a box: 'plant' machines (default for the highest), 'green' roof terrace, 'none'. */
function roofs(mb, b, p, r, lod) {
  for (const e of p.boxes) {
    const u = new Rng(r.uint());
    if (e.g || !e.roofs.length || !e.deck || e.deck === 'none') continue;
    const on = p.boxes
        .filter((o) => o !== e && Math.abs(o.y0 - e.y1) < 0.05)
        .map((o) => ({ x0: o.x0 - 0.4, z0: o.z0 - 0.4, x1: o.x1 + 0.4, z1: o.z1 + 0.4 })),
      A = wx(e) * dz(e);
    if (e.deck === 'plant')
      roofClutter(
        mb,
        e.x0,
        e.z0,
        e.x1,
        e.z1,
        e.y1,
        u,
        {
          big: A > 330,
          home: false,
          house: !on.length,
          avoid: [...on, ...(e.avoid ?? [])],
          density: Math.min(A > 330 && u.chance(0.8) ? 0.38 : lp(0.8, 0.5, b.int) * u.f(0.7, 1.3), p.cradle ? 9 : 0.39),
          /* above 0.4 a window cradle hangs over the front: only where the wall is flat */ hex: e.hex,
          solar: u.chance(0.18),
          garden: b.int > 0.6 && A > 200 && u.chance(0.25),
          helipad: e.y1 > 45 && A > 500 && u.chance(0.5),
          max: A < 90 ? 4 : 7,
        },
        lod,
      );
    else if (lod < 2) for (const f of e.roofs) terrace(mb, f, e.y1, u, lod);
  }
}
/** Planted roof terrace on a rectangle: beds along the long side, small trees, tables. */
function terrace(mb, f, y, r, lod) {
  const w = f.x1 - f.x0,
    d = f.z1 - f.z0,
    u = new Rng(r.uint());
  if (Math.min(w, d) < 1.3) return;
  const X = w > d,
    L = Math.max(w, d),
    S = Math.min(w, d),
    n = cl(Math.round(L / 6), 1, 5),
    t = Math.min(1.1, S * 0.45);
  for (let i = 0; i < n; i++) {
    const a = lp(0.5, L - 0.5, i / n) + 0.2,
      e = lp(0.5, L - 0.5, (i + 1) / n) - 0.4,
      tr = u.chance(0.7) ? 1 : 0;
    if (e - a < 1) continue;
    const q = X
      ? [f.x0 + a, f.z1 - 0.4 - t, f.x0 + e, f.z1 - 0.4]
      : [f.x0 + (S - t) / 2, f.z0 + a, f.x0 + (S + t) / 2, f.z0 + e];
    plantBed(mb, ...q, y, { trees: tr, h: [1.8, 3], kerb: true }, u, lod);
  }
  if (X && d > 4.2)
    cafeTables(mb, f.x0 + 0.8, f.z0 + 0.5, f.x0 + Math.min(w - 0.8, 6.5), f.z1 - t - 0.8, y, {}, u, lod);
}
/** Machine room on top of box q. */
function penthouse(r, q, y, hex, o = {}) {
  const W = wx(q),
    D = dz(q),
    kw = r.f(0.38, 0.62),
    kd = r.f(0.42, 0.62),
    t = r.next(),
    v = r.next(),
    w = cl(W * kw, Math.min(W * 0.62, 2.6), 24),
    d = cl(D * kd, Math.min(D * 0.5, 3), 14),
    h = o.h ?? r.pick([2.8, 3.4, 4.2]),
    x0 = lp(q.x0 + 0.8, q.x1 - 0.8 - w, t),
    z0 = lp(q.z0 + 0.6, q.z1 - d - Math.min(2.5, D * 0.2), v * 0.6);
  return {
    x0,
    x1: x0 + w,
    z0,
    z1: z0 + d,
    y0: y,
    y1: y + h,
    hex,
    mats: o.mats ?? r.pick([M.PLASTER, M.LOUVER, M.METAL_PANEL, M.PLASTER]),
    bay: 1.5,
    floorH: 3,
    edge: { kind: 'plain', h: 0.35 },
    deck: 'plant',
  };
}
/** lod 2: the boxes of the plan with the same patterns and colours, ground down to -drop, no edges. */
function coarse(mb, b, p) {
  const G = p.grounds ?? p.boxes.filter((e) => e.g),
    mat = {
      mix: M.SHOPFRONT,
      lobby: M.CURTAIN_GRID,
      bank: M.STORE_GLASS,
      hall: M.CURTAIN_GRID,
      lift: M.CORRUGATED,
      serv: M.PLASTER,
      plain: M.PLASTER,
      none: p.noneMat ?? M.PLASTER,
    };
  for (const g of p.base ?? p.boxes.filter((e) => e.y0 < 0.1)) {
    mb.use(mixHex(p.wall, 0x9fa8b2, 0.4), M.CONCRETE).box(g.x0, -b.drop, g.z0, g.x1, 0, g.z1, 'xXzZ');
  }
  for (const g of G) g.mats = Object.fromEntries(Object.entries(g.g).map(([k, v]) => [k, mat[v]]));
  drawMass(mb, p.boxes, { roof: p.roof, edge: false }, 2);
}
/** Archetype from a plan and a detail function detail(mb, b, p, r, lod). */
const arch = (meta, plan, detail) => ({
  ...meta,
  build(b, mb, lod, rng) {
    const p = plan(b, rng),
      r = new Rng(rng.uint());
    p.back = p.back ?? backWall(p);
    p.stairB &&= wx(p.back) > 5.6 && p.n < 13;
    massing(p.boxes);
    for (const e of p.boxes) if (e.roofless) e.roofs = [];
    if (lod > 1) {
      const k = Array.from({ length: 6 }, () => r.uint());
      p.solid?.(mb, lod, new Rng(k[1]));
      coarse(mb, b, p);
      return roofs(mb, b, p, new Rng(k[5]), lod);
    }
    const info = groundFloor(mb, b, p, new Rng(r.uint()), lod);
    p.info = info;
    p.solid?.(mb, lod, new Rng(r.uint()));
    drawMass(mb, p.boxes, { roof: p.roof }, lod);
    outdoors(mb, b, p, info, new Rng(r.uint()), lod);
    detail(mb, b, p, new Rng(r.uint()), lod);
    backLife(mb, b, p, new Rng(r.uint()), lod);
    roofs(mb, b, p, new Rng(r.uint()), lod);
  },
  far(b, rng) {
    const p = plan(b, rng),
      B =
        p.far ??
        p.boxes
          .filter((e) => !e.g)
          .map((e) => ({ ...e, y0: e.y0 < p.gh + 0.1 ? 0 : e.y0 }))
          .sort((a, c) => wx(c) * dz(c) * (c.y1 - c.y0) - wx(a) * dz(a) * (a.y1 - a.y0))
          .slice(0, 3);
    return {
      color: p.wall,
      roof: p.roof,
      fac: p.fac,
      boxes: B.map((e) => [(e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2, wx(e), dz(e), e.y0, e.y1]),
    };
  },
});
/** Start of every plan: colour and roof first, then site and heights. */
function start(b, r, pal, o = {}) {
  const wall = worn(vary(r, r.pick(pal)), b),
    roof = vary(r, r.pick(ROOF), 0.04),
    s = site(b, r, o),
    gh = o.gh ? r.pick(o.gh) : r.pick([4, 4.3, 4.7]),
    fh = b.floorH,
    n = b.floors,
    stone = r.pick(STONE),
    acc = r.pick(ACC),
    frame = r.pick([0xc3ccd4, 0x6f7f92, 0xf4f4f0, 0x8b99a8]);
  return {
    wall,
    roof,
    s,
    q: s.q,
    gh,
    fh,
    n,
    H: gh + (n - 1) * fh,
    stairB: s.bz > 2.45 && s.bz < 9 && wx(s.q) > 5.6,
    c: { hex: wall, mat: M.TILE_SMALL, stone, accent: acc, frame },
    want: { lift: s.H < 0.3 && r.chance(0.3), service: r.chance(0.6) },
  };
}
/** Ground box plus body box on the same footprint. */
const gbox = (p, q, g) => ({
  ...q,
  y0: 0,
  y1: p.gh,
  g,
  hex: p.c.hex,
  bay: 3.6,
  floorH: p.gh,
  edge: { kind: 'plain', h: 0.5 },
});
/** Plan of a block with rounded street corners: { poly, arcs, centres, street } with street = path along the street sides, outside on the right; cs = ['l'] | ['r'] | both. */
function shell(q, R, cs, seg) {
  const l = cs.includes('l'),
    rr = cs.includes('r'),
    arc = (cx, cz, a0) =>
      Array.from({ length: seg + 1 }, (_, i) => {
        const a = a0 + ((i / seg) * Math.PI) / 2;
        return [cx - Math.cos(a) * R, cz + Math.sin(a) * R];
      }),
    arcs = [],
    street = [],
    centres = [],
    runs = [];
  if (l) {
    const a = arc(q.x0 + R, q.z1 - R, 0);
    arcs.push(a);
    centres.push([q.x0 + R, q.z1 - R]);
    street.push([q.x0, q.z0], ...a);
    runs.push(['l', q.x0, q.z0, q.x0, q.z1 - R]);
  } else {
    street.push([q.x0, q.z1]);
    runs.push(['l', q.x0, q.z0, q.x0, q.z1]);
  }
  runs.push(['f', q.x0 + (l ? R : 0), q.z1, q.x1 - (rr ? R : 0), q.z1]);
  if (rr) {
    const a = arc(q.x1 - R, q.z1 - R, Math.PI / 2);
    arcs.push(a);
    centres.push([q.x1 - R, q.z1 - R]);
    street.push(...a, [q.x1, q.z0]);
    runs.push(['r', q.x1, q.z1 - R, q.x1, q.z0]);
  } else {
    street.push([q.x1, q.z1]);
    runs.push(['r', q.x1, q.z1, q.x1, q.z0]);
  }
  runs.push(['b', q.x1, q.z0, q.x0, q.z0]);
  return {
    arcs,
    centres,
    street,
    runs,
    poly: [...street, ...(rr ? [] : [[q.x1, q.z0]]), ...(l ? [] : [[q.x0, q.z0]])],
  };
}
/** Walls of a shell() from y0 to y1. arc = material of the curve. */
function shellWalls(mb, S, y0, y1, { mats, arc, arcHex, bay, fh, hex }) {
  for (const [side, ...w] of S.runs) {
    const m = typeof mats === 'number' ? mats : mats[side];
    if (m >= 40) mb.facade(...w, y0, y1, m, bay, fh, hex);
    else {
      mb.use(hex, m);
      onWall(mb, ...w, (L) => mb.box(0, y0, 0, L, y1, 0, 'Z'));
    }
  }
  for (const a of S.arcs) curveWall(mb, a, y0, y1, arc, bay, fh, arcHex);
}
/** Free pillar under an upper floor. */
function column2(mb, x, z, h, w, hex, lod, round = false, rad = w / 2) {
  if (lod > 1) return;
  if (round && !lod) mb.use(hex, M.METAL_PANEL).cyl(x, 0, z, rad, h, 12, { cap: false });
  else mb.use(hex, M.STONE).cbox(x, 0, z, w, h, w, 'xXzZ');
}
/** Frame round a whole front (wall frame): two uprights and a beam. */
function portal(mb, L, y0, y1, w, d, hex, lod) {
  if (lod > 1) return;
  mb.use(hex, M.METAL_PANEL);
  mb.box(0.04, y0, 0, w, y1, d, 'xXyYZ');
  mb.box(L - w, y0, 0, L - 0.04, y1, d, 'xXyYZ');
  mb.box(w, y1 - w * 1.1, 0, L - w, y1, d, 'yYZ');
}
/** Stepped, round or pointed top over the middle of a front, standing on the parapet line. */
function gableCrown(mb, m, y, z, w, v, hex, lod) {
  if (lod > 1) return;
  mb.use(hex, M.STONE);
  const h = w * 0.45,
    zb = z - 0.6;
  if (v < 0.35) {
    for (const [k, t] of [
      [1, 1.7],
      [0.66, 2.7],
      [0.33, 3.5],
    ])
      mb.box(
        m - (w * k) / 2,
        k === 1 ? y : k === 0.66 ? y + 1.7 : y + 2.7,
        zb,
        m + (w * k) / 2,
        y + t,
        z + 0.1,
        'xXzZY',
      );
    return;
  }
  const P =
      v < 0.7
        ? Array.from({ length: 13 }, (_, i) => [
            m + (Math.cos((Math.PI * i) / 12) * w) / 2,
            y + 1 + Math.sin((Math.PI * i) / 12) * h,
          ])
        : [
            [m + w / 2, y + 1],
            [m, y + 1 + h],
            [m - w / 2, y + 1],
          ],
    O = [[m - w / 2, y], [m + w / 2, y], ...P];
  for (const [zz, up] of [
    [z + 0.1, true],
    [zb, false],
  ]) {
    const c = [m, y + 0.4, zz];
    O.forEach((a, i) => {
      const e = O[(i + 1) % O.length];
      if (i === O.length - 1 && false) return;
      up ? mb.tri(c, [...a, zz], [...e, zz]) : mb.tri(c, [...e, zz], [...a, zz]);
    });
  }
  O.forEach((a, i) => {
    if (!i) return;
    const e = O[(i + 1) % O.length];
    mb.quad([...a, z + 0.1], [...a, zb], [...e, zb], [...e, z + 0.1]);
  });
  if (!lod) {
    mb.use(0x9cc7ea, M.GLASS);
    disc(mb, m, y + 1 + h * 0.3, z + 0.13, h * 0.3, 16);
  }
}
/** Deep concrete grid in front of recessed windows: uprights on the bay lines, slabs on every storey. */
function grid(mb, L, y0, nf, fh, nb, { d = 0.6, t = 0.35, h = 0.35, hex, mat = M.CONCRETE }, lod) {
  if (lod > 1) return;
  const y1 = y0 + nf * fh;
  mb.use(hex, mat);
  for (let i = 0; i <= nb; i++) {
    const x = cl((L * i) / nb, t / 2, L - t / 2);
    mb.box(x - t / 2, y0, 0, x + t / 2, y1, d, 'xXyYZ');
  }
  for (let j = 0; j <= nf; j++) {
    const y = cl(y0 + j * fh, y0 + h / 2 + 0.02, y1 - h / 2 - 0.02);
    mb.box(t, y - h / 2, 0, L - t, y + h / 2, d - 0.08, 'yYZ');
  }
}

// ================================================================================================ archetypes
export const archetypes = [
  arch(
    {
      id: 'cbo_ribbon60',
      zh: '六十年代横窗写字楼',
      w: [13, 130],
      d: [13, 110],
      floors: [5, 12],
      floorH: 3.6,
      int: [0, 0.85],
      zones: { CBD: 0.7, COMMERCIAL: 0.6, MIXED: 0.7, CIVIC: 0.5 },
    },
    (b, r) => {
      const p = start(b, r, [...LIGHT, 0xc9dad2, 0xebc49a, 0xd9e2d0], {
          maxW: b.w > 85 ? 84 : 50,
          maxD: 24,
          front: [0.5, 1.6],
          back: [1, 3.1],
        }),
        { q, s, gh, H } = p,
        W = wx(q),
        side = W > 12.5 && r.chance(0.75) ? (r.chance(0.5) ? 'l' : 'r') : '',
        cw = side ? cl(W * r.f(0.16, 0.24), 3.2, 6.5) : 0,
        bar = r.pick([M.WIN_RIBBON, M.WIN_RIBBON, M.WIN_BAND_BRICK]),
        core = r.pick([...BRICK, ...LIGHT, 0xc7cfd4]),
        blind = r.pick([M.PLASTER, M.WIN_SMALL, M.TILE_SMALL]);
      p.style = r.i(0, 3);
      p.side = side;
      p.hex2 = mixHex(p.wall, r.pick([0xffffff, p.c.accent, 0x8b99a8, core]), 0.35);
      p.fac = FAR.RIBBON;
      p.bay = r.pick([2.8, 3.2, 3.6]);
      p.sign = r.chance(0.6);
      p.freeSide = side;
      const body = { ...q },
        pil = W > 18 && dz(q) > 13 && s.H < 0.3 && r.chance(0.35) ? r.f(2, 3) : 0;
      if (side === 'l') body.x0 += cw;
      if (side === 'r') body.x1 -= cw;
      const mats = wsides(s, bar, bar, blind, r.pick([M.WIN_PUNCHED, M.WIN_DOUBLE, bar])),
        g = { ...body, z1: body.z1 - pil };
      p.body = body;
      p.pil = pil;
      p.want.bank = r.chance(0.2);
      p.boxes = [
        gbox(p, g, gsides(s)),
        {
          ...body,
          y0: gh,
          y1: H,
          mats,
          hex: p.wall,
          bay: p.bay,
          floorH: p.fh,
          edge: { kind: r.pick(['coping', 'rail', 'plain']), h: r.f(0.7, 1.2) },
          deck: 'plant',
        },
      ];
      if (side) {
        const dp = Math.min(dz(q), Math.max(8, dz(q) * 0.6)),
          z1 = q.z1 + (r.chance(0.5) ? 0.35 : -0.6);
        p.core = {
          x0: side === 'l' ? q.x0 : body.x1,
          x1: side === 'l' ? body.x0 : q.x1,
          z0: q.z1 - dp,
          z1,
          y0: 0,
          y1: H + r.pick([0.6, 3.2, 4.6]),
          mats: r.pick([M.TILE_SMALL, M.BRICK, M.PLASTER]),
          hex: vary(r, core),
          edge: { kind: 'plain', h: 0.5 },
          deck: 'none',
        };
        p.boxes.push(p.core);
      } else p.boxes.push(penthouse(r, body, H, p.wall));
      return p;
    },
    (mb, b, p, r, lod) => {
      const { s, gh, H, fh, n, body, side } = p,
        R = rich(s).replace(side || '-', ''),
        ys = levels(gh, n, fh),
        k = p.style;
      soffit(mb, p.boxes[1], p.boxes[0], 0xe3e6e6, lod);
      if (p.pil) {
        const m = Math.max(2, Math.round(wx(body) / 6));
        for (let i = 0; i <= m; i++)
          column2(
            mb,
            cl(lp(body.x0, body.x1, i / m), body.x0 + 0.4, body.x1 - 0.4),
            body.z1 - 0.45,
            gh,
            0.55,
            p.c.stone,
            lod,
          );
      }
      if (k === 0)
        ledges(
          mb,
          body,
          R,
          ys.map((y) => y - 0.08),
          0.16,
          0.35,
          0xf0eee8,
          M.CONCRETE,
          lod,
        );
      if (k === 1)
        ledges(
          mb,
          body,
          R,
          ys.slice(0, -1).map((y) => y + 0.12),
          fh * 0.27 - 0.12,
          0.12,
          p.hex2,
          M.METAL_PANEL,
          lod,
        );
      if (k === 2) {
        ledges(
          mb,
          body,
          R,
          ys.slice(0, -1).map((y) => y + fh * 0.84),
          0.07,
          0.6,
          0xe9ecee,
          M.PLAIN,
          lod,
        );
        if (!lod)
          ledges(
            mb,
            body,
            R,
            ys.slice(0, -1).map((y) => y + fh * 0.92),
            0.05,
            0.45,
            0xe9ecee,
            M.PLAIN,
            lod,
          );
      }
      for (const f of R)
        onSide(mb, body, f, (L) => {
          const nb = bays(L, p.bay);
          if (k === 3) {
            piers(
              mb,
              L,
              gh + 0.05,
              H - 0.02,
              nb,
              { every: 1, w: 0.14, d: 0.28, hex: p.hex2, faces: lod ? 'xXZ' : 'xXZyY' },
              lod,
            );
          }
          if (f === 'f') rescue(mb, L, nb, gh, n - 1, fh, lod);
        });
      if (p.core)
        onSide(mb, p.core, 'f', (L) => {
          const v = r.i(0, 2);
          if (v < 2) glassStrip(mb, L / 2 - 0.6, L / 2 + 0.6, 2.8, p.core.y1 - 1.6, fh, 0x9cc7ea, 0x8b99a8, lod);
          if (v === 2)
            for (const y of levels(gh, n - 1, fh, 1.3))
              if (!lod) windowGeo(mb, L / 2, y, 0, 1, 1.1, { kind: 'fixed' }, lod);
          if (L > 3.6) door(mb, L * 0.18 + 0.2, 0, 0, 0.9, 2.05, { kind: 'metal', lamp: true }, lod);
          banner(
            mb,
            L * 0.5,
            H - 0.5,
            0.16,
            Math.min(1.5, L * 0.3),
            { group: 'office', vertical: true },
            r,
            v === 2 ? lod : 2,
          );
        });
      if (p.sign)
        roofName(mb, p.boxes[1], lp(body.x0, body.x1, 0.5), cl(wx(body) * 0.55, 4, 14), { group: 'office' }, r, lod);
      else
        blade(
          mb,
          b,
          body.x1 - 0.3,
          gh + 0.4,
          Math.min(H - 0.2, gh + 11),
          body.z1,
          [0.35, 0.14, 0.6, 0.28][k],
          'office',
          r,
          lod,
        );
    },
  ),

  arch(
    {
      id: 'cbo_tile',
      zh: '瓷砖贴面方窗楼',
      w: [11, 62],
      d: [13, 52],
      floors: [5, 13],
      floorH: 3.6,
      int: [0, 1],
      zones: { CBD: 0.8, COMMERCIAL: 0.8, MIXED: 0.9, CIVIC: 0.35 },
    },
    (b, r) => {
      const p = start(b, r, TILE, { maxW: 42, maxD: 28, front: [0.5, 1.5], back: [1, 3.1] }),
        { q, s, gh, H, n, fh } = p,
        W = wx(q);
      p.fac = FAR.PUNCHED;
      p.v = r.i(0, 2);
      p.cradle = true;
      p.bay = r.pick([2.5, 2.8, 3.2]);
      p.hex2 = mixHex(p.wall, r.pick([0xffffff, 0xffffff, 0x8f7a68]), r.f(0.35, 0.6));
      p.style = r.i(0, 3);
      p.want.bank = r.chance(0.3);
      p.c.hex = r.chance(0.5) ? p.c.stone : p.wall;
      p.c.mat = r.pick([M.STONE, M.TILE_SMALL]);
      const win = r.pick([M.WIN_PUNCHED, M.WIN_PUNCHED, M.WIN_HOTEL]),
        mats = wsides(
          s,
          win,
          win,
          r.pick([M.TILE_SMALL, M.WIN_SMALL, M.TILE_SMALL]),
          r.pick([M.WIN_PUNCHED, M.WIN_DOUBLE]),
        ),
        set = r.pick([0, 1, 1, 2]),
        sb = r.f(1.6, 3),
        body = { hex: p.wall, mats, bay: p.bay, floorH: fh, deck: 'plant' },
        ed = { kind: r.pick(['coping', 'cornice', 'coping']), h: 1 };
      p.boxes = [gbox(p, q, gsides(s))];
      const Ht = H - set * fh,
        t = r.f(0.35, 0.65),
        flip = r.chance(0.5);
      if (p.v === 0 && W > 15) {
        const m = q.x0 + W * t,
          A = { ...q, x1: m },
          B = { ...q, x0: m },
          [hi, lo] = flip ? [A, B] : [B, A];
        lo.z1 -= r.f(1.2, 2.6);
        p.boxes.push(
          { ...body, ...hi, y0: gh, y1: H, edge: ed },
          { ...body, ...lo, hex: p.hex2, y0: gh, y1: H - r.i(1, Math.min(3, n - 3)) * fh, edge: ed },
        );
        p.main = p.boxes[1];
      } else {
        p.main = {
          ...body,
          ...q,
          y0: gh,
          y1: Ht,
          edge: set ? { kind: 'rail', rail: 'bars' } : ed,
          deck: set ? 'green' : 'plant',
        };
        p.boxes.push(p.main);
        if (set) {
          const u = {
            ...body,
            ...inset(q, sb, W > 14 ? 1.2 : 0.001, 0.001, W > 14 ? 1.2 : 0.001),
            y0: Ht,
            y1: H,
            mats: r.chance(0.5) ? { ...mats, f: M.CURTAIN_GRID } : mats,
            edge: ed,
          };
          if (W <= 14) {
            u.x0 = q.x0;
            u.x1 = q.x1;
          }
          u.z0 = q.z0;
          p.boxes.push(u);
        }
      }
      p.boxes.push(penthouse(r, p.boxes[p.boxes.length - (p.v === 0 && W > 15 ? 2 : 1)], H, p.hex2));
      return p;
    },
    (mb, b, p, r, lod) => {
      const { s, gh, fh, n, main: e, style: k } = p,
        H = e.y1,
        R = p.v === 0 ? 'f' : rich(s),
        top = Math.round((H - gh) / fh),
        nbf = (L) => bays(L, p.bay),
        C = p.hex2;
      ledges(mb, p.q, R, [gh - 0.3], 0.34, 0.22, C, M.STONE, lod);
      const crown = r.next(),
        W = wx(e);
      for (const f of R)
        onSide(mb, e, f, (L) => {
          const nb = nbf(L);
          if (k === 0)
            piers(
              mb,
              L,
              gh + 0.05,
              H + 0.02,
              nb,
              { every: nb > 5 ? 2 : 1, w: 0.55, d: 0.2, hex: C, mat: M.TILE_SMALL, faces: lod ? 'xXZ' : 'xXZyY' },
              lod,
            );
          if (k === 2 && !lod) {
            mb.use(C, M.STONE);
            for (let i = 0; i < nb; i++)
              for (let j = 0; j < top; j++) {
                const x = ((i + 0.5) * L) / nb,
                  w = Math.min((L / nb) * 0.5, 2.4) / 2 + 0.12;
                mb.box(x - w, gh + (j + 0.24) * fh, 0, x + w, gh + (j + 0.285) * fh, 0.14, 'YZ');
              }
          }
          if (f === 'f') rescue(mb, L, nb, gh, top, fh, lod);
        });
      if (k === 1) ledges(mb, e, R, levels(gh + fh, top - 1, fh, -0.1), 0.2, 0.1, C, M.TILE_SMALL, lod);
      if (k === 3)
        ledges(
          mb,
          e,
          R,
          [gh + fh * Math.max(1, Math.round(top * 0.3)), gh + fh * Math.max(2, top - 1)].map((y) => y - 0.2),
          0.36,
          0.25,
          C,
          M.STONE,
          lod,
        );
      if (p.v === 1) {
        const w = cl(W * 0.32, 2.4, 6),
          m = lp(e.x0, e.x1, W > 16 && crown < 0.4 ? 0.28 : 0.5),
          pts = Array.from({ length: 9 }, (_, i) => {
            const a = Math.PI * (1 - i / 8);
            return [m + (Math.cos(a) * w) / 2, e.z1 + Math.sin(a) * 0.5];
          }),
          y0 = gh + 0.12,
          y1 = H + 0.6;
        if (lod < 1) {
          curveWall(mb, pts, y0, y1, M.CURTAIN_GRID, 1.2, fh, 0x9cc7ea);
          const lid = pts.map((q) => q);
          mb.use(C, M.STONE).poly(lid, y1);
          mb.poly(lid, y0, false);
          mb.use(C, M.STONE);
          sweep(
            mb,
            pts,
            [
              [0, 0.3],
              [0.12, 0.3],
              [0.12, 0],
              [0, 0],
            ],
            { y: y1 - 0.3 },
          );
        } else {
          /* the sides of the bay never in line with the side of an upright strip */ const nb = nbf(W),
            off = (x) => {
              if (k === 0)
                for (let i = 0; i <= nb; i += nb > 5 ? 2 : 1) {
                  const c = e.x0 + cl((W * i) / nb, 0.295, W - 0.295);
                  for (const d of [-0.275, 0.275]) if (Math.abs(x - c - d) < 0.05) return c + d + 0.07;
                }
              return x;
            },
            xa = off(pts[0][0]),
            xe = off(pts[8][0]);
          mb.use(C, M.STONE).box(xa, y0, e.z1, xe, y1, e.z1 + 0.4, 'xXyY');
          mb.facade(xa, e.z1 + 0.4, xe, e.z1 + 0.4, y0, y1, M.CURTAIN_GRID, 1.2, fh, 0x9cc7ea);
        }
        gableCrown(mb, m, H, e.z1, cl(w * 1.5, 3, W * 0.8), crown, C, lod);
      }
      blade(
        mb,
        b,
        e.x0 + 0.35,
        gh + 0.5,
        Math.min(H - 1, gh + 9),
        e.z1,
        [0.2, 0.2, 0.15, 0.25][k],
        r.pick(['office', 'clinic', 'food']),
        r,
        lod,
      );
      if (crown > 0.6 && p.v !== 1)
        fasciaSign(
          mb,
          (e.x0 + e.x1) / 2,
          H - 0.05,
          e.z1,
          cl(W * 0.3, 2.4, 5),
          0.8,
          { group: 'office', d: 0.4 },
          r,
          lod,
        );
    },
  ),

  arch(
    {
      id: 'cbo_glass',
      zh: '现代玻璃盒子',
      w: [14, 100],
      d: [14, 100],
      floors: [8, 18],
      floorH: 3.9,
      int: [0.35, 1],
      zones: { CBD: 1, COMMERCIAL: 0.6, MIXED: 0.3, CIVIC: 0.3 },
    },
    (b, r) => {
      const p = start(b, r, GLASS, {
          maxW: b.w > 80 ? 74 : 58,
          maxD: 36,
          front: [0.9, 2.6],
          back: [1, 2.8],
          gap: [0.4, 0.9],
          gh: [4.6, 5.2, 6],
        }),
        { q, s, gh, H, n, fh } = p,
        W = wx(q);
      p.wall = mixHex(p.wall, 0xffffff, 0.08);
      p.fac = FAR.CURTAIN;
      p.metal = r.pick(METAL);
      p.v = r.i(0, 3);
      p.bay = r.pick([1.8, 2.4, 3]);
      p.want.lift = false;
      p.want.grand = true;
      p.want.ramp = W > 24 && s.H < 0.3;
      p.stairB = false;
      p.c = { ...p.c, hex: r.chance(0.5) ? p.c.stone : p.metal, mat: M.METAL_PANEL };
      const mat = r.pick([M.CURTAIN_GRID, M.CURTAIN_BLUE, M.CURTAIN_GRID, M.CURTAIN_FINS, M.CURTAIN_DIAG]),
        mats = wsides(s, mat, mat, r.pick([M.METAL_PANEL, M.WIN_RIBBON]), r.pick([mat, M.WIN_RIBBON])),
        body = {
          hex: p.wall,
          mats,
          bay: p.bay,
          floorH: fh,
          edge: { kind: 'louver', h: r.f(1.8, 2.8), hex: p.metal },
          deck: 'plant',
        },
        k = r.i(2, Math.max(2, n - 5)),
        nt = r.f(1.6, 3),
        gi = Math.min(gh > 5 ? r.f(0.8, 2.4) : 0.01, dz(q) * 0.12);
      p.boxes = [gbox(p, { ...q, z1: q.z1 - gi }, gsides(s, r.chance(0.6) ? 'lobby' : 'mix', 'hall'))];
      p.gi = gi;
      p.mat = mat;
      if (p.v === 0 && n > 8) {
        const y1 = gh + k * fh,
          y2 = y1 + fh,
          a = { ...body, ...q, y0: gh, y1, deck: 'green', edge: { kind: 'plain', h: 0.3, hex: p.metal } },
          m = {
            ...body,
            ...inset(q, nt, s.sr || s.gr > 2 ? nt : 0.6, 0.01, s.sl || s.gl > 2 ? nt : 0.6),
            y0: y1,
            y1: y2,
            mats: M.CURTAIN_BLUE,
            deck: 'none',
            edge: false,
          };
        p.boxes.push(a, m, { ...body, ...q, y0: y2, y1: H });
        p.parts = [a, p.boxes[3]];
      } else if (p.v === 1 && W > 18) {
        const w = cl(W * r.f(0.2, 0.3), 4, 9),
          L = r.chance(0.5),
          y1 = H - r.i(1, 2) * fh,
          a = { ...body, ...q, y0: gh, y1: H },
          c = {
            ...body,
            ...q,
            y0: gh,
            y1,
            hex: p.metal,
            mats: { f: M.WIN_RIBBON, l: M.METAL_PANEL, r: M.METAL_PANEL, b: M.METAL_PANEL },
          };
        if (L) {
          a.x0 += w;
          c.x1 = a.x0;
        } else {
          a.x1 -= w;
          c.x0 = a.x1;
        }
        c.z1 -= r.f(1, 2.4);
        p.boxes.push(a, c);
        p.parts = [a];
      } else {
        const a = { ...body, ...q, y0: gh, y1: H };
        p.boxes.push(a);
        p.parts = [a];
      }
      const last = p.boxes[p.v === 1 && W > 18 ? 1 : p.boxes.length - 1];
      p.boxes.push(penthouse(r, last, H, p.metal, { h: 2.6, mats: M.LOUVER }));
      return p;
    },
    (mb, b, p, r, lod) => {
      const { s, gh, H, fh, metal } = p,
        R = p.v === 1 && wx(p.q) > 18 ? 'f' : rich(s),
        t = r.next(),
        sp = r.chance(0.5);
      if (p.parts.length > 1) soffit(mb, p.parts[1], p.boxes[2], p.metal, lod);
      soffit(mb, p.boxes[1], p.boxes[0], 0xe9ecee, lod);
      if (p.gi > 0.7) {
        const m = Math.max(2, Math.round(wx(p.q) / 7));
        for (let i = 0; i <= m; i++)
          column2(
            mb,
            cl(lp(p.q.x0, p.q.x1, i / m), p.q.x0 + 0.4, p.q.x1 - 0.4),
            p.q.z1 - 0.42,
            gh,
            0.5,
            p.c.stone,
            lod,
            true,
          );
      }
      p.parts.forEach((e, i) => {
        ledges(mb, e, R, [e.y0 + 0.02, e.y1 - 0.42], 0.4, 0.18, metal, M.METAL_PANEL, lod);
        const nf = Math.round((e.y1 - e.y0) / fh);
        if (sp && p.mat !== M.CURTAIN_FINS)
          ledges(mb, e, R, levels(e.y0 + fh, nf - 1, fh, -0.06), 0.12, 0.09, metal, M.PLAIN, lod ? 2 : 0);
        for (const f of R)
          onSide(mb, e, f, (L) => {
            const nb = bays(L, p.bay);
            if (p.v !== 3 && p.mat !== M.CURTAIN_FINS)
              piers(
                mb,
                L,
                e.y0 + 0.43,
                e.y1 - 0.43,
                nb,
                { w: 0.07, d: t < 0.5 ? 0.16 : 0.32, hex: mixHex(metal, 0xffffff, 0.3), faces: 'xXZ' },
                lod ? 2 : 0,
              );
            if (p.v === 3 && f === 'f')
              portal(mb, L, e.y0 + 0.5, e.y1 - 0.5, cl(L * 0.05, 0.6, 1.4), 0.7, 0xf0f1ee, lod);
            if (f === 'f') rescue(mb, L, nb, e.y0, nf, fh, lod);
          });
      });
      const e = p.parts[p.parts.length - 1];
      fasciaSign(
        mb,
        lp(e.x0, e.x1, t < 0.5 ? 0.22 : 0.78),
        H + 0.35,
        e.z1 + 0.06,
        cl(wx(e) * 0.22, 2.6, 7),
        1.2,
        { group: 'office', d: 0.2, hex: 0xf4f4f0 },
        r,
        lod,
      );
    },
  ),

  arch(
    {
      id: 'cbo_bank',
      zh: '柱廊老银行',
      w: [14, 52],
      d: [16, 60],
      floors: [4, 9],
      floorH: 3.9,
      int: [0.25, 1],
      zones: { CBD: 0.45, COMMERCIAL: 0.3, MIXED: 0.18, CIVIC: 0.7 },
    },
    (b, r) => {
      const p = start(b, r, [...STONE, ...STONE, 0xf0e9da, ...BRICK], {
          maxW: 40,
          maxD: 30,
          front: [2.3, 3.4],
          back: [1, 2.8],
          gap: [0.5, 1.2],
          gh: [5.2, 5.8],
        }),
        { q, s, gh, n, fh } = p,
        W = wx(q),
        old = Math.min(n, r.i(4, 6)),
        H0 = gh + (old - 1) * fh;
      p.brick = ((p.wall >> 16) & 255) - (p.wall & 255) > 60;
      p.old = old;
      p.H0 = H0;
      p.noneMat = M.WIN_ARCH;
      p.trim = p.brick ? 0xf0e9da : mixHex(p.wall, 0xffffff, 0.45);
      p.fac = FAR.PUNCHED;
      p.v = r.i(0, 2);
      p.order = r.i(1, Math.min(2, old - 2));
      p.bay = r.pick([3, 3.4]);
      p.stairB = false;
      if (n > old) p.H = p.H0 + fh * (n - old) + 0.2;
      const mats = {
          f: M.WIN_ARCH,
          l: s.sl || s.gl > 1.4 ? M.WIN_ARCH : p.brick ? M.BRICK : M.STONE,
          r: s.sr || s.gr > 1.4 ? M.WIN_ARCH : p.brick ? M.BRICK : M.STONE,
          b: M.WIN_PUNCHED,
        },
        side = (on) => (on ? 'none' : 'serv');
      p.c = { ...p.c, hex: mixHex(p.wall, p.trim, 0.5), mat: M.STONE };
      p.roofKind = n > old ? 'new' : r.pick(['mansard', 'flat', 'flat', 'dome']);
      if (p.roofKind === 'mansard') p.H = H0 + 2.8;
      p.g = {
        ...q,
        y0: 0,
        y1: gh,
        g: { f: 'none', l: side(s.sl), r: side(s.sr), b: 'serv' },
        hex: p.c.hex,
        bay: 3.2,
        floorH: gh,
        edge: false,
      };
      p.boxes = [
        p.g,
        {
          ...q,
          y0: gh,
          y1: H0,
          mats,
          hex: p.wall,
          bay: p.bay,
          floorH: fh,
          deck: n > old ? 'green' : p.roofKind === 'mansard' ? 'none' : 'plant',
          edge:
            p.roofKind === 'mansard'
              ? false
              : { kind: p.v === 1 ? 'crown' : 'cornice', h: 1.2, hex: p.trim, mat: M.STONE },
        },
      ];
      if (n > old) {
        const i = r.f(2.5, 4),
          t = {
            ...inset(q, i, Math.min(i, W * 0.14), 1, Math.min(i, W * 0.14)),
            y0: H0,
            y1: p.H,
            mats: r.pick([M.CURTAIN_GRID, M.CURTAIN_FINS]),
            hex: r.pick(GLASS),
            bay: 2,
            floorH: fh,
            edge: { kind: 'louver', h: 1.6, hex: 0xc3ccd4 },
            deck: 'plant',
          };
        p.boxes.push(t);
      }
      if (p.roofKind === 'mansard') {
        p.mans = r.pick([0x5f6f88, 0x6f9a94, 0x4f6a72]);
        p.solid = (mb, lod) =>
          mansard(
            mb,
            q.x0,
            q.z0,
            q.x1,
            q.z1,
            H0,
            { h: 2.8, inset: 1.1, hex: p.mans, dormers: (s.sl ? 'l' : '') + 'f' + (s.sr ? 'r' : ''), wall: p.trim },
            lod,
          );
        p.far = [
          { ...q, y0: 0, y1: H0 },
          { ...inset(q, 0.7), y0: H0, y1: H0 + 2.8 },
        ];
      }
      return p;
    },
    (mb, b, p, r, lod) => {
      const { q, s, gh, fh, wall, trim, H0, old } = p,
        W = wx(q),
        hc = gh + (p.order - 1) * fh + 0.4,
        z = q.z1,
        sides = (s.sl ? 'l' : '') + 'f' + (s.sr ? 'r' : ''),
        base = p.c.hex,
        hood = r.chance(0.6);
      for (const f of sides)
        onSide(mb, q, f, (L) => {
          const nb = Math.max(3, bays(L, p.bay)),
            m = nb >> 1,
            dw = L / nb;
          if (lod) {
            mb.facade(0, 0, L, 0, 0, gh, M.WIN_ARCH, dw, gh, base);
            return;
          }
          mb.use(base, M.STONE).box(0, 0, 0, L, gh, 0, 'Z');
          for (let i = 0; i < nb; i++) {
            const x = (i + 0.5) * dw;
            if (f === 'f' && i === m) {
              mb.use(trim, M.STONE);
              for (const k of [-1, 1]) mb.box(x + k * 1.35 - 0.2, 0.32, 0, x + k * 1.35 + 0.2, 3.7, 0.3, 'xXZY');
              mb.box(x - 1.75, 3.7, 0, x + 1.75, 4.1, 0.45, 'xXyYZ');
              door(mb, x, 0.32, 0, 1.9, 2.9, { kind: 'double', hex: 0x7d6248 }, lod);
            } else
              windowGeo(
                mb,
                x,
                1.35,
                0,
                Math.min(1.7, dw * 0.55),
                Math.min(3, gh - 2.2),
                { kind: 'arch', trim, hex: 0x6f7f92 },
                lod,
              );
          }
        });
      ledges(mb, q, sides, [0], 0.9, 0.14, mixHex(base, 0x8b99a8, 0.2), M.STONE, lod ? 2 : p.v === 2 ? 2 : 0);
      if (p.v < 2) {
        // giant order in front of the wall, on a stylobate
        const nc = Math.max(4, 2 * Math.round(W / 7) + 2),
          rad = cl(W / nc / 7, 0.34, 0.55),
          a = q.x0 + rad * 1.6,
          e = q.x1 - rad * 1.6,
          zc = z + rad * 1.5 + 0.35,
          d = zc - z + rad * 1.5,
          wide = p.v === 0 ? 1 : 0.62,
          A = lp((a + e) / 2, a, wide),
          E = lp((a + e) / 2, e, wide),
          y0 = 0.32;
        mb.use(trim, M.STONE).box(A - rad * 1.55, 0, z, E + rad * 1.55, 0.16, z + d + 0.3, 'xXZY');
        mb.box(A - rad * 1.55, 0.16, z, E + rad * 1.55, y0, z + d, 'xXZY');
        for (let i = 0; i < nc; i++) {
          const x = lp(A, E, i / (nc - 1));
          if (Math.abs(x - (q.x0 + q.x1) / 2) > 1.5 || nc % 2 === 0) column(mb, x, y0, zc, hc - y0, rad, trim, lod);
        }
        mb.use(trim, M.STONE).box(A - rad * 1.7, hc, z, E + rad * 1.7, hc + 0.75, z + d, 'xXyZ');
        mb.box(A - rad * 1.7 - 0.25, hc + 0.75, z, E + rad * 1.7 + 0.25, hc + 1.1, z + d + 0.25, 'xXyYZ');
        mb.sign('h', signSlot('h', 'office', r), (A + E) / 2, hc + 0.38, z + d + 0.03, 2.4);
        if (p.v === 1) {
          const x0 = A - rad * 1.7 - 0.25,
            x1 = E + rad * 1.7 + 0.25,
            m = (x0 + x1) / 2,
            Y = hc + 1.1,
            h = (x1 - x0) * 0.16,
            D = z + d + 0.2;
          mb.use(trim, M.STONE).tri([x0, Y, D], [x1, Y, D], [m, Y + h, D]);
          mb.quad([x1, Y, D], [x1, Y, z], [m, Y + h, z], [m, Y + h, D]);
          mb.quad([x0, Y, z], [x0, Y, D], [m, Y + h, D], [m, Y + h, z]);
          if (!lod) {
            mb.use(0xf7f3e6, M.EMISSIVE, 40);
            disc(mb, m, Y + h * 0.42, D + 0.03, h * 0.24, 14);
            mb.use(0x4a5a74, M.PLAIN);
            mb.box(m - 0.03, Y + h * 0.42, D + 0.05, m + 0.03, Y + h * 0.6, D + 0.05, 'Z');
            mb.box(m, Y + h * 0.42 - 0.03, D + 0.055, m + h * 0.14, Y + h * 0.42 + 0.03, D + 0.055, 'Z');
          }
        }
      } else
        for (const f of sides)
          onSide(mb, q, f, (L) =>
            piers(
              mb,
              L,
              0.05,
              H0 - 0.7,
              Math.max(3, bays(L, p.bay)),
              { w: 0.6, d: 0.22, hex: trim, mat: M.STONE, faces: 'xXZY' },
              lod,
            ),
          );
      ledges(mb, q, sides, [gh - 0.4], 0.4, 0.2, trim, M.STONE, p.v === 0 && p.order === 1 ? 2 : lod);
      ledges(mb, q, sides, [H0 - fh - 0.15], 0.3, 0.26, trim, M.STONE, lod);
      if (p.brick || hood)
        for (const f of sides)
          onSide(mb, q, f, (L) => {
            if (lod) return;
            const nb = bays(L, p.bay);
            mb.use(trim, M.STONE);
            for (let j = Math.max(1, f === 'f' && p.v < 2 ? p.order : 1); j < old; j++)
              for (let i = 0; i < nb; i++) {
                const x = ((i + 0.5) * L) / nb,
                  w = Math.min((L / nb) * 0.46, 1.7) / 2 + 0.14,
                  y = gh + (j - 1) * fh;
                mb.box(x - w, y + fh * 0.19, 0, x + w, y + fh * 0.235, 0.12, 'xXYZ');
                mb.box(x - 0.12, y + fh * 0.84, 0, x + 0.12, y + fh * 0.93, 0.1, 'xXyZ');
              }
          });
      if (p.brick)
        for (const x of [q.x0, q.x1 - 0.9]) {
          mb.use(trim, M.STONE);
          if (!lod)
            for (let y = gh + 0.1; y < H0 - 1; y += 0.9)
              mb.box(
                x + (x > 0 ? (Math.round(y / 0.9) % 2) * 0.3 : 0),
                y,
                z,
                x + 0.9 - (x > 0 ? 0 : (Math.round(y / 0.9) % 2) * 0.3),
                y + 0.45,
                z + 0.06,
                'xXyYZ',
              );
        }
      if (p.roofKind === 'dome') {
        const R = cl(W * 0.13, 1.8, 3.2),
          x = s.sl ? q.x0 + R + 0.4 : s.sr ? q.x1 - R - 0.4 : (q.x0 + q.x1) / 2,
          zz = z - R - 0.4,
          o = R * 1.14 + 0.5;
        for (const e of p.boxes) if (Math.abs(e.y1 - H0) < 0.05) reserve(e, x - o, zz - o, x + o, zz + o);
        mb.use(trim, M.STONE).cyl(x, H0, zz, R, 2.6, lod ? 8 : 16, { cap: false });
        mb.use(0x6f9a94, M.ROOF_METAL).sphere(x, H0 + 2.6, zz, R * 1.06, lod ? 8 : 16, lod ? 3 : 6, {
          half: true,
          sy: 0.9,
        });
        if (!lod) {
          mb.use(trim, M.STONE).cyl(x, H0 + 2.45, zz, R * 1.14, 0.2, 16, { cap: true, capBottom: true });
          for (let i = 0; i < 8; i++)
            at(mb, x, 0, zz, (i * Math.PI) / 4, () =>
              windowGeo(mb, 0, H0 + 1.3, R - 0.03, 0.6, 1, { kind: 'fixed', sill: false }, lod),
            );
          mb.use(0xd9b45c, M.PLAIN).cyl(x, H0 + 2.6 + R * 0.93, zz, 0.16, 1.4, 6, { r1: 0.02 });
        }
      }

      for (const x of [q.x0 + 0.6, q.x1 - 0.6]) lampWall(mb, x, 2.6, z, 'globe', {}, lod);
    },
  ),

  arch(
    {
      id: 'cbo_round',
      zh: '圆角玻璃转角楼',
      w: [11, 60],
      d: [12, 55],
      floors: [5, 14],
      floorH: 3.7,
      int: [0.1, 1],
      corner: 'only',
      zones: { CBD: 2, COMMERCIAL: 2.4, MIXED: 2.2, CIVIC: 0.8 },
    },
    (b, r) => {
      const p = start(b, r, [...LIGHT, ...GLASS.slice(0, 4), 0xebc49a, 0xe2a77a], {
          maxW: 40,
          maxD: 34,
          front: [0.8, 1.6],
          back: [1, 2.8],
        }),
        { q, s, gh, H, fh } = p,
        sm = Math.min(wx(q), dz(q));
      p.R = cl(sm * r.f(0.28, 0.48), 3.2, 10);
      p.cs = s.sl && s.sr ? ['l', 'r'] : s.sl ? ['l'] : ['r'];
      p.fac = FAR.RIBBON;
      p.mat = r.pick([M.WIN_RIBBON, M.WIN_RIBBON, M.CURTAIN_GRID, M.WIN_BAND_BRICK]);
      p.glassy = r.chance(0.5);
      p.v = r.i(0, 2);
      p.trim = r.pick([0xf4f1ea, 0xe9ecee, mixHex(p.wall, 0xffffff, 0.5)]);
      p.want.lift = false;
      p.bay = 1.6;
      p.top = r.pick(['drum', 'step', 'plain']);
      p.stairB = false;
      p.freeSide = p.cs.join('');
      if (s.sl && s.sr) p.R = Math.min(p.R, wx(q) * 0.42);
      const top = p.top === 'step' ? H - fh : H;
      p.Ht = top;
      p.backH = top;
      p.glass = r.pick(GLASS.slice(0, 5));
      p.blind = r.pick([M.TILE_SMALL, M.WIN_SMALL, M.PLASTER]);
      p.grounds = [
        {
          ...q,
          walls: [],
          g: { f: 'mix', l: s.sl ? 'mix' : 'serv', r: s.sr || p.cs.includes('r') ? 'mix' : 'serv', b: 'serv' },
        },
      ];
      const g = p.grounds[0],
        hasL = p.cs.includes('l'),
        hasR = p.cs.includes('r'),
        W = (side, x0, z0, x1, z1) => g.walls.push({ side, x0, z0, x1, z1, y0: 0, y1: gh });
      W('f', q.x0 + (hasL ? p.R : 0), q.z1, q.x1 - (hasR ? p.R : 0), q.z1);
      W('r', q.x1, q.z1 - (hasR ? p.R : 0), q.x1, q.z0);
      W('b', q.x1, q.z0, q.x0, q.z0);
      W('l', q.x0, q.z0, q.x0, q.z1 - (hasL ? p.R : 0));
      p.boxes = [penthouse(r, inset(q, p.R * 0.5, p.R * 0.4, 0.5, p.R * 0.4), H, p.trim, { mats: M.LOUVER, h: 2.7 })];
      p.back = { ...q, H: top };
      // the hole in the lot slab leaves out the squares of the round corners, so the pavement reaches the curve
      p.foot = [
        { ...q, z1: q.z1 - p.R },
        {
          x0: q.x0 + (p.cs.includes('l') ? p.R : 0),
          x1: q.x1 - (p.cs.includes('r') ? p.R : 0),
          z0: q.z1 - p.R,
          z1: q.z1,
        },
      ];
      p.base = [];
      p.far = [{ ...inset(q, p.R * 0.12, hasR ? p.R * 0.12 : 0.01, 0.01, hasL ? p.R * 0.12 : 0.01), y0: 0, y1: top }];
      if (p.top === 'step') p.far.push({ ...inset(q, 2.4), y0: top, y1: H });
      p.solid = (mb, lod) => {
        const seg = lod > 1 ? 4 : lod ? 6 : 14,
          S = shell(q, p.R, p.cs, seg),
          m2 = p.glassy ? M.CURTAIN_GRID : p.mat,
          mats = {
            f: p.mat,
            l: p.cs.includes('l') ? p.mat : p.blind,
            r: p.cs.includes('r') ? p.mat : p.blind,
            b: M.WIN_PUNCHED,
          };
        const up = (T, y0, y1) =>
          shellWalls(mb, T, y0, y1, {
            mats,
            arc: m2,
            arcHex: p.glassy ? p.glass : p.wall,
            bay: p.bay,
            fh,
            hex: p.wall,
          });
        if (lod > 1) {
          shellWalls(mb, S, -b.drop, 0, { mats: M.CONCRETE, arc: M.CONCRETE, arcHex: 0xc2c6c8, hex: 0xc2c6c8 });
          litHall(mb, () =>
            shellWalls(mb, S, 0, gh, {
              mats: { f: M.SHOPFRONT, l: M.SHOPFRONT, r: M.SHOPFRONT, b: M.PLASTER },
              arc: M.CURTAIN_GRID,
              arcHex: 0xb5d8f2,
              bay: 3.6,
              fh: gh,
              hex: p.c.hex,
            }),
          );
        } else litHall(mb, () => S.arcs.forEach((a) => curveWall(mb, a, 0, gh, M.CURTAIN_GRID, 2, gh, 0xb5d8f2)));
        up(S, gh, top);
        const E = { kind: ['coping', 'cornice', 'plain'][p.v], h: 1, hex: p.trim, roof: p.roof };
        parapet(mb, S.poly, top, E, lod);
        if (p.top === 'step') {
          const q2 = inset(q, 2, p.cs.includes('r') ? 2 : 0.6, 0.6, p.cs.includes('l') ? 2 : 0.6),
            T = shell(q2, Math.max(1.5, p.R - 1.4), p.cs, seg);
          shellWalls(mb, T, top, H, {
            mats: M.CURTAIN_GRID,
            arc: M.CURTAIN_GRID,
            arcHex: p.glass,
            bay: 1.6,
            fh,
            hex: p.glass,
          });
          parapet(mb, T.poly, H, { kind: 'plain', h: 0.5, hex: p.trim, roof: p.roof }, lod);
        }
        if (p.top === 'drum')
          for (const c of S.centres) {
            const R = p.R * 0.62;
            mb.use(p.trim, M.METAL_PANEL).cyl(c[0], H, c[1], R, 3.4, lod > 1 ? 6 : lod ? 8 : 20);
          }
      };
      return p;
    },
    (mb, b, p, r, lod) => {
      const { q, gh, H, Ht, fh, n, R } = p,
        S = shell(q, R, p.cs, lod ? 6 : 14),
        nf = Math.round((Ht - gh) / fh),
        path = S.street,
        k = p.v;
      ledges(mb, path, '', [gh - 0.35], 0.35, 0.5, p.trim, M.METAL_PANEL, lod);
      if (lod === 1) {
        const o = inset(q, -0.15),
          T = shell(o, R + 0.15, p.cs, 6).street,
          [ys, h, c] =
            k === 0
              ? [levels(gh + fh, nf - 1, fh, -0.1), 0.25, p.trim]
              : k === 1
                ? [levels(gh, nf, fh, fh * 0.86), 0.2, p.trim]
                : [levels(gh, nf, fh, 0.1), fh * 0.2, mixHex(p.trim, p.c.accent, 0.25)];
        for (const y of ys) curveWall(mb, T, y, y + h, M.CONCRETE, 1, 1, c);
      } // bands of the slabs, faces only if (k === 0) ledges(mb, path, '', levels(gh + fh, nf - 1, fh, -0.1), 0.2, 0.4, p.trim, M.CONCRETE, lod * 2); if (k === 1) ledges(mb, path, '', levels(gh, nf, fh, fh * 0.86), 0.08, 0.55, p.trim, M.PLAIN, lod * 2); if (k === 2) ledges(mb, path, '', levels(gh, nf, fh, 0.1), fh * 0.2, 0.12, mixHex(p.trim, p.c.accent, 0.25), M.METAL_PANEL, lod * 2);
      onWall(mb, q.x0 + (p.cs.includes('l') ? R : 0), q.z1, q.x1 - (p.cs.includes('r') ? R : 0), q.z1, (L) => {
        rescue(mb, L, bays(L, p.bay), gh, nf, fh, lod);
      });
      if (p.top === 'drum')
        for (const c of S.centres) {
          const w = Math.min(R * 0.9, 4),
            sg = c[0] > 0 ? 1 : -1;
          at(mb, c[0], 0, c[1], (sg * Math.PI) / 4, () =>
            mb.sign('h', signSlot('h', 'office', r), 0, H + 1.9, R * 0.62 + 0.12, w),
          );
        }
      if (!lod)
        S.arcs.forEach((a, i) => {
          const [cx, cz] = S.centres[i],
            yaw = p.cs[i] === 'l' ? -Math.PI / 4 : Math.PI / 4,
            back = -0.1 - (R - Math.sqrt(R * R - 1.7 * 1.7));
          for (const j of [2, a.length - 3]) column2(mb, a[j][0], a[j][1], gh - 0.36, 0.3, p.trim, lod, true, 0.12);
          at(mb, cx + Math.sin(yaw) * R, 0, cz + Math.cos(yaw) * R, yaw, () => {
            mb.use(p.c.frame, M.PLAIN).box(-1.05, 0, back, 1.05, 2.4, 0.14, 'xXY');
            for (const k of [0, 1]) sash(mb, k * 1.05 - 1.05, 0, k * 1.05, 2.4, 0.14, { t: 0.09, hex: p.c.accent });
            mb.use(0xd3dade, M.PLAIN);
            for (const x of [-0.13, 0.13]) mb.box(x - 0.02, 0.8, 0.14, x + 0.02, 1.4, 0.21, 'xXyYZ');
            mb.use(p.trim, M.METAL_PANEL).box(-1.6, 2.5, back, 1.6, 2.72, 0.95, 'xXyYZ');
            mb.use(p.c.accent, M.PLAIN).box(-1.05, 2.72, 0.62, 1.05, 3.24, 0.74, 'xXzZY');
            mb.sign('h', signSlot('h', 'office', new Rng(b.seed)), 0, 2.98, 0.765, 1.9);
          });
        });
      const straight = q.x1 - (p.cs.includes('r') ? R : 0) - 0.6;
      if (straight - q.x0 > 4)
        blade(
          mb,
          b,
          p.cs.includes('l') ? straight : q.x0 + 0.4,
          gh + 0.4,
          Math.min(Ht - 0.5, gh + 10),
          q.z1,
          [0.4, 0.55, 0.13][k],
          r.pick(['office', 'clinic', 'food']),
          r,
          lod,
        );
      if (p.top !== 'drum')
        roofClutter(
          mb,
          q.x0 + (p.cs.includes('l') ? R * 0.4 : 0),
          q.z0,
          q.x1 - (p.cs.includes('r') ? R * 0.4 : 0),
          q.z1 - R * 0.6,
          Ht,
          r,
          {
            home: false,
            house: false,
            density: 0.4,
            avoid: p.boxes.map((e) => inset(e, -0.4)),
            max: p.top === 'step' ? 0 : 6,
          },
          p.top === 'step' ? 2 : lod,
        );
    },
  ),

  arch(
    {
      id: 'cbo_slant',
      zh: '斜线退台楼',
      w: [4.9, 36],
      d: [11.5, 50],
      floors: [5, 13],
      floorH: 3.4,
      int: [0, 1],
      slope: true,
      zones: { CBD: 0.45, COMMERCIAL: 0.9, MIXED: 1, CIVIC: 0.12 },
    },
    (b, r) => {
      const p = start(b, r, [...LIGHT, ...TILE.slice(0, 5), 0xc3ccd4], {
          maxW: 34,
          maxD: 26,
          front: [0.4, 1.3],
          back: [0.8, 3],
        }),
        { q, s, gh, H, n, fh } = p,
        D = dz(q),
        W = wx(q),
        k = cl(Math.round(n * r.f(0.4, 0.65)), 2, n - 2),
        up = n - 1 - k,
        y0 = gh + k * fh,
        total = Math.min(D * 0.48, (H - y0) * r.f(0.5, 0.8));
      p.fac = FAR.PUNCHED;
      p.v = r.i(0, 2);
      p.bay = r.pick([2.2, 2.8, 3.2]);
      p.rail = r.pick(['bars', 'glass', 'panel', 'wall']);
      p.want.service = W > 12;
      const front = r.pick([M.WIN_RIBBON, M.WIN_PUNCHED, M.WIN_HOTEL, M.CURTAIN_GRID]),
        mats = wsides(
          s,
          front,
          M.WIN_PUNCHED,
          r.pick([M.WIN_SMALL, M.TILE_SMALL, M.PLASTER]),
          r.pick([M.WIN_PUNCHED, M.WIN_DOUBLE]),
        ),
        body = { hex: p.wall, mats, bay: p.bay, floorH: fh, deck: 'plant' };
      p.y0 = y0;
      p.k = k;
      p.total = total;
      p.trim = mixHex(p.wall, 0xffffff, 0.45);
      p.boxes = [gbox(p, q, gsides(s))];
      p.front = front;
      if (p.v < 2) {
        const steps = Math.min(up, 4);
        let y = gh,
          z = q.z1;
        const bk = p.v === 1 && D > 16 ? 0.35 : 0;
        let zb = q.z0;
        for (let i = 0; i <= steps; i++) {
          const t = i === steps ? H : y0 + Math.round((up * i) / steps) * fh;
          p.boxes.push({
            ...body,
            x0: q.x0,
            x1: q.x1,
            z0: zb,
            z1: z,
            y0: y,
            y1: t,
            deck: i === steps ? 'plant' : 'green',
            edge:
              i === steps ? { kind: 'coping', h: 0.9 } : { kind: 'rail', rail: p.rail === 'wall' ? 'bars' : p.rail },
          });
          y = t;
          z -= total / steps;
          zb += (total / steps) * bk;
        }
        p.far = [
          { ...q, y0: 0, y1: y0 },
          { ...q, z1: q.z1 - total * 0.55, y0, y1: H },
        ];
        p.trueTop = p.boxes[p.boxes.length - 1];
      } else {
        p.boxes.push({ ...body, ...q, y0: gh, y1: y0, deck: 'none', edge: false });
        const t = { ...q, z1: q.z1 - total, y0: H };
        p.trueTop = t;
        p.cap = r.pick([M.CURTAIN_GRID, M.WIN_RIBBON]);
        p.capHex = p.cap === M.CURTAIN_GRID ? 0x9cc7ea : p.wall;
        p.far = [
          { ...q, y0: 0, y1: y0 },
          { ...q, z1: q.z1 - total * 0.5, y0, y1: H },
        ];
        p.boxes[1].roofless = true;
        p.solid = (mb, lod) => {
          const h = H - y0,
            L = Math.hypot(h, total),
            nb = bays(W, p.bay),
            nf = bays(h, fh);
          mb.use(p.capHex, p.cap, cl(Math.round((W / nb) * 10), 1, 255), cl(Math.round((L / nf) * 10), 1, 255)).quad(
            [q.x0, y0, q.z1],
            [q.x1, y0, q.z1],
            [q.x1, H, t.z1],
            [q.x0, H, t.z1],
            [
              [0, 0],
              [nb, 0],
              [nb, nf],
              [0, nf],
            ],
          );
          mb.use(p.wall, M.TILE_SMALL);
          mb.quad([q.x1, y0, q.z1], [q.x1, y0, q.z0], [q.x1, H, q.z0], [q.x1, H, t.z1]);
          mb.quad([q.x0, y0, q.z0], [q.x0, y0, q.z1], [q.x0, H, t.z1], [q.x0, H, q.z0]);
          mb.facade(q.x1, q.z0, q.x0, q.z0, y0, H, M.WIN_PUNCHED, 3, fh, p.wall);
          parapet(mb, t, H, { kind: 'coping', h: 0.7, hex: p.wall, roof: p.roof }, lod);
        };
      }
      return p;
    },
    (mb, b, p, r, lod) => {
      const { q, s, gh, H, fh, n, y0, total } = p,
        W = wx(q),
        low = p.boxes[1],
        R = rich(s),
        nf = Math.round((low.y1 - gh) / fh),
        st = r.i(0, 2),
        side = r.chance(0.5);
      ledges(mb, low, R, [gh - 0.25], 0.25, 0.25, p.trim, M.CONCRETE, lod);
      if (st === 0 && p.front !== M.CURTAIN_GRID)
        ledges(mb, low, R, levels(gh + fh, nf - 1, fh, -0.08), 0.16, 0.2, p.trim, M.CONCRETE, lod);
      for (const f of R)
        onSide(mb, low, f, (L) => {
          const nb = bays(L, p.bay);
          if (st > 0)
            piers(
              mb,
              L,
              gh + 0.02,
              low.y1 - 0.02,
              nb,
              {
                every: st === 2 ? nb : 1,
                w: st === 2 ? cl(L * 0.1, 0.35, 1.2) : 0.3,
                d: 0.18,
                hex: p.trim,
                mat: M.TILE_SMALL,
                faces: 'xXZyY',
              },
              lod,
            );
          if (f === 'f') rescue(mb, L, nb, gh, nf, fh, lod);
        });
      if (p.v === 2) {
        const w = 0.3;
        for (const x of [q.x0, q.x1 - w]) {
          mb.use(p.trim, M.TILE_SMALL);
          if (lod < 2) {
            const a = Math.atan2(total, H - y0),
              L = Math.hypot(H - y0, total);
            mb.push().translate(0, y0, q.z1).rotateX(-a);
            mb.box(x, 0.02, 0, x + w, L, 0.22, 'xXZyY');
            mb.pop();
          }
        }
        roofClutter(
          mb,
          p.trueTop.x0,
          p.trueTop.z0,
          p.trueTop.x1,
          p.trueTop.z1,
          H,
          r,
          { home: false, density: 0.6, max: 7 },
          lod,
        );
      } else r.uint();
      if (W > 5)
        blade(
          mb,
          b,
          side ? q.x0 + 0.35 : q.x1 - 0.35,
          gh + 0.45,
          Math.min(low.y1 - 0.3, gh + 11),
          q.z1,
          0.2,
          r.pick(['office', 'food', 'clinic', 'shop']),
          r,
          lod,
        );
    },
  ),

  arch(
    {
      id: 'cbo_pencil_glass',
      zh: '细长玻璃铅笔楼',
      w: [4.6, 13],
      d: [11.5, 32],
      floors: [5, 12],
      floorH: 3.5,
      int: [0.2, 1],
      zones: { COMMERCIAL: 1.1, MIXED: 0.9, CBD: 0.3 },
    },
    (b, r) => {
      const p = start(b, r, [...GLASS, ...LIGHT.slice(0, 5)], {
          maxD: 26,
          front: [0.35, 1.1],
          back: [0.8, 3],
          gap: [0.22, 0.4],
          gh: [3.8, 4.2],
        }),
        { q, s, gh, H, n, fh } = p,
        W = wx(q);
      p.fac = FAR.CURTAIN;
      p.metal = r.pick([0xf0f1ee, 0xf0f1ee, 0x6f7f92, 0xc3ccd4, 0x55657e, 0xb9a48c]);
      p.v = r.i(0, 4);
      p.bay = r.pick([1.2, 1.6, 2.2]);
      p.want = { service: false };
      const mat = r.pick([M.CURTAIN_GRID, M.CURTAIN_BLUE, M.CURTAIN_WARM, M.CURTAIN_GRID]),
        blind = r.pick([M.METAL_PANEL, M.PLASTER, M.WIN_SMALL]);
      p.mat = mat;
      p.side = r.pick(['l', 'r']);
      const mats = wsides(s, mat, M.WIN_RIBBON, blind, M.WIN_DOUBLE),
        body = {
          hex: p.wall,
          mats,
          bay: p.bay,
          floorH: fh,
          deck: 'plant',
          edge: { kind: 'plain', h: r.pick([0.6, 1.2]), hex: p.metal },
        };
      p.boxes = [gbox(p, q, gsides(s, 'mix', W < 9 ? 'mix' : 'mix'))];
      p.c.mat = M.METAL_PANEL;
      p.c.hex = p.metal === 0x55657e ? 0x8b99a8 : p.metal;
      if (p.v === 3 && n > 6) {
        const k = r.i(2, n - 4),
          y1 = gh + k * fh,
          o = r.f(0.7, 1.1);
        p.boxes.push({ ...body, ...inset(q, o, 0, 0, 0), y0: gh, y1, deck: 'none' }, { ...body, ...q, y0: y1, y1: H });
        p.main = p.boxes[2];
        p.low = p.boxes[1];
      } // upper part leans out over the pavement side
      else {
        p.main = { ...body, ...q, y0: gh, y1: H };
        if (p.v === 4) {
          const w = cl(W * 0.26, 1.3, 2.4),
            z = {
              ...q,
              z1: q.z1 - 1.3,
              y0: gh,
              y1: H,
              hex: p.metal === 0x55657e || p.metal === 0x6f7f92 ? 0x9fb4c8 : p.metal,
              mats: { f: M.WIN_DOUBLE, l: blind, r: blind, b: M.PLASTER },
              bay: w,
              floorH: fh,
              deck: 'none',
              edge: { kind: 'plain', h: 0.4 },
            };
          if (p.side === 'l') {
            p.main.x0 += w;
            z.x1 = p.main.x0;
          } else {
            p.main.x1 -= w;
            z.x0 = p.main.x1;
          }
          p.slot = z;
          p.boxes.push(p.main, z);
        } else p.boxes.push(p.main);
      }
      return p;
    },
    (mb, b, p, r, lod) => {
      const { q, s, gh, H, fh, n, main: e, metal } = p,
        W = wx(e),
        nf = Math.round((H - e.y0) / fh),
        R = p.slot ? 'f' : rich(s),
        v = p.v;
      if (p.low) {
        soffit(mb, e, p.low, metal, lod);
        ledges(mb, e, 'f', [e.y0 + 0.02], 0.3, 0.12, metal, M.METAL_PANEL, lod);
      }
      ledges(mb, q, 'f', [gh - 0.25], 0.3, 0.2, metal, M.METAL_PANEL, p.low ? 2 : lod);
      if (v === 0)
        onSide(mb, e, 'f', (L) => portal(mb, L, gh + 0.06, H + 0.9, cl(L * 0.09, 0.3, 0.7), 0.35, metal, lod));
      if (v === 1 || v === 3)
        for (const f of R)
          onSide(mb, e, f, (L) =>
            piers(
              mb,
              L,
              e.y0 + 0.33,
              H + 0.4,
              bays(L, p.bay),
              { w: 0.08, d: 0.34, hex: metal, faces: lod ? 'xXZ' : 'xXZyY' },
              lod,
            ),
          );
      if (v === 2) ledges(mb, e, R, levels(gh + fh, nf - 1, fh, -0.12), 0.24, 0.3, metal, M.METAL_PANEL, lod);
      if (p.slot) {
        const z = p.slot,
          x0 = z.x0,
          x1 = z.x1,
          o = p.side === 'l' ? x0 : x1;
        for (let i = 1; i < n; i++) {
          const y = gh + (i - 1) * fh,
            a = x0 + 0.02,
            c = x1 - 0.02;
          mb.use(0xdfe3e4, M.CONCRETE).box(a, y - 0.02, z.z1, c, y + 0.14, q.z1 - 0.05, 'yYZxX');
          railing(
            mb,
            p.side === 'l'
              ? [
                  [a + 0.05, z.z1],
                  [a + 0.05, q.z1 - 0.12],
                  [c - 0.06, q.z1 - 0.12],
                ]
              : [
                  [a + 0.06, q.z1 - 0.12],
                  [c - 0.05, q.z1 - 0.12],
                  [c - 0.05, z.z1],
                ],
            y + 0.14,
            { kind: 'bars', hex: metal === 0xf0f1ee ? 0x8b99a8 : metal, step: 0.22 },
            lod,
          );
        }
        void o;
      }
      onSide(mb, e, 'f', (L) => rescue(mb, L, bays(L, p.bay), e.y0, nf, fh, lod));
      const o = v === 0 ? cl(W * 0.09, 0.3, 0.7) / 2 : 0.3,
        nx = p.side === 'l' ? e.x1 - o : e.x0 + o;
      blade(
        mb,
        b,
        nx,
        e.y0 + 0.5,
        Math.min(H - 1, e.y0 + r.f(5, 13)),
        q.z1,
        [0.35, 0.34, 0.3, 0.34, 0][v],
        r.pick(['office', 'clinic', 'food', 'shop', 'fun']),
        r,
        lod,
      );
      const bb = r.next();
      if (bb < 0.3 && W > 4.5) {
        reserve(e, e.x0, e.z1 - 2.2, e.x1, e.z1);
        billboardFrame(
          mb,
          (e.x0 + e.x1) / 2,
          e.z1 - 0.6,
          H,
          W - 0.8,
          cl(W * 0.4, 2, 3.4),
          { kind: b.int > 0.7 && bb < 0.08 ? 'screen' : 'sign', legs: 1.7 },
          r,
          lod,
        );
      }
    },
  ),

  arch(
    {
      id: 'cbo_pencil_stair',
      zh: '外楼梯细长杂居楼',
      w: [4.6, 14],
      d: [11.5, 30],
      floors: [4, 10],
      floorH: 3.2,
      int: [0, 0.9],
      zones: { COMMERCIAL: 1.2, MIXED: 1.1, CBD: 0.2 },
    },
    (b, r) => {
      const p = start(b, r, [...TILE, ...LIGHT, 0xd9b8a4, 0xc4d0cc], {
          maxD: 22,
          front: [0.35, 1],
          back: [0.8, 3],
          gap: [0.22, 0.4],
          gh: [3.6, 3.9],
        }),
        { q, s, gh, H, n, fh } = p,
        W = wx(q),
        sw = cl(W * r.f(0.26, 0.34), 1.7, 2.7),
        v = r.chance(0.5),
        left = s.sl === s.sr ? v : s.sr;
      p.fac = FAR.PUNCHED;
      p.want = { service: false, groups: ['food', 'food', 'shop', 'clinic', 'fun'], lobby: false };
      p.left = left;
      p.sw = sw;
      p.dep = Math.min(4.6, dz(q) * 0.4);
      p.trim = mixHex(p.wall, r.pick([0xffffff, 0x8b99a8, p.c.accent]), 0.4);
      p.rail = r.pick(['wall', 'bars', 'panel', 'slats']);
      p.bay = r.pick([1.8, 2.4, 3]);
      p.hexR = r.pick([p.trim, 0x8b99a8, p.c.accent, 0xdfe3e5]);
      const blind = r.pick([M.TILE_SMALL, M.PLASTER, M.WIN_SMALL, M.WALL_STAIN]),
        front = r.pick([M.WIN_DOUBLE, M.WIN_RIBBON, M.WIN_PUNCHED, M.WIN_HOTEL]),
        mats = { ...wsides(s, front, M.WIN_DOUBLE, blind, M.WIN_DOUBLE), [left ? 'l' : 'r']: M.PLASTER },
        m = left ? { x0: q.x0 + sw, x1: q.x1 } : { x0: q.x0, x1: q.x1 - sw },
        st = left ? { x0: q.x0, x1: m.x0 } : { x0: m.x1, x1: q.x1 };
      p.st = st;
      const set = r.chance(0.35) ? 1 : 0;
      const body = {
        hex: p.wall,
        mats,
        bay: p.bay,
        floorH: fh,
        deck: 'plant',
        edge: { kind: r.pick(['plain', 'coping', 'rail']), h: r.f(0.8, 1.3) },
      };
      p.boxes = [
        gbox(p, { ...q, ...m }, { ...gsides(s), [left ? 'l' : 'r']: 'plain' }),
        { ...body, ...q, ...m, y0: gh, y1: H - set * fh },
      ];
      if (set)
        p.boxes.push({ ...body, ...q, ...m, z1: q.z1 - 2, y0: H - fh, y1: H, mats: { ...mats, f: M.WIN_DOUBLE } });
      p.main = p.boxes[1];
      p.boxes.push({
        ...q,
        ...st,
        z1: q.z1 - p.dep,
        y0: 0,
        y1: H + 2.4,
        hex: p.trim,
        mats: { f: M.PLASTER, l: blind, r: blind, b: M.WIN_SMALL },
        bay: 2.4,
        floorH: fh,
        edge: { kind: 'plain', h: 0.3 },
        deck: 'none',
      });
      p.set = set;
      p.far = [
        { ...q, ...m, y0: 0, y1: H },
        { ...q, ...st, z1: q.z1 - p.dep, y0: 0, y1: H + 2.4 },
      ];
      p.tank = r.chance(0.55);
      return p;
    },
    (mb, b, p, r, lod) => {
      // open stairwell towards the street: slab, parapet and a flight on every storey
      const { q, s, st, gh, H, fh, n, main: e, dep, hexR } = p,
        a = st.x0 + 0.03,
        c = st.x1 - 0.03,
        z0 = q.z1 - dep,
        z1 = q.z1 - 0.08,
        w = c - a,
        ys = [...levels(gh, n - 1, fh), H],
        zr = z1 - (p.set ? 0.96 : 0);
      if (lod < 2) {
        // the stair roof steps back with the top storey
        ys.forEach((y, i) => {
          if (i === n - 1) {
            mb.use(0xe3e6e6, M.CONCRETE).box(a, y + 2.28, z0, c, y + 2.4, zr, 'yYZxX');
            return;
          }
          mb.use(0xe3e6e6, M.CONCRETE).box(a, y - 0.16, z1 - 1.15, c, y, z1, 'yYZxXz');
          if (!lod) mb.box(a, y - 0.16, z0, c, y, z0 + 0.95, 'yYZxX');
          railing(
            mb,
            p.left
              ? [
                  [a + 0.06, z1 - 1.1],
                  [a + 0.06, z1 - 0.06],
                  [c - 0.06, z1 - 0.06],
                ]
              : [
                  [a + 0.06, z1 - 0.06],
                  [c - 0.06, z1 - 0.06],
                  [c - 0.06, z1 - 1.1],
                ],
            y,
            { kind: p.rail, hex: hexR, step: 0.2 },
            lod,
          );
        });
        let y = 0;
        for (const [i, t] of ys.slice(0, -1).entries()) {
          const k = i % 2 ? c - w * 0.25 : a + w * 0.25;
          mb.use(mixHex(hexR, 0xffffff, 0.25), M.PLAIN);
          if (!lod) {
            beam(mb, [k, y + 0.02, z1 - 1.2], [k, t - 0.12, z0 + 0.95], w * 0.44, 0.16, false);
            const m = 9;
            if (i < 3)
              for (let j = 1; j < m; j++) {
                const zz = lp(z1 - 1.2, z0 + 0.95, j / m),
                  yy = lp(y, t - 0.1, j / m);
                mb.box(k - w * 0.2, yy + 0.1, zz - 0.12, k + w * 0.2, yy + 0.17, zz + 0.12, 'YZ');
              }
            beam(
              mb.use(hexR, M.PLAIN),
              [k + w * 0.2, y + 1, z1 - 1.2],
              [k + w * 0.2, t + 0.85, z0 + 0.95],
              0.05,
              0.05,
              false,
            );
          }
          y = t;
        }
        if (!lod) {
          mb.use(hexR, M.PLAIN);
          const X = p.left ? a : c - 0.12;
          mb.box(X, 0, z1 - 0.15, X + 0.12, ys[0] - 0.16, z1 - 0.03, 'xXzZ');
          mb.box(X, H - fh + (p.set ? 0 : 1.1), zr - 0.15, X + 0.12, H + 2.28, zr - 0.03, 'xXzZ');
          door(mb, (a + c) / 2, 0, z0, 0.9, 2.05, { kind: 'flat', lamp: true }, lod);
        }
        onWall(mb, st.x0, z0, st.x1, z0, (L) => {
          if (!lod) {
            for (const [i, t] of ys.slice(0, -1).entries())
              if (i < 5) {
                door(mb, L / 2, t, 0, 0.85, 2, { kind: 'flat', hex: 0x9fb4c4 }, lod);
              }
          }
        });
      }
      const L = wx(e),
        nf = Math.round((e.y1 - gh) / fh),
        k = r.i(0, 2);
      ledges(mb, e, 'f', [gh - 0.2], 0.24, 0.24, p.trim, M.CONCRETE, lod);
      if (k === 0) ledges(mb, e, 'f', levels(gh + fh, nf - 1, fh, -0.08), 0.14, 0.14, p.trim, M.CONCRETE, lod);
      if (k === 1)
        onSide(mb, e, 'f', (l) => {
          piers(
            mb,
            l,
            gh + 0.06,
            e.y1,
            bays(l, p.bay),
            { every: Math.max(1, bays(l, p.bay)), w: 0.28, d: 0.16, hex: p.trim, mat: M.TILE_SMALL },
            lod,
          );
        });
      onSide(mb, e, 'f', (l) => {
        rescue(mb, l, bays(l, p.bay), gh, nf, fh, lod);
        const ac = r.chance(0.5 - b.int * 0.4);
        acColumn(
          mb,
          p.left ? l - 0.72 : 0.72,
          0,
          gh + 0.45,
          nf,
          fh,
          { skip: 0.3, side: p.left ? 1 : -1 },
          r,
          ac && k !== 1 && l > 3 ? lod : 2,
        );
      });
      blade(
        mb,
        b,
        p.left ? e.x0 + 0.25 : e.x1 - 0.25,
        gh + 0.35,
        Math.min(e.y1 - 0.2, gh + 14),
        q.z1,
        0.17,
        r.pick(['food', 'fun', 'shop', 'clinic']),
        r,
        lod,
      );
      if (p.tank)
        at(mb, 0, 0, 0, 0, () =>
          tank(mb, (st.x0 + st.x1) / 2, (q.z0 + z0) / 2, H + 2.4, Math.min(wx(st) - 0.4, 2), lod),
        );
      if (r.chance(0.3) && L > 3.6) roofName(mb, e, (e.x0 + e.x1) / 2, L - 1.4, { group: 'shop' }, r, lod);
      else r.uint();
    },
  ),

  arch(
    {
      id: 'cbo_fins',
      zh: '竖肋陶板办公楼',
      w: [17, 130],
      d: [16, 110],
      floors: [9, 20],
      floorH: 3.9,
      int: [0.35, 1],
      zones: { CBD: 0.9, COMMERCIAL: 0.4, CIVIC: 0.25, MIXED: 0.15 },
    },
    (b, r) => {
      const p = start(b, r, [0xd98b66, 0xc98468, 0xf0ece2, 0xe9ecee, 0xd9c7ae, 0xc3ccd4, 0xe2a77a, 0x9fb4c4], {
          maxW: b.w > 85 ? 88 : 60,
          maxD: 34,
          front: [1, 2.6],
          back: [1.2, 3],
          gap: [0.8, 1.4],
          gh: [5, 5.6],
        }),
        { q, s, gh, H, fh } = p,
        W = wx(q);
      p.fac = FAR.FINS;
      p.stone = r.pick([...STONE, 0x8b99a8]);
      p.step = r.pick([1, 1.3, 1.7]);
      p.dd = r.f(0.3, 0.55);
      p.over = r.f(1.4, 3.2);
      p.glass = r.pick(GLASS);
      p.want = { lift: false, service: true, grand: true, ramp: W > 26 && s.H < 0.3 };
      p.stairB = false;
      p.c.hex = p.stone;
      p.c.mat = M.STONE;
      p.seg = r.pick([0, 3, 4, 5]);
      p.side = r.pick(['l', 'r', 'r']);
      const cw = cl(W * r.f(0.12, 0.2), 2.8, 7),
        o = p.dd + 0.05,
        body = inset(q, o, o, 0, o),
        mats = { f: M.CURTAIN_GRID, l: M.CURTAIN_GRID, r: M.CURTAIN_GRID, b: M.WIN_RIBBON };
      if (p.side === 'l') body.x0 = q.x0 + cw;
      else body.x1 = q.x1 - cw;
      const core = {
        x0: p.side === 'l' ? q.x0 : body.x1,
        x1: p.side === 'l' ? body.x0 : q.x1,
        z0: q.z0 + dz(q) * r.f(0, 0.3),
        z1: q.z1 - r.pick([0, 0, 1.5]),
        y0: 0,
        y1: H + r.f(3, 5.5),
        mats: M.STONE,
        hex: p.stone,
        edge: { kind: 'plain', h: 0.5 },
        deck: 'none',
      };
      p.body = body;
      p.freeSide = 'lr';
      p.boxes = [
        gbox(
          p,
          { ...body, z1: body.z1 - r.pick([0, 1.5, 2.2]) },
          { ...gsides(s, r.chance(0.55) ? 'lobby' : 'mix', 'hall') },
        ),
        {
          ...body,
          y0: gh,
          y1: H,
          mats,
          hex: p.glass,
          bay: p.step * 2,
          floorH: fh,
          edge: { kind: 'plain', h: 0.8, hex: p.stone },
          deck: 'plant',
        },
        core,
      ];
      p.core = core;
      p.far = [
        { ...inset(q, 0, 0, 0, 0), ...(p.side === 'l' ? { x0: body.x0 } : { x1: body.x1 }), y0: 0, y1: H + 1 },
        core,
      ];
      return p;
    },
    (mb, b, p, r, lod) => {
      const { s, gh, H, fh, body, core, step, dd, seg, wall } = p,
        R = p.side === 'l' ? 'fr' : 'lf',
        y1 = H + p.over;
      soffit(mb, p.boxes[1], p.boxes[0], 0xe9ecee, lod);
      const k = Math.max(1, lod ? Math.round(3 / step) : 1);
      for (const f of R)
        onSide(mb, body, f, (L) => {
          if (lod > 1) return;
          const n = Math.max(2, Math.round(L / (step * k)));
          mb.use(wall, M.TILE_SMALL);
          for (let i = 0; i <= n; i++) {
            const x = cl((L * i) / n, 0.1, L - 0.1);
            mb.box(x - (lod ? 0.14 : 0.09), gh + 0.35, 0, x + (lod ? 0.14 : 0.09), y1, dd, 'xXyYZ');
          }
          for (const y of [H + 0.9, y1 - 0.18]) mb.box(0.2, y, 0.05, L - 0.2, y + 0.14, dd - 0.06, 'yYzZ');
        });
      ledges(mb, body, R, [gh + 0.02], 0.3, dd - 0.05, p.stone, M.STONE, lod);
      if (seg)
        ledges(
          mb,
          body,
          R,
          levels(gh + seg * fh, Math.floor((p.n - 2) / seg), seg * fh, -0.2),
          0.4,
          dd + 0.1,
          p.stone,
          M.STONE,
          lod,
        );
      onSide(mb, core, 'f', (L) => {
        glassStrip(
          mb,
          L * 0.5 - 0.5,
          L * 0.5 + 0.5,
          gh + 0.5,
          core.y1 - 3.4,
          fh,
          0x9cc7ea,
          0x8b99a8,
          r.chance(0.6) ? lod : 2,
        );
        const w = Math.min(L * 0.8, 5);
        mb.sign('h', signSlot('h', 'office', r), L / 2, core.y1 - 1.6, 0.05, w);
      });
    },
  ),

  arch(
    {
      id: 'cbo_grid',
      zh: '七十年代混凝土格栅楼',
      w: [18, 130],
      d: [16, 110],
      floors: [6, 14],
      floorH: 3.7,
      int: [0, 0.9],
      zones: { CBD: 0.6, CIVIC: 0.6, COMMERCIAL: 0.3, MIXED: 0.4 },
    },
    (b, r) => {
      const p = start(b, r, [0xe3e3dc, 0xd9d6cb, 0xe9ddc8, 0xd3d6d6, 0xeae4d8, 0xdcc9b2, 0xc9d2d2], {
          maxW: b.w > 95 ? 90 : 66,
          maxD: 22,
          front: [0.7, 2],
          back: [1.2, 3],
          gap: [0.5, 1.2],
          gh: [4.4, 5],
        }),
        { q, s, gh, H, n, fh } = p,
        W = wx(q);
      p.fac = FAR.PUNCHED;
      p.d = r.f(0.45, 0.85);
      p.bay = r.pick([2, 2.8, 3.6, 5]);
      p.t = r.f(0.22, 0.42);
      p.v = r.i(0, 2);
      p.R = rich(s);
      p.under = r.pick([M.WIN_RIBBON, M.CURTAIN_WARM, M.WIN_RIBBON]);
      p.want.bank = r.chance(0.25);
      p.c.hex = p.wall;
      p.c.mat = M.CONCRETE;
      p.want.ramp = W > 40 && s.H < 0.3;
      const L = p.R.includes('l') ? p.d : 0,
        Rr = p.R.includes('r') ? p.d : 0,
        body = inset(q, p.d, Rr, 0, L),
        rec = dz(q) > 13 && s.H < 0.3 ? r.pick([0, 2.4, 3.2]) : 0,
        mats = { f: p.under, l: L ? p.under : M.CONCRETE, r: Rr ? p.under : M.CONCRETE, b: M.WIN_RIBBON };
      p.body = body;
      p.rec = rec;
      p.glass = mixHex(p.wall, 0x8b99a8, 0.12);
      p.boxes = [
        gbox(
          p,
          inset(q, p.d + rec, Rr + (rec ? Math.min(rec, W * 0.06) : 0), 0, L + (rec ? Math.min(rec, W * 0.06) : 0)),
          gsides(s, 'mix', 'hall'),
        ),
        {
          ...body,
          y0: gh,
          y1: H,
          mats,
          hex: p.glass,
          bay: p.bay,
          floorH: fh,
          edge: { kind: 'plain', h: 1.1, hex: p.wall, mat: M.CONCRETE },
          deck: 'plant',
        },
      ];
      if (p.v === 0 && W > 22) {
        const cw = cl(W * 0.16, 4, 8),
          x = q.x0 + (W - cw) * r.f(0.1, 0.9),
          c = {
            x0: x,
            x1: x + cw,
            z0: q.z0 + 0.6,
            z1: q.z0 + Math.min(dz(q) * 0.55, 9),
            y0: H,
            y1: H + 6,
            hex: p.wall,
            mats: M.CONCRETE,
            edge: { kind: 'plain', h: 0.4 },
            deck: 'none',
          };
        p.boxes.push(c);
      } else p.boxes.push(penthouse(r, body, H, p.wall));
      return p;
    },
    (mb, b, p, r, lod) => {
      const { gh, H, n, fh, body, wall, R, s } = p;
      soffit(mb, p.boxes[1], p.boxes[0], 0xd9dcdc, lod);
      const o = { d: p.d, t: p.t, h: r.pick([0.25, 0.4, 1.1]), hex: wall };
      if (p.rec) {
        const m = Math.max(2, Math.round(wx(p.q) / 7.2));
        for (let i = 0; i <= m; i++)
          column2(mb, cl(lp(p.q.x0, p.q.x1, i / m), body.x0 + 0.5, body.x1 - 0.5), body.z1 - 0.45, gh, 0.8, wall, lod);
      }
      for (const f of R)
        onSide(mb, body, f, (L) => {
          const nb = bays(L, p.bay);
          grid(mb, L, gh, n - 1, fh, nb, o, lod);
          if (f === 'f') rescue(mb, L, nb, gh, n - 1, fh, lod);
        });
      ledges(mb, body, R, [H + 0.02], 1.02, p.d + 0.12, wall, M.CONCRETE, lod);
      if (r.chance(0.6))
        fasciaSign(
          mb,
          lp(body.x0, body.x1, r.pick([0.2, 0.5, 0.8])),
          H + 0.1,
          body.z1 + p.d + 0.12,
          cl(wx(body) * 0.16, 3, 6),
          0.85,
          { group: 'office' },
          r,
          lod,
        );
      else r.uint();
      const bn = r.next();
      if (bn < 0.35 && wx(body) > 26)
        onSide(mb, body, 'f', (L) => {
          const X = Math.max(1, Math.floor(bays(L, p.bay) * 0.2));
          banner(
            mb,
            ((X + 0.5) * L) / bays(L, p.bay),
            H - 1.2,
            p.d + 0.05,
            1.6,
            { group: 'office', vertical: true },
            r,
            lod,
          );
        });
    },
  ),

  arch(
    {
      id: 'cbo_complex',
      zh: '中庭办公群',
      w: [40, 130],
      d: [34, 110],
      floors: [7, 14],
      floorH: 3.8,
      int: [0, 1],
      zones: { CBD: 0.9, CIVIC: 0.7, COMMERCIAL: 0.35 },
    },
    (b, r) => {
      const p = start(b, r, [...LIGHT, ...GLASS.slice(0, 5), 0xd98b66, 0xe2a77a], {
          maxW: 96,
          maxD: 60,
          front: [3, 7],
          back: [1.5, 3],
          gap: [1, 2.4],
          gh: [4.8, 5.4],
        }),
        { q, s, gh, n, fh } = p,
        W = wx(q),
        D = dz(q),
        v = r.i(0, 2),
        glassy = ((p.wall >> 16) & 255) < 0xb8,
        mat = glassy
          ? r.pick([M.CURTAIN_GRID, M.CURTAIN_BLUE])
          : r.pick([M.WIN_RIBBON, M.WIN_PUNCHED, M.WIN_RIBBON, M.CURTAIN_WARM]),
        h = (k) => gh + (k - 1) * fh;
      p.fac = glassy ? FAR.CURTAIN : mat === M.WIN_PUNCHED ? FAR.PUNCHED : FAR.RIBBON;
      p.v = v;
      p.mat = mat;
      p.bay = r.pick([2.4, 3, 3.6]);
      p.wall2 = r.chance(0.5) ? p.wall : mixHex(p.wall, r.pick([0xffffff, 0x8b99a8, 0xc8705a]), 0.35);
      p.glass = r.pick(GLASS.slice(0, 5));
      p.style = r.i(0, 2);
      p.stairB = false;
      p.freeSide = 'lr';
      p.want = { lift: false, service: true, grand: true, ramp: s.H < 0.3, groups: ['food', 'food', 'shop', 'clinic'] };
      p.trim = mixHex(p.wall, 0xffffff, 0.5);
      const low = Math.max(4, n - r.i(1, 4)),
        M1 = { f: mat, l: mat, r: mat, b: mat },
        ed = { kind: r.pick(['coping', 'rail', 'plain']), h: 1 },
        L = [],
        wing = (q2, k, hex, g, o = {}) => {
          g = {
            ...(s.sl && q2.x0 === q.x0 ? { l: 'mix' } : {}),
            ...(s.sr && q2.x1 === q.x1 ? { r: 'mix' } : {}),
            ...g,
          };
          const e = { ...q2, y0: gh, y1: h(k), mats: M1, hex, bay: p.bay, floorH: fh, edge: ed, deck: 'plant', ...o };
          L.push(gbox(p, q2, { f: 'mix', l: 'hall', r: 'hall', b: 'serv', ...g }), e);
          return e;
        },
        hall = (q2, k) => {
          const y1 = h(k) - 0.4;
          const e = {
            ...q2,
            y0: 0,
            y1,
            mats: { f: M.CURTAIN_BLUE, l: M.CURTAIN_BLUE, r: M.CURTAIN_BLUE, b: M.CURTAIN_GRID },
            hex: p.glass,
            bay: 3,
            floorH: fh,
            edge: { kind: 'plain', h: 0.4, hex: 0xe9ecee },
            deck: 'none',
          };
          L.push(e);
          return e;
        };
      if (v === 0) {
        const a = W * r.f(0.32, 0.4),
          c = W * r.f(0.32, 0.4),
          t = D * r.f(0.6, 1),
          l = r.chance(0.5),
          A = { ...q, x1: q.x0 + a },
          C = { ...q, x0: q.x1 - c };
        if (l) A.z0 = q.z1 - t;
        else C.z0 = q.z1 - t;
        p.wings = [wing(A, l ? low : n, p.wall), wing(C, l ? n : low, p.wall2)];
        p.hall = hall(
          { x0: A.x1, x1: C.x0, z0: Math.max(A.z0, C.z0) + 1, z1: q.z1 - r.f(3, 7) },
          Math.max(3, low - r.i(1, 3)),
        );
        const S = l ? A : C;
        p.court = { x0: S.x0, x1: S.x1, z0: q.z0, z1: S.z0 };
      } else if (v === 1) {
        const t = cl(D * 0.5, 14, 26),
          w = cl(W * 0.36, 13, 26),
          l = r.chance(0.5);
        p.wings = [
          wing({ ...q, z1: q.z0 + t }, n, p.wall),
          wing({ ...q, z0: q.z0 + t, x0: l ? q.x0 : q.x1 - w, x1: l ? q.x0 + w : q.x1 }, low, p.wall2),
        ];
        p.hall = hall(
          {
            x0: l ? q.x0 + w : q.x1 - w - Math.min(16, (W - w) * 0.6),
            x1: l ? q.x0 + w + Math.min(16, (W - w) * 0.6) : q.x1 - w,
            z0: q.z0 + t,
            z1: q.z0 + t + (D - t) * 0.62,
          },
          3,
        );
        p.court = { x0: l ? p.hall.x1 : q.x0, x1: l ? q.x1 : p.hall.x0, z0: q.z0 + t + 2.5, z1: q.z1 };
      } else {
        const t = cl(D * 0.4, 13, 22),
          w = cl(W * 0.26, 11, 20);
        p.wings = [
          wing({ ...q, z1: q.z0 + t }, n, p.wall),
          wing({ ...q, z0: q.z0 + t, x1: q.x0 + w }, low, p.wall2),
          wing({ ...q, z0: q.z0 + t, x0: q.x1 - w }, low, p.wall2),
        ];
        p.hall = hall(
          { x0: q.x0 + w + 2.5, x1: q.x1 - w - 2.5, z0: q.z0 + t, z1: q.z0 + t + Math.min(9, (D - t) * 0.4) },
          2,
        );
        p.court = { x0: q.x0 + w, x1: q.x1 - w, z0: p.hall.z1 + 4.5, z1: q.z1 };
      }
      const big = p.wings[0].y1 >= p.wings[1].y1 ? p.wings[0] : p.wings[1];
      L.push(penthouse(r, big, big.y1, p.trim, { mats: M.LOUVER }));
      p.boxes = L;
      p.H = big.y1;
      p.far = p.wings.map((e) => ({ ...e, y0: 0 }));
      if (p.far.length < 3) p.far.push(p.hall);
      return p;
    },
    (mb, b, p, r, lod) => {
      const { gh, fh, hall } = p,
        st = p.style;
      court(mb, p.court, r, lod);
      for (const e of p.wings) {
        const nf = Math.round((e.y1 - gh) / fh),
          hidden = p.v === 0 ? '' : e === p.wings[0] ? 'f' : '',
          big = e.walls.filter((w) => w.x1 - w.x0 > 2 || w.z1 !== w.z0);
        for (const w of big)
          onWall(mb, w.x0, w.z0, w.x1, w.z1, (L) => {
            if (L < 3 || w.y1 - w.y0 < fh * 1.5 || (w.y0 > gh + 0.1 && false)) return;
            const y0 = w.y0,
              k = Math.round((w.y1 - y0) / fh);
            if (Math.abs(w.y1 - e.y1) > 0.1) return;
            if (st === 0) {
              mb.use(p.trim, M.CONCRETE);
              if (lod < 2)
                for (let i = lod ? 0 : 0; i < k; i++)
                  mb.box(0.04, y0 + i * fh - 0.08 + (i ? 0 : 0.1), 0, L - 0.04, y0 + i * fh + 0.1, 0.24, 'yYZxX');
            }
            if (st === 1)
              piers(
                mb,
                L,
                y0 + 0.02,
                w.y1 - 0.02,
                bays(L, p.bay),
                { every: bays(L, p.bay) > 8 ? 2 : 1, w: 0.4, d: 0.22, hex: p.trim, mat: M.TILE_SMALL, faces: 'xXZyY' },
                lod,
              );
            if (st === 2 && w.side === 'f') portal(mb, L, y0 + 0.05, w.y1 - 0.05, 1, 0.5, p.trim, lod);
          });
        void nf;
        void hidden;
      }
      const hw = wx(hall),
        m = (hall.x0 + hall.x1) / 2;
      if (hw > 4)
        onSide(mb, hall, 'f', (L) => {
          if (lod < 2)
            awning(
              mb,
              Math.max(0.4, L / 2 - 6),
              Math.min(L - 0.4, L / 2 + 6),
              3.7,
              0,
              { kind: 'glass', depth: 2.6, rods: true },
              lod,
            );
          if (!lod) {
            sash2(mb, L / 2 - 1.9, L / 2 + 1.9, 2.5, p.c.accent);
            mb.sign('h', signSlot('h', 'office', new Rng(b.seed)), L / 2, 5.4, 0.08, Math.min(6, L * 0.6));
          }
        });
      void m;
      fasciaSign(
        mb,
        lp(p.wings[0].x0, p.wings[0].x1, 0.5),
        p.wings[0].y1 - 1.7,
        p.wings[0].z1 + 0.26,
        5,
        1.25,
        { group: 'office', d: 0.2 },
        r,
        p.v === 0 && st !== 2 ? lod : 2,
      );
    },
  ),

  arch(
    {
      id: 'cbo_stack',
      zh: '错叠绿台楼',
      w: [20, 130],
      d: [18, 110],
      floors: [7, 16],
      floorH: 3.8,
      int: [0.4, 1],
      zones: { CBD: 0.7, COMMERCIAL: 0.45, MIXED: 0.25, CIVIC: 0.35 },
    },
    (b, r) => {
      const p = start(b, r, [...GLASS, ...LIGHT], {
          maxW: b.w > 85 ? 92 : 60,
          maxD: b.d > 80 ? 48 : 38,
          front: [0.8, 2.4],
          back: [1.2, 2.8],
          gap: [0.6, 1.4],
          gh: [4.8, 5.4],
        }),
        { q, s, gh, n, fh } = p,
        W = wx(q),
        D = dz(q),
        k = n > 10 ? r.i(3, 4) : 3,
        up = n - 1;
      p.fac = FAR.CURTAIN;
      p.trim = r.pick([0xf4f1ea, 0xe9ecee, 0xd9c7ae, 0x8b99a8]);
      p.want.grand = true;
      p.want.lift = false;
      p.want.ramp = W > 26 && s.H < 0.3;
      p.stairB = false;
      p.c.hex = p.trim;
      p.c.mat = M.METAL_PANEL;
      p.blocks = [];
      const cuts = Array.from({ length: k }, () => r.f(0.8, 1.25)),
        sum = cuts.reduce((a, c) => a + c, 0),
        mA = r.pick([M.CURTAIN_GRID, M.CURTAIN_BLUE, M.CURTAIN_FINS]),
        mB = r.pick([M.CURTAIN_WARM, M.WIN_RIBBON, mA]);
      let f = 0,
        acc = 0,
        prev = null;
      const mx = cl(W * 0.13, 1.5, 6),
        mzz = cl(D * 0.16, 1.4, 5);
      p.boxes = [gbox(p, inset(q, r.f(0.6, 2), 0.6, 0.01, 0.6), gsides(s, r.chance(0.5) ? 'lobby' : 'mix', 'hall'))];
      for (let i = 0; i < k; i++) {
        acc += cuts[i];
        const e = i === k - 1 ? up : Math.max(f + 1, Math.round((up * acc) / sum)),
          odd = i % 2,
          ins = [i === 0 ? r.f(0, 0.4) : r.f(0, mzz) * (odd ? 1 : 0.35), r.f(0, mx), 0, r.f(0, mx)];
        if (prev && Math.abs(ins[0] - prev[0]) < 0.9) ins[0] = prev[0] > mzz * 0.5 ? 0 : prev[0] + 1.1;
        if (prev)
          for (const j of [1, 3])
            if (Math.abs(ins[j] - prev[j]) < 0.8) ins[j] = prev[j] + (prev[j] > 0.9 ? -0.85 : 0.85);
        if (i === k - 1 && ins[0] < 0.4) ins[0] = prev[0] > 1.4 ? 0.4 : prev[0] + 1.05;
        if (!i) for (const j of [1, 3]) if (ins[j] > 0.3 && ins[j] < 1.2) ins[j] = 0.25;
        prev = ins;
        const hexB = odd ? mixHex(p.wall, p.trim, 0.5) : p.wall,
          m = odd ? mB : mA;
        if (e <= f) continue;
        const B = {
          ...inset(q, ...ins),
          y0: gh + f * fh,
          y1: gh + e * fh,
          mats: { f: m, l: m, r: m, b: M.WIN_RIBBON },
          hex: hexB,
          bay: odd ? 3 : 2.4,
          floorH: fh,
          edge: { kind: 'rail', rail: 'glass' },
          deck: i === k - 1 ? 'plant' : 'green',
        };
        p.blocks.push(B);
        p.boxes.push(B);
        f = e;
      }
      const top = p.blocks[p.blocks.length - 1];
      top.edge = { kind: 'louver', h: 2, hex: p.trim };
      p.H = top.y1;
      p.far = [...p.blocks].slice(0, 3).map((e, i) => (i ? e : { ...e, y0: 0 }));
      if (p.blocks.length > 3) p.far[2] = { ...p.far[2], y1: top.y1 };
      p.stairB = false;
      p.freeSide = 'lr';
      return p;
    },
    (mb, b, p, r, lod) => {
      const { fh, trim } = p;
      p.blocks.forEach((e, i) => {
        soffit(mb, e, i ? p.blocks[i - 1] : p.boxes[0], mixHex(trim, 0xffffff, 0.3), lod);
        const P = [
          [e.x0, e.z0 + 0.05],
          [e.x0, e.z1],
          [e.x1, e.z1],
          [e.x1, e.z0 + 0.05],
        ];
        ledges(mb, P, '', [e.y0 + 0.02], 0.45, 0.16, trim, M.METAL_PANEL, lod);
        ledges(mb, P, '', [e.y1 - 0.5], 0.4, 0.16, trim, M.METAL_PANEL, lod);
        const nf = Math.round((e.y1 - e.y0) / fh);
        const u = p.blocks[i - 1];
        if (i % 2 && e.x0 > u.x0 && e.x1 < u.x1)
          onSide(mb, e, 'f', (L) =>
            piers(mb, L, e.y0 + 0.5, e.y1 - 0.52, bays(L, 3), { w: 0.25, d: 0.12, hex: trim, ends: false }, lod),
          );
        if (!i) onSide(mb, e, 'f', (L) => rescue(mb, L, bays(L, 2.4), e.y0, nf, fh, lod));
      });
      const m = Math.max(2, Math.round(wx(p.q) / 8)),
        g = p.boxes[0],
        e = p.blocks[0];
      if (e.z1 - g.z1 > 0.9)
        for (let i = 0; i <= m; i++)
          column2(mb, cl(lp(g.x0, g.x1, i / m), g.x0 + 0.4, g.x1 - 0.4), e.z1 - 0.35, p.gh, 0.44, trim, lod, true);
    },
  ),

  arch(
    {
      id: 'cbo_brick',
      zh: '昭和砖造洋行',
      w: [7.5, 34],
      d: [12, 42],
      floors: [4, 8],
      floorH: 3.6,
      int: [0, 0.9],
      zones: { MIXED: 0.7, COMMERCIAL: 0.6, CBD: 0.35, CIVIC: 0.35 },
    },
    (b, r) => {
      const p = start(b, r, [...BRICK, 0xa86a58, 0xc98f6a, 0xb9785a, 0xd9b894], {
          maxW: 30,
          maxD: 26,
          front: [0.5, 1.4],
          back: [1, 3],
        }),
        { q, s, gh, H, fh } = p,
        W = wx(q);
      p.fac = FAR.PUNCHED;
      p.trim = r.pick([0xf0e9da, 0xe6dcc8, 0xd9d6cb]);
      p.v = r.i(0, 3);
      p.bay = r.pick([2.6, 3, 3.4]);
      p.win = r.pick([M.WIN_ARCH, M.WIN_LOFT, M.WIN_BAND_BRICK, M.WIN_ARCH]);
      p.c.hex = r.chance(0.6) ? p.trim : mixHex(p.wall, p.trim, 0.3);
      p.c.mat = M.STONE;
      p.c.frame = r.pick([0x55687c, 0x5f7a70, 0x7d6248]);
      p.want.groups = ['shop', 'food', 'food', 'old', 'office'];
      p.esc = r.chance(0.4) && s.fz > 0.9;
      const mats = wsides(s, p.win, p.win, M.BRICK, r.pick([M.WIN_LOFT, M.WIN_BAND_BRICK])),
        body = { hex: p.wall, mats, bay: p.bay, floorH: fh, deck: 'plant' };
      p.boxes = [gbox(p, q, gsides(s))];
      const crown = r.pick(['cornice', 'crown', 'crenel', 'cornice']);
      if (p.v === 0 && W > 13) {
        const tw = cl(W * 0.24, 3.6, 6),
          l = s.sl || (!s.sr && r.chance(0.5)),
          T = { ...q, z1: q.z1 + 0.3, z0: q.z1 - tw, y0: gh, y1: H + fh * 1.2 };
        if (l) T.x1 = q.x0 + tw;
        else T.x0 = q.x1 - tw;
        p.tower = {
          ...body,
          ...T,
          mats: { f: p.win, l: s.sl || s.gl > 2 ? p.win : M.BRICK, r: s.sr || s.gr > 2 ? p.win : M.BRICK, b: M.BRICK },
          bay: tw / 2,
          edge: false,
          deck: 'none',
        };
        const A = { ...body, ...q, y0: gh, y1: H, edge: { kind: 'cornice', h: 1, hex: p.trim } };
        if (l) A.x0 = T.x1;
        else A.x1 = T.x0;
        const C = { ...body, ...A, x0: l ? q.x0 : T.x0, x1: l ? T.x1 : q.x1, z1: T.z0, edge: A.edge };
        p.boxes.push(A, p.tower, C);
        p.main = A;
        p.far = [{ ...q, y0: 0, y1: H }, { ...p.tower }];
        p.dome = r.chance(0.5);
      } else if (p.v === 1) {
        p.main = { ...body, ...q, y0: gh, y1: H - fh, edge: false, deck: 'none' };
        p.boxes.push(p.main);
        p.mans = r.pick([0x5f6f88, 0x4f6a72, 0x6f9a94, 0x7a6a78]);
        p.solid = (mb, lod) =>
          mansard(
            mb,
            q.x0,
            q.z0,
            q.x1,
            q.z1,
            H - fh,
            { h: 3, inset: 1, hex: p.mans, dormers: rich(s), wall: p.trim },
            lod,
          );
        p.far = [
          { ...q, y0: 0, y1: H - fh },
          { ...inset(q, 0.6), y0: H - fh, y1: H - fh + 3 },
        ];
        p.H = H - fh;
      } else {
        p.main = {
          ...body,
          ...q,
          y0: gh,
          y1: H,
          edge: {
            kind: crown,
            h: 1.1,
            hex: crown === 'cornice' ? p.trim : p.wall,
            mat: crown === 'cornice' ? M.PLASTER : M.BRICK,
          },
        };
        p.boxes.push(p.main);
        p.tank = r.chance(0.6);
      }
      return p;
    },
    (mb, b, p, r, lod) => {
      const { q, s, gh, fh, main: e, trim } = p,
        R = p.tower ? 'f' : rich(s),
        nf = Math.round((e.y1 - gh) / fh),
        st = r.i(0, 2),
        key = r.chance(0.7);
      ledges(mb, e, R, [gh - 0.05], 0.28, 0.22, trim, M.STONE, lod);
      if (nf > 2) ledges(mb, e, R, [gh + (nf - 1) * fh - 0.12], 0.22, 0.18, trim, M.STONE, lod);
      if (st === 0) ledges(mb, e, R, levels(gh + fh, nf - 2, fh, -0.08), 0.12, 0.08, trim, M.STONE, lod ? 2 : 0);
      const walls = [...R].map((f) => [e, f]);
      if (p.tower) walls.push([p.tower, 'f']);
      for (const [q2, f] of walls)
        onSide(mb, q2, f, (L) => {
          const nb = bays(L, q2.bay),
            w = Math.min((L / nb) * (p.win === M.WIN_ARCH ? 0.46 : 0.8), p.win === M.WIN_ARCH ? 1.7 : 9) / 2 + 0.12;
          if (st > 0 || p.win === M.WIN_LOFT)
            piers(
              mb,
              L,
              gh + 0.24,
              q2.y1 - 0.6,
              nb,
              {
                every: st === 2 && nb > 4 ? 2 : 1,
                w: Math.min(0.42, (L / nb) * 0.15),
                d: 0.16,
                hex: mixHex(p.wall, trim, st === 2 ? 0.8 : 0.06),
                mat: M.BRICK,
                faces: lod ? 'xXZ' : 'xXZY',
              },
              lod,
            );
          if (lod) return;
          const k = Math.round((q2.y1 - gh) / fh);
          mb.use(trim, M.STONE);
          if (p.win !== M.WIN_BAND_BRICK)
            for (let j = 0; j < k; j++)
              for (let i = 0; i < nb; i++) {
                const x = ((i + 0.5) * L) / nb,
                  y = gh + (j * (q2.y1 - gh)) / k;
                mb.box(
                  x - w,
                  y + fh * 0.12 + (p.win === M.WIN_ARCH ? fh * 0.08 : -0.02),
                  0,
                  x + w,
                  y + fh * 0.235 - (p.win === M.WIN_ARCH ? 0 : 0.35),
                  0.13,
                  'YZ',
                );
                if (key && p.win === M.WIN_ARCH)
                  mb.box(x - 0.12, y + fh * 0.84, 0, x + 0.12, y + fh * 0.94, 0.12, 'xXyZ');
              }
        });
      if (p.tower) {
        const T = p.tower,
          m = (T.x0 + T.x1) / 2,
          zc = (T.z0 + T.z1) / 2,
          w = wx(T);
        ledges(mb, T, 'lfrb', [T.y1 - 0.3], 0.3, 0.3, trim, M.STONE, lod);
        if (p.dome) {
          mb.use(trim, M.STONE).cyl(m, T.y1, zc, w * 0.42, 0.9, lod ? 8 : 16, { cap: false });
          mb.use(0x6f9a94, M.ROOF_METAL).sphere(m, T.y1 + 0.9, zc, w * 0.45, lod ? 8 : 16, lod ? 3 : 6, {
            half: true,
            sy: 1.05,
          });
          if (!lod) mb.use(0xd9b45c, M.PLAIN).cyl(m, T.y1 + 0.85 + w * 0.47, zc, 0.12, 1.5, 6, { r1: 0.02 });
        } else mb.use(0x5f6f88, M.ROOF_SHINGLE).hip(T.x0, T.z0, T.x1, T.z1, T.y1, w * 0.7, { over: 0.35 });
        onSide(mb, T, 'f', (L) => {
          if (lod) return;
          mb.use(trim, M.STONE);
          disc(mb, L / 2, T.y1 - 1.4, 0.05, 0.75, 18);
          mb.use(0xf7f3e6, M.EMISSIVE, 60);
          disc(mb, L / 2, T.y1 - 1.4, 0.08, 0.62, 18);
          mb.use(0x4a5a74, M.PLAIN).box(L / 2 - 0.03, T.y1 - 1.4, 0.11, L / 2 + 0.03, T.y1 - 0.9, 0.11, 'Z');
          mb.box(L / 2, T.y1 - 1.43, 0.135, L / 2 + 0.36, T.y1 - 1.37, 0.135, 'Z');
        });
      }
      if (p.esc && wx(e) > 9 && !p.tower)
        fireEscape(
          mb,
          e.x1 - 5,
          e.z1 + 0.2,
          gh + fh,
          nf - 1,
          fh,
          { w: 4.2, depth: Math.min(1.1, s.fz + 0.3), hex: 0x55657e },
          lod,
        );
      else
        blade(
          mb,
          b,
          p.tower ? (p.tower.x0 < q.x0 + 0.1 ? e.x1 - 0.4 : e.x0 + 0.4) : e.x0 + 0.4,
          gh + 0.5,
          Math.min(e.y1 - 1, gh + 7),
          e.z1,
          0.22,
          r.pick(['old', 'food', 'office']),
          r,
          lod,
        );
      if (p.tank) {
        const x = lp(e.x0, e.x1, 0.5),
          z = lp(e.z0, e.z1, 0.3);
        reserve(e, x - 1.5, z - 1.5, x + 1.5, z + 1.8);
        tank(mb, x, z, e.y1, 2.2, lod, 'wood');
      }
    },
  ),

  arch(
    {
      id: 'cbo_parktower',
      zh: '带机械车塔的写字楼',
      w: [14, 36],
      d: [14, 44],
      floors: [6, 14],
      floorH: 3.6,
      int: [0.05, 0.95],
      zones: { CBD: 0.55, COMMERCIAL: 0.45, MIXED: 0.4 },
    },
    (b, r) => {
      const p = start(b, r, [...LIGHT, ...TILE.slice(0, 6), ...GLASS.slice(0, 3)], {
          maxW: 34,
          maxD: 26,
          front: [0.9, 1.6],
          back: [1, 3],
        }),
        { q, s, gh, H, fh } = p,
        W = wx(q),
        tw = cl(W * 0.36, 5.4, 7.4),
        td = Math.min(7.6, dz(q) * 0.6),
        l = s.sr ? true : s.sl ? false : r.chance(0.5),
        th = r.f(22, 36);
      p.fac = FAR.RIBBON;
      p.left = l;
      p.hexT = vary(r, r.pick([0xe9ecee, 0xf4f1ea, 0xc9d6de, 0xd8e2ea, 0xe6dfd2, 0xcfe0d8]));
      p.stripe = r.pick([...ACC, 0x8b99a8]);
      p.v = r.i(0, 3);
      p.want.lift = false;
      p.bay = r.pick([2.4, 3, 3.6]);
      p.freeSide = l ? 'l' : 'r';
      p.trim = mixHex(p.wall, 0xffffff, 0.5);
      const front = r.pick([M.WIN_RIBBON, M.WIN_PUNCHED, M.CURTAIN_GRID, M.WIN_HOTEL]),
        mats = wsides(s, front, M.WIN_PUNCHED, r.pick([M.TILE_SMALL, M.WIN_SMALL]), M.WIN_DOUBLE),
        T = {
          x0: l ? q.x0 : q.x1 - tw,
          x1: l ? q.x0 + tw : q.x1,
          z1: q.z1 - r.pick([0, 0.8]) - 0.2,
          y1: Math.abs(th - H) < 2 ? H + 3.5 : th,
        };
      T.z0 = T.z1 - td;
      p.front = front;
      const m = { ...q, x0: l ? T.x1 : q.x0, x1: l ? q.x1 : T.x0 },
        back = { ...q, x0: T.x0, x1: T.x1, z1: T.z0 },
        body = {
          hex: p.wall,
          mats,
          bay: p.bay,
          floorH: fh,
          deck: 'plant',
          edge: { kind: r.pick(['coping', 'rail', 'cornice']), h: 0.9 },
        };
      p.boxes = [
        gbox(p, m, gsides(s)),
        {
          ...T,
          y0: 0,
          y1: gh,
          g: { f: 'lift', l: 'serv', r: 'serv', b: 'none' },
          hex: p.hexT,
          bay: 3,
          floorH: gh,
          edge: false,
        },
        { ...body, ...m, y0: gh, y1: H },
        { ...T, y0: gh, hex: p.hexT, mats: M.METAL_PANEL, edge: { kind: 'plain', h: 0.4 }, deck: 'none' },
      ];
      if (dz(back) > 3)
        p.boxes.push(gbox(p, back, { f: 'none', l: 'serv', r: 'serv', b: 'serv' }), {
          ...body,
          ...back,
          y0: gh,
          y1: gh + Math.max(1, Math.round(p.n * 0.5)) * fh,
          hex: p.trim,
        });
      p.main = p.boxes[2];
      p.T = p.boxes[3];
      p.H = p.boxes[4] ? p.boxes[5].y1 : H;
      p.far = [
        { ...p.main, y0: 0 },
        { ...p.T, y0: 0 },
      ];
      if (p.boxes[5]) p.far.push({ ...p.boxes[5], y0: 0 });
      p.stairB = false;
      return p;
    },
    (mb, b, p, r, lod) => {
      const { s, gh, fh, main: e, T, stripe } = p,
        nf = Math.round((e.y1 - gh) / fh),
        k = r.i(0, 2),
        w = wx(T);
      ledges(mb, e, 'f', [gh - 0.25], 0.28, 0.3, p.trim, M.METAL_PANEL, lod);
      if (k === 0) ledges(mb, e, 'f', levels(gh + fh, nf - 1, fh, -0.08), 0.16, 0.3, p.trim, M.CONCRETE, lod);
      if (k === 1)
        onSide(mb, e, 'f', (L) =>
          piers(mb, L, gh + 0.04, e.y1 - 0.02, bays(L, p.bay), { w: 0.4, d: 0.2, hex: p.trim, mat: M.TILE_SMALL }, lod),
        );
      onSide(mb, e, 'f', (L) => rescue(mb, L, bays(L, p.bay), gh, nf, fh, lod));
      onSide(mb, T, 'f', (L) => {
        if (lod > 1) return;
        const d = lod ? 0.1 : 0.05;
        mb.use(stripe, M.METAL_PANEL);
        if (p.v === 0) mb.box(L * 0.14, gh + 0.4, 0, L * 0.3, T.y1 - 0.4, d, 'xXyYZ');
        if (p.v === 1)
          for (let i = 0; i < 4; i++) mb.box(0.02, T.y1 - 1.4 - i * 1.5, 0, L - 0.02, T.y1 - 0.6 - i * 1.5, d, 'yYZ');
        if (p.v === 2) mb.box(L * 0.62, gh + 0.4, 0, L * 0.98, T.y1 - 0.4, d, 'xXyYZ');
        if (p.v === 3) glassStrip(mb, L * 0.36, L * 0.64, gh + 0.6, T.y1 - 4.4, fh, 0x9cc7ea, 0x8b99a8, lod);
        const sz = Math.min(2.6, L * 0.4);
        mb.use(0xf4f4f0, M.PLAIN).box(
          L / 2 - sz / 2 - 0.1,
          T.y1 - sz - 1.1,
          0,
          L / 2 + sz / 2 + 0.1,
          T.y1 - 0.9,
          0.18,
          'xXyYZ',
        );
        mb.sign('s', r.i(0, 1), L / 2, T.y1 - sz / 2 - 1, lod ? 0.28 : 0.21, sz, sz);
      });
      onSide(mb, T, p.left ? 'l' : 'r', (L) => {
        ladder(mb, L * 0.5, 3, T.y1 + 1, 0, { cage: true }, lod);
        if (!lod)
          for (let i = 1; i < 4; i++) vent(mb, L * 0.2, lp(gh, T.y1, i / 4), 0, { kind: 'grille', w: 0.7 }, lod);
      });
      void w;
      if (r.chance(0.5)) roofName(mb, e, (e.x0 + e.x1) / 2, cl(wx(e) * 0.7, 3.5, 9), { group: 'office' }, r, lod);
      else
        blade(
          mb,
          b,
          p.left ? e.x1 - 0.35 : e.x0 + 0.35,
          gh + 0.4,
          Math.min(e.y1 - 0.4, gh + 9),
          e.z1,
          [0.3, 0.2, 0][k],
          'office',
          r,
          lod,
        );
    },
  ),
];
archetypes.forEach(fitFar); // far boxes follow the mesh of lod 2
