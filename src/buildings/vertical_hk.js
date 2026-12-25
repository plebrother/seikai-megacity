// Dense vertical quarter in the manner of old and new Hong Kong (zone VERTICAL): lots 3.6 to 40 m wide, 6.4 to 45 m deep, 1 to 45 storeys.
//   old      row verandah deco corner composite step estate clan temple teahouse flatted market        new      pencil signtower bay cross office
//   finance  sliver glass bank bankhall
// Every builder is registered up to three times (reg): for the zone in general, for 湾仔町 (style 'tonglau', suffix _tl: more neon, stronger paint) and for 鹭湾 (style 'hkcentral', suffix _hc: tidy, glossy).
// How it works: plan() and the plan of a builder decide everything from private random streams P.S(tag), so all levels of detail and far() agree. P.vols are prisms ({ p polygon, y0, y1 }); walls() and
// roofs() draw them with facade patterns, that is all lod 2 and far() need. Street walls of lod 0 and 1 are dressed by the builder in wall frames (x along the wall, z = 0 the wall, outside +z).
// What projects over the street stays within P.F + 0.7 m of the front wall; nothing projects at the sides and the back beyond the free strip.
import { footLife } from './cbd_blindwalls.js';
import { fitHouse } from './farhouse.js';
import { hush, loud } from './hush.js';
import { M, FAR } from '../../core/matids.js';
import { BFLAG } from '../../core/constants.js';
import { triangulate } from '../../core/geo.js';
import { mixHex } from '../../core/plantkit.js';
import {
  windowGeo,
  lotBase,
  onWall,
  onSide,
  at,
  hollow,
  disc,
  strip,
  sheet,
  wallColors,
  roofColors,
  vary,
  trashCorner,
  plantBed,
  yardTree,
  prop,
  pane,
  sash,
  door,
  rollerDoor,
  awning,
  shopFront,
  goods,
  planterPot,
  balcony,
  railing,
  laundry,
  laundryFrame,
  meterBoxes,
  pipeRun,
  lampWall,
  parapet,
  hipRoof,
  gableRoof,
  roofClutter,
  fasciaSign,
  billboardFrame,
  lantern,
  neonOutline,
  antenna,
  chamferedCorner,
  roundedCorner,
} from '../../core/buildkit.js';

export const family = 'vertical_hk';
const TAU = Math.PI * 2,
  lerp = (a, b, t) => a + (b - a) * t,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  range = (n) => Array.from({ length: Math.max(0, n) }, (_, i) => i),
  sum = (l) => l.reduce((a, b) => a + b, 0);
const PAINT = [0xf3cfae, 0xf6d9d2, 0xcfe6d6, 0xbfe0e2, 0xf7e6b8, 0xe4d8ee, 0xcfe0f2, 0xeadcc4, 0xe6d3c0],
  VIVID = [0xf0b79c, 0xa6d4c4, 0xf2d58a, 0xa9cde8, 0xe9a9a4, 0xc9b8dc, 0xb9d89c, 0xf1c3c9],
  WORN = [0xd9d2c4, 0xc9cbc6, 0xd8c6ac, 0xc4d0cc, 0xd2b8a4, 0xe0d9cb, 0xc6d2c4];
const MOSAIC = [0xf0d3c8, 0xeadcc6, 0xcfe3d8, 0xcddff0, 0xf2ebdc, 0xe8d3b8, 0xdfe6ea, 0xe9c9b8],
  PALE = [0xeef1f2, 0xe3e8ec, 0xf1ece0, 0xdfe6ea, 0xe8e2d4],
  GLASS = [0x9cc7ea, 0xb5d8f2, 0x8fbfe6, 0xa9d3e8, 0xb9dcd8, 0xc3dcc6, 0xdcd8c4, 0xc6cfe8],
  STONE = [0xe9e0cc, 0xe2dccf, 0xddd8cc, 0xefe6d2];
const PATCH = [0x9fc3b8, 0xa9c4d8, 0xd9b38c, 0xc3ccd2, 0x8fb59a, 0xe2c9a0, 0xe7a58e, 0x9cbfe0, 0xf0e6d2, 0xe9ecec],
  NEON = [0xff6fae, 0x5fd0f0, 0xffc84a, 0x7fe0a0, 0xff7a5a, 0xc79aff],
  STEEL = 0x8b99a8,
  WHITE = 0xf4f2ec,
  WARM = 0xfff0cc,
  DARK = 0x6f7d92,
  GOLD = 0xe2b64c,
  RED = 0xd8503f;

// ================================================================================================ plan of a lot
/** Setting: lot, free strips, colours, heights. o: pal (list of wall colours), front / back [min, max] free strip in m, f0 [min, max] height of the shop storey. b.quarter: '' | 'tl' | 'hc'. */
function plan(b, rng, o = {}) {
  const S = (t) => rng.fork(t),
    r = S('plan'),
    c = { ...wallColors(r, 'hk'), ...roofColors(r) },
    X = b.w / 2,
    Z = b.d / 2,
    int = b.int ?? 0.5,
    worn = int < 0.36,
    u = [r.next(), r.next(), r.next()],
    hc = b.quarter === 'hc',
    tl = b.quarter === 'tl';
  const pal =
    o.pal ||
    (hc
      ? [...MOSAIC, ...PALE]
      : tl
        ? [...VIVID, ...PAINT]
        : worn
          ? [...WORN, ...PAINT]
          : [...PAINT, ...VIVID.slice(0, 4), ...WORN]);
  c.wall = vary(r, r.pick(pal));
  c.wall2 = mixHex(c.wall, vary(r, r.pick(pal)), 0.65);
  c.side = mixHex(c.wall, u[0] < 0.5 ? 0xd9d6cc : 0xc9d2d8, 0.55);
  c.base = mixHex(c.wall, 0x9fa8b2, 0.4);
  const h = -Math.min(0, b.front || 0),
    sn = Math.ceil(h / 0.175) - 1,
    sd = h > 0.3 ? Math.min(sn * 0.28 + 0.5, Math.max(b.d * 0.3, sn * 0.17 + 0.5)) : 0,
    F = Math.max(Math.min(r.f(...(o.front || [0.45, 0.95])), b.d * 0.34), sd ? sd + 0.1 : 0), // the flight ends in front of the building: steep steps rather than steps under the shop
    B = Math.min(r.f(...(o.back || [0.8, 1.6])), b.d * 0.14);
  const st = b.flags & BFLAG.SIDE_L ? 'l' : b.flags & BFLAG.SIDE_R ? 'r' : null,
    G = { l: r.f(0.08, 0.2), r: r.f(0.08, 0.2) };
  if (st) G[st] = r.f(0.45, 0.7);
  const q = { x0: -X + G.l, x1: X - G.r, z0: -Z + B, z1: Z - F },
    f0 = r.f(...(o.f0 || [3.7, 4.4])),
    fh = b.floorH,
    n = b.floors - 1,
    H = f0 + n * fh;
  return {
    b,
    S,
    c,
    X,
    Z,
    F,
    B,
    G,
    st,
    q,
    f0,
    fh,
    n,
    H,
    int,
    worn,
    hc,
    tl,
    sd,
    land: sd ? 0.5 : F,
    L: q.x1 - q.x0,
    D: q.z1 - q.z0,
    vols: [],
    pave: r.pick(['paving', 'stone', 'tile', 'setts', 'concrete', 'plaza']),
    fac: FAR.PUNCHED,
    bay: 3,
  };
}
const box = (q) => [
  [q.x0, q.z1],
  [q.x1, q.z1],
  [q.x1, q.z0],
  [q.x0, q.z0],
];
const inset = (q, f, s = f, k = s) => ({ x0: q.x0 + s, x1: q.x1 - s, z0: q.z0 + k, z1: q.z1 - f });
/** Prism of the massing. a: box or polygon. o: fm / sm / rm pattern on street, side and rear walls, hex, sh (colour of sides), bay, base (height of the ground storey), gm (its pattern), par (options of parapet(), false = none),
 *  own: 'g' the builder draws the street walls of the ground storey, 'u' the ones above, 'gu' both, 'all' every wall. ad: side with a painted advertisement (no windows). */
function vol(P, a, y0, y1, o = {}) {
  const p = Array.isArray(a) ? a : box(a),
    xs = p.map((e) => e[0]),
    zs = p.map((e) => e[1]),
    v = {
      p,
      q: Array.isArray(a) ? { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) } : a,
      poly: Array.isArray(a),
      y0,
      y1,
      fm: M.WIN_PUNCHED,
      sm: M.WIN_SMALL,
      rm: M.WIN_SMALL,
      hex: P.c.wall,
      sh: P.c.side,
      bay: P.bay,
      own: '',
      ...o,
    };
  v.par = o.par === false ? null : { kind: 'plain', h: 1, hex: v.hex, roof: P.c.flat, ...o.par };
  v.E = [];
  p.forEach((a0, i) => {
    const c = p[(i + 1) % p.length],
      L = Math.hypot(c[0] - a0[0], c[1] - a0[1]),
      nx = -(c[1] - a0[1]) / L,
      nz = (c[0] - a0[0]) / L;
    if (L < 0.01) return;
    const s =
        o.wells &&
        p.length > 4 &&
        (nz > 0.5 ? a0[1] < v.q.z1 - 0.3 : nx < -0.5 ? a0[0] > v.q.x0 + 0.3 : nx > 0.5 && a0[0] < v.q.x1 - 0.3)
          ? 'w'
          : nz > 0.9995
            ? 'f'
            : nz < -0.9995
              ? 'b'
              : nx < -0.9995
                ? 'l'
                : nx > 0.9995
                  ? 'r'
                  : 'c',
      e = v.E[v.E.length - 1];
    if (s === 'c' && e?.s === 'c') {
      e.pts.push(c);
      e.L += L;
    } else v.E.push({ s, pts: [a0, c], L, i: v.E.length });
  });
  P.vols.push(v);
  return v;
}
const street = (P, s) => s === 'f' || s === 'c' || s === P.st;
/** Wall along a polyline with whole bays and storeys over its full length. */
function run(mb, pts, y0, y1, mat, bay, fh, hex) {
  if (y1 - y0 < 0.05) return;
  const l = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1])),
    T = sum(l),
    nb = Math.max(1, Math.round(T / bay)),
    nf = Math.max(1, Math.round((y1 - y0) / fh)),
    f = mat >= 40;
  let u = 0;
  mb.use(
    hex,
    mat,
    f ? clamp(Math.round((T / nb) * 10), 1, 255) : 0,
    f ? clamp(Math.round(((y1 - y0) / nf) * 10), 1, 255) : 0,
  );
  l.forEach((w, i) => {
    const a = pts[i],
      c = pts[i + 1],
      k = f ? nb / T : 1,
      e = u + w;
    mb.quad(
      [a[0], y0, a[1]],
      [c[0], y0, c[1]],
      [c[0], y1, c[1]],
      [a[0], y1, a[1]],
      [
        [u * k, f ? 0 : y0],
        [e * k, f ? 0 : y0],
        [e * k, f ? nf : y1],
        [u * k, f ? nf : y1],
      ],
    );
    u = e;
  });
}
/** Shutter of a loading dock, its sill at the height of a lorry bed. */
function dockDoor(mb, x0, x1, y, open, hex) {
  rollerDoor(mb, x0, x1, y, 0, 3, { hex, open });
}
/** All walls of the massing that the builder does not draw itself. On lod 2 the walls and the roof end at half the height of the parapet. */
function walls(mb, P, lod) {
  for (const v of P.vols)
    for (const e of v.E) {
      const st = street(P, e.s),
        own = lod < 2 ? v.own : '',
        Y1 = v.y1 + (lod > 1 && v.par ? (v.par.kind === 'rail' ? 0.3 : v.par.h * 0.5) : 0),
        hex = st ? v.hex : v.sh;
      let y = v.y0;
      if (own === 'all') continue;
      if (!v.y0) {
        const g = Math.min(v.base ?? P.f0, v.y1);
        if (lod > 1) run(mb, e.pts, -P.b.drop, st ? 0 : g, M.PLASTER, 3, 3, st ? P.c.base : v.sh);
        if (st) {
          if (!own.includes('g')) run(mb, e.pts, 0, g, v.gm ?? M.SHOPFRONT, 4, g, v.hex);
        } else if (lod < 2) {
          run(mb, e.pts, 0, g, P.worn ? M.WALL_STAIN : M.PLASTER, 3, 3, v.sh);
          if (!lod && e.s === 'b' && e.L > 5 && g > 3.4 && e.pts.length === 2)
            onWall(mb, ...e.pts[0], ...e.pts[1], (L) => {
              mb.use(mixHex(v.sh, 0xffffff, 0.45), M.PLASTER);
              const meets = (h) =>
                [...P.vols.map((o) => o.y1), P.H ?? 0].some((top) => {
                  const T = top - 0.3,
                    k = clamp(Math.round(T / 2.4), 1, 14);
                  return range(k).some((i) => {
                    const c = 0.1 + (T * (i + 0.6)) / k;
                    return [h, h + 0.26].some((y) => Math.abs(y - c) < 0.02 || Math.abs(y - c - 0.05) < 0.02);
                  });
                });
              /* never level with the clamps of the pipes, see rear() */ for (let h of g > 6
                ? [3.05, g - 0.4]
                : [g - 0.4]) {
                while (meets(h)) h -= 0.03;
                mb.box(0.06, h, 0, L - 0.06, h + 0.26, 0.09, 'xXyYZ');
              }
            });
        }
        y = g;
      }
      if (st && own.includes('u')) continue;
      const m = st ? v.fm : e.s === 'b' ? v.rm : v.ad === e.s ? M.PLASTER : v.sm;
      run(mb, e.pts, y, Y1, m, st ? v.bay : 3, P.fh, hex);
    }
}
function roofs(mb, P, lod) {
  for (const v of P.vols) {
    if (v.flat === false) continue;
    if (lod > 1) {
      mb.use(v.par?.roof ?? P.c.flat, v.par?.roofMat ?? M.ROOF_FLAT);
      const y = v.y1 + (v.par ? (v.par.kind === 'rail' ? 0.3 : v.par.h * 0.5) : 0);
      v.poly ? mb.poly(v.p, y) : mb.box(v.q.x0, y, v.q.z0, v.q.x1, y, v.q.z1, 'Y');
    } else if (v.par) {
      const c = v.par.kind === 'cornice';
      parapet(mb, v.poly ? v.p : v.q, v.y1, c ? { ...v.par, kind: 'coping' } : v.par, lod);
      if (c) cornice(mb, P, v, lod);
    } else {
      mb.use(P.c.flat, M.ROOF_FLAT);
      v.poly ? mb.poly(v.p, v.y1) : mb.box(v.q.x0, v.y1, v.q.z0, v.q.x1, v.y1, v.q.z1, 'Y');
    }
  }
}
/** Moulded cornice along the street walls only: nothing may hang over the neighbours. */
function cornice(mb, P, v, lod) {
  const y = v.y1;
  mb.use(mixHex(v.par.hex, 0xffffff, 0.25), M.PLASTER);
  for (const e of v.E)
    if (street(P, e.s)) {
      if (e.s === 'c') {
        strip(mb, e.pts, 0.34, y - 0.16, y + 0.12, { off: 0.17, bottom: true });
        continue;
      }
      onWall(mb, ...e.pts[0], ...e.pts[1], (L) => {
        mb.box(0.03, y - 0.14, 0, L - 0.03, y + 0.12, 0.34, 'xXyYZ');
        if (lod) return;
        mb.box(0.03, y - 0.42, 0, L - 0.03, y - 0.14, 0.23, 'xXyZ');
        const n = Math.floor(L / 0.7);
        if (L < 16) for (let i = 0; i < n; i++) mb.cbox(((i + 0.5) * L) / n, y - 0.3, 0.24, 0.16, 0.16, 0.12, 'xXyZ');
      });
    }
}
/** Paving, steps along the front, service yard at the back. back: depth of an arcade that stays paved. */
function ground(mb, P, lod, { back = 0, foot, yards = [], kind } = {}) {
  const { q, X, Z } = P;
  lotBase(P.b, mb, lod, {
    kind: kind ?? P.pave,
    rim: false,
    footprint: foot ?? [{ ...q, z1: q.z1 - back }],
    front: { kind: 'steps', x0: q.x0 + 0.12, x1: q.x1 - 0.12, tmin: 0.165, maxDepth: Math.max(0.6, P.sd - 0.5) },
    yards: [{ x0: -X, z0: -Z, x1: X, z1: q.z0, kind: 'concrete' }, ...yards],
  });
  if (P.st)
    onSide(mb, { x0: -X, x1: X, z0: -Z, z1: Z }, P.st, (L) =>
      footLife(mb, { seed: P.b.seed + 3, L, drop: P.b.drop }, lod),
    );
  for (const k of (P.b.front || 0) > -0.29 ? 'fb' : 'b')
    onSide(mb, { x0: -X, x1: X, z0: -Z, z1: Z }, k, (L) =>
      footLife(mb, { seed: P.b.seed + (k === 'f' ? 5 : 7), L, drop: P.b.drop, top: -0.29, green: k === 'b' }, lod),
    );
}
const farOf = (P) => ({
  color: P.vols[0].hex,
  roof: P.farRoof ?? P.c.flat,
  fac: P.fac,
  boxes: P.vols
    .filter((v) => !v.small)
    .map((v) => ({ v, s: (v.q.x1 - v.q.x0) * (v.q.z1 - v.q.z0) * (v.y1 - v.y0) }))
    .sort((a, c) => c.s - a.s)
    .slice(0, 3)
    .map(({ v: { q, y0, y1, par } }) => [
      (q.x0 + q.x1) / 2,
      (q.z0 + q.z1) / 2,
      q.x1 - q.x0,
      q.z1 - q.z0,
      y0,
      y1 + (par ? 0.9 : 0),
    ]),
});
/** fn(L, edge) in the wall frame of every straight street wall (and of the others with which = 'all'). */
const dress = (mb, P, v, fn, all) => {
  for (const e of v.E)
    if (e.s !== 'c' && (all || street(P, e.s))) onWall(mb, ...e.pts[0], ...e.pts[1], (L) => fn(L, e));
};

// ================================================================================================ small parts (wall frame)
const Q = (mb, x0, y0, x1, y1, z = 0) => (x1 - x0 > 0.01 && y1 - y0 > 0.01 ? mb.box(x0, y0, z, x1, y1, z, 'Z') : mb);
const Bx = (mb, hex, mat, ...a) => mb.use(hex, mat).box(...a);
/** Simple air conditioner: box on a bracket, 14 triangles. */
function ac(mb, x, y, z = 0, w = 0.72, hex = 0xe9ecec) {
  mb.use(hex, M.PLAIN).box(x - w / 2, y, z, x + w / 2, y + 0.5, z + 0.36, 'xXyYZ');
  mb.use(DARK, M.PLAIN);
  disc(mb, x - w * 0.12, y + 0.25, z + 0.38, 0.19, 6);
}
/** Polygon [x, y] as a board from z0 to z1; edges lying on y = foot are left out. */
function plate(mb, p, z0, z1, foot = -1e9) {
  const T = triangulate(p),
    f = (z, n) => {
      const k = mb.nv;
      for (const [x, y] of p) mb.v(x, y, z, 0, 0, n, x, y);
      for (const [a, b, c] of T) {
        const s = (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]);
        if (Math.abs(s) > 1e-7) s > 0 === n > 0 ? mb.i3(k + a, k + b, k + c) : mb.i3(k + a, k + c, k + b);
      }
    };
  f(z1, 1);
  f(z0, -1);
  let A = 0;
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length];
    A += a[0] * b[1] - b[0] * a[1];
  });
  const o = A > 0 ? p : p.slice().reverse();
  o.forEach((a, i) => {
    const b = o[(i + 1) % o.length];
    if (Math.abs(a[1] - foot) < 0.01 && Math.abs(b[1] - foot) < 0.01) return;
    mb.quad([...a, z1], [...a, z0], [...b, z0], [...b, z1]);
  });
}
/** Wall above an arch: opening x0..x1 with its spring at ys, wall up to y1, in the plane z with a reveal of depth t. */
function arch(mb, x0, x1, ys, y1, z, t, n = 6) {
  const w = x1 - x0,
    R = Math.min(w / 2, y1 - ys - 0.12),
    P = range(n + 1).map((i) => {
      const a = Math.PI - (Math.PI * i) / n;
      return [(x0 + x1) / 2 + (Math.cos(a) * w) / 2, ys + Math.sin(a) * R];
    });
  for (let i = 0; i < n; i++) {
    const a = P[i],
      b = P[i + 1];
    mb.quad([...a, z], [...b, z], [b[0], y1, z], [a[0], y1, z]);
    mb.quad([...a, z - t], [...b, z - t], [...b, z], [...a, z]);
  }
}
/** Front ornament of a parapet, w wide and h high, standing on y. */
function pediment(mb, x, y, w, h, kind, hex, lod, slot, plq) {
  const a = w / 2,
    arc = (r, y0, n, k = 1) =>
      range(n + 1).map((i) => {
        const t = (Math.PI * i) / n;
        return [Math.cos(t) * r, y0 + Math.sin(t) * r * k];
      }),
    n = lod ? 4 : 10;
  const p = {
    step: [
      [-a, 0],
      [a, 0],
      [a, h * 0.38],
      [a * 0.68, h * 0.38],
      [a * 0.68, h * 0.7],
      [a * 0.36, h * 0.7],
      [a * 0.36, h],
      [-a * 0.36, h],
      [-a * 0.36, h * 0.7],
      [-a * 0.68, h * 0.7],
      [-a * 0.68, h * 0.38],
      [-a, h * 0.38],
    ],
    arc: [
      [-a, 0],
      [a, 0],
      [a, h * 0.4],
      [a * 0.62, h * 0.4],
      ...arc(a * 0.62, h * 0.4, n, (h * 0.6) / (a * 0.62)).slice(1, -1),
      [-a * 0.62, h * 0.4],
      [-a, h * 0.4],
    ],
    tri: [
      [-a, 0],
      [a, 0],
      [a, h * 0.3],
      [0, h],
      [-a, h * 0.3],
    ],
    ogee: [
      [-a, 0],
      [a, 0],
      [a, h * 0.22],
      [a * 0.8, h * 0.3],
      [a * 0.55, h * 0.62],
      [a * 0.3, h * 0.72],
      [a * 0.12, h * 1],
      [-a * 0.12, h * 1],
      [-a * 0.3, h * 0.72],
      [-a * 0.55, h * 0.62],
      [-a * 0.8, h * 0.3],
      [-a, h * 0.22],
    ],
  }[kind];
  mb.use(hex, M.PLASTER);
  plate(
    mb,
    p.map(([u, v]) => [x + u, y + v]),
    -0.2,
    -0.02,
    y,
  );
  if (lod || slot === undefined) return;
  const sw = Math.min(w * 0.6, h * 0.36 * 4, 3.4);
  Bx(
    mb,
    plq ?? 0xb5463a,
    M.PLAIN,
    x - sw / 2 - 0.08,
    y + h * 0.12,
    -0.02,
    x + sw / 2 + 0.08,
    y + h * 0.12 + sw / 4 + 0.1,
    0.04,
    'xXyYZ',
  );
  mb.sign('h', slot, x, y + h * 0.12 + sw / 8 + 0.05, 0.065, sw);
  for (const s of [-1, 1]) {
    mb.use(mixHex(hex, 0xffffff, 0.4), M.PLASTER).sphere(x + s * (a - 0.18), y + p[2][1] + 0.16, -0.11, 0.17, 6, 4);
  }
}

// ------------------------------------------------------------------------------------------------ trades and signs: k = front of the kit (shopFront), h / v = atlas slots of boards and blades
const TR = {
  canteen: { k: 'restaurant', h: [43, 46, 52], v: [33, 38], ac: 0x3f9a78 },
  roast: { k: 'restaurant', h: [54, 48], v: [40, 9], ac: 0xe5522f },
  seafood: { k: 'restaurant', h: [45, 53], v: [37, 32], ac: 0x2f7fc9 },
  congee: { k: 'restaurant', h: [40, 48], v: [41], ac: 0xf2b33c },
  hotpot: { k: 'restaurant', h: [44, 55], v: [17, 51], ac: 0xd8453a },
  medicine: { k: 'open', h: [108, 31, 10], v: [48, 92], ac: 0x3f8a5e, goods: 'boxes' },
  tea: { k: 'old', h: [98], v: [52], ac: 0x5f8a58 },
  pawn: { k: 'old', h: [104], v: [34], ac: 0xb5463a, goods: false },
  bakery: { k: 'cafe', h: [17, 2, 28], v: [47], ac: 0xef8a4a, aw: 'slope' },
  ices: { k: 'cafe', h: [57, 22, 3], v: [38, 19], ac: 0x4f9fd8, aw: 'barrel' },
  fruit: { k: 'open', h: [11, 19], v: [22, 53], ac: 0x4fa85a, goods: 'fruit', aw: 'slope' },
  fish: { k: 'open', h: [27], v: [37, 7], ac: 0x2f7fc9, goods: 'boxes', aw: 'slope' },
  sundry: { k: 'open', h: [23, 37, 33], v: [53, 36], ac: 0xd98b4a, goods: 'boxes' },
  flower: { k: 'glass', h: [8], v: [25], ac: 0x3f9a78, goods: 'flowers', aw: 'slope' },
  konbini: { k: 'konbini', h: [20, 36], v: [72], ac: 0x2f7fc9, goods: false },
  watch: { k: 'glass', h: [38, 18], v: [61], ac: 0xb98a3a, goods: false },
  records: { k: 'glass', h: [90, 30], v: [44], ac: 0x7a6ab0 },
  barber: { k: 'glass', h: [14], v: [55], ac: 0x4f78c0 },
  clothes: { k: 'glass', h: [13, 25], v: [6], ac: 0xd8688a, aw: 'flat' },
  agent: { k: 'glass', h: [65], v: [65], ac: 0xef8a4a, goods: false },
  phone: { k: 'glass', h: [39, 7], v: [18], ac: 0xe5522f, goods: false },
  cafe: { k: 'cafe', h: [34, 9, 3], v: [6], ac: 0x8f6a4a, aw: 'flat' },
  bank: { k: 'glass', h: [63, 71], v: [68], ac: 0x2f7fc9, goods: false },
  shut: { k: 'closed', h: [0, 24, 32, 12], v: [35], ac: STEEL },
  hardware: { k: 'open', h: [21, 123, 124], v: [34], ac: 0x7f93a8, goods: 'boxes' },
  books: { k: 'glass', h: [1, 12], v: [21], ac: 0x7a6ab0, goods: 'books' },
};
const MIX = {
  old: [
    'canteen',
    'medicine',
    'roast',
    'tea',
    'fruit',
    'bakery',
    'sundry',
    'congee',
    'pawn',
    'barber',
    'fish',
    'hardware',
    'ices',
    'watch',
    'shut',
    'flower',
  ],
  neon: [
    'canteen',
    'seafood',
    'roast',
    'pawn',
    'watch',
    'medicine',
    'hotpot',
    'ices',
    'records',
    'congee',
    'clothes',
    'konbini',
    'bakery',
    'phone',
  ],
  smart: ['cafe', 'bank', 'clothes', 'watch', 'konbini', 'bakery', 'flower', 'agent', 'books', 'phone'],
};
const NEONV = [32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55],
  FUNV = [0, 1, 3, 4, 8, 12, 14, 17, 21, 26, 30],
  FIRMV = [56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 67, 68, 70, 71, 72, 74, 75],
  BOARD = [41, 42, 44, 45, 47, 49, 53, 55, 59, 76, 80, 82, 83, 84, 86, 88, 90, 92, 95],
  FIRMH = [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 74, 75, 77, 79];
const mixOf = (P) => (P.hc ? 'smart' : P.tl ? 'neon' : P.int > 0.7 ? 'neon' : 'old');
/** One blade sign over the street with its foot at y; returns its height (0 = no room). z: how far its wall lies in front of the front wall. */
function blade(mb, P, x, y, w, slot, lod, { kind = 'v', z = 0, neon, rim = 0xe9ecee } = {}) {
  const W = Math.min(w, P.F + 0.65 - z - 0.16),
    h = kind === 'v' ? W * 4 : W;
  if (W < 0.42) return 0;
  if (lod > 1) return h;
  mb.bladeSign(kind, slot, x, y + h / 2, z + 0.16 + W / 2, W, h, 0.18, rim);
  if (lod) return h;
  mb.use(0x7d8894, M.PLAIN);
  for (const k of kind === 'v' ? [0.14, 0.82] : [0.45])
    mb.box(x - 0.035, y + h * k, z, x + 0.035, y + h * k + 0.07, z + 0.16, 'xXyY');
  if (neon) Bx(mb, neon, M.NEON, x - 0.04, y + 0.06, z + 0.16 + W, x + 0.04, y + h - 0.06, z + 0.2 + W, 'xXyYZ');
  return h;
}
/** Column of blade signs on one post between y0 and y1. */
function blades(mb, P, x, y0, y1, r, lod, { n = 3, list, w, z = 0 } = {}) {
  let y = y0 + r.f(0, 0.5);
  const L = list ?? (P.hc ? FIRMV : P.tl ? [...NEONV, ...FUNV] : [...NEONV, ...FIRMV]);
  for (let i = 0; i < n; i++) {
    const k = r.next(),
      W = w ?? r.f(0.62, 1.2),
      s = r.pick(L),
      sq = k > 0.72,
      e = Math.min(W, P.F + 0.65 - z - 0.16) * (sq ? 1 : 4),
      nc = r.pick(NEON),
      g = r.f(0.15, 0.8);
    if (y + e > y1) continue;
    if (lod < 2)
      blade(mb, P, x, y, W, sq ? r.i(0, 31) : s, lod, { kind: sq ? 's' : 'v', z, neon: P.hc ? undefined : nc });
    else r.i(0, 31);
    y += e + g;
  }
}
/** Board flat on the wall, x = centre, foot at y. */
const sboard = (mb, x, y, w, slot, lod, hex = 0xf4f1ea, z = 0) =>
  fasciaSign(mb, x, y, z, w, w / 4 + 0.08, { slot, hex, d: 0.16 }, null, lod);

/** Divides a shop front of length L: shops, one door to the stairs. Returns [{ x0, x1, k: 'shop' | 'door', t }]. */
function shopUnits(P, r, L, { stair = true, w = [2.8, 5.2], mix } = {}) {
  const dw = stair ? clamp(L * 0.24, 1.15, 1.7) : 0,
    R = L - dw,
    n = Math.max(1, Math.round(R / r.f(...w))),
    at0 = r.i(0, n),
    U = [],
    cut = range(n).map(() => r.f(0.82, 1.2)),
    k = R / sum(cut),
    T = MIX[mix ?? mixOf(P)],
    off = r.i(0, 99),
    step = r.pick([1, 3, 5]);
  let x = 0;
  for (let i = 0; i <= n; i++) {
    if (stair && i === at0) {
      U.push({ x0: x, x1: x + dw, k: 'door' });
      x += dw;
    }
    if (i === n) break;
    const W = cut[i] * k;
    U.push({
      x0: x,
      x1: i === n - 1 && !(stair && at0 === n) ? L : x + W,
      k: 'shop',
      t: T[(off + i * step) % T.length],
    });
    x += W;
  }
  const a = U[0],
    z = U[U.length - 1];
  for (const u of [a, z]) if (u.t === 'konbini') u.t = 'bakery';
  return U;
}
/** Ground storey of height h between 0 and L, shops at z = 0. */
function shops(mb, P, U, h, r, lod) {
  if (lod > 1) return;
  if (lod) {
    mb.facade(0, 0, U[U.length - 1].x1, 0, 0, h, M.SHOPFRONT, 4, h, P.c.wall);
    return;
  }
  for (const u of U) {
    const s = r.fork(Math.round(u.x0 * 10)),
      w = u.x1 - u.x0,
      m = (u.x0 + u.x1) / 2;
    if (u.k === 'door') {
      stairDoor(mb, P, u.x0, u.x1, h, s);
      continue;
    }
    const t = TR[u.t];
    shopFront(
      mb,
      u.x0,
      u.x1,
      0,
      0,
      h,
      {
        kind: t.k,
        slot: s.pick(t.h),
        accent: t.ac,
        goods: t.goods ?? false,
        awning: w > 1.8 && P.land > 0.4 && s.chance(0.7) ? (t.aw ?? false) : false,
        front: Math.min(P.land, 1),
        sign: false,
        hex: s.chance(0.5) ? P.c.wall : vary(s, s.pick(PATCH)),
      },
      s,
      0,
    );
    if (t.k !== 'konbini') {
      const sb = clamp(h * 0.24, 0.55, 1),
        sh = sb - 0.23,
        sw = Math.min(w * 0.84, sh * 4.4, 6);
      fasciaSign(
        mb,
        m,
        h - sb + 0.05,
        0,
        sw,
        Math.min(sh, sw / 3),
        { slot: s.pick(t.h), hex: s.pick([0xf4f1ea, 0xf4f1ea, 0xb5463a, 0x3f7a6a, 0xf2d58a]) },
        null,
        0,
      );
    }
  }
}
/** Door to the staircase: tiled wall, steel gate, letter boxes, lamp, name of the house. */
function stairDoor(mb, P, x0, x1, h, r, mat = M.TILE_SMALL) {
  const m = (x0 + x1) / 2,
    w = x1 - x0;
  Q(mb.use(vary(r, r.pick([0xcfe3d8, 0xe9e2d0, 0xbfd6e2, 0xe8cfc2])), mat), x0, 0, x1, h);
  door(mb, m, 0, 0, Math.min(0.95, w - 0.3), 2.1, { kind: 'metal', hex: r.pick([0x7f93a8, 0x8fb59a, 0xb9a48c]) });
  lampWall(mb, m, 2.5, 0, 'tube', { w: 0.6 });
  const s = Math.min(w - 0.12, 1.5);
  fasciaSign(mb, m, 2.75, 0, s, s / 4 + 0.06, { slot: r.pick(FIRMH), hex: 0xf4f1ea, d: 0.1 }, null, 0);
  if (h > 3.85) meterBoxes(mb, m, 3.4, 0, Math.min(3, Math.floor(w / 0.4)));
}
/** Entrance hall cut into the wall: glass doors 1.2 m behind the front. Fills x0..x1, 0..h. */
function lobby(
  mb,
  x0,
  x1,
  h,
  r,
  lod,
  { hex = 0xe2ded6, mat = M.STONE, slot, depth = 1.2, door: hd = 2.4, accent = 0x5f8a78 } = {},
) {
  if (lod > 1) return;
  if (lod) {
    mb.facade(x0, 0, x1, 0, 0, h, M.STORE_GLASS, 3, h, hex);
    return;
  }
  const g = Math.min(0.45, (x1 - x0) * 0.12),
    a = x0 + g,
    b = x1 - g,
    top = Math.min(h - 0.7, 4.6),
    z = -depth;
  mb.use(hex, mat);
  Q(mb, x0, 0, a, top);
  Q(mb, b, 0, x1, top);
  Q(mb, x0, top, x1, h);
  hollow(mb, a, 0, z, b, top, 0, 'xXY');
  mb.use(0xd9d2c4, M.STONE).box(a, 0, z, b, 0.05, 0, 'YZ');
  const n = Math.max(2, Math.round((b - a) / 1.1)),
    d = Math.floor((n - 1) / 2);
  for (let i = 0; i < n; i++) {
    const p = lerp(a, b, i / n),
      q = lerp(a, b, (i + 1) / n),
      o = i === d || i === d + 1;
    sash(mb, p, 0.05, q, hd, z, { t: o ? 0.09 : 0.05, rec: 0.045, hex: o ? accent : 0xb9c4cc });
  }
  if (top - hd > 0.15) sash(mb, a, hd, b, top, z, { t: 0.06, rec: 0.045, nx: n, hex: 0xb9c4cc });
  mb.use(WARM, M.EMISSIVE, 130);
  for (const k of b - a > 3 ? [0.25, 0.75] : [0.5])
    mb.box(lerp(a, b, k) - 0.4, top - 0.03, z * 0.6, lerp(a, b, k) + 0.4, top - 0.03, z * 0.6 + 0.16, 'y');
  const s = Math.min((x1 - x0) * 0.8, (h - top - 0.16) * 4, 4);
  if (s > 0.8) mb.sign('h', slot ?? r.pick(FIRMH), (x0 + x1) / 2, (top + h) / 2, 0.04, s);
  for (const X of [a + 0.35, b - 0.35]) if (b - a > 2.6) planterPot(mb, X, 0.05, -0.35, 0.2, r);
}

// ------------------------------------------------------------------------------------------------ balconies and what their owners made of them
/** Balcony of one flat between x0 and x1, floor at y, storey h, depth d. k: 0 glazed in, 1 grille, 2 parapet, 3 railing, 4 corrugated sheet and glass. About 25 to 45 triangles, laundry apart. */
function cage(mb, x0, x1, y, h, d, k, hex, slab, r, top, wash = true, fine = true) {
  if (!fine) {
    const t = y + h - 0.14,
      a = x0 + 0.04,
      b = x1 - 0.04,
      D = d - 0.04,
      sh = k === 0 || k === 4;
    Bx(mb, slab, M.CONCRETE, x0, y - 0.14, 0, x1, y, d, 'xXyYZ');
    if (top) Bx(mb, slab, M.CONCRETE, x0, t, 0, x1, t + 0.12, d, 'xXyYZ');
    mb.use(hex, k === 4 ? M.CORRUGATED : M.PLASTER);
    if (sh) {
      mb.box(a, y, 0, b, y + 0.9, D, 'xXZ');
      mb.facade(a, D - 0.04, b, D - 0.04, y + 0.9, t, M.CURTAIN_GRID, 0.9, 2.2, 0xe6eef2);
      mb.use(0xb9d3e2, M.GLASS).box(a, y + 0.9, 0, b, t, D - 0.04, 'xX');
    } else {
      sheet(
        mb,
        [
          [a, 0],
          [a, D],
          [b, D],
          [b, 0],
        ],
        y,
        y + 0.9,
      );
      if (r.chance(0.4)) ac(mb, b - 0.5, y + 1.35, 0.03);
    }
    return;
  }
  const p = r.next(),
    g = r.pick([WHITE, 0x7d8b9c, 0x8fb59a, 0xc3ccd4]),
    s2 = r.fork(3);
  Bx(mb, slab, M.CONCRETE, x0, y - 0.14, 0, x1, y, d, 'xXyYZ');
  const a = x0 + 0.04,
    b = x1 - 0.04,
    D = d - 0.04,
    t = y + h - 0.14,
    e = 0.9,
    path = [
      [a, 0],
      [a, D],
      [b, D],
      [b, 0],
    ];
  if (top) Bx(mb, slab, M.CONCRETE, x0, t, 0, x1, t + 0.12, d, 'xXyYZ');
  if (k === 0 || k === 4) {
    Bx(mb, hex, k ? M.CORRUGATED : M.PLASTER, a, y, 0, b, y + e, D, 'xXZ');
    const f = 0.32 * (k ? 1 : p > 0.6 ? 1 : 0),
      Y = t - f;
    pane(mb, a, y + e, b, Y, D - 0.04);
    mb.use(0xb9d3e2, M.GLASS).box(a, y + e, 0, b, Y, D - 0.04, 'xX');
    if (f) Bx(mb, hex, k ? M.CORRUGATED : M.PLASTER, a, Y, 0, b, t, D - 0.01, 'xXyZ');
    mb.use(g, M.PLAIN);
    const n = clamp(Math.round((b - a) / 0.75), 2, 5);
    for (let i = 0; i <= n; i++) {
      const X = lerp(a, b - 0.05, i / n);
      Q(mb, X, y + e, X + 0.05, Y, D - 0.015);
    }
    mb.box(a, y + e, D - 0.04, b, y + e + 0.05, D + 0.01, 'xXyYZ');
    return;
  }
  if (k === 1) {
    mb.use(hex, M.METAL_PANEL);
    sheet(mb, path, y, y + 0.5);
    mb.use(g, M.MESH);
    sheet(mb, path, y + 0.5, t - 0.42);
    mb.use(g, M.PLAIN);
    for (const [X, Z] of [
      [a, D],
      [b, D],
    ])
      mb.cbox(X, y, Z, 0.05, t - y - 0.42, 0.05, 'xXzZ');
    mb.use(p < 0.5 ? 0x9fc3b8 : 0xc3d0d8, M.CORRUGATED);
    const Y = t - 0.42;
    mb.quad([a - 0.05, Y, D + 0.1], [b + 0.05, Y, D + 0.1], [b + 0.05, t - 0.1, 0.02], [a - 0.05, t - 0.1, 0.02]);
    mb.quad(
      [b + 0.05, Y - 0.02, D + 0.1],
      [a - 0.05, Y - 0.02, D + 0.1],
      [a - 0.05, t - 0.12, 0.02],
      [b + 0.05, t - 0.12, 0.02],
    );
  } else if (k === 2) {
    mb.use(hex, M.PLASTER);
    sheet(mb, path, y, y + e);
    strip(mb.use(mixHex(hex, 0xffffff, 0.4), M.CONCRETE), path, 0.1, y + e, y + e + 0.06, { bottom: true });
  } else railing(mb, path, y, { kind: 'bars', h: 1.05, hex: g, step: 0.24 });
  if (wash && p < 0.62 && b - a > 1.2) laundry(mb, a + 0.12, b - 0.12, t - 0.35 - (k === 1 ? 0.25 : 0), D * 0.55, s2);
  if (p > 0.45) ac(mb, p > 0.72 ? a + 0.45 : b - 0.45, k === 1 ? y + 0.02 : y + 1.35, 0.03);
}
/** Wall of old flats: nb bays from y0, n storeys. Balcony columns with their many enclosures, windows with hoods, racks and air conditioners. cols: 'B' | 'W' per bay. */
function flats(
  mb,
  P,
  L,
  y0,
  n,
  cols,
  r,
  lod,
  { d = 1, mat = M.WIN_PUNCHED, hex = P.c.wall, slab = 0xdfe0da, busy = 1, m = 0.2, wash = true, fh = P.fh } = {},
) {
  const nb = cols.length,
    s = L / nb,
    Y1 = y0 + n * fh;
  if (n < 1) return;
  mb.facade(0, 0, L, 0, y0, Y1, mat, s, fh, hex);
  const tone = cols.map(() => (r.chance(0.6) ? mixHex(hex, 0xffffff, 0.25) : vary(r, r.pick(PATCH)))),
    W = P.worn ? [3, 4, 2, 1, 2] : P.hc ? [4, 0.4, 5, 5, 0] : [4, 3, 3, 1.5, 1];
  if (lod) {
    let i = 0;
    while (i < nb) {
      if (cols[i] !== 'B') {
        i++;
        continue;
      }
      const j = lod > 1 && nb > 3 ? cols.lastIndexOf('B') : i,
        x0 = i * s + m,
        x1 = (j + 1) * s - m,
        o = loud(mb);
      o.use(tone[i], M.PLASTER).box(x0, y0 - 0.1, 0, x1, Y1, d, lod > 1 ? 'xXY' : 'xXyY');
      o.facade(x0, d, x1, d, y0 - 0.1, Y1, M.WIN_TONGLAU, s - 2 * m, fh, tone[i]);
      i = j + 1; /* lod 2: a row of many cages as one */
    }
    return;
  }
  for (let f = 0; f < n; f++)
    for (let i = 0; i < nb; i++) {
      const c = r.fork(f * 40 + i),
        k = c.next(),
        y = y0 + f * fh,
        x0 = i * s + m,
        x1 = (i + 1) * s - m,
        x = (x0 + x1) / 2;
      if (cols[i] === 'B') {
        cage(
          mb,
          x0,
          x1,
          y,
          fh,
          d,
          c.weighted([0, 1, 2, 3, 4], W),
          c.chance(0.55) ? tone[i] : vary(c, c.pick(PATCH)),
          slab,
          c,
          f === n - 1,
          wash,
          y < 26,
        );
        continue;
      }
      if (cols[i] === '-') continue;
      const w = Math.min(s * 0.6, 1.9),
        sill = y + fh * 0.3;
      if (k < 0.3 * busy) {
        const D = Math.min(0.5, d * 0.6),
          a = x - w / 2 - 0.06,
          b = x + w / 2 + 0.06,
          g = c.pick([WHITE, 0x8fb59a, 0xb9c4cc]);
        mb.use(g, M.MESH);
        sheet(
          mb,
          [
            [a, 0],
            [a, D],
            [b, D],
            [b, 0],
          ],
          sill - 0.1,
          y + fh * 0.82,
        );
        Bx(mb, g, M.PLAIN, a, sill - 0.16, 0, b, sill - 0.1, D, 'xXyYZ');
        Bx(mb, 0xb9c8cc, M.CORRUGATED, a - 0.04, y + fh * 0.82, 0, b + 0.04, y + fh * 0.82 + 0.05, D + 0.08, 'xXyYZ');
        if (c.chance(0.5)) {
          mb.use(0x6fb45c, M.LEAVES);
          for (const t of [0.25, 0.6]) mb.sphere(lerp(a, b, t), sill - 0.1, D * 0.55, 0.16, 5, 2, { half: true });
        }
      } else if (k < 0.62 * busy) {
        const D = Math.min(0.42, d * 0.5),
          Y = y + fh * 0.82;
        Bx(
          mb,
          c.pick([slab, slab, 0x8fb59a, 0xe5a58e]),
          M.PLAIN,
          x - w / 2 - 0.12,
          Y,
          0,
          x + w / 2 + 0.12,
          Y + 0.07,
          D,
          'xXyYZ',
        );
      }
      if (k > 0.35 && k < 0.35 + 0.5 * busy) ac(mb, c.chance(0.5) ? x - s * 0.17 : x + s * 0.17, y + 0.12, 0);
    }
}

// ------------------------------------------------------------------------------------------------ tower walls from vertical strips
// kinds: p pier (colour, material) | w windows | b bay window | r recess with air conditioners | g glass balconies | f fin | a pier with air conditioners.   [kind, width, { hex, mat, d, bay }]
/** Repeats a module over a wall of length L and shares what is left among the piers. The second half is mirrored. */
function lay(L, mod, { end = 0.45, gap = 0.3 } = {}) {
  const s = sum(mod.map((m) => m[1])),
    k = Math.floor((L - 2 * end + gap) / (s + gap));
  if (k < 1)
    return L > 2
      ? [
          ['p', Math.max(0.4, L * 0.2)],
          ['w', L - 2 * Math.max(0.4, L * 0.2), {}],
          ['p', Math.max(0.4, L * 0.2)],
        ]
      : [['p', L]];
  const g = (L - k * s) / (k + 1),
    o = [['p', g]];
  for (let i = 0; i < k; i++) {
    o.push(...(i >= k / 2 ? mod.slice().reverse() : mod), ['p', g]);
  }
  return o;
}
function strips(
  mb,
  list,
  y0,
  n,
  fh,
  lod,
  { hex, mat = M.TILE_SMALL, win = M.WIN_DOUBLE, slab = WHITE, r, keep = 1 } = {},
) {
  if (n < 1) return;
  const Y1 = y0 + n * fh;
  let x = 0;
  for (const [k, w, o = {}] of list) {
    const a = x,
      b = x + w,
      c = o.hex ?? hex;
    x = b;
    if (w < 0.02) continue;
    const m = (a + b) / 2;
    if (k === 'p' || k === 'a') {
      Q(mb.use(c, o.mat ?? mat), a, y0, b, Y1);
      if (k === 'a' && !lod)
        for (let i = 0; i < n; i++) if (r.next() < 0.75) ac(mb, m, y0 + i * fh + 0.35, 0, Math.min(0.72, w - 0.1));
    } else if (k === 'w') mb.facade(a, 0, b, 0, y0, Y1, o.mat ?? win, o.bay ?? w, fh, c);
    else if (k === 'f') {
      const d = o.d ?? 0.35;
      mb.use(c, o.mat ?? M.PLASTER).box(a, y0, 0, b, Y1 + (o.up ?? 0), d, 'xXZY' + (o.up ? 'z' : ''));
    } else if (k === 'b') {
      const d = o.d ?? 0.5,
        g = o.mat ?? M.WIN_RIBBON,
        e = 0.05,
        quiet = mb;
      if (d > 0.45) mb = loud(mb);
      mb.facade(a, d, b, d, y0, Y1, g, o.bay ?? w, fh, c);
      mb.facade(b, d, b, 0, y0, Y1, g, d, fh, c);
      mb.facade(a, 0, a, d, y0, Y1, g, d, fh, c);
      mb.use(c, mat).box(a, y0, 0, b, Y1, d, 'yY');
      if (!lod) {
        mb.use(o.band ?? slab, M.PLASTER);
        for (let i = 0; i < n; i += keep) {
          const y = y0 + i * fh;
          mb.box(a - e, y - 0.12, 0, b + e, y + 0.2, d + e, 'xXyYZ');
        }
      }
      mb = quiet;
    } else if (k === 'r') {
      const d = o.d ?? 0.7;
      if (lod) {
        mb.facade(a, 0, b, 0, y0, Y1, M.LOUVER, w, fh, mixHex(c, 0x9fb4d0, 0.35));
        continue;
      }
      mb.facade(a, -d, b, -d, y0, Y1, M.WIN_SMALL, w, fh, c);
      mb.use(c, mat);
      hollow(mb, a, y0 + 0.04, -d, b, Y1, 0, 'xXyY');
      Q(mb, a, y0, b, y0 + 0.04);
      for (let i = 0; i < n; i++) {
        const y = y0 + i * fh,
          hi = y > 40;
        if (i && !(hi && i % 2)) Bx(mb, slab, M.CONCRETE, a, y - 0.1, -d, b, y, -0.06, 'yYZ');
        if (r.next() < (hi ? 0.4 : 0.85)) ac(mb, m, y + 0.02, -d + 0.05, Math.min(0.74, w - 0.12));
        if (i % 2 === 0 || w > 1) Q(mb.use(slab, M.LOUVER, 10, 9), a, y + 0.02, b, y + 0.55, -0.1);
      }
    } else if (k === 'g') {
      const d = o.d ?? 0.9;
      if (lod) {
        mb.use(c, M.PLASTER).box(a, y0, 0, b, Y1, d, 'xXyY');
        mb.facade(a, d, b, d, y0, Y1, M.BALCONY_GLASS, w, fh, c);
        continue;
      }
      mb.facade(a, 0, b, 0, y0, Y1, M.WIN_HOTEL, w, fh, c);
      for (let i = 0; i < n; i++) {
        const y = y0 + i * fh,
          z = d - 0.06,
          u = r.next();
        mb.use(slab, M.PLASTER).box(a, y - 0.16, 0, b, y + (i ? 0 : 0.03), d, 'xXyYZ');
        mb.use(o.glass ?? 0xb9d9ea, M.GLASS);
        sheet(
          mb,
          [
            [a + 0.06, 0],
            [a + 0.06, z],
            [b - 0.06, z],
            [b - 0.06, 0],
          ],
          y,
          y + 1.05,
        );
        if (u < 0.16 && y < 36) planterPot(mb, lerp(a, b, 0.2 + u * 3), y, d * 0.5, 0.15, r);
      }
    }
  }
}

// ------------------------------------------------------------------------------------------------ roofs and backs
/** Huts of corrugated sheet on a flat roof (rooftop dwellings). Returns the rectangles they stand on. */
function huts(mb, q, y, r, n, lod, avoid = []) {
  const U = avoid.slice(),
    W = q.x1 - q.x0 - 1,
    D = q.z1 - q.z0 - 1,
    out = [];
  for (let i = 0; i < n; i++) {
    const w = Math.min(r.f(2.2, 4.4), W * 0.7),
      d = Math.min(r.f(2, 3.6), D * 0.55),
      h = r.f(2.1, 2.5),
      rise = r.f(0.25, 0.6),
      hex = vary(r, r.pick(PATCH)),
      rf = r.pick([0x9fb4c4, 0xb9745e, 0x8fb59a, 0xc3ccd2, 0x7f9fc0]),
      s = r.fork(i),
      t = r.next();
    let e = null;
    for (let k = 0; k < 8 && !e; k++) {
      const x = q.x0 + 0.5 + r.next() * (W - w),
        z = q.z0 + 0.5 + r.next() * (D - d),
        c = { x0: x - 0.15, z0: z - 0.2, x1: x + w + 0.15, z1: z + d + 0.3 };
      if (U.every((o) => c.x0 > o.x1 + 0.3 || c.x1 < o.x0 - 0.3 || c.z0 > o.z1 + 0.3 || c.z1 < o.z0 - 0.3)) e = c;
    }
    if (!e || w < 1.6 || d < 1.4) continue;
    U.push(e);
    out.push(e);
    const x0 = e.x0 + 0.15,
      x1 = e.x1 - 0.15,
      z0 = e.z0 + 0.2,
      z1 = e.z1 - 0.3;
    if (lod) {
      mb.use(hex, M.CORRUGATED).box(x0, y, z0, x1, y + h, z1, 'xXzZ');
      mb.use(rf, M.ROOF_METAL).box(x0, y + h, z0, x1, y + h, z1, 'Y');
      continue;
    }
    mb.use(hex, t < 0.65 ? M.CORRUGATED : M.PLASTER).box(x0, y, z0, x1, y + h, z1, 'Z');
    mb.box(x0, y, z0, x1, y + h + rise, z1, 'z');
    mb.quad([x1, y, z1], [x1, y, z0], [x1, y + h + rise, z0], [x1, y + h, z1]);
    mb.quad([x0, y, z0], [x0, y, z1], [x0, y + h, z1], [x0, y + h + rise, z0]);
    const k = rise / (z1 - z0),
      a = [x0 - 0.12, x1 + 0.12, z0 - 0.15, z1 + 0.25],
      ya = y + h + rise + 0.15 * k,
      yb = y + h - 0.25 * k;
    mb.use(rf, M.ROOF_METAL).quad(
      [a[0], yb + 0.07, a[3]],
      [a[1], yb + 0.07, a[3]],
      [a[1], ya + 0.07, a[2]],
      [a[0], ya + 0.07, a[2]],
    );
    mb.quad([a[1], yb, a[3]], [a[0], yb, a[3]], [a[0], ya, a[2]], [a[1], ya, a[2]]);
    mb.quad([a[0], yb, a[3]], [a[1], yb, a[3]], [a[1], yb + 0.07, a[3]], [a[0], yb + 0.07, a[3]]);
    mb.quad([a[0], ya, a[2]], [a[0], yb, a[3]], [a[0], yb + 0.07, a[3]], [a[0], ya + 0.07, a[2]]);
    mb.quad([a[1], yb, a[3]], [a[1], ya, a[2]], [a[1], ya + 0.07, a[2]], [a[1], yb + 0.07, a[3]]);
    onSide(mb, { x0, x1, z0, z1 }, 'f', (l) => {
      Bx(mb, 0x8fa6b8, M.PLAIN, 0.2, y, 0, 0.95, y + 1.9, 0.04, 'xXYZ');
      if (l > 2) pane(mb, 1.2, y + 0.95, l - 0.25, y + 1.75, 0.04);
    });
    if (t > 0.5) {
      mb.use(0xb98a5e, M.PLAIN);
      for (const u of [0.3, 0.7])
        (mb
          .push()
          .translate(lerp(x0, x1, u), lerp(yb, ya, 0.5) + 0.07, (z0 + z1) / 2)
          .cbox(0, 0, 0, 0.35, 0.14, 0.2),
          mb.pop());
    }
  }
  return out;
}
/** Everything on a roof. hut: number of huts, bill: chance of a big sign at the street edge, big: plant of an office tower. */
function roofLife(
  mb,
  P,
  q,
  y,
  tag,
  lod,
  {
    hut = 0,
    bill = 0,
    dens = 0.6,
    big = false,
    garden = false,
    solar = false,
    margin,
    slots,
    heli = false,
    avoid = [],
  } = {},
) {
  const r = P.S('roof' + tag),
    W = q.x1 - q.x0,
    D = q.z1 - q.z0,
    u = r.next(),
    s = r.uint(),
    w = Math.min(W - 1.2, r.f(4, 11)),
    sl = r.pick(slots ?? (P.hc ? FIRMH : BOARD)),
    kind = r.next(),
    nc = r.pick(NEON),
    used = avoid.slice();
  mb = loud(mb); // huts, stair houses, tanks and big signs show in the outline
  if (u < bill && W > 4 && D > 5) {
    const h = w / 4 + 0.2,
      x = (q.x0 + q.x1) / 2,
      z = q.z1 - 0.45;
    used.push({ x0: x - w / 2 - 0.2, x1: x + w / 2 + 0.2, z0: z - 1.6, z1: q.z1 });
    billboardFrame(
      mb,
      x,
      z,
      y,
      w,
      h,
      { slot: sl, legs: kind < 0.5 ? 1.5 : 2.4, hex: P.hc ? 0xf4f1ea : 0x5b6fb5 },
      null,
      lod,
    );
    if (!lod && !P.hc)
      neonOutline(
        mb,
        [
          [x - w / 2, y + (kind < 0.5 ? 1.5 : 2.4) - 0.12, z + 0.02],
          [x + w / 2, y + (kind < 0.5 ? 1.5 : 2.4) - 0.12, z + 0.02],
        ],
        { hex: nc },
      );
  }
  const h = huts(mb, q, y, r.fork('h'), Math.min(hut, Math.floor((W * D) / 26)), lod, used);
  roofClutter(
    mb,
    q.x0,
    q.z0,
    q.x1,
    q.z1,
    y,
    r.fork(s),
    {
      density: dens,
      big,
      garden,
      solar,
      helipad: heli,
      hex: P.c.side,
      avoid: [...used, ...h],
      ...(margin ? { margin } : {}),
    },
    lod,
  );
}
/** Life on the rear wall: drain pipes, air conditioners, a kitchen duct, a door and the bins in the yard. */
function rear(mb, P, v, lod, { y1 = v.y1, busy = 0.7 } = {}) {
  if (lod) return;
  const r = P.S('rear' + Math.round(v.y0)),
    e = v.E.filter((k) => k.s === 'b').sort((a, b) => b.L - a.L)[0];
  if (!e) return;
  const free = v.y0 ? 0.5 : P.B;
  onWall(mb, ...e.pts[0], ...e.pts[1], (L) => {
    const nb = Math.max(1, Math.round(L / 3)),
      s = L / nb,
      y0 = v.y0 || P.f0,
      n = Math.round((y1 - y0) / P.fh),
      pipe = r.pick([0xb9c4cc, 0xd98b66, 0xc9d2d8]);
    for (let i = 0; i <= nb; i++) {
      const x = clamp(i * s, 0.3, L - 0.3),
        k = r.next();
      if (k < 0.6) pipeRun(mb, x, v.y0 ? v.y0 + 1.2 : 0.1, y1 - 0.2, 0, { n: k < 0.25 && s > 1.5 ? 2 : 1, hex: pipe });
    }
    if (free > 0.5)
      for (let i = 0; i < nb; i++)
        for (let f = 0; f < Math.min(n, 14); f++)
          if (r.next() < busy * 0.6) ac(mb, (i + 0.5) * s, y0 + f * P.fh + 0.25, 0);
    if (!v.y0 && L > 3 && P.B > 0.7) {
      door(mb, (Math.floor(nb / 2) + 0.5) * s, 0, 0, 0.9, 2.05, { kind: 'metal' });
      if (P.B > 1.2 && L > 5) trashCorner(mb, 0.35, 0.27, Math.min(2.4, L * 0.35), P.B - 0.5, 0, {}, r);
    }
  });
}
/** Painted advertisement on a blind side wall, as high up as the wall allows. */
function paintAd(mb, P, v, s, lod) {
  if (!s || lod > 1 || P.G[s] < 0.075) return;
  const r = P.S('ad');
  onSide(mb, v.q, s, (L) => {
    const H = v.y1 - v.y0,
      tall = r.chance(0.5),
      hex = vary(r, r.pick([0x4f78c0, 0xe5836a, 0x3f9a8a, 0xf2c14c, 0xf4f1ea, 0xc8586a])),
      sl = tall ? r.pick(NEONV) : r.pick(BOARD),
      w = Math.min(L * 0.62, tall ? (H * 0.55) / 4 : 7.5, tall ? 2.6 : 9),
      h = tall ? w * 4 : w / 4;
    if (w < 1.2) return;
    const x = clamp(r.f(0.3, 0.7) * L, w / 2 + 0.5, L - w / 2 - 0.5),
      y = v.y1 - h / 2 - r.f(0.5, 1.2);
    if (!tall) {
      Q(
        mb.use(hex, M.PLASTER),
        x - w / 2 - 0.3,
        Math.max(v.y0 + 0.5, y - h / 2 - w * 0.5),
        x + w / 2 + 0.3,
        y + h / 2 + 0.3,
        0.03,
      );
      mb.sign('h', sl, x, y, 0.062, w);
      const Y = y - h / 2 - w * 0.08,
        s2 = w * 0.32;
      if (Y - s2 > v.y0 + 0.6 && Y - s2 > y - h / 2 - w * 0.5 + 0.05)
        mb.sign('s', r.i(7, 30), x, Y - s2 / 2, 0.062, s2, s2);
    } else {
      Q(mb.use(hex, M.PLASTER), x - w / 2 - 0.2, y - h / 2 - 0.2, x + w / 2 + 0.2, y + h / 2 + 0.2, 0.03);
      mb.sign('v', sl, x, y, 0.062, w);
    }
  });
}
/** The finishing calls every builder shares. */
const shell = (mb, P, lod) => {
  walls(mb, P, lod);
  roofs(mb, P, lod);
};

// ================================================================================================ registry
export const archetypes = [];
/** a: id, zh, w, d, floors, floorH, int, corner, z (weights { '': general, tl: 湾仔町, hc: 鹭湾 }), plan(b, rng) -> P, draw(mb, P, lod). */
function reg(a) {
  for (const [k, z] of Object.entries(a.z))
    archetypes.push({
      id: `vhk_${a.id}${k ? '_' + k : ''}`,
      zh: a.zh,
      zones: { VERTICAL: z },
      w: a.w,
      d: a.d,
      floors: a.floors,
      floorH: a.floorH ?? 3.1,
      int: k ? [0, 1] : (a.int ?? [0, 1]),
      ...(a.corner ? { corner: a.corner } : {}),
      ...(a.slope === false ? { slope: false } : {}),
      ...(k ? { style: k === 'tl' ? 'tonglau' : 'hkcentral' } : {}),
      ...(a.step ? { step: true } : {}),
      build(b, mb, lod, rng) {
        a.draw(mb, a.plan({ ...b, quarter: k }, rng), lod);
      },
      far(b, rng) {
        return farOf(a.plan({ ...b, quarter: k }, rng));
      },
    });
}

// ================================================================================================ old: shop houses
/** 骑楼: arcade over the pavement, deep verandahs between party walls, ornamental parapet. */
reg({
  id: 'verandah',
  zh: '骑楼唐楼',
  w: [3.5, 11],
  d: [6.4, 30],
  floors: [2, 7],
  floorH: 3.3,
  int: [0, 0.95],
  z: { '': 0.9, tl: 1, hc: 0.25 },
  plan(b, rng) {
    const P = plan(b, rng, { front: [0.3, 0.6], f0: [4, 4.6] }),
      r = P.S('v');
    P.A = Math.min(r.f(1.9, 2.5), P.D * 0.3);
    P.V = P.A - 0.45;
    P.nb = Math.max(1, Math.round(P.L / 3.7));
    P.arch = r.chance(0.4);
    P.rail = r.pick(['wall', 'bars', 'urn', 'wall']);
    P.trim = mixHex(P.c.wall, 0xffffff, 0.5);
    P.enc = range(P.n).map(() => range(P.nb).map(() => r.chance(P.hc ? 0.1 : P.worn ? 0.5 : 0.3)));
    P.ped = r.pick(['step', 'arc', 'tri', 'ogee', null]);
    P.ph = r.f(1.1, 1.9);
    P.edge = r.pick(['cornice', 'coping', 'plain']);
    P.doors = r.pick([M.WIN_ARCH, M.WIN_TONGLAU, M.WIN_HOTEL]);
    P.U = shopUnits(P, P.S('shops'), P.L - 0.44, { w: [2.8, 4.4], mix: P.tl || P.hc ? undefined : 'old' });
    vol(P, P.q, 0, P.H, {
      fm: M.WIN_TONGLAU,
      own: 'gu',
      bay: P.L / P.nb,
      rm: P.worn ? M.WIN_TONGLAU : M.WIN_SMALL,
      sm: r.chance(0.5) ? M.PLASTER : M.WIN_SMALL,
      ad: P.st ? null : r.chance(0.3) ? r.pick(['l', 'r']) : null,
      par: { kind: P.edge, h: 1.05, hex: P.c.wall },
    });
    return P;
  },
  draw(mb, P, lod) {
    const { q, L, f0, fh, n, H, A, V, nb, c } = P,
      v = P.vols[0],
      t = 0.22,
      r = P.S('draw');
    shell(mb, P, lod);
    mb = hush(mb, lod);
    if (lod < 2) ground(mb, P, lod, { back: A });
    onSide(mb, q, 'f', () => {
      const s = (L - 2 * t) / nb,
        S = f0 - 0.32;
      at(mb, t, 0, -A, 0, () => shops(mb, P, P.U, S, P.S('front'), lod));
      mb.use(c.wall, M.PLASTER);
      hollow(mb, t, 0, -A, L - t, S, 0, 'xXY');
      for (const X of [0, L - t]) Q(mb, X, 0, X + t, H);
      Q(mb, t, S, L - t, f0);
      const px = range(nb - 1).map((i) => t + (i + 1) * s);
      for (const X of px) mb.use(c.wall, M.PLASTER).cbox(X, 0, -0.24, 0.42, S, 0.42, 'xXzZ');
      if (lod) {
        mb.facade(t, 0, L - t, 0, f0, H, M.WIN_TONGLAU, s, fh, c.wall);
      } else {
        mb.facade(t, -V, L - t, -V, f0, H, P.doors, 1.5, fh, mixHex(c.wall, 0xffffff, 0.2));
        mb.use(c.wall, M.PLASTER);
        for (const [X, f] of [
          [t, 'X'],
          [L - t, 'x'],
        ])
          mb.box(X, f0, -V, X, H, 0, f);
        for (let i = 0; i < n; i++) {
          const y = f0 + i * fh,
            T = y + fh - 0.24,
            k = P.rail;
          mb.use(0xd9d2c4, M.TILE_SMALL).box(t, y, -V, L - t, y, 0, 'Y');
          mb.use(P.trim, M.PLASTER).box(t, T, -V, L - t, T, 0, 'y');
          if (!P.arch || i === n - 1) Q(mb.use(c.wall, M.PLASTER), t, T, L - t, i === n - 1 ? H : y + fh);
          for (let j = 0; j < nb; j++) {
            const x0 = t + j * s + (j ? 0.13 : 0),
              x1 = t + (j + 1) * s - (j < nb - 1 ? 0.13 : 0),
              e = P.enc[i][j];
            if (P.arch && i < n - 1)
              arch(mb.use(c.wall, M.PLASTER), x0, x1, T - Math.min(0.75, s * 0.2), y + fh, 0, 0.2, 7);
            const hd = P.arch && i < n - 1 ? T - Math.min(0.75, s * 0.2) : T;
            if (e) {
              const m = r.pick([0x8fb59a, 0xf4f2ec, 0xb98a5e, 0x7fa6c4]);
              Bx(mb, m, M.PLASTER, x0, y, -0.18, x1, y + 0.95, -0.06, 'zZY');
              sash(mb, x0, y + 0.95, x1, hd, -0.08, { nx: Math.max(2, Math.round((x1 - x0) / 0.7)), ny: 2, hex: m });
              at(mb, 0, 0, -0.14, Math.PI, () => pane(mb.use(m), -x1, y + 0.95, -x0, hd, 0.03));
            } else {
              if (k === 'wall') {
                Bx(mb, P.trim, M.PLASTER, x0, y, -0.2, x1, y + 0.9, -0.06, 'zZ');
                Bx(mb, c.wall, M.PLASTER, x0, y + 0.9, -0.25, x1, y + 0.98, -0.02, 'yYzZ');
                const m = Math.max(1, Math.round((x1 - x0) / 1.1));
                for (let a = 0; a < m; a++)
                  Q(
                    mb.use(c.accent, M.PLAIN),
                    lerp(x0, x1, (a + 0.2) / m),
                    y + 0.25,
                    lerp(x0, x1, (a + 0.8) / m),
                    y + 0.68,
                    -0.035,
                  );
              } else if (k === 'bars')
                railing(
                  mb,
                  [
                    [x0 + 0.05, -0.12],
                    [x1 - 0.05, -0.12],
                  ],
                  y,
                  { kind: 'bars', h: 1, hex: 0x5f8a78, step: 0.26 },
                );
              else {
                mb.use(P.trim, M.PLASTER).box(x0, y + 0.82, -0.24, x1, y + 0.95, -0.04, 'yYzZ');
                const m = Math.max(2, Math.round((x1 - x0) / 0.36));
                for (let a = 0; a < m; a++)
                  mb.cyl(lerp(x0, x1, (a + 0.5) / m), y, -0.14, 0.09, 0.82, 5, { r1: 0.05, cap: false });
              }
              const u = r.next();
              if (u < 0.4 && !P.hc && V > 0.7)
                laundry(mb, x0 + 0.15, x1 - 0.15, hd - 0.35, -V * 0.55, r.fork(i * 9 + j));
              else if (u < 0.62) lantern(mb, (x0 + x1) / 2, hd - 0.03, -0.5, 0.2);
              if (u > 0.3 && V > 0.7)
                for (const a of [0.2, 0.75]) planterPot(mb, lerp(x0, x1, a), y, -0.45, 0.14, r.fork(i * 7 + j + a));
              if (u > 0.55) ac(mb, x1 - 0.55, y + 2, -V + 0.03);
            }
            if (j)
              (mb.use(c.wall, M.PLASTER).box(x0 - 0.26, y, -0.26, x0, y + fh, 0, 'xXz'),
                Q(mb, x0 - 0.26, y, x0, P.arch && i < n - 1 ? y + fh : T));
          }
        }
      }
      if (P.ped && L > 3.4)
        pediment(
          mb,
          L / 2,
          H + 1.05,
          Math.min(L * 0.72, 5.5),
          P.ph,
          P.ped,
          P.trim,
          lod,
          r.pick([96, 98, 99, 104, 108, 102]),
          r.pick([0xb5463a, 0x3f7a6a, 0x4a5a94]),
        );
      const w = P.tl ? 1.2 : 0.95;
      blades(mb, P, 0.14, f0 + 0.2, H, P.S('b1'), lod, { n: P.hc ? 1 : 2, w });
      if (L > 5) blades(mb, P, L - 0.14, f0 + 0.4, H, P.S('b2'), lod, { n: P.tl ? 2 : 1 });
      sboard(
        mb,
        L / 2,
        f0 - 0.28,
        Math.min(L * 0.5, 2.6),
        r.pick(TR[(P.U.find((u) => u.t) || { t: 'tea' }).t].h),
        lod,
        0xb5463a,
      );
      if (!lod) {
        mb.use(WARM, M.EMISSIVE, 120);
        for (let j = 0; j < nb; j++) {
          const x = t + (j + 0.5) * s;
          mb.box(x - 0.5, S - 0.07, -A * 0.5 - 0.06, x + 0.5, S, -A * 0.5 + 0.06, 'xXyzZ');
        }
      }
    });
    paintAd(mb, P, v, v.ad, lod);
    rear(mb, P, v, lod);
    roofLife(mb, P, q, H, 0, lod, { hut: P.hc ? 0 : P.worn ? 2 : 1, dens: 0.5 });
  },
});

/** 1950s house of flats: long streamlined balconies, stair with ventilation blocks behind a tall fin. */
reg({
  id: 'deco',
  zh: '流线型旧楼',
  w: [3.6, 17],
  d: [6.4, 26],
  floors: [4, 9],
  int: [0, 0.9],
  z: { '': 1, tl: 1, hc: 0.35 },
  plan(b, rng) {
    const P = plan(b, rng, { front: [0.45, 0.8] }),
      r = P.S('v');
    P.d = Math.min(r.f(0.9, 1.15), P.F + 0.55);
    P.left = r.chance(0.5);
    P.sw = clamp(P.L * 0.28, 1.35, 2.2);
    P.round = r.chance(0.5);
    P.fin = r.chance(0.6);
    P.trim = r.chance(0.5) ? WHITE : mixHex(P.c.wall, 0xffffff, 0.35);
    P.band = r.chance(0.5) ? P.c.wall2 : r.pick(VIVID);
    P.nu = Math.max(1, Math.round((P.L - P.sw) / 4.2));
    P.U = shopUnits(P, P.S('shops'), P.L);
    vol(P, P.q, 0, P.H, {
      fm: M.WIN_TONGLAU,
      own: 'gu',
      bay: 2.6,
      rm: M.WIN_TONGLAU,
      ad: P.st ? null : r.chance(0.35) ? r.pick(['l', 'r']) : null,
      par: { kind: r.pick(['plain', 'coping', P.fin ? 'plain' : 'rail']), h: 1.1, hex: P.c.wall },
    });
    return P;
  },
  draw(mb, P, lod) {
    const { q, L, f0, fh, n, H, c } = P,
      v = P.vols[0],
      r = P.S('draw');
    shell(mb, P, lod);
    mb = hush(mb, lod);
    if (lod < 2) ground(mb, P, lod);
    dress(mb, P, v, (l, e) => {
      if (e.s !== 'f') {
        mb.facade(0, 0, l, 0, 0, f0, M.SHOPFRONT, 4, f0, c.wall);
        flats(
          mb,
          P,
          l,
          f0,
          n,
          range(Math.max(1, Math.round(l / 3))).map((i) => 'W-WB'[i % 4]),
          P.S('side'),
          lod,
          { d: Math.min(0.6, P.G[P.st] + 0.3) },
        );
        return;
      }
      shops(mb, P, P.U, f0, P.S('front'), lod);
      const a = P.left ? P.sw : 0,
        z = P.left ? L : L - P.sw,
        s0 = P.left ? 0 : L - P.sw,
        s1 = P.left ? P.sw : L;
      mb.facade(a, 0, z, 0, f0, H, M.WIN_DOUBLE, 2.4, fh, c.wall);
      Q(mb.use(c.wall, M.PLASTER), s0, f0, s1, H);
      const x0 = a + 0.28,
        x1 = z - 0.28,
        d = P.d,
        fx = P.left ? P.sw : L - P.sw; // stair
      if (lod) {
        const quiet = mb;
        mb = loud(mb);
        mb.facade(x0, d, x1, d, f0, H, M.BALCONY_RAIL, (x1 - x0) / P.nu, fh, mixHex(P.trim, P.band, 0.6));
        mb.use(P.trim, M.PLASTER).box(x0, f0, 0, x1, H, d, 'xXyY');
        mb = quiet;
        mb.facade(s0 + 0.35, 0.1, s1 - 0.35, 0.1, f0 + 0.4, H - 0.3, M.LOUVER, 1.2, fh, 0xb9c4cc);
      } else {
        for (let i = 0; i < n; i++) {
          const y = f0 + i * fh,
            k = r.next(),
            f = r.next();
          balcony(mb, x0, x1, 0, y, {
            depth: d,
            rail: 'wall',
            hex: P.band === c.wall2 && i % 2 ? P.trim : P.band,
            slab: P.trim,
            h: 0.95,
            curve: P.round && x1 - x0 > 2.4,
          });
          if (k < (P.hc ? 0.1 : 0.35) && !P.round) {
            const w = (x1 - x0) / P.nu,
              u = r.i(0, P.nu - 1),
              p = x0 + u * w + 0.03,
              g = p + w - 0.06,
              Y = y + fh - (i < n - 1 ? 0.16 : 0.3);
            pane(mb, p, y + 1.02, g, Y, d - 0.1);
            mb.use(0xb9d3e2, M.GLASS).box(p, y + 1.02, 0, g, Y, d - 0.1, 'xX' + (i < n - 1 ? '' : 'Y'));
            mb.use(WHITE, M.PLAIN);
            const m = Math.max(2, Math.round((g - p) / 0.8));
            for (let j = 0; j <= m; j++)
              Q(mb, lerp(p, g - 0.05, j / m), y + 1.02, lerp(p, g - 0.05, j / m) + 0.05, Y, d - 0.075);
          } else {
            if (f < 0.55 && !P.hc)
              laundry(mb, x0 + 0.4, Math.min(x1 - 0.4, x0 + 3), y + fh - 0.45, d * 0.55, r.fork(i));
            if (f > 0.4) ac(mb, x1 - 0.6, y + 2.05, 0.03);
            if (f > 0.7) planterPot(mb, x0 + 0.7, y, d * 0.5, 0.14, r.fork(i + 50));
          }
          const m = (s0 + s1) / 2,
            w = Math.min(P.sw - 0.7, 1.3),
            nx = 4,
            ny = 4;
          Bx(mb, P.trim, M.PLASTER, m - w / 2 - 0.08, y + 0.7, 0, m + w / 2 + 0.08, y + 2.35, 0.06, 'xXyYZ');
          mb.use(0x6f8398, M.PLAIN);
          for (let g = 0; g < nx; g++)
            for (let h = 0; h < ny; h++)
              Q(
                mb,
                m - w / 2 + ((g + 0.14) * w) / nx,
                y + 0.76 + ((h + 0.14) * 1.52) / ny,
                m - w / 2 + ((g + 0.86) * w) / nx,
                y + 0.76 + ((h + 0.86) * 1.52) / ny,
                0.085,
              );
        }
      }
      if (P.fin && L > 4.2) {
        const D = Math.min(d + 0.12, P.F + 0.68);
        mb.use(P.trim, M.PLASTER).box(fx - 0.13, f0, 0, fx + 0.13, H + 2.4, D, 'xXyYZ');
        mb.box(fx - 0.13, H, -0.6, fx + 0.13, H + 2.4, 0, 'xXYz');
        const sl = r.pick([56, 62, 75, 69]);
        const w = Math.min(D - 0.1, 0.9);
        if (!lod)
          for (const k of [-1, 1]) mb.sign('v', sl, fx + k * 0.155, H + 2 - w * 2, D / 2, w, w * 4, (k * Math.PI) / 2);
      }
      blades(mb, P, P.left ? L - 0.13 : 0.13, f0 + 0.2, H, P.S('b1'), lod, { n: P.tl ? 3 : 2 });
      if (P.tl && L > 6) blades(mb, P, P.left ? 0.13 : L - 0.13, f0 + 0.6, H, P.S('b2'), lod, { n: 1 });
    });
    paintAd(mb, P, v, v.ad, lod);
    rear(mb, P, v, lod);
    roofLife(mb, P, q, H, 0, lod, {
      hut: P.hc ? 0 : 2,
      dens: 0.6,
      avoid: P.fin ? [{ x0: q.x0, x1: q.x1, z0: q.z1 - 0.9, z1: q.z1 }] : [],
    });
  },
});

/** Corner house with a rounded front: balconies run round the corner, a drum or a big sign on the roof. Street on the side given by the flags of the lot. */
const ringPath = (v, s0) => {
  const i = v.E.findIndex((e) => e.s === 'c'),
    A = v.E[(i + v.E.length - 1) % v.E.length],
    C = v.E[i],
    B = v.E[(i + 1) % v.E.length],
    p = [A.pts[0], ...C.pts, B.pts[1]];
  const cut = (a, b, k) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]),
      t = Math.min(k / l, 0.45);
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  };
  return [cut(p[0], p[1], s0), ...p.slice(1, -1), cut(p[p.length - 1], p[p.length - 2], s0)];
};
reg({
  id: 'corner',
  zh: '弧角唐楼',
  corner: 'only',
  w: [6.5, 40],
  d: [7, 40],
  floors: [3, 14],
  int: [0, 1],
  z: { '': 5, tl: 6, hc: 3 },
  plan(b, rng) {
    if (!(b.flags & (BFLAG.SIDE_L | BFLAG.SIDE_R))) b = { ...b, flags: b.flags | BFLAG.SIDE_R };
    const P = plan(b, rng, { front: [0.55, 0.9], f0: [4, 4.6] }),
      r = P.S('v');
    P.k = P.st === 'r' ? 'fr' : 'fl';
    P.R = Math.min(r.f(3, 6), P.L * 0.45, P.D * 0.45);
    P.d = Math.min(r.f(0.8, 1.05), P.G[P.st] + 0.15, P.F + 0.5);
    P.glass = r.chance(P.hc ? 0.6 : 0.12);
    P.trim = r.chance(0.6) ? WHITE : P.c.wall2;
    P.band = r.chance(0.5) ? P.c.wall : r.pick(VIVID);
    P.enc = range(P.n).map(() => [r.next(), r.f(0, 0.6), r.f(0.25, 0.7)]);
    P.top = r.pick(['drum', 'sign', 'none', 'pav']);
    const poly = roundedCorner(P.q, P.R, [P.k], 7);
    vol(P, poly, 0, P.H, {
      fm: P.glass ? M.CURTAIN_GRID : r.pick([M.WIN_TONGLAU, M.WIN_DOUBLE, M.WIN_PUNCHED]),
      own: 'g',
      bay: 2.4,
      rm: M.WIN_TONGLAU,
      par: { kind: r.pick(['cornice', 'coping', 'plain']), h: 1.1, hex: P.c.wall },
    });
    if (P.top === 'pav' && P.L > 9 && P.D > 9)
      vol(P, inset(P.q, 2.2, 1.8, 2), P.H, P.H + P.fh, {
        own: '',
        par: { kind: 'plain', h: 0.5 },
        sm: M.WIN_PUNCHED,
        sh: P.c.wall2,
        hex: P.c.wall2,
      });
    return P;
  },
  draw(mb, P, lod) {
    const { q, f0, fh, n, H, c, d } = P,
      v = P.vols[0],
      r = P.S('draw');
    shell(mb, P, lod);
    mb = hush(mb, lod);
    if (lod < 2) ground(mb, P, lod, { foot: [] });
    const path = ringPath(v, 0.35),
      C = v.E.find((e) => e.s === 'c');
    dress(mb, P, v, (l, e) =>
      shops(mb, P, shopUnits(P, P.S('u' + e.s), l, { stair: e.s === 'f' }), f0, P.S('s' + e.s), lod),
    );
    run(mb, C.pts, 0, f0, M.STORE_GLASS, 2.2, f0, c.wall);
    if (!lod) {
      strip(mb.use(r.pick([0xe5522f, 0x3f9a78, 0x4a5a94, 0xef8a4a]), M.PLAIN), C.pts, 0.1, f0 - 0.95, f0 - 0.25, {
        off: 0.09,
        bottom: true,
      });
      const m = C.pts[4] || C.pts[3],
        g = C.pts[3],
        a = Math.atan2(g[1] - m[1], m[0] - g[0]),
        w = Math.min(C.L * 0.2, 1.9);
      at(mb, (m[0] + g[0]) / 2, 0, (m[1] + g[1]) / 2, a, () => mb.sign('h', r.pick(BOARD), 0, f0 - 0.6, 0.2, w));
    }
    for (let i = 0; i < n; i++) {
      const y = f0 + i * fh,
        [k, a, w] = P.enc[i];
      if (P.glass) {
        if (!lod) strip(mb.use(P.trim, M.PLASTER), path, 0.45, y - 0.14, y + 0.14, { off: 0.225, bottom: true });
        continue;
      }
      if (lod) {
        strip(
          (i && i < n - 1 ? mb : loud(mb)).use(i % 2 ? P.band : P.trim, M.PLASTER),
          path.filter((e, j) => j < 2 || j > path.length - 3 || j % 3 === 1),
          d,
          y - 0.15,
          y + 0.9,
          { off: d / 2, bottom: true },
        );
        continue;
      }
      strip(mb.use(P.trim, M.CONCRETE), path, d, y - 0.15, y, { off: d / 2, bottom: true });
      strip(mb.use(P.band, M.PLASTER), path, 0.1, y, y + 0.88, { off: d - 0.08, top: false });
      strip(mb.use(P.trim, M.PLASTER), path, 0.16, y + 0.88, y + 0.95, { off: d - 0.08, bottom: true });
      if (k < (P.hc ? 0.15 : 0.6)) {
        const T = path.length - 1,
          i0 = clamp(Math.floor(a * T), 0, T - 1),
          i1 = clamp(i0 + Math.max(1, Math.round(w * T)), i0 + 1, T),
          out = off(path, d - 0.08),
          seg = out.slice(i0, i1 + 1),
          inn = path.slice(i0, i1 + 1),
          Y = y + fh - 0.15;
        run(mb, seg, y + 0.95, Y, M.CURTAIN_GRID, 0.9, fh * 0.62, 0xe6eef2);
        mb.use(0xb9d3e2, M.GLASS);
        for (const [p, g] of [
          [inn[0], seg[0]],
          [seg[seg.length - 1], inn[inn.length - 1]],
        ])
          mb.quad([p[0], y + 0.95, p[1]], [g[0], y + 0.95, g[1]], [g[0], Y, g[1]], [p[0], Y, p[1]]);
        if (i === n - 1) {
          mb.use(P.trim, M.PLASTER);
          for (let j = 0; j + 1 < seg.length; j++)
            mb.quad(
              [inn[j][0], Y, inn[j][1]],
              [seg[j][0], Y, seg[j][1]],
              [seg[j + 1][0], Y, seg[j + 1][1]],
              [inn[j + 1][0], Y, inn[j + 1][1]],
            );
        }
      }
    }
    if (!lod)
      dress(mb, P, v, (l, e) => {
        const g = P.S('ac' + e.s),
          m = Math.max(1, Math.round(l / 2.4));
        for (let i = 0; i < n; i++)
          for (let j = 0; j < m; j++) {
            const u = g.next();
            if (!P.glass && u < 0.3 && (j + 1) * (l / m) < l - 0.5 && j) ac(mb, j * (l / m), f0 + i * fh + 1.9, 0);
            if (!P.glass && u > 0.72 && l / m > 1.6 && l > 3 && (j + 1) * (l / m) < l - 0.4 && (j * l) / m > 0.4)
              laundry(
                mb,
                (j * l) / m + 0.5,
                ((j + 1) * l) / m - 0.5,
                f0 + i * fh + fh - 0.5,
                d * 0.45,
                g.fork(i * 9 + j),
              );
          }
      });
    const zf = P.st === 'r' ? 0.16 : P.L - 0.16;
    onSide(mb, q, 'f', () => blades(mb, P, zf, f0 + 0.3, H, P.S('b1'), lod, { n: 2 }));
    onSide(mb, q, P.st, (l) => {
      const F = P.F;
      P.F = P.G[P.st];
      blades(mb, P, P.st === 'r' ? l - 0.16 : 0.16, f0 + 0.3, H, P.S('b2'), lod, { n: 2 });
      P.F = F;
    });
    const cx = P.st === 'r' ? q.x1 - P.R : q.x0 + P.R,
      cz = q.z1 - P.R,
      used = [];
    if (P.top === 'drum' && P.R > 2.2) {
      const R = P.R * 0.62,
        h = 3.6,
        sl = r.pick(BOARD);
      loud(mb)
        .use(P.trim, M.PLASTER)
        .cyl(cx, H, cz, R, h, lod ? 10 : 18, { cap: true });
      used.push({ x0: cx - R - 0.3, x1: cx + R + 0.3, z0: cz - R - 0.3, z1: cz + R + 0.3 });
      const w = Math.min(R * 1.15, 3.2),
        ya = P.st === 'r' ? Math.PI / 4 : -Math.PI / 4;
      for (const k of lod ? [0] : [0, -1.1, 1.1])
        at(mb, cx, H + 2.2, cz, ya + k, () => {
          Bx(
            mb,
            0xb5463a,
            M.PLAIN,
            -w / 2 - 0.08,
            -w / 8 - 0.08,
            R * 0.7,
            w / 2 + 0.08,
            w / 8 + 0.08,
            R + 0.12,
            'xXyYZ',
          );
          mb.sign('h', sl, 0, 0, R + (lod ? 0.23 : 0.145), w);
        });
      if (!lod) {
        mb.use(P.band, M.PLAIN).cyl(cx, H + h, cz, R + 0.18, 0.2, 18, { capBottom: true });
      }
    } else if (P.top === 'sign') {
      const w = Math.min(P.R * 1.3, 6),
        z = cz + P.R * 0.22;
      billboardFrame(
        loud(mb),
        cx + (P.st === 'r' ? 1 : -1) * P.R * 0.12,
        z,
        H,
        w,
        w / 4 + 0.2,
        {
          slot: r.pick(BOARD),
          yaw: P.st === 'r' ? Math.PI / 4 : -Math.PI / 4,
          legs: 1.7,
          hex: r.pick([0xb5463a, 0x5b6fb5, 0xf4f1ea]),
        },
        null,
        lod,
      );
      used.push({ x0: cx - w * 0.62, x1: cx + w * 0.62, z0: z - w * 0.62, z1: q.z1 });
    }
    const p2 = P.vols[1];
    if (p2) roofLife(mb, P, p2.q, p2.y1, 1, lod, { dens: 0.6 });
    else roofLife(mb, P, inset(q, 0.4), H, 0, lod, { hut: P.hc ? 0 : 2, dens: 0.6, avoid: used });
    rear(mb, P, v, lod);
  },
});
/** Path moved outwards (to the right of the heading) by e. */
function off(p, e) {
  const n = p.length,
    d = (u, v) => {
      const l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1;
      return [-(v[1] - u[1]) / l, (v[0] - u[0]) / l];
    };
  return p.map((q, i) => {
    const g = i ? d(p[i - 1], q) : d(q, p[1]),
      h = i < n - 1 ? d(q, p[i + 1]) : g,
      x = g[0] + h[0],
      z = g[1] + h[1],
      k = Math.max(0.3, x * x + z * z);
    return [q[0] + ((2 * x) / k) * e, q[1] + ((2 * z) / k) * e];
  });
}

/** Bays of a wall of old flats: balcony columns and window columns in a rhythm. */
const rhythm = (r, L, s = 3) => {
  const nb = Math.max(1, Math.round(L / r.f(s - 0.3, s + 0.5))),
    k = r.i(0, 3);
  return range(nb).map((i) => {
    const m = Math.min(i, nb - 1 - i);
    return nb < 3
      ? i === 0 || k > 1
        ? 'B'
        : 'W'
      : [m % 2 ? 'B' : 'W', m % 2 ? 'W' : 'B', m % 3 === 0 ? 'W' : 'B', 'B'][k];
  });
};
/** 1960s composite building: shops, two storeys of restaurants and workshops full of boards, above them flats with caged balconies. */
reg({
  id: 'composite',
  zh: '六十年代综合楼',
  w: [7.5, 40],
  d: [6.4, 40],
  floors: [5, 18],
  int: [0, 1],
  z: { '': 1.1, tl: 1.2, hc: 0.3 },
  plan(b, rng) {
    const P = plan(b, rng),
      r = P.S('v'),
      { q, L, D } = P;
    P.pn = Math.min(r.i(0, 2), Math.max(0, P.n - 3));
    P.yp = P.f0 + P.pn * P.fh;
    P.d = Math.min(r.f(0.8, 1.1), P.F + 0.55);
    P.U = shopUnits(P, P.S('shops'), L);
    P.cols = rhythm(r, L);
    P.boards = r.next();
    P.pc = r.chance(0.5) ? P.c.wall2 : r.pick(PATCH);
    const ad = P.st ? null : r.chance(0.35) ? r.pick(['l', 'r']) : null,
      o = {
        fm: M.WIN_TONGLAU,
        own: 'gu',
        wells: true,
        bay: L / P.cols.length,
        rm: M.WIN_TONGLAU,
        ad,
        par: { kind: r.pick(['plain', 'rail', 'coping']), h: 1.1, hex: P.c.wall },
      };
    let shape = box(q); // light well at the back or at one side
    if (L > 13 && D > 11 && r.chance(0.7)) {
      const w = r.f(2.6, 4),
        x = lerp(q.x0 + 4, q.x1 - 4 - w, r.next()),
        z = q.z0 + D * r.f(0.3, 0.45);
      P.rq = { ...q, z0: z };
      shape = [
        [q.x0, q.z1],
        [q.x1, q.z1],
        [q.x1, q.z0],
        [x + w, q.z0],
        [x + w, z],
        [x, z],
        [x, q.z0],
        [q.x0, q.z0],
      ];
    } else if (D > 15 && L > 7) {
      const s = P.st === 'r' || (!P.st && r.chance(0.5)) ? 1 : -1,
        w = Math.min(2.6, L * 0.25),
        a = q.z0 + D * 0.3,
        e = q.z0 + D * 0.62;
      P.rq = { ...q, z0: e };
      shape =
        s < 0
          ? [
              [q.x0, q.z1],
              [q.x1, q.z1],
              [q.x1, e],
              [q.x1 - w, e],
              [q.x1 - w, a],
              [q.x1, a],
              [q.x1, q.z0],
              [q.x0, q.z0],
            ]
          : [
              [q.x0, q.z1],
              [q.x1, q.z1],
              [q.x1, q.z0],
              [q.x0, q.z0],
              [q.x0, a],
              [q.x0 + w, a],
              [q.x0 + w, e],
              [q.x0, e],
            ];
      if (P.st || o.ad) o.ad = null;
    }
    vol(P, shape.length > 4 ? shape : q, 0, P.H, o);
    return P;
  },
  draw(mb, P, lod) {
    const { q, L, f0, fh, n, H, c, pn, yp, d } = P,
      v = P.vols[0],
      r = P.S('draw');
    shell(mb, P, lod);
    mb = hush(mb, lod);
    if (lod < 2) ground(mb, P, lod, v.poly ? { foot: [] } : {});
    dress(mb, P, v, (l, e) => {
      const main = e.s === 'f' && l > L - 0.1,
        cols = main ? P.cols : rhythm(P.S('rs'), l),
        s = l / cols.length,
        g = P.S('w' + e.i),
        dd = main ? d : Math.min(0.62, P.G[P.st] + 0.2);
      if (main) shops(mb, P, P.U, f0, P.S('front'), lod);
      else mb.facade(0, 0, l, 0, 0, f0, M.SHOPFRONT, 4, f0, c.wall);
      if (pn) {
        mb.facade(0, 0, l, 0, f0, yp, P.boards < 0.5 ? M.WIN_RIBBON : M.WIN_PUNCHED, s, fh, P.pc);
        for (let i = 0; i < pn; i++)
          for (let j = 0; j < cols.length; j++) {
            const u = g.next(),
              h = g.pick(P.hc ? FIRMH : BOARD),
              w = Math.min(s - 0.5, 3.3),
              hx = g.pick([0xf4f1ea, 0xb5463a, 0xf2d58a, 0x3f7a6a, 0x4a5a94]);
            if (u < 0.6 && main && w > 1.1) sboard(mb, (j + 0.5) * s, f0 + i * fh + 0.02, w, h, lod, hx);
          }
        if (!lod)
          for (let j = 0; j < cols.length; j++)
            Bx(
              mb,
              mixHex(P.pc, 0xffffff, 0.4),
              M.PLASTER,
              j * s + 0.17,
              yp - 0.1,
              0,
              (j + 1) * s - 0.17,
              yp + 0.12,
              0.09,
              'xXyYZ',
            );
      }
      flats(mb, P, l, yp, n - pn, cols, P.S('fl' + e.i), lod, { d: dd, slab: mixHex(c.wall, 0xffffff, 0.5) });
      if (main) {
        const nb = cols.length,
          m = P.tl ? 3 : 2,
          k = P.S('bl');
        for (let j = 0; j <= nb; j++) {
          const u = k.next(),
            x = clamp(j * s, 0.1, l - 0.1);
          if (u < (P.tl ? 0.75 : P.hc ? 0.25 : 0.5) && (lod === 0 || j % 2 === 0))
            blades(mb, P, x, f0 + 0.25, Math.min(H, f0 + (P.tl ? 6 : 4) * fh), k.fork(j), lod, { n: m });
        }
      }
    });
    paintAd(mb, P, v, v.ad, lod);
    rear(mb, P, v, lod);
    if (!lod && v.poly)
      for (const e of v.E)
        if (e.s === 'w' && e.L > 1.8 && e.L < 6)
          onWall(mb, ...e.pts[0], ...e.pts[1], (l) => {
            for (let i = 0; i < Math.min(n, 12); i++) if (r.next() < 0.6) ac(mb, l / 2, f0 + i * fh + 0.25, 0);
          });
    roofLife(mb, P, P.rq ?? q, H, 0, lod, {
      hut: P.hc ? 1 : clamp(Math.round(L / 5), 1, 6),
      bill: P.tl ? 0.6 : 0.3,
      dens: 0.7,
    });
  },
});

/** Old light-plane rule: the upper storeys step back one after the other, their terraces are lived in. */
reg({
  id: 'step',
  zh: '退台唐楼',
  step: true,
  w: [4.4, 40],
  d: [10, 40],
  floors: [7, 19],
  int: [0, 1],
  z: { '': 1, tl: 0.9, hc: 0.35 },
  plan(b, rng) {
    const P = plan(b, rng),
      r = P.S('v'),
      { q, D, L } = P,
      k = clamp(Math.floor(r.f(2, 4.99)), 1, Math.floor(D / 4.5)),
      each = P.n > 11 ? r.i(1, 2) : 1,
      st = Math.min(r.f(1.7, 2.5), (D * 0.5) / k),
      y0 = P.H - k * each * P.fh;
    P.each = each;
    P.d = Math.min(r.f(0.8, 1.05), P.F + 0.55);
    P.U = shopUnits(P, P.S('shops'), L);
    P.cols = rhythm(r, L, L < 8 ? 2.4 : 3);
    P.mode = r.i(0, 1);
    const o = { fm: M.WIN_TONGLAU, bay: L / P.cols.length, rm: M.WIN_TONGLAU },
      cop = { kind: 'coping', h: 1, hex: P.c.wall };
    for (let i = 0; i <= k; i++)
      vol(
        P,
        i ? { x0: q.x0 + 0.12 * i, x1: q.x1 - 0.12 * i, z0: q.z0 + 0.1 * i, z1: q.z1 - st * i } : q,
        i ? y0 + (i - 1) * each * P.fh : 0,
        y0 + i * each * P.fh,
        {
          ...o,
          own: i ? '' : 'gu',
          fm: i ? M.WIN_PUNCHED : M.WIN_TONGLAU,
          par: { ...cop, h: i === k ? 0.9 : 1 },
          hex: i % 2 && P.mode ? P.c.wall2 : P.c.wall,
        },
      );
    return P;
  },
  draw(mb, P, lod) {
    const { q, L, f0, fh } = P,
      v = P.vols[0],
      n = Math.round((v.y1 - f0) / fh);
    shell(mb, P, lod);
    mb = hush(mb, lod);
    if (lod < 2) ground(mb, P, lod);
    dress(mb, P, v, (l, e) => {
      const main = e.s === 'f';
      if (main) shops(mb, P, P.U, f0, P.S('front'), lod);
      else mb.facade(0, 0, l, 0, 0, f0, M.SHOPFRONT, 4, f0, P.c.wall);
      flats(mb, P, l, f0, n, main ? P.cols : rhythm(P.S('rs'), l), P.S('fl' + e.i), lod, {
        d: main ? P.d : Math.min(0.6, P.G[P.st] + 0.2),
      });
      if (main) {
        const s = l / P.cols.length,
          k = P.S('bl');
        for (let j = 0; j <= P.cols.length; j++)
          if (k.next() < (P.tl ? 0.8 : 0.45))
            blades(mb, P, clamp(j * s, 0.1, l - 0.1), f0 + 0.2, Math.min(v.y1, f0 + 5 * fh), k.fork(j), lod, { n: 2 });
      }
    });
    for (let i = 0; i + 1 < P.vols.length; i++) {
      const a = P.vols[i].q,
        b = P.vols[i + 1].q,
        y = P.vols[i].y1,
        r = P.S('t' + i),
        D = a.z1 - b.z1;
      if (lod) continue;
      const W = b.x1 - b.x0,
        m = Math.max(1, Math.round(W / 5));
      for (let j = 0; j < m; j++) {
        const x0 = lerp(b.x0, b.x1, j / m) + 0.35,
          x1 = lerp(b.x0, b.x1, (j + 1) / m) - 0.35,
          z = b.z1 + D * 0.55,
          u = r.next();
        if (u < 0.35 && !P.hc) {
          at(mb, 0, 0, b.z1, 0, () =>
            awning(mb, x0, x1, y + 2.55, 0, {
              depth: D * 0.62,
              drop: 0.3,
              hex: r.pick([0x8fb59a, 0x9fb4c4, 0xe5836a]),
              stripes: r.chance(0.4),
              rods: false,
            }),
          );
          for (const t of [0.2, 0.6]) planterPot(mb, lerp(x0, x1, t), y, z, 0.2, r);
        } else if (u < 0.65 && !P.hc) laundryFrame(mb, x0 + 0.2, Math.min(x1 - 0.2, x0 + 3), z, y, r);
        else {
          const w = (x1 - x0) / 4;
          for (let p = 0; p < 4; p++) if (r.chance(0.75)) planterPot(mb, x0 + (p + 0.5) * w, y, z, r.f(0.16, 0.28), r);
        }
      }
    }
    rear(mb, P, v, lod);
    const t = P.vols[P.vols.length - 1];
    if (P.S('ad').chance(0.3) && !P.st) paintAd(mb, P, v, P.G.l > P.G.r ? 'l' : 'r', lod);
    roofLife(mb, P, t.q, t.y1, 0, lod, { hut: P.hc ? 0 : 1, dens: 0.7 });
  },
});

/** Slab block of a housing association: colonnade, columns of balconies in a colour scale, a mural of stripes on the gable walls. */
reg({
  id: 'estate',
  zh: '彩色长屋公寓',
  w: [15, 40],
  d: [6.4, 26],
  floors: [4, 16],
  floorH: 2.9,
  int: [0, 0.85],
  z: { '': 0.8, tl: 0.55 },
  plan(b, rng) {
    const P = plan(b, rng, { front: b.d > 14 ? [1.6, 3] : [0.6, 1], f0: [3.4, 3.8], pal: PAINT }),
      r = P.S('v'),
      { q, L, D } = P;
    P.A = D > 9 ? 1.9 : 0;
    P.nb = Math.max(4, Math.round(L / r.f(2.9, 3.4)));
    P.d = Math.min(1.05, P.F + 0.5);
    const h = r.i(0, 7);
    P.scale = [VIVID[h % 8], VIVID[(h + r.i(1, 3)) % 8]];
    P.mode = r.i(0, 2);
    P.shop = P.A === 0 || r.chance(0.45);
    if (D > 17) q.z0 = q.z1 - r.f(13, 16);
    P.tone = range(P.nb).map((i) => mixHex(...P.scale, P.mode ? i / (P.nb - 1) : i % 2));
    vol(P, q, 0, P.H, {
      fm: M.BALCONY_RAIL,
      bay: L / P.nb,
      own: 'gu',
      rm: M.GALLERY,
      sm: M.PLASTER,
      sh: P.c.wall,
      par: { kind: 'coping', h: 1.1, hex: P.c.wall },
    });
    P.fac = FAR.BALCONY;
    P.U = shopUnits(P, P.S('shops'), L - 0.4, { mix: 'old' });
    return P;
  },
  draw(mb, P, lod) {
    const { q, L, f0, fh, n, H, c, A, nb, d, Z, X } = P,
      r = P.S('draw'),
      s = L / nb,
      v = P.vols[0];
    shell(mb, P, lod);
    mb = hush(mb, lod);
    if (lod < 2) ground(mb, P, lod, { back: A, foot: [{ ...q, z1: q.z1 - A }] });
    dress(mb, P, v, (l, e) => {
      if (e.s !== 'f') {
        mb.facade(0, 0, l, 0, 0, f0, M.SHOPFRONT, 4, f0, c.wall);
        Q(mb.use(c.wall, M.PLASTER), 0, f0, l, H);
        return;
      }
      const t = 0.2,
        S = f0 - 0.3;
      if (A) {
        at(mb, t, 0, -A, 0, () => {
          if (P.shop) shops(mb, P, P.U, S, P.S('front'), lod);
          else {
            mb.facade(0, 0, L - 2 * t, 0, 0, S, M.WIN_SCHOOL, 3, S, c.wall2);
          }
        });
        mb.use(c.wall, M.PLASTER);
        hollow(mb, t, 0, -A, L - t, S, 0, 'xXY');
        for (const X0 of [0, L - t]) Q(mb, X0, 0, X0 + t, S);
        Q(mb, 0, S, L, f0);
        for (let i = 1; i < nb; i++)
          if (nb < 9 || i % 2) mb.use(P.tone[i], M.PLASTER).cbox(i * s, 0, -0.25, 0.4, S, 0.4, 'xXzZ');
        if (!lod) {
          mb.use(WARM, M.EMISSIVE, 120);
          for (let i = 1; i < nb; i += 2) mb.box(i * s - 0.5, S - 0.07, -A / 2, i * s + 0.5, S, -A / 2 + 0.12, 'xXyzZ');
        }
      } else
        shops(
          mb,
          P,
          [{ ...P.U[0], x0: 0 }, ...P.U.slice(1).map((u, i, a) => (i === a.length - 1 ? { ...u, x1: L } : u))],
          f0,
          P.S('front'),
          lod,
        );
      flats(
        mb,
        P,
        L,
        f0,
        n,
        range(nb)
          .map(() => 'B')
          .map((k, i) => (P.mode === 2 && i % 3 === 1 ? 'W' : k)),
        P.S('fl'),
        lod,
        { d, busy: 0.8, m: 0.14, slab: WHITE, mat: M.WIN_DOUBLE },
      );
    });
    // stripes on the gables
    for (const e of ['l', 'r'])
      if (e !== P.st && P.G[e] > 0.07)
        onSide(mb, q, e, (l) => {
          const m = lod ? 3 : 5,
            w = (l * 0.62) / m,
            g = P.S('m' + e),
            k = g.i(0, 1),
            yb = f0 + g.i(0, 2) * fh;
          for (let i = 0; i < m; i++) {
            const h = k ? H - i * fh * 0.6 : yb + (H - yb) * (0.4 + 0.15 * i);
            Q(
              mb.use(mixHex(...P.scale, i / (m - 1)), M.PLASTER),
              l * 0.19 + i * w,
              yb,
              l * 0.19 + (i + 1) * w,
              Math.min(h, H + 0.6),
              lod ? 0.1 : 0.03,
            );
          }
        });
    if (P.F > 1.5 && !P.sd) {
      const m = Math.max(1, Math.floor(L / 9));
      for (let i = 0; i < m; i++) {
        const a = -L / 2 + (L * (i + 0.18)) / m,
          b = -L / 2 + (L * (i + 0.72)) / m;
        plantBed(
          mb,
          a,
          Z - Math.min(P.F - 0.5, 1.3),
          b,
          Z - 0.12,
          0,
          { trees: P.F > 2.2 ? 2 : 0, h: [2.3, 3.1], hedge: i % 2 === 0 },
          r,
          lod,
        );
      }
    }
    if (!lod && q.z0 > -Z + 4) {
      const y = q.z0,
        w = Math.min(4, X * 0.5);
      prop(mb, 'bin', -w, 0, y - 1, 0);
      trashCorner(mb, -X + 0.5, -Z + 0.4, 2.6, 1.6, 0, {}, r);
      for (const x of [w * 0.6, w * 1.4]) prop(mb, 'bench', x, 0, -Z + 1.2, 0);
      yardTree(mb, w, 0, -Z + 2.6, 4.2, {}, r, 0);
    }
    onSide(mb, q, 'f', () => {
      const k = P.S('nm'),
        w = Math.min(L * 0.26, 4.6),
        h = k.pick(FIRMH);
      billboardFrame(mb, L / 2, -0.7, H, w, w / 4 + 0.15, { slot: h, legs: 1.4 }, null, lod);
    });
    roofLife(mb, P, q, H, 0, lod, {
      hut: 0,
      dens: 0.6,
      avoid: [{ x0: q.x0, x1: q.x1, z0: q.z1 - 2.6, z1: q.z1 }],
      solar: P.int > 0.6,
    });
  },
});

// ================================================================================================ old: clubs, temples, restaurants, workshops, market
/** Clan association: narrow stucco front with pilasters, arched windows, gilded couplets, ornate parapet with a small tiled pavilion. */
reg({
  id: 'clan',
  zh: '宗亲会馆',
  w: [4.4, 15],
  d: [7.5, 30],
  floors: [2, 6],
  floorH: 3.6,
  int: [0, 0.95],
  z: { '': 0.3, tl: 0.3, hc: 0.1 },
  plan(b, rng) {
    const P = plan(b, rng, {
        front: [0.6, 1.1],
        f0: [4.2, 4.8],
        pal: [0xf0e2c4, 0xf2d8b8, 0xd9e3c8, 0xe9cfc2, 0xf4ecd8, 0xcfe0d8],
      }),
      r = P.S('v');
    P.nb = P.L > 10.5 ? 5 : P.L > 5.4 ? 3 : 1;
    P.trim = r.pick([WHITE, 0xf6f0e0, 0xe9ddc4]);
    P.tile = r.pick([0x5f9a7a, 0xd9a63f, 0x4f8a72, 0xb5614c]);
    P.ped = r.pick(['step', 'arc', 'ogee', 'tri']);
    P.pav = P.D > 7 && r.chance(0.6);
    P.red = r.pick([0xb5463a, 0xc0523f, 0x3f7a6a]);
    P.kind = r.pick(['arch', 'sash', 'arch']);
    P.shop = P.nb > 1 && r.chance(0.6);
    vol(P, P.q, 0, P.H, {
      fm: M.WIN_ARCH,
      own: 'gu',
      bay: P.L / P.nb,
      par: { kind: 'cornice', h: 1.05, hex: P.c.wall },
    });
    return P;
  },
  draw(mb, P, lod) {
    const { q, L, f0, fh, n, H, c, nb, trim } = P,
      v = P.vols[0],
      r = P.S('draw'),
      pw = Math.min(0.42, L * 0.08),
      s = (L - pw) / nb,
      m = (nb - 1) / 2;
    shell(mb, P, lod);
    mb = hush(mb, lod);
    if (lod < 2) ground(mb, P, lod, { kind: 'stone' });
    dress(mb, P, v, (l, e) => {
      if (e.s !== 'f') {
        mb.facade(0, 0, l, 0, 0, f0, M.WIN_ARCH, 3, f0, c.wall);
        mb.facade(0, 0, l, 0, f0, H, M.WIN_ARCH, 2.6, fh, c.wall);
        return;
      }
      if (lod) {
        mb.facade(0, 0, L, 0, 0, f0, M.SHOPFRONT, 4, f0, trim);
        mb.facade(0, 0, L, 0, f0, H, M.WIN_ARCH, s, fh, c.wall);
        mb.use(trim, M.PLASTER);
        for (let i = 0; i <= nb; i++) mb.box(i * s, 0, 0, i * s + pw, H, 0.18, 'xXZ');
      } else {
        mb.use(c.wall, M.PLASTER);
        Q(mb, 0, f0, L, H);
        for (let i = 0; i <= nb; i++) {
          const x = i * s;
          Bx(mb, trim, M.PLASTER, x, 0, 0, x + pw, H - 0.05, 0.18, 'xXZY');
          if (pw > 0.36 && (i === Math.floor(m) || i === Math.ceil(m) + 1)) {
            const k = i === Math.floor(m) ? 0 : 1;
            mb.sign(
              'v',
              [
                [86, 87],
                [79, 87],
              ][P.b.seed & 1][k],
              x + pw / 2,
              2.55,
              0.215,
              0.34,
            );
          }
        }
        for (let i = 0; i < nb; i++) {
          const x0 = i * s + pw,
            x1 = (i + 1) * s,
            x = (x0 + x1) / 2,
            w = x1 - x0;
          if (i === m) {
            Q(mb.use(0xe2ded2, M.STONE), x0, 0, x1, f0);
            door(mb, x, 0, 0, Math.min(1.7, w - 0.5), 2.5, { kind: 'lattice', hex: P.red, frame: 0xe2ded2, step: 0 });
            Bx(
              mb,
              P.red,
              M.PLAIN,
              x - Math.min(w, 2.6) / 2 + 0.06,
              3.05,
              0,
              x + Math.min(w, 2.6) / 2 - 0.06,
              3.05 + Math.min(w, 2.6) / 4 + 0.05,
              0.1,
              'xXyYZ',
            );
            mb.sign(
              'h',
              r.pick([96, 99, 108, 102, 97]),
              x,
              3.05 + Math.min(w, 2.6) / 8 + 0.02,
              0.13,
              Math.min(w, 2.6) - 0.25,
            );
            for (const k of [-1, 1]) lantern(mb, x + k * Math.min(w * 0.38, 1.2), 2.95, 0.34, 0.2, { arm: 0 });
          } else if (P.shop && w > 1.5) {
            const t = TR[r.pick(['tea', 'medicine', 'sundry', 'canteen'])];
            shopFront(
              mb,
              x0,
              x1,
              0,
              0,
              f0,
              {
                kind: t.k,
                slot: r.pick(t.h),
                accent: t.ac,
                goods: t.goods ?? false,
                awning: false,
                sign: false,
                front: Math.min(P.land, 1),
                hex: c.wall,
              },
              r,
              0,
            );
            sboard(mb, x, f0 - 0.75, Math.min(w - 0.3, 2.2), r.pick(t.h), 0);
          } else {
            Q(mb.use(c.wall2, M.STONE), x0, 0, x1, f0);
            if (w > 1) win(mb, P, x, 1, Math.min(1.3, w - 0.4), 2.1, P.kind);
          }
          for (let f = 0; f < n; f++) {
            const y = f0 + f * fh;
            if (i === m && f === 0 && w > 1.2) {
              balcony(mb, x0 + 0.06, x1 - 0.06, 0, y, {
                depth: Math.min(1, P.F + 0.5),
                rail: 'bars',
                hex: 0x5f8a78,
                slab: trim,
                curve: w > 2,
                h: 1,
              });
              win(mb, P, x, y + 0.05, Math.min(1.1, w - 0.6), 2.5, P.kind, false);
            } else {
              if (w > 0.8) win(mb, P, x, y + 0.75, Math.min(1.15, w - 0.35), 2, P.kind);
              if (w > 1.2) {
                mb.use(P.red, M.PLAIN);
                for (const k of [-0.3, 0, 0.3]) Q(mb, x + k * w - 0.13, y + 0.2, x + k * w + 0.13, y + 0.46, 0.03);
              }
            }
          }
        }
        mb.use(trim, M.PLASTER);
        for (let f = 0; f < n; f++)
          for (let i = 0; i < nb; i++)
            if (!(i === m && f === 0))
              mb.box(i * s + pw, f0 + f * fh - 0.2, 0, (i + 1) * s, f0 + f * fh + 0.02, 0.1, 'yYZ');
      }
      const pwid = Math.min(L * 0.8, 5.2);
      pediment(mb, L / 2, H + 1.05, pwid, r.f(1.4, 2), P.ped, trim, lod, r.pick([96, 99, 108]), P.red);
      if (!lod) {
        mb.use(GOLD, M.PLAIN);
        disc(mb, L / 2, H + 0.32, 0.03, 0.2, 10);
      }
      blades(mb, P, 0.1, f0 + 0.3, H, P.S('b1'), lod, { n: 1, list: [62, 79, 77, 92, 52], z: 0.18, w: 0.9 });
    });
    const used = [];
    if (P.pav) {
      const w = Math.min(L * 0.5, 4),
        d = Math.min(3, P.D * 0.35),
        x = (q.x0 + q.x1) / 2,
        z = q.z1 - d / 2 - 1.3,
        R = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 };
      used.push({ x0: R.x0 - 0.7, x1: R.x1 + 0.7, z0: R.z0 - 0.7, z1: q.z1 });
      if (!lod) {
        mb.use(P.red, M.PLAIN);
        for (const X of [R.x0 + 0.15, R.x1 - 0.15])
          for (const Z of [R.z0 + 0.15, R.z1 - 0.15]) mb.cyl(X, H, Z, 0.11, 2.5, 7, { cap: false });
        railing(
          mb,
          [
            [R.x0 + 0.3, R.z1 - 0.15],
            [R.x1 - 0.3, R.z1 - 0.15],
          ],
          H,
          { kind: 'wood', h: 0.9, hex: P.red },
        );
      }
      loud(mb)
        .use(P.red, M.PLAIN)
        .box(R.x0, H + 2.5, R.z0, R.x1, H + 2.7, R.z1, lod ? 'xXzZ' : 'xXyzZ');
      hipRoof(loud(mb), R.x0, R.z0, R.x1, R.z1, H + 2.7, 1.1, { over: 0.5, hex: P.tile }, lod);
    }
    rear(mb, P, v, lod);
    roofLife(mb, P, q, H, 0, lod, { dens: 0.45, avoid: used });
  },
});
/** Tall window of the clan houses: arched, or with a flat moulding. */
function win(mb, P, x, y, w, h, kind, sill = true) {
  const g = P.S('wn').pick([0x5f8a78, 0x8f6a4a, 0xf4f2ec]);
  const o =
    kind === 'arch'
      ? { kind: 'arch', trim: P.trim, hex: g, sill }
      : { kind: 'casement', ny: 3, hex: g, trim: P.trim, sill, hood: 'eyebrow' };
  windowGeo(mb, x, y, 0, w, h, o);
}

/** Small temple left between the towers: granite front hall with a tiled roof, lanterns, incense coils, a burner in the forecourt. */
reg({
  id: 'temple',
  zh: '夹缝里的小庙',
  w: [4.4, 18],
  d: [6.4, 26],
  floors: [1, 2],
  floorH: 4.2,
  int: [0, 1],
  slope: false,
  z: { '': 0.1, tl: 0.12, hc: 0.05 },
  plan(b, rng) {
    const P = plan(b, rng, { front: b.d > 12 ? [2.2, 3.4] : [1.3, 1.8], f0: [4, 4.6], back: [0.6, 0.9] }),
      r = P.S('v'),
      { q } = P;
    P.tile = r.pick([0x5f9a7a, 0x4f8a72, 0xd9a63f, 0x5f6f88]);
    P.red = r.pick([0xb5463a, 0xc0523f]);
    P.wall = r.pick([0xdcd6c8, 0xc98468, 0xcfd5d6, 0xb9695a]);
    P.mat = P.wall === 0xc98468 || P.wall === 0xb9695a ? M.BRICK : M.STONE;
    const x0 = q.x0 + 0.42,
      x1 = q.x1 - 0.42,
      D = P.D,
      two = P.b.floors > 1,
      dep = Math.min(D - 0.5, D > 11 ? r.f(4.2, 5.4) : 6);
    P.porch = Math.min(1.6, dep * 0.32);
    P.f0 = P.b.floors > 1 ? 4.4 : r.f(3.7, 4.3);
    P.halls = [{ x0, x1, z1: q.z1 - 0.45, z0: q.z1 - 0.45 - dep, h: P.f0, rise: Math.min(2.4, dep * 0.36) }];
    if (D > 11) {
      const z1 = q.z1 - 0.45 - dep - 2.2;
      P.halls.push({
        x0,
        x1,
        z1,
        z0: Math.max(q.z0 + 0.45, z1 - 7),
        h: P.f0 + 0.9,
        rise: Math.min(2.8, (z1 - Math.max(q.z0 + 0.45, z1 - 7)) * 0.36),
      });
    }
    const o = {
      fm: M.STONE,
      gm: M.STONE,
      sm: P.mat,
      rm: P.mat,
      sh: P.wall,
      hex: 0xdcd6c8,
      par: false,
      flat: false,
      own: '',
    };
    P.halls.forEach((h, i) => vol(P, { x0: h.x0, x1: h.x1, z0: h.z0, z1: h.z1 }, 0, h.h, { ...o, own: i ? '' : 'gu' }));
    if (two) {
      const h = P.halls[0],
        z = (h.z1 - h.z0) * 0.24;
      P.up = { x0: h.x0 + 0.5, x1: h.x1 - 0.5, z0: h.z0 + z, z1: h.z1 - z, y0: h.h + 0.5, h: 2.3 };
      vol(P, P.up, P.up.y0, P.up.y0 + P.up.h, { ...o, fm: M.WOOD_LATTICE, hex: P.red, bay: 1.6 });
    }
    P.farRoof = P.tile;
    P.fac = FAR.PLAIN;
    return P;
  },
  draw(mb, P, lod) {
    const { q, X, Z, halls, up, tile, red } = P,
      r = P.S('draw'),
      h = halls[0],
      L = h.x1 - h.x0;
    for (const v of P.vols)
      if (lod > 1 && !v.y0) {
        run(
          mb,
          [
            [v.q.x0, v.q.z1],
            [v.q.x1, v.q.z1],
          ],
          0,
          v.y1,
          M.WOOD_LATTICE,
          1.6,
          4,
          red,
        );
        if (mb.lot.drop > 0.6)
          run(
            mb,
            [
              [v.q.x0, v.q.z1],
              [v.q.x1, v.q.z1],
            ],
            -mb.lot.drop,
            0,
            M.CONCRETE,
            3,
            3,
            0xb9b4aa,
          );
      }
    walls(
      mb,
      { ...P, vols: lod > 1 ? P.vols.map((v) => (v.y0 ? v : { ...v, E: v.E.filter((e) => e.s !== 'f') })) : P.vols },
      lod,
    );
    halls.forEach((k, i) => {
      const o = { over: 0.4, hex: tile, gable: P.wall, gableMat: P.mat, ornament: true, rafters: true };
      if (!i && up) {
        if (lod > 1) hipRoof(mb, k.x0, k.z0, k.x1, k.z1, k.h, 1.5, { over: 0, hex: tile }, 2);
        else hipRoof(mb, k.x0, k.z0, k.x1, k.z1, k.h, 1.5, { over: 0.38, hex: tile }, lod);
        gableRoof(mb, up.x0, up.z0, up.x1, up.z1, up.y0 + up.h, 1.5, { ...o, over: lod > 1 ? 0 : 0.6 }, lod);
      } else gableRoof(mb, k.x0, k.z0, k.x1, k.z1, k.h, k.rise, { ...o, over: lod > 1 ? 0 : 0.4 }, lod);
    });
    if (lod > 1) return;
    lotBase(P.b, mb, lod, {
      kind: 'stone',
      rim: false,
      front: { kind: 'steps', x0: q.x0 + 0.12, x1: q.x1 - 0.12, tmin: 0.165, maxDepth: Math.max(0.6, P.sd - 0.5) },
      footprint: halls.map((k, i) => ({ ...k, z1: k.z1 - (i ? 0 : P.porch) })),
    });
    onSide(mb, h, 'f', () => {
      const p = P.porch,
        m = L / 2,
        H = h.h;
      if (lod) {
        mb.facade(0, 0, L, 0, 0, H, M.WOOD_LATTICE, 1.6, H, red);
        return;
      }
      mb.use(0xdcd6c8, M.STONE);
      const w = Math.min(L * 0.2, 1.2);
      Q(mb, 0, 0, w, H);
      Q(mb, L - w, 0, L, H);
      Q(mb, w, H - 0.7, L - w, H);
      hollow(mb, w, 0, -p, L - w, H - 0.7, 0, 'xXYz');
      for (const x of L > 7 ? [w + (L - 2 * w) * 0.27, w + (L - 2 * w) * 0.73] : []) {
        mb.use(0xe2ded2, M.STONE).cbox(x, 0, -0.35, 0.5, 0.35, 0.5, 'xXzZY');
        mb.use(red, M.PLAIN).cyl(x, 0.35, -0.35, 0.17, H - 1.05, 9, { cap: false });
      }
      const dw = Math.min(1.9, (L - 2 * w) * 0.5);
      door(mb, m, 0, -p, dw, 2.5, { kind: 'panel', hex: red, frame: GOLD });
      const s = Math.min(L - 2 * w - 0.4, 2.6);
      Bx(mb, 0x4a5a6a, M.PLAIN, m - s / 2, 2.72, -p, m + s / 2, 2.72 + s / 4, -p + 0.1, 'xXyYZ');
      mb.sign('h', r.pick([97, 99, 108]), m, 2.72 + s / 8, -p + 0.125, s - 0.1);
      for (const [k, sl] of [
        [-1, 86],
        [1, 87],
      ]) {
        const x = m + k * (dw / 2 + 0.34);
        if (Math.abs(x - m) + 0.2 < m - w) mb.sign('v', sl, x, 1.45, -p + 0.025, 0.34);
      }
      const nl = Math.max(2, Math.round((L - 2 * w) / 1.1));
      for (let i = 0; i < nl; i++) lantern(mb, lerp(w + 0.3, L - w - 0.3, i / (nl - 1)), H - 0.72, -0.7, 0.21);
      Bx(mb, GOLD, M.PLAIN, w, H - 0.66, 0, L - w, H - 0.5, 0.04, 'xXyYZ');
      mb.use(red, M.PLAIN).box(w, H - 0.46, 0, L - w, H - 0.14, 0.06, 'xXyYZ');
    });
    if (lod) return;
    if (halls[1]) {
      const z = (h.z0 + halls[1].z1) / 2,
        k = Math.max(1, Math.floor(L / 2.6));
      for (let i = 0; i < k; i++) {
        const x = lerp(h.x0, h.x1, (i + 0.5) / k);
        mb.use(0xc0523f, M.PLAIN);
        for (let j = 0; j < 4; j++)
          mb.cyl(x, 3.1 - j * 0.28, z, 0.55 - j * 0.02, 0.06, 9, { r1: 0.5 - j * 0.1, capBottom: true });
        planterPot(mb, x, 0, z, 0.3, r);
      }
      for (const x of [h.x0, h.x1]) {
        mb.use(P.wall, P.mat).box(x - 0.09, 0, halls[1].z1, x + 0.09, 2.9, h.z0, 'xXY');
      }
      mb.use(STEEL, M.PLAIN).box(h.x0, 3.35, z - 0.04, h.x1, 3.42, z + 0.04, 'yYzZ');
    }
    const zf = h.z1 + 0.1,
      sp = P.sd ? 0 : Z - zf;
    if (sp > 1.5) {
      const z = zf + sp * 0.55;
      mb.use(0x8f7a4a, M.PLAIN).cyl(0, 0, z, 0.3, 0.5, 8, { r1: 0.22 });
      mb.cyl(0, 0.5, z, 0.3, 0.45, 10, { r1: 0.5 });
      for (const a of [0, 1, 2, 3])
        mb.cyl(Math.cos(a * 1.57 + 0.78) * 0.36, 0.95, z + Math.sin(a * 1.57 + 0.78) * 0.36, 0.04, 0.6, 5, {
          cap: false,
        });
      mb.use(tile, M.PLAIN).cyl(0, 1.55, z, 0.62, 0.35, 8, { r1: 0.08, capBottom: true });
      if (X > 3.2)
        for (const k of [-1, 1]) {
          const x = k * Math.min(X - 1, 2.6);
          mb.use(0xd3d3cc, M.STONE).cbox(x, 0, z, 0.55, 0.7, 0.75);
          mb.use(0xe2ded2, M.PLAIN).sphere(x, 1.0, z - 0.08, 0.3, 7, 5);
          mb.sphere(x - k * 0.05, 1.38, z + 0.14, 0.23, 7, 5);
        }
      if (X > 5) for (const k of [-1, 1]) yardTree(mb, k * (X - 1.1), 0, zf + 0.75, 2.6, { kind: 'pine' }, r, 0);
    }
  },
});

/** Banquet restaurant: a front made of neon, windows with red frames, canopy with bulbs, fish tanks on the pavement. */
reg({
  id: 'teahouse',
  zh: '霓虹大酒楼',
  w: [7, 28],
  d: [8, 34],
  floors: [3, 8],
  floorH: 3.8,
  int: [0.15, 1],
  z: { '': 0.45, tl: 0.7 },
  plan(b, rng) {
    const P = plan(b, rng, {
        front: [0.6, 1],
        f0: [4.6, 5.4],
        pal: [0xf2d58a, 0xe9a9a4, 0xf4ecd8, 0xc8586a, 0xf0b79c, 0xe9e0cc],
      }),
      r = P.S('v');
    P.pw = clamp(P.L * 0.24, 1.7, 3);
    P.px = clamp(P.L * r.pick([0.18, 0.5, 0.82]), P.pw / 2 + 0.3, P.L - P.pw / 2 - 0.3);
    P.neon = [r.pick(NEON), r.pick(NEON)];
    P.mode = r.i(0, 2);
    P.fr = r.pick([0xb5463a, 0xd9a63f, 0x3f7a6a]);
    P.sl = r.pick([32, 33, 37, 42, 50, 51]);
    P.hs = r.pick([45, 53, 44, 41]);
    vol(P, P.q, 0, P.H, {
      fm: M.WIN_RIBBON,
      own: 'gu',
      bay: 2.2,
      rm: M.WIN_TONGLAU,
      par: { kind: 'coping', h: 1.4, hex: P.c.wall },
    });
    P.fac = FAR.RIBBON;
    return P;
  },
  draw(mb, P, lod) {
    const { q, L, f0, fh, n, H, c, pw, px, fr } = P,
      v = P.vols[0],
      r = P.S('draw'),
      a = px - pw / 2,
      b = px + pw / 2;
    shell(mb, P, lod);
    mb = hush(mb, lod);
    if (lod < 2) ground(mb, P, lod);
    dress(mb, P, v, (l, e) => {
      if (e.s !== 'f') {
        mb.facade(0, 0, l, 0, 0, f0, M.STORE_GLASS, 4, f0, fr);
        mb.facade(0, 0, l, 0, f0, H, M.WIN_RIBBON, 2.4, fh, c.wall);
        if (!lod)
          for (let i = 0; i <= n; i++)
            neonOutline(
              mb,
              [
                [0.1, f0 + i * fh - 0.05, 0.1],
                [l - 0.1, f0 + i * fh - 0.05, 0.1],
              ],
              { hex: P.neon[i % 2] },
            );
        return;
      }
      const lw = clamp(L * 0.42, 3, 7),
        lx = clamp(px - lw / 2, 0, L - lw);
      if (lod) mb.facade(0, 0, L, 0, 0, f0, M.SHOPFRONT, 4, f0, fr);
      else {
        lobby(mb, lx, lx + lw, f0, r, 0, { hex: fr, mat: M.TILE_SMALL, slot: P.hs, accent: GOLD });
        for (const [p, g] of [
          [0, lx],
          [lx + lw, L],
        ]) {
          if (g - p < 0.05) continue;
          if (g - p < 1.8) {
            Q(mb.use(fr, M.TILE_SMALL), p, 0, g, f0);
            continue;
          }
          const t = r.pick(['roast', 'bakery', 'seafood', 'congee']);
          shopFront(
            mb,
            p,
            g,
            0,
            0,
            f0,
            {
              kind: TR[t].k,
              slot: r.pick(TR[t].h),
              accent: TR[t].ac,
              goods: false,
              awning: false,
              sign: false,
              hex: fr,
            },
            r,
            0,
          );
        }
      }
      for (const [p, g] of [
        [0, a],
        [b, L],
      ])
        if (g - p > 0.4) {
          mb.facade(p, 0, g, 0, f0, H, P.mode === 1 ? M.WIN_LOFT : M.WIN_RIBBON, 2.2, fh, c.wall);
          if (!lod)
            for (let i = 0; i < n; i++) {
              const y = f0 + i * fh;
              Bx(mb, fr, M.PLAIN, p + 0.26, y + 0.12, 0, g - 0.26, y + fh * 0.26, 0.14, 'xXyYZ');
              neonOutline(
                mb,
                [
                  [p + 0.1, y + fh * 0.19, 0.2],
                  [g - 0.1, y + fh * 0.19, 0.2],
                ],
                { hex: P.neon[i % 2] },
              );
              if (g - p > 3.6 && P.mode === 2) {
                const w = Math.min(g - p - 0.8, 4),
                  k = r.pick([80, 83, 84, 86, 92, 95]);
                if (i === n - 1) sboard(mb, (p + g) / 2, y + fh - w / 4 - 0.16, w, k, 0, fr);
              }
            }
        }
      const D = Math.min(0.5, P.F + 0.4),
        top = H + 2.6,
        o = loud(mb);
      o.use(fr, M.PLAIN).box(a, f0, 0, b, top, D, 'xXyYZ');
      o.box(a, H, -0.4, b, top, 0, 'xXYz');
      const S = Math.min(pw - 0.4, (top - f0 - 0.5) / 4);
      mb.sign('v', P.sl, px, top - 0.3 - S * 2, D + (lod ? 0.1 : 0.03), S);
      if (top - f0 - S * 4 > S + 0.8)
        mb.sign('s', r.pick([11, 29, 10, 7]), px, top - 0.6 - S * 4.5, D + (lod ? 0.1 : 0.03), S, S);
      if (!lod) {
        for (const [k, h] of [
          [0.1, P.neon[0]],
          [0.2, P.neon[1]],
        ]) {
          neonOutline(
            mb,
            [
              [a + k, f0 + 0.1, D + 0.06],
              [a + k, top - k, D + 0.06],
              [b - k, top - k, D + 0.06],
              [b - k, f0 + 0.1, D + 0.06],
            ],
            { hex: h },
          );
        }
        const cd = Math.min(1.1, P.F + 0.55),
          cy = f0 - 0.95;
        at(mb, 0, 0, 0, 0, () => {
          Bx(mb, GOLD, M.METAL_PANEL, lx + 0.1, cy + 0.72, 0, lx + lw - 0.1, cy + 0.9, cd, 'xXyYZ');
          mb.use(0xffe7a8, M.EMISSIVE, 160);
          const k = Math.floor((lw - 0.4) / 0.42);
          for (let i = 0; i <= k; i++)
            mb.cbox(lx + 0.2 + ((lw - 0.4) * i) / k, cy + 0.66, cd - 0.12, 0.1, 0.06, 0.1, 'xXyzZ');
        });
        const gap = lx > L - lx - lw ? [0.2, lx - 0.2] : [lx + lw + 0.2, L - 0.2];
        if (P.land > 0.62 && gap[1] - gap[0] > 1.3) {
          const w = Math.min(2.6, gap[1] - gap[0]),
            x = gap[0] + w / 2;
          Bx(mb, STEEL, M.METAL_PANEL, x - w / 2, 0, 0.1, x + w / 2, 0.6, 0.58, 'xXZ');
          mb.use(0x6fbcec, M.GLASS).box(x - w / 2, 0.6, 0.1, x + w / 2, 1.15, 0.58, 'xXZ');
          mb.use(0x8ad2ee, M.WATER_STILL).box(x - w / 2, 1.15, 0.1, x + w / 2, 1.15, 0.58, 'Y');
          mb.use(0xef8a4a, M.PLAIN);
          for (let i = 0; i < 5; i++)
            Q(
              mb,
              x - w / 2 + 0.2 + (i * (w - 0.5)) / 5,
              0.72 + (i % 3) * 0.12,
              x - w / 2 + 0.4 + (i * (w - 0.5)) / 5,
              0.78 + (i % 3) * 0.12,
              0.605,
            );
        }
      }
      blades(mb, P, px < L / 2 ? L - 0.1 : 0.1, f0 + 0.3, H, P.S('b1'), lod, {
        n: 2,
        w: 1.25,
        list: [32, 37, 38, 42, 50, 53],
      });
    });
    const [g0, g1] = px > L / 2 ? [0.5, a - 0.6] : [b + 0.6, L - 0.5],
      bw = Math.min(g1 - g0, 8);
    if (bw > 2.6)
      billboardFrame(
        mb,
        q.x0 + (g0 + g1) / 2,
        q.z1 - 0.5,
        H,
        bw,
        bw / 4 + 0.2,
        { slot: r.pick([45, 53, 44, 41, 92, 86]), legs: 1.7, hex: 0x5b6fb5 },
        null,
        lod,
      );
    rear(mb, P, v, lod);
    roofLife(mb, P, q, H, 0, lod, {
      dens: 0.8,
      avoid: [{ x0: q.x0, x1: q.x1, z0: q.z1 - (bw > 2.6 ? 2 : 1), z1: q.z1 }],
    });
  },
});

/** Flatted factory: loading bay, goods lift tower with the painted name, floor slabs drawn round the front, ducts and coolers of a hundred workshops. */
reg({
  id: 'flatted',
  zh: '工厂大厦',
  w: [12, 40],
  d: [11, 40],
  floors: [4, 15],
  floorH: 3.9,
  int: [0, 0.85],
  z: { '': 0.75, tl: 0.4 },
  plan(b, rng) {
    const P = plan(b, rng, {
        front: [0.7, 1.1],
        f0: [4.8, 5.4],
        pal: [0xd9d2c4, 0xcfd9d6, 0xe6d3c0, 0xc6d2dc, 0xe0d9cb, 0xbfd0c4, 0xe9d6b0],
      }),
      r = P.S('v'),
      { q, L } = P;
    P.right = r.chance(0.5);
    P.tw = clamp(L * 0.2, 3, 4.6);
    P.acc = r.pick([0x5f8fb8, 0xc8705a, 0x5fa08a, 0xd9a63f, 0x7f7ab0]);
    P.slab = Math.min(0.3, P.F);
    P.nb = Math.max(2, Math.round((L - P.tw) / 4.3));
    P.dock = Math.min(P.nb, 1 + (L > 20 ? 1 : 0));
    P.mat = r.pick([M.WIN_INDUSTRIAL, M.WIN_INDUSTRIAL, M.WIN_RIBBON]);
    P.sl = r.pick([112, 114, 113, 120, 124, 116]);
    P.vs = r.pick([56, 69, 75, 58]);
    vol(P, q, 0, P.H, {
      fm: P.mat,
      own: 'gu',
      bay: (L - P.tw) / P.nb,
      rm: M.WIN_INDUSTRIAL,
      sm: M.WIN_INDUSTRIAL,
      par: { kind: 'plain', h: 1.2, hex: P.c.wall },
    });
    const x = P.right ? [q.x1 - P.tw, q.x1 - 0.15] : [q.x0 + 0.15, q.x0 + P.tw];
    vol(P, { x0: x[0], x1: x[1], z0: q.z1 - Math.min(5, P.D * 0.5), z1: q.z1 - 0.3 }, P.H, P.H + 3.6, {
      fm: M.PLASTER,
      sm: M.PLASTER,
      rm: M.PLASTER,
      hex: P.acc,
      sh: P.acc,
      par: { kind: 'plain', h: 0.5, hex: P.acc },
    });
    P.fac = FAR.INDUSTRIAL;
    return P;
  },
  draw(mb, P, lod) {
    const { q, L, f0, fh, n, H, c, tw, nb, slab, acc, right } = P,
      v = P.vols[0],
      r = P.S('draw'),
      t0 = right ? L - tw : 0,
      a = right ? 0 : tw,
      W = L - tw,
      s = W / nb;
    shell(mb, P, lod);
    mb = hush(mb, lod);
    if (lod < 2) ground(mb, P, lod, { kind: 'concrete', back: 0, foot: [q] });
    dress(mb, P, v, (l, e) => {
      if (e.s !== 'f') {
        mb.facade(0, 0, l, 0, 0, f0, M.SHUTTER, 4, f0, c.wall);
        mb.facade(0, 0, l, 0, f0, H, P.mat, 4.2, fh, c.wall);
        if (!lod)
          for (let i = 0; i <= n; i++)
            Bx(mb, WHITE, M.CONCRETE, 0.02, f0 + i * fh - 0.16, 0, l - 0.02, f0 + i * fh + 0.08, 0.2, 'xXyYZ');
        return;
      }
      Q(mb.use(acc, M.PLASTER), t0, f0, t0 + tw, H);
      mb.facade(a, 0, a + W, 0, f0, H, P.mat, s, fh, c.wall);
      if (lod) {
        mb.facade(0, 0, L, 0, 0, f0, M.SHUTTER, 4, f0, c.wall2);
        for (let i = 0; i <= n; i += 2)
          Bx(mb, WHITE, M.CONCRETE, a + 0.02, f0 + i * fh - 0.16, 0, a + W - 0.02, f0 + i * fh + 0.1, slab, 'yYZ');
      } else {
        // ground: dock opening, workshops, hall of the lift tower
        const d0 = right ? 0 : nb - P.dock,
          S = f0 - 0.5;
        lobby(mb, t0, t0 + tw, f0, r, 0, { hex: acc, mat: M.TILE_SMALL });
        for (let i = 0; i < nb; i++) {
          const x0 = a + i * s,
            x1 = x0 + s,
            x = (x0 + x1) / 2;
          if (i >= d0 && i < d0 + P.dock) {
            const p0 = x0 + (i === d0 ? 0.35 : 0),
              p1 = x1 - (i === d0 + P.dock - 1 ? 0.35 : 0),
              z = -Math.min(5.5, P.D * 0.45);
            mb.use(c.wall2, M.PLASTER);
            if (p0 > x0) Q(mb, x0, 0, p0, f0);
            if (p1 < x1) Q(mb, p1, 0, x1, f0);
            Q(mb, p0, S, p1, f0);
            mb.use(0xb9c0c8, M.CONCRETE);
            hollow(mb, p0, 0, z, p1, S, 0, (p0 > x0 ? 'x' : '') + (p1 < x1 ? 'X' : '') + 'Yz');
            mb.use(0xa9b0b8, M.ASPHALT).box(p0, 0.02, z, p1, 0.02, 0, 'Y');
            at(mb, 0, 0, z, 0, () => {
              Bx(mb, 0xc3ccd2, M.CONCRETE, p0, 0.02, 0, p1, 1.05, 1.1, 'ZY');
              dockDoor(mb, x - 1.4, x + 1.4, 1.05, r.f(0, 0.8), P.acc);
            });
            if (r.chance(0.75)) prop(mb, r.pick(['truck_box', 'truck_kei', 'van_delivery']), x, 0.02, z + 3.6, 0);
            mb.use(0xf2c33c, M.PLAIN).box(p0, S - 0.02, 0.02, p1, S + 0.2, 0.02, 'Z');
            mb.sign('h', P.sl, x, S + 0.24, 0.06, 1.7);
          } else {
            const u = r.next();
            if (u < 0.5) {
              const t = TR[r.pick(['hardware', 'canteen', 'sundry', 'shut'])];
              shopFront(
                mb,
                x0,
                x1,
                0,
                0,
                f0,
                {
                  kind: t.k,
                  slot: r.pick(t.h),
                  accent: t.ac,
                  goods: t.goods ?? false,
                  awning: false,
                  sign: false,
                  hex: c.wall2,
                  front: Math.min(1, P.land),
                },
                r,
                0,
              );
              sboard(mb, x, f0 - 1.05, Math.min(s - 0.8, 3), r.pick(t.h), 0);
            } else {
              Q(mb.use(c.wall2, M.PLASTER), x0, 0, x1, f0);
              rollerDoor(mb, x0 + 0.4, x1 - 0.4, 0, 0, 3.6, { hex: r.pick(PATCH), graffiti: r.chance(0.3) });
              sboard(mb, x, 3.85, Math.min(s - 1, 2.8), r.pick([112, 113, 115, 118, 121, 124]), 0);
            }
          }
        }
        for (let i = 0; i <= n; i++)
          Bx(mb, WHITE, M.CONCRETE, a + 0.02, f0 + i * fh - 0.16, 0, a + W - 0.02, f0 + i * fh + 0.1, slab, 'xXyYZ');
        for (let i = 0; i < n; i++) {
          const y = f0 + i * fh;
          for (let j = 0; j < nb; j++) {
            const u = r.next(),
              x = a + (j + 0.5) * s;
            if (u < 0.5) ac(mb, x - s * 0.22, y + 0.5, 0, 0.85);
            if (u > 0.3 && u < 0.62) ac(mb, x + s * 0.24, y + 0.5, 0, 0.85);
            if (u > 0.85) sboard(mb, x, y + 0.22, Math.min(s - 1, 3), r.pick([113, 118, 124, 74, 72, 68]), 0);
          }
          Q(mb.use(mixHex(acc, 0x5a6a80, 0.4), M.LOUVER, 12, 20), t0 + 0.5, y + 1.1, t0 + 1.3, y + 2.6, 0.03);
          pane(mb, t0 + 1.7, y + 1.4, t0 + Math.min(tw - 0.4, 2.7), y + 2.5, 0.03);
        }
        for (let j = 1; j < nb; j++)
          if (r.next() < 0.55) {
            const y1 = f0 + r.i(2, n) * fh;
            mb.use(0xc9d2d8, M.METAL_PANEL).box(
              a + j * s - 0.24,
              f0 + 0.3,
              slab + 0.03,
              a + j * s + 0.24,
              y1 + 0.6,
              slab + 0.42,
              'xXyYzZ',
            );
          }
      }
      const w = Math.min(tw - 0.9, (H - f0) / 5, 2.4);
      if (w > 0.8) {
        const y = H + 1.8 - w * 2;
        Bx(
          mb,
          WHITE,
          M.PLASTER,
          t0 + tw / 2 - w / 2 - 0.12,
          y - w * 2 - 0.12,
          0,
          t0 + tw / 2 + w / 2 + 0.12,
          Math.min(H - 0.1, y + w * 2 + 0.12),
          0.07,
          'xXyYZ',
        );
        mb.sign('v', P.vs, t0 + tw / 2, Math.min(H - 0.22, y + w * 2) - w * 2, lod ? 0.17 : 0.1, w);
      }
    });
    if (!P.hc)
      onSide(mb, q, 'f', () => {
        for (const [k, X] of [
          [0, a + 0.12],
          [1, a + W - 0.12],
        ])
          blades(mb, P, X, f0 + 0.5, f0 + 4 * fh, P.S('b' + k), lod, { n: P.tl ? 3 : 1, z: slab + 0.02 });
      });
    rear(mb, P, v, lod, { busy: 1 });
    const t = P.vols[1].q;
    roofLife(mb, P, q, H, 0, lod, {
      hut: 2,
      bill: 0.25,
      dens: 0.4,
      big: P.int > 0.5,
      slots: [112, 113, 114, 120, 74, 72],
      avoid: [{ x0: t.x0 - 0.2, x1: t.x1 + 0.2, z0: t.z0 - 0.2, z1: q.z1 }],
    });
  },
});

/** Municipal market building: open stalls on the ground, louvred market floors above, glazed stair tower, playground on the roof. */
reg({
  id: 'market',
  zh: '街市大楼',
  w: [15, 40],
  d: [12, 40],
  floors: [2, 7],
  floorH: 4.2,
  int: [0, 0.95],
  z: { '': 0.32, tl: 0.35, hc: 0.08 },
  plan(b, rng) {
    const P = plan(b, rng, {
        front: [0.7, 1.1],
        f0: [4.6, 5.2],
        pal: [0xf4ecd8, 0xdce6e2, 0xf6d9c8, 0xe3e8ec, 0xf2e0b8],
      }),
      r = P.S('v'),
      { q, L } = P;
    P.right = r.chance(0.5);
    P.tw = clamp(L * 0.2, 3.4, 5.2);
    P.acc = r.pick([0xe8604c, 0x3f9a78, 0x4f9fd8, 0xf2b33c, 0x8a7cc8]);
    P.over = Math.min(0.6, P.F + 0.2);
    P.lv = r.i(0, 2);
    P.court = P.D > 14 && L > 17 && r.chance(0.7);
    P.nb = Math.max(3, Math.round((L - P.tw) / 3.4));
    const tx = P.right ? [q.x1 - P.tw, q.x1] : [q.x0, q.x0 + P.tw];
    vol(P, q, 0, P.H, {
      fm: [M.LOUVER, M.WIN_RIBBON, M.WIN_SCHOOL][P.lv],
      own: 'gu',
      sm: M.WIN_SCHOOL,
      rm: M.WIN_SCHOOL,
      bay: 3.4,
      par: { kind: P.court ? 'plain' : 'coping', h: 1.1, hex: P.c.wall },
    });
    vol(
      P,
      {
        x0: tx[0] + (P.right ? 0 : 0.12),
        x1: tx[1] - (P.right ? 0.12 : 0),
        z0: q.z1 - Math.min(6.5, P.D * 0.45),
        z1: q.z1 - 0.12,
      },
      P.H,
      P.H + 3.4,
      {
        fm: M.CURTAIN_GRID,
        sm: M.PLASTER,
        rm: M.PLASTER,
        hex: P.acc,
        sh: P.acc,
        bay: 1.6,
        par: { kind: 'plain', h: 0.4, hex: P.acc },
      },
    );
    P.fac = FAR.RIBBON;
    return P;
  },
  draw(mb, P, lod) {
    const { q, L, f0, fh, n, H, c, tw, acc, right, nb } = P,
      v = P.vols[0],
      r = P.S('draw'),
      t0 = right ? L - tw : 0,
      a = right ? 0 : tw,
      W = L - tw,
      s = W / nb;
    shell(mb, P, lod);
    mb = hush(mb, lod);
    if (lod < 2) ground(mb, P, lod, { kind: 'tile' });
    dress(mb, P, v, (l, e) => {
      if (e.s !== 'f') {
        mb.facade(0, 0, l, 0, 0, f0, M.SHOPFRONT, 4, f0, c.wall);
        mb.facade(0, 0, l, 0, f0, H, M.WIN_SCHOOL, 3.4, fh, c.wall);
        return;
      }
      mb.facade(a, 0, a + W, 0, f0, H, [M.WIN_SMALL, M.WIN_RIBBON, M.WIN_SCHOOL][P.lv], s, fh, c.wall);
      Q(mb.use(acc, M.TILE_SMALL), t0, f0, t0 + 0.4, H);
      Q(mb, t0 + tw - 0.4, f0, t0 + tw, H);
      mb.facade(t0 + 0.4, 0, t0 + tw - 0.4, 0, f0, H, M.CURTAIN_GRID, 1.5, fh, 0xb5d8f2);
      if (lod) {
        mb.facade(0, 0, L, 0, 0, f0, M.SHOPFRONT, 3.4, f0, c.wall);
        if (P.lv === 0)
          for (let i = 0; i < n; i++)
            Bx(
              mb,
              c.wall2,
              M.LOUVER,
              a + 0.1,
              f0 + i * fh + 0.5,
              0,
              a + W - 0.1,
              f0 + (i + 1) * fh - 0.3,
              0.3,
              'xXyYZ',
            );
      } else {
        lobby(mb, t0, t0 + tw, f0, r, 0, { hex: acc, mat: M.TILE_SMALL, slot: r.pick([19, 11, 125]) });
        const kinds = ['fruit', 'fish', 'fruit', 'flower', 'medicine', 'sundry', 'fish'],
          o = r.i(0, 6);
        for (let i = 0; i < nb; i++) {
          const t = TR[kinds[(i + o) % 7]],
            x0 = a + i * s;
          shopFront(
            mb,
            x0,
            x0 + s,
            0,
            0,
            f0,
            {
              kind: 'open',
              slot: r.pick(t.h),
              accent: t.ac,
              goods: t.goods,
              awning: false,
              sign: false,
              hex: c.wall,
              front: 0.4,
            },
            r,
            0,
          );
          sboard(mb, x0 + s / 2, f0 - 0.9, Math.min(s - 0.6, 2.6), r.pick(t.h), 0);
          if (P.land > 0.75 && r.chance(0.8))
            goods(
              mb,
              x0 + 0.25,
              x0 + s - 0.25,
              0,
              0.04,
              { kind: t.goods === 'flowers' ? 'flowers' : r.pick(['boxes', 'fruit']), d: Math.min(0.9, P.F - 0.1) },
              r,
            );
        }
        at(mb, 0, 0, 0, 0, () =>
          awning(mb, a + 0.05, a + W - 0.05, f0 - 0.98, 0, {
            kind: 'slope',
            depth: Math.min(1.15, P.F + 0.6),
            drop: 0.4,
            hex: acc,
            stripes: true,
            rods: false,
          }),
        );
        for (let i = 0; i < n; i++) {
          const y = f0 + i * fh;
          Bx(mb, WHITE, M.CONCRETE, a + 0.02, y - 0.1, 0, a + W - 0.02, y + 0.14, 0.32, 'xXyYZ');
          if (P.lv === 0) {
            for (let j = 0; j < 6; j++)
              Bx(
                mb,
                j % 3 === i % 3 ? acc : c.wall2,
                M.PLAIN,
                a + 0.1,
                y + 0.75 + j * 0.48,
                0.02 * j,
                a + W - 0.1,
                y + 0.83 + j * 0.48,
                0.42,
                'xXyYZ',
              );
            for (let j = 0; j <= nb; j++)
              Bx(
                mb,
                WHITE,
                M.PLAIN,
                clamp(a + j * s - 0.05, a + 0.02, a + W - 0.12),
                y + 0.4,
                0,
                clamp(a + j * s + 0.05, a + 0.12, a + W - 0.02),
                y + fh - 0.4,
                0.47,
                'xXyYZ',
              );
          } else
            for (let j = 0; j <= nb; j++)
              Bx(
                mb,
                WHITE,
                M.PLASTER,
                clamp(a + j * s - 0.11, a + 0.03, a + W - 0.25),
                y + 0.14,
                0,
                clamp(a + j * s + 0.11, a + 0.25, a + W - 0.03),
                y + fh - 0.1,
                0.28,
                'xXZ',
              );
        }
      }
      const k = Math.max(1, Math.min(nb - 1, Math.floor(7 / s))),
        w = k * s,
        x = a + (right ? 0.5 : nb - k - 0.5) * s + w / 2;
      const sb = [0.8, 1.28, 1.76, 2.24].find((e) => e > w * 0.235 + 0.02);
      Bx(mb, acc, M.PLAIN, x - w / 2, H - sb, 0, x + w / 2, H + 0.05, 0.56, 'xXyYZ');
      mb.sign('h', r.pick([19, 11, 125]), x, H + 0.025 - sb / 2, 0.56 + (lod ? 0.1 : 0.03), w * 0.94);
      if (P.tl) blades(mb, P, right ? L - 0.2 : 0.2, f0 + 0.5, H, P.S('b1'), lod, { n: 3, w: 1.2 });
    });
    const t = P.vols[1].q,
      av = { x0: t.x0 - 0.3, x1: t.x1 + 0.3, z0: t.z0 - 0.3, z1: q.z1 };
    if (P.court) {
      const R = right ? { x0: q.x0 + 1, x1: t.x0 - 0.8 } : { x0: t.x1 + 0.8, x1: q.x1 - 1 };
      R.z0 = q.z0 + 3.4;
      R.z1 = q.z1 - 1;
      court(mb, R, H, lod, r);
      roofLife(mb, P, { ...q, z1: q.z0 + 3 }, H, 0, lod, { dens: 0.7, margin: 0.45 });
    } else roofLife(mb, P, q, H, 0, lod, { dens: 0.7, garden: true, solar: P.int > 0.5, avoid: [av] });
    rear(mb, P, v, lod);
  },
});
/** Ball court with a mesh fence on a flat roof. */
function court(mb, R, y, lod, r) {
  if (lod > 1 || R.x1 - R.x0 < 6 || R.z1 - R.z0 < 5) return;
  const g = r.pick([0x6fb48a, 0x5fa8c8, 0xd98b66]),
    Y = y + 0.05,
    w = R.x1 - R.x0,
    d = R.z1 - R.z0,
    x = (R.x0 + R.x1) / 2,
    z = (R.z0 + R.z1) / 2;
  mb.use(g, M.COURT).box(R.x0, Y, R.z0, R.x1, Y, R.z1, 'Y');
  if (lod) {
    return;
  }
  const p = [
    [R.x0, R.z1],
    [R.x1, R.z1],
    [R.x1, R.z0],
    [R.x0, R.z0],
  ];
  mb.use(0x5f8a78, M.MESH);
  sheet(mb, p, y + 0.1, y + 3.6, true);
  mb.use(0x5f8a78, M.PLAIN);
  strip(mb, p, 0.07, y + 3.6, y + 3.67, { closed: true, bottom: true });
  for (const [a, b] of p) mb.cyl(a, y, b, 0.05, 3.6, 5);
  mb.use(0xf8f8f4, M.PLAIN);
  const L = Y + 0.02,
    k = 0.06;
  for (const X of [R.x0 + 0.5, x, R.x1 - 0.5]) mb.box(X - k, L, R.z0 + 0.5 + k, X + k, L, R.z1 - 0.5 - k, 'Y');
  for (const Zz of [R.z0 + 0.5, R.z1 - 0.5]) mb.box(R.x0 + 0.5 - k, L, Zz - k, R.x1 - 0.5 + k, L, Zz + k, 'Y');
  for (const s of [-1, 1]) {
    const X = x + s * (w / 2 - 0.9);
    mb.use(STEEL, M.PLAIN).cyl(X, Y, z, 0.07, 3, 6);
    mb.use(0xf4f4f0, M.PLAIN).box(X - s * 0.3 - 0.03, y + 2.6, z - 0.8, X - s * 0.3 + 0.03, y + 3.4, z + 0.8, 'xXyYzZ');
  }
  void d;
}

/** Terrace of narrow shop houses built as one: low, tiled or flat roofs with huts, a different owner in every house. */
reg({
  id: 'row',
  zh: '旧街连排铺',
  w: [3.5, 40],
  d: [6.4, 30],
  floors: [1, 5],
  floorH: 3.2,
  int: [0, 1],
  z: { '': 0.7, tl: 0.7, hc: 0.12 },
  plan(b, rng) {
    const P = plan(b, rng, { front: [0.45, 0.9], f0: b.floors > 1 ? [3.5, 4.1] : [3.7, 4.2] }),
      r = P.S('v'),
      { q, L, D } = P,
      n = Math.max(1, Math.round(L / r.f(4.2, 6)));
    P.houses = [];
    const cut = range(n).map(() => r.f(0.85, 1.15)),
      T = sum(cut);
    let x = q.x0;
    for (let i = 0; i < n; i++) {
      const x1 = i === n - 1 ? q.x1 : x + (cut[i] / T) * L,
        hex = vary(r, r.pick(P.worn ? [...WORN, ...PAINT] : [...PAINT, ...VIVID])),
        up = clamp(P.n + (n > 1 ? r.pick([0, 0, 0, -1, 1]) : 0), 0, 4),
        tile = P.n < 3 && D > 6 && r.chance(0.42),
        y1 = P.f0 + up * P.fh + (i % 3) * 0.17;
      P.houses.push({
        x0: x,
        x1,
        hex,
        up,
        tile,
        y1,
        rise: Math.min(2.6, D * 0.2),
        rh: r.pick([0x5f8a78, 0xb5614c, 0x5f6f88, 0x7f9fc0]),
        k: r.i(0, 3),
        m: r.pick([M.WIN_DOUBLE, M.WIN_ARCH, M.WIN_TONGLAU]),
        t: r.next(),
        trim: r.chance(0.5) ? WHITE : mixHex(hex, 0xffffff, 0.45),
      });
      x = x1;
    }
    P.houses.forEach((h, i) =>
      vol(P, { ...q, x0: h.x0, x1: h.x1 }, 0, h.y1, {
        hex: h.hex,
        sh: mixHex(h.hex, 0xd9d6cc, 0.5),
        fm: h.m,
        bay: 2.4,
        own: 'gu',
        rm: M.WIN_SMALL,
        ad: null,
        small: i > 2,
        par: h.tile
          ? false
          : { kind: ['coping', h.t > 0.62 ? 'plain' : 'cornice', 'plain'][h.k % 3], h: 0.9, hex: h.hex },
        flat: !h.tile,
      }),
    );
    return P;
  },
  draw(mb, P, lod) {
    const { q, f0, fh } = P;
    for (const [i, h] of P.houses.entries())
      if (h.tile)
        gableRoof(
          mb,
          h.x0 + (lod > 1 ? 0 : 0.05),
          q.z0,
          h.x1 - (lod > 1 ? 0 : 0.05),
          q.z1,
          h.y1,
          h.rise,
          { over: lod > 1 ? 0 : 0.02, hex: h.rh, gable: P.vols[i].sh },
          lod,
        );
    shell(mb, P, lod);
    mb = hush(mb, lod);
    if (lod < 2) ground(mb, P, lod);
    P.houses.forEach((h, i) => {
      const v = P.vols[i],
        r = P.S('h' + i),
        end = (s) => (s === 'l' ? i === 0 : i === P.houses.length - 1);
      dress(mb, { ...P, st: P.st && end(P.st) ? P.st : null }, v, (l, e) => {
        if (e.s !== 'f') {
          mb.facade(0, 0, l, 0, 0, f0, M.SHOPFRONT, 4, f0, h.hex);
          if (h.up) mb.facade(0, 0, l, 0, f0, h.y1, M.WIN_DOUBLE, 2.6, fh, h.hex);
          return;
        }
        shops(
          mb,
          { ...P, c: { ...P.c, wall: h.hex } },
          shopUnits(P, P.S('u' + i), l, { w: [3, 5.5], stair: h.up > 0 && l > 3.4 }),
          f0,
          r.fork('s'),
          lod,
        );
        if (lod) {
          if (h.up) mb.facade(0, 0, l, 0, f0, h.y1, h.m, 2.4, fh, h.hex);
          return;
        }
        const Y = h.y1;
        const cg = h.t > 0.62 && l > 3,
          yw = cg ? f0 + h.up * fh : f0;
        if (cg && h.up) mb.facade(0, 0, l, 0, f0, yw, M.WIN_DOUBLE, 2.2, fh, h.hex);
        Q(mb.use(h.hex, h.t < 0.3 ? M.BRICK : M.PLASTER), 0, yw, l, Y);
        if (h.tile) {
          Bx(mb, h.rh, M.ROOF_TILE, 0.02, Y - 0.08, 0, l - 0.02, Y + 0.1, 0.42, 'xXyYZ');
        }
        const m = Math.max(1, Math.round(l / 2.1)),
          s = l / m,
          d = Math.min(0.9, P.F + 0.45);
        for (let f = 0; f < h.up; f++) {
          const y = f0 + f * fh;
          if (cg) {
            cage(mb, 0.25, l - 0.25, y, fh, d, r.i(0, 4), r.pick(PATCH), h.trim, r, f === h.up - 1);
            continue;
          }
          for (let j = 0; j < m; j++) {
            const x = (j + 0.5) * s;
            windowGeo(mb, x, y + 0.85, 0, Math.min(1.35, s - 0.74), 1.55, {
              kind: h.k === 1 ? 'arch' : 'casement',
              trim: h.trim,
              hex: r.pick([0x8fb59a, 0xf4f2ec, 0x8f6a4a, 0x6fa0b8]),
              sill: true,
            });
            const u = r.next();
            if (u < 0.3 && s > 1.7) ac(mb, x, y + 0.13, 0);
            else if (u < 0.5) laundry(mb, x - 0.6, x + 0.6, y + fh - 0.55, 0.42, r.fork(f * 9 + j));
          }
          if (!f) Bx(mb, h.trim, M.PLASTER, 0.23, y - 0.12, 0, l - 0.02, y + 0.08, 0.09, 'xXyYZ');
        }
        if (h.up && l > 3) blades(mb, P, 0.17, f0 + 0.3, Y, r.fork('b'), lod, { n: 1 });
        if (!h.tile && h.k > 1 && l > 3.6 && h.up)
          pediment(mb, l / 2, Y + 0.9, Math.min(l * 0.6, 3.6), 1.1, h.k === 2 ? 'arc' : 'step', h.trim, lod);
      });
      if (!h.tile) {
        const Qr = { ...q, x0: h.x0, x1: h.x1 };
        roofLife(mb, P, Qr, h.y1, 'r' + i, lod, { hut: P.hc ? 0 : 1, dens: 0.4 });
      }
      rear(mb, P, v, lod);
    });
  },
});

// ================================================================================================ towers
/** Dresses every wall of a volume with strips. mod(L, edge) returns the module; walls in light wells ('w') get plain windows. */
function skin(mb, P, v, lod, mod, o = {}) {
  if (lod > 1) return;
  const fh = o.fh ?? P.fh,
    n = Math.round((v.y1 - v.y0) / fh);
  for (const e of v.E) {
    if (e.s === 'c') {
      run(mb, e.pts, v.y0, v.y1, o.cm ?? M.WIN_RIBBON, 2.4, fh, v.hex);
      continue;
    }
    onWall(mb, ...e.pts[0], ...e.pts[1], (L) => {
      const h = (v.y1 - v.y0) / n;
      strips(
        mb,
        e.s === 'w'
          ? lay(L, [['w', Math.min(1.7, L * 0.6), { mat: L > 3 ? M.WIN_DOUBLE : M.WIN_SMALL }]], { end: 0.3, gap: 0.7 })
          : lay(L, mod(L, e), o),
        v.y0,
        n,
        h,
        lod || (e.s === 'b' ? 1 : 0),
        { ...o, hex: v.hex, r: P.S(`sk${e.i}.${Math.round(v.y0)}`) },
      );
    });
  }
}
/** Polygons of tower plans. H plan: light wells in the middle of the sides (sl, sr: which sides); nf / nb: notch in the front / rear wall. */
function hplan(q, { l = 0, r = l, z0 = 0.35, z1 = 0.62, nf = 0, nb = 0, wx = 0.3 } = {}) {
  const D = q.z1 - q.z0,
    W = q.x1 - q.x0,
    a = q.z0 + D * z0,
    e = q.z0 + D * z1,
    m0 = q.x0 + W * (0.5 - wx / 2),
    m1 = q.x0 + W * (0.5 + wx / 2),
    p = [[q.x0, q.z1]];
  if (nf) p.push([m0, q.z1], [m0, q.z1 - nf], [m1, q.z1 - nf], [m1, q.z1]);
  p.push([q.x1, q.z1]);
  if (r) p.push([q.x1, e], [q.x1 - r, e], [q.x1 - r, a], [q.x1, a]);
  p.push([q.x1, q.z0]);
  if (nb) p.push([m1, q.z0], [m1, q.z0 + nb], [m0, q.z0 + nb], [m0, q.z0]);
  p.push([q.x0, q.z0]);
  if (l) p.push([q.x0, a], [q.x0 + l, a], [q.x0 + l, e], [q.x0, e]);
  return p;
}
/** Plant and lift storey on a tower: 'box' | 'louver' | 'frame' | 'step' | 'gable'. Returns the rectangle it takes. */
function crown(P, q, y, r, { hex = P.c.wall2, kinds = ['box', 'louver', 'step', 'frame'] } = {}) {
  const k = r.pick(kinds),
    W = q.x1 - q.x0,
    D = q.z1 - q.z0,
    s = Math.max(0.7, W * r.f(0.14, 0.24)),
    i = {
      x0: q.x0 + s,
      x1: q.x1 - s,
      z0: q.z0 + Math.max(0.7, D * 0.22),
      z1: q.z1 - Math.max(0.7, D * r.f(0.14, 0.3)),
    },
    h = r.f(3, 4.6),
    o = { hex, sh: hex, small: true, fm: M.PLASTER, sm: M.PLASTER, rm: M.PLASTER };
  P.crown = k;
  P.crownQ = i;
  if (i.x1 - i.x0 < 1.8 || i.z1 - i.z0 < 1.8) {
    P.crownQ = null;
    return;
  }
  if (k === 'louver') vol(P, i, y, y + 0.6, { ...o, par: { kind: 'louver', h, hex: mixHex(hex, 0xffffff, 0.4) } });
  else {
    vol(P, i, y, y + h, { ...o, fm: k === 'box' ? M.LOUVER : M.PLASTER, par: { kind: 'coping', h: 0.5, hex } });
    if (k === 'step' && i.x1 - i.x0 > 4 && i.z1 - i.z0 > 4) {
      const j = inset(i, 1, 1, 1);
      vol(P, j, y + h, y + h + 2.6, {
        ...o,
        hex: P.c.wall,
        sh: P.c.wall,
        par: { kind: 'coping', h: 0.4, hex: P.c.wall },
      });
      P.crownTop = [j, y + h + 2.6];
    }
  }
  P.crownTop ??= [i, y + (k === 'louver' ? 0.6 : h)];
}
/** Roof of a tower: clutter round the crown, a mast on top of it, a framed edge. */
function crownLife(mb, P, v, lod, o = {}) {
  const q = v.q,
    r = P.S('cr'),
    a = P.crownQ;
  if (!v.poly || !a)
    roofLife(mb, P, v.poly ? inset(q, (q.z1 - q.z0) * 0.16, (q.x1 - q.x0) * 0.2) : q, v.y1, 'c', lod, {
      dens: 0.5,
      avoid: a ? [a] : [],
      ...o,
    });
  if (a) {
    const [t, y] = P.crownTop,
      x = (t.x0 + t.x1) / 2,
      z = (t.z0 + t.z1) / 2;
    if (P.crown !== 'louver')
      antenna(mb, x, z, y, { kind: P.n > 24 ? 'mast' : 'tv', h: P.n > 24 ? r.f(4, 9) : 2.6 }, lod);
  }
  if (P.crown === 'frame' && a) {
    mb = loud(mb);
    mb.use(P.c.wall2, M.PLASTER);
    const y = v.y1,
      h = 3,
      x0 = a.x0,
      x1 = a.x1,
      z = Math.min(q.z1 - 0.32, q.z1);
    for (const x of [x0, x1]) mb.cbox(x, y, z, 0.3, h, 0.3, 'xXzZ');
    mb.box(x0 - 0.15, y + h, z - 0.15, x1 + 0.15, y + h + 0.3, z + 0.15, 'xXyYzZ');
  }
}
/** Shopping or parking storeys under a tower. P.pq rectangle, P.pn storeys above the ground storey, P.yp its roof. */
const podium = (P, r, pn, kind) => {
  P.pn = pn;
  P.yp = P.f0 + pn * P.fh;
  P.pk = kind;
  P.U = shopUnits(P, P.S('shops'), Math.max(2.4, P.L - (P.lw = clamp(P.L * 0.3, 2.6, 6))), {
    stair: false,
    w: [3.4, 6],
  });
  P.lr = r.chance(0.5);
  vol(P, P.q, 0, P.yp, {
    fm: { park: M.PARKING_DECK, glass: M.CURTAIN_GRID, stone: M.WIN_RIBBON, club: M.WIN_ARCH }[kind],
    hex: P.c.wall2,
    sh: P.c.side,
    own: 'g',
    bay: 3.2,
    sm: kind === 'park' ? M.PARKING_DECK : M.PLASTER,
    rm: kind === 'park' ? M.PARKING_DECK : M.WIN_SMALL,
    par: { kind: 'plain', h: 1.1, hex: P.c.wall2 },
  });
};
/** Its street front: hall of the tower, shops, canopy, boards, blades. */
function podiumFront(mb, P, lod, { hex = P.c.accent ?? 0x5f8a78, mat = M.STONE } = {}) {
  const v = P.vols[0],
    { L, f0, fh, yp, pn, lw, lr } = P,
    r = P.S('pf');
  dress(mb, P, v, (l, e) => {
    if (e.s !== 'f') {
      mb.facade(0, 0, l, 0, 0, f0, M.SHOPFRONT, 4, f0, P.c.wall2);
      return;
    }
    const a = lr ? L - lw : 0,
      s = lr ? 0 : lw;
    lobby(mb, a, a + lw, f0, r, lod, { mat, hex: mixHex(P.c.wall, 0xe2ded6, 0.6), slot: r.pick(FIRMH), accent: hex });
    if (L - lw > 2.3) at(mb, s, 0, 0, 0, () => shops(mb, P, P.U, f0, P.S('front'), lod));
    else if (L - lw > 0.02) Q(mb.use(P.c.wall2, M.PLASTER), s, 0, s + L - lw, f0);
    if (lod) return;
    const m = P.U.length;
    if (pn) {
      Bx(mb, WHITE, M.PLASTER, 0.02, f0 - 0.06, 0, L - 0.02, f0 + 0.14, 0.12, 'xXyYZ');
      if (P.pk !== 'park')
        for (let i = 0; i < pn; i++)
          for (let j = 0; j < m; j++)
            if (r.next() < (P.hc ? 0.3 : 0.55)) {
              const w = Math.min(3.6, (L - lw) / m - 0.8);
              if (w > 1.3)
                sboard(
                  mb,
                  s + ((j + 0.5) * (L - lw)) / m,
                  f0 + i * fh + 0.3,
                  w,
                  r.pick(P.hc ? FIRMH : BOARD),
                  0,
                  r.pick([0xf4f1ea, 0x4a5a94, 0xb5463a, 0x3f7a6a]),
                );
            }
    }
    for (const x of [0.12, L - 0.12])
      if (r.next() < (P.hc ? 0.4 : 0.8))
        blades(mb, P, x, f0 + 0.3, Math.max(yp, f0 + 4), r.fork(x), 0, { n: P.tl ? 3 : 2 });
  });
  if (P.pk === 'club' && !lod) {
    const f = P.vols[1].q,
      z0 = f.z1 + 0.35,
      z1 = P.q.z1 - 0.5;
    if (z1 - z0 > 0.8)
      plantBed(
        mb,
        P.q.x0 + 0.6,
        z0,
        P.q.x1 - 0.6,
        z1,
        yp,
        { trees: z1 - z0 > 1.6 ? 3 : 0, h: [2, 3], hedge: true },
        r,
        0,
      );
  }
}

/** Pencil tower: a whole block of flats on the lot of one shop house. */
reg({
  id: 'pencil',
  zh: '牙签楼',
  w: [3.6, 13],
  d: [6.4, 38],
  floors: [8, 28],
  int: [0.1, 1],
  z: { '': 1, tl: 0.6, hc: 0.75 },
  plan(b, rng) {
    const P = plan(b, rng, { pal: [...MOSAIC, ...PAINT, ...PALE] }),
      r = P.S('v'),
      { q, D, L } = P;
    P.type = r.i(0, 3);
    P.c.wall2 = vary(r, r.pick([...VIVID, 0x9fb4c4, 0xb9a48c, 0x8fb0c8]));
    P.edge = r.pick(['coping', 'plain', 'rail']);
    P.lw = Math.min(L * 0.45, 2.4);
    P.lr = r.chance(0.5);
    P.cap = r.i(0, 3);
    P.db = Math.min(0.6, P.F + 0.3);
    P.U = shopUnits(P, P.S('shops'), Math.max(1, L - P.lw), { stair: false });
    const k = r.chance(0.6) ? 3 : 1,
      w = Math.min(1.5, L * 0.18),
      h =
        D > 11 && L > 4.6
          ? { l: P.st === 'l' ? 0 : w, r: P.st === 'r' ? 0 : w, z0: r.f(0.28, 0.4), z1: r.f(0.55, 0.68) }
          : null,
      shape = h ? hplan(q, h) : q,
      cut = range(k + 1).map((i) => (i === 0 ? P.f0 : i === k ? P.H : P.f0 + Math.round((P.n * i) / k) * P.fh)),
      o = { fm: M.WIN_DOUBLE, sm: M.WIN_SMALL, rm: M.WIN_SMALL, wells: true, own: 'u', bay: 2.2, base: 0 };
    vol(P, shape, 0, P.f0, { ...o, own: 'g', base: P.f0, par: false, flat: false, sh: P.c.side });
    for (let i = 0; i < k; i++) {
      const hex = i % 2 ? P.c.wall2 : P.c.wall;
      vol(P, shape, cut[i], cut[i + 1], {
        ...o,
        hex,
        sh: mixHex(hex, 0xd9d9d4, 0.45),
        par: i === k - 1 ? { kind: P.edge, h: 1, hex } : false,
        flat: i === k - 1 ? undefined : false,
      });
    }
    crown(P, h ? { ...q, z0: q.z0 + D * h.z1 } : q, P.H, r, { kinds: ['box', 'louver', 'frame'] });
    return P;
  },
  draw(mb, P, lod) {
    const { q, L, f0, fh, H, lw, lr, type, c } = P,
      r = P.S('draw');
    shell(mb, P, lod);
    mb = hush(mb, lod);
    if (lod < 2) ground(mb, P, lod, P.vols[0].poly ? { foot: [] } : {});
    const top = P.vols.filter((v) => v.par && !v.small)[0];
    dress(mb, P, P.vols[0], (l, e) => {
      if (e.s !== 'f') {
        mb.facade(0, 0, l, 0, 0, f0, M.STORE_GLASS, 3, f0, c.wall);
        return;
      }
      const a = lr ? L - lw : 0,
        s = lr ? 0 : lw;
      lobby(mb, a, a + lw, f0, r, lod, { slot: r.pick(FIRMH), hex: c.wall2, mat: M.TILE_SMALL });
      at(mb, s, 0, 0, 0, () => shops(mb, P, P.U, f0, P.S('front'), lod));
    });
    for (const v of P.vols)
      if (v.y0 >= f0 && !v.small) {
        const n = Math.round((v.y1 - v.y0) / fh);
        dress(mb, P, v, (l, e) => {
          const f = e.s === 'f',
            d = f ? P.db : Math.min(0.45, P.G[P.st]),
            w = Math.min(2.6, l * 0.55),
            W = l - 0.9;
          const mod =
            type === 0
              ? [['b', w, { d }], ...(l > w + 2 ? [['r', 0.85]] : [])]
              : type === 1
                ? l < 4.4
                  ? [['g', l - 0.8, { d: d + 0.15 }]]
                  : [
                      ['g', Math.min(2.6, l * 0.5), { d: d + 0.15 }],
                      ['w', 1.1],
                    ]
                : type === 2
                  ? l > 5
                    ? [
                        ['w', 1.6],
                        ['f', 0.3, { d: 0.35, hex: c.wall2 }],
                        ['w', 1.6],
                      ]
                    : [['w', W, { bay: W / 2 }]]
                  : [
                      ['w', Math.min(1.5, l * 0.36)],
                      ['r', 0.85],
                      ['w', Math.min(1.5, l * 0.3)],
                    ];
          strips(mb, lay(l, mod, { end: 0.35, gap: 0.3 }), v.y0, n, fh, lod, {
            hex: v.hex,
            mat: P.hc ? M.PLASTER : M.TILE_SMALL,
            slab: WHITE,
            r: P.S('st' + v.y0 + e.i),
          });
        });
      }
    onSide(mb, q, 'f', () => {
      blades(mb, P, 0.12, f0 + 0.3, Math.min(H, f0 + 5 * fh), P.S('b1'), lod, { n: P.hc ? 1 : 3 });
      if (P.cap === 1 && L > 3.8 && !lod) sboard(mb, L / 2, H + 0.02, Math.min(L * 0.6, 3), r.pick(FIRMH), 0);
    });
    rear(mb, P, { ...P.vols[0], y1: H }, lod, { y1: H });
    crownLife(mb, P, top, lod);
  },
});

/** 楼上铺: a commercial tower on a narrow lot with another tenant, another board and another window on every floor. */
reg({
  id: 'signtower',
  zh: '楼上铺大厦',
  w: [3.5, 16],
  d: [6.4, 38],
  floors: [4, 20],
  floorH: 3.3,
  int: [0.1, 1],
  z: { '': 0.7, tl: 1, hc: 0.35 },
  plan(b, rng) {
    const P = plan(b, rng, { pal: [...PALE, ...MOSAIC, 0xbfd6e2, 0xf0b79c] }),
      r = P.S('v'),
      { L } = P;
    P.right = r.chance(0.5);
    P.cw = L > 5 ? clamp(L * 0.26, 1.3, 2.4) : Math.min(1.1, L * 0.3);
    P.core = r.pick([0xe58a74, 0x7fa0d4, 0x3f9a8a, 0xf2b33c, 0x8a7cc8, 0xd9d2c4]);
    P.ten = range(P.n).map(() => [
      r.next(),
      r.pick(P.hc ? FIRMH : BOARD),
      r.pick([0xf4f1ea, 0x4a5a94, 0xb5463a, 0x3f7a6a, 0xf2d58a, 0xf4f1ea]),
      r.pick([M.CURTAIN_GRID, M.WIN_RIBBON, M.CURTAIN_WARM, M.STORE_GLASS, M.WIN_RIBBON]),
      r.f(0.55, 0.9),
    ]);
    P.U = shopUnits(P, P.S('shops'), L - P.cw, { stair: false, w: [3, 5] });
    P.mode = r.i(0, 1);
    vol(P, P.q, 0, P.H, {
      fm: M.WIN_RIBBON,
      own: 'gu',
      bay: 2.4,
      ad: P.st ? null : r.pick(['l', 'r', null]),
      par: { kind: r.pick(['plain', 'rail', 'coping']), h: 1, hex: P.c.wall },
    });
    P.fac = FAR.RIBBON;
    return P;
  },
  draw(mb, P, lod) {
    const { q, L, f0, fh, n, H, c, cw, core, right } = P,
      v = P.vols[0],
      r = P.S('draw'),
      a = right ? 0 : cw,
      b = right ? L - cw : L,
      t = right ? L - cw : 0,
      W = b - a,
      m = (a + b) / 2;
    shell(mb, P, lod);
    mb = hush(mb, lod);
    if (lod < 2) ground(mb, P, lod);
    dress(mb, P, v, (l, e) => {
      if (e.s !== 'f') {
        mb.facade(0, 0, l, 0, 0, f0, M.STORE_GLASS, 4, f0, c.wall);
        mb.facade(0, 0, l, 0, f0, H, M.WIN_RIBBON, 2.4, fh, c.wall);
        if (!lod)
          for (let i = 0; i < n; i += 1)
            if (P.ten[i][0] < 0.5)
              sboard(mb, l * 0.5, f0 + i * fh - 0.02, Math.min(l * 0.5, 3), P.ten[i][1], 0, P.ten[i][2]);
        return;
      }
      if (cw > 1.35) lobby(mb, t, t + cw, f0, r, lod, { hex: core, mat: M.TILE_SMALL });
      else if (lod) mb.facade(t, 0, t + cw, 0, 0, f0, M.STORE_GLASS, 2, f0, core);
      else stairDoor(mb, P, t, t + cw, f0, r);
      at(mb, a, 0, 0, 0, () => shops(mb, P, P.U, f0, P.S('front'), lod));
      if (P.mode) mb.facade(t, 0, t + cw, 0, f0, H, M.CURTAIN_GRID, cw, fh, 0xa9d3e8);
      else {
        Q(mb.use(core, M.TILE_SMALL), t, f0, t + cw, H);
        if (!lod)
          for (let i = 0; i < n; i++)
            pane(mb, t + cw * 0.28, f0 + i * fh + 0.7, t + cw * 0.72, f0 + i * fh + 2.6, 0.03);
      }
      if (lod) {
        mb.facade(a, 0, b, 0, f0, H, M.WIN_RIBBON, 2.4, fh, c.wall);
        for (let i = 0; i < n; i += 2)
          sboard(mb, m, f0 + i * fh - 0.1, Math.min(W * 0.8, 3), P.ten[i][1], 1, P.ten[i][2]);
      } else
        P.ten.forEach(([k, sl, hx, mat, w], i) => {
          const y = f0 + i * fh,
            bw = Math.min(W * w, 3.2),
            bh = Math.min(bw / 4 + 0.08, 0.88);
          mb.facade(
            a,
            0,
            b,
            0,
            y,
            y + fh,
            mat,
            mat === M.STORE_GLASS ? 3 : 1.6,
            fh,
            k < 0.3 ? mixHex(c.wall, hx, 0.35) : c.wall,
          );
          if (k < 0.86) {
            Bx(mb, k < 0.4 ? hx : c.wall2, M.METAL_PANEL, a + 0.17, y - 0.06, 0, b - 0.17, y + 0.88, 0.1, 'xXyYZ');
            fasciaSign(
              mb,
              W > 4.6 && i % 2 ? a + bw / 2 + 0.2 : m,
              y,
              0.1,
              bw,
              bh - 0.02,
              { slot: sl, hex: hx, d: 0.12 },
              null,
              0,
            );
          } else {
            ac(mb, a + 0.6, y + 0.15);
            if (W > 2.6) ac(mb, b - 0.6, y + 0.15);
          }
        });
      const w = P.tl ? 1.2 : 1;
      blades(mb, P, right ? b : a, f0 + 0.35, H, P.S('b1'), lod, { n: 6, w });
      if (L > 6.5) blades(mb, P, right ? 0.12 : L - 0.12, f0 + 0.35, H, P.S('b2'), lod, { n: 3 });
    });
    paintAd(mb, P, v, v.ad, lod);
    rear(mb, P, v, lod);
    roofLife(mb, P, q, H, 0, lod, { bill: 0.7, dens: 0.7, hut: P.hc ? 0 : 1 });
  },
});

/** Apartment tower on a podium of shops, garages or a club garden: bay windows, recesses full of air conditioners, coloured bands of tiles. */
reg({
  id: 'bay',
  zh: '飘窗高层公寓',
  w: [14, 40],
  d: [12, 40],
  floors: [13, 48],
  floorH: 3,
  int: [0, 1],
  z: { '': 1, tl: 0.7, hc: 0.5 },
  plan(b, rng) {
    const P = plan(b, rng, { pal: [...MOSAIC, ...PAINT, ...PALE] }),
      r = P.S('v'),
      { q, D, L } = P;
    P.c.wall2 = vary(r, r.pick([...VIVID, ...MOSAIC, 0x9fb4c4]));
    podium(P, r, r.i(1, 3), r.pick(['park', 'glass', 'stone', 'club']));
    const fr = P.pk === 'club' && D > 18 ? r.f(2, 3) : r.f(0.87, 1.1),
      t = inset(q, fr, L > 24 ? r.f(0.87, 2.2) : 0.8, 0.65),
      W = t.x1 - t.x0,
      E = t.z1 - t.z0;
    P.type = r.i(0, 3);
    P.vert = r.chance(0.5);
    const shape = r.pick([
        () => hplan(t, { l: Math.min(2.6, W * 0.16) }),
        () => hplan(t, { l: Math.min(2.2, W * 0.14), nf: Math.min(2, E * 0.15), wx: 0.22 }),
        () => hplan(t, { nf: Math.min(2.2, E * 0.18), nb: Math.min(3, E * 0.2), wx: 0.26 }),
        () => hplan(t, { l: Math.min(3, W * 0.18), nb: Math.min(2.4, E * 0.16), z0: 0.4, z1: 0.7 }),
      ])(),
      k = r.pick([1, 3, 4]),
      n0 = P.n - P.pn,
      o = { fm: M.WIN_DOUBLE, sm: M.WIN_DOUBLE, rm: M.WIN_DOUBLE, wells: true, own: 'all', bay: 2.6 };
    for (let i = 0; i < k; i++) {
      const y0 = P.yp + Math.round((n0 * i) / k) * P.fh,
        y1 = P.yp + Math.round((n0 * (i + 1)) / k) * P.fh,
        hex =
          k === 1 ? P.c.wall : k === 3 ? (i === 1 ? P.c.wall2 : P.c.wall) : mixHex(P.c.wall, P.c.wall2, i / (k - 1));
      vol(P, shape, y0, y1, {
        ...o,
        hex,
        sh: hex,
        par: i === k - 1 ? { kind: 'plain', h: 1.2, hex } : false,
        flat: i === k - 1 ? undefined : false,
      });
    }
    P.top = P.vols[P.vols.length - 1];
    crown(P, inset(t, E * 0.12, W * 0.2, E * 0.12), P.H, r);
    return P;
  },
  draw(mb, P, lod) {
    const { type, c } = P;
    shell(mb, P, lod);
    mb = hush(mb, lod);
    if (lod < 2) ground(mb, P, lod);
    const s = P.vert ? c.wall2 : undefined,
      keep = P.n > 26 ? 2 : 1;
    const mod = [
      () => [
        ['b', 2.1],
        ['r', 0.9],
        ['b', 2.1],
      ],
      () => [
        ['g', 2.6, { d: 0.55 }],
        ['w', 1.3],
        ['r', 0.85],
      ],
      () => [
        ['w', 1.6],
        ['p', 0.35, { hex: s }],
        ['b', 1.8, { band: s }],
      ],
      () => [
        ['b', 1.5],
        ['p', 0.3],
        ['b', 1.5],
        ['a', 0.85, { hex: s }],
      ],
    ][type];
    for (const v of P.vols)
      if (v.own === 'all')
        skin(mb, P, v, lod, mod, { end: 0.4, gap: 0.45, keep, mat: P.hc ? M.PLASTER : M.TILE_SMALL });
    podiumFront(mb, P, lod);
    rear(mb, P, P.vols[0], lod);
    crownLife(mb, P, P.top, lod, { dens: 0.4 });
  },
});

/** Cruciform tower of the housing authority: four arms round a lift core, pastel storeys, laundry on every kitchen balcony. */
reg({
  id: 'cross',
  zh: '十字形住宅塔',
  w: [20, 40],
  d: [20, 40],
  floors: [14, 45],
  floorH: 2.9,
  int: [0, 0.95],
  z: { '': 0.8, tl: 0.35, hc: 0.12 },
  plan(b, rng) {
    const P = plan(b, rng, { pal: PAINT }),
      r = P.S('v'),
      { q } = P;
    P.c.wall2 = mixHex(P.c.wall, vary(r, r.pick(VIVID)), 0.7);
    podium(P, r, r.i(1, 2), r.pick(['club', 'park', 'club', 'stone']));
    const t = inset(q, P.pk === 'club' ? 1.6 : 0.8, 0.7, 0.7),
      W = t.x1 - t.x0,
      D = t.z1 - t.z0,
      ax = clamp(W * r.f(0.4, 0.5), 7.5, 13),
      az = clamp(D * r.f(0.38, 0.48), 7, 13),
      x = (t.x0 + t.x1) / 2 + r.f(-0.1, 0.1) * (W - ax) * 0.5,
      z = (t.z0 + t.z1) / 2,
      [a, e, f, g] = [x - ax / 2, x + ax / 2, z - az / 2, z + az / 2],
      R = P.S('sh').chance(0.35) ? 1.6 : 0;
    const p = [
      [a, t.z1],
      [e, t.z1],
      [e, g + R],
      ...(R
        ? [
            [e + R, g + R],
            [e + R, g],
          ]
        : [[e, g]]),
      [t.x1, g],
      [t.x1, f],
      [e, f],
      [e, t.z0],
      [a, t.z0],
      [a, f],
      [t.x0, f],
      [t.x0, g],
      ...(R
        ? [
            [a - R, g],
            [a - R, g + R],
          ]
        : [[a, g]]),
      [a, g + R],
    ].filter((v, i, l) => {
      const w = l[(i + 1) % l.length];
      return Math.hypot(v[0] - w[0], v[1] - w[1]) > 0.05;
    });
    const k = r.pick([2, 3, 5]),
      n0 = P.n - P.pn,
      mode = r.i(0, 1);
    for (let i = 0; i < k; i++) {
      const hex = mode ? mixHex(P.c.wall2, P.c.wall, k > 1 ? i / (k - 1) : 0) : i % 2 ? P.c.wall2 : P.c.wall;
      vol(P, p, P.yp + Math.round((n0 * i) / k) * P.fh, P.yp + Math.round((n0 * (i + 1)) / k) * P.fh, {
        fm: M.BALCONY_RAIL,
        sm: M.WIN_PUNCHED,
        rm: M.WIN_DOUBLE,
        hex,
        sh: hex,
        wells: true,
        own: 'all',
        bay: 3,
        par: i === k - 1 ? { kind: 'coping', h: 1.2, hex } : false,
        flat: i === k - 1 ? undefined : false,
      });
    }
    P.top = P.vols[P.vols.length - 1];
    crown(P, { x0: a, x1: e, z0: f, z1: g }, P.H, r, { kinds: ['step', 'box'] });
    return P;
  },
  draw(mb, P, lod) {
    shell(mb, P, lod);
    mb = hush(mb, lod);
    if (lod < 2) ground(mb, P, lod);
    const w2 = P.c.wall2;
    for (const v of P.vols)
      if (v.own === 'all') {
        skin(
          mb,
          P,
          v,
          lod,
          (L) =>
            L > 9
              ? [
                  ['g', 2.1, { d: 0.55, glass: 0xdfe9ec }],
                  ['w', 1.4],
                  ['r', 0.9],
                ]
              : [
                  ['w', 1.5],
                  ['r', 0.9],
                  ['w', 1.5],
                ],
          { end: 0.4, gap: 0.4, mat: M.PLASTER },
        );
        if (!lod)
          for (const e of v.E)
            if (e.s === 'f' || e.s === P.st)
              onWall(mb, ...e.pts[0], ...e.pts[1], (L) => {
                const r = P.S('ln' + e.i + v.y0),
                  n = Math.round((v.y1 - v.y0) / P.fh);
                for (let i = 0; i < n; i++)
                  if (v.y0 + i * P.fh < 45 && r.next() < 0.5)
                    laundry(mb, 1.2, Math.min(3.4, L - 1), v.y0 + i * P.fh + 2.2, 0.62, r.fork(i));
              });
      }
    podiumFront(mb, P, lod, { hex: w2 });
    rear(mb, P, P.vols[0], lod);
    if (lod) return;
    const q = P.q,
      r = P.S('gd'),
      t = P.top;
    for (const [sx, sz] of [
      [-1, 1],
      [1, 1],
      [-1, -1],
      [1, -1],
    ]) {
      const X =
          sx < 0
            ? [q.x0 + 0.8, Math.min(...t.p.filter((p) => p[1] === t.q.z1).map((p) => p[0])) - 2.4]
            : [Math.max(...t.p.filter((p) => p[1] === t.q.z1).map((p) => p[0])) + 2.4, q.x1 - 0.8],
        zz = t.p.filter((p) => p[0] === t.q.x1).map((p) => p[1]),
        Zz = sz > 0 ? [Math.max(...zz) + 2.4, t.q.z1] : [q.z0 + 0.8, Math.min(...zz) - 0.8];
      if (X[1] - X[0] > 1.6 && Zz[1] - Zz[0] > 1.6)
        plantBed(mb, X[0], Zz[0], X[1], Zz[1], P.yp, { trees: 2, h: [2.4, 4] }, r, 0);
    }
  },
});

// ================================================================================================ offices and banks
const FACADES = {
  slab: M.WIN_RIBBON,
  fin: M.CURTAIN_FINS,
  egg: M.WIN_PUNCHED,
  port: M.WIN_PUNCHED,
  sun: M.WIN_RIBBON,
  glass: M.CURTAIN_GRID,
  blue: M.CURTAIN_BLUE,
  warm: M.CURTAIN_WARM,
};
/** Office walls of a volume in one of the manners of FACADES. dp: how far they may project, by edge name. Edges that are not in dp keep the plain pattern. */
function office(mb, P, v, lod, mode, dp, { bay = 1.5, trim = WHITE, fh = P.fh, step = 1 } = {}) {
  const n = Math.max(1, Math.round((v.y1 - v.y0) / fh)),
    h = (v.y1 - v.y0) / n,
    y0 = v.y0,
    y1 = v.y1;
  for (const e of v.E) {
    if (e.s === 'c') {
      run(mb, e.pts, y0, y1, FACADES[mode] === M.WIN_PUNCHED ? M.WIN_RIBBON : FACADES[mode], bay, h, v.hex);
      continue;
    }
    const d = dp[e.s] ?? 0;
    onWall(mb, ...e.pts[0], ...e.pts[1], (L) => {
      if (lod) {
        /* the grid of fins as one plane at its depth */ const o = d > 0.3 ? loud(mb) : mb,
          k = d > 0.3 ? d : 0;
        const m = k ? 0.03 : 0;
        o.facade(m, k, L - m, k, y0, y1, FACADES[mode], mode === 'egg' || mode === 'port' ? 2.6 : bay, h, v.hex);
        if (k) o.use(trim, M.PLASTER).box(m, y0, 0, L - m, y1, k, 'xXyY');
        return;
      }
      const m = Math.max(1, Math.round(L / (mode === 'egg' || mode === 'port' ? 2.6 : bay * 2))),
        s = L / m;
      if (d < 0.05 || (mode !== 'port' && mode !== 'egg'))
        mb.facade(0, 0, L, 0, y0, y1, FACADES[mode], mode === 'egg' || mode === 'port' ? s : bay, h, v.hex);
      if (d < 0.05) return;
      if (mode === 'slab') {
        mb.use(trim, M.PLASTER);
        for (let i = 0; i < n; i += step) mb.box(0.02, y0 + i * h - 0.14, 0, L - 0.02, y0 + i * h + 0.18, d, 'xXyYZ');
      } else if (mode === 'fin') {
        mb.use(trim, M.METAL_PANEL);
        for (let i = 0; i <= m; i++) {
          const x = clamp(i * s, 0.13, L - 0.13);
          mb.box(x - 0.09, y0 + 0.05, 0, x + 0.09, y1 - 0.05, d, 'xXyYZ');
        }
      } else if (mode === 'egg') {
        mb.facade(0, 0, L, 0, y0, y1, M.CURTAIN_GRID, s / 2, h, 0xa9cfe8);
        mb.use(v.hex, M.PLASTER);
        for (let i = 0; i <= m; i++) {
          const x = clamp(i * s, 0.22, L - 0.22);
          mb.box(x - 0.2, y0, 0, x + 0.2, y1 - 0.05, d, 'xXYZ');
        }
        mb.use(mixHex(v.hex, 0xffffff, 0.3), M.PLASTER);
        for (let i = 0; i < n; i++) mb.box(0.03, y0 + i * h, 0, L - 0.03, y0 + i * h + 0.75, d * 0.7, 'yYZ');
      } else if (mode === 'port') {
        Q(mb.use(v.hex, M.METAL_PANEL), 0, y0, L, y1);
        const R = Math.min(0.92, s * 0.36, h * 0.36);
        for (let i = 0; i < n; i++)
          for (let j = 0; j < m; j++) {
            const x = (j + 0.5) * s,
              y = y0 + (i + 0.52) * h;
            mb.use(trim, M.PLAIN);
            disc(mb, x, y, 0.03, R + 0.12, y > 40 ? 8 : 12);
            mb.use((i * 7 + j * 3) % 11 < 2 ? 0xc6e2f2 : 0x7fb0d8, M.GLASS);
            disc(mb, x, y, 0.06, R, y > 40 ? 8 : 12);
          }
      } else if (mode === 'sun') {
        mb.use(trim, M.PLAIN);
        for (let i = 0; i < n; i += step)
          for (const k of [0.62, 0.8])
            mb.box(0.04, y0 + (i + k) * h, 0.12, L - 0.04, y0 + (i + k) * h + 0.07, d, 'xXyYzZ');
        for (let i = 0; i <= m; i += 2) {
          const x = clamp(i * s, 0.1, L - 0.1);
          mb.box(x - 0.05, y0, 0, x + 0.05, y1 - 0.05, 0.1, 'xXYZ');
        }
      } else {
        mb.use(trim, M.METAL_PANEL);
        for (let i = 0; i < n; i += 4) mb.box(0.02, y0 + i * h - 0.1, 0, L - 0.02, y0 + i * h + 0.12, 0.08, 'xXyYZ');
      }
    });
  }
}
/** Straight bar between two points of the wall frame, w wide, d deep in front of z. */
function bar(mb, x0, y0, x1, y1, w, z, d) {
  const l = Math.hypot(x1 - x0, y1 - y0),
    u = (-(y1 - y0) / l) * (w / 2),
    v = ((x1 - x0) / l) * (w / 2),
    a = [x0 - u, y0 - v],
    b = [x1 - u, y1 - v],
    c = [x1 + u, y1 + v],
    e = [x0 + u, y0 + v],
    Z = z + d;
  mb.quad([...a, Z], [...b, Z], [...c, Z], [...e, Z]);
  mb.quad([...e, Z], [...c, Z], [...c, z], [...e, z]);
  mb.quad([...a, z], [...b, z], [...b, Z], [...a, Z]);
}
/** Ground storey of an office house: a high hall behind columns and, if there is room, shops. */
function hall(mb, P, L, h, lod, { hex, accent = 0x2f7fc9, share = 0.5, slot, shop = true } = {}) {
  const r = P.S('hall'),
    w = shop && L > 6.5 ? clamp(L * share, 3.4, 11) : L,
    right = P.b.seed % 2,
    a = right ? L - w : 0,
    s = right ? 0 : w;
  lobby(mb, a, a + w, h, r, lod, { hex: hex ?? 0xe2ded6, mat: M.STONE, slot, accent, depth: Math.min(1.8, P.D * 0.2) });
  if (w < L - 0.05)
    at(mb, s, 0, 0, 0, () =>
      shops(mb, P, shopUnits(P, P.S('shops'), L - w, { stair: false, w: [3.4, 5.6] }), h, P.S('front'), lod),
    );
}
/** Name in letters on the head of an office tower. */
const topSign = (mb, L, y, w, slot, lod, hex) => {
  const k = Math.min(w, L * 0.86);
  if (k > 1.4) sboard(mb, L / 2, y, k, slot, lod, hex);
};

/** Glass sliver: offices on the lot of one old house, a folded front, a service strip on one side. */
reg({
  id: 'sliver',
  zh: '窄幅玻璃楼',
  w: [3.5, 17],
  d: [6.4, 40],
  floors: [5, 32],
  floorH: 3.6,
  int: [0.1, 1],
  z: { '': 0.4, hc: 1.1 },
  plan(b, rng) {
    const P = plan(b, rng, { f0: b.floors > 7 ? [5, 6.6] : [4.2, 5], pal: PALE }),
      r = P.S('v'),
      { q, L, D } = P;
    P.type = r.i(0, 3);
    P.right = P.st ? P.st === 'l' : r.chance(0.5);
    P.cw = L > 4.6 ? clamp(L * 0.22, 1, 2) : 0;
    P.g = vary(r, r.pick(GLASS));
    P.mode = r.pick(['glass', 'fin', 'blue', 'slab', 'glass']);
    P.trim = r.pick([WHITE, 0xc3ccd6, 0xe9e2d2, 0x9fb0c4]);
    P.core = r.pick([...PALE, ...STONE, 0xc3ccd6]);
    P.slot = r.pick(FIRMH);
    const cx = P.right ? q.x1 - P.cw : q.x0 + P.cw,
      o = { fm: FACADES[P.mode], sm: M.WIN_RIBBON, rm: M.WIN_RIBBON, bay: 1.5, hex: P.g, sh: P.core, own: 'gu' },
      body = P.right ? { ...q, x1: cx } : { ...q, x0: cx };
    const fold = P.type === 1 && L > 4 ? 0.9 : 0,
      top = P.type === 2 && P.n > 6 && D > 9 ? Math.max(1, Math.round(P.n * r.f(0.2, 0.4))) : 0,
      yt = P.H - top * P.fh;
    const shape = fold
      ? chamferedCorner(body, Math.min(fold * 1.4, (body.x1 - body.x0) * 0.3), P.right ? ['fl'] : ['fr'])
      : body;
    vol(P, shape, 0, yt, { ...o, par: { kind: 'plain', h: 1.2, hex: P.trim } });
    if (top)
      vol(
        P,
        { ...body, z0: body.z0 + 0.25, z1: body.z1 - Math.min(3.2, D * 0.25), x0: body.x0 + 0.2, x1: body.x1 - 0.2 },
        yt,
        P.H,
        { ...o, par: { kind: 'plain', h: 1.4, hex: P.trim } },
      );
    if (P.cw)
      vol(P, P.right ? { ...q, x0: cx, z1: q.z1 - 0.3 } : { ...q, x1: cx, z1: q.z1 - 0.3 }, 0, P.H + 2.6, {
        fm: M.METAL_PANEL,
        sm: M.WIN_RIBBON,
        rm: M.LOUVER,
        hex: P.core,
        sh: P.core,
        own: 'g',
        par: { kind: 'plain', h: 0.5, hex: P.core },
      });
    P.fac = FAR.CURTAIN;
    return P;
  },
  draw(mb, P, lod) {
    const { f0, fh, right, cw, L, q } = P,
      r = P.S('draw'),
      v = P.vols[0];
    shell(mb, P, lod);
    mb = hush(mb, lod);
    if (lod < 2)
      ground(mb, P, lod, {
        foot: P.vols.filter((k) => !k.y0).map((k) => (k.poly ? { ...k.q, z1: k.q.z1 - 1 } : k.q)),
        kind: 'stone',
      });
    const W = L - cw,
      dp = { f: Math.min(0.32, P.F), [P.st]: Math.min(0.3, P.G[P.st] ?? 0) };
    for (const k of P.vols) {
      if (k.own !== 'gu') continue;
      const y0 = k.y0 || f0,
        vv = { ...k, y0, E: k.E.filter((e) => street(P, e.s)) };
      office(mb, P, vv, lod, P.mode, dp, { trim: P.trim });
    }
    for (const e of v.E)
      if (street(P, e.s) && e.s !== 'f') {
        if (e.s === 'c') run(mb, e.pts, 0, f0, M.STORE_GLASS, 2, f0, P.trim);
        else onWall(mb, ...e.pts[0], ...e.pts[1], (l) => mb.facade(0, 0, l, 0, 0, f0, M.STORE_GLASS, 3, f0, P.trim));
      }
    const fe = v.E.find((e) => e.s === 'f');
    onWall(mb, ...fe.pts[0], ...fe.pts[1], (l) => {
      hall(mb, P, l, f0, lod, { hex: P.trim, slot: P.slot });
      Bx(loud(mb), P.trim, M.METAL_PANEL, 0.05, f0 - 0.1, 0, l - 0.05, f0 + 0.1, Math.min(0.9, P.F + 0.45), 'xXyYZ');
      if (!lod) {
        topSign(mb, l, v.y1 + 0.02, 5, P.slot, 0, WHITE);
      }
    });
    if (cw)
      onSide(mb, P.vols[P.vols.length - 1].q, 'f', (l) => {
        if (lod) mb.facade(0, 0, l, 0, 0, f0, M.LOUVER, 2, f0, P.core);
        else {
          Q(mb.use(P.core, M.STONE), 0, 0, l, f0);
          door(mb, l / 2, 0, 0, Math.min(0.9, l - 0.2), 2.1, { kind: 'metal' });
          Q(mb.use(mixHex(P.core, 0x6f86a8, 0.45), M.LOUVER, 8, 12), 0.15, 2.7, l - 0.15, f0 - 0.4, 0.03);
        }
        const s = Math.min(l - 0.24, 1.3),
          y = P.H + 1.9 - s * 2;
        if (!lod && s > 0.6) mb.sign('v', r.pick(FIRMV), l / 2, y, 0.04, s);
        if (!lod)
          for (let i = 0; i < P.n; i += 2)
            if (f0 + (i + 1) * fh < y - s * 2)
              pane(mb, l / 2 - 0.3, f0 + i * fh + 0.4, l / 2 + 0.3, f0 + i * fh + 3, 0.03);
      });
    onSide(mb, q, 'f', () => {
      if (L > 4)
        blades(mb, P, right ? 0.12 : L - 0.12, f0 + 0.6, f0 + 5 * fh, P.S('b1'), lod, { n: 1, z: dp.f + 0.03 });
    });
    rear(mb, P, { ...v, y1: v.y1 }, lod);
    const t = P.vols.filter((k) => k.own === 'gu').pop();
    roofLife(mb, P, t.q, t.y1, 0, lod, { dens: 0.4, big: P.n > 14, solar: P.type === 3 });
    if (t !== v && !lod) {
      const g = v.q,
        z = t.q.z1;
      if (g.z1 - z > 1.7)
        plantBed(mb, g.x0 + 0.5, z + 0.7, g.x1 - 0.5, g.z1 - 0.5, v.y1, { hedge: true, trees: 1, h: [1.8, 2.6] }, r, 0);
    }
  },
});

/** Office slab of the sixties to eighties: concrete frame, sun blades, round windows or bands, a separate stair tower. */
reg({
  id: 'office',
  zh: '商业大厦',
  w: [9, 40],
  d: [6.4, 40],
  floors: [5, 34],
  floorH: 3.5,
  int: [0, 1],
  z: { '': 0.65, tl: 0.3, hc: 0.9 },
  plan(b, rng) {
    const P = plan(b, rng, { f0: [4.6, 5.8], pal: [...PALE, ...MOSAIC, ...STONE] }),
      r = P.S('v'),
      { q, L, D } = P;
    P.mode = r.pick(['slab', 'fin', 'egg', 'egg', 'port', 'sun', 'slab']);
    P.trim = r.chance(0.6) ? WHITE : mixHex(P.c.wall, 0xffffff, 0.5);
    P.slot = r.pick(FIRMH);
    P.right = r.chance(0.5);
    P.cw = L > 13 && r.chance(0.65) ? clamp(L * 0.18, 2.6, 4.4) : 0;
    P.core = vary(r, r.pick([...STONE, 0xc8a48c, 0xb9c4cc, ...MOSAIC]));
    const step = D > 14 && P.n > 7 && r.chance(0.6),
      pn = step ? r.i(1, 2) : 0,
      sb = step ? r.f(1.6, 3) : 0,
      hex = P.c.wall,
      o = {
        fm: FACADES[P.mode],
        sm: P.mode === 'port' || P.mode === 'egg' ? M.WIN_PUNCHED : M.WIN_RIBBON,
        rm: M.WIN_RIBBON,
        hex,
        sh: P.c.side,
        bay: P.mode === 'egg' || P.mode === 'port' ? 2.6 : 1.5,
      };
    P.yp = P.f0 + pn * P.fh;
    P.pn = pn;
    if (step) vol(P, q, 0, P.yp, { ...o, fm: M.CURTAIN_GRID, own: 'gu', par: { kind: 'plain', h: 1.1, hex: P.trim } });
    const e = step ? 0.25 : 0,
      t = { x0: q.x0 + e, x1: q.x1 - e, z0: q.z0 + e, z1: q.z1 - sb },
      y0 = step ? P.yp : 0,
      cx = P.right ? t.x1 - P.cw : t.x0 + P.cw;
    P.main = vol(P, P.cw ? (P.right ? { ...t, x1: cx } : { ...t, x0: cx }) : t, y0, P.H, {
      ...o,
      own: step ? 'u' : 'gu',
      par: { kind: r.pick(['coping', 'plain', 'louver']), h: 1.4, hex: P.trim },
    });
    if (P.cw)
      P.stair = vol(P, P.right ? { ...t, x0: cx, z1: t.z1 - 0.7 } : { ...t, x1: cx, z1: t.z1 - 0.7 }, y0, P.H + 3.8, {
        fm: M.PLASTER,
        sm: M.WIN_SMALL,
        rm: M.WIN_SMALL,
        hex: P.core,
        sh: P.core,
        own: step ? '' : 'g',
        par: { kind: 'coping', h: 0.6, hex: P.core },
      });
    P.fac = { slab: FAR.RIBBON, sun: FAR.RIBBON, fin: FAR.FINS }[P.mode] ?? FAR.PUNCHED;
    return P;
  },
  draw(mb, P, lod) {
    const { f0, fh, q, L, main, stair, pn, yp } = P,
      r = P.S('draw'),
      v = P.vols[0];
    shell(mb, P, lod);
    mb = hush(mb, lod);
    if (lod < 2) ground(mb, P, lod, { foot: P.vols.filter((k) => !k.y0).map((k) => k.q) });
    const dp = { f: pn ? 0.5 : Math.min(0.5, P.F + 0.1), [P.st]: Math.min(0.4, P.G[P.st] ?? 0) };
    office(mb, P, { ...main, y0: main.y0 || f0, E: main.E.filter((e) => street(P, e.s)) }, lod, P.mode, dp, {
      trim: P.trim,
    });
    dress(mb, P, v, (l, e) => {
      if (e.s === 'f') {
        hall(mb, P, l, f0, lod, { hex: P.core, slot: P.slot, share: 0.42 });
        Bx(loud(mb), P.trim, M.PLASTER, 0.07, f0 - 0.1, 0, l - 0.07, f0 + 0.12, Math.min(0.8, P.F + 0.5), 'xXyYZ');
      } else mb.facade(0, 0, l, 0, 0, f0, M.STORE_GLASS, 3.4, f0, P.trim);
      if (pn) {
        mb.facade(0, 0, l, 0, f0, yp, M.CURTAIN_GRID, 1.6, fh, P.trim);
        if (!lod && e.s === 'f')
          for (let i = 0; i < pn; i++) {
            const w = Math.min(l * 0.3, 4);
            sboard(mb, l * (i % 2 ? 0.28 : 0.72), f0 + i * fh + 0.4, w, r.pick(P.hc ? FIRMH : BOARD), 0);
          }
      }
    });
    if (stair)
      onSide(mb, stair.q, 'f', (l) => {
        if (!stair.y0) {
          if (lod) mb.facade(0, 0, l, 0, 0, f0, M.SHUTTER, l, f0, P.core);
          else {
            Q(mb.use(P.core, M.STONE), 0, 0, l, f0);
            rollerDoor(mb, 0.35, l - 0.35, 0, 0, 2.7, {});
            lampWall(mb, l / 2, 3.2, 0, 'tube', { w: 0.6 });
          }
        }
        if (lod) return;
        const a = stair.y0 || f0,
          s = Math.min(l - 0.8, 2.2),
          y = P.H + 3 - s * 2;
        for (let i = 0; a + (i + 1) * fh < y - s * 2; i++)
          pane(mb, l * 0.3, a + i * fh + 1.1, l * 0.7, a + i * fh + 2.2, 0.03);
        if (y - s * 2 > a) mb.sign('v', r.pick(FIRMV), l / 2, y, 0.04, s);
      });
    onSide(mb, q, 'f', () => {
      for (const x of [0.12, L - 0.12])
        if (r.next() < 0.5)
          blades(mb, P, x, f0 + 0.6, f0 + 4 * fh, P.S('b' + x), lod, { n: 2, z: pn ? 0 : dp.f + 0.03 });
    });
    if (!stair) onSide(mb, main.q, 'f', (l) => topSign(mb, l, P.H + 0.08, 7, P.slot, lod, WHITE));
    rear(mb, P, v, lod);
    roofLife(mb, P, main.q, P.H, 0, lod, { dens: 0.4, big: true, bill: stair ? 0.4 : 0, slots: FIRMH });
    if (pn && !lod)
      for (let i = 0; i < Math.floor(L / 3); i++) planterPot(mb, q.x0 + 1.5 + i * 3, yp, q.z1 - 0.75, 0.3, r);
  },
});

/** Middling glass office of stacked boxes that slide back and forth, planted terraces on the setbacks. */
reg({
  id: 'glass',
  zh: '叠盒玻璃办公楼',
  step: true,
  w: [7.5, 40],
  d: [6.4, 40],
  floors: [4, 28],
  floorH: 3.7,
  int: [0.1, 1],
  z: { '': 0.45, hc: 1.1 },
  plan(b, rng) {
    const P = plan(b, rng, { f0: [4.8, 6], pal: PALE }),
      r = P.S('v'),
      { q, L, D } = P,
      k = P.n < 5 ? r.i(1, 2) : r.i(2, 4),
      mx = Math.min(3.4, D * 0.24);
    P.trim = r.pick([WHITE, 0xe9e2d2, 0xc9d3dc]);
    P.slot = r.pick(FIRMH);
    P.modes = [];
    let y = 0;
    const cut = range(k + 1).map((i) => (i ? P.f0 + Math.round((P.n * i) / k) * P.fh : 0)),
      g = [vary(r, r.pick(GLASS)), vary(r, r.pick(GLASS))],
      ms = [r.pick(['glass', 'blue']), r.pick(['fin', 'slab', 'sun', 'warm'])],
      side = r.chance(0.5) ? 1 : -1;
    let last = 0;
    for (let i = 0; i < k; i++) {
      y = cut[i];
      const s = i ? (i % 2 ? r.f(0.5, 1) * mx : r.f(0.12, 0.35) * mx) : 0;
      let w = i && L > 12 && r.chance(0.6) ? L * r.f(0.1, 0.25) : 0.17 * (i % 2);
      if (w > 0.2 && Math.abs(w - last) < 0.52) w = last + 0.52;
      /* no two boxes flush on the stepped side, not even with the fins of a street wall (0.35) in front */ last = w;
      const mode = ms[i % 2];
      P.modes.push(mode);
      vol(
        P,
        {
          x0: q.x0 + (side < 0 ? w : 0.17 * (i % 2)),
          x1: q.x1 - (side > 0 ? w : 0.17 * (i % 2)),
          z0: q.z0 + 0.17 * (i % 2),
          z1: q.z1 - s,
        },
        y,
        cut[i + 1],
        {
          fm: FACADES[mode],
          sm: i % 2 ? M.WIN_RIBBON : M.CURTAIN_GRID,
          rm: M.WIN_RIBBON,
          hex: g[i % 2],
          sh: mixHex(g[i % 2], P.trim, 0.5),
          bay: 1.5,
          own: 'gu',
          par: { kind: 'plain', h: 1.1, hex: P.trim },
        },
      );
    }
    P.fac = FAR.CURTAIN;
    return P;
  },
  draw(mb, P, lod) {
    const { f0, q } = P,
      r = P.S('draw'),
      N = P.vols.length;
    shell(mb, P, lod);
    mb = hush(mb, lod);
    if (lod < 2) ground(mb, P, lod, { kind: 'plaza' });
    const dp0 = { f: Math.min(0.4, P.F), [P.st]: Math.min(0.35, P.G[P.st] ?? 0) };
    P.vols.forEach((v, i) =>
      office(
        mb,
        P,
        { ...v, y0: v.y0 || f0, E: v.E.filter((e) => street(P, e.s)) },
        lod,
        P.modes[i],
        i
          ? {
              ...dp0,
              f: ((s) => (s > 0.02 ? clamp(s - 0.35, 0.1, 0.4) : Math.min(0.4, q.z1 - v.q.z1 + P.F)))(
                P.vols[i - 1].q.z1 - v.q.z1,
              ),
            }
          : dp0, // ends in front of the inner face of the parapet below
        { trim: P.trim },
      ),
    );
    dress(mb, P, P.vols[0], (l, e) => {
      if (e.s !== 'f') {
        mb.facade(0, 0, l, 0, 0, f0, M.STORE_GLASS, 3.4, f0, P.trim);
        return;
      }
      hall(mb, P, l, f0, lod, { hex: P.trim, slot: P.slot, accent: 0x3f9a78 });
      Bx(loud(mb), P.trim, M.METAL_PANEL, 0.04, f0 - 0.12, 0, l - 0.04, f0 + 0.1, Math.min(1.1, P.F + 0.6), 'xXyYZ');
    });
    for (let i = 1; i < N; i++) {
      const a = P.vols[i - 1].q,
        v = P.vols[i];
      mb.use(P.trim, M.METAL_PANEL);
      if (v.q.z1 > a.z1) mb.box(v.q.x0, v.y0, a.z1, v.q.x1, v.y0, v.q.z1, 'y');
      if (v.q.x0 < a.x0) mb.box(v.q.x0, v.y0, v.q.z0, a.x0, v.y0, Math.min(a.z1, v.q.z1), 'y');
      if (v.q.x1 > a.x1) mb.box(a.x1, v.y0, v.q.z0, v.q.x1, v.y0, Math.min(a.z1, v.q.z1), 'y');
      if (v.q.z0 < a.z0) mb.box(Math.max(a.x0, v.q.x0), v.y0, v.q.z0, Math.min(a.x1, v.q.x1), v.y0, a.z0, 'y');
    }
    for (let i = 0; i < N; i++) {
      const v = P.vols[i],
        u = P.vols[i + 1];
      if (!u) {
        roofLife(mb, P, v.q, v.y1, 0, lod, { dens: 0.4, big: P.n > 12, solar: true, garden: P.n < 9 });
        continue;
      }
      if (lod) continue;
      const d = v.q.z1 - u.q.z1,
        a = v.q.x0 + 0.5,
        b = v.q.x1 - 0.5;
      if (d > 1.7)
        plantBed(
          mb,
          a,
          u.q.z1 + 0.75,
          b,
          v.q.z1 - 0.45,
          v.y1,
          { hedge: true, trees: Math.max(1, Math.round((b - a) / 5)), h: [2, 3.4] },
          r,
          0,
        );
      for (const [x0, x1] of [
        [v.q.x0, u.q.x0],
        [u.q.x1, v.q.x1],
      ])
        if (x1 - x0 > 2 && v.q.z1 - u.q.z0 > 8)
          plantBed(
            mb,
            x0 + 0.5,
            u.q.z0 + 1.2,
            x1 - 0.7,
            Math.min(u.q.z1 - 0.3, v.q.z1 - 4),
            v.y1,
            { hedge: false, trees: 2, h: [2, 3.2] },
            r,
            0,
          );
    }
    onSide(mb, P.vols[N - 1].q, 'f', (l) => topSign(mb, l, P.H + 0.06, 6, P.slot, lod, WHITE));
    rear(mb, P, P.vols[0], lod);
  },
});

/** Headquarters of a bank: braced glass, suspended storeys on masts, bundles of fins with round corners, or a stepped crystal. */
reg({
  id: 'bank',
  zh: '银行总部大楼',
  w: [14, 40],
  d: [13, 40],
  floors: [10, 49],
  floorH: 3.8,
  int: [0.3, 1],
  z: { '': 0.35, hc: 1 },
  plan(b, rng) {
    const P = plan(b, rng, { f0: [6.5, 8], pal: PALE, front: [0.9, 1.6] }),
      r = P.S('v'),
      { q, D, L } = P;
    P.type = b.floors < 14 ? r.pick([1, 2]) : r.i(0, 3);
    P.g = vary(r, r.pick(GLASS));
    P.trim = [WHITE, 0xaeb9c6, 0xf1ece0, 0xdfe6ea][P.type];
    P.slot = r.pick([63, 71]);
    const gl = { bay: 1.5, own: 'all', hex: P.g, sh: P.g },
      plain = (h = 1.4) => ({ kind: 'plain', h, hex: P.trim }),
      t = inset(q, 0.8, 0.75, 0.7),
      W = t.x1 - t.x0,
      E = t.z1 - t.z0;
    vol(P, q, 0, P.f0, {
      fm: M.STORE_GLASS,
      own: 'g',
      hex: P.trim,
      sh: P.trim,
      par: { kind: 'plain', h: 0.6, hex: P.trim },
    });
    const n = P.n,
      Y = (k) => P.f0 + Math.round(n * k) * P.fh;
    if (P.type === 0) {
      vol(P, t, P.f0, Y(0.7), { ...gl, fm: M.CURTAIN_BLUE, sm: M.CURTAIN_BLUE, rm: M.CURTAIN_BLUE, par: plain() });
      vol(
        P,
        r.chance(0.5) ? { ...inset(t, 0.65), x1: t.x0 + W * 0.52 } : { ...inset(t, 0.65), x0: t.x1 - W * 0.52 },
        Y(0.7),
        P.H,
        { ...gl, fm: M.CURTAIN_BLUE, sm: M.CURTAIN_BLUE, rm: M.CURTAIN_BLUE, par: plain(2) },
      );
    } else if (P.type === 1) {
      const w = W / 3,
        f = { ...gl, fm: M.CURTAIN_GRID, sm: M.CURTAIN_GRID, rm: M.CURTAIN_GRID };
      const h = [r.f(0.72, 0.85), 1, r.f(0.55, 0.75)];
      if (r.chance(0.5)) h.reverse();
      for (let i = 0; i < 3; i++)
        vol(
          P,
          {
            ...t,
            x0: t.x0 + w * i,
            x1: t.x0 + w * (i + 1),
            z1: t.z1 - (i === 1 ? 0 : 0.35),
            z0: t.z0 + (i === 1 ? 0 : 0.35),
          },
          P.f0,
          Y(h[i]),
          { ...f, par: plain() },
        );
    } else if (P.type === 2) {
      vol(P, roundedCorner(t, Math.min(W, E) * 0.26, ['fl', 'fr', 'br', 'bl'], 4), P.f0, P.H, {
        ...gl,
        fm: M.CURTAIN_FINS,
        sm: M.CURTAIN_FINS,
        rm: M.CURTAIN_FINS,
        par: { kind: 'louver', h: 3, hex: P.trim },
      });
    } else
      for (let i = 0; i < 3; i++)
        vol(
          P,
          chamferedCorner(inset(t, i * Math.min(1.6, E * 0.08), i * Math.min(1.8, W * 0.09), i * 0.5), 1.6 + i * 0.8, [
            'fl',
            'fr',
            'br',
            'bl',
          ]),
          i ? Y([0, 0.5, 0.8][i]) : P.f0,
          Y([0.5, 0.8, 1][i]),
          { ...gl, fm: M.CURTAIN_GRID, sm: M.CURTAIN_GRID, rm: M.CURTAIN_GRID, par: plain(1.2) },
        );
    P.fac = P.type === 2 ? FAR.FINS : FAR.CURTAIN;
    return P;
  },
  draw(mb, P, lod) {
    const { f0, fh, type, trim } = P,
      r = P.S('draw'),
      T = P.vols.slice(1),
      top = T.reduce((a, v) => (v.y1 > a.y1 ? v : a));
    shell(mb, P, lod);
    mb = hush(mb, lod);
    if (lod < 2) ground(mb, P, lod, { kind: 'plaza' });
    for (const v of T) {
      office(
        mb,
        P,
        v,
        lod,
        ['blue', 'glass', 'fin', 'glass'][type],
        type === 2 ? { f: 0.4, l: 0.4, r: 0.4, b: 0.4 } : type === 3 ? { f: 0.1, l: 0.1, r: 0.1, b: 0.1 } : {},
        { trim, bay: type === 2 ? 1.3 : 1.5 },
      );
      for (const e of v.E) {
        if (e.s === 'c' || type > 1 || (type === 1 && e.s !== 'f' && e.s !== 'b')) continue;
        onWall(mb, ...e.pts[0], ...e.pts[1], (l) => {
          const Y0 = v.y0,
            H = v.y1;
          mb.use(trim, M.METAL_PANEL);
          if (type === 0) {
            const m = Math.max(1, Math.round((H - Y0) / (l * 1.1))),
              h = (H - Y0) / m,
              z = 0.03,
              d = 0.22;
            for (let i = 0; i < m; i++) {
              const a = Y0 + i * h;
              bar(mb, 0.5, a + 0.45, l - 0.5, a + h - 0.45, 0.55, z, d);
              bar(mb, l - 0.5, a + 0.45, 0.5, a + h - 0.45, 0.55, z, d + 0.05);
              mb.box(0.55, a - 0.25, 0, l - 0.55, a + 0.25, d + 0.1, 'xXyYZ');
            }
            for (const x of [0.02, l - 0.52]) mb.box(x, Y0, 0, x + 0.5, H, d + 0.15, 'xXYZ');
          } else {
            const st = 7 * fh,
              w = 0.7;
            for (const x of [0.15, l - 0.15 - w]) mb.box(x, Y0, 0, x + w, H, 0.5, 'xXYZ');
            for (let y = Y0 + st; y < H - 2 * fh; y += st) {
              if (!lod) {
                Q(mb.use(mixHex(P.g, 0x7f93b0, 0.5), M.LOUVER, 15, 19), 0.85, y, l - 0.85, y + 2 * fh, 0.04);
                mb.use(trim, M.METAL_PANEL);
              }
              mb.box(0.85, y - 0.2, 0, l - 0.85, y + 0.25, 0.4, 'yYZ');
              mb.box(0.85, y + 2 * fh - 0.25, 0, l - 0.85, y + 2 * fh + 0.2, 0.4, 'yYZ');
              bar(mb, 0.95, y + 0.4, l / 2, y + 2 * fh - 0.3, 0.45, 0.05, 0.26);
              bar(mb, l - 0.95, y + 0.4, l / 2, y + 2 * fh - 0.3, 0.45, 0.05, 0.26);
            }
          }
        });
      }
    }
    dress(mb, P, P.vols[0], (l, e) => {
      if (e.s !== 'f') {
        mb.facade(0, 0, l, 0, 0, f0, M.STORE_GLASS, 4, f0, trim);
        return;
      }
      hall(mb, P, l, f0, lod, { hex: type === 2 ? 0xefe6d2 : trim, slot: P.slot, shop: false, accent: 0x2f7fc9 });
      if (lod) return;
      mb.use(trim, M.STONE);
      const m = Math.max(2, Math.round(l / 6)),
        d = Math.min(0.55, P.land - 0.1);
      if (d > 0.25)
        for (let i = 0; i <= m; i++) {
          const x = clamp((l * i) / m, 0.4, l - 0.4);
          if (i === 0 || i === m || Math.abs(x - l / 2) > 2.2) mb.box(x - 0.35, 0, 0, x + 0.35, f0 - 0.25, d, 'xXYZ');
        }
    });
    onSide(mb, top.q, 'f', (l) => {
      const w = Math.min(l * 0.62, 9),
        y = top.y1 + (type === 2 ? 0.4 : -w / 4 - 0.3);
      if (type === 2) {
        mb.sign('h', P.slot, l / 2, y + w / 8, lod ? 0.3 : 0.2, w * 0.9);
      } else {
        Bx(mb, WHITE, M.PLAIN, l / 2 - w / 2, y, 0, l / 2 + w / 2, y + w / 4 + 0.1, 0.62, 'xXyYZ');
        mb.sign('h', P.slot, l / 2, y + w / 8 + 0.05, 0.62 + (lod ? 0.1 : 0.03), w - 0.2);
      }
    });
    for (const v of T) {
      const s = v === top;
      if (!s && type === 3) continue;
      roofLife(mb, P, v.poly ? inset(v.q, 2.2, 2.2, 2.2) : v.q, v.y1, 'b' + Math.round(v.q.x0), lod, {
        dens: 0.4,
        big: s,
        heli: s && v.q.x1 - v.q.x0 > 17 && v.q.z1 - v.q.z0 > 17,
        garden: !s,
        avoid: !s
          ? type
            ? []
            : [{ x0: top.q.x0 - 0.8, x1: top.q.x1 + 0.8, z0: v.q.z0, z1: v.q.z1 }]
          : [
              { x0: (v.q.x0 + v.q.x1) / 2 - 1.2, x1: (v.q.x0 + v.q.x1) / 2 + 1.2, z0: v.q.z0 + 2.4, z1: v.q.z0 + 4.8 },
            ].slice(type === 0 || type === 3 ? 0 : 1),
      });
    }
    if (type === 0 || type === 3) {
      const x = (top.q.x0 + top.q.x1) / 2,
        z = top.q.z0 + 3.6;
      antenna(mb, x, z, top.y1, { kind: 'mast', h: r.f(8, 14) }, lod);
    }
  },
});

/** Old banking hall of stone: rusticated base, giant order over two storeys, deep cornice, attic, clock or dome. */
reg({
  id: 'bankhall',
  zh: '石造旧银行',
  w: [6.5, 40],
  d: [6.4, 40],
  floors: [2, 10],
  floorH: 3.9,
  int: [0, 1],
  z: { '': 0.22, tl: 0.12, hc: 0.75 },
  plan(b, rng) {
    const P = plan(b, rng, { f0: [5, 5.8], pal: STONE, front: [0.75, 1.2] }),
      r = P.S('v'),
      { q, L } = P;
    P.nb = Math.max(2, Math.round(L / r.f(2.9, 3.6)));
    if (P.nb % 2 === 0) P.nb += L / (P.nb + 1) > 2 ? 1 : -1;
    P.ord = clamp(P.n, 1, r.i(2, 3));
    P.yo = P.f0 + P.ord * P.fh;
    P.round = r.chance(0.5);
    P.trim = mixHex(P.c.wall, 0xffffff, 0.35);
    P.top = r.pick(['clock', 'dome', 'tri', 'none']);
    P.slot = r.pick([63, 71, 104, 96, 64]);
    P.arch = r.chance(0.55);
    P.d = Math.min(0.42, P.F - 0.1);
    const o = {
        fm: M.WIN_ARCH,
        sm: M.WIN_PUNCHED,
        rm: M.WIN_PUNCHED,
        bay: L / P.nb,
        own: 'gu',
        sh: mixHex(P.c.wall, 0xd3d6d6, 0.4),
      },
      at2 = P.n - P.ord;
    vol(P, q, 0, P.yo, { ...o, par: { kind: 'cornice', h: 1, hex: P.trim } });
    if (at2 > 0)
      P.att = vol(P, inset(q, 0.9, 0.35, 0.3), P.yo, P.H, {
        ...o,
        own: '',
        fm: M.WIN_PUNCHED,
        bay: L / P.nb,
        par: { kind: 'cornice', h: 0.9, hex: P.trim },
      });
    P.head = P.att ?? P.vols[0];
    P.farRoof = P.c.flat;
    return P;
  },
  draw(mb, P, lod) {
    const { q, L, f0, fh, yo, nb, trim, c, ord, d, head } = P,
      v = P.vols[0],
      r = P.S('draw'),
      s = L / nb,
      m = (nb - 1) / 2;
    shell(mb, P, lod);
    mb = hush(mb, lod);
    if (lod < 2) ground(mb, P, lod, { kind: 'stone' });
    dress(mb, P, v, (l, e) => {
      const fr = e.s === 'f',
        k = fr ? nb : Math.max(2, Math.round(l / s)),
        S = l / k,
        dd = fr ? d : Math.min(0.35, P.G[P.st] - 0.08);
      mb.facade(0, 0, l, 0, f0, yo, P.arch ? M.WIN_ARCH : M.WIN_HOTEL, S, fh, c.wall);
      if (lod) {
        mb.facade(0, 0, l, 0, 0, f0, M.SHOPFRONT, 4, f0, c.wall);
        mb.use(trim, M.STONE);
        for (let i = 0; i <= k; i++) {
          const x = clamp(i * S, 0.35, l - 0.35);
          mb.box(x - 0.3, f0, 0, x + 0.3, yo - 0.05, dd, 'xXZ');
        }
        return;
      }
      Q(mb.use(c.wall, M.STONE), 0, 0, l, f0);
      for (let i = 0; i < 5; i++)
        (Bx(
          mb,
          trim,
          M.STONE,
          0.02,
          0.12 + i * ((f0 - 0.6) / 5),
          0,
          0.42,
          0.12 + (i + 0.82) * ((f0 - 0.6) / 5),
          0.09,
          'xXyYZ',
        ),
          mb.box(
            l - 0.42,
            0.12 + i * ((f0 - 0.6) / 5),
            0,
            l - 0.02,
            0.12 + (i + 0.82) * ((f0 - 0.6) / 5),
            0.09,
            'xXyYZ',
          ));
      for (let i = 0; i < k; i++) {
        const x = (i + 0.5) * S,
          w = Math.min(1.7, S - 1.2);
        if (fr && i === m) {
          door(mb, x, 0, 0, Math.min(1.9, S - 0.6), 2.7, { kind: 'panel', hex: 0x3f6f62, frame: trim, transom: 0.7 });
          const sw = Math.min(S * 1.3, 3.4);
          Bx(
            mb,
            0x4a5a6a,
            M.PLAIN,
            x - sw / 2,
            f0 - 0.95 - 0.05,
            0,
            x + sw / 2,
            f0 - 0.95 + sw / 4 + 0.03 - 0.28,
            0.14,
            'xXyYZ',
          );
          mb.sign('h', P.slot, x, f0 - 0.99 + (sw / 4 - 0.28) / 2 + 0.03, 0.17, Math.min(sw - 0.1, (sw / 4 - 0.3) * 4));
        } else if (w > 0.7) {
          windowGeo(mb, x, 0.95, 0, w, 2.5, { kind: 'arch', trim, hex: 0x5f7a8a, sill: true });
          if (i % 2) lampWall(mb, x + S / 2, 2.6, i % 2 && i + 1 < k ? 0 : 0, 'globe');
        }
      }
      Bx(mb, trim, M.STONE, 0.02, f0 - 0.28, 0, l - 0.02, f0 + 0.1, dd + 0.12, 'xXyYZ');
      for (let i = 0; i <= k; i++) {
        const x = clamp(i * S, 0.42, l - 0.42),
          y1 = yo - 0.62;
        if (P.round && fr && dd > 0.3) {
          mb.use(trim, M.STONE).cyl(x, f0 + 0.45, 0.06, dd * 0.8, y1 - f0 - 0.8, 10, { r1: dd * 0.68, cap: false });
          mb.box(x - dd - 0.02, f0 + 0.1, 0, x + dd + 0.02, f0 + 0.45, dd + 0.05, 'xXYZ');
          mb.box(x - dd - 0.02, y1 - 0.35, 0, x + dd + 0.02, y1, dd + 0.05, 'xXyZ');
        } else {
          mb.use(trim, M.STONE).box(x - 0.3, f0 + 0.1, 0, x + 0.3, y1, dd * 0.8, 'xXZ');
          mb.box(x - 0.38, y1 - 0.35, 0, x + 0.38, y1, dd * 0.8 + 0.08, 'xXyZ');
        }
      }
      Bx(mb, trim, M.STONE, 0.02, yo - 0.62, 0, l - 0.02, yo - 0.08, dd + 0.12, 'xXyYZ');
      for (let f = 1; f < ord; f++)
        for (let i = 0; i < k; i++)
          Bx(
            mb,
            mixHex(c.wall, 0x7fa090, 0.35),
            M.PLAIN,
            i * S + 0.8,
            f0 + f * fh - 0.32,
            0,
            (i + 1) * S - 0.8,
            f0 + f * fh + 0.42,
            0.07,
            'xXyYZ',
          );
    });
    const h = head.q,
      x = (h.x0 + h.x1) / 2,
      y = head.y1,
      used = [];
    if (P.top === 'dome' && L > 9 && P.D > 9) {
      const R = Math.min(L * 0.16, 3),
        z = h.z1 - R - 1.1,
        n = lod ? 8 : 16;
      mb.use(trim, M.STONE).cyl(x, y, z, R, 2.2, n, { cap: false });
      mb.cyl(x, y + 2.2, z, R + 0.25, 0.3, n, { capBottom: true });
      mb.use(0x8fc4b0, M.ROOF_METAL);
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 8,
          b = ((i + 1) * Math.PI) / 8;
        mb.cyl(x, y + 2.5 + Math.sin(a) * R, z, Math.cos(a) * R, (Math.sin(b) - Math.sin(a)) * R, n, {
          r1: Math.max(0.12, Math.cos(b) * R),
          cap: i === 3,
        });
      }
      if (!lod) {
        mb.use(GOLD, M.PLAIN).cyl(x, y + 2.5 + R, z, 0.1, 1.2, 6, { r1: 0.03 });
        at(mb, x, 0, z, 0, () => {
          for (let i = 0; i < 8; i++) {
            const a = ((i + 0.5) / 8) * TAU;
            at(mb, Math.sin(a) * R, 0, Math.cos(a) * R, a, () => pane(mb, -0.28, y + 0.5, 0.28, y + 1.8, 0.03));
          }
        });
      }
      used.push({ x0: x - R - 0.5, x1: x + R + 0.5, z0: z - R - 0.5, z1: h.z1 });
    } else if (P.top !== 'none' && L > 5)
      onSide(mb, h, 'f', (l) => {
        const w = Math.min(l * 0.5, 6),
          ph = P.top === 'clock' ? 2.4 : 1.7;
        pediment(
          mb,
          l / 2,
          y + (P.head.par.h ?? 1),
          w,
          ph,
          P.top === 'clock' ? 'arc' : 'tri',
          trim,
          lod,
          P.top === 'clock' ? undefined : P.slot,
        );
        if (P.top === 'clock' && !lod) {
          const Y = y + 1 + ph * 0.52,
            R = 0.62;
          mb.use(0x5f6f88, M.PLAIN);
          disc(mb, l / 2, Y, 0.01, R + 0.1, 16);
          mb.use(0xf8f6f0, M.EMISSIVE, 40);
          disc(mb, l / 2, Y, 0.035, R, 16);
          mb.use(0x4a5a70, M.PLAIN).box(l / 2 - 0.03, Y, 0.06, l / 2 + 0.03, Y + 0.46, 0.06, 'Z');
          mb.box(l / 2, Y - 0.03, 0.085, l / 2 + 0.34, Y + 0.03, 0.085, 'Z');
        }
      });
    rear(mb, P, v, lod);
    roofLife(mb, P, h, y, 0, lod, { dens: 0.5, garden: P.hc, avoid: used });
    if (!lod && L > 9) {
      for (const X of [q.x0 + L * 0.2, q.x1 - L * 0.2]) {
        mb.use(0xe9ecee, M.PLAIN).cyl(X, y, h.z1 - 0.6, 0.05, 5, 5);
        mb.use(r.pick([RED, 0x4f78c0, 0x3f9a78]), M.PLAIN).box(
          X + 0.05,
          y + 3.9,
          h.z1 - 0.62,
          X + 1.5,
          y + 4.8,
          h.z1 - 0.58,
          'xXyYzZ',
        );
      }
    }
  },
});
archetypes.forEach(fitHouse); // far boxes and the colours of the simpler levels follow the mesh
